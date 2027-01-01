import { DURATION } from '../../scene/layout.js';
import { leadingZ, trailingZ } from './shape.js';
import { NL, DT, tOf, table, at, vel, blur, follow, shift, smooth, soft } from './motion-loop.js';

const TAU = Math.PI * 2,
  X0 = 0.32,
  LEN = 1.54,
  N = 40,
  M = 78,
  ST = 5;
const G = { edge: 0.09, carry: 0.08, flex: 0.5, ctl: 0.25 };

export function solveLoad({ state, drive }) {
  const S = Array.from({ length: NL }, (_, i) => state(tOf(i)));
  const bank = table((_, i) => S[i].bank),
    roll = vel(blur(bank, 0.1));
  const ahead = shift(roll, 0.35);
  const front = [],
    rear = [];
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1),
      x = Math.min(1.7, X0 + LEN * s),
      pv = 0.03 + 0.09 * Math.sin(Math.PI * s) - 0.06 * smooth(0.7, 1, s);
    front.push(Math.max(0.08, leadingZ(x) - pv));
    rear.push(Math.max(0.14, pv - trailingZ(x)));
  }
  for (const a of [front, rear])
    for (let it = 0; it < 6; it++) {
      const c = a.slice();
      for (let i = 1; i < N - 1; i++) a[i] = (c[i - 1] + c[i] + c[i + 1]) / 3;
    }
  const sides = [0, 1].map((side) => {
    const sg = side ? -1 : 1,
      edges = [];
    for (let k = 0; k < ST; k++) {
      const s = 0.25 + (0.7 * k) / (ST - 1),
        r = X0 + LEN * s;
      const h = blur(
        table((_, i) => 0.6 * LEN * s * drive(S[i], side, s)),
        0.06,
      );
      const v = vel(h);
      const u = table((t, i) => {
        const A = (t / DURATION) * TAU,
          gust = 0.25 * Math.sin(13 * A + 2.1 * side - 2 * s) + 0.15 * Math.sin(19 * A + side);
        return (
          -G.edge * v[i] -
          0.5 * G.edge * sg * r * roll[i] +
          G.carry * (0.6 + 0.8 * S[i].glide) * S[i].speed ** 2 +
          0.25 * G.edge * gust
        );
      });
      edges.push(follow(u, 1.5 - 0.7 * s, 0.45));
    }
    const push = table((t, i) => -(G.flex * sg * 1.3 * roll[i]) + 0.03 * Math.sin(9 * (t / DURATION) * TAU + 2 * side));
    const flex = [0, 1, 2].map((k) => follow(shift(push, -0.12 * k), 0.9 - 0.1 * k, 0.5));
    return { sg, edges, flex, out: { front, rear, edge: new Float64Array(N), flex: new Float64Array(M), ctl: 0 } };
  });
  const E = new Float64Array(ST),
    F = new Float64Array(3);
  const res = { bank: 0, side: sides.map((s) => s.out) };
  return {
    at(t) {
      res.bank = at(bank, t);
      const lead = at(ahead, t);
      for (const sd of sides) {
        for (let k = 0; k < ST; k++) E[k] = at(sd.edges[k], t);
        for (let k = 0; k < 3; k++) F[k] = soft(at(sd.flex[k], t), 0.3);
        for (let i = 0; i < N; i++) {
          const s = i / (N - 1),
            g = Math.min(ST - 1.001, Math.max(0, ((s - 0.25) / 0.7) * (ST - 1))),
            k = Math.floor(g);
          const mask = smooth(0.05, 0.45, s) * (1 - 0.6 * smooth(0.8, 1, s));
          sd.out.edge[i] = soft(E[k] + (E[k + 1] - E[k]) * (g - k), 0.4) * rear[i] * mask;
        }
        for (let i = 0; i < M; i++) {
          const g = clamp2((i / M - 0.3) / 0.3),
            k = Math.min(1, Math.floor(g));
          sd.out.flex[i] = F[k] + (F[k + 1] - F[k]) * (g - k);
        }
        sd.out.ctl = soft(G.ctl * sd.sg * lead, 0.15);
      }
      return res;
    },
  };
}
const clamp2 = (x) => Math.min(2, Math.max(0, x));
