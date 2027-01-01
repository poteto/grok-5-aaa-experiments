//
//
import * as G from '../../../world/geo/ascent.js';
import { VIEWS } from '../../../world/geo/ascent-views.js';
import { seamDist } from '../../../world/geo/forge-seam.js';
import { sat, mix, ss, vn, fbm, rng, gauss, ih } from '../noise.js';

const { PLAN, frame } = G;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const REACH = 460; //
//
const SEEN = VIEWS.filter((v) => (v.shot === 0 || v.shot === 2) && v.t < 12);
//
const stream = (pass, i, j = 0) => rng((ih(i, j, pass * 977 + 13) * 4294967296) | 0);

//
const HAB = {
  alpenrose: [0.08, 0.35, 0.02, 1.5],
  juniper: [0.05, -1, 0.01, 1.5],
  mugo: [0.15, 0.4, 0.015, 1.6],
  bilberry: [0.04, -1, 0.015, 1.4],
  bearberry: [0.02, -1, 0, 1.4],
  heather: [0.04, -1, 0.015, 1.4],
  sage: [0.06, 0.3, 0.02, 1.5],
  scrub: [0.1, 0.3, 0.03, 1.5],
  bramble: [0.08, 0.35, 0.03, 1.4],
  willow: [0.15, 0.2, 0.06, 1.4],
  alder: [0.2, 0.2, 0.06, 1.5],
  rowan: [0.15, 0.1, 0.06, 1.3],
  birch: [0.15, 0.1, 0.07, 1.3],
  fireweed: [0.05, -0.6, 0.07, 1.2],
  umbel: [0.05, 0.15, 0.06, 1.1],
  fern: [0.05, 0.4, 0.04, 1.3],
  tussock: [0.04, 0.4, 0.05, 1.6],
  fescue: [0.03, 0.5, 0.03, 1.6],
  sward: [0.04, -1, 0.04, 1.3],
  reedgrass: [0.05, -0.6, 0.08, 1.2],
  sedge: [0.05, 0.4, 0.05, 1.2],
  forb: [0.04, -0.6, 0.05, 1.2],
  dock: [0.03, 0.6, 0.01, 1.2],
  moss: [0.05, -1, 0, 1.4],
  spill: [0, 0, 0.03, 9],
  spillgrass: [0, 0, 0.04, 9],
  dBerry: [0.04, -1, 0.01, 1.4],
  dGrass: [0.04, -1, 0.04, 1.4],
  dMeadow: [0.04, -1, 0.05, 1.4],
  dHeath: [0.04, -1, 0.01, 1.4],
  dHerb: [0.05, -1, 0.06, 1.2],
  groveDark: [0.1, -1, 0.01, 1.5],
  grove: [0.15, -1, 0.03, 1.5],
  groveGold: [0.15, -1, 0.03, 1.5],
  groveRust: [0.08, -1, 0.01, 1.5],
  groveLine: [0.15, -1, 0.03, 1.6],
  groveWillow: [0.15, -1, 0.03, 1.3],
  gravel: [0.01, -1, 0, 1.1],
  talus: [0.08, -1, 0, 1.2],
  rubbly: [0.05, -1, 0, 1.3],
  bush: [0.1, 0.3, 0.03, 1.5],
  clump: [0.12, -1, 0.02, 1.6],
  band: [0.12, -1, 0.02, 1.6],
  wash: [0.05, -1, 0, 1.6],
  tongue: [0.05, -1, 0, 1.5],
  scree: [0.02, -1, 0, 1.3],
  stump: [0.05, 0.15, 0, 1.3],
  snapped: [0.1, 0.1, 0, 1.3],
  barklitter: [0, -1, 0, 1.1],
};

//
const COMM = {
  pasture: {
    near: [
      ['dGrass', 3],
      ['sward', 2],
      ['tussock', 2],
      ['dMeadow', 0.7],
    ],
    sp: 1.0,
    mid: 'dGrass',
    msp: 3.2,
    over: [
      ['scrub', 0.6],
      ['juniper', 1],
      ['reedgrass', 1.5],
      ['bramble', 0.5],
    ],
    ov: 0.05,
  },
  meadow: {
    near: [
      ['dMeadow', 3],
      ['dGrass', 3],
      ['tussock', 2],
      ['sward', 1],
    ],
    sp: 0.85,
    sc: 1.1,
    mid: 'dGrass',
    msp: 3,
    over: [
      ['reedgrass', 1],
      ['alpenrose', 1.5],
      ['umbel', 0.4],
      ['juniper', 1],
    ],
    ov: 0.05,
  },
  rose: {
    near: [
      ['alpenrose', 6],
      ['bilberry', 1],
    ],
    sp: 0.95,
    mid: 'groveDark',
    msp: 4.2,
    under: 'dBerry',
    over: [['mugo', 1]],
    ov: 0.02,
  },
  juniper: {
    near: [
      ['juniper', 6],
      ['fescue', 1],
    ],
    sp: 1.15,
    mid: 'groveDark',
    msp: 4.5,
    msy: 0.7,
    under: 'dGrass',
    over: [
      ['mugo', 1],
      ['scrub', 1],
    ],
    ov: 0.04,
  },
  berry: {
    near: [
      ['dBerry', 2],
      ['bilberry', 3],
    ],
    sp: 0.85,
    mid: 'groveRust',
    msp: 5,
    over: [
      ['alpenrose', 2],
      ['fern', 1],
    ],
    ov: 0.1,
  },
  heath: {
    near: [
      ['dHeath', 2],
      ['heather', 2],
      ['bearberry', 1.5],
    ],
    sp: 0.85,
    mid: 'groveRust',
    msp: 5.5,
    msy: 0.7,
    over: [
      ['juniper', 2],
      ['mugo', 0.5],
    ],
    ov: 0.1,
  },
  alder: {
    near: [
      ['alder', 5],
      ['scrub', 1],
    ],
    sp: 1.9,
    mid: 'groveLine',
    msp: 5,
    under: 'fern',
    line: 1,
  },
  willow: {
    near: [
      ['willow', 5],
      ['scrub', 1],
    ],
    sp: 1.7,
    mid: 'groveWillow',
    msp: 4.5,
    under: 'sedge',
    line: 1,
  },
  scrub: {
    near: [
      ['scrub', 5],
      ['bramble', 1.2],
    ],
    sp: 1.3,
    mid: 'grove',
    msp: 4.2,
    msy: 0.85,
    under: 'dGrass',
    over: [
      ['birch', 1],
      ['rowan', 0.4],
    ],
    ov: 0.03,
  },
  pine: {
    near: [
      ['mugo', 5],
      ['juniper', 1],
    ],
    sp: 2.0,
    mid: 'grove',
    msp: 5,
    msy: 0.8,
    under: 'dHeath',
  },
  fern: {
    near: [
      ['fern', 6],
      ['dock', 0.5],
    ],
    sp: 0.7,
    mid: 'groveDark',
    msp: 5.5,
    msy: 0.8,
    over: [['bramble', 1]],
    ov: 0.06,
  },
  herb: {
    near: [
      ['dHerb', 1.5],
      ['dMeadow', 1.5],
      ['reedgrass', 0.8],
      ['tussock', 1.5],
      ['dock', 0.6],
      ['forb', 0.6],
    ],
    sp: 1.0,
    mid: 'dHerb',
    msp: 3.5,
    over: [
      ['umbel', 2],
      ['fireweed', 0.8],
      ['bramble', 1.5],
    ],
    ov: 0.1,
  },
  weed: {
    near: [
      ['fireweed', 3],
      ['bramble', 1.5],
      ['tussock', 1],
    ],
    sp: 1.0,
    mid: 'groveGold',
    msp: 5.5,
    msy: 0.6,
    under: 'dGrass',
    over: [
      ['rowan', 1],
      ['birch', 1],
    ],
    ov: 0.04,
  },
  sage: {
    near: [
      ['sage', 5],
      ['fescue', 1.5],
    ],
    sp: 0.9,
    mid: 'groveDark',
    msp: 5.5,
    msy: 0.8,
    under: 'fescue',
  },
  gold: {
    near: [
      ['birch', 2],
      ['willow', 2],
      ['bramble', 1],
    ],
    sp: 1.8,
    mid: 'groveGold',
    msp: 4.5,
    under: 'dGrass',
  },
  sedge: {
    near: [
      ['sedge', 5],
      ['dock', 1],
    ],
    sp: 0.75,
    mid: 'dGrass',
    msp: 3.5,
    over: [
      ['willow', 1],
      ['umbel', 1],
    ],
    ov: 0.06,
  },
  talus: {
    near: [
      ['bearberry', 2],
      ['fescue', 2],
      ['bilberry', 1],
    ],
    sp: 1.8,
    mid: 'groveRust',
    msp: 8,
    msy: 0.6,
    stony: 1,
  },
};

//
const ALIAS = {
  heather: ['bilberry', 1],
  sage: ['alpenrose', 0.8],
  umbel: ['reedgrass', 1.1],
  dock: ['fern', 0.7],
  dHeath: ['dBerry', 1.1],
};
//
const tall = (M) => (M.body ? M.body[0] : M.hi[1]),
  wide = (M) => (M.body ? M.body[1] : M.r);
//
const RUST = 0,
  GOLD = 1,
  ROWAN = 2,
  BIRCH = 3,
  SCRUB = 4,
  DARK = 5,
  BRAMBLE = 6,
  STRAW = 7,
  LUSH = 8,
  OCHRE = 9,
  WINE = 10,
  WILLOW = 11,
  ALDER = 12,
  BERRY = 13;
const col = (a, b = a) => a + 16 * b;

//
function torrent(T) {
  const end = G.TORRENT_END ?? 500,
    u0 = end - 40,
    u1 = -110,
    st = 3,
    P = G.torrentPath ? G.torrentPath(u0, u1, st) : [];
  const n = P.length,
    Y = P.map((p) => T.heightAt(p[0], p[2]));
  for (let it = 0; it < 3; it++) for (let i = 1; i < n - 1; i++) Y[i] = (Y[i - 1] + 2 * Y[i] + Y[i + 1]) / 4;
  const S = P.map((p, i) => {
    const a = P[Math.max(0, i - 2)],
      b = P[Math.min(n - 1, i + 2)],
      u = u0 - i * st;
    let dx = b[0] - a[0],
      dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const hw = p[3] * (0.8 + 0.35 * (G.vn ? G.vn(u / 22, 2, 612) : 0)) * (u < 0 ? 0.7 : 1),
      E = hw * 2.6;
    const lift = clamp(
      0.5 * (T.heightAt(p[0] - dz * E, p[2] + dx * E) + T.heightAt(p[0] + dz * E, p[2] - dx * E)) - Y[i],
      -1,
      4,
    );
    //
    const surf = (o) => {
      const x = o / E;
      return Y[i] + 0.4 - x * x * (0.5 - lift);
    };
    return {
      u,
      x: p[0],
      z: p[2],
      y: Y[i] + 0.4,
      hw,
      hw0: p[3],
      dx,
      dz,
      surf,
      slope: (Y[Math.max(0, i - 2)] - Y[Math.min(n - 1, i + 2)]) / (4 * st),
      on: ss(0, 80, u0 - u) * ss(0, 60, u - u1) * (1 - ss(4, 10, Y[i] - p[1])),
    };
  });
  //
  S.forEach((q, i) => {
    const a = S[Math.max(0, i - 5)],
      b = S[Math.min(n - 1, i + 5)];
    q.bend = a.dx * b.dz - a.dz * b.dx;
  });
  return S;
}

