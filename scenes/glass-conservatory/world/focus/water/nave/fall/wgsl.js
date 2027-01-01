import { OCT } from '../../../../../engine/fx/probes.js';
import { NAVE_CLUMP_PER } from '../flow.js';

export const NL = 160,
  NR = 16;

export const HEAD =
  /* wgsl */ `
//
//
struct FU { k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, k4: vec4f };
//
//
//
struct LN { o: vec4f, v: vec4f, s: vec4f, k: vec4f, a: vec4f, r: vec4f, g: vec4f, p: vec4f };
fn wtrNavePcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn wtrNaveR(a: u32, b: u32) -> f32 { return f32(wtrNavePcg(a * 9781u + b * 6271u + 17u) >> 8u) / 16777216.0; }
fn wtrNaveH(i: f32, s: f32) -> f32 { return f32(wtrNavePcg((bitcast<u32>(i32(i)) * 1597334677u) ^ (u32(s) * 3812015801u)) >> 8u) / 16777216.0; }
fn wtrNaveN(x: f32, s: f32) -> f32 { let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(wtrNaveH(i, s), wtrNaveH(i + 1.0, s), u) * 2.0 - 1.0; }
fn wtrNaveN2(x: f32, s: f32) -> f32 { return wtrNaveN(x, s) * 0.68 + wtrNaveN(x * 2.17 + 3.1, s + 101.0) * 0.42; }
fn wtrNaveToV(v: vec3f) -> vec3f { return (F.view * vec4f(v, 0.0)).xyz; }
` +
  OCT +
  /* wgsl */ `
fn wtrNaveEnv(d: vec3f, lod: f32) -> vec3f { return textureSampleLevel(probeC, linSamp, octEnc(d), 0, lod).rgb * ambGain(); }
fn wtrNavePunch(c: vec3f, m: vec3f) -> vec3f { let l = max(luma(c), 1e-4); let k = l / (luma(m) + 1e-3); return c * clamp(pow(k, 0.45), 0.6, 2.2); }
fn wtrNaveD(uv: vec2f) -> f32 { let d = textureLoad(dep, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * F.viewport.xy), 0); return d.r + d.g; }
fn wtrNaveDet(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(detail, repSamp, uv, lod) * 2.0 - 1.0; }
fn wtrNavePar(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(parcels, repSamp, uv, lod); }
//
fn wtrNaveRun(x: f32, b: f32, rate: f32, s: f32, lod: f32) -> vec4f {
  let q = b * rate * 0.7 + s * 0.37; let i = floor(q); let f = q - i;
  var A = wtrNavePar(vec2f(x + wtrNaveH(i, s), f / 0.7 + wtrNaveH(i, s + 9.0)), lod);
  if (f > 0.85) {
    let B = wtrNavePar(vec2f(x + wtrNaveH(i + 1.0, s), (f - 1.0) / 0.7 + wtrNaveH(i + 1.0, s + 9.0)), lod);
    A = mix(A, B, smoothstep(0.85, 1.0, f));
  }
  return vec4f(A.xy * 2.0 - 1.0, A.z, (A.w - 0.5) * 5.0);
}
//
fn wtrNaveClump(b: f32) -> vec2f {
  let per = ${NAVE_CLUMP_PER.toFixed(4)}; let j0 = floor(b / per); var o = 0.0; var x = 0.0;
  for (var n = -1; n <= 1; n++) {
    let j = j0 + f32(n); let q = (b - (j + 0.15 + 0.7 * wtrNaveH(j, 301.0)) * per) / 0.045; let s = wtrNaveH(j, 302.0);
    let w = (0.3 + 1.4 * s * s) * exp(-q * q); o += w; x += w * (wtrNaveH(j, 303.0) * 2.0 - 1.0);
  }
  return vec2f(clamp((o - 0.55) * 1.6, -1.0, 1.5), x / max(o, 0.05));
}
//
fn wtrNaveLean(b: f32) -> vec2f {
  let l = vec2f(wtrNaveN(b * 2.3, 61.0) + 0.7 * wtrNaveN(b * 6.1, 62.0), wtrNaveN(b * 2.9, 63.0) + 0.7 * wtrNaveN(b * 7.3, 64.0)) * 0.06 * U.k1.x;
  //
  let q = l + vec2f(wtrNaveN(b * 11.0, 65.0), wtrNaveN(b * 10.0, 66.0)) * 0.035 * U.k1.x;
  return vec2f(select(q.x, q.x * 0.5, q.x < 0.0), q.y);
}
fn wtrNaveAgit(b: f32) -> f32 { return clamp(wtrNaveN(b * 1.9, 71.0) * 0.9 + wtrNaveN(b * 5.3, 72.0) * 0.8 + wtrNaveN(b * 12.0, 73.0) * 0.4, -1.2, 1.2); }
fn wtrNaveWide(V: vec3f) -> vec3f { let up = wtrNaveEnv(normalize(vec3f(V.x * 0.4, 1.0, V.z * 0.4)), 4.0); return 0.5 * (wtrNaveEnv(normalize(vec3f(-V.x, 0.7, -V.z)), 4.0) + up); }
//
fn wtrNaveSun(vis: f32, I: vec3f, amb: vec3f) -> vec3f {
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * vis; let mu = dot(I, F.sunDir.xyz);
  let s = sun * (0.012 + 0.08 * pow(saturate(mu), 4.0)) * U.k2.x;
  return s / (1.0 + luma(s) / (luma(amb) * 1.2 + 0.2));
}

//
//
fn wtrNaveNearSun(c: vec3f) -> f32 {
  let X = F.ssvX.xyz * 0.5; let Y = F.ssvY.xyz * 0.5;
  let q = vec4f(ssvQuick(c + X), ssvQuick(c - X), ssvQuick(c + Y), ssvQuick(c - Y));
  let r = vec2f(ssvQuick(c + (X + Y) * 0.7), ssvQuick(c + (X - Y) * 0.7));
  return max(max(max(q.x, q.y), max(q.z, q.w)), max(r.x, r.y));
}

struct SHP { c: vec3f, T: vec3f, X: vec3f, Y: vec3f, a: f32, h: f32, con: f32, rough: f32, cl: f32, sp: f32, tw: f32, lobe: f32, lp: f32 };
//
fn wtrNavePath(S: LN, tau: f32) -> vec3f {
  let rad = vec3f(S.r.x, 0.0, S.r.y);
  if (tau < 0.0) {
    //
    let q = saturate(-tau / max(S.a.z, 1e-3));
    return S.o.xyz - rad * (0.07 * q) + vec3f(0.0, S.r.z * (1.0 - (1.0 - q) * (1.0 - q)), 0.0);
  }
  let u = saturate(tau / S.o.w);
  //
  let bow = S.p.x * sin(3.14159 * pow(u, 0.6)) * (1.0 - u * 0.5);
  //
  let pull = (S.g.w - S.g.z) * S.p.y * (1.0 - (1.0 - u) * (1.0 - u) * (1.0 - u) - u) * 0.8;
  return S.o.xyz + S.v.xyz * tau - vec3f(0.0, 4.905 * tau * tau, 0.0) + rad * bow + vec3f(S.a.x, 0.0, S.a.y) * pull;
}
fn wtrNaveShape(S: LN, tau: f32, t: f32) -> SHP {
  var o: SHP; let T = S.o.w; let tt = max(tau, 0.0); let u = saturate(tt / T); let b = t - tau; let sd = S.s.w;
  let kind = S.r.w; let spill = kind < 0.5;
  let side = vec3f(S.a.x, 0.0, S.a.y); let rad = vec3f(S.r.x, 0.0, S.r.y);
  let vel = S.v.xyz - vec3f(0.0, 9.81 * tt, 0.0); o.sp = length(vel);
  var c = wtrNavePath(S, tau);
  let K = select(1.0, U.k0.z * mix(1.12, 1.2, smoothstep(0.1, 0.6, u)), spill);
  let grow = smoothstep(0.02, 0.85, u);
  let ag = wtrNaveAgit(b + select(5.0, 0.0, spill)) * 1.1;
  let cl = select(ag * 0.6, wtrNaveClump(b).x * 0.7 + ag * 1.5, spill); o.cl = cl;
  let R = S.k.x * U.k1.z * (0.55 + 0.9 * (wtrNaveN(b * 9.0, sd + 40.0) * 0.5 + 0.5)) * (1.0 + 0.25 * cl);
  let r1 = sqrt(S.s.x * S.s.z);
  let fr = clamp(0.5 / r1, 22.0, 90.0);
  let own = vec2f(wtrNaveN2(b * fr * 0.55, sd), wtrNaveN2(b * fr * 0.55 + 7.0, sd + 3.0)) * 0.85;
  let fine = vec2f(wtrNaveN(b * fr * 1.7, sd + 5.0), wtrNaveN(b * fr * 1.7 + 4.0, sd + 6.0));
  let big = vec2f(wtrNaveN(b * 15.0, sd + 41.0), wtrNaveN(b * 13.0 + 2.0, sd + 42.0));
  let sw = vec2f(wtrNaveN(b * 5.3, 11.0) + 0.5 * wtrNaveN(b * 13.1, 12.0), wtrNaveN(b * 4.7, 13.0) + 0.5 * wtrNaveN(b * 12.3, 14.0));
  let WN = 1.0;
  var off = sw * 0.02 * tt + ((own * 0.6 + fine * 0.15) * r1 * R * (0.15 + 1.25 * grow * grow) + big * 0.018 * u * u * U.k1.z) * WN;
  if (spill) {
    off.x = select(off.x, off.x * 0.6, S.g.w < 0.0 && off.x < 0.0);
    off += wtrNaveLean(b) * tt; off.x += mix(S.g.z, S.g.w, u) * (K - 1.0);
  } else { off += wtrNaveLean(b + 9.0) * tt; }
  c += side * off.x + rad * off.y;
  o.c = c;
  var dir = vel + vec3f(0.0, -0.25 * (1.0 - smoothstep(0.0, 0.08, tt)), 0.0);
  if (spill && S.a.z > 0.0) {
    let q = saturate(-tau / S.a.z);
    let ld = rad * 0.07 / S.a.z - vec3f(0.0, 2.0 * S.r.z * (1.0 - q) / S.a.z, 0.0);
    dir = mix(ld, dir, smoothstep(-0.02, 0.03, tau));
  }
  o.T = normalize(dir);
  o.X = normalize(side - o.T * dot(side, o.T)); o.Y = cross(o.T, o.X);
  //
  let g = saturate(tt / (S.k.w / max(U.k3.w, 0.3) * max(1.0 + 0.2 * wtrNaveN(b * 2.6, 74.0), 0.65))); let con = g * (1.6 - 0.6 * g); o.con = con;
  var a = mix(S.v.w, S.s.x, con) * mix(1.0, K, 0.7); var h = mix(S.s.y, S.s.z, con) * mix(1.0, K, 0.5);
  //
  let om = select(30.0, 65.0, S.g.x > 0.0);
  let e = 0.3 * con * cos(tt * om + sd + 0.9 * wtrNaveN(b * 6.0, sd + 15.0) + 1.8 * wtrNaveN(b * 3.3, sd + 46.0)) * (0.75 + 0.35 * wtrNaveN(b * 8.0, sd + 16.0));
  a *= 1.0 + e; h /= 1.0 + e;
  o.tw = (wtrNaveN(b * 7.0, sd + 17.0) * 1.6 + tt * 5.0 * wtrNaveN(b * 3.0, sd + 18.0)) * con * 1.0;
  //
  var m = 1.0 + (wtrNaveN2(b * fr, sd + 20.0) * 0.42 + wtrNaveN(b * fr * 2.3, sd + 21.0) * 0.16) * R * (0.25 + 0.9 * grow) * 1.0 + (0.08 + 0.22 * grow) * cl;
  let mainC = step(S.g.x, 0.0) * step(kind, 1.5);
  m = mix(m, select(0.9 + (m - 0.9) * 0.85, 0.9 + (m - 0.9) * 0.6, m < 0.9), mainC);
  if (m > 1.1) { m = mix(m, 1.1 + 0.28 * tanh((m - 1.1) / 0.28), mainC); }
  //
  let br = S.k.y * select(U.k1.y, 1.0, kind > 1.5) * (1.0 + 0.3 * cl) * smoothstep(0.35, 1.0, u + 0.15 * wtrNaveN(b * 5.0, sd + 22.0) + 0.1 * cl);
  let kf = fr * 0.5; let kx = b * kf + 1.8 * wtrNaveN(b * kf * 0.31, sd + 23.0);
  let ki = floor(kx); let kq = kx - ki - 0.5; let kh = wtrNaveH(ki, sd + 24.0);
  let knot = pow(max(1.0 - kq * kq * (3.6 + 3.0 * min(br, 1.3)), 0.0), 0.4) * (1.0 + 0.35 * kh);
  m *= mix(1.0, knot, min(saturate(br * (0.6 + 0.8 * wtrNaveH(floor(kx * 0.34), sd + 25.0))), mix(1.0, 0.55, mainC)));
  var gate = 1.0;
  if (S.g.x > 0.0) {
    let sh = select(U.k1.w, 1.0, kind > 1.5); let th = S.g.x + (1.0 - min(sh, 1.5)) * 0.35;
    gate = smoothstep(th - 0.1, th + 0.1, wtrNaveN2(b * 15.0, sd + 30.0) * 0.6 + 0.5 + 0.15 * cl + 0.25 * wtrNaveN(b * 3.1, sd + 47.0)) * step(0.02, sh);
  }
  if (S.a.w > 0.0) { gate *= smoothstep(S.a.w - 0.12, S.a.w + 0.05, u); }
  m = max(m, 0.0) * gate;
  o.a = a * m; o.h = h * m;
  o.lobe = 0.2 * R * grow; o.lp = b * fr * 2.0 + wtrNaveN(b * 20.0, sd + 31.0) * 3.0;
  o.rough = saturate((0.25 + 0.85 * grow) * R);
  return o;
}
`;

