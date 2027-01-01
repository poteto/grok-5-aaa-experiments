import * as Light from '../../plan/light.js';
import { fbm, noise } from '../../plan/lib.js';
import * as Stage from '../../stage/index.js';

const { SUN_DIR: S, SUN_U: U, SUN_V: V } = Light;
export const sunU = (x, z) => x * U[0] + z * U[2];
export const sunV = (x, y, z) => x * V[0] + y * V[1] + z * V[2];
export const sunT = (x, y, z) => x * S[0] + y * S[1] + z * S[2];
const at = (u, v, t = 0) => [U[0] * u + V[0] * v + S[0] * t, V[1] * v + S[1] * t, U[2] * u + V[2] * v + S[2] * t];
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

let u0 = 1e9,
  u1 = -1e9,
  v0 = 1e9,
  v1 = -1e9;
for (const x of [-6.5, 6.5])
  for (const y of [-1, 12.5])
    for (const z of [-29, 10]) {
      const u = sunU(x, z),
        v = sunV(x, y, z);
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }

function grid(c, fill = 0) {
  const nu = Math.ceil((u1 - u0) / c) + 2,
    nv = Math.ceil((v1 - v0) / c) + 2;
  return { c, nu, nv, a: new Float32Array(nu * nv).fill(fill) };
}
const samp = (g, u, v) => {
  let fu = (u - u0) / g.c,
    fv = (v - v0) / g.c;
  fu = fu < 0 ? 0 : fu > g.nu - 1.001 ? g.nu - 1.001 : fu;
  fv = fv < 0 ? 0 : fv > g.nv - 1.001 ? g.nv - 1.001 : fv;
  const i = fu | 0,
    j = fv | 0,
    k = j * g.nu + i,
    a = g.a;
  fu -= i;
  fv -= j;
  return (a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + g.nu] * (1 - fu) + a[k + g.nu + 1] * fu) * fv;
};
const cellOf = (g, u, v) => {
  const i = Math.round((u - u0) / g.c),
    j = Math.round((v - v0) / g.c);
  return i < 0 || j < 0 || i >= g.nu || j >= g.nv ? -1 : j * g.nu + i;
};
const each = (g, o, R, fn) => {
  const i0 = Math.max(0, Math.floor((o.u0 - R - u0) / g.c)),
    i1 = Math.min(g.nu - 1, Math.ceil((o.u0 + R - u0) / g.c)),
    j0 = Math.max(0, Math.floor((o.v0 - R - v0) / g.c)),
    j1 = Math.min(g.nv - 1, Math.ceil((o.v0 + R - v0) / g.c));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * g.nu + i, u0 + i * g.c, v0 + j * g.c);
};

const WING_WAS = [
  {
    id: 'drop',
    site: 'drop',
    shot: 'drop',
    role: 'event',
    at: [-3.1, 0.45, -19.25],
    w: 0.5,
    h: 0.65,
    rot: 0,
    clear: [0.7, 0.55],
    rag: 0.1,
    fleck: 0.1,
    rim: 1,
  },
  {
    id: 'blade1',
    shot: 'corridor',
    role: 'key',
    at: [-3.0, 0.5, -21.4],
    w: 0.42,
    h: 1.2,
    rot: -20,
    clear: [0.8, 0.5],
    rag: 0.1,
    fleck: 0.15,
    rim: 1,
  },
  {
    id: 'blade3',
    shot: 'corridor',
    role: 'accent',
    at: [-2.7, 0.6, -24.3],
    w: 0.38,
    h: 1.2,
    rot: -20,
    clear: [0.9, 0.48],
    rag: 0.1,
    fleck: 0.15,
    rim: 1,
  },
  {
    id: 'end',
    shot: 'corridor',
    role: 'far',
    at: [-3.0, 1.5, -27.4],
    w: 1.3,
    h: 1.6,
    rot: 0,
    clear: [2.2, 0.8],
    rag: 0.35,
    fleck: 0.4,
    rim: 0.4,
  },
];
const COVER_WAS = [
  { id: 'wing-near', at: [-2.6, 0.5, -17.6], w: 1.0, h: 1.6, k: 0.8, dens: 1.0, low: 1.0 },
  { id: 'fig-around', at: [-2.6, 0.3, -19.4], w: 1.3, h: 1.5, k: 0.85, dens: 1.1, low: 1.0 },
  { id: 'wing-mid', at: [-2.6, 0.5, -22.9], w: 0.8, h: 1.6, k: 0.75, dens: 1.0, low: 1.0 },
];
const inWingZ = (o) => o.at[2] < -9;
const oSig = (o) => [o.id, ...o.at, o.w, o.h, o.rot || 0, o.rag || 0, o.fleck, o.rim].join(',');
const cSig = (o) => o.id + ':' + [...o.at, o.w, o.h, o.k, o.dens, o.low, o.screen].join(',');
const frame = (o) => {
  const a = ((o.rot || 0) * Math.PI) / 180;
  return {
    ...o,
    c: Math.cos(a),
    s: Math.sin(a),
    m: Math.min(o.w, o.h),
    u0: sunU(o.at[0], o.at[2]),
    v0: sunV(...o.at),
    t0: sunT(...o.at),
  };
};

