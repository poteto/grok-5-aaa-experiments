import * as G from '../../../gen/arch-iron-geo.js';
import { fresh, pat } from './ironB-kit.js';
const { PI, TAU, cb, ring, leaf, boss, arc, ell, bez, spinAt, cube, onXY, plate } = G;
const mix = (a, b, t) => a + (b - a) * t,
  clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const pol = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
const sub = (m, n = 1024) => {
  const H = fresh(n);
  if (m.fine) H.fine = fresh(n);
  return H;
};
const stamp = (m, H, xf) => {
  m.put(H, xf);
  if (m.fine && H.fine) m.fine.put(H.fine, xf);
};
const mirror = (m, x, fn) => {
  const H = sub(m);
  fn(H);
  stamp(m, H, onXY(x, 0, 0));
  stamp(m, H, onXY(x, 0, 0, -1, 1));
};

const glazed = (key, fn) =>
  pat(key, (m) => {
    m.fine = fresh();
    fn(m);
  });
const accent = (m, fn) => {
  const un = m.mark();
  fn();
  un();
};

export function bar(m0, P, w, t, o = {}) {
  const m = m0.fine || m0;
  const n = P.length,
    loop = !!o.loop,
    b = m.n,
    z = o.z || 0,
    wf = typeof w === 'function' ? w : () => w;
  let acc = 0;
  const cnt = loop && Math.hypot(P[0][0] - P[n - 1][0], P[0][1] - P[n - 1][1]) < 1e-6 ? n - 1 : n;
  for (let i = 0; i < cnt; i++) {
    const a = P[loop ? (i - 1 + cnt) % cnt : Math.max(0, i - 1)],
      c = P[loop ? (i + 1) % cnt : Math.min(cnt - 1, i + 1)];
    let tx = c[0] - a[0],
      ty = c[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    if (i) acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const hw = Math.max(0.009, wf(i / Math.max(1, cnt - 1)) / 2),
      ht = t / 2,
      x = P[i][0],
      y = P[i][1],
      nx = -ty,
      ny = tx;
    m.V([x + nx * hw, y + ny * hw, z], [nx * 0.8, ny * 0.8, 0.6], 0, acc, 0.45, 0);
    m.V([x - nx * hw, y - ny * hw, z + ht], [-nx * 0.45, -ny * 0.45, 0.89], hw * 2, acc, 0.45, 0);
    m.V([x - nx * hw, y - ny * hw, z - ht], [-nx * 0.45, -ny * 0.45, -0.89], hw * 4, acc, 0.45, 0);
  }
  const rows = loop ? cnt : cnt - 1;
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < 3; k++) {
      const p = b + i * 3,
        q = b + ((i + 1) % cnt) * 3,
        k2 = (k + 1) % 3;
      m.F4(p + k, q + k, q + k2, p + k2);
    }
}
const hoopB = (m, x, y, r, w, t, n) => bar(m, arc(x, y, r, 0, TAU, n), w, t, { loop: true });

function wheel(m, x, y, R, k = 6, n = 24, w = 0.036) {
  ring(m, x, y, R, w, 0.04, n, { k: 4 });
  const c = [x, y],
    fr = R * 0.3,
    fo = R * 0.66;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU + PI / 2,
      p = pol(c, fo, a);
    bar(m, arc(p[0], p[1], fr, a - 2.6, a + 2.6, 9), 0.026, 0.03);
  }
  hoopB(m, x, y, R * 0.4, 0.026, 0.032, 14);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    bar(m, [pol(c, R * 0.15, a), pol(c, R * 0.4, a)], 0.024, 0.026);
  }
  accent(m, () => boss(m, x, y, R * 0.2, 0.032, 8));
}
function sprig(m, p0, h, B, dB, w, t, per = 9, turns = 0.9) {
  const a0 = Math.atan2(p0[1] - B[1], p0[0] - B[0]),
    D = G.d2(p0, B),
    ta = a0 + dB * Math.acos(clamp(B[2] / D, -1, 1));
  const sp = G.spiral(B[0], B[1], B[2], ta, turns, dB, 0.6, per),
    p1 = sp[0],
    L_ = G.d2(p0, p1) * 0.45,
    t1 = [-Math.sin(ta) * dB, Math.cos(ta) * dB];
  bar(
    m,
    [
      ...bez(
        p0,
        [p0[0] + Math.cos(h) * L_, p0[1] + Math.sin(h) * L_],
        [p1[0] - t1[0] * L_, p1[1] - t1[1] * L_],
        p1,
        4,
      ).slice(0, -1),
      ...sp,
    ],
    (u) => w * mix(1.1, 0.75, u),
    t,
  );
}

