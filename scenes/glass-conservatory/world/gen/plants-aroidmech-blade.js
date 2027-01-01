import { makeRng, clamp, mix, ss, noise, spline, norm, cross, mix3, sub, leafMat } from './plants-flora.js';
const F64 = (n) => new Float64Array(n);
const L3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
function curve(pts, n = 200) {
  const f0 = spline(pts),
    N = pts.length * 14,
    raw = [],
    acc = [0];
  for (let i = 0; i <= N; i++) {
    raw.push(f0(i / N));
    if (i) acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  }
  const T = F64((n + 1) * 2);
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (acc[N] * i) / n;
    while (j < N - 1 && acc[j + 1] < s) j++;
    const t = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1));
    for (let k = 0; k < 2; k++) T[i * 2 + k] = mix(raw[j][k], raw[j + 1][k], t);
  }
  return (s, o) => {
    const x = clamp(s) * n,
      i = Math.min(n - 1, x | 0),
      t = x - i;
    o[0] = T[i * 2] + (T[i * 2 + 2] - T[i * 2]) * t;
    o[1] = T[i * 2 + 1] + (T[i * 2 + 3] - T[i * 2 + 1]) * t;
    return o;
  };
}
const F = (a) => {
  const o = [];
  for (let i = 0; i < a.length; i += 2) o.push([a[i + 1], a[i]]);
  return o;
};
const FORMS = {
  monstera: {
    K: 8,
    out: F([
      -0.15, 0.07, -0.24, 0.18, -0.26, 0.33, -0.16, 0.49, 0.05, 0.6, 0.32, 0.6, 0.57, 0.52, 0.78, 0.39, 0.92, 0.2, 1, 0,
    ]),
    outY: F([
      -0.12, 0.09, -0.17, 0.2, -0.14, 0.31, -0.03, 0.4, 0.18, 0.44, 0.42, 0.41, 0.63, 0.33, 0.8, 0.22, 0.92, 0.1, 1, 0,
    ]),
    sweep: 0.7,
    fanK: 0.12,
    zMax: 0.88,
    arc: 0.6,
    split: 1,
    nFan: 2.2,
    midK: -0.8,
    midG: 0.55,
    ribK: -0.6,
    ribV: 0.16,
    ribG: 0.7,
    ind: 1.5,
    grow: 0.05,
    gf: 0.4,
    quilt: 0.007,
    roll: -0.5,
    wave: 1.3,
  },
  alocasia: {
    K: 7,
    out: F([
      -0.5, 0.24, -0.525, 0.28, -0.5, 0.34, -0.42, 0.42, -0.24, 0.51, 0.0, 0.54, 0.27, 0.5, 0.54, 0.41, 0.74, 0.29, 0.9,
      0.13, 1, 0,
    ]),
    sagittate: true,
    sweep: 0.7,
    zMax: 0.86,
    arc: 0.65,
    nFan: 2.7,
    scal: 0.02,
    und: 0.03,
    midK: -0.65,
    midG: 0.45,
    ribK: -0.55,
    ribV: 0.3,
    ribG: 0.7,
    grow: 0.09,
    gf: 0.4,
    quilt: 0.013,
    roll: -0.4,
    wave: 1.8,
  },
  colocasia: {
    K: 7,
    out: F([
      -0.37, 0, -0.385, 0.06, -0.43, 0.14, -0.455, 0.24, -0.41, 0.36, -0.26, 0.49, 0.0, 0.56, 0.29, 0.55, 0.59, 0.45,
      0.82, 0.27, 1, 0,
    ]),
    peltate: true,
    sweep: 0.7,
    zMax: 0.85,
    arc: 0.7,
    nFan: 2.8,
    scal: 0.016,
    und: 0.026,
    midK: -0.1,
    midG: 1.8,
    ribK: -0.5,
    ribV: 0.12,
    ribG: 0.8,
    grow: 0.09,
    gf: 0.4,
    quilt: 0.011,
    roll: -0.25,
    wave: 1.9,
  },
  philodendron: {
    K: 8,
    out: F([-0.26, 0.11, -0.34, 0.26, -0.28, 0.42, -0.08, 0.54, 0.19, 0.56, 0.45, 0.49, 0.7, 0.37, 0.88, 0.22, 1, 0]),
    sweep: 0.7,
    fanK: 0.22,
    zMax: 0.88,
    arc: 0.5,
    split: 2,
    nFan: 2,
    midK: -0.75,
    midG: 0.65,
    ribK: -0.6,
    ribV: 0.22,
    ribG: 1.0,
    ind: 1.2,
    grow: 0.11,
    gf: 0.8,
    quilt: 0.008,
    roll: -0.45,
    wave: 1.4,
  },
};
function pattern(sp, stage, rng) {
  const D = FORMS[sp],
    K = D.K,
    mat = clamp(stage / 2);
  let O = D.out;
  if (D.outY) O = O.map((p, i) => [mix(D.outY[i][0], p[0], mat), mix(D.outY[i][1], p[1], mat)]);
  const asym = rng.range(0.96, 1.04),
    tmp = [0, 0];
  const sweep = D.sweep * rng.range(0.92, 1.08),
    arc = D.arc * rng.range(0.9, 1.1),
    zm = D.zMax;
  const NF = 160,
    base = curve(O, NF),
    RZ = F64(NF + 1),
    AW = F64(NF + 1);
  const sm = (v, k) => 0.5 * (v + Math.sqrt(v * v + 4 * k * k));
  let af = 0.35;
  const root = () => tmp[1] - sweep * tmp[0];
  for (let i = 16; i < NF; i++) {
    base(i / NF, tmp);
    if (root() > (D.split ? -0.15 : -0.02)) {
      af = i / NF;
      break;
    }
  }
  base(af, tmp);
  const r00 = root();
  for (let i = 0; i <= NF; i++) {
    const a = i / NF;
    base(a, tmp);
    const lin = clamp((a - af) / (1 - af));
    if (D.split)
      RZ[i] = Math.max(
        0,
        zm * sm(mix(clamp((root() + D.fanK) / (1 + D.fanK)), lin, 0.35) - 0.02 * (1 - lin), 0.03) * ss(0, af, a) - 0.03,
      );
    else RZ[i] = zm * (1 - Math.pow(1 - mix(clamp((root() - r00) / (1 - r00)), lin, 0.3), 1.15));
    if (i && RZ[i] < RZ[i - 1]) RZ[i] = RZ[i - 1];
    AW[i] = arc * ss(D.split ? -0.05 : -0.3, D.split ? 0.2 : 0.35, tmp[1] - RZ[i]) * ss(0.02, 0.2, tmp[0]);
  }
  const knots = [0];
  for (let j = 1; j <= K; j++) {
    const a = j <= D.nFan ? (af * j) / D.nFan : af + ((1 - af) * (j - D.nFan)) / (K - D.nFan);
    knots.push(j < K ? a + (rng.range(-0.08, 0.08) / K) * (D.split === 1 ? 3 : D.split ? 2 : 1.6) : 1);
  }
  if (!D.split)
    for (let it = 0; it < 3; it++)
      for (let j = 1; j < K; j++) knots[j] = mix(knots[j], 0.5 * (knots[j - 1] + knots[j + 1]), 0.35);
  const kn0 = knots;
  const tab = (T, a) => {
    const x = clamp(a) * NF,
      i = x >= NF ? NF - 1 : x | 0;
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
  const sides = [0, 1].map((sd) => {
    const knots = kn0.map((a, j) => (j && j < K ? a + (((sd ? 1 : -1) * 0.16) / K) * ss(af - 0.1, af + 0.2, a) : a));
    const w =
      rng.range(0.95, 1.05) *
      (sd ? asym : 2 - asym) *
      (sp === 'alocasia' ? mix(0.92, 1.02, mat) : sp === 'philodendron' ? mix(0.82, 1.05, mat) : 1);
    const lb = D.peltate ? 1 : rng.range(0.9, 1.1),
      sj = rng.range(-0.03, 0.03);
    const outline = curve(
      O.map(([x, z]) => [x * w, z < 0 ? z * lb : z]),
      NF,
    );
    const EX = F64(NF + 1),
      EZ = F64(NF + 1);
    for (let i = 0; i <= NF; i++) {
      const a = i / NF;
      outline(D.peltate ? a : a + sj * Math.sin(Math.PI * a), tmp);
      EX[i] = tmp[0];
      EZ[i] = tmp[1];
    }
    EX[NF] = 0;
    EZ[NF] = 1;
    const sinus = D.sagittate ? 0.04 : 0.015,
      wph = rng() * 9,
      LK = Array.from({ length: K + 1 }, () => rng()),
      lop = rng.range(-0.12, 0.12);
    const pos = (u, r, o) => {
      const j = u >= K ? K - 1 : u | 0,
        fu = u - j,
        a = knots[j] + (knots[j + 1] - knots[j]) * fu;
      const z0 = tab(RZ, kn0[j] + (kn0[j + 1] - kn0[j]) * fu),
        ex = tab(EX, a),
        ez = tab(EZ, a),
        aw = tab(AW, a);
      const gz = r + aw * (0.45 * r * r + 0.55 * r * r * r - r);
      let k0 = 1;
      if (D.scal)
        k0 =
          1 +
          D.scal *
            r *
            r *
            (0.7 * Math.cos(fu * 6.2832 + 3.14) * (0.4 + LK[j] * (1 - fu) + LK[j + 1] * fu) * ss(1, 2.5, u) +
              2.6 * (noise(u * 0.8 + wph, 3, 2) - 0.5) -
              0.2) *
            ss(0.03, 0.15, a) *
            (1 - ss(0.7, 0.92, a));
      else if (stage)
        k0 = 1 - 0.07 * (LK[j] * (1 - fu) + LK[j + 1] * fu) * r * r * ss(1, 2.5, u) * (1 - ss(K - 1.5, K - 0.5, u));
      let x = ex * r * k0,
        z = z0 + (ez - z0) * gz * k0;
      if (!D.peltate) {
        const k = (1 - ss(0, D.sagittate ? 0.22 : 0.12, a)) * 4 * r * (1 - r);
        x -= sinus * k * 0.8;
        z -= sinus * k * 0.5;
        if (x < 0) x = 0;
      }
      o[0] = x;
      o[1] = z;
      return o;
    };
    const cuts = new Array(K + 1).fill(null);
    for (let j = 1; j < K; j++) {
      const t = knots[j],
        mid = j >= 2 && j <= K - 2;
      if (D.split === 1) {
        const env = (j === 1 ? 0.4 : 0.65 + 0.35 * ss(0.1, 0.3, t)) * (1 - 0.6 * ss(0.75, 0.95, t)),
          c = { a: 2, w: 0, h: [] };
        const hole = (h0, len, w) => {
          c.h.push([h0, h0 + len, w]);
          return h0 + len;
        };
        if (stage === 1 && mid) {
          if (rng() < 0.6 || j % 3 === 0) {
            c.a = rng.range(0.4, 0.58);
            c.w = rng.range(0.1, 0.15);
          } else {
            if (rng() < 0.6) hole(0.2, 0.22, 0.17);
          }
        } else if (stage >= 2) {
          const sp3 = stage > 2 ? 1 : 0;
          c.a = clamp((j === K - 1 ? 0.66 : mix(0.66, 0.32, env)) + rng.range(-0.18, 0.2) + lop * (t - 0.4), 0.2, 0.8);
          c.w = rng.range(0.07, 0.17) * (0.8 + 0.3 * env);
          c.fl = rng.range(-0.4, 0.7);
          if (j === K - 1 && rng() < 0.4) c.a = 2;
          if (mid && rng() < 0.95) {
            if (c.a < 0.3) c.a = 0.3 + rng() * 0.05;
            let e = rng.range(0.07, 0.14),
              room = c.a - rng.range(0.05, 0.09),
              left = room - e;
            if (rng() < 0.1 && j > 2 && j < K - 2) {
              c.a = 0.8;
              left = c.a - 0.06 - e;
            }
            if (left < 0.32 && c.a < 1) {
              c.a = Math.min(0.78, Math.max(c.a, e + 0.36 + rng.range(-0.08, 0.18)));
              left = c.a - 0.06 - e;
            }
            const nH =
              j === 2 || j === K - 2
                ? left > 0.36
                  ? 2
                  : 1
                : left > 0.44 && rng() < 0.3 + 0.4 * sp3
                  ? 3
                  : left > 0.3 && rng() < 0.9
                    ? 2
                    : 1;
            const br = 0.06,
              tot = Math.min(left, 0.52) - br * (nH - 1);
            let used = 0;
            if (nH === 1) hole(e + rng.range(0, 0.06), Math.min(0.26, left - 0.06), rng.range(0.15, 0.21));
            else
              for (let i = 0; i < nH; i++) {
                const last = i === nH - 1,
                  l = last ? Math.min(0.28, tot - used) : (tot / nH) * rng.range(0.65, 1.05);
                used += l;
                e = hole(e, l, clamp(l * rng.range(0.8, 1.1), 0.11, 0.22)) + br;
              }
          }
        }
        if (c.a < 1 || c.h.length) cuts[j] = c;
      } else if (D.split === 2) {
        const env = (0.65 + 0.35 * ss(0.0, 0.25, t)) * (1 - 0.45 * ss(0.7, 0.95, t));
        const depth = [0.35, 0.52, 0.62, 0.65][stage] * env + rng.range(-0.1, 0.1);
        cuts[j] = {
          a: 1 - depth,
          w: [0.1, 0.12, 0.13, 0.14][stage] * rng.range(0.6, 1.6),
          lob: rng.range(0.08, 0.16) * (0.4 + 0.6 * mat),
          ph: rng() * 6,
          nf: rng.range(1.2, 2.6),
          h: [],
        };
      }
    }
    const gap = (j, r) => {
      const c = cuts[j];
      if (!c) return 0;
      let g = 0;
      for (const h of c.h)
        if (r > h[0] && r < h[1]) {
          const q = (r - h[0]) / (h[1] - h[0]);
          const z = 2 * Math.pow(q, 0.85) - 1;
          g = h[2] * (1 - z * z) ** 0.55;
        }
      if (r > c.a) {
        const d = r - c.a,
          q = d / (1 - c.a),
          o = Math.min(1, d / 0.16),
          open = Math.sqrt(1 - (1 - o) * (1 - o));
        if (D.split === 2) {
          g = c.w * open * (0.8 + 0.9 * q * q) + c.lob * open * (0.5 + 0.5 * Math.sin(q * c.nf * 6.283 + c.ph)) * 0.9;
          const ee = clamp(1 - (1 - r) / Math.min(0.2, (1 - c.a) * 0.45));
          g = mix(g, 0.42, ee * ee);
        } else {
          g = c.w * open * (1.1 + ((c.fl || 0) - 0.3) * q);
          const e = clamp(1 - (1 - r) / Math.min(0.16, (1 - c.a) * 0.45));
          g = mix(g, 0.42, e * e * 0.8);
        }
      }
      return clamp(g, 0, 0.46);
    };
    const free0 = (j) => {
      const c = cuts[j];
      return c ? c.a : 9;
    };
    return { pos, cuts, gap, free0, sg: sd ? -1 : 1 };
  });
  return { D, K, sides, stage };
}
const _prev = F64(96),
  _mom = F64(96),
  RM = F64(9),
  TM = F64(9);
function chain(rest, n, load, g, ang, lat, B, out, nrm, damp) {
  for (let i = 0; i < n * 3; i++) out[i] = rest[i];
  const gx = g[0],
    gy = g[1],
    gz = g[2];
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < n * 3; i++) _prev[i] = out[i];
    let W = 0,
      Sx = 0,
      Sy = 0,
      Sz = 0;
    for (let i = n - 1; i >= 0; i--) {
      const o = i * 3,
        l = load[i];
      W += l;
      Sx += l * _prev[o];
      Sy += l * _prev[o + 1];
      Sz += l * _prev[o + 2];
      const ax = Sx - W * _prev[o],
        ay = Sy - W * _prev[o + 1],
        az = Sz - W * _prev[o + 2];
      _mom[o] = ay * gz - az * gy;
      _mom[o + 1] = az * gx - ax * gz;
      _mom[o + 2] = ax * gy - ay * gx;
    }
    let px = rest[0],
      py = rest[1],
      pz = rest[2],
      nx = 0,
      ny = 1,
      nz = 0;
    TM.fill(0);
    TM[0] = TM[4] = TM[8] = 1;
    nrm[0] = 0;
    nrm[1] = 1;
    nrm[2] = 0;
    for (let i = 0; i < n - 1; i++) {
      const o = i * 3;
      let dx = rest[o + 3] - rest[o],
        dy = rest[o + 4] - rest[o + 1],
        dz = rest[o + 5] - rest[o + 2];
      const ds = L3(dx, dy, dz) || 1e-6;
      dx /= ds;
      dy /= ds;
      dz /= ds;
      let tx = TM[0] * dx + TM[1] * dy + TM[2] * dz,
        ty = TM[3] * dx + TM[4] * dy + TM[5] * dz,
        tz = TM[6] * dx + TM[7] * dy + TM[8] * dz;
      nx = TM[1];
      ny = TM[4];
      nz = TM[7];
      let sx = ty * nz - tz * ny,
        sy = tz * nx - tx * nz,
        sz = tx * ny - ty * nx,
        sl = 1 / (L3(sx, sy, sz) || 1);
      sx *= sl;
      sy *= sl;
      sz *= sl;
      nx = sy * tz - sz * ty;
      ny = sz * tx - sx * tz;
      nz = sx * ty - sy * tx;
      const k = ds / B[i];
      let qx = _mom[o] * k,
        qy = _mom[o + 1] * k,
        qz = _mom[o + 2] * k;
      const qn = (qx * nx + qy * ny + qz * nz) * damp,
        qt = qx * tx + qy * ty + qz * tz;
      qx -= qn * nx + qt * tx;
      qy -= qn * ny + qt * ty;
      qz -= qn * nz + qt * tz;
      let ql = L3(qx, qy, qz);
      if (ql > 0.4) {
        ql = 0.4 / ql;
        qx *= ql;
        qy *= ql;
        qz *= ql;
      }
      const a = ang[i],
        b = lat ? lat[i] : 0;
      qx += sx * a + nx * b;
      qy += sy * a + ny * b;
      qz += sz * a + nz * b;
      ql = L3(qx, qy, qz);
      if (ql > 1e-9) {
        const ux = qx / ql,
          uy = qy / ql,
          uz = qz / ql,
          c = Math.cos(ql),
          s = Math.sin(ql),
          t = 1 - c,
          X = t * ux,
          Y = t * uy;
        RM[0] = X * ux + c;
        RM[1] = X * uy - s * uz;
        RM[2] = X * uz + s * uy;
        RM[3] = X * uy + s * uz;
        RM[4] = Y * uy + c;
        RM[5] = Y * uz - s * ux;
        RM[6] = X * uz - s * uy;
        RM[7] = Y * uz + s * ux;
        RM[8] = t * uz * uz + c;
        for (let k = 0; k < 3; k++) {
          const a = TM[k],
            b = TM[k + 3],
            e = TM[k + 6];
          for (let j = 0; j < 9; j += 3) TM[j + k] = RM[j] * a + RM[j + 1] * b + RM[j + 2] * e;
        }
        tx = TM[0] * dx + TM[1] * dy + TM[2] * dz;
        ty = TM[3] * dx + TM[4] * dy + TM[5] * dz;
        tz = TM[6] * dx + TM[7] * dy + TM[8] * dz;
      }
      px += tx * ds;
      py += ty * ds;
      pz += tz * ds;
      out[o + 3] = px;
      out[o + 4] = py;
      out[o + 5] = pz;
      nrm[o + 3] = TM[1];
      nrm[o + 4] = TM[4];
      nrm[o + 5] = TM[7];
    }
    if (it < 2) {
      const w = it ? 0.5 : 0.6;
      for (let i = 0; i < n * 3; i++) out[i] = w * out[i] + (1 - w) * _prev[i];
    }
  }
}
const C = 4,
  M = 10,
  NM = 12;
