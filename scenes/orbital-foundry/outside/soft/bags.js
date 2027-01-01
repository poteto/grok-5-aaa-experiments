//
//
export const BAGS = {
  //
  //
  cargo: {
    size: [0.7, 0.5, 0.42],
    mass: 90,
    ring: [0.75, -0.8, -0.75],
    round: 0.025,
    pillow: 0.01,
    grid: [15, 11, 15],
    unit: true,
    pad: 0.13,
    quilt: 0.06,
    loft: 0.0,
    give: 0.07,
    strain: 0.07 / 0.42,
    straps: [-0.62, 0.62],
    strapW: 0.05,
    belt: null,
    zip: null,
    //
    cloth: [0.46, 0.33, 0.19],
    cushion: [0.24, 0.23, 0.22],
    web: [0.07, 0.07, 0.075],
    grip: [0.7, 0.3, 0.06],
    trim: [0.16, 0.14, 0.12],
    band: [0.85, 0.55, 0.06],
    label: '247',
    tag: 'EVA',
    grabs: true,
    grab: 0.1,
    //
    //
    //
    handles: [
      {
        face: '+x',
        a: [1, -0.36, -0.62],
        b: [1, 0.36, -0.62],
        rise: 0.05,
        at: [0.398, 0, -0.13],
        axis: [0, 1, 0],
        w: 0.026,
        side: 1,
        hold: true,
        role: 'push',
      },
      {
        face: '-x',
        a: [-1, -0.36, -0.62],
        b: [-1, 0.36, -0.62],
        rise: 0.05,
        at: [-0.398, 0, -0.13],
        axis: [0, 1, 0],
        w: 0.026,
        side: -1,
        hold: true,
        role: 'push',
      },
      {
        face: '+x',
        a: [1, -0.04, 0.8],
        b: [1, 0.68, 0.8],
        rise: 0.05,
        at: [0.398, 0.08, 0.175],
        axis: [0, 1, 0],
        w: 0.026,
        side: 1,
        hold: true,
        role: 'catch',
      },
      {
        face: '-x',
        a: [-1, -0.04, 0.8],
        b: [-1, 0.68, 0.8],
        rise: 0.05,
        at: [-0.398, 0.08, 0.175],
        axis: [0, 1, 0],
        w: 0.026,
        side: -1,
        hold: true,
        role: 'catch',
      },
    ],
    tails: [],
  },
  tool: {
    size: [0.42, 0.3, 0.26],
    mass: 8,
    ring: [0.6, -0.9, 0.6],
    round: 0.06,
    pillow: 0.022,
    grid: [7, 5, 5],
    straps: [-0.5, 0.5],
    strapW: 0.04,
    belt: null,
    zip: 0.55,
    cloth: [0.66, 0.64, 0.6],
    web: [0.42, 0.33, 0.2],
    grip: [0.62, 0.1, 0.06],
    trim: [0.48, 0.46, 0.42],
    label: '08',
    tag: 'TOOL',
    handles: [
      { face: '+y', a: [-0.5, 1, 0], b: [0.5, 1, 0], rise: 0.1, lean: [0, 0, 0.2], w: 0.026, top: true, hold: true },
    ],
    tails: [{ a: [0.5, 0, 1], dir: [0.2, -1, 0.35], len: 0.12, w: 0.03 }],
  },
  hip: {
    size: [0.3, 0.26, 0.16],
    mass: 3,
    round: 0.05,
    pillow: 0.02,
    grid: [5, 5, 4],
    straps: [0],
    strapW: 0.035,
    belt: null,
    zip: 0.6,
    cloth: [0.73, 0.72, 0.68],
    web: [0.5, 0.47, 0.4],
    grip: [0.6, 0.12, 0.07],
    trim: [0.5, 0.49, 0.46],
    label: '12',
    tag: '',
    handles: [],
    tails: [{ a: [0, -0.2, 1], dir: [0.2, -1, 0.4], len: 0.09, w: 0.028 }],
  },
};

/*                                                                 */
export const HANDLE = { width: 0.026, thick: 0.009 };

export function bagSpec(kind = 'cargo', over = {}) {
  const b = { ...(BAGS[kind] || BAGS.cargo), kind, ...over };
  b.h = b.size.map((v) => v / 2);
  if (b.unit) {
    //
    const cells = b.grid[2] - 1,
      k = Math.max(2, Math.round((cells * b.pad) / 0.42));
    b.pad = (k * b.size[2]) / cells;
    b.core = b.h[2] - b.pad;
    b.strain = over.strain ?? b.give / b.size[2];
    const ref = BAGS.cargo.size;
    if (!over.handles)
      b.handles = b.handles.map((H) => (H.at ? { ...H, at: H.at.map((v, i) => (v * b.size[i]) / ref[i]) } : H));
    else b.handles = b.handles.map((H) => ({ w: HANDLE.width, rise: 0.07, hold: true, ...H }));
  }
  return b;
}
