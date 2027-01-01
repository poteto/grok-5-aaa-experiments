export const SPECIES = [
  { name: 'subalpine-fir', kind: 'fir', height: 20, width: 4.7 },
  { name: 'shasta-red-fir', kind: 'fir', height: 32, width: 9.5 },
  { name: 'ragged-old-fir', kind: 'fir', height: 25, width: 7.5 },
  { name: 'ponderosa-pine', kind: 'pine', height: 30, width: 11 },
  { name: 'corsican-black-pine', kind: 'pine', height: 26, width: 9.5 },
  { name: 'old-flat-top-pine', kind: 'pine', height: 26, width: 14.5 },
  { name: 'wind-flagged-pine', kind: 'pine', height: 15, width: 6 },
  { name: 'young-ponderosa', kind: 'young', height: 6, width: 3.3 },
  { name: 'lodgepole-pine', kind: 'young', height: 14, width: 4.4 },
  { name: 'krummholz-mat', kind: 'krummholz', height: 1.3, width: 2.2 },
  { name: 'charred-snag', kind: 'snag', height: 20, width: 6.5 },
  { name: 'ash-killed-skeleton', kind: 'snag', height: 24, width: 9 },
  { name: 'snapped-leaning-trunk', kind: 'snag', height: 11, width: 7 },
  { name: 'broom-manzanita-scrub', kind: 'shrub', height: 1.6, width: 2.1 },
  { name: 'conifer-sapling-cluster', kind: 'shrub', height: 1.5, width: 1.8 },
  { name: 'dry-grass-heather', kind: 'shrub', height: 0.6, width: 1.3 },
];

const MAX_WOOD = 2500,
  MAX_LEAF = 4000;
const TAU = Math.PI * 2,
  GOLD = 2.39996323;

function hashSeed(index, seed) {
  let h = Math.imul(index + 1, 0x9e3779b1) ^ 0x5bd1e995;
  const str = String(seed === undefined ? 0 : seed);
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

function makeRng(s) {
  let a = s >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.sym = (m = 1) => (r() * 2 - 1) * m;
  r.gauss = () => (r() + r() + r() - 1.5) * 1.4;
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  r.chance = (p) => r() < p;
  return r;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function norm(x, y, z) {
  const l = Math.hypot(x, y, z);
  return l > 1e-12 ? [x / l, y / l, z / l] : [0, 1, 0];
}
function azel(d) {
  return [Math.atan2(d[2], d[0]), Math.asin(clamp(d[1], -1, 1))];
}

function noise1(rng) {
  const t = new Float32Array(64);
  for (let i = 0; i < 64; i++) t[i] = rng() * 2 - 1;
  return (x) => {
    const i = Math.floor(x),
      f = x - i,
      u = f * f * (3 - 2 * f);
    return mix(t[i & 63], t[(i + 1) & 63], u);
  };
}

function noise3(rng) {
  const N = 16,
    t = new Float32Array(N * N * N);
  for (let i = 0; i < t.length; i++) t[i] = rng() * 2 - 1;
  const g = (i, j, k) => t[((k & 15) * N + (j & 15)) * N + (i & 15)];
  return (x, y, z) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    let u = x - i,
      v = y - j,
      w = z - k;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const a = mix(mix(g(i, j, k), g(i + 1, j, k), u), mix(g(i, j + 1, k), g(i + 1, j + 1, k), u), v);
    const b = mix(mix(g(i, j, k + 1), g(i + 1, j, k + 1), u), mix(g(i, j + 1, k + 1), g(i + 1, j + 1, k + 1), u), v);
    return mix(a, b, w) * 1.6;
  };
}

class Plant {
  constructor(rng) {
    this.rng = rng;
    this.axes = [];
    this.nSeg = 0;
    this.leaf = [];
    this.sites = [];
    this.clump = 0;
    this.clumpN = 0;
    this.leafClump = [];
  }
  newClump() {
    this.clump = ++this.clumpN;
  }
  get nLeaf() {
    return this.leaf.length >> 3;
  }
  shoot(p, dx, dy, dz, len, w) {
    let l = Math.hypot(dx, dy, dz);
    if (l < 1e-9) {
      dx = 0;
      dy = 1;
      dz = 0;
      l = 1;
    }
    dx /= l;
    dy /= l;
    dz /= l;
    const y = Math.max(p[1], 0.002);
    if (y + dy * len < 0.003) {
      dy = (0.003 - y) / len;
      dy = clamp(dy, -1, 1);
      const h = Math.hypot(dx, dz) || 1,
        k = Math.sqrt(1 - dy * dy) / h;
      dx *= k;
      dz *= k;
      if (dx === 0 && dz === 0) {
        dx = Math.sqrt(1 - dy * dy);
      }
    }
    this.leaf.push(p[0], y, p[2], len, dx, dy, dz, w);
    this.leafClump.push(this.clump);
  }
  axis(pts, radii, prio = 1) {
    const n = pts.length,
      cum = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const a = pts[i - 1],
        b = pts[i];
      cum[i] = cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    const ax = { pts, radii, cum, len: cum[n - 1], prio, clump: this.tag || 0 };
    this.axes.push(ax);
    this.nSeg += n - 1;
    return ax;
  }
  site(ax, t0, t1, dens, style) {
    const w = (Math.max(0, t1 - t0) * ax.len + (style.tip || 0) * 0.01) * dens;
    if (w > 0 && ax.len > 1e-6) this.sites.push({ ax, t0, t1, w, style, clump: this.clump });
  }
  woodArray() {
    let axes = this.axes.filter((a) => !a.gone);
    this.nSeg = 0;
    for (const a of axes) this.nSeg += a.pts.length - 1;
    if (this.nSeg > MAX_WOOD) {
      const order = axes.map((a, i) => i).sort((i, j) => axes[j].prio - axes[i].prio || i - j);
      const keep = new Uint8Array(axes.length);
      let n = 0;
      for (const i of order) {
        const s = axes[i].pts.length - 1;
        if (n + s <= MAX_WOOD) {
          keep[i] = 1;
          n += s;
        }
      }
      axes = axes.filter((_, i) => keep[i]);
    }
    let n = 0;
    for (const a of axes) n += a.pts.length - 1;
    const W = new Float64Array(n * 8);
    let k = 0;
    for (const a of axes)
      for (let i = 1; i < a.pts.length; i++) {
        const p = a.pts[i - 1],
          q = a.pts[i];
        W[k++] = p[0];
        W[k++] = p[1];
        W[k++] = p[2];
        W[k++] = a.radii[i - 1];
        W[k++] = q[0];
        W[k++] = q[1];
        W[k++] = q[2];
        W[k++] = a.radii[i];
      }
    return W;
  }
}

function sample(ax, t) {
  const c = ax.cum,
    s = clamp(t, 0, 1) * ax.len;
  let i = 1;
  while (i < c.length - 1 && c[i] < s) i++;
  const a = ax.pts[i - 1],
    b = ax.pts[i];
  const sl = c[i] - c[i - 1] || 1e-9,
    f = clamp((s - c[i - 1]) / sl, 0, 1);
  return {
    p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
    d: norm(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    r: mix(ax.radii[i - 1], ax.radii[i], f),
  };
}

function limb(P, start, o) {
  const rng = P.rng,
    n = Math.max(1, o.n || 4),
    step = o.len / n;
  const e0 = o.e0,
    e1 = o.e1 === undefined ? e0 : o.e1,
    em = o.em === undefined ? (e0 + e1) / 2 : o.em;
  const tm = o.tm || 0.55;
  const wob = o.wob === undefined ? 0.08 : o.wob,
    wind = o.wind || 0,
    bend = o.bend || 0;
  const r0 = o.r0,
    r1 = o.r1 === undefined ? r0 * 0.2 : o.r1,
    taper = o.taper || 1;
  const floor = o.floor === undefined ? 0.004 : o.floor;
  let az = o.az,
    de = 0;
  const pts = [[start[0], start[1], start[2]]],
    radii = [r0];
  let x = start[0],
    y = start[1],
    z = start[2];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    let el = t < tm ? mix(e0, em, smooth(0, tm, t)) : mix(em, e1, smooth(tm, 1, t));
    de = de * 0.6 + rng.sym(wob);
    el = clamp(el + de, -1.5, 1.55);
    az += rng.sym(wob * 1.4) + bend / n;
    if (wind) az += wrap(-az) * Math.min(1, (wind * (0.5 + t)) / n);
    let c = Math.cos(el);
    let nx = x + Math.cos(az) * c * step,
      ny = y + Math.sin(el) * step,
      nz = z + Math.sin(az) * c * step;
    if (ny < floor) ny = floor + (o.floorJit || 0) * rng();
    const ceil = o.ceilFn ? o.ceilFn(nx, nz) : o.ceil;
    if (ceil !== undefined && ny > ceil) ny = Math.max(Math.min(y, ceil), mix(ny, ceil, o.ceilK || 0.85));
    x = nx;
    y = ny;
    z = nz;
    pts.push([x, y, z]);
    radii.push(r1 + (r0 - r1) * Math.pow(1 - (i + 1) / n, taper));
  }
  return P.axis(pts, radii, o.prio === undefined ? r0 * 100 : o.prio);
}

function trunk(P, o) {
  const rng = P.rng;
  const n = o.n || 24,
    H = o.h || 1,
    base = o.base || [0, 0, 0];
  const leanAz = o.leanAz === undefined ? rng() * TAU : o.leanAz,
    lean = o.lean || 0;
  const kinks = o.kinks || [];
  const nx = noise1(rng),
    nz = noise1(rng),
    wob = o.wob || 0.004,
    sweep = o.sweep || 0;
  const ts = [0, 0.008, 0.02, 0.04, 0.07];
  for (let i = 1; i <= n; i++) ts.push(0.07 + (0.93 * i) / n);
  const pts = [],
    radii = [];
  let ox = 0,
    oz = 0,
    prev = 0;
  const top = o.top === undefined ? 0.05 : o.top,
    flare = o.flare === undefined ? 0.45 : o.flare;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i],
      dt = t - prev,
      tm = (t + prev) / 2;
    prev = t;
    let k = lean * (o.leanCurve ? o.leanCurve(tm) : 1) + sweep * Math.exp(-tm * 16);
    let lx = Math.cos(leanAz) * k,
      lz = Math.sin(leanAz) * k;
    for (const kk of kinks) {
      const w = kk.w || 0.035;
      const g = Math.exp(-(((tm - kk.t) / w) ** 2)) * (kk.a / (w * 1.77));
      const rec = tm > kk.t ? (-(kk.rec || 0) * kk.a) / Math.max(0.1, 1 - kk.t) : 0;
      lx += Math.cos(kk.az) * (g + rec);
      lz += Math.sin(kk.az) * (g + rec);
    }
    ox += lx * dt * H;
    oz += lz * dt * H;
    const wa = wob * smooth(0, 0.25, t) * H;
    pts.push([base[0] + ox + nx(t * 4 + 3) * wa, base[1] + t * H, base[2] + oz + nz(t * 4 + 3) * wa]);
    const fl = 1 + flare * Math.exp(-t * (o.flareK || 40));
    let r = o.r * (top + (1 - top) * Math.pow(1 - t, o.taper || 0.85)) * fl;
    if (o.rfn) r *= o.rfn(t);
    radii.push(r);
  }
  const ax = P.axis(pts, radii, 1e9);
  ax.H = H;
  ax.at = (t) => {
    const y = base[1] + clamp(t, 0, 1) * H;
    let i = 1;
    while (i < pts.length - 1 && pts[i][1] < y) i++;
    const a = pts[i - 1],
      b = pts[i],
      f = clamp((y - a[1]) / (b[1] - a[1] || 1), 0, 1);
    return {
      p: [mix(a[0], b[0], f), y, mix(a[2], b[2], f)],
      d: norm(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      r: mix(radii[i - 1], radii[i], f),
    };
  };
  return ax;
}

function randKinks(rng, count, amp, t0 = 0.25, t1 = 0.75) {
  const k = [];
  for (let i = 0; i < count; i++)
    k.push({
      t: rng.range(t0, t1),
      a: amp * rng.range(0.6, 1.3),
      az: rng() * TAU,
      w: rng.range(0.025, 0.05),
      rec: rng.range(0, 0.6),
    });
  return k;
}

