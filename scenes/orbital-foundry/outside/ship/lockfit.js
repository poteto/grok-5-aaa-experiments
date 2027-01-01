//
//
//
import * as k from './kit.js';
import * as H from './hw.js';
const {
  rod,
  tube,
  box,
  bar,
  collar,
  lerp,
  lerp3,
  add,
  madd,
  mul,
  norm,
  sub,
  cross,
  TAU,
  PI,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
  sweep,
  cyl,
  lathe,
  frameY,
  arr,
  cb,
  bezier,
  hose,
  quadN,
  rbox,
  torus,
  loft,
  spline,
  filletPath,
  poly,
  pipe,
  rev,
  drum,
} = k;
const {
  screw,
  hexBolt,
  dzus,
  screws4,
  screwRow,
  card,
  tag,
  stencil,
  arrow,
  turnArrow,
  rr,
  slab,
  pocket,
  panel,
  conn,
  capped,
  qd,
  dial,
  sw,
  knob,
  lampDot,
  lever,
  wheel,
  grab,
  dring,
  bundle,
  clampP,
  duct,
  strap,
  buckle,
  hook,
  blanket,
  bag,
} = H;

const flat = (K, m, w, d, x, y, z) =>
  quadN(
    K.g(m),
    [x - w / 2, y, z - d / 2],
    [x + w / 2, y, z - d / 2],
    [x + w / 2, y, z + d / 2],
    [x - w / 2, y, z + d / 2],
    Y,
  );
const disc = (K, m, r, c, n = 12) =>
  poly(K.g(m), arr(n + 1, (t) => [c[0] + Math.cos(t * TAU) * r, c[1], c[2] + Math.sin(t * TAU) * r]).slice(0, n), Y);
const SQ = [
  [1, -0.35],
  [1, 0.35],
  [0.72, 1],
  [-0.72, 1],
  [-1, 0.35],
  [-1, -0.35],
  [-0.72, -1],
  [0.72, -1],
];
const flatO = (hw, hd) => SQ.map(([a, b]) => [a * hw, b * hd]);

/*                                      */
export function rail(K, a, b, h = 0.075, m = 'pntB') {
  const d = norm(sub(b, a)),
    L = k.dist(a, b);
  K.at(k.frameX(d, Y, a), () => {
    sweep(
      K.g(m),
      filletPath(
        [
          [0, 0.01, 0],
          [0, h, 0],
          [L, h, 0],
          [L, 0.01, 0],
        ],
        0.03,
        4,
      ),
      Z,
      0.032,
      0.02,
      { sec: flatO },
    );
    for (const x of [0, L]) {
      cb(K, 'mill', 0.06, 0.012, 0.05, [x, 0.006, 0], 0.003);
      cb(K, 'mill', 0.03, 0.025, 0.038, [x, 0.022, 0], 0.004);
      if (K.near) for (const e of [-1, 1]) screw(K, [x + e * 0.023, 0.012, 0], 0.004);
    }
  });
}

/*                                                         */
export function track(K, a, b) {
  const d = norm(sub(b, a)),
    L = k.dist(a, b);
  K.at(k.frameX(d, Y, a), () => {
    cb(K, 'mill', L, 0.014, 0.032, [L / 2, 0.007, 0], 0.003);
    flat(K, 'dark', L - 0.02, 0.01, L / 2, 0.0146, 0);
    if (K.near) for (let x = 0.03; x < L - 0.02; x += 0.0508) disc(K, 'dark', 0.01, [x, 0.015, 0], 8);
  });
}

/*                                    */
export function frame(K, x0, x1, z, h = 0.05, m = 'wallF') {
  cb(K, m, x1 - x0, h, 0.012, [(x0 + x1) / 2, h / 2, z], 0.003);
  cb(K, m, x1 - x0, 0.01, 0.05, [(x0 + x1) / 2, h, z], 0.003);
  cb(K, m, x1 - x0, 0.008, 0.06, [(x0 + x1) / 2, 0.004, z], 0.002);
}
export function stringer(K, x, z0, z1, h = 0.04, m = 'wallF') {
  K.at(M(T(x, 0, 0), RY(-PI / 2)), () => frame(K, z0, z1, 0, h, m));
}

