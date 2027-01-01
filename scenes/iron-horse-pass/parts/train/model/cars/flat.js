//
import { MAT } from '../mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp } from '../geo.js';
import { CB } from '../carKit.js';
import {
  M,
  bx,
  wbox,
  rod,
  nut,
  rivet,
  q,
  qh,
  rng,
  shade,
  PI,
  TAU,
  grab,
  stirrup,
  bothSides,
  endFrame,
  sideDecal,
  chain,
  ring,
} from './kit.js';
import { makeSpec, woodUnderframe, airBrake, trainLine, endGear, brakeStaff, LINK } from './underframe.js';
import { runningGear } from './trucks.js';

//
const BARK_U = 0.35,
  BARK_V = 0.5;
/*
 */
export function log(g, xa, xb, y, z, r0, r1, R, o = {}) {
  const lod = g.lod;
  const big = Math.max(r0, r1);
  const nA = lod === 0 ? (big > 0.25 ? 18 : 12) : lod === 1 ? (big > 0.25 ? 10 : 8) : 6;
  const nL = lod === 0 ? Math.max(4, Math.round((xb - xa) / 0.7)) : lod === 1 ? 3 : 1;
  const seed = R() * 100,
    id = Math.floor(R() * 255);
  const bend = (R() - 0.5) * 0.1 * Math.min(1.6, (xb - xa) / 5),
    bendZ = (R() - 0.5) * 0.1;
  const knot = R() * TAU,
    ov = 0.02 + R() * 0.08,
    flare = 0.02 + R() * 0.14;
  const shape = (a) => 1 + ov * Math.cos(a * 2 + seed);
  const rad = (t, a) => {
    const base = lerp(r0, r1, t) * (1 + flare * Math.exp(-(r0 > r1 ? t : 1 - t) * 14));
    const ridge =
      lod === 0
        ? Math.sin(a * 7 + seed + t * 3) * 0.03 +
          Math.sin(a * 5 + seed * 2 + t * 7) * 0.02 +
          Math.sin(t * 23 + a * 3 + seed) * 0.012
        : 0;
    const lump = lod === 0 ? Math.max(0, Math.sin(a * 2 + knot) * Math.sin(t * 9 + seed)) * 0.05 : 0;
    return base * (shape(a) + ridge + lump);
  };
  const nom = (t) => lerp(r0, r1, t) * (1 + flare * Math.exp(-(r0 > r1 ? t : 1 - t) * 14));
  const ctr = (t) => [lerp(xa, xb, t), y + Math.sin(t * PI) * bend, z + Math.sin(t * PI) * bendZ];
  const tint = o.tint || [1, 1, 1];
  const cuts = [0, 1].map(() => ({
    s1: (R() - 0.5) * 0.36,
    s2: (R() - 0.5) * 0.36,
    step: R() < 0.4 ? 0.03 + R() * 0.05 : 0,
    sa: R() * TAU,
    ecc: 0.04 + R() * 0.2,
    ea: R() * TAU,
  }));
  const cutAt = (k, dy, dz) => {
    const c = cuts[k],
      r = nom(k);
    return (
      0.005 +
      Math.hypot(c.s1, c.s2) * r * 1.15 +
      c.s1 * dy +
      c.s2 * dz +
      (c.step && dy * Math.cos(c.sa) + dz * Math.sin(c.sa) > r * 0.25 ? c.step : 0)
    );
  };
  const mat = (m, sub, col) => {
    g.m(m, sub, id).tint(col);
    g.mat[2] = Math.min(255, Math.round((r0 + r1) / 2 / 0.0025));
  };
  mat(MAT.BARK, 0, tint);
  const base = g.nv;
  for (let i = 0; i <= nL; i++) {
    const t = i / nL;
    const c = ctr(t);
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * TAU,
        r = rad(t, a),
        ca = Math.cos(a),
        sa = Math.sin(a);
      g.a2 = [ca * r, sa * r];
      const x =
        lod < 2 && i === 0
          ? c[0] + cutAt(0, ca * r, sa * r)
          : lod < 2 && i === nL
            ? c[0] - cutAt(1, ca * r, sa * r)
            : c[0];
      g.v([x, c[1] + ca * r, c[2] + sa * r], [0, ca, sa], t * (xb - xa) * BARK_U, a * r0 * BARK_V);
    }
  }
  g.a2 = [0, 0];
  for (let i = 0; i < nL; i++)
    for (let k = 0; k < nA; k++) {
      const j = base + i * (nA + 1) + k;
      g.quad(j, j + 1, j + nA + 2, j + nA + 1);
    }
  //
  for (const [t, dir] of [
    [0, -1],
    [1, 1],
  ]) {
    const c = ctr(t),
      C = cuts[t],
      rr = nom(t);
    const et = o.endTint || [1, 1, 1];
    const heart = [et[0] * 0.92, et[1] * 0.84, et[2] * 0.78],
      sap = [et[0], et[1] * 0.98, et[2] * 0.95];
    const pith = [Math.cos(C.ea) * rr * C.ecc, Math.sin(C.ea) * rr * C.ecc];
    const hf = 0.6 + R() * 0.22,
      rimK = 0.89 + R() * 0.05;
    mat(MAT.LOGEND, 0, heart);
    const cut = (dy, dz) => (lod < 2 ? cutAt(t, dy, dz) : 0);
    const fx = (dy, dz) => c[0] - dir * cut(dy, dz);
    const nrm = lod < 2 ? [dir, -C.s1, -C.s2] : [dir, 0, 0];
    const ci = g.v([fx(pith[0], pith[1]), c[1] + pith[0], c[2] + pith[1]], nrm, 0, 0);
    const zones =
      lod === 0
        ? [
            [hf * 0.6, heart],
            [hf, heart],
            [hf + 0.04, sap],
            [1, sap],
          ]
        : [[1, heart]];
    let prev = -1;
    for (const [f, col] of zones) {
      g.tint(col);
      const b0 = g.nv;
      for (let k = 0; k <= nA; k++) {
        const a = (k / nA) * TAU,
          r = rad(t, a) * rimK;
        const wob = f < 1 ? 1 + 0.06 * Math.sin(a * 3 + seed) : 1;
        const dy = lerp(pith[0], Math.cos(a) * r, Math.min(1, f * wob)),
          dz = lerp(pith[1], Math.sin(a) * r, Math.min(1, f * wob));
        g.v([fx(dy, dz), c[1] + dy, c[2] + dz], nrm, (dy - pith[0]) * 0.5, (dz - pith[1]) * 0.5);
      }
      for (let k = 0; k < nA; k++) {
        if (prev < 0) g.tri(ci, b0 + k, b0 + k + 1);
        else g.quad(prev + k, b0 + k, b0 + k + 1, prev + k + 1);
      }
      prev = b0;
    }
    //
    if (lod === 0) {
      mat(MAT.LOGEND, 1, shade(heart, 0.45));
      const nc = Math.floor(R() * 2 + (o.age || 0) * 4);
      for (let i = 0; i < nc; i++) {
        const a = R() * TAU,
          r = rad(t, a) * rimK * (0.55 + R() * 0.45),
          w = 0.015 + R() * 0.03,
          out = R() < 0.5;
        const e = rimK * rad(t, a);
        const pa = (ang, rad_) => [Math.cos(ang) * rad_, Math.sin(ang) * rad_];
        const P3 = out
          ? [[lerp(pith[0], pa(a, e)[0], 0.45), lerp(pith[1], pa(a, e)[1], 0.45)], pa(a - w, e), pa(a + w, e)]
          : [
              [lerp(pith[0], pa(a, rr)[0], r / e), lerp(pith[1], pa(a, rr)[1], r / e)],
              [pith[0] + Math.cos(a + 1.57) * w * 0.5, pith[1] + Math.sin(a + 1.57) * w * 0.5],
              [pith[0] - Math.cos(a + 1.57) * w * 0.5, pith[1] - Math.sin(a + 1.57) * w * 0.5],
            ];
        const v = P3.map((p) =>
          g.v(
            [fx(p[0], p[1]) + dir * 0.003, c[1] + p[0], c[2] + p[1]],
            nrm,
            (p[0] - pith[0]) * 0.5,
            (p[1] - pith[1]) * 0.5,
          ),
        );
        g.tri(v[0], v[1], v[2]);
      }
    }
    mat(MAT.BARK, 1, shade(tint, 0.8));
    const b1 = g.nv;
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * TAU,
        r = rad(t, a),
        ca = Math.cos(a),
        sa = Math.sin(a);
      g.v([fx(ca * r * rimK, sa * r * rimK), c[1] + ca * r * rimK, c[2] + sa * r * rimK], nrm, 0, a);
      g.v([fx(ca * r, sa * r), c[1] + ca * r, c[2] + sa * r], nrm, 0.02, a);
    }
    for (let k = 0; k < nA; k++) {
      const j = b1 + k * 2;
      g.quad(j, j + 1, j + 3, j + 2);
    }
  }
  //
  if (lod === 0 && o.stubs !== false) {
    mat(MAT.BARK, 2, shade(tint, 0.9));
    g.mat[2] = 0;
    const ns = Math.floor(R() * 3);
    for (let i = 0; i < ns; i++) {
      const t = 0.2 + R() * 0.6,
        a = R() * TAU;
      const c = ctr(t),
        r = rad(t, a);
      const d = [0.3 * (R() - 0.5), Math.cos(a), Math.sin(a)];
      const p0 = [c[0], c[1] + Math.cos(a) * r * 0.9, c[2] + Math.sin(a) * r * 0.9];
      const p1 = [p0[0] + d[0] * 0.1, p0[1] + d[1] * 0.08, p0[2] + d[2] * 0.08];
      g.rod(p0, p1, 0.035, 6, { r1: 0.03, b: 0 });
    }
  }
  g.mat[2] = 0;
}