export function survey(ctx) {
  const T = ctx.terrain,
    L = ctx.layout,
    F = ctx.forest || {};
  const SR = T.shelfRock,
    top = SR?.topAt,
    other = T.rockTopAt;
  const rockTop = (x, z) => {
    let r = top ? top(x, z) : null;
    if (r == null && other) r = other(x, z);
    return r != null && Number.isFinite(r) ? r : null;
  };
  const H = (x, z) => {
    const h = T.heightAt(x, z),
      r = rockTop(x, z);
    return r != null && r > h ? r : h;
  };
  const river = torrent(T);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  const grow = (x, z) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  };
  for (let s = PLAN.s0 + 40; s <= PLAN.s1; s += 20)
    for (const l of [-100, 60]) {
      const p = L.trackAt(s, l, 0);
      grow(p[0], p[2]);
    }
  for (let u = 0; u <= REACH + 20; u += 30) for (const v of [-110, 130]) grow(...G.valleyXZ(u, v));
  for (const q of river)
    if (q.u > 0 && q.u < REACH + 10) {
      grow(q.x - 40, q.z - 40);
      grow(q.x + 40, q.z + 40);
    }
  const C = 2.5;
  x0 = Math.floor(x0 / C) * C;
  z0 = Math.floor(z0 / C) * C;
  const NX = Math.min(260, Math.ceil((x1 - x0) / C)),
    NZ = Math.min(260, Math.ceil((z1 - z0) / C)),
    N = NX * NZ;
  const f = () => new Float32Array(N);
  const S = {
    C,
    x0,
    z0,
    NX,
    NZ,
    N,
    H,
    rockTop,
    river,
    h: f(),
    gx: f(),
    gz: f(),
    sl: f(),
    hol: f(),
    flow: f(),
    rock: f(),
    scree: f(),
    moist: f(),
    wet: f(),
    can: f(),
    dist: f(),
    ava: f(),
    px: f(),
    cap: f().fill(99),
    s: f(),
    lat: f(),
    rail: f(),
    w: f(),
    tdist: f().fill(99),
    onrock: f(),
    sun: f(),
    pri: f(),
    clear: f(),
    larch: f(),
    floor: f(),
    taken: f(),
    mead: f(),
    edge: f(),
    vu: f(),
    vv: f(),
    tv: f(),
    rise: f(),
    see: f(),
    hill: f(),
    open: f(),
  };
  S.cell = (x, z) => {
    const i = Math.floor((x - x0) / C),
      j = Math.floor((z - z0) / C);
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
  };
  S.cx = (k) => x0 + ((k % NX) + 0.5) * C;
  S.cz = (k) => z0 + (Math.floor(k / NX) + 0.5) * C;
  for (let k = 0; k < N; k++) S.h[k] = H(S.cx(k), S.cz(k));
  const at = (i, j) => S.h[clamp(j, 0, NZ - 1) * NX + clamp(i, 0, NX - 1)];
  const each = (x, z, r, fn) => {
    const ci = (x - x0) / C - 0.5,
      cj = (z - z0) / C - 0.5,
      rc = Math.ceil(r / C);
    for (let b = -rc; b <= rc; b++)
      for (let a = -rc; a <= rc; a++) {
        const i = Math.round(ci) + a,
          j = Math.round(cj) + b;
        if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const d = Math.hypot(i - ci, j - cj) * C;
        if (d <= r) fn(j * NX + i, d);
      }
  };
  S.each = each;
  const order = Uint32Array.from({ length: N }, (_, i) => i).sort((a, b) => S.h[b] - S.h[a]);
  S.flow.fill(1);
  for (const k of order) {
    const i = k % NX,
      j = (k / NX) | 0;
    let best = -1,
      bd = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const ii = i + a,
          jj = j + b;
        if ((a || b) && ii >= 0 && jj >= 0 && ii < NX && jj < NZ) {
          const q = jj * NX + ii,
            d = (S.h[k] - S.h[q]) / (a && b ? 1.41 : 1);
          if (d > bd) {
            bd = d;
            best = q;
          }
        }
      }
    if (best >= 0) S.flow[best] += S.flow[k];
  }
  S.tq = new Int16Array(N).fill(-1);
  river.forEach((q, i) =>
    each(q.x, q.z, q.hw * 1.7 + 24, (k, d) => {
      const e = d - q.hw * 1.6;
      if (e < S.tdist[k]) {
        S.tdist[k] = e;
        S.tq[k] = i;
      }
    }),
  ); //
  //
  S.chan = (x, z) => {
    const k = S.cell(x, z),
      i0 = k < 0 ? -1 : S.tq[k];
    if (i0 < 0) return 99;
    let m = 99;
    for (let i = Math.max(0, i0 - 6); i < Math.min(river.length - 1, i0 + 6); i++) {
      const a = river[i],
        b = river[i + 1],
        ex = b.x - a.x,
        ez = b.z - a.z,
        t = sat(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1));
      m = Math.min(m, Math.hypot(x - a.x - ex * t, z - a.z - ez * t) - Math.max(a.hw0, a.hw) * 1.2 - 2);
    }
    return m;
  };
  S.trees = [];
  for (const t of F.trees || []) {
    if (!(t.height >= 1.5) || t.x < x0 || t.z < z0 || t.x > x0 + NX * C || t.z > z0 + NZ * C) continue;
    S.trees.push(t);
    const r = clamp(t.radius || t.height * 0.2, 1.5, 6),
      la = t.species === 'larch';
    each(t.x, t.z, r, (k, d) => {
      S.can[k] += 0.5 * (1 - d / r) + 0.15;
      if (la) S.larch[k] += 0.5;
    });
  }
  //
  {
    const D = S.edge.fill(99);
    for (const t of S.trees)
      if (t.height > 5) {
        const k = S.cell(t.x, t.z);
        if (k >= 0) D[k] = 0;
      }
    const sw = (k, q, d) => {
      if (D[q] + d < D[k]) D[k] = D[q] + d;
    };
    for (let j = 1; j < NZ - 1; j++)
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        sw(k, k - 1, C);
        sw(k, k - NX, C);
        sw(k, k - NX - 1, C * 1.4);
        sw(k, k - NX + 1, C * 1.4);
      }
    for (let j = NZ - 2; j > 0; j--)
      for (let i = NX - 2; i > 0; i--) {
        const k = j * NX + i;
        sw(k, k + 1, C);
        sw(k, k + NX, C);
        sw(k, k + NX + 1, C * 1.4);
        sw(k, k + NX - 1, C * 1.4);
      }
  }
  //
  const views = SEEN.filter(
    (v, i) => i % 2 === 0 || i === SEEN.length - 1 || SEEN[i + 1].shot !== v.shot || SEEN[i - 1].shot !== v.shot,
  );
  const hAt = (x, z) => {
    const k = S.cell(x, z);
    return k < 0 ? -1e9 : S.h[k];
  };
  const sun = L.SUN_DIR,
    sl_ = Math.hypot(sun[0], sun[2]);
  const V = PLAN.viaduct,
    land = PLAN.landing,
    EYE = G.EYE || [-74, 4, 30];
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        x = S.cx(k),
        z = S.cz(k),
        y = S.h[k];
      const wd = -seamDist(x, z);
      if (wd <= 0) continue;
      S.w[k] = 0.5 + 0.5 * ss(0, 4, wd);
      const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * C),
        gz = (at(i, j + 1) - at(i, j - 1)) / (2 * C);
      S.gx[k] = gx;
      S.gz[k] = gz;
      S.sl[k] = Math.hypot(gx, gz);
      const ring = (r) => (at(i + r, j) + at(i - r, j) + at(i, j + r) + at(i, j - r)) / 4 - y;
      S.hol[k] = ring(2) / 5 + ring(5) / 25;
      const fr = frame(x, z),
        s = fr.s,
        lat = fr.lat;
      S.s[k] = s;
      S.lat[k] = lat;
      S.rail[k] = fr.rail;
      let best = 0;
      for (const v of views) {
        const q = v.proj(x, y + 0.5, z);
        if (!q || Math.abs(q.x) > 1.15 || Math.abs(q.y) > 1.2) continue;
        const p = 540 / (v.th * q.w);
        if (p <= best) continue;
        const dx = v.p[0] - x,
          dy = v.p[1] - y - 1,
          dz = v.p[2] - z,
          dl = Math.hypot(dx, dz);
        let hid = false;
        for (let t = 5; t < Math.min(dl, 200); t += 4 + t * 0.1) {
          const u = t / dl;
          if (hAt(x + dx * u, z + dz * u) > y + 1.5 + dy * u + 0.5) {
            hid = true;
            break;
          }
        }
        if (!hid) best = p;
      }
      S.px[k] = best;
      const dA = Math.abs(lat),
        nearL = ss(land.s0 - 22, land.s0 - 6, s) * (1 - ss(30, 60, dA)),
        abut = Math.max(1 - ss(10, 40, Math.abs(s - V.s0)), 1 - ss(10, 40, Math.abs(s - V.s1))) * (1 - ss(20, 50, dA));
      const under = s > V.s0 && s < V.s1 ? 1 - ss(lat < 0 ? 40 : 15, lat < 0 ? 90 : 45, dA) : 0;
      const far = Math.hypot(x - EYE[0], z - EYE[2]);
      const ceil = G.crownCeil ? G.crownCeil(x, z) : 1e9;
      S.clear[k] = ceil < 1e8 ? 1 - ss(4, 14, ceil - y) : 0;
      //
      if (ceil < 1e8) S.cap[k] = Math.max(mix(2.2, 4.5, ss(50, 200, far)), ceil - y);
      S.pri[k] = Math.max(nearL, abut * 0.9, under * 0.7, S.clear[k] * 0.5 * (1 - ss(250, 450, far)));
      if (best <= 0 && S.pri[k] <= 0 && !(S.tdist[k] < 20 && S.lat[k] < 40)) {
        S.w[k] = 0;
        continue;
      }
      const cv = T.coverAt?.(x, z) || {},
        rt = rockTop(x, z),
        th = T.heightAt(x, z);
      S.onrock[k] = rt != null && rt > th - 0.2 ? 1 : 0;
      G.ascentAt(x, z, th);
      const I = G.info;
      const own = SR?.topAt && SR.topAt(x, z) != null;
      const turf = own && SR.turfAt ? SR.turfAt(x, z) || 0 : 0;
      S.scree[k] = sat(
        Math.max(
          T.screeAt?.(x, z) || 0,
          cv.scree || 0,
          (I.scree || 0) * 0.8,
          own && SR.talusAt ? SR.talusAt(x, z) || 0 : 0,
        ),
      );
      S.rock[k] = S.onrock[k] ? 1 - turf : sat(Math.max(T.rockAt?.(x, z) || 0, (cv.rock || 0) - (cv.scree || 0)));
      S.floor[k] = I.floor || 0;
      if (G.valley && lat < 0) {
        //
        const Vf = G.valley(x, z),
          u = Vf.u,
          sd = Vf.v - (G.torrentV ? G.torrentV(u) : 0),
          tv = Math.abs(sd),
          wob = 10 * vn(x / 30, z / 30, 401);
        S.vu[k] = u;
        S.vv[k] = Vf.v;
        S.tv[k] = sd;
        S.rise[k] = y - Vf.y;
        //
        S.hill[k] =
          ss(4, 14, sd) *
          ss(70, 100, u) *
          (1 - ss(320, 350, u)) *
          (1 - ss(110, 140, Vf.v)) *
          Math.max(ss(2, 7, y - Vf.y), ss(0.2, 0.4, S.sl[k]) * ss(10, 20, sd));
        const reach = Math.max(22, Vf.w * 0.75) + wob;
        S.mead[k] =
          ss(70, 100, u) *
          ss(0.4, 0.8, S.floor[k]) *
          (1 - ss(reach - 8, reach + 8, tv)) *
          (1 - ss(Vf.w * 0.8, Vf.w + 10, Math.abs(Vf.v) + wob)) *
          ss(4, 14, S.edge[k] + wob * 0.4);
      }
      S.wet[k] = Math.max(1 - ss(0, 14, S.tdist[k]), (cv.wet || 0) * 0.7);
      const fl = sat(Math.log2(S.flow[k]) / 7);
      S.sun[k] = sat(0.5 - (1.2 * (gx * sun[0] + gz * sun[2])) / sl_);
      S.moist[k] = sat(
        0.35 +
          0.9 * S.hol[k] +
          0.35 * fl +
          0.6 * S.wet[k] -
          0.3 * (S.sun[k] - 0.5) -
          0.2 * ss(0.6, 1.4, S.sl[k]) +
          0.12 * S.floor[k] +
          0.15 * ((cv.lush ?? 0.5) - 0.5),
      );
      S.ava[k] = sat(Math.max(I.chute || 0, F.avalancheAt?.(x, z) || 0));
      const bedNear = Math.abs(y - fr.rail) < 4 ? 1 - ss(3, 14, dA) : 0;
      S.dist[k] = sat(Math.max(bedNear, I.bed || 0, I.yard || 0, 0.6 * abut * (1 - ss(5, 16, dA))));
    }
  //
  for (const v of VIEWS) {
    if (v.shot === 3 || v.t > 12) continue;
    for (let o = 2; o >= -40; o -= 2.5) {
      const e = L.trackAt(v.front + o, 1.2, 0.15),
        dx = e[0] - v.p[0],
        dz = e[2] - v.p[2],
        l = Math.hypot(dx, dz),
        n = Math.ceil(l / 1.2);
      for (let q = 0; q <= n; q++) {
        const u = q / n,
          x = v.p[0] + dx * u,
          z = v.p[2] + dz * u,
          yl = mix(v.p[1], e[1], u),
          r = 1;
        const ci = Math.floor((x - x0) / C),
          cj = Math.floor((z - z0) / C);
        for (let b = -r; b <= r; b++)
          for (let a = -r; a <= r; a++) {
            const i = ci + a,
              j = cj + b;
            if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
            const k = j * NX + i,
              c = yl - S.h[k] - 0.1;
            if (c < S.cap[k]) S.cap[k] = c;
          }
      }
    }
    each(v.p[0], v.p[2], 10, (k, d) => {
      S.cap[k] = Math.min(S.cap[k], Math.max(0.4, v.p[1] - S.h[k] - 1.2 + 0.05 * d));
    });
  }
  //
  const wtop = (S.wtop = f().fill(1e9)),
    wfl = (S.wfl = f().fill(0.45));
  S.wcap = f().fill(99);
  const eyes = SEEN;
  for (const q of river) {
    q.near = 0;
    q.seen = 0;
    q.side = 0;
  }
  const path = new Int32Array(600),
    ph = new Float32Array(600),
    arches = ctx.works?.ascent?.arches;
  //
  const walled = (k, yl) => {
    if (!S.w[k] || Math.abs(S.lat[k]) > (V.deckHalf || 2.7) || S.s[k] < V.s0 - 2 || S.s[k] > V.s1 + 2) return false;
    const up = yl - S.rail[k];
    if (up > 0.3) return false;
    if (!arches?.length) return up > -3;
    return !arches.some((a) => {
      const d = Math.abs(S.s[k] - a.s);
      return d < a.r + 1 && up < a.spring + Math.sqrt(Math.max(0, a.r * a.r - Math.min(d, a.r) ** 2)) + 1;
    });
  };
  //
  const train = (k, yl, v) => {
    if (!S.w[k] || Math.abs(S.lat[k]) > 1.3 || S.s[k] > v.front - 3 || S.s[k] < v.front - 100) return false;
    const up = yl - S.rail[k];
    return up > 0.8 && up < 3.2;
  };
  for (let i = 0; i < river.length; i++) {
    const q = river[i];
    if (q.u < -6 || q.u > REACH || q.on < 0.1) continue;
    for (let e = 0; e < eyes.length; e++) {
      if ((i + e) % 2 && q.u > 200) continue;
      const v = eyes[e],
        pr = v.proj(q.x, q.y, q.z);
      if (!pr || Math.abs(pr.x) > 1.1 || Math.abs(pr.y) > 1.1) continue;
      const dx = v.p[0] - q.x,
        dz = v.p[2] - q.z,
        dl = Math.hypot(dx, dz),
        ux = dx / dl,
        uz = dz / dl,
        tol = 1 + dl * 0.006;
      //
      const W2 = Math.max(q.hw, (1.6 * v.th * pr.w) / 540) * 1.5,
        m = clamp(Math.ceil(W2 * 1.2), 2, 8);
      let vis = false;
      for (let j = 0; j <= m; j++) {
        const o = mix(-W2, W2, j / m),
          x = q.x - q.dz * o,
          z = q.z + q.dx * o,
          y0 = Math.max(Math.min(q.y, q.surf(o)), q.y - 0.3),
          rise = (v.p[1] - y0) / dl;
        let n = 0,
          hid = false;
        for (let t = 0; t < dl - 3 && n < 600; t += 1.8) {
          const k = S.cell(x + ux * t, z + uz * t);
          if (k < 0) continue;
          const yl = y0 + rise * t + 0.1,
            over = S.h[k] - yl;
          //
          if (over > tol + (t < 8 ? 1.5 : 0.6 * S.sl[k]) || walled(k, yl) || train(k, yl, v)) {
            hid = true;
            break;
          }
          if (over > -10) {
            path[n] = k;
            ph[n++] = yl;
          }
        }
        if (hid) continue;
        vis = true;
        for (let a = 0; a < n; a++) {
          const k = path[a];
          if (ph[a] < wtop[k]) wtop[k] = ph[a];
          //
          const fl = 0.008 * v.th * Math.hypot(S.cx(k) - v.p[0], S.cz(k) - v.p[2]);
          if (fl < wfl[k]) wfl[k] = fl;
        }
      }
      if (vis) {
        q.near += -q.dz * ux + q.dx * uz;
        q.seen++;
      }
    }
  }
  for (let k = 0; k < N; k++) if (wtop[k] < 1e8) S.wcap[k] = wtop[k] - S.h[k];
  //
  const nr = river.map((q) =>
    q.seen
      ? q.near / q.seen
      : (-q.dz * (EYE[0] - q.x) + q.dx * (EYE[2] - q.z)) / (Math.hypot(EYE[0] - q.x, EYE[2] - q.z) || 1),
  );
  river.forEach((q, i) => {
    let s = 0,
      w = 0;
    for (let j = -4; j <= 4; j++) {
      const a = river[clamp(i + j, 0, river.length - 1)],
        g = a.seen ? 1 : 0.2;
      s += nr[clamp(i + j, 0, river.length - 1)] * g;
      w += g;
    }
    s /= w;
    q.side = s > 0 ? 1 : -1;
    q.both = Math.abs(s) < 0.2;
    if (q.u < -6 || q.u > REACH) return;
    for (const sd of q.both ? [-1, 1] : [q.side])
      for (let o = 0; o <= 12; o += 2) {
        const d = sd * (q.hw * 1.4 + o),
          k = S.cell(q.x - q.dz * d, q.z + q.dx * d);
        if (k >= 0) S.wcap[k] = Math.min(S.wcap[k], 0.4 + Math.max(0, o - 7) * 0.25);
      }
  });
  //
  {
    const m3 = eyes.filter((v, i) => v.shot === 2 && i % 2 === 1);
    for (let k = 0; k < N; k++) {
      const m = S.mead[k];
      if (m <= 0.05) continue;
      S.wcap[k] = Math.min(S.wcap[k], mix(3, 0.7, ss(0.1, 0.7, m)));
      if (m < 0.7 || (k % NX) % 4 || ((k / NX) | 0) % 4) continue;
      const x = S.cx(k),
        y = S.h[k] + 1.0,
        z = S.cz(k);
      for (const v of m3) {
        const pr = v.proj(x, y, z);
        if (!pr || Math.abs(pr.x) > 1 || Math.abs(pr.y) > 1) continue;
        const dx = v.p[0] - x,
          dz = v.p[2] - z,
          dl = Math.hypot(dx, dz),
          rise = (v.p[1] - y) / dl;
        let n = 0,
          hid = false;
        for (let t = 4; t < dl - 8 && n < 600; t += 2.2) {
          const q = S.cell(x + (dx / dl) * t, z + (dz / dl) * t);
          if (q < 0) continue;
          const yl = y + rise * t,
            over = S.h[q] - yl;
          if (over > 0.5 || train(q, yl, v)) {
            hid = true;
            break;
          }
          if (over > -4) {
            path[n] = q;
            ph[n++] = yl;
          }
        }
        if (!hid)
          for (let a = 0; a < n; a++) {
            const q = path[a];
            if (S.edge[q] < 8) continue;
            S.wcap[q] = Math.min(S.wcap[q], Math.max(0.8, ph[a] - S.h[q]));
          }
      }
    }
  }
  //
  const BW = (NX >> 3) + 1;
  S.wnear = new Uint8Array(BW * ((NZ >> 3) + 1));
  S.BW = BW;
  for (let k = 0; k < N; k++)
    if (S.wcap[k] < 50) {
      const i = (k % NX) >> 3,
        j = ((k / NX) | 0) >> 3;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++)
          if (i + a >= 0 && i + a < BW && j + b >= 0 && (j + b) * BW < S.wnear.length)
            S.wnear[(j + b) * BW + i + a] = 1;
    }
  //
  S.bare = () => false;
  if (top && SR.box) {
    const [bx, bz, ex, ez] = SR.box,
      W_ = Math.ceil(ex - bx),
      D_ = Math.ceil(ez - bz),
      M = new Uint8Array(W_ * D_),
      west = (PLAN.crossing?.s ?? -153) - 12;
    for (let j = 0; j < D_; j++)
      for (let i = 0; i < W_; i++) {
        const x = bx + i + 0.5,
          z = bz + j + 0.5,
          r = top(x, z);
        if (r == null || !Number.isFinite(r)) continue;
        const d = r - T.heightAt(x, z);
        if (d < -0.2) continue;
        const k = S.cell(x, z),
          s = k >= 0 && S.w[k] > 0 ? S.s[k] : frame(x, z).s;
        if (s < west) {
          if (d > 0.5)
            for (let b = -2; b <= 2; b++)
              for (let a = -2; a <= 2; a++)
                if (a * a + b * b < 6 && i + a >= 0 && i + a < W_ && j + b >= 0 && j + b < D_)
                  M[(j + b) * W_ + i + a] = 2;
        } else if (!M[j * W_ + i]) M[j * W_ + i] = 1;
      }
    S.bare = (x, z, r = 0) => {
      const i = Math.floor(x - bx),
        j = Math.floor(z - bz);
      if (i < -r || j < -r || i > W_ + r || j > D_ + r) return false;
      const at = (a, b) => (a >= 0 && b >= 0 && a < W_ && b < D_ ? M[b * W_ + a] : 0);
      const m0 = at(i, j);
      if (m0 === 2) return true;
      if (m0 || at(i + 1, j) === 1 || at(i - 1, j) === 1 || at(i, j + 1) === 1 || at(i, j - 1) === 1) {
        const t = top(x, z);
        if (t != null && !((SR.turfAt?.(x, z) || 0) > 0.4) && t - T.heightAt(x, z) > -0.2) return true;
      }
      const q = Math.round(r);
      if (q < 1) return false;
      const p = Math.round(q * 0.7);
      return (
        at(i + q, j) === 2 ||
        at(i - q, j) === 2 ||
        at(i, j + q) === 2 ||
        at(i, j - q) === 2 ||
        at(i + p, j + p) === 2 ||
        at(i - p, j - p) === 2 ||
        at(i + p, j - p) === 2 ||
        at(i - p, j + p) === 2
      );
    };
    for (let k = 0; k < N; k++) if (S.bare(S.cx(k), S.cz(k))) S.w[k] = 0;
  }
  //
  //
  {
    const ev = SEEN.filter((v, i) => i % 2 === 0 || i === SEEN.length - 1),
      crown = f().fill(-1e9);
    for (const t of S.trees) {
      if (t.height < 4) continue;
      const r = Math.max(2, (t.radius || t.height * 0.22) * 1.1),
        y = Number.isFinite(t.y) ? t.y : H(t.x, t.z);
      each(t.x, t.z, r, (k, d) => {
        crown[k] = Math.max(crown[k], y + t.height * (1 - (0.5 * d) / r));
      });
    }
    for (let j = 0; j < NZ; j += 2)
      for (let i = 0; i < NX; i += 2) {
        const k = j * NX + i;
        if (S.w[k] <= 0 || S.px[k] <= 0 || S.lat[k] > -30) continue;
        const x = S.cx(k),
          y = S.h[k] + 1,
          z = S.cz(k);
        let b = 0,
          n = 0,
          m = 0;
        for (const v of ev) {
          const p = v.proj(x, y, z);
          if (!p || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.x < (v.shot === 2 ? -0.2 : -0.1)) continue;
          const s = 540 / (v.th * p.w);
          const dx = v.p[0] - x,
            dy = v.p[1] - y,
            dz = v.p[2] - z,
            dl = Math.hypot(dx, dz);
          let hid = false,
            tr = 0;
          for (let t = 4; t < dl - 8; t += t > dl - 60 ? 3 : t < 60 ? 3 : 8) {
            const q = S.cell(x + (dx / dl) * t, z + (dz / dl) * t);
            if (q < 0) continue;
            const yl = y + (dy * t) / dl;
            if (t > 6 && (S.h[q] > yl + 0.4 || train(q, yl, v))) {
              hid = true;
              break;
            }
            if (crown[q] > yl + 0.5) tr++;
          }
          if (!hid) {
            b = Math.max(b, s);
            n++;
            if (tr < 2) m += p.x > 0.85 ? 0.5 : 1;
          }
        }
        S.see[k] = b;
        S.open[k] = n ? Math.min(1, (1.6 * m) / ev.length) : 0;
      }
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++)
        if ((i | j) & 1) {
          const k = j * NX + i,
            a = (j & ~1) * NX + (i & ~1);
          if (S.w[k] > 0) {
            S.see[k] = Math.max(S.see[a], i + 2 < NX ? S.see[a + 2] : 0, j + 2 < NZ ? S.see[a + 2 * NX] : 0);
            S.open[k] = Math.max(S.open[a], i + 2 < NX ? S.open[a + 2] : 0, j + 2 < NZ ? S.open[a + 2 * NX] : 0);
          }
        }
  }
  for (const A of L.VIEW_AREAS || [])
    for (const g of A.regions || [A.region])
      if (g?.center)
        each(g.center[0], g.center[2], g.radius, (k) => {
          S.cap[k] = Math.min(S.cap[k], g.center[1] - g.radius - S.h[k]);
        });
  return S;
}

