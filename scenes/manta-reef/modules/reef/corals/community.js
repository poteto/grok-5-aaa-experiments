import { Rng, hash, noise, fbm, clamp, sat, mix, sstep, frameOf, TAU } from './util.js';
import { SPECIES, SP } from './species.js';
import { habitat, outlineGuard } from '../lib/habitat.js';
import { buildStands, isThicket } from '../lib/habitat-stands.js';
import { K, G, H, O_R, O_C, O_G, O_L, O_O, OCC, TABLE, STRIDE, COS, SIN } from './site.js';

export const YEARS = 36;
const SPEED = 2.5;

const KNIT = new Set(['branch', 'hispid', 'corymb', 'bush']);

export function viewField(layout) {
  const cams = [];
  for (let i = 0; i < 16; i++) {
    const c = layout.cameraAt((i / 16) * layout.DURATION),
      p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz);
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz);
    rx /= rl;
    rz /= rl;
    const ux = -rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy;
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    cams.push({ x: p[0], y: p[1], z: p[2], fx, fy, fz, rx, rz, ux, uy, uz, ty, tx: (ty * 16) / 9 });
  }
  const loop = [];
  for (let i = 0; i < 24; i++) loop.push(layout.mantaPath.at(i / 24));
  return (x, y, z) => {
    let best = 1e9;
    for (let i = 0; i < cams.length; i++) {
      const c = cams[i],
        dx = x - c.x,
        dy = y - c.y,
        dz = z - c.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const f = dx * c.fx + dy * c.fy + dz * c.fz;
      let e = d;
      const inside =
        f > 0 &&
        Math.abs(dx * c.rx + dz * c.rz) < f * c.tx + 1.2 &&
        Math.abs(dx * c.ux + dy * c.uy + dz * c.uz) < f * c.ty + 1.2;
      if (!inside) e = d * 1.3 + 4;
      if (e < best) best = e;
    }
    let m = 1e9;
    for (let i = 0; i < loop.length; i++) {
      const q = loop[i],
        dx = x - q[0],
        dy = y - q[1],
        dz = z - q[2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < m) m = d;
    }
    return Math.min(best, Math.sqrt(m) * 0.8 + 6);
  };
}

class Grid {
  constructor(s) {
    this.s = s;
    this.m = new Map();
  }
  key(i, j, k) {
    return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  }
  add(c) {
    const s = this.s,
      k = this.key(Math.floor(c.x / s), Math.floor(c.y / s), Math.floor(c.z / s));
    let a = this.m.get(k);
    if (!a) this.m.set(k, (a = []));
    a.push(c);
  }
  near(x, y, z, r, out) {
    out.length = 0;
    const s = this.s;
    const i0 = Math.floor((x - r) / s),
      i1 = Math.floor((x + r) / s),
      j0 = Math.floor((y - r) / s),
      j1 = Math.floor((y + r) / s),
      k0 = Math.floor((z - r) / s),
      k1 = Math.floor((z + r) / s);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) {
          const a = this.m.get(this.key(i, j, k));
          if (a) for (let q = 0; q < a.length; q++) out.push(a[q]);
        }
    return out;
  }
}

const tmp = [0, 0, 0, 0];
function probe(c, x, y, z) {
  const dx = x - c.x,
    dy = y - c.y,
    dz = z - c.z;
  const u = dx * c.ux + dy * c.uy + dz * c.uz,
    v = dx * c.vx + dy * c.vy + dz * c.vz,
    h = dx * c.ax + dy * c.ay + dz * c.az;
  tmp[0] = Math.sqrt(u * u + v * v);
  if (tmp[0] > c.ext + 0.3) {
    tmp[1] = h;
    tmp[2] = 0;
    tmp[3] = 0;
    return tmp;
  }
  let f = (Math.atan2(v, u) / TAU) * K;
  if (f < 0) f += K;
  const i = Math.min(K - 1, f | 0),
    t = f - i;
  tmp[1] = h;
  tmp[2] = c.r[i] + (c.r[(i + 1) % K] - c.r[i]) * t;
  tmp[3] = Math.round(f) % K;
  return tmp;
}