export const panel = (W) =>
  pat('pan' + W, (m) => {
    const y0 = 0.115,
      y1 = 0.785,
      H = y1 - y0,
      cx = W / 2,
      cy = (y0 + y1) / 2,
      t = 0.028;
    const nf = Math.max(3, Math.round(W / 0.135)),
      fw = W / nf;
    for (let i = 0; i < nf; i++) hoopB(m, (i + 0.5) * fw, 0.856, Math.min(0.058, fw / 2 - 0.008), 0.022, 0.026, 8);
    const R = Math.min(H / 2 - 0.015, W * 0.3);
    wheel(m, cx, cy, R, 6, 24, 0.038);
    if (cy - R > y0 + 0.03) {
      bar(
        m,
        [
          [cx, y0],
          [cx, cy - R],
        ],
        0.03,
        0.03,
      );
      bar(
        m,
        [
          [cx, cy + R],
          [cx, y1],
        ],
        0.03,
        0.03,
      );
    }
    mirror(m, cx, (S) => {
      const x1 = cx - 0.035,
        sp = x1 - R;
      bar(
        S,
        [
          [R, cy],
          [x1 + 0.03, cy],
        ],
        0.03,
        0.03,
      );
      const vr = clamp(Math.min((x1 - R * 0.7) * 0.4, H * 0.17), 0.04, 0.11);
      for (const s of [-1, 1])
        sprig(
          S,
          pol([0, cy], R, s * 0.75),
          s * 0.2,
          [x1 - vr - 0.01, cy + s * (H / 2 - vr - 0.015), vr],
          -s,
          0.03,
          t,
          10,
        );
      if (sp > 0.12)
        bar(
          S,
          [
            [x1 - 0.01, y0],
            [x1 - 0.01, y1],
          ],
          0.026,
          0.026,
        );
    });
  });

export const newel = (h = 0.95) =>
  pat('newel' + h, (m) => {
    cube(m, [0, 0.07, 0], [0.1, 0.14, 0.1], null, { skip: '-y' });
    spinAt(
      m,
      [0, 0, 0],
      [
        [0.048, 0.14],
        [0.032, 0.19],
        [0.03, h - 0.2],
        [0.044, h - 0.17],
        [0.034, h - 0.13],
        [0.036, h + 0.03],
        [0.052, h + 0.05],
        [0.022, h + 0.09],
        [0.052, h + 0.15],
        [0.046, h + 0.2],
        [0.016, h + 0.25],
        [0.006, h + 0.33],
      ],
      6,
      { crease: 0.2 },
    );
  });

export function ribWeb(m, O, I) {
  const N = O.length - 1,
    at = (P, u) => {
      const f = clamp(u, 0, 1) * N,
        i = Math.min(N - 1, f | 0);
      return G.l2(P[i], P[i + 1], f - i);
    };
  let u = 0.03,
    k = 0;
  while (u < 0.97 && k < 40) {
    const a = at(O, u),
      b = at(I, u),
      d = G.d2(a, b),
      r = d / 2 - 0.022;
    const step = 0.01,
      sp = G.d2(G.l2(a, b, 0.5), G.l2(at(O, u + step), at(I, u + step), 0.5)) / step;
    const du = (2 * r + 0.05) / sp;
    if (u + du > 0.99) break;
    const uc = u + du / 2,
      c = G.l2(at(O, uc), at(I, uc), 0.5),
      rr = G.d2(at(O, uc), at(I, uc)) / 2 - 0.02;
    hoopB(m, c[0], c[1], rr, rr > 0.07 ? 0.03 : 0.024, 0.03, rr > 0.1 ? 10 : 8);
    u += du;
    if (rr > 0.1) bar(m, [at(O, u - 0.01 / sp), at(I, u - 0.01 / sp)], 0.026, 0.026);
    k++;
  }
}

