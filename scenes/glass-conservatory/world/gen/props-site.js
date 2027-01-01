import { X, add, sub, scale, madd, dot, cross, len, norm } from './kit.js';
import { noise, fbm, clamp, mix, ss } from '../layout.js';
import {
  TAU,
  cmix,
  ck,
  sc3,
  seat,
  lathe,
  torus,
  ball,
  rod,
  hexNut,
  disc,
  sheet,
  spline,
  resample,
  line,
  tube,
  rope,
  prism,
  timber,
  blk,
  strap,
  plate,
  fillet,
  frames,
  ringPts,
} from './props-geo.js';
import { C, mk, woodCol, brassCol, ironCol } from './props-tools.js';
const PC = (f) => (u, k, p, n, c) => f(u, p, n, c);
export function ladder(rng, { L = 3.6 } = {}) {
  return mk((o) => {
    const hw = (y) => 0.17 + 0.05 * (1 - y / L) + 0.1 * Math.pow(Math.max(0, 1 - y / 1.3), 1.6);
    const sw = 0.042,
      dep = (y) => mix(0.082, 0.056, y / L),
      base = [0.15, 0.115, 0.085];
    for (const s of [-1, 1]) {
      const m = o.s('wood', base, [0.08, 0.12, 0.05, rng()], 1, 0.6),
        pts = [];
      for (let i = 0; i <= 26; i++) {
        const y = i < 12 ? (i / 12) * 1.4 : mix(1.4, L, (i - 12) / 14);
        pts.push([s * hw(y), 0.01 + (y * (L - 0.01)) / L, 0]);
      }
      const wc = woodCol(rng, base, {
        grey: 0.45,
        foot: 0.05,
        hand: (p) => 0.6 * ss(0.8, 1.2, p[1]) * ss(2.6, 2.2, p[1]),
      });
      const sec = [
        [-sw / 2, -0.036],
        [-sw / 2 + 0.006, -0.041],
        [0, -0.041],
        [sw / 2 - 0.006, -0.03],
        [sw / 2, -0.012],
        [sw / 2, 0.012],
        [sw / 2 - 0.006, 0.03],
        [0, 0.041],
        [-sw / 2 + 0.006, 0.041],
        [-sw / 2, 0.036],
      ];
      const F = frames(pts, false, [0, 0, 1]),
        sideS = F.map((f) => f.B),
        sg = Math.sign(sideS[0][0]) * s;
      const sc = sg < 0 ? sec : sec.map(([x, y]) => [-x, y]).reverse();
      prism(
        m,
        sc.map(([x, y]) => [y, x]),
        pts.map((p, i) => ({ p, S: F[i].N, U: F[i].B, k: [dep(p[1]) / 0.082, 1], u: p[1] / L })),
        { col: PC(wc), crease: 0.6, capK: 0.7 },
      );
    }
    const rusty = [0.07, 0.055, 0.045],
      n = Math.floor((L - 0.45) / 0.25);
    for (let i = 0; i < n; i++) {
      const y = 0.32 + i * 0.25,
        w = hw(y) - sw / 2 + 0.004,
        fresh = i === 5,
        col = fresh ? ck(C.fresh, 0.9) : ck(base, rng.range(0.85, 1.15)),
        use = fresh ? 0 : ss(11, 3, i);
      o.s('wood', col, [0.2, 0.05, 0.05, rng()]);
      const f = o.at(X.chain(X.translate(-w, y, 0.003), X.rotZ(-Math.PI / 2))),
        pr = [];
      for (let k = 0; k <= 6; k++) {
        const u = k / 6;
        pr.push([0.0165 * (0.85 + 0.2 * Math.sin(u * Math.PI)), u * 2 * w]);
      }
      lathe(f.get('wood'), pr, 8, {
        uvr: 0.016,
        sx: 1.15,
        sz: 0.85,
        bump: (a, r, yy) => -0.004 * use * Math.exp(-((yy / (2 * w) - 0.5) ** 2) / 0.03) * Math.max(0, -Math.cos(a)),
        col: (q, yy, a, ii, c) => {
          const u = yy / (2 * w),
            mid = Math.exp(-((u - 0.5) ** 2) / 0.05) * use,
            upw = ss(-0.2, 1, -Math.cos(a));
          sc3(c, fresh ? col : cmix(cmix(col, [0.27, 0.19, 0.12], mid * 0.7 * upw), C.damp, i < 3 ? 0.5 * mid : 0));
          c[4] = 0.1 + mid;
          c[5] = 0.3 * ss(0.2, 0, Math.min(u, 1 - u));
        },
      });
      const em = o.s('wood', ck(col, 0.6), [0.3, 0, 0, 0.5]);
      for (const s of [-1, 1]) {
        const xo = s * (hw(y) + sw / 2 - 0.001);
        rod(
          em,
          [xo, y, 0.003],
          [xo + s, y, 0.003],
          [
            [0.012, 0],
            [0.011, 0.002],
            [0, 0.002],
          ],
          8,
        );
      }
      if (i % 4 === 1) {
        const im = o.s('iron', rusty, [0.7, 0, 0.1, rng()]),
          yy = y - 0.035,
          ww = hw(yy) + sw / 2 - 0.002;
        rod(im, [-ww + sw, yy, 0.003], [ww - sw, yy, 0.003], 0.0045, 5, { open: true });
        for (const s of [-1, 1]) {
          disc(im, [s * ww, yy, 0.003], [s, 0, 0], 0.017, 0.003, 8);
          hexNut(im, [s * (ww + 0.003), yy, 0.003], [s, 0, 0], 0.01, 0.009);
        }
      }
    }
    {
      const y = 1.75,
        m = o.s('wood', C.fresh, [0.1, 0, 0, 0.3]);
      blk(m, [hw(y) + sw / 2 + 0.008, y, 0], [0.018, 0.5, 0.05], 0.004, {
        n: 2,
        col: woodCol(rng, C.fresh, { grey: 0.2 }),
      });
      const wm = o.s('metal', [0.16, 0.14, 0.12], [0.6, 0, 0, 0.4]);
      for (const yy of [y - 0.08, y + 0.12])
        for (let k = 0; k < 3; k++)
          tube(
            wm,
            Array.from({ length: 13 }, (_, i) => {
              const a = (i / 12) * TAU,
                c = Math.cos(a),
                s = Math.sin(a);
              return [
                hw(yy) + 0.009 + 0.033 * Math.sign(c) * Math.abs(c) ** 0.5,
                yy - 0.03 + k * 0.006,
                0.038 * Math.sign(s) * Math.abs(s) ** 0.5,
              ];
            }),
            0.0028,
            3,
            { closed: true },
          );
    }
    {
      const y = 0.32 + 3 * 0.25,
        x = -hw(y) + sw / 2;
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const a = (i / 10) * TAU;
        pts.push([x + 0.006 + (i / 60) * 0.07, y + Math.cos(a) * 0.021, 0.003 + Math.sin(a) * 0.019]);
      }
      tube(o.s('rope', C.twine, [0.1, 0, 0, 0.3]), pts, 0.006, 5);
    }
    const im = o.s('iron', rusty, [0.7, 0, 0.3, 0.4]);
    for (const s of [-1, 1]) {
      blk(im, [s * hw(0), 0.008, 0], [sw + 0.008, 0.016, dep(0) + 0.006], 0.003, { capK: 1 });
      for (const q of [-1, 1])
        blk(im, [s * hw(0) + q * (sw / 2 + 0.002), 0.07, 0], [0.005, 0.12, 0.036], 0.0015, { capK: 1 });
    }
    return { foot: hw(0), L };
  });
}
export function leanLadder(o, xf, ground, { lean = 0.29, maxTop = 3.85 } = {}) {
  const foot = [],
    L = [];
  o.each((x, y, z) => (y < 0.03 ? foot : L).push([x, y, z]));
  const body = L.filter((_, i) => i % 3 === 0),
    ft = foot.filter((_, i) => i % 2 === 0),
    hw = o.info.foot;
  let roll = 0,
    F;
  const solve = () => {
    const L0 = X.chain(X.rotX(-lean), X.rotZ(roll));
    let mz = 1e9;
    for (const p of body) mz = Math.min(mz, X.apply(L0, p)[2]);
    const f = X.mul(xf, X.mul(X.translate(0, 0, -mz), L0));
    let gl = 1e9,
      gr = 1e9;
    for (const p of ft) {
      const w = X.apply(f, p),
        g = w[1] - ground(w[0], w[2]);
      if (p[0] < 0) gl = Math.min(gl, g);
      else gr = Math.min(gr, g);
    }
    return { f, gl, gr };
  };
  for (let it = 0; it < 10; it++) {
    const { f, gl, gr } = solve();
    roll -= ((gr - gl) / (2 * hw)) * 0.9;
    const top = X.apply(f, [0, o.info.L, 0])[1] - Math.min(gl, gr) - xf[7];
    if (top > maxTop) lean += (top - maxTop) * 0.8 + 0.002;
  }
  const r = solve();
  F = r.f;
  F[7] -= Math.min(r.gl, r.gr) + 0.008;
  const m = o.m.iron,
    d = m.d;
  for (let i = 0; i < m.n; i++) {
    const q = i * 20;
    if (d[q + 1] > 0.003) continue;
    let y = d[q + 1];
    for (let k = 0; k < 4; k++) {
      const p = X.apply(F, [d[q], y, d[q + 2]]);
      y += (ground(p[0], p[2]) - 0.003 - p[1]) / F[5];
    }
    d[q + 1] = Math.min(y, 0.012);
  }
  return F;
}
const invX = (f) => (p) => {
  const x = p[0] - f[3],
    y = p[1] - f[7],
    z = p[2] - f[11];
  return [f[0] * x + f[4] * y + f[8] * z, f[1] * x + f[5] * y + f[9] * z, f[2] * x + f[6] * y + f[10] * z];
};
export const localGround = (xf, g) => {
  const inv = invX(xf);
  return (x, z) => {
    const w = X.apply(xf, [x, 0, z]);
    return inv([w[0], g(w[0], w[2]), w[2]])[1];
  };
};
export function gardenBench(rng) {
  return mk((o) => {
    const half = 0.6,
      ex = half - 0.05,
      seatY = 0.42,
      iron = [0.04, 0.06, 0.05];
    const backZ = (y) => -0.2 - 0.26 * (y - seatY);
    const zs = [-0.15, -0.06, 0.03, 0.12, 0.205],
      ys = [0.0, -0.012, -0.014, -0.006, 0.004].map((v) => seatY + v);
    const rail = 0.026,
      bw = 0.036,
      sh = ex - bw / 2 - 0.003;
    const icol = (t, k, p, n, c) => {
      const q = fbm(p[2] * 7 + p[0] * 3, p[1] * 7, 6, 2),
        r = ss(0.1, 0, p[1]) * 0.5 + ss(0.62, 0.78, q) * 0.5;
      sc3(c, cmix(iron, [0.1, 0.055, 0.033], r), 0.9 + 0.2 * q);
      c[4] = clamp(0.25 + r, 0, 1);
      c[3] = mix(0.75, 1, ss(0, 0.25, p[1]));
    };
    const worn = (t, k, p, n, c) => {
      icol(t, k, p, n, c);
      const w = ss(0.3, 0.8, n[1]) * ss(-0.05, 0.15, p[2]);
      c[0] += 0.05 * w;
      c[1] += 0.045 * w;
      c[2] += 0.04 * w;
    };
    for (const s of [-1, 1]) {
      const x = s * ex,
        m = o.s('iron', iron, [0.35, 0.08, 0.1, rng()], 1, 0);
      const path = (a) =>
        spline(
          a.map(([z, y]) => [x, y, z]),
          0.03,
        );
      const bar = (a, w = bw, t = 0.026, opt = {}) =>
        strap(m, path(a), w, t, [1, 0, 0], { col: icol, bev: 0.005, ...opt });
      const rp = [
        [-0.205, ys[0] - rail / 2],
        ...zs.map((z, i) => [z, ys[i] - rail / 2 - 0.002]),
        [0.245, ys[4] - rail / 2 - 0.012],
      ];
      strap(m, path(rp), bw + 0.004, rail, [1, 0, 0], { col: icol, bev: 0.004 });
      strap(
        m,
        spline(
          rp.map(([z, y]) => [x - s * 0.036, y + 0.005, z]),
          0.04,
        ),
        0.036,
        rail - 0.01,
        [1, 0, 0],
        { col: icol, bev: 0.003 },
      );
      strap(
        m,
        [
          [backZ(0.5) - 0.012, 0.5],
          [backZ(0.86) - 0.012, 0.86],
        ].map(([z, y]) => [x - s * 0.036, y, z + 0.0065]),
        0.036,
        0.012,
        [1, 0, 0],
        { col: icol, bev: 0.002 },
      );
      const post = [
        [-0.215, 0.02],
        [-0.205, 0.1],
        [-0.19, 0.24],
        [-0.19, 0.36],
        [backZ(0.45) - 0.012, 0.45],
        [backZ(0.6) - 0.012, 0.6],
        [backZ(0.75) - 0.012, 0.75],
        [backZ(0.85) - 0.012, 0.85],
      ];
      bar(post, bw, 0.026, { k: (t) => [1, mix(1.25, 0.95, ss(0.1, 0.5, t))] });
      bar(
        [
          [0.2, 0.02],
          [0.195, 0.08],
          [0.165, 0.2],
          [0.17, 0.32],
          [0.19, ys[4] - 0.02],
        ],
        bw,
        0.03,
        { k: (t) => [1, 1.2 - 0.35 * Math.sin(t * Math.PI)] },
      );
      bar(
        [
          [-0.2, 0.17],
          [-0.1, 0.215],
          [0.0, 0.22],
          [0.1, 0.2],
          [0.165, 0.16],
        ],
        0.022,
        0.018,
      );
      const ring = ringPts([x, 0.303, -0.01], [1, 0, 0], 0.075, 24);
      tube(m, ring, 0.009, 6, { closed: true, col: (t, d, p, c) => icol(t, 0, p, d, c) });
      bar(
        [
          [0.16, ys[4] - 0.015],
          [0.17, 0.5],
          [0.155, 0.57],
          [0.16, 0.64],
        ],
        0.024,
        0.022,
      );
      bar(
        [
          [-0.07, ys[1] - 0.015],
          [-0.075, 0.52],
          [-0.09, 0.59],
          [-0.085, 0.65],
        ],
        0.02,
        0.018,
      );
      const arm = [0, 1, 2, 3, 4, 5].map((i) => [
        x,
        mix(0.655, 0.645, i / 5) - 0.008 * Math.sin((i / 5) * Math.PI),
        mix(backZ(0.655) - 0.01, 0.2, i / 5),
      ]);
      for (let i = 1; i <= 16; i++) {
        const a = (i / 16) * 4.6,
          rr = 0.036 - 0.0035 * a;
        arm.push([x, 0.645 - 0.036 + rr * Math.cos(a) - 0.0035 * a, 0.2 + rr * Math.sin(a)]);
      }
      strap(m, resample(spline(arm, 0.01), 0.018), 0.045, 0.018, [1, 0, 0], {
        col: worn,
        bev: 0.005,
        k: (t) => [1 - 0.4 * ss(0.7, 1, t), 1 - 0.3 * ss(0.7, 1, t)],
      });
      for (const z of [-0.215, 0.2]) {
        blk(m, [x, 0.01, z], [0.06, 0.02, 0.075], 0.005, { capK: 1 });
        blk(m, [x, 0.027, z], [0.046, 0.016, 0.058], 0.006, { capK: 1 });
      }
      const fin = o.R(x, 0.845, backZ(0.845) - 0.012, 0, -0.255).get('iron');
      lathe(
        fin,
        [
          [0.016, 0],
          [0.02, 0.008],
          [0.01, 0.016],
          [0.019, 0.03],
          [0.016, 0.045],
          [0, 0.052],
        ],
        12,
      );
    }
    const m = o.s('iron', iron, [0.5, 0.1, 0.1, 0.5], 1, 0);
    rod(m, [-ex - 0.012, 0.22, -0.01], [ex + 0.012, 0.22, -0.01], 0.01, 8, { open: true });
    for (const s of [-1, 1]) hexNut(m, [s * (ex + 0.011), 0.22, -0.01], [s, 0, 0], 0.014, 0.012);
    const teak = [0.15, 0.095, 0.058],
      bolt = (p, d) =>
        rod(
          o.s('iron', [0.06, 0.055, 0.05], [0.8, 0, 0, 0.3]),
          p,
          add(p, d),
          [
            [0.008, 0],
            [0.0065, 0.003],
            [0, 0.0045],
          ],
          8,
        );
    const sitter = (p) => Math.max(Math.exp(-((p[0] - 0.2) ** 2) / 0.04), 0.5 * Math.exp(-((p[0] + 0.25) ** 2) / 0.03));
    const slat = (a, b, w, t, up, fresh, moss) => {
      const wm = o.s('wood', teak, [0.3, moss, 0.1, rng()]),
        col = ck(
          cmix(fresh ? [0.2, 0.13, 0.075] : teak, [0.14, 0.12, 0.098], fresh ? 0 : rng.range(0.35, 0.6)),
          rng.range(0.86, 1.12),
        ),
        sd = rng() * 50;
      timber(wm, a, b, w, t, {
        up,
        bev: 0.007,
        soft: 2,
        sw: 1,
        n: 8,
        capK: 0.7,
        col: (u, p, n, c) => {
          sc3(c, col, (0.82 + 0.3 * noise(p[0] * 5 + sd + p[1] * 3, p[2] * 5 + p[1] * 2, 1)) * (n[1] > 0.7 ? 1.08 : 1));
          c[3] = n[1] < -0.5 ? 0.7 : 1;
          const k = dot(n, up) > 0.6 ? sitter(p) : 0,
            e = ss(0.4, 0.53, Math.abs(p[0]));
          c[0] *= (1 + 0.4 * k) * (1 - 0.2 * e);
          c[1] *= (1 + 0.32 * k) * (1 - 0.2 * e);
          c[2] *= (1 + 0.22 * k) * (1 - 0.2 * e);
          c[4] = clamp(0.3 + k, 0, 1);
        },
      });
    };
    zs.forEach((z, i) => {
      const t = 0.026;
      slat(
        [-sh, ys[i] + t / 2 - 0.002, z],
        [sh, ys[i] + t / 2 - 0.002, z],
        0.078,
        t,
        [0, 1, 0],
        i === 3,
        i === 0 ? 0.3 : 0.08,
      );
      for (const s of [-1, 1]) bolt([s * (sh - 0.018), ys[i] + t - 0.002, z], [0, 1, 0]);
    });
    const up = norm([0, 0.26, 1]);
    for (let i = 0; i < 3; i++) {
      const y = 0.57 + i * 0.115,
        c = madd([-0.0, y, backZ(y) + 0.001], up, 0.012);
      slat([-sh, c[1], c[2]], [sh, c[1], c[2]], 0.095, 0.024, up, false, 0.05);
      for (const s of [-1, 1]) bolt(madd([s * (sh - 0.018), c[1], c[2]], up, 0.012), up);
    }
    return { ex };
  });
}
export function seatBench(o, R0, g) {
  const ex = o.info.ex;
  const hs = [
    [-ex, -0.215],
    [ex, -0.215],
    [-ex, 0.2],
    [ex, 0.2],
  ].map(([x, z]) => {
    const p = X.apply(R0, [x, 0, z]);
    return g(p[0], p[2]);
  });
  const pitch = (hs[2] + hs[3] - (hs[0] + hs[1])) / 2 / 0.415,
    roll = (hs[1] + hs[3] - (hs[0] + hs[2])) / 2 / (2 * ex);
  const F = seat(o, X.chain(R0, X.rotX(-pitch), X.rotZ(roll)), g, 0.01);
  const m = o.m.iron,
    d = m.d;
  for (let q = 0; q < m.n * 20; q += 20) {
    if (d[q + 1] > 0.006) continue;
    const p = X.apply(F, [d[q], d[q + 1], d[q + 2]]);
    d[q + 1] -= (p[1] - d[q + 1] - g(p[0], p[2]) + 0.003) * (1 - d[q + 1] / 0.006);
  }
  return F;
}
export function pail(rng, { fill = 'water' } = {}) {
  return mk((o) => {
    const R0 = 0.11,
      R1 = 0.15,
      H = 0.27,
      rr = (y) => mix(R0, R1, y / H),
      sd = rng() * 9;
    const zc = (r, y, a, i, c) => {
      const n = fbm(Math.cos(a) * 1.5 + sd + y * 4, Math.sin(a) * 1.5 + y * 7, 4, 2);
      sc3(c, cmix(ck(C.zinc, 0.7 + 0.4 * n), C.rust, 0.5 * ss(0.06, 0, y + (n - 0.5) * 0.1)));
    };
    const pr = [
      [0, 0.012],
      [R0 - 0.005, 0.012],
      [R0 - 0.004, 0],
      [R0 + 0.003, 0.003],
      [R0 + 0.003, 0.02],
      [rr(0.025), 0.025],
      [rr(0.17), 0.17],
      [rr(0.18) + 0.004, 0.18],
      [rr(0.19), 0.19],
      [rr(0.21), 0.21],
      [rr(0.22) + 0.004, 0.22],
      [rr(0.23), 0.23],
      [R1, H - 0.006],
      [R1 + 0.006, H],
      [R1 + 0.002, H + 0.005],
      [R1 - 0.003, H],
      [rr(0.12) - 0.003, 0.12],
    ];
    lathe(o.s('metal', C.zinc, [0.3, 0, 0.6, rng()], 1, 0.2), pr, 28, {
      crease: 0.6,
      col: zc,
      bump: (a, r, y) => -0.01 * Math.exp(-((a - 1.5) ** 2) / 0.15 - (y - 0.12) ** 2 / 0.004),
    });
    for (const s of [-1, 1])
      plate(
        o.R(0, H - 0.015, s * (R1 + 0.006), 0, 0).s('metal', C.zinc, [0.3, 0, 0.5, 0.2]),
        fillet(
          [
            [-0.025, -0.03],
            [0.025, -0.03],
            [0.012, 0.03],
            [-0.012, 0.03],
          ],
          0.008,
          2,
        ),
        0.004,
        0.001,
      );
    const tilt = 1.42,
      bail = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI,
        q = Math.sin(a) * 0.185;
      bail.push([
        q * Math.sin(tilt),
        H + 0.012 + q * Math.cos(tilt),
        Math.cos(a) * (R1 + 0.012 + 0.012 * Math.sin(2 * a)),
      ]);
    }
    tube(o.s('metal', [0.25, 0.25, 0.25], [0.4, 0, 0.5, 0.2]), bail, 0.0035, 4);
    rod(
      o.s('wood', [0.12, 0.08, 0.05], [0.6, 0, 0.3, 0.3]),
      add(bail[8], [0.003, 0, -0.045]),
      add(bail[8], [0.003, 0, 0.045]),
      [
        [0.004, 0],
        [0.011, 0.008],
        [0.013, 0.045],
        [0.011, 0.082],
        [0.004, 0.09],
      ],
      8,
      { uvr: 0.012 },
    );
    if (fill) {
      lathe(
        o.s('glossy', [0.025, 0.03, 0.025], [0, 0, 1, 0.2], 0.8, 0),
        [
          [rr(0.19) - 0.002, 0.19],
          [0, 0.19],
        ],
        24,
      );
    }
  });
}
export function limbProp(rng, { h = 3.3, lr = 0.11, slope = 0, bury = 0.25 } = {}) {
  return mk((o) => {
    const y0 = h - 0.32,
      ic = ironCol(C.iron, 3, 0.6),
      lc = (r, y, a, i, c) => {
        ic([r * Math.cos(a), y, r * Math.sin(a)], null, c);
        if (y < 0.4) {
          sc3(c, cmix(c, [0.07, 0.08, 0.04], ss(0.4, 0, y) * 0.6));
          c[5] = 0.6 * ss(0.5, 0.1, y);
          c[6] = 0.4 * ss(0.4, 0, y);
        }
        c[4] = Math.max(c[4], 0.4 * Math.exp(-((y - 1.2) ** 2) / 0.05));
      };
    const m = o.s('iron', C.iron, [0.2, 0.1, 0.05, rng()], 1, 0.6);
    lathe(
      m,
      [
        [0.13, -bury],
        [0.13, 0.03],
        [0.12, 0.04],
        [0.08, 0.05],
        [0.075, 0.12],
        [0.055, 0.2],
        [0.05, 0.3],
        [0.062, 0.315],
        [0.05, 0.33],
        [0.046, 0.9],
      ],
      14,
      { col: lc, crease: 0.6 },
    );
    lathe(
      m,
      [
        [0.046, 0.88],
        [0.058, 0.89],
        [0.058, 0.92],
        [0.045, 0.93],
        [0.04, 1.3],
        [0.036, y0 - 0.5],
        [0.048, y0 - 0.48],
        [0.048, y0 - 0.45],
        [0.036, y0 - 0.44],
        [0.034, y0 - 0.2],
        [0.05, y0 - 0.15],
        [0.045, y0 - 0.1],
        [0.02, y0 - 0.08],
      ],
      14,
      { col: lc, crease: 0.6 },
    );
    for (let k = 0; k < 4; k++)
      hexNut(m, [Math.cos(k * 1.57 + 0.7) * 0.1, 0.04, Math.sin(k * 1.57 + 0.7) * 0.1], [0, 1, 0], 0.013, 0.02);
    const st = o.s('metal', [0.2, 0.18, 0.16], [0.5, 0, 0, 0.3]);
    lathe(
      st,
      Array.from({ length: 15 }, (_, i) => [i % 2 ? 0.024 : 0.02, y0 - 0.1 + i * 0.01]),
      10,
    );
    hexNut(st, [0, y0 - 0.08, 0], [0, 1, 0], 0.04, 0.04, true);
    rod(st, [-0.09, y0 - 0.06, 0], [0.09, y0 - 0.06, 0], 0.008, 6);
    const pad = 0.045,
      cr = o.at(X.chain(X.translate(0, y0 + 0.05, 0), X.rotZ(Math.atan(slope)))),
      cy = h + lr - (y0 + 0.05),
      Ri = lr;
    rod(o.s('iron', C.iron, [0.3, 0.1, 0, 0.5]), [0, y0 + 0.03, 0], [0, h - pad, 0], 0.024, 8);
    const arc = (x, R, a0 = -1.35, a1 = 1.35, n = 12) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = mix(a0, a1, i / n);
        return [x, cy - Math.cos(a) * R, Math.sin(a) * R];
      });
    strap(cr.get('iron'), arc(0, Ri + pad + 0.01), 0.12, 0.024, [1, 0, 0], { bev: 0.006 });
    for (const s of [-1, 1])
      tube(
        cr.get('iron'),
        spline(
          [
            [0, 0.0, 0],
            [0, 0.12, s * 0.1],
            [0, cy - (Ri + pad + 0.02) * 0.6, s * (Ri + pad + 0.02) * 0.8],
          ],
          0.05,
        ),
        0.014,
        6,
      );
    const wcol = (u, v, p, c) => sc3(c, C.sacking, 0.7 + 0.5 * noise(u * 8, v * 5 + p[0], 3));
    sheet(
      cr.s('rope', C.sacking, [0.05, 0.35, 0.2, rng()], 1, 0),
      14,
      6,
      (u, v) => {
        const a = mix(-1.6, 1.6, u),
          e = Math.abs(v - 0.5) * 2,
          R = Ri + 0.008 + 0.004 * Math.sin(u * 30);
        return [
          (v - 0.5) * 0.26 + 0.01 * Math.sin(u * 17),
          cy - Math.cos(a) * (R + 0.01 * ss(0.4, 0.8, e)),
          Math.sin(a) * R,
        ];
      },
      (u, v) => 0.02 + 0.025 * (1 - ss(0.75, 1, Math.abs(v - 0.5) * 2)) * Math.sin(u * 3.14),
      { out: [0, cy, 0], su: 0.5, sv: 0.3, col: wcol, cavAO: 0.4 },
    );
    const rm = cr.s('rope', ck(C.twine, 0.85), [0.1, 0.3, 0.2, rng()], 1, 0.1);
    for (const s of [-1, 1]) {
      const pts = [];
      const turns = 3,
        n = turns * 18;
      for (let i = 0; i <= n; i++) {
        const a = (i / 18) * TAU,
          under = Math.cos(a);
        const R = Ri + 0.012 + 0.02 * ss(0.0, 0.5, under) + (under > 0.2 ? 0.01 : 0);
        pts.push([s * (0.085 + (i / n) * 0.09), cy - Math.cos(a) * R, Math.sin(a) * (R + 0.008)]);
      }
      tube(rm, pts, 0.012, 6, { bump: (t, a) => 1 + 0.15 * Math.sin(a * 2 + t * 150) });
    }
    rope(
      rm,
      spline(
        [
          [0.17, cy - Ri - 0.035, 0.03],
          [0.19, cy - Ri - 0.2, 0.06],
          [0.17, cy - Ri - 0.42, 0.05],
          [0.2, cy - Ri - 0.55, 0.07],
        ],
        0.05,
      ),
      0.011,
      { seg: 4, q: 3, cap: true },
    );
    ball(rm, [0.17, cy - Ri - 0.04, 0.03], 0.024, 8, 0.8);
    return { bake: { floor: 0, k: 0.8 } };
  });
}
function wheel(m, R, y, col, n = 5, seg = 24) {
  torus(m, R, R * 0.11, seg, 6, {
    y,
    col: (rr, yy, a, i, c) => {
      const w = ss(0.4, 0.75, noise(Math.cos(a) * 2 + 3, Math.sin(a) * 2, 3));
      sc3(c, cmix(col, [0.09, 0.07, 0.06], w));
      c[4] = 0.5 + 0.5 * w;
    },
  });
  lathe(
    m,
    [
      [0, y - R * 0.08],
      [R * 0.22, y - R * 0.08],
      [R * 0.25, y + R * 0.05],
      [R * 0.2, y + R * 0.2],
      [0, y + R * 0.2],
    ],
    10,
  );
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU,
      P = (q, h, d = 0) => [Math.cos(a + d) * q * R, y + h * R, Math.sin(a + d) * q * R];
    tube(m, [P(0.2, 0.12), P(0.45, 0.14, 0.12), P(0.7, 0.08, 0.22), P(0.95, 0, 0.26)], R * 0.075, 5);
  }
}
export function heatingRun(
  rng,
  { L = 12.25, ground = () => 0, r = 0.05, lift = 0.18, pitch = 0.19, joint = 2.74, side = -1 } = {},
) {
  return mk((o) => {
    let gmax = -9,
      gs = 0,
      gn = 0;
    for (let z = 0; z <= L + 0.5; z += 0.25) {
      const g = ground(0, z);
      gmax = Math.max(gmax, g);
      gs += g;
      gn++;
    }
    const yLo = Math.max(gs / gn + lift, gmax + 0.1),
      yHi = yLo + pitch,
      vz = L - 0.45,
      paint = [0.06, 0.06, 0.058];
    const pc = (p, n, c, more = 0) => {
      const q = fbm(p[2] * 1.3 + p[1] * 3, p[1] * 5 + p[0] * 5, 21, 2),
        cold = ss(4, 0, p[2]) * 0.4;
      const ru = clamp(ss(0.6, 0.8, q) * 0.5 + more + cold, 0, 1);
      sc3(c, cmix(cmix(paint, C.rust, ru * 0.8), [0.1, 0.095, 0.085], 0.4 * ss(0.7, 1, n[1])), 0.9 + 0.2 * q);
      c[4] = 0.15 + ru * 0.6;
      c[3] = mix(0.7, 1, n[1] * 0.5 + 0.5);
    };
    const fr = r * 1.65;
    const flange = (c0, leak = 0) => {
      o.s('iron', paint, [0.3, 0, leak, rng()], 1, 0.5);
      const fm = o.at(X.alignY([0, 0, 1], c0)).get('iron'),
        sd = rng() * 9;
      lathe(
        fm,
        [
          [r, -0.05],
          [r + 0.01, -0.022],
          [fr, -0.022, 1],
          [fr, -0.003],
          [fr - 0.006, 0, 1],
          [fr, 0.003],
          [fr, 0.022, 1],
          [r + 0.01, 0.022],
          [r, 0.05],
        ],
        12,
        {
          crease: 0.6,
          col: (rr, y, a, i, c) =>
            sc3(c, cmix(paint, C.rust, y === 0 ? 0.9 : 0.2 + 0.4 * noise(a * 1.5, sd, 3) + leak * 0.4)),
        },
      );
      for (let k = 0; k < 4; k++) {
        const a = ((k + 0.5) / 4) * TAU;
        for (const s of [-1, 1])
          rod(
            fm,
            [Math.cos(a) * fr * 0.8, s * 0.021, Math.sin(a) * fr * 0.8],
            [Math.cos(a) * fr * 0.8, s, Math.sin(a) * fr * 0.8],
            [
              [0.011, 0],
              [0.011, 0.012],
              [0.004, 0.013],
              [0.004, 0.022],
              [0, 0.023],
            ],
            4,
            { crease: 0.9 },
          );
      }
      if (leak) {
        o.leak(add(c0, [0, -fr, 0]), 0.3, leak, 'joint');
      }
    };
    const socket = (c0) => {
      o.s('iron', paint, [0.4, 0, 0, rng()], 1, 0.5);
      rod(
        o.get('iron'),
        c0,
        add(c0, [0, 0, 1]),
        [
          [r, -0.1],
          [r + 0.004, -0.07],
          [r + 0.018, -0.05],
          [r + 0.02, 0.04],
          [r + 0.026, 0.045],
          [r + 0.026, 0.065, 1],
          [r + 0.012, 0.065, 1],
          [r + 0.012, 0.055, 1],
          [r, 0.055],
        ],
        12,
        {
          crease: 0.6,
          col: (rr, y, a, i, c) => {
            if (i >= 7) {
              sc3(c, [0.2, 0.18, 0.15]);
              c[8] = 0.8;
            } else sc3(c, cmix(paint, C.rust, 0.3));
          },
        },
      );
    };
    const pipe = (pts, more) =>
      tube(o.s('iron', paint, [0.15, 0, 0, rng()]), pts, r, 10, {
        col: (t, d, p, c) => pc(p, d, c, more ? more(p) : 0),
      });
    const run = (y, a, b) =>
      pipe(
        line([0, y, a], [0, y, b], Math.max(1, Math.ceil((b - a) / 0.7))),
        (p) => 0.4 * ss(0.5, 0.03, Math.min(p[2] - a, b - p[2])),
      );
    const joints = [];
    let n = 0;
    for (const [y, first, end] of [
      [yLo, 0.65, L],
      [yHi, 1.35, vz - 0.1],
    ]) {
      let a = 0;
      for (let z = first; z < end - 0.6; z += joint) {
        run(y, a, z);
        (n++ % 3 === 1 ? socket : (q) => flange(q, n === 6 ? 0.8 : 0))([0, y, z]);
        joints.push(z);
        a = z;
      }
      run(y, a, end);
    }
    flange([0, yHi, 0]);
    flange([0, yLo, 0]);
    {
      const Rb = pitch / 2;
      pipe(
        Array.from({ length: 11 }, (_, i) => {
          const a = (i / 10) * Math.PI;
          return [0, yLo + Rb + Rb * Math.cos(a), -Rb * Math.sin(a)];
        }),
      );
    }
    const drop = (from, y, zs) => {
      const Rb = 0.12,
        zz = zs + Rb,
        pts = [[0, y, from]];
      let g = -9;
      for (let k = 0; k < 8; k++) g = Math.max(g, ground(Math.cos(k) * 0.09, zz + Math.sin(k) * 0.09));
      for (let i = 0; i <= 6; i++) {
        const a = ((i / 6) * Math.PI) / 2;
        pts.push([0, y - Rb + Rb * Math.cos(a), zs + Rb * Math.sin(a)]);
      }
      pts.push([0, g, zz]);
      pipe(pts, (p) => 0.6 * ss(g + 0.12, g, p[1]));
      flange([0, y, from]);
      o.s('iron', cmix(paint, C.rust, 0.3), [0.6, 0.2, 0.2, rng()]);
      lathe(
        o.T(0, g, zz).get('iron'),
        [
          [0.088, -0.06],
          [0.088, 0.02, 1],
          [0.062, 0.027],
          [r, 0.045],
        ],
        12,
        { crease: 0.6 },
      );
    };
    drop(L, yLo, L + 0.06);
    drop(vz + 0.1, yHi, L + 0.32);
    flange([0, yHi, vz - 0.1]);
    {
      const m = o.s('iron', [0.05, 0.062, 0.058], [0.3, 0, 0.3, 0.8]);
      rod(
        m,
        [0, yHi, vz - 0.07],
        [0, yHi, vz + 0.07],
        [
          [0.062, 0],
          [0.068, 0.03],
          [0.076, 0.07],
          [0.068, 0.11],
          [0.062, 0.14],
        ],
        12,
      );
      const f = o.align([side * 0.8, 0.6, 0], [0, yHi, vz]),
        fm = f.get('iron');
      lathe(
        fm,
        [
          [0.05, 0.04],
          [0.044, 0.11],
          [0.066, 0.114],
          [0.066, 0.138],
          [0.042, 0.142],
          [0.026, 0.19],
          [0.018, 0.2],
        ],
        12,
        { crease: 0.6 },
      );
      for (let k = 0; k < 4; k++) {
        const a = ((k + 0.5) / 4) * TAU;
        hexNut(fm, [Math.cos(a) * 0.054, 0.138, Math.sin(a) * 0.054], [0, 1, 0], 0.008, 0.012);
      }
      for (const s of [-1, 1])
        tube(
          fm,
          [
            [s * 0.03, 0.16, 0],
            [s * 0.036, 0.21, 0],
            [s * 0.02, 0.25, 0],
          ],
          0.008,
          5,
        );
      lathe(
        fm,
        [
          [0, 0.245],
          [0.03, 0.245],
          [0.03, 0.262],
          [0, 0.262],
        ],
        8,
        { crease: 0.5 },
      );
      const bm = f.s('brass', C.brass, [0.4, 0, 0.5, 0.5]);
      rod(bm, [0, 0.19, 0], [0, 0.29, 0], 0.01, 6, { open: true });
      hexNut(bm, [0, 0.198, 0], [0, 1, 0], 0.02, 0.02);
      hexNut(bm, [0, 0.3, 0], [0, 1, 0], 0.014, 0.014);
      wheel(f.s('iron', [0.11, 0.04, 0.03], [0.5, 0, 0, 0.3]), 0.1, 0.28, [0.11, 0.04, 0.03]);
      o.leak(X.apply(f.xf, [0, 0.21, 0]), 0.15, 0.4, 'gland');
    }
    const stands = [];
    for (let z = 0.35; z < vz - 0.7; z += 1.8) stands.push(joints.some((j) => Math.abs(j - z) < 0.15) ? z + 0.25 : z);
    stands.push(vz - 0.25);
    for (const zz of stands) {
      const g = Math.min(ground(0.06, zz), ground(-0.06, zz)),
        gt = Math.max(ground(0.06, zz), ground(-0.06, zz));
      o.s('iron', cmix(paint, C.rust, 0.25), [0.45, 0.2, 0.1, rng()], 1, 0.5);
      const f = o.T(0, 0, zz),
        m = f.get('iron'),
        top = yLo - r - 0.008;
      lathe(
        m,
        [
          [0.06, g - 0.03],
          [0.06, gt + 0.012],
          [0.03, gt + 0.03],
          [0.02, top - 0.02],
          [0.03, top],
        ],
        6,
        { sz: 0.8, crease: 0.6 },
      );
      for (const y of [yLo, yHi])
        strap(
          m,
          Array.from({ length: 7 }, (_, i) => {
            const a = mix(-2.9, -0.25, i / 6);
            return [Math.cos(a) * (r + 0.006), y + Math.sin(a) * (r + 0.006), 0];
          }),
          0.034,
          0.012,
          [0, 0, 1],
          { bev: 0 },
        );
      strap(
        m,
        spline(
          [
            [-side * 0.02, top - 0.03, 0],
            [-side * (r + 0.02), yLo - 0.03, 0],
            [-side * (r + 0.022), yHi - 0.04, 0],
            [-side * (r - 0.005), yHi - 0.03, 0],
            [0, yHi - r - 0.014, 0],
          ],
          0.06,
        ),
        0.026,
        0.016,
        [0, 0, 1],
        { bev: 0 },
      );
    }
    return {
      yLo,
      yHi,
      vz,
      bake: false,
      boxes: [
        [
          [-0.1, gmax - 0.3, -0.2],
          [0.1, yHi + 0.12, L + 0.6],
        ],
        [
          [Math.min(0, side * 0.38), gmax - 0.3, vz - 0.15],
          [Math.max(0, side * 0.38), yHi + 0.3, vz + 0.15],
        ],
      ],
    };
  });
}
export function standpipe(rng) {
  return mk((o) => {
    const ir = C.iron,
      m = o.s('iron', ir, [0.2, 0.15, 0.05, 0.3], 1, 0.6);
    const icol = (r, y, a, i, c) => {
      const wetF = ss(0.55, 1, Math.cos(a)) * ss(0.72, 0.6, y),
        q = fbm(Math.cos(a) * 1.5 + 4, y * 4 + Math.sin(a) * 1.5, 14, 2);
      let k = cmix(ir, C.rust, ss(0.58, 0.78, q + wetF * 0.12) * 0.6);
      k = cmix(k, [0.06, 0.08, 0.035], ss(0.12 + wetF * 0.15, 0, y) * 0.7);
      sc3(c, k, (0.9 + 0.2 * q) * (1 + 0.3 * Math.max(0, c[7])));
      c[6] = wetF * 0.8;
      c[5] = 0.5 * ss(0.2, 0, y);
    };
    lathe(
      m,
      [
        [0.082, -0.05],
        [0.082, 0.028],
        [0.077, 0.034],
        [0.058, 0.038],
        [0.056, 0.07],
        [0.046, 0.105],
        [0.044, 0.125],
        [0.048, 0.132],
        [0.037, 0.148],
      ],
      16,
      { col: icol, crease: 0.6 },
    );
    lathe(
      m,
      [
        [0.037, 0.14],
        [0.037, 0.18],
        [0.035, 0.4],
        [0.034, 0.58],
        [0.034, 0.625],
      ],
      40,
      {
        col: icol,
        ck: 0,
        bump: (a, r, y) => -0.004 * Math.abs(Math.sin(a * 5)) ** 2 * ss(0.16, 0.2, y) * ss(0.6, 0.56, y),
      },
    );
    lathe(
      m,
      [
        [0.034, 0.615],
        [0.044, 0.625],
        [0.045, 0.635],
        [0.04, 0.645],
        [0.04, 0.735],
        [0.05, 0.748],
        [0.05, 0.765],
        [0.036, 0.775],
        [0.035, 0.79],
        [0.03, 0.808],
        [0.018, 0.822],
        [0.009, 0.828],
        [0.016, 0.842],
        [0.014, 0.856],
        [0, 0.866],
      ],
      16,
      { col: icol, crease: 0.6 },
    );
    for (let k = 0; k < 4; k++) {
      const a = ((k + 0.5) / 4) * TAU;
      hexNut(m, [Math.cos(a) * 0.068, 0.035, Math.sin(a) * 0.068], [0, 1, 0], 0.008, 0.011);
    }
    const br = o.s('brass', C.brass, [0.2, 0, 0.3, 0.6], 1, 0.6),
      bc = brassCol(3),
      ty = 0.69,
      ox = 0.19,
      oy = 0.6;
    rod(
      br,
      [0.03, ty, 0],
      [1, ty, 0],
      [
        [0.032, 0],
        [0.032, 0.014],
        [0.024, 0.02],
        [0.017, 0.026],
        [0.017, 0.1],
      ],
      12,
      { col: bc },
    );
    hexNut(br, [0.056, ty, 0], [1, 0, 0], 0.024, 0.018, true);
    const vf = o.T(0.13, ty, 0),
      vb = vf.get('brass');
    lathe(
      vb,
      [
        [0, -0.032],
        [0.017, -0.03],
        [0.029, -0.015],
        [0.031, 0],
        [0.027, 0.015],
        [0.021, 0.024],
        [0.02, 0.04],
        [0.012, 0.058],
        [0.006, 0.06],
        [0.006, 0.1],
      ],
      14,
      { col: bc },
    );
    hexNut(vb, [0, 0.022, 0], [0, 1, 0], 0.028, 0.016, true);
    hexNut(vb, [0, 0.11, 0], [0, 1, 0], 0.009, 0.008);
    wheel(vf.s('iron', [0.13, 0.04, 0.03], [0.5, 0, 0.1, 0.5]), 0.045, 0.1, [0.13, 0.04, 0.03], 4, 20);
    const sp = [[0.14, ty, 0]];
    for (let i = 0; i <= 6; i++) {
      const a = ((i / 6) * Math.PI) / 2;
      sp.push([ox - 0.035 + Math.sin(a) * 0.035, ty - 0.035 + Math.cos(a) * 0.035, 0]);
    }
    sp.push([ox, oy + 0.02, 0]);
    o.s('brass', C.brass, [0.2, 0, 0.4, 0.6]);
    tube(o.get('brass'), sp, (t) => mix(0.018, 0.015, t), 10, {
      col: (t, d, p, c) => bc(0, t * 0.1, d[2] * 1.5, 0, c),
    });
    lathe(
      o.T(ox, oy, 0).get('brass'),
      [
        [0.015, -0.016],
        [0.019, -0.013],
        [0.019, -0.004],
        [0.025, -0.002, 1],
        [0.025, 0.016, 1],
        [0.018, 0.018],
        [0.018, 0.03],
        [0.015, 0.034],
      ],
      12,
      { col: bc, bump: (a, r) => (r > 0.024 ? 0.002 * Math.cos(a * 6) : 0) },
    );
    o.leak([ox, oy - 0.01, 0], 0.25, 0.7, 'tap');
    return { out: [ox, oy - 0.014, 0] };
  });
}
function nozzle() {
  return mk((o) => {
    const m = o.s('brass', C.brass, [0.3, 0, 0.8, 0.2]),
      bc = brassCol(7);
    lathe(
      m,
      [
        [0.015, 0],
        [0.018, 0.002],
        [0.018, 0.02],
        [0.02, 0.022],
        [0.02, 0.042],
        [0.016, 0.045],
        [0.016, 0.056],
        [0.022, 0.058],
        [0.022, 0.072],
        [0.017, 0.075],
        [0.012, 0.135],
        [0.0135, 0.138],
        [0.0135, 0.145],
        [0.006, 0.145],
        [0, 0.125],
      ],
      16,
      {
        crease: 0.6,
        bump: (a, r, y) => (y > 0.021 && y < 0.043 ? 0.0015 * Math.cos(a * 8) : 0),
        col: (r, y, a, i, c) => {
          if (i > 13) {
            sc3(c, C.brass, 0.3);
            c[8] = 1;
          } else bc(r, y, a, i, c);
        },
      },
    );
  });
}
export function hose(A, dir, via, g) {
  return mk((o) => {
    const hr = 0.015,
      run = 0.45,
      bx = A[0] + dir[0] * run,
      bz = A[2] + dir[2] * run,
      by = g(bx, bz) + hr,
      H = Math.max(0.05, A[1] - by);
    let lo = 0.01,
      hi = 5;
    for (let i = 0; i < 40; i++) {
      const a = (lo + hi) / 2;
      if (a * (Math.cosh(run / a) - 1) > H) lo = a;
      else hi = a;
    }
    const ca = (lo + hi) / 2,
      sTot = ca * Math.sinh(run / ca),
      air = [];
    for (let i = 0; i <= 20; i++) {
      const s = sTot * (1 - i / 20),
        u = ca * Math.asinh(s / ca),
        f = (run - u) * ss(0, 0.16, sTot - s);
      air.push([A[0] + dir[0] * f, by + ca * (Math.cosh(u / ca) - 1), A[2] + dir[2] * f]);
    }
    const F = [dir[0], 0, dir[2]],
      Sd = [-F[2], 0, F[0]],
      P = (f, s) => madd(madd([bx, 0, bz], F, f), Sd, -s);
    const herm = (t, a, ta, b, tb) => {
      const t2 = t * t,
        t3 = t2 * t;
      return [0, 1, 2].map(
        (k) => (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * ta[k] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * tb[k],
      );
    };
    const plan = [P(0, 0)];
    let H0 = F;
    const to = (b, h, k = 1.1) => {
      const a = plan[plan.length - 1],
        l = len(sub(a, b)) * k,
        n = Math.max(2, Math.ceil(l / 0.02));
      h = norm([h[0], 0, h[2]]);
      for (let i = 1; i <= n; i++) plan.push(herm(i / n, a, scale(H0, l), b, scale(h, l)));
      H0 = h;
    };
    const X0 = P(0.3, 0.05),
      din = norm(sub(P(1, -0.25), P(0, 0))),
      dout = norm(sub(P(0.55, 1), P(0, 0)));
    to(X0, din);
    const bis = norm(sub(din, dout)),
      perp = [-bis[2], 0, bis[0]],
      lf = dot(perp, din) > 0 ? 1 : -1,
      S2 = (s, f) => madd(madd(X0, bis, f), perp, s * lf);
    to(S2(0.25, 0.32), bis, 1.2);
    to(S2(0, 0.56), scale(perp, -lf), 1.25);
    to(S2(-0.23, 0.36), scale(bis, -1), 1.25);
    to(X0, dout, 1.2);
    to(madd(X0, dout, 0.15), dout);
    const V = via.map(([x, z]) => [x, 0, z]);
    V.forEach((v, i) => {
      const prev = plan[plan.length - 1],
        next = V[i + 1];
      if (!next) {
        const d = norm(sub(v, prev));
        to(madd(v, d, -0.12), d, 1.2);
        to(v, d);
      } else to(v, sub(next, prev));
    });
    const G = resample(plan, 0.04),
      n = G.length,
      nz = nozzle(),
      e0 = G[n - 1],
      eh = norm(sub(e0, G[n - 4])),
      sa = norm(cross(eh, [0, 1, 0]));
    let best = null;
    for (let p = -0.4; p <= 0.4; p += 0.02) {
      const d = [eh[0] * Math.cos(p), Math.sin(p), eh[2] * Math.cos(p)],
        f = seat(nz, X.basis(sa, d, cross(sa, d), [e0[0], 0, e0[2]]), g),
        c = X.apply(f, [0, 0.06, 0])[1];
      if (!best || c < best.c) best = { c, f };
    }
    const E = [best.f[3], best.f[7], best.f[11]],
      floor = G.map((p) => g(p[0], p[2]) + hr + 0.001),
      Y = floor.slice(),
      lift = Math.max(0, E[1] - floor[n - 1]);
    for (let i = 0; i < n; i++) Y[i] += lift * Math.exp(-((((n - 1 - i) * 0.04) / 0.07) ** 2));
    const base = Y.slice(),
      need = new Float64Array(n).fill(-9),
      D = 2 * hr + 0.002;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i - 10; j++) {
        const d = Math.hypot(G[i][0] - G[j][0], G[i][2] - G[j][2]) - 0.02;
        if (d < D) need[i] = Math.max(need[i], base[j] + (d <= 0 ? D : Math.sqrt(D * D - d * d)));
      }
    for (let i = 0; i < n; i++)
      if (need[i] > base[i])
        for (let k = -8; k <= 8; k++) {
          const j = i + k;
          if (j > 0 && j < n - 1)
            Y[j] = Math.max(Y[j], base[j] + (need[i] - base[i]) * (0.5 + 0.5 * Math.cos((Math.PI * k) / 8)));
        }
    Y[n - 1] = E[1];
    const pts = air.slice(0, -1).concat(G.map((p, i) => [p[0], Y[i], p[2]])),
      gy = pts.map((p) => g(p[0], p[2]));
    tube(o.s('glossy', [0.06, 0.03, 0.025], [0.4, 0, 0.3, 0.3], 1, 0.1), pts, hr, 8, {
      col: (t, d, p, c, i) => {
        const on = ss(0.06, 0, pts[i][1] - gy[i] - hr),
          q = noise(i * 0.2, d[0] * 0.7, 5);
        sc3(
          c,
          cmix(
            [0.07, 0.032, 0.026],
            [0.09, 0.07, 0.05],
            clamp(on * ss(0.3, -0.7, d[1]) * 0.9 + 0.3 * ss(0.6, 0.9, q) * on, 0, 1),
          ),
          0.9 + 0.2 * q,
        );
        c[3] = 1 - 0.35 * on * ss(0.2, -1, d[1]);
        c[6] = ss(0.7, 1, t);
      },
    });
    o.add(nz, best.f);
    o.leak(X.apply(best.f, [0, 0.16, 0]), 0.5, 0.9, 'hose');
    const boxes = [];
    for (let i = 0; i < pts.length - 1; i += 15) {
      const S = pts.slice(i, i + 16);
      boxes.push(
        [0, 1].map((e) =>
          [0, 1, 2].map((k) => (e ? Math.max(...S.map((p) => p[k])) + 0.03 : Math.min(...S.map((p) => p[k])) - 0.03)),
        ),
      );
    }
    return { pts, bake: false, boxes };
  });
}
