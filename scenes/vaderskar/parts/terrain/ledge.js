import { sat, clamp, mix, ss, rng, camBasis, unproject } from './util.js';

const BAND = [
  [0.115, 0.812, 0.828],
  [0.14, 0.803, 0.833],
  [0.165, 0.792, 0.834],
  [0.19, 0.786, 0.835],
  [0.22, 0.779, 0.836],
  [0.25, 0.772, 0.836],
  [0.28, 0.765, 0.832],
  [0.31, 0.757, 0.826],
  [0.34, 0.749, 0.82],
  [0.37, 0.743, 0.814],
  [0.4, 0.738, 0.81],
  [0.425, 0.734, 0.81],
  [0.45, 0.733, 0.808],
  [0.47, 0.726, 0.8],
  [0.49, 0.726, 0.79],
  [0.51, 0.735, 0.78],
];

const CLEFTS = [
  [0.197, 0.06, 0.25, 0.15, 0.75, 0.3],
  [0.272, 0.04, 0.16, 0.0, 0.5, -0.3],
  [0.338, 0.045, 0.18, 0.35, 1.0, 0.25],
  [0.431, 0.06, 0.4, 0.18, 0.58, -0.35],
  [0.414, 0.045, 0.28, 0.62, 0.92, 0.3],
  [0.441, 0.055, 0.38, 0.64, 1.1, 0.2],
  [0.465, 0.12, 0.5, 0.08, 0.45, -0.3],
];

const JOGS = [
  [0.16, 0.3, 0.04],
  [0.197, 0.35, -0.04],
  [0.245, -0.35, 0.03],
  [0.272, -0.2, 0.04],
  [0.305, 0.4, -0.03],
  [0.338, 0.25, 0.0],
  [0.392, 0.45, 0.02],
  [0.431, -0.35, -0.03],
  [0.458, 0.6, 0.02],
  [0.476, -0.4, 0.05],
];

const FILL = 1.0;

export function ledgePlan(L) {
  const V = L.views && L.views.v2;
  if (!V) return null;
  const B = camBasis(V);
  const band = (u) => {
    let i = 0;
    while (i < BAND.length - 2 && BAND[i + 1][0] < u) i++;
    const a = BAND[i],
      b = BAND[i + 1],
      t = sat((u - a[0]) / (b[0] - a[0]));
    return [mix(a[1], b[1], t), mix(a[2], b[2], t)];
  };
  const fl = Math.hypot(B.f[0], B.f[2]),
    fx = B.f[0] / fl,
    fz = B.f[2] / fl;
  const rayH = (u) => {
    const s = (u * 2 - 1) * B.t * B.aspect,
      x = fx + B.r[0] * s,
      z = fz + B.r[2] * s,
      l = Math.hypot(x, z);
    return [x / l, z / l];
  };
  const uOf = (x, z) => {
    const ex = x - B.P[0],
      ez = z - B.P[2],
      d = ex * fx + ez * fz,
      s = ex * B.r[0] + ez * B.r[2];
    return 0.5 + (0.5 * s) / (d * B.t * B.aspect);
  };
  const yAt = (x, z, v) => {
    const k = (0.5 - v) * 2 * B.t,
      mx = B.u[0] - k * B.f[0],
      my = B.u[1] - k * B.f[1],
      mz = B.u[2] - k * B.f[2];
    return B.P[1] - ((x - B.P[0]) * mx + (z - B.P[2]) * mz) / my;
  };
  const u0 = BAND[0][0],
    u1 = BAND[BAND.length - 1][0];
  const NT = 48,
    FD = new Float32Array(NT);
  for (let i = 0; i < NT; i++) {
    const u = mix(u0, u1, i / (NT - 1)),
      p = unproject(B, u, band(u)[1], L.height, 200);
    if (!p) return null;
    FD[i] = Math.hypot(p[0] - B.P[0], p[2] - B.P[2]);
  }
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0;
  for (let i = 0; i < NT; i++) {
    sx += i;
    sy += FD[i];
    sxx += i * i;
    sxy += i * FD[i];
  }
  const sl = (NT * sxy - sx * sy) / (NT * sxx - sx * sx),
    ic = (sy - sl * sx) / NT;
  for (let it = 0; it < 6; it++) {
    const c = Float32Array.from(FD);
    for (let i = 1; i < NT - 1; i++) FD[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4;
  }
  for (let i = 0; i < NT; i++) FD[i] = mix(ic + sl * i, FD[i], 0.5);
  const tab = (T, u) => {
    const f = clamp((u - u0) / (u1 - u0), 0, 1) * (NT - 1.001),
      i = f | 0;
    return mix(T[i], T[i + 1], f - i);
  };
  const foot = (u) => tab(FD, u);
  const W = (u, d) => {
    const r = rayH(u),
      t = foot(u) + d;
    return [B.P[0] + r[0] * t, B.P[2] + r[1] * t];
  };
  const ground = (u, d) => {
    const [x, z] = W(u, d);
    return L.height(x, z);
  };
  const mPerU = foot(0.3) * 2 * B.t * B.aspect;
  const TG = new Float32Array(NT),
    TC = new Float32Array(NT);
  for (let i = 0; i < NT; i++) {
    const u = mix(u0, u1, i / (NT - 1)),
      [x, z] = W(u, 1.0);
    TG[i] = ground(u, 0);
    TC[i] = clamp((yAt(x, z, band(u)[0]) - TG[i]) * FILL, 0.05, 1.25);
  }
  const hAt = (u) => tab(TC, u),
    gAt = (u) => tab(TG, u);
  let bb = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i <= 8; i++)
    for (const d of [-5, 14]) {
      const [x, z] = W(mix(u0 - 0.1, u1 + 0.1, i / 8), d);
      bb = [Math.min(bb[0], x), Math.min(bb[1], z), Math.max(bb[2], x), Math.max(bb[3], z)];
    }
  const [cx, cz] = W(0.3, 1),
    [dx, dz] = rayH(0.3);
  return { B, W, uOf, yAt, ground, foot, hAt, gAt, band, u0, u1, bb, cx, cz, dx, dz, mPerU };
}

