import { GeoBuilder } from '../lib/mesh.js';
import { makeRng } from './util.js';

const TAU = Math.PI * 2;

function noise3(rng) {
  const p = Array.from({ length: 64 }, () => rng.next() * TAU);
  return (x, y, z) =>
    Math.sin(x * 1.7 + p[0] + Math.sin(y * 1.3 + p[1])) * Math.sin(y * 1.9 + p[2] + Math.sin(z * 1.1 + p[3])) * 0.6 +
    Math.sin(z * 3.1 + x * 2.3 + p[4]) * 0.4;
}

function finish(g) {
  g.computeNormals();
  const V = g.v,
    nv = g.nv;
  const len = (k) => Math.hypot(V[k * 16 + 3], V[k * 16 + 4], V[k * 16 + 5]);
  for (let k = 0; k < nv; k++) {
    if (len(k) > 0.5) continue;
    let best = -1,
      bd = 1e9;
    for (let j = 0; j < nv; j++) {
      if (j === k || len(j) < 0.5) continue;
      const d = Math.hypot(V[j * 16] - V[k * 16], V[j * 16 + 1] - V[k * 16 + 1], V[j * 16 + 2] - V[k * 16 + 2]);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    const o = k * 16 + 3;
    if (best >= 0) {
      V[o] = V[best * 16 + 3];
      V[o + 1] = V[best * 16 + 4];
      V[o + 2] = V[best * 16 + 5];
    } else {
      V[o] = 0;
      V[o + 1] = 1;
      V[o + 2] = 0;
    }
  }
  return g.build();
}

const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const hash1 = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const sideOf = (d) => v3.norm(v3.cross(d, [0, 1, 0]));

function limbPath(rng, start, dir, len, curve, kink, arch) {
  const N = 12,
    pts = [start.slice()];
  let d = v3.norm(dir);
  const side = sideOf(d);
  const kinkAt = kink ? 0.4 + rng.next() * 0.2 : 2;
  let kinked = false;
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    d = v3.norm([d[0] + (side[0] * curve) / N, d[1] + (arch * (0.5 - t) * 2) / N, d[2] + (side[2] * curve) / N]);
    if (!kinked && t > kinkAt) {
      d = v3.norm(v3.add(d, v3.mul(side, kink)));
      kinked = true;
    }
    pts.push(v3.add(pts[i - 1], v3.mul(d, len / N)));
  }
  return pts;
}
function pathAt(pts, t) {
  const f = Math.min(0.9999, Math.max(0, t)) * (pts.length - 1),
    i = Math.floor(f);
  return v3.lerp(pts[i], pts[i + 1], f - i);
}
function pathDir(pts, t) {
  return v3.norm(v3.sub(pathAt(pts, Math.min(1, t + 0.06)), pathAt(pts, Math.max(0, t - 0.06))));
}

function makeLimb(rng, start, dir, len, r0, o = {}) {
  const pts = limbPath(
    rng,
    start,
    dir,
    len,
    o.curve ?? (rng.next() - 0.5) * 0.6,
    o.kink || 0,
    o.arch ?? (rng.next() - 0.3) * 0.4,
  );
  const end1 = o.end1 || 'break';
  const taper = o.taper ?? (end1 === 'tip' ? 0.68 : 0.84);
  const flare = o.flare || 0;
  const bulge = o.bulge ?? 0.08 + rng.next() * 0.12,
    bph = rng.next() * TAU,
    bfr = 6 + rng.next() * 6;
  const radius = (t) =>
    r0 *
    (1 + (taper - 1) * t) *
    (1 + flare * Math.exp((-t * len) / (r0 * 1.6))) *
    (1 + bulge * Math.sin(t * bfr + bph));
  return {
    pts,
    len,
    r0,
    radius,
    end0: o.end0 || 'break',
    end1,
    seed: rng.next() * 100,
    flat: o.flat ?? 0.8 + rng.next() * 0.18,
    tone: o.tone || 1,
    off: o.off ?? rng.next() * 0.5,
  };
}

function sideLimb(rng, parent, t, ang, len, o = {}) {
  const p = pathAt(parent.pts, t),
    d = pathDir(parent.pts, t);
  const side = sideOf(d);
  const s = o.side || (rng.next() < 0.5 ? -1 : 1);
  const dir = v3.norm(
    v3.add(v3.add(v3.mul(d, Math.cos(ang)), v3.mul(side, Math.sin(ang) * s)), [
      0,
      o.lift ?? (rng.next() - 0.4) * 0.3,
      0,
    ]),
  );
  const r = parent.radius(t) * (o.rk || 0.82);
  return makeLimb(rng, p, dir, len + parent.radius(t) * 0.8, r, {
    end0: 'none',
    flare: 0.3,
    curve: -s * (0.15 + rng.next() * 0.4) * (o.curl ?? 1),
    tone: parent.tone,
    ...o,
  });
}
const stub = (rng, parent, t, o = {}) =>
  sideLimb(rng, parent, t, 0.8 + rng.next() * 0.5, parent.r0 * (0.9 + rng.next() * 1.1), {
    taper: 0.9,
    rk: 0.72,
    curl: 0.2,
    ...o,
  });
