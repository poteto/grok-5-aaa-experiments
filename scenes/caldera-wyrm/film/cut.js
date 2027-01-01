export const CUTS = { launch: 23.1 };
export const EDIT = {
  crossing: {
    sep: [-1, -1.06],
    orbit: null,
    dy: [-30, -28],
    sx: [0.28, 0.36],
    sy: [-0.06, -0.06],
    holdY: 0.6,
    intent: 'Low beside the eruption: the dragon rows in against the far wall.',
  },
  pass: {
    rel: [106, 112],
    dist: [118, 110],
    dy: [6, 8],
    mm: 56,
    sx: [0, 0.12],
    sy: 0.05,
    follow: 0.9,
    hold: 0.1,
    holdY: 0.6,
    steady: 0.1,
    intent: 'Long lens from just above as it banks,  both wings open against the shaded basin.',
  },
  approach: {
    sep: [-1.15, -1.2],
    mm: 44,
    dist: [100, 94],
    dy: [-24, -20],
    sx: [0.3, 0.36],
    sy: [0.05, -0.05],
    follow: 0.8,
    intent: 'Low front quarter with the eruption beyond: it beats down toward the ledge.',
  },
  holding: { az: [116, 120], mm: 48, dist: [72, 68], dy: [-3, -2], sy: -0.12, sx: 0 },
  launch: { az: [112, 106], dy: [-5, -10], sx: [0.1, 0], frame: 1.05 },
  climb: {
    rel: [70, 78],
    dy: [-22, -22],
    follow: 1,
    sx: [-0.1, 0.05],
    sy: [-0.12, -0.12],
    holdY: 0.5,
    frame: 0.95,
    intent: 'Travelling low ahead of the shoulder,  wings against the sky.',
  },
};

export function recut(SHOTS, BEATS, FLIGHT, edit = EDIT, cuts = CUTS) {
  const old = SHOTS.map((s) => [s.start, s.end]);
  for (const s of SHOTS) {
    const o = edit[s.name];
    if (!o) continue;
    if (o.rel != null || o.az != null || o.sep != null) {
      delete s.rel;
      delete s.az;
      delete s.sep;
      if (o.orbit === undefined && o.sep == null) delete s.orbit;
    }
    for (const k in o) {
      if (o[k] === null) delete s[k];
      else s[k] = o[k];
    }
  }
  SHOTS.forEach((s, i) => {
    const c = cuts[s.name];
    if (c != null && SHOTS[i + 1]) {
      s.end = c;
      SHOTS[i + 1].start = c;
    }
  });
  const near = (x, y) => Math.abs(x - y) < 1e-6;
  for (const b of BEATS) {
    const i = old.findIndex(([s]) => near(s, b.start)),
      j = old.findIndex(([, e]) => near(e, b.end));
    if (i >= 0) b.start = SHOTS[i].start;
    if (j >= 0) b.end = SHOTS[j].end;
    if (b.key !== undefined && (b.key < b.start + 0.2 || b.key > b.end - 0.2))
      b.key = +((b.start + b.end) / 2).toFixed(2);
  }
  return SHOTS;
}

Object.assign(EDIT, {
  touchdown: {
    sm: 0.8,
    lag: 0.08,
    hold: 0.5,
    holdY: 0.45,
    follow: 0.3,
    shake: 0.7,
    frame: 1.15,
    dist: [88, 66],
    sx: [0.14, 0.05],
    sy: [-0.25, -0.15],
    az: [116, 112],
    dy: [-10, -4],
    intent: 'Lower three-quarter front with a slow pan: legs clear of the ridge on the way in.',
  },
});

Object.assign(EDIT, {
  crossing: {
    sep: [-0.85, -1.06],
    orbit: null,
    dist: [125, 108],
    dy: [-33, -29],
    sx: [0, 0.36],
    sy: [-0.06, -0.06],
    follow: 0.8,
    holdY: 0.6,
    intent: 'Low beside the eruption: the dragon drifts across the frame as it rows in.',
  },
  pass: {
    rel: [106, 112],
    dist: [122, 104],
    dy: [6, 8],
    mm: 56,
    sx: [-0.28, 0.08],
    sy: 0.05,
    follow: 0.85,
    hold: 0.1,
    holdY: 0.6,
    steady: 0.1,
    frame: 0.95,
    intent: 'Long lens from just above; it crosses the frame as it banks.',
  },
  approach: {
    sep: [-0.95, -1.3],
    mm: 36,
    dist: [100, 64],
    dy: [-24, -16],
    follow: 0.6,
    sx: [0.05, 0.25],
    sy: [0.05, -0.05],
    hold: 0.2,
    intent: 'It drives down out of the distance toward the lens.',
  },
  climb: {
    follow: 0.8,
    steady: 0.1,
    hold: 0.1,
    holdY: 0.45,
    frame: 0.9,
    mm: 34,
    sx: [0.05, 0.1],
    sy: [-0.08, -0.16],
    intent: 'Ahead of the climb: it flies out of the distance toward the lens.',
    sep: [-1, -1.4],
    dist: [88, 58],
    dy: [-26, -18],
  },
});

Object.assign(EDIT, {
  holding: {
    az: [116, 120],
    mm: 48,
    dist: [54, 51],
    dy: [-3, -2],
    off: [1.5, 0, 0.5],
    sx: -0.08,
    sy: -0.05,
    intent: 'The dragon at rest on the ledge.',
  },
});
