import { DURATION } from '../../world/layout.js';

import { clamp, smoothstep as ss } from '../../engine/math.js';
import { createTissueSync, defaultMask } from './tissue.js';
export const KC = 6,
  KS = KC + 1;

export function mergeSources(sources, n, dyn) {
  sources = sources.filter(Boolean);
  const total = sources.reduce((a, s) => a + s.drivers, 0) + 1;
  const padded = Math.ceil(total / 4) * 4,
    G = dyn ? dyn.count : 0;
  const block = new Float32Array(n * KS * 4);
  let base = 1;
  const bases = sources.map((s) => {
    const b = base;
    base += s.drivers;
    return b;
  });
  for (let v = 0; v < n; v++) {
    const c = [];
    sources.forEach((s, si) => {
      for (let k = 0; k < s.influences; k++) {
        const q = v * s.influences + k,
          x = s.delta[q * 3],
          y = s.delta[q * 3 + 1],
          z = s.delta[q * 3 + 2],
          m = Math.hypot(x, y, z);
        if (m > 2e-5) c.push([x, y, z, bases[si] + s.index[q], m * (s.scale?.[s.index[q]] ?? 1)]);
      }
    });
    c.sort((a, b) => b[4] - a[4]);
    const cut = c.length > KC ? c[KC][4] : 0;
    for (let k = 0; k < Math.min(KC, c.length); k++) {
      const f = cut ? ss(0, 0.4 * cut, c[k][4] - cut) : 1;
      block.set([c[k][0] * f, c[k][1] * f, c[k][2] * f, c[k][3]], (v * KS + k) * 4);
    }
    if (dyn && dyn.gain[v] > 0) block.set([dyn.gain[v], 0, 0, dyn.index[v]], (v * KS + KC) * 4);
  }
  const tmp = sources.map((s) => new Float32Array(s.drivers)),
    jt = new Float32Array(3 * Math.max(G, 1));
  return {
    count: total,
    block,
    dynAt: padded / 4,
    tail: padded + 4 * Math.max(G, 1),
    dynGain: 1,
    gain: sources.map(() => 1),
    base: sources.map((s) => s.gain ?? 1),
    names: sources.map((s, i) => s.name || 'c' + i),
    evaluate(t, M, out) {
      out[0] = 0;
      sources.forEach((s, i) => {
        tmp[i].fill(0);
        s.weights(t, M, tmp[i]);
        const g = this.gain[i] * this.base[i];
        for (let k = 0; k < s.drivers; k++) out[bases[i] + k] = tmp[i][k] * g;
      });
      if (dyn) {
        dyn.offsets(t, jt);
        for (let g = 0; g < G; g++) for (let k = 0; k < 3; k++) out[padded + 4 * g + k] = jt[3 * g + k] * this.dynGain;
      }
      return out;
    },
  };
}

export function weigh(s, M, duration = DURATION) {
  if (!s) return s;
  const w = new Float32Array(s.drivers);
  s.scale = new Float32Array(s.drivers);
  for (let i = 0; i < 80; i++) {
    const t = ((i + 0.5) * duration) / 80;
    w.fill(0);
    s.weights(t, M(t), w);
    for (let d = 0; d < s.drivers; d++) s.scale[d] += (w[d] * w[d]) / 80;
  }
  s.scale = s.scale.map((x) => Math.sqrt(x) + 0.05);
  return s;
}

export function tissueSource(body, skel, perf, duration = DURATION) {
  const n = body.vertexCount,
    D = body.data,
    restPos = new Float32Array(n * 3),
    restNrm = new Float32Array(n * 3);
  for (let v = 0; v < n; v++)
    for (let k = 0; k < 3; k++) {
      restPos[v * 3 + k] = D[v * 20 + k];
      restNrm[v * 3 + k] = D[v * 20 + 4 + k];
    }
  const mask = Float32Array.from(defaultMask(skel, restPos));
  mask.fill(0, body.skinCount);
  const T = createTissueSync({ skel, restPos, restNrm, mask, boneMatrices: (t) => perf.matrices(t), duration });
  return weigh({ ...T, name: 'tissue' }, (t) => perf.matrices(t), duration);
}

