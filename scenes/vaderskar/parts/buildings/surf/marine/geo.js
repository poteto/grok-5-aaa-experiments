import { VF, MAT, hash1 } from '../../core/geo.js';
import { houseWx } from '../walls/weather.js';

import { noteDeck } from './harbour-decks.js';
globalThis.__harbourWx = houseWx;
globalThis.__harbourDeck = noteDeck;

const BOARD = 1,
  NAILS = 2,
  CAP = 4,
  ROUND = 8,
  SHEET = 16,
  STRAKE = 32,
  STRIP = 64,
  BOLTS = 128,
  HULL = 256,
  ENDS = 512;

const isTimber = (m) => m === MAT.wood || m === MAT.deck || m === MAT.trim || m === MAT.siding;
const TAKEN = new Set([
  MAT.plain,
  MAT.metal,
  MAT.stone,
  MAT.concrete,
  MAT.iron,
  MAT.cloth,
  MAT.rope,
  MAT.masonry,
  MAT.enamel,
  MAT.bark,
  MAT.endgrain,
]);

function plankFor(age, r, heavy, painted) {
  if (painted) return Math.floor(r * 6);
  if (heavy)
    return r < 0.3
      ? 14 + Math.floor((r / 0.3) * 2)
      : r < 0.7
        ? 10 + Math.floor(((r - 0.3) / 0.4) * 4)
        : 3 + Math.floor(((r - 0.7) / 0.3) * 7);
  const a = age + (r - 0.5) * 0.5,
    q = (r * 7.31) % 1;
  if (a < 0.42) return Math.floor(q * 3);
  if (a < 0.86) return 3 + Math.floor(q * 7);
  return 10 + Math.floor(q * 4);
}