export const BODY = /* wgsl */ `
fn wtrNaveSurf(s: SHP, th: f32, k: f32) -> vec3f {
  let l = 1.0 + s.lobe * (sin(3.0 * th + s.lp) + 0.6 * sin(2.0 * th - s.lp * 0.7));
  //
  let rim = 1.0 + (1.0 - s.con) * 1.2 * pow(abs(cos(th)), 6.0);
  let p = vec2f(cos(th) * s.a, sin(th) * s.h * rim) * l * k;
  let ct = cos(s.tw); let st = sin(s.tw);
  return s.c + s.X * (p.x * ct - p.y * st) + s.Y * (p.x * st + p.y * ct);
}
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) tg: vec3f, @location(3) T: vec3f,
  @location(4) q: vec4f, @location(5) w: vec4f, @location(6) l: vec4f, @location(7) amb: vec4f, @location(8) @interpolate(flat) id: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; let t = F.camPos.w; let S = SS[ii];
  let ring = vi / ${NR + 1}u; let sg = vi % ${NR + 1}u;
  let f = f32(ring) / ${NL}.0; let T = S.o.w + 0.005;
  let tau = mix(-S.a.z, T, f);
  let th = f32(sg) / ${NR}.0 * 6.2831853;
  let s = wtrNaveShape(S, tau, t);
  let z = max(-(F.view * vec4f(s.c, 1.0)).z, 0.05);
  let px = 2.0 * z / (F.proj[1][1] * F.viewport.y);
  let rr = max(sqrt(s.a * s.h), 1e-6);
  let k = clamp(px * 0.85 / rr, 1.0, 4.0); let kk = select(1.0, k, rr > 0.0004);
  let dt = 0.0025;
  let s0 = wtrNaveShape(S, tau - dt, t); let s1 = wtrNaveShape(S, tau + dt, t);
  let p = wtrNaveSurf(s, th, kk);
  let along = wtrNaveSurf(s1, th, kk) - wtrNaveSurf(s0, th, kk);
  let around = wtrNaveSurf(s, th + 0.2, kk) - wtrNaveSurf(s, th - 0.2, kk);
  var n = cross(around, along); let outw = p - s.c;
  if (dot(n, n) < 1e-16) { n = outw + s.X * 1e-6; }
  n = normalize(n); if (dot(n, outw) < 0.0) { n = -n; }
  o.pos = F.viewProj * vec4f(p, 1.0); o.wp = p; o.n = n; o.tg = normalize(around + s.Y * 1e-9); o.T = s.T;
  let lead = select(1.0, smoothstep(-S.a.z, -S.a.z * 0.3, tau), S.a.z > 0.0);
  //
  o.q = vec4f(f32(sg) / ${NR}.0, tau, s.rough, s.con);
  o.w = vec4f(pow(1.0 / kk, 0.8) * lead * smoothstep(0.0002, 0.0012, rr) * select(1.0, 0.6, S.r.w > 1.5), rr, s.cl, saturate(tau / S.o.w));
  let vis = ssvQuick(s.c) * dynShadow(s.c + F.sunDir.xyz * 0.03);
  o.l = vec4f(vis, s.sp, px, S.g.z);
  o.amb = vec4f(probeAmbientMean(s.c).rgb, max(vis, wtrNaveNearSun(s.c)));
  //
  let reps = max(1.0, round(sqrt(S.s.x * S.s.z) * 6.283 * 9.0));
  o.id = vec4f(S.s.w, S.k.z, S.r.w, reps);
  return o;
}
struct FO { @location(0) c: vec4f, @location(1) m: vec4f };

//
fn wtrNaveGlint(q: vec2f, nc: f32, sd: f32, dens: f32, fx: f32, fy: f32) -> f32 {
  let col = floor(q.x); let cw = col - nc * floor(col / nc);
  let y = q.y + wtrNaveH(cw, sd + 90.0) * 7.0; let row = floor(y);
  let id = wtrNavePcg((bitcast<u32>(i32(row)) * 73856093u) ^ (u32(cw) * 19349663u) ^ (u32(sd) * 83492791u));
  let h0 = f32(id & 1023u) / 1023.0; let h1 = f32((id >> 10u) & 1023u) / 1023.0; let h2 = f32((id >> 20u) & 1023u) / 1023.0;
  if (h0 > dens) { return 0.0; }
  let rx = clamp(max(0.16, fx * 0.9), 0.1, 0.3); let ry = clamp(max(0.16 + 0.14 * h2, fy * 1.2), 0.1, 0.32);
  let ctr = vec2f(mix(rx, 1.0 - rx, h1), mix(ry * 1.3, 1.0 - ry * 1.3, h2));
  let d = (vec2f(q.x - col, y - row) - ctr) / vec2f(rx, ry);
  return exp(-dot(d, d) * 1.6) * (0.35 + 0.65 * fract(h1 * 7.3 + h2 * 3.1));
}

@fragment fn fs(i: VO) -> FO {
  if (i.w.x < 0.01) { discard; }
  let V = normalize(F.camPos.xyz - i.wp); let I = -V;
  let n0 = normalize(i.n); let tg = normalize(i.tg); let T = normalize(i.T);
  let uv = i.pos.xy * F.viewport.zw; let z = dot(i.wp - F.camPos.xyz, F.camFwd.xyz);
  let behind = clamp(wtrNaveD(uv) - z, 0.0, 6.0);
  let t = F.camPos.w; let tau = i.q.y; let b = t - tau;
  let rough = i.q.z; let con = i.q.w; let rr = i.w.y; let cl = i.w.z; let u = i.w.w;
  let sd = i.id.x; let kind = i.id.z; let spill = kind < 0.5; let reps = i.id.w;
  let px = i.l.z; let far = smoothstep(2.5, 6.5, z);
  let amb = i.amb.rgb; let L = F.sunDir.xyz; let vis = i.l.x;
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * vis;

  //
  let lod = clamp(log2(max(px / (0.11 / 256.0), 1.0)) - 0.5, 0.0, 5.0);
  let blk = floor(b * 2.5); let bq = b * 2.5 - blk;
  let base = vec2f(i.q.x * reps, bq * 4.4 + tau * 1.5);
  let o1 = vec2f(wtrNaveH(blk, sd), wtrNaveH(blk, sd + 50.0));
  var d1 = wtrNaveDet(base + o1, lod);
  if (bq > 0.8) { d1 = mix(d1, wtrNaveDet(base - vec2f(0.0, 4.4) + vec2f(wtrNaveH(blk + 1.0, sd), wtrNaveH(blk + 1.0, sd + 50.0)), lod), smoothstep(0.8, 1.0, bq)); }
  //
  let sm = 0.025 * (1.6 - 0.6 * far);
  d1 = 0.5 * (d1 + wtrNaveDet(base + o1 + vec2f(0.0, sm), lod)) * 1.25;
  let d2 = wtrNaveDet(vec2f(i.q.x * reps * 2.0 + 0.37, b * 25.3 - tau * 3.0) + sd * 0.13, min(lod + 1.0, 5.0));
  let stk = wtrNaveDet(vec2f(i.q.x * 2.0 * max(1.0, reps * 0.6) + sd * 0.1, b * 2.2), lod);
  let amp = (0.15 + 0.5 * rough) * (1.0 + 0.3 * cl) * mix(1.3, 1.0, far) * 0.85;
  let g0 = (d1.xy + d2.xy * 0.35) * amp * (0.55 + 0.9 * saturate(d1.w + 0.5));
  let g = mix(vec2f(stk.x * 0.4, stk.y * 0.1), g0, smoothstep(0.35, 1.0, con));
  var n = normalize(n0 - tg * g.x + T * g.y);
  var ci = dot(n, V); if (ci < 0.03) { n = normalize(n + V * (0.03 - ci)); ci = dot(n, V); }
  ci = saturate(ci);
  let ci0 = saturate(dot(n0, V));

  //
  let TS = 0.5; let TR = 6.0;
  let pl = clamp(log2(max(px * 256.0 / TS, 1.0)) - 0.3, 0.0, 5.0);
  let P = wtrNaveRun(i.q.x * reps * 0.11 / TS + sd * 0.37, b, TR, sd, pl);

  let wide = wtrNaveWide(V);
  let G0 = U.k0.y * U.k4.x;
  let GL = U.k3.x;

  //
  let Fr = 0.02 + 0.98 * pow(1.0 - ci, 5.0);
  let R = reflect(I, n);
  //
  let r0 = wtrNaveEnv(R, 0.5 + far * 1.2);
  var refl = r0 * clamp(pow(max(luma(r0), 1e-4) / (luma(amb) + 1e-3), 0.65), 0.45, 2.6);
  //
  let root = select(0.0, (1.0 - smoothstep(0.08, 0.4, u + 0.08 * stk.w)) * 0.6, spill);
  refl = max(refl, wide * 0.22 * (1.0 - 0.7 * root));
  let inc = acos(ci); let dev = 2.0 * (inc - asin(sqrt(max(1.0 - ci * ci, 0.0)) / 1.333)) * mix(0.25, 1.0, con) * 0.85;
  let pw = n - V * dot(n, V); let pn = pw / max(length(pw), 1e-4);
  let Td = normalize(I * cos(dev) - pn * sin(dev));
  let tv = wtrNaveToV(Td - I);
  let reach = clamp(behind, 0.05, 0.8) / z * 0.5 * vec2f(F.proj[0][0], -F.proj[1][1]);
  let scr = textureSampleLevel(bg, linSamp, clamp(uv + tv.xy * reach, vec2f(0.002), vec2f(0.998)), clamp(0.3 + behind * rough * 1.2, 0.0, 2.5)).rgb;
  let wEnv = smoothstep(0.12, 0.5, dev) * smoothstep(0.03, 0.25, behind) * 0.8;
  let tr = mix(scr, wtrNavePunch(wtrNaveEnv(Td, 1.0 + far * 1.5), amb), wEnv);
  let RF = 1.1 * GL * select(1.8, 1.0, spill);
  let F2 = saturate(Fr * 1.6 * RF + (0.04 * rough + 0.17 * (1.0 - con) * (1.0 - 0.6 * root)) * RF);
  //
  let thick = 2.0 * rr * (0.3 + 0.7 * ci0);
  let absorb = exp(-vec3f(2.2, 0.9, 1.1) * thick) * (1.0 - 0.18 * root);
  var c = mix(tr * absorb, refl * RF * mix(1.0, G0, 0.6), F2);

  let sunS = wtrNaveSun(vis, I, amb);
  //
  let facet = smoothstep(0.1, 0.7, d1.z + d2.z * 0.6 + d1.w * 0.3);
  let agit = clamp(1.0 + 1.25 * cl * mix(0.6, 1.0, smoothstep(0.3, 0.6, u)), 0.2, 2.2);
  //
  let near = i.amb.w;
  let tint = F.sunColor.rgb * F.skyHorizon.rgb; let sunC = tint / max(luma(tint), 1e-3);
  let sunF = sunC * luma(wide) * near * U.k2.x * (0.5 + 0.5 * saturate(dot(n0, L) * 0.8 + 0.2));
  c += (wide + sunF * 0.2) * G0 * facet * (0.03 + 0.55 * far * select(3.5, 1.0, spill)) * max(rough, 0.4) * agit * (1.0 - 0.7 * root);
  //
  let back = wtrNaveEnv(normalize(I + vec3f(0.0, 0.5, 0.0)), 4.0);
  let thin = 1.0 - smoothstep(0.008, 0.04, thick);
  c += (back * 0.5 + sunS) * G0 * thin * 0.12 * (0.4 + facet) * (1.0 - root);
  let fleck = smoothstep(0.25, 0.75, d2.z + d1.z * 0.7 + stk.w * 0.4);
  c += wide * G0 * fleck * 0.1 * mix(0.5, 1.0, far) * (0.35 + 0.65 * rough) * agit;
  //
  let burst = 0.35 + 1.1 * smoothstep(-0.7, 1.0, cl + 0.4 * d1.w);
  let circ = reps * 0.11;
  let gs = mix(1.0, 2.0, step(0.5, far));
  let nc = max(3.0, round(circ / (0.018 * gs)));
  let gq = vec2f(i.q.x * nc, b / (0.017 * gs));
  let glint = wtrNaveGlint(gq, nc, sd, 0.18 * burst * (1.0 + 1.0 * near * min(U.k2.x, 1.5)), px / (circ / nc), px / max(i.l.y, 0.5) / (0.017 * gs));
  let shine = (wide * 7.0 + sunF * 8.0) * G0 * GL;
  c += shine * glint * smoothstep(0.2, 0.55, u) * (0.6 + 0.6 * far) * (0.35 + 0.65 * ci0);

  //
  let low = select(smoothstep(0.3, 1.1, u), smoothstep(0.76, 0.98, u + 0.06 * P.w + 0.05 * cl), spill);
  let chord = 2.0 * max(rr, 0.012) * (0.4 + 0.6 * ci0);
  let dens = smoothstep(0.0, 1.6, P.w * 0.7 * U.k3.y + d1.w * 1.8 + d2.z * 0.9 + 0.5 * cl);
  let foot = select(0.0, smoothstep(0.92, 1.02, u + 0.03 * d1.w + 0.015 * P.w) * (0.5 + 0.8 * dens), spill);
  let sig = (low * sqrt(low) * (0.25 + 1.5 * dens) + foot * 1.5) * i.id.y * U.k2.z * (0.5 + 0.5 * U.k0.w) / max(U.k2.w, 0.3);
  let od = sig * chord * 40.0;
  let Fs = 1.0 - exp(-od);
  //
  let lit = mix(mix(amb, back, 0.5), mix(amb, wide, 0.5), saturate(od / 3.0));
  let nl = 0.6 + 0.5 * saturate(dot(n0, L) * 0.7 + 0.3);
  var scat = (lit * 1.1 + sunS * nl) * G0;
  //
  let fcap = 2.4 / max(U.k4.y, 0.1);
  scat = scat / (1.0 + luma(scat) / fcap);
  c = mix(c, scat, saturate(Fs * 0.92 + far * 0.11 * select(2.0, 1.0, spill) * (0.4 + facet) * (1.0 - root) * mix(1.0, agit, 0.6)));
  //
  let wet = pow(saturate(dot(n0, normalize(V + vec3f(0.0, 0.9, 0.0) + L * 0.3))), 12.0);
  c += wide * G0 * wet * Fs * 0.5;
  //
  let acc = saturate(smoothstep(1.0, 2.0, P.w + d1.w + 0.5 * cl) * low * low * U.k0.w * U.k3.z * ci0);
  c = mix(c, scat * 1.25, acc * 0.6);

  let h = normalize(L + V);
  let sp = min(D_GGX(saturate(dot(n, h)), 0.06) * 0.02 * 0.25, 4.0) * step(0.0, dot(n, L));
  c += sun * sp * U.k2.x * 0.8;
  let cap = 6.0 / max(U.k4.y, 0.1);
  c = c / (1.0 + luma(c) / cap);

  //
  let edge = saturate(ci0 / 0.42);
  let holes = smoothstep(-0.6, 0.3, d1.w + stk.w * 0.6);
  let gp = mix(0.4, 0.3, far);
  var a = i.w.x * mix(0.3, 1.0, edge) * mix(0.92, 1.0, max(far, Fs)) * mix(1.0, 1.0 - gp + gp * holes, rough * (1.0 - Fs));
  a = saturate(a * U.k0.x);
  var o: FO; o.c = vec4f(min(c, vec3f(100.0)) * a, a); o.m = vec4f(a * 0.85); return o;
}`;

