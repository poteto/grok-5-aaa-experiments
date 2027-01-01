//
import { MAT } from '../mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfS, xfMul, xfBasis, lerp, circlePts } from '../geo.js';
import { RAIL_C, latheZ, latheX } from '../parts.js';
import { CB } from '../carKit.js';
import { M, bx, rod, nut, rivet, extrudeX, q, qh, TAU, PI, shade } from './kit.js';

//
/*                                                                               */
export function wheel(g, R, o = {}) {
  const segs = o.segs || 26;
  const zi = -0.068,
    zo = 0.068;
  const lod = g.lod;
  //
  const fl = 0.028;
  const tread =
    lod === 2
      ? [
          [R + fl, zi],
          [R, zi + 0.03],
          [R - 0.004, zo],
        ]
      : lod === 1
        ? [
            [R + fl - 0.004, zi],
            [R + fl, zi + 0.012],
            [R + 0.004, zi + 0.034],
            [R - 0.002, 0.0],
            [R - 0.01, zo],
          ]
        : [
            [R + fl - 0.004, zi],
            [R + fl, zi + 0.01],
            [R + fl - 0.008, zi + 0.022],
            [R + 0.006, zi + 0.032],
            [R + 0.001, zi + 0.045],
            [R - 0.002, 0.0],
            [R - 0.01, zo],
          ];
  g.m(MAT.TIRE, 0).tint(1, 1, 1);
  //
  treadLathe(g, tread, segs, R);
  //
  g.m(MAT.PAINT, 3).tint(o.tint || [0.17, 0.14, 0.12]);
  const hubR = 0.12;
  let body;
  if (lod === 2) {
    body = [
      [0, -0.08],
      [R + fl, zi],
    ];
    latheZ(g, body, segs, { rRef: R });
    latheZ(
      g,
      [
        [R - 0.004, zo],
        [R - 0.06, zo],
        [hubR, 0.03],
        [0, 0.08],
      ],
      segs,
      { rRef: R },
    );
    return;
  }
  const rIn = R - 0.055;
  //
  const back =
    lod === 0
      ? [
          [0.07, -0.1],
          [hubR, -0.1, 1],
          [hubR + 0.03, -0.045],
          [rIn - 0.06, -0.02],
          [rIn, -0.06, 1],
          [R + fl - 0.004, zi],
        ]
      : [
          [0.07, -0.1],
          [hubR, -0.09],
          [rIn, -0.03],
          [R + fl - 0.004, zi],
        ];
  latheZ(g, back, segs, { rRef: R, crease: 50 });
  //
  const front =
    lod === 0
      ? [
          [R - 0.01, zo],
          [rIn + 0.004, zo, 1],
          [rIn - 0.012, zo - 0.03],
          [rIn - 0.07, 0.012],
          [hubR + 0.07, 0.0],
          [hubR + 0.02, 0.025],
          [hubR, 0.085, 1],
          [hubR - 0.01, 0.095],
          [0.0, 0.1],
        ]
      : [
          [R - 0.01, zo],
          [rIn, zo, 1],
          [rIn - 0.03, 0.02],
          [hubR + 0.02, 0.01],
          [hubR, 0.09, 1],
          [0, 0.1],
        ];
  latheZ(g, front, segs, { rRef: R, crease: 50 });
  if (lod === 0 && o.ribs !== false) {
    //
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const c = Math.cos(a),
        s = Math.sin(a);
      g.beam(
        [c * (hubR + 0.01), s * (hubR + 0.01), 0.03],
        [c * (rIn - 0.04), s * (rIn - 0.04), 0.018],
        0.022,
        0.022,
        0,
        { up: [0, 0, 1] },
      );
    }
  }
}

