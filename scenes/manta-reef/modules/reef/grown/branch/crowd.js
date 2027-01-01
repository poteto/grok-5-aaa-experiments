import { Rng, clamp, mix, sstep, sat, noise, frameOf, TAU } from '../../corals/util.js';
import { Site, K as NS, G as NG, H, O_R, O_G, O_L, O_C, STRIDE, COS, SIN } from '../../corals/site.js';
import { SPECIES, SP } from '../../corals/species.js';
import { shadeColony } from '../../corals/shade.js';
import { regrow, finish } from '../index.js';
import { Geo } from '../solid/geo.js';
import { growPlate } from '../solid/table.js';
import { plateHabit } from '../../monument/cover-plates.js';
import { HEADS, HERO } from '../../cover-heads.js';

export const CROWD = {
  on: true,
  reach: 17,
  head: [0.55, 0.68],
  table: [0.8, 1.0],
  stag: [0.85, 1.05],
  tall: 0.6,
  seam: 0.7,
  dip: 0.32,
};

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const along = (p, a, s) => [p[0] + a[0] * s, p[1] + a[1] * s, p[2] + a[2] * s];
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function shown(eyes, p, N) {
  let w = 0,
    vx = 0,
    vy = 0,
    vz = 0;
  for (const e of eyes) {
    const dx = p[0] - e[0],
      dy = p[1] - e[1],
      dz = p[2] - e[2],
      f = dx * e[3] + dy * e[4] + dz * e[5];
    if (f < 3 || f > 22) continue;
    const rl = Math.hypot(e[3], e[5]) || 1,
      rx = -e[5] / rl,
      rz = e[3] / rl;
    const sx = Math.abs(dx * rx + dz * rz) / (f * e[6] * 1.78),
      sy = (-dx * rz * e[4] + dy * (rz * e[3] - rx * e[5]) + dz * rx * e[4]) / (f * e[6]);
    if (sx > 1.05 || Math.abs(sy) > 1.1) continue;
    const l = Math.hypot(dx, dy, dz),
      face = -(N[0] * dx + N[1] * dy + N[2] * dz) / l;
    const q =
      (1 - 0.9 * sstep(0.65, 1.0, sx)) *
      (1 - 0.9 * sstep(0.7, 1.0, Math.abs(sy))) *
      sstep(-0.3, 0.4, face) *
      (8 / Math.max(6, l)) ** 1.5;
    w += q;
    vx -= (dx / l) * q;
    vy -= (dy / l) * q;
    vz -= (dz / l) * q;
  }
  return { w, v: w > 0 ? norm([vx, vy, vz]) : [0, 1, 0] };
}

export function planCrowd(S, E, K, o = CROWD) {
  if (!o.on || !S.o.eyes || !S.o.eyes.length) return null;
  const rng = new Rng(S.seed + 6061),
    P = new Float64Array(5),
    cand = [];
  for (let k = 0; k < 160; k++) {
    const a = k * 2.39996,
      t = 0.12 + 0.66 * Math.sqrt((k + 0.5) / 160);
    E.point(a, t, P);
    if (P[3] < 0.15) continue;
    const p = [P[0], P[1], P[2]],
      N = E.normal(a, t),
      s = shown(S.o.eyes, p, N);
    if (s.w > 0.05) cand.push({ p, N, t, th: P[3], room: P[4] - P[3], w: s.w, v: s.v, j: rng.range(0.8, 1.2) });
  }
  if (cand.length < 6) return null;
  const big = E.R > 1.5,
    sc = big ? 1 : 0.8;
  const kinds = K.fuse
    ? big
      ? ['table', 'head', 'stag']
      : ['head', 'table']
    : big
      ? ['head', 'table', 'stag']
      : ['head'];
  const B = [],
    base = 20000 + (S.seed % 2000) * 8;
  for (const kind of kinds) {
    const R = rng.range(o[kind][0], o[kind][1]) * sc;
    let best = null,
      bs = 0;
    for (const c of cand) {
      if (B.some((b) => d3(b.p, c.p) < (b.R + R) * 0.95)) continue;
      let s = c.w * c.j;
      if (kind === 'table') s *= sstep(-0.2, 0.4, c.N[1]) * (0.3 + sstep(-0.5, 0.0, c.v[1]));
      if (kind === 'head') s *= sstep(0.0, 0.6, c.N[1]) * (0.6 + 0.6 * sstep(0.2, 0.7, c.t));
      if (kind === 'stag') s *= sstep(0.1, 0.6, c.N[1]);
      if (s > bs) {
        bs = s;
        best = c;
      }
    }
    if (best && bs > 0.1) B.push({ ...best, kind, R, kin: base + B.length + 1, n: B.length });
  }
  if (!B.length) return null;
  const ph = rng.range(0, 50);
  const at = (x, y, z) => {
    let own = null,
      edge = 9;
    const wob = 0.12 * noise(x * 1.5 + ph, y * 1.5, z * 1.5);
    for (const b of B) {
      const e =
        (b.kind === 'table'
          ? Math.hypot(x - b.p[0], (y - b.p[1]) * 0.7, z - b.p[2])
          : Math.hypot(x - b.p[0], y - b.p[1], z - b.p[2])) -
        b.R +
        wob;
      if (e < edge) {
        edge = e;
        own = b;
      }
    }
    return { b: edge < 0 ? own : null, edge };
  };
  return { B, at, base, o, rng };
}

