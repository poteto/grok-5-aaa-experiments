//
//
//
export const T0 = 0.0005; //
export const NL = 12; //
export const NM = 6,
  NP = 9,
  NC = NM * NP; //
export const PG = 128,
  BD = 4,
  IN = PG - 2 * BD;
export const WB = 5,
  W = 1 << WB,
  WN = W * W;
export const NE = NC * NL * WN;
export const AX = 28,
  AY = 28,
  NS = AX * AY;
export const AW = AX * PG,
  AH = AY * PG;
//
export const FIT = NE;
export const LMAX = NL - 1; //
export const FADE0 = 0.9,
  FADE1 = 1.6; //

export const LAYOUT = /*wgsl*/ `
const TX_T0 = ${T0};
const TX_NL = ${NL}u; const TX_FIT = ${NE}u; const TX_LMAX = ${LMAX}.0; const TX_NC = ${NC}u; const TX_IN = ${IN}.0; const TX_W = ${W}u;
// from 16 mm up, loose blocks share the cliff's pages; from 16 mm all growth shares one chart and soil shares scree's
fn txShare(ch: u32, l: u32) -> u32 {
  if (l < 5u) { return ch; }
  let m = ch / ${NP}u;
  if (m == 1u) { return ch - ${NP}u; }
  if (m == 4u) { return ch - ${2 * NP}u; }
  if (m == 5u) { return ch - ${2 * NP}u; }
  return ch;
}
fn txIdx(ch: u32, l: u32, q: vec2i) -> u32 { let m = bitcast<vec2u>(q) & vec2u(${W - 1}u); return ((l * TX_NC + txShare(ch, l)) << ${2 * WB}u) | (m.y << ${WB}u) | m.x; }
fn txTag(q: vec2i) -> u32 { let u = vec2u(q + vec2i(32768)) & vec2u(0xffffu); return (u.x << 16u) | u.y; }
fn txUntag(t: u32) -> vec2i { return vec2i(i32(t >> 16u), i32(t & 0xffffu)) - vec2i(32768); }
`;

export const BIND = /*wgsl*/ `
struct TxU { a: vec4f, b: vec4f, k: vec4f, k2: vec4f };
@group(0) @binding(60) var<uniform> txU: TxU;
@group(0) @binding(61) var txAtlas: texture_2d_array<f32>;
@group(0) @binding(62) var<storage, read> txTab: array<vec2u>;
`;
//
//

