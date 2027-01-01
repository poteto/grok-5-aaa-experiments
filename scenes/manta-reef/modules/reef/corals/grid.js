const N = 32,
  OFF = 16,
  MASK = 31;
const HEAD = new Int32Array(N * N * N).fill(-1);
const USED = new Int32Array(8193);
const LIMIT = 8192;
let used = 0,
  cellsUsed = 0;
const FAR = new Map();
const key = (i, j, k) => (i + 256) * 262144 + (j + 256) * 512 + (k + 256);

export const GRID = {
  P: new Float32Array(4096 * 3),
  ID: new Int32Array(4096),
  PAR: new Int32Array(4096),
  NEXT: new Int32Array(4096),
  n: 0,
};
export const PUSH = new Float64Array(3);

export function gridReset() {
  for (let q = 0; q < used; q++) HEAD[USED[q]] = -1;
  used = 0;
  cellsUsed = 0;
  GRID.n = 0;
  if (FAR.size) FAR.clear();
}

export function gridAdd(x, y, z, inv, id, par) {
  const n = GRID.n;
  if (n === GRID.ID.length) {
    const a = new Float32Array(n * 6);
    a.set(GRID.P);
    GRID.P = a;
    const b = new Int32Array(n * 2);
    b.set(GRID.ID);
    GRID.ID = b;
    const c = new Int32Array(n * 2);
    c.set(GRID.NEXT);
    GRID.NEXT = c;
    const d = new Int32Array(n * 2);
    d.set(GRID.PAR);
    GRID.PAR = d;
  }
  const i = Math.floor(x * inv),
    j = Math.floor(y * inv),
    k = Math.floor(z * inv);
  const a = i + OFF,
    b = j + OFF,
    c = k + OFF;
  let prev;
  if (((a | b | c) & ~MASK) === 0) {
    const h = (a * N + b) * N + c;
    prev = HEAD[h];
    if (prev < 0) {
      if (cellsUsed > LIMIT) return;
      cellsUsed++;
      USED[used++] = h;
    }
    HEAD[h] = n;
  } else {
    const kk = key(i, j, k);
    prev = FAR.get(kk);
    if (prev === undefined) {
      if (cellsUsed > LIMIT) return;
      cellsUsed++;
      prev = -1;
    }
    FAR.set(kk, n);
  }
  const P = GRID.P,
    o = n * 3;
  P[o] = x;
  P[o + 1] = y;
  P[o + 2] = z;
  GRID.ID[n] = id;
  GRID.PAR[n] = par;
  GRID.NEXT[n] = prev;
  GRID.n = n + 1;
}

export function gridSense(x, y, z, inv, space, bid, bpar, bsib, young) {
  const i = Math.floor(x * inv),
    j = Math.floor(y * inv),
    k = Math.floor(z * inv);
  let best = 9,
    cx = 0,
    cy = 0,
    cz = 0;
  const lim2 = space * space * 2.25,
    reach = space * 1.5;
  const P = GRID.P,
    ID = GRID.ID,
    PAR = GRID.PAR,
    NEXT = GRID.NEXT;
  const a0 = i + OFF - 1,
    b0 = j + OFF - 1,
    c0 = k + OFF - 1;
  if (!(a0 >= 0 && b0 >= 0 && c0 >= 0 && a0 + 2 < N && b0 + 2 < N && c0 + 2 < N))
    return senseFar(x, y, z, inv, space, bid, bpar, bsib, young, i, j, k);
  let row = (a0 * N + b0) * N + c0;
  for (let a = 0; a < 3; a++, row += N * N - 3 * N)
    for (let b = 0; b < 3; b++, row += N) {
      for (let d = 0; d < 3; d++) {
        for (let m = HEAD[row + d]; m >= 0; m = NEXT[m]) {
          const o = m * 3,
            ex = x - P[o],
            ey = y - P[o + 1],
            ez = z - P[o + 2],
            d2 = ex * ex + ey * ey + ez * ez;
          if (d2 > lim2) continue;
          const id = ID[m];
          if (id === bid) continue;
          if (young) {
            const pr = PAR[m];
            if (id === bpar || id === bsib || pr === bid || (bpar >= 0 && pr === bpar)) continue;
          }
          const dd = Math.sqrt(d2) + 1e-5;
          if (dd < best) best = dd;
          if (dd < reach) {
            const w = (1.5 - dd * inv) / dd;
            cx += ex * w;
            cy += ey * w;
            cz += ez * w;
          }
        }
      }
    }
  PUSH[0] = cx;
  PUSH[1] = cy;
  PUSH[2] = cz;
  return best;
}
function senseFar(x, y, z, inv, space, bid, bpar, bsib, young, i, j, k) {
  let best = 9,
    cx = 0,
    cy = 0,
    cz = 0;
  const lim2 = space * space * 2.25,
    reach = space * 1.5;
  const P = GRID.P,
    ID = GRID.ID,
    PAR = GRID.PAR,
    NEXT = GRID.NEXT;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let d = -1; d <= 1; d++) {
        const A = i + a + OFF,
          B = j + b + OFF,
          C = k + d + OFF;
        let m;
        if (((A | B | C) & ~MASK) === 0) m = HEAD[(A * N + B) * N + C];
        else {
          m = FAR.get(key(i + a, j + b, k + d));
          if (m === undefined) continue;
        }
        for (; m >= 0; m = NEXT[m]) {
          const o = m * 3,
            ex = x - P[o],
            ey = y - P[o + 1],
            ez = z - P[o + 2],
            d2 = ex * ex + ey * ey + ez * ez;
          if (d2 > lim2) continue;
          const id = ID[m];
          if (id === bid) continue;
          if (young) {
            const pr = PAR[m];
            if (id === bpar || id === bsib || pr === bid || (bpar >= 0 && pr === bpar)) continue;
          }
          const dd = Math.sqrt(d2) + 1e-5;
          if (dd < best) best = dd;
          if (dd < reach) {
            const w = (1.5 - dd * inv) / dd;
            cx += ex * w;
            cy += ey * w;
            cz += ez * w;
          }
        }
      }
  PUSH[0] = cx;
  PUSH[1] = cy;
  PUSH[2] = cz;
  return best;
}

const DN = 32,
  DOFF = 16;
const DC = new Int32Array(DN * DN * DN),
  DUSED = new Int32Array(8192 * 4);
let dused = 0;
const DFAR = new Map();
export function densReset(dc) {
  for (let q = 0; q < dused; q++) DC[DUSED[q]] = 0;
  dused = 0;
  if (DFAR.size) DFAR.clear();
  const P = GRID.P;
  for (let o = 0, e = GRID.n * 3; o < e; o += 3) {
    const i = Math.floor(P[o] / dc),
      j = Math.floor(P[o + 1] / dc),
      k = Math.floor(P[o + 2] / dc);
    const a = i + DOFF,
      b = j + DOFF,
      c = k + DOFF;
    if (((a | b | c) & ~31) === 0) {
      const h = (a * DN + b) * DN + c;
      if (DC[h]++ === 0) DUSED[dused++] = h;
    } else {
      const kk = key(i, j, k);
      DFAR.set(kk, (DFAR.get(kk) || 0) + 1);
    }
  }
}
export function densAt(x, y, z, dc) {
  const i = Math.floor(x / dc),
    j = Math.floor(y / dc),
    k = Math.floor(z / dc);
  const a = i + DOFF,
    b = j + DOFF,
    c = k + DOFF;
  if (((a | b | c) & ~31) === 0) return DC[(a * DN + b) * DN + c];
  return DFAR.get(key(i, j, k)) || 0;
}
