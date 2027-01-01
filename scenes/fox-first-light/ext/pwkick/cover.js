import { ss, rng } from './read.js';

const G = 9.81,
  HS = 20,
  N = 96;

const KP = 3.2,
  KQ = 1.1;

export function v3Items(B, mute, toW, dirW) {
  const R = rng(5),
    grains = [],
    puffs = [];
  const smp = (o, f) => {
    const w = B.sm[B.hd[o] + f],
      ex = B.hd[o + 19];
    return [
      B.hd[o + 16] + (ex * (w & 2047)) / 2047,
      B.hd[o + 17] + (ex * ((w >>> 11) & 1023)) / 1023,
      B.hd[o + 18] + (ex * (w >>> 21)) / 2047,
    ];
  };
  for (let i = 0; i < B.N; i++) {
    if (!mute[i]) continue;
    const o = HS * i,
      h = B.hd,
      c = h[o + 8],
      t = B.start[i] + B.t0,
      n = h[o + 2],
      hz = h[o + 3],
      life = (n - 1) / hz;
    if (c === 1) {
      const P = [];
      for (let j = 0; j < n; j++) P.push(...toW(smp(o, j)));
      puffs.push({ t, P, hz, life, a: h[o + 4], r0: h[o + 5], g: h[o + 6], dec: h[o + 7] });
    } else if (c === 3) {
      const cnt = Math.min(1, h[o + 12]) * 64,
        m = Math.ceil(cnt / 4),
        p0 = smp(o, 0),
        gy = toW(smp(o, 2))[1],
        packed = h[o + 10] === 4;
      const lag = packed ? 0 : h[o + 14];
      for (let j = 0; j < m; j++) {
        const u = R(),
          s = 1 - h[o + 15] * R() * (packed ? 0.3 : 1),
          sp = h[o + 13] * 1.3;
        const v = [h[o + 4] * s + R.g(sp), h[o + 5] * s + R.g(sp * 0.5), h[o + 6] * s + R.g(sp)];
        grains.push({
          p: toW([p0[0] + R.g(0.012), p0[1] + R.g(0.012), p0[2] + R.g(0.012)]),
          v: dirW(v),
          k: h[o + 7] * (1.3 - 0.4 * u),
          t: t + R() * lag,
          life: (life - lag) * (0.7 + 0.3 * R()),
          gy,
          u,
          w: cnt / m,
          size: 1,
          clear: 1,
          cover: 1,
        });
      }
    }
  }
  return { grains, puffs };
}

function before(p, e, c, r) {
  const tx = c[0] - e[0],
    ty = c[1] - e[1],
    tz = c[2] - e[2],
    dc = Math.hypot(tx, ty, tz) || 1;
  const qx = p[0] - e[0],
    qy = p[1] - e[1],
    qz = p[2] - e[2],
    al = (qx * tx + qy * ty + qz * tz) / dc;
  const off = (Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - al * al)) * dc) / Math.max(al, 0.1);
  return (1 - ss(-0.05, 0.2, al - dc)) * (1 - ss(r * 0.4, r * 1.9, off));
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

export function bodyShape(pose, gy) {
  const c = pose.c,
    h = pose.h || c,
    b0 = [c[0], Math.max(c[1], gy + 0.1), c[2]],
    b1 = [h[0], Math.max(h[1], gy + 0.08), h[2]];
  let bx = c[0] - h[0],
    bz = c[2] - h[2];
  const l = Math.hypot(bx, bz) || 1;
  bx /= l;
  bz /= l;
  const b2 = [c[0] + bx * 0.45, b0[1] - 0.03, c[2] + bz * 0.45];
  return {
    b0,
    b1,
    b2,
    S: [
      [b0, 0.17],
      [b1, 0.153],
      [mid(b0, b1), 0.17],
      [b2, 0.136],
      [mid(b0, b2), 0.17],
    ],
    gy,
  };
}
const beforeFox = (p, e, F) => {
  let m = 0;
  for (const [c, r] of F.S) {
    const v = before(p, e, c, r);
    if (v > m) m = v;
  }
  return m;
};

