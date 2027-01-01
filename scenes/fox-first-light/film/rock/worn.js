import { rng, clamp, sstep, mix, norm, dot, cross, noise3, fbm3, jitter } from './util.js';
import { frameFrom } from './geo.js';
import { relief3, REL, blocks3, O_, H1, layerAt } from './field.js';

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

function facetN(x, y, z) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z),
    fx = x - ix,
    fy = y - iy,
    fz = z - iz;
  const a = H1(ix, iy, iz),
    b = H1(ix + 1, iy, iz),
    c = H1(ix, iy + 1, iz),
    d = H1(ix + 1, iy + 1, iz),
    e = H1(ix, iy, iz + 1),
    f = H1(ix + 1, iy, iz + 1),
    g = H1(ix, iy + 1, iz + 1),
    h = H1(ix + 1, iy + 1, iz + 1);
  const l0 = a + (b - a) * fx,
    l1 = c + (d - c) * fx,
    l2 = e + (f - e) * fx,
    l3 = g + (h - g) * fx,
    m0 = l0 + (l1 - l0) * fy,
    m1 = l2 + (l3 - l2) * fy;
  return m0 + (m1 - m0) * fz - 0.5;
}

function body(r, L, K, out) {
  const { G, geo, e, ground, depth, sun, lit } = K;
  const { x, z, rx, rz, h, bare = 0, sd, small = false } = L;
  let lo = ground(x, z),
    hi = lo;
  for (let i = 0; i < 8; i++) {
    const g = ground(x + Math.cos(i * 0.785) * rx * 0.8, z + Math.sin(i * 0.785) * rz * 0.8);
    lo = Math.min(lo, g);
    hi = Math.max(hi, g);
  }
  const g0 = mix(ground(x, z), hi, 0.35);
  const cy = g0 + h * 0.3,
    top = h * 0.7,
    under = cy - lo + Math.min(0.25, h * 0.3 + 0.05) + h * 0.2;
  const S = Math.min(rx, rz, h * 1.1);
  const P = [];
  const cut = (n, d) => {
    n = norm(n);
    P.push([n[0], n[1], n[2], d]);
  };
  const thru = (n, u, v, w) => {
    n = norm(n);
    cut(n, Math.max(S * 0.25, n[0] * u * rx + n[1] * v * top + n[2] * w * rz));
  };
  const yaw = L.yaw ?? r.range(-0.25, 0.25);
  const dir = (a, up) => [Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)];
  const side = (a, up, k = 1, v = 0.3) => thru(dir(a, up), Math.sin(a) * k, v, Math.cos(a) * k);
  thru([-lit * (L.dip ?? r.range(0.15, 0.3) * (0.8 + 0.5 * K.plate)), 1, r.range(-0.08, 0.12)], 0, 1, 0);
  const aSun = Math.abs(Math.atan2(sun[0], sun[2]));
  const aLit =
    clamp(aSun - (L.open ?? K.open ?? r.range(1.1, 1.25)), 0.4, K.open != null ? 0.95 : 0.8) * lit + yaw * 0.2;
  const aSh = -lit * r.range(0.25, 0.5) + yaw * 0.2;
  const corner = (L.corner ?? r.range(-0.3, 0.05)) * lit;
  const at = (n, u, v, w) => {
    n = norm(n);
    cut(n, Math.max(S * 0.3, n[0] * u * rx + n[1] * v * top + n[2] * w * rz));
  };
  at(dir(aLit, r.range(0.03, 0.16)), corner, 0.2, 1.15);
  at(dir(aSh, r.range(0.05, 0.2)), corner, 0.2, 1.15);
  side(aLit + lit * r.range(0.5, 0.7), r.range(0.05, 0.2), 1.0);
  side(lit * r.range(1.45, 1.8), r.range(0.05, 0.22), 1.0);
  side(-lit * r.range(1.3, 1.7), r.range(0.15, 0.35), 1.0);
  side(Math.PI + r.range(-0.4, 0.4), r.range(0.25, 0.45), 1.0);
  side(lit * 2.4 + r.range(-0.2, 0.2), r.range(0.1, 0.35), 1.0);
  side(-lit * 2.4 + r.range(-0.2, 0.2), r.range(0.2, 0.4), 1.0);
  side(aLit + lit * r.range(0.2, 0.5), r.range(0.7, 0.9), r.range(0.75, 0.88), 0.8);
  side(-lit * r.range(0.6, 1.3), r.range(0.6, 0.85), r.range(0.68, 0.85), 0.75);
  side(aLit * 0.6 + r.range(-0.2, 0.2), r.range(0.75, 0.95), r.range(0.8, 0.92), 0.85);
  side(Math.PI + r.range(-1, 1), r.range(0.6, 0.9), 0.75, 0.8);
  cut([0, -1, 0], under);
  const chips = [];
  for (let i = 0; i < (small ? 8 : 40); i++) chips.push(dir(r.range(-2.0, 2.0), r.range(0.0, 1.0)));
  const rad = (dx, dy, dz, k, Q = P) => {
    let t = 1e9;
    for (let i = 0; i < Q.length; i++) {
      const q = Q[i],
        c = dx * q[0] + dy * q[1] + dz * q[2];
      if (c > 1e-4) t = t > 1e8 ? q[3] / c : smin(t, q[3] / c, k);
    }
    return t;
  };
  const edgeAt = (px, py, pz) => {
    let a = 1e9,
      b = 1e9;
    for (let i = 0; i < P.length - 1; i++) {
      const q = P[i],
        d = q[3] - (px * q[0] + py * q[1] + pz * q[2]);
      if (d < a) {
        b = a;
        a = d;
      } else if (d < b) b = d;
    }
    return b - a;
  };
  const C = P.slice();
  let nch = 0;
  for (const n of chips) {
    if (nch >= (small ? 2 : 6)) break;
    const t = rad(n[0], n[1], n[2], 1e-3);
    if (edgeAt(n[0] * t, n[1] * t, n[2] * t) < S * 0.12) {
      const m = jitter(n, r, 0.15);
      C.push([m[0], m[1], m[2], t * dot(m, n) - S * r.range(0.06, 0.13)]);
      nch++;
    }
  }
  const J = [];
  const nj = small ? (r() < 0.6 ? 1 : 0) : (L.joints ?? 3);
  const jw = () => Math.max(e * 0.8, S * r.range(0.025, 0.035) * 0.7);
  const nCross = nj >= 3 ? 2 : nj >= 1 ? 1 : 0;
  for (let i = 0; i < nCross; i++) {
    const n = jitter(K.j1, r, 0.12);
    const off =
      nCross > 1 ? (i ? -1 : 1) * rx * (i ? r.range(0.35, 0.55) : r.range(0.1, 0.3)) : rx * r.range(-0.3, 0.3);
    J.push({ n, off, bed: false, w: jw(), d: S * r.range(0.08, 0.12), ph: r() * 50, span: r.range(-0.8, -0.4) });
  }
  if (nj >= 2)
    J.push({
      n: jitter(norm([G[3] * 0.6, G[4], G[5] * 0.5]), r, 0.06),
      off: r.range(0.0, 0.3) * top,
      bed: true,
      w: jw(),
      d: S * r.range(0.1, 0.15),
      ph: r() * 50,
      span: r.range(-0.7, -0.3),
    });
  const BL = [];
  for (let i = 0; i < 8; i++) {
    const up = i & 4 ? 1 : 0;
    const toward = ((i & 1 ? 1 : 0) + (i & 2 ? 1 : 0) - nCross * 0.5) * lit;
    BL.push({
      off: S * r.range(-0.02, 0.02) - toward * S * 0.015 - up * S * r.range(0.05, 0.09),
      tx: r.gauss() * 0.05,
      ty: r.gauss() * 0.05,
      tone: r(),
      dmg: r() < 0.4 ? r.range(0.75, 1.0) : r.range(0.0, 0.2),
    });
  }
  if (nj >= 2) BL[r.int(0, 1) + (r() < 0.5 ? 4 : 0)].dmg = 0.95;
  const per = Math.PI * (rx + rz) * 1.05;
  const ee = small ? e * 1.15 : e;
  const nu = clamp(Math.round(per / ee), 16, K.nmax),
    nv = clamp(Math.round(((top + rx * 0.8 + under * 0.4) * 1.2) / ee), 10, K.nmax >> 1);
  const N = nu * (nv + 1);
  const kHard = S * (0.08 - 0.025 * K.plate),
    kSoft = S * 0.36;
  const B = new Float32Array(N * 3),
    Sm = new Float32Array(N * 3),
    D = new Float32Array(N * 3);
  const split = 0.8;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < nu; i++) {
      const uu = j / nv,
        ph = uu < split ? Math.PI * 0.5 * (uu / split) : Math.PI * 0.5 + (1.0 * (uu - split)) / (1 - split),
        a = (i / nu) * 6.283185;
      const dx = Math.sin(ph) * Math.cos(a),
        dy = Math.cos(ph),
        dz = Math.sin(ph) * Math.sin(a),
        q = (j * nu + i) * 3;
      const wob = 1 + 0.02 * noise3(dx * 1.3 + sd, dy * 1.3, dz * 1.3);
      const t = rad(dx, dy, dz, kHard, C) * wob,
        ts = rad(dx, dy, dz, kSoft) * wob * 1.03;
      D[q] = dx;
      D[q + 1] = dy;
      D[q + 2] = dz;
      B[q] = dx * t;
      B[q + 1] = dy * t;
      B[q + 2] = dz * t;
      Sm[q] = dx * ts;
      Sm[q + 1] = dy * ts;
      Sm[q + 2] = dz * ts;
    }
  const id = (i, j) => clamp(j, 0, nv) * nu + (((i % nu) + nu) % nu);
  const normals = (A, st, sv) => {
    const O = new Float32Array(N * 3);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = (j * nu + i) * 3;
        if (j === 0) {
          O[q] = P[0][0];
          O[q + 1] = P[0][1];
          O[q + 2] = P[0][2];
          continue;
        }
        const a = id(i + st, j) * 3,
          b = id(i - st, j) * 3,
          d = id(i, j + sv) * 3,
          u = id(i, j - sv) * 3;
        const t1 = [A[a] - A[b], A[a + 1] - A[b + 1], A[a + 2] - A[b + 2]],
          t2 = [A[d] - A[u], A[d + 1] - A[u + 1], A[d + 2] - A[u + 2]];
        const n = norm(cross(t1, t2));
        O[q] = n[0];
        O[q + 1] = n[1];
        O[q + 2] = n[2];
      }
    return O;
  };
  const blur = (A, c, it) => {
    let X = A,
      T = new Float32Array(A.length);
    const row = nu * c;
    for (let s = 0; s < it; s++) {
      for (let j = 0; j <= nv; j++) {
        const o = j * row,
          u = j > 0 ? -row : 0,
          d = j < nv ? row : 0;
        for (let i = 0; i < nu; i++) {
          const a = i < nu - 1 ? c : c - row,
            b = i > 0 ? -c : row - c;
          for (let k = 0, q = o + i * c; k < c; k++, q++)
            T[q] = (X[q] * 2 + X[q + a] + X[q + b] + X[q + u] + X[q + d]) * (1 / 6);
        }
      }
      for (let k = 0; k < c; k++) {
        let m = 0;
        for (let i = 0; i < nu; i++) m += T[i * c + k];
        for (let i = 0; i < nu; i++) T[i * c + k] = m / nu;
      }
      const sw = X;
      X = T;
      T = sw;
    }
    if (X !== A) A.set(X);
    return A;
  };
  const itS = K.fine ? 10 : clamp(Math.round((0.25 / ee) ** 2 * 0.5), 2, 10);
  const NH = normals(B, 1, 1);
  blur(Sm, 3, itS);
  const NS = blur(normals(Sm, Math.max(1, Math.round(nu / 30)), Math.max(1, Math.round(nv / 20))), 3, itS);
  const ND = new Float32Array(N * 3);
  for (let q = 0; q < N * 3; q += 3) {
    const n = norm([NH[q] + D[q] * 0.6, NH[q + 1] + D[q + 1] * 0.6, NH[q + 2] + D[q + 2] * 0.6]);
    ND[q] = n[0];
    ND[q + 1] = n[1];
    ND[q + 2] = n[2];
  }
  blur(ND, 3, 2);
  const S0 = clamp(S * 0.5, K.fine ? 0.06 : 0.14, 0.6) * Math.sqrt(geo.layerK);
  const R = new Float32Array(N * 3),
    AT = new Float32Array(N * 5),
    F = new Float32Array(N),
    BK = new Float32Array(N);
  const th = Math.min(depth, h * 0.24 + Math.min(0.03, h * 0.08)),
    nq = 1 / Math.max(K.fine ? 0.25 : 0.6, rx * 1.2),
    gLo = lo - 0.3,
    jb = [0, 0, 0, 0],
    jt = [0, 0, 0, 0];
  for (let v = 0; v < N; v++) {
    const q = v * 3,
      bx = B[q],
      by = B[q + 1],
      bz = B[q + 2],
      wx = x + bx,
      wy = cy + by,
      wz = z + bz;
    const ns = norm([NS[q], NS[q + 1], NS[q + 2]]);
    if (wy < gLo) {
      R[q] = bx;
      R[q + 1] = by;
      R[q + 2] = bz;
      AT[v * 5 + 2] = 0.5;
      F[v] = -2;
      BK[v] = 2;
      continue;
    }
    let d = 0,
      jc = 0,
      cav = 0,
      jn = 0,
      key = 0,
      ci = 0,
      used = 0;
    for (let i = 0; i < J.length; i++) {
      const J_ = J[i];
      const w1 =
        noise3((wx / S) * 1.2 + J_.ph, (wy / S) * 1.2, (wz / S) * 1.2) * S * 0.05 +
        facetN((wx / S) * 5, (wy / S) * 5 + J_.ph, (wz / S) * 5) * S * 0.025;
      const ob = bx * J_.n[0] + by * J_.n[1] + bz * J_.n[2] - J_.off + w1,
        cn = NH[q] * J_.n[0] + NH[q + 1] * J_.n[1] + NH[q + 2] * J_.n[2];
      const s = J_.bed ? ob : ob / Math.sqrt(Math.max(0.3, 1 - cn * cn));
      const open = sstep(
        J_.span - 0.3,
        J_.span + 0.2,
        noise3((wx / S) * 0.9, (wy / S) * 0.9 + J_.ph, (wz / S) * 0.9 + 7) + 0.15,
      );
      const bit = J_.bed ? 4 : 1 << ci++;
      if (s > 0) key |= bit;
      jb[i] = bit;
      jt[i] = sstep(-J_.w, J_.w, s);
      used |= bit;
      const wv = J_.w * (0.7 + 0.6 * (0.5 + noise3((wx / S) * 3, (wy / S) * 3, (wz / S) * 3 + J_.ph)));
      const g = Math.max(0, 1 - Math.abs(s) / (wv * (J_.bed ? 1.2 : 1.0))),
        bev = Math.max(0, 1 - Math.abs(s) / (wv * (J_.bed ? 2.0 : 1.5)));
      d -= (J_.d * (J_.bed ? 0.8 : 0.3) * g + J_.d * (J_.bed ? 0.12 : 0.04) * bev * bev) * open;
      jc = Math.max(jc, sstep(0.0, 0.4, J_.bed ? Math.max(g, bev * 1.2 - 0.5) : g) * open);
      cav -= bev * (J_.bed ? 0.2 : 0.1) * open;
      jn = Math.max(
        jn,
        (1 - sstep(0, S * (J_.bed ? 0.3 : 0.2), Math.abs(s))) * (J_.bed ? 0.4 + 0.6 * open : 0.3 + 0.4 * open),
      );
    }
    let bo = 0,
      bd = 0;
    for (let c = 0; c < 8; c++) {
      if (c & ~used) continue;
      let w = 1;
      for (let i = 0; i < J.length; i++) w *= c & jb[i] ? jt[i] : 1 - jt[i];
      if (w <= 0) continue;
      const b = BL[c];
      bo += w * (b.off + b.tx * (bx * 0.8 + bz * 0.6) + b.ty * by);
      bd += w * b.dmg;
    }
    const blk = BL[key];
    d += clamp(bo, -S * 0.2, S * 0.12);
    const ed = edgeAt(bx, by, bz),
      near = 1 - sstep(0, S * 0.16, ed),
      nearW = 1 - sstep(0, S * 0.35, ed);
    const zn = noise3((wx / S) * 0.9 + sd, (wy / S) * 0.9, (wz / S) * 0.9);
    const dm = clamp(0.08 + bd * 0.8 + jn * 0.35 + nearW * 0.3 + zn * 0.5);
    const ga = G[0] * wx + G[1] * wy + G[2] * wz,
      gs = G[3] * wx + G[4] * wy + G[5] * wz,
      gb = G[6] * wx + G[7] * wy + G[8] * wz;
    const wb = noise3(wx / S0 + sd, wy / S0, wz / S0) * 0.08;
    const S1 = S0 * (1 - 0.25 * K.plate);
    const bv = blocks3(
      ga / S1 + wb + 31,
      gs / S1 + wb + 57,
      gb / S1 - wb + 13,
      17 + (sd | 0),
      1.5 + 1.3 * K.plate,
      Math.max(0.06, (ee * 1.1) / S1),
      0.4 + 0.6 * K.plate,
    );
    const bcr = O_.crack,
      bid = O_.id,
      bed = O_.edge;
    const k2 = 0.08 + 1.0 * sstep(0.35, 0.7, dm);
    d += (bv * S0 * 0.18 - (1 - sstep(0, 0.18, bed)) * S0 * 0.04 - bcr * S0 * 0.08) * k2 * (K.fine ? 0.75 : 1);
    let pl = 0.5;
    if (K.plate > 0.2) {
      const T0 = Math.max(S0 * 0.55, ee * 4.5),
        [li, lf] = layerAt(gs / T0 + wb * 2 + 200 + (sd | 0));
      const run = sstep(-0.25, 0.35, noise3(ga / (T0 * 5) + li * 7.1, li * 3.3, gb / (T0 * 5)));
      pl = H1(li, 41, sd | 0);
      const saw = (lf - 0.5) * 0.8 + (pl - 0.5) * 1.2,
        edgeS = sstep(0, Math.max(0.15, ee / T0), Math.min(lf, 1 - lf));
      d += (saw * edgeS - (1 - edgeS) * 0.4) * T0 * 0.16 * K.plate * run * (0.3 + 0.8 * dm);
      cav -= (1 - edgeS) * 0.25 * run * K.plate;
    }
    d += relief3(G, geo, wx, wy, wz, S0 * 0.45, ee, 29, dm, 0.25 + 0.5 * dm, 2);
    cav += (bv * 0.5 - (1 - sstep(0, 0.25, bed)) * 0.3) * k2 + REL.cav * 0.4 + clamp(bo / (S * 0.12), -1, 1) * 0.3;
    const cr = Math.max(bcr * 0.7 * sstep(0.4, 0.7, dm), jc),
      tone = mix(mix(blk.tone, bid, 0.35 * dm), pl, 0.3 * K.plate);
    let fr = clamp(0.1 + dm * 0.8 + bv * 0.15 * k2);
    const fq = 1 / Math.max(S0 * 0.6, ee * 3.5);
    d += facetN(ga * fq * 0.6 + sd, gs * fq * 1.8, gb * fq * 0.6) * S0 * (0.012 + 0.04 * dm);
    if (near > 0) {
      const ch =
        facetN((wx / S) * 4 + sd, (wy / S) * 4, (wz / S) * 4) +
        0.5 * facetN((wx / S) * 9, (wy / S) * 9 + sd, (wz / S) * 9);
      const c = sstep(0.0, 0.2, ch);
      d -= near * S * 0.09 * c;
      fr = Math.max(fr, 0.4 + near * (0.2 + 0.4 * c));
      cav += near * 0.25;
    }
    d = clamp(d, -S * 0.32, S * 0.14);
    R[q] = bx + ND[q] * d;
    R[q + 1] = by + ND[q + 1] * d;
    R[q + 2] = bz + ND[q + 2] * d;
    AT[v * 5] = fr;
    AT[v * 5 + 1] = clamp(cav, -1, 1);
    AT[v * 5 + 2] = tone;
    AT[v * 5 + 3] = cr;
    AT[v * 5 + 4] = dm;
    const sx = x + Sm[q],
      sy = cy + Sm[q + 1],
      sz = z + Sm[q + 2],
      above = sy - ground(sx, sz);
    const nz =
      noise3(sx * nq + sd * 1.7, sy * nq, sz * nq) + 0.3 * noise3(sx * nq * 2.5, sy * nq * 2.5 + sd, sz * nq * 2.5);
    const bias = L.bias ? L.bias(ns) : 0;
    F[v] = depth > 0 ? (ns[1] - (K.hold + bare) + nz * 0.16 + bias + jn * (K.fine ? 0 : 0.04)) * 2.4 : -2;
    const bank =
      depth > 0
        ? (L.bank ?? 0.14) * h + Math.min(0.05, h * 0.12) + nz * 0.12 * h + Math.max(0, bias) * h * 1.0 - above
        : -2;
    BK[v] = bank / Math.max(0.05, h * 0.3);
  }
  blur(F, 1, Math.max(1, itS >> 1));
  const Sp = Sm.slice();
  const Rb = R;
  for (let it = 0; it < 3; it++) {
    for (let q = 0; q < N * 3; q += 3) {
      const a = Math.hypot(Sp[q], Sp[q + 1], Sp[q + 2]),
        b = Math.max(
          Math.hypot(Rb[q], Rb[q + 1], Rb[q + 2]) + S * 0.02,
          Math.hypot(B[q], B[q + 1], B[q + 2]) - S * 0.03,
        );
      if (b > a) {
        const k = b / a;
        Sp[q] *= k;
        Sp[q + 1] *= k;
        Sp[q + 2] *= k;
      }
    }
    blur(Sp, 3, itS);
  }
  blur(Sp, 3, itS);
  const RS = blur(R.slice(), 3, K.fine ? 10 : 3);
  for (let v = 0; v < N; v++) {
    const k = Math.max(sstep(K.fine ? -0.6 : -0.35, K.fine ? -0.15 : 0.0, F[v]), sstep(-0.3, 0.2, BK[v]));
    for (let c = 0; c < 3; c++) RS[v * 3 + c] = mix(R[v * 3 + c], RS[v * 3 + c], k);
  }
  const base = out.pos.length / 3;
  for (let v = 0; v < N; v++) {
    const q = v * 3,
      ns = norm([NS[q], NS[q + 1], NS[q + 2]]);
    const f = F[v],
      bk = BK[v],
      cov = Math.max(f, bk);
    const sx = x + Sm[q],
      sz = z + Sm[q + 2];
    const w = sstep(-0.05, 0.9, f),
      T = th * (0.85 + 0.35 * noise3(sx * nq * 0.8, 5 + sd, sz * nq * 0.8)) * Math.sqrt(w);
    const m = K.fine ? sstep(-0.25, 0.2, f) : sstep(-0.1, 0.35, f);
    const bw = sstep(-0.3, 1.6, bk) * Math.min(0.3, h * 0.22 + 0.04);
    let px = mix(RS[q], Sp[q], m),
      py = mix(RS[q + 1], Sp[q + 1], m),
      pz = mix(RS[q + 2], Sp[q + 2], m);
    px += ns[0] * (T * 0.4 + bw);
    pz += ns[2] * (T * 0.4 + bw);
    py += (Math.max(ns[1], 0) * 0.55 + 0.45) * T;
    out.pos.push(x + px, cy + py, z + pz);
    out.snow.push(clamp(0.5 + (cov + 0.03) * 2.0));
    for (let k = 0; k < 5; k++) out.at.push(AT[v * 5 + k]);
  }
  const O = out.pos;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + (j === 0 ? 0 : j * nu + i),
        b = base + (j === 0 ? 0 : j * nu + ((i + 1) % nu)),
        c = base + (j + 1) * nu + i,
        d = base + (j + 1) * nu + ((i + 1) % nu);
      if ([a, b, c, d].every((v) => O[v * 3 + 1] < ground(O[v * 3], O[v * 3 + 2]) - 0.12)) continue;
      if (j > 0) out.tri.push(a, b, c);
      out.tri.push(b, d, c);
    }
}

