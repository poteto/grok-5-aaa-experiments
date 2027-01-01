//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  reject,
  QI,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qfromto,
  qbasis,
  qaim,
  qx,
  qy,
  qz,
  qeuler,
  xf,
  noise3,
  rng,
  D2R,
} from './math.js';
import { Kit, spline, curve, spow } from './mesh.js';
import { Soft, setF, hingeChain, chainAt, rootBend, rootAt } from './soft.js';
import { DIM, solve, neutral } from './rig.js';
import { FINISHES, fin } from './surf.js';
import { addGlove } from './glove.js';

const WHITE = [0.76, 0.75, 0.72];
const TAU = Math.PI * 2;
const has = (o, k) => !o.skip?.includes(k);

//
function bearing(K, r, w, f = 'alu', seg = 40) {
  //
  const h = w / 2,
    t = Math.min(0.008, w * 0.3);
  K.lathe(
    f,
    [
      [r - 0.012, -h, 0.6],
      [r - 0.002, -h],
      [r, -h + 0.002],
      [r, -h * 0.25],
      [r - 0.003, -h * 0.12, 0.5],
      [r - 0.003, h * 0.12, 0.5],
      [r, h * 0.25],
      [r, h - 0.002],
      [r - 0.002, h],
      [r - 0.012, h, 0.6],
    ],
    seg,
  );
}

function torso(K, o) {
  //
  const S = [
    { y: 0.125, rx: 0.185, rz: 0.15, z: 0.0, e: 0.9, ao: 0.7 },
    { y: 0.16, rx: 0.2, rz: 0.162, z: 0.005, e: 0.88, ao: 1 },
    { y: 0.24, rx: 0.212, rz: 0.172, z: 0.01, e: 0.85, ao: 1 },
    { y: 0.33, rx: 0.222, rz: 0.178, z: 0.012, e: 0.82, ao: 1 },
    { y: 0.41, rx: 0.225, rz: 0.172, z: 0.01, e: 0.8, ao: 1 },
    { y: 0.47, rx: 0.222, rz: 0.158, z: 0.008, e: 0.8, ao: 1 },
    { y: 0.515, rx: 0.205, rz: 0.145, z: 0.012, e: 0.85, ao: 1 },
    { y: 0.55, rx: 0.165, rz: 0.135, z: 0.02, e: 0.95, ao: 0.9 },
    { y: 0.575, rx: 0.135, rz: 0.128, z: 0.03, e: 1, ao: 0.7 },
  ];
  K.loft('torso', S, 56, {
    sub: K.n(40, 16),
    circ: 1.2,
    warp: (p, a, s) => {
      const n = noise3(p[0] * 9, p[1] * 16, p[2] * 9) * 0.002;
      const d = norm([p[0], 0, p[2] - s.z]);
      const back = smooth(-0.08, -0.16, p[2]);
      return { p: mad(p, d, n), ao: s.ao * (1 - 0.4 * back) };
    },
  });
  // body seal closure and waist bearing
  if (has(o, 'waistBearing'))
    K.at(
      [0, 0.125, 0],
      QI,
      () => {
        K.lathe(
          'alu',
          [
            [0.17, -0.012, 0.6],
            [0.196, -0.012],
            [0.2, -0.008],
            [0.2, -0.002],
            [0.196, 0, 0.5],
            [0.2, 0.002],
            [0.2, 0.012],
            [0.196, 0.016],
            [0.17, 0.016, 0.6],
          ],
          48,
        );
      },
      [1, 1, 0.81],
    );
  //
  for (const sg of [1, -1]) {
    const sh = [DIM.shoulder[0] * sg, DIM.shoulder[1], DIM.shoulder[2]],
      ax = norm([sg, -0.25, 0.1]);
    K.at(mad(sh, ax, -0.035), qfromto([0, 1, 0], ax), () => {
      K.lathe(
        'cloth',
        [
          [0.13, -0.07],
          [0.126, -0.03],
          [0.118, 0.0],
          [0.11, 0.012, 0.7],
        ],
        36,
        { soft: true },
      );
      if (has(o, sg > 0 ? 'shoulderL' : 'shoulderR')) K.at([0, 0.012, 0], () => bearing(K, 0.112, 0.016));
    });
  }
  //
  if (has(o, 'neckRing'))
    K.at(DIM.neck, qx(8), () => {
      K.lathe(
        'alu',
        [
          [0.12, -0.01, 0.6],
          [0.142, -0.01],
          [0.146, -0.005],
          [0.146, 0.012],
          [0.142, 0.016],
          [0.12, 0.016, 0.6],
        ],
        48,
      );
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        K.box(
          'darkMetal',
          [Math.sin(a) * 0.147, 0.003, Math.cos(a) * 0.147],
          [0.006, 0.004, 0.002],
          0.001,
          qy(a / D2R),
          { k: 1 },
        );
      }
    });
  //
  K.at([-0.125, 0.455, 0.135], qfromto([0, 1, 0], norm([-0.35, 0.35, 1])), () => {
    K.lathe(
      'cloth',
      [
        [0.045, -0.02],
        [0.04, 0.0],
        [0.03, 0.008],
      ],
      24,
      { soft: true },
    );
    K.lathe(
      'alu',
      [
        [0.03, 0.0],
        [0.03, 0.012],
        [0.026, 0.015],
        [0.022, 0.015],
      ],
      24,
    );
    K.lathe(
      'black',
      [
        [0.022, 0.012],
        [0.022, 0.022],
        [0.018, 0.026],
        [0, 0.026],
      ],
      20,
    );
    K.box('darkMetal', [0, 0.028, 0], [0.016, 0.004, 0.004], 0.002);
  });
  //
  if (has(o, 'workstation'))
    for (const sg of [1, -1]) K.box('alu', [sg * 0.15, 0.2, 0.125], [0.02, 0.025, 0.015], 0.004, qy(sg * 40));
}

