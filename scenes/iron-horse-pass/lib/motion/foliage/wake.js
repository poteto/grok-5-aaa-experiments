//
//
//
//
//
import { makeSlip, slipMean, slipPush } from './field.js';

export const WAKE = {
  on: true,
  //
  gain: 3,
  //
  //
  grass: { f: 1.0, zeta: 0.45, flex: 0.6, limit: 0.75 },
  shrub: { f: 1.2, zeta: 0.42, flex: 0.5, limit: 0.65 },
  //
  a0: -12,
  da: 0.5,
  tail: 60,
  d0: 0.4,
  dd: 0.5,
  nd: 12,
  //
  ground: 0.5,
  flutter: 0.08,
  vary: 0.3,
  sheen: 0.2,
  calm: 0.3,
  //
  s: -63,
  start: 13.42,
  len: 2.3,
  eye: [1.6, 5.6, 1.05],
  aim: [-1.0, 0.5, 1.6],
  fov: 54,
  focus: 3.4,
};

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const equil = (P, u) => P.limit * Math.tanh((P.flex / P.limit) * Math.pow(Math.max(u, 0) / 7, 1.6));

/*                                                                                    */
export function coreAir(S, a, d, v, out = [0, 0]) {
  const u = slipMean(S, a, d),
    tail = a - S.len;
  let p = u < 1e-3 ? 0 : slipPush(S, a, d);
  if (u >= 1e-3 && tail > 0 && tail < 20) p -= 0.12 * Math.exp(-tail / 8) * Math.exp(-d / 2.5);
  out[0] = u * v;
  out[1] = p * v;
  return out;
}

export function solveWake(desc, vref, W = WAKE) {
  const S = makeSlip(desc),
    na = Math.ceil((S.len + W.tail - W.a0) / W.da) + 1,
    nd = W.nd,
    H = 4;
  const D = new Float32Array((H + na * nd) * 4);
  D.set([W.a0, 1 / W.da, na, vref, W.d0, 1 / W.dd, nd, S.halfw, W.ground, W.calm, W.flutter, W.vary, W.sheen, 1, 0, 0]);
  const sub = 6,
    dt = W.da / vref / sub,
    q = [0, 0];
  for (let j = 0; j < nd; j++) {
    const d = W.d0 + j * W.dd,
      edge = 1 - smooth(nd - 4, nd - 1, j);
    [W.grass, W.shrub].forEach((P, k) => {
      const w = TAU * P.f,
        w2 = w * w,
        c = 2 * P.zeta * w;
      let x = 0,
        o = 0,
        vx = 0,
        vo = 0;
      for (let i = 0; i < na; i++) {
        for (let m = 1; m <= sub; m++) {
          coreAir(S, W.a0 + (i - 1 + m / sub) * W.da, d, vref * W.gain, q);
          const u = Math.hypot(q[0], q[1]),
            b = u > 1e-4 ? equil(P, u) / u : 0;
          vx += (w2 * (q[0] * b - x) - c * vx) * dt;
          vo += (w2 * (q[1] * b - o) - c * vo) * dt;
          x += vx * dt;
          o += vo * dt;
        }
        const f = edge * (1 - smooth(na - 40, na - 1, i)),
          idx = (H + i * nd + j) * 4 + 2 * k;
        D[idx] = x * f;
        D[idx + 1] = o * f;
      }
    });
  }
  return { D, H, S, na, nd, vref, W };
}
export const speedK = (v, vref) => Math.pow(clamp(v / vref, 0, 2), 1.2);
/*                            */
export function wakeAt(T, a, lat, v, k = 0) {
  const { D, H, W, na, nd } = T,
    fa = (a - W.a0) / W.da;
  if (fa < 0 || fa >= na - 1) return [0, 0];
  const fd = clamp((Math.abs(lat) - T.S.halfw - W.d0) / W.dd, 0, nd - 1.001),
    i = fa | 0,
    j = fd | 0,
    g = speedK(v, T.vref);
  const at = (ii, jj, c) => D[(H + ii * nd + jj) * 4 + 2 * k + c],
    L = (c) => {
      const r0 = at(i, j, c) * (1 - fd + j) + at(i, j + 1, c) * (fd - j),
        r1 = at(i + 1, j, c) * (1 - fd + j) + at(i + 1, j + 1, c) * (fd - j);
      return (r0 * (1 - fa + i) + r1 * (fa - i)) * g;
    };
  return [L(0), L(1)];
}

export const WAKE_BUF = `@group(1) @binding(10) var<storage, read> wkBuf: array<vec4f>;\n`;
//
export const WAKE_WGSL =
  WAKE_BUF +
  /*wgsl*/ `
// Bend per metre in world xz; z of the result is 1 inside the reach of the wake.
fn wkAt(p: vec3f, t: f32, shrub: f32) -> vec3f {
  let g = folD(3u); let g2 = folD(4u); let c = (p.xz - g.xy) * g.z;
  if (g.w == 0.0 || any(c < vec2f(0.0)) || c.x >= g.w - 1.0 || c.y >= g2.x - 1.0) { return vec3f(0.0); }
  let ci = floor(c); let nx = u32(g.w);
  let sl = folBil(u32(g2.y) + u32(ci.y) * nx + u32(ci.x), nx, c.x - ci.x, c.y - ci.y);
  let A = wkBuf[0]; let B = wkBuf[1]; let al = abs(sl.y);
  let fd = clamp((al - B.w - B.x) * B.y, 0.0, B.z - 1.001);
  if ((al - B.w - B.x) * B.y > B.z - 1.0 || p.y - sl.z < -4.0 || p.y - sl.z > 5.0) { return vec3f(0.0); }
  let tl = folD(1u); let ft = clamp((t - tl.x) * tl.y, 0.0, tl.z - 1.001); let ti = u32(tl.w) + u32(ft); let tr = mix(folD(ti).xy, folD(ti + 1u).xy, fract(ft));
  let fa = (tr.x - sl.x - A.x) * A.y; if (fa < 0.0 || fa >= A.z - 1.0) { return vec3f(0.0, 0.0, 1.0); }
  let nd = u32(B.z); let o = 4u + u32(fa) * nd + u32(fd);
  let w = mix(mix(wkBuf[o], wkBuf[o + 1u], fract(fd)), mix(wkBuf[o + nd], wkBuf[o + nd + 1u], fract(fd)), fract(fa));
  let r = mix(w.xy, w.zw, shrub) * (pow(clamp(tr.y / A.w, 0.0, 2.0) + 1e-6, 1.2) * wkBuf[3].y * folD(0u).z);
  let tk = folD(7u); let fw = folD(u32(folD(6u).z) + u32(clamp(floor((sl.x - tk.x) * tk.y + 0.5), 0.0, tk.z - 1.0))).xy;
  let sg = select(1.0, -1.0, sl.y < 0.0);
  return vec3f(fw * r.x + vec2f(-fw.y, fw.x) * (r.y * sg), 1.0);
}
`;
