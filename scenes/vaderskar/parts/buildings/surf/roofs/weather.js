import { TS, rnd, seat, seedOf } from './shape.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = rnd(i, j, s, 190),
    b = rnd(i + 1, j, s, 190),
    c = rnd(i, j + 1, s, 190),
    d = rnd(i + 1, j + 1, s, 190);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s) =>
  vn(x, y, s) * 0.6 + vn(x * 2.3 + 5, y * 2.3, s + 1) * 0.28 + vn(x * 5.1, y * 5.1 + 3, s + 2) * 0.12;

function rank(A) {
  const idx = Array.from(A.keys()).sort((a, b) => A[a] - A[b]),
    o = new Float32Array(A.length),
    n = Math.max(1, A.length - 1);
  idx.forEach((i, k) => {
    o[i] = k / n;
  });
  return o;
}

function grow(nx, ny, suit, seeds, s, down = 0.6, side = 1.0, up = 1.6) {
  const n = nx * ny,
    T = new Float32Array(n).fill(1e9);
  const heap = [];
  const push = (t, i) => {
    heap.push([t, i]);
    let c = heap.length - 1;
    while (c) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= t) break;
      heap[c] = heap[p];
      c = p;
    }
    heap[c] = [t, i];
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      let c = 0;
      for (;;) {
        let k = 2 * c + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
        if (heap[k][0] >= last[0]) break;
        heap[c] = heap[k];
        c = k;
      }
      heap[c] = last;
    }
    return top;
  };
  for (const [i, t] of seeds)
    if (t < T[i]) {
      T[i] = t;
      push(t, i);
    }
  while (heap.length) {
    const [t, i] = pop();
    if (t > T[i]) continue;
    const x = i % nx,
      y = (i / nx) | 0;
    for (let k = 0; k < 4; k++) {
      const X = x + (k === 0 ? 1 : k === 1 ? -1 : 0),
        Y = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue;
      const q = Y * nx + X,
        w = k < 2 ? side : k === 3 ? down : up;
      const nt = t + w * (0.6 + 2.2 * (1 - suit[q]) ** 2) * (0.6 + 0.8 * rnd(X, Y, s, 300 + k));
      if (nt < T[q]) {
        T[q] = nt;
        push(nt, q);
      }
    }
  }
  return rank(T);
}

export function canopy(P, layout) {
  const at = (x, y) => [P.o[0] + P.U[0] * x + P.V[0] * y, P.o[2] + P.U[2] * x + P.V[2] * y];
  if (P.rf && P.rf.trees != null) {
    const t = P.rf.trees;
    return (x, y) => t * (0.6 + 0.4 * Math.sin(x * 0.7));
  }
  if (!layout || !layout.cover) return () => 0;
  const G = 5,
    H = 3,
    grid = new Float32Array(G * H);
  const c = at(P.w / 2, P.h / 2),
    near = (layout.trees || []).filter((t) => t.h > 4 && Math.hypot(t.x - c[0], t.z - c[1]) < 25);
  const cv = {};
  for (let j = 0; j < H; j++)
    for (let i = 0; i < G; i++) {
      const [x, z] = at((P.w * i) / (G - 1), (P.h * j) / (H - 1));
      let v = 0;
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785;
        for (const d of [3, 7]) {
          const q = layout.cover(x + Math.cos(a) * d, z + Math.sin(a) * d, cv) || cv;
          v += (q.forest || 0) * (d < 5 ? 1.5 : 1);
        }
      }
      v = clamp(v / 6);
      for (const t of near) {
        const d = Math.hypot(t.x - x, t.z - z) - (t.r || 2);
        v = Math.max(v, 1 - ss(0, 6, d));
      }
      grid[j * G + i] = v;
    }
  return (x, y) => {
    const u = clamp(x / P.w) * (G - 1),
      v = clamp(y / P.h) * (H - 1),
      i = Math.min(G - 2, u | 0),
      j = Math.min(H - 2, v | 0),
      a = u - i,
      b = v - j;
    return (
      (grid[j * G + i] * (1 - a) + grid[j * G + i + 1] * a) * (1 - b) +
      (grid[(j + 1) * G + i] * (1 - a) + grid[(j + 1) * G + i + 1] * a) * b
    );
  };
}

