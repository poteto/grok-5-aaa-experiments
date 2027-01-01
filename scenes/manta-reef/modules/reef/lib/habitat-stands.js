import { Rng, hash, noise, mix, sstep, clamp, sat } from '../corals/util.js';
import { SPECIES, SP } from '../corals/species.js';
import { STAND_MAP } from './habitat-map.js';

const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
class Bins {
  constructor(s) {
    this.s = s;
    this.m = new Map();
  }
  add(o) {
    const s = this.s,
      r = o.r * 1.75;
    for (let i = Math.floor((o.x - r) / s); i <= Math.floor((o.x + r) / s); i++)
      for (let j = Math.floor((o.y - r) / s); j <= Math.floor((o.y + r) / s); j++)
        for (let k = Math.floor((o.z - r) / s); k <= Math.floor((o.z + r) / s); k++) {
          const q = key(i, j, k);
          let a = this.m.get(q);
          if (!a) this.m.set(q, (a = []));
          a.push(o);
        }
  }
  at(x, y, z) {
    const s = this.s;
    return this.m.get(key(Math.floor(x / s), Math.floor(y / s), Math.floor(z / s))) || NONE;
  }
}
const NONE = [];

const HOLDS = {
  branch: 0.4,
  hispid: 0.15,
  corymb: 0.0,
  bush: 0.0,
  column: 0.45,
  whorl: 0.2,
  massive: 0.4,
  crust: -0.3,
  shelf: -0.3,
};

const ROLE = {
  corymbose: [4.5, 1.25],
  staghorn: [0.7, 1.1],
  hispid: [0.6, 1.05],
  columnar: [0.3, 1.0],
  pocillopora: [1.3, 0.9],
  porites: [0.55, 0.75],
  favites: [0.12, 0.5],
  dipsastraea: [0.1, 0.5],
  platygyra: [0.2, 0.45],
  lobophyllia: [0.5, 0.7],
  crust: [0.0, 1],
  turbinaria: [0.5, 0.7],
  shelf: [0.7, 0.7],
  table: [0, 1],
};
const THICKET = new Set(['branch', 'hispid', 'corymb', 'bush', 'column']);

const GUESTS = [
  'turbinaria',
  'lobophyllia',
  'platygyra',
  'pocillopora',
  'pocillopora',
  'corymbose',
  'hispid',
  'turbinaria',
].map((k) => SP[k]);
export const isThicket = (f) => THICKET.has(f);

