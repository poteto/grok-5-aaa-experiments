import { splitDecls } from '../../shader-merge.js';
import { RAW, shareable } from './layered.js';

const ID = /(?<![\w])(?<!\.\s*)[A-Za-z_]\w*/g;
const LIGHT = /(?<![\w.])(shade|lightSun|lightAmbient|sunShadow|sunShadowStatic|cacheTrace|probeFetch)\s*\(/;
const ids = (t) => new Set(t.match(ID) || []);
const types = (t) =>
  t
    .replace(/[A-Za-z_]\w*\s*:/g, '')
    .replace(/\s+/g, '')
    .replace(/,$/, '');
const head = (t) => /^fn \w+ ?\( ?([^)]*)\) ?-> ?(\w+) ?\{(.*)\}$/s.exec(t);

export function needed(from, code) {
  const D = splitDecls(from || '');
  if (!D) return null;
  const by = new Map(D.map((d) => [d.name, d])),
    got = new Set(),
    todo = [...ids(code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ''))];
  while (todo.length) {
    const n = todo.pop();
    if (got.has(n) || !by.has(n)) continue;
    got.add(n);
    for (const w of ids(by.get(n).text)) todo.push(w);
  }
  return D.filter((d) => got.has(d.name));
}

function lead(body) {
  const out = [];
  let i = 0;
  for (;;) {
    while (body[i] === ' ') i++;
    const j = body.indexOf(';', i),
      k = body.indexOf('{', i);
    if (j < 0 || (k >= 0 && k < j)) return { out, rest: body.slice(i) };
    out.push(body.slice(i, j + 1));
    i = j + 1;
  }
}

function splitShade(text) {
  const g = head(text);
  if (!g || types(g[1]) !== 'SurfaceIn,Surface' || g[2] !== 'vec3f') return null;
  const [a, b] = g[1].split(',').map((s) => s.split(':')[0].trim()),
    sig = `fn xShade(${a}: SurfaceIn, ${b}: Surface, spdLit: vec3f) -> vec3f`;
  const r = RAW.exec(g[3]);
  if (r)
    return r[3] !== a || r[4] !== b || LIGHT.test(r[1]) || LIGHT.test(r[5])
      ? null
      : {
          text: `${sig} { var ${r[2]} = spdLit; ${r[5]} }`,
          own: null,
          raw: `fn spdIsRaw(${a}: SurfaceIn, ${b}: Surface) -> bool { return ${r[1]}; }`,
        };
  const c = new RegExp(
    `^\\s*(?:var|let)\\s+(\\w+)\\s*(?::\\s*vec3f\\s*)?=\\s*shade\\(\\s*${a}\\s*,\\s*${b}\\s*\\)\\s*;(.*)$`,
    's',
  ).exec(g[3]);
  if (c) return LIGHT.test(c[2]) ? null : { text: `${sig} { var ${c[1]} = spdLit; ${c[2]} }`, own: null };
  const e = new RegExp(`^\\s*if ?\\(([^{};]*)\\) ?\\{ ?return shade\\( ?${a} ?, ?${b} ?\\) ?; ?\\}(.*)$`, 's').exec(
    g[3],
  );
  if (!e || LIGHT.test(e[1])) return null;
  const { out, rest } = lead(e[2]);
  let B = null,
    n = 0;
  const keep = [];
  for (const st of out) {
    let m;
    if (!B && (m = new RegExp(`^let (\\w+) ?= ?bsdfPrep\\( ?${a} ?, ?${b} ?\\) ?;$`).exec(st))) {
      B = m[1];
      keep.push(`let ${B} = spdB;`);
      n++;
      continue;
    }
    if (B && (m = new RegExp(`^let (\\w+) ?= ?light(Sun|Ambient)\\( ?${B} ?, ?${a} ?, ?${b} ?\\) ?;$`).exec(st))) {
      keep.push(`let ${m[1]} = spd${m[2]};`);
      n += m[2] === 'Sun' ? 10 : 100;
      continue;
    }
    if (n < 111 && !/^let /.test(st)) return null;
    keep.push(st);
  }
  const body = keep.join(' ') + ' ' + rest;
  if (n !== 111 || LIGHT.test(body)) return null;
  return {
    text: `${sig} { if (${e[1]}) { return spdLit; } ${body} }`,
    own: `fn spdStd(${a}: SurfaceIn, ${b}: Surface) -> bool { return ${e[1]}; }`,
  };
}

