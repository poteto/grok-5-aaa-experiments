import { hash, noise, fbm, clamp, sat, mix, sstep, TAU } from '../corals/util.js';
import { SP, SPECIES } from '../corals/species.js';
import { H, STRIDE, O_O, OCC } from '../corals/site.js';
import { viewField } from '../corals/community.js';
import { habitat, outlineGuard } from '../lib/habitat.js';
import { getPool } from '../lib/pool.js';
import { KINDS, CLAIMS, SHADES } from './kinds.js';
import { SITES } from './sites.js';
import { occupied, meets } from './occupied.js';
import { fishSafe } from './fishsafe.js';
import { massifRecords } from './massif.js';
import { companionRecord } from './companion.js';
import { pressOut } from './keepout.js';
import * as XTRA from '../xtr-adapt.js';
import { survey, under, lower } from './frame.js';
import { planBodies, bodyClear } from '../cover-bodies.js';
import { addCrowns } from '../cover-station.js';
import { CROWD } from '../grown/branch/crowd.js';

export const GIANT_WORKER = new URL('./giant-body.worker.js', import.meta.url).href;
const DEF = {
  count: 6,
  inView: 6,
  middle: 0,
  maxDist: 24,
  minDist: 7,
  gap: 0.6,
  r0: 1.5,
  r1: 3.0,
  kept: true,
  m0: 0.8,
  m1: 1.5,
  gain: 1,
  lens: 2.5,
  seed: 7717,
};

const NONE = { i: [], discs: [], b: [0, 0, 0, 0, 0, 0] };