/*                                               */
function clip(K, p, d, r) {
  K.at(k.frameX(d, Y, [p[0], 0, p[2]]), () => {
    cb(K, 'mill', 0.04, 0.01, r * 2 + 0.05, [0, 0.005, 0], 0.003);
    if (p[1] - r > 0.015) box(K.g('millS'), 0.03, p[1] - r, r * 1.6, [0, (p[1] - r) / 2, 0], 8);
    const e = r + 0.004;
    sweep(
      K.g('webK'),
      filletPath(
        [
          [0, 0.01, -e - 0.015],
          [0, p[1], -e],
          [0, p[1] + e, -e * 0.6],
          [0, p[1] + e, e * 0.6],
          [0, p[1], e],
          [0, 0.01, e + 0.015],
        ],
        r * 0.6,
        3,
      ),
      X,
      0.03,
      0.004,
      { ch: 0 },
    );
    if (K.near) box(K.g('mill'), 0.036, 0.008, 0.016, [0, p[1] + e + 0.004, 0]);
  });
}

/*                                                                                                   */
export function umbilical(K, pts, { r = 0.028, tracer = 'pntR', every = 0.35, m = 'fabW', ends = true } = {}) {
  const P = spline(pts, 8),
    F = k.G.pathFrames(P, Y);
  tube(K.g(m), P, r, K.n(12, 6));
  if (tracer)
    for (const a of [-0.35, 0.35])
      tube(
        K.g(tracer),
        P.map((p, j) => madd(madd(p, F.N[j], Math.cos(a) * r * 0.97), F.B[j], Math.sin(a) * r * 0.97)),
        r * 0.13,
        4,
      );
  let acc = every * 0.6,
    tot = 0;
  const S = [0];
  for (let j = 1; j < P.length; j++) {
    tot += k.dist(P[j], P[j - 1]);
    S.push(tot);
  }
  for (let j = 1; j < P.length - 1; j++) {
    acc += S[j] - S[j - 1];
    if (acc > every && S[j] < tot - 0.12) {
      acc = 0;
      if (every < 5 && Math.abs(F.T[j][1]) < 0.5) clip(K, P[j], norm([F.T[j][0], 0, F.T[j][2]]), r);
    }
  }
  if (K.near) for (let j = 4; j < P.length - 2; j += 9) collar(K.g('fabC'), P[j], F.T[j], r * 1.04, 0.012, 10);
  if (ends)
    for (const [j, s] of [
      [0, 1],
      [P.length - 1, -1],
    ])
      K.at(frameY(mul(F.T[j], s), P[j]), () => {
        lathe(
          K.g('millT'),
          [
            [0, -0.005],
            [r * 1.3, -0.005],
            [r * 1.3, 0.02],
            [r * 1.55, 0.025],
            [r * 1.55, 0.055],
            [r * 1.2, 0.065],
            [r * 1.05, 0.1],
          ],
          16,
          { crease: 0.5 },
        );
        cyl(K.g('millK'), r * 1.58, 0.035, 0.045, 16, { caps: false });
      });
  return P;
}

/*                                             */
export function cord(K, a, b, sag = 0.02, m = 'cable') {
  const mid = lerp3(a, b, 0.5);
  mid[2] += sag;
  tube(K.g(m), bezier(a, lerp3(a, mid, 0.7), lerp3(b, mid, 0.7), b, 6), 0.003, 4);
  if (K.near) for (const p of [a, b]) K.at(T(...p), () => torus(K.g('bright'), 0.01, 0.0025, 8, 4));
}