const arm = (rng, parent, t, ang, len, o = {}) =>
  sideLimb(rng, parent, t, ang, len, { end1: rng.next() < 0.3 ? 'tip' : 'break', ...o });
const trunk = (rng, len, r0, o = {}) => makeLimb(rng, [0, 0, 0], [1, 0, 0], len, r0, o);

function split(rng, L, m, a, l1, l2, o = {}) {
  const b1 = arm(rng, m, 1, a, l1, { side: 1, rk: 0.86, ...o });
  const b2 = arm(rng, m, 1, a * (0.8 + rng.next() * 0.45), l2, {
    side: -1,
    rk: 0.82,
    ...o,
    ...(l2 < m.r0 * 2.5 ? { end1: 'break', taper: 0.9 } : {}),
  });
  L.push(b1, b2);
  return [b1, b2];
}

const FORK = { end1: 'none', taper: 0.92 };
const STAG_FORMS = {
  stub: (rng) => {
    const m = trunk(rng, rng.range(0.07, 0.1), rng.range(0.019, 0.023), { taper: 0.9 });
    return [m, stub(rng, m, rng.range(0.35, 0.65), { lift: 0.3 })];
  },
  fork: (rng) => {
    const m = trunk(rng, rng.range(0.06, 0.1), rng.range(0.02, 0.024), FORK),
      L = [m];
    const [b1] = split(rng, L, m, rng.range(0.45, 0.65), rng.range(0.08, 0.12), rng.range(0.05, 0.1));
    L.push(rng.next() < 0.5 ? stub(rng, m, 0.4) : stub(rng, b1, 0.55, { side: 1 }));
    return L;
  },
  half: (rng) => {
    const m = trunk(rng, rng.range(0.05, 0.08), rng.range(0.02, 0.024), FORK),
      L = [m];
    split(rng, L, m, rng.range(0.5, 0.7), rng.range(0.07, 0.1), rng.range(0.02, 0.035));
    return L;
  },
  antler: (rng) => {
    const m = trunk(rng, rng.range(0.22, 0.28), rng.range(0.019, 0.022), {
        taper: 0.72,
        curve: (rng.next() - 0.5) * 0.9,
      }),
      s = rng.next() < 0.5 ? 1 : -1;
    return [
      m,
      arm(rng, m, 0.3, rng.range(0.7, 0.95), rng.range(0.07, 0.11), { side: s }),
      arm(rng, m, 0.62, rng.range(0.6, 0.9), rng.range(0.05, 0.09), { side: -s, lift: 0.25 }),
      stub(rng, m, 0.82, { side: s, lift: 0.5 }),
    ];
  },
  twice: (rng) => {
    const m = trunk(rng, rng.range(0.05, 0.07), rng.range(0.022, 0.025), FORK),
      L = [m];
    const b1 = sideLimb(rng, m, 1, 0.5, 0.05, { side: 1, rk: 0.88, ...FORK });
    L.push(b1, arm(rng, m, 1, 0.6, rng.range(0.08, 0.11), { side: -1, rk: 0.85 }));
    split(rng, L, b1, 0.55, rng.range(0.05, 0.08), rng.range(0.04, 0.07));
    return L;
  },
  elbow: (rng) => {
    const k = (rng.next() < 0.5 ? -1 : 1) * rng.range(0.8, 1.2);
    const m = trunk(rng, rng.range(0.15, 0.2), rng.range(0.019, 0.022), { kink: k, curve: 0 });
    return [m, stub(rng, m, 0.5, { side: k > 0 ? -1 : 1 }), stub(rng, m, 0.2, { lift: 0.8 })];
  },
  base: (rng) => {
    const m = trunk(rng, rng.range(0.08, 0.11), rng.range(0.026, 0.03), { taper: 0.8, flare: 0.25 });
    return [
      m,
      arm(rng, m, 0.4, 0.9, rng.range(0.05, 0.08), { side: 1, rk: 0.72 }),
      arm(rng, m, 0.7, 0.8, rng.range(0.04, 0.07), { side: -1, rk: 0.72 }),
      stub(rng, m, 0.55, { lift: 1.4 }),
    ];
  },
  tee: (rng) => {
    const m = trunk(rng, rng.range(0.14, 0.18), rng.range(0.019, 0.022), { end1: rng.next() < 0.5 ? 'tip' : 'break' });
    return [
      m,
      arm(rng, m, rng.range(0.4, 0.6), rng.range(0.8, 1.1), rng.range(0.06, 0.09)),
      stub(rng, m, 0.2, { lift: 0.6 }),
    ];
  },
  lump: (rng) => {
    const r = rng.range(0.028, 0.036),
      m = trunk(rng, r * rng.range(1.6, 2.6), r, {
        end0: 'tip',
        end1: 'tip',
        taper: rng.range(0.7, 0.95),
        bulge: 0.16,
        flat: rng.range(0.6, 0.8),
        curve: (rng.next() - 0.5) * 0.8,
      });
    return [
      m,
      sideLimb(rng, m, rng.range(0.3, 0.7), rng.range(0.9, 1.4), r * rng.range(0.3, 0.8), {
        end1: 'tip',
        taper: 0.75,
        rk: 0.7,
        curl: 0.2,
        bulge: 0.15,
        flat: 0.75,
      }),
      sideLimb(rng, m, rng.range(0.4, 0.6), 1.0, r * 0.3, { end1: 'tip', taper: 0.7, rk: 0.6, lift: 1.6, curl: 0.1 }),
    ];
  },
  slab: (rng) => {
    const r = rng.range(0.036, 0.046),
      m = trunk(rng, r * rng.range(1.8, 2.8), r, {
        taper: rng.range(0.6, 0.85),
        bulge: 0.14,
        flat: 0.42,
        curve: (rng.next() - 0.5) * 0.7,
        arch: 0.1,
      });
    return [
      m,
      sideLimb(rng, m, rng.range(0.3, 0.6), rng.range(0.8, 1.2), r * 0.5, {
        taper: 0.7,
        rk: 0.6,
        curl: 0.2,
        flat: 0.5,
        lift: 0,
        arch: 0,
      }),
    ];
  },
  clump: (rng) => {
    const m = trunk(rng, 0.1, 0.03, { ...FORK, flare: 0.3 }),
      L = [m];
    const [b1, b2] = split(rng, L, m, 0.6, 0.15, 0.13);
    L.push(
      arm(rng, b1, 0.45, 0.8, 0.08, { side: 1 }),
      arm(rng, b2, 0.5, 0.8, 0.07, { side: -1 }),
      arm(rng, m, 0.9, 0.5, 0.09, { lift: 1.1, rk: 0.75 }),
      stub(rng, b1, 0.7, { side: -1, lift: 0.6 }),
    );
    return L;
  },
};

