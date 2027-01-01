const fin = (x) => Math.abs(x) < 1e18;
const nx = (c) => (c % 3 === 2 ? c - 2 : c + 1);
const pv = (c) => (c % 3 === 0 ? c + 2 : c - 1);

function clean(a, len) {
  if (!a || a.length < len) return null;
  const r = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const x = a[i];
    r[i] = Math.abs(x) < 1e30 ? x + 0 : 0;
  }
  return r;
}

function sanitize(mesh) {
  const src = mesh?.positions || [],
    n = Math.floor(src.length / 3);
  const idx = mesh?.indices || Uint32Array.from({ length: n - (n % 3) }, (_, i) => i);
  const pos = new Float32Array(3 * n),
    ok = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    if (!fin(src[j]) || !fin(src[j + 1]) || !fin(src[j + 2])) continue;
    ok[i] = 1;
    pos[j] = src[j] + 0;
    pos[j + 1] = src[j + 1] + 0;
    pos[j + 2] = src[j + 2] + 0;
  }
  const ind = new Uint32Array(idx.length - (idx.length % 3));
  let m = 0;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i],
      b = idx[i + 1],
      c = idx[i + 2];
    if (ok[a] === 1 && ok[b] === 1 && ok[c] === 1) {
      ind[m++] = a;
      ind[m++] = b;
      ind[m++] = c;
    }
  }
  return { n, pos, nrm: clean(mesh?.normals, 3 * n), att: clean(mesh?.attrs, 4 * n), ind: ind.subarray(0, m) };
}

function weld(pos, ind) {
  const key = new Int32Array(pos.buffer),
    n = pos.length / 3;
  const id = new Int32Array(n).fill(-1),
    first = new Int32Array(n);
  let cap = 16,
    count = 0;
  while (cap < 2 * n) cap *= 2;
  const table = new Int32Array(cap).fill(-1);
  for (let j = 0; j < ind.length; j++) {
    const i = ind[j];
    if (id[i] >= 0) continue;
    const x = key[3 * i],
      y = key[3 * i + 1],
      z = key[3 * i + 2];
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    for (h = (h ^ (h >>> 12)) & (cap - 1); ; h = (h + 1) & (cap - 1)) {
      const e = table[h],
        f = 3 * first[e < 0 ? 0 : e];
      if (e < 0) {
        table[h] = id[i] = count;
        first[count++] = i;
        break;
      }
      if (key[f] === x && key[f + 1] === y && key[f + 2] === z) {
        id[i] = e;
        break;
      }
    }
  }
  return { id, first, count };
}

function unit(O, j, x, y, z, F, f) {
  const l = Math.sqrt(x * x + y * y + z * z);
  if (l > 1e-20) {
    O[j] = x / l;
    O[j + 1] = y / l;
    O[j + 2] = z / l;
    return;
  }
  O[j] = F ? F[f] : 0;
  O[j + 1] = F ? F[f + 1] : 1;
  O[j + 2] = F ? F[f + 2] : 0;
}
function dist2(P, a, b) {
  a *= 3;
  b *= 3;
  const x = P[a] - P[b],
    y = P[a + 1] - P[b + 1],
    z = P[a + 2] - P[b + 2];
  return x * x + y * y + z * z;
}

function cross(P, a, b, c, R) {
  a *= 3;
  b *= 3;
  c *= 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  const x = (R[0] = uy * vz - uz * vy),
    y = (R[1] = uz * vx - ux * vz),
    z = (R[2] = ux * vy - uy * vx);
  return Math.sqrt(x * x + y * y + z * z);
}
function segD2(P, p, a, b) {
  p *= 3;
  a *= 3;
  b *= 3;
  const ex = P[b] - P[a],
    ey = P[b + 1] - P[a + 1],
    ez = P[b + 2] - P[a + 2];
  let x = P[p] - P[a],
    y = P[p + 1] - P[a + 1],
    z = P[p + 2] - P[a + 2];
  const l = ex * ex + ey * ey + ez * ez;
  let t = l > 0 ? (x * ex + y * ey + z * ez) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  x -= t * ex;
  y -= t * ey;
  z -= t * ez;
  return x * x + y * y + z * z;
}