export function amounts(P) {
  const age = clamp(P.age ?? 0.5),
    old = P.rf ? P.rf.old : Math.min(1.3, P.obj?.info?.weather || 0),
    m = P.misc || [-1, -1, 0, 1];
  const lich = m[0] >= 0 ? m[0] : ss(0.25, 0.95, age) * 0.85;
  const moss = m[1] >= 0 ? m[1] : ss(0.45, 1.0, age) * 0.7;
  const north = clamp(0.5 - P.N[2] * 0.9),
    shade = clamp(0.5 * (1 - (P.facing ?? 0.5)) + 0.5 * north);
  return { age, old, lich, moss, vary: m[3] ?? 1, shade, flat: clamp((P.N[1] - 0.75) * 5) };
}

export function weather(P, layout, isTile) {
  const A = amounts(P),
    { age, old, shade } = A;
  let S;
  if (isTile) S = seat(P, old);
  else {
    const nx = Math.max(2, Math.round(P.w / 0.25)),
      ny = Math.max(2, Math.round(P.h / 0.3));
    S = { T: new Float32Array(nx * ny * TS), nx, ny, pw: P.w / nx, ch: P.h / ny, s: seedOf(P.seed) };
  }
  const { T, nx, ny, pw, ch, s } = S,
    n = nx * ny;
  const tree = canopy(P, layout);
  const marks = (P.marks || []).filter((m) => m && m.x != null && m.y != null);
  const R = (i, j, k) => rnd(i, j, s, 400 + k);
  const flow = new Float32Array(n),
    soot = new Float32Array(n),
    block = new Uint8Array(n),
    near = new Float32Array(n),
    tr = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        x = (i + 0.5) * pw,
        y = (j + 0.5) * ch;
      tr[q] = tree(x, y);
      for (const m of marks) {
        const r = m.r || 0.35,
          dx = Math.max(Math.abs(x - m.x) - r, 0),
          dy = Math.max(Math.abs(y - m.y) - r, 0),
          d = Math.hypot(dx, dy);
        if (d <= 0) block[q] = 1;
        near[q] = Math.max(near[q], 1 - ss(0, 0.9, d));
      }
    }
  const sagK = clamp((P.sagAmt || 0) / 0.06);
  let cur = new Float32Array(nx),
    cs = new Float32Array(nx);
  for (let j = ny - 1; j >= 0; j--) {
    const nxt = new Float32Array(nx),
      ns = new Float32Array(nx);
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      let f = cur[i] + 1 * (0.8 + 0.4 * R(i, j, 1)),
        so = cs[i] * 0.9;
      if (block[q]) {
        const side = i * pw < (marks[0]?.x ?? 0) ? -1 : 1;
        let t = i;
        while (t > 0 && t < nx - 1 && block[j * nx + t]) t += side;
        nxt[t] += f;
        ns[t] += 0.5;
        ns[i] = 1.1;
        flow[q] = 0;
        soot[q] = 1;
        continue;
      }
      flow[q] = f;
      soot[q] = Math.min(1.5, so);
      const mid = (nx / 2 - i) / (nx / 2);
      const leak = clamp(0.04 + 0.12 * R(i, j, 2) * age + (isTile ? 0 : 0.15), 0, 0.4);
      const dir = R(i, j, 3) < 0.5 + mid * sagK * 0.8 ? 1 : -1,
        t = clamp(i + dir, 0, nx - 1);
      nxt[i] += f * (1 - leak);
      nxt[t] += f * leak;
      ns[i] += so * (1 - leak);
      ns[t] += so * leak;
    }
    cur = nxt;
    cs = ns;
  }
  const fmax = Math.max(4, ny);
  const fl = flow.map((f) => clamp(f / fmax, 0, 1.5));
  const drift = new Float32Array(n),
    drift2 = new Float32Array(n),
    zone = new Float32Array(n),
    zone2 = new Float32Array(n),
    colr = new Float32Array(nx);
  for (let i = 0; i < nx; i++) colr[i] = 0.45 * R(i, 0, 10) + 0.55 * vn(i * pw * 1.3, 0.5, s + 7);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        x = i * pw,
        y = j * ch;
      drift[q] = fbm(x * 0.45, y * 0.55, s + 11);
      drift2[q] = fbm(x * 0.6 + 31, y * 0.8, s + 12);
      zone[q] = vn(x * 0.5 + 7, y * 0.6 + 3, s + 13) * 0.75 + vn(x * 1.3, y * 1.2, s + 14) * 0.25;
      zone2[q] = vn(x * 0.55 + 17, y * 0.7 + 1, s + 15) * 0.75 + vn(x * 1.4, y * 1.5, s + 16) * 0.25;
    }
  const D1 = rank(drift),
    D2 = rank(drift2),
    Z1 = rank(zone),
    Z2 = rank(zone2);
  const g0 = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        down = 1 - (j + 0.5) / ny;
      const run =
        ss(0.45, 0.85, colr[i]) *
        (isTile
          ? 0.4 + 0.6 * ss(0.0, 0.6, down + (R(i, 1, 11) - 0.5) * 0.5)
          : ss(0.0, 0.5, down + (R(i, 1, 11) - 0.5) * 0.5));
      g0[q] = isTile
        ? clamp(flow[q] / (ny - j) - 0.6) * 0.25 +
          down * 0.1 +
          run * 0.22 +
          D1[q] * 0.65 +
          tr[q] * 0.3 +
          soot[q] * 0.6 +
          (R(i, j, 12) - 0.5) * 0.4
        : fl[q] * 0.5 + run * 0.45 + D1[q] * 0.55 + tr[q] * 0.4 + soot[q] * 0.6;
    }
  const G = rank(g0);
  const suit = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        up = (j + 0.5) / ny,
        edge = Math.min(i, nx - 1 - i) * pw;
      suit[q] = D2[q] * 0.7 + (1 - up) * 0.25 + tr[q] * 0.25 + (1 - ss(0, 0.8, edge)) * 0.08 - soot[q] * 0.3;
    }
  const SU = rank(suit);
  const area = P.w * P.h;
  const seeds = [];
  const ns = Math.max(2, Math.round(area / 8));
  for (let k = 0; k < ns; k++) {
    let best = 0;
    for (let t = 0; t < 4; t++) {
      const q = Math.floor(R(k, t, 14) * n);
      if (t === 0 || SU[q] > SU[best]) best = q;
    }
    seeds.push([best, R(k, 9, 15) * 3]);
  }
  const L0 = grow(nx, ny, SU, seeds, s + 21, 0.95, 0.8, 1.15);
  const lf = new Float32Array(n),
    rad = Math.sqrt(area / ns) * 0.6;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let d = 9;
      for (const [q, t0] of seeds)
        d = Math.min(d, Math.hypot((i - (q % nx)) * pw * 0.85, (j - ((q / nx) | 0)) * ch) / rad + t0 * 0.12);
      const q = j * nx + i;
      lf[q] = L0[q] * 0.45 + Math.min(d, 2) * 0.55 + (1 - SU[q]) * 0.25;
    }
  const L = rank(lf);
  const ms = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        down = 1 - (j + 0.5) / ny;
      let behind = 0;
      for (const m of marks) {
        const x = (i + 0.5) * pw,
          y = (j + 0.5) * ch;
        if (y > m.y && Math.abs(x - m.x) < (m.r || 0.35) + 0.3) behind = 1;
      }
      ms[q] =
        down * 0.35 + tr[q] * 0.5 + G[q] * 0.25 + (1 - D2[q]) * 0.5 + behind * 0.8 + near[q] * 0.2 + R(i, j, 18) * 0.2;
    }
  const MS = rank(ms);
  const mseeds = [];
  for (let k = 0; k < Math.max(2, area / 5); k++) {
    let best = 0;
    for (let t = 0; t < 4; t++) {
      const q = Math.floor(R(k, t, 16) * n);
      if (t === 0 || MS[q] > MS[best]) best = q;
    }
    mseeds.push([best, R(k, 9, 17) * 4]);
  }
  const M = grow(nx, ny, MS, mseeds, s + 22, 1.0, 0.7, 1.3);
  const lcov = clamp(A.lich * (0.35 + 0.45 * shade) * (1 + 0.1 * Math.min(old, 1)), 0, 0.6);
  let trm = 0;
  for (let q = 0; q < n; q++) trm += tr[q];
  trm /= n;
  const mcov = A.moss > 0.01 ? clamp(A.moss * (0.12 + 0.2 * shade + 0.2 * trm + 0.08 * A.flat), 0, 0.28) : 0;
  const gcov = clamp(0.08 + 0.75 * age + 0.12 * Math.min(old, 1) + 0.1 * shade - 0.05, 0, 0.95);
  const rep = new Uint8Array(n);
  if (isTile && age > 0.35) {
    const nr = Math.floor(n * 0.014 * (0.3 + age + 0.5 * Math.min(old, 1)) + R(0, 0, 20));
    for (let k = 0; k < nr; k++) {
      let i = Math.floor(R(k, 1, 21) * nx),
        j = Math.floor(R(k, 2, 22) * ny);
      const c = R(k, 3, 23) < 0.88 ? 1 : 2;
      for (let t = 0; t < c; t++) {
        rep[clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1)] = 1;
        if (R(k, t, 25) < 0.6) i++;
        else j++;
      }
    }
  }
  const mixK = P.rf && P.rf.mix != null ? P.rf.mix : 0.5 + 0.8 * rnd(5, 5, (P.rf && P.rf.key) || s, 60);
  const share = clamp((0.57 * ss(0.1, 1.0, age) + 0.12 * Math.min(old, 1)) * mixK * Math.min(A.vary, 1.15), 0, 0.65);
  const pk = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      pk[j * nx + i] = R(i, j, 33) * 0.5 + vn(i / 3.5 + 11, j / 2.5 + 5, s + 32) * 0.3 + Z2[j * nx + i] * 0.2;
  const PK = rank(pk);
  const lean = rnd(6, 5, (P.rf && P.rf.key) || s, 61),
    g1 = 0.22 + 0.25 * lean,
    g2 = g1 + 0.28,
    g3 = g2 + 0.25;
  const CG = [1, 1.2, 1.3, 0.6, 0.8],
    CL = [1, 1.25, 1.15, 0.7, 0.95];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        o = q * TS;
      const grp = vn(i / 3.5 + 3, j / 2.5, s + 31);
      const z1 = Z1[q] - 0.5,
        z2 = Z2[q] - 0.5;
      let tone = (R(i, j, 30) + R(i, j, 31) - 1) * 0.6 + (grp - 0.5) * 0.7 + z1 * 1.1;
      let hue = clamp((R(i, j, 32) * 2 - 1) * 0.5 + z2 * 1.2, -1, 1);
      let cls = 0;
      if (isTile && PK[q] < share) {
        const c = clamp(R(i, j, 39) * 0.55 + clamp((vn(i / 5, j / 4, s + 33) - 0.5) * 2 + 0.5) * 0.45);
        cls = c < g1 ? 1 : c < g2 ? 2 : c < g3 ? 3 : 4;
      }
      let g = clamp((gcov - (1 - G[q])) * 1.2 + 0.5) * clamp(gcov * 1.6);
      const reach = isTile ? Math.min(lcov * 1.05, 0.4) : lcov;
      let l = lcov > 0.01 ? clamp((reach - L[q]) / Math.max(reach, 0.06) + 0.1) * clamp(lcov * 5) : 0;
      if (isTile) {
        l = clamp(l * (0.5 + 0.9 * R(i, j, 34)) * CL[cls]) * (0.35 + 0.65 * ss(0.2, 1.0, P.h - (j + 0.5) * ch));
        g = clamp(g * CG[cls]);
      }
      let m =
        mcov > 0.005
          ? clamp((mcov * 1.3 - (M[q] * 0.7 + (1 - MS[q]) * 0.3)) / Math.max(mcov, 0.04) + 0.3) * clamp(mcov * 15)
          : 0;
      if (isTile && m > 0) m = R(i, j, 40) < 0.2 + 0.3 * m ? 0.5 + 0.5 * m : 0;
      let dmg = isTile ? clamp((R(i, j, 35) - (0.95 - 0.4 * age)) * 3) * (0.3 + 0.7 * R(i, j, 36)) : 0;
      let crack = isTile && R(i, j, 37) < 0.015 + 0.05 * age ? 0.2 + 0.8 * R(i, j, 38) : 0;
      let fresh = 0;
      if (rep[q]) {
        fresh = 1;
        g *= 0.2;
        l = 0;
        m = 0;
        dmg = 0;
        crack = 0;
        tone = 0.3;
        cls = 0;
      }
      if (!isTile) {
        tone = D1[q];
        dmg = D2[q];
      }
      T[o + 8] = tone;
      T[o + 9] = isTile ? hue + cls * 10 : tr[q];
      T[o + 10] = g;
      T[o + 11] = l;
      T[o + 12] = m;
      T[o + 13] = dmg;
      T[o + 14] = clamp(soot[q]);
      const litter = clamp(tr[q] * (0.3 + 0.7 * G[q]) * 1.2 + (age > 0.6 ? 0.06 * G[q] : 0));
      T[o + 15] = isTile ? Math.min(crack, 0.99) + fresh * 2 + Math.round(litter * 9) * 10 : litter;
      if (!isTile) {
        T[o] = fl[q];
        T[o + 1] = near[q];
      }
    }
  return { ...S, A, lcov, mcov, gcov, trees: trm };
}
