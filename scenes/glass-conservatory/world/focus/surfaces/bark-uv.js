const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;

export function components(g, map = null) {
  const nv = g.position.length / 3,
    I = g.index,
    par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = map ? map[i] : i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    let b = find(I[t + 1]);
    if (a !== b) {
      if (a < b) par[b] = a;
      else par[a] = b;
    }
    const c = find(I[t]),
      d = find(I[t + 2]);
    if (c !== d) {
      if (c < d) par[d] = c;
      else par[c] = d;
    }
  }
  const comp = new Int32Array(nv),
    id = new Int32Array(nv).fill(-1),
    ranges = [];
  for (let i = 0; i < nv; i++) {
    const r = find(i);
    if (id[r] < 0) {
      id[r] = ranges.length;
      ranges.push([i, i + 1]);
    }
    comp[i] = id[r];
    ranges[id[r]][1] = i + 1;
  }
  return { comp, ranges };
}

export function findTubes(g, comps) {
  const P = g.position,
    out = [];
  const same = (a, b) =>
    Math.abs(P[a * 3] - P[b * 3]) < 2e-4 &&
    Math.abs(P[a * 3 + 1] - P[b * 3 + 1]) < 2e-4 &&
    Math.abs(P[a * 3 + 2] - P[b * 3 + 2]) < 2e-4;
  comps.ranges.forEach(([v0, v1], ci) => {
    const n = v1 - v0;
    if (n < 12) return;
    let seg = 0;
    for (let k = 3; k <= 64 && k * 2 + 1 < n; k++)
      if (same(v0, v0 + k) && !same(v0, v0 + 1) && same(v0 + k + 1, v0 + 2 * k + 1)) {
        seg = k;
        break;
      }
    if (!seg) return;
    const st = seg + 1;
    let rings = Math.floor(n / st);
    for (let i = 2; i < rings; i++)
      if (!same(v0 + i * st, v0 + i * st + seg) || comps.comp[v0 + i * st] !== ci) {
        rings = i;
        break;
      }
    if (rings < 3) return;
    const C = new Float32Array(rings * 3),
      R = new Float32Array(rings),
      S = new Float32Array(rings),
      T = new Float32Array(rings * 3);
    for (let i = 0; i < rings; i++) {
      let x = 0,
        y = 0,
        z = 0;
      const b = (v0 + i * st) * 3;
      for (let k = 0; k < seg; k++) {
        x += P[b + k * 3];
        y += P[b + k * 3 + 1];
        z += P[b + k * 3 + 2];
      }
      x /= seg;
      y /= seg;
      z /= seg;
      C[i * 3] = x;
      C[i * 3 + 1] = y;
      C[i * 3 + 2] = z;
      let r = 0;
      for (let k = 0; k < seg; k++) r += Math.hypot(P[b + k * 3] - x, P[b + k * 3 + 1] - y, P[b + k * 3 + 2] - z);
      R[i] = r / seg;
      if (i) S[i] = S[i - 1] + Math.hypot(x - C[i * 3 - 3], y - C[i * 3 - 2], z - C[i * 3 - 1]);
    }
    for (let i = 0; i < rings; i++) {
      const a = Math.max(0, i - 1) * 3,
        b = Math.min(rings - 1, i + 1) * 3,
        x = C[b] - C[a],
        y = C[b + 1] - C[a + 1],
        z = C[b + 2] - C[a + 2],
        l = Math.hypot(x, y, z) || 1;
      T[i * 3] = x / l;
      T[i * 3 + 1] = y / l;
      T[i * 3 + 2] = z / l;
    }
    out.push({ ci, v0, seg, st, rings, C, R, S, T, len: S[rings - 1] });
  });
  return out;
}
const TILE = [0.8, 0.6, 0.64, 0.5, 1.0];
const dist = (P, a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);

