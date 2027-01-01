import { Mesh, makeRng, clamp, mix, ss, hash, noise, TAU } from '../../gen/plants-flora.js';
import { WL } from './read.js';
import { seams } from './seams.js';

export const GROW = {
  gap: 0.76,
  move: 0.1,
  drop: 0.45,
  shrink: 0.88,
  cover: 1.03,
  size: 1.0,
  maxR: 0.19,
  tilt: 0.03,
  prop: 0.13,
  lift: 0.14,
  cup: 0,
  form: 1,
  vary: 1,
  group: 1,
  seed: 7,
};

const inLane = (x, z) =>
  (z < -0.1 && x < 1.2 * ss(-2.6, -1.2, z) && x > -2.75 + Math.max(0, z + 1.0) * 1.1) ||
  Math.hypot(x + 2.15, z + 2.05) < 0.8;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const gv = (r, k) => clamp(r.gauss(), -2, 2) * k;
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sc3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const COOL = [0.021, 0.053, 0.021],
  MID = [0.029, 0.056, 0.0165],
  WARM = [0.037, 0.057, 0.014],
  OLIVE = [0.039, 0.052, 0.018];
const BRONZE = [0.054, 0.04, 0.018],
  RED = [0.054, 0.03, 0.02];
const STALK = [0.04, 0.03, 0.018];

class Field {
  constructor(box, c) {
    this.x0 = box[0];
    this.z0 = box[1];
    this.c = c;
    this.nx = Math.ceil((box[2] - box[0]) / c);
    this.nz = Math.ceil((box[3] - box[1]) / c);
    this.H = new Float32Array(this.nx * this.nz).fill(-1);
    this.I = new Int16Array(this.nx * this.nz).fill(-1);
  }
  k(x, z) {
    const i = Math.floor((x - this.x0) / this.c),
      j = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  get(x, z) {
    const k = this.k(x, z);
    return k < 0 ? -1 : this.H[k];
  }
  max(x, z, r) {
    const s = Math.round(r / this.c),
      i0 = Math.floor((x - this.x0) / this.c),
      j0 = Math.floor((z - this.z0) / this.c);
    let b = -1;
    for (let j = Math.max(0, j0 - s); j <= Math.min(this.nz - 1, j0 + s); j++)
      for (let i = Math.max(0, i0 - s); i <= Math.min(this.nx - 1, i0 + s); i++) {
        const h = this.H[j * this.nx + i];
        if (h > b) b = h;
      }
    return b;
  }
  put(d, I, i0, i1, id) {
    const c = this.c,
      nx = this.nx,
      nz = this.nz;
    for (let t = i0; t < i1; t += 3) {
      const a = I[t] * 20,
        b = I[t + 1] * 20,
        e = I[t + 2] * 20;
      const ax = (d[a] - this.x0) / c - 0.5,
        az = (d[a + 2] - this.z0) / c - 0.5,
        bx = (d[b] - this.x0) / c - 0.5,
        bz = (d[b + 2] - this.z0) / c - 0.5,
        cx = (d[e] - this.x0) / c - 0.5,
        cz = (d[e + 2] - this.z0) / c - 0.5;
      const ay = d[a + 1] - WL,
        by = d[b + 1] - WL,
        cy = d[e + 1] - WL,
        det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-9) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.01)),
        x1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) + 0.01)),
        z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.01)),
        z1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz) + 0.01));
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const px = i - ax,
            pz = j - az,
            u = (px * (cz - az) - (cx - ax) * pz) / det,
            w = ((bx - ax) * pz - px * (bz - az)) / det;
          if (u < -0.01 || w < -0.01 || u + w > 1.01) continue;
          const y = ay + (by - ay) * u + (cy - ay) * w,
            k = j * nx + i;
          if (y > this.H[k]) {
            this.H[k] = y;
            this.I[k] = id;
          }
        }
    }
  }
}

export function cover(pads, box, c = 0.02) {
  const nx = Math.ceil((box[2] - box[0]) / c),
    nz = Math.ceil((box[3] - box[1]) / c),
    N = new Uint8Array(nx * nz);
  for (const p of pads) {
    const r = p.R * 0.97;
    for (let j = Math.max(0, Math.floor((p.z - r - box[1]) / c)); j < Math.min(nz, (p.z + r - box[1]) / c); j++)
      for (let i = Math.max(0, Math.floor((p.x - r - box[0]) / c)); i < Math.min(nx, (p.x + r - box[0]) / c); i++)
        if (Math.hypot(box[0] + (i + 0.5) * c - p.x, box[1] + (j + 0.5) * c - p.z) < r) N[j * nx + i]++;
  }
  let a = 0,
    b = 0;
  for (const v of N) {
    if (v) a++;
    if (v > 1) b++;
  }
  return { area: a * c * c, twice: a ? b / a : 0 };
}

