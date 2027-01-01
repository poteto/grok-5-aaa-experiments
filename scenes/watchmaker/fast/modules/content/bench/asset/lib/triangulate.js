export function signedArea(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i],
      q = poly[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
export function triangulate(outer, holes = []) {
  const pts = [];
  const idxOuter = [];
  outer.forEach((p) => {
    idxOuter.push(pts.length);
    pts.push(p);
  });
  let ring = idxOuter.slice();
  if (signedArea(outer) < 0) ring.reverse();
  const holeRings = holes
    .map((h) => {
      const r = h.map((p) => {
        pts.push(p);
        return pts.length - 1;
      });
      if (signedArea(h) > 0) r.reverse();
      return r;
    })
    .filter((r) => r.length >= 3);
  holeRings.sort((a, b) => maxX(b, pts) - maxX(a, pts));
  for (const h of holeRings) ring = bridge(ring, h, pts);
  return earClip(ring, pts);
}
function maxX(r, pts) {
  let m = -Infinity;
  for (const i of r) m = Math.max(m, pts[i][0]);
  return m;
}
function bridge(ring, hole, pts) {
  let hi = 0;
  for (let i = 1; i < hole.length; i++) if (pts[hole[i]][0] > pts[hole[hi]][0]) hi = i;
  const M = pts[hole[hi]];
  let bestX = Infinity,
    bestEdge = -1;
  for (let i = 0; i < ring.length; i++) {
    const a = pts[ring[i]],
      b = pts[ring[(i + 1) % ring.length]];
    if (a[1] > M[1] === b[1] > M[1]) continue;
    const x = a[0] + ((M[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
    if (x >= M[0] - 1e-12 && x < bestX) {
      bestX = x;
      bestEdge = i;
    }
  }
  let cand;
  if (bestEdge < 0) {
    let bd = Infinity;
    ring.forEach((v, i) => {
      const d = (pts[v][0] - M[0]) ** 2 + (pts[v][1] - M[1]) ** 2;
      if (d < bd) {
        bd = d;
        cand = i;
      }
    });
  } else {
    const i0 = bestEdge,
      i1 = (bestEdge + 1) % ring.length;
    cand = pts[ring[i0]][0] > pts[ring[i1]][0] ? i0 : i1;
    const P = pts[ring[cand]];
    const I = [bestX, M[1]];
    let bestAng = Infinity,
      bestD = Infinity;
    for (let i = 0; i < ring.length; i++) {
      if (i === cand) continue;
      const v = pts[ring[i]];
      if (v[0] < M[0]) continue;
      if (!inTri(v, M, I, P) && !inTri(v, M, P, I)) continue;
      const prev = pts[ring[(i - 1 + ring.length) % ring.length]],
        next = pts[ring[(i + 1) % ring.length]];
      if (cross(prev, v, next) > 0) continue;
      const ang = Math.abs(Math.atan2(v[1] - M[1], v[0] - M[0]));
      const d = (v[0] - M[0]) ** 2 + (v[1] - M[1]) ** 2;
      if (ang < bestAng - 1e-9 || (Math.abs(ang - bestAng) < 1e-9 && d < bestD)) {
        bestAng = ang;
        bestD = d;
        cand = i;
      }
    }
  }
  const cv = ring[cand];
  for (let i = 0; i < ring.length; i++) {
    if (ring[i] !== cv && !(pts[ring[i]][0] === pts[cv][0] && pts[ring[i]][1] === pts[cv][1])) continue;
    if (inWedge(ring, i, M, pts)) {
      cand = i;
      break;
    }
  }
  const out = [];
  for (let i = 0; i <= cand; i++) out.push(ring[i]);
  for (let k = 0; k <= hole.length; k++) out.push(hole[(hi + k) % hole.length]);
  out.push(ring[cand]);
  for (let i = cand + 1; i < ring.length; i++) out.push(ring[i]);
  return out;
}
function inWedge(ring, i, M, pts) {
  const a = pts[ring[(i - 1 + ring.length) % ring.length]],
    b = pts[ring[i]],
    c = pts[ring[(i + 1) % ring.length]];
  if (cross(a, b, c) >= 0) return cross(a, b, M) >= 0 && cross(b, c, M) >= 0;
  return cross(a, b, M) >= 0 || cross(b, c, M) >= 0;
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function inTri(p, a, b, c) {
  const d1 = cross(a, b, p),
    d2 = cross(b, c, p),
    d3 = cross(c, a, p);
  const neg = d1 < 0 || d2 < 0 || d3 < 0,
    pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
function earClip(ring, pts) {
  const out = [];
  let V = ring.slice();
  V = V.filter((v, i) => !same(pts[v], pts[V[(i + 1) % V.length]]));
  const n0 = V.length,
    prev = new Int32Array(n0),
    next = new Int32Array(n0),
    X = new Float64Array(n0),
    Y = new Float64Array(n0);
  const state = new Int32Array(n0).fill(-3),
    Q = new Float64Array(n0);
  for (let i = 0; i < n0; i++) {
    prev[i] = (i + n0 - 1) % n0;
    next[i] = (i + 1) % n0;
    X[i] = pts[V[i]][0];
    Y[i] = pts[V[i]][1];
  }
  const blocks = (k, ia, ib, ic, a, b, c) => {
    const ik = V[k];
    if (ik === V[ia] || ik === V[ib] || ik === V[ic]) return false;
    const px = X[k],
      py = Y[k];
    if ((px === a[0] && py === a[1]) || (px === b[0] && py === b[1]) || (px === c[0] && py === c[1])) return false;
    return inTri(pts[ik], a, b, c);
  };
  const rate = (i) => {
    const ia = prev[i],
      ic = next[i],
      a = pts[V[ia]],
      b = pts[V[i]],
      c = pts[V[ic]];
    const cr = cross(a, b, c);
    if (cr <= 1e-14) {
      state[i] = -2;
      return;
    }
    const e = 1e-7 * (1 + Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(c[0] - b[0]) + Math.abs(c[1] - b[1]));
    const x0 = Math.min(a[0], b[0], c[0]) - e,
      x1 = Math.max(a[0], b[0], c[0]) + e,
      y0 = Math.min(a[1], b[1], c[1]) - e,
      y1 = Math.max(a[1], b[1], c[1]) + e;
    for (let k = next[ic]; k !== ia; k = next[k]) {
      const px = X[k],
        py = Y[k];
      if (px < x0 || px > x1 || py < y0 || py > y1) continue;
      if (blocks(k, ia, i, ic, a, b, c)) {
        state[i] = k;
        return;
      }
    }
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]),
      l2 = Math.hypot(c[0] - b[0], c[1] - b[1]),
      l3 = Math.hypot(a[0] - c[0], a[1] - c[1]);
    Q[i] = cr / (l1 * l1 + l2 * l2 + l3 * l3);
    state[i] = -1;
  };
  let head = 0,
    n = n0,
    guard = 0;
  const drop = (k) => {
    const p = prev[k],
      q = next[k];
    next[p] = q;
    prev[q] = p;
    if (head === k) head = q;
    n--;
    state[p] = -3;
    state[q] = -3;
    for (let i = head, c = 0; c < n; c++, i = next[i]) if (state[i] === k) state[i] = -3;
  };
  while (n > 3 && guard++ < 100000) {
    let best = -1,
      top = -Infinity,
      found = 0;
    for (let i = head, c = 0; c < n; c++, i = next[i]) {
      if (state[i] === -3) rate(i);
      if (state[i] !== -1) continue;
      if (Q[i] > top) {
        top = Q[i];
        best = i;
      }
      if (++found > 24) break;
    }
    if (best >= 0) {
      out.push(V[prev[best]], V[best], V[next[best]]);
      drop(best);
      continue;
    }
    let k = -1;
    for (let i = head, c = 0; c < n; c++, i = next[i])
      if (Math.abs(cross(pts[V[prev[i]]], pts[V[i]], pts[V[next[i]]])) < 1e-12) {
        k = i;
        break;
      }
    if (k >= 0) {
      drop(k);
      continue;
    }
    for (let i = next[head], c = 1; c < n - 1; c++, i = next[i]) out.push(V[head], V[i], V[next[i]]);
    return out;
  }
  if (n === 3) {
    const a = V[head],
      b = V[next[head]],
      c = V[next[next[head]]];
    if (cross(pts[a], pts[b], pts[c]) > 0) out.push(a, b, c);
  }
  return out;
}
