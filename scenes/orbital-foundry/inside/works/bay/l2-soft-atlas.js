import { TABLE } from './l2-soft-table.js';
const MID = 0.001,
  AW = 10,
  CELL = 0.1,
  GN = 100,
  PER = 3,
  NB = 128,
  DEPTH = 8,
  REC = 13,
  GUT = 0.04,
  TILES = [
    [0, 0, 0.6, 0.45, 0, 311, [0.3], []],
    [0.7, 0, 0.6, 0.45, 0, 977, [], []],
    [1.4, 0, 0.6, 0.45, 0, 1777, [0.18, 0.42], []],
    [2.1, 0, 0.6, 0.45, 20, 2503, [0.3], []],
    [2.8, 0, 0.6, 0.45, 20, 3301, [], []],
    [3.5, 0, 0.6, 0.45, 22, 401, [0.3], []],
    [4.2, 0, 0.6, 0.45, 1, 733, [], []],
    [4.9, 0, 1.2, 1.2, 10, 1201, [], []],
    [6.3, 0, 1.2, 1.2, 30, 2909, [], []],
    [0, 0.6, 0.9, 0.6, 0, 555, [0.25, 0.65], [0.3]],
    [1, 0.6, 0.9, 0.6, 20, 1888, [0.25, 0.65], []],
    [2, 0.6, 0.9, 0.6, 0, 2222, [], [0.3]],
    [3, 0.6, 0.4, 0.6, 0, 3777, [], [0.3]],
    [3.5, 0.6, 0.4, 0.6, 20, 1500, [], []],
    [4, 0.6, 0.7, 0.6, 22, 2600, [0.2, 0.5], []],
  ],
  cells = (v) => Math.ceil((v + 2 * GUT) / CELL - 1e-6),
  piece = (x, y, w, h, code, seed, su, sv) => ({
    x,
    y,
    w,
    h,
    code,
    seed,
    su,
    sv,
    W: cells(w),
    H: cells(h),
    ox: x * CELL + GUT,
    oy: y * CELL + GUT,
  }),
  pad = (a, n) => Array.from({ length: n }, (_, i) => a[i] || -9);
let cache = null;
function pieces() {
  if (cache) return cache;
  const out = TILES.map(([x2, y2, w, h, code, seed, su, sv]) =>
      piece(Math.round(x2 / CELL), Math.round(y2 / CELL), w, h, code, seed, pad(su, 3), pad(sv, 2)),
    ),
    s = atob(TABLE),
    b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  const T = new Int16Array(b.buffer);
  let x = 0,
    y = 16,
    row = 0;
  for (let o = 0; o + REC <= T.length; o += REC) {
    const r = Array.from(T.subarray(o, o + REC)),
      w = r[2] / 2e3,
      h = r[3] / 2e3,
      st = r.slice(8).map((v) => v / 500);
    x + cells(w) > GN && ((x = 0), (y += row), (row = 0));
    const p = piece(x, y, w, h, r[1] >= 10 ? r[1] + 10 : r[1], r[0], pad(st.slice(0, 3), 3), pad(st.slice(3), 2));
    ((p.c = [r[4] / 100, r[5] / 100, r[6] / 100]),
      (p.r = r[7] / 100),
      (x += p.W),
      (row = Math.max(row, p.H)),
      out.push(p));
  }
  return (cache = out);
}
function layoutRows() {
  const P = pieces(),
    G = GN * GN,
    out = new Float32Array(4 + G + P.length * PER * 4);
  return (
    out.set([P.length, 1, 1 + G / 4, 1]),
    P.forEach((p, i) => {
      for (let y = p.y; y < p.y + p.H; y++) out.fill(i + 1, 4 + y * GN + p.x, 4 + y * GN + p.x + p.W);
      out.set([p.ox, p.oy, p.w, p.h, ...p.su, p.seed, ...p.sv, p.code, 0], 4 + G + i * PER * 4);
    }),
    out
  );
}
function table() {
  const B = Array.from({ length: NB }, () => []),
    flat = [],
    idx = [];
  for (const p of pieces())
    if (p.c) {
      const b = B[p.seed % NB];
      b.length < DEPTH && b.push(p);
    }
  for (const b of B) (idx.push(flat.length * 16 + b.length), flat.push(...b));
  return { idx, flat };
}
export { AW, CELL, DEPTH, GN, MID, NB, PER, layoutRows, pieces, table };
