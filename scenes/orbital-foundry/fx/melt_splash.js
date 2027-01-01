//
//
import { clamp, sstep, sub, madd, mul, norm, frameOf, num, evaluate } from './melt_model.js';

export const SPLASH_ROWS = 12; //
const NP = 6,
  NU = 32,
  NV = 16; //
const NLIG = 14,
  LS = 10,
  LR = 8; //
const NDROP = 72,
  DS = 8,
  DR = 10; //
const NPV = NU * NV * 6,
  NCROWN = NP * NPV,
  NLIGV = LS * LR * 6,
  NDROPV = DS * DR * 6;
export const SPLASH_VERTS = NCROWN + NLIG * NLIGV + NDROP * NDROPV;
export const SPLASH_DIRS = 4;

//
export function makeImpacts(models, st) {
  const out = [];
  for (const S of models) {
    if (S.kind !== 'stream' || !isFinite(S.impact)) continue;
    const d = S.d.launch || {};
    const P = d.pool ? models.find((m) => m.pool && m.d.launch === d) || null : null;
    const amt = clamp(num(d.splash, d.spatter === 0 || d.spatter === false ? 0 : 1), 0, 2) * st.hot.splash;
    const tc = S.impact,
      end = isFinite(S.hitEnd) ? S.hitEnd : tc + 1e4;
    const B = S.b(tc),
      N = P ? mul(norm(P.axis(tc)), -1) : norm(sub(S.a(tc), B));
    const [u, v] = frameOf(N);
    //
    const rate = clamp(Math.sqrt(S.U / S.R / 8), 0.7, 1.3) * (0.6 + 0.4 * S.pace);
    const reach = P ? clamp((P.R * Math.cbrt(1 / Math.max(P.pool.flat, 0.2))) / S.R, 1.2, 4.5) : 2.2;
    //
    const dur = Math.min(end - tc, 30);
    const sp = { S, P, N, u, v, tc, end, amt, rate, reach, dur, seed: (S.sd & 255) * 0.137, index: out.length };
    sp.shed = st.hot.shed && isFinite(S.t0) ? clamp(amt / st.hot.splash, 0, 1) : 0;
    S.hit = sp;
    if (P) P.hit = sp;
    sp.jet = !!(st.hot.jet && d.jet);
    out.push(sp);
  }
  return out;
}

//
export function splashEnv(sp, t) {
  const x = Math.max(0, (t - sp.tc) * sp.rate),
    D = Math.min((sp.end - sp.tc) * sp.rate, 1e4);
  const burst = (1 - Math.exp(-x * 9)) * Math.exp(-Math.max(x - 0.4, 0) * 1.3);
  const feed = sstep(0.02, 0.4, x) * (1 - sstep(D - 0.45, D + 0.15, x));
  return { x, D, burst, feed };
}
export const burstAlive = (sp, t) => sp.amt > 0 && t > sp.tc && (t - sp.end) * sp.rate < 1.8;
export const shedAlive = (sp, t) => sp.shed > 0 && t > sp.S.t0 && t < sp.end;
export const splashAlive = (sp, t) => burstAlive(sp, t) || shedAlive(sp, t);
export const SPLASH_BOUND = 9; //

