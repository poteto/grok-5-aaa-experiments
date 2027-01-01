export const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const sgn = (a, b, c) => hash(a, b, c) * 2 - 1;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const norm = (v) => {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (l < 1e-12) return null;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};

export const KIND = { 1: 'palm', 2: 'palm' };

export function segment(g) {
  const I = g.index,
    E = g.extra,
    P = g.position,
    W = g.wind,
    nv = P.length / 3;
  const comps = [];
  let t = 0,
    top = -1,
    last = null;
  while (t < I.length) {
    const t0 = t;
    let lo = I[t],
      hi = lo;
    for (; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        l = Math.min(a, b, c),
        h = Math.max(a, b, c);
      if (t > t0 && (l > hi || h < lo)) break;
      if (l < lo) lo = l;
      if (h > hi) hi = h;
    }
    if (lo <= top) {
      if (last && lo >= last.lo && last.t1 === t0) {
        last.hi = top = Math.max(top, hi);
        last.t1 = t;
        continue;
      }
      return null;
    }
    top = hi;
    const cls = Math.floor(E[lo * 4 + 2] / 32);
    last = { lo, hi, t0, t1: t, cls };
    if (KIND[cls]) comps.push(last);
  }
  const fronds = [];
  let F = null,
    prev = null;
  for (const c of comps) {
    const o = c.lo * 4,
      e0 = E[o],
      mode = Math.floor(e0 + 0.005),
      dmg = e0 - mode,
      tr = E[o + 3],
      kind = KIND[c.cls];
    const same = prev && c.lo - prev.hi < 8 && W[prev.lo * 4 + 1] === W[o + 1] && prev.cls === c.cls;
    const twin =
      same &&
      E[prev.lo * 4 + 2] === E[o + 2] &&
      Math.abs(E[prev.lo * 4] - e0) < 0.05 &&
      Math.abs(E[prev.lo * 4 + 1] - E[o + 1]) < 0.05;
    if (!same) F = null;
    prev = c;
    if (mode > 3 || mode === 2) {
      F = null;
      continue;
    }
    const dead = dmg > 0.94;
    const stem = (mode === 3 && tr < 0.46) || (mode === 0 && tr <= 0.25) || (dead && mode === 3);
    if (stem) {
      if (dead) {
        F = null;
        continue;
      }
      if (F) {
        const sl = dist(pt(P, F.stem.lo), pt(P, F.stem.hi)),
          cl = dist(pt(P, c.lo), pt(P, c.hi)),
          off = dist(pt(P, c.lo), pt(P, F.stem.lo));
        if (
          kind === 'maiden'
            ? F.leaves.length === 0 || (cl < sl * 0.6 && off > sl * 0.1 && off < sl * 1.3)
            : F.leaves.length === 0 && off > sl * 0.05 && off < sl * 0.5 && mode === 3 && tr > 0.4
        ) {
          F.wires.push(c);
          continue;
        }
      }
      F = { stem: c, wires: [], leaves: [], cls: c.cls, kind };
      fronds.push(F);
      continue;
    }
    if (!F) continue;
    if (dead && kind !== 'maiden' && !F.leaves.length) {
      if (F.wires.length > 60 || c.hi - c.lo > 8) {
        F = null;
        continue;
      }
      F.wires.push(c);
      continue;
    }
    const L = F.leaves[F.leaves.length - 1];
    if (twin && L && c.lo - L.hi < 8 && kind !== 'maiden' && !dead) {
      const a = L.parts[0];
      if (
        kind === 'palm'
          ? L.parts.length === 1 && a.hi - a.lo === c.hi - c.lo && g.uv[c.lo * 2] !== g.uv[a.lo * 2]
          : L.parts.length > 1 || ((mode === 1 || c.hi - c.lo !== a.hi - a.lo) && near(P, a, c))
      ) {
        L.parts.push(c);
        L.hi = c.hi;
        L.t1 = c.t1;
        continue;
      }
    }
    F.leaves.push({ lo: c.lo, hi: c.hi, t0: c.t0, t1: c.t1, parts: [c], dead, mode });
  }
  return fronds.filter((f) => f.leaves.length >= 6);
}
const pt = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
function near(P, a, c) {
  const A = pt(P, a.lo),
    B = pt(P, a.hi),
    C = pt(P, c.lo),
    l = dist(A, B) || 1e-6;
  return dist(A, C) < l * 1.3 + 1e-4 && dist(B, C) < l * 1.3 + 1e-4;
}

function spineOf(g, c) {
  const P = g.position,
    I = g.index,
    n = c.hi - c.lo + 1;
  let w = 1e9;
  for (let t = c.t0; t < Math.min(c.t1, c.t0 + 36); t += 3)
    for (let k = 0; k < 3; k++) {
      const d = Math.abs(I[t + k] - I[t + ((k + 1) % 3)]);
      if (d >= 2 && d < w) w = d;
    }
  if (w > 16) w = 2;
  const rows = Math.floor(n / w);
  if (rows < 2) return null;
  const S = [];
  for (let r = 0; r < rows; r++) {
    const q = [0, 0, 0];
    let m = w;
    const i0 = c.lo + r * w,
      i1 = i0 + w - 1;
    if (w > 2 && dist(pt(P, i0), pt(P, i1)) < 1e-6) m = w - 1;
    for (let k = 0; k < m; k++) for (let j = 0; j < 3; j++) q[j] += P[(i0 + k) * 3 + j] / m;
    S.push(q);
  }
  if (n % w === 1) S.push(pt(P, c.hi));
  return S;
}

