import { VS } from './mesh.js';

const CELL = 0.025,
  NEAR = 0.04,
  BEHIND = 0.03,
  FAR = 1.0;

function planeOf(f) {
  const k = [0, 1, 2].find((i) => Math.abs(f.n[i]) > 0.99);
  if (k === undefined) return null;
  return { k, sign: Math.sign(f.n[k]), d: f.n[1] > 0.99 ? (f.O[1] > 0.06 ? 0.12 : 0) : Math.round(f.O[k] * 50) / 50 };
}

export function contacts(faces, list) {
  const planes = new Map();
  for (const f of faces) {
    const p = planeOf(f);
    if (!p) continue;
    const key = p.k + ':' + p.sign + ':' + p.d;
    f.plane = key;
    let P = planes.get(key);
    if (!P) {
      const [a, b] = [0, 1, 2].filter((i) => i !== p.k);
      planes.set(key, (P = { ...p, a, b, lo: [1e9, 1e9], hi: [-1e9, -1e9] }));
    }
    let y0 = 1e9,
      y1 = -1e9;
    for (let j = 0; j <= f.NS; j++) {
      y0 = Math.min(y0, f.lo[j]);
      y1 = Math.max(y1, f.hi[j]);
    }
    for (const [x, y] of f.quad || [
      [f.x0, y0],
      [f.x1, y0],
      [f.x0, y1],
      [f.x1, y1],
    ])
      [P.a, P.b].forEach((c, i) => {
        const v = f.O[c] + f.AX[c] * x + f.AY[c] * y;
        P.lo[i] = Math.min(P.lo[i], v);
        P.hi[i] = Math.max(P.hi[i], v);
      });
  }
  const boxes = list.map(({ V }) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < V.length; i += VS)
      for (let c = 0; c < 3; c++) {
        const v = V[i + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    return { lo, hi };
  });
  const parts = [];
  let n = 0;
  for (const P of planes.values()) {
    const { k, sign, d, a, b } = P,
      x0 = P.lo[0] - 0.1,
      y0 = P.lo[1] - 0.1;
    const NX = Math.ceil((P.hi[0] + 0.1 - x0) / CELL),
      NY = Math.ceil((P.hi[1] + 0.1 - y0) / CELL),
      D = new Float32Array(NX * NY).fill(FAR);
    const mark = (x, y) => {
      const i = Math.floor((x - x0) / CELL),
        j = Math.floor((y - y0) / CELL);
      if (i >= 0 && j >= 0 && i < NX && j < NY) D[j * NX + i] = 0;
    };
    const poly = new Float64Array(15),
      cut = new Float64Array(15);
    const clip = (src, m, dst, lim, s) => {
      let o = 0;
      for (let i = 0; i < m; i++) {
        const p = i * 3,
          q = ((i + 1) % m) * 3,
          hp = (src[p + 2] - lim) * s,
          hq = (src[q + 2] - lim) * s;
        if (hp >= 0) {
          dst[o * 3] = src[p];
          dst[o * 3 + 1] = src[p + 1];
          dst[o * 3 + 2] = src[p + 2];
          o++;
        }
        if (hp >= 0 !== hq >= 0) {
          const t = hp / (hp - hq);
          for (let c = 0; c < 3; c++) dst[o * 3 + c] = src[p + c] + (src[q + c] - src[p + c]) * t;
          o++;
        }
      }
      return o;
    };
    list.forEach(({ V, I }, li) => {
      const B = boxes[li],
        h0 = (B.lo[k] - d) * sign,
        h1 = (B.hi[k] - d) * sign;
      if (Math.min(h0, h1) > NEAR || Math.max(h0, h1) < -BEHIND) return;
      for (let t = 0; t < I.length; t += 3) {
        const i0 = I[t] * VS,
          i1 = I[t + 1] * VS,
          i2 = I[t + 2] * VS;
        const A = (V[i0 + k] - d) * sign,
          Bh = (V[i1 + k] - d) * sign,
          C = (V[i2 + k] - d) * sign;
        if (Math.min(A, Bh, C) > NEAR || Math.max(A, Bh, C) < -BEHIND) continue;
        poly[0] = V[i0 + a];
        poly[1] = V[i0 + b];
        poly[2] = A;
        poly[3] = V[i1 + a];
        poly[4] = V[i1 + b];
        poly[5] = Bh;
        poly[6] = V[i2 + a];
        poly[7] = V[i2 + b];
        poly[8] = C;
        let m = clip(poly, 3, cut, NEAR, -1);
        m = clip(cut, m, poly, -BEHIND, 1);
        for (let i = 1; i + 1 < m; i++) {
          const ux = poly[i * 3] - poly[0],
            uy = poly[i * 3 + 1] - poly[1],
            vx = poly[i * 3 + 3] - poly[0],
            vy = poly[i * 3 + 4] - poly[1];
          const L = Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy), Math.hypot(ux - vx, uy - vy)),
            s = Math.min(600, Math.ceil(L / (CELL * 0.6)) + 1);
          if (Math.abs(ux * vy - uy * vx) < CELL * L) {
            for (let e = 0; e <= s; e++) {
              const w = e / s;
              mark(poly[0] + ux * w, poly[1] + uy * w);
              mark(poly[0] + vx * w, poly[1] + vy * w);
              mark(poly[0] + ux + (vx - ux) * w, poly[1] + uy + (vy - uy) * w);
            }
          } else
            for (let e = 0; e <= s; e++)
              for (let g = 0; g <= s - e; g++) mark(poly[0] + (ux * e + vx * g) / s, poly[1] + (uy * e + vy * g) / s);
        }
      }
    });
    fill(D, NX, NY);
    const s = CELL,
      dg = CELL * Math.SQRT2;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const c = j * NX + i;
        let v = D[c];
        if (i > 0) v = Math.min(v, D[c - 1] + s);
        if (j > 0) {
          v = Math.min(v, D[c - NX] + s);
          if (i > 0) v = Math.min(v, D[c - NX - 1] + dg);
          if (i < NX - 1) v = Math.min(v, D[c - NX + 1] + dg);
        }
        D[c] = v;
      }
    for (let j = NY - 1; j >= 0; j--)
      for (let i = NX - 1; i >= 0; i--) {
        const c = j * NX + i;
        let v = D[c];
        if (i < NX - 1) v = Math.min(v, D[c + 1] + s);
        if (j < NY - 1) {
          v = Math.min(v, D[c + NX] + s);
          if (i < NX - 1) v = Math.min(v, D[c + NX + 1] + dg);
          if (i > 0) v = Math.min(v, D[c + NX - 1] + dg);
        }
        D[c] = v;
      }
    const T = new Float32Array(8 + D.length + (D.length & 1));
    T.set([x0, y0, CELL, k, NX, NY, 0, 0]);
    T.set(D, 8);
    P.at = n / 2;
    n += T.length;
    parts.push(T);
  }
  const table = new Float32Array(n);
  let o = 0;
  for (const T of parts) {
    table.set(T, o);
    o += T.length;
  }
  return { table, at: (f) => planes.get(f.plane)?.at ?? -1 };
}

function fill(D, NX, NY) {
  const seen = new Uint8Array(D.length),
    stack = new Int32Array(D.length),
    max = 1.2 / (CELL * CELL);
  for (let c0 = 0; c0 < D.length; c0++) {
    if (seen[c0] || D[c0] === 0) continue;
    let n = 0,
      top = 0,
      open = false;
    stack[top++] = c0;
    seen[c0] = 1;
    const go = (c) => {
      if (!seen[c] && D[c] !== 0) {
        seen[c] = 1;
        stack[top++] = c;
      }
    };
    while (n < top) {
      const c = stack[n++],
        i = c % NX,
        j = (c / NX) | 0;
      if (i === 0 || j === 0 || i === NX - 1 || j === NY - 1) open = true;
      if (i > 0) go(c - 1);
      if (i < NX - 1) go(c + 1);
      if (j > 0) go(c - NX);
      if (j < NY - 1) go(c + NX);
    }
    if (!open && top < max) for (let i = 0; i < top; i++) D[stack[i]] = 0;
  }
}
