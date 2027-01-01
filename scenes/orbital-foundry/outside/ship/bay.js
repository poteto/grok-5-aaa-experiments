//
//
import * as k from './kit.js';
import * as PR from './profile.js';
import { ownUnit } from './unit.js';
import * as H from './hw.js';
import { guideRails } from './slide.js';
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
  lampDot,
  grab,
  dring,
  bundle,
  clampP,
  blanket,
  on,
} = H;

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
/*                                                                                        */
const face = (K, c, n, fn) => K.at(basis(cross(n, [0, -1, 0]), n, [0, -1, 0], c), fn);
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

/*                                                              */
function hexHead(K, m, r, y0, y1) {
  const c = r * 0.18;
  lathe(
    K.g(m),
    [
      [r * 0.82, y0],
      [r, y0 + c],
      [r, y1 - c],
      [r * 0.84, y1],
      [0, y1],
    ],
    6,
    { crease: 0.3 },
  );
}

/* 
                                                                                                                
                                                                                                      
 */
function driveBolt(K, c, top, i) {
  const h = c[1] - top,
    rim = h - 0.007,
    n = K.n(28, 14);
  K.at(T(c[0], top, c[2]), () => {
    //
    const O = arr(41, (t) => {
      const a = t * TAU,
        e = Math.abs(Math.cos(2 * (a - PI / 4))) ** 4;
      const r = 0.04 + 0.014 * e;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }).slice(0, 40);
    slab(K, 'millD', O, -0.002, 0.005, 0.0015);
    for (let q = 0; q < 4; q++) {
      const a = PI / 4 + (q * PI) / 2;
      screw(K, [Math.cos(a) * 0.044, 0.005, Math.sin(a) * 0.044], 0.0042);
    }
    //
    lathe(
      K.g('mill'),
      [
        [0.037, 0.004],
        [0.037, 0.009],
        [0.034, 0.012],
        [0.035, rim - 0.004],
        [0.0335, rim],
        [0.0305, rim],
        [0.029, rim - 0.002],
        [0.021, 0.008],
        [0.016, 0.008],
      ],
      n,
      { crease: 0.5 },
    );
    //
    lathe(
      K.g('bright'),
      [
        [0.0287, rim - 0.0018],
        [0.0255, rim - 0.0085],
      ],
      n,
    );
    cyl(K.g('pntY'), 0.0374, 0.0055, 0.0088, n, { caps: false });
    //
    cyl(K.g('millK'), 0.0215, 0.006, 0.0085, 18, { capBot: false });
    if (K.near) {
      tube(
        K.g('bright'),
        arr(40, (t) => {
          const a = t * TAU * 3;
          return [Math.cos(a) * 0.0175, 0.009 + t * 0.006, Math.sin(a) * 0.0175];
        }),
        0.0013,
        4,
      );
      //
      for (let q = 0; q < 12; q++)
        K.at(RY((q / 12) * TAU), () =>
          box(K.g(q ? 'ink' : 'pntR'), 0.003, 0.0008, q ? 0.0015 : 0.004, [0.032, rim + 0.0002, 0], 8),
        );
    }
    K.at(RY(0.3 + i * 0.7), () => {
      lathe(
        K.g('bright'),
        [
          [0.0165, 0.012],
          [0.0165, 0.0155],
          [0.015, 0.0165],
          [0.01, 0.0165],
        ],
        20,
        { crease: 0.5 },
      );
      hexHead(K, 'millG', 0.0135, 0.016, h - 0.011);
      cyl(K.g('millK'), 0.009, h - 0.012, h - 0.0095, 12, { caps: false });
      hexHead(K, 'bright', 0.012, h - 0.0105, h);
      if (K.near) {
        cyl(K.g('millD'), 0.004, h - 0.001, h + 0.0003, 10, { capBot: false });
        box(K.g('ink'), 0.006, 0.0006, 0.0018, [0.0065, h + 0.0002, 0], 8);
      }
    });
  });
}

