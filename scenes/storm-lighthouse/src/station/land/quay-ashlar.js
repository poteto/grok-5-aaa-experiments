import { clamp, put, pack0, pack1, poly, attr } from './quay-kit.js';

const M = 33;
const OU = new Float64Array(M),
  OV = new Float64Array(M),
  BW = new Float64Array(M),
  BD = new Float64Array(M),
  FR = new Uint8Array(M);
const IU = new Float64Array(M),
  IV = new Float64Array(M),
  WX = new Float64Array(M * 3 * 3);

export function ashlar(C, S, A, B, Cc, D, N, lu, lv, flipw, o, lod) {
  const g = C.g,
    R = C.R,
    gap = (o.gap ?? S.gap) / 2;
  const W = lu - 2 * gap,
    H = lv - 2 * gap,
    dep = o.dep ? o.dep[0] : S.dep;
  const nx = N[0],
    ny = N[1],
    nz = N[2],
    bk = o.back || [-nx, -ny, -nz];
  const ch = Math.min((o.ch ?? S.ch) * R.r(0.75, 1.35), W * 0.15, H * 0.18);
  const tk = Math.min(1, 1.5 / lu),
    push = (o.push ?? 0) + (R() - 0.5) * S.push,
    tu = (R() - 0.5) * 2 * S.tilt * tk,
    tv = (R() - 0.5) * 2 * S.tilt;
  const seed = o.seed ?? R(),
    tone = (1 + (((seed * 7.31) % 1) - 0.5) * 2 * S.vary) * (o.tone ?? 1),
    warm = (((seed * 3.77) % 1) - 0.5) * 0.06,
    T = S.tint || ONE;
  const p0 = pack0(o.mat ?? S.mat, seed),
    p1 = pack1(T[0] * tone * (1 + warm), T[1] * tone, T[2] * tone * (1 - warm));
  const ao0 = o.ao ?? 1,
    cav0 = o.cav ?? 0,
    w0 = o.wear ?? S.wear ?? 0.25;
  const chipK = (o.chip ?? S.chip) * (o.dmg ?? 1),
    sc = clamp(Math.min(W, H) / 0.6, 0.6, 1.5) * (S.chipS ?? 1);
  let budget =
    chipK <= 0
      ? 0
      : R() < 0.4 - chipK * 0.25
        ? 0
        : Math.min(lod < 0.3 ? 1 : lod < 0.7 ? (chipK > 1.2 ? 3 : 2) : 4, 1 + Math.floor(R() * chipK * 1.5));
  const size = () => R.r(0.05, 0.12) * sc * (0.9 + 0.2 * chipK);
  const CU = [0, W, W, 0],
    CV = [0, 0, H, H],
    cutA = [0, 0, 0, 0],
    cutB = [0, 0, 0, 0],
    cutD = [0, 0, 0, 0],
    bite = [-1, -1, -1, -1];
  while (budget-- > 0) {
    if (R() < 0.6) {
      const k = R.i(4);
      if (cutA[k]) continue;
      const r = size(),
        alongU = Math.min(r * R.r(0.8, 2.0), W * 0.3),
        alongV = Math.min(r * R.r(0.6, 1.3), H * 0.33);
      cutA[k] = k % 2 ? alongU : alongV;
      cutB[k] = k % 2 ? alongV : alongU;
      cutD[k] = Math.min(0.07, r * R.r(0.3, 0.5));
    } else {
      const e = W > H * 1.4 && R() < 0.8 ? (R() < 0.5 ? 0 : 2) : R.i(4);
      if (bite[e] < 0) bite[e] = R.r(0.3, 0.7);
    }
  }
  let n = 0;
  const add = (u, v, bw, bd, fr) => {
    OU[n] = u;
    OV[n] = v;
    BW[n] = bw;
    BD[n] = bd;
    FR[n] = fr;
    n++;
  };
  const DU = [1, 0, -1, 0],
    DV = [0, 1, 0, -1];
  for (let e = 0; e < 4; e++) {
    const e1 = (e + 1) % 4,
      pe = (e + 3) % 4,
      L = e % 2 ? H : W;
    if (cutA[e]) {
      const fw = (cutA[e] + cutB[e]) * 0.28,
        kA = cutA[e] * R.r(0.15, 0.4);
      add(CU[e] - DU[pe] * kA, CV[e] - DV[pe] * kA, fw, cutD[e], 1);
      if (cutA[e] + cutB[e] > 0.25)
        add(
          CU[e] - DU[pe] * kA * 0.3 + DU[e] * cutB[e] * 0.08,
          CV[e] - DV[pe] * kA * 0.3 + DV[e] * cutB[e] * 0.08,
          fw * 0.8,
          cutD[e] * 0.85,
          1,
        );
      add(CU[e] + DU[e] * cutB[e] * 0.22, CV[e] + DV[e] * cutB[e] * 0.22, ch, ch, 0);
    } else add(CU[e], CV[e], ch, ch, 0);
    const s0 = cutB[e],
      s1 = L - cutA[e1];
    if (bite[e] >= 0) {
      const r = size(),
        half = Math.min(r * R.r(0.9, 1.7), (s1 - s0) * 0.25),
        c = s0 + half + 0.05 + Math.max(0, s1 - s0 - 2 * half - 0.1) * bite[e];
      if (s1 - s0 > 2 * half + 0.12) {
        const inU = -DV[e],
          inV = DU[e],
          deep = r * R.r(0.3, 0.6),
          biteD = r * R.r(0.0, 0.12),
          dd = Math.min(0.06, r * R.r(0.25, 0.45));
        const P = (s, k, bw, bd, fr) => add(CU[e] + DU[e] * s + inU * k, CV[e] + DV[e] * s + inV * k, bw, bd, fr);
        P(c - half, 0, deep, dd, 1);
        P(c + half * R.r(-0.5, 0.5), biteD, deep * 0.6, dd * 0.8, 1);
        P(c + half, 0, ch, ch, 0);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n,
      k = (i + 1) % n;
    let ax = OU[i] - OU[j],
      ay = OV[i] - OV[j],
      bx = OU[k] - OU[i],
      by = OV[k] - OV[i];
    const la = Math.hypot(ax, ay) || 1,
      lb = Math.hypot(bx, by) || 1;
    ax /= la;
    ay /= la;
    bx /= lb;
    by /= lb;
    const da = BW[j],
      db = BW[i],
      cr = ax * by - ay * bx;
    const px = -ay * da,
      py = ax * da,
      qx = -by * db,
      qy = bx * db;
    let ox, oy;
    if (Math.abs(cr) > 0.15) {
      const t = ((qx - px) * by - (qy - py) * bx) / cr;
      ox = px + ax * t;
      oy = py + ay * t;
    } else {
      const f = FR[i] || FR[j] ? (Math.max(da, db) / Math.max(1e-4, (da + db) / 2)) * 0.8 : 1;
      ox = ((px + qx) / 2) * f;
      oy = ((py + qy) / 2) * f;
    }
    const lim = Math.min(W, H) * 0.4;
    const l = Math.hypot(ox, oy);
    if (l > lim) {
      ox *= lim / l;
      oy *= lim / l;
    }
    IU[i] = OU[i] + ox;
    IV[i] = OV[i] + oy;
  }
  const map = (u, v, d, out, q) => {
    const a = (u + gap) / lu,
      b = (v + gap) / lv,
      h = push + tu * (u - W / 2) + tv * (v - H / 2);
    const w00 = (1 - a) * (1 - b),
      w10 = a * (1 - b),
      w11 = a * b,
      w01 = (1 - a) * b;
    out[q] = A[0] * w00 + B[0] * w10 + Cc[0] * w11 + D[0] * w01 + nx * h + bk[0] * d;
    out[q + 1] = A[1] * w00 + B[1] * w10 + Cc[1] * w11 + D[1] * w01 + ny * h + bk[1] * d;
    out[q + 2] = A[2] * w00 + B[2] * w10 + Cc[2] * w11 + D[2] * w01 + nz * h + bk[2] * d;
  };
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n,
      d = Math.max(BD[i], BD[j]);
    map(IU[i], IV[i], 0, WX, i * 9);
    map(OU[i], OV[i], d, WX, i * 9 + 3);
    map(OU[i], OV[i], Math.max(dep, d + 0.03), WX, i * 9 + 6);
  }
  const T3 = (a, b, c) => (flipw ? g.tri(a, c, b) : g.tri(a, b, c));
  const Q4 = (a, b, c, d) => {
    T3(a, b, c);
    T3(a, c, d);
  };
  const fn = (p, q, r, out, soft) => {
    const ax = WX[q] - WX[p],
      ay = WX[q + 1] - WX[p + 1],
      az = WX[q + 2] - WX[p + 2],
      bx = WX[r] - WX[p],
      by = WX[r + 1] - WX[p + 1],
      bz = WX[r + 2] - WX[p + 2];
    let x = ay * bz - az * by,
      y = az * bx - ax * bz,
      z = ax * by - ay * bx;
    const l = (Math.hypot(x, y, z) || 1) * (flipw ? -1 : 1);
    out[0] = x / l + nx * soft;
    out[1] = y / l + ny * soft;
    out[2] = z / l + nz * soft;
    return out;
  };
  const U = R() * 40,
    V = R() * 40,
    F = [0, 0, 0];
  const hold = C.hold && (S.hold ?? true) && !o.raw,
    ku = R() < 0.6 ? 1 : 0,
    P0 = hold ? (p0 | 32) >>> 0 : p0;
  const vert = (q, nn, u, v, w, c, a) => {
    if (!hold) return put(g, WX[q], WX[q + 1], WX[q + 2], nn[0], nn[1], nn[2], u + U, v + V, p0, p1, w, c, a * ao0);
    const i = put(
      g,
      WX[q],
      WX[q + 1],
      WX[q + 2],
      nn[0],
      nn[1],
      nn[2],
      ku * clamp((u / W) * 2 - 1, -1, 1),
      clamp((v / H) * 2 - 1, -1, 1),
      P0,
      p1,
      w,
      c,
      a * ao0,
    );
    g.s[i * 32 + 15] = -62;
    return i;
  };
  tiltN(A, B, D, N, tu, tv);
  const fb = g.nv;
  for (let i = 0; i < n; i++) vert(i * 9, FF, IU[i], IV[i], w0, cav0, 1);
  if (n === 4) Q4(fb, fb + 1, fb + 2, fb + 3);
  else {
    const cu = W * R.r(0.4, 0.6),
      cv = H * R.r(0.4, 0.6);
    map(cu, cv, -(S.rough * R.r(-0.6, 0.8) + S.pillow * 0.5), CEN, 0);
    WX.set(CEN, CENQ);
    const c = vert(CENQ, FF, cu, cv, w0, cav0, 1);
    for (let i = 0; i < n; i++) T3(fb + i, fb + ((i + 1) % n), c);
  }
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n,
      a = i * 9,
      b = k * 9;
    fn(a + 3, b + 3, a, F, FR[i] ? 0.1 : 0.25);
    const w = FR[i] ? 0.95 : 0.65,
      c0 = cav0 + (FR[i] ? 0.08 : 0.03),
      c1 = cav0 + (FR[i] ? 0.15 : 0.2),
      a1 = FR[i] ? 0.92 : 0.85;
    Q4(
      vert(a + 3, F, OU[i], OV[i], w, c1, a1),
      vert(b + 3, F, OU[k], OV[k], w, c1, a1),
      vert(b, F, IU[k], IV[k], w, c0, 1),
      vert(a, F, IU[i], IV[i], w, c0, 1),
    );
    fn(a + 6, b + 6, a + 3, F, 0.2);
    Q4(
      vert(a + 6, F, OU[i], OV[i], 0.2, 0.6, 0.6),
      vert(b + 6, F, OU[k], OV[k], 0.2, 0.6, 0.6),
      vert(b + 3, F, OU[k], OV[k], 0.4, 0.3, 0.8),
      vert(a + 3, F, OU[i], OV[i], 0.4, 0.3, 0.8),
    );
  }
  if (hold && A[1] < 17 && A[1] > -2 && dep > 0.1) {
    attr(g, S.mat, seed, 0.2, 0.5, 0.7);
    poly(
      g,
      [A, B, Cc, D].map((p) => [p[0] - nx * 0.16, p[1] - ny * 0.16, p[2] - nz * 0.16]),
      N,
    );
  }
  C.blocks++;
  return seed;
}
const ONE = [1, 1, 1],
  FF = [0, 0, 0],
  CEN = [0, 0, 0],
  CENQ = WX.length - 3;
function tiltN(A, B, D, N, tu, tv) {
  const lb = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) || 1,
    ld = Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]) || 1;
  for (let k = 0; k < 3; k++) FF[k] = N[k] - ((B[k] - A[k]) / lb) * tu - ((D[k] - A[k]) / ld) * tv;
}