function roots(P, r, count, reach = 1) {
  const rng = P.rng,
    a0 = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const az = a0 + (i / count) * TAU + rng.sym(0.35),
      c = Math.cos(az),
      s = Math.sin(az);
    const L = r * (1.5 + 0.6 * reach * rng());
    P.axis(
      [
        [c * r * 0.4, r * 2.2, s * r * 0.4],
        [c * r * 0.85, r * 0.8, s * r * 0.85],
        [c * mix(r, L, 0.45), r * 0.22, s * mix(r, L, 0.45)],
        [c * L, r * 0.08, s * L],
      ],
      [r * 0.55, r * 0.45, r * 0.26, r * 0.1],
      50,
    );
  }
}

function shadeSites(P, strength, floorW = 0.25) {
  const S = P.sites;
  if (!S.length || strength <= 0) return;
  let ext = 0.05,
    top = 0.1;
  const mids = new Float64Array(S.length * 3);
  for (let i = 0; i < S.length; i++) {
    const q = sample(S[i].ax, (S[i].t0 + S[i].t1) / 2).p;
    mids[i * 3] = q[0];
    mids[i * 3 + 1] = q[1];
    mids[i * 3 + 2] = q[2];
    ext = Math.max(ext, Math.abs(q[0]), Math.abs(q[2]));
    top = Math.max(top, q[1]);
  }
  const cs = Math.max(top, ext * 2) / 28;
  const NX = Math.ceil((ext * 2) / cs) + 3,
    NY = Math.ceil(top / cs) + 3;
  const G = new Float32Array(NX * NX * NY);
  const id = (i, j, k) => (j * NX + k) * NX + i;
  const cell = new Int32Array(S.length);
  let total = 0,
    occ = 0;
  for (let i = 0; i < S.length; i++) {
    const a = clamp(Math.floor((mids[i * 3] + ext) / cs) + 1, 0, NX - 1);
    const b = clamp(Math.floor(mids[i * 3 + 1] / cs), 0, NY - 1);
    const c = clamp(Math.floor((mids[i * 3 + 2] + ext) / cs) + 1, 0, NX - 1);
    const q = id(a, b, c);
    cell[i] = q;
    if (G[q] === 0) occ++;
    G[q] += S[i].w;
    total += S[i].w;
  }
  const mean = total / Math.max(1, occ);
  const Sh = new Float32Array(G.length);
  for (let j = NY - 2; j >= 0; j--)
    for (let k = 1; k < NX - 1; k++)
      for (let i = 1; i < NX - 1; i++) {
        const u = id(i, j + 1, k);
        const above =
          (Sh[u] + G[u] / mean) * 0.5 +
          0.125 *
            (Sh[u - 1] +
              G[u - 1] / mean +
              Sh[u + 1] +
              G[u + 1] / mean +
              Sh[u - NX] +
              G[u - NX] / mean +
              Sh[u + NX] +
              G[u + NX] / mean);
        Sh[id(i, j, k)] = above * 0.82;
      }
  for (let i = 0; i < S.length; i++) {
    const q = cell[i];
    const e = Math.exp(-strength * (Sh[q] + (0.3 * G[q]) / mean));
    S[i].w *= floorW + (1 - floorW) * e;
  }
}

function emitFoliage(P, target, shade = 0, shadeFloor = 0.25) {
  const rng = P.rng;
  shadeSites(P, shade, shadeFloor);
  let total = 0;
  for (const s of P.sites) total += s.w;
  const budget = Math.max(0, Math.min(target, MAX_LEAF) - P.nLeaf);
  if (total <= 0) {
    P.sites = [];
    return;
  }
  const k = budget / total;
  let carry = rng();
  for (const s of P.sites) {
    const st = s.style;
    P.clump = s.clump;
    carry += s.w * k;
    const cnt = Math.floor(carry);
    carry -= cnt;
    if (cnt <= 0) continue;
    let side = rng.chance(0.5) ? 1 : -1,
      roll = rng() * TAU;
    const vary = st.vary === undefined ? 0.22 : st.vary;
    const jit = st.jitter === undefined ? 0.25 : st.jitter;
    const siteScale = 1 + rng.sym(0.1);
    const per = st.tuft || 0;
    const nodes = per ? Math.max(1, Math.round(cnt / per)) : 0;
    let nodeT = 1,
      nodeScale = 1;
    for (let i = 0; i < cnt; i++) {
      let isTip = i === 0 && st.tip > 0;
      let u = (i + rng()) / cnt;
      if (st.bias) u = 1 - Math.pow(1 - u, st.bias);
      let t = isTip ? 1 : s.t0 + (s.t1 - s.t0) * u;
      if (per) {
        const j = Math.floor((i * nodes) / cnt),
          j0 = Math.ceil((j * cnt) / nodes);
        if (i === j0) {
          let v = nodes === 1 ? 1 : 1 - (j + rng() * 0.6) / nodes;
          if (st.bias) v = 1 - Math.pow(1 - v, st.bias);
          nodeT = j === 0 ? 1 : s.t0 + (s.t1 - s.t0) * v;
          nodeScale = rng.range(0.85, 1.15);
          roll = rng() * TAU;
        }
        isTip = i === j0;
        u = (nodeT - s.t0) / Math.max(1e-6, s.t1 - s.t0);
        t = Math.max(0, nodeT - (rng() * st.len * 0.6) / s.ax.len);
      }
      const q = sample(s.ax, t),
        d = q.d;
      let sx = -d[2],
        sz = d[0];
      const sl = Math.hypot(sx, sz);
      if (sl < 1e-3) {
        sx = 1;
        sz = 0;
      } else {
        sx /= sl;
        sz /= sl;
      }
      const ux = -sz * d[1],
        uy = sz * d[0] - sx * d[2],
        uz = sx * d[1];
      let dx = d[0],
        dy = d[1],
        dz = d[2];
      if (!isTip) {
        const sp = st.spread * rng.range(0.65, 1.3) * (st.crisp ? 1 - 0.35 * u : 1);
        let a, b;
        if (st.mode === 'flat') {
          side = -side;
          a = side * sp;
          b = rng.gauss() * (st.vert || 0.3);
        } else {
          roll += GOLD + rng.sym(0.4);
          a = Math.cos(roll) * sp;
          b = Math.sin(roll) * sp;
        }
        dx += sx * a + ux * b;
        dy += uy * b;
        dz += sz * a + uz * b;
      }
      const crisp = st.crisp || 0;
      const outer = crisp ? (isTip ? 1 : smooth(0.6, 1, u) * 0.6) : 0;
      const jj = isTip ? jit * (crisp ? 0.25 : 0.5) : jit;
      dx += rng.gauss() * jj + (st.wind || 0);
      dy += rng.gauss() * jj + (st.lift || 0) * (0.7 + 0.6 * u);
      dz += rng.gauss() * jj;
      const len = st.len * siteScale * nodeScale * (1 + rng.sym(vary)) * (isTip ? 1.08 + 0.08 * crisp : 1);
      const w = len * st.w * rng.range(0.88, 1.12) * (1 - 0.25 * outer * crisp);
      let p = q.p;
      if (isTip && !per) p = [p[0] - d[0] * len * 0.3, p[1] - d[1] * len * 0.3, p[2] - d[2] * len * 0.3];
      P.shoot(p, dx, dy, dz, len, w);
    }
  }
  P.sites = [];
}

function skyGap(L, yaw) {
  const N = 90,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  const n = L.length >> 3,
    A = new Float32Array(n * 5);
  for (let i = 0, k = 0; i < n; i++, k += 8) {
    const l = L[k + 3],
      ax = L[k] * c - L[k + 2] * s,
      ay = L[k + 1];
    const bx = ax + (L[k + 4] * c - L[k + 6] * s) * l,
      by = ay + L[k + 5] * l;
    A[i * 5] = ax;
    A[i * 5 + 1] = ay;
    A[i * 5 + 2] = bx;
    A[i * 5 + 3] = by;
    A[i * 5 + 4] = L[k + 7];
    x0 = Math.min(x0, ax, bx);
    x1 = Math.max(x1, ax, bx);
    y0 = Math.min(y0, ay, by);
    y1 = Math.max(y1, ay, by);
  }
  if (!n) return 1;
  const sc = N / Math.max(x1 - x0, y1 - y0, 1e-6),
    w = Math.ceil((x1 - x0) * sc) + 5,
    h = Math.ceil((y1 - y0) * sc) + 5;
  const M = new Uint8Array(w * h);
  for (let i = 0; i < n * 5; i += 5) {
    const ax = (A[i] - x0) * sc + 2,
      ay = (A[i + 1] - y0) * sc + 2,
      dx = (A[i + 2] - A[i]) * sc,
      dy = (A[i + 3] - A[i + 1]) * sc;
    const r = Math.max(0.55, A[i + 4] * sc * 0.8),
      steps = Math.ceil(Math.sqrt(dx * dx + dy * dy)) + 1,
      r2 = r * r + 0.3,
      ri = r2 > 1 ? 2 : 1;
    for (let m = 0; m <= steps; m++) {
      const x = ax + (dx * m) / steps,
        y = ay + (dy * m) / steps,
        cx = Math.round(x),
        cy = Math.round(y);
      for (let j = Math.max(0, cy - ri); j <= Math.min(h - 1, cy + ri); j++)
        for (let q = Math.max(0, cx - ri); q <= Math.min(w - 1, cx + ri); q++) {
          const ex = q - x,
            ey = j - y;
          if (ex * ex + ey * ey <= r2) M[j * w + q] = 1;
        }
    }
  }
  const lo = new Int32Array(h).fill(1e9),
    hi = new Int32Array(h).fill(-1);
  for (let j = 0; j < h; j++)
    for (let q = 0; q < w; q++)
      if (M[j * w + q]) {
        if (q < lo[j]) lo[j] = q;
        hi[j] = q;
      }
  const win = 8;
  let tot = 0,
    emp = 0;
  for (let j = 0; j < h; j++) {
    let a = 1e9,
      b = -1;
    for (let d = -win; d <= win; d++) {
      const o = j + d;
      if (o < 0 || o >= h || hi[o] < 0) continue;
      const pen = Math.abs(d) * 0.7;
      a = Math.min(a, lo[o] + pen);
      b = Math.max(b, hi[o] - pen);
    }
    for (let q = Math.ceil(a); q <= b; q++) {
      tot++;
      if (!M[j * w + q]) emp++;
    }
  }
  return tot ? emp / tot : 1;
}

function emitClumped(P, target, shade, shadeFloor, gapTarget) {
  const start = P.leaf.length;
  emitFoliage(P, target, shade, shadeFloor);
  const measure = () => {
    const a = skyGap(P.leaf, 0);
    return a > gapTarget + 0.08 ? a : 0.5 * (a + skyGap(P.leaf, Math.PI / 2));
  };
  let g = measure();
  const ids = P.leafClump;
  const n0 = P.nLeaf - (start >> 3);
  for (let it = 0; it < 2 && g < gapTarget - 0.02 && P.nLeaf - (start >> 3) > n0 * 0.68; it++) {
    const cl = new Map();
    for (let i = start >> 3; i < P.nLeaf; i++) {
      const id = ids[i];
      let o = cl.get(id);
      if (!o) {
        o = { id, x: 0, y: 0, z: 0, n: 0 };
        cl.set(id, o);
      }
      o.x += P.leaf[i * 8];
      o.y += P.leaf[i * 8 + 1];
      o.z += P.leaf[i * 8 + 2];
      o.n++;
    }
    const arr = [...cl.values()];
    if (arr.length < 8) break;
    for (const o of arr) {
      o.x /= o.n;
      o.y /= o.n;
      o.z /= o.n;
    }
    let topY = -1;
    for (const o of arr) topY = Math.max(topY, o.y);
    for (const o of arr) {
      let sc = 0;
      for (const p of arr)
        if (p !== o) {
          const dy = (o.y - p.y) ** 2;
          sc += Math.exp(-((o.x - p.x) ** 2 + dy) / 0.004) + Math.exp(-((o.z - p.z) ** 2 + dy) / 0.004);
        }
      o.merit = sc * P.rng.range(0.6, 1.4) - (o.y > topY - 0.06 ? 100 : 0);
    }
    arr.sort((a, b) => b.merit - a.merit);
    const frac = clamp((gapTarget - g) * 2.4, 0.08, 0.3);
    const drop = new Set(arr.slice(0, Math.max(1, Math.round(arr.length * frac))).map((o) => o.id));
    const out = P.leaf.slice(0, start),
      oid = ids.slice(0, start >> 3);
    for (let i = start >> 3; i < P.nLeaf; i++)
      if (!drop.has(ids[i])) {
        oid.push(ids[i]);
        for (let m = 0; m < 8; m++) out.push(P.leaf[i * 8 + m]);
      }
    for (const a of P.axes) if (a.clump && drop.has(a.clump)) a.gone = true;
    P.leaf = out;
    ids.length = 0;
    for (const v of oid) ids.push(v);
    g = measure();
  }
}

