import { LOBES_WGSL } from '../../modules/snowair/gen/cores.js';

import { KG } from './shape.js';

export const GX = 96,
  GY = 36,
  GZ = 72;
const NG = GX * GY * GZ;
export const CS = 7;
export const HS = 5;

export const NSIL = 9;

export const ROWS = {
  o: 'origin xyz, time',
  ax: 'heading x z, shutter, saturation of direct light',
  lo: 'gain, min px, time since impact, grid on',
  g0: 'grid min, voxel',
  n: 'live powder, grain, clump, total',
  ev: 'share kept per event',
  ed: 'density per event',
  e2: 'steps share, steps density, height scale, matte',
  k0: 'flake gain, powder gain, clump gain, mean shading depth (0: no powder drawn)',
  k1: 'sun, ambient, flake size, flake cover',
  k2: 'forward scattering, light through the core, glint, breakup',
  k3: 'streak, ceiling of optical depth, light on flakes, body clear',
  k4: 'flow x y z, age of the cloud',
  k5: 'flow centre x y z, expansion',
  b0: 'fox body xyz, radius',
  b1: 'fox head xyz, clearing',
  b2: 'fox tail xyz, 1 while the grid holds only steps',
  lo3: 'occupied min, powder gain of steps',
  hi3: 'occupied max, 0',
  k6: 'stretch, low shade, fill in shadow, relief',
  k7: 'march size xy, share of flecks, fleck cover',
  k8: 'gentleness of shading, fill of steps in shadow, fleck size, light on flecks',
  k9: 'live handfuls of spray, how far flecks are held off the fox, whitening of haze, firmness of billows',
  k10: 'strength of the clearing over the silhouette, light on grains of the splash, size of them, 0',
};

export const hostLight = (common) => {
  const real = common.includes('fn flLightV(') && common.includes('fn flLandAt(');
  const rl = common.includes('fn rlOpen(');
  if (!real)
    return /* wgsl */ `
struct PwL { sun: vec3f, amb: vec3f, ref_: f32 };
fn pwLight(p: vec3f) -> PwL { let y = max(frame.sunDir.y, 0.06); return PwL(frame.sunColor.rgb * (0.6 * y + 0.4 * (y + 0.3) / 1.3) / PI, skyIrradiance(vec3f(0.0, 1.0, 0.0)) * 1.1, 0.0); }
fn pwVis(p: vec3f) -> f32 { return sunShadowCheap(p); }
fn pwAir(c: vec3f, p: vec3f) -> vec3f { let T = fogTransmittance(p); return c * T + skyIrradiance(vec3f(0.0, 1.0, 0.0)) * frame.fogColor.rgb * (1.0 - T); }
`;
  return /* wgsl */ `
struct PwL { sun: vec3f, amb: vec3f, ref_: f32 };
fn pwLight(p: vec3f) -> PwL {
  let l = flLandAt(p.xz);
  var s = flSurf(p, vec3f(0.0, 1.0, 0.0), vec3f(0.93, 0.95, 0.97)); s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018;
  let o = flLightV(s, normalize(frame.camPos.xyz - p), 1.0, l);
  var dir = o.direct; var amb = o.ambient; var ref_ = 0.0;
  if (flOn() > 0.0) {
    ref_ = flP(46).z * 1.25;
    ${rl ? 'if (flP(92).x > 0.0) { dir *= flP(94).rgb * flP(103).y; amb *= flP(95).rgb * flP(103).y; ref_ *= flP(103).y; }' : ''}
    var gd = flP(28).rgb; if (flP(77).g > 0.0) { gd *= flP(77).rgb; }
    let tot = dir + amb; let fa = saturate(lum(amb) / max(lum(tot), 1e-5));
    dir = max(tot * mix(gd, flP(29).rgb, fa) - amb * flP(29).rgb, vec3f(0.0)); amb *= flP(29).rgb;
  }
  return PwL(dir, amb, ref_);
}
// the same sun the ground receives
fn pwVis(p: vec3f) -> f32 { return flSunVisCheap(p); }
fn pwAir(c: vec3f, p: vec3f) -> vec3f { if (flOn() > 0.0) { return flAir(c, p); } return c; }
`;
};

export const HEAD = /* wgsl */ `
// pwgroom
struct U { ${Object.keys(ROWS)
  .map((k) => `${k}: vec4f,`)
  .join('\n')} sil: array<vec4f, ${NSIL * 2}>, };
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<storage, read> hd: array<vec4f>;
@group(2) @binding(2) var<storage, read> sm: array<u32>;
@group(2) @binding(3) var<storage, read> live: array<u32>;
const GD = vec3i(${GX}, ${GY}, ${GZ});

fn dirW(q: vec3f) -> vec3f { return vec3f(q.x * u.ax.x - q.z * u.ax.y, q.y, q.x * u.ax.y + q.z * u.ax.x); }
fn dirL(q: vec3f) -> vec3f { return vec3f(q.x * u.ax.x + q.z * u.ax.y, q.y, -q.x * u.ax.y + q.z * u.ax.x); }
fn toW(p: vec3f) -> vec3f { return u.o.xyz + dirW(p); }
fn toL(p: vec3f) -> vec3f { return dirL(p - u.o.xyz); }
fn r3(s: u32) -> vec3f { let h = hashU(s); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
fn g3(s: u32) -> vec3f { return (r3(s) + r3(s ^ 0x9e3779b9u) - 1.0) * 2.0; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

struct Tr { off: u32, t0: f32, n: u32, hz: f32, a: vec4f, cls: u32, ev: u32, kind: u32, seed: u32, b: vec4f, bx: vec4f };
fn trk(i: u32) -> Tr {
  let q = i * ${HS}u;
  let A = hd[q]; let C = hd[q + 2u];
  return Tr(u32(A.x), A.y, u32(A.z), A.w, hd[q + 1u], u32(C.x), u32(C.y), u32(C.z), u32(C.w * 4096.0) + i * 7919u, hd[q + 3u], hd[q + 4u]);
}
fn smp(t: Tr, i: u32) -> vec3f {
  let w = sm[t.off + i];
  var p = t.bx.xyz + t.bx.w * vec3f(f32(w & 2047u) / 2047.0, f32((w >> 11u) & 1023u) / 1023.0, f32(w >> 21u) / 2047.0);
  // live height of the throws of the leap, scaled about the snow they left
  if (t.ev < 4u && p.y > 0.0) { p.y *= u.e2.z; }
  return p;
}
fn atL(t: Tr, s: f32) -> vec3f {
  let c = clamp(s, 0.0, f32(t.n - 1u)); let i = min(u32(c), t.n - 2u);
  return mix(smp(t, i), smp(t, i + 1u), c - f32(i));
}
// Catmull-Rom through the stored samples
fn at(t: Tr, s: f32) -> vec3f {
  let c = clamp(s, 0.0, f32(t.n - 1u)); let i = min(u32(c), t.n - 2u); let f = c - f32(i);
  let b = smp(t, i); let d = smp(t, i + 1u);
  var a = 2.0 * b - d; if (i > 0u) { a = smp(t, i - 1u); }
  var e = 2.0 * d - b; if (i + 2u < t.n) { e = smp(t, i + 2u); }
  return b + 0.5 * f * (d - a + f * (2.0 * a - 5.0 * b + 4.0 * d - e + f * (3.0 * (b - d) + e - a)));
}
fn velAt(t: Tr, s: f32) -> vec3f {
  let L = f32(t.n - 1u); let a = max(s - 0.75, 0.0); let b = min(s + 0.75, L);
  return (atL(t, b) - atL(t, a)) * t.hz / max(b - a, 1e-3);
}
fn evKeep(e: u32) -> f32 { if (e > 3u) { return u.e2.x; } return u.ev[e]; }
fn evDens(e: u32) -> f32 { if (e > 3u) { return u.e2.y; } return u.ed[e]; }
fn keep(t: Tr) -> bool { return hashUf(t.seed * 7u + 3u) < evKeep(t.ev); }

// Extinction area (m2) of a powder carrier now. Mass is conserved as the carrier spreads, so it dilutes; it is lost
// only as the ice settles out.
fn puffArea(t: Tr, age: f32, life: f32) -> f32 {
  let lf = saturate(age / life);
  var fin = smoothstep(0.0, select(select(0.03, 0.3, t.kind == 1u), 0.06, t.ev > 3u), age + select(0.015, 0.0, t.kind == 1u));
  if (t.kind == 2u) { fin = smoothstep(0.0, 0.16, age); }
  // the cloud of the burst gathers after contact, behind the first grains
  if (t.kind == 3u) { fin = 0.3 + 0.7 * smoothstep(0.0, 0.1, age); }
  // what is left of the launch clears before the grid moves to the impact
  if (t.ev == 0u) { fin *= 1.0 - smoothstep(-0.36, -0.2, u.lo.z); }
  let left = pow(max(1.0 - lf, 0.0), t.a.w);
  var amt = evKeep(t.ev) * evDens(t.ev);
  // what outlasts the first half second of the burst follows the dust knob
  if (t.ev == 1u) { amt *= evKeep(2u) * evDens(2u); }
  return t.a.x * fin * left * select(u.k0.y, u.lo3.w, t.ev > 3u) * amt;
}
fn puffR(t: Tr, age: f32) -> f32 {
  // jets stay narrow in flight and open once braked
  if (t.b.x > 0.0) { return t.a.y + t.a.z * (1.0 - exp(-max(age - t.b.x, 0.0) * 5.0)) + 0.02 * age; }
  return t.a.y + t.a.z * sqrt(age + 0.005);
}
`;

