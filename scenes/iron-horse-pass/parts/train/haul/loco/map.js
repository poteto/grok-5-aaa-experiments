//
//

//
export const Q = {
  plate: 140,
  seam: 141,
  rivet: 142,
  collar: 143,
  bead: 144,
  deck: 145,
  inside: 146,
  frame: 147,
  iron: 148,
  steel: 149,
  brass: 150,
  copper: 151,
  wood: 152,
  handle: 153,
  coal: 154,
  bed: 155,
  rubber: 156,
  red: 157,
  tool: 158,
  cast: 159,
  flag: 160,
  galv: 161,
  soot: 162,
  gold: 163,
  rung: 164,
  water: 165,
  graph: 166,
  paint: 167,
  tread: 168,
  burnt: 169,
  lube: 170,
  sash: 171,
  lens: 172,
  bezel: 173,
};
export const Q0 = 140,
  Q1 = 175;

//
export const TK = {
  s0: 0.42,
  s1: 9.0,
  w: 1.5,
  y0: 1.3,
  y1: 2.84,
  r: 0.18,
  lap: 1.8,
  up: [0.6, 2.1, 7.3, 8.82],
  lo: [0.6, 2.75, 4.7, 6.65, 8.82],
  baffle: 1.3,
  coalEnd: 5.7,
  hatch: 7.5,
  hatchL: 0.42,
  hatchW: 0.85,
  text: { s: 4.7, y: 2.33, w: 4.3, h: 0.6 },
  panel: { s0: 2.25, s1: 7.15, y0: 1.91, y1: 2.73 },
  ladderF: 0.98,
  ladderR: 8.4,
  rake: { s0: 2.3, s1: 6.6, y: 1.47 },
  hook: { s0: 2.75, s1: 7.2, y: 1.66 },
  tools: 1.68,
  board: { s0: 1.35, s1: 5.55, y: 3.2, h: 0.22 },
};

const sm = (t) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
/*                                                               */
export function collarH(s) {
  return 0.46 - 0.27 * sm((s - (TK.coalEnd - 0.45)) / 1.15) - 0.1 * (1 - sm((s - TK.s0) / 0.8));
}
/*                                                           */
export const collarOut = (s, v) => 0.012 + 0.3 * collarH(s) * (0.35 * v + 0.65 * v * v);

/*                                       */
export const CONES = [
  [4.25, 0.25, 1.25, 0.5],
  [2.95, -0.25, 1.14, 0.5],
  [2.05, 0.55, 0.92, 0.55],
  [3.6, -0.85, 1.01, 0.55],
  [5.0, -0.45, 1.03, 0.55],
  [3.45, 0.9, 0.99, 0.55],
  [2.45, -0.85, 0.9, 0.55],
  [4.9, 0.85, 0.97, 0.55],
];
export function heapH(s, z) {
  let h = 0.68;
  for (const [cs, cz, ch, k] of CONES) {
    const d = Math.hypot((s - cs) * 0.85, z - cz),
      c = ch - Math.max(0, d - 0.18) * k;
    //
    const m = Math.max(0, 0.12 - Math.abs(h - c)) / 0.12;
    h = Math.max(h, c) + m * m * 0.03;
  }
  h *= 0.3 + 0.7 * sm((s - 0.55) / 1.5);
  h += 0.05 * Math.sin(s * 3.1 + z * 2.3) * Math.sin(z * 4.1 - s * 1.7);
  const e = Math.min(sm((1.5 - Math.abs(z)) / 0.5), sm((TK.coalEnd - 0.1 - s) / 0.5));
  return TK.y1 + 0.1 + h * (0.62 + 0.38 * e);
}

//
export const AW = 4096,
  AH = 2048,
  SLOPE = 0.8;
