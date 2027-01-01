//
import { MAT } from '../mats.js';
import { xfT, xfRY, xfMul, lerp } from '../geo.js';
import {
  M,
  bx,
  wbox,
  rod,
  nut,
  rivet,
  rivetRow,
  q,
  qh,
  stripX,
  capX,
  extrudeX,
  board,
  siding,
  grab,
  ladderW,
  stirrup,
  PI,
  shade,
  rng,
  endFrame,
  sideFrame,
  brakeWheel,
  polyW,
} from './kit.js';
import { brakeStaff } from './underframe.js';

/*                                                                        */
export function freightRoofSection(hw, eave, rise, ov = 0.06, n = 6, arch = 0.3) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; //
    const z = lerp(hw + ov, 0, t);
    const y = eave + rise * ((1 - arch) * t + arch * Math.sin((t * PI) / 2));
    pts.push([z, y]);
  }
  return pts.concat(
    pts
      .slice(0, -1)
      .reverse()
      .map((p) => [-p[0], p[1]]),
  );
}

/* 
                                                                                               
                       
 */
export function freightRoof(g, x0, x1, o) {
  const sec = freightRoofSection(o.hw, o.eave, o.rise, o.ov ?? 0.07, g.lod === 2 ? 2 : 6, o.arch ?? 0.3);
  const th = 0.06;
  const ridge = o.eave + o.rise;
  if (o.kind === 'wood') M.wood(g, o.color || [0.3, 0.12, 0.08], 2);
  else M.roof(g, 1, o.color || [1, 1, 1]);
  const nx = g.lod === 0 ? Math.ceil((x0 - x1) / 1.0) : 1;
  stripX(g, sec, x1, x0, { nx, crease: 30 });
  //
  if (g.lod === 0 && o.kind !== 'wood') {
    const pitch = o.seam ?? 0.9;
    for (let x = x1 + pitch * 0.5; x < x0 - 0.2; x += pitch) {
      const s2 = sec.map((p) => [p[0], p[1] + 0.012]);
      stripX(g, s2, x - 0.015, x + 0.015, { crease: 30 });
      for (const sx of [-1, 1]) {
        const s3 = sec.map((p) => [p[0], p[1]]);
        for (let k = 0; k < sec.length - 1; k++) {
          const a = s3[k],
            b = s3[k + 1];
          qh(
            g,
            [x + sx * 0.015, a[1], a[0]],
            [x + sx * 0.015, b[1], b[0]],
            [x + sx * 0.015, b[1] + 0.012, b[0]],
            [x + sx * 0.015, a[1] + 0.012, a[0]],
            [sx, 0, 0],
            (p) => [p[2], p[1]],
          );
        }
      }
    }
  }
  //
  const under = sec.map((p) => [p[0] * 0.99, p[1] - th]);
  M.wood(g, o.fascia || [0.25, 0.1, 0.07], 2);
  stripX(g, under, x1, x0, { flip: true, crease: 30 });
  for (const s of [-1, 1]) {
    const ze = s * (o.hw + (o.ov ?? 0.07));
    bx(g, x1, o.eave - th - 0.03, ze - 0.012, x0, o.eave + 0.012, ze + 0.012, 0.005, { grain: 0 });
  }
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ])
    capX(g, sec.concat(under.slice().reverse()), x, dir);
  //
  return { sec, ridge };
}

/*                                                                                           */
export function gable(g, hw, eave, sec, color, sub = 0) {
  const P = [
    [-hw, eave - 0.02],
    [hw, eave - 0.02],
  ];
  for (const p of sec) {
    const u = Math.max(-hw, Math.min(hw, p[0]));
    P.push([u, Math.max(eave - 0.02, p[1] - 0.03)]);
  }
  //
  const Q = P.filter((p, i) => i === 0 || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 1e-4);
  M.wood(g, color, sub);
  polyW(g, Q, 0, sub === 1 ? (p) => [p[0], p[1]] : (p) => [p[1], p[0]]);
}

/*                                              */
export function roofWalk(g, x0, x1, y, o = {}) {
  const w = o.w ?? 0.6;
  const R = rng(o.seed || 2);
  const n = 3;
  const pw = w / n;
  for (let i = 0; i < n; i++) {
    const z0 = -w / 2 + i * pw + 0.012,
      z1 = z0 + pw - 0.024;
    if (g.lod === 0) {
      //
      let x = x1;
      while (x < x0 - 0.01) {
        const L = Math.min(x0 - x, 2.5 + R() * 3);
        M.roof(g, 2, shade([1, 0.97, 0.92], 0.8 + R() * 0.35));
        bx(g, x + 0.004, y, z0, x + L - 0.004, y + 0.04, z1, 0.006, { grain: 0 });
        x += L;
      }
    } else {
      M.roof(g, 2, [0.95, 0.92, 0.88]);
      bx(g, x1, y, z0, x0, y + 0.04, z1, 0, { grain: 0 });
    }
  }
  //
  if (g.lod < 2) {
    M.wood(g, [0.2, 0.15, 0.12], 2);
    const pitch = o.pitch ?? 1.2;
    const ns = Math.max(1, Math.round((x0 - x1 - 0.3) / pitch));
    for (let i = 0; i <= ns; i++) {
      const x = lerp(x1 + 0.15, x0 - 0.15, i / ns);
      //
      const d = o.drop ?? 0.16;
      extrudeX(
        g,
        [
          [-w / 2, y - d],
          [w / 2, y - d],
          [w / 2, y],
          [-w / 2, y],
        ],
        x - 0.04,
        x + 0.04,
        0,
      );
    }
  }
}