export const PREP = /* wgsl */ `
@group(2) @binding(4) var<storage, read_write> refW: array<vec4f>;
@compute @workgroup_size(1) fn prep() {
  let p = u.b0.xyz + vec3f(0.0, 0.2, 0.0);
  let l = pwLight(p);
  // light that has crossed a cloud many times is a little less saturated than light off the ground
  var dir = max(mix(vec3f(lum(l.sun)), l.sun, u.ax.w), vec3f(0.0));
  var sky = max(mix(vec3f(lum(l.amb)), l.amb, 0.8), vec3f(0.0));
  // the splash sits beside the host's spray, which is a little less rosy
  if (u.lo.z > -0.06 && u.lo.z < 0.9) { dir *= vec3f(0.93, 1.03, 0.97); sky *= vec3f(0.97, 1.03, 0.95); }
  // held within reach of the level of sunlit ground that the host meters
  if (l.ref_ > 0.0 && lum(dir) > 1e-4) { let tot = clamp(lum(dir) + lum(sky), l.ref_ * 1.2, l.ref_ * 1.9); dir *= max(tot - lum(sky), l.ref_ * 0.3) / lum(dir); }
  refW[0] = vec4f(dir * u.k1.x * u.lo.x, lum(l.sun) + lum(l.amb));
  refW[1] = vec4f(sky * u.k1.y * u.lo.x, lum(l.amb));
  let a0 = pwAir(vec3f(0.0), p); let a1 = pwAir(vec3f(1.0), p) - a0;
  refW[2] = vec4f(l.amb / max(l.amb + l.sun, vec3f(1e-4)), 0.0);
  refW[4] = vec4f(a1, 0.0); refW[5] = vec4f(a0, 0.0);
  // sun reaching the snow around the fox, which throws light up into powder standing in shade
  var v = 0.0;
  for (var i = 0; i < 6; i++) { let a = f32(i) * 1.047; v += pwVis(u.b0.xyz + vec3f(cos(a) * 0.7, 0.25, sin(a) * 0.7)); }
  refW[6] = vec4f(v / 6.0, l.sun); refW[7] = vec4f(l.amb, l.ref_);
}
`;

export const SPLAT = /* wgsl */ `
@group(2) @binding(4) var<storage, read_write> acc: array<atomic<u32>>;
fn idx(x: vec3i) -> i32 { return (x.z * GD.y + x.y) * GD.x + x.x; }
// A smooth body of radius r voxels drawn out along ax by st. Weights (1 - d^2)^2 sum to 32 pi ra rb^2 / 105.
fn body(p: vec3f, r: f32, ax: vec3f, st: f32, m: f32) {
  let ra = min(r * st, 9.0); let rb = max(r / sqrt(sqrt(st)), 1.2);
  let ext = sqrt(vec3f(rb * rb) + ax * ax * (ra * ra - rb * rb));
  let c = (p - u.g0.xyz) / u.g0.w - 0.5;
  let lo = max(vec3i(ceil(c - ext)), vec3i(0)); let hi = min(vec3i(floor(c + ext)), GD - 1);
  let norm = m / (0.9575 * ra * rb * rb);
  let ia = 1.0 / (ra * ra); let ib = 1.0 / (rb * rb);
  for (var z = lo.z; z <= hi.z; z++) { for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
    let q = vec3f(vec3i(x, y, z)) - c; let al = dot(q, ax);
    let w = 1.0 - (al * al * ia + max(dot(q, q) - al * al, 0.0) * ib);
    if (w > 0.0) { atomicAdd(&acc[idx(vec3i(x, y, z))], u32(norm * w * w + 0.5)); }
  } } }
}
@compute @workgroup_size(64) fn splat(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(u.n.x)) { return; }
  let t = trk(live[id.x]);
  let age = u.o.w - t.t0; let life = f32(t.n - 1u) / t.hz;
  let p = atL(t, age * t.hz);
  let vs = u.g0.w;
  let m = puffArea(t, age, life) * 16384.0 / (vs * vs);   // optical depth across one voxel, fixed point
  if (m < 1.0) { return; }
  let r = clamp(puffR(t, age) * 1.5 / vs, 1.5, 5.5);
  // young powder is drawn out along the way it was thrown
  let tr = p - smp(t, 0u); let tl = length(tr);
  let ax = select(vec3f(0.0, 1.0, 0.0), tr / max(tl, 1e-4), tl > 1e-3);
  let st = 1.0 + t.b.w * u.k6.x * saturate(tl / 0.2) * (0.3 + 0.7 * exp(-age * 3.0));
  body(p - ax * r * vs * (st - 1.0) * 0.4, r, ax, st, m);
}
`;

