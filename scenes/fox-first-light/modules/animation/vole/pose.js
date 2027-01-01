import { X0, TAIL_ROOT } from './mesh.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a, f = [1, 0, 0]) => {
  const l = len3(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : f.slice();
};
const vec = (a) => [+a[0] || 0, +a[1] || 0, +a[2] || 0];
const perp = (a, d) => mad(a, d, -dot(a, d));
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const UP = [0, 1, 0];

export const NT = 10,
  NB = 9,
  NJ = NT + NB;
const DT = 1 / 30,
  K = 22;

function springKernel(hz, zeta, delay = 0) {
  const w0 = 2 * Math.PI * hz,
    N = K - 1,
    h = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const tau = i * DT - delay;
    if (tau <= 0) continue;
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    h[i] = Math.exp(-zeta * w0 * tau) * Math.sin(wd * tau) * (1 - sm(0.65, 1, i / N));
  }
  let tot = 0;
  for (const v of h) tot += v * DT;
  for (let i = 0; i <= N; i++) h[i] /= tot;
  const k = new Float64Array(K + 1);
  for (let i = 1; i < K; i++) {
    const g = -h[i] / DT / 9.81;
    k[i - 1] += g;
    k[i] -= 2 * g;
    k[i + 1] += g;
  }
  let sum = 0;
  for (let i = 1; i < K; i++) sum += h[i] * DT;
  return k.map((v) => v / sum);
}
const KB = springKernel(4.2, 0.45),
  KT1 = springKernel(3.0, 0.38),
  KT2 = springKernel(2.4, 0.35, 0.04);
const soft = (v, m) => {
  const l = len3(v);
  return l > 1e-9 ? mul(v, (m * Math.tanh(l / m)) / l) : v;
};