function triD2(P, p, a, b, c) {
  const i = 3 * a,
    j = 3 * b,
    k = 3 * c,
    q = 3 * p;
  const ux = P[j] - P[i],
    uy = P[j + 1] - P[i + 1],
    uz = P[j + 2] - P[i + 2];
  const vx = P[k] - P[i],
    vy = P[k + 1] - P[i + 1],
    vz = P[k + 2] - P[i + 2];
  const wx = P[q] - P[i],
    wy = P[q + 1] - P[i + 1],
    wz = P[q + 2] - P[i + 2];
  const uu = ux * ux + uy * uy + uz * uz,
    uv = ux * vx + uy * vy + uz * vz,
    vv = vx * vx + vy * vy + vz * vz;
  const wu = wx * ux + wy * uy + wz * uz,
    wv = wx * vx + wy * vy + wz * vz,
    det = uu * vv - uv * uv;
  if (det > 1e-10 * uu * vv) {
    const s = (vv * wu - uv * wv) / det,
      t = (uu * wv - uv * wu) / det;
    if (s >= 0 && t >= 0 && s + t <= 1) {
      const x = wx - s * ux - t * vx,
        y = wy - s * uy - t * vy,
        z = wz - s * uz - t * vz;
      return x * x + y * y + z * z;
    }
    let d = Infinity;
    if (t <= 0) d = segD2(P, p, a, b);
    if (s <= 0) d = Math.min(d, segD2(P, p, a, c));
    if (s + t >= 1) d = Math.min(d, segD2(P, p, b, c));
    return d;
  }
  return Math.min(segD2(P, p, a, b), segD2(P, p, b, c), segD2(P, p, a, c));
}

function qerr(Q, u, v, P) {
  const i = 11 * u,
    j = 11 * v,
    x = P[3 * v],
    y = P[3 * v + 1],
    z = P[3 * v + 2];
  const e =
    x * (x * (Q[i] + Q[j]) + 2 * (y * (Q[i + 1] + Q[j + 1]) + z * (Q[i + 2] + Q[j + 2]) + Q[i + 6] + Q[j + 6])) +
    y * (y * (Q[i + 3] + Q[j + 3]) + 2 * (z * (Q[i + 4] + Q[j + 4]) + Q[i + 7] + Q[j + 7])) +
    z * (z * (Q[i + 5] + Q[j + 5]) + 2 * (Q[i + 8] + Q[j + 8])) +
    Q[i + 9] +
    Q[j + 9];
  return e > 0 ? e / (Q[i + 10] + Q[j + 10] + 1e-20) : 0;
}

function addPlane(Q, u, P, v, a, b, c, w) {
  const o = 11 * u,
    d = -(a * P[3 * v] + b * P[3 * v + 1] + c * P[3 * v + 2]);
  Q[o] += w * a * a;
  Q[o + 1] += w * a * b;
  Q[o + 2] += w * a * c;
  Q[o + 3] += w * b * b;
  Q[o + 4] += w * b * c;
  Q[o + 5] += w * c * c;
  Q[o + 6] += w * a * d;
  Q[o + 7] += w * b * d;
  Q[o + 8] += w * c * d;
  Q[o + 9] += w * d * d;
}

const CREASE = 0.65;
const FREE = 0,
  BORDER = 1,
  LOCK = 2;
const num = (x, d) => (typeof x === 'number' && !Number.isNaN(x) ? x : d);

