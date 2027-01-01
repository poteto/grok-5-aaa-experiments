import { F, blank, closeOf, fnOf, splitTop, structOf } from './final.js';
import { T } from './tap.js';
import * as C from '../../engine/compile.js';

export const fur = {
  codes: new WeakMap(),
  fams: new Map(),
  all: [],
  pipes: new Map(),
  built: new Map(),
  held: new Map(),
  why: '',
  n: 0,
  ms: 0,
  on: false,
};

F.seen.push((m, code, label) => {
  if (
    label === 'heroFur' ||
    (code.includes('sample_mask') && code.includes('instance_index') && /override\s+M\b/.test(code))
  )
    fur.codes.set(m, code);
});
const furM = (d) => {
  const m = d?.vertex?.module;
  const M = m && fur.codes.has(m) ? d.vertex.constants?.M : undefined;
  return M >= 2 ? +M : undefined;
};
const note = (d, M, dev) => {
  const m = d.vertex.module;
  let q = fur.fams.get(m);
  if (!q) {
    fur.fams.set(m, (q = { mod: m, code: fur.codes.get(m), dev, d: {}, h: {}, R: null }));
    fur.all.push(q);
    fur.fresh?.(q);
  }
  q.d[M] ||= d;
  return q;
};

const alike = (a, b) => {
  if (!a || a === b) return true;
  const s = (d) =>
    JSON.stringify([
      d.vertex.entryPoint,
      d.fragment?.entryPoint,
      d.vertex.constants,
      d.fragment?.constants,
      d.fragment?.targets && [...d.fragment.targets],
      d.primitive,
      d.depthStencil,
      d.multisample,
    ]);
  return a.fragment?.module === b.fragment?.module && s(a) === s(b);
};
const apart = (d, M) => !alike(fur.fams.get(d.vertex.module)?.d[M], d);
T.pipe.push((d, comp, dev) => {
  if (comp || !fur.on) return null;
  const M = furM(d);
  if (M === undefined || apart(d, M)) return null;
  const fam = note(d, M, dev);
  return (p) => fur.pipes.set(p, { fam, M });
});

const loading = (dev) => Object.hasOwn(dev, 'createRenderPipeline');

function later(dev, d) {
  const Q = C.policy,
    hold = Q.hold,
    held = Q.held;
  let got = null;
  Q.hold = (x) => x === d || !!hold?.(x);
  Q.held = (p) => {
    if (p && !got) got = p;
  };
  let p;
  try {
    p = dev.createRenderPipeline(d);
  } finally {
    Q.hold = hold;
    Q.held = held;
  }
  const h = { p, now: null };
  h.start = () => {
    if (got !== p || h.job) return h.job;
    if (loading(dev)) {
      C.want(p);
      return (h.job = Promise.resolve());
    }
    return (h.job = dev.createRenderPipelineAsync(d).then(
      (q) => {
        h.now = q;
      },
      () => {},
    ));
  };
  return h;
}

export function holdHost(dev, hold) {
  fur.on = true;
  const H = C.deferHook;
  if (!H || !C.deferAsync || !loading(dev)) return;
  hold &&= !!(C.policy && C.want && C.deferLoad);
  const prev = H.f;
  let live = true,
    inside = false;
  const g = (H.f = (d, c) => {
    if (inside) return prev?.(d, c) || null;
    const M = c || !live ? undefined : furM(d);
    if (M === undefined || apart(d, M)) return prev?.(d, c) || null;
    const o = prev?.(d, c);
    try {
      if (o) {
        fur.pipes.set(o, { fam: note(d, M, dev), M });
        return o;
      }
      if (hold && d.layout && d.layout !== 'auto' && Object.keys(d.vertex.constants).length === 1) {
        const fam = note(d, M, dev);
        if (!fam.h[M]) {
          const h = (fam.h[M] = later(dev, d));
          h.fam = fam;
          h.M = M;
          fur.held.set(h.p, h);
          fur.pipes.set(h.p, { fam, M, h });
        }
        return fam.h[M].p;
      }
      let s;
      inside = true;
      try {
        s = C.deferAsync(dev, d, c);
      } finally {
        inside = false;
      }
      if (s) fur.pipes.set(s, { fam: note(d, M, dev), M });
      return s || null;
    } catch (e) {
      console.warn('[spdraw] ' + e);
      return o || null;
    }
  });
  fur.unhold = () => {
    live = false;
    if (H.f === g) H.f = prev;
  };
}

