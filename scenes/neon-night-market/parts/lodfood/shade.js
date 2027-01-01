import { COLORS_WGSL } from './lod-contract.js';

export const DLOOK = {
  dFlat: 0.32,
  dSquare: 0.1,
  dSwell: 0.22,
  dSauce: 0.5,
  dSauceAt: 0.6,
  dBlister: 0.4,
  dFillet: 0.35,
  dPress: 0.25,
  dForm: 1.25,
  dRound: 1.0,
  dCav: 0.7,
  dOil: 2.2,
  dOilW: 0.16,
  dGain: 1.05,
  dSauceDark: 0.8,
  dPForm: 1.0,
  dPCav: 1.1,
  dPFeat: 1.0,
  dPOil: 1.0,
  dPGain: 1.08,
  dMicro: 0.2,
  dBits: 0.8,
  dCollar: 1.0,
  dSep: 1.1,
  dMForm: 1.7,
  dMGain: 1.08,
  dMGap: 1.0,
  dBreak: 0.85,
  dMOil: 1.5,
  dFar: 0.75,
  dClayK: 1.3,
  dFib: 1.0,
  dPGloss: 0.45,
  dChar: 1.0,
  dBeef: 1.0,
};

const lit = (x) => {
  const v = Number.isFinite(+x) ? +(+x).toFixed(5) : 0,
    t = String(v);
  return /[.e]/.test(t) ? t : t + '.0';
};
const consts = (L) =>
  Object.entries(L)
    .map(([k, v]) => `const ${k} = ${lit(v)};`)
    .join('\n');

export function patchDense(code, L, B, TUBE) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('lodfood shader: missing ' + a);
    code = code.replace(a, () => b);
  };
  const BU = L.dFold > 0;
  const HEAD = /* wgsl */ `
${consts(L)}
fn dss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
fn dh(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn dh3(p: vec3f) -> vec3f { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
const DCTL = ${B.ctl}u; const DROW = ${B.row}u; const DFM = ${B.fm}u; const DNV = ${B.nv}u; const DEXT = ${B.ext}u; const DBIT = ${B.bit}u; const DINS = ${B.ins}u;
//
fn dW(e: f32, q: f32) -> f32 { return dss(1.0, 1.0 + V[DCTL + 2u].z, e * q); }
//
fn dMid(p: vec3f) -> f32 {
  let c = V[DCTL]; let m = V[DCTL + 3u];
  if (m.y >= 0.0) { return m.y; }
  return dss(1.0, 1.0 + m.z, m.x * c.x / max(length(u.eye.xyz - p), 0.02));
}
//
fn dNear(p: vec3f) -> f32 {
  let c = V[DCTL]; let m = V[DCTL + 3u];
  if (m.y >= 0.0) { return m.y; }
  return dss(1.0, 1.8, m.w * c.x / max(length(u.eye.xyz - p), 0.02));
}
fn dFarG(p: vec3f) -> f32 { return 1.0 + 0.5*dFar * dss(0.0004, 0.001, max(length(u.eye.xyz - p), 0.02) / max(V[DCTL].x, 1.0)); }
//
fn dTwist(seed: f32) -> f32 { return (dh(seed*3.1)-0.5)*60.0; }
${
  BU
    ? `