export function analyse(g, F) {
  const P = g.position,
    N = g.normal,
    E = g.extra,
    C = g.color;
  let S = spineOf(g, F.stem);
  if (!S) return null;
  let acc = [0];
  for (let i = 1; i < S.length; i++) acc.push(acc[i - 1] + dist(S[i], S[i - 1]));
  const L0 = acc[acc.length - 1];
  if (L0 < 1e-3) return null;
  const n0 = S.length - 1,
    endT = norm([S[n0][0] - S[n0 - 1][0], S[n0][1] - S[n0 - 1][1], S[n0][2] - S[n0 - 1][2]]);
  if (!endT) return null;
  S = [...S, [0, 1, 2].map((j) => S[n0][j] + endT[j] * L0 * 0.25)];
  acc.push(L0 * 1.25);
  const ns = S.length - 1,
    SG = new Float64Array(ns * 8);
  for (let i = 0; i < ns; i++) {
    const A = S[i],
      B = S[i + 1],
      ex = B[0] - A[0],
      ey = B[1] - A[1],
      ez = B[2] - A[2];
    SG.set([A[0], A[1], A[2], ex, ey, ez, 1 / (ex * ex + ey * ey + ez * ez || 1e-12), acc[i]], i * 8);
  }
  const proj = (x, y, z, out) => {
    let best = 1e18,
      bi = 0,
      bu = 0;
    for (let i = 0, o = 0; i < ns; i++, o += 8) {
      const ax = x - SG[o],
        ay = y - SG[o + 1],
        az = z - SG[o + 2],
        ex = SG[o + 3],
        ey = SG[o + 4],
        ez = SG[o + 5];
      let u = (ax * ex + ay * ey + az * ez) * SG[o + 6];
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const dx = ax - ex * u,
        dy = ay - ey * u,
        dz = az - ez * u,
        d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d;
        bi = i;
        bu = u;
      }
    }
    out.s = acc[bi] + (acc[bi + 1] - acc[bi]) * bu;
    out.d = Math.sqrt(best);
    return out;
  };
  const tmp = {};
  let age = 0,
    live = 0,
    deadN = 0,
    maxLen = 0;
  const up = [0, 0, 0];
  for (const L of F.leaves) {
    if (L.dead) {
      deadN++;
    }
    const cnt = L.hi - L.lo + 1,
      step = cnt > 24 ? Math.ceil(cnt / 24) : 1;
    let bi = L.lo;
    if (F.kind !== 'maiden') {
      let bd = 1e18;
      const scan = (a, b, st) => {
        for (let i = a; i <= b; i += st) {
          proj(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], tmp);
          if (tmp.d < bd - 1e-7) {
            bd = tmp.d;
            bi = i;
          }
        }
      };
      const e = L.parts.length > 2 ? L.parts[0].hi : L.hi;
      if (e - L.lo <= 40 && g.uv[L.lo * 2 + 1] < 0.1 && g.uv[e * 2 + 1] > 0.8) scan(L.lo, Math.min(e, L.lo + 3), 1);
      else {
        const st = Math.max(1, Math.ceil((e - L.lo) / 10));
        scan(L.lo, e, st);
        if (st > 1) {
          const c0 = bi;
          scan(Math.max(L.lo, c0 - st + 1), Math.min(e, c0 + st - 1), 1);
        }
      }
    }
    let B = pt(P, bi),
      far = bi,
      fd = 0;
    for (let i = L.lo; i <= L.hi; i++) {
      const dx = P[i * 3] - B[0],
        dy = P[i * 3 + 1] - B[1],
        dz = P[i * 3 + 2] - B[2],
        d = dx * dx + dy * dy + dz * dz;
      if (d > fd) {
        fd = d;
        far = i;
      }
    }
    fd = Math.sqrt(fd);
    if (fd < 1e-5) {
      L.skip = true;
      continue;
    }
    const T = pt(P, far);
    const q = [0, 0, 0];
    let m = 0;
    const D0 = [(T[0] - B[0]) / fd, (T[1] - B[1]) / fd, (T[2] - B[2]) / fd];
    const be = L.parts.length > 2 ? L.parts[0].hi : L.hi;
    for (let i = L.lo; i <= be; i += be - L.lo > 24 ? 2 : 1) {
      const dx = P[i * 3] - B[0],
        dy = P[i * 3 + 1] - B[1],
        dz = P[i * 3 + 2] - B[2];
      if (dx * D0[0] + dy * D0[1] + dz * D0[2] < fd * 0.06) {
        q[0] += dx;
        q[1] += dy;
        q[2] += dz;
        m++;
      }
    }
    if (m) B = [B[0] + q[0] / m, B[1] + q[1] / m, B[2] + q[2] / m];
    const D = [T[0] - B[0], T[1] - B[1], T[2] - B[2]],
      len = Math.sqrt(dot(D, D));
    if (!norm(D)) {
      L.skip = true;
      continue;
    }
    const nn = [0, 0, 0],
      r0 = pt(N, L.lo);
    for (let i = L.lo; i <= L.hi; i += step) {
      const x = N[i * 3],
        y = N[i * 3 + 1],
        z = N[i * 3 + 2],
        s = x * r0[0] + y * r0[1] + z * r0[2] < 0 ? -1 : 1;
      nn[0] += x * s;
      nn[1] += y * s;
      nn[2] += z * s;
    }
    let Sd = norm(cross(nn, D));
    if (!Sd) {
      L.skip = true;
      continue;
    }
    const Nn = cross(D, Sd);
    let wmax = 0;
    for (let i = L.lo; i <= L.hi; i += step) {
      const w = Math.abs((P[i * 3] - B[0]) * Sd[0] + (P[i * 3 + 1] - B[1]) * Sd[1] + (P[i * 3 + 2] - B[2]) * Sd[2]);
      if (w > wmax) wmax = w;
    }
    proj(B[0], B[1], B[2], tmp);
    Object.assign(L, { B, D, S: Sd, N: Nn, len, w: wmax, s: tmp.s, gap: tmp.d });
    if (!L.dead) {
      age += E[L.lo * 4 + 1];
      live++;
      for (let j = 0; j < 3; j++) up[j] += Nn[j];
    }
    if (len > maxLen) maxLen = len;
  }
  if (live < 6 || deadN > live) return null;
  let ls = F.leaves.filter((l) => !l.skip);
  if (F.kind !== 'maiden') {
    const off = (l) => l.gap > Math.max(0.35 * l.len, 0.04 * L0);
    let end = ls.length;
    for (let i = 6; i + 2 < ls.length; i++)
      if (off(ls[i]) && off(ls[i + 1]) && off(ls[i + 2])) {
        end = i;
        break;
      }
    if (end < ls.length) {
      const cutAt = ls[end].lo;
      F.leaves = F.leaves.filter((l) => l.lo < cutAt);
      ls = ls.slice(0, end);
      maxLen = 0;
      for (const l of ls) maxLen = Math.max(maxLen, l.len);
    }
    if (ls.length < 6 || ls.filter(off).length > ls.length * 0.3) return null;
  }
  if (maxLen > L0 * 1.3) return null;
  {
    const o = ls[ls.length >> 1].lo * 4;
    if (C[o] > C[o + 1] * 1.15) return null;
  }
  let sMax = L0,
    sMin = 1e9;
  for (const l of ls) {
    if (l.s > sMax) sMax = l.s;
    if (l.s < sMin) sMin = l.s;
  }
  const K = 12,
    chain = [];
  for (let k = 0; k <= K; k++) {
    const s = (sMax * k) / K;
    let i = 0;
    while (i < acc.length - 2 && acc[i + 1] < s) i++;
    const u = clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1), 0, 1);
    chain.push([0, 1, 2].map((j) => S[i][j] + (S[i + 1][j] - S[i][j]) * u));
  }
  const tan = chain.map((_, k) => {
    const a = chain[Math.max(0, k - 1)],
      b = chain[Math.min(K, k + 1)];
    return norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) || endT.slice();
  });
  if (!norm(up)) up[1] = 1;
  for (const l of ls) {
    l.u = l.s / sMax;
    l.v = clamp((l.s - sMin) / (sMax - sMin || 1), 0, 1);
    const T = tan[Math.min(K, Math.round(l.u * K))];
    l.T = T;
    l.side = dot(cross(T, l.D), up) >= 0 ? 1 : -1;
    l.axial = dot(T, l.D) > 0.93;
  }
  if (F.kind === 'palm') palmRows(g, F, ls, up);
  const o = ls[ls.length >> 1].lo * 4;
  F.col = [C[o] * ls.length, C[o + 1] * ls.length, C[o + 2] * ls.length];
  if (F.kind === 'palm')
    F.onSpine = (s) => {
      let i = 0;
      while (i < acc.length - 2 && acc[i + 1] < s) i++;
      const u = clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1), 0, 1);
      return [0, 1, 2].map((j) => S[i][j] + (S[i + 1][j] - S[i][j]) * u);
    };
  Object.assign(F, {
    chain,
    tan,
    K,
    len: sMax,
    s0: sMin / sMax,
    up: F.up || up,
    age: age / live,
    proj,
    maxLen,
    tris: ls.reduce((a, l) => a + (l.t1 - l.t0) / 3, 0),
    green: C[o + 1] > C[o],
  });
  return F;
}

