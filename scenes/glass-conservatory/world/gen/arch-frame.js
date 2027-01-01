import { L, mainRoof, mix } from '../layout.js';
import { X, sub, cross, norm } from './kit.js';
import { PI, TAU, boxS, rectS, section, mirrorP, sweepS, beamS, cube, spinAt } from './arch-iron-geo.js';
import { proto, roundel, finial, bracket } from './arch-iron-cast.js';
import { RING as R, STAYS } from './arch-frame-plan.js';
import { xfDir, column, web, ellipse, hoop, bend, arcade, rail, girderAB } from './arch-frame-parts.js';
import { buildVault } from './arch-frame-vault.js';

const chordT = (w) =>
  section(
    mirrorP([
      [0, -0.05],
      [0.012, -0.05],
      [0.012, -0.028],
      [w / 2, -0.028],
      [w / 2, 0],
    ]),
    0.4,
  );
const chordB = (w) =>
  section(
    mirrorP([
      [w / 2, 0],
      [w / 2, 0.028],
      [0.012, 0.028],
      [0.012, 0.05],
      [0, 0.05],
    ]),
    0.4,
  );

function ringGirder(m, E, top, d, kind, cw = 0.12) {
  const N = E.L < 12 ? 48 : 128;
  hoop(m, E, top, chordT(cw), 0, N);
  hoop(m, E, top - d, chordB(cw), 0, N);
  const h = d - 0.05,
    k = Math.max(6, Math.round(E.L / 1.8)),
    W = E.L / k;
  const P = proto(`rw${W.toFixed(3)},${h},${kind}`, (q) => web(q, W, h, kind));
  for (let i = 0; i < k; i++) bend(m, P, E, i * W, top - d + 0.025);
}
function spans(E, angs, f) {
  for (let k = 0; k < angs.length; k++) {
    const a = angs[k],
      b = angs[(k + 1) % angs.length] + (k === angs.length - 1 ? TAU : 0);
    f(E.sAt(a), E.sAt(b), k);
  }
}

function balustrade(m, E, y, angs) {
  const h = 0.95;
  const post = proto('rpost', (q) =>
    spinAt(
      q,
      [0, 0, 0],
      [
        [0.036, 0],
        [0.036, 0.12],
        [0.024, 0.15],
        [0.022, h - 0.1],
        [0.032, h - 0.06],
        [0.032, h + 0.03],
        [0.016, h + 0.06],
        [0.04, h + 0.11],
        [0.04, h + 0.14],
        [0, h + 0.18],
      ],
      8,
    ),
  );
  hoop(
    m,
    E,
    y + h,
    section(
      mirrorP([
        [0.026, -0.026],
        [0.036, -0.008],
        [0.034, 0.014],
        [0.016, 0.027],
        [0, 0.029],
      ]),
      0.9,
    ),
    0,
    160,
  );
  hoop(m, E, y + h - 0.16, rectS(0.014, -0.012, 0.012, 0, true));
  hoop(m, E, y + 0.1, rectS(0.022, -0.02, 0.02, 0, true));
  spans(E, angs, (s0, s1) => {
    const per = Math.max(2, Math.round((s1 - s0) / 1.1)),
      W = (s1 - s0) / per,
      Wq = Math.round(W * 20) / 20;
    const P = proto('rbal' + Wq, (q) => rail(q, Wq, h));
    for (let i = 0; i < per; i++) {
      const s = s0 + i * W,
        p = E.p(s, y);
      bend(m, P, E, s, y, W / Wq);
      m.put(post, X.translate(p[0], y, p[2]));
    }
  });
}

function arcadeRing(m, E, angs, top, rise, inset, o) {
  spans(E, angs, (s0, s1) => {
    const W = s1 - s0 - 2 * inset,
      Wq = Math.round(W * 10) / 10,
      wide = W > 4.5;
    const P = proto(`rarc${Wq},${rise},${o.tag}`, (q) =>
      arcade(q, Wq, rise, wide ? { ...o, w: o.w * 1.25, t: o.t * 1.3, pw: 2.8, gap: 0.3, frieze: true } : o),
    );
    m.paint();
    bend(m, P, E, s0 + inset, top - rise, W / Wq);
  });
}

