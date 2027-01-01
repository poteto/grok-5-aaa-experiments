import { cumLen, add, scale, madd, norm, cross, len, mix3 } from './rig.js';

export function place(at = [0, 0, 0], yaw = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    d = (p) => [c * p[0] - s * p[2], p[1], s * p[0] + c * p[2]];
  return {
    p: (p) => add(at, d(p)),
    d,
    pts: (a) => a.map((p) => add(at, d(p))),
    at,
    yaw,
    M: [c, 0, -s, at[0], 0, 1, 0, at[1], s, 0, c, at[2]],
  };
}

export function playAct(D, parts) {
  const W = D.bones * 12,
    n = D.n,
    last = Math.max(0, n - 2);
  const loc = (t) => {
    const x = Math.min(n - 1, Math.max(0, (t - D.start) * D.fps)),
      f = Math.min(last, Math.floor(x));
    return [f, Math.min(n - 1, f + 1), n > 1 ? x - f : 0];
  };
  const S = D.spray,
    nS = S.length / 10;
  const act = {
    ...pickMeta(D),
    bones: D.bones,
    parts,
    data: D,
    impacts: D.impacts,
    pose(t, out = new Float32Array(W)) {
      const [f, g, a] = loc(t),
        o = f * W,
        q = g * W,
        P = D.pose;
      for (let b = 0; b < W; b += 12) {
        const snap =
          (P[o + b + 1] === 0 && P[o + b] === 0 && P[o + b + 2] === 0) ||
          (P[q + b] === 0 && P[q + b + 1] === 0 && P[q + b + 2] === 0);
        for (let j = b; j < b + 12; j++) out[j] = snap ? P[o + j] : P[o + j] + (P[q + j] - P[o + j]) * a;
      }
      return out;
    },
    drops: {
      max: D.peak + Math.min(nS, 600),
      sample(t, out) {
        const x = t - D.start;
        if (x < 0 || x > D.end - D.start) return 0;
        let c = 0;
        const cap = out.length >> 3;
        const f = Math.min(n - 1, Math.floor(x * D.fps)),
          u = x - f / D.fps,
          R = D.drops;
        for (let i = D.dIdx[f]; i < D.dIdx[f + 1] && c < cap; i++) {
          const o = i * 8,
            q = c++ * 8,
            e = D.beadNormals && R[o + 7] === 3 ? 0 : u;
          out[q] = R[o] + R[o + 4] * e;
          out[q + 1] = R[o + 1] + R[o + 5] * e;
          out[q + 2] = R[o + 2] + R[o + 6] * e;
          out[q + 3] = R[o + 3];
          out[q + 4] = R[o + 4];
          out[q + 5] = R[o + 5];
          out[q + 6] = R[o + 6];
          out[q + 7] = R[o + 7];
        }
        for (let o = 0; o < S.length && c < cap; o += 10) {
          const u = x - S[o];
          if (u < 0 || u >= S[o + 1]) continue;
          const q = c++ * 8,
            g = S[o + 9] === 3 ? 0 : 9.81;
          out[q] = S[o + 2] + S[o + 5] * u;
          out[q + 1] = S[o + 3] + S[o + 6] * u - 0.5 * g * u * u;
          out[q + 2] = S[o + 4] + S[o + 7] * u;
          out[q + 3] = S[o + 8];
          out[q + 4] = S[o + 5];
          out[q + 5] = S[o + 6] - g * u;
          out[q + 6] = S[o + 7];
          out[q + 7] = S[o + 9];
        }
        return c;
      },
    },
    wet: D.leaves.map((l) => ({
      node: l.node,
      bones: l.bones,
      group: l.group,
      sample(t) {
        const [f, g, a] = loc(t),
          v = (j) => l.data[f * 8 + j] + (l.data[g * 8 + j] - l.data[f * 8 + j]) * a;
        return {
          kg: v(0),
          along: v(1),
          across: v(2),
          wetness: v(3),
          extAlong: v(4),
          extAcross: v(5),
          spill: v(6),
          fill: v(7),
        };
      },
    })),
    anchors: D.anchors.map((an) => {
      const { data, ...meta } = an;
      return {
        ...meta,
        sample(t) {
          const [f, g, a] = loc(t),
            v = (j) => [0, 1, 2].map((k) => data[f * 9 + j + k] + (data[g * 9 + j + k] - data[f * 9 + j + k]) * a);
          return { p: v(0), up: norm(v(3)), fwd: norm(v(6)) };
        },
      };
    }),
  };
  return act;
}
const pickMeta = (D) => ({
  name: D.name,
  kind: D.kind,
  start: D.start,
  end: D.end,
  focus: D.focus,
  view: D.view,
  timing: D.timing,
  metrics: D.metrics,
});
