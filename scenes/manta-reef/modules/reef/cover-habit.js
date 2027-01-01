import { K as NS, G as NG, H, STRIDE, O_R, O_C, O_G, O_L, O_O, COS, SIN } from './corals/site.js';
import { SPECIES, SP } from './corals/species.js';
import { Rng, hash, clamp, sat, mix, frameOf, TAU } from './corals/util.js';
import { XW, PLAN } from './grown/plan.js';
import { MID, LEAD, ARBOR, GONE, HEADS, HERO } from './cover-heads.js';

export const HABIT = { on: true, reach: 13, group: 1.3, fine: 7, table: 0.8, whorl: 0.5, antler: 0.6, apart: 1.3 };

export const LEADS = {
  on: true,
  reach: 13,
  most: 22,
  apart: 2.1,
  lens: 4.0,
  order: ['table', 'stag', 'head', 'table', 'stag', 'head'],
};

export const MARK = 200,
  MIDK = 50;
export const NAMES = [
  '',
  'dense',
  'finger',
  'tuft',
  'swept',
  'brush',
  'candle',
  'tangle',
  'stout',
  'paddle',
  'needle',
  'upright',
];
const CUSH = { dense: 1.2, finger: 1.5, tuft: 1.3, swept: 1.1, brush: 0.5 };
const STAG = { candle: 1.2, tangle: 1.1, stout: 1.0 };
const BUSH = { paddle: 1.2, needle: 1.0, upright: 1.0 };

export function planHabits(D, n, X, env, o = HABIT) {
  const st = { n: 0, kinds: {} },
    group = new Int32Array(n);
  Object.defineProperty(st, 'group', { value: group });
  if (!o.on) return st;
  const leads = LEADS.on ? planLeads(D, n, X, env, st) : [];
  if (env.spare) env.spare();
  Object.defineProperty(st, 'holds', {
    configurable: true,
    value: (x, y, z, r) => leads.some((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < q.hold + r),
  });
  const L = [];
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      f = SPECIES[D[b + H.sp]].form,
      m = X[i * XW + PLAN.d];
    if (
      !(f === 'corymb' || f === 'branch' || f === 'hispid' || f === 'bush') ||
      (m !== 0 && m !== MID) ||
      D[b + H.R] < 0.1
    )
      continue;
    const x = D[b],
      y = D[b + 1],
      z = D[b + 2],
      R = D[b + H.R],
      d = env.view(x, y + 0.2, z, R + 0.5, o.reach);
    if (d >= o.reach) continue;
    L.push({
      i,
      b,
      f,
      m,
      x,
      y,
      z,
      R,
      d,
      cl: D[b + H.clone],
      seed: D[b + H.seed],
      cls: f === 'corymb' ? 0 : f === 'bush' ? 2 : 1,
    });
  }
  L.sort((a, b) => b.R - a.R || a.i - b.i);
  const groups = [];
  for (const c of L) {
    let g = null;
    for (const q of groups)
      if (q.cls === c.cls && q.m.length < 6 && Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < o.group) {
        g = q;
        break;
      }
    if (!g)
      groups.push((g = { x: c.x, y: c.y, z: c.z, cls: c.cls, cl: c.cl, m: [c], kind: null, id: groups.length + 1 }));
    else g.m.push(c);
  }
  const swaps = leads.slice();
  for (const g of groups) {
    const c = g.m[0],
      rng = new Rng(hash(c.seed, 5150, 3));
    const W = { ...[CUSH, STAG, BUSH][g.cls] };
    const ny = D[c.b + H.ny] || D[c.b + H.ay];
    const free = !swaps.some((q) => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < o.apart);
    if (g.cls === 0 && free && c.R > 0.24 && D[c.b + H.hmax] >= 0.25) {
      if (c.R > 0.26 && c.d > 4.5 && ny > 0.25) W.table = o.table * 4;
      if (c.R < 0.75) W.whorl = o.whorl * 1.8;
      if (c.R > 0.28 && ny > 0.4) W.antler = o.antler * 1.5;
    }
    const pen = {};
    for (const q of groups) {
      if (!q.kind) continue;
      const d = Math.hypot(q.x - g.x, q.y - g.y, q.z - g.z);
      if (d > 4) continue;
      pen[q.kind] = (pen[q.kind] || 0) + (1 - d / 4) * 2;
    }
    const order = Object.keys(W)
      .map((k) => [Math.log(rng.next() + 1e-6) / (W[k] / (1 + 4 * (pen[k] || 0)) ** 1.5), k])
      .sort((a, b) => b[0] - a[0])
      .map((e) => e[1]);
    for (const k of order) {
      if (k === 'table' || k === 'whorl' || k === 'antler') {
        if (
          !(k === 'table'
            ? toTable(D, X, c, rng, env)
            : k === 'whorl'
              ? toWhorl(D, X, c, rng, env)
              : toAntler(D, X, c, rng, env))
        )
          continue;
        g.kind = k;
        swaps.push(c);
        group[c.i] = g.id;
        st.kinds[k] = (st.kinds[k] || 0) + 1;
        st.n++;
        const rest = g.m.slice(1);
        if (rest.length)
          groups.push({
            x: rest[0].x,
            y: rest[0].y,
            z: rest[0].z,
            cls: g.cls,
            cl: g.cl,
            m: rest,
            kind: null,
            id: 5000 + g.id,
          });
        break;
      }
      g.kind = k;
      for (const q of g.m) {
        group[q.i] = g.id;
        st.n++;
        st.kinds[g.kind] = (st.kinds[g.kind] || 0) + 1;
        const x = q.i * XW;
        X[x + PLAN.a] = g.id;
        X[x + PLAN.d] = MARK + NAMES.indexOf(k) + (q.m === MID ? MIDK : 0);
        if (q.cls === 0) D[q.b + H.dist] = Math.min(D[q.b + H.dist], Math.max(o.fine, q.d));
      }
      break;
    }
  }
  return st;
}

