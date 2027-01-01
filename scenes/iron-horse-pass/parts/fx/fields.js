import { BURST_WGSL } from './bursts.js';
export const fields = () => `
fn nz(p: vec3f) -> vec4f { return textureSampleLevel(NZ, SR, p, 0.0); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
var<private> A: vec4f; var<private> B: vec4f; var<private> C: vec4f; var<private> D: vec4f; var<private> E: vec4f; var<private> F: vec4f;
var<private> SD: f32; var<private> BASE: u32; var<private> AGE: f32; var<private> VX: f32;
fn seedv() -> vec3f { return fract(vec3f(SD * 0.713, SD * 0.371, SD * 0.517)); }
// zero-mean turbulence, about +-0.5
fn turb(tc: vec3f, wisp: f32) -> f32 { let n = nz(tc); return mix(n.g * 0.6 + n.r * 0.8, n.b * 0.7 + n.r * 0.7, wisp) - 0.7; }

fn margin(e: f32, g: f32) -> vec4f { return vec4f(-0.3, g, e, 0.0); }
// streams of a veil are listed by the CPU so that grit follows them
fn hg01(x: f32) -> f32 { var h = bitcast<u32>(x + SD * 3.1) * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h; return f32(h & 0xffffu) / 65535.0; }

// fall from rest under gravity and quadratic drag (terminal speed v), and its inverse
fn fallD(v: f32, t: f32) -> f32 { let x = 9.81 * max(t, 0.0) / v; let c = min(x, 10.0); return v * v / 9.81 * (log(cosh(c)) + max(x - 10.0, 0.0)); }
fn fallT(v: f32, y: f32) -> f32 { let x = max(9.81 * y / (v * v), 0.0); let c = exp(min(x, 10.0)); return v / 9.81 * (log(c + sqrt(max(c * c - 1.0, 0.0))) + max(x - 10.0, 0.0)); }

fn softMin(c: f32, k: f32) -> f32 { return select(c, c * k, c > 0.0) - (1.0 - k) * 0.3; }

// 5 falling dust. Fine dust falls as four uneven strands and one faint veil traced back along streaklines: at each depth
// the fall time fixes when and from where that dust left, so its texture rides the curved path downwind. Heavier strands
// drop faster and take less wind, opening a slanted fan. A few faint grit threads run ahead near plumb.
// A=(len, emit, speed, n) B=(gain, life, bent 0/1, maxH) C=(grit dx, grit dz, grit, fines) D=(wind x, wind z, wake, settle)
// G (slot 14)=(inward source extent, spread, unused, fibre freq)   fineDrift in dust.js matches.
fn fineDrift(t: f32) -> vec2f { let u = max(t, 0.0); return D.xy * (u - 0.2 * (1.0 - exp(-u / 0.2))) + vec2f(D.z * 1.2 * (1.0 - exp(-u / 1.2)) * (u / (u + 0.15)), 0.0); }
fn showerSpread(t: f32, k: f32) -> f32 { return 1.0 + k * t / (1.0 + 0.35 * t); }
fn fChord(p: vec3f) -> vec4f {
  let y = -p.y; let sh = max(y, 0.0); let so = seedv(); let emp = vec4f(-0.3, B.x, 1.0, 0.0);
  let v = A.z; let GV = P[BASE + 14u];
  var tr = 0.0;
  if (C.z > 0.0 && all(abs(p.xz - vec2f(A.x * 0.5, GV.x * 0.5)) < vec2f(A.x * 0.5 + 1.4, abs(GV.x) * 0.5 + 1.4))) {
    let tf = fallT(v, sh);
    for (var i = 0; i < 3; i++) {
      if (i >= i32(A.w)) { break; }
      let S = P[BASE + 10u + u32(i)]; let fi = f32(i) + 1.0; let r1 = hg01(fi); let r2 = hg01(fi + 10.0);
      let a = AGE - S.z; if (a <= 0.0) { continue; }
      let dc = p.xz - S.xy - C.xy * 0.2 * tf * tf / (tf + 0.5);
      let wk = 1.0 + 0.7 * B.z; let wt = max((0.07 + 0.04 * sh * (0.6 + 0.8 * r2)) * wk, VX * 0.8);
      let e2 = dot(dc, dc) / (wt * wt); if (e2 > 5.0) { continue; }
      let born = a - fallT(v * (0.9 + 0.2 * r1), sh); let dur = A.y * (0.9 + 0.7 * r1);
      let reach = B.w * (0.6 + 0.4 * r2);
      let n = nz(vec3f(r1 + so.x, born * 0.8, r2 + so.y));
      let env = ss(-0.05, 0.15, born) * ss(dur, dur * 0.4, born) * ss(reach, reach * 0.3, sh);
      tr += exp(-e2) * (0.12 * wk / wt) * env * S.w * (0.45 + 0.55 * ss(0.35, 0.65, n.r)) * exp(-sh * 0.12) * exp(-max(born, 0.0) * 0.9);
    }
  }
  var fz = 0.0;
  if (C.w > 0.0) {
    // strands shed from uneven patches along the timber. A spread of settling speeds both between and inside strands
    // draws each shower out along its fall.
    let emit = max(A.y, 0.6) * (1.2 + 0.8 * B.z);
    for (var j = 0; j < 5; j++) {
      let fj = f32(j);
      let h1 = hg01(fj + 31.0); let h2 = hg01(fj + 41.0); let h3 = hg01(fj + 51.0); let h4 = hg01(fj + 61.0);
      let main = j == 0; let veil = j == 4;
      let heavy = select(select((fj - 1.0) * 0.5 * 0.8 + 0.2 * h4, 0.6 + 0.2 * B.z, main), 0.15 + 0.2 * B.z, veil);
      let vc = D.w * (0.7 + 0.65 * heavy);
      let t = fallT(vc, sh);
      let lag = AGE - t - select(0.25 * h2, 0.0, main);
      let dur = emit * (0.7 + 0.6 * h3) * (1.2 - 0.4 * heavy);
      let disp = (0.3 + 0.15 * h1) * t; // spread of speeds inside the strand
      if (lag < -disp - 0.3 || lag > dur * 1.8 + 0.3) { continue; }
      let reach = B.w * (0.65 + 0.15 * B.z + 0.35 * h1) * (0.85 + 0.2 * heavy);
      let share = 1.08 - 0.25 * heavy;
      let cx = A.x * select(fract(hg01(77.0) + 0.77 * fj + 0.2 * h1), 0.5, veil);
      let cz = GV.x * (0.7 * h3) + (h4 - 0.5) * 0.4;
      let s1 = showerSpread(t, GV.y * (0.7 + 0.6 * h2));
      let r0 = select((0.18 + 0.2 * h4) * select(0.85, 1.3 - 0.35 * B.z, main), A.x * 0.4, veil) * (0.95 - 0.25 * B.z);
      // taper toward both ends of the strand
      let prog = saturate((lag + disp) / (2.0 * disp + dur * 1.3));
      let taper = 0.55 + 0.6 * sin(3.1416 * pow(prog, 1.2));
      let rx = max(r0 * s1 * taper * 1.1, VX);
      let rz = max(0.3 * (0.5 + 0.5 * s1), VX);
      var o = p.xz - vec2f(cx, cz) - fineDrift(t) * share;
      let oq = o / vec2f(rx, rz);
      if (dot(oq, oq) > 5.0) { continue; }
      let ko = fract(so + fj * vec3f(0.37, 0.61, 0.23));
      let wn = nz(vec3f(ko.x, lag * 0.12, ko.z));
      o.x += (wn.r - 0.5) * (0.2 + 0.5 * min(t, 1.5));
      let qq = o / vec2f(rx, rz); let q2 = dot(qq, qq);
      let ff = GV.w / mix(1.0, s1, 0.6);
      let u1 = nz(vec3f(o.x * ff, lag * 0.3, o.y * ff) + ko);
      let u2 = nz(vec3f(o.x * ff * 0.5, lag * 0.15 + 0.3, o.y * ff * 0.5) + ko.zxy);
      // ragged front and tail
      let l2 = lag + (u2.r - 0.5) * (0.4 + 1.5 * disp);
      let tail = 1.0 / (1.0 + (2.5 - 1.0 * B.z) * pow(max(l2, 0.0) / dur, 1.5));
      let rel = ss(-disp - 0.05, 0.1 + disp * 0.7, l2) * tail * ss(dur * 1.6, dur * 0.9, l2);
      let w = select(select(0.4 + 0.8 * h1 * h3 + 0.25, 1.1, main), 0.35 - 0.25 * B.z, veil);
      let env = exp(-q2 * 1.1) * w * rel * ss(reach, reach * (0.4 + 0.15 * B.z), sh + (u2.r - 0.5) * reach * 0.8) * sqrt(r0 / max(r0 * s1, 0.25)) * mix(1.0, 1.0 / (1.0 + 0.25 * t), B.z) * ss(5.0, 3.0, dot(oq, oq));
      let f = (u1.r - 0.5) * 4.0 + (u1.b - 0.45) * 1.6 + (wn.a - 0.5) * 1.5 + (u2.r - 0.5) * 3.5;
      fz += env * exp2(clamp(f * 1.5 - 0.4, -3.2, 1.3));
    }
  }
  if (tr < 0.005 && fz < 0.005) { return emp; }
  var c = 0.0;
  if (tr >= 0.005) {
    let g = nz(vec3f(p.x, (y - AGE * v * 0.7), p.z) * vec3f(0.9, 0.35, 0.9) + so);
    let cg = tr * C.z * exp2(clamp((g.r - 0.5) * 2.5, -2.0, 1.0));
    c = cg / (1.0 + 1.2 * cg);
  }
  let cv = fz * C.w;
  c += cv / (1.0 + (2.5 + 1.5 * B.z) * cv);
  c = c * ss(-0.1, 0.3, y) * ss(B.w, B.w * 0.65, y);
  return vec4f(c, B.x, 1.0, saturate(c));
}
// 6 a soft puff of dust shaken loose. The CPU moves and grows the cloud (puff.js); the texture rides with it.
// A=(centre, age/life) B=(half extents, extinction)
fn fPuff(p: vec3f) -> vec4f {
  let so = seedv(); let emp = vec4f(-0.3, B.w, 0.5, 0.0);
  let q = (p - A.xyz) / B.xyz;
  if (dot(q, q) > 3.0) { return emp; }
  // texture coordinates expand with the cloud, so its folds travel and grow with the dust
  let tc = q * vec3f(0.3, 0.22, 0.26) + so + vec3f(0.0, 0.02, 0.03) * AGE;
  let w = nz(tc * 0.6 + 0.3) - 0.5;
  let qw = q + vec3f(w.a, w.r, w.g) * vec3f(0.7, 0.9, 0.7);
  var e = 0.0;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i); let h1 = hg01(fi + 5.0); let h2 = hg01(fi + 15.0); let h3 = hg01(fi + 25.0);
    let o = vec3f((fi - 1.0) * 0.5 + (h1 - 0.5) * 0.3, (h2 - 0.5) * 0.4, (h3 - 0.5) * 0.5);
    let d = (qw - o) / vec3f(0.6 + 0.2 * h2, 0.7 + 0.3 * h1, 0.8);
    let ei = exp(-dot(d, d) * 1.3) * (0.6 + 0.5 * h3);
    e = max(e, ei) + 0.3 * min(e, ei);
  }
  if (e < 0.02) { return emp; }
  let n = nz(tc + w.arg * 0.25); let n2 = nz(tc * 2.1 + (n.rra - 0.5) * 0.2 + 0.57);
  let f = (n.r - 0.5) * 1.5 + (n.g - 0.5) * 0.8 + (n2.r - 0.5) * 0.7;
  let u = A.w;
  var c = max(e + f * (0.45 + 0.3 * u) * ss(0.02, 0.3, e) - 0.1 - 0.3 * u, 0.0);
  c = c / (1.0 + 0.8 * c) * 1.5;
  c = c * ss(2.9, 1.8, dot(q, q)) * ss(0.8, 0.1, p.y);
  return vec4f(c, B.w, 0.5, e);
}
// 4 trail along -x. A = (len, r0, r1, gain) B = (time, speed, rise, texscale)
fn fTrail(p: vec3f) -> vec4f {
  let u = -p.x / A.x; let uc = saturate(u);
  let q = vec2f(p.y - B.z * uc, p.z); let r = mix(A.y, A.z, sqrt(uc));
  let rr = dot(q, q) / (r * r);
  let e = saturate(1.0 - rr * 0.8) * ss(-0.06, 0.12, u) * ss(1.0, 0.25, u);
  if (e <= 0.0) { return vec4f(-0.3, A.w, 0.7, 0.0); }
  let f = turb(vec3f((p.x + B.x * B.y) * 0.4, q) * B.w + fract(SD * 0.37), 0.7);
  return vec4f(max(e * 0.6 + f * e * 0.7 - 0.15, -0.3), A.w, 0.7, e);
}
${BURST_WGSL}
fn evalF(k: i32, p: vec3f) -> vec4f {
  switch k { case 10: { return fSim(p); } case 5: { return fChord(p); } case 6: { return fPuff(p); } default: { return fTrail(p); } }
}
`;
