export const LEVELS = [
  [4, 8],
  [3, 6],
  [2, 5],
  [2, 4],
];

export const LEAN = [
  [4, 8],
  [3, 6],
  [3, 5],
  [2, 4],
];
export const CODE = 1024,
  STEP = 256;

export function template([S, N], l) {
  const I = [],
    W = N + 1;
  for (let i = 0; i < S; i++)
    for (let j = 0; j < N; j++) {
      const a = CODE + l * STEP + i * W + j,
        b = a + 1,
        c = a + W,
        d = b + W;
      I.push(a, b, d, a, d, c);
    }
  return I;
}
export const LOOK = { wFlat: 0.16, wSquare: 0.06, wPinch: 0.1, wSeam: 0.06, wMix: 0.6, wFillet: 0.5, wWrap: 2.05 };

const lit = (x) => {
  const t = String(+(+x).toFixed(6));
  return /[.e]/.test(t) ? t : t + '.0';
};

export function patchTube(code, X, look = {}) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('dense wok shader: missing ' + a);
    code = code.replace(a, () => b);
  };
  const L = { ...LOOK, ...look };
  const FORM = /* wgsl */ `
${Object.entries(L)
  .map(([k, v]) => `const ${k} = ${lit(v)};`)
  .join('\n')}
const WXC = ${X.ctl}u; const WXI = ${X.ins}u;
fn wH(x: f32) -> f32 {
  var h = u32(i32(x) + 65536) * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  h = (h >> 22u) ^ h; return f32(h & 65535u) / 65535.0;
}
fn wN(x: f32, s: f32) -> f32 {
  let i = floor(x); let f = x - i; let o = i + floor(s * 4093.0) * 131.0;
  return mix(wH(o), wH(o + 1.0), f * f * (3.0 - 2.0 * f));
}
//
struct WAt { tw: f32, fl: f32, sq: f32, th: f32, seam: f32, lobe: f32, ph: f32, pinch: f32 };
fn wAt(a: f32, seed: f32) -> WAt {
  var o: WAt;
  let k = floor(seed * 9973.0) * 7.0;
  let h0 = wH(k); let h1 = wH(k + 1.0); let h2 = wH(k + 2.0); let h3 = wH(k + 3.0); let h4 = wH(k + 4.0);
  //
  let flatZ = dss(0.35, 0.85, wN(a * 18.0, seed));
  let pc = a / 0.05 + h2 * 9.0; let pi = floor(pc); let pf = pc - pi;
  let ph0 = wH(pi * 3.0 + k * 17.0);
  let pd = (pf - (0.3 + 0.4 * fract(ph0 * 7.3))) * 0.05 / 0.006;
  let pinch = select(0.0, exp(-pd * pd), ph0 < 0.38);
  o.pinch = pinch;
  let dir = select(-1.0, 1.0, h1 > 0.5);
  o.tw = h0 * 6.2832 + dir * (a * (15.0 + 30.0 * h3)) + 1.0 * wN(a * 14.0, seed + 0.31);
  o.fl = wFlat * (0.2 + 0.5 * h4 + 0.8 * flatZ) * (1.0 - 0.6 * pinch);
  o.sq = wSquare * (0.3 + 1.3 * fract(h0 * 13.7)) * (1.0 - 0.5 * flatZ);
  o.th = (wN(a * 40.0, seed + 0.57) - 0.5) * 0.24 - pinch * wPinch + 0.06 * flatZ;
  o.seam = wSeam * dss(0.5, 0.85, wN(a * 25.0, seed + 0.77)) * (0.5 + h2);
  o.lobe = 0.05 + 0.07 * h1; o.ph = h3 * 6.28 + a * 30.0;
  return o;
}
//
fn wSec(A: WAt, an: f32) -> vec2f {
  let t = an - A.tw;
  let c2 = cos(2.0 * t);
  //
  let e = 1.0 + A.fl;
  let ell = 1.0 / sqrt((1.0 + c2) * 0.5 / (e * e) + (1.0 - c2) * 0.5 * e * e);
  let sq = -A.sq * cos(4.0 * t);
  let lb = A.lobe * cos(t + A.ph) + 0.5 * A.lobe * cos(3.0 * t - A.ph * 1.7);
  //
  let sd = sin(t);
  let sm = exp(-(cos(t) * cos(t)) * 9.0) * step(0.0, sd) * A.seam;
  return vec2f((ell + sq + lb - sm) * (1.0 + A.th), clamp(sm * 5.0 + A.pinch * 0.8, 0.0, 1.0));
}
`;
  rep('fn place0(i: u32) -> VOut {', FORM + 'fn place0(i: u32) -> VOut {');
  rep(
    'let bd = mix(V[fi], V[fi + 2u], f) * g2;',
    `
var bd = mix(V[fi], V[fi + 2u], f);
if (V[DCTL + 2u].w > 0.5) {
  let b0 = V[fi].xy; let b1 = V[fi + 2u].xy; var bm = b0 * 2.0 - b1; var bn = b1 * 2.0 - b0;
  if ((f0 & 5u) == 0u) { bm = V[fi - 2u].xy; } if ((f1 & 10u) == 0u) { bn = V[fi + 4u].xy; }
  let n0 = (b1 - bm) * 0.5; let n1 = (bn - b0) * 0.5;
  let cv = (2*t3-3*t2+1)*b0 + (t3-2*t2+f)*n0 + (-2*t3+3*t2)*b1 + (t3-t2)*n1;
  bd = vec4f(mix(bd.xy, cv, V[WXC].x), bd.zw);
}
bd *= g2;
`,
  );
  const lv = [...LEVELS, ...LEAN].map(([S, N], i) => `if (lvl == ${i}u) { S = ${S}u; NS = ${N}u; }`).join(' ');
  const TUBE = /* wgsl */ `
fn wTube(I: vec4f, cd: u32) -> VOut {
  let r0 = u32(I.x); let lvl = (cd - ${CODE}u) / ${STEP}u; let lc = (cd - ${CODE}u) % ${STEP}u;
  var S = 1u; var NS = 6u; ${lv}
  let f = f32(lc / (NS + 1u)) / f32(S); let j = lc % (NS + 1u);
  let E = V[DCTL + 1u]; let C0 = V[WXC]; let C1 = V[WXC + 1u];
  let q = mix(I.y, I.z, f);
  let w = dW(C1.w, q); let w2 = dW(C1.z, q); let w1 = dW(C1.y, q); let w0 = dW(C1.x, q);
  let G = dSeg(r0, f, w);
  let seed = G.q.z;
  let kf = C0.x * G.endk;
  dS = G;
  let ev = u.eye.xyz - G.p; let dist = length(ev); let v = ev / dist;
  var X = cross(G.T, v); let xl = length(X); X = select(G.sd, X / max(xl, 1e-5), xl > 1e-3);
  let F = cross(X, G.T);
  let sx = f32(j) / f32(NS) * 2.0 - 1.0;
  let th = sx * mix(1.92, wWrap, kf);
  let cx = sin(th); let cy = cos(th);
  let dir = X*cx + F*cy;
  let c = vec2f(dot(dir, G.sd), dot(dir, G.up));
  let an = atan2(c.y, c.x);
  let gain = E.w;
  let R = dRelief(G.a, c, seed, G.q.w, G.col.r);
  let amt = gain * mix(0.35, mix(0.7, 1.0, w1), w2) * G.endk;
  let cl = length(G.ct); var fil = 0.0; var pr = 0.0;
  if (cl > 0.01) { let dd = dot(c, G.ct / cl); let k = min(cl, 1.0) * min(gain, 1.2);
    pr = dss(0.5, 1.0, dd) * k * dPress; fil = dss(0.0, 0.5, dd) * (1.0 - dss(0.6, 0.95, dd)) * k;
  }
  let A = wAt(G.a, seed);
  let sec = wSec(A, an).x;
  let amt1 = gain * mix(0.6, 1.0, w2) * G.endk;
  let rk0 = 1.0 + (dSect(G.a, an, seed).x + R.x) * amt * (1.0 - pr*2.0) + fil * dFillet - pr;
  let rk1 = 1.0 + ((sec - 1.0) * amt1 + R.x * amt * 0.6) * (1.0 - pr*2.0) + fil * wFillet - pr;
  let rk = mix(rk0, rk1, C0.x * wMix);
  let fy = length(vec3f(u.vp[0].y, u.vp[1].y, u.vp[2].y));
  let px = 2.0 * dist / max(fy * u.res.y, 1e-3);
  let rr = max(G.r, px * fx_minPx * min(1.0, G.r / 0.0009));
  let flat = G.p + X * (clamp(cx, -1.0, 1.0) * rr) + F * (G.r * 0.5);
  let full = G.p + dir * (max(G.r, rr * 0.9) * max(rk, 0.4));
  var o: VOut;
  o.p = mix(flat, full, w);
  o.n = dir; o.t = G.T;
  dSide = clamp(cx, -1.0, 1.0); dCov = G.r / rr;
  dO0 = vec4f(dot(G.sd, X), dot(G.sd, F), dNear(G.p), f32(max(i32(lvl & 3u) - 1, 0)) + (G.fm.z - 0.5) * 0.8);
  dO1 = vec4f(X, -0.01 - 0.2 * amt1 * w * select(0.0, 1.0, C0.x > 0.001));
  dO2 = vec4f(gain * G.endk, G.wm, G.fm.w, dTurn(G, v));
  dS.col.z = G.fm.y; dS.q.y = dot(G.ct, vec2f(dot(X, G.sd), dot(X, G.up)));
  return o;
}
fn dAny(cd: u32, inst: u32) -> VOut {
  if (cd < ${CODE}u) { return dAny0(cd, inst); }
  let I = V[WXI + inst];
  return wTube(I, cd);
}
`;
  rep('fn dAny(cd: u32, inst: u32) -> VOut {', 'fn dAny0(cd: u32, inst: u32) -> VOut {');
  rep('let I = V[DINS + inst];', 'let I = V[select(DINS, WXI, V[DCTL + 2u].w > 0.5) + inst];');
  rep('@group(1) @binding(0) var nz', TUBE + '@group(1) @binding(0) var nz');
  rep('var<private> dC: vec2f;', 'var<private> wAmp: f32;\nvar<private> dC: vec2f;');
  rep('var fxN = n0;', 'var fxN = n0; wAmp = max(0.0, (-i.d1.w - 0.01) * 5.0); ');
  rep(
    'dC = vec2f(cx*s2.x + cy*s2.y, cx*s2.y - cy*s2.x);\n        dBase = gn;',
    `dC = vec2f(cx*s2.x + cy*s2.y, cx*s2.y - cy*s2.x);
        dBase = gn;
        if (wAmp > 0.001) { let tn = normalize(i.n - T*dot(i.n, T) + 1e-6); let tx = dot(tn, X); let ty = dot(tn, F);
          dC = normalize(mix(dC, vec2f(tx*s2.x + ty*s2.y, tx*s2.y - ty*s2.x), V[WXC].x) + 1e-5);
          dBase = normalize(mix(gn, tn, V[WXC].x));
}
`,
  );
  rep(
    'dN = normalize(dBase - T*clamp((dG.x + sy_*dTwist(seed))*0.0015*g, -1.0, 1.0) - tg*clamp((dG.y + sy_)*g, -0.9, 0.9));',
    `dN = normalize(dBase - T*clamp((dG.x + sy_*dTwist(seed))*0.0015*g, -1.0, 1.0) - tg*clamp((dG.y + sy_)*g, -0.9, 0.9));
  if (wAmp > 0.001) {
    let an = atan2(c.y, c.x); let Aw = wAt(a, seed); let s0w = wSec(Aw, an);
    let da = 0.12; let sr = (wSec(Aw, an + da).x - s0w.x) / da / max(s0w.x, 0.5);
    dN = normalize(dN - tg*clamp(sr*wAmp*g, -1.0, 1.0)*wMix*V[WXC].x);
    s.alb *= 1.0 - 0.2 * s0w.y * wAmp * V[WXC].x;
  }`,
  );
  return code;
}
