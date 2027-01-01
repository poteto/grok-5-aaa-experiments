//
//
//
//
//

/*                                                                                               */
export const w1 = (a, b, c) => (a === b ? 1 : (c - b) / (c - a));
export const w2 = (b, c, d) => (d === c ? 1 : (c - b) / (d - b));

/*                                                 */
export function weights(a, b, c, d, t) {
  const t2 = t * t,
    t3 = t2 * t,
    h00 = 2 * t3 - 3 * t2 + 1,
    h10 = t3 - 2 * t2 + t,
    h01 = 3 * t2 - 2 * t3,
    h11 = t3 - t2;
  let ka = 0,
    kb = h00,
    kc = h01,
    kd = 0;
  if (a === b) {
    kc += h10;
    kb -= h10;
  } else {
    const g = h10 * w1(a, b, c);
    kc += g;
    ka -= g;
  }
  if (d === c) {
    kc += h11;
    kb -= h11;
  } else {
    const g = h11 * w2(b, c, d);
    kd += g;
    kb -= g;
  }
  return [ka, kb, kc, kd];
}

/* 
                                                                                         
                                
 */
export function tolerance(c, p, r, o) {
  const fx = c.target[0] - c.position[0],
    fy = c.target[1] - c.position[1],
    fz = c.target[2] - c.position[2],
    fl = Math.hypot(fx, fy, fz) || 1;
  const F = [fx / fl, fy / fl, fz / fl],
    U = c.up || [0, 1, 0];
  let rx = F[1] * U[2] - F[2] * U[1],
    ry = F[2] * U[0] - F[0] * U[2],
    rz = F[0] * U[1] - F[1] * U[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const ux = ry * F[2] - rz * F[1],
    uy = rz * F[0] - rx * F[2],
    uz = rx * F[1] - ry * F[0];
  const dx = p[0] - c.position[0],
    dy = p[1] - c.position[1],
    dz = p[2] - c.position[2];
  const z = dx * F[0] + dy * F[1] + dz * F[2],
    x = dx * rx + dy * ry + dz * rz,
    y = dx * ux + dy * uy + dz * uz;
  const ty = Math.tan(((c.fovY || 45) * Math.PI) / 360),
    tx = (ty * 16) / 9;
  //
  const dist = Math.max(0.3, Math.hypot(dx, dy, dz) - r * 0.6),
    pixel = (dist * ty) / 540;
  const m = r + 0.4; //
  const seen = z > -m && Math.abs(x) < z * tx + m * Math.hypot(1, tx) && Math.abs(y) < z * ty + m * Math.hypot(1, ty);
  const t = Math.min(o.hi, Math.max(o.lo, pixel * o.px));
  return seen ? t : Math.min(o.offHi, Math.max(t, t * o.off));
}

export const DEFAULTS = {
  px: 0.5,
  lo: 0.0005,
  hi: 0.003,
  off: 3,
  offHi: 0.006,
  step: 8,
  gain: 1.6,
  skip: 2,
  keep: 0,
  pts: 500,
  share: 0.01,
  hard: 4,
  guide: 1.5,
  recheck: true,
  fill: 2,
  ratio: 3,
};

/* 
                                                                                               
                                                                                                        
                                  
 */
export function chooseKeys(k, nv, take, tol, opt = {}, guide = null) {
  const o = { ...DEFAULTS, ...opt },
    S = new Array(k);
  let n = 0,
    worst = 0;
  const get = (j) => S[j] || (n++, (S[j] = take(j)));
  const stride = Math.max(1, Math.floor(nv / o.pts)),
    pts = [];
  for (let i = stride >> 1; i < nv; i += stride) pts.push(i * 3);
  const allow = Math.floor(pts.length * o.share),
    E = new Float32Array(pts.length);
  //
  const step = o.step,
    cells = Math.max(1, Math.round((k - 1) / step)),
    grid = [];
  for (let i = 0; i <= cells; i++) grid.push(Math.round((i * (k - 1)) / cells));
  for (const j of grid) get(j);
  if (!grid.some((j) => S[j].ok)) return null;
  const T = new Float32Array(k);
  for (const j of grid) T[j] = S[j].ok ? tol(j, S[j]) : o.hi;
  for (let i = 0; i + 1 < grid.length; i++) T.fill(Math.min(T[grid[i]], T[grid[i + 1]]), grid[i] + 1, grid[i + 1]);
  const limAt = (j) => T[j];
  //
  const prev = new Int32Array(k).fill(-1),
    next = new Int32Array(k).fill(-1);
  for (let i = 0; i < grid.length; i++) {
    prev[grid[i]] = i ? grid[i - 1] : grid[i];
    next[grid[i]] = i < grid.length - 1 ? grid[i + 1] : grid[i];
  }
  const insert = (b, m, c) => {
    prev[m] = b;
    next[m] = c;
    next[b] = m;
    prev[c] = m;
  };
  //
  const stray = (a, b, c, d, m, lim) => {
    const A = S[a],
      B = S[b],
      C = S[c],
      D = S[d],
      M = S[m];
    if (!A.ok || !B.ok || !C.ok || !D.ok || !M.ok) return B.ok === C.ok && C.ok === M.ok && !M.ok ? 0 : Infinity;
    const t = (m - b) / (c - b);
    if ((B.temp || C.temp || M.temp) && Math.abs(B.temp + (C.temp - B.temp) * t - M.temp) > (o.tempTol ?? 6))
      return Infinity;
    const [ka, kb2, kc, kd] = weights(a, b, c, d, t);
    const pa = A.P,
      pb = B.P,
      pc = C.P,
      pd = D.P,
      pm = M.P,
      L2 = lim * lim,
      H2 = L2 * o.hard * o.hard;
    let over = 0,
      top = 0;
    for (let q = 0; q < pts.length; q++) {
      const i = pts[q];
      const x = ka * pa[i] + kb2 * pb[i] + kc * pc[i] + kd * pd[i] - pm[i],
        y = ka * pa[i + 1] + kb2 * pb[i + 1] + kc * pc[i + 1] + kd * pd[i + 1] - pm[i + 1],
        z = ka * pa[i + 2] + kb2 * pb[i + 2] + kc * pc[i + 2] + kd * pd[i + 2] - pm[i + 2];
      const e = x * x + y * y + z * z;
      E[q] = e;
      if (e > top) {
        top = e;
        if (e > H2) return Infinity;
      }
      if (e > L2 && ++over > allow) return Infinity;
    }
    if (over) {
      E.sort();
      top = E[Math.max(0, E.length - 1 - allow)];
    }
    return Math.sqrt(top / L2);
  };
  let open = [];
  for (let i = 0; i + 1 < grid.length; i++) open.push([grid[i], grid[i + 1], Math.min(T[grid[i]], T[grid[i + 1]])]);
  //
  if (o.skip > 0) {
    const bend = new Float32Array(k);
    for (let i = 1; i < grid.length - 1; i++) {
      const b = grid[i - 1],
        m = grid[i],
        c = grid[i + 1];
      bend[m] = stray(i > 1 ? grid[i - 2] : b, b, c, i < grid.length - 2 ? grid[i + 2] : c, m, T[m] * o.skip);
    }
    bend[grid[0]] = bend[grid[1]] ?? 0;
    bend[grid[grid.length - 1]] = bend[grid[grid.length - 2]] ?? 0;
    open = open.filter(([b, c]) => !(bend[b] <= 1 && bend[c] <= 1));
  }
  //
  const guided = (a, b, c, d, lim) => {
    if (!guide) return false;
    const g = guide.n * 3,
      Q = guide.P,
      L2 = (lim * o.guide) ** 2;
    for (let j = b + 1; j < c; j++) {
      const [ka, kb, kc, kd] = weights(a, b, c, d, (j - b) / (c - b));
      const A = a * g,
        B = b * g,
        C = c * g,
        D = d * g,
        J = j * g;
      for (let i = 0; i < g; i += 3) {
        const x = ka * Q[A + i] + kb * Q[B + i] + kc * Q[C + i] + kd * Q[D + i] - Q[J + i],
          y = ka * Q[A + i + 1] + kb * Q[B + i + 1] + kc * Q[C + i + 1] + kd * Q[D + i + 1] - Q[J + i + 1],
          z = ka * Q[A + i + 2] + kb * Q[B + i + 2] + kc * Q[C + i + 2] + kd * Q[D + i + 2] - Q[J + i + 2];
        if (x * x + y * y + z * z > L2) return true;
      }
    }
    return false;
  };
  if (guide && o.skip > 0) {
    const had = new Set(open.map((q) => q[0]));
    for (let i = 0; i + 1 < grid.length; i++) {
      const b = grid[i],
        c = grid[i + 1],
        lim = Math.min(T[b], T[c]);
      if (!had.has(b) && guided(prev[b], b, c, next[c], lim)) open.push([b, c, lim]);
    }
    open.sort((x, y) => x[0] - y[0]);
  }
  while (open.length) {
    const todo = open.filter(([b, c]) => c - b >= 2);
    for (const [b, c] of todo) get((b + c) >> 1);
    const split = [];
    for (const [b, c, lim] of todo) {
      const m = (b + c) >> 1;
      //
      let e = c - b > 2 ? stray(prev[b], b, c, next[c], m, lim * o.gain) : 1;
      if (e <= 1 && c - b > 2 && guide) {
        const l = lim * o.gain;
        if (guided(prev[b], b, c, next[c], l)) e = Infinity;
      }
      split.push(e > 1 ? 1 : e > o.keep ? 2 : 0);
      if (e <= 1 && c - b > 2) worst = Math.max(worst, e * o.gain * lim);
    }
    open = [];
    todo.forEach(([b, c, lim], i) => {
      if (!split[i]) return;
      const m = (b + c) >> 1;
      insert(b, m, c);
      if (split[i] === 1) open.push([b, m, lim], [m, c, lim]);
    });
  }
  //
  if (guide && o.recheck)
    for (let pass = 0; pass < 4; pass++) {
      const more = [];
      for (let b = 0; next[b] !== b; b = next[b]) {
        const c = next[b];
        if (c - b < 2) continue;
        if (guided(prev[b], b, c, next[c], limAt(b))) more.push([b, c]);
      }
      if (!more.length) break;
      for (const [b, c] of more) {
        const m = (b + c) >> 1;
        get(m);
        insert(b, m, c);
      }
    }
  //
  if (o.fill)
    for (let pass = 0; pass < 3; pass++) {
      const more = [];
      for (let b = 0; next[b] !== b; b = next[b]) {
        const c = next[b],
          L = c - b;
        if (L < 2) continue;
        const l = prev[b] !== b ? b - prev[b] : 99,
          r = next[c] !== c ? next[c] - c : 99;
        if (Math.max(l, r) * o.fill <= L || (o.ratio && Math.min(l, r) * o.ratio < L)) more.push([b, c]);
      }
      if (!more.length) break;
      for (const [b, c] of more) {
        const m = (b + c) >> 1;
        get(m);
        insert(b, m, c);
      }
    }
  const keys = [];
  for (let j = 0; ; j = next[j]) {
    keys.push(j);
    if (next[j] === j) break;
  }
  return { keys, S, n, worst };
}

const JOINTS = ['head', 'chest', 'handL', 'handR', 'elbowL', 'elbowR', 'kneeL', 'kneeR', 'footL', 'footR'];
/*                                                                                                                */
export function jointGuide(host, shot, k, rate, mat) {
  const m = /(?:^|\/)astro\.([A-Za-z0-9]+)(?:\.glove[LR])?$/.exec(String(host)),
    crew = m && globalThis.__outside?.[shot]?.crew;
  if (!crew?.joints || !crew.ids?.includes(m[1])) return null;
  const at = (j) => crew.joints(Math.min(j / rate, (k - 1) / rate - 1e-4), m[1]);
  const j0 = at(0) || at(k >> 1);
  if (!j0) return null;
  const names = JOINTS.filter((q) => j0[q]);
  if (names.length < 4) return null;
  const n = names.length,
    P = new Float32Array(k * n * 3);
  for (let j = 0; j < k; j++) {
    const J = at(j),
      M = mat(j);
    if (!J || !M) return null;
    for (let i = 0; i < n; i++) {
      const p = J[names[i]];
      if (!p) return null;
      const x = p[0] - M[12],
        y = p[1] - M[13],
        z = p[2] - M[14],
        o = (j * n + i) * 3;
      P[o] = M[0] * x + M[1] * y + M[2] * z;
      P[o + 1] = M[4] * x + M[5] * y + M[6] * z;
      P[o + 2] = M[8] * x + M[9] * y + M[10] * z;
      if (Math.abs(P[o]) + Math.abs(P[o + 1]) + Math.abs(P[o + 2]) > 50) return null;
    }
  }
  return { n, P };
}

/*                                                                                       */
export function expand(r, n, data, off, mark) {
  const K = r.keys,
    S = r.S,
    N = n * 3;
  for (let i = 0; i < K.length; i++) {
    const b = K[i],
      B = S[b];
    data.set(B.P, (off + b) * N);
    mark(off + b, B.temp);
    if (i === K.length - 1) break;
    const c = K[i + 1];
    if (c - b < 2) continue;
    const a = K[Math.max(0, i - 1)],
      d = K[Math.min(K.length - 1, i + 2)],
      pa = S[a].P,
      pb = B.P,
      pc = S[c].P,
      pd = S[d].P;
    for (let j = b + 1; j < c; j++) {
      const t = (j - b) / (c - b),
        [ka, kb, kc, kd] = weights(a, b, c, d, t),
        o = (off + j) * N;
      for (let q = 0; q < N; q++) data[o + q] = ka * pa[q] + kb * pb[q] + kc * pc[q] + kd * pd[q];
      mark(off + j, B.temp + (S[c].temp - B.temp) * t);
    }
  }
  return true;
}