function regrid(P, U, v0, w, h, closed, tile) {
  const circ = new Float32Array(h),
    acc = new Float32Array(h * w);
  for (let i = 0; i < h; i++) {
    let s = 0;
    for (let k = 1; k < w; k++) {
      s += dist(P, v0 + i * w + k - 1, v0 + i * w + k);
      acc[i * w + k] = s;
    }
    circ[i] = s;
  }
  const sorted = Array.from(circ).sort((a, b) => a - b),
    med = sorted[h >> 1];
  if (med < 1e-4) return false;
  const share = new Float32Array(w);
  let tot = 0;
  for (let i = 0; i < h; i++) {
    if (circ[i] < med * 0.5) continue;
    for (let k = 0; k < w; k++) share[k] += acc[i * w + k] / circ[i];
    tot++;
  }
  for (let k = 0; k < w; k++) share[k] /= tot;
  const G = new Float32Array(h),
    win = closed ? Math.max(1, Math.round(h / 20)) : 1,
    lo = closed ? 0.45 : 0.2,
    hi = closed ? 2.4 : 5;
  for (let i = 0; i < h; i++) {
    let s = 0,
      n = 0;
    for (let j = Math.max(0, i - win); j <= Math.min(h - 1, i + win); j++) {
      s += circ[j];
      n++;
    }
    G[i] = clamp(s / n, med * lo, med * hi);
  }
  let snap = 1;
  if (closed && med > tile * 0.7) snap = (Math.round(med / tile) * tile) / med;
  const u0 = closed ? 0 : U[v0 * 2] < 0 ? -0.5 : 0,
    v00 = U[v0 * 2 + 1],
    dir = U[(v0 + (h - 1) * w) * 2 + 1] < v00 ? -1 : 1;
  const along = new Float32Array(w);
  let mean = 0;
  for (let i = 0; i < h; i++) {
    if (i) {
      let s = 0;
      for (let k = 0; k < w; k++) {
        const d = dist(P, v0 + (i - 1) * w + k, v0 + i * w + k);
        along[k] += d;
        s += d;
      }
      mean += s / w;
      for (let k = 0; k < w; k++) along[k] = mix(mean, along[k], closed ? 0.4 : 0.85);
    }
    for (let k = 0; k < w; k++) {
      const q = (v0 + i * w + k) * 2;
      U[q] = (share[k] + u0) * G[i] * snap;
      U[q + 1] = v00 + dir * along[k];
    }
  }
  return true;
}

const M3 = [0, 0, 0];
function stretch(P, U, a, b, c) {
  const x1 = P[b * 3] - P[a * 3],
    y1 = P[b * 3 + 1] - P[a * 3 + 1],
    z1 = P[b * 3 + 2] - P[a * 3 + 2],
    x2 = P[c * 3] - P[a * 3],
    y2 = P[c * 3 + 1] - P[a * 3 + 1],
    z2 = P[c * 3 + 2] - P[a * 3 + 2];
  M3[2] = Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2) / 2;
  const u1 = U[b * 2] - U[a * 2],
    v1 = U[b * 2 + 1] - U[a * 2 + 1],
    u2 = U[c * 2] - U[a * 2],
    v2 = U[c * 2 + 1] - U[a * 2 + 1],
    d = u1 * v2 - u2 * v1;
  if (Math.abs(d) < 1e-11) {
    M3[0] = M3[1] = 50;
    return M3;
  }
  M3[0] = Math.hypot(x1 * v2 - x2 * v1, y1 * v2 - y2 * v1, z1 * v2 - z2 * v1) / Math.abs(d);
  M3[1] = Math.hypot(x2 * u1 - x1 * u2, y2 * u1 - y1 * u2, z2 * u1 - z1 * u2) / Math.abs(d);
  return M3;
}
export function measureStretch(g) {
  let A = 0,
    bad = 0;
  const I = g.index;
  for (let t = 0; t < I.length; t += 3) {
    const [u, v, a] = stretch(g.position, g.uv, I[t], I[t + 1], I[t + 2]);
    if (a < 1e-8) continue;
    A += a;
    if (Math.max(u / v, v / u) > 1.6 || Math.sqrt(u * v) > 1.6) bad += a;
  }
  return { A, bad };
}