export const LIGHT = /* wgsl */ `
@group(2) @binding(4) var<storage, read_write> accR: array<atomic<u32>>;
@group(2) @binding(5) var outL: texture_storage_3d<rgba16float, write>;
fn dn(x: vec3i) -> f32 {
  if (any(x < vec3i(0)) || any(x >= GD)) { return 0.0; }
  return f32(atomicLoad(&accR[(x.z * GD.y + x.y) * GD.x + x.x])) / 16384.0;
}
fn dl(p: vec3f) -> f32 {
  let q = p - 0.5; let fl = floor(q); let f = q - fl; let b = vec3i(fl);
  let a = mix(mix(dn(b), dn(b + vec3i(1, 0, 0)), f.x), mix(dn(b + vec3i(0, 1, 0)), dn(b + vec3i(1, 1, 0)), f.x), f.y);
  let c = mix(mix(dn(b + vec3i(0, 0, 1)), dn(b + vec3i(1, 0, 1)), f.x), mix(dn(b + vec3i(0, 1, 1)), dn(b + vec3i(1, 1, 1)), f.x), f.y);
  return mix(a, c, f.z);
}
@compute @workgroup_size(4, 4, 4) fn light(@builtin(global_invocation_id) id: vec3u) {
  let x = vec3i(id);
  let p = vec3f(x) + 0.5; let lp = u.g0.xyz + p * u.g0.w;
  if (any(lp < u.lo3.xyz - 0.1) || any(lp > u.hi3.xyz + 0.1)) { textureStore(outL, x, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  let c = dn(x);
  let near = c + dn(x + vec3i(2, 0, 0)) + dn(x - vec3i(2, 0, 0)) + dn(x + vec3i(0, 2, 0)) + dn(x - vec3i(0, 2, 0)) + dn(x + vec3i(0, 0, 2)) + dn(x - vec3i(0, 0, 2));
  if (near <= 0.0) { textureStore(outL, x, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  // in the burst the light is read from a little higher and mostly through nearby powder, so each mass has its own lit and shaded side
  let own = u.k9.w;
  let L = normalize(dirL(frame.sunDir.xyz) + vec3f(0.0, 0.5 * own, 0.0));
  var od = c * 0.5; var d = 0.5; var st = 1.0;
  for (var i = 0; i < 12; i++) { let q = p + L * (d + 0.5 * st);
    let fall = mix(1.0, 0.15 + 0.85 * exp(-d / 7.0), own);
    if (i < 3) { od += dl(q) * st * fall; } else { od += dn(vec3i(floor(q))) * st * fall; } d += st; st *= 1.3; }
  var up = c * 0.5;
  for (var i = 1; i < 7; i++) { up += dn(x + vec3i(0, i * 2 - 1, 0)) * 1.2 + 0.2 * (dn(x + vec3i(i, i, 0)) + dn(x + vec3i(-i, i, 0)) + dn(x + vec3i(0, i, i)) + dn(x + vec3i(0, i, -i))); }
  // density-weighted mean depth toward the sun and toward the sky over the whole cloud
  let pw_ = min(c, 4.0);
  if (pw_ > 0.002) { atomicAdd(&accR[${NG}], u32(pw_ * 1024.0)); atomicAdd(&accR[${NG + 1}], u32(pw_ * min(od, 20.0) * 1024.0)); atomicAdd(&accR[${NG + 2}], u32(pw_ * min(up, 20.0) * 1024.0)); }
  // thin out toward the walls of the grid
  let e = min(p, vec3f(GD) - p);
  let wall = smoothstep(0.5, 5.0, min(min(e.x, e.z), f32(GD.y) - p.y));
  textureStore(outL, x, vec4f(min(c, 20.0) * wall, min(od, 40.0), min(up, 40.0), pwVis(toW(lp) + vec3f(0.0, 0.06, 0.0))));
}
`;

export const NORM = /* wgsl */ `
@group(2) @binding(4) var<storage, read> accN: array<u32>;
@group(2) @binding(5) var<storage, read_write> refN: array<vec4f>;
@compute @workgroup_size(1) fn norm() {
  let m = f32(accN[${NG}]) / 1024.0; let s = f32(accN[${NG + 1}]) / 1024.0; let v = f32(accN[${NG + 2}]) / 1024.0;
  let mean = s / max(m, 1e-3);
  refN[3] = vec4f(clamp(u.k0.w / max(mean, 0.05), 0.5, 6.0), mean, m, clamp(1.0 / max(v / max(m, 1e-3), 0.03), 0.5, 10.0));
}
`;

const GRID = /* wgsl */ `
@group(2) @binding(4) var gT: texture_3d<f32>;
@group(2) @binding(5) var<storage, read> refR: array<vec4f>;
fn guv(p: vec3f) -> vec3f { return (p - u.g0.xyz) / (u.g0.w * vec3f(GD)); }
fn inGrid(p: vec3f) -> bool { let g = guv(p); return u.lo.w > 0.5 && all(g > vec3f(0.0)) && all(g < vec3f(1.0)); }
fn grid(p: vec3f) -> vec4f { if (!inGrid(p)) { return vec4f(0.0, 0.0, 0.0, -1.0); } return textureSampleLevel(gT, linearSmp, guv(p), 0.0); }
fn hg(c: f32, g: f32) -> f32 { let d = max(1.0 + g * g - 2.0 * g * c, 1e-3); return (1.0 - g * g) / (d * sqrt(d)); }
// powder in the fox's own shadow still takes light off the sunlit snow around it
fn open_(vis: f32) -> f32 {
  // puffs kicked up by the paws stand in the fox's shadow and are lit from all the open snow around
  if (u.b2.w > 0.5) { return mix(u.k8.y * mix(0.6, 1.0, refR[6].x), 1.0, vis); }
  return mix(u.k6.z * refR[6].x, 1.0, vis);
}
// Light scattered toward the eye by ice at optical depth tau from the sun and up from the sky.
// Lit powder stands near the brightness of sunlit ground; light bounced many times keeps its shaded side close to that.
fn scatter(tau: f32, up: f32, vis: f32, cs: f32) -> vec3f {
  var s = 0.0; var a = 1.0; var b = 1.0; var tot = 0.0;
  for (var i = 0; i < 3; i++) { s += b * exp(-tau * a); tot += b; a *= 0.4; b *= 0.7; }
  let ph = mix(hg(cs, 0.5) / hg(0.0, 0.5), hg(cs, -0.2) / hg(0.0, -0.2), 0.3);
  // small throws of steps and launch are shaded more gently than the burst
  let soft = u.k8.x;
  let thru = mix(mix(u.k2.y * (1.0 - 0.25 * u.k9.w), 1.0, mix(smoothstep(0.2, 0.9, s / tot), smoothstep(0.15, 0.95, s / tot), u.k9.w)), mix(max(u.k2.y, 0.55), 1.06, saturate(s / tot)), soft) * mix(1.0, clamp(ph, 0.8, 1.8), 0.25 * u.k2.x);
  // powder low in the cloud, under more powder, sits in its own soft shade
  let low = mix(1.0, mix(1.08, 0.72 - 0.12 * u.k9.w, smoothstep(0.2, 2.4, up)), u.k6.y * (1.0 - 0.7 * soft));
  let sun = refR[0].rgb * thru * low * open_(vis);
  var sky = refR[1].rgb * mix(1.0, 1.15, exp(-up * 0.6)) * mix(1.0, mix(1.3, 0.9, smoothstep(0.2, 2.5, up)), u.k9.w);
  if (u.b2.w > 0.5) { sky *= 1.0 + 0.4 * u.k8.y * (1.0 - vis); }
  return sun + sky;
}
${LOBES_WGSL}
fn bsSplashL(wp: vec3f) -> vec2f { return bsLobe(wp, u.o.xyz, u.lo.z, u.ax.xy); }
fn bsSplash(wp: vec3f) -> f32 { return smoothstep(0.1, 0.9, bsSplashL(wp).y); }
fn bsKeep(wp: vec3f) -> f32 { if (u.hi3.w <= 0.0) { return 1.0; } return mix(1.0, 0.15 + 0.85 * bsSplashL(wp).x, u.hi3.w); }
fn bsTint(sd: f32) -> vec3f { return mix(vec3f(1.0), mix(vec3f(0.68, 0.74, 0.88), vec3f(1.12), sd), saturate(u.k10.w)); }
fn fog(c: vec3f) -> vec3f { return c * refR[4].rgb + refR[5].rgb; }
fn matte() -> bool { return u.e2.w > 0.5; }
// How much of the fox's outline, seen from the eye, lies behind this point.
fn before(wp: vec3f, c: vec3f, r: f32) -> f32 {
  let tc = c - frame.camPos.xyz; let dc = length(tc); let ax = tc / dc;
  let tp = wp - frame.camPos.xyz; let al = dot(tp, ax);
  let off = length(tp - ax * al) * dc / max(al, 0.1);
  let front = 1.0 - smoothstep(-0.05, 0.2, al - dc);
  return front * (1.0 - smoothstep(r * 0.4, r * 1.9, off));
}
fn beforeFox(wp: vec3f) -> f32 {
  let r = u.b0.w;
  var m = max(before(wp, u.b0.xyz, r), before(wp, u.b1.xyz, r * 0.9));
  m = max(m, before(wp, mix(u.b0.xyz, u.b1.xyz, 0.5), r));
  m = max(m, before(wp, u.b2.xyz, r * 0.8));
  return max(m, before(wp, mix(u.b0.xyz, u.b2.xyz, 0.5), r));
}
// How much of the fox's silhouette, taken from its skeleton, this point stands in front of.
fn overFox(wp: vec3f) -> f32 {
  let q = wp - frame.camPos.xyz; let ql = length(q); let rd = q / ql;
  var m = 0.0;
  for (var i = 0; i < ${NSIL}; i++) {
    let s0 = u.sil[i * 2]; let s1 = u.sil[i * 2 + 1];
    let A = s0.xyz - frame.camPos.xyz; let ab = s1.xyz - s0.xyz;
    let bb = dot(rd, ab); let c = dot(ab, ab); let dd = dot(rd, A); let e = dot(ab, A);
    let s = saturate((bb * dd - e) / max(c - bb * bb, 1e-6)); let C = A + ab * s; let tc = dot(C, rd);
    let r = mix(s0.w, s1.w, s);
    m = max(m, (1.0 - smoothstep(r * 0.85, r * 1.35, length(C - rd * tc))) * (1.0 - smoothstep(tc + 0.02, tc + 0.14, ql)));
  }
  return m * u.k10.x;
}
`;

