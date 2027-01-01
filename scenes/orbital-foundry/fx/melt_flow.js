//
//
//

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function h(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
const rnd = (s, i, k = 0) => h(h((s + k * 7919) | 0) ^ Math.imul(i | 0, 0x9e3779b1)) / 4294967296;
const vn = (s, x, k = 0) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return mix(rnd(s, i, k), rnd(s, i + 1, k), u) * 2 - 1;
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

//
const LAG = 0.64; //
//
//
const scaleOf = (L) => clamp(L / 14, 1, 6),
  lagOf = (k) => 1 - (1 - LAG) / k;
export const trailStart = (M, tail) =>
  isFinite(tail) && M.st.hot.heavy && isFinite(M.impact)
    ? Math.min(tail, tail * lagOf(scaleOf(M.L0 / M.R)) - 1.5)
    : tail;

//
function masses(sd, m, cell, k, O) {
  O[0] = 0;
  O[1] = 0;
  O[2] = 0;
  const i0 = Math.floor(m / cell);
  for (let i = i0 - 2; i <= i0 + 2; i++) {
    const c = (i + 0.2 + 0.6 * rnd(sd, i, k)) * cell,
      w = cell * (0.22 + 0.18 * rnd(sd, i, k + 1));
    const d = (m - c) / w;
    if (d > 2.4 || d < -2.4) continue;
    //
    const e = d > 0 ? d / 0.88 : d / 1.05;
    const a = (0.45 + 0.75 * rnd(sd, i, k + 2)) * Math.max(0, Math.exp(-e * e) - 0.01);
    const an = rnd(sd, i, k + 3) * 6.2832,
      off = a * (0.4 + 0.6 * rnd(sd, i, k + 4));
    O[0] += a;
    O[1] += Math.cos(an) * off;
    O[2] += Math.sin(an) * off;
  }
}

//
//

const O1 = [0, 0, 0],
  O2 = [0, 0, 0];
//
export function shapeColumn(M, S, t, A, W, P, x0, dx, L, xb, vis) {
  const H = M.st.hot,
    heavy = H.heavy * clamp(S.inst, 0, 1.4),
    U = M.U / M.R,
    sd = M.sd & 0xfffffff,
    n = A.length;
  const head = isFinite(M.t0) ? (t - M.t0) * U : 1e9,
    tail = isFinite(M.t1) ? (t - M.t1) * U : -1e9;
  const since = t - M.impact,
    em = 1,
    flowAt = M.d.launch?.flow;
  const pen = Math.max(0, since) * U; //
  const lead = 1 - ss(0.5, 5, Math.max(head - L, since > 0 ? pen : -9));
  //
  //
  const squash = since > 0 ? ss(0, 2.6, pen * 1.3) * (1 - ss(2.2, 6.5, pen)) * Math.min(1.2, 0.4 + heavy) : 0;
  const sqA = (0.8 + 0.5 * M.slug) * squash,
    sqH = mix(1.3, 0.7, ss(0.3, 3, pen));
  const burst = since > 0 ? Math.exp((-since * U) / 7) * ss(0, 0.08, since) : 0;
  const join = ss(0, 1.5, pen);
  const span = xb - Math.max(S.xa, tail),
    grown = 0.35 + 0.65 * ss(0.05, 0.9, since * Math.min(1.5, U / 8));
  const churnF = vn(sd, t * 2.6, 40);
  const cell = Math.max(2.6, dx * 12),
    cell2 = Math.max(1.25, dx * 9);
  //
  const K = scaleOf(M.L0 / M.R),
    tau = Math.max(tail, 0) / K;
  const cut = K * 2.2 * ss(0, 8, tau); //
  const rear = tail + cut,
    pinch = ss(0, 3.5, tau);
  const blobs = M._bl || (M._bl = []);
  blobs.length = 0;
  if (isFinite(tail) && heavy > 0 && tail > -1) {
    for (let k = 0; k < 6; k++) {
      const u = k / 5,
        slow = mix(0.06, 1 - LAG, u) + (k < 5 ? 0.04 * (rnd(sd, k, 50) - 0.5) : 0);
      const q0 = 1.4 - k * 0.4; //
      const x = q0 - slow * tau; //
      const r = (0.72 - 0.32 * u + 0.2 * (rnd(sd, k, 51) - 0.5)) * (k === 2 || k === 4 ? 0.55 : 1);
      const an = rnd(sd, k, 52) * 6.2832,
        dr = Math.min((0.02 + 0.04 * rnd(sd, k, 53)) * tau, 0.6);
      const born = ss(-0.5, 1, tail);
      blobs.push({
        x: tail + x,
        r: r * born * Math.min(1, heavy * 1.5),
        e: 1.12 + 0.4 * (1 - ss(1.5, 7, tau)) + 0.1 * vn(sd, t * 3 + k * 9, 54),
        oy: Math.cos(an) * dr + (rnd(sd, k, 55) - 0.5) * 0.3 * pinch,
        oz: Math.sin(an) * dr,
      });
    }
  }
  const E = M._e || (M._e = new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const x = x0 + i * dx,
      m = x - U * t,
      o = i * 6,
      f = clamp(x / L, 0, 1);
    const free = ss(0, Math.min(3, L * 0.25), x);
    const g = heavy * (0.3 + 0.7 * ss(0, 0.45, f)) * (0.4 + 0.6 * free);
    masses(sd, m, cell, 10, O1);
    masses(sd, m + 0.4 * t, cell2, 20, O2);
    const surge = vn(sd, m / 7, 30);
    //
    let r = 1.02 - 0.3 * Math.min(g, 1.2) + g * (0.52 * O1[0] + 0.2 * O2[0] - 0.1 + 0.14 * surge);
    //
    if (flowAt && isFinite(M.impact))
      r *= clamp(
        Math.pow(
          Math.max(flowAt(clamp(t + (L - x) / U, M.impact + 0.4 * flowAt.span, M.impact + 0.9 * flowAt.span)), 0.3),
          0.3,
        ),
        0.8,
        1.3,
      );
    for (const c of M.coils) r *= 1 - M.pinch * Math.exp(-(((x - c * L) / 2.2) ** 2));
    r += M.flare * 0.12 * Math.exp(-(((x + 0.3) / 1.4) ** 2));
    //
    //
    const hs = head - x - 0.35 * Math.min(pen, 5),
      sl = 1.5 + M.slug;
    r *= 1 - 0.08 * M.taper * ss(4, 16, hs);
    r +=
      lead *
      ((0.22 + 0.8 * M.slug) * Math.exp(-(((hs - sl) / (1.2 + 0.6 * M.slug)) ** 2)) -
        0.2 * Math.exp(-(((hs - (3.8 + 2 * M.slug)) / 1.1) ** 2)));
    //
    const q = x - rear;
    if (tau > -1 && q < 6) {
      const thin = ss(4.2, 0.8, q) * ss(-1, 3.5, tau);
      r *= 1 - 0.36 * thin * ss(L - 0.5, L - 3.5, x);
      r += 0.4 * pinch * Math.exp(-(((q - 0.6) / 0.75) ** 2));
      //
      r *= 1 - 0.85 * ss(L - 1, L - 4, x) * ss(2.5, 7.5, tau) * Math.exp(-(((q - 2.0) / 0.5) ** 2));
    }
    r = Math.max(r, 0.3);
    if (r > 1.9) r = 1.9 + 0.5 * Math.tanh((r - 1.9) / 0.5);
    let oy = g * free * (0.3 * O1[1] + 0.16 * O2[1] + 0.2 * vn(sd, m / 5, 31)) * (1 - 0.5 * lead);
    let oz = g * free * (0.3 * O1[2] + 0.16 * O2[2] + 0.2 * vn(sd, m / 5, 32)) * (1 - 0.5 * lead);
    let e3y = 0.14 * Math.min(g, 1.2) * vn(sd, m / 1.6, 33),
      e3z = 0.14 * Math.min(g, 1.2) * vn(sd, m / 1.6, 34);
    let e2y = 0.15 * Math.min(g, 1.2) * vn(sd, m / 2.1, 35),
      e2z = 0.15 * Math.min(g, 1.2) * vn(sd, m / 2.1, 36);
    //
    let capB = Math.min(r * mix(1, 1.25, lead), Math.max(span, 0.2) * 0.5);
    if (join > 0) {
      const y = L - x,
        near = join * ss(L - 3.5, L - 1, x);
      //
      const feedIn = 0.15 + 0.85 * ss(0.5, 5.5, xb - Math.max(S.xa, isFinite(tail) ? mix(tail, rear, 0.5) : S.xa));
      r +=
        join *
        grown *
        (1 - 0.6 * Math.min(squash, 1)) *
        feedIn *
        (0.95 + 0.35 * Math.min(O1[0], 1.2) + 0.3 * Math.min(burst * 3, 1) + 0.08 * churnF) *
        Math.exp(-Math.max(y - 0.3, 0) / 1.1);
      if (squash > 0) {
        const bar = Math.exp(-(Math.max(y - 0.2, 0) ** 2) / (2 * sqH * sqH));
        r = Math.sqrt(r * r + bar * (sqA * (2 * r + 1.4)));
      }
      if (r > 2) r = 2 + 1.1 * Math.tanh((r - 2) / 1.1);
      oy *= 1 - near;
      oz *= 1 - near;
      const la = vn(sd, t * 1.7, 41),
        lb = vn(sd, t * 1.5, 42);
      const ya = Math.cos(M.ph[1]) * 0.1 * Math.min(squash, 1),
        yb = Math.sin(M.ph[1]) * 0.1 * Math.min(squash, 1);
      e3y = clamp(mix(e3y, 0.2 * la + ya, near), -0.25, 0.25);
      e3z = clamp(mix(e3z, 0.2 * lb + yb, near), -0.25, 0.25);
      e2y = mix(e2y, 0.14 * lb, near);
      e2z = mix(e2z, -0.14 * la, near);
      capB = mix(capB, 0.8, join);
    }
    if (M.bore) r = mix(Math.min(r, M.bore), r, ss(-0.5, 1.5, x + S.mouth));
    r *= vis * em;
    capB = Math.max(capB * em, 0.05);
    const capA =
      heavy > 0 && isFinite(tail)
        ? Math.max(Math.min(r * 1.1, span * 0.5), 0.05)
        : Math.max(Math.min(r, Math.max(xb - S.xa, 0) * 0.5), 0.05);
    const start = heavy > 0 ? Math.max(S.xa, rear) : S.xa;
    let rc = r;
    if (heavy > 0) rc = r * ss(0, 1.5, span); //
    const e = Math.min((x - start) / capA, (xb - x) / capB);
    let s2 = rc * rc * (e >= 1 ? 1 : e > 0 ? 2 * e - e * e : 2 * Math.max(e, -1) - 0.3);
    if (rc <= 0) s2 = -0.4;
    //
    for (const B of blobs) {
      if (B.r < 0.01) continue;
      const br = B.r * vis * em,
        a = br * B.e,
        b = br / Math.sqrt(B.e),
        d = (x - B.x) / a;
      if (d > 2.2 || d < -2.2) continue;
      const sb = b * b * (1 - d * d);
      const kk = 0.1 * (1 - ss(1.5, 6, tau)) + 0.02;
      const wgt = ss(-0.3, 0.1, sb - Math.max(s2, 0));
      oy = mix(oy, B.oy, wgt * pinch);
      oz = mix(oz, B.oz, wgt * pinch);
      e3y = mix(e3y, 0.08, wgt * pinch);
      e2y *= 1 - wgt * pinch;
      e2z *= 1 - wgt * pinch;
      const hh = Math.max(kk - Math.abs(s2 - sb), 0) / kk;
      s2 = Math.max(s2, sb) + hh * hh * kk * 0.25;
    }
    s2 = Math.max(s2, -0.6);
    A[i] = s2;
    W[o] = oy;
    W[o + 1] = oz;
    W[o + 2] = e2y;
    W[o + 3] = e2z;
    W[o + 4] = e3y;
    W[o + 5] = e3z;
    P[i * 12 + 7] = S.tempAt(f);
    P[i * 12 + 11] = clamp(1 / Math.max(r / Math.max(vis, 0.05), 0.6), 0.7, 1.6);
    E[i] = s2 > 0 ? Math.hypot(oy, oz) + Math.sqrt(s2) * (1 + 1.4 * Math.hypot(e2y, e2z) + Math.hypot(e3y, e3z)) : 0;
  }
  S.emerge = em;
  //
  let c = 0,
    i1 = 0;
  const lim = join > 0 ? L - 3.6 : x0 + (n - 1) * dx * 0.5;
  for (; i1 < n - 1 && x0 + (i1 + 1) * dx <= lim; i1++) c = Math.max(c, E[i1]);
  c = Math.max(c, E[i1]);
  S.split = lim > x0 + 2 ? x0 + i1 * dx - dx : -1e9;
  S.bound0 = c + 0.1;
}

//
//
//
//
function sloshTable(M, D) {
  const Q = M.pool,
    dt = 1 / 60,
    N = Math.ceil(Math.min(Math.max(Q.end - Q.t, 0.3) + 10, 40) / dt),
    sd = M.sd & 0xfffffff;
  const pace = clamp(M.pace * 1.2, 0.6, 2),
    T = new Float32Array(N * 5),
    w0 = 4.2 * pace;
  const W = [w0 * 1.3, w0, w0 * 0.82, w0 * 1.55, w0 * 1.25],
    Z = [0, 0, 0, 0, 0],
    V = [0, 0, 0, 0, 0];
  const side = rnd(sd, 0, 60) * 6.2832,
    ka = Math.cos(side),
    kb = Math.sin(side);
  let p0 = M.c(Q.t - dt),
    p1 = M.c(Q.t);
  const acc = [0, 0, 0],
    slowA = [0, 0, 0],
    J = [0, 0, 0],
    e = [0, 0, 0];
  const n2 = (x, r, k) => 0.75 * vn(sd, x * r * pace, k) + 0.45 * vn(sd, x * r * 1.9 * pace + 7, k + 20);
  for (let i = 0; i < N; i++) {
    const x = i * dt,
      t = Q.t + x,
      p2 = M.c(t + dt);
    for (let c = 0; c < 3; c++) e[c] = (p2[c] - 2 * p1[c] + p0[c]) / (dt * dt) / M.R;
    p0 = p1;
    p1 = p2;
    for (let c = 0; c < 3; c++) {
      acc[c] += (clamp(dot(e, D[c]), -4, 4) - acc[c]) * 0.1;
      //
      slowA[c] += (acc[c] - slowA[c]) * (dt / 0.7);
      J[c] = clamp((acc[c] - 0.7 * slowA[c]) * 2.5, -1.2, 1.2);
    }
    const hit = Math.exp(-x * 5) * 2.2;
    const rec = M.d.launch?.flow;
    const feed =
      ss(0.05, 0.4, x) * (1 - ss(Q.end - 0.3, Q.end + 0.05, t)) * (rec ? clamp(0.7 + 0.3 * rec(t), 0.8, 1.4) : 1);
    const rest = (1 - feed) * ss(0.3, 1, x) * 1.3 * Math.exp(-Math.max(t - Q.end, 0) / 3) * (1 - ss(4, 9, t - Q.end));
    const F = [
      hit + J[0] + feed * 2.2 * n2(x, 2.4, 61) + rest * 1.5 * n2(x, 1.5, 64),
      //
      hit * 0.9 * ka + 0.9 * J[0] * ka - 1.5 * J[1] + (feed * 2.8 + rest * 2) * n2(x, 2.0, 62),
      hit * 0.9 * kb + 0.9 * J[0] * kb - 1.5 * J[2] + (feed * 2.8 + rest * 2) * n2(x, 1.7, 63),
      -hit * 0.7 + 0.6 * J[0] + (feed * 2.5 + rest * 2) * n2(x, 3.1, 65),
      hit * 0.6 - 0.6 * J[0] + (feed * 2.5 + rest * 2) * n2(x, 2.6, 66),
    ];
    const damp = 0.3 + 0.5 * ss(1, 6, t - Q.end);
    for (let c = 0; c < 5; c++) {
      const w = W[c];
      V[c] += (w * w * (0.16 * F[c] - Z[c]) - 2 * damp * w * V[c]) * dt;
      Z[c] += V[c] * dt;
      T[i * 5 + c] = Z[c];
    }
  }
  return { T, N, dt };
}
const SL = [0, 0, 0, 0, 0];
//
export function sloshPool(M, S, t, m) {
  const Q = M.pool,
    heavy = M.st.hot.heavy * clamp(S.inst, 0, 1.4) * Math.min(Q.kick, 1.5),
    hv = Math.min(heavy, 1.2);
  if (!M._sl) M._sl = sloshTable(M, [S.ax, S.ux, S.uy]);
  const Z = M._sl,
    f = clamp((t - Q.t) / Z.dt, 0, Z.N - 1.001),
    i = f | 0,
    u = f - i;
  for (let c = 0; c < 5; c++) SL[c] = 0.3 * Math.tanh(mix(Z.T[i * 5 + c], Z.T[i * 5 + 5 + c], u) / 0.3) * heavy;
  const x = t - Q.t,
    rate = clamp(M.pace * 1.3, 0.6, 1.6);
  //
  S.size *= mix(1 - 0.4 * Math.min(hv, 1), 1, ss(0.03, 0.4, x * rate));
  const splat = ss(0.05, 0.4, x * rate) * Math.exp(-Math.max(x * rate - 0.55, 0) * 1.3);
  S.size *= 1 + 0.3 * hv * splat * (1 - M.Q.fill);
  //
  for (let k = 0; k < 11; k++) m[k] *= 0.3;
  const k = 0.5 + 0.5 * ss(0.1, 0.8, M.Q.fill);
  m[1] = -0.05 + 0.25 * SL[3];
  m[3] += 0.03 * k * Math.cos(M.ph[0]) + 0.3 * SL[1] + 0.2 * SL[4];
  m[4] += 0.03 * k * Math.sin(M.ph[0]) + 0.3 * SL[2] + 0.2 * SL[3];
  m[5] += 0.2 * SL[2];
  m[6] += 0.2 * SL[1]; //
  m[7] += 0.04 * k * Math.cos(M.ph[2]) + 0.5 * SL[3] - 0.15 * SL[2];
  m[8] += 0.04 * k * Math.sin(M.ph[2]) + 0.5 * SL[4] + 0.15 * SL[1];
  m[9] += 0.15 * SL[4];
  m[10] += 0.15 * SL[3];
  S.sloshY = 0.75 * SL[1] * k;
  S.sloshZ = 0.75 * SL[2] * k;
  const live = 1 - 0.5 * ss(0, 4, t - Q.end);
  S.lobe =
    M.st.hot.lobe *
    Math.min(S.inst, 1.5) *
    (0.035 * live + 0.1 * splat + 0.05 * Math.min(1, M.Q.ring)) *
    ss(0.03, 0.3, M.Q.fill);
  S.lobeT = rate * (0.3 * x + 1.6 * (Math.min(x, Q.end - Q.t) + 1.6 * (1 - Math.exp(-Math.max(t - Q.end, 0) / 1.6))));
  //
  const thick = 1 - ss(0.05, 0.4, x * rate);
  const st = Q.flat * 0.95 * (1 - 0.35 * splat) * (1 + 0.5 * thick * Math.min(hv, 1));
  return clamp(st * (1 + 1.0 * SL[0]), 0.17, Q.flat * (1.35 + 0.5 * thick));
}