export function growCommunity(ctx, T, opt = {}) {
  const it = growing(ctx, T, opt);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

export async function growCommunityInSlices(ctx, T, opt = {}) {
  const it = growing(ctx, T, opt),
    ch = new MessageChannel();
  let t = performance.now();
  for (;;) {
    const r = it.next();
    if (r.done) {
      ch.port1.close();
      return r.value;
    }
    if (performance.now() - t > 25) {
      await new Promise((ok) => {
        ch.port1.onmessage = ok;
        ch.port2.postMessage(0);
      });
      t = performance.now();
    }
  }
}
function* growing(ctx, T, opt) {
  const { layout, clearance: CL } = ctx;
  const seed = (ctx.engine?.seed ?? 1) >>> 0;
  const rng = new Rng(hash(seed, 5));
  const S = T.samples,
    n = T.sampleCount;
  const rock = T.rockSdf || T.sdf,
    sandH = T.sandHeight;
  const view = viewField(layout);
  const maxDist = opt.maxDist ?? 30;
  const so = (seed % 97) * 3.1;
  const HB = habitat(T.habitat),
    other = ctx.shared?.physicsBodies?.[0],
    guard = outlineGuard(layout, other ? (t) => other(t)?.pos : null);
  const cand = [];
  const anchors = (layout.ANEMONE_ANCHORS || []).map((a) => ({
    x: a.x,
    z: a.z,
    y: T.surfaceAt(a.x, a.z).y,
    r: a.size * 0.5 + 0.04,
  }));
  const anchorGap = (x, y, z) => {
    let b = 9;
    for (const a of anchors) {
      if (y < a.y - 1.2) continue;
      const d = Math.hypot(x - a.x, z - a.z) - a.r;
      if (d < b) b = d;
    }
    return b;
  };
  const order = new Int32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) dist[i] = view(S[i * 12], S[i * 12 + 1], S[i * 12 + 2]);
  const seats = [],
    seatGrid = new Grid(2),
    nb = [];
  for (let q = 0; q < n && seats.length < 140; q++) {
    const i = order[q],
      o = i * 12,
      x = S[o],
      y = S[o + 1],
      z = S[o + 2],
      nx = S[o + 3],
      ny = S[o + 4],
      nz = S[o + 5];
    const d = dist[i];
    if (d > 30 || S[o + 8] > 0.5 || S[o + 9] > 0.5 || ny < -0.2) continue;
    if (y - sandH(x, z) < 0.6) continue;
    if (rng.next() > 0.6 * HB.soft(x, z)) continue;
    const fan = ny < 0.55 && S[o + 7] > 0.5;
    if (!fan && ny < 0.45) continue;
    const size = fan ? rng.range(0.4, 0.65) : rng.range(0.3, 0.6);
    if (CL.growthClearance(x + nx * 0.3, y + ny * 0.3, z + nz * 0.3, size, 0.6) < 0 || anchorGap(x, y, z) < 0.8)
      continue;
    const gap = d < 5 ? 2.4 : d < 16 ? 2.1 : 3.0;
    if (seatGrid.near(x, y, z, gap, nb).some((s) => Math.hypot(s.x - x, s.y - y, s.z - z) < gap)) continue;
    if (rock(x + nx * 0.5, y + ny * 0.5 + 0.2, z + nz * 0.5) < 0.25) continue;
    const s = {
      x,
      y,
      z,
      r: size * 0.4,
      a: { pos: [x, y, z], normal: [nx, ny, nz], size, kind: fan ? 'fan' : 'soft', exposure: S[o + 7], ao: S[o + 6] },
    };
    seats.push(s);
    seatGrid.add(s);
  }
  for (let q = 0; q < n; q++) {
    const i = order[q],
      o = i * 12,
      d = dist[i];
    if (d > maxDist) continue;
    const x = S[o],
      y = S[o + 1],
      z = S[o + 2],
      ny = S[o + 4];
    if (ny < -0.25) continue;
    const sand = S[o + 8],
      cav = S[o + 9],
      ao = S[o + 6];
    if (cav > 0.3) continue;
    const mid = sstep(5, 13, d);
    const lush = sstep(
      -0.5,
      -0.05,
      0.3 * (HB.vig(x, z) - 0.5) + 0.3 * HB.prom(x, z) + 0.7 * fbm(x * 0.36 + so, y * 0.45, z * 0.36, 2),
    );
    const open = sstep(0.55, 0.82, ao) * sstep(0.4, 0.85, S[o + 10]);
    const top = sstep(0.7, 0.9, S[o + 7]) * sstep(0.35, 0.65, ny);
    if (top > 0 && d < 26 && rng.next() < top * 0.04) cand.push({ i, born: rng.range(0, 5), d, m: 1, crown: true });
    const ledge = mix(0.6, 1.3, sstep(0.2, 0.75, ny));
    let p =
      mix(mix(0.8, mix(0.5, 0.95, top), mid), mix(1.5, 1.6, mid), lush) *
      (1 - sstep(0.35, 0.8, sand)) *
      (1 - 2.2 * cav) *
      mix(mix(0.8, 0.6, mid), 1, open) *
      mix(1, ledge, 0.3 + 0.4 * mid);
    p *= mix(1, mix(0.5, 1, sstep(0.3, 1.4, y - sandH(x, z))), 0.3 + 0.5 * mid);
    p = Math.max(0, p) * (opt.density ?? 1.4) * mix(1.6, 0.8, sstep(5, 16, d));
    for (let m = 0; p > 0; m++, p -= 1) {
      if (rng.next() > p) continue;
      const born = YEARS - 2 - (YEARS - 2) * Math.pow(rng.next(), mix(1.6, 1.4, mid));
      if (d > 10 && born > mix(30, 18, sstep(10, 20, d))) continue;
      cand.push({ i, born, d, m });
    }
  }
  yield;
  cand.sort((a, b) => a.born - b.born || a.i - b.i || a.m - b.m);
  const tables = [];
  for (let q = 0; q < order.length; q++) {
    const i = order[q];
    if (
      dist[i] > 6 &&
      dist[i] < 20 &&
      noise(S[i * 12] * 0.09 + 31 + so, 1.7, S[i * 12 + 2] * 0.09 - 17) > 0.0 &&
      S[i * 12 + 7] > 0.45 &&
      S[i * 12 + 9] < 0.3
    )
      tables.push({ i, d: dist[i], m: 0, hero: true });
  }
  const grid = new Grid(1.6),
    cols = [];
  const W = new Float64Array(SPECIES.length),
    kin = new Float64Array(SPECIES.length);
  const fr = new Float64Array(6);
  const grad = (x, y, z, e) => {
    const gx = rock(x + e, y, z) - rock(x - e, y, z),
      gy = rock(x, y + e, z) - rock(x, y - e, z),
      gz = rock(x, y, z + e) - rock(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  let choosing = false;
  function choose(x, y, z, ny, expo, sky, rise, crest, low, early, mid) {
    const high = sstep(0.4, 0.8, expo);
    const wall = 1 - sstep(0.3, 0.7, ny);
    const seat = sstep(0.25, 0.6, ny);
    const lit = sstep(0.55, 0.95, sky),
      shade = 1 - lit;
    const crown = Math.max(crest, 0.85 * sstep(0.68, 0.9, expo) * sstep(2.5, 5, rise)) * sstep(0.25, 0.6, ny);
    const zone = (k) => {
      const v = noise(x * 0.32 + k * 7.3 + so, y * 0.42 + k, z * 0.32 - k * 3.1);
      return mix(0.7, 0.5, mid) + 1.0 * sstep(-0.1, 0.45, v);
    };
    const shoulder = (1.3 - 0.6 * crown) * mix(1.5, 1.3, mid) * mix(1, 0.8 + 0.2 * sstep(0.4, 1.6, rise), mid);
    W[SP.porites] = 1.2 * shoulder * seat;
    const flat = sstep(0.45, 0.75, ny);
    W[SP.favites] = 0.5 * shoulder * seat * 0.8;
    W[SP.dipsastraea] = 0.45 * shoulder * seat * 0.8;
    W[SP.platygyra] = 0.15 * shoulder * flat;
    W[SP.lobophyllia] = 0.15 * shoulder * flat;
    W[SP.crust] = (0.2 + 1.0 * wall + 0.35 * shade) * (1 - 0.45 * mid) * sstep(-0.15, 0.1, ny);
    const up = mix(0.5, 1, sstep(0.4, 2.0, rise)),
      shelfTop = mix(1, sstep(0.25, 0.55, ny), 0.25 + 0.6 * mid);
    W[SP.staghorn] = (0.05 + 0.6 * high + 3.2 * crown) * sstep(0.3, 0.6, ny) * shelfTop * (0.1 + 0.9 * lit) * up;
    W[SP.hispid] =
      (0.15 + 0.7 * high + 0.8 * crown) *
      sstep(0.1, 0.5, ny) *
      shelfTop *
      (0.3 + 0.7 * lit) *
      mix(0.7, 1, up) *
      (1 - 0.3 * mid);
    W[SP.corymbose] = (0.6 + 1.2 * high + 0.6 * crest) * sstep(0.1, 0.45, ny) * (1 - 0.6 * shade);
    W[SP.pocillopora] = (0.35 + 0.5 * high + 0.3 * wall) * sstep(0.15, 0.5, ny) * (1.0 - 0.5 * mid);
    W[SP.columnar] = 0.12 * sstep(0.5, 0.8, ny) * (1.2 - high * 0.4);
    W[SP.table] = 0;
    W[SP.shelf] = 1.8 * (1 - sstep(0.3, 0.6, ny)) * (0.8 + 0.5 * shade) * (1.6 - 1.1 * mid);
    W[SP.turbinaria] = mix(0.8, 0.4, mid) * sstep(0.4, 0.7, ny) * (1.2 - 0.8 * crown);
    W[SP.staghorn] *= 0.7 + 1.6 * early;
    W[SP.porites] *= 0.7 + 1.2 * early;
    {
      const gw = HB.weight(x, z, 0.9);
      W[SP.staghorn] *= gw[0];
      W[SP.corymbose] *= gw[1];
      W[SP.hispid] *= gw[1];
      W[SP.columnar] *= gw[1];
      for (let k = 0; k < 5; k++) W[k] *= gw[2];
      W[SP.shelf] *= gw[3];
      W[SP.turbinaria] *= gw[3];
    }
    W[SP.crust] *= 1.3 - 0.6 * early;
    W[SP.crust] *= 1.2 - 0.4 * mid;
    W[SP.pocillopora] *= 1.3 - 0.7 * early;
    kin.fill(1);
    for (const q of nb)
      if (q.sp !== undefined && q.layer === 0 && Math.abs(q.x - x) + Math.abs(q.y - y) + Math.abs(q.z - z) < 1.5) {
        const f = q.F.form;
        kin[q.sp] =
          f === 'branch' || f === 'hispid'
            ? mix(1.5, 2.6, mid)
            : f === 'whorl'
              ? 0.7
              : f === 'massive'
                ? 1.8
                : f === 'corymb'
                  ? mix(1.0, 2.0, mid)
                  : 1.6;
      }
    if (choosing) return W;
    W[SP.staghorn] *= 0.6;
    W[SP.pocillopora] *= 1.6;
    W[SP.columnar] *= 3;
    let sum = 0;
    for (let k = 0; k < W.length; k++) {
      W[k] *= zone(k) * kin[k];
      if (low && SPECIES[k].form !== 'crust' && SPECIES[k].form !== 'massive' && SPECIES[k].form !== 'corymb') W[k] = 0;
      sum += W[k];
    }
    let r = rng.next() * sum;
    for (let k = 0; k < W.length; k++) {
      r -= W[k];
      if (r <= 0 && W[k] > 0) return k;
    }
    return SP.crust;
  }
  const heroes = [],
    shelves = new Grid(2.5),
    tmpN = [];
  const ST = buildStands({
    sandH,
    S,
    order,
    dist,
    HB,
    seed,
    bare: opt.bare ?? 0.18,
    scale: opt.stand ?? 2.0,
    pickWeights: (i) => {
      const o = i * 12;
      choosing = true;
      nb.length = 0;
      const w = choose(
        S[o],
        S[o + 1],
        S[o + 2],
        S[o + 4],
        S[o + 7],
        S[o + 10],
        S[o + 1] - sandH(S[o], S[o + 2]),
        0.3,
        false,
        0.6,
        sstep(5, 13, dist[i]),
      );
      choosing = false;
      return w;
    },
  });
  const founders = ST.list.filter((s) => !s.open);
  function hits(c, o, x, y, z, gap) {
    const lc = c.layer,
      lo = o.layer;
    if (lc === 0 && lo === 0) {
      const dx = x - o.x,
        dy = y - o.y,
        dz = z - o.z;
      const h = dx * o.ax + dy * o.ay + dz * o.az,
        hv = 0.3 + 0.4 * (c.hgt + o.hgt);
      if (h >= hv || h <= -hv * 0.6) return false;
      const d2 = dx * dx + dy * dy + dz * dz - h * h,
        lim = o.ext + gap;
      if (d2 >= lim * lim) return false;
      const u = dx * o.ux + dy * o.uy + dz * o.uz,
        v = dx * o.vx + dy * o.vy + dz * o.vz;
      let f = (Math.atan2(v, u) / TAU) * K;
      if (f < 0) f += K;
      const i = Math.min(K - 1, f | 0),
        r = o.r[i] + (o.r[(i + 1) & 15] - o.r[i]) * (f - i) + gap;
      return d2 < r * r;
    }
    const P = probe(o, x, y, z),
      d = P[0],
      h = P[1],
      r = P[2];
    if (lc === 2 || lo === 2) {
      if (lc && lo) return Math.abs(h) < 0.35 && d < r + gap;
      if (lc === 2) return h > -0.15 && h < o.hgt + 0.05 && d < r + gap;
      return Math.abs(h) < 0.2 + c.hgt * 0.5 && d < r + gap;
    }
    if (lc === 1) return h > -0.12 && h < o.hgt + 0.05 && d < r + gap;
    if (d < o.foot * 0.9 + gap && h > -o.lift - 0.4 && h < 0.1) return true;
    return d < r && h > -c.hgt * 0.7 - o.deep && h < 0.2;
  }
  function settle(cd, t) {
    const o = cd.i * 12;
    let x = S[o],
      y = S[o + 1],
      z = S[o + 2];
    if (cd.m) {
      const j = 0.25;
      let ox = rng.sym(j),
        oy = rng.sym(j),
        oz = rng.sym(j);
      const d = ox * S[o + 3] + oy * S[o + 4] + oz * S[o + 5];
      x += ox - S[o + 3] * d;
      y += oy - S[o + 4] * d;
      z += oz - S[o + 5] * d;
    }
    const expo = S[o + 7],
      sky = S[o + 10],
      ao = S[o + 6];
    if (anchorGap(x, y, z) < 0.08) return;
    for (const s of seatGrid.near(x, y, z, 1, nb)) if (Math.hypot(s.x - x, s.y - y, s.z - z) < s.r + 0.08) return;
    if (cd.hero) {
      const grove = sstep(0.2, 0.5, noise(x * 0.09 + 31 + so, 1.7, z * 0.09 - 17));
      const sep = mix(4.0, 2.3, grove) * mix(1, 1.3, sstep(8, 14, cd.d)) * 1.15;
      if (
        cd.mate
          ? heroes.some(
              (q) =>
                Math.hypot(q.x - x, q.z - z) < 0.95 ||
                (q !== cd.mate && q.mate !== cd.mate && Math.hypot(q.x - x, (q.y - y) * 1.5, q.z - z) < 2),
            )
          : heroes.some(
              (q) => Math.hypot(q.x - x, (q.y - y) * 1.5, q.z - z) < Math.min(Math.max(sep, q.sep), sep * 1.3),
            )
      )
        return;
      if (
        cd.mate
          ? Math.hypot(x - cd.mate.x, z - cd.mate.z) > 2.2 ||
            Math.abs(y - (cd.mate.y - cd.mate.lift)) > 0.9 ||
            S[o + 10] < 0.75
          : y - sandH(x, z) < 2.0 || S[o + 10] < 0.85
      )
        return;
      {
        let fall = 0;
        for (let q = 0; q < 8; q++) if (rock(x + COS[q * 2] * 1.5, y - 1.0, z + SIN[q * 2] * 1.5) > 0) fall++;
        if (fall > 3) return;
      }
    }
    grid.near(x, y, z, 1.5, nb);
    for (const q of nb) {
      if (q.layer === 1) {
        if (Math.hypot(q.x - x, q.z - z) < q.foot + 0.12 && Math.abs(q.y - q.lift - y) < 0.6) return;
        continue;
      }
      const P = probe(q, x, y, z);
      if (P[1] < 0.4 && P[1] > -0.25 && P[0] < P[2] + (cd.fill ? 0.14 : 0.14 + 0.3 * sstep(4, 20, cd.d))) return;
    }
    let nx = S[o + 3],
      ny = S[o + 4],
      nz = S[o + 5];
    const g = grad(x, y, z, 0.15);
    if (g[0] * nx + g[1] * ny + g[2] * nz > 0) {
      nx = mix(nx, g[0], 0.5);
      ny = mix(ny, g[1], 0.5);
      nz = mix(nz, g[2], 0.5);
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
    }
    const wide = grad(x, y, z, 0.4),
      wy = mix(ny, wide[1], 0.6),
      mid = sstep(5, 13, cd.d);
    const room = rock(x + wide[0] * 0.5, y + wide[1] * 0.5, z + wide[2] * 0.5) / 0.5;
    const roof = rock(x + wide[0] * 0.4, y + wide[1] * 0.4 + 0.9, z + wide[2] * 0.4);
    if (
      !cd.crown &&
      rng.next() > mix(0.25, 1, sstep(0.25, 0.65, room) * sstep(0.05, 0.5, roof)) + 0.65 * (cd.fill ? 1 : 1 - mid * 0.5)
    )
      return;
    const rise = y - sandH(x, z);
    if (rise < 0.12) return;
    let drop = 0,
      ox = 0,
      oz = 0;
    for (let k = 0; k < 8; k++) {
      const cx = COS[k * 2],
        cz = SIN[k * 2];
      const dd = rock(x + cx * 0.9, y - 0.25, z + cz * 0.9);
      if (dd > 0.15) {
        drop++;
        ox += cx;
        oz += cz;
      }
    }
    const crest = sstep(1.5, 4, drop) * sstep(0.45, 0.75, expo);
    const clear0 = CL.growthClearance(x, y + 0.2, z, 0.3, 0.5);
    const low = clear0 < 0;
    if (low && CL.growthClearance(x, y, z, 0.1, 0.15) < 0) return;
    if (cd.hero && (low || wy < 0.5 || ny < 0.45)) return;
    const pick = cd.hero ? SP.table : choose(x, y, z, wy, expo, sky, rise, crest, low, 1 - sstep(0, 15, t), mid);
    let sp = pick,
      clone = 0;
    const sd0 = cd.stand || (cd.hero ? null : ST.at(x, y, z)),
      edge = sd0 ? ST.edge : 9;
    if (!cd.hero) {
      if (sd0 && !sd0.open) {
        if (!cd.founder && !cd.fill && sd0.fill < 1 && rng.next() > sd0.fill) return;
        const q = ST.species(sd0, wy, low);
        if (q < 0) return;
        sp = q;
        clone = ST.sub || sd0.id;
        if (
          !cd.founder &&
          sd0.guest !== q &&
          noise(x * 0.55 + (sd0.id % 97), y * 0.55, z * 0.55) > sd0.guestP + 0.25 - 0.2 * sstep(0.4, 1.1, edge) &&
          rng.chance(0.8) &&
          ST.fits(sd0.guest, wy, low)
        ) {
          sp = sd0.guest;
          clone = sd0.guestId;
        } else if (
          !cd.founder &&
          !cd.fill &&
          isThicket(SPECIES[q].form) &&
          rng.next() > 1.0 * mix(0.75, 1.1, sstep(-0.5, 0.1, noise(x * 1.1, y * 1.1 + 7, z * 1.1)))
        )
          return;
      } else {
        if (cd.founder || rng.next() > (sd0 ? sd0.fill : 0.35) * (cd.fill ? 0.5 : 1)) return;
        if (rng.chance(0.4) || low) sp = SP.crust;
      }
    }
    const shelfGap = mix(0.7, 1.2, mid) * (clone ? 0.7 : 1);
    if (
      sp === SP.shelf &&
      (ny > 0.6 ||
        cd.d > 22 ||
        (t > 28 && !clone) ||
        shelves.near(x, y, z, shelfGap, tmpN).some((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < shelfGap))
    ) {
      if (clone && sd0 && wy > 0.35 && rng.chance(0.6)) sp = SP.turbinaria;
      else if (clone && sd0 && wy > 0.4 && rng.chance(0.6)) {
        sp = sd0.wall;
        clone = sd0.wallId;
      } else if (wy > 0.15) sp = SP.corymbose;
      else if (wy > 0.05 && (cd.fill || rng.chance(0.8))) sp = SP.crust;
      else return;
    }
    if (sp === SP.hispid && cd.d < 7) sp = SP.corymbose;
    const F = SPECIES[sp];
    for (let it = 0; it < 3; it++) {
      const dd = rock(x, y, z);
      if (Math.abs(dd) > 0.3) return;
      x -= g[0] * dd;
      y -= g[1] * dd;
      z -= g[2] * dd;
    }
    if (clone && isThicket(F.form) && nx * wide[0] + ny * wide[1] + nz * wide[2] > 0.3) {
      nx = mix(nx, wide[0], 0.6);
      ny = mix(ny, wide[1], 0.6);
      nz = mix(nz, wide[2], 0.6);
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
    }
    const tilt = F.layer
      ? F.tilt
      : Math.min(1, F.tilt + (F.form === 'crust' || F.form === 'massive' ? 0 : 0.3) * (1 - sstep(0.1, 0.8, ny)));
    let ax = nx * tilt,
      ay = ny * tilt + (1 - tilt),
      az = nz * tilt;
    const al = Math.hypot(ax, ay, az);
    ax /= al;
    ay /= al;
    az /= al;
    frameOf(ax, ay, az, fr);
    const far = sstep(14, 30, cd.d);
    const vigor = clamp(Math.exp(rng.gauss() * 0.32), 0.55, 1.8) * (1 + 0.3 * mid + 0.2 * far);
    const c = {
      x,
      y,
      z,
      ax,
      ay,
      az,
      ux: fr[0],
      uy: fr[1],
      uz: fr[2],
      vx: fr[3],
      vy: fr[4],
      vz: fr[5],
      nx,
      ny,
      nz,
      sp,
      F,
      layer: F.layer,
      born: t,
      dist: cd.d,
      vigor,
      expo,
      ao,
      sky,
      low,
      crest,
      r: new Float32Array(K).fill(0.03),
      con: new Float32Array(K),
      stop: new Uint8Array(K),
      lit: new Float32Array(K),
      lim: new Float32Array(K),
      rmax:
        F.rmax *
        clamp(Math.exp(rng.gauss() * 0.42 - 0.12 + 0.2 * mid), 0.4, 1.5) *
        (1 + 0.25 * far) *
        (clone ? sd0.size : 1),
      clone: clone || (cd.mate ? cd.mate.clone : cd.hero ? 100000 + cols.length : 0),
      mate: cd.mate,
      seed: hash(seed, cd.i, 3 + cd.m) & 0xffffff,
      knit: KNIT.has(F.form) || (clone > 0 && F.form === 'column'),
      lift: 0,
      foot: 0,
      deep: 0,
      sep: 0,
      ext: 0.03,
      reach: 0,
      hgt: 0.05,
      hmax: 9,
      id: cols.length,
      near: [],
      done: false,
    };
    if (t < 12 && (F.form === 'branch' || F.id === 'porites' || F.form === 'hispid') && (cd.crown || rng.chance(0.3))) {
      c.rmax = Math.min(1.0, Math.max(c.rmax, F.rmax) * 1.25);
      c.vigor *= 1.25;
    }
    if (F.form === 'corymb' || F.form === 'whorl' || F.form === 'column') c.rmax = Math.min(c.rmax, 0.38 + 0.25 * mid);
    if (F.form === 'hispid') c.rmax = Math.min(c.rmax, 0.4 + 0.2 * mid);
    if (F.form === 'bush' || F.form === 'column')
      c.rmax = Math.min(c.rmax * 1.25, (F.form === 'column' ? 0.42 : 0.34) + 0.1 * mid);
    if (F.form === 'massive' && !cd.founder) {
      const k = mix(1.05, 1.2, mid);
      c.rmax = Math.min(c.rmax * k, F.id === 'porites' ? 0.6 + 0.3 * mid : F.rmax * 1.15);
      c.vigor *= k;
    }
    if (F.form === 'branch') c.rmax = Math.min(c.rmax, 0.62 + 0.3 * mid);
    if (F.form === 'shelf') c.rmax = Math.min(c.rmax * 1.45, 0.75);
    if (cd.founder && F.layer === 0) {
      const giant = sd0.giant || isThicket(F.form);
      c.rmax =
        (sd0.giant
          ? F.id === 'porites'
            ? 0.55 + 0.5 * rng.next()
            : rng.range(0.45, 0.7)
          : isThicket(F.form)
            ? (F.form === 'bush' ? 0.5 : rng.range(0.6, 0.85)) * sd0.size * (0.75 + 0.4 * sat(sd0.r / 3))
            : Math.max(c.rmax, 0.45)) +
        0.1 * mid;
      c.rmax = Math.min(c.rmax, 1.05);
      if (sd0.giant) c.rmax *= mix(0.75, 1, sstep(4, 9, cd.d));
      c.vigor = giant ? 2.4 : 2.0;
      c.founder = true;
    }
    if (clone && !cd.founder) {
      c.vigor = Math.max(c.vigor, 1.2) * 1.3;
      const rim = mix(1.15, 0.65, sstep(0.3, 1.1, edge));
      c.rmax = clamp(
        Math.max(c.rmax, 0.3 * sd0.size + 0.14 * mid) * rim * 1.35 * (0.8 + 0.6 * rng.next() ** 1.5),
        0.18,
        0.8 + 0.25 * mid,
      );
      if (F.form === 'massive') {
        c.rmax =
          (F.id === 'porites' ? 0.3 + 0.5 * rng.next() ** 1.8 : 0.22 + F.rmax * (0.3 + 1.0 * rng.next() ** 1.8)) *
          (0.85 + 0.3 * mid);
      } else if (F.form === 'whorl') c.rmax = 0.25 + 0.4 * rng.next() ** 1.5;
      else if (F.layer === 2) c.rmax = 0.35 + 0.4 * rng.next();
    } else if (!clone && !F.layer) c.rmax = Math.min(c.rmax, rng.range(0.1, 0.3) + 0.1 * mid);
    if (cd.fill) {
      c.rmax = Math.min(c.rmax, 0.4 + 0.2 * mid);
      c.vigor = 1.6;
    }
    if (F.layer === 1) {
      c.vigor = rng.range(1.0, 1.3);
      c.rmax = (cd.mate ? rng.range(0.38, 0.7) : 0.5 + 0.55 * rng.next() ** 1.6) * mix(0.75, 1, sstep(5.5, 9, cd.d));
      c.lift = cd.mate
        ? clamp(cd.mate.y + (cd.m % 2 ? 0.17 : -0.15) - y, 0.14, 0.42)
        : clamp(c.rmax * rng.range(0.26, 0.36), 0.18, 0.34);
      c.foot = 0.22;
      c.deep = 0.1;
      c.sep = 3.0;
      if (rock(x, y + c.lift + 0.35, z) < 0.3) return;
      c.y = y + c.lift;
    }
    if (low) c.hmax = 0.17;
    else {
      const up = CL.growthClearance(x, y + 0.6, z, 0.4, 0.8);
      if (up < 0.4) c.hmax = Math.max(0.15, 0.6 + up);
    }
    if (!F.layer && isThicket(F.form) && rise < 1.6) c.hmax = Math.min(c.hmax, 0.22 + 0.3 * rise);
    if (clone && !cd.founder && (F.form === 'branch' || F.form === 'hispid'))
      c.hmax = Math.min(
        c.hmax,
        Math.max(0.2, Math.min(c.rmax, 0.6) * F.h * (0.9 + 0.7 * noise(x * 0.8 + 3, y, z * 0.8))),
      );
    {
      const g = guard(x, y, z, c.rmax);
      if (g < c.rmax * F.h * 1.2 + 0.1) {
        if (F.layer === 1 && g < 0.3) return;
        c.hmax = Math.min(c.hmax, Math.max(0.18, g));
      }
    }
    const ol = Math.hypot(ox, oz);
    let lx = 0,
      ly = 1,
      lz = 0;
    const ph = rng.range(0, 50),
      irr = F.form === 'massive' ? 0.28 : F.form === 'crust' ? 0.45 : 0.3;
    for (let k = 0; k < K; k++) {
      const dx = c.ux * COS[k] + c.vx * SIN[k],
        dy = c.uy * COS[k] + c.vy * SIN[k],
        dz = c.uz * COS[k] + c.vz * SIN[k];
      const reach = 0.6;
      const open = sat(
        0.5 +
          rock(c.x + dx * reach + ax * 0.25, c.y + dy * reach + ay * 0.25 + 0.2, c.z + dz * reach + az * 0.25) * 1.6,
      );
      let L = 0.55 + 0.6 * open;
      if (F.layer === 2) {
        L = 0.25 + 1.1 * open;
        if (ol > 0.5) L *= 1 + 0.5 * ((dx * ox + dz * oz) / ol);
        L *= 1 + 0.5 * (dx * nx + dz * nz);
      } else if (F.layer === 1) {
        L = 0.6 + 0.7 * open;
        if (ol > 0.5) L *= 1 + 0.3 * ((dx * ox + dz * oz) / ol);
        L *= 1 + 0.3 * (dx * nx + dz * nz);
      } else L *= 1 + 0.25 * dy;
      L *= 1 + irr * noise(COS[k] * 1.3 + ph, SIN[k] * 1.3, ph * 0.7);
      c.lit[k] = Math.max(0.1, L);
      lx += dx * open * 0.25;
      lz += dz * open * 0.25;
      ly += dy * open * 0.25;
    }
    const ll = Math.hypot(lx, ly, lz);
    lx /= ll;
    ly /= ll;
    lz /= ll;
    c.lx = lx * c.ux + ly * c.uy + lz * c.uz;
    c.ly = lx * ax + ly * ay + lz * az;
    c.lz = lx * c.vx + ly * c.vy + lz * c.vz;
    const rate =
      ((F.rmax * (F.pace ?? 1)) / 26) * c.vigor * (0.6 + 0.5 * sky) * (opt.speed ?? SPEED) * (cd.fill ? 2.5 : 1);
    const reachMax = Math.min(c.rmax * 1.4, 1.5, cd.fill ? 9 : 0.05 + rate * (YEARS - t + 6) * 1.3);
    c.reach = reachMax;
    c.rate = rate;
    const nearAnchor =
      anchorGap(x, y, z) < reachMax + 0.1 || anchors.some((a) => Math.hypot(x - a.x, z - a.z) < a.r + reachMax);
    const sh0 = sandH(x, z),
      nearSand = y - sh0 < reachMax + 0.5;
    const nearKeep = !low && F.layer > 0 && CL.growthClearance(c.x, c.y, c.z, reachMax + 0.1, 0.4) < 0;
    const tol =
      (F.form === 'crust' ? 0.8 : F.form === 'massive' ? 0.6 : F.form === 'branch' ? 1.2 : 1.1) +
      (F.form === 'massive' ? 0.3 : c.founder ? 0.6 : c.clone ? 0.4 : 0.2);
    const kstep = cd.d > 10 && !nearAnchor && !F.layer ? 2 : 1;
    for (let k = 0; k < K; k += kstep) {
      const dx = c.ux * COS[k] + c.vx * SIN[k],
        dy = c.uy * COS[k] + c.vy * SIN[k],
        dz = c.uz * COS[k] + c.vz * SIN[k];
      let lim = reachMax,
        gh = 0;
      const st = far > 0.3 ? 0.18 : cd.d > 9 ? 0.14 : 0.11;
      for (let s = st; s <= reachMax; s += st) {
        const px = c.x + dx * s,
          py = c.y + dy * s,
          pz = c.z + dz * s;
        if (nearAnchor && anchorGap(px, py, pz) < 0) {
          lim = s - st;
          break;
        }
        if (F.layer === 0) {
          let dd = rock(px + ax * gh, py + ay * gh, pz + az * gh);
          gh -= dd;
          if (Math.abs(dd) > 0.03) {
            dd = rock(px + ax * gh, py + ay * gh, pz + az * gh);
            gh -= dd;
          }
          const qy = py + ay * gh;
          if (
            Math.abs(dd) > Math.max(0.2, st + 0.08) ||
            Math.abs(gh) > 0.1 + s * tol ||
            (nearSand && qy < sandH(px + ax * gh, pz + az * gh) + 0.04)
          ) {
            lim = s - st * 0.5;
            break;
          }
        } else {
          const dd = rock(px, py + 0.03, pz);
          if (dd < (F.layer === 1 ? 0.06 : 0.0)) {
            lim = s - st * 0.6;
            break;
          }
          if (F.layer === 1 && s > 0.4 && dd > 0.55 + s * 0.5) {
            lim = s;
            break;
          }
          if (nearKeep && s > 0.3 && Math.round(s / st) % 2 === 0 && CL.growthClearance(px, py, pz, 0.05, 0.4) < 0) {
            lim = s - 0.2;
            break;
          }
        }
      }
      c.lim[k] = Math.max(0.02, lim);
    }
    if (kstep === 2) for (let k = 1; k < K; k += 2) c.lim[k] = Math.min(c.lim[k - 1], c.lim[(k + 1) % K]);
    const coh =
      F.layer === 0 ? (F.form === 'massive' ? 0.28 : F.form === 'crust' ? 0.5 : 0.45) : F.layer === 2 ? 0.5 : 0.3;
    const cohere = (A) => {
      for (let it = 0; it < 2 * K; it++) {
        const k = it % K,
          j = (k + 1) % K,
          k2 = (K - k) % K,
          j2 = (k2 + K - 1) % K;
        A[j] = Math.min(A[j], A[k] * (1 + coh) + 0.03);
        A[j2] = Math.min(A[j2], A[k2] * (1 + coh) + 0.03);
      }
    };
    cohere(c.lim);
    c.coh = coh;
    let mean = 0;
    for (let k = 0; k < K; k++) mean += c.lim[k] / K;
    if (
      mean <
      Math.min(
        reachMax * 0.6,
        F.form === 'massive' ? 0.12 + 0.05 * mid : F.form === 'branch' ? 0.1 + 0.06 * mid : 0.08 + 0.03 * mid,
      )
    )
      return;
    if (F.layer === 1) {
      let mn = 9;
      for (let k = 0; k < K; k++) mn = Math.min(mn, c.lim[k]);
      if (mean < c.rmax * 0.7 || mn < c.rmax * 0.32) return;
      let air = 0;
      for (let k = 0; k < K; k += 2) {
        const sx = x + COS[k] * 0.25,
          sz = z + SIN[k] * 0.25;
        if (rock(sx, y - 0.3, sz) > 0.12) air += 3;
        else if (rock(sx, y - 0.2, sz) > 0.06) air++;
      }
      if (air > 2) return;
    }
    for (const s of seatGrid.near(x, y, z, reachMax + 0.6, nb))
      if (Math.hypot(s.x - x, s.y - y, s.z - z) < reachMax + s.r) c.near.push(s);
    grid.near(c.x, c.y, c.z, reachMax + 1.5, nb);
    for (const q of nb) {
      const dx = q.x - c.x,
        dy = q.y - c.y,
        dz = q.z - c.z,
        lim = reachMax + q.reach + (q.layer || c.layer ? 0.6 : 0.1);
      if (dx * dx + dy * dy + dz * dz < lim * lim) {
        c.near.push(q);
        q.near.push(c);
      }
    }
    if (F.layer === 1) {
      if (c.near.some((q) => !cd.mate && Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < (c.rmax + q.r) * 0.7)) return;
      c.near.length = 0;
      heroes.push(c);
      {
        const an = rng.range(0, 6.283),
          fa = Math.cos(an),
          fb = Math.sin(an);
        for (let k = 0; k < K; k++)
          c.r[k] = Math.min(
            c.lim[k],
            c.rmax * clamp(c.lit[k] * (1.0 + 0.28 * (COS[k] * fa + SIN[k] * fb) + rng.sym(0.12)), 0.65, 1.4),
          );
      }
      cohere(c.r);
      for (let k = 0; k < K; k++) {
        c.ext = Math.max(c.ext, c.r[k]);
        c.stop[k] = 1;
      }
      c.foot = 0.3 * c.rmax;
      c.done = true;
    }
    if (F.layer === 2) shelves.add(c);
    cols.push(c);
    grid.add(c);
  }
  const DT = 3;
  let ci = 0;
  const gap = 0.0,
    act = [];
  let fresh = null;
  for (const c of tables) {
    const h0 = heroes.length;
    settle(c, 0);
    if (heroes.length === h0) continue;
    const m = heroes[h0],
      want = rng.int(1, 2) + (noise(m.x * 0.09 + 31 + so, 1.7, m.z * 0.09 - 17) > 0.35 ? 2 : 0);
    let got = 0,
      tries = 0;
    for (const q of tables) {
      if (got >= want || tries > 80) break;
      const o = q.i * 12;
      if (Math.abs(S[o] - m.x) > 2.2 || Math.abs(S[o + 2] - m.z) > 2.2) continue;
      tries++;
      const h1 = heroes.length;
      settle({ i: q.i, d: q.d, m: 1 + got, hero: true, mate: m }, 0);
      if (heroes.length > h1) got++;
    }
  }
  for (const s of founders) {
    ST.edge = 0;
    ST.px = s.x;
    ST.py = s.y;
    ST.pz = s.z;
    settle({ i: s.i, d: dist[s.i], m: 0, crown: true, founder: true, stand: s }, 0);
  }
  yield;
  for (let t = -12; t < 0; t += DT) {
    epoch(t);
    yield;
  }
  for (let q = 0; q < cand.length; q++) {
    if (cand[q].m === 0 && rng.chance(0.25)) settle({ ...cand[q], m: 7 }, 0);
    if (!(q & 255)) yield;
  }
  for (let t = -6; t < 0; t += DT) {
    epoch(t);
    yield;
  }
  for (let t = 0; t < YEARS; t += DT) {
    while (ci < cand.length && cand[ci].born < t + DT) settle(cand[ci++], t);
    epoch(t);
    yield;
  }
  for (let q = 0; q < n; q++) {
    const i = order[q],
      o = i * 12,
      d = dist[i];
    if (
      d > (opt.fillTo ?? 16) ||
      S[o + 4] < -0.2 ||
      S[o + 9] > 0.25 ||
      S[o + 8] > 0.6 ||
      S[o + 1] - sandH(S[o], S[o + 2]) < 0.35
    )
      continue;
    const s = ST.at(S[o], S[o + 1], S[o + 2]);
    if (
      !s ||
      s.open ||
      rng.next() >
        s.fill *
          (opt.fill ?? 1.0) *
          mix(0.4, 1.2, sstep(-0.6, 0.0, noise(S[o] * 1.1, S[o + 1] * 1.1 + 7, S[o + 2] * 1.1))) *
          (1 - 0.3 * sstep(0.6, 1.0, HB.dep(S[o], S[o + 2])))
    )
      continue;
    const c0 = cols.length;
    settle({ i, born: 30, d, m: 5, fill: true }, 30);
    if (cols.length > c0) {
      fresh = cols[c0];
      for (let e = 0; e < 3; e++) epoch(30);
      fresh = null;
      yield;
    }
  }
  function epoch(t) {
    for (let cc = fresh ? cols.length - 1 : 0; cc < cols.length; cc++) {
      const c = cols[cc],
        F = c.F;
      let mean = 0;
      for (let k = 0; k < K; k++) mean += c.r[k] / K;
      c.hgt = Math.min(c.hmax, F.layer === 0 ? mean * F.h * 1.1 + 0.03 : 0.1);
      const slow = 1 - sstep(c.rmax * 0.7, c.rmax * 1.15, mean);
      if (slow <= 0.01 || c.done) continue;
      let open = false;
      for (let k = 0; k < K; k++)
        if (!c.stop[k]) {
          open = true;
          break;
        }
      if (!open) {
        c.done = true;
        continue;
      }
      const base = c.rate * DT * slow;
      act.length = 0;
      const lim0 = c.ext + base * 2.5 + 0.1;
      for (let m = 0; m < c.near.length; m++) {
        const o = c.near[m],
          dx = o.x - c.x,
          dy = o.y - c.y,
          dz = o.z - c.z;
        const lim = lim0 + (o.a ? o.r : Math.max(o.ext, o.foot) + (o.layer || c.layer ? 0.8 : 0.3 + o.hgt));
        if (dx * dx + dy * dy + dz * dz < lim * lim) act.push(o);
      }
      for (let k = 0; k < K; k++) {
        if (c.stop[k]) continue;
        let r1 = c.r[k] + base * c.lit[k];
        const capN = Math.min(c.r[(k + 1) % K], c.r[(k + K - 1) % K]) * (1 + c.coh) + 0.04;
        if (r1 > capN) r1 = Math.max(c.r[k], capN);
        if (r1 > c.lim[k]) {
          r1 = Math.max(c.r[k], c.lim[k]);
          c.stop[k] = 1;
        }
        const dx = c.ux * COS[k] + c.vx * SIN[k],
          dy = c.uy * COS[k] + c.vy * SIN[k],
          dz = c.uz * COS[k] + c.vz * SIN[k];
        let blocked = null;
        const steps = act.length ? Math.ceil((r1 - c.r[k]) / (c.dist > 10 ? 0.1 : 0.07)) || 1 : 1,
          r0 = c.r[k];
        let rr = r0;
        for (let s = 1; s <= steps && !blocked; s++) {
          const q = r0 + ((r1 - r0) * s) / steps;
          const px = c.x + dx * q,
            py = c.y + dy * q,
            pz = c.z + dz * q;
          for (let m = 0; m < act.length; m++) {
            const o = act[m];
            if (o.a) {
              if (Math.hypot(o.x - px, o.y - py, o.z - pz) < o.r) {
                blocked = o;
                break;
              }
              continue;
            }
            if (
              hits(
                c,
                o,
                px,
                py,
                pz,
                c.clone && c.clone === o.clone && c.sp === o.sp
                  ? -(isThicket(c.F.form) ? 0.14 : c.F.form === 'massive' ? 0.08 : 0.1) * Math.min(1, c.ext * 4)
                  : c.clone && o.clone && c.layer === 0 && o.layer === 0
                    ? 0.03
                    : c.knit && o.knit
                      ? -0.03
                      : gap,
              )
            ) {
              blocked = o;
              break;
            }
          }
          if (!blocked) rr = q;
        }
        c.r[k] = rr;
        if (rr > c.ext) c.ext = rr;
        if (blocked) {
          c.stop[k] = 2;
          if (!blocked.a && c.layer === 0 && blocked.layer === 0) {
            const adv = F.aggr - blocked.F.aggr + (c.vigor - blocked.vigor) * 0.3;
            const lean = clamp(adv, -1, 1) * 0.06;
            c.con[k] = Math.abs(lean) < 0.005 ? 0.005 : lean;
            probe(blocked, c.x + dx * rr, c.y + dy * rr, c.z + dz * rr);
            const kk = tmp[3];
            if (!blocked.con[kk]) {
              blocked.con[kk] = -c.con[k];
              blocked.stop[kk] = 2;
            }
          } else if (!blocked.a) c.con[k] = 0.005;
        }
      }
    }
  }
  yield;
  let keep = cols.filter((c) => {
    let s = 0,
      mn = 9;
    for (let k = 0; k < K; k++) {
      s += (c.r[k] * c.r[k]) / K;
      mn = Math.min(mn, c.r[k]);
    }
    c.rm = Math.sqrt(s);
    if (c.layer === 0 && mn < c.rm * (c.F.form === 'massive' ? 0.42 : 0.22)) {
      if (mn < c.rm * 0.06 || c.rm < 0.1) return false;
      for (let k = 0; k < K; k++) c.r[k] = Math.min(c.r[k], c.rm * 1.7);
      let s2 = 0;
      for (let k = 0; k < K; k++) s2 += (c.r[k] * c.r[k]) / K;
      c.rm = Math.sqrt(s2);
    }
    if (c.F.form === 'massive' && c.rm < 0.1 + 0.08 * sstep(5, 12, c.dist)) {
      if (c.rm < 0.08) return false;
      c.sp = SP.crust;
      c.F = SPECIES[SP.crust];
    }
    return (
      c.rm >
      (c.layer === 1 ? 0.35 : c.layer === 2 ? 0.14 : 0.05 + 0.1 * sstep(8, 17, c.dist) + 0.12 * sstep(17, 28, c.dist))
    );
  });
  {
    const gone = new Set();
    const lead = keep.filter((c) => c.layer === 1).sort((a, b) => b.rm - a.rm);
    const held = [];
    for (const c of lead) {
      const m = held.find((q) => Math.hypot(q.x - c.x, q.z - c.z) < 3.2 && Math.abs(q.y - c.y) < 1.5);
      if (!m) {
        c.kids = 0;
        held.push(c);
        continue;
      }
      if (m.kids >= 1 || c.rm > m.rm * 0.7) {
        gone.add(c);
        continue;
      }
      m.kids++;
    }
    const g2 = new Grid(1.2);
    for (const c of keep) if (c.layer === 0 && c.F.form !== 'crust') g2.add(c);
    const seen = new Set();
    for (const c of keep) {
      if (seen.has(c) || c.layer !== 0 || c.F.form === 'crust') continue;
      const cl = [c];
      seen.add(c);
      let area = 0,
        hi = 0;
      for (let i = 0; i < cl.length; i++) {
        const a = cl[i];
        area += a.rm * a.rm * 3.14;
        hi = Math.max(hi, a.y - sandH(a.x, a.z) + 0);
        for (const b of g2.near(a.x, a.y, a.z, 2.2, []))
          if (b !== a && !seen.has(b) && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < a.rm + b.rm + 0.25) {
            seen.add(b);
            cl.push(b);
          }
      }
      if (hi < 1.3 && area < 1.0) for (const a of cl) gone.add(a);
    }
    keep = keep.filter((c) => !gone.has(c));
  }
  for (const c of keep) {
    if (c.layer !== 0) continue;
    let cu = 0,
      cv = 0;
    for (let k = 0; k < K; k++) {
      cu += (COS[k] * c.r[k]) / 8;
      cv += (SIN[k] * c.r[k]) / 8;
    }
    if (Math.hypot(cu, cv) < c.rm * 0.08) continue;
    const P = [],
      Q = [];
    for (let k = 0; k < K; k++) {
      P.push(COS[k] * c.r[k] - cu);
      Q.push(SIN[k] * c.r[k] - cv);
    }
    const nr = new Float32Array(K),
      nc = new Float32Array(K),
      nl = new Float32Array(K),
      ns = new Uint8Array(K);
    let ok = true;
    for (let k = 0; k < K && ok; k++) {
      let hit = -1;
      for (let m = 0; m < K; m++) {
        const m2 = (m + 1) % K,
          ex = P[m2] - P[m],
          ey = Q[m2] - Q[m],
          den = COS[k] * ey - SIN[k] * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = (P[m] * ey - Q[m] * ex) / den,
          w = (P[m] * SIN[k] - Q[m] * COS[k]) / den;
        if (t > 0 && w >= -1e-6 && w <= 1 + 1e-6) {
          hit = t;
          const src = w < 0.5 ? m : m2;
          nc[k] = c.con[src];
          nl[k] = c.lit[src];
          ns[k] = c.stop[src];
          break;
        }
      }
      if (hit <= 0) ok = false;
      nr[k] = hit;
    }
    if (!ok) continue;
    let x = c.x + c.ux * cu + c.vx * cv,
      y = c.y + c.uy * cu + c.vy * cv,
      z = c.z + c.uz * cu + c.vz * cv;
    for (let it = 0; it < 3; it++) {
      const d = clamp(rock(x, y, z), -0.2, 0.2);
      x -= c.ax * d;
      y -= c.ay * d;
      z -= c.az * d;
    }
    c.x = x;
    c.y = y;
    c.z = z;
    c.r = nr;
    c.con = nc;
    c.lit = nl;
    c.stop = ns;
    let s = 0;
    for (let k = 0; k < K; k++) s += (nr[k] * nr[k]) / K;
    c.rm = Math.sqrt(s);
  }
  for (const c of keep) {
    if (c.F.form !== 'massive') continue;
    for (let k = 0; k < K; k++) c.r[k] = Math.min(c.r[k], c.rm * 1.25);
  }
  for (const c of keep)
    if (c.layer === 0)
      for (let k = 0; k < K; k++) {
        if (c.stop[k] === 2 && c.con[k] !== 0)
          c.r[k] += Math.min(c.knit ? 0.05 + 0.03 * sstep(6, 14, c.dist) : 0.03, c.r[k] * 0.18);
        else if (c.knit || c.stop[k] === 1)
          c.r[k] = Math.min(c.lim[k] + (c.knit ? 0.07 : 0.03), c.r[k] * (c.knit ? 1.2 : 1.08));
      }
  const D = new Float32Array(keep.length * STRIDE);
  const og = new Grid(1.5),
    DENS = {
      massive: 1,
      crust: 0,
      branch: 0.6,
      hispid: 0.8,
      bush: 0.8,
      column: 0.85,
      corymb: 0.85,
      table: TABLE,
      whorl: 0.8,
      shelf: 0.8,
    };
  for (const c of keep) {
    c.den = DENS[c.F.form];
    c.hh = c.layer
      ? 0
      : Math.min(c.hmax, c.F.form === 'corymb' ? 0.1 + 0.23 * Math.max(0, c.rm - 0.15) : c.rm * c.F.h * 0.85);
    c.orad = c.layer ? c.rm * 0.8 : Math.max(c.rm * 0.85, c.hh * 0.55);
    c.ox = c.x + c.ax * c.hh * 0.45;
    c.oy = c.y + c.ay * c.hh * 0.45;
    c.oz = c.z + c.az * c.hh * 0.45;
    if (c.den && c.rm > 0.08) og.add(c);
  }
  const pack = (c, idx) => {
    const o = idx * STRIDE;
    c.id = idx;
    const R = c.r.slice();
    for (let k = 0; k < K; k++) {
      const a = R[(k + K - 1) % K],
        b = R[(k + 1) % K];
      c.r[k] = Math.min(R[k], (a + b) * 0.5 * 0.5 + R[k] * 0.5);
      if (!c.stop[k]) c.r[k] = mix(R[k], (a + b) / 2, 0.4);
    }
    const put = (k, v) => (D[o + H[k]] = v);
    for (const k of [
      'x',
      'y',
      'z',
      'ax',
      'ay',
      'az',
      'ux',
      'uy',
      'uz',
      'vx',
      'vy',
      'vz',
      'nx',
      'ny',
      'nz',
      'sp',
      'seed',
      'dist',
      'lx',
      'ly',
      'lz',
      'expo',
      'ao',
      'hmax',
      'id',
      'lift',
      'clone',
    ])
      put(k, c[k]);
    if (c.clone && !c.layer)
      put('dist', Math.max(c.dist, Math.min(23.5, c.dist * (1 + (opt.lodK ?? 0.15) * sstep(5, 14, c.dist)))));
    put('vigor', Math.min(1.8, c.vigor * 0.7 + 0.1));
    if (c.layer === 2) {
      let cu = 0,
        cv = 0;
      for (let k = 0; k < K; k++) {
        cu += COS[k] * c.r[k];
        cv += SIN[k] * c.r[k];
      }
      const oa = Math.atan2(cv, cu),
        ox = Math.cos(oa),
        oz = Math.sin(oa);
      put('fx', oa);
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 10; i++) {
          const hh = (j - 2) * 0.07,
            sd = (i - 4.5) * 0.08;
          const at = (d) => {
            const u = ox * d - oz * sd,
              v = oz * d + ox * sd;
            return rock(c.x + c.ux * u + c.vx * v, c.y + hh, c.z + c.uz * u + c.vz * v);
          };
          let d = 0.3,
            found = 9;
          for (let it = 0; it < 14; it++) {
            const q = at(d);
            if (q < 0.01) {
              found = d;
              break;
            }
            d -= Math.max(q, 0.03);
            if (d < -0.5) break;
          }
          if (found === 0.3) {
            for (let it = 0; it < 8 && at(found) < 0.01; it++) found += 0.05;
          }
          D[o + O_G + j * 10 + i] = found;
        }
    }
    put('age', YEARS - c.born);
    put('R', c.rm);
    put('light', c.sky);
    put('life', sat(c.rm / c.F.rmax));
    for (let k = 0; k < K; k++) {
      D[o + O_R + k] = c.r[k];
      D[o + O_C + k] = c.con[k];
      const dx = c.ux * COS[k] + c.vx * SIN[k],
        dy = c.uy * COS[k] + c.vy * SIN[k],
        dz = c.uz * COS[k] + c.vz * SIN[k];
      if (c.layer === 2) {
        D[o + O_L + k] = 0.8;
        continue;
      }
      if ((k & 1) === 0) {
        const rr = c.r[k] + 0.15,
          hh = c.layer ? 0.05 : Math.min(0.3, 0.1 + c.rm * 0.5);
        const px = c.x + dx * rr + c.ax * hh,
          py = c.y + dy * rr + c.ay * hh,
          pz = c.z + dz * rr + c.az * hh;
        D[o + O_L + k] = sat(
          0.5 * sat(rock(px, py, pz) / 0.25) +
            0.5 * sat(rock(px + c.ax * 0.2, py + c.ay * 0.2 + 0.2, pz + c.az * 0.2) / 0.45),
        );
      }
      let gh = c.layer === 1 ? -c.lift : 0;
      for (let j = 0; j < G; j++) {
        const s = (c.r[k] * j) / (G - 1);
        const px = c.x + dx * s,
          py = c.y + dy * s,
          pz = c.z + dz * s;
        if (c.layer === 0) {
          if (j > 0)
            for (let it = 0; it < (c.dist > 11 ? 1 : 2); it++) {
              const dd = clamp(rock(px + c.ax * gh, py + c.ay * gh, pz + c.az * gh), -0.25, 0.25);
              gh -= dd;
              if (Math.abs(dd) < 0.01) break;
            }
          gh = clamp(gh, -0.2 - s * 0.9, 0.2 + s * 0.9);
        } else {
          let h = 0;
          if (s < 0.7) {
            for (let it = 0; it < 10; it++) {
              const dd = rock(px, py + h, pz);
              if (dd < 0.01 || h < -0.8) break;
              h -= Math.max(dd, 0.04);
            }
            gh = Math.max(h, -0.8);
          }
        }
        D[o + O_G + k * G + j] = gh;
      }
    }
    for (let k = 1; k < K; k += 2) D[o + O_L + k] = 0.5 * (D[o + O_L + k - 1] + D[o + O_L + ((k + 1) % K)]);
    const list = [];
    for (const q of og.near(c.x, c.y, c.z, c.rm + 2, nb)) {
      if (q === c) continue;
      const d = Math.max(q.orad * 0.5, Math.hypot(q.ox - c.ox, q.oy - c.oy, q.oz - c.oz) - c.rm * 0.6);
      if (d > q.orad * 3.5) continue;
      list.push([
        (q.orad / d) ** 2 * Math.min(1, q.den) * (c.clone && q.clone === c.clone && isThicket(c.F.form) ? 0.8 : 1),
        q,
      ]);
    }
    list.sort((a, b) => b[0] - a[0] || a[1].seed - b[1].seed);
    for (let m = 0; m < Math.min(OCC, list.length); m++) {
      const q = list[m][1];
      D.set(
        [q.ox, q.oy, q.oz, q.orad, c.clone && q.clone === c.clone && isThicket(c.F.form) ? q.den * 0.75 : q.den],
        o + O_O + m * 5,
      );
    }
    if (c.layer === 0) {
      const g = D.subarray(o + O_G, o + O_G + K * G),
        t = new Float32Array(K);
      const lim = c.F.form === 'crust' ? 0.7 : 0.5;
      for (let pass = 0; pass < 2; pass++)
        for (let j = 1; j < G; j++) {
          for (let k = 0; k < K; k++) t[k] = g[k * G + j];
          for (let k = 0; k < K; k++) {
            const sm = 0.5 * t[k] + 0.25 * (t[(k + 1) % K] + t[(k + K - 1) % K]);
            const prev = g[k * G + j - 1],
              st = (c.r[k] / (G - 1)) * lim * 1.6 + 0.01;
            g[k * G + j] = clamp(sm, prev - st, prev + st);
          }
        }
    }
  };
  for (let i = 0; i < keep.length; i++) {
    pack(keep[i], i);
    if (!(i & 127)) yield;
  }
  return { D, count: keep.length, attach: seats.map((s) => s.a), tried: cand.length, settled: cols.length };
}