export function fragmentOf(m) {
  if (!m.wgsl) return null;
  const D = splitDecls(m.wgsl + '\n' + (shareable(m.shadeWgsl) || ''));
  if (!D) return null;
  const f = D.find((d) => d.name === 'materialSurface'),
    h = f && head(f.text);
  if (!h || types(h[1]) !== 'SurfaceIn' || h[2] !== 'Surface') return null;
  if (D.some((d) => d.name === 'materialVertex' || d.name === 'transparentShade' || /^spd/.test(d.name))) return null;
  let list = D,
    own = false,
    raw = false;
  if (m.shadeWgsl) {
    const x = D.find((d) => d.name === 'xShade'),
      S = x && splitShade(x.text);
    if (!S || D.some((d) => d !== x && /(?<![\w.])xShade\b/.test(d.text))) return null;
    list = D.map((d) => (d === x ? { ...d, text: S.text } : d));
    if (S.own) {
      own = true;
      list.push({ name: 'spdStd', kind: 'fn', text: S.own });
    }
    if (S.raw) {
      raw = true;
      list.push({ name: 'spdIsRaw', kind: 'fn', text: S.raw });
    }
  }
  if (list.some((d) => LIGHT.test(d.text))) return null;
  let extra = [];
  if (m.vertexWgsl) {
    extra = needed(m.vertexWgsl, list.map((d) => d.text).join('\n'));
    if (!extra || extra.some((d) => d.name === 'materialVertex' || LIGHT.test(d.text))) return null;
  }
  return {
    list: [...extra, ...list],
    post: !!m.shadeWgsl,
    own,
    raw,
    size: list.reduce((a, d) => a + d.text.length, 0),
  };
}

const ENTRY = new Set(['materialSurface', 'xShade', 'spdStd', 'spdIsRaw']);

export function joinFragments(members, sel = 'M.mergedSel.x') {
  const seen = new Map(),
    pick = { materialSurface: [], xShade: [], spdStd: [], spdIsRaw: [] };
  let code = '';
  members.forEach((F, k) => {
    const ren = new Map(),
      sub = (t) => t.replace(ID, (w) => ren.get(w) || w);
    for (let changed = true; changed;) {
      changed = false;
      for (const d of F.list) {
        if (ren.has(d.name)) continue;
        const prev = seen.get(d.name);
        if (prev !== undefined && prev !== sub(d.text)) {
          ren.set(d.name, `${d.name}_s${k}`);
          changed = true;
        }
      }
    }
    const out = (t) =>
      t.replace(ID, (w) => {
        const n = ren.get(w) || w;
        return ENTRY.has(w) ? 'spdJ_' + n : n;
      });
    for (const d of F.list) {
      const n = ren.get(d.name) || d.name;
      if (ENTRY.has(d.name)) pick[d.name][k] = 'spdJ_' + n;
      if (seen.has(n)) continue;
      seen.set(n, sub(d.text));
      code += out(d.text) + '\n';
    }
  });
  const surf = pick.materialSurface,
    post = pick.xShade,
    std = pick.spdStd;
  if (members.some((_, k) => !surf[k])) return null;
  const is = (k) => `${sel} == ${k}.0`;
  const last = surf[surf.length - 1];
  const chain = surf.map((n, k) => (n === last ? '' : `if (${is(k)}) { return ${n}(si); }\n`)).join('');
  const src = code + `fn materialSurface(si: SurfaceIn) -> Surface { ${chain}return ${last}(si); }\n`;
  const own = members.some((F) => F.own),
    raw = members.some((F) => F.raw);
  let shade = null;
  if (members.some((F) => F.post)) {
    const pre = members
      .map(
        (F, k) =>
          (F.own ? `if (${is(k)}) { spdOwn = !${std[k]}(si, s); }\n` : '') +
          (F.raw ? `if (${is(k)}) { spdRaw = ${pick.spdIsRaw[k]}(si, s); }\n` : ''),
      )
      .join('');
    shade = `fn xShade(si: SurfaceIn, s: Surface) -> vec3f { ${pre}let spdC = shade(si, s);\n${members.map((F, k) => (F.post ? `if (${is(k)}) { return ${post[k]}(si, s, spdC); }\n` : '')).join('')}return spdC; }\n`;
  }
  return { src, shade, own, raw };
}