function limbMesh(g, L, lod, coarse) {
  const sides = (coarse ? [6, 4, 3] : [7, 5, 4])[lod];
  const segLen = (coarse ? [0.024, 0.05, 0.14] : [0.014, 0.035, 0.11])[lod];
  const segs = Math.max(lod === 2 ? 1 : 2, Math.min([12, 5, 2][lod], Math.round(L.len / segLen)));
  const knob = [0.09, 0.07, 0][lod];
  const grow = [1, 1.06, 1.25][lod];
  const cols = Math.max(5, Math.min(30, Math.round((TAU * L.r0) / 0.0085)));
  const ringT = [];
  for (let i = 0; i <= segs; i++) ringT.push(i / segs);
  const tip = L.end1 === 'tip';
  const extra = tip && lod < 2 ? 1 : 0;
  const total = ringT.length + extra;
  let prevN = null,
    prev = -1,
    F0,
    F1,
    r0i,
    r1i;
  const slant = (hash1(L.seed) - 0.5) * 0.7,
    slantA = hash1(L.seed + 3) * TAU;
  for (let i = 0; i < total; i++) {
    const isTip = i >= ringT.length,
      t = isTip ? 1 : ringT[i];
    const d = pathDir(L.pts, t);
    let p = pathAt(L.pts, t),
      r = L.radius(t) * grow,
      along = t * L.len + L.off;
    if (isTip) {
      p = v3.add(p, v3.mul(d, r * 0.6));
      along += r * 0.6;
      r *= 0.62;
    }
    let nn = prevN || [0, 1, 0];
    nn = v3.norm(v3.sub(nn, v3.mul(d, v3.dot(nn, d))));
    prevN = nn;
    const bb = v3.cross(d, nn);
    const endBreak = (i === 0 && L.end0 === 'break') || (i === ringT.length - 1 && L.end1 === 'break');
    const first = g.nv;
    for (let s = 0; s <= sides; s++) {
      const ss = s % sides,
        an = (ss / sides) * TAU + (sides === 4 && lod === 2 ? 0.785 : 0);
      const c = Math.cos(an),
        sn = Math.sin(an);
      let k = 1 + 0.07 * Math.sin(an * 2 + L.seed) + 0.05 * Math.sin(an * 3 + t * 5 + L.seed * 2);
      let lean = 0,
        ao = 1;
      if (knob > 0 && !isTip && !endBreak) {
        const kb = knob * (((i + ss) & 1) === 0 ? 1 : 0.2) * (0.5 + hash1(L.seed + i * 7.13 + ss * 3.71));
        k += kb - knob * 0.5;
        lean = kb * 0.8;
        ao = 0.85 + 0.15 * Math.min(1, kb / knob);
      }
      const tri3 = sides === 3,
        cn = tri3 ? 0.2 + 0.8 * c : c,
        snn = tri3 ? sn * 1.1 : sn;
      const dx = nn[0] * cn + bb[0] * snn,
        dy = nn[1] * cn + bb[1] * snn,
        dz = nn[2] * cn + bb[2] * snn;
      const rr = r * k,
        rx = nn[0] * c * L.flat + bb[0] * sn,
        ry = nn[1] * c * L.flat + bb[1] * sn,
        rz = nn[2] * c * L.flat + bb[2] * sn;
      let ax = r * lean;
      if (endBreak)
        ax +=
          r * (slant * Math.cos(an + slantA + i) + (lod < 2 ? (hash1(L.seed * 3.1 + ss * 5.3 + i) - 0.5) * 0.35 : 0));
      if (dy < -0.2) ao *= 0.8;
      if (L.end0 === 'none' && t * L.len < L.r0 * 1.5) ao *= 0.8;
      const tn = L.tone;
      g.vert(
        p[0] + rx * rr + d[0] * ax,
        p[1] + ry * rr + d[1] * ax,
        p[2] + rz * rr + d[2] * ax,
        dx,
        dy,
        dz,
        along,
        s / sides,
        tn,
        tn,
        tn,
        ao,
        0,
        cols,
        0,
        1,
      );
    }
    if (prev >= 0)
      for (let s = 0; s < sides; s++) {
        const a = prev + s,
          b = a + 1,
          e = first + s,
          f = e + 1;
        g.tri(a, b, f);
        g.tri(a, f, e);
      }
    prev = first;
    if (i === 0) {
      F0 = { p, d, r };
      r0i = first;
    }
    F1 = { p, d, r };
    r1i = first;
  }
  const cap = (ri, F, sign, type) => {
    const d = v3.mul(F.d, sign),
      brk = type === 'break';
    let base = ri;
    const tn = brk ? Math.min(1.2, L.tone * 1.2) : L.tone;
    if (brk) {
      base = g.nv;
      for (let s = 0; s < sides; s++) {
        const o = (ri + s) * 16,
          V = g.v;
        g.vert(V[o], V[o + 1], V[o + 2], d[0], d[1], d[2], 0, 0, tn, tn * 0.98, tn * 0.95, 1, 0, cols, 1, 1);
      }
      if (lod === 2) {
        for (let s = 1; s < sides - 1; s++)
          sign > 0 ? g.tri(base, base + s, base + s + 1) : g.tri(base, base + s + 1, base + s);
        return;
      }
    }
    const cp = v3.add(F.p, v3.mul(d, F.r * (brk ? -0.12 : 0.45)));
    const ctr = g.vert(
      cp[0],
      cp[1],
      cp[2],
      d[0],
      d[1],
      d[2],
      brk ? 0 : L.len + L.off,
      brk ? 0 : 0.5,
      tn,
      tn,
      tn,
      brk ? 0.85 : 1,
      0,
      cols,
      brk ? 1 : 0,
      1,
    );
    for (let s = 0; s < sides; s++) {
      const a = base + s,
        b = base + ((s + 1) % sides);
      sign > 0 ? g.tri(ctr, a, b) : g.tri(ctr, b, a);
    }
  };
  if (L.end0 !== 'none') cap(r0i, F0, -1, L.end0);
  cap(r1i, F1, 1, L.end1);
}