export function makeView(eye, F, ppm) {
  const c = [F.b0[0], F.gy + 0.08, F.b0[2]];
  let f = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
  const d = Math.hypot(...f) || 1;
  f = f.map((v) => v / d);
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rl, 0, r[2] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const cell = Math.max(0.012, 3 / ppm);
  const V = { eye, c, f, r, u, d, ppm, cell, F, hide: new Float32Array(N * N).fill(1e9), clr: new Float32Array(N * N) };
  for (let s = 0; s <= 16; s++) {
    const q = (s / 16) * 2,
      a = q < 1 ? F.b1 : F.b0,
      b = q < 1 ? F.b0 : F.b2,
      w = q < 1 ? q : q - 1,
      rad = q < 1 ? 0.1 : 0.1 - 0.05 * w;
    const p = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w],
      [x, y, z] = proj(V, p),
      R = rad / cell;
    for (let j = Math.max(0, Math.floor(y - R)); j <= Math.min(N - 1, y + R); j++)
      for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(N - 1, x + R); i++)
        if ((i - x) ** 2 + (j - y) ** 2 < R * R && z < V.hide[j * N + i]) V.hide[j * N + i] = z;
  }
  return V;
}
function proj(V, p) {
  const x = p[0] - V.eye[0],
    y = p[1] - V.eye[1],
    z = p[2] - V.eye[2],
    d = Math.max(0.2, x * V.f[0] + y * V.f[1] + z * V.f[2]),
    s = V.d / d / V.cell;
  return [N / 2 + (x * V.r[0] + y * V.r[1] + z * V.r[2]) * s, N / 2 + (x * V.u[0] + y * V.u[1] + z * V.u[2]) * s, d];
}

export function lay(V, items, t) {
  const P = new Float32Array(N * N),
    Q = new Float32Array(N * N),
    A = V.cell * V.cell;
  for (const g of items.grains) {
    const age = t - g.t;
    if (age <= 0 || age >= g.life) continue;
    const k = g.k,
      tv = -G / k,
      ex = Math.exp(-k * age),
      e = (1 - ex) / k;
    const y = g.p[1] + tv * age + (g.v[1] - tv) * e;
    if (y < g.gy) continue;
    const p = [g.p[0] + g.v[0] * e, y, g.p[2] + g.v[2] * e],
      [x, yy, z] = proj(V, p),
      i = x | 0,
      j = yy | 0;
    if (x < 0 || yy < 0 || i >= N || j >= N) continue;
    const o = j * N + i;
    if (z > V.hide[o]) continue;
    const fade = ss(0, 0.02, age) * (1 - ss(g.life * 0.65, g.life, age)) * ss(g.gy, g.gy + 0.025, y);
    const cov = Math.max(0, 1 - 0.9 * g.clear * beforeFox(p, V.eye, V.F));
    if (cov * fade < 0.02) continue;
    const ppm = (V.ppm * V.d) / z,
      sz = g.gain ? g.gain + (1 + (g.gain - 1) * 0.35 - g.gain) * ss(300, 650, ppm) : g.size,
      rad = (0.0005 + 0.0015 * g.u * g.u) * sz,
      rp = Math.min(4.5 * Math.max(sz, 1), Math.max((1.05 + 0.35 * g.u) * Math.min(sz, 2), rad * ppm * 1.3));
    const vx = g.v[0] * ex,
      vy = tv + (g.v[1] - tv) * ex,
      vz = g.v[2] * ex;
    const ml = Math.min(
      rp * 5,
      Math.hypot(vx * V.r[0] + vz * V.r[2], vx * V.u[0] + vy * V.u[1] + vz * V.u[2]) * ppm * Math.min(age, 1.2 / 240),
    );
    const hl = rp + ml / 2,
      a = Math.min(1, 0.95 * cov * fade * Math.pow(rp / hl, 0.55) * g.cover);
    const area = (1.7 * rp * rp + 1.4 * rp * ml) / (ppm * ppm);
    Q[o] += (g.w * (g.gain ? 1.4 : 1) * area * -Math.log(1 - Math.min(0.9, a * 0.8))) / A / 0.8;
  }
  for (const q of items.puffs) {
    const age = t - q.t;
    if (age <= 0 || age >= q.life) continue;
    const amt = q.a * ss(0, 0.06, age + 0.015) * Math.pow(1 - age / q.life, q.dec) * 1.2;
    if (amt < 1e-5) continue;
    const s = Math.min(q.P.length / 3 - 1, Math.round(age * q.hz)) * 3,
      p = [q.P[s], q.P[s + 1], q.P[s + 2]],
      [x, y, z] = proj(V, p);
    const r = Math.min(0.1375, Math.max(0.0375, (q.r0 + q.g * Math.sqrt(age + 0.005)) * 1.5)),
      R = r / V.cell,
      pk = (amt * 3) / (Math.PI * r * r);
    const low = 0.35 + 0.65 * ss(0, 0.1, p[1] - V.F.gy);
    const clr = 1 - 0.7 * beforeFox(p, V.eye, V.F) * (1 - ss(-0.15, 0.3, z - V.d));
    for (let j = Math.max(0, Math.floor(y - R)); j <= Math.min(N - 1, y + R); j++)
      for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(N - 1, x + R); i++) {
        const w = 1 - ((i - x) ** 2 + (j - y) ** 2) / (R * R);
        if (w <= 0) continue;
        const o = j * N + i;
        P[o] += pk * w * w * low * clr * (z > V.hide[o] ? 0.2 : 1);
      }
  }
  return { P, Q, A };
}