export function ledgeGround(P, nz) {
  const res = { y: 0, w: 0, rock: -1, tone: 0, lich: 0, joint: 0, face: 0 };
  const evalAt = (x, z, base) => {
    if (x < P.bb[0] || x > P.bb[2] || z < P.bb[1] || z > P.bb[3]) return null;
    const u = P.uOf(x, z),
      s0 = (u - P.u0) * P.mPerU,
      s1 = (P.u1 - u) * P.mPerU;
    if (s0 < -3 || s1 < -3) return null;
    const d = Math.hypot(x - P.B.P[0], z - P.B.P[2]) - P.foot(u);
    if (d < -4 || d > 13) return null;
    const env = ss(-0.5, 2.5, s0) * ss(-1.0, 1.5, s1);
    const h = P.hAt(u),
      g = P.gAt(u),
      s = s0;
    const n1 = nz.n2(x / 2.2, z / 2.2),
      n4 = nz.n2(s / 1.6 + 7, d / 0.9 + 40),
      n5 = nz.n2(s / 4 + 3, d / 2.5 - 20);
    const rise = ss(1.6, 3.2, d);
    const top = Math.max(base, g + h - 0.3 - Math.max(0, d - 3.2) * 0.1);
    res.y = mix(base - 0.05, top, rise * env);
    res.w = (d < 0 ? ss(-3.5, -1, d) : 1) * (1 - ss(6, 12, d)) * ss(-3, -0.5, Math.min(s0, s1));
    const edge = Math.min(d - 0.2 + n1 * 0.3, 3.0 - d + n5 * 1.4 + n4 * 0.6, s0 - 0.3 + n1 * 0.5, s1 + n1 * 0.5);
    let rk = clamp(edge * 0.3, -0.4, 0.4);
    rk -= 0.5 * ss(0.25, 0.5, n5 + n4 * 0.5) * ss(2.2, 3.0, d);
    res.rock = rk;
    res.tone = 0.06;
    res.joint = 0;
    res.face = 0;
    return res;
  };
  return { evalAt, bb: P.bb, plan: P };
}