function tangle(rng) {
  const forms = ['fork', 'half', 'tee', 'elbow', 'stub', 'antler'],
    L = [];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const part = STAG_FORMS[forms[Math.floor(rng.next() * forms.length)]](rng);
    const a = i * 1.9 + rng.next(),
      ca = Math.cos(a),
      sa = Math.sin(a);
    const ox = Math.cos(i * 2.4) * 0.07 - 0.08 * ca,
      oz = Math.sin(i * 2.4) * 0.07 - 0.08 * sa,
      oy = i * 0.022;
    const pitch = i ? rng.range(-0.15, 0.25) : 0,
      tone = rng.range(0.82, 1.15);
    for (const l of part) {
      l.pts = l.pts.map(([x, y, z]) => [ox + x * ca - z * sa, oy + y + (x - 0.08) * pitch, oz + x * sa + z * ca]);
      l.tone = tone;
      L.push(l);
    }
  }
  return L;
}

const stagCache = new Map();
function staghorn(seed, lod, form) {
  const key = seed + form;
  let limbs = stagCache.get(key);
  if (!limbs) {
    limbs = (form === 'tangle' ? tangle : STAG_FORMS[form])(makeRng(seed));
    if (form !== 'lump' && form !== 'slab' && form !== 'clump') {
      const gk = form === 'tangle' ? 1 : 0.8 + 0.4 * hash1(seed * 1.37);
      for (const l of limbs) {
        const r = l.radius;
        l.r0 *= gk;
        l.radius = (t) => r(t) * gk;
      }
    }
    let lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const L of limbs)
      for (let i = 0; i <= 6; i++) {
        const p = pathAt(L.pts, i / 6),
          r = L.radius(i / 6);
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], p[a] - r);
          hi[a] = Math.max(hi[a], p[a] + r);
        }
      }
    const axis = (limbs[0].pts[0][1] + limbs[0].pts[12][1]) / 2;
    const girth = limbs[0].r0 * (form === 'lump' || form === 'slab' ? limbs[0].flat : 1);
    const shift = [-(lo[0] + hi[0]) / 2, girth * 0.6 - axis, -(lo[2] + hi[2]) / 2];
    for (const L of limbs) L.pts = L.pts.map((p) => v3.add(p, shift));
    limbs.size = Math.max(hi[0] - lo[0], hi[2] - lo[2]);
    limbs.thick = girth * 2;
    stagCache.set(key, limbs);
  }
  const g = new GeoBuilder(512);
  for (const L of limbs) limbMesh(g, L, lod, form === 'tangle');
  const m = g.build();
  m.size = limbs.size;
  m.thick = limbs.thick;
  return m;
}