export const TEX_WGSL =
  BIND +
  LAYOUT +
  /*wgsl*/ `
struct TexS { color: vec3f, dn: vec3f, cav: f32, rough: f32, w: f32, h: f32 };
var<private> txFace: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> txFb: vec4f = vec4f(0.0);
var<private> txFb2: vec2f = vec2f(0.0);
fn texKnob() -> vec4f { return txU.k; }
fn texKnob2() -> vec4f { return txU.k2; }
fn txFeedback() -> bool { return txU.a.w > 0.5; }
fn txNone() -> TexS { return TexS(vec3f(1.0), vec3f(0.0), 0.0, 0.0, 0.0, 0.0); }
struct TxR { c: vec4f, d: vec4f, f: f32 };
fn txFetch(ch: u32, l: u32, q: vec2f) -> TxR {
  var r: TxR; r.f = 0.0;
  let s = q / (TX_T0 * exp2(f32(l)) * TX_IN);
  let pg = vec2i(floor(s));
  let e = txTab[txIdx(ch, l, pg)];
  if (e.x == 0u || e.y != txTag(pg)) { return r; }
  let sl = (e.x & 0xfffu) - 1u;
  let o = vec2f(f32(sl % ${AX}u), f32(sl / ${AX}u)) * ${PG}.0 + ${BD}.0;
  let uv = (o + (s - vec2f(pg)) * TX_IN) / vec2f(${AW}.0, ${AH}.0);
  r.c = textureSampleLevel(txAtlas, sLin, uv, 0, 0.0);
  r.d = textureSampleLevel(txAtlas, sLin, uv, 1, 0.0);
  let age = (u32(txU.b.x) - (e.x >> 12u)) & 0xfffffu;
  r.f = saturate(f32(age) * txU.b.y + 0.001);
  return r;
}
fn texSample(p: vec3f, n: vec3f, mat: u32) -> TexS {
  if (txU.a.x <= 0.0) { return txNone(); }
  let V = p - frame.camPos.xyz; let dist = max(length(V), 0.05);
  let m = frame.viewProjNJ;
  let pa = 2.0 / (max(length(vec3f(m[0].y, m[1].y, m[2].y)), 1e-3) * frame.res.y);
  // footprint: the short axis of the pixel, stretched part of the way toward the long one
  let nv = abs(dot(n, V / dist));
  let foot = dist * pa * inverseSqrt(max(nv, 0.2));
  let footL = dist * pa * pow(max(nv, 0.2), -0.4);
  let fade = 1.0 - smoothstep(${FADE0} * txU.b.z, ${FADE1} * txU.b.z, foot);
  if (fade <= 0.0) { return txNone(); }
  let l0 = log2(foot / TX_T0);
  // sharper up close, where one surface fills the view and the pool has room
  var fit = 0.0; if (txU.a.w < 0.5 && arrayLength(&txTab) > TX_FIT) { fit = bitcast<f32>(txTab[TX_FIT].x); }
  let lv = clamp(mix(l0, log2(footL / TX_T0), smoothstep(5.0, 7.0, l0)) + txU.a.y - 0.7 * (1.0 - smoothstep(3.5, 6.0, l0)) - 0.5 * smoothstep(5.0, 7.0, l0) + fit, 0.0, TX_LMAX);
  // nearest projection plane. Rock picks among nine (top, four upright, four leaning back);
  // ground uses the top plane, and four leaning ones up close.
  var pl = 0u; var U = vec3f(1.0, 0.0, 0.0); var B = vec3f(0.0, 0.0, 1.0);
  let rich = mat < 2u;
  // a little world-fixed jitter interleaves neighbouring planes along their border
  var m3 = n;
  if (rich) { m3 = normalize(n + (noise3(p * 0.07).xyz - 0.5) * 0.6 * (1.0 - smoothstep(4.0, 7.0, l0))); }
  let hz = max(length(m3.xz), 1e-4);
  let el = abs(m3.y) / hz;   // tangent of elevation
  if (rich && el < 2.4) {
    let az = atan2(m3.z, m3.x);
    let k = u32(i32(round(az / 0.7853982)) + 8) & 7u;
    let a = f32(k) * 0.7853982; let D = vec3f(cos(a), 0.0, sin(a));
    U = vec3f(-D.z, 0.0, D.x);
    if (el < 0.45 || n.y < 0.0 || l0 > 6.6) { pl = 1u + (k & 3u); B = vec3f(0.0, 1.0, 0.0); if (k >= 4u) { U = -U; } }
    else { pl = 5u + (k & 3u); B = (vec3f(0.0, 1.0, 0.0) - D) * 0.70710678; }
  } else if (!rich && el < 1.5) {
    // steep ground leans back with the slope
    let near = select(1.0 - smoothstep(4.5, 6.0, l0), 1.0, el < 0.7);
    if (near > 0.0 && (near >= 1.0 || noise3(p * 0.05).w < near)) {
      let k = u32(i32(round(atan2(n.z, n.x) / 1.5707963)) + 4) & 3u;
      let a = f32(k) * 1.5707963; let D = vec3f(cos(a), 0.0, sin(a));
      U = vec3f(-D.z, 0.0, D.x); B = (vec3f(0.0, 1.0, 0.0) - D) * 0.70710678; pl = 5u + k;
    }
  }
  let q = vec2f(dot(p, U), dot(p, B));
  let ch = mat * ${NP}u + pl;
  let l = u32(lv); let fr = lv - f32(l);
  if (txU.a.w > 0.5) {
    let s = q / (TX_T0 * exp2(f32(l)) * TX_IN) * 8.0 + 262144.0;
    let u = vec2u(clamp(s, vec2f(0.0), vec2f(524287.0)));
    txFb = vec4f(f32(1024u + ch * 16u + l), f32(u.x & 1023u), f32(u.y & 1023u), f32(u.x >> 10u));
    txFb2 = vec2f(f32(u.y >> 10u), fr);
    return txNone();
  }
  let wb = select(smoothstep(txU.b.w, 1.0, fr), 0.0, l + 1u >= TX_NL);
  var A = txFetch(ch, l, q);
  var used = l;
  let wa = A.f * (1.0 - wb);
  var C = A.c * wa; var D = A.d * wa; var tot = wa;
  if (wa < 0.999) {
    var l2 = l + 1u;
    for (var k = 0; k < 2; k++) {
      if (l2 >= TX_NL) { break; }
      let R = txFetch(ch, l2, q);
      if (R.f > 0.0) { let w2 = (1.0 - tot) * R.f; C += R.c * w2; D += R.d * w2; tot += w2; if (wa < 0.5) { used = l2; } if (tot > 0.99) { break; } }
      l2++;
    }
  }
  if (tot <= 0.002) { return txNone(); }
  C /= tot; D /= tot;
  let g = fade * min(tot, 1.0) * txU.a.x;
  var o: TexS;
  o.color = max(vec3f(1.0) + (C.rgb * (255.0 / 128.0) - 1.0) * g, vec3f(0.05));
  o.rough = (C.a - 128.0 / 255.0) * g;
  let sl = (D.xy - 128.0 / 255.0) * 4.0;
  o.dn = -(U * sl.x + B * sl.y) * g;
  o.cav = (D.z - 128.0 / 255.0) * 2.0 * g;
  o.w = min(tot, 1.0) * fade;
  o.h = (D.w - 128.0 / 255.0) * 2.0 * g;
  if (txU.a.z > 0.5) {
    var P = array<vec3f, 5>(vec3f(1.8, 0.5, 0.5), vec3f(1.8, 1.5, 0.4), vec3f(0.5, 1.8, 0.5), vec3f(0.4, 1.4, 1.8), vec3f(1.6, 0.5, 1.8));
    o.color = select(P[used % 5u], P[mat % 5u] * select(1.0, 0.6, mat == 5u), txU.a.z > 1.5);
    if (txU.a.z > 2.5) { o.color = P[pl % 5u]; }
    if (txU.a.z > 3.5) { let a = abs(dot(normalize(cross(U, B)), txFace)); o.color = mix(vec3f(1.8, 0.3, 0.3), vec3f(0.5, 1.6, 0.5), smoothstep(0.5, 0.85, a)); }
    o.dn = vec3f(0.0); o.cav = 0.0; o.h = 0.0;
  }
  return o;
}
`;
