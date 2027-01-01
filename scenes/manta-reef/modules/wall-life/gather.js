import { ASP, SEA, cl, ss, wrapA, proj, blur } from './world.js';
import { BHZ, CH } from './school.js';

export const GATHER = {
  on: 1,
  pull: 0.92,
  rim: 1.3,
  parts: 3,
  split: 420,
  lane: 0.7,
  low: -0.7,
  clear: 8,
  most: 7,
  reach: 0.32,
  blend: 6,
  step: 4.5,
};

const centre = (g, idx, k, o) => {
  let x = 0,
    y = 0,
    z = 0;
  const st = Math.max(1, (idx.length / 40) | 0);
  let c = 0;
  for (let j = 0; j < idx.length; j += st) {
    const a = (idx[j] * g.K + k) * CH;
    x += g.D[a];
    y += g.D[a + 1];
    z += g.D[a + 2];
    c++;
  }
  o[0] = x / c;
  o[1] = y / c;
  o[2] = z / c;
  return o;
};

export function gatherSchools(V, groups, opt = {}) {
  const O = { ...GATHER, ...opt };
  if (!O.on) return [];
  const report = [],
    taken = [];
  const units = [];
  for (const g of groups) {
    if (g.n < 20) continue;
    const stream = g.spec ? !!g.spec.stream : g.n > 600 || /river/.test(g.id);
    const parts = stream ? O.parts : g.n > O.split ? 2 : 1;
    for (let p = 0; p < parts; p++) {
      const idx = [];
      for (let i = Math.floor((p * g.n) / parts); i < Math.floor(((p + 1) * g.n) / parts); i++) idx.push(i);
      units.push({ g, idx, parts, p });
    }
  }
  for (const U of units) {
    const { g, idx } = U,
      K = g.K,
      D = g.D;
    const C = [0, 1, 2].map(() => new Float64Array(K)),
      c = [0, 0, 0];
    for (let k = 0; k < K; k++) {
      centre(g, idx, k, c);
      for (let a = 0; a < 3; a++) C[a][k] = c[a];
    }
    const S = C.map((A) => blur(A, 4, 1));
    let sx = 0,
      sy = 0,
      cnt = 0;
    for (let k = 0; k < K; k += 24)
      for (let j = 0; j < idx.length; j += 3) {
        const a = (idx[j] * K + k) * CH;
        sx += (D[a] - S[0][k]) ** 2 + (D[a + 2] - S[2][k]) ** 2;
        sy += (D[a + 1] - S[1][k]) ** 2;
        cnt++;
      }
    const rh = Math.sqrt(sx / cnt) || 1,
      rv = Math.sqrt(sy / cnt) || 1;
    const pull = U.parts > 1 ? O.pull * 0.9 : O.pull;
    for (const i of idx)
      for (let k = 0; k < K; k++) {
        const a = (i * K + k) * CH,
          dx = D[a] - S[0][k],
          dy = D[a + 1] - S[1][k],
          dz = D[a + 2] - S[2][k];
        const r = Math.sqrt((dx * dx + dz * dz) / (rh * rh) + (dy * dy) / (rv * rv)) / 1.2;
        const f = r > O.rim ? (O.rim + (r - O.rim) * 0.4) / r : 1;
        const s = pull * f;
        D[a] = S[0][k] + dx * s;
        D[a + 1] = S[1][k] + dy * s;
        D[a + 2] = S[2][k] + dz * s;
      }
    U.S = S;
    U.R = rh * pull * 1.3;
    U.H = rv * pull * 1.3;
    let L = 0;
    for (const i of idx) L += g.L[i];
    U.L = L / idx.length;
  }
  const q = [0, 0, 0];
  const at = (U, t) => {
    const k = cl(Math.round(t * BHZ), 0, U.g.K - 1);
    return [U.S[0][k], U.S[1][k], U.S[2][k]];
  };
  const cost = (U, s, o) => {
    let c = 0,
      n = 0;
    for (let t = s.t0 + 0.4; t < s.t1; t += 1.0) {
      const v = V.view(t),
        p = at(U, t),
        x = p[0] + o[0],
        y = p[1] + o[1],
        z = p[2] + o[2];
      n++;
      for (const M of V.bodies) {
        const b = V.body(M.b, t),
          d = Math.hypot(b[0] - x, b[1] - y, b[2] - z) - U.R - M.span * 0.5;
        if (d < 1.5) c += (1.5 - d) * 4;
      }
      const dc = Math.hypot(v.p[0] - x, v.p[1] - y, v.p[2] - z) - U.R;
      const near = Math.max(6, (U.L * 540) / (55 * v.ty));
      if (dc < near) c += (near - dc) * 3;
      for (const [ex, ey, ez] of [
        [0, 0, 0],
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0, -1, 0],
      ]) {
        const X = x + ex * U.R * 0.8,
          Y = y + ey * U.H,
          Z = z + ez * U.R * 0.8;
        const r = V.rock(X, Y, Z);
        if (r < 0.6) c += (0.6 - r) * 3;
        const h = Y - V.top(X, Z);
        if (h < 0.3) c += (0.3 - h) * 3;
      }
      if (y > SEA - 2) c += (y - SEA + 2) * 3;
      proj(v, x, y, z, q);
      if (q[2] < 2 || q[2] > 50) {
        c += 1;
        continue;
      }
      const sc = q[2] * v.ty,
        rx = U.R / sc,
        ry = U.H / sc;
      c += 4 * ss(ASP - 0.45, ASP + 0.3, Math.abs(q[0])) + 3 * ss(0.75, 1.2, Math.abs(q[1]));
      if (V.hidden(v.p, x, y, z)) c += 4;
      else c += 1.5 * (1 - V.open(v.p, x, y, z));
      const inLane =
        cl((O.lane + rx * 0.7 - Math.abs(q[0])) / Math.max(0.3, rx), 0, 1.5) *
        ss(O.low - 0.2, O.low + 0.2, q[1] + ry * 0.5);
      c += O.clear * inLane;
      for (const m of v.m) {
        const d = Math.hypot(
          (q[0] - m.x) / (m.rx + rx * 0.8 + 0.1),
          (q[1] - m.y) / (Math.min(m.ry, 0.6) + ry * 0.8 + 0.1),
        );
        if (d < 1) c += (1 - d) * (m.b ? 3 : q[2] < m.z + 12 ? 12 : 5);
      }
      for (const T of taken) {
        const w = T.pos(t);
        if (!w) continue;
        const d = Math.hypot(w[0] - x, w[1] - y, w[2] - z) - (T.R + U.R) * 0.8;
        if (d < 0) c -= d * 1.5;
      }
    }
    return c / Math.max(1, n);
  };
  units.sort((a, b) => b.idx.length - a.idx.length);
  for (const U of units) {
    const { g, idx } = U,
      K = g.K;
    const offs = [];
    let prev = [0, 0, 0];
    for (const s of V.shots) {
      const tm = 0.5 * (s.t0 + s.t1),
        v = V.view(tm),
        p = at(U, tm);
      proj(v, p[0], p[1], p[2], q);
      const most = Math.min(O.most, Math.max(2.5, O.reach * Math.max(q[2], 8)));
      const rl = Math.hypot(v.r[0], v.r[2]) || 1,
        rx = v.r[0] / rl,
        rz = v.r[2] / rl;
      const cands = [[0, 0, 0], prev];
      for (const f of [0.35, 0.65, 1])
        for (const sd of [-1, 1])
          for (const up of [0, -0.25, 0.3]) cands.push([rx * sd * f * most, up * most * 0.8, rz * sd * f * most]);
      cands.push([0, -0.3 * most, 0], [0, 0.3 * most, 0]);
      let best = prev,
        bc = 1e9;
      for (let o of cands) {
        let jump = offs.length ? Math.hypot(o[0] - prev[0], o[1] - prev[1], o[2] - prev[2]) : 0;
        if (jump > O.step) {
          const k = O.step / jump;
          o = o.map((e, i) => prev[i] + (e - prev[i]) * k);
          jump = O.step;
        }
        const c = cost(U, s, o) + 0.12 * Math.hypot(...o) + 0.35 * jump;
        if (c < bc) {
          bc = c;
          best = o;
        }
      }
      offs.push(best);
      prev = best;
    }
    const T = [0, 1, 2].map(() => new Float64Array(K));
    for (let k = 0; k < K; k++) {
      const o = offs[V.shotAt(k / BHZ).i];
      for (let a = 0; a < 3; a++) T[a][k] = o[a];
    }
    const E = T.map((A) => blur(A, (O.blend * BHZ) / 2, 2));
    taken.push({
      R: U.R,
      pos: (t) => {
        const k = cl(Math.round(t * BHZ), 0, K - 1);
        return [U.S[0][k] + E[0][k], U.S[1][k] + E[1][k], U.S[2][k] + E[2][k]];
      },
    });
    const turn = new Float64Array(K);
    for (let k = 0; k < K; k++) {
      const a = Math.max(0, k - 6),
        b = Math.min(K - 1, k + 6);
      const vx = U.S[0][b] - U.S[0][a],
        vz = U.S[2][b] - U.S[2][a],
        wx = vx + E[0][b] - E[0][a],
        wz = vz + E[2][b] - E[2][a];
      turn[k] = Math.hypot(vx, vz) > 0.05 ? cl(wrapA(Math.atan2(wx, wz) - Math.atan2(vx, vz)), -0.6, 0.6) * 0.8 : 0;
    }
    const Tn = blur(turn, 6, 2);
    for (const i of idx)
      for (let k = 0; k < K; k++) {
        const a = (i * K + k) * CH;
        g.D[a] += E[0][k];
        g.D[a + 1] += E[1][k];
        g.D[a + 2] += E[2][k];
        g.D[a + 3] += Tn[k];
      }
    if (U.p === U.parts >> 1) {
      const f = g.at;
      g.at = (t) => {
        const p = f(t),
          k = cl(Math.round(t * BHZ), 0, K - 1);
        return [p[0] + E[0][k], p[1] + E[1][k], p[2] + E[2][k]];
      };
    }
    report.push({
      id: g.id + (U.parts > 1 ? '.' + U.p : ''),
      n: idx.length,
      shift: offs.map((o) => +Math.hypot(...o).toFixed(1)),
    });
  }
  return report;
}