//
const zone = (K, on) => {
  if (K.split) K.zone = on ? 'inside' : null;
};
export function workBeam(K, W, deck, hw) {
  const { x, w, top } = W.beam,
    span = 2 * hw - 0.02,
    Ht = top - deck,
    xf = x + w / 2;
  //
  zone(K, 1);
  cb(K, 'millW', w, 0.016, span - 0.01, [x, top - 0.008, 0], 0.003);
  cb(K, 'millS', w - 0.03, 0.05, span - 0.01, [x, top - 0.04, 0], 0.003);
  cb(K, 'millW', w - 0.006, 0.012, span - 0.01, [x, top - 0.066, 0], 0.003);
  //
  if (K.near)
    for (let z = -0.6; z <= 0.61; z += 0.09)
      for (const s of [-1, 1]) box(K.g('millW'), 0.012, 0.044, 0.008, [x + s * (w / 2 - 0.01), top - 0.038, z]);
  if (K.near)
    for (let z = -0.555; z <= 0.6; z += 0.09)
      face(K, [xf - 0.015, top - 0.038, z], X, () => disc(K, 'void', 0.011, [0, 0.0008, 0]));
  //
  box(K.g('millS'), w * 0.4, Ht - 0.07, span - 0.01, [x, deck + (Ht - 0.07) / 2, 0]);
  cb(K, 'millS', w * 0.8, 0.014, span, [x, deck + 0.007, 0], 0.003);
  face(K, [x + w * 0.2, deck, 0], X, () => {
    //
    for (let i = -3; i <= 3; i++)
      for (const v of [0.09, 0.21]) pocket(K, 0.1, 0.085, [i * 0.13, 0, -v], 'millS', 0.012, 0.012, 'millD');
    for (let i = -3; i <= 4; i++) box(K.g('millS'), 0.012, 0.02, 0.3, [i * 0.13 - 0.065, 0.01, -0.16], 8);
  });
  zone(K, 0);
  //
  cb(K, 'millK', w * 0.5 + 0.02, 0.3, 0.62, [x - 0.022, deck + 0.2, 0], 0.008);
  //
  for (const s of [-1, 1]) {
    const z = s * (hw - 0.045);
    cb(K, 'millT', w + 0.03, 0.1, 0.07, [x, top - 0.045, z], 0.006);
    screws4(K, w - 0.01, 0.036, top + 0.005, 0.005, [x, z], hexBolt);
    k.plate(
      K.g('millT'),
      [
        [0, 0],
        [0.12, 0],
        [0, -0.12],
      ].map(([u, v]) => [s * (hw - 0.01 - u), top - 0.09 + v]),
      [x + 0.03, 0, 0],
      Z,
      Y,
      0.012,
    );
  }
  //
  const lx = xf - 0.008,
    ly = top - 0.105;
  rod(K.g('bright'), [lx, ly, -0.52], [lx, ly, 0.52], 0.007, 10, true);
  for (const b of W.bolts) {
    cb(K, 'millD', 0.05, 0.09, 0.075, [x + 0.025, ly - 0.012, b[2]], 0.006);
    face(K, [x + 0.05, ly - 0.012, b[2]], X, () => {
      lathe(
        K.g('millT'),
        [
          [0.026, 0],
          [0.026, 0.005],
          [0.022, 0.008],
          [0, 0.008],
        ],
        20,
        { crease: 0.5 },
      );
      screws4(K, 0.058, 0.072, 0, 0.0035);
    });
    const cx = x + 0.061;
    //
    rod(K.g('bright'), [cx - 0.006, ly - 0.012, b[2]], [cx + 0.008, ly - 0.012, b[2]], 0.008, 6, true);
    bar(K.g('millG'), [cx, ly - 0.012, b[2]], [cx, ly - 0.07, b[2] + 0.03], 0.016, 0.006, X);
    rod(K.g('bright'), [cx - 0.004, ly - 0.07, b[2] + 0.03], [cx + 0.012, ly - 0.07, b[2] + 0.03], 0.005, 8, true);
    rod(K.g('bright'), [cx + 0.008, ly - 0.07, b[2] + 0.03], [cx + 0.008, deck + 0.12, b[2] + 0.03], 0.005, 8);
    collar(K.g('millT'), [cx + 0.008, ly - 0.17, b[2] + 0.03], Y, 0.009, 0.05, 6);
    cb(K, 'millK', 0.07, 0.05, 0.05, [cx - 0.02, deck + 0.11, b[2] + 0.03], 0.005);
  }
  for (const z of [-0.5, 0.25, 0.5]) {
    cb(K, 'millK', 0.05, 0.04, 0.04, [x + 0.03, ly, z], 0.005);
    collar(K.g('brass'), [lx, ly, z], Z, 0.011, 0.05, 10);
  }
  //
  W.bolts.forEach((b, i) => {
    driveBolt(K, b, top, i);
    const z = b[2] + 0.09;
    //
    K.at(M(T(x, top, z), RY(PI / 2)), () => {
      tag(K, 'B' + (i + 1), 0.016, [-0.004, 0, -0.022]);
      //
      cb(K, 'millK', 0.05, 0.004, 0.024, [-0.004, 0.002, 0.014], 0.0015);
      flat(K, 'void', 0.04, 0.014, -0.004, 0.0045, 0.014);
      flat(K, i ? 'green' : 'pntY', 0.018, 0.012, i ? -0.014 : 0.006, 0.005, 0.014);
      box(K.g('bright'), 0.003, 0.002, 0.016, [-0.004, 0.0055, 0.014], 8);
    });
  });
  K.at(M(T(x, top, -0.45), RY(PI / 2)), () => {
    card(K, 0.1, 0.06, [0, 0, 0], 'cardY');
    for (const s of [-1, 1]) screw(K, [s * 0.062, 0, 0], 0.004);
  });
  //
  for (const z of [0.25, 0.43]) {
    pocket(K, 0.05, 0.11, [x, top, z], 'millW', 0.004, 0.008, 'millS');
    K.at(M(T(x, top + 0.001, z), RY(PI / 2)), () => {
      lampDot(K, [-0.025, 0, -0.006], z < 0.3 ? 'ledA' : 'ledG', 0.007);
      lampDot(K, [0.025, 0, -0.006], z < 0.3 ? 'dark' : 'ledG', 0.007);
      stencil(K, z < 0.3 ? 'LATCH' : 'POWER', 0.009, [0, 0, 0.014], 'inkL');
    });
  }
  for (const z of [-0.56, 0.55]) for (const s of [-1, 1]) screw(K, [x + s * 0.03, top, z], 0.005);
  for (const z of [0.34]) for (const s of [-1, 1]) screw(K, [x + s * 0.03, top, z], 0.005);
  brace(K, W, deck, hw);
}

