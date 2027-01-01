const N = 256,
  G = 64,
  CS = N / G;
const wrap = (d) => d - N * Math.round(d / N);
const rnd = (i, s) => {
  let x = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(s + 7, 0x85ebca6b);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
};

function drift(n, s) {
  const v = Float32Array.from({ length: n * n }, (_, i) => rnd(i, s) * 2 - 1);
  return (x, y) => {
    const fx = (x / N) * n,
      fy = (y / N) * n,
      i = Math.floor(fx),
      j = Math.floor(fy);
    let u = fx - i,
      w = fy - j;
    u = u * u * (3 - 2 * u);
    w = w * w * (3 - 2 * w);
    const at = (a, b) => v[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}

export function softenFolds(data, FINE) {
  const U = new Uint32Array(data),
    F = new Float32Array(data);
  const [oC, oI, oE, oF] = U;
  const NL = (oC - 4) / 4;
  const layers = [];
  for (let l = 0; l < NL; l++) if (U[4 + l * 4]) layers.push(l);
  if (!layers.some((l) => FINE[l]?.folds)) return data;
  layers.sort((a, b) => U[4 + a * 4] - U[4 + b * 4]);
  const elems = [],
    cells = [],
    idx = [],
    table = U.slice(0, oC);
  let first = 0;
  for (const l of layers) {
    const c0 = U[4 + l * 4] - 1,
      count = U[6 + l * 4],
      base = elems.length / 8;
    const get = (k) => Array.from(F.subarray(oE + k * 8, oE + k * 8 + 8));
    if (!FINE[l]?.folds) {
      for (let k = 0; k < count; k++) elems.push(...get(first + k));
      for (let b = 0; b < G * G; b++) {
        const o = U[oC + (c0 + b) * 2],
          n = U[oC + (c0 + b) * 2 + 1];
        cells.push(idx.length, n);
        for (let i = 0; i < n; i++) idx.push(U[oI + o + i] - first + base);
      }
      first += count;
      continue;
    }
    const opt = FINE[l].folds,
      pitch = FINE[l].per / FINE[l].n;
    const bins = Array.from({ length: G * G }, () => []);
    const put = (e, cx, cy, rad) => {
      const k = elems.length / 8;
      elems.push(...e);
      for (let j = Math.floor((cy - rad) / CS); j <= Math.floor((cy + rad) / CS); j++)
        for (let i = Math.floor((cx - rad) / CS); i <= Math.floor((cx + rad) / CS); i++) {
          const b = bins[(((j % G) + G) % G) * G + (((i % G) + G) % G)];
          if (b[b.length - 1] !== k) b.push(k);
        }
    };
    const gapN = drift(14, l * 3 + 1),
      leanN = drift(20, l * 3 + 2),
      tallN = drift(18, l * 3 + 3);
    const segs = [],
      grid = new Map(),
      Q = 32,
      qs = N / Q;
    const key = (x, y) => (((Math.floor(y / qs) % Q) + Q) % Q) * Q + (((Math.floor(x / qs) % Q) + Q) % Q);
    for (let k = 0; k < count; k++) {
      const e = get(first + k);
      if (e[7] > 0.5) {
        put(e, e[0], e[1], e[4] * 2.1 + 0.5);
        continue;
      }
      const L = Math.hypot(e[2], e[3]),
        dx = e[2] / L,
        dy = e[3] / L;
      const s = {
        k,
        e,
        L,
        dx,
        dy,
        up: e[4] * L,
        dn: (1 - e[4]) * L,
        x: e[0] + e[2] * e[4],
        y: e[1] + e[3] * e[4],
        w: e[5],
        pri: rnd(k, l),
      };
      segs.push(s);
      const q = key(s.x, s.y);
      (grid.get(q) || grid.set(q, []).get(q)).push(s);
    }
    segs.sort((a, b) => b.w + b.pri * 0.5 * pitch - (a.w + a.pri * 0.5 * pitch));
    for (const s of segs) {
      const gap = pitch * (opt.gap + opt.vary * gapN(s.x, s.y)) * (0.85 + 0.3 * rnd(s.k, 91));
      let ok = true;
      for (let j = -1; j <= 1 && ok; j++)
        for (let i = -1; i <= 1 && ok; i++)
          for (const o of grid.get(key(s.x + i * qs, s.y + j * qs)) || []) {
            if (!o.on || o.dx * s.dx + o.dy * s.dy < 0.3) continue;
            const d = Math.hypot(wrap(o.x - s.x), wrap(o.y - s.y));
            if (d < gap) {
              ok = false;
              break;
            }
          }
      if (!ok) continue;
      s.on = true;
      const r = (i) => rnd(s.k, 200 + i);
      const lean = 0.22 * leanN(s.x, s.y) + (r(1) - 0.5) * 0.22,
        cl = Math.cos(lean),
        sl = Math.sin(lean);
      const dx = s.dx * cl - s.dy * sl,
        dy = s.dx * sl + s.dy * cl;
      const slide = (r(2) - 0.5) * 0.3 * pitch;
      const x = s.x - s.dy * slide,
        y = s.y + s.dx * slide;
      const tall = 0.5 + 0.5 * tallN(s.x, s.y);
      const up = s.up * (0.75 + 0.3 * r(3)),
        dn = s.dn * (0.85 + 0.45 * r(4)) * (0.85 + 0.3 * tall);
      const w = Math.max(gap, 1.05 * pitch) * opt.width * (0.85 + 0.3 * r(5));
      const L = up + dn,
        ax = x - dx * up,
        ay = y - dy * up;
      const id = Math.min(0.999, Math.max(0, 0.55 * r(6) + 0.45 * tall));
      put([ax, ay, dx * L, dy * L, up / L, w, id, 0], ax + (dx * L) / 2, ay + (dy * L) / 2, L * 0.5 + w * 1.5 + 0.3);
    }
    for (const b of bins) {
      cells.push(idx.length, b.length);
      for (const k of b) idx.push(k);
    }
    table[6 + l * 4] = elems.length / 8 - base;
    first += count;
  }
  const nC = oC,
    nI = nC + cells.length,
    nE = (nI + idx.length + 3) & ~3,
    nF = nE + elems.length;
  const tail = new Uint8Array(data, oF * 4);
  const out = new ArrayBuffer(nF * 4 + tail.length),
    O = new Uint32Array(out, 0, nF),
    OF = new Float32Array(out, 0, nF);
  O.set(table);
  O.set([nC, nI, nE, nF]);
  O.set(cells, nC);
  O.set(idx, nI);
  OF.set(elems, nE);
  new Uint8Array(out, nF * 4).set(tail);
  return out;
}