export function makeRig(mesh, world) {
  const { len, r, tail } = mesh.size;
  const rootX = (X0 + TAIL_ROOT) * len,
    tipX = rootX - (tail + TAIL_ROOT * len),
    noseX = (X0 + 1) * len,
    pivX = 0.03 * len;
  const jx = new Float64Array(NJ);
  for (let i = 0; i < NT; i++) jx[i] = tipX + ((rootX - tipX) * i) / NT;
  for (let i = 0; i < NB; i++) jx[NT + i] = rootX + ((noseX - rootX) * i) / (NB - 1);
  const jc = NT + Math.round(((pivX - rootX) / (noseX - rootX)) * (NB - 1));
  const n = mesh.vertexCount,
    b0 = new Uint8Array(n),
    bw = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const x = Math.min(noseX, Math.max(tipX, mesh.attr[v * 4 + 3]));
    let i = 0;
    while (i < NJ - 2 && x > jx[i + 1]) i++;
    b0[v] = i;
    bw[v] = Math.min(1, Math.max(0, (x - jx[i]) / (jx[i + 1] - jx[i])));
  }
  function sample(prey, t) {
    const s = prey.at(t);
    return s && s.p && s.d && Number.isFinite(s.p[0] + s.p[1] + s.p[2]) ? s : null;
  }
  const heldOf = (s, e) => {
    if (s.held !== undefined && s.held !== null) return Math.min(1, Math.max(0, +s.held || 0));
    return e?.mouth ? 1 - sm(0.09, 0.16, len3(sub(s.p, e.mouth))) : 1;
  };
  function frameUp(prey, t, d, e, held) {
    let ref = perp(UP, d);
    const steep = sm(0.75, 0.97, Math.abs(d[1]));
    if (steep > 0) {
      let hz = [0, 0, 0];
      for (const o of [0.1, 0.2, 0.35, 0.5, 0.75, 1.0])
        for (const sg of [-1, 1]) {
          const s = sample(prey, t + sg * o);
          if (!s) continue;
          const q = norm(vec(s.d)),
            h = [q[0], 0, q[2]];
          hz = mad(hz, h, len3(h) / (0.3 + o));
        }
      const sgn = d[1] > 0 ? -1 : 1;
      let fb = mul(hz, sgn * 0.35);
      const f = e?.fwd || e?.headFwd;
      if (f) fb = mad(fb, [f[0], 0, f[2]], 0.08);
      fb = mad(fb, [0.6, 0, 0.8], 0.01);
      ref = mad(ref, perp(fb, d), steep);
    }
    if (held > 0 && e?.headFwd) {
      const f = norm(vec(e.headFwd), [1, 0, 0]),
        side = cross(f, UP);
      if (len3(side) > 0.2) ref = mad(ref, perp(norm(cross(norm(side), f)), d), 0.6 * held * (1 - steep));
    }
    let u = perp(ref, d);
    if (len3(u) < 1e-6) u = perp(Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], d);
    return norm(u);
  }
  function pose(t) {
    const fox = world.fox?.evaluate ? world.fox : world.motion,
      prey = world.fox?.prey || world.motion?.prey;
    if (!prey || typeof prey.at !== 'function') return null;
    const s = sample(prey, t);
    if (!s) return null;
    const vis = s.v === undefined || s.v === null ? 1 : Math.min(1, Math.max(0, +s.v || 0));
    if (vis < 0.02) return null;
    const p = vec(s.p),
      d = norm(vec(s.d));
    const e = typeof fox?.evaluate === 'function' ? fox.evaluate(t) : null;
    const H = [p],
      hasHeld = s.held !== undefined && s.held !== null;
    let heldSum = heldOf(s, e),
      heldW = 1,
      last = 0,
      vel = [0, 0, 0],
      gap = false;
    for (let i = 1; i <= K; i++) {
      const q = gap ? null : sample(prey, t - i * DT);
      if (q) {
        const qp = vec(q.p);
        if (len3(sub(qp, H[i - 1])) > 12 * DT + 0.05) gap = true;
        else {
          H.push(qp);
          last = i;
          if (hasHeld && i <= 6) {
            const w = 1 - i / 7;
            heldSum += w * heldOf(q, null);
            heldW += w;
          }
          continue;
        }
      }
      gap = true;
      if (i === last + 1 && last >= 1) {
        const m = Math.min(2, last);
        vel = mul(sub(H[last], H[last - m]), 1 / m);
      }
      H.push(add(H[i - 1], vel));
    }
    const held = heldSum / heldW;
    const up = frameUp(prey, t, d, e, held),
      side = cross(d, up);
    const swing = (k) => {
      let x = 0,
        y = 0,
        z = 0;
      for (let i = 0; i <= K; i++) {
        const q = H[i],
          w = k[i];
        x += w * (q[0] - p[0]);
        y += w * (q[1] - p[1]);
        z += w * (q[2] - p[2]);
      }
      return [x, y, z];
    };
    let free = 1;
    const th = world.terrain?.height;
    if (typeof th === 'function' && held < 1) {
      const g = th.call(world.terrain, p[0], p[2]);
      if (Number.isFinite(g)) free = 1 - (1 - held) * (1 - sm(1.0 * r, 3.0 * r, p[1] - g));
    }
    const felt = (k, gain, max) => {
      const sw = soft(mul(swing(k), gain), max);
      let g = add([0, -1, 0], sw);
      g = mul(g, (0.55 + 0.45 * held) * (0.15 + 0.85 * free));
      return g;
    };
    const gB = felt(KB, 0.7, 0.9),
      gT1 = felt(KT1, 0.9, 1.3),
      gT2 = felt(KT2, 1.0, 1.4);
    const tG1 = [gT1[0], Math.min(0.6, gT1[1]), gT1[2]],
      tG2 = [gT2[0], Math.min(0.6, gT2[1]), gT2[2]];
    const P = new Array(NJ),
      F = new Array(NJ);
    P[jc] = p;
    const walk = (step, count) => {
      let cur = P[jc];
      for (let k = 1; k <= count; k++) {
        const i = jc + step * k,
          dl = Math.abs(jx[i] - jx[i - step]),
          u = (k - 0.5) / count;
        const bend = (step > 0 ? 0.75 : 0.85) * Math.pow(Math.min(1, u * 1.25), 1.3);
        const g = step > 0 ? mad(gB, side, 0.18 * held) : mad(gB, side, -0.1 * held);
        const dir = norm(mad(mul(d, step), g, bend));
        cur = mad(cur, dir, dl);
        P[i] = cur;
      }
    };
    walk(1, NJ - 1 - jc);
    walk(-1, jc - NT);
    let cur = P[NT],
      dir = norm(sub(P[NT], P[NT + 1]));
    const back = dir;
    for (let k = 1; k <= NT; k++) {
      const i = NT - k,
        dl = jx[i + 1] - jx[i],
        u = (k - 0.5) / NT;
      const g = add(mul(tG1, 1 - u), mul(tG2, u));
      const pull = 0.3 + 2.2 * Math.pow(u, 1.2);
      const curl = mad(mul(side, 0.35 * Math.sin(u * 4.0 - 0.6)), up, -0.15);
      let want = add(add(mul(back, 1), curl), mul(g, pull));
      const along = -dot(want, back);
      if (along > -0.25) want = mad(want, back, along + 0.25);
      if (dot(g, back) < -0.3) want = mad(want, up, -0.9 * (-dot(g, back) - 0.3));
      dir = norm(add(mul(dir, 0.35), mul(norm(want, dir), 0.65)));
      cur = mad(cur, dir, dl);
      P[i] = cur;
    }
    for (let i = 0; i < NJ; i++) F[i] = norm(sub(P[Math.min(NJ - 1, i + 1)], P[Math.max(0, i - 1)]), d);
    const J = new Float32Array(NJ * 14);
    const put = (i, U) => {
      const T = F[i],
        u = norm(perp(U, T), norm(perp(side, T), up)),
        S = cross(T, u);
      const dist = (jx[i] - jx[jc]) / (0.16 * len),
        sq = 1 - 0.09 * held * Math.exp(-dist * dist * 1.5) * (i >= NT ? 1 : 0);
      J.set(
        [P[i][0], P[i][1], P[i][2], T[0], T[1], T[2], u[0], u[1], u[2], S[0], S[1], S[2], sq, 1 + (1 - sq) * 0.5],
        i * 14,
      );
      return u;
    };
    let U = put(jc, up),
      U2 = U;
    for (let i = jc + 1; i < NJ; i++) U2 = put(i, U2);
    for (let i = jc - 1; i >= 0; i--) U = put(i, U);
    return { p, d, up, vis, held, J };
  }
  function rows(st, out, o = 0) {
    const J = st.J;
    for (let j = 0; j < NJ; j++)
      for (let k = 0; k < 3; k++, o += 4) {
        const q = j * 14 + k,
          a = J[q + 3];
        out[o] = a;
        out[o + 1] = J[q + 6] * J[j * 14 + 12];
        out[o + 2] = J[q + 9] * J[j * 14 + 13];
        out[o + 3] = J[q] - a * jx[j];
      }
    return out;
  }
  function skin(st, out) {
    const M = rows(st, new Float32Array(NJ * 12)),
      V = mesh.pos,
      N = mesh.nrm;
    for (let v = 0; v < n; v++)
      for (let k = 0; k < 3; k++) {
        let p = 0,
          m = 0;
        for (let c = 0; c < 2; c++) {
          const o = (b0[v] + c) * 12 + k * 4,
            w = c ? bw[v] : 1 - bw[v],
            i = v * 3;
          p += w * (M[o] * V[i] + M[o + 1] * V[i + 1] + M[o + 2] * V[i + 2] + M[o + 3]);
          m += w * (M[o] * N[i] + M[o + 1] * N[i + 1] + M[o + 2] * N[i + 2]);
        }
        out[v * 8 + k] = p;
        out[v * 8 + 4 + k] = m;
      }
    for (let v = 0; v < n; v++) {
      const o = v * 8 + 4,
        l = Math.hypot(out[o], out[o + 1], out[o + 2]) || 1;
      for (let k = 0; k < 3; k++) out[o + k] /= l;
    }
    return out;
  }
  return { pose, rows, skin, joint: b0, weight: bw, ROWS: NJ * 3 };
}