//
export function brace(K, W, deck, hw) {
  const { c, len } = W.brace,
    y0 = -0.1,
    a = c[0] - len / 2,
    b = c[0] + len / 2,
    z = c[2];
  //
  cb(K, 'millW', len + 0.1, 0.014, 0.08, [c[0], y0 - 0.007, z], 0.003);
  cb(K, 'millW', len + 0.1, 0.012, 0.07, [c[0], y0 - 0.054, z], 0.003);
  box(K.g('millS'), len + 0.08, 0.044, 0.03, [c[0], y0 - 0.03, z]);
  for (let i = 0; i <= 6; i++) box(K.g('millW'), 0.01, 0.04, 0.066, [a - 0.04 + (i * (len + 0.08)) / 6, y0 - 0.03, z]);
  for (const s of [-1, 1]) pocket(K, 0.1, 0.04, [c[0] + s * 0.07, y0, z], 'millW', 0.004, 0.007, 'millS');
  for (const [px, s] of [
    [a, 1],
    [b, -1],
  ]) {
    //
    const ph = y0 - 0.06 - deck;
    cb(K, 'millS', 0.04, ph, 0.04, [px, deck + ph / 2, z], 0.005);
    cb(K, 'millS', 0.08, 0.012, 0.08, [px, deck + 0.006, z], 0.003);
    screws4(K, 0.06, 0.06, deck + 0.012, 0.005, [px, z]);
    bar(K.g('millS'), [px, y0 - 0.05, z + 0.02], [px, y0 - 0.2, hw], 0.025, 0.025, X);
    //
    cb(K, 'millT', 0.09, 0.01, 0.07, [px, y0 + 0.005, z], 0.003);
    for (const e of [-1, 1]) screw(K, [px + e * 0.036, y0 + 0.01, z], 0.0045);
    for (const e of [-1, 1])
      k.plate(
        K.g('millK'),
        [
          [-0.028, 0.008],
          [0.028, 0.008],
          [0.024, 0.04],
          [0.012, 0.052],
          [-0.012, 0.052],
          [-0.024, 0.04],
        ],
        [px, y0, z + e * 0.026],
        X,
        Y,
        0.01,
      );
    cb(K, 'millG', 0.034, 0.07, 0.04, [px, y0 + 0.05, z], 0.005);
    rod(K.g('bright'), [px, y0 + 0.032, z - 0.036], [px, y0 + 0.032, z + 0.036], 0.009, 12, true);
    rod(K.g('millT'), [px, y0 + 0.032, z - 0.042], [px, y0 + 0.032, z - 0.034], 0.013, 6, true);
    //
    rod(K.g('bright'), [px + s * 0.012, y0 + 0.07, z - 0.04], [px + s * 0.012, y0 + 0.07, z + 0.03], 0.004, 8, true);
    rod(K.g('pntR'), [px + s * 0.012, y0 + 0.07, z - 0.05], [px + s * 0.012, y0 + 0.07, z - 0.036], 0.008, 10, true);
    if (K.near) {
      K.at(M(T(px + s * 0.012, y0 + 0.058, z - 0.052), RX(PI / 2)), () => torus(K.g('bright'), 0.012, 0.002, 12, 4));
      tube(
        K.g('wire'),
        bezier(
          [px + s * 0.012, y0 + 0.046, z - 0.052],
          [px + s * 0.05, y0 - 0.02, z - 0.07],
          [px + s * 0.08, y0 - 0.03, z - 0.05],
          [px + s * 0.09, y0 - 0.03, z - 0.034],
          8,
        ),
        0.0015,
        4,
      );
    }
  }
  //
  sweep(
    K.g('millG'),
    filletPath(
      [
        [a, y0 + 0.07, z],
        [a, c[1], z],
        [b, c[1], z],
        [b, y0 + 0.07, z],
      ],
      0.04,
      6,
    ),
    Z,
    0.035,
    0.022,
    { sec: flatO },
  );
  for (const px of [a, b])
    sweep(
      K.g('millT'),
      [
        [px, y0 + 0.08, z],
        [px, y0 + 0.1, z],
      ],
      Z,
      0.04,
      0.027,
      { sec: flatO },
    );
}