function firBough(P, p, az, L, age, cfg, rMax, dens = 1, tilt = 0) {
  const rng = P.rng;
  const k = smooth(0, 0.65, age);
  const e0 = mix(0.7, cfg.e0, k) + tilt + rng.sym(0.05);
  const em = mix(0.4, -cfg.droop, smooth(0.05, 0.8, age)) + tilt + rng.sym(0.06);
  const e1 = mix(0.65, cfg.tipUp, smooth(0, 0.7, age)) + tilt + rng.sym(0.08);
  const n = cfg.coarse ? (L > 0.12 ? 3 : 2) : L > 0.08 ? 5 : L > 0.045 ? 4 : L > 0.025 ? 3 : 2;
  const r0 = Math.min(rMax, 0.0008 + 0.034 * Math.pow(L, 1.2));
  const B = limb(P, p, {
    az,
    e0,
    em,
    e1,
    tm: 0.62,
    len: L,
    n,
    r0,
    r1: 0.0004,
    wob: 0.04,
    bend: rng.sym(0.25),
    prio: 10 + L,
  });
  const sc = mix(0.9, 1.05, smooth(0, 0.5, age));
  const st = {
    len: cfg.len * sc,
    w: cfg.w,
    spread: 0.85,
    lift: cfg.lift,
    mode: 'flat',
    vert: 0.16,
    tip: 1.8,
    jitter: 0.12,
    bias: 1.3,
    crisp: 1,
  };
  const hang = {
    len: cfg.len * sc,
    w: cfg.w,
    spread: 0.6,
    lift: -cfg.hang,
    mode: 'flat',
    vert: 0.15,
    tip: 1,
    jitter: 0.1,
    crisp: 1,
  };
  P.site(B, mix(0.15, 0.3, age), 1, dens, st);
  const pairs = Math.floor(L / cfg.secGap);
  for (let s = 0; s < pairs; s++) {
    const u0 = mix(0.25, 0.82, (s + rng() * 0.7) / pairs);
    for (let sd = -1; sd <= 1; sd += 2) {
      if (rng.chance(0.1)) continue;
      const u = clamp(u0 + rng.sym(0.03), 0.1, 0.95);
      const c = sample(B, u);
      const [caz, cel] = azel(c.d);
      const sl = Math.max(0.012, L * cfg.sec * (1.05 - u * 0.85) * rng.range(0.75, 1.2));
      const drop = cfg.secDrop * (0.3 + age) * rng.range(0.6, 1.3);
      const C = limb(P, c.p, {
        az: caz + sd * rng.range(0.7, 1.05),
        e0: cel - drop * 0.5,
        em: cel - drop,
        e1: cel - drop * 0.4 + 0.12,
        len: sl,
        n: sl > 0.035 && !cfg.coarse ? 2 : 1,
        r0: Math.max(0.0005, c.r * 0.55),
        r1: 0.00035,
        wob: 0.06,
        prio: 1 + sl,
      });
      P.site(C, 0.1, 1, dens * 1.2, rng.chance(cfg.hangP * (0.3 + age)) ? hang : st);
    }
  }
  return B;
}

function growFir(P, v) {
  const rng = P.rng;
  const cfg = [
    {
      R: 0.09,
      base: 0.05,
      r: 0.0105,
      tiers: 25,
      per: [5, 7],
      e0: 0.0,
      droop: 0.45,
      tipUp: 0.4,
      miss: 0.05,
      rag: 0.18,
      asym: 0.14,
      len: 0.03,
      w: 0.22,
      lift: 0.0,
      hang: 0.35,
      hangP: 0.3,
      secGap: 0.017,
      sec: 0.55,
      secDrop: 0.3,
      stubs: 5,
      target: 3400,
      gaps: 1,
    },
    {
      R: 0.108,
      base: 0.27,
      r: 0.0135,
      tiers: 19,
      per: [5, 7],
      e0: 0.08,
      droop: 0.25,
      tipUp: 0.38,
      miss: 0.07,
      rag: 0.22,
      asym: 0.22,
      len: 0.031,
      w: 0.23,
      lift: 0.02,
      hang: 0.32,
      hangP: 0.28,
      secGap: 0.016,
      sec: 0.6,
      secDrop: 0.28,
      stubs: 16,
      target: 3200,
      gaps: 2,
    },
    {
      R: 0.11,
      base: 0.15,
      r: 0.014,
      tiers: 18,
      per: [5, 6],
      e0: 0.0,
      droop: 0.42,
      tipUp: 0.4,
      miss: 0.12,
      rag: 0.28,
      asym: 0.38,
      len: 0.031,
      w: 0.23,
      lift: 0.0,
      hang: 0.38,
      hangP: 0.3,
      secGap: 0.016,
      sec: 0.6,
      secDrop: 0.3,
      stubs: 14,
      target: 3000,
      gaps: 3,
    },
  ][v];
  cfg.R *= rng.range(0.92, 1.08);
  cfg.base *= rng.range(0.85, 1.2);
  cfg.asym *= rng.range(0.7, 1.3);
  const asymAz = rng.chance(0.5) ? rng.sym(0.6) : Math.PI + rng.sym(0.6);
  const H = v === 2 ? 0.86 : 0.985;
  const T = trunk(P, {
    h: H,
    r: cfg.r,
    lean: rng.range(0.008, v === 2 ? 0.04 : 0.025),
    sweep: v === 0 ? 0.12 : 0.04,
    kinks: randKinks(rng, v === 2 ? 2 : 1, v === 2 ? 0.018 : 0.008, 0.35, 0.75),
    wob: 0.003,
    taper: v === 1 ? 0.7 : 0.9,
    top: v === 2 ? 0.16 : 0.04,
    n: 26,
  });
  roots(P, cfg.r, 5, 0.8);
  const N3 = noise3(rng),
    n1 = noise1(rng);
  const gaps = [];
  for (let i = 0; i < cfg.gaps; i++)
    gaps.push({
      f: rng.range(0.12, 0.7),
      h: rng.range(0.035, 0.075),
      az: rng() * TAU,
      aw: rng.range(0.7, v === 2 ? 1.6 : 1.2),
    });
  const gapK = (f, az) => {
    let k = 1;
    for (const g of gaps) {
      const df = Math.abs(f - g.f) / g.h,
        da = Math.abs(wrap(az - g.az)) / g.aw;
      k = Math.min(k, smooth(0.6, 1.3, Math.hypot(df, da)));
    }
    return k;
  };
  const profile = (f) => {
    if (v === 0) return Math.pow(1 - f, 1.1) * mix(0.85, 1, smooth(0, 0.1, f)) + 0.02;
    if (v === 1)
      return (
        (f < 0.45 ? 1 : Math.pow(Math.max(0, 1 - (f - 0.45) / 0.55), 0.72)) *
        mix(0.75, 1, smooth(0, 0.15, f)) *
        (1 - 0.12 * f)
      );
    return Math.pow(1 - f * 0.85, 0.8) * mix(0.8, 1, smooth(0, 0.12, f));
  };
  deadStubs(P, T, 0.04, cfg.base / H + 0.03, cfg.stubs, 0.06, 0.0022);
  const sp = [];
  let acc = 0;
  for (let w = 0; w < cfg.tiers; w++) {
    sp.push(acc);
    acc += mix(1.25, 0.7, w / cfg.tiers) * rng.range(0.7, 1.35);
  }
  let rot = rng() * TAU;
  const tEnd = v === 2 ? 0.97 : 0.985;
  for (let w = 0; w < cfg.tiers; w++) {
    const f = clamp(sp[w] / acc, 0, 0.995);
    const t = mix(cfg.base / H, tEnd, f);
    const vigor = 1 + cfg.rag * 0.7 * n1(f * 11 + 5) + rng.sym(0.06);
    const tilt = rng.sym(v === 2 ? 0.14 : 0.1);
    rot += GOLD + rng.sym(0.4);
    const per = rng.int(cfg.per[0], cfg.per[1]);
    const age = v === 2 ? 1 - f * 0.8 : 1 - f;
    for (let b = 0; b < per; b++) {
      const az = rot + (b / per) * TAU + rng.sym(0.25);
      const q = T.at(clamp(t + rng.sym(0.004), 0, 0.995));
      const gk = gapK(f, az);
      const coh = N3(Math.cos(az) * 1.3 + 4, f * 7, Math.sin(az) * 1.3 + 4);
      const sideK = 1 + cfg.asym * Math.cos(az - asymAz);
      if (rng.chance(cfg.miss + (v === 2 && sideK < 0.85 ? 0.25 : 0)) || gk < 0.3) {
        if (rng.chance(0.6))
          limb(P, q.p, {
            az,
            e0: -0.2,
            e1: -0.5,
            len: rng.range(0.015, 0.05),
            n: 2,
            r0: 0.0018,
            r1: 0.0006,
            wob: 0.2,
            prio: 5,
          });
        continue;
      }
      let L =
        cfg.R *
        profile(f) *
        vigor *
        sideK *
        (1 + cfg.rag * 1.2 * coh) *
        (1 + cfg.rag * 0.6 * rng.gauss()) *
        mix(0.5, 1, gk);
      if (rng.chance(0.05)) L *= 1.2;
      L = clamp(L, 0.01, cfg.R * 1.4);
      firBough(P, q.p, az, L, age, cfg, q.r * 0.5, mix(0.8, 1, smooth(0, 0.2, f)), tilt + 0.06 * coh);
    }
  }
  const lead = {
    len: cfg.len * 0.9,
    w: cfg.w * 0.9,
    spread: 0.7,
    lift: 0.5,
    mode: 'radial',
    tip: 1,
    jitter: 0.1,
    crisp: 1,
  };
  if (v === 2) {
    const tip = T.at(1);
    splinters(P, tip.p, tip.d, tip.r, 3, 0.03);
    limb(P, tip.p, { az: rng() * TAU, e0: 1.5, e1: 1.4, len: 0.06, n: 3, r0: tip.r, r1: 0.001, wob: 0.08, prio: 20 });
    const nl = rng.chance(0.5) ? 2 : 1;
    for (let m = 0; m < nl; m++) {
      const q = T.at(0.86 - m * 0.06);
      const L2 = limb(P, q.p, {
        az: asymAz + m * 2.6,
        e0: 0.55,
        em: 1.35,
        e1: 1.52,
        tm: 0.35,
        len: m ? 0.17 : 0.27,
        n: 7,
        r0: q.r * 0.75,
        r1: 0.0008,
        wob: 0.04,
        prio: 30,
      });
      const nw = m ? 6 : 10;
      for (let i = 0; i < nw; i++) {
        const u = mix(0.25, 0.97, i / nw),
          c = sample(L2, u);
        for (let b = 0; b < 4; b++)
          firBough(
            P,
            c.p,
            b * 1.57 + i * GOLD + rng.sym(0.3),
            Math.max(0.01, 0.065 * (1 - u) * rng.range(0.7, 1.2) + 0.008),
            (1 - u) * 0.5,
            cfg,
            c.r * 0.6,
          );
      }
      P.site(L2, 0.6, 1, 1.5, lead);
    }
  } else {
    P.site(T, 0.93, 1, 1.5, lead);
    const tip = T.at(1).p;
    P.shoot([tip[0], tip[1] - 0.01, tip[2]], 0, 1, 0, 0.03, 0.006);
  }
  emitFoliage(P, cfg.target, 0.25, 0.45);
}