export function grow(K, shore, eyes, o = {}) {
  const G = { ...GROW, ...o },
    R0 = makeRng(G.seed * 977 + 13);
  const xs = K.pads.map((p) => p.x),
    zs = K.pads.map((p) => p.z);
  const box = [Math.min(...xs) - 0.5, Math.min(...zs) - 0.5, Math.max(...xs) + 0.5, Math.max(...zs) + 0.5];
  const before = cover(K.pads, box);
  const flowers = [
    ...K.blooms.map((b) => ({ ...b, bloom: true, reach: b.ext * 0.85 })),
    ...K.buds.map((b) => ({ ...b, bloom: false, reach: 0.04 })),
  ];
  let crowns = K.crowns.map((c) => ({ x: c.x, z: c.z, y: c.y, pads: [] }));
  let pads = K.pads.map((p, i) => ({
    x: p.x,
    z: p.z,
    x0: p.x,
    z0: p.z,
    R: p.R,
    R0: p.R,
    yaw0: p.yaw,
    src: p,
    seed: (Math.imul(Math.round(p.x * 1000), 73856093) ^ Math.imul(Math.round(p.z * 1000), 19349663) ^ G.seed) >>> 0,
    i,
  }));
  const nearest = (p) => {
    let b = null,
      d = 1e9;
    for (const c of crowns) {
      const q = Math.hypot(c.x - p.x, c.z - p.z);
      if (q < d) {
        d = q;
        b = c;
      }
    }
    return [b, d];
  };
  for (const p of pads) {
    const [, d] = nearest(p);
    if (d > 1.0) crowns.push({ x: p.x, z: p.z, y: -0.4, pads: [] });
  }
  for (const p of pads) {
    p.c = nearest(p)[0];
    p.c.pads.push(p);
  }
  crowns = crowns.filter((c) => c.pads.length);
  crowns.forEach((c, i) => {
    c.i = i;
    const r = makeRng(G.seed * 31 + i * 101 + 5);
    c.hue = r.range(-1, 1);
    c.val = r.range(-1, 1);
    c.olive = r();
    let mx = 0,
      mz = 0;
    for (const p of c.pads) {
      mx += p.x;
      mz += p.z;
    }
    c.mx = mx / c.pads.length;
    c.mz = mz / c.pads.length;
    c.meanR = c.pads.reduce((s, p) => s + p.R, 0) / c.pads.length;
    let best = null,
      bw = 0;
    for (const E of eyes) {
      let w = 0;
      for (const p of c.pads) w += E.sees(p.x, p.z);
      if (w > bw) {
        bw = w;
        best = E;
      }
    }
    c.eye = best;
    c.seen = bw / c.pads.length;
  });
  {
    const n = crowns.length,
      lv = Array.from({ length: n }, (_, i) => (n > 1 ? (i / (n - 1)) * 2 - 1 : 0));
    for (const key of ['hue', 'val']) {
      const left = lv.slice(),
        done = [];
      for (const c of crowns.slice().sort((a, b) => b.seen - a.seen)) {
        let bi = 0,
          bs = -1e9;
        left.forEach((v, i) => {
          let s = 0;
          for (const o of done) s += Math.abs(v - o[key]) / (0.3 + Math.hypot(o.mx - c.mx, o.mz - c.mz)) ** 2;
          s += 0.3 * (1 - Math.abs(v - c[key]));
          if (key === 'val') s -= Math.max(0, v * c.hue) * 2;
          if (c.mz < -0.8 || !done.length) s -= Math.abs(v - (key === 'val' ? 0 : -0.3)) * 3;
          if (s > bs) {
            bs = s;
            bi = i;
          }
        });
        c[key] = left.splice(bi, 1)[0];
        done.push(c);
      }
    }
  }
  for (const p of pads) {
    const r = makeRng(p.seed + 1);
    p.R = clamp(p.R0 * G.size, 0.07, G.maxR) * r.range(0.95, 1.05);
    p.Rb = p.R;
    p.room0 = shore(p.x, p.z);
    p.pin = flowers.some((f) => f.bloom && Math.hypot(f.x - p.x, f.z - p.z) < p.R * 0.7);
    p.lane = inLane(p.x, p.z);
  }
  const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const relax = (n) => {
    for (let it = 0; it < n; it++) {
      for (let i = 0; i < pads.length; i++) {
        const a = pads[i];
        for (let j = i + 1; j < pads.length; j++) {
          const b = pads[j];
          let dx = b.x - a.x,
            dz = b.z - a.z;
          const want = (a.R + b.R) * (G.gap + 0.14 * (hash(a.i, b.i, 3) - 0.4));
          if (Math.abs(dx) > want || Math.abs(dz) > want) continue;
          let d = Math.hypot(dx, dz);
          if (d >= want) continue;
          if (d < 1e-4) {
            dx = 1;
            dz = 0;
            d = 1e-3;
          }
          const push = (want - d) * 0.5,
            wa = a.pin ? 0.25 : 1,
            wb = b.pin ? 0.25 : 1,
            ka = (push * wa) / (wa + wb) / d,
            kb = (push * wb) / (wa + wb) / d;
          a.x -= dx * ka;
          a.z -= dz * ka;
          b.x += dx * kb;
          b.z += dz * kb;
        }
      }
      for (const p of pads) {
        for (const f of flowers) {
          if (f.bloom) continue;
          const dx = p.x - f.x,
            dz = p.z - f.z,
            d = Math.hypot(dx, dz) || 1e-3,
            want = p.R * 0.92 + 0.02;
          if (d < want) {
            const k = ((want - d) * 0.3) / d;
            p.x += dx * k;
            p.z += dz * k;
          }
        }
        let dx = p.x - p.x0,
          dz = p.z - p.z0;
        const d = Math.hypot(dx, dz),
          lim = G.move * (p.pin ? 0.4 : 1);
        if (d > lim) {
          p.x = p.x0 + (dx / d) * lim;
          p.z = p.z0 + (dz / d) * lim;
        }
        const need = Math.min(p.R * 1.05, p.room0);
        for (let k = 0; k < 6 && (shore(p.x, p.z) < need - 0.005 || (!p.lane && inLane(p.x, p.z))); k++) {
          p.x = mix(p.x, p.x0, 0.4);
          p.z = mix(p.z, p.z0, 0.4);
        }
      }
    }
  };
  const crowd = (p) => {
    let m = 9;
    for (const q of pads) if (q !== p && !q.gone) m = Math.min(m, near(p, q) / (p.R + q.R));
    return m;
  };
  for (const p of pads.slice().sort((a, b) => a.R0 - b.R0)) if (!p.pin && crowd(p) < G.drop) p.gone = true;
  const dropped = pads.filter((p) => p.gone).length;
  pads = pads.filter((p) => !p.gone);
  for (const c of crowns) c.pads = c.pads.filter((p) => !p.gone);
  relax(30);
  for (let it = 0; it < 6; it++)
    for (const p of pads) if (crowd(p) < G.gap - 0.14) p.R = Math.max(p.Rb * G.shrink, p.R * 0.97);
  relax(10);
  for (let it = 0; it < 2; it++) {
    const k = clamp(Math.sqrt((G.cover * before.area) / cover(pads, box).area), 0.9, 1.1);
    for (const p of pads) p.R = Math.min(G.maxR * 1.05, p.R * k);
  }
  for (const p of pads) p.R = Math.max(0.06, Math.min(p.R, Math.max(shore(p.x, p.z), Math.min(p.R0, p.room0 + 0.02))));
  for (const f of flowers) {
    if (f.bloom) continue;
    for (const p of pads) {
      let dx = p.x - f.x,
        dz = p.z - f.z;
      const d = Math.hypot(dx, dz);
      if (d > p.R * 0.8) continue;
      if (d < 1e-3) {
        dx = 1;
        dz = 0;
      }
      const l = Math.hypot(dx, dz),
        want = p.R * 0.85;
      if (p.pin || want - d > 0.08) {
        p.R = Math.max(0.06, Math.min(p.R, d / 0.85 + 0.03));
        const w2 = p.R * 0.85;
        if (w2 > d) {
          p.x = f.x + (dx / l) * w2;
          p.z = f.z + (dz / l) * w2;
        }
      } else {
        p.x = f.x + (dx / l) * want;
        p.z = f.z + (dz / l) * want;
      }
    }
  }
  const after = cover(pads, box);
  for (const c of crowns) {
    const L = c.pads;
    if (!L.length) continue;
    for (const p of L) {
      p.r = makeRng(p.seed + 17);
      p.out = Math.hypot(p.x - c.x, p.z - c.z);
      p.rank = p.out * 0.6 + gv(p.r, 0.1) + (p.R / c.meanR - 1) * 1.2;
    }
    const S = L.slice().sort((a, b) => a.rank - b.rank);
    const nY = Math.max(L.length >= 10 ? 1 : 0, Math.round(L.length * 0.05)),
      nB = Math.round(L.length * 0.07);
    let ny = 0;
    S.forEach((p, i) => {
      const t = i / Math.max(1, L.length - 1);
      p.young = 0;
      p.old = 0;
      p.wear = 0;
      p.age = clamp(0.3 + 0.55 * t + gv(p.r, 0.1), 0.25, 0.95);
      if (!p.pin && ny < nY) {
        p.young = p.r.range(0.45, 0.6);
        p.age = 0.1;
        p.R = Math.max(Math.min(p.R, 0.1), Math.min(p.R, c.meanR * 0.85));
        ny++;
      } else if (!p.pin && ny < nY + nB) {
        p.young = p.r.range(0.12, 0.2);
        p.age = 0.2;
        ny++;
      } else if (p.age > 0.7 && p.r() < 0.25) p.wear = p.r.range(0.2, 0.45);
    });
  }
  {
    const olds = pads
      .filter((p) => !p.pin && !p.young && p.age > 0.65 && p.R > 0.1 && p.z > -0.8)
      .map((p) => [pads.filter((q) => q !== p && near(p, q) < (p.R + q.R) * 0.95).length + R0() * 1.5 - p.c.seen, p])
      .sort((a, b) => a[0] - b[0]);
    const got = [];
    for (const [, p] of olds) {
      if (got.length >= Math.max(1, Math.round(pads.length / 45))) break;
      if (got.some((q) => near(p, q) < 1.2 || q.c === p.c)) continue;
      got.push(p);
      p.old = R0.range(0.5, 0.7);
      p.age = 1;
      p.wear = 0.5;
    }
  }
  const toEye = (p) => (p.c.eye ? Math.atan2(p.c.eye.e[2] - p.z, p.c.eye.e[0] - p.x) : null);
  const clearOf = (p, k = 1) => {
    let m = 9;
    for (const f of flowers) m = Math.min(m, near(p, f) - f.reach * k - p.R);
    return m;
  };
  for (const p of pads) {
    p.form = 'flat';
    p.free = clearOf(p);
    p.nb = pads.filter((q) => q !== p && near(p, q) < (p.R + q.R) * 1.15);
  }
  const seat = (p) => {
    let best = 0;
    for (const q of p.nb) {
      const d = near(p, q),
        ov = (p.R + q.R - d) / p.R;
      if (ov < 0.2 || ov > 1.0) continue;
      const ux = (q.x - p.x) / d,
        uz = (q.z - p.z) / d;
      let free = 0;
      for (const o of [-0.7, -0.35, 0, 0.35, 0.7]) {
        const c = Math.cos(o),
          s = Math.sin(o),
          x = p.x - (ux * c - uz * s) * p.R * 0.8,
          z = p.z - (uz * c + ux * s) * p.R * 0.8;
        if (!p.nb.some((w) => Math.hypot(w.x - x, w.z - z) < w.R)) free++;
      }
      let sc = free / 5 + 0.3 * Math.min(ov, 0.6);
      const e = toEye(p);
      if (e != null) sc -= Math.max(0, Math.abs(wrap(Math.atan2(uz, ux) - e - Math.PI)) - 1.3) * 0.6;
      best = Math.max(best, sc);
    }
    return best;
  };
  const all = [];
  for (const c of crowns) {
    const L = c.pads,
      n = L.length;
    if (!n) continue;
    const hides = (p) => {
      const e = toEye(p);
      if (e == null) return false;
      const ex = Math.cos(e),
        ez = Math.sin(e);
      return flowers.some((f) => {
        if (!f.bloom) return false;
        const dx = p.x - f.x,
          dz = p.z - f.z,
          al = dx * ex + dz * ez,
          ac = Math.abs(dx * ez - dz * ex);
        return al > -0.05 && al < 0.45 && ac < f.reach + p.R * 0.6;
      });
    };
    c.cand = L.filter((p) => p.free > -0.02 && !p.old && p.young < 0.4 && !hides(p) && p.R > 0.1);
    for (const p of c.cand) {
      p.seat = seat(p);
      p.luck = p.r();
      if (p.seat > 0.1) all.push(p);
    }
  }
  const pick = (form, L, count, merit, apart, kinds) => {
    const S = L.filter((p) => p.form === 'flat')
      .map((p) => [merit(p) + p.luck * 0.5, p])
      .sort((a, b) => b[0] - a[0]);
    let k = 0;
    for (const [, p] of S) {
      if (k >= count) break;
      if (pads.some((q) => kinds.includes(q.form) && near(p, q) < apart)) continue;
      if (form === 'tilt' && p.c.tilted > 4) continue;
      p.form = form;
      if (form === 'tilt') p.c.tilted = (p.c.tilted || 0) + 1;
      k++;
    }
  };
  const nT = Math.round(pads.length * G.tilt);
  pick('tilt', all, nT * 4, (p) => p.seat + p.c.seen * 0.3 + (p.z < -0.8 ? 0.8 : 0) - Math.abs(p.R - 0.14) * 12, 0.3, [
    'tilt',
  ]);
  for (const c of crowns) {
    if (!c.cand) continue;
    const n = c.pads.length;
    c.want = Math.round(n * G.prop * 1.3);
    c.got = 0;
    pick(
      'prop',
      c.cand.filter((p) => p.seat > 0.1),
      c.want * 3,
      (p) => p.seat,
      0.3,
      ['tilt', 'prop'],
    );
    pick('cup', c.cand, Math.round(n * G.cup), () => 0, 0.3, ['cup']);
    for (const p of c.pads)
      if (p.form === 'flat' && !p.old && p.young < 0.4 && p.R > 0.095 && p.free > -p.R * 0.4 && p.r() < G.lift * 2.4)
        p.form = 'lift';
  }
  const lay = { flat: 0, lift: 0.6, cup: 1.2, prop: 2, tilt: 3 };
  for (const p of pads)
    p.ride =
      lay[p.form] -
      p.age * 0.8 +
      (p.seat != null && lay[p.form] > 1 ? (1.3 - p.seat) * 0.5 : p.r() * 0.6) -
      (p.pin ? 3 : 0) -
      (p.old ? 2 : 0);
  pads.sort((a, b) => a.ride - b.ride);
  pads.forEach((p, i) => {
    p.id = i;
  });
  for (const c of crowns) {
    const r = makeRng(G.seed * 53 + c.i * 71 + 9),
      a = r() * TAU;
    c.dx = Math.cos(a);
    c.dz = Math.sin(a);
    c.sat = r.range(0.94, 1.06);
  }
  for (const p of pads) {
    const r = p.r,
      c = p.c;
    const drift = clamp(((p.x - c.mx) * c.dx + (p.z - c.mz) * c.dz) / 0.4, -1, 1);
    p.tv = clamp(r.gauss() * 0.5, -1, 1) * 0.6 + drift * 0.6;
    p.th = clamp(r.gauss() * 0.5, -1, 1);
    const hue = clamp(c.hue * 0.75 * G.group + p.th * 0.3 * G.vary + (p.age - 0.55) * 0.3, -1, 1);
    let col = hue < 0 ? mix3(MID, COOL, -hue) : mix3(MID, WARM, hue);
    col = mix3(col, OLIVE, clamp(c.olive * 0.4 * G.group + (p.age - 0.55) * 0.8, 0, 0.7));
    const l = lum(col),
      sat = c.sat * r.range(0.97, 1.03);
    col = col.map((x) => Math.max(0.002, l + (x - l) * sat));
    if (p.young) col = mix3(col, mix3(BRONZE, RED, r()), p.young);
    p.col = sc3(col, 0.047 / lum(col));
    p.tone = clamp(c.val * 0.62 * G.group + p.tv * 0.5 * G.vary + (p.age - 0.55) * 0.25, -1, 1);
  }
  const F = new Field(box, 0.008),
    m = new Mesh(pads.length * 700);
  const roof = new Float32Array(F.nx * F.nz).fill(9);
  for (const q of K.petals)
    for (const v of q.G) {
      const k = F.k(q.P[v * 3], q.P[v * 3 + 2]);
      if (k >= 0) roof[k] = Math.min(roof[k], q.P[v * 3 + 1] - WL);
    }
  const roofAt = (x, z) => {
    let b = 9;
    const i0 = Math.floor((x - F.x0) / F.c),
      j0 = Math.floor((z - F.z0) / F.c);
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const a = i0 + i,
          d = j0 + j;
        if (a >= 0 && d >= 0 && a < F.nx && d < F.nz) b = Math.min(b, roof[d * F.nx + a]);
      }
    return b;
  };
  const stood = [],
    offered = pads.filter((p) => p.form === 'tilt' || p.form === 'prop'),
    make = (p) => build(m, p, F, G, flowers, roofAt, shore);
  const lay0 = (p) => {
    p.form = 'flat';
    p.r = makeRng(p.seed + 91);
  };
  for (const p of pads) {
    p.eye = toEye(p);
    if (!offered.includes(p)) make(p);
  }
  const nP = Math.round(pads.length * G.prop),
    close = (p, q) => near(p, q) < Math.max(0.32, (p.R + q.R) * 1.15);
  offered.sort((a, b) => lay[b.form] - lay[a.form] || a.ride - b.ride);
  for (const p of offered) {
    if (p.v0 != null) continue;
    const tilts = stood.filter((q) => q.form === 'tilt');
    const wantT = p.form === 'tilt' && tilts.length < nT && !tilts.some((q) => q.c === p.c || near(p, q) < 0.7),
      wantP = p.c.got < p.c.want && stood.length - tilts.length < nP;
    if (stood.some((q) => close(p, q)) || !(wantT || wantP)) {
      lay0(p);
      make(p);
      continue;
    }
    for (const q of offered)
      if (q !== p && q.v0 == null && near(p, q) < (p.R + q.R) * 1.15) {
        lay0(q);
        make(q);
      }
    let ok = wantT && make(p);
    if (!ok && wantP) {
      p.form = 'prop';
      ok = make(p);
    }
    if (ok) {
      stood.push(p);
      if (p.form === 'prop') p.c.got++;
    } else {
      lay0(p);
      make(p);
    }
  }
  pads.sort((a, b) => a.v0 - b.v0);
  pads.forEach((p, i) => {
    p.id = i;
  });
  const split = seams(m, pads, flowers);
  m.wind = [0, K.pads[0].wind[1], 0, K.pads[0].wind[3]];
  const stalk = (x, y, z, c, rad) => {
    m.ex = [7.95, -2, 0, 0.2];
    const P = [],
      dx = c.x - x,
      dz = c.z - z,
      d = (Math.hypot(dx, dz) || 1) * 2.5,
      ux = dx / d,
      uz = dz / d;
    P.push(
      [x, y, z],
      [x + ux * 0.004, Math.min(y, 0) - 0.01, z + uz * 0.004],
      [x + ux * 0.015, -0.03, z + uz * 0.015],
      [x + ux * 0.05, -0.07, z + uz * 0.05],
      [x + ux * 0.14, -0.16, z + uz * 0.14],
    );
    tube(m, P, rad);
  };
  for (const f of flowers)
    if (F.get(f.x, f.z) < 0 && (f.bloom || f.y > 0)) {
      const [c] = nearest(f);
      if (c) stalk(f.x, Math.max(-0.004, f.y + 0.012), f.z, c, f.bloom ? 0.007 : 0.005);
    }
  const count = {};
  for (const p of pads) count[p.form] = (count[p.form] || 0) + 1;
  const up = pads.filter((p) => p.ang);
  return {
    geometry: m.build(),
    pads,
    crowns,
    stats: {
      pads: pads.length,
      dropped,
      crowns: crowns.length,
      forms: count,
      foot: up.length ? +Math.min(...up.map((p) => p.foot)).toFixed(2) : 1,
      tris: m.tris,
      oldTris: K.tris,
      split,
      cover: +(after.area / before.area).toFixed(2),
      twice: [+before.twice.toFixed(2), +after.twice.toFixed(2)],
    },
  };
}

