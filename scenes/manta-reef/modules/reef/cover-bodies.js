import { H, STRIDE } from './corals/site.js';
import { hash, clamp, mix, sstep, sat, TAU } from './corals/util.js';
import { KINDS, SHADES } from './giants/kinds.js';
import { survey, under } from './giants/frame.js';
import { occupied, meets } from './giants/occupied.js';
import { SOFT } from './grown/softseats.js';
import { HELD } from './cover-open.js';
import { holds as stationHolds } from './cover-station.js';

export const BODIES = {
  on: true,
  count: 16,
  z0: -55,
  z1: 34,
  apart: 3,
  r: [1.1, 1.7],
  seen: 2.5,
  lens: 6.5,
  coarse: 14,
  ring: 0.0,
  below: 0.0,
};

const u01 = (a, b, c = 0) => (hash(a, b, c + 5501) & 0xffffff) / 16777216;
const UP = [0, 1, 0];
const HABITS = [
  { kind: 'tables', w: 1.3, fit: (u, r) => sstep(0.35, 0.6, u) * sstep(0.55, 1.0, r) },
  { kind: 'antler', w: 1.3, fit: (u, r) => mix(0.3, 1, sstep(0.3, 0.65, u)) * sstep(0.5, 1.0, r) },
  { kind: 'dome', w: 0, fit: (u, r) => mix(0.3, 1, sstep(0.4, 0.7, u)) * sstep(0.55, 1.0, r) },
  { kind: 'mantle', w: 0, fit: (u, r) => sstep(0.4, 0.8, r) * mix(1, 0.6, sstep(0.7, 0.95, u)) },
];

