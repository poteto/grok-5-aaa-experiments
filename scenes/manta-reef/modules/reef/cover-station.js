import { H, STRIDE, O_R, O_C, O_G, O_L, O_O, K as NS, G as NG, COS, SIN } from './corals/site.js';
import { SPECIES } from './corals/species.js';
import { Rng, hash, noise, frameOf, clamp, sstep, mix, TAU } from './corals/util.js';
import { XW, PLAN } from './grown/plan.js';
import { MID } from './cover-heads.js';
import { SKEL } from './material/coral/palette.js';
import { fromU } from './material/coral/stand.js';

export const STATION = {
  on: true,
  r: [0.9, 1.35],
  tall: 0.85,
  most: 1.15,
  plates: 3,
  gap: 1.3,
  lens: 3.2,
  collar: 1.5,
  apart: 1.5,
  halo: 9,
  skin: 'meander',
  tex: 0.75,
  relief: 1.3,
  hue: [0.55, -0.6],
  acc: [0.68, -0.65],
  rim: [0.6, -0.58],
  lum: 0.25,
  rimLum: 0.17,
  rimOcc: 0.85,
  accK: 0.8,
  accW: 1.3,
  quiet: 0.75,
  dim: 0.9,
  lift: 1,
  rimLift: 0.15,
};

export const stationsOf = (cut) =>
  (cut?.events || []).filter(
    (e) => e && e.kind === 'station' && e.pos && e.pos.length >= 3 && [0, 1, 2].every((k) => Number.isFinite(e.pos[k])),
  );

export function planStations(cut, env, o = STATION) {
  const out = [];
  if (!o.on) return out;
  const { T, film, bodies, room, view } = env;
  const gy = (x, z) => T.surfaceAt(x, z).y;
  for (const e of stationsOf(cut)) {
    const [ex, ey, ez] = e.pos;
    if (out.some((s) => Math.hypot(s.x - ex, s.z - ez) < 6)) continue;
    const mean = (x, z, r) => {
      let m = 0;
      for (let k = 0; k < 8; k++) m += gy(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r) / 8;
      return m;
    };
    let x = ex,
      z = ez,
      best = -1e9;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const u = i * 0.25,
          v = j * 0.25,
          d = Math.hypot(u, v);
        if (d > 1.05) continue;
        const g = gy(ex + u, ez + v);
        if (g > ey + 1.5) continue;
        const sc = 0.5 * g + 0.5 * mean(ex + u, ez + v, 0.8) - 0.35 * d;
        if (sc > best) {
          best = sc;
          x = ex + u;
          z = ez + v;
        }
      }
    if (best < -1e8) continue;
    const y = gy(x, z);
    if (!(ey - y < 4)) continue;
    let reach = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      let s = 0.4;
      while (s < 2.4 && gy(x + Math.cos(a) * s, z + Math.sin(a) * s) > y - 0.75) s += 0.1;
      reach += s / 16;
    }
    let R = clamp(reach * 0.95, o.r[0], o.r[1]);
    const n = Math.max(60, Math.round(film.DURATION * 4)),
      t0 = e.t0 ?? (e.t ?? 0) - 3,
      t1 = e.t1 ?? (e.t ?? film.DURATION) + 3;
    let lens = 1e9,
      low = 1e9,
      fx = 0,
      fz = 0,
      wsum = 0;
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * film.DURATION,
        c = film.cameraAt(t),
        p = c.position;
      const dx = x - p[0],
        dy = y + 0.6 - p[1],
        dz = z - p[2],
        d = Math.hypot(dx, dy, dz) || 1;
      lens = Math.min(lens, d);
      let B = [];
      try {
        B = (bodies && bodies(t)) || [];
      } catch {
        B = [];
      }
      for (const b of B)
        if (b && b.pos && b.pos[1] > y && Math.hypot(b.pos[0] - x, b.pos[2] - z) < R + (b.span || 3.6) * 0.5)
          low = Math.min(low, b.pos[1]);
      const qx = c.target[0] - p[0],
        qy = c.target[1] - p[1],
        qz = c.target[2] - p[2],
        ql = Math.hypot(qx, qy, qz) || 1;
      if ((dx * qx + dy * qy + dz * qz) / (d * ql) < 0.7 || d > 30) continue;
      const w = (t >= t0 && t <= t1 ? 4 : 1) / (d * d),
        hl = Math.hypot(dx, dz) || 1;
      fx -= (dx / hl) * w;
      fz -= (dz / hl) * w;
      wsum += w;
    }
    R = Math.min(R, Math.max(o.r[0] * 0.8, lens - o.lens));
    const free = Math.min(room ? room(x, y, z, R * 0.6) : 9, low - o.gap - y);
    const Ht = Math.min(o.most, R * o.tall, free);
    if (Ht < 0.4 || lens < 2.5) continue;
    const seed = 1 + (hash(Math.round(ex * 10), Math.round(ez * 10), 4243) % 999999);
    const face = wsum > 0 ? Math.atan2(fz, fx) : (seed % 628) / 100;
    const d = view ? view(x, y + Ht * 0.5, z, R, 40) : Math.min(lens, 40);
    out.push({
      x,
      y,
      z,
      R,
      H: Ht,
      face,
      turn: seed & 1 ? 1 : -1,
      d,
      seed,
      foot: null,
      col: -1,
      parts: 0,
      clone: 480000 + out.length * 10,
    });
  }
  return out;
}