//
function slot(K, l, w, size, lip, lift = 0) {
  guideRails(K, size, lift, { body: 'millW', rail: 'bright', dark: 'millK', trim: 'millG' });
  box(K.g('millK'), l, 0.012, w, [0, -0.006, 0]);
  const ux = size[2] / 2,
    uz = size[0] / 2;
  //
  const wt0 = lip - 0.015,
    wy = (wt0 - 0.02) / 2,
    whh = wt0 + 0.02;
  for (const s of [-1, 1]) {
    box(K.g('pntD'), 0.02, whh, w + 0.05, [s * (l / 2 + 0.01 + BACK), wy, 0]);
    box(K.g('pntD'), l + 0.05, whh, 0.02, [0, wy, s * (w / 2 + 0.01 + BACK)]);
    //
    const gx = s * (ux + 0.035);
    cb(K, 'millT', 0.025, 0.04, w - 0.02, [gx, lip + 0.015, 0], 0.005);
    flat(K, 'hazF', 0.014, w * 0.5, gx, lip + 0.0358, 0);
    for (const e of lift > 0.01 ? [] : [-1, 1]) {
      const gz = e * size[0] * 0.3,
        px = s * (ux + 0.03);
      //
      k.plate(
        K.g('mill'),
        [
          [-0.01, 0],
          [0.01, 0],
          [0.01, 0.2],
          [0.04, 0.26],
          [0.026, 0.27],
          [-0.01, 0.205],
        ].map(([u, v]) => [px + s * u, lip + 0.03 + v]),
        [0, 0, gz],
        X,
        Y,
        0.045,
      );
      box(K.g('millK'), 0.003, 0.16, 0.025, [px - s * 0.011, lip + 0.13, gz]);
      screw(K, [gx, lip + 0.035, e * (w / 2 - 0.04)], 0.005);
    }
    for (const e of [-1, 1]) {
      const cz = e * (uz + 0.035),
        cx = s * (ux - 0.02);
      cb(K, 'millT', 0.07, lip + 0.1, 0.022, [cx, (lip + 0.1) / 2, cz], 0.005);
      K.at(T(s * (ux - 0.07), 0, e * (uz - 0.07)), () => {
        lathe(
          K.g('mill'),
          [
            [0.032, 0],
            [0.032, 0.004],
            [0.02, 0.005],
            [0.012, 0.001],
          ],
          16,
          { crease: 0.5 },
        );
        disc(K, 'void', 0.013, [0, 0.0015, 0]);
      });
    }
    //
    for (const e of [-1, 1])
      K.at(T(e * 0.14, lip, s * (w / 2 + 0.03)), () => {
        cb(K, 'millK', 0.07, 0.04, 0.04, [0, 0.02, 0], 0.005);
        k.plate(
          K.g('millG'),
          [
            [0.012, 0.03],
            [0.012, 0.1],
            [-0.012, 0.1],
            [-0.016, 0.088],
            [-0.002, 0.084],
            [-0.002, 0.03],
          ].map(([u, v]) => [u * s, v]),
          [0, 0, 0],
          Z,
          Y,
          0.026,
        );
        rod(K.g('bright'), [-0.04, 0.03, 0], [0.04, 0.03, 0], 0.006, 8, true);
      });
  }
  //
  slab(K, 'millS', rr(l * 0.8, size[0] * 0.95, 0.02), -0.002, 0.002, 0.001);
  slab(K, 'millK', rr(l * 0.42, size[0] * 0.58, 0.015), 0, 0.004, 0.001);
  for (let i = 0; i < 4; i++)
    K.at(T(-0.04, 0.004, (i - 1.5) * size[0] * 0.12), () => {
      lathe(
        K.g(i < 2 ? 'brass' : 'bright'),
        [
          [0.03, 0],
          [0.03, 0.003],
          [0.024, 0.004],
          [0.018, 0.002],
        ],
        18,
        { crease: 0.5 },
      );
      disc(K, 'void', 0.019, [0, 0.0025, 0]);
      if (K.near)
        for (let q = 0; q < 7; q++)
          disc(K, 'brass', 0.0025, [q ? Math.cos(q) * 0.011 : 0, 0.003, q ? Math.sin(q) * 0.011 : 0], 6);
    });
  for (let i = 0; i < 2; i++) {
    const z = (i - 0.5) * 0.18;
    cb(K, 'mill', 0.05, 0.003, 0.15, [0.05, 0.005, z], 0.001);
    flat(K, 'void', 0.036, 0.13, 0.05, 0.007, z);
    if (K.near)
      for (let q = 0; q < 12; q++)
        for (const e of [-1, 1])
          box(K.g('brass'), 0.004, 0.002, 0.004, [0.05 + e * 0.008, 0.008, z + (q - 5.5) * 0.01], 8);
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i++) flat(K, 'millD', 0.012, size[0] * 0.6, s * (l * 0.28 + i * 0.03), 0.0026, 0);
  screws4(K, l * 0.36, size[0] * 0.54, 0.004, 0.004);
}