const habitOf = (sp) => {
  const f = SPECIES[sp].form;
  return THICKET.has(f) ? 0 : f === 'massive' ? 1 : 2;
};
export const SHARE = [0.68, 0.22, 0.1];
function rebalance(list, B, S, dist, HB, seed, sandH) {
  const live = list.filter((s) => !s.open),
    done = [];
  let n = 0;
  for (const st of live) {
    n++;
    const o = st.i * 12,
      { x, y, z } = st,
      ny = S[o + 4],
      r = new Rng(hash(seed, st.i, 3131));
    const steep = Math.max(sstep(0.7, 1.8, HB.slope(x, z)), 0.7 * (1 - sstep(0.45, 0.8, ny)));
    const rise = sandH ? y - sandH(x, z) : 3,
      foot = 1 - sstep(0.6, 2.0, rise),
      crest = sstep(0.0, 0.5, HB.prom(x, z));
    const want = [
      SHARE[0] * (1 - 0.3 * steep) * (1 - 0.3 * foot) * (1 + 0.35 * crest),
      SHARE[1] * (1 + 0.4 * steep + 0.6 * foot) * (ny < 0.5 ? 0.3 : 1),
      SHARE[2] * (1 + 0.8 * steep) * (1 - 0.3 * foot),
    ];
    const ws = want[0] + want[1] + want[2];
    const have = [0, 0, 0];
    let tot = 0,
      nbS = null,
      nbD = 1e9;
    for (const q of done) {
      const d = Math.hypot(q.x - x, (q.y - y) * 0.8, q.z - z);
      if (d > 9 + st.r) continue;
      const w = (q.r * q.r) / (1 + (d / 4) ** 2);
      have[q.hab] += w;
      tot += w;
      const gap = d - q.r - st.r;
      if (gap < nbD) {
        nbD = gap;
        nbS = q;
      }
    }
    let best = -1e9,
      g = 0;
    for (let k = 0; k < 3; k++) {
      const p = want[k] / ws;
      const sc =
        (tot > 1.5 ? (p - have[k] / tot) * 3 : 0) +
        Math.log(p) * 0.6 +
        0.5 * r.gauss() +
        (k === habitOf(st.sp) ? 0.15 : 0) +
        0.5 * noise(x * 0.13 + k * 9, y * 0.1, z * 0.13) -
        (nbS && nbD < 0 && nbS.hab === k && k > 0 ? 0.8 : 0);
      if (sc > best) {
        best = sc;
        g = k;
      }
    }
    st.hab = g;
    st.steep = steep;
    const heads = [
      SP.porites,
      SP.porites,
      SP.porites,
      SP.lobophyllia,
      SP.lobophyllia,
      SP.platygyra,
      SP.platygyra,
      SP.favites,
      SP.dipsastraea,
    ];
    const up =
      ny > 0.6 && steep < 0.5
        ? [
            SP.corymbose,
            SP.corymbose,
            SP.corymbose,
            SP.corymbose,
            SP.staghorn,
            SP.staghorn,
            SP.hispid,
            SP.pocillopora,
            SP.pocillopora,
          ]
        : [SP.corymbose, SP.corymbose, SP.corymbose, SP.pocillopora, SP.pocillopora];
    st.wall = r.pick(heads);
    st.wallId = 80000 + n;
    st.guestId = 50000 + n;
    st.plate = r.chance(0.3);
    st.id = 20000 + n;
    st.giant = false;
    st.fill = 1.3;
    if (g === 0) {
      let sp = habitOf(st.sp) === 0 && up.includes(st.sp) ? st.sp : r.pick(up);
      if (nbS && nbD < 0 && nbS.hab === 0 && nbS.sp === sp) {
        if (r.chance(0.45)) st.id = nbS.id;
        else sp = r.pick(up);
      }
      st.sp = sp;
      st.sp2 = SP.corymbose;
      st.guest = r.chance(0.7) ? r.pick(heads) : SP.turbinaria;
      st.guestP = 0.2;
    } else if (g === 1) {
      st.sp = r.pick(heads);
      st.giant = true;
      st.size = 1;
      st.sp2 = SP.crust;
      st.fill = 1.1;
      st.guest = r.pick([
        SP.corymbose,
        SP.corymbose,
        SP.pocillopora,
        SP.turbinaria,
        SP.porites === st.sp ? SP.lobophyllia : SP.porites,
      ]);
      st.guestP = 0.05;
    } else {
      st.sp = steep > 0.5 || ny < 0.5 ? SP.shelf : SP.turbinaria;
      st.sp2 = st.sp === SP.shelf ? SP.turbinaria : SP.shelf;
      st.size = 1;
      st.fill = 1.0;
      st.plate = true;
      st.guest = r.chance(0.6) ? r.pick(heads) : SP.corymbose;
      st.guestP = 0.1;
    }
    done.push(st);
  }
}

const GP = [
  [0.2, 1.3],
  [0.05, 1.1],
  [0.1, 1.0],
];