export function compliantCoat(body, skel, perf, duration = DURATION) {
  const n = body.vertexCount,
    ns = body.skinCount,
    D = body.data,
    fill = body.pelt.fill,
    depth = body.pelt.depth;
  const I = skel.index,
    B = skel.bones;
  const ang = (M, a, b) => {
    const A = a * 16,
      O = b * 16,
      wx = M[O],
      wy = M[O + 1],
      wz = M[O + 2];
    return Math.atan2(M[A + 4] * wx + M[A + 5] * wy + M[A + 6] * wz, M[A] * wx + M[A + 1] * wy + M[A + 2] * wz);
  };
  const ND = 6,
    index = new Uint16Array(n * 2),
    delta = new Float32Array(n * 6);
  const xH = B[I.pelvis].head[0],
    xC = B[I.neck1].head[0],
    yA = B[I.spine2].head[1];
  for (let v = 0; v < ns; v++) {
    const c = Math.min(0.03, fill[v] + Math.max(0, depth[v]) * 0.6);
    if (c < 5e-4) continue;
    const o = v * 20,
      x = D[o],
      y = D[o + 1],
      ny = D[o + 5];
    const u = (x - xH) / (xC - xH);
    const trunk = Math.exp(-(((u - 0.52) / 0.4) ** 2)),
      neck = Math.exp(-(((u - 1.15) / 0.22) ** 2)),
      tail = Math.exp(-(((u + 0.18) / 0.15) ** 2));
    const [d, k] = [
      [0, trunk],
      [1, neck],
      [2, tail],
    ].sort((a, b) => b[1] - a[1])[0];
    const crowd = ny < 0;
    const amt = d === 2 ? 0.6 * c * tail * ss(0.2, -0.7, ny) : (crowd ? 0.3 : 0.1) * c * k * -ny;
    index[v * 2] = d === 2 || crowd ? d : d === 0 ? 3 : 5;
    for (let j = 0; j < 3; j++) delta[v * 6 + j] = D[o + 4 + j] * amt;
    const soft = clamp(c / 0.02, 0, 1) * (0.4 + 0.6 * ss(0.3, -0.8, ny)) * ss(-0.6, 0, u) * ss(1.5, 1.1, u);
    index[v * 2 + 1] = 4;
    delta[v * 6 + 4] = 0.002 * soft;
  }
  const hz = 120,
    N = Math.ceil(duration * hz) + 1,
    lag = new Float32Array(N),
    b = I.spine2,
    h = B[b].head;
  const pos = (t) => {
    const M = perf.matrices(t),
      o = b * 16;
    return [0, 1, 2].map((k) => M[o + k] * h[0] + M[o + 4 + k] * h[1] + M[o + 8 + k] * h[2] + M[o + 12 + k]);
  };
  let p0 = pos(-2 / hz),
    p1 = pos(-1 / hz),
    x = 0,
    vel = 0;
  const w0 = 2 * Math.PI * 5,
    dt = 1 / hz;
  for (let i = 0; i < N; i++) {
    const M = perf.matrices(i / hz),
      o = b * 16,
      p2 = pos(i / hz);
    const a = [0, 1, 2].map((k) => (p2[k] - 2 * p1[k] + p0[k]) * hz * hz);
    const ay = clamp(a[0] * M[o + 4] + a[1] * M[o + 5] + a[2] * M[o + 6], -80, 80);
    vel += (-w0 * w0 * x - 2 * 0.45 * w0 * vel - ay) * dt;
    x += vel * dt;
    lag[i] = Math.tanh(x / 0.012);
    p0 = p1;
    p1 = p2;
  }
  const smp = [0, 1, 2].map(() => []);
  for (let i = 0; i < 40; i++) {
    const M = perf.matrices((i * duration) / 40);
    smp[0].push(-ang(M, I.pelvis, I.chest));
    smp[1].push(-ang(M, I.chest, I.head));
    smp[2].push(-ang(M, I.pelvis, I.tail1));
  }
  const ref = smp.map((a) => a.sort((x, y) => x - y)[20]);
  ref[0] = smp[0][8];
  return {
    name: 'compliantCoat',
    drivers: ND,
    influences: 2,
    index,
    delta,
    priority: 1.5,
    weights(t, M, out) {
      out[0] = clamp((-ang(M, I.pelvis, I.chest) - ref[0]) / 1.0, -0.4, 1);
      out[1] = clamp((-ang(M, I.chest, I.head) - ref[1]) / 0.9, -0.8, 1);
      out[2] = clamp((-ang(M, I.pelvis, I.tail1) - ref[2]) / 0.7, 0, 1);
      out[3] = out[0];
      out[5] = out[1];
      const f = clamp(t * hz, 0, N - 1.001),
        i = Math.floor(f);
      out[4] = lag[i] + (lag[i + 1] - lag[i]) * (f - i);
    },
  };
}
