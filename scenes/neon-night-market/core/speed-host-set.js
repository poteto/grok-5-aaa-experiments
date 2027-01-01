import { SH, RAW, SEEN, PIPES, flag } from './speed-host.js';
import { makeSoft } from './speed-host-soft.js';

const HDR = 'rgba16float';

const strip = (code) => code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
function close(code, i, o = '{', c = '}') {
  let d = 0;
  for (let k = i; k < code.length; k++) {
    const ch = code[k];
    if (ch === o) d++;
    else if (ch === c && --d === 0) return k + 1;
  }
  return -1;
}
function functions(S) {
  const F = new Map(),
    re = /((?:@\w+(?:\s*\([^)]*\))?\s*)*)\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(S))) {
    const p0 = m.index + m[0].length - 1,
      p1 = close(S, p0, '(', ')');
    if (p1 < 0) break;
    const open = S.indexOf('{', p1);
    if (open < 0) break;
    const end = close(S, open);
    if (end < 0) break;
    F.set(m[2], {
      at: m.index,
      attr: m[1].trim(),
      name: m[2],
      args: S.slice(p0 + 1, p1 - 1).trim(),
      ret: S.slice(p1, open)
        .replace(/^\s*->\s*/, '')
        .trim(),
      open,
      end,
      body: S.slice(open + 1, end - 1),
    });
    re.lastIndex = end;
  }
  return F;
}
function reach(F, body) {
  const seen = new Set(),
    st = [body];
  while (st.length)
    for (const m of st.pop().matchAll(/\b([A-Za-z_]\w*)\s*\(/g))
      if (F.has(m[1]) && !seen.has(m[1])) {
        seen.add(m[1]);
        st.push(F.get(m[1]).body);
      }
  return seen;
}
const splitTop = (s) => {
  const out = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '<' || ch === '[') d++;
    else if (ch === ')' || ch === '>' || ch === ']') d--;
    else if (ch === ',' && d === 0) {
      out.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  const t = s.slice(a).trim();
  if (t) out.push(t);
  return out;
};
const normT = (t) =>
  t
    .replace(/\s+/g, '')
    .replace(/^vec([234])<f32>$/, 'vec$1f')
    .replace(/^vec([234])<u32>$/, 'vec$1u')
    .replace(/^vec([234])<i32>$/, 'vec$1i');
const WIDTH = { f32: 1, vec2f: 2, vec3f: 3, vec4f: 4 };
function members(S, name) {
  const m = new RegExp(`\\bstruct\\s+${name}\\s*\\{`).exec(S);
  if (!m) return null;
  const o = m.index + m[0].length - 1,
    e = close(S, o);
  if (e < 0) return null;
  const out = [];
  for (const f of splitTop(S.slice(o + 1, e - 1))) {
    const q = /^((?:@\w+(?:\s*\([^)]*\))?\s*)*)([A-Za-z_]\w*)\s*:\s*(.+)$/s.exec(f);
    if (!q) return null;
    out.push({ attr: q[1], name: q[2], type: normT(q[3]) });
  }
  return out;
}
const fail = (why) => {
  throw new Error(why);
};
const depthAt = (s, i) => {
  let d = 0;
  for (let k = 0; k < i; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}') d--;
  }
  return d;
};
const ASSIGN = String.raw`\s*(?:[-+*/%&|^]|<<|>>)?=(?!=)`;
const writes = (s, n, field) => {
  const at = String.raw`${n}${field ? String.raw`\s*\.\s*${field}\b` : ''}`;
  return new RegExp(
    String.raw`(?<![.\w])${at}(?:\s*\.\s*\w+|\s*\[[^\]]*\])*(?:${ASSIGN}|\s*(?:\+\+|--))|(?<!&)&\s*${at}\b`,
  ).test(s);
};

