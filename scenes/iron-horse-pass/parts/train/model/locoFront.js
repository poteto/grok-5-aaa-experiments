import { MAT } from './mats.js';
import { xfT, xfRX, xfMul, xfBasis, add, sub, mul, norm, cross, dot, lerp } from './geo.js';
import { latheX, bolt } from './parts.js';
import { LOCO } from './locoSpec.js';
import { K } from '../hero/locoMap.js';
import { xfS } from './geo.js';
const TAU = Math.PI * 2;
export function strap(g, pts, nrms, w, th, o = {}) {
  const n = pts.length;
  const bev = Math.min(o.bev ?? th * 0.35, th * 0.45);
  const sink = o.sink ?? 0.004;
  const W = (i) => (Array.isArray(w) ? w[i] : w);
  const T = (i) => (Array.isArray(th) ? th[i] : th);
  const sides = [];
  for (let i = 0; i < n; i++) {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    sides.push(norm(cross(nrms[i], t)));
  }
  const sec = (i) => {
    const ww = W(i),
      tt = T(i),
      b = Math.min(bev, ww * 0.4);
    return [
      [-ww, -sink, -1, 0, 0],
      [-ww, tt - b, -1, 0, 0.3],
      [-ww + b, tt, 0, 1, 0.6],
      [ww - b, tt, 0, 1, 0.6],
      [ww, tt - b, 1, 0, 0.3],
      [ww, -sink, 1, 0, 0],
    ];
  };
  const S = pts.map((_, i) => sec(i));
  const P = (i, k) => add(pts[i], add(mul(sides[i], S[i][k][0]), mul(nrms[i], S[i][k][1])));
  for (let k = 0; k < 5; k++) {
    const base = g.nv;
    let acc = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) acc += Math.hypot(...sub(pts[i], pts[i - 1]));
      const a = S[i][k],
        b = S[i][k + 1];
      const ds = b[0] - a[0],
        dh = b[1] - a[1],
        l = Math.hypot(ds, dh) || 1;
      const ns = -dh / l,
        nh = ds / l;
      const nn = norm(add(mul(sides[i], ns), mul(nrms[i], nh)));
      const wear = k === 1 || k === 3 ? 1 : k === 2 ? 0.15 : 0.2;
      g.v(P(i, k), nn, acc, 0, wear);
      g.v(P(i, k + 1), nn, acc, l, wear);
    }
    for (let i = 0; i < n - 1; i++) {
      const q = base + i * 2;
      g.quad(q, q + 1, q + 3, q + 2);
    }
  }
  for (const [i, sg] of [
    [0, -1],
    [n - 1, 1],
  ]) {
    const t = mul(norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])), sg);
    const base = g.nv;
    for (let k = 0; k < 6; k++) g.v(P(i, k), t, S[i][k][0], S[i][k][1], 0.3);
    for (let k = 1; k < 5; k++) g.tri(base, base + k, base + k + 1);
  }
}
function arc(cx, cy, rx, ry, a0, a1, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}
export const DIGITS = {
  0: [arc(0.31, 0.5, 0.24, 0.45, 0, 360, 24)],
  1: [
    [
      [0.12, 0.78],
      [0.34, 0.95],
      [0.34, 0.05],
    ],
    [
      [0.14, 0.05],
      [0.54, 0.05],
    ],
  ],
  2: [[...arc(0.31, 0.72, 0.23, 0.23, 170, -30, 12), [0.08, 0.06], [0.56, 0.06]]],
  3: [[...arc(0.3, 0.74, 0.21, 0.21, 160, -90, 12), ...arc(0.3, 0.29, 0.24, 0.24, 90, -160, 14)]],
  4: [
    [
      [0.44, 0.04],
      [0.44, 0.96],
      [0.06, 0.3],
      [0.6, 0.3],
    ],
  ],
  5: [[[0.52, 0.95], [0.14, 0.95], [0.11, 0.55], ...arc(0.3, 0.32, 0.24, 0.27, 130, -150, 14)]],
  6: [[...arc(0.36, 0.62, 0.27, 0.34, 70, 180, 10), ...arc(0.31, 0.3, 0.23, 0.25, 180, 540, 20)]],
  7: [
    [
      [0.06, 0.8],
      [0.06, 0.95],
      [0.58, 0.95],
      [0.24, 0.04],
    ],
  ],
  8: [arc(0.31, 0.74, 0.2, 0.21, 0, 360, 18), arc(0.31, 0.28, 0.24, 0.24, 0, 360, 20)],
  9: [[...arc(0.31, 0.7, 0.23, 0.25, 0, 360, 20), ...arc(0.26, 0.38, 0.27, 0.34, 0, -110, 10)]],
};
export function castNumber(g, text, h, th, sw = 0.075) {
  const adv = 0.74;
  const total = text.length * adv - (adv - 0.62);
  let x0 = -total / 2;
  for (const ch of text) {
    for (const st of DIGITS[ch] || []) {
      const closed = Math.hypot(st[0][0] - st[st.length - 1][0], st[0][1] - st[st.length - 1][1]) < 1e-6;
      let pts = st.map((p) => [(x0 + p[0]) * h, (p[1] - 0.5) * h, 0]);
      if (!closed) {
        const e0 = norm(sub(pts[0], pts[1])),
          e1 = norm(sub(pts[pts.length - 1], pts[pts.length - 2]));
        pts = [
          add(pts[0], mul(e0, sw * h * 0.8)),
          ...pts.slice(1, -1),
          add(pts[pts.length - 1], mul(e1, sw * h * 0.8)),
        ];
      }
      const runs = [];
      let cur = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        cur.push(pts[i]);
        if (i < pts.length - 1) {
          const d0 = norm(sub(pts[i], pts[i - 1])),
            d1 = norm(sub(pts[i + 1], pts[i]));
          if (dot(d0, d1) < 0.8) {
            cur[cur.length - 1] = add(pts[i], mul(d0, sw * h * 0.8));
            runs.push(cur);
            cur = [add(pts[i], mul(d1, -sw * h * 0.8))];
          }
        }
      }
      runs.push(cur);
      for (const r of runs)
        strap(
          g,
          r,
          r.map(() => [0, 0, 1]),
          sw * h,
          th,
          { bev: th * 0.4, sink: 0.002 },
        );
    }
    x0 += adv;
  }
}
export const DOOR = { R: 0.66, flange: 0.09, dish: 0.17, flangeT: 0.07, studR: 0.66 + 0.05, dogs: 16, bulge: 0.06 };
export function doorX(r) {
  const rd = DOOR.R - DOOR.flange;
  if (r >= rd) return DOOR.flangeT;
  const h = DOOR.dish,
    Rs = (rd * rd + h * h) / (2 * h);
  return DOOR.flangeT + 0.03 + Math.sqrt(Rs * Rs - r * r) - (Rs - h);
}
function doorN(y, z) {
  const rd = DOOR.R - DOOR.flange,
    r = Math.hypot(y, z);
  if (r >= rd) return [1, 0, 0];
  const h = DOOR.dish,
    Rs = (rd * rd + h * h) / (2 * h);
  return norm([Math.sqrt(Rs * Rs - r * r), y, z]);
}
export function dogAngles() {
  const out = [];
  const n = DOOR.dogs;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU;
    const y = Math.cos(a) * DOOR.studR,
      z = Math.sin(a) * DOOR.studR;
    if (z < 0 && Math.abs(Math.abs(y) - HINGE_Y) < 0.13) continue;
    out.push(a);
  }
  return out;
}
export const HINGE_Y = 0.33;
function dog(g, swing) {
  const rs = DOOR.studR;
  const toeY = DOOR.R - 0.045 - rs;
  const ft = DOOR.flangeT;
  g.push(xfRX(swing));
  const heelY = 0.075;
  const top = ft + 0.065;
  const prof = [
    [0.0, heelY + 0.02],
    [0.0, heelY - 0.025],
    [ft + 0.012, heelY - 0.04],
    [ft + 0.014, toeY + 0.05],
    [ft, toeY + 0.03],
    [ft, toeY - 0.025],
    [ft + 0.012, toeY - 0.04],
    [ft + 0.03, toeY - 0.035],
    [top - 0.004, toeY + 0.02],
    [top, 0.02],
    [top - 0.006, heelY],
    [top - 0.02, heelY + 0.025],
  ];
  g.m(MAT.SMOKEBOX, 4);
  g.mat[2] = K.dog;
  g.extrude(prof, -0.036, 0.036, 0.012);
  if (g.lod === 0) {
    g.push(xfT(top - 0.004, 0, 0));
    latheX(
      g,
      [
        [0.034, 0, 1],
        [0.034, 0.008, 1, 1],
        [0.03, 0.012, 1],
        [0.0, 0.012],
      ],
      16,
    );
    g.pop();
  }
  g.m(MAT.STEEL, 1);
  g.tint(0.5, 0.48, 0.46);
  g.mat[2] = K.key;
  g.push(xfT(top + 0.008, 0, 0));
  if (g.lod === 0)
    latheX(
      g,
      [
        [0.03, 0, 1],
        [0.03, 0.005, 1, 1],
        [0.0, 0.005],
      ],
      14,
    );
  latheX(
    g,
    [
      [0.032, 0.005, 1],
      [0.032, 0.034, 1, 1],
      [0.026, 0.04, 1, 1],
      [0.0, 0.04],
    ],
    6,
    { minSeg: 6, crease: 20 },
  );
  if (g.lod < 2)
    latheX(
      g,
      [
        [0.012, 0.03, 1],
        [0.012, 0.048, 1],
        [0.009, 0.052, 1],
        [0.0, 0.052],
      ],
      8,
    );
  g.pop();
  g.tint([1, 1, 1]);
  g.pop();
}
export function smokeboxFront(g, x) {
  const L = LOCO;
  const R = L.smokeboxR;
  const segs = 96;
  g.push(xfT(x, 0, 0));
  g.m(MAT.SMOKEBOX, 3);
  g.tint([1, 1, 1]);
  g.mat[2] = K.ring;
  const b = DOOR.bulge;
  latheX(
    g,
    [
      [R + 0.004, -0.07, 1],
      [R + 0.022, -0.06, 1, 1],
      [R + 0.024, -0.02],
      [R + 0.014, -0.004, 0, 1],
      [R - 0.004, 0, 1],
      [R - 0.1, 0, 1],
      [R - 0.13, b * 0.3],
      [R - 0.17, b * 0.8],
      [R - 0.2, b],
      [DOOR.R - 0.1, b, 1],
      [DOOR.R - 0.1, b - 0.05],
    ],
    segs,
    { rRef: R, crease: 50 },
  );
  if (g.lod < 2) {
    g.mat[2] = K.dog;
    const nr = g.lod ? 20 : 36,
      rr = R - 0.05;
    for (let i = 0; i < nr; i++) {
      const a = ((i + 0.5) / nr) * TAU;
      g.rivet([0, Math.cos(a) * rr, Math.sin(a) * rr], [1, 0, 0], 0.022, { h: 0.8, maxLod: 1 });
    }
  }
  g.push(xfT(b, 0, 0));
  g.m(MAT.SMOKEBOX, 1);
  g.mat[2] = K.door;
  const rd = DOOR.R - DOOR.flange,
    T = DOOR.flangeT;
  const prof = [
    [DOOR.R - 0.004, 0.0, 1],
    [DOOR.R, 0.006, 1, 1],
    [DOOR.R, T - 0.012, 1, 1],
    [DOOR.R - 0.012, T, 1, 1],
    [rd + 0.03, T, 1],
    [rd + 0.012, T + 0.012],
    [rd + 0.004, T + 0.026],
  ];
  const nd = g.lod === 0 ? 14 : 6;
  for (let i = 0; i <= nd; i++) {
    const rr = i === 0 ? rd - 0.006 : rd * (1 - i / nd);
    prof.push([rr, doorX(rr)]);
  }
  latheX(g, prof, segs, { rRef: DOOR.R, crease: 50 });
  const angs = dogAngles();
  angs.forEach((a, i) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    g.push(xfMul(xfT(0, c * DOOR.studR, s * DOOR.studR), xfRX(a)));
    dog(g, Math.sin(i * 12.9898) * 0.04);
    g.pop();
  });
  hinges(g);
  numberPlate(g);
  g.m(MAT.SMOKEBOX, 4);
  g.mat[2] = K.dog;
  {
    const z = 0.42,
      y0 = -0.13,
      y1 = 0.13;
    const p0 = [doorX(Math.hypot(y0, z)), y0, z],
      p1 = [doorX(Math.hypot(y1, z)), y1, z];
    const out = 0.06;
    g.pipe([p0, add(p0, [out, 0.02, 0]), add(p1, [out, -0.02, 0]), p1], 0.018, 0.03, 8);
    for (const p of [p0, p1]) {
      g.push(xfT(p[0] - 0.004, p[1], p[2]));
      latheX(
        g,
        [
          [0.03, 0, 1],
          [0.03, 0.008, 1, 1],
          [0.015, 0.014],
          [0, 0.014],
        ],
        12,
      );
      g.pop();
    }
  }
  g.pop();
  g.pop();
  g.mat[2] = 0;
}
function hinges(g) {
  const zK = -Math.sqrt((DOOR.R + 0.045) ** 2 - HINGE_Y ** 2);
  const xK = DOOR.flangeT + 0.035;
  for (const hy of [-HINGE_Y, HINGE_Y]) {
    g.m(MAT.SMOKEBOX, 4);
    g.mat[2] = K.dog;
    const z0 = zK + 0.03,
      z1 = -0.05;
    const n = g.lod === 0 ? 28 : 10;
    const pts = [],
      nrms = [],
      ws = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const z = lerp(z0, z1, t);
      const r = Math.hypot(hy, z);
      let px = doorX(Math.min(r, DOOR.R));
      let nn = doorN(hy, z);
      const lift = Math.max(0, 1 - t / 0.12);
      if (r > DOOR.R - 0.01 || lift > 0) {
        const k = Math.max(lift, r > DOOR.R - 0.01 ? 1 : 0);
        px = lerp(px, xK - 0.012, k * k);
        nn = norm([1, nn[1] * (1 - k), nn[2] * (1 - k)]);
      }
      pts.push([px, hy, z]);
      nrms.push(nn);
      const tip = t > 0.86 ? Math.max(0.08, 1 - ((t - 0.86) / 0.14) ** 1.5) : 1;
      const swell = t > 0.78 && t <= 0.86 ? 1.15 : 1;
      ws.push(lerp(0.055, 0.04, t) * tip * swell);
    }
    strap(g, pts, nrms, ws, 0.03, { bev: 0.01 });
    if (g.lod === 0) {
      g.m(MAT.STEEL, 1);
      g.tint(0.5, 0.48, 0.46);
      for (const t of [0.2, 0.38, 0.56, 0.74]) {
        const i = Math.round(t * n);
        bolt(g, add(pts[i], mul(nrms[i], 0.029)), nrms[i], 0.018);
      }
      g.tint([1, 1, 1]);
      g.m(MAT.SMOKEBOX, 4);
    }
    g.push(xfT(xK, hy, zK));
    g.cyl(0.04, -0.05, 0.05, 16, { b: 0.006 });
    g.pop();
    for (const s of [-1, 1]) {
      const ly = hy + s * 0.085;
      g.push(xfT(xK, ly, zK));
      g.cyl(0.04, -0.03, 0.03, 16, { b: 0.006 });
      g.pop();
      g.boxMM([0, ly - 0.026, zK - 0.05], [xK, ly + 0.026, zK], 0.006);
    }
    {
      const a0 = Math.atan2(zK, hy),
        da = 0.15 / DOOR.studR;
      const pts = [],
        nrms = [];
      for (let i = 0; i <= 8; i++) {
        const a = a0 - da + (2 * da * i) / 8;
        pts.push([0, Math.cos(a) * (DOOR.studR + 0.005), Math.sin(a) * (DOOR.studR + 0.005)]);
        nrms.push([1, 0, 0]);
      }
      strap(g, pts, nrms, 0.05, 0.014, { bev: 0.004 });
      if (g.lod === 0) {
        g.m(MAT.STEEL, 1);
        g.tint(0.5, 0.48, 0.46);
        for (const k of [-1, 1]) {
          const a = a0 + k * da * 0.72;
          bolt(g, [0.014, Math.cos(a) * (DOOR.studR + 0.03), Math.sin(a) * (DOOR.studR + 0.03)], [1, 0, 0], 0.013);
        }
        g.tint([1, 1, 1]);
        g.m(MAT.SMOKEBOX, 4);
      }
    }
    g.m(MAT.STEEL, 1);
    g.tint(0.5, 0.48, 0.46);
    g.push(xfT(xK, hy, zK));
    g.cyl(0.013, -0.14, 0.125, 10, { b: 0.002 });
    g.lathe(
      [
        [0.022, 0.115, 1],
        [0.022, 0.13, 1, 1],
        [0.012, 0.142],
        [0, 0.145],
      ],
      12,
    );
    g.lathe(
      [
        [0, -0.15],
        [0.02, -0.15, 1],
        [0.02, -0.13, 1, 1],
        [0, -0.13],
      ],
      6,
      { minSeg: 6, crease: 20 },
    );
    g.pop();
    g.tint([1, 1, 1]);
  }
}
function numberPlate(g) {
  const x0 = doorX(0) - 0.03,
    hw = 0.3,
    hh = 0.16;
  g.m(MAT.SMOKEBOX, 4);
  g.mat[2] = K.dog;
  g.box([x0 + 0.01, 0, 0], [0.06, hh * 1.6, hw * 1.6], 0.01);
  g.push(xfBasis([0, 0, -1], [0, 1, 0], [1, 0, 0], [x0 + 0.04, 0, 0]));
  const rr = (a, b, c) => [
    [-a + c, -b],
    [a - c, -b],
    [a, -b + c],
    [a, b - c],
    [a - c, b],
    [-a + c, b],
    [-a, b - c],
    [-a, -b + c],
  ];
  g.m(MAT.BRASS, 0);
  g.tint([1, 1, 1]);
  g.mat[2] = K.bright;
  g.extrude(rr(hw, hh, 0.04), 0, 0.03, 0.008);
  g.m(MAT.PAINT, 2);
  g.tint(0.4, 0.1, 0.08);
  g.mat[2] = K.red;
  g.extrude(rr(hw - 0.025, hh - 0.025, 0.03), 0.02, 0.034, 0);
  g.m(MAT.PAINT, 2);
  g.mat[2] = K.letter;
  g.push(xfT(0, 0, 0.034));
  castNumber(g, '487', 0.19, 0.012, 0.085);
  g.pop();
  g.pop();
  g.tint([1, 1, 1]);
  g.mat[2] = 0;
}
