import { rng } from '../geo.js';
import { makeNoise } from '../../../engine/noise.js';
import { sampleViews, prepare, makeGuard, proj, groundAt, underAt } from './fore-sight.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t,
  TAU = Math.PI * 2;

export const FORE = {
  seed: 3,
  budget: 9000,
  trim: 12000,
  height: 0.24,
  size: 1,
  density: 1,
  thick: 1,
  woody: 1,
  trail: 1,
  cap: 0.6,
  clear: 0.3,
  impactClear: 0.6,
  landing: 0.28,
  margin: 0.03,
  overlap: 0.02,
  under: 0.08,
  tall: 0.04,
  passing: 0.04,
  behind: 0.12,
  behindShare: 0.4,
  passBehind: 0.16,
  ahead: 0.3,
  backReach: 5,
  shade0: 0.26,
  near: 3,
  side: -1,
  pal: [
    [0.3, 0.265, 0.22],
    [0.25, 0.225, 0.19],
    [0.35, 0.32, 0.275],
    [0.27, 0.23, 0.185],
    [0.29, 0.275, 0.25],
  ],
  cane: [
    [0.14, 0.09, 0.075],
    [0.12, 0.105, 0.095],
    [0.17, 0.135, 0.11],
  ],
  bark: [0.15, 0.125, 0.105],
  look: { trans: 0.3, amb: 1.1, self: 0.6, pxArea: 2.5 },
  woodLook: { amb: 1.3, self: 0.3, slab: 0.015, noLod: true },
};

export const ALTS = [
  { density: 1.5, height: 0.28, woody: 1.5 },
  { side: 1, seed: 8 },
];

function buf(cap) {
  const D = new Float32Array(cap * 16),
    b = {
      D,
      n: 0,
      id: 800000,
      cap,
      put(ax, ay, az, bx, by, bz, ra, rb, c, k, vis, mat, sw = 0, op = 1) {
        if (b.n >= cap) return;
        const o = b.n++ * 16;
        D[o] = ax;
        D[o + 1] = ay;
        D[o + 2] = az;
        D[o + 3] = ra;
        D[o + 4] = bx;
        D[o + 5] = by;
        D[o + 6] = bz;
        D[o + 7] = rb;
        D[o + 8] = c[0] * k;
        D[o + 9] = c[1] * k;
        D[o + 10] = c[2] * k;
        D[o + 11] = vis;
        D[o + 12] = mat;
        D[o + 13] = sw;
        D[o + 14] = b.id;
        D[o + 15] = op;
      },
    };
  return b;
}

