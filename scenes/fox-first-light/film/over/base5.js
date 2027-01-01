const D = Math.PI / 180;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const fit = (dist, eye, feet, top) => {
  const e0 = -Math.atan2(eye, dist),
    e1 = top * D;
  let ty = 0.2;
  for (let i = 0; i < 12; i++) {
    const p = e0 - Math.atan((2 * feet - 1) * ty);
    ty = Math.tan(e1 - p);
  }
  return +((ty * dist * 32) / 9).toFixed(2);
};
const cam = (pivot, bearing, dist, eye, feet, top, x) => ({
  pivot,
  bearing,
  dist,
  eye,
  w: fit(dist, eye, feet, top),
  feet,
  ...x,
});

export const CAMS = {
  establish: cam([-5.9, -1.2], -11, 13.5, 2.2, 0.11, 21.8, {
    x: 0.55,
    fStop: 11,
    holdAt: 150,
    ease: 0.2,
    truck: 1.8,
    dolly: 0.5,
    lift: 0.1,
  }),
  stalk: {
    pivot: [-2.2, -0.05],
    bearing: 2,
    dist: 13,
    eye: 0.75,
    w: 3.7,
    feet: 0.19,
    follow: 0.8,
    fStop: 4,
    truck: 0.4,
  },
  hunt: cam([-0.9, 0.1], -22, 3.0, 0.27, 0.14, 20.2, { pan: 0.4, lead: 0.4, settle: 0.55, fStop: 5.6, truck: 0.12 }),
  exit: {
    pivot: [-2.8, -1.7],
    bearing: -32,
    dist: 4.6,
    eye: 0.45,
    w: 5.3,
    feet: 0.28,
    x: 0.42,
    fStop: 8,
    holdAt: 60,
    ease: 0.3,
    dolly: 2.0,
    truck: -0.5,
  },
};

export const EDIT = {
  before: -0.5,
  after: 0.95,
  listen: {
    pivot: [-1.63, 0],
    bearing: 8.75,
    dist: 12.97,
    eye: 0.7,
    w: 2.55,
    feet: 0.17,
    x: 0.35,
    fStop: 4.5,
    truck: 0.25,
    to: { zoom: 0.95 },
    ease: 0.5,
  },
  catch: {
    pivot: [-0.42, 0.4],
    bearing: 14.4,
    dist: 12.8,
    eye: 0.65,
    w: 2.05,
    feet: 0.17,
    x: 0.56,
    fStop: 4.5,
    follow: 0.5,
    truck: 0.2,
    ease: 0.5,
  },
};

export const OPEN = { lo: -46, hi: -7, far: 400 };