export const EVAL =
  GRID +
  /* wgsl */ `
@group(2) @binding(6) var<storage, read_write> cw: array<vec4f>;
@compute @workgroup_size(64) fn eval(@builtin(global_invocation_id) id: vec3u) {
  let ix = id.x + u32(u.n.x);
  if (ix >= u32(u.n.w)) { return; }
  let o = ix * ${CS}u;
  let ti = live[ix]; let t = trk(ti);
  if (!keep(t)) { cw[o] = vec4f(0.0, 0.0, 0.0, -1.0); return; }
  let age = u.o.w - t.t0; let life = f32(t.n - 1u) / t.hz; let s = age * t.hz; let lf = saturate(age / life);
  let p = at(t, s); let v = velAt(t, s);
  let wp = toW(p); let vw = dirW(v);
  let cs = dot(normalize(wp - frame.camPos.xyz), frame.sunDir.xyz);
  var g = grid(p);
  var vis = g.w;
  if (vis < 0.0 || g.y <= 0.0 || any(p < u.lo3.xyz) || any(p > u.hi3.xyz)) { vis = pwVis(wp + vec3f(0.0, 0.06, 0.0)); }
  cw[o + 1u] = vec4f(vw, age);
  var cov = 1.0;
  if (u.k10.x > 0.0 && t.ev == 1u) { cov *= 1.0 - overFox(wp); } else if (u.k3.w > 0.0) { cov *= 1.0 - u.k3.w * beforeFox(wp); } else if (t.ev > 3u) { cov *= 1.0 - beforeFox(wp); }
  if (t.ev == 1u) { cov *= bsKeep(wp); }
  // powder between this point and the eye veils it
  var veil = 1.0;
  if (g.y > 0.0 && u.k0.w > 0.0) {
    let ve = dirL(normalize(frame.camPos.xyz - wp)); var tv = 0.0;
    for (var i = 0; i < 6; i++) { tv += max(grid(p + ve * (0.04 + 0.08 * f32(i))).x, 0.0) * 0.08 / u.g0.w; }
    veil = exp(-tv * 0.7);
  }
  let ls = select(1.0, refR[3].x, u.k0.w > 0.0);
  let tr = exp(-g.y * ls * 0.5);
  let sv = open_(vis);
  if (t.cls == 0u) {
    let hi = fog(refR[1].rgb + refR[0].rgb * sv * mix(0.65, 1.0, tr) * u.k3.z);
    cw[o] = vec4f(wp, t.a.x);
    cw[o + 2u] = vec4f(hi, life);
    cw[o + 3u] = vec4f(fog(refR[1].rgb + refR[0].rgb * sv * mix(0.5, 0.8, tr)), tr * vis);
    cw[o + 4u] = vec4f(t.a.y, t.a.z, cov * t.a.w * mix(0.6, 1.0, veil), f32(t.kind));
    cw[o + 5u] = vec4f(f32(ti), f32(t.seed & 0xffffu), 0.0, 0.0);
  } else {
    let R = t.a.x * mix(1.0, t.a.y, lf) * u.k0.z;
    let born = (u32(t.a.w) & 2u) != 0u;
    let k = select(smoothstep(0.0, 0.025, age), 1.0, born);
    // comes apart over the last part of its flight
    let er = smoothstep(life - min(0.18, life * 0.7), life, age);
    cw[o] = vec4f(wp, R);
    cw[o + 2u] = vec4f(fog(refR[1].rgb + refR[0].rgb * sv * mix(0.75, 1.0, tr) * mix(1.0, u.k3.z, 0.85)), t.a.z);
    cw[o + 3u] = vec4f(fog(refR[1].rgb * 1.35 + refR[0].rgb * sv * mix(0.28, 0.4, tr)), 0.0);
    cw[o + 4u] = vec4f(t.b.x, t.b.y, t.b.z, 0.0);
    cw[o + 5u] = vec4f(0.0, 0.0, 0.0, f32(t.seed & 0xffffu));
    cw[o + 6u] = vec4f(er, tr, 0.0, k * cov * mix(0.85, 1.0, veil) * (1.0 - smoothstep(0.6, 1.0, er)));
  }
  if (u.k10.w > 0.0 && t.ev == 1u) {
    let tn = bsTint(bsSplash(wp));
    cw[o + 2u] = vec4f(cw[o + 2u].rgb * tn, cw[o + 2u].w); cw[o + 3u] = vec4f(cw[o + 3u].rgb * tn, cw[o + 3u].w);
  }
}
`;

const QUAD = /* wgsl */ `
struct VO { @builtin(position) pos: vec4f };
// a quad over the screen bounds of the occupied box
@vertex fn vsv(@builtin(vertex_index) vi: u32) -> VO {
  var o: VO; var lo = vec2f(1.0); var hi = vec2f(-1.0); var full = false;
  for (var i = 0u; i < 8u; i++) {
    let s = vec3f(f32(i & 1u), f32((i >> 1u) & 1u), f32((i >> 2u) & 1u));
    let c = frame.viewProj * vec4f(toW(mix(u.lo3.xyz, u.hi3.xyz, s)), 1.0);
    if (c.w < 0.05) { full = true; }
    let q = c.xy / max(c.w, 0.05); lo = min(lo, q); hi = max(hi, q);
  }
  lo -= 0.01; hi += 0.01;
  if (full || u.e2.w > 0.5) { lo = vec2f(-1.0); hi = vec2f(1.0); }
  lo = clamp(lo, vec2f(-1.0), vec2f(1.0)); hi = clamp(hi, vec2f(-1.0), vec2f(1.0));
  o.pos = vec4f(mix(lo, hi, vec2f(f32(vi & 1u), f32(vi >> 1u))), 0.5, 1.0);
  return o;
}
fn sceneZ(uv: vec2f, dz: f32) -> f32 { if (dz <= 0.0) { return 2000.0; } return min(length(worldFromDepth(uv, dz) - frame.camPos.xyz), 2000.0); }
`;