const BR = { corymb: 1, branch: 1, hispid: 1, bush: 1 };
function planLeads(D, n, X, env, st, o = LEADS) {
  const all = [],
    cand = [],
    out = [];
  st.leads = {};
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      m = X[i * XW + PLAN.d];
    if (m === GONE) continue;
    const x = D[b],
      y = D[b + 1],
      z = D[b + 2],
      R = D[b + H.R],
      f = SPECIES[D[b + H.sp]].form;
    const d = env.view(x, y + 0.2, z, R + 0.5, o.reach + 2);
    if (d >= o.reach + 2) continue;
    let nx = D[b + H.nx],
      ny = D[b + H.ny],
      nz = D[b + H.nz];
    if (!nx && !ny && !nz) {
      nx = D[b + 3];
      ny = D[b + 4];
      nz = D[b + 5];
    }
    const c = { i, b, f, m, x, y, z, R, d, nx, ny, nz, seed: D[b + H.seed] };
    all.push(c);
    if (d >= o.reach || d < o.lens || R < 0.3 || !(BR[f] || f === 'massive') || m >= LEAD || ny < -0.1) continue;
    if (env.kept && env.kept(x, y, z, R * 0.5)) continue;
    const sw = env.show ? env.show(x, y + 0.3, z) : { w: 1, low: 0 };
    if (sw.w < 0.15) continue;
    c.sw = sw;
    c.rank = (Math.min(R, 0.8) / Math.max(5, d)) * (0.4 + sw.w);
    cand.push(c);
  }
  cand.sort((a, b) => b.rank - a.rank || a.i - b.i);
  const dd = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const taken = all.filter((c) => c.m >= LEAD);
  let turn = 0;
  for (const c of cand) {
    if (out.length >= o.most) break;
    if (X[c.i * XW + PLAN.d] === GONE || X[c.i * XW + PLAN.d] >= LEAD) continue;
    if (out.some((q) => dd(q, c) < o.apart) || taken.some((q) => dd(q, c) < 1.2)) continue;
    const rng = new Rng(hash(c.seed, 7717, 1)),
      near = all.filter(
        (q) => q !== c && dd(q, c) < 2.2 && X[q.i * XW + PLAN.d] !== GONE && X[q.i * XW + PLAN.d] < LEAD,
      );
    const room = env.room ? Math.min(2, env.room(c.x, c.y, c.z, 0.4)) : 2;
    for (let k = 0; k < 3; k++) {
      if (c.f === 'massive' && (st.leads.head || 0) >= 6) break;
      const kind =
        c.f === 'massive'
          ? 'head'
          : ['table', 'head', 'stag'][(['table', 'head', 'stag'].indexOf(o.order[turn % o.order.length]) + k) % 3];
      if (out.some((q) => q.kind === kind && dd(q, c) < o.apart * 1.8) && k < 2 && c.f !== 'massive') continue;
      if (kind === 'head' && (st.leads.head || 0) >= 10) continue;
      const clone = 430000 + out.length;
      let ok = false;
      if (kind === 'table') ok = leadTable(D, X, c, rng, env, room, near, dd);
      else if (kind === 'head') ok = leadHead(D, X, c, rng, env, room, near, dd, out.length);
      else ok = leadStag(D, X, c, rng, env, room, near, dd, clone);
      if (!ok) {
        if (c.f === 'massive') break;
        continue;
      }
      D[c.b + H.clone] = clone;
      c.kind = kind;
      out.push(c);
      st.leads[kind] = (st.leads[kind] || 0) + 1;
      turn++;
      break;
    }
  }
  return out;
}
const gone = (X, q) => {
  X[q.i * XW + PLAN.d] = GONE;
};

