//
//
//
//
import * as V from '../../../world/geo/vast.js';
import { NK, NB } from './params.js';
import { carry, moved } from '../../eng/open/open-far-air.js';

//
export const SEAT = {
  o: [54.60795083927883, 97.41165161875723, 386.6662089330649],
  f: [-0.060545236314974, -0.09136590696041387, -0.9939751231317938],
};

export const ND = 12; //
//
const NA = 96,
  FC = [-60, 10, 30],
  A0 = 1.2,
  AS = 3.4,
  SH = [3300, 4800, 7700, 11500];
export const D0 = NK + 3 + NB * 3; //
export const F0 = D0 + ND * 2;
export const NDU = ND * 2 + NA;

//
//
export const SEATS = [
  [-550, -4000, 1000, 700, -0.14, 285, 1.9, 110],
  [350, -4450, 500, 400, 0.1, 560, 0.5, 65],
  [-2300, -2700, 800, 600, -0.64, 512, 1.7, 125],
  [-1400, -4900, 800, 600, -0.3, 390, 1.2, 90],
  [-1000, -1230, 500, 250, -0.65, 160, 0.45, 45],
  [-450, -3100, 550, 400, -0.15, 135, 1, 65],
  [-4900, -1700, 900, 600, 1.57, 700, 0.45, 168],
  [-4300, -3300, 800, 500, 1.2, 680, 0.5, 168],
  [-2600, 2600, 1000, 500, -0.6, -130, 0.3, 146],
  [600, 2500, 1000, 450, 0, -130, 0.3, 124],
  [3400, 1500, 1000, 500, 1.2, -170, 0.3, 147],
  [3000, -900, 700, 400, 1.57, 200, 0.6, 134],
];

//
export function findFeet(H) {
  const eye = FC[1];
  let T = new Float32Array(NA * 4);
  for (let i = 0; i < NA; i++) {
    const a = A0 + ((i + 0.5) / NA) * AS,
      dx = Math.cos(a),
      dz = Math.sin(a);
    let sky = -0.2;
    for (let r = 1500; r < SH[0]; r += 50) sky = Math.max(sky, (H(FC[0] + dx * r, FC[2] + dz * r) - eye) / r);
    for (let k = 0; k < 3; k++) {
      let foot = NaN;
      for (let r = SH[k]; r < SH[k + 1]; r += 40) {
        const g = H(FC[0] + dx * r, FC[2] + dz * r),
          s = (g - eye) / r;
        if (s > sky) {
          if (isNaN(foot)) foot = eye + sky * r;
          sky = s;
        }
      }
      T[i * 4 + k] = isNaN(foot) ? eye + sky * 0.5 * (SH[k] + SH[k + 1]) : foot;
    }
  }
  //
  for (let p = 0; p < 6; p++) {
    const N = new Float32Array(T.length);
    for (let i = 0; i < NA; i++)
      for (let j = 0; j < 4; j++)
        N[i * 4 + j] =
          0.25 * T[Math.max(i - 1, 0) * 4 + j] + 0.5 * T[i * 4 + j] + 0.25 * T[Math.min(i + 1, NA - 1) * 4 + j];
    T = N;
  }
  return T;
}

//
export function findBodies(H) {
  const L = SEATS.map(([x, z, a, b, yaw, y, w, v]) => {
    let fl = H(x, z);
    for (let q = 0; q < 8; q++) fl = Math.min(fl, H(x + Math.cos(q * 0.785) * 300, z + Math.sin(q * 0.785) * 300));
    return { x, y: Math.max(y, fl + 20), z, yaw, a, b, v, w };
  });
  L.feet = findFeet(H);
  return L;
}
export function packBodies(list, U, off = 0) {
  U.fill(0, off, off + NDU * 4);
  list.slice(0, ND).forEach((b, i) => U.set([b.x, b.y, b.z, b.w, b.a, b.v, b.b, b.yaw], off + i * 8));
  if (list.feet) U.set(list.feet, off + ND * 8);
  return U;
}