/*                                                                                                  */
function stackLogs(R, inner, fy, top) {
  const pile = [];
  const pick = (k) => Math.min(0.44, Math.max(0.12, k * (0.5 + 1.1 * R() ** 1.3)));
  let z = -inner + 0.02;
  for (;;) {
    let r = pick(0.3);
    if (z + 2 * r > inner) {
      r = (inner - z) / 2;
      if (r < 0.12) break;
    }
    pile.push({ z: z + r, y: fy + r * 0.97, r });
    z += 2 * r + R() * 0.03;
  }
  const sh = (inner - (pile.at(-1).z + pile.at(-1).r)) / 2;
  for (const l of pile) l.z += sh;
  let miss = 0;
  while (miss < 12) {
    const r = pick(0.27 - 0.04 * (pile.length / 8));
    let best = null;
    for (let i = 0; i < pile.length; i++)
      for (let j = i + 1; j < pile.length; j++) {
        const [a, b] = pile[i].z < pile[j].z ? [pile[i], pile[j]] : [pile[j], pile[i]];
        const dz = b.z - a.z,
          dy = b.y - a.y,
          d = Math.hypot(dz, dy),
          ra = (a.r + r) * 0.97,
          rb = (b.r + r) * 0.97;
        if (d < 0.05 || d > ra + rb) continue;
        const al = (ra * ra - rb * rb + d * d) / (2 * d),
          h = Math.sqrt(Math.max(0, ra * ra - al * al));
        const cz = a.z + (dz / d) * al - (dy / d) * h,
          cy = a.y + (dy / d) * al + (dz / d) * h;
        if (cz < a.z || cz > b.z || cy < Math.max(a.y, b.y) || Math.abs(cz) + r > inner + 0.03 || cy + r > top)
          continue;
        if (pile.some((o) => o !== a && o !== b && Math.hypot(o.z - cz, o.y - cy) < (o.r + r) * 0.95)) continue;
        const sc = cy + Math.abs(cz) * 0.15 + R() * 0.12;
        if (!best || sc < best.sc) best = { z: cz, y: cy, r, sc };
      }
    if (best) pile.push(best);
    else miss++;
  }
  return pile;
}

