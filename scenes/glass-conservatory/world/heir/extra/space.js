import * as C from '../../sprays/top-core.js';
import * as F from '../../gen/plants-field.js';
import * as G from '../../plan/ground.js';
import * as Light from '../../plan/light.js';
import * as Stage from '../../stage/index.js';
import * as Shots from '../../shots.js';
import { FRAME, STAYS } from '../../gen/arch-frame-plan.js';
import * as Cam from '../../camera.js';
import { wingShell, wingIron, wingFit, inWing } from './wing.js';
import * as Time from '../../plan/timeline.js';
import { sunField } from './sun.js';

const { norm, cross, clamp, mix, ss, noise, R } = C;
const L = G.L;

export function sunFrame(dir) {
  const S = norm(dir || Light.SUN_DIR);
  const U = norm(cross([0, 1, 0], S));
  let V = cross(S, U);
  if (V[1] < 0) V = V.map((v) => -v);
  return { S, U, V };
}

export function corridor(o, fr, i = 0, hard = false) {
  const r = o.r ?? 1.2,
    w = o.w ?? r,
    h = o.h ?? r,
    edge = hard ? 0 : (o.edge ?? 0.3),
    seed = o.seed ?? i * 7.3 + o.at[0] * 3.1 + o.at[2] * 1.7;
  const N = 128,
    tab = new Float32Array(N + 1);
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    const n =
      (noise(c * 1.1 + seed, s * 1.1 + seed * 0.7, 11) - 0.5) * 1.7 +
      (noise(c * 2.9 + seed, s * 2.9, 12) - 0.5) * 0.9 +
      (noise(c * 7 + seed, s * 7, 13) - 0.5) * 0.45;
    tab[k] = 1 + edge * n;
  }
  tab[N] = tab[0];
  const rot = ((o.rot ?? 0) * Math.PI) / 180;
  return {
    at: o.at,
    r,
    w,
    h,
    m: Math.min(w, h),
    tab,
    N,
    edge,
    seed,
    hard,
    cr: Math.cos(rot),
    sr: Math.sin(rot),
    from: o.from ?? (hard ? -1.5 : 0.3),
    to: o.to ?? 1e9,
    keep: o.keep ?? 0,
    k: o.k ?? 0.85,
    reach: o.reach,
    fr,
    src: o,
    max: Math.max(w, h) * (1 + edge * 1.6) + 0.5,
  };
}

export function corrD(c, x, y, z) {
  const { S, U, V } = c.fr,
    dx = x - c.at[0],
    dy = y - c.at[1],
    dz = z - c.at[2],
    t = dx * S[0] + dy * S[1] + dz * S[2];
  let u = dx * U[0] + dz * U[2],
    v = dx * V[0] + dy * V[1] + dz * V[2];
  const q = Math.sqrt(u * u + v * v);
  if (q > c.max + 1) return Math.max(q - c.max + 1, c.from - t, t - c.to);
  if (c.sr) {
    const a = u * c.cr + v * c.sr;
    v = v * c.cr - u * c.sr;
    u = a;
  }
  let e = 1;
  if (c.edge) {
    const f = ((Math.atan2(v, u) / (Math.PI * 2) + 1) * c.N) % c.N,
      i = f | 0;
    e = c.tab[i] + (c.tab[i + 1] - c.tab[i]) * (f - i);
    e += c.edge * 0.25 * (noise(t * 0.7 + c.seed, u * 1.5 + v, 17) - 0.5);
  }
  const d = (Math.sqrt((u / c.w) ** 2 + (v / c.h) ** 2) / e - 1) * c.m * e;
  return Math.max(d, c.from - t, t - c.to);
}

const segD = (s, x, y, z) => {
  const t = clamp(((x - s[0]) * s[3] + (y - s[1]) * s[4] + (z - s[2]) * s[5]) / s[6]);
  const dx = x - s[0] - s[3] * t,
    dy = y - s[1] - s[4] * t,
    dz = z - s[2] - s[5] * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (s[7] + (s[8] - s[7]) * t);
};
const seg = (a, b, r0, r1 = r0) => {
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  return [a[0], a[1], a[2], e[0], e[1], e[2], e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1, r0, r1];
};