function helmet(K, o) {
  const C = DIM.head;
  K.at(C, () => {
    const R = [0.14, 0.165, 0.165];
    const sph = (az, el, k = 1) => [
      Math.sin(az) * Math.cos(el) * R[0] * k,
      Math.sin(el) * R[1] * k,
      Math.cos(az) * Math.cos(el) * R[2] * k,
    ];
    //
    K.grid(
      'visor',
      K.n(56, 20),
      K.n(36, 14),
      (u, v) => {
        const az = (u - 0.5) * 3.4,
          el = lerp(-1.25, 1.05, v);
        return { p: sph(az, el), uv: [az * 0.15, el * 0.15] };
      },
      { out: [0, 0, 0] },
    );
    //
    K.grid('black', 16, 10, (u, v) => sph(u * TAU, lerp(-1.57, 1.57, v), 0.97), { wrap: true, out: [0, 0, 0] });
    //
    const edge = (a) => {
      //
      const cx = Math.cos(a),
        cy = Math.sin(a);
      const az = 1.12 * spow(cx, 0.85),
        el = -0.14 + (cy > 0 ? 0.74 : 0.86) * spow(cy, 0.9);
      return [az, el];
    };
    //
    const shellP = (a, t, k = 1.07) => {
      const [az, el] = edge(a);
      const d0 = norm([Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]);
      const back = norm([0, 0.25, -1]);
      const ang = Math.acos(clamp(dot(d0, back), -1, 1)),
        ax = norm(cross(d0, back));
      const d = qrot(qaxis(ax, ang * t), d0);
      const kk = k + 0.05 * Math.sin(t * Math.PI) + 0.03 * smooth(0, 1, d[1]);
      return [d[0] * R[0] * kk, d[1] * R[1] * kk, d[2] * R[2] * kk];
    };
    K.grid(
      'cover',
      K.n(64, 24),
      K.n(24, 10),
      (u, v) => {
        const a = u * TAU,
          t = v * 0.999;
        let p = shellP(a, t);
        const n = noise3(p[0] * 18, p[1] * 18, p[2] * 18) * 0.0025 * smooth(0.05, 0.3, v);
        p = mad(p, norm(p), n);
        return { p, uv: [u * 0.9, v * 0.3], ao: lerp(0.85, 1, smooth(0, 0.1, v)) };
      },
      { wrap: true, out: [0, 0, 0] },
    );
    //
    K.grid(
      'shell',
      K.n(64, 24),
      4,
      (u, v) => {
        const a = u * TAU,
          [az, el] = edge(a);
        const p0 = sph(az, el, 0.995),
          p1 = shellP(a, 0.0);
        const bulge = Math.sin(v * Math.PI) * 0.006;
        return { p: mad(mix(p0, p1, v), [0, 0, 1], bulge), ao: lerp(0.5, 1, v) };
      },
      { wrap: true, out: [0, 0, -0.1] },
    );
    //
    for (const sg of [1, -1]) {
      const pts = [];
      for (let i = 0; i <= 16; i++) pts.push(sph(sg * 1.3, lerp(-0.75, 0.75, i / 16), 1.1));
      K.sweep('shellGrey', pts, 0.007, { seg: 8 });
      K.at(sph(sg * 1.45, -0.15, 1.1), qfromto([0, 1, 0], [sg, 0, 0]), () =>
        K.lathe(
          'shell',
          [
            [0.03, -0.01],
            [0.03, 0.008],
            [0.024, 0.014],
            [0, 0.014],
          ],
          20,
        ),
      );
    }
    //
    K.box('shellGrey', sph(0, 0.64, 1.1), [0.018, 0.008, 0.01], 0.003, qx(-35));
    //
    K.at(sph(1.5, -0.55, 1.08), qfromto([0, 1, 0], norm([1, -0.4, 0.1])), () =>
      K.lathe(
        'darkMetal',
        [
          [0.014, -0.01],
          [0.014, 0.012],
          [0.01, 0.016],
          [0, 0.016],
        ],
        14,
      ),
    );
    //
    K.grid(
      'cloth',
      K.n(40, 16),
      6,
      (u, v) => {
        const a = u * TAU,
          r = lerp(0.138, 0.128, v),
          y = lerp(-0.135, -0.07, v);
        return {
          p: [Math.sin(a) * r * lerp(1, 0.98, v), y, Math.cos(a) * r * lerp(1, 1.08, v) - 0.02 * (1 - v)],
          ao: 0.75,
          uv: [u * 0.85, v * 0.07],
        };
      },
      { wrap: true, axis: true },
    );
    //
    K.grid(
      'shell',
      K.n(24, 10),
      8,
      (u, v, i, j) => {
        const az = (u - 0.5) * 2.3;
        const sec = [
          [0.62, 1.1],
          [0.64, 1.2],
          [0.7, 1.24],
          [0.95, 1.24],
          [1.15, 1.22],
          [1.25, 1.18],
          [1.28, 1.1],
          [1.0, 1.08],
          [0.62, 1.1],
        ][j];
        const taper = 1 - 0.5 * smooth(0.7, 1.15, Math.abs(az));
        return sph(az, sec[0], 1.1 + (sec[1] - 1.1) * taper);
      },
      { out: [0, 0.1, 0.02] },
    );
    K.box('lens', sph(0.55, 0.8, 1.235), [0.014, 0.012, 0.004], 0.002, qmul(qy(31), qx(-30)));
    K.box('led', sph(-0.6, 0.8, 1.24), [0.003, 0.003, 0.003], 0.001);
    //
    for (const sg of [1, -1])
      K.at([sg * 0.178, 0.075, 0.0], qy(sg * 6), () => {
        K.box('cloth', [0, 0, -0.03], [0.036, 0.062, 0.06], 0.016);
        K.box('shell', [0, -0.004, 0.03], [0.033, 0.056, 0.012], 0.008);
        K.box('shellGrey', [0, -0.012, 0.041], [0.026, 0.04, 0.004], 0.003);
        for (const y of [0.006, -0.03])
          K.at([0, y, 0.043], qx(90), () => {
            K.lathe(
              'alu',
              [
                [0.017, 0],
                [0.017, 0.004],
                [0.014, 0.005],
                [0.013, 0.002],
              ],
              20,
            );
            K.lathe(
              'lamp',
              [
                [0.0135, 0.002],
                [0.008, 0.004],
                [0, 0.0045],
              ],
              20,
            );
          });
        K.box('lens', [0, 0.038, 0.042], [0.01, 0.007, 0.003], 0.002);
        K.box('alu', [-sg * 0.04, 0, -0.02], [0.015, 0.012, 0.02], 0.004);
        K.rod('darkMetal', [0, -0.06, -0.05], [0, -0.075, -0.05], 0.006, 8);
      });
  });
}

