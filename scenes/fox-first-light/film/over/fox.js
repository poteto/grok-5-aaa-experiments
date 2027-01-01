const K = 1;

const ALT_LEAP = false;

export function apply(L) {
  const M = L.meta,
    D = M.direct,
    E = M.edit,
    R = L.remaster;
  if (!D?.hunt || !E?.listen || !E?.catch || !R?.fit || K <= 0) return;
  const blend = (o, p) => {
    for (const k in p) o[k] = typeof p[k] === 'number' && typeof o[k] === 'number' ? o[k] + (p[k] - o[k]) * K : p[k];
    return o;
  };
  blend(D.establish, { truck: 1.3 });
  blend(D.stalk, { w: 4.9, eye: 0.85, feet: 0.23, follow: 0.65 });
  Object.assign(D.stalk, { lag: 0.5, shift: 0.03 });
  blend(D.hunt, { bearing: -26, dist: 2.8, eye: 0.32, feet: 0.12, pan: 0.35, lead: 0.6, settle: 0.6 });
  Object.assign(D.hunt, { w: R.fit(D.hunt.dist, D.hunt.eye, D.hunt.feet, 20.2 - 0.3 * K), level: true, rise: false });
  blend(D.exit, { dist: 4.9, w: 5.75, feet: 0.3, x: 0.4, dolly: 1.5, ease: 0.1 });
  blend(E, { before: -0.6, after: 0.85 });
  blend(E.listen, { eye: 0.78, feet: 0.2, x: 0.4, w: 2.5, truck: 0.15, ease: 0.3 });
  E.listen.to = { zoom: 0.96 };
  blend(E.catch, { bearing: 9, dist: 10, eye: 0.4, feet: 0.2, w: 1.92, fStop: 4 });
  delete E.catch.x;
  delete E.catch.follow;
  delete E.catch.truck;
  E.catch.calm = { at: 0.62, follow: 0.35, lag: 0.7 };
  E.alt = {
    bearing: -24,
    dist: 5,
    eye: 0.15,
    feet: 0.12,
    w: 2.65,
    pan: 0.45,
    lead: 0.6,
    settle: 0.6,
    fStop: 8,
    level: true,
    rise: false,
    shift: 0.02,
  };
  E.useAlt = ALT_LEAP;
  const H = D.hunt,
    S = D.stalk;
  if (M.cameraEdit) {
    Object.assign((M.cameraEdit.hunt ||= {}), {
      w: H.w,
      wMin: H.w,
      wMax: H.w + 0.3,
      wLeap: H.w,
      eye: H.eye,
      floor: H.feet,
    });
    Object.assign((M.cameraEdit.stalk ||= {}), { w: S.w, eye: S.eye, floor: S.feet });
  }
  for (const id in D) {
    const s = L.shots.find((s) => s.id === id);
    if (s && D[id]?.pivot && R.pose) Object.assign(s, R.pose(D[id]));
  }
  R.refresh?.();
  if (M.remaster)
    Object.assign(M.remaster, { huntCam: R.hunt.c, stalkCam: R.stalk.c, bearing: H.bearing, half: R.hunt.half });
}