function treadLathe(g, prof, segs, R) {
  segs = g.seg(segs, 8);
  const n = prof.length;
  const base = g.nv;
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let k = 0; k < n; k++) {
      const [r, z] = prof[k];
      const p0 = prof[Math.max(0, k - 1)],
        p1 = prof[Math.min(n - 1, k + 1)];
      const dr = p1[0] - p0[0],
        dz = p1[1] - p0[1],
        l = Math.hypot(dr, dz) || 1;
      const nr = dz / l,
        nz = -dr / l;
      g.v([ca * r, sa * r, z], [ca * nr, sa * nr, nz], a * R, k / (n - 1));
    }
  }
  for (let s = 0; s < segs; s++)
    for (let k = 0; k < n - 1; k++) {
      const i = base + s * n + k;
      g.quad(i, i + n, i + n + 1, i + 1);
    }
}

export function wheelset(g, R, o = {}) {
  for (const side of [1, -1]) {
    g.push(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfS(1, 1, -1)));
    wheel(g, R, o);
    g.pop();
  }
  g.m(MAT.IRON, 0).tint(0.8, 0.75, 0.7);
  const segs = g.lod === 0 ? 10 : 6;
  latheZ(
    g,
    g.lod === 0
      ? [
          [0.07, -0.66],
          [0.085, -0.6],
          [0.075, -0.4],
          [0.075, 0.4],
          [0.085, 0.6],
          [0.07, 0.66],
        ]
      : [
          [0.075, -0.66],
          [0.075, 0.66],
        ],
    segs,
  );
  if (g.lod < 2)
    for (const s of [-1, 1]) {
      g.push(xfT(0, 0, s * 0.88));
      latheZ(
        g,
        [
          [0.06, -0.06],
          [0.06, 0.06],
        ],
        8,
      );
      g.pop();
    }
}

//
function journalBox(g, x, y, z, o = {}) {
  //
  M.iron(g, 0, o.tint || [0.85, 0.8, 0.75]);
  const w = 0.13,
    h = 0.14;
  if (g.lod === 2) {
    bx(g, x - w, y - h, z - 0.1, x + w, y + h, z + 0.12, 0);
    return;
  }
  bx(g, x - w, y - h, z - 0.1, x + w, y + h, z + 0.1, 0.02);
  //
  g.push(xfMul(xfT(x, y + 0.0, z + 0.1), xfRX(-0.25)));
  bx(g, -0.1, -0.12, 0, 0.1, 0.1, 0.035, 0.012);
  if (g.lod === 0) {
    bx(g, -0.06, 0.08, 0.0, 0.06, 0.12, 0.05, 0.008); //
    bx(g, -0.03, -0.04, 0.035, 0.03, 0.03, 0.045, 0.004); //
  }
  g.pop();
  if (g.lod === 0) {
    //
    bx(g, x - w - 0.01, y + h - 0.01, z - 0.11, x + w + 0.01, y + h + 0.015, z + 0.11, 0.005);
  }
}

function coil(g, x, z, r, y0, y1, turns = 4.5, wire = 0.014) {
  M.iron(g, 0, [0.8, 0.75, 0.7]);
  if (g.lod > 0) {
    g.push(xfT(x, 0, z));
    g.cyl(r + wire, y0, y1, 8, { b: 0, caps: false });
    g.pop();
    return;
  }
  const n = Math.ceil(turns * 6);
  const path = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = u * turns * TAU;
    path.push([x + Math.cos(a) * r, y0 + wire + (y1 - y0 - 2 * wire) * u, z + Math.sin(a) * r]);
  }
  g.tube(path, wire, 4, { caps: false, minSeg: 3 });
}