function pack(K, o) {
  //
  const z = -0.275;
  const puff =
    (amt, f = 10) =>
    (p, d) =>
      mad(p, d, noise3(p[0] * f, p[1] * f * 1.3, p[2] * f) * amt + 0);
  if (has(o, 'backpack')) {
    K.box('packc', [0, 0.5, z], [0.285, 0.4, 0.105], 0.06, QI, { k: 4, m: K.n(14, 4), warp: puff(0.003) });
    //
    K.box('packc', [0, 0.17, z - 0.004], [0.29, 0.085, 0.11], 0.04, QI, { k: 3, m: K.n(8, 2), warp: puff(0.004) });
    //
    for (let i = 0; i < 6; i++)
      K.box('cloth', [-0.125 + i * 0.05, 0.885, z - 0.01], [0.026, 0.03, 0.085], 0.022, QI, { k: 3 });
    //
    for (const sg of [1, -1]) {
      K.at([sg * 0.283, 0.7, z], qfromto([0, 1, 0], [sg, 0, 0]), () => {
        K.lathe(
          'alu',
          [
            [0.036, -0.01],
            [0.036, 0.008],
            [0.031, 0.01],
            [0.028, 0.004],
          ],
          28,
        );
        K.lathe(
          'black',
          [
            [0.029, 0.005],
            [0, 0.005],
          ],
          28,
        );
      });
      if (o.stripes) K.box('red', [sg * 0.284, 0.78, z], [0.006, 0.012, 0.085], 0.004);
      for (const y of [0.36, 0.56]) K.box('darkMetal', [sg * 0.286, y, z - 0.06], [0.006, 0.03, 0.018], 0.003);
      //
      K.box('cloth', [sg * 0.1, 0.36, -0.16], [0.08, 0.16, 0.04], 0.02);
    }
    //
    K.decal('flag', [0.02, 0.74, z - 0.112], 0.14, 0.08, qy(180));
    K.disc('patch2', [-0.02, 0.52, z - 0.113], 0.06, qy(180));
    K.box('web', [-0.16, 0.5, z - 0.107], [0.008, 0.3, 0.004], 0.003);
    K.box('cover2', [0, 0.3, z - 0.104], [0.2, 0.05, 0.012], 0.01);
    if (o.stripes) for (const sg of [1, -1]) K.box('red', [sg * 0.22, 0.66, z - 0.106], [0.04, 0.012, 0.006], 0.004);
    //
    for (const x of [0.2]) K.box('velcro', [x, 0.45, z - 0.107], [0.015, 0.12, 0.004], 0.003);
  }
  // SAFER rescue pack: base and two towers
  if (!has(o, 'safer')) return;
  const sz = z - 0.005;
  K.box('cream', [0, 0.045, sz], [0.335, 0.05, 0.125], 0.02);
  K.box('shellGrey', [0, -0.006, sz], [0.2, 0.004, 0.07], 0.003);
  for (const sg of [1, -1]) {
    const x = sg * 0.318;
    K.box('cream', [x, 0.3, sz - 0.01], [0.03, 0.27, 0.075], 0.015);
    K.box('cream', [x - sg * 0.005, 0.585, sz + 0.02], [0.036, 0.04, 0.06], 0.015);
    K.box('cream', [x, 0.07, sz], [0.04, 0.065, 0.13], 0.018);
    const noz = (p, d) =>
      K.at(p, qfromto([0, 1, 0], d), () => {
        K.lathe(
          'shellGrey',
          [
            [0.014, -0.004],
            [0.014, 0.002],
            [0.01, 0.003],
            [0.009, 0],
          ],
          14,
        );
        K.lathe(
          'black',
          [
            [0.0095, 0.0015],
            [0, 0.0015],
          ],
          14,
        );
      });
    noz([x - sg * 0.005, 0.585, sz + 0.08], [0, 0, 1]);
    noz([x + sg * 0.031, 0.585, sz + 0.02], [sg, 0, 0]);
    noz([x, 0.625, sz + 0.02], [0, 1, 0]);
    noz([x + sg * 0.04, 0.06, sz - 0.06], [sg, 0, 0]);
    noz([x + sg * 0.04, 0.09, sz - 0.06], [sg, 0, 0]);
    noz([x, 0.07, sz - 0.13], [0, 0, -1]);
    noz([x, 0.07, sz + 0.13], [0, 0, 1]);
    noz([x, 0.005, sz], [0, -1, 0]);
    K.decal(o.num || 'num', [x + sg * 0.031, 0.42, sz - 0.01], 0.09, 0.09, qmul(qy(sg * 90), qz(sg * 90)));
    K.decal('label', [x + sg * 0.031, 0.25, sz - 0.01], 0.1, 0.04, qmul(qy(sg * 90), qz(sg * 90)));
  }
}

function chestPack(K, o) {
  //
  if (has(o, 'dcm')) {
    K.at([0, 0.345, 0.235], qx(-12), () => {
      K.box('cover', [0, 0, 0], [0.15, 0.085, 0.065], 0.018, QI, {
        m: 4,
        warp: (p, d) => mad(p, d, noise3(p[0] * 25, p[1] * 25, p[2] * 25) * 0.002),
      });
      K.box('web', [0.0, 0, 0.066], [0.012, 0.08, 0.003], 0.002);
      K.disc('patch2', [-0.075, -0.01, 0.069], 0.035);
      K.box('velcro', [0.075, 0.0, 0.066], [0.05, 0.06, 0.003], 0.002);
      for (let i = 0; i < 3; i++) K.box('web', [0.045 + i * 0.03, 0, 0.07], [0.008, 0.05, 0.002], 0.001);
      //
      K.box('alu', [0, 0.086, 0], [0.135, 0.006, 0.052], 0.004);
      K.decal('panel', [0, 0.0925, 0], 0.26, 0.095, qmul(qx(-90), qz(180)));
      K.box('black', [-0.06, 0.094, 0.0], [0.05, 0.004, 0.022], 0.002);
      K.decal('display', [-0.06, 0.0985, 0], 0.09, 0.036, qmul(qx(-90), qz(180)));
      for (let i = 0; i < 4; i++) {
        const x = 0.02 + i * 0.03;
        K.rod('steel', [x, 0.09, 0.02], [x, 0.112, 0.026], 0.004, 8);
        for (const d of [-0.011, 0.011])
          K.box('alu', [x + d, 0.102, 0.02], [0.0015, 0.012, 0.012], 0.001, QI, { k: 1 });
      }
      for (let i = 0; i < 3; i++)
        K.at([0.03 + i * 0.04, 0.09, -0.025], () =>
          K.lathe(
            i === 1 ? 'redMetal' : 'darkMetal',
            [
              [0.012, 0],
              [0.012, 0.014],
              [0.01, 0.017],
              [0, 0.017],
            ],
            16,
          ),
        );
      //
      K.at([-0.15, 0, 0], qz(90), () => {
        K.lathe(
          'alu',
          [
            [0.035, 0],
            [0.035, 0.015],
            [0.03, 0.02],
            [0, 0.02],
          ],
          24,
        );
        K.box('darkMetal', [0, 0.03, 0], [0.04, 0.008, 0.01], 0.004);
      });
      //
      K.at([0.15, 0.02, 0], qz(-90), () =>
        K.lathe(
          'darkMetal',
          [
            [0.022, 0],
            [0.022, 0.02],
            [0.018, 0.024],
            [0, 0.024],
          ],
          18,
        ),
      );
    });
    //
    K.at([-0.07, 0.225, 0.185], qx(90), () => {
      K.lathe(
        'alu',
        [
          [0.03, -0.02],
          [0.03, 0.02],
          [0.026, 0.025],
          [0, 0.025],
        ],
        20,
      );
      K.lathe(
        'blue',
        [
          [0.032, 0.005],
          [0.032, 0.015],
        ],
        20,
      );
    });
  }
  //
  if (o.tools !== false && has(o, 'workstation'))
    K.at([0, 0.2, 0.215], () => {
      K.box('alu', [0, 0, 0], [0.16, 0.012, 0.012], 0.004);
      for (const sg of [1, -1]) {
        K.rod('alu', [sg * 0.15, 0, 0], [sg * 0.15, 0, -0.09], 0.009, 10);
        K.box('steel', [sg * 0.1, 0, 0.005], [0.022, 0.02, 0.018], 0.004);
        K.rod('darkMetal', [sg * 0.1, -0.02, 0.01], [sg * 0.1, -0.045, 0.01], 0.008, 10);
      }
      //
      for (const x of [-0.05, 0.06]) {
        K.at([x, -0.05, 0.02], qx(90), () =>
          K.lathe(
            'darkMetal',
            [
              [0, -0.012],
              [0.028, -0.012],
              [0.03, 0],
              [0.028, 0.012],
              [0, 0.012],
            ],
            20,
          ),
        );
      }
    });
  //
  if (has(o, 'waistBearing'))
    for (const sg of [1, -1])
      K.at([sg * 0.17, 0.14, 0.15], qy(sg * 45), () => {
        K.strap(
          'web',
          [
            [0, 0.03, -0.03],
            [0, 0.0, 0.0],
            [0, -0.01, 0.01],
          ],
          0.025,
          0.005,
          [0, 0, 1],
        );
        const ring = [];
        for (let i = 0; i <= 16; i++) {
          const a = (i / 16) * TAU;
          ring.push([Math.cos(a) * 0.022, -0.03 + Math.sin(a) * 0.02, 0.012]);
        }
        K.sweep('steel', ring, 0.004, { seg: 6, cap: false });
      });
}

