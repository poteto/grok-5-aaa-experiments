import { buildSchool, BHZ, CH } from './draw/school-sculpt.js';
import { rideTracks } from './ride.js';
import { findCourse } from './course.js';
import { clearMantas } from './clear.js';

const TAU = Math.PI * 2,
  wr = (x) => x - TAU * Math.round(x / TAU),
  cl = (x, a, b) => (x < a ? a : x > b ? b : x);

export function withFallback(S, list, T) {
  if (!T) return list;
  const out = list.slice();
  S.SHOTS.forEach((sh, s) => {
    if (sh.served && !list.some((G) => G.shot === s))
      out.push({
        ...T,
        id: 's' + (s + 1),
        shot: s,
        keys: findCourse({ ...S, field: S.fieldOf(s) }, s, { tries: 300, ...(T.find || {}) }).keys,
      });
  });
  return out;
}

function shim(S) {
  const W = S.world,
    T = 36,
    BH = 4,
    NB = T * BH + 1,
    nb = W.bodiesAt(0).length,
    bodies = [];
  for (let b = 0; b < nb; b++) {
    const P = new Float32Array(NB * 3),
      V = new Float32Array(NB * 3),
      F = new Float32Array(NB * 3);
    for (let i = 0; i < NB; i++) {
      const m = W.bodiesAt(i / BH)[b];
      P.set(m.pos, i * 3);
      F.set(m.fwd, i * 3);
    }
    for (let i = 0; i < NB; i++) {
      const a = Math.max(0, i - 1),
        c = Math.min(NB - 1, i + 1);
      for (let e = 0; e < 3; e++) V[i * 3 + e] = ((P[c * 3 + e] - P[a * 3 + e]) * BH) / (c - a);
    }
    bodies.push({ P, V, F, span: W.bodiesAt(0)[b].span });
  }
  const free = (x, y, z) => Math.min(S.sdf(x, y, z), Math.max(y - S.top(x, z) + 0.2, S.sdf(x, y, z) - 0.6));
  return { T, BH, NB, bodies, free, face: Math.atan2(S.field.axis[0], S.field.axis[1]) };
}

export function buildSchools(S0, list, viewOf, over = {}) {
  const W = shim(S0),
    out = [];
  list.forEach((G, gi0) => {
    const gi = G.shot;
    const S = { ...S0, field: S0.fieldOf(G.shot) };
    if (G.find && !G.pts && !G.scr && !G.keys)
      G = { ...G, keys: findCourse(S, G.shot, { tries: 400, ...G.find }).keys };
    const sh = S.SHOTS[G.shot],
      v = S.world.held(G.shot);
    let keys = G.keys;
    if (G.pts) keys = G.pts.map((p, i) => [sh.t0 + (sh.len * i) / (G.pts.length - 1), p.slice()]);
    if (G.scr)
      keys = G.scr.map((q, i) => {
        const t = q[3] ?? sh.t0 + (sh.len * i) / (G.scr.length - 1);
        const p = S.world.unproject(viewOf(S.camera(Math.min(sh.t1 - 0.01, Math.max(sh.t0, t)))), q[0], q[1], q[2]);
        p[1] = Math.max(p[1], S.top(p[0], p[2]) + (G.above ?? 0.9));
        const need = G.need ?? 0.8;
        for (let j = 0; j < 20; j++) {
          const f = S.sdf(...p);
          if (f >= need) break;
          const e = 0.6,
            gr = [
              S.sdf(p[0] + e, p[1], p[2]) - S.sdf(p[0] - e, p[1], p[2]),
              S.sdf(p[0], p[1] + e, p[2]) - S.sdf(p[0], p[1] - e, p[2]),
              S.sdf(p[0], p[1], p[2] + e) - S.sdf(p[0], p[1], p[2] - e),
            ],
            l = Math.hypot(...gr) || 1;
          for (let c = 0; c < 3; c++) p[c] += (gr[c] / l) * Math.min(0.4, need - f);
        }
        return [t, p];
      });
    const right = Math.atan2(v.r[0], v.r[2]),
      axis = Math.atan2(S.field.axis[0], S.field.axis[1]);
    const spec = {
      seed: 11 + gi * 7,
      bend: 0,
      give: 0.6,
      spread: 0.14,
      pmax: 0.18,
      ...G,
      keys,
      at: G.at || keys[0][1],
      t: (sh.t0 + sh.t1) / 2,
      forms: G.forms || [[G.sp, 1]],
      axis: G.axis ?? right + (G.lay || 0),
    };
    const a0 = keys[0][1],
      a1 = keys[keys.length - 1][1],
      mid = keys[keys.length >> 1][1],
      course = Math.atan2(a1[0] - a0[0], a1[2] - a0[2]);
    const sight = Math.atan2(mid[0] - v.p[0], mid[2] - v.p[2]),
      want = G.face !== undefined ? axis + G.face : course;
    let sq = sight + Math.PI / 2;
    if (Math.abs(wr(want - sq)) > Math.PI / 2) sq -= Math.PI;
    const most = G.most ?? 0.45;
    let along = axis;
    if (Math.abs(wr(sq - along)) > Math.PI / 2) along += Math.PI;
    const offAx = G.offAxis ?? 0.75;
    spec.face = along + cl(wr(sq + cl(wr(course - sq), -most, most) - along), -offAx, offAx);
    if (G.axis === undefined && G.lay === undefined) spec.axis = sq + 0.4 * wr(spec.face - sq);
    const g = buildSchool(W, spec, { roll: 1, part: 1, vary: G.vary ?? 1 });
    const home = Array.from(g.at((sh.t0 + sh.t1) / 2));
    const ax = S.field.axis,
      a = S.world.toPx(v, home),
      b = S.world.toPx(v, [home[0] + ax[0], home[1], home[2] + ax[1]]);
    const qm = Math.round(spec.t * BHZ),
      r0 = g.D[qm * CH + 3];
    let ref = 0;
    for (let i = 0; i < g.n; i++) ref += wr(g.D[(i * g.K + qm) * CH + 3] - r0) / g.n;
    ref += r0;
    if (G.shape !== 'cloud')
      for (let i = 0; i < g.n; i++) {
        const k0 = (i * g.K + qm) * CH;
        const j = wr(g.D[k0 + 3] - ref);
        for (let q = 0; q < g.K; q++) {
          const e = (i * g.K + q) * CH;
          g.D[e + 3] = spec.face + Math.max(-0.45, Math.min(0.45, j)) + 0.06 * Math.sin((q / BHZ) * 0.8 + i);
        }
      }
    for (let e = 0; e < g.D.length; e += CH) {
      g.D[e + 4] = cl(g.D[e + 4], -0.2, 0.2);
      g.D[e + 7] = cl(g.D[e + 7], 0, 1);
    }
    const r = rideTracks(
      S.field,
      g,
      {
        t0: sh.t0,
        t1: sh.t1,
        home,
        amp: S.amp ?? 1,
        pxPerM: Math.hypot(a[0] - b[0], a[1] - b[1]),
        seed: 5 + gi,
        via: G.via,
        free: S.sdf,
        eye: v.p,
      },
      { ...over, ...(G.ride || {}) },
    );
    out.push({
      face: spec.face,
      G,
      g,
      on: { ...g, D: r.D, PH: r.PH },
      rel: r.rel,
      home,
      travel: r.travel,
      rate: r.rate,
      crab: Math.abs(wr(spec.face - course)),
    });
    if (!G.find) clearMantas(S, out[out.length - 1]);
  });
  return out;
}
