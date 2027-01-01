//
import { add, sub, mul, madd, dot, cross, norm, mix, len, clamp, smooth, perp, oct, PI } from './tug-kit.js';

export function buildArm(K, o) {
  const { b, N, lod, mat } = K;
  const { base, L1, L2, target, gr } = o;
  const g = o.girth ?? 1;
  const white = (n, x) => mat('paint-white', n, { age: 0.45, ...x }),
    grey = (n, x) => mat('paint-grey', n, { age: 0.5, ...x }),
    alloy = (n, x) => mat('anodised', n, { age: 0.5, contact: 0.15, ...x }),
    bare = (n, x) => mat('brushed', n, { age: 0.4, contact: 0.35, ...x }),
    ochre = (n) => mat('paint-safety', n, { age: 0.5, tint: [1, 0.95, 0.85] });
  const seg = N(40, 24, 28);
  //
  //
  const jP = (r, w) => {
    //
    alloy('actuator-housing');
    if (lod > 1) {
      K.drum(r, -w, 0, 0, seg);
      return;
    }
    b.lathe(
      [
        [0, -w - 0.02],
        [r * 0.62, -w - 0.02],
        [r * 0.7, -w + 0.01],
        [r * 0.9, -w + 0.01],
        [r, -w + 0.06],
        [r, -0.1],
        [r * 1.06, -0.09],
        [r * 1.06, -0.03],
        [r * 0.96, -0.02],
        [r * 0.96, 0],
        [0, 0],
      ],
      { n: seg },
    );
    bare('actuator-cap');
    K.drum(r * 0.4, -w - 0.05, -w, 0.012, 20);
    K.bolts(r * 0.8, -w + 0.01, 12, -0.016);
  };
  const jC = (r, w) => {
    //
    grey('actuator-rotor');
    if (lod > 1) {
      K.drum(r, 0, w, 0, seg);
      return;
    }
    b.lathe(
      [
        [0, 0.005],
        [r * 0.93, 0.005],
        [r * 1.03, 0.03],
        [r * 1.03, 0.08],
        [r, 0.1],
        [r, w - 0.05],
        [r * 0.9, w],
        [r * 0.66, w],
        [r * 0.6, w * 1 + 0.03],
        [0, w + 0.03],
      ],
      { n: seg },
    );
    bare('actuator-cap');
    K.drum(r * 0.34, w + 0.02, w + 0.06, 0.012, 20);
    K.bolts(r * 0.77, w, 12, 0.016);
  };
  //
  const rP = (r, l) => {
    alloy('roll-housing');
    b.lathe(
      lod > 1
        ? [
            [0, -l],
            [r, -l],
            [r, 0],
            [0, 0],
          ]
        : [
            [0, -l],
            [r * 0.85, -l],
            [r, -l + 0.05],
            [r, -0.1],
            [r * 1.08, -0.09],
            [r * 1.08, -0.03],
            [r * 0.95, -0.02],
            [0, 0],
          ],
      { n: seg },
    );
    if (!lod) {
      bare('roll-ring');
      K.band(r, r * 1.04, -l + 0.08, -l + 0.12, seg);
    }
  };
  const rC = (r, l) => {
    grey('roll-rotor');
    b.lathe(
      lod > 1
        ? [
            [0, 0],
            [r, 0],
            [r, l],
            [0, l],
          ]
        : [
            [0, 0.005],
            [r * 0.95, 0.005],
            [r * 1.05, 0.03],
            [r * 1.05, 0.08],
            [r * 0.92, 0.1],
            [r * 0.88, l],
            [0, l],
          ],
      { n: seg },
    );
  };
  //
  const boomSec = (w, h) => {
    return oct(w, h, 0.5);
  };
  const boom = (y0, y1, r0, r1, name) => {
    const L = y1 - y0,
      R = (t) => mix(r0, r1, t);
    //
    alloy(name + '-fitting');
    K.prism(
      [
        [y0 - 0.25 * r0, r0 * 0.85, r0 * 0.95],
        [y0 + r0 * 0.9, r0 * 0.85, r0 * 0.98],
        [y0 + r0 * 2.4, r0 * 0.8, r0 * 0.98],
        [y0 + r0 * 2.4 + 0.02, r0 * 0.7, r0 * 0.85],
      ],
      (w, h) => oct(w, h, 0.5),
    );
    K.prism(
      [
        [y1 - r1 * 2.6, r1 * 0.7, r1 * 0.85],
        [y1 - r1 * 2.6 + 0.02, r1 * 0.8, r1 * 0.98],
        [y1 - r1 * 1.0, r1 * 0.86, r1 * 0.98],
        [y1 + 0.25 * r1, r1 * 0.86, r1 * 0.95],
      ],
      (w, h) => oct(w, h, 0.5),
    );
    white(name, { age: 0.42 });
    const a = y0 + r0 * 2.2,
      c = y1 - r1 * 2.4,
      st = [];
    const nst = N(6, 3, 1);
    for (let i = 0; i <= nst; i++) {
      const t = i / nst,
        r = R((mix(a, c, t) - y0) / L),
        wa = 1 - 0.1 * Math.sin(PI * t);
      st.push([mix(a, c, t), r * 0.72 * wa, r * 0.9 * wa]);
    }
    K.prism(st, boomSec, { n: 0, crease: 0.5 });
    if (lod < 2) {
      const mid = mix(a, c, 0.52),
        r = R((mid - y0) / L) * 0.92;
      //
      alloy('boom-splice');
      K.prism(
        [
          [mid - 0.07, r * 0.72 + 0.015, r * 0.9 + 0.015],
          [mid + 0.07, r * 0.72 + 0.015, r * 0.9 + 0.015],
        ],
        (w, h) => oct(w, h, 0.5),
      );
      if (name === 'upper-boom') {
        ochre('livery-boom');
        const q = (t) => {
          const y = mix(a, c, t),
            r = R((y - y0) / L) * (1 - 0.1 * Math.sin(PI * t)) + 0.01;
          return [y, r * 0.72, r * 0.9];
        };
        K.prism([q(0.02), q(0.2), q(0.4)], (w, h) => oct(w, h, 0.5));
      }
    }
    if (lod > 1 && name === 'upper-boom') {
      ochre('livery-boom');
      K.prism(
        [0, 0.4].map((t) => {
          const y = mix(a, c, t),
            r = R((y - y0) / L) * (1 - 0.1 * Math.sin(PI * t)) + 0.015;
          return [y, r * 0.72, r * 0.9];
        }),
        (w, h) => oct(w, h, 0.5),
      );
    }
    //
    if (lod < 2) {
      const tray = (t0, t1, e, hw) =>
        K.prism(
          (lod || t1 - t0 < 0.1 ? [t0, t1] : [t0, (t0 + t1) / 2, t1]).map((t) => {
            const y = mix(a, c, t),
              r = R((y - y0) / L) * (1 - 0.1 * Math.sin(PI * t));
            return [y, 0.045 + e, hw, (r * 0.72 + 0.02) * (name === 'forearm' ? -1 : 1)];
          }),
          (w, h) => oct(w, h, 0.5),
        );
      grey('cable-tray');
      tray(0.02, 0.5, 0, 0.085);
      tray(0.55, 0.98, 0, 0.085);
      if (!lod) {
        alloy('tray-clip');
        for (const t of [0.04, 0.35, 0.45, 0.6, 0.75, 0.92]) tray(t, t + 0.012, 0.015, 0.1);
      }
      mat('paint-black', 'tray-gland');
      tray(0.97, 1.0, -0.01, 0.05);
    }
  };
  //
  const r1 = 0.32 * g,
    w1 = 0.28 * g,
    off = 0.58 * g;
  const up = [0, 1, 0],
    S = add(base, [0, 1.0 * g, 0]);
  //
  const flat = sub([target[0], S[1], target[2]], S),
    hd = norm(flat),
    side = norm(cross(hd, up));
  const dh = len(flat),
    dv = target[1] - S[1],
    D = clamp(Math.hypot(dh, dv), Math.abs(L1 - L2) + 1.5, (L1 + L2) * 0.96);
  const a1 = Math.atan2(dv, dh) + Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
  const d1 = madd(mul(hd, Math.cos(a1)), up, Math.sin(a1)),
    E = madd(S, d1, L1);
  const a2 = a1 - (PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1)));
  const d2 = madd(mul(hd, Math.cos(a2)), up, Math.sin(a2)),
    Wp = madd(E, d2, L2);
  //
  const d3 = norm(o.aim ?? [1, 0, 0]);
  const d3p = norm(madd(d3, side, -dot(d3, side))); //
  const yawAx = norm(cross(side, d3p));
  const a3 = Math.atan2(dot(d3p, up), dot(d3p, hd));
  const Wy = madd(Wp, d3p, 0.85 * g),
    Wr = madd(Wy, d3, 0.58 * g);
  const headF = (fn) => K.frame(Wr, mul(perp(d3, side), -1), d3, fn); //
  //
  K.frame(base, side, up, () => rP(0.5 * g, 0.3));
  let tip;
  b.joint('shoulder-yaw', base, up, { limits: [-PI, PI] }, () => {
    K.frame(base, side, up, () => {
      rC(0.5 * g, 0.22 * g);
      grey('shoulder-turret');
      K.prism(
        [
          [0.2 * g, 0.43 * g, 0.43 * g],
          [0.38 * g, 0.3 * g, 0.4 * g, -0.12 * g],
          [0.62 * g, 0.17 * g, 0.36 * g, -0.2 * g],
          [1.0 * g, 0.16 * g, 0.34 * g, -0.2 * g],
        ],
        (w, h) => oct(w, h, 0.45),
      );
    });
    b.colCapsule(base, S, 0.45 * g);
    const Sp = S; //
    K.frame(Sp, up, side, () => jP(r1 * 1.1, w1 * 1.1));
    b.joint('shoulder-pitch', Sp, side, { limits: [Math.max(-1.6, -0.1 - a1), Math.min(1.2, 2.6 - a1)] }, () => {
      K.frame(Sp, up, side, () => jC(r1 * 1.1, w1 * 1.6));
      const A = madd(Sp, side, off * 0.48),
        B = madd(E, side, off * 0.48);
      K.frame(A, side, d1, () => boom(0, L1, 0.32 * g, 0.27 * g, 'upper-boom'));
      b.colCapsule(A, B, 0.32 * g);
      K.frame(E, up, mul(side, -1), () => jP(r1 * 0.98, w1 * 1.5));
      b.joint('elbow', E, side, { limits: [-2.95 - (a2 - a1), 2.95 - (a2 - a1)] }, () => {
        K.frame(E, up, mul(side, -1), () => jC(r1 * 0.98, w1 * 1.5));
        const A2 = madd(E, side, -off * 0.46);
        const Lr = L2 - 0.95 * g;
        K.frame(A2, side, d2, () => {
          boom(0, Lr - 0.75 * g, 0.28 * g, 0.22 * g, 'forearm');
          b.colCapsule([0, 0, 0], [0, Lr, 0], 0.27 * g);
          //
          grey('forearm-crank');
          K.prism(
            [
              [Lr - 0.85 * g, 0.2 * g, 0.22 * g],
              [Lr - 0.7 * g, 0.21 * g, 0.23 * g],
              [Lr - 0.35 * g, 0.22 * g, 0.22 * g, off * 0.46],
              [Lr - 0.25 * g, 0.22 * g, 0.22 * g, off * 0.46],
            ],
            (w, h) => oct(w, h, 0.5),
          );
          if (lod < 2) {
            //
            alloy('elbow-camera');
            K.prism([
              [1.1 * g, 0.05, 0.05, 0, -0.25 * g],
              [1.2 * g, 0.05, 0.08, 0, -0.33 * g],
              [1.3 * g, 0.04, 0.05, 0, -0.3 * g],
            ]);
            b.at([0, 0, -0.42 * g], () => {
              white('elbow-camera');
              K.drum(0.09, 0.95 * g, 1.35 * g, 0.02, 16);
              if (!lod) {
                b.glass(0);
                K.drum(0.065, 1.34 * g, 1.365 * g, 0, 16);
              }
            });
          }
        });
        const F = madd(E, d2, Lr);
        K.frame(F, side, d2, () => rP(0.25 * g, 0.32 * g));
        b.joint('forearm-roll', F, d2, { limits: [-PI, PI] }, () => {
          K.frame(F, side, d2, () => {
            rC(0.25 * g, 0.2 * g);
            grey('wrist-crank');
            K.prism(
              [
                [0.18 * g, 0.2 * g, 0.2 * g],
                [0.4 * g, 0.16 * g, 0.2 * g, 0.08 * g],
                [0.95 * g, 0.12 * g, 0.25 * g, 0.13 * g],
              ],
              (w, h) => oct(w, h, 0.5),
            );
            b.colCapsule([0, 0, 0], [0, 0.95 * g, 0], 0.25 * g);
          });
          const r2 = 0.27 * g,
            w2 = 0.24 * g;
          K.frame(Wp, d2, mul(side, -1), () => jP(r2, w2));
          b.joint(
            'wrist-pitch',
            Wp,
            side,
            { limits: [-1.9 - clamp(a3 - a2, -1, 1), 1.9 - clamp(a3 - a2, -1, 1)] },
            () => {
              K.frame(Wp, d2, mul(side, -1), () => jC(r2, w2));
              K.frame(Wp, side, d3p, () => {
                grey('wrist-link');
                K.prism(
                  [
                    [0, 0.11 * g, 0.25 * g, -0.13 * g, 0],
                    [0.3 * g, 0.12 * g, 0.2 * g, -0.13 * g, 0],
                    [0.55 * g, 0.2 * g, 0.14 * g, 0, -0.12 * g],
                    [0.85 * g, 0.22 * g, 0.12 * g, 0, -0.13 * g],
                  ],
                  (w, h) => oct(w, h, 0.5),
                );
                b.colCapsule([0, 0, 0], [0, 0.85 * g, 0], 0.27 * g);
              });
              //
              K.frame(Wy, d3p, yawAx, () => jP(r2 * 0.92, w2 * 1.05));
              b.joint('wrist-yaw', Wy, yawAx, { limits: [-1.8, 1.8] }, () => {
                K.frame(Wy, d3p, yawAx, () => jC(r2 * 0.92, w2 * 1.0));
                const sxw = norm(cross(d3, yawAx));
                K.frame(Wy, sxw, d3, () => {
                  //
                  grey('wrist-link');
                  K.prism(
                    [
                      [0, 0.22 * g, 0.11 * g, 0, 0.13 * g],
                      [0.22 * g, 0.2 * g, 0.13 * g, 0, 0.1 * g],
                      [0.45 * g, 0.19 * g, 0.19 * g, 0, 0],
                    ],
                    (w, h) => oct(w, h, 0.5),
                  );
                  b.at([0, 0.58 * g, 0], () => rP(0.25 * g, 0.22 * g));
                  b.colSphere([0, 0.3 * g, 0], 0.3 * g);
                });
                b.joint('wrist-roll', Wr, d3, { limits: [-PI, PI] }, () =>
                  headF(() => {
                    rC(0.25 * g, 0.12);
                    tip = head(K, gr, g);
                  }),
                );
              });
            },
          );
        });
      });
    });
  });
  b.body('shoulder-yaw', { mass: 750 });
  b.body('shoulder-pitch', { mass: 950 });
  b.body('elbow', { mass: 700 });
  b.body('forearm-roll', { mass: 320 });
  b.body('wrist-pitch', { mass: 260 });
  b.body('wrist-yaw', { mass: 220 });
  b.body('wrist-roll', { mass: 300 });
  return { S, E, Wp, tip, d3, side };
}