export const VOL =
  GRID +
  QUAD +
  /* wgsl */ `
@group(2) @binding(6) var depthT: texture_depth_2d;
@group(2) @binding(7) var nz3: texture_3d<f32>;
struct MO { @location(0) c: vec4f, @location(1) z: vec4f };
fn detail(q: vec3f) -> vec2f { return textureSampleLevel(nz3, repeatSmp, q * vec3f(1.8, 2.0, 1.8) * mix(1.0, 0.7, u.k9.w), 0.0).rg; }
// Detail is drawn out along the rays from the source while the throw is young, and turns over outward about a ring.
fn flowed(q: vec3f, turn: f32, st: f32) -> vec3f {
  var o = q;
  let l = length(q);
  if (st > 0.0 && l > 1e-3) { o = q / l * mix(l, 0.3 + (l - 0.3) * 0.45, st); }
  let r = length(o.xz); if (r < 1e-3 || turn <= 0.0) { return o; }
  let d = vec2f(r - 0.34, o.y - 0.18);
  let an = turn * exp(-dot(d, d) / 0.06);
  let c = cos(an); let s = sin(an);
  let e = vec2f(d.x * c - d.y * s, d.x * s + d.y * c) + vec2f(0.34, 0.18);
  return vec3f(o.x / r * e.x, e.y, o.z / r * e.x);
}
@fragment fn fsv(i: VO) -> MO {
  var o: MO; o.c = vec4f(0.0); o.z = vec4f(0.0);
  if (u.lo.w < 0.5 || u.k0.w <= 0.0) { return o; }
  let uv = i.pos.xy / u.k7.xy;
  let ro = frame.camPos.xyz;
  let rd = normalize(worldFromDepth(uv, 0.5) - ro);
  let fp = clamp(vec2i(uv * frame.resolution.xy), vec2i(0), vec2i(frame.resolution.xy) - 1);
  let tmax = sceneZ(uv, textureLoad(depthT, fp, 0));
  o.z = vec4f(tmax, 0.0, 0.0, 1.0);
  let ol = toL(ro); let dl_ = dirL(rd);
  let inv = 1.0 / select(dl_, vec3f(1e-5), abs(dl_) < vec3f(1e-5));
  let ta = (u.lo3.xyz - ol) * inv; let tb = (u.hi3.xyz - ol) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  let t0 = max(max(max(tn.x, tn.y), tn.z), 0.0); let t1 = min(min(min(tf.x, tf.y), tf.z), tmax);
  if (t1 <= t0) { return o; }
  let vs = u.g0.w;
  let n = i32(clamp(ceil((t1 - t0) / (vs * 0.9)), 8.0, 40.0));
  let dt = (t1 - t0) / f32(n);
  let jit = ignT(i.pos.xy);
  let cs = dot(rd, frame.sunDir.xyz);
  // relief is read along the sun raised a little, so the crowns of billows catch light under a grazing sun
  let Ll = normalize(dirL(frame.sunDir.xyz) + vec3f(0.0, 0.45, 0.0));
  let age = u.k4.w;
  let burst = u.lo.z > -0.06 && u.b2.w < 0.5;
  let turn = select(0.0, 1.3 * (1.0 - exp(-age * 2.2)), burst);
  let st = select(0.0, 0.75 * exp(-age * 6.0) * min(u.k6.x, 1.2), burst);
  // the first instants of the burst are torn into streaks
  let young = select(0.0, 1.0 - smoothstep(0.08, 0.24, age), burst);
  let wa = (0.07 + 0.05 * min(age, 1.5) + select(0.0, 0.015, burst)) * (1.0 - 0.6 * young);
  // as the burst thins, what is left between its wisps is eaten away
  let late = select(0.0, smoothstep(0.5, 1.0, age), burst);
  let erode = u.k2.w * (0.9 + 0.3 * min(age, 1.2));
  let ls = refR[3].x; let us = refR[3].w;
  // how much of the fox lies behind this ray, and how far off the fox is
  var clr = 0.0; let tb_ = dot(u.b0.xyz - ro, rd);
  if (u.k10.x > 0.0) { clr = overFox(ro + rd * (tb_ - 0.05)); }
  else if (u.k3.w > 0.0) { clr = u.k3.w * (0.85 - 0.4 * young) * beforeFox(ro + rd * (tb_ - 0.05)); }
  else if (u.b2.w > 0.5) { clr = 0.7 * beforeFox(ro + rd * (tb_ - 0.05)); }
  var T = 1.0; var acc = vec3f(0.0); var tau = 0.0; var zw = 0.0;
  for (var s = 0; s < 40; s++) {
    if (s >= n || tau > 8.0) { break; }
    let tt = t0 + (f32(s) + jit) * dt;
    let p = ol + dl_ * tt;
    let g0 = textureSampleLevel(gT, linearSmp, guv(p), 0.0);
    if (g0.y <= 0.0 && g0.x <= 0.0) { continue; }
    // detail rides with the flow: it spreads out from the source and drifts with the wind
    let q = (p - u.k5.xyz - u.k4.xyz) / u.k5.w;
    let w = textureSampleLevel(nz3, repeatSmp, q * 1.2 + vec3f(0.0, -age * 0.05, 0.0), 0.0);
    let warp = (vec3f(w.b, w.a, w.r) - 0.5) * wa;
    let pw = p + warp * vec3f(1.0, 0.7, 1.0);
    let g = textureSampleLevel(gT, linearSmp, guv(pw), 0.0);
    if (g.x < 0.001) { continue; }
    var sig = g.x / vs;   // extinction per metre
    // tightly packed powder in the burst eases off, so the body of a mass keeps its gradation
    if (burst) { sig = sig / (1.0 + sig / mix(80.0, 30.0, young)); }
    let qr = flowed(q, turn, st) + warp;
    let f = detail(qr);
    let e = 1.0 - exp(-sig / 6.0);
    // broad soft forms inside, finer breakup toward the fringe; the ramp is long, so no edge is cut
    let fr = 1.0 - smoothstep(0.15, 0.7, e);
    let nzv = (w.r - 0.5) * 1.1 + (f.x - 0.5) * 1.3 + (f.y - 0.5) * mix(0.35, 0.9, fr);
    let m = max(1.0 + nzv * erode * mix(0.8, 1.5, fr) - (0.22 + 0.5 * late) * fr * erode + 0.35 * late * nzv, 0.0);
    var d = sig * m * m * 1.05;
    if (burst && u.k9.w > 0.0) {
      // firmer billows: the thin fringe is drawn in and the body of each billow filled out
      let cut = (0.6 - (w.r * 0.4 + f.x * 0.4 + f.y * 0.2)) * 2.2 * erode + 0.02 + 0.12 * late;
      let bd = saturate((e - cut) / 0.52);
      d = mix(d, sig * (0.1 + 1.7 * bd * bd * (3.0 - 2.0 * bd)) * (0.8 + 0.4 * f.y), u.k9.w * (1.0 - 0.8 * young));
    }
    if (young > 0.0) {
      let tear = saturate(0.65 + ((f.x - 0.5) * 2.6 + (w.r - 0.5) * 0.8 + (f.y - 0.5) * 2.0) * u.k2.w);
      d *= mix(1.0, 0.2 + 1.6 * tear * tear, young);
    }
    if (u.k8.x > 0.0) {
      // steps and launch keep a gentler unevenness
      let cut = (0.62 - (w.r * 0.35 + f.x * 0.4 + f.y * 0.25)) * 2.2 * erode * 1.4;
      let bd = saturate((e - cut) / 0.7);
      d = mix(d, sig * (0.18 + 1.5 * bd * bd * (3.0 - 2.0 * bd)) * (0.7 + 0.6 * f.y), u.k8.x);
    }
    // the clearing before the fox and the meeting with the ground both fade over a long, uneven ramp
    d *= (1.0 - saturate(clr * (0.8 + 0.8 * (w.g - 0.5) + 0.2)) * (1.0 - smoothstep(-0.15, 0.3, tt - tb_ + (w.b - 0.5) * 0.3))) * smoothstep(0.0, select(0.08, 0.12, burst), tmax - tt);
    if (burst && u.hi3.w > 0.0) { d *= bsKeep(toW(p)); }
    if (d <= 0.002) { continue; }
    // matter on the sunward face of each form is lit, matter just behind it shaded
    let fl = detail(qr + Ll * 0.05);
    let rs = 0.07 + 0.04 * u.k9.w;
    let gL = textureSampleLevel(gT, linearSmp, guv(pw + Ll * rs), 0.0).x;
    let gB = textureSampleLevel(gT, linearSmp, guv(pw - Ll * rs), 0.0).x;
    let rel = ((gL - gB) / (gL + gB + 0.03) * (1.6 + 0.4 * u.k9.w) + clamp(((fl.x + fl.y * 0.5) - (f.x + f.y * 0.5)) * 3.0, -0.8, 1.0) * (1.0 - 0.3 * u.k9.w)) * u.k6.w * (1.0 - 0.5 * u.k8.x) * (1.0 + 0.2 * u.k9.w) * saturate(sig / 3.0);
    var c = scatter(max(g.y * ls + rel, 0.0), g.z * us, saturate(g.w), cs);
    if (burst && u.k10.w > 0.0) { c *= bsTint(bsSplash(toW(p))); }
    let a = 1.0 - exp(-d * dt);
    acc += T * a * c; zw += T * a * tt; T *= 1.0 - a; tau += d * dt;
  }
  if (tau <= 1e-4) { return o; }
  // the background always shows through: optical depth eases toward a ceiling
  let cap = max(u.k3.y, 0.05) * mix(1.0, 0.7, young);
  let al = 1.0 - exp(-cap * (1.0 - exp(-tau / cap)));
  let wsum = max(1.0 - T, 1e-5);
  var col = acc / wsum;
  // thin and lingering powder stays whitish: less of the sun's warmth, and never dim
  let haze = saturate(late * 0.6 + 0.15 * (1.0 - smoothstep(0.1, 0.6, tau)) * select(1.0, 0.0, u.b2.w > 0.5)) * u.k9.z;
  let lc = lum(col);
  let full = lum(refR[0].rgb + refR[1].rgb);
  let white = mix(vec3f(lc), col, 0.6) * max(1.0, mix(1.0, 0.85 * full / max(lc, 1e-3), 0.6));
  col = mix(col, white, saturate(haze));
  // highlights roll off below the point where the tone curve flattens them
  let lc2 = lum(col); let knee = 1.1 * full;
  if (burst && lc2 > knee) { let x = (lc2 - knee) / (0.3 * full); col *= (knee + 0.3 * full * x / (1.0 + x)) / lc2; }
  o.c = vec4f(fog(col) * al, al);
  o.z.y = zw / wsum;
  return o;
}
`;

