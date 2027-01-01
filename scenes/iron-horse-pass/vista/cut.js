//
//
//
//
import { EDIT } from './edit.js';
import { applyLayers } from './rc/layers.js';

export function cutFilm(staged, stagedRigs, { makeShot, fovFromMM, looks = {}, last, end }) {
  const film = [],
    rigs = [],
    slots = [],
    slotRigs = [];
  const keyed = (A, r) => {
    A.keys = [];
    const n = Math.ceil((A.t1 - A.t0) / 0.5);
    for (let k = 0; k <= n; k++) {
      const t = A.t0 + ((A.t1 - A.t0) * k) / n,
        c = r(t);
      A.keys.push([t, ...c.position, ...c.target]);
    }
    return [A, r];
  };
  const build = (e, i) => {
    const { replace, before, ...d } = e,
      { exposure, grade, reset, ...rest } = looks[d.name] || {};
    const S = { ...d, fov: fovFromMM(d.mm), lensMM: d.mm };
    if (exposure !== undefined) S.exposure = exposure;
    S.grade = reset ? { ...grade } : { ...S.grade, ...grade };
    if (Object.keys(rest).length) S.look = rest;
    const r = makeShot(S, i),
      rig = S.look ? (t, tr) => ({ ...r(t, tr), look: S.look }) : r;
    return keyed(S, rig);
  };
  //
  const trim = (S, r, { t0 = S.t0, t1 = S.t1 }, i) => {
    const A = { ...S, t0, t1 },
      m = S.move || [],
      baked = (a) => a?.ref === 'world' && Array.isArray(a.at?.[0]);
    let rig = r;
    if ((t0 < S.t0 || t1 > S.t1) && baked(S.eye) && baked(S.aim) && !S.aim.frame && m[0] === 1 && m[1] === 1) {
      const d = S.t1 - S.t0,
        re = (a) => ({ ...a, at: a.at.map(([u, v]) => [(S.t0 + u * d - t0) / (t1 - t0), v]) });
      const q = makeShot({ ...A, eye: re(S.eye), aim: re(S.aim) }, i);
      rig = S.look ? (t, tr) => ({ ...q(t, tr), look: S.look }) : q;
    }
    return keyed(A, rig);
  };
  staged.forEach((S, i) => {
    for (const e of EDIT)
      if (e.before === S.name) {
        const [A, r] = build(e, film.length);
        film.push(A);
        rigs.push(r);
      }
    const e = EDIT.find((e) => e.replace === S.name),
      c = EDIT.find((e) => e.trim === S.name),
      j = film.length;
    let A = S,
      r = stagedRigs[i];
    if (e) [A, r] = build(e, j);
    else {
      if (c) [A, r] = trim(S, r, c, j);
      if (j !== i) {
        const r0 = r;
        r = (t, tr) => ({ ...r0(t, tr), shot: j });
      }
    }
    film.push(A);
    rigs.push(r);
    slots.push(A);
    slotRigs.push(r);
  });
  applyLayers(film, rigs, slots, slotRigs, staged, { makeShot, fovFromMM, keyed });
  const view = (L, R, nominal) => {
    const filmIndex = (t) => {
      let i = 0;
      while (i < L.length - 1 && t >= L[i].t1) i++;
      return i;
    };
    const cl = (t) => Math.min(end, Math.max(0, +t || 0));
    return {
      FILM_SHOTS: L,
      FILM_CUTS: L.slice(1).map((s) => s.t0),
      filmIndex,
      rigs: R,
      filmCamera: (t, train) => {
        t = cl(t);
        return R[filmIndex(t)](t, train || last());
      },
      shotCamera: (t, train) => (train?.vehicles ? R[filmIndex(cl(t))](cl(t), train) : nominal.shotCamera(t, train)),
      shotCameraAt: (i, t, train) =>
        train?.vehicles ? R[Math.min(R.length - 1, Math.max(0, i | 0))](t, train) : nominal.shotCameraAt(i, t, train),
    };
  };
  return {
    film,
    rigs,
    views: (nominal) => ({ stage: view(staged, stagedRigs, nominal), slots: view(slots, slotRigs, nominal) }),
  };
}
