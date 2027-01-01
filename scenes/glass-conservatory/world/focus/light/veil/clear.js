import {
  buildModel,
  killComp,
  writeBack,
  toVolumes,
  volD,
  boxHit,
  Mask,
  planModel,
  tubeAxis,
  roleOf,
  hasModes,
  xformAll,
  ptTri2,
  LEAF,
  WOOD,
  CLUMP,
} from '../../../physics/settle-mesh.js';
const TT = new Float64Array(9),
  sq = (x) => x * x;
function triIn(V, P, a, b, c) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2];
  if (!V.min && V.l2 < 1e-12) {
    const o = V.a,
      x = o[0] - ax,
      y = o[1] - ay,
      z = o[2] - az,
      r = V.r0 > V.r1 ? V.r0 : V.r1;
    const bx = P[b] - ax,
      by = P[b + 1] - ay,
      bz = P[b + 2] - az,
      cx = P[c] - ax,
      cy = P[c + 1] - ay,
      cz = P[c + 2] - az;
    const e = Math.abs(bx) + Math.abs(by) + Math.abs(bz),
      f = Math.abs(cx) + Math.abs(cy) + Math.abs(cz),
      R = r + (e > f ? e : f),
      d2 = x * x + y * y + z * z;
    if (d2 > R * R) return false;
    if (d2 < r * r) return true;
    TT[0] = ax;
    TT[1] = ay;
    TT[2] = az;
    TT[3] = P[b];
    TT[4] = P[b + 1];
    TT[5] = P[b + 2];
    TT[6] = P[c];
    TT[7] = P[c + 1];
    TT[8] = P[c + 2];
    return ptTri2(o[0], o[1], o[2], TT, 0) < r * r;
  }
  const e = Math.max(
    Math.abs(ax - P[b]) + Math.abs(ay - P[b + 1]) + Math.abs(az - P[b + 2]),
    Math.abs(ax - P[c]) + Math.abs(ay - P[c + 1]) + Math.abs(az - P[c + 2]),
    Math.abs(P[b] - P[c]) + Math.abs(P[b + 1] - P[c + 1]) + Math.abs(P[b + 2] - P[c + 2]),
  );
  const cx = (ax + P[b] + P[c]) / 3,
    cy = (ay + P[b + 1] + P[c + 1]) / 3,
    cz = (az + P[b + 2] + P[c + 2]) / 3,
    dc = volD(V, cx, cy, cz);
  if (dc < 0) return true;
  if (dc > e * 0.7) return false;
  if (volD(V, ax, ay, az) < 0 || volD(V, P[b], P[b + 1], P[b + 2]) < 0 || volD(V, P[c], P[c + 1], P[c + 2]) < 0)
    return true;
  if (V.min)
    return (
      e > 0.01 &&
      (volD(V, cx, cy, cz) < 0 ||
        volD(V, (P[a] + P[b]) / 2, (P[a + 1] + P[b + 1]) / 2, (P[a + 2] + P[b + 2]) / 2) < 0 ||
        volD(V, (P[c] + P[b]) / 2, (P[c + 1] + P[b + 1]) / 2, (P[c + 2] + P[b + 2]) / 2) < 0 ||
        volD(V, (P[a] + P[c]) / 2, (P[a + 1] + P[c + 1]) / 2, (P[a + 2] + P[c + 2]) / 2) < 0)
    );
  for (let k = 0; k < 3; k++) {
    TT[k] = P[a + k];
    TT[3 + k] = P[b + k];
    TT[6 + k] = P[c + k];
  }
  const D = V.d,
    L = Math.sqrt(V.l2),
    R = Math.max(V.r0, V.r1),
    t = ((cx - V.a[0]) * D[0] + (cy - V.a[1]) * D[1] + (cz - V.a[2]) * D[2]) / V.l2;
  const w = (e + (V.taper ? R * 1.5 : 0)) / L,
    t0 = Math.max(0, t - w),
    t1 = Math.min(1, t + w),
    step = Math.max(0.004, Math.min(V.r0, V.r1) * 0.5) / L,
    n = Math.min(200, Math.max(1, Math.ceil((t1 - t0) / step)));
  for (let i = 0; i <= n; i++) {
    const u = t0 + ((t1 - t0) * i) / n,
      r = V.r0 + (V.r1 - V.r0) * u;
    if (ptTri2(V.a[0] + D[0] * u, V.a[1] + D[1] * u, V.a[2] + D[2] * u, TT, 0) < r * r) return true;
  }
  return false;
}
function compIn(M, c, Vs) {
  const m = M.meshes[c.m],
    P = m.g.position,
    I = m.g.index,
    S = m.S;
  for (const V of Vs) {
    if (!boxHit(V.box, c.box)) continue;
    for (let v = S.vs[c.k]; v < S.vs[c.k + 1]; v++) {
      const o = S.V[v] * 3;
      if (volD(V, P[o], P[o + 1], P[o + 2]) < 0) return V;
    }
    for (let j = S.ts[c.k]; j < S.ts[c.k + 1]; j++) {
      const t = S.T[j];
      if (triIn(V, P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3)) return V;
    }
  }
  return null;
}
const SCR = { P: new Float32Array(3000) };
function instIn(M, c, Vs) {
  for (const V of Vs) {
    if (!boxHit(V.box, c.box) || volD(V, c.cen[0], c.cen[1], c.cen[2]) > c.len * 1.5 + 0.05) continue;
    const m = M.meshes[c.m],
      P = m.g.position,
      I = m.g.index;
    if (SCR.P.length < P.length) SCR.P = new Float32Array(P.length * 2);
    const W = xformAll(P, m.M, c.k * 16, SCR.P);
    for (let v = 0; v < P.length; v += 3) if (volD(V, W[v], W[v + 1], W[v + 2]) < 0) return V;
    if (runIn([V], W, I, 0, I.length)) return V;
  }
  return null;
}
const l1 = (P, a, b) => Math.abs(P[a] - P[b]) + Math.abs(P[a + 1] - P[b + 1]) + Math.abs(P[a + 2] - P[b + 2]);
function runIn(Vs, P, I, t0, t1) {
  const a0 = I[t0] * 3,
    b0 = I[t1 - 1] * 3,
    m0 = I[t0 + (((t1 - t0) / 6) | 0) * 3 + 1] * 3,
    small = t1 - t0 <= 72;
  const reach = small ? 2.5 * Math.max(l1(P, a0, b0), l1(P, a0, m0), l1(P, b0, m0)) + 0.1 : 0;
  for (const V of Vs) {
    const B = V.box;
    const d0 = volD(V, P[a0], P[a0 + 1], P[a0 + 2]);
    if (d0 < 0) return true;
    if (small && d0 > reach) continue;
    if (volD(V, P[b0], P[b0 + 1], P[b0 + 2]) < 0) return true;
    for (let t = t0; t < t1; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (
        (P[a] < B[0] && P[b] < B[0] && P[c] < B[0]) ||
        (P[a] > B[3] && P[b] > B[3] && P[c] > B[3]) ||
        (P[a + 2] < B[2] && P[b + 2] < B[2] && P[c + 2] < B[2]) ||
        (P[a + 2] > B[5] && P[b + 2] > B[5] && P[c + 2] > B[5]) ||
        (P[a + 1] < B[1] && P[b + 1] < B[1] && P[c + 1] < B[1]) ||
        (P[a + 1] > B[4] && P[b + 1] > B[4] && P[c + 1] > B[4])
      )
        continue;
      if (triIn(V, P, a, b, c)) return true;
    }
  }
  return false;
}
function girth(g, a, b) {
  const U = g.uv,
    N = g.normal,
    P = g.position;
  if (!U || !N || b - a < 8) return -1;
  const v0 = U[a * 2 + 1];
  let K = 1,
    w = 0,
    lo = 1;
  while (a + K <= b && K < 40 && U[(a + K) * 2 + 1] === v0) {
    const o = (a + K) * 3,
      p = a * 3;
    w = Math.max(w, sq(P[o] - P[p]) + sq(P[o + 1] - P[p + 1]) + sq(P[o + 2] - P[p + 2]));
    lo = Math.min(lo, N[o] * N[p] + N[o + 1] * N[p + 1] + N[o + 2] * N[p + 2]);
    K++;
  }
  return K >= 3 && K < 40 && lo < -0.3 ? Math.sqrt(w) / 2 : -1;
}
export function clear(parts, volumes, { report } = {}) {
  const same = Array.isArray(parts) ? parts.slice() : [],
    rep = report || {};
  rep.removed = 0;
  rep.spared = 0;
  rep.whole = 0;
  try {
    if (!same.length) return same;
    const Vs = toVolumes(volumes);
    if (!Vs.length) return same;
    const out = clearIn(parts, Vs, rep);
    return out || same;
  } catch (e) {
    rep.error = String((e && e.message) || e);
    return same;
  }
}
function clearIn(parts, Vs, rep) {
  const mask = new Mask(Vs, 0.1),
    woodR = 0.03,
    stemR = 0.06;
  mask.back = 1500;
  mask.fwd = 3000;
  mask.far = 3;
  let cur = null;
  mask.use = (g, R) => {
    cur = { g, R };
  };
  mask.seed = (P, a, b, n, i) => runIn(Vs, P, cur.g.index, cur.R.T0[i], cur.R.T0[i + 1]);
  mask.seedWood = true;
  mask.inst = mask;
  mask.lazyFixed = true;
  const mixed = parts.some((p) => p && roleOf(p) === 'plant' && !p.instances && !hasModes(p));
  mask.byPlant = (e, a, b) => {
    if (!e.wood) {
      if (!mixed) return false;
      const r = girth(e.g, a, b);
      return r > 0.004 && r <= stemR;
    }
    if (b - a > 4000) return false;
    const V = new Int32Array(b - a + 1);
    for (let i = 0; i < V.length; i++) V[i] = a + i;
    const X = tubeAxis(e.g, V, 0, V.length, true, -1, false);
    if (!X || X[3] > woodR * 1.05) return false;
    const z = X.length - 4,
      L = Math.sqrt(sq(X[z] - X[0]) + sq(X[z + 1] - X[1]) + sq(X[z + 2] - X[2]));
    return Math.min(2, 0.5 + 0.6 * L);
  };
  const plan = planModel(parts, mask);
  if (plan.carries) mask.inst = new Mask(Vs, 2.5);
  const M = buildModel(parts, mask, { plan });
  if (!M.C.length) return null;
  const { C, G } = M;
  const hits = new Map();
  for (const c of C) {
    if (c.fixed || !Vs.some((V) => boxHit(V.box, c.box))) continue;
    const V = c.inst ? instIn(M, c, Vs) : compIn(M, c, Vs);
    if (V) hits.set(c.id, V);
  }
  let any = false;
  const kill = (members) => {
    let n = 0;
    for (const i of members) if (!C[i].dead) n += killComp(M, C[i]);
    if (n) {
      rep.removed++;
      any = true;
    }
  };
  for (const id of M.order) {
    const c = C[id];
    if (c.grp >= 0 || c.dead || !hits.has(id)) continue;
    if (c.r > (c.kind === WOOD ? woodR : stemR)) {
      rep.spared++;
      continue;
    }
    kill([id]);
  }
  for (const g of G) {
    if (!g.members.length || g.fixed || C[g.root].dead) continue;
    const hs = g.members.filter((i) => hits.has(i));
    if (!hs.length) continue;
    const many = g.n >= 8 && !g.members.some((i) => C[i].wrapped),
      nh = hs.reduce((s, i) => s + C[i].cnt, 0);
    if (many && !hits.has(g.root) && nh <= 0.3 * g.n && hs.every((i) => C[i].kind === LEAF)) {
      for (const i of hs) kill([i]);
      continue;
    }
    kill(g.members);
  }
  if (any)
    try {
      rep.whole = bareStems(M, Vs);
    } catch (e) {
      rep.error = String((e && e.message) || e);
    }
  return any ? writeBack(M) : null;
}