export const COMP =
  QUAD +
  /* wgsl */ `
@group(2) @binding(4) var cT: texture_2d<f32>;
@group(2) @binding(5) var zT: texture_2d<f32>;
@group(2) @binding(6) var depthT: texture_depth_2d;
struct TO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fsm(i: VO) -> TO {
  var o: TO; o.v = vec2f(0.0);
  let uv = i.pos.xy * frame.resolution.zw;
  let dim = vec2i(u.k7.xy);
  let zs = sceneZ(uv, textureLoad(depthT, vec2i(i.pos.xy), 0));
  let sp = uv * u.k7.xy - 0.5; let b = floor(sp); let f = sp - b;
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let oc = vec2f(f32(k & 1), f32(k >> 1));
    let c = clamp(vec2i(b + oc), vec2i(0), dim - 1);
    let z = textureLoad(zT, c, 0);
    let bw = mix(1.0 - f.x, f.x, oc.x) * mix(1.0 - f.y, f.y, oc.y) + 1e-3;
    let w = bw * (0.01 + exp(-abs(z.x - zs) / (0.03 * zs + 0.05)));
    acc += textureLoad(cT, c, 0) * w; ws += w;
  }
  let c = acc / max(ws, 1e-6);
  o.c = c;
  if (u.e2.w > 0.5) { let bg = select(0.0, 1.0, u.e2.w > 1.5 && u.e2.w < 2.5); o.c = vec4f(select(vec3f(bg * (1.0 - c.a)), c.rgb, u.e2.w > 2.5), 1.0); }
  return o;
}
`;

const CARR = /* wgsl */ `
@group(2) @binding(6) var<storage, read> cr: array<vec4f>;
@group(2) @binding(7) var nT: texture_2d<f32>;
fn corner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }
struct TO { @location(0) c: vec4f, @location(1) v: vec2f };
fn vel2(wp: vec3f, v: vec3f, age: f32) -> vec2f { return velocityOf(frame.viewProjNJ * vec4f(wp, 1.0), frame.prevViewProjNJ * vec4f(wp - v * min(frame.misc.y, age) * 0.4, 1.0)); }
`;

export const KC = 6;
export const CLUMP =
  GRID +
  CARR +
  /* wgsl */ `
struct CO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c0: vec4f, @location(2) @interpolate(flat) c1: vec4f,
  @location(3) @interpolate(flat) k: vec4f, @location(4) @interpolate(flat) m: vec4f, @location(5) @interpolate(flat) vel: vec2f };
@vertex fn vsc(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CO {
  var o: CO; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let b = (u32(u.n.x + u.n.y) + ii / ${KC}u) * ${CS}u; let j = ii % ${KC}u;
  let P = cr[b]; if (P.w <= 1e-4) { return o; }
  let Vv = cr[b + 1u]; let D = cr[b + 2u]; let A = cr[b + 3u]; let X = cr[b + 4u]; let M = cr[b + 5u]; let E = cr[b + 6u];
  let sd = u32(M.w) * 31u + j * 17u; let h = r3(sd);
  let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  let an = D.w * Vv.w + X.z * 6.28 + f32(j) * 2.4 + h.x * 1.5;
  let er = E.x;
  let fj = f32(j) / ${KC - 1}.0;
  // the smaller crumbs trail behind and drift off first
  let sp = select(P.w * (0.4 + 0.5 * fj + 0.4 * h.y + (1.0 + 1.2 * fj) * er), 0.0, j == 0u);
  let wp = P.xyz + (R_ * cos(an) * X.x + U_ * sin(an)) * sp - Vv.xyz * (0.004 * f32(j) + 0.012 * er * fj);
  let c = frame.viewProj * vec4f(wp, 1.0); if (c.w < 0.2) { return o; }
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let r = max(P.w * select(mix(0.95, 0.45, fj) * (0.6 + 0.7 * h.z), 1.35, j == 0u) * 1.25 * (1.0 + 0.25 * er), 1.3 / ppm);
  let sv = vec2f(dot(Vv.xyz, R_), dot(Vv.xyz, U_)) * u.ax.z * 0.7;
  let sl = min(length(sv), r * 0.7);
  let ax = select(vec2f(1.0, 0.0), sv / max(length(sv), 1e-6), length(sv) > 1e-5);
  let q = corner(vi);
  let e = ax * q.x * (r + sl) + vec2f(-ax.y, ax.x) * q.y * r;
  o.pos = frame.viewProj * vec4f(wp + R_ * e.x + U_ * e.y, 1.0);
  o.uv = vec2f(q.x, q.y);
  let K = normalize(frame.sunDir.xyz + vec3f(0.0, 0.6, 0.0));
  let ld = vec2f(dot(K, R_), dot(K, U_));
  let lq = vec2f(dot(ld, ax), dot(ld, vec2f(-ax.y, ax.x)));
  // lumps on the sunward side of the handful are brighter
  let own = dot(vec2f(cos(an), sin(an)), ld) * select(0.4, 0.0, j == 0u);
  o.c0 = vec4f(D.rgb, E.w); o.c1 = vec4f(A.rgb, own);
  o.k = vec4f(lq, er, an * 0.7);
  o.m = vec4f(h.x * 5.0, h.y * 5.0, 1.0 + 0.6 * h.z, 0.0);
  o.vel = vel2(wp, Vv.xyz, Vv.w);
  return o;
}
fn cq(i: CO, uv: vec2f) -> vec2f {
  let cs = vec2f(cos(i.k.w), sin(i.k.w));
  return vec2f(cs.x * uv.x - cs.y * uv.y, (cs.y * uv.x + cs.x * uv.y) * i.m.z);
}
fn cdist(i: CO) -> vec3f {
  let q = cq(i, i.uv);
  let n = textureSampleLevel(nT, repeatSmp, q * 0.16 + i.m.xy, 0.0);
  let f = textureSampleLevel(nT, repeatSmp, q * 0.2 + i.m.yx, 0.0);
  let er = i.k.z;
  return vec3f(length(q) / 0.64 + (n.a - 0.5) * 1.0 + (n.g - 0.5) * (0.6 + 1.3 * er) + (f.r - 0.5) * (0.45 + 0.7 * er), n.g, f.r);
}
@fragment fn fsc(i: CO) -> TO {
  var o: TO; o.v = vec2f(0.0);
  let dd = cdist(i); let er = i.k.z;
  var a = (1.0 - smoothstep(0.5, 1.1, dd.x)) * (1.0 - smoothstep(0.75, 1.0, length(i.uv)));
  // the rim is porous
  a *= mix(1.0, saturate(0.45 + dd.z * 1.1), smoothstep(0.4, 1.0, dd.x) * 0.7);
  a *= (1.0 - er * 0.6) * i.c0.w;
  if (a < 0.004) { discard; }
  // each crumb is lit on its sunward face
  let ld = i.k.xy / max(length(i.k.xy), 0.2);
  let f2 = textureSampleLevel(nT, repeatSmp, cq(i, i.uv + ld * 0.14) * 0.2 + i.m.yx, 0.0);
  let bump = clamp((dd.z - f2.r) * 2.2 + (dd.y - f2.g) * 0.8, -0.5, 0.5);
  let side = saturate(0.62 + i.c1.w + 1.1 * dot(i.uv, i.k.xy) + bump);
  o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, side) * a, a);
  return o;
}
@fragment fn fszc(i: CO) -> @location(0) vec2f { if (i.c0.w < 0.5 || i.k.z > 0.5 || cdist(i).x > 0.7) { discard; } return i.vel; }
`;

