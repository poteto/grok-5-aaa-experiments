import { SID, LEVELS, FINER, PAGE, BORDER, SLOT, COLS, ROWS } from './pages.js';
import { QUALITY } from './quality.js';

export const ROCK_O = [236, 0, 186],
  ROCK_S = 128,
  ROCK_BIAS = 0.3;

const TRACE_BIAS = QUALITY.bias[1].toFixed(2);

export const ROCK_SHADE = /* wgsl */ `
var<private> st_rk: f32 = 1.0;
struct StR { f: f32, lift: f32, share: f32, lv: f32, on: bool, boost: f32 };

fn st_rkSoft(x: f32, lo: f32, hi: f32) -> f32 {
  let l = select(lo, hi, x > 0.0); return l * x * inverseSqrt(l * l + x * x);
}

struct StRkP { e: u32, l: u32, tm: f32, o: vec2f, uv: vec2f, fade: f32 };

fn st_rkFind(s: u32, l0: u32, q: vec2f) -> vec2u {
  var l = min(l0, ${LEVELS - 1}u);
  for (var i = 0; i < ${LEVELS}; i++) {
    let e = st_entry(s, l, q);
    if (e != 0u || l >= ${LEVELS - 1}u) { return vec2u(e, l); }
    l++;
  }
  return vec2u(0u, l);
}
fn st_rkPage(s: u32, l0: u32, q: vec2f) -> StRkP {
  let f = st_rkFind(s, l0, q);
  var P: StRkP; P.e = f.x; P.l = f.y;
  P.tm = f32(1u << f.y) / ${1 << FINER}.0;
  P.o = floor(q / (${PAGE}.0 * P.tm)) * (${PAGE}.0 * P.tm);
  let sl = (max(f.x, 1u) & 0xffffu) - 1u;
  P.uv = vec2f(f32(sl % ${COLS}u), f32(sl / ${COLS}u)) * ${SLOT}.0 + ${BORDER}.0;
  P.fade = select(0.0, f32((f.x >> 16u) & 255u) / 255.0, f.x != 0u);
  return P;
}

fn st_rkTap(s: u32, P: StRkP, q: vec2f) -> vec2f {
  let t = (q - P.o) / P.tm;
  var uv = (P.uv + t) / vec2f(${COLS * SLOT}.0, ${ROWS * SLOT}.0); var fade = P.fade;
  if (any(t < vec2f(-${BORDER - 1}.0)) || any(t > vec2f(${PAGE + BORDER - 1}.0))) {
    let Q = st_rkFind(s, P.l, q);
    fade = select(0.0, f32((Q.x >> 16u) & 255u) / 255.0, Q.x != 0u);
    uv = st_uv(max(Q.x, 1u), Q.y, q);
  }
  return (textureSampleLevel(st_pool, sLin, uv, 0.0).xy * 255.0 - 128.0) * fade;
}

fn st_rkTrace(s: u32, lv: f32, q: vec2f, u: f32, dir: vec2f, rise: f32, rich: f32, sun: bool) -> vec2f {
  let l0 = u32(lv);
  let P = st_rkPage(s, l0, q);
  if (P.e == 0u) { return vec2f(-1); }
  var bl = select(lv - f32(l0), 0.0, P.l != l0 || l0 >= ${LEVELS - 1}u);
  var P2 = P;
  if (bl > 0.0) { P2 = st_rkPage(s, l0 + 1u, q); if (P2.e == 0u) { bl = 0.0; } }
  let ns = select(0.0, 4.0 + 8.0 * rich, sun);
  let cs = min(i32(ceil(ns)), 9);
  var res = vec2f(0); var ray = select(1, 0, sun); var i = 0; var cnt = cs;
  var d = 0.0; var h = 0.0; var hit = 0.0; var st = 1.5; var dv = dir; var wo = 0.0;

  for (var k = 0; k < 17; k++) {
    if (ray > 4) { break; }
    let isSun = ray == 0;
    if (i == 0) {
      d = 0.0; h = 0.0; hit = 0.0; st = 1.5; cnt = cs;
      if (!isSun) {

        let a = select(-0.7071, 0.7071, ray == 1 || ray == 3); let b = select(-0.7071, 0.7071, ray == 1 || ray == 4);
        dv = vec2f(dir.x * a - dir.y * b, dir.x * b + dir.y * a);
        wo = sat(rich * 1.5 - select(0.5, 0.0, ray < 3));
        st = 3.0; cnt = select(1, 2, wo > 0.0);
      }
    }
    let qq = q + dv * ((d + 0.5 * st) * u);
    var sl = st_rkTap(s, P, qq);
    if (bl > 0.0) { sl = mix(sl, st_rkTap(s, P2, qq), bl); }
    var g = sl * (abs(sl) / 127.0 * 0.6 + 0.4) * ${(2.5 / 127).toFixed(6)};

    g *= inverseSqrt(max(1.0 - 0.16 * dot(g, g), 0.2));
    h += dot(g, dv) * st;
    d += st;
    if (isSun) {
      hit = max(hit, sat((h * 1.25 / d - rise) * 2.5 + 0.25) * sat((ns - f32(i)) / 3.0));
      st *= 1.27;
    } else {
      hit = max(hit, sat((h / d + 0.1) / 1.2) * select(1.0, wo, i == 1));
      st = 7.0;
    }
    i++;
    if (i >= cnt) {
      if (isSun) { res.x = hit; } else { res.y += 0.25 * hit; }
      i = 0; ray++;
    }
  }
  return res;
}
fn st_rock(s: SurfacePoint, m: ptr<function, Material>, K: f32) -> StR {
  var o = StR(1.0, 0.0, 1.0, 19.0, false, 0.0);
  let n = s.n;
  let l = s.p - vec3f(${ROCK_O.map((v) => v.toFixed(1)).join(', ')});
  let e = min(l, ${ROCK_S}.0 - l);
  let inside = smoothstep(0.0, 8.0, min(e.x, min(e.y, e.z)));
  let lod = st_level(s.fp * 1024.0) + ${ROCK_BIAS};
  let end = st_end(lod);
  if (K <= 0.0 || inside <= 0.0 || end >= ${LEVELS}.0 || (*m).ext.x > 0.05 || (*m).ao < 0.99) { return o; }
  o.on = true;
  let bed = s.id > 5.5;
  var w = pow(abs(n), vec3f(12.0)); w.y *= 12.0; w /= w.x + w.y + w.z;
  if (bed) { w = vec3f(0, 1, 0); }
  w = max(w - 0.2, vec3f(0)); w /= w.x + w.y + w.z;
  let q = l * 1024.0;
  var g = vec3f(0); var tone = 0.0; var aux = 0.0; var tot = 0.0; var cov = 0.0;
  var dom = 0; var dw = 0.0;
  for (var j = 0; j < 3; j++) {
    var wj = w.y; var qj = q.xz; var sid = ${SID.rockY}u;
    if (j == 1) { wj = w.x; qj = vec2f(q.z, 131071.0 - q.y); sid = ${SID.rockX}u; }
    if (j == 2) { wj = w.z; qj = vec2f(q.x, 131071.0 - q.y); sid = ${SID.rockZ}u; }
    if (wj <= 0.0) { continue; }
    let S = st_sample(sid, qj, lod);
    var gj = vec3f(S.slope.x, 0, S.slope.y);
    if (j == 1) { gj = vec3f(0, -S.slope.y, S.slope.x); }
    if (j == 2) { gj = vec3f(S.slope.x, -S.slope.y, 0); }
    if (wj > dw) { dw = wj; dom = j; }
    g += wj * gj; tone += wj * (S.tone - 1.0); aux += wj * S.aux; tot += wj; cov += wj * S.w; o.lv = min(o.lv, S.lv);
  }
  let it = 1.0 / tot;
  g *= it; tone *= it; aux *= it; cov *= it;
  let c = sat(cov) * inside;

  let far = smoothstep(0.004, 0.016, s.fp);
  let k = K * inside * st_rk * select(1.0, st_k(6u), bed) * mix(2.0, 3.4 * st_k(19u), far);
  let kk = min(k * k, 12.0) * 0.1 * c;
  g -= n * dot(g, n);
  let tn = tone * 2.0;
  let sn = aux * 1.3333;
  let lit = sat((*m).sunOcc * 2.5) * smoothstep(-0.05, 0.2, dot(n, SUN));
  let up = normalize(vec3f(SUN.x * 0.5, 1.0, SUN.z * 0.5));
  let rel = clamp(-dot(g, up), -1.0, 1.0) * st_k(5u);

  let rich = sat(st_rich());
  var sunK = 1.0; var skyK = 1.0; var keep = 1.0;
  if (rich > 0.0 && c > 0.0) {
    var qd = q.xz; var sd = ${SID.rockY}u; var L2 = SUN.xz;
    if (dom == 1) { qd = vec2f(q.z, 131071.0 - q.y); sd = ${SID.rockX}u; L2 = vec2f(SUN.z, -SUN.y); }
    if (dom == 2) { qd = vec2f(q.x, 131071.0 - q.y); sd = ${SID.rockZ}u; L2 = vec2f(SUN.x, -SUN.y); }
    let nl = dot(n, SUN);

    let rise = clamp(nl * inverseSqrt(max(1.0 - nl * nl, 0.05)) * 1.1, 0.25, 0.9);
    let sunW = smoothstep(-0.2, 0.05, nl) * smoothstep(0.0, 0.1, (*m).sunOcc);

    let lv = clamp(lod - st_bias() + ${TRACE_BIAS}, 0.0, ${LEVELS - 1}.0);
    let T = st_rkTrace(sd, clamp(max(lv, lod), 0.0, ${LEVELS - 1}.0), qd, exp2(lv) / ${1 << FINER}.0, normalize(L2), rise, rich, sunW > 0.0);
    let amt = select(0.0, rich * (1.5 - 0.5 * rich), T.x >= 0.0) * c * sat(dw * it * 2.0 - 1.0) * sat(K) * st_rk;

    let ms = mix(0.82, 0.78, far) * exp(mix(-0.591, -0.653, far) + mix(-1.029, -1.561, far) * rise + rich * (mix(0.442, 0.533, far) + mix(-0.086, -0.277, far) * rise));
    let ma = mix(0.84, 0.78, far) * mix(0.274 + 0.099 * rich, 0.208 + 0.087 * rich, far);
    let ds = mix(0.85, 0.75, far) * amt * sunW;
    sunK = (1.0 - ds * max(T.x, 0.0)) / (1.0 - ds * ms);
    skyK = exp2(st_rkSoft((ma - T.y) * mix(3.5, 2.8, far) * amt, 1.5, 0.8));

    keep = 1.0 - 0.3 * amt * sunW;
  }

  let se = st_rkSoft(sn * k * 0.7 * keep, 3.0, mix(1.2, 1.8, far)) - mix(0.2, 0.05, far) * kk * keep;
  (*m).sunOcc *= exp2(se) * sunK;
  (*m).occ *= exp2(max(min(tn, 0.0) * 0.15 * k, -1.0)) * skyK;

  let x = (tn + sn * mix(0.55, 0.3, lit) + rel * 0.3) * k;

  let e2 = st_rkSoft(x, 2.4, mix(0.6, 1.6, lit));

  (*m).rough = max((*m).rough, mix((*m).rough, 0.95, c));
  (*m).spec *= 1.0 - 0.5 * c;
  o.share = 1.0 - c * (1.0 - smoothstep(${LEVELS - 2}.0, ${LEVELS}.0, end));

  o.boost = sat(max(se, 0.0) * lit + max(e2, 0.0)) * c;
  o.f = exp2(e2 + 0.04 * c - 0.14 * kk * (1.0 - lit)) * (1.0 + (st_k(11u) - 0.97) * c * far);

  o.lift = sat(e2 * 1.5) * (1.0 - lit) * 0.4;
  return o;
}
fn st_rockPost(c: vec3f, R: StR) -> vec3f {
  if (!R.on) { return c; }
  if (st_dbg() == 1u) { return st_tint(R.lv) * 0.3; }
  if (st_dbg() == 2u) { return vec3f(R.f * 0.5) * 0.25; }
  var r = mix(c, vec3f(luma(c)) * vec3f(1.15, 1.0, 0.82), R.lift) * R.f;

  if (R.boost > 0.0) {
    let y = luma(r) / 0.35;
    let w = 0.08 * R.boost * sat(y);
    r *= vec3f(1.0 + w, 1.0, 1.0 - 1.5 * w) / (1.0 + 0.7 * R.boost * max(y - 1.0, 0.0));
  }
  return r;
}
`;