export function apply(L) {
  const M = L.meta,
    h0 = L.height;
  const view = (q) => {
    const b = q.bearing * D,
      fx = Math.sin(b),
      fz = -Math.cos(b),
      c = [q.pivot[0] - fx * q.dist, q.pivot[1] - fz * q.dist];
    const half = Math.atan(q.w / 2 / q.dist) / D;
    return {
      c,
      fx,
      fz,
      half,
      bearing: q.bearing,
      at: (o, d) => [c[0] + Math.sin((q.bearing + o) * D) * d, c[1] - Math.cos((q.bearing + o) * D) * d],
      polar: (x, z) => {
        const dx = x - c[0],
          dz = z - c[1];
        let a = Math.atan2(dx, -dz) / D - q.bearing;
        a = ((a + 540) % 360) - 180;
        return [Math.hypot(dx, dz), a];
      },
      yaw: (deg) => Math.atan2(fx, -fz) - deg * D,
    };
  };
  const pose = (q) => {
    const v = view(q),
      g = h0(q.pivot[0], q.pivot[1]),
      H = (q.w * 9) / 16,
      ox = -((q.x ?? 0.5) - 0.5) * q.w;
    return {
      position: [v.c[0], g + q.eye, v.c[1]],
      target: [q.pivot[0] - v.fz * ox, g + (0.5 - q.feet) * H, q.pivot[1] + v.fx * ox],
      fovY: (2 * Math.atan(H / 2 / q.dist)) / D,
      fStop: q.fStop,
    };
  };
  for (const id in CAMS) {
    M.direct[id] = { ...CAMS[id] };
    Object.assign(
      L.shots.find((s) => s.id === id),
      pose(CAMS[id]),
    );
  }
  M.edit = JSON.parse(JSON.stringify(EDIT));
  const H = CAMS.hunt,
    S = CAMS.stalk;
  M.cameraEdit.hunt = { w: H.w, wMin: H.w, wMax: H.w + 0.3, wLeap: H.w, eye: H.eye, floor: H.feet, fStop: H.fStop };
  M.cameraEdit.stalk = { w: S.w, eye: S.eye, floor: S.feet, fStop: S.fStop };
  const V = view(H);
  L.height = (x, z) => {
    const h = h0(x, z);
    if (z > -4 || z < -200 || x > 0 || x < -200) return h;
    const [d, o] = V.polar(x, z);
    const w = ss(10, 20, d) * (1 - ss(90, 180, d)) * ss(-50, -30, o) * (1 - ss(6, 18, o));
    if (w <= 0) return h;
    const cap = 0.05 - (d - 10) * 0.12;
    return h > cap ? h + (cap + (h - cap) * 0.3 - h) * w : h;
  };
  const inOpen = (x, z, r = 0) => {
    const [d, o] = V.polar(x, z);
    if (d < 6 || d > OPEN.far) return false;
    const b = o + H.bearing,
      pad = Math.atan(r / d) / D;
    return b > OPEN.lo - pad && b < OPEN.hi + pad;
  };
  const k0 = L.keepClear,
    VF = view({ ...H, bearing: -26, dist: 2.8 });
  const near = (x, z, r = 0) => inOpen(x, z, r) && VF.polar(x, z)[0] < 70;
  L.keepClear = (x, z, r = 0.3, h) => near(x, z, r + 1) || (k0 ? k0(x, z, r, h) : false);
  L.heroes = L.heroes.filter((h) => h.kind === 'massif' || h.owner === 'hero' || !near(h.x, h.z, 1));
  L.clumps = L.clumps.filter((c) => !near(c[0], c[1], 0.5) && !(c[1] > 1 && c[0] > -2));
  L.merge(L.trees, {
    frame: {
      open: 1.0,
      maxOpen: 18,
      shift: -0.3,
      far: 150,
      k: 0.6,
      keepRight: 1,
      mid: [
        [-22, 80, 12, 6, 4.0, 0.1],
        [-15, 105, 8, 4, 2.0, 0.1],
        [-20, 240, 14, 8, 2.4, 0.5],
      ],
    },
    params: { cwLimbTone: 1.3, cwLimb: 1.1, cwShade: 1.0, cwInner: 0.15, cwReach: 2.3 },
  });
  L.merge(M, {
    tune: { 'flcam.bgSharp': 0.45 },
    options: { light: { casters: { cover: 0.7, near: 12, far: 30 }, goboBake: true } },
  });
  L.merge(L.light, {
    k: {
      gobo: 1,
      dapple: 0.5,
      ratio: 2.6,
      rlShade: 0.9,
      rlOpen: 0,
      rlAir: 0.3,
      rlBounce: 0.4,
      rlBeams: 0,
      rlSky: 0.85,
    },
  });
  const R = { view, pose, inOpen, fit, CAMS, OPEN, EDIT: M.edit };
  for (const id in CAMS) R[id] = view(CAMS[id]);
  R.listen = view(EDIT.listen);
  R.catch = view(EDIT.catch);
  M.remaster = { huntCam: V.c, stalkCam: R.stalk.c, bearing: H.bearing, half: V.half, open: OPEN };
  R.refresh = () => {
    for (const id in M.direct) if (M.direct[id]?.pivot) R[id] = view(M.direct[id]);
    for (const id of ['listen', 'catch']) if (M.edit?.[id]?.pivot) R[id] = view(M.edit[id]);
    R.EDIT = M.edit;
  };
  L.remaster = R;
}