const NSHED = 28;
export const SHED_VERTS = NSHED * NDROPV;
const SPEED = 7.5; //
export function packImpact(sp, F, out, o) {
  const { S, P } = sp,
    t = F.t,
    E = splashEnv(sp, t),
    R = S.R,
    x = Math.max(0, t - sp.tc);
  const st = evaluate(S, t, false),
    I = st.I,
    pres = st.pres;
  const coolK = I < 1 ? 300 * (1 - I) : 0;
  let rp = 1.6,
    hp = 0.5,
    T = st.T - S.cool * 0.65 + 90;
  if (P) {
    const Q = evaluate(P, t, false);
    rp = (Q.B * P.R) / R;
    hp = (Q.A * (2 - P.pool.sink) * P.R) / R;
    T = Q.Tb;
  }
  const pos = sub(P ? P.c(t) : S.b(t), F.cam);
  const amt = sp.amt * pres;
  //
  const crown = Math.min((1.1 * E.burst * sstep(0.06, 0.32, E.x) + 0.5 * E.feed) * amt, 2.2);
  const fed = Math.min(x, sp.dur),
    after = Math.max(0, x - sp.dur);
  const clock = sp.rate * (0.12 * x + 0.9 * (fed + 0.8 * (1 - Math.exp(-after / 0.8))));
  const heat = clamp(E.burst + 0.45 * E.feed, 0, 1.2);
  out.set(
    [
      ...pos,
      R,
      ...sp.N,
      Math.min(E.x, 1e4 + 100),
      ...sp.u,
      E.D,
      ...sp.v,
      sp.seed,
      Math.max(rp, 0.6),
      hp,
      crown,
      Math.min(I, 3),
      Math.max(T - coolK, 800),
      amt,
      E.burst,
      E.feed,
      sp.reach,
      1,
      1,
      0,
      clock % 10000,
      heat,
      sstep(0, 0.1, x),
      0,
    ],
    o,
  );
  if (sp.shed)
    out.set([...sub(st.o, F.cam), st.L, ...st.ax, S.U / R, ...st.ux, t - S.t0, ...st.uy, S.t1 - S.t0], o + 32);
  return pres > 0.01;
}

//
export function splashMotion(sp, F, k) {
  const at = sp.P ? sp.P.c : sp.S.b;
  if (!(F.dt > 0)) return [0, 0, 0];
  const base = sub(at(F.t), at(F.t - F.dt));
  if (k < 0) return base;
  const a = ((k + 0.5) / SPLASH_DIRS) * Math.PI * 2,
    s = SPEED * 0.6 * sp.rate * F.dt * sp.S.R;
  return madd(madd(madd(base, sp.u, Math.cos(a) * s * 0.8), sp.v, Math.sin(a) * s * 0.8), sp.N, 0.55 * s);
}

