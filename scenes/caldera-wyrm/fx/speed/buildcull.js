import { spdOff, spdCheck, spdNote } from './state.js';

const NUM = '(-?[0-9]*\\.?[0-9]+(?:e-?[0-9]+)?)';
const ws = (s) =>
  s
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/NUM/g, NUM)
    .replace(/ /g, '\\s*');
const rx = (s) => new RegExp(ws(s));
const f9 = (x) => (+x).toExponential(8);

function parse(src) {
  const code = src.replace(/\/\/.*$/gm, '');
  const bin = rx(
    'fn wp_binAt(q: vec3f) -> vec2u { let b = min(vec3u(max(q, vec3f(0)) * vec3f(NUM, NUM, NUM)), vec3u(NUMu, NUMu, NUMu)); let bi = (b.z * NUMu + b.y) * NUMu + b.x; let i0 = wp_bin[bi]; return vec2u(i0, min(wp_bin[bi + 1u], i0 + NUMu)); }',
  ).exec(code);
  if (!bin) throw new Error('wp_binAt changed');
  const B = [+bin[1], +bin[2], +bin[3]],
    cap = +bin[9];
  if (+bin[7] !== B[1] || +bin[8] !== B[0] || cap > 256) throw new Error('wp_binAt changed');
  const head = rx(
    'for (var i = rg.x; i < rg.y; i++) { let o = wp_idx[i] * NUMu; let bd = wp_p[o + NUMu]; let d0 = l - bd.xyz; if dot(d0, d0) > bd.w * bd.w { continue; }',
  ).exec(code);
  if (!head) throw new Error('wp_eval bound test changed');
  const R = { B, cap, stride: +head[1], ib: +head[2], ell: null };
  const rest = code.slice(head.index + head[0].length);
  const ell = new RegExp(
    '^\\s*' +
      ws(
        'let P0 = wp_p[o]; let d = l - P0.xyz; let A = wp_p[o + NUMu]; let B = wp_p[o + NUMu]; let C = wp_p[o + NUMu]; var u = vec3f(dot(d, A.xyz), dot(d, B.xyz), dot(d, C.xyz)); let r2 = dot(u.xy, u.xy); if r2 > NUM { continue; } u.z += A.w * min(r2, NUM); let e0 = NUM - length(u); if e0 < NUM { continue; }',
      ),
  ).exec(rest);
  if (ell) R.ell = { a: +ell[1], b: +ell[2], c: +ell[3], r2: +ell[4], rmax: +ell[5], len: +ell[6] - +ell[7] };
  const call = /let q = \(vec3f\(id\) \+ 0\.5\) \/ vec3f\(D\);\s*let l = wp_fromuvw\(q\);/;
  if (!call.test(code) || (code.match(/wp_eval\(l, wp_binAt\(q\)/g) || []).length !== 1)
    throw new Error('build entry changed');
  if ((code.match(/\bwp_(idx|bin)\b/g) || []).length !== 5) throw new Error('other uses of the bin lists');
  if ((code.match(/\brg\b/g) || []).length !== 3) throw new Error('other uses of the list range');
  if (
    !rx(
      'fn wp_fromuvw(q: vec3f) -> vec3f { let h = wp_hz(q.z); return wp_unm(vec3f(wp_row(q.z).x + (q.x * 2.0 - 1.0) * wp_row2(q.z).x, h, (q.y * 2.0 - 1.0) * wp_half(h))); }',
    ).test(code) ||
    !rx(
      'fn wp_m(l: vec3f) -> vec3f { return vec3f(l.x * wp_CT.x - l.y * wp_CT.y, l.x * wp_CT.y + l.y * wp_CT.x, l.z); }',
    ).test(code) ||
    !rx(
      'fn wp_unm(m: vec3f) -> vec3f { return vec3f(m.x * wp_CT.x + m.y * wp_CT.y, m.y * wp_CT.x - m.x * wp_CT.y, m.z); }',
    ).test(code)
  )
    throw new Error('mapping changed');
  return R;
}

export async function spdCull(E, name, src, G) {
  if (name !== 'wispBuild') return E.compute(name, src);
  const g = E.g;
  try {
    const R = parse(src);
    const cut = src.search(/@out\s+tex3\s+wp_o/),
      pre = src.slice(0, Math.max(cut, 0));
    if (cut < 0 || /@compute/.test(pre) || !/wp_idx\s*:/.test(pre) || !/wp_bin\s*:/.test(pre) || !/wp_p\s*:/.test(pre))
      throw new Error('build layout changed');
    if (!/let D = textureDimensions\(wp_o\)/.test(src)) throw new Error('build layout changed');
    const D = [G.NX, G.NC, G.NZ],
      B = R.B,
      NB = B[0] * B[1] * B[2],
      fld = g.named.wp_f;
    if (!fld || fld.w !== D[0] || fld.h !== D[1] || fld.t.depthOrArrayLayers !== D[2])
      throw new Error('unexpected grid size');
    const S = D.map((n, i) => Math.max(1, Math.min(3, Math.round(n / B[i] / 4)))),
      NS = S[0] * S[1] * S[2];
    const ROOM = 786432,
      NW = Math.ceil(R.cap / 32);
    const v3u = (a) => `vec3u(${a.map((v) => v + 'u').join(', ')})`,
      v3f = (a) => `vec3f(${a.map((v) => v + '.0').join(', ')})`;
    const com = `
fn spd_bin(q: vec3f) -> u32 { let f = max(q, vec3f(0)) * ${v3f(B)}; let b = min(vec3u(f), ${v3u(B.map((v) => v - 1))});
  let s = min(vec3u(max(f - vec3f(b), vec3f(0)) * ${v3f(S)}), ${v3u(S.map((v) => v - 1))});
  return ((b.z * ${B[1]}u + b.y) * ${B[0]}u + b.x) * ${NS}u + (s.z * ${S[1]}u + s.y) * ${S[0]}u + s.x; }
`;
    const e = R.ell;
    const ell = e
      ? `
    let P0 = wp_p[o].xyz; let A = wp_p[o + ${e.a}u]; let Bx = wp_p[o + ${e.b}u].xyz; let C = wp_p[o + ${e.c}u].xyz;
    let d = c - P0;
    let u = vec3f(dot(d, A.xyz), dot(d, Bx), dot(d, C));
    let ex = vec3f(dot(abs(wp_m(A.xyz)), em), dot(abs(wp_m(Bx)), em), dot(abs(wp_m(C)), em)) * 1.001 + 0.003;
    let mn = max(abs(u.xy) - ex.xy, vec2f(0)); let r0 = dot(mn, mn);
    if r0 > ${f9(e.r2)} { continue; }
    let mx = abs(u.xy) + ex.xy; let r1 = min(dot(mx, mx), ${f9(e.rmax)});
    let s0 = A.w * min(r0, ${f9(e.rmax)}); let s1 = A.w * r1;
    let zl = u.z - ex.z + min(s0, s1); let zh = u.z + ex.z + max(s0, s1);
    let zm = max(max(zl, -zh), 0.0);
    if r0 + zm * zm > ${f9(e.len * e.len * 1.002)} { continue; }`
      : '';
    const cullSrc =
      pre +
      com +
      /* wgsl */ `
@in rw spd_h: array<vec2u>; @in rw spd_i: array<u32>; @in rw spd_c: array<atomic<u32>>;
const spd_D = ${v3f(D)};

fn spd_span(a: i32, b: u32, s: u32) -> vec2i {
  let n = spd_D[a]; let nb = ${v3f(B)}[a]; let ns = ${v3f(S)}[a];
  return vec2i(max(i32(ceil((f32(b) + f32(s) / ns - 1e-3) / nb * n - 0.5)), 0), min(i32(floor((f32(b) + f32(s + 1u) / ns + 1e-3) / nb * n - 0.5)), i32(n) - 1));
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x; if id >= ${NB * NS}u { return; }
  let bi = id / ${NS}u; let si = id % ${NS}u;
  let i0 = wp_bin[bi]; let i1 = min(wp_bin[bi + 1u], i0 + ${R.cap}u);
  spd_h[id] = vec2u(0u, 0u);
  if i1 <= i0 { return; }
  let rx = spd_span(0, bi % ${B[0]}u, si % ${S[0]}u); let ry = spd_span(1, (bi / ${B[0]}u) % ${B[1]}u, (si / ${S[0]}u) % ${S[1]}u);
  let rz = spd_span(2, bi / ${B[0] * B[1]}u, si / ${S[0] * S[1]}u);
  if rx.y < rx.x || ry.y < ry.x || rz.y < rz.x { return; }
  let q0 = (vec3f(f32(rx.x), f32(ry.x), 0) + 0.5) / spd_D; let q1 = (vec3f(f32(rx.y), f32(ry.y), 0) + 0.5) / spd_D;
  var lo = vec3f(1e9); var hi = vec3f(-1e9);
  for (var z = rz.x; z <= rz.y; z++) {
    let w = (f32(z) + 0.5) / spd_D.z;
    let a = wp_m(wp_fromuvw(vec3f(q0.xy, w))); let b = wp_m(wp_fromuvw(vec3f(q1.xy, w)));
    lo = min(lo, min(a, b)); hi = max(hi, max(a, b));
  }
  let cm = (lo + hi) * 0.5; let em = (hi - lo) * 0.5 * 1.005 + 0.05 + 2e-5 * length(cm); let c = wp_unm(cm);
  var n = 0u; var kept = array<u32, ${NW}>();
  for (var i = i0; i < i1; i++) {
    let pi = wp_idx[i]; let o = pi * ${R.stride}u;
    let bd = wp_p[o + ${R.ib}u]; let dd = max(abs(wp_m(bd.xyz) - cm) - em, vec3f(0));
    if dot(dd, dd) > bd.w * bd.w * 1.001 { continue; }${ell}
    kept[(i - i0) >> 5u] |= 1u << ((i - i0) & 31u); n++;
  }
  if n == 0u { return; }
  let whole = vec2u(i0, i1) | vec2u(0x80000000u);
  if n == i1 - i0 { spd_h[id] = whole; return; }
  let at = atomicAdd(&spd_c[0], n);
  if at + n > ${ROOM}u { spd_h[id] = whole; return; }
  var w = at;
  for (var k = 0u; k < i1 - i0; k++) {
    if (kept[k >> 5u] & (1u << (k & 31u))) != 0u { spd_i[w] = wp_idx[i0 + k]; w++; }
  }
  spd_h[id] = vec2u(at, at + n);
}`;
    const bsrc =
      src
        .replace('wp_eval(l, wp_binAt(q)', 'wp_eval(l, spd_h[spd_bin(q)]')
        .replace(/wp_idx\s*\[\s*i\s*\]/, 'spd_at(i)') +
      com +
      '@in ro spd_h: array<vec2u>; @in ro spd_i: array<u32>;\nfn spd_at(i: u32) -> u32 { if i >= 0x80000000u { return wp_idx[i & 0x7fffffffu]; } return spd_i[i]; }\n';
    const zero = '@in rw spd_c: array<u32>; @compute @workgroup_size(1) fn main() { spd_c[0] = 0u; }';
    await Promise.all([spdCheck(E, cullSrc), spdCheck(E, bsrc)]);
    const [pc, pb, pz] = await Promise.all([
      E.compute('spdCull', cullSrc),
      E.compute(name, bsrc),
      E.compute('spdCullReset', zero),
    ]);
    const H = g.sbo(NB * NS * 8),
      I = g.sbo(ROOM * 4),
      C = g.sbo(16),
      bz = pz.bind({ spd_c: C });
    let bc = null;
    const groups = Math.ceil((NB * NS) / 64);
    if (!e) spdNote?.('buildcull', 'only the bounding sphere is used for culling');
    return {
      get pipe() {
        return pb.pipe;
      },
      spdReady: () => pb.spdReady?.(),
      bind: (m = {}) => {
        bc = pc.bind({ ...m, spd_h: H, spd_i: I, spd_c: C });
        return pb.bind({ ...m, spd_h: H, spd_i: I });
      },
      spdPre(c) {
        c.setPipeline(pz.pipe);
        c.setBindGroup(0, bz);
        c.dispatchWorkgroups(1);
        c.setPipeline(pc.pipe);
        c.setBindGroup(0, bc);
        c.dispatchWorkgroups(groups);
      },
    };
  } catch (e) {
    spdOff('buildcull', e);
    return E.compute(name, src);
  }
}