function deadStubs(P, T, t0, t1, count, maxL, r) {
  const rng = P.rng;
  let rot = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const f = Math.pow(rng(), 0.55);
    const q = T.at(mix(t0, t1, f));
    const L = maxL * mix(0.2, 1, f) * rng.range(0.35, 1.25);
    rot += GOLD + rng.sym(0.6);
    const e = rng.range(-0.35, 0.15);
    const r0 = Math.min(q.r * 0.4, r * rng.range(0.6, 1.2) * mix(0.7, 1.1, f));
    const B = limb(P, q.p, {
      az: rot,
      e0: e,
      em: e - 0.25,
      e1: e - rng.range(-0.1, 0.4),
      len: L,
      n: L > 0.05 ? 4 : 2,
      r0,
      r1: r0 * 0.35,
      wob: 0.15,
      prio: 6,
    });
    if (L > maxL * 0.6)
      for (let k = 0; k < 2; k++) {
        const c = sample(B, rng.range(0.4, 0.85));
        limb(P, c.p, {
          az: rot + (k ? 1 : -1) * rng.range(0.5, 1.1),
          e0: e,
          e1: e + rng.sym(0.5),
          len: L * rng.range(0.25, 0.45),
          n: 2,
          r0: c.r * 0.65,
          r1: c.r * 0.3,
          wob: 0.2,
          prio: 4,
        });
      }
  }
}

function pineLimb(P, start, az, L, r0, o) {
  const rng = P.rng;
  const st = o.style;
  const e0 = o.e0,
    em = o.em === undefined ? e0 - 0.2 : o.em,
    e1 = o.e1 === undefined ? e0 + 0.6 : o.e1;
  const n = o.n || clamp(Math.round(L / 0.03), 3, 8);
  const B = limb(P, start, {
    az,
    e0,
    em,
    e1,
    tm: o.tm || 0.5,
    len: L,
    n,
    r0,
    r1: Math.max(0.0007, r0 * 0.15),
    wob: o.wob === undefined ? 0.1 : o.wob,
    wind: o.wind || 0,
    bend: rng.sym(o.bend === undefined ? 0.5 : o.bend),
    taper: 0.85,
    ceil: o.ceil,
    ceilFn: o.ceilFn,
    ceilK: o.ceilK,
    prio: 20 + L,
  });
  const bare = o.bare === undefined ? 0.35 : o.bare;
  const dens = o.dens || 1;
  const gap = o.gap || 0.024;
  const ns = Math.max(1, Math.round((L * (1 - bare)) / gap));
  let side = rng.chance(0.5) ? 1 : -1;
  const up2 = o.up2 === undefined ? 0.7 : o.up2;
  const ncl = o.clumps ? Math.max(1, Math.round(o.clumps * clamp(L / 0.15, 0.4, 1.6) + rng.sym(0.5))) : 0;
  const centers = [];
  for (let i = 0; i < ncl; i++) centers.push(ncl === 1 ? 0.85 : mix(0.15, 0.9, i / (ncl - 1)) + rng.sym(0.06));
  const limbClump = P.clumpN + 1;
  P.clumpN += Math.max(1, ncl);
  for (let s = 0; s < ns; s++) {
    let rel0 = (s + rng()) / ns;
    if (ncl) {
      const ci = s % ncl;
      rel0 = clamp(centers[ci] + rng.gauss() * (o.clumpW || 0.13), 0, 1);
      P.clump = limbClump + ci;
    } else P.clump = limbClump;
    P.tag = P.clump;
    const u = mix(bare, 0.93, rel0);
    if (rng.chance(o.skip || 0.1)) continue;
    const c = sample(B, u);
    const [caz, cel] = azel(c.d);
    side = -side;
    const rel = (u - bare) / (1 - bare);
    const sl = clamp(
      L * (o.sec || 0.5) * (1.0 - rel * 0.65) * rng.range(0.6, 1.35),
      o.minSec || 0.02,
      o.maxSec || 0.14,
    );
    const rise = rng.range(-0.25, 0.35) + (o.rise || 0);
    const C = limb(P, c.p, {
      az: caz + side * rng.range(0.45, 1.25),
      e0: cel + rise,
      em: cel + rise - 0.15,
      e1: Math.max(cel, 0) + up2 * rng.range(0.5, 1.3),
      len: sl,
      n: sl > 0.07 ? 4 : sl > 0.035 ? 3 : 2,
      r0: Math.max(0.0007, c.r * 0.6),
      r1: 0.0005,
      wob: 0.13,
      wind: (o.wind || 0) * 0.8,
      ceil: o.ceil,
      ceilFn: o.ceilFn,
      ceilK: o.ceilK,
      prio: 5 + sl,
    });
    const lf = o.leafFrom === undefined ? 0.4 : o.leafFrom;
    P.site(C, lf, 1, dens, st);
    const nt = Math.floor(sl / (o.tgap || 0.02) + rng());
    for (let k = 0; k < nt; k++) {
      const e = sample(C, rng.range(Math.max(0.15, lf - 0.2), 0.92));
      const [eaz, eel] = azel(e.d);
      const tl = (o.tlen || 0.025) * rng.range(0.6, 1.4);
      const D = limb(P, e.p, {
        az: eaz + (k & 1 ? 1 : -1) * rng.range(0.4, 1.3),
        e0: eel + rng.range(-0.2, 0.4),
        e1: eel + up2 * rng.range(0.3, 1.2),
        len: tl,
        n: tl > 0.04 ? 2 : 1,
        r0: 0.0008,
        r1: 0.0005,
        wob: 0.1,
        wind: o.wind || 0,
        ceil: o.ceil,
        ceilFn: o.ceilFn,
        ceilK: o.ceilK,
        prio: 1 + tl,
      });
      P.site(D, 0.3, 1, dens * 1.3, st);
    }
  }
  P.tag = 0;
  P.clump = limbClump + Math.max(0, ncl - 1);
  P.site(B, Math.max(bare, o.mainFrom === undefined ? 0.65 : o.mainFrom), 1, dens, st);
  return B;
}

function growPine(P, v) {
  const rng = P.rng;
  const N3 = noise3(rng),
    n1 = noise1(rng);
  const asymAz = v === 3 ? 0 : (rng.chance(0.5) ? 0 : Math.PI) + rng.sym(0.8);
  if (v === 0 || v === 1) {
    const cors = v === 1;
    const base = cors ? rng.range(0.38, 0.5) : rng.range(0.4, 0.52);
    const r = cors ? 0.0125 : 0.0135;
    const T = trunk(P, {
      h: 0.975,
      r,
      lean: rng.range(0.008, cors ? 0.02 : 0.035),
      kinks: randKinks(rng, cors ? 1 : 2, cors ? 0.008 : 0.016, 0.3, 0.75),
      wob: cors ? 0.002 : 0.005,
      taper: 0.72,
      n: 28,
    });
    roots(P, r, 6, 0.8);
    deadStubs(P, T, 0.1, base + 0.02, cors ? 18 : 14, 0.1, 0.0032);
    const st = cors
      ? {
          len: 0.031,
          w: 0.27,
          spread: 0.95,
          lift: 0.2,
          mode: 'radial',
          tip: 1.5,
          bias: 1.4,
          jitter: 0.18,
          tuft: 4,
          crisp: 1,
        }
      : {
          len: 0.032,
          w: 0.27,
          spread: 0.95,
          lift: 0.22,
          mode: 'radial',
          tip: 1.8,
          bias: 1.5,
          jitter: 0.18,
          tuft: 4,
          crisp: 1,
        };
    const R = (cors ? 0.125 : 0.125) * rng.range(0.9, 1.1);
    const pexp = rng.range(0.9, 1.5);
    const levels = cors ? 14 : 20;
    let rot = rng() * TAU;
    const asym = cors ? rng.range(0.12, 0.28) : rng.range(0.2, 0.38);
    for (let i = 0; i < levels; i++) {
      const f = clamp((i + rng.range(0, 0.9)) / levels, 0, 0.99);
      const t = mix(base, 0.965, f);
      const prof = cors
        ? Math.pow(Math.sin(Math.PI * (0.22 + 0.78 * Math.pow(f, pexp))), 0.65)
        : Math.pow(Math.sin(Math.PI * (0.2 + 0.8 * Math.pow(f, pexp))), 0.75);
      const per = cors ? rng.int(3, 5) : rng.int(2, 3);
      rot += GOLD + rng.sym(0.3);
      const band = n1(f * 6 + 2);
      for (let b = 0; b < per; b++) {
        const az = rot + (b / per) * TAU + rng.sym(cors ? 0.35 : 0.6);
        const q = T.at(clamp(t + rng.sym(cors ? 0.004 : 0.012), 0, 0.98));
        const coh = N3(Math.cos(az) * 1.2 + 3, f * 5, Math.sin(az) * 1.2 + 3);
        const sk = 1 + asym * Math.cos(az - asymAz);
        const live = coh + 0.5 * band + (sk - 1) * 1.5 + rng.sym(0.4);
        if (live < (cors ? -0.75 : -0.6) && f < 0.85) {
          const D = limb(P, q.p, {
            az,
            e0: 0,
            em: -0.25,
            e1: -0.1,
            len: R * prof * rng.range(0.3, 0.7),
            n: 4,
            r0: 0.003,
            r1: 0.0008,
            wob: 0.15,
            prio: 8,
          });
          deadTwigs(P, D, 1, 2, 0.4, {});
          continue;
        }
        const L = clamp(R * prof * sk * (1 + 0.25 * coh) * rng.range(0.75, 1.2), 0.025, R * 1.35);
        const young = smooth(0.3, 1, f);
        const e0 = mix(cors ? 0.1 : 0.15, 0.8, young) + rng.sym(0.15);
        const em = mix(cors ? -0.12 : -0.3, 0.55, young) + rng.sym(0.15);
        const e1 = mix(cors ? 0.35 : 0.6, 0.9, young) + rng.sym(0.2);
        pineLimb(P, q.p, az, L, clamp(0.001 + 0.06 * Math.pow(L, 1.3), 0.0012, q.r * 0.55), {
          e0,
          em,
          e1,
          tm: 0.5,
          style: st,
          bare: mix(cors ? 0.45 : 0.55, 0.15, f),
          sec: cors ? 0.55 : 0.6,
          gap: 0.02,
          tgap: 0.016,
          tlen: 0.024,
          leafFrom: cors ? 0.4 : 0.45,
          up2: cors ? 0.4 : 0.5,
          clumps: 2.2,
          clumpW: cors ? 0.17 : 0.15,
          dens: rng.range(0.7, 1.3) * mix(0.7, 1, smooth(0, 0.25, f)),
          mainFrom: 0.7,
          wob: cors ? 0.08 : 0.12,
        });
      }
    }
    if (rng.chance(cors ? 0.4 : 0.6)) {
      const q = T.at(base - rng.range(0.05, 0.1));
      pineLimb(P, q.p, asymAz + rng.sym(0.8), R * 0.85, 0.0045, {
        e0: 0.05,
        em: -0.35,
        e1: 0.6,
        style: st,
        bare: 0.55,
        sec: 0.5,
        gap: 0.02,
        tgap: 0.016,
        dens: 0.8,
      });
    }
    P.newClump();
    P.site(T, 0.92, 1, 2.5, st);
    emitClumped(P, cors ? 3000 : 2800, 0.4, 0.25, cors ? 0.26 : 0.29);
  } else if (v === 2) {
    growOldPine(P, asymAz, N3);
  } else {
    growFlaggedPine(P, N3, n1);
  }
}