const fl = (v) => (+v).toFixed(4);
const W_ = '\\s*';

const loose = (s) => s.trim().split(/\s+/).join(W_);
const count = (s, re) => (s.match(re) || []).length;
const word = (s, w) => count(s, new RegExp(`(?<![.\\w])${w}\\b`, 'g'));
const member = (s, o, m) => count(s, new RegExp(`(?<![.\\w])${o}\\s*\\.\\s*${m}\\b`, 'g'));
const HASH =
  'fn spdrawHash(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }\n';
const entryOf = (C, stage, name) => {
  if (name) return fnOf(C, name);
  const m = new RegExp(`@${stage}\\b[^{]*?\\bfn\\s+(\\w+)`).exec(C);
  return m && fnOf(C, m[1], m.index);
};
const ASSIGN = '\\s*(?:(?:[-+*/%|&^]|<<|>>)?=(?!=)|\\+\\+|--)';

const MATH =
  /^(if|while|for|switch|return|vec[234][uifh]?|mat[234]x[234]f?|u32|i32|f32|f16|bool|array|clamp|saturate|select|min|max|floor|ceil|round|trunc|fract|mix|abs|sign|step|smoothstep|pow|sqrt|inverseSqrt|exp|exp2|log|log2|sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|dot|cross|length|distance|normalize|reflect|refract|faceForward|transpose|fma|any|all|bitcast|unpack\w+|pack\w+|countOneBits|countLeadingZeros|countTrailingZeros|reverseBits|extractBits|insertBits|firstLeadingBit|firstTrailingBit|textureLoad|textureSampleLevel|textureSampleCompareLevel|textureDimensions|textureNumLayers|arrayLength|degrees|radians|ldexp)$/;

function reach(C, text) {
  const seen = new Set(),
    out = [];
  const walk = (t) => {
    for (const m of t.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) {
      const n = m[1];
      if (seen.has(n) || MATH.test(n)) continue;
      seen.add(n);
      const f = fnOf(C, n);
      if (!f) continue;
      const b = C.slice(f.a, f.b);
      out.push(b);
      walk(b);
    }
  };
  walk(text);
  return out.join('\n');
}

let memo = { C: null, m: new Map() };
function pure(C, n, depth = 0) {
  if (MATH.test(n)) return true;
  if (memo.C !== C) memo = { C, m: new Map() };
  const known = memo.m.get(n);
  if (known !== undefined) return known;
  if (depth > 12) return false;
  memo.m.set(n, false);
  const v = pure1(C, n, depth);
  memo.m.set(n, v);
  return v;
}
function pure1(C, n, depth) {
  const f = fnOf(C, n);
  if (!f) return new RegExp(`\\bstruct\\s+${n}\\b`).test(C);
  if (/\bptr\b/.test(f.args)) return false;
  const b = C.slice(f.a, f.b);
  if (/\b(discard|textureStore|atomic\w*|workgroupBarrier|storageBarrier)\b/.test(b)) return false;
  const loc = new Set([...b.matchAll(/\bvar\s+(\w+)/g)].map((m) => m[1]));
  for (const m of b.matchAll(
    new RegExp(`(?<![.\\w])([A-Za-z_]\\w*)((?:\\s*\\.\\s*\\w+|\\s*\\[[^\\]]*\\])*)${ASSIGN}`, 'g'),
  ))
    if (!loc.has(m[1])) return false;
  for (const m of b.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g))
    if (m[1] !== n && !pure(C, m[1], depth + 1)) return false;
  return true;
}