export function planBodies(env, o = BODIES) {
  const st = { cand: 0, tried: 0, placed: 0, kinds: {} };
  if (!o.on || !env.room) return st;
  const { T, D, count, list, meta, nS, clearOf, dropAt, attach, room: room0, film, view } = env;
  const t0 = performance.now(),
    S = T.samples,
    sdf = T.sdf,
    canyon = T.monument?.field;
  const key = (i, j) => (i + 1024) * 4096 + j + 1024;
  const grid = (s) => {
    const m = new Map();
    return {
      add(x, z, v) {
        const k = key(Math.floor(x / s), Math.floor(z / s));
        let l = m.get(k);
        if (!l) m.set(k, (l = []));
        l.push(v);
      },
      each(x, z, r, fn) {
        for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
          for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
            const l = m.get(key(i, j));
            if (l) for (const v of l) fn(v);
          }
      },
    };
  };
  const bins = grid(2),
    holds = grid(4);
  for (let i = 0; i < count; i++) bins.add(D[i * STRIDE], D[i * STRIDE + 2], i * STRIDE);
  const pad = (r) => (r < 0.5 ? r * 0.5 : r + 0.2);
  HELD.forEach((q, i) => holds.add(q[0], q[2], i < 5 ? q : [q[0], q[1], q[2], pad(q[3])]));
  for (const q of SOFT) holds.add(q[0], q[2], [q[0], q[1], q[2], pad(q[3])]);
  for (const q of env.keep || []) holds.add(q[0], q[2], [q[0], q[1], q[2], q[3] + 0.5]);
  for (const a of attach || [])
    if (a.pos)
      holds.add(a.pos[0], a.pos[2], [
        a.pos[0],
        a.pos[1],
        a.pos[2],
        (a.size || 0.4) * 0.4 + ((a.size || 0.4) < 0.6 ? -0.2 : 0.2),
      ]);
  const held = (x, y, z) => {
    let f = clearOf(x, y, z);
    if (canyon) f = Math.min(f, canyon.sdf(x, y + 0.8, z) - 0.5);
    holds.each(x, z, 3, (q) => {
      const d = Math.hypot(x - q[0], (y - q[1]) * 0.7, z - q[2]) - q[3];
      if (d < f) f = d;
    });
    return f;
  };
  const free = (x, y, z) => {
    let f = held(x, y, z);
    for (const Q of list) f = Math.min(f, Math.hypot(x - Q.p[0], y - Q.p[1], z - Q.p[2]) - Q.R * 0.95);
    return f;
  };
  const lensP = [];
  for (let i = 0; i < 72; i++) lensP.push(film.cameraAt(((i + 0.5) / 72) * film.DURATION).position);
  const lens = (x, y, z) => {
    let b = 1e9;
    for (const p of lensP) {
      const d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
      if (d < b) b = d;
    }
    return Math.sqrt(b);
  };
  const above = (x, y, z) => {
    let b = 1e9,
      h = 0;
    for (const p of lensP) {
      const d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
      if (d < b) {
        b = d;
        h = p[1] - y;
      }
    }
    return h;
  };
  const headroom = (x, y, z, d) => {
    const up = Math.min(3, Math.max(0, room0(x, y, z, 0.4)));
    let r = d[1] > 0.3 ? Math.min(3, up / d[1]) : 3;
    if (d[1] <= 0.3)
      for (let k = 1; k <= 4; k++) {
        const h = (3 * k) / 4;
        if (room0(x + d[0] * h, y + d[1] * h, z + d[2] * h, 0.3) < 0) {
          r = (3 * (k - 1)) / 4;
          break;
        }
      }
    return Math.max(0, Math.min(r, lens(x, y, z) - 2.5));
  };
  const settle = (q, kind, R, seed) => {
    const K = KINDS[kind],
      off = R * 0.5;
    const d =
      kind === 'antler'
        ? clamp(q.d * 1.15, 11, 17) + off
        : kind === 'tables'
          ? clamp(q.d * 1.2, 11, 22)
          : clamp(q.d * 1.15, 12, 20) + off;
    const G = {
      kind,
      R,
      p: [q.x, q.y, q.z],
      a: UP,
      n: q.n,
      d,
      view: q.vd,
      seed,
      ao: q.ao,
      light: q.light,
      expo: q.expo,
      o: { lk: 1, mid: 1, swim: 0 },
    };
    if (K.env) {
      let a = [q.n[0] * K.tilt, q.n[1] * K.tilt + 1 - K.tilt, q.n[2] * K.tilt];
      const l = Math.hypot(...a);
      a = a.map((v) => v / l);
      const F = survey(sdf, headroom, free, G.p, a, R, K.depth);
      if (F.room < K.need * 0.75 || F.bad > 0.42 || F.no > 0.2) return null;
      G.F = F;
      G.a = a;
      return G;
    }
    const N = 21,
      ext = R * 1.5,
      gnd = new Float32Array(N * N),
      c = new Float32Array(N * N),
      ok = new Float32Array(N * N),
      at = (i) => ((i / (N - 1)) * 2 - 1) * ext,
      Q = new Float32Array(N * N);
    let sum = 0,
      n = 0,
      lo = 1e9,
      hi = -1e9;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        gnd[k] = dropAt(q.x + at(i), q.y + 0.4, q.z + at(j));
        ok[k] = Math.min(1, free(q.x + at(i), gnd[k], q.z + at(j)));
        if (at(i) ** 2 + at(j) ** 2 < (R * 0.6) ** 2) {
          lo = Math.min(lo, gnd[k]);
          hi = Math.max(hi, gnd[k]);
        }
      }
    if (hi - lo > R * 1.6) return null;
    for (let j = 0; j < N; j += 4)
      for (let i = 0; i < N; i += 4) {
        const k = j * N + i;
        Q[k] = gnd[k] + headroom(q.x + at(i), gnd[k], q.z + at(j), UP);
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const i0 = Math.min(N - 5, i - (i % 4)),
          j0 = Math.min(N - 5, j - (j % 4)),
          fx = (i - i0) / 4,
          fy = (j - j0) / 4,
          k = j * N + i,
          s = j0 * N + i0;
        c[k] = Math.max(gnd[k], mix(mix(Q[s], Q[s + 4], fx), mix(Q[s + 4 * N], Q[s + 4 * N + 4], fx), fy));
        if (at(i) ** 2 + at(j) ** 2 < (R * 0.6) ** 2) {
          sum += Math.min(2, c[k] - Math.max(gnd[k], q.y));
          n++;
        }
      }
    if (sum / n < 0.6) return null;
    G.map = { n: N, ext, g: gnd, c, ok };
    if (kind === 'tables') Object.assign(G.o, { wild: 1.0, bed: [], deep: 0.25, tilt: 0.16 });
    return G;
  };
  const cand = [],
    taken = new Set();
  for (let i = 0; i < T.sampleCount; i++) {
    const b = i * 12,
      x = S[b],
      y = S[b + 1],
      z = S[b + 2];
    if (z < o.z0 || z > o.z1 || S[b + 4] < 0.15 || S[b + 9] > 0.4 || S[b + 8] > 0.6) continue;
    const ck = key(Math.floor(x / 1.2), Math.floor(z / 1.2)) * 64 + Math.floor(y / 1.5);
    if (taken.has(ck)) continue;
    taken.add(ck);
    if (y - T.sandHeight(x, z) < 0.7) continue;
    if (list.some((G) => Math.hypot(x - G.p[0], y - G.p[1], z - G.p[2]) < G.R + o.apart)) continue;
    if (env.stations?.length && stationHolds(env.stations, x, y, z, o.r[1])) continue;
    let cov = 0,
      nx = S[b + 3] * 0.4,
      ny = S[b + 4] * 0.4,
      nz = S[b + 5] * 0.4;
    bins.each(x, z, 1.6, (p) => {
      const dd = Math.hypot(D[p] - x, D[p + 1] - y, D[p + 2] - z);
      if (dd > 1.6) return;
      const w = D[p + H.R] ** 2 * (1 - dd / 1.6);
      cov += w;
      nx += D[p + H.nx] * w;
      ny += D[p + H.ny] * w;
      nz += D[p + H.nz] * w;
    });
    if (cov < 0.03 || held(x, y, z) < 0.6 || lens(x, y, z) < o.lens) continue;
    const rm = Math.min(room0(x, y, z, 0.8), 6);
    if (rm < 0.6) continue;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let pr = 0,
      fx = 0,
      fz = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU,
        e = clamp(y - T.surfaceAt(x + Math.cos(a) * 2.2, z + Math.sin(a) * 2.2).y, -2, 2);
      pr += e / 8;
      fx += Math.cos(a) * e;
      fz += Math.sin(a) * e;
    }
    if (pr < -0.8) continue;
    const fl = Math.hypot(fx, fz),
      vd = fl > 0.3 ? [fx / fl, fz / fl] : [Math.cos(x * 3), Math.sin(x * 3)];
    const d = view(x, y + 0.5, z, 1.5, 40);
    const fit =
      mix(0.7, 1.2, sat(cov / 0.6)) *
      mix(0.7, 1.4, sstep(-0.6, 0.8, pr)) *
      mix(0.7, 1.15, sat(rm / 1.5)) *
      mix(0.8, 1.2, u01(ck, 1)) *
      (1 + o.seen * (env.show ? env.show(x, y, z).w : sstep(30, 10, d)));
    const sw = env.show ? env.show(x, y, z) : null;
    const sl = env.show ? env.show(x, y + 0.6, z) : null;
    cand.push({
      low: sl ? sl.low : 9,
      up: sw && sw.w > 0 ? sw.up : above(x, y, z),
      id: hash(Math.round(x * 20), Math.round(y * 20), Math.round(z * 20)),
      x,
      y,
      z,
      n: [nx, ny, nz],
      d,
      vd,
      room: rm,
      fit,
      ao: S[b + 6],
      light: S[b + 10],
      expo: S[b + 7],
    });
  }
  st.cand = cand.length;
  cand.sort((a, b) => b.fit - a.fit || a.id - b.id);
  const used = {};
  for (const q of cand) {
    if (st.placed >= o.count || st.tried > 320) break;
    if (list.some((G) => Math.hypot(q.x - G.p[0], q.y - G.p[1], q.z - G.p[2]) < G.R + o.apart + o.r[0] * 0.6)) continue;
    st.tried++;
    const opts = HABITS.map((h, n) => {
      let w = (h.w * h.fit(q.n[1], q.room)) / (1 + 0.3 * (used[h.kind] || 0));
      if (h.kind === 'tables')
        w *= q.low < o.below ? 0 : Math.max(mix(0.3, 1.3, sstep(-1, 1.2, q.up)), sstep(16, 24, q.d));
      if (q.d < (h.kind === 'tables' ? 10 : h.kind === 'antler' ? 12 : o.coarse)) w = 0;
      for (const G of list)
        if (G.kind === h.kind) w *= mix(0.25, 1, sstep(6, 14, Math.hypot(G.p[0] - q.x, G.p[2] - q.z)));
      return [w * mix(0.6, 1.4, u01(q.id, 10 + n)), h.kind];
    })
      .filter((e) => e[0] > 0.05)
      .sort((a, b) => b[0] - a[0]);
    const R = mix(o.r[0], o.r[1], u01(q.id, 2)),
      seed = 1 + (hash(q.id, 77, 3) % 999999);
    let G = null;
    for (const [, kind] of opts.slice(0, 3)) {
      G = settle(q, kind, R, seed) || settle(q, kind, Math.max(1.1, R * 0.75), seed + 1);
      if (G) break;
    }
    if (!G) continue;
    let bs = 1e9;
    for (const sh of KINDS[G.kind].shades || SHADES.map((_, k) => k)) {
      let sc = u01(q.id, 40 + sh) + (sh === 1 ? 1 : 0);
      for (const m of list) if (m.sh === sh) sc += 3 * sstep(12, 4, Math.hypot(m.p[0] - q.x, m.p[2] - q.z));
      if (sc < bs) {
        bs = sc;
        G.sh = sh;
      }
    }
    list.push(G);
    meta.push(new Float32Array(nS));
    used[G.kind] = (used[G.kind] || 0) + 1;
    st.placed++;
  }
  st.kinds = used;
  st.ms = Math.round(performance.now() - t0);
  return st;
}

