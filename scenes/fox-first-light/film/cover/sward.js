import { TAU, clamp, lerp, mix3, makeNoise, Fibers, M_GRASS, M_WOOD } from './util.js';

export const SWARD_PAL = [
  [0.3, 0.265, 0.22],
  [0.25, 0.225, 0.19],
  [0.35, 0.32, 0.275],
  [0.27, 0.23, 0.185],
  [0.29, 0.275, 0.25],
];
export const SWARD_DARK = [
  [0.26, 0.23, 0.195],
  [0.2, 0.175, 0.15],
  [0.29, 0.27, 0.24],
  [0.23, 0.195, 0.155],
  [0.17, 0.155, 0.14],
];
const CANE = [
  [0.14, 0.09, 0.075],
  [0.12, 0.105, 0.095],
  [0.17, 0.135, 0.11],
];
const HABS = [
  { lodge: 0.15, heads: 0.25, share: 0.75, tilt: 0.12, hk: 1.1 },
  { lodge: 0.45, heads: 0.08, share: 0.8, tilt: 0.25, hk: 0.85 },
  { lodge: 0.28, heads: 0.18, share: 0.65, tilt: 0.14, hk: 1.0 },
];

export function sward(R, o = {}) {
  const F = new Fibers(3000),
    N = makeNoise((R() * 1e5) | 0),
    pal = o.pal || SWARD_PAL,
    thick = o.thick ?? 1;
  const size = o.size ?? 1.2,
    segs = o.segs ?? 2200,
    hab = HABS[(o.habit ?? 0) % 3],
    c = R.pick(pal);
  const lean = R.gauss() * 0.3,
    ax0 = Math.PI / 2 + R.gauss() * 0.3,
    top = (o.h ?? 0.26) * hab.hk;
  const put = (ax, ay, az, bx, by, bz, ra, rb, col, k, ao, mat, sw, op = 1) =>
    F.put(ax, ay, az, bx, by, bz, ra, rb, col, k, mat, sw, sw, op, ao);
  function blade(x, y, z, L, rad, az, th, droop, col, k, cap, b = {}) {
    const rise = Math.max(0.35, Math.cos(Math.min(1.25, th + droop * 0.4)));
    if (L * rise > (cap - y) * 1.05) L = Math.max(0.03, ((cap - y) * 1.05) / rise);
    const n = b.segs || (droop > 0.9 ? 6 : 4),
      st = L / n,
      turn = R.gauss() * 0.3,
      kink = b.kink ? R.int(1, Math.max(1, n - 2)) : -1;
    let r = rad;
    const sw = b.still ? 0 : 0.025 * L,
      ao0 = b.ao ?? 0.6;
    F.begin(b.head ? 1.5 : 1);
    for (let s = 0; s < n; s++) {
      const t = s / n,
        t1 = (s + 1) / n;
      const nx = x + Math.cos(az) * Math.sin(th) * st,
        nz = z + Math.sin(az) * Math.sin(th) * st;
      let ny = y + Math.cos(th) * st;
      if (th > 1.6) ny = Math.max(ny, Math.min(y, -0.005));
      const r1 = rad * (1 - 0.75 * t1);
      put(x, y, z, nx, ny, nz, r, r1, col, k * (0.8 + 0.3 * t), lerp(ao0, 1, t1), M_GRASS, sw * t * t);
      x = nx;
      y = ny;
      z = nz;
      r = r1;
      az += turn / n;
      th = Math.min(2.4, th + (droop / n) * (0.4 + 1.2 * t));
      if (s === kink) {
        th = Math.min(2.6, th + R.range(0.7, 1.5));
        az += R.gauss() * 0.6;
      }
    }
    if (b.head) {
      const dx = Math.cos(az) * Math.sin(th),
        dy = Math.cos(th),
        dz = Math.sin(az) * Math.sin(th),
        hl = Math.min(0.05, L * 0.18),
        hr = R.range(0.002, 0.003) * thick,
        s2 = sw * 0.8;
      const mx = x + dx * hl * 0.3,
        my = y + dy * hl * 0.3,
        mz = z + dz * hl * 0.3;
      put(
        x - dx * hl * 0.6,
        y - dy * hl * 0.6,
        z - dz * hl * 0.6,
        mx,
        my,
        mz,
        hr * 0.7,
        hr,
        col,
        k,
        1,
        M_GRASS,
        s2,
        0.8,
      );
      put(mx, my, mz, x + dx * hl, y + dy * hl - 0.004, z + dz * hl, hr, hr * 0.3, col, k * 1.05, 1, M_GRASS, s2, 0.75);
    }
  }
  function crown(x, z, hh, nb, ln) {
    const y = -0.025,
      cc = mix3(c, R.pick(pal), R() * 0.6),
      sp = 0.02 + hh * 0.2;
    for (let i = 0; i < nb; i++) {
      const ox = R.gauss() * sp,
        oz = R.gauss() * sp,
        u = R(),
        L = hh * Math.exp(clamp(R.gauss(), -2, 1.4) * 0.5) * 1.1;
      const az = R() < hab.share ? ln + R.gauss() * 0.5 : R() * TAU,
        rad = R.range(0.0018, 0.0032) * thick,
        k = R.range(0.6, 1.3);
      const cap = hh * R.range(0.7, 1.3),
        ao = nb > 4 ? 0.55 : 0.8;
      if (u < hab.lodge)
        blade(x + ox, y, z + oz, L * 1.3, rad * 1.15, az, R.range(0.45, 0.95), R.range(0.9, 1.9), cc, k, cap, {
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
          cap - 0.03,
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
          cap,
          { kink: R() < 0.12, ao },
        );
    }
  }
  function shoot(x, z, L, col, az, ln) {
    const k = R.range(0.8, 1.3);
    const go = (px, py, pz, a, th, len, r, dep) => {
      const n = dep > 1 ? 7 : 4,
        st = len / n;
      let side = R() < 0.5 ? 1 : -1;
      const cv = R.range(-0.15, 0.5);
      F.begin(2);
      for (let s = 0; s < n; s++) {
        th = clamp(th + cv / n + R.gauss() * 0.1, 0, 2.2);
        a += R.gauss() * 0.18;
        const nx = px + Math.cos(a) * Math.sin(th) * st,
          ny = py + Math.cos(th) * st,
          nz = pz + Math.sin(a) * Math.sin(th) * st,
          ra = r * (1 - (0.7 * s) / n),
          rb = r * (1 - (0.7 * (s + 1)) / n);
        put(px, py, pz, nx, ny, nz, ra, rb, col, k, 0.9, M_WOOD, (0.003 * s) / n);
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
    go(x, -0.02, z, az, ln, L, 0.0028 + L * 0.007, 2);
  }
  if (o.stand) {
    const knots = o.stand,
      total = knots.reduce((a, q) => a + q[2], 0),
      mix = o.mix || [0.35, 0.35, 0.2],
      P2 = o.pal || SWARD_DARK;
    for (const [cx, cz, w, sp, hh] of knots) {
      const stop = F.n + (segs * w) / total,
        ln = (R() < 0.6 ? 0 : Math.PI) + R.gauss() * 0.7,
        base = R.pick(P2);
      while (F.n < stop) {
        const stray = R() < 0.15 ? 2.3 : 1,
          a = R.gauss() * stray,
          b = R.gauss() * stray,
          core = Math.exp(-(a * a + b * b) * 0.5);
        let x = cx + a * sp,
          z = cz + b * sp * (o.deep ?? 2.5);
        const u = R(),
          form = u < mix[0] ? 0 : u < mix[0] + mix[1] ? 1 : u < mix[0] + mix[1] + mix[2] ? 2 : 3;
        const h = hh * (0.3 + 0.85 * R() ** 1.5) * (0.55 + 0.45 * core);
        let az = R() < 0.55 ? ln + R.gauss() * 0.6 : R() * 6.28;
        const col = R() < 0.45 ? base : R.pick(P2),
          k = R.range(0.6, 1.2) * (o.gain ?? 1);
        let th,
          dr,
          len = h;
        if (form === 0) {
          th = R.range(0.08, 0.45);
          dr = R.range(0.25, 0.8);
          len *= 1.1;
        } else if (form === 1) {
          th = R.range(0.35, 0.8);
          dr = R.range(1.1, 1.9);
          len *= 1.6;
        } else if (form === 2) {
          th = R.range(0.85, 1.2);
          dr = R.range(0.4, 0.8);
          len *= 1.9;
        } else {
          th = R.range(0.1, 0.4);
          dr = 0.3;
          len *= 1.5;
        }
        const rise = form === 3 ? 0.6 : Math.max(0.3, Math.cos(Math.min(1.3, th + dr * 0.45)));
        len = Math.min(len, h / rise);
        const n = 6,
          st = len / n,
          rad = R.range(0.0015, 0.0027) * thick,
          tw = R.gauss() * 0.1;
        let y = -0.02,
          r = rad;
        F.begin(1);
        for (let i = 0; i < n; i++) {
          const t = i / n,
            nx = x + Math.cos(az) * Math.sin(th) * st,
            nz = z + Math.sin(az) * Math.sin(th) * st;
          const ny = clamp(y + Math.cos(th) * st, -0.005, h),
            r1 = rad * (1 - (0.8 * (i + 1)) / n);
          put(
            x,
            y,
            z,
            nx,
            ny,
            nz,
            r,
            r1,
            col,
            k * (0.75 + 0.35 * t),
            lerp(0.6, 1, t),
            M_GRASS,
            form === 2 ? 0 : 0.006 * t * t,
          );
          x = nx;
          y = ny;
          z = nz;
          r = r1;
          az += tw;
          th = Math.min(2.3, th + (dr / n) * (0.4 + 1.2 * t));
          if (form === 3 && i === 2) {
            th += R.range(1.0, 1.6);
            az += R.gauss() * 0.5;
          }
        }
      }
    }
    return F;
  }
  const lobes = [{ x: 0, z: 0, s: 1, r: size * 0.13 }];
  let lx = 0,
    lz = 0,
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
    lobes.push({ x: Math.cos(a) * st, z: Math.sin(a) * st, s: 0.45, r: size * 0.07 });
  }
  const nw = o.wood ?? 3;
  if (nw) {
    const cc = R.pick(CANE);
    for (let i = 0; i < nw; i++) {
      const l = i < nw * 0.6 ? lobes[1] : R.pick(lobes);
      shoot(
        l.x + R.gauss() * 0.08 * size,
        l.z + R.gauss() * 0.08 * size,
        top * R.range(0.8, 1.5),
        cc,
        lean + R.gauss() * 1.3,
        R.range(0.05, 0.7),
      );
    }
  }
  for (let i = Math.round(R.range(4, 8) * size); i > 0; i--) {
    const l = R() < 0.6 ? lobes[0] : R.pick(lobes),
      px = l.x + R.gauss() * l.r,
      pz = l.z + R.gauss() * l.r,
      hh = top * R.range(1.1, 1.6) * (0.7 + 0.3 * l.s);
    blade(
      px,
      -0.02,
      pz,
      hh * 1.15,
      R.range(0.0017, 0.0025) * thick,
      lean + R.gauss() * 0.5,
      R.range(0.08, 0.4),
      R.range(0.2, 1.0),
      c,
      R.range(0.9, 1.25),
      hh,
      { head: R() < 0.6, ao: 0.8, segs: 5, kink: R() < 0.15 },
    );
  }
  let miss = 0;
  while (F.n < segs * 0.8 && miss < 200) {
    const l = R() < 0.45 ? lobes[0] : R.pick(lobes),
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
    crown(px, pz, hh, nb, lean + R.gauss() * 0.35);
  }
  const end2 = F.n + segs * 0.25 * (o.trail ?? 0.8);
  while (F.n < end2) {
    const t = R() ** 1.6,
      l = R() < 0.7 ? lobes[lobes.length - 2] : lobes[0],
      d = size * (0.1 + (l === lobes[0] ? 0.5 : 1.0) * t),
      a = ax0 + R.gauss() * (l === lobes[0] ? 1.6 : 0.4);
    crown(
      l.x + Math.cos(a) * d + R.gauss() * 0.06,
      l.z + Math.sin(a) * d + R.gauss() * 0.06,
      top * R.range(0.3, 0.85) * (1 - 0.4 * t),
      R() < 0.75 ? 1 : 2,
      lean + R.gauss() * 0.4,
    );
  }
  return F;
}