/*                                                                        */
export function stowed(K, c, w, d, h, o = {}) {
  const { m = 'fabW', web = 'webC', seed = 1, ties = true, rot = 0 } = o;
  K.at(M(T(c[0], c[1] || 0, c[2]), RY(rot)), () => {
    const straps = o.straps || [-0.27, 0.27];
    bag(K, w, h, d, {
      m,
      web,
      seed,
      straps,
      over: true,
      handles: o.handles ?? true,
      label: o.label ?? true,
      soft: o.soft ?? 1,
    });
    if (ties)
      for (const s of straps)
        for (const e of [-1, 1]) {
          const x = s * w,
            z = e * (d / 2 + 0.05);
          dring(K, [x, 0, z], 0, 0.9);
          strap(
            K,
            web,
            [
              [x, 0.03, z],
              [x, 0.05, e * (d / 2 + 0.01)],
              [x, h * 0.6, e * (d / 2 - 0.004)],
            ],
            X,
            0.035,
            0.005,
          );
        }
  });
}

/*                                     */
export function softCase(K, c, w, d, h, o = {}) {
  K.at(M(T(c[0], c[1] || 0, c[2]), RY(o.rot || 0)), () => {
    rbox(K.g(o.m || 'qltW'), w, h, d, Math.min(0.04, h * 0.3), 3, [0, h / 2, 0]);
    //
    tube(
      K.g('fabC'),
      rr(w - 0.01, d - 0.01, 0.05, 4).map((p) => [p[0], h - 0.02, p[1]]),
      0.007,
      5,
      { closed: true },
    );
    for (const s of o.grid ?? [-0.3, 0, 0.3]) {
      box(K.g(o.web || 'webC'), 0.03, 0.006, d - 0.04, [s * w, h + 0.002, 0], 8);
      box(K.g(o.web || 'webC'), w - 0.04, 0.006, 0.03, [0, h + 0.004, s * d], 8);
    }
    if (o.name) stencil(K, o.name, 0.04, [0, h + 0.001, -d * 0.12]);
    card(K, 0.14, 0.08, [0, h + 0.001, d * 0.1]);
    for (const e of [-1, 1])
      sweep(
        K.g('webC'),
        bezier(
          [-0.07, h * 0.6, (e * d) / 2],
          [-0.06, h * 0.7, e * (d / 2 + 0.06)],
          [0.06, h * 0.7, e * (d / 2 + 0.06)],
          [0.07, h * 0.6, (e * d) / 2],
          8,
        ),
        Y,
        0.03,
        0.005,
        { ch: 0 },
      );
  });
}

/*                                                                                                         */
export function fixturePlate(K, w, d, y = 0.06, seed = 1) {
  const R = k.rng(seed);
  slab(K, 'millW', rr(w, d, 0.03, 3), y, y + 0.016, 0.003);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      K.at(T(a * (w / 2 - 0.04), 0, b * (d / 2 - 0.04)), () => {
        cyl(K.g('millS'), 0.014, 0, y, 8, { caps: false });
        cyl(K.g('millS'), 0.025, 0, 0.008, 10, { capBot: false });
      });
      hexBolt(K, [a * (w / 2 - 0.04), y + 0.016, b * (d / 2 - 0.04)], 0.007);
    }
  const t = y + 0.016,
    nx = Math.max(2, Math.round(w / 0.11)),
    nz = Math.max(2, Math.round(d / 0.11));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = ((i - (nx - 1) / 2) * (w - 0.06)) / nx,
        z = ((j - (nz - 1) / 2) * (d - 0.06)) / nz,
        cw = (w - 0.06) / nx,
        cd = (d - 0.06) / nz;
      const q = R();
      if (q < 0.45) pocket(K, cw * 0.6, cd * 0.6, [x, t, z], 'millW', 0.004, 0.006, 'millD');
      else if (q < 0.7) {
        K.at(T(x, t, z), () => {
          lathe(
            K.g('millT'),
            [
              [0.03, 0],
              [0.03, 0.02],
              [0.022, 0.025],
              [0.016, 0.02],
            ],
            14,
            { crease: 0.5 },
          );
          disc(K, 'void', 0.017, [0, 0.0205, 0]);
        });
      } else if (q < 0.85) {
        cb(K, 'millG', cw * 0.6, 0.03, 0.03, [x, t + 0.015, z], 0.005);
        rod(K.g('bright'), [x - cw * 0.4, t + 0.02, z], [x + cw * 0.4, t + 0.02, z], 0.006, 8, true);
      } else {
        K.at(T(x, t, z), () => {
          cyl(K.g('millK'), 0.022, 0, 0.025, 12, { ch: 0.004, capBot: false });
          cb(K, 'millK', 0.06, 0.012, 0.014, [0, 0.028, 0], 0.003);
        });
      }
    }
  return t;
}