function icosphere(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map((v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  });
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 4, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let s = 0; s < sub; s++) {
    const mid = new Map();
    const NF = [];
    const m = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      if (mid.has(k)) return mid.get(k);
      const v = [(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2];
      const l = Math.hypot(...v);
      V.push(v.map((x) => x / l));
      mid.set(k, V.length - 1);
      return V.length - 1;
    };
    for (const [a, b, c] of F) {
      const ab = m(a, b),
        bc = m(b, c),
        ca = m(c, a);
      NF.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    F = NF;
  }
  return { V, F };
}

function chunk(seed, lod, shape) {
  const rng = makeRng(seed);
  const { V, F } = icosphere([3, 2, 1][lod]);
  const nz = noise3(rng);
  const g = new GeoBuilder(V.length);
  const sx = shape.sx,
    sy = shape.sy,
    sz = shape.sz;
  const cuts = Array.from({ length: (shape.cuts || 3) + 3 }, () => {
    const v = [rng.next() - 0.5, rng.next() - 0.4, rng.next() - 0.5];
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l, 0.5 + rng.next() * 0.3];
  });
  for (const v of V) {
    let r =
      1 +
      0.16 * nz(v[0] * 1.5, v[1] * 1.5, v[2] * 1.5) +
      0.1 * nz(v[0] * 4, v[1] * 4, v[2] * 4) +
      0.05 * nz(v[0] * 9, v[1] * 9, v[2] * 9);
    for (const c of cuts) {
      const d = v[0] * c[0] + v[1] * c[1] + v[2] * c[2];
      if (d * r > c[3]) r = c[3] / d;
    }
    let x = v[0] * r * sx,
      y = v[1] * r * sy,
      z = v[2] * r * sz;
    if (y < -sy * 0.35) y = -sy * 0.35 + (y + sy * 0.35) * 0.3;
    const ao = 0.55 + 0.45 * Math.min(1, Math.max(0, (v[1] + 0.6) / 1.2));
    g.vert(x, y, z, v[0], v[1], v[2], x, z, 1, 1, 1, ao, 0, 0, 0, shape.kind || 2);
  }
  for (const [a, b, c] of F) g.tri(a, b, c);
  return finish(g);
}

function bivalve(seed, lod, broken) {
  const rng = makeRng(seed);
  const g = new GeoBuilder(256);
  const R = 0.022 + rng.next() * 0.01;
  const ribs = 14 + Math.floor(rng.next() * 10);
  const na = [Math.min(ribs * 2, 32), 12, 6][lod],
    nr = [4, 2, 1][lod];
  const spread = 1.9 + rng.next() * 0.5;
  const dome = 0.35 + rng.next() * 0.2;
  const thick = 0.0015;
  const cutA = broken ? 0.3 + rng.next() * 0.4 : 2;
  const grid = (inner) => {
    const ids = [];
    for (let j = 0; j <= nr; j++) {
      const row = [];
      const rr = j / nr;
      for (let i = 0; i <= na; i++) {
        const u = i / na;
        let a = (u - 0.5) * spread;
        let r = R * (0.08 + 0.92 * rr) * (1 - 0.18 * Math.pow(Math.abs(u - 0.5) * 2, 2));
        if (broken && u > cutA) r *= 0.55 + 0.2 * Math.sin(u * 40);
        const rib = lod < 2 ? Math.cos(u * ribs * TAU) * 0.5 + 0.5 : 0.5;
        const x = Math.sin(a) * r,
          z = Math.cos(a) * r - R * 0.45;
        let y = dome * R * (1 - rr * rr) * 0.9 + rib * 0.0012 * rr * (lod < 2 ? 1 : 0);
        y += 0.0;
        if (inner) y -= thick * (1 - rr * 0.5);
        const ao = inner ? 0.75 : 0.85 + 0.15 * rib;
        row.push(g.vert(x, inner ? y : y, z, 0, inner ? -1 : 1, 0, u, rr, 1, 1, 1, ao, inner ? 2 : 1, u * ribs, rr, 3));
      }
      ids.push(row);
    }
    return ids;
  };
  const top = grid(false),
    bot = lod === 0 ? grid(true) : null;
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < na; i++) {
      g.tri(top[j][i], top[j + 1][i], top[j + 1][i + 1]);
      g.tri(top[j][i], top[j + 1][i + 1], top[j][i + 1]);
      if (bot) {
        g.tri(bot[j][i], bot[j + 1][i + 1], bot[j + 1][i]);
        g.tri(bot[j][i], bot[j][i + 1], bot[j + 1][i + 1]);
      }
    }
  if (bot)
    for (let i = 0; i < na; i++) {
      const a = top[nr][i],
        b = top[nr][i + 1],
        c = bot[nr][i + 1],
        d = bot[nr][i];
      g.tri(a, d, c);
      g.tri(a, c, b);
    }
  return finish(g);
}

