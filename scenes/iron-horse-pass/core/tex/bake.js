//
import * as WG from './wgsl.js';
import { T0, NL, PG, BD, IN, AX, NS, NP } from './wgsl.js';
import { BATCH, CTL } from './manage.js';

export const PRELUDE = /*wgsl*/ `
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };
fn txDetail0() -> Detail { return Detail(vec3f(1.0), 0.0, 0.0, 0.0, 0.0, 0.0); }
fn txFade(size: f32, texel: f32) -> f32 { return smoothstep(1.0, 3.0, size / texel); }
`;

//
//
//
const num = (v) => (+v > 0 && Number.isFinite(+v) ? +v : 0);
export function spans(mods = []) {
  const own = WG.hRange ?? WG.HRANGE,
    K = num(WG.HTEXELS) || 128;
  const at = (v, l) =>
    num(typeof v === 'function' ? v(T0 * 2 ** l, l) : Array.isArray(v) ? v[Math.min(l, v.length - 1)] : v);
  const P = mods.flatMap((m) => (m ? [m, ...(Array.isArray(m.PARTS) ? m.PARTS : [])] : []));
  return Array.from({ length: NL }, (_, l) => {
    const tx = T0 * 2 ** l,
      r = Math.max(at(own, l), ...P.map((p) => at(p.hRange, l)));
    return Math.max(r || 0.5, tx * (Math.max(0, ...P.map((p) => num(p.hTexels))) || K));
  });
}
const fl = (v) => (+v).toPrecision(6);
//
const STORE = 4096;
const head = (S, own) => /*wgsl*/ `
${
  own
    ? ''
    : `var<private> txSpans = array<f32, ${NL}>(${S.map(fl).join(', ')});
fn txHr(tx: f32) -> f32 { return txSpans[min(u32(round(log2(tx / ${T0}))), ${NL - 1}u)]; }`
}
fn txHeight(v: u32, tx: f32) -> f32 { return (f32(v >> 8u) / 16777215.0 * 2.0 - 1.0) * tx * ${STORE}.0; }
@group(0) @binding(0) var<uniform> txB: vec4u;   // x first job of batch, y stride between jobs of one invocation
@group(0) @binding(1) var<storage, read> txJobs: array<vec4u>;
@group(0) @binding(2) var<storage, read> txCnt: array<u32>;
@group(0) @binding(3) var<storage, read_write> txScr: array<u32>;
@group(0) @binding(4) var txOut: texture_storage_2d_array<rgba8unorm, write>;
fn txOrg(s: u32) -> vec2i { return vec2i(i32(s % ${AX}u), i32(s / ${AX}u)) * ${PG}; }
fn txPart(ch: u32) -> u32 {
  let m = ch / ${NP}u; let pl = ch % ${NP}u;
  if (m == 0u) { return select(0u, 1u, pl == 0u); }
  if (m == 1u) { return 2u; }
  if (pl >= 1u && pl <= 4u) { return 4u; }
  return m - 2u;
}
// jobs of this batch: x rock jobs, y all jobs
fn txRun() -> vec2u {
  let n0 = txCnt[${CTL.jobs}]; let n = n0 + txCnt[${CTL.jobs + 1}]; let o = txB.x;
  let c = min(select(0u, n - o, n > o), ${BATCH}u);
  return vec2u(min(select(0u, n0 - o, n0 > o), c), c);
}
fn txJob(k: u32) -> vec4u {
  let j = txB.x + k; let n0 = txCnt[${CTL.jobs}];
  if (j < n0) { return txJobs[j]; }
  return txJobs[${NS - 1}u - (j - n0)];
}
`;

export const genCode = (wgsl, gen, S = spans()) =>
  PRELUDE +
  wgsl +
  head(Array.isArray(S) ? S : spans([{ hRange: S }]), /fn\s+txHr\s*\(/.test(wgsl)) +
  /*wgsl*/ `
fn txPack(h: f32, c: f32, tx: f32) -> u32 {
  let r = txHr(tx);
  let a = u32(round((clamp(clamp(h, -r, r) / (tx * ${STORE}.0), -1.0, 1.0) * 0.5 + 0.5) * 16777215.0));
  return (a << 8u) | u32(round(clamp(c, -1.0, 1.0) * 127.0) + 128.0);
}
@compute @workgroup_size(8, 8) fn txMain(@builtin(global_invocation_id) g: vec3u) {
  let R = txRun();
  let k0 = ${gen ? 'R.x' : '0u'}; let k1 = ${gen ? 'R.y' : 'R.x'};
  for (var k = k0 + g.z; k < k1; k += txB.y) {
    let J = txJob(k);
    let l = J.z & 255u; let ch = J.z >> 8u;
    let tx = ${T0} * exp2(f32(l));
    let q = bitcast<vec2i>(J.xy);
    let c = q * ${IN} + vec2i(g.xy) - ${BD};
    let p = (vec2f(c) + 0.5) * tx;
    let D = detail(p, tx, txPart(ch));
    txScr[k * ${PG * PG}u + g.y * ${PG}u + g.x] = txPack(D.height, D.cavity, tx);
    textureStore(txOut, txOrg(J.w) + vec2i(g.xy), 0, vec4f(saturate(D.color * (128.0 / 255.0)), saturate(D.rough + D.variance + 128.0 / 255.0)));
  }
}
`;

export const deriveCode = () =>
  head(null, true) +
  /*wgsl*/ `
var<private> txT: f32;
fn txH(o: u32, c: vec2i) -> f32 { let k = clamp(c, vec2i(0), vec2i(${PG - 1})); return txHeight(txScr[o + u32(k.y * ${PG} + k.x)], txT); }
@compute @workgroup_size(8, 8) fn txMain(@builtin(global_invocation_id) g: vec3u) {
  let R = txRun();
  for (var k = g.z; k < R.y; k += txB.y) {
    let J = txJob(k);
    let tx = ${T0} * exp2(f32(J.z & 255u));
    let o = k * ${PG * PG}u; let c = vec2i(g.xy);
    txT = tx; let v = txScr[o + g.y * ${PG}u + g.x];
    let S = vec2f(txHeight(v, tx), (f32(v & 255u) - 128.0) / 127.0);
    let sl = vec2f(txH(o, c + vec2i(1, 0)) - txH(o, c - vec2i(1, 0)), txH(o, c + vec2i(0, 1)) - txH(o, c - vec2i(0, 1))) / (2.0 * tx);
    let r = 3;
    let avg = 0.25 * (txH(o, c + vec2i(r, r)) + txH(o, c + vec2i(-r, r)) + txH(o, c + vec2i(r, -r)) + txH(o, c + vec2i(-r, -r)));
    let cv = clamp((S.x - avg) / (tx * 4.0), -1.0, 1.0) * 0.35;
    let cav = clamp(S.y + cv, -1.0, 1.0);
    textureStore(txOut, txOrg(J.w) + c, 1, vec4f(saturate(sl / 4.0 + 128.0 / 255.0), saturate(cav * 0.5 + 128.0 / 255.0), saturate(S.x / (tx * 24.0) + 128.0 / 255.0)));
  }
}
`;
export const DERIVE = deriveCode();