export const GRAIN =
  GRID +
  CARR +
  /* wgsl */ `
struct GO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) k: vec4f, @location(3) @interpolate(flat) vel: vec2f };
@vertex fn vsg(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  var o: GO; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let b = (u32(u.n.x) + ii / ${KG}u) * ${CS}u; let j = ii % ${KG}u;
  let P = cr[b]; if (P.w <= 0.0) { return o; }
  let Vv = cr[b + 1u]; let C0 = cr[b + 2u]; let C1 = cr[b + 3u]; let X = cr[b + 4u]; let Y = cr[b + 5u];
  if (X.z <= 0.002) { return o; }
  let t = trk(u32(Y.x));
  let sd = u32(Y.y) * 131u + j * 7u + u32(Y.x) * 3u; let h = r3(sd); let h2 = r3(sd + 77777u);
  let mote = X.w > 0.5 && X.w < 1.5;
  let age = Vv.w - h.x * h.x * X.x;
  if (age < 0.0) { return o; }
  let end = C0.w * (0.6 + 0.4 * h2.x);
  if (age > end) { return o; }
  let grow = select(0.3 + sqrt(age) * 1.8, 0.6 + sqrt(age) * 0.8, mote);
  let wp = toW(atL(t, age * t.hz)) + dirW(g3(sd + 5u)) * X.y * grow;
  let c = frame.viewProj * vec4f(wp, 1.0);
  if (c.w < 0.2) { return o; }
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let big = h.y * h.y * h.y;
  let rad = P.w * u.k1.z * (0.55 + 1.6 * big);
  let rt = rad * ppm; let rp = clamp(rt, u.lo.y, frame.resolution.y * 0.009);
  let cb = frame.viewProj * vec4f(wp - Vv.xyz * min(u.ax.z * u.k3.x, age), 1.0);
  let mv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5;
  let ml0 = length(mv); let ax = select(vec2f(1.0, 0.0), mv / max(ml0, 1e-5), ml0 > 1e-3);
  let ml = min(min(ml0, frame.resolution.y * 0.01), rp * 3.0);
  let hl = rp + ml * 0.5;
  let q = corner(vi);
  let e = ax * (q.x * hl - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp;
  o.pos = c + vec4f(e * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
  o.uv = vec2f(q.x * hl / rp, q.y);
  let cov = min(1.0, (0.35 + rt * rt / (rp * rp)) * u.k1.w * u.k0.x * X.z * evDens(t.ev));
  var tw = 0.0;
  if (h2.y < 0.12) { tw = pow(saturate(sin(age * (8.0 + 14.0 * h2.z) + h.z * 40.0)), 4.0) * u.k2.z * C1.w; }
  let fade = smoothstep(0.0, select(0.03, 0.25, mote), age) * (1.0 - smoothstep(end - min(select(0.15, 0.4, mote), end * 0.5), end, age));
  let a = saturate(cov) * (0.6 + 0.4 * h2.z) * pow(rp / hl, 0.6) * fade;
  o.c = vec4f(mix(C1.rgb, C0.rgb, 0.45 + 0.55 * h.z) * (1.0 + tw), a);
  o.k = vec4f(hl / rp - 1.0, h.z * 9.0 + age * 5.0 * (h.x - 0.5), smoothstep(2.0, 4.0, rp * 720.0 / frame.resolution.y), 0.0);
  o.vel = vel2(wp, Vv.xyz, age);
  return o;
}
fn gcover(i: GO) -> f32 {
  let d = vec2f(max(abs(i.uv.x) - i.k.x, 0.0), i.uv.y);
  var l = length(d);
  // larger flakes have an uneven outline
  if (i.k.z > 0.01) { let th = atan2(i.uv.y, i.uv.x + 1e-4) + i.k.y; l /= 1.0 - i.k.z * (0.18 + 0.12 * sin(th * 2.0) + 0.08 * sin(th * 3.0 + i.k.y * 3.0)); }
  return (1.0 - smoothstep(0.3, 1.0, l)) * i.c.a;
}
@fragment fn fsg(i: GO) -> TO {
  var o: TO; o.v = vec2f(0.0);
  let a = gcover(i);
  if (a < 0.004) { discard; }
  o.c = vec4f(i.c.rgb * a, a); return o;
}
@fragment fn fsz(i: GO) -> @location(0) vec2f { if (gcover(i) < 0.45) { discard; } return i.vel; }
`;

export const KF = 16,
  KS = 64;