function gastropod(seed, lod, kind) {
  const rng = makeRng(seed);
  const g = new GeoBuilder(256);
  const na = [10, 6, 4][lod],
    nl = [8, 4, 2][lod];
  const L = kind === 'cone' ? 0.045 : kind === 'cowrie' ? 0.04 : 0.05;
  const ids = [];
  for (let j = 0; j <= nl; j++) {
    const t = j / nl;
    let r,
      y0 = 0;
    if (kind === 'cone') r = L * 0.32 * (t < 0.15 ? Math.sin((t / 0.15) * 1.57) * 0.9 + 0.1 : 1 - (t - 0.15) * 0.95);
    else if (kind === 'cowrie') r = L * 0.36 * Math.pow(Math.sin(Math.PI * Math.min(0.98, t * 0.96 + 0.02)), 0.7);
    else r = L * 0.22 * Math.pow(t, 0.8) * (1 + 0.12 * Math.sin(t * 30)) * (t > 0.9 ? (1 - t) * 10 : 1);
    const row = [];
    for (let i = 0; i <= na; i++) {
      const a = (i / na) * TAU;
      let y = Math.sin(a) * r,
        z = Math.cos(a) * r;
      if (kind === 'cowrie' && y < 0) y *= 0.35;
      if (kind === 'cone') {
        y *= 0.95;
      }
      const x = (t - 0.5) * L;
      row.push(
        g.vert(
          x,
          y + y0,
          z,
          0,
          Math.sin(a),
          Math.cos(a),
          t,
          i / na,
          1,
          1,
          1,
          y < 0 ? 0.7 : 1,
          1,
          t,
          i / na,
          kind === 'cowrie' ? 5 : 4,
        ),
      );
    }
    ids.push(row);
  }
  for (let j = 0; j < nl; j++)
    for (let i = 0; i < na; i++) {
      g.tri(ids[j][i], ids[j][i + 1], ids[j + 1][i + 1]);
      g.tri(ids[j][i], ids[j + 1][i + 1], ids[j + 1][i]);
    }
  return finish(g);
}

function halimeda(seed, lod) {
  const rng = makeRng(seed);
  const g = new GeoBuilder(256);
  const n = [7, 5, 3][lod],
    seg = [7, 5, 3][lod];
  for (let k = 0; k < n; k++) {
    const cx = (rng.next() - 0.5) * 0.05,
      cz = (rng.next() - 0.5) * 0.05,
      a0 = rng.next() * TAU;
    const R = 0.006 + rng.next() * 0.005;
    const tilt = (rng.next() - 0.5) * 0.5;
    const cy = k * 0.0006;
    const c = g.vert(cx, cy + 0.0008, cz, 0, 1, 0, 0.5, 0.5, 1, 1, 1, 1, 1, 0, 0, 6);
    const ring = [];
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 1.25 - Math.PI * 0.125;
      const rr = R * (0.8 + 0.2 * Math.sin(a * 3));
      const lx = Math.cos(a) * rr,
        lz = Math.sin(a) * rr * 0.8;
      const x = cx + lx * Math.cos(a0) - lz * Math.sin(a0),
        z = cz + lx * Math.sin(a0) + lz * Math.cos(a0);
      ring.push(
        g.vert(x, cy + lx * tilt, z, 0, 1, 0, 0.5 + (lx / R) * 0.5, 0.5 + (lz / R) * 0.5, 1, 1, 1, 0.9, 1, 1, 0, 6),
      );
    }
    for (let s = 0; s < seg; s++) {
      g.tri(c, ring[s + 1], ring[s]);
      g.tri(c, ring[s], ring[s + 1]);
    }
  }
  return finish(g);
}