export const splashCode = (base) => /* wgsl */ `
const SROW = ${SPLASH_ROWS}u;
const SBASE = ${base}u;
struct SV { @builtin(position) pos: vec4f,
  @location(0) p: vec3f, @location(1) n: vec3f, @location(2) q: vec4f,
  @location(3) @interpolate(flat) k: vec4f,   //                                 
  @location(4) @interpolate(flat) w: vec4f }; //                  
fn h3f(x: f32) -> vec3f { var p = fract(vec3f(x) * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.xxy + p.yzz) * p.zyx); }

var<private> A0: vec4f; var<private> A1: vec4f; var<private> A2: vec4f; var<private> A3: vec4f; var<private> A4: vec4f; var<private> A5: vec4f; var<private> A6: vec4f;
fn world(l: vec3f) -> vec3f { return (A1.xyz * l.x + A2.xyz * l.y + A3.xyz * l.z); }
//                                                             
fn lobes(a: f32, x: f32) -> f32 {
  let s = A3.w;
  return saturate(0.48 + 0.3 * sin(a + s * 4.1 + x * 0.5) + 0.25 * sin(2.0 * a + s + x * 0.6) + 0.2 * sin(3.0 * a + s * 1.7 - x * 0.9) + 0.14 * sin(5.0 * a + s * 2.3 + x * 1.3));
}
fn ldir(a: f32, h: f32, r: f32) -> vec3f { return vec3f(h, cos(a) * r, sin(a) * r); }
//                                                          
fn sheetOf(k: f32) -> vec4f {
  let H = h3f(k * 3.17 + A3.w + 1.5); let x = A1.w; let e = A4.z;
  let a = (k + (H.x - 0.5) * 1.1) / ${NP}.0 * 6.2831853 + A3.w;
  //                                                                         
  let sw = 0.5 + 0.5 * (0.65 * sin(x * (5.0 + 3.0 * H.z) + 20.0 * H.x) + 0.35 * sin(x * 8.3 + 31.0 * H.y));
  let live = mix(smoothstep(0.35, 0.9, sw) * 1.5, 0.15 + 0.85 * smoothstep(0.15, 0.8, lobes(a, x) + (H.y - 0.4) * 0.4), saturate(A5.z * 1.6));
  let e1 = e / (1.0 + 0.25 * e) * 1.25; let ext = e1 * live * (0.8 + 1.3 * H.z) * (0.85 + 0.15 * sin(x * 4.0 + k * 2.1));
  return vec4f(a, 0.35 + 0.35 * H.y, 2.8 * tanh(ext * 1.2 / 2.8), 0.2 + 0.8 * fract(H.z * 7.1 + H.x));
}
//                                                                                               
fn outline(k: f32, u: f32) -> f32 {
  let env = sqrt(max(1.0 - u * u, 0.0));
  let ph = u * (5.0 + 3.0 * fract(k * 0.37)) + k * 1.9 + 0.6 * sin(A1.w * 2.0 + k);
  let tongue = pow(0.5 + 0.5 * sin(ph), 2.0);
  return env * (0.8 + 0.18 * sin(u * 2.6 + k * 3.0) + 0.45 * tongue * saturate(0.5 + 0.8 * sin(u * 2.3 + k * 5.0)));
}
fn sheetPt(S: vec4f, u: f32, s: f32, m: f32) -> vec3f {
  let rp = A4.x; let e = S.z;
  let r0 = clamp(rp * 0.62, 0.8, 2.2);
  let root = A4.y * 0.55;
  let a = S.x + u * S.y * (0.8 + 0.5 * s);
  let d = e * m;
  //                                                                
  let cup = (0.25 * u * u - 0.12) * d + 0.07 * sin(u * 8.0 + S.x * 3.0 - A1.w * 3.0 + s * 3.0) * e;
  let lip = smoothstep(0.8, 1.0, s);
  let lift = e * S.w * (0.8 * s * s + 0.1 * s) * (0.6 + 0.4 * m);
  return ldir(a, root + lift - 0.2 * lip * min(d, 1.0) + (cup - 0.25 * d * (1.0 - s)) * s, r0 + d * s);
}
fn grid(i: u32, nu: u32, nv: u32) -> vec2f {
  let c = i / 6u; let k = i % 6u;
  var o = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  return (vec2f(f32(c % nu), f32(c / nu)) + o[k]) / vec2f(f32(nu), f32(nv));
}
fn sector(a: f32) -> f32 { return select(A6.y, A6.w + min(floor(fract(a / 6.2831853) * ${SPLASH_DIRS}.0), ${SPLASH_DIRS - 1}.0), A6.w > 0.5); }
fn framed(tng: vec3f) -> mat2x3f { let sd = nsafe(cross(tng, vec3f(0.31, 0.52, 0.8)), vec3f(1, 0, 0)); return mat2x3f(sd, cross(tng, sd)); }

@vertex fn svs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  let b = SBASE + ii * SROW;
  A0 = D[b]; A1 = D[b + 1u]; A2 = D[b + 2u]; A3 = D[b + 3u]; A4 = D[b + 4u]; A5 = D[b + 5u]; A6 = D[b + 6u];
  var o: SV; o.pos = vec4f(2, 2, 0.5, 1);
  let x = A1.w; let e = A4.z;
  var l: vec3f; var n: vec3f;
  o.w = vec4f(A4.w, A0.w, e, 0.0);
  if (vi < ${NCROWN}u) {
    if (e < 0.01) { return o; }
    let k = f32(vi / ${NPV}u); let S = sheetOf(k);
    if (S.z < 0.02) { return o; }
    let g2 = grid(vi % ${NPV}u, ${NU}u, ${NV}u);
    let u = g2.x * 2.0 - 1.0; let m = outline(k, u);
    //                                                                      
    let th = g2.y * 3.14159265; let s = sin(th); let sgn = cos(th);
    let mm = max(m, 0.2);
    let c = sheetPt(S, u, s, mm);
    let du = sheetPt(S, u + 0.05, s, mm) - c; let ds = nsafe(sheetPt(S, u, s + 0.03, mm) - c, vec3f(1, 0, 0));
    let up = nsafe(cross(ds, du), vec3f(1, 0, 0));
    let thick = (0.04 + 0.3 * (1.0 - s) * (1.0 - s) + 0.08 * (1.0 - s)) * sqrt(max(1.0 - u * u, 0.0)) * saturate(S.z);
    let mid = sheetPt(S, u, s * m / mm, mm);
    let rimw = smoothstep(0.7, 1.0, s);
    l = mid + up * thick * sgn * (1.0 + rimw) ;
    n = nsafe(up * sgn + ds * (s * s) * 0.8 + nsafe(du, vec3f(0, 1, 0)) * u * 0.6, up);
    o.q = vec4f(u * 0.35 + k, s * 0.1 - x * 0.2, k * 0.37, s);
    o.k = vec4f(0.0, A5.x, s, A6.y);
  } else if (vi < ${NCROWN + NLIG * NLIGV}u) {
    //                                                 
    if (e < 0.01) { return o; }
    let i = vi - ${NCROWN}u; let fi = i / ${NLIGV}u; let id = f32(fi);
    let k = f32(fi % ${NP}u); let S = sheetOf(k);
    if (S.z < 0.02) { return o; }
    let fq = 5.0 + 3.0 * fract(k * 0.37); let p0 = k * 1.9 + 0.6 * sin(x * 2.0 + k);
    //                                                                
    let cr = (1.5708 - p0) / 6.2831853;
    let cw = (cr - round(cr) + select(0.0, select(-1.0, 1.0, fract(k * 0.71) > 0.5), fi >= ${NP}u)) * 6.2831853 / fq;
    if (abs(cw) > 0.85) { return o; }
    let H = h3f(id * 1.37 + A3.w + 0.5);
    let g2 = grid(i % ${NLIGV}u, ${LR}u, ${LS}u);
    let m = outline(k, cw);
    let len = min((0.1 + 0.5 * H.x) * S.z * (0.3 + 0.7 * saturate(A5.z * 1.3)), 0.75 + 0.15 * A5.y) * (0.75 + 0.25 * sin(x * 5.0 + id * 2.0)) * (1.0 - smoothstep(0.65, 0.85, abs(cw)));
    if (len < 0.005) { return o; }
    let A = sheetPt(S, cw, 0.6, m); let B = sheetPt(S, cw, 1.0, m);
    let tng = nsafe(B - A + vec3f(0.15 * S.z * H.y, 0, 0), vec3f(1, 0, 0));
    let Fm = framed(tng);
    let w = (0.09 + 0.11 * H.z) * saturate(len * 2.0) * (0.8 + 0.25 * A5.y);
    let tot = length(B - A) + len + w;
    let s = g2.y; let d = s * tot;
    let hr = w * 1.8; let dh = (d - (tot - hr)) / hr;
    let head = w * 1.35 * sqrt(max(1.0 - dh * dh, 0.0));
    let uq = 1.0 - saturate(d / max(tot - hr, 0.01)); let neck = w * (0.8 + 0.8 * uq + 1.8 * uq * uq) * step(dh, 0.0);
    let th = g2.x * 6.2831853;
    let rd = Fm[0] * cos(th) + Fm[1] * sin(th);
    let flatv = rd - vec3f(0.45 * rd.x * uq, 0, 0);
    l = A + tng * d + flatv * max(head, neck) + vec3f(0.5 * s * s * len, 0, 0);
    n = normalize(rd + tng * select(0.3, clamp(dh, -1.0, 1.0) * 1.5, head > neck));
    o.q = vec4f(H.xy * 3.0, d * 0.1 - x * 0.25, s);
    o.k = vec4f(1.0, A5.x - 40.0, 0.3 * (1.0 - saturate(head / max(w, 1e-3))), A6.y);
  } else if (vi >= ${SPLASH_VERTS}u) {
    //                                                                  
    let i = vi - ${SPLASH_VERTS}u; let id = f32(i / ${NDROPV}u);
    let C0 = D[b + 8u]; let C1 = D[b + 9u]; let C2 = D[b + 10u]; let C3 = D[b + 11u];
    let H = h3f(id * 3.31 + A3.w + 7.0);
    let per = (0.45 + 0.3 * H.y) * 8.0 / clamp(C1.w, 4.0, 16.0); let ph = C2.w - H.x * per;
    if (ph < 0.0) { return o; }
    let cyc = floor(ph / per); let born = H.x * per + cyc * per; let age = ph - cyc * per;
    let G = h3f(id * 7.13 + cyc * 11.7 + A3.w);
    let U = C1.w; let head = U * born; let tailx = max(U * (born - C3.w), 0.0);
    let x0 = mix(tailx + 1.0, min(head, C0.w) - 1.5, G.x);
    if (min(head, C0.w) - tailx < 4.0) { return o; }
    let pos = x0 + U * age * 0.8;
    let a = G.y * 6.2831853;
    let rdir = C2.xyz * cos(a) + C3.xyz * sin(a);
    let c = C0.xyz + (C1.xyz * pos + rdir * (0.7 + (0.5 + 1.3 * G.z) * age / per)) * A0.w;
    let fade = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(per * 0.6, per, age)) * (1.0 - smoothstep(C0.w - 2.5, C0.w - 0.5, pos));
    if (fade <= 0.0) { return o; }
    let g2 = grid(i % ${NDROPV}u, ${DR}u, ${DS}u);
    let th = g2.x * 6.2831853; let ph2 = g2.y * 3.14159265;
    let Fm = framed(C1.xyz); let ring = Fm[0] * cos(th) + Fm[1] * sin(th);
    n = C1.xyz * cos(ph2) + ring * sin(ph2);
    let rr = max(0.05 + 0.1 * G.z * fract(G.x * 9.7), length(c) * g.fwd.w / A0.w) * fade;
    o.p = c + (n + C1.xyz * cos(ph2) * 1.5) * rr * A0.w; o.n = n;
    o.q = vec4f(G * 4.0, 0.0);
    o.k = vec4f(2.0, A5.x - 150.0 * age / per, 0.0, A6.z);
    o.pos = g.vp * vec4f(o.p, 1.0);
    return o;
  } else {
    let i = vi - ${NCROWN + NLIG * NLIGV}u; let id = f32(i / ${NDROPV}u);
    let H = h3f(id * 2.11 + A3.w * 1.3 + 0.25);
    let first = i / ${NDROPV}u < ${NDROP / 2}u;
    var born: f32; var G = h3f(id * 5.71 + A3.w + 11.0); var pw = 1.0; var cyc = 0.0;
    let life = 0.7 + 0.9 * H.z;
    let gate = 0.6 * A5.y * A5.y;
    if (first) { born = 0.12 + 0.4 * H.x + 0.1 * H.y; if (G.y > gate + 0.15 * min(A5.y, 1.0)) { return o; } }
    else {
      let per = life + 0.2; let ph = x - 0.3 - H.x * per;
      if (ph < 0.0) { return o; }
      cyc = floor(ph / per); born = 0.3 + H.x * per + cyc * per;
      if (born > A2.w - 0.15) { return o; }
      G = h3f(id * 5.71 + cyc * 17.3 + A3.w); pw = 0.75;
      if (G.y > 0.7 * A5.y) { return o; }
    }
    let age = x - born;
    if (age < 0.0 || age > life) { return o; }
    let K = h3f(G.x * 37.7 + G.z * 13.1 + 3.0);
    //                                   
    let jet = floor(G.x * 5.0);
    var a = (jet + fract(jet * 0.618 + A3.w + cyc * 0.37) * 0.9) / 5.0 * 6.2831853 + A3.w + cyc * 1.3 + (K.x - 0.5) * (0.35 + 1.5 * step(0.75, G.z));
    a = fract(a / 6.2831853 + 8.0) * 6.2831853;
    let big = K.y * K.y;
    let size = (0.07 + 0.22 * big * K.y + 0.05 * big) * (0.8 + 0.2 * A5.y);
    let spd = ${SPEED.toFixed(2)} * (0.6 + 0.7 * K.z) * (1.2 - 0.5 * big) * pw * (0.8 + 0.15 * A5.y);
    let up = 0.25 + 0.75 * fract(K.x * 7.3 + G.z * 3.1);
    let dir = normalize(ldir(a, up, 1.0));
    let r0 = min(A6.x * (0.5 + 0.45 * (1.0 - exp(-born * 1.2))), 4.0);
    //                                         
    let tr = (1.0 - exp(-age * 1.2)) / 1.2;
    let c = ldir(a, 0.4 + A4.y * 0.6, r0) + dir * spd * tr;
    let g2 = grid(i % ${NDROPV}u, ${DR}u, ${DS}u);
    var fade = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(life * 0.6, life, age)) * min(A5.y * 1.5, 1.0);
    let th = g2.x * 6.2831853; let ph2 = g2.y * 3.14159265; let ax = cos(ph2);
    let side = normalize(cross(dir, vec3f(1, 0.02, 0))); let up2 = cross(dir, side);
    let ring = side * cos(th) + up2 * sin(th);
    n = dir * ax + ring * sin(ph2);
    let dist = length(A0.xyz + world(c) * A0.w);
    fade *= smoothstep(1.0, 3.0, dist / A0.w);
    let rr = max(size, dist * g.fwd.w / A0.w * 1.0) * fade;
    //                                                         
    let st = (1.0 - 0.6 * age / life) * 1.0;
    let tail = max(-ax, 0.0);
    let lump = 1.0 + 0.15 * sin(th * 2.0 + id + ax * 3.0 + age * 10.0);
    l = c + (ring * sin(ph2) * lump * (1.0 - 0.35 * tail) + dir * (ax + max(ax, 0.0) * 0.4 - tail * st)) * rr;
    o.q = vec4f(K * 5.0 + n.yzx * 0.1, age / life);
    o.k = vec4f(2.0, A5.x + 60.0 - (420.0 - 200.0 * big) * age / life, tail, sector(a));
  }
  o.p = A0.xyz + world(l) * A0.w; o.n = world(n);
  o.pos = g.vp * vec4f(o.p, 1.0);
  return o;
}
fn splashShade(in: SV) -> Shaded {
  var o: Shaded;
  let v = normalize(-in.p);
  var n = nsafe(in.n, v);
  let f = saturate(dot(n, v));
  let z = sn(in.q.xyz, 0.0);
  var T = in.k.y;
  let s = in.k.z;
  if (in.k.x < 0.5) {
    let z2 = sn(vec3f(in.q.x * 2.1, in.q.y * 1.5, in.q.z + 0.5), 0.3);
    //                                                           
    T += 80.0 - 160.0 * s + 90.0 * z.x + 100.0 * z2.y - 330.0 * (1.0 - f);
    T -= 200.0 * smoothstep(0.6, 1.0, -z2.x + z.y * 0.5);
  } else {
    T += 150.0 - 220.0 * s + 70.0 * z.y - 480.0 * pow(1.0 - f, 1.6);
  }
  o.emit = hotGlow(T) * in.w.x * g.sun.w;
  o.refl = vec3f(0.0); o.n = n; o.rough = 0.3; o.alb = vec3f(0.4, 0.34, 0.3); o.metal = 1.0;
  return o;
}
@fragment fn sfs(in: SV) -> @location(0) vec4f {
  if (dot(in.p, g.fwd.xyz) > sceneZ(in.pos.xy)) { discard; }
  return vec4f(safe(splashShade(in).emit), 1.0);
}
@fragment fn sgs(in: SV) -> GOut { var r = gbuf(splashShade(in)); r.c.a = in.k.w; return r; }
`;