function hook(K, p, q) {
  K.at(p, q, () => {
    const pts = spline(
      [
        [0, 0, 0],
        [0.012, 0.02, 0],
        [0.014, 0.05, 0],
        [0, 0.065, 0],
        [-0.014, 0.05, 0],
        [-0.012, 0.02, 0],
        [0, 0, 0],
      ],
      16,
    );
    K.sweep('steel', pts, 0.0045, { seg: 6 });
    K.rod('gold', [0.013, 0.02, 0], [0.013, 0.04, 0], 0.0065, 8);
  });
}

function limbHardware(K, o) {
  for (const s of [0, 1]) {
    const sg = s ? -1 : 1,
      N = s ? 'R' : 'L';
    //
    K.group('scye' + N);
    const ax = norm([sg, -0.25, 0.1]);
    if (has(o, 'shoulder' + N))
      K.at(mad([0, 0, 0], ax, -0.012), qfromto([0, 1, 0], ax), () => {
        bearing(K, 0.108, 0.012, 'steel');
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          K.box('darkMetal', [Math.sin(a) * 0.108, 0, Math.cos(a) * 0.108], [0.008, 0.005, 0.003], 0.001, qy(a / D2R), {
            k: 1,
          });
        }
      });
    //
    K.group('uarm' + N);
    if (has(o, 'arm' + N))
      K.at([0, -0.135, 0], () => {
        bearing(K, 0.091, 0.014, 'alu', 36);
        K.box('redMetal', [0, 0, 0.092], [0.01, 0.005, 0.003], 0.001, QI, { k: 1 });
      });
    //
    K.at([sg * 0.109, -0.06, 0.0], qy(sg * 90), () => {
      if (s === 0) K.decal('flag', [0, 0, 0.004], 0.1, 0.058, QI, 5.5);
      else K.disc('patch', [0, 0, 0.005], 0.045, QI, 4.5);
    });
    //
    K.group('cuff' + N);
    if (has(o, 'wrist' + N))
      K.at([0, -DIM.fore + 0.095, 0], () => {
        bearing(K, 0.066, 0.02, 'alu', 32);
        K.lathe(
          s ? 'redMetal' : 'blue',
          [
            [0.0665, -0.004],
            [0.0675, -0.003],
            [0.0675, 0.003],
            [0.0665, 0.004],
          ],
          32,
        );
        K.box('darkMetal', [0.066, 0, 0], [0.006, 0.008, 0.014], 0.003);
      });
    if (s === 0) {
      //
      K.at([0.0, -0.11, 0.0], () => {
        K.lathe(
          'web',
          [
            [0.082, -0.012],
            [0.09, -0.01],
            [0.09, 0.01],
            [0.082, 0.012],
          ],
          28,
        );
        K.at([0.0, 0, 0.097], () => {
          K.box('shell', [0, 0, 0], [0.04, 0.05, 0.008], 0.003);
          K.decal('label', [0, 0, 0.0085], 0.07, 0.09);
          for (let i = 0; i < 6; i++)
            K.box('steel', [-0.041, -0.04 + i * 0.016, 0], [0.004, 0.003, 0.01], 0.002, QI, { k: 1 });
        });
      });
    } else {
      K.at([0, -0.12, 0], () => {
        K.lathe(
          'web',
          [
            [0.08, -0.015],
            [0.089, -0.013],
            [0.089, 0.013],
            [0.08, 0.015],
          ],
          28,
        );
        K.box('alu', [0, 0, 0.092], [0.03, 0.022, 0.005], 0.003);
        K.box('chrome', [0, 0, 0.097], [0.026, 0.018, 0.001], 0.0008, QI, { k: 1 });
      });
    }
    //
    K.group('foot' + N);
    boot(K, sg);
  }
}