export function events(fr, o = {}) {
  const segs = [],
    suns = [],
    sites = [];
  for (const st of Stage.STAGES || []) {
    const s = (st.SITES || []).find((q) => q.center && !q.hidden && q.hero !== false);
    if (!s) continue;
    const c = s.center,
      sh = st.SHOT || {},
      rad = Math.max(o.eventRoom ?? 1.5, (s.radius || 0.8) + 0.7);
    sites.push({ id: s.id, c, r: rad });
    segs.push(seg(c, [c[0], c[1] + 0.6, c[2]], rad));
    if (!(o.wells && (Light.OPENINGS || []).some((q) => q.site === s.id))) {
      suns.push(corridor({ at: c, r: o.eventSun ?? Math.max(1.2, (s.radius || 0.8) + 0.5) }, fr, 0, true));
      for (const q of st.SHAFTS || []) suns.push(corridor({ at: q.at, r: q.r + 0.5 }, fr, 0, true));
    }
    for (const q of s.also || [])
      if (q.a && q.b) {
        if (o.wells && q.b[1] - q.a[1] > 2.5) continue;
        segs.push(seg(q.a, q.b, q.radius + 0.3, (q.radius1 ?? q.radius) + 0.3));
      }
    for (const q of st.SIGHTLINES || []) segs.push(seg(q.from, q.to, q.r + 0.3));
    for (const q of [s.from, s.to]) if (q) segs.push(seg(c, q, 0.9));
    for (const e of [s.eye, sh.p0, sh.p1])
      if (e) {
        const d = [c[0] - e[0], c[1] - e[1], c[2] - e[2]],
          l = Math.hypot(...d) || 1,
          k = Math.max((s.frameWidth || 1.4) / 2 / l, 18 / (sh.mm || 35)),
          far = l + (o.eventBehind ?? 1.5);
        segs.push(
          seg(
            e,
            e.map((v, i) => v + (d[i] / l) * far),
            0.5,
            far * k * 1.2 + 0.3,
          ),
        );
      }
  }
  return {
    sites,
    d: (x, y, z) => {
      let d = 9;
      for (let i = 0; i < segs.length; i++) {
        const q = segD(segs[i], x, y, z);
        if (q < d) d = q;
      }
      for (let i = 0; i < suns.length; i++) {
        const q = corrD(suns[i], x, y, z);
        if (q < d) d = q;
      }
      return d;
    },
  };
}

const RN = 1201,
  RM = new Float32Array(RN),
  RS = new Float32Array(RN);
for (let i = 0; i < RN; i++) RM[i] = G.mainRoof(-6 + i * 0.01);
for (let i = 0; i < RN; i++) {
  const a = RM[Math.max(0, i - 20)],
    b = RM[Math.min(RN - 1, i + 20)];
  RS[i] = 1 / Math.sqrt(1 + ((a - b) / 0.4) ** 2);
}
const ri = (x) => {
  const i = Math.round((x + 6) * 100);
  return i < 0 ? 0 : i >= RN ? RN - 1 : i;
};
export const roofY = (x, z) => (z < -9.25 ? G.wingRoof(x) : FRAME.roof3 ? FRAME.roof3(x, z) : RM[ri(x)]);

export const ribDepth = (x) => 0.42 + 0.16 * Math.min(1, Math.abs(x - 0.3) / 5.5) ** 2;
export function ribP(x, z, off = 0) {
  const e = 0.1,
    s = (roofY(x + e, 0) - roofY(x - e, 0)) / (2 * e),
    l = Math.hypot(s, 1),
    d = ribDepth(x) + off;
  return [x + (s / l) * d, roofY(x, 0) - d / l, z];
}

export function shellD(x, y, z, tight = false) {
  if (z < -9.25) return wingShell(x, y, z, tight);
  const i = ri(x),
    rz = Math.abs(z - 3 * Math.round(z / 3));
  const wx = x < -4.5 ? x - F.wallX(y, z) - 0.05 : 5;
  let d = Math.min(wx, L.x1 - 0.15 - x, z - L.z0 - (y < 4.4 ? 0.2 : 0.25), L.z1 - 0.2 - z);
  const under = ((FRAME.roof3 ? FRAME.roof3(x, z) : RM[i]) - y) * RS[i];
  d = Math.min(d, under - (tight ? 0.1 : 0.22));
  if (!tight && rz < 0.6) {
    d = Math.min(d, Math.max(rz - 0.1, under - ribDepth(x) - 0.08));
    if (x < -3.8 && Math.abs(z) < 8) d = Math.min(d, Math.max(rz - 0.1, x + 3.95, 6.0 - y));
  }
  return d;
}