export function growFore(V, G, K, seed, H) {
  const R = rng((seed + K.seed) * 7919 + 11),
    N = makeNoise(seed + K.seed + 401);
  const A = buf(K.budget + 3000),
    W = buf(5000),
    pick = (a) => a[(R() * a.length) | 0];
  const tallIds = new Set();
  const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  function blade(x, y, z, L, rad, az, th, droop, c, k, top, o = {}) {
    const rise = Math.max(0.35, Math.cos(Math.min(1.25, th + droop * 0.4)));
    if (L * rise > (top - y) * 1.05) L = Math.max(0.03, ((top - y) * 1.05) / rise);
    const segs = o.segs || (droop > 0.9 ? 6 : 4),
      st = L / segs,
      turn = R.gauss() * 0.3,
      kink = o.kink ? R.int(1, Math.max(1, segs - 2)) : -1;
    let r = rad;
    const sw = o.still ? 0 : 0.025 * L,
      ao0 = o.ao ?? 0.6;
    for (let s = 0; s < segs; s++) {
      const t = s / segs,
        t1 = (s + 1) / segs;
      const nx = x + Math.cos(az) * Math.sin(th) * st,
        nz = z + Math.sin(az) * Math.sin(th) * st;
      let ny = y + Math.cos(th) * st;
      if (th > 1.6) ny = Math.max(ny, Math.min(y, H(nx, nz) - 0.005));
      const r1 = rad * (1 - (o.taper ?? 0.75) * t1);
      A.put(x, y, z, nx, ny, nz, r, r1, c, k * (0.8 + 0.3 * t), lerp(ao0, 1, t1), 0, sw * t * t);
      x = nx;
      y = ny;
      z = nz;
      r = r1;
      az += turn / segs;
      th = Math.min(2.4, th + (droop / segs) * (0.4 + 1.2 * t));
      if (s === kink) {
        th = Math.min(2.6, th + R.range(0.7, 1.5));
        az += R.gauss() * 0.6;
      }
    }
    if (o.head) {
      const dx = Math.cos(az) * Math.sin(th),
        dy = Math.cos(th),
        dz = Math.sin(az) * Math.sin(th),
        hl = Math.min(0.05, L * 0.18),
        hr = R.range(0.002, 0.003) * K.thick,
        s2 = sw * 0.8;
      const mx = x + dx * hl * 0.3,
        my = y + dy * hl * 0.3,
        mz = z + dz * hl * 0.3;
      A.put(x - dx * hl * 0.6, y - dy * hl * 0.6, z - dz * hl * 0.6, mx, my, mz, hr * 0.7, hr, c, k, 1, 0, s2, 0.8);
      A.put(mx, my, mz, x + dx * hl, y + dy * hl - 0.004, z + dz * hl, hr, hr * 0.3, c, k * 1.05, 1, 0, s2, 0.75);
    }
  }
  function crown(x, z, h, nb, c, lean, hab, scaleR) {
    const cap = G.room(x, z);
    if (cap < 0.04 || G.inLane(x, z, 0.03)) return 0;
    A.id++;
    const g = H(x, z),
      y = g - 0.025,
      cc = mixc(c, pick(K.pal), R() * 0.6),
      hh = Math.min(h, cap * 0.9),
      sp = 0.02 + hh * 0.2;
    const n0 = A.n;
    for (let i = 0; i < nb; i++) {
      const ox = R.gauss() * sp,
        oz = R.gauss() * sp,
        u = R(),
        L = hh * Math.exp(clamp(R.gauss(), -2, 1.4) * 0.5) * 1.1;
      const az = R() < hab.share ? lean + R.gauss() * 0.5 : R() * TAU,
        rad = R.range(0.0018, 0.0032) * K.thick * scaleR,
        k = R.range(0.6, 1.3);
      const top = g + Math.min(cap, hh * R.range(0.7, 1.3)),
        ao = nb > 4 ? 0.55 : 0.8;
      if (u < hab.lodge)
        blade(x + ox, y, z + oz, L * 1.3, rad * 1.15, az, R.range(0.45, 0.95), R.range(0.9, 1.9), cc, k, top, {
          still: true,
          ao,
        });
      else if (u < hab.lodge + hab.heads)
        blade(
          x + ox,
          y,
          z + oz,
          L * 1.15,
          rad * 0.8,
          az,
          hab.tilt + R.range(0, 0.2),
          R.range(0.15, 0.7),
          cc,
          k * 1.1,
          top - 0.03,
          { head: true, ao, segs: 4 },
        );
      else
        blade(
          x + ox,
          y,
          z + oz,
          L,
          rad,
          az,
          hab.tilt + R.range(0, 0.3),
          R() < 0.65 ? R.range(0.1, 0.5) : R.range(0.7, 1.4),
          cc,
          k,
          top,
          { kink: R() < 0.12, ao },
        );
    }
    return A.n - n0;
  }
  function shoot(x, z, h, c, az, lean, sr = 1) {
    const cap = G.room(x, z, K.tall);
    if (cap < 0.07 || G.inLane(x, z, 0.05)) return;
    A.id++;
    tallIds.add(A.id);
    const g = H(x, z),
      L = Math.min(h, cap * 1.05),
      k = R.range(0.8, 1.3),
      top = g + cap;
    const go = (px, py, pz, a, th, len, r, dep) => {
      const n = dep > 1 ? 7 : 4,
        st = len / n;
      let side = R() < 0.5 ? 1 : -1;
      const cv = R.range(-0.15, 0.5);
      for (let s = 0; s < n; s++) {
        th = clamp(th + cv / n + R.gauss() * 0.1, 0, 2.2);
        a += R.gauss() * 0.18;
        if (py > top) break;
        const nx = px + Math.cos(a) * Math.sin(th) * st,
          ny = py + Math.cos(th) * st,
          nz = pz + Math.sin(a) * Math.sin(th) * st,
          ra = r * (1 - (0.7 * s) / n),
          rb = r * (1 - (0.7 * (s + 1)) / n);
        A.put(px, py, pz, nx, ny, nz, ra, rb, c, k, 0.9, 1, (0.003 * s) / n);
        px = nx;
        py = ny;
        pz = nz;
        if (dep && s >= 1 && s < n - 1 && R() < 0.6) {
          side = -side;
          go(
            px,
            py,
            pz,
            a + side * R.range(0.5, 1.8),
            clamp(th + R.range(0.25, 0.75), 0.3, 1.5),
            len * R.range(0.3, 0.55),
            rb * 0.7,
            dep - 1,
          );
        }
      }
    };
    go(x, g - 0.02, z, az, lean, L, (0.0028 + L * 0.007) * sr, 2);
  }
  const HABS = [
    { lodge: 0.15, heads: 0.25, share: 0.75, tilt: 0.12, hk: 1.1 },
    { lodge: 0.45, heads: 0.08, share: 0.8, tilt: 0.25, hk: 0.85 },
    { lodge: 0.28, heads: 0.18, share: 0.65, tilt: 0.14, hk: 1.0 },
  ];
  function colony({ x, z, v, size, h, segs, habit, wood, dir }) {
    const hab = HABS[habit % 3],
      c = pick(K.pal);
    const across = Math.atan2(v.r[2], v.r[0]),
      lean = across + (R() < 0.7 ? 0 : Math.PI) + R.gauss() * 0.4;
    const away = proj(v, x, H(x, z), z)[0] > 0 ? 0 : Math.PI,
      ax0 = across + away + (dir || (R() < 0.5 ? -1 : 1)) * R.range(0.8, 1.5);
    const sr = clamp(v.fw / 2.6, 0.95, 1.3),
      end = A.n + segs * 0.8,
      top = h * hab.hk;
    const lobes = [{ x, z, s: 1, r: size * 0.13 }];
    let lx = x,
      lz = z,
      ax = ax0;
    for (let i = 1, nl = R.int(3, 5); i < nl; i++) {
      ax += R.gauss() * 0.55;
      const st = size * R.range(0.16, 0.34),
        s = R.range(0.35, 0.75) * (1 - i * 0.1);
      lx += Math.cos(ax) * st;
      lz += Math.sin(ax) * st;
      lobes.push({ x: lx, z: lz, s, r: size * (0.05 + 0.08 * s) });
    }
    {
      const a = ax0 + Math.PI * R.range(0.4, 0.8) * (R() < 0.5 ? 1 : -1),
        st = size * 0.25;
      lobes.push({ x: x + Math.cos(a) * st, z: z + Math.sin(a) * st, s: 0.45, r: size * 0.07 });
    }
    const nw = Math.round(wood * K.woody);
    if (nw) {
      const cc = pick(K.cane);
      for (let i = 0; i < nw; i++) {
        const l = i < nw * 0.6 ? lobes[1] : pick(lobes);
        shoot(
          l.x + R.gauss() * 0.08 * size,
          l.z + R.gauss() * 0.08 * size,
          top * R.range(0.8, 1.7),
          cc,
          lean + R.gauss() * 1.3,
          R.range(0.05, 0.7),
          sr,
        );
      }
    }
    for (let i = Math.round(R.range(4, 8) * size); i > 0; i--) {
      const l = R() < 0.6 ? lobes[0] : pick(lobes),
        px = l.x + R.gauss() * l.r,
        pz = l.z + R.gauss() * l.r,
        cap = G.room(px, pz, K.tall);
      if (cap < 0.08 || G.inLane(px, pz, 0.03)) continue;
      A.id++;
      tallIds.add(A.id);
      const g = H(px, pz),
        hh = Math.min(cap - 0.03, top * R.range(1.1, 1.7) * (0.7 + 0.3 * l.s));
      blade(
        px,
        g - 0.02,
        pz,
        hh * 1.15,
        R.range(0.0017, 0.0025) * K.thick * sr,
        lean + R.gauss() * 0.5,
        R.range(0.08, 0.4),
        R.range(0.2, 1.0),
        c,
        R.range(0.9, 1.25),
        g + cap - 0.03,
        { head: R() < 0.6, ao: 0.8, segs: 5, kink: R() < 0.15 },
      );
    }
    let miss = 0;
    while (A.n < end && miss < 80) {
      const l = R() < 0.45 ? lobes[0] : pick(lobes),
        du = R.gauss() * l.r * 1.5,
        dv = R.gauss() * l.r;
      const px = l.x + Math.cos(ax0) * du - Math.sin(ax0) * dv,
        pz = l.z + Math.sin(ax0) * du + Math.cos(ax0) * dv;
      const core = Math.exp(-(du * du + dv * dv) / (3 * l.r * l.r));
      if (N.simplex2(px * 5 + 17, pz * 5) < -0.3 && R() < 0.85) {
        miss++;
        continue;
      }
      const hh = top * (0.5 + 0.55 * l.s) * (0.55 + 0.55 * core) * R.range(0.6, 1.3),
        nb = Math.max(1, Math.round((0.8 + 4.5 * core * l.s) * R.range(0.5, 1.5)));
      if (!crown(px, pz, hh, nb, c, lean + R.gauss() * 0.35, hab, sr)) miss++;
    }
    const end2 = A.n + segs * 0.25 * K.trail;
    miss = 0;
    while (A.n < end2 && miss < 60) {
      const t = R() ** 1.6,
        l = R() < 0.7 ? lobes[lobes.length - 2] : lobes[0],
        d = size * (0.1 + (l === lobes[0] ? 0.5 : 1.2) * t) * K.trail,
        a = ax0 + R.gauss() * (l === lobes[0] ? 1.6 : 0.4);
      const px = l.x + Math.cos(a) * d + R.gauss() * 0.06,
        pz = l.z + Math.sin(a) * d + R.gauss() * 0.06;
      if (
        !crown(px, pz, top * R.range(0.3, 0.85) * (1 - 0.4 * t), R() < 0.75 ? 1 : 2, c, lean + R.gauss() * 0.4, hab, sr)
      )
        miss++;
    }
  }
  const WHITE = [0.9, 0.92, 0.95];
  function branch(x, z, az, L, r0, cap, eye, snowy) {
    W.id++;
    const c = K.bark,
      k = R.range(0.9, 1.15),
      ph = R() * 6;
    const arch = Math.max(r0 * 0.6, Math.min(cap - r0 * 1.6, r0 * R.range(1.2, 2.2))),
      pk = R.range(0.3, 0.55);
    let ex = eye[0] - x,
      ez = eye[2] - z;
    const el = Math.hypot(ex, ez) || 1;
    ex /= el;
    ez /= el;
    const snow = [],
      amt = (s) => clamp(0.55 + 0.7 * N.simplex2(s * 5 + ph, ph), 0, 1.2);
    const seg = (p, q, ra, rb, s, s1) => {
      W.put(p[0], p[1], p[2], q[0], q[1], q[2], ra, rb, c, k * (0.85 + 0.25 * N.simplex2(s * 9, ph)), 1, 1);
      if (snowy && ra > 0.008 && Math.max(amt(s), amt(s1)) > 0.35) snow.push([p, q, ra, rb, amt(s), amt(s1)]);
    };
    const limb = (p, a, len, ra, dep, up, s0, main) => {
      const m = clamp(Math.floor(len / (ra * 3.2)), 3, main ? 16 : 6),
        st = len / m,
        taper = main ? 0.55 : 0.8;
      let da = R.gauss() * 0.04,
        side = R() < 0.5 ? 1 : -1,
        next = main ? Math.round(m * R.range(0.3, 0.45)) : R.int(1, 3);
      for (let i = 0; i < m; i++) {
        const t = (i + 1) / m,
          r1 = ra * (1 - (taper * i) / m),
          r2 = ra * (1 - taper * t);
        da = da * 0.7 + R.gauss() * (main ? 0.07 : 0.14);
        a += da;
        const nx = p[0] + Math.cos(a) * st,
          nz = p[2] + Math.sin(a) * st,
          g = H(nx, nz);
        const lift = t < pk ? Math.sqrt(t / pk) : 1 - (0.8 * (t - pk)) / (1 - pk);
        const y = main
          ? g - r0 * 0.8 + (arch + r0 * 0.8) * lift
          : clamp(p[1] + up * st * (1 - 1.6 * t), g - r2, g + Math.max(0.02, cap - r2));
        const q = [nx, y, nz];
        seg(p, q, r1, r2, s0 + i * st, s0 + t * len);
        p = q;
        if (dep > 0 && i === next && i < m - 1) {
          next += R.int(2, 4);
          side = -side;
          a -= side * 0.12;
          limb(
            p,
            a + side * R.range(0.4, 0.95),
            len * R.range(0.3, 0.55),
            Math.max(0.0025, r2 * 0.55),
            dep - 1,
            R.range(-0.2, 0.7),
            s0 + R() * 3,
            false,
          );
        }
      }
    };
    const sx = x - (Math.cos(az) * L) / 2,
      sz = z - (Math.sin(az) * L) / 2;
    limb([sx, H(sx, sz) - r0 * 0.8, sz], az, L, r0, snowy ? 2 : 1, 0, 0, true);
    for (const [p, q, ra, rb, a, b] of snow)
      W.put(
        p[0] + ex * ra * 0.8,
        p[1] + ra * 0.8,
        p[2] + ez * ra * 0.8,
        q[0] + ex * rb * 0.8,
        q[1] + rb * 0.8,
        q[2] + ez * rb * 0.8,
        ra * (0.1 + 0.55 * a),
        rb * (0.1 + 0.55 * b),
        WHITE,
        1,
        1,
        2,
      );
  }
  const shots = [];
  for (const v of V) {
    let s = shots.find((q) => q.id === v.shot);
    if (!s) shots.push((s = { id: v.shot, v: [] }));
    s.v.push(v);
  }
  for (const s of shots) {
    s.fw = s.v[0].fw;
    s.face = s.v.reduce((a, v) => a + v.face, 0) < 0 ? -1 : 1;
    s.moving = s.v[0].moving;
  }
  shots.sort((a, b) => a.fw - b.fw);
  const placed = [];
  const seen = (x, z, list, h = 0.08) => {
    const g = H(x, z) + h;
    let n = 0;
    for (const v of list) {
      const [X, Y, d] = proj(v, x, g, z);
      if (d > 0 && Math.abs(X) < v.tw * 0.95 && Y > -v.th) n++;
    }
    return n / list.length;
  };
  const held = shots[0].v.filter((_, i) => i % 3 === 0);
  const inHeld = (x, z, g, m = 1.3) =>
    held.some((w) => {
      const o = proj(w, x, g + 0.1, z);
      return o[2] > 0 && Math.abs(o[0]) < w.tw * m && o[1] > -w.th * 1.4;
    });
  function choose(s, slot, test, tries = 160) {
    let best = null,
      bs = 0;
    for (let i = 0; i < tries; i++) {
      const v = s.v[Math.min(s.v.length - 1, Math.floor(R.range(slot.t0 ?? 0, slot.t1 ?? 1) * s.v.length))];
      const u = R.range(slot.u[0], slot.u[1]) * s.face,
        off = R.range(slot.d[0], slot.d[1]) * clamp(v.z / 13, 0.5, 1.5),
        d = v.z + off;
      if (d < 2.5) continue;
      const [x, z] = groundAt(v, u * v.tw, d),
        g = H(x, z),
        [X, Y] = proj(v, x, g, z);
      if (Y < -v.th * 0.97) continue;
      if (s !== shots[0] && inHeld(x, z, g, 1.2)) continue;
      let sep = 1;
      for (const q of placed) {
        const small = q.kind === 'twig' || slot.kind === 'twig',
          gap = (s.moving ? 1.0 : 0.75) * (small ? 0.4 : 1);
        if (Math.hypot(q.x - x, q.z - z) < gap) {
          sep = 0;
          break;
        }
        const o = proj(v, q.x, H(q.x, q.z), q.z);
        if (o[2] > 0 && !small && Math.abs(o[0] - X) < v.tw * 0.55 && Math.abs(o[1] - Y) < v.th * 0.25) sep *= 0.15;
      }
      if (!sep) continue;
      const q = test(v, x, z);
      if (!q) continue;
      let merit =
        ((0.15 + seen(x, z, s.v)) * (0.05 + Math.min(1.1, q.cap / slot.want) ** 3) * sep * R.range(0.85, 1.15)) /
        (1 + 0.12 * Math.abs(off));
      if (off > -0.3)
        for (const w of s.v) {
          const o = proj(w, x, g, z);
          if (o[0] > w.x0 && o[0] < w.x1) merit *= 1 - 2.5 / s.v.length;
        }
      if (merit > bs) {
        bs = merit;
        best = { ...q, x, z, v };
      }
    }
    return best;
  }
  const grassT = (v, x, z) => {
    if (G.inLane(x, z, 0.15)) return null;
    const cap = G.room(x, z);
    return cap < 0.07 ? null : { cap };
  };
  const woodT = (len, min) => (v, x, z) => {
    const L = Math.min(len, v.fw * 0.3) * R.range(0.85, 1.15),
      inward = proj(v, x, H(x, z), z)[0] > 0 ? Math.PI : 0;
    const az = Math.atan2(v.r[2], v.r[0]) + inward + (R() < 0.5 ? -1 : 1) * R.range(0.3, 0.7);
    let cap = 0.2;
    for (const f of [-0.5, -0.15, 0.2, 0.5]) {
      const px = x + Math.cos(az) * L * f,
        pz = z + Math.sin(az) * L * f;
      if (G.inLane(px, pz, 0.05)) return null;
      cap = Math.min(cap, G.raw(px, pz, 0.05, 0));
      if (cap < min) return null;
    }
    return { cap, L, az };
  };
  const flip = (a, b) => (K.side < 0 ? [a, b] : [-b, -a]);
  const total = K.budget * 0.95;
  shots.forEach((s, si) => {
    const share = total * (si === 0 ? 0.4 : 0.6 / Math.max(1, shots.length - 1)) * K.density,
      sc = clamp(s.fw / 2.4, 0.9, 1.35);
    const last = s.id === V[V.length - 1].shot;
    const main = !s.moving
      ? { u: flip(-1.0, -0.75), d: [0.6, 2.2], want: 0.24 }
      : last
        ? { u: [-1.0, -0.45], d: [-K.near, 2.5], want: 0.18, t0: 0.3, t1: 0.8 }
        : { u: [-1, 1], d: [0.7, 2.8], want: 0.24 };
    let q = choose(s, main, grassT, 220);
    if (!q || q.cap < main.want * 0.6) {
      const alt = choose(s, { ...main, u: [-1, 1], d: [-K.near, 3], t0: 0, t1: 1 }, grassT);
      if (alt && (!q || alt.cap > q.cap * 1.3)) q = alt;
    }
    if (q) {
      placed.push({ ...q, kind: 'grass' });
      colony({
        ...q,
        size: 1.25 * sc * K.size,
        h: K.height * 1.1,
        segs: share * 0.8,
        habit: [0, 2, 1][si % 3],
        wood: 5,
      });
    }
    const mu = q ? (proj(q.v, q.x, H(q.x, q.z), q.z)[0] / q.v.tw) * s.face : -0.8;
    const minor = {
      u: mu < 0 ? [0.55, 1.0] : [-1.0, -0.55],
      d: s.moving ? [-K.near * 1.2, 1.5] : [-K.near, 1.6],
      want: 0.12,
    };
    const m =
      choose(s, minor, grassT) ||
      (s.moving ? choose(s, { ...minor, u: [-1, 1], d: [-K.near * 1.3, 2.5] }, grassT) : null);
    if (m) {
      placed.push({ ...m, kind: 'grass' });
      colony({ ...m, size: 0.8 * sc * K.size, h: K.height * 0.75, segs: share * 0.2, habit: 1 + si, wood: 2 });
    }
    choose(
      s,
      {
        kind: 'branch',
        u: s.moving ? [-1, 1] : mu < 0 ? [-1.1, -0.7] : [0.7, 1.1],
        d: s.moving ? [-K.near, -0.6] : [-K.near, 1.2],
        want: 0.1,
      },
      woodT(0.9, 0.06),
    ) || choose(s, { kind: 'branch', u: [-0.95, 0.95], d: [-K.near, s.moving ? 0 : 2], want: 0.1 }, woodT(0.9, 0.05));
    for (let i = 0; i < 2; i++) {
      const t = choose(s, { kind: 'twig', u: [-0.9, 0.9], d: [-K.near, 2], want: 0.06 }, woodT(0.4, 0.03), 50);
      if (t) {
        placed.push({ ...t, kind: 'twig' });
        branch(t.x, t.z, t.az + R.gauss() * 0.5, t.L, R.range(0.005, 0.008) * sc, Math.min(t.cap, 0.05), t.v.p, false);
      }
    }
  });
  const finish = (B) => {
    const D = B.D,
      bad = new Set();
    for (let i = 0; i < B.n; i++) {
      const o = i * 16,
        id = D[o + 14];
      if (bad.has(id)) continue;
      const x = D[o + 4],
        y = D[o + 5],
        z = D[o + 6],
        ex = tallIds.has(id) ? K.tall + 0.02 : 0.02;
      if (G.footD(x, z) < K.clear * 0.6 || G.inLane(x, z, -0.08)) {
        bad.add(id);
        continue;
      }
      for (const v of V) {
        const dx = x - v.p[0],
          dy = y - v.p[1],
          dz = z - v.p[2],
          d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
        if (d < 0.3 || d > v.zn) continue;
        const X = (dx * v.r[0] + dz * v.r[2]) / d;
        if (X < v.x0 || X > v.x1) continue;
        const Y = (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / d;
        if (Y > underAt(v, X, X) + (ex + (v.pass ? K.passing : 0)) / v.z) {
          bad.add(id);
          break;
        }
      }
    }
    let n = 0;
    for (let i = 0; i < B.n; i++)
      if (!bad.has(D[i * 16 + 14])) {
        if (n !== i) D.copyWithin(n * 16, i * 16, i * 16 + 16);
        n++;
      }
    return { data: D.slice(0, n * 16), count: n, cut: B.n - n };
  };
  return {
    grass: finish(A),
    wood: finish(W),
    placed: placed.map((q) => ({
      kind: q.kind,
      shot: q.v.id,
      x: +q.x.toFixed(2),
      z: +q.z.toFixed(2),
      cap: +q.cap.toFixed(2),
    })),
  };
}

function trimUnseen(g, V, want) {
  if (want <= 0 || !g.count) return 0;
  const D = g.data,
    vs = V.filter((_, i) => i % 3 === 0),
    keep = new Uint8Array(g.count).fill(1);
  let cut = 0;
  for (let a = 0; a < g.count && cut < want;) {
    let b = a + 1;
    while (b < g.count && D[b * 16 + 14] === D[a * 16 + 14] && b - a < 400) b++;
    const o = a * 16,
      x = D[o],
      z = D[o + 2];
    let vis = false;
    for (const v of vs) {
      const dx = x - v.p[0],
        dz = z - v.p[2],
        d = dx * v.hx + dz * v.hz;
      if (d > -1 && Math.abs(dx * v.r[0] + dz * v.r[2]) < d * v.tw * 1.5 + 3) {
        vis = true;
        break;
      }
    }
    if (!vis) {
      keep.fill(0, a, b);
      cut += b - a;
    }
    a = b;
  }
  if (cut) {
    const E = new Float32Array((g.count - cut) * 16);
    let n = 0;
    for (let i = 0; i < g.count; i++) if (keep[i]) E.set(D.subarray(i * 16, i * 16 + 16), n++ * 16);
    g.data = E;
    g.count = n;
  }
  return cut;
}

export const ext = {
  name: 'fore',
  order: 40,
  plantsLate(g, env) {
    const o = env.ctx?.options?.fore;
    if (o === false) return g;
    try {
      const t0 = performance.now(),
        K0 = { ...FORE, ...(o || {}) },
        S = sampleViews(env),
        sets = [];
      let V0 = null;
      for (const alt of [{}, ...(env.world ? ALTS : [])]) {
        const K = { ...K0, ...alt },
          V = prepare(S.views, env.H, K);
        if (!V.length) return g;
        V0 ||= V;
        const G = makeGuard(V, S, env.H, K, env.trees, env.logs),
          F = growFore(V, G, K, env.ctx?.seed || 1, env.H);
        sets.push({ F, K });
        console.log(
          '[fore]',
          JSON.stringify({
            grass: F.grass.count,
            wood: F.wood.count,
            cut: F.grass.cut + F.wood.cut,
            ms: Math.round(performance.now() - t0),
            placed: F.placed.filter((p) => p.kind !== 'twig'),
          }),
        );
      }
      trimUnseen(g, V0, Math.min(K0.trim, sets[0].F.grass.count + sets[0].F.wood.count));
      env.fore = sets;
    } catch (e) {
      console.warn('[fore] skipped', e?.stack || e);
    }
    return g;
  },
  field(env, add) {
    if (!env.fore) return;
    const W = env.world,
      gens = W?.splats?.gens,
      groups = [];
    env.fore.forEach(({ F, K }, i) => {
      const sfx = i ? '' + i : '';
      add('foreGrass' + sfx, F.grass.data, F.grass.count, { ...K.look, ...(env.ctx?.options?.veg || {}) });
      add('foreWood' + sfx, F.wood.data, F.wood.count, { ...K.woodLook });
      if (gens)
        groups.push(
          [gens.find((q) => q.name === 'foreGrass' + sfx), gens.find((q) => q.name === 'foreWood' + sfx)].filter(
            Boolean,
          ),
        );
    });
    if (!groups[0]?.length) return;
    const P = { ...groups[0][0].params };
    for (const gr of groups) if (gr[0]) gr[0].params = P;
    let cur = 0;
    const sel = (i) => {
      cur = i;
      groups.forEach((gr, j) => gr.forEach((q) => (q.on = j === i)));
    };
    if (groups.length > 1) {
      sel(0);
      Object.defineProperty(P, 'alt', { get: () => cur, set: sel, enumerable: true });
    }
    (W.tunables ||= {}).fore = P;
  },
};