function boot(K, sg) {
  //
  const SOLE = -0.118,
    TOP = -0.094;
  //
  const PW = [
    [-0.112, 0.0],
    [-0.108, 0.03],
    [-0.095, 0.052],
    [-0.07, 0.064],
    [-0.02, 0.068],
    [0.04, 0.07],
    [0.1, 0.077],
    [0.15, 0.078],
    [0.19, 0.073],
    [0.215, 0.06],
    [0.228, 0.04],
    [0.233, 0.0],
  ];
  const z0 = -0.112,
    z1 = 0.233;
  const wid = (z) => Math.max(0, curve(PW, clamp(z, z0, z1))[0]);
  const spring = (z) => 0.012 * smooth(0.15, 0.235, z);
  const plan = (u, grow = 0) => {
    //
    const a = u * TAU,
      z = lerp(z0, z1, 0.5 - 0.5 * Math.cos(a)),
      side = Math.sin(a) >= 0 ? 1 : -1;
    const zc = (z0 + z1) / 2,
      w = wid(z);
    return [side * (w + grow * Math.min(1, w / 0.03)), zc + (z - zc) * (1 + grow / 0.17)];
  };
  const nU = K.n(48, 20);
  //
  const slab = (f, y0, y1, g) => {
    const prof = [
      [g - 0.004, y0],
      [g, y0 + 0.003],
      [g, y1 - 0.003],
      [g - 0.003, y1],
    ];
    for (let i = 0; i < 3; i++)
      K.grid(
        f,
        nU,
        1,
        (u, v) => {
          const [gg, y] = prof[i + v];
          const [x, z] = plan(u, gg);
          return { p: [x, y + spring(z), z], uv: [u * 0.8, y] };
        },
        { wrap: true, out: [0, (y0 + y1) / 2, 0.06] },
      );
    K.grid(
      f,
      nU,
      3,
      (u, v) => {
        const [x, z] = plan(u, g - 0.004);
        const zz = lerp(0.06, z, v);
        return { p: [x * v, y0 + spring(zz), zz], uv: [x * v, zz] };
      },
      { wrap: true, dir: [0, -1, 0] },
    );
  };
  slab('sole', SOLE, SOLE + 0.012, 0.004);
  slab('midsole', SOLE + 0.012, TOP, 0.006);
  //
  if (K.lod > 0.7)
    for (let i = 0; i < 9; i++) {
      const z = -0.08 + i * 0.034,
        w = wid(z) * 0.75;
      K.box('sole', [0, SOLE - 0.002 + spring(z), z], [w, 0.003, 0.009], 0.0015, QI, { k: 1 });
    }
  //
  const HT = [
    [-0.112, 0.02],
    [-0.104, 0.07],
    [-0.085, 0.12],
    [-0.05, 0.15],
    [0.0, 0.155],
    [0.05, 0.14],
    [0.09, 0.108],
    [0.13, 0.086],
    [0.17, 0.076],
    [0.2, 0.07],
    [0.22, 0.058],
    [0.233, 0.03],
  ];
  const sec = (z, a, grow = 0) => {
    const w = wid(z) * 0.98,
      h = curve(HT, clamp(z, z0, z1))[0],
      c = Math.cos(a),
      s = Math.sin(a);
    const base = TOP - 0.004 + spring(z);
    const x = spow(c, 0.55) * (w + grow * Math.min(1, w / 0.03));
    const y = s >= 0 ? base + h * 0.35 + spow(s, 0.6) * (h * 0.65 + grow) : base + h * 0.35 * (1 + spow(s, 0.3));
    return [x * (s > 0 ? 1 - 0.08 * s : 1), y, z];
  };
  const zAt = (v) => lerp(z0, z1, v < 0.5 ? 2 * v * v * 0.5 + v * 0.5 : 1 - (2 * (1 - v) ** 2 * 0.5 + (1 - v) * 0.5));
  K.grid(
    'bootc',
    K.n(36, 14),
    K.n(40, 16),
    (u, v) => {
      const z = zAt(v),
        a = u * TAU - Math.PI / 2;
      return { p: sec(z, a), uv: [u * 0.45, z], ao: 0.85 + 0.15 * Math.max(0, Math.sin(a)) };
    },
    { wrap: true, out: [0, -0.05, 0.05] },
  );
  //
  const cap = (f, za, zb, g) =>
    K.grid(
      f,
      K.n(28, 12),
      8,
      (u, v) => {
        const a = lerp(-0.5, Math.PI + 0.5, u),
          z = lerp(za, zb, v),
          e = smooth(0, 0.12, v);
        return { p: sec(z, a, g * e), uv: [u * 0.25, z], ao: lerp(0.7, 1, e) };
      },
      { out: [0, -0.08, (za + zb) / 2] },
    );
  cap('toecap', 0.165, z1, 0.004);
  cap('toecap', -0.06, z0, 0.004);
  //
  {
    const pts = [];
    for (let i = 0; i <= nU; i++) {
      const [x, z] = plan(i / nU, 0.003);
      pts.push([x, TOP + 0.002 + spring(z), z]);
    }
    K.sweep('web', pts, 0.004, { seg: 6, cap: false });
  }
  //
  K.grid(
    'webGrey',
    K.n(28, 12),
    4,
    (u, v, i, j) => {
      const a = lerp(-0.3, Math.PI + 0.3, u),
        [dz, g] = [
          [-0.016, 0],
          [-0.015, 0.006],
          [0, 0.0065],
          [0.015, 0.006],
          [0.016, 0],
        ][j];
      return { p: sec(0.1 + 0.02 * Math.sin(a) + dz, a, g), uv: [dz, u * 0.3] };
    },
    { out: [0, -0.07, 0.11] },
  );
  {
    const b = sec(0.115, sg > 0 ? 0.8 : Math.PI - 0.8, 0.009);
    K.box('alu', b, [0.012, 0.004, 0.02], 0.002, qz(sg * -40));
  }
  //
  K.box('steel', [0, SOLE + 0.012, -0.108], [0.04, 0.008, 0.014], 0.003);
  //
  K.at(
    [0, 0, -0.005],
    QI,
    () => {
      K.lathe(
        'bootc',
        [
          [0.07, -0.06],
          [0.084, -0.03],
          [0.088, 0.0],
          [0.089, 0.03],
          [0.087, 0.055],
          [0.08, 0.07],
          [0.06, 0.075],
        ],
        36,
        { soft: true },
      );
      K.lathe(
        'web',
        [
          [0.086, 0.012],
          [0.092, 0.014],
          [0.092, 0.026],
          [0.087, 0.028],
        ],
        36,
      );
    },
    [0.95, 1, 1.05],
  );
}

//
/*                                                                                                                  */
function stack(c, a, k, rows, m = 1) {
  return rows.map(([ds, da, span, slant, sh, layer = 1]) => ({
    s: c + ds * k,
    a: a + da * m,
    span: span * 1.2,
    slant: slant * 1.6 * k * m,
    bow: -Math.sign(ds || 1) * 0.016 * k,
    w: 0.019 * k * (0.8 + 0.25 * sh),
    h: 0.015 * k * sh,
    flip: ds < 0 ? -1 : 1,
    layer,
    lead: 0.22 + 0.2 * Math.abs(da),
    tail: 0.55,
  }));
}
const ELBOW = [
  [-0.005, 0.1, 1.9, 0.004, 1.25],
  [0.058, -0.35, 1.5, 0.016, 0.95],
  [-0.062, 0.4, 1.6, -0.014, 0.85],
  [0.118, 0.5, 1.1, -0.02, 0.6, 2],
  [-0.125, -0.5, 1.0, 0.018, 0.55, 2],
];
const KNEE = [
  [0.004, -0.15, 1.9, -0.005, 1.25],
  [-0.06, 0.35, 1.55, 0.015, 0.9],
  [0.064, -0.4, 1.5, -0.017, 1.0],
  [-0.12, -0.55, 1.05, -0.02, 0.55, 2],
  [0.125, 0.45, 1.15, 0.02, 0.6, 2],
];

/*                                                                                                               */
function rings(seed, s0, s1, pitch, h, w, dens = () => 1, layer = 0) {
  const R = rng(seed),
    out = [];
  for (let s = s0; s < s1; s += pitch * (0.7 + 0.6 * R())) {
    const k = dens(s);
    if (k < 0.1) continue;
    const a0 = R() * TAU,
      n = R() < 0.5 ? 2 : 3;
    for (let i = 0; i < n; i++)
      out.push({
        s: s + (R() - 0.5) * pitch * 0.5,
        a: a0 + (i * TAU) / n + (R() - 0.5) * 0.8,
        span: (TAU / n) * (0.45 + 0.3 * R()),
        slant: (R() - 0.5) * 0.016,
        bow: (R() - 0.5) * 0.012,
        w: w * (0.8 + 0.4 * R()),
        h: h * k * (0.6 + 0.8 * R()),
        flip: R() < 0.5 ? -1 : 1,
        layer,
        lead: 0.2 + 0.2 * R(),
        tail: 0.55 + 0.2 * R(),
      });
  }
  return out;
}