export const FLECK =
  GRID +
  CARR +
  /* wgsl */ `
struct FO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) k: vec3f };
@vertex fn vsf(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FO {
  var o: FO; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let nr = u32(u.n.x) * ${KF}u;
  let free = ii >= nr;
  var ti: u32; var j: u32;
  if (free) { ti = live[u32(u.n.w) + (ii - nr) / ${KS}u]; j = (ii - nr) % ${KS}u; } else { ti = live[ii / ${KF}u]; j = ii % ${KF}u; }
  let t = trk(ti);
  let gainE = evKeep(t.ev) * evDens(t.ev);
  // the live knob moves the number of grains of the splash more steeply than its value
  let share = select(t.b.y, t.b.x, free) * u.k7.z * select(gainE, gainE * gainE, t.ev == 1u);
  if (share <= 0.0) { return o; }
  let sd = t.seed * 31u + j * 977u; let h = r3(sd); let h2 = r3(sd + 4243u); let h3 = r3(sd + 9173u);
  if (h2.x >= share) { return o; }
  let life = f32(t.n - 1u) / t.hz;
  let sz = h.y * h.y * h.y;
  var p: vec3f; var vl: vec3f; var age: f32; var fade: f32;
  if (free) {
    // grains of one handful leave in three knots of shared speed and heading, with gaps between them
    let kn = t.seed * 53u + (j % 3u) * 211u; let kh = r3(kn);
    let packed = t.kind == 4u;
    let lag = select(t.b.z, 0.0, packed);
    age = u.o.w - t.t0 - h.x * lag;
    let end = (life - lag) * (0.7 + 0.3 * h2.y);
    if (age <= 0.0 || age >= end) { return o; }
    let uk = mix(h3.x, kh.x, 0.4);
    let stray = select(1.0, 1.8, h3.y > 0.93 && t.ev < 4u && t.ev != 1u);
    let dv = (g3(kn + 17u) * t.b.y + g3(sd + 5u) * t.b.y * (0.9 + kh.z) * stray) * vec3f(1.0, select(0.5, 0.3, t.ev == 1u), 1.0);
    let hs = select(sqrt(u.e2.z), 1.0, t.ev > 3u);
    var v0 = t.a.xyz * vec3f(1.0, hs, 1.0);
    // small grains are braked sooner
    var k = t.a.w * mix(1.3, 0.9, h.y) * (0.9 + 0.2 * kh.y);
    var p0 = smp(t, 0u) + g3(sd + 11u) * select(0.012, 0.007, packed);
    var tf = age;
    if (packed) {
      // a packed handful flies as one until it crumbles, grain by grain
      let tb = min(t.b.z * (0.6 + 0.8 * kh.x) + 0.04 * h.x, age);
      let k0 = t.a.w; let tv0 = vec3f(0.0, -9.81 / k0, 0.0); let e0 = exp(-k0 * tb);
      p0 += tv0 * tb + (v0 - tv0) * (1.0 - e0) / k0;
      v0 = (tv0 + (v0 - tv0) * e0) * (1.0 - t.b.w * uk) + dv;
      tf = age - tb; k *= 1.2;
    } else { v0 = v0 * (1.0 - t.b.w * uk) + dv; }
    let tv = vec3f(0.0, -9.81 / k, 0.0);
    let ex = exp(-k * tf);
    p = p0 + tv * tf + (v0 - tv) * (1.0 - ex) / k;
    vl = tv + (v0 - tv) * ex;
    let gy = smp(t, 2u).y;
    fade = smoothstep(0.0, 0.02, age) * (1.0 - smoothstep(end * 0.65, end, age)) * smoothstep(gy, gy + 0.03, p.y);
  } else {
    age = u.o.w - t.t0 - h.x * 0.05;
    let end = min(life, t.b.z * (0.45 + 0.75 * h2.y));
    if (age <= 0.0 || age >= end) { return o; }
    let s = age * t.hz;
    // flecks gather in two loose bunches per carrier and settle a little faster than the powder
    let R = puffR(t, age) * 1.5 + 0.02;
    let bunch = g3(t.seed * 7u + (j & 1u) * 101u);
    var off = (bunch * 0.6 + g3(sd + 5u) * 0.8) * R * (0.8 + 0.6 * h.y);
    off.y -= (0.1 + 0.25 * h.z) * age * age * 2.0;
    p = atL(t, s) + off;
    vl = velAt(t, s) + off * 1.5 * exp(-age * 4.0);
    fade = smoothstep(0.0, 0.03, age) * (1.0 - smoothstep(end * 0.55, end, age));
  }
  let wp = toW(p);
  if (t.ev == 1u) { fade *= bsKeep(wp); }
  if (fade <= 0.01) { return o; }
  let c = frame.viewProj * vec4f(wp, 1.0);
  if (c.w < 0.2) { return o; }
  var cov = 1.0;
  if (u.k10.x > 0.0 && t.ev == 1u) { cov = 1.0 - overFox(wp); } else if (u.k3.w > 0.0) { cov = 1.0 - u.k3.w * u.k9.y * beforeFox(wp); } else if (t.ev > 3u) { cov = 1.0 - 0.9 * beforeFox(wp); }
  if (cov < 0.02) { return o; }
  let g = grid(p);
  var vis = g.w;
  if (g.y <= 0.0) { vis = pwVis(wp + vec3f(0.0, 0.06, 0.0)); }
  let tr = exp(-g.y * refR[3].x * 0.5);
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let px = max(frame.resolution.y / 720.0, 0.6);
  // three sizes of grain, the coarse ones on the strands with least drag
  let cls = select(select(1.0, 1.5, h.y > 0.7), 2.3, h.y > 0.92) * select(1.0, clamp(3.4 / t.a.w, 0.8, 1.4), free) * select(1.0, 1.1, t.ev > 3u);
  let gs = select(1.0, u.k10.z, t.ev == 1u);
  let gk = sqrt(clamp(gainE, 0.5, 2.0));
  // grains kicked up by steps are 1-4 mm across
  let step_ = t.ev > 3u;
  let rad = select((0.0021 + 0.001 * sz) * cls * gs, 0.0005 + 0.0015 * h.y * h.y, step_);
  let rt = rad * u.k8.z * ppm * sqrt(clamp(gainE, 0.3, 2.5));
  let rp = clamp(rt * 1.3, select(1.2 + 0.4 * h3.z, 1.05 + 0.35 * h.y, step_) * px * min(gs, 1.0) * gk, 4.5 * px);
  let v = dirW(vl);
  let cb = frame.viewProj * vec4f(wp - v * min(u.ax.z * u.k3.x * (0.6 + 1.2 * h3.z), age), 1.0);
  let mv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5;
  let ml0 = length(mv); let ax = select(vec2f(1.0, 0.0), mv / max(ml0, 1e-5), ml0 > 1e-3);
  let ml = min(ml0, rp * 5.0);
  let hl = rp + ml * 0.5;
  let q = corner(vi);
  let e = ax * (q.x * hl - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp;
  o.pos = c + vec4f(e * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
  o.uv = vec2f(q.x * hl / rp, q.y);
  // flecks deep in the cloud are veiled a little
  let veil = mix(1.0, 0.6, saturate(g.x * 3.0));
  let a = saturate((0.7 + 0.4 * h.y + 0.3 * h2.z * h2.z) * u.k7.w * select(min(gainE, 1.0), min(sqrt(gainE), 1.0), t.ev == 1u)) * cov * fade * veil * pow(rp / hl, 0.55);
  // most catch more light than the powder around them; some are dimmer, so they read over bright snow too
  let b = h.z * 0.5 + h2.z * 0.5;
  var gain = mix(0.7, u.k8.w, smoothstep(0.25, 0.85, b));
  // each handful has its own tone, and grains low over the snow sit in a little shade
  if (free) { gain *= (0.75 + 0.4 * r3(t.seed * 13u + 5u).x) * mix(0.8, 1.05, smoothstep(0.0, 0.25, p.y - smp(t, 2u).y)); }
  if (h.x < 0.15) { gain = 0.4; }
  var tw = 0.0;
  if (h3.y < 0.08) { tw = pow(saturate(sin(age * (10.0 + 16.0 * h.x) + h.z * 40.0)), 4.0) * u.k2.z * 2.0 * vis * tr; }
  var col = fog(refR[1].rgb * 1.1 + refR[0].rgb * (open_(vis) * mix(0.7, 1.0, tr) * gain + tw));
  if (t.ev == 1u) {
    // grains of the splash stay near the brightness of the snow they left, as the host's own spray does
    let g2 = mix(0.55, 1.2, smoothstep(0.1, 0.9, b)) * (0.84 + 0.28 * r3(t.seed * 13u + 5u).x) * mix(0.85, 1.05, smoothstep(0.0, 0.25, p.y - smp(t, 2u).y));
    var g3s = g2; var sky3 = refR[1].rgb * 1.1;
    if (u.k10.w > 0.0) {
      let sd3 = bsSplash(wp);
      g3s *= mix(1.0, mix(0.55, 1.2, sd3), saturate(u.k10.w));
      sky3 *= mix(vec3f(1.0), vec3f(0.9, 1.0, 1.15), saturate(u.k10.w) * (1.0 - sd3));
    }
    col = fog((sky3 + refR[0].rgb * (open_(vis) * mix(0.75, 1.0, tr) * g3s + tw * 0.6)) * u.k10.y);
  }
  o.c = vec4f(col, a);
  o.k = vec3f(hl / rp - 1.0, vel2(wp, v, age));
  return o;
}
fn fcover(i: FO) -> f32 { return (1.0 - smoothstep(0.4, 1.0, length(vec2f(max(abs(i.uv.x) - i.k.x, 0.0), i.uv.y)))) * i.c.a; }
@fragment fn fsf(i: FO) -> TO {
  var o: TO; o.v = vec2f(0.0);
  let a = fcover(i); if (a < 0.01) { discard; }
  o.c = vec4f(i.c.rgb * a, a); return o;
}
@fragment fn fszf(i: FO) -> @location(0) vec2f { if (fcover(i) < 0.5) { discard; } return i.k.yz; }
`;