export const DW = 1024;
const defs = [
  ['main', [-0.27, 0.34, 3.45, -0.26], 560],
  ['c0', [-0.21, 0.26, 1.87, -0.22], 520],
  ['c2', [-0.22, 0.24, 1.87, -0.22], 520],
  ['xh', [-0.4, 0.21, 0.38, -0.36], 720],
  ['w0', [-0.79, 0.79, 0.79, -0.79], 400],
  ['w2', [-0.79, 0.79, 0.79, -0.79], 400],
  ['crank', [-0.14, 0.3, 0.6, -0.18], 600],
  ['link', [0.41, -0.16, -0.7, 0.18], 440],
  ['lube', [-6.75, 2.37, -5.68, 1.69], 400],
  ['ecc', [-0.1, 0.1, 2.06, -0.1], 400],
  ['rad', [-0.08, 0.09, 1.5, -0.09], 400],
  ['lev', [-0.08, 0.1, 1.03, -0.1], 400],
  ['guide', [-6.3, 1.2, -4.5, 0.44], 440],
  ['cyl', [-0.75, -0.5, 0.75, 0.5], 360],
  ['shell', [2.1, 0, 12.3, 2.9], 200],
  ['door', [-1.02, 1.02, 1.02, -1.02], 260],
  ['beam', [-1.5, 1.3, 1.5, 0.82], 280],
  ['tside', [0.4, 3.36, 9.02, 1.28], 260],
  ['tend', [-1.55, 3.1, 1.55, 1.28], 200],
  ['tdeck', [5.7, -1.55, 9.05, 1.55], 150],
];
const list = defs.map(([n, e, d]) => ({
  n,
  e,
  d,
  w: Math.ceil((Math.abs(e[2] - e[0]) * d) / 8) * 8,
  h: Math.ceil((Math.abs(e[3] - e[1]) * d) / 8) * 8,
}));
export const CH = {};
{
  let top = 1e9,
    bestR = null;
  for (const key of [(c) => c.w * c.h, (c) => c.h, (c) => c.w, (c) => Math.max(c.w, c.h)]) {
    const sky = new Int32Array(AW / 8),
      R = [];
    let mx = 0;
    for (const c of list.slice().sort((a, b) => key(b) - key(a))) {
      const cw = c.w / 8 + 2;
      let best = 1e9,
        bx = 0;
      for (let x = 1; x + cw <= sky.length; x++) {
        let y = 8;
        for (let k = 0; k < cw; k++) y = Math.max(y, sky[x + k]);
        if (y < best) {
          best = y;
          bx = x;
        }
      }
      for (let k = 0; k < cw; k++) sky[bx + k] = best + c.h + 16;
      R.push([c, [bx * 8, best, c.w, c.h]]);
      mx = Math.max(mx, best + c.h);
    }
    if (mx < top) {
      top = mx;
      bestR = R;
    }
  }
  if (top > AH) throw new Error('hq atlas overflow ' + top);
  for (const [c, r] of bestR) {
    c.r = r;
    c.e = [
      c.e[0],
      c.e[1],
      c.e[0] + (Math.sign(c.e[2] - c.e[0]) * c.w) / c.d,
      c.e[1] + (Math.sign(c.e[3] - c.e[1]) * c.h) / c.d,
    ];
    CH[c.n] = c;
  }
}

//
export const TF = {
  hooks: [3.2, 4.7, 6.2], //
  stakes: [1.6, 2.55, 3.5, 4.45, 5.35],
  rungs: [1.5, 1.82, 2.14, 2.46, 2.76],
  hw: 0.21, //
  gauge: { s: 7.75, y: 2.3 },
  sill: [1.0, 1.3],
  //
  rows: (() => {
    const R = [],
      a = TK.s0 + TK.r,
      b = TK.s1 - TK.r,
      p = 0.105;
    R.push([a, TK.y0 + 0.08, b, TK.y0 + 0.08, p], [a, TK.y1 - 0.055, b, TK.y1 - 0.055, p]);
    R.push([a, TK.lap + 0.05, b, TK.lap + 0.05, p]);
    for (const s of TK.up) for (const o of [-0.05, 0.05]) R.push([s + o, TK.lap + 0.16, s + o, TK.y1 - 0.14, p]);
    for (const s of TK.lo) for (const o of [-0.05, 0.05]) R.push([s + o, TK.y0 + 0.14, s + o, TK.lap - 0.05, p]);
    return R;
  })(),
  endRows: (() => {
    const R = [],
      w = TK.w - TK.r,
      p = 0.105;
    R.push(
      [-w, TK.y0 + 0.07, w, TK.y0 + 0.07, p],
      [-w, TK.y1 - 0.06, w, TK.y1 - 0.06, p],
      [-w, TK.lap + 0.045, w, TK.lap + 0.045, p],
    );
    for (const z of [-w + 0.03, w - 0.03]) R.push([z, TK.y0 + 0.14, z, TK.y1 - 0.12, p]);
    for (const z of [-0.75, 0.75]) R.push([z, TK.y0 + 0.14, z, TK.lap - 0.05, p]);
    return R;
  })(),
  rearNum: { y: 2.32, w: 1.2, h: 0.6 },
  rearLadder: 1.02,
};

//
export const LAMP = { x: 0.155, y: 0.32, r: 0.208, face: 0.024 };
export const CLASS = { x: -0.22, y: 0.62, z: 0.98, r: 0.062, face: 0.134 };