export function bandD(x, z, pin = 0, pout = 0) {
  const dx = x - R.cx,
    dz = z - R.cz,
    d = Math.hypot(dx, dz) || 1e-3;
  const ei = Math.hypot(dx / (R.ai - 0.1 - pin), dz / (R.bi - 0.1 - pin)),
    eo = Math.hypot(dx / (R.a + 0.2 + pout), dz / (R.b + 0.2 + pout));
  return Math.max(d / ei - d, d - d / eo);
}
const outD = (x, z) => {
  const dx = x - R.cx,
    dz = z - R.cz,
    d = Math.hypot(dx, dz) || 1e-3;
  return d - d / Math.hypot(dx / R.a, dz / R.b);
};
const boxD = (x, y, z, b) => {
  const a = Math.max(b[0] - x, x - b[3]),
    c = Math.max(b[1] - y, y - b[4]),
    e = Math.max(b[2] - z, z - b[5]);
  return a > 0 || c > 0 || e > 0 ? Math.hypot(Math.max(a, 0), Math.max(c, 0), Math.max(e, 0)) : Math.max(a, c, e);
};

const ANG = R.ang;
function arcadeY(t) {
  const TAU = Math.PI * 2;
  t = ((t % TAU) + TAU) % TAU;
  if (t < ANG[0]) t += TAU;
  let k = 0;
  while (k < ANG.length - 1 && ANG[k + 1] <= t) k++;
  const a = ANG[k],
    b = k === ANG.length - 1 ? ANG[0] + TAU : ANG[k + 1],
    u = Math.abs(((t - a) / (b - a)) * 2 - 1);
  const wide = b - a > 1.2,
    pw = wide ? 2.8 : 2.3,
    gap = wide ? 0.3 : 0.16,
    rise = R.rise - gap;
  return C.GB - R.rise + rise * Math.pow(Math.max(0, 1 - Math.pow(u, pw)), 1 / pw) - 0.12;
}
const BR = ANG.map((t) => {
  const a = C.ringP(t, 0, 1),
    b = C.ringP(t, 0, 0),
    ex = b[0] - a[0],
    ez = b[2] - a[2];
  return [a[0], a[2], ex, ez, ex * ex + ez * ez];
});
const RODS = [];
for (const zr of [-6, 3]) {
  const xe = R.a * Math.sqrt(1 - ((zr - R.cz) / R.b) ** 2);
  for (const s of [-1, 1]) RODS.push([R.cx + s * xe, zr]);
}
const STAYB = STAYS.map(([z, s]) => {
  const xq = R.cx + s * R.a * Math.sqrt(1 - ((z - R.cz) / R.b) ** 2);
  return s > 0
    ? [xq, C.GB - 0.1, z - 0.08, 5.5, R.y + 0.05, z + 0.08]
    : [-5.5, C.GB - 0.1, z - 0.08, xq, R.y + 0.05, z + 0.08];
});
const STAYK = STAYS.map(([z, s]) =>
  s > 0 ? [4.4, C.GB - 0.85, z - 0.08, 5.5, C.GB, z + 0.08] : [-5.5, C.GB - 0.85, z - 0.08, -4.3, C.GB, z + 0.08],
);