export function addCrowns(stations, env, o = STATION) {
  const { list, meta, nS, dropAt, room } = env;
  for (const s of stations || []) {
    for (let n = list.length - 1; n >= 0; n--) {
      const G = list[n];
      if (
        Math.hypot(G.p[0] - s.x, G.p[2] - s.z) < s.R + (G.o.mid ? G.R + o.collar : G.R * 0.4) &&
        Math.abs(G.p[1] - s.y) < 3
      ) {
        list.splice(n, 1);
        meta.splice(n, 1);
      }
    }
    const N = 25,
      ext = s.R * 1.8,
      g = new Float32Array(N * N),
      c = new Float32Array(N * N),
      ok = new Float32Array(N * N).fill(1),
      at = (i) => ((i / (N - 1)) * 2 - 1) * ext;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          x = s.x + at(i),
          z = s.z + at(j);
        g[k] = dropAt(x, s.y + 0.3, z);
        c[k] = s.y + Math.min(s.H + 0.05, room ? Math.max(0.2, room(x, s.y, z, 0.3)) : 9);
      }
    list.push({
      kind: 'crown',
      R: s.R,
      p: [s.x, s.y, s.z],
      a: [0, 1, 0],
      n: [0, 1, 0],
      d: s.d,
      view: [Math.cos(s.face), Math.sin(s.face)],
      seed: s.seed,
      ao: 1,
      light: 1,
      expo: 0.8,
      sh: 2,
      map: { n: N, ext, g, c, ok },
      o: {
        lk: 1,
        mid: 1,
        swim: 0,
        crown: { R: s.R, H: s.H, face: s.face, turn: s.turn, skin: o.skin, tex: o.tex, relief: o.relief },
      },
    });
    meta.push(new Float32Array(nS));
  }
}

export function offCrown(s, x, z) {
  if (!s.foot) return Math.hypot(x - s.x, z - s.z) - s.R;
  let m = 1e9;
  for (let k = 0; k < s.foot.length; k += 5)
    m = Math.min(m, Math.hypot(x - s.foot[k], z - s.foot[k + 1]) - s.foot[k + 2]);
  return m;
}

export const holds = (stations, x, y, z, r = 0, o = STATION) =>
  (stations || []).some((s) => Math.abs(y - s.y) < 5 && Math.hypot(x - s.x, z - s.z) < s.R + o.collar + o.apart + r);