export function buildLods(mesh, opts = {}) {
  opts = opts || {};
  const maxLods = Math.max(1, Math.min(32, Math.floor(num(opts.maxLods, 6))));
  const ratio = opts.ratio > 0 && opts.ratio < 1 ? +opts.ratio : 0.3;
  const minTris = Math.max(1, num(opts.minTris, 12));
  const { pos, nrm, att, ind } = sanitize(mesh);
  const V = weld(pos, ind),
    nv = V.count;
  const cv = new Int32Array(ind.length),
    src = new Uint32Array(ind.length);
  let nc = 0;
  for (let i = 0; i < ind.length; i += 3) {
    const a = V.id[ind[i]],
      b = V.id[ind[i + 1]],
      c = V.id[ind[i + 2]];
    if (a === b || b === c || c === a) continue;
    cv[nc] = a;
    cv[nc + 1] = b;
    cv[nc + 2] = c;
    src[nc] = ind[i];
    src[nc + 1] = ind[i + 1];
    src[nc + 2] = ind[i + 2];
    nc += 3;
  }
  const head = new Int32Array(nv).fill(-1),
    link = new Int32Array(nc);
  for (let c = nc - 1; c >= 0; c--) {
    link[c] = head[cv[c]];
    head[cv[c]] = c;
  }
  const P = new Float64Array(3 * nv),
    lo = new Float64Array(3).fill(Infinity),
    hi = new Float64Array(3).fill(-Infinity);
  for (let v = 0; v < nv; v++)
    if (head[v] >= 0)
      for (let k = 0; k < 3; k++) {
        const x = (P[3 * v + k] = pos[3 * V.first[v] + k]);
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
  const scale = nc ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1 : 1;
  for (let i = 0; i < 3 * nv; i++) P[i] = (P[i] - 0.5 * (lo[i % 3] + hi[i % 3])) / scale;
  const F = new Float64Array(nc),
    area = new Float64Array(nc / 3),
    R = new Float64Array(3),
    S = new Float64Array(3);
  for (let c = 0; c < nc; c += 3) {
    area[c / 3] = cross(P, cv[c], cv[c + 1], cv[c + 2], R);
    unit(F, c, R[0], R[1], R[2]);
  }
  const ws = new Int32Array(nv + 1),
    wv = new Int32Array(nc),
    wsrc = new Int32Array(nc);
  const cw = new Int32Array(nc),
    wdeg = new Int32Array(nc),
    G0 = new Float64Array(3 * nc);
  const same = (T, s, a, b) => {
    for (let k = 0; k < s; k++) if (T[s * a + k] !== T[s * b + k]) return false;
    return true;
  };
  let nw = 0;
  for (let v = 0; v < nv; v++) {
    ws[v] = nw;
    for (let c = head[v]; c >= 0; c = link[c]) {
      const f = c - (c % 3),
        s = src[c],
        ar = area[f / 3];
      let w = -1,
        bd = CREASE;
      for (let q = nw - 1; q >= ws[v] && q >= nw - 64; q--) {
        const r = wsrc[q];
        if ((r === s && (nrm || att)) || (nrm && same(nrm, 3, r, s) && (!att || same(att, 4, r, s)))) {
          w = q;
          break;
        }
        if (nrm) continue;
        const g = Math.sqrt(G0[3 * q] * G0[3 * q] + G0[3 * q + 1] * G0[3 * q + 1] + G0[3 * q + 2] * G0[3 * q + 2]);
        const d = g > 0 && ar > 0 ? (G0[3 * q] * F[f] + G0[3 * q + 1] * F[f + 1] + G0[3 * q + 2] * F[f + 2]) / g : 2;
        if (d > bd && (!att || same(att, 4, r, s))) {
          bd = d;
          w = q;
        }
      }
      if (w < 0) {
        w = nw++;
        wv[w] = v;
        wsrc[w] = s;
      }
      cw[c] = w;
      wdeg[w]++;
      const k = Math.sqrt(ar);
      G0[3 * w] += F[f] * k;
      G0[3 * w + 1] += F[f + 1] * k;
      G0[3 * w + 2] += F[f + 2] * k;
    }
  }
  ws[nv] = nw;
  const N0 = new Float64Array(3 * nw);
  for (let w = 0; w < nw; w++) {
    const i = 3 * w,
      s = 3 * wsrc[w];
    unit(G0, i, G0[i], G0[i + 1], G0[i + 2]);
    if (nrm) unit(N0, i, nrm[s], nrm[s + 1], nrm[s + 2], G0, i);
    else unit(N0, i, G0[i], G0[i + 1], G0[i + 2]);
  }
  const A = new Float32Array(4 * nw);
  if (att)
    for (let k = 0; k < 4; k++) {
      let mn = Infinity,
        mx = -Infinity;
      for (let w = 0; w < nw; w++) {
        const x = att[4 * wsrc[w] + k];
        if (x < mn) mn = x;
        if (x > mx) mx = x;
      }
      if (mx > mn) for (let w = 0; w < nw; w++) A[4 * w + k] = (att[4 * wsrc[w] + k] - mn) / (mx - mn);
    }
  const dA = (a, b) => {
    a *= 4;
    b *= 4;
    const x = A[a] - A[b],
      y = A[a + 1] - A[b + 1],
      z = A[a + 2] - A[b + 2],
      w = A[a + 3] - A[b + 3];
    return x * x + y * y + z * z + w * w;
  };
  const dN = (a, b) => 1 - (N0[3 * a] * N0[3 * b] + N0[3 * a + 1] * N0[3 * b + 1] + N0[3 * a + 2] * N0[3 * b + 2]);
  const Q = new Float64Array(11 * nv),
    kind = new Uint8Array(nv),
    seam = new Uint8Array(nv);
  const tag = new Int32Array(nv),
    cnt = new Int32Array(nv),
    dir = new Int32Array(nv);
  let tick = 0,
    mixed = false;
  const classify = (v) => {
    let w0 = -1,
      s = 0,
      k = 0;
    for (let w = ws[v]; w < ws[v + 1]; w++)
      if (wdeg[w] > 0) {
        k++;
        if (w0 < 0) w0 = w;
        else if (s < 2) s = att && dA(w0, w) > 1e-6 ? 2 : 1;
      }
    seam[v] = k > 4 ? 1 : s;
  };
  const mark = (x) => {
    if (tag[x] !== tick) {
      tag[x] = tick;
      cnt[x] = dir[x] = 0;
    }
    cnt[x]++;
  };
  const countRing = (v) => {
    tick++;
    for (let c = head[v]; c >= 0; c = link[c]) {
      mark(cv[nx(c)]);
      dir[cv[nx(c)]]++;
      mark(cv[pv(c)]);
    }
  };
  const wall = (v, x, f, wt) => {
    const ex = P[3 * x] - P[3 * v],
      ey = P[3 * x + 1] - P[3 * v + 1],
      ez = P[3 * x + 2] - P[3 * v + 2];
    unit(R, 0, ey * F[f + 2] - ez * F[f + 1], ez * F[f] - ex * F[f + 2], ex * F[f + 1] - ey * F[f]);
    if (area[f / 3] > 0) addPlane(Q, v, P, v, R[0], R[1], R[2], wt * dist2(P, v, x));
  };
  for (let v = 0; v < nv; v++) {
    countRing(v);
    classify(v);
    let nb = 0,
      bad = false;
    for (let c = head[v]; c >= 0; c = link[c]) {
      const f = c - (c % 3),
        w = area[f / 3];
      if (w > 0) {
        addPlane(Q, v, P, v, F[f], F[f + 1], F[f + 2], w);
        Q[11 * v + 10] += w;
      }
      for (let k = 0; k < 2; k++) {
        const x = cv[k ? pv(c) : nx(c)],
          m = cnt[x];
        if (m === 1) {
          nb++;
          wall(v, x, f, 8);
        } else if (m > 2) bad = true;
        else if (m === 2) {
          if (dir[x] !== 1) mixed = true;
          cnt[x] = -1 - cw[c];
        } else if (seam[v] === 2 && dA(-1 - m, cw[c]) > 1e-6) wall(v, x, f, 1);
      }
    }
    kind[v] = bad || (nb !== 0 && nb !== 2) || (nb > 0 && opts.lockBorder) ? LOCK : nb ? BORDER : FREE;
  }
  const nearest = (w, v) => {
    let best = -1,
      bs = Infinity;
    for (let q = ws[v], seen = 0; q < ws[v + 1] && seen < 32; q++)
      if (wdeg[q] > 0) {
        const s = 16 * dA(w, q) + dN(w, q);
        seen++;
        if (s < bs) {
          bs = s;
          best = q;
        }
      }
    return best;
  };
  const to = new Int32Array(nw),
    used = new Int32Array(nw);
  let utick = 0;
  const mapWedges = (u, v) => {
    let pen = 0;
    utick++;
    for (let c = head[u]; c >= 0; c = link[c]) to[cw[c]] = -1;
    for (let c = head[u]; c >= 0; c = link[c]) {
      const d = cv[nx(c)] === v ? nx(c) : cv[pv(c)] === v ? pv(c) : -1,
        w = cw[c];
      if (d < 0 || to[w] >= 0) continue;
      const q = (to[w] = cw[d]);
      pen += (used[q] === utick ? 2 : 0.02) * dA(w, q);
      used[q] = utick;
    }
    for (let c = head[u]; c >= 0; c = link[c]) {
      const w = cw[c];
      if (to[w] < 0) pen += 2 * dA(w, (to[w] = nearest(w, v)));
    }
    return pen;
  };
  const cost = (c, d, cap) => {
    const u = cv[c],
      v = cv[d],
      l = dist2(P, u, v),
      e = qerr(Q, u, v, P) + 0.001 * l + 1e-15;
    if (!att || e >= cap) return e;
    return e + l * (seam[u] === 2 ? mapWedges(u, v) : 0.02 * dA(cw[c], cw[d]));
  };
  const legal = (u, v) => {
    const t = ++tick;
    let deg = 0,
      shared = 0,
      common = 0;
    for (let c = head[v]; c >= 0; c = link[c]) {
      tag[cv[nx(c)]] = tag[cv[pv(c)]] = t;
      if (++deg > 64) return false;
    }
    tick++;
    for (let c = head[u]; c >= 0; c = link[c]) {
      const b = cv[nx(c)],
        d = cv[pv(c)];
      if (tag[b] === t) {
        tag[b] = tick;
        common++;
      }
      if (tag[d] === t) {
        tag[d] = tick;
        common++;
      }
      if (b === v || d === v) {
        shared++;
        continue;
      }
      const l0 = cross(P, u, b, d, R),
        l1 = cross(P, v, b, d, S);
      if (l0 > 1e-14 && (l1 < 1e-3 * l0 || R[0] * S[0] + R[1] * S[1] + R[2] * S[2] < 0.4 * l0 * l1)) return false;
    }
    return common === shared && shared === (kind[u] === BORDER ? 1 : 2);
  };
  const up = new Int32Array(nv),
    chain = new Int32Array(nv).fill(-1),
    tail = new Int32Array(nv);
  const wup = new Int32Array(nw),
    gone = new Uint8Array(nc / 3);
  for (let v = 0; v < nv; v++) up[v] = tail[v] = v;
  for (let w = 0; w < nw; w++) wup[w] = w;
  let alive = nc / 3;
  const drop = (x) => {
    for (let c = head[x], last = -1; c >= 0; c = link[c]) {
      if (!gone[(c / 3) | 0]) {
        last = c;
        continue;
      }
      wdeg[cw[c]]--;
      if (last < 0) head[x] = link[c];
      else link[last] = link[c];
    }
    if (seam[x]) classify(x);
  };
  const collapse = (u, v) => {
    mapWedges(u, v);
    for (let c = head[u], l; c >= 0; c = l) {
      l = link[c];
      const b = cv[nx(c)],
        d = cv[pv(c)],
        w = cw[c];
      wup[w] = to[w];
      wdeg[w]--;
      if (b === v || d === v) {
        gone[(c / 3) | 0] = 1;
        alive--;
        drop(b === v ? d : b);
        continue;
      }
      cv[c] = v;
      cw[c] = to[w];
      wdeg[cw[c]]++;
      link[c] = head[v];
      head[v] = c;
    }
    head[u] = -1;
    drop(v);
    for (let k = 0; k < 11; k++) Q[11 * v + k] += Q[11 * u + k];
    up[u] = v;
    chain[tail[v]] = u;
    tail[v] = tail[u];
  };
  const best = new Float64Array(nv),
    tgt = new Int32Array(nv).fill(-1),
    exact = new Uint8Array(nv);
  const heap = new Int32Array(nv),
    at = new Int32Array(nv).fill(-1);
  let hn = 0;
  const sift = (i, v) => {
    const e = best[v];
    for (let p = (i - 1) >> 1; i > 0 && best[heap[p]] > e; i = p, p = (i - 1) >> 1) at[(heap[i] = heap[p])] = i;
    for (let c = 2 * i + 1; c < hn; i = c, c = 2 * i + 1) {
      if (c + 1 < hn && best[heap[c + 1]] < best[heap[c]]) c++;
      if (best[heap[c]] >= e) break;
      at[(heap[i] = heap[c])] = i;
    }
    at[(heap[i] = v)] = i;
  };
  const unheap = (v) => {
    const i = at[v];
    if (i < 0) return;
    at[v] = -1;
    if (i < --hn) sift(i, heap[hn]);
  };
  const evaluate = (u, strict) => {
    if (kind[u] === LOCK || head[u] < 0) return;
    let bv = -1,
      be = Infinity;
    const sides = mixed || kind[u] === BORDER ? 2 : 1;
    for (let c = head[u], i = 0; c >= 0 && i < 64; c = link[c], i++) {
      for (let k = 0; k < sides; k++) {
        const d = k ? pv(c) : nx(c),
          v = cv[d];
        if (kind[u] === BORDER) {
          let m = 0;
          for (let o = head[u]; o >= 0; o = link[o]) if (cv[nx(o)] === v || cv[pv(o)] === v) m++;
          if (m !== 1) continue;
        }
        const e = cost(c, d, be);
        if (e < be && (!strict || legal(u, v))) {
          be = e;
          bv = v;
        }
      }
    }
    best[u] = be;
    tgt[u] = bv;
    exact[u] = strict ? 1 : 0;
    if (bv < 0) unheap(u);
    else sift(at[u] >= 0 ? at[u] : hn++, u);
  };
  const reduce = (goal) => {
    if (!hn) for (let u = 0; u < nv; u++) evaluate(u, false);
    while (alive > goal && hn > 0) {
      const u = heap[0];
      if (!legal(u, tgt[u])) {
        const e = best[u];
        evaluate(u, true);
        if (best[u] > e) continue;
      }
      const v = tgt[u];
      unheap(u);
      collapse(u, v);
      evaluate(v, false);
      for (let c = head[v]; c >= 0; c = link[c]) {
        const x = cv[nx(c)];
        if (tgt[x] === u || tgt[x] === v || tgt[x] < 0 || exact[x] || kind[x] === BORDER) evaluate(x, false);
        else if (kind[x] === FREE) {
          const e = cost(nx(c), c, best[x]);
          if (e < best[x]) {
            best[x] = e;
            tgt[x] = v;
            sift(at[x], x);
          }
        }
        if (mixed || kind[cv[pv(c)]] === BORDER) evaluate(cv[pv(c)], false);
      }
    }
  };
  let near = 0;
  const ringD = (p, v, stop) => {
    let d = Infinity;
    near = v;
    if (kind[p] === BORDER) {
      countRing(v);
      for (let c = head[v]; c >= 0; c = link[c])
        for (let k = 0; k < 2; k++) {
          const x = cv[k ? pv(c) : nx(c)];
          if (cnt[x] === 1) {
            const e = segD2(P, p, v, x);
            if (e < d) {
              d = e;
              near = x;
            }
          }
        }
      if (d < Infinity) return d;
    }
    for (let c = head[v]; c >= 0 && d > stop; c = link[c]) {
      const b = cv[nx(c)],
        e = cv[pv(c)],
        t = triD2(P, p, v, b, e);
      if (t < d) {
        d = t;
        near = dist2(P, p, b) < dist2(P, p, e) ? b : e;
      }
    }
    return d;
  };
  const root = (v) => {
    let r = v;
    while (up[r] !== r) r = up[r];
    return (up[v] = r);
  };
  const anchor = new Int32Array(nv).fill(-1),
    vis = new Int32Array(nv),
    queue = new Int32Array(256);
  let vtick = 0;
  const measure = () => {
    let worst = 0,
      budget = 20 * nv + 1e5;
    for (let v = 0; v < nv; v++) {
      if (head[v] < 0) continue;
      for (let p = chain[v]; p >= 0; p = chain[p]) {
        let x0 = anchor[p] >= 0 ? root(anchor[p]) : v,
          d = ringD(p, x0, worst);
        if (d > worst) {
          vis[(queue[0] = x0)] = ++vtick;
          let qt = 1;
          for (let qi = 0; qi < qt && d > worst; qi++) {
            const x = queue[qi];
            for (let c = head[x]; c >= 0; c = link[c])
              for (let k = 0; k < 2; k++) {
                const y = cv[k ? pv(c) : nx(c)];
                if (vis[y] === vtick || qt >= 256 || --budget < 0) continue;
                vis[y] = vtick;
                if (dist2(P, p, y) > 4 * d + dist2(P, x, y)) continue;
                queue[qt++] = y;
                const e = ringD(p, y, worst);
                if (e < d) {
                  d = e;
                  x0 = y;
                  if (d <= worst) break;
                }
              }
          }
          if (d > worst) worst = d;
        }
        anchor[p] = x0;
      }
    }
    return Math.sqrt(worst) * scale;
  };
  const lods = [],
    slot = new Int32Array(nw),
    G = new Float64Array(3 * nw);
  let prevOwn = null;
  const emit = (error) => {
    let m = 0;
    for (let w = 0; w < nw; w++) slot[w] = wdeg[w] > 0 ? m++ : -1;
    const own = new Int32Array(m),
      OP = new Float32Array(3 * m),
      ON = new Float32Array(3 * m);
    const OA = att ? new Float32Array(4 * m) : null,
      I = new Uint32Array(3 * alive);
    G.fill(0);
    for (let c = 0, j = 0; c < nc; c += 3) {
      if (gone[c / 3]) continue;
      I[j] = slot[cw[c]];
      I[j + 1] = slot[cw[c + 1]];
      I[j + 2] = slot[cw[c + 2]];
      j += 3;
      if (!prevOwn) continue;
      const l = cross(P, cv[c], cv[c + 1], cv[c + 2], R),
        s = l > 0 ? 1 / Math.sqrt(l) : 0;
      for (let i = c; i < c + 3; i++) {
        const g = 3 * cw[i];
        G[g] += R[0] * s;
        G[g + 1] += R[1] * s;
        G[g + 2] += R[2] * s;
      }
    }
    for (let w = 0; w < nw; w++) {
      const i = slot[w],
        g = 3 * w,
        s = wsrc[w];
      if (i < 0) continue;
      own[i] = w;
      for (let k = 0; k < 3; k++) {
        OP[3 * i + k] = pos[3 * s + k];
        ON[3 * i + k] = N0[g + k];
      }
      if (OA) for (let k = 0; k < 4; k++) OA[4 * i + k] = att[4 * s + k];
      if (!prevOwn) continue;
      unit(G, g, G[g], G[g + 1], G[g + 2], nrm ? G0 : N0, g);
      if (nrm)
        unit(
          ON,
          3 * i,
          N0[g] + 0.5 * (G[g] - G0[g]),
          N0[g + 1] + 0.5 * (G[g + 1] - G0[g + 1]),
          N0[g + 2] + 0.5 * (G[g + 2] - G0[g + 2]),
          G,
          g,
        );
      else {
        ON[3 * i] = G[g];
        ON[3 * i + 1] = G[g + 1];
        ON[3 * i + 2] = G[g + 2];
      }
    }
    if (prevOwn) {
      const L = lods[lods.length - 1];
      for (let i = 0; i < prevOwn.length; i++) {
        let w = prevOwn[i];
        while (wup[w] !== w) w = wup[w];
        if (slot[w] < 0) w = wup[w] = nearest(w, root(wv[w]));
        for (let k = 0; k < 3; k++) {
          L.morphP[3 * i + k] = OP[3 * slot[w] + k];
          L.morphN[3 * i + k] = ON[3 * slot[w] + k];
        }
      }
      L.morphError = error;
    }
    lods.push({
      positions: OP,
      normals: ON,
      attrs: OA,
      indices: I,
      morphP: OP.slice(),
      morphN: ON.slice(),
      error,
      morphError: Infinity,
    });
    prevOwn = own;
  };
  emit(0);
  while (lods.length < maxLods && alive > minTris) {
    const before = alive,
      goal = Math.max(minTris, Math.floor(before * ratio));
    reduce(goal);
    if (alive > goal && before - alive < 0.5 * (before - goal)) break;
    emit(Math.max(lods[lods.length - 1].error, measure()));
    if (alive > goal) break;
  }
  return lods;
}

export function chunkMesh(mesh, maxTris = 20000) {
  maxTris = Math.max(1, Math.floor(num(maxTris, 20000)));
  const { n, pos, nrm, att, ind } = sanitize(mesh),
    nt = ind.length / 3;
  const C = new Float64Array(3 * nt),
    order = new Uint32Array(nt),
    map = new Int32Array(n).fill(-1);
  for (let t = 0; t < nt; t++) {
    order[t] = t;
    for (let i = 3 * t; i < 3 * t + 3; i++) for (let k = 0; k < 3; k++) C[3 * t + k] += pos[3 * ind[i] + k] / 3;
  }
  const out = [],
    stack = nt ? [[0, nt]] : [];
  const swap = (i, j) => {
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  };
  while (stack.length) {
    const [a, b] = stack.pop(),
      parts = Math.ceil((b - a) / maxTris);
    if (parts > 1) {
      let ax = 0,
        ext = -1;
      for (let k = 0; k < 3; k++) {
        let mn = Infinity,
          mx = -Infinity;
        for (let i = a; i < b; i++) {
          const x = C[3 * order[i] + k];
          if (x < mn) mn = x;
          if (x > mx) mx = x;
        }
        if (mx - mn > ext) {
          ext = mx - mn;
          ax = k;
        }
      }
      const key = (i) => C[3 * order[i] + ax],
        mid = a + Math.round(((b - a) * (parts >> 1)) / parts);
      for (let l = a, r = b - 1, it = 0; l < r; it++) {
        if (it > 64) {
          order.subarray(l, r + 1).sort((s, t) => C[3 * s + ax] - C[3 * t + ax] || s - t);
          break;
        }
        const x = key(l),
          y = key((l + r) >> 1),
          z = key(r),
          pivot = Math.max(Math.min(x, y), Math.min(Math.max(x, y), z));
        let i = l,
          j = r;
        while (i <= j) {
          while (key(i) < pivot) i++;
          while (key(j) > pivot) j--;
          if (i <= j) swap(i++, j--);
        }
        if (mid <= j) r = j;
        else if (mid >= i) l = i;
        else break;
      }
      stack.push([mid, b], [a, mid]);
      continue;
    }
    const I = new Uint32Array(3 * (b - a)),
      own = [];
    for (let i = 0; i < I.length; i++) {
      const v = ind[3 * order[a + ((i / 3) | 0)] + (i % 3)];
      if (map[v] < 0) map[v] = own.push(v) - 1;
      I[i] = map[v];
    }
    const pick = (T, s) => {
      if (!T) return null;
      const O = new Float32Array(s * own.length);
      for (let i = 0; i < own.length; i++) for (let k = 0; k < s; k++) O[s * i + k] = T[s * own[i] + k];
      return O;
    };
    out.push({ positions: pick(pos, 3), normals: pick(nrm, 3), attrs: pick(att, 4), indices: I });
    for (const v of own) map[v] = -1;
  }
  return out;
}