export const pendant = () =>
  pat('pendant', (m) => {
    spinAt(
      m,
      [0, 0, 0],
      [
        [0, -1.25],
        [0.03, -1.12],
        [0.02, -1.05],
        [0.07, -0.98],
        [0.13, -0.86],
        [0.14, -0.8],
        [0.1, -0.72],
        [0.04, -0.66],
        [0.06, -0.62],
        [0.025, -0.58],
        [0.022, -0.3],
        [0.06, -0.26],
        [0.03, -0.22],
        [0.03, -0.1],
        [0.12, -0.02],
        [0.12, 0],
      ],
      10,
    );
    for (let k = 0; k < 4; k++) {
      const H = fresh(512);
      sprig(H, [0.02, -0.3], -0.3, [0.2, -0.42, 0.09], -1, 0.026, 0.026, 10);
      sprig(H, [0.02, -0.6], 0.5, [0.16, -0.56, 0.06], 1, 0.024, 0.024, 8);
      const a = (k * PI) / 2 + PI / 4,
        c = Math.cos(a),
        s = Math.sin(a);
      m.put(H, [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0]);
    }
  });

export const overdoor = (R, H) =>
  glazed(`od${R},${H}`, (m) => {
    const c = [0, 0],
      w = 0.06,
      t = 0.07,
      sw = 0.034,
      st = 0.04,
      N = 8,
      da = PI / N;
    cb(m, arc(0, 0, R - w / 2, 0, PI, 28), w, t, { k: 6 });
    cb(m, arc(0, 0, R - w - 0.03, 0, PI, 24), 0.024, 0.04, { k: 4 });
    const r0 = R * 0.3,
      r1 = R - w - 0.04;
    cb(m, arc(0, 0, r0, 0, PI, 14), 0.045, 0.055, { k: 4 });
    cb(
      m,
      [
        [-R - 0.06, 0.02],
        [R + 0.06, 0.02],
      ],
      0.05,
      0.06,
      { k: 4 },
    );
    for (let k = 0; k < N; k++) {
      const a0 = k * da,
        a1 = a0 + da,
        a = a0 + da / 2;
      if (k) cb(m, [pol(c, r0, a0), pol(c, r1, a0)], sw, st, { k: 4 });
      const rr = r1 * 0.8,
        T = pol(c, r1 - 0.01, a);
      bar(
        m,
        [
          ...bez(pol(c, r0, a0), pol(c, rr, a0), pol(c, rr * 1.12, a - da * 0.3), T, 5),
          ...bez(T, pol(c, rr * 1.12, a + da * 0.3), pol(c, rr, a1), pol(c, r0, a1), 5).slice(1),
        ],
        0.03,
        0.034,
      );
      leaf(m, pol(c, r0 + 0.01, a), a, (r1 - r0) * 0.42, r0 * da * 0.75, 0.034, { n: 3 });
    }
    for (let k = 0; k < 5; k++) {
      const a = ((k + 0.5) / 5) * PI;
      leaf(m, pol(c, r0 * 0.3, a), a, r0 * 0.68, r0 * 0.36, 0.04, { n: 3 });
    }
    accent(m, () => plate(m, arc(0, 0.03, r0 * 0.42, 0, PI, 10), 0.08));
    mirror(m, 0, (S) => {
      const rr = R * 0.1716 * 0.95,
        cc = [R - rr - 0.01, R - rr - 0.01];
      ring(S, cc[0], cc[1], rr, 0.03, 0.04, 14, { k: 4 });
      accent(S, () => boss(S, cc[0], cc[1], rr * 0.4, 0.03, 6));
      for (let i = 0; i < 4; i++) bar(S, [cc, pol(cc, rr, (i * PI) / 2 + PI / 4)], 0.022, 0.026);
      bar(
        S,
        [
          [cc[0] + rr, cc[1]],
          [R + 0.06, cc[1]],
        ],
        0.03,
        0.03,
      );
      bar(
        S,
        [
          [cc[0], cc[1] + rr],
          [cc[0], H + 0.03],
        ],
        0.03,
        0.03,
      );
      const t1 = [R * 0.52, R * 0.93],
        q1 = 0.055;
      hoopB(S, t1[0], t1[1], q1, 0.024, 0.03, 10);
      bar(
        S,
        [
          [t1[0] + q1, t1[1]],
          [cc[0] - rr * 0.8, cc[1] + rr * 0.6],
        ],
        0.024,
        0.026,
      );
      const t2 = [R * 0.93, R * 0.52];
      hoopB(S, t2[0], t2[1], q1, 0.024, 0.03, 10);
      bar(
        S,
        [
          [t2[0], t2[1] + q1],
          [cc[0] + rr * 0.6, cc[1] - rr * 0.8],
        ],
        0.024,
        0.026,
      );
    });
  });

