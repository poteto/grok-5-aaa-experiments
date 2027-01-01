export const VS = 18;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function fit(n, X, Y, get, k) {
  let mx = 0,
    my = 0;
  for (let i = 0; i < n; i++) {
    mx += X[i];
    my += Y[i];
  }
  mx /= n;
  my /= n;
  let xx = 0,
    xy = 0,
    yy = 0;
  const m = new Float64Array(k),
    cx = new Float64Array(k),
    cy = new Float64Array(k);
  for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) m[c] += get(i, c) / n;
  for (let i = 0; i < n; i++) {
    const x = X[i] - mx,
      y = Y[i] - my;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    for (let c = 0; c < k; c++) {
      const d = get(i, c) - m[c];
      cx[c] += x * d;
      cy[c] += y * d;
    }
  }
  const det = xx * yy - xy * xy;
  if (Math.abs(det) < 1e-18) return null;
  const out = [];
  for (let c = 0; c < k; c++) {
    const a = (cx[c] * yy - cy[c] * xy) / det,
      b = (cy[c] * xx - cx[c] * xy) / det;
    out.push([m[c] - a * mx - b * my, a, b]);
  }
  return out;
}

function islands(V, I, weld) {
  const nv = V.length / VS,
    par = new Int32Array(nv),
    comp = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    par[i] = i;
    comp[i] = i;
  }
  const find = (P, a) => {
    while (P[a] !== a) {
      P[a] = P[P[a]];
      a = P[a];
    }
    return a;
  };
  const join = (P, a, b) => {
    a = find(P, a);
    b = find(P, b);
    if (a !== b) P[b] = a;
  };
  const seen = new Map(),
    U = new Uint32Array(V.buffer, V.byteOffset, V.length);
  for (let i = 0; weld && i < nv; i++) {
    const o = i * VS;
    let h =
      Math.imul(U[o], 73856093) ^
      Math.imul(U[o + 1], 19349663) ^
      Math.imul(U[o + 2], 83492791) ^
      Math.imul(U[o + 6], 2654435761) ^
      Math.imul(U[o + 7], 40503);
    const j = seen.get(h);
    if (j === undefined) seen.set(h, i);
    else {
      const q = j * VS;
      if (
        U[q] === U[o] &&
        U[q + 1] === U[o + 1] &&
        U[q + 2] === U[o + 2] &&
        U[q + 6] === U[o + 6] &&
        U[q + 7] === U[o + 7]
      )
        join(par, j, i);
    }
  }
  for (let i = 0; i < I.length; i += 3) {
    join(par, I[i], I[i + 1]);
    join(par, I[i], I[i + 2]);
    join(comp, I[i], I[i + 1]);
    join(comp, I[i], I[i + 2]);
  }
  const map = new Map(),
    list = [];
  for (let i = 0; i < I.length; i += 3) {
    const r = find(par, I[i]);
    let L = map.get(r);
    if (!L) {
      L = { tris: [] };
      map.set(r, L);
      list.push(L);
    }
    L.tris.push(i);
  }
  return { list, comp: (v) => find(comp, v) };
}

export function findFaces(V, I, fam) {
  const { list, comp } = islands(V, I, !fam.pieces),
    faces = [],
    taken = new Uint8Array(I.length / 3);
  for (const isl of list) {
    const f = makeFace(V, I, isl.tris, comp, fam);
    if (!f) continue;
    f.src = isl.tris[isl.tris.length >> 1];
    faces.push(f);
    for (const t of isl.tris) taken[t / 3] = 1;
  }
  return { faces, taken };
}