export const rimOf = (o) =>
  o.rim ?? ((Light.SHAPE ?? 1) === 1 && o.at && inWingZ(o) && !WING_WAS.some((q) => q.id === o.id) ? 0 : 0.8);
export const fleckOf = (o) => o.fleck ?? 0.15;

export const depthFor = (k) => -Math.log(1 - Math.min(0.93, Math.max(0, k)));

export const screenFall = (u, v) => clamp((fbm(u * 1.1, v * 0.7, 23, 2) - 0.36) * 5);

export function eventSites() {
  return (Stage.STAGES || [])
    .map((st) => (st.SITES || []).find((q) => q.center && !q.hidden && q.hero !== false))
    .filter(Boolean);
}

export const PERCH_WAS = [0.8, 0.87, 3.15];
export const perchMoved = (c) => Math.hypot(c[0] - PERCH_WAS[0], c[1] - PERCH_WAS[1], c[2] - PERCH_WAS[2]) > 0.05;

export function wingHeld(O, CV) {
  if ((Light.SHAPE ?? 1) !== 1 || Math.abs(S[1] - Math.sin((42 * Math.PI) / 180)) > 1e-6 || Math.abs(S[2]) > 1e-6)
    return null;
  const now = O.filter(inWingZ),
    cov = CV.filter(inWingZ);
  if (
    now.map(oSig).join('|') === WING_WAS.map(oSig).join('|') &&
    cov.map(cSig).join('|') === COVER_WAS.map(cSig).join('|')
  )
    return null;
  if ([...now, ...cov].some((o) => o.hold === false)) return null;
  const far = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
  for (const w of WING_WAS) {
    const o = now.find((q) => q.id === w.id);
    if (!o) return null;
    if (oSig(o) !== oSig(w) && (o.w * o.h < w.w * w.h * 0.98 || far(o, w) > 0.8)) return null;
  }
  for (const o of cov) {
    const w = COVER_WAS.find((q) => q.id === o.id);
    if (!w) return null;
    if (cSig(o) !== cSig(w) && (o.k > w.k + 1e-6 || o.w * o.h > w.w * w.h * 1.02 || far(o, w) > 0.8 || o.screen))
      return null;
  }
  return {
    open: [...O.filter((o) => !inWingZ(o)), ...WING_WAS.map(frame)],
    cover: [...CV.filter((o) => !inWingZ(o)), ...COVER_WAS.map((o) => ({ ...frame(o), c: 1, s: 0, rag: 0 }))],
  };
}

const made = new Map();