function leadHead(D, X, c, rng, env, room, near, dd, k) {
  const R = clamp(c.R * 1.1, 0.45, 0.7),
    h = Math.min(Math.max(room, 0.3) / Math.max(0.6, c.ny * 0.7 + 0.3), R * rng.range(0.8, 0.95));
  if (room < 0.2) return false;
  let ax = c.nx * 0.7,
    ay = c.ny * 0.7 + 0.3,
    az = c.nz * 0.7;
  const l = Math.hypot(ax, ay, az) || 1;
  ax /= l;
  ay /= l;
  az /= l;
  const fr = frameOf(ax, ay, az),
    b = c.b,
    rock = env.rock;
  D.set([ax, ay, az, ...fr], b + 3);
  D[b + H.lx] = fr[1];
  D[b + H.ly] = ay;
  D[b + H.lz] = fr[4];
  const ea = rng.range(0, TAU);
  for (let s = 0; s < NS; s++) {
    const r = R * (1 + 0.1 * Math.cos(2 * ((s / NS) * TAU - ea)));
    D[b + O_R + s] = r;
    D[b + O_C + s] = 0;
    D[b + O_L + s] = 0.9;
    const dx = fr[0] * COS[s] + fr[3] * SIN[s],
      dy = fr[1] * COS[s] + fr[4] * SIN[s],
      dz = fr[2] * COS[s] + fr[5] * SIN[s];
    let gh = 0;
    for (let j = 0; j < NG; j++) {
      const t = (r * j) / (NG - 1),
        px = c.x + dx * t,
        py = c.y + dy * t,
        pz = c.z + dz * t;
      if (rock) for (let it = 0; it < 3; it++) gh -= clamp(rock(px + ax * gh, py + ay * gh, pz + az * gh), -0.25, 0.25);
      D[b + O_G + s * NG + j] = gh = clamp(gh, -0.15 - t * 0.6, 0.1 + t * 0.5);
    }
  }
  D[b + H.R] = R;
  D[b + H.hmax] = h * 1.3;
  D[b + H.dist] = clamp(c.d * 0.8, 6, 11);
  D.fill(0, b + O_O, b + STRIDE);
  const hero = HERO[k % HERO.length];
  mark(D, X, c, HEADS[hero][0], h, hero + 1);
  for (const q of near) if (dd(q, c) < R * 0.85 + q.R * 0.1 && (BR[q.f] || q.R < 0.4) && q.f !== 'table') gone(X, q);
  c.hold = R * 0.85;
  return true;
}

