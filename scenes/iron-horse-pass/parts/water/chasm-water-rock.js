//
import { rng, clamp, ss, mix, vnoise } from './util.js';

const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

//
//
function rib(V, I, t, R) {
  const sx = t.fz,
    sz = -t.fx,
    yaw = Math.atan2(t.fz, t.fx),
    seed = R(),
    tone = 0.18 + 0.05 * R();
  const H = t.yTop - t.yBot,
    bottom = t.yTop - t.down,
    top = t.y;
  const NA = 14;
  //
  const base = Array.from({ length: NA }, (_, k) => 0.75 + 0.45 * R());
  const tilt = (R() - 0.5) * 1.0,
    lean = (R() - 0.5) * 0.16,
    dip = 0.2 + 0.3 * R();
  const rings = [];
  let y = top,
    course = 0;
  const total = top - bottom;
  const at = (f, l, yy) => [t.x + t.fx * f + sx * l, yy, t.z + t.fz * f + sz * l];
  while (y > bottom - 0.01 && course < 40) {
    const hc = Math.min(y - bottom, (2.5 + 4.5 * R()) * clamp(t.r / 2.2, 0.6, 1.4));
    const jit = Array.from({ length: NA }, (_, k) => base[k] * (0.85 + 0.3 * R()));
    const push = (R() - 0.5) * 1.4,
      shift = (R() - 0.5) * 0.9,
      ctone = 0.85 + 0.3 * R(),
      cw = 0.85 + 0.3 * R();
    const nsub = Math.max(1, Math.round(hc / 1.2));
    for (let s = 0; s <= nsub; s++) {
      const yy = y - (hc * s) / nsub,
        d = t.yTop - yy,
        f = clamp(d / H, 0, 1),
        e = clamp((top - yy) / total, 0, 1);
      //
      const sink = t.down < H - 0.5 ? ss(0.45, 1, e) : 0;
      const front =
        mix(d > 0 ? t.path(d) : 0, d > 0 ? Math.max(t.cliff(d), 0) + 1.5 : 0, 0.6 * ss(0.1, 0.7, f)) -
        0.6 +
        push -
        6 * sink;
      const back = Math.min(-t.r * 2.2, (d > 0 ? t.cliff(d) : -4) - 3);
      const w =
        t.r * cw * (0.85 + 0.7 * f) * (1 - 0.5 * sink) * (yy > t.yTop ? mix(0.55, 0.95, ss(top, t.yTop, yy)) : 1);
      const ring = [];
      for (let k = 0; k < NA; k++) {
        const a = (k / NA) * 6.2832,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const q = jit[k] * (1 + 0.08 * (vnoise(k * 0.7 + seed * 50, yy * 0.5, 3) - 0.5));
        //
        const ex = Math.sign(ca) * Math.abs(ca) ** 0.7,
          ey = Math.sign(sa) * Math.abs(sa) ** 0.75;
        const mid = (front + back) / 2,
          hl = (front - back) / 2;
        const lat = ey * w * q + shift + lean * Math.max(d, 0);
        const fw = mid + ex * hl * (ca > 0 ? 0.85 + 0.15 * q : 1);
        ring.push(
          at(
            fw,
            lat,
            yy +
              (course === 0 && s === 0
                ? tilt * lat * 0.5 - dip * Math.max(0, fw + 1) + (R() - 0.5) * 0.4
                : 0.25 * lat * tilt + 0.2 * (vnoise(k, course, 9) - 0.5)),
          ),
        );
      }
      rings.push({
        ring,
        c: at((front + back) / 2, shift + lean * Math.max(d, 0), yy),
        tone: ctone,
        occ: s === 0 || s === nsub ? 0.8 : 1,
      });
    }
    y -= hc;
    course++;
    if (hc <= 0.01) break;
  }
  const vert = (p, n, tn, occ) => {
    //
    const up = p[1] - t.yTop,
      h = up > 0 ? 0.7 + up * 0.9 : 0.4 + 0.8 * vnoise(p[0] * 0.4 + p[2] * 0.4, p[1] * 0.12, 21);
    V.push(p[0], p[1], p[2], h, n[0], n[1], n[2], tone * tn, occ, 0.25, 1.2, -4, seed, yaw, -Math.max(2, t.r), 0.8);
    I.push(V.length / 16 - 1);
  };
  const tri = (a, b, c, ctr, tn, occ) => {
    let n = crs(sub(b, a), sub(c, a));
    const l = Math.hypot(...n);
    if (l < 1e-7) return;
    n = n.map((v) => v / l);
    const m = sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], ctr);
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) {
      [b, c] = [c, b];
      n = n.map((v) => -v);
    }
    for (const p of [a, b, c]) {
      const r = nrm([p[0] - ctr[0], (p[1] - ctr[1]) * 0.5, p[2] - ctr[2]]);
      vert(p, nrm([n[0] + 0.4 * r[0], n[1] + 0.4 * r[1], n[2] + 0.4 * r[2]]), tn, occ);
    }
  };
  for (let j = 0; j + 1 < rings.length; j++) {
    const A = rings[j],
      B = rings[j + 1],
      ctr = [(A.c[0] + B.c[0]) / 2, (A.c[1] + B.c[1]) / 2, (A.c[2] + B.c[2]) / 2];
    for (let k = 0; k < NA; k++) {
      const k1 = (k + 1) % NA,
        o = (A.occ + B.occ) / 2;
      tri(A.ring[k], B.ring[k], A.ring[k1], ctr, A.tone, o);
      tri(A.ring[k1], B.ring[k], B.ring[k1], ctr, A.tone, o);
    }
  }
  const A = rings[0],
    cap = [A.c[0], top + 0.25 * t.r * 0.5, A.c[2]],
    ctr = [A.c[0], top - 5, A.c[2]];
  for (let k = 0; k < NA; k++) tri(cap, A.ring[k], A.ring[(k + 1) % NA], ctr, 1.1, 1);
  const Z = rings[rings.length - 1],
    c2 = [Z.c[0], Z.c[1] + 5, Z.c[2]];
  for (let k = 0; k < NA; k++) tri(Z.c, Z.ring[k], Z.ring[(k + 1) % NA], c2, 0.8, 0.7);
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

