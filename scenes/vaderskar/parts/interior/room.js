export const SHELL = { origin: [73.31, 4.73, 62.89], rotY: -2.4238, floor: 0.2, wall: 0.2 };

const hw = 3.65,
  hl = 4.46,
  eave = 1.95,
  ceil = 3.4,
  fh = 1.6;
const run = hw - fh,
  rise = ceil - eave,
  k = rise / run,
  slopeLen = Math.hypot(run, rise);

export const ROOM = {
  hw,
  hl,
  eave,
  ceil,
  fh,
  k,
  slopeLen,
  wall: 0.2,
  glassDepth: 0.14,
  windows: [
    { id: 'east', wall: 'east', c: 0, w: 2.4, y0: 1.1, y1: 1.92, casements: 4, cols: 2, rows: 3 },
    { id: 'north', wall: 'north', c: -0.15, w: 1.76, y0: 1.1, y1: 1.84, casements: 3, cols: 2, rows: 2 },
    { id: 'south', wall: 'south', c: -0.15, w: 1.76, y0: 1.1, y1: 1.84, casements: 3, cols: 2, rows: 2 },
  ],
  door: { id: 'inner', wall: 'west', c: 0, w: 1.24, y0: 0, y1: 1.82, open: true },
  beam: { z: -0.2, y0: 1.92, h: 0.24, t: 0.16, postX: 0.78, post: 0.13, strutX: [1.58, 2.65], strut: 0.15 },
  pews: { front: -0.85, back: 4.4, aisle: 0.78, rows: 6, backH: 0.95, seatH: 0.45 },
  altar: { x: 0, z: -3.75, w: 1.5, d: 0.62, h: 1.0 },
  dais: { hw: 1.0, z0: -4.46, z1: -3.4, h: 0.12 },
  hymn: [
    { x: -2.28, y: 1.95 },
    { x: 2.28, y: 1.95 },
  ],
  organ: { x: 2.02, z: -4.05, w: 1.28, d: 0.55, h: 1.0 },
  porch: { hw: 1.3, z0: 4.66, z1: 8.52, ridge: 2.88, k: 0.842, door: { c: 0, w: 0.98, y0: 0.04, y1: 1.7 } },
  folkEast: { hw: 1.25, y0: 1.92 },
  folkWest: { y0: 1.9 },
};

export const ceilAt = (x) => Math.min(ceil, eave + (hw - Math.abs(x)) * k);

const S = (id, owner, o, u, v, n, w, h, extra = {}) => ({
  id,
  owner,
  o,
  u,
  v,
  n,
  w,
  h,
  outline: [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ],
  holes: [],
  ...extra,
});
const cs = run / slopeLen,
  sn = rise / slopeLen;
const gable = (yTop, yBot) => {
  const half = (y) => (y <= eave ? hw : Math.max(fh, hw - (y - eave) / k));
  const pts = [];
  const P = (x, y) => pts.push([+(x + hw).toFixed(4), +(yTop - y).toFixed(4)]);
  P(-half(yTop), yTop);
  P(half(yTop), yTop);
  if (yTop > eave && yBot < eave) P(hw, eave);
  P(half(yBot), yBot);
  P(-half(yBot), yBot);
  if (yTop > eave && yBot < eave) P(-hw, eave);
  return pts;
};
const hole = (c, w, y0, y1, yTop) => [c - w / 2, yTop - y1, c + w / 2, yTop - y0];
function makeSurfaces() {
  const [wE, wN, wS] = ROOM.windows,
    D = ROOM.door,
    FE = ROOM.folkEast,
    FW = ROOM.folkWest;
  return [
    S('ceil_n', 'folk', [-fh, ceil, hl], [0, 0, -1], [-cs, -sn, 0], [sn, -cs, 0], 2 * hl, slopeLen),
    S('ceil_s', 'folk', [fh, ceil, -hl], [0, 0, 1], [cs, -sn, 0], [-sn, -cs, 0], 2 * hl, slopeLen),
    S('east_folk', 'folk', [-FE.hw, ceil, -hl], [1, 0, 0], [0, -1, 0], [0, 0, 1], 2 * FE.hw, ceil - FE.y0),
    S('west_folk', 'folk', [hw, ceil, hl], [-1, 0, 0], [0, -1, 0], [0, 0, -1], 2 * hw, ceil - FW.y0, {
      outline: gable(ceil, FW.y0),
    }),
    S('beam_paint', 'folk', null, null, null, null, 2 * hw, 1.3),
    S('wall_n', 'panels', [-hw, eave, hl], [0, 0, -1], [0, -1, 0], [1, 0, 0], 2 * hl, eave, {
      holes: [hole(hl - wN.c, wN.w, wN.y0, wN.y1, eave)],
    }),
    S('wall_s', 'panels', [hw, eave, -hl], [0, 0, 1], [0, -1, 0], [-1, 0, 0], 2 * hl, eave, {
      holes: [hole(wS.c + hl, wS.w, wS.y0, wS.y1, eave)],
    }),
    S('wall_e', 'panels', [-hw, ceil, -hl], [1, 0, 0], [0, -1, 0], [0, 0, 1], 2 * hw, ceil, {
      outline: gable(ceil, 0),
      holes: [hole(hw, wE.w, wE.y0, wE.y1, ceil), hole(hw, 2 * FE.hw, FE.y0, ceil, ceil)],
    }),
    S('wall_w', 'panels', [hw, FW.y0, hl], [-1, 0, 0], [0, -1, 0], [0, 0, -1], 2 * hw, FW.y0, {
      holes: [hole(hw, D.w, D.y0, D.y1, FW.y0)],
    }),
  ];
}
export const SURFACES = makeSurfaces();