function palmRows(g, F, ls, up) {
  const U = g.uv,
    P = g.position;
  for (const l of ls) {
    const c = l.parts[0];
    let w = 1;
    while (c.lo + w <= c.hi && w < 5 && Math.abs(U[(c.lo + w) * 2 + 1] - U[c.lo * 2 + 1]) < 1e-4) w++;
    l.cols = w >= 2 && w <= 4 && U[c.lo * 2 + 1] < 0.1 && c.hi - c.lo >= 2 * w ? w : 0;
    l.D0 = l.D;
    if (l.cols) {
      const a = c.lo + w,
        b = a + w - 1;
      l.D0 = norm([0, 1, 2].map((j) => (P[a * 3 + j] + P[b * 3 + j]) / 2 - l.B[j])) || l.D;
    }
  }
  let cut = -1,
    n = 0;
  for (let i = 1; i < ls.length; i++)
    if (ls[i].v < ls[i - 1].v - 0.4) {
      cut = i;
      n++;
    }
  if (n !== 1 || cut < 3 || ls.length - cut < 3) return;
  const N = [0, 0, 0];
  ls.forEach((l, i) => {
    const c = cross(l.T, l.D0),
      k = i < cut ? 1 : -1;
    for (let j = 0; j < 3; j++) N[j] += c[j] * k;
  });
  if (!norm(N)) return;
  const flip = dot(N, up) < 0 ? -1 : 1;
  F.up = N.map((v) => v * flip);
  F.rows = true;
  ls.forEach((l, i) => {
    l.side = (i < cut ? 1 : -1) * flip;
    l.axial = dot(l.T, l.D0) > 0.97;
  });
}