export function ironD(x, y, z) {
  if (z < -9.25) return wingIron(x, y, z);
  let d = 9;
  if (y < C.GB + 0.2)
    for (const c of FRAME.columns) {
      const q = Math.hypot(x - c[0], z - c[1]) - 0.14;
      if (q < d) d = q;
    }
  if (y < 2.8) return d;
  const b = bandD(x, z);
  d = Math.min(d, Math.max(b - 0.05, C.GB - 0.08 - y, y - C.RAIL - 0.2));
  if (b < 1.5) {
    const o = outD(x, z);
    d = Math.min(d, Math.max(Math.abs(o) - 0.16, C.RAIL - 0.3 - y, y - R.yU - 0.15));
    if (y < C.GB + 0.3) {
      if (Math.abs(o) < 1)
        d = Math.min(
          d,
          Math.max(Math.abs(o) - 0.12, arcadeY(Math.atan2((z - R.cz) / R.b, (x - R.cx) / R.a)) - y, y - C.GB - 0.1),
        );
      for (const q of BR) {
        const t = clamp(((x - q[0]) * q[2] + (z - q[1]) * q[3]) / q[4]);
        const h = Math.hypot(x - q[0] - q[2] * t, z - q[1] - q[3] * t);
        if (h < 1) d = Math.min(d, Math.max(h - 0.1, C.GB - 0.8 * (1 - t * 0.8) - 0.1 - y, y - C.GB - 0.1));
      }
    }
  }
  for (let i = 0; i < STAYB.length; i++) d = Math.min(d, boxD(x, y, z, STAYB[i]) - 0.04, boxD(x, y, z, STAYK[i]));
  if (y > R.yU - 0.8) {
    const e = Math.hypot((x - R.cx) / R.a, (z - R.cz) / R.b);
    if (e < 1.15) d = Math.min(d, Math.max(Math.abs(y - C.domeY(x, z) + 0.1) - 0.22, (e - 1.02) * 4));
    d = Math.min(d, Math.max(Math.hypot(x - R.cx, z - R.cz) - 0.15, R.yU + R.dome - 1.2 - y, y - R.yU - R.dome));
    for (const q of RODS) d = Math.min(d, Math.max(Math.hypot(x - q[0], z - q[1]) - 0.08, R.yU - y));
  }
  return d;
}

let GH = null,
  GP = null;
const GC = 0.2,
  GX = -6,
  GZ = -28.4,
  GNX = 61,
  GNZ = 190;
function gfields() {
  if (GH) return;
  GH = new Float32Array(GNX * GNZ);
  GP = new Float32Array(GNX * GNZ);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const x = GX + i * GC,
        z = GZ + j * GC,
        k = j * GNX + i;
      if (z < -9.6 && x > 0.8) {
        GH[k] = 0;
        GP[k] = 5;
        continue;
      }
      GH[k] = G.groundH(x, z);
      GP[k] = G.pathSD(x, z);
    }
}
const gs = (A, x, z) => {
  gfields();
  let fx = clamp((x - GX) / GC, 0, GNX - 1.001),
    fz = clamp((z - GZ) / GC, 0, GNZ - 1.001);
  const i = fx | 0,
    j = fz | 0;
  fx -= i;
  fz -= j;
  const k = j * GNX + i;
  return (A[k] * (1 - fx) + A[k + 1] * fx) * (1 - fz) + (A[k + GNX] * (1 - fx) + A[k + GNX + 1] * fx) * fz;
};
export const groundAt = (x, z) => G.groundH(x, z);
export const groundFast = (x, z) => {
  gfields();
  return gs(GH, x, z);
};
export const pathAt = (x, z) => {
  gfields();
  return gs(GP, x, z);
};

export function cached(f, c = 0.2) {
  const X0 = -6.2,
    Y0 = -1,
    Z0 = -28.6,
    nx = Math.ceil(12.4 / c) + 1,
    ny = Math.ceil(13.5 / c) + 1,
    nz = Math.ceil(38.2 / c) + 1,
    g = new Float32Array(nx * ny * nz).fill(NaN),
    sl = nx * ny;
  const at = (q, i, j, k) => {
    let v = g[q];
    if (v !== v) v = g[q] = f(X0 + i * c, Y0 + j * c, Z0 + k * c);
    return v;
  };
  return (x, y, z) => {
    let fx = (x - X0) / c,
      fy = (y - Y0) / c,
      fz = (z - Z0) / c;
    if (!(fx >= 0 && fy >= 0 && fz >= 0 && fx < nx - 1 && fy < ny - 1 && fz < nz - 1)) return f(x, y, z);
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      q = k * sl + j * nx + i;
    fx -= i;
    fy -= j;
    fz -= k;
    const a = at(q, i, j, k),
      b = at(q + 1, i + 1, j, k),
      cc = at(q + nx, i, j + 1, k),
      d = at(q + nx + 1, i + 1, j + 1, k);
    const e = at(q + sl, i, j, k + 1),
      h = at(q + sl + 1, i + 1, j, k + 1),
      m = at(q + sl + nx, i, j + 1, k + 1),
      n = at(q + sl + nx + 1, i + 1, j + 1, k + 1);
    const lo = (a + (b - a) * fx) * (1 - fy) + (cc + (d - cc) * fx) * fy,
      hi = (e + (h - e) * fx) * (1 - fy) + (m + (n - m) * fx) * fy;
    return lo + (hi - lo) * fz;
  };
}

