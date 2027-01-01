//
import * as L from '../../layout.js';
import * as SH from '../../shots.js';

const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const consist = Array.isArray(L.CONSIST) ? L.CONSIST.reduce((s, c) => s + (c.length || 14), 0) : 115;
const f0 = L.trainFrontS ? L.trainFrontS(0) : -130,
  f1 = L.trainFrontS ? L.trainFrontS(L.DURATION || 35) : 90;

export function sampleCams(k = 5) {
  const out = [];
  (SH.SHOTS || []).forEach((s, i) => {
    for (let j = 0; j < k; j++) {
      const t = s.t0 + ((s.t1 - s.t0) * (j + 0.5)) / k;
      try {
        out.push({ i, t, ...SH.shotCamera(t) });
      } catch {}
    }
  });
  return out;
}
const CAMS = sampleCams();
const camS = CAMS.map((c) => L.trackProject(c.position[0], c.position[2]));

//
export const ROUTE = {
  s0: Math.max(
    (L.TRACK_S_MIN ?? -2000) - 60,
    Math.min(f0 - consist, ...camS.filter((c) => Math.abs(c[1]) < 300).map((c) => c[0])) - 10,
  ),
  s1: Math.min(
    (L.TRACK_S_MAX ?? 2000) + 60,
    Math.max(f1, ...camS.filter((c) => Math.abs(c[1]) < 300).map((c) => c[0])) + 30,
  ),
};

//
export const TRK_N = 96;
export const TRK_DS = (ROUTE.s1 - ROUTE.s0) / (TRK_N - 1);
export const trackTable = () =>
  Array.from({ length: TRK_N }, (_, i) => {
    const s = ROUTE.s0 + i * TRK_DS;
    return [...L.trackPos(s), s];
  });

//
export const MAP_N = 16;
export function trackMap(tab) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const p of tab) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[2]);
    z1 = Math.max(z1, p[2]);
  }
  x0 -= 50;
  z0 -= 50;
  x1 += 50;
  z1 += 50;
  const sx = (x1 - x0) / (MAP_N - 1),
    sz = (z1 - z0) / (MAP_N - 1),
    m = new Float32Array(MAP_N * MAP_N);
  for (let j = 0; j < MAP_N; j++)
    for (let i = 0; i < MAP_N; i++) {
      const x = x0 + i * sx,
        z = z0 + j * sz;
      let b = 1e18,
        bs = 0;
      for (let k = 0; k < tab.length - 1; k++) {
        const a = tab[k],
          c = tab[k + 1],
          dx = c[0] - a[0],
          dz = c[2] - a[2],
          u = cl(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const e = (a[0] + dx * u - x) ** 2 + (a[2] + dz * u - z) ** 2;
        if (e < b) {
          b = e;
          bs = a[3] + (c[3] - a[3]) * u;
        }
      }
      m[j * MAP_N + i] = bs;
    }
  return { o: [x0, z0], d: [sx, sz], m };
}

const T0 = L.TRESTLE?.sStart ?? -45,
  T1 = L.TRESTLE?.sEnd ?? 30;
//
export const DET = {
  dims: [160, 20, 40],
  s0: Math.max(ROUTE.s0, Math.min(f0 - 30, T0 - 20)),
  s1: Math.min(ROUTE.s1, Math.max(T1 + 20, f1 - 20)),
  lat0: -11,
  lat1: 15,
  up: 12,
  below: 12,
  split: -1,
  //
  b0: T0 - 6,
  b1: T1 + 6,
  share: 0.42,
};
{
  const tot = DET.s1 - DET.s0,
    inb = DET.b1 - DET.b0,
    k = Math.max(inb / tot, DET.share),
    rest = (1 - k) / Math.max(1e-3, tot - inb);
  DET.u0 = (DET.b0 - DET.s0) * rest;
  DET.u1 = DET.u0 + k;
  if (DET.s0 >= DET.b0 || DET.s1 <= DET.b1) {
    DET.b0 = DET.s0 + tot / 3;
    DET.b1 = DET.s0 + (tot * 2) / 3;
    DET.u0 = 1 / 3;
    DET.u1 = 2 / 3;
  }
}
export const detS = (u) =>
  u < DET.u0
    ? DET.s0 + ((DET.b0 - DET.s0) * u) / DET.u0
    : u < DET.u1
      ? DET.b0 + ((DET.b1 - DET.b0) * (u - DET.u0)) / (DET.u1 - DET.u0)
      : DET.b1 + ((DET.s1 - DET.b1) * (u - DET.u1)) / (1 - DET.u1);