function replay(list, B, S, order) {
  const grid = new Map();
  for (const i of order) {
    const o = i * 12;
    if (S[o + 4] < 0.1 || S[o + 9] > 0.25) continue;
    const k = key(Math.floor(S[o]), Math.floor(S[o + 1]), Math.floor(S[o + 2]));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  }
  const kept = [];
  for (const [x, y, z, r, a, e, hab, sp, sp2, size, id, guest, n, steep, wall, plate] of STAND_MAP) {
    let bi = -1,
      bd = 0.7;
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++)
        for (let w = -1; w <= 1; w++)
          for (const i of grid.get(key(Math.floor(x) + u, Math.floor(y) + v, Math.floor(z) + w)) || []) {
            const d = Math.hypot(S[i * 12] - x, S[i * 12 + 1] - y, S[i * 12 + 2] - z);
            if (d < bd) {
              bd = d;
              bi = i;
            }
          }
    if (bi < 0) continue;
    const st = {
      i: bi,
      x,
      y,
      z,
      r,
      sp,
      sp2,
      id: id ?? 0,
      open: hab < 0,
      hold: 1,
      fill: hab < 0 ? 0.15 : GP[hab][1],
      size: size ?? 1,
      a,
      e,
      giant: hab === 1,
      ca: Math.cos(a),
      sa: Math.sin(a),
    };
    if (hab >= 0)
      Object.assign(st, {
        guest,
        guestId: 50000 + n,
        hab,
        steep,
        wall,
        wallId: 80000 + n,
        plate: !!plate,
        guestP: GP[hab][0],
      });
    kept.push(st);
  }
  const fresh = [];
  for (const st of list)
    if (!kept.some((q) => Math.hypot(q.x - st.x, (q.y - st.y) * 1.2, q.z - st.z) < (q.r + st.r) * 0.6)) {
      if (!st.open) {
        st.id += 100000;
        st.wallId += 100000;
        st.guestId += 100000;
      }
      fresh.push(st);
    }
  list.length = 0;
  B.m.clear();
  for (const st of [...kept, ...fresh]) {
    list.push(st);
    B.add(st);
  }
}

