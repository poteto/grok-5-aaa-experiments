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
import * as ascent from './ascent.js';
import * as chasm from './chasm.js';
import * as haul from './haul.js';
import * as surge from './surge.js';
import * as other from './other.js';
import * as scarp from './scarp.js';
export const LAYERS = [
  ['ascent', ascent],
  ['chasm', chasm],
  ['haul', haul],
  ['surge', surge],
  ['other', other],
  ['scarp', scarp],
];

const EPS = 1e-6,
  MIN = 0.4;
export function applyLayers(film, rigs, slots, slotRigs, staged, { makeShot, fovFromMM, keyed }) {
  const active = LAYERS.filter(([, m]) => m.SPANS?.length || Object.keys(m.LOOKS || {}).length);
  if (!active.length) return;
  let L = film.map((S, i) => ({ S, r: rigs[i], i0: i }));
  const cutTo = (e, t0, t1) =>
    Math.abs(e.S.t0 - t0) < EPS && Math.abs(e.S.t1 - t1) < EPS ? e : { ...e, S: keyed({ ...e.S, t0, t1 }, e.r)[0] };
  const look = (e, o) => {
    if (o.exposure === undefined && !o.grade) return e;
    const exposure = o.exposure ?? e.S.exposure,
      grade = o.reset ? { ...o.grade } : { ...e.S.grade, ...o.grade },
      r0 = e.r;
    return { ...e, S: { ...e.S, exposure, grade }, r: (t, tr) => ({ ...r0(t, tr), exposure, grade }) };
  };
  const make = (d, team, j) => {
    const { keep, rig, slot, ...def } = d;
    if (keep) {
      const mid = (d.t0 + d.t1) / 2,
        u =
          (keep === true ? null : L.find((e) => e.S.name === keep)) ||
          L.find((e) => mid >= e.S.t0 && mid < e.S.t1) ||
          L[L.length - 1];
      let e = look(cutTo(u, d.t0, d.t1), d);
      if (d.name || d.tags)
        e = { ...e, S: { ...e.S, ...(d.name ? { name: d.name } : {}), ...(d.tags ? { tags: d.tags } : {}) } };
      if (rig) {
        const r0 = e.r,
          r = (t, tr) => ({ ...r0(t, tr), ...rig(t, tr, r0(t, tr)) });
        e = { ...e, S: keyed({ ...e.S, eye: { ...e.S.eye } }, r)[0], r };
      }
      return { ...e, team, slot };
    }
    const S = { exposure: 1, aperture: 8, shutter: 1 / 60, ...def, team };
    S.fov = def.fov ?? fovFromMM(def.mm || 28);
    S.lensMM = def.mm || 10.125 / Math.tan((S.fov * Math.PI) / 360);
    const base = def.eye && def.aim ? makeShot(S, j) : null;
    const r = rig
      ? (t, tr) => {
          const b = base
            ? base(t, tr)
            : {
                fovY: S.fov,
                shot: j,
                exposure: S.exposure,
                aperture: S.aperture,
                shutter: S.shutter,
                ...(S.grade ? { grade: S.grade } : {}),
              };
          const c = { ...b, ...rig(t, tr, base ? b : null) };
          if (!(c.focusDistance > 0))
            c.focusDistance = Math.hypot(
              c.target[0] - c.position[0],
              c.target[1] - c.position[1],
              c.target[2] - c.position[2],
            );
          return c;
        }
      : base;
    keyed(S, r);
    if (!base) {
      const k0 = S.keys[0],
        k1 = S.keys[S.keys.length - 1];
      S.eye = {
        ref: 'world',
        at: [
          [0, k0.slice(1, 4)],
          [1, k1.slice(1, 4)],
        ],
      };
      S.aim = {
        ref: 'world',
        at: [
          [0, k0.slice(4, 7)],
          [1, k1.slice(4, 7)],
        ],
      };
    }
    return { S, r, i0: j, team, slot };
  };
  for (const [team, m] of active) {
    for (const sp of m.SPANS || []) {
      const a = sp.t0 ?? sp.shots[0].t0,
        b = sp.t1 ?? sp.shots[sp.shots.length - 1].t1;
      const mine = sp.shots.map((d, k) => make(d, team, L.length + k));
      const left = [],
        right = [];
      for (const e of L) {
        if (e.S.t1 <= a + EPS) {
          left.push(e);
          continue;
        }
        if (e.S.t0 >= b - EPS) {
          right.push(e);
          continue;
        }
        if (a - e.S.t0 > EPS) left.push(cutTo(e, e.S.t0, a));
        if (e.S.t1 - b > EPS) right.push(cutTo(e, b, e.S.t1));
      }
      //
      if (
        left.length &&
        left[left.length - 1].S.t1 - left[left.length - 1].S.t0 < MIN &&
        !L.includes(left[left.length - 1])
      )
        mine[0] = cutTo(mine[0], left.pop().S.t0, mine[0].S.t1);
      if (right.length && right[0].S.t1 - right[0].S.t0 < MIN && !L.includes(right[0]))
        mine[mine.length - 1] = cutTo(mine[mine.length - 1], mine[mine.length - 1].S.t0, right.shift().S.t1);
      L = [...left, ...mine, ...right];
    }
    for (const [n, o] of Object.entries(m.LOOKS || {})) L = L.map((e) => (e.S.name === n ? look(e, o) : e));
  }
  film.length = 0;
  rigs.length = 0;
  L.forEach((e, j) => {
    const r0 = e.r;
    film.push(e.S);
    rigs.push(j === e.i0 ? r0 : (t, tr) => ({ ...r0(t, tr), shot: j }));
    e.j = j;
  });
  //
  staged.forEach((G, i) => {
    const ov = (e) => Math.min(e.S.t1, G.t1) - Math.max(e.S.t0, G.t0);
    let best = L.find((e) => e.slot === G.name) || L.find((e) => e.S === slots[i]);
    if (!best) {
      const old = L.find((e) => e.S.eye === slots[i].eye && ov(e) > 0);
      best = L.filter((e) => !e.slot).reduce((p, e) => (!p || ov(e) > ov(p) + EPS ? e : p), null);
      if (old && ov(old) >= ov(best) - EPS) best = old;
    }
    if (best) {
      slots[i] = best.S;
      slotRigs[i] = rigs[best.j];
    }
  });
}