export function seatIn(C, x, y, z, h, pr) {
  const { b, edge } = C.at(x, y, z),
    o = C.o;
  if (b) {
    if (b.kind === 'head') return edge < -0.25 ? null : { h: h * 0.6, kin: C.base };
    if (b.kind === 'table') return { h: h * 0.6, kin: C.base };
    return {
      sp: 'staghorn',
      h: clamp(Math.max(h, o.tall), 0.4, 0.7) * mix(0.8, 1, sat(-edge / 0.5)),
      R: pr * 1.05,
      arbor: true,
      kin: b.kin,
      dist: 9.7,
    };
  }
  return { h: h * mix(o.seam, 1, sstep(0.0, 0.5, edge)), kin: C.base };
}

function growOne(M, S, res, sp, p, a, r, h, seed, dist, ground, extra) {
  const part = res.recs.length / 12;
  if (part >= res.maxParts) return -1;
  const F = SPECIES[SP[sp]],
    [ax, ay, az] = a,
    fr = frameOf(ax, ay, az),
    D = new Float32Array(STRIDE),
    set = (k, v) => (D[H[k]] = v);
  D.set([...p, ax, ay, az, ...fr]);
  set('sp', SP[sp]);
  set('seed', seed);
  set('age', 30);
  set('R', r);
  set('dist', dist);
  set('light', 1);
  set('expo', 0.8);
  set('ao', 1);
  set('hmax', h * 1.3);
  set('id', S.col + part);
  set('nx', ax);
  set('ny', ay);
  set('nz', az);
  set('vigor', 1);
  set('life', 0.85);
  set('lx', fr[1]);
  set('ly', ay);
  set('lz', fr[4]);
  for (let k = 0; k < NS; k++) {
    const dx = fr[0] * COS[k] + fr[3] * SIN[k],
      dy = fr[1] * COS[k] + fr[4] * SIN[k],
      dz = fr[2] * COS[k] + fr[5] * SIN[k];
    D[O_R + k] = r;
    D[O_L + k] = 0.9;
    D[O_C + k] = 0;
    for (let m = 0; m < NG; m++) {
      const s = (r * m) / (NG - 1);
      D[O_G + k * NG + m] = clamp(ground(p[0] + dx * s, p[1] + dy * s, p[2] + dz * s), -0.3, 0.25);
    }
  }
  const s = new Site(D, 0);
  M.col = S.col + part;
  M.mat = F.pat;
  M.uvs = 1 / F.tile;
  M.canopy = 0;
  M.fade = 0;
  M.extra = 0;
  M.soft = 0;
  const w0 = M.nv;
  const out = regrow(M, s, F, {
    kind: 'reef',
    H: h,
    foot: 0,
    c: p,
    rad: r,
    form: -1,
    habit: 0.3,
    wear: 0.15,
    fuse: 0,
    crown: 0,
    scale: 1,
    a: 0,
    b: 0,
    c2: 0,
    d: 0,
    ...extra,
  });
  if (!out) return -1;
  if (out.shade !== false) shadeColony(M, s, w0);
  finish(M, s, out);
  M.canopy = 0;
  M.extra = 0;
  M.soft = 0;
  M.fade = 0;
  const hh = out.H || h;
  (res.mixed ||= [])[part] = sp;
  res.recs.push(
    ...along(p, a, hh * 0.5),
    Math.hypot(r, r, hh * 0.5),
    ax,
    ay,
    az,
    1,
    ...along(p, a, -(r * 0.7 - hh * 0.6)),
    r * 0.7 + hh * 0.35,
  );
  if (out.look) res.look(part, { ...out.look, gain: 1 });
  return part;
}

