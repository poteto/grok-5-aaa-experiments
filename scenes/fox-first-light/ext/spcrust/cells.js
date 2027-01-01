export const CN = 4,
  ALLC = 0xffff;

export function cellIndices(A, G) {
  if (G % CN || A.length < G * G * 6) return null;
  const per = G / CN,
    V = G + 1,
    out = new Uint32Array(G * G * 6),
    fill = new Uint32Array(16),
    size = per * per * 6;
  for (let q = 0; q < G * G; q++) {
    let x0 = 1e9,
      x1 = -1,
      y0 = 1e9,
      y1 = -1;
    for (let i = 0; i < 6; i++) {
      const v = A[q * 6 + i],
        x = v % V,
        y = (v / V) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 - x0 !== 1 || y1 - y0 !== 1 || y1 > G) return null;
    const c = ((y0 / per) | 0) * CN + ((x0 / per) | 0);
    if (fill[c] >= size) return null;
    out.set(A.subarray(q * 6, q * 6 + 6), c * size + fill[c]);
    fill[c] += 6;
  }
  return out;
}

export function liftMap(inv, pts, height, eye) {
  const C = 0.5,
    map = new Map();
  let any = false,
    most = [0, 0];
  const key = (i, j) => (i + 4096) * 8192 + (j + 4096);
  for (let o = 0; o + 2 < pts.length; o += 3) {
    const x = pts[o] * 2 - 1,
      y = 1 - pts[o + 1] * 2,
      z = pts[o + 2];
    if (!(z > 0)) continue;
    const w = inv[3] * x + inv[7] * y + inv[11] * z + inv[15];
    const X = (inv[0] * x + inv[4] * y + inv[8] * z + inv[12]) / w,
      Y = (inv[1] * x + inv[5] * y + inv[9] * z + inv[13]) / w,
      Z = (inv[2] * x + inv[6] * y + inv[10] * z + inv[14]) / w;
    const far = Math.hypot(X - eye[0], Z - eye[2]);
    if (far > 60) continue;
    const d = Y - height(X, Z);
    if (!(Math.abs(d) < 3)) continue;
    const tol = 0.05 + 0.004 * far,
      dn = Math.max(0, -d - tol),
      up = Math.max(0, d - tol);
    if (!dn && !up) continue;
    any = true;
    most[0] = Math.max(most[0], dn);
    most[1] = Math.max(most[1], up);
    const i = Math.floor(X / C),
      j = Math.floor(Z / C);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const k = key(i + a, j + b);
        let m = map.get(k);
        if (!m) map.set(k, (m = [0, 0]));
        if (dn > m[0]) m[0] = dn;
        if (up > m[1]) m[1] = up;
      }
  }
  if (!any) return null;
  const f = (x, z, s) => {
    if (s <= C) return map.get(key(Math.floor((x + s / 2) / C), Math.floor((z + s / 2) / C)));
    const i0 = Math.floor(x / C),
      i1 = Math.floor((x + s) / C),
      j0 = Math.floor(z / C),
      j1 = Math.floor((z + s) / C);
    if ((i1 - i0) * (j1 - j0) > 64) return most;
    let dn = 0,
      up = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const m = map.get(key(i, j));
        if (m) {
          if (m[0] > dn) dn = m[0];
          if (m[1] > up) up = m[1];
        }
      }
    return dn || up ? [dn, up] : undefined;
  };
  f.most = most;
  f.size = map.size;
  return f;
}

