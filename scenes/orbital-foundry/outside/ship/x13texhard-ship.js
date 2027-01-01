import { texhardOn, texhardLib } from '../gear/x13texhard-core.js';
import { texhardRelief, texhardReliefWgsl } from '../gear/x13texhard-relief.js';
import { tex4KeepAt, tex4KeepWgsl } from '../x13/tex4/x13tex4.js';
import { HULL, OPENINGS, radius } from './profile.js';
const fx = (v) => (+v).toFixed(5);
const frame = (o, r) => {
  const a = (o.th * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return {
    o: `vec3f(${fx(o.x)}, ${fx(r * c)}, ${fx(r * s)})`,
    m: `mat3x3f(1.0, 0.0, 0.0, 0.0, ${fx(c)}, ${fx(-s)}, 0.0, ${fx(s)}, ${fx(c)})`,
  };
};
const [H, B] = OPENINGS,
  FH = frame(H, radius(H.x)),
  FB = frame(B, HULL.r);

const C = [];
for (let k = 0; k < 16; k++)
  for (let m = 0; m < 4; m++)
    C.push(
      k === 0
        ? m < 2
          ? 1
          : 0
        : k === 3
          ? 2
          : k === 4
            ? 4
            : k === 6
              ? 5
              : k === 10
                ? m === 1
                  ? 3
                  : 1
                : k === 14
                  ? [1, 1, 3, 2][m]
                  : k === 15 && m === 1
                    ? 6
                    : 0,
    );
const CW = [0, 1, 2, 3, 4, 5, 6, 7].map(
  (j) =>
    '0x' +
    C.slice(j * 8, j * 8 + 8)
      .reduce((a, v, b) => (a | (v << (b * 4))) >>> 0, 0)
      .toString(16) +
    'u',
);
const SRC3 = `
fn $ship(o0: MkOut, i: MkIn, x: MkExtra, f: f32, T: vec3f, B: vec3f) -> MkOut {
  var o = o0; let id = -1300.0 - x.extra.y; let tg = id > 0.5 && id < 4.5; let rim = id > 1.5 && id < 2.5;
  let old = tg && !rim;
  if (f > select(0.008, 0.002, old) || (!old && (i.pos.x < 4.8 || i.pos.x > 14.2))) { return o; }
  let u = x.user.x; let kd = u & 15u; let md = (u >> 22u) & 3u; let pt = x.extra.x;
  var tb = array<u32, 8>(${CW.join(',')});
  let cl = (tb[kd >> 1u] >> (((kd & 1u) * 4u + md) * 4u)) & 15u;
  if (cl == 0u && !tg) { return o; }
  let bay = i.pos.x < 9.0;
  var M = ${FH.m}; var p = i.pos - ${FH.o};
  if (bay) { M = ${FB.m}; p = i.pos - ${FB.o}; }
  p = M * p; let n = M * i.ng; let an = abs(n); let a3 = abs(p);
  if (!tg) {
    if (bay) { if (p.y > 0.04 || p.y < -0.7 || a3.x > 1.05 || a3.z > 0.85) { return o; } }
    else if (p.y > -0.298 || p.y < -2.0 || a3.z > 1.5) { return o; }
  }
  let pk = unpack4x8unorm(x.user.y); let met = ((u >> 4u) & 63u) > 19u;
  //                                               
  var uv = select(select(p.xy + 0.3 * sign(n.z), p.zy + 0.37 * sign(n.x), an.x > an.z), p.xz + 0.61, an.y > max(an.x, an.z));
  var k = 15u; var g = f * 1.5; var a = 1.0; var sc = 0.25; var deep = false;
  let collar = !bay && cl == 1u && p.y > -0.4 && max(a3.x - 0.75, a3.z - 0.6) < 0.1;
  if (old) {
    let aw = abs(i.ng); uv = select(select(i.pos.xy, i.pos.xz, aw.y > aw.z), i.pos.zy, aw.x > max(aw.y, aw.z)); a = 0.3; k = 0u; sc = 1.0; g = f;
    if (id < 1.5 && i.uv.y > 511.0) { if (o.s.metal < 0.3) { return o; } k = 7u; uv = vec2f(dot(i.pos, T), i.uv.y); a = 0.8; }
  } else if (rim || collar) {
    let r = x13hard_rim(i.pos); let q = x13hard_sw(r);
    let s = fract(q.x / 4.992) * 4.0; let row = floor(s); g = f; k = 13u;
    let e = abs(r.xz) - vec2f(0.5, 0.35); let rd = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0) - 0.25;
    deep = r.y < -0.06; let v = select(select(max(q.y, -0.065), rd, rd > 0.06), p.y - max(rd, 0.0) * 0.3, deep);
    uv = vec2f(s - row, row * 0.256 + clamp((v + 0.43) / 0.58, 0.05, 0.95) * 0.256) * 1.024;
  } else if (cl == 2u || cl == 3u) {
    uv = i.uv; k = 14u;
    if (kd == 14u && md == 3u) { uv = vec2f(uv.x + uv.y, uv.x - uv.y) * 0.7071; }
    if (cl == 2u && pt > 0.05 && pt < 0.2) { sc = 0.032 / pt; }
    else if (cl == 3u) { sc = select(0.26, 0.4, bay); if ((pt > 0.0 && kd == 14u) || i.uv.x > 1190.0) { a = 0.0; } }
  } else if (cl == 4u) { k = 17u; uv = i.uv; }
  else if (cl == 5u) { if (f > 0.002) { return o; } k = 7u; uv = i.uv.yx; a = 0.3; sc = 1.0; g = f; }
  else if (cl == 6u) {
    g = f / max(pt, 0.02) * 0.06; if (g > 0.0018) { return o; }
    o.s.albedo = pk.rgb * mix(0.78, 1.0, mk_ss(0.2, 0.75, i.ao)); k = 11u; sc = 1.0;
    uv = select(vec2f(0.032, 0.096), vec2f(0.224, 0.032), fract(i.edge) > 0.5) + (i.uv - 0.5) * 0.06;
  } else if (bay && p.y > -0.16 && max(a3.x - 0.9, a3.z - 0.7) > -0.06 && met && length(i.pos.yz) < 4.526 && an.y < 0.7) {
    //                        
    let fw = a3.x - 0.9 > a3.z - 0.7;
    uv = vec2f(select(p.x, p.z, fw) * 0.5 + 0.512, clamp((0.044 - (length(i.pos.yz) - 4.5)) / 0.75, 0.01, 0.245) + select(0.768, 0.512, fw)); k = 16u;
  } else if (i.uv.x > 90.0 && i.uv.x < 990.0) {
    let b = floor((i.uv.x - 100.0) / 10.0);
    uv = vec2f(i.uv.x - b * 10.0 + b * 0.37, 0.008 + clamp(b * 0.002 - abs(i.uv.y), 0.0, 0.24) + 0.256 * step(0.0, i.uv.y)); k = 16u;
  } else if (kd == 10u && md == 2u && !bay) { k = 14u; sc = 0.28; }
  else if (kd == 14u && pt > 0.0 && pt < 0.025) { k = 16u; uv = vec2f(uv.x, 0.02 + fract(uv.y * 5.0) * 0.2); }
  else if (!met && (pk.a > 0.68 || mk_lum(pk.rgb) < 0.05)) { return o; }
  g *= sc;
  let t = tx_layer(TX_texhard_surf, uv * sc, k, vec2f(g, 0.0), vec2f(0.0, g)) * 2.0 - 1.0;
  let c = o.s.albedo; let d = 1.0 - mk_ss(0.12, 0.35, mk_lum(c));
  let w = saturate(t.w) * a; let ink = saturate(-t.w);
  let b = mix(mix(c * 0.4, max(c * 1.8, vec3f(0.37)), d), vec3f(0.62), saturate((c.r - c.b) * 4.0));
  var al = c * (1.0 + t.z) + t.z * 0.03 * d;
  if (k > 12u) {
    let top = bay && k == 15u && p.y > -0.11 && max(a3.x - 0.9, a3.z - 0.7) > -0.06;
    let z = t.z * select(select(2.15, 2.8, bay), 2.0, k == 13u && !deep) * a * mk_ss(0.008, 0.0055, f) + select(0.0, 0.5, top);
    al = c * exp2(z) + max(z, 0.0) * 0.06 * d;
    o.selfShadow = max(o.selfShadow, saturate(-z - 0.2) * 0.5);
    o.s.metal *= 1.0 - saturate(z) * select(select(0.55, 0.2, bay), 0.2, k == 13u);
  }
  o.s.albedo = saturate(mix(mix(al, b, w * 0.9), vec3f(0.03), ink));
  o.s.metal *= 1.0 - max(w * d * 0.7, ink);
  o.s.rough = clamp(o.s.rough - t.z * 0.25 + w * 0.08, 0.1, 1.0);
  o.s.n = normalize(o.s.n - (T * t.x + B * t.y));
  o.emit += (o.s.albedo - o0.s.albedo) * vec3f(0.65, 0.6, 0.55) * max(x.extra.w, 0.0) * i.ao * o.s.cavity * (1.0 - 0.5 * o.s.metal);
  return o;
}
`;
const KEEP = tex4KeepAt('texhard', 'sqrt(length(i.dpx) * length(i.dpy))');
const READ = 'let t = tx_layer(TX_texhard_surf, uv * sc, k, vec2f(g, 0.0), vec2f(0.0, g)) * 2.0 - 1.0;';
let SRC4 = SRC3;
if (KEEP !== '1.0')
  SRC4 = SRC4.replace(
    READ,
    'var' +
      READ.slice(3) +
      `
  if (k == 14u || k == 15u || (k == 16u && uv.y < 0.512)) { t *= ${KEEP}; }`,
  );
if (texhardRelief)
  SRC4 = SRC4.replace(
    '  o.emit += (o.s.albedo',
    `  if (old && k == 7u) {
    let gc = (i.uv.x - select(0.192, 0.576, i.uv.x > 0.384)) * 1.25;
    let along = vec2f(dot(i.dpx, T), dot(i.dpy, T)); let du = vec2f(i.duvx.x, i.duvy.x);
    if (abs(gc) < 0.07 && length(du) > 0.6 * length(along) + 1e-9) {
      let rw = x13texhard_srw(i);
      if (rw > 0.0) {
        let ac = i.uv.y - select(512.048, 512.144, i.uv.y > 512.096);
        o.s = x13texhard_srl(o.s, vec2f(gc, ac) + 0.128, 3u, vec2f(du.x * 1.25, i.duvx.y), vec2f(du.y * 1.25, i.duvy.y), T * sign(dot(du, along)), B, rw);
      }
    }
  }
  o.emit += (o.s.albedo`,
  );
export const x13texhardShip = tex4KeepWgsl('texhard') + texhardReliefWgsl('s') + texhardLib('s', SRC4, false);
export const x13texhardShipCall = texhardOn ? '\n  o = x13texhard_sship(o, i, x, f, T, B);' : '';
