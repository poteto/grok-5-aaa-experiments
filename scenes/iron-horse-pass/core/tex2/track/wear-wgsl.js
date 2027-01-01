//
//
import {
  TEXEL0,
  NL,
  SLOT,
  GUT,
  INNER,
  COLS,
  AW,
  AH,
  S0,
  L0,
  RSTRIP,
  TSTRIP,
  TLEN,
  RK,
  TK,
  GRAIN,
  IRON0,
  ICOL,
  NIRON,
  IK,
} from './layout.js';
import { HEAD, LV0, LOD } from './stream.js';
import { TIE0 } from './bake.js';
const f = (v) => String(+(+v).toFixed(6)) + (Number.isInteger(+(+v).toFixed(6)) ? '.0' : '');

export const T2K = /* wgsl */ `
@group(1) @binding(14) var t2kTex: texture_2d_array<f32>;
var<private> t2kX: vec3f;
fn t2kApply(s0: Surf, c: vec4f, t: vec4f, id: vec2u, G: vec3f, H: vec3f, dwx: vec3f, dwy: vec3f, dcx: vec3f, dcy: vec3f) -> Surf {
  t2kX = vec3f(1.0);
  let b0 = i32(wtU.k.w);
  if (b0 == 0 || id.x > 4u) { return s0; }
  let K = wtTab[b0];
  if (K.x <= 0.0) { return s0; }
  let m = id.x; let I = wtI[id.y]; let Rt = vec3f(-H.z, 0.0, H.x);
  var ch = 0; var uv = vec2f(t.x - ${f(S0)}, t.y - ${f(L0)}); var ta = H; var tb = Rt;
  var dx = vec2f(dot(dwx, H), dot(dwx, Rt)); var dy = vec2f(dot(dwy, H), dot(dwy, Rt));
  let X = normalize(I.x.xyz); let Y = normalize(I.y.xyz); let Z = normalize(I.z.xyz);
  let ln = vec3f(dot(G, X), dot(G, Y), dot(G, Z)); let an = abs(ln);
  if (m == 1u) {
    if (abs(c.w) > 2.5) { return s0; }
    let ax = abs(c.y); let y = c.z;
    var a = 0.141 + max(ax - 0.0095, 0.0) * 1.05 + max(0.008 - y, 0.0);
    if (y > 0.0245) { a = 0.076 + (0.0895 - y); } if (y > 0.0895) { a = 0.0555 + max(0.031 - ax, 0.0); }
    if (y > 0.0945) { a = 0.0285 + (0.1215 - y); } if (y > 0.1215) { a = ax; }
    ch = 1; uv = vec2f(uv.x * ${f(RK)}, (select(0.0, 2.0, c.w > 0.0) + step(0.0, c.y)) * ${f(RSTRIP)} + min(a, 0.218));
    dx = vec2f(dcx.x * ${f(RK)}, length(dcx.yz)); dy = vec2f(dcy.x * ${f(RK)}, length(dcy.yz));
    tb = normalize(cross(H, G) + 1e-5) * sign(c.y * c.w + 1e-4);
  } else if (m == 2u) {
    let sg = select(-1.0, 1.0, c.z > 0.0); var q = c.xz; ta = X; tb = Z; dx = dcx.xz; dy = dcy.xz;
    if (an.x > 0.6) { q = vec2f(c.x * 0.9 + c.z, c.y + 0.08); ta = Z; tb = Y; dx = dcx.zy; dy = dcy.zy; }
    else if (ln.y <= 0.45) { q.y = sg * (I.q.w - c.y * 0.6); tb = -Y * sg; dx.y = -sg * 0.6 * dcx.y; dy.y = -sg * 0.6 * dcy.y; }
    ch = 2; uv = vec2f(q.x * ${f(TK)} + ${f(TLEN / 2)}, (floor(I.x.w / 0.56 + 0.5) - ${f(TIE0)} + 0.5) * ${f(TSTRIP)} + clamp(q.y, -0.215, 0.215));
    dx.x *= ${f(TK)}; dy.x *= ${f(TK)};
  } else if (m >= 3u) {
    var q = c.zy; ta = Z; tb = Y; dx = dcx.zy; dy = dcy.zy;
    if (an.y > max(an.x, an.z)) { q = c.xz; ta = X; tb = Z; dx = dcx.xz; dy = dcy.xz; } else if (an.z > an.x) { q = c.xy; ta = X; dx = dcx.xy; dy = dcy.xy; }
    let o = fract(vec2f(I.o.w * 7.13, I.o.w * 3.71) + round(ln.xy * 2.0) * 0.37);
    if (m == 4u) { ch = 3; let k = min(I.q.x, 0.036); uv = 0.04 + o * 0.032 + clamp(q * k, vec2f(-0.036), vec2f(0.036)); dx *= k; dy *= k; }
    else {
      ch = 3;
      let sg = sign(c.x + 1e-5); let fz = select(1.0, -1.0, fract(I.o.w * 3.1 + sg * 0.3) > 0.5);
      let col = ${f(IRON0)} + floor(fract(I.o.w * 13.7 + sg * 0.41) * ${f(NIRON - 0.01)}) * ${f(ICOL)};
      if (c.w > 0.5 && c.w < 1.5 && an.y > 0.5) {
        // spike head, in its own coordinates
        let e = vec2f(0.074 - abs(c.x), (c.z - sign(c.z) * 0.05) * fz);
        ta = -X * sg; tb = Z * fz; dx = dcx.xz; dy = dcy.xz;
        uv = vec2f(${f(GRAIN + 0.0225)}, (floor(fract(I.o.w * 9.7 + sg * 0.37) * 3.99) + 0.5) * 0.056) + clamp(e, vec2f(-0.019, -0.024), vec2f(0.03, 0.024));
      } else {
        // each tie plate takes one of the variants; bars and bolts read its plain middle
        var e = vec2f(abs(c.x) - 0.06, c.z * fz); ta = X * sg; tb = Z * fz; dx = dcx.xz; dy = dcy.xz;
        if (c.w > 0.5 || an.y <= 0.5) {
          let fq = fract(q.yx / vec2f(0.16, 0.5) + o); e = abs(fq * 2.0 - 1.0) * vec2f(0.04, 0.15) + vec2f(0.035, -0.075);
          let t0 = ta; ta = tb * sign(0.5 - fq.x); tb = t0 * sign(0.5 - fq.y); dx *= 0.55; dy *= 0.55;
        }
        uv = vec2f(col, 0.084) + clamp(e, vec2f(0.003, -0.1), vec2f(0.09, 0.1)) * ${f(IK)}; dx *= ${f(IK)}; dy *= ${f(IK)};
      }
    }
  }
  let la = max(length(dx), 1e-6); let lb = max(length(dy), 1e-6); let hi = max(la, lb);
  let fp = max(sqrt(la * lb), hi / 3.0);
  let C = wtTab[b0 + ${LV0} + ch * ${NL}];
  let lod = log2(fp / ${f(TEXEL0)}) + C.w + K.z;
  let end = vec4f(${LOD.map((l) => f(l.end)).join(', ')})[ch];
  var w = (1.0 - smoothstep(end - 1.0, end, lod)) * K.x;
  if (w <= 0.0) { return s0; }
  let sz = 1.0 / vec2f(${AW}.0, ${AH}.0);
  let o = select(dy, dx, la > lb) / hi * clamp((hi / fp - 1.3) * 0.4, 0.0, 0.8);
  var A = vec4f(0.0); var B = vec4f(0.0); var lv = 0.0; var acc = 0.0; var n = 0;
  for (var l = select(clamp(i32(floor(lod)) - 1, 0, ${NL - 1}), 0, ch == 3); l < ${NL}; l++) {
    let V = vec3i(wtTab[b0 + ${LV0} + ch * ${NL} + l].xyz);
    let q = uv / (${f(TEXEL0 * INNER)} * exp2(f32(l))); let g = vec2i(floor(q));
    if (any(g < vec2i(0)) || any(g >= V.xy)) { break; }
    let k = V.z + g.y * V.x + g.x; let e = i32(wtTab[b0 + ${HEAD} + (k >> 2u)][k & 3]);
    if (e > 0) {
      let sl = (e & 511) - 1; let mip = clamp(lod - f32(l), 0.0, 2.0);
      let wt = select(f32(e >> 9u) / 63.0, 1.0, n > 0) * (1.0 - acc);
      let at = vec2f(f32(sl % ${COLS}), f32(sl / ${COLS})) * ${SLOT}.0 + ${GUT}.0 + fract(q) * ${INNER}.0; let oo = o * exp2(mip);
      var a = textureSampleLevel(t2kTex, wtS, (at + oo) * sz, 0, mip); var b = textureSampleLevel(t2kTex, wtS, (at + oo) * sz, 1, mip);
      if (hi > fp * 1.3) { a = 0.5 * (a + textureSampleLevel(t2kTex, wtS, (at - oo) * sz, 0, mip)); b = 0.5 * (b + textureSampleLevel(t2kTex, wtS, (at - oo) * sz, 1, mip)); }
      A += wt * a; B += wt * b;
      lv += wt * (f32(l) + mip); acc += wt; n++;
      if (acc > 0.99) { break; }
    }
  }
  if (acc <= 0.0) { return s0; }
  A /= acc; B /= acc; lv /= acc; w *= acc;
  let e2 = B.xy * 2.0 - 1.0; let sl = sign(e2) * e2 * e2 * 2.0; let bump = ta * sl.x + tb * sl.y;
  var s = s0;
  let k = mix(vec3f(1.0), A.rgb * 2.0, w);
  let metal = smoothstep(0.1, 0.3, s.f0.g);
  s.albedo *= mix(k, vec3f(1.0), metal * 0.7); s.f0 *= mix(vec3f(1.0), k, metal); t2kX = k * k;
  s.n = normalize(s.n + bump * w * (1.0 - metal * 0.7));
  s.ao *= mix(1.0, B.z, w); s.shade *= mix(1.0, B.w, w);
  s.rough = clamp(s.rough + (A.a - 0.5) * w, 0.3, 1.0);
  if (K.y > 0.5) { s.albedo = mix(s.albedo, 0.12 + 0.12 * cos(lv + vec3f(0.0, 2.0, 4.0)), 0.7 * w); }
  return s;
}
`;