/*                                                              */
export function latWalk(g, x, z0, z1, y0, y1) {
  if (g.lod === 2) return;
  M.roof(g, 2, [0.9, 0.88, 0.85]);
  for (let i = 0; i < 3; i++) {
    const xa = x - 0.3 + i * 0.2 + 0.01;
    g.beam([xa + 0.09, y0, z0], [xa + 0.09, y1, z1], 0.17, 0.035, 0.005, { up: [0, 1, 0] });
  }
}

/*                                                                                      */
export function endLadder(g, u, y0, y1, o = {}) {
  M.iron(g, o.mat ?? 1, [0.85, 0.8, 0.75]);
  ladderW(g, u, y0, y1, 0.48, 0.4, { d: 0.08 });
}

/*                                                                      */
export function brakeStep(g, u, y, o = {}) {
  M.bare(g, [0.8, 0.75, 0.7], 0, 4);
  wbox(g, u - 0.4, y - 0.04, u + 0.4, y, 0, 0.28, 0.006, { grain: 0 });
  M.iron(g, 1);
  if (g.lod < 2)
    for (const s of [-0.3, 0.3])
      g.beam([u + s, y - 0.04, 0.25], [u + s, y - 0.35, 0.0], 0.03, 0.01, 0.002, { up: [1, 0, 0] });
}

/*                                                                                                   */
export function freightDoor(g, u0, v0, u1, v1, o = {}) {
  const col = o.color;
  const dir = o.dir ?? 1;
  const w = u1 - u0;
  const R = rng(o.seed || 5);
  const open = o.open ?? 0;
  //
  M.wood(g, shade(col, 0.55), 2);
  const depth = o.depth ?? 0.1;
  {
    const r = (a, b, c, d, n) => qh(g, a, b, c, d, n, (p) => [p[0] + p[1], p[2]]);
    r([u0, v0, 0], [u0, v1, 0], [u0, v1, -depth], [u0, v0, -depth], [1, 0, 0]);
    r([u1, v0, 0], [u1, v1, 0], [u1, v1, -depth], [u1, v0, -depth], [-1, 0, 0]);
    r([u0, v1, 0], [u1, v1, 0], [u1, v1, -depth], [u0, v1, -depth], [0, -1, 0]);
    r([u0, v0, 0], [u1, v0, 0], [u1, v0, -depth], [u0, v0, -depth], [0, 1, 0]);
  }
  if (open > 0) interiorShell(g, u0, v0, u1, v1, o.inner ?? 2.6);
  const du = open * w * dir;
  const d0 = u0 - 0.06 + du,
    d1 = u1 + 0.06 + du;
  const dw = 0.025;
  const t = 0.05;
  //
  if (o.style === 'flat') {
    M.wood(g, col, 1);
    wbox(g, d0, v0 - 0.02, d1, v1 + 0.03, dw, dw + t, 0.006, { grain: 0 });
  } else {
    const nb = Math.max(4, Math.round((d1 - d0) / (o.bw ?? 0.13)));
    for (let i = 0; i < nb; i++) {
      const a = lerp(d0, d1, i / nb),
        b = lerp(d0, d1, (i + 1) / nb);
      M.wood(g, shade(col, 0.9 + R() * 0.15), g.lod === 0 ? 2 : 0, i);
      if (g.lod === 0)
        board(g, 'v', a, b, v0 - 0.02, v1 + 0.03, dw + t, { c: 0.006, sides: i === 0 || i === nb - 1, depth: t });
      else if (i === 0) {
        M.wood(g, col, 0);
        wbox(g, d0, v0 - 0.02, d1, v1 + 0.03, dw, dw + t, 0, { grain: 1 });
      }
    }
    if (g.lod === 0) {
      M.wood(g, shade(col, 0.7), 2);
      wbox(g, d0, v0 - 0.02, d1, v1 + 0.03, dw, dw + t - 0.008, 0, { skip: '+z' });
    }
  }
  //
  M.wood(g, shade(col, o.frameShade ?? 0.92), 2);
  const fr = 0.1;
  const fz = dw + t;
  {
    wbox(g, d0, v0 - 0.02, d0 + fr, v1 + 0.03, fz, fz + 0.025, 0.005, { grain: 1 });
    wbox(g, d1 - fr, v0 - 0.02, d1, v1 + 0.03, fz, fz + 0.025, 0.005, { grain: 1 });
    wbox(g, d0 + fr, v1 + 0.03 - fr, d1 - fr, v1 + 0.03, fz, fz + 0.025, 0.005, { grain: 0 });
    wbox(g, d0 + fr, v0 - 0.02, d1 - fr, v0 - 0.02 + fr, fz, fz + 0.025, 0.005, { grain: 0 });
    const my = (v0 + v1) / 2;
    wbox(g, d0 + fr, my - fr / 2, d1 - fr, my + fr / 2, fz, fz + 0.025, 0.005, { grain: 0 });
    if (g.lod < 2) {
      g.beam([d0 + fr, v0 + fr, fz + 0.012], [d1 - fr, my - fr / 2, fz + 0.012], 0.09, 0.025, 0.004, { up: [0, 0, 1] });
      g.beam([d0 + fr, my + fr / 2, fz + 0.012], [d1 - fr, v1 - fr, fz + 0.012], 0.09, 0.025, 0.004, { up: [0, 0, 1] });
    }
  }
  //
  M.iron(g, 1, [0.85, 0.8, 0.75]);
  const t0 = dir > 0 ? u0 - 0.15 : u0 - w - 0.15,
    t1 = dir > 0 ? u1 + w + 0.15 : u1 + 0.15;
  //
  wbox(g, t0, v1 + 0.1, t1, v1 + 0.2, 0, 0.13, 0.006);
  if (g.lod < 2) wbox(g, t0, v1 + 0.06, t1, v1 + 0.1, 0.1, 0.13, 0.003);
  for (const hu of [d0 + 0.25, d1 - 0.25]) {
    wbox(g, hu - 0.04, v1 - 0.15, hu + 0.04, v1 + 0.12, fz, fz + 0.012, 0.003);
    if (g.lod === 0) {
      nut(g, [hu, v1 - 0.1, fz + 0.012], [0, 0, 1], 0.015);
      nut(g, [hu, v1 - 0.02, fz + 0.012], [0, 0, 1], 0.015);
    }
  }
  //
  wbox(g, t0, v0 - 0.1, t1, v0 - 0.06, 0, 0.1, 0.004);
  if (g.lod < 2)
    for (const hu of [d0 + 0.3, d1 - 0.3]) wbox(g, hu - 0.05, v0 - 0.08, hu + 0.05, v0 + 0.05, fz, fz + 0.015, 0.003);
  //
  const su = dir > 0 ? t1 : t0;
  wbox(g, su - 0.04, v0 + 0.2, su + 0.04, v1 - 0.2, 0, 0.1, 0.004);
  //
  const hu = dir > 0 ? d0 + 0.2 : d1 - 0.2;
  if (g.lod < 2) {
    M.iron(g, 0);
    grab(g, hu, v0 + 0.9, hu, v0 + 1.3, fz + 0.06, 0.013);
    wbox(g, hu - (dir > 0 ? 0.25 : -0.05), v0 + 1.0, hu + (dir > 0 ? 0.05 : 0.25), v0 + 1.05, fz, fz + 0.015, 0.003);
    //
    const lu = dir > 0 ? u0 - 0.12 : u1 + 0.12;
    wbox(g, lu - 0.04, v0 + 0.95, lu + 0.04, v0 + 1.12, 0, 0.05, 0.004);
  }
}

