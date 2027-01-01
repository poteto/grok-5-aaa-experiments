import * as __L1 from '../../lib/l1snap.js';

var reduce__w;
export function reduce(...a) {
  return (reduce__w ||= __L1.cached('handReduce', reduce__0))(...a);
}
function reduce__0(src, poses, stops, opt = {}) {
  const { n, UV, weld } = src,
    I0 = src.softIdx || src.idx,
    T = I0.length / 3;
  const C = Int32Array.from(I0),
    part = new Int32Array(T),
    alive = new Uint8Array(T).fill(1);
  const left = src.parts.map((p) => p.count / 3),
    floor = left.map((c) => Math.min(c, Math.max(8, Math.round(c * 0.04))));
  src.parts.forEach((p, k) => part.fill(k, p.start / 3, Math.min(T, (p.start + p.count) / 3)));
  const regOf = new Int32Array(n).fill(-1);
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) regOf[C[t * 3 + k]] = src.parts[part[t]].region;
  const chart = new Int32Array(n).fill(-1),
    head = new Int32Array(n).fill(-1),
    next = new Int32Array(n).fill(-1);
  for (let t = 0; t < T * 3; t++) {
    const v = C[t];
    if (chart[v] >= 0) continue;
    let c = head[weld[v]];
    while (
      c >= 0 &&
      (regOf[c] !== regOf[v] ||
        Math.abs(UV[c * 2] - UV[v * 2]) > 5e-5 ||
        Math.abs(UV[c * 2 + 1] - UV[v * 2 + 1]) > 5e-5)
    )
      c = next[c];
    if (c < 0) {
      c = v;
      next[v] = head[weld[v]];
      head[weld[v]] = v;
    }
    chart[v] = c;
  }
  const ring = new Array(n);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      const w = weld[C[t * 3 + k]];
      (ring[w] ||= []).push(t);
    }
  const W = (i) => weld[C[i]];
  const at = (t, w) => (W(t * 3) === w ? 0 : W(t * 3 + 1) === w ? 1 : 2);
  const NP = poses.length,
    QS = 11,
    Q = poses.map(() => new Float64Array(n * QS));
  const plane = (q, o, a, b, c, d, w) => {
    q[o] += w * a * a;
    q[o + 1] += w * a * b;
    q[o + 2] += w * a * c;
    q[o + 3] += w * a * d;
    q[o + 4] += w * b * b;
    q[o + 5] += w * b * c;
    q[o + 6] += w * b * d;
    q[o + 7] += w * c * c;
    q[o + 8] += w * c * d;
    q[o + 9] += w * d * d;
  };
  const err = (q, o, r, x, y, z) => {
    return Math.max(
      0,
      (q[o] + q[r]) * x * x +
        2 * (q[o + 1] + q[r + 1]) * x * y +
        2 * (q[o + 2] + q[r + 2]) * x * z +
        2 * (q[o + 3] + q[r + 3]) * x +
        (q[o + 4] + q[r + 4]) * y * y +
        2 * (q[o + 5] + q[r + 5]) * y * z +
        2 * (q[o + 6] + q[r + 6]) * y +
        (q[o + 7] + q[r + 7]) * z * z +
        2 * (q[o + 8] + q[r + 8]) * z +
        q[o + 9] +
        q[r + 9],
    );
  };
  const nrm = (P, a, b, c, o) => {
    a *= 3;
    b *= 3;
    c *= 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    o[0] = uy * vz - uz * vy;
    o[1] = uz * vx - ux * vz;
    o[2] = ux * vy - uy * vx;
    return Math.hypot(o[0], o[1], o[2]);
  };
  const f0 = [0, 0, 0],
    f1 = [0, 0, 0];
  const weight = opt.weight || (() => 1);
  for (let t = 0; t < T; t++) {
    const a = W(t * 3),
      b = W(t * 3 + 1),
      c = W(t * 3 + 2),
      wt = weight(src.parts[part[t]], a);
    for (let p = 0; p < NP; p++) {
      const P = poses[p],
        l = nrm(P, a, b, c, f0);
      if (l < 1e-14) continue;
      const x = f0[0] / l,
        y = f0[1] / l,
        z = f0[2] / l,
        d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]);
      for (const v of [a, b, c]) {
        plane(Q[p], v * QS, x, y, z, d, l * wt);
        Q[p][v * QS + 10] += l;
      }
    }
  }
  const edges = new Map(),
    ek = (a, b) => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      let i = t * 3 + k,
        j = t * 3 + ((k + 1) % 3);
      if (W(i) > W(j)) [i, j] = [j, i];
      const key = ek(W(i), W(j)),
        e = edges.get(key);
      if (!e) edges.set(key, { t, i, j, c: 1, seam: false });
      else {
        e.c++;
        if (chart[C[e.i]] !== chart[C[i]] || chart[C[e.j]] !== chart[C[j]]) e.seam = true;
      }
    }
  const seams = new Map();
  const link = (a, b) => {
    (seams.get(a) || seams.set(a, new Set()).get(a)).add(b);
    (seams.get(b) || seams.set(b, new Set()).get(b)).add(a);
  };
  const lock = new Uint8Array(n),
    into = Int32Array.from({ length: n }, (_, i) => i);
  for (const e of edges.values()) {
    const a = W(e.i),
      b = W(e.j);
    if (e.c > 2 || a === b) {
      lock[a] = lock[b] = 1;
      continue;
    }
    if (e.c === 2 && !e.seam) continue;
    link(a, b);
    for (let p = 0; p < NP; p++) {
      const P = poses[p],
        l = nrm(P, W(e.t * 3), W(e.t * 3 + 1), W(e.t * 3 + 2), f0);
      if (l < 1e-14) continue;
      const ex = P[b * 3] - P[a * 3],
        ey = P[b * 3 + 1] - P[a * 3 + 1],
        ez = P[b * 3 + 2] - P[a * 3 + 2],
        ee = ex * ex + ey * ey + ez * ez;
      let x = ey * f0[2] - ez * f0[1],
        y = ez * f0[0] - ex * f0[2],
        z = ex * f0[1] - ey * f0[0];
      const m = Math.hypot(x, y, z) || 1;
      x /= m;
      y /= m;
      z /= m;
      const d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]),
        w = ee * (e.c === 1 ? 4 : 1.5);
      plane(Q[p], a * QS, x, y, z, d, w);
      plane(Q[p], b * QS, x, y, z, d, w);
    }
  }
  for (const [a, s] of seams) if (s.size !== 2) lock[a] = 1;
  const mark = new Int32Array(n);
  let tick = 0;
  const near = (a, out = []) => {
    out.length = 0;
    tick++;
    mark[a] = tick;
    const R = ring[a];
    for (let i = 0; i < R.length; i++)
      for (let k = 0; k < 3; k++) {
        const w = W(R[i] * 3 + k);
        if (mark[w] !== tick) {
          mark[w] = tick;
          out.push(w);
        }
      }
    return out;
  };
  const scratch = [];
  const P0 = poses[0];
  const cost = (a, b) => {
    let worst = 0;
    for (let p = 0; p < NP; p++) {
      const q = Q[p],
        P = poses[p],
        area = q[a * QS + 10] + q[b * QS + 10] || 1;
      worst = Math.max(worst, err(q, a * QS, b * QS, P[b * 3], P[b * 3 + 1], P[b * 3 + 2]) / area);
    }
    const l2 =
      (P0[a * 3] - P0[b * 3]) ** 2 + (P0[a * 3 + 1] - P0[b * 3 + 1]) ** 2 + (P0[a * 3 + 2] - P0[b * 3 + 2]) ** 2;
    return worst + 2e-4 * l2;
  };
  const H = [],
    stamp = new Int32Array(n);
  const push = (e) => {
    let i = H.length;
    H.push(e);
    while (i) {
      const p = (i - 1) >> 1;
      if (H[p][0] <= e[0]) break;
      H[i] = H[p];
      i = p;
    }
    H[i] = e;
  };
  const pop = () => {
    const top = H[0],
      e = H.pop();
    if (H.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= H.length) break;
        if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++;
        if (H[c][0] >= e[0]) break;
        H[i] = H[c];
        i = c;
      }
      H[i] = e;
    }
    return top;
  };
  const offer = (a) => {
    stamp[a]++;
    if (lock[a] || !ring[a]?.length) return;
    let best = Infinity,
      to = -1;
    const S = seams.get(a);
    if (S) {
      for (const b of S) {
        const c = cost(a, b);
        if (c < best) {
          best = c;
          to = b;
        }
      }
    } else {
      const L = near(a, scratch);
      for (let i = 0; i < L.length; i++) {
        const c = cost(a, L[i]);
        if (c < best) {
          best = c;
          to = L[i];
        }
      }
    }
    if (to >= 0) push([best, a, to, stamp[a]]);
  };
  const uvArea = (i, j, k) =>
    (UV[j * 2] - UV[i * 2]) * (UV[k * 2 + 1] - UV[i * 2 + 1]) -
    (UV[j * 2 + 1] - UV[i * 2 + 1]) * (UV[k * 2] - UV[i * 2]);
  const collapse = (a, b, maxEdge) => {
    const R = ring[a],
      gone = [],
      stay = [],
      map = new Map();
    for (const t of R) {
      const i = at(t, a),
        j = (i + 1) % 3,
        k = (i + 2) % 3,
        cj = C[t * 3 + j],
        ck = C[t * 3 + k];
      if (weld[cj] === b || weld[ck] === b) {
        gone.push(t);
        map.set(chart[C[t * 3 + i]], weld[cj] === b ? cj : ck);
      } else stay.push(t);
    }
    if (!gone.length) return -1;
    const S = seams.get(a);
    if (!S && gone.length !== 2) return -1;
    const na = near(a, scratch).slice(),
      nb = near(b, scratch);
    let shared = 0;
    for (const w of na) if (w !== b && mark[w] === tick) shared++;
    if (shared !== gone.length) return -1;
    for (const t of gone) if (left[part[t]] - gone.length < floor[part[t]]) return -1;
    const lim = maxEdge * maxEdge;
    for (const t of stay) {
      const i = at(t, a),
        v = [C[t * 3], C[t * 3 + 1], C[t * 3 + 2]],
        to = map.get(chart[v[i]]);
      if (to === undefined) return -1;
      const w = [weld[v[0]], weld[v[1]], weld[v[2]]],
        u = w.slice();
      u[i] = b;
      for (let k = 1; k < 3; k++) {
        const o = w[(i + k) % 3] * 3;
        if ((P0[o] - P0[b * 3]) ** 2 + (P0[o + 1] - P0[b * 3 + 1]) ** 2 + (P0[o + 2] - P0[b * 3 + 2]) ** 2 > lim)
          return -1;
      }
      for (let p = 0; p < NP; p++) {
        const l0 = nrm(poses[p], w[0], w[1], w[2], f0),
          l1 = nrm(poses[p], u[0], u[1], u[2], f1);
        if (l1 < 1e-10 || f0[0] * f1[0] + f0[1] * f1[1] + f0[2] * f1[2] < 0.4 * l0 * l1) return -1;
      }
      const s0 = uvArea(v[0], v[1], v[2]);
      v[i] = to;
      const s1 = uvArea(v[0], v[1], v[2]);
      if (s0 * s1 < 0 && Math.abs(s0) > 1e-9) return -1;
    }
    for (const t of gone) {
      alive[t] = 0;
      left[part[t]]--;
      for (let k = 0; k < 3; k++) {
        const w = W(t * 3 + k);
        if (w !== a) {
          const L = ring[w];
          L.splice(L.indexOf(t), 1);
        }
      }
    }
    for (const t of stay) {
      const i = t * 3 + at(t, a);
      C[i] = map.get(chart[C[i]]);
      ring[b].push(t);
    }
    ring[a] = [];
    into[a] = b;
    for (let p = 0; p < NP; p++) for (let k = 0; k < QS; k++) Q[p][b * QS + k] += Q[p][a * QS + k];
    if (S) {
      seams.delete(a);
      seams.get(b).delete(a);
      for (const o of S)
        if (o !== b) {
          seams.get(o).delete(a);
          link(o, b);
        }
    }
    return gone.length;
  };
  let count = T,
    worst = 0;
  const out = [];
  stops.forEach((stop, si) => {
    const maxEdge = (opt.maxEdge || 0.03) * (1 + 0.5 * si);
    H.length = 0;
    for (let a = 0; a < n; a++) if (ring[a]?.length) offer(a);
    while (count > stop && H.length) {
      const [c, a, b, s] = pop();
      if (s !== stamp[a] || !ring[a].length || !ring[b].length) continue;
      let g = collapse(a, b, maxEdge),
        used = c,
        to = b;
      if (g < 0) {
        const alt = [...(seams.get(a) || near(a))]
          .filter((x) => x !== b)
          .map((x) => [cost(a, x), x])
          .sort((x, y) => x[0] - y[0]);
        for (const [c2, x] of alt.slice(0, 3)) {
          if (c2 > c * 4 + 1e-7) break;
          g = collapse(a, x, maxEdge);
          if (g >= 0) {
            used = c2;
            to = x;
            break;
          }
        }
        if (g < 0) continue;
      }
      count -= g;
      worst = Math.max(worst, used);
      offer(to);
      const L = near(to);
      for (let i = 0; i < L.length; i++) if (count < 9000 || (i + count) % 3 === 0) offer(L[i]);
    }
    const lists = src.parts.map(() => []);
    for (let t = 0; t < T; t++) if (alive[t]) lists[part[t]].push(C[t * 3], C[t * 3 + 1], C[t * 3 + 2]);
    const owner = Int32Array.from(into);
    for (let i = 0; i < n; i++) {
      let r = owner[i];
      while (owner[r] !== r) r = owner[r];
      owner[i] = r;
    }
    out.push({ lists, count, error: Math.sqrt(worst), owner });
  });
  return out;
}