export function wornMesh(seed, S, geo, e, ground, depth, o = {}) {
  const r = rng(seed * 3571 + 11);
  const sun = o.sun || [o.lit || 1, 0.1, -0.1],
    lit = o.lit || (sun[0] >= 0 ? 1 : -1);
  const out = { pos: [], tri: [], snow: [], at: [] };
  const plate = clamp(geo.plate ?? 1),
    dipK = 0.3 + 0.32 * plate;
  const G = frameFrom(norm([-dipK * lit, 1, 0.22 + r.range(-0.1, 0.1)]), r.range(-0.3, 0.3));
  const K = {
    G,
    geo,
    e,
    ground,
    depth,
    sun,
    lit,
    plate,
    hold: o.hold ?? 0.71,
    open: o.open,
    fine: !!o.hunt,
    nmax: 180,
    j1: norm([1, -dipK * lit * r.range(0.7, 1.3), r.range(-0.15, 0.15)]),
  };
  const bias = (n) => -0.08 * n[2] - 0.07 * n[0] * lit;
  const add = (x, z, rx, rz, h, k = {}) =>
    body(r, { x: x * lit, z, rx, rz, h, sd: r.range(1, 90), bias, ...k }, K, out);
  if (o.hunt) {
    const H = S * (o.height ?? 0.4);
    add(S * 0.04, -S * 0.04, S * 0.4, S * 0.28, H, {
      bare: 0.06,
      joints: 3,
      bank: 0.06,
      corner: r.range(-0.5, -0.3),
      dip: r.range(0.12, 0.2),
    });
    add(-S * 0.32, S * 0.08, S * 0.19, S * 0.17, H * r.range(0.55, 0.68), {
      bare: 0.08,
      joints: 2,
      bank: 0.1,
      corner: -0.4,
    });
    add(S * 0.2, S * 0.2, S * 0.2, S * 0.12, H * r.range(0.36, 0.46), {
      bare: 0.06,
      small: true,
      bank: 0.08,
      corner: -0.5,
      dip: 0.15,
    });
    add(S * 0.45, S * 0.12, S * 0.1, S * 0.09, H * r.range(0.28, 0.36), {
      bare: 0.1,
      small: true,
      bank: 0.15,
      dip: r.range(0.2, 0.4),
    });
  } else if (o.one) {
    const R = S * 0.5;
    add(0, 0, R, R * r.range(0.72, 0.85), S * r.range(0.44, 0.5), { bare: 0.04, joints: 2 });
    if (o.companions !== false)
      for (let i = 0; i < 2; i++) {
        const f = R * r.range(0.26, 0.38),
          b = (i ? -1 : 1) * r.range(0.9, 1.7);
        add(Math.sin(b) * R * 1.35, Math.cos(b) * R * 0.9 + R * 0.2, f * 1.2, f, f * 0.8, {
          bare: 0.04,
          small: true,
          bank: 0.25,
          dip: r.range(0.2, 0.45),
        });
      }
  } else {
    const H = S * (o.height ?? 0.3);
    add(S * 0.05, -S * 0.04, S * 0.42, S * 0.3, H, { bare: 0.04, joints: 3 });
    add(-S * 0.4, S * 0.06, S * 0.22, S * 0.2, H * r.range(0.55, 0.68), { bare: 0.02, joints: 2 });
    add(S * 0.5, S * 0.12, S * 0.14, S * 0.13, H * r.range(0.42, 0.52), { bare: 0.04, small: true });
    const sat = [
      [r.range(0.2, 0.32), 0.4, 0.1],
      [r.range(0.7, 0.76), r.range(0.2, 0.28), 0.11],
      [r.range(0.88, 0.94), r.range(0.3, 0.36), 0.07],
      [r.range(-0.74, -0.66), 0.24, 0.1],
    ];
    for (const [sx, sz, f] of sat)
      add(S * sx, S * sz, S * f * 1.25, S * f, S * f * r.range(1.0, 1.25), {
        bare: 0.06,
        small: true,
        bank: 0.25,
        dip: r.range(0.2, 0.5),
      });
  }
  return {
    pos: new Float32Array(out.pos),
    tri: new Uint32Array(out.tri),
    snow: new Float32Array(out.snow),
    at: new Float32Array(out.at),
    G,
  };
}