function leadStag(D, X, c, rng, env, room, near, dd, clone) {
  if (c.ny < 0.1 || room < 0.3) return false;
  const H0 = clamp(room, 0.35, rng.range(0.48, 0.6));
  const mem = [
    c,
    ...near
      .filter((q) => BR[q.f] && q.R > 0.15 && dd(q, c) < 0.8 && q.ny > 0)
      .sort((a, b) => dd(a, c) - dd(b, c))
      .slice(0, 4),
  ];
  for (const q of mem) {
    const t = sat(dd(q, c) / 0.9),
      h = Math.max(0.3, Math.min(H0 * mix(1, 0.7, t), env.room ? Math.max(0.3, env.room(q.x, q.y, q.z, 0.3)) : 2));
    for (let s = 0; s < NS; s++) {
      const r = D[q.b + O_R + s];
      D[q.b + O_R + s] = clamp(r * 1.1 + 0.03, 0.25, 0.75);
      D[q.b + O_C + s] = 0.01;
    }
    D[q.b + H.R] = clamp(q.R * 1.1, 0.3, 0.75);
    mark(D, X, q, 'staghorn', h, ARBOR);
    D[q.b + H.hmax] = h;
    D[q.b + H.dist] = 9.7;
    D[q.b + H.clone] = clone;
    X[q.i * XW + PLAN.fuse] = 1;
  }
  c.hold = 0.5;
  return true;
}

function leadTable(D, X, c, rng, env, room, near, dd) {
  const rock = env.rock;
  if (!rock || room < 0.25 || c.ny < 0.05 || c.sw.low < -0.45 || c.sw.up < -1.5) return false;
  const R = clamp(c.R * 1.35, 0.6, 0.9),
    steep = sat(1 - c.ny * 1.2),
    ol = Math.hypot(c.nx, c.nz) || 1,
    ox = c.nx / ol,
    oz = c.nz / ol;
  const tilt = 0.12 + 0.3 * steep;
  let ax = ox * tilt,
    ay = 1,
    az = oz * tilt;
  const l = Math.hypot(ax, ay, az);
  ax /= l;
  ay /= l;
  az /= l;
  const lift = clamp(Math.min(room - 0.15, 0.28 - 0.14 * steep), 0.12, 0.28),
    off = R * 0.35 * steep;
  const px = c.x + ox * off,
    py = c.y + lift,
    pz = c.z + oz * off;
  if (rock(px, py + 0.15, pz) < 0.12) return false;
  const fr = frameOf(ax, ay, az),
    rr = new Float32Array(NS),
    fa = rng.range(0, TAU);
  const dir = (k) => [0, 1, 2].map((a) => fr[a] * COS[k] + fr[a + 3] * SIN[k]);
  for (let k = 0; k < NS; k++) {
    const d = dir(k),
      want = R * (1 + 0.12 * Math.cos((k / NS) * TAU - fa));
    let s = 0.1;
    for (; s < want; s += 0.07) if (rock(px + d[0] * s, py + d[1] * s + 0.03, pz + d[2] * s) < 0.04) break;
    rr[k] = Math.min(s, want);
  }
  for (let it = 0; it < 2 * NS; it++) {
    const k = it % NS,
      j = (k + 1) % NS,
      j2 = (NS - k) % NS;
    rr[j] = Math.min(rr[j], rr[k] * 1.3 + 0.03);
    rr[j2] = Math.min(rr[j2], rr[k] * 1.3 + 0.03);
  }
  let a2 = 0;
  for (let k = 0; k < NS; k++) a2 += rr[k] * rr[k];
  const Rm = Math.sqrt(a2 / NS);
  if (Rm < R * 0.62) return false;
  if (rock(px - ox * R * 0.6, py - 0.5, pz - oz * R * 0.6) > 0.7) return false;
  const b = c.b;
  D.set([px, py, pz, ax, ay, az, ...fr], b);
  D[b + H.lift] = Math.max(0.25, lift + off * 0.6);
  D[b + H.hmax] = 1;
  D[b + H.R] = Rm;
  D[b + H.vigor] = 1;
  D[b + H.fx] = 0;
  D[b + 31] = 0;
  D[b + H.lx] = fr[1];
  D[b + H.ly] = ay;
  D[b + H.lz] = fr[4];
  for (let k = 0; k < NS; k++) {
    const d = dir(k);
    D[b + O_R + k] = rr[k];
    D[b + O_C + k] = 0;
    D[b + O_L + k] = 0.9;
    for (let j = 0; j < NG; j++) {
      const s = (rr[k] * j) / (NG - 1);
      let h = 0;
      for (let it = 0; it < 12; it++) {
        const q = rock(px + d[0] * s + ax * h, py + d[1] * s + ay * h, pz + d[2] * s + az * h);
        if (q < 0.01 || h < -0.8) break;
        h -= Math.max(q, 0.04);
      }
      D[b + O_G + k * NG + j] = Math.max(h, -0.8);
    }
  }
  D.fill(0, b + O_O, b + STRIDE);
  mark(D, X, c, 'table', 0.12, 0);
  D[b + H.dist] = clamp(c.d, 9.7, 12);
  for (const q of near) {
    const e = Math.hypot(q.x - px, q.z - pz);
    if (e < Rm * 0.9 + q.R * 0.2 && q.y > py - 0.6 && q.y < py + 0.4 && (BR[q.f] || q.R < 0.35)) {
      if (c.ny < 0.3 && e > 0.3 && q.y < py + 0.1)
        D[q.b + H.hmax] = Math.max(0.12, Math.min(D[q.b + H.hmax], py - q.y - 0.05));
      else if (q.y > py - 0.2 || e < 0.3) gone(X, q);
      else D[q.b + H.hmax] = Math.min(D[q.b + H.hmax], py - q.y - 0.1);
    }
  }
  c.hold = Rm * 0.6;
  return true;
}