/*                                                                                                       */
export function uia(K, w = 0.62, d = 0.44) {
  const h = 0.13;
  if (K.housing) K.housing('pntW', w, h, d, 'uia');
  else cb(K, 'pntW', w, h, d, [0, h / 2, 0], 0.012);
  const y = panel(K, w - 0.03, d - 0.03, [0, h, 0], 'pntC', { t: 0.006, r: 0.0045 });
  const ports = [];
  stencil(K, 'UIA', 0.02, [0, y, -d / 2 + 0.045]);
  flat(K, 'ink', 0.003, d - 0.12, 0, y + 0.001, 0.02);
  for (let i = 0; i < 2; i++) {
    const x = (i - 0.5) * w * 0.48;
    tag(K, 'EV' + (i + 1), 0.016, [x, y, -d / 2 + 0.045], 0, i ? 'tag' : 'pntR', i ? 'ink' : 'inkL');
    dial(K, [x - 0.07, y, -d * 0.17], 0.036);
    for (let j = 0; j < 2; j++) {
      sw(K, [x + 0.02 + j * 0.055, y, -d * 0.2], (i + j) % 2 ? -1 : 1);
      lampDot(K, [x + 0.02 + j * 0.055, y, -d * 0.2 + 0.045], j && i ? 'ledA' : 'ledG', 0.006);
    }
    stencil(K, 'O2', 0.011, [x - 0.07, y, -d * 0.17 + 0.06]);
    stencil(K, 'PWR', 0.011, [x + 0.047, y, -d * 0.2 + 0.07]);
    //
    K.at(T(x - 0.04, y, d * 0.2), () => {
      slab(K, 'millS', rr(0.15, 0.13, 0.02), 0, 0.015, 0.003);
      lathe(
        K.g('mill'),
        [
          [0.05, 0.015],
          [0.05, 0.04],
          [0.044, 0.05],
          [0, 0.05],
        ],
        20,
        { crease: 0.5 },
      );
      cyl(K.g(i ? 'millB' : 'pntR'), 0.051, 0.022, 0.032, 20, { caps: false });
      tube(
        K.g('millG'),
        filletPath(
          [
            [-0.065, 0.015, 0],
            [-0.065, 0.07, -0.03],
            [0.065, 0.07, -0.03],
            [0.065, 0.015, 0],
          ],
          0.015,
          3,
        ),
        0.006,
        6,
      );
      screws4(K, 0.125, 0.105, 0.015, 0.004);
    });
    ports.push([x - 0.04, y + 0.05, d * 0.2]);
    lever(K, [x + 0.09, y, d * 0.16], i ? -PI / 2 : -PI / 2 + 0.5, 'pntY', 0.07);
    turnArrow(K, [x + 0.09, y, d * 0.16], 0.04, 'ink', 3.4, 5.2);
  }
  if (!K.housing)
    for (const s of [-1, 1]) rail(K, [s * (w / 2 + 0.04), 0, -d * 0.35], [s * (w / 2 + 0.04), 0, d * 0.35], 0.09);
  return ports;
}