function rotMul(M, ax, ang, out) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    t = 1 - c,
    x = ax[0],
    y = ax[1],
    z = ax[2];
  const a = t * x * x + c,
    b = t * x * y - s * z,
    d = t * x * z + s * y,
    e = t * x * y + s * z,
    f = t * y * y + c,
    g = t * y * z - s * x,
    h = t * x * z - s * y,
    i = t * y * z + s * x,
    j = t * z * z + c;
  for (let r = 0; r < 9; r += 3) {
    const p = M[r],
      q = M[r + 1],
      w = M[r + 2];
    out[r] = p * a + q * e + w * h;
    out[r + 1] = p * b + q * f + w * i;
    out[r + 2] = p * d + q * g + w * j;
  }
  return out;
}
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export class Buf {
  constructor(g) {
    const n = g.position.length / 3;
    this.n = n;
    this.cap = n + (n >> 3) + 512;
    this.d = new Float32Array(this.cap * 20);
    const d = this.d,
      P = g.position,
      N = g.normal,
      U = g.uv,
      C = g.color,
      W = g.wind,
      E = g.extra;
    for (let i = 0, o = 0, i3 = 0, i2 = 0, i4 = 0; i < n; i++, o += 20, i3 += 3, i2 += 2, i4 += 4) {
      d[o] = P[i3];
      d[o + 1] = P[i3 + 1];
      d[o + 2] = P[i3 + 2];
      d[o + 3] = N[i3];
      d[o + 4] = N[i3 + 1];
      d[o + 5] = N[i3 + 2];
      d[o + 6] = U[i2];
      d[o + 7] = U[i2 + 1];
      d[o + 8] = C[i4];
      d[o + 9] = C[i4 + 1];
      d[o + 10] = C[i4 + 2];
      d[o + 11] = C[i4 + 3];
      d[o + 12] = W[i4];
      d[o + 13] = W[i4 + 1];
      d[o + 14] = W[i4 + 2];
      d[o + 15] = W[i4 + 3];
      d[o + 16] = E[i4];
      d[o + 17] = E[i4 + 1];
      d[o + 18] = E[i4 + 2];
      d[o + 19] = E[i4 + 3];
    }
    this.I = Uint32Array.from(g.index);
    this.add = [];
    this.k = [1, 1, 1];
  }
  mid(a, b, t) {
    if (this.n >= this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * 20);
      d.set(this.d);
      this.d = d;
    }
    const d = this.d,
      A = a * 20,
      B = b * 20,
      o = this.n * 20;
    for (let k = 0; k < 16; k++) d[o + k] = d[A + k] + (d[B + k] - d[A + k]) * t;
    for (let k = 16; k < 20; k++) d[o + k] = d[A + k];
    const l = Math.sqrt(d[o + 3] * d[o + 3] + d[o + 4] * d[o + 4] + d[o + 5] * d[o + 5]) || 1;
    d[o + 3] /= l;
    d[o + 4] /= l;
    d[o + 5] /= l;
    return this.n++;
  }
  drop(t0, t1) {
    this.I.fill(0xffffffff, t0, t1);
  }
  tri(a, b, c) {
    const d = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const s = (uy * vz - uz * vy) * d[A + 3] + (uz * vx - ux * vz) * d[A + 4] + (ux * vy - uy * vx) * d[A + 5];
    if (s < 0) this.add.push(a, c, b);
    else this.add.push(a, b, c);
  }
  build() {
    const n = this.n,
      d = this.d,
      P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      U = new Float32Array(n * 2),
      C = new Float32Array(n * 4),
      W = new Float32Array(n * 4),
      E = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 20;
      P[i * 3] = d[o];
      P[i * 3 + 1] = d[o + 1];
      P[i * 3 + 2] = d[o + 2];
      N[i * 3] = d[o + 3];
      N[i * 3 + 1] = d[o + 4];
      N[i * 3 + 2] = d[o + 5];
      U[i * 2] = d[o + 6];
      U[i * 2 + 1] = d[o + 7];
      const q = i * 4;
      C[q] = d[o + 8];
      C[q + 1] = d[o + 9];
      C[q + 2] = d[o + 10];
      C[q + 3] = d[o + 11];
      W[q] = d[o + 12];
      W[q + 1] = d[o + 13];
      W[q + 2] = d[o + 14];
      W[q + 3] = d[o + 15];
      E[q] = d[o + 16];
      E[q + 1] = d[o + 17];
      E[q + 2] = d[o + 18];
      E[q + 3] = d[o + 19];
    }
    let m = 0;
    for (let i = 0; i < this.I.length; i++) if (this.I[i] !== 0xffffffff) m++;
    const I = new Uint32Array(m + this.add.length);
    m = 0;
    for (let i = 0; i < this.I.length; i++) if (this.I[i] !== 0xffffffff) I[m++] = this.I[i];
    I.set(this.add, m);
    return { position: P, normal: N, uv: U, color: C, wind: W, extra: E, index: I };
  }
}
const P3 = (d, i) => [d[i * 20], d[i * 20 + 1], d[i * 20 + 2]];

const REGROW = 1.3,
  RSEG = 9;
export const regrowCost = (F) => F.leaves.length * REGROW * (2 * RSEG - 1) - F.tris;
export const canRegrow = (F) => F.kind === 'palm' && F.rows && F.leaves.every((l) => l.skip || l.dead || l.cols);