function relax(P, U, L, I, v0, v1, iters) {
  const n = v1 - v0,
    T = L.length,
    loc = new Float64Array(T * 6),
    acc = new Float64Array(n * 3);
  let hand = 0;
  for (let i = 0; i < T; i++) {
    const a = I[L[i]],
      b = I[L[i] + 1],
      c = I[L[i] + 2];
    hand +=
      (U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1]);
    const ab = dist(P, a, b),
      ac = dist(P, a, c),
      bc = dist(P, b, c),
      x = ab > 1e-7 ? (ab * ab + ac * ac - bc * bc) / (2 * ab) : 0,
      y = Math.sqrt(Math.max(0, ac * ac - x * x));
    const mx = (ab + x) / 3,
      my = y / 3;
    loc.set([-mx, -my, ab - mx, -my, x - mx, y - my], i * 6);
  }
  if (hand < 0) for (let i = 1; i < T * 6; i += 2) loc[i] = -loc[i];
  for (let it = 0; it < iters; it++) {
    acc.fill(0);
    for (let i = 0; i < T; i++) {
      const t = L[i],
        o = i * 6;
      let cx = 0,
        cy = 0;
      for (let k = 0; k < 3; k++) {
        cx += U[I[t + k] * 2] / 3;
        cy += U[I[t + k] * 2 + 1] / 3;
      }
      let sc = 0,
        ss = 0;
      for (let k = 0; k < 3; k++) {
        const px = U[I[t + k] * 2] - cx,
          py = U[I[t + k] * 2 + 1] - cy,
          lx = loc[o + k * 2],
          ly = loc[o + k * 2 + 1];
        sc += lx * px + ly * py;
        ss += lx * py - ly * px;
      }
      const l = Math.hypot(sc, ss) || 1;
      sc /= l;
      ss /= l;
      for (let k = 0; k < 3; k++) {
        const q = (I[t + k] - v0) * 3,
          lx = loc[o + k * 2],
          ly = loc[o + k * 2 + 1];
        acc[q] += cx + lx * sc - ly * ss;
        acc[q + 1] += cy + lx * ss + ly * sc;
        acc[q + 2]++;
      }
    }
    for (let i = 0; i < n; i++)
      if (acc[i * 3 + 2]) {
        U[(v0 + i) * 2] = acc[i * 3] / acc[i * 3 + 2];
        U[(v0 + i) * 2 + 1] = acc[i * 3 + 1] / acc[i * 3 + 2];
      }
  }
}