export function covered(L, gp = 1, gq = 1, thr = 0.08) {
  let n = 0;
  const { P, Q } = L;
  for (let o = 0; o < P.length; o++) {
    let tp = P[o] * gp * KP;
    const tq = Q[o] * gq * KQ;
    if (tp + tq < 0.03) continue;
    if (tp > 0) {
      const e = 1 - Math.exp((-tp * 10) / 6),
        bd = Math.min(1, Math.max(0, (e - 0.3) / 0.7));
      tp *= 0.18 + 1.5 * bd * bd * (3 - 2 * bd);
      tp = 1.35 * (1 - Math.exp(-tp / 1.35));
    }
    const a = 1 - Math.exp(-(tp + tq));
    n += ss(thr * 0.6, thr * 1.6, a);
  }
  return n * L.A;
}

export function samples(sets, env, most = 16) {
  if (!env.pose) return [];
  const act = new Set();
  for (const items of sets) {
    for (const q of items.puffs) act.add(Math.floor((q.t + 0.1) * 10));
    for (let i = 0; i < items.grains.length; i += 6) act.add(Math.floor((items.grains[i].t + 0.1) * 10));
  }
  const ts = [...act].sort((a, b) => a - b);
  if (!ts.length) return [];
  const out = [],
    n = Math.min(most, Math.max(8, ts.length));
  for (let i = 0; i < n; i++) {
    const t = ts[Math.floor(((i + 0.5) / n) * ts.length)] / 10 + 0.02 + 0.06 * ((i * 0.618) % 1),
      pose = env.pose(t);
    if (!pose?.c) continue;
    const F = bodyShape(pose, env.top(pose.c[0], pose.c[2]));
    const views = [];
    const cam = env.cam?.(t);
    if (cam?.position) {
      const d = Math.hypot(cam.position[0] - F.b0[0], cam.position[1] - F.b0[1], cam.position[2] - F.b0[2]);
      views.push({
        kind: 0,
        V: makeView(cam.position, F, 360 / Math.tan(((cam.fovY || 30) * Math.PI) / 360) / Math.max(d, 0.5)),
      });
    }
    let bx = F.b2[0] - F.b0[0],
      bz = F.b2[2] - F.b0[2];
    const l = Math.hypot(bx, bz) || 1;
    bx /= l;
    bz /= l;
    for (const sd of [1, -1]) {
      const bk = i % 2 ? 0.5 : 0,
        ex = -bz * sd * 1.35 + bx * bk,
        ez = bx * sd * 1.35 + bz * bk;
      views.push({
        kind: 1,
        V: makeView([F.b0[0] + ex, F.gy + 0.75, F.b0[2] + ez], F, 360 / Math.tan((19 * Math.PI) / 180) / 1.5),
      });
    }
    out.push({ t, views });
  }
  return out;
}
export function layAll(S, items) {
  const res = [[], []];
  for (const s of S) {
    const sub = {
      grains: items.grains.filter((g) => s.t > g.t && s.t < g.t + g.life),
      puffs: items.puffs.filter((q) => s.t > q.t && s.t < q.t + q.life),
    };
    for (const v of s.views) res[v.kind].push(lay(v.V, sub, s.t));
  }
  return res;
}
export const total = (L, gp, gq) => L.reduce((a, l) => a + covered(l, gp, gq), 0);