export function analyse(code) {
  const S = strip(code);
  if (/\bshx/.test(S)) fail('names taken');
  let G = 0;
  for (const m of S.matchAll(/@group\(\s*(\d+)/g)) G = Math.max(G, +m[1] + 1);
  if (G !== 2) fail('bind groups');
  const F = functions(S),
    vs = F.get('vs'),
    fs = F.get('fs');
  if (!vs || !fs || !/@vertex/.test(vs.attr) || !/@fragment/.test(fs.attr)) fail('no vs or fs');
  const va = /^@builtin\(\s*vertex_index\s*\)\s*([A-Za-z_]\w*)\s*:\s*u32$/.exec(vs.args);
  if (!va || !/^\w+$/.test(vs.ret)) fail('vertex inputs');
  const fa = splitTop(fs.args);
  const a0 = /^([A-Za-z_]\w*)\s*:\s*(\w+)$/.exec(fa[0] || ''),
    a1 = fa[1] ? /^@builtin\(\s*front_facing\s*\)\s*([A-Za-z_]\w*)\s*:\s*bool$/.exec(fa[1]) : null;
  if (
    !a0 ||
    a0[2] !== vs.ret ||
    fa.length > 2 ||
    (fa[1] && !a1) ||
    !/^@location\(\s*0u?\s*\)\s*vec4(f|<f32>)$/.test(fs.ret)
  )
    fail('fragment signature');
  const M = members(S, vs.ret);
  if (!M) fail('varyings');
  const pos = M.find((m) => /@builtin\(\s*position\s*\)/.test(m.attr));
  if (!pos) fail('no position');
  for (const m of M) {
    if (m === pos) continue;
    m.flat = /@interpolate\(\s*flat/.test(m.attr);
    if (!m.flat && (!WIDTH[m.type] || /@interpolate\(\s*(linear|[^)]*(centroid|sample))/.test(m.attr)))
      fail('varying ' + m.name);
  }
  const I = a0[1],
    FF = a1 ? a1[1] : null;
  const R = reach(F, fs.body);
  for (const n of R) {
    const b = F.get(n).body;
    if (/\b(textureSample|textureSampleBias|textureSampleCompare)\s*\(/.test(b)) fail('implicit gradients in ' + n);
    if (/\b(dpdx|dpdy|fwidth)(Fine|Coarse)?\s*\(/.test(b)) fail('derivatives in ' + n);
    if (/\bdiscard\b/.test(b)) fail('discard in ' + n);
  }
  if (/\b(textureSample|textureSampleBias|textureSampleCompare)\s*\(|\bdiscard\b/.test(fs.body))
    fail('implicit gradients or discard');
  if (/\b(textureStore|atomic\w+)\s*\(/.test(S)) fail('side effects');
  const names = [I];
  const cp = new RegExp(String.raw`^\s*(?:var|let)\s+(\w+)\s*(?::\s*${vs.ret}\s*)?=\s*${I}\s*;`).exec(fs.body);
  if (cp) names.push(cp[1]);
  const c0 = cp ? cp[0].length : 0;
  const byName = new Map(M.map((m) => [m.name, m]));
  const IN = `(?:${names.join('|')})`;
  const vref = new RegExp(String.raw`^(${IN})\s*\.\s*(\w+)((?:\.[xyzwrgba]{1,4})?)$`);
  const intact = (n, f, upto) =>
    byName.has(f) &&
    f !== pos.name &&
    !byName.get(f).flat &&
    (n === I ||
      !(
        writes(fs.body.slice(c0, upto), n, f) ||
        new RegExp(String.raw`(?<![.\w])${n}${ASSIGN}|(?<!&)&\s*${n}\b(?!\s*\.)`).test(fs.body.slice(c0, upto))
      ));
  const alias = new Map();
  for (const m of fs.body.matchAll(/\b(let|var)\s+(\w+)\s*(?::\s*[\w<>]+\s*)?=\s*([^;]+);/g)) {
    const [, kind, n, rhs] = m;
    if (alias.has(n)) {
      alias.set(n, null);
      continue;
    }
    const q = new RegExp(String.raw`^normalize\(\s*(${IN})\s*\.\s*(\w+)\s*\)$`).exec(rhs.trim());
    alias.set(
      n,
      q && intact(q[1], q[2], m.index) && byName.get(q[2]).type === 'vec3f' && depthAt(fs.body, m.index) === 0
        ? { f: q[2], at: m.index + m[0].length, kind }
        : null,
    );
  }
  const need = new Map(),
    norms = new Map();
  const fieldD = (f) => {
    if (!need.has(f)) need.set(f, need.size);
    return need.get(f);
  };
  const DER = /\b(dpdx|dpdy|fwidth)(Fine|Coarse)?\s*\(/g;
  let out = '',
    last = 0,
    dm;
  while ((dm = DER.exec(fs.body))) {
    const p0 = dm.index + dm[0].length - 1,
      p1 = close(fs.body, p0, '(', ')');
    if (p1 < 0) fail('derivative');
    const arg = fs.body.slice(p0 + 1, p1 - 1).trim();
    let dx = null,
      dy = null,
      q = vref.exec(arg);
    if (q && intact(q[1], q[2], dm.index)) {
      const k = fieldD(q[2]);
      dx = `shxDX${k}${q[3]}`;
      dy = `shxDY${k}${q[3]}`;
    } else if ((q = /^(\w+)$/.exec(arg)) && alias.get(q[1]) && alias.get(q[1]).at <= dm.index) {
      const A = alias.get(q[1]),
        n = q[1];
      let between = fs.body.slice(A.at, dm.index);
      if (dm[1] === 'fwidth')
        between = between.replace(new RegExp(String.raw`(?<![.\w])${n}\s*=\s*-\s*${n}\s*;`, 'g'), '');
      if (A.kind === 'let' || !writes(between, n)) {
        const k = fieldD(A.f);
        norms.set(k, A.f);
        dx = `shxNX${k}`;
        dy = `shxNY${k}`;
      }
    }
    if (!dx) fail(`derivative of ${arg}`);
    out +=
      fs.body.slice(last, dm.index) + (dm[1] === 'dpdx' ? dx : dm[1] === 'dpdy' ? dy : `(abs(${dx}) + abs(${dy}))`);
    last = p1;
    DER.lastIndex = p1;
  }
  const body = out + fs.body.slice(last);
  let rest = S;
  for (const f of [...F.values()].filter((f) => /@(vertex|fragment|compute)/.test(f.attr)).sort((a, b) => b.at - a.at))
    rest = rest.slice(0, f.at) + rest.slice(f.end);
  return { S, F, vs, fs, I, FF, names, M, pos, body, need, norms, G, rest, vi: va[1], byName };
}

const QUAD = `@vertex fn shxQ(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.5, 1.0); }\n`;

function resolveCode(A, body, ret = 'vec4f', retAttr = '@location(0) vec4f', extra = '') {
  const { M, pos, need, norms, G } = A,
    P = pos.name;
  const lerp = (f, w) => `(shxA.${f} + (shxB.${f} - shxA.${f}) * ${w}.x + (shxC.${f} - shxA.${f}) * ${w}.y)`;
  const grad = (f, w) => `((shxB.${f} - shxA.${f}) * ${w}.x + (shxC.${f} - shxA.${f}) * ${w}.y)`;
  let glob = '',
    pre = '';
  for (const [f, k] of need) {
    const t = A.byName.get(f).type;
    glob += `var<private> shxDX${k}: ${t}; var<private> shxDY${k}: ${t};\n`;
    pre += `  shxDX${k} = ${grad(f, 'shxGX')}; shxDY${k} = ${grad(f, 'shxGY')};\n`;
  }
  for (const [k, f] of norms) {
    glob += `var<private> shxNX${k}: vec3f; var<private> shxNY${k}: vec3f;\n`;
    pre += `  { let shxV = shxO.${f}; let shxL = inverseSqrt(max(dot(shxV, shxV), 1e-20)); let shxU = shxV * shxL;
    shxNX${k} = (shxDX${k} - shxU * dot(shxU, shxDX${k})) * shxL; shxNY${k} = (shxDY${k} - shxU * dot(shxU, shxDY${k})) * shxL; }\n`;
  }
  return `${A.rest}
fn vs(${A.vi}: u32) -> ${A.vs.ret} {${A.vs.body}}
fn fs(${A.I}: ${A.vs.ret}${A.FF ? `, ${A.FF}: bool` : ''}) -> ${ret} {${body}}
@group(${G}) @binding(0) var shxT: texture_2d<u32>;
@group(${G}) @binding(1) var<storage, read> shxI: array<u32>;
${
  A.soft
    ? `@group(${G}) @binding(30) var<uniform> shxM: vec4f;
@group(${G}) @binding(31) var shxLo: texture_2d<u32>;
//
fn shxAt(p: vec2f) -> vec2f { if (shxM.x < 1.5) { return p; } let q = vec2i(p); return vec2f(q * 2 + ((q.x + q.y) & 1)) + 0.5; }`
    : ''
}
${glob}${extra}
${QUAD}
fn shxW(a: vec4f, b: vec4f, c: vec4f, n: vec2f) -> vec3f {
  let r0 = a.xy - n * a.w; let r1 = b.xy - n * b.w; let r2 = c.xy - n * c.w;
  let w = vec3f(r1.x * r2.y - r1.y * r2.x, r2.x * r0.y - r2.y * r0.x, r0.x * r1.y - r0.y * r1.x);
  let s = w.x + w.y + w.z; return w / select(s, 1e-30, abs(s) < 1e-30);
}
@fragment fn shxF(@builtin(position) shxP: vec4f) -> ${retAttr} {
  let shxRaw = textureLoad(shxT, vec2i(shxP.xy), 0).x;
  if (shxRaw == 0u) { discard; }${A.soft ? ' if (shxM.y > 0.5 && textureLoad(shxLo, vec2i(shxP.xy) / 2, 0).x != 0u) { discard; }' : ''}
  let shxFF = (shxRaw & 0x80000000u) != 0u;
  let shxK = ((shxRaw & 0x7fffffffu) - 1u) * 3u;
  let shxA = vs(shxI[shxK]); let shxB = vs(shxI[shxK + 1u]); let shxC = vs(shxI[shxK + 2u]);
${A.soft ? `  let shxF2 = shxAt(shxP.xy); let shxE = shxM.zw; let shxD = shxE;` : `  let shxF2 = shxP.xy; let shxE = 1.0 / vec2f(textureDimensions(shxT)); let shxD = shxE;`}
  let shxN = (shxF2 * shxE * 2.0 - 1.0) * vec2f(1.0, -1.0);
  let shxB0 = shxW(shxA.${P}, shxB.${P}, shxC.${P}, shxN).yz;
  let shxGX = shxW(shxA.${P}, shxB.${P}, shxC.${P}, shxN + vec2f(2.0 * shxD.x, 0.0)).yz - shxB0;
  let shxGY = shxW(shxA.${P}, shxB.${P}, shxC.${P}, shxN - vec2f(0.0, 2.0 * shxD.y)).yz - shxB0;
  var shxO = shxA;
  let shxH = ${lerp(P, 'shxB0')};
  shxO.${P} = vec4f(shxF2, shxH.z / shxH.w, 1.0 / shxH.w);
${M.filter((m) => m !== pos && !m.flat)
  .map((m) => `  shxO.${m.name} = ${lerp(m.name, 'shxB0')};`)
  .join('\n')}
${pre}  return fs(shxO${A.FF ? ', shxFF' : ''});
}
`;
}

function splitCode(A, maxBytes, maxTargets) {
  const { F, body, S } = A;
  let hit = null;
  for (const m of body.matchAll(/\b(var|let)\s+(\w+)\s*(?::\s*(\w+)\s*)?=\s*(\w+)\s*\(\s*(\w+)\s*\)\s*;/g)) {
    const f = F.get(m[4]);
    if (!f || !/^\w+$/.test(f.ret) || WIDTH[f.ret]) continue;
    const SM = members(S, f.ret);
    if (!SM || SM.length < 6 || SM.some((q) => !WIDTH[q.type] || q.attr)) continue;
    if (depthAt(body, m.index) !== 0) continue;
    if (hit) return null;
    hit = { m, f, SM };
  }
  if (!hit) return null;
  const { m, f, SM } = hit,
    before = body.slice(0, m.index),
    after = body.slice(m.index + m[0].length);
  if (/\breturn\b/.test(before)) return null;
  const priv = [...S.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((q) => q[1]);
  const inner = [...reach(F, f.body)]
    .map((n) => F.get(n).body)
    .concat(f.body)
    .join('\n');
  const later = [...reach(F, after)]
    .map((n) => F.get(n).body)
    .concat(after)
    .join('\n');
  for (const p of priv) if (writes(inner, p) && new RegExp(String.raw`(?<![.\w])${p}\b`).test(later)) return null;
  const slots = [],
    order = SM.map((q, i) => ({ ...q, i, w: WIDTH[q.type] })).sort((a, b) => b.w - a.w);
  const fill = [];
  for (const q of order) {
    let t = fill.findIndex((u) => u + q.w <= 4);
    if (t < 0) {
      t = fill.length;
      fill.push(0);
    }
    slots[q.i] = { t, o: fill[t], w: q.w, name: q.name };
    fill[t] += q.w;
  }
  const n = fill.length;
  if (n * 8 > maxBytes || n > maxTargets) return null;
  const v = m[2];
  const pack = fill
    .map((_, t) => {
      const parts = slots
        .filter((s) => s.t === t)
        .sort((a, b) => a.o - b.o)
        .map((s) => `${v}.${s.name}`);
      for (let k = fill[t]; k < 4; k++) parts.push('0.0');
      return `shxG.t${t} = vec4f(${parts.join(', ')});`;
    })
    .join(' ');
  const unpack = `${f.ret}(${slots.map((s) => `shxG${s.t}.${'xyzw'.slice(s.o, s.o + s.w)}`).join(', ')})`;
  const decl = `struct shxGO { ${fill.map((_, t) => `@location(${t}) t${t}: vec4f`).join(', ')} };\n`;
  const first = resolveCode(A, `${before}${m[0]}\n  var shxG: shxGO; ${pack} return shxG;\n`, 'shxGO', 'shxGO', decl);
  const load = fill
    .map(
      (_, t) =>
        `let shxG${t} = textureLoad(shxS${t}, vec2i(${A.soft ? `floor(${A.I}.${A.pos.name}.xy / shxM.x)` : `${A.I}.${A.pos.name}.xy`}), 0);`,
    )
    .join(' ');
  const second = resolveCode(
    A,
    `${before}${load} ${m[1]} ${v} = ${unpack};${after}`,
    'vec4f',
    '@location(0) vec4f',
    fill.map((_, t) => `@group(${A.G}) @binding(${2 + t}) var shxS${t}: texture_2d<f32>;\n`).join(''),
  );
  return { first, second, n };
}

function idCode(code) {
  const S = strip(code),
    F = functions(S),
    vs = F.get('vs');
  if (!vs || /\bshx/.test(S) || /@group\(\s*[1-9]/.test(S)) fail('prepass shape');
  const va = /^@builtin\(\s*vertex_index\s*\)\s*([A-Za-z_]\w*)\s*:\s*u32$/.exec(vs.args);
  if (!va || !/^(@invariant\s*)?@builtin\(\s*position\s*\)\s*(@invariant\s*)?vec4(f|<f32>)$/.test(vs.ret))
    fail('prepass shape');
  let rest = S;
  for (const f of [...F.values()].filter((f) => /@(vertex|fragment|compute)/.test(f.attr)).sort((a, b) => b.at - a.at))
    rest = rest.slice(0, f.at) + rest.slice(f.end);
  return `${rest}
fn vs(${va[1]}: u32) -> vec4f {${vs.body}}
@group(1) @binding(0) var<storage, read> shxOwn: array<vec2u>;
struct shxO { @invariant @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn shxV(@builtin(vertex_index) i: u32) -> shxO {
  let w = shxOwn[i]; var o: shxO; o.p = vs(w.x); o.id = w.y; return o;
}
@vertex fn shxV0(@builtin(vertex_index) i: u32) -> shxO { var o: shxO; o.p = vs(i); o.id = 0u; return o; }
@fragment fn shxF(i: shxO, @builtin(front_facing) ff: bool) -> @location(0) u32 {
  return select(i.id | select(0u, 0x80000000u, ff), 0u, i.id == 0u);
}
`;
}

function strideOf(code) {
  const S = strip(code || '');
  const g = /const\s+GW\s*(?::\s*u32\s*)?=\s*(\d+)u?\s*;/.exec(S);
  const vb = /@group\(0\)\s*@binding\(1\)\s*var<storage,\s*read>\s*(\w+)\s*:\s*array<u32>/.exec(S);
  if (!g || !vb) return 0;
  const f = new RegExp(
    String.raw`fn\s+\w+\(\s*(\w+)\s*:\s*u32\s*\)\s*->\s*vec3f\s*\{\s*let\s+(\w+)\s*=\s*\1\s*\*\s*GW\s*;\s*return\s+vec3f\(\s*bitcast<f32>\(\s*${vb[1]}\[\s*\2\s*\]\s*\)\s*,\s*bitcast<f32>\(\s*${vb[1]}\[\s*\2\s*\+\s*1u?\s*\]\s*\)\s*,\s*bitcast<f32>\(\s*${vb[1]}\[\s*\2\s*\+\s*2u?\s*\]\s*\)\s*\)\s*;`,
  );
  return f.test(S) && /struct\s+U\s*\{\s*vp\s*:\s*mat4x4f/.test(S) && /u\.vp\s*\*/.test(S) ? +g[1] : 0;
}

const RUN = 256 * 3;

function clusters(I, F, W, ni) {
  const n = Math.ceil(ni / RUN),
    B = new Float32Array(n * 6);
  for (let c = 0; c < n; c++) {
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    const e = Math.min(ni, (c + 1) * RUN);
    for (let i = c * RUN; i < e; i++) {
      const o = I[i] * W,
        x = F[o],
        y = F[o + 1],
        z = F[o + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    B[c * 6] = x0;
    B[c * 6 + 1] = y0;
    B[c * 6 + 2] = z0;
    B[c * 6 + 3] = x1;
    B[c * 6 + 4] = y1;
    B[c * 6 + 5] = z1;
  }
  return B;
}

function planes(M, P) {
  let k = 0;
  const put = (a, b, c, d) => {
    const l = Math.hypot(a, b, c) || 1;
    P[k++] = a / l;
    P[k++] = b / l;
    P[k++] = c / l;
    P[k++] = d / l;
  };
  for (const r of [0, 1])
    for (const s of [1, -1]) put(M[3] + s * M[r], M[7] + s * M[4 + r], M[11] + s * M[8 + r], M[15] + s * M[12 + r]);
  put(M[3], M[7], M[11], M[15]);
  return P;
}
function inside(B, c, P, pad) {
  const o = c * 6;
  for (let k = 0; k < 20; k += 4) {
    const a = P[k],
      b = P[k + 1],
      d = P[k + 2];
    if (
      a * (a > 0 ? B[o + 3] : B[o]) + b * (b > 0 ? B[o + 4] : B[o + 1]) + d * (d > 0 ? B[o + 5] : B[o + 2]) + P[k + 3] <
      -pad
    )
      return false;
  }
  return true;
}

function owners(I, nv, ni, ranges) {
  const cap = nv + ni / 3,
    own = new Uint32Array(cap * 2),
    J = new Uint32Array(ni);
  for (let i = 0; i < nv; i++) own[i * 2] = i;
  let top = nv;
  for (const [s, n] of ranges)
    for (let i = s; i < s + n; i += 3) {
      const a = I[i],
        b = I[i + 1],
        c = I[i + 2];
      let x, y, z;
      if (!own[a * 2 + 1]) {
        x = a;
        y = b;
        z = c;
      } else if (!own[b * 2 + 1]) {
        x = b;
        y = c;
        z = a;
      } else if (!own[c * 2 + 1]) {
        x = c;
        y = a;
        z = b;
      } else {
        x = top++;
        own[x * 2] = a;
        y = b;
        z = c;
      }
      own[x * 2 + 1] = i / 3 + 1;
      J[i] = x;
      J[i + 1] = y;
      J[i + 2] = z;
    }
  return { own: own.subarray(0, top * 2), J };
}

function upload(d, data, usage) {
  const b = d.createBuffer({
    size: Math.max(16, Math.ceil(data.byteLength / 4) * 4),
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
  return b;
}

async function compile(d, code, label) {
  const desc = { code, label: 'speed-host-' + label };
  let m;
  if (RAW)
    try {
      m = RAW.call(d, desc);
    } catch (e) {
      m = null;
    }
  m ||= d.createShaderModule(desc);
  const info = await m.getCompilationInfo(),
    err = info.messages.find((x) => x.type === 'error');
  if (err) throw new Error(`${label}: ${err.message}`);
  return m;
}

function recorder() {
  const R = { cmds: [], odd: false, pipe: null, ib: null, fmt: null, bg: null };
  R.p = {
    setPipeline(p) {
      R.pipe = p;
    },
    setBindGroup(i, g, ...more) {
      if (i !== 1 || more.length) R.odd = true;
      R.bg = g;
    },
    setIndexBuffer(b, f, o) {
      R.ib = b;
      R.fmt = f;
      if (o) R.odd = true;
    },
    drawIndexed(n, inst = 1, first = 0, bv = 0, fi = 0) {
      if (inst !== 1 || bv || fi || R.fmt !== 'uint32') R.odd = true;
      if (n) R.cmds.push({ pipe: R.pipe, ib: R.ib, bg: R.bg, first, n });
    },
  };
  R.proxy = new Proxy(R.p, {
    get: (o, k) =>
      o[k] ||
      (() => {
        R.odd = true;
      }),
  });
  R.run = (draw, list, pipe, cut, skip) => {
    R.cmds = [];
    R.odd = false;
    R.pipe = R.ib = R.bg = null;
    try {
      draw(R.proxy, list, pipe, cut, skip);
    } catch (e) {
      R.odd = true;
    }
    return R.odd ? null : R.cmds;
  };
  return R;
}

let pre = null;
function begin({ d, G }) {
  let give;
  const late = new Promise((r) => (give = r));
  const p = make({ d, G, U: new Float32Array(0), late });
  p.catch(() => {});
  pre = { d, G, p, give };
}

async function make(C) {
  let { d, G, U, draw } = C;
  const t0 = performance.now(),
    info = (SH.info.set = {});
  const dz = PIPES.get(G.pZ),
    ds = PIPES.get(G.pS);
  const zcode = dz && SEEN.get(dz.vertex.module),
    scode = ds && ds.fragment && SEEN.get(ds.fragment.module);
  if (!zcode) {
    info.off = 'prepass not seen';
    return null;
  }
  const W = strideOf(zcode);
  if (!W || !(U instanceof Float32Array)) {
    info.off = 'vertex layout';
    return null;
  }
  let Z = null,
    soft = null;
  if (flag('setShade'))
    try {
      if (
        !scode ||
        ds.vertex.module !== ds.fragment.module ||
        ds.vertex.entryPoint !== 'vs' ||
        ds.fragment.entryPoint !== 'fs'
      )
        fail('surface pipeline not seen');
      const tg = ds.fragment.targets || [],
        q = ds.depthStencil || {},
        zq = dz.depthStencil || {};
      if (
        tg.length !== 1 ||
        tg[0].blend ||
        (tg[0].writeMask !== undefined && tg[0].writeMask !== 15) ||
        q.depthWriteEnabled ||
        q.depthCompare !== 'greater-equal' ||
        !zq.depthWriteEnabled ||
        zq.depthCompare !== 'greater' ||
        dz.fragment
      )
        fail('pipeline state');
      for (const x of [ds, dz])
        if (
          (x.primitive &&
            ((x.primitive.cullMode && x.primitive.cullMode !== 'none') ||
              (x.primitive.topology && x.primitive.topology !== 'triangle-list') ||
              x.primitive.frontFace === 'cw')) ||
          (x.multisample && x.multisample.count > 1) ||
          x.vertex.constants ||
          (x.fragment && x.fragment.constants) ||
          (x.vertex.buffers && x.vertex.buffers.length)
        )
          fail('pipeline state');
      const A = analyse(scode);
      const softP =
        tg[0].format === HDR
          ? makeSoft(d, HDR).catch((e) => {
              info.soft = String(e && e.message).slice(0, 120);
              return null;
            })
          : Promise.resolve(null);
      A.soft = !!flag('setSoft') && tg[0].format === HDR;
      const L = d.limits,
        sp = flag('setSplit') ? splitCode(A, L.maxColorAttachmentBytesPerSample, L.maxColorAttachments) : null;
      const ent = [
        { binding: 0, visibility: 2, texture: { sampleType: 'uint' } },
        { binding: 1, visibility: 2, buffer: { type: 'read-only-storage' } },
        ...(A.soft
          ? [
              { binding: 30, visibility: 2, buffer: { type: 'uniform' } },
              { binding: 31, visibility: 2, texture: { sampleType: 'uint' } },
            ]
          : []),
      ];
      const L2 = d.createBindGroupLayout({ entries: ent }),
        LI = d.createBindGroupLayout({
          entries: [{ binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } }],
        });
      const lay = d.createPipelineLayout({ bindGroupLayouts: [G.L0, G.L1, L2] });
      const full = (m, layout, targets, label) =>
        d.createRenderPipelineAsync({
          label: 'speed-host-' + label,
          layout,
          primitive: { topology: 'triangle-list' },
          vertex: { module: m, entryPoint: 'shxQ' },
          fragment: { module: m, entryPoint: 'shxF', targets },
        });
      const layI = d.createPipelineLayout({ bindGroupLayouts: [G.L0, LI] });
      const idP = compile(d, idCode(zcode), 'set-id').then((m) =>
        Promise.all(
          ['shxV', 'shxV0'].map((v) =>
            d.createRenderPipelineAsync({
              label: 'speed-host-set-id',
              layout: layI,
              primitive: { topology: 'triangle-list' },
              vertex: { module: m, entryPoint: v },
              fragment: { module: m, entryPoint: 'shxF', targets: [{ format: 'r32uint' }] },
              depthStencil: { format: zq.format, depthWriteEnabled: true, depthCompare: 'greater' },
            }),
          ),
        ),
      );
      idP.catch(() => {});
      const out = [{ format: tg[0].format }];
      let passes = null;
      if (sp)
        try {
          const L3 = d.createBindGroupLayout({
            entries: [
              ...ent,
              ...Array.from({ length: sp.n }, (_, i) => ({ binding: 2 + i, visibility: 2, texture: {} })),
            ],
          });
          const lay3 = d.createPipelineLayout({ bindGroupLayouts: [G.L0, G.L1, L3] });
          const [a, b] = await Promise.all([
            compile(d, sp.first, 'set-surf').then((m) =>
              full(
                m,
                lay,
                Array.from({ length: sp.n }, () => ({ format: HDR })),
                'set-surf',
              ),
            ),
            SH.svHold ? null : compile(d, sp.second, 'set-light').then((m) => full(m, lay3, out, 'set-light')),
          ]);
          passes = { a, b, n: sp.n, L3 };
          if (!b) {
            let g = null;
            const sv = (passes.sv = {
              light: sp.second,
              held: true,
              stock: null,
              pick: null,
              build: (code) => full(RAW.call(d, { code, label: 'speed-host-set-light' }), lay3, out, 'set-light'),
              general: () =>
                (g ||= sv.build(sp.second).then(
                  (p) => {
                    sv.stock = p;
                    if (sv.Z && !sv.Z.b) sv.Z.b = p;
                    return p;
                  },
                  () => null,
                )),
            });
            if (SH.svLate && SH.svLate.take) SH.svLate.take(sv);
            else SH.svLate = sv;
          }
        } catch (e) {
          info.split = String(e.message).slice(0, 120);
        }
      if (!passes)
        passes = { b: await full(await compile(d, resolveCode(A, A.body), 'set-shade'), lay, out, 'set-shade'), n: 0 };
      const [id, id0] = await idP;
      Z = { ...passes, id, id0, L2, LI, pZ: G.pZ, pS: G.pS };
      info.shade = Z.n ? 'split' : 'once';
      soft = await softP;
      Z.soft = A.soft;
      if (soft) info.soft = 1;
    } catch (e) {
      info.shade = 'off: ' + String(e && e.message).slice(0, 120);
      Z = null;
    }
  const zf = functions(strip(zcode)),
    zv = zf.get('vs'),
    sw = zf.get('sway');
  const still =
    !!zv &&
    !!sw &&
    /^letq=unpack4x8unorm\(VB\[i\*GW\+8u\]\);returnu\.vp\*vec4f\(sway\(vpos\(i\),q\.y,q\.z\),1\.0\);$/.test(
      zv.body.replace(/\s+/g, ''),
    ) &&
    /letamp=u\.k1\.x\*w\*w\*\(0\.5\+gust\);/.test(sw.body.replace(/\s+/g, ''));
  const cullOn = !!flag('setCull') && still;
  if (!Z && !cullOn) return null;
  const rec = recorder();
  let geo = null,
    T = null,
    dead = false;
  const drop = () => {
    if (geo) for (const b of geo.bufs) b.destroy();
    geo = null;
  };
  const scene = (D, sc) => {
    drop();
    try {
      if (
        !D ||
        !sc ||
        !(D.I instanceof Uint32Array) ||
        !(D.U instanceof Uint32Array) ||
        !D.H ||
        !Array.isArray(D.H.chunks)
      )
        return;
      const nv = D.nv,
        ni = D.ni;
      if (!(nv > 0) || !(ni > 0) || D.U.length < nv * W || D.I.length < ni || ni % 3) return;
      const F = new Float32Array(D.U.buffer, D.U.byteOffset, nv * W);
      const g = { sc, ni, bufs: [], B: cullOn ? clusters(D.I, F, W, ni) : null, ok: false };
      geo = g;
      if (!Z || ni / 3 > 0x7ffffff) return;
      const all = (sc.H && sc.H.chunks) || D.H.chunks;
      const zc = rec.run(draw, all, G.pZ, null),
        fc = zc && rec.run(draw, all, G.pS, G.pC);
      if (!zc || !fc) {
        info.shade = 'off: drawing not recognised';
        return;
      }
      const mine = fc.filter((c) => c.pipe === G.pS);
      if (!mine.length || [...zc, ...fc].some((c) => c.ib !== sc.ib || c.first % 3 || c.n % 3 || c.first + c.n > ni)) {
        info.shade = 'off: drawing not recognised';
        return;
      }
      const cover = new Uint8Array(ni / 3);
      for (const c of zc) {
        if (c.pipe !== G.pZ) {
          info.shade = 'off: prepass differs';
          return;
        }
        cover.fill(1, c.first / 3, (c.first + c.n) / 3);
      }
      for (const c of mine)
        for (let t = c.first / 3; t < (c.first + c.n) / 3; t++) {
          if (cover[t] !== 1) {
            info.shade = 'off: prepass differs';
            return;
          }
          cover[t] = 2;
        }
      g.other = [];
      for (let t = 0; t < cover.length; t++)
        if (cover[t] === 1) {
          let u = t + 1;
          while (u < cover.length && cover[u] === 1) u++;
          g.other.push([t * 3, u * 3]);
          t = u;
        }
      const O = owners(
        D.I,
        nv,
        ni,
        mine.map((c) => [c.first, c.n]),
      );
      const __x = sc.__ld;
      g.own = upload(d, O.own, GPUBufferUsage.STORAGE);
      g.J = upload(d, O.J, GPUBufferUsage.INDEX);
      g.I = __x ? __x.visIndex(d, g, O.J, zcode, idCode) : upload(d, D.I.subarray(0, ni), GPUBufferUsage.STORAGE);
      g.bufs.push(g.own, g.J, g.I);
      g.gI = d.createBindGroup({ layout: Z.LI, entries: [{ binding: 0, resource: { buffer: g.own } }] });
      g.ok = true;
    } catch (e) {
      info.error = String(e && e.message);
      if (geo) geo.ok = false;
    }
  };
  if (C.late) {
    C = await C.late;
    ({ G, U, draw } = C);
  }
  scene(C.D, C.scene());
  C.D = null;
  info.ms = Math.round(performance.now() - t0);
  if (cullOn) info.cull = 1;
  const fit = (w, h) => {
    if (T && T.w === w && T.h === h && T.geo === geo) return T;
    if (T) {
      for (const t of T.tex) t.destroy();
      if (T.S) for (const t of T.S.tex) t.destroy();
    }
    const mk = (format) =>
      d.createTexture({
        size: [w, h],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    const id = mk('r32uint'),
      gb = Array.from({ length: Z.n }, () => mk(HDR)),
      iv = id.createView(),
      gv = gb.map((t) => t.createView());
    const groups = (iv, gv, k, tex, mask) => {
      const ent = [
        { binding: 0, resource: iv },
        { binding: 1, resource: { buffer: geo.I } },
      ];
      if (Z.soft) {
        const b = upload(d, new Float32Array([k, mask ? 1 : 0, 1 / w, 1 / h]), GPUBufferUsage.UNIFORM);
        tex.push(b);
        ent.push({ binding: 30, resource: { buffer: b } }, { binding: 31, resource: mask || iv });
      }
      return {
        ca: gv.map((view) => ({ view, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' })),
        g2: d.createBindGroup({ layout: Z.L2, entries: ent }),
        g3: Z.n
          ? d.createBindGroup({
              layout: Z.L3,
              entries: [...ent, ...gv.map((resource, i) => ({ binding: 2 + i, resource }))],
            })
          : null,
      };
    };
    const tex = [id, ...gb];
    T = { w, h, geo, tex, iv, gv, groups, ...groups(iv, gv, 1, tex) };
    return T;
  };
  const fitSoft = (dep) => {
    if (T.S && T.S.dep === dep) return T.S;
    if (T.S) for (const t of T.S.tex) t.destroy();
    const S = soft.fit(T.w, T.h, T.iv, dep);
    S.dep = dep;
    const gb = Array.from({ length: Z.n }, () =>
      d.createTexture({
        size: [S.lw, S.lh],
        format: HDR,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    S.tex.push(...gb);
    S.loG = T.groups(
      S.lo,
      gb.map((t) => t.createView()),
      2,
      S.tex,
    );
    S.hiG = T.groups(T.iv, T.gv, 1, S.tex, S.lo);
    return (T.S = S);
  };
  const shade = (e, g, sc, cA, after) => {
    let p;
    if (Z.n) {
      p = e.beginRenderPass({ colorAttachments: g.ca });
      p.setPipeline(Z.a);
      p.setBindGroup(0, sc.g0);
      p.setBindGroup(1, sc.g1);
      p.setBindGroup(2, g.g2);
      p.draw(3);
      p.end();
    }
    p = e.beginRenderPass({ colorAttachments: [cA] });
    p.setPipeline(Z.b);
    p.setBindGroup(0, sc.g0);
    p.setBindGroup(1, sc.g1);
    p.setBindGroup(2, Z.n ? g.g3 : g.g2);
    p.draw(3);
    if (after) after(p);
    p.end();
  };
  const P = new Float64Array(20);
  let pad = 0.15;
  const view = () => {
    planes(U, P);
    const k = C.st && C.st.look;
    pad = 0.1 + 4 * Math.abs(+(k && k.sway) || 0);
    return P.every(Number.isFinite) && (P[16] || P[17] || P[18]);
  };
  let s0 = 0,
    n0 = 0,
    out = null;
  const flush = () => {
    if (n0) out.drawIndexed(n0, 1, s0);
    n0 = 0;
  };
  const add = (s, n) => {
    if (n0 && s === s0 + n0) n0 += n;
    else {
      flush();
      s0 = s;
      n0 = n;
    }
  };
  const runs = (first, n, cull) => {
    if (!cull) {
      add(first, n);
      return;
    }
    const end = first + n,
      B = geo.B;
    for (let i = first; i < end;) {
      const c = Math.floor(i / RUN),
        e = Math.min(end, (c + 1) * RUN);
      if (inside(B, c, P, pad)) add(i, e - i);
      i = e;
    }
  };
  const others = (first, n, cull) => {
    for (const [a, b] of geo.other) {
      const s = Math.max(a, first),
        e = Math.min(b, first + n);
      if (e > s) runs(s, e - s, cull);
    }
  };
  const replay = (p, cmds, cull, skip) => {
    let pipe = null,
      ib = null,
      bg = null;
    out = p;
    n0 = 0;
    for (const c of cmds) {
      if (c.pipe === skip) continue;
      if (c.bg !== bg) {
        flush();
        p.setBindGroup(1, c.bg);
        bg = c.bg;
      }
      if (c.ib !== ib) {
        flush();
        p.setIndexBuffer(c.ib, 'uint32');
        ib = c.ib;
      }
      if (c.pipe !== pipe) {
        flush();
        p.setPipeline(c.pipe);
        pipe = c.pipe;
      }
      runs(c.first, c.n, cull && c.ib === geo.sc.ib && c.first + c.n <= geo.ni);
    }
    flush();
    out = null;
  };
  const live = () => !dead && SH.live && geo && geo.sc === C.scene();
  const die = (e) => {
    dead = true;
    info.error = String(e && e.message);
    console.warn('speed host: set skipped (' + info.error + ')');
  };
  if (Z && Z.sv) Z.sv.Z = Z;
  return {
    sv: (Z && Z.sv) || null,
    svReplay: replay,
    scene,
    cull(p, list, pipe, cut, skip) {
      if (!live() || !geo.B || !flag('setCull')) return false;
      if (geo.sc.__ld && geo.sc.__ld.reflBusy) return false;
      let cmds;
      try {
        cmds = rec.run(draw, list, pipe, cut, skip);
        if (!cmds || !view()) return false;
      } catch (e) {
        die(e);
        return false;
      }
      replay(p, cmds, true, null);
      return true;
    },
    main(e, list, RT, w, h, clear, t, cam, F) {
      if (!live()) return false;
      let zc,
        fc,
        cull,
        use,
        S = null;
      const __x = geo.sc.__ld && geo.sc.__ld.busy ? geo.sc.__ld : null;
      if (__x) list = __x.stock;
      try {
        cull = !!geo.B && !!flag('setCull') && view();
        if (Z && Z.sv && Z.sv.pick) Z.b = Z.sv.pick();
        else if (Z && Z.sv && !Z.b) Z.sv.general();
        const fast = !!(Z && Z.b && geo.ok && flag('setShade') && G.pZ === Z.pZ && G.pS === Z.pS && w > 0 && h > 0);
        if (!fast && !cull) return false;
        zc = rec.run(draw, list, G.pZ, null);
        fc = zc && rec.run(draw, list, G.pS, G.pC);
        if (!zc || !fc) return false;
        use = fast;
        if (__x && __x.plain(e)) use = false;
        if (use) {
          let late = false;
          for (const c of fc) {
            if (c.pipe !== G.pS) late = true;
            else if (late || c.bg || c.ib !== geo.sc.ib) {
              use = false;
              break;
            }
          }
          for (const c of zc) if (c.pipe !== G.pZ || c.ib !== geo.sc.ib || c.first + c.n > geo.ni) use = false;
        }
        if (use) fit(w, h);
        else if (!cull) return false;
      } catch (e) {
        die(e);
        return false;
      }
      if (use && soft && cam && RT.tex && RT.tex.dep === (RT._of && RT._of.get(RT.dep)))
        try {
          if (soft.want(t, cam, F, w, h, RT)) S = fitSoft(RT.dep);
        } catch (err) {
          soft = null;
          S = null;
          info.soft = String(err && err.message);
        }
      const sc = geo.sc,
        load = clear ? 'clear' : 'load';
      const zA = { view: RT.dep, depthLoadOp: load, depthClearValue: 0, depthStoreOp: 'store' };
      const cA = { view: RT.col, loadOp: load, clearValue: [0, 0, 0, 1], storeOp: 'store' };
      if (!use) {
        let p = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: zA });
        p.setBindGroup(0, sc.g0);
        replay(p, zc, cull, null);
        if (__x) __x.drawDepth(p, G.pZ);
        p.end();
        p = e.beginRenderPass({
          colorAttachments: [cA],
          depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        p.setBindGroup(0, sc.g0);
        p.setBindGroup(1, sc.g1);
        replay(p, fc, cull, null);
        if (__x) __x.drawShade(p, G.pS);
        p.end();
        return true;
      }
      const svA = clear && C.st && C.st.__sv && C.st.__sv.ahead && C.st.__sv.ahead(e, t, cam, F, RT);
      if (svA) zA.depthLoadOp = 'load';
      let p = e.beginRenderPass({
        colorAttachments: [{ view: T.iv, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
        depthStencilAttachment: zA,
      });
      p.setBindGroup(0, sc.g0);
      p.setBindGroup(1, geo.gI);
      p.setPipeline(Z.id);
      p.setIndexBuffer(geo.J, 'uint32');
      out = p;
      n0 = 0;
      let rest = false;
      for (const c of fc)
        if (c.pipe === G.pS) runs(c.first, c.n, cull);
        else rest = true;
      flush();
      if (geo.other.length) {
        p.setPipeline(Z.id0);
        p.setIndexBuffer(sc.ib, 'uint32');
        for (const c of zc) others(c.first, c.n, cull);
        flush();
      }
      if (__x) __x.drawIds(p, geo, Z);
      out = null;
      p.end();
      if (__x) __x.clientDepth(e, RT);
      if (S) {
        soft.split(e, S);
        shade(e, S.loG, sc, { view: S.col, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' });
        shade(e, S.hiG, sc, cA, (q) => soft.spread(q, S));
      } else shade(e, T, sc, cA);
      const svDone =
        C.st &&
        C.st.__sv &&
        C.st.__sv.rest(e, sc, rest ? fc : null, cull, RT, sc.__ld && sc.__ld.busy ? sc.__ld : null);
      if (rest && !svDone) {
        p = e.beginRenderPass({
          colorAttachments: [{ view: RT.col, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        p.setBindGroup(0, sc.g0);
        p.setBindGroup(1, sc.g1);
        replay(p, fc, cull, G.pS);
        p.end();
      }
      if (__x && !svDone) __x.clientShade(e, RT);
      return true;
    },
  };
}

export function armSet() {
  SH.watch = null;
  if (!flag('set')) return;
  SH.watch = /^s2-(main|z)$/;
  pre = null;
  SH.hooks.setAhead = begin;
  SH.hooks.set = (C) => {
    const q = pre;
    pre = null;
    const p =
      q &&
      q.d === C.d &&
      q.G.pZ === C.G.pZ &&
      q.G.pS === C.G.pS &&
      q.G.L0 === C.G.L0 &&
      q.G.L1 === C.G.L1 &&
      C.U instanceof Float32Array
        ? (q.give(C), q.p)
        : make(C);
    return p.catch((e) => {
      console.warn('speed host: set skipped:', e && e.message);
      return null;
    });
  };
}