//
/*                                                           */
function avionics(K, w, h, d, m = 'pntW', kind = 0, name = 'PDU') {
  cb(K, m, w, h - 0.012, d, [0, 0.012 + (h - 0.012) / 2, 0], 0.008);
  cb(K, 'millS', w + 0.03, 0.012, d + 0.02, [0, 0.006, 0], 0.003);
  if (K.near)
    for (const s of [-1, 1]) for (const e of [-1, 1]) hexBolt(K, [s * (w / 2 + 0.008), 0.012, e * d * 0.3], 0.0045);
  //
  box(K.g('dark'), w + 0.002, 0.003, d + 0.002, [0, h - 0.03, 0], 12);
  screws4(K, w - 0.03, d - 0.03, h, 0.004);
  if (kind === 0) {
    const n = Math.max(3, Math.floor((w - 0.06) / 0.022));
    for (let i = 0; i < n; i++)
      box(K.g('mill'), 0.005, 0.028, d * 0.7, [-w / 2 + 0.035 + (i * (w - 0.07)) / (n - 1), h + 0.014, 0], 8);
  } else if (kind === 1) {
    grab(K, w * 0.55, 0.05, [0, h, -d * 0.15], 'millG', 0.009);
    card(K, Math.min(0.12, w * 0.4), 0.05, [-w * 0.15, h, d * 0.22]);
    tag(K, name, 0.014, [w * 0.25, h, d * 0.22]);
  } else if (kind === 2) {
    for (let i = 0; i < 3; i++) {
      const p = [(i - 1) * w * 0.28, h, -d * 0.12];
      if (i === 2) capped(K, p, 0.016, 'pntR');
      else conn(K, p, 0.016, 'millK', i ? 'pntY' : 'millB');
    }
    card(K, Math.min(0.1, w * 0.4), 0.035, [0, h, d * 0.3]);
  } else if (kind === 3) H.perfGrille(K, w * 0.7, d * 0.6, [0, h, 0], 'millS');
  else if (kind === 4) {
    for (const s of [-0.28, 0.28]) box(K.g('webG'), 0.03, h - 0.01, d + 0.008, [s * w, h / 2 + 0.008, 0]);
    card(K, Math.min(0.1, w * 0.35), Math.min(0.06, d * 0.4), [0, h, 0]);
  }
}

/*                                                     */
export function gasBottle(K, r, L, y) {
  K.at(T(0, y, 0), () => {
    const sd = K.n(24, 10);
    rev(K.g('carbon'), [...k.domeProf(-L / 2 + r, r, r, -1, 7), ...k.domeProf(L / 2 - r, r, r, 1, 7)], sd, {
      crease: 1.2,
    });
    drum(K.g('pntW'), r * 1.01, -0.06, 0.06, sd, { caps: false });
    drum(K.g('green'), r * 1.012, 0.03, 0.05, sd, { caps: false });
    for (const e of [-1, 1]) {
      drum(K.g('millT'), r * 0.3, (e * L) / 2 - 0.02, (e * L) / 2 + 0.02, 12);
      drum(K.g('brass'), r * 0.22, e > 0 ? L / 2 + 0.02 : -L / 2 - 0.05, e > 0 ? L / 2 + 0.05 : -L / 2 - 0.02, 6);
    }
    for (const s of [-0.27, 0.27]) {
      drum(K.g('mill'), r * 1.05, s * L - 0.018, s * L + 0.018, sd, { caps: false });
      cb(K, 'millT', 0.03, 0.02, 0.03, [s * L, r * 1.05 + 0.006, 0], 0.004);
      rod(K.g('bright'), [s * L, r * 1.05 + 0.01, -0.025], [s * L, r * 1.05 + 0.01, 0.025], 0.004, 6, true);
    }
  });
  for (const s of [-0.27, 0.27]) {
    cb(K, 'millS', 0.04, y - r * 0.5, r * 1.6, [s * L, (y - r * 0.5) / 2, 0], 0.005);
    cb(K, 'millS', 0.07, 0.01, r * 2, [s * L, 0.005, 0], 0.003);
  }
}

/*                                */
export function solenoid(K, c, i) {
  K.at(T(...c), () => {
    cb(K, 'mill', 0.06, 0.04, 0.06, [0, 0.02, 0], 0.005);
    cyl(K.g('brass'), 0.022, 0.04, 0.055, 6, { capBot: false });
    lathe(
      K.g(i === 1 ? 'millB' : 'millK'),
      [
        [0.024, 0.055],
        [0.024, 0.11],
        [0.02, 0.116],
        [0, 0.116],
      ],
      16,
      { crease: 0.5 },
    );
    cyl(K.g('pntW'), 0.0245, 0.075, 0.09, 16, { caps: false });
    screws4(K, 0.046, 0.046, 0.04, 0.003);
    cb(K, 'millD', 0.02, 0.02, 0.02, [0.03, 0.1, 0], 0.003);
  });
}

/*                                                                                        */
const wall = (K, c, n, fn) => face(K, c, n, fn);
/*                                                                   */
export const BACK = 0.004;

