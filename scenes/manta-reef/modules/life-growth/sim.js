import { LINKS } from './shaders.js';

export const HZ = 10;

export const KINDS = {
  tentacle: { L: 0.3, D: 0.02, ca: 6, taper: 0.3, zeta: 0.3, amp: 1.75 },
  arm: { L: 0.5, D: 0.03, ca: 5, taper: 0.3, zeta: 0.3, amp: 1.8 },
  tree: { L: 1.2, D: 0.15, ca: 3, taper: 0.3, zeta: 0.3, amp: 1.5 },
  limb: { L: 0.3, D: 0.03, ca: 3, taper: 0.4, zeta: 0.3, amp: 1.5 },
  stem: { L: 0.4, D: 0.15, ca: 1.5, taper: 0.4, zeta: 0.35, amp: 1.5 },
  leather: { L: 0.5, D: 0.3, ca: 1.0, taper: 0.4, zeta: 0.4, amp: 1.15 },
  polyp: { L: 0.1, D: 0.01, ca: 8, taper: 0.5, zeta: 0.5, amp: 1.4 },
};
const RHO = 1025,
  CD = 1.2,
  CM = 1.0,
  U0 = 0.45;

export function rod(K, vary = 1, gain = 1) {
  const N = LINKS,
    l = K.L / N,
    A = (Math.PI * K.D * K.D) / 4;
  const m = RHO * A * (1 + CM) * l;
  const cd = 0.5 * RHO * CD * K.D * l;
  const EI = (0.5 * RHO * CD * K.D * U0 * U0 * K.L ** 3) / ((K.ca * gain) / (vary * vary));
  const k = [],
    c = [];
  for (let i = 0; i < N; i++) {
    const e = EI * (1 + (K.taper - 1) * (i / (N - 1)));
    const ki = e / l;
    k.push(ki);
    c.push(2 * K.zeta * Math.sqrt(ki * m * l * l));
  }
  return { N, l, m, cd, mi: RHO * A * (1 + CM) * l, k, c };
}

export function simulate(R, W, M, T, out, base, amp, warm = 6) {
  const { N, l, m, cd, mi, k, c } = R,
    sub = 6,
    dt = T / (M * sub),
    total = M * sub;
  const D = new Float64Array(N * 3),
    V = new Float64Array(N * 3),
    F = new Float64Array(N * 3),
    U = [0, 0, 0],
    Acc = [0, 0, 0];
  for (let i = 0; i < N; i++) D[i * 3 + 1] = 1;
  const I = m * l * l * 0.5;
  let st = 0,
    sv = 0;
  for (let q = -Math.round(warm / dt); q < total; q++) {
    const s = (((q % total) + total) % total) / sub,
      i0 = Math.floor(s),
      i1 = (i0 + 1) % M,
      f = s - i0,
      h = T / M;
    for (let e = 0; e < 3; e++) {
      const a = W[i0 * 3 + e],
        b = W[i1 * 3 + e];
      U[e] = a + (b - a) * f;
      Acc[e] = (b - a) / h;
    }
    let axial = 0;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      let rx = U[0] - V[j],
        ry = U[1] - V[j + 1],
        rz = U[2] - V[j + 2];
      const rt = rx * D[j] + ry * D[j + 1] + rz * D[j + 2];
      rx -= rt * D[j];
      ry -= rt * D[j + 1];
      rz -= rt * D[j + 2];
      const sp = Math.hypot(rx, ry, rz),
        g = cd * sp;
      const at = Acc[0] * D[j] + Acc[1] * D[j + 1] + Acc[2] * D[j + 2];
      axial += Math.abs(rt) * sp * cd * 0.1 + Math.max(0, at) * mi;
      F[j] = g * rx + mi * (Acc[0] - at * D[j]);
      F[j + 1] = g * ry + mi * (Acc[1] - at * D[j + 1]);
      F[j + 2] = g * rz + mi * (Acc[2] - at * D[j + 2]);
    }
    let fx = 0,
      fy = 0,
      fz = 0;
    for (let i = N - 1; i >= 0; i--) {
      const j = i * 3;
      fx += F[j];
      fy += F[j + 1];
      fz += F[j + 2];
      const lever = l * (0.5 + (N - 1 - i) * 0.6);
      const px = i ? D[j - 3] : 0,
        py = i ? D[j - 2] : 1,
        pz = i ? D[j - 1] : 0;
      const dp = px * D[j] + py * D[j + 1] + pz * D[j + 2],
        th = Math.acos(Math.max(-1, Math.min(1, dp)));
      let bx = px - dp * D[j],
        by = py - dp * D[j + 1],
        bz = pz - dp * D[j + 2];
      const bl = Math.hypot(bx, by, bz) || 1;
      const mb = (k[i] * th) / bl;
      const df = fx * D[j] + fy * D[j + 1] + fz * D[j + 2];
      const tx = (fx - df * D[j]) * lever + bx * mb,
        ty = (fy - df * D[j + 1]) * lever + by * mb,
        tz = (fz - df * D[j + 2]) * lever + bz * mb;
      const Ii = I * (1 + (N - 1 - i) * 1.5);
      const sp = Math.hypot(U[0] - V[j], U[1] - V[j + 1], U[2] - V[j + 2]);
      const damp = 1 / (1 + dt * ((c[i] + cd * sp * l * l * 0.5) / Ii) + (dt * dt * k[i]) / Ii);
      const w0 = i ? V[j - 3] : 0,
        w1 = i ? V[j - 2] : 0,
        w2 = i ? V[j - 1] : 0;
      let vx = (V[j] - w0 + (dt * tx * l) / Ii) * damp,
        vy = (V[j + 1] - w1 + (dt * ty * l) / Ii) * damp,
        vz = (V[j + 2] - w2 + (dt * tz * l) / Ii) * damp;
      const vd = vx * D[j] + vy * D[j + 1] + vz * D[j + 2];
      vx -= vd * D[j];
      vy -= vd * D[j + 1];
      vz -= vd * D[j + 2];
      let nx = D[j] + (vx * dt) / l,
        ny = Math.max(0.15, D[j + 1] + (vy * dt) / l),
        nz = D[j + 2] + (vz * dt) / l;
      const nl = Math.hypot(nx, ny, nz);
      D[j] = nx / nl;
      D[j + 1] = ny / nl;
      D[j + 2] = nz / nl;
      V[j] = w0 + vx;
      V[j + 1] = w1 + vy;
      V[j + 2] = w2 + vz;
    }
    const load = Math.min(1.5, axial / (cd * U0 * U0 * 0.15 + 1e-9));
    sv = (sv + dt * 30 * (load - 0.5 - st)) / (1 + dt * 4 + dt * dt * 30);
    st += sv * dt;
    if (q >= 0 && q % sub === 0) {
      const b = base + (q / sub) * N * 4;
      let x = 0,
        z = 0;
      for (let i = 0; i < N; i++) {
        x += D[i * 3] / N;
        z += D[i * 3 + 2] / N;
        out[b + i * 4] = x * amp;
        out[b + i * 4 + 1] = 0;
        out[b + i * 4 + 2] = z * amp;
        out[b + i * 4 + 3] = st;
      }
    }
  }
}