export function buildFlat(g, lod, decals, V = {}) {
  const S = V.spec || spec;
  const L = S.length;
  const endOff = 0.36;
  const x0 = -endOff,
    x1 = -(L - endOff);
  const cxm = (x0 + x1) / 2,
    bodyL = x0 - x1;
  const hw = 1.4,
    fy = 1.27;
  const R = rng(V.seed || 12);
  g.setBone(CB.body);
  const tF = -S.truckF,
    tR = -S.truckR;
  const frameCol = [0.27, 0.17, 0.13];
  woodUnderframe(g, x0, x1, {
    hw: hw - 0.02,
    top: fy - 0.07,
    depth: 0.26,
    truck: [tF, tR],
    kind: 'archbar',
    wheelR: S.wheelR,
    sills: [0.17, 0.6, 1.0, hw - 0.07],
    needles: [cxm + 1.6, cxm - 1.6],
    queen: 0.3,
    truss: [0.6, 1.2],
    seed: 12,
    color: frameCol,
    floor: false,
  });
  airBrake(g, cxm - 0.3, fy - 0.33, { z: 0.38, span: 3.2, hw });
  trainLine(g, x0, x1, fy - 0.38, -0.32);
  //
  const pw = 0.2;
  const n = Math.floor(bodyL / pw);
  for (let i = 0; i < n; i++) {
    const a = x1 + i * (bodyL / n),
      b = a + bodyL / n;
    const worn = R();
    M.bare(g, shade([0.85, 0.8, 0.72], 0.7 + worn * 0.4), 2, i);
    if (g.lod === 0)
      bx(
        g,
        a + 0.006,
        fy - 0.07,
        -hw - 0.02 + (R() - 0.5) * 0.02,
        b - 0.006,
        fy + (R() - 0.5) * 0.006,
        hw + 0.02,
        0.008,
        { grain: 2 },
      );
    else if (i % 4 === 0 || g.lod === 2) {
      if (g.lod === 2 && i > 0) break;
    }
  }
  if (g.lod > 0) {
    M.bare(g, [0.8, 0.75, 0.68], 3, 1);
    bx(g, x1, fy - 0.07, -hw - 0.02, x0, fy, hw + 0.02, 0, { grain: 2 });
  }
  //
  for (const s of [-1, 1]) {
    M.wood(g, frameCol, 2);
    bx(g, x1, fy - 0.36, s * hw - 0.0 - (s < 0 ? 0.03 : 0), x0, fy - 0.07, s * hw + (s > 0 ? 0.03 : 0), 0.006, {
      grain: 0,
    });
  }
  //
  const nSt = 6;
  const stakeX = [];
  for (let i = 0; i < nSt; i++) stakeX.push(lerp(x1 + 0.9, x0 - 0.9, i / (nSt - 1)));
  for (const s of [-1, 1])
    for (const x of stakeX) {
      M.iron(g, 1, [0.85, 0.8, 0.75]);
      const z = s * (hw + 0.03);
      //
      bx(g, x - 0.09, fy - 0.34, Math.min(z, z + s * 0.1), x + 0.09, fy - 0.08, Math.max(z, z + s * 0.1), 0.006, {
        skip: s > 0 ? '-z' : '+z',
      });
      if (g.lod === 0) for (const dx of [-0.06, 0.06]) nut(g, [x + dx, fy - 0.2, z + s * 0.1], [0, 0, s], 0.014);
      //
      const h = 1.55 + R() * 0.2;
      const sk = 0.75 + R() * 0.35,
        ss = Math.floor(R() * 99),
        lean = (R() - 0.5) * 0.04;
      if (V.load) continue;
      M.bare(g, shade([0.62, 0.53, 0.44], sk), 1, ss);
      g.beam([x, fy - 0.36, z + s * 0.05], [x + lean, fy + h, z + s * 0.1], 0.1, 0.09, 0.01, { up: [0, 0, 1] });
    }
  if (V.load) V.load(g, { x0, x1, hw, fy, R, stakeX });
  else {
    //
    const piles = V.piles || 2;
    const pileL = (bodyL - 0.6) / piles;
    const logs = [];
    const inner = hw - 0.02;
    for (let p = 0; p < piles; p++) {
      const px0 = x1 + 0.3 + p * pileL + 0.08,
        px1 = px0 + pileL - 0.16;
      const pile = stackLogs(R, inner, fy, fy + 1.95 + (R() - 0.3) * 0.15);
      for (const l of pile) {
        //
        const len = px1 - px0,
          up = (l.y - fy) / 2;
        const cutA = R() ** 1.6 * (0.35 + 0.09 * len) * (0.6 + 0.6 * up),
          cutB = R() ** 1.6 * (0.35 + 0.09 * len) * (0.6 + 0.6 * up);
        logs.push({
          pile: p,
          xa: px0 + cutA,
          xb: px1 - cutB,
          y: l.y,
          z: l.z,
          r0: l.r,
          r1: l.r * (0.7 + R() * 0.24),
          flip: R() < 0.5,
        });
      }
      (g.deck ||= []).push([px0 + 0.25, px1 - 0.25, inner - 0.08]);
    }
    for (const l of logs) {
      const kind = R(),
        k1 = 0.6 + R() * 0.45;
      const tint = shade(kind < 0.35 ? [1, 0.82, 0.7] : kind < 0.7 ? [0.9, 0.9, 0.93] : [0.82, 0.8, 0.72], k1);
      //
      const age = R() * R() * 0.5 + R() * 0.5,
        fresh = [1, 0.9, 0.76],
        old = [0.58, 0.6, 0.64];
      const endTint = shade(
        fresh.map((v, i) => lerp(v, old[i], age)),
        0.72 + R() * 0.28,
      );
      g.loose('logs' + l.pile, () => {
        if (l.flip) log(g, l.xa, l.xb, l.y, l.z, l.r1, l.r0, R, { tint, endTint, age });
        else log(g, l.xa, l.xb, l.y, l.z, l.r0, l.r1, R, { tint, endTint, age });
      });
    }
    //
    if (g.lod === 0) {
      const Q = rng((V.seed || 12) + 400);
      for (let i = 0; i < 90; i++) {
        const x = lerp(x1 + 0.1, x0 - 0.1, Q()),
          z = (Q() * 2 - 1) * (hw - 0.1),
          k = 0.5 + Q() * 0.5;
        g.m(MAT.BARK, 2, i).tint(k, k * 0.95, k * 0.9);
        g.with(xfMul(xfT(x, fy + 0.008, z), xfRY(Q() * 3)), () =>
          g.box([0, 0, 0], [0.06 + Q() * 0.18, 0.016, 0.03 + Q() * 0.06], 0),
        );
      }
    }
    //
    M.iron(g, 1, [0.8, 0.75, 0.7]);
    if (g.lod < 2) {
      for (const x of stakeX) {
        const near = logs.filter((l) => l.xa < x + 0.3 && l.xb > x - 0.3);
        if (!near.length) continue;
        const sz = hw + 0.1;
        const cand = [
          [-sz, fy + 1.2],
          [sz, fy + 1.2],
        ];
        for (const l of near) {
          const rr = Math.max(l.r0, l.r1) + 0.02;
          for (let k = 0; k <= 12; k++) {
            const a = (k / 12) * PI;
            cand.push([l.z + Math.cos(a) * rr, l.y + Math.sin(a) * rr]);
          }
        }
        cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        //
        const hull = [];
        for (const c of cand) {
          while (hull.length >= 2) {
            const o = hull[hull.length - 2],
              a = hull[hull.length - 1];
            if ((a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]) >= 0) hull.pop();
            else break;
          }
          hull.push(c);
        }
        const pts = hull.map((c) => [x, c[1], c[0]]);
        //
        g.loose(
          'logs' + near[0].pile,
          () => chain(g, pts, 0.1, 0.011),
          (p) => (sz - Math.abs(p[2])) / 0.6,
        );
        //
        if (x === stakeX[1])
          g.loose(
            'tail',
            () => {
              const a = stakeX[1];
              chain(
                g,
                [
                  [a, fy + 1.1, sz + 0.06],
                  [a - 0.03, fy + 0.75, sz + 0.08],
                  [a - 0.04, fy + 0.3, sz + 0.08],
                ],
                0.08,
                0.01,
              );
            },
            (p) => (fy + 1.1 - p[1]) / 0.8,
          );
        //
        if (g.lod === 0) {
          M.iron(g, 0);
          bx(g, x - 0.03, fy + 1.0, sz - 0.02, x + 0.03, fy + 1.25, sz + 0.04, 0.005);
          M.iron(g, 1, [0.8, 0.75, 0.7]);
        }
      }
    }
  }
  //
  brakeStaff(g, x1 + 0.12, fy - 0.45, fy + 1.0, 0.95, { ratchetY: fy + 0.02, r: 0.18 });
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    g.push(endFrame(dir, x));
    M.iron(g, 1, [0.85, 0.8, 0.75]);
    for (const s of [-1, 1]) stirrup(g, s * 1.05, fy - 0.36, 0.45, 0.4, 0.05);
    for (const s of [-1, 1]) grab(g, s * 0.6 - 0.2, fy - 0.2, s * 0.6 + 0.2, fy - 0.2, 0.07);
    g.pop();
  }
  endGear(g, S, x0, x1, { hw, leverY: fy - 0.15 });
  //
  const bay = (i) => (stakeX[i] + stakeX[i + 1]) / 2;
  for (const s of [1, -1]) {
    sideDecal(
      decals,
      s,
      bay(s > 0 ? 0 : nSt - 2),
      fy - 0.215,
      1.2,
      0.15,
      hw + 0.03,
      V.num || 'flatNum',
      [0.7, 0.68, 0.62],
    );
    sideDecal(decals, s, bay(s > 0 ? nSt - 2 : 0), fy - 0.215, 0.7, 0.18, hw + 0.03, 'flatData', [0.7, 0.68, 0.62]);
  }
  runningGear(g, S, 'archbar', { wheel: {} });
}

const spec = makeSpec({ length: 13, truckCentres: 9.36, truckWB: 1.68, wheelR: 0.42 });

export const def = {
  kind: 'flat',
  spec,
  linkF: LINK,
  params: [0.81, 0.45, 0.75, 0.7, 0, 1, 0, 0],
  build(g, lod, decals) {
    buildFlat(g, lod, decals, { spec });
  },
};