export const foil = (r) =>
  pat('foil' + r, (m) => {
    for (let k = 0; k < 4; k++) {
      const a = (k * PI) / 2 + PI / 4,
        p = pol([0, 0], r * 0.5, a);
      bar(m, arc(p[0], p[1], r * 0.42, a - 2.7, a + 2.7, 8), 0.026, 0.03);
    }
    accent(m, () => boss(m, 0, 0, r * 0.24, 0.028, 6));
  });

export const rosePanel = (R) =>
  glazed('rose' + R, (m) => {
    const c = [0, 0],
      w = 0.075,
      t = 0.08,
      N = 12,
      da = TAU / N,
      r0 = R * 0.3,
      r1 = R * 0.76,
      ro = R - w / 2;
    ring(m, 0, 0, ro, w, t, 40, { k: 6 });
    for (let k = 0; k < 4; k++) cb(m, [pol(c, ro, (k * PI) / 2), pol(c, R + 0.06, (k * PI) / 2)], 0.05, 0.05, { k: 4 });
    ring(m, 0, 0, r1, 0.045, 0.06, 32, { k: 4 });
    ring(m, 0, 0, r0, 0.045, 0.06, 20, { k: 4 });
    for (let k = 0; k < N; k++) {
      const a0 = k * da,
        a1 = a0 + da,
        a = a0 + da / 2,
        T = pol(c, r1 - 0.01, a),
        rr = r1 * 0.82;
      bar(m, [pol(c, r0, a0), pol(c, r1, a0)], 0.036, 0.045);
      bar(
        m,
        [
          ...bez(pol(c, r0, a0), pol(c, rr, a0), pol(c, rr * 1.1, a - da * 0.3), T, 4),
          ...bez(T, pol(c, rr * 1.1, a + da * 0.3), pol(c, rr, a1), pol(c, r0, a1), 4).slice(1),
        ],
        0.032,
        0.036,
      );
      leaf(m, pol(c, r0 + 0.01, a), a, (r1 - r0) * 0.4, r0 * da * 0.8, 0.036, { n: 3 });
      const band = ro - w / 2 - r1,
        e = pol(c, r1 + band / 2 + 0.005, a);
      hoopB(m, e[0], e[1], band / 2 - 0.012, 0.03, 0.036, 10);
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      leaf(m, pol(c, r0 * 0.25, a), a, r0 * 0.75, r0 * 0.4, 0.04, { n: 3 });
    }
    accent(m, () => boss(m, 0, 0, r0 * 0.36, 0.05, 10));
    const S = sub(m, 512),
      rr = R * 0.16,
      cc = [R - rr - 0.02, R - rr - 0.02];
    ring(S, cc[0], cc[1], rr, 0.032, 0.04, 14, { k: 4 });
    accent(S, () => boss(S, cc[0], cc[1], rr * 0.4, 0.03, 6));
    for (let i = 0; i < 4; i++) bar(S, [cc, pol(cc, rr, (i * PI) / 2)], 0.024, 0.028);
    bar(
      S,
      [
        [cc[0] + rr, cc[1]],
        [R + 0.06, cc[1]],
      ],
      0.03,
      0.03,
    );
    bar(
      S,
      [
        [cc[0], cc[1] + rr],
        [cc[0], R + 0.05],
      ],
      0.03,
      0.03,
    );
    for (const [x, y] of [
      [0.5, 0.94],
      [0.94, 0.5],
    ]) {
      hoopB(S, x * R, y * R, R * 0.055, 0.026, 0.03, 10);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) stamp(m, S, onXY(0, 0, 0, sx, sy));
  });