export function localFlow(d, flow, axis) {
  const ex = d.ex ?? 1,
    n = d.n || [0, 1, 0],
    sp = 0.25;
  return (x, y, z, t, o, T) => {
    flow(x, y, z, t, o);
    let u = o[0] * ex,
      v = o[1] * ex,
      w = o[2] * ex;
    const dn = u * n[0] + v * n[1] + w * n[2];
    u -= 0.6 * dn * n[0];
    v -= 0.6 * dn * n[1];
    w -= 0.6 * dn * n[2];
    const mag = Math.hypot(u, w);
    const s = x * axis[0] + z * axis[2],
      q = -x * axis[2] + z * axis[0];
    const k1 = (2 * Math.PI * 5) / (sp * T * 1.0),
      ph = (2 * Math.PI * t) / T;
    const a1 = Math.sin(k1 * 0.6 * s - 3 * ph + 0.8 * q),
      a2 = Math.sin(k1 * 1.2 * s - 6 * ph - 1.3 * q + 1.7),
      a3 = Math.cos(k1 * 1.8 * s - 9 * ph + 2.1 * q);
    const e = 0.12 + 0.35 * mag,
      across = e * (0.6 * a1 + 0.5 * a2 + 0.35 * a3) * 1.3,
      along = e * 0.4 * Math.cos(k1 * 1.2 * s - 6 * ph + q);
    o[0] = u - axis[2] * across + axis[0] * along;
    o[1] = v + 0.3 * e * a3;
    o[2] = w + axis[0] * across + axis[2] * along;
    return o;
  };
}

export const GUSTS = [
  [1.6, -4.4, 0.6, 0.5, 0.5],
  [10.5, -6.3, 0.9, 0.5, -0.4],
  [17.2, 5.7, 2.1, 0.5, 0.9],
  [24.0, 4, -0.4, 0.5, -0.5],
  [30.8, -4.3, -7.6, 0.5, 0.6],
];
const GUST_C = 5;
export function gust(x, z, t, T, axis, o) {
  for (const [t0, gx, gz, v, turn] of GUSTS) {
    const s = (x - gx) * axis[0] + (z - gz) * axis[2];
    const a = (((t - t0 - s / GUST_C) % T) + T) % T;
    if (a > 4) continue;
    const e = a < 0.35 ? Math.sin((a / 0.35) * 1.5708) ** 2 : Math.exp(-(a - 0.35) / 0.7) * Math.min(1, (4 - a) / 1);
    const c = Math.cos(turn),
      n = Math.sin(turn);
    o[0] += v * e * (axis[0] * c - axis[2] * n);
    o[2] += v * e * (axis[0] * n + axis[2] * c);
  }
  return o;
}

export function bakeMotion(drivers, flow, T, axis = [0.825, 0, 0.565]) {
  const M = Math.round(T * HZ),
    out = new Float32Array(drivers.length * M * LINKS * 4),
    W = new Float64Array(M * 3),
    o = [0, 0, 0];
  drivers.forEach((d, di) => {
    const K = KINDS[d.kind] || KINDS.stem,
      lf = localFlow(d, flow, axis);
    for (let i = 0; i < M; i++) {
      lf(d.p[0], d.p[1], d.p[2], (i * T) / M, o, T);
      gust(d.p[0], d.p[2], (i * T) / M, T, axis, o);
      W[i * 3] = o[0];
      W[i * 3 + 1] = o[1] * 0.5;
      W[i * 3 + 2] = o[2];
    }
    simulate(rod(K, d.vary ?? 1, d.gain ?? 1), W, M, T, out, di * M * LINKS * 4, K.amp);
  });
  return { data: out, M };
}
