import { rng, noise, fbm, sstep } from './site.js';
import * as S from './shapes.js';

const TAU = 6.2831853;
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export const PAL = {
  stone: [0.08, 0.077, 0.075],
  fresh: [0.14, 0.137, 0.135],
  scoria: [0.12, 0.066, 0.05],
  cinder: [0.032, 0.03, 0.03],
  pumice: [0.2, 0.185, 0.165],
  dust: [0.14, 0.128, 0.115],
  lichen: [0.15, 0.158, 0.12],
  lichen2: [0.18, 0.13, 0.07],
  bark: [0.04, 0.033, 0.028],
  grey: [0.07, 0.065, 0.06],
  pale: [0.085, 0.08, 0.075],
  char: [0.02, 0.019, 0.018],
  ash: [0.08, 0.078, 0.076],
  heart: [0.06, 0.05, 0.04],
  needle: [0.135, 0.1, 0.072],
  needle2: [0.11, 0.085, 0.064],
  duff: [0.05, 0.04, 0.033],
  cone: [0.1, 0.078, 0.06],
  grass: {
    a: [0.145, 0.126, 0.094],
    b: [0.115, 0.101, 0.077],
    old: [0.092, 0.084, 0.074],
    base: [0.058, 0.052, 0.044],
    tip: [0.185, 0.164, 0.128],
    seed: [0.14, 0.128, 0.104],
  },
  grass2: {
    a: [0.088, 0.09, 0.066],
    b: [0.11, 0.104, 0.08],
    old: [0.085, 0.08, 0.07],
    base: [0.042, 0.041, 0.034],
    tip: [0.13, 0.124, 0.102],
    seed: [0.13, 0.12, 0.095],
  },
  sage: { a: [0.072, 0.077, 0.068], b: [0.092, 0.095, 0.084], stem: [0.07, 0.065, 0.06], dead: [0.07, 0.067, 0.063] },
  bitter: {
    a: [0.064, 0.075, 0.05],
    b: [0.086, 0.094, 0.062],
    stem: [0.065, 0.058, 0.052],
    dead: [0.068, 0.064, 0.06],
  },
  broom: {
    a: [0.07, 0.072, 0.056],
    b: [0.09, 0.088, 0.07],
    stem: [0.07, 0.063, 0.052],
    dead: [0.068, 0.064, 0.058],
    flower: [0.14, 0.125, 0.09],
  },
  burnt: { a: [0.03, 0.028, 0.026], b: [0.03, 0.028, 0.026], stem: [0.024, 0.022, 0.021], dead: [0.04, 0.037, 0.035] },
  cushion: { a: [0.075, 0.078, 0.07], b: [0.095, 0.095, 0.084], flower: [0.15, 0.14, 0.12] },
  cushion2: { a: [0.085, 0.07, 0.058], b: [0.075, 0.073, 0.06], flower: [0.14, 0.12, 0.1] },
  fern: { a: [0.055, 0.063, 0.044], b: [0.072, 0.077, 0.054], old: [0.095, 0.08, 0.06] },
  pine: { a: [0.032, 0.043, 0.03], b: [0.05, 0.06, 0.037], stem: [0.06, 0.048, 0.04] },
};