const depthAt = (s, i) => {
  let d = 0;
  for (let k = 0; k < i; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}') d--;
  }
  return d;
};

export function narrowFur(code, { gain = 1, spread = 1 } = {}, names = {}) {
  const no = (why) => ({ why });
  const C = blank(code);
  if (/\bspdraw/.test(C)) return no('already rewritten');
  const vf = entryOf(C, 'vertex', names.vs),
    ff = entryOf(C, 'fragment', names.fs);
  if (!vf || !ff) return no('entry points not found');
  const V = C.slice(vf.a, vf.b),
    Fr = C.slice(ff.a, ff.b);
  const VS = /^\w+$/.test(vf.ret) && structOf(C, vf.ret),
    OS = /^\w+$/.test(ff.ret) && structOf(C, ff.ret);
  if (!VS || !OS) return no('output struct changed');
  const mi = OS.members.findIndex((q) => /@builtin\s*\(\s*sample_mask\s*\)/.test(q.attr));
  if (mi < 0 || OS.members.length < 2) return no('output struct changed');
  if (OS.members.some((q) => /frag_depth/.test(q.attr))) return no('fragment stage writes depth');
  const fa = splitTop(ff.args).map((a) => /^(\w+)\s*:\s*(\w+)$/.exec(a)),
    fm = fa.find((a) => a && a[2] === vf.ret);
  if (!fm) return no('fragment input changed');
  const I = fm[1];
  const md = /var\s+(\w+)\s*(?::\s*u32\s*)?=\s*(?:15|0x0*[fF])u?\s*;/.exec(Fr);
  if (!md) return no('coverage mask changed');
  const M = md[1],
    from = md.index + md[0].length;
  const mk = /if\s*\(?\s*(\w+)\s*\.\s*(\w+)\s*<\s*0?\.9\d*f?\s*\)?\s*\{/.exec(Fr.slice(from));
  if (!mk || mk[1] !== I) return no('coverage mask changed');
  const COV = mk[2],
    i0 = from + mk.index,
    o0 = i0 + mk[0].length - 1,
    o1 = closeOf(Fr, o0);
  if (o1 < 0) return no('coverage mask changed');
  const gap = Fr.slice(from, i0);
  if (/[{}]/.test(gap) || /\belse\b/.test(Fr.slice(o1, o1 + 12))) return no('coverage mask changed');
  const blk = Fr.slice(o0 + 1, o1 - 1);
  if (
    !new RegExp(
      `u32\\s*\\(\\s*clamp\\s*\\(\\s*${I}\\s*\\.\\s*${COV}\\s*\\*\\s*4(?:\\.0*)?f?\\s*\\+\\s*\\w+\\s*,\\s*0(?:\\.0*)?f?\\s*,\\s*4(?:\\.0*)?f?\\s*\\)\\s*\\)`,
    ).test(blk) ||
    !/\bdiscard\b/.test(blk)
  )
    return no('coverage mask changed');
  const loc = new Set([M, ...[...blk.matchAll(/\b(?:var|let)\s+(\w+)/g)].map((m) => m[1])]);
  for (const m of blk.matchAll(new RegExp(`(?<![.\\w])(\\w+)((?:\\s*\\.\\s*\\w+|\\s*\\[[^\\]]*\\])*)${ASSIGN}`, 'g')))
    if (!loc.has(m[1])) return no('coverage mask sets ' + m[1]);
  if (/\breturn\b|\btextureStore|\batomic/.test(blk)) return no('coverage mask changed');
  for (const m of blk.matchAll(/\b(\w+)\s*\(/g))
    if (
      !/^(if|vec[234][uif]?|u32|i32|f32|clamp|saturate|select|min|max|floor|round|fract|mix|abs|hash\w*|bitcast)$/.test(
        m[1],
      ) &&
      !pure(C, m[1])
    )
      return no('coverage mask calls ' + m[1]);
  let G = Fr.slice(0, md.index) + gap + Fr.slice(o1);
  const only = [...new Set([...blk.matchAll(new RegExp(`(?<![.\\w])${I}\\s*\\.\\s*(\\w+)`, 'g'))].map((m) => m[1]))];
  const pos = VS.members.find((q) => /@builtin\s*\(\s*position\s*\)/.test(q.attr))?.name;
  if (member(G, I, COV) || /\bdiscard\b/.test(G)) return no('fragment stage reads coverage elsewhere');
  if (word(G, I) !== count(G, new RegExp(`(?<![.\\w])${I}\\s*\\.`, 'g'))) {
    const R = reach(C, G);
    if (new RegExp(`\\.\\s*${COV}\\b`).test(R) || /\bdiscard\b/.test(R))
      return no('fragment stage reads coverage elsewhere');
  } else if (/\bdiscard\b/.test(C) && /\bdiscard\b/.test(reach(C, G))) return no('fragment stage discards elsewhere');
  const ctor = new RegExp(`(?<![.\\w])${ff.ret}\\s*\\(`, 'g');
  let om,
    made = 0,
    out = '',
    at = 0;
  while ((om = ctor.exec(G))) {
    const a = om.index + om[0].length - 1,
      b = closeOf(G, a);
    if (b < 0) return no('fragment output changed');
    const args = splitTop(G.slice(a + 1, b - 1));
    if (args.length !== OS.members.length || args[mi] !== M) return no('fragment output changed');
    args.splice(mi, 1);
    out += G.slice(at, a + 1) + args.join(', ') + ')';
    at = b;
    made++;
  }
  G = out + G.slice(at);
  const mn = OS.members[mi].name;
  G = G.replace(new RegExp(`(?<![.\\w])\\w+\\s*\\.\\s*${mn}\\s*=\\s*${M}\\s*;`, 'g'), () => {
    made++;
    return '';
  });
  if (!made || word(G, M)) return no('fragment output changed');
  if (
    count(C, new RegExp(`(?<![.\\w])${ff.ret}\\b`, 'g')) !==
    2 + count(Fr, new RegExp(`(?<![.\\w])${ff.ret}\\b`, 'g'))
  )
    return no('output struct used elsewhere');
  const off = new RegExp(
    loose(
      `(\\w+) = vec4(?:f|<f32>) \\( (\\w+) \\. xy \\+ vec2(?:f|<f32>) \\( - (\\w+) \\. y , (\\w+) \\. x \\) \\* ([^;]*?) \\* 2(?:\\.0*)?f? \\* (\\w+ \\. \\w+ \\. zw) \\* (\\w+) \\. w , (\\w+) \\. zw \\) ;`,
    ),
  ).exec(V);
  if (!off) return no('ribbon width changed');
  const CP = off[1];
  if (off[2] !== CP || off[7] !== CP || off[8] !== CP || off[3] !== off[4]) return no('ribbon width changed');
  const fac = off[5].split('*').map((s) => s.trim());
  if (fac.length !== 2) return no('ribbon width changed');
  const wi = fac.findIndex((s) => /^\w+\s*\.\s*[xr]$/.test(s));
  if (wi < 0) return no('ribbon width changed');
  const SIDE = fac[1 - wi],
    WC = fac[wi].split('.')[0].trim(),
    WX = `${WC}.x`;
  if (!/^\w+$/.test(SIDE)) return no('ribbon width changed');
  const cv = new RegExp(`(?<![.\\w])(\\w+)\\s*\\.\\s*${COV}\\s*=\\s*([^;]+);`).exec(V);
  if (!cv || member(V, cv[1], COV) !== 1) return no('ribbon coverage changed');
  const O = cv[1];
  let cov = cv[2].trim();
  const before = V.slice(0, off.index),
    after = V.slice(off.index + off[0].length);
  if (!new RegExp(`\\b(let|var)\\s+${WC}\\b`).test(before)) return no('ribbon width changed');
  if (cv.index > off.index && depthAt(after, cv.index - off.index - off[0].length) !== 0)
    return no('ribbon coverage set in a branch');
  if (new RegExp(`(?<![.\\w])${WC}(?:\\s*\\.\\s*\\w+)?${ASSIGN}`).test(after))
    return no('ribbon width changed after use');
  const global = (n) =>
    n === 'true' ||
    n === 'false' ||
    new RegExp(`\\b(?:var\\s*<\\s*(?:uniform|storage[^>]*|private)\\s*>|const|override)\\s+${n}\\b`).test(C) ||
    new RegExp(`@binding\\s*\\([^)]*\\)\\s*(?:@group\\s*\\([^)]*\\)\\s*)?var\\s+${n}\\b`).test(C);
  const decl = (n) => new RegExp(`\\b(let|var|const)\\s+${n}\\b(?:\\s*:[^=;]+)?\\s*=\\s*([^;]+);`).exec(V);
  let used = cv.index > off.index ? word(cov, WC) : 0;
  for (let k = 0; k < 4; k++) {
    let moved = false;
    for (const m of cov.matchAll(/(?<![.\w])([A-Za-z_]\w*)(?!\w|\s*\()/g)) {
      const d = decl(m[1]);
      if (!d || d.index < off.index || d[1] === 'var' || depthAt(V, d.index) !== 0) continue;
      used += word(d[2], WC);
      cov = cov.replace(new RegExp(`(?<![.\\w])${m[1]}\\b`, 'g'), () => `(${d[2].trim()})`);
      moved = true;
      break;
    }
    if (!moved) break;
  }
  const fromY = (x, k = 0) =>
    new RegExp(`(?<![.\\w])${WC}\\s*\\.\\s*[yg]\\b`).test(x) ||
    (k < 3 &&
      [...x.matchAll(/(?<![.\w])([A-Za-z_]\w*)(?!\w|\s*\()/g)].some((m) => {
        const d = m[1] !== WC && decl(m[1]);
        return !!d && d[1] !== 'var' && fromY(d[2], k + 1);
      }));
  if (!fromY(cov)) return no('ribbon coverage changed');
  for (const m of cov.matchAll(/(?<![.\w])([A-Za-z_]\w*)(\s*\()?/g)) {
    const n = m[1];
    if (n === WC) continue;
    if (m[2]) {
      if (!pure(C, n)) return no('ribbon coverage calls ' + n);
      continue;
    }
    const d = new RegExp(`\\b(let|var|const)\\s+${n}\\b`).exec(V);
    if (d) {
      if (
        d.index > off.index ||
        (d[1] === 'var' && new RegExp(`(?<![.\\w])${n}(?:\\s*\\.\\s*\\w+)*${ASSIGN}`).test(after))
      )
        return no('ribbon coverage set later');
    } else if (!word(vf.args, n) && !global(n)) return no('ribbon coverage changed');
  }
  if (/var\s*<\s*private\s*>/.test(C) && after.length) {
    const R = cov + '\n' + reach(C, cov);
    for (const m of C.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g))
      if (
        word(R, m[1]) &&
        new RegExp(`(?<![.\\w])${m[1]}(?:\\s*\\.\\s*\\w+|\\s*\\[[^\\]]*\\])*${ASSIGN}`).test(
          after + '\n' + reach(C, after),
        )
      )
        return no('ribbon coverage set later');
  }
  if (word(after, WC) - used > 0) return no('ribbon width read elsewhere');
  let seed = null;
  const sm = only.filter((q) => q !== COV && q !== pos && VS.members.find((s) => s.name === q)?.type === 'u32');
  if (sm.length === 1) {
    const s = new RegExp(`(?<![.\\w])${O}\\s*\\.\\s*${sm[0]}\\s*=\\s*([^;]+);`).exec(V);
    if (s && member(V, O, sm[0]) === 1) {
      let ok = true;
      for (const m of s[1].matchAll(/(?<![.\w])([A-Za-z_]\w*)(\s*\()?/g)) {
        if (m[2]) continue;
        const n = m[1],
          d = new RegExp(`\\b(let|var|const)\\s+${n}\\b`).exec(V);
        if (
          d
            ? d.index > off.index || d[1] === 'var'
            : !word(vf.args, n) && !new RegExp(`\\b(?:var\\s*<\\s*uniform\\s*>|const|override)\\s+${n}\\b`).test(C)
        ) {
          ok = false;
          break;
        }
      }
      for (const m of s[1].matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g))
        if (!pure(C, m[1])) {
          ok = false;
          break;
        }
      if (ok) seed = s[1].trim();
    }
  }
  if (!seed) {
    const st = /\blet\s+(\w+)\s*(?::\s*u32\s*)?=\s*\w+\s*-\s*\w+\s*;/.exec(before);
    if (!st) return no('seed not found');
    seed = `${st[1]} * 9781u`;
  }
  const pre = `let spdrawC = saturate((${cov}) * ${fl(gain)}); let spdrawH = spdrawHash(${seed});
  let spdrawO = ${SIDE} * ${WX} * spdrawC + (f32((spdrawH >> 8u) & 1023u) / 1024.0 - 0.5) * ${fl(2 * spread)} * ${WX} * (1.0 - spdrawC);
  `;
  const D = off[3];
  const V2 =
    before +
    pre +
    `${CP} = vec4f(${CP}.xy + vec2f(-${D}.y, ${D}.x) * spdrawO * 2.0 * ${off[6]} * ${CP}.w, ${CP}.zw);` +
    after;
  const S2 =
    ' ' +
    OS.members
      .filter((q, i) => i !== mi)
      .map((q) => q.text)
      .join(', ') +
    ' ';
  const parts = [
    [vf.a, vf.b, V2],
    [ff.a, ff.b, G],
    [OS.a, OS.b, S2],
  ].sort((x, y) => x[0] - y[0]);
  let res = '',
    p = 0;
  for (const [a, b, t] of parts) {
    res += code.slice(p, a) + t;
    p = b;
  }
  return { code: res + code.slice(p) + '\n' + HASH };
}

const SHIFT = 26,
  ONE = 2 ** SHIFT;
export function anyLevel(code, names = {}) {
  const C = blank(code);
  const OV = /\boverride\s+M\s*:\s*u32\s*(?:=\s*\d+u?\s*)?;/,
    SIG = /@builtin\s*\(\s*instance_index\s*\)\s*(\w+)\s*:\s*u32/;
  const ov = OV.exec(C);
  if (!ov || /\boverride\b/.test(C.replace(OV, ''))) return null;
  const vf = entryOf(C, 'vertex', names.vs);
  if (!vf) return null;
  const sg = SIG.exec(vf.args);
  if (!sg) return null;
  let rest = C.slice(0, vf.a) + C.slice(vf.b);
  for (const m of [...rest.matchAll(/\bfn\s+(\w+)\s*\(/g)].reverse()) {
    const f = fnOf(rest, m[1], m.index);
    if (!f) return null;
    const b = rest.slice(f.a, f.b);
    if (word(b, 'M') && !/\b(?:let|var)\s+M\b/.test(b) && !word(f.args, 'M')) return null;
    rest = rest.slice(0, f.at) + rest.slice(f.b + 1);
  }
  if (word(rest.replace(OV, '').replace(/\bstruct\s+\w+\s*\{[^}]*\}/g, ''), 'M')) return null;
  const ha = C.indexOf(sg[0], vf.at);
  const parts = [
    [ov.index, ov.index + ov[0].length, 'var<private> M: u32;'],
    [ha, ha + sg[0].length, '@builtin(instance_index) spdrawB: u32'],
    [vf.a, vf.a, ` M = spdrawB >> ${SHIFT}u; let ${sg[1]} = spdrawB & ${ONE - 1}u;`],
  ].sort((x, y) => x[0] - y[0]);
  let res = '',
    p = 0;
  for (const [a, b, t] of parts) {
    res += code.slice(p, a) + t;
    p = b;
  }
  return res + code.slice(p);
}

export { ONE };

export function furShape(code, names = {}) {
  const C = blank(code),
    vf = entryOf(C, 'vertex', names.vs);
  if (!vf) return { g: 3, b: 0, ug: 2, linear: false };
  const V = C.slice(vf.a, vf.b),
    sg = /@builtin\s*\(\s*instance_index\s*\)\s*(\w+)\s*:\s*u32/.exec(vf.args);
  let g = 3,
    b = 0,
    ug = 2,
    best = 0;
  for (const m of C.matchAll(
    /@group\s*\(\s*(\d+)u?\s*\)\s*@binding\s*\(\s*(\d+)u?\s*\)\s*var\s*<\s*(storage|uniform)[^>]*>\s*(\w+)/g,
  )) {
    if (!word(V, m[4])) continue;
    if (m[3] === 'storage' && +m[1] >= 2) {
      const k = word(V, m[4]) + (new RegExp(`${m[4]}\\s*\\[[^\\]]*\\*\\s*2u?`).test(V) ? 100 : 0);
      if (k > best) {
        best = k;
        g = +m[1];
        b = +m[2];
      }
    } else if (m[3] === 'uniform' && +m[1] >= 1) ug = +m[1];
  }
  const p =
    sg &&
    new RegExp(
      `let\\s+(\\w+)\\s*(?::\\s*u32\\s*)?=\\s*${sg[1]}\\s*\\+\\s*\\(?\\s*\\w+\\s*(?:>>\\s*1u?|/\\s*2u?)\\s*\\)?\\s*;`,
    ).exec(V);
  const linear = !!p && new RegExp(`${p[1]}\\s*%\\s*M\\b`).test(V) && word(V, sg[1]) === 1;
  return { g, b, ug, linear };
}

const LABEL = 'heroFur.spdraw';
const fits = (mod, d) =>
  !!d &&
  d.fragment?.module === mod &&
  d.multisample?.count === 4 &&
  !d.multisample.alphaToCoverageEnabled &&
  (d.multisample.mask ?? 0xffffffff) >>> 0 === 0xffffffff &&
  !!d.layout &&
  d.layout !== 'auto' &&
  !!d.fragment.targets &&
  ![...d.fragment.targets].some((t) => t?.blend) &&
  !d.vertex.buffers?.length &&
  (d.primitive?.topology || 'triangle-list') === 'triangle-list' &&
  d.depthStencil?.depthWriteEnabled !== false;
function descOf(fam, M, mod, one) {
  const d = fam.d[M],
    v = one ? { constants: {} } : {};
  if (!fits(fam.mod, d)) return null;
  if (one && (Object.keys(d.vertex.constants).length > 1 || d.fragment.constants?.M !== undefined)) return null;
  return { ...d, label: LABEL, vertex: { ...d.vertex, module: mod, ...v }, fragment: { ...d.fragment, module: mod } };
}

export function buildFur(fam, levels, opt = {}, one = false) {
  const code = fam.code,
    key = code + JSON.stringify([opt, levels, one]);
  if (fur.built.has(key)) return fur.built.get(key);
  const R = { pipes: null, done: Promise.resolve(null), one: false, levels };
  fur.built.set(key, R);
  const d0 = fam.d[levels[0]];
  if (!levels.length) {
    R.why = fur.why = 'whiskers share every level';
    return R;
  }
  if (!levels.every((M) => fits(fam.mod, fam.d[M]))) {
    R.why = fur.why = d0 ? 'fur pipeline changed' : 'fur pipeline not seen';
    return R;
  }
  const names = { vs: d0.vertex.entryPoint, fs: d0.fragment.entryPoint };
  const q = narrowFur(code, opt, names);
  if (!q.code) {
    R.why = fur.why = q.why;
    return R;
  }
  const t0 = performance.now(),
    dev = fam.dev;
  const state = (M) => {
    const d = fam.d[M];
    return JSON.stringify([
      d.vertex.entryPoint,
      d.fragment.entryPoint,
      d.fragment.targets,
      d.fragment.constants,
      d.primitive,
      d.depthStencil,
      d.multisample,
    ]);
  };
  let single = one && levels.every((M) => state(M) === state(levels[0])) ? anyLevel(q.code, names) : null;
  let mod = single && F.raw.call(dev, { code: single, label: LABEL });
  let D = single ? [descOf(fam, levels[0], mod, true)] : [null];
  if (!D[0]) {
    single = null;
    mod = F.raw.call(dev, { code: q.code, label: LABEL });
    D = levels.map((M) => descOf(fam, M, mod));
  }
  if (!D.length || D.some((d) => !d)) {
    R.why = fur.why = 'fur pipeline changed';
    return R;
  }
  R.one = !!single;
  const build = (d) => {
    try {
      return Promise.resolve(dev.createRenderPipelineAsync(d));
    } catch (e) {
      return Promise.reject(e);
    }
  };
  R.done = Promise.all(D.map(build))
    .catch((e) => {
      if (!R.one) throw e;
      R.one = false;
      mod = F.raw.call(dev, { code: q.code, label: LABEL });
      return Promise.all(levels.map((M) => build(descOf(fam, M, mod))));
    })
    .then(
      (L) => {
        R.pipes = Object.fromEntries(levels.map((M, i) => [M, L[R.one ? 0 : i]]));
        fur.n += L.length;
        fur.ms = Math.round(performance.now() - t0);
        return R.pipes;
      },
      (e) => {
        R.why = fur.why = 'compile: ' + String(e?.message || e).slice(0, 200);
        console.warn('[spdraw] fur coverage left as it is: ' + fur.why);
        return null;
      },
    );
  return R;
}

export function attachFur(fam, levels, early, opt, maxPts) {
  if (fam.R) return fam;
  const all = Object.keys(fam.d).map(Number),
    d0 = fam.d[all[0]];
  fam.shape = furShape(fam.code, { vs: d0?.vertex?.entryPoint });
  fam.R = buildFur(fam, levels, opt, maxPts < ONE && levels.every((M) => M < 64));
  for (const M of all) {
    const h = fam.h[M];
    if (!h) continue;
    if (levels.includes(M) && !early.includes(M)) h.keep = true;
    else h.start();
  }
  fam.done = fam.R.done.then((p) =>
    p
      ? null
      : Promise.all(
          levels.map((M) => {
            const h = fam.h[M];
            if (h) {
              h.keep = false;
              return h.start();
            }
            return undefined;
          }),
        ),
  );
  if (fam.R.why)
    for (const M of levels)
      if (fam.h[M]) {
        fam.h[M].keep = false;
        fam.h[M].start();
      }
  return fam;
}

export function settleFur(dev, jobs) {
  fur.unhold?.();
  for (const h of fur.held.values()) if (!h.keep) h.start();
  fur.kept = [...fur.held.values()].filter((h) => h.keep).length;
  const job = Promise.all(jobs).then(() => {});
  job.compilesOnly = true;
  if (C.deferLoad && loading(dev)) {
    try {
      C.deferLoad(job);
      return null;
    } catch {}
  }
  return job;
}