export function dressStations(stations, D, X, T, o = STATION) {
  const { all, drop, mark, setR, sampleGround, shade, isKept, ground, room, add } = T;
  const st = { n: 0, gone: 0, grown: 0, plates: 0 };
  for (const s of stations || []) {
    st.n++;
    const rng = new Rng(s.seed + 17),
      turn = s.turn,
      pool = [],
      kept = [];
    for (const c of all) {
      if (c.gone || Math.abs(c.y - s.y) > 4) continue;
      const e = offCrown(s, c.x, c.z);
      if (e > o.collar + 0.5) continue;
      const lf = D[c.o + H.lift],
        f = c.F.form;
      if (e < 0.15 + c.R * 0.3 && c.y - lf > s.y - 2.2) {
        drop(c);
        st.gone++;
        pool.push(c);
        continue;
      }
      if (e > o.collar || c.y < s.y - 2.4) continue;
      if (e > 0.9 && f !== 'table') {
        c.station = s;
        c.held = true;
        continue;
      }
      c.station = s;
      if (isKept(c) || f === 'crust' || f === 'shelf' || c.ny < 0.3) {
        c.held = true;
        kept.push(c);
        continue;
      }
      drop(c);
      st.gone++;
      pool.push(c);
    }
    pool.sort((p, q) => q.R - p.R || p.i - q.i);
    const edge = (a) => {
      let d = 0.3;
      while (d < s.R * 2 && offCrown(s, s.x + Math.cos(a) * d, s.z + Math.sin(a) * d) < 0) d += 0.05;
      return d;
    };
    const seatAt = (c, x, y, z, ax, ay, az) => {
      const b = c.o,
        fr = frameOf(ax, ay, az);
      D.set([x, y, z, ax, ay, az, ...fr], b);
      Object.assign(c, { x, y, z, ax, ay, az, nx: ax, ny: ay, nz: az, gone: false, held: false, station: s, roof: 0 });
      D[b + H.lift] = 0;
      D[b + H.nx] = ax;
      D[b + H.ny] = ay;
      D[b + H.nz] = az;
      D[b + H.light] = 1;
      D[b + H.ao] = Math.max(D[b + H.ao], 0.9);
      D[b + H.expo] = 0.8;
      D[b + H.vigor] = 1;
      D[b + H.lx] = fr[1];
      D[b + H.ly] = ay;
      D[b + H.lz] = fr[4];
      D[b + H.fx] = 0;
      D[b + 31] = 0;
      D[b + H.age] = 25;
      for (let k = 0; k < NS; k++) {
        D[b + O_L + k] = 0.95;
        D[b + O_C + k] = 0;
      }
      D.fill(0, b + O_O, b + STRIDE);
      const xo = c.i * XW;
      if (X[xo] < 0) X.set([0.3, D[b], D[b + 1], D[b + 2], 0.4, 0], xo);
      st.gone--;
      add(c);
    };
    const placed = [];
    const PL = [
      [1.5, 1.0, 0.3],
      [2.1, 0.7, -0.1],
      [1.0, 0.6, -0.35],
    ];
    for (const [da, pr, ph] of PL) {
      if (!pool.length || st.plates >= o.plates * st.n) break;
      for (const jit of [0, 0.25, -0.25, 0.45, -0.45]) {
        const a = s.face + turn * (da + jit),
          ca = Math.cos(a),
          sa = Math.sin(a),
          R = pr * clamp(s.R / 1.3, 0.75, 1.1);
        const d0 = edge(a) + 0.2,
          x = s.x + ca * d0,
          z = s.z + sa * d0,
          g = ground(x, z),
          py = clamp(s.y + s.H * ph, g + 0.25, g + 0.9);
        const lift = py - g;
        if (py > s.y + s.H * 0.6 || py < s.y - 1.2) continue;
        if (room(x, g, z, R * 0.7) < lift + 0.25) continue;
        if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < (q.R + R) * 0.75 && Math.abs(q.y - py) < 0.3)) continue;
        const rr = new Float32Array(NS),
          fa = rng.range(0, TAU);
        let a2 = 0;
        for (let k = 0; k < NS; k++) {
          const want = R * (1 + 0.3 * (COS[k] * ca + SIN[k] * sa) + 0.1 * Math.cos(2 * ((k / NS) * TAU - fa)));
          let t = 0.1;
          for (; t < want; t += 0.06) {
            const qx = x + COS[k] * t,
              qz = z + SIN[k] * t;
            if (ground(qx, qz) > py - 0.05 || offCrown(s, qx, qz) < -0.12) break;
          }
          rr[k] = Math.min(t, want);
        }
        for (let it = 0; it < 2 * NS; it++) {
          const k = it % NS,
            j = (k + 1) % NS,
            j2 = (NS - k) % NS;
          rr[j] = Math.min(rr[j], rr[k] * 1.3 + 0.03);
          rr[j2] = Math.min(rr[j2], rr[k] * 1.3 + 0.03);
        }
        for (let k = 0; k < NS; k++) a2 += rr[k] * rr[k];
        if (Math.sqrt(a2 / NS) < R * 0.6) continue;
        const c = pool.shift();
        seatAt(c, x, py, z, 0, 1, 0);
        const b = c.o;
        D[b + H.lift] = lift;
        D[b + H.hmax] = lift + 0.3;
        for (let k = 0; k < NS; k++) {
          D[b + O_R + k] = rr[k];
          for (let j = 0; j < NG; j++) {
            const t = (rr[k] * j) / (NG - 1);
            D[b + O_G + k * NG + j] = clamp(ground(x + COS[k] * t, z + SIN[k] * t) - py, -lift - 0.2, -0.05);
          }
        }
        setR(c);
        mark(c, 'table', s.clone + 3, 0.12, 0, 0.5, 0.2);
        D[b + H.dist] = clamp(s.d * 1.2, 8, 18);
        placed.push(c);
        st.plates++;
        break;
      }
    }
    const spots = [];
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 16 : 14,
        a0 = rng.range(0, 1);
      for (let k = 0; k < n; k++) {
        const a = ((k + a0 + ring * 0.5) / n) * TAU + rng.sym(0.12),
          d = edge(a) + (ring ? 0.6 : 0.0) + rng.range(0, 0.2);
        let rel = a - s.face;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel)) * turn;
        spots.push({ a, rel, ring, x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d });
      }
    }
    for (const q of spots) {
      if (!pool.length) break;
      const { x, z, rel, ring } = q,
        g = ground(x, z);
      if (g < s.y - 2.4 || g > s.y + 0.6) continue;
      if (
        kept.some(
          (c) =>
            c.F.form !== 'crust' &&
            c.F.form !== 'shelf' &&
            Math.hypot(c.x - x, c.z - z) < 0.3 &&
            Math.abs(c.y - g) < 0.8,
        )
      )
        continue;
      const front = Math.abs(rel) < 0.8,
        back = Math.abs(rel) > 2.4;
      const [id, ci, want, cap, r0, hab] = front
        ? rel < -0.2
          ? ['pocillopora', 0, 0.4, 0.38, 0.42, 0.3]
          : ['corymbose', 5, 0.36, 0.35, 0.55, 0.6]
        : back
          ? ['hispid', 4, 0.6, 0.8, 0.6, 0.5]
          : rel > 0
            ? ['corymbose', 1, 0.42, 0.5, 0.6, 0.2]
            : ['staghorn', 2, 0.8, 0.85, 0.8, 0.5];
      let top = s.y + s.H * cap - (ring ? 0.15 : 0);
      for (const p of placed)
        if (p.F.form === 'table' && Math.hypot(p.x - x, p.z - z) < p.R + 0.2) top = Math.min(top, p.y - 0.1);
      const R = r0 * rng.range(0.85, 1.15);
      const gx = (ground(x + 0.3, z) - ground(x - 0.3, z)) / 0.6,
        gz = (ground(x, z + 0.3) - ground(x, z - 0.3)) / 0.6,
        sl = Math.hypot(gx, gz);
      if (sl > 5) continue;
      const tl = 0.5 / Math.max(1, sl);
      let ax = -gx * tl,
        ay = 1,
        az = -gz * tl;
      const l = Math.hypot(ax, ay, az);
      ax /= l;
      ay /= l;
      az /= l;
      const h = Math.min(room(x, g, z, R * 0.6), want * rng.range(0.9, 1.15), Math.max(0.2, top - g));
      if (h < 0.15) continue;
      const c = pool.shift();
      seatAt(c, x, g - 0.03, z, ax, ay, az);
      const b = c.o,
        ph = rng.range(0, 50);
      for (let k = 0; k < NS; k++) {
        D[b + O_R + k] = R * (1 + 0.15 * noise(COS[k] * 1.3 + ph, SIN[k] * 1.3, 4));
        D[b + O_C + k] = 0.01;
        sampleGround(c, k);
      }
      setR(c);
      const antler = id !== 'corymbose',
        far = s.d > 9.5;
      mark(c, id, s.clone + ci, h, antler && far ? MID : 0, hab, 0.1);
      D[b + H.hmax] = h;
      D[b + H.dist] = antler ? (far ? 9.7 : clamp(s.d * 1.2, 7.5, 9.3)) : clamp(s.d * 1.2, 7.5, 16);
      X[c.i * XW + PLAN.fuse] = 1;
      placed.push(c);
      st.grown++;
    }
    shade({ x: s.x, y: s.y, z: s.z, ax: 0, ay: 1, az: 0, R: s.R * 0.8 }, s.H, 0.8);
  }
  return st;
}