function growOldPine(P, asymAz, N3) {
  const rng = P.rng;
  const r = 0.019;
  const T = trunk(P, {
    h: 0.9,
    r,
    lean: rng.range(0.015, 0.04),
    kinks: randKinks(rng, 2, 0.02, 0.35, 0.8),
    wob: 0.006,
    taper: 0.65,
    top: 0.18,
    n: 26,
    flare: 0.4,
  });
  roots(P, r, 6, 0.9);
  deadStubs(P, T, 0.12, 0.42, 10, 0.12, 0.0045);
  const st = {
    len: 0.035,
    w: 0.28,
    spread: 0.95,
    lift: 0.22,
    mode: 'radial',
    tip: 1.6,
    bias: 1.5,
    jitter: 0.18,
    tuft: 4,
    crisp: 1,
  };
  const topY = 0.975;
  const ceilFn = (x, z) => topY - 0.045 * smooth(0.15, 0.4, Math.hypot(x, z)) + 0.035 * N3(x * 7, 1, z * 7);
  const common = {
    style: st,
    ceilK: 0.6,
    gap: 0.02,
    tgap: 0.016,
    tlen: 0.026,
    leafFrom: 0.45,
    up2: 0.5,
    ceilFn,
    sec: 0.65,
    mainFrom: 0.65,
    clumps: 2,
    clumpW: 0.13,
  };
  const scaffold = (p, az, L, r0, e0, em, e1, depth) => {
    const drop = rng.range(0, 0.03),
      cf = (x, z) => ceilFn(x, z) - drop,
      cm = { ...common, ceilFn: cf };
    const S = limb(P, p, {
      az,
      e0,
      em,
      e1,
      tm: 0.45,
      len: L,
      n: 8,
      r0,
      r1: r0 * 0.3,
      wob: 0.12,
      bend: rng.sym(0.6),
      taper: 0.8,
      ceilFn: cf,
      ceilK: 0.6,
      prio: 40,
    });
    const nf = depth;
    for (let i = 0; i < nf; i++) {
      const u = mix(0.35, 0.95, (i + rng() * 0.7) / nf);
      const c = sample(S, u);
      const [caz, cel] = azel(c.d);
      const sd = i & 1 ? 1 : -1;
      const sl = L * rng.range(0.4, 0.7) * (1.15 - u * 0.4);
      pineLimb(P, c.p, caz + sd * rng.range(0.3, 1.1), sl, c.r * 0.7, {
        ...cm,
        e0: cel + rng.range(-0.05, 0.35),
        em: cel * 0.5 + rng.range(-0.2, 0.15),
        e1: rng.range(0.35, 0.8),
        bare: 0.25,
        dens: rng.range(0.8, 1.2),
      });
    }
    const c = sample(S, 1),
      [caz, cel] = azel(c.d);
    pineLimb(P, c.p, caz, L * 0.45, c.r, { ...cm, e0: cel, em: cel, e1: 0.7, bare: 0.1 });
    return S;
  };
  let rot = asymAz + rng.sym(0.5);
  const nl = rng.int(10, 12),
    cb = rng.range(0.44, 0.54),
    deadI = rng.int(1, 4);
  for (let i = 0; i < nl; i++) {
    const f = i / (nl - 1);
    const t = mix(cb, 0.95, Math.pow(f, 0.85)) + rng.sym(0.02);
    const q = T.at(t);
    const sk = 1 + 0.2 * Math.cos(rot - asymAz);
    const L = mix(0.17, 0.2, f) * sk * rng.range(0.85, 1.15);
    const r0 = clamp(q.r * mix(0.5, 0.8, f), 0.004, 0.011);
    if (i === deadI) {
      const D = limb(P, q.p, {
        az: rot,
        e0: 0.2,
        em: -0.1,
        e1: 0.4,
        len: L * 1.1,
        n: 7,
        r0,
        r1: 0.002,
        wob: 0.15,
        prio: 30,
      });
      deadTwigs(P, D, 2, 4, 0.45, { sub: 2 });
    } else {
      scaffold(
        q.p,
        rot,
        L,
        r0,
        mix(0.3, 0.8, f) + rng.sym(0.1),
        mix(-0.05, 0.45, f) + rng.sym(0.12),
        mix(0.55, 0.4, f),
        rng.int(3, 5),
      );
    }
    rot += GOLD + rng.sym(0.4);
  }
  for (let i = 0; i < 10; i++) {
    const f = rng(),
      q = T.at(mix(cb + 0.04, 0.98, f));
    pineLimb(P, q.p, rng() * TAU, rng.range(0.08, 0.14), Math.min(q.r * 0.4, 0.004), {
      ...common,
      e0: mix(0.2, 0.9, f),
      em: mix(0, 0.7, f),
      e1: 0.9,
      bare: 0.35,
      dens: 0.8,
    });
  }
  const tq = T.at(0.97);
  for (let i = 0; i < 6; i++) {
    const drop = rng.range(-0.01, 0.035);
    pineLimb(P, tq.p, rot + (i / 6) * TAU + rng.sym(0.4), rng.range(0.13, 0.2), tq.r * 0.6, {
      ...common,
      ceilFn: (x, z) => ceilFn(x, z) - drop,
      e0: rng.range(0.7, 1.1),
      em: 0.4,
      e1: 0.4,
      bare: 0.25,
    });
  }
  const sp = limb(P, T.at(1).p, {
    az: rng() * TAU,
    e0: 1.45,
    e1: 1.3,
    len: 0.1,
    n: 4,
    r0: T.at(1).r,
    r1: 0.0015,
    wob: 0.1,
    prio: 30,
  });
  deadTwigs(P, sp, 1, 3, 0.4, {});
  if (rng.chance(0.5)) {
    const q = T.at(cb - rng.range(0.06, 0.12));
    pineLimb(P, q.p, asymAz + rng.range(1.5, 3), 0.16, 0.006, {
      ...common,
      e0: 0.1,
      em: -0.35,
      e1: 0.6,
      bare: 0.55,
      dens: 0.8,
    });
  }
  emitClumped(P, 3600, 0.35, 0.3, 0.3);
}

function growFlaggedPine(P, N3, n1) {
  const rng = P.rng;
  const r = 0.02;
  const T = trunk(P, {
    h: 0.96,
    r,
    lean: rng.range(0.06, 0.13),
    leanAz: rng.sym(0.15),
    leanCurve: (t) => 0.4 + 1.3 * t,
    sweep: 0.35,
    kinks: [{ t: rng.range(0.4, 0.6), a: 0.025, az: rng.range(1, 2) * (rng.chance(0.5) ? 1 : -1), w: 0.04, rec: 0.5 }],
    wob: 0.01,
    taper: 0.8,
    n: 26,
  });
  roots(P, r, 6, 1.1);
  deadStubs(P, T, 0.06, 0.22, 9, 0.08, 0.004);
  const st = {
    len: 0.035,
    w: 0.27,
    spread: 0.8,
    lift: 0.18,
    mode: 'radial',
    tip: 1.5,
    bias: 1.3,
    jitter: 0.17,
    wind: 0.45,
    tuft: 4,
    crisp: 1,
  };
  let rot = rng() * TAU;
  const count = 44;
  let sinceLive = 0;
  const cb = rng.range(0.18, 0.34),
    reachK = rng.range(0.85, 1.15),
    gapF = rng.range(0.25, 0.7),
    gapH = rng.range(0.03, 0.08),
    droopK = rng.range(-0.15, 0.15);
  for (let i = 0; i < count; i++) {
    const f = clamp((i + rng()) / count, 0, 0.99);
    const t = mix(cb, 0.975, f);
    const q = T.at(t);
    rot += GOLD + rng.sym(0.5);
    let az = wrap(rot);
    if (sinceLive >= 2) az = rng.sym(1.1);
    const down = Math.cos(az);
    const coh = N3(Math.cos(az) + 2, f * 6, Math.sin(az) + 2);
    const exposure = f * 0.6;
    const prof = Math.pow(Math.sin(Math.PI * (0.25 + 0.75 * f)), 0.8);
    const inGap = Math.abs(f - gapF) < gapH;
    if (inGap || (sinceLive < 2 && (down < -0.35 + exposure * 0.6 || coh + n1(f * 5) * 0.6 < -0.7))) {
      sinceLive++;
      const L = rng.chance(0.25) ? rng.range(0.06, 0.11) : rng.range(0.02, 0.05);
      const D = limb(P, q.p, {
        az,
        e0: rng.range(-0.1, 0.4),
        em: 0,
        e1: rng.range(-0.2, 0.5),
        len: L * (1 - f * 0.5),
        n: 3,
        r0: Math.min(q.r * 0.5, 0.004),
        r1: 0.001,
        wob: 0.2,
        wind: 0.5,
        prio: 8,
      });
      if (L > 0.06) deadTwigs(P, D, 1, 2, 0.45, {});
      continue;
    }
    sinceLive = 0;
    const L =
      (0.05 + 0.17 * reachK * prof) * (0.55 + 0.45 * smooth(-0.4, 1, down)) * (1 + 0.25 * coh) * rng.range(0.75, 1.2);
    const e0 = mix(0.15, 0.6, f) + rng.sym(0.25);
    pineLimb(P, q.p, az, L, clamp(0.0015 + L * 0.03, 0.0015, q.r * 0.6), {
      e0,
      em: mix(-0.2, 0.15, f) + droopK + rng.sym(0.25),
      e1: mix(0.2, 0.35, f) + droopK + rng.sym(0.3),
      tm: rng.range(0.35, 0.65),
      style: st,
      bare: mix(0.15, 0.05, f) * rng.range(0.3, 1.5),
      sec: 0.55,
      wind: 1.3 + f,
      gap: 0.022,
      tgap: 0.018,
      tlen: 0.026,
      up2: 0.35,
      leafFrom: 0.3,
      mainFrom: rng.range(0.3, 0.6),
      clumps: 2,
      clumpW: 0.15,
      wob: 0.16,
      dens: rng.range(0.7, 1.3),
    });
  }
  for (let i = 0; i < 16; i++) {
    const f = rng();
    P.newClump();
    if (Math.abs(f - gapF) < gapH) continue;
    const q = T.at(mix(cb, 0.97, f));
    const E = limb(P, q.p, {
      az: rng.sym(1.4),
      e0: rng.range(0, 0.5),
      e1: 0.4,
      len: rng.range(0.03, 0.07),
      n: 2,
      r0: 0.0015,
      r1: 0.0006,
      wob: 0.2,
      wind: 1,
      prio: 3,
    });
    P.site(E, 0.2, 1, 1.2, st);
  }
  P.newClump();
  P.site(T, 0.85, 1, 2.5, st);
  emitClumped(P, 3000, 0.3, 0.35, 0.27);
}

function growYoung(P, v) {
  const rng = P.rng;
  const lodge = v === 1;
  const N3 = noise3(rng),
    n1 = noise1(rng);
  const r = lodge ? 0.0095 : 0.014;
  const R = lodge ? 0.11 : 0.23;
  const T = trunk(P, {
    h: 0.965,
    r,
    lean: rng.range(0.01, 0.03),
    kinks: randKinks(rng, 1, lodge ? 0.01 : 0.015),
    wob: 0.004,
    taper: 0.9,
    flare: 0.3,
  });
  const asymAz = (rng.chance(0.5) ? 0 : Math.PI) + rng.sym(0.8);
  const st = lodge
    ? {
        len: 0.031,
        w: 0.25,
        spread: 0.85,
        lift: 0.18,
        mode: 'radial',
        tip: 1.4,
        bias: 1.4,
        jitter: 0.17,
        tuft: 3,
        crisp: 1,
      }
    : {
        len: 0.044,
        w: 0.27,
        spread: 0.95,
        lift: 0.25,
        mode: 'radial',
        tip: 1.6,
        bias: 1.4,
        jitter: 0.18,
        tuft: 4,
        crisp: 1,
      };
  const whorls = lodge ? 28 : 16;
  let rot = rng() * TAU;
  for (let i = 0; i < whorls; i++) {
    const f = clamp((i + rng.range(0, 0.7)) / whorls, 0, 0.99);
    const t = mix(lodge ? 0.06 : 0.05, 0.96, f);
    const prof = lodge
      ? f < 0.4
        ? mix(0.8, 1, f / 0.4)
        : Math.pow(1 - (f - 0.4) / 0.6, 0.75)
      : Math.pow(1 - f, 0.85) * mix(0.8, 1, smooth(0, 0.15, f)) + 0.03;
    rot += GOLD + rng.sym(0.3);
    const per = lodge ? rng.int(3, 5) : rng.int(4, 6);
    const vig = 1 + 0.15 * n1(f * 8);
    for (let b = 0; b < per; b++) {
      const az = rot + (b / per) * TAU + rng.sym(0.35);
      const q = T.at(clamp(t + rng.sym(0.008), 0.02, 0.99));
      const coh = N3(Math.cos(az) * 1.2 + 5, f * 6, Math.sin(az) * 1.2 + 5);
      if (rng.chance(lodge ? 0.1 : 0.06) || coh < (lodge ? -0.8 : -1.0)) {
        limb(P, q.p, {
          az,
          e0: -0.1,
          e1: -0.4,
          len: R * rng.range(0.2, 0.45),
          n: 2,
          r0: 0.002,
          r1: 0.0007,
          wob: 0.15,
          prio: 5,
        });
        continue;
      }
      const L = clamp(
        R * prof * vig * (1 + 0.18 * Math.cos(az - asymAz) + 0.2 * coh) * rng.range(0.8, 1.2),
        0.02,
        R * 1.35,
      );
      const e0 = mix(lodge ? 0.1 : 0.2, 0.85, f) + rng.sym(0.1);
      const em = mix(lodge ? -0.3 : -0.15, 0.7, f) + rng.sym(0.12);
      const e1 = mix(lodge ? 0.35 : 0.55, 1.0, f) + rng.sym(0.15);
      pineLimb(
        P,
        q.p,
        az,
        L,
        clamp(L * 0.028, 0.001, q.r * 0.5),
        lodge
          ? {
              e0,
              em,
              e1,
              style: st,
              bare: 0.2,
              sec: 0.5,
              gap: 0.022,
              tgap: 0.022,
              tlen: 0.022,
              leafFrom: 0.35,
              mainFrom: 0.5,
              up2: 0.5,
              wob: 0.1,
              n: L > 0.08 ? 4 : 3,
              clumps: 2,
              clumpW: 0.2,
            }
          : {
              e0,
              em,
              e1,
              style: st,
              bare: 0.18,
              sec: 0.5,
              gap: 0.03,
              tgap: 0.03,
              tlen: 0.04,
              minSec: 0.03,
              leafFrom: 0.35,
              mainFrom: 0.5,
              up2: 0.5,
              wob: 0.1,
              clumps: 2.4,
              clumpW: 0.2,
            },
      );
    }
  }
  P.newClump();
  P.site(T, 0.88, 1, 2.5, st);
  const tip = T.at(1).p;
  P.shoot(tip, 0, 1, 0, st.len, st.len * 0.25);
  emitClumped(P, lodge ? 2700 : 2600, 0.3, 0.4, lodge ? 0.17 : 0.17);
}