/*                                                                                 */
export function controls(K, w = 0.56, d = 0.36) {
  const h = 0.09;
  if (K.housing) K.housing('pntG', w, h, d, 'controls');
  else cb(K, 'pntG', w, h, d, [0, h / 2, 0], 0.01);
  const y = panel(K, w - 0.025, d - 0.025, [0, h, 0], 'pntW', { t: 0.005, r: 0.004 });
  const sw_ = w * 0.4,
    sd = d * 0.42,
    sx = -w * 0.22,
    sz = -d * 0.14;
  cb(K, 'millK', sw_ + 0.03, 0.012, sd + 0.03, [sx, y + 0.006, sz], 0.004);
  k.quad01(
    K.g('screen'),
    [sx - sw_ / 2, y + 0.013, sz + sd / 2],
    [sx + sw_ / 2, y + 0.013, sz + sd / 2],
    [sx + sw_ / 2, y + 0.013, sz - sd / 2],
    [sx - sw_ / 2, y + 0.013, sz - sd / 2],
    Y,
  );
  for (let i = 0; i < 4; i++)
    cb(K, 'millK', 0.03, 0.01, 0.016, [sx - sw_ * 0.36 + i * sw_ * 0.24, y + 0.005, sz + sd / 2 + 0.035], 0.003);
  //
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 2; j++)
      K.at(T(w * 0.08 + i * w * 0.075, y, -d * 0.3 + j * 0.06), () => {
        cyl(K.g('mill'), 0.011, 0, 0.004, 10, { capBot: false });
        cyl(K.g('rubber'), 0.007, 0.004, (i + j) % 4 ? 0.016 : 0.024, 8, { capBot: false });
        if (!((i + j) % 4)) cyl(K.g('pntW'), 0.0072, 0.006, 0.012, 8, { caps: false });
      });
  stencil(K, 'CB', 0.011, [w * 0.23, y, -d * 0.3 + 0.095]);
  knob(K, [w * 0.12, y, d * 0.08], 0.016, 0.6);
  knob(K, [w * 0.26, y, d * 0.08], 0.016, -0.8);
  knob(K, [w * 0.39, y, d * 0.08], 0.013, 1.4);
  for (let i = 0; i < 6; i++) {
    const x = -w * 0.36 + i * w * 0.1;
    sw(K, [x, y, d * 0.32], i % 3 ? 1 : -1);
  }
  //
  K.at(T(w * 0.34, y, d * 0.32), () => {
    cb(K, 'pntR', 0.04, 0.03, 0.05, [0, 0.015, 0], 0.005);
    flat(K, 'hazF', 0.07, 0.012, 0, 0.001, -0.036);
  });
}

/*                                                                        */
export function pressure(K, w = 0.5, d = 0.3) {
  const h = 0.1;
  if (K.housing) K.housing('millS', w, h, d, 'pressure');
  else cb(K, 'millS', w, h, d, [0, h / 2, 0], 0.01);
  const y = panel(K, w - 0.02, d - 0.02, [0, h, 0], 'pntC', { t: 0.005, r: 0.004 });
  dial(K, [-w * 0.3, y, -d * 0.12], 0.05);
  dial(K, [-w * 0.02, y, -d * 0.15], 0.038);
  stencil(K, 'CABIN', 0.012, [-w * 0.3, y, d * 0.2]);
  stencil(K, 'DP', 0.012, [-w * 0.02, y, d * 0.08]);
  wheel(K, [w * 0.28, y, -d * 0.05], 0.05, 'millG');
  card(K, 0.12, 0.05, [w * 0.02, y, d * 0.3], 'cardY');
  for (let i = 0; i < 3; i++) lampDot(K, [-w * 0.38 + i * 0.035, y, d * 0.34], i ? 'dark' : 'ledG', 0.006);
}

/*                                       */
export function cue(K, c, w = 0.14, d = 0.18, rot = 0, m = 'card') {
  K.at(M(T(...c), RY(rot)), () => {
    box(K.g('fabW'), w + 0.01, 0.003, d + 0.01, [0, 0.0015, 0], 8);
    card(K, w, d, [0, 0.003, 0], m);
  });
}
export function dots(K, pts, s = 0.04) {
  for (const p of pts) box(K.g('velcro'), s, 0.004, s, [p[0], p[1] + 0.002, p[2]], 8);
}