export function domeKeep(o = {}) {
  if (typeof o !== 'object') o = { dome: o === true ? 0.6 : o };
  const k = o.dome === true ? 0.6 : o.dome,
    a = R.a * k,
    b = R.b * k,
    y0 = o.y ?? 3.0,
    edge = o.edge ?? 0.12,
    cx = o.at?.[0] ?? R.cx,
    cz = o.at?.[o.at.length - 1] ?? R.cz;
  return (x, y, z) => {
    const dx = (x - cx) / a,
      dz = (z - cz) / b,
      q = Math.hypot(dx, dz),
      an = Math.atan2(dz, dx);
    const e = 1 + edge * (noise(Math.cos(an) * 1.5 + 3, Math.sin(an) * 1.5 + y * 0.4, 61) - 0.5) * 2;
    return Math.max((q - e) * Math.min(a, b), y0 - y);
  };
}

export function viewKeep(o) {
  let P, Q, fov;
  if (Array.isArray(o.view)) {
    P = o.view.slice(0, 3);
    Q = o.view.slice(3, 6);
    fov = o.view[6] ?? 1;
  } else {
    const c = Cam.cameraAt(typeof o.view === 'number' ? o.view : 3);
    P = c.position;
    Q = c.target;
    fov = c.fovY;
  }
  const f = norm(C.sub(Q, P)),
    rt = norm(cross(f, [0, 1, 0])),
    up = cross(rt, f),
    th = Math.tan(fov / 2),
    asp = o.aspect ?? 16 / 9;
  const loc = (x, y, z) => {
    const d = [x - P[0], y - P[1], z - P[2]],
      w = C.dot(d, f);
    return [C.dot(d, rt) / (w * th * asp), C.dot(d, up) / (w * th), w];
  };
  let cu = 0,
    cv = 0;
  if (o.c) {
    cu = o.c[0] * 2 - 1;
    cv = 1 - o.c[1] * 2;
  } else if (o.at) [cu, cv] = loc(...o.at);
  const rr = o.r ?? 0.2,
    ru = (Array.isArray(rr) ? rr[0] : rr) * 2,
    rv = (Array.isArray(rr) ? rr[1] : rr * asp) * 2,
    edge = o.edge ?? 0.15,
    from = o.from ?? 0.5,
    to = o.to ?? 1e9,
    sd = o.seed ?? 5;
  return (x, y, z) => {
    const dx = x - P[0],
      dy = y - P[1],
      dz = z - P[2],
      w = dx * f[0] + dy * f[1] + dz * f[2];
    if (w < from) return from - w + 0.2;
    const u = ((dx * rt[0] + dy * rt[1] + dz * rt[2]) / (w * th * asp) - cu) / ru,
      v = ((dx * up[0] + dy * up[1] + dz * up[2]) / (w * th) - cv) / rv;
    const q = Math.hypot(u, v),
      an = Math.atan2(v, u),
      e =
        1 +
        edge *
          ((noise(Math.cos(an) * 1.6 + sd, Math.sin(an) * 1.6, 62) - 0.5) * 2 +
            (noise(Math.cos(an) * 4 + sd, Math.sin(an) * 4, 63) - 0.5));
    return Math.max((q - e) * Math.min(ru * asp, rv) * w * th, to - 1e9 < 0 ? w - to : -9);
  };
}

const SIGHT = (Shots.SHOTS || [])
  .filter((s) => !s.staged && s.p0 && s.q0)
  .map((s) => {
    const m = s.p0.map((v, i) => (v + (s.p1 || s.p0)[i]) / 2),
      d = norm(C.sub(s.q0, m));
    return seg(m, C.madd(m, d, 4), 0.7, 1.3);
  });
export function sightD(x, y, z) {
  let d = Time.sightlineDist ? Math.min(9, Time.sightlineDist(x, y, z) - 0.15) : 9;
  for (let i = 0; i < SIGHT.length; i++) {
    const q = segD(SIGHT[i], x, y, z);
    if (q < d) d = q;
  }
  return d;
}