function regrow(M, F, o, at, carry, tone, fv) {
  const sd = o.seed;
  let added = 0,
    removed = 0;
  const up = dot(F.up, o.up) < 0 ? F.up.map((v) => -v) : F.up;
  const droopF = 0.5 + 0.25 * hash(sd, 1, 90) + 0.08 * o.stage,
    sweepF = 0.15 + 0.15 * hash(sd, 2, 90),
    cantF = 0.1 * sgn(sd, 3, 90);
  for (const side of [1, -1]) {
    const R = F.leaves.filter((l) => !l.skip && !l.dead && l.side === side).sort((a, b) => a.s - b.s),
      n = R.length;
    const ch = side > 0 ? 1 : 0,
      h = (a, b) => hash(sd, a * 2 + ch, b);
    const S = R.map((l) => {
      const d = M.d,
        w = l.cols,
        c = l.parts[0];
      let arc = 0,
        wmax = 0,
        prev = null;
      for (let i = c.lo; i <= c.hi; i += w) {
        const e = Math.min(c.hi, i + w - 1),
          a = P3(d, i),
          b = P3(d, e),
          m = [0, 1, 2].map((j) => (a[j] + b[j]) / 2);
        if (prev) arc += dist(prev, m);
        prev = m;
        wmax = Math.max(wmax, dist(a, b));
      }
      const T = l.T,
        Lt = norm(cross(F.up, T)) || l.S;
      for (let j = 0; j < 3; j++) Lt[j] *= side;
      const Nn = cross(T, Lt).map((v) => v * side);
      const loc = (v) => [dot(v, T), dot(v, Lt), dot(v, Nn)];
      const sp = F.onSpine(l.s);
      const qa = P3(d, c.lo + w),
        qb = P3(d, c.lo + 2 * w - 1),
        across = norm([0, 1, 2].map((j) => qb[j] - qa[j])) || l.S;
      return {
        l,
        x: loc(across),
        a: loc(l.D0),
        b: loc(l.D),
        arc,
        w: wmax * l.parts.length,
        off: loc([0, 1, 2].map((j) => l.B[j] - sp[j])),
      };
    });
    const s0 = R[0].s,
      s1 = R[n - 1].s,
      m = Math.round(n * REGROW),
      pitch = (s1 - s0) / (m - 1);
    const gaps = [];
    let left = 0,
      G = null,
      gi = 0;
    const grp = [];
    for (let i = 0; i < m; i++) {
      if (left <= 0) {
        left = 5 + Math.floor(h(gi, 91) * 9);
        G = {
          n: left,
          k: 0,
          yaw: sgn(sd, gi * 2 + ch, 92) * 0.06,
          dr: 1 + 0.25 * sgn(sd, gi * 2 + ch, 93),
          len: 1 + 0.08 * sgn(sd, gi * 2 + ch, 94),
          el: sgn(sd, gi * 2 + ch, 104) * 0.1,
        };
        gi++;
      }
      grp.push({ G, r: G.k / (G.n - 1) - 0.5 });
      G.k++;
      left--;
      gaps.push(left === 0 ? 1.5 + 0.7 * h(i, 95) : 0.8 + 0.4 * h(i, 96));
    }
    let tot = 0;
    for (let i = 0; i < m - 1; i++) tot += gaps[i];
    for (const l of R) {
      M.drop(l.t0, l.t1);
      removed += (l.t1 - l.t0) / 3;
    }
    let acc = 0,
      ci = 0;
    for (let i = 0; i < m; i++) {
      const s = s0 + ((s1 - s0) * acc) / tot;
      acc += gaps[i];
      while (ci < n - 1 && R[ci].s < s) ci++;
      const A = [0, 0, 0],
        Bv = [0, 0, 0],
        off = [0, 0, 0];
      let arc = 0,
        wd = 0,
        wt = 0,
        src = S[ci].l,
        best = 1e9;
      for (let j = Math.max(0, ci - 6); j <= Math.min(n - 1, ci + 6); j++) {
        const q = S[j],
          dd = Math.abs(q.l.s - s),
          w = Math.max(0.01, 1 - dd / (((s1 - s0) / n) * 6));
        for (let k = 0; k < 3; k++) {
          A[k] += q.a[k] * w;
          Bv[k] += q.b[k] * w;
          off[k] += q.off[k] * w;
        }
        arc += q.arc * w;
        wd += q.w * w;
        wt += w;
        if (dd < best) {
          best = dd;
          src = q.l;
        }
      }
      arc /= wt;
      wd /= wt;
      for (let k = 0; k < 3; k++) off[k] /= wt;
      {
        const q = S.find((x) => x.l === src);
        norm(A);
        norm(Bv);
        for (let k = 0; k < 3; k++) {
          A[k] += (q.a[k] - A[k]) * 0.4;
          Bv[k] += (q.b[k] - Bv[k]) * 0.4;
        }
        arc += (q.arc - arc) * 0.4;
      }
      const u = s / F.len,
        v = (s - s0) / (s1 - s0);
      const f = clamp(u, 0, 1) * F.K,
        ki = Math.min(F.K - 1, f | 0),
        kt = f - ki;
      const T = norm([0, 1, 2].map((j) => F.tan[ki][j] * (1 - kt) + F.tan[ki + 1][j] * kt));
      const Lt = (norm(cross(F.up, T)) || src.S.slice()).map((x) => x * side),
        Nn = cross(T, Lt).map((x) => x * side);
      const wld = (q) => [0, 1, 2].map((j) => T[j] * q[0] + Lt[j] * q[1] + Nn[j] * q[2]);
      const { G, r } = grp[i];
      norm(A);
      norm(Bv);
      const yaw = G.yaw - r * 0.1 + 0.04 * sgn(sd, i * 2 + ch, 97);
      const L0 = [
        A[0] * 0.75 + Bv[0] * 0.25 + yaw,
        Math.max(0.15, A[1] * 0.75 + Bv[1] * 0.25),
        A[2] * 0.75 + Bv[2] * 0.25 + G.el + 0.05 * sgn(sd, i * 2 + ch, 105),
      ];
      let D = norm(wld(L0));
      const hang = clamp(-dot(D, o.up) + 0.3, 0, 1);
      D = norm([0, 1, 2].map((j) => D[j] + (o.up[j] * 0.45 + Lt[j] * 0.3) * hang));
      const sp = F.onSpine(s),
        ow = wld(off),
        p = [0, 1, 2].map((j) => sp[j] + ow[j] * 0.7);
      const len = arc * 1.03 * G.len * (1 + 0.07 * sgn(sd, i * 2 + ch, 98));
      const hw = Math.min(wd * 0.5 * 0.75, pitch * 0.7, len * 0.034) * (1 + 0.1 * sgn(sd, i * 2 + ch, 99));
      const dr = droopF * (1 + 0.9 * hang) * G.dr * (1 + 0.2 * sgn(sd, i * 2 + ch, 100)) * (1 - 0.3 * v);
      const pts = [p.slice()],
        tans = [D.slice()];
      for (let k = 1; k <= RSEG; k++) {
        const t = k / RSEG,
          st = len / RSEG;
        const g = ((dr * (0.7 + 1.0 * t)) / RSEG) * 1.6,
          fw = sweepF / RSEG;
        const nd = norm([0, 1, 2].map((j) => D[j] - o.up[j] * g + T[j] * fw));
        for (let j = 0; j < 3; j++) p[j] += (D[j] + nd[j]) * 0.5 * st;
        D = nd;
        pts.push(p.slice());
        tans.push(D.slice());
      }
      let ac = norm(wld(S.find((x) => x.l === src).x)) || norm(cross(up, tans[0])) || Lt.slice();
      const base = src.lo,
        tip = src.parts[0].hi,
        v0 = M.n;
      at(u);
      const tw = cantF * side + 0.15 * sgn(sd, i * 2 + ch, 101),
        lv = fv * (1 + 0.03 * sgn(sd, i * 2 + ch, 102));
      for (let k = 0; k <= RSEG; k++) {
        const t = k / RSEG,
          tq = tans[k],
          P = pts[k];
        const dp = dot(ac, tq);
        ac = norm([0, 1, 2].map((j) => ac[j] - tq[j] * dp)) || ac;
        let nn = cross(ac, tq);
        if (dot(nn, up) < 0 && k === 0) {
          ac = ac.map((x) => -x);
          nn = cross(ac, tq);
        }
        const ro = tw * (0.4 + 0.6 * t),
          cr_ = Math.cos(ro),
          sr = Math.sin(ro);
        const A2 = [0, 1, 2].map((j) => ac[j] * cr_ + nn[j] * sr),
          N2 = cross(A2, tq);
        const prof = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * Math.pow(t, 0.8))), 0.75) * (1 - 0.25 * t);
        for (let e = 0; e < (k === RSEG ? 1 : 2); e++) {
          const vi = M.mid(base, tip, t),
            d = M.d,
            q = vi * 20,
            sg = k === RSEG ? 0 : e ? 1 : -1;
          const nv = norm([0, 1, 2].map((j) => N2[j] + A2[j] * sg * 0.22));
          for (let j = 0; j < 3; j++) {
            d[q + j] = P[j] + A2[j] * sg * hw * prof;
            d[q + 3 + j] = nv[j];
          }
          d[q + 6] = 0.5 + sg * 0.5;
          d[q + 7] = t;
          d[q + 16] = Math.floor(d[q + 16] + 0.005) + (h(i, 103) < 0.06 ? 0.25 : 0);
          carry(vi);
          paint(M, vi, tone, lv, 1);
        }
        if (k > 0) {
          const a = v0 + (k - 1) * 2,
            c = v0 + k * 2;
          if (k < RSEG) {
            M.tri(a, a + 1, c);
            M.tri(a + 1, c + 1, c);
            added += 2;
          } else {
            M.tri(a, a + 1, c);
            added++;
          }
        }
      }
    }
  }
  return { added, removed };
}

