import * as k from './kit.js';
import * as f from './fine.js';
const { norm, cross, basis } = k;
const { turn, slabY, rrect } = f;
function seat(K) {
  K.stamp('x13seat', (S) => {
    const n = S.L(12, 8, 6);
    turn(
      S.g('ss'),
      [
        [0.0125, -0.0006, 0],
        [0.0105, 0.0004, 0.45],
        [0.0075, 0.0006, 0.9],
      ],
      n,
      { crease: 1.2 },
    );
    if (S.q === 2) {
      turn(
        S.g('gun'),
        [
          [0.0085, 0, 0.5],
          [0.0075, 0.004, 0.1],
          [0, 0.0045, 0.3],
        ],
        6,
        { crease: 0.6 },
      );
      return;
    }
    turn(
      S.g('gun'),
      [
        [0.0088, -0.001, 0.6],
        [0.0088, 0.0022, 0.15],
        [0.0074, 0.0042, 0],
        [0.0042, 0.0044, 0],
      ],
      n,
      { crease: 0.5 },
    );
    turn(
      S.g('dark'),
      [
        [0.0043, 0.0045, 0.3],
        [0.0036, 0.0026, 0.9],
        [0, 0.0026, 1],
      ],
      6,
      { crease: 0.3 },
    );
  });
}

function plate(K) {
  K.stamp('x13plate', (S) => {
    const w = 0.11,
      h = 0.027;
    slabY(S, 'dark', rrect(w + 0.008, h + 0.005, 0.007, S.L(2, 1, 1)), -0.002, 0.0008, 0.0005, { cavT: 0.5 });
    slabY(S, 'gun', rrect(w, h, 0.006, S.L(2, 1, 1)), -0.001, 0.0036, 0.0014, { cavB: 0.6 });
    slabY(
      S,
      'alu',
      [
        [0, -0.011],
        [0.014, 0.003],
        [-0.014, 0.003],
      ],
      0.003,
      0.0052,
      0.0006,
      { cavB: 0.4 },
    );
    slabY(S, 'alu', rrect(0.011, 0.009, 0.001, 1, 0, 0.0065), 0.003, 0.0052, 0.0006, { cavB: 0.4 });
    for (const e of [-1, 1]) {
      slabY(S, 'alu', rrect(0.018, 0.007, 0.0015, 1, e * 0.027, 0), 0.003, 0.005, 0.0006, { cavB: 0.4 });
      if (S.q < 2)
        S.at(k.T(e * 0.046, 0.0034, 0), () =>
          turn(
            S.g('alu'),
            [
              [0.0042, 0, 0.5],
              [0.004, 0.0014, 0.1],
              [0.003, 0.0022, 0],
              [0, 0.0024, 0],
            ],
            8,
            { crease: 0.6 },
          ),
        );
    }
  });
}
/*                                                                                              */
export function x13hardDoubler(K, path, at, d) {
  let s0 = 0;
  for (let i = 0; i < 4; i++) {
    const frame = (s) => {
      const { p, n, out } = at(s, d),
        t = norm(cross(n, out)),
        o = cross(t, n);
      return basis(t, n, o, p);
    };
    const nc = 3;
    for (let j = 0; j < nc; j++) K.at(frame(s0 + (path.q * (j + 0.5)) / nc), () => seat(K));
    s0 += path.q;
    const L = path.S[i],
      m = Math.max(4, Math.round(L / 0.1 / 2) * 2),
      pt = L / m;
    const marks = L > 0.9 ? [Math.round(m / 4), m - Math.round(m / 4)] : [m / 2];
    for (const c of marks) K.at(frame(s0 + c * pt), () => plate(K));
    for (let j = 0; j < m; j++)
      if (!marks.some((c) => Math.abs((j + 0.5 - c) * pt) < 0.075)) K.at(frame(s0 + (j + 0.5) * pt), () => seat(K));
    s0 += L;
  }
}