export function bodyClear(bodies, o = BODIES) {
  const B = bodies.filter((b) => b.r.i.length).map((b) => ({ ...b, fill: occupied(b.r) }));
  const clears = (x, y, z, R, h, ax = 0, ay = 1, az = 0) => {
    for (const { G, r, fill } of B) {
      const m = R + o.ring + 0.5;
      if (x < r.b[0] - m || x > r.b[3] + m || z < r.b[2] - m || z > r.b[5] + m || y < r.b[1] - 1.5 || y > r.b[4] + 0.5)
        continue;
      if (r.f) {
        if (under(r.f, x, y, z, 0.05 + (o.ring + R * 0.5) / G.R)) return true;
      } else {
        const D2 = r.discs;
        for (let k = 0; k < D2.length; k += 6) {
          const u = x - D2[k],
            v = z - D2[k + 2],
            d = Math.hypot(u, v),
            top = D2[k + 1] - u * D2[k + 4] - v * D2[k + 5];
          if (d < D2[k + 3] + R * 0.3 && y < top + 0.3 && (y + h > top - 0.12 || d < 0.4 + R * 0.4)) return true;
        }
      }
      if (meets(fill, x, y, z, ax, ay, az, Math.min(0.6, R * 0.6), Math.max(0.15, Math.min(h, 0.8)))) return true;
    }
    return false;
  };
  clears.roof = (x, y, z, R) => {
    let roof = 9;
    for (const { G, r } of B) {
      const m = R + o.ring + 0.5;
      if (x < r.b[0] - m || x > r.b[3] + m || z < r.b[2] - m || z > r.b[5] + m || y < r.b[1] - 1.5 || y > r.b[4] + 0.5)
        continue;
      if (r.f) {
        if (under(r.f, x, y, z, 0.05 + (o.ring + R * 0.5) / G.R)) return 0;
        continue;
      }
      const D2 = r.discs;
      for (let k = 0; k < D2.length; k += 6) {
        const u = x - D2[k],
          v = z - D2[k + 2],
          d = Math.hypot(u, v),
          top = D2[k + 1] - u * D2[k + 4] - v * D2[k + 5];
        if (d > D2[k + 3] + R * 0.5 || y > top + 0.3) continue;
        if (d < 0.3 + R * 0.3) return 0;
        roof = Math.min(roof, top - y - 0.1 - 0.15 * D2[k + 3] * (1 - Math.min(1, d / D2[k + 3])));
      }
    }
    return Math.max(0, roof);
  };
  return clears;
}