/*                                                                    */
export function tetherReel(K, c, rot = 0) {
  K.at(M(T(...c), RY(rot)), () => {
    cb(K, 'millS', 0.05, 0.02, 0.16, [0, 0.01, 0], 0.004);
    K.at(T(0, 0.02, 0), () => {
      lathe(
        K.g('pntW'),
        [
          [0.055, 0],
          [0.06, 0.008],
          [0.06, 0.04],
          [0.052, 0.05],
          [0, 0.05],
        ],
        20,
        { crease: 0.5 },
      );
      cyl(K.g('millG'), 0.061, 0.018, 0.03, 20, { caps: false });
      cyl(K.g('millK'), 0.02, 0.05, 0.06, 10, { capBot: false });
      card(K, 0.04, 0.02, [0, 0.05, 0.033]);
    });
    tube(
      K.g('wire'),
      spline(
        [
          [0.05, 0.045, 0.03],
          [0.1, 0.03, 0.1],
          [0.06, 0.02, 0.2],
          [0.0, 0.015, 0.22],
        ],
        5,
      ),
      0.003,
      4,
    );
    hook(K, [-0.06, 0.005, 0.22], PI, 1.2);
    dring(K, [-0.14, 0, 0.22], PI / 2);
  });
}

/*                                             */
export function tethers(K, c, n = 2) {
  K.at(T(...c), () => {
    dring(K, [0, 0, 0], 0, 1.3);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 0.09,
        L = 0.32 + i * 0.07;
      hook(K, [o * 0.4, 0.02, 0.08], PI / 2, 1.1);
      sweep(
        K.g(i % 2 ? 'webK' : 'webC'),
        spline(
          [
            [o * 0.4, 0.03, 0.13],
            [o - 0.03, 0.03, 0.13 + L * 0.5],
            [o, 0.025, 0.13 + L],
            [o + 0.04, 0.02, 0.13 + L * 0.6],
            [o + 0.05, 0.015, 0.2],
          ],
          5,
        ),
        X,
        0.025,
        0.004,
        { ch: 0 },
      );
      hook(K, [o + 0.05, 0.005, 0.15], PI / 2, 1.0);
    }
  });
}

/*                                  */
export function extinguisher(K, c, rot = 0) {
  K.at(M(T(...c), RY(rot)), () => {
    cb(K, 'millS', 0.4, 0.012, 0.1, [0, 0.006, 0], 0.003);
    K.at(T(0, 0.075, 0), () => {
      k.bottle(K, 0.06, 0.42, 'pntR', 'millK');
      cb(K, 'millK', 0.08, 0.04, 0.04, [0.27, 0, 0], 0.006);
      bar(K.g('mill'), [0.25, 0.02, 0], [0.18, 0.06, 0], 0.02, 0.008, Y);
      drum(K.g('pntW'), 0.061, -0.06, 0.06, 16, { caps: false });
    });
    hose(K.g('cable'), [0.28, 0.075, 0.02], [0.3, 0, 1], [0.02, 0.07, 0.09], [1, 0, 0], 0.01, 0.5);
    rod(K.g('millK'), [0.03, 0.07, 0.09], [-0.08, 0.07, 0.09], 0.016, 8, true);
  });
}

/*                                           */
export function lamp(K, len, c, rot = 0, m = 'lamp') {
  K.at(M(T(...c), RY(rot)), () => {
    cb(K, 'pntW', len + 0.08, 0.045, 0.11, [0, 0.0225, 0], 0.012);
    rbox(K.g(m), len, 0.02, 0.065, 0.008, 2, [0, 0.048, 0]);
    if (K.near)
      for (const s of [-1, 1]) {
        rod(K.g('mill'), [-len / 2, 0.065, s * 0.04], [len / 2, 0.065, s * 0.04], 0.004, 5);
        for (const e of [-1, 1])
          rod(K.g('mill'), [(e * len) / 2, 0.04, s * 0.04], [(e * len) / 2, 0.065, s * 0.04], 0.004, 5);
      }
  });
}