/*                                                                       */
export function interiorShell(g, u0, v0, u1, v1, depth) {
  g.m(MAT.INTERIOR, 2).tint(0.55, 0.5, 0.45);
  const a = u0 - 3,
    b = u1 + 3,
    top = v1 + 0.3;
  const f = (p0, p1, p2, p3, n) => qh(g, p0, p1, p2, p3, n, (p) => [p[0] + p[2], p[1]]);
  f([a, v0, -depth], [b, v0, -depth], [b, top, -depth], [a, top, -depth], [0, 0, 1]);
  f([a, v0, -0.05], [b, v0, -0.05], [b, v0, -depth], [a, v0, -depth], [0, 1, 0]);
  f([a, top, -0.05], [b, top, -0.05], [b, top, -depth], [a, top, -depth], [0, -1, 0]);
  f([a, v0, -0.05], [a, top, -0.05], [a, top, -depth], [a, v0, -depth], [1, 0, 0]);
  f([b, v0, -0.05], [b, top, -0.05], [b, top, -depth], [b, v0, -depth], [-1, 0, 0]);
}

/*                                                                                         */
export function freightEnd(g, o) {
  //
  const { hw, y0, y1 } = o;
  M.iron(g, 1, [0.85, 0.8, 0.75]);
  if (o.ladderU !== undefined) ladderW(g, o.ladderU, y0 + 0.1, y1, 0.46, 0.42, { d: 0.08, back: o.back });
  //
  if (o.grabU !== undefined)
    for (let i = 0; i < (o.grabs ?? 4); i++)
      grab(g, o.grabU - 0.22, y0 + 0.35 + i * 0.45, o.grabU + 0.22, y0 + 0.35 + i * 0.45, 0.07, 0.011, o.back ?? 0);
  //
  if (g.lod === 0)
    for (const s of [-1, 1]) {
      g.push(xfT(s * (hw - 0.15), y0 - 0.12, 0.0));
      g.push([1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0]);
      g.lathe(
        [
          [0.07, 0],
          [0.07, 0.03],
          [0.04, 0.035],
          [0, 0.02],
        ],
        10,
      );
      g.pop();
      g.pop();
    }
}