function brakeRigging(g, wb, R, outside = false) {
  //
  M.iron(g, 1, [0.75, 0.7, 0.65]);
  for (const sx of [-1, 1]) {
    const bxp = sx * (wb / 2 + (outside ? 1 : -1) * (R + 0.07));
    if (g.lod === 2) {
      bx(g, bxp - 0.03, R - 0.08, -0.8, bxp + 0.03, R, 0.8, 0);
      continue;
    }
    bx(g, bxp - 0.03, R - 0.1, -0.85, bxp + 0.03, R - 0.02, 0.85, 0.008);
    for (const sz of [-1, 1]) {
      const z = sz * RAIL_C;
      //
      const dir = outside ? -sx : sx; //
      g.push(xfT(bxp + dir * 0.035, R - 0.04, z));
      bx(g, -0.035, -0.16, -0.04, 0.035, 0.16, 0.04, 0.012);
      g.pop();
      if (g.lod === 0) rod(g, [bxp, R - 0.02, sz * 0.62], [bxp - dir * 0.05, R + 0.3, sz * 0.62], 0.012, 4);
    }
  }
  if (g.lod === 0) {
    //
    rod(g, [-wb / 2 + R + 0.07, R - 0.15, 0.1], [wb / 2 - R - 0.07, R - 0.15, 0.1], 0.014, 5);
    for (const sx of [-1, 1]) {
      const bxp = sx * (wb / 2 - R - 0.07);
      g.beam([bxp, R - 0.18, 0.1], [bxp - sx * 0.08, R + 0.3, 0.1], 0.02, 0.06, 0.003, { up: [0, 0, 1] });
    }
  }
}

/*                                                 */
function barPath(g, pts, z, w, t) {
  const path = pts.map((p) => [p[0], p[1], z]);
  g.sweep(
    path,
    [
      [-w / 2, -t / 2],
      [w / 2, -t / 2],
      [w / 2, t / 2],
      [-w / 2, t / 2],
    ],
    { closedSec: true, up: [0, 1, 0], crease: 20 },
  );
}

//
export function archbarTruck(g, wb, R, o = {}) {
  const h = wb / 2,
    zs = 0.99;
  o = { tint: [1, 0.95, 0.9], ...o };
  const topY = R + 0.36; //
  const jbTop = R + 0.155,
    jbBot = R - 0.155;
  const lowY = R - 0.25; //
  const col = 0.25;
  const tint = o.tint || [0.85, 0.78, 0.72];
  for (const s of [1, -1]) {
    g.push(s > 0 ? xfT(0, 0, 0) : xfS(1, 1, -1));
    M.iron(g, 0, tint);
    const t = 0.032,
      w = 0.11;
    //
    barPath(
      g,
      [
        [-h - 0.17, jbTop + t / 2],
        [-h + 0.15, jbTop + t / 2],
        [-col - 0.04, topY],
        [col + 0.04, topY],
        [h - 0.15, jbTop + t / 2],
        [h + 0.17, jbTop + t / 2],
      ],
      zs,
      w,
      t,
    );
    //
    barPath(
      g,
      [
        [-h - 0.17, jbBot - t / 2],
        [-h + 0.15, jbBot - t / 2],
        [-col - 0.04, lowY],
        [col + 0.04, lowY],
        [h - 0.15, jbBot - t / 2],
        [h + 0.17, jbBot - t / 2],
      ],
      zs,
      w,
      t,
    );
    //
    if (g.lod < 2)
      barPath(
        g,
        [
          [-h - 0.17, jbBot - t * 1.5],
          [-h + 0.15, jbBot - t * 1.5],
          [-h + 0.3, lowY - t],
          [h - 0.3, lowY - t],
          [h - 0.15, jbBot - t * 1.5],
          [h + 0.17, jbBot - t * 1.5],
        ],
        zs,
        w * 0.9,
        t * 0.8,
      );
    //
    for (const sx of [-1, 1]) {
      bx(g, sx * col - 0.035, lowY, zs - 0.05, sx * col + 0.035, topY, zs + 0.05, 0.008);
      if (g.lod === 0) {
        M.iron(g, 0);
        rod(g, [sx * col, lowY - 0.07, zs], [sx * col, topY + 0.05, zs], 0.016, 6);
        nut(g, [sx * col, topY + t / 2, zs], [0, 1, 0], 0.03, false);
        nut(g, [sx * col, lowY - t * 1.4, zs], [0, -1, 0], 0.03, false);
        M.iron(g, 0, tint);
      }
    }
    //
    for (const sx of [-1, 1]) {
      journalBox(g, sx * h, R, zs);
      if (g.lod === 0) {
        M.iron(g, 0);
        for (const dx of [-0.1, 0.1]) {
          nut(g, [sx * h + dx, jbTop + t, zs], [0, 1, 0], 0.022, false);
          nut(g, [sx * h + dx, jbBot - t * 2, zs], [0, -1, 0], 0.022, false);
        }
      }
    }
    //
    for (const dx of [-0.09, 0.09])
      for (const dz of g.lod === 0 ? [-0.065, 0.065] : [0]) {
        if (dz < 0) {
          M.iron(g, 0, [0.8, 0.75, 0.7]);
          g.push(xfT(dx, 0, zs + dz));
          g.cyl(0.064, lowY + 0.05, R + 0.1, 8, { b: 0, caps: false });
          g.pop();
        } else coil(g, dx, zs + dz, 0.05, lowY + 0.05, R + 0.1);
      }
    g.pop();
  }
  truckCentre(g, R, lowY, o);
  brakeRigging(g, wb, R);
}