export const wallFan = (R, H) =>
  glazed(`wf${R},${H}`, (m) => {
    const E = (f, a) => [R * f * Math.cos(a), H * f * Math.sin(a)],
      N = 10,
      da = PI / N,
      f0 = 0.28,
      f1 = 0.8;
    const A = (f, n) => ell(0, 0, R * f, H * f, 0, PI, n);
    cb(m, ell(0, 0, R - 0.03, H - 0.03, 0, PI, 32), 0.065, 0.07, { k: 6 });
    cb(m, A(f1, 26), 0.04, 0.05, { k: 4 });
    cb(m, A(f0, 14), 0.045, 0.055, { k: 4 });
    bar(m, A(0.5, 20), 0.03, 0.036);
    for (let k = 0; k < N; k++) {
      const a0 = k * da,
        a1 = a0 + da,
        a = a0 + da / 2,
        T = E(f1, a);
      if (k) bar(m, [E(f0, a0), E(f1, a0)], 0.036, 0.04);
      bar(
        m,
        [
          ...bez(E(f0, a0), E(0.66, a0), E(0.74, a - da * 0.3), T, 5),
          ...bez(T, E(0.74, a + da * 0.3), E(0.66, a1), E(f0, a1), 5).slice(1),
        ],
        0.032,
        0.036,
      );
      const e = E((f1 + 0.95) / 2, a),
        q = E(f1, a),
        q2 = E(0.95, a),
        r = Math.min(G.d2(q, q2) / 2 - 0.01, G.d2(E(0.87, a0), E(0.87, a1)) / 2 - 0.015);
      hoopB(m, e[0], e[1], r, 0.028, 0.034, 10);
    }
    for (let k = 0; k < 5; k++) {
      const a = ((k + 0.5) / 5) * PI,
        T = E(f0, a);
      leaf(m, [T[0] * 0.3, T[1] * 0.3], Math.atan2(T[1], T[0]), Math.hypot(...T) * 0.68, 0.08, 0.04, { n: 3 });
    }
    accent(m, () => plate(m, ell(0, 0.02, R * 0.12, H * 0.13, 0, PI, 10), 0.08));
    mirror(m, 0, (S) => {
      let best = [0, 0, 0];
      const C = ell(0, 0, R, H, 0, PI / 2, 40);
      for (let i = 1; i < 30; i++)
        for (let j = 1; j < 30; j++) {
          const x = R * (0.4 + (0.6 * i) / 30),
            y = H * (0.3 + (0.7 * j) / 30);
          if ((x / R) ** 2 + (y / H) ** 2 < 1) continue;
          let d = Math.min(R - x, H - y);
          for (const p of C) d = Math.min(d, Math.hypot(p[0] - x, p[1] - y));
          if (d > best[2]) best = [x, y, d];
        }
      const [x, y, r] = best,
        rr = r - 0.012;
      ring(S, x, y, rr, 0.032, 0.04, 16, { k: 4 });
      for (let k = 0; k < 4; k++) {
        const a = (k * PI) / 2 + PI / 4,
          p = pol([x, y], rr * 0.5, a);
        bar(S, arc(p[0], p[1], rr * 0.42, a - 2.7, a + 2.7, 7), 0.026, 0.03);
      }
      accent(S, () => boss(S, x, y, rr * 0.25, 0.03, 6));
      bar(
        S,
        [
          [x + rr, y],
          [R + 0.06, y],
        ],
        0.03,
        0.03,
      );
      bar(
        S,
        [
          [x, y + rr],
          [x, H + 0.04],
        ],
        0.03,
        0.03,
      );
      for (const arm of [0, 1]) {
        let px = x,
          py = y,
          pr = rr;
        for (let k = 0; k < 3; k++) {
          let nb = null;
          for (let i = 1; i < 80; i++) {
            const f = i / 80;
            let cx, cy, q;
            if (!arm) {
              cx = mix(px, 0, f);
              const ye = H * Math.sqrt(Math.max(0, 1 - (cx / R) ** 2));
              q = (H - ye) / 2;
              cy = H - q;
            } else {
              cy = mix(py, 0, f);
              const xe = R * Math.sqrt(Math.max(0, 1 - (cy / H) ** 2));
              q = (R - xe) / 2;
              cx = R - q;
            }
            for (const p of C) q = Math.min(q, Math.hypot(p[0] - cx, p[1] - cy));
            if (Math.hypot(cx - px, cy - py) > q + pr) {
              nb = [cx, cy, q];
              break;
            }
          }
          if (!nb || nb[2] < 0.05) break;
          hoopB(S, nb[0], nb[1], nb[2] - 0.01, 0.026, 0.03, 10);
          [px, py, pr] = nb;
        }
      }
    });
  });
