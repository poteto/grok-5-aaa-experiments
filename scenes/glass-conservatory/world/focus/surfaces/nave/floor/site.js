import { buildFloor } from '../../../../gen/arch-wing-floor.js';
import { WMesh } from '../../../../gen/arch-wing-geo.js';
import { pathX } from '../../../../gen/arch-wing-plan.js';
import * as W from '../../../../layout.js';

const stub = () => {
  const m = {
    n: 0,
    ni: 0,
    d: new Float32Array(20 * 64),
    idx: new Uint32Array(64),
    ex: [0, 0, 0, 0],
    col: [0, 0, 0],
    wind: [0, 0, 0, 0],
    ao: 1,
  };
  for (const k of ['v', 'vp', 'tri', 'quad', 'smooth']) m[k] = () => 0;
  for (const k of ['use', 'st', 'sh']) m[k] = () => m;
  return m;
};

let cache = null;

export function oldCurbs() {
  if (cache) return cache;
  const m = new WMesh('stone', null, 4096),
    marks = [],
    use = m.use.bind(m);
  m.use = (b, v, o = {}) => {
    marks.push({ v0: m.n, bed: !!o.wear });
    return use(b, v, o);
  };
  buildFloor({ pave: stub(), soil: stub(), stone: m });
  marks.push({ v0: m.n });
  cache = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const { v0, bed } = marks[i],
      v1 = marks[i + 1].v0,
      d = m.d;
    if (v1 <= v0) continue;
    const P = (k) => [d[(v0 + k) * 20], d[(v0 + k) * 20 + 2]];
    const a = P(0),
      b = P(1),
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      el = Math.hypot(ex, ez);
    let w = 1;
    while (v0 + w < v1) {
      const p = P(w);
      if (Math.abs((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / el > 1e-4) break;
      w++;
    }
    let n = 0,
      top = -9,
      sum = 0,
      cnt = 0;
    while (v0 + n < v1 && d[(v0 + n) * 20 + 4] > 0.3) {
      const y = d[(v0 + n) * 20 + 1];
      top = Math.max(top, y);
      n++;
    }
    const h = Math.floor(n / w);
    for (let j = 1; j < h - 1; j++)
      for (let k = 1; k < w - 1; k++) {
        sum += d[(v0 + j * w + k) * 20 + 1];
        cnt++;
      }
    const q = [P(0), P(w - 1), P(h * w - 1), P((h - 1) * w)];
    cache.push({ q, top: cnt ? sum / cnt : top, bed, c: [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2] });
  }
  return cache;
}

export function quadD(q, x, z) {
  let A = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i],
      b = q[(i + 1) & 3];
    A += a[0] * b[1] - b[0] * a[1];
  }
  const s = A > 0 ? 1 : -1;
  let d = -1e9;
  for (let i = 0; i < 4; i++) {
    const a = q[i],
      b = q[(i + 1) & 3],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez) || 1;
    d = Math.max(d, (s * ((x - a[0]) * ez - (z - a[1]) * ex)) / l);
  }
  return d;
}

export const LANDINGS = (W.SITES || [])
  .filter((s) => s.act && s.to && s.to[1] < 0.2)
  .map((s) => ({ x: s.to[0], z: s.to[2], eye: s.eye, from: s.from }));
export const landD = (x, z) => LANDINGS.reduce((d, l) => Math.min(d, Math.hypot(x - l.x, z - l.z)), 99);

export function hidesLanding(x, z, h, pad = 0.12) {
  for (const l of LANDINGS) {
    if (!l.eye) continue;
    const [ex, ey, ez] = l.eye,
      dx = l.x - ex,
      dz = l.z - ez,
      L2 = dx * dx + dz * dz;
    const t = ((x - ex) * dx + (z - ez) * dz) / L2;
    if (t < 0 || t > 1.02) continue;
    const off = Math.hypot(x - ex - dx * t, z - ez - dz * t),
      ray = ey * (1 - t) + 0.01;
    if (off < pad + 0.05 * (1 - t) && h > ray - 0.03) return true;
  }
  return false;
}
export const CLAY_Z = (W.CORRIDOR?.shopZ ?? -1e3) - 0.17;
export { pathX };