function solveBlade(sp, stage, el, seed) {
  const rng = makeRng(seed),
    P = pattern(sp, stage, rng),
    D = P.D,
    K = P.K,
    old = stage / 3;
  const roll = rng.range(-0.14, 0.14),
    g = [Math.cos(el) * Math.sin(roll), -Math.cos(el) * Math.cos(roll), -Math.sin(el)];
  const soft = [0.8, 0.9, 1.05, 1.15][stage] * rng.range(0.88, 1.12);
  const per = K * (C + 1) * (M + 1),
    N = per * 2,
    H = C / 2;
  const id = (sd, s, c, i) => sd * per + (s * (C + 1) + c) * (M + 1) + i;
  const rest = F64(N * 3),
    X = F64(N * 3),
    o2 = [0, 0],
    area = F64(N);
  for (let sd = 0; sd < 2; sd++) {
    const S = P.sides[sd];
    for (let s = 0; s < K; s++)
      for (let i = 0; i <= M; i++) {
        const r = i / M,
          g0 = r > S.free0(s) ? S.gap(s, r) : 0,
          g1 = r > S.free0(s + 1) ? S.gap(s + 1, r) : 0;
        for (let c = 0; c <= C; c++) {
          const v = id(sd, s, c, i);
          S.pos(s + g0 + ((1 - g0 - g1) * c) / C, r, o2);
          rest[v * 3] = o2[0] * S.sg;
          rest[v * 3 + 2] = o2[1];
        }
      }
  }
  for (let sd = 0; sd < 2; sd++)
    for (let s = 0; s < K; s++)
      for (let i = 0; i < M; i++)
        for (let c = 0; c < C; c++) {
          const a = id(sd, s, c, i),
            b = a + M + 1,
            d = a + 1,
            e = b + 1;
          const ux = rest[e * 3] - rest[a * 3],
            uz = rest[e * 3 + 2] - rest[a * 3 + 2],
            vx = rest[b * 3] - rest[d * 3],
            vz = rest[b * 3 + 2] - rest[d * 3 + 2];
          const q = Math.abs(ux * vz - uz * vx) * 0.125;
          area[a] += q;
          area[b] += q;
          area[d] += q;
          area[e] += q;
        }
  const mid = F64(3 * NM + 3),
    midO = F64(3 * NM + 3),
    midN = F64(3 * NM + 3),
    ml = F64(NM + 1),
    ma = F64(NM + 1),
    mlat = F64(NM + 1),
    mb = F64(NM + 1);
  const midTot = (sp === 'colocasia' ? mix(0.15, -0.25, old) : D.midK * mix(0.6, 1.2, old)) * rng.range(0.75, 1.25),
    side = rng.range(-0.28, 0.28),
    ph = rng() * 9;
  for (let i = 0; i <= NM; i++) {
    const t = i / NM;
    mid[i * 3 + 2] = t;
    ma[i] = (midTot / NM) * (0.4 + 1.05 * t * t + 0.25 * t) + (noise(t * 2 + ph, 1.3, 5) - 0.5) * 0.03;
    mlat[i] = (side / NM) * (0.5 + t);
    mb[i] = 0.2 * (1 - 0.92 * Math.pow(t, 0.8));
  }
  for (let v = 0; v < N; v++) {
    const z = rest[v * 3 + 2];
    if (z > 0) ml[Math.min(NM, Math.round(z * NM))] += area[v] * D.midG * soft * 0.6;
  }
  chain(mid, NM + 1, ml, g, ma, mlat, mb, midO, midN, 0.6);
  const twist = rng.range(-0.4, 0.4);
  const FR = F64((NM + 1) * 12);
  for (let i = 0; i <= NM; i++) {
    const a = Math.max(0, i - 1) * 3,
      b = Math.min(NM, i + 1) * 3,
      o = i * 3,
      z = i / NM;
    let tx = midO[b] - midO[a],
      ty = midO[b + 1] - midO[a + 1],
      tz = midO[b + 2] - midO[a + 2],
      l = Math.hypot(tx, ty, tz);
    tx /= l;
    ty /= l;
    tz /= l;
    let nx = midN[o],
      ny = midN[o + 1],
      nz = midN[o + 2];
    const d = nx * tx + ny * ty + nz * tz;
    nx -= d * tx;
    ny -= d * ty;
    nz -= d * tz;
    l = Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    const sx = ny * tz - nz * ty,
      sy = nz * tx - nx * tz,
      sz = nx * ty - ny * tx,
      an = twist * z * z,
      c = Math.cos(an),
      s = Math.sin(an);
    midN[o] = nx * c - sx * s;
    midN[o + 1] = ny * c - sy * s;
    midN[o + 2] = nz * c - sz * s;
    FR.set(
      [
        midO[o],
        midO[o + 1],
        midO[o + 2],
        sx * c + nx * s,
        sy * c + ny * s,
        sz * c + nz * s,
        midN[o],
        midN[o + 1],
        midN[o + 2],
        tx,
        ty,
        tz,
      ],
      i * 12,
    );
  }
  const fr = F64(12),
    frameAt = (z) => {
      const x = clamp(z) * NM,
        i = Math.min(NM - 1, x | 0),
        t = x - i;
      for (let k = 0; k < 12; k++) fr[k] = FR[i * 12 + k] + (FR[i * 12 + 12 + k] - FR[i * 12 + k]) * t;
      return fr;
    };
  const cd = F64(3),
    carry = (x, z) => carryAt(FR, x, z, cd);
  const n = M + 1,
    cr = F64(n * 3),
    co = F64(n * 3),
    cn = F64(n * 3),
    cl = F64(n),
    ca = F64(n),
    cb = F64(n),
    cla = F64(n);
  const ribTot = D.ribK * mix(0.7, 1.25, old) * rng.range(0.8, 1.2),
    vee = D.ribV * mix(1.3, 0.75, old) * rng.range(0.75, 1.25),
    rollK = D.roll * rng.range(0.6, 1.4);
  let avgA = 0;
  for (let v = 0; v < N; v++) avgA += area[v];
  avgA /= 2 * K * n;
  const tgt = F64(N * 3),
    indK = D.ind || 0,
    gl = [0, 0, 0];
  for (let sd = 0; sd < 2; sd++) {
    const S = P.sides[sd],
      sideK = D.split ? rng.range(0.7, 1.3) : rng.range(0.75, 1.25),
      ph2 = rng() * 20;
    const ribs = new Array(2 * K + 1);
    for (let h = 0; h <= 2 * K; h++) {
      if (!(h & 1) && h > 0 && h < 2 * K) continue;
      const centre = h & 1,
        s = Math.min(K - 1, h >> 1),
        c = centre ? H : h === 2 * K ? C : 0,
        t = h / (2 * K),
        v0 = id(sd, s, c, 0);
      for (let i = 0; i <= M; i++) {
        cr[i * 3] = rest[(v0 + i) * 3];
        cr[i * 3 + 2] = rest[(v0 + i) * 3 + 2];
      }
      frameAt(cr[2]);
      const stiffK = D.split
        ? 0.6 + 2 * (cr[M * 3] ** 2 + (cr[M * 3 + 2] - cr[2]) ** 2)
        : 0.5 + 3 * (cr[M * 3] ** 2 + (cr[M * 3 + 2] - cr[2]) ** 2);
      if (h === 2 * K) {
        ribs[h] = F64(n * 3);
        continue;
      }
      const freeA = centre ? Math.max(S.free0(s), S.free0(s + 1)) : 9,
        freeB = centre ? Math.min(S.free0(s), S.free0(s + 1)) : 9;
      const seamF = D.peltate ? ss(0, 0.3, t) : 1,
        w1 =
          (D.peltate
            ? (noise(t * 3 + ph2, 3.1, 7) - 0.5) * 1.2 + 0.4 * Math.sin(t * 15 + ph2)
            : noise(t * 2.2 + ph2, 3.1, 7) - 0.5) *
          seamF *
          D.wave;
      const ind = rng.range(-1, 1) * indK,
        endFade = 1 - ss(0.72, 1.0, t),
        kk = mix(ribTot, ribTot * sideK + w1 * (0.7 + 0.5 * old), seamF) / M;
      const vv = vee * endFade * mix(1, 0.6 + 0.4 * sideK, seamF);
      for (let i = 0; i <= M; i++) {
        const r = i / M;
        const freed = ss(freeB, freeB + 0.25, r) * (0.6 + 0.4 * ss(freeA, freeA + 0.25, r));
        cl[i] =
          endFade * avgA * Math.sin(Math.PI * (0.15 + 0.6 * r)) * D.ribG * soft * 0.4 * (1 + freed * (0.4 + ind * 0.6));
        ca[i] =
          (i < 4 ? vv * [0.3, 0.3, 0.25, 0.15][i] : 0) +
          endFade *
            (kk * (D.split === 1 ? 0.15 + 4.4 * r ** 3 : D.split ? 0.25 + 3 * r * r : 0.4 + 1.2 * r) +
              seamF * rollK * Math.max(0, r - 0.5) * 0.5 * 0.8 +
              freed * ind * 0.06 * soft);
        cla[i] = -S.sg * (D.split === 1 ? 0.008 : 0.006) * (ind + 0.4 * indK) * freed;
        cb[i] = 0.0045 * Math.max(0.1, 1 - 0.9 * r) * (1.3 - 0.4 * freed) * stiffK;
      }
      for (let a = 0; a < 3; a++) gl[a] = g[0] * fr[3 + a * 3] + g[1] * fr[4 + a * 3] + g[2] * fr[5 + a * 3];
      chain(cr, n, cl, gl, ca, indK ? cla : null, cb, co, cn, 0.9);
      const d = F64(n * 3);
      for (let i = 0; i <= M; i++) {
        const dx = co[i * 3] - cr[i * 3],
          dy = co[i * 3 + 1],
          dz = co[i * 3 + 2] - cr[i * 3 + 2],
          z = Math.max(cr[2], cr[i * 3 + 2]);
        frameAt(mix(cr[2], z, 0.7));
        for (let k = 0; k < 3; k++) d[i * 3 + k] = fr[3 + k] * dx + fr[6 + k] * dy + fr[9 + k] * dz;
      }
      ribs[h] = d;
    }
    for (let h = 2; h < 2 * K; h += 2) {
      const d = F64(n * 3),
        a = ribs[h - 1],
        c = ribs[h + 1];
      for (let q = 0; q < n * 3; q++) d[q] = 0.5 * (a[q] + c[q]);
      ribs[h] = d;
    }
    const its = D.split ? 6 : 14;
    for (let it = 0; it < its; it++)
      for (let h = 1; h < 2 * K; h++) {
        const a = ribs[h - 1],
          b = ribs[h],
          c = ribs[h + 1],
          j = h >> 1,
          fa = h & 1 ? Math.min(S.free0(j), S.free0(j + 1)) : S.free0(j);
        for (let i = 1; i <= M; i++) {
          if (i / M > fa) break;
          const w = D.split ? 0.5 : 0.6 - (0.3 * i) / M;
          for (let k = 0; k < 3; k++) {
            const q = i * 3 + k;
            b[q] += w * (0.5 * (a[q] + c[q]) - b[q]);
          }
        }
      }
    for (let s = 0; s < K; s++) {
      const cen = ribs[2 * s + 1],
        tw = rng.range(-1, 1) * 0.045 * indK;
      for (let c = 0; c <= C; c++) {
        const h0 = 2 * s + (c < H ? 0 : 1),
          t = (c - (c < H ? 0 : H)) / H,
          A = ribs[h0],
          Bq = ribs[h0 + 1],
          fa = S.free0(c < H ? s : s + 1);
        for (let i = 0; i <= M; i++) {
          const v = id(sd, s, c, i) * 3,
            o = id(sd, s, H, i) * 3,
            r = i / M,
            q = i * 3,
            own = fa < 2 ? ss(fa, fa + 0.3, r) : 0;
          carry(rest[v], rest[v + 2]);
          const pin = mix(1, Math.min(1, Math.abs(rest[v]) * 12), ss(K - 2, K - 0.5, s + c / C));
          for (let k = 0; k < 3; k++)
            tgt[v + k] =
              rest[v + k] + cd[k] + pin * ((A[q + k] + (Bq[q + k] - A[q + k]) * t) * (1 - own) + cen[q + k] * own);
          if (own)
            tgt[v + 1] +=
              ((tw * own * (c - H)) / H) *
              Math.min(1, Math.abs(rest[v] - rest[o]) * 10 + Math.abs(rest[v + 2] - rest[o + 2]) * 10);
        }
      }
    }
  }
  if (D.peltate)
    for (let i = 3; i <= M * 3; i += 3) {
      const b = id(1, 0, 0, 0) * 3 + i;
      for (let k = 0; k < 3; k++) {
        const mid_ = k ? 0.5 * (tgt[i + k] + tgt[b + k]) : 0,
          d0 = mid_ - tgt[i + k],
          d1 = mid_ - tgt[b + k];
        for (let q = 0; q < 3 * (C + 1); q++) {
          const w = 1 - ss(0, 3, ((q / (C + 1)) | 0) + (q % (C + 1)) / C),
            o = q * (M + 1) * 3 + i + k;
          tgt[o] += d0 * w;
          tgt[o + per * 3] += d1 * w;
        }
      }
    }
  X.set(tgt);
  relax(P, X, tgt, rest, id, g, rng, soft);
  if (!D.split || (D.split === 1 && !stage)) {
    const src = [];
    for (let v = 0; v < N; v += M + 1)
      for (let i = 2; i <= M; i += 2) {
        if (((v / (M + 1)) % (C + 1)) % 2 || (v / (M + 1)) % (C + 1) === C) continue;
        const o = (v + i) * 3;
        carry(rest[o], rest[o + 2]);
        src.push(rest[o], rest[o + 2], X[o] - rest[o] - cd[0], X[o + 1] - cd[1], X[o + 2] - rest[o + 2] - cd[2]);
      }
    for (let v = 0; v < N; v++) {
      const r = (v % (M + 1)) / M,
        o = v * 3,
        x = rest[o],
        z = rest[o + 2];
      if (!r) continue;
      carry(x, z);
      let W = 0,
        a = 0,
        b = 0,
        e = 0;
      for (let j = 0; j < src.length; j += 5) {
        const d = 1 - ((src[j] - x) ** 2 + (src[j + 1] - z) ** 2) / 0.07;
        if (d <= 0) continue;
        const w = d * d * d;
        W += w;
        a += w * src[j + 2];
        b += w * src[j + 3];
        e += w * src[j + 4];
      }
      const k = ((1 - (1 - r) ** 3) * Math.min(1.15, (Math.abs(x) + Math.max(0, 0.05 - z) * 1.5 + 0.03) * 6)) / W;
      X[o] = x + cd[0] + a * k + 0.15 * (X[o] - x - cd[0]);
      X[o + 1] = cd[1] + b * k + 0.15 * (X[o + 1] - cd[1]);
      X[o + 2] = z + cd[2] + e * k + 0.15 * (X[o + 2] - z - cd[2]);
    }
  }
  const Nn = F64(N * 3);
  normalsOf(X, K, Nn);
  for (let sd = 0; sd < 2; sd++)
    for (let s = 0; s < K - 1; s++)
      for (let i = 0; i <= M; i++) {
        const a = id(sd, s, C, i) * 3,
          b = id(sd, s + 1, 0, i) * 3;
        if (Math.abs(X[a] - X[b]) + Math.abs(X[a + 1] - X[b + 1]) + Math.abs(X[a + 2] - X[b + 2]) < 1e-7)
          avgN(Nn, a, b);
      }
  for (let i = 0; i <= M; i++) {
    avgN(Nn, id(0, K - 1, C, i) * 3, id(1, K - 1, C, i) * 3);
    if (D.peltate) avgN(Nn, i * 3, id(1, 0, 0, i) * 3);
  }
  const Dsp = new Float32Array(N * 3);
  for (let v = 0; v < N; v++) {
    carry(rest[v * 3], rest[v * 3 + 2]);
    for (let k = 0; k < 3; k++) Dsp[v * 3 + k] = X[v * 3 + k] - rest[v * 3 + k] - cd[k];
  }
  const spine = [];
  for (let j = 0; j <= NM; j++) {
    spine.push([midO[j * 3], midO[j * 3 + 1], midO[j * 3 + 2]]);
  }
  return { P, K, Dsp, Nrm: Float32Array.from(Nn), spine, FR, per, lods: new Map() };
}
function carryAt(FR, x, z, o) {
  const zz = z < 0 ? 0 : z > 1 ? 1 : z,
    e = z - zz,
    u = zz * NM,
    i = u >= NM ? NM - 1 : u | 0,
    t = u - i,
    a = i * 12;
  for (let k = 0; k < 3; k++) {
    const j = a + k,
      p0 = FR[j] + FR[j + 3] * x + FR[j + 9] * e,
      p1 = FR[j + 12] + FR[j + 15] * x + FR[j + 21] * e;
    o[k] = p0 + (p1 - p0) * t;
  }
  o[0] -= x;
  o[2] -= z;
  return o;
}
function avgN(Nn, a, b) {
  const x = Nn[a] + Nn[b],
    y = Nn[a + 1] + Nn[b + 1],
    z = Nn[a + 2] + Nn[b + 2],
    l = L3(x, y, z) || 1;
  Nn[a] = Nn[b] = x / l;
  Nn[a + 1] = Nn[b + 1] = y / l;
  Nn[a + 2] = Nn[b + 2] = z / l;
}
function normalsOf(X, K, Nn) {
  Nn.fill(0);
  const R = M + 1;
  for (let sd = 0; sd < 2; sd++)
    for (let s = 0; s < K; s++)
      for (let c = 0; c < C; c++)
        for (let i = 0; i < M; i++) {
          const a = (((sd * K + s) * (C + 1) + c) * R + i) * 3,
            b = a + R * 3,
            d = a + 3,
            e = b + 3,
            sg = sd ? -1 : 1;
          const ux = X[e] - X[a],
            uy = X[e + 1] - X[a + 1],
            uz = X[e + 2] - X[a + 2],
            vx = X[b] - X[d],
            vy = X[b + 1] - X[d + 1],
            vz = X[b + 2] - X[d + 2];
          const nx = sg * (vy * uz - vz * uy),
            ny = sg * (vz * ux - vx * uz),
            nz = sg * (vx * uy - vy * ux);
          for (let k = 0; k < 4; k++) {
            const v = [a, b, d, e][k];
            Nn[v] += nx;
            Nn[v + 1] += ny;
            Nn[v + 2] += nz;
          }
        }
  for (let i = 0; i < Nn.length; i += 3) {
    let l = L3(Nn[i], Nn[i + 1], Nn[i + 2]);
    if (l < 1e-12) l = Nn[i + 1] = 1;
    for (let k = 0; k < 3; k++) Nn[i + k] /= l;
  }
}