function growKrummholz(P) {
  const rng = P.rng;
  const N3 = noise3(rng);
  const st = {
    len: 0.064,
    w: 0.32,
    spread: 1.0,
    lift: 0.22,
    mode: 'radial',
    tip: 1.5,
    bias: 1.2,
    jitter: 0.25,
    wind: 0.5,
    crisp: 0.8,
  };
  const skirt = { ...st, lift: 0.05, spread: 1.2 };
  const X0 = -0.5,
    X1 = 1.25,
    ZW = 0.65,
    HM = 0.58;
  const cx = (X0 + X1) / 2,
    hx = (X1 - X0) / 2;
  const foot = (x, z) => {
    const a = (x - cx) / hx,
      b = z / (ZW * (0.75 + 0.35 * smooth(X0, X1, x)));
    return Math.hypot(a, b) + 0.18 * N3(x * 2.5 + 3, 7, z * 2.5 + 3);
  };
  const shear = (x, z) => {
    const ramp = mix(0.18, HM, smooth(X0, 0.7, x));
    const edge = 1 - smooth(0.55, 1.05, foot(x, z));
    return Math.max(0.06, ramp * (0.25 + 0.75 * edge) * mix(1, 0.7, smooth(0.8, X1, x)) + 0.07 * N3(x * 4, 2, z * 4));
  };
  const stems = [];
  const nst = 11;
  for (let i = 0; i < nst; i++) {
    const az = i < 7 ? mix(-1.3, 1.3, i / 6) + rng.sym(0.15) : Math.PI + mix(-1.4, 1.4, (i - 7) / 3) + rng.sym(0.2);
    const down = Math.cos(az);
    const L = down > 0 ? mix(0.55, 1.1, down) * rng.range(0.85, 1.05) : rng.range(0.35, 0.5);
    const B = limb(P, [rng.sym(0.04), 0.0, rng.sym(0.04)], {
      az,
      e0: 0.25,
      em: 0.0,
      e1: 0.1,
      tm: 0.2,
      len: L,
      n: 8,
      r0: rng.range(0.022, 0.03),
      r1: 0.007,
      wob: 0.16,
      wind: down > 0 ? 0.5 : 0,
      floor: 0.015,
      ceil: 0.06,
      prio: 30,
    });
    stems.push(B);
  }
  for (const B of stems) {
    const ns = Math.round(B.len / 0.075);
    for (let s = 0; s < ns; s++) {
      const u = clamp((s + rng()) / ns, 0.03, 1);
      const c = sample(B, u);
      const [caz] = azel(c.d);
      const az = caz + (s & 1 ? 1 : -1) * rng.range(0.3, 1.6);
      const reach = rng.range(0.12, 0.3) * (1 - 0.6 * smooth(0.6, 1.0, foot(c.p[0], c.p[2])));
      const tx = c.p[0] + Math.cos(az) * reach,
        tz = c.p[2] + Math.sin(az) * reach;
      const h = Math.max(0.08, shear(tx, tz) - c.p[1]);
      const dead = c.p[0] < -0.3 && rng.chance(0.2);
      const C = limb(P, c.p, {
        az,
        e0: rng.range(0.3, 0.9),
        em: rng.range(0.7, 1.2),
        e1: rng.range(0.2, 0.6),
        len: Math.hypot(h, reach) * 1.05,
        n: 3,
        r0: Math.max(0.005, c.r * 0.4),
        r1: 0.003,
        wob: 0.18,
        wind: 0.9,
        ceilFn: shear,
        floor: 0.03,
        prio: 10,
      });
      if (dead) {
        deadTwigs(P, C, 1, 2, 0.5, { minL: 0.05, rmin: 0.003 });
        continue;
      }
      P.site(C, 0.0, 1, 1, st);
      const G = limb(P, c.p, {
        az: az + rng.sym(0.8),
        e0: 0.05,
        e1: 0.25,
        len: rng.range(0.1, 0.2),
        n: 1,
        r0: 0.005,
        r1: 0.003,
        wob: 0.1,
        wind: 0.5,
        floor: 0.02,
        prio: 2,
      });
      P.site(G, 0, 1, 1.6, skirt);
      const nt = 3 + Math.floor(h * 6);
      for (let k = 0; k < nt; k++) {
        const e = sample(C, rng.range(0.05, 1));
        const D = limb(P, e.p, {
          az: az + rng.sym(1.8),
          e0: rng.range(-0.1, 0.7),
          e1: rng.range(0.1, 0.6),
          len: rng.range(0.08, 0.18),
          n: 1,
          r0: 0.004,
          r1: 0.003,
          wob: 0.1,
          wind: 0.6,
          ceilFn: shear,
          floor: 0.03,
          prio: 1,
        });
        P.site(D, 0, 1, 1.3, st);
      }
    }
  }
  const nflag = rng.int(2, 3);
  const fst = { ...st, len: 0.055, wind: 0.6 };
  for (let m = 0; m < nflag; m++) {
    const src = sample(stems[[3, 2, 4][m]], [0.45, 0.62, 0.7][m] + rng.sym(0.05));
    const fh = [0.97, 0.82, 0.74][m] * (m ? rng.range(0.93, 1.07) : 1);
    const F = limb(P, src.p, {
      az: rng.sym(0.4),
      e0: 1.3,
      em: 1.45,
      e1: 1.15,
      len: fh - src.p[1] + 0.02,
      n: 8,
      r0: 0.02,
      r1: 0.005,
      wob: 0.1,
      prio: 30,
    });
    const nb = m ? 12 : 18;
    const gapU = rng.range(0.6, 0.75);
    for (let i = 0; i < nb; i++) {
      const u = mix(0.4, 0.98, (i + rng()) / nb),
        c = sample(F, u);
      if (Math.abs(u - gapU) < 0.04 || rng.chance(0.12)) {
        if (rng.chance(0.6))
          limb(P, c.p, {
            az: Math.PI + rng.sym(1.2),
            e0: rng.range(0, 0.5),
            e1: rng.range(-0.2, 0.4),
            len: rng.range(0.04, 0.09),
            n: 2,
            r0: 0.006,
            r1: 0.003,
            wob: 0.25,
            prio: 8,
          });
        continue;
      }
      const low = c.p[1] < shear(c.p[0], c.p[2]) + 0.03;
      const L = (0.26 * (1.3 - u) + 0.04) * rng.range(0.6, 1.25);
      const B = limb(P, c.p, {
        az: rng.sym(low ? 2.6 : 1.3),
        e0: rng.range(0.1, 0.6),
        em: rng.range(-0.2, 0.2),
        e1: rng.range(0.1, 0.6),
        len: L,
        n: 3,
        r0: 0.008,
        r1: 0.003,
        wob: 0.2,
        wind: low ? 0.4 : 1.2,
        prio: 10,
      });
      P.site(B, 0.1, 1, 1.1, fst);
      for (let k = 0; k < 3; k++) {
        const e = sample(B, rng.range(0.25, 0.85));
        const D = limb(P, e.p, {
          az: rng.sym(1.4),
          e0: rng.range(-0.1, 0.5),
          e1: 0.4,
          len: L * rng.range(0.35, 0.6),
          n: 1,
          r0: 0.004,
          r1: 0.003,
          prio: 2,
        });
        P.site(D, 0, 1, 1.1, fst);
      }
    }
    P.site(F, 0.7, 1, 1.5, fst);
  }
  emitFoliage(P, 4000, 0.3, 0.3);
}

function splinters(P, p, d, r, count, len) {
  const rng = P.rng;
  const az0 = azel(d)[0];
  let sx = -d[2],
    sz = d[0];
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl;
  sz /= sl;
  if (Math.hypot(d[0], d[2]) < 1e-3) {
    sx = 1;
    sz = 0;
  }
  const ux = -sz * d[1],
    uy = sz * d[0] - sx * d[2],
    uz = sx * d[1];
  const bias = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rng.sym(0.4),
      o = r * rng.range(0.3, 0.72);
    const ca = Math.cos(a) * o,
      cb = Math.sin(a) * o;
    const s = [p[0] + sx * ca + ux * cb - d[0] * r, p[1] + uy * cb - d[1] * r, p[2] + sz * ca + uz * cb - d[2] * r];
    const L = r + len * (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(a - bias), 2)) * rng.range(0.5, 1.2);
    const dd = norm(
      d[0] + ((sx * ca + ux * cb) / r) * 0.08 + rng.sym(0.06),
      d[1] + ((uy * cb) / r) * 0.08,
      d[2] + ((sz * ca + uz * cb) / r) * 0.08 + rng.sym(0.06),
    );
    const [az, el] = azel(dd);
    limb(P, s, {
      az: el > 1.5 ? az0 : az,
      e0: Math.min(el, 1.55),
      e1: Math.min(el, 1.55) - 0.03,
      len: L,
      n: 2,
      r0: r * rng.range(0.25, 0.4),
      r1: r * 0.04,
      wob: 0.05,
      prio: 30,
    });
  }
}

function deadTwigs(P, ax, depth, count, scale, o) {
  const rng = P.rng;
  const rmin = o.rmin || 0.0006,
    minL = o.minL || 0.008;
  for (let i = 0; i < count; i++) {
    const u = mix(o.from || 0.3, 0.95, (i + rng()) / count);
    const c = sample(ax, u);
    const [az, el] = azel(c.d);
    const L = ax.len * scale * (1.2 - u * 0.7) * rng.range(0.6, 1.3);
    if (L < minL) continue;
    const e = el + rng.range(-0.3, 0.35) + (o.lift || 0);
    const C = limb(P, c.p, {
      az: az + (i & 1 ? 1 : -1) * rng.range(0.4, 1.15),
      e0: e,
      em: e - (o.sag === undefined ? 0.15 : o.sag),
      e1: e + (o.up === undefined ? 0.35 : o.up) * rng.range(0.3, 1.3),
      len: L,
      n: depth > 1 ? 3 : o.n1 || 2,
      r0: Math.max(rmin * 1.3, c.r * 0.6),
      r1: rmin,
      wob: 0.18,
      prio: depth + L,
    });
    if (depth > 1) deadTwigs(P, C, depth - 1, o.sub || Math.max(1, Math.round(count * 0.6)), 0.55, o);
  }
}