DET.depth = 40;
//
export function detH(k) {
  const B = DET.below,
    n = DET.dims[2];
  if (k >= B) return DET.split + ((DET.up - DET.split) * (k - B)) / (n - 1 - B);
  const u = (B - k) / B;
  return DET.split - DET.depth * (0.25 * u + 0.75 * u * u);
}

//
//
export const GSTRIP = {
  w: 2048,
  h: 512,
  s0: Math.max(ROUTE.s0, Math.min(f0 - 60, ...camS.filter((c) => Math.abs(c[1]) < 90).map((c) => c[0] - 30))),
  s1: ROUTE.s1,
  lat0: -22,
  lat1: 58,
};
export const PATCH = { max: 8, perRow: 8, size: 56, n: 256, atlasH: 256 };
//
//
export function patches(heightAt) {
  const out = [];
  if (!heightAt) return out;
  for (const c of CAMS) {
    if (out.length >= PATCH.max) break;
    const o = c.position,
      d = [0, 1, 2].map((k) => c.target[k] - o[k]),
      hl = Math.hypot(d[0], d[2]);
    if (hl < 1e-3 || Math.max(Math.abs(o[0]), Math.abs(o[2])) > 600) continue;
    for (const fr of [0.8, 0.5]) {
      const el = Math.atan2(d[1], hl) - (fr * (c.fovY || 40) * Math.PI) / 360,
        dx = d[0] / hl,
        dz = d[2] / hl,
        sl = Math.tan(el);
      let hit = 0;
      for (let r = 2; r < 90; r += 1)
        if (o[1] + sl * r < heightAt(o[0] + dx * r, o[2] + dz * r)) {
          hit = r;
          break;
        }
      if (!hit) continue;
      const r = hit + PATCH.size * 0.2,
        x = Math.round(o[0] + dx * r),
        z = Math.round(o[2] + dz * r),
        [s, lat] = L.trackProject(x, z);
      if (s > GSTRIP.s0 + 8 && s < GSTRIP.s1 - 8 && lat > GSTRIP.lat0 + 10 && lat < GSTRIP.lat1 - 10) continue;
      if (out.some((p) => Math.hypot(p[0] - x, p[1] - z) < PATCH.size * 0.5) || out.length >= PATCH.max) continue;
      out.push([x, z]);
    }
  }
  return out;
}

//
export const ENV_ROUTE = 14,
  ENV_RIVER = 10,
  ENV_MAX = 24;
function riverAt(z) {
  if (L.riverGuideX && L.riverGuideY) return [L.riverGuideX(z), L.riverGuideY(z)];
  const R = L.RIVER;
  let i = 0;
  while (i < R.length - 2 && R[i + 1][2] < z) i++;
  const a = R[i],
    b = R[i + 1],
    u = cl((z - a[2]) / (b[2] - a[2]), 0, 1);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
export function envPlan() {
  const route = [],
    river = [];
  const a = f0 - 50,
    b = Math.max(a + 100, f1 + 10);
  for (let i = 0; i < ENV_ROUTE; i++) {
    const s = a + ((b - a) * i) / (ENV_ROUTE - 1);
    route.push({ s, p: [...L.trackAt(s, 2.2, 2.8)] });
  }
  let zEnd = 260,
    zBeg = -260;
  for (const c of CAMS) if (c.position[2] > zEnd - 40) zEnd = Math.min(450, c.position[2] + 40);
  if (L.RIVER?.length > 1) {
    zBeg = Math.max(zBeg, L.RIVER[0][2]);
    zEnd = Math.min(zEnd, L.RIVER[L.RIVER.length - 1][2]);
    //
    for (let i = 0; i < ENV_RIVER; i++) {
      const v = (i / (ENV_RIVER - 1)) * 2 - 1,
        w = Math.sign(v) * Math.abs(v) ** 1.5;
      const z = -5 + (w < 0 ? -w * (zBeg + 5) : w * (zEnd + 5));
      const [x, y] = riverAt(z);
      river.push({ s: z, p: [x, y + 2.5, z] });
    }
  }
  return { route, river };
}
export { riverAt };
