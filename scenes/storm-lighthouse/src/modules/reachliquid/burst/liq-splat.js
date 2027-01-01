import { scratchBuffer } from '../../../engine/scratch.js';

import { setup as tuned } from './liq-splat-tuned.js';

const OFFS = ['speedBurst', 'speedBurstSplat'];
const SMALL = 48,
  MID = 4096,
  LANES = 16,
  MIDCAP = 98304;
const FIX = '65536.0';

const need = (c, what) => {
  if (!c) throw new Error('burst shader not recognised: ' + what);
  return c;
};
const clean = (s) => s.replace(/\/\/[^\n]*/g, '');
const norm = (s) => s.split(/\s+/).join(' ').trim();
function body(s, head) {
  const m = need(s.match(head), String(head).slice(0, 30));
  let k = m.index + m[0].length - 1,
    d = 0;
  const i = k;
  for (; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) break;
  }
  return { m, start: m.index, end: k + 1, text: s.slice(i + 1, k) };
}
const VS =
  /@vertex\s+fn\s+(\w+)\s*\(\s*@builtin\(vertex_index\)\s*(\w+)\s*:\s*u32\s*,\s*@builtin\(instance_index\)\s*(\w+)\s*:\s*u32\s*\)\s*->\s*(\w+)\s*\{/;
const FS = /@fragment\s+fn\s+(\w+)\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)\s*\{/;
const SIZE = { f32: 1, vec2f: 2, vec3f: 3, vec4f: 4 };
function members(s, name) {
  return body(s, new RegExp(`struct\\s+${name}\\s*\\{`))
    .text.split(/,(?![^<(]*[>)])/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = need(x.match(/^(.*?)\b(\w+)\s*:\s*(.+)$/s), 'struct ' + name);
      return {
        name: m[2],
        type: m[3].trim().replace(/\s/g, '').replace(/<f32>/g, 'f'),
        pos: /@builtin\(position\)/.test(m[1]),
        flat: /flat/.test(m[1]),
        loc: +(m[1].match(/@location\((\d+)\)/) || [0, -1])[1],
      };
    });
}
const splitTop = (s) => {
  const o = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') d++;
    else if (c === ')') d--;
    else if (c === ',' && !d) {
      o.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  o.push(s.slice(a).trim());
  return o;
};

export function leanComp(COMP) {
  if (typeof COMP !== 'string') return null;
  let comp = clean(COMP);
  const tex = (b) => (comp.match(new RegExp(`@group\\(2\\)\\s*@binding\\(${b}\\)\\s*var\\s+(\\w+)\\s*:`)) || [])[1];
  const tB = tex(2),
    tC = tex(3);
  if (!tB || !tC) return null;
  const fb =
    /select\(\s*(\w+)\.rgb\s*\/\s*max\(\s*\1\.w\s*,\s*[\d.e-]+\s*\)\s*,\s*((\w+)\.rgb\s*\/\s*max\(\s*\3\.w\s*,\s*[\d.e-]+\s*\))\s*,\s*\3\.w\s*>\s*[\d.e-]+\s*\)/;
  const fm = comp.match(fb);
  if (!fm) return null;
  comp = comp.replace(fb, '$2').replace(new RegExp(`let\\s+${fm[1]}\\s*=\\s*textureLoad\\(\\s*${tC}\\s*,[^;]*;`), '');
  const rest = comp.replace(/@group[^;]*;/g, '');
  if (new RegExp(`\\b${tC}\\b`).test(rest)) return null;
  const use = new RegExp(`texture(?:Load|SampleLevel)\\(\\s*${tB}\\s*,`, 'g');
  for (const u of rest.matchAll(use)) {
    let k = u.index + u[0].length,
      d = 1;
    for (; k < rest.length && d; k++) {
      if (rest[k] === '(') d++;
      else if (rest[k] === ')') d--;
    }
    const after = rest.slice(k),
      before = rest.slice(0, u.index);
    const sw = after.match(/^\.(\w+)/),
      nm = before.match(/(?:let|var)\s+(\w+)\s*=\s*$/);
    if (sw) {
      if (!/^[xyrg]{1,2}$/.test(sw[1])) return null;
    } else if (nm) {
      const r2 = rest.slice(0, u.index - nm[0].length) + after;
      for (const q of r2.matchAll(new RegExp(`(?<![\\w.])${nm[1]}\\b(\\.\\w+)?`, 'g')))
        if (!q[1] || !/^\.[xyrg]{1,2}$/.test(q[1])) return null;
    } else return null;
  }
  return new RegExp(`\\b${tB}\\b`).test(rest.replace(use, '')) ? null : comp;
}

export function build(src, lean) {
  const ACCUM = clean(need(typeof src === 'string' && src, 'source'));
  need(
    /@group\(2\)\s*@binding\(0\)\s*var<uniform>\s*u\s*:/.test(ACCUM) &&
      /@group\(2\)\s*@binding\(1\)\s*var<storage,\s*read>\s*N\s*:/.test(ACCUM),
    'bindings',
  );
  const binds = [...ACCUM.matchAll(/@group\((\d+)\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s*\w+\s*:\s*([^;]+);/g)];
  need(
    binds.every(
      (b) =>
        b[1] === '2' &&
        (+b[2] < 2 || /^texture_(2d|3d)<f32>$/.test(b[4].trim()) || /^<(uniform|storage,\s*read)>$/.test(b[3] || '')),
    ),
    'extra bindings',
  );
  const B0 = Math.max(...binds.map((b) => +b[2])) + 1;
  const qd = need(ACCUM.match(/fn\s+quad\s*\(\s*(\w+)\s*:\s*u32\s*\)\s*->\s*vec2f\s*\{\s*return([^;]*);/), 'quad');
  const qs = qd[2].replace(/\s/g, '').split(qd[1]).join('v');
  need(qs === 'vec2f(f32(v&1u),f32(v>>1u))*2.0-1.0' || qs === 'vec2f(f32(v&1u),f32((v>>1u)&1u))*2.0-1.0', 'quad');
  need(
    !/\b(dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare)\b\s*\(/.test(ACCUM),
    'derivatives',
  );
  const vs = body(ACCUM, VS),
    fs = body(ACCUM, FS);
  const [, VN, VI, II, VT] = vs.m,
    [, FN, FI, , OT] = fs.m;
  const vm = members(ACCUM, VT),
    om = members(ACCUM, OT);
  need(om.length >= 1 && om.length <= 4 && om.every((x, i) => x.type === 'vec4f' && x.loc === i), 'outputs');
  need(
    vm.every((x) => SIZE[x.type]),
    'varyings',
  );
  const P = need(
    vm.find((x) => x.pos),
    'position',
  ).name;
  const smooth = vm.filter((x) => !x.pos && !x.flat),
    flat = vm.filter((x) => x.flat);
  need(smooth.length === 1 && SIZE[smooth[0].type] >= 2, 'varyings');
  const Q = smooth[0].name,
    QS = SIZE[smooth[0].type];
  const qre0 = new RegExp(`\\.\\s*${Q}\\s*=\\s*(?:vec[234]f\\(\\s*)?(\\w+)\\s*[,)]`);
  const qn = need(vs.text.match(qre0), 'quad coordinate')[1];
  const qi = vs.text.search(new RegExp(`let\\s+${qn}\\s*=\\s*quad\\(\\s*${VI}\\s*\\)\\s*;`));
  need(qi >= 0, 'quad call');
  need((vs.text.match(new RegExp(`\\b${VI}\\b`, 'g')) || []).length === 1, 'vertex index use');
  let vt = vs.text;
  const pm = [
    ...vt.matchAll(
      new RegExp(`(\\w+)\\.${P}\\s*=\\s*frame\\.viewProj\\s*\\*\\s*vec4f\\(([^;]*),\\s*1(?:\\.0)?\\s*\\)\\s*;`, 'g'),
    ),
  ];
  const after = pm.length === 1 ? vt.slice(pm[0].index + pm[0][0].length) : '';
  const mid = pm.length === 1 ? vt.slice(qi, pm[0].index).replace(/^[^;]*;/, '') : 'x';
  const one =
    pm.length === 1 &&
    pm[0].index > qi &&
    !mid.trim() &&
    !new RegExp(`(?<![\\w.])${qn}\\b`).test(
      after.replace(new RegExp(`(\\.\\s*${Q}\\s*=\\s*(?:vec[234]f\\(\\s*)?)${qn}\\b`), '$1'),
    );
  let corners = `let sb_v0 = sb_vs(0u, sb_ii); if (!sb_ok) { return; }`;
  if (one) {
    const e = pm[0][2],
      at = (x, y, n) => `{ let ${qn} = vec2f(${x}, ${y}); sb_c${n} = frame.viewProj * vec4f(${e}, 1.0); }`;
    vt =
      vt.slice(0, pm[0].index) +
      at('0.0', '0.0', 0) +
      at('1.0', '0.0', 1) +
      at('0.0', '1.0', 2) +
      ` sb_ok = true; ${pm[0][1]}.${P} = sb_c0;` +
      after;
  } else {
    corners = `let sb_a = sb_vs(0u, sb_ii); let sb_b = sb_vs(1u, sb_ii); if (all(sb_a.${P} == sb_b.${P})) { return; }
  let sb_d = sb_vs(2u, sb_ii); let sb_v0 = sb_a;
  let sb_x1 = 0.5 * (sb_b.${P} - sb_a.${P}); let sb_x2 = 0.5 * (sb_d.${P} - sb_a.${P});
  sb_c0 = sb_a.${P} + sb_x1 + sb_x2; sb_c1 = sb_c0 + sb_x1; sb_c2 = sb_c0 + sb_x2;`;
  }
  const ftx = fs.text.replace(/\bdiscard\s*;/g, 'return sb_none();');
  const strip = (s) => s.replace(/@builtin\(\w+\)|@location\(\d+\)|@interpolate\([^)]*\)/g, '');
  const parts = [
    [vs, `fn sb_vs(${VI}: u32, ${II}: u32) -> ${VT} {${vt}}`],
    [fs, `fn sb_fs(${FI}: ${VT}) -> ${OT} {${ftx}}`],
  ].sort((a, b) => a[0].start - b[0].start);
  const lib = strip(
    ACCUM.slice(0, parts[0][0].start) +
      parts[0][1] +
      ACCUM.slice(parts[0][0].end, parts[1][0].start) +
      parts[1][1] +
      ACCUM.slice(parts[1][0].end),
  );
  const rets = [...fs.text.matchAll(new RegExp(`return\\s+${OT}\\s*\\(([^;]*)\\)\\s*;`, 'g'))];
  const zero = new Set();
  if (rets.length === 1)
    splitTop(rets[0][1]).forEach((a, t) => {
      const m = a.match(/^vec4f\s*\(([^]*)\)$/);
      if (!m) return;
      const c = splitTop(m[1]);
      if (c.length === 4)
        c.forEach((x, i) => {
          if (/^0(\.0*)?$/.test(x)) zero.add(t * 4 + i);
        });
    });
  const chans = [];
  for (let c = 0; c < om.length * 4; c++) if (!zero.has(c) && !(lean && om.length === 3 && c >= 6)) chans.push(c);
  const NC = chans.length;
  const pack = [];
  let off = 0;
  const put = (expr, get, n) => {
    pack.push({ expr, get, n, off });
    off += n;
  };
  if (QS > 2) put(`sb_v0.${Q}`, `sb_v.${Q}`, 4);
  for (const f of flat) put(`sb_v0.${f.name}`, `sb_v.${f.name}`, 4);
  const REC = 3 + pack.length;
  const to4 = (x, n) =>
    n === 4 ? x : n === 3 ? `vec4f(${x}, 0.0)` : n === 2 ? `vec4f(${x}, 0.0, 0.0)` : `vec4f(${x}, 0.0, 0.0, 0.0)`;
  const from4 = (x, n) => (n === 4 ? x : n === 3 ? `${x}.xyz` : n === 2 ? `${x}.xy` : `${x}.x`);
  const sizes = [...(QS > 2 ? [QS] : []), ...flat.map((f) => SIZE[f.type])];
  const setQ = QS === 2 ? `sb_v.${Q} = sb_q;` : `sb_v.${Q}.x = sb_q.x; sb_v.${Q}.y = sb_q.y;`;
  const head = norm(vs.text.slice(0, Math.max(0, vs.text.search(/return\s+\w+\s*;/) + 12)));
  const n1 =
    /let (\w+) = u\.n\.w & 255u; let (\w+) = u\.n\.w >> 8u; let (\w+) = u\.n\.y \* \1; let (\w+) = (\w+) < \3; let (\w+) = select\(u\.n\.y \+ \(\5 - \3\) \/ \2, \5 \/ \1, \4\); let \w+ = select\(\(\5 - \3\) % \2, \5 % \1, \4\); let (\w+) = N\[\6\]; if \(\7\.p\.w <= 0\.0\) \{ return/.exec(
      head,
    );
  const n2 =
    /let (\w+) = u\.n\.w & 255u; let (\w+) = \(u\.n\.w >> 8u\) & 255u; let (\w+) = u\.n\.y \* \1; let (\w+) = (\w+) < \3; var (\w+) = \5 \/ \1; var (\w+) = \5 % \1; if \(!\4\) \{ \6 = (u\.\w+\.\w) \+ \(\5 - \3\) \/ \2; \7 = \(\5 - \3\) % \2; \} let (\w+) = N\[\6\](\.p)?; if \(\9(?:\.p)?\.w <= 0\.0\) \{ return/.exec(
      head,
    );
  const n3 =
    /let (\w+) = u\.n\.w & 255u; let (\w+) = u\.n\.w >> 8u; let (\w+) = u\.n\.y \* \1; let (\w+) = (\w+) < \3; let (\w+) = select\(u\.n\.y \+ \(\5 - \3\) \/ \2, \5 \/ \1, \4\); let \w+ = select\(\(\5 - \3\) % \2, \5 % \1, \4\); if \(N\[\6\]\.p\.w <= 0\.0\) \{ return/.exec(
      head,
    );
  const n4 =
    /let (\w+) = u\.n\.w & 255u; let (\w+) = \(u\.n\.w >> 8u\) & 255u; let (\w+) = (u32\(u\.\w+\.\w\)) \* \1; let (\w+) = (\w+) < \3; var (\w+) = (u\.\w+\.\w) \+ \6 \/ \1; var (\w+) = \6 % \1; if \(!\5\) \{ \7 = (u\.\w+\.\w) \+ \(\6 - \3\) \/ \2; \9 = \(\6 - \3\) % \2; \} let (\w+) = N\[\7\](\.p)?; if \(\11(?:\.p)?\.w <= 0\.0\) \{ return/.exec(
      head,
    );
  const num =
    n1 || n3
      ? { ch: '(u.n.w & 255u)', sc: '(u.n.w >> 8u)', base: 'u.n.y' }
      : n2
        ? { ch: '(u.n.w & 255u)', sc: '((u.n.w >> 8u) & 255u)', base: n2[8] }
        : n4
          ? { ch: '(u.n.w & 255u)', sc: '((u.n.w >> 8u) & 255u)', base: n4[10], cnt: n4[4], b0: n4[8] }
          : null;
  const NB = num?.cnt || 'u.n.y',
    B00 = num?.b0 ? num.b0 + ' + t' : 't';
  const G = (i) => `@group(2) @binding(${B0 + i})`;
  const decl = `
${G(0)} var<storage, read_write> SB_ACC: array<atomic<i32>>;
${G(1)} var<storage, read_write> SB_ARG: array<atomic<u32>>;
${G(2)} var<storage, read_write> SB_LIVE: array<u32>;
${G(3)} var<storage, read_write> SB_BITS: array<atomic<u32>>;
${G(4)} var<uniform> SB_U: SbU;
${G(5)} var<storage, read_write> SB_MID: array<vec4f>;
${G(6)} var<storage, read> SB_CNT: array<u32>;`;
  const cs =
    lib +
    decl +
    /* wgsl */ `
struct SbU { box: vec4i, res: vec4f, n: vec4u };
var<private> sb_c0: vec4f; var<private> sb_c1: vec4f; var<private> sb_c2: vec4f; var<private> sb_ok: bool;
fn sb_none() -> ${OT} { var o: ${OT}; return o; }
fn sb_scr(c: vec4f) -> vec2f { return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * SB_U.res.xy; }
//
//
fn sb_h(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn sb_add(o: u32, v: f32, d: f32) { let f = i32(floor(clamp(v, -4000.0, 4000.0) * ${FIX} + d)); if (f != 0) { atomicAdd(&SB_ACC[o], f); } }
fn sb_fill(v0: ${VT}, m: vec2f, inv: mat2x2f, lo: vec2i, hi: vec2i, lane: i32, step_: i32) {
  var sb_v = v0;
  let sb_sd = sb_h(bitcast<u32>(m.x) ^ sb_h(bitcast<u32>(m.y) ^ bitcast<u32>(v0.${P}.w)));
  let W = u32(SB_U.res.x);
  for (var y = lo.y + lane; y <= hi.y; y += step_) {
    for (var x = lo.x; x <= hi.x; x++) {
      let px = vec2f(f32(x), f32(y)) + 0.5;
      let sb_q = inv * (px - m);
      if (any(abs(sb_q) >= vec2f(1.0))) { continue; }
      sb_v.${P} = vec4f(px, v0.${P}.z / v0.${P}.w, 1.0 / v0.${P}.w);
      ${setQ}
      let sb_o = sb_fs(sb_v);
      let o = (u32(x) + u32(y) * W) * ${NC}u;
      let sb_mx = ${om.map((x) => `max(max(abs(sb_o.${x.name}.x), abs(sb_o.${x.name}.y)), max(abs(sb_o.${x.name}.z), abs(sb_o.${x.name}.w)))`).reduce((a, b) => `max(${a}, ${b})`)};
      if (sb_mx <= 0.0) { continue; }
      var sb_dt = 0.5;
      if (sb_mx * ${FIX} < 64.0) { sb_dt = f32(sb_h(sb_sd ^ (u32(x) * 1973u + u32(y) * 9277u)) & 65535u) / 65536.0; }
      ${chans.map((c, i) => `sb_add(o + ${i}u, sb_o.${om[c >> 2].name}.${'xyzw'[c & 3]}, sb_dt);`).join(' ')}
    }
  }
}
${
  num
    ? `@compute @workgroup_size(64) fn pick(@builtin(global_invocation_id) gid: vec3u) {
  let ch = ${num.ch}; let sc = ${num.sc}; let nb = ${NB} * ch;
  let ns = select(0u, (SB_U.n.x - min(nb, SB_U.n.x)) / max(sc, 1u), sc > 0u);
  let t = gid.x; if (t >= ${NB} + ns) { return; }
  if (t < ${NB}) { if (N[${B00}].p.w > 0.0) { SB_LIVE[atomicAdd(&SB_ARG[16], 1u)] = t; } }
  else { let s = t - ${NB}; if (N[${num.base} + s].p.w > 0.0) { SB_LIVE[${NB} + atomicAdd(&SB_ARG[17], 1u)] = s; } }
}`
    : ''
}
@compute @workgroup_size(64) fn mid(@builtin(global_invocation_id) gid: vec3u) {
  let id = (gid.x + gid.y * 65535u * 64u) / ${LANES}u; if (id >= SB_CNT[2]) { return; }
  let k = id * ${REC}u; let a = SB_MID[k]; let b = SB_MID[k + 1u]; let c = SB_MID[k + 2u];
  var sb_v: ${VT};
  ${pack.map((p, i) => `${p.get} = ${from4(`SB_MID[k + ${3 + i}u]`, sizes[i])};`).join(' ')}
  sb_v.${P} = vec4f(0.0, 0.0, c.z, c.w);
  sb_fill(sb_v, a.xy, mat2x2f(a.zw, b.xy), vec2i(b.zw), vec2i(c.xy), i32(gid.x % ${LANES}u), ${LANES});
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let sb_k = gid.x + gid.y * 65535u * 64u;
  var sb_ii = sb_k;
  ${
    num
      ? `let sb_ch = ${num.ch}; let sb_sc = ${num.sc}; let sb_nb = SB_CNT[0] * sb_ch;
  if (sb_k >= sb_nb + SB_CNT[1] * sb_sc) { return; }
  if (sb_k < sb_nb) { sb_ii = SB_LIVE[sb_k / sb_ch] * sb_ch + sb_k % sb_ch; }
  else { let r = sb_k - sb_nb; sb_ii = ${NB} * sb_ch + SB_LIVE[${NB} + r / sb_sc] * sb_sc + r % sb_sc; }`
      : 'if (sb_k >= SB_U.n.x) { return; }'
  }
  ${corners}
  let sb_m = sb_scr(sb_c0); let e1 = sb_scr(sb_c1) - sb_m; let e2 = sb_scr(sb_c2) - sb_m;
  let bb = sqrt(e1 * e1 + e2 * e2);
  let lo = max(vec2i(ceil(clamp(sb_m - bb - 0.5, vec2f(-1e6), vec2f(1e6)))), SB_U.box.xy); let hi = min(vec2i(floor(clamp(sb_m + bb - 0.5, vec2f(-1e6), vec2f(1e6)))), SB_U.box.zw);
  let sz = hi - lo + 1;
  if (min(min(sb_c0.w, sb_c1.w), sb_c2.w) < 0.5 || (sz.x > 0 && sz.y > 0 && sz.x * sz.y > i32(SB_U.n.y))) { atomicOr(&SB_BITS[sb_ii >> 5u], 1u << (sb_ii & 31u)); atomicAdd(&SB_ARG[19], 1u); return; }
  if (any(hi < lo)) { return; }
  let det = e1.x * e2.y - e1.y * e2.x; if (abs(det) < 1e-6) { return; }
  let inv = mat2x2f(vec2f(e2.y, -e1.y), vec2f(-e2.x, e1.x)) * (1.0 / det);
  if (sz.x * sz.y > ${SMALL}) {
    let id = atomicAdd(&SB_ARG[18], 1u);
    if (id < ${MIDCAP}u) {
      let k = id * ${REC}u;
      SB_MID[k] = vec4f(sb_m, inv[0]); SB_MID[k + 1u] = vec4f(inv[1], vec2f(lo)); SB_MID[k + 2u] = vec4f(vec2f(hi), sb_c0.z, sb_c0.w);
      ${pack.map((p, i) => `SB_MID[k + ${3 + i}u] = ${to4(p.expr, sizes[i])};`).join(' ')}
      return;
    }
  }
  sb_fill(sb_v0, sb_m, inv, lo, hi, 0, 1);
}`;
  const uni = ACCUM.slice(0, ACCUM.search(/@group\(2\)\s*@binding\(1\)/));
  const fin =
    uni +
    /* wgsl */ `
@group(2) @binding(1) var<storage, read_write> SB_ARG: array<u32>;
@group(2) @binding(2) var<storage, read_write> SB_CNT: array<u32>;
@group(2) @binding(3) var<storage, read_write> SB_DSP: array<u32>;
@group(2) @binding(4) var<uniform> SB_U: SbU;
struct SbU { box: vec4i, res: vec4f, n: vec4u };
fn sb_set(o: u32, g: u32) { SB_DSP[o] = min(g, 65535u); SB_DSP[o + 1u] = (g + 65534u) / 65535u; SB_DSP[o + 2u] = 1u; }
@compute @workgroup_size(1) fn main() {
  SB_CNT[0] = SB_ARG[16]; SB_CNT[1] = SB_ARG[17];
  let n = ${num ? `SB_ARG[16] * ${num.ch} + SB_ARG[17] * ${num.sc}` : 'SB_U.n.x'};
  sb_set(0u, (n + 63u) / 64u);
}
@compute @workgroup_size(1) fn midn() { SB_CNT[2] = min(SB_ARG[18], ${MIDCAP}u); sb_set(4u, (SB_CNT[2] * ${LANES}u + 63u) / 64u); }`;
  const order = /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> SB_ARG: array<u32>;
@group(2) @binding(1) var<storage, read_write> SB_BITS: array<u32>;
@group(2) @binding(2) var<storage, read_write> SB_BIG: array<u32>;
@group(2) @binding(3) var<uniform> SB_U: SbU;
struct SbU { box: vec4i, res: vec4f, n: vec4u };
var<workgroup> sb_sum: array<u32, 256>;
var<workgroup> sb_any: u32;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  if (li == 0u) { sb_any = SB_ARG[19]; }
  if (workgroupUniformLoad(&sb_any) == 0u) { return; }
  let words = (SB_U.n.x + 31u) / 32u; let per = (words + 255u) / 256u;
  let w0 = min(li * per, words); let w1 = min(w0 + per, words);
  var n = 0u;
  for (var w = w0; w < w1; w++) { n += countOneBits(SB_BITS[w]); }
  sb_sum[li] = n; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) {
    var a = 0u; if (li >= d) { a = sb_sum[li - d]; }
    workgroupBarrier(); sb_sum[li] += a; workgroupBarrier();
  }
  var o = sb_sum[li] - n;
  if (n > 0u) {
    for (var w = w0; w < w1; w++) {
      var b = SB_BITS[w]; if (b == 0u) { continue; }
      SB_BITS[w] = 0u;
      while (b != 0u) { let i = firstTrailingBit(b); b &= b - 1u; SB_BIG[o] = w * 32u + i; o++; }
    }
  }
  if (li == 255u) { SB_ARG[1] = sb_sum[255]; }
}`;
  const big =
    ACCUM.replace(VS, `fn sb_vs(${VI}: u32, ${II}: u32) -> ${VT} {`) +
    `\n${G(0)} var<storage, read> SB_BIG: array<u32>;\n@vertex fn ${VN}(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ${VT} { return sb_vs(vi, SB_BIG[ii]); }\n`;
  const rd = (c) => {
    const i = chans.indexOf(c);
    return i < 0 ? '0.0' : `f32(SB_ACC[o + ${i}u])`;
  };
  const res = /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> SB_ACC: array<i32>;
@group(2) @binding(1) var<uniform> SB_U: SbU;
struct SbU { box: vec4i, res: vec4f, n: vec4u };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
struct O { ${om.map((x, i) => `@location(${i}) o${i}: vec4f`).join(', ')} };
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let o = (u32(fc.x) + u32(fc.y) * u32(SB_U.res.x)) * ${NC}u;
  var any_ = 0; for (var k = 0u; k < ${NC}u; k++) { any_ |= SB_ACC[o + k]; }
  if (any_ == 0) { discard; }
  let r = O(${om.map((x, i) => `vec4f(${[0, 1, 2, 3].map((j) => rd(i * 4 + j)).join(', ')}) / ${FIX}`).join(', ')});
  for (var k = 0u; k < ${NC}u; k++) { SB_ACC[o + k] = 0; }
  return r;
}`;
  return { cs, fin, order, big, res, NC, REC, B0, compact: !!num, targets: om.length };
}

const isAdd = (t) =>
  t?.blend &&
  ['color', 'alpha'].every(
    (k) =>
      t.blend[k]?.srcFactor === 'one' && t.blend[k]?.dstFactor === 'one' && (t.blend[k].operation || 'add') === 'add',
  );

async function setup(m, ctx, made, groups, layouts, full = false) {
  const kit = m.kit,
    dev = kit.dev,
    B = GPUBufferUsage,
    C = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const hits = [...made].filter(
    ([, d]) =>
      d.opts?.topology === 'triangle-strip' &&
      d.targets?.length >= 2 &&
      [...d.targets].every(isAdd) &&
      !d.opts.depthStencil &&
      !d.opts.world &&
      layouts.has(d.g),
  );
  hits.sort((a, b) => (b[0] === m.pa) - (a[0] === m.pa));
  need(hits.length, 'no accumulation pass');
  let pa,
    D,
    S,
    lean = null,
    compHit = null,
    err;
  for (const [p, d] of hits) {
    lean = compHit = null;
    if (d.targets.length === 3 && !full) {
      const readers = [...made].filter(
        ([q, e]) => q !== p && /@binding\(3\)\s*var\s+\w+\s*:\s*texture_2d/.test(e.code),
      );
      if (readers.length === 1 && !readers[0][1].opts?.world) {
        lean = leanComp(readers[0][1].code);
        if (lean) compHit = readers[0];
      }
    }
    try {
      const s = build(d.code, !!lean);
      need(s.B0 === layouts.get(d.g).length && s.targets === d.targets.length, 'layout size');
      pa = p;
      D = d;
      S = s;
      break;
    } catch (e) {
      err ||= e;
    }
  }
  if (!S) throw err;
  const kinds = layouts.get(D.g);
  need(
    kinds.filter((k) => k === 'r' || k === 'w').length + 6 <= (dev.limits?.maxStorageBuffersPerShaderStage || 8),
    'too many storage buffers',
  );
  const mod = (code, label, scene = true) =>
    dev.createShaderModule({
      label,
      code: ctx.lib.resolve('// #include common\n' + (scene ? '// #include sceneinputs\n' : '') + code),
    });
  const comp = (label, module, g, scene, entryPoint = 'main') =>
    dev.createComputePipelineAsync({
      label,
      layout: ctx.pipelineLayout(scene ? ctx.sceneInputLayout : null, g),
      compute: { module, entryPoint },
    });
  const rend = (label, code, g, targets, o = {}) => {
    const module = mod(code, label);
    return dev.createRenderPipelineAsync({
      label,
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, g),
      vertex: { module, entryPoint: o.vs || 'vs' },
      fragment: { module, entryPoint: o.fs || 'fs', targets },
      primitive: { topology: o.topology || 'triangle-list' },
    });
  };
  const L = {
    c: kit.layout([...kinds, 'w', 'w', 'w', 'w', 'u', 'w', 'r'], C),
    n: kit.layout(['u', 'w', 'w', 'w', 'u'], C),
    o: kit.layout(['w', 'w', 'w', 'u'], C),
    b: kit.layout([...kinds, 'r'], VF),
    r: kit.layout(['w', 'u'], GPUShaderStage.FRAGMENT),
  };
  const mc = mod(S.cs, 'lbSplat'),
    mn = mod(S.fin, 'lbCount', false);
  const [pk, pn, pn2, ps, ps2, po, pb, pr, pc] = await Promise.all([
    S.compact ? comp('lbPick', mc, L.c, true, 'pick') : null,
    comp('lbCount', mn, L.n),
    comp('lbCountMid', mn, L.n, false, 'midn'),
    comp('lbSplat', mc, L.c, true),
    comp('lbSplatMid', mc, L.c, true, 'mid'),
    comp('lbOrder', mod(S.order, 'lbOrder', false), L.o),
    rend('lbAccBig', S.big, L.b, D.targets, D.opts),
    rend('lbSum', S.res, L.r, D.targets),
    lean ? rend('lbComp', lean, compHit[1].g, compHit[1].targets, compHit[1].opts || {}) : null,
  ]);
  const arg0 = new Uint32Array(20);
  arg0[0] = 4;
  const arg = kit.buffer(arg0, B.STORAGE | B.INDIRECT),
    dsp = kit.buffer(32, B.STORAGE | B.INDIRECT),
    cnt = kit.buffer(16),
    ub = kit.uniform(48);
  const [mid, freeMid] = scratchBuffer(dev, 'splatMid', MIDCAP * S.REC * 16);
  const U = new ArrayBuffer(48),
    ui = new Int32Array(U),
    uf = new Float32Array(U),
    uu = new Uint32Array(U);
  let R = null,
    cap = 0,
    big = null,
    bits = null,
    live = null,
    go = null;
  const X = { on: true, compact: S.compact, lean: !!lean, channels: S.NC, pa, comp: compHit?.[0], pc };
  const free = () => {
    R?.freeAcc();
    R = null;
  };
  X.free = () => {
    free();
    freeMid();
    big?.destroy();
    bits?.destroy();
    live?.destroy();
  };
  X.knows = (g) => groups.has(g);
  X.adds = (p) => {
    const d = made.get(p);
    return !!d && p !== pa && d.targets?.length === D.targets.length && [...d.targets].every(isAdd);
  };
  const bind = (grp, tex, n) => {
    if (n > cap) {
      free();
      big?.destroy();
      bits?.destroy();
      live?.destroy();
      cap = Math.ceil(n * 1.25) + 1024;
      big = dev.createBuffer({ size: cap * 4, usage: B.STORAGE });
      bits = dev.createBuffer({ size: Math.ceil(cap / 32) * 4 + 16, usage: B.STORAGE });
      live = dev.createBuffer({ size: cap * 4, usage: B.STORAGE });
      go = kit.group(L.o, [arg, bits, big, ub]);
    }
    if (R && R.grp === grp && R.tex === tex) return R;
    free();
    const list = groups.get(grp)[1],
      w = tex.width,
      h = tex.height;
    const [acc, freeAcc] = scratchBuffer(dev, 'splat', w * h * 4 * S.NC);
    return (R = {
      grp,
      tex,
      w,
      h,
      acc,
      freeAcc,
      gc: kit.group(L.c, [...list, acc, arg, live, bits, ub, mid, cnt]),
      gn: kit.group(L.n, [list[0], arg, cnt, dsp, ub]),
      gb: kit.group(L.b, [...list, big]),
      gr: kit.group(L.r, [acc, ub]),
    });
  };
  const alone = (views) => {
    for (const [g, [l, list]] of groups)
      if (l !== compHit[1].g && (list.includes(views[1]) || list.includes(views[2]))) return false;
    return true;
  };
  X.draw = (rp, enc, views, grp, n, sc, clear = true) => {
    const tex = m.tex?.[m.v?.indexOf(views[0]) ?? -1];
    if (!tex || !groups.has(grp) || views.length !== S.targets || X.drawn) return false;
    if (lean && (R?.tex !== tex || R.seen !== groups.size)) {
      if (!alone(views)) {
        X.on = false;
        X.why = 'another pass reads the droplet targets';
        return false;
      }
    }
    const T = bind(grp, tex, n),
      eng = kit.eng || ctx.engine;
    T.seen = groups.size;
    X.drawn = true;
    if (!n) {
      rp(enc, views, clear).end();
      return true;
    }
    const s = sc || [0, 0, T.w, T.h];
    ui.set([s[0], s[1], s[0] + s[2] - 1, s[1] + s[3] - 1], 0);
    uf[4] = T.w;
    uf[5] = T.h;
    uu[8] = n;
    uu[9] = T.w >= (eng.width || m.w || 0) * 0.9 ? 256 : MID;
    dev.queue.writeBuffer(ub, 0, U);
    enc.clearBuffer(arg, 4, 4);
    enc.clearBuffer(arg, 64, 16);
    const p = enc.beginComputePass({ label: 'lbSplat' });
    p.setBindGroup(0, eng.globalBG);
    p.setBindGroup(1, eng.sceneInputBG);
    if (pk) {
      p.setPipeline(pk);
      p.setBindGroup(2, T.gc);
      p.dispatchWorkgroups(Math.ceil(n / 64));
    }
    p.setPipeline(pn);
    p.setBindGroup(2, T.gn);
    p.dispatchWorkgroups(1);
    p.setPipeline(ps);
    p.setBindGroup(2, T.gc);
    p.dispatchWorkgroupsIndirect(dsp, 0);
    p.setPipeline(pn2);
    p.setBindGroup(2, T.gn);
    p.dispatchWorkgroups(1);
    p.setPipeline(po);
    p.setBindGroup(2, go);
    p.dispatchWorkgroups(1);
    p.setPipeline(ps2);
    p.setBindGroup(2, T.gc);
    p.dispatchWorkgroupsIndirect(dsp, 16);
    p.end();
    const q = rp(enc, views, clear);
    if (sc) q.setScissorRect(...sc);
    q.setPipeline(pr);
    q.setBindGroup(2, T.gr);
    q.draw(3);
    q.setPipeline(pb);
    q.setBindGroup(2, T.gb);
    q.drawIndirect(arg, 0);
    q.end();
    return true;
  };
  X.frame = (orig, enc, fr, engine, rest) => {
    const rp = kit.renderPass;
    if (X.rp !== rp) {
      X.rp = rp;
      X.route = router(X, rp);
    }
    X.used = X.drawn = false;
    kit.renderPass = X.route;
    kit.__speedRec = { renderPass: X.route };
    try {
      return orig.call(m, enc, fr, engine, ...rest);
    } finally {
      kit.renderPass = rp;
      kit.__speedRec = null;
    }
  };
  X.replay = (list, cp, rp) => {
    const route = router(X, rp);
    X.used = X.drawn = false;
    for (const r of list) {
      if (r.kind === 'e') {
        r.fn();
        continue;
      }
      const p = r.kind === 'c' ? cp(...r.args) : route(...r.args);
      for (let i = 0; i < r.cmds.length; i += 2) p[r.cmds[i]](...r.cmds[i + 1]);
    }
  };
  return X;
}

const CALLS = [
  'setPipeline',
  'setBindGroup',
  'setScissorRect',
  'draw',
  'end',
  'setViewport',
  'drawIndexed',
  'drawIndirect',
  'drawIndexedIndirect',
  'setVertexBuffer',
  'setIndexBuffer',
  'setBlendConstant',
  'setStencilReference',
  'executeBundles',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
];

function router(X, rp) {
  return (enc, views, clear) => {
    let real = null,
      held = [],
      mine = false,
      sc = null,
      grp = null,
      n = -1,
      odd = false,
      more = null;
    const open = () => {
      real = rp(enc, views, clear);
      for (const [k, a] of held) real[k](...a);
      held = null;
    };
    const P = {};
    for (const k of CALLS)
      P[k] = (...a) => {
        if (real) return real[k](...a);
        held.push([k, a]);
        if (more) {
          if (k !== 'end') {
            more.push([k, a]);
            return;
          }
        } else if (k === 'setPipeline') {
          if (a[0] === X.pa && !mine && !X.drawn && X.on && (clear !== false || !X.pc)) {
            mine = true;
            X.used = true;
            return;
          }
          if (mine && !odd && n >= 0 && grp && !X.pc && X.adds?.(a[0])) {
            more = [[k, a]];
            return;
          }
          if (mine) {
            odd = true;
            return;
          }
          if (X.pc && a[0] === X.comp && X.used) a[0] = X.pc;
          open();
          return;
        }
        if (k === 'setScissorRect') {
          sc = a;
          return;
        }
        if (
          k === 'setBindGroup' &&
          a[0] === 2 &&
          a.length === 2 &&
          (mine || (!X.drawn && X.on && views?.length >= 2))
        ) {
          grp = a[1];
          return;
        }
        if (k === 'draw' && mine && n < 0 && a[0] === 4 && !a[2] && !a[3]) {
          n = a[1] ?? 1;
          return;
        }
        if (k === 'end') {
          if (mine && !odd && grp && n >= 0 && X.draw(rp, enc, views, grp, n, sc, clear !== false)) {
            if (more) {
              const q = rp(enc, views, false);
              if (sc) q.setScissorRect(...sc);
              q.setBindGroup(2, grp);
              for (const [c, x] of more) q[c](...x);
              q.end();
            }
            return;
          }
          if (mine) {
            X.used = false;
            X.why ||= 'droplet pass not recognised';
            if (!grp || (X.knows && !X.knows(grp)) || n < 0) X.on = false;
          }
          open();
          real.end();
          return;
        }
        if (mine) odd = true;
        else open();
      };
    return P;
  };
}

const isOff = (ctx) =>
  OFFS.some(
    (k) =>
      ctx.engine?.off?.has(k) ||
      String(ctx.options?.off || '')
        .split(',')
        .includes(k),
  );

function follow(m, kit) {
  const W = new Map();
  for (const n of ['computePass', 'renderPass']) {
    const f = kit[n];
    if (typeof f === 'function') W.set(f, (...a) => (kit.__speedRec?.[n] || f)(...a));
  }
  const seen = new Set([kit]);
  const walk = (o, d) => {
    if (
      !o ||
      typeof o !== 'object' ||
      seen.has(o) ||
      ArrayBuffer.isView(o) ||
      /^GPU|^Engine$|^(Map|Set|WeakMap|ArrayBuffer|Promise)$/.test(o.constructor?.name || '')
    )
      return;
    seen.add(o);
    for (const k of Object.keys(o)) {
      if (k === 'ctx' || k === 'engine' || k === 'kit' || k === 'services') continue;
      const q = Object.getOwnPropertyDescriptor(o, k);
      if (!q || !('value' in q)) continue;
      const v = q.value;
      if (typeof v === 'function') {
        if (W.has(v) && q.writable) o[k] = W.get(v);
      } else if (d > 0 && v && typeof v === 'object' && v !== m.ctx?.engine && !(Array.isArray(v) && v.length > 64))
        walk(v, d - 1);
    }
  };
  walk(m, 2);
}

export function install(Cls) {
  if (Array.isArray(Cls)) {
    Cls.forEach(install);
    return;
  }
  const P = Cls?.prototype;
  if (!P || typeof P.init !== 'function' || typeof P.drawVolume !== 'function' || P.__speedBurst) return;
  Object.defineProperty(P, '__speedBurst', { value: true });
  const init = P.init,
    draw = P.drawVolume,
    dispose = P.dispose;
  P.init = async function (ctx, ...r) {
    if (isOff(ctx)) return init.call(this, ctx, ...r);
    const made = new Map(),
      groups = new Map(),
      layouts = new Map();
    let kit;
    Object.defineProperty(this, 'kit', {
      configurable: true,
      enumerable: true,
      get: () => kit,
      set: (k) => {
        kit = k;
        if (!k?.render || !k.group || !k.layout || k.__speedBurst) return;
        k.__speedBurst = true;
        const g = k.group,
          rd = k.render,
          ly = k.layout;
        k.render = (label, code, l, targets, opts) => {
          const q = rd(label, code, l, targets, opts);
          Promise.resolve(q).then(
            (p) => made.set(p, { code, g: l, targets, opts }),
            () => {},
          );
          return q;
        };
        k.group = (l, list) => {
          const o = g(l, list);
          groups.set(o, [l, list]);
          return o;
        };
        k.layout = (kinds, ...a) => {
          const o = ly(kinds, ...a);
          layouts.set(o, [...kinds]);
          return o;
        };
      },
    });
    let out;
    try {
      out = await init.call(this, ctx, ...r);
    } finally {
      delete this.kit;
      if (kit) this.kit = kit;
    }
    if (kit && made.size) {
      try {
        await null;
        try {
          follow(this, kit);
        } catch {}
        if (this.nodes && this.pf) {
          try {
            this.speedBurst = await tuned(this, ctx, made, groups, () => setup(this, ctx, made, groups, layouts, true));
          } catch (e) {
            this.speedBurst = null;
          }
        }
        if (this.speedBurst && globalThis.__speedBurstHalf) {
          try {
            this.speedBurst.low = await tuned(this, ctx, made, groups, null, true);
          } catch (e) {
            this.speedBurst.lowWhy = String(e?.message || e);
          }
        }
        if (!this.speedBurst) this.speedBurst = await setup(this, ctx, made, groups, layouts);
      } catch (e) {
        console.warn('[speedBurst] skipped:', e?.message || e);
      }
    }
    return out;
  };
  P.drawVolume = function (enc, fr, engine, ...rest) {
    let X = this.speedBurst;
    if (X?.low && X.useLow) X = X.low;
    if (!X?.on || engine?.off?.has('speedBurst') || engine?.off?.has('speedBurstSplat'))
      return draw.call(this, enc, fr, engine, ...rest);
    return X.kind === 'tuned' ? X.draw(draw, enc, fr, engine, rest) : X.frame(draw, enc, fr, engine, rest);
  };
  if (dispose)
    P.dispose = function (...a) {
      this.speedBurst?.low?.free();
      this.speedBurst?.free();
      return dispose.apply(this, a);
    };
}
export const keepOwn = () => false;