export function bayInside(K, L, W, ownBattery = true, split = false) {
  K.split = split;
  const S = W.S,
    o = S.o,
    D = o.depth,
    hl = o.len / 2,
    hw = o.w / 2,
    R = PR.HULL.r;
  const sl = S.clear[2],
    sw = S.clear[0],
    deck = -D + 0.03,
    lip = deck - S.floor;
  const sx0 = S.cx - sl / 2,
    sx1 = S.cx + sl / 2,
    sz = sw / 2,
    U = W.unit,
    ul = S.size[2] / 2 + 0.04,
    u0 = U.cx - ul;
  K.fill = 0.05;
  const yb = -D;
  const slabB = (m, x0, x1, z0, z1, y, t) => box(K.g(m), x1 - x0, t, z1 - z0, [(x0 + x1) / 2, y, (z0 + z1) / 2]);
  for (const [m, e, y, t] of [
    ['pntD', 0.05, yb - 0.02, 0.04],
    ['millS', -0.05, yb + 0.015, 0.03],
  ]) {
    const X0 = -hl - e,
      X1 = hl + e,
      Z1 = hw + e;
    slabB(m, X0, u0, -Z1, Z1, y, t);
    slabB(m, sx1, X1, -Z1, Z1, y, t);
    slabB(m, u0, sx1, -Z1, -sz, y, t);
    slabB(m, u0, sx1, sz, Z1, y, t);
  }
  const sag = (z) => R - Math.sqrt(R * R - z * z),
    wt = -sag(hw + 0.05) - 0.03;
  //
  //
  const wl = hl + BACK,
    ww = hw + BACK;
  for (const s of [-1, 1]) {
    zone(K, s > 0);
    box(K.g('pntD'), 0.04, D + wt, o.w + 0.1, [s * (wl + 0.02), (yb + wt) / 2, 0]);
    box(K.g('pntD'), o.len + 0.1, D + wt, 0.04, [0, (yb + wt) / 2, s * (ww + 0.02)]);
    box(K.g('pntD'), 0.04, -wt, 0.8, [s * (wl + 0.02), wt / 2 - 0.025, 0]);
  }
  zone(K, 0);
  //
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    const A = [a * hl, 0, b * (hw - 0.14)],
      B = [a * (hl - 0.14), 0, b * hw];
    zone(K, a > 0 || b > 0);
    const za = b * (hw - 0.14 + BACK * 0.4142),
      xb = a * (hl - 0.14 + BACK * 0.4142);
    quadN(K.g('pntD'), [a * wl, yb, za], [xb, yb, b * ww], [xb, wt, b * ww], [a * wl, wt, za], [-a, 0, -b]);
    wall(K, [(A[0] + B[0]) / 2, deck, (A[2] + B[2]) / 2], norm([-a, 0, -b]), () => {
      blanket(K, 0.17, 0.3, [0, 0, -0.19], 'qltG', { t: 0.015, cell: 0.15, edge: 'fabK', seed: a * 3 + b });
    });
  }
  //
  const wh = wt - deck; //
  const lining = (len, n, kinds, seed) => {
    const p = len / n;
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + i * p;
      cb(K, 'millS', 0.03, 0.022 + BACK, wh, [x, 0.011 - BACK / 2, -wh / 2], 0.004);
      if (K.near) for (const v of [0.06, 0.18, 0.3]) screw(K, [x, 0.022, -v], 0.0045);
    }
    cb(K, 'millS', len, 0.016 + BACK, 0.025, [0, 0.008 - BACK / 2, -0.0125], 0.003);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * p,
        kd = kinds[i % kinds.length],
        cw = p - 0.05;
      if (kd === 0)
        blanket(K, cw, wh - 0.06, [x, -0.002, -wh / 2 - 0.015], 'qltG', {
          t: 0.018,
          cell: 0.16,
          edge: 'fabK',
          seed: seed + i,
        });
      else if (kd === 1)
        blanket(K, cw, wh - 0.06, [x, -0.002, -wh / 2 - 0.015], 'silver', {
          t: 0.016,
          cell: 0.16,
          edge: 'kapton',
          seed: seed + i,
        });
      else if (kd === 2) {
        const t = panel(K, cw, wh - 0.07, [x, 0, -wh / 2 - 0.015], 'pntG', { t: 0.008, fast: dzus, r: 0.007 });
        card(K, Math.min(0.12, cw * 0.5), 0.07, [x - cw * 0.15, t, -wh * 0.55], 'cardY');
        tag(K, 'BAY 2', 0.016, [x + cw * 0.1, t, -wh * 0.3]);
      } else {
        for (const v of [0.3, 0.68]) pocket(K, cw - 0.03, wh * 0.26, [x, 0, -wh * v], 'millS', 0.012, 0.012, 'pntD');
      }
    }
  };
  //
  wall(K, [0, deck, hw], [0, 0, -1], () => lining(2 * hl - 0.3, 5, [2, 0, 3, 0, 1], 1));
  zone(K, 0);
  wall(K, [0, deck, -hw], [0, 0, 1], () => lining(2 * hl - 0.3, 5, [0, 2, 3, 1, 0], 7));
  zone(K, 1);
  wall(K, [hl, deck, 0], [-1, 0, 0], () => lining(2 * hw - 0.3, 4, [0, 3, 3, 2], 13));
  zone(K, 0);
  wall(K, [-hl, deck, 0], [1, 0, 0], () => lining(2 * hw - 0.3, 4, [1, 0, 0, 1], 19));
  K.at(T(S.cx, S.floor, S.cz), () => slot(K, sl, sw, S.size, lip, S.lift));
  //
  {
    const l = sx0 - u0,
      cx = (u0 + sx0) / 2;
    box(K.g('millK'), l, 0.012, sw, [cx, S.floor - 0.006, 0]);
    const wy = S.floor + (lip - 0.035) / 2,
      whh = lip + 0.005;
    box(K.g('pntD'), 0.02, whh, sw + 0.05, [u0 - 0.01 - BACK, wy, 0]);
    for (const s of [-1, 1]) {
      box(K.g('pntD'), l + 0.01, whh, 0.02, [cx, wy, s * (sz + 0.01 + BACK)]);
      for (const e of [-1, 1])
        cb(
          K,
          'millT',
          0.06,
          0.16,
          0.03,
          [U.cx + e * (S.size[2] / 2 - 0.03), S.floor + 0.08, s * (S.size[0] / 2 + 0.03)],
          0.005,
        );
    }
    if (ownBattery) K.at(M(T(U.cx, U.cy, U.cz), RY(-PI / 2)), () => ownUnit(K, S.size));
  }
  workBeam(K, W, deck, hw);
  K.at(T(0, deck, 0), () => {
    const xe = u0 - 0.04;
    //
    if (K.near) {
      for (const s of [-1, 1]) {
        cb(K, 'mill', sx1 - u0, 0.006, 0.025, [(u0 + sx1) / 2, 0.003, s * (sz + 0.014)], 0.002);
        screwRow(K, [u0 + 0.04, 0.006, s * (sz + 0.014)], [sx1 - 0.04, 0.006, s * (sz + 0.014)], 10, 0.004);
      }
      cb(K, 'mill', 0.025, 0.006, sw, [sx1 + 0.014, 0.003, 0], 0.002);
      screwRow(K, [sx1 + 0.014, 0.006, -sz + 0.04], [sx1 + 0.014, 0.006, sz - 0.04], 8, 0.004);
    }
    //
    [
      ['pntW', 0, 0.34, 0.24, ''],
      ['pntG', 3, 0.32, 0.2, ''],
      ['pntW', 1, 0.32, 0.2, 'CDH'],
    ].reduce((z, [m, kd, w, h, nm]) => {
      K.at(M(T(-0.71, 0, z + w / 2), RY(PI / 2)), () => avionics(K, w, h, 0.24, m, kd, nm));
      return z + w + 0.06;
    }, -0.55);
    const xm = (xe - 0.57) / 2,
      wm = Math.max(0.08, xe + 0.57);
    K.at(M(T(xm, 0, 0.05), RY(PI / 2)), () => avionics(K, 0.6, 0.3, wm, 'qltW', 4));
    //
    zone(K, 1);
    K.at(T(-0.22, 0, 0.595), () => gasBottle(K, 0.075, 0.52, 0.11));
    K.at(T(S.cx + 0.02, 0, 0.625), () => {
      cb(K, 'mill', 0.46, 0.07, 0.09, [0, 0.035, 0], 0.006);
      for (let i = 0; i < 3; i++) solenoid(K, [-0.15 + i * 0.15, 0.07, 0], i);
      for (let i = 0; i < 3; i++)
        tube(
          K.g('cable'),
          spline(
            [
              [-0.11 + i * 0.15, 0.17, 0],
              [-0.07 + i * 0.15, 0.2, 0.02],
              [-0.06 + i * 0.15, 0.3, 0.04],
              [-0.02 + i * 0.15, 0.35, 0.04],
            ],
            4,
          ),
          0.005,
          5,
        );
      face(K, [0, 0.035, -0.045], [0, 0, -1], () => {
        tag(K, 'N2', 0.014, [0.08, 0, 0]);
        card(K, 0.07, 0.035, [-0.08, 0, 0]);
      });
    });
    pipe(
      K.g('pipe'),
      [
        [0.08, 0.11, 0.595],
        [0.14, 0.11, 0.6],
        [0.16, 0.04, 0.625],
        [S.cx - 0.2, 0.04, 0.625],
      ],
      0.01,
      8,
      0.03,
    );
    pipe(
      K.g('pipe'),
      [
        [0.08, 0.11, 0.595],
        [0.12, 0.2, 0.66],
        [0.2, 0.27, 0.665],
        [0.85, 0.27, 0.665],
      ],
      0.008,
      8,
      0.04,
    );
    for (const x of [0.1, 0.27])
      collar(K.g('brass'), [x, x < 0.2 ? 0.11 : 0.04, x < 0.2 ? 0.596 : 0.625], X, 0.016, 0.02, 6);
    if (K.near)
      for (const x of [0.35, 0.7]) wall(K, [x, 0.27, hw], [0, 0, -1], () => clampP(K, [0, 0.035, 0], X, 0.008));
    zone(K, 0);
    //
    K.at(T(-0.36, 0, -0.595), () => avionics(K, 0.28, 0.22, 0.13, 'foil', 4));
    K.at(T(-0.04, 0, -0.595), () => avionics(K, 0.24, 0.18, 0.13, 'pntW', 2));
    K.at(T(S.cx, 0, -0.615), () => {
      cb(K, 'millS', 0.48, 0.14, 0.1, [0, 0.07, 0], 0.006);
      for (let i = 0; i < 4; i++) {
        const p = [-0.17 + i * 0.1, 0.14, 0];
        if (i === 3) {
          capped(K, p, 0.017, 'pntR');
          continue;
        }
        const q = conn(K, p, 0.017, 'millK', ['pntY', 'millB', 'pntW'][i]);
        bundle(K, [q, [q[0], q[1] + 0.05, -0.005], [q[0] + 0.05, 0.3, -0.03], [q[0] + 0.14, 0.325, -0.035]], {
          n: 3,
          r: 0.006,
          every: 0.08,
          cols: [
            ['cableW', 'cable', 'cableW'],
            ['cable', 'cableO', 'cable'],
            ['cableW', 'cableB', 'cableW'],
          ][i],
        });
      }
      lampDot(K, [0.205, 0.14, 0.02], 'ledG', 0.006);
      face(K, [0, 0.07, 0.05], Z, () => {
        panel(K, 0.4, 0.1, [0, 0, 0], 'pntG', { t: 0.005, r: 0.004 });
        tag(K, 'J1-J4', 0.014, [-0.1, 0.005, 0]);
        card(K, 0.1, 0.05, [0.08, 0.005, 0], 'cardY');
      });
    });
    for (const i of [0, 1]) {
      const x = -0.04 + (i - 1) * 0.24 * 0.28;
      tube(
        K.g(i ? 'cable' : 'cableW'),
        spline(
          [
            [x, 0.225, -0.61],
            [x, 0.28, -0.62],
            [x + 0.06, 0.325, -0.65],
            [x + 0.14, 0.33, -0.65],
          ],
          4,
        ),
        0.009,
        6,
      );
    }
    //
    for (const m of ['pipe', 'braid']) {
      const y = m === 'pipe' ? 0.05 : 0.1;
      pipe(
        K.g(m),
        [
          [-0.58, y, -0.4],
          [xe, y, -0.4],
          [xe, y, 0.42],
          [-0.5, y, 0.5],
        ],
        0.013,
        8,
        0.04,
      );
    }
    for (const z of [-0.3, 0.0, 0.3]) {
      cb(K, 'millK', 0.045, 0.13, 0.025, [xe, 0.065, z], 0.004);
      screw(K, [xe, 0.13, z], 0.005);
    }
    //
    const C1 = ['cableW', 'cable', 'cableW', 'cableO', 'cableW', 'cable'];
    const run = (pts, n, r, cols) => bundle(K, pts, { n, r, cols, every: 0.14, seg: 4, tie: 'webC' });
    const R1 = [
      [-0.86, 0.3, -0.6],
      [-0.75, 0.325, -0.65],
      [-0.3, 0.33, -0.655],
      [0.2, 0.322, -0.655],
      [0.7, 0.33, -0.65],
      [0.85, 0.33, -0.56],
      [0.868, 0.33, -0.3],
      [0.868, 0.325, 0.3],
      [0.85, 0.35, 0.56],
      [0.72, 0.355, 0.665],
    ];
    if (split) {
      run(R1.slice(0, 5), 6, 0.008, C1);
      zone(K, 1);
      run(R1.slice(4), 6, 0.008, C1);
    } else run(R1, 6, 0.008, C1);
    run(
      [
        [0.74, 0.355, 0.665],
        [0.3, 0.35, 0.668],
        [-0.3, 0.355, 0.668],
        [-0.75, 0.35, 0.66],
        [-0.86, 0.32, 0.6],
      ],
      4,
      0.008,
      ['cable', 'cableW', 'cableB', 'cableW'],
    );
    //
    run(
      [
        [0.872, 0.27, -0.5],
        [0.875, 0.265, 0],
        [0.872, 0.27, 0.5],
      ],
      3,
      0.006,
      ['cableW', 'cableW', 'cableO'],
    );
    const clampAt = (c, n, d, off, r) => wall(K, c, n, () => clampP(K, [0, off, 0], d, r));
    zone(K, 0);
    for (const x of [-0.6, -0.2, 0.42, 0.68]) clampAt([x, 0.327, -hw], Z, X, 0.047, 0.02);
    zone(K, 1);
    for (const x of [-0.6, -0.1, 0.5]) clampAt([x, 0.353, hw], [0, 0, -1], X, 0.033, 0.016);
    for (const z of [-0.25, 0.25]) {
      clampAt([hl, 0.328, z], [-1, 0, 0], X, 0.032, 0.02);
      clampAt([hl, 0.267, z + 0.1], [-1, 0, 0], X, 0.026, 0.012);
    }
    zone(K, 0);
    //
    for (const s of [-1, 1])
      wall(K, [-hl, 0.31, s * 0.5], X, () => {
        cb(K, 'millK', 0.12, 0.05, 0.08, [0, 0.025, 0], 0.006);
        screws4(K, 0.1, 0.06, 0.05, 0.004);
      });
    for (const s of [-1, 1])
      tube(
        K.g('cable'),
        spline(
          [
            [-0.86, 0.31, s * 0.6],
            [-0.87, 0.31, s * 0.56],
            [-0.87, 0.31, s * 0.5],
          ],
          3,
        ),
        0.02,
        8,
      );
  });
  //
  cb(K, 'millK', 1.24, 0.03, 0.04, [0, -0.115, -hw + 0.03], 0.005);
  box(K.g('lampC'), 1.18, 0.006, 0.024, [0, -0.132, -hw + 0.03]);
  K.fill = 0;
  K.split = false;
}