export function buildFrame(K, rng, opts) {
  const m = K.iron;
  m.paint();
  buildVault(K);
  const E = ellipse(R.cx, R.cz, R.a, R.b),
    Ei = ellipse(R.cx, R.cz, R.ai, R.bi);
  const y = R.y,
    gb = y - 0.04 - R.g,
    spring = gb - R.rise,
    A = R.ang,
    B = R.up;
  const C = column(+gb.toFixed(2), 0.075, { bands: [+(spring - 0.06).toFixed(2)] });
  for (const t of A) {
    const p = E.pT(t, 0);
    m.paint();
    m.put(C, X.translate(p[0], 0, p[2]));
    spinAt(
      m,
      [p[0], 0, p[2]],
      [
        [0.28, -0.3],
        [0.28, 0.0],
        [0.24, 0.04],
        [0.1, 0.04],
      ],
      8,
    );
  }
  m.paint();
  ringGirder(m, E, y - 0.04, R.g, 0, 0.14);
  ringGirder(m, Ei, y - 0.04, R.g, 0, 0.1);
  arcadeRing(m, E, A, gb + 0.01, R.rise, 0.06, { tag: 'lo', accent: true, w: 0.065, t: 0.05 });
  for (const t of A) {
    const a = E.pT(t, 0),
      b = Ei.pT(t, 0),
      Wq = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) * 10) / 10;
    m.put(bracket(Wq, 0.75, { maxN: 2, full: 0.45 }), xfDir([a[0], gb, a[2]], [b[0] - a[0], b[2] - a[2]]));
  }
  const nJ = 60;
  for (let k = 0; k < nJ; k++) {
    const t = E.tAt((k / nJ) * E.L),
      a = Ei.pT(t, y - 0.07, -0.05),
      b = E.pT(t, y - 0.07, R.out),
      dir = norm(sub(b, a));
    beamS(m, a, b, k % 3 ? boxS(0.028, 0.06) : boxS(0.05, 0.09), [-dir[2], 0, dir[0]]);
  }
  const nS = 10,
    slat = rectS(0.02, -0.028, 0, 0, true);
  for (let i = 0; i < nS; i++) {
    const f = -0.05 + ((i + 0.5) / nS) * 1.2;
    hoop(m, ellipse(R.cx, R.cz, mix(R.ai, R.a, f), mix(R.bi, R.b, f)), y, slat, 0, 112);
  }
  const fas = (s) =>
    section(
      [
        [0, -0.11],
        [0.025, -0.1],
        [0.025, -0.06],
        [0.05, -0.035],
        [0.05, 0.01],
        [0, 0.01],
      ].map(([a, b]) => [a * s, b]),
      0.4,
    );
  hoop(m, Ei, y, fas(-1), -0.05, 144);
  hoop(m, E, y, fas(1), R.out, 144);
  m.paint();
  balustrade(m, Ei, y, B);
  balustrade(m, E, y, B);
  const upD = 0.3,
    ub = R.yU - upD,
    rise2 = 0.8,
    h2 = +(ub - y).toFixed(2);
  const C2 = column(h2, 0.055, { low: true, bands: [+(h2 - rise2 - 0.04).toFixed(2)] });
  for (const t of B) {
    const p = E.pT(t, y);
    m.paint();
    m.put(C2, X.translate(p[0], y, p[2]));
  }
  m.paint();
  ringGirder(m, E, R.yU, upD, 1, 0.13);
  arcadeRing(m, E, B, ub + 0.01, rise2, 0.05, { tag: 'hi', w: 0.055, t: 0.04, gap: 0.14 });
  for (const t of B) m.put(finial(0.55, 0.055), X.translate(...E.pT(t, R.yU, 0.05)));
  const k0 = 0.22,
    ph = (u) => (u * (1 - k0) * PI) / 2,
    hN = Math.sin(ph(1));
  const D = (t, u, dy = 0) => {
    const f = Math.cos(ph(u));
    return [R.cx + R.a * f * Math.cos(t), R.yU + (R.dome * Math.sin(ph(u))) / hN + dy, R.cz + R.b * f * Math.sin(t)];
  };
  const NS = 12;
  for (const t of B) {
    const side = norm([-R.a * Math.sin(t), 0, R.b * Math.cos(t)]),
      O = [],
      I = [];
    for (let j = 0; j <= NS; j++) {
      const u = j / NS;
      O.push(D(t, u));
      I.push(D(t, u, -mix(0.24, 0.1, u)));
    }
    const sd = cross(side, sub(O[3], O[2]))[1] > 0 ? side : side.map((v) => -v);
    sweepS(m, O, boxS(0.08, 0.05), sd);
    sweepS(m, I, boxS(0.05, 0.035), sd);
    for (let j = 0; j < NS; j++) beamS(m, j % 2 ? I[j] : O[j], j % 2 ? O[j + 1] : I[j + 1], boxS(0.022, 0.028), sd);
  }
  for (const u of [0.4]) {
    const f = Math.cos(ph(u));
    hoop(m, ellipse(R.cx, R.cz, R.a * f, R.b * f), D(0, u)[1], rectS(0.025, -0.025, 0.025, 0, true), 0, 96);
  }
  const fe = Math.cos(ph(1)),
    ye = D(0, 1)[1];
  ringGirder(m, ellipse(R.cx, R.cz, R.a * fe, R.b * fe), ye + 0.05, 0.2, 0, 0.08);
  const eye = proto('reye', (q) => roundel(q, 0, 0, R.a * fe, { style: 'spoke', petals: 12, t: 0.035, w: 0.035 }));
  m.put(eye, [1, 0, 0, R.cx, 0, 0, 1, ye - 0.05, 0, R.b / R.a, 0, R.cz]);
  spinAt(
    m,
    [R.cx, ye - 0.05, R.cz],
    [
      [0, -1.1],
      [0.03, -0.95],
      [0.08, -0.82],
      [0.035, -0.7],
      [0.018, -0.6],
      [0.018, 0],
    ],
    10,
  );
  for (const zr of [-6, 3]) {
    const xe = R.a * Math.sqrt(1 - ((zr - R.cz) / R.b) ** 2);
    for (const s of [-1, 1]) {
      const x = R.cx + s * xe;
      beamS(m, [x, R.yU, zr], [x, mainRoof(x) - 0.45, zr], boxS(0.03, 0.03), [1, 0, 0]);
    }
  }
  for (const [z, sd] of STAYS) {
    const xq = R.cx + sd * R.a * Math.sqrt(1 - ((z - R.cz) / R.b) ** 2),
      xw = sd > 0 ? L.x1 - 0.14 : L.x0 + 0.2,
      Wn = Math.abs(xw - xq);
    girderAB(m, [xw, y - 0.04, z], [xq, y - 0.04, z], R.g, 0, 0.1);
    if (sd < 0) cube(m, [xw - 0.02, gb + R.g / 2, z], [0.1, R.g + 0.12, 0.2]);
    m.put(bracket(Math.min(1.0, +(Wn * 0.75).toFixed(1)), 0.8, { maxN: 2 }), xfDir([xw, gb, z], [-sd, 0]));
  }
}