export function setWindows(over = {}) {
  for (const w of ROOM.windows)
    if (over[w.id])
      for (const key of ['c', 'w', 'y0', 'y1', 'casements', 'cols', 'rows'])
        if (over[w.id][key] !== undefined) w[key] = over[w.id][key];
  const e = ROOM.windows[0];
  if (over.east) {
    ROOM.folkEast.y0 = e.y1;
    ROOM.folkEast.hw = Math.min(fh, Math.max(1.25, e.w / 2 + 0.05));
  }
  makeSurfaces().forEach((n, i) => Object.assign(SURFACES[i], n));
  return ROOM.windows;
}

export function fromShell(list) {
  const out = {};
  for (const b of list || []) {
    const [x0, y0, z0] = b.min,
      [x1, y1, z1] = b.max,
      side = Math.abs(x1 - x0) < Math.abs(z1 - z0);
    const id = ['east', 'north', 'south'].includes(b.id) ? b.id : side ? (x0 > 0 ? 'south' : 'north') : 'east';
    out[id] = {
      c: side ? (z0 + z1) / 2 : (x0 + x1) / 2,
      w: side ? z1 - z0 : x1 - x0,
      y0: y0 - SHELL.floor,
      y1: y1 - SHELL.floor,
    };
  }
  return out;
}

export const SHELL_V7_WINDOWS = {
  north: { c: -0.466, w: 1.584, y0: 1.084, y1: 1.864 },
  south: { c: -0.466, w: 1.584, y0: 1.084, y1: 1.864 },
};
export const surface = (id) => SURFACES.find((s) => s.id === id);

export const onSurface = (s, a, b) => [0, 1, 2].map((i) => s.o[i] + s.u[i] * a + s.v[i] * b);

const C_ = Math.cos(SHELL.rotY),
  S_ = Math.sin(SHELL.rotY);
export const toWorld = ([x, y, z]) => [
  SHELL.origin[0] + C_ * x + S_ * z,
  SHELL.origin[1] + SHELL.floor + y,
  SHELL.origin[2] - S_ * x + C_ * z,
];
export const toRoom = ([X, Y, Z]) => {
  const x = X - SHELL.origin[0],
    z = Z - SHELL.origin[2];
  return [C_ * x - S_ * z, Y - SHELL.origin[1] - SHELL.floor, S_ * x + C_ * z];
};
export const dirToRoom = ([x, y, z]) => [C_ * x - S_ * z, y, S_ * x + C_ * z];
export const dirToWorld = ([x, y, z]) => [C_ * x + S_ * z, y, -S_ * x + C_ * z];
export const camToWorld = (c) => ({ ...c, position: toWorld(c.position), target: toWorld(c.target) });

export const SUN = dirToRoom([-0.7494, 0.6157, 0.2435]);