function tube(m, P, rad) {
  const v0 = m.n,
    i0 = m.ni,
    S = 5;
  m.col = STALK;
  m.ao = 0.5;
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(P.length - 1, i + 1)];
    let tx = b[0] - a[0],
      ty = b[1] - a[1],
      tz = b[2] - a[2];
    const l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    let nx = -tz,
      nz = tx,
      nl = Math.hypot(nx, nz);
    if (nl < 1e-3) {
      nx = 1;
      nz = 0;
      nl = 1;
    }
    nx /= nl;
    nz /= nl;
    const bx = ty * nz,
      by = tz * nx - tx * nz,
      bz = -ty * nx;
    for (let k = 0; k < S; k++) {
      const an = (k / S) * TAU,
        c = Math.cos(an) * rad,
        s = Math.sin(an) * rad;
      m.v(P[i][0] + nx * c + bx * s, WL + P[i][1] + by * s, P[i][2] + nz * c + bz * s, 0, 1, 0, 0.1, 0.1);
    }
  }
  for (let i = 0; i < P.length - 1; i++)
    for (let k = 0; k < S; k++) {
      const a = v0 + i * S + k,
        b = v0 + i * S + ((k + 1) % S);
      m.quad(a, b, b + S, a + S);
    }
  m.smooth(v0, i0);
}

