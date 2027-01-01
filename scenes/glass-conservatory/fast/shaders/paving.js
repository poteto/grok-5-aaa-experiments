import { stone } from '../../world/j8/nave/flags/shade.js';

const ON = 'fxFlagsOn';
const ENTRY = /fn\s+materialSurface\s*\(/;
const TAB = /\/\*j8FlagsTab\*\/[\s\S]*?\/*j8FlagsEnd\*\//;
const blank = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
const depth = (s) => {
  let d = 0;
  for (const c of blank(s)) {
    if (c === '{') d++;
    else if (c === '}') d--;
  }
  return d;
};
const split = (s) => {
  const o = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{' || c === '(') d++;
    else if (c === '}' || c === ')') d--;
    else if (c === ';' && !d) {
      o.push(s.slice(a, i + 1).trim());
      a = i + 1;
    }
  }
  if (s.slice(a).trim()) o.push(s.slice(a).trim());
  return o;
};

function diff(a, b) {
  const out = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) {
      out.push(a[i]);
      i++;
      j++;
      continue;
    }
    let hit = null;
    for (let n = 1; n < 120 && !hit; n++)
      for (let x = 0; x <= n && !hit; x++) {
        const y = n - x;
        if (y > 6 || i + x >= a.length || j + y >= b.length) continue;
        if (
          a[i + x] === b[j + y] &&
          a[i + x + 1] === b[j + y + 1] &&
          a[i + x + 2] === b[j + y + 2] &&
          a[i + x].trim().length > 0
        )
          hit = [x, y];
      }
    if (!hit) return null;
    out.push([a.slice(i, i + hit[0]), b.slice(j, j + hit[1])]);
    i += hit[0];
    j += hit[1];
  }
  return out;
}

const LET = /^let (\w+) = ([^;]+);$/;
function stmt(a, b) {
  if (a === b) return a;
  const x = LET.exec(a),
    y = LET.exec(b);
  if (x && y && x[1] === y[1]) {
    if (x[1] === 'E' && x[2] === 'srfNaveFloorEdge(l)') return `var E = ${y[2]}; if (!${ON}) { E = ${x[2]}; }`;
    const g = /^\((.*)\) \* (\(1\.0 - [0-9.]+ \* j8FlagsRise\)|\(1\.0 - j8FlagsRise\))$/.exec(y[2]);
    if (g && g[1] === x[2]) return `let ${x[1]} = (${x[2]}) * select(1.0, ${g[2]}, ${ON});`;
    if (y[2].startsWith(x[2] + ' * '))
      return `let ${x[1]} = (${x[2]}) * select(1.0, ${y[2].slice(x[2].length + 3)}, ${ON});`;
    if (x[1] === 'spall') return `var spall = ${y[2]}; if (!${ON}) { spall = ${x[2]}; }`;
    return `let ${x[1]} = select(${x[2]}, ${y[2]}, ${ON});`;
  }
  if (
    a === 'let nfF = srfFrame(si.wp, vec3f(0.0, 1.0, 0.0), nfL);' &&
    b === 'var nfF = srfFrame(si.wp, vec3f(0.0, 1.0, 0.0), nfL);'
  )
    return b;
  if (a === 'if (E.x < o.arris * 1.2 + 0.005 || C.x < 0.03) {' && b === 'if (false) {')
    return `if (!${ON} && (E.x < o.arris * 1.2 + 0.005 || C.x < 0.03)) {`;
  if (/^\w+(\.\w+)* [-+*]?= [^;{}]+;$/.test(a) && /^\w+(\.\w+)* [-+*]?= [^;{}]+;$/.test(b))
    return `if (${ON}) { ${b} } else { ${a} }`;
  return null;
}

function added(b) {
  const S = split(b);
  if (S.every((s) => /^\w+(\.\w+)* [-+*]?= [^;{}]+;$/.test(s))) return `if (${ON}) { ${b.trim()} }`;
  if (S.length === 1 && /^let j8FlagsCut = /.test(S[0])) return b;
  return null;
}
function line(a, b) {
  const x = split(a),
    y = split(b),
    o = [];
  let i = 0,
    j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length) {
      const s = stmt(x[i], y[j]);
      if (s !== null) {
        o.push(s);
        i++;
        j++;
        continue;
      }
      if (/^let j8FlagsK2 = /.test(y[j])) {
        o.push(y[j++]);
        continue;
      }
      return null;
    }
    if (j < y.length) {
      const s = added(y[j++]);
      if (s === null) return null;
      o.push(s);
      continue;
    }
    return null;
  }
  return o.join(' ');
}
function hunk(a, b) {
  if (!a.length) {
    const o = b.map(added);
    return o.includes(null) ? null : o.join('\n');
  }
  if (!b.length && /^\s*\} else if \(/.test(a[0]) && depth(a.join('\n')) === 0) {
    let d = 1;
    const o = [];
    for (const l of a) {
      const t = blank(l).trim();
      if (d === 1 && t[0] === '}') {
        const m = /^(\s*)\} else if \((.*)\) \{\s*$/.exec(l);
        if (!m) return null;
        o.push(`${m[1]}} else if (!${ON} && (${m[2]})) {`);
      } else {
        if (/\belse\b/.test(t) && d === 1 && /\}\s*else/.test(t)) return null;
        o.push(l);
      }
      d += depth(l);
      if (d < 1) return null;
    }
    return o.join('\n');
  }
  if (b.length === a.length + 1 && /^\s*let j8FlagsCut = /.test(b[0])) {
    const r = hunk(a, b.slice(1));
    return r === null ? null : b[0] + '\n' + r;
  }
  if (a.length !== b.length) return null;
  const o = a.map((l, k) => line(l, b[k]));
  return o.includes(null) ? null : o.join('\n');
}

export function joinPaving(pave, flags) {
  if (!pave?.wgsl || !flags?.wgsl || pave.shadeWgsl || flags.shadeWgsl || pave.vertexWgsl || flags.vertexWgsl)
    return null;
  if (pave.name !== 'pave' || flags.name !== 'j8n_flags' || /mergedSel|\bfxFlags/.test(pave.wgsl + flags.wgsl))
    return null;
  const k = /fn srfJ8FlagsK\(\) -> f32 \{ return 1\.0 \+ srfBGet\((\d+)\); \}/.exec(flags.wgsl),
    tab = TAB.exec(flags.wgsl);
  if (!k || !tab) return null;
  const S = stone(pave.wgsl, {
    wgsl: `\nfn srfJ8FlagsK() -> f32 { return 1.0 + srfBGet(${k[1]}); }\nfn srfJ8FlagsD(i: i32) -> f32 { return srfBGet(${+k[1] + 1} + i); }\n`,
  });
  if (!S || S.wgsl.replace(TAB, () => tab[0]) !== flags.wgsl) return null;
  const A = pave.wgsl.replace(ENTRY, 'fn j8FlagsPrev(');
  const first = A.slice(0, 80),
    at = flags.wgsl.indexOf(first),
    end = flags.wgsl.indexOf('\nfn j8FlagsBed(');
  if (at < 0 || end < at) return null;
  const head = flags.wgsl.slice(0, at),
    tail = flags.wgsl.slice(end);
  const body = flags.wgsl.slice(at, end);
  const a = A.replace(/\n+$/, '').split('\n'),
    b = body.replace(/\n+$/, '').split('\n');
  const D = diff(a, b);
  if (!D) return null;
  let src = '';
  for (const d of D) {
    const t = typeof d === 'string' ? d : hunk(d[0], d[1]);
    if (t === null) return null;
    src += t + '\n';
  }
  const e0 = 'fn materialSurface(si0: SurfaceIn) -> Surface {\n',
    e1 = '  if (gVary.x < -50.0) { return j8FlagsBed(si0); }\n',
    e2 = '  var s = j8FlagsPrev(si);\n';
  const i0 = tail.indexOf(e0),
    i1 = tail.indexOf(e1),
    i2 = tail.indexOf(e2);
  if (i0 < 0 || i1 < i0 || i2 < i1 || tail.indexOf('j8FlagsPrev(', i2 + e2.length) >= 0) return null;
  const pre = tail.slice(i0 + e0.length, i1) + tail.slice(i1 + e1.length, i2),
    post = tail.slice(i2 + e2.length);
  if (
    /\breturn\b/.test(pre) ||
    !/var si = si0;/.test(pre) ||
    /dpdx|dpdy|fwidth|textureSample\(/.test(post.replace('dpdx(wq)', '').replace('dpdy(wq)', ''))
  )
    return null;
  if (/dpdx|dpdy|fwidth|textureSample\(/.test(pre.replace('dpdx(si0.uv)', '').replace('dpdy(si0.uv)', ''))) return null;
  const lets = [...blank(pre).matchAll(/\b(?:let|var) (\w+) =/g)].map((m) => m[1]);
  const T = {
    id: 'i32',
    A: 'vec4f',
    Q: 'vec4f',
    cb: 'u32',
    cut: 'vec4f',
    l: 'vec2f',
    d: 'vec4f',
    e: 'f32',
    dn: 'f32',
    si: 'SurfaceIn',
  };
  if (!lets.every((n) => T[n])) return null;
  const pre2 = pre.replace(/\b(?:let|var) (\w+) =/g, '$1 =');
  const entry = `var<private> fxFlagsOn: bool;
${e0}  fxFlagsOn = M.mergedSel.x == 1.0;
  ${lets.map((n) => `var ${n}: ${T[n]};`).join(' ')} si = si0;
  if (${ON}) {
    if (gVary.x < -50.0) { j8FlagsL = si0.uv; j8FlagsDx = dpdx(si0.uv); j8FlagsDy = dpdy(si0.uv); return j8FlagsBed(si0); }
    ${pre2}
  }
  var s = j8FlagsPrev(si);
  if (!${ON}) { return s; }
${post}`;
  return { src: head + src + tail.slice(0, i0) + entry, shade: null };
}
