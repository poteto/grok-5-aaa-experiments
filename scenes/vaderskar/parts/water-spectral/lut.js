export const MODEL = { hz: 0.35, hw: 0.75, floor: 0.05, sky0: 0.32, bnc: 0.3, bounce: 1.0, minC: 0.012 };
export const LUT_N = 48,
  SIG_MAX = 0.4;

export const fres = (c) => {
  c = Math.min(1, Math.max(1e-3, c));
  return 0.0204 + 0.9796 * Math.exp(-5.15 * c) * (1 - c);
};
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const cdf = (x) => 1 / (1 + Math.exp(-1.702 * Math.min(20, Math.max(-20, x))));
const icdf = (u) => {
  u = Math.min(0.9999, Math.max(1e-4, u));
  return Math.log(u / (1 - u)) / 1.702;
};
export const skyG = (ry, M = MODEL) => (M.sky0 + 0.15) / (M.sky0 + Math.max(ry, 0.02));

export function meanF(mu, sig) {
  const vx = Math.sqrt(Math.max(0, 1 - mu * mu));
  let W = 0,
    R = 0;
  for (let i = 0; i < 40; i++) {
    const a = -3.5 + (7 * (i + 0.5)) / 40,
      s = a * sig,
      l = Math.hypot(s, 1),
      c = (mu - s * vx) / l;
    if (c <= 0) continue;
    const w = Math.exp(-0.5 * a * a) * c * l;
    W += w;
    R += w * fres(c);
  }
  return W > 0 ? R / W : fres(mu);
}
export const second = (sigS, M = MODEL) => meanF(Math.max(sigS * 0.8, 0.03), sigS) * M.bounce * skyG(M.bnc, M);

export function facet(a, mu, vx, hz, hw, f2, M = MODEL) {
  const i2 = 1 / (1 + a * a),
    d = mu - a * vx;
  const F = fres(Math.max(d * Math.sqrt(i2), M.minC));
  const ry = -mu + 2 * Math.max(d, M.minC) * i2;
  const e = sm(hz - hw, hz + hw, ry);
  const dir = F * e * skyG(ry, M);
  return [dir + F * (1 - e) * f2, dir * Math.max(ry, 0), dir, F];
}
export const NODES = 4;
export function facets(a, sig, mu, vx, sigS, f2, M = MODEL, nodes = NODES) {
  const hz = M.hz * sigS,
    hw = M.hw * sigS;
  const umax = cdf((mu / Math.max(vx, 1e-3) - a) / sig);
  if (umax < 0.002) return facet(mu / Math.max(vx, 1e-3) - M.minC, mu, vx, hz, hw, f2, M);
  const acc = [0, 0, 0, 0];
  let W = 0;
  const hw2 = hw + (sig * 2.4) / nodes;
  for (let i = 0; i < nodes; i++) {
    const s = a + icdf((umax * (i + 0.5)) / nodes) * sig,
      w = Math.max(mu - s * vx, 1e-4);
    const r = facet(s, mu, vx, hz, hw2, f2, M);
    for (let k = 0; k < 4; k++) acc[k] += w * r[k];
    W += w;
  }
  return acc.map((v) => v / W);
}

export function bakeLUT(M = MODEL) {
  const n = LUT_N,
    out = new Float32Array(n * n * 8);
  for (let y = 0; y < n; y++) {
    const sig = Math.max(0.004, (y / (n - 1)) ** 1.5 * SIG_MAX),
      sigS = Math.max(sig, M.floor),
      f2 = second(sigS, M);
    for (let x = 0; x < n; x++) {
      const u = x / (n - 1),
        mu = Math.max(0.004, u * u),
        vx = Math.sqrt(1 - mu * mu);
      const r = facets(0, sig, mu, vx, sigS, f2, M);
      let W = 0,
        e1 = 0,
        e2 = 0;
      for (let i = 0; i < 32; i++) {
        const a = -3.2 + (6.4 * (i + 0.5)) / 32,
          s = a * sig,
          i2 = 1 / (1 + s * s),
          d = mu - s * vx;
        if (d <= 0) continue;
        const w = Math.exp(-0.5 * a * a) * d * fres(d * Math.sqrt(i2));
        const el = Math.asin(mu) - 2 * Math.atan(s);
        W += w;
        e1 += w * el;
        e2 += w * el * el;
      }
      const m = W > 0 ? e1 / W : Math.asin(mu);
      const k = (y * n + x) * 4,
        k1 = k + n * n * 4;
      out[k] = r[0];
      out[k + 1] = r[1] / Math.max(r[2], 1e-9);
      out[k + 2] = r[2] / Math.max(r[0], 1e-9);
      out[k + 3] = r[3];
      out[k1] = f2;
      out[k1 + 1] = W > 0 ? Math.sqrt(Math.max(0, e2 / W - m * m)) : 0.01;
      out[k1 + 2] = m;
      out[k1 + 3] = 0;
    }
  }
  return out;
}

const f = (v) => (+v).toFixed(5);
export const modelWGSL = (M = MODEL) => /* wgsl */ `
const M_HZ = ${f(M.hz)}; const M_HW = ${f(M.hw)}; const M_FLOOR = ${f(M.floor)}; const M_SKY0 = ${f(M.sky0)}; const M_MINC = ${f(M.minC)};
fn fres(c0: f32) -> f32 { let c = clamp(c0, 1e-3, 1.0); return 0.0204 + 0.9796 * exp(-5.15 * c) * (1.0 - c); }
fn cdf(x: f32) -> f32 { return 1.0 / (1.0 + exp(-1.702 * clamp(x, -20.0, 20.0))); }
fn icdf(u0: f32) -> f32 { let u = clamp(u0, 1e-4, 0.9999); return log(u / (1.0 - u)) / 1.702; }
fn skyG(ry: f32) -> f32 { return (M_SKY0 + 0.15) / (M_SKY0 + max(ry, 0.02)); }
fn facet(a: f32, mu: f32, vx: f32, hz: f32, hw: f32, f2: f32) -> vec4f {
  let i2 = 1.0 / (1.0 + a * a); let d = mu - a * vx;
  let F = fres(max(d * sqrt(i2), M_MINC));
  let ry = -mu + 2.0 * max(d, M_MINC) * i2;
  let e = smoothstep(hz - hw, hz + hw, ry);
  let dir = F * e * skyG(ry);
  return vec4f(dir + F * (1.0 - e) * f2, dir * max(ry, 0.0), dir, F);
}
fn facets(a: f32, sig: f32, mu: f32, vx: f32, hz: f32, hw: f32, f2: f32) -> vec4f {
  let lim = mu / max(vx, 1e-3);
  let umax = cdf((lim - a) / sig);
  if (umax < 0.002) { return facet(lim - M_MINC, mu, vx, hz, hw, f2); }
  var acc = vec4f(0.0); var W = 0.0;
  let hw2 = hw + sig * ${f(2.4 / NODES)};
  for (var i = 0; i < ${NODES}; i++) {
    let s = a + icdf(umax * (f32(i) + 0.5) / ${f(NODES)}) * sig;
    let w = max(mu - s * vx, 1e-4);
    acc += w * facet(s, mu, vx, hz, hw2, f2); W += w;
  }
  return acc / W;
}
`;