export function openShade(code, raw) {
  const at = code.indexOf('fn shade(si: SurfaceIn, s0: Surface) -> vec3f {');
  if (at < 0) return null;
  const end = code.indexOf('\n}', at);
  if (end < 0) return null;
  let f = code.slice(at, end),
    ok = true;
  const w0 = f.indexOf('if (W > 0.0 && s.specular >= 0.0) {'),
    w1 = f.indexOf('let b = bsdfPrep(si, s);'),
    l1 = f.indexOf('let amb = lightAmbient(b, si, s);');
  if (w0 < 0 || w1 < w0 || l1 < w1) return null;
  const around = (f.slice(0, w0) + f.slice(w1, l1))
    .replace('if (s0.aoBack >= 0.0) { return shadeFar(si, s0); }', '')
    .replace('var s = s0;', '');
  if (
    /\breturn\b|(?<![\w.])s(\.\w+)*\s*[-+*\/]?=[^=]/.test(around) ||
    (f.slice(w0, w1).match(/\{/g) || []).length !== (f.slice(w0, w1).match(/\}/g) || []).length
  )
    return null;
  const sub = (a, b) => {
    if (!f.includes(a)) ok = false;
    f = f.replace(a, b);
  };
  sub('if (s0.aoBack >= 0.0) {', 'if (s0.aoBack >= 0.0 && !spdOwn) {');
  sub('if (W > 0.0 && s.specular >= 0.0) {', 'if (W > 0.0 && s.specular >= 0.0 && !spdOwn) {');
  sub('if (sl.shadow > 0.0) { col = bsdfDirect', 'if (sl.shadow > 0.0 && !spdOwn) { col = bsdfDirect');
  sub(
    'let amb = lightAmbient(b, si, s);',
    'let amb = lightAmbient(b, si, s);\n  if (spdOwn) { spdB = b; spdSun = sl; spdAmbient = amb; return vec3f(0.0); }',
  );
  if (raw) {
    sub('if (s0.aoBack >= 0.0 && !spdOwn) {', 'if (s0.aoBack >= 0.0 && !spdOwn && !spdRaw) {');
    sub('if (W > 0.0 && s.specular >= 0.0 && !spdOwn) {', 'if (W > 0.0 && s.specular >= 0.0 && !spdOwn && !spdRaw) {');
    sub(
      'var am = bsdfAmbient(b, si, s, amb);',
      'var am = bsdfAmbient(b, si, s, amb);\n  spdSun = sl; spdCol = col; spdAmbient = amb; spdAm = am;',
    );
    if (ok)
      return (
        code.slice(0, at) +
        'var<private> spdRaw: bool; var<private> spdCol: vec3f; var<private> spdAm: AmbOut;\nvar<private> spdOwn: bool; var<private> spdB: Bsdf; var<private> spdSun: SunIn; var<private> spdAmbient: Ambient;\n' +
        f +
        code.slice(end)
      );
  }
  if (!ok) return null;
  return (
    code.slice(0, at) +
    'var<private> spdOwn: bool; var<private> spdB: Bsdf; var<private> spdSun: SunIn; var<private> spdAmbient: Ambient;\n' +
    f +
    code.slice(end)
  );
}