/*                                                             */
export function locker(K, w, d, h, seed = 0) {
  cb(K, 'wallF', w, h, d, [0, h / 2, 0], 0.008);
  const y = panel(K, w - 0.04, d - 0.04, [0, h, 0], seed % 3 ? 'pntW' : 'pntC', { t: 0.012, fast: null });
  for (const s of [-1, 1]) {
    flat(K, 'dark', 0.07, 0.04, s * w * 0.28, y + 0.001, -d * 0.33);
    cb(K, 'mill', 0.05, 0.012, 0.02, [s * w * 0.28, y + 0.006, -d * 0.33], 0.003);
  }
  if (seed % 4 === 1) H.perfGrille(K, w * 0.5, d * 0.25, [0, y, d * 0.18], 'mill');
  else
    strap(
      K,
      'webC',
      [
        [-0.07, y, d * 0.25],
        [-0.05, y + 0.03, d * 0.25],
        [0.05, y + 0.03, d * 0.25],
        [0.07, y, d * 0.25],
      ],
      Z,
      0.03,
    );
  card(K, Math.min(0.13, w * 0.35), 0.06, [-w * 0.12, y, -d * 0.08]);
  tag(K, String(201 + seed * 7), 0.018, [w * 0.24, y, -d * 0.08]);
  dots(K, [[w * 0.3, y, d * 0.3]]);
}

/*                                  */
export function rack(K, w, d, h, n = 2, seed = 1) {
  box(K.g('pntG'), w, 0.015, d, [0, 0.008, 0]);
  for (const s of [-1, 1]) {
    cb(K, 'wallF', 0.02, h, d, [(s * w) / 2, h / 2, 0], 0.004);
    cb(K, 'wallF', w + 0.02, h, 0.02, [0, h / 2, (s * d) / 2], 0.004);
  }
  const cols = ['fabW', 'fabC', 'fabW', 'fabN', 'fabW'];
  for (let i = 0; i < n; i++)
    K.at(T(((i - (n - 1) / 2) * w) / n, 0.015, 0), () =>
      bag(K, w / n - 0.05, h - 0.07, d - 0.07, {
        m: cols[(seed + i) % 5],
        web: 'webC',
        seed: seed * 5 + i,
        handles: false,
      }),
    );
  for (const z of [-0.22, 0.22])
    strap(
      K,
      'webK',
      [
        [-w / 2, h, z * d],
        [0, h - 0.03, z * d],
        [w / 2, h, z * d],
      ],
      Z,
      0.035,
      0.005,
      0.2,
    );
  buckle(K, [w * 0.2, h - 0.02, 0.22 * d], 0.035, PI / 2);
}

/*                          */
export function bottles(K, n = 2, r = 0.11, L = 0.9) {
  for (let i = 0; i < n; i++)
    K.at(T(0, r + 0.03, (i - (n - 1) / 2) * (2 * r + 0.05)), () => {
      k.bottle(K, r, L, i ? 'pntW' : 'carbon', 'mill');
      drum(K.g('green'), r * 1.01, -0.05, 0.05, 16, { caps: false });
      for (const s of [-0.25, 0.25]) cb(K, 'millS', 0.05, r, r * 1.6, [s * L, -r * 0.5 - 0.03, 0], 0.006);
    });
}

/*                                    */
export function line(K, pts, r = 0.015, m = 'pipe') {
  pipe(K.g(m), pts, r, 10, r * 3);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      L = k.dist(a, b),
      d = norm(sub(b, a));
    if (L < 0.25 || Math.abs(d[1]) > 0.3) continue;
    const n = Math.max(1, Math.round(L / 0.5));
    for (let j = 0; j < n; j++) clampP(K, lerp3(a, b, (j + 0.5) / n), d, r);
    collar(K.g('brass'), lerp3(a, b, 0.2), d, r * 1.4, r * 1.6, 6);
  }
}