export function bareSpots(looks, L, idx, pick, n, on) {
  const { S } = L,
    B = 1,
    map = new Map(),
    fine = new Map();
  let count = 0;
  const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
  for (const q of looks) {
    const U = q.U,
      F = new Float32Array(U.buffer, U.byteOffset, U.length),
      M = q.inv,
      bw = Math.ceil(q.w / 4),
      memo = new Map();
    let all0 = 0,
      all1 = 0;
    for (let k = q.lo; k <= q.hi; k++)
      if (on[k]) {
        if (k < 32) all0 |= 1 << k;
        else all1 |= 1 << (k - 32);
      }
    for (let b = 0; b * 2 + 1 < U.length; b++) {
      const w = U[b * 2 + 1];
      if (!(w >>> 31)) continue;
      const t = w & 0xfffff;
      let m0 = all0,
        m1 = all1;
      if (t !== 0xfffff) {
        const j = idx[t];
        if (j >= 0) {
          let mm = memo.get(j);
          if (!mm) {
            mm = [0, 0];
            for (let k = q.lo; k <= q.hi; k++)
              if (on[k] && !pick[k * n + j]) {
                if (k < 32) mm[0] |= 1 << k;
                else mm[1] |= 1 << (k - 32);
              }
            memo.set(j, mm);
          }
          m0 = mm[0];
          m1 = mm[1];
        }
      }
      if (!(m0 | m1)) continue;
      const s = (w >>> 20) & 15,
        px = Math.min(q.w - 1, (b % bw) * 4 + (s & 3)),
        py = Math.min(q.h - 1, ((b / bw) | 0) * 4 + (s >> 2));
      const x = ((px + 0.5) / q.w) * 2 - 1,
        y = 1 - ((py + 0.5) / q.h) * 2,
        z = F[b * 2];
      const iw = 1 / (M[3] * x + M[7] * y + M[11] * z + M[15]);
      const X = (M[0] * x + M[4] * y + M[8] * z + M[12]) * iw,
        Z = (M[2] * x + M[6] * y + M[10] * z + M[14]) * iw;
      if (!(Math.abs(X) < 30000 && Math.abs(Z) < 30000)) continue;
      const fk = key(Math.floor(X * 64), Math.floor(Z * 64));
      let p = fine.get(fk);
      if (!p) {
        p = [X, Z, 0, 0];
        fine.set(fk, p);
        count++;
        const bk = key(Math.floor(X / B), Math.floor(Z / B));
        let a = map.get(bk);
        if (!a) map.set(bk, (a = []));
        a.push(p);
      }
      p[2] |= m0;
      p[3] |= m1;
    }
  }
  if (!count) return null;
  const f = (x, z, s, g, res) => {
    const c = s / CN,
      i0 = Math.floor((x - g) / B),
      i1 = Math.floor((x + s + g) / B),
      j0 = Math.floor((z - g) / B),
      j1 = Math.floor((z + s + g) / B);
    const each = (a) => {
      for (let u = 0; u < a.length; u++) {
        const p = a[u],
          dx = p[0] - x,
          dz = p[1] - z;
        if (dx < -g || dz < -g || dx > s + g || dz > s + g) continue;
        const a0 = Math.max(0, Math.floor((dx - g) / c)),
          a1 = Math.min(CN - 1, Math.floor((dx + g) / c)),
          b0 = Math.max(0, Math.floor((dz - g) / c)),
          b1 = Math.min(CN - 1, Math.floor((dz + g) / c));
        for (let j = b0; j <= b1; j++)
          for (let i = a0; i <= a1; i++) {
            const o = (j * CN + i) * 2;
            res[o] |= p[2];
            res[o + 1] |= p[3];
          }
      }
    };
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > map.size) {
      for (const a of map.values()) each(a);
      return;
    }
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const a = map.get(key(i, j));
        if (a) each(a);
      }
  };
  f.count = count;
  return f;
}