function makeFace(V, I, tris, comp, fam) {
  let A = 0,
    lu = 0,
    lv = 0,
    u0 = 1e9,
    v0 = 1e9,
    u1 = -1e9,
    v1 = -1e9,
    wind = 0;
  const N = [0, 0, 0],
    compA = new Map();
  for (const t of tris) {
    const a = I[t] * VS,
      b = I[t + 1] * VS,
      c = I[t + 2] * VS;
    if (V[a + 16] < 0) return null;
    const e1 = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]],
      e2 = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
    const n = cross(e1, e2),
      ar = Math.hypot(n[0], n[1], n[2]) / 2;
    for (const q of [a, b, c]) {
      u0 = Math.min(u0, V[q + 6]);
      u1 = Math.max(u1, V[q + 6]);
      v0 = Math.min(v0, V[q + 7]);
      v1 = Math.max(v1, V[q + 7]);
    }
    const du1 = V[b + 6] - V[a + 6],
      dv1 = V[b + 7] - V[a + 7],
      du2 = V[c + 6] - V[a + 6],
      dv2 = V[c + 7] - V[a + 7],
      det = du1 * dv2 - du2 * dv1;
    const sg = n[0] * V[a + 3] + n[1] * V[a + 4] + n[2] * V[a + 5] < 0 ? -1 : 1;
    wind += sg * ar;
    for (let k = 0; k < 3; k++) N[k] += n[k] * sg;
    const cp = comp(I[t]);
    compA.set(cp, (compA.get(cp) || 0) + ar);
    if (ar < 1e-10 || Math.abs(det) < 1e-14) continue;
    const s = ar / Math.abs(det);
    lu += Math.hypot(e1[0] * dv2 - e2[0] * dv1, e1[1] * dv2 - e2[1] * dv1, e1[2] * dv2 - e2[2] * dv1) * s;
    lv += Math.hypot(e2[0] * du1 - e1[0] * du2, e2[1] * du1 - e1[1] * du2, e2[2] * du1 - e1[2] * du2) * s;
    A += ar;
  }
  if (A < (fam.minArea ?? 0.01)) return null;
  const nl = Math.hypot(N[0], N[1], N[2]);
  if (nl / 2 / A < (fam.flat ?? 0.93)) return null;
  const n = norm(N),
    su = lu / A,
    sv = lv / A;
  const w = (u1 - u0) * su,
    h = (v1 - v0) * sv;
  if (Math.min(w, h) < (fam.minSide ?? 0.03) || Math.max(w, h) > 12) return null;
  if (fam.keep && !fam.keep(n, A)) return null;
  const vid = new Map();
  for (const t of tris) for (let k = 0; k < 3; k++) if (!vid.has(I[t + k])) vid.set(I[t + k], vid.size);
  const nv = vid.size,
    src = new Int32Array(nv);
  for (const [v, i] of vid) src[i] = v * VS;
  const T = new Int32Array(tris.length * 3);
  tris.forEach((t, i) => {
    T[i * 3] = vid.get(I[t]);
    T[i * 3 + 1] = vid.get(I[t + 1]);
    T[i * 3 + 2] = vid.get(I[t + 2]);
  });
  const X = new Float64Array(nv),
    Y = new Float64Array(nv);
  for (let i = 0; i < nv; i++) {
    X[i] = (V[src[i] + 6] - u0) * su;
    Y[i] = (V[src[i] + 7] - v0) * sv;
  }
  const F = fit(nv, X, Y, (i, c) => V[src[i] + c], 3);
  if (!F) return null;
  const O = F.map((r) => r[0]),
    AX = F.map((r) => r[1]),
    AY = F.map((r) => r[2]);
  const lx = Math.hypot(...AX),
    ly = Math.hypot(...AY);
  if (Math.abs(lx - 1) > 0.25 || Math.abs(ly - 1) > 0.25) return null;
  let dev = 0,
    slip = 0;
  for (let i = 0; i < nv; i++) {
    const o = src[i],
      d = [0, 1, 2].map((c) => V[o + c] - (O[c] + AX[c] * X[i] + AY[c] * Y[i])),
      dn = dot(d, n);
    dev = Math.max(dev, Math.abs(dn));
    slip = Math.max(slip, Math.sqrt(Math.max(0, dot(d, d) - dn * dn)));
  }
  if (dev > (fam.maxDev ?? 0.03) || slip > (fam.maxSlip ?? 0.04)) return null;
  let quad = null;
  if (fam.pieces && nv === 4 && T.length === 6) {
    const ord = [0, 1, 2, 3].sort((a, b) => Y[a] - Y[b]);
    const [a, b] = ord.slice(0, 2).sort((p, q) => X[p] - X[q]),
      [c, d] = ord.slice(2).sort((p, q) => X[p] - X[q]);
    if (Math.abs(Y[a] - Y[b]) < 0.01 && Math.abs(Y[c] - Y[d]) < 0.01 && X[b] - X[a] > 0.05 && X[d] - X[c] > 0.05)
      quad = [a, b, c, d].map((i) => [X[i], Y[i]]);
  }
  const NS = Math.max(8, Math.min(fam.maxStations ?? 160, Math.ceil(w / (fam.station ?? 0.03))));
  const lo = new Float32Array(NS + 1).fill(1e9),
    hi = new Float32Array(NS + 1).fill(-1e9);
  let x0 = 0,
    x1 = w,
    uvArea = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t],
      b = T[t + 1],
      c = T[t + 2];
    uvArea += Math.abs((X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a])) / 2;
  }
  const inset = Math.min(fam.inset ?? 0.004, w * 0.02);
  const profile = () => {
    lo.fill(1e9);
    hi.fill(-1e9);
    const st = (x1 - x0) / NS;
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) {
        let p = T[t + k],
          q = T[t + ((k + 1) % 3)];
        if (X[p] > X[q]) [p, q] = [q, p];
        const xa = X[p],
          xb = X[q],
          ya = Y[p],
          yb = Y[q];
        if (xb - xa < 1e-7) continue;
        const j0 = Math.max(0, Math.ceil((xa - x0) / st - 1e-3)),
          j1 = Math.min(NS, Math.floor((xb - x0) / st + 1e-3));
        const put = (j, x) => {
          const y = ya + (yb - ya) * Math.min(1, Math.max(0, (x - xa) / (xb - xa)));
          if (y < lo[j]) lo[j] = y;
          if (y > hi[j]) hi[j] = y;
        };
        for (let j = Math.max(1, j0); j <= Math.min(NS - 1, j1); j++) put(j, x0 + j * st);
        if (xa <= x0 + inset && xb >= x0 + inset) put(0, x0 + inset);
        if (xa <= x1 - inset && xb >= x1 - inset) put(NS, x1 - inset);
      }
  };
  if (quad) {
    lo.fill(0);
    hi.fill(h);
  } else profile();
  let wmax = 0;
  for (let j = 0; j <= NS; j++) wmax = Math.max(wmax, hi[j] - lo[j]);
  const minW = wmax * (fam.minWidth ?? 0.3);
  let c0 = 0,
    c1 = NS;
  while (c0 < NS && hi[c0] - lo[c0] < minW) c0++;
  while (c1 > c0 && hi[c1] - lo[c1] < minW) c1--;
  if (c0 > 0 || c1 < NS) {
    if (((c0 + NS - c1) / NS) * w > (fam.trim ?? 0.03)) return null;
    const st = w / NS;
    x0 = c0 * st;
    x1 = c1 * st;
    profile();
  }
  const st = (x1 - x0) / NS;
  let sa = 0;
  for (let j = 0; j <= NS; j++) if (hi[j] - lo[j] < minW * 0.8) return null;
  for (let j = 0; j < NS; j++) sa += ((hi[j] - lo[j] + (hi[j + 1] - lo[j + 1])) / 2) * st;
  if (!quad && Math.abs(sa - uvArea) > uvArea * (fam.tol ?? 0.04)) return null;
  for (let j = 0; j < NS; j++)
    if (Math.max(Math.abs(lo[j + 1] - lo[j]), Math.abs(hi[j + 1] - hi[j])) > Math.max(st * 2.5, 0.025)) return null;
  let best = -1,
    ba = -1;
  for (const [c, a] of compA)
    if (a > ba) {
      ba = a;
      best = c;
    }
  if (ba < A * (fam.lmShare ?? 0.8)) return null;
  const li = [];
  for (let i = 0; i < nv; i++) if (comp(src[i] / VS) === best) li.push(i);
  const LM = fit(
    li.length,
    li.map((i) => X[i]),
    li.map((i) => Y[i]),
    (i, c) => V[src[li[i]] + 16 + c],
    2,
  );
  if (!LM) return null;
  const lmLo = [1e9, 1e9],
    lmHi = [-1e9, -1e9];
  for (const i of li)
    for (let c = 0; c < 2; c++) {
      const v = V[src[i] + 16 + c];
      lmLo[c] = Math.min(lmLo[c], v);
      lmHi[c] = Math.max(lmHi[c], v);
    }
  const bx = Math.max(1, Math.min(64, Math.ceil(w / 0.08))),
    by = Math.max(1, Math.min(32, Math.ceil(h / 0.05)));
  const cnt = new Int32Array(bx * by + 1),
    span = (t, fn) => {
      const a = T[t],
        b = T[t + 1],
        c = T[t + 2];
      const i0 = Math.max(0, Math.floor((Math.min(X[a], X[b], X[c]) / w) * bx)),
        i1 = Math.min(bx - 1, Math.floor((Math.max(X[a], X[b], X[c]) / w) * bx));
      const j0 = Math.max(0, Math.floor((Math.min(Y[a], Y[b], Y[c]) / h) * by)),
        j1 = Math.min(by - 1, Math.floor((Math.max(Y[a], Y[b], Y[c]) / h) * by));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * bx + i);
    };
  for (let t = 0; t < T.length; t += 3) span(t, (k) => cnt[k + 1]++);
  for (let k = 0; k < bx * by; k++) cnt[k + 1] += cnt[k];
  const fillAt = cnt.slice(0, bx * by),
    bucket = new Int32Array(cnt[bx * by]);
  for (let t = 0; t < T.length; t += 3)
    span(t, (k) => {
      bucket[fillAt[k]++] = t;
    });
  const hit = { t: 0, a: 0, b: 0, c: 0 };
  const locate = (x, y) => {
    const ci = Math.min(bx - 1, Math.max(0, Math.floor((x / w) * bx))),
      cj = Math.min(by - 1, Math.max(0, Math.floor((y / h) * by)));
    let bw = -1e9;
    hit.t = -1;
    for (let r = 0; r < 3 && bw < -0.5; r++)
      for (let j = Math.max(0, cj - r); j <= Math.min(by - 1, cj + r); j++)
        for (let i = Math.max(0, ci - r); i <= Math.min(bx - 1, ci + r); i++) {
          if (r && Math.abs(i - ci) < r && Math.abs(j - cj) < r) continue;
          for (let k = cnt[j * bx + i]; k < cnt[j * bx + i + 1]; k++) {
            const t = bucket[k],
              a = T[t],
              b = T[t + 1],
              c = T[t + 2];
            const x1 = X[b] - X[a],
              y1 = Y[b] - Y[a],
              x2 = X[c] - X[a],
              y2 = Y[c] - Y[a],
              d = x1 * y2 - x2 * y1;
            if (Math.abs(d) < 1e-12) continue;
            const px = x - X[a],
              py = y - Y[a],
              wb = (px * y2 - x2 * py) / d,
              wc = (x1 * py - px * y1) / d,
              wa = 1 - wb - wc,
              m = Math.min(wa, wb, wc);
            if (m > bw) {
              bw = m;
              hit.t = t;
              hit.a = wa;
              hit.b = wb;
              hit.c = wc;
              if (m >= -1e-6) return 0;
            }
          }
        }
    if (hit.t < 0) return 1e9;
    let a = Math.max(0, hit.a),
      b = Math.max(0, hit.b),
      c = Math.max(0, hit.c);
    const s = a + b + c || 1;
    hit.a = a / s;
    hit.b = b / s;
    hit.c = c / s;
    const A0 = T[hit.t],
      B0 = T[hit.t + 1],
      C0 = T[hit.t + 2];
    return Math.hypot(
      X[A0] * hit.a + X[B0] * hit.b + X[C0] * hit.c - x,
      Y[A0] * hit.a + Y[B0] * hit.b + Y[C0] * hit.c - y,
    );
  };
  const flatFace = tris.length <= 4 && dev < 1e-4;
  const gx = flatFace ? 2 : Math.max(3, Math.min(fam.maxBase ?? 120, Math.ceil(w / (fam.baseX ?? 0.06)) + 1));
  const gy = flatFace ? 2 : Math.max(4, Math.min(fam.maxRows ?? 24, Math.ceil(wmax / (fam.baseY ?? 0.025)) + 1));
  const edge = (x) => {
    const u = Math.min(NS - 1e-6, Math.max(0, (x - x0) / st)),
      j = u | 0,
      f = u - j;
    return [lo[j] + (lo[j + 1] - lo[j]) * f, hi[j] + (hi[j + 1] - hi[j]) * f];
  };
  const base = new Float32Array(gx * gy * 12);
  let miss = 0;
  for (let i = 0; i < gx; i++) {
    const x = x0 + (i / (gx - 1)) * (x1 - x0),
      [l, u] = edge(x);
    for (let j = 0; j < gy; j++) {
      const s = rowAt(j / (gy - 1), flatFace ? 0 : 1),
        y = l + (u - l) * s;
      const xi = Math.min(x1 - inset, Math.max(x0 + inset, x)),
        yi = Math.min(u - 1e-4, Math.max(l + 1e-4, y));
      const d = flatFace
        ? locate(X[T[0]] / 3 + X[T[1]] / 3 + X[T[2]] / 3, Y[T[0]] / 3 + Y[T[1]] / 3 + Y[T[2]] / 3)
        : locate(xi, yi);
      if (d > 1e8) return null;
      if (d > 0.012) miss++;
      const a = src[T[hit.t]],
        b = src[T[hit.t + 1]],
        c = src[T[hit.t + 2]],
        o = (i * gy + j) * 12;
      for (let k = 0; k < 12; k++) base[o + k] = V[a + k] * hit.a + V[b + k] * hit.b + V[c + k] * hit.c;
      if (flatFace) for (let k = 0; k < 3; k++) base[o + k] = O[k] + AX[k] * x + AY[k] * y;
      const nn = norm([base[o + 3], base[o + 4], base[o + 5]]);
      base[o + 3] = nn[0];
      base[o + 4] = nn[1];
      base[o + 5] = nn[2];
    }
  }
  if (miss > gx * gy * 0.03) return null;
  if (!flatFace) locate(w / 2, (edge(w / 2)[0] + edge(w / 2)[1]) / 2);
  const to = src[T[hit.t]],
    tan = [V[to + 12], V[to + 13], V[to + 14], V[to + 15]];
  const uvX = [1 / su, 0],
    uvY = [0, 1 / sv];
  const ccw = dot(cross(AX, AY), n) > 0 === wind > 0;
  return {
    w,
    h,
    x0,
    x1,
    quad,
    flat: flatFace,
    area: A,
    O,
    AX,
    AY,
    n,
    NS,
    lo,
    hi,
    gx,
    gy,
    base,
    bunch: flatFace ? 0 : 1,
    LM,
    lmLo,
    lmHi,
    tan,
    uv0: [u0, v0],
    uvX,
    uvY,
    ccw,
    tris: tris.length,
    wmax,
  };
}

export function rowAt(s, bunch) {
  if (!bunch) return s;
  const c = 0.5 - 0.5 * Math.cos(Math.PI * s);
  return s + (c - s) * 0.6;
}