export function makeSpace(o = {}) {
  const wells = !!o.wells && !!Light.OPENINGS;
  o = { ...o, wells };
  const fr = sunFrame(o.sun);
  const ev = o.events === false ? { sites: [], d: () => 9 } : events(fr, wells ? { eventSun: 0.6, ...o } : o);
  const open = (o.openings || []).map((w, i) => corridor(w, fr, i));
  const shade = (o.shade || []).map((w, i) => corridor({ from: 1.5, edge: 0.25, ...w }, fr, i + 50));
  const keeps = [],
    frames = [];
  if (o.dome) frames.push(domeKeep(o.dome));
  for (const k of o.keep || []) {
    if (k.view != null) frames.push(viewKeep(k));
    else if (k.dome) frames.push(domeKeep(k));
    else if (k.min && k.max) {
      const b = [...k.min, ...k.max];
      keeps.push((x, y, z) => boxD(x, y, z, b));
    } else if (k.a && k.b) {
      const s = seg(k.a, k.b, k.r ?? 0.8, k.r1 ?? k.r ?? 0.8);
      keeps.push((x, y, z) => segD(s, x, y, z));
    } else if (k.at) keeps.push((x, y, z) => Math.hypot(x - k.at[0], y - k.at[1], z - k.at[2]) - (k.r ?? 1));
  }
  const camR = o.cam ?? 1.0,
    cams =
      camR > 0
        ? (Shots.SHOTS || [])
            .map((s) => {
              try {
                return s.p0 ? s : Cam.withEnds(s);
              } catch {
                return s;
              }
            })
            .filter((s) => s.p0)
            .map((s) => seg(s.p0, s.p1 || s.p0, inWing(s.p0[2]) ? Math.min(camR, 0.7) : camR))
        : [];
  const font = o.font !== false && G.FONT;
  const keepD = (x, y, z) => {
    let d = 9;
    for (let i = 0; i < cams.length; i++) d = Math.min(d, segD(cams[i], x, y, z));
    for (let i = 0; i < keeps.length; i++) d = Math.min(d, keeps[i](x, y, z));
    if (wells && y < 4.5) d = Math.min(d, sightD(x, y, z));
    if (font && y < 3.6) d = Math.min(d, F.fontD(x, y, z, true) - 0.15);
    return d;
  };
  const sun = wells ? sunField(o.rim) : null;
  const openD = (x, y, z) => {
    let d = sun ? sun.d(x, y, z) : 9;
    for (let i = 0; i < open.length; i++) {
      const q = corrD(open[i], x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
  const shadeW = (x, y, z) => {
    let w = 0;
    for (let i = 0; i < shade.length; i++) {
      const c = shade[i],
        q = corrD(c, x, y, z);
      if (q < 0.5) w = Math.max(w, c.k * ss(0.5, -0.3 * c.m, q));
    }
    return w;
  };
  const hard = cached((x, y, z) => Math.min(ev.d(x, y, z), keepD(x, y, z)));
  const frameD = (x, y, z) => {
    let d = 9;
    for (let i = 0; i < frames.length; i++) {
      const q = frames[i](x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
  const frame = frames.length ? cached(frameD) : () => 9;
  const evC = cached(ev.d);
  const own = (x, y, z) => {
    let d = frames.length ? frameD(x, y, z) : 9;
    for (let i = 0; i < open.length; i++) {
      const q = corrD(open[i], x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
  const ownC = open.length || frames.length ? cached(own) : () => 9;
  const light = sun
    ? (x, y, z) => Math.min(sun.d(x, y, z), ownC(x, y, z))
    : cached(frames.length ? (x, y, z) => Math.min(openD(x, y, z), frameD(x, y, z)) : openD);
  const shell = cached((x, y, z) => shellD(x, y, z));
  const shellT = cached((x, y, z) => shellD(x, y, z, true));
  const iron = cached(ironD);
  const ground = o.ground || groundAt,
    gfast = o.ground || groundFast;
  return {
    sun,
    own: ownC,
    wells,
    fr,
    ev,
    open,
    shade,
    openD,
    shadeW,
    keepD,
    ground,
    gfast,
    hard,
    evC,
    light,
    frame,
    shell,
    shellT,
    iron,
    wood: (x, y, z) => Math.min(shell(x, y, z) - 0.05, iron(x, y, z) - 0.05, hard(x, y, z)),
    leaf: (x, y, z) => Math.min(shell(x, y, z), iron(x, y, z), hard(x, y, z), light(x, y, z)),
    vine: (x, y, z) => {
      const d = Math.min(shellT(x, y, z), hard(x, y, z), light(x, y, z));
      return z < -9.25 && y < 2.6 ? Math.min(d, wingFit(x, y, z)) : d;
    },
  };
}