const lum = (c) => Math.max(1e-4, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
const get = (R, o) => [0, 1, 2].map((a) => SKEL[a] * Math.exp(-R[o + a]));
const put = (R, o, c) => {
  for (let a = 0; a < 3; a++) R[o + a] = -Math.log(clamp(c[a] / SKEL[a], 0.008, 0.95));
};
const uv = (c) => [
  Math.log2(Math.max(1e-4, c[0]) / Math.max(1e-4, c[1])),
  Math.log2(Math.max(1e-4, c[2]) / Math.max(1e-4, c[1])),
];
const COLLAR = [
  [0.05, 0.05, 1.05],
  [0.0, 0.0, 1.0],
  [-0.1, -0.05, 1.1],
  [-0.1, 0.08, 1.1],
  [-0.05, 0.05, 0.95],
  [-0.04, 0.0, 1.0],
];

export function paintStations(stations, recs, morph, D, n, count0, count, o = STATION) {
  if (!stations || !stations.length) return;
  for (let i = 0; i < count; i++) {
    const r = i * 32;
    if (!(recs[r + 9] > 0) || !(recs[r + 3] > 0)) continue;
    const b = i * STRIDE,
      cl = D[b + H.clone];
    for (const s of stations) {
      const x = recs[r],
        y = recs[r + 1],
        z = recs[r + 2],
        d = Math.hypot(x - s.x, (y - s.y) * 0.7, z - s.z);
      if (d > o.halo + s.R) continue;
      const body = get(recs, r + 8),
        acc = get(recs, r + 12),
        tip = [recs[r + 16], recs[r + 17], recs[r + 18]];
      const [u0, v0] = uv(body),
        [au, av] = uv(acc),
        L0 = lum(body),
        La = lum(acc) / L0,
        Lt = lum(tip) / L0;
      const set = (u, v, L, A, K, tipC, keep = 0.8) => {
        put(recs, r + 8, fromU(u, v, L));
        put(recs, r + 12, fromU(A[0], A[1], L * K));
        put(recs, r + 20, fromU(mix(0.62, u, keep), mix(-0.68, v, keep), L));
        recs.set(tipC, r + 16);
      };
      if (i >= s.col && i < s.col + s.parts) {
        const j = 1 + 0.04 * Math.sin(i * 2.4);
        set(o.hue[0], o.hue[1], o.lum * j, o.acc, o.accK, fromU(o.hue[0] * 0.7, o.hue[1] * 0.8, o.lum * 1.2));
        recs[r + 15] = o.accW;
        morph[i * 4] = 1;
        morph[i * 4 + 1] = 0;
        morph[i * 4 + 2] = 0.15;
        morph[i * 4 + 3] = o.lift;
        break;
      }
      const form = SPECIES[D[b + H.sp]].form,
        mine = i < n && cl >= s.clone && cl < s.clone + 10;
      const own = mine
        ? 1
        : i >= n && i < count0
          ? 0.6 * sstep(s.R + o.collar + 1.5, s.R + o.collar, d)
          : 0.75 * sstep(s.R + o.collar + 0.6, s.R + o.collar - 0.4, d);
      const [du, dv, kl] = COLLAR[mine ? (cl - s.clone) % 6 : 1],
        jit = ((hash(D[b + H.seed], 5, 9) & 255) / 255 - 0.5) * 0.08;
      let u = mix(u0, o.rim[0] + du, own),
        v = mix(v0, o.rim[1] + dv, own),
        L = mix(L0, o.rimLum * kl * (1 + jit), own);
      const q = (1 - own) * sstep(o.halo + s.R, s.R + o.collar + 2, d);
      const kc = mix(1, o.quiet, q);
      u *= kc;
      v *= kc;
      L *= mix(1, o.dim, q);
      const [tu, tv] = uv(tip),
        plate = form === 'table' || form === 'shelf';
      set(
        u,
        v,
        L,
        [mix(au, u + 0.05, own) * kc, mix(av, v, own) * kc],
        La,
        fromU(
          mix(tu, u * 0.8, own) * mix(1, kc, 0.7),
          mix(tv, v * 0.85, own) * mix(1, kc, 0.7),
          mix(
            lum(tip) * mix(1, o.dim, q),
            Math.min(0.3, L * (plate ? Math.min(Lt, 1.15) : clamp(Lt, 1.15, 1.45))),
            own,
          ),
        ),
        0.7,
      );
      recs[r + 7] *= mix(1, o.rimOcc, own);
      morph[i * 4 + 2] = mix(morph[i * 4 + 2] - 0.12 * q, 0.1, own);
      morph[i * 4 + 3] = o.rimLift * own;
      break;
    }
  }
}