export function place(site, cfg) {
  const { H, P, R: RAD, trees, wind } = site,
    cheap = site.cheap,
    D = (cfg.density ?? 1) * (cheap ? 0.6 : 1);
  let R = rng(site.seed);
  const hAt = site.hAt,
    gauss = () => (R() + R() + R() - 1.5) * 1.4;
  const stats = {};
  const count = (k) => (stats[k] = (stats[k] || 0) + 1);
  const VC = 1,
    VN = Math.ceil((2 * RAD) / VC),
    vis = new Float32Array(VN * VN).fill(Infinity);
  const cams = site.cams.filter((_, i) => i % 4 === 0);
  const seen = (c, x, y, z) => {
    const dx = c.e[0] - x,
      dy = c.e[1] - y,
      dz = c.e[2] - z,
      L = Math.hypot(dx, dz),
      st = 0.5 / L;
    for (let u = st; u < 1; u += u * L < 12 ? st : st * 3) {
      const qx = x + dx * u,
        qz = z + dz * u;
      if (Math.abs(qx - P[0]) > RAD || Math.abs(qz - P[2]) > RAD) break;
      if (hAt(qx, qz) > y + dy * u + 0.05) return false;
    }
    return true;
  };
  for (let j = 0; j < VN; j++)
    for (let i = 0; i < VN; i++) {
      const x = site.x0 + (i + 0.5) * VC,
        z = site.z0 + (j + 0.5) * VC;
      if (Math.hypot(x - P[0], z - P[2]) > RAD - 3) continue;
      const y = hAt(x, z) + 0.45;
      let best = Infinity;
      for (const c of cams) {
        const a = x - c.e[0],
          b = y - c.e[1],
          d = z - c.e[2],
          q = a * c.f[0] + b * c.f[1] + d * c.f[2];
        if (q < 2) continue;
        if (
          Math.abs(a * c.r[0] + d * c.r[2]) > q * c.tx + 2 ||
          Math.abs(a * c.u[0] + b * c.u[1] + d * c.u[2]) > q * c.ty + 2
        )
          continue;
        const fp = (q * c.ty) / 540;
        if (fp < best * 0.85 && seen(c, x, y, z)) best = fp;
      }
      vis[j * VN + i] = best;
    }
  const cdf = new Float32Array(VN * VN);
  let tot = 0,
    nseen = 0;
  for (let k = 0; k < VN * VN; k++) {
    const x = site.x0 + ((k % VN) + 0.5),
      z = site.z0 + (((k / VN) | 0) + 0.5),
      r = Math.hypot(x - P[0], z - P[2]);
    let w = 0;
    if (r < RAD - 3 && site.clear(x, z) > 0) {
      const near = 1 - 0.75 * sstep(14, 40, r);
      if (vis[k] < 0.08) {
        nseen++;
        w = near * (vis[k] < 0.026 ? 2.6 : 1);
      } else w = (cams.length ? 0.04 : 1) * near;
    }
    tot += w;
    cdf[k] = tot;
  }
  stats.seenM2 = nseen;
  const any = () => {
    const v = R() * tot;
    let lo = 0,
      hi = VN * VN - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cdf[m] < v) lo = m + 1;
      else hi = m;
    }
    return [site.x0 + (lo % VN) + R(), site.z0 + ((lo / VN) | 0) + R()];
  };
  const fpAt = (x, z) => {
    const i = Math.floor(x - site.x0),
      j = Math.floor(z - site.z0);
    let b = 0.04;
    for (let v = -1; v <= 1; v++)
      for (let u = -1; u <= 1; u++) {
        const a = i + u,
          c = j + v;
        if (a >= 0 && c >= 0 && a < VN && c < VN) b = Math.min(b, vis[c * VN + a]);
      }
    return b;
  };
  const isSeen = (x, z) => {
    const i = Math.floor(x - site.x0),
      j = Math.floor(z - site.z0);
    return i >= 0 && j >= 0 && i < VN && j < VN && vis[j * VN + i] < 0.08;
  };
  const guards = site.cams.filter((c, i) => i % 6 === 0 && c.t > site.touchdown + 0.5 && c.t < site.liftoff),
    feet = site.feet.filter((_, i) => i % 3 === 0);
  const hides = (x, y, z, h) => {
    for (const c of guards)
      for (const f of feet) {
        const dx = f[0] - c.e[0],
          dz = f[2] - c.e[2],
          L2 = dx * dx + dz * dz,
          u = ((x - c.e[0]) * dx + (z - c.e[2]) * dz) / L2;
        if (u <= 0 || u >= 1) continue;
        const ox = x - c.e[0] - dx * u,
          oz = z - c.e[2] - dz * u;
        if (ox * ox + oz * oz > 2.5) continue;
        if (y + h > c.e[1] + (f[1] + 0.5 - c.e[1]) * u) return true;
      }
    return false;
  };
  const behind = (x, y, z) => {
    for (const c of guards) {
      const pr = (a, b, d) => {
        a -= c.e[0];
        b -= c.e[1];
        d -= c.e[2];
        const q = a * c.f[0] + b * c.f[1] + d * c.f[2];
        return [(a * c.r[0] + d * c.r[2]) / q, (a * c.u[0] + b * c.u[1] + d * c.u[2]) / q, q];
      };
      const o = pr(P[0], P[1], P[2]),
        p = pr(x, y, z);
      if (p[2] > o[2] - 3 && Math.abs(p[0] - o[0]) * o[2] < 14 && (p[1] - o[1]) * o[2] > -2.0) return true;
    }
    return false;
  };
  const slope = (x, z, e = 0.6) => 1 - site.normal(x, z, e)[1];
  const nearTree = (x, z) => {
    let b = null,
      d = 1e9;
    for (const t of trees) {
      const q = Math.hypot(t.x - x, t.z - z);
      if (q < d) {
        d = q;
        b = t;
      }
    }
    return [b, d];
  };
  const heat = (x, z) => 1 - sstep(cfg.lavaNear ?? 25, cfg.lavaFar ?? 56, site.lava(x, z));
  const patch = (x, z) => fbm(x / 9, z / 9, 3);
  const patch2 = (x, z) => fbm(x / 3.2, z / 3.2, 9);
  const ok = (x, z, m = 0) => {
    if (Math.abs(x - P[0]) > RAD - 2 || Math.abs(z - P[2]) > RAD - 2) return false;
    const c = site.clear(x, z);
    return c > m + noise(x / 2.5, z / 2.5, 5) * 1.2 && site.lava(x, z) > 6;
  };
  const trunk = (x, z) => {
    for (const t of trees) if (Math.hypot(t.x - x, t.z - z) < 0.25 + t.h * 0.035) return true;
    return false;
  };
  const roll = (x, z, run, stop = 0.12) => {
    let vx = 0,
      vz = 0,
      e = 1;
    const st = 0.3;
    for (let i = 0; i < 40; i++) {
      const gx = hAt(x + 0.5, z) - hAt(x - 0.5, z),
        gz = hAt(x, z + 0.5) - hAt(x, z - 0.5),
        s = Math.hypot(gx, gz);
      vx = vx * 0.7 - gx * 0.5;
      vz = vz * 0.7 - gz * 0.5;
      const v = Math.hypot(vx, vz);
      e -= ((stop + 0.02) / run) * (s < 0.5 ? 1.5 : 0.4);
      if (v < 0.04 || e <= 0 || (s < stop && i > 2 && R() < 0.3)) break;
      const nx = x + (vx / v) * st,
        nz = z + (vz / v) * st;
      if (hAt(nx, nz) > hAt(x, z) + 0.08) break;
      x = nx;
      z = nz;
    }
    return [x, z];
  };
  const settle = (x, z, r = 0.8) => {
    let b = [x, z],
      s = -1e9;
    for (let i = 0; i < 6; i++) {
      const qx = x + (R() - 0.5) * 2 * r,
        qz = z + (R() - 0.5) * 2 * r,
        v = Math.min(site.hollow(qx, qz), 0.2) - slope(qx, qz, 0.4) * 0.8 + (isSeen(qx, qz) ? 0.15 : 0);
      if (v > s) {
        s = v;
        b = [qx, qz];
      }
    }
    return b;
  };
  const downhill = (x, z) => {
    const n = site.normal(x, z, 1.5);
    return Math.atan2(n[2], n[0]);
  };
  const windA = Math.atan2(wind[1], wind[0]);
  const CH = 12,
    chunks = new Map(),
    probes = [],
    marks = site.marks;
  const chunk = (x, z) => {
    const k = Math.floor(x / CH) + ',' + Math.floor(z / CH);
    let m = chunks.get(k);
    if (!m) {
      m = new S.Mesh();
      m.probes = probes;
      chunks.set(k, m);
    }
    return m;
  };
  const shared = new Map();
  const ground = (x, z, y) => {
    const k = Math.floor(x / 2) + ',' + Math.floor(z / 2) + ',' + Math.floor(y / 1.5);
    const m = chunk(x, z);
    let p = shared.get(k);
    if (p === undefined) {
      p = m.addProbe(x, y + 0.12, z, 0, site.normal(x, z, 1.0), 0, 0, 0.3);
      shared.set(k, p);
    }
    m.probe = p;
    return m;
  };
  const lit = new Map();
  const plant = (x, y, z, h, flex, wrap = 0.5) => {
    const m = chunk(x, z),
      n = site.normal(x, z, 1.2),
      l = Math.hypot(n[0] * 0.5, 1, n[2] * 0.5);
    const k = Math.floor(x / 2) + ',' + Math.floor(z / 2) + ',' + Math.floor(y / 1.2) + (wrap > 0 ? 'p' : 'w');
    let q = lit.get(k);
    const p = m.addProbe(
      x,
      y + h * 0.7,
      z,
      flex * h,
      [(n[0] * 0.5) / l, 1 / l, (n[2] * 0.5) / l],
      wrap,
      R() * TAU,
      0.35,
      q ?? -1,
    );
    if (q === undefined) lit.set(k, p);
    return m;
  };
  const seatY = (x, z, r) =>
    Math.max(H(x, z) - 0.08, (H(x, z) * 2 + H(x + r, z) + H(x - r, z) + H(x, z + r) + H(x, z - r)) / 6);
  const taken = [];
  const room = (x, z, r) => {
    for (const t of taken) if (Math.abs(t[0] - x) < 4 && Math.hypot(t[0] - x, t[1] - z) < t[2] + r) return false;
    taken.push([x, z, r]);
    return true;
  };
  const lod = (x, z) => (cheap ? 0.6 : 1) * (isSeen(x, z) || !cams.length ? (fpAt(x, z) < 0.028 ? 1 : 0.65) : 0.25);
  const keepIt = (x, z) => !cams.length || isSeen(x, z) || R() < 0.15;
  const PK = cfg.plants ?? 1,
    WK = cfg.wood ?? 1,
    SK = cfg.stones ?? 1;
  const life = (x, z) => {
    const [t, d] = nearTree(x, z);
    const hol = site.hollow(x, z),
      bas = site.basin(x, z),
      sl = slope(x, z, 0.8);
    let v = 0.02 + sstep(0.42, 0.62, patch(x, z)) * (0.6 + 0.8 * patch2(x, z));
    v *= 0.4 + 1.1 * sstep(-0.05, 0.25, hol) + 0.4 * sstep(0.2, 1.5, bas);
    v *= 1 - sstep(0.45, 0.8, sl);
    if (t && !t.burnt) v += 0.5 * (1 - sstep(2, 10, d));
    v *= 1 - 0.7 * heat(x, z);
    v *= 0.3 + 0.7 * sstep(0.5, 3.5, site.clear(x, z));
    return v;
  };
  const lean = [wind[0] * 0.12, wind[1] * 0.12];
  let grove = false;
  const addTuft = (x, z, h, pal) => {
    if (!ok(x, z, 0.6) || trunk(x, z) || slope(x, z, 0.4) > 0.7) return;
    const y = seatY(x, z, 0.12),
      fp = fpAt(x, z);
    if (site.swept(x, z) < 0) h = Math.min(h, 0.2);
    if (h > 0.25 && (hides(x, y, z, h) || (!grove && behind(x, y + h, z)))) h = 0.18 + R() * 0.06;
    const m = plant(x, y, z, h, 0.35, 0.5),
      w = Math.max(0.012, fp * 0.7),
      q = lod(x, z);
    S.tuft(m, x, y, z, h, R, pal, {
      w: w / Math.sqrt(q),
      blades: Math.round((11 + h * 40) * q),
      seeds: 0,
      lean,
      old: 0.25 + R() * 0.3,
    });
    marks.push({ x, y, z, r: h * 0.6, kind: 'grass' });
    count('tufts');
  };
  const addShrub = (x, z, h, pal, o = {}) => {
    if (!ok(x, z, 1.0) || trunk(x, z) || slope(x, z, 0.6) > 0.75 || site.swept(x, z) < 0) return;
    const y = seatY(x, z, 0.2),
      fp = fpAt(x, z);
    if (hides(x, y, z, h)) {
      if (hides(x, y, z, 0.3)) return;
      h = Math.min(h, 0.3);
    }
    if (!o.grove && h > 0.32 && behind(x, y + h, z)) h = 0.25 + R() * 0.07;
    if (!room(x, z, h * 0.3)) return;
    const m = plant(x, y, z, h, o.char ? 0.05 : 0.18, o.char ? 0 : 0.6),
      q = lod(x, z);
    S.shrub(m, x, y, z, h, R, pal, {
      size: (Math.max(0.052, fp * 2.4) * (0.9 + h * 0.4)) / Math.sqrt(q),
      per: Math.round(13 * q),
      lean,
      wide: 1.1 + R() * 0.6,
      clump: 0.28,
      dead: 0.03 + R() * 0.1 + heat(x, z) * 0.2,
      ...o,
    });
    marks.push({ x, y, z, r: h * 0.8, kind: o.char ? 'char' : 'shrub' });
    count(o.char ? 'burntShrubs' : 'shrubs');
  };
  const addCushion = (x, z, r, pal) => {
    if (!ok(x, z, 0.6) || trunk(x, z) || slope(x, z, 0.5) > 0.6) return;
    const y = H(x, z),
      fp = fpAt(x, z),
      q = lod(x, z);
    const m = plant(x, y, z, r * 0.5, 0.05, 0.5);
    S.cushion(m, H, x, z, r, r * (0.3 + R() * 0.2), R, pal, {
      size: Math.max(0.045, fp * 2.2),
      per: Math.round(13 * q),
      flowerK: R() < 0.5 ? 0.35 : 0.05,
    });
    marks.push({ x, y, z, r, kind: 'cushion' });
    count('cushions');
  };
  const addFern = (x, z, r) => {
    if (!ok(x, z, 0.6) || trunk(x, z)) return;
    const y = seatY(x, z, 0.1),
      m = plant(x, y, z, r * 0.6, 0.3, 0.6);
    S.rosette(m, x, y, z, r, R, PAL.fern, { w: Math.max(0.035, r * 0.17), old: 0.15 + heat(x, z), up: 1.1 });
    count('ferns');
  };
  const addSapling = (x, z, h) => {
    if (!ok(x, z, 2.5) || trunk(x, z) || site.swept(x, z) < 1 || slope(x, z, 0.6) > 0.55) return;
    const y = seatY(x, z, 0.15),
      fp = fpAt(x, z);
    if (hides(x, y, z, h) || behind(x, y + h, z) || !room(x, z, 0.5)) return;
    const m = plant(x, y, z, h, 0.12, 0.6);
    S.sapling(m, x, y, z, h, R, PAL.pine, { size: Math.max(0.07, fp * 3.0) });
    marks.push({ x, y, z, r: h * 0.4, kind: 'shrub' });
    count('saplings');
  };
  let colonies = 0;
  const dens = cheap ? 0.75 : 1;
  const cand = [];
  for (let it = 0; it < 5000; it++) {
    let [x, z] = any();
    const l = life(x, z);
    if (l < 0.05) continue;
    [x, z] = settle(x, z, 0.6);
    if (!ok(x, z, 1.5) || trunk(x, z)) continue;
    cand.push({ x, z, y: H(x, z), s: l * (0.5 + R()) });
  }
  cand.sort((p, q) => q.s - p.s);
  const sites = [],
    apart = (c, size, gap) => !sites.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < (q.size + size) * 0.8 + gap);
  const views = [-0.5, 2, 4, 6, 8]
    .map((d) =>
      site.cams.reduce(
        (b, c) => (!b || Math.abs(c.t - site.touchdown - d) < Math.abs(b.t - site.touchdown - d) ? c : b),
        null,
      ),
    )
    .filter(Boolean);
  const proj = (c, x, y, z) => {
    const a = x - c.e[0],
      b = y - c.e[1],
      d = z - c.e[2],
      q = a * c.f[0] + b * c.f[1] + d * c.f[2];
    return q < 2
      ? null
      : [(a * c.r[0] + d * c.r[2]) / (q * c.ty), (a * c.u[0] + b * c.u[1] + d * c.u[2]) / (q * c.ty), q];
  };
  const perView = Math.round((cfg.perView ?? 6) * (cheap ? 0.85 : 1) * PK * (cfg.density ?? 1));
  views.sort((p, q) => Math.hypot(p.e[0] - P[0], p.e[2] - P[2]) - Math.hypot(q.e[0] - P[0], q.e[2] - P[2]));
  const live = trees.filter((t) => !t.dead && !t.burnt);
  if (live.length && views.length) {
    const gv = views.reduce((b, c) => (Math.abs(c.t - site.touchdown) < Math.abs(b.t - site.touchdown) ? c : b));
    const on = [];
    for (let it = 0; it < 1500 && on.length < 6 * PK; it++) {
      const t = live[(R() * live.length) | 0],
        dx = gv.e[0] - t.x,
        dz = gv.e[2] - t.z,
        l = Math.hypot(dx, dz),
        d = 1.5 + R() * 11,
        o = gauss() * 4;
      const [x, z] = settle(t.x + (dx / l) * d - (dz / l) * o, t.z + (dz / l) * d + (dx / l) * o, 0.6);
      if (!ok(x, z, 1.5) || trunk(x, z) || slope(x, z, 0.6) > 0.5) continue;
      const y = H(x, z),
        p = proj(gv, x, y + 0.3, z);
      if (
        !p ||
        Math.abs(p[0]) > 1.7 ||
        Math.abs(p[1]) > 0.95 ||
        on.some((q) => Math.hypot(q[0] - p[0], (q[1] - p[1]) * 1.5) < 0.34) ||
        !seen(gv, x, y + 0.3, z)
      )
        continue;
      sites.push({ x, z, y, size: 1.6 + R() * 1.0, v: gv, grove: true });
      on.push(p);
    }
  }
  for (const v of views) {
    const on = [];
    const inV = (p) => p && Math.abs(p[0]) < 1.6 && Math.abs(p[1]) < 0.88;
    for (const q of sites) {
      const p = proj(v, q.x, q.y + 0.3, q.z);
      if (inV(p) && seen(v, q.x, q.y + 0.3, q.z)) on.push(p);
    }
    for (const c of cand) {
      if (on.length >= perView) break;
      const p = proj(v, c.x, c.y + 0.25, c.z);
      if (!inV(p) || on.some((o) => Math.hypot(o[0] - p[0], (o[1] - p[1]) * 1.6) < 0.55)) continue;
      const size = 1.4 + Math.pow(R(), 1.3) * 1.2;
      if (
        !apart(c, size, 2.0) ||
        behind(c.x, c.y + 0.6, c.z) ||
        site.swept(c.x, c.z) < 0 ||
        !seen(v, c.x, c.y + 0.1, c.z)
      )
        continue;
      sites.push({ ...c, size, v });
      on.push(p);
    }
  }
  for (const c of cand) {
    if (sites.length >= perView * 2 + 8 * PK) break;
    const size = 1.0 + Math.pow(R(), 1.3) * 1.2;
    if (apart(c, size, 6)) sites.push({ ...c, size });
  }
  for (const { x, z, size, v, grove: gr } of sites) {
    colonies++;
    grove = !!gr;
    R = rng(site.seed * 31 + colonies);
    const kind = gr ? 0.3 + R() * 0.45 : [0.5, 0.1, 0.6, 0.4, 0.85, 0.7, 0.15, 0.95][(colonies - 1) % 8],
      [t, d] = nearTree(x, z),
      shade = t && d < 7 && !t.dead;
    const gp = R() < (shade ? 0.6 : 0.3) ? PAL.grass2 : PAL.grass,
      big = (0.34 + R() * 0.1) * (gr ? 1.2 : 1);
    const along = downhill(x, z) + Math.PI / 2,
      ca = Math.cos(along),
      sa = Math.sin(along);
    const subs = [[x, z]];
    for (let i = 0; i < 3 + size * 2; i++) {
      const a = gauss() * size * 0.8,
        b = gauss() * size * 0.4;
      const q = settle(x + ca * a - sa * b, z + sa * a + ca * b, 0.4);
      if (!v || seen(v, q[0], hAt(q[0], q[1]) + 0.3, q[1])) subs.push(q);
    }
    const kid = (s = 1) => {
      let p;
      for (let i = 0; i < 3; i++) {
        const q = subs[(R() * subs.length) | 0];
        p = [q[0] + gauss() * 0.36 * s, q[1] + gauss() * 0.36 * s];
        if (!v || seen(v, p[0], hAt(p[0], p[1]) + 0.3, p[1])) break;
      }
      return p;
    };
    const n = Math.round((40 + size * 30) * dens * (v || !views.length ? 1 : 0.5)),
      fall = (p) => Math.max(0.55, 1 - Math.hypot(p[0] - x, p[1] - z) / (size * 2.5));
    const tufts = (m, k = 1) => {
      for (let i = 0; i < m; i++) {
        const p = kid();
        addTuft(...p, big * k * fall(p) * (0.7 + R() * 0.45), gp);
      }
    };
    if (kind < 0.3) {
      tufts(n);
      for (let i = 0; i < size * 2.5; i++) addCushion(...kid(), 0.15 + R() * 0.15, PAL.cushion);
      addShrub(x, z, 0.36 + R() * 0.12, PAL.bitter, { grove: gr });
    } else if (kind < 0.85) {
      const sp = shade || R() < 0.45 ? PAL.bitter : R() < 0.7 ? PAL.sage : PAL.broom,
        o = { ...(sp === PAL.broom ? { wide: 0.8, clump: 0.22 } : {}), grove: gr };
      const tall = gr ? 1.25 : 1;
      addShrub(x, z, (0.6 + R() * 0.18) * tall, sp, o);
      for (let i = 1; i < subs.length + (cheap ? 1 : 5); i++) {
        const q = subs[i] || kid(1.5);
        addShrub(...q, (0.36 + R() * 0.28) * (0.7 + 0.4 * fall(q)) * tall, sp, o);
      }
      tufts(n * 0.7, 0.9);
    } else if (kind < 0.94) {
      const cp = R() < 0.6 ? PAL.cushion : PAL.cushion2;
      for (let i = 0; i < n * 0.35; i++) {
        const p = kid();
        addCushion(...p, (0.15 + R() * 0.2) * fall(p) * 1.2, cp);
      }
      tufts(n * 0.5, 0.85);
    } else {
      for (let i = 0; i < n * 0.4; i++) addFern(...kid(0.8), 0.18 + R() * 0.12);
      tufts(n * 0.5, 0.85);
    }
    for (let i = 0; i < 3; i++) addTuft(...settle(...kid(2.5), 0.3), big * 0.6, gp);
  }
  grove = false;
  stats.colonies = colonies;
  R = rng(site.seed + 101);
  for (const t of trees)
    if (!t.dead && !t.burnt) {
      const tv = views.find((v) => {
        const p = proj(v, t.x, t.y + 1, t.z);
        return p && Math.abs(p[0]) < 1.8;
      });
      for (let c = 0, tr = 0; c < 4 && tr < 80; tr++) {
        const a = R() * TAU,
          d = 1.5 + R() * 4,
          [cx, cz] = settle(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, 0.6);
        if (tv && tr < 70 && !seen(tv, cx, hAt(cx, cz) + 0.3, cz)) continue;
        c++;
        grove = true;
        if (c % 3) {
          addShrub(cx, cz, 0.6 + R() * 0.25, c % 3 === 1 ? PAL.bitter : PAL.sage, { grove: true });
          for (let i = 0; i < (cheap ? 2 : 4); i++)
            addShrub(cx + gauss() * 0.7, cz + gauss() * 0.7, 0.38 + R() * 0.25, PAL.bitter, { grove: true });
        } else addCushion(cx, cz, 0.4, PAL.cushion);
        for (let i = 0; i < 38 * dens * (tv || !views.length ? 1 : 0.4); i++)
          addTuft(cx + gauss() * 0.6, cz + gauss() * 0.6, 0.34 + R() * 0.2, c % 2 ? PAL.grass : PAL.grass2);
        grove = false;
      }
      for (let i = 0; i < 2 * D * PK; i++) {
        const a = R() * TAU,
          d = 2.5 + R() * 4;
        addSapling(...settle(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d), 0.5 + R() * 0.5);
      }
    }
  for (let i = 0, n = 0; i < 3000 && n < 10 * D * PK; i++) {
    const [x, z] = any();
    if (site.hollow(x, z) < 0.1 || R() < heat(x, z) * 0.8) continue;
    n++;
    addTuft(x, z, 0.16 + R() * 0.08, PAL.grass);
  }
  R = rng(site.seed + 202);
  const drift = (t, s) => {
    const a = R() * TAU,
      d = Math.abs(gauss()) * t.r * 1.6 * s + 0.5,
      w = R() * 3 * s;
    const x = t.x + Math.cos(a) * d + wind[0] * w,
      z = t.z + Math.sin(a) * d + wind[1] * w;
    return roll(x, z, 0.3 + R() * 0.5, 0.2);
  };
  const wood = (x, z, len, r, yaw, o) => {
    if (!ok(x, z, 0.2 + len * 0.4) || trunk(x, z) || (len < 1 && !keepIt(x, z))) return null;
    const y = H(x, z),
      fp = fpAt(x, z);
    r = Math.max(r, fp * 0.6);
    const m = ground(x, z, y);
    let col, opt;
    if (o === 'char') {
      col = mul(PAL.char, 0.8 + R() * 0.6);
      opt = { char: true, top: PAL.ash, topK: 0.15 + R() * 0.3, capCol: PAL.char, taper: 0.3 + R() * 0.3 };
    } else if (o === 'grey') {
      col = mul(mix3(PAL.bark, PAL.grey, 0.5 + R() * 0.5), 0.75 + R() * 0.4);
      opt = { top: PAL.pale, topK: 0.2, capCol: PAL.heart };
    } else {
      col = mul(PAL.bark, 0.75 + R() * 0.45);
      opt = { capCol: PAL.heart };
    }
    const big = len > 0.45;
    const pts = S.stick(m, H, x, z, len, r, yaw, R, col, {
      ...opt,
      minR: Math.max(0.013, fp * 0.5),
      twigs: big ? 1 + ((R() * 2) | 0) : R() < 0.35 ? 1 : 0,
      twigL: 0.9,
      rise: 0.02,
      fork: 0,
      kink: o === 'char' ? 0.7 : 1.0,
      rest: 0.3,
      bridge: 0.06,
    });
    if (pts) {
      count(o === 'char' ? 'charred' : 'sticks');
      if (big) marks.push({ x, y, z, r: len * 0.4, kind: o === 'char' ? 'char' : 'wood' });
    }
    return pts;
  };
  const log = (x, z, len, r, yaw, o) => {
    len = Math.min(0.9, len * 0.45);
    if (!ok(x, z, 0.5 + len / 2) || trunk(x, z) || site.swept(x, z) < 0.5 || slope(x, z, 1) > 0.35) return false;
    const y = H(x, z);
    if (hides(x, y, z, r * 3)) return false;
    const m = chunk(x, z);
    m.addProbe(x, y + r * 2.5, z, 0, site.normal(x, z, 1.5), 0, 0, 0.4);
    const ch = o === 'char',
      cut = R();
    const pts = S.stick(m, H, x, z, len, r, downhill(x, z) + Math.PI / 2 + gauss() * 0.5, R, ch ? PAL.char : PAL.grey, {
      char: ch,
      taper: 0.35,
      kink: 0.6,
      bridge: 0.08,
      rest: 0.4,
      top: ch ? PAL.ash : PAL.pale,
      topK: 0.2,
      capCol: ch ? PAL.char : PAL.heart,
      colAt: ch
        ? (u) => mix3(PAL.char, [0.06, 0.046, 0.037], sstep(cut, cut + 0.3, u) * 0.7)
        : (u) => mul(mix3(PAL.grey, PAL.bark, sstep(0.4, 0.7, noise(u * 5, cut * 9, 2)) * 0.85), 0.8 + R() * 0.3),
      twigs: 1,
      twigL: 0.6,
      rise: 0.02,
      minR: 0.02,
    });
    if (!pts) return false;
    count('logs');
    for (const p of pts) {
      marks.push({ x: p[0], y: p[1], z: p[2], r: r * 3.5, kind: ch ? 'char' : 'wood' });
      taken.push([p[0], p[2], r * 2]);
    }
    for (let i = 0; i < 10 * D; i++) {
      const p = pts[(R() * pts.length) | 0];
      wood(p[0] + gauss() * 0.5, p[2] + gauss() * 0.5, 0.12 + R() * 0.25, 0.018 + R() * 0.015, R() * TAU, o);
    }
    return true;
  };
  const litter = (x, z, r, burnt, sl = 0.5) => {
    if (cfg.mats === false || !ok(x, z, r * 0.7) || slope(x, z, 0.6) > sl) return;
    const y = H(x, z),
      fp = fpAt(x, z);
    marks.push({ x, y, z, r, kind: burnt ? 'char' : 'needles' });
    if (!keepIt(x, z)) return;
    const m = ground(x, z, y);
    const a = burnt ? [0.03, 0.027, 0.025] : mul(mix3(PAL.needle, PAL.needle2, R()), 0.8 + R() * 0.35),
      b = burnt ? [0.07, 0.066, 0.062] : mix3(PAL.duff, PAL.needle2, R() * 0.6);
    S.mat(
      m,
      H,
      x,
      z,
      r,
      r * (0.5 + R() * 0.4),
      downhill(x, z) + Math.PI / 2 + gauss() * 0.4,
      0.03 + r * 0.04,
      R,
      a,
      b,
      { strands: Math.round(50 * lod(x, z) * (0.5 + r)), len: 0.22, w: Math.max(0.016, fp * 0.75) },
    );
    count('mats');
  };
  const coneAt = (x, z, burnt) => {
    if (!ok(x, z, 0.2) || !keepIt(x, z)) return;
    const y = H(x, z);
    S.cone(
      ground(x, z, y),
      x,
      y,
      z,
      0.14 + R() * 0.1,
      R() * TAU,
      R,
      burnt ? PAL.char : mul(PAL.cone, 0.7 + R() * 0.7),
      site.normal(x, z, 0.4),
    );
    count('cones');
  };
  const tangle = (cx, cz, n, kindW, s = 0.5) => {
    const dir = downhill(cx, cz) + Math.PI / 2;
    for (let i = 0; i < n; i++)
      wood(
        cx + gauss() * s,
        cz + gauss() * s,
        0.15 + Math.pow(R(), 1.6) * 0.35,
        0.018 + R() * 0.016,
        R() < 0.6 ? dir + gauss() * 0.6 : R() * TAU,
        kindW(),
      );
  };
  const across = (x, z) => downhill(x, z) + Math.PI / 2 + gauss() * 0.7;
  for (const t of trees) {
    const burnt = t.burnt,
      dead = t.dead,
      k = D * WK,
      kindW = () =>
        burnt ? (R() < 0.85 ? 'char' : 'grey') : dead ? (R() < 0.8 ? 'grey' : 'char') : R() < 0.4 ? 'grey' : 'bark';
    for (let i = 0; i < (dead ? 6 : 20) * k; i++) {
      const [x, z] = settle(...drift(t, 1.1), 0.8);
      litter(x, z, 0.4 + R() * 0.8, burnt);
    }
    if (dead || burnt || R() < 0.5)
      for (let i = 0, got = 0; i < 10 && got < (dead || burnt ? 2 : 1); i++) {
        const a = R() * TAU,
          d = 1.5 + R() * 3;
        if (
          log(
            t.x + Math.cos(a) * d,
            t.z + Math.sin(a) * d,
            1.4 + R() * 1.2,
            0.07 + R() * 0.05,
            a,
            burnt ? 'char' : 'grey',
          )
        )
          got++;
      }
    for (let i = 0; i < (dead ? 12 : 8) * k; i++) {
      const [x, z] = drift(t, 1.1);
      wood(x, z, 0.45 + R() * 0.3, 0.03 + R() * 0.02, across(x, z), kindW());
    }
    for (let c = 0; c < 9 * k; c++) {
      const [cx, cz] = settle(...drift(t, 1.2), 0.8);
      tangle(cx, cz, 6 + ((R() * 10) | 0), kindW, 0.4);
    }
    if (!dead)
      for (let c = 0; c < 8 * k; c++) {
        const [cx, cz] = settle(...roll(...drift(t, 1), 1.0), 0.5);
        for (let i = 0; i < 2 + ((R() * 6) | 0); i++) coneAt(cx + gauss() * 0.5, cz + gauss() * 0.5, burnt);
      }
  }
  sites.forEach((q, qi) => {
    if (!q.v || !(q.grove || qi % 3 === 0)) return;
    const [t, d] = nearTree(q.x, q.z),
      ch = (t?.burnt && d < 14) || heat(q.x, q.z) > 0.4;
    const kindW = () => (ch ? 'char' : R() < 0.5 ? 'grey' : 'bark');
    for (let i = 0, got = 0; i < 12 && got < (q.grove ? 2 : 1); i++) {
      const [x, z] = settle(q.x + gauss() * 1.8, q.z + gauss() * 1.8, 0.6);
      if (!ok(x, z, 0.6) || slope(x, z, 0.6) > 0.6 || !seen(q.v, x, hAt(x, z) + 0.05, z)) continue;
      got++;
      litter(x, z, 0.7 + R() * 0.5, ch, 0.65);
      litter(x + gauss() * 0.6, z + gauss() * 0.6, 0.45 + R() * 0.3, ch, 0.65);
      if (!log(x, z, 1.6 + R() * 0.5, 0.045 + R() * 0.02, 0, ch ? 'char' : 'grey'))
        wood(x, z, 0.6 + R() * 0.25, 0.04 + R() * 0.015, across(x, z), kindW());
      wood(x + gauss() * 0.4, z + gauss() * 0.4, 0.5 + R() * 0.25, 0.035 + R() * 0.015, across(x, z), kindW());
      tangle(x, z, Math.round(14 * D), kindW, 0.45);
      for (let j = 0; j < 7 * D; j++) coneAt(x + gauss() * 0.5, z + gauss() * 0.5, ch);
    }
  });
  const traps = [];
  for (let i = 0, n = 0; i < 6000 && n < 45 * D * WK; i++) {
    let [x, z] = any();
    const [t, d] = nearTree(x, z),
      hh = heat(x, z);
    const src = t ? Math.exp(-Math.max(0, d - 4) / 10) : 0.3;
    if (R() > (0.2 + src + hh * 0.5) * sstep(0.35, 0.6, fbm(x / 6, z / 6, 51))) continue;
    [x, z] = settle(x, z, 0.8);
    if (!ok(x, z, 0.8) || slope(x, z, 0.6) > 0.45 || traps.some((q) => Math.hypot(q[0] - x, q[1] - z) < 2.5)) continue;
    traps.push([x, z]);
    n++;
    const ch = (t?.burnt && d < 12) || R() < hh * 1.6 + 0.15,
      fresh = t && !t.dead && !t.burnt && d < 14;
    const kindW = () => (ch ? (R() < 0.85 ? 'char' : 'grey') : fresh && R() < 0.6 ? 'bark' : 'grey');
    const u = R();
    if (u < 0.15) log(x, z, 1.2 + R() * 0.8, 0.05 + R() * 0.03, 0, ch ? 'char' : 'grey');
    else if (u < 0.6) wood(x, z, 0.45 + R() * 0.25, 0.03 + R() * 0.015, across(x, z), kindW());
    if (fresh || ch || R() < 0.3) {
      litter(x, z, 0.35 + R() * 0.5, ch);
      litter(...settle(x + gauss() * 0.7, z + gauss() * 0.7, 0.4), 0.25 + R() * 0.3, ch);
    }
    tangle(x, z, 8 + ((R() * 12) | 0), kindW, 0.4);
    if (fresh || (ch && R() < 0.5))
      for (let j = 0; j < 2 + ((R() * 6) | 0); j++) coneAt(x + gauss() * 0.5, z + gauss() * 0.5, ch);
  }
  R = rng(site.seed + 303);
  const kit = S.stoneKit(R, 15),
    small = kit.filter((_, i) => i % 3 === 0),
    large = kit.filter((_, i) => i % 3 !== 0);
  const stoneAt = (x, z, r, fam, age) => {
    if (!ok(x, z, r < 0.1 ? -0.3 : r)) return;
    const fp = fpAt(x, z);
    if (r * 2 < fp * (cheap ? 4.4 : 3.5) || !keepIt(x, z)) return;
    if (slope(x, z, 0.35) > 0.7) return;
    const y = H(x, z),
      n = site.normal(x, z, Math.max(0.3, r * 1.5)),
      K = r > 0.26 && !cheap && fp < 0.028 ? large[(R() * large.length) | 0] : small[(R() * small.length) | 0];
    const col = mul(mix3(fam, PAL.stone, R() * 0.4), 0.75 + R() * 0.5);
    S.stone(ground(x, z, y), K, x, y, z, r, n, R, col, {
      dust: PAL.dust,
      blend: r < 0.08 ? 0.4 : 0.25,
      sink: R() * 0.3,
      lichen: R() < 0.8 ? PAL.lichen : PAL.lichen2,
      lichenK: r > 0.13 ? age * 0.5 : 0,
    });
    count('stones');
    if (r > 0.15) marks.push({ x, y, z, r: r * 1.5, kind: 'stone' });
  };
  const fams = [PAL.fresh, PAL.scoria, PAL.cinder, PAL.fresh, PAL.cinder, PAL.scoria];
  const wantS = Math.round(110 * D * SK);
  for (let it = 0, n = 0; it < wantS * 20 && n < wantS; it++) {
    const [x, z] = any();
    const src = slope(x, z, 1.0),
      srcP = fbm(x / 7, z / 7, 31);
    if (R() > sstep(0.05, 0.35, src) * sstep(0.45, 0.65, srcP) + 0.02) continue;
    n++;
    const fam = fams[Math.floor(Math.min(0.999, Math.max(0, (noise(x / 8, z / 8, 40) - 0.2) / 0.6)) * 6)],
      age = (1 - heat(x, z)) * sstep(0.4, 0.7, fbm(x / 8, z / 8, 44));
    const cnt = 14 + ((R() * R() * 50) | 0),
      dmax = 0.12 + R() * 0.18;
    for (let i = 0; i < cnt; i++) {
      const r = Math.min(dmax, 0.045 * Math.pow(1 - R() * 0.97, -1 / 1.5));
      const [qx, qz] = roll(x + gauss() * 0.7, z + gauss() * 0.7, 0.2 + r * 4 + R() * 0.3, 0.15 + R() * 0.15);
      stoneAt(qx + gauss() * 0.25, qz + gauss() * 0.25, r, R() < 0.03 ? PAL.pumice : fam, age);
    }
  }
  for (let it = 0, n = 0; it < 8000 && n < 55 * D * SK; it++) {
    const [x, z] = any();
    if (site.hollow(x, z) < 0.03 || patch2(x, z) < 0.5 || slope(x, z, 0.5) > 0.3) continue;
    n++;
    const u = R(),
      fam = u < 0.3 ? PAL.scoria : u < 0.6 ? PAL.cinder : PAL.fresh;
    for (let i = 0; i < 16 + R() * 26; i++)
      stoneAt(x + gauss() * 0.5, z + gauss() * 0.5, 0.04 + Math.pow(R(), 2.5) * 0.1, R() < 0.07 ? PAL.pumice : fam, 0);
  }
  for (let it = 0, n = 0; it < 6000 && n < 30 * D * SK; it++) {
    const a = R() * TAU,
      d = 4 + R() * 10,
      x = P[0] + Math.cos(a) * d,
      z = P[2] + Math.sin(a) * d,
      c = site.clear(x, z);
    if (c < 0 || c > 3.5 || patch2(x, z) < 0.45 || slope(x, z, 0.5) > 0.25) continue;
    n++;
    const fam = R() < 0.5 ? PAL.fresh : PAL.cinder;
    for (let i = 0; i < 8 + R() * 18; i++)
      stoneAt(
        x + gauss() * 0.7,
        z + gauss() * 0.7,
        0.035 + Math.pow(R(), 2.5) * (0.05 + c * 0.03),
        R() < 0.08 ? PAL.pumice : fam,
        0,
      );
  }
  return { chunks: [...chunks.values()].filter((m) => m.ni), probes, stats };
}