export const wideCost = (F, w) => F.leaves.length * w.more * (2 * w.seg - 1) - F.tris;
const wprof = (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * Math.pow(t, 0.8))), 0.75) * (1 - 0.25 * t);
function regrowWide(M, F, o) {
  const sd = o.seed,
    C = o.wide,
    N = C.seg,
    va = C.vary;
  let added = 0,
    removed = 0;
  const up = dot(F.up, o.up) < 0 ? F.up.map((v) => -v) : F.up;
  const droopF = (0.5 + 0.2 * hash(sd, 1, 90)) * C.droop,
    sweepF = 0.15 + 0.1 * hash(sd, 2, 90),
    cantF = 0.08 * sgn(sd, 3, 90);
  let fill = 0;
  for (let k = 0; k < N; k++) fill += (wprof(k / N) + (k + 1 < N ? wprof((k + 1) / N) : 0)) / N;
  for (const side of [1, -1]) {
    const R = F.leaves.filter((l) => !l.skip && !l.dead && l.side === side).sort((a, b) => a.s - b.s),
      n = R.length;
    if (n < 2 || R[n - 1].s - R[0].s < 1e-4) continue;
    const ch = side > 0 ? 1 : 0,
      h = (a, b) => hash(sd, a * 2 + ch, b),
      j1 = (i, c) => sgn(sd, i * 2 + ch, c) * va;
    let area = 0;
    const S = R.map((l) => {
      const d = M.d,
        w = l.cols,
        c = l.parts[0];
      let arc = 0,
        wmax = 0,
        prev = null;
      for (let i = c.lo; i <= c.hi; i += w) {
        const e = Math.min(c.hi, i + w - 1),
          a = P3(d, i),
          b = P3(d, e),
          m = [0, 1, 2].map((j) => (a[j] + b[j]) / 2);
        if (prev) arc += dist(prev, m);
        prev = m;
        wmax = Math.max(wmax, dist(a, b));
      }
      for (let t = l.t0; t < l.t1; t += 3) {
        const a = M.I[t] * 20,
          b = M.I[t + 1] * 20,
          e = M.I[t + 2] * 20;
        const ux = d[b] - d[a],
          uy = d[b + 1] - d[a + 1],
          uz = d[b + 2] - d[a + 2],
          vx = d[e] - d[a],
          vy = d[e + 1] - d[a + 1],
          vz = d[e + 2] - d[a + 2];
        area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      }
      const T = l.T,
        Lt = norm(cross(F.up, T)) || l.S.slice();
      for (let j = 0; j < 3; j++) Lt[j] *= side;
      const Nn = cross(T, Lt).map((v) => v * side);
      const loc = (v) => [dot(v, T), dot(v, Lt), dot(v, Nn)];
      const sp = F.onSpine(l.s);
      const qa = P3(d, c.lo + w),
        qb = P3(d, c.lo + 2 * w - 1),
        across = norm([0, 1, 2].map((j) => qb[j] - qa[j])) || l.S;
      const x = loc(across);
      return {
        l,
        x,
        a: loc(l.D0),
        b: loc(l.D),
        arc,
        w: wmax * l.parts.length,
        off: loc([0, 1, 2].map((j) => l.B[j] - sp[j])),
      };
    });
    const s0 = R[0].s,
      s1 = R[n - 1].s,
      m = Math.max(2, Math.round(n * C.more)),
      pitch = (s1 - s0) / (m - 1);
    const gaps = [];
    let left = 0,
      G = null,
      gi = 0;
    const grp = [];
    for (let i = 0; i < m; i++) {
      if (left <= 0) {
        left = 6 + Math.floor(h(gi, 91) * 8);
        G = { yaw: j1(gi, 92) * 0.06, dr: 1 + 0.25 * j1(gi, 93), len: 1 + 0.08 * j1(gi, 94), el: j1(gi, 104) * 0.1 };
        gi++;
      }
      grp.push(G);
      left--;
      gaps.push(1 + va * (left === 0 ? 0.5 + 0.7 * h(i, 95) : 0.4 * h(i, 96) - 0.2));
    }
    let tot = 0;
    for (let i = 0; i < m - 1; i++) tot += gaps[i];
    for (const l of R) {
      M.drop(l.t0, l.t1);
      removed += (l.t1 - l.t0) / 3;
    }
    let acc = 0,
      ci = 0,
      got = 0;
    const L = [];
    for (let i = 0; i < m; i++) {
      const s = s0 + ((s1 - s0) * acc) / tot;
      acc += gaps[i];
      while (ci < n - 1 && R[ci].s < s) ci++;
      const A = [0, 0, 0],
        Bv = [0, 0, 0],
        off = [0, 0, 0],
        X = [0, 0, 0];
      let arc = 0,
        wd = 0,
        wt = 0,
        src = S[ci],
        best = 1e9;
      for (let j = Math.max(0, ci - 6); j <= Math.min(n - 1, ci + 6); j++) {
        const q = S[j],
          dd = Math.abs(q.l.s - s),
          w = Math.max(0.01, 1 - dd / (((s1 - s0) / n) * 6));
        for (let k = 0; k < 3; k++) {
          A[k] += q.a[k] * w;
          Bv[k] += q.b[k] * w;
          off[k] += q.off[k] * w;
          X[k] += q.x[k] * w;
        }
        arc += q.arc * w;
        wd += q.w * w;
        wt += w;
        if (dd < best) {
          best = dd;
          src = q;
        }
      }
      arc /= wt;
      wd /= wt;
      for (let k = 0; k < 3; k++) off[k] /= wt;
      if (!norm(A)) A.splice(0, 3, ...src.a);
      if (!norm(Bv)) Bv.splice(0, 3, ...src.b);
      for (let k = 0; k < 3; k++) {
        A[k] += (src.a[k] - A[k]) * 0.3;
        Bv[k] += (src.b[k] - Bv[k]) * 0.3;
      }
      arc += (src.arc - arc) * 0.25;
      norm(A);
      norm(Bv);
      const u = s / F.len,
        v = (s - s0) / (s1 - s0);
      const f = clamp(u, 0, 1) * F.K,
        ki = Math.min(F.K - 1, f | 0),
        kt = f - ki;
      const T = norm([0, 1, 2].map((j) => F.tan[ki][j] * (1 - kt) + F.tan[ki + 1][j] * kt)) || src.l.T;
      const Lt = (norm(cross(F.up, T)) || src.l.S.slice()).map((x) => x * side),
        Nn = cross(T, Lt).map((x) => x * side);
      const wld = (q) => [0, 1, 2].map((j) => T[j] * q[0] + Lt[j] * q[1] + Nn[j] * q[2]);
      const G = grp[i],
        mix = (k) => A[k] * C.root + Bv[k] * (1 - C.root);
      let D =
        norm(wld([mix(0) + G.yaw + 0.04 * j1(i, 97), Math.max(0.15, mix(1)), mix(2) + G.el + 0.05 * j1(i, 105)])) ||
        src.l.D;
      const hang = clamp(-dot(D, o.up) + 0.3, 0, 1);
      D = norm([0, 1, 2].map((j) => D[j] + (o.up[j] * 0.45 + Lt[j] * 0.3) * hang * C.lift));
      const sp = F.onSpine(s),
        ow = wld(off),
        p = [0, 1, 2].map((j) => sp[j] + ow[j] * 0.7);
      const len = arc * 1.03 * G.len * (1 + 0.07 * j1(i, 98));
      const hw = Math.min(wd * 0.5 * C.wid, pitch * C.gap, len * 0.04) * (1 + 0.1 * j1(i, 99));
      const dr = droopF * (1 + 0.9 * hang * C.lift) * G.dr * (1 + 0.2 * j1(i, 100)) * (1 - 0.3 * v);
      const pts = [p.slice()],
        tans = [D.slice()];
      for (let k = 1; k <= N; k++) {
        const sub = 1,
          st = len / N / sub;
        for (let q = 1; q <= sub; q++) {
          const t = (k - 1 + q / sub) / N,
            g = ((dr * (0.7 + 1.0 * (t - 0.5 / N + 0.05))) / N / sub) * 1.6,
            fw = sweepF / N / sub;
          const nd = norm([0, 1, 2].map((j) => D[j] - o.up[j] * g + T[j] * fw));
          for (let j = 0; j < 3; j++) p[j] += (D[j] + nd[j]) * 0.5 * st;
          D = nd;
        }
        pts.push(p.slice());
        tans.push(D.slice());
      }
      got += hw * len * fill;
      L.push({ i, src: src.l, pts, tans, hw, ac: norm(wld(src.x)) || norm(cross(up, tans[0])) || Lt.slice() });
    }
    const fit = got > 0 ? clamp((area * C.cover) / got, 1, C.fit) : 1;
    for (const { i, src, pts, tans, hw: h0, ac: a0 } of L) {
      let ac = a0;
      const hw = h0 * fit,
        base = src.lo,
        tip = src.parts[0].hi,
        v0 = M.n;
      const tw = cantF * side + 0.15 * j1(i, 101),
        lv = C.lum + 0.03 * sgn(sd, i * 2 + ch, 102),
        mark = h(i, 103) < 0.06 ? 0.25 : 0;
      for (let k = 0; k <= N; k++) {
        const t = k / N,
          tq = tans[k],
          P = pts[k];
        const dp = dot(ac, tq);
        ac = norm([0, 1, 2].map((j) => ac[j] - tq[j] * dp)) || ac;
        let nn = cross(ac, tq);
        if (dot(nn, up) < 0 && k === 0) {
          ac = ac.map((x) => -x);
          nn = cross(ac, tq);
        }
        const ro = tw * (0.4 + 0.6 * t),
          cr_ = Math.cos(ro),
          sr = Math.sin(ro);
        const A2 = [0, 1, 2].map((j) => ac[j] * cr_ + nn[j] * sr),
          N2 = cross(A2, tq),
          prof = wprof(t);
        for (let e = 0; e < (k === N ? 1 : 2); e++) {
          const vi = M.mid(base, tip, t),
            d = M.d,
            q = vi * 20,
            sg = k === N ? 0 : e ? 1 : -1;
          const nv = norm([0, 1, 2].map((j) => N2[j] + A2[j] * sg * 0.22));
          for (let j = 0; j < 3; j++) {
            d[q + j] = P[j] + A2[j] * sg * hw * prof;
            d[q + 3 + j] = nv[j];
            d[q + 8 + j] *= lv;
          }
          d[q + 6] = 0.5 + sg * 0.5;
          d[q + 7] = t;
          d[q + 16] = Math.floor(d[q + 16] + 0.005) + mark;
        }
        if (k > 0) {
          const a = v0 + (k - 1) * 2,
            c = v0 + k * 2;
          if (k < N) {
            M.tri(a, a + 1, c);
            M.tri(a + 1, c + 1, c);
            added += 2;
          } else {
            M.tri(a, a + 1, c);
            added++;
          }
        }
      }
    }
  }
  return { added, removed };
}