function bareStems(M, Vs) {
  const { C, meshes } = M,
    gen = (c) => meshes[c.m].gen;
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const loose = C.filter((c) => c.inst && c.parent < 0 && !c.fixed);
  let n = 0;
  for (const s of C) {
    if (!s.axis || s.dead || s.fixed || s.parent >= 0 || s.grp >= 0 || !s.kids) continue;
    if (s.len < 0.4 || s.r > 0.2 || s.tip[1] - s.base[1] < 0.7 * s.len) continue;
    if (!Vs.some((V) => volD(V, s.tip[0], s.tip[1], s.tip[2]) < 0.6)) continue;
    const g = gen(s),
      own = [],
      keep = [];
    let all = 0,
      gone = 0,
      limb = false;
    const walk = (c, top) => {
      for (const j of c.kids || []) {
        const k = C[j];
        if (k.fixed) {
          limb = true;
          return;
        }
        if (k.kind === WOOD) {
          if (k.len > 0.45) {
            limb = true;
            return;
          }
          own.push(k);
          walk(k, top || k.t > 0.5);
          continue;
        }
        if (gen(k) !== g || (!top && k.t < 0.6)) {
          if (!k.dead && gen(k) === g && k.t >= 0.3) keep.push(k);
          continue;
        }
        const sub = [j];
        while (sub.length) {
          const q = C[sub.pop()];
          if (q.fixed) {
            limb = true;
            return;
          }
          if (q.kind === LEAF || q.kind === CLUMP) {
            all += q.area;
            if (q.dead) gone += q.area;
          }
          own.push(q);
          for (const i of q.kids || []) sub.push(i);
        }
      }
    };
    walk(s, false);
    if (limb) continue;
    for (const k of loose)
      if (gen(k) === g && near(k.base, s.tip) < 0.08 + s.r) {
        all += k.area;
        if (k.dead) gone += k.area;
        own.push(k);
      }
    if (all < 0.05 || gone < 0.8 * all || all - gone > 1.0) continue;
    s.dead = true;
    n++;
    for (const k of own)
      if (!k.dead) {
        k.dead = true;
        if (k.link) for (const i of k.link) C[i].dead = true;
      }
    for (const k of keep) killComp(M, k);
  }
  return n;
}