const plateCache = new Map();
function plateShape(seed) {
  let S = plateCache.get(seed);
  if (S) return S;
  const rng = makeRng(seed);
  const R = 0.06 + rng.next() * 0.03;
  const nCut = 3 + Math.floor(rng.next() * 3);
  const cuts = Array.from({ length: nCut }, (_, i) => [((i + rng.next() * 0.7) / nCut) * TAU, 0.5 + rng.next() * 0.38]);
  const chips = Array.from({ length: 5 + Math.floor(rng.next() * 4) }, () => [
    rng.next() * TAU,
    0.06 + rng.next() * 0.12,
    0.05 + rng.next() * 0.1,
  ]);
  const ph = Array.from({ length: 8 }, () => rng.next() * TAU);
  const smin = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };
  const outline = (a) => {
    let r =
      R * (0.92 + 0.1 * Math.sin(a * 2 + ph[0]) + 0.06 * Math.sin(a * 3 + ph[1]) + 0.035 * Math.sin(a * 7 + ph[2]));
    let brk = 0;
    for (const [ca, cd] of cuts) {
      const c = Math.cos(a - ca);
      if (c > 0.15) {
        const rc = ((R * cd) / c) * (1 + 0.04 * Math.sin(a * 11 + ca * 5));
        if (rc < r) brk = Math.max(brk, Math.min(1, (r - rc) / (R * 0.15)));
        r = smin(r, rc, R * 0.18);
      }
    }
    for (const [ca, cw, cd] of chips) {
      let d = Math.abs(a - ca) % TAU;
      if (d > Math.PI) d = TAU - d;
      r *= 1 - cd * Math.exp(-(d * d) / (cw * cw));
    }
    return { r, brk };
  };
  const ga = rng.next() * TAU;
  const origin = [Math.cos(ga) * R * 1.3, Math.sin(ga) * R * 1.0];
  const ta = rng.next() * TAU;
  S = {
    R,
    outline,
    origin,
    ph,
    th: 0.011 + rng.next() * 0.006,
    dome: (rng.next() < 0.65 ? 1 : -0.6) * (0.006 + rng.next() * 0.006),
    tilt: [Math.cos(ta), Math.sin(ta)],
    tiltAmt: 0.12 + rng.next() * 0.1,
    ridges: 26 + Math.floor(rng.next() * 14),
    squash: 0.72 + rng.next() * 0.15,
  };
  plateCache.set(seed, S);
  return S;
}

function plate(seed, lod) {
  const S = plateShape(seed);
  const g = new GeoBuilder(512);
  const na = [36, 16, 8][lod];
  const rings = [[0.3, 0.55, 0.75, 0.88, 0.95], [0.55, 0.9], [0.85]][lod];
  const { R, ph, th } = S;
  const ridgeK = [1, 0.5, 0][lod];
  const surf = (x, z, f) => {
    const rx = x - S.origin[0],
      rz = z - S.origin[1];
    const ra = Math.atan2(rz, rx),
      rr = Math.hypot(rx, rz);
    const ridge = Math.sin(ra * S.ridges * 2 + Math.sin(rr * 90 + ph[3]) * 1.5);
    const lump = Math.sin(x * 160 + ph[4]) * Math.sin(z * 150 + ph[5]) + 0.5 * Math.sin(x * 310 + z * 230 + ph[6]);
    let y = S.dome * (1 - f * f) + 0.004 * Math.sin((x / R) * 2.2 + ph[7]) * Math.cos((z / R) * 1.8 + ph[0]);
    y += (x * S.tilt[0] + z * S.tilt[1]) * S.tiltAmt;
    const t = th * (1.15 - 0.35 * f) * (1 + 0.15 * Math.sin(x * 60 + ph[2]));
    const relief = ridgeK * (0.0016 * ridge + 0.0012 * lump) * (1 - f * f * 0.5);
    return { y, t, relief, ridge };
  };
  const lift = 0.0095;
  const edge = [];
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU;
    const o = S.outline(a);
    edge.push({ x: Math.cos(a) * o.r, z: Math.sin(a) * o.r * S.squash, brk: o.brk });
  }
  const V = (x, y, z, rim, brk, ao, shade = 1) => {
    const hy = y + lift;
    return g.vert(
      x,
      hy,
      z,
      0,
      1,
      0,
      x - S.origin[0],
      z - S.origin[1],
      shade,
      shade,
      shade,
      ao,
      rim,
      Math.max(0, Math.min(32, hy * 1000 + 16)),
      brk,
      7,
    );
  };
  const c0 = surf(0, 0, 0);
  const ct = V(0, c0.y + c0.t * 0.5 + c0.relief, 0, 0, 0, 1);
  const top = rings.map((f) =>
    edge.map((e) => {
      const x = e.x * f,
        z = e.z * f;
      const s = surf(x, z, f);
      const bev = f > 0.9 ? (f - 0.9) * 2.5 : 0;
      const ao = 0.92 + 0.08 * s.ridge * ridgeK;
      return V(x, s.y + s.t * (0.5 - bev * 0.5) + s.relief, z, Math.max(0, (f - 0.6) / 0.4), 0, ao);
    }),
  );
  const mid = edge.map((e) => {
    const s = surf(e.x, e.z, 1);
    return V(e.x, s.y - s.t * 0.05, e.z, 1, e.brk * 0.8, 0.8, 1 + 0.08 * e.brk);
  });
  const low = edge.map((e) => {
    const s = surf(e.x * 0.94, e.z * 0.94, 1);
    return V(e.x * 0.94, s.y - s.t * 0.5, e.z * 0.94, 1, e.brk * 0.5, 0.6);
  });
  const cb = V(0, c0.y - c0.t * 0.5, 0, 0, 0, 0.5);
  const band = (A, B) => {
    for (let i = 0; i < na; i++) {
      const j = (i + 1) % na;
      g.tri(A[i], A[j], B[j]);
      g.tri(A[i], B[j], B[i]);
    }
  };
  for (let i = 0; i < na; i++) g.tri(ct, top[0][(i + 1) % na], top[0][i]);
  for (let k = 0; k < top.length - 1; k++) band(top[k], top[k + 1]);
  band(top[top.length - 1], mid);
  band(mid, low);
  for (let i = 0; i < na; i++) g.tri(cb, low[i], low[(i + 1) % na]);
  return finish(g);
}