const bend = (x, w) => (x <= 0 ? 0 : x < w ? (x * x) / (2 * w) : x - w / 2);

function build(m, p, F, G, flowers, roofAt, shore) {
  const r = p.form === 'tilt' || p.form === 'prop' ? makeRng(p.seed + 57) : p.r,
    R = p.R,
    sd = r() * 90,
    form = p.form;
  const raised = form === 'tilt' || form === 'prop';
  let up = r() * TAU;
  const below = p.nb.filter((q) => q.id < p.id && Math.hypot(q.x - p.x, q.z - p.z) < (q.R + R) * 1.05);
  const above = raised ? [] : p.nb.filter((q) => q.id > p.id);
  const calm = (x, z) => {
    let k = 1;
    for (const f of flowers) k = Math.min(k, ss(0.9, 1.6, Math.hypot(f.x - x, f.z - z) / (f.reach + 0.04)));
    for (const q of above) k = Math.min(k, ss(0.9, 1.3, Math.hypot(q.x - x, q.z - z) / q.R));
    return k;
  };
  const fm = G.form,
    buoy = 0.004 + 0.0015 * r(),
    W = R * 0.6;
  let ang = (form === 'tilt' ? r.range(0.33, 0.41) : form === 'prop' ? r.range(0.15, 0.23) : 0) * fm,
    hinge = 0;
  const cap = (form === 'tilt' ? 0.08 : 0.045) * Math.max(fm, 0.5);
  if (raised) {
    if (!below.length || ang < 0.05) return false;
    const pts = [];
    for (let k = 0; k < 20; k++)
      for (const t of [0.3, 0.55, 0.78, 0.95]) {
        const a = (k / 20) * TAU,
          dx = Math.cos(a) * t * R,
          dz = Math.sin(a) * t * R;
        pts.push([dx, dz, F.max(p.x + dx, p.z + dz, F.c), t]);
      }
    let best = -1e9,
      found = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      if (p.eye != null && Math.abs(wrap(a - p.eye - Math.PI)) > (form === 'tilt' ? 1.3 : 2.0)) continue;
      let first = 9,
        over = 0,
        tip = 0;
      for (const [dx, dz, f] of pts)
        if (f >= 0) {
          over++;
          const u = dx * ca + dz * sa;
          first = Math.min(first, u);
          if (u > 0.4 * R) tip++;
        }
      if (over < 6 || tip < (form === 'tilt' ? 4 : 3) || first < -0.8 * R) continue;
      for (const back of form === 'tilt' ? [0.25, 0.45, 0.7] : [0.2, 0.4, 0.6]) {
        const h0 = clamp(first - back * R, -0.6 * R, -0.1 * R);
        let sl = Math.tan(ang);
        const run = bend(R - h0, W);
        if (sl * run > cap) sl = Math.max(cap / run, form === 'tilt' ? Math.tan(0.315 * fm) : 0);
        let need = buoy,
          foot = 0,
          wet = 0,
          rimN = 0,
          gapS = 0,
          under = 0,
          lowN = 0;
        for (const [dx, dz, f] of pts) {
          const u = dx * ca + dz * sa - h0;
          if (u < 0) {
            lowN++;
            if (f >= 0) under++;
          }
          if (f >= 0) need = Math.max(need, f + 0.004 - sl * bend(u, W));
        }
        for (const [dx, dz, f, t] of pts) {
          const y = need + sl * bend(dx * ca + dz * sa - h0, W),
            cl = y - Math.max(f, 0);
          if (f >= 0) gapS += cl;
          if (t > 0.9) {
            rimN++;
            if (cl < 0.012) foot++;
            if (f < 0 && y < 0.012) wet++;
          }
        }
        const onWater = need < 0.009 && wet >= rimN * 0.15,
          onPad = need < 0.022 && under > lowN * 0.5;
        if (foot < rimN * 0.25 || !(onWater || onPad)) continue;
        let sc =
          (onWater ? 0.8 : 0) +
          Math.min(foot / rimN, 0.4) * 3 +
          Math.min(wet / rimN, 0.3) +
          Math.min(sl * run, cap) * (form === 'tilt' ? 25 : 30) -
          (gapS / over) * 8 +
          r() * 0.3;
        if (p.eye != null) {
          const d = Math.abs(wrap(a - p.eye - Math.PI));
          sc -= Math.max(0, d - (form === 'tilt' ? 1.2 : 1.6)) * 2.5 + (d < 0.35 ? 0.4 : 0);
        }
        if (sc > best) {
          best = sc;
          found = [a, h0, sl, !onWater];
        }
      }
    }
    if (!found) return false;
    up = found[0];
    hinge = found[1];
    ang = Math.atan(found[2]);
    p.onPad = found[3];
  } else if (form === 'lift') {
    let best = -9;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU,
        x = p.x + Math.cos(a) * R * 0.9,
        z = p.z + Math.sin(a) * R * 0.9;
      let s = calm(x, z) * 3 + r() * 0.8;
      if (p.eye != null) s -= Math.abs(Math.abs(wrap(a - p.eye)) - 1.5) * 0.5;
      if (s > best) {
        best = s;
        up = a;
      }
    }
  }
  let yaw = Math.atan2(p.z - p.c.z, p.x - p.c.x) + gv(r, 1.0) + (r() < 0.2 ? r.range(-2.5, 2.5) : 0);
  if (p.eye != null) {
    const rel = wrap(yaw - p.eye),
      q = Math.abs(Math.sin(rel)),
      sg = r() < 0.35 ? r.sign() : Math.sin(rel) >= 0 ? 1 : -1,
      base = Math.abs(rel) < Math.PI / 2 ? 0 : Math.PI;
    const lo = raised || form === 'cup' ? 0.75 : 0.5,
      hi = raised ? 1.35 : 1.2;
    let a = Math.asin(q);
    if (a < lo || a > hi) a = r.range(lo, hi);
    yaw = p.eye + (base ? Math.PI - sg * a : sg * a);
  }
  p.yaw = yaw;
  const fx = Math.cos(yaw),
    fz = Math.sin(yaw);
  const aim = wrap(up - yaw),
    ac = Math.cos(aim),
    as = Math.sin(aim);
  const gap =
      Math.round((p.young > 0.4 ? r.range(0.1, 0.18) : r() < 0.2 ? r.range(0.12, 0.18) : r.range(0.18, 0.3)) * 40) / 40,
    span = TAU - gap,
    th0 = -span / 2;
  const off = r.range(0.08, 0.14),
    oval = r.range(0.03, 0.06),
    asym = gv(r, 0.02),
    lobe = [r.range(0.0, 0.05), r.range(0.0, 0.05)];
  const bite =
    p.old || (p.wear > 0 && r() < 0.5) ? [r.range(-2.3, 2.3), r.range(0.1, 0.18), r.range(0.05, 0.08)] : null;
  const outline = (th) => {
    const c = Math.cos(th),
      s = Math.sin(th);
    let e =
      (off * c + Math.sqrt(1 - off * off * s * s)) *
      (1 + oval * (c * c - s * s) + asym * s + 0.035 * (noise(c * 1.3 + sd, s * 1.3 + 3, 5) - 0.5));
    const ed = span / 2 - Math.abs(th);
    e += lobe[th < 0 ? 0 : 1] * ss(1.2, 0.15, ed) - 0.05 * ss(0.12, 0, ed);
    if (bite) {
      const q = (th - bite[0]) / bite[1];
      if (q > -1 && q < 1) e -= bite[2] * (1 - q * q) ** 1.5;
    }
    return e * R;
  };
  const ox = p.x - fx * off * R,
    oz = p.z - fz * off * R;
  const wx = (a, b) => ox + fx * a - fz * b,
    wz = (a, b) => oz + fz * a + fx * b;
  const k1 = 2 + (r() < 0.5 ? 1 : 0),
    k2 = 4 + Math.floor(r() * 3),
    ph1 = r() * TAU,
    ph2 = r() * TAU;
  const swell = R * r.range(0.015, 0.032) * fm,
    wave = R * r.range(0.006, 0.016) * fm * (0.6 + p.age * 0.6);
  const dish = R * fm * (form === 'cup' ? r.range(0.1, 0.14) : r.range(0.0, 0.015) + p.young * 0.03);
  const slope = Math.tan(ang),
    fore = 1 - Math.cos(ang);
  const lift = form === 'lift' ? Math.min(0.026, R * r.range(0.11, 0.17)) * fm : 0,
    liftW = r.range(0.8, 1.2),
    curl = lift ? r.range(0.2, 0.5) : 0;
  const lobes = R * (p.young > 0.4 ? 0.08 : r() < 0.2 ? r.range(0.03, 0.06) : 0) * fm;
  const trough = raised ? R * r.range(0.03, 0.08) * fm : 0;
  const liftAt = (th) => {
    if (!lift) return 0;
    const q = Math.abs(wrap(th - aim)) / liftW;
    return q < 1 ? (1 - q * q) ** 1.5 : 0;
  };
  const along = (a, b) => (a - off * R) * ac + b * as,
    across = (a, b) => b * ac - (a - off * R) * as;
  const plane = (a, b) => (slope ? slope * bend(along(a, b) - hinge, W) : 0);
  const relief = (th, t) => {
    const c = Math.cos(th),
      s = Math.sin(th),
      a = c * t,
      b = s * t,
      wob = noise(a * 1.2 + sd, b * 1.2 + 7, 11) - 0.5;
    let y = swell * (0.5 + 0.5 * Math.sin(k1 * th + ph1 + wob * 2)) * t * t;
    y += wave * (0.5 + 0.5 * Math.sin(k2 * th + ph2 + wob * 3)) * ss(0.6, 1, t);
    y += dish * t ** 2.2;
    y += lobes * ss(1.0, 0, span / 2 - Math.abs(th)) * t * t;
    if (lift) y += lift * liftAt(th) * ss(0.5, 1, t) ** 1.4;
    if (raised) {
      const A = a * R,
        B = b * R,
        q = across(A, B) / R,
        k = ss(0, 0.8 * R, along(A, B) - hinge);
      y = y * (0.4 + 0.8 * k) + trough * q * q * k;
    }
    return y;
  };
  const pull = (th, t) => {
    let k = 1 - (dish / R) * 0.35 * t * t;
    if (lift) k -= ((curl * lift) / R) * 0.8 * liftAt(th) * ss(0.6, 1, t) ** 1.5;
    return k;
  };
  const GM = 24,
    GK = 8,
    S = new Float32Array(GM * (GK + 1)),
    C = new Float32Array(S.length),
    T = new Float32Array(S.length),
    O = new Float32Array(S.length);
  let touched = false;
  const pos = (th, t, e) => {
    const rr = t * e * pull(th, t);
    let a = Math.cos(th) * rr,
      b = Math.sin(th) * rr;
    if (slope) {
      const u = bend(along(a, b) - hinge, W) * fore;
      a -= u * ac;
      b -= u * as;
    }
    return [a, b];
  };
  for (let i = 0; i < GM; i++) {
    const th = th0 + (span * i) / (GM - 1),
      e = outline(th);
    for (let j = 0; j <= GK; j++) {
      const t = j / GK,
        [a, b] = pos(th, t, e),
        x = wx(a, b),
        z = wz(a, b),
        k = i * (GK + 1) + j;
      C[k] = calm(x, z);
      const f = F.max(x, z, F.c * 1.5);
      S[k] = f > -0.5 ? f + 0.0035 : 0;
      if (f > -0.5) touched = true;
      O[k] = plane(a, b) + relief(th, t);
    }
  }
  let base = buoy;
  if (raised) {
    for (let k = 0; k < S.length; k++) if (S[k] > 0) base = Math.max(base, S[k] - O[k]);
    let foot = 0;
    for (let i = 0; i < GM; i++) {
      const k = i * (GK + 1) + GK;
      if (base + O[k] - Math.max(0, S[k] - 0.0035) < 0.013) foot++;
    }
    p.foot = foot / GM;
    if (base > (p.onPad ? 0.026 : buoy + 0.006) || p.foot < 0.2) return false;
    p.ang = ang;
  } else if (touched) {
    const F0 = S.slice(),
      dr = (R / GK) * 0.16;
    for (let it = 0; it < 14; it++) {
      for (let i = 0; i < GM; i++)
        for (let j = 0; j <= GK; j++) {
          const k = i * (GK + 1) + j;
          const a1 = S[j ? k - 1 : k],
            a2 = S[j < GK ? k + 1 : k],
            b1 = S[i ? k - GK - 1 : k],
            b2 = S[i < GM - 1 ? k + GK + 1 : k];
          T[k] = Math.max(F0[k], it < 7 ? Math.max(a1, a2, b1, b2) - dr : (a1 + a2 + b1 + b2) / 4);
        }
      let c0 = 0;
      for (let i = 0; i < GM; i++) c0 = Math.max(c0, T[i * (GK + 1)]);
      for (let i = 0; i < GM; i++) T[i * (GK + 1)] = c0;
      S.set(T);
    }
  }
  const smp = (A, u, t) => {
    const fi = clamp(u) * (GM - 1),
      fj = clamp(t) * GK,
      i = Math.min(GM - 2, fi | 0),
      j = Math.min(GK - 1, fj | 0),
      a = fi - i,
      b = fj - j,
      k = i * (GK + 1) + j,
      l = k + GK + 1;
    return mix(mix(A[k], A[k + 1], b), mix(A[l], A[l + 1], b), a);
  };
  const nearF = flowers.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < f.reach + R + 0.1);
  const height = (th, u, t, a, b, x, z) => {
    let h = relief(th, t);
    if (raised) return base + plane(a, b) + h;
    const kk = smp(C, u, t),
      sup = touched ? smp(S, u, t) : 0;
    h *= (0.2 + 0.8 * kk) * (1 - 0.6 * ss(0.006, 0.02, sup));
    let y = Math.max(buoy, sup) + h;
    if (y > 0.04) y = 0.04 + 0.012 * Math.tanh((y - 0.04) / 0.012);
    if (nearF) {
      const rf = roofAt(x, z) - 0.003;
      if (y > rf) y = Math.max(Math.min(y, Math.max(buoy, sup)), rf);
    }
    return y;
  };
  const gloss = clamp(Math.round(mix(5.5, 3.5, p.age) + gv(r, 1.5)), 0, 7),
    wet = !raised && form !== 'cup' && !p.old && r() < (p.age > 0.6 ? 0.15 : 0.06) ? 1 : 0;
  const code =
    Math.floor(r() * 128) |
    (gloss << 7) |
    (wet << 10) |
    ((raised ? 1 : 0) << 11) |
    (Math.min(15, Math.round(gap * 40)) << 12) |
    (Math.round((p.tone + 1) * 15.5) << 16) |
    ((p.old ? 1 : 0) << 21);
  m.ex = [7 + clamp(p.wear, 0, 0.9), -2 - code, 0, 0.2];
  m.wind = [0, p.src.wind[1], 0, p.src.wind[3]];
  m.ao = 0.5;
  const big = R > 0.11,
    NC = big ? 48 : 36,
    NR = raised ? (big ? 12 : 10) : form !== 'flat' ? (big ? 10 : 8) : big ? 9 : 7;
  const E = new Float32Array(NC + 1);
  for (let i = 0; i <= NC; i++) E[i] = outline(th0 + (span * i) / NC);
  const skewA = r() * TAU,
    kc = Math.cos(skewA),
    ks = Math.sin(skewA),
    skew = r.range(0.03, 0.08);
  const colAt = (a, b, t) => {
    let c = sc3(p.col, 1 + skew * (a * kc + b * ks));
    if (p.young > 0.1) c = mix3(c, sc3(MID, 0.95), (p.young > 0.4 ? 0.3 : 0.5) * ss(0.75, 0.1, t));
    return c;
  };
  const v0 = m.n,
    i0 = m.ni;
  const y0 = height(0, 0, 0, 0, 0, ox, oz);
  p.cx = ox;
  p.cz = oz;
  p.yc = raised ? Math.max(y0, base + plane(off * R + ac * R * 0.5, as * R * 0.5) * 0.7) : y0;
  m.col = colAt(0, 0, 0);
  m.v(ox, WL + y0, oz, 0, 1, 0, 0, 0);
  for (let j = 1; j <= NR; j++) {
    const t = 1 - (1 - j / NR) ** 1.25;
    for (let i = 0; i <= NC; i++) {
      const u = i / NC,
        th = th0 + span * u,
        [a, b] = pos(th, t, E[i]),
        x = wx(a, b),
        z = wz(a, b);
      const y = height(th, u, t, a, b, x, z),
        ua = Math.cos(th) * t,
        ub = Math.sin(th) * t;
      m.col = colAt(ua, ub, t);
      const id = m.v(x, WL + y, z, 0, 1, 0, ub, ua);
      if (i < NC) {
        if (j === 1) m.tri(v0, id + 1, id);
        else m.quad(id - NC - 1, id - NC, id + 1, id);
      }
    }
  }
  const i1 = m.ni;
  m.smooth(v0, i0);
  p.v0 = v0;
  p.v1 = m.n;
  p.i0 = i0;
  p.i1 = i1;
  F.put(m.d, m.idx, i0, i1, p.id);
  const th_ = 0.002,
    last = v0 + 1 + (NR - 1) * (NC + 1),
    rim = [];
  for (let j = 1; j <= NR; j++) rim.push(v0 + 1 + (j - 1) * (NC + 1));
  for (let i = 1; i < NC; i++) rim.push(last + i);
  for (let j = NR; j >= 1; j--) rim.push(v0 + 1 + (j - 1) * (NC + 1) + NC);
  p.rim = rim;
  let prev = -1;
  for (let n = 0; n < rim.length; n++) {
    const o = rim[n] * 20,
      d = m.d,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      nx = d[o + 3],
      ny = d[o + 4],
      nz = d[o + 5];
    const A = rim[Math.max(0, n - 1)] * 20,
      B = rim[Math.min(rim.length - 1, n + 1)] * 20;
    let ex_ = d[B + 2] - d[A + 2],
      ez = -(d[B] - d[A]);
    const l = Math.hypot(ex_, ez) || 1;
    ex_ /= l;
    ez /= l;
    m.col = [d[o + 8] * 0.8, d[o + 9] * 0.75, d[o + 10] * 0.75];
    const u = d[o + 6],
      v = d[o + 7];
    const a = m.v(x, y, z, ex_ + nx * 0.5, ny * 0.5, ez + nz * 0.5, u, v),
      b = m.v(x - nx * th_, y - ny * th_, z - nz * th_, ex_, -0.2, ez, u, v);
    if (prev >= 0) m.quad(prev, a, b, prev + 1);
    prev = a;
  }
  p.e0 = p.v1;
  p.e1 = m.n;
  return true;
}