//
export function head(K, gr, g, carry = false) {
  const { b, N, lod, mat } = K;
  const s = (gr / 0.3) * 1.15,
    R = 0.43 * s,
    y0 = carry ? 0 : 0.12,
    H = carry ? 0.5 * s : 0.78 * s,
    y1 = y0 + H + 0.1 * s,
    seg = N(48, 40, 32);
  mat('paint-white', 'capture-housing', { age: 0.45, contact: 0.15 });
  const prof =
    lod > 1
      ? [
          [0, y0],
          [R * 0.6, y0],
          [R, y0 + 0.12 * s],
          [R, y1],
          [gr * 1.1, y1],
          [gr * 0.6, y1 - 0.25 * s],
          [0, y1 - 0.25 * s],
        ]
      : [
          [0, y0],
          [R * 0.58, y0],
          [R * 0.7, y0 + 0.04 * s],
          [R * 0.96, y0 + 0.16 * s],
          [R * 0.96, y1 - 0.2 * s],
          [R, y1 - 0.16 * s],
          [R, y1 - 0.06 * s],
          [gr * 1.15, y1 - 0.06 * s],
          [gr * 1.15, y1 - 0.3 * s],
          [0, y1 - 0.3 * s],
        ];
  b.lathe(prof, { n: seg });
  if (lod < 2) {
    mat('anodised', 'capture-ring', { age: 0.5, contact: 0.6 });
    b.lathe(
      [
        [gr * 0.9, y1 - 0.29 * s],
        [R * 0.98, y1 - 0.08 * s],
        [R * 1.04, y1 - 0.07 * s],
        [R * 1.04, y1 - 0.015 * s],
        [R * 1.01, y1],
        [gr * 1.12, y1],
        [gr * 0.98, y1 - 0.06 * s],
        [gr * 0.9, y1 - 0.28 * s],
        [gr * 0.9, y1 - 0.29 * s],
      ],
      { n: seg },
    );
    mat('steel', 'capture-cone', { age: 0.55, contact: 0.8 });
    b.lathe(
      [
        [0, y1 - 0.32 * s],
        [gr * 0.9, y1 - 0.32 * s],
        [gr * 0.98, y1 - 0.09 * s],
        [gr * 0.96, y1 - 0.07 * s],
        [gr * 0.35, y1 - 0.24 * s],
        [0, y1 - 0.25 * s],
      ],
      { n: seg },
    );
    mat('paint-safety', 'capture-band', { age: 0.5, contact: 0.4 });
    K.band(R * 0.955, R * 0.975, y0 + 0.2 * s, y0 + 0.27 * s, seg);
    mat('paint-grey', 'snare-drive', { age: 0.5 });
    for (let i = 0; i < 4; i++)
      b.with(() => {
        b.turn([0, 1, 0], (i * PI) / 2);
        if (!carry) {
          K.prism(
            [
              [y0 + 0.3 * s, 0.03 * s, 0.06 * s, R * 0.93],
              [y0 + 0.36 * s, 0.05 * s, 0.08 * s, R * 0.96],
              [y1 - 0.2 * s, 0.05 * s, 0.08 * s, R * 0.96],
              [y1 - 0.16 * s, 0.03 * s, 0.06 * s, R * 0.94],
            ],
            (w, h) => oct(w, h, 0.4),
          );
          if (!lod) {
            mat('carbon', 'drive-cover');
            b.box([R * 0.96 + 0.05 * s, y0 + 0.5 * s, 0], [0.012, 0.16 * s, 0.09 * s], 0);
            mat('paint-grey', 'snare-drive', { age: 0.5 });
          }
        }
      });
  }
  //
  const name = carry ? 'carry' : 'grip';
  b.socket(name, 'hold', [0, y1, 0], [0, 1, 0], [0, 0, -1], gr);
  b.zone('handling', [0, y1, 0], 0.8 * s, 0.9);
  if (carry) {
    if (lod < 2) {
      mat('steel', 'carry-dog', { contact: 0.9, age: 0.55 });
      b.radial(4, () =>
        K.plate(
          [
            [gr * 1.02, y1 - 0.04 * s],
            [R * 1.0, y1 - 0.02 * s],
            [R * 0.98, y1 + 0.1 * s],
            [gr * 1.08, y1 + 0.14 * s],
            [gr * 0.86, y1 + 0.08 * s],
            [gr * 1.0, y1 + 0.03 * s],
          ],
          0.09 * s,
          0.015,
        ),
      );
    }
    return null;
  }
  b.colCapsule([0, 0.2, 0], [0, y1 - 0.35 * s, 0], R);
  //
  const lampP = [0, y0 + 0.32 * s, -(R + 0.11)];
  mat('anodised', 'worklight-bracket');
  b.box([0, y0 + 0.42 * s, -(R + 0.04)], [0.1, 0.16, 0.14], 0.01);
  b.at(lampP, () => {
    mat('paint-grey', 'worklight', { keep: true });
    b.lathe(
      [
        [0, 0],
        [0.07, 0],
        [0.09, 0.06],
        [0.1, 0.24],
        [0.1, 0.3],
        [0.085, 0.3],
        [0.08, 0.27],
        [0, 0.27],
      ],
      { n: 20 },
    );
    if (!lod) {
      mat('anodised', 'worklight-fins');
      for (let i = 0; i < 4; i++) K.band(0.08, 0.105, 0.08 + i * 0.035, 0.095 + i * 0.035, 20);
    }
    b.lamp([1, 0.96, 0.9], 6);
    b.def.keep = true;
    b.lathe(
      [
        [0.083, 0.26],
        [0.083, 0.278],
        [0, 0.278],
      ],
      { n: 20 },
    );
    b.socket('worklight', 'lamp', [0, 0.28, 0], [0, 1, 0], [0, 0, -1], 0.085);
    b.light([0, 0.6, 0], [8, 7.6, 7], 30, 0.085);
  });
  //
  for (let i = 0; i < 4; i++)
    b.with(() => {
      b.turn([0, 1, 0], (i * PI) / 2 + PI / 4);
      const piv = [R * 1.02, y1 - 0.12 * s, 0];
      if (lod < 2) {
        mat('anodised', 'latch-clevis', { contact: 0.5 });
        for (const z of [-0.065, 0.065])
          b.at([0, 0, z * s], () =>
            K.plate(
              [
                [R * 0.93, y1 - 0.24 * s],
                [R * 1.12, y1 - 0.18 * s],
                [R * 1.12, y1 - 0.07 * s],
                [R * 0.98, y1 - 0.06 * s],
              ],
              0.025 * s,
              0.01,
            ),
          );
      }
      b.joint(
        'latch-' + (i + 1),
        piv,
        [0, 0, -1],
        { limits: [-0.25, 0.7], ...(i ? { follow: { joint: 'latch-1', scale: 1, offset: 0 } } : {}) },
        () => {
          mat('steel', 'latch', { contact: 1, age: 0.55, keep: true, tint: [1.3, 1.3, 1.3] });
          const P = [
            [R, y1 - 0.16 * s],
            [R * 1.09, y1 - 0.16 * s],
            [R * 1.1, y1 + 0.03 * s],
            [R * 1.03, y1 + 0.12 * s],
            [gr * 0.88, y1 + 0.11 * s],
            [gr * 0.86, y1 + 0.06 * s],
            [R * 1.01, y1 + 0.05 * s],
          ];
          K.plate(P, 0.09 * s, 0.015);
          b.colBox([R * 1.0, y1, 0], [0.15 * s, 0.3 * s, 0.1 * s]);
        },
      );
      b.body('latch-' + (i + 1), { mass: 6, material: 'steel' });
    });
  return { p: b.W([0, y1, 0]), out: b.D([1, 0.3, 1]) };
}