//
//
function skin(V, I, rings, ctrs, cap, attr, flat, low = -2) {
  const NA = rings[0].length,
    NR = rings.length,
    base = V.length / 16,
    P = rings.flat(),
    N = P.map(() => [0, 0, 0]),
    T = [];
  if (cap) {
    P.push(cap);
    N.push([0, 0, 0]);
  }
  const tri = (a, b, c, ctr) => {
    let n = crs(sub(P[b], P[a]), sub(P[c], P[a]));
    if (dot(n, sub(P[a], ctr)) + dot(n, sub(P[b], ctr)) + dot(n, sub(P[c], ctr)) < 0) {
      [b, c] = [c, b];
      n = n.map((v) => -v);
    }
    for (const v of [a, b, c]) {
      N[v][0] += n[0];
      N[v][1] += n[1];
      N[v][2] += n[2];
    }
    T.push(a, b, c);
  };
  for (let j = 0; j + 1 < NR; j++)
    for (let k = 0; k < NA; k++) {
      const k1 = (k + 1) % NA,
        a = j * NA + k,
        b = (j + 1) * NA + k,
        c = j * NA + k1,
        d = (j + 1) * NA + k1;
      const ctr = [0, 1, 2].map((e) => (ctrs[j][e] + ctrs[j + 1][e]) / 2);
      tri(a, b, c, ctr);
      tri(c, b, d, ctr);
    }
  if (cap) {
    const ctr = [cap[0], cap[1] - 10, cap[2]];
    for (let k = 0; k < NA; k++) tri(P.length - 1, k, (k + 1) % NA, ctr);
  }
  P.forEach((p, v) => {
    let n = nrm(N[v]);
    if (n[1] < low) n = nrm([n[0], low, n[2]]);
    const [h, tone, occ, reach] = attr(p, n, Math.min(NR - 1, (v / NA) | 0), v % NA);
    V.push(p[0], p[1], p[2], h, n[0], n[1], n[2], tone, occ, 0, reach, -4, flat[0], flat[1], flat[2], flat[3]);
  });
  for (const t of T) I.push(base + t);
}