const heightOf = (D, X, c) => {
  const h = X[c.i * XW];
  return h > 0 ? h : Math.min(D[c.b + H.hmax], 0.12 + 0.3 * c.R);
};
const roomOf = (c, env) => (env.room ? Math.min(2, env.room(c.x, c.y, c.z, c.R * 0.7)) : 2);
function mark(D, X, c, id, h, code) {
  const x = c.i * XW;
  if (X[x] < 0) X.set([Math.min(0.5, 0.15 + 0.3 * c.R), c.x, c.y + 0.15, c.z, c.R * 0.6, 0], x);
  D[c.b + H.sp] = SP[id];
  X[x + PLAN.form] = -1;
  X[x + PLAN.scale] = h;
  X[x + PLAN.d] = LEAD + code;
  X[x + PLAN.fuse] = 0;
  X[x + PLAN.crown] = 0;
  X[x + PLAN.wear] = 0.2;
  X[x + PLAN.a] = 30000 + c.i;
  X[x + PLAN.b] = 0;
}
function toWhorl(D, X, c, rng, env) {
  const h = Math.min(roomOf(c, env), Math.max(heightOf(D, X, c), c.R * 0.55));
  if (h < 0.12) return false;
  mark(D, X, c, 'turbinaria', h, 0);
  D[c.b + H.hmax] = h;
  D[c.b + H.life] = rng.range(0.7, 1);
  D[c.b + H.dist] = clamp(c.d * 0.9, 5.5, 12);
  for (let k = 0; k < NS; k++) {
    D[c.b + O_C + k] = 0;
    D[c.b + O_R + k] = mix(D[c.b + O_R + k], c.R, 0.5) * 1.1;
  }
  return true;
}
function toAntler(D, X, c, rng, env) {
  const h = Math.min(roomOf(c, env), Math.max(heightOf(D, X, c) * 1.3, 0.3), 0.55);
  if (h < 0.25) return false;
  mark(D, X, c, 'staghorn', h, ARBOR);
  D[c.b + H.hmax] = h;
  D[c.b + H.dist] = 9.7;
  return true;
}