function relax(P, X, tgt, rest, id, g, rng, soft) {
  const { D, K } = P,
    N = X.length / 3,
    old = P.stage / 3,
    H = C / 2;
  const rep = new Int32Array(N);
  for (let i = 0; i < N; i++) rep[i] = i;
  const find = (i) => {
    while (rep[i] !== i) {
      rep[i] = rep[rep[i]];
      i = rep[i];
    }
    return i;
  };
  const same = (a, b) => Math.abs(rest[a * 3] - rest[b * 3]) + Math.abs(rest[a * 3 + 2] - rest[b * 3 + 2]) < 1e-6;
  const CA = [],
    CB = [],
    CL = [];
  const contact = (a, b) => {
    CA.push(a);
    CB.push(b);
    CL.push(Math.min(0.02, 0.6 * Math.hypot(rest[b * 3] - rest[a * 3], rest[b * 3 + 2] - rest[a * 3 + 2]) + 0.004));
  };
  for (let sd = 0; sd < 2; sd++)
    for (let s = 0; s < K - 1; s++)
      for (let i = 0; i <= M; i++) {
        const a = id(sd, s, C, i),
          b = id(sd, s + 1, 0, i);
        if (same(a, b)) rep[find(b)] = find(a);
        else contact(a, b);
      }
  for (let i = 1; i <= M; i++) {
    const a = i,
      b = id(1, 0, 0, i);
    if (D.peltate) rep[find(b)] = find(a);
    else contact(a, b);
    rep[find(id(1, K - 1, C, i))] = find(id(0, K - 1, C, i));
  }
  for (let i = 0; i < N; i++) {
    const w = (rep[i] = find(i));
    if (w !== i) for (let k = 0; k < 3; k++) tgt[i * 3 + k] = tgt[w * 3 + k];
  }
  const hold = F64(N),
    whole = !D.split;
  for (let sd = 0; sd < 2; sd++)
    for (let s = 0; s < K; s++)
      for (let c = 0; c <= C; c++)
        for (let i = 0; i <= M; i++) {
          const v = rep[id(sd, s, c, i)],
            r = i / M;
          let h = c === H ? mix(0.6, 0.15, r) : mix(0.35, whole ? 0.08 : 0.05, r);
          if (s === K - 1) h = Math.max(h, 0.3 + (0.6 * c) / C);
          else if (s === K - 2) h += (0.25 * c) / C;
          if (D.peltate && s < 2) h = Math.max(h, 0.3 * (1 - (s + c / C) / 2));
          hold[v] = i === 0 || (s === K - 1 && c === C) || hold[v] > 5 ? 9 : Math.max(hold[v], Math.min(h, 0.9));
        }
  const growK = D.grow * mix(0.6, 1.2, old) * rng.range(0.85, 1.2),
    ph = rng() * 50;
  const Nn = F64(N * 3);
  normalsOf(X, K, Nn);
  const free = [],
    dup = [];
  for (let v = 0; v < N; v++) {
    if (rep[v] !== v) {
      dup.push(v);
      continue;
    }
    if (hold[v] > 5) continue;
    free.push(v);
    const col = (v / (M + 1)) | 0,
      i = v % (M + 1),
      r = i / M,
      strip = (col / (C + 1)) | 0,
      sd = strip >= K ? 1 : 0,
      c = col % (C + 1),
      u = (strip % K) + c / C;
    const w =
      (noise(u * D.gf + ph, sd * 7 + r, 3) - 0.5) *
      0.045 *
      r *
      r *
      (1 - ss(K - 2.5, K - 0.5, u)) *
      (D.peltate ? ss(0, 2, u) : 1);
    for (let k = 0; k < 3; k++) X[v * 3 + k] += Nn[v * 3 + k] * w;
  }
  const sync = () => {
    for (let q = 0; q < dup.length; q++) {
      const v = dup[q],
        w = rep[v] * 3,
        o = v * 3;
      X[o] = X[w];
      X[o + 1] = X[w + 1];
      X[o + 2] = X[w + 2];
    }
  };
  sync();
  const wt = (v) => (hold[v] > 5 ? 0 : 1 - hold[v] * 0.8);
  let E = 0;
  const cap = N * 4,
    EA = new Int32Array(cap),
    EB = new Int32Array(cap),
    EL = F64(cap),
    EK = F64(cap),
    EW = F64(cap);
  const dist = (a, b) => L3(tgt[(a *= 3)] - tgt[(b *= 3)], tgt[a + 1] - tgt[b + 1], tgt[a + 2] - tgt[b + 2]);
  const edge = (a, b, gr, k) => {
    a = rep[a];
    b = rep[b];
    const wa = wt(a),
      wb = wt(b);
    if (a === b || wa + wb === 0) return;
    const l0 = dist(a, b);
    if (l0 < 2e-3) return;
    EA[E] = a * 3;
    EB[E] = b * 3;
    EL[E] = l0 * (1 + gr);
    EK[E] = k;
    EW[E] = wa / (wa + wb);
    E++;
  };
  let NB = 0;
  const BA = new Int32Array(N * 3),
    BB = new Int32Array(N * 3),
    BCc = new Int32Array(N * 3),
    BO = F64(N * 3),
    BK = F64(N * 3);
  const bend = (a, b, c, off, k) => {
    a = rep[a];
    b = rep[b];
    c = rep[c];
    if (a === b || b === c || a === c) return;
    a *= 3;
    b *= 3;
    c *= 3;
    let d0 = 0;
    for (let q = 0; q < 3; q++) d0 += (tgt[b + q] - 0.5 * (tgt[a + q] + tgt[c + q])) * Nn[b + q];
    BA[NB] = a;
    BB[NB] = b;
    BCc[NB] = c;
    BO[NB] = d0 + off;
    BK[NB] = k;
    NB++;
  };
  const quilt = D.quilt * rng.range(0.8, 1.25);
  for (let sd = 0; sd < 2; sd++) {
    const S = P.sides[sd];
    for (let s = 0; s < K; s++) {
      const gn = 0.6 + 0.8 * noise(s * 0.4 + ph, sd * 5 + 2, 11),
        tp = 1 - ss(K - 2.5, K, s);
      for (let i = 0; i <= M; i++) {
        const r = i / M,
          v0 = id(sd, s, 0, i),
          gr = growK * gn * tp * (r * r * 1.4 - 0.2 * (1 - r)),
          R = M + 1;
        for (let c = 0; c < C; c++) {
          const v = v0 + c * R;
          if (i) edge(v, v + R, gr, 0.8);
          if (i < M) {
            const k = (c + i) & 1;
            edge(v + 1 - k, v + R + k, 0.5 * gr, 0.5);
          }
        }
        if (!i) continue;
        const q = quilt * Math.sin(Math.PI * Math.min(1, r * 1.1)) * Math.min(1, dist(v0, v0 + C * R) * 6);
        for (let c = 1; c < C; c++)
          bend(v0 + (c - 1) * R, v0 + c * R, v0 + (c + 1) * R, (c === H ? -0.8 : 0.2) * q, 0.3);
        bend(v0, v0 + H * R, v0 + C * R, -0.8 * q, 0.25);
        if (s < K - 1 && rep[id(sd, s + 1, 0, i)] === rep[v0 + C * R]) {
          bend(v0 + H * R, v0 + C * R, id(sd, s + 1, H, i), 0.6 * q, 0.3);
          if (s < K - 2 && r < S.free0(s + 2))
            bend(v0 + H * R, id(sd, s + 1, H, i), id(sd, s + 2, H, i), 0, whole ? 0.35 : 0.25);
        }
      }
      for (let c = 0; c <= C; c++) {
        const fa = c === 0 ? S.free0(s) : c === C ? S.free0(s + 1) : 9;
        if (c === 0 && s > 0 && !D.split) continue;
        for (let i = 0; i < M; i++) {
          const v = id(sd, s, c, i);
          edge(v, v + 1, i / M > fa ? growK * 0.7 : 0, c === H ? 1 : 0.8);
          if (i) bend(v - 1, v, v + 1, 0, c === H ? 0.5 : 0.25);
        }
      }
    }
  }
  const grav = 0.001 * soft,
    nf = free.length,
    FV = Int32Array.from(free),
    FH = Float64Array.from(free, (v) => hold[v] * 0.5);
  const isF = new Uint8Array(N);
  for (const v of free) isF[v] = 1;
  for (let it = 0; it < 8; it++) {
    for (let f = 0; f < nf; f++) {
      const o = FV[f] * 3,
        h = FH[f],
        gw = grav * (1 - 2 * h);
      X[o] += g[0] * gw + (tgt[o] - X[o]) * h;
      X[o + 1] += g[1] * gw + (tgt[o + 1] - X[o + 1]) * h;
      X[o + 2] += g[2] * gw + (tgt[o + 2] - X[o + 2]) * h;
    }
    for (let e = 0; e < E; e++) {
      const a = EA[e],
        b = EB[e],
        w = EW[e],
        dx = X[b] - X[a],
        dy = X[b + 1] - X[a + 1],
        dz = X[b + 2] - X[a + 2];
      const l = L3(dx, dy, dz) || 1e-9,
        f = ((l - EL[e]) / l) * EK[e],
        fa = f * w,
        fb = f - fa;
      X[a] += dx * fa;
      X[a + 1] += dy * fa;
      X[a + 2] += dz * fa;
      X[b] -= dx * fb;
      X[b + 1] -= dy * fb;
      X[b + 2] -= dz * fb;
    }
    if (it === 4) {
      sync();
      normalsOf(X, K, Nn);
    }
    for (let e = 0; e < NB; e++) {
      const a = BA[e],
        b = BB[e],
        c = BCc[e],
        nx = Nn[b],
        ny = Nn[b + 1],
        nz = Nn[b + 2];
      const d =
        ((0.5 * (X[a] + X[c]) - X[b]) * nx +
          (0.5 * (X[a + 1] + X[c + 1]) - X[b + 1]) * ny +
          (0.5 * (X[a + 2] + X[c + 2]) - X[b + 2]) * nz +
          BO[e]) *
        BK[e];
      const mb = d * 0.6 * isF[b / 3],
        ma_ = d * 0.2 * isF[a / 3],
        mc = d * 0.2 * isF[c / 3];
      X[b] += nx * mb;
      X[b + 1] += ny * mb;
      X[b + 2] += nz * mb;
      X[a] -= nx * ma_;
      X[a + 1] -= ny * ma_;
      X[a + 2] -= nz * ma_;
      X[c] -= nx * mc;
      X[c + 1] -= ny * mc;
      X[c + 2] -= nz * mc;
    }
    for (let q = 0; q < CA.length; q++) {
      const a = CA[q] * 3,
        b = CB[q] * 3;
      if (!isF[CA[q]] || !isF[CB[q]]) continue;
      const dx = X[b] - X[a],
        dy = X[b + 1] - X[a + 1],
        dz = X[b + 2] - X[a + 2],
        l = L3(dx, dy, dz),
        l0 = CL[q];
      if (l >= l0) continue;
      const f = (l0 - l) * 0.5,
        ux = l > 1e-5 ? dx / l : Nn[a],
        uy = l > 1e-5 ? dy / l : Nn[a + 1],
        uz = l > 1e-5 ? dz / l : Nn[a + 2];
      X[a] -= ux * f;
      X[a + 1] -= uy * f;
      X[a + 2] -= uz * f;
      X[b] += ux * f;
      X[b + 1] += uy * f;
      X[b + 2] += uz * f;
    }
  }
  sync();
}
const ELEV = {
  monstera: [-0.05, -0.5, -1.0],
  alocasia: [0.75, 0.3, -0.2],
  colocasia: [-0.35, -0.8, -1.25],
  philodendron: [0.35, -0.2, -0.8],
};
const LOOK = {
  monstera: { col: [0.026, 0.057, 0.022], tr: 0.43 },
  alocasia: { col: [0.03, 0.062, 0.019], tr: 0.44 },
  colocasia: { col: [0.026, 0.056, 0.033], tr: 0.46 },
  philodendron: { col: [0.03, 0.063, 0.022], tr: 0.42 },
};
const cache = new Map();
function bladeShape(sp, stage, el, lod = 1, alt = 0) {
  const E = ELEV[sp];
  let o = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(E[i] - el) < Math.abs(E[o] - el)) o = i;
  const low = lod < 0.4,
    cutty = sp === 'monstera' || sp === 'philodendron';
  if (low) {
    stage = cutty && stage === 0 ? 0 : 2;
    o = 1;
  } else if (lod < 0.65 && !(cutty && stage < 2)) {
    stage = alt ? 3 : 2;
    if (o === 0) o = 1;
  }
  const v = low || (lod < 0.65 && stage === 3) ? 0 : alt;
  const key = sp + stage + o + v;
  let b = cache.get(key);
  if (b) return b;
  const seed = sp.length * 977 + sp.charCodeAt(0) * 31 + stage * 7 + o * 101 + v * 313;
  b = solveBlade(sp, stage, E[o], seed);
  b.seed = seed;
  b.el = E[o];
  cache.set(key, b);
  return b;
}
function crom(A, base, fi, out) {
  const i = fi >= M ? M - 1 : fi | 0,
    t = fi - i,
    i0 = (base + (i > 0 ? i - 1 : 0)) * 3,
    i1 = (base + i) * 3,
    i2 = i1 + 3,
    i3 = (base + (i < M - 1 ? i + 2 : M)) * 3;
  const t2 = t * t,
    t3 = t2 * t,
    w0 = -0.5 * t3 + t2 - 0.5 * t,
    w1 = 1.5 * t3 - 2.5 * t2 + 1,
    w2 = -1.5 * t3 + 2 * t2 + 0.5 * t,
    w3 = 0.5 * t3 - 0.5 * t2;
  out[0] = A[i0] * w0 + A[i1] * w1 + A[i2] * w2 + A[i3] * w3;
  out[1] = A[i0 + 1] * w0 + A[i1 + 1] * w1 + A[i2 + 1] * w2 + A[i3 + 1] * w3;
  out[2] = A[i0 + 2] * w0 + A[i1 + 2] * w1 + A[i2 + 2] * w2 + A[i3 + 2] * w3;
}
function features(c, split, lvl) {
  const f = [];
  if (!c || !lvl) return f;
  const hi = lvl > 1;
  if (lvl < 1) {
    if (split === 1) for (const h of c.h.slice(-1)) f.push(h[0], mix(h[0], h[1], 0.3), mix(h[0], h[1], 0.7), h[1]);
    if (c.a < 1) f.push(c.a, c.a + 0.05, 0.93);
    return f;
  }
  for (const h of c.h) {
    const n = (hi ? 4 : 3) + (h[1] - h[0] > 0.15) * (hi ? 2 : 1);
    for (let i = 0; i <= n; i++) f.push(mix(h[0], h[1], hi ? 0.5 - 0.5 * Math.cos((Math.PI * i) / n) : i / n));
  }
  if (c.a < 1) {
    const L = 1 - c.a,
      R = Math.min(split === 2 ? 0.2 : 0.16, L * 0.45);
    for (const d of hi ? [0, 0.015, 0.05, 0.11] : [0, 0.025, 0.08]) if (d < L * 0.5) f.push(c.a + d);
    if (split === 2) for (let r = c.a + 0.13; r < 1 - R; r += hi ? 0.06 : 0.11) f.push(r);
    for (const e of hi ? [0, 0.5, 0.8, 0.95] : [0.2, 0.75]) f.push(1 - R * (1 - e));
  }
  return f;
}
const snap = (r) => Math.round(clamp(r) * 512) / 512;
function merge(G, f) {
  if (!f.length) return G;
  const F = [],
    o = f.map(snap).sort((x, y) => x - y);
  for (const r of o) if (r > 0.01 && r < 0.994 && (!F.length || r - F[F.length - 1] > 0.006)) F.push(r);
  return [...F, ...G.filter((g) => g === 0 || g === 1 || F.every((r) => Math.abs(r - g) > 0.02))].sort((x, y) => x - y);
}
function tessellate(b, budget) {
  const lvlKey = Math.round(Math.log(budget) * 6);
  let T = b.lods.get('b' + lvlKey);
  if (T) return T;
  const want = Math.exp(lvlKey / 6);
  T = build(b, want);
  const got = T.idx.length / 3;
  if (Math.abs(got / want - 1) > 0.15) T = build(b, want * clamp(want / got, 0.6, 1.4));
  b.lods.set('b' + lvlKey, T);
  return T;
}
const COLS = [
  [0, 1],
  [0, 0.5, 1],
  [0, 1 / 3, 2 / 3, 1],
  [0, 0.25, 0.5, 0.75, 1],
  [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1],
  [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
];
function build(b, budget) {
  const { P, K } = b,
    D = P.D,
    cut = !!D.split && (D.split === 2 || P.stage >= 1);
  const cells = budget / 4 / K,
    fanU = Math.ceil(D.nFan);
  const ci = cut
    ? cells < (D.split === 1 ? 55 : 40)
      ? 1
      : cells < 100
        ? 3
        : 4
    : cells < 8
      ? 0
      : cells < 18
        ? 1
        : cells < 40
          ? 3
          : cells < 90
            ? 4
            : 5;
  const main = cut && cells < 7 ? COLS[0] : COLS[ci],
    wide = cut || ci >= 3 || cells < 5 ? main : COLS[ci + 1];
  const nc = main.length - 1,
    lvl = !cut || cells < 7 ? 0 : cells < 14 ? 0.5 : cells < 55 ? 1 : 2,
    fine = nc >= 4;
  const extra = cut ? (D.split === 1 ? ([0, 11, 19][lvl] ?? 6) : ([0, 7, 12][lvl] ?? 3)) : 0;
  const nr = clamp(
    Math.round((cells * K) / ((K - fanU) * nc + fanU * (wide.length - 1)) - extra / nc),
    !cut ? 2 : lvl ? (D.split === 1 && cells > 16 ? 5 : 3) : 3,
    24,
  );
  const key = ci + 'x' + nr + 'x' + lvl + nc + wide.length;
  let T = b.lods.get(key);
  if (T) return T;
  const G = [];
  for (let i = 0; i <= nr; i++) G.push(snap(i / nr));
  const pos = [],
    nrm = [],
    att = [],
    idx = [];
  const o2 = [0, 0],
    o4 = [0, 0],
    o3 = [0, 0, 0],
    d0 = F64(3),
    d1 = F64(3),
    n0 = F64(3),
    n1 = F64(3),
    V = F64(10);
  const seed = b.seed % 97,
    spineStep = nc >= 4 ? 0.05 : nc >= 2 ? 0.1 : 0.3;
  const aMax = cut ? 0.85 : 1;
  const fan = Math.floor(D.nFan),
    NP = 16,
    TB = F64(K * NP + 1),
    CA = F64(K * NP + 1),
    nB = K - 1 - fan;
  let KU, KP;
  if (D.split) {
    KU = [0, 0.4, 1.5, fan, K - 1, K];
    KP = [-0.45, 0, 1, 1.5, 1.5 + nB, 1.8 + nB];
  } else {
    KP = [D.peltate ? -0.6 : -0.4, 0, 1, 2, 2 + nB, 2.2 + nB];
    KU = [0, ...(D.peltate ? [0.6, 1.35] : [0.7, 1.4]), 2.5, K - 0.5, K];
  }
  for (let i = 0, j = 0; i <= K * NP; i++) {
    const u = i / NP;
    while (j < KU.length - 2 && KU[j + 1] <= u) j++;
    TB[i] = mix(KP[j], KP[j + 1], (u - KU[j]) / (KU[j + 1] - KU[j]));
  }
  if (!D.split)
    for (let it = 0; it < 6; it++) {
      let prev = TB[0];
      for (let i = 1; i < (fan + 1) * NP; i++) {
        const v = TB[i];
        TB[i] = 0.5 * v + 0.25 * (prev + TB[i + 1]);
        prev = v;
      }
    }
  const top = TB[0] + 8.8;
  for (let i = 0; i <= K * NP; i++) {
    const room = top - TB[i];
    CA[i] = Math.min(aMax, (Math.sqrt(4.84 + 3.2 * room) - 2.2) / 1.6);
  }
  for (let i = K * NP - 1; i >= 0; i--) CA[i] = Math.min(CA[i], CA[i + 1] + (cut ? 0.5 : 0.22) / NP);
  const tabAt = (T, u) => {
    const x = clamp(u, 0, K) * NP,
      i = Math.min(K * NP - 1, x | 0);
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
  const gapOf = (S, j, r) => {
    const c = S.cuts[j];
    return !c || (r <= c.a && (!lvl || (lvl < 1 && (D.split !== 1 || r < (c.h.at(-1)?.[0] ?? 9))))) ? 0 : S.gap(j, r);
  };
  const sample = (sd, s, f, r, g0, g1, out) => {
    const S = P.sides[sd],
      sg = S.sg,
      u = s + (!g0 && !g1 ? f : f < 0.5 ? g0 + (0.5 - g0) * f * 2 : 0.5 + (0.5 - g1) * (f * 2 - 1));
    S.pos(u, r, o2);
    const fc = f * C,
      c0 = fc >= C ? C - 1 : fc | 0,
      ct = fc - c0,
      base = sd * b.per + (s * (C + 1) + c0) * (M + 1),
      rm = r * M;
    crom(b.Dsp, base, rm, d0);
    crom(b.Dsp, base + M + 1, rm, d1);
    crom(b.Nrm, base, rm, n0);
    crom(b.Nrm, base + M + 1, rm, n1);
    let nx = n0[0] + (n1[0] - n0[0]) * ct,
      ny = n0[1] + (n1[1] - n0[1]) * ct,
      nz = n0[2] + (n1[2] - n0[2]) * ct;
    const nl = 1 / (L3(nx, ny, nz) || 1);
    nx *= nl;
    ny *= nl;
    nz *= nl;
    let dx = d0[0] + (d1[0] - d0[0]) * ct,
      dy = d0[1] + (d1[1] - d0[1]) * ct,
      dz = d0[2] + (d1[2] - d0[2]) * ct;
    carryAt(b.FR, o2[0] * sg, o2[1], o3);
    dx += o3[0];
    dy += o3[1];
    dz += o3[2];
    const e = Math.abs(f - 0.5) * 2,
      dist0 = Math.sqrt(o2[0] * o2[0] + o2[1] * o2[1]);
    let hgt = 0;
    if (r > 0) {
      const envl =
        ss(0.05, 0.4, r) *
        (1 - 0.5 * ss(0.8, 1.1, r)) *
        (1 - ss(K - 2, K - 0.4, u)) *
        ss(fan - 0.5, fan + 0.5, u) *
        ss(0.08, 0.35, dist0);
      if (nc >= 2)
        hgt = D.quilt * envl * (1 - (1 - e) * (1 - e)) * (0.7 + 0.6 * noise(u * 0.6 + seed, r * 1.5 + sd * 9, 3));
      if (!cut && D.und) {
        const w =
            D.und *
            ss(0.35, 1, r) ** 1.5 *
            (D.peltate ? ss(0, 1.5, u) : 0.5 + 0.5 * ss(0, 1.2, u)) *
            (1 - ss(K - 1.5, K, u)),
          ww = w * (0.6 + 0.4 * Math.sin(u * 1.3 + sd)),
          tph = u * 2.6 + seed + sd * 2;
        hgt +=
          ww * Math.sin(tph) + (nc >= 4 && D.sagittate ? 0.3 * w * ss(1.5, 3, u) * Math.cos(f * 6.2832 + 3.14) : 0);
        const du = f < 0.5 ? 0.05 : -0.05;
        S.pos(s + f + du, r, o4);
        let tx = (o4[0] - o2[0]) * sg * du * 20,
          tz = (o4[1] - o2[1]) * du * 20;
        const tl = Math.sqrt(tx * tx + tz * tz) || 1,
          tn = -(ww * 2.6 * Math.cos(tph)) / (tl * 20);
        tx /= tl;
        tz /= tl;
        const k2 = clamp(tn, -0.4, 0.4);
        nx += tx * k2;
        nz += tz * k2;
      }
      const fj = f < 0.5 ? s : s + 1,
        fa = S.free0(fj);
      if (cut && nc >= 2 && fa < 1 && r > fa && e > 0) {
        const k = ss(fa, fa + 0.4, r) * e * e;
        hgt +=
          D.split === 2 ? -0.012 * k + 0.018 * k * Math.sin(r * 8 + fj * 2.1 + sd + (f < 0.5 ? 1.8 : 0)) : -0.012 * k;
      }
    }
    out[0] = o2[0] * sg + dx;
    out[1] = dy;
    out[2] = o2[1] + dz;
    {
      const nl2 = 1 / (L3(nx, ny, nz) || 1);
      nx *= nl2;
      ny *= nl2;
      nz *= nl2;
    }
    out[0] += nx * hgt;
    out[1] += ny * hgt;
    out[2] += nz * hgt;
    out[3] = nx;
    out[4] = ny;
    out[5] = nz;
    out[6] = r;
    const ph = tabAt(TB, cut ? s + f : u),
      aa = r * tabAt(CA, u) * (u > K - 1 ? Math.min(1, Math.sqrt((K - u) * 1.6)) : 1);
    out[7] = aa;
    out[8] = ph + 2.2 * aa + 0.8 * aa * aa;
    out[9] = sg;
    return out;
  };
  let nv = 0;
  const d2 = (a, b) => {
    a *= 3;
    b *= 3;
    return (pos[a] - pos[b]) ** 2 + (pos[a + 1] - pos[b + 1]) ** 2 + (pos[a + 2] - pos[b + 2]) ** 2;
  };
  const push = (v) => {
    pos.push(v[0], v[1], v[2]);
    nrm.push(v[3], v[4], v[5]);
    att.push(v[6], v[7], v[8], v[9]);
    return nv++;
  };
  const midline = new Map();
  const put = (sd, key, make) => {
    if (key === null) return push(make());
    let v = midline.get(key);
    if (v === undefined || sd === 0) {
      v = push(make());
      midline.set(key, v);
    }
    return v;
  };
  for (let sd = 0; sd < 2; sd++) {
    const S = P.sides[sd];
    const B = [],
      ids = new Map();
    for (let j = 0; j <= K; j++) B.push(lvl ? merge(G, features(S.cuts[j], D.split, lvl)) : G);
    const bid = (s, j, r) => {
      const side = gapOf(S, j, r) > 0 ? s : K,
        k = (j * 32 + side) * 1024 + r * 512;
      let v = ids.get(k);
      if (v !== undefined) return v;
      const g = gapOf(S, j, r),
        left = s === j;
      v = put(sd, r === 0 ? 'R' + j : j === K ? j + 'K' + r : null, () =>
        sample(sd, s, left ? 0 : 1, r, left ? g : 0, left ? 0 : g, V),
      );
      ids.set(k, v);
      return v;
    };
    const tri0 = (a, c, d) => {
      if (a === c || c === d || a === d) return;
      if (sd) idx.push(a, d, c);
      else idx.push(a, c, d);
    };
    const zip = (A, RA, C2, RC, first) => {
      let i = 0,
        k = 0;
      const na = A.length - 1,
        nb = C2.length - 1;
      while (i < na || k < nb) {
        let adv = k >= nb;
        if (!adv && i < na) {
          const ra = RA[i + 1],
            rc = RC[k + 1];
          if (!lvl || (ra === rc && i === k) || Math.abs(ra - rc) > 0.15) adv = ra < rc || (ra === rc && first && !i);
          else adv = d2(A[i + 1], C2[k]) < d2(A[i], C2[k + 1]);
        }
        if (first === 2 && !i && !k) {
          tri0(A[0], C2[1], A[1]);
          i = k = 1;
          continue;
        }
        if (adv) {
          tri0(A[i], C2[k], A[i + 1]);
          i++;
        } else {
          tri0(A[i], C2[k], C2[k + 1]);
          k++;
        }
      }
    };
    for (let s = 0; s < K; s++) {
      const cols = s < fanU ? wide : main,
        ncol = cols.length - 1,
        RA = B[s],
        RB = B[s + 1];
      let col = RA.map((r) => bid(s, s, r)),
        R = RA;
      for (let c = 1; c <= ncol; c++) {
        const f = cols[c];
        let R2 = G,
          col2;
        if (c === ncol) {
          R2 = RB;
          col2 = RB.map((r) => bid(s, s + 1, r));
        } else {
          if (lvl && ncol > 2) {
            const near = f < 0.4 ? RA : f > 0.6 ? RB : null;
            if (near) R2 = near.filter((r, i) => !(i & 1) || r === 1 || G.includes(r));
            else if (fine && nr < 6) R2 = merge(G, [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]);
          }
          col2 = R2.map((r) =>
            r === 0
              ? put(sd, 'r' + s + '_' + c, () => sample(sd, s, f, 0, 0, 0, V))
              : push(sample(sd, s, f, r, f < 0.5 ? gapOf(S, s, r) : 0, f > 0.5 ? gapOf(S, s + 1, r) : 0, V)),
          );
        }
        const tipQ = s === K - 1 && c === ncol;
        if (!tipQ) {
          S.pos(s + cols[c - 1], 0, o3);
          const za = o3[1];
          S.pos(s + f, 0, o3);
          const parts = Math.min(6, Math.ceil((o3[1] - za) / spineStep));
          if (parts > 1) {
            let prev = col[0];
            for (let k = 1; k < parts; k++) {
              const ff = mix(cols[c - 1], f, k / parts),
                v = put(sd, 'q' + s + '_' + c + '_' + k, () => sample(sd, s, ff, 0, 0, 0, V));
              tri0(prev, v, col[1]);
              prev = v;
            }
            tri0(prev, col2[0], col[1]);
            tri0(col2[0], col2[1], col[1]);
            zip(col.slice(1), R.slice(1), col2.slice(1), R2.slice(1), 0);
            col = col2;
            R = R2;
            continue;
          }
        }
        const onSpine = !tipQ && Math.abs(pos[col[0] * 3 + 2] - pos[col2[0] * 3 + 2]) > 0.01;
        zip(col, R, col2, R2, tipQ ? (R2[1] === R[1] ? 2 : 1) : onSpine ? 1 : 0);
        col = col2;
        R = R2;
      }
    }
  }
  const I = new Uint32Array(idx.length),
    acc = new Float32Array(nv * 3);
  let ni = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      c = idx[t + 1] * 3,
      d = idx[t + 2] * 3;
    const ux = pos[c] - pos[a],
      uy = pos[c + 1] - pos[a + 1],
      uz = pos[c + 2] - pos[a + 2],
      vx = pos[d] - pos[a],
      vy = pos[d + 1] - pos[a + 1],
      vz = pos[d + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      ar = nx * nx + ny * ny + nz * nz;
    if (
      lvl
        ? !ar ||
          (Math.min(att[idx[t] * 4], att[idx[t + 1] * 4], att[idx[t + 2] * 4]) === 0 &&
            ar <= 2e-4 * (ux * ux + uy * uy + uz * uz) * (vx * vx + vy * vy + vz * vz))
        : ar <= 2e-4 * (ux * ux + uy * uy + uz * uz) * (vx * vx + vy * vy + vz * vz)
    )
      continue;
    for (let k = 0; k < 3; k++) {
      const v = (I[ni++] = idx[t + k]),
        o = v * 3;
      acc[o] += nx;
      acc[o + 1] += ny;
      acc[o + 2] += nz;
    }
  }
  const w0 = !cut ? (nc >= 4 ? 1.5 : 3) : fine ? 1.2 : 2.5;
  for (let v = 0; v < nv; v++) {
    const i = v * 3,
      o = v * 3,
      l = L3(acc[o], acc[o + 1], acc[o + 2]);
    if (l < 1e-12) continue;
    const w = w0 + 3 * (1 - ss(0.05, 0.35, Math.hypot(pos[i], pos[i + 2])));
    const x = acc[o] / l + nrm[i] * w,
      y = acc[o + 1] / l + nrm[i + 1] * w,
      z = acc[o + 2] / l + nrm[i + 2] * w,
      m = L3(x, y, z) || 1;
    nrm[i] = x / m;
    nrm[i + 1] = y / m;
    nrm[i + 2] = z / m;
  }
  let lo = 9,
    hi = -9;
  for (let i = 0; i < nv; i++) {
    const v = att[i * 4 + 2];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const Pp = Float32Array.from(pos),
    mot = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    const x = Pp[i * 3],
      y = Pp[i * 3 + 1],
      z = Pp[i * 3 + 2];
    mot[i * 2] = noise(x * 5 + seed, z * 5, 17) - 0.5;
    mot[i * 2 + 1] = Math.min(1.2, L3(x, y, z));
  }
  T = { nv, pos: Pp, nrm: Float32Array.from(nrm), att: Float32Array.from(att), mot, idx: I.slice(0, ni), lo, hi };
  b.lods.set(key, T);
  return T;
}
export function pickBlade(B, sp, F, stage, bend) {
  const r = B.rng,
    b = bladeShape(sp, clamp(stage, 0, 3), Math.asin(clamp(F[2][1], -1, 1)), B.q ?? 1, r() < 0.5 ? 1 : 0);
  return {
    sp,
    b,
    F,
    mir: r() < 0.5 ? -1 : 1,
    wx: r.range(0.9, 1.1),
    bend: bend + r.range(-0.05, 0.1),
    tw: r.range(-0.4, 0.4),
    cup: [r.range(-0.4, 0.25), r.range(-0.4, 0.25)],
  };
}
export function bladePoint(h, o, s) {
  const x = clamp(s) * NM,
    i = Math.min(NM - 1, x | 0),
    sp = h.b.spine,
    [x0, y0, z] = mix3(sp[i], sp[i + 1], x - i),
    zz = (1.2 * z * z) / (z + 0.2),
    a = h.tw * zz;
  const X0 = x0 * h.mir * h.wx,
    lx = X0 - a * y0,
    ly = y0 - h.bend * zz * zz + a * X0,
    [X, Y, Z] = h.F;
  return o.p.map((p, k) => p + o.L * (X[k] * lx + Y[k] * ly + Z[k] * z));
}

const fr1 = (v) => v - Math.floor(v);
function fitSeed(r, lo, hi) {
  const room = Math.max(0, 8.9 - hi + lo),
    mid = 4.5 - (lo + hi) / 2;
  let best,
    sc = 99;
  for (let i = 0; i < 40; i++) {
    const tgt = mid + (r() - 0.5) * Math.min(room, 1),
      off = ((r() * 4) | 0) + fr1(-tgt),
      v = off / 5,
      sp = fr1(v * 7.7);
    const e = (sp > 0.04 && sp < 0.51 ? 0 : 9) + Math.abs(fr1(v * 13.7) - 0.5) * 1.5 + 0.8 * (1 - fr1(v * 5.1));
    if (e < sc) {
      sc = e;
      best = [v, Math.round(tgt + off) - off];
    }
    if (i > 8 && sc < 9) break;
  }
  return best;
}
export function emitBlade(B, h, o, extra) {
  const m = B.leaf,
    L = o.L,
    look = LOOK[h.sp],
    b = h.b,
    D = b.P.D,
    r = B.rng;
  const ribBudget = extra.budget > 700 ? Math.round(extra.budget * 0.05) : 0;
  const T = tessellate(b, Math.max(50, extra.budget - ribBudget));
  while (m.n + T.nv + 8 > m.cap) m.grow();
  while (m.idx.length < m.ni + T.idx.length + 12) {
    const i = new Uint32Array(m.idx.length * 2);
    i.set(m.idx);
    m.idx = i;
  }
  const dmg = extra.dmg,
    [rnd, sh] = fitSeed(r, T.lo, T.hi),
    base = m.n,
    d = m.d;
  const age = extra.age,
    col = extra.col;
  const vc = [col[0] * 1.5, col[1] * 1.25, col[2] * 1.2];
  const mode = 1 + dmg * 0.99,
    tr = clamp(look.tr + extra.tr + r.range(-0.03, 0.03), 0.3, 0.9);
  B.w(m, o.sway, 1);
  const ph = m.wind[1],
    fl = m.wind[2],
    st_ = m.wind[3];
  const [X, Y, Z] = h.F,
    sx = h.mir * h.wx,
    px = o.p[0],
    py = o.p[1],
    pz = o.p[2];
  const dsw = Math.min(1 - o.sway, (0.25 * L) / 0.6 + 0.05),
    bend = h.bend,
    tw = h.tw,
    cA = h.cup ? h.cup[0] : 0,
    cB = h.cup ? h.cup[1] : 0,
    mk = rnd > 0.5 ? 1 : -1;
  const P = T.pos,
    N = T.nrm,
    A = T.att,
    Q = T.mot,
    floor = extra.floor,
    fz = 0.04 * L;
  for (let i = 0; i < T.nv; i++) {
    const q = i * 3,
      x0 = P[q] * sx,
      y0 = P[q + 1],
      z0 = P[q + 2],
      zz = z0 > 0 ? (1.2 * z0 * z0) / (z0 + 0.2) : 0,
      a = tw * zz,
      cp = x0 > 0 ? cA : cB;
    const lx = (x0 - a * y0) * L,
      ly = (y0 - bend * zz * zz + a * x0 + cp * x0 * x0) * L,
      lz = z0 * L,
      w = (base + i) * 20;
    d[w] = px + X[0] * lx + Y[0] * ly + Z[0] * lz;
    let y = py + X[1] * lx + Y[1] * ly + Z[1] * lz;
    d[w + 2] = pz + X[2] * lx + Y[2] * ly + Z[2] * lz;
    if (y < floor + fz) y = floor + fz * Math.exp((y - floor - fz) / fz);
    d[w + 1] = y;
    const n0 = N[q] * h.mir,
      cw = a + 2 * cp * x0,
      ay = N[q + 1] + cw * n0,
      ax = n0 - cw * N[q + 1],
      az = N[q + 2] + (2 * bend * zz - tw * x0 * Math.min(1, zz * 5)) * ay;
    const nx = X[0] * ax + Y[0] * ay + Z[0] * az,
      ny = X[1] * ax + Y[1] * ay + Z[1] * az,
      nz = X[2] * ax + Y[2] * ay + Z[2] * az,
      nl = 1 / (L3(nx, ny, nz) || 1);
    d[w + 3] = nx * nl;
    d[w + 4] = ny * nl;
    d[w + 5] = nz * nl;
    const rr = A[i * 4 + 1],
      av = A[i * 4];
    d[w + 6] = 0.5 + 0.5 * rr * A[i * 4 + 3] * h.mir;
    d[w + 7] = clamp(A[i * 4 + 2] + sh, 0, 9) / 9;
    const mo = 1 + 0.2 * Q[i * 2] * mk + 0.04 * (av - 0.5);
    for (let k = 0; k < 3; k++) d[w + 8 + k] = col[k] * mo;
    d[w + 11] = 0.93 + 0.07 * Math.min(1, av * 2);
    const far = Q[i * 2 + 1];
    d[w + 12] = Math.min(1, o.sway + dsw * 0.5 * (far * far + far));
    d[w + 13] = ph;
    d[w + 14] = fl * Math.min(1, far * 1.3) * (0.4 + 0.6 * rr);
    d[w + 15] = st_;
    d[w + 16] = mode;
    d[w + 17] = age;
    d[w + 18] = rnd;
    d[w + 19] = tr;
  }
  const I = m.idx,
    J = T.idx,
    f1 = h.mir > 0 ? 1 : 2,
    f2 = 3 - f1;
  let ni = m.ni;
  for (let t = 0; t < J.length; t += 3) {
    I[ni++] = J[t] + base;
    I[ni++] = J[t + f1] + base;
    I[ni++] = J[t + f2] + base;
  }
  m.n += T.nv;
  m.ni = ni;
  const swayAt = (s) => Math.min(1, o.sway + dsw * 0.5 * (s * s + s));
  if (ribBudget) {
    leafMat(m, vc, 1, 0, age, rnd, 0.4, 0.95);
    const R0 = extra.ribR * 0.65,
      seg = ribBudget > 120 ? 4 : 3,
      n = clamp(Math.round(ribBudget / (seg * 2)), 4, 14),
      b0 = m.n,
      st = seg + 1,
      pts = [];
    for (let i = 0; i <= n; i++) pts.push(bladePoint(h, o, (i / n) * 0.92));
    for (let i = 0; i <= n; i++) {
      const c = pts[i],
        t = i / n,
        s = t * 0.92,
        T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)])),
        q0 = Math.round(s * NM) * 12 + 6;
      const lx = b.FR[q0] * h.mir,
        ly = b.FR[q0 + 1],
        lz = b.FR[q0 + 2],
        S = norm(
          cross(
            [0, 1, 2].map((k) => X[k] * lx + Y[k] * ly + Z[k] * lz),
            T,
          ),
        ),
        U = cross(T, S);
      const R = R0 * (Math.pow(1 - s, 1.1) * 0.95 + 0.05) * (i === n ? 0.3 : 1),
        far = Math.min(1, s);
      m.wind = [swayAt(far), ph, fl * 0.3 * far, st_];
      for (let k = 0; k <= seg; k++) {
        const ca = Math.cos((k / seg) * Math.PI) * R,
          sa = Math.sin((k / seg) * Math.PI),
          q = sa * R * 0.8 + 0.2 * R + 0.004 * L;
        m.v(
          c[0] + S[0] * ca - U[0] * q,
          Math.max(c[1], floor + R) + S[1] * ca - U[1] * q,
          c[2] + S[2] * ca - U[2] * q,
          (S[0] * ca) / R - U[0] * sa,
          (S[1] * ca) / R - U[1] * sa,
          (S[2] * ca) / R - U[2] * sa,
          0.5,
          0.2 + 0.6 * t,
        );
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < seg; k++) {
        const p = b0 + i * st + k;
        m.quad(p, p + st, p + st + 1, p + 1);
      }
  }
  return { base, nv: T.nv, swayAt };
}
export const bladeColor = (sp) => LOOK[sp].col;