export function object(g, spec, ctx, info, name) {
  if (ctx) noteDeck(g, ctx, name);
  const M = ctx && ctx.marine;
  if (!M || !g.nv) return;
  const V = g.v,
    I = g.i,
    nv = g.nv;
  if (!g.obj || g.obj.level === 0 || !M.recs) M.recs = [];
  const recs = M.recs;
  const own = new Uint8Array(nv);
  if (M.kind === 'jetty') own.fill(1);
  else for (const r of g.marine || []) own.fill(r.k, r.a, Math.min(r.b, nv));
  const par = new Int32Array(nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const want = (k) => {
    const o = k * VF,
      m = V[o + 11];
    return own[k] && V[o + 20] === 0 && (isTimber(m) || m === MAT.rope);
  };
  for (let k = 0; k < nv; k++) if (want(k)) par[k] = k;
  for (let t = 0; t < g.ni; t += 3) {
    const a = I[t];
    if (par[a] < 0 || par[I[t + 1]] < 0 || par[I[t + 2]] < 0) continue;
    const ra = find(a),
      rb = find(I[t + 1]);
    if (ra !== rb) par[rb] = ra;
    const rc = find(I[t + 2]);
    if (ra !== rc) par[rc] = ra;
  }
  const comp = new Map();
  for (let k = 0; k < nv; k++) {
    if (par[k] < 0) continue;
    const r = find(k),
      o = k * VF,
      u = V[o + 9],
      v = V[o + 10];
    let c = comp.get(r);
    if (!c) {
      c = { k, ka: k, kb: k, n: 0, u0: u, u1: u, v0: v, v1: v, nx: 0, ny: 0, nz: 0, top: -1, age: 0 };
      comp.set(r, c);
    }
    c.n++;
    if (u < c.u0) {
      c.u0 = u;
      c.ka = k;
    }
    if (u > c.u1) {
      c.u1 = u;
      c.kb = k;
    }
    if (v < c.v0) c.v0 = v;
    if (v > c.v1) c.v1 = v;
    c.nx += V[o + 3];
    c.ny += V[o + 4];
    c.nz += V[o + 5];
    if (V[o + 4] > c.top) c.top = V[o + 4];
    c.age += V[o + 16];
  }
  const hull = M.hull;
  const skin = new Uint8Array(hull ? nv : 0);
  for (const r of g.marineSkin || []) skin.fill(r.k, r.a, Math.min(r.b, skin.length));
  const sound = new Set((g.marineSound || []).map((r) => r.a));
  const seedO = (ctx.seed || 1) % 9973;
  let prev = null;
  for (const c of comp.values()) {
    const o = c.k * VF,
      m = V[o + 11],
      ext = V[o + 19],
      aux = V[o + 21],
      sd = V[o + 13];
    const L = c.u1 - c.u0,
      W = c.v1 - c.v0,
      age = c.age / c.n;
    const flat = Math.hypot(c.nx, c.ny, c.nz) / c.n,
      ny = c.ny / c.n;
    if (m === MAT.rope) {
      c.rope = W > 0.01 && W < 0.4 && L > W * 1.5;
      continue;
    }
    if (recs.length / 8 >= 8000 || L < 1e-4 || W < 1e-4) continue;
    const onHull = aux > 0.19 && aux < 0.42;
    const outer = aux > 0.19 && aux < 0.31,
      inner = aux > 0.31 && aux < 0.36;
    const centred = ext > 0 && Math.abs(c.v0 + c.v1) < 0.01 && Math.abs(W / 2 - ext) < 0.03;
    const key = Math.floor(sd * 65536) + (onHull ? 7 : 0);
    const same = prev && prev.key === key && Math.abs(prev.L - L) < 0.02;
    const r1 = hash1(key, seedO),
      r2 = hash1(key, seedO + 11),
      r3 = hash1(key, seedO + 23);
    const painted = m === MAT.trim || m === MAT.siding;
    let flags = 0,
      hw = W / 2,
      vc = (c.v0 + c.v1) / 2,
      uc = c.u0,
      pitch = 0,
      phase = 0,
      len = L;
    let heavy = false;
    const sk = hull ? skin[c.k] : 0;
    const strip = Math.abs(aux - 0.125) < 0.006;
    const A = c.ka * VF,
      B = c.kb * VF;
    let dx = V[B] - V[A],
      dy = V[B + 1] - V[A + 1],
      dz = V[B + 2] - V[A + 2];
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    const cap =
      ext === 0 &&
      !sk &&
      prev &&
      prev.key === key &&
      prev.dir &&
      L < 0.6 &&
      W < 0.6 &&
      flat > 0.9 &&
      Math.abs((c.nx * prev.dir[0] + c.ny * prev.dir[1] + c.nz * prev.dir[2]) / (c.n * flat)) > 0.9;
    if (sk) {
      flags = SHEET | HULL;
      pitch = sk === 3 ? 0.15 : sk === 2 ? 0.2 : hull.pitch;
      vc = 0;
      uc = 0;
      len = hull.L;
    } else if (cap) {
      flags = CAP;
      uc = (c.u0 + c.u1) / 2;
    } else if (centred) {
      hw = W / 2;
      vc = 0;
      if (W > 0.36) {
        flags = SHEET;
        pitch = W / Math.max(2, Math.round(W / 0.16));
      } else {
        flags = BOARD | ENDS;
        if (outer) flags = BOARD | STRAKE;
        else if (strip) flags |= STRIP;
        if (m === MAT.deck && c.u0 > 40 && c.top > 0.8 && ny > 0.4 && hw > 0.035) {
          flags |= NAILS;
          phase = (((c.u0 - 0.3) % 0.6) + 0.6) % 0.6;
        } else if (m === MAT.deck && hw > 0.035 && c.top > 0.8 && ny > 0.4 && L > 0.3) {
          flags |= NAILS;
          phase = 0.6 - 0.06;
        }
        heavy = M.kind === 'jetty' && m === MAT.wood && hw > 0.045 && L > 0.6;
        if (M.kind === 'jetty' && m === MAT.wood && hw > 0.05 && L > 0.8 && Math.abs(ny) < 0.5 && g.lod === 0)
          flags |= BOLTS;
        if (inner && hw > 0.04) {
          flags |= NAILS;
          phase = 0.45;
        }
      }
    } else if (ext > 0 && outer) {
      flags = BOARD;
      hw = Math.max(W / 2, 0.004);
    } else if (flat < 0.5 && c.n >= 8) {
      flags = ROUND;
      vc = c.v0;
      pitch = W / Math.max(1, Math.round(W / 0.16));
      heavy = W > 0.3 && M.kind === 'jetty';
    } else if (W > 0.34) {
      flags = SHEET;
      pitch = W / Math.max(2, Math.round(W / 0.16));
    } else if (L > W * 1.6 && L > 0.5) flags = BOARD | ENDS;
    else if (L < W / 1.6 && flat > 0.9 && !onHull) {
      c.swap = true;
      len = W;
      hw = L / 2;
      uc = c.v0;
      vc = (c.u0 + c.u1) / 2;
      flags = BOARD | (len > 0.5 ? ENDS : 0);
    }
    if (flags & SHEET && !(flags & HULL)) vc = c.v0;
    if (onHull && flags & ROUND) {
      pitch = Math.max(W, 0.16);
    }
    if (flags & ROUND) hw = W / 2;
    if (!c.swap && (Math.abs(c.v0 - vc) > 3.9 || Math.abs(c.v1 - vc) > 3.9)) {
      vc = (c.v0 + c.v1) / 2;
      if (W > 7.6) continue;
    }
    let layer = plankFor(age, r1, heavy, painted);
    if (onHull && !painted) layer = Math.floor(r1 * 10);
    if (same) layer = prev.layer;
    if (sound.has(c.k)) {
      layer = Math.floor(r1 * 3);
      flags = 2048;
      vc = 0;
      hw = 0.08;
    }
    const id = recs.length / 8;
    const slice = flags & BOARD && hw < 0.05 ? (hash1(id, 5) - 0.5) * (0.14 - 2 * hw) : 0;
    recs.push(len, hw, layer + 16 * flags, phase || pitch, r2 * 3.2, slice, r3, sk);
    c.id = id;
    c.uc = uc;
    c.vc = vc;
    if (!(flags & CAP)) prev = { key, L, layer, dir: flags & BOARD && centred ? [dx, dy, dz] : null };
  }
  for (let k = 0; k < nv; k++) {
    if (!own[k]) continue;
    const o = k * VF,
      m = V[o + 11];
    if (V[o + 20] !== 0) continue;
    if (par[k] >= 0) {
      const c = comp.get(find(k));
      if (m === MAT.rope) {
        if (c.rope) {
          const W = c.v1 - c.v0;
          V[o + 9] = (V[o + 9] - c.u0) / (W * 1.1);
          V[o + 10] = (V[o + 10] - c.v0) / W;
          V[o + 20] = 3;
        } else V[o + 20] = 2;
        continue;
      }
      if (c.id === undefined) {
        V[o + 20] = 2;
        continue;
      }
      let u = V[o + 9],
        v = V[o + 10];
      if (c.swap) {
        const t = u;
        u = v;
        v = t;
      }
      V[o + 9] = u - c.uc;
      V[o + 10] = (c.id >> 8) * 8 + 4 + v - c.vc;
      V[o + 13] = (c.id & 255) / 255;
      V[o + 20] = 3;
      continue;
    }
    if (!TAKEN.has(m)) continue;
    if (own[k] === 2 && m === MAT.cloth) V[o + 21] = 0.18;
    if (own[k] === 3 && m === MAT.cloth) V[o + 21] = 0.372;
    V[o + 20] = 2;
  }
}