export function buildRubbleVariants() {
  const defs = [
    { id: 'stub11', make: (l) => staghorn(11, l, 'stub'), kind: 'branch' },
    { id: 'fork21', make: (l) => staghorn(21, l, 'fork'), kind: 'branch' },
    { id: 'fork22', make: (l) => staghorn(22, l, 'fork'), kind: 'branch' },
    { id: 'lump28', make: (l) => staghorn(28, l, 'lump'), kind: 'branch' },
    { id: 'half23', make: (l) => staghorn(23, l, 'half'), kind: 'branch' },
    { id: 'slab29', make: (l) => staghorn(29, l, 'slab'), kind: 'branch' },
    { id: 'antler24', make: (l) => staghorn(24, l, 'antler'), kind: 'branch' },
    { id: 'antler25', make: (l) => staghorn(25, l, 'antler'), kind: 'branch' },
    { id: 'twice30', make: (l) => staghorn(30, l, 'twice'), kind: 'branch' },
    { id: 'twice31', make: (l) => staghorn(31, l, 'twice'), kind: 'branch' },
    { id: 'fork32', make: (l) => staghorn(32, l, 'fork'), kind: 'branch' },
    { id: 'base27', make: (l) => staghorn(27, l, 'base'), kind: 'branch' },
    { id: 'tee13', make: (l) => staghorn(13, l, 'tee'), kind: 'branch' },
    { id: 'elbow26', make: (l) => staghorn(26, l, 'elbow'), kind: 'branch' },
    { id: 'clump35', make: (l) => staghorn(35, l, 'clump'), kind: 'tangle' },
    { id: 'clump36', make: (l) => staghorn(36, l, 'clump'), kind: 'tangle' },
    { id: 'tangle37', make: (l) => staghorn(37, l, 'tangle'), kind: 'tangle' },
    { id: 'tangle38', make: (l) => staghorn(38, l, 'tangle'), kind: 'tangle' },
    { id: 'tangle39', make: (l) => staghorn(39, l, 'tangle'), kind: 'tangle' },
    {
      id: 'block0',
      make: (l) => chunk(41, l, { sx: 0.32, sy: 0.2, sz: 0.25, cuts: 4, big: true, kind: 8 }),
      kind: 'block',
      size: 0.64,
    },
    {
      id: 'block1',
      make: (l) => chunk(42, l, { sx: 0.28, sy: 0.16, sz: 0.2, cuts: 5, big: true, kind: 8 }),
      kind: 'block',
      size: 0.56,
    },
    { id: 'plate0', make: (l) => plate(51, l), kind: 'plate', size: 0.13 },
    { id: 'plate1', make: (l) => plate(52, l), kind: 'plate', size: 0.13 },
    { id: 'bivalve0', make: (l) => bivalve(61, l, false), kind: 'shell', size: 0.05 },
    { id: 'bivalve1', make: (l) => bivalve(62, l, true), kind: 'shell', size: 0.05 },
    { id: 'cone0', make: (l) => gastropod(71, l, 'cone'), kind: 'shell', size: 0.045 },
    { id: 'cowrie0', make: (l) => gastropod(72, l, 'cowrie'), kind: 'shell', size: 0.04 },
    { id: 'halimeda0', make: (l) => halimeda(81, l), kind: 'halimeda', size: 0.05 },
  ];
  return defs.map((d) => {
    const lods = [0, 1, 2].map((l) => d.make(l));
    return { id: d.id, kind: d.kind, size: d.size || lods[0].size, thick: lods[0].thick, lods };
  });
}