export function buildLedgeMesh(P, K, G, M, pieces) {
  const { box, cutAt, bevel, emit, add, sub, mul, dot, cross, norm, n3 } = K;
  const R = rng(977),
    rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() + R() - 2) * 1.7;
  const mU = P.mPerU,
    len = (P.u1 - P.u0) * mU;
  const U = (s) => P.u0 + s / mU,
    S_ = (u) => (u - P.u0) * mU;
  const w3 = (s, y, d) => {
    const [x, z] = P.W(U(s), d);
    return [x, y, z];
  };
  const gH = (s, d) => {
    const [x, z] = P.W(U(s), d);
    return G.H(x, z);
  };
  const lin = (seed, step, amp) => {
    const r = rng(seed),
      K_ = [];
    let s = -4;
    while (s < len + 6) {
      K_.push([s, (r() * 2 - 1) * amp]);
      s += step * (0.4 + r() * 1.4);
    }
    return (s) => {
      let i = 0;
      while (i < K_.length - 2 && K_[i + 1][0] < s) i++;
      const a = K_[i],
        b = K_[i + 1];
      return mix(a[1], b[1], sat((s - a[0]) / (b[0] - a[0])));
    };
  };
  const lipN = lin(11, 1.1, 0.07),
    lipN2 = lin(12, 0.35, 0.025),
    fN = lin(13, 1.3, 0.5),
    fN2 = lin(14, 0.5, 0.07),
    leanN = lin(15, 1.5, 0.4),
    midN = lin(16, 1.0, 0.16),
    midN2 = lin(17, 0.6, 0.07),
    shN = lin(18, 1.3, 0.5),
    footN = lin(19, 1.0, 0.5);
  const jogs = JOGS.map((j) => [S_(j[0]), j[1], j[2]]),
    clefts = CLEFTS.map((c) => [S_(c[0]), c[1], c[2], c[3], c[4], c[5]]);
  const jogAt = (s, k) => {
    let v = 0;
    for (const j of jogs) {
      const t = sat((s - j[0]) / 0.16 + 0.5);
      v += j[k] * t * (1 - 0.7 * sat((s - j[0]) / 2.5));
    }
    return v;
  };
  const right = (s) => ss(S_(0.36), S_(0.41), s);
  const env = (s) => sat((s + 0.3) / 1.8) * sat((len + 0.2 - s) / 1.0);
  let st = [-0.3];
  while (st[st.length - 1] < len + 0.2) st.push(st[st.length - 1] + rr(0.25, 0.75));
  for (const j of jogs) st.push(j[0] - 0.08, j[0] + 0.08);
  for (const c of clefts) st.push(c[0] - c[1] * 1.5, c[0] - c[1] * 0.4, c[0] + c[1] * 0.4, c[0] + c[1] * 1.5);
  st.sort((a, b) => a - b);
  st = st.filter((s, i) => i === 0 || s - st[i - 1] > 0.035);
  const ROWS = [0, 0.12, 0.3, 0.5, 0.6, 0.8, 1.0, 1.3];
  const BACK = [3.6, 2.4, 1.5, 0.8, 0.35];
  const cols = [];
  for (const s of st) {
    const u = U(s),
      e = env(s),
      g = P.gAt(u);
    const h = Math.max(0.02, (P.hAt(u) + lipN(s) + lipN2(s) + jogAt(s, 2)) * (0.25 + 0.75 * e));
    const yT = g + h * e - (1 - e) * 0.15;
    const rk = right(s);
    const lean = clamp(mix(1.0, 0.7, rk) + leanN(s), 0.4, 1.6);
    const dF = fN(s) + fN2(s) + jogAt(s, 1) + (1 - e) * 0.5;
    const hh = Math.max(0.1, yT - g),
      run = lean * hh,
      dL = dF + run;
    const col = [];
    const cleftAt = (t) => {
      let c = 0,
        o = 0;
      for (const k of clefts) {
        const q = Math.abs(s - k[0]);
        const w = 1 - sat((q - k[1] * 0.4) / (k[1] * 1.1));
        if (w <= 0) continue;
        const a = ss(k[3] - 0.12, k[3] + 0.05, t) * ss(k[4] + 0.12, k[4] - 0.05, t);
        c = Math.max(c, k[2] * w * a);
        o = Math.max(o, w * a);
      }
      return [c, o];
    };
    for (const b of BACK) {
      const d = dL + b,
        [c, o] = cleftAt(0);
      const fall = b * 0.16 + b * b * 0.03 + (b > 3 ? 0.4 : 0);
      const y = yT - fall + n3(s * 0.8, b * 0.8, 3.3) * 0.05 - c * 0.5 * (1 - ss(0, 1.5, b));
      col.push({
        p: w3(s, b > 3.5 ? Math.min(y, gH(s, d) - 0.3) : y, d),
        ao: 1 - o * 0.6 * (1 - ss(0, 1.5, b)),
        uv: [s, -b],
        top: 1,
      });
    }
    for (const t of ROWS) {
      const [c, o] = cleftAt(t);
      const tt = Math.min(t, 1);
      const sh = 0.5 + shN(s);
      let prof = tt < 0.1 ? tt * (0.6 + sh) : 0.06 + 0.1 * sh + ((tt - 0.1) / 0.9) * (0.94 - 0.1 * sh);
      const tier = tt < 0.5 ? tt * 0.5 : tt < 0.6 ? 0.25 + (tt - 0.5) * 4.5 : 0.7 + (tt - 0.6) * 0.75;
      prof = mix(prof, tier, rk * (0.6 + 0.4 * sat(shN(s + 3) + 0.5)));
      const bump =
        (midN(s + t * 1.3) + midN2(s * 1.7 - t * 2.1 + 5)) * Math.sin(Math.PI * Math.min(tt * 1.1, 1)) * (0.6 + hh);
      const d = dL - run * prof - bump + c - Math.max(0, footN(s)) * tt * tt + (t > 1 ? 0.2 : 0);
      let sk = 0;
      for (const k of clefts) {
        const q = Math.abs(s - k[0]);
        if (q < 0.8) sk += k[5] * (tt - (k[3] + Math.min(k[4], 1)) / 2) * (1 - q / 0.8);
      }
      const y =
        t > 1 ? Math.min(g, gH(s, d)) - 0.35 : yT - hh * tt + (t > 0 && t < 1 ? midN2(s + 9 + t * 3) * 0.25 : 0);
      const ao = clamp(1 - o * 0.7 - 0.3 * ss(0.7, 1.05, t) - rk * (tt > 0.5 && tt < 0.62 ? 0.15 : 0), 0.15, 1);
      col.push({ p: w3(s + sk, y, d), ao, uv: [s + sk, t * hh * 1.3], top: 0 });
    }
    cols.push(col);
  }
  const id = pieces.length;
  pieces.push({
    x: P.cx,
    y: G.H(P.cx, P.cz),
    z: P.cz,
    size: 8,
    kind: 0,
    tone: 0.56,
    shore: 0,
    moss: 0,
    rust: 0,
    seed: 0.5,
    hero: 1,
  });
  const toCam = [-P.dx, 0.6, -P.dz];
  const nr = cols[0].length;
  const SN = cols.map((c) => c.map(() => [0, 0, 0]));
  const tris = [];
  for (let i = 0; i < cols.length - 1; i++)
    for (let j = 0; j < nr - 1; j++) {
      const a = [i, j],
        b = [i, j + 1],
        c = [i + 1, j + 1],
        d = [i + 1, j];
      const T2 =
        R() < 0.5
          ? [
              [a, b, c],
              [a, c, d],
            ]
          : [
              [a, b, d],
              [b, c, d],
            ];
      for (let T of T2) {
        let [A, B, C] = T.map((q) => cols[q[0]][q[1]].p);
        let n = cross(sub(B, A), sub(C, A));
        if ((dot(n, toCam) < 0 && j >= BACK.length - 1) || (j < BACK.length - 1 && n[1] < 0)) {
          T = [T[0], T[2], T[1]];
          n = mul(n, -1);
        }
        for (const q of T) SN[q[0]][q[1]] = add(SN[q[0]][q[1]], n);
        tris.push([T, norm(n), j]);
      }
    }
  for (const [T, n, j] of tris) {
    const base = M.nv,
      top = j < BACK.length - 1;
    for (const q of T) {
      const v = cols[q[0]][q[1]],
        sn = norm(SN[q[0]][q[1]]);
      const k = top ? 0.7 : dot(sn, n) > 0.9 ? 0.4 : 0.1;
      const m = norm(add(mul(n, 1 - k), sn, k));
      M.v(v.p[0], v.p[1], v.p[2], m[0], m[1], m[2], v.uv[0] * 0.75 + 3.1, v.uv[1] * 0.75 + 1.7, v.ao, 1, 0, 0.5, id);
    }
    M.tri(base, base + 1, base + 2);
  }
  const A = norm([P.dz * -1, 0, P.dx]),
    D = [P.dx, 0, P.dz],
    Y = [0, 1, 0],
    Z = cross(A, Y);
  const dir = (a, y, d) => norm([A[0] * a + D[0] * d, y, A[2] * a + D[2] * d]);
  const BL = [
    [0.427, 0.5, 0.42, 0.05, 0.3],
    [0.451, 0.42, 0.46, 0.15, -0.3],
    [0.474, 0.5, 0.42, 0.0, 0.2],
    [0.444, 0.4, 0.95, 0.75, 0.25],
    [0.402, 0.45, 0.45, 0.2, -0.2],
  ];
  for (const [u, hw, top, d0, yaw] of BL) {
    const s = S_(u),
      g = P.gAt(u),
      h = P.hAt(u) * top,
      dd = d0 + fN(s) + jogAt(s, 1);
    const c = w3(s, g + h * 0.4, dd + 0.5);
    const tg = { k: 'side', age: 1, wear: 0.5 };
    let S = box(c, A, Y, Z, hw * 1.4, h * 0.6 + 0.5, 1.1, tg);
    const cut = (n, p) => {
      S = cutAt(S, n, p, tg);
    };
    const at = (a, y, d) => add(add(add(c, A, a), Y, y), D, d);
    const ty = h * 0.6;
    cut(dir(gs() * 0.15, 1, -0.15), at(0, ty, 0));
    cut(dir(Math.sin(yaw), 0.45, -Math.cos(yaw)), at(0, 0, -0.45));
    cut(dir(-1, 0.15, -0.2 + gs() * 0.2), at(-hw, 0, -0.2));
    cut(dir(1, 0.1, -0.2 + gs() * 0.2), at(hw, 0, -0.2));
    for (let i = 0; i < 5; i++) {
      const sx = i & 1 ? 1 : -1;
      cut(
        dir(sx * rr(0.3, 1), rr(0.2, 1.2), -rr(0.3, 1)),
        at(sx * hw * rr(0.6, 0.9), ty * rr(0.5, 0.95), -rr(0.15, 0.35)),
      );
    }
    cut([0, -1, 0], at(0, -h * 0.4 - 0.3, 0));
    S = bevel(S, () => 0.03, 1, 0.12);
    const bid = pieces.length,
      sd = R() * 40;
    pieces.push({
      x: c[0],
      y: c[1],
      z: c[2],
      size: 2,
      kind: 0,
      tone: 0.56 + gs() * 0.04,
      shore: 0,
      moss: 0,
      rust: 0,
      seed: R(),
      hero: 1,
    });
    emit(M, S, {
      id: bid,
      step: 0.2,
      world: false,
      off: [sd, sd * 0.7],
      skip: (f) => f.n[1] < -0.9,
      disp: (x, y, z) => [
        n3(x * 3 + sd, y * 3, z * 3) * 0.03,
        n3(x * 3, y * 3 + sd, z * 3) * 0.03,
        n3(x * 3, y * 3, z * 3 + sd) * 0.03,
        0,
      ],
      ao: (x, y, z, n) => mix(0.55, 1, ss(g, g + h * 0.6, y)) * (dot(n, D) > 0.3 ? 0.6 : 1),
    });
  }
}