function limbs(soft, lod, o) {
  const n = (k, m) => Math.max(m, Math.round(k * lod));
  const L1 = DIM.upper,
    L2 = DIM.fore;
  const g1 = (s, c, w) => Math.exp(-(((s - c) / w) ** 2));
  const armZ = (s) => Math.max(g1(s, L1, 0.08), 0.5 * g1(s, 0.04, 0.05));
  const legZ = (s) => Math.max(g1(s, DIM.thigh, 0.1), 0.7 * g1(s, 0.1, 0.07), 0.4 * g1(s, 0.76, 0.04));
  const ARM = [
    [-0.08, 0.09],
    [-0.03, 0.108],
    [0.04, 0.108],
    [0.1, 0.1],
    [0.128, 0.089],
    [0.142, 0.089],
    [0.17, 0.097],
    [0.26, 0.095],
    [0.3, 0.09],
    [0.34, 0.09],
    [0.39, 0.085],
    [0.42, 0.077],
    ...(has(o, 'wristL')
      ? [
          [0.47, 0.064],
          [0.49, 0.06],
        ]
      : [
          [0.455, 0.068],
          [0.49, 0.058],
        ]),
  ];
  //
  const LEG = [
    [-0.1, 0.07],
    [-0.04, 0.1],
    [0.03, 0.118],
    [0.1, 0.126],
    [0.2, 0.127],
    [0.3, 0.125],
    [0.37, 0.121],
    [0.43, 0.113],
    [0.49, 0.115],
    [0.58, 0.113],
    [0.7, 0.106],
    [0.77, 0.102],
    [0.795, 0.1],
    [0.812, 0.085],
    [0.86, 0.07],
  ];
  const rowsOf = (cuts) => {
    const S = [];
    for (const [a, b, d] of cuts) {
      const m = d ? Math.max(2, Math.round(((b - a) / 0.009) * d * lod)) : 1;
      for (let i = 0; i < m; i++) S.push(a + ((b - a) * i) / m);
    }
    S.push(cuts[cuts.length - 1][1]);
    return S;
  };
  //
  const LS = rowsOf([
    [-0.1, 0.0, 0.8],
    [0.0, 0.2, 1.4],
    [0.2, 0.258, 1],
    [0.258, 0.2705, 0],
    [0.2705, 0.283, 0],
    [0.283, 0.6, 1.8],
    [0.6, 0.7, 0.8],
    [0.7, 0.86, 1.4],
  ]);
  const AS = rowsOf([
    [-0.08, 0.12, 1.3],
    [0.12, 0.16, 1],
    [0.16, 0.44, 1.9],
    [0.44, 0.485, 1],
  ]);
  const seam = (s, at) => 0.0025 * g1(s, at, 0.006) - 0.0015 * g1(s, at + 0.012, 0.005);
  //
  const flap = (s, at, wd, th) =>
    th *
      smooth(at - wd - 0.008, at - wd, s) *
      (0.6 + 0.4 * smooth(at - wd, at, s)) *
      (1 - smooth(at - 0.004, at + 0.004, s)) -
    th * 0.4 * g1(s, at + 0.01, 0.006);
  const under = (s, at) => 1 - 0.22 * g1(s, at + 0.008, 0.007);
  const calm = (s, at, wd) => smooth(0.0, 0.02, Math.max(at - wd - s, s - at));
  for (const s of [0, 1]) {
    const sg = s ? -1 : 1,
      N = s ? 'R' : 'L',
      m = s ? -1 : 1,
      jit = s ? 0.012 : 0;
    const ax = norm([sg, -0.25, 0.1]);
    const out = (sg * Math.PI) / 2;
    //
    soft.tube({
      rows: AS.length,
      S: AS,
      cols: n(40, 16),
      s0: -0.08,
      s1: 0.485,
      circ: 0.56,
      seed: 3 + s * 5,
      swell: 0.004,
      lim: 0.02,
      f: 'arm',
      piece: 'arm' + N,
      folds: [
        ...stack(L1 + jit * 0.5, 0, 1, ELBOW, m),
        //
        { s: L1 + 0.02, a: 0.6 * m, span: 1.0, slant: 0.02 * m, w: 0.014, h: 0.004 },
        { s: L1 - 0.04, a: -0.7 * m, span: 0.9, slant: -0.015 * m, w: 0.013, h: 0.0035 },
        //
        { s: 0.05, a: -out, span: 1.3, slant: 0.01, bow: 0.01, w: 0.016, h: 0.007 },
        { s: 0.095, a: -out + 0.8, span: 1.0, slant: -0.012, w: 0.014, h: 0.005 },
        { s: 0.172, a: out - 0.6 * m, span: 1.1, slant: 0.012 * m, w: 0.013, h: 0.0045 },
        //
        { s: 0.4 + jit, a: out + 0.5, span: 0.9, slant: 0.04 * m, w: 0.014, h: 0.003 },
        ...rings(
          40 + s,
          0.16,
          0.45,
          0.03,
          0.0045,
          0.011,
          (v) => (0.6 + 0.8 * g1(v, L1, 0.08)) * calm(v, 0.2, 0.03) * (1 - smooth(0.37, 0.4, v)),
        ),
      ],
      radius: (s, a, cx, cz) => {
        const r = curve(ARM, s)[0];
        return [r, r * 1.03];
      },
      lift: (s, a, cx, cz) => {
        //
        const side = Math.exp(-((cz / 0.1) ** 2)) * smooth(0.17, 0.2, s) * (1 - smooth(0.4, 0.43, s));
        return 0.003 * side + flap(s, 0.2, 0.03, 0.005) + seam(s, 0.41);
      },
      grime: (s, a) => 0.5 * armZ(s),
      ao: (s, a, cx, cz) =>
        under(s, 0.2) *
        lerp(0.6, 1, smooth(-0.05, 0.05, s)) *
        (1 - 0.2 * Math.max(0, -cx * sg) * (1 - smooth(0.1, 0.3, s))),
      prep: (pose) => {
        const A = pose.arm[s];
        const H = hingeChain(A.sh, A.el, A.wr, A.q1, A.q2, 0.05);
        //
        const d1 = H.d1,
          r0 = norm(mix(ax, d1, 0.5));
        const B = rootBend(A.sh, r0, d1, A.q1, 0.05, 0.1);
        const inside = qrot(qinv(A.q1), reject(d1, r0));
        return {
          A,
          H,
          B,
          w1: 0.3 + 0.7 * smooth(0.3, 1.5, H.bend),
          w2: 0.1 + 0.9 * smooth(0.7, 1.8, H.bend),
          sdir: len(inside) > 1e-4 ? norm([inside[0], 0, inside[2]]) : [0, 0, 1],
        };
      },
      frame: (pose, s, F, st) => {
        const { A, H, B } = st;
        if (s < 0.12) {
          const t = rootAt(B, s, F),
            bell = Math.sin(Math.PI * clamp((s + 0.05) / 0.15));
          F.dir = [st.sdir[0], st.sdir[2]];
          F.stretch = 0.1 * bell * Math.min(1.2, B.ang);
          F.scale = 1 + 0.04 * bell * Math.min(1.2, B.ang);
        } else {
          const tw = smooth(L1 + 0.06, L1 + 0.18, s);
          chainAt(H, s, F, tw > 0 ? qslerp(A.q2, A.qf, tw) : A.q2);
          const near = Math.exp(-(((s - L1) / 0.06) ** 2));
          F.dir = [0, 1];
          F.bulge = 0.04 * near * Math.min(1.5, H.bend);
          F.stretch = 0.08 * near * Math.min(1.5, H.bend);
        }
        F.amp = smooth(0.01, 0.035, Math.abs(s - 0.135)) * smooth(0.0, 0.03, 0.485 - s) * smooth(-0.08, -0.03, s);
      },
    });
    //
    const T1 = DIM.thigh;
    soft.tube({
      rows: LS.length,
      S: LS,
      cols: n(44, 16),
      s0: -0.1,
      s1: 0.86,
      circ: 0.75,
      seed: 17 + s * 9,
      swell: 0.003,
      lim: 0.016,
      piece: 'leg' + N,
      finish: (s) => (o.stripes && s > 0.258 && s < 0.283 ? 'stripe' : 'leg'),
      folds: [
        ...stack(T1 + jit * 0.6, Math.PI, 1.3, KNEE, m),
        { s: T1 + 0.03, a: Math.PI + 0.7 * m, span: 1.0, slant: 0.025 * m, w: 0.018, h: 0.005 },
        { s: T1 - 0.05, a: Math.PI - 0.8 * m, span: 0.9, slant: -0.02 * m, w: 0.017, h: 0.0045 },
        //
        { s: 0.09, a: 0.1 * m, span: 1.7, slant: 0.025 * m, bow: -0.01, w: 0.02, h: 0.011 },
        { s: 0.145 + jit, a: 0.6 * m, span: 1.4, slant: 0.035 * m, w: 0.018, h: 0.009 },
        { s: 0.205, a: -0.5 * m, span: 1.0, slant: 0.03 * m, w: 0.017, h: 0.007 },
        //
        ...rings(
          90 + s,
          0.06,
          0.76,
          0.032,
          0.0065,
          0.012,
          (v) => (v < 0.6 ? 1 : 0.75) * calm(v, 0.3, 0.045) * calm(v, 0.58, 0.03),
        ),
        ...rings(95 + s, 0.3, 0.57, 0.045, 0.006, 0.012, (v) => g1(v, T1, 0.1), 1),
        //
        { s: 0.12, a: Math.PI + 0.4 * m, span: 1.1, slant: -0.03 * m, w: 0.022, h: 0.006 },
        //
        { s: 0.64 + jit, a: out + 0.3, span: 0.8, slant: 0.05 * m, w: 0.02, h: 0.0035 },
        //
        { s: 0.745, a: 0.3 * m, span: 1.5, slant: 0.008 * m, bow: 0.008, w: 0.016, h: 0.008 },
        { s: 0.715, a: 1.9 * m, span: 1.1, slant: -0.015 * m, w: 0.017, h: 0.0055 },
        { s: 0.75, a: -2.2 * m, span: 1.0, slant: 0.01, w: 0.015, h: 0.006 },
      ],
      radius: (s, a, cx, cz) => {
        const r = curve(LEG, s)[0];
        const inner = cx * sg < 0 ? lerp(0.88, 1, smooth(0.0, 0.25, s)) : 1;
        return [r * inner, r * 1.04];
      },
      lift: (s, a, cx, cz) => {
        const side = Math.exp(-((cz / 0.09) ** 2)) * smooth(0.29, 0.32, s) * (1 - smooth(0.56, 0.6, s));
        //
        const hem = 0.005 * smooth(0.755, 0.775, s) * (1 - smooth(0.798, 0.808, s));
        //
        const line =
          cx * sg > 0
            ? 0.003 *
              Math.exp(-((cz / 0.1) ** 2)) *
              smooth(0.05, 0.1, s) *
              (1 - smooth(0.28, 0.3, s) * (1 - smooth(0.58, 0.6, s))) *
              (1 - smooth(0.75, 0.77, s))
            : 0;
        return 0.0035 * side + line + flap(s, 0.3, 0.045, 0.005) + flap(s, 0.58, 0.03, 0.005) + hem;
      },
      grime: (s, a) => 0.5 * legZ(s),
      ao: (s, a, cx, cz) =>
        under(s, 0.3) *
        under(s, 0.58) *
        (1 - 0.35 * Math.max(0, -cx * sg) * (1 - smooth(0.0, 0.35, s))) *
        lerp(0.75, 1, smooth(-0.08, 0.04, s)) *
        (1 - 0.3 * smooth(0.8, 0.82, s)),
      prep: (pose) => {
        const G = pose.leg[s],
          P = pose.B.pelvis;
        const H = hingeChain(G.hp, G.kn, G.an, G.q1, G.q2, 0.06);
        const r0 = norm(mix(qrot(P.q, [0, -1, 0]), H.d1, 0.35));
        const B = rootBend(G.hp, r0, H.d1, G.q1, 0.06, 0.14);
        const inside = qrot(qinv(G.q1), reject(H.d1, r0));
        return {
          G,
          H,
          B,
          w1: 0.35 + 0.65 * smooth(0.15, 1.0, H.bend),
          w2: 0.15 + 0.85 * smooth(0.4, 1.2, H.bend),
          hdir: len(inside) > 1e-4 ? norm([inside[0], 0, inside[2]]) : [0, 0, 1],
        };
      },
      frame: (pose, s, F, st) => {
        const { G, H, B } = st;
        if (s < 0.2) {
          rootAt(B, s, F);
          const bell = Math.sin(Math.PI * clamp((s + 0.08) / 0.26));
          F.dir = [st.hdir[0], st.hdir[2]];
          F.stretch = 0.05 * bell * Math.min(1, B.ang * 1.5);
        } else {
          chainAt(H, s, F);
          if (s > 0.74) {
            const t = smooth(0.74, 0.9, s) * 0.6;
            setF(F, qslerp(G.q2, G.fq, t), F.c);
          }
          const near = Math.exp(-(((s - T1) / 0.07) ** 2));
          F.dir = [0, -1];
          F.bulge = 0.04 * near * Math.min(1.5, H.bend);
          F.stretch = 0.08 * near * Math.min(1.5, H.bend);
        }
        F.amp = smooth(-0.02, 0.06, s) * (1 - smooth(0.77, 0.8, s));
      },
    });
    if (has(o, 'gloves')) addGlove(soft, s, lod);
  }
  //
  const BR = [
    [0.0, 0.18, 0.145, 0],
    [0.04, 0.2, 0.158, 0],
    [0.1, 0.216, 0.16, 0.0],
    [0.16, 0.23, 0.15, -0.004],
    [0.21, 0.228, 0.138, 0.0],
    [0.25, 0.205, 0.115, 0.0],
    [0.29, 0.12, 0.07, 0],
    [0.31, 0.0, 0.0, 0],
  ];
  soft.tube({
    rows: n(48, 16),
    cols: n(56, 18),
    s0: 0.0,
    s1: 0.31,
    circ: 1.2,
    seed: 77,
    swell: 0.003,
    f: 'brief',
    piece: 'brief',
    lim: 0.012,
    folds: [
      //
      { s: 0.07, a: 0.4, span: 0.9, slant: 0.01, bow: 0.008, w: 0.018, h: 0.008, layer: 1 },
      { s: 0.115, a: -0.5, span: 0.8, slant: -0.02, w: 0.018, h: 0.007, layer: 1 },
      { s: 0.09, a: 2.6, span: 0.9, slant: 0.015, w: 0.02, h: 0.007 },
      //
      { s: 0.19, a: 0.55, span: 0.45, slant: -0.09, w: 0.02, h: 0.009 },
      { s: 0.2, a: -0.6, span: 0.4, slant: 0.08, w: 0.02, h: 0.008 },
      { s: 0.15, a: 1.5, span: 0.6, slant: 0.03, w: 0.02, h: 0.006 },
      { s: 0.16, a: -1.6, span: 0.6, slant: -0.02, w: 0.02, h: 0.006 },
    ],
    radius: (s, a, cx, cz) => {
      const [rx, rz, oz] = curve(BR, s);
      const e = 0.85;
      const k = Math.hypot(Math.abs(cx) ** e, Math.abs(cz) ** e);
      return [Math.max(0, rx) * k, Math.max(0, rz) * k * (cz < 0 ? 1.02 : 1), 0, oz];
    },
    lift: (s, a, cx, cz) => -0.012 * Math.exp(-((cx / 0.25) ** 2)) * smooth(0.22, 0.31, s) * (cz > 0 ? 1 : 0.6),
    ao: (s, a, cx, cz) => lerp(0.7, 1, smooth(0.0, 0.05, s)) * (1 - 0.3 * smooth(0.26, 0.32, s)),
    prep: (pose) => {
      const P = pose.B.pelvis,
        d = qrot(P.q, [0, -1, 0]);
      const ang = Math.acos(clamp(-d[1], -1, 1));
      return { P, w1: 0.4 + 0.6 * smooth(0, 0.3, ang) };
    },
    frame: (pose, s, F, st) => {
      const t = smooth(0.0, 0.14, s),
        q = qslerp(QI, st.P.q, t);
      setF(F, q, add(DIM.waist, qrot(q, [0, 0.02 - s, 0])));
      F.amp = smooth(0.01, 0.05, s) * (1 - smooth(0.26, 0.31, s));
    },
  });
}