export function cellGrid(v, L, cov, idx, pick, n, height, views, lift = null, bare = null) {
  const { tx, ty, S } = L,
    N = tx * ty;
  const need = new Uint32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const j = idx[i];
    if (j < 0) {
      if (cov[i * 4] > 0) need[i * 2] = need[i * 2 + 1] = 0xffffffff;
      continue;
    }
    for (let k = 0; k < S; k++) if (!pick[k * n + j]) need[i * 2 + (k >> 5)] |= 1 << (k & 31);
  }
  const cx = Math.ceil(tx / 4),
    cy = Math.ceil(ty / 4),
    C = new Uint32Array(cx * cy * 2);
  for (let y = 0; y < ty; y++)
    for (let x = 0; x < tx; x++) {
      const i = (y * tx + x) * 2,
        o = ((y >> 2) * cx + (x >> 2)) * 2;
      C[o] |= need[i];
      C[o + 1] |= need[i + 1];
    }
  let m0 = 0,
    m1 = 0;
  const gather = (x0, y0, x1, y1) => {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(tx - 1, x1);
    y1 = Math.min(ty - 1, y1);
    for (let by = y0 >> 2; by <= y1 >> 2; by++)
      for (let bx = x0 >> 2; bx <= x1 >> 2; bx++) {
        const o = (by * cx + bx) * 2;
        if (!(C[o] & ~m0 || C[o + 1] & ~m1)) continue;
        for (let y = Math.max(y0, by * 4); y <= Math.min(y1, by * 4 + 3); y++)
          for (let x = Math.max(x0, bx * 4); x <= Math.min(x1, bx * 4 + 3); x++) {
            const i = (y * tx + x) * 2;
            m0 |= need[i];
            m1 |= need[i + 1];
          }
      }
  };
  const M = L.VP,
    ex_ = v.edge?.[0] ?? 1.03,
    ey_ = v.edge?.[1] ?? 1.03,
    slack = 0.04,
    cap = 6,
    D = 6;
  const code = (W, x, y, z) => {
    const w = W[3] * x + W[7] * y + W[11] * z + W[15];
    if (w <= 0.02) return 16;
    const a = (W[0] * x + W[4] * y + W[8] * z + W[12]) / w,
      b = (W[1] * x + W[5] * y + W[9] * z + W[13]) / w;
    return (a < -ex_ ? 1 : 0) | (a > ex_ ? 2 : 0) | (b < -ey_ ? 4 : 0) | (b > ey_ ? 8 : 0);
  };
  const seen = (x, y, z) => {
    for (let i = 0; i < views.length; i++) if (!code(views[i], x, y, z)) return true;
    return false;
  };
  const R = 2,
    E = CN * R,
    W1 = E + 1;
  const P = new Float64Array(W1 * W1 * 6);
  const OC = new Uint8Array(W1 * W1 * views.length);
  const proj = (X, Y, Z, o) => {
    const w = M[3] * X + M[7] * Y + M[11] * Z + M[15];
    o[0] = (((M[0] * X + M[4] * Y + M[8] * Z + M[12]) / w) * 0.5 + 0.5) * tx;
    o[1] = (0.5 - ((M[1] * X + M[5] * Y + M[9] * Z + M[13]) / w) * 0.5) * ty;
    o[2] = w <= 0.05 ? -1 : Math.min(cap, ((slack / w) * v.kk) / 8) + 0.5;
    o[3] = w;
    return o;
  };
  const perM = v.kk / 8;
  const tmp = [0, 0, 0, 0];
  const out = (a, b) => a < 0 || b < 0 || a >= tx || b >= ty;
  const memo = new Map();
  const build = (x, z, s) => {
    for (let j = 0; j <= E; j++)
      for (let i = 0; i <= E; i++) {
        const q = j * W1 + i,
          o = q * 6,
          X = x + (s * i) / E,
          Z = z + (s * j) / E,
          Y = height(X, Z);
        proj(X, Y, Z, tmp);
        P[o] = X;
        P[o + 1] = Y;
        P[o + 2] = Z;
        P[o + 3] = tmp[0];
        P[o + 4] = tmp[1];
        P[o + 5] = tmp[2];
        for (let c = 0; c < views.length; c++) OC[q * views.length + c] = code(views[c], X, Y, Z);
      }
    const res = new Uint32Array(32),
      nv = views.length;
    for (let cj = 0; cj < CN; cj++)
      for (let ci = 0; ci < CN; ci++) {
        m0 = m1 = 0;
        for (let j = cj * R; j < cj * R + R; j++)
          for (let i = ci * R; i < ci * R + R; i++) {
            const q0 = j * W1 + i,
              q1 = q0 + 1,
              q2 = q0 + W1,
              q3 = q2 + 1;
            let vis = false,
              whole = true;
            for (let c = 0; c < nv; c++) {
              const a = OC[q0 * nv + c],
                b = OC[q1 * nv + c],
                d = OC[q2 * nv + c],
                e = OC[q3 * nv + c];
              if (!(a & b & d & e)) vis = true;
              if (a | b | d | e) whole = false;
            }
            if (!vis) continue;
            let a0 = 1e9,
              a1 = -1e9,
              b0 = 1e9,
              b1 = -1e9,
              sl = 0,
              behind = false,
              wn = 1e9;
            for (let u = 0; u < 4; u++) {
              const o = (u === 0 ? q0 : u === 1 ? q1 : u === 2 ? q2 : q3) * 6;
              if (P[o + 5] < 0) {
                behind = true;
                continue;
              }
              if (P[o + 3] < a0) a0 = P[o + 3];
              if (P[o + 3] > a1) a1 = P[o + 3];
              if (P[o + 4] < b0) b0 = P[o + 4];
              if (P[o + 4] > b1) b1 = P[o + 4];
              if (P[o + 5] > sl) sl = P[o + 5];
            }
            let su = sl,
              sd = sl,
              lu = 0,
              ld = 0;
            const lf = lift && lift(P[q0 * 6], P[q0 * 6 + 2], s / E);
            if (lf && !behind) {
              for (const q of [q0, q1, q2, q3]) {
                const o = q * 6;
                wn = Math.min(wn, M[3] * P[o] + M[7] * P[o + 1] + M[11] * P[o + 2] + M[15]);
              }
              lu = Math.min(24, (lf[1] / wn) * perM);
              ld = Math.min(24, (lf[0] / wn) * perM);
              su += lu;
              sd += ld;
            }
            if (behind || out(a0, b0) || out(a1, b1) || !whole) {
              if (whole) {
                if (behind || out(a0, b0) || out(a1, b1)) {
                  m0 = m1 = -1;
                  continue;
                }
              } else {
                let c0 = 1e9,
                  c1 = -1e9,
                  d0 = 1e9,
                  d1 = -1e9,
                  s2 = 0,
                  bad = false;
                const A = q0 * 6,
                  B = q1 * 6,
                  F = q2 * 6,
                  H = q3 * 6;
                for (let jj = 0; jj <= D && !bad; jj++)
                  for (let ii = 0; ii <= D; ii++) {
                    const fx = ii / D,
                      fz = jj / D;
                    const Y =
                      (P[A + 1] * (1 - fx) + P[B + 1] * fx) * (1 - fz) + (P[F + 1] * (1 - fx) + P[H + 1] * fx) * fz;
                    const X = P[A] + (P[B] - P[A]) * fx,
                      Z = P[A + 2] + (P[F + 2] - P[A + 2]) * fz;
                    if (!seen(X, Y, Z)) continue;
                    proj(X, Y, Z, tmp);
                    if (tmp[2] < 0 || out(tmp[0], tmp[1])) {
                      bad = true;
                      break;
                    }
                    if (tmp[0] < c0) c0 = tmp[0];
                    if (tmp[0] > c1) c1 = tmp[0];
                    if (tmp[1] < d0) d0 = tmp[1];
                    if (tmp[1] > d1) d1 = tmp[1];
                    if (tmp[2] > s2) s2 = tmp[2];
                  }
                if (bad) {
                  m0 = m1 = -1;
                  continue;
                }
                if (c1 < c0) continue;
                const ex = behind ? 2 : Math.min(8, (a1 - a0) / D),
                  ey = behind ? 2 : Math.min(8, (b1 - b0) / D);
                gather(
                  Math.floor(c0 - ex - 0.5),
                  Math.floor(d0 - ey - s2 - lu),
                  Math.floor(c1 + ex + 0.5),
                  Math.floor(d1 + ey + s2 + ld),
                );
                continue;
              }
            }
            gather(Math.floor(a0 - 0.5), Math.floor(b0 - su), Math.floor(a1 + 0.5), Math.floor(b1 + sd));
          }
        const c = cj * CN + ci;
        res[c * 2] = m0;
        res[c * 2 + 1] = m1;
      }
    if (bare) bare(x, z, s, Math.min(0.03, s / 16), res);
    return res;
  };
  return {
    ask(x, z, s, k) {
      let row = memo.get(s);
      if (!row) memo.set(s, (row = new Map()));
      const key = Math.round(x / s) * 65536 + Math.round(z / s);
      let m = row.get(key);
      if (!m) {
        if (row.size > 20000) row.clear();
        row.set(key, (m = build(x, z, s)));
      }
      const h = k >> 5,
        bit = 1 << (k & 31);
      let r = 0;
      for (let b = 0; b < 16; b++) if (!(m[b * 2 + h] & bit)) r |= 1 << b;
      return r;
    },
  };
}