function toTable(D, X, c, rng, env) {
  const b = c.b,
    rock = env.rock;
  if (!rock) return false;
  const sw = env.show ? env.show(c.x, c.y + 0.3, c.z) : { low: 0 };
  if (sw.low < -0.4) return false;
  const R = Math.min(0.8, c.R * 1.3),
    lift = clamp(Math.max(heightOf(D, X, c) * 0.85, R * 0.4), 0.18, 0.36);
  if (roomOf(c, env) < lift + 0.2) return false;
  let nx = D[b + H.nx],
    ny = D[b + H.ny],
    nz = D[b + H.nz];
  if (!nx && !ny && !nz) {
    nx = D[b + 3];
    ny = D[b + 4];
    nz = D[b + 5];
  }
  const t = 0.45;
  let ax = nx * t,
    ay = ny * t + 1 - t,
    az = nz * t;
  const l = Math.hypot(ax, ay, az);
  ax /= l;
  ay /= l;
  az /= l;
  const px = c.x + mix(nx, ax, 0.5) * lift,
    py = c.y + mix(ny, ay, 0.5) * lift + 0.03,
    pz = c.z + mix(nz, az, 0.5) * lift;
  if (rock(px, py + 0.15, pz) < 0.1) return false;
  const fr = frameOf(ax, ay, az),
    rr = new Float32Array(NS),
    fa = rng.range(0, TAU);
  const dir = (k) => [0, 1, 2].map((a) => fr[a] * COS[k] + fr[a + 3] * SIN[k]);
  for (let k = 0; k < NS; k++) {
    const d = dir(k),
      want = R * (1 + 0.12 * Math.cos((k / NS) * TAU - fa));
    let s = 0.08;
    for (; s < want; s += 0.06) {
      const q = rock(px + d[0] * s, py + d[1] * s, pz + d[2] * s);
      if (q < 0.05 || (s > 0.4 && q > 0.7 + s * 0.7)) break;
    }
    rr[k] = Math.min(s, want);
  }
  for (let it = 0; it < 2 * NS; it++) {
    const k = it % NS,
      j = (k + 1) % NS,
      j2 = (NS - k) % NS;
    rr[j] = Math.min(rr[j], rr[k] * 1.3 + 0.03);
    rr[j2] = Math.min(rr[j2], rr[k] * 1.3 + 0.03);
  }
  let a2 = 0,
    mn = 9;
  for (let k = 0; k < NS; k++) {
    a2 += rr[k] * rr[k];
    mn = Math.min(mn, rr[k]);
  }
  const Rm = Math.sqrt(a2 / NS);
  if (Rm < Math.max(0.28, R * 0.65) || mn < R * 0.28) return false;
  D.set([px, py, pz, ax, ay, az, ...fr], b);
  D[b + H.lift] = lift;
  D[b + H.hmax] = 1;
  D[b + H.R] = Rm;
  D[b + H.vigor] = 1;
  D[b + H.fx] = 0;
  D[b + 31] = 0;
  D[b + H.lx] = fr[1];
  D[b + H.ly] = ay;
  D[b + H.lz] = fr[4];
  for (let k = 0; k < NS; k++) {
    const d = dir(k);
    D[b + O_R + k] = rr[k];
    D[b + O_C + k] = 0;
    D[b + O_L + k] = sat(
      rock(px + d[0] * (rr[k] + 0.15), py + d[1] * (rr[k] + 0.15) + 0.1, pz + d[2] * (rr[k] + 0.15)) / 0.3,
    );
    for (let j = 0; j < NG; j++) {
      const s = (rr[k] * j) / (NG - 1);
      let h = 0;
      for (let it = 0; it < 10; it++) {
        const dd = rock(px + d[0] * s + ax * h, py + d[1] * s + ay * h, pz + d[2] * s + az * h);
        if (dd < 0.01 || h < -0.8) break;
        h -= Math.max(dd, 0.04);
      }
      D[b + O_G + k * NG + j] = Math.max(h, -0.8);
    }
  }
  D.fill(0, b + O_O, b + STRIDE);
  mark(D, X, c, 'table', 0.12, 0);
  D[b + H.dist] = clamp(c.d, 7, 12);
  return true;
}