function truckCentre(g, R, lowY, o) {
  //
  M.iron(g, 0, [0.95, 0.9, 0.85]);
  bx(g, -0.16, lowY + 0.015, -1.06, 0.16, lowY + 0.05, 1.06, 0.006);
  const by0 = R + 0.1,
    by1 = R + 0.3;
  if (g.lod === 2) {
    bx(g, -0.15, by0, -1.05, 0.15, by1, 1.05, 0);
    return;
  }
  //
  const sec = [
    [-1.07, by0],
    [1.07, by0],
    [1.07, by1 - 0.04],
    [0.5, by1],
    [-0.5, by1],
    [-1.07, by1 - 0.04],
  ];
  extrudeX(g, sec, -0.14, 0.14, 0.01);
  M.iron(g, 0);
  g.cyl(0.17, by1, by1 + 0.04, 14, { b: 0.005 });
  for (const s of [-1, 1]) bx(g, -0.08, by1 - 0.01, s * 0.62 - 0.06, 0.08, by1 + 0.03, s * 0.62 + 0.06, 0.005);
}

//
export function castTruck(g, wb, R, o = {}) {
  const h = wb / 2,
    zs = 0.99;
  const tint = o.tint || [1, 0.95, 0.9];
  const topY = R + 0.34,
    lowY = R - 0.25;
  for (const s of [1, -1]) {
    g.push(s > 0 ? xfT(0, 0, 0) : xfS(1, 1, -1));
    M.iron(g, 0, tint);
    //
    const top = [
      [-h - 0.18, R + 0.15],
      [-h + 0.16, R + 0.15],
      [-0.3, topY - 0.08],
      [0.3, topY - 0.08],
      [h - 0.16, R + 0.15],
      [h + 0.18, R + 0.15],
      [h + 0.18, R + 0.22],
      [h - 0.12, R + 0.24],
      [0.32, topY],
      [-0.32, topY],
      [-h + 0.12, R + 0.24],
      [-h - 0.18, R + 0.22],
    ];
    g.extrude(top, zs - 0.055, zs + 0.055, 0.015);
    //
    for (const sx of [-1, 1]) {
      const d = [
        [sx * (h - 0.14), R + 0.16],
        [sx * (h - 0.16), R + 0.02],
        [sx * 0.36, lowY - 0.02],
        [sx * 0.28, lowY - 0.02],
        [sx * 0.28, lowY + 0.08],
        [sx * (h - 0.3), R + 0.16],
      ];
      g.extrude(sx > 0 ? d : d.slice().reverse(), zs - 0.045, zs + 0.045, 0.012);
      bx(g, sx * 0.27 - 0.04, lowY, zs - 0.05, sx * 0.27 + 0.04, topY - 0.05, zs + 0.05, 0.012);
    }
    bx(g, -0.36, lowY - 0.03, zs - 0.06, 0.36, lowY + 0.05, zs + 0.06, 0.012);
    for (const sx of [-1, 1]) journalBox(g, sx * h, R, zs);
    for (const dx of [-0.1, 0.1])
      for (const dz of g.lod === 0 ? [-0.06, 0.06] : [0]) {
        if (dz < 0) {
          M.iron(g, 0, [0.8, 0.75, 0.7]);
          g.push(xfT(dx, 0, zs + dz));
          g.cyl(0.064, lowY + 0.05, R + 0.1, 8, { b: 0, caps: false });
          g.pop();
        } else coil(g, dx, zs + dz, 0.05, lowY + 0.05, R + 0.1);
      }
    if (g.lod === 0) coil(g, 0, zs, 0.05, lowY + 0.05, R + 0.1);
    g.pop();
  }
  truckCentre(g, R, lowY, o);
  brakeRigging(g, wb, R);
}