export function place(ctx, D, S) {
  const T = ctx.terrain,
    L = ctx.layout,
    W = ctx.works || {},
    { H } = S;
  //
  let R = stream(0, 0);
  const seed = (pass, i, j = 0) => (R = stream(pass, i, j));
  const cellSeed = (pass, k) => seed(pass, Math.round(S.cx(k) / S.C - 0.5), Math.round(S.cz(k) / S.C - 0.5));
  S.taken.fill(0);
  const dens = +(ctx.param?.('asc.cover', 1) ?? 1);
  const K = {};
  let ti = 0;
  for (const k of D.kinds) {
    K[k.name] = { ...k, t0: ti };
    ti += k.v.length;
  }
  for (const n in ALIAS) if (!K[n] && K[ALIAS[n][0]]) K[n] = { ...K[ALIAS[n][0]], k: ALIAS[n][1] };
  const out = [],
    tm = [],
    count = {};
  const WA = W.ascent && typeof W.ascent === 'object' ? W.ascent : null;
  const V = { ...PLAN.viaduct, ...(WA || {}) },
    GAL = { ...PLAN.gallery, ...(WA?.gallery || {}) };
  const span = (V.s1 - V.s0) / (PLAN.viaduct.spans || 6),
    clearW = PLAN.clear?.halfWidth ?? 3,
    toe = W.track?.ballastHalf ?? 2.1;
  const piers =
    Array.isArray(WA?.piers) && WA.piers.length
      ? WA.piers.map((p) => (typeof p === 'number' ? p : p.s)).filter(Number.isFinite)
      : Array.from({ length: (PLAN.viaduct.spans || 6) + 1 }, (_, i) => V.s0 + i * span);
  //
  const walls = Array.isArray(WA?.walls)
    ? WA.walls.map((w) => {
        if (!Array.isArray(w)) return w;
        const p = (PLAN.walls || []).find((q) => q.s0 < w[1] + 3 && q.s1 > w[0] - 3);
        return { s0: w[0], s1: w[1], h: w[2], lat: p ? p.lat : 4 };
      })
    : PLAN.walls || [];
  const pierH = new Map((WA?.viaduct?.piers || []).map((p) => [Math.round(p[0]), p[1]]));
  //
  const foot = (p) => {
    const h = pierH.get(Math.round(p)) ?? (WA ? 0 : G.gapAt ? G.gapAt(p) - 8 : 10);
    return h > 6
      ? [2.2 + h / 36 + (WA ? 0.8 : 0), (V.deckHalf || 2.7) + h / 30 + (WA ? 1.8 : 0.3)]
      : [2.2, (V.deckHalf || 2.7) + 0.5];
  };
  const feet = piers.map((p) => {
    const g = (WA?.viaduct?.footings || []).find((g) => Math.abs(g.s - p) < 1);
    return g?.half ? [g.half[0] + 0.6, g.half[1] + 0.6] : foot(p);
  });
  const pierD = (s, lat) => {
    let d = 1e9;
    piers.forEach((p, i) => {
      d = Math.min(d, Math.hypot(Math.max(0, Math.abs(s - p) - feet[i][0]), Math.max(0, Math.abs(lat) - feet[i][1])));
    });
    return d;
  };
  const occ = new Map(),
    ok_ = (i, j) => i * 8192 + j;
  const block = (x, z, r) => {
    const k = ok_(Math.floor(x / 6), Math.floor(z / 6));
    let a = occ.get(k);
    if (!a) occ.set(k, (a = []));
    a.push(x, z, r);
  };
  const hit = (x, z, r) => {
    const i = Math.floor(x / 6),
      j = Math.floor(z / 6);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const o = occ.get(ok_(i + a, j + b));
        if (o)
          for (let q = 0; q < o.length; q += 3)
            if ((o[q] - x) ** 2 + (o[q + 1] - z) ** 2 < (o[q + 2] + r) ** 2) return true;
      }
    return false;
  };
  for (const t of S.trees) block(t.x, t.z, 0.2 + t.height * 0.02);
  const yards = [PLAN.yard, PLAN.westYard].filter(Boolean);
  const yardD = (s, lat) => {
    let d = 1e9;
    for (const Y of yards)
      d = Math.min(
        d,
        Math.hypot(
          Math.max(0, Y.s0 - s, s - Y.s1),
          Math.max(0, Math.min(Y.lat0, Y.lat1) - lat, lat - Math.max(Y.lat0, Y.lat1)),
        ),
      );
    return d;
  };
  let bench = false;
  const room = (x, y, z, r, h, low) => {
    if (seamDist(x, z) > -Math.min(r, 1.5) * 0.6 - 0.2) return -1;
    const fr = frame(x, z),
      s = fr.s,
      lat = fr.lat,
      d = Math.abs(lat),
      up = y - fr.rail;
    let cap = 99;
    //
    if (s > -110 && lat > 15) {
      if (!bench || s < -96 || lat + r > 32) return -1;
      cap = 1.4;
    }
    const via = s > V.s0 - 1 && s < V.s1 + 1;
    if (via && d < (V.deckHalf || 2.7) + r + 3) {
      if (pierD(s, lat) < r * 0.5 + 0.2) return -1;
      if (d < (V.deckHalf || 2.7) + r + 1) {
        cap = Math.min(cap, -up - 4);
        if (s < V.s0 + 6 || s > V.s1 - 6) return -1;
      }
    }
    if (up > -8 || !via) {
      const edge = d - r;
      if (up + h > -1.5 && up < 8) {
        if (low) {
          if (d < toe - 0.3 || (low === 2 && d - r < toe + 0.3)) return -1;
          cap = Math.min(cap, 0.15 + Math.max(0, d - toe) * 0.4);
          if (d < clearW) cap = Math.min(cap, Math.max(0.12, -up + 0.1));
        } else if (edge < clearW) {
          if (!via || up > -3) return -1;
        }
        if (!via && d < 14)
          cap = Math.min(cap, Math.max(0.3, (d - clearW) * (lat > 0 ? 0.25 : 0.4) + 0.45) - Math.min(0, up + 0.6));
      }
    }
    if (
      s > GAL.s0 - 2 - r &&
      s < GAL.s1 + 2 + r &&
      lat > -(GAL.back || 5.5) - 1 - r &&
      lat < (GAL.front || 4.2) + 1 + r &&
      up < (GAL.roof || 8) + 1
    )
      return -1;
    for (const w of walls)
      if (s > w.s0 - 1 && s < w.s1 + 1 && Math.abs(lat - w.lat) < 0.9 + r * 0.5 && up > -8) return -1;
    const yd = yardD(s, lat);
    if (yd <= 0) {
      if (!low && h > 0.5) return -1;
      cap = Math.min(cap, 0.35);
    } else if (yd < 8) cap = Math.min(cap, 0.6 + yd * 0.2);
    if ((W.footprintAt?.(x, z) || 0) > 0.3 && !(low && d < toe + 1 && yd > 0) && (WA || !(via && d < 6))) return -1;
    if (WA?.blockedAt?.(x, z)) return -1;
    if (T.waterAt?.(x, z)) return -1;
    return cap;
  };
  const fl = []; //
  const emit = (name, x, y, z, sc, yaw, sy, tilt, gx, gz, tint, extra = 0, bright = 1, sway = 0, v = -1, floor = 0) => {
    const k = K[name];
    if (v < 0) v = (R() * k.v.length) | 0;
    out.push(x, y, z, sc, Math.cos(yaw), Math.sin(yaw), sy, tilt, gx, gz, sat(tint), R(), 0, extra, bright, sway);
    tm.push(k.t0 + v);
    fl.push(floor);
    count[name] = (count[name] || 0) + 1;
    return out.length / 16 - 1;
  };
  //
  const wroom = (x, z, r, y, drape, raw) => {
    const n = Math.ceil(r / S.C),
      ci = Math.floor((x - S.x0) / S.C),
      cj = Math.floor((z - S.z0) / S.C),
      rr = (r + 1.2) ** 2;
    let m = 99;
    if (!S.wnear[(cj >> 3) * S.BW + (ci >> 3)]) return m;
    for (let b = -n; b <= n; b++)
      for (let a = -n; a <= n; a++) {
        const i = ci + a,
          j = cj + b;
        if (i < 0 || j < 0 || i >= S.NX || j >= S.NZ) continue;
        const k = j * S.NX + i;
        if (S.wcap[k] > 50) continue;
        let c = y === undefined || drape ? S.wcap[k] : Math.min(S.wcap[k], S.wtop[k] - y);
        if (!raw && c < S.wfl[k]) c = S.wfl[k];
        if (c < m && ((!a && !b) || (S.cx(k) - x) ** 2 + (S.cz(k) - z) ** 2 < rr)) m = c;
      }
    return m;
  };
  const wr = (x, z, r) => wroom(x, z, r, 0, 1, 1);
  //
  const water = (x, z, r) => {
    let m = 99;
    S.each(x, z, Math.max(r, 1.8), (k) => {
      m = Math.min(m, S.wtop[k] - S.h[k]);
    });
    return m;
  };
  const grad = (x, z, e) => [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
  const yawTo = (dx, dz) => Math.atan2(dz, dx);
  //
  const BACK = 1.5;
  const dry = (x, z, r, c) => S.tdist[c] > 20 || S.chan(x, z) > r + BACK;
  //
  const GROWN = {
    grove: ['scrub', 0.95, 5],
    groveDark: ['alpenrose', 1.25, 6],
    groveGold: ['bush', 0.9, 4, GOLD, 2],
    groveRust: ['dBerry', 1.3, 4],
    groveLine: ['alder', 0.6, 4],
    groveWillow: ['willow', 0.7, 4],
  };
  //
  //
  const glades = [];
  const glade = (x, z) => {
    for (let i = 0; i < glades.length; i += 3)
      if ((glades[i] - x) ** 2 + (glades[i + 1] - z) ** 2 < glades[i + 2]) return true;
    return false;
  };
  function put(name, x, z, sc = 1, o = {}) {
    const k = K[name];
    if (!k) return -1;
    const c = S.cell(x, z);
    if (c < 0) return -1;
    if (k.k) {
      sc *= k.k;
      name = k.name;
    }
    const G_ = GROWN[name];
    if (G_ && S.px[c] > 16 && !o.keep) {
      const [kd, s0, n, hc, v] = G_,
        yaw = o.yaw ?? R() * 3.14,
        ux = Math.cos(yaw),
        uz = Math.sin(yaw),
        sp = 2.2 * sc;
      let got = -1;
      const oo = {
        tint: o.tint,
        sy: clamp(o.sy ?? 1, 0.7, 1.3),
        shrink: o.shrink ?? 0.45,
        bright: o.bright,
        floor: o.floor,
        only: o.only,
        cap: o.cap,
        maxSl: o.maxSl,
        free2: 1,
        noblock: 1,
        ...(hc !== undefined ? { extra: col(hc), v } : {}),
      };
      for (let i = 0; i < n; i++) {
        const a = i ? gauss(R) * sp : 0,
          b = i ? gauss(R) * sp * 0.5 : 0;
        const r = put(
          kd,
          x + ux * a - uz * b,
          z + uz * a + ux * b,
          s0 * clamp(sc, 0.6, 1.5) * (i ? 0.7 + 0.4 * R() : 1.1),
          { ...oo, yaw: yaw + (R() - 0.5) * 1.4 },
        );
        if (r >= 0) got = r;
      }
      return got;
    }
    if (S.bare(x, z, Math.min(4, k.v[0].r * sc * 0.5))) return -1;
    const hab = HAB[name] || [0.05, 0.3, 0, 1.3],
      v = o.v ?? (R() * k.v.length) | 0,
      M = k.v[v],
      hk = name === 'dGrass' || name === 'dMeadow' ? 0.7 : 1;
    let sy = o.sy ?? 1,
      r = wide(M) * sc,
      h = tall(M) * sc * sy * hk;
    const y = o.y ?? H(x, z),
      e = clamp(r * 0.6, 0.3, 3),
      [gx, gz] = grad(x, z, e),
      sl = Math.hypot(gx, gz);
    if (sl > (o.maxSl ?? hab[3])) return -1;
    if (k.solid ? !dry(x, z, r * 0.6, c) : S.tdist[c] < 12 && S.chan(x, z) < r * 0.4 + (o.back ?? 0)) return -1;
    const low = o.low || (!k.solid && h < 0.9 && o.auto ? 2 : 0),
      floor = o.floor || 0;
    const wc =
      o.wfree || h < 0.12
        ? 99
        : Math.max(
            floor,
            (o.only ? water(x, z, r * 0.6) : wroom(x, z, r * 0.8, y, hab[1] < 0)) + (k.solid && k.drape ? 0.3 : 0),
          );
    const rc = room(x, y, z, r * (k.solid ? (k.drape ? 0.5 : 0.8) : 0.55), h, low);
    if (rc < 0) return -1;
    const cap = Math.min(
      rc + (o.lift || 0),
      Math.max(S.cap[c], o.low ? 0.35 : 0.3),
      wc,
      o.cap ?? 99,
      glades.length && !k.solid && h > 0.5 && glade(x, z) ? 0.45 : 99,
    );
    if (cap < 0) return -1;
    if (h > cap) {
      if (cap < h * (o.shrink ?? 0.5) && o.alt)
        return put(o.alt, x, z, Math.min(1.6, sc), {
          ...o,
          alt: null,
          v: undefined,
          extra: undefined,
          sy: 1,
          shrink: 0.3,
        });
      if (cap < h * (o.shrink ?? 0.5) || (k.solid && !k.drape)) return -1;
      const f = cap / h;
      sy *= Math.max(0.6, f);
      if (f < 0.6) sc *= f / 0.6;
      r = wide(M) * sc;
      h = cap;
    }
    if (!o.free2 && !k.drape && hit(x, z, r * 0.3)) return -1;
    if (hab[1] < 0 && r > 0.5 && !o.loose) {
      //
      const q = r * 0.6,
        a = H(x + q, z) - y - gx * q,
        b = H(x, z + q) - y - gz * q,
        a2 = H(x - q, z) - y + gx * q,
        b2 = H(x, z - q) - y + gz * q;
      if (Math.max(Math.abs(a), Math.abs(b), Math.abs(a2), Math.abs(b2)) > 0.3 + r * (k.solid ? 0.2 : 0.3)) return -1;
    }
    let sink = hab[0] * sc + (o.sink || 0);
    const tl = o.tilt ?? hab[1];
    if (tl >= 0) sink += sl * r * 0.45 * (1 - tl) * 0.8;
    if (!k.drape && r > 0.4 && !o.noblock) block(x, z, r * (o.block ?? 0.35));
    return emit(
      name,
      x,
      y - sink,
      z,
      sc,
      o.yaw ?? R() * 6.283,
      sy,
      o.tilt ?? hab[1],
      gx,
      gz,
      o.tint ?? R(),
      o.extra ?? 0,
      o.bright ?? 0.88 + 0.24 * R(),
      hab[2] * Math.min(1.5, h + 0.3),
      v,
      o.only || o.wfree ? Math.max(floor, o.wfree ? 99 : 0.001) : floor,
    );
  }
  //
  function stone(x, z, b, o = {}) {
    const name = o.kind || (b > 0.55 ? 'boulder' : 'stone'),
      k = K[name],
      v = o.v ?? (R() * k.v.length) | 0,
      M = k.v[v],
      c = S.cell(x, z);
    if (c < 0 || S.bare(x, z, b) || !dry(x, z, b, c)) return -1;
    let sc = b / 0.6;
    const y = H(x, z),
      [gx, gz] = grad(x, z, Math.max(0.4, b)),
      sl = Math.hypot(gx, gz);
    if (sl > (o.maxSl ?? 1.5)) return -1;
    const sy = o.sy ?? 0.8 + 0.3 * R(),
      bury = o.bury ?? 0.42 + 0.25 * R(),
      h0 = (M.hi[1] - M.lo[1]) * sy * (1 - bury) - sl * 0.6 * 0.35;
    let h = h0 * sc;
    const floor = o.floor || 0;
    const rc = room(x, y, z, b, h, o.low);
    if (rc < 0) return -1;
    const cap = Math.min(
      rc + (o.lift || 0),
      Math.max(0.35, S.cap[c]),
      Math.max(floor, o.only ? water(x, z, b) : wroom(x, z, b, y)) + (o.fit ? 0.2 : 0),
      o.cap ?? 99,
    );
    if (cap < h) {
      if (!o.fit || cap < h * o.fit || h0 <= 0) return -1;
      sc *= cap / h;
      h = cap;
    }
    if (b > 0.25 && !o.free2 && hit(x, z, b * 0.6)) return -1;
    if (b > 0.25) block(x, z, b * 0.75);
    const lift = -M.lo[1] * sc * sy - (M.hi[1] - M.lo[1]) * sc * sy * bury - sl * 0.6 * sc * 0.35;
    return emit(
      name,
      x,
      y + lift,
      z,
      sc,
      o.yaw ?? R() * 6.283,
      sy,
      o.tilt ?? 0.6,
      gx,
      gz,
      o.moss ?? S.moist[c] * 0.8,
      o.extra ?? 0.5 + 0.5 * R(),
      o.bright ?? 0.8 + 0.35 * R(),
      0,
      v,
      o.only ? Math.max(floor, 0.001) : floor,
    );
  }
  //
  function lay(name, x, z, yaw, sc = 1, o = {}) {
    const k = K[name];
    if (!k) return -1;
    const v = (R() * k.v.length) | 0,
      M = k.v[v],
      c = S.cell(x, z);
    if (c < 0) return -1;
    const ux = Math.cos(yaw),
      uz = Math.sin(yaw),
      a = (name === 'rootplate' ? 0 : M.lo[0] * 0.85) * sc,
      b = M.hi[0] * 0.85 * sc;
    const hs = [];
    for (let i = 0; i <= 6; i++) {
      const t = mix(a, b, i / 6);
      hs.push(H(x + ux * t, z + uz * t));
    }
    const g = (hs[6] - hs[0]) / (b - a);
    if (Math.abs(g) > (o.maxG ?? 0.9)) return -1;
    let top = -1e9,
      gap = 0;
    const base = hs[0] - g * a;
    for (let i = 0; i <= 6; i++) top = Math.max(top, hs[i] - (base + g * mix(a, b, i / 6)));
    for (let i = 0; i <= 6; i++) gap = Math.max(gap, top - (hs[i] - (base + g * mix(a, b, i / 6))));
    if (gap > (o.gap ?? 0.7) * sc + 0.2) return -1;
    const y = base + top * 0.6 - (0.08 + (o.sink || 0)) * sc + (o.lift || 0);
    for (let i = 0; i <= 6; i += 2) {
      const t = mix(a, b, i / 6),
        px = x + ux * t,
        pz = z + uz * t,
        q = S.cell(px, pz);
      if (q < 0 || S.bare(px, pz, 1)) return -1;
      const hh = Math.min(M.hi[1] * sc, name === 'rootplate' ? 1.6 : 0.9) + gap * 0.5;
      if (
        Math.min(
          room(px, hs[i], pz, 0.8, hh),
          S.cap[q] + 0.4,
          Math.max(o.floor || 0, o.only ? water(px, pz, 1) : wroom(px, pz, 1, hs[i])) + 0.2,
        ) < hh
      )
        return -1;
      if (!o.free2 && hit(px, pz, 0.3)) return -1;
      if (!dry(px, pz, 0.5, q)) return -1;
    }
    if (!o.free2)
      for (let i = 0; i <= 6; i++) {
        const t = mix(a, b, i / 6);
        block(x + ux * t, z + uz * t, 0.4);
      }
    return emit(
      name,
      x,
      y,
      z,
      sc,
      yaw,
      1,
      1,
      ux * g,
      uz * g,
      o.tint ?? R() * 0.6,
      o.extra ?? 0,
      o.bright ?? 0.9 + 0.2 * R(),
      0,
      v,
      o.only ? Math.max(o.floor || 0, 0.001) : o.floor || 0,
    );
  }
  //
  //
  function spread(name, x, z, sc, yaw, o = {}) {
    const k = K[name];
    if (!k) return -1;
    const c = S.cell(x, z);
    if (c < 0) return -1;
    const v = o.v ?? (R() * k.v.length) | 0,
      M = k.v[v],
      ux = Math.cos(yaw),
      uz = Math.sin(yaw),
      f = o.f ?? 0.7;
    const a0 = M.lo[0] * sc * f,
      a1 = M.hi[0] * sc * f,
      b0 = M.lo[2] * sc * f,
      b1 = M.hi[2] * sc * f;
    const P = [];
    let mx = 0,
      mz = 0,
      my = 0;
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++) {
        const a = mix(a0, a1, i / 4),
          b = mix(b0, b1, j / 2),
          dx = ux * a - uz * b,
          dz = uz * a + ux * b,
          px = x + dx,
          pz = z + dz,
          q = S.cell(px, pz);
        if (q < 0 || (S.w[q] <= 0 && S.bare(px, pz)) || seamDist(px, pz) > 0) return -1;
        if (S.tdist[q] < 20 && S.chan(px, pz) < (k.solid ? BACK : (o.back ?? 0))) return -1;
        const y = H(px, pz);
        if (room(px, y, pz, 0.5, 0.5) < 0) return -1;
        P.push(dx, dz, y);
        mx += dx / 15;
        mz += dz / 15;
        my += y / 15;
      }
    let xx = 0,
      xz = 0,
      zz = 0,
      xy = 0,
      zy = 0;
    for (let i = 0; i < 45; i += 3) {
      const dx = P[i] - mx,
        dz = P[i + 1] - mz,
        dy = P[i + 2] - my;
      xx += dx * dx;
      xz += dx * dz;
      zz += dz * dz;
      xy += dx * dy;
      zy += dz * dy;
    }
    const det = xx * zz - xz * xz || 1,
      gx = (xy * zz - zy * xz) / det,
      gz = (zy * xx - xy * xz) / det;
    if (Math.hypot(gx, gz) > (o.maxSl ?? 1.3)) return -1;
    const y0 = my - gx * mx - gz * mz;
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i < 45; i += 3) {
      const d = P[i + 2] - y0 - gx * P[i] - gz * P[i + 1];
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    if (hi - lo > (o.tol ?? 1) * sc + 0.2) return -1;
    const hab = HAB[name],
      y = y0 + mix(lo, hi, o.lie ?? 0.3) - hab[0] * sc;
    let sy = o.sy ?? 1;
    const h = tall(M) * sc * sy,
      r = Math.max(a1, -a0) * 0.8,
      floor = o.floor || 0;
    const cap = Math.min(
      Math.max(floor, (o.only ? water(x, z, r * 0.7) : wroom(x, z, r * 0.8, 0, 1)) + (k.solid ? 0.5 : 0)),
      o.cap ?? 99,
      Math.max(1, S.cap[c]),
    );
    if (h > cap) {
      const g = cap / h;
      if (g < (o.shrink ?? 0.5)) return -1;
      sy *= g;
    }
    return emit(
      name,
      x,
      y,
      z,
      sc,
      yaw,
      sy,
      -1,
      gx,
      gz,
      o.tint ?? R(),
      o.extra ?? 0,
      o.bright ?? 0.9 + 0.2 * R(),
      hab[2] * Math.min(1.5, h),
      v,
      o.only ? Math.max(floor, 0.001) : floor,
    );
  }
  const down = (c) => yawTo(-S.gx[c], -S.gz[c]);
  const pickW = (list, r = () => R()) => {
    let t = 0;
    for (const e of list) t += Math.max(0, e[1]);
    let u = r() * t;
    for (const e of list) {
      u -= Math.max(0, e[1]);
      if (u <= 0 && e[1] > 0) return e[0];
    }
    return list[0][0];
  };
  const field = (x, z, sc, s) => fbm(x / sc + 0.3 * vn(x / 5, z / 5, s), z / sc, 3, s);
  const around = (x, z, r) => [x + gauss(R) * r, z + gauss(R) * r];
  const take = (x, z, r, v = 1) =>
    S.each(x, z, r, (k, d) => {
      S.taken[k] = Math.max(S.taken[k], v * (1 - ss(r * 0.6, r, d)));
    });
  const TP = (s, lat) => {
    const p = L.trackAt(s, lat, 0);
    return [p[0], p[2]];
  };
  const along = (s) => {
    const a = L.trackAt(s, 0, 0),
      b = L.trackAt(s + 1, 0, 0);
    return yawTo(b[0] - a[0], b[2] - a[2]);
  };
  //
  const landP = TP((PLAN.landing.s0 + PLAN.landing.s1) / 2, 0);
  const patches = new Map();
  const choose = (k, r, ci, cj) => {
    const m = S.moist[k],
      rock = S.rock[k],
      scr = S.scree[k],
      can = sat(S.can[k]),
      dist = S.dist[k],
      wet = S.wet[k],
      sl = S.sl[k],
      sun = S.sun[k],
      dry = 1 - m,
      gully = sat(S.hol[k] * 3 + Math.log2(S.flow[k]) / 10 - 0.2),
      la = sat(S.larch[k]);
    const nearL = S.s[k] > PLAN.landing.s0 - 15 && Math.abs(S.lat[k]) < 45;
    if (nearL) {
      //
      const seam = -seamDist(S.cx(k), S.cz(k));
      if (S.lat[k] > 0)
        return S.lat[k] < 9 + 4 * vn(S.s[k] / 6, 0, 5) || seam < 6
          ? 'meadow'
          : pickW(
              [
                ['meadow', 3],
                ['juniper', 1.2],
                ['herb', 1.2],
                ['rose', 1.2],
                ['scrub', 0.8],
              ],
              r,
            );
      //
      const d = -S.lat[k],
        ring =
          d < 20
            ? ['herb', 'rose', 'pasture', 'juniper', 'scrub', 'rose']
            : d < 34
              ? ['scrub', 'berry', 'rose', 'fern', 'pasture', 'juniper', 'scrub', 'rose']
              : ['alder', 'scrub', 'pasture', 'fern', 'gold', 'rose'];
      return ring[(((ci * 2 + cj * 3 + (ih(ci, cj, 7) < 0.3 ? 1 : 0)) % ring.length) + ring.length) % ring.length];
    }
    const fr = 1 - ss(6, 22, S.edge[k]);
    return pickW(
      [
        ['pasture', 1.8 * (1 - can) * (1 - rock) * (1 - ss(0.6, 1.1, sl)) + 0.3],
        ['alder', 3 * gully * ss(0.25, 0.6, sl) + 1.5 * wet + 2 * S.ava[k] + 1.2 * ss(0.55, 0.8, m) + 0.3],
        ['willow', 3 * wet],
        ['sedge', 2 * wet * (1 - ss(0.3, 0.6, sl))],
        ['rose', 1.3 * (1 - wet) * (1.1 - sun) + 1.2 * can * (1 - la * 0.5)],
        ['juniper', 0.9 * dry * (0.3 + sun) * (1 - can) + 0.5 * rock],
        ['berry', 0.7 + 1.6 * la + 0.8 * can],
        ['heath', 0.6 * dry * (1 - can) + 0.4 * scr],
        ['pine', 1.6 * ss(0.2, 0.7, rock + scr * 0.6) * (0.4 + dry) + 0.6 * ss(0.5, 1, sl) * dry],
        ['scrub', (0.6 + 2.5 * fr) * (1 - can) * (1 - rock)],
        ['fern', 1.5 * can * m + 0.5 * ss(0.6, 0.9, m)],
        ['herb', 1.5 * dist],
        ['weed', 1.5 * S.ava[k] + 0.15],
        ['gold', (0.3 + 1.2 * fr) * sun * (1 - can)],
        ['talus', 3 * ss(0.3, 0.7, scr) + 1.2 * ss(0.5, 0.9, rock)],
      ],
      r,
    );
  };
  //
  const patchAt = (x, z) => {
    const dl = Math.hypot(x - landP[0], z - landP[1]),
      fine = dl < 55 + 10 * vn(x / 20, z / 20, 3),
      cs = fine ? 11 : 32;
    const wx = x + cs * 0.45 * vn((x / cs) * 1.3, (z / cs) * 1.3, 71) + 1.2 * vn(x / 3, z / 3, 72),
      wz = z + cs * 0.45 * vn((x / cs) * 1.3, (z / cs) * 1.3, 73) + 1.2 * vn(x / 3, z / 3, 74);
    //
    const st = fine ? 1.5 : 1.2,
      u = wx / (cs * st),
      v = wz / cs,
      i = Math.floor(u),
      j = Math.floor(v);
    let d1 = 1e9,
      d2 = 1e9,
      bi = 0,
      bj = 0,
      bx = 0,
      bz = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const px = i + a + 0.15 + 0.7 * ih(i + a, j + b, 81),
          pz = j + b + 0.15 + 0.7 * ih(i + a, j + b, 82),
          d = Math.hypot(px - u, pz - v);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bi = i + a;
          bj = j + b;
          bx = px;
          bz = pz;
        } else if (d < d2) d2 = d;
      }
    const key = (fine ? 'f' : 'c') + bi + ',' + bj;
    let P = patches.get(key);
    if (!P) {
      const cx = bx * cs * st,
        cz = bz * cs;
      let k = S.cell(cx, cz);
      if (k < 0 || S.w[k] <= 0) k = S.cell(x, z);
      const r = rng(bi * 7919 + bj * 104729 + (fine ? 1 : 2));
      const kind = choose(k, r, bi, bj),
        sun = S.sun[k],
        m = S.moist[k];
      const seamK = S.lat[k] > 0 ? 1 - ss(5, 25, -seamDist(cx, cz)) : 0;
      const tint =
        kind === 'berry' || kind === 'heath' || kind === 'talus'
          ? 0.35 + 0.3 * sun + 0.25 * r()
          : kind === 'gold'
            ? 0.55 + 0.3 * r()
            : kind === 'meadow'
              ? 0.3 + 0.15 * r() + 0.35 * seamK
              : kind === 'pasture' || kind === 'herb'
                ? 0.12 + 0.3 * (1 - m) + 0.25 * (r() - 0.5) + 0.25 * seamK
                : 0.1 + 0.4 * r() * (0.5 + sun);
      P = {
        kind,
        C: COMM[kind],
        tint,
        fill: 0.9 + 0.3 * r(),
        size: 0.9 + 0.25 * r(),
        yaw: r() * 3.14,
        alt: pickW(
          [
            ['pasture', 3],
            ['scrub', 1],
            ['juniper', 1],
          ],
          r,
        ),
      };
      patches.set(key, P);
    }
    return [P, (d2 - d1) * cs * 0.5];
  };
  //
  function skirt(x, z, b, kind, n, o = {}) {
    const c = S.cell(x, z);
    if (c < 0) return;
    const a0 = R() * 6.283,
      arc = 2.5 + 3 * R();
    for (let i = 0; i < n; i++) {
      const a = a0 + arc * R(),
        d = b * (0.85 + 0.7 * R());
      put(
        R() < 0.8 ? kind : o.alt || 'tussock',
        x + Math.cos(a) * d,
        z + Math.sin(a) * d,
        (o.sc || 1) * (0.7 + 0.5 * R()),
        { free2: 1, noblock: 1, tint: (o.tint ?? 0.4) + (R() - 0.5) * 0.2, low: o.low },
      );
    }
  }
  const skirtKind = (x, z) => {
    const [P] = patchAt(x, z);
    return {
      meadow: 'tussock',
      pasture: 'tussock',
      rose: 'alpenrose',
      juniper: 'juniper',
      berry: 'bilberry',
      heath: 'heather',
      alder: 'fern',
      willow: 'sedge',
      scrub: 'bramble',
      pine: 'juniper',
      fern: 'fern',
      herb: 'tussock',
      weed: 'bramble',
      sage: 'sage',
      gold: 'tussock',
      sedge: 'sedge',
      talus: 'bearberry',
    }[P.kind];
  };
  function thicket(x, z, kind, size, n, o = {}) {
    const c = S.cell(x, z);
    if (c < 0) return;
    const tint = o.tint ?? 0.3,
      sp = K[kind].v[0].r * size;
    const lean = kind === 'alder' || kind === 'mugo',
      ax = o.yaw ?? R() * 3.14,
      ux = Math.cos(ax),
      uz = Math.sin(ax),
      el = o.el ?? 1.6;
    const one = (px, pz, s) =>
      put(kind, px, pz, s, {
        tint: tint + (R() - 0.5) * 0.15,
        yaw: lean ? down(c) + (R() - 0.5) * 1.0 : ax + (R() - 0.5) * 1.2,
        sy: (o.sy || 1) * (0.8 + 0.3 * R()),
        free2: 1,
        block: 0.3,
      });
    one(x, z, size);
    for (let i = 0; i < n; i++) {
      const a = gauss(R) * sp * el,
        b = gauss(R) * sp * 0.7;
      one(
        x + ux * a - uz * b,
        z + uz * a + ux * b,
        size * (0.85 - 0.2 * Math.min(1.5, Math.abs(a) / (sp * el))) * (0.8 + 0.3 * R()),
      );
    }
    const small = o.small || 'tussock';
    if (S.px[c] > 12)
      for (let i = 0; i < n * 1.5; i++) {
        const a = gauss(R) * sp * el * 1.4,
          b = gauss(R) * sp * 1.3;
        put(small, x + ux * a - uz * b, z + uz * a + ux * b, 0.7 + 0.5 * R(), { tint, free2: 1 });
      }
  }
  function stones(x, z, big, n, o = {}) {
    const c = S.cell(x, z);
    if (c < 0) return -1;
    const age = o.age ?? 0.5 + 0.5 * R(),
      dx = -S.gx[c],
      dz = -S.gz[c],
      dl = Math.hypot(dx, dz) || 1;
    const r = stone(x, z, big, { extra: age, moss: o.moss, bury: o.bury });
    if (r < 0 && !o.anyway) return r;
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283,
        d = big * (1.2 + 1.6 * R()),
        b = big * (0.25 + 0.3 * R());
      stone(x + Math.cos(a) * d + (dx / dl) * big, z + Math.sin(a) * d + (dz / dl) * big, b, {
        extra: age * R(),
        moss: o.moss,
      });
    }
    if (S.px[c] > 14) {
      for (let i = 0; i < n * 2; i++) {
        const a = R() * 6.283,
          d = big * (1.3 + 2.5 * R());
        stone(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.07 + big * 0.15 * R(), { extra: age * 0.5, low: o.low });
      }
      if (!o.bare) {
        const [P] = patchAt(x, z);
        skirt(x, z, big, o.skirt || skirtKind(x, z), 5 + Math.round(big * 6), {
          tint: P.tint,
          sc: clamp(0.6 + big * 0.5, 0.8, 1.4),
        });
      }
    } else if (!o.bare && big > 0.8)
      for (let i = 0; i < 2; i++)
        put('groveDark', ...around(x, z, big * 1.2), 0.45 + big * 0.15, { tint: 0.3, sy: 0.8 });
    return r;
  }
  function deadfall(x, z, kind, o = {}) {
    const c = S.cell(x, z);
    if (c < 0) return -1;
    //
    const yaw = o.yaw ?? (S.sl[c] > 0.7 ? down(c) + gauss(R) * 0.4 : R() * 6.283),
      sc = o.sc ?? 0.8 + 0.4 * R();
    const r = lay(kind, x, z, yaw, sc, o);
    if (r < 0) return r;
    const ux = Math.cos(yaw),
      uz = Math.sin(yaw),
      off = kind === 'rootplate' ? 2.7 : 0,
      half = kind === 'snag' ? 4 : 2.2;
    const side = (t, s) => [x + ux * (t + off) * sc - uz * s, z + uz * (t + off) * sc + ux * s];
    if (S.px[c] > 12) {
      for (let i = 0; i < 3; i++)
        lay('limb', ...side((R() - 0.5) * 2 * half, (R() - 0.5) * 3), R() * 6.28, 0.7 + 0.6 * R(), {
          free2: 1,
          gap: 1,
        });
      const [P] = patchAt(x, z),
        kd = o.fresh
          ? pickW([
              ['fireweed', 1],
              ['bramble', 2],
              ['tussock', 1],
            ])
          : o.kid || (S.moist[c] > 0.45 ? 'fern' : skirtKind(x, z));
      for (let i = 0; i < 10; i++)
        put(
          R() < 0.75 ? kd : 'tussock',
          ...side((R() - 0.5) * 2 * half, (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.8)),
          0.7 + 0.5 * R(),
          { free2: 1, noblock: 1, tint: P.tint + (R() - 0.5) * 0.2 },
        );
      if (S.px[c] > 25) for (let i = 0; i < 2; i++) put('barklitter', ...side((R() - 0.5) * half, 0.8), 1);
      if (kind === 'rootplate') {
        for (let i = 0; i < 4; i++)
          stone(...side(-off - 1 + gauss(R), gauss(R)), 0.1 + 0.2 * R(), { extra: 0.1, moss: 0 });
      }
    }
    //
    if (S.sl[c] > 0.35 && Math.abs(ux * S.gx[c] + uz * S.gz[c]) / S.sl[c] < 0.5)
      for (let i = 0; i < 4; i++) {
        const [px, pz] = side((R() - 0.5) * 2 * half, 0);
        stone(px + (S.gx[c] / S.sl[c]) * 0.7, pz + (S.gz[c] / S.sl[c]) * 0.7, 0.15 + 0.25 * R(), { free2: 1 });
      }
    return r;
  }
  function stumpGroup(x, z, o = {}) {
    if (put('stump', x, z, o.sc || 0.7 + 0.3 * R(), { extra: o.extra ?? R() * 0.3, tint: 0.6 }) < 0) return -1;
    skirt(x, z, 0.7, o.kid || 'bilberry', 7, { tint: 0.45, alt: 'fern' });
    put('barklitter', ...around(x, z, 1), 1.1);
    return 1;
  }
  const onFace = (k) =>
    S.s[k] > V.s1 - 12 && S.s[k] < V.s1 + 9 && S.lat[k] > -8 && S.lat[k] < 17 && S.h[k] < S.rail[k] - 3.5;
  const hue = (list, r = () => R()) => {
    let t = 0;
    for (const e of list) t += e[2];
    let u = r() * t;
    for (const e of list) {
      u -= e[2];
      if (u <= 0) return e;
    }
    return list[0];
  };
  const many = (n) => {
    let m = Math.floor(n);
    if (R() < n - m) m++;
    return m;
  };
  const land = PLAN.landing;
  //
  const south = (k) => S.s[k] > -110 && S.lat[k] > 15;
  //
  //
  function sites(pass, step, gap, merit, fn, box) {
    const [x0, z0, x1, z1] = box || [S.x0, S.z0, S.x0 + S.NX * S.C, S.z0 + S.NZ * S.C],
      list = [],
      grid = new Map();
    for (let j = Math.floor(z0 / step); j * step < z1; j++)
      for (let i = Math.floor(x0 / step); i * step < x1; i++) {
        const x = (i + ih(i, j, pass * 31 + 1)) * step,
          z = (j + ih(i, j, pass * 31 + 2)) * step,
          k = S.cell(x, z);
        if (k < 0 || S.w[k] <= 0) continue;
        const w = merit(k, x, z, ih(i, j, pass * 31 + 3));
        if (!(w > 0)) continue;
        const s = { x, z, k, i, j, w: w * (0.5 + ih(i, j, pass * 31 + 4)) };
        list.push(s);
        const g = Math.floor(x / gap) * 4096 + Math.floor(z / gap);
        let a = grid.get(g);
        if (!a) grid.set(g, (a = []));
        a.push(s);
      }
    let made = 0;
    for (const s of list) {
      const gi = Math.floor(s.x / gap),
        gj = Math.floor(s.z / gap);
      let top = true;
      for (let b = -1; b <= 1 && top; b++)
        for (let a = -1; a <= 1 && top; a++)
          for (const o of grid.get((gi + a) * 4096 + gj + b) || [])
            if (o !== s && o.w > s.w && (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < gap * gap) {
              top = false;
              break;
            }
      if (!top) continue;
      seed(pass, s.i, s.j);
      if (fn(s) !== false) made++;
    }
    return made;
  }
  //
  function lane(pass, s0, s1, l0, l1, step, gap, merit, fn) {
    const list = [];
    for (let i = Math.floor(s0 / step); i * step < s1; i++)
      for (let j = Math.floor(l0 / step); j * step < l1; j++) {
        const s = (i + ih(i, j, pass * 31 + 1)) * step,
          l = (j + ih(i, j, pass * 31 + 2)) * step;
        if (s < s0 || s > s1 || l < l0 || l > l1) continue;
        const [x, z] = TP(s, l),
          k = S.cell(x, z);
        if (k < 0) continue;
        const w = merit(k, x, z, s, l);
        if (!(w > 0)) continue;
        list.push({ x, z, k, i, j, s, l, w: w * (0.5 + ih(i, j, pass * 31 + 4)) });
      }
    let made = 0;
    for (const q of list) {
      if (list.some((o) => o.w > q.w && (o.s - q.s) ** 2 + (o.l - q.l) ** 2 < gap * gap)) continue;
      seed(pass, q.i, q.j);
      if (fn(q) !== false) made++;
    }
    return made;
  }
  //
  const cells = [],
    cw = [];
  for (let k = 0; k < S.N; k++) {
    if (S.w[k] <= 0 || S.sl[k] > 1.8 || onFace(k) || south(k)) continue;
    const p = Math.min(S.px[k], 60);
    const w = S.w[k] * (p / 20 + 0.15 * S.pri[k]) * (1 + S.pri[k]);
    if (w < 0.05) continue;
    cells.push(k);
    cw.push(w);
  }
  if (!cells.length) return { inst: new Float32Array(16), tmpl: new Uint16Array(0), count };
  //
  const order = (pass, flat) => {
    const key = new Float64Array(cells.length);
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i],
        u = ih(Math.round(S.cx(k)), Math.round(S.cz(k)), pass * 131 + 7);
      key[i] = -Math.log(1 - u * 0.9999) / (flat ? 1 : cw[i]);
    }
    const idx = Uint32Array.from({ length: cells.length }, (_, i) => i).sort((a, b) => key[a] - key[b]);
    let at = 0;
    return () => {
      const k = cells[idx[at++ % idx.length]];
      cellSeed(pass, k);
      return k;
    };
  };
  const jit = (k) => [S.cx(k) + (R() - 0.5) * S.C, S.cz(k) + (R() - 0.5) * S.C];
  const find = (pass, n, merit) => {
    const next = order(pass, 1);
    let best = -1,
      bs = 0;
    for (let i = 0; i < n; i++) {
      const k = next(),
        sc = merit(k);
      if (sc > bs) {
        bs = sc;
        best = k;
      }
    }
    if (best >= 0) cellSeed(pass, best);
    return best;
  };
  //
  let lid = 0;
  const onLand = (s0, s1, l0, l1, fn, tries = 30) => {
    lid++;
    for (let i = 0; i < tries; i++) {
      seed(100 + lid, i);
      const s = mix(s0, s1, R()),
        l = mix(l0, l1, R()),
        [x, z] = TP(s, l);
      if (fn(x, z, s, l) >= 0) return true;
    }
    return false;
  };
  onLand(land.s0 - 6, land.s0 + 4, -26, -15, (x, z, s) =>
    deadfall(x, z, 'rootplate', { yaw: along(s) + 2.6 + gauss(R) * 0.3, maxG: 0.6, kid: 'fern', gap: 1 }),
  );
  onLand(land.s0 + 8, land.s1 - 6, -34, -24, (x, z, s) =>
    deadfall(x, z, 'rootplate', { yaw: along(s) + 0.4 + gauss(R) * 0.3, maxG: 0.6, kid: 'bilberry', gap: 1 }),
  );
  onLand(land.s0, land.s1 - 8, -22, -13, (x, z, s) =>
    deadfall(x, z, 'snag', { yaw: along(s) + 0.5 + gauss(R) * 0.3, tint: 0.2, gap: 1, kid: 'juniper' }),
  );
  onLand(land.s1 - 9, land.s1 - 4, 8, 13, (x, z, s) =>
    deadfall(x, z, 'mosslog', {
      yaw: along(s) + 0.3 + gauss(R) * 0.3,
      extra: 0.5,
      kid: 'tussock',
      gap: 0.6,
      maxG: 0.4,
    }),
  );
  for (let i = 0; i < 4; i++)
    onLand(
      land.s0 - 8,
      land.s1 - 3,
      -42,
      -15,
      (x, z) => stones(x, z, 0.7 + 0.8 * R(), 3, { bury: 0.5 + 0.15 * R(), moss: 0.6 }),
      12,
    );
  for (let i = 0; i < 2; i++)
    onLand(
      land.s1 - 11 + i * 5,
      land.s1 - 8 + i * 5,
      5.5,
      8,
      (x, z) => stones(x, z, 0.45 + 0.25 * R(), 3, { bury: 0.5, moss: 0.5, skirt: 'tussock' }),
      12,
    );
  for (let i = 0; i < 3; i++)
    onLand(
      land.s0 - 4,
      land.s1 - 3,
      -36,
      -14,
      (x, z) => {
        const c = S.cell(x, z);
        return c < 0 || S.onrock[c] ? -1 : stumpGroup(x, z);
      },
      10,
    );
  //
  if (PLAN.outcrop) {
    const O = PLAN.outcrop;
    for (let i = 0; i < 160; i++) {
      seed(130, i);
      const a = R() * 6.283,
        d = Math.sqrt(R()) * O.r * 1.1,
        [x, z] = TP(O.s + Math.cos(a) * d * 1.5, O.lat + Math.sin(a) * d),
        c = S.cell(x, z);
      if (c < 0 || S.rockTop(x, z) != null) continue;
      const f = vn(x / 4, z / 4, 421);
      put(f > 0.25 ? 'juniper' : f > -0.2 ? 'dGrass' : 'dBerry', x, z, 0.8 + 0.4 * R(), {
        tint: 0.35 + 0.2 * R(),
        sy: 0.8,
        shrink: 0.4,
        free2: 1,
        noblock: 1,
      });
    }
    take(...TP(O.s, O.lat), O.r, 0.6);
  }
  //
  {
    const X = PLAN.crossing?.s ?? (V.s0 + V.s1) / 2,
      g0 = X - 16,
      g1 = X + 30;
    //
    const near = S.river.filter((q) => {
      const l = frame(q.x, q.z).lat;
      return l < -22 && l > -66;
    });
    let gid = 0;
    const inG = (fn, n = 60, l0 = -64, l1 = -22, td = 3, far = 14) => {
      gid++;
      for (let i = 0; i < n; i++) {
        seed(140 + gid, i);
        let x, z;
        if (near.length && R() < 0.75) {
          const q = near[(R() * near.length) | 0],
            o = (R() < 0.8 ? -q.side : q.side) * (q.hw * 1.6 + td + far * R());
          x = q.x - q.dz * o;
          z = q.z + q.dx * o;
        } else [x, z] = TP(mix(g0, g1, R()), mix(l0, l1, R()));
        const c = S.cell(x, z);
        if (c >= 0 && S.sl[c] < 1.1 && S.tdist[c] > td && !S.onrock[c] && wr(x, z, 2) > 1.6 && fn(x, z, c) >= 0) return;
      }
    };
    for (let i = 0; i < 10; i++)
      inG(
        (x, z, c) => {
          const b = 1.4 + 1.3 * R(),
            r = stone(x, z, b, { bury: 0.3 + 0.15 * R(), moss: 0.6, extra: 0.7, bright: 0.95 + 0.25 * R() });
          if (r < 0) return r;
          for (let j = 0; j < 5; j++)
            stone(...around(x, z, b * 1.6), b * (0.3 + 0.3 * R()), { bury: 0.35, moss: 0.5, bright: 1.05 });
          const kd = ['scrub', 'alpenrose', 'fern', 'juniper'][i % 4],
            a0 = R() * 6.28;
          for (let j = 0; j < 6; j++) {
            const a = a0 + R() * 3.5,
              d = b * (1.2 + 0.9 * R());
            put(kd, x + Math.cos(a) * d, z + Math.sin(a) * d, (kd === 'scrub' ? 1.1 : 1.9) * (0.8 + 0.4 * R()), {
              free2: 1,
              noblock: 1,
              tint: 0.4,
              bright: 1.3,
            });
          }
          take(x, z, b * 2.5, 0.7);
          return r;
        },
        80,
        -64,
        -22,
        2,
        14,
      );
    //
    if (near.length)
      inG(
        (x, z) => {
          const q = near.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
          return lay('snag', x, z, yawTo(q.dx, q.dz) + gauss(R) * 0.3, 1.4, {
            gap: 1.2,
            tint: 0.8,
            extra: 0.2,
            bright: 0.9,
          });
        },
        80,
        -64,
        -22,
        4,
        6,
      );
    for (let i = 0; i < 8; i++)
      inG((x, z, c) => {
        const kd = ['snag', 'silverlog', 'rootplate', 'log'][i % 4],
          yaw = R() < 0.5 ? down(c) + gauss(R) * 0.5 : R() * 6.28,
          sc = kd === 'snag' ? 1.3 + 0.3 * R() : kd === 'rootplate' ? 1.4 : 1.6 + 0.4 * R();
        const r = lay(kd, x, z, yaw, sc, { gap: 1.0, maxG: 0.8, tint: 0.3 + 0.4 * R(), extra: 0.3, bright: 1.1 });
        if (r < 0) return r;
        take(x, z, 4, 0.7);
        for (let j = 0; j < 4; j++) {
          const t = (R() - 0.5) * 7,
            d = (R() < 0.5 ? -1 : 1) * (1.2 + 1.2 * R());
          put('fern', x + Math.cos(yaw) * t - Math.sin(yaw) * d, z + Math.sin(yaw) * t + Math.cos(yaw) * d, 2.0, {
            free2: 1,
            noblock: 1,
            tint: 0.5,
            bright: 1.3,
          });
        }
        return r;
      });
    for (let i = 0; i < 3; i++)
      inG((x, z) => put('snapped', x, z, i ? 1.7 : 1.5, { tint: 0.5, bright: 1.0 }), 80, -64, -20, 6);
    //
    for (let i = 0; i < 13; i++)
      inG(
        (x, z, c) => {
          if (S.taken[c] > 0.3) return -1;
          const wet = S.tdist[c] < 10,
            [kd, sc] = wet
              ? [
                  ['willow', 1.2],
                  ['fern', 2.4],
                  ['scrub', 1.4],
                ][i % 3]
              : [
                  ['scrub', 1.6],
                  ['alder', 1.1],
                  ['mugo', 1.2],
                  ['alpenrose', 2.3],
                  ['bramble', 1.7],
                  ['fern', 2.4],
                ][i % 6];
          const ax = R() * 3.14,
            tint = 0.25 + 0.45 * R();
          let ok = 0;
          for (let j = 0; j < 7; j++) {
            const a = gauss(R) * 3,
              b = gauss(R) * 1.6;
            if (
              put(
                kd,
                x + Math.cos(ax) * a - Math.sin(ax) * b,
                z + Math.sin(ax) * a + Math.cos(ax) * b,
                sc * (j ? 0.75 + 0.4 * R() : 1.15),
                {
                  yaw: kd === 'alder' ? down(c) : ax + (R() - 0.5),
                  tint: tint + (R() - 0.5) * 0.15,
                  free2: 1,
                  noblock: 1,
                  bright: 1.25 + 0.25 * R(),
                  shrink: 0.4,
                },
              ) >= 0
            )
              ok++;
          }
          if (ok < 3) return -1;
          take(x, z, 5, 0.8);
          return 1;
        },
        80,
        -64,
        -22,
        4,
        16,
      );
    for (let i = 0; i < 6; i++)
      inG(
        (x, z, c) =>
          put('talus', x, z, 1.1 + 0.5 * R(), { yaw: down(c), extra: 0.6, tint: 0.4, bright: 1.1, loose: 1 }),
        60,
        -64,
        -22,
        2,
        10,
      );
  }
  let face0 = 0,
    face1 = 0;
  //
  {
    const s0 = V.s1 - 10,
      s1 = V.s1 + 8,
      cul = WA?.culvert,
      SR = T.shelfRock;
    face0 = tm.length;
    const rockAt = (x, z) => {
      const r = SR?.topAt ? SR.topAt(x, z) : null;
      return r != null && Number.isFinite(r) && r > T.heightAt(x, z) - 0.3;
    };
    const seat = (s, l, r) => {
      if (s > -110 && l > 15) return null;
      const [x, z] = TP(s, l),
        y = H(x, z),
        up = y - L.trackAt(s, 0, 0)[1],
        c = S.cell(x, z);
      if (c < 0 || up > -2.2 || seamDist(x, z) > -2 || S.bare(x, z)) return null;
      for (const w of walls)
        if (s > w.s0 - 0.5 && s < w.s1 + 1 && l < Math.abs(w.lat) + 0.8 + r * 0.5 && up > -(w.h || 6) - 0.5)
          return null;
      if (cul && Math.abs(s - cul.s) < 1.6 && y > cul.y - 3) return null;
      if (s < V.s1 + 4 && Math.abs(l) < (V.deckHalf || 2.7) + 1.5) return null;
      const on = rockAt(x, z);
      //
      if ((W.footprintAt?.(x, z) || 0) > 0.5 && !(on && l > 5 && up < -3)) return null;
      const e = clamp(r * 0.5, 0.6, 1.2),
        [gx, gz] = grad(x, z, e),
        sl = Math.hypot(gx, gz);
      if (sl > 3.5) return null;
      const hol = (H(x + 2, z) + H(x - 2, z) + H(x, z + 2) + H(x, z - 2)) / 4 - y;
      //
      const lo = on ? Math.min(y, H(x - (gx / (sl || 1)) * 0.5, z - (gz / (sl || 1)) * 0.5)) : y;
      const fit = on
        ? 2 * (SR.turfAt?.(x, z) || 0) +
          0.5 * (SR.talusAt?.(x, z) || 0) +
          1.2 * (1 - ss(0.5, 2, sl)) +
          clamp(hol, -1, 1)
        : 1 - sl * 0.2;
      return {
        s,
        l,
        x,
        y: lo,
        z,
        gx,
        gz,
        sl,
        on,
        fit: fit + (S.px[c] > 0 ? 1.5 : 0) + (l > 5 && l < 11 ? 0.8 : 0) - (wr(x, z, 0.5) < 0.6 ? 1 : 0),
        cap: Math.min(-up - 1.0, Math.max(1.5, S.cap[c]), Math.max(0.8, water(x, z, 0.5))),
      };
    };
    const cling = (name, P, sc, o = {}) => {
      if (!P) return false;
      const k = K[name],
        v = o.v ?? (R() * k.v.length) | 0,
        M = k.v[v];
      const tl = o.tilt ?? clamp(0.25 + P.sl * 0.2, 0.25, 0.6);
      let sy = o.sy ?? 1;
      const h = M.hi[1] * sc * sy;
      if (h > P.cap) {
        if (P.cap < h * 0.4) return false;
        const g = P.cap / h;
        sy *= Math.max(0.65, g);
        if (g < 0.65) sc *= g / 0.65;
      }
      const dx = -P.gx / (P.sl || 1),
        dz = -P.gz / (P.sl || 1);
      emit(
        name,
        P.x,
        P.y - 0.15 * sc - 0.1 * P.sl,
        P.z,
        sc,
        yawTo(dx, dz) + (R() - 0.5) * 1.5,
        sy,
        tl,
        P.gx,
        P.gz,
        o.tint ?? 0.3,
        o.extra || 0,
        (name === 'juniper' ? 0.7 : 0.85) + 0.2 * R(),
        HAB[name][2] * Math.min(1.5, h),
        v,
      );
      return true;
    };
    const wedge = (P, b) => {
      if (!P) return;
      const name = b > 0.55 ? 'boulder' : 'stone',
        k = K[name],
        v = (R() * k.v.length) | 0,
        sc = b / 0.6;
      emit(
        name,
        P.x,
        P.y + k.v[v].lo[1] * sc * 0.3,
        P.z,
        sc,
        R() * 6.283,
        1,
        0.75,
        P.gx,
        P.gz,
        0.35,
        0.6 + 0.4 * R(),
        0.85 + 0.3 * R(),
        0,
        v,
      );
    };
    //
    const cand = [];
    for (let i = 0; s0 + i * 0.7 <= s1; i++)
      for (let j = 0; j * 0.7 <= 24; j++) {
        const l = -9 + j * 0.7;
        if (Math.abs(l) < 4.5) continue;
        const P = seat(s0 + i * 0.7 + ih(i, j, 61) * 0.6, l + ih(i, j, 62) * 0.6, 1.4);
        if (P) {
          P.fit += 0.5 * ih(i, j, 63) + (l > 0 ? 1.5 : 0);
          P.id = i * 100 + j;
          cand.push(P);
        }
      }
    cand.sort((a, b) => b.fit - a.fit);
    const kinds = [
        ['scrub', 0.95, 0.35],
        ['bush', 0.85, 0.8, RUST, 1],
        ['mugo', 0.8, 0.3],
        ['alpenrose', 1.4, 0.4],
        ['bush', 0.8, 0.8, GOLD, 0],
        ['juniper', 1.6, 0.3],
        ['bramble', 1.05, 0.7],
        ['alpenrose', 1.3, 0.4],
        ['bush', 0.75, 0.85, ROWAN, 1],
        ['scrub', 0.85, 0.6],
        ['juniper', 1.5, 0.3],
        ['bush', 0.7, 0.8, BIRCH, 2],
        ['bramble', 0.95, 0.6],
      ],
      used = [];
    for (const P of cand) {
      if (used.length >= kinds.length) break;
      if (
        used.some((q) => Math.hypot(q.x - P.x, q.z - P.z) < 3.0) ||
        (P.l < 0 && used.filter((q) => q.l < 0).length > 2)
      )
        continue;
      seed(180, P.id);
      const [kd, sc, t0, hc, v] = P.cap < 1 ? ['juniper', 1.3, 0.3] : kinds[used.length],
        tint = t0 + 0.15 * R(),
        sy = kd === 'juniper' ? 1.2 : 0.8,
        g = P.on ? 1 : 1.2,
        ex = hc !== undefined ? { extra: col(hc), v } : {};
      used.push(P);
      cling(kd, P, sc * g * 1.1, { tint, sy, ...ex });
      for (let j = 0, m = 0; j < 12 && m < 6; j++) {
        const Q = seat(P.s + gauss(R) * 1.1, P.l + gauss(R) * 0.7, 0.8);
        if (!Q || Math.abs(Q.y - P.y) > 2) continue;
        if (m < 3) cling(kd, Q, sc * g * (0.65 + 0.3 * R()), { tint: tint + (R() - 0.5) * 0.15, sy, ...ex });
        else cling(m % 2 ? 'tussock' : 'fern', Q, 1.2 + 0.4 * R(), { tint: 0.45, tilt: 0.6 });
        m++;
      }
      //
      if (!P.on && used.length % 2) {
        const b = 0.7 + 0.5 * R();
        wedge(seat(P.s + 1.5, P.l + 0.5, b), b);
        for (let j = 0; j < 3; j++) wedge(seat(P.s + 1.5 + gauss(R), P.l + 1 + R() * 0.5, 0.5), b * 0.4);
      }
    }
    //
    let tufts = 0;
    for (const P of cand) {
      if (!P.on || P.fit < 3.2 || P.sl > 2.2) continue;
      seed(181, P.id);
      const f = vn(P.x / 3, P.z / 3, 511);
      if (R() > 0.45 + 0.4 * f) continue;
      const r = R();
      if (
        cling(r < 0.55 ? 'tussock' : r < 0.8 ? 'bilberry' : 'juniper', P, (r < 0.8 ? 1.1 : 0.8) + 0.5 * R(), {
          tint: 0.4 + 0.4 * R(),
          tilt: r < 0.55 ? 0.6 : 0.85,
        })
      )
        tufts++;
    }
    count._tufts = tufts;
    //
    let logs = 0;
    seed(182, 0);
    for (const P of cand) {
      if (logs || P.l < 0 || P.cap < 1) continue;
      const name = 'silverlog',
        sc = 1.2,
        k = K[name],
        v = (R() * k.v.length) | 0,
        M = k.v[v];
      const yaw = yawTo(-P.gx, -P.gz) + (R() < 0.5 ? 1.3 : -1.3) + gauss(R) * 0.3,
        ux = Math.cos(yaw),
        uz = Math.sin(yaw),
        a = M.lo[0] * 0.8 * sc,
        b = M.hi[0] * 0.8 * sc;
      const hs = [];
      for (let j = 0; j <= 6; j++) {
        const t = mix(a, b, j / 6),
          f = frame(P.x + ux * t, P.z + uz * t),
          Q = seat(f.s, f.lat, 0.8);
        if (!Q) break;
        hs.push(H(Q.x, Q.z));
      }
      if (hs.length < 7) continue;
      const g = (hs[6] - hs[0]) / (b - a),
        base = hs[0] - g * a;
      let top = -1e9,
        gap = 0;
      for (let j = 0; j <= 6; j++) {
        hs[j] -= base + g * mix(a, b, j / 6);
        top = Math.max(top, hs[j]);
      }
      for (let j = 0; j <= 6; j++) gap = Math.max(gap, top - hs[j]);
      if (gap > 1.0 || Math.abs(g) > 1.2) continue;
      emit(name, P.x, base + top * 0.6 - 0.05, P.z, sc, yaw, 1, -1, ux * g, uz * g, 0.6, 0.3, 0.85, 0, v);
      logs++;
    }
    count._cling = used.length;
    count._clingLogs = logs;
    face1 = tm.length;
  }
  //
  {
    let made = 0;
    const spots = [];
    const next = order(190, 1);
    for (let i = 0; i < 8000 && made < 55 * dens; i++) {
      const k = next();
      if (
        S.vu[k] < 80 ||
        S.edge[k] < 5 ||
        S.edge[k] > 13 ||
        S.px[k] < 4 ||
        S.sl[k] > 1 ||
        S.tdist[k] < 8 ||
        S.taken[k] > 0.3
      )
        continue;
      const x = S.cx(k),
        z = S.cz(k);
      if (spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < 16)) continue;
      //
      const ax = yawTo(-(S.edge[k + S.NX] - S.edge[k - S.NX]), S.edge[k + 1] - S.edge[k - 1]),
        big = clamp(14 / S.px[k], 1.1, 2.0);
      const kd = pickW([
          ['grove', 3],
          ['groveLine', 2],
          ['groveGold', 1 + S.larch[k]],
          ['groveDark', 1.5],
        ]),
        tint = kd === 'groveGold' ? 0.6 : 0.2 + 0.3 * R();
      let ok = 0;
      for (let q = -3; q <= 3; q++) {
        if (R() < 0.2) continue;
        const a = q * 4.5 * big + gauss(R),
          b = gauss(R) * 2.5,
          s = big * (1.1 - 0.15 * Math.abs(q)) * (0.8 + 0.4 * R());
        if (
          put(
            Math.abs(q) === 3 ? 'groveDark' : kd,
            x + Math.cos(ax) * a - Math.sin(ax) * b,
            z + Math.sin(ax) * a + Math.cos(ax) * b,
            s,
            { yaw: ax + gauss(R) * 0.4, sy: 1.2 + 0.5 * R(), tint: tint + (R() - 0.5) * 0.15, loose: 1, shrink: 0.6 },
          ) >= 0
        )
          ok++;
      }
      if (ok < 2) continue;
      spots.push([x, z]);
      take(x, z, 10, 0.7);
      made++;
    }
    count._fringe = made;
  }
  //
  let fans = 0;
  const fan = (k, len) => {
    const ux = S.gx[k] / S.sl[k],
      uz = S.gz[k] / S.sl[k];
    let x = S.cx(k),
      z = S.cz(k);
    fans++;
    const fresh = R() < 0.35 ? 0.2 : 0.7;
    let dx = -ux,
      dz = -uz;
    const edgeK = pickW([
      ['mugo', 2],
      ['juniper', 2],
      ['alder', 1],
    ]);
    for (let t = 0; t < len; t += 2) {
      const c = S.cell(x, z);
      if (c < 0 || S.tdist[c] < 2 || S.mead[c] > 0.5) break;
      const u = t / len,
        wdt = 1.5 + t * 0.4,
        yaw = yawTo(dx, dz),
        near = S.px[c] > 16;
      if (S.sl[c] > 0.1) {
        dx = mix(dx, -S.gx[c] / S.sl[c], 0.4);
        dz = mix(dz, -S.gz[c] / S.sl[c], 0.4);
        const l = Math.hypot(dx, dz);
        dx /= l;
        dz /= l;
      }
      const P = (o = gauss(R) * wdt * 0.6) => [x - dz * o + (R() - 0.5), z + dx * o + (R() - 0.5)];
      take(x, z, wdt + 1.5);
      if (t % 4 === 0)
        for (let q = 0; q < 1 + wdt / 4; q++)
          put(u < 0.35 ? 'rubbly' : 'talus', ...P(), (u < 0.35 ? 1.1 : 0.7 + 0.6 * u) * (near ? 1 : 1.5), {
            yaw: yaw + gauss(R) * 0.3,
            extra: fresh,
            tint: 0.1,
          });
      if (near)
        for (let q = 0; q < 3; q++)
          stone(...P(), mix(0.12, 0.5, u * u) * (0.6 + 0.9 * R()), { extra: fresh + 0.3 * R(), moss: 0.1, bury: 0.3 });
      //
      if (fresh > 0.5 && R() < 0.6) {
        if (near)
          for (let q = 0; q < 3; q++)
            put(
              pickW([
                ['bearberry', 3],
                ['bilberry', 2],
                ['fescue', 1],
              ]),
              ...P(),
              0.9 + 0.5 * R(),
              { tint: 0.3 + 0.5 * R(), free2: 1 },
            );
        else if (R() < 0.4) put('groveRust', ...P(), 0.6, { sy: 0.6, tint: 0.6 });
      }
      for (const sd of [-1, 1])
        if (R() < 0.45) {
          const [px, pz] = P(sd * (wdt + 2 + R() * 2));
          if (near) put(edgeK, px, pz, 0.7 + 0.5 * R(), { yaw, tint: 0.3 });
          else if (R() < 0.5) put('groveLine', px, pz, 0.7 + 0.3 * R(), { yaw, sy: 0.8, tint: 0.3 });
        }
      x += dx * 2;
      z += dz * 2;
      if (S.sl[c] < 0.25 && t > 6) break;
    }
    stones(x + dx * 2, z + dz * 2, 0.9 + 0.9 * R(), 4, { age: fresh + 0.2, anyway: 1, moss: 0.2, bury: 0.35 });
  };
  const nextFan = order(191);
  for (let i = 0; i < 5000 && fans < 16 * dens; i++) {
    const k = nextFan();
    if (S.hill[k] > 0.3) continue;
    if (S.sl[k] < 0.45 || S.sl[k] > 1.0 || S.taken[k] > 0 || S.tdist[k] < 6) continue;
    if (S.s[k] > land.s0 - 10 && Math.abs(S.lat[k]) < 40) continue;
    const up = S.cell(S.cx(k) + (S.gx[k] / S.sl[k]) * 10, S.cz(k) + (S.gz[k] / S.sl[k]) * 10);
    if (up < 0 || (S.sl[up] < 1.0 && S.scree[k] < 0.4 && S.rock[up] < 0.6)) continue;
    fan(k, 14 + 20 * R());
  }
  //
  const slide = (x, z, len, wd) => {
    let dx = 0,
      dz = 1;
    for (let t = 0; t < len; t += 3) {
      const c = S.cell(x, z);
      if (c < 0 || S.tdist[c] < 3 || S.mead[c] > 0.5) break;
      const sl = Math.max(S.sl[c], 0.05),
        u = t / len,
        near = S.px[c] > 16;
      if (t === 0) {
        dx = -S.gx[c] / sl;
        dz = -S.gz[c] / sl;
      } else {
        dx = mix(dx, -S.gx[c] / sl, 0.3);
        dz = mix(dz, -S.gz[c] / sl, 0.3);
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
      }
      const P = (o) => [x - dz * o + (R() - 0.5) * 2, z + dx * o + (R() - 0.5) * 2],
        yaw = yawTo(dx, dz);
      take(x, z, wd * 1.8);
      if (near) {
        for (let q = 0; q < 4; q++) put(R() < 0.7 ? 'dGrass' : 'rubbly', ...P(gauss(R) * wd * 0.4), 1, { tint: 0.4 });
      } else if (R() < 0.5) put('rubbly', ...P(gauss(R) * wd * 0.3), 1.6);
      for (const sd of [-1, 1]) {
        const [px, pz] = P(sd * wd * (0.7 + 0.5 * R()));
        if (near)
          thicket(px, pz, R() < 0.75 ? 'alder' : 'willow', 0.7 + 0.3 * R(), 2, { tint: 0.3, small: 'fern', yaw });
        else if (t % 6 === 0) put('groveLine', px, pz, 0.9 + 0.4 * R(), { yaw, tint: 0.3 });
        if (R() < 0.5) put('snapped', ...P(sd * wd * (1.3 + 0.6 * R())), 0.8 + 0.6 * R(), { extra: 0.5, tint: 0.6 });
      }
      if (R() < 0.3)
        lay(R() < 0.5 ? 'log' : 'silverlog', ...P(gauss(R) * wd * 0.5), yaw + gauss(R) * 0.4, 1 + 0.4 * R(), {
          extra: 0.6,
          tint: 0.7,
          gap: 1.2,
        });
      x += dx * 3;
      z += dz * 3;
    }
    const yaw = yawTo(dx, dz) + 1.57;
    for (let i = 0; i < 26; i++) {
      const a = gauss(R) * wd * 0.8,
        b = gauss(R) * 3;
      lay(
        pickW([
          ['log', 3],
          ['silverlog', 2],
          ['snag', 1.5],
          ['rootplate', 0.5],
        ]),
        x - dz * a + dx * b,
        z + dx * a + dz * b,
        yaw + gauss(R) * 0.35,
        1 + 0.5 * R(),
        { extra: 0.5 + 0.5 * R(), tint: 0.7, gap: 1.5, free2: 1, lift: i > 12 ? 0.3 * R() + 0.2 : 0, maxG: 1.1 },
      );
    }
    take(x, z, wd * 1.5);
  };
  {
    const ch = PLAN.chute;
    if (ch && G.footAt) {
      seed(192, 0);
      const [x, z] = TP(ch.s - 12, -(G.footAt(ch.s) + 50));
      slide(x, z, 40, ch.width * 0.5);
    }
  }
  {
    const k = find(193, 4000, (k) =>
      S.sl[k] > 0.45 && S.sl[k] < 1.0 && S.lat[k] < -40 && S.px[k] > 5 && S.px[k] < 16 && S.floor[k] < 0.3
        ? S.px[k] * (0.6 + S.hol[k] + R() * 0.5) * (1 - 0.5 * sat(S.can[k]))
        : 0,
    );
    if (k >= 0) slide(S.cx(k), S.cz(k), 60, 9);
  }
  //
  {
    const k = find(194, 4000, (k) =>
      S.sl[k] < 0.6 &&
      S.lat[k] < -45 &&
      S.px[k] > 7 &&
      S.px[k] < 20 &&
      S.tdist[k] > 15 &&
      !S.taken[k] &&
      S.mead[k] < 0.1 &&
      S.edge[k] < 20
        ? S.px[k] * (0.3 + sat(S.can[k])) * (0.5 + R())
        : 0,
    );
    if (k >= 0) {
      const x = S.cx(k),
        z = S.cz(k),
        yaw = R() * 6.28;
      take(x, z, 16, 0.8);
      for (let i = 0; i < 40; i++)
        deadfall(
          ...around(x, z, 8),
          pickW([
            ['snag', 2],
            ['log', 2],
            ['rootplate', 1.2],
            ['silverlog', 1],
          ]),
          { yaw: yaw + (R() - 0.5) * 0.85, sc: 1 + 0.4 * R(), fresh: 1, extra: 0.4, free2: i > 15, gap: 1 },
        );
      if (S.px[k] > 14)
        for (let i = 0; i < 30; i++)
          put(
            pickW([
              ['fireweed', 2],
              ['bramble', 2],
              ['dHerb', 1],
              ['rowan', 0.3],
            ]),
            ...around(x, z, 9),
            1 + 0.5 * R(),
            { tint: 0.5, free2: 1 },
          );
      else
        for (let i = 0; i < 14; i++)
          put(i % 3 ? 'grove' : 'groveGold', ...around(x, z, 9), 0.7 + 0.6 * R(), { sy: 0.7, tint: 0.4, yaw });
      for (let i = 0; i < 6; i++) put('snapped', ...around(x, z, 12), 1 + 0.4 * R(), { extra: 0.4 });
    }
  }
  //
  const axis = (k) => {
    const A = G.axisAt ? G.axisAt(S.vu[k]) : { dx: 1, dz: 0 };
    return yawTo(A.dx, A.dz);
  };
  const seen = (k) => S.see[k] || S.px[k] * 0.6;
  const grow_ = (px) => clamp(11 / Math.max(px, 3), 1, 2.0); //
  const headroom = (k) => S.wtop[k] - S.h[k];
  const fore = (k) => S.s[k] > land.s0 - 10 && S.lat[k] > -64;
  const valley = (k) => S.vu[k] > 60 && S.vu[k] < 400 && S.lat[k] < -50 && !fore(k);
  const gap_ = (k) => ss(1.5, 7, S.edge[k]) * (1 - sat(S.can[k] * 1.5)) * (0.15 + 0.85 * S.open[k]); //
  const warm = (c) =>
    c === RUST || c === GOLD || c === ROWAN || c === BIRCH || c === BRAMBLE || c === BERRY || c === WILLOW;
  //
  function scrubHue(k, x, z) {
    const f = fbm(x / 38, z / 38, 2, 521) + (R() - 0.5) * 0.5,
      up = ss(4, 28, S.rise[k]),
      damp = S.moist[k] + 0.2 * (1 - ss(3, 12, S.edge[k]));
    if (damp > 0.65 && R() < 0.5)
      return hue([
        [DARK, SCRUB, 3],
        [SCRUB, GOLD, 2],
        [ALDER, SCRUB, 1.5],
        [RUST, DARK, 1],
      ]);
    if (R() < 0.3 + 0.3 * up)
      return hue([
        [RUST, GOLD, 3],
        [RUST, DARK, 2],
        [ROWAN, RUST, 1.2],
        [BRAMBLE, RUST, 1],
      ]);
    if (f > 0.1)
      return hue([
        [GOLD, RUST, 3],
        [GOLD, SCRUB, 2],
        [BIRCH, GOLD, 1.2],
        [WILLOW, GOLD, 1],
      ]);
    return hue([
      [DARK, RUST, 2.5],
      [SCRUB, GOLD, 2],
      [DARK, SCRUB, 1.5],
      [GOLD, DARK, 1],
    ]);
  }
  const turnAt = (k, hc) =>
    (warm(hc[0]) ? 0.78 + 0.12 * ss(0, 25, S.rise[k]) : 0.3 + 0.15 * S.sun[k]) + (R() - 0.5) * 0.2;
  const formOf = (c) =>
    c === ROWAN || c === BRAMBLE ? 1 : c === BIRCH || c === GOLD ? (R() < 0.5 ? 2 : 0) : c === WILLOW ? 3 : 0;
  //
  function island(x, z, size, n, rad, hc, o = {}) {
    const ax = o.yaw ?? R() * 3.14,
      ux = Math.cos(ax),
      uz = Math.sin(ax),
      el = o.el ?? 1.5,
      tint = o.tint ?? 0.8,
      v = formOf(hc[0]);
    let ok = 0;
    for (let i = 0; i < n; i++) {
      const a = i ? gauss(R) * rad * el : 0,
        b = i ? gauss(R) * rad * 0.7 : 0,
        c = i && R() < 0.25 ? hc[1] : hc[0],
        px = x + ux * a - uz * b,
        pz = z + uz * a + ux * b;
      const oo = {
        tint: (c === hc[0] ? tint : warm(c) ? 0.8 : 0.35) + (R() - 0.5) * 0.2,
        yaw: ax + (R() - 0.5) * 1.5,
        sy: 0.85 + 0.3 * R(),
        free2: 1,
        noblock: 1,
        shrink: 0.45,
        only: o.only,
        floor: o.floor,
        cap: o.cap,
        lift: o.lift,
        maxSl: o.maxSl,
        bright: (o.bright || 1) * (0.88 + 0.25 * R()),
      };
      const s = size * (i ? 0.7 + 0.4 * R() : 1.1);
      if (
        (c === DARK
          ? put('alpenrose', px, pz, s * 1.3, oo)
          : put('bush', px, pz, s, { ...oo, v: c === hc[0] ? v : formOf(c), extra: col(c) })) >= 0
      )
        ok++;
    }
    return ok;
  }
  function mass(x, z, size, hc, o = {}) {
    const c = S.cell(x, z);
    if (c < 0) return false;
    const px = o.px ?? seen(c),
      tint = o.tint ?? turnAt(c, hc),
      yaw = o.yaw ?? R() * 3.14;
    if (px > 15) return island(x, z, 0.9 * Math.min(size, 1.4), o.n || 5, 1.8, hc, { ...o, yaw, tint }) > 0;
    const v = o.v ?? (hc[0] === RUST || hc[0] === DARK ? 1 : 0);
    return (
      put('clump', x, z, size, {
        v,
        yaw,
        tint,
        extra: col(hc[0], hc[1]),
        sy: (o.sy ?? (v === 1 ? 1.3 : 1.1)) * (0.85 + 0.3 * R()),
        floor: o.floor,
        only: o.only,
        cap: o.cap,
        shrink: 0.5,
        loose: 1,
        bright: (hc[0] === RUST ? 0.85 : 1) * (0.9 + 0.25 * R()),
        maxSl: o.maxSl,
      }) >= 0
    );
  }
  //
  const EYE_ = SEEN.length ? SEEN[SEEN.length >> 1].p : G.EYE || [0, 0, 0],
    away = (x, z) => yawTo(x - EYE_[0], z - EYE_[2]);
  //
  function heap(x, z, b, hc, o = {}) {
    const c = S.cell(x, z);
    if (c < 0) return false;
    const age = o.age ?? 0.6 + 0.4 * R(),
      px = o.px ?? S.px[c];
    const so = {
      extra: age,
      moss: o.moss ?? 0.25 + 0.3 * R(),
      bury: o.bury ?? 0.3 + 0.15 * R(),
      sy: 0.85 + 0.3 * R(),
      fit: o.fit ?? 0.55,
      floor: o.floor,
      only: o.only,
      cap: o.cap,
      lift: o.lift,
      bright: 1.05 + 0.35 * R(),
      maxSl: o.maxSl,
      free2: o.free2,
    };
    if (stone(x, z, b, b > 0.55 ? { ...so, v: [0, 1, 2, 3][(R() * 4) | 0] } : so) < 0) return false;
    const back = o.back ?? away(x, z),
      n = o.n ?? 4;
    if (o.glade)
      for (const t of [1, 2.4]) glades.push(x - Math.cos(back) * b * t, z - Math.sin(back) * b * t, (b * 2.1) ** 2);
    for (let i = 0; i < n; i++) {
      const a = back + 3.14 + gauss(R) * 1.4,
        d = b * (1.4 + 1.6 * R());
      stone(x + Math.cos(a) * d, z + Math.sin(a) * d, b * (0.3 + 0.3 * R()), {
        ...so,
        sy: 0.85 + 0.3 * R(),
        extra: age * (0.6 + 0.4 * R()),
        bright: 0.95 + 0.4 * R(),
      });
    }
    const base = { floor: o.floor, only: o.only, cap: o.cap, lift: o.lift },
      tint = turnAt(c, hc);
    if (px > 15) {
      if (px > 25)
        for (let i = 0; i < 5; i++) {
          const a = R() * 6.283,
            d = b * (1.4 + 2.5 * R());
          stone(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.06 + b * 0.14 * R(), {
            extra: age * 0.5,
            low: o.low,
            floor: o.floor,
            only: o.only,
          });
        }
      const m = o.m ?? 4,
        v = formOf(hc[0]);
      for (let i = 0; i < m; i++) {
        const a = back + gauss(R) * 0.8,
          d = b * (1.3 + 1.0 * R()),
          s = (o.sh ?? 0.8) * (0.8 + 0.4 * R()),
          oo = { ...base, tint: tint + (R() - 0.5) * 0.2, free2: 1, noblock: 1, shrink: 0.45 };
        if (hc[0] === DARK) put('alpenrose', x + Math.cos(a) * d, z + Math.sin(a) * d, s * 1.3, oo);
        else put('bush', x + Math.cos(a) * d, z + Math.sin(a) * d, s, { ...oo, v, extra: col(hc[0]) });
      }
      for (let i = 0; i < 5; i++) {
        const a = R() * 6.283,
          d = b * (1.0 + 0.6 * R());
        put('tussock', x + Math.cos(a) * d, z + Math.sin(a) * d, 1.1 + 0.4 * R(), {
          ...base,
          tint: 0.6,
          free2: 1,
          noblock: 1,
          shrink: 0.3,
        });
      }
    } else
      for (let i = 0; i < 3; i++) {
        const a = back + (i - 1) * 1.1 + gauss(R) * 0.4,
          d = b * 1.8 + 0.8;
        put('clump', x + Math.cos(a) * d, z + Math.sin(a) * d, clamp(0.5 + b * 0.3, 0.8, 1.5) * (0.8 + 0.4 * R()), {
          ...base,
          v: 2,
          extra: col(hc[0], hc[1]),
          tint,
          sy: 0.9,
          shrink: 0.5,
          loose: 1,
        });
      }
    return true;
  }
  //
  function run(path, size, hc, o = {}) {
    let ok = 0;
    const tint = o.tint ?? 0.6,
      n = path.length;
    for (let i = 0; i < n; i++) {
      const [x, z, yaw] = path[i],
        c = S.cell(x, z);
      if (c < 0) continue;
      const u = n > 1 ? i / (n - 1) : 0.5,
        taper = 0.7 + 0.4 * Math.sin(Math.PI * clamp(u, 0.08, 0.92)),
        px = o.px ?? seen(c);
      if (i && i < n - 1 && R() < (o.gaps ?? 0.1)) continue;
      const h2 = R() < 0.15 ? [hc[1], hc[0]] : hc,
        s = size * taper * (0.85 + 0.3 * R()),
        t = (h2 === hc ? tint : turnAt(c, h2)) + (R() - 0.5) * 0.2,
        br = (h2[0] === RUST ? 0.85 : 1) * (0.9 + 0.22 * R());
      if (px > 15) {
        if (
          island(x, z, (o.v === 2 ? 0.7 : 1.0) * Math.min(s, 1.4), 5, 2.2, h2, {
            yaw,
            el: 2.2,
            tint: t,
            only: 1,
            bright: br,
            cap: o.cap,
            maxSl: 1.6,
          })
        )
          ok++;
      } else if (
        spread('band', x, z, s, yaw + gauss(R) * 0.1, {
          v: o.v ?? 0,
          extra: col(h2[0], h2[1]),
          tint: t,
          sy: (o.sy || 1.1) * (0.85 + 0.35 * R()),
          bright: br,
          tol: 2.6,
          lie: 0.35,
          f: 0.55,
          only: 1,
          maxSl: 1.5,
          cap: o.cap,
          shrink: 0.5,
        }) >= 0
      )
        ok++;
      else if (
        put('clump', x, z, s * 1.1, {
          v: o.v === 2 ? 1 : 0,
          yaw,
          extra: col(h2[0], h2[1]),
          tint: t,
          sy: 1.1,
          bright: br,
          loose: 1,
          only: 1,
          cap: o.cap,
          maxSl: 1.6,
        }) >= 0
      )
        ok++;
      take(x, z, 4 * s, 0.8);
    }
    return ok;
  }
  //
  function walk(x, z, len, step, mode, side = 1, lean = 0) {
    const path = [];
    let dx = 0,
      dz = 0;
    for (let t = 0; t <= len; t += step) {
      const c = S.cell(x, z);
      if (c < 0 || S.w[c] <= 0 || S.tdist[c] < 5 || fore(c) || S.can[c] > 1.1) break;
      let [gx, gz] = grad(x, z, 5);
      const sl = Math.hypot(gx, gz) || 1;
      gx /= sl;
      gz /= sl;
      let ex, ez;
      if (mode === 2) {
        const i = c % S.NX,
          j = (c / S.NX) | 0;
        if (i < 2 || j < 2 || i > S.NX - 3 || j > S.NZ - 3) break;
        const a = S.edge[c + 2] - S.edge[c - 2],
          b = S.edge[c + 2 * S.NX] - S.edge[c - 2 * S.NX],
          l = Math.hypot(a, b) || 1;
        ex = (-b / l) * side;
        ez = (a / l) * side;
      } else if (mode === 1) {
        ex = -gx;
        ez = -gz;
      } else {
        ex = -gz * side - gx * lean;
        ez = gx * side - gz * lean;
      }
      const w = gauss(R) * 0.15,
        l0 = Math.hypot(ex, ez) || 1;
      ex /= l0;
      ez /= l0;
      [ex, ez] = [ex - ez * w, ez + ex * w];
      if (t) {
        ex = mix(dx, ex, 0.5);
        ez = mix(dz, ez, 0.5);
        const l = Math.hypot(ex, ez) || 1;
        ex /= l;
        ez /= l;
      }
      dx = ex;
      dz = ez;
      path.push([x, z, yawTo(dx, dz)]);
      x += dx * step;
      z += dz * step;
    }
    return path;
  }
  //
  {
    const hill = (k) => S.hill[k] > 0.3 && S.see[k] > 0 && !fore(k);
    //
    const below = (k, d) => {
      const sl = S.sl[k] || 1,
        x = S.cx(k) + (S.gx[k] / sl) * d,
        z = S.cz(k) + (S.gz[k] / sl) * d,
        q = S.cell(x, z);
      return q < 0 ? 0 : S.bare(x, z, 3) ? 1 : Math.max(S.rock[q], ss(0.7, 1.2, S.sl[q]) * 0.6);
    };
    const nt = sites(
      30,
      4,
      18,
      (k, x, z) => {
        if (
          !hill(k) ||
          S.sl[k] < 0.22 ||
          S.sl[k] > 1.2 ||
          S.tdist[k] < 10 ||
          S.can[k] > 0.4 ||
          S.rise[k] < 3 ||
          S.open[k] < 0.35
        )
          return 0;
        const src = Math.max(below(k, 8), below(k, 16), below(k, 24) * 0.8);
        return (
          (0.4 + 1.5 * src + 1.2 * S.scree[k] + 0.6 * sat(S.hol[k] * 4) + 0.3 * sat(Math.log2(S.flow[k]) / 5)) *
          gap_(k) *
          S.open[k]
        );
      },
      (q) => {
        const k = q.k,
          px = seen(k),
          g = clamp(13 / px, 1.2, 2.0),
          age = R() < 0.7 ? 0.05 + 0.2 * R() : 0.35 + 0.3 * R(),
          hc = R() < 0.55 ? [DARK, SCRUB] : scrubHue(k, q.x, q.z);
        let x = q.x,
          z = q.z,
          [gx, gz] = grad(x, z, 6),
          l = Math.hypot(gx, gz) || 1,
          dx = -gx / l,
          dz = -gz / l,
          ok = 0;
        //
        for (let t = 0; t < 14; t += 2) {
          const c = S.cell(x - dx * 2, z - dz * 2);
          if (c < 0 || S.w[c] <= 0 || S.bare(x - dx * 4, z - dz * 4, 2)) break;
          x -= dx * 2;
          z -= dz * 2;
        }
        const segs = 2 + ((R() * 2) | 0);
        for (let i = 0; i < segs; i++) {
          const v = i === segs - 1 ? 1 : 0,
            sc = g * (0.8 + 0.2 * i) * (0.9 + 0.2 * R()),
            L = (v ? 13 : 18) * sc,
            Wd = (v ? 5 : 4.5) * sc;
          const cx = x + dx * L * 0.45,
            cz = z + dz * L * 0.45,
            c = S.cell(cx, cz);
          if (c < 0 || S.w[c] <= 0 || fore(c)) break;
          const yaw = yawTo(dx, dz);
          if (
            spread('tongue', cx, cz, sc, yaw, {
              v,
              extra: age,
              tint: 0.05 + 0.15 * age,
              bright: 1.4 + 0.2 * R(),
              tol: 4.5,
              lie: 0.65,
              f: 0.5,
              only: 1,
              maxSl: 1.5,
              shrink: 0.6,
            }) < 0
          ) {
            if (
              put('talus', cx, cz, 1.4 * g, {
                yaw,
                extra: age,
                tint: 0.1,
                bright: 1.3,
                loose: 1,
                only: 1,
                maxSl: 1.5,
              }) < 0
            )
              break;
          }
          ok++;
          for (let t = -0.4; t <= 0.5; t += 0.3) take(cx + dx * L * t, cz + dz * L * t, Wd * (1.0 + t) + 3, 1);
          //
          for (const sd of [-1, 1]) {
            if (R() < 0.2) continue;
            const o = sd * (Wd * 0.85 + 2.5 * g),
              a = (R() - 0.3) * L * 0.4,
              sx = cx + dx * a - dz * o,
              sz = cz + dz * a + dx * o;
            run([[sx, sz, yaw + sd * 0.15]], g * 0.9, hc, { v: R() < 0.6 ? 2 : 0, tint: turnAt(c, hc), px });
          }
          x += dx * L * 0.75;
          z += dz * L * 0.75;
          [gx, gz] = grad(x, z, 6);
          l = Math.hypot(gx, gz);
          if (l < 0.2) break;
          dx = mix(dx, -gx / l, 0.5);
          dz = mix(dz, -gz / l, 0.5);
          l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
        }
        if (!ok) return false;
        //
        for (let i = 0; i < 7; i++) {
          const a = 3 + 16 * R() ** 1.5,
            o = gauss(R) * 5 * g;
          stone(x + dx * a - dz * o, z + dz * a + dx * o, (0.6 + 0.4 * R() + a * 0.03) * Math.min(g, 1.5), {
            extra: age + 0.2,
            moss: 0.15,
            bury: 0.25 + 0.15 * R(),
            fit: 0.6,
            only: 1,
            bright: 1.2 + 0.3 * R(),
          });
        }
        for (let i = 0; i < 2; i++) {
          const o = (i ? 1 : -1) * 7 * g;
          mass(x + dx * 10 - dz * o, z + dz * 10 + dx * o, g, scrubHue(k, x, z), { only: 1, px, v: 2 });
        }
      },
    );
    //
    const nb = sites(
      31,
      4,
      11,
      (k, x, z) => {
        if (!hill(k) || S.taken[k] > 0.6 || S.sl[k] > 1.3 || S.tdist[k] < 7 || S.open[k] < 0.1) return 0;
        return (
          (0.5 + sat(S.hol[k] * 5) + 0.5 * sat(Math.log2(S.flow[k]) / 5) + 0.4 * (1 - ss(4, 14, S.edge[k]))) *
          (0.1 + gap_(k)) *
          (0.3 + S.open[k])
        );
      },
      (q) => {
        const k = q.k,
          px = seen(k),
          g = grow_(px) * 1.2,
          damp = S.hol[k] > 0.06 || S.flow[k] > 12,
          r = R();
        const mode = S.sl[k] < 0.2 ? 2 : damp || r < 0.4 ? 1 : 0,
          side = R() < 0.5 ? 1 : -1;
        const hc =
          mode === 1 && damp && R() < 0.6
            ? hue([
                [ALDER, GOLD, 2],
                [DARK, SCRUB, 2],
                [GOLD, ALDER, 1.5],
                [RUST, SCRUB, 1],
              ])
            : scrubHue(k, q.x, q.z);
        const len = (30 + 30 * R()) * (0.8 + 0.3 * g),
          step = px > 15 ? 6 : 10 * g;
        let path = walk(q.x, q.z, len, step, mode, side, (R() - 0.5) * 0.6);
        const clear = (p) => {
          const c = S.cell(p[0], p[1]);
          return c >= 0 && S.taken[c] < 0.95;
        };
        let md = mode;
        path = path.filter(clear);
        if (md === 1 && path.length < 3) {
          md = 0;
          path = walk(q.x, q.z, len, step, 0, side, 0.3).filter(clear);
        }
        if (md !== 1)
          path = walk(q.x, q.z, len * 0.5, step, md, -side, 0)
            .slice(1)
            .reverse()
            .map((p) => [p[0], p[1], p[2] + 3.1416])
            .filter(clear)
            .concat(path);
        if (path.length < 2) return false;
        const v =
          hc[0] === RUST || hc[0] === DARK ? 2 : md === 1 ? (R() < 0.6 ? 1 : 0) : S.rise[k] > 18 || R() < 0.4 ? 2 : 0;
        if (run(path, g, hc, { v, tint: turnAt(k, hc), px, sy: v === 2 ? 1.6 : 1.3 }) < 2) return false;
        //
        if (R() < 0.7) {
          const o = (R() < 0.5 ? -1 : 1) * (6 + 4 * R()) * g,
            p2 = path
              .slice(1, Math.max(3, path.length - 1))
              .map((p) => [p[0] - Math.sin(p[2]) * o, p[1] + Math.cos(p[2]) * o, p[2]]),
            h2 = [hc[1], hc[0]];
          run(p2, g * 0.85, h2, { v: 2, tint: turnAt(k, h2), px, gaps: 0.25, sy: 1.2 });
        }
      },
    );
    //
    const nr = sites(
      33,
      5,
      14,
      (k, x, z) =>
        hill(k) && S.taken[k] < 0.5 && S.sl[k] < 1.1 && S.tdist[k] > 8 && S.open[k] > 0.2
          ? 0.3 + gap_(k) + S.scree[k]
          : 0,
      (q) => {
        const px = seen(q.k);
        if (
          !heap(q.x, q.z, clamp(9 / px, 1.0, 1.9) * (0.8 + 0.4 * R()), scrubHue(q.k, q.x, q.z), {
            only: 1,
            px,
            n: 3,
            floor: 0.8,
            bury: 0.4,
          })
        )
          return false;
        take(q.x, q.z, 4, 0.6);
      },
    );
    //
    const nc = sites(
      32,
      5,
      9,
      (k, x, z) =>
        hill(k) && S.taken[k] < 0.6 && S.sl[k] < 1.3 && S.open[k] > 0.1
          ? (0.3 + gap_(k)) * ss(-0.4, 0.2, fbm(x / 16, z / 16, 2, 531) + 0.4 * ss(5, 25, S.rise[k]))
          : 0,
      (q) => {
        const k = q.k,
          g = grow_(seen(k)),
          f = fbm(q.x / 20, q.z / 20, 2, 532) + 0.3 * ss(5, 25, S.rise[k]);
        const hc = f > 0.2 ? [RUST, BERRY] : f > -0.1 ? [BERRY, OCHRE] : [DARK, BERRY];
        const yaw = down(k) + (R() < 0.6 ? 1.57 : 0) + gauss(R) * 0.3;
        let ok = 0;
        for (let i = 0; i < 3; i++) {
          const [x, z] = i ? around(q.x, q.z, 4 * g) : [q.x, q.z];
          if (
            put('clump', x, z, g * (0.8 + 0.5 * R()), {
              v: 1,
              yaw: yaw + gauss(R) * 0.3,
              extra: col(hc[0], hc[1]),
              tint: turnAt(k, hc),
              sy: 0.7 + 0.3 * R(),
              only: 1,
              loose: 1,
              maxSl: 1.6,
              bright: 0.85 + 0.25 * R(),
            }) >= 0
          )
            ok++;
        }
        if (!ok) return false;
        take(q.x, q.z, 5 * g, 0.6);
      },
    );
    count._hill = `${nt}/${nb}/${nc}/${nr}`;
  }
  //
  //
  const RV = S.river;
  const rp = (q, o, a = 0) => [q.x - q.dz * o + q.dx * a, q.z + q.dx * o + q.dz * a]; //
  for (let i = 0; i < RV.length; i++) {
    const q = RV[i];
    if (q.u > REACH || q.u < -60) continue;
    const c = S.cell(q.x, q.z);
    if (c < 0) continue;
    const px = Math.max(S.px[c], 3),
      big = clamp(Math.sqrt(12 / px), 1, 1.6),
      near = px > 14,
      gorge = q.u < 75;
    const up = q.u > -6,
      away_ = -q.side,
      yaw = yawTo(q.dx, q.dz),
      inside = q.bend > 0 ? 1 : -1,
      edge = Math.max(q.hw, q.hw0) * 1.2 + 2;
    for (const sd of [-1, 1]) {
      seed(200, Math.round(q.u), sd);
      if (!(S.px[c] > 0 || q.u > 10) && R() > 0.4) continue;
      const belt = vn(q.u / 30, sd * 5, 93) + 0.25 * vn(q.u / 9, sd, 94),
        open = up && (sd !== away_ || q.both);
      const off =
        Math.max(q.hw * 1.8 + 2.5, edge + 2) +
        (gorge ? 3 : 0) +
        2 * (big - 1) +
        (sd === inside ? 2 * big : 0) +
        (near ? 0 : 2 * big);
      if (!open && belt > (up ? 0.1 : -0.45) + (gorge ? 0.2 : 0)) {
        const [x, z] = rp(q, sd * (off + 3 * R() * big), gauss(R));
        const kd = vn(q.u / 60, sd, 95) > 0.3 ? 'alder' : 'willow';
        if (near) {
          if (R() < 0.9)
            thicket(x, z, kd, 0.8 + 0.45 * R(), 3, { yaw, tint: kd === 'willow' ? 0.35 : 0.25, small: 'sedge', el: 2 });
        } else if (i % 2 === 0 || big < 1.3)
          put(kd === 'willow' ? 'groveWillow' : 'groveLine', x, z, (0.6 + 0.4 * R()) * Math.min(1.3, big), {
            sy: 0.7 + 0.3 * R(),
            yaw: yaw + gauss(R) * 0.25,
            tint: 0.2 + 0.3 * R(),
            loose: 1,
            shrink: 0.5,
          });
        take(x, z, 4 * big, 0.7);
      }
      if (near)
        for (let j = 0; j < 3; j++)
          put(
            pickW([
              ['sedge', 4],
              ['dock', 1.5],
              ['dGrass', 1],
            ]),
            ...rp(q, sd * (edge + 0.8 + 4 * R()), gauss(R) * 1.5),
            open ? 0.7 + 0.3 * R() : 1 + 0.5 * R(),
            { tint: 0.2 },
          );
    }
  }
  //
  const nb = 90 * dens,
    nextB = order(201);
  for (let i = 0, n = 0; i < nb * 8 && n < nb; i++) {
    const k = nextB();
    if ((S.s[k] > land.s0 - 10 && Math.abs(S.lat[k]) < 60) || S.onrock[k] || S.tdist[k] < 3) continue;
    if (R() > 0.3 + S.rock[k] + S.scree[k] - S.can[k] * 0.3) continue;
    const [x, z] = jit(k),
      big = Math.min(2.6, (0.6 + 1.4 * R() ** 2) * clamp(14 / Math.max(S.px[k], 4), 1, 1.5));
    if (stones(x, z, big, 2 + ((R() * 3) | 0), { moss: S.moist[k] }) >= 0) n++;
  }
  const nd = 45 * dens,
    nextD = order(202);
  for (let i = 0, n = 0; i < nd * 10 && n < nd; i++) {
    const k = nextD();
    if (
      Math.abs(S.lat[k]) < 25 ||
      (S.s[k] > land.s0 - 15 && S.lat[k] > -45) ||
      S.sl[k] > 1.0 ||
      S.rock[k] > 0.7 ||
      R() > 0.3 + S.can[k] + 0.3 * S.sl[k]
    )
      continue;
    const [x, z] = jit(k),
      r = R(),
      sc = (0.9 + 0.4 * R()) * clamp(14 / Math.max(S.px[k], 4), 1, 1.3);
    //
    if (r < 0.3) {
      if (deadfall(x, z, 'snag', { sc, tint: R() * 0.4 }) >= 0) n++;
    } else if (r < 0.5) {
      if (deadfall(x, z, R() < 0.5 ? 'log' : 'silverlog', { sc }) >= 0) n++;
    } else if (r < 0.75) {
      if (deadfall(x, z, 'mosslog', { sc, extra: 0.7, sink: 0.08 }) >= 0) n++;
    } else if (r < 0.85) {
      if (deadfall(x, z, 'rootplate', { sc, maxG: 0.6 }) >= 0) n++;
    } else if (r < 0.93) {
      if (put('snapped', x, z, 1.0 + 0.5 * R(), { tint: 0.2 }) >= 0) n++;
    } else if (stumpGroup(x, z) >= 0) n++;
  }
  //
  for (let s = PLAN.s0 + 40; s < PLAN.s1; s += 0.5) {
    const via = s > V.s0 - 1 && s < V.s1 + 1;
    for (const sd of [-1, 1]) {
      seed(203, Math.round(s * 2), sd);
      const P = (d) => TP(s + R() * 0.5, sd * d);
      const [x, z] = P(toe + 1),
        c = S.cell(x, z);
      if (c < 0 || S.px[c] < 8) continue;
      const near = S.px[c] > 25 ? 1 : 0.35;
      if (R() > near) continue;
      const rail = L.trackAt(s, 0, 0)[1],
        yaw = along(s);
      const hAtD = (d) => H(...P(d)) - rail;
      if (!via) {
        const run = vn(s / 7, sd * 3, 5),
          grow = vn(s / 5, sd * 7, 13);
        if (run > -0.1 && R() < 0.5)
          put('gravel', ...P(toe + 0.3 + R() * 0.7), 0.8 + 0.5 * R(), { low: 1, extra: 0.2 });
        if (R() < 0.4) stone(...P(toe + 0.2 + R() * 1.5), 0.05 + 0.1 * R(), { low: 1, extra: 0.2, moss: 0 });
        if (grow > -0.5)
          for (let q = 0; q < 3; q++) {
            const d = toe + 0.4 + 2.2 * R() ** 0.8;
            put(
              pickW([
                ['fescue', 2],
                ['tussock', 0.5 + d - toe],
                ['sward', d > 3 ? 1.5 : 0],
                ['dock', 0.5],
                ['forb', d > 3.2 ? 0.6 : 0],
              ]),
              ...P(d),
              0.7 + 0.5 * R(),
              { low: 1, tint: 0.3 + 0.35 * R(), shrink: 0.3, free2: 1 },
            );
          }
      }
      //
      let e = 3;
      const h3 = hAtD(3.2);
      if (h3 < -3) e = 3;
      else while (e < 16 && Math.abs(hAtD(e + 1) - h3) < 0.7) e += 1;
      const drop = h3 - hAtD(e + 5);
      if (!via && drop < -1.5 && e < 16) {
        //
        for (let q = 0; q < 3; q++) {
          const d = mix(3.3, e, R());
          put(
            pickW([
              ['dHerb', 1],
              ['tussock', 2],
              ['umbel', 1.2],
              ['bramble', d > 4.5 ? 1 : 0],
              ['dock', 1],
              ['fireweed', 0.5],
              ['scrub', d > 5 ? 0.8 : 0],
            ]),
            ...P(d),
            0.8 + 0.4 * R(),
            { low: d < 4.5, tint: 0.3, free2: 1, shrink: 0.4 },
          );
        }
        if (R() < 0.08) stone(...P(e), 0.5 + 0.4 * R(), { bury: 0.4 });
      } else if (drop > 2.5 && e < 16 && (sd > 0 || !via) && !(s > V.s1 - 12 && s < V.s1 + 9)) {
        //
        const zone = vn(s / 9, sd * 2, 17);
        for (let q = 0; q < 3; q++) {
          const d = e + 0.5 + 12 * R() ** 1.3,
            [px, pz] = P(d),
            r = R();
          if (zone < -0.15 || r < 0.2) {
            if (r < 0.3)
              put(d - e < 5 ? 'rubbly' : 'talus', px, pz, d - e < 5 ? 0.8 + 0.4 * R() : 0.6, {
                yaw: yaw + sd * 1.57,
                extra: 0.4,
                tint: 0.15,
              });
            else stone(px, pz, 0.12 + (0.4 * R() * (d - e)) / 12, { bury: 0.35, extra: 0.4, moss: 0.2 });
          } else
            put(
              zone > 0.25
                ? pickW([
                    ['sage', 3],
                    ['fescue', 1],
                  ])
                : pickW([
                    ['scrub', 3],
                    ['alpenrose', 1],
                    ['juniper', 1],
                    ['tussock', 1],
                  ]),
              px,
              pz,
              0.7 + 0.5 * R(),
              { tint: 0.3, free2: 1, maxSl: 1.8, shrink: 0.4 },
            );
        }
        if (R() < 0.03) put('snapped', ...P(e + 6 + 6 * R()), 0.8 + 0.3 * R(), { tint: 0.2, maxSl: 1.8 });
        if (R() < 0.05) deadfall(...P(e + 4 + 5 * R()), 'silverlog', { yaw: yaw + gauss(R) * 0.3, gap: 1.2 });
      } else if (!via && sd < 0 && vn(s / 8, 1, 19) > 0) {
        //
        const d = 3.4 + 3 * R();
        put(
          pickW([
            ['umbel', 1.5],
            ['dHerb', 1],
            ['forb', 1],
            ['dock', 1],
            ['bramble', 0.8],
            ['tussock', 1.5],
          ]),
          ...P(d),
          0.75 + 0.4 * R(),
          { low: d < 4.2, tint: 0.3, free2: 1, shrink: 0.4 },
        );
      }
    }
  }
  //
  for (let s = land.s0 + 6, i = 0; s < land.s1 + 6; s += 0.8, i++)
    for (let l = 2.9, j = 0; l < 15; l += 1.0, j++) {
      seed(204, i, j);
      const [x, z] = TP(s + R() * 0.8, l + R() * 1.0),
        c = S.cell(x, z);
      if (c < 0 || S.sl[c] > 1.0 || S.onrock[c]) continue;
      const f = vn(x / 5, z / 5, 301),
        yaw = along(s) + (R() - 0.5) * 1.4,
        tint = 0.3 + 0.3 * vn(x / 6, z / 6, 302) + 0.35 * (1 - ss(0, 14, -seamDist(x, z))) + 0.15 * ss(14, 24, l),
        g = l < 16 ? 1 : 1.35;
      if (f > -0.35)
        put(f > 0.25 ? 'dMeadow' : 'dGrass', x, z, ((l < 5 ? 0.65 : 0.85) + 0.3 * R()) * g, {
          low: 1,
          yaw,
          tint,
          sy: 0.8 + 0.3 * R() + 0.2 * f,
          shrink: 0.3,
          free2: 1,
          bright: 0.85 + 0.35 * R(),
        });
      else if (l > 4.5)
        put(R() < 0.6 ? 'juniper' : 'alpenrose', x, z, (0.8 + 0.4 * R()) * g, {
          low: 1,
          tint: 0.3,
          free2: 1,
          noblock: 1,
        });
      else put('tussock', x, z, 0.9 + 0.4 * R(), { low: 1, tint, free2: 1, noblock: 1 });
      if (l > 5 && R() < 0.04)
        put(
          pickW([
            ['alpenrose', 2],
            ['reedgrass', 2],
            ['umbel', 0.6],
          ]),
          x,
          z,
          (0.8 + 0.3 * R()) * g,
          { tint: 0.3, free2: 1, noblock: 1 },
        );
    }
  for (let s = land.s0 + 8; s < land.s1; s += 3) for (let l = 4; l < 15; l += 3) take(...TP(s, l), 3, 0.7);
  //
  for (const Y of yards)
    for (let i = 0; i < 260; i++) {
      seed(205, i, Y.s0);
      const l0 = Math.min(Y.lat0, Y.lat1),
        l1 = Math.max(Y.lat0, Y.lat1),
        s = mix(Y.s0 - 3, Y.s1 + 3, R()),
        l = mix(l0 - 3, l1 + 1, R()),
        d = yardD(s, l);
      if (d > 3 || (d <= 0 && R() < 0.7)) continue;
      put(
        pickW([
          ['tussock', 3],
          ['fescue', 2],
          ['forb', 0.5],
          ['dock', 0.7],
          ['umbel', d > 1 ? 0.6 : 0],
          ['dGrass', d > 1 ? 1 : 0],
        ]),
        ...TP(s, l),
        0.7 + 0.5 * R(),
        { low: 1, tint: 0.5, free2: 1, shrink: 0.3 },
      );
    }
  //
  const area = S.C * S.C;
  for (let k = 0; k < S.N; k++) {
    if (S.w[k] <= 0 || S.sl[k] > 1.6 || south(k)) continue;
    const px = S.px[k];
    if (px < 3 && !(S.pri[k] > 0.5)) continue;
    if (S.tdist[k] < 1.5 + 3 * ss(14, 5, px)) continue;
    cellSeed(206, k);
    const cx = S.cx(k),
      cz = S.cz(k),
      md = S.mead[k];
    if (md > 0.5) {
      //
      const big = clamp(13 / Math.max(px, 3), 1, 1.9),
        A = G.axisAt ? G.axisAt(S.vu[k]) : { dx: 1, dz: 0 },
        al = cx * A.dx + cz * A.dz,
        ac = cz * A.dx - cx * A.dz;
      const f = fbm(al / 40, ac / 12, 2, 411),
        yaw = yawTo(A.dx, A.dz) + (R() - 0.5) * 0.6,
        x = cx + (R() - 0.5) * S.C,
        z = cz + (R() - 0.5) * S.C,
        tint = 0.3 + 0.4 * vn(cx / 25, cz / 25, 412);
      if (S.wtop[k] - S.h[k] < 0.8) continue;
      if (f > 0 && R() < (area / (10 * big * big)) * ss(0, 0.3, f) * dens)
        put(f > 0.22 ? 'groveDark' : 'groveRust', x, z, (0.6 + 0.5 * R()) * big, {
          sy: 0.55,
          tint: f > 0.22 ? tint * 0.6 : 0.5 + 0.3 * tint,
          yaw,
          shrink: 0.6,
          loose: 1,
        });
      else if (px > 9 && f > -0.2 && R() < area / 20) put('dMeadow', x, z, 1.4 + 0.5 * R(), { tint, yaw, shrink: 0.3 });
      continue;
    }
    const [P, edge] = patchAt(cx, cz);
    const near = px > 15 || (S.pri[k] > 0.8 && Math.abs(S.lat[k]) < 40 && S.s[k] > land.s0 - 12),
      Cm = P.C;
    //
    const open = field(cx, cz, near ? 7 : 22, 61);
    let cov =
      P.fill *
      (1 - 0.8 * S.taken[k]) *
      (1 - 0.6 * sat(S.can[k] - 0.3)) *
      (near ? mix(0.15, 1, ss(-0.75, -0.3, open)) : ss(-0.6, 0.0, open)) *
      dens;
    if (S.onrock[k]) cov *= (1 - 0.85 * S.rock[k]) * (near && S.s[k] > land.s0 - 15 ? 0.5 : 1);
    else cov *= 1 - 0.4 * S.rock[k];
    if (onFace(k)) cov *= 0.2;
    //
    if (!near && S.vu[k] > 60 && Cm.mid[0] !== 'd') cov *= mix(1.4, 0.7, ss(10, 35, S.edge[k])) * (1 - md);
    if (S.hill[k] > 0.3 && S.see[k] > 0) cov *= 0.45; //
    cov *= 1 - 0.4 * S.dist[k] * (P.kind === 'herb' || P.kind === 'meadow' ? 0.3 : 1);
    if (cov <= 0.02) continue;
    const taper = Cm.sc ? 1 : mix(0.65, 1, ss(0, near ? 3 : 8, edge));
    const yaw = Cm.line ? (S.sl[k] > 0.2 ? down(k) : P.yaw) : P.yaw;
    const spot = () => [cx + (R() - 0.5) * S.C, cz + (R() - 0.5) * S.C];
    const h0 = (kd) => K[kd].v[0].hi[1];
    if (near) {
      const lod = px > 30 ? 1.15 : px > 13 ? 0.8 : 0.4,
        grow = px > 30 ? 1.05 : 1.25;
      for (let i = many((area / (Cm.sp * Cm.sp)) * cov * lod); i > 0; i--) {
        const [x, z] = spot(),
          kd = R() < 0.88 ? pickW(Cm.near) : pickW(COMM[P.alt].near);
        const wide = kd[0] === 'd' && kd[1] < 'a';
        const lump = 1 + 0.35 * vn(x / 4, z / 4, 66);
        put(kd, x, z, P.size * (Cm.sc || 1) * taper * grow * (0.7 + 0.55 * R()) * (wide ? 0.9 : 1), {
          tint: P.tint + (R() - 0.5) * 0.18 + 0.1 * vn(x / 6, z / 6, 67),
          sy: clamp((0.75 + 0.35 * R()) * lump, 0.55, 1.4),
          yaw: yaw + (R() - 0.5) * 1.6 + (R() < 0.5 ? 3.14 : 0),
          free2: 1,
          noblock: 1,
          shrink: 0.4,
          auto: 1,
          alt: h0(kd) > 0.8 ? 'dGrass' : null,
        });
      }
      if (Cm.under)
        for (let i = many((area / 3.5) * cov * lod); i > 0; i--)
          put(Cm.under, ...spot(), 0.8 + 0.4 * R(), { tint: P.tint * 0.8, free2: 1, shrink: 0.4 });
      if (Cm.over)
        for (let i = many(area * Cm.ov * cov); i > 0; i--) {
          const kd = pickW(Cm.over),
            [x, z] = spot(),
            tall = h0(kd) > 2;
          for (let j = 0; j < 3; j++)
            put(kd, ...(j ? around(x, z, 0.8) : [x, z]), P.size * (j ? 0.65 + 0.3 * R() : 1.1), {
              tint: Math.min(P.tint, 0.5),
              free2: 1,
              shrink: tall ? 0.8 : 0.45,
              auto: 1,
            });
        }
      if (Cm.stony)
        for (let i = many((area / 14) * cov); i > 0; i--)
          put(R() < 0.5 ? 'rubbly' : 'talus', ...spot(), 0.8 + 0.4 * R(), { yaw: down(k), extra: 0.7, tint: 0.2 });
      else if (R() < 0.04 * lod) stone(...spot(), 0.1 + 0.2 * R());
    } else {
      const big = clamp(13 / Math.max(px, 3), 1, 1.9),
        sp = Cm.msp * big * (Cm.mid[0] === 'd' ? 1.3 : 1.0);
      if (Cm.mid[0] === 'd') {
        //
        if (px > 9)
          for (let i = many((area / 12) * cov); i > 0; i--)
            put(Cm.mid, ...spot(), 1.3 + 0.5 * R(), { tint: P.tint + (R() - 0.5) * 0.2, shrink: 0.3 });
        if (R() < (area / (40 * big)) * cov * (0.4 + 1.6 * sat(0.5 + 1.5 * vn(cx / 14, cz / 14, 68))))
          put(
            P.kind === 'sedge' ? 'groveWillow' : P.alt === 'juniper' || P.tint < 0.3 ? 'groveDark' : 'grove',
            ...spot(),
            (0.5 + 0.35 * R()) * big,
            { sy: 0.6, tint: 0.3, yaw },
          );
        continue;
      }
      for (let i = many((area / (sp * sp)) * cov); i > 0; i--) {
        const [x, z] = spot();
        if (Cm.stony && R() < 0.6) {
          put('talus', x, z, 1.3 * big, { yaw: down(k), extra: 0.6, tint: 0.15, loose: 1 });
          continue;
        }
        if (px > 10 && !Cm.stony && Cm.mid[0] !== 'd' && R() < 0.5) {
          const kd = pickW(Cm.near);
          if (K[kd].far || K[kd].cast) {
            thicket(x, z, kd, 1.2 * P.size * taper, 4, { tint: P.tint, yaw, sy: 0.9 });
            continue;
          }
        }
        put(Cm.mid, x, z, big * P.size * taper * (0.65 + 0.7 * R()), {
          sy: (Cm.msy || 1) * (0.7 + 0.5 * R()) * mix(1.15, 0.75, ss(8, 30, S.edge[k])),
          tint: P.tint + (R() - 0.5) * 0.15,
          yaw: yaw + (R() - 0.5) * (Cm.line ? 0.5 : 2),
          shrink: 0.4,
          alt: px > 9 ? 'dGrass' : null,
          bright: 0.8 + 0.35 * R(),
        });
      }
    }
  }
  //
  let spills = 0;
  const spillAt = (x, z, dx, dz) => {
    for (let t = 0; t < 8; t += 0.4) {
      const px = x + dx * t,
        pz = z + dz * t,
        y = H(px, pz),
        y2 = H(px + dx * 1.2, pz + dz * 1.2);
      if (y - y2 > 1.3) {
        const fr = frame(px, pz);
        if (seamDist(px, pz) > -2 || (fr.s > -110 && fr.lat > 15)) return;
        if (Math.abs(fr.lat) < clearW + 0.2 && y - fr.rail > -3) return;
        if (fr.s > GAL.s0 - 2 && fr.s < GAL.s1 + 2 && Math.abs(fr.lat) < 8) return;
        if ((W.footprintAt?.(px, pz) || 0) > 0.3) return;
        if (fr.s > land.s0 - 10 && fr.lat < 0 && fr.lat > -40) return;
        if (fr.s > V.s1 - 12 && fr.s < V.s1 + 9 && fr.lat < 17 && T.shelfRock?.topAt?.(px, pz) != null) return;
        const bx = px + dx * 0.3,
          bz = pz + dz * 0.3;
        emit(
          R() < 0.65 ? 'spill' : 'spillgrass',
          bx,
          H(bx, bz) + 0.02,
          bz,
          0.8 + 0.6 * R(),
          yawTo(dx, dz) + (R() - 0.5) * 0.5,
          1,
          0,
          0,
          0,
          R() * 0.6,
          0,
          1,
          0.03,
        );
        spills++;
        put(R() < 0.5 ? 'juniper' : 'tussock', px - dx * 0.6, pz - dz * 0.6, 0.8 + 0.4 * R(), {
          low: 1,
          free2: 1,
          maxSl: 2,
          tint: 0.4,
        });
        return;
      }
    }
  };
  for (let s = PLAN.s0 + 40; s < PLAN.s1; s += 1.2) {
    seed(207, Math.round(s * 10));
    if (vn(s / 6, 1, 21) < -0.1 || (s > V.s0 && s < V.s1)) continue;
    const a = L.trackAt(s, 3, 0),
      b = L.trackAt(s, 4, 0);
    spillAt(a[0], a[2], b[0] - a[0], b[2] - a[2]);
  }
  const nextS = order(208, 1);
  for (let i = 0; i < 5000 && spills < 200; i++) {
    const k = nextS();
    if (S.px[k] < 10 || S.sl[k] > 1.0) continue;
    const [x, z] = jit(k);
    let bx = 0,
      bz = 0,
      bd = 1.5;
    for (let a = 0; a < 8; a++) {
      const dx = Math.cos(a * 0.785),
        dz = Math.sin(a * 0.785),
        d = S.h[k] - H(x + dx * 4, z + dz * 4);
      if (d > bd) {
        bd = d;
        bx = dx;
        bz = dz;
      }
    }
    if (bx || bz) spillAt(x, z, bx, bz);
  }
  //
  const nextL = order(209);
  for (let i = 0, n = 0; i < 8000 && n < 140; i++) {
    const k = nextL();
    if (S.sl[k] > 1.1 || S.sl[k] < 0.05) continue;
    const ux = S.gx[k] / S.sl[k],
      uz = S.gz[k] / S.sl[k],
      a = S.cell(S.cx(k) + ux * 5, S.cz(k) + uz * 5),
      b = S.cell(S.cx(k) - ux * 5, S.cz(k) - uz * 5);
    if (a < 0 || b < 0 || S.sl[a] < 1.2 || S.sl[b] < 1.0) continue;
    n++;
    const [x, z] = jit(k),
      kd = pickW([
        ['mugo', 2],
        ['juniper', 2],
        ['alpenrose', 1.5],
        ['scrub', 1],
      ]);
    for (let q = 0; q < 4; q++)
      put(kd, x - uz * gauss(R) * 1.8, z + ux * gauss(R) * 1.8, (q ? 0.7 : 1.1) * (0.8 + 0.4 * R()), {
        maxSl: 1.8,
        yaw: down(k),
        tint: 0.3,
        free2: 1,
      });
  }
  //
  piers.forEach((p, i) => {
    seed(210, i);
    const [fa, fb] = feet[i],
      kd = ['fern', 'alder', 'willow', 'scrub'][i % 4];
    for (let j = 0; j < 50; j++) {
      const a = R() * 6.283,
        d = (WA ? 1.5 : 0.6) + 6 * R() ** 1.5,
        [x, z] = TP(p + Math.cos(a) * (fa + d), Math.sin(a) * (fb + d)),
        c = S.cell(x, z);
      if (c < 0 || (onFace(c) && S.onrock[c])) continue;
      const r = R();
      if (r < 0.2 && !WA) stone(x, z, 0.2 + 0.5 * R() ** 2, { moss: 0.6 });
      else if (r < 0.3) put('rubbly', x, z, 1, { extra: 0.4 });
      else
        put(
          r < 0.75
            ? kd === 'fern' || d > 2.5
              ? kd
              : 'fern'
            : pickW([
                ['fern', 2],
                ['sedge', 1],
                ['dGrass', 1],
                ['dock', 0.5],
              ]),
          x,
          z,
          0.9 + 0.6 * R(),
          { tint: 0.25, free2: 1 },
        );
    }
  });
  count._spills = spills;
  count._fans = fans;
  //
  {
    const amt = +(ctx.param?.('asc.rich', 1) ?? 1) * dens;
    const Y = PLAN.yard || { s0: land.s0 + 2, s1: land.s0 + 16, lat0: -4, lat1: -11 };
    const site = (k, x, z, s, l, r) =>
      seamDist(x, z) < -1 - r * 0.5 &&
      !S.onrock[k] &&
      !S.bare(x, z, Math.min(3, r)) &&
      S.tdist[k] > 2.5 &&
      (W.footprintAt?.(x, z) || 0) < 0.25 &&
      Math.abs(l) > 3.6 + r * 0.5 &&
      !(s < V.s1 + 1 && Math.abs(l) < 9) &&
      yardD(s, l) > 1;
    const NEAR = [
      [BRAMBLE, RUST],
      [DARK, SCRUB],
      [WILLOW, GOLD],
      [SCRUB, GOLD],
      [ROWAN, RUST],
      [DARK, BRAMBLE],
      [BRAMBLE, GOLD],
      [BIRCH, GOLD],
      [DARK, RUST],
      [GOLD, SCRUB],
      [RUST, BRAMBLE],
    ];
    const nearHue = (q, salt) => NEAR[(ih(q.i, q.j, salt) * NEAR.length) | 0];
    const L1 = { floor: 0.6, cap: 1.7, only: 1, lift: 1.2, px: 30, free2: 1, glade: 1, m: 3 },
      L2 = { floor: 0.9, cap: 1.5, only: 1, lift: 1.0, px: 30, free2: 1, glade: 1 };
    const n0 = tm.length;
    const clumpNear = (q, o, g, salt) => {
      const hc = nearHue(q, salt),
        tint = warm(hc[0]) || hc[0] === SCRUB ? 0.75 + 0.2 * R() : 0.45;
      const ok = island(q.x, q.z, 0.85 * g, 6, 1.2 * g, hc, { ...o, tint });
      if (ok)
        for (let j = 0; j < 3; j++)
          put(j ? 'tussock' : 'dGrass', ...around(q.x, q.z, 2 * g), 1.1 * g, {
            ...o,
            tint: 0.6,
            shrink: 0.3,
            free2: 1,
            noblock: 1,
          });
      return ok > 1;
    };
    if (amt > 0) {
      const keep = (q, p = 1) => ih(q.i, q.j, 301) < amt * p;
      //
      const stretch = (pass, s0, s1, l0, l1, fn) => {
        for (let i = 0; i < 24; i++) {
          seed(pass, i);
          const s = mix(s0, s1, R()),
            l = mix(l0, l1, R()),
            [x, z] = TP(s, l),
            k = S.cell(x, z);
          if (k >= 0 && site(k, x, z, s, l, 1) && fn({ x, z, k, s, l, i: pass, j: 0 })) return;
        }
      };
      [
        [-12, -16],
        [-18, -23],
        [-25, -30],
      ].forEach(([a, b], i) =>
        stretch(270 + i, Y.s1 + 1, land.s1 - 2, b, a, (q) =>
          heap(q.x, q.z, 1.1 + 0.3 * R(), NEAR[[6, 1, 7][i]], { ...L1, cap: 1.8, n: 3, bury: 0.28 }),
        ),
      );
      lane(
        221,
        land.s0 - 2,
        Y.s1,
        -60,
        -14,
        2,
        7,
        (k, x, z, s, l) => (site(k, x, z, s, l, 1.2) ? 1 : 0),
        (q) => keep(q, 0.9) && heap(q.x, q.z, 1.0 + 0.8 * R(), nearHue(q, 303), { ...L1, sh: 0.9 }),
      );
      lane(
        222,
        land.s0 - 4,
        land.s1 - 1,
        -62,
        -13,
        2,
        5.5,
        (k, x, z, s, l) => (site(k, x, z, s, l, 1) ? 1 : 0),
        (q) => keep(q) && clumpNear(q, { ...L1, cap: 2 }, 1.15, 304),
      );
      lane(
        223,
        Y.s1,
        land.s1 - 1.5,
        -12,
        -7,
        1,
        3.5,
        (k, x, z, s, l) => (site(k, x, z, s, l, 0.8) ? 1 : 0),
        (q) => keep(q) && clumpNear(q, { ...L1, cap: 1.0 }, 0.75, 305),
      );
      lane(
        224,
        land.s0 + 4,
        land.s1 - 1,
        5,
        14.5,
        1.5,
        5,
        (k, x, z, s, l) => (site(k, x, z, s, l, 0.8) ? 1 : 0),
        (q) => keep(q) && heap(q.x, q.z, 0.7 + 0.4 * R(), nearHue(q, 306), { ...L2, m: 3, sh: 0.65 }),
      );
      lane(
        225,
        land.s0 + 3,
        land.s1 - 1,
        4.5,
        14.5,
        1.5,
        4,
        (k, x, z, s, l) => (site(k, x, z, s, l, 0.8) ? 1 : 0),
        (q) => keep(q, 0.8) && clumpNear(q, L2, 0.95, 307),
      );
    }
    const n1 = tm.length;
    //
    const floor = (k) =>
      S.vu[k] > 60 &&
      S.vu[k] < 360 &&
      S.see[k] > 0 &&
      S.px[k] >= 3 &&
      S.can[k] < 0.6 &&
      S.sl[k] < 1.2 &&
      !S.onrock[k] &&
      S.tdist[k] > 4 &&
      S.lat[k] < -50 &&
      headroom(k) > 0.4 &&
      !(S.hill[k] > 0.3 && S.taken[k] > 0.9);
    const FAR = [
      [RUST, GOLD],
      [GOLD, RUST],
      [DARK, GOLD],
      [RUST, DARK],
      [WILLOW, GOLD],
      [GOLD, SCRUB],
      [SCRUB, GOLD],
      [RUST, ROWAN],
      [ROWAN, RUST],
    ];
    const farHue = (q, salt) => FAR[(ih(q.i, q.j, salt) * FAR.length) | 0];
    const O = { floor: 0.8, cap: 3.2, only: 1, free2: 1 };
    let nb = 0,
      ng = 0;
    if (amt > 0) {
      nb = sites(
        230,
        5,
        19,
        (k, x, z, r) => (floor(k) && r < amt ? 1 : 0),
        (q) => {
          const px = S.see[q.k],
            b = clamp(12 / px, 1.0, 2.6) * (0.8 + 0.4 * R());
          if (!heap(q.x, q.z, b, farHue(q, 311), { ...O, px, sh: 1.0 })) return false;
          take(q.x, q.z, 4, 0.5);
        },
      );
      ng = sites(
        231,
        4.5,
        12.5,
        (k, x, z, r) => (floor(k) && r < amt && (S.hill[k] <= 0.3 || r < 0.5) ? 1 : 0),
        (q) => {
          const px = S.see[q.k],
            big = clamp(12 / px, 1, 2.4),
            hc = farHue(q, 312),
            ax = R() * 3.14,
            len = 4 * big,
            tint = turnAt(q.k, hc);
          if (px > 15) return island(q.x, q.z, 1.2, 7, 2.6, hc, { ...O, yaw: ax, el: 1.8, tint }) > 1;
          const v = hc[0] === RUST || hc[0] === DARK ? 1 : 0,
            sy = hc[0] === RUST ? 1.5 : hc[0] === DARK ? 1.1 : 1.25;
          let ok = 0;
          for (let j = 0; j < 6; j++) {
            const a = j ? gauss(R) * len : 0,
              c = j ? gauss(R) * len * 0.45 : 0,
              qx = q.x + Math.cos(ax) * a - Math.sin(ax) * c,
              qz = q.z + Math.sin(ax) * a + Math.cos(ax) * c;
            if (px > 8 && j % 2) {
              const h2 = j > 3 ? hc[1] : hc[0],
                kd = h2 === DARK ? 'mugo' : 'bush';
              if (
                put(kd, qx, qz, (kd === 'mugo' ? 0.9 : 1.5) * big * (0.8 + 0.4 * R()), {
                  ...O,
                  ...(kd === 'bush' ? { v: formOf(h2), extra: col(h2) } : {}),
                  tint: warm(h2) ? 0.9 : 0.5,
                  shrink: 0.6,
                  free2: 1,
                  noblock: 1,
                }) >= 0
              ) {
                ok++;
                continue;
              }
            }
            if (
              put('clump', qx, qz, (j ? 0.55 + 0.4 * R() : 1.0) * big, {
                ...O,
                v,
                extra: col(hc[0], hc[1]),
                tint: tint + (R() - 0.5) * 0.15,
                sy: sy * (0.85 + 0.3 * R()),
                yaw: ax + (R() - 0.5),
                bright: (hc[0] === RUST ? 0.85 : 1) + 0.3 * R(),
                free2: 1,
              }) >= 0
            )
              ok++;
          }
          return ok > 1;
        },
      );
    }
    count._rich = `${n1 - n0}/${nb}/${ng}/${tm.length - n0}`;
  }
  //
  if (PLAN.yard) {
    const Y = PLAN.yard;
    let made = 0;
    for (let i = 0; Y.s0 - 6 + i * 1.1 < Y.s1 + 6; i++)
      for (let j = 0; Math.min(Y.lat0, Y.lat1) + 0.6 - j * 1.1 > -34; j++) {
        seed(240, i, j);
        const s = Y.s0 - 6 + i * 1.1,
          l = Math.min(Y.lat0, Y.lat1) + 0.6 - j * 1.1;
        const [x, z] = TP(s + R() * 1.1, l - R() * 1.1),
          c = S.cell(x, z),
          r0 = R(),
          r1 = R(),
          r2 = R();
        if (
          c < 0 ||
          S.sl[c] > 1.0 ||
          S.onrock[c] ||
          S.tdist[c] < 1.5 ||
          seamDist(x, z) > -1.5 ||
          (W.footprintAt?.(x, z) || 0) > 0.3
        )
          continue;
        const f = vn(x / 5, z / 5, 431),
          g = vn(x / 2.2, z / 2.2, 432);
        if (l > -11.5 && g < 0.1) continue;
        const name =
          f > 0.28
            ? r0 < 0.7
              ? 'juniper'
              : 'dBerry'
            : f < -0.25
              ? r0 < 0.6
                ? 'dBerry'
                : 'bilberry'
              : r0 < 0.45
                ? 'dGrass'
                : r0 < 0.7
                  ? 'dMeadow'
                  : r0 < 0.85
                    ? 'tussock'
                    : 'bearberry';
        const k = K[name];
        if (!k) continue;
        const vi = (R() * k.v.length) | 0,
          M = k.v[vi],
          sc = (M.r < 1 ? 1.5 : 0.95) + 0.4 * r1,
          y = H(x, z),
          [gx, gz] = grad(x, z, 1);
        const hmax = clamp(0.28 + 0.5 * Math.max(0, S.wtop[c] - S.h[c]) + 0.12 * g + 0.1 * ss(-18, -28, l), 0.22, 0.7),
          sy = Math.min(1.1, hmax / (M.hi[1] * sc));
        const hab = HAB[name],
          yaw = along(s) + (r2 - 0.5) * 1.6,
          tint = 0.25 + 0.3 * vn(x / 7, z / 7, 433) + 0.1 * r2;
        emit(name, x, y - hab[0] * sc, z, sc, yaw, sy, hab[1], gx, gz, tint, 0, 0.85 + 0.3 * R(), hab[2] * 0.6, vi, 99);
        made++;
      }
    count._mat = made;
  }
  //
  count._wash = sites(
    250,
    6,
    11,
    (k, x, z) =>
      valley(k) &&
      S.see[k] > 0 &&
      S.open[k] > 0.1 &&
      S.sl[k] < 1.2 &&
      S.can[k] < 0.7 &&
      S.tdist[k] > 6 &&
      !S.onrock[k] &&
      S.taken[k] < 0.95
        ? 1
        : 0,
    (q) => {
      const k = q.k,
        px = Math.max(seen(k), 4),
        g = clamp(10 / px, 0.9, 1.8),
        onHill = S.hill[k] > 0.3;
      //
      const ax = onHill && S.sl[k] > 0.2 ? down(k) : axis(k);
      const f = onHill ? fbm(q.x / 22, q.z / 22, 2, 551) : fbm(S.vu[k] / 45, S.vv[k] / 16, 2, 551),
        f2 = fbm(q.x / 26, q.z / 26, 2, 552);
      if (f < -0.2 && !onHill) return false;
      const damp = S.moist[k] + 0.25 * f2,
        up = ss(5, 25, S.rise[k]);
      let c;
      if (damp > 0.65) c = [LUSH, STRAW];
      else if (f2 + 0.5 * up > 0.4) c = f > 0.2 ? [WINE, OCHRE] : [BERRY, WINE];
      else if (f > 0.3) c = [STRAW, OCHRE];
      else if (f > 0.05) c = f2 > 0 ? [OCHRE, STRAW] : [OCHRE, WINE];
      else if (f > -0.2) c = f2 > 0 ? [WINE, OCHRE] : [LUSH, STRAW];
      else c = [LUSH, OCHRE];
      const berry = c[0] === WINE || c[0] === BERRY;
      if (
        spread('wash', q.x, q.z, g * (0.8 + 0.5 * R()), ax + gauss(R) * 0.25, {
          v: berry ? 1 : 0,
          extra: col(c[0], c[1]),
          tint: 0.55 + 0.35 * R() + 0.1 * up,
          tol: 3,
          lie: 0.55,
          f: 0.5,
          only: 1,
          floor: 1,
          maxSl: 1.4,
          sy: berry ? 1.2 : 1.1,
          bright: 0.9 + 0.2 * R(),
        }) < 0
      )
        return false;
    },
  );
  //
  {
    bench = true;
    const B = { cap: 1.4, floor: 0.6, only: 1, px: 30, free2: 1 };
    const flat = (k, x, z) =>
      seamDist(x, z) < -1.5 && S.rockTop(x, z) == null && S.sl[k] < 0.7 && (W.footprintAt?.(x, z) || 0) < 0.25;
    //
    const SPOTS = [
      [-86, -82.5, 17, 21, 1, [RUST, DARK]],
      [-91, -87, 22, 26, 1, [DARK, RUST]],
      [-85, -82.5, 25, 28.5, 1, [DARK, BRAMBLE]],
      [-91, -88, 16, 20, 0, [DARK, GOLD]],
      [-85, -82, 21.5, 24, 0, [RUST, DARK]],
      [-94, -90, 26, 29.5, 0, [DARK, RUST]],
      [-89, -86, 27, 29.5, 0, [SCRUB, RUST]],
    ];
    let nb = 0,
      ns = 0;
    SPOTS.forEach(([s0, s1, l0, l1, hp, hc], id) => {
      for (let i = 0; i < 20; i++) {
        seed(260 + id, i);
        const s = mix(s0, s1, R()),
          l = mix(l0, l1, R()),
          [x, z] = TP(s, l),
          k = S.cell(x, z);
        if (k < 0 || !flat(k, x, z)) continue;
        //
        if (hp) {
          if (
            heap(x, z, 1.1 + 0.3 * R(), hc, {
              ...B,
              sh: 0.9,
              m: 4,
              n: 3,
              back: along(s) - 1.57 + (id % 2 ? 0.8 : -0.8),
              bury: 0.25,
              glade: 1,
            })
          ) {
            nb++;
            return;
          }
        } else if (island(x, z, 1.05, 6, 1.4, hc, { ...B, yaw: along(s) + (R() - 0.5), tint: turnAt(k, hc) }) > 1) {
          ns++;
          return;
        }
      }
    });
    //
    for (let i = 0; -95 + i * 1.3 < land.s1; i++)
      for (let j = 0; 15 + j * 1.5 < 30.5; j++) {
        seed(262, i, j);
        const s = -95 + (i + R()) * 1.3,
          l = 15 + (j + R()) * 1.5;
        const [x, z] = TP(s, l),
          k = S.cell(x, z);
        if (k < 0 || !flat(k, x, z)) continue;
        const f = vn(x / 5, z / 5, 301),
          tint = 0.35 + 0.3 * vn(x / 6, z / 6, 302) + 0.3 * (1 - ss(0, 14, -seamDist(x, z)));
        const o = {
          cap: 0.7,
          yaw: along(s) + (R() - 0.5) * 1.4,
          shrink: 0.3,
          free2: 1,
          noblock: 1,
          bright: 0.85 + 0.35 * R(),
          tint,
        };
        if (f > -0.35) put(f > 0.25 ? 'dMeadow' : 'dGrass', x, z, 1.0 + 0.35 * R(), { ...o, sy: 0.8 + 0.3 * R() });
        else put('juniper', x, z, 1.0 + 0.4 * R(), o);
      }
    bench = false;
    count._bench = `${nb}/${ns}`;
  }
  //
  const TV = [];
  for (const k of D.kinds) for (const v of k.v) TV.push([k, v]);
  const I0 = [],
    kept = [],
    face = new Set();
  let n = 0;
  for (let i = 0; i < tm.length; i++) {
    const o = i * 16,
      [k, v] = TV[tm[i]],
      x = out[o],
      z = out[o + 2],
      sc = out[o + 3],
      r = wide(v) * sc,
      c = S.cell(x, z);
    if (S.bare(x, z)) continue;
    if (c >= 0 && S.tdist[c] < 20 && S.chan(x, z) < (k.solid ? BACK * 0.8 : 0)) continue;
    if (c >= 0 && (i < face0 || i >= face1) && fl[i] < 50) {
      const lying = k.solid && /log|snag|rootplate|limb/.test(k.name),
        h =
          (tall(v) * sc * out[o + 6] + (k.solid && !lying ? out[o + 1] - H(x, z) : 0)) * (k.solid || v.body ? 1 : 0.85);
      if (h > 0.15) {
        let m = 99;
        const only = fl[i] > 0;
        if (lying)
          for (let j = 0; j <= 4; j++) {
            const a = mix(v.lo[0], v.hi[0], j / 4) * sc * 0.85;
            m = Math.min(
              m,
              wroom(
                x + out[o + 4] * a,
                z + out[o + 5] * a,
                1,
                out[o + 1] + (out[o + 8] * out[o + 4] + out[o + 9] * out[o + 5]) * a,
              ) + 0.5,
            );
          }
        else if (only)
          m =
            Math.max(fl[i], water(x, z, k.solid && !k.drape ? 0.6 * sc : r * (k.drape && r > 4 ? 0.45 : 0.6))) +
            (k.solid ? 0.6 : 0.15);
        else m = wroom(x, z, r * 0.7, k.solid ? H(x, z) : out[o + 1], out[o + 7] < 0) + (k.solid ? 0.35 : 0.1);
        if (!k.solid && h > 0.6 && glades.length && glade(x, z)) m = Math.min(m, 0.5);
        if (h > m) {
          const g = m / h;
          if (k.solid || g < 0.5) continue;
          out[o + 6] *= Math.max(0.75, g);
          if (g < 0.75) out[o + 3] *= g / 0.75;
        }
      }
    }
    for (let j = 0; j < 16; j++) I0.push(out[o + j]);
    if (i >= face0 && i < face1) face.add(n);
    kept.push(tm[i]);
    n++;
  }
  count._cut = tm.length - n;
  //
  //
  let crisp = [];
  if (K.shrub && K.crag) {
    const s0 = land.s0 - 8,
      l0 = -52;
    const inFore = (c, x, z) =>
      c >= 0 &&
      S.s[c] > s0 + 3 * vn(x / 6, z / 6, 601) &&
      S.lat[c] < -2.5 &&
      S.lat[c] > l0 + 5 * vn(x / 8, z / 8, 602) &&
      S.h[c] > S.rail[c] - 7;
    const SECOND = {
      [RUST]: BRAMBLE,
      [GOLD]: SCRUB,
      [ROWAN]: RUST,
      [BIRCH]: GOLD,
      [SCRUB]: GOLD,
      [BRAMBLE]: RUST,
      [WILLOW]: GOLD,
      [BERRY]: WINE,
      [DARK]: SCRUB,
    };
    //
    const SWAP = {
      boulder: ['crag', -1],
      stone: ['shard', -1],
      bush: ['shrub', -1],
      scrub: ['shrub', 0, SCRUB],
      bramble: ['shrub', 1, BRAMBLE],
      alpenrose: ['shrub', 4],
      tussock: ['hassock', 0],
      fescue: ['hassock', 0],
      dBerry: ['verge', -1, BERRY],
      bilberry: ['cushion', 0, BERRY],
      bearberry: ['cushion', 0, BERRY],
    };
    const clear = (A, x, z, r) => {
      for (let i = 0; i < A.length; i += 3)
        if ((A[i] - x) ** 2 + (A[i + 1] - z) ** 2 < (A[i + 2] + r) ** 2) return false;
      return true;
    };
    const solidAt = [],
      tallAt = [],
      near = [],
      shrubs = [];
    let swapped = 0;
    for (let i = 0; i < kept.length; i++) {
      const o = i * 16,
        x = I0[o],
        z = I0[o + 2],
        c = S.cell(x, z);
      if (!inFore(c, x, z) || face.has(i)) continue;
      near.push(i);
      const [k, v] = TV[kept[i]],
        vi = kept[i] - K[k.name].t0,
        sw = SWAP[k.name];
      if (k.name === 'boulder' || (k.name === 'stone' && I0[o + 3] > 0.8)) solidAt.push(x, z, I0[o + 3] * 0.6);
      else if (!k.solid && !k.drape && v.fit && v.fit[0] * I0[o + 3] * I0[o + 6] > 0.55) tallAt.push(x, z, 0.6);
      if (!sw || !K[sw[0]]) continue;
      const [to, tv, hc] = sw,
        N = K[to];
      seed(280, Math.round(x * 10), Math.round(z * 10));
      const w = tv < 0 ? vi % N.v.length : tv,
        M = N.v[w];
      if (!k.solid && v.fit && M.fit) {
        const sc = I0[o + 3],
          h = v.fit[0] * sc * I0[o + 6],
          r = v.fit[1] * sc;
        //
        const up = to === 'hassock' ? 1.5 : 1,
          s2 = clamp(Math.sqrt(((r / M.fit[1]) * h * up) / M.fit[0]), sc * 0.6, sc * 1.6);
        I0[o + 3] = s2;
        I0[o + 6] = clamp((h * up) / (M.fit[0] * s2), 0.7, 1.35);
      }
      if (to === 'crag') {
        I0[o + 1] += 0.04 * I0[o + 3];
        I0[o + 14] *= 0.92;
      }
      if (to === 'shrub') shrubs.push(i);
      if (to === 'shrub' || hc !== undefined) {
        const a = hc ?? I0[o + 13] & 15;
        I0[o + 13] = col(a, R() < 0.4 ? (SECOND[a] ?? a) : a);
      }
      kept[i] = N.t0 + w;
      swapped++;
    }
    //
    {
      const n_ = shrubs.length,
        X = new Float32Array(n_),
        Z = new Float32Array(n_),
        W_ = new Float32Array(n_),
        grid = new Map();
      shrubs.forEach((i, a) => {
        X[a] = I0[i * 16];
        Z[a] = I0[i * 16 + 2];
        W_[a] = TV[kept[i]][1].fit[1] * I0[i * 16 + 3];
        const g = Math.floor(X[a] / 3) * 65536 + Math.floor(Z[a] / 3);
        (grid.get(g) || grid.set(g, []).get(g)).push(a);
      });
      const X0 = X.slice(),
        Z0 = Z.slice();
      for (let it = 0; it < 3; it++)
        for (let a = 0; a < n_; a++) {
          const gi = Math.floor(X0[a] / 3),
            gj = Math.floor(Z0[a] / 3);
          for (let u = -1; u <= 1; u++)
            for (let w = -1; w <= 1; w++)
              for (const b of grid.get((gi + u) * 65536 + gj + w) || []) {
                if (b <= a) continue;
                const dx = X[b] - X[a],
                  dz = Z[b] - Z[a],
                  want = 0.75 * (W_[a] + W_[b]),
                  d = Math.hypot(dx, dz);
                if (d >= want || d < 1e-3) continue;
                const m = Math.min(0.35, (want - d) * 0.5) / d;
                X[a] -= dx * m;
                Z[a] -= dz * m;
                X[b] += dx * m;
                Z[b] += dz * m;
              }
        }
      for (let a = 0; a < n_; a++) {
        const o = shrubs[a] * 16,
          x = X[a],
          z = Z[a];
        if (Math.abs(x - X0[a]) + Math.abs(z - Z0[a]) < 0.05) continue;
        const y0 = H(X0[a], Z0[a]),
          y1 = H(x, z);
        if (
          Math.abs(y1 - y0) > 0.5 ||
          room(x, y1, z, 0.4, 0.5) < 0.5 ||
          S.bare(x, z, 0.5) ||
          glade(x, z) ||
          !clear(solidAt, x, z, 0.3)
        )
          continue;
        I0[o] = x;
        I0[o + 2] = z;
        I0[o + 1] += y1 - y0;
      }
    }
    //
    const n0 = tm.length;
    const ok = (k, x, z, s, l) =>
      inFore(k, x, z) &&
      seamDist(x, z) < -1.5 &&
      !S.onrock[k] &&
      S.sl[k] < 0.8 &&
      S.tdist[k] > 3 &&
      yardD(s, l) > 1.5 &&
      (W.footprintAt?.(x, z) || 0) < 0.2;
    const F = { floor: 0.7, only: 1, free2: 1, noblock: 1, lift: 0.5 };
    //
    const tuft = (x, z, sc) => {
      const c = S.cell(x, z),
        y = H(x, z);
      if (c < 0 || S.bare(x, z) || (W.footprintAt?.(x, z) || 0) > 0.3 || seamDist(x, z) > -1) return false;
      const [gx, gz] = grad(x, z, 0.5),
        M = K.hassock.v[0],
        hmax = clamp(0.45 + 0.5 * Math.max(0, S.wtop[c] - S.h[c]), 0.45, 0.85);
      emit(
        'hassock',
        x,
        y - 0.05,
        z,
        sc,
        R() * 6.283,
        Math.min(1.1, hmax / (M.fit[0] * sc)),
        0.4,
        gx,
        gz,
        0.35 + 0.4 * R(),
        0,
        0.9 + 0.3 * R(),
        0.03,
        0,
        99,
      );
      return true;
    };
    //
    let nw = 0;
    [
      [-101, -95, -20, -13],
      [-94, -88, -19, -13],
      [-87, -82, -16, -8],
      [-102, -96, -30, -22],
      [-95, -89, -28, -21],
      [-88, -82.5, -26, -18],
      [-92, -84, -36, -28],
    ].forEach(([a0, a1, b0, b1], id) => {
      for (let i = 0; i < 40; i++) {
        seed(290 + id, i);
        const s = mix(a0, a1, R()),
          l = mix(b0, b1, R()),
          [x, z] = TP(s, l),
          k = S.cell(x, z);
        if (k < 0 || !ok(k, x, z, s, l) || !clear(solidAt, x, z, 0.8) || (i < 20 && !clear(tallAt, x, z, 0.4)))
          continue;
        const yaw = along(s) + [0.3, -0.5, 0.9, -0.2, 1.3, 0.1, -0.8][id] + (R() - 0.5) * 0.6 + (R() < 0.5 ? 3.14 : 0),
          ux = Math.cos(yaw),
          uz = Math.sin(yaw),
          sc = 0.85 + 0.4 * R();
        if (
          !clear(solidAt, x + ux * 1.3 * sc, z + uz * 1.3 * sc, 0) ||
          !clear(solidAt, x - ux * 1.3 * sc, z - uz * 1.3 * sc, 0)
        )
          continue;
        const v = id === 1 || id === 4 || id === 6 ? 1 : 0,
          y = H(x, z),
          a = 1.5 * sc,
          h0 = H(x - ux * a, z - uz * a),
          h1 = H(x + ux * a, z + uz * a),
          g = (h1 - h0) / (2 * a);
        if (Math.abs(g) > 0.7 || Math.abs((h0 + h1) / 2 - y) > 0.4 || room(x, y, z, 1, 0.4) < 0) continue;
        emit(
          'windfall',
          x,
          Math.max(y, (h0 + h1) / 2) + 0.12,
          z,
          sc,
          yaw,
          1,
          1,
          ux * g,
          uz * g,
          0.5 + 0.5 * R(),
          v ? 0.5 : 0,
          v ? 1.3 + 0.2 * R() : 0.85 + 0.15 * R(),
          0,
          v,
          99,
        );
        solidAt.push(x, z, 1.0);
        nw++;
        for (let j = 0; j < 3; j++) {
          const t = (R() - 0.5) * 3 * sc,
            d = j % 2 ? 0.55 : -0.55;
          tuft(x + ux * t - uz * d, z + uz * t + ux * d, 1 + 0.4 * R());
        }
        return;
      }
    });
    //
    let ns = 0;
    for (let i = 0; i < solidAt.length; i += 3) {
      const x = solidAt[i],
        z = solidAt[i + 1],
        b = solidAt[i + 2];
      seed(282, Math.round(x * 10), Math.round(z * 10));
      if (b < 0.6 || R() < 0.6) continue;
      const a = away(x, z) + 3.14 + (R() < 0.5 ? 1 : -1) * (0.6 + R()),
        d = b + 0.8;
      if (
        put('scree', x + Math.cos(a) * d, z + Math.sin(a) * d, 0.8 + 0.4 * R(), {
          ...F,
          v: 0,
          tint: 0.3,
          extra: 0.6,
          bright: 1.1 + 0.3 * R(),
          loose: 1,
        }) >= 0
      )
        ns++;
    }
    ns += lane(
      283,
      land.s0 - 3,
      land.s1 - 1,
      -34,
      -6,
      2,
      8,
      (k, x, z, s, l) => (ok(k, x, z, s, l) && clear(tallAt, x, z, 0.5) ? 1 : 0),
      (q) => {
        if (
          put('scree', q.x, q.z, 1 + 0.4 * R(), {
            ...F,
            v: 0,
            tint: 0.3,
            extra: 0.6,
            bright: 1.1 + 0.3 * R(),
            loose: 1,
          }) < 0
        )
          return false;
        stone(q.x, q.z, 0.35 + 0.25 * R(), { ...F, kind: 'shard', bury: 0.3, bright: 1.2, extra: 0.7 });
      },
    );
    //
    const nt = lane(
      284,
      land.s0 - 4,
      land.s1 - 0.5,
      -36,
      -5,
      1,
      1.9,
      (k, x, z, s, l) => (ok(k, x, z, s, l) && clear(solidAt, x, z, 0.2) && clear(tallAt, x, z, 0.2) ? 1 : 0),
      (q) => tuft(q.x, q.z, 1.1 + 0.5 * R()),
    );
    for (let i = n0; i < tm.length; i++) {
      for (let j = 0; j < 16; j++) I0.push(out[i * 16 + j]);
      near.push(kept.length);
      kept.push(tm[i]);
    }
    for (const i of near) if (!TV[kept[i]][0].solid) I0[i * 16 + 14] *= 0.9;
    crisp = near;
    count._near = `${swapped}/${nw}/${ns}/${nt}`;
  }
  const inst = Float32Array.from(I0),
    tmpl = Uint16Array.from(kept);
  n = kept.length;
  //
  const sun = L.SUN_DIR,
    hl = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / hl,
    sz = sun[2] / hl,
    rise = sun[1] / hl,
    top = new Map();
  const key = (x, z) => [Math.floor(x * sx + z * sz), Math.floor(z * sx - x * sz)];
  const kk = (u, v) => (u + 4096) * 8192 + v + 4096;
  for (let i = 0; i < n; i++) {
    const o = i * 16,
      [k, v] = TV[tmpl[i]];
    if (k.drape) continue;
    const h = v.hi[1] * inst[o + 3] * inst[o + 6] * (k.solid ? 1 : 0.75);
    if (h < 0.35) continue;
    const [u, w] = key(inst[o], inst[o + 2]),
      r = Math.min(2, Math.floor(v.r * inst[o + 3] * 0.5));
    for (let b = -r; b <= r; b++) {
      const q = kk(u, w + b),
        y = inst[o + 1] + h;
      if (!(top.get(q) > y)) top.set(q, y);
    }
  }
  for (let i = 0; i < n; i++) {
    const o = i * 16,
      [k, v] = TV[tmpl[i]],
      h = Math.max(0.3, v.hi[1] * inst[o + 3] * inst[o + 6]),
      [u, w] = key(inst[o], inst[o + 2]);
    let sh = 0;
    for (let j = 2; j < 10; j++) {
      const y = top.get(kk(u + j, w));
      if (y !== undefined) sh = Math.max(sh, (y - j * rise - inst[o + 1]) / h);
    }
    inst[o + 12] = sat(sh) * (k.solid ? 0.5 : 0.75);
  }
  //
  for (const i of crisp) inst[i * 16 + 12] += 2;
  return { inst, tmpl, count };
}