const DGAT = ${B.gat}u; const DSPN = ${B.spn}u; const DF0 = ${B.f0}u;
//
fn dGathAt(f: u32, s: f32) -> vec4f { let i = DGAT + f - DF0; return mix(V[i], V[i + 1u], s); }
fn dRot(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`
    : ''
}var<private> dG: vec2f; //
//
fn dBead(a: f32, c: vec2f, seed: f32, cell: f32, share: f32, len: f32, wid: f32, amp: f32) -> vec2f {
  let x = a / cell; let j = floor(x);
  let h = dh3(vec3f(j, seed * 311.0, cell * 977.0));
  if (h.x > share) { return vec2f(0); }
  let h2 = fract(h.zxy * vec3f(7.13, 5.71, 3.37) + h.y * 1.7);
  let L = min(len * (0.6 + 0.8 * h2.x), cell * 0.36); let W = wid * (0.7 + 0.6 * h2.y);
  let ctr = (j * cell) + L * 1.35 + h.y * (cell - 2.7 * L);
  let an = h.z * 6.2832; let dir = vec2f(cos(an), sin(an));
  let da = (a - ctr) / L;
  let q = da * da + (1.0 - dot(c, dir)) / W;
  let k = 0.6 + 0.6 * h2.z;
  let dm = max(1.0 - q, 0.0);
  let sl = -6.0 * dm * (1.0 - dm) * k * amp; //
  dG += sl * vec2f(2.0 * da / L, (c.y * dir.x - c.x * dir.y) / W);
  return vec2f(dm * dm * (3.0 - 2.0 * dm) * k, (1.0 - dss(1.0, 1.8, q)) * dss(0.7, 1.0, q));
}
//
fn dSect(a: f32, an: f32, seed: f32) -> vec2f {
  let tw = an + seed*6.28 + a*dTwist(seed) + 0.6*sin(a*90.0 + seed*20.0);
  let fl = dFlat*(0.5+0.9*dh(seed*5.7));
  return vec2f(fl*cos(2.0*tw) - dSquare*cos(4.0*tw), -2.0*fl*sin(2.0*tw) + 4.0*dSquare*sin(4.0*tw));
}
//
fn dRelief(a: f32, c: vec2f, seed: f32, film: f32, brown: f32) -> vec4f {
  let o = seed * 37.0;
  dG = vec2f(0);
  //
  let p1 = a*520.0 + o*3.0;
  let sw = 0.2*sin(p1);
  dG.x += 0.2*520.0*cos(p1) * dSwell * 2.0;
  let zn = sin(a*150.0 + o*11.0)*0.3 + sin(a*97.0 + o*5.0)*0.2;
  let zone = dss(0.45, 0.75, brown + zn * 0.9);
  //
  let ks = 1.0 - 0.7 * zone;
  let bd = dBead(a, c, seed, 0.013, dSauceAt * (0.7 + film), 0.0045, 1.5, dSauce * ks);
  let sauce = bd.x * ks;
  //
  var bl = vec2f(0);
  if (zone > 0.02) { bl = dBead(a, c, seed + 0.37, 0.0075, 0.8 * zone, 0.0024, 0.7, dBlister); }
  let h = sw * dSwell * 2.0 + sauce * dSauce + bl.x * dBlister - 0.1;
  let cav = clamp(max(bd.y * 0.7, bl.y) - sw * 1.5, 0.0, 1.0);
  return vec4f(h, clamp(sauce * 1.6, 0.0, 1.0), clamp(bl.x * 1.5, 0.0, 1.0), cav);
}
`;
  const lv = TUBE.map(([S, N], i) => `if (lvl == ${i}u) { S = ${S}u; NS = ${N}u; }`).join(' ');
  const SEGW = /* wgsl */ `
struct DRow { c: vec3f, t: vec3f, sd: vec3f, up: vec3f, mid: vec3f };
fn dCurve(fa: u32, g: f32) -> DRow {
  let i = u32(floor(g)); let s = g - floor(g);
  let A = (fa + i) * 3u; let Bq = A + 3u;
  let a0 = FR[A]; let a1 = FR[A+1u]; let a2 = FR[A+2u]; let b0 = FR[Bq]; let b1 = FR[Bq+1u]; let b2 = FR[Bq+2u];
  let pa = vec3f(a0.w, a1.w, a2.w); let pb = vec3f(b0.w, b1.w, b2.w); let ta = vec3f(a0.z, a1.z, a2.z); let tb = vec3f(b0.z, b1.z, b2.z);
  let s2 = s*s; let s3 = s2*s;
  var o: DRow;
  o.c = (2*s3-3*s2+1)*pa + (s3-2*s2+s)*ta + (-2*s3+3*s2)*pb + (s3-s2)*tb;
  o.t = normalize((6*s2-6*s)*pa + (3*s2-4*s+1)*ta + (-6*s2+6*s)*pb + (3*s2-2*s)*tb + 1e-9);
  var sd = mix(vec3f(a0.x,a1.x,a2.x), vec3f(b0.x,b1.x,b2.x), s); o.sd = normalize(sd - o.t*dot(sd,o.t) + 1e-9);
  o.up = cross(o.t, o.sd); o.mid = mix(pa, pb, s);
  return o;
}
fn dGuard(p0: vec3f, mid: vec3f) -> vec3f {
  var p = ladleGuard(p0, mid);
  let q = vec4f(p, 1); let l = vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); let r2 = dot(l.xz,l.xz);
  let gap = l.y - 2.6077*r2;
  if (r2 < 0.05 && gap < 0.003 && gap > -0.1 && (r2 < 0.0441 || l.y > 0.06)) { p += vec3f(u.wok[1].x, u.wok[1].y, u.wok[1].z) * (0.003 - gap); }
  return p;
}
struct DSeg { p: vec3f, T: vec3f, sd: vec3f, up: vec3f, r: f32, a: f32, g: f32, fa: u32, ct: vec2f, col: vec4f, q: vec4f, endk: f32, wm: f32, T0: vec3f, fm: vec4f };
fn dSeg(r0: u32, f: f32, sm: f32) -> DSeg {
  let i0 = r0; let i1 = i0 + 2u;
  let A0 = V[i0*5u]; let B0 = V[i0*5u+1u]; let C0 = V[i0*5u+2u];
  let A1 = V[i1*5u]; let B1 = V[i1*5u+1u]; let C1 = V[i1*5u+2u];
  let E0 = V[DROW + (r0 >> 1u)]; let E1 = V[DROW + (r0 >> 1u) + 1u];
  let f0 = u32(E0.z); let f1 = u32(E1.z);
  var o: DSeg;
  let fa = u32(A0.w); let g = C0.z + (A1.w - A0.w + C1.z - C0.z) * f;
  var gi = g; var fb0 = fa; if (gi >= 1.0 && A1.w > A0.w) { gi -= 1.0; fb0 += 1u; }
  let K = dCurve(fb0, gi);
  //
  var pm = A0.xy * 2.0 - A1.xy; var pn = A1.xy * 2.0 - A0.xy;
  if ((f0 & 1u) == 0u) { pm = V[(i0-2u)*5u].xy; } if ((f1 & 2u) == 0u) { pn = V[(i1+2u)*5u].xy; }
  let m0 = (A1.xy - pm) * 0.5; let m1 = (pn - A0.xy) * 0.5;
  let t2 = f*f; let t3 = t2*f;
  var off = (2*t3-3*t2+1)*A0.xy + (t3-2*t2+f)*m0 + (-2*t3+3*t2)*A1.xy + (t3-t2)*m1;
  let doff = ((6*t2-6*f)*A0.xy + (3*t2-4*f+1)*m0 + (-6*t2+6*f)*A1.xy + (3*t2-2*f)*m1) / max(C1.x - C0.x, 1e-4);
  o.a = mix(C0.x, C1.x, f);
  o.col = mix(V[i0*5u+3u], V[i1*5u+3u], f); o.q = mix(V[i0*5u+4u], V[i1*5u+4u], f);
  let seed = o.q.z;
  let op = mix(fx_openBed, fx_open, fxAir());
  let ext = mix(A0.z, A1.z, f);
  var p = K.c + (K.sd*off.x + K.up*off.y)*op + K.t*ext;
  let sl0 = mix(vec2f(B0.z, C0.y), vec2f(B1.z, C1.y), f);
  let sl = select(mix(sl0, doff, sm), sl0, (f0 & 1u) != 0u || (f1 & 2u) != 0u);
  o.T = normalize(K.t + (K.sd*sl.x + K.up*sl.y)*op);
  o.r = mix(B0.y, B1.y, f);
  o.wm = dMid(p); o.T0 = o.T; o.fm = vec4f(0);
  if (o.wm > 0.001) {
    let g2 = V[DCTL + 1u].w * o.wm * dFarG(p);
    let fi = DFM + (r0 >> 1u) * 2u;
    let bd = mix(V[fi], V[fi + 2u], f) * g2;
    o.fm = mix(V[fi + 1u], V[fi + 3u], f);
    p += K.sd*bd.x + K.up*bd.y;${BU ? ' let gt = dGathAt(fb0, gi); p += gt.xyz * o.wm * min(V[DCTL + 1u].w, 1.0); o.fm.z = gt.w; o.fm.x += (o.fm.z - 0.5) * dFat + dFatAir * fxAir();' : ''}
    o.T = normalize(o.T + K.sd*bd.z + K.up*bd.w);
    o.r *= max(0.5, 1.0 + o.fm.x * min(g2, 1.3));
  }
  o.p = dGuard(p, K.mid);
  o.sd = normalize(K.sd - o.T*dot(K.sd, o.T) + 1e-9); o.up = cross(o.T, o.sd);
  o.g = gi; o.fa = fb0; o.ct = mix(E0.xy, E1.xy, f);
  o.endk = select(select(1.0, f, (f0 & 1u) != 0u), 1.0 - f, (f1 & 2u) != 0u);
  return o;
}
var<private> dO0: vec4f; var<private> dO1: vec4f; var<private> dO2: vec4f;
//
fn dTurn(G: DSeg, v: vec3f) -> f32 {
  let L = AH(2u).xyz; let T0 = normalize(G.T0);
  let n1 = normalize(v - G.T*dot(v, G.T) + 1e-5); let n0 = normalize(v - T0*dot(v, T0) + 1e-5);
  return clamp(dot(n1, L) - dot(n0, L), -0.4, 0.4);
}
`;
  const TUBEW = /* wgsl */ `
var<private> dSide: f32; var<private> dCov: f32;
var<private> dS: DSeg;
fn dTube(I: vec4f, cd: u32) -> VOut {
  let r0 = u32(I.x); let lvl = cd >> 6u; let lc = cd & 63u;
  var S = 1u; var NS = 6u; ${lv}
  let f = f32(lc / (NS + 1u)) / f32(S); let j = lc % (NS + 1u);
  let E = V[DCTL + 1u]; let q = mix(I.y, I.z, f);
  let G = dSeg(r0, f, dW(E.z, q)); dS = G;
  let ev = u.eye.xyz - G.p; let dist = length(ev); let v = ev / dist;
  let w = dW(E.z, q);          //
  let w1 = dW(E.y, q);
  let w0 = dW(E.x, q);
  var X = cross(G.T, v); let xl = length(X); X = select(G.sd, X / max(xl, 1e-5), xl > 1e-3);
  let F = cross(X, G.T);
  //
  let sx = f32(j) / f32(NS) * 2.0 - 1.0;
  let th = sx * 1.92;
  let cx = sin(th); let cy = cos(th);
  let dir = X*cx + F*cy;
  let c = vec2f(dot(dir, G.sd), dot(dir, G.up));
  let an = atan2(c.y, c.x);
  let seed = G.q.z;
  let sc = dSect(G.a, an, seed); let sect = sc.x;
  let gain = E.w;
  let R = dRelief(G.a, c, seed, G.q.w, G.col.r);
  let amt = gain * mix(0.35, mix(0.7, 1.0, w0), w1) * G.endk;
  //
  let cl = length(G.ct); var fil = 0.0; var pr = 0.0;
  if (cl > 0.01) { let dd = dot(c, G.ct / cl); let k = min(cl, 1.0) * min(gain, 1.2);
    pr = dss(0.5, 1.0, dd) * k * dPress; fil = dss(0.0, 0.5, dd) * (1.0 - dss(0.6, 0.95, dd)) * k; }
  let rk = 1.0 + (sect + R.x) * amt * (1.0 - pr*2.0) + fil * dFillet - pr;
  let fy = length(vec3f(u.vp[0].y, u.vp[1].y, u.vp[2].y));
  let px = 2.0 * dist / max(fy * u.res.y, 1e-3);
  let rr = max(G.r, px * fx_minPx * min(1.0, G.r / 0.0009));
  //
  let fx = clamp(cx, -1.0, 1.0);
  let flat = G.p + X * (fx * rr) + F * (G.r * 0.5);
  let full = G.p + dir * (max(G.r, rr * 0.9) * max(rk, 0.4));
  var o: VOut;
  o.p = mix(flat, full, w);
  o.n = dir; o.t = G.T;
  dSide = clamp(cx, -1.0, 1.0); dCov = G.r / rr;
  dO0 = vec4f(dot(G.sd, X), dot(G.sd, F), dNear(G.p), f32(lvl)${BU ? ' + (G.fm.z - 0.5) * 0.8' : ''});
  dO1 = vec4f(X, 0.0);
  dO2 = vec4f(gain * G.endk, G.wm, G.fm.w, dTurn(G, v));
  dS.col.z = G.fm.y; dS.q.y = dot(G.ct, vec2f(dot(X, G.sd), dot(X, G.up)));
  return o;
}
`;
  const BITW = /* wgsl */ `
//
fn dBit(I: vec4f, lc: u32) -> VOut {
  let b = u32(I.x);
  let A = V[DBIT + b*2u]; let Bq = V[DBIT + b*2u + 1u];
  let G = dSeg(u32(A.x), A.y, 1.0); dS = G;
  let E = V[DCTL + 1u];
  let dist = length(u.eye.xyz - G.p);
  let w = dW(E.y, I.y) * min(E.w, 1.5) * dBits;
  let c = vec2f(cos(A.z), sin(A.z));
  let up = G.sd*c.x + G.up*c.y; let sd = cross(G.T, up);
  let i = lc / 8u; let j = lc % 8u;
  let ph = f32(i) / 4.0 * 3.14159; let th = f32(j) / 8.0 * 6.2831853;
  let q = vec3f(sin(ph)*cos(th), cos(ph), sin(ph)*sin(th));
  let hs = dh3(vec3f(Bq.y*91.0, f32(i), f32(select(j, 0u, i == 0u || i == 4u))));
  let lump = 0.8 + 0.4*hs.x;
  let sz = A.w * w;
  let sc = vec3f(Bq.z, 0.6, 0.85) * sz;
  let ctr = G.p + up * (G.r * 0.95);
  var o: VOut;
  let l = q * sc * lump;
  o.p = ctr + G.T*l.x + up*l.y + sd*l.z;
  let nn = normalize(q / vec3f(Bq.z, 0.6, 0.85) + (hs - 0.5)*0.25);
  o.n = normalize(G.T*nn.x + up*nn.y + sd*nn.z); o.t = G.T;
  dSide = 0.0; dCov = 1.0;
  dO0 = vec4f(c, 1.0, 0.0); dO1 = vec4f(sd, 1.0); dO2 = vec4f(1.0, 0.0, q.y, Bq.x + 1.0 + fract(Bq.y)*0.9);
  return o;
}
fn dAny(cd: u32, inst: u32) -> VOut {
  let I = V[DINS + inst];
  if (cd >= 192u) { return dBit(I, cd - 192u); }
  return dTube(I, cd);
}
`;
  const PIECEW = /* wgsl */ `
fn dAt(f: u32) -> vec3f { return vec3f(FR[f*3u].w, FR[f*3u+1u].w, FR[f*3u+2u].w); }
fn dSd(f: u32) -> vec3f { return vec3f(FR[f*3u].x, FR[f*3u+1u].x, FR[f*3u+2u].x); }
var<private> dSideC: vec2f;
fn dPiece(i: u32) -> VOut {
  dSideC = vec2f(0);
  dO0 = vec4f(0, 0, 0, ${B.coarse}.0); dO1 = vec4f(0); dO2 = vec4f(0);
  if (i < DNV) {
    let C0 = V[i*5u+2u];
    if (C0.w < 0.5 && V[i*5u].w != V[i*5u+1u].w) {
      //
      let A = V[i*5u]; let Bq = V[i*5u+1u];
      let K = dCurve(u32(A.w), C0.z);
      let op = mix(fx_openBed, fx_open, fxAir());
      var p = K.c + (K.sd*A.x + K.up*A.y)*op + K.t*A.z;
      let wm = dMid(p);
      if (wm <= 0.001) { return place(i); }
      let g2 = V[DCTL + 1u].w * wm * dFarG(p);
      let fi = DFM + (i >> 1u) * 2u; let bd = V[fi] * g2; ${BU ? 'var' : 'let'} fm = V[fi + 1u];
      let T0 = normalize(K.t + (K.sd*Bq.z + K.up*C0.y)*op);
      p += K.sd*bd.x + K.up*bd.y;${BU ? ' let gt = dGathAt(u32(A.w), C0.z); p += gt.xyz * wm * min(V[DCTL + 1u].w, 1.0); fm.z = gt.w; fm.x += (fm.z - 0.5) * dFat + dFatAir * fxAir();' : ''}
      let T = normalize(T0 + K.sd*bd.z + K.up*bd.w);
      let r0 = Bq.y * max(0.5, 1.0 + fm.x * min(g2, 1.3));
      p = dGuard(p, K.mid);
      let ev = u.eye.xyz - p; let dist = length(ev); let v = ev / dist;
      var X = cross(T, v); let xl = length(X); X = select(K.sd, X / max(xl, 1e-5), xl > 1e-3);
      let fy = length(vec3f(u.vp[0].y, u.vp[1].y, u.vp[2].y));
      let px = 2.0 * dist / max(fy * u.res.y, 1e-3);
      let r = max(r0, px * fx_minPx * min(1.0, r0 / 0.0009));
      var o: VOut; o.p = p + X * (Bq.x * r) + cross(X, T) * (r0 * 0.5); o.n = X; o.t = T;
      fxSide = Bq.x; fxCov = r0 / r; fxOn = 1.0;
      let L = AH(2u).xyz;
      let turn = clamp(dot(normalize(v - T*dot(v, T) + 1e-5), L) - dot(normalize(v - T0*dot(v, T0) + 1e-5), L), -0.4, 0.4);
      dO2 = vec4f(V[DCTL + 1u].w, wm, fm.w, turn);
      let F = cross(X, T); let sd2 = normalize(K.sd - T*dot(K.sd, T) + 1e-9);
      dO0 = vec4f(dot(sd2, X), dot(sd2, F), dNear(p), ${B.coarse}.0${BU ? ' + (fm.z - 0.5) * 0.8' : ''});
      dSideC = vec2f(fm.y, dot(V[DROW + (i >> 1u)].xy, vec2f(dot(X, K.sd), dot(X, K.up))));
      return o;
    }
    return place(i);
  }
  let e = DEXT + (i - DNV) * 2u; let E0 = V[e]; let E1 = V[e + 1u];
  let PI_ = V[DINS + u32(E1.w)]; let pw = PI_.x;
  var A = V[i*5u]; let Bq = V[i*5u+1u]; let C = V[i*5u+2u];
  let fa = u32(A.w); let fb = u32(Bq.w);
  let a0 = FR[fa*3u]; let a1 = FR[fa*3u+1u]; let a2 = FR[fa*3u+2u]; let b0 = FR[fb*3u]; let b1 = FR[fb*3u+1u]; let b2 = FR[fb*3u+2u];
  let pa = vec3f(a0.w, a1.w, a2.w); let pb = vec3f(b0.w, b1.w, b2.w); let ta = vec3f(a0.z, a1.z, a2.z); let tb = vec3f(b0.z, b1.z, b2.z);
  let s = C.z; let s2 = s*s; let s3 = s2*s;
  var c = (2*s3-3*s2+1)*pa + (s3-2*s2+s)*ta + (-2*s3+3*s2)*pb + (s3-s2)*tb;
  var t = normalize((6*s2-6*s)*pa + (3*s2-4*s+1)*ta + (-6*s2+6*s)*pb + (3*s2-2*s)*tb + 1e-9);
  var sd = mix(vec3f(a0.x,a1.x,a2.x), vec3f(b0.x,b1.x,b2.x), s);
  let w = min(fract(pw) * 1.25, 1.0); let lvl = floor(pw);
  let stiff = PI_.w * w;
  if (stiff > 0.001) {
    //
    let f0 = u32(PI_.y); let stp = u32(PI_.z) / 1000u; let span = u32(PI_.z) % 1000u; let mid = (span / stp / 2u) * stp;
    if (span >= 2u * stp) {
      let p0 = dAt(f0); let pm = dAt(f0 + mid); let p1 = dAt(f0 + span);
      let um = f32(mid) / f32(span); let q = (pm - (1.0-um)*(1.0-um)*p0 - um*um*p1) / (2.0*um*(1.0-um));
      let g = (f32(fa - f0) / f32(stp) + s) / f32(span / stp);
      let arc = (1.0-g)*(1.0-g)*p0 + 2.0*g*(1.0-g)*q + g*g*p1;
      let at = normalize((1.0-g)*(q-p0) + g*(p1-q) + 1e-9);
      var dc = arc - c; let dl = length(dc); if (dl > 0.012) { dc *= 0.012 / dl; }
      c += dc * stiff; t = normalize(mix(t, at, stiff));
      sd = mix(sd, mix(dSd(f0), dSd(f0 + span), g), stiff);
    }
  }
  sd = normalize(sd - t*dot(sd,t) + 1e-9);
  let up = cross(t, sd);
  let L = A.xyz - E1.xyz * (1.0 - w);
  var o: VOut;
  o.p = c + sd*L.x + up*L.y + t*L.z; o.n = normalize(sd*Bq.x + up*Bq.y + t*Bq.z + 1e-9); o.t = t;${
    BU
      ? ` let pm_ = u32(PI_.y) + (u32(PI_.z) % 1000u) / 2u; let gt = dGathAt(pm_, 0.0); let gk_ = w * min(V[DCTL + 1u].w, 1.0);
  let rq = normalize(mix(vec4f(0, 0, 0, 1), V[DSPN + u32(E1.w)], gk_)); let pv = dAt(pm_);
  o.p = pv + dRot(rq, o.p - pv) + gt.xyz * gk_; o.n = dRot(rq, o.n); o.t = dRot(rq, o.t); let gl_ = gt.w;`
      : ''
  }
  o.p = ladleGuard(o.p, mix(pa, pb, s));
  let q = vec4f(o.p, 1); let l = vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); let r2 = dot(l.xz,l.xz);
  let gap = l.y - 2.6077*r2;
  if (r2 < 0.05 && gap < 0.003 && gap > -0.1 && (r2 < 0.0441 || l.y > 0.06)) { o.p += vec3f(u.wok[1].x, u.wok[1].y, u.wok[1].z) * (0.003 - gap); }
  dO0 = vec4f(E0.xyz, lvl${BU ? ' + (gl_ - 0.5) * 0.8' : ''}); dO1 = vec4f(E0.w, 0, 0, w);
  return o;
}
`;
  const COMMONF = /* wgsl */ `
${COLORS_WGSL}
fn dClay(n: vec3f, v: vec3f, ao: f32, cav: f32) -> vec3f {
  let r = normalize(cross(vec3f(0, 1, 0), v) + vec3f(1e-4, 0, 0)); let upv = cross(v, r);
  let l = normalize(-r*0.8 + upv*0.7 + v*0.15);
  let d = max(dot(n, l)*0.85+0.15, 0.0); let f = 0.1 + 0.1*(dot(n, upv)*0.5+0.5);
  let h = pow(max(dot(n, normalize(l+v)), 0.0), 24.0)*0.08;
  return vec3f(0.62, 0.6, 0.57) * dClayK * (f + 0.8*d + h) * mix(0.45, 1.0, ao) * (1.0 - 0.45*cav);
}
fn dShow(col: vec3f, n: vec3f, v: vec3f, ao: f32, cav: f32, lvl: f32) -> vec3f {
  let c = V[DCTL];
  if (c.w < 0.5 && c.z < 0.5) { return col; }
  let ex = AH(0u).w * u.amb2.w / AH(3u).w;
  let k = dClay(n, v, ao, cav);
  if (c.z > 0.5) { return lodColor(u32(lvl + 0.5)) * (0.25 + lum(k)*1.3) / ex; }
  return k / ex;
}
//
var<private> dThruK: vec3f; var<private> dM: f32; var<private> dRunA: f32; var<private> dBrk: f32;
var<private> dFarK: f32;
fn dFarAt(p: vec3f) -> f32 { return dFar * dss(0.0004, 0.001, 1.0 / max(V[DCTL].x / max(length(u.eye.xyz - p), 0.02), 1.0)); }
fn dBroadMat(s0: S, i: VO) -> S {
  var s = s0; dRunA = 0.0; dBrk = 1.0; dFarK = 0.0;
  if (dM <= 0.001) { return s; }
  dRunA = i.c.z; dFarK = dFarAt(i.w);
  let k = min(dM, 1.3) * (1.0 + 0.6*dFarK);
  s.alb *= exp(-fx_absorb * (dRunA - 0.38) * dCollar * k);
  //
  let O = N(vec3f(i.uv.x*55.0, i.q.z*23.0 + fxX*0.12, i.q.z*5.0));
  dBrk = ss(0.5, 0.6, O.r*0.55 + O.a*0.45 + (dRunA-0.4)*0.12);
  fxWet = mix(fxWet, max(fxWet, dRunA*0.6*(1.0-fxChar)) * dBrk, min(k, 1.0));
  fxRun = mix(fxRun, fxRun*0.3, min(k, 1.0));
  return s;
}
`;
  const tube = B.mode === 'tube';
  rep('fn place0(i: u32) -> VOut {', HEAD + 'fn place0(i: u32) -> VOut {');
  rep('@group(1) @binding(0) var nz', SEGW + (tube ? TUBEW + BITW : PIECEW) + '@group(1) @binding(0) var nz');
  rep(
    '@location(12) a4: vec4f };',
    '@location(12) a4: vec4f, @location(13) d0: vec4f, @location(14) d1: vec4f, @location(15) d2: vec4f };',
  );
  const i0 = code.indexOf('@vertex fn vs('),
    i1 = code.indexOf('fn sat(x: f32)');
  if (i0 < 0 || i1 < 0) throw new Error('lodfood shader: no vertex stage');
  const VS = tube
    ? /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> VO {
  let P = dAny(i, n); var o: VO; o.pos = u.vp * vec4f(P.p, 1); o.w = P.p; o.n = P.n; o.t = P.t;
  o.l = vec3f(dSide, dCov, 1.0); o.uv = vec2f(dS.a, dSide*0.0015); o.c = dS.col; o.q = dS.q; o.m = 0u;
  let A = aNode(dS.fa, dS.fa + 1u, dS.g, 0u, dS.p); o.a0 = A.a0; o.a1 = A.a1; o.a2 = A.a2; o.a3 = A.a3; o.a4 = A.a4;
  o.d0 = dO0; o.d1 = dO1; o.d2 = dO2; return o;
}
@vertex fn vpre(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> @builtin(position) @invariant vec4f { return u.vp * vec4f(dAny(i, n).p, 1); }
`
    : /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let P = dPiece(i); var o: VO; o.pos = u.vp * vec4f(P.p, 1); o.w = P.p; o.n = P.n; o.t = P.t; o.l = V[i*5u].xyz; o.uv = V[i*5u+2u].xy;
  if (fxOn > 0.5) { o.l = vec3f(fxSide, fxCov, 1.0); o.uv.y = fxSide*0.0015; } else if (V[i*5u+2u].w < 0.5) { o.l.z = 0.0; }
  o.c = V[i*5u+3u]; o.q = V[i*5u+4u]; if (fxOn > 0.5) { o.c.z = dSideC.x; o.q.y = dSideC.y; } o.m = u32(V[i*5u+2u].w + 0.5);
  let fa = u32(V[i*5u].w);
  if (fa >= 3u && fa < 3u + ALTN) { let A = aNode(fa, u32(V[i*5u+1u].w), V[i*5u+2u].z, o.m, P.p); o.a0 = A.a0; o.a1 = A.a1; o.a2 = A.a2; o.a3 = A.a3; o.a4 = A.a4; }
  o.d0 = dO0; o.d1 = dO1; o.d2 = dO2; return o;
}
@vertex fn vpre(@builtin(vertex_index) i: u32) -> @builtin(position) @invariant vec4f { return u.vp * vec4f(dPiece(i).p, 1); }
`;
  code = code.slice(0, i0) + VS + code.slice(i1);
  const NOODF = /* wgsl */ `
var<private> dC: vec2f; var<private> dR: vec4f; var<private> dN: vec3f; var<private> dWt: f32; var<private> dBase: vec3f;
fn dNoodle(s0: S, i: VO, n0: vec3f, v: vec3f, det: f32) -> S {
  var s = dBroadMat(fxNoodle(s0, i, n0, v, det), i);
  let w = dWt; if (w <= 0.001) { return s; }
  let g = min(i.d2.x, 1.5) * w;
  if (i.d2.w > 0.5) { //
    let k = u32(i.d2.w); let r = fract(i.d2.w);
    var a = vec3f(0.36, 0.2, 0.07); if (k == 2u) { a = vec3f(0.24, 0.04, 0.015); } if (k == 3u) { a = vec3f(0.07, 0.035, 0.018); } if (k == 4u) { a = vec3f(0.10, 0.13, 0.03); }
    s.alb = a * (0.7 + 0.6*r); fxFine = vec3f(1); fxChar = select(0.0, 1.0, k == 3u); fxWet = 0.5; fxRun = 0.3;
    s.n = n0; s.cn = n0; s.trans = s.alb*0.2; dR = vec4f(0.3, 0.6, 0.0, sat(-i.d2.z)*0.8);
    return s;
  }
  let c = dC; let a = i.uv.x; let seed = i.q.z;
  let R = dRelief(a, c, seed, i.q.w, i.c.r); dR = R;
  //
  let T = normalize(i.t); let tg = normalize(cross(T, n0) + 1e-6);
  let sc = dSect(a, atan2(c.y, c.x), seed);
  let sy_ = sc.y*(1.0-0.6*dR.y);
  dN = normalize(dBase - T*clamp((dG.x + sy_*dTwist(seed))*0.0015*g, -1.0, 1.0) - tg*clamp((dG.y + sy_)*g, -0.9, 0.9));
  //
  let sk = dR.y * min(g, 1.0);
  s.alb *= mix(vec3f(1), exp(-fx_absorb*dSauceDark), sk) * (1.0 + 0.15*min(g, 1.0));
  let bk = R.z * min(g, 1.0);
  let cr = ss(0.2, 0.8, 0.5 + 0.5*sin(a*900.0 + c.x*5.0 + seed*40.0));
  s.alb = mix(s.alb, mix(s.alb*vec3f(0.6, 0.42, 0.26), vec3f(0.08, 0.04, 0.02), cr*0.6), bk*0.8);
  fxChar = max(fxChar, bk*cr*0.7);
  fxWet = mix(fxWet, max(fxWet*0.6, sk), w) * (1.0 - bk);
  fxRun = mix(fxRun, max(fxRun, sk*0.7), w);
  s.n = normalize(mix(s.n, dN, w)); s.cn = normalize(mix(s.cn, dN, w));
  s.coat = mix(s.coat, s.coat + sk*0.5, w);
  return s;
}
`;
  const MATF =
    NOODF +
    (tube
      ? ''
      : /* wgsl */ `
var<private> dCv: f32; var<private> dTint: vec3f; var<private> dPw: f32; var<private> dThru: f32;
fn dPieceMat(s0: S, i: VO, n0: vec3f, v: vec3f) -> S {
  var s = fxPiece(s0, i, n0, v);
  let w = dWt; if (w <= 0.001) { return s; }
  let cav = i.d0.x; let ft = i.d0.y; let m = i.m; let sd = i.q.z;
  let code = u32(i.q.w - 10.0 + 0.5); let face = code & 3u; let vr = code >> 2u;
  let fr = fs_frame(n0, i.t);
  let z = sd*7.0 + f32(face)*0.37;
  let A = N(vec3f(i.uv*16.0, z+0.3)); let B = N(vec3f(i.uv*45.0, z+0.8));
  let un = i.q.x; let x = i.q.y;
  let tube = m == 1u || (m == 2u && vr < 2u);
  let ends = max(1.0-ss(0.0, 0.16, un), ss(0.84, 1.0, un));
  let edge = select(max(ss(0.55, 1.0, abs(x)), ends), ends, tube);
  var f = vec2f(160.0, 160.0); var k = 1.0;
  switch m {
    case 4u: { f = vec2f(120.0, 200.0); k = 1.8; }
    case 2u, 6u, 7u: { f = vec2f(30.0, 220.0); k = 1.2; }
    case 5u: { f = vec2f(50.0, 130.0); k = 1.6; }
    case 1u: { k = 0.6; }
    default: {}
  }
  let mp = vec3f(i.uv*f, z); let m0 = N(mp);
  var g = vec2f(N(mp+vec3f(0.03,0,0)).r - m0.r, N(mp+vec3f(0,0.03,0)).r - m0.r) * 6.0 * k * dMicro;
  var tint = vec3f(1); var chr = 0.0; dCv = cav; dPw = 1.0; dThru = 1.0;
  let sp = A.a*0.5 + B.r*0.35 + m0.a*0.15;
  switch m {
    case 4u: {
      //
      let an = 0.6 + fract(sd*7.31)*1.2 + f32(vr)*0.4; let cs = vec2f(cos(an), sin(an));
      let mm = i.uv*1000.0;
      let wa = 1.6*sin(mm.x*0.21 + sd*40.0) + 0.9*sin(mm.y*0.33 + mm.x*0.1 + sd*17.0);
      let pp = dot(mm, cs); let qq = dot(mm, vec2f(-cs.y, cs.x)) + wa;
      let F1 = N(vec3f(pp*0.04, qq*0.12, sd*5.0)); let F2 = N(vec3f(pp*0.07, qq*0.3, sd*3.0+0.5));
      let ph = qq*3.4 + F1.r*14.0 + F2.a*4.0;
      let fib = sat(mix(0.5 + 0.5*sin(ph), F2.r*0.6 + F1.g*0.4, 0.75)*2.2 - 0.6);
      let amt = (1.0 - 0.7*ft) * select(1.0, 0.5, face >= 2u) * dFib * (0.4 + 0.8*F1.a);
      g = g*0.6 - vec2f(-cs.y, cs.x)*cos(ph)*0.35*amt;
      dCv = sat(cav + (0.5-fib)*0.8*amt);
      let fb = mix(0.5, fib, min(amt, 1.0));
      //
      let crust = sat(ft*0.8 + (B.a-0.5)*0.8 + edge*0.35);
      tint = mix(vec3f(0.75, 0.7, 0.68), vec3f(1.35, 1.3, 1.25), fb) * mix(vec3f(1.2, 1.12, 1.1), vec3f(0.62, 0.5, 0.44), crust) * (0.8 + 0.4*m0.r);
      tint = mix(vec3f(1), tint*vec3f(1.0, 0.95, 0.9), dBeef);
      chr = ss(0.64, 0.8, sp + edge*0.1 + ft*0.06)*0.8;
      dPw = 1.3 - 0.6*crust; dThru = 0.4;
    }
    case 5u: {
      //
      let mot = ss(0.3, 0.7, A.r*0.6 + B.a*0.4);
      tint = mix(vec3f(0.8, 0.7, 0.7), vec3f(1.2, 1.4, 1.2), mot);
      if (face == 0u) { tint *= mix(vec3f(1), vec3f(1.2, 1.5, 1.3), ft); chr = ss(0.7, 1.05, ft + (B.r-0.5)*0.6) * ss(0.4, 0.6, A.g)*0.9; }
      else { tint *= vec3f(1.05, 1.3, 1.25); dPw = 0.7; }
      chr = max(chr, ss(0.7, 0.82, sp + edge*0.12));
      tint *= mix(vec3f(1), vec3f(0.75, 0.6, 0.5), edge*0.6);
    }
    case 6u: {
      tint = mix(vec3f(0.85, 0.8, 0.8), vec3f(1.15, 1.35, 1.4), ft) * (0.85 + 0.3*B.r);
      tint *= mix(vec3f(1), vec3f(0.8, 0.55, 0.4), edge*0.7);
      chr = ss(0.7, 0.8, sp + edge*0.14)*0.8;
    }
    case 2u: {
      tint = mix(vec3f(0.9, 0.92, 0.9), vec3f(1.2, 1.18, 1.08), ft) * mix(vec3f(0.8, 0.9, 0.8), vec3f(1.25, 1.1, 0.9), ss(0.3, 0.7, A.r));
      if (tube && face == 1u) { tint *= 0.35; dPw = 0.2; dThru = 0.2; }
      chr = ss(0.66, 0.8, sp + ends*0.16)*0.8; dPw *= 0.6;
    }
    case 3u: { tint = mix(vec3f(0.8), vec3f(1.5, 1.4, 1.2), ft); chr = ss(0.66, 0.8, sp + edge*0.15)*0.8; }
    case 7u: { tint = mix(vec3f(0.9), vec3f(1.15), ft) * mix(vec3f(1), vec3f(0.75, 0.5, 0.3), sat(edge*0.8 + (A.r-0.5))); chr = ss(0.7, 0.82, sp + edge*0.14)*0.7; }
    default: { tint = mix(vec3f(0.9), vec3f(1.15), ft); }
  }
  chr = sat(chr*dChar);
  //
  let soy = sat(cav*0.8 + ss(0.5, 0.7, A.g*0.6 + B.g*0.4)*0.5);
  if (m != 4u) { tint *= mix(vec3f(1), vec3f(0.8, 0.62, 0.45), soy*0.6); }
  tint = mix(tint, tint*vec3f(0.6, 0.4, 0.25), ss(0.0, 0.5, chr));
  dTint = mix(tint, vec3f(0.12, 0.08, 0.06), ss(0.4, 1.0, chr));
  dPw *= (1.0 - 0.8*chr) * (0.6 + 0.8*soy);
  dN = fs_bump(n0, fr, g);
  s.n = normalize(mix(s.n, normalize(mix(dN, s.n, 0.2)), w));
  s.cn = normalize(mix(s.cn, normalize(mix(dN, s.cn, 0.25)), w));
  return s;
}
`);
  rep('fn foodMat(', COMMONF + MATF + 'fn foodMat(');
  rep(
    'if (i.l.z > 0.5) { return fxNoodle(s0, i, n0, v, det); }',
    'if (i.l.z > 0.5) { return dNoodle(s0, i, n0, v, det); }',
  );
  rep(
    'var fxN = n0;',
    'var fxN = n0; dThruK = vec3f(1); dM = i.d2.y * V[DCTL + 1u].w; dRunA = 0.0; dBrk = 1.0; dWt = i.d1.w; dR = vec4f(0); dN = n0; dBase = n0; dC = vec2f(1, 0);' +
      (tube ? '' : ' dCv = i.d0.x; dTint = vec3f(1); dPw = 1.0; dThru = 1.0;'),
  );
  rep(
    'if (i.m == 0u && i.l.z > 0.5) { let T = normalize(i.t); let X = normalize(i.n - T*dot(i.n, T));',
    (tube ? 'if (i.d1.w > 0.5) { dWt = 1.0; }\n  ' : '') +
      'if (i.m == 0u && i.l.z > 0.5) { let T = normalize(i.t); let X0 = ' +
      (tube ? 'i.d1.xyz' : 'i.n') +
      '; let X = normalize(X0 - T*dot(X0, T));',
  );
  rep(
    'fxN = normalize(X*x*0.35 + F); }',
    `fxN = normalize(X*x*0.35 + F);
    if (${tube ? 'i.d1.w < 0.5' : 'true'}) {
      dWt = i.d0.z;
      if (dWt > 0.001) {
        let cx = clamp(i.l.x, -1.0, 1.0); let cy = sqrt(max(0.0, 1.0 - cx*cx));
        let gn = normalize(X*cx + F*cy);
        let s2 = normalize(i.d0.xy + 1e-5);
        //
        dC = vec2f(cx*s2.x + cy*s2.y, cx*s2.y - cy*s2.x);
        dBase = gn;
        n0 = normalize(mix(n0, gn, dWt)); fxN = normalize(mix(fxN, normalize(gn + F*0.6), dWt));
      }
    } }`,
  );
  if (!tube)
    rep(
      'if (i.q.w > 9.5) { return fxPiece(fs_piece(s0, i, n0, v, det), i, n0, v); }',
      'if (i.q.w > 9.5) { return dPieceMat(fs_piece(s0, i, n0, v, det), i, n0, v); }',
    );
  const NPOST = /* wgsl */ `
if (dWt > 0.001 && noodle) {
  let Ls = AH(2u).xyz; let g = min(i.d2.x, 1.2) * dWt;
  //
  let rel = dot(dN, Ls) - dot(dBase, Ls);
  let fm = clamp(1.0 + rel*1.8*dForm, 0.5, 1.7);
  let cv = mix(vec3f(1), vec3f(0.5, 0.4, 0.33), sat(dR.w*dCav*g));
  //
  let rd2 = mix(vec3f(0.52, 0.46, 0.4), vec3f(1.32, 1.32, 1.3), sat(dot(dBase, Ls)*0.8 + 0.4));
  body *= mix(1.0, fm, min(g, 1.0)) * cv * mix(vec3f(1), rd2, dRound*dWt) * mix(1.0, dGain, dWt);
  let T = normalize(i.t);
  let hv = normalize(v + normalize(i.a2.xyz + vec3f(0, 1e-4, 0)));
  let hv2 = normalize(v + normalize(Ls + v*0.6));
  let sp = aLobe(dN, hv, dOilW) + 0.6*aLobe(dN, hv2, dOilW*1.2);
  let wet = (0.1 + 0.6*dBrk + dR.y) * (1.0 - dR.z) * (1.0 - fxChar) * (1.0 - 0.6*sat(i.d2.z));
  let op = sat(1.2 - dp) * mix(0.4, 1.0, ao);
  fxAdd += aCeil(mix(g_sheenCol(), g_sheenCol()*albN, 0.5) * sp * wet * dOil * op * mix(1.0, 0.7, air), 1.8) * min(g, 1.0);
}
`;
  const POST =
    NPOST +
    (tube
      ? ''
      : /* wgsl */ `
if (dWt > 0.001 && !noodle) {
  let Ls = normalize(AH(2u).xyz + v*0.25);
  let fm2 = sat(dot(dN, Ls)*0.8 + 0.4);
  let fk = dFarAt(i.w);
  let cv = mix(vec3f(1), vec3f(0.35, 0.26, 0.2), sat(dCv*dPCav*(1.0+0.6*fk)));
  let tn = mix(vec3f(1), dTint, dPFeat);
  let sh = cv * max(vec3f(0.2), mix(vec3f(1), mix(vec3f(0.5, 0.45, 0.42), vec3f(1.5, 1.45, 1.4), fm2), dPForm*(1.0+0.8*fk))) * dPGain*(1.0+0.15*fk);
  body *= mix(vec3f(1), sh * tn, dWt);
  dThruK = mix(vec3f(1), tn * mix(vec3f(1), cv, 0.7) * dThru, dWt);
  fxAdd *= dThruK;
  let hv = normalize(v + normalize(i.a2.xyz + vec3f(0, 1e-4, 0)));
  let hv2 = normalize(v + normalize(AH(2u).xyz + v*0.5));
  let O2 = N(vec3f(i.uv*70.0, i.q.z*11.0));
  let wet2 = ss(0.48, 0.62, O2.r*0.6 + O2.a*0.4);
  let cn3 = normalize(s.cn);
  let sp = aLobe(cn3, hv, 0.14) + 0.7*aLobe(cn3, hv2, 0.16);
  gloss *= mix(1.0, dPGloss * select(1.0, 0.6, i.m == 2u || i.m == 3u), dWt);
  fxAdd += aCeil(mix(g_sheenCol(), g_sheenCol()*albN, 0.3) * sp * wet2 * dPw * dPOil * mix(0.5, 1.0, ao), 1.6) * dWt;
}
`);
  const BROAD = /* wgsl */ `
if (dM > 0.001 && noodle) {
  let Ls = AH(2u).xyz; let k = min(dM, 1.3); let k1 = min(k, 1.0); let kf = k * (1.0 + dFarK);
  //
  let bend = i.d2.w;
  let x2 = fxX*fxX;
  //
  let press = sat(i.d2.z) * sat(0.35 + 1.3*fxX*i.q.y);
  let sep = mix(vec3f(1), vec3f(0.3, 0.25, 0.2), sat((press*0.9 + x2*x2*0.75 + x2*0.5*dFarK)*dSep*kf));
  dThruK = sep;
  body *= max(0.3, 1.0 + bend*1.6*dMForm*kf) * sep * mix(1.0, dMGain*(1.0+0.3*dSep)*(1.0+0.25*dFarK), k1);
  //
  let ov = vox(i.w + (v + Ls)*0.007) * 2.0 * u.voxs.x;
  body *= mix(vec3f(1), mix(vec3f(0.42, 0.38, 0.34)*(1.0-0.5*dFarK), vec3f(1.15, 1.17, 1.2)*(1.0+0.2*dFarK), exp(-ov*0.05)), min(dMGap*k, 1.0));
  let gk = mix(1.0, mix(1.0-dBreak, dMOil*(1.0+0.5*dFarK), dBrk) * (1.0 - 0.7*press), k1);
  fxAdd *= gk; gloss *= gk;
}
`;
  rep('  if (noodle) { gloss = aCeil(', BROAD + POST + '  if (noodle) { gloss = aCeil(');
  rep('var fxT = through * expo;', 'var fxT = through * expo * dThruK;');
  if (BU) {
    rep(
      'let dp = mix(max(deep, (1.0 - hgt) * 0.9), deep, air);',
      'let dp = mix(mix(max(deep, (1.0 - hgt) * 0.9), deep, air), 0.3, dCalm * dMid(p));',
    );
    rep(
      'let expo = mix(g_bed(), g_air(), air) * dodge;',
      'let expo = mix(g_bed(), g_air(), air) * mix(dodge, 1.0, dCalm * dMid(p));',
    );
    rep(
      'let o = body * fxFine + fxT + fire * g_fire() + warm + fxG;',
      `
var o = body * fxFine + fxT + fire * g_fire() + warm + fxG;
{
  let lit2 = dss(dL0, dL1, (i.d0.w - round(i.d0.w)) / 0.8 + 0.5);
  let bk2 = dFold * min(V[DCTL + 1u].w, 1.0) * select(dWt * dFoldP, min(dM, 1.0), noodle);
  let bl = mix(vec3f(dLo, dLo*0.82, dLo*0.7), vec3f(dHi, dHi*dHiG, dHi*dHiB), lit2) * mix(dFoldG, dFoldGAir, air);
  let o2 = o * mix(vec3f(1), bl, bk2);
  //
  let l0 = lum(o) + 1e-5; let l1 = lum(o2) + 1e-5;
  let top = max(l0, g_ceil() * dTop);
  let l2 = select(l1, top + (l1 - top) / (1.0 + (l1 - top) / top * 1.5), l1 > top);
  o = o2 * (l2 / l1);
  o = mix(o, aSat(o, dSat), bk2 * air);
}
`,
    );
  }
  rep(
    '  return vec4f(col, 1);\n}',
    `  col = dShow(col, ${tube ? 'normalize(mix(n0, dN, dWt))' : 'select(n0, normalize(mix(n0, dN, dWt)), i.m == 0u)'}, v, ao, ${tube ? 'dR.w*0.5' : 'select(dCv*dWt*0.7, dR.w*0.5, i.m == 0u)'}, i.d0.w);\n  return vec4f(col, 1);\n}`,
  );
  return code;
}