/*                                                                                */
export const ZONES = {
  //
  arm: {
    circ: 0.56,
    from: -0.08,
    to: 0.485,
    joint: DIM.upper,
    inside: 0,
    bearing: 0.135,
    seams: [0.2, 0.41],
    lines: { u: [0.14, 0.42], v: [0.18, 0.42] },
  },
  leg: {
    circ: 0.75,
    from: -0.1,
    to: 0.86,
    joint: DIM.thigh,
    ankle: DIM.thigh + DIM.shin,
    inside: 0.375,
    stripe: [0.258, 0.283],
    seams: [0.3, 0.58],
    lines: { u: [0.1875, 0.5625], v: [0.3, 0.58] },
    hem: 0.79,
  },
  brief: { circ: 1.2, from: 0, to: 0.31, seams: [0.04] },
  //
  torso: { circ: 1.2, from: 0.125, to: 0.575, front: 0.6 },
};
let FABRIC = null,
  fabLoad = null;
/*                                                                                                                                                                             */
export function useFabric(m) {
  FABRIC = m ? (m.default && typeof m.default === 'object' ? { ...m, ...m.default } : m) : null;
  return FABRIC;
}
export function loadFabric(ctx) {
  return (fabLoad ||= import(new URL('./fabric/index.js', import.meta.url).href)
    .then(
      async (m) => {
        const f = useFabric(m);
        await f.setup?.(ctx, { zones: ZONES, DIM, fin });
        return f;
      },
      async (e) => {
        const m = String(e?.message || e);
        let there = !/ERR_MODULE_NOT_FOUND/.test(String(e?.code)) || !/fabric\/index\.js' imported/.test(m);
        if (there && /fetch|load/i.test(m) && typeof fetch === 'function' && /^http/.test(import.meta.url))
          there = await fetch(new URL('./fabric/index.js', import.meta.url)).then(
            (r) => r.ok,
            () => false,
          );
        if (there) console.warn('[astro] fabric failed to load:', m);
        return null;
      },
    )
    .catch((e) => {
      console.warn('[astro] fabric failed:', e?.message || e);
      return useFabric(null);
    }));
}