function repairUV(g, U, comps, tubes, tris, stats) {
  const P = g.position,
    E = g.extra,
    I = g.index,
    done = new Uint8Array(comps.ranges.length);
  let A = 0,
    bad = 0;
  const err = (L, V) => {
    A = 0;
    bad = 0;
    let e = 0;
    for (const t of L) {
      const m = stretch(P, V, I[t], I[t + 1], I[t + 2]),
        u = clamp(m[0], 0.05, 20),
        v = clamp(m[1], 0.05, 20),
        a = m[2],
        x = Math.abs(Math.log(u)),
        y = Math.abs(Math.log(v));
      A += a;
      e += a * (x + y);
      if (x > 0.4 || y > 0.4) bad += a;
    }
    return e;
  };
  const keepIf = (ci, e0) => {
    if (err(tris[ci], U) < e0 * 0.9) return true;
    const [v0, v1] = comps.ranges[ci];
    U.set(g.uv.subarray(v0 * 2, v1 * 2), v0 * 2);
    return false;
  };
  for (const t of tubes) {
    done[t.ci] = 1;
    if (t.R[t.rings >> 1] < 0.012 || !tris[t.ci]) continue;
    const st = clamp(Math.round(E[t.v0 * 4]), 0, 4),
      e0 = err(tris[t.ci], U);
    if (bad < A * 0.03) continue;
    if (regrid(P, U, t.v0, t.st, t.rings, true, TILE[st]) && keepIf(t.ci, e0)) stats.regrid++;
  }
  comps.ranges.forEach(([v0, v1], ci) => {
    if (done[ci]) return;
    const n = v1 - v0,
      L = tris[ci];
    if (!L) return;
    const e0 = err(L, U);
    if (A < 1e-6 || bad < A * 0.12) return;
    let w = 1;
    while (w < n && Math.abs(U[(v0 + w) * 2 + 1] - U[v0 * 2 + 1]) < 1e-6) w++;
    if (w >= 3 && n / w >= 2 && (n % w === 0 || n % w === 1)) {
      const h = Math.floor(n / w);
      let ok = true;
      for (let i = 1; i < h && ok; i++) {
        const q = (v0 + i * w) * 2 + 1;
        if (Math.abs(U[q] - U[q + (w - 1) * 2]) > 1e-5 || U[q] === U[q - w * 2]) ok = false;
      }
      if (ok && regrid(P, U, v0, w, h, false, 1)) {
        if (keepIf(ci, e0)) stats.regrid++;
        return;
      }
    }
    if (n > 90) return;
    let c = [0, 0, 0];
    for (let i = v0; i < v1; i++) for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k] / n;
    let far = v0,
      fd = -1;
    for (let i = v0; i < v1; i++) {
      const d = Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]);
      if (d > fd) {
        fd = d;
        far = i;
      }
    }
    let ax = [P[far * 3] - c[0], P[far * 3 + 1] - c[1], P[far * 3 + 2] - c[2]].map((x) => x / (fd || 1));
    if (ax[1] < 0) ax = ax.map((x) => -x);
    let sd = null,
      sd2 = 0;
    for (let i = v0; i < v1; i++) {
      const r = [P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]],
        d = r[0] * ax[0] + r[1] * ax[1] + r[2] * ax[2],
        o = r.map((x, k) => x - ax[k] * d),
        l = Math.hypot(...o);
      if (l > sd2) {
        sd2 = l;
        sd = o.map((x) => x / l);
      }
    }
    if (!sd) return;
    const th = [ax[1] * sd[2] - ax[2] * sd[1], ax[2] * sd[0] - ax[0] * sd[2], ax[0] * sd[1] - ax[1] * sd[0]];
    for (let i = v0; i < v1; i++) {
      const r = [P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]],
        D = (q) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2];
      U[i * 2] = D(sd) + 0.6 * D(th) + 0.1;
      U[i * 2 + 1] = D(ax) + c[1];
    }
    if (keepIf(ci, e0)) stats.flat++;
  });
}
export const usable = (p) => {
  const g = p.geometry;
  return (
    p.mat === 'bark' &&
    !p.far &&
    !p.instances &&
    !p.rig &&
    !p.skin &&
    !!(g && g.position && g.uv && g.extra && g.index && g.index.length && !g.skin) &&
    !/cushion|moss/.test(p.name || '')
  );
};

export function repairBarkUV(parts) {
  const stats = { regrid: 0, flat: 0, relax: 0 };
  for (const p of parts) {
    if (!usable(p)) continue;
    const g = p.geometry,
      comps = components(g),
      tubes = findTubes(g, comps),
      tris = [];
    for (let t = 0; t < g.index.length; t += 3) (tris[comps.comp[g.index[t]]] ||= []).push(t);
    const U = new Float32Array(g.uv);
    repairUV(g, U, comps, tubes, tris, stats);
    const tube = new Map(tubes.map((t) => [t.ci, t]));
    comps.ranges.forEach(([v0, v1], ci) => {
      const L = tris[ci];
      if (!L) return;
      const t = tube.get(ci),
        n = v1 - v0;
      if (n < 12 || L.length > 6000 || (t && t.R[t.rings >> 1] < 0.03)) return;
      const m0 = measureStretch({
        position: g.position,
        uv: U,
        index: L.flatMap((q) => [g.index[q], g.index[q + 1], g.index[q + 2]]),
      });
      if (m0.A < 0.02 || m0.bad < m0.A * 0.08) return;
      const keep = U.slice(v0 * 2, v1 * 2);
      relax(g.position, U, L, g.index, v0, v1, 24);
      const m1 = measureStretch({
        position: g.position,
        uv: U,
        index: L.flatMap((q) => [g.index[q], g.index[q + 1], g.index[q + 2]]),
      });
      if (m1.bad < m0.bad * 0.8) stats.relax++;
      else U.set(keep, v0 * 2);
    });
    p.geometry = { ...g, uv: U };
  }
  return stats;
}
