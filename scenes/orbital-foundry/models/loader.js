//
//
import {
  quilt,
  batched,
  fillet,
  Builder,
  add,
  sub,
  mul,
  madd,
  norm,
  mix,
  dist,
  clamp,
  rrect,
  perp,
  PI,
  oct,
  Member,
  axial,
  along,
  tools,
  bell,
  domeProfile,
  spline,
} from './loader-kit.js';
import { fender } from './soft.js';

export const PARAMS = {
  length: 15, //
  beam: 15, //
  tankRadius: 1.05,
  jawGirth: 1,
};

//
const sec8 = (cz, w, cy, t, d, kt = 0.45, kd = 0.35, wt = 0.7, wd = 0.75) => [
  [cz + w, cy - d * (1 - kd)],
  [cz + w, cy + t * (1 - kt)],
  [cz + w * wt, cy + t],
  [cz - w * wt, cy + t],
  [cz - w, cy + t * (1 - kt)],
  [cz - w, cy - d * (1 - kd)],
  [cz - w * wd, cy - d],
  [cz + w * wd, cy - d],
];
const spar = (w, h) => oct(w, h, 0.4);

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const P = { ...PARAMS, ...params };
  const b = new Builder('loader', { lod, seed, size: 15 });
  b.baseAge = 0.45;
  if (lod) b.q = lod > 1 ? 0.2 : 0.5;
  const K = tools(b),
    { N, mat } = K;
  const FW = [1, 0, 0],
    UP = [0, 1, 0],
    D1 = lod < 2,
    D0 = lod === 0;
  const blue = (n, o) => mat('paint-white', n, { age: 0.45, tint: [0.38, 0.48, 0.58], ...o });
  const blue2 = (n, o) => mat('paint-white', n, { age: 0.5, tint: [0.33, 0.42, 0.51], ...o });
  const pale = (n, o) => mat('paint-white', n, { age: 0.45, tint: [0.62, 0.67, 0.72], ...o });
  const grey = (n, o) => mat('paint-grey', n, { age: 0.5, tint: [0.85, 0.92, 1], ...o });
  const cast = (n, o) => mat('paint-grey', n, { age: 0.5, contact: 0.2, tint: [0.58, 0.6, 0.64], ...o });
  const alloy = (n, o) => mat('anodised', n, { age: 0.45, contact: 0.15, ...o });
  const bare = (n, o) => mat('brushed', n, { age: 0.4, contact: 0.4, ...o });
  const dark = (n, o) => mat('paint-black', n, { age: 0.5, ...o });
  const ochre = (n, o) => mat('paint-safety', n, { age: 0.5, contact: 0.25, tint: [1, 0.95, 0.85], keep: true, ...o });
  const chassis = (n, o) => mat('paint-grey', n, { age: 0.5, tint: [0.42, 0.46, 0.52], ...o });
  const forge = (n, o) => mat('paint-white', n, { age: 0.5, tint: [0.27, 0.34, 0.42], ...o });
  const shellP = (n, o) => mat('paint-white', n, { age: 0.45, tint: [0.56, 0.61, 0.66], ...o });
  const wear = (n, o) => mat('steel', n, { age: 0.55, contact: 0.9, tint: [1.25, 1.25, 1.25], keep: true, ...o });
  //
  const ENV = [
    [-7.42215, 7.42675, 4.9, 11.4],
    [-7.42479, 7.42958, 4.9, 11.4],
    [-7.32, 7.32, 4.2, 11.4],
  ][Math.min(lod, 2)];
  //
  const TONES = [
    [0.86, 0.86, 0.84],
    [0.78, 0.79, 0.8],
    [0.9, 0.88, 0.84],
  ];
  const cloth = (n, k = 0, o) => mat('mli-cloth', n, { age: 0.5 + k * 0.06, tint: TONES[k % 3], keep: true, ...o });
  const foil = (n, o) => mat('mli-gold', n, { age: 0.55, tint: [0.62, 0.6, 0.6], keep: true, ...o });
  //
  const qm = (M, t0, t1, e0, e1, nu = 3, nv = 2, lift = 0.035) =>
    (t1 - t0) * M.len > 0.25 &&
    quilt(
      b,
      (u, v) => {
        const t = mix(t0, t1, u),
          e = mix(e0, e1, v);
        return { p: M.P(t, e), n: M.vn(t, Math.floor(e0)) };
      },
      nu,
      nv,
      { lift, minU: M.span(t0, t1).length - 1 },
    );
  const qflat = (o, U, V, n, nu = 3, nv = 2) =>
    quilt(b, (u, v) => ({ p: add(add(o, mul(U, u)), mul(V, v)), n }), nu, nv, { lift: 0.035, puff: 0.03, tuck: 0.08 });
  const eva = (a, c, n, h = 0.11) => {
    if (!D1) return;
    mat('anodised-gold', 'eva-handrail', { age: 0.5, contact: 1, tint: [0.8, 0.78, 0.72], keep: true });
    b.tube([madd(a, n, -0.02), madd(a, n, h), madd(c, n, h), madd(c, n, -0.02)], 0.024, { smooth: false, n: 6 });
  };
  const evaOn = (M, t0, t1, e, lift = 0.05) => {
    const k = Math.floor(e),
      n = M.N((t0 + t1) / 2, k);
    eva(madd(M.P(t0, e), n, lift), madd(M.P(t1, e), n, lift), n);
  };
  const beamM = (rows, m = blue, name = 'member', up = UP) => {
    m(name, { keep: true });
    const M = along(b, D1 ? rows : [rows[0], rows[rows.length - 1]], spar, up);
    M.loft(0, 0, 1, { r: 0.06, n: N(1, 1, 0) });
    return M;
  };
  const slab = (pts, y, th, bev = 0.06) =>
    K.frame([0, y, 0], FW, [0, 0, 1], () =>
      b.extrude(D1 ? fillet(pts, 0.15, N(2, 1, 0), true) : pts, -th / 2, th / 2, { b: D0 ? bev : 0 }),
    );
  //
  const sl = clamp(P.length, 11, 20) / 15,
    X = (x) => (x > 3 ? x : 3 + (x - 3) * sl);
  const zp = (5.3 * clamp(P.beam, 12, 18)) / 15; //
  const CX = 8.2,
    FX = 8.8; //
  const HX = 6.3,
    HZ = 6.35; //
  const TR = clamp(P.tankRadius, 0.7, 1.3);
  let th = 0;
  const thrusters = {};
  const sock = (role, p, size) => {
    const n = 'thruster-' + ++th;
    b.socket(n, 'thruster', p, [0, 1, 0], [1, 0, 0], size);
    (thrusters[role] ||= []).push(n);
  };
  //
  const xs0 = X(-5.6);
  {
    const sp = axial(
      b,
      [
        [xs0, 0, 0.9, 0, 0.9, 0.9, 0.5, 0.5, 0.55, 0.55],
        [xs0 + 0.5, 0, 1.15, 0, 1.2, 1.15, 0.5, 0.5, 0.55, 0.55],
        [X(-1), 0, 1.25, 0, 1.5, 1.4, 0.5, 0.5, 0.55, 0.55],
        [2.2, 0, 1.6, 0, 1.9, 1.8, 0.5, 0.5, 0.55, 0.55],
        [4.2, 0, 1.75, 0, 1.9, 1.8, 0.5, 0.5, 0.55, 0.55],
        [5.3, 0, 1.3, 0, 1.4, 1.35, 0.6, 0.6, 0.45, 0.45],
        [5.7, 0, 1.15, 0, 1.15, 1.15, 0.6, 0.6, 0.42, 0.42],
      ],
      sec8,
    );
    chassis('thrust-spine');
    sp.loft(0, 0, 1, { r: 0.08, step: 1 });
    const tx = (x) => sp.tx(x);
    if (D1) {
      cloth('spine-blanket');
      sp.patch(tx(xs0 + 0.7), tx(X(-1.2)), 1.6, 3.4, 0.05);
      foil('spine-foil');
      sp.patch(tx(X(-1.1)), tx(1.6), 1.6, 3.4, 0.04);
      //
      cast('spine-web');
      for (const x of [xs0 + 0.65, X(-1.15), 0.4, 1.65]) sp.loft(0.06, tx(x), tx(x + 0.1), { n: 0 });
      cast('spine-collar');
      sp.loft(0.08, tx(5.35), tx(5.65), { ch: 0.03, n: 0 });
      mat('radiator', 'spine-radiator', { age: 0.4, tint: [0.8, 0.85, 0.9] });
      sp.patch(tx(4.4), tx(5.2), 2.1, 2.9, 0.04);
      for (const e of [0, 4]) {
        grey('spine-channel');
        sp.patch(tx(xs0 + 0.8), tx(2), e + 0.25, e + 0.75, 0.08);
      }
    }
    if (D0) {
      for (const s of [1, -1])
        for (const dy of [-0.1, 0.1]) {
          bare('hydraulic-line');
          b.tube(
            [
              [xs0 + 1, dy, s * 1.26],
              [X(-1), dy, s * 1.36],
              [2.2, dy, s * 1.71],
              [3, dy, s * 1.75],
            ],
            0.045,
            { n: 8 },
          );
        }
    }
    b.colBox([(xs0 + 5.7) / 2, 0, 0], [5.7 - xs0, 2.6, 2.6]);
    //
    K.frame([xs0, 0, 0], UP, [-1, 0, 0], () => {
      cast('tow-fitting');
      b.lathe(
        [
          [0, -0.1],
          [0.6, -0.1],
          [0.6, 0.08],
          [0.3, 0.35],
          [0.22, 0.7],
          [0, 0.7],
        ],
        { n: 24 },
      );
      bare('tow-eye', { contact: 1 });
      b.with(() => {
        b.move(0, 0.95, 0);
        b.turn([0, 0, 1], PI / 2);
        b.torus(0.3, 0.09, { n: 24, k: 8 });
      });
      b.socket('tow', 'tether', [0, 1.25, 0], [0, 1, 0], [1, 0, 0], 0.35);
    });
  }
  //
  //
  const yk = (z) => {
    //
    return mix(3.4, HX - 0.5, Math.pow(clamp(z / HZ), 1.25));
  };
  //
  const PL = 2.8,
    PR = 1.3,
    PD = 1.3,
    PZ = 5.9,
    GZ = 4.35,
    GY2 = 1.0,
    PX = 2.25,
    soft = [],
    RX = PX + PL,
    GX = 6.95,
    GY = -1.55;
  const carr = (n, o) => mat('paint-white', n, { age: 0.45, tint: [0.5, 0.59, 0.68], keep: true, ...o });
  b.joint('bumper', [7.6, 0, 0], [-1, 0, 0], { type: 'slider', limits: [0, 1.0] });
  b.both(2, (s) => {
    const JY = -0.4;
    const st = [
      [0.4, 1.8, 1.75, 0],
      [2.0, 1.4, 1.6, -0.1],
      [3.2, 1.05, 1.65, -0.3],
      [3.9, 0.95, 1.5, -0.3],
      [zp - 0.4, 0.8, 1.4, JY * 0.8],
    ];
    const FX0 = [0, 4.2, 3.0, 1.95, 1.7];
    const Y = new Member(
      b,
      st.map(([z, w, h, y], i) => ({
        p: [i ? FX0[i] - w : 2.9, y, z],
        u: [1, 0, 0],
        v: [0, 1, 0],
        s: oct(w, h, 0.38),
      })),
    );
    blue('yoke', { keep: true });
    Y.loft(0, 0, 1, { r: 0.1, step: 1 });
    if (D1) {
      //
      chassis('yoke-web');
      Y.patch(0.22, 0.9, 0.18, 0.82, 0.03);
      foil('yoke-foil');
      Y.patch(0.25, 0.7, 4.18, 4.82, 0.03);
      cloth('yoke-blanket', 1);
      Y.patch(0.15, 0.6, 2.08, 2.92, 0.04);
      cloth('yoke-blanket-2');
      Y.patch(0.62, 0.93, 2.08, 2.92, 0.04);
      blue2('yoke-rib', { keep: true });
      for (const t of lod ? [0.3, 0.75] : [0.26, 0.32, 0.75, 0.8]) {
        if (t < 0.4) Y.patch(t, t + 0.018, 0, 1, 0.1);
        Y.patch(t, t + 0.018, 4, 5, 0.1);
      }
    }
    b.colCapsule([3.0, 0, 1.5], [1.2, JY, zp - 0.6], 1.0);
    //
    beamM(
      [
        [X(-0.6), -0.2, zp - 1.1, 0.45, 0.55],
        [X(1.0), -0.1, mix(zp - 1.1, 1.2, 0.5), 0.38, 0.45],
        [3.0, 0, 1.2, 0.5, 0.65],
      ],
      (n, o) => cloth(n, 1, o),
      'thrust-brace',
    );
    //
    //
    //
    const xa = X(-5.5),
      xf0 = yk(zp) + 0.2,
      xf = 1.75,
      pw = 1.3,
      py = -0.2;
    const rows = [
      [xa, pw * 0.82, py, 2.1],
      [xa + 0.35, pw, py, 2.6],
      [xa + 0.9, pw + 0.05, py, 2.75],
      [X(-1.5), pw + 0.05, py, 2.9],
      [xf - 0.4, pw, py + JY * 0.4, 2.6],
      [xf, pw * 0.95, JY * 0.8, 2.45],
    ];
    const interp = (x) => {
      let i = 0;
      while (i < rows.length - 2 && rows[i + 1][0] < x) i++;
      const f = clamp((x - rows[i][0]) / (rows[i + 1][0] - rows[i][0]));
      return rows[i].map((v, k) => mix(v, rows[i + 1][k], f));
    };
    //
    const b0 = xa + 1.0,
      mid = mix(b0, xf0 - 1.5, 0.46),
      bEnd = Math.max(xf - 0.4, mid + 1.2);
    const xsAt = (a, c) => [a, ...rows.map((r) => r[0]).filter((x) => x > a + 0.05 && x < c - 0.05), c];
    const DEP = 0.62,
      BH = 1.45; //
    //
    const PS = (w, y, h) => {
      const k = Math.min(BH, h * 0.55),
        e = Math.min(0.45, (h - k) * 0.4);
      return [
        [zp + w, y - k],
        [zp + w, y + k],
        [zp + w, y + k + e],
        [zp + w * 0.55, y + h],
        [zp - w * 0.55, y + h],
        [zp - w, y + k + e],
        [zp - w, y - k - e],
        [zp - w * 0.55, y - h],
        [zp + w * 0.55, y - h],
        [zp + w, y - k - e],
      ];
    };
    const full = (a, c) =>
      axial(
        b,
        xsAt(a, c).map((x) => {
          const [, w, y, h] = interp(x);
          return [x, PS(w, y, h)];
        }),
        (q) => q,
      );
    blue('drive-pod');
    full(xa, b0).loft(0, 0, 1, { r: 0.05, n: N(1, 1, 0) });
    full(bEnd, xf).loft(0, 0, 1, { r: 0.05, n: N(1, 1, 0) });
    //
    const lo = (a, c, f) =>
      axial(
        b,
        xsAt(a, c).map((x) => [x, f(...interp(x))]),
        (pts) => pts,
      );
    mat('paint-grey', 'bay-backwall', { age: 0.5, keep: true, tint: [0.3, 0.32, 0.36] });
    lo(b0 - 0.05, bEnd + 0.05, (x, w, y, h) => [
      [zp + w - DEP, y - BH - 0.2],
      [zp + w - DEP, y + BH + 0.2],
      [zp - w + 0.02, y + BH + 0.2],
      [zp - w + 0.02, y - BH - 0.2],
      [zp + w - DEP - 0.1, y - BH - 0.3],
    ]).loft(0, 0, 1, { n: 0 });
    const chine = (v) =>
      lo(b0 - 0.25, bEnd + 0.2, (x, w, y, h) => {
        const Y = (d) => y + v * d;
        return [
          [zp + w + 0.05, Y(BH)],
          [zp + w + 0.05, Y(BH + 0.5)],
          [zp + w * 0.57, Y(h + 0.04)],
          [zp - w * 0.57, Y(h + 0.04)],
          [zp - w - 0.04, Y(BH + 0.5)],
          [zp - w - 0.04, Y(BH)],
        ];
      });
    const top = chine(1),
      bot = chine(-1);
    blue('pod-chine-upper');
    top.loft(0, 0, 1, { r: 0.04, n: N(1, 1, 0) });
    forge('pod-chine-lower');
    bot.loft(0, 0, 1, { r: 0.04, n: N(1, 1, 0) });
    cast('pod-bulkhead');
    full(xa, xa + 0.2).loft(0.07, 0, 1, { n: 0 });
    //
    chassis('bay-mullion', { keep: true });
    full(mid - 0.28, mid + 0.28).loft(0.03, 0, 1, { n: 0 });
    if (D1) {
      const T = (x) => top.tx(x),
        Bt = (x) => bot.tx(x);
      const jx0 = X(-2.9),
        bx = X(-0.3);
      //
      cloth('deck-blanket');
      qm(top, T(b0 - 0.1), T(jx0 - 0.45), 1.06, 1.95, 2, 2);
      qm(top, T(b0 + 0.75), T(jx0 - 0.35), 2.06, 2.94, 1, 2);
      qm(top, T(b0 - 0.2), T(b0 + 1.7), 0.04, 0.96, 3, 1, 0.045);
      cloth('deck-blanket', 1);
      qm(top, T(jx0 - 0.4), T(jx0 + 0.75), 1.06, 1.95, 2, 2);
      qm(top, T(jx0 + 0.35), T(mid - 0.5), 2.06, 2.94, 2, 2);
      cloth('deck-blanket', 2);
      qm(top, T(jx0 + 0.8), T(bx + 1.0), 1.06, 1.95, 4, 2);
      qm(top, T(b0 - 0.1), T(mid - 0.6), 3.06, 3.94, 5, 2);
      foil('deck-foil');
      qm(top, T(mid - 0.55), T(mid + 0.3), 3.06, 3.94, 1, 2);
      cloth('deck-blanket', 1);
      qm(top, T(mid + 0.35), T(bEnd + 0.1), 3.06, 3.94, 2, 2);
      cloth('keel-blanket', 1);
      qm(bot, T(b0 - 0.1), T(b0 + 1.9), 1.06, 1.95, 3, 2);
      qm(bot, T(b0 - 0.1), T(mid), 3.06, 3.94, 5, 2);
      qm(bot, T(mid + 0.05), T(bEnd), 3.06, 3.94, 2, 2);
      cloth('keel-blanket');
      qm(bot, T(b0 + 1.95), T(mid - 0.2), 1.06, 1.95, 3, 2);
      qm(bot, T(b0 + 2.2), T(mid + 0.1), 0.04, 0.96, 3, 1, 0.045);
      qm(bot, T(mid + 0.3), T(bEnd + 0.1), 1.06, 1.95, 2, 2);
      foil('keel-foil');
      qm(bot, T(mid + 0.4), T(bEnd), 2.08, 2.92, 2, 1, 0.03);
      alloy('bay-lip');
      for (const m of [top, bot]) m.patch(m.tx(b0), m.tx(bEnd), 0.05, 0.3, 0.03);
      for (const d of [0.25, 1.5]) evaOn(top, T(b0 + d), T(b0 + d + 0.65), 1.45);
      evaOn(top, T(mid), T(mid + 0.65), 3.5, 0.06);
      if (lod) 0;
    } else {
      cloth('deck-blanket');
      top.patch(top.tx(b0), top.tx(mid), 1, 3, 0.04);
      bot.patch(bot.tx(b0), bot.tx(mid), 1, 2, 0.04);
    }
    //
    const [, w0, y0] = interp(mix(b0, mid, 0.5)),
      zb = zp + w0 - DEP;
    //
    const bottle = (p, L, r, horiz) =>
      b.with(() => {
        b.move(p);
        if (horiz) b.turn([0, 0, 1], -PI / 2);
        const { p: a, q: c } = domeProfile(r, L, r * 0.9, N(5, 2, 1));
        mat('anodised', 'gas-bottle', { age: 0.45, tint: [0.78, 0.8, 0.82], keep: true });
        b.lathe([...a, ...c], { n: N(16, 12, 14), crease: 1 });
        if (D1) {
          chassis('bottle-strap');
          for (const f of [0.3, 0.7]) {
            K.band(r - 0.01, r + 0.03, L * f - 0.06, L * f + 0.06, N(16, 10, 8));
            b.box([0, L * f, -r * 0.6], [r * 1.6, 0.1, r * 1.2], 0);
          }
          bare('bottle-valve');
          b.rod([0, L - 0.05, 0], [0, L + 0.2, 0], 0.06);
          if (D0) K.strut([-0.1, L + 0.14, 0.03], [0.1, L + 0.14, 0.03], 0.03, false);
        }
      });
    const conduit = (pts, r = 0.04, m = bare, nm = 'conduit') => {
      if (!D1) return;
      m(nm);
      if (D0) K.pipe(pts, r, 0.15);
      else b.tube(pts, r, { smooth: false, n: 6 });
    };
    const flange = (p, d, r, len = 0.08) =>
      K.ax(p, d, Math.abs(d[1]) > 0.9 ? FW : UP, () => {
        K.drum(r, 0, len, 0.015, 20);
        K.bolts(r * 0.8, len, 8, 0.025);
      });
    const pump = (p, L) =>
      K.frame(p, UP, FW, () => {
        //
        mat('paint-grey', 'pump-motor', { age: 0.5, tint: [1.25, 1.3, 1.35], keep: true });
        b.lathe(
          D1
            ? [
                [0, 0],
                [0.24, 0],
                [0.32, 0.1],
                [0.32, L * 0.55],
                [0.26, L * 0.6],
                [0, L * 0.6],
              ]
            : [
                [0, 0],
                [0.32, 0],
                [0.32, L * 0.6],
                [0, L * 0.6],
              ],
          { n: 24 },
        );
        if (D0) {
          chassis('motor-fin');
          b.radial(12, () => b.box([0.33, L * 0.3, 0], [0.05, L * 0.4, 0.03], 0));
        }
        cast('coupling', { keep: true });
        if (D1) K.drum(0.22, L * 0.58, L * 0.75, 0.02, 16);
        bare('volute', { keep: true, contact: 0.1 });
        b.lathe(
          D1
            ? [
                [0, L * 0.72],
                [0.36, L * 0.72],
                [0.44, L * 0.8],
                [0.44, L * 0.9],
                [0.3, L],
                [0.14, L + 0.05],
                [0.14, L + 0.2],
                [0, L + 0.2],
              ]
            : [
                [0, L * 0.72],
                [0.44, L * 0.75],
                [0.4, L],
                [0, L],
              ],
          { n: 24 },
        );
        if (D0) {
          alloy('volute-flange');
          K.bolts(0.34, L * 0.72, 10, -0.03);
        }
        chassis('pump-skid', { keep: true });
        b.box([-0.42, L * 0.5, 0.12], [0.12, L * 1.05, 0.6], 0);
        if (D1) for (const f of [0.2, 0.8]) b.box([-0.62, L * f, 0.25], [0.4, 0.14, 0.4], 0);
        if (D1) for (const f of [0.15, 0.45, 0.85]) b.box([-0.3, L * f, 0.05], [0.2, 0.12, 0.4], 0);
        if (D1) {
          cast('terminal-box');
          b.box([0.0, L * 0.3, -0.33], [0.22, 0.3, 0.14], 0.02);
        }
      });
    {
      const a = b0 + 0.1,
        c = mid - 0.4;
      //
      //
      foil('bay-liner', { tint: [0.5, 0.48, 0.46], age: 0.6 });
      if (D1) qflat([a - 0.08, y0 - 1.4, zb], [c - a + 0.16, 0, 0], [0, 2.8, 0], [0, 0, 1], 5, 4);
      else b.box([(a + c) / 2, y0, zb], [c - a, 2.7, 0.07], 0);
      //
      const zf0 = zb + DEP - 0.04,
        xs = c - 0.95,
        zq0 = [0, 0, 1];
      const cover = (x0, x1, ya, yb, nu, nv) => {
        if (D1) qflat([x0, y0 + ya, zf0], [x1 - x0, 0, 0], [0, yb - ya, 0], zq0, nu, nv);
        else b.box([(x0 + x1) / 2, y0 + (ya + yb) / 2, zf0], [x1 - x0, yb - ya, 0.06], 0);
      };
      cloth('bay-blanket', 1);
      cover(a - 0.15, xs - 0.02, 1.12, 1.55, 4, 1);
      cloth('bay-blanket', 2);
      cover(xs + 0.02, c + 0.15, 0.75, 1.55, 2, 1);
      cloth('bay-blanket-low', 1);
      cover(xs + 0.02, c + 0.15, -1.55, -0.78, 2, 1);
      alloy('bay-frame', { keep: true, tint: [0.75, 0.76, 0.78] });
      const rail2 = (x0, ya, x1, yb, w = 0.07) =>
        b.girder([x0, y0 + ya, zf0 + 0.03], [x1, y0 + yb, zf0 + 0.03], w, w, { kind: 'box' });
      rail2(xs, -1.5, xs, 1.5, 0.08);
      if (D1) rail2(a - 0.12, 1.11, xs, 1.11);
      if (D1) {
        rail2(xs, 0.74, c + 0.15, 0.74);
        rail2(xs, -0.77, c + 0.15, -0.77);
      }
      [0, 1, 2].forEach((i) => {
        if (!D1 && i === 1) return;
        const x = a + 0.38 + i * Math.min(0.62, (c - a - 1.65) / 2);
        bottle([x, y0 - 1.15, zb + 0.3], 1.75, 0.25);
        if (D1 && i === 1)
          b.at([x, y0 - 1.15, zb + 0.3], () => {
            cloth('bottle-wrap', 2);
            K.band(0.24, 0.265, 0.4, 1.35, N(16, 10, 8));
          });
        conduit(
          [
            [x, y0 + 0.75, zb + 0.3],
            [x, y0 + 1.0, zb + 0.3],
            [x, y0 + 1.0, zb + 0.2],
          ],
          0.035,
        );
      });
      if (D1) {
        chassis('bottle-rack');
        for (const f of [0.3, 0.7])
          b.box([a + 0.38 + Math.min(0.62, (c - a - 1.65) / 2), y0 - 1.15 + 1.75 * f, zb + 0.05], [1.9, 0.14, 0.12], 0);
      }
      const vx = c - 0.45;
      //
      chassis('block-bracket', { keep: true });
      b.box([vx, y0 + 0.05, zb + 0.06], [0.95, 1.0, 0.14], 0);
      bare('valve-block', { keep: true, contact: 0.1 });
      b.box([vx, y0 + 0.05, zb + 0.3], [0.7, 0.75, 0.36], D0 ? 0.03 : 0);
      if (D1) {
        cast('valve-coil');
        for (let i = 0; i < 3; i++)
          b.rod(
            [vx - 0.22 + i * 0.22, y0 + 0.15, zb + 0.45],
            [vx - 0.22 + i * 0.22, y0 + 0.15, zb + 0.62],
            0.08,
            0.08,
            { n: 10 },
          );
        alloy('gauge-body');
        b.rod([vx - 0.12, y0 - 0.15, zb + 0.45], [vx - 0.12, y0 - 0.15, zb + 0.58], 0.14, 0.14, { n: 16 });
        pale('gauge-face');
        b.rod([vx - 0.12, y0 - 0.15, zb + 0.58], [vx - 0.12, y0 - 0.15, zb + 0.6], 0.11, 0.11, { n: 16 });
        conduit(
          [
            [a + 0.38, y0 + 1.0, zb + 0.2],
            [vx, y0 + 1.0, zb + 0.2],
            [vx, y0 + 1.0, zb + 0.3],
            [vx, y0 + 0.4, zb + 0.3],
          ],
          0.05,
          bare,
          'gas-header',
        );
        conduit(
          [
            [vx - 0.15, y0 - 0.3, zb + 0.3],
            [vx - 0.15, y0 - 0.8, zb + 0.3],
            [vx + 0.1, y0 - 1.05, zb + 0.3],
            [c + 0.2, y0 - 1.05, zb + 0.3],
          ],
          0.05,
        );
        conduit(
          [
            [vx + 0.15, y0 - 0.3, zb + 0.3],
            [vx + 0.15, y0 - 0.7, zb + 0.3],
            [vx + 0.3, y0 - 0.85, zb + 0.2],
            [c + 0.2, y0 - 0.85, zb + 0.2],
          ],
          0.04,
          alloy,
          'service-line',
        );
        if (D0) {
          alloy('pipe-clamp');
          for (const x of [a + 0.75, a + 1.4]) b.box([x, y0 + 1.0, zb + 0.12], [0.06, 0.16, 0.26], 0);
        }
      }
    }
    {
      const a = mid + 0.3,
        c = bEnd,
        ga = (f) => interp(mix(a, c, f))[2],
        [, w1, y1] = interp(mix(a, c, 0.5)),
        zq = zp + w1 - DEP;
      const node = (f, v, dz = 0.5) => {
        const x = mix(a, c, f);
        return [x, ga(f) + v * (BH + 0.02), zp + interp(x)[1] - DEP + dz];
      };
      //
      const L = c - a - 0.5,
        pp = [a + 0.15, y1 - 0.8, zq + 0.38];
      pump(pp, L);
      //
      const bx0 = a + 0.2,
        bx1 = c - 0.2,
        by = y1 + 0.55;
      chassis('bus-backplate', { keep: true });
      b.box([(bx0 + bx1) / 2, by, zq + 0.04], [bx1 - bx0 + 0.1, 0.85, 0.1], 0);
      if (D1) {
        mat('anodised-gold', 'busbar', { age: 0.5, tint: [0.75, 0.65, 0.6] });
        for (const dy of [-0.25, 0, 0.25]) b.box([(bx0 + bx1) / 2, by + dy, zq + 0.22], [bx1 - bx0, 0.1, 0.04], 0);
        mat('paint-white', 'insulator', { tint: [0.7, 0.7, 0.68] });
        for (const f of [0.1, 0.5, 0.9])
          for (const dy of D0 ? [-0.25, 0, 0.25] : [0]) {
            const x = mix(bx0, bx1, f);
            b.rod([x, by + dy, zq + 0.05], [x, by + dy, zq + 0.2], 0.06, 0.045, { n: 8 });
          }
        conduit(
          [
            [pp[0] + L * 0.3, pp[1], zq + 0.7 - 0.05],
            [pp[0] + L * 0.3, y1 - 0.2, zq + 0.25],
            [bx0 + 0.3, y1 + 0.05, zq + 0.22],
            [bx0 + 0.3, by - 0.25, zq + 0.22],
          ],
          0.045,
          chassis,
          'power-cable',
        );
        conduit(
          [
            [pp[0] + L + 0.15, pp[1], pp[2]],
            [c + 0.1, pp[1], pp[2]],
          ],
          0.1,
        );
        conduit(
          [
            [pp[0] + L * 0.85, pp[1] + 0.3, pp[2]],
            [pp[0] + L * 0.85, y1 - 0.15, pp[2]],
            [c + 0.1, y1 - 0.15, pp[2]],
          ],
          0.07,
        );
        bare('pipe-flange');
        flange([pp[0] + L * 0.85, pp[1] + 0.4, pp[2]], UP, 0.14);
      }
      //
      if (D1) {
        mat('anodised-gold', 'harness', { age: 0.5, tint: [0.7, 0.55, 0.45] });
        b.tube(
          [
            [a - 0.05, y1 - 0.05, zq + 0.3],
            [mix(a, c, 0.35), y1 - 0.25, zq + 0.36],
            [mix(a, c, 0.65), y1 - 0.2, zq + 0.3],
            [c - 0.15, y1 + 0.3, zq + 0.32],
            [c + 0.05, y1 + 0.3, zq + 0.3],
          ],
          0.055,
          { n: 10 },
        );
        if (D0) {
          chassis('harness-tie');
          for (const [f, y, z] of [
            [0.35, -0.25, 0.36],
            [0.65, -0.2, 0.3],
          ])
            b.box([mix(a, c, f), y1 + y, zq + z * 0.5 + 0.04], [0.05, 0.14, z + 0.1], 0);
        }
      }
      const zo = zq + DEP + 0.08;
      cloth('bay-blanket', 2);
      if (D1) qflat([a - 0.05, y1 + 1.05, zo - 0.08], [c - a + 0.1, 0, 0], [0, 0.5, 0], [0, 0, 1], 3, 1);
      else b.box([(a + c) / 2, y1 + 1.3, zo - 0.1], [c - a, 0.5, 0.06], 0);
      alloy('bay-frame', { keep: true, tint: [0.75, 0.76, 0.78] });
      b.girder([a, y1 + 1.03, zo - 0.08], [c + 0.05, y1 + 1.03, zo - 0.08], 0.08, 0.1, { kind: 'box' });
      mat('paint-white', 'shield-plate', { age: 0.5, tint: [0.7, 0.7, 0.68], keep: true });
      b.box([mix(a, c, 0.8), y1 + 0.55, zo], [(c - a) * 0.45, 0.7, 0.04], 0);
      if (D1) {
        alloy('shield-bracket', { keep: true });
        for (const dy of [0.3, 0.8]) b.box([mix(a, c, 0.8), y1 + dy, zo - 0.35], [0.06, 0.06, 0.7], 0);
      }
      eva(
        [a + 0.1, interp(a + 0.5)[2] - BH - 0.3, zp + interp(a + 0.5)[1] + 0.05],
        [a + 0.8, interp(a + 0.5)[2] - BH - 0.3, zp + interp(a + 0.5)[1] + 0.05],
        [0, 0, 1],
      );
    }
    //
    {
      const rx0 = Math.min(mid - 0.4, xf - 2.4);
      const [, , yd, hd] = interp(rx0 + 1);
      if (s > 0) cloth('dorsal-rack', 1);
      else foil('dorsal-rack');
      K.frame([rx0, yd + hd - 0.05, zp - 0.15], UP, FW, () =>
        K.prism(
          D1
            ? [
                [0, 0.3, 0.55],
                [0.15, 0.4, 0.6],
                [1.9, 0.4, 0.6],
                [2.1, 0.28, 0.5],
              ]
            : [
                [0, 0.4, 0.6],
                [2.1, 0.35, 0.55],
              ],
        ),
      );
      mat('radiator', 'rack-radiator', { tint: [0.85, 0.9, 0.95] });
      b.box([rx0 + 1.05, yd + hd + 0.37, zp - 0.15], [1.5, 0.06, 0.9], 0);
      const [, , yv, hv] = interp(0);
      foil('ventral-pack');
      K.frame([-1.0, yv - hv + 0.15, zp], UP, FW, () =>
        K.prism(
          D1
            ? [
                [0, 0.3, 0.5],
                [0.3, 0.5, 0.62],
                [1.6, 0.45, 0.6],
                [2.0, 0.2, 0.5],
              ]
            : [
                [0, 0.5, 0.6],
                [2, 0.3, 0.5],
              ],
        ),
      );
      //
      cast('lift-lug', { keep: true });
      if (D1)
        for (const x of [xa + 1.0]) {
          const [, , yl, hl] = interp(x);
          K.frame([x, yl + hl - 0.1, zp + 0.3], FW, UP, () =>
            K.plate(
              [
                [-0.35, -0.2],
                [0.35, -0.2],
                [0.15, 0.45],
                [-0.15, 0.45],
              ],
              0.16,
              0.05,
            ),
          );
        }
      //
      cast('aft-guard', { keep: true });
      if (D1)
        for (const v of [1, -1]) {
          const gr = [
            [xa - 0.15, py + v * 2.15, zp, 0.5, 0.12],
            [xa + 0.7, py + v * 2.75, zp, 0.6, 0.14],
            [xa + 1.6, py + v * 2.82, zp, 0.5, 0.1],
          ];
          along(b, D1 ? gr : gr.slice(1), spar, UP).loft(0, 0, 1, { n: 0 });
        }
      if (D1) {
        //
        alloy('guard-ring');
        full(xa + 0.38, xa + 0.55).loft(0.06, 0, 1, { n: 0 });
        mat('mli-silver', 'pressurant-bottle');
        for (const v of [-0.3, 0.3])
          b.rod(
            [mid - 1.6, interp(mid - 1)[2] - interp(mid - 1)[3] - 0.12, zp + v],
            [mid + 0.2, interp(mid - 1)[2] - interp(mid - 1)[3] - 0.12, zp + v],
            0.24,
            0.24,
            { n: 16 },
          );
        cast('bottle-bracket');
        for (const dx of [-1.2, -0.2])
          b.box([mid + dx, interp(mid - 1)[2] - interp(mid - 1)[3] + 0.05, zp], [0.12, 0.4, 1.2], 0);
      }
    }
    b.colBox([(xa + xf) / 2, -0.2, zp], [xf - xa, 5.2, 2.5]);
    //
    for (const ey of [-1.15, 1.15])
      K.frame([xa, -0.2 + ey, zp], UP, [-1, 0, 0], () => {
        const er = 0.58,
          L = 1.45;
        mat('steel', 'engine-mount', { age: 0.6, tint: [1.3, 1.3, 1.3] });
        b.lathe(
          D1
            ? [
                [0, -0.1],
                [0.78, -0.1],
                [0.78, 0.1],
                [0.6, 0.2],
                [0.36, 0.3],
                [0.34, 0.5],
                [0.24, 0.62],
                [0, 0.62],
              ]
            : [
                [0, -0.1],
                [0.7, -0.1],
                [0.3, 0.6],
                [0, 0.6],
              ],
          { n: lod === 1 ? 24 : 32 },
        );
        if (D0) {
          alloy('engine-duct');
          for (const a of [0.6, 3.4])
            b.with(() => {
              b.turn([0, 1, 0], a);
              b.tube(
                [
                  [0.55, 0.1, 0],
                  [0.55, 0.35, 0.05],
                  [0.4, 0.5, 0.12],
                  [0.2, 0.48, 0.1],
                ],
                0.07,
                { n: 10 },
              );
            });
        }
        if (D1) {
          alloy('thrust-strut');
          b.radial(N(6, 3, 0), () => K.strut([0.62, 0.15, 0], [0.27, 0.95, 0.15], 0.05, false));
        }
        b.at([0, 0.55, 0], () => {
          mat('furnace-alloy', 'engine-bell', { age: 0.6, keep: true });
          const out = bell(b, er, L, { n: N(32, 24, 36), th: 0.03, k: N(7, 4, 2) });
          if (D1) {
            alloy('bell-stiffener', { age: 0.6 });
            for (const f of D0 ? [0.35, 0.5, 0.65, 0.82] : [0.5]) {
              const u = f * (out.length - 1),
                i = Math.min(out.length - 2, Math.floor(u)),
                [r, y] = mix(out[i], out[i + 1], u - i);
              b.lathe(
                [
                  [r - 0.01, y - 0.05],
                  [r + 0.04, y - 0.01],
                  [r + 0.01, y + 0.05],
                ],
                { n: N(32, 24, 20), crease: 0.2 },
              );
            }
          }
          sock('main', [0, L, 0], er);
          b.zone('heat', [0, L * 0.5, 0], 1.4, 1);
        });
        b.zone('soot', [0, 0, 0], 1.6, 0.7);
      });
    b.colCapsule([xa - 0.3, -0.2, zp], [xa - 1.4, -0.2, zp], 0.8);
    //
    for (const v of [1, -1]) {
      const d = v > 0 ? norm([0.88, 0.07, 0.47]) : norm([1, -0.5, 0.28]); //
      const c = v > 0 ? [X(-0.3), 2.0, zp + 1.25] : [X(0.6), -0.2 + v * 3.15, zp + 0.2],
        br = 0.3,
        bl = 0.75;
      if (v > 0) {
        cloth('brake-fairing', 1);
        along(
          b,
          [
            [c[0] - 2.4, 1.8, zp + 0.85, 0.3, 0.3],
            [c[0] - 1.3, 1.95, zp + 1.05, 0.5, 0.48],
            [c[0] - 0.3, 2.0, zp + 1.15, 0.45, 0.42],
          ],
          spar,
          UP,
        ).loft(0, 0, 1, { r: 0.05, n: N(1, 1, 0) });
      } else
        beamM(
          [
            [c[0] - 0.9, -0.2 + v * 2.4, zp + 0.1, 0.55, 0.5],
            [c[0] - 0.1, c[1], c[2], 0.4, 0.35],
          ],
          cast,
          'brake-pylon',
          FW,
        );
      K.ax(c, d, UP, () => {
        if (v > 0) foil('brake-housing');
        else forge('brake-housing', { keep: true });
        b.lathe(
          D1
            ? [
                [0, -0.8],
                [0.3, -0.72],
                [0.42, -0.4],
                [0.42, 0.15],
                [0.34, 0.3],
                [0, 0.3],
              ]
            : [
                [0, -0.75],
                [0.42, -0.4],
                [0.4, 0.3],
                [0, 0.3],
              ],
          { n: 24 },
        );
        mat('furnace-alloy', 'brake-bell', { age: 0.6, keep: true });
        b.at([0, 0.25, 0], () => {
          bell(b, br, bl, { n: N(24, 24, 28), th: 0.02, k: N(6, 3, 1), t0: 0.35 });
          sock('forward', [0, bl, 0], br);
          b.zone('heat', [0, bl, 0], 0.8, 0.7);
        });
      });
    }
    //
    const jet = (p, d, role, r = 0.18) =>
      K.ax(p, d, Math.abs(d[1]) > 0.9 ? FW : UP, () => {
        if (D1) {
          alloy('jet-mount');
          b.lathe(
            [
              [0, -0.15],
              [r * 1.5, -0.15],
              [r * 1.4, 0.06],
              [r * 0.6, 0.14],
              [0, 0.14],
            ],
            { n: 16 },
          );
        }
        mat('furnace-alloy', 'jet-nozzle', { age: 0.6, keep: true });
        b.at([0, 0.1, 0], () => {
          const L = r * 2;
          if (D1) bell(b, r, L, { n: 16, k: N(3, 1, 1), th: 0.015, t0: 0.35 });
          else
            b.lathe(
              [
                [0, 0],
                [r, L],
                [0, L * 0.8],
              ],
              { n: 24 },
            );
          sock(role, [0, L, 0], r);
        });
      });
    {
      const jx = X(-2.9);
      jet([jx, interp(jx)[2] + interp(jx)[3] + 0.05, zp], UP, 'up');
      jet([jx, interp(jx)[2] - interp(jx)[3] - 0.05, zp], [0, -1, 0], 'down');
      const side = s > 0 ? 'starboard' : 'port';
      jet([xa + 0.7, -0.2, zp + pw + 0.04], [0, 0, 1], side);
      jet([mid, 0.6, zp + pw + 0.06], [0, 0.1, 1], side);
    }
    //
    {
      const x0 = xa + 0.6,
        x1 = X(-0.9),
        L = x1 - x0,
        tz = mix(1.3, zp - 1.35, 0.5),
        ty = -0.5;
      const h = TR * 0.8,
        { p, q } = domeProfile(TR, L, h, N(7, 4, 2));
      K.frame([x0, ty, tz], UP, FW, () => {
        cloth('tank-blanket', 2);
        b.lathe([...p, ...q], { n: N(40, 36, 32), crease: 1 });
        if (D1) {
          mat('paint-safety', 'tank-lashing', { tint: [0.75, 0.6, 0.55], age: 0.5 });
          b.lathe(
            [
              [TR - 0.01, L * 0.5],
              [TR + 0.04, L * 0.5 + 0.01],
              [TR + 0.04, L * 0.5 + 0.07],
              [TR - 0.01, L * 0.5 + 0.08],
            ],
            { n: 40 },
          );
          alloy('tank-strap');
          for (const f of [0.3, 0.7]) K.band(TR - 0.02, TR + 0.05, L * f - 0.07, L * f + 0.07, N(48, 32, 24));
          mat('mli-silver', 'tank-dome');
          b.lathe(
            p.map(([r, y]) => [r * 1.01 + 0.003, y - 0.01]),
            { n: 40, crease: 1 },
          );
        }
      });
      chassis('tank-frame');
      for (const f of D1 ? [0.3, 0.7] : [0.5]) {
        const x = x0 + L * f;
        beamM(
          [
            [x, ty - TR - 0.1, 1.0, 0.16, 0.2],
            [x, ty - TR - 0.1, zp - 1.1, 0.16, 0.2],
          ],
          chassis,
          'tank-frame',
        );
        if (D1) K.strut([x, ty + TR * 0.7, tz], [x, 1.6, zp - 1.1], 0.08);
      }
      beamM(
        [
          [x0 + 0.2, 0.4, 1.0, 0.22, 0.3],
          [x0 + 0.2, 0.4, zp - 1, 0.22, 0.3],
        ],
        chassis,
        'aft-crossbeam',
      );
      if (D0) {
        bare('feed-line');
        K.pipe(
          [
            [x0 + 0.1, ty, tz],
            [x0 - 0.35, ty, tz],
            [x0 - 0.35, ty, zp - 0.8],
          ],
          0.07,
          0.2,
        );
      }
    }
    //
    const H = [HX, JY, HZ],
      KH = 1.25,
      A = [yk(3.5) + 1.2, JY + 0.1, 3.6];
    const chrome = (n) => mat('brushed', n, { age: 0.1, contact: 1, tint: [1.5, 1.5, 1.55], keep: true });
    const GLX = PX + 0.1,
      GLY = JY + GY2 + 0.35;
    chassis('fender-bulkhead', { keep: true });
    K.frame([xf - 0.1, JY, 5.5], UP, FW, () =>
      K.prism(
        [
          [0, 2.3, 1.1],
          [PX - xf - 0.1, 1.75, 1.45],
        ],
        (w, h) => oct(w, h, 0.25),
      ),
    );
    const fplate = (x, y0, y1, r) =>
      K.frame([x, JY, PZ], UP, FW, () => {
        K.drum(r, y0, y1, 0.04, 40);
        if (D0 && y1 === 0) {
          bare('flange-bolt', { keep: true });
          batched(b, () => b.radial(20, () => b.box([r, -0.11, 0], [0.06, 0.07, 0.07], 0)));
        }
      });
    cast('fender-flange', { keep: true });
    fplate(PX, -0.22, 0, PR + 0.08);
    K.frame([GLX, GLY, GZ], UP, FW, () => {
      cast('cylinder-gland', { keep: true });
      K.drum(0.3, -0.6, 0, 0.04, 20);
    });
    {
      const nm = s > 0 ? 'fender-outboard' : 'fender-inboard';
      soft.push(
        fender(b, {
          name: nm,
          o: [PX, JY, PZ],
          dir: 1,
          length: PL,
          radius: PR,
          travel: 1.0,
          bulge: 0.7,
          ribs: 3,
          mass: 600,
          follow: { joint: 'bumper', scale: 1, offset: 0 },
          striker: { group: 'bumper' },
        }),
      );
    }
    b.with(() => {
      b.group = 'bumper';
      alloy('fender-striker', { keep: true, contact: 0.7 });
      fplate(PX + PL, 0, 0.2, PR + 0.02);
    });
    //
    b.group = 'bumper';
    chrome('stroke-rod');
    b.rod([GLX - 1.2, GLY, GZ], [RX + 0.35, GLY, GZ], 0.18, 0.18, { n: N(24, 16, 20) });
    //
    {
      const st2 = [
        [7.5, -1.0, 0.6, 0.35, 0.7],
        [GX + 0.35, GY, 2.4, 0.45, 0.62],
        [GX + 0.35, GY, 4.6, 0.45, 0.58],
        [6.3, JY - 1.3, 5.75, 0.5, 0.45],
      ];
      const Cm = new Member(
        b,
        (D1 ? st2 : [st2[0], st2[2], st2[3]]).map(([x, y, z, w, h]) => ({
          p: [x, y, z],
          u: [1, 0, 0],
          v: [0, 1, 0],
          s: oct(w, h, 0.3),
        })),
      );
      carr('carriage-girder');
      Cm.loft(0, 0, 1, { r: 0.06, n: N(1, 1, 0) });
      if (D1) {
        cloth('carriage-blanket', 1);
        Cm.patch(0.15, 0.75, 0.2, 0.8, 0.025);
        carr('carriage-rib');
        for (const t of D0 ? [0.3, 0.45, 0.6] : [0.45]) Cm.patch(t, t + 0.03, 0.1, 0.9, 0.08);
      }
      //
      const T = new Member(
        b,
        [
          [7.5, 0.55, 0.8, 0.3, 0.45],
          [GX + 0.65, 0.9, 3.0, 0.36, 0.42],
          [GX + 0.5, JY + KH, 4.6, 0.3, 0.24],
          [HX + 0.4, JY + KH, 5.8, 0.42, 0.2],
        ]
          .filter((_, i) => D1 || i !== 1)
          .map(([x, y, z, w, h]) => ({ p: [x, y, z], u: [1, 0, 0], v: [0, 1, 0], s: oct(w, h, 0.3) })),
      );
      carr('carriage-tie');
      T.loft(0, 0, 1, { r: 0.05, n: N(1, 0, 0) });
      if (D1)
        beamM(
          [
            [GX + 0.6, GY, 4.3, 0.2, 0.22],
            [GX + 0.62, 0.8, 4.3, 0.2, 0.22],
          ],
          carr,
          'carriage-post',
        );
    }
    //
    const HB = PX + PL + 0.18;
    //
    carr('guide-eye');
    K.frame([RX + 0.08, GLY, GZ], UP, FW, () => K.drum(0.3, 0, 0.45, 0.03, 20));
    beamM(
      [
        [RX + 0.32, GLY, GZ, 0.18, 0.26],
        [RX + 0.4, GLY - 0.25, PZ - 0.5, 0.17, 0.4],
      ],
      carr,
      'guide-arm',
    );
    for (const v of [1, -1]) {
      cast('knuckle-casting', { keep: true });
      slab(
        [
          [HB, HZ - 1.3],
          [HB, 7.1],
          [HX + 0.2, 7.1],
          [HX + 0.8, HZ + 0.25],
          [HX + 0.78, HZ - 0.35],
          [HX + 0.55, HZ - 1.1],
        ],
        JY + v * KH,
        0.44,
      );
      b.at(H, () => {
        cast('knuckle-boss', { keep: true });
        if (D1) K.drum(0.6, v > 0 ? KH + 0.15 : -KH - 0.4, v > 0 ? KH + 0.4 : -KH - 0.15, 0.1, 24);
        if (D1) {
          alloy('boss-cap');
          K.drum(0.42, v > 0 ? KH + 0.38 : -KH - 0.46, v > 0 ? KH + 0.46 : -KH - 0.38, 0.02, 24);
          if (v > 0) {
            bare('cap-bolts');
            K.bolts(0.5, KH + 0.38, 10, 0.035);
          }
        }
      });
      //
      carr('striker-buttress');
      K.frame([HB, JY + v * (PD + 0.1), PZ], UP, FW, () =>
        K.prism(
          D1
            ? [
                [0, 0.72, 0.7, 0, 0],
                [0.45, 0.4, 0.66, -v * 0.3, 0],
                [1.1, 0.22, 0.55, -v * 0.5, -0.05],
              ]
            : [
                [0, 0.7, 0.7, 0, 0],
                [1.1, 0.22, 0.55, -v * 0.5, -0.05],
              ],
          (w, h) => oct(w, h, 0.3),
        ),
      );
    }
    carr('carriage-head');
    K.frame([HB, JY, 6.35], [0, 1, 0], FW, () =>
      K.prism(
        [
          [0, KH + 0.2, 0.75],
          [0.3, KH + 0.1, 0.72],
        ],
        (w, h) => oct(w, h, 0.3),
      ),
    );
    b.colBox([HB + 0.5, JY, 6.3], [1.2, 3.6, 1.6]);
    b.colBox([GX + 0.3, GY, 3.4], [0.8, 1.0, 4.4]);
    bare('hinge-pin', { contact: 0.6, keep: true });
    if (D1) b.at(H, () => K.drum(0.22, -KH - 0.5, KH + 0.5, 0.03, 20));
    //
    cast('ram-anchor', { keep: true });
    for (const v of D1 ? [1, -1] : [-1])
      slab(
        [
          [A[0] - 0.4, A[2] - 0.45],
          [A[0] + 0.3, A[2] - 0.2],
          [A[0] + 0.3, A[2] + 0.35],
          [A[0] - 0.3, A[2] + 0.4],
        ],
        A[1] + v * 0.42,
        0.18,
        0.03,
      );
    if (D1) b.box(add(A, [-0.38, 0, -0.15]), [0.22, 1.0, 0.6], 0);
    carr('anchor-post');
    b.box(
      [(A[0] - 0.45 + GX + 0.3) / 2, (A[1] - 0.5 + GY) / 2, A[2]],
      [GX + 0.75 - A[0], A[1] - 0.5 - GY, 0.8],
      D0 ? 0.05 : 0,
    );
    //
    const jn = s > 0 ? 'grip' : 'grip-2';
    //
    const shoeZ = s > 0 ? 5.72 : 5.89,
      G = clamp(P.jawGirth, 0.7, 1.3);
    const tipX = FX + 1.75,
      tipZ = shoeZ + 0.42 * G + 0.22;
    const B = [HX + 1.5, JY + 0.1, HZ - 0.55 * G - 0.15];
    //
    const plan = [
      [HX - 0.5, HZ],
      [HX, HZ],
      [HX + 1.2, HZ + 0.3],
      [HX + 2.3, HZ + 0.45],
      [tipX - 0.6, tipZ + 0.24],
      [tipX + 1, tipZ + 0.18],
    ];
    const zc = (x) => {
      let i = 0;
      while (i < plan.length - 2 && plan[i + 1][0] < x) i++;
      return mix(plan[i][1], plan[i + 1][1], clamp((x - plan[i][0]) / (plan[i + 1][0] - plan[i][0])));
    };
    //
    const bar = (pts, depth, z0 = 0, ch = 0.3) => {
      const m = new Member(
        b,
        (() => {
          const Q = [];
          for (let i = 0; i < pts.length; i++) {
            if (i && D1) {
              const n = pts.length > 2 ? 2 : 1,
                m = n + (lod ? 0 : 1);
              for (let k = 1; k < m; k++) Q.push(mix(pts[i - 1], pts[i], k / m));
            }
            Q.push(pts[i]);
          }
          return Q.map(([x, y, h], i) => {
            const a = Q[Math.max(0, i - 1)],
              c = Q[Math.min(Q.length - 1, i + 1)],
              t = norm([c[0] - a[0], c[1] - a[1], 0]);
            return {
              p: [x, JY + y, zc(x) + z0],
              u: [0, 0, 1],
              v: [-t[1], t[0], 0],
              s: D1
                ? oct(depth * G * (pts.taper ? mix(...pts.taper, clamp((x - HX) / 5)) : 1), h * G, ch)
                : [
                    [depth, -h],
                    [depth, h],
                    [-depth, h * 0.95],
                    [-depth, -h],
                    [0, -h * 1.05],
                  ],
            };
          });
        })(),
      );
      m.loft(0, 0, 1, { r: 0.05, n: N(1, 0, 0) });
      return m;
    };
    //
    const boss = (x, y, r, half, pin = true) =>
      K.frame([x, JY + y, zc(x)], UP, [0, 0, 1], () => {
        cast('forging-boss', { keep: true });
        K.drum(r, -half, half, 0.05, 28);
        if (pin && D1) {
          bare('pivot-pin', { contact: 0.7 });
          K.drum(r * 0.55, 0, half + 0.06, 0.02, 16);
          if (D0) {
            alloy('boss-bolts');
            K.bolts(r * 0.78, half, 10, 0.035);
            alloy('retainer');
            b.box([0, half + 0.07, 0], [r * 0.9, 0.05, r * 0.25], 0);
          }
        }
      });
    b.joint(
      jn,
      H,
      [0, -1, 0],
      { limits: [0, 0.5], ...(s < 0 ? { follow: { joint: 'grip', scale: 1, offset: 0 } } : {}) },
      () => {
        //
        cast('jaw-eye', { keep: true });
        b.at(H, () => {
          K.drum(0.72, -KH + 0.22, KH - 0.22, 0.06, 28);
          if (D0) {
            alloy('eye-race');
            for (const v of [1, -1]) K.band(0.7, 0.77, v > 0 ? 0.78 : -0.96, v > 0 ? 0.96 : -0.78, 24);
          }
        });
        //
        const up = [
          [HX + 0.2, 0.62, 0.34],
          [HX + 1.3, 0.76, 0.28],
          [HX + 2.6, 0.55, 0.2],
          [tipX - 0.5, 0.55, 0.18],
          [tipX + 0.2, 0.7, 0.24],
        ];
        up.taper = [1.15, 0.8];
        const dn = [
          [HX + 0.2, -0.62, 0.34],
          [HX + 1.3, -0.72, 0.27],
          [HX + 2.6, -0.48, 0.2],
          [tipX - 0.5, -0.55, 0.18],
          [tipX + 0.2, -0.75, 0.24],
        ];
        dn.taper = [1.15, 0.8];
        if (!D1) for (const q of [up, dn]) q.splice(1, 1) && q.splice(2, 1);
        forge('jaw-chord', { keep: true });
        const U = bar(up, 0.42),
          Dn = bar(dn, 0.42);
        //
        const web = [
          [HX + 0.1, 0, 0.8],
          [HX + 1.3, 0.03, 0.8],
          [HX + 2.6, 0.03, 0.55],
          [tipX - 0.4, 0, 0.58],
          [tipX, 0, 0.7],
        ].filter((_, i) => D1 || i % 2 === 0);
        alloy('jaw-web', { keep: true, tint: [0.75, 0.75, 0.76] });
        bar(web, 0.1);
        forge('jaw-strut', { keep: true });
        const ribs = D1
          ? [
              [
                [HX + 0.7, 0, 0.6],
                [HX + 1.25, 0, 0.25],
              ],
              [
                [HX + 1.3, -0.65, 0.13],
                [HX + 2.3, 0.58, 0.12],
              ],
              [
                [HX + 2.3, 0.58, 0.12],
                [tipX - 0.6, -0.52, 0.12],
              ],
              [
                [tipX - 0.6, -0.6, 0.16],
                [tipX - 0.35, 0.6, 0.16],
              ],
            ]
          : [
              [
                [HX + 1.3, -0.65, 0.14],
                [tipX - 0.6, 0.6, 0.14],
              ],
            ];
        for (const r of ribs) bar(r, 0.3);
        if (D1) boss(HX + 2.3, 0.56, 0.2, 0.36);
        //
        if (D1) {
          wear('wear-strip');
          U.patch(0.12, 0.45, 2.1, 2.9, 0.025);
          Dn.patch(0.45, 0.8, 6.1, 6.9, 0.025);
          chassis('chord-pocket');
          U.patch(0.2, 0.75, 0.25, 0.75, 0.015);
          Dn.patch(0.2, 0.75, 0.25, 0.75, 0.015);
          //
          if (D0)
            for (const [y, r] of [
              [0.25, 0.04],
              [0.13, 0.04],
            ]) {
              bare('jaw-line');
              b.tube(
                [HX + 1.2, HX + 2, HX + 2.6, tipX - 0.5].map((x) => [x, JY + y, zc(x) - 0.16]),
                r,
                { n: 8, smooth: false },
              );
            }
        }
        //
        forge('shoe-head', { keep: true });
        const hz = tipZ + 0.22;
        const head = axial(
          b,
          [
            [tipX - 0.75, hz + 0.05, 0.36, JY, 0.8, 0.85, 0.5, 0.5, 0.6, 0.6],
            [tipX - 0.3, hz, 0.42, JY - 0.05, 1.05, 1.1, 0.45, 0.45, 0.6, 0.6],
            [tipX + 0.78, hz - 0.1, 0.28, JY - 0.1, 0.8, 0.85, 0.5, 0.5, 0.6, 0.6],
          ],
          sec8,
        );
        head.loft(0, 0, 1, { r: 0.05, n: N(1, 0, 0) });
        K.frame([tipX - 0.05, JY - 0.08, hz + 0.22], UP, [0, 0, 1], () => {
          cast('shoe-swivel', { keep: true });
          K.drum(0.42, -0.1, 0.2, 0.05, 28);
          if (D1) {
            bare('swivel-nut', { contact: 0.7 });
            K.drum(0.2, 0.18, 0.3, 0, 6);
            alloy('swivel-bolts');
            K.bolts(0.32, 0.2, 8, 0.03);
          }
        });
        ochre('jaw-band', { tint: [0.8, 0.8, 0.78] });
        head.loft(0.03, 0.72, 0.78, { n: 0 });
        if (D1) {
          wear('wear-strip');
          head.patch(0.25, 0.68, 6.05, 6.95, 0.03);
        }
        //
        cast('jaw-ram-lug', { keep: true });
        for (const v of D1 ? [1, -1] : [])
          slab(
            [
              [HX + 0.3, HZ - 0.5],
              [B[0] - 0.35, B[2]],
              [B[0] - 0.1, B[2] - 0.35],
              [B[0] + 0.3, B[2] - 0.2],
              [HX + 2.6, HZ + 0.25],
            ],
            B[1] + (D1 ? v * 0.4 : 0),
            D1 ? 0.2 : 0.6,
            0.03,
          );
        if (D1) {
          chassis('lug-web', { keep: true });
          bar(
            [
              [B[0] + 0.1, 0.1, 0.45],
              [HX + 2.5, 0.1, 0.4],
            ],
            0.25,
            -0.25,
          );
          bare('ram-pin');
          b.rod(add(B, [0, -0.55, 0]), add(B, [0, 0.55, 0]), 0.12, 0.12, { n: 12 });
        }
        mat('carbon', 'jaw-pad', { age: 0.6, contact: 1, keep: true });
        b.box([tipX + 0.1, JY - 0.1, shoeZ + 0.12], [1.3, 1.9 * G, 0.24], D0 ? 0.06 : 0);
        alloy('jaw-shoe', { keep: true, contact: 0.6 });
        b.box([tipX + 0.1, JY - 0.1, shoeZ + 0.3], [1.45, 2.1 * G, 0.16], D0 ? 0.04 : 0);
        cast('shoe-carrier', { keep: true });
        b.box([tipX + 0.1, JY - 0.1, shoeZ + 0.55], [1.1, 1.6 * G, 0.4], D0 ? 0.06 : 0);
        //
        if (D1) {
          alloy('pad-ear');
          for (const dy of [-1, 1]) b.box([tipX - 0.72, JY - 0.1 + dy * 0.5 * G, shoeZ + 0.36], [0.3, 0.5, 0.1], 0);
          bare('pad-bolt', { keep: true });
          for (const dy of [-0.62, -0.38, 0.38, 0.62])
            b.rod(
              [tipX - 0.76, JY - 0.1 + dy * G, shoeZ + 0.4],
              [tipX - 0.76, JY - 0.1 + dy * G, shoeZ + 0.5],
              0.065,
              0.065,
              { n: 6 },
            );
          dark('pad-split');
          for (const dy of [-0.4, 0.3]) b.box([tipX + 0.1, JY + dy, shoeZ + 0.1], [1.32, 0.05, 0.16], 0);
        }
        //
        const zo = s > 0 ? ENV[1] : -ENV[0],
          xk = HX + 1.3;
        if (Math.abs(G - 1) < 1e-6)
          K.frame([xk + 0.05, JY + 0.7, 0], UP, [0, 0, 1], () => {
            cast('forging-boss', { keep: true });
            b.lathe(
              [
                [0, zc(xk)],
                [0.27, zc(xk)],
                [0.27, zo - 0.1],
                [0.22, zo - 0.06],
                [0.14, zo - 0.06],
                [0.12, zo],
                [0, zo],
              ],
              { n: 24 },
            );
          });
        else {
          cast('forging-boss');
          b.box([xk, JY + 0.78, zc(xk) + 0.48 * G], [0.9, 0.22, 0.15], 0);
        }
        cast('jaw-nosecap', { keep: true });
        K.frame([ENV[3], JY - 0.1, hz - 0.1], UP, FW, () =>
          K.prism(
            [
              [-0.3, 0.7, 0.17],
              [-0.05, 0.6, 0.15],
              [0, 0.55, 0.13],
            ],
            oct,
            { n: 0 },
          ),
        );
        b.zone('handling', [tipX, JY, shoeZ], 1.5, 0.8);
        b.colCapsule(H, [tipX, JY, tipZ], 0.55);
      },
    );
    b.body(jn, { mass: 1100 });
    b.piston(s > 0 ? 'ram' : 'ram-2', 'bumper', A, jn, B, 0.3, { axis: UP, finish: 'anodised', split: 0.6 });
    b.body((s > 0 ? 'ram' : 'ram-2') + '.barrel', { mass: 150 });
    b.body((s > 0 ? 'ram' : 'ram-2') + '.rod', { mass: 50 });
    b.group = 'root';
  });
  //
  {
    const k = axial(
      b,
      [
        [X(-4.4), 0, 0.9, -1.2, 0.4, 0.8],
        [X(-3.4), 0, 1.3, -1.3, 0.5, 2.4, 0.4, 0.35, 0.7, 0.6],
        [X(0.6), 0, 1.3, -1.3, 0.5, 2.5, 0.4, 0.35, 0.7, 0.6],
        [2.6, 0, 1.1, -1.3, 0.5, 1.2],
      ],
      sec8,
    );
    cloth('keel', 1);
    k.loft(0, 0, 1, { r: 0.08 });
    cloth('keel-wrap', 2);
    for (const e of [0, 4]) {
      k.patch(k.tx(X(-3.2)), k.tx(X(-0.8)), e + 0.08, e + 0.92, 0.04);
    }
    forge('keel-panel');
    if (D1) for (const e of [0, 4]) k.patch(k.tx(X(-0.7)), k.tx(X(0.5)), e + 0.12, e + 0.88, 0.04);
    b.colCapsule([X(-3), -2.6, 0], [X(0.4), -2.6, 0], 1.2);
  }
  //
  {
    //
    K.frame([5.6, 0, 0], UP, FW, () => {
      cast('bumper-housing');
      b.lathe(
        [
          [0, -0.1],
          [1.15, -0.1],
          [1.2, 0],
          [1.2, 0.25],
          [1.05, 0.4],
          [0, 0.4],
        ],
        { n: 48 },
      );
      if (D0) {
        alloy('housing-flange');
        K.bolts(0.95, 0.4, 12, 0.03);
      }
    });
    b.with(() => {
      b.group = 'bumper';
      K.frame([0, 0, 0], UP, FW, () => {
        bare('bumper-ram', { contact: 0.6, keep: true });
        K.drum(0.8, 4.9, 7.3, 0, 40);
        carr('crosshead');
        K.drum(1.35, 7.2, 7.94, 0.08, 40);
        alloy('contact-platen', { keep: true });
        K.drum(0.95, 7.9, 8.05, 0.03, 40);
        mat('carbon', 'contact-pad', { age: 0.6, contact: 1, keep: true });
        K.drum(0.88, 8.04, CX, 0.04, 40);
        b.socket('bumper', 'hold', [0, CX, 0], [0, 1, 0], [1, 0, 0], 0.6);
      });
      for (const y of [1, -1])
        for (const z of [1, -1]) {
          beamM(
            [
              [7.78, y * 0.5, z * 0.5, 0.5, 0.2],
              [8.0, y * 1.3, z * 1.3, 0.36, 0.2],
              [FX - 0.42, y * 1.98, z * 1.98, 0.28, 0.16],
            ],
            forge,
            'bearing-arm',
            FW,
          );
          cast('bearing-rib', { keep: true });
          if (D1)
            along(
              b,
              [
                [7.62, y * 0.9, z * 0.9, 0.14, 0.16],
                [7.78, y * 1.3, z * 1.3, 0.12, 0.14],
                [FX - 0.6, y * 1.9, z * 1.9, 0.1, 0.1],
              ],
              spar,
              FW,
            ).loft(0, 0, 1, { n: 0 });
          K.frame([0, y * 2.05, z * 2.05], UP, FW, () => {
            alloy('bearing-shoe', { keep: true });
            b.lathe(
              D1
                ? [
                    [0, FX - 0.62],
                    [0.2, FX - 0.62],
                    [0.38, FX - 0.4],
                    [0.38, FX - 0.12],
                    [0, FX - 0.12],
                  ]
                : [
                    [0.2, FX - 0.6],
                    [0.38, FX - 0.3],
                    [0.38, FX - 0.12],
                  ],
              { n: 24 },
            );
            mat('carbon', 'bearing-pad', { age: 0.6, contact: 1, keep: true });
            K.drum(0.3, FX - 0.13, FX, 0.02, 24);
          });
        }
      b.zone('handling', [CX, 0, 0], 1.5, 1);
      b.colBox([CX - 0.25, 0, 0], [0.5, 2.2, 2.2]);
    });
    b.body('bumper', { mass: 3200, material: 'steel' });
  }
  //
  {
    const cz = 1.9,
      CR = 1.4,
      CY = D1 ? 2.85 : 4.2 - 1.4 * 0.96;
    //
    const cx0 = X(-0.2),
      cx1 = 5.7;
    const R = (x, f) => {
      //
      const r = rad(x),
        w = r * 1.02 * Math.cos(f),
        h = r * 0.96 * Math.sin(f);
      return [cz + w, cyAt(x) + h];
    };
    const cyAt = (x) => CY - 0.35 * clamp((x - 4.2) / 1.6);
    const rad = (x) => {
      const u = (x - cx0) / 1.3;
      if (u < 1) return CR * Math.sqrt(Math.max(0.002, 1 - (1 - u) ** 2));
      if (x < 4.2) return CR;
      const t = clamp((x - 4.2) / (cx1 - 4.2));
      return CR * (1 - 0.4 * t * t - 0.08 * t);
    };
    const xsC = [];
    const k1 = N(8, 4, 2),
      k2 = N(10, 4, 2);
    for (let i = 0; i <= k1; i++) xsC.push(cx0 + 1.3 * (1 - Math.cos(((i / k1) * PI) / 2)));
    for (let i = 0; i <= k2; i++) xsC.push(mix(4.2, cx1, i / k2));
    const nr = N(48, 20, 16);
    const ringC = (x, o = 0) =>
      [...Array(nr)].map((_, i) => {
        const f = (i / nr) * 2 * PI,
          [z, y] = R(x, f);
        return [x, y + o * Math.sin(f), z + o * Math.cos(f)];
      });
    shellP('crew-shell', { keep: true });
    b.loft(
      xsC.filter((x) => x >= cx0 + 1.29).map((x) => ringC(x)),
      { crease: 1.1 },
    );
    mat('mli-cloth', 'dome-blanket', { age: 0.55, tint: [0.8, 0.82, 0.8], keep: true });
    b.loft(
      xsC
        .filter((x) => x <= cx0 + 1.31)
        .concat(cx0 + 1.4)
        .map((x) => ringC(x, x > cx0 + 1.31 ? -0.02 : 0)),
      { crease: 1.1 },
    );
    const band = (x, w, o = 0.035) =>
      D1 && b.loft([ringC(x - w, 0.0), ringC(x - w * 0.8, o), ringC(x + w * 0.8, o), ringC(x + w, 0)], { crease: 0.6 });
    alloy('shell-flange');
    band(cx0 + 1.3, 0.08, 0.05);
    band(4.25, 0.07, 0.04);
    chassis('nose-cap', { keep: true });
    K.frame([cx1 - 0.02, cyAt(cx1), cz], UP, FW, () =>
      b.lathe(
        D1
          ? [
              [0, -0.15],
              [0.76, -0.15],
              [0.74, 0.06],
              [0.64, 0.16],
              [0.3, 0.22],
              [0, 0.23],
            ]
          : [
              [0, -0.15],
              [0.76, -0.15],
              [0.68, 0.12],
              [0, 0.22],
            ],
        { n: 32, crease: 0.8 },
      ),
    );
    if (D1) {
      const qc = (xa_, xb_, f0, f1, nu, nv) =>
        xb_ - xa_ > 0.2 &&
        quilt(
          b,
          (u, v) => {
            const x = mix(xa_, xb_, u),
              f = mix(f0, f1, v),
              [z, y] = R(x, f);
            return { p: [x, y, z], n: [0, Math.sin(f), Math.cos(f)] };
          },
          nu,
          nv,
          { lift: 0.03, puff: 0.025, tuck: 0.07, fixed: true, minU: xb_ > 4.3 ? 2 : 1 },
        );
      const h0 = cx0 + 1.58;
      //
      cloth('hull-blanket');
      qc(h0, 2.2, 0.66, 1.38, 1, 2);
      qc(2.24, 2.85, 0.66, 1.2, 1, 2);
      qc(3.05, 4.15, 0.74, 1.15, 2, 1);
      qc(4.36, 5.25, 1.4, 2.3, 2, 2);
      cloth('hull-blanket', 2);
      qc(h0, 2.85, 1.72, 2.3, 2, 2);
      qc(h0, 2.2, 2.34, 3.2, 1, 2);
      qc(3.05, 4.15, -0.85, -0.12, 2, 2);
      qc(h0, 2.85, -0.9, -0.6, 2, 1);
      foil('hull-foil');
      qc(2.24, 2.85, 1.24, 1.6, 1, 1);
      qc(3.05, 4.15, 2.3, 3.2, 2, 2);
      cloth('hull-blanket', 1);
      qc(2.24, 2.85, 2.34, 3.9, 1, 4);
      qc(3.05, 4.15, 3.24, 3.8, 2, 2);
      qc(4.36, 4.9, -0.7, -0.08, 1, 2);
      //
      const onS = (x, f, lift, fn) => {
        const [z, y] = R(x, f),
          sl = (rad(x + 0.05) - rad(x - 0.05)) / 0.1,
          n = norm([-sl, Math.sin(f), Math.cos(f)]);
        K.ax(
          [x, y, z].map((q, i) => q + n[i] * lift),
          n,
          [0, Math.cos(f), -Math.sin(f)],
          fn,
        );
      };
      //
      const pane = (x, f, w, h) =>
        onS(x, f, -0.01, () =>
          b.with(() => {
            b.turn([1, 0, 0], -PI / 2);
            const q = N(4, 2, 1),
              In = rrect(w, h, 0.12, q);
            cast('pane-frame', { keep: true });
            b.hoop(rrect(w + 0.16, h + 0.16, 0.18, q), In, -0.35, 0.13);
            dark('pane-reveal', { keep: true });
            b.hoop(rrect(w + 0.01, h + 0.01, 0.12, q), rrect(w - 0.08, h - 0.08, 0.09, q), -0.3, 0.07);
            b.glass(0.05, [1, 0.8, 0.6]);
            b.def.keep = true;
            b.extrude(In, -0.3, 0.04);
            if (D0) {
              bare('pane-bolt');
              for (const [u, v] of [
                [1, 1],
                [1, -1],
                [-1, 1],
                [-1, -1],
              ])
                b.box([u * (w / 2 + 0.02), v * (h / 2 + 0.02), 0.15], [0.04, 0.04, 0.03], 0);
            }
          }),
        );
      //
      pane(3.65, 0.3, 0.45, 0.6);
      pane(4.85, 0.32, 0.5, 0.56);
      pane(4.9, 0.95, 0.46, 0.5);
      //
      b.at([...((q) => [2.1, q[1], q[0]])(R(2.1, 0.05))], () =>
        K.ax([0, 0, 0], [0, 0.05, 1], UP, () => {
          alloy('hatch-coaming', { contact: 0.6, keep: true });
          b.lathe(
            [
              [0.76, -0.3],
              [0.76, 0.06],
              [0.7, 0.12],
              [0.6, 0.12],
              [0.6, 0],
              [0.76, 0],
            ],
            { n: 40 },
          );
          cast('hatch-door', { contact: 0.8, keep: true });
          K.drum(0.61, -0.25, 0.05, 0.02, 40);
          alloy('hatch-boss');
          K.drum(0.2, 0.03, 0.1, 0.02, 20);
          if (D0) {
            bare('hatch-handle');
            b.box([0, 0.13, 0], [0.06, 0.05, 0.6], 0);
            alloy('hatch-hinge');
            b.box([0, 0.12, 0.74], [0.5, 0.12, 0.12], 0.02);
            alloy('hatch-bolts');
            K.bolts(0.66, 0.12, 20, 0.02);
          }
        }),
      );
      for (const [x, f, l] of [
        [1.75, 0.95, 0.7],
        [3.3, 0.95, 0.55],
      ]) {
        const [z, y] = R(x, f),
          n = [0, Math.sin(f), Math.cos(f)],
          p0 = madd([x, y, z], n, 0.04);
        eva(p0, add(p0, [l, 0, 0]), n);
      }
      {
        const f = -0.45,
          [z, y] = R(3.2, f),
          n = [0, Math.sin(f), Math.cos(f)],
          p0 = madd([3.15, y, z], n, 0.04);
        eva(p0, add(p0, [0.5, 0, 0]), n);
      }
      {
        const f = 2.12,
          [z, y] = R(3.2, f);
        eva([3.3, y, z], [3.95, y, z], [0, Math.sin(f), Math.cos(f)]);
      }
      {
        const [z, y] = R(2, 1.55);
        eva([1.5, y, z], [2.15, y, z], [0, 1, 0]);
        alloy('rail-fixture');
        b.box([1.85, y + 0.17, z], [0.28, 0.16, 0.2], 0);
      }
    } else {
      b.glass(0.05, [1, 0.8, 0.6]);
      b.def.keep = true;
      b.with(() => {
        b.move(4.9, 3.15, cz + 0.95);
        b.turn([0, 1, 0], 0.3);
        b.turn([1, 0, 0], -0.45);
        b.box([0, 0, 0], [1.3, 0.45, 0.2], 0);
      });
    }
    //
    {
      const sp = [3.3, cyAt(3.3) + CR * 0.96, cz - 0.2];
      if (D1) {
        chassis('sensor-plinth');
        b.at(sp, () =>
          K.prism([
            [-0.3, 0.35, 0.3],
            [0.08, 0.3, 0.25],
          ]),
        );
        forge('sensor-head', { keep: true });
        b.at(add(sp, [0, 0.05, 0]), () =>
          K.prism([
            [0, 0.45, 0.36],
            [0.06, 0.5, 0.4],
            [0.3, 0.48, 0.38],
            [0.36, 0.4, 0.3],
          ]),
        );
        for (const dz of [-0.2, 0.2])
          K.ax(add(sp, [0.48, 0.23, dz]), FW, UP, () => {
            alloy('lens-barrel');
            K.drum(dz < 0 ? 0.15 : 0.1, -0.1, 0.12, 0.02, 16);
            dark('lens');
            K.drum(dz < 0 ? 0.11 : 0.07, 0.11, 0.13, 0, 16);
          });
        //
        const mx = X(0.9),
          mb = [mx, R(mx, PI / 2)[1] - 0.1, cz - 0.1];
        alloy('mast-foot');
        b.at(mb, () => K.drum(0.28, 0, 0.22, 0.03, 16));
        chassis('mast');
        b.rod(mb, [mx, 4.7, cz - 0.1], 0.09, 0.06, { n: 12 });
        cast('antenna-array', { keep: true });
        b.box([mx, ENV[2] - 0.17, cz - 0.1], [0.16, 0.34, 0.6], 0);
        if (D0) {
          bare('antenna-whip');
          b.rod([mx - 0.05, 4.5, cz - 0.5], [mx - 0.5, 4.75, cz - 0.6], 0.02);
          b.rod([mx, 4.45, cz - 0.1], [mx, 4.5, cz + 0.35], 0.04);
        }
        K.ax([mx + 0.05, 4.52, cz + 0.4], [1, 0.3, 0.6], UP, () => {
          shellP('dish');
          b.lathe(
            [
              [0, 0],
              [0.22, 0.1],
              [0.24, 0.13],
              [0, 0.05],
            ],
            { n: 16 },
          );
        });
      }
    }
    //
    chassis('saddle', { keep: true });
    along(
      b,
      [
        [cx0 + 0.6, 1.6, cz - 0.5, 0.6, 0.4],
        [cx0 + 1.6, 1.75, cz - 0.1, 1.15, 0.55],
        [4.3, 1.7, cz - 0.05, 1.2, 0.6],
        [5.3, 1.7, cz - 0.1, 0.6, 0.35],
      ],
      spar,
      UP,
    ).loft(0, 0, 1, { r: 0.06, n: N(1, 1, 0) });
    if (D1) {
      cast('saddle-band');
      band(cx0 + 1.45, 0.14, 0.07);
      band(2.95, 0.12, 0.06);
    }
    chassis('lamp-bracket', { keep: true });
    if (D1) b.rod([5.0, 1.75, cz + 0.3], [5.6, 2.0, cz + 0.78], 0.16, 0.16);
    //
    K.ax([5.75, 2.0, cz + 0.75], [1, -0.15, -0.25], UP, () => {
      cast('lamp-housing', { keep: true });
      K.drum(0.28, -0.4, 0.3, 0.04, 20);
      b.lamp([1, 0.96, 0.9], 6);
      b.def.keep = true;
      b.lathe(
        [
          [0.22, 0.3],
          [0.22, 0.32],
          [0, 0.32],
        ],
        { n: 20 },
      );
      b.socket('worklight', 'lamp', [0, 0.33, 0], [0, 1, 0], [1, 0, 0], 0.22);
      b.light([0, 0.6, 0], [1, 0.95, 0.9], 25, 0.2);
    });
    b.colCapsule([X(1), 2.9, cz], [4.8, 2.9, cz], 1.3);
    //
    const pk = axial(
      b,
      [
        [X(-2.2), -1.5, 0.5, 1.1, 0.3, 0.6],
        [X(-1.5), -1.6, 0.8, 1.3, 0.7, 0.8],
        [1.2, -1.6, 0.8, 1.4, 0.8, 0.8],
        [2.2, -1.5, 0.5, 1.4, 0.4, 0.6],
      ],
      sec8,
    );
    cloth('hydraulic-pack', 1);
    pk.loft();
    if (D1) {
      mat('radiator', 'pack-radiator', { tint: [0.8, 0.85, 0.9] });
      pk.patch(pk.tx(X(-1.3)), pk.tx(1.0), 2.1, 2.9, 0.04);
      alloy('accumulator');
      for (const z of [-1.2, -1.95])
        b.rod([X(-3.4), 1.45 - (z < -1.5 ? 0.35 : 0), z], [X(-1.9), 1.45 - (z < -1.5 ? 0.35 : 0), z], 0.32, 0.32, {
          n: 20,
        });
    }
  }
  b.body('root', { mass: 26000 - 2 * 1300 - 3200 });
  b.view('jaw', [13, 4, 16], [8, -0.4, 5.5], 35);
  b.view('engines', [-18, 5, 14], [-5, 0, 4], 35);
  b.view('blister', [12, 9, 10], [3.5, 2.8, 1.5], 35);
  b.view('contact-head', [16, 3, 4], [7.8, 0, 0], 35);
  const c = CX + 7.6;
  b.meta = {
    bow: [1, 0, 0],
    bodyLength: 15,
    thrusters,
    poses: {
      hold: { grip: 0, bumper: 0 },
      pressed: { grip: 0, bumper: 0.3 },
      release: { grip: 0.25, bumper: 0 },
      compressed: { grip: 0, bumper: 1.0 },
    },
    stroke: { joint: 'bumper', travel: 1.0, soft: soft.map((q) => q.name) },
    soft,
    load: {
      size: [14, 8, 12],
      mass: 16000,
      centre: [c, 0, 0],
      padStandoff: 0.6,
      bearings: [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].map(([y, z]) => [FX, y * 2.05, z * 2.05]),
    },
    note: 'grip: 0 clamps the cassette flanks, positive opens both jaws (max 0.5 rad; 0.25 gives well over a metre of clearance). bumper slides aft up to 1.0 m and carries the carriage, both jaws and the four bearing pads with it. forward jets are canted outboard and vertically to clear the load.',
  };
  const out = b.build({
    demo: (t) => ({ grip: 0.125 - 0.125 * Math.cos(t * 0.6), bumper: 0.15 - 0.15 * Math.cos(t) }),
  });
  return out;
}