export function growCrowd(C, M, S, res, E, K) {
  const { rng, o } = C,
    dist = clamp(S.o.seen || 10, 7, 12);
  for (const b of C.B) {
    if (b.kind === 'head') {
      const hero = HERO[(S.seed + b.n * 3) % HERO.length],
        A = norm([b.N[0], b.N[1] + 0.45, b.N[2]]);
      const sink = Math.min(0.2, b.th * 0.5),
        p = along(b.p, A, -sink),
        cs = Math.max(0.6, A[0] * b.N[0] + A[1] * b.N[1] + A[2] * b.N[2]);
      const h = Math.max(b.R * 0.9, sink + K.h * 0.8);
      const part = growOne(
        M,
        S,
        res,
        HEADS[hero][0],
        p,
        A,
        b.R,
        h,
        S.seed + 71 * (b.n + 1),
        dist,
        (x, y, z) => -E.above(x, y, z) / cs - sink,
        { d: hero + 1 },
      );
      if (part >= 0) res.parts[part] = b.kin;
    } else if (b.kind === 'table') {
      const part = res.recs.length / 12;
      if (part >= res.maxParts) continue;
      let fx = b.N[0] + b.v[0] * 0.8,
        fz = b.N[2] + b.v[2] * 0.8;
      const fl = Math.hypot(fx, fz) || 1;
      fx /= fl;
      fz /= fl;
      const face = Math.atan2(fz, fx),
        R = b.R,
        steep = 1 - sstep(0.4, 0.9, b.N[1]);
      const lean = Math.min(0.5, o.dip * mix(0.6, 1.2, steep) + 0.6 * Math.max(0, -b.v[1]));
      const cx = b.p[0] + fx * R * mix(0.15, 0.5, steep),
        cy = b.p[1] + mix(0.42, 0.25, steep),
        cz = b.p[2] + fz * R * mix(0.15, 0.5, steep);
      const root = along(along(b.p, b.N, -0.2), [fx, 0, fz], -R * 0.3);
      root[1] = Math.min(root[1], cy - 0.35);
      const r = new Rng(S.seed + 913 + b.n),
        hb = plateHabit(r, R, face, 0.7, r.pick([0, 1, 3])),
        ph = r.range(0, 90);
      const mid = (x, z, f) =>
        -(x * fx + z * fz) * lean +
        clamp(hb.lift(x, z, f), -0.12 * R, 0.15 * R) +
        0.03 * R * noise(x * 0.9 + ph, z * 0.9, 1) * (0.4 + f);
      M.col = S.col + part;
      M.canopy = 0;
      M.fade = 0;
      M.extra = 0;
      M.soft = 0;
      growPlate(new Geo(M, null), r, {
        x: cx,
        y: cy,
        z: cz,
        R,
        dist: Math.max(8, dist),
        root,
        foot: clamp(R * 0.3, 0.18, 0.4),
        deep: 0.24 * R,
        texK: 1.3,
        budget: 4500,
        tall: hb.tall,
        tipK: 0.4,
        aoTop: 0.8,
        aoUnder: 0.6,
        lim: (a, m) => {
          const ca = Math.cos(a),
            sa = Math.sin(a),
            lim = R * m * 0.95 * hb.shape(a);
          for (let f = 0.35; f <= 1.001; f += 0.1) {
            const s = lim * f;
            if (E.above(cx + ca * s, cy + mid(ca * s, sa * s, f) + 0.05, cz + sa * s) < -0.1)
              return Math.max(0.5 * R, s);
          }
          return lim;
        },
        mid,
        shade: () => 1,
      });
      M.canopy = 0;
      M.fade = 0;
      M.soft = 0;
      M.extra = 0;
      (res.mixed ||= [])[part] = 'table';
      res.recs.push(cx, cy, cz, R * 1.2, 0, 1, 0, 1, cx, cy - R * 0.7, cz, R * 1.3);
      res.look(part, { gain: 1, tip: 0.9, relief: 1.25, extra: [7.25, 0, 0, 0] });
      res.parts[part] = b.kin;
    }
  }
}
