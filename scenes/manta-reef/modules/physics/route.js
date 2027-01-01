import { mix, clamp } from '../../engine/math.js';
import * as layout from '../../scene/layout.js';

const DURATION = layout.DURATION,
  macroHeight = (x, z) => (layout.macroHeight ? layout.macroHeight(x, z) : -15);
export const SLICE = DURATION;
export const wrapT = (t) => ((t % DURATION) + DURATION) % DURATION;

export const tdiff = (a, b) => wrapT(b - a + DURATION / 2) - DURATION / 2;
let CAM = (t) => layout.cameraAt(t),
  MANTA = (t) => layout.mantaAt(t / DURATION);
export const sliceManta = (t) => MANTA(wrapT(t));
export const sliceCamera = (t) => CAM(wrapT(t));
const watchers = [];
export const onRoute = (f) => {
  watchers.push(f);
};

export function bindRoute({ camera, manta } = {}) {
  CAM = camera || ((t) => layout.cameraAt(t));
  MANTA = manta || ((t) => layout.mantaAt(t / DURATION));
  fillViews();
  for (const f of watchers) f();
}

let G = null;

export function survey(reef) {
  const x0 = -15,
    z0 = -27,
    cell = 0.25,
    nx = 121,
    nz = 169;
  const bed = new Float32Array(nx * nz),
    top = new Float32Array(nx * nz),
    sand = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell,
        z = z0 + j * cell,
        k = j * nx + i;
      const s = reef.surfaceAt(x, z);
      bed[k] = s ? s.y : macroHeight(x, z);
      sand[k] = s ? (s.sand ?? (s.kind === 'sand' ? 1 : 0)) : 0;
      let y = bed[k] + 2.5;
      if (reef.coralSdf && reef.coralSdf([x, bed[k] + 0.8, z]) < 1.2) {
        for (let q = 0; q < 30 && y > bed[k]; q++) {
          const d = reef.coralSdf([x, y, z]);
          if (d < 0.04) break;
          y -= Math.max(d, 0.06);
        }
        top[k] = Math.max(y, bed[k]);
      } else top[k] = bed[k];
      for (const a of layout.ANEMONE_ANCHORS || []) {
        const d = Math.hypot(x - a.x, z - a.z);
        if (d < 0.7 * a.size + 0.2) {
          top[k] = Math.max(top[k], bed[k] + 0.45);
          sand[k] = 0;
        }
      }
    }
  const at = (A, x, z) => {
    const fx = clamp((x - x0) / cell, 0, nx - 1.001),
      fz = clamp((z - z0) / cell, 0, nz - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  G = {
    x0,
    z0,
    cell,
    nx,
    nz,
    H: bed,
    TOP: top,
    S: sand,
    bed: (x, z) => at(bed, x, z),
    top: (x, z) => at(top, x, z),
    sand: (x, z) => at(sand, x, z),
    reef,
    hf: { origin: [x0, z0], size: [(nx - 1) * cell, (nz - 1) * cell], nx, nz, heights: bed, sand },
  };
  return G;
}

const V = [],
  NV = Math.round(DURATION * 4);
function fillViews() {
  V.length = 0;
  for (let i = 0; i < NV; i++) {
    const c = sliceCamera(i / 4),
      d = c.target.map((v, k) => v - c.position[k]),
      l = Math.hypot(...d),
      f = d.map((v) => v / l);
    const hl = Math.hypot(f[0], f[2]) || 1,
      r = [-f[2] / hl, 0, f[0] / hl],
      u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    V.push({ p: c.position, f, r, u, ty: Math.tan((c.fovY * Math.PI) / 360), m: sliceManta(i / 4).position });
  }
}
fillViews();
export const viewAt = (t) => V[Math.floor(wrapT(t) * 4) % NV];

export function project(t, p) {
  const v = viewAt(t),
    x = p[0] - v.p[0],
    y = p[1] - v.p[1],
    z = p[2] - v.p[2],
    d = (a) => a[0] * x + a[1] * y + a[2] * z,
    q = Math.max(d(v.f), 0.01);
  return [d(v.r) / q / ((v.ty * 16) / 9), d(v.u) / q / v.ty, q];
}
export function inView(t, p, m = 0.85) {
  const s = project(t, p);
  if (s[2] < 1 || Math.abs(s[0]) > m || Math.abs(s[1]) > m) return false;
  const c = viewAt(t).p;
  for (let i = 2; i < 14; i++) {
    const q = i / 15;
    if (mix(c[1], p[1], q) < G.top(mix(c[0], p[0], q), mix(c[2], p[2], q)) - 0.05) return false;
  }
  return true;
}

export function approach(p) {
  let d = 1e9,
    t = 0;
  for (let i = 0; i < NV; i++) {
    const m = V[i].m,
      e = Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]);
    if (e < d) {
      d = e;
      t = i / 4;
    }
  }
  return { d, t };
}
