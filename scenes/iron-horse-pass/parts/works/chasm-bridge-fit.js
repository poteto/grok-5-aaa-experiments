//
import { lerp } from './kit.js';

export function planFittings(K) {
  const { E, D, great, second, X1 } = K;
  K.towers = [0, 1].map(() => ({ sEnd: -1e4, dir: 1, lenT: 9, fw: K.ub }));
  const cand = K.allB.filter(
    (b) =>
      b.kind === 'bent' &&
      b.H > 8 &&
      (b.s < -33 || b.s > 43) &&
      !(second && (Math.abs(b.s - second.s0) < 3 || Math.abs(b.s - second.s1) < 3)),
  );
  const pick = (s) => cand.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a), cand[0]);
  const TE = great[1];
  const want = D.refuges || [
    TE.rear + 14,
    second ? second.s0 - 4 : TE.rear + 40,
    second ? second.s1 + 4 : TE.rear + 80,
    lerp(second ? second.s1 : TE.rear, X1, 0.6),
  ];
  //
  for (const s of want) {
    const b = pick(s);
    if (!b || b.refuge) continue;
    b.refuge = true;
    E.refuges.push({ s: b.s, sd: D.walk, b: { via: { fw: b.ub } } });
  }
  //
  const S = K.span,
    j = Math.round(S.NP / 2) + 2;
  E.refuges.push({ s: K.T0 + j * S.pw, sd: D.walk, b: { via: { fw: () => S.TG + 0.4 } } });
}