function growSnag(P, v) {
  const rng = P.rng;
  const N3 = noise3(rng);
  if (v === 0) {
    const r = 0.018;
    const T = trunk(P, {
      h: 0.95,
      r,
      lean: rng.range(0.02, 0.05),
      kinks: randKinks(rng, 2, 0.015),
      wob: 0.005,
      taper: 0.8,
      top: 0.2,
      n: 32,
      rfn: (t) => 1 - 0.12 * Math.exp(-(((t - 0.08) / 0.05) ** 2)),
    });
    roots(P, r, 6, 1);
    const tip = T.at(1);
    splinters(P, tip.p, tip.d, tip.r, 5, 0.05);
    if (rng.chance(0.6)) {
      const q = T.at(rng.range(0.6, 0.75));
      const F = limb(P, q.p, {
        az: rng() * TAU,
        e0: 0.9,
        em: 1.3,
        e1: 1.45,
        tm: 0.4,
        len: rng.range(0.12, 0.2),
        n: 6,
        r0: q.r * 0.6,
        r1: q.r * 0.25,
        wob: 0.08,
        prio: 30,
      });
      for (let k = 0; k < 6; k++) {
        const c = sample(F, rng.range(0.3, 0.95));
        limb(P, c.p, {
          az: rng() * TAU,
          e0: 0.3,
          e1: 0.4,
          len: rng.range(0.015, 0.05),
          n: 2,
          r0: c.r * 0.5,
          r1: c.r * 0.25,
          wob: 0.15,
          prio: 10,
        });
      }
    }
    let rot = rng() * TAU;
    const asymAz = rng() * TAU;
    for (let i = 0; i < 30; i++) {
      const f = clamp((i + rng() * 0.8) / 30, 0, 1),
        t = mix(0.12, 0.97, f);
      const per = rng.int(2, 5);
      rot += GOLD;
      for (let b = 0; b < per; b++) {
        const az = rot + (b / per) * TAU + rng.sym(0.5);
        const coh = N3(Math.cos(az) + 3, f * 6, Math.sin(az) + 3);
        if (rng.chance(0.25) || coh < -0.6) continue;
        const q = T.at(clamp(t + rng.sym(0.008), 0, 0.99));
        const full = 0.17 * Math.pow(Math.sin(Math.PI * (0.15 + 0.8 * f)), 0.8) * (1 + 0.3 * Math.cos(az - asymAz));
        const longOne = rng.chance(0.28 + 0.2 * coh) && f > 0.15;
        const keep = longOne ? rng.range(0.65, 1.05) : rng.range(0.12, 0.45);
        const L = Math.max(0.014, full * keep * mix(0.5, 1, smooth(0, 0.3, f)));
        const r0 = clamp(0.0015 + full * 0.034, 0.0018, q.r * 0.6);
        const e = mix(-0.25, 0.55, f) + rng.sym(0.2);
        const B = limb(P, q.p, {
          az,
          e0: e + 0.1,
          em: e - 0.25,
          e1: e + (longOne ? 0.35 : -0.1),
          len: L,
          n: longOne ? 6 : 2,
          r0,
          r1: r0 * (longOne ? 0.25 : 0.55),
          wob: 0.13,
          prio: 10,
        });
        if (longOne) {
          const k = rng.int(2, 5);
          for (let m = 0; m < k; m++) {
            const c = sample(B, rng.range(0.35, 0.92));
            const [caz, cel] = azel(c.d);
            const C = limb(P, c.p, {
              az: caz + (m & 1 ? 1 : -1) * rng.range(0.5, 1.2),
              e0: cel + rng.sym(0.3),
              e1: cel + rng.range(0, 0.6),
              len: rng.range(0.015, 0.06),
              n: 3,
              r0: c.r * 0.65,
              r1: c.r * 0.3,
              wob: 0.2,
              prio: 5,
            });
            if (rng.chance(0.4)) deadTwigs(P, C, 1, 1, 0.6, { rmin: 0.0008 });
          }
        }
      }
    }
  } else if (v === 1) {
    const r = 0.0155;
    const T = trunk(P, {
      h: 1,
      r,
      lean: rng.range(0.015, 0.04),
      kinks: randKinks(rng, 2, 0.012),
      wob: 0.005,
      taper: 0.85,
      top: 0.05,
      n: 28,
    });
    roots(P, r, 6, 0.9);
    deadStubs(P, T, 0.06, 0.25, 12, 0.08, 0.003);
    const asymAz = (rng.chance(0.5) ? 0 : Math.PI) + rng.sym(0.7);
    let rot = rng() * TAU;
    const limbs = [];
    for (let i = 0; i < 22; i++) {
      const f = clamp((i + rng() * 0.8) / 22, 0, 0.99),
        t = mix(0.22, 0.975, f);
      const per = rng.int(3, 4);
      rot += GOLD;
      for (let b = 0; b < per; b++) {
        const az = rot + (b / per) * TAU + rng.sym(0.45);
        const coh = N3(Math.cos(az) + 3, f * 5, Math.sin(az) + 3);
        if (rng.chance(0.12) || coh < -0.75 || (Math.cos(az - asymAz) < -0.5 && rng.chance(0.45))) continue;
        const q = T.at(clamp(t + rng.sym(0.008), 0, 0.99));
        const prof = Math.pow(Math.sin(Math.PI * (0.28 + 0.72 * f)), 0.85);
        let L = Math.max(0.025, 0.15 * prof * (1 + 0.28 * Math.cos(az - asymAz) + 0.2 * coh) * rng.range(0.75, 1.2));
        const broken = rng.chance(0.1);
        if (broken) L *= 0.45;
        const e0 = mix(0.05, 0.8, f * f) + rng.sym(0.15);
        const B = limb(P, q.p, {
          az,
          e0,
          em: e0 - mix(0.5, 0.15, f),
          e1: e0 + mix(0.1, 0.3, f) + rng.sym(0.2),
          len: L,
          n: L > 0.08 ? 6 : 3,
          r0: clamp(0.0012 + L * 0.034, 0.0014, q.r * 0.6),
          r1: broken ? 0.0018 : 0.0009,
          wob: 0.12,
          bend: rng.sym(0.4),
          prio: 20,
        });
        if (!broken) limbs.push(B);
      }
    }
    const tot = limbs.reduce((a, l) => a + l.len, 0);
    const per = (MAX_WOOD - P.nSeg - 60) / tot / 9;
    for (const B of limbs) {
      const cnt = Math.floor(B.len * per + rng());
      deadTwigs(P, B, 2, cnt, 0.5, { sub: 3, up: 0.4, sag: 0.2, rmin: 0.0009, from: 0.25 });
    }
  } else {
    const r = 0.034;
    const leanAz = rng.sym(0.4) + (rng.chance(0.5) ? 0 : Math.PI);
    const T = trunk(P, {
      h: 0.82,
      r,
      lean: rng.range(0.3, 0.4),
      leanAz,
      leanCurve: (t) => 0.7 + 0.6 * t,
      kinks: randKinks(rng, 1, 0.03, 0.3, 0.7),
      wob: 0.012,
      taper: 0.8,
      top: 0.62,
      n: 22,
      flare: 0.55,
    });
    roots(P, r, 7, 1.3);
    const tip = T.at(1);
    const [az, el] = azel(tip.d);
    splinters(P, tip.p, tip.d, tip.r, 14, 0.13);
    const back = [-Math.cos(az), -Math.sin(az)];
    const s0 = [tip.p[0] + back[0] * tip.r * 0.55, tip.p[1] - 0.04, tip.p[2] + back[1] * tip.r * 0.55];
    limb(P, s0, {
      az,
      e0: el + 0.05,
      e1: el - 0.08,
      len: 0.17,
      n: 5,
      r0: tip.r * 0.55,
      r1: 0.004,
      wob: 0.08,
      taper: 0.8,
      prio: 40,
    });
    limb(P, [s0[0] - back[1] * tip.r * 0.4, s0[1], s0[2] + back[0] * tip.r * 0.4], {
      az: az + 0.2,
      e0: el,
      e1: el - 0.1,
      len: 0.15,
      n: 3,
      r0: tip.r * 0.35,
      r1: 0.0015,
      wob: 0.06,
      prio: 40,
    });
    for (let i = 0; i < 2; i++) {
      const a = rng() * TAU,
        q = T.at(rng.range(0.95, 0.99));
      limb(P, [q.p[0] + Math.cos(a) * q.r * 0.8, q.p[1], q.p[2] + Math.sin(a) * q.r * 0.8], {
        az: a,
        e0: -1.2,
        e1: -1.4,
        len: rng.range(0.05, 0.09),
        n: 3,
        r0: 0.005,
        r1: 0.0015,
        wob: 0.1,
        prio: 20,
      });
    }
    let rot = rng() * TAU;
    for (let i = 0; i < 13; i++) {
      const f = i / 13,
        t = mix(0.25, 0.93, f + rng() * 0.05);
      rot += GOLD;
      const per = rng.int(2, 4);
      for (let b = 0; b < per; b++) {
        if (rng.chance(0.3)) continue;
        const q = T.at(t + rng.sym(0.02));
        const a = rot + (b / per) * TAU + rng.sym(0.5);
        const tilt = -Math.cos(a - leanAz) * 0.35;
        const longOne = rng.chance(0.35) && f > 0.2;
        const L = longOne ? rng.range(0.18, 0.34) : rng.range(0.04, 0.13);
        const r0 = rng.range(0.006, 0.011) * (longOne ? 1.1 : 0.8);
        const e = tilt + rng.range(-0.15, 0.3);
        const B = limb(P, q.p, {
          az: a,
          e0: e,
          em: e - 0.3,
          e1: e + (longOne ? 0.3 : -0.2),
          len: L,
          n: longOne ? 6 : 2,
          r0,
          r1: longOne ? 0.0015 : r0 * 0.55,
          wob: 0.14,
          prio: 10,
        });
        if (longOne) deadTwigs(P, B, 2, 4, 0.45, { sub: 2, rmin: 0.0012, minL: 0.02 });
      }
    }
  }
}

function growScrub(P) {
  const rng = P.rng;
  const N3 = noise3(rng);
  const st = {
    len: 0.055,
    w: 0.34,
    spread: 1.05,
    lift: 0.3,
    mode: 'radial',
    tip: 1.5,
    bias: 1.5,
    jitter: 0.25,
    crisp: 0.8,
  };
  const broom = { len: 0.065, w: 0.12, spread: 0.35, lift: 0.4, mode: 'radial', tip: 1, jitter: 0.15 };
  const cushion = (p, az, el, size, r) => {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = az + (i / n) * TAU + rng.sym(0.4);
      const C = limb(P, p, {
        az: a,
        e0: el + rng.range(-0.5, 0.3),
        e1: rng.range(0.3, 1.1),
        len: size * rng.range(0.6, 1.2),
        n: 2,
        r0: r,
        r1: 0.002,
        wob: 0.2,
        prio: 3,
      });
      P.site(C, 0.25, 1, 1, st);
      for (let k = 0; k < 2; k++) {
        const e = sample(C, rng.range(0.4, 0.8));
        const D = limb(P, e.p, {
          az: a + rng.sym(1.3),
          e0: rng.range(0, 0.8),
          e1: 0.9,
          len: size * 0.5,
          n: 1,
          r0: 0.003,
          r1: 0.002,
          prio: 1,
        });
        P.site(D, 0.1, 1, 1.2, st);
      }
    }
  };
  const nst = 11;
  const a0 = rng() * TAU;
  for (let i = 0; i < nst; i++) {
    const az = a0 + i * GOLD + rng.sym(0.3);
    const central = i < 2;
    const e0 = central ? rng.range(1.2, 1.45) : rng.range(0.35, 1.1);
    const L = central ? rng.range(0.5, 0.6) : rng.range(0.35, 0.52) * mix(0.85, 1.05, smooth(0.35, 1.1, e0));
    const B = limb(P, [Math.cos(az) * 0.03, 0, Math.sin(az) * 0.03], {
      az,
      e0,
      em: e0 + rng.sym(0.3),
      e1: e0 + 0.3,
      len: L,
      n: 7,
      r0: rng.range(0.015, 0.022),
      r1: 0.007,
      wob: 0.28,
      bend: rng.sym(1.2),
      prio: 30,
    });
    const dead = i === 5;
    const nf = rng.int(3, 4);
    for (let k = 0; k < nf; k++) {
      const c = sample(B, k === nf - 1 ? 1 : mix(0.3, 0.9, (k + rng()) / (nf - 1)));
      const [caz, cel] = azel(c.d);
      const a2 = caz + (k === nf - 1 ? rng.sym(0.4) : (k & 1 ? 1 : -1) * rng.range(0.5, 1.3));
      const C = limb(P, c.p, {
        az: a2,
        e0: cel + rng.range(-0.3, 0.3),
        em: cel,
        e1: rng.range(0.6, 1.2),
        len: rng.range(0.15, 0.3),
        n: 4,
        r0: c.r * 0.75,
        r1: 0.004,
        wob: 0.28,
        prio: 15,
      });
      if (dead || N3(c.p[0] * 3, c.p[1] * 3, c.p[2] * 3) < -0.9) {
        deadTwigs(P, C, 2, 3, 0.6, { sub: 2, rmin: 0.002, minL: 0.03 });
        continue;
      }
      const e = sample(C, 1),
        [eaz, eel] = azel(e.d);
      cushion(e.p, eaz, eel, rng.range(0.14, 0.2), 0.004);
      P.site(C, 0.4, 1, 0.8, st);
      if (rng.chance(0.6)) {
        const m = sample(C, 0.5);
        cushion(m.p, eaz + 1.5, 0.4, 0.12, 0.003);
      }
    }
  }
  const baz = rng() * TAU,
    bx = Math.cos(baz) * 0.06,
    bz = Math.sin(baz) * 0.06;
  for (let i = 0; i < 5; i++) {
    const az = baz + rng.sym(0.9);
    const B = limb(P, [bx, 0, bz], {
      az,
      e0: rng.range(0.8, 1.3),
      e1: 1.1,
      len: rng.range(0.3, 0.45),
      n: 3,
      r0: 0.01,
      r1: 0.006,
      wob: 0.1,
      prio: 15,
    });
    for (let k = 0; k < 8; k++) {
      const c = sample(B, rng.range(0.4, 1));
      const C = limb(P, c.p, {
        az: az + rng.sym(1.5),
        e0: rng.range(0.9, 1.45),
        em: 1.1,
        e1: rng.range(0.2, 1.0),
        len: rng.range(0.3, 0.55),
        n: 4,
        r0: 0.004,
        r1: 0.002,
        wob: 0.08,
        prio: 4,
      });
      P.site(C, 0.3, 1, 0.3, broom);
    }
  }
  emitFoliage(P, 3600, 0.35, 0.3);
}