export async function planGiants(ctx, T, com, optAll = {}) {
  const o = { ...DEF, ...(optAll.giants || {}) },
    t0 = performance.now();
  const { layout, clearance: CL } = ctx,
    { D, count } = com,
    sdf = T.sdf;
  const seed0 = hash((ctx.engine?.seed ?? 1) >>> 0, o.seed);
  const draw = (q, k) => hash(q.id, k, seed0) / 4294967296,
    seedOf = (q, k) => 1 + (hash(q.id, 500 + k, seed0) % 999999);
  const g = (i, k) => D[i * STRIDE + H[k]];
  const other = ctx.shared?.physicsBodies?.[0],
    guard = outlineGuard(layout, null);
  const keepOut = (layout.ANEMONE_ANCHORS || []).map((a) => [a.x, T.surfaceAt(a.x, a.z).y, a.z, a.size * 0.6 + 0.4]);
  for (const e of layout.STAGING?.events || [])
    if (e.position && (e.kind === 'cover' || e.kind === 'sand')) keepOut.push([...e.position, (e.radius || 1) + 0.2]);
  for (const c of layout.CAVES || []) keepOut.push([c.x, c.y, c.z, c.r]);
  const clearOf = (x, y, z) => {
    let b = 9;
    for (const k of keepOut) b = Math.min(b, Math.hypot(x - k[0], (y - k[1]) * 0.6, z - k[2]) - k[3]);
    return b;
  };
  const cuts = [0, ...(layout.STAGING?.cuts || []), layout.DURATION],
    nS = cuts.length - 1,
    views = [];
  for (let s = 0; s < nS; s++)
    for (let q = 0; q < 4; q++) {
      const c = layout.cameraAt(mix(cuts[s], cuts[s + 1], (q + 0.5) / 4)),
        p = c.position,
        t = c.target,
        l = Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]);
      views.push({
        s,
        p,
        f: [(t[0] - p[0]) / l, (t[1] - p[1]) / l, (t[2] - p[2]) / l],
        ty: Math.tan((c.fovY * Math.PI) / 360),
      });
    }
  const lens = Array.from({ length: 144 }, (_, i) => layout.cameraAt((i / 144) * layout.DURATION).position);
  const lensGap = (x, y, z) => {
    let b = 1e9;
    for (const p of lens) {
      const d = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
      if (d < b) b = d;
    }
    return Math.sqrt(b) - o.lens;
  };
  const kept =
    o.kept &&
    SITES.filter((s) => Math.abs(sdf(s[4], s[5], s[6])) < 0.3 && clearOf(s[4], s[5], s[6]) > 0.3).length >
      SITES.length * 0.8;
  const bins = new Map(),
    key = (i, j) => (i + 512) * 1024 + j + 512,
    S = T.samples,
    view = viewField(layout),
    HB = habitat(T.habitat),
    sites = [],
    lushAt = new Float32Array(T.sampleCount);
  for (let i = 0; !kept && i < T.sampleCount; i++) {
    const b = i * 12,
      x = S[b],
      y = S[b + 1],
      z = S[b + 2];
    if (S[b + 4] < -0.25 || S[b + 9] > 0.3 || S[b + 8] > 0.7) continue;
    lushAt[i] =
      (T.sampleArea || 0.1) *
      (0.35 +
        0.65 *
          sstep(
            -0.5,
            -0.05,
            0.3 * (HB.vig(x, z) - 0.5) + 0.3 * HB.prom(x, z) + 0.7 * fbm(x * 0.36, y * 0.45, z * 0.36, 2),
          )) *
      mix(0.6, 1, sstep(0.5, 0.85, S[b + 6])) *
      (1 - S[b + 8]);
    const k = key(Math.floor(x / 2), Math.floor(z / 2));
    let l = bins.get(k);
    if (!l) bins.set(k, (l = []));
    l.push(i);
    sites.push(i);
  }
  const blocked = (eye, tx, ty, tz) => {
    const ex = tx - eye[0],
      ey = ty - eye[1],
      ez = tz - eye[2],
      L = Math.hypot(ex, ey, ez);
    for (let t = 0.8; t < L - 0.3;) {
      const d = sdf(eye[0] + (ex * t) / L, eye[1] + (ey * t) / L, eye[2] + (ez * t) / L);
      if (d < 0.02) return true;
      t += Math.max(d, 0.12);
    }
    return false;
  };
  const cand = [],
    taken = new Set();
  for (const lax of [false, true])
    for (const i of sites) {
      const b = i * 12;
      if (S[b + 4] < (lax ? -0.1 : 0.15)) continue;
      const x = S[b],
        y = S[b + 1],
        z = S[b + 2],
        ck = key(Math.floor(x / 0.9), Math.floor(z / 0.9)) * 64 + Math.floor(y / 1.2);
      if (taken.has(ck)) continue;
      const d = view(x, y, z);
      if (d > o.maxDist || d < (lax ? 5.5 : o.minDist)) continue;
      taken.add(ck);
      if (clearOf(x, y, z) < (lax ? 0.6 : 1.1) || y - T.sandHeight(x, z) < (lax ? 0.5 : 0.8)) continue;
      const room = Math.min(guard(x, y, z, 1.0), 6);
      if (room < (lax ? 0.4 : 0.6)) continue;
      let cov = 0,
        nx = 0,
        ny = 0,
        nz = 0;
      for (let a = Math.floor((x - 1.8) / 2); a <= Math.floor((x + 1.8) / 2); a++)
        for (let c = Math.floor((z - 1.8) / 2); c <= Math.floor((z + 1.8) / 2); c++)
          for (const j of bins.get(key(a, c)) || []) {
            const m = j * 12,
              dd = Math.hypot(S[m] - x, S[m + 1] - y, S[m + 2] - z);
            if (dd > 1.8) continue;
            const w = lushAt[j] * (1 - dd / 1.8);
            cov += w;
            nx += S[m + 3] * w;
            ny += S[m + 4] * w;
            nz += S[m + 5] * w;
          }
      cov *= 0.45;
      if (cov < 0.5) continue;
      let l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      let pr = 0;
      for (let k = 0; k < 8; k++)
        pr += clamp(y - T.surfaceAt(x + Math.cos((k / 8) * TAU) * 2, z + Math.sin((k / 8) * TAU) * 2).y, -2, 2) / 8;
      if (pr < (lax ? -1.6 : -1.0)) continue;
      const seen = new Float32Array(nS),
        wide = new Float32Array(nS);
      let bw = 0,
        best = 0,
        over = 0,
        wsum = 1e-4,
        vd = [Math.cos(x * 3), Math.sin(x * 3)];
      for (const v of views) {
        const cx = x + nx * 0.7,
          cy = y + ny * 0.7,
          cz = z + nz * 0.7,
          dx = cx - v.p[0],
          dy = cy - v.p[1],
          dz = cz - v.p[2],
          dd = Math.hypot(dx, dy, dz);
        if (dd > o.maxDist || dd < 5) continue;
        const hl = Math.hypot(v.f[0], v.f[2]),
          rx = -v.f[2] / hl,
          rz = v.f[0] / hl,
          fr = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
        if (fr < 1) continue;
        const sx = Math.abs(dx * rx + dz * rz) / (fr * v.ty * 1.78),
          sy = (-dx * rz * v.f[1] + dy * hl + dz * rx * v.f[1]) / (fr * v.ty);
        const face = -(nx * dx + ny * dy + nz * dz) / dd;
        if (sx < 1.0 && Math.abs(sy) < 1.0) {
          const w1 =
            0.25 *
            (1 - 0.8 * sstep(0.65, 1.0, sx)) *
            (0.15 + sstep(o.maxDist, 10, dd)) *
            mix(0.5, 1.3, sstep(-0.2, 0.6, face)) *
            sstep(-1.0, -0.7, sy);
          if (w1 >= 0.015 && !blocked(v.p, cx, cy, cz)) {
            wide[v.s] += w1;
            if (!best && w1 > bw) {
              bw = w1;
              const q = Math.hypot(dx, dz);
              vd = [-dx / q, -dz / q];
            }
          }
        }
        if (lax || sx > 0.9 || Math.abs(sy) > 0.95) continue;
        let w =
          0.25 *
          (1 - 0.6 * sstep(0.6, 0.9, sx)) *
          sstep(o.maxDist, 12, dd) *
          sstep(5, 8, dd) *
          sstep(-0.95, -0.7, sy) *
          mix(0.5, 1.3, sstep(-0.1, 0.7, face));
        if (w < 0.03 || blocked(v.p, cx, cy, cz)) continue;
        if (blocked(v.p, x + nx * 0.25, y + ny * 0.25, z + nz * 0.25)) w *= 0.6;
        seen[v.s] += w;
        wsum += w;
        over += (w * (v.p[1] - y - 1.0)) / dd;
        if (w > best) {
          best = w;
          const q = Math.hypot(dx, dz);
          vd = [-dx / q, -dz / q];
        }
      }
      if (lax && !bw) continue;
      cand.push({
        id: hash(Math.round(x * 20), Math.round(y * 20), Math.round(z * 20)),
        lax,
        over: over / wsum,
        x,
        y,
        z,
        n: [nx, ny, nz],
        d,
        cov,
        pr,
        seen,
        wide,
        vd,
        room,
        ao: S[b + 6],
        light: S[b + 10],
        expo: S[b + 7],
        fit:
          mix(0.8, 1.1, sat(cov / 2.5)) *
          (1 + 0.3 * noise(x * 0.3, y * 0.3, z * 0.3)) *
          mix(0.6, 1.2, sat(room / 1.6)) *
          mix(0.8, 1.3, sstep(-0.8, 0.8, pr)),
      });
    }
  const dropAt = (x, y, z) => {
    let h = y + 0.8,
      d = sdf(x, h, z);
    for (let it = 0; d < 0 && it < 20; it++) {
      h += Math.max(-d, 0.1);
      d = sdf(x, h, z);
    }
    for (let it = 0; it < 30 && d > 0.01 && h > y - 4; it++) {
      h -= Math.max(d * 0.9, 0.04);
      d = sdf(x, h, z);
    }
    return Math.max(y - 4, h - clamp(d, -0.1, 0.1));
  };
  const headroom = (x, y, z, d) => {
    const up = Math.min(3, Math.max(0, guard(x, y, z, 0.4)));
    let r = d[1] > 0.3 ? Math.min(3, up / d[1]) : 3;
    if (d[1] <= 0.3)
      for (let k = 1; k <= 4; k++) {
        const h = (3 * k) / 4;
        if (guard(x + d[0] * h, y + d[1] * h, z + d[2] * h, 0.3) < 0) {
          r = (3 * (k - 1)) / 4;
          break;
        }
      }
    if (Math.min(CL.clearance(x, y, z, 0.25), lensGap(x, y, z)) >= r) return r;
    for (let k = 1; k <= 8; k++) {
      const h = (r * k) / 8,
        a = x + d[0] * h,
        b = y + d[1] * h,
        c = z + d[2] * h;
      if (Math.min(CL.growthClearance(a, b, c, 0.25, h), lensGap(a, b, c)) < 0) return (r * (k - 1)) / 8;
    }
    return r;
  };
  const UP = [0, 1, 0];
  const meta = [],
    list = [],
    used = {},
    seenBy = new Float32Array(nS);
  const free = (x, y, z) => {
    let f = clearOf(x, y, z);
    for (const Q of list) f = Math.min(f, Math.hypot(x - Q.p[0], y - Q.p[1], z - Q.p[2]) - Q.R * 0.95);
    return f;
  };
  const settle = (q, kind, K, R, seed) => {
    const G = {
      kind,
      R,
      p: [q.x, q.y, q.z],
      a: UP,
      n: q.n,
      d: q.d,
      view: q.vd,
      seed,
      ao: q.ao,
      light: q.light,
      expo: q.expo,
      o: { lk: o.lk || 1 },
    };
    if (K.env) {
      let a = [q.n[0] * K.tilt, q.n[1] * K.tilt + 1 - K.tilt, q.n[2] * K.tilt];
      const l = Math.hypot(...a);
      a = a.map((v) => v / l);
      const F = survey(sdf, headroom, free, G.p, a, R, K.depth);
      if (F.room < K.need * 1.1 || F.bad > (K.bad ?? 0.3) || F.no > 0.15) return null;
      G.F = F;
      G.a = a;
      return G;
    }
    const N = 21,
      ext = R * 1.5,
      gnd = new Float32Array(N * N),
      c = new Float32Array(N * N),
      ok = new Float32Array(N * N),
      at = (i) => ((i / (N - 1)) * 2 - 1) * ext;
    let sum = 0,
      n = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        gnd[k] = dropAt(q.x + at(i), q.y + 0.4, q.z + at(j));
        ok[k] = Math.min(1, free(q.x + at(i), gnd[k], q.z + at(j)));
      }
    const Q = new Float32Array(N * N);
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
    if (K.plate && sum / n < K.need) return null;
    G.map = { n: N, ext, g: gnd, c, ok };
    return G;
  };
  if (kept)
    for (const [kind, sh, seed, R, x, y, z, nx, ny, nz, d, vx, vz, ao, light, expo, more] of SITES) {
      const K = KINDS[kind],
        G = settle(
          { x, y, z, n: [nx, ny, nz], d, vd: [vx, vz], ao, light, expo },
          kind,
          { ...K, need: K.need * 0.6, bad: 0.45 },
          R,
          seed,
        );
      if (G) {
        G.sh = sh;
        if (more) Object.assign(G.o, more);
        list.push(G);
        meta.push(new Float32Array(nS));
      }
    }
  const kinds = Object.keys(CLAIMS);
  const want = Array.from({ length: o.count }, (_, k) =>
    mix(o.r1, o.r0, (k + hash(k, 3, seed0) / 4294967296) / o.count),
  );
  let fails = 0,
    turnFlank = 0;
  for (let tries = 0; !kept && list.length < o.count && tries < 300; tries++) {
    let q = null,
      bs = 0;
    for (const c of cand) {
      if (c.dead || c.lax) continue;
      let vis = list.length >= o.inView ? 0.3 * (0.3 + sstep(o.maxDist, 8, c.d)) : 0.001;
      for (let s = 0; s < nS; s++) vis += c.seen[s] / (1 + seenBy[s] * 2.5);
      if (vis * c.fit > bs) {
        bs = vis * c.fit;
        q = c;
      }
    }
    if (!q) break;
    q.dead = true;
    const opts = [];
    for (const [n, k] of kinds.entries()) {
      const K = CLAIMS[k];
      if ((K.minD && q.d < K.minD) || (K.over !== undefined && q.over < K.over)) continue;
      let w = (K.w * K.fit(q.n[1], q.room)) / (1 + (used[k] || 0) * 0.5);
      for (let m = 0; m < list.length; m++)
        if (list[m].claim === k) {
          w *= Math.hypot(list[m].p[0] - q.x, list[m].p[2] - q.z) < 10 ? 0.3 : 0.95;
          for (let s = 0; s < nS; s++) w *= 1 - 0.6 * sat(meta[m][s] * q.seen[s] * 6);
        }
      if (w > 0.01) opts.push([w * mix(0.6, 1.4, draw(q, n)), k]);
    }
    opts.sort((a, b) => b[0] - a[0]);
    let G = null;
    for (const [, k] of opts.slice(0, 3)) {
      const K = CLAIMS[k],
        full = clamp(want[list.length], K.r[0], K.r[1]);
      G =
        settle(q, k, K, full, seedOf(q, 0)) ||
        (full > K.r[0] * 1.12 ? settle(q, k, K, Math.max(K.r[0], full * 0.78), seedOf(q, 1)) : null);
      if (G) break;
    }
    if (!G) {
      fails++;
      continue;
    }
    const claim = G.kind,
      C0 = CLAIMS[claim];
    used[claim] = (used[claim] || 0) + 1;
    let order = C0.settleAs;
    if (C0.settleAs.length > 1) {
      if (C0.turns) order = C0.turns[turnFlank++ % C0.turns.length];
      let B = null;
      for (const k of order) {
        if (k === 'tables') {
          B = G;
          B.kind = k;
          break;
        }
        const K = KINDS[k];
        B =
          settle(q, k, { ...K, need: K.need * 0.8, bad: 0.35 }, G.R, G.seed) ||
          settle(q, k, { ...K, need: K.need * 0.7, bad: 0.4 }, G.R * 0.75, G.seed);
        if (B) break;
      }
      if (!B) {
        used[claim]--;
        fails++;
        continue;
      }
      G = B;
    }
    G.claim = claim;
    G.q = q;
    list.push(G);
    meta.push(q.seen);
    for (let s = 0; s < nS; s++) seenBy[s] += q.seen[s];
    for (const c of cand) if (Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z) < G.R + o.r0 * 0.8 + o.gap) c.dead = true;
  }
  const mids = Object.keys(KINDS).filter((k) => KINDS[k].env),
    midUsed = {};
  for (const c of cand) c.dead = list.some((G) => Math.hypot(c.x - G.p[0], c.y - G.p[1], c.z - G.p[2]) < G.R + 1.0);
  for (let tries = 0, got = 0; !kept && got < o.middle && tries < 400; tries++) {
    let q = null,
      bs = 0.02;
    for (const c of cand) {
      if (c.dead) continue;
      let vis = 0;
      for (let s = 0; s < nS; s++) vis += c.wide[s] / (0.3 + seenBy[s] * 3);
      if (vis * c.fit > bs) {
        bs = vis * c.fit;
        q = c;
      }
    }
    if (!q) break;
    q.dead = true;
    const opts = mids
      .map((k, n) => {
        let w = (KINDS[k].w * KINDS[k].fit(q.n[1], q.room * 1.3)) / (1 + (midUsed[k] || 0) * 0.3);
        for (const G of list) if (G.kind === k && Math.hypot(G.p[0] - q.x, G.p[2] - q.z) < 6) w *= 0.3;
        return [w * mix(0.7, 1.3, draw(q, 20 + n)), k];
      })
      .sort((a, b) => b[0] - a[0]);
    const R = mix(o.m1, o.m0, (got + draw(q, 30)) / o.middle);
    let G = null;
    for (const [, k] of opts.slice(0, 2)) {
      const K = KINDS[k];
      if ((G = settle(q, k, { ...K, need: K.need * 0.75, bad: 0.35 }, R, seedOf(q, 2)))) break;
    }
    if (!G) {
      fails++;
      continue;
    }
    G.claim = 'middle';
    G.q = q;
    list.push(G);
    meta.push(q.wide);
    midUsed[G.kind] = (midUsed[G.kind] || 0) + 1;
    got++;
    for (let s = 0; s < nS; s++) seenBy[s] += q.wide[s];
    for (const c of cand) if (Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z) < G.R + 1.5) c.dead = true;
  }
  const took = new Array(SHADES.length).fill(0);
  if (!kept)
    list.forEach((G, i) => {
      let bs = 1e9;
      for (const s of KINDS[G.kind].shades || SHADES.map((_, k) => k)) {
        let sc = took[s] * (KINDS[G.kind].shades ? 0.5 : 0.6) + draw(G.q, 40 + s) * 0.8;
        if (s === 1 && KINDS[G.kind].dense) sc += 1.5;
        for (let m = 0; m < i; m++)
          if (list[m].sh === s) {
            sc += 3 * sstep(12, 4, Math.hypot(list[m].p[0] - G.p[0], list[m].p[2] - G.p[2]));
            for (let v = 0; v < nS; v++) sc += 2 * sat(meta[m][v] * meta[i][v] * 4);
          }
        if (sc < bs) {
          bs = sc;
          G.sh = s;
        }
      }
      took[G.sh]++;
    });
  if (other) {
    const both = outlineGuard(layout, (t) => other(t)?.pos);
    for (let n = list.length - 1; n >= 0; n--) {
      const G = list[n],
        K = KINDS[G.kind];
      if (G.F) {
        if (lower(G.F, both) < K.need * 0.45) {
          list.splice(n, 1);
          meta.splice(n, 1);
        }
      } else {
        const M = G.map,
          at = (i) => ((i / (M.n - 1)) * 2 - 1) * M.ext;
        for (let k = 0; k < M.c.length; k++)
          M.c[k] = Math.max(
            M.g[k],
            Math.min(
              M.c[k],
              M.g[k] + Math.max(0, both(G.p[0] + at(k % M.n), M.g[k], G.p[2] + at(Math.floor(k / M.n)), 0.4)),
            ),
          );
        if (both(G.p[0], G.p[1], G.p[2], 0.4) < 0.35) {
          list.splice(n, 1);
          meta.splice(n, 1);
        }
      }
    }
  }
  XTRA.giants(list, meta, KINDS, lower);
  const more = optAll.bodies
    ? planBodies({ T, D, count, list, meta, nS, clearOf, dropAt, attach: com.attach, ...optAll.bodies })
    : null;
  const stations = optAll.bodies?.stations || [];
  if (stations.length) addCrowns(stations, { list, meta, nS, dropAt, room: optAll.bodies.room });
  let habit = 1;
  for (const G of list) {
    delete G.q;
    if (G.kind === 'antler') G.o.rough = 1;
    else if (G.kind === 'tables') G.o.habit = habit++ % 4;
  }
  if (optAll.bodies?.view)
    for (const G of list) if (KINDS[G.kind].fuse) G.o.seen = optAll.bodies.view(G.p[0], G.p[1] + 0.5, G.p[2], G.R, 30);
  if (CROWD.on && optAll.bodies?.view && optAll.bodies.film) {
    const film = optAll.bodies.film,
      eyes = [];
    for (let i = 0; i < 48; i++) {
      const c = film.cameraAt(((i + 0.5) / 48) * film.DURATION),
        p = c.position,
        t = c.target,
        l = Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]) || 1;
      eyes.push([
        p[0],
        p[1],
        p[2],
        (t[0] - p[0]) / l,
        (t[1] - p[1]) / l,
        (t[2] - p[2]) / l,
        Math.tan((c.fovY * Math.PI) / 360),
      ]);
    }
    for (const G of list) {
      if (!KINDS[G.kind].grow || !G.F) continue;
      const d = optAll.bodies.view(G.p[0], G.p[1] + 0.5, G.p[2], G.R, 30);
      if (d >= CROWD.reach) continue;
      G.o.seen = d;
      G.o.eyes = eyes.filter((e) => Math.hypot(e[0] - G.p[0], e[1] - G.p[1], e[2] - G.p[2]) < 22);
    }
  }
  let total = count;
  for (const G of list) {
    G.col = total;
    total += KINDS[G.kind].parts;
  }
  const planMs = performance.now() - t0,
    pool = getPool();
  const res = await Promise.all(list.map((G) => pool.run(GIANT_WORKER, G)));
  res.forEach((r, i) => {
    if (list[i].o.mid) return;
    pressOut(r, list[i], CL);
    if (r.keep) pressOut(r.keep, list[i], CL);
  });
  const held = res.map((r, i) => (list[i].o.mid ? NONE : r.keep || r));
  const added = res.map((r, i) => ({ G: list[i], r })).filter((b) => b.G.o.mid && !b.G.o.crown);
  const gone = (x, y, z, h = 0) =>
    held.some((r, n) => {
      if (r.f) {
        const p = list[n].p;
        return (
          Math.abs(x - p[0]) < 6 &&
          Math.abs(z - p[2]) < 6 &&
          Math.abs(y - p[1]) < 6 &&
          under(r.f, x, y, z, KINDS[list[n].kind].cut ?? 0.02)
        );
      }
      const D2 = r.discs;
      for (let k = 0; k < D2.length; k += 6) {
        const u = x - D2[k],
          v = z - D2[k + 2],
          d = Math.hypot(u, v),
          top = D2[k + 1] - u * D2[k + 4] - v * D2[k + 5];
        if (d < D2[k + 3] + 0.15 && y < top + 0.3 && (y + h > top - 0.12 || d < 0.3)) return true;
      }
      return false;
    });
  const keep = [],
    fill = held.map(occupied);
  for (let i = 0; i < count; i++) {
    const F = SPECIES[g(i, 'sp')],
      lf = g(i, 'lift');
    const x = g(i, 'x'),
      y = g(i, 'y') - lf,
      z = g(i, 'z'),
      R = g(i, 'R'),
      h = lf + Math.min(g(i, 'hmax'), R * (F.h || 0.6));
    if (gone(x, y, z, h)) continue;
    if (F.form !== 'crust' && R > 0.12) {
      const firm =
        F.form === 'massive' || F.form === 'table' || F.form === 'shelf' || F.form === 'whorl' || F.form === 'column';
      const reach = R * (firm ? 0.8 : 0.45),
        top = Math.max(0.15, h + (firm ? 0.08 : 0)),
        m = R + top;
      if (
        held.some(
          (r, n) =>
            r.i.length &&
            x > r.b[0] - m &&
            y > r.b[1] - m &&
            z > r.b[2] - m &&
            x < r.b[3] + m &&
            y < r.b[4] + m &&
            z < r.b[5] + m &&
            meets(fill[n], x, y, z, g(i, 'ax'), g(i, 'ay'), g(i, 'az'), reach, top),
        )
      )
        continue;
    }
    keep.push(i);
  }
  const shift = count - keep.length,
    E = new Float32Array((total - shift) * STRIDE);
  keep.forEach((i, m) => {
    E.set(D.subarray(i * STRIDE, (i + 1) * STRIDE), m * STRIDE);
    E[m * STRIDE + H.id] = m;
  });
  for (const r of res) {
    const Wd = new Uint32Array(r.v);
    for (let i = 7; i < Wd.length; i += 8) Wd[i] -= shift;
  }
  res.forEach((r, i) => {
    const s = list[i].o.crown && stations.find((q) => q.seed === list[i].seed);
    if (s) {
      s.foot = r.foot;
      s.col = list[i].col - shift;
      s.parts = r.nrec;
      s.top = r.b[4];
      s.tris = r.i.length / 3;
    }
  });
  for (const G of list) {
    G.col -= shift;
    for (let m = 0; m < keep.length; m++) {
      const q = m * STRIDE,
        dx = E[q] - G.p[0],
        dz = E[q + 2] - G.p[2],
        d = Math.hypot(dx, dz) || 1;
      if (G.o.mid || !G.F || G.R < 1.5 || d > G.R + 0.8 || Math.abs(E[q + 1] - G.p[1]) > G.R) continue;
      let s = 0;
      while (s < OCC - 1 && E[q + O_O + s * 5 + 3] > 0) s++;
      const r = Math.min(G.R * 0.45, 0.9),
        t = Math.max(0, d - r - 0.4);
      E.set([G.p[0] + (dx / d) * t, E[q + 1] + 0.3, G.p[2] + (dz / d) * t, r, 0.45], q + O_O + s * 5);
    }
    for (let k = 0; k < KINDS[G.kind].parts; k++)
      E.set(
        [
          G.p[0],
          G.p[1],
          G.p[2],
          0,
          1,
          0,
          1,
          0,
          0,
          0,
          0,
          1,
          SP[KINDS[G.kind].sp],
          G.seed,
          30,
          0.05,
          30,
          0,
          1,
          0,
          1,
          0.7,
          1,
          1,
          G.col + k,
        ],
        (G.col + k) * STRIDE,
      );
  }
  const swim = o.fishSafe === false ? null : await fishSafe(D, count, keep);
  if (swim)
    res.forEach((r, n) => {
      if (list[n].kind === 'tables' && list[n].o.swim !== 0) swim.push(...r.colonies);
    });
  com.attach = com.attach.filter((a) => !gone(a.pos[0], a.pos[1], a.pos[2]));
  com.D = E;
  com.count = total - shift;
  const r2 = (v) => +v.toFixed(2);
  const stats = {
    more,
    count: list.length,
    cand: cand.length,
    fails,
    replaced: shift,
    tris: Math.round(res.reduce((s, r) => s + r.i.length / 3, 0)),
    planMs: Math.round(planMs),
    ms: Math.round(performance.now() - t0),
    cpu: Math.round(res.reduce((s, r) => s + r.ms.giant, 0)),
    list: ctx.options?.reefDebug
      ? list.map((G, i) => ({
          kind: G.kind,
          sh: G.sh,
          R: r2(G.R),
          H: r2(res[i].H),
          d: r2(G.d),
          p: G.p.map(r2),
          a: G.a.map(r2),
          view: G.view.map(r2),
          tris: res[i].i.length / 3,
          seen: [...meta[i]].map(r2),
        }))
      : undefined,
  };
  return {
    n: keep.length,
    stats,
    swim,
    added,
    partOf(i) {
      for (let q = 0; q < list.length; q++) {
        const k = i - list[q].col;
        if (res[q].parts && k >= 0 && k < KINDS[list[q].kind].parts)
          return res[q].parts[k] || (res[q].parts[0] >= 20000 ? res[q].parts[0] : 0);
      }
      return 0;
    },
    mark(E) {
      res.forEach((r, i) => {
        const P = r.partSp || r.mixed;
        if (!P) return;
        for (let k = 0; k < r.nrec; k++)
          if (P[k] && SP[P[k]] !== undefined) {
            const b = (list[i].col + k) * STRIDE;
            E[b + H.sp] = SP[P[k]];
            if (k) E[b + H.seed] = list[i].seed + k * 101;
          }
      });
    },
    clears: added.length ? bodyClear(added) : null,
    blocked(x, y, z, R, h) {
      return (
        gone(x, y, z, h) ||
        held.some(
          (r, n) =>
            r.i.length &&
            x > r.b[0] - 0.5 &&
            y > r.b[1] - 0.5 &&
            z > r.b[2] - 0.5 &&
            x < r.b[3] + 0.5 &&
            y < r.b[4] + 0.5 &&
            z < r.b[5] + 0.5 &&
            meets(fill[n], x, y, z, 0, 1, 0, R, h),
        )
      );
    },
    looks(out, LW) {
      res.forEach((r, i) => {
        if (r.looks) out.set(r.looks, list[i].col * LW);
      });
    },
    add(jobs, out, colonies, tint) {
      res.forEach((r, i) => {
        if (!r.i.length) return;
        jobs.push({ k: -1 - i, list: [], cost: 0, giant: r.b, added: !!list[i].o.mid });
        out.push(r);
        if (!list[i].o.mid) for (const c of r.colonies) colonies.push(c);
        for (const t of r.tint) tint.push(t);
      });
    },
    records(recs, TM) {
      const CW = TM.CW || 32;
      list.forEach((G, i) => {
        const K = KINDS[G.kind],
          r = res[i],
          src = new Float32Array(CW),
          one = new Float32Array(24);
        if (!r.nrec) return;
        const vals = { x: G.p[0], y: G.p[1], z: G.p[2], sp: SP[K.sp], seed: G.seed, expo: G.expo, dist: G.d };
        one[15] = K.tip;
        const [du, dv, L] = SHADES[G.sh],
          kk = o.shift ?? 1;
        TM.colonyRecord(src, 0, (k) => vals[k] ?? 0, one, {
          stray: 0,
          jit: 0.02,
          ljit: 0.02,
          gain: 0.9 * (K.gain ?? 1) * L * o.gain * (G.o.gain || 1),
          spread: 0,
          du: 0.02 + du * kk,
          dv: 0.04 + dv * kk,
          tipC: 0.6,
          tipTint: 0,
          accent: 0,
        });
        for (let a = 16; a < 19; a++) src[a] *= 0.94;
        if (CW === 32 && K.tp) {
          src[23] *= K.tp;
          src[19] *= K.grow2;
          src[27] *= K.relief;
        }
        if (r.partSp && !K.crown) return massifRecords(recs, TM, G, r, CW, src, o.gain);
        for (let k = 0; k < K.parts; k++) {
          const b = (G.col + k) * CW,
            s = Math.min(k, r.nrec - 1) * 12;
          if (r.mixed && r.mixed[s / 12]) companionRecord(recs, TM, G, r, s / 12, o.gain);
          else recs.set(src, b);
          recs.set(r.recs.subarray(s, s + 8), b);
          recs.set(r.recs.subarray(s + 8, s + 12), b + 28);
          recs[b + 7] *= K.grow
            ? (0.45 + 0.6 * G.ao) * (0.82 + 0.18 * G.light)
            : (0.7 + 0.35 * G.ao) * (0.9 + 0.1 * G.light);
        }
      });
    },
  };
}