/*                                                       */
export function buildSuit(o = {}) {
  const lod = o.lod ?? 1;
  const F = {
    ...FINISHES,
    torso: fin('cover', WHITE, 0.82, 0, [0.3, 0.19, 0, 0.3]),
    packc: fin('cover', [0.74, 0.73, 0.7], 0.8, 0, [0.29, 0.27, 0, 0.25]),
    bootc: fin('cover', [0.72, 0.71, 0.68], 0.7, 0, [0.15, 0.11, 0, 0.1]),
    toecap: fin('cloth', [0.64, 0.63, 0.6], 0.6, 0, [0, 0, 0, 0.05]),
    sole: fin('rubber', [0.3, 0.29, 0.27], 0.8, 1),
    midsole: fin('rubber', [0.46, 0.45, 0.42], 0.7),
    arm: fin('limb', WHITE, 0.82, 0, [0.56, 0.2, 0.41, 0.3]),
    leg: fin('limb', WHITE, 0.82, 0, [0.75, 0.3, 0.58, 0.3]),
    stripe: fin('cloth', [0.42, 0.03, 0.025], 0.8, 1, [0, 0, 0, 0.1]),
    brief: fin('limb', WHITE, 0.82, 0, [1.2, 0.04, 5, 0.25]),
    finger: fin('glove', [0.72, 0.71, 0.68], 0.7, 0, [0.08, 0, 0, 0.2]),
    tip: fin('glove', [0.58, 0.57, 0.55], 0.6, 1, [0, 0, 0, 0.1]),
  };
  const fab = FABRIC,
    info = { lod, stripes: !!o.stripes, skip: o.skip || [], DIM, zones: ZONES };
  if (fab?.finish)
    for (const k of [...Object.keys(F), ...(fab.zones || [])])
      try {
        const was = F[k] || F.cloth,
          r = fab.finish(
            k,
            {
              ...was,
              user: was.user && [...was.user],
              extra: was.extra && [...was.extra],
              fxSurface: was.fxSurface && { ...was.fxSurface },
            },
            info,
          );
        if (!r) {
          F[k] ||= was;
          continue;
        }
        //
        const mine =
          r.user &&
          r.user[0] !== was.user?.[0] &&
          r.fxSurface &&
          JSON.stringify(r.fxSurface) === JSON.stringify(was.fxSurface);
        F[k] = { finish: was.finish, ...(mine ? { ...r, fxSurface: null } : r) };
      } catch (e) {
        F[k] ||= F.cloth;
        console.warn('[astro] fabric.finish failed:', k, e?.message || e);
      }
  const K = new Kit(F, lod);
  K.group('chest');
  torso(K, o);
  if (has(o, 'helmet')) helmet(K, o);
  K.at([0, 0.13, -0.02], QI, () => pack(K, o), [0.97, 0.88, 1]);
  chestPack(K, o);
  limbHardware(K, o);
  const soft = new Soft();
  if (fab)
    soft.hook = (def) => {
      if (!def.piece) return def;
      const d = { ...def },
        f0 = def.finish || (() => def.f);
      if (fab.zone)
        d.finish = (s) => {
          const z = fab.zone(def.piece, s, f0(s), info);
          return z && F[z] ? z : f0(s);
        };
      if (fab.edge)
        d.grime = (s, a) =>
          fab.edge(def.piece, ((((a / TAU) % 1) + 1) % 1) * def.circ, s, def.grime ? def.grime(s, a) : 0, info);
      return d;
    };
  limbs(soft, lod, o);
  soft.idx = Uint32Array.from(soft.I);
  const P = new Float32Array(soft.P.length),
    Nn = new Float32Array(soft.P.length);
  soft.run(o.rest || solve(neutral()), P);
  soft.normals(P, Nn);
  soft.P = P;
  soft.N = Nn;
  let model = K.build(o.name || 'astronaut', soft);
  model.bounds = { min: [-0.8, -1.1, -0.6], max: [0.8, 1.1, 0.8] };
  model.meta.zones = ZONES;
  if (fab?.dress)
    try {
      model =
        fab.dress(model, { ...info, soft, rest: model.mesh.positions.slice(), softCount: soft.order.length }) || model;
    } catch (e) {
      console.warn('[astro] fabric.dress failed:', e?.message || e);
    }
  const groups = [...new Set(model.parts.map((p) => p.group))].filter((g) => g !== 'root');
  return { model, soft, groups, softTris: soft.I.length / 3, tris: model.mesh.indices.length / 3 };
}
