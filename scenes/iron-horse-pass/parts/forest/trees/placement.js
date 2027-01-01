//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

export const PLACEMENT_DEFAULTS = {
  stature: 20,
  maxTree: 28,
  open: 0.32,
  groupSize: 40,
  stretch: 2.6,
  density: 1.0,
  scrub: 0.3,
  scrubMax: 1400,
  spread: 14,
  air: 1,
  cluster: 1,
  grade: 0.22,
  hostScale: 0.96,
  maxSlope: 0.8,
  dead: 1.0,
  odd: 1.0,
  seed: 7,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(i, j, s) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z, s) {
  const i = Math.floor(x),
    j = Math.floor(z);
  let u = x - i,
    v = z - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v) * 2 - 1;
}
function mulberry(seed) {
  let s = (Math.imul(seed | 0, 0x2c1b3c6d) + 0x1234567) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Grid {
  constructor(x0, z0, nx, nz, c) {
    this.x0 = x0;
    this.z0 = z0;
    this.nx = nx;
    this.nz = nz;
    this.c = c;
    this.n = nx * nz;
  }
  arr(v = 0) {
    const a = new Float32Array(this.n);
    if (v) a.fill(v);
    return a;
  }
  idx(x, z) {
    const i = Math.floor((x - this.x0) / this.c),
      j = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  cx(k) {
    return this.x0 + ((k % this.nx) + 0.5) * this.c;
  }
  cz(k) {
    return this.z0 + (Math.floor(k / this.nx) + 0.5) * this.c;
  }
  at(a, x, z) {
    const nx = this.nx;
    let fx = clamp((x - this.x0) / this.c - 0.5, 0, nx - 1.001),
      fz = clamp((z - this.z0) / this.c - 0.5, 0, this.nz - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + nx] * (1 - u) + a[k + nx + 1] * u) * v;
  }
  blur(a, r) {
    //
    const { nx, nz } = this;
    let src = a;
    for (let pass = 0; pass < 2; pass++) {
      const t = new Float32Array(this.n),
        o = new Float32Array(this.n),
        w = 1 / (2 * r + 1);
      for (let j = 0; j < nz; j++) {
        let s = 0;
        const b = j * nx;
        for (let i = 0; i <= r && i < nx; i++) s += src[b + i];
        for (let i = 0; i < nx; i++) {
          t[b + i] = s * w;
          if (i + r + 1 < nx) s += src[b + i + r + 1];
          if (i - r >= 0) s -= src[b + i - r];
        }
      }
      for (let i = 0; i < nx; i++) {
        let s = 0;
        for (let j = 0; j <= r && j < nz; j++) s += t[j * nx + i];
        for (let j = 0; j < nz; j++) {
          o[j * nx + i] = s * w;
          if (j + r + 1 < nz) s += t[(j + r + 1) * nx + i];
          if (j - r >= 0) s -= t[(j - r) * nx + i];
        }
      }
      src = o;
    }
    return src;
  }
  splat(a, x, z, r, v, max) {
    const c = this.c,
      ci = (x - this.x0) / c - 0.5,
      cj = (z - this.z0) / c - 0.5,
      R = Math.ceil(r / c);
    for (let j = Math.max(0, Math.round(cj) - R); j <= Math.min(this.nz - 1, Math.round(cj) + R); j++)
      for (let i = Math.max(0, Math.round(ci) - R); i <= Math.min(this.nx - 1, Math.round(ci) + R); i++) {
        const d = Math.hypot(i - ci, j - cj) * c;
        if (d > r) continue;
        const k = j * this.nx + i,
          w = v * (1 - (d / r) ** 2);
        if (max) {
          if (w > a[k]) a[k] = w;
        } else a[k] += w;
      }
  }
}

function makeView(v) {
  const p = v.position || v.p || v.camPos,
    q = v.target || v.q,
    fov = v.fovY || v.fov || 35;
  let f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const l = Math.hypot(...f) || 1;
  f = f.map((a) => a / l);
  const hl = Math.hypot(f[0], f[2]) || 1e-6,
    r = [-f[2] / hl, 0, f[0] / hl],
    u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
  const th = Math.tan((fov * Math.PI) / 360),
    tw = th * (v.aspect || 16 / 9);
  const focus = v.focus || v.stack || v.engine || null;
  const de = focus ? Math.hypot(focus[0] - p[0], focus[2] - p[2]) : 0;
  return {
    ...v,
    p,
    f,
    r,
    u,
    th,
    tw,
    focus,
    de,
    proj(x, y, z) {
      const a = x - p[0],
        b = y - p[1],
        d = z - p[2],
        w = a * f[0] + b * f[1] + d * f[2];
      return w < 1 ? null : { x: (a * r[0] + d * r[2]) / w / tw, y: (a * u[0] + b * u[1] + d * u[2]) / w / th, w };
    },
  };
}

//
function fromHook(raw) {
  const H = raw.H && raw.H !== raw ? { ...raw.H, ...raw } : raw;
  const all0 = (raw.H || raw).views;
  const L = H.layout || H.ctx?.layout,
    e = { ...H };
  e.heightAt = H.heightAt || H.ground;
  e.ground = H.site || H.foot;
  e.minGround = H.minGround ?? 0.45;
  e.maxHeight = H.maxHeight || H.room;
  e.darkAt = H.darkAt || H.dark;
  e.newId = H.newId || H.id;
  e.wholeReach = H.wholeReach ?? true;
  e.hostCap = H.hostCap ?? true;
  e.matchHost = H.matchHost ?? true;
  //
  const clr = typeof H.gorge === 'function' ? H.gorge : () => false;
  e.rim = (x, z) => (clr(x - 14, z) || clr(x + 14, z) || clr(x, z - 14) || clr(x, z + 14) ? 10 : 1e9);
  const a00 = H.allowed;
  e.allowed = (x, z, h) => !clr(x, z) && (!a00 || a00(x, z, h));
  if (H.line) e.offLine = (x, z) => H.line(x, z).d;
  if (H.dist && H.nearR) {
    const a0 = e.allowed;
    e.allowed = (x, z, h) => H.dist(x, z) < H.nearR + 50 && (!a0 || a0(x, z, h));
  }
  if (L?.WIND && !H.wind) e.wind = [L.WIND[0], L.WIND[2] ?? 0];
  if (H.views?.[0]?.c) {
    const all = H.views,
      pick = H.shots ? H.shots.map((i) => all[i]).filter(Boolean) : all.slice(-2); //
    e.others = (all0 || all).filter((v) => !pick.some((p) => p.t0 === v.t0)).map((v) => v.c.p);
    e.views = [];
    const front = L?.trainFrontS || L?.frontS;
    for (const v of pick) {
      const c = v.c,
        q = c.q || [0, 1, 2].map((i) => c.p[i] + c.f[i] * 80);
      const base = { position: c.p, target: q, fovY: c.fov || (Math.atan(c.th) * 360) / Math.PI, shot: v.t0 };
      if (!front || !L.trackAt) {
        //
        e.views.push({ ...base, focus: [q[0], Math.min(q[1], e.heightAt(q[0], q[2]) + 1), q[2]], guessed: true });
        continue;
      }
      for (const u of [0.05, 0.35, 0.65, 0.95]) {
        const f = front(mix(v.t0, v.t1, u));
        e.views.push({
          ...base,
          focus: Array.from(L.trackAt(f - 5, 0, 0)),
          tail: Array.from(L.trackAt(f - 40, 0, 0)),
          key: u === 0.35,
        });
      }
    }
  }
  return e;
}

export function placeForest(trees, env = {}) {
  const direct = typeof env.ground === 'function' && typeof env.foot === 'function';
  if (direct || typeof env.foot === 'function' || typeof env.room === 'function' || env.H) env = fromHook(env);
  if (!trees || trees.length < 8) return trees;
  const res = grow(trees, env);
  if (res === trees) return trees;
  //
  if (env.inPlace ?? direct) {
    trees.length = 0;
    for (const t of res) trees.push(t);
    return trees;
  }
  return res;
}

function grow(trees, env) {
  const t0 = (globalThis.performance || Date).now();
  const O = { ...PLACEMENT_DEFAULTS };
  for (const k in env) if (env[k] !== undefined) O[k] = env[k];
  const rnd = typeof env.rnd === 'function' ? env.rnd : mulberry(typeof env.rnd === 'number' ? env.rnd : O.seed);
  const S = (rnd() * 1e6) | 0;
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73;
  const all = trees;
  trees = all.filter((t) => !t.skip && !t.far);
  if (trees.length < 8) return all;
  const sample = trees.find((t) => t.height !== undefined || t.h !== undefined) || trees[0];
  const HK = env.heightKey || (sample.height !== undefined ? 'height' : 'h');
  const H = (t) => t[HK] ?? t.height ?? t.h ?? 10;
  const coniferKnown = ['fir', 'spruce', 'pine', 'conifer', 'cedar', 'hemlock'];
  const present = new Map();
  for (const t of trees) present.set(t.species, (present.get(t.species) || 0) + 1);
  const LARCH = env.species?.larch || 'larch';
  let CON = env.species?.conifer || coniferKnown.filter((s) => present.has(s));
  if (!CON.length && !present.has(LARCH)) CON = [sample.species];
  if (!CON.length) CON = ['fir'];
  const conW = CON.map((s, i) => present.get(s) || CON.length - i);
  const conSum = conW.reduce((a, b) => a + b, 0);
  const pickCon = (q) => {
    let a = q * conSum;
    for (let i = 0; i < CON.length; i++) {
      a -= conW[i];
      if (a <= 0) return CON[i];
    }
    return CON[0];
  };
  const isLive = (t) => (t.species === LARCH || CON.includes(t.species)) && t.form !== 'snag' && t.form !== 'charred';
  const isDead = (t) => t.species === 'snag' || t.form === 'snag';
  const keep0 = env.keep || ((t) => !!(t.hero || t.framing || t.species === 'log'));
  //
  const seam =
    env.dist && env.nearR
      ? (x, z) =>
          ss(env.nearR - (env.seam ?? 14), env.nearR - 5, env.dist(x, z)) >
          0.5 + 0.6 * noise(x / 16, z / 16, S + 50) + 0.15 * (hash(Math.round(x * 4), Math.round(z * 4), S) - 0.5)
      : () => false;
  const nearEye = (x, z) => !!env.others && env.others.some((p) => (x - p[0]) ** 2 + (z - p[2]) ** 2 < 50 * 50);
  //
  let fitFrom = Infinity;
  if (env.matchHost && !all.some((t) => t.fitted)) {
    let m = -1;
    const ids = [];
    for (const t of all)
      if (typeof t.id === 'number') {
        ids.push(t.id);
        if (t.id > m) m = t.id;
      }
    const s = new Set(ids.filter((i) => i > m - 1000));
    let i = m;
    while (s.has(i - 1) || s.has(i - 2) || s.has(i - 3)) i--;
    let gap = 1;
    while (gap < 500 && !s.has(i - gap)) gap++;
    if (gap >= 480 && m - i < 400 && m - i > 10) fitFrom = i;
  }
  const fitted = (t) => !!t.fitted || t.id >= fitFrom;
  const keep = (t) => keep0(t) || fitted(t) || nearEye(t.x, t.z) || seam(t.x, t.z) || fore(t.x, t.y, t.z);
  const normalForm = 'normalForm' in env ? env.normalForm : 'normal';
  const snagSp = env.snagAsSpecies ?? true;
  //
  const views = (env.views || []).filter(Boolean).map(makeView);
  for (const v of views)
    v.far = env.wholeReach ? (env.reach ?? 900) : v.focus ? v.de + (env.reach ?? 260) : (env.reach ?? 650);
  const keyViews = views.some((v) => v.key) ? views.filter((v) => v.key !== false) : views;
  let seen = env.inRegion;
  if (!seen)
    seen = views.length
      ? (t) => {
          for (const v of keyViews) {
            const g = v.proj(t.x, t.y + 6, t.z);
            if (g && g.w < v.far && Math.abs(g.x) < 1.12 && g.y > -1.35 && g.y < 1.15) return true;
          }
          return false;
        }
      : () => true;
  //
  let WV = null;
  for (const v of views) if (v.focus && (!WV || v.de > WV.de)) WV = v;
  const depthOf = (x, z) => (x - WV.p[0]) * WV.f[0] + (z - WV.p[2]) * WV.f[2];
  const fore =
    !env.matchHost || !WV
      ? () => false
      : (x, y, z) =>
          depthOf(x, z) < WV.de + (WV.guessed ? -60 : -15) ||
          (y < WV.focus[1] - 13 && depthOf(x, z) < WV.de + 70) ||
          (env.rim && depthOf(x, z) < WV.de + 80 && env.rim(x, z) < 14);
  //
  let core = () => 0,
    coreSpan = null;
  if (env.matchHost && WV && !WV.guessed) {
    const across = (x, z) => {
      const a = x - WV.p[0],
        d = z - WV.p[2],
        w = a * WV.f[0] + d * WV.f[2];
      return w < 5 ? 9 : (a * WV.r[0] + d * WV.r[2]) / w / WV.tw;
    };
    const us = [];
    for (const v of views)
      if (v.shot === WV.shot && v.focus)
        for (const P of [v.focus, v.tail || v.focus]) {
          const dx = P[0] - v.p[0],
            dz = P[2] - v.p[2],
            l = Math.hypot(dx, dz) || 1,
            u = across(P[0] + (dx / l) * 120, P[2] + (dz / l) * 120);
          if (Math.abs(u) < 1.2) us.push(u);
        }
    const fu = trees
      .filter((t) => fitted(t))
      .map((t) => across(t.x, t.z))
      .filter((u) => Math.abs(u) < 1)
      .sort((a, b) => a - b);
    us.sort((a, b) => a - b);
    let c0 = -0.33,
      c1 = 0.33;
    if (us.length) {
      c0 = clamp(us[0] - 0.06, -0.35, -0.3);
      c1 = clamp(us[us.length - 1], 0.3, 0.36);
    }
    if (fu.length > 10) c0 = Math.max(-0.37, Math.min(c0, fu[Math.floor(fu.length * 0.2)]));
    coreSpan = [c0, c1];
    core = (x, z) => {
      const u = across(x, z) + 0.07 * noise(x / 30, z / 30, S + 60);
      return depthOf(x, z) < WV.de + 40 ? 0 : ss(c0 - 0.08, c0 + 0.06, u) * ss(c1 + 0.08, c1 - 0.06, u);
    };
  }
  const coreKeep = (t) => core(t.x, t.z) > 0.5;
  const out = [],
    gone = [],
    held = [];
  for (const t of trees) {
    if (!seen(t)) {
      out.push(t);
      continue;
    }
    if (keep(t) || coreKeep(t) || !(isLive(t) || isDead(t))) {
      held.push(t);
      continue;
    }
    gone.push(t);
  }
  const lived = gone.filter(isLive);
  if (trees.length !== all.length) for (const t of all) if (t.skip || t.far) out.push(t);
  if (lived.length < 8) {
    if (env.stats) Object.assign(env.stats, { removed: 0, grown: 0, ms: 0 });
    return all;
  }
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const t of lived) {
    if (t.x < x0) x0 = t.x;
    if (t.x > x1) x1 = t.x;
    if (t.z < z0) z0 = t.z;
    if (t.z > z1) z1 = t.z;
  }
  const pad = 30;
  x0 -= pad;
  z0 -= pad;
  x1 += pad;
  z1 += pad;
  const C = Math.max(4, Math.max(x1 - x0, z1 - z0) / 320);
  const G = new Grid(x0, z0, Math.ceil((x1 - x0) / C) + 2, Math.ceil((z1 - z0) / C) + 2, C);
  const cells = (m) => Math.max(1, Math.round(m / C));
  //
  const cnt = G.arr(),
    gold = G.arr(),
    hsum = G.arr(),
    ysum = G.arr();
  const donor = new Int32Array(G.n).fill(-1);
  let nGold = 0,
    nTall = 0;
  for (const t of held)
    if (isLive(t) && !t.hero && !t.framing) {
      const k = G.idx(t.x, t.z);
      if (k >= 0) cnt[k] += 0.4 + Math.min(1, H(t) / 12);
    }
  lived.forEach((t, i) => {
    const k = G.idx(t.x, t.z),
      h = H(t),
      w = 0.4 + Math.min(1, h / 12);
    cnt[k] += w;
    hsum[k] += h * w;
    ysum[k] += t.y * w;
    donor[k] = i;
    if (t.species === LARCH) gold[k] += w;
    if (h > 6) {
      nTall++;
      if (t.species === LARCH) nGold++;
    }
  });
  const near = G.blur(cnt, cells(O.spread * 0.7 + 2)),
    wide = G.blur(cnt, cells(40));
  const goldW = G.blur(gold, cells(40)),
    hW = G.blur(hsum, cells(30)),
    cntM = G.blur(cnt, cells(30)),
    yW = G.blur(ysum, cells(30));
  //
  {
    let front = [];
    for (let k = 0; k < G.n; k++) if (donor[k] >= 0) front.push(k);
    const nbk = [-1, 1, -G.nx, G.nx];
    for (let it = 0; it < cells(70) && front.length; it++) {
      const nx = [];
      for (const k of front)
        for (const o of nbk) {
          const m = k + o;
          if (m >= 0 && m < G.n && donor[m] < 0) {
            donor[m] = donor[k];
            nx.push(m);
          }
        }
      front = nx;
    }
  }
  const vals = [];
  for (let k = 0; k < G.n; k++) if (hsum[k] > 0) vals.push(near[k]);
  vals.sort((a, b) => a - b);
  const ref = vals[Math.floor(vals.length * 0.5)] || 1;
  const cover = G.arr();
  for (let k = 0; k < G.n; k++) cover[k] = ss(0.08 * ref, 0.6 * ref, near[k]);
  const heightAt =
    env.heightAt ||
    ((x, z) => {
      const c = G.at(cntM, x, z);
      if (c > 1e-4) return G.at(yW, x, z) / c;
      const k = G.idx(x, z);
      return k >= 0 && donor[k] >= 0 ? lived[donor[k]].y : lived[0].y;
    });
  const hy = G.arr(NaN);
  const gY = (k) => {
    let y = hy[k];
    if (y !== y) y = hy[k] = heightAt(G.cx(k), G.cz(k));
    return y;
  };
  const slopeOf = env.slope
    ? (x, z) => env.slope(x, z)
    : env.normalAt
      ? (x, z) => {
          const n = env.normalAt(x, z),
            ny = n[1] ?? n.y;
          return Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);
        }
      : (x, z) => Math.hypot(heightAt(x + 2, z) - heightAt(x - 2, z), heightAt(x, z + 2) - heightAt(x, z - 2)) / 4;
  const ok0 = env.allowed || ((x, z) => slopeOf(x, z) < O.maxSlope);
  const allowed = (x, z, h) =>
    core(x, z) <= 0.5 && !seam(x, z) && !nearEye(x, z) && !fore(x, heightAt(x, z), z) && ok0(x, z, Math.min(h ?? 4, 8));
  //
  const dist = G.arr(300),
    beyond = G.arr(0),
    owner = new Int16Array(G.n).fill(-1);
  //
  const withF = views.filter((v) => v.focus);
  let mainV = null;
  for (const v of withF) if (!mainV || v.de > mainV.de) mainV = v;
  const sameShot = (a, b) =>
    a === b || (a.shot !== undefined ? a.shot === b.shot : Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 40);
  for (const v of views) if (!v.role) v.role = mainV && sameShot(v, mainV) ? 'backing' : 'band';
  const order = views
    .map((v, i) => i)
    .filter((i) => views[i].key !== false)
    .sort((a, b) => (views[b].role === 'backing') - (views[a].role === 'backing'));
  //
  const site = G.arr(-1),
    g1 = env.ground || (() => 1);
  const siteAt = (k) => {
    let s = site[k];
    if (s < 0) {
      const x = G.cx(k),
        z = G.cz(k);
      s = site[k] = allowed(x, z) && (!env.fits || env.fits(x, gY(k), z, 5, 1.2)) ? Math.max(0, g1(x, z) || 0) : 0;
    }
    return s;
  };
  if (env.heightAt && env.infill !== false && mainV) {
    const V = views.find((v) => v.role === 'backing' && v.key) || mainV;
    const big = G.blur(cnt, cells(70)),
      front = new Float32Array(96).fill(1e9);
    const col = (g) => clamp(Math.floor(((g.x + 1.2) / 2.4) * 96), 0, 95);
    for (const t of lived) {
      if (H(t) < 8) continue;
      const g = V.proj(t.x, t.y + 6, t.z);
      if (g && g.w > (env.matchHost ? V.de + 5 : V.de * 0.8) && g.w < front[col(g)]) front[col(g)] = g.w;
    }
    const fr2 = front.map((_, i) => {
      let m = 1e9;
      for (let j = -6; j <= 6; j++) {
        const f = front[i + j];
        if (f !== undefined && f < m) m = f;
      }
      return m;
    });
    for (let k = 0; k < G.n; k++) {
      if (cover[k] > 0.7 || donor[k] < 0 || big[k] < 0.1 * ref) continue;
      const x = G.cx(k),
        z = G.cz(k),
        y = gY(k),
        g = V.proj(x, y + 6, z);
      if (!g || Math.abs(g.x) > 1.1 || g.w > V.far || g.w < fr2[col(g)] + 5 || y < V.focus[1] - 25) continue;
      //
      let sides = 0;
      const r = cells(45),
        i = k % G.nx,
        j = (k / G.nx) | 0;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        let hit = 0;
        for (let s = 2; s <= r; s += 2) {
          const ii = i + a * s,
            jj = j + b * s;
          if (ii < 0 || jj < 0 || ii >= G.nx || jj >= G.nz) break;
          if (cnt[jj * G.nx + ii] > 1 || near[jj * G.nx + ii] > 0.4 * ref) {
            hit = 1;
            break;
          }
        }
        sides += hit;
      }
      if (
        sides < (env.matchHost && g.x < 0.4 && cover[k] < 0.02 && big[k] < 0.25 * ref ? 3 : 2) ||
        ((env.room || env.maxHeight) && env.maxHeight(x, y, z) < 10) ||
        siteAt(k) < 0.5
      )
        continue;
      cover[k] = Math.max(cover[k], 0.75);
    }
  }
  for (let k = 0; k < G.n; k++) {
    if (cover[k] <= 0) continue;
    const x = G.cx(k),
      z = G.cz(k);
    let best = 1e9;
    for (const i of order) {
      const v = views[i];
      const d = Math.hypot(x - v.p[0], z - v.p[2]);
      if (d < best) best = d;
      if (owner[k] < 0) {
        const g = v.proj(x, gY(k) + 6, z);
        if (g && g.w < v.far && Math.abs(g.x) < 1.12) {
          owner[k] = i;
          beyond[k] = v.focus ? d - v.de : d - 150;
        }
      }
    }
    if (views.length) dist[k] = best;
  }
  //
  const band = G.arr(),
    back = G.arr(),
    dark = G.arr(),
    need = G.arr();
  const bvs = withF.filter((v) => v.role === 'backing');
  for (const v of withF) {
    if (v.guessed) continue;
    //
    const bi = bvs.indexOf(v),
      vw = env.matchHost
        ? 0.3
        : bvs.length > 1
          ? mix(0.2, 0.7, ss(0.2, 0.6, bi / (bvs.length - 1))) - (bi === bvs.length - 1 ? 0.25 : 0)
          : 1;
    const isB = v.role === 'backing',
      F = v.focus,
      T = v.tail || F;
    const tl = Math.hypot(T[0] - F[0], T[2] - F[2]) || 1,
      len = v.tail ? tl : 0;
    const nS = isB ? 5 : 9;
    if (!isB && v.f[1] < -0.15) continue;
    for (let s = 0; s < (len ? nS : 1); s++) {
      const u = len ? (s / (nS - 1)) * (isB ? 0.7 : 1.6) - (isB ? 0.15 : 0.6) : 0;
      for (const up of isB ? [5, 10] : [2, 7]) {
        const ex = mix(F[0], T[0], u),
          ey = mix(F[1], T[1], u) + up * (isB ? 1 : 1 + 0.3 * u),
          ez = mix(F[2], T[2], u);
        const dx = ex - v.p[0],
          dz = ez - v.p[2],
          l = Math.hypot(dx, dz) || 1;
        let first = -1;
        for (let d = l + (isB ? 12 : 25); d < Math.min(v.far, l + 240); d += C) {
          const x = v.p[0] + (dx / l) * d,
            z = v.p[2] + (dz / l) * d,
            k = G.idx(x, z);
          if (k < 0) {
            if (d > l + 100) break;
            continue;
          }
          const n = v.p[1] + ((ey - v.p[1]) * d) / l - gY(k);
          if (first < 0 && n < O.stature * (isB ? 1.25 : 1.4) && (isB ? n > -2 : true) && cover[k] > 0.3) first = d;
          if (first < 0) continue;
          const depth = isB ? 40 : 20;
          if (d > first + depth) break;
          const w = (1 - ss(depth * 0.6, depth, d - first)) * (isB ? vw : 1),
            r = Math.max(isB ? 9 : 14, 0.05 * d * v.tw);
          G.splat(back, x, z, r, w, true);
          G.splat(dark, x, z, r, w * (isB ? (u > 0.5 ? 0.45 : 0.8) : 0.2), true);
          if (n > need[k]) need[k] = Math.min(n, O.stature * 1.2);
        }
      }
    }
  }
  if (env.matchHost)
    for (let k = 0; k < G.n; k++)
      if (cover[k] > 0.05) {
        const c = core(G.cx(k), G.cz(k));
        if (c > 0) {
          back[k] = Math.max(back[k], c * 1.3);
          dark[k] = Math.max(dark[k], c * 1.5);
        }
      }
  if (env.darkAt)
    for (let k = 0; k < G.n; k++)
      if (cover[k] > 0.05) {
        const d0 = env.darkAt(G.cx(k), G.cz(k)) || 0;
        if (d0 <= 0.2) continue;
        const w =
          ss(0.3, 0.85, d0) *
          (O.darkKeep ?? (mainV && !mainV.guessed ? 0.5 : 0.65)) *
          (0.3 + 0.7 * ss(-0.25, 0.25, noise(G.cx(k) / 16, G.cz(k) / 16, S + 31)));
        if (w > back[k]) back[k] = w;
        dark[k] = Math.max(dark[k], w);
      }
  if (env.backing)
    for (let k = 0; k < G.n; k++)
      if (cover[k] > 0) {
        const b = env.backing(G.cx(k), G.cz(k)) || 0;
        if (b > back[k]) {
          back[k] = b;
          dark[k] = Math.max(dark[k], b * 0.8);
        }
      }
  //
  for (const i of order) {
    const v = views[i];
    if (v.role !== 'band' || !v.focus || v.f[1] > -0.15) continue;
    for (let k = 0; k < G.n; k++) {
      if (cover[k] < 0.1) continue;
      const x = G.cx(k),
        z = G.cz(k);
      const g = v.proj(x, gY(k) + 4, z);
      if (!g || g.w < v.de + 20 || g.w > v.de + 300 || Math.abs(g.x) > 1.35) continue;
      const e2 = v.proj(x, gY(k), z),
        y2 = e2 ? e2.y : g.y;
      const w = ss(0.55, 0.7, g.y) * ss(1.0, 0.8, y2) * (0.65 + 0.35 * ss(-0.6, -0.2, noise(g.x * 5, 7.7, S + 32)));
      const w2 = g.x > 0.2 && w > 0.3 ? 1.6 : w * 0.8;
      if (w2 > band[k]) band[k] = w2;
      if (w > 0.3 && need[k] < 9) need[k] = 9;
    }
  }
  const needB = G.blur(need, 2);
  //
  //
  const gs = O.groupSize;
  const fall = G.arr(),
    fallX = G.arr(),
    fallZ = G.arr();
  for (let k = 0; k < G.n; k++)
    if (cover[k] > 0) {
      const i = k % G.nx,
        j = (k / G.nx) | 0,
        r = cells(14);
      if (i < r || j < r || i >= G.nx - r || j >= G.nz - r) continue;
      const gx = (gY(k + r) - gY(k - r)) / (2 * r * C),
        gz = (gY(k + r * G.nx) - gY(k - r * G.nx)) / (2 * r * C);
      fallX[k] = gx;
      fallZ[k] = gz;
      fall[k] = Math.hypot(gx, gz);
    }
  //
  const poor0 = G.arr(),
    pw = G.arr();
  if (env.heightAt)
    for (let k = 0; k < G.n; k++)
      if (cover[k] > 0.05) {
        const i = k % G.nx,
          j = (k / G.nx) | 0,
          r = cells(16),
          r2 = 1;
        if (i < r || j < r || i >= G.nx - r || j >= G.nz - r) continue;
        const y = gY(k),
          m =
            (gY(k + r) +
              gY(k - r) +
              gY(k + r * G.nx) +
              gY(k - r * G.nx) +
              gY(k + r + r * G.nx) +
              gY(k - r - r * G.nx) +
              gY(k + r - r * G.nx) +
              gY(k - r + r * G.nx)) /
            8;
        const loc = Math.hypot(gY(k + r2) - gY(k - r2), gY(k + G.nx) - gY(k - G.nx)) / (2 * C);
        const chute = ss(0, 3, m - y) * ss(0.05, 0.25, fall[k]);
        const bench = ss(0.2, 0.4, fall[k]) * ss(0.7, 0.3, loc / Math.max(fall[k], 0.05));
        poor0[k] = 1.3 * (1 - ss(0.45, 0.95, siteAt(k))) + chute + 0.6 * bench;
        pw[k] = 1;
      }
  const poorA = G.blur(poor0, 2),
    poorB = G.blur(pw, 2),
    cause = G.arr();
  for (let k = 0; k < G.n; k++) if (poorB[k] > 0.05) cause[k] = poorA[k] / poorB[k];
  //
  const field = G.arr();
  const lobes = [];
  {
    const step = gs,
      i0 = Math.floor(x0 / step) - 1,
      i1 = Math.ceil(x1 / step) + 1,
      j0 = Math.floor(z0 / step) - 1,
      j1 = Math.ceil(z1 / step) + 1;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const a = hash(i, j, S + 1),
          b = hash(i, j, S + 2),
          c = hash(i, j, S + 3),
          d = hash(i, j, S + 4);
        const lx = (i + 0.1 + 0.8 * a) * step,
          lz = (j + 0.1 + 0.8 * b) * step,
          k = G.idx(lx, lz);
        if (k < 0) continue;
        const fl = fall[k];
        let ux, uz;
        if (fl > 0.12) {
          ux = fallX[k] / fl;
          uz = fallZ[k] / fl;
        } else {
          const an = d * 6.283;
          ux = Math.cos(an);
          uz = Math.sin(an);
        }
        //
        const macro = 0.5 + 0.7 * noise(lx / (gs * 3.1), lz / (gs * 3.1), S + 5);
        const rad = gs * (0.28 + 0.42 * Math.pow(c, 1.3)) * (0.8 + 0.4 * sat(macro));
        let st = 1.2 + 0.9 * ss(0.1, 0.5, fl) + 0.3 * d;
        //
        const V = owner[k] >= 0 ? views[owner[k]] : null;
        if (V && O.stretch > 1) {
          const ex = lx - V.p[0],
            ez = lz - V.p[2],
            el = Math.hypot(ex, ez) || 1,
            graze = ss(0.22, 0.08, (V.p[1] - gY(k)) / el + (fallX[k] * ex + fallZ[k] * ez) / el);
          if (graze > 0.3) {
            ux = ex / el;
            uz = ez / el;
            st = mix(st, O.stretch * (0.8 + 0.4 * d), graze);
          }
        }
        lobes.push({ x: lx, z: lz, ux, uz, rad, st, w: 0.6 + 0.6 * sat(macro) + 0.3 * hash(i, j, S + 6), c, d });
      }
  }
  //
  const wx = G.arr(),
    wz = G.arr();
  for (let k = 0; k < G.n; k++)
    if (cover[k] > 0) {
      const x = G.cx(k),
        z = G.cz(k);
      wx[k] = x + gs * 0.3 * noise(x / (gs * 0.9), z / (gs * 0.9), S + 7);
      wz[k] = z + gs * 0.3 * noise(x / (gs * 0.9), z / (gs * 0.9), S + 8);
    }
  for (const L of lobes) {
    const R = Math.ceil((L.rad * L.st * 1.8 + gs * 0.35) / C),
      ci = Math.floor((L.x - x0) / C),
      cj = Math.floor((L.z - z0) / C);
    for (let j = Math.max(0, cj - R); j <= Math.min(G.nz - 1, cj + R); j++)
      for (let i = Math.max(0, ci - R); i <= Math.min(G.nx - 1, ci + R); i++) {
        const k = j * G.nx + i;
        if (cover[k] <= 0) continue;
        const dx = wx[k] - L.x,
          dz = wz[k] - L.z,
          al = (dx * L.ux + dz * L.uz) / L.st,
          ac = -dx * L.uz + dz * L.ux;
        const v = L.w * Math.exp(-(al * al + ac * ac) / (L.rad * L.rad));
        field[k] = field[k] > v ? field[k] + 0.15 * v : v + 0.15 * field[k];
      }
  }
  //
  const roll = G.arr(1),
    lull = G.arr(),
    plan = G.arr(),
    planH = G.arr(1),
    planW = G.arr(),
    planG = G.arr();
  const mvp = withF.filter((v) => v.role === 'backing');
  if (mvp.length && O.stretch > 1) {
    const V = mvp[mvp.length >> 1],
      ang = (x, z) => {
        const a = x - V.p[0],
          d = z - V.p[2],
          w = a * V.f[0] + d * V.f[2];
        return w < 5 ? NaN : (a * V.r[0] + d * V.r[2]) / w / V.tw;
      };
    const NB = 48,
      colOf = (u) => clamp(Math.floor(((u + 1.3) / 2.6) * NB), 0, NB - 1),
      cols = Array.from({ length: NB }, () => []);
    for (const t of lived) {
      const d = Math.hypot(t.x - V.p[0], t.z - V.p[2]);
      const u = ang(t.x, t.z);
      if (u === u && H(t) > 7 && d > V.de - 20) cols[colOf(u)].push(d);
    }
    const f0 = cols.map((c) => (c.length > 2 ? c.sort((a, b) => a - b)[Math.min(2, c.length >> 2)] : NaN));
    const fr = f0.map((_, i) => {
      let s = 0,
        w = 0;
      for (let j = -4; j <= 4; j++) {
        const q = f0[i + j];
        if (q === q && q !== undefined) {
          const m = 1 / (1 + Math.abs(j));
          s += q * m;
          w += m;
        }
      }
      return w ? s / w : V.de + 60;
    });
    let sw = mvp.map((v) => ang(v.focus[0], v.focus[2])).filter((u) => u === u);
    if (V.guessed) {
      //
      let best = -1,
        bu = 0.3;
      const bs = new Float32Array(NB);
      for (let k = 0; k < G.n; k++)
        if (dark[k] > 0) {
          const u = ang(G.cx(k), G.cz(k));
          if (u === u) bs[colOf(u)] += dark[k];
        }
      for (let i = 14; i < 38; i++) {
        const s = bs[i - 2] + bs[i - 1] + bs[i] + bs[i + 1] + bs[i + 2];
        if (s > best + 1e-6 && s > 0) {
          best = s;
          bu = ((i + 0.5) / NB) * 2.6 - 1.3;
        }
      }
      sw = [bu - 0.4, bu - 0.1, bu + 0.2];
    }
    const b0 = sw.length > 1 ? sw[Math.floor(sw.length * 0.4)] : sw[0];
    const b1 = sw[sw.length - 1],
      lo = Math.min(b0, b1),
      hi = Math.max(b0, b1);
    let mid = clamp((lo + hi) / 2 - 0.04 * Math.sign(b1 - b0), -0.7, 0.7),
      half = clamp((hi - lo) / 2, 0.1, 0.13);
    if (coreSpan) {
      mid = (coreSpan[0] + coreSpan[1]) / 2;
      half = (coreSpan[1] - coreSpan[0]) / 2 - 0.02;
    }
    const segs = [{ a: mid - half, b: mid + half, m: 1, set: -5, h: 1.3, g: -0.7, dark: 1 }];
    const R2 = mulberry(S + 99);
    for (const dir of [-1, 1]) {
      let e = dir < 0 ? mid - half : mid + half,
        n = 0;
      while (Math.abs(e) < 1.5) {
        const lead = Math.sign(b1 - b0) === dir || (b1 === b0 && dir < 0);
        if (coreSpan) {
          //
          const L2 =
            dir < 0
              ? [
                  [0, 0.13, 60, 0.5, 0],
                  [1, 0.19, -10, 1.45, 0.9],
                  [0, 0.1, 45, 0.6, 0.2],
                  [1, 0.16, 25, 1.15, -0.5],
                  [1, 0.3, 0, 1.3, 0.7],
                ]
              : [
                  [1, 0.16, 0, 1.15, -0.6],
                  [1, 0.17, 0, 1.0, 0.8],
                  [0, 0.07, 15, 0.8, 0],
                  [1, 0.18, 0, 1.2, 0.1],
                  [1, 0.3, 0, 1.05, 0.6],
                ];
          const [m, w0, set, h, g] = L2[Math.min(n, L2.length - 1)],
            w = w0 * (0.9 + 0.2 * R2());
          segs.push({ a: dir > 0 ? e : e - w, b: (dir > 0 ? e : e - w) + w, m, set, h, g });
          e += dir * w;
          n++;
          continue;
        }
        const isGap = n % 2 === 0;
        const w = isGap
          ? (lead ? (n === 0 ? 0.04 : 0.05) : 0.08 + 0.1 * R2()) * (0.4 + 1.8 * O.open)
          : (lead ? 0.25 : 0.12) + 0.2 * R2();
        const a = dir > 0 ? e : e - w,
          b = a + w,
          mi = (n >> 1) + (dir > 0 ? 0 : 1);
        segs.push(
          isGap
            ? { a, b, m: 0, set: lead ? 20 : 40 + 40 * R2(), h: 0.7, g: 0.2 }
            : {
                a,
                b,
                m: 1,
                set: [10, 45, -5, 30][mi % 4] + 10 * R2(),
                h: [1.35, 0.7, 1.3, 0.85][mi % 4] + 0.15 * (R2() - 0.5),
                g: [0.9, -0.5, 0.3, -0.6][mi % 4],
              },
        );
        e = dir > 0 ? b : a;
        n++;
      }
    }
    segs.sort((p, q) => p.a - q.a);
    {
      //
      const cs = new Float32Array(NB),
        cn = new Float32Array(NB);
      for (let k = 0; k < G.n; k++)
        if (pw[k]) {
          const x = G.cx(k),
            z = G.cz(k),
            u = ang(x, z);
          if (!(u === u)) continue;
          const c = colOf(u),
            dp = Math.hypot(x - V.p[0], z - V.p[2]) - fr[c];
          if (dp > 0 && dp < 120) {
            cs[c] += cause[k];
            cn[c]++;
          }
        }
      for (let i = 1; i < segs.length - 1; i++) {
        const s = segs[i];
        if (s.m || segs[i - 1].dark || segs[i + 1].dark) continue;
        const c = (s.a + s.b) / 2,
          hw = (s.b - s.a) / 2,
          lim = Math.min(0.08, 0.5 * Math.min(segs[i - 1].b - segs[i - 1].a, segs[i + 1].b - segs[i + 1].a));
        let bo = 0,
          bs = -1;
        for (let o = -lim; o <= lim; o += 0.02) {
          const ci = colOf(c + o),
            v = (cn[ci] ? cs[ci] / cn[ci] : 0) - Math.abs(o);
          if (v > bs) {
            bs = v;
            bo = o;
          }
        }
        s.a = segs[i - 1].b = c + bo - hw;
        s.b = segs[i + 1].a = c + bo + hw;
      }
    }
    const segAt = (u) => {
      for (const s of segs) if (u < s.b) return s;
      return segs[segs.length - 1];
    };
    for (let k = 0; k < G.n; k++) {
      if (cover[k] <= 0) continue;
      const x = G.cx(k),
        z = G.cz(k),
        ex = x - V.p[0],
        ez = z - V.p[2],
        d = Math.hypot(ex, ez);
      const u0 = ang(x, z);
      if (!(u0 === u0)) continue;
      const ci = ((u0 + 1.3) / 2.6) * NB - 0.5,
        c0 = clamp(Math.floor(ci), 0, NB - 2),
        front = mix(fr[c0], fr[c0 + 1], sat(ci - c0));
      const dep = d - front;
      if (dep < -60) continue;
      const u =
        u0 +
        (noise(dep / 60, u0 * 4 + 9, S + 40) * 8 + noise(x / 9, z / 9, S + 41) * 5) / (d * V.tw) +
        0.02 * noise(u0 * 6, 1.1, S + 42);
      const s = segAt(u),
        side = Math.min(u - s.a, s.b - u) * d * V.tw;
      const graze = ss(0.3, 0.12, (V.p[1] - gY(k)) / d + (fallX[k] * ex + fallZ[k] * ez) / d);
      planW[k] = s.dark
        ? Math.max(graze, 0.8)
        : (u0 - hi) * Math.sign(b1 - b0) > 0
          ? Math.min(Math.max(graze, 0.3), 0.4)
          : b1 === b0
            ? graze
            : Math.max(graze, 0.6);
      //
      const set = s.set + 12 * noise(x / 14, z / 14, S + 43) + (s.m ? 20 * (1 - ss(0, 16, side)) : 0);
      if (s.m) {
        plan[k] = Math.min(side / 12 + 0.1, (dep - set) / 16 + 0.3);
        planH[k] =
          s.h *
          mix(0.7, 1.1, ss(0, 0.45 * (s.b - s.a) * d * V.tw, side)) *
          mix(0.7, 1.1, ss(-10, 30, dep - set)) *
          (1 + 0.35 * noise(u * 16, dep / 120, S + 45));
        planG[k] = s.g;
      } else {
        planG[k] = s.g;
        plan[k] = dep < set ? Math.max(-Math.min(side / 8, 1.2), (dep - set) / 15) : Math.min(0.5, (dep - set) / 15);
        planH[k] = mix(0.6, 0.75, ss(set - 20, set + 120, dep));
        lull[k] = ss(set + 20, set - 10, dep) * (0.5 + 0.5 * ss(-2, 10, side));
      }
      if (s.dark && dep > -10 && dep < 55) {
        const un = (u - mid) / half,
          dome = (1 - un * un) * ss(55, 35, dep) * (0.75 + 0.4 * noise(x / 7, z / 7, S + 51));
        back[k] = Math.max(back[k], sat(1.3 * dome));
        dark[k] = Math.max(dark[k], 0.85 * sat(dome + 0.2));
      }
      if (coreSpan && !s.dark) {
        const hw2 = 0.5 * (s.b - s.a) * d * V.tw;
        roll[k] =
          (s.m ? mix(0.85, s.h, ss(-4, 0.55 * hw2, side)) : mix(0.8, s.h, ss(-4, 6, side))) *
          mix(0.75, 1, ss(-15, 25, dep - set)) *
          (1 + 0.15 * noise(u * 18, dep / 90, S + 64));
        if (u0 > 0) {
          roll[k] = mix(1.05, roll[k], 0.7);
          plan[k] = Math.max(plan[k], 0.6);
        }
        planH[k] = Math.max(planH[k], 0.9);
        lull[k] = 0;
      }
      if (s.dark) {
        const un = clamp((u - mid) / half, -1, 1);
        planH[k] = 1.3 - 0.6 * Math.abs(un + 0.25) + 0.3 * noise(u * 22, dep / 30, S + 47);
      }
    }
  }
  for (let k = 0; k < G.n; k++)
    if (band[k] > 0) {
      const w =
        Math.min(1, band[k]) * (plan[k] < -0.3 && planW[k] > 0.5 ? (band[k] > 1 ? 0.8 : 0) : band[k] > 1 ? 1 : 0.7);
      if (w > back[k]) back[k] = w;
    }
  //
  const fs = [];
  for (let k = 0; k < G.n; k++)
    if (cover[k] > 0) {
      const x = G.cx(k),
        z = G.cz(k);
      const cont = ss(180, 380, beyond[k]) * (1 - 0.8 * planW[k]);
      field[k] +=
        0.3 * noise(x / (gs * 0.35), z / (gs * 0.35), S + 9) +
        0.12 * noise(x / 6, z / 6, S + 10) +
        0.35 * cont +
        0.9 * (1 - ss(0.4, 0.6, planW[k])) -
        (0.6 + 0.5 * (1 - planW[k])) * Math.min(1.6, cause[k]);
      field[k] +=
        (0.25 + 0.75 * planW[k]) * 1.6 * clamp(plan[k], -1.2, 1.0) +
        0.35 * noise(x / 9, z / 9, S + 46) +
        0.2 * noise(x / 18, z / 18, S + 48);
      if (cover[k] > 0.3 && back[k] < 0.3) fs.push(field[k]);
    }
  fs.sort((a, b) => a - b);
  const thr = fs.length ? fs[Math.floor(clamp(O.open, 0, 0.95) * (fs.length - 1))] : 0.5;
  const span = fs.length ? Math.max(0.2, (fs[Math.floor(0.9 * (fs.length - 1))] - thr) * 0.9) : 0.6;
  //
  const inside = G.arr(-2);
  const active = [];
  for (let k = 0; k < G.n; k++)
    if (cover[k] > 0.05 && donor[k] >= 0) {
      let v = (field[k] - thr) / span;
      if (plan[k] < 0 && O.open > 0.05)
        v = Math.min(
          v,
          mix(v, plan[k] * 0.5 + 0.15 + 0.4 * noise(G.cx(k) / 8, G.cz(k) / 8, S + 53), ss(0.35, 0.6, planW[k])),
        );
      if (env.matchHost && cover[k] > 0.4 && O.open > 0)
        v = Math.max(v, (near[k] > ref * 0.4 ? 0.25 : 0.05) + 0.25 * noise(G.cx(k) / 12, G.cz(k) / 12, S + 54));
      v -= 1.2 * (1 - ss(0.05, 0.5, cover[k]));
      if (back[k] > 0)
        v = Math.max(
          v,
          mix(-0.5, 0.6, back[k] * (0.8 + 0.5 * noise(G.cx(k) / 10, G.cz(k) / 10, S + 49))) * ss(0, 0.3, cover[k]) +
            (ss(0, 0.3, cover[k]) - 1),
        );
      inside[k] = clamp(v, -2, 2);
      if (env.dist && seam(G.cx(k), G.cz(k))) {
        inside[k] = Math.min(inside[k], 1);
        continue;
      }
      if (v > -0.7) active.push(k);
    }
  if (!active.length) return all;
  //
  const deep = (k) =>
    env.dist && env.nearR ? ss(env.nearR - 150, env.nearR, env.dist(G.cx(k), G.cz(k))) : ss(60, 260, beyond[k]);
  const farW = G.arr();
  for (let k = 0; k < G.n; k++) if (cover[k] > 0) farW[k] = Math.max(deep(k), 0.8 * ss(120, 300, beyond[k]));
  const grade = (x, z) => 1 - O.grade * G.at(farW, x, z);
  //
  const cdf = new Float64Array(active.length);
  let acc = 0;
  for (let i = 0; i < active.length; i++) {
    const k = active[i];
    const host = clamp(0.7 + (0.4 * wide[k]) / ref, 0.7, 1.2);
    //
    acc +=
      host *
      (views.length ? mix(1.2, 0.75, ss(200, 500, dist[k])) : 1) *
      mix(2.2, mix(1.2, 0.8, ss(40, 200, beyond[k] - 60)), planW[k]) *
      (1 + 0.2 * farW[k]) *
      (WV && env.matchHost
        ? Math.abs(
            ((G.cx(k) - WV.p[0]) * WV.r[0] + (G.cz(k) - WV.p[2]) * WV.r[2]) /
              Math.max(1, depthOf(G.cx(k), G.cz(k))) /
              WV.tw,
          ) > 1.02
          ? 0.5
          : 1.2
        : 1) *
      (1 + 0.5 * back[k] + 0.6 * band[k]) *
      (inside[k] > 0 ? 1 : 0.35);
    cdf[i] = acc;
  }
  const pickCell = () => {
    const r = rnd() * acc;
    let lo = 0,
      hi = cdf.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cdf[m] < r) lo = m + 1;
      else hi = m;
    }
    return active[lo];
  };
  //
  //
  const CV = WV || { r: [1, 0, 0], f: [0, 0, 1] };
  const clump = (x, z) => {
    const a = x * CV.r[0] + z * CV.r[2],
      b = x * CV.f[0] + z * CV.f[2],
      w = 0.25 * noise(a / 20, b / 30, S + 19);
    return (
      1.2 * noise(a / 24 + w, b / 70, S + 13) +
      0.6 * noise(a / 70, b / 120, S + 12) +
      0.35 * noise(a / 8, b / 16, S + 11)
    );
  };
  const famMerit = (x, z, k) => {
    const share = wide[k] > 1e-5 ? goldW[k] / wide[k] : 0.3;
    let s = clump(x, z) + (share - 0.3) * (coreSpan ? 0.3 : 0.8);
    s += planG[k] * (noise(x / 25, z / 25, S + 44) + 0.8);
    if (env.larchAt) s += 1.2 * ((env.larchAt(x, z) ?? 0.5) - 0.5);
    return s - 1.4 * ss(0.15, 0.8, dark[k] + 0.3 * noise(x / 10, z / 10, S + 18));
  };
  const target =
    present.has(LARCH) || env.larch !== undefined || env.species?.larch
      ? (env.larch ?? (env.matchHost ? 0.45 : 0.3))
      : 0;
  const sc = [];
  for (let i = 0; i < 1500; i++) {
    const k = pickCell();
    sc.push(famMerit(G.cx(k), G.cz(k), k));
  }
  sc.sort((a, b) => a - b);
  const famT = target <= 0 ? 1e9 : sc[Math.floor(clamp(1 - target * 1.15, 0, 1) * 1499)];
  const groupTop = (x, z, k) => {
    const v =
      0.65 * noise(x / (gs * 0.8), z / (gs * 0.8), S + 14) + 0.5 * noise(x / (gs * 2.5), z / (gs * 2.5), S + 15);
    let top =
      O.stature *
      (1 - 0.35 * lull[k] * planW[k]) *
      clamp((1 + 0.4 * v) * mix(1, planH[k], 0.5 + 0.5 * planW[k]), 0.4, 1.6);
    //
    if (cntM[k] > 1e-5) top *= clamp(0.75 + (0.25 * (hW[k] / cntM[k])) / (O.stature * 0.75), 0.8, 1.1);
    const nd = G.at(needB, x, z);
    if (nd > 0) top = Math.max(top, mix(top, Math.max(nd * 1.6, O.stature * 1.05), sat(back[k]) * 0.5));
    return top;
  };
  //
  const HC = 6,
    nb = new Map(),
    key = (i, j) => (i + 8192) * 16384 + (j + 8192);
  const put = (o) => {
    const k = key(Math.floor(o.x / HC), Math.floor(o.z / HC));
    const a = nb.get(k);
    a ? a.push(o) : nb.set(k, [o]);
  };
  const rad = (h) => 0.35 + 0.13 * h;
  for (const t of held)
    if (t.species !== 'log' && !t.skip)
      put({ x: t.x, y: t.y, z: t.z, h: H(t), sp: t.species, held: true, r: rad(H(t)) });
  //
  const along = (o, x, ex, z, ez) => (o.x - x) * ex + (o.z - z) * ez;
  const eye = mvp.length ? mvp[mvp.length >> 1].p : views[0]?.p;
  const crowdTest = (x, z, h) => {
    const i0 = Math.floor(x / HC),
      j0 = Math.floor(z / HC),
      r = rad(h);
    let shade = 0,
      hit = false;
    let ex = 0,
      ez = 0;
    if (eye && h > 8) {
      ex = x - eye[0];
      ez = z - eye[2];
      const l = Math.hypot(ex, ez) || 1;
      ex /= l;
      ez /= l;
    }
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const a = nb.get(key(i0 + i, j0 + j));
        if (!a) continue;
        for (const o of a) {
          const d = Math.hypot(o.x - x, o.z - z);
          if (d > 7) continue;
          const need = o.held
            ? 2 + o.r * 0.5
            : Math.max(1.1, (r + o.r) * (h < 6 ? 0.45 : env.matchHost ? 0.6 : 0.68) * (o.sp2 || 1));
          if (d < need) hit = true;
          //
          else if (
            (ex || ez) &&
            o.h > 8 &&
            Math.abs(o.h - h) < 0.2 * h &&
            Math.abs(along(o, x, ex, z, ez)) < 4.5 &&
            !o.held
          ) {
            const dx = o.x - x,
              dz = o.z - z,
              ac = Math.abs(dx * ez - dz * ex);
            if (ac < O.air * 0.6 * (r + o.r) * Math.min(1.1, o.sp2 || 1)) hit = true;
          }
          if (o.h > h * 1.15 && o.h > 5) shade += (1 - d / 7) * Math.min(1.5, o.h / 15);
        }
      }
    return hit ? -1 : shade;
  };
  let maxH = env.maxHeight || (() => Infinity);
  if (env.hostCap) {
    //
    const mx = G.arr();
    for (const t of lived) {
      const k = G.idx(t.x, t.z);
      if (H(t) > mx[k]) mx[k] = H(t);
    }
    const A = mx;
    const R = cells(24);
    const B1 = G.arr();
    for (let j = 0; j < G.nz; j++)
      for (let i = 0; i < G.nx; i++) {
        let m = 0;
        for (let d = -R; d <= R; d++) {
          const ii = i + d;
          if (ii >= 0 && ii < G.nx && A[j * G.nx + ii] > m) m = A[j * G.nx + ii];
        }
        B1[j * G.nx + i] = m;
      }
    const B2 = G.arr();
    for (let j = 0; j < G.nz; j++)
      for (let i = 0; i < G.nx; i++) {
        let m = 0;
        for (let d = -R; d <= R; d++) {
          const jj = j + d;
          if (jj >= 0 && jj < G.nz && B1[jj * G.nx + i] > m) m = B1[jj * G.nx + i];
        }
        B2[j * G.nx + i] = m;
      }
    const cap = G.blur(B2, 2),
      m0 = maxH;
    maxH = (x, y, z) =>
      Math.min(
        m0(x, y, z),
        (() => {
          const c = G.at(cap, x, z);
          return c < 6
            ? env.matchHost
              ? 12
              : 99
            : env.matchHost
              ? Math.max(9, c * 1.05 + 2)
              : Math.max(14, c * 1.15 + 3);
        })(),
      );
  }
  const fits = env.fits || (() => true);
  const ground = env.ground || (() => 1);
  const grown = [];
  const budget = Math.round(
    Math.min(gone.length, lived.length * O.density + (gone.length - lived.length) * Math.min(1, O.density)),
  );
  const plant = (x, z, age, hWant, sp, grp, tight) => {
    const k = G.idx(x, z);
    if (k < 0 || donor[k] < 0 || cover[k] <= 0.03) return null;
    if (hWant < mix(1.6, 5, ss(250, 480, views.length ? dist[k] : 150))) return null;
    const y = heightAt(x, z);
    const cap = maxH(x, y, z);
    let h =
      hWant > O.maxTree * 0.8
        ? O.maxTree * 0.8 + O.maxTree * 0.2 * (1 - Math.exp(-(hWant - O.maxTree * 0.8) / (O.maxTree * 0.2)))
        : hWant;
    hWant = h;
    //
    if (cap < 80) {
      const top = Math.max(groupTop(x, z, k) * 1.1, cap);
      h = hWant * Math.min(1, cap / top);
    }
    if (h > cap) h = cap * (0.85 + 0.15 * rnd());
    if (h < 1.2 || (h < 3 && hWant > 8)) return null;
    const sh = crowdTest(x, z, h);
    if (sh < 0) return null;
    //
    const tol = sp === LARCH ? 0.9 : 1.6;
    if (!tight && sh > tol && rnd() > 0.25) return null;
    h *= 1 - 0.18 * sat(sh / 2.5);
    const q = ground(x, z);
    if (!(q > 0) || q < (env.minGround || 0)) return null;
    h *= mix(0.85, 1, sat(q));
    if (!allowed(x, z, h) || !fits(x, y, z, h, rad(h))) return null;
    if (sp === LARCH && (G.at(inside, x, z) < 0.08 || cover[k] < 0.5)) sp = pickCon(rnd());
    const o = { x, y, z, h, age, sp2: 0.8 + 0.5 * rnd(), sp, grp, k, r: rad(h), shade: sh, q };
    put(o);
    grown.push(o);
    return o;
  };
  //
  const grow = (age, top) => (top * Math.pow(1 - Math.exp(-3.2 * age), 1.6)) / 0.93;
  //
  const fShare = 0.6 * budget;
  let grp = 0,
    fails = 0;
  while (grown.length < fShare && fails < budget * 3 + 200) {
    const k = pickCell(),
      x = G.cx(k) + (rnd() - 0.5) * C,
      z = G.cz(k) + (rnd() - 0.5) * C;
    const dep = G.at(inside, x, z),
      a = rnd(),
      b = rnd(),
      c = rnd();
    const veteran = dep <= 0;
    if (veteran ? a > 0.08 || dep < -0.6 : a > 0.35 + 0.65 * ss(0, 0.5, dep)) {
      fails++;
      continue;
    }
    const top = groupTop(x, z, k);
    const isG = dep > 0.1 && famMerit(x, z, k) + (b - 0.5) * 0.3 > famT && !(dark[k] > 0.5 && b < 0.9);
    const sp = isG ? LARCH : pickCon(c);
    const age = clamp(0.62 + 0.38 * rnd() * mix(0.6, 1, ss(0, 0.6, dep)), 0, 1);
    const edgeK = veteran
      ? 0.6
      : mix(0.55, 1.1, ss(0, 0.8, dep)) * mix(0.75, 1, ss(0.3, 0.9, cover[k])) + (a < 0.08 ? 0.25 : 0);
    const lead = plant(
      x,
      z,
      age,
      grow(age, top * Math.min(1.1, edgeK) * (0.82 + 0.45 * rnd() + (c > 0.85 ? 0.2 : 0))),
      sp,
      ++grp,
      true,
    );
    if (!lead) {
      fails++;
      continue;
    }
    lead.lead = true;
    //
    const m = veteran ? (rnd() < 0.5 ? 1 : 0) : 1 + Math.floor(6 * rnd() * rnd() + 2.5 * ss(0, 0.8, dep) + back[k]);
    const other = isG
      ? pickCon(rnd())
      : target > 0 && famMerit(x, z, k) > famT - 0.4 && dark[k] < 0.5
        ? LARCH
        : pickCon(rnd());
    const R = 2.4 + lead.h * 0.22;
    for (let i = 0, got = 0; i < m * 2 && i < 14 && grown.length < fShare * 1.15; i++) {
      const px = x + gauss() * R,
        pz = z + gauss() * R,
        ag = rnd() < 0.6 ? 0.7 + 0.3 * rnd() : 0.3 + 0.3 * rnd();
      const o = plant(
        px,
        pz,
        ag * age + 0.05,
        grow(ag, top * edgeK) * (0.75 + 0.5 * rnd()),
        rnd() < (isG ? 0.8 : 0.9) ? sp : other,
        grp,
        rnd() < 0.5,
      );
      if (o && ++got >= m) break;
    }
  }
  //
  const recruit = (limit, young) => {
    let n = 0;
    const parents = grown.length;
    if (!parents) return;
    while (grown.length < limit && n++ < (limit - parents) * 5 + 100) {
      const P = grown[(Math.pow(rnd(), 1.2) * (young ? grown.length : parents)) | 0];
      const outward = rnd() < (young ? 0.75 : 0.3);
      let x, z;
      if (outward) {
        //
        const e = 5,
          gx = G.at(inside, P.x + e, P.z) - G.at(inside, P.x - e, P.z),
          gz = G.at(inside, P.x, P.z + e) - G.at(inside, P.x, P.z - e),
          l = Math.hypot(gx, gz) || 1;
        const d = 4 + 14 * rnd() * rnd() + P.r;
        x = P.x - (gx / l) * d + gauss() * 3;
        z = P.z - (gz / l) * d + gauss() * 3;
      } else {
        const d = 5 + 8 * rnd();
        x = P.x + gauss() * d;
        z = P.z + gauss() * d;
      }
      const dep = G.at(inside, x, z),
        k = G.idx(x, z);
      if (k < 0) continue;
      if (dep < (young ? -0.45 : -0.3)) continue;
      const top = groupTop(x, z, k);
      const ag = young ? 0.14 + 0.3 * rnd() * rnd() + 0.14 * ss(-0.4, 0.3, dep) : 0.55 + 0.45 * rnd();
      let sp =
        rnd() < 0.3 ? P.sp : famMerit(x, z, k) + (rnd() - 0.5) * 0.3 > famT && dep > 0.05 ? LARCH : pickCon(rnd());
      if (sp === LARCH && dark[k] > 0.5 && rnd() < 0.8) sp = pickCon(rnd() * 0.8);
      const ek = young ? 1 : mix(0.45, 1.05, ss(-0.2, 0.8, dep));
      plant(x, z, ag, Math.max(young ? 1.8 : 3, grow(ag, top * ek) * (0.8 + 0.4 * rnd())), sp, P.grp, false);
    }
  };
  recruit(Math.round(budget * 0.92), false);
  recruit(budget, true);
  //
  if (env.matchHost && grown.length) {
    const off = env.offLine || ((x, z) => (WV ? Math.max(0, depthOf(x, z) - WV.de) : 150));
    const sized = (h, o) => {
      //
      const far = ss(70, 260, off(o.x, o.z)),
        q = hash(Math.round(o.x * 4), Math.round(o.z * 4), S + 61),
        knee = 4.1 * mix(4.3, 6.5, far) * (0.85 + 0.3 * q),
        sp = 4.1 * mix(2.4, 3.5, far) * (0.8 + 0.4 * q);
      return h > knee ? knee + sp * (1 - Math.exp(-(h - knee) / (sp * 1.25))) : h;
    };
    for (const o of grown) {
      o.h0 = o.h;
      o.h = sized(o.h, o);
    }
    const side = (x, y, z) => {
      const g = WV && WV.proj(x, y, z);
      return g && g.x > 0 ? 1 : 0;
    };
    for (const sd of [0, 1]) {
      const A = lived
          .filter((t) => side(t.x, t.y, t.z) === sd)
          .map(H)
          .sort((a, b) => a - b),
        B = grown.filter((o) => side(o.x, o.y, o.z) === sd).sort((a, b) => a.h - b.h);
      if (A.length < 20 || B.length < 20) continue;
      B.forEach((o, i) => {
        const m = Math.min(O.maxTree, A[Math.floor((i / (B.length - 1)) * (A.length - 1))]);
        o.h = Math.max(1.5, m * O.hostScale * mix(1.12, 0.97, ss(8, 24, m)));
      });
    }
    if (coreSpan)
      for (const o of grown) if (band[o.k] > 1 && beyond[o.k] > 150) o.h = Math.max(o.h, Math.min(o.h0, 14));
    //
    let mean = 0;
    for (const o of grown) mean += grade(o.x, o.z);
    mean /= grown.length;
    for (const o of grown) {
      o.h *= Math.min(1.06, grade(o.x, o.z) / mean);
      if (coreSpan) {
        const q = G.at(roll, o.x, o.z);
        o.h *= o.h > 5 ? q * 1.04 : 1;
      }
    }
    //
    const q90 = (a) => a.sort((p, q) => p - q)[Math.floor(0.9 * (a.length - 1))];
    const ex = q90(grown.map((o) => o.h)) / Math.max(1, q90(lived.map(H)) * 0.97);
    for (const o of grown) {
      let h = sized(ex > 1 ? o.h / ex : o.h, o);
      if (h > O.maxTree * 0.8)
        h = O.maxTree * 0.8 + O.maxTree * 0.2 * (1 - Math.exp(-(h - O.maxTree * 0.8) / (O.maxTree * 0.3)));
      h = Math.max(1.5, h);
      if (h > o.h0) {
        //
        h = Math.max(o.h0, Math.min(h, maxH(o.x, o.y, o.z)));
        if (h > o.h0 && !fits(o.x, o.y, o.z, h, rad(h))) h = o.h0;
      }
      o.h = h;
    }
  }
  //
  const dens = G.arr();
  for (const o of grown) dens[o.k] += Math.min(1.5, o.h / 12);
  for (const t of held) {
    const k = G.idx(t.x, t.z);
    if (k >= 0) dens[k] += Math.min(1.5, H(t) / 12);
  }
  const den = G.blur(dens, 1),
    den2 = G.blur(dens, 3);
  const dd = grown
    .filter((o) => o.h > 8)
    .map((o) => G.at(den2, o.x, o.z))
    .sort((a, b) => a - b);
  const dref = dd.length ? Math.max(1e-4, dd[Math.floor(dd.length * 0.7)]) : 1;
  const around = (x, z) => {
    const r = 9;
    let ox = 0,
      oz = 0,
      s = 0,
      low = 0;
    for (let a = 0; a < 8; a++) {
      const ux = Math.cos(a * 0.7854),
        uz = Math.sin(a * 0.7854),
        v = G.at(den, x + ux * r, z + uz * r) / dref;
      ox -= ux * v;
      oz -= uz * v;
      s += v;
      if (v < 0.15) low++;
    }
    const here = G.at(den2, x, z) / dref;
    return { edge: sat(0.75 * (low / 6) + 0.45 * (1 - ss(0.2, 0.9, here))), ox, oz, here };
  };
  const eyes = [...keyViews.map((v) => v.p), ...(env.others || [])];
  const oddOk =
    env.oddOk ||
    ((x, y, z, h, form) =>
      form === 'sparse' ||
      form === 'deadtop' ||
      !eyes.some((p) => Math.hypot(x - p[0], z - p[2]) < (form === 'snag' ? 110 : 80)));
  let id = 0;
  if (!env.newId) for (const t of all) if (typeof t.id === 'number' && t.id > id) id = t.id;
  id += 200000;
  const has = (f) => f in sample;
  const wind = env.wind || [1, 0.3];
  const windA = Math.atan2(wind[1], wind[0]);
  const famHue = new Map();
  //
  const MV = mainV && (views.find((v) => v.role === 'backing' && v.key) || mainV);
  const settle = (set, goal, mixP) => {
    const fams = new Map();
    let nT = 0,
      nG2 = 0;
    for (const o of set) {
      const isG = o.sp === LARCH;
      if (o.h > 6) {
        nT++;
        if (isG) nG2++;
      }
      const key2 = o.grp * 2 + (isG ? 1 : 0);
      let f = fams.get(key2);
      if (!f) fams.set(key2, (f = { isG, m: [], n: 0, s: famMerit(o.x, o.z, o.k), dk: false }));
      o.mix = rnd() < mixP;
      f.m.push(o);
      if (o.h > 6 && !o.mix) f.n++;
    }
    const want = goal * nT,
      up = want > nG2;
    const list = [...fams.values()]
      .filter((f) => f.isG !== up && !(up && f.dk))
      .sort((a, b) => (up ? b.s - a.s : a.s - b.s));
    for (const f of list) {
      if (Math.abs(nG2 - want) < nT * 0.005 + 0.5) break;
      if (!f.n || f.n > 1.5 * Math.abs(nG2 - want)) continue;
      const to = up ? LARCH : pickCon(rnd());
      for (const o of f.m) if (!o.mix) o.sp = to;
      nG2 += up ? f.n : -f.n;
    }
  };
  //
  if (target > 0 && O.cluster) {
    const cs = new Map(),
      ck = (i, j) => i * 65536 + j,
      CS = 8;
    for (const o of grown) {
      const k = ck(Math.floor(o.x / CS), Math.floor(o.z / CS));
      (cs.get(k) || cs.set(k, []).get(k)).push(o);
      o.fs =
        famMerit(o.x, o.z, o.k) +
        (o.sp === LARCH ? 0.2 : 0) -
        (coreSpan ? 0.6 * G.at(farW, o.x, o.z) + (beyond[o.k] > 200 ? 0.4 : 0) : 0);
      o.rimmed =
        G.at(inside, o.x, o.z) < 0.02 || cover[o.k] < 0.45 || dark[o.k] > 0.55 || (band[o.k] > 1 && o.fs < 0.6);
      if (o.rimmed && o.sp === LARCH) o.sp = pickCon(rnd());
    }
    const near8 = (o) => {
      const r = [];
      const i0 = Math.floor(o.x / CS),
        j0 = Math.floor(o.z / CS);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const n of cs.get(ck(i0 + i, j0 + j)) || [])
            if (n !== o && n.h > 5 && (n.x - o.x) ** 2 + (n.z - o.z) ** 2 < 100) r.push(n);
      return r;
    };
    const N10 = grown.map(near8);
    grown.forEach((o, i) => {
      o.inn = !o.rimmed && N10[i].length >= 3;
      if (!o.inn && o.sp === LARCH) o.sp = pickCon(rnd());
    });
    const parts = [[], []];
    for (const o of grown) {
      const g = MV ? MV.proj(o.x, o.y, o.z) : null;
      parts[!g || g.x < 0 ? 0 : 1].push(o);
    }
    for (const P of parts) {
      const tall = P.filter((o) => o.h > 6);
      const want = Math.round(target * tall.length * (coreSpan ? (P === parts[0] ? 1.1 : 0.95) : 1));
      const c = tall.filter((o) => o.inn).sort((a, b) => b.fs - a.fs);
      const cut = c.length ? (c[Math.min(c.length - 1, Math.floor(want / 0.85))] || c[c.length - 1]).fs : 1e9;
      for (const o of P)
        if (o.inn && o.fs >= cut && rnd() < 0.85) o.sp = LARCH;
        else if (o.sp === LARCH) o.sp = pickCon(rnd());
      //
      let n = tall.filter((o) => o.sp === LARCH).length;
      for (let i = c.length - 1; i >= 0 && n > want; i--)
        if (c[i].sp === LARCH) {
          c[i].sp = pickCon(rnd());
          n--;
        }
      for (let i = Math.floor(want / 0.85); i < c.length && n < want; i++)
        if (c[i].sp !== LARCH && rnd() < 0.75) {
          c[i].sp = LARCH;
          n++;
        }
    }
    //
    const lone = grown.filter((o, i) => o.sp === LARCH && !N10[i].some((n) => n.sp === LARCH && n.h > 6));
    for (const o of lone) o.sp = pickCon(rnd());
    //
    //
    const R3 = mulberry(S + 77),
      small = (x, z) => {
        const a = x * CV.r[0] + z * CV.r[2],
          b = x * CV.f[0] + z * CV.f[2];
        return noise(a / 11, b / 28, S + 71) + 0.5 * noise(a / 22, b / 60, S + 72) + 0.2 * noise(a / 5, b / 10, S + 73);
      };
    grown.forEach((o, i) => {
      o.nb10 = N10[i];
      o.fs2 =
        small(o.x, o.z) +
        0.3 * clamp(planG[o.k], -0.7, 1) -
        (band[o.k] > 1 ? 0.5 : 0) -
        0.8 * ss(0.15, 0.8, dark[o.k]) +
        (env.larchAt ? 1.2 * ((env.larchAt(o.x, o.z) ?? 0.5) - 0.5) : 0);
    });
    const gold = new Set();
    for (const P of parts) {
      const tall = P.filter((o) => o.h > 6),
        want = tall.filter((o) => o.sp === LARCH).length;
      if (!want) continue;
      const c = tall.filter((o) => o.inn).sort((p, q) => q.fs2 - p.fs2);
      //
      const NS = 3,
        ux = (o) => (MV && MV.proj(o.x, o.y, o.z)?.x) || 0,
        strip = Array.from({ length: NS }, () => []);
      const byX = c.slice().sort((p, q) => ux(p) - ux(q));
      byX.forEach((o, i) => strip[Math.floor((i * NS) / byX.length)].push(o));
      c.forEach((o, i) => (o.rk = i / c.length));
      for (const Q of strip) {
        Q.sort((p, q) => q.fs2 - p.fs2).forEach((o, i) => (o.rk = mix(o.rk, i / Q.length, 0.75)));
      }
      c.sort((p, q) => p.rk - q.rk);
      const goal = want * 0.92;
      let n = 0,
        end = 0;
      for (; end < c.length && n < goal; end++) {
        const o = c[end];
        if (R3() < (o.rk < 0.15 ? 0.75 + 0.08 : 0.75 - 0.04)) {
          gold.add(o);
          n++;
        }
      }
      let pairs = 0;
      const maxPairs = Math.max(1, Math.round(want * 0.03));
      for (let i = end; i < c.length && pairs < maxPairs && n + 1 < want; i++) {
        const o = c[i];
        if (gold.has(o) || o.pr || R3() > 0.5) continue;
        if (o.nb10.filter((m) => gold.has(m)).length > 1 || band[o.k] > 1) continue;
        const m = o.nb10.find((m) => m.inn && m.h > 8 && !gold.has(m));
        if (!m) continue;
        gold.add(o);
        gold.add(m);
        o.sp2g = m.sp2g = true;
        for (const k of o.nb10) k.pr = true;
        n += 2;
        pairs++;
      }
      for (let i = end; i < c.length && n < want; i++)
        if (!gold.has(c[i]) && R3() < 0.75) {
          gold.add(c[i]);
          n++;
        }
      for (let i = 0; i < c.length && n < want; i++)
        if (!gold.has(c[i])) {
          gold.add(c[i]);
          n++;
        }
      for (const o of P)
        if (o.h <= 6 && o.inn && o.nb10.filter((m) => gold.has(m)).length >= 2 && R3() < 0.6) gold.add(o);
    }
    for (const o of grown) {
      o.sp3 = o.sp;
      if (gold.has(o) && o.nb10.some((m) => gold.has(m))) o.sp = LARCH;
      else if (o.sp === LARCH) o.sp = pickCon(R3());
    }
  } else if (target > 0) {
    if (MV) {
      const parts = [[], [], [], []];
      for (const o of grown) {
        const g = MV.proj(o.x, o.y, o.z);
        parts[g ? clamp(Math.floor((g.x + 1) * 2), 0, 3) : 0].push(o);
      }
      parts.forEach((p, i) => settle(p, target * [1.05, 0.95, 0.8, 1.15][i], 0.15));
    }
    settle(grown, target, 0.1);
  }
  for (const o of grown) {
    o.A = around(o.x, o.z);
    const i0 = Math.floor(o.x / HC),
      j0 = Math.floor(o.z / HC);
    let comp = 0,
      sup = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        for (const n of nb.get(key(i0 + i, j0 + j)) || []) {
          if (n === o) continue;
          const d = Math.hypot(n.x - o.x, n.z - o.z);
          if (d > 8) continue;
          const w = (1 - d / 8) * clamp(n.h / o.h, 0.3, 1.6);
          comp += w;
          if (n.h > o.h * 1.25) sup += w;
        }
    o.comp = comp;
    o.sup = sup;
  }
  //
  const rank = (get, set) => {
    const s = grown.slice().sort((a, b) => get(a) - get(b));
    s.forEach((o, i) => set(o, i / Math.max(1, s.length - 1)));
  };
  rank(
    (o) => o.comp + 0.6 * o.A.here + 0.4 * rnd(),
    (o, r) => (o.crowd = 0.05 + 0.9 * r),
  );
  rank(
    (o) => o.A.edge - 0.5 * G.at(inside, o.x, o.z) + 0.25 * rnd(),
    (o, r) => (o.edge = Math.pow(r, 1.8)),
  );
  //
  const cand = [],
    cand2 = [];
  for (const o of grown) {
    //
    o.ag = sat(
      o.h < 6
        ? 0.08 + 0.1 * rnd()
        : o.age < 0.4
          ? 0.2 + o.age * 0.4 + 0.08 * rnd()
          : 0.38 + (o.age - 0.4) * 0.75 + (rnd() - 0.5) * 0.3,
    );
    if (o.h < 8) continue;
    const pocket = ss(0.0, 0.6, noise(o.x / 18, o.z / 18, S + 16)),
      shel = back[o.k] * 1.5 + (dark[o.k] > 0.5 ? 1 : 0),
      old = ss(0.6, 0.95, o.ag),
      supN = ss(0.3, 1.8, o.sup);
    if (o.age > 0.3 && o.h >= 9) cand.push([rnd() + 0.7 * pocket + 0.6 * supN + 0.8 * old + 0.6 * (1 - o.q) - shel, o]);
    o.s2 = [
      0.55 * rnd() + 0.35 * supN + 0.3 * old,
      0.55 * rnd() + 0.6 * old * ((o.sp3 ?? o.sp) === LARCH ? 1 : 0.3) - (o.ag > 0.55 ? 0 : 1) + 0.2 * (1 - o.q),
      0.55 * rnd() + 0.45 * old + 0.25 * o.edge - (o.ag > 0.5 ? 0 : 1),
      0.55 * rnd() + 0.5 * o.edge + 0.3 * (1 - o.q) - (o.ag > 0.45 ? 0 : 1),
    ].map((v) => v - shel * 0.6);
    cand2.push(o);
  }
  cand.sort((a, b) => b[0] - a[0]);
  for (let i = 0, n = Math.round(grown.length * 0.03 * O.dead); i < cand.length && n > 0; i++) {
    const o = cand[i][1];
    if (oddOk(o.x, o.y, o.z, o.h, 'snag')) {
      o.form = 'snag';
      n--;
    }
  }
  [
    ['flagged', 0.008],
    ['broken', 0.015],
    ['deadtop', 0.022],
    ['sparse', 0.06],
  ].forEach(([form, sh], fi) => {
    const ix = 3 - fi;
    cand2.sort((a, b) => b.s2[ix] - a.s2[ix]);
    for (let i = 0, n = Math.round(grown.length * sh * O.odd); i < cand2.length && n > 0; i++) {
      const o = cand2[i];
      if (!o.form && oddOk(o.x, o.y, o.z, o.h, form)) {
        o.form = form;
        n--;
      }
    }
  });
  const count = { snag: 0, sparse: 0, deadtop: 0, flagged: 0, broken: 0 };
  const emit = [];
  for (const o of grown) {
    const D = lived[donor[o.k]],
      A = o.A,
      age = o.ag,
      crowd = o.crowd,
      edge = o.edge,
      sup = o.sup,
      form = o.form;
    const q = rnd(),
      q2 = rnd(),
      q3 = rnd();
    let h = o.h;
    if (form === 'snag') h = Math.max(6, Math.min(h * (0.7 + 0.3 * q3), 22));
    if (form === 'broken') h *= 0.78 + 0.12 * q;
    if (form) count[form]++;
    //
    const ol = Math.hypot(A.ox, A.oz);
    let la =
      ol > 0.2 ? Math.atan2(A.oz, A.ox) : fall[o.k] > 0.15 ? Math.atan2(-fallZ[o.k], -fallX[o.k]) : rnd() * 6.283;
    if (form === 'flagged') la = windA;
    la += gauss() * 0.3;
    const lean = Math.min(
      0.12,
      (rnd() < 0.15 + 0.25 * ss(0.2, 0.7, fall[o.k]) ? 0.07 + 0.05 * rnd() : 0.05 * rnd() * rnd()) *
        (0.7 + 0.4 * edge) +
        (form === 'snag' ? 0.03 * rnd() : 0),
    );
    const t = { ...D, x: o.x, y: o.y, z: o.z, species: o.sp };
    t[HK] = h;
    if (t.plant !== undefined) t.plant = undefined;
    if (t.second !== undefined || env.tag) t.second = true;
    Object.assign(t, { age, crowd, edge, lean, leanYaw: la, openYaw: -la, group: o.grp });
    if (form) t.form = form;
    else if (normalForm !== undefined) t.form = normalForm;
    else delete t.form;
    if (form === 'snag' && snagSp) t.species = 'snag';
    if (has('id')) t.id = env.newId ? env.newId() : ++id;
    if (has('yaw')) t.yaw = form === 'flagged' ? -la : rnd() * 6.2832;
    if (has('radius'))
      t.radius = form === 'snag' && snagSp ? 0.8 : rad(h) * mix(1.2, 0.8, crowd) * (0.85 + 0.3 * rnd());
    if (!famHue.has(o.grp)) famHue.set(o.grp, 0.25 + 0.55 * rnd());
    if (has('hue')) {
      const s3 = o.sp3 ?? o.sp;
      t.hue =
        s3 === LARCH
          ? sat(famHue.get(o.grp) + gauss() * 0.07 - (rnd() < 0.12 ? 0.25 : 0) + (age < 0.3 ? -0.06 : 0))
          : rnd();
      if (s3 !== o.sp) {
        const hq = (k) => hash(Math.round(o.x * 8), Math.round(o.z * 8), S + 80 + k);
        t.hue =
          o.sp === LARCH
            ? sat(
                famHue.get(o.grp) +
                  (hq(1) + hq(2) + hq(3) - 1.5) * 0.14 -
                  (hq(4) < 0.12 ? 0.25 : 0) -
                  (age < 0.3 ? 0.06 : 0),
              )
            : hq(1);
      }
    }
    if (has('vigor'))
      t.vigor =
        form === 'snag'
          ? 0
          : form === 'sparse'
            ? 0.35
            : clamp(0.95 - 0.3 * sat(sup / 2) - 0.2 * ss(0.8, 1, age) + 0.1 * q2, 0.3, 1);
    if (has('tint')) {
      const v = (0.8 + 0.38 * rnd()) * (dark[o.k] > 0.5 ? 0.92 : 1);
      t.tint = [v, v, v];
    }
    emit.push(t);
  }
  //
  let nScrub = 0;
  const wantS = O.scrub ? Math.min(O.scrubMax, Math.round(grown.length * +O.scrub)) : 0;
  for (let tries = 0; nScrub < wantS && tries < wantS * 3 && grown.length; tries++) {
    const P = grown[(rnd() * grown.length) | 0];
    if (views.length && dist[P.k] > (env.scrubReach ?? 380)) continue;
    const e = 5,
      gx = G.at(inside, P.x + e, P.z) - G.at(inside, P.x - e, P.z),
      gz = G.at(inside, P.x, P.z + e) - G.at(inside, P.x, P.z - e),
      l = Math.hypot(gx, gz) || 1;
    const d = P.r + 2 + 16 * rnd() * rnd(),
      cx = P.x - (gx / l) * d + gauss() * 4,
      cz = P.z - (gz / l) * d + gauss() * 4;
    const dep = G.at(inside, cx, cz);
    if (dep > 0.5 || noise(cx / 14, cz / 14, S + 17) < -0.05) continue;
    const m = 3 + ((rnd() * 7) | 0),
      k = G.idx(cx, cz);
    if (k < 0 || donor[k] < 0) continue;
    const fl = fall[k] || 1,
      ux = fall[k] > 0.1 ? fallX[k] / fl : 1,
      uz = fall[k] > 0.1 ? fallZ[k] / fl : 0;
    const lead = 1.2 + 1.1 * rnd() * rnd() + 0.3 * ss(-0.6, 0.2, dep);
    for (let i = 0; i < m && nScrub < wantS; i++) {
      const a = gauss() * 3.5,
        b = gauss() * 2,
        x = cx + ux * a - uz * b,
        z = cz + uz * a + ux * b;
      if (!ok0(x, z, 1.5) || seam(x, z) || nearEye(x, z) || (env.minGround && ground(x, z) < env.minGround)) continue;
      const y = heightAt(x, z),
        h = Math.min(2.5, Math.max(0.8, lead * (0.6 + 0.4 * rnd())));
      if (maxH(x, y, z) < h || !fits(x, y, z, h, h * 0.65)) continue;
      const t = {
        x,
        y,
        z,
        species: 'scrub',
        under: P.sp,
        age: 0.3 + 0.6 * rnd(),
        crowd: 0.5,
        edge: 1,
        lean: 0.05 * rnd(),
        leanYaw: rnd() * 6.283,
        group: P.grp,
      };
      t[HK] = h;
      if (has('id')) t.id = env.newId ? env.newId() : ++id;
      if (has('yaw')) t.yaw = rnd() * 6.2832;
      if (has('radius')) t.radius = h * 0.65;
      if (has('hue')) t.hue = rnd();
      if (normalForm !== undefined) t.form = normalForm;
      if (env.tag) t.second = true;
      if (has('tint')) Object.assign(t, { tint: [0.95, 0.88, 0.78], vigor: 0.7, hero: false, openYaw: -t.leanYaw });
      if (env.scrubAs === 'sapling') {
        t.scrub = true;
        t.species = rnd() < 0.3 ? P.sp : CON[CON.length - 1];
        t[HK] = Math.max(1.2, h * 1.2);
        t.radius = rad(t[HK]) * 1.3;
      }
      emit.push(t);
      nScrub++;
    }
  }
  for (const t of held) {
    if (t.hero || t.framing || !isLive(t) || keep0(t)) {
      out.push(t);
      continue;
    }
    const A = around(t.x, t.z);
    out.push(
      Object.assign({}, t, {
        age: t.age ?? sat(H(t) / 30),
        crowd: t.crowd ?? sat(A.here * 0.6),
        edge: A.edge,
        lean: t.lean ?? 0.01,
        host: true,
      }),
    );
    if (env.matchHost && !fitted(t) && !fore(t.x, t.y, t.z) && !nearEye(t.x, t.z) && H(t) > 10) {
      //
      const k = G.idx(t.x, t.z),
        r = hash(Math.round(t.x * 8), Math.round(t.z * 8), S + 62);
      const cw = core(t.x, t.z),
        c = out[out.length - 1];
      //
      const s =
        cw > 0.5
          ? 1 - 0.06 * sat(0.5 + noise((t.x * WV.r[0] + t.z * WV.r[2]) / 25, 3.3, S + 63))
          : Math.max(
              0.75,
              Math.min(1, 1 - 0.8 * O.grade * (k >= 0 ? deep(k) : 1)) * Math.min(1, k >= 0 ? roll[k] : 1) +
                0.06 * (r - 0.5),
            );
      c[HK] = Math.min(H(t), Math.max(10, (cw <= 0.5 && H(t) > 24 ? 24 + (H(t) - 24) * 0.4 : H(t)) * s));
      if (c.radius) c.radius *= c[HK] / H(t);
    }
  }
  for (const t of emit) out.push(t);
  if (env.stats) {
    const hs = grown.map((o) => o.h).sort((a, b) => a - b),
      pc = (p) => +(hs[Math.floor(p * (hs.length - 1))] || 0).toFixed(1);
    const tall = grown.filter((o) => o.h > 6);
    Object.assign(env.stats, {
      removed: gone.length,
      held: held.length,
      grown: grown.length,
      scrub: nScrub,
      forms: count,
      larch: +(tall.filter((o) => o.sp === LARCH).length / Math.max(1, tall.length)).toFixed(2),
      hostLarch: +(nGold / Math.max(1, nTall)).toFixed(2),
      h: [pc(0.1), pc(0.5), pc(0.9), pc(0.99)],
      cells: active.length,
      backing: back.reduce((s, v) => s + (v > 0.5), 0),
      fitted: trees.filter(fitted).length,
      core: coreSpan ? coreSpan.map((v) => +v.toFixed(2)) : null,
      ms: Math.round((globalThis.performance || Date).now() - t0),
    });
  }
  return out;
}