//
function boulder(V, I, o, R) {
  const seed = R(),
    ph = seed * 80,
    yaw = R() * 6.283,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const el = 1.1 + 0.35 * R(),
    ex = o.r * el,
    ez = (o.r / el) * 1.05,
    box = 0.7 + 0.2 * R();
  const tx = (R() - 0.5) * 0.5,
    tz = (R() - 0.5) * 0.4,
    ox = (R() - 0.5) * 0.5 * ex,
    oz = (R() - 0.5) * 0.4 * ez;
  const tone = 0.2 + 0.1 * R(),
    NA = o.r > 2.5 ? 16 : o.r > 1.3 ? 12 : 8,
    NR = o.r > 2.5 ? 7 : o.r > 1.3 ? 5 : 4;
  const depth = o.depth ?? 1.2 + 0.5 * o.r,
    wetK = 0.45 + 0.5 * (o.foam ?? 0.5) + 0.35 * R();
  //
  const cuts = Array.from({ length: 5 }, (_, i) => {
    const a = i * 1.57 + R() * 0.8,
      e = i ? 0.1 + 0.6 * R() : 1.5 + 2 * R();
    return [nrm([Math.cos(a), e, Math.sin(a)]), i ? 0.72 + 0.15 * R() : 0.68 + 0.15 * R()];
  });
  const W = (lx, y, lz) => [o.x + lx * cy - lz * sy, y, o.z + lx * sy + lz * cy];
  const shape = (d) => {
    let r =
      1.08 +
      0.3 * (vnoise(d[0] * 1.2 + ph, d[2] * 1.2 + d[1], 41) - 0.5) +
      0.12 * (vnoise(d[0] * 3 + ph, d[2] * 3 + d[1] * 2, 42) - 0.5);
    for (const [n, c] of cuts) {
      const k = dot(d, n);
      if (k > 0.3) {
        const lim = c / k,
          m = Math.max(0, 0.18 - Math.abs(r - lim)) / 0.18;
        r = Math.min(r, lim) - m * m * 0.045;
      }
    }
    return r;
  };
  const rings = [],
    ctrs = [],
    sink = 0.35;
  for (let j = 1; j <= NR + 1; j++) {
    const an = Math.min(1, j / NR) * 1.5708,
      ring = [];
    for (let k = 0; k < NA; k++) {
      const a = (k / NA) * 6.2832,
        d = [Math.sin(an) * Math.cos(a), Math.cos(an), Math.sin(an) * Math.sin(a)],
        q = shape(d);
      const g = 1.2,
        hz = Math.sin(an) ** box / Math.max(Math.sin(an), 1e-3),
        up = Math.max(0, Math.cos(an)) ** box * q * g,
        lx = d[0] * hz * q * ex * (j > NR ? 1.1 : 1),
        lz = d[2] * hz * q * ez * (j > NR ? 1.1 : 1);
      const y = j > NR ? o.y - depth : o.y + o.h * ((1 + sink) * up - sink + (tx * d[0] + tz * d[2]) * d[1]);
      ring.push(W(lx + ox * d[1], y, lz + oz * d[1]));
    }
    rings.push(ring);
    ctrs.push(W(0, j > NR ? o.y - depth : o.y - o.r, 0));
  }
  skin(
    V,
    I,
    rings,
    ctrs,
    W(ox, o.y + o.h * ((1 + sink) * 1.2 * shape([0, 1, 0]) - sink), oz),
    (p, n) => {
      const h = p[1] - o.y;
      return [
        h,
        tone * (0.85 + 0.3 * vnoise(p[0] * 0.6, p[2] * 0.6 + p[1] * 0.6, 43)),
        mix(0.85, 1, ss(-0.1, 0.3 + 0.4 * o.h, h)),
        Math.max(0.25, o.h * wetK),
      ];
    },
    [seed, yaw, -Math.min(1.4, o.r), o.foam ?? 0.5],
    0.15,
  );
}

export function buildTeeth(teeth, stones = []) {
  const V = [],
    I = [];
  for (const t of teeth) rib(V, I, t, rng(t.seed + 3));
  for (const o of stones) boulder(V, I, o, rng(o.seed + 7));
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}