//
export function coachTruck(g, wb, R, o = {}) {
  const h = wb / 2,
    zs = 1.0;
  const paint = o.paint || [0.12, 0.12, 0.11];
  const fy0 = R + 0.25,
    fy1 = R + 0.4; //
  const L = h + 0.4;
  for (const s of [1, -1]) {
    g.push(s > 0 ? xfT(0, 0, 0) : xfS(1, 1, -1));
    //
    M.wood(g, paint, 2);
    bx(g, -L, fy0, zs - 0.06, L, fy1, zs + 0.06, 0.012, { grain: 0 });
    M.paint(g, paint, 1);
    if (g.lod < 2) {
      bx(g, -L - 0.01, fy1, zs - 0.065, L + 0.01, fy1 + 0.015, zs + 0.065, 0.004);
      bx(g, -L - 0.01, fy0 - 0.012, zs - 0.065, L + 0.01, fy0, zs + 0.065, 0.004);
    }
    if (g.lod === 0) {
      for (const sx of [-1, 1])
        bx(g, sx * L - 0.012, fy0 - 0.012, zs - 0.066, sx * L + 0.012, fy1 + 0.015, zs + 0.066, 0.003);
      for (let x = -L + 0.12; x < L - 0.05; x += 0.3) {
        nut(g, [x, fy0 + 0.04, zs + 0.06], [0, 0, 1], 0.013);
        nut(g, [x, fy1 - 0.04, zs + 0.06], [0, 0, 1], 0.013);
      }
    }
    for (const sx of [-1, 1]) {
      //
      M.iron(g, 0, [1, 0.97, 0.93]);
      if (g.lod === 2) bx(g, sx * h - 0.195, R + 0.14, zs - 0.05, sx * h + 0.195, fy0, zs + 0.05, 0);
      else
        for (const dx of [-0.165, 0.165]) {
          bx(g, sx * h + dx - 0.03, R - 0.2, zs - 0.05, sx * h + dx + 0.03, fy0, zs + 0.05, 0.008);
          if (g.lod === 0)
            bx(g, sx * h + dx - 0.045, fy0 - 0.06, zs - 0.055, sx * h + dx + 0.045, fy0, zs + 0.055, 0.005);
        }
      if (g.lod < 2) bx(g, sx * h - 0.22, R - 0.23, zs - 0.04, sx * h + 0.22, R - 0.19, zs + 0.04, 0.005);
      journalBox(g, sx * h, R, zs);
    }
    //
    M.iron(g, 0, [1, 0.97, 0.93]);
    const eqY = R - 0.13,
      ez = zs - 0.1;
    barPath(
      g,
      [
        [-h - 0.05, R + 0.18],
        [-h + 0.13, R + 0.18],
        [-h + 0.36, eqY],
        [h - 0.36, eqY],
        [h - 0.13, R + 0.18],
        [h + 0.05, R + 0.18],
      ],
      ez,
      0.05,
      0.085,
    );
    //
    for (const sx of [-1, 1]) {
      const x = sx * (h - 0.52);
      coil(g, x, ez + 0.03, 0.062, eqY + 0.045, fy0 - 0.01, 4, 0.016);
      if (g.lod === 0) {
        M.iron(g, 0);
        bx(g, x - 0.085, eqY + 0.035, ez - 0.06, x + 0.085, eqY + 0.05, ez + 0.12, 0.004);
        bx(g, x - 0.085, fy0 - 0.015, ez - 0.06, x + 0.085, fy0, ez + 0.12, 0.004);
      }
    }
    //
    M.iron(g, 0, [0.9, 0.86, 0.82]);
    const sy0 = R - 0.02,
      sy1 = R + 0.17;
    if (g.lod === 2) bx(g, -0.15, sy0, zs - 0.12, 0.15, sy1, zs - 0.02, 0);
    else {
      const nl = g.lod === 0 ? 5 : 3;
      for (let i = 0; i < nl; i++) {
        const t = i / (nl - 1);
        const y = lerp(sy0, sy1, t);
        const w = 0.15 - Math.abs(t - 0.5) * 0.08;
        bx(g, -w, y - 0.012, zs - 0.14, w, y + 0.012, zs - 0.01, 0);
      }
      bx(g, -0.04, sy0 - 0.015, zs - 0.15, 0.04, sy1 + 0.015, zs, 0.004);
    }
    //
    M.iron(g, 0, [1, 0.97, 0.93]);
    bx(g, -0.17, sy1 + 0.01, zs - 0.16, 0.17, fy0 - 0.012, zs + 0.02, 0.006);
    bx(g, -0.17, sy0 - 0.04, zs - 0.16, 0.17, sy0 - 0.012, zs + 0.02, 0.004);
    //
    if (g.lod === 0)
      for (const sx of [-1, 1]) bx(g, sx * 0.2 - 0.015, sy0 - 0.04, zs - 0.02, sx * 0.2 + 0.015, fy0, zs + 0.02, 0);
    g.pop();
  }
  //
  M.wood(g, paint, 2);
  for (const sx of [-1, 1]) {
    bx(g, sx * L - 0.06, fy0 + 0.02, -zs, sx * L + 0.06, fy1 - 0.02, zs, 0.01);
    if (g.lod < 2) bx(g, sx * 0.3 - 0.05, fy0, -zs, sx * 0.3 + 0.05, fy1, zs, 0.01);
  }
  M.iron(g, 0, [1, 0.97, 0.93]);
  if (g.lod < 2) bx(g, -0.16, R - 0.06, -0.9, 0.16, R - 0.035, 0.9, 0.006); //
  bx(g, -0.17, R + 0.18, -0.9, 0.17, R + 0.36, 0.9, 0.012); //
  g.cyl(0.18, R + 0.36, R + 0.42, 12, { b: 0.005 });
  brakeRigging(g, wb, R, false);
}

/*                                                      */
export function truckTop(kind, R) {
  return kind === 'coach' ? R + 0.42 : R + 0.34;
}

/*                                                      */
export function runningGear(g, spec, kind, o = {}) {
  for (const [b, wi] of [
    [CB.truckF, 0],
    [CB.truckR, 2],
  ]) {
    g.setBone(b);
    if (kind === 'archbar') archbarTruck(g, spec.truckWB, spec.wheelR, o);
    else if (kind === 'cast') castTruck(g, spec.truckWB, spec.wheelR, o);
    else coachTruck(g, spec.truckWB, spec.wheelR, o);
    for (let k = 0; k < 2; k++) {
      g.setBone(CB.wheels[wi + k]);
      wheelset(g, spec.wheelR, o.wheel || {});
    }
  }
  g.setBone(CB.body);
}