const AMP = {
  fern: {
    len: 0.13,
    yaw: 0.13,
    pitch: 0.14,
    curl: 0.32,
    sweep: 0.22,
    twist: 0.28,
    arch: 0.5,
    roll: 0.5,
    side: 0.34,
    per: 2.2,
    miss: 0.012,
    brk: 0.018,
  },
  palm: {
    len: 0.05,
    yaw: 0.03,
    pitch: 0.05,
    curl: 0.12,
    sweep: 0.06,
    twist: 0.1,
    arch: 0.25,
    roll: 0.2,
    side: 0.15,
    per: 2.5,
    miss: 0.004,
    brk: 0,
  },
  maiden: {
    len: 0.16,
    yaw: 0.3,
    pitch: 0.35,
    curl: 0.3,
    sweep: 0.1,
    twist: 0.4,
    arch: 0.5,
    roll: 0.6,
    side: 0.3,
    per: 3,
    miss: 0.02,
    brk: 0,
  },
};

export const TONE = [
  [1.16, 1.1, 0.97],
  [0.96, 0.975, 1.01],
  [1.13, 1.0, 0.95],
];

export function reshape(M, F, o) {
  if (o.wide) return regrowWide(M, F, o);
  const A = AMP[F.kind],
    sd = o.seed,
    K = F.K,
    stage = o.stage,
    gain = o.gain ?? 1;
  const pose = o.pose ?? sgn(sd, 1, 1);
  const fern = F.kind === 'fern',
    deep = fern ? (o.deep ?? 1) * Math.min(1, gain) : 0;
  let arch = ((pose < 0 ? pose * 0.6 : pose) + (stage - 1) * 0.3 + 0.1) * A.arch * gain;
  if (F.kind === 'palm') arch += 0.1 * gain;
  if (o.calm && fern) arch = Math.max(arch, 0.05) * 0.5;
  const tidy = F.cls === 9 ? 0.5 : 1;
  let roll = (o.roll ?? sgn(sd, 2, 1)) * A.roll * gain * (F.cls === 9 ? 0.7 : o.calm ? 0.5 : 1),
    yawF = sgn(sd, 3, 1) * A.side * gain;
  const form = o.form ?? hash(sd, 16, 1);
  const hump = deep * (o.calm ? 0.2 : 1) * (1.0 + 0.7 * form);
  const ch = [0, 1, 2].map((j) => F.chain[K][j] - F.chain[0][j]),
    steep = ss(0.35, 0.85, dot(ch, o.up) / F.len);
  const climb = hump * (1 - 0.85 * steep),
    fall = hump * (1 - 0.4 * steep) * (1 + 0.15 * (stage - 1));
  let size =
    1 +
    deep * (0.03 + 0.18 * (o.size ?? sgn(sd, 12, 1))) +
    (F.kind === 'palm' ? 0.08 * Math.min(1, gain) * (o.size ?? sgn(sd, 12, 1)) : 0);
  if (o.calm) size = Math.min(size, 1);
  const build = (k) => {
    const R = [ID.slice()],
      Q = [F.chain[0].slice()];
    let cur = ID.slice();
    for (let i = 0; i < K; i++) {
      const u = (i + 0.5) / K,
        T = F.tan[i],
        w = 0.25 + 1.5 * u;
      let lat = norm(cross(T, o.up));
      if (!lat) lat = norm(cross(T, [1, 0, 0]));
      const hm = u < 0.2 ? -climb * 2.0 : u < 0.35 ? 0 : fall * (0.5 + (2.4 * (u - 0.35)) / 0.65);
      const M1 = rotMul(cur, lat, (-(arch * w + hm) * k) / K, []),
        M2 = rotMul(M1, o.up, (yawF * k) / K, []),
        M3 = rotMul(M2, T, (roll * k * (0.4 + 1.2 * u)) / K, []);
      const sc = 1 + (size - 1) * k,
        e = [0, 1, 2].map((j) => (F.chain[i + 1][j] - F.chain[i][j]) * sc);
      Q.push([0, 3, 6].map((r, j) => Q[i][j] + M3[r] * e[0] + M3[r + 1] * e[1] + M3[r + 2] * e[2]));
      R.push(M3);
      cur = M3;
    }
    return { R, Q };
  };
  let k = 0.4,
    X = build(k);
  const bad = (X) => {
    for (let i = 3; i <= K; i += 3) {
      const h = dot(X.Q[i], o.up);
      if (h < o.floor && h < dot(F.chain[i], o.up) - 1e-4) return true;
      if (o.blocked && o.blocked(X.Q[i]) && !o.blocked(F.chain[i])) return true;
    }
    return dist(X.Q[K], F.chain[K]) > (o.reach ?? 0.3);
  };
  for (let it = 0; it < 4 && bad(X); it++) {
    if (it === 0 && arch > 0 && !o.calm) {
      arch = -arch * 0.5;
    } else k *= 0.5;
    if (it === 3) k = 0;
    X = build(k);
  }
  const fr = new Float64Array(15);
  const at = (u) => {
    const f = clamp(u, 0, 1) * K,
      i = Math.min(K - 1, f | 0),
      t = f - i;
    for (let j = 0; j < 9; j++) fr[j] = X.R[i][j] + (X.R[i + 1][j] - X.R[i][j]) * t;
    for (let j = 0; j < 3; j++) {
      fr[9 + j] = F.chain[i][j] + (F.chain[i + 1][j] - F.chain[i][j]) * t;
      fr[12 + j] = X.Q[i][j] + (X.Q[i + 1][j] - X.Q[i][j]) * t;
    }
  };
  const carry = (i) => {
    const d = M.d,
      q = i * 20,
      x = d[q] - fr[9],
      y = d[q + 1] - fr[10],
      z = d[q + 2] - fr[11];
    d[q] = fr[12] + fr[0] * x + fr[1] * y + fr[2] * z;
    d[q + 1] = fr[13] + fr[3] * x + fr[4] * y + fr[5] * z;
    d[q + 2] = fr[14] + fr[6] * x + fr[7] * y + fr[8] * z;
    const a = d[q + 3],
      b = d[q + 4],
      c = d[q + 5];
    d[q + 3] = fr[0] * a + fr[1] * b + fr[2] * c;
    d[q + 4] = fr[3] * a + fr[4] * b + fr[5] * c;
    d[q + 5] = fr[6] * a + fr[7] * b + fr[8] * c;
  };
  const tmp = {};
  for (const c of [F.stem, ...F.wires])
    for (let i = c.lo; i <= c.hi; i++) {
      const d = M.d;
      F.proj(d[i * 20], d[i * 20 + 1], d[i * 20 + 2], tmp);
      at(tmp.s / F.len);
      carry(i);
    }
  const tone = TONE[stage],
    fv = 1 + 0.03 * sgn(sd, 4, 1);
  for (const L of F.leaves)
    if (L.dead && !L.skip) {
      at(L.u);
      for (let i = L.lo; i <= L.hi; i++) carry(i);
    }
  return regrow(M, F, o, at, carry, tone, fv);
}
function paint(M, i, tone, v, h) {
  const d = M.d,
    q = i * 20 + 8,
    k = M.k;
  d[q] *= tone[0] * v * h * k[0];
  d[q + 1] *= tone[1] * v * k[1];
  d[q + 2] *= tone[2] * v * (2 - h) * k[2];
}