export function sunField(rim = 1, list = null, cov = null) {
  if (!list && made.has(rim)) return made.get(rim);
  const O = list || (Light.OPENINGS || []).filter((o) => o && o.at && o.w > 0 && o.h > 0),
    CV = cov || (Light.COVER || []).filter((o) => o && o.at && o.w > 0 && o.h > 0);
  const c = 0.06,
    g = grid(c, 9),
    raw = grid(c, 9),
    id = new Int16Array(g.a.length).fill(-1);
  O.forEach((o, n) =>
    each(raw, o, Math.max(o.w, o.h) * 1.3 + 3.5, (k, u, v) => {
      const p = at(u, v),
        q = Light.openD(o, p[0], p[1], p[2], o.rag ? 1 : 0);
      if (q < raw.a[k]) {
        raw.a[k] = q;
        id[k] = n;
      }
    }),
  );
  for (let j = 0; j < g.nv; j++)
    for (let i = 0; i < g.nu; i++) {
      const k = j * g.nu + i;
      let d = raw.a[k];
      if (rim > 0 && id[k] >= 0 && Math.abs(d) < 1.5) {
        const o = O[id[k]],
          m = o.m,
          u = u0 + i * c,
          v = v0 + j * c;
        const s = clamp(m, 0.3, 1),
          f = 1.6 / (0.5 + 0.5 * s),
          amp = rim * (1.35 - 0.6 * rimOf(o));
        const n1 = fbm(u * f + 11.3, v * f, 71, 3) - 0.5,
          n2 = noise(u * f * 3.1, v * f * 3.1 + 5, 72) - 0.5;
        d += Math.max((n1 * 0.9 + n2 * 0.35) * 0.55 * s * amp, -0.25 * m);
      }
      g.a[k] = d;
    }
  const cc = 0.15,
    sh = grid(cc),
    dn = grid(cc, 1),
    lo = grid(cc, 9),
    cl = grid(cc),
    sc = grid(cc);
  for (const o of CV)
    each(sh, o, Math.max(o.w, o.h) + 1, (k, u, v) => {
      const p = at(u, v),
        d = Light.openD(o, p[0], p[1], p[2], 0) + (noise(u * 1.3, v * 1.3, 33) - 0.5) * 0.5;
      if (d > 0.4) return;
      const w = clamp((0.4 - d) / 0.8);
      sh.a[k] = Math.max(sh.a[k], depthFor(o.k ?? 0.8) * w * (o.screen ? screenFall(u, v) : 1));
      if (o.screen) sc.a[k] = Math.max(sc.a[k], o.screen * w);
      dn.a[k] = Math.max(dn.a[k], 1 + ((o.dens ?? 1) - 1) * w);
      if (o.low != null && w > 0.1) lo.a[k] = Math.min(lo.a[k], o.low);
    });
  for (const o of O) {
    const r = rimOf(o);
    if (r <= 0) continue;
    const wd = (o.at[2] < -9 ? 0.5 : 0.3) + 1.3 * r * clamp(o.m + 0.5, 0.9, 1.2);
    each(cl, o, Math.max(o.w, o.h) + wd + 1, (k, u, v) => {
      const p = at(u, v),
        d = Light.openD(o, p[0], p[1], p[2], 0);
      if (d > wd + 0.6) return;
      const w = 1 - clamp((d - wd * 0.65) / (wd * 0.35 + 0.6));
      cl.a[k] = Math.max(cl.a[k], r * w * w * (3 - 2 * w));
      if (d < 1) dn.a[k] = Math.max(dn.a[k], 1 + 0.4 * r * (1 - Math.max(0, d)));
    });
  }
  const near = (x, y, z) => {
    const k = cellOf(raw, sunU(x, z), sunV(x, y, z));
    return k < 0 || id[k] < 0 ? null : O[id[k]];
  };
  const F = {
    list: O,
    cover: CV,
    S,
    U,
    V,
    at,
    near,
    d: (x, y, z) => samp(g, x * U[0] + z * U[2], x * V[0] + y * V[1] + z * V[2]),
    raw: (x, y, z) => samp(raw, x * U[0] + z * U[2], x * V[0] + y * V[1] + z * V[2]),
    size: (x, y, z) => near(x, y, z)?.m ?? 1,
    rim: (x, y, z) => {
      const o = near(x, y, z);
      return o ? rimOf(o) : 0;
    },
    fleck: (x, y, z) => {
      const o = near(x, y, z);
      return o ? fleckOf(o) : 0;
    },
    shade: (x, y, z) => (CV.length ? samp(sh, sunU(x, z), sunV(x, y, z)) : 0),
    dens: (x, y, z) => samp(dn, sunU(x, z), sunV(x, y, z)),
    low: (x, y, z) => {
      const k = cellOf(lo, sunU(x, z), sunV(x, y, z));
      return k < 0 ? 9 : lo.a[k];
    },
    screen: (x, y, z) => (CV.length ? samp(sc, sunU(x, z), sunV(x, y, z)) : 0),
    collar: (x, y, z) => samp(cl, sunU(x, z), sunV(x, y, z)),
    out(x, y, z) {
      const u = sunU(x, z),
        v = sunV(x, y, z),
        h = 0.15,
        a = samp(raw, u + h, v) - samp(raw, u - h, v),
        b = samp(raw, u, v + h) - samp(raw, u, v - h),
        l = Math.hypot(a, b) || 1;
      return [(U[0] * a + V[0] * b) / l, (V[1] * b) / l, (U[2] * a + V[2] * b) / l];
    },
  };
  if (!list) made.set(rim, F);
  return F;
}

export function cover(c = 0.3) {
  const g = grid(c),
    A = c * c;
  let seen = 0;
  const idx = (u, v) => {
    const i = Math.floor((u - u0) / c),
      j = Math.floor((v - v0) / c);
    return i < 1 || j < 1 || i >= g.nu - 1 || j >= g.nv - 1 ? -1 : j * g.nu + i;
  };
  const put = (L, i) => {
    if (L[i + 12] > 5) return;
    const h = L[i + 3] * 0.5,
      x = L[i] + L[i + 4] * h,
      y = L[i + 1] + L[i + 5] * h,
      z = L[i + 2] + L[i + 6] * h;
    if (y < 0.9) return;
    const k = idx(sunU(x, z), sunV(x, y, z));
    if (k >= 0)
      g.a[k] +=
        (L[i + 3] * L[i + 7] * 0.65 * Math.max(0.25, Math.abs(L[i + 8] * S[0] + L[i + 9] * S[1] + L[i + 10] * S[2]))) /
        A;
  };
  const M = {
    g,
    c,
    add(L, n) {
      for (let i = seen; i < n; i++) put(L, i * 16);
      seen = n;
      return M;
    },
    addRange(L, a, b) {
      for (let i = a; i < b; i++) put(L, i * 16);
      return M;
    },
    one(u, v) {
      const k = idx(u, v);
      return k < 0 ? 0 : g.a[k];
    },
    uv(u, v) {
      const k = idx(u, v);
      if (k < 0) return 0;
      const a = g.a,
        n = g.nu;
      return (a[k] * 4 + a[k - 1] + a[k + 1] + a[k - n] + a[k + n]) / 8;
    },
    at(x, y, z) {
      return M.uv(sunU(x, z), sunV(x, y, z));
    },
  };
  return M;
}
