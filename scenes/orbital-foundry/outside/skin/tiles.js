//
//
//

export const SQ3 = Math.sqrt(3);

export function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
export function cellHash(i, j, s) {
  return pcg(((Math.imul(i | 0, 1597334677) >>> 0) ^ pcg(((Math.imul(j | 0, 3812015801) >>> 0) ^ s) >>> 0)) >>> 0);
}
export const r4 = (h) => {
  const g = pcg((h ^ 0x9e3779b9) >>> 0);
  return [(h & 65535) / 65535, (h >>> 16) / 65535, (g & 65535) / 65535, (g >>> 16) / 65535];
};

//
export const CORNER = [
  [2, 0],
  [1, 1],
  [-1, 1],
  [-2, 0],
  [-1, -1],
  [1, -1],
];
//
export const ACROSS = [
  [1, 1],
  [0, 2],
  [-1, 1],
  [-1, -1],
  [0, -2],
  [1, -1],
];
export const odd = (i) => i & 1;
export const jOf = (i, vs) => (vs - odd(i)) / 2;

/*                                   */
export function meridian(pr, n = 1200) {
  const X = new Float64Array(n + 1),
    S = new Float64Array(n + 1),
    Rr = new Float64Array(n + 1);
  for (let k = 0; k <= n; k++) {
    //
    const t = k / n,
      x = pr.x0 + (pr.x1 - pr.x0) * (1 - (1 - t) ** 1.5);
    X[k] = x;
    Rr[k] = pr.radius(x, pr.centre);
    if (k) S[k] = S[k - 1] + Math.hypot(x - X[k - 1], Rr[k] - Rr[k - 1]);
  }
  const find = (A, v) => {
    let lo = 0,
      hi = n;
    if (v <= A[0]) return 0;
    if (v >= A[n]) return n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (A[m] <= v) lo = m;
      else hi = m;
    }
    return lo;
  };
  const lerp = (A, B, v) => {
    const k = find(A, v),
      t = (v - A[k]) / Math.max(1e-12, A[k + 1] - A[k]);
    return B[k] + (B[k + 1] - B[k]) * Math.min(1, Math.max(0, t));
  };
  return { len: S[n], sOf: (x) => lerp(X, S, x), xOf: (s) => lerp(S, X, s), rOf: (s) => lerp(S, Rr, s) };
}

/* 
                                                                                                          
                                                                                                        
                                                                                             
 */
export function bands(
  pr,
  M,
  P,
  { shrink = 0.64, conf = 0.85, tipR = 0.7, breaks = [], small = 0.72, smallLen = 0.62, splits = [] } = {},
) {
  const du = (P * SQ3) / 2,
    out = [];
  let s = 0;
  while (s < M.len && !(pr.half(M.xOf(s)) > 0)) s += 0.1;
  //
  const plan = [];
  for (const x of [...breaks].sort((a, b) => a - b)) {
    const c = M.sOf(x);
    if (c - smallLen / 2 > s + 1 && c + smallLen / 2 < M.len - 3)
      plan.push({ a: c - smallLen / 2, b: c + smallLen / 2 });
  }
  const stops = splits
    .map((x) => M.sOf(x))
    .filter((v) => v > s + 0.5 && v < M.len - 0.5)
    .sort((a, b) => a - b);
  let idx = 0,
    big = 0;
  const add = (s0, s1, sc, first) => {
    let rmin = 1e9,
      rmax = 0;
    for (let q = 0; q <= 32; q++) {
      const r = M.rOf(s0 + ((s1 - s0) * q) / 32);
      rmin = Math.min(rmin, r);
      rmax = Math.max(rmax, r);
    }
    const rm = first ? rmax : Math.sqrt(rmax * rmin),
      N = Math.max(6, Math.round((2 * Math.PI * rm) / (P * sc))),
      Rb = (N * P) / (2 * Math.PI);
    const n = Math.max(8, Math.ceil((s1 - s0) / 0.05)),
      U = new Float64Array(n + 1),
      ds = (s1 - s0) / n;
    for (let k = 1; k <= n; k++)
      U[k] = U[k - 1] + (ds / sc) * ((Rb * sc) / Math.max(M.rOf(s0 + (k - 0.5) * ds), 0.05)) ** conf;
    const cols = Math.max(2, Math.round(U[n] / du)),
      k = (cols * du) / U[n];
    for (let q = 0; q <= n; q++) U[q] *= k;
    const uOf = (ss) => {
      const f = Math.min(n - 1e-9, Math.max(0, (ss - s0) / ds)),
        q = Math.floor(f);
      return U[q] + (U[q + 1] - U[q]) * (f - q);
    };
    const sOf = (u) => {
      let lo = 0,
        hi = n;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (U[m] <= u) lo = m;
        else hi = m;
      }
      return s0 + ds * (lo + (u - U[lo]) / Math.max(1e-12, U[hi] - U[lo]));
    };
    let full = true,
      hmax = 0;
    for (let q = 0; q <= 16; q++) {
      const h = pr.half(M.xOf(s0 + 1e-3 + ((s1 - s0 - 2e-3) * q) / 16));
      hmax = Math.max(hmax, h);
      if (h < 179.5) full = false;
    }
    out.push({
      idx,
      s0,
      s1,
      Rb,
      N,
      cols,
      u1: cols * du,
      uOf,
      sOf,
      full,
      hmax,
      sc,
      small: sc < 1,
      seed: 101 + idx * 7919,
    });
    idx++;
  };
  while (s < M.len - 0.05) {
    const r0 = M.rOf(s);
    if (r0 < tipR) break;
    const pl = plan.find((q) => q.a > s - 1e-6);
    if (pl && Math.abs(pl.a - s) < 1e-3) {
      add(s, pl.b, small, r0 > pr.R * 0.97);
      s = pl.b;
      continue;
    }
    let e = s,
      rmax = r0;
    const first = r0 > pr.R * 0.97;
    const lim = first ? 0.86 : pr.half(M.xOf(s + 0.01)) >= 179.5 ? shrink * 0.8 : shrink;
    let stop = M.len;
    if (pl) stop = pl.a;
    const sp = stops.find((v) => v > s + 0.3);
    if (sp !== undefined) stop = Math.min(stop, sp);
    let hit = false;
    while (e < stop) {
      const r = M.rOf(e + 0.05);
      if (r < Math.max(r0, rmax) * lim || r < tipR * 0.75) break;
      rmax = Math.max(rmax, r);
      e += 0.05;
      if (e >= stop) {
        e = stop;
        hit = true;
        break;
      }
      if (!(pr.half(M.xOf(e)) > 0)) break;
    }
    if (!hit && stop < M.len && stop - e < 1.2) e = stop;
    e = Math.min(e, M.len);
    if (e - s < 0.3) break;
    add(s, e, 1, first);
    big++;
    s = e;
    if (!(pr.half(M.xOf(Math.min(M.len, s + 0.1))) > 0)) break;
  }
  return out;
}