const W0 = V.CUES?.falls?.[0] || { x: 1e5, z: 1e5, dir: [0, 0] };
const W1 = carry([W0.x + W0.dir[0] * 250, 100, W0.z + W0.dir[1] * 250]);
const FALLS = `vec2f(${W1[0].toFixed(1)}, ${W1[2].toFixed(1)})`;
//
const POOL = carry([-5600, 700, -2000]).map((v) => v.toFixed(1)),
  PK = moved() ? 1.35 : 1,
  far = (v) => (v * (moved() ? 1.3 : 1)).toFixed(1);
export const DEPTH_WGSL = /*wgsl*/ `
struct XDep { L: vec3f, T: vec3f };
// mean density of an exponential layer of scale height H between heights a and b above its base
fn x_dep_avg(a: f32, b: f32, H: f32) -> f32 {
  let ea = exp(-max(a, 0.0) / H); let eb = exp(-max(b, 0.0) / H); let dh = (max(b, 0.0) - max(a, 0.0)) / H;
  return select((ea - eb) / dh, ea, abs(dh) < 0.02);
}
// optical depth of the added haze along the ray
fn x_dep_od(o: vec3f, d: vec3f, t: f32, w: f32) -> f32 {
  let s0 = mix(550.0, 420.0, w); let path = max(t - s0, 0.0);
  let e = path * path / (path + 500.0);
  let p = o + d * min(t, 20000.0);
  let base = w * x_air_at(p.xz).b;
  let avg = x_dep_avg(o.y + d.y * s0 - base, p.y - base, 600.0);
  let od = e * 0.00016 * mix(0.35, 1.0, avg);
  let cap = 0.2;
  // damp air hanging in front of the falls cliff
  let q = o.xz - ${FALLS}; let along = clamp(-dot(q, d.xz) / max(dot(d.xz, d.xz), 1e-6), 0.0, t);
  let dq = length(q + d.xz * along); let thru = max(t - along + 500.0, 0.0);
  let damp = 0.04 * exp(-dq * dq / 250000.0) * smoothstep(0.0, 500.0, thru) * smoothstep(300.0, 800.0, t);
  // up the valley the added air eases off over the high far slopes
  let ease = 1.0 - 0.75 * smoothstep(${far(3500)}, ${far(5500)}, t) * w * mix(0.2, 1.0, smoothstep(400.0, 1000.0, p.y));
  let ko = mix(0.85, 0.6, smoothstep(1500.0, 4000.0, t)) * mix(1.0, 0.6, smoothstep(5000.0, 9000.0, t)) * mix(1.0, 0.6, smoothstep(0.6, 0.95, dot(normalize(d.xz + vec2f(1e-4, 0.0)), MD_SAZ)));
  return (cap * (1.0 - exp(-od / cap)) * mix(ko, 0.95, w) * ease + damp) * xa_depthHaze();
}
// mean density of a slab between heights a and b over its top: full down to -D, fading over H above and below
fn x_dep_c(y: f32, H: f32, D: f32) -> f32 {
  if (y > 0.0) { return H * (1.0 - exp(-y / H)); }
  if (y > -D) { return y; }
  return -D - H * (1.0 - exp((y + D) / H));
}
fn x_dep_slab(a: f32, b: f32, H: f32, D: f32) -> f32 {
  if (abs(b - a) < 1.0) { let y = 0.5 * (a + b); return exp(-max(max(y, -D - y), 0.0) / H); }
  return (x_dep_c(b, H, D) - x_dep_c(a, H, D)) / (b - a);
}
// the cool hue of clear air in direction d, at unit luminance
fn x_dep_hue(d: vec3f) -> vec3f {
  let sky = mdAirS(normalize(vec3f(d.x, max(d.y, 0.1), d.z))).rgb;
  let h = sky / max(lum(sky), 1e-3);
  return mix(h, vec3f(0.72, 1.03, 1.45), 0.4);
}
// colour of the added haze: the level of the air already on the ray, in the cool hue of the sky's air
fn x_dep_src(L: vec3f, T: vec3f, d: vec3f, lit: f32, w: f32) -> vec3f {
  let own = L / max(1.0 - T, vec3f(0.02));
  let dd = normalize(vec3f(d.x, max(d.y, 0.1), d.z));
  let sky = mdAirS(dd).rgb;
  let k = smoothstep(0.03, 0.15, 1.0 - T.g);
  let c = mix(sky * 0.8 * mix(0.6, 1.0, lit), own, k);
  let cc = mix(c, x_dep_hue(d) * lum(c), mix(1.0, 0.5, w));
  return max(cc, vec3f(0.0)) * 1.03;
}
fn x_dep_foot(i: i32) -> vec4f { return x_air_U[${F0} + clamp(i, 0, ${NA - 1})]; }
fn x_dep(L0: vec3f, T0: vec3f, o: vec3f, d: vec3f, t: f32, w: f32, lit: f32) -> XDep {
  var R = XDep(L0, T0);
  let amt = xa_depthMist(); let hz = xa_depthHaze();
  if (amt + hz <= 0.0 || t < 300.0) { return R; }
  let hod = x_dep_od(o, d, t, w);
  let src = x_dep_src(L0, T0, d, lit, w);

  // ---- bodies of mist
  if (t > 1000.0 && amt > 0.0) {
    var od = 0.0; var sm_ = 0.0; var up = 0.0;
    for (var i = 0; i < ${ND}; i++) {
      let A = x_air_U[${D0} + i * 2]; if (A.w <= 0.0) { break; }
      let B = x_air_U[${D0} + i * 2 + 1];
      let cs = cos(B.w); let sn = sin(B.w); let ir = 1.0 / B.xz;
      let ro = o.xz - A.xz;
      let lo = vec2f(ro.x * cs + ro.y * sn, ro.y * cs - ro.x * sn) * ir;
      let ld = vec2f(d.x * cs + d.z * sn, d.z * cs - d.x * sn) * ir;
      let a = max(dot(ld, ld), 1e-12); let b = dot(lo, ld); let D = b * b - a * (dot(lo, lo) - 1.0);
      if (D <= 0.0) { continue; }
      let sq = sqrt(D); let tc = -b / a; let hw = sq / a;
      let t0 = max(tc - hw, 0.0); let t1 = min(tc + hw, t);
      if (t1 <= t0) { continue; }
      // integral of (1 - r^2) across the footprint
      let m = D / a; let u0 = (t0 - tc) / hw; let u1 = (t1 - tc) / hw;
      let foot = m * hw * ((u1 - u0) - (u1 * u1 * u1 - u0 * u0 * u0) / 3.0);
      // full under a soft, uneven top that sinks toward the rim
      let al = lo.x + ld.x * tc;
      let top = A.y + (sin(al * 4.0 + f32(i) * 2.1) * 0.6 + sin(al * 9.0 + f32(i) * 5.3) * 0.4) * 0.2 * B.y - (1.0 - m) * B.y * 0.4;
      let ya = o.y + d.y * t0 - top; let yb = o.y + d.y * t1 - top;
      let k = foot * x_dep_slab(ya, yb, B.y * 0.3, B.y * 0.8) * A.w;
      od += k; sm_ += k * 0.5 * (t0 + t1); up += k * saturate(0.6 + 0.5 * (ya + yb) / B.y);
    }
    let p = o + d * t; let far = smoothstep(${far(2500)}, ${far(5000)}, length(p.xz));
    var po = 0.0; var ph = 0.5; var pk = 0.0;
    if (far > 0.0 && w < 1.0) {
      let pn = noise3(vec3f(p.x / 9000.0, 0.3, p.z / 9000.0)).g;
      let side = 1.0 - 0.7 * smoothstep(0.5, 0.9, dot(normalize(d.xz + vec2f(1e-4, 0.0)), MD_SAZ));
      // damp air pooled at the foot of the western massif
      let mq = (p.xz - vec2f(${POOL[0]}, ${POOL[2]})) / vec2f(${(2500 * PK).toFixed(1)}, ${(1800 * PK).toFixed(1)});
      let pool = 1.0 - smoothstep(0.6, 1.2, length(mq));
      po = 0.35 * pool * side * far * exp(-max(p.y - ${POOL[1]}, 0.0) / 250.0) * (1.0 - w) * (0.5 + pn) * amt;
      // elsewhere thin broken bands hugging the foot of each slope
      let fq = p.xz - vec2f(${FC[0].toFixed(1)}, ${FC[2].toFixed(1)}); let fr = length(fq);
      let fi = fract((atan2(fq.y, fq.x) - ${A0}) / 6.2831853 + 1.0) * 6.2831853 / ${AS} * ${NA}.0 - 0.5;
      if (fr > ${SH[0]}.0 && fr < ${SH[3]}.0 && fi < ${NA - 1}.0) {
        let i0 = i32(floor(fi));
        let F = mix(x_dep_foot(i0), x_dep_foot(i0 + 1), fract(fi));
        let k1 = smoothstep(${SH[1] - 300}.0, ${SH[1] + 300}.0, fr); let k2 = smoothstep(${SH[2] - 300}.0, ${SH[2] + 300}.0, fr);
        let fy = mix(mix(F.x, F.y, k1), F.z, k2);
        let dir = fq / fr; let lay = k1 + k2;
        let n = noise3(vec3f(dir * 7.0, 0.61 + lay * 0.37));
        let n2 = noise3(vec3f(p.x, p.y * 4.0, p.z) / 2500.0);
        let H = 0.011 * fr;
        let h = p.y - fy - 0.3 * H + ((n.g - 0.5) + (n2.r - 0.5) * 0.6) * H * 2.0;
        let brk = smoothstep(0.46, 0.6, n.r);
        let band = exp(-max(h, 0.0) / H) * smoothstep(-3.0 * H, -0.5 * H, h);
        pk = 0.7 * mix(1.0, 0.6, smoothstep(0.6, 0.95, dot(dir, MD_SAZ))) * mix(mix(0.7, 1.0, k1), 1.2, k2) * band * mix(0.1, 1.0, brk) * (1.0 - pool) * (1.0 - w) * smoothstep(${SH[0]}.0, ${SH[0] + 500}.0, fr) * (1.0 - smoothstep(${SH[3] - 1500}.0, ${SH[3]}.0, fr)) * smoothstep(0.0, 8.0, min(fi, ${NA - 1}.0 - fi)) * amt;
        ph = mix(0.5, saturate(1.0 - h / (2.0 * H)), pk / max(pk + po, 1e-5));
        po += pk;
      }
    }
    if (od + po > 0.0) {
      let sb = sm_ / max(od, 1e-6);
      let n = noise3((o + d * sb) / vec3f(3000.0, 600.0, 3000.0));
      let bo = max(od * 0.004 * amt * mix(1.0 + (n.r - 0.5) * 2.0, 1.6 * smoothstep(0.44, 0.6, n.r), 0.75 * w), 0.0);
      let mo = bo + po; let sh = bo / max(mo, 1e-6);
      let s = mix(t, sb, sh); let q = o + d * s; let h = mix(ph, up / max(od, 1e-6), sh);
      let cap = 0.7;
      let tm = exp(-cap * (1.0 - exp(-max(mo, 0.0) / cap)));
      let vis = mix(0.6, 1.0, smoothstep(-80.0, 80.0, q.y + 40.0 - x_air_at(q.xz).g));
      var col = mix(vec3f(0.7, 0.8, 1.0), vec3f(1.4, 1.36, 1.38), saturate(vis * (0.4 + 0.8 * h)));
      // keep the mist cool; only the sunlit tops warm a little
      let hue = x_dep_hue(d);
      let cc = mix(hue, vec3f(1.0), 0.35) * mix(vec3f(1.0), vec3f(1.06, 1.0, 0.94), smoothstep(0.6, 1.0, h) * vis);
      let sky = lum(mdAirS(normalize(vec3f(d.x, 0.1, d.z))).rgb);
      col = mix(col, cc * lum(col), mix(1.0, 0.8, w)) * mix(1.0, 0.93, w);
      // bands at the feet of slopes sit a little above the brightness of the air around them
      col = mix(col, cc * sky * 1.3, pk / max(mo, 1e-6));
      // the share of the air in front of the body veils it
      let f = saturate(s / t); let Tf = pow(max(R.T, vec3f(0.02)), vec3f(f));
      let Lf = R.L * (1.0 - Tf) / max(1.0 - R.T, vec3f(1e-3));
      R.L = Lf + (R.L - Lf) * tm + Tf * col * (1.0 - tm); R.T *= tm;
    }
  }
  let th = exp(-hod * vec3f(0.85, 1.0, 1.2));
  R.L = R.L * th + src * (1.0 - th); R.T *= th;
  return R;
}
`;