function growSaplings(P) {
  const rng = P.rng;
  const cfg = {
    e0: 0.1,
    droop: 0.2,
    tipUp: 0.4,
    len: 0.058,
    w: 0.26,
    lift: 0.05,
    hang: 0.25,
    hangP: 0.2,
    secGap: 0.05,
    sec: 0.55,
    secDrop: 0.2,
    coarse: true,
  };
  const n = rng.int(5, 7);
  const a0 = rng() * TAU;
  const hs = [0.95, 0.72, 0.6, 0.5, 0.42, 0.36, 0.3];
  for (let i = 0; i < n; i++) {
    const h = i === 0 ? 0.95 : hs[i] * rng.range(0.85, 1.15);
    const a = a0 + i * GOLD + rng.sym(0.4);
    const d = i === 0 ? 0 : rng.range(0.24, 0.44);
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    const T = trunk(P, {
      base: [x, 0, z],
      h,
      r: 0.018 * h + 0.005,
      lean: i === 0 ? 0.03 : rng.range(0.08, 0.2),
      leanAz: a,
      kinks: randKinks(rng, 1, 0.02),
      n: 8,
      flare: 0.3,
      wob: 0.01,
    });
    const wh = Math.round(4 + h * 7);
    const c2 = { ...cfg, len: cfg.len * mix(0.75, 1, h) };
    for (let w = 0; w < wh; w++) {
      const f = (w + rng() * 0.6) / wh,
        q = T.at(mix(0.1, 0.95, f));
      const per = rng.int(4, 5);
      for (let b = 0; b < per; b++) {
        if (rng.chance(0.1)) continue;
        const az = (b / per) * TAU + w * GOLD + rng.sym(0.3);
        const outward = i === 0 ? 1 : 1 + 0.25 * Math.cos(az - a);
        const L = Math.max(0.03, (0.3 * h + 0.03) * Math.pow(1 - f, 0.85) * outward * rng.range(0.75, 1.2));
        firBough(P, q.p, az, L, (1 - f) * 0.8, c2, q.r * 0.5);
      }
    }
    P.site(T, 0.85, 1, 1.5, { len: c2.len, w: 0.3, spread: 0.8, lift: 0.6, mode: 'radial', tip: 1, jitter: 0.2 });
  }
  for (const ax of P.axes) if (ax.prio < 1e8) ax.radii = ax.radii.map((r) => Math.max(r * 1.6, 0.0015));
  emitFoliage(P, 3700, 0.25, 0.45);
}

function growGrass(P) {
  const rng = P.rng;
  const heather = { len: 0.055, w: 0.4, spread: 0.9, lift: 0.45, mode: 'radial', tip: 1.5, bias: 1.3, jitter: 0.35 };
  const a0 = rng() * TAU;
  const items = [[0, 0, 1.0, 0]];
  const kinds = [1, 0, 1, 0, 1, 0];
  for (let i = 0; i < kinds.length; i++) {
    const a = a0 + i * GOLD + rng.sym(0.3),
      d = rng.range(0.4, 0.68);
    items.push([Math.cos(a) * d, Math.sin(a) * d, rng.range(0.5, 0.8), kinds[i]]);
  }
  for (const [x, z, h, kind] of items) {
    if (kind === 0) {
      const nb = Math.round(30 + 45 * h);
      const lean = rng() * TAU;
      for (let i = 0; i < nb; i++) {
        const az = rng() * TAU,
          o = Math.sqrt(rng()) * 0.08 * (0.6 + h * 0.5);
        const outer = o / 0.09;
        const e0 = mix(1.5, 0.8, clamp(outer, 0, 1)) + rng.sym(0.15);
        const L = h * rng.range(0.5, 1.05) * mix(1, 0.85, clamp(outer, 0, 1));
        const arch = rng.range(0.5, 1.6) * (0.6 + outer * 0.5);
        const nk = Math.max(4, Math.round(L / 0.062));
        const B = limb(P, [x + Math.cos(az) * o, 0.004, z + Math.sin(az) * o], {
          az: az + 0.3 * Math.sin(lean - az),
          e0,
          em: e0 - arch * 0.35,
          e1: e0 - arch,
          tm: 0.5,
          len: L,
          n: nk,
          r0: 0.004,
          r1: 0.0015,
          wob: 0.04,
          prio: 0.5,
        });
        B.ghost = true;
        const bw = rng.range(0.008, 0.013);
        for (let k = 0; k < nk; k++) {
          const p = B.pts[k],
            q = B.pts[k + 1],
            u = k / nk;
          const sl = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          P.shoot(p, q[0] - p[0], q[1] - p[1], q[2] - p[2], sl * 1.15, bw * (1 - 0.65 * u));
        }
      }
      const nc = Math.round(2 + 5 * h);
      for (let i = 0; i < nc; i++) {
        const az = rng() * TAU;
        const C = limb(P, [x + rng.sym(0.04), 0, z + rng.sym(0.04)], {
          az,
          e0: rng.range(1.25, 1.52),
          em: 1.3,
          e1: rng.range(0.6, 1.2),
          len: h * rng.range(0.85, 1.05),
          n: 5,
          r0: 0.0035,
          r1: 0.002,
          wob: 0.04,
          prio: 10,
        });
        for (let k = 0; k < 3; k++) {
          const c = sample(C, 0.86 + k * 0.05);
          P.shoot(c.p, c.d[0] + rng.sym(0.15), c.d[1] + rng.sym(0.1), c.d[2] + rng.sym(0.15), 0.05, 0.008);
        }
      }
    } else {
      const ns = 20;
      for (let i = 0; i < ns; i++) {
        const az = i * GOLD + rng.sym(0.3),
          rad = Math.sqrt((i + 0.5) / ns);
        const e0 = mix(1.45, 0.25, rad);
        const B = limb(P, [x + Math.cos(az) * 0.04 * rad, 0, z + Math.sin(az) * 0.04 * rad], {
          az,
          e0,
          em: e0 + 0.2,
          e1: Math.min(1.5, e0 + 0.6),
          len: h * rng.range(0.55, 0.75),
          n: 4,
          r0: 0.009,
          r1: 0.003,
          wob: 0.15,
          prio: 10,
        });
        P.site(B, 0.15, 1, 1, heather);
        for (let k = 0; k < 5; k++) {
          const c = sample(B, rng.range(0.25, 0.95));
          const C = limb(P, c.p, {
            az: az + rng.sym(1.4),
            e0: rng.range(0.5, 1.2),
            e1: 1.3,
            len: h * rng.range(0.2, 0.35),
            n: 2,
            r0: 0.004,
            r1: 0.0025,
            wob: 0.15,
            prio: 3,
          });
          P.site(C, 0.1, 1, 1.3, heather);
        }
      }
    }
  }
  P.axes = P.axes.filter((a) => !a.ghost);
  P.nSeg = P.axes.reduce((s, a) => s + a.pts.length - 1, 0);
  emitFoliage(P, Math.min(MAX_LEAF, P.nLeaf + 2000), 0.2, 0.5);
}

export function grow(index, seed = 0) {
  const i = ((Math.floor(Number(index) || 0) % SPECIES.length) + SPECIES.length) % SPECIES.length;
  const sp = SPECIES[i];
  const P = new Plant(makeRng(hashSeed(i, seed)));
  if (i < 3) growFir(P, i);
  else if (i < 7) growPine(P, i - 3);
  else if (i < 9) growYoung(P, i - 7);
  else if (i === 9) growKrummholz(P);
  else if (i < 13) growSnag(P, i - 10);
  else if (i === 13) growScrub(P);
  else if (i === 14) growSaplings(P);
  else growGrass(P);
  const Wd = P.woodArray();
  let Ld = P.leaf;
  const nl = Ld.length / 8;
  if (nl > MAX_LEAF) {
    const out = new Array(MAX_LEAF * 8);
    for (let k = 0; k < MAX_LEAF; k++) {
      const j = Math.floor((k * nl) / MAX_LEAF) * 8;
      for (let m = 0; m < 8; m++) out[k * 8 + m] = Ld[j + m];
    }
    Ld = out;
  }
  let top = 1e-6;
  for (let k = 0; k < Wd.length; k += 4) if (Wd[k + 1] > top) top = Wd[k + 1];
  for (let k = 0; k < Ld.length; k += 8) top = Math.max(top, Ld[k + 1], Ld[k + 1] + Ld[k + 5] * Ld[k + 3]);
  if (i !== 15)
    for (let k = 0; k < Ld.length; k += 8) {
      const l = Ld[k + 3] / top,
        c = clamp(l, 0.026, 0.085);
      if (c !== l) {
        const m = c / l;
        Ld[k + 3] *= m;
        Ld[k + 7] *= m;
        if (Ld[k + 1] + Ld[k + 5] * Ld[k + 3] < 0) Ld[k + 1] = -Ld[k + 5] * Ld[k + 3];
      }
    }
  top = 1e-6;
  for (let k = 0; k < Wd.length; k += 4) if (Wd[k + 1] > top) top = Wd[k + 1];
  for (let k = 0; k < Ld.length; k += 8) top = Math.max(top, Ld[k + 1], Ld[k + 1] + Ld[k + 5] * Ld[k + 3]);
  const s = 1 / top;
  const W = new Float32Array(Wd.length),
    Lf = new Float32Array(Ld.length);
  let rad = 0;
  for (let k = 0; k < Wd.length; k += 4) {
    W[k] = Wd[k] * s;
    W[k + 1] = Wd[k + 1] * s;
    W[k + 2] = Wd[k + 2] * s;
    W[k + 3] = Wd[k + 3] * s;
    rad = Math.max(rad, Math.hypot(W[k], W[k + 2]) + W[k + 3]);
  }
  for (let k = 0; k < Ld.length; k += 8) {
    Lf[k] = Ld[k] * s;
    Lf[k + 1] = Ld[k + 1] * s;
    Lf[k + 2] = Ld[k + 2] * s;
    Lf[k + 3] = Ld[k + 3] * s;
    Lf[k + 4] = Ld[k + 4];
    Lf[k + 5] = Ld[k + 5];
    Lf[k + 6] = Ld[k + 6];
    Lf[k + 7] = Ld[k + 7] * s;
    rad = Math.max(
      rad,
      Math.hypot(Lf[k], Lf[k + 2]),
      Math.hypot(Lf[k] + Lf[k + 4] * Lf[k + 3], Lf[k + 2] + Lf[k + 6] * Lf[k + 3]),
    );
  }
  return { wood: W, leaf: Lf, height: sp.height, radius: rad };
}