export const LOOSE = /* wgsl */ `
struct VO {
  @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) s: vec4f, @location(3) l: vec4f, @location(4) e: vec4f, @location(5) k: vec4f
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(9.0, 9.0, 0.5, 1.0);
  let t = F.camPos.w;
  let A = E[ii * 3u]; let B = E[ii * 3u + 1u]; let C = E[ii * 3u + 2u];
  let S = SS[u32(A.x)]; let kind = A.y; let per = A.z; let T = S.o.w;
  let ph = t / per + A.w; let cyc = floor(ph); let age = (ph - cyc) * per; let t0 = t - age;
  let id = wtrNavePcg(ii * 131u + u32(cyc + 100.0)); let gid = wtrNavePcg(u32(C.w) * 7919u + u32(cyc + 100.0));
  let seed = wtrNaveR(id, 9u);
  let side = vec3f(S.a.x, 0.0, S.a.y); let rad = vec3f(S.r.x, 0.0, S.r.y);
  var c: vec3f; var vel: vec3f; var w = 1.0; var air = 0.0; var blur = 1.0; var lit = 0.0;
  let r = B.w * 0.75 * clamp(-log(max(wtrNaveR(id, 4u) * wtrNaveR(id, 14u) * wtrNaveR(id, 15u), 1e-6)) / 3.0, 0.3, 2.2);
  if (kind < 0.5) {
    let rel = T * (B.x + B.y * wtrNaveR(gid, 1u));
    if (age < rel || age > T) { return o; }
    let cl = wtrNaveClump(t0).x;
    if (wtrNaveR(gid, 2u) > C.x * U.k1.w * (0.8 + 0.4 * cl)) { return o; }
    let ln = wtrNaveLean(t0) * rel;
    let st = wtrNavePath(S, rel) + side * ln.x + rad * ln.y;
    var an = (wtrNaveR(gid, 3u) - 0.5) * 3.6 + (wtrNaveR(id, 1u) - 0.5) * 0.8;
    if (wtrNaveR(gid, 7u) < 0.2 || S.r.w > 0.5) { an = wtrNaveR(gid, 3u) * 6.2832; }
    let dir = side * cos(an) + rad * sin(an);
    let kick = dir * (0.03 + B.z * wtrNaveR(gid, 4u) * wtrNaveR(gid, 5u) + 0.04 * wtrNaveR(id, 2u));
    let v0 = S.v.xyz - vec3f(0.0, 9.81 * rel, 0.0) + kick;
    let a2 = max(age - rel - (wtrNaveR(id, 3u) - 0.3) * 0.012, 0.0);
    c = st + dir * S.s.x * 0.8 + v0 * a2 - vec3f(0.0, 4.905 * a2 * a2, 0.0); vel = v0 - vec3f(0.0, 9.81 * a2, 0.0);
    w = smoothstep(0.0, 0.03, a2);
  } else {
    let bb = t0 - T; let cl = wtrNaveClump(bb);
    let heavy = C.y;
    let pw = max(0.6 + 0.8 * wtrNaveR(gid, 1u) * wtrNaveR(gid, 1u) + 0.5 * cl.x, 0.15);
    if (wtrNaveR(gid, 2u) > C.x * U.k2.y * (0.5 + pw * 0.6)) { return o; }
    let hit = wtrNavePath(S, T);
    let ln = wtrNaveLean(bb) * T;
    let pref = wtrNaveN(t0 * 1.7, 81.0) * 5.0 + wtrNaveN(t0 * 4.3, 82.0) * 1.5;
    let an = mix(wtrNaveR(gid, 3u) * 6.2832, pref + (wtrNaveR(gid, 3u) - 0.5) * 3.6, step(wtrNaveR(gid, 6u), 0.7)) + (wtrNaveR(id, 1u) - 0.5) * mix(3.0, 1.8, heavy);
    let nr = (1.0 - smoothstep(3.0, 5.5, distance(F.camPos.xyz, hit))) * step(hit.y, 0.5);
    if (wtrNaveR(id, 21u) < 0.4 * nr) { return o; }
    let up = B.y * (0.45 + 0.75 * wtrNaveR(id, 2u)) * (0.7 + 0.45 * pw) * (1.0 - 0.22 * nr);
    let outv = B.x * (0.3 + 1.1 * wtrNaveR(id, 3u)) * (1.0 - 0.2 * nr);
    w = 1.0 - nr * 0.5 * wtrNaveR(id, 22u); blur = 1.0 + 1.2 * nr; lit = 0.25 * heavy * (1.0 - nr);
    let a2 = age - wtrNaveR(id, 7u) * 0.03; let life = 2.0 * up / 9.81;
    if (a2 < 0.0 || a2 > life) { return o; }
    let dir = vec3f(cos(an), 0.0, sin(an));
    let v0 = dir * outv + vec3f(S.v.x * 0.3, up, S.v.z * 0.3);
    let spread = side * ((wtrNaveR(gid, 8u) - 0.5) * 2.0 * S.s.x + cl.y * 0.02);
    c = hit + spread + side * ln.x + rad * ln.y + vec3f(0.0, 0.004, 0.0) + dir * (0.008 + B.z * wtrNaveR(id, 8u)) + v0 * a2 - vec3f(0.0, 4.905 * a2 * a2, 0.0);
    vel = v0 - vec3f(0.0, 9.81 * a2, 0.0);
    air = 0.25 * (1.0 - a2 / life);
  }
  let vc = (F.view * vec4f(c, 1.0)).xyz; let z = -vc.z;
  if (z < 0.1 || w <= 0.0) { return o; }
  let px = 2.0 * z / (F.proj[1][1] * F.viewport.y);
  let R = max(r, px * 0.8);
  var cover = min(1.0, pow(r / R, mix(1.3, 0.6, smoothstep(3.0, 6.0, z))) * 1.2);
  let vv = wtrNaveToV(vel).xy; let sp = length(vv);
  let ax = select(vec2f(0.0, 1.0), vv / max(sp, 1e-4), sp > 1e-3);
  let sw = min(0.5 * sp * 0.0024 * blur, R * 7.0);
  cover *= pow(R / (R + sw * 1.27), 0.55);
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = cs[vi] * vec2f(1.0, 1.0 + sw / R); let sd2 = vec2f(ax.y, -ax.x);
  o.pos = F.proj * vec4f(vc + vec3f((sd2 * q.x + ax * q.y) * R, 0.0), 1.0);
  o.q = q; o.c = vec4f(vc, R); o.s = vec4f(cover * w * U.k0.x, sw / R, ax);
  let vis = ssvQuick(c) * dynShadow(c + F.sunDir.xyz * 0.03);
  let V = normalize(F.camPos.xyz - c); let amb = probeAmbientMean(c).rgb;
  let ja = seed * 6.2832;
  let look = wtrNaveEnv(normalize(vec3f(-V.x + cos(ja) * 0.8, 0.25 + fract(seed * 7.7) * 1.1, -V.z + sin(ja) * 0.8)), 3.0);
  let sky = wtrNaveEnv(normalize(vec3f(V.x * 0.5, 1.0, V.z * 0.5)), 4.0);
  let vary = mix(0.15 + 2.0 * pow(fract(seed * 13.1), 3.0), 0.9 + 0.6 * fract(seed * 13.1), saturate(lit));
  let gl = step(0.88, fract(seed * 3.3)) * (0.65 + 0.35 * sin(t * 60.0 + seed * 300.0));
  let mu = dot(-V, F.sunDir.xyz);
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * vis * U.k2.x;
  let ss = sun * ((0.004 + 0.05 * pow(saturate(mu), 5.0)) * vary + 0.03 * gl + air * 0.03);
  let G0 = U.k0.y * U.k4.x;
  o.l = vec4f((mix(look, sky, 0.35 + 0.3 * lit) * vary + ss / (1.0 + luma(ss) / (luma(amb) * 3.0 + 0.2))) * G0, air);
  o.e = vec4f(amb * G0, px / R);
  o.k = vec4f(sky * G0, seed);
  return o;
}
struct FO { @location(0) c: vec4f, @location(1) m: vec4f };
@fragment fn fs(i: VO) -> FO {
  let uv = i.pos.xy * F.viewport.zw; let z = -i.c.z; let R = i.c.w;
  let sw = i.s.y; let ax = i.s.zw; let side = vec2f(ax.y, -ax.x);
  let q = vec2f(i.q.x, i.q.y - clamp(i.q.y, -sw, sw)); let d = length(q);
  if (d > 1.0) { discard; }
  let sz = wtrNaveD(uv); if (sz < z - R) { discard; }
  let moving = saturate(sw / 1.5);
  let h = sqrt(max(1.0 - d * d, 0.0));
  let back = textureSampleLevel(bg, linSamp, uv, 2.0).rgb;
  var col = mix(back, i.l.rgb, 0.7);
  var alpha = 0.55 * saturate(h * 1.3);
  let fine = 1.0 - smoothstep(0.25, 0.6, i.e.w);
  if (fine > 0.0) {
    let sv = side * q.x + ax * q.y;
    let tr = textureSampleLevel(bg, linSamp, uv - sv * vec2f(0.03, -0.03), 2.0).rgb;
    let hc = q - vec2f(0.3, 0.35 * (1.0 - moving));
    let spot = exp(-dot(hc, hc) / (0.06 + i.e.w * i.e.w));
    let c2 = tr * mix(0.55, 1.05, h) + i.l.rgb * (0.25 + 0.4 * (1.0 - h)) + i.k.rgb * spot * (0.4 + 1.4 * fract(i.k.w * 5.3));
    col = mix(col, c2, fine * (1.0 - i.l.w));
    alpha = mix(alpha, 0.7 * saturate((1.0 - d) / max(i.e.w, 0.1)), fine * (1.0 - moving * 0.6));
  }
  col = mix(col, i.e.rgb * 0.6 + i.l.rgb * 0.5, saturate(i.l.w));
  let along = i.q.y / (sw + 1.0);
  let ends = mix(1.0, (1.0 - smoothstep(0.4, 1.0, abs(along))) * (0.75 + 0.25 * sin(along * 5.0 + i.k.w * 40.0)), moving);
  let capL = luma(i.e.rgb) * 8.0 + 0.4; col /= 1.0 + luma(col) / capL;
  let a = saturate(i.s.x * alpha * ends * saturate((sz - z) / 0.01 + 0.5));
  var o: FO; o.c = vec4f(col * a, a); o.m = vec4f(saturate(a * 2.5) * 0.75); return o;
}`;