export function buildStands({ sandH, S, order, dist, HB, pickWeights, seed, maxDist = 32, scale = 2.6, bare = 0.24 }) {
  const rng = new Rng(hash(seed, 4242)),
    B = new Bins(5),
    list = [],
    W = new Float64Array(SPECIES.length),
    so = (seed % 89) * 2.3;
  const region = (k, x, y, z) => Math.exp(6 * noise(x * 0.11 + k * 13.1 + so, y * 0.08 + k * 5.7, z * 0.11 - k * 7.9));
  const cands = [];
  for (let q = 0; q < order.length; q++) {
    const i = order[q],
      o = i * 12,
      d = dist[i];
    if (d > maxDist || S[o + 4] < 0.1 || S[o + 9] > 0.25 || rng.next() > 0.3) continue;
    const r =
      scale * (0.35 + 1.6 * rng.next() ** 2.0) * (1 + 0.5 * sstep(8, 30, d)) * (0.85 + 0.3 * HB.vig(S[o], S[o + 2]));
    cands.push({ i, r });
    if (cands.length > 9000) break;
  }
  cands.sort((a, b) => b.r - a.r);
  for (const { i, r } of cands) {
    const o = i * 12,
      x = S[o],
      y = S[o + 1],
      z = S[o + 2],
      ny = S[o + 4];
    const near = B.at(x, y, z);
    if (near.some((s) => Math.hypot(s.x - x, (s.y - y) * 1.2, s.z - z) < (s.r + r) * 0.48)) continue;
    const lit = sstep(0.6, 1.0, S[o + 10]) * sstep(0.7, 0.95, S[o + 6]);
    const st = {
      i,
      x,
      y,
      z,
      r,
      sp: SP.crust,
      sp2: SP.crust,
      id: list.length + 1,
      open: false,
      hold: 1,
      fill: 1.3,
      size: 0.7 + 0.7 * rng.next() ** 1.3,
      a: rng.range(0, 6.28),
      e: rng.range(0.72, 1.38),
      giant: false,
    };
    st.ca = Math.cos(st.a);
    st.sa = Math.sin(st.a);
    const pOpen = bare * mix(1.3, 0.75, lit) * (1 + 1.0 * HB.dep(x, z)) * mix(1.1, 0.9, sstep(0.3, 0.8, ny));
    if (r < scale * 1.7 && rng.next() < pOpen) {
      st.open = true;
      st.r = clamp(r * 1.1, 1.3, 3.2);
      st.fill = 0.15;
      list.push(st);
      B.add(st);
      continue;
    }
    const w0 = pickWeights(i);
    let wmax = 1e-6;
    for (let k = 0; k < W.length; k++) wmax = Math.max(wmax, w0[k]);
    let big = null,
      bd = 1e9;
    for (const s of near)
      if (!s.open) {
        const dd = Math.hypot(s.x - x, s.y - y, s.z - z) - s.r;
        if (dd < bd) {
          bd = dd;
          big = s;
        }
      }
    let sum = 0;
    for (let k = 0; k < W.length; k++) {
      const F = SPECIES[k],
        R = ROLE[F.id] || [0.5, 1];
      let w =
        R[0] * Math.pow(sat(w0[k] / wmax + (THICKET.has(F.form) && ny > 0.2 && F.form !== 'branch' ? 0.3 : 0)), 0.6);
      if (ny <= Math.max(HOLDS[F.form] ?? 0, 0.2) + 0.1 && F.form !== 'shelf') w = 0;
      if (F.form === 'shelf' && ny > 0.4) w = 0;
      w *= region(k, x, y, z);
      if (r < scale * 0.7 && !THICKET.has(F.form)) w *= 2.5;
      if (F.form === 'massive' && dist[i] < 7) w *= 0.35;
      if (big && bd < r && k === big.sp) w = THICKET.has(F.form) ? w * 1.6 : 0;
      W[k] = w;
      sum += w;
    }
    if (sum <= 0) continue;
    let pick = rng.next() * sum,
      sp = SP.corymbose;
    for (let k = 0; k < W.length; k++) {
      pick -= W[k];
      if (pick <= 0 && W[k] > 0) {
        sp = k;
        break;
      }
    }
    const F = SPECIES[sp],
      R = ROLE[F.id] || [0.5, 1];
    st.sp = sp;
    st.r = r * R[1] + (THICKET.has(F.form) ? 0 : 0.5);
    st.sp2 =
      F.form === 'branch' || F.form === 'column'
        ? SP.corymbose
        : F.form === 'massive'
          ? SP.crust
          : F.form === 'shelf' || F.form === 'whorl'
            ? SP.corymbose
            : sp;
    let joined = false;
    if (F.form === 'massive') {
      st.fill = 0.2;
      st.giant = true;
    } else if (big && bd < r && big.sp === sp && THICKET.has(F.form) && rng.chance(0.7)) {
      st.id = big.id;
      st.size = big.size;
      joined = true;
    }
    const aux = new Rng(hash(seed, i, 7171)),
      d0 = -9,
      u2 = 1;
    st.guest = GUESTS[(aux.next() * GUESTS.length) | 0];
    st.guestId = 50000 + list.length;
    if (THICKET.has(F.form)) {
      if (u2 < 0.3) st.sp2 = SP.shelf;
      const u3 = aux.next();
      if (d0 > 7.5 && r < scale * 1.3 && u3 < 0.22) {
        const alt = [SP.corymbose, SP.turbinaria, SP.lobophyllia, SP.platygyra, SP.staghorn, SP.pocillopora][
            (aux.next() * 6) | 0
          ],
          G = SPECIES[alt];
        if (alt !== sp && (G.form !== 'branch' || ny > 0.6)) {
          st.sp = alt;
          st.id = list.length + 1;
          st.r = r * 0.8 + 0.3;
          if (G.form === 'massive') {
            st.fill = 0.45;
            st.giant = true;
            st.sp2 = SP.crust;
            st.size = 1;
          } else {
            st.size = 1;
            st.sp2 = SP.crust;
            if (G.form === 'whorl') {
              st.fill = 0.8;
              st.sp2 = SP.corymbose;
            }
          }
        }
      } else if (joined && u3 < 0.55) st.id = list.length + 1;
    }
    list.push(st);
    B.add(st);
  }
  rebalance(list, B, S, dist, HB, seed, sandH);
  if (seed === 1) replay(list, B, S, order);
  const measure = (s, x, y, z, w) => {
    const dx = x - s.x,
      dy = y - s.y,
      dz = z - s.z;
    const u = (dx * s.ca + dz * s.sa) / s.e,
      v = (-dx * s.sa + dz * s.ca) * s.e;
    return Math.sqrt(u * u + v * v + dy * dy * 1.1) / s.r + w;
  };
  return {
    list,
    edge: 1,
    at(x, y, z, slack = 1.2) {
      const L = B.at(x, y, z);
      if (!L.length) return null;
      const w = 0.25 * noise(x * 0.9, y * 0.9, z * 0.9) + 0.1 * noise(x * 2.7, y * 2.7, z * 2.7);
      let best = null,
        bd = slack;
      for (const s of L) {
        const d = measure(s, x, y, z, w);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      this.edge = bd;
      return best;
    },
    species(s, ny, low) {
      this.sub = 0;
      if (s.open) return -1;
      if (ny <= -0.2) return -1;
      const f = SPECIES[s.sp].form,
        u = 0.3676;
      if (low) return this.fits(s.sp, ny, low) && ny > HOLDS.massive ? s.sp : SP.crust;
      if (s.hab === 0) {
        if (s.plate ? ny + 0.25 * u < 0.4 : ny > 0.45 && u * 0.8 + (s.steep - 0.5) * 0.5 + (0.8 - ny) * 0.5 > 0.38) {
          this.sub = s.wallId;
          return s.plate ? SP.shelf : s.wall;
        }
        return this.fits(s.sp, ny, low) ? s.sp : SP.corymbose;
      }
      if (s.hab === 1) return ny > HOLDS.massive ? s.sp : ((this.sub = s.wallId), ny > 0.05 ? SP.corymbose : SP.shelf);
      if (this.fits(s.sp, ny, low)) return s.sp;
      return this.fits(s.sp2, ny, low) ? s.sp2 : ny > HOLDS.massive ? s.wall : SP.corymbose;
    },
    fits(sp, ny, low) {
      const f = SPECIES[sp].form;
      if (low && f !== 'crust' && f !== 'massive' && f !== 'corymb') return false;
      return ny > HOLDS[f] && (f !== 'shelf' || ny < 0.5);
    },
  };
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const tint = (u, v, L) => {
  const c = [2 ** u, 1, 2 ** v],
    k = L / lum(c);
  return c.map((x) => x * k);
};

const OFFSET = {
  pocillopora: [0.06, -0.05, 0.08],
  corymbose: [0.04, -0.02, 0],
  staghorn: [0.0, 0.05, 0.04],
  columnar: [0.03, 0.0, -0.03],
  porites: [0.08, 0.1, -0.02],
  crust: [-0.12, 0.05, 0.05],
  table: [0.12, 0.02, 0.02],
  turbinaria: [0.0, 0.1, 0],
  shelf: [0.0, 0.06, 0.04],
};
export const PIG = { u: 0.5, v: -0.62, L: 0.19, far: 0.1, farL: 0.86 };
export function pigment(F, rng, far = 0) {
  const [ol, oa, oc] = OFFSET[F.id] || [0, 0, 0];
  const dl = ol + 0.14 * clamp(rng.gauss(), -2, 2),
    da = oa + 0.14 * clamp(rng.gauss(), -2, 2) - dl * 0.3;
  let dc = oc + 0.07 * clamp(rng.gauss(), -2, 2);
  if (rng.chance(0.05)) dc += 0.14;
  const keep = 1 + PIG.far * far;
  const u = (PIG.u + 0.62 * da + 0.78 * dc) * keep,
    v = (PIG.v - 0.78 * da + 0.62 * dc) * keep,
    L = PIG.L * Math.exp(dl) * mix(1, PIG.farL, far);
  const dome = F.form === 'massive' || F.form === 'crust',
    tk = mix(0.55, 0.8, far);
  return {
    b: tint(u, v, L),
    a: tint(u + 0.04, v - 0.06, L * 0.8),
    e: dome ? tint(u * 0.85, v * 0.85, L * 1.25) : tint(u * tk, v * tk, Math.min(0.36, L * mix(1.65, 1.35, far))),
    f: 0,
  };
}
