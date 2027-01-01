import { buildBayFitout, buildBayInterior } from './vessel-fitout.js';
import { dressBay, WARM, BACKDROP, FRAME } from './vessel-fab.js';
import { buildWorks } from './vessel-works.js';
import { laySkin, buildDome } from './vessel-skin.js';
//
import { lin, madd, norm, mix, clamp, AX, UP, TAU, RECT } from './vessel-kit.js';

export const PARAMS = {
  length: 580, //
  hullBeam: 96, //
  hullDepth: 60, //
  bayLength: 150, //
  bayCount: 3, //
  habitatStation: 112, //
  habitatRadius: 114, //
  arcSweep: 1.5, //
  radiatorSpan: 175, //
  clusterSpan: 88, //
  shieldSize: 28, //
  shieldWidth: 1.2, //
  bowShield: 34, //
};

//
export function layout(params = {}) {
  const P = { ...PARAMS, ...params },
    k = P.length / 580;
  const ry = clamp(P.hullDepth, 50, 80) / 2,
    rz = clamp(Math.max(P.hullBeam, ry * 2.6), 84, 130) / 2;
  //
  const xh = clamp(P.habitatStation, 95 * k, 135 * k);
  const x0 = -206 * k; //
  //
  const NT = 720,
    cum = [0];
  const E2 = (t) => [ry * Math.cos(t), rz * Math.sin(t)];
  for (let i = 0; i < NT; i++) {
    const p = E2((i / NT) * TAU),
      q = E2(((i + 1) / NT) * TAU);
    cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const per = cum[NT];
  const theta = (s) => {
    //
    const f = (((s / TAU) % 1) + 1) % 1,
      d = f * per;
    let lo = 0,
      hi = NT;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= d) lo = m;
      else hi = m;
    }
    return ((lo + (d - cum[lo]) / (cum[hi] - cum[lo])) / NT) * TAU;
  };
  const nrm = (s) => {
    const t = theta(s);
    return norm([0, Math.cos(t) / ry, Math.sin(t) / rz]);
  };
  const tng = (s) => {
    const t = theta(s);
    return norm([0, -ry * Math.sin(t), rz * Math.cos(t)]);
  };
  const surf = (x, s, d = 0) => {
    const t = theta(s),
      c = Math.cos(t),
      sn = Math.sin(t);
    if (!d) return [x, ry * c, rz * sn];
    const ny = c / ry,
      nz = sn / rz,
      l = Math.hypot(ny, nz);
    return [x, ry * c + (ny / l) * d, rz * sn + (nz / l) * d];
  };
  const NCOL = 18;
  //
  const count = P.bayCount <= 2 ? 2 : 3,
    rowEnd = 15 * count + 8;
  const zones = [
    { min: [-9, -7.2, -9.2], max: [rowEnd, 7, 40] },
    { min: [-70, -8, -10], max: [-9, 22, 40] },
  ]; //
  //
  const ay = 0,
    az = rz - 8;
  //
  const sAt = (pred) => {
    let s = -1.5;
    while (s < 3.2 && !pred(surf(0, s))) s += 0.002;
    return s;
  };
  //
  const sTop = sAt((p) => p[2] > az - 12.5 || (p[1] < ay + 23.5 && p[2] > 0)) - 0.004;
  const sMid = Math.max(
    sTop + 0.1,
    sAt((p) => p[2] > 0 && p[1] < ay + 9.5),
  );
  const sLow = sAt((p) => p[2] > 0 && p[1] < ay - 10.5);
  const rest = (TAU - (sLow - sTop)) / (NCOL - 5);
  const A = (c) => {
    const w = Math.floor(c / NCOL),
      f = c - w * NCOL;
    const s = f <= 2 ? mix(sTop, sMid, f / 2) : f <= 5 ? mix(sMid, sLow, (f - 2) / 3) : sLow + (f - 5) * rest;
    return s + w * TAU;
  };
  //
  const need = 70 + rowEnd + 10,
    bayL = clamp(P.bayLength, need, Math.max(need, Math.min(180, xh - 100 * k - (x0 + 12 * k))));
  const b0 = x0 + 12 * k,
    b1 = b0 + bayL,
    hullEnd = b1 + 32 * k;
  const ax = b1 - rowEnd - 4;
  const E = [x0, b0];
  const spread = (xb, pitch) => {
    const xa = E[E.length - 1],
      n = Math.max(1, Math.round((xb - xa) / pitch));
    for (let i = 1; i <= n; i++) E.push(mix(xa, xb, i / n));
    return E.length - 1;
  };
  const iRow = spread(ax - 6, 13); //
  const iBay1 = spread(b1, 13);
  spread(hullEnd, 16);
  const bay = { count, rowEnd, o: [ax, ay, az], zones, iRow };
  return { P, k, ry, rz, surf, nrm, tng, A, x0, x1: hullEnd, xh, b0, b1, NCOL, E, iBay1, per, wall: 0.45, bay };
}

export function buildHull(K, H) {
  const { b, lod, pick, X, k } = K;
  const { ry, rz, x0, surf, nrm, tng, A, E, iBay1, NCOL, wall, bay } = H;
  const NB = E.length - 1,
    { iRow } = bay;
  const col = (c) => ((c % NCOL) + NCOL) % NCOL;
  //
  const open = Array.from({ length: NCOL }, () => [0, 0]);
  const set = (cs, a, z) => cs.forEach((c) => (open[col(c)] = [a, z]));
  //
  set([2, 3, 4], 1, iBay1);
  set([0, 1], 1, iRow + 2);
  set([17, 16], 1, iRow);
  set([15], 1, Math.max(2, iRow - 2));
  const full = (i, c) => {
    c = col(Math.floor(c));
    return i < open[c][0] || i >= open[c][1];
  };
  const skin = (i, c) => i >= 0 && i < NB && full(i, c);
  const near = (i, c) => i > 1 && (!full(i - 1, c) || (i > 2 && !full(i - 2, c)) || !full(i, c - 1) || !full(i, c + 1));
  Object.assign(H, { skin, full, NB, open });
  const ns = pick(5, 3, 2);
  const slab = (c0, c1, xa, xb, out, inn, n = 2, o) =>
    K.patch(
      (u, v) => surf(mix(xa, xb, v), A(mix(c0, c1, u)), out),
      (u, v) => surf(mix(xa, xb, v), A(mix(c0, c1, u)), inn),
      n,
      1,
      o,
    );
  H.slab = slab;
  //
  const bedOf = (c) => (!lod && (c === 11 || c === 7) ? -0.8 : 0);
  //
  const clearLead = (x, c0, c1) =>
    x > E[1] + 2 &&
    [c0, (c0 + c1) / 2, c1].every(
      (c) =>
        !bay.zones.some((Z) => {
          const p = surf(x, A(c), -1),
            q = surf(x, A(c));
          return [p, q].some(
            (v) =>
              x - bay.o[0] < Z.max[0] + 1 &&
              x > bay.o[0] + Z.min[0] - 2 &&
              v[1] - bay.o[1] > Z.min[1] - 1 &&
              v[1] - bay.o[1] < Z.max[1] + 1 &&
              v[2] - bay.o[2] > Z.min[2] - 1,
          );
        }),
    );
  laySkin(K, H, clearLead);
  for (const c of [7, 11]) {
    const bed = bedOf(c);
    if (!lod) K.use('paint-grey', 'trench-floor', () => slab(c + 0.38, c + 0.64, E[0], E[NB], -0.8, -1.2, 2));
    K.use('anodised', 'trench-bed', () => slab(c + 0.4, c + 0.62, E[0] + 0.2, E[NB] - 0.2, bed + 0.1, bed - 0.1), {
      tint: [0.7, 0.7, 0.72],
    });
    if (lod < 2)
      K.use('brushed', 'trench-conduits', () => {
        for (const [o, r] of [
          [0.45, 0.3],
          [0.51, 0.26],
          [0.57, 0.3],
        ])
          if (!lod || o === 0.51) K.rod(surf(E[0], A(c + o), bed + 0.42), surf(E[NB], A(c + o), bed + 0.42), r, K.C6);
        for (let i = 0; i < NB; i++)
          for (const f of lod ? [0.5] : [0.2, 0.7]) {
            const x = mix(E[i], E[i + 1], f);
            K.beam(surf(x, A(c + 0.39), bed + 0.8), surf(x, A(c + 0.63), bed + 0.8), 0.35, 0.15, nrm(A(c + 0.5)), RECT);
          }
      });
  }
  //
  const nR = pick(54, 36, 18);
  const ring = (x, d = 0, s = 1, round = 0) =>
    Array.from({ length: nR }, (_, i) => {
      const p = surf(x, (i / nR) * TAU, d),
        a = Math.atan2(p[2], p[1]);
      return [x, mix(p[1] * s, H.driveR * Math.cos(a), round), mix(p[2] * s, H.driveR * Math.sin(a), round)];
    });
  K.use(
    'paint-white',
    'aft-bulkhead',
    () =>
      b.loft([
        ring(x0 - X(14), 0, 0.6, 1),
        ring(x0 - X(9), 0, 0.78, 0.5),
        ring(x0 - X(3), 0, 0.95, 0.1),
        ring(x0, 0.3),
        ring(x0 + 1.2, 0.3),
      ]),
    { age: 0.3 },
  );
  if (lod < 2) {
    //
    const st = [ring(x0 - X(3), 0, 0.95, 0.1), ring(x0, 0.3)],
      st2 = [ring(x0 - X(9), 0, 0.78, 0.5), st[0]];
    const on = (R, u, v, o) => {
      const f = (((u % 1) + 1) % 1) * nR,
        i = Math.floor(f),
        t = f - i;
      const p = mix(mix(R[0][i], R[0][(i + 1) % nR], t), mix(R[1][i], R[1][(i + 1) % nR], t), v);
      return madd(p, norm([-0.5, p[1] / ry, p[2] / rz]), o);
    };
    const N = 36;
    K.use(
      'paint-white',
      'dome-courses',
      () => {
        for (let i = 0; i < N; i += lod ? 2 : 1) {
          const u0 = (i + 0.06) / N,
            u1 = (i + (lod ? 1.94 : 0.94)) / N;
          K.patch(
            (u, v) => on(st, mix(u0, u1, u), mix(0.1, 0.9, v), 0.22),
            (u, v) => on(st, mix(u0, u1, u), mix(0.1, 0.9, v), -0.3),
            1,
            1,
          );
          if (!lod)
            K.patch(
              (u, v) => on(st2, mix(u0, u1, u), mix(0.45, 0.94, v), 0.22),
              (u, v) => on(st2, mix(u0, u1, u), mix(0.45, 0.94, v), -0.3),
              1,
              1,
            );
        }
      },
      { age: 0.3, tint: [0.93, 0.93, 0.94] },
    );
  }
  buildDome(K, H);
  //
  const [ox, oy, oz] = bay.o,
    RE = bay.rowEnd;
  const L = (x, y, z) => [ox + x, oy + y, oz + z];
  const lb = (x0_, x1_, y0, y1, z0, z1) =>
    K.box(L((x0_ + x1_) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1_ - x0_) / 2, (y1 - y0) / 2, (z1 - z0) / 2);
  const zHull = (y) => rz * Math.sqrt(clamp(1 - (y / ry) ** 2, 0, 1)); //
  const yHull = (z) => ry * Math.sqrt(clamp(1 - (z / rz) ** 2, 0, 1));
  //
  const FLOOR = -7.0,
    BACK = -9.2,
    DEEP = -18; //
  //
  const nr = pick(54, 36, 18);
  const fTop = 0.7,
    heavyD = Math.min(4.0 * k, 4.2),
    webD = Math.min(1.7, heavyD * 0.45),
    fw = pick(0.42, 0.55, 0.8);
  const arc = (x, c0, c1, inset, w, h, S, o = {}, per = ns) => {
    if (c1 - c0 < 0.05) return;
    const n = Math.max(1, Math.round((c1 - c0) * per));
    K.sweep(
      lin(n, (u) => surf(x, A(mix(c0, c1, u)), -inset)),
      w,
      h,
      (p, j) => nrm(A(mix(c0, c1, j / n))),
      S,
      o,
    );
  };
  //
  const hits = (x, p, m) =>
    bay.zones.some((Z) => {
      const q = [x - ox, p[1] - oy, p[2] - oz];
      return (
        q[0] > Z.min[0] - m &&
        q[0] < Z.max[0] + m &&
        q[1] > Z.min[1] - m * 0.6 &&
        q[1] < Z.max[1] + m * 0.6 &&
        q[2] > Z.min[2] - m * 0.6
      );
    });
  const span = (x, dep, m) => {
    const bad = (c) =>
      hits(x, surf(x, A(c), 0), m) || hits(x, surf(x, A(c), -dep), m) || hits(x, surf(x, A(c), -dep / 2), m);
    let lo = 3.5,
      hi = 3.5; //
    if (!bad(3.5)) return null;
    while (bad(hi) && hi < 9) hi += 0.1;
    while (bad(lo) && lo > -4) lo -= 0.1;
    return [hi, lo + NCOL];
  };
  const zLow = surf(0, A(5))[2];
  K.use(
    FRAME[0],
    'ring-frames',
    () => {
      for (let i = 1; i <= iBay1; i++) {
        const w = fw * (i % 3 === 2 ? 1.25 : 1),
          d = fTop + heavyD,
          sp = span(E[i], d, 2.5),
          wd = webD * (i % 3 === 2 ? 1.3 : 1);
        if (!sp) {
          const x = E[i],
            n = nr;
          K.sweep(
            Array.from({ length: n }, (_, j) => surf(x, (j / n) * TAU, -fTop - wd / 2)),
            w,
            wd / 2,
            (p, j) => nrm((j / n) * TAU),
            K.I,
            { closed: true },
          );
          continue;
        }
        arc(E[i], sp[0], sp[1], fTop + wd / 2, w, wd / 2, K.I, {}, pick(7, 4, 2));
      }
    },
    { ...FRAME[1], keep: true },
  );
  //
  const topOpen = (i) => {
    let c = 0;
    while (c > -5 && i < iBay1 && !full(i, c - 1)) c--;
    return c;
  };
  const longs = [];
  K.use(
    FRAME[0],
    'stringers',
    () => {
      for (let c = -3; c <= 5; c++) {
        const i1 = Math.max(open[col(c)][1], open[col(c - 1)][1]);
        if (!i1) continue;
        const pos = (x) => surf(x, A(c), -fTop - 0.5);
        //
        let st = null;
        const flush = (e) => {
          if (st !== null && e - st > 0.5) {
            K.beam(pos(E[st] - 0.5), pos(E[e] + 0.5), pick(0.26, 0.35, 0.6), 0.5, nrm(A(c)), K.I);
            longs.push([st, e, c]);
          }
          st = null;
        };
        for (let i = 1; i < i1; i++) {
          const clear = ![0, 0.5, 1].some((f) => hits(mix(E[i], E[i + 1], f), pos(0), 3));
          if (clear && st === null) st = i;
          if (!clear) flush(i);
        }
        flush(i1);
      }
    },
    { ...FRAME[1], keep: true },
  );
  if (lod < 2)
    K.use(
      FRAME[0],
      'secondary-frames',
      () => {
        for (let c = -3; c < 2; c++) {
          const e = open[col(c)][1];
          for (let i = c >= 0 ? Math.max(iRow, e - 3) : Math.max(2, e - 4); i < e; i++) {
            //
            //
            const dens = e - i,
              fr = dens === 1 ? [0.2, 0.4, 0.6, 0.8] : dens === 2 ? [1 / 3, 2 / 3] : [0.5];
            for (const f of lod
              ? dens === 1
                ? [0.4, 0.75]
                : dens === 2
                  ? [0.5]
                  : []
              : c < 0 && dens === 1
                ? [0.25, 0.5, 0.75]
                : fr)
              arc(mix(E[i], E[i + 1], f), c, c + 1, fTop + 0.25, 0.12, 0.24, lod ? RECT : K.T, {}, 4);
            if (!lod && i >= e - 2)
              for (const f of c % 2 ? [0.2, 0.42, 0.7] : [0.3, 0.55, 0.8]) {
                const x0_ = f > 0.5 ? E[i] + 3.1 : E[i];
                K.beam(
                  surf(x0_, A(c + f), -fTop - 0.62),
                  surf(E[i + 1] + 0.3, A(c + f), -fTop - 0.62),
                  0.08,
                  0.14,
                  nrm(A(c + f)),
                  RECT,
                );
              }
          }
        }
      },
      FRAME[1],
    );
  //
  const zb = oz + DEEP,
    yTopB = Math.min(yHull(zb) - 1.5, oy + 24),
    yBotB = Math.max(-yHull(zb) + 2, oy - 14);
  //
  //
  const coreR = Math.min(ry * 0.4, 12.5, zb - 6),
    recess = clamp(zb - coreR - 5, 0, 5),
    zw = zb - recess,
    xSplit = E[iRow - 1];
  K.use(
    BACKDROP[0],
    'flank-bulkhead',
    () => {
      const ym = (yTopB + yBotB) / 2,
        hh = (yTopB - yBotB) / 2;
      K.box([(E[1] + E[iBay1]) / 2, ym, zw - 0.6], (E[iBay1] - E[1]) / 2 + 0.5, hh, 0.6);
    },
    BACKDROP[1],
  );
  //
  const ribOut = -11.6,
    ribs = [];
  for (let i = 2; i < iRow; i++) {
    const sp = span(E[i], fTop + heavyD, 2.5),
      dc = fTop + webD / 2;
    const zt = sp ? surf(E[i], A(sp[1]), -dc) : [E[i], yTopB, oz + ribOut];
    const lowEnd = sp ? surf(E[i], A(sp[0]), -dc) : [E[i], yBotB, zLow];
    const zr = oz + ribOut - 1.6,
      y0 = Math.max(yBotB, -yHull(zr) + 1),
      y1 = Math.min(yTopB + 2, yHull(zr + 1.6) - 0.8);
    const main = (i - 2) % 3 === 1;
    ribs.push({ x: E[i], zr, y0, y1, zt, lowEnd, main, s: main ? 1.25 : 0.85 });
  }
  K.use(
    WARM[0],
    'flank-ribs',
    () => {
      for (const R of ribs) {
        const ZD = [0, 0, 1],
          { x, zr, y0, y1, s } = R;
        K.beam([x, y0, zr], [x, y1, zr], 0.38 * s + lod * 0.2, 0.9 * s, ZD, K.I);
        if (!lod)
          for (const y of [oy - 12, oy - 9, oy - 1, oy + 3.2, oy + 3.9, oy + 12, oy + 14])
            if (y > y0 + 0.5 && y < y1 - 0.5) K.box([x, y, zr], 0.34 * s, 0.05, 0.8 * s);
        //
        K.beam([x, y1 - 0.8, zr], R.zt, 0.45 * s + 0.1, 0.9 * s, ZD, K.I);
        K.beam([x, Math.max(y0 + 1.2, oy - 12), zr], R.lowEnd, 0.45 * s + 0.1, 0.9, UP, K.I);
        if (lod < 2)
          K.gusset(
            [x, y1 - 0.5, zr - 0.6],
            [x, y1 - 4.5, zr - 0.6],
            [x, Math.max(y1 + 0.3, R.zt[1] - 1), Math.min(zr - 1, R.zt[2] + 0.5)],
            0.25,
          );
        for (const y of R.main ? [oy + 13, oy - 1, oy - 10] : [oy + 13])
          if (y > yBotB && y < y1) K.beam([x, y, zw - 0.3], [x, y, zr], 0.3 * s, 0.5 * s, UP, K.I);
        if (R.main && !lod) K.beam([x, oy - 10, zw + 0.5], [x, oy - 1, zr - 0.8], 0.2, 0.3, AX, K.I);
      }
    },
    { ...WARM[1], keep: true },
  );
  //
  const posts = [];
  for (let x = -7.25; x < RE - 0.5; x += 7.5) posts.push(x);
  const r0 = -8.5,
    r1 = RE + 4.5;
  const hy = 9.5,
    hz = Math.min(4.5, zHull(oy + hy + 1) - oz - 1.5);
  //
  const saddles = [];
  for (let i = 0; i <= bay.count; i++) saddles.push(15 * i - 4.5, 15 * i + 4.5);
  const GTOP = FLOOR - 1.6; //
  K.use(
    'steel',
    'receiver-girders',
    () => {
      //
      for (const z of [-6.5, 3.6]) K.beam(L(-8, GTOP - 0.8, z), L(r1, GTOP - 0.8, z), 0.4, 0.8, UP, K.I);
      for (const x of saddles) {
        K.beam(L(x, GTOP - 0.8, DEEP - recess - 0.3), L(x, GTOP - 0.8, 5.0), 0.35, 0.7, UP, K.I, 0.7);
        K.beam(L(x, yBotB - oy + 0.6, DEEP - recess), L(x, GTOP - 1.4, 2), 0.22, 0.3, AX, K.I);
      }
      for (const y of [-5.5, 2.2]) K.beam(L(r0, y, BACK - 2.2), L(r1, y, BACK - 2.2), 0.35, 0.5, UP, K.I);
      posts.forEach((x, i) => {
        K.beam(L(x, GTOP - 1.5, BACK - 1.0), L(x, i % 2 ? 4.2 : hy, BACK - 1.0), 0.32, 0.55, [0, 0, 1], K.I);
        for (const y of [-5.5, 2.2]) K.beam(L(x, y, DEEP - recess - 0.3), L(x, y, BACK - 1.3), 0.25, 0.4, UP, K.I);
        if (!lod && (i === 3 || i === 4) && x + 7.5 < RE)
          K.rod(L(x, i === 3 ? -5.5 : 2.2, BACK - 1.3), L(x + 7.5, i === 3 ? 2.2 : -5.5, BACK - 1.3), 0.1, K.C6);
      });
      //
      for (let x = -4; x < RE; x += 15) {
        K.beam(L(x, hy + 1.2, DEEP - recess - 0.3), L(x, hy + 0.2, hz), 0.4, 1.3, UP, K.I, 0.45);
        if (!lod) K.rod(L(x, hy + 6, DEEP - recess), L(x, hy + 1, hz - 4), 0.2, K.C6);
      }
    },
    { keep: true, age: 0.3, tint: [0.85, 0.82, 0.78] },
  );
  //
  K.use(
    'paint-grey',
    'cradle-saddles',
    () => {
      for (const x of saddles) {
        K.beam(L(x, FLOOR - 0.95, -6.6), L(x, FLOOR - 0.95, 4.0), 0.4, 0.6, UP, K.I);
        for (const z of [-5.5, 3.0]) {
          lb(x - 0.9, x + 0.9, FLOOR - 0.22, FLOOR, z - 0.9, z + 0.9);
          lb(x - 0.45, x + 0.45, FLOOR - 0.5, FLOOR - 0.2, z - 0.5, z + 0.5);
          if (!lod)
            for (const s of [-1, 1])
              K.gusset(L(x + s * 0.3, GTOP, z), L(x + s * 0.3, FLOOR - 0.5, z), L(x + s * 1.4, GTOP, z), 0.2);
        }
      }
    },
    { keep: true, contact: 0.6, tint: [0.8, 0.8, 0.8] },
  );
  //
  K.use(
    FRAME[0],
    'row-header',
    () => {
      K.beam(L(-5, hy, hz), L(r1, hy, hz), 0.5, 0.75, UP, K.I);
      if (!lod)
        for (let x = -4; x < RE; x += 15)
          for (const d of [-1.2, 0, 1.2]) lb(x + d - 0.06, x + d + 0.06, hy - 0.65, hy + 0.65, hz - 0.45, hz + 0.45);
    },
    { ...FRAME[1], keep: true },
  );
  if (lod < 2)
    K.use(
      'paint-grey',
      'receiver-pads',
      () => {
        for (let i = 0; i <= bay.count; i++)
          for (const d of [-4.5, 4.5])
            for (const y of [-2.5, 2.5])
              lb(15 * i + d - 0.5, 15 * i + d + 0.5, y - 0.45, y + 0.45, BACK - 1.2, BACK - 0.04);
      },
      { contact: 0.5, tint: [0.7, 0.7, 0.7] },
    );
  //
  {
    const xe = RE + 0.6,
      zl = Math.min(6.5, rz - oz - 0.5);
    const outline = (x, sh) =>
      [
        [-10, DEEP - recess],
        [11, DEEP - recess],
        [11, zl - 3],
        [7, zl],
        [-10, zl - 1.5],
      ].map(([y, z]) => L(x, y * sh, mix(DEEP, z, sh)));
    K.use(
      'paint-white',
      'row-stop',
      () => b.loft([outline(xe + 1, 0.96), outline(xe + 1.8, 1), outline(r1 + 1, 1)], { crease: 0.3 }),
      { age: 0.35, tint: [0.72, 0.72, 0.71] },
    );
    K.use(
      'anodised',
      'row-stop-collar',
      () => {
        lb(xe, xe + 1.2, -4.6, 4.6, -6.6, Math.min(5.8, zl - 0.4));
      },
      { contact: 0.4 },
    );
    if (lod < 2)
      K.use(
        'paint-grey',
        'row-stop-ribs',
        () => {
          for (const z of [-8.5, -12.3, -16.5, -20])
            if (z > DEEP - recess + 1) lb(xe + 0.5, xe + 1.2, -8, 8.5, z - 0.15, z + 0.15);
          for (const y of [-7, -3, 3, 6.5]) lb(xe + 0.7, xe + 1.2, y - 0.12, y + 0.12, DEEP - recess + 1, -7.5);
          lb(xe + 0.6, xe + 1.2, 6, 7.5, -6, 2);
        },
        { tint: [0.9, 0.9, 0.9] },
      );
  }
  //
  const xAft = E[1] - ox;
  K.use(
    'steel',
    'flank-sills',
    () => {
      for (const z of [-9, -2]) K.beam(L(xAft, -12.6, z), L(r0, -12.6, z), 0.3, 0.5, UP, K.I);
      if (!lod)
        for (let i = 1; i < iRow - 1; i++)
          for (const f of [0.33, 0.67]) {
            const x = mix(E[i], E[i + 1], f) - ox;
            K.beam(L(x, -13, DEEP), L(x, -13, 2), 0.15, 0.25, UP, K.T);
          }
    },
    { keep: true, age: 0.1 },
  );
  const shelfZ = Math.min(4, zHull(oy - 13.1) - oz - 0.5);
  //
  K.use(
    'carbon',
    'shelf-deck',
    () => {
      lb(r0, r1, -13.0, -12.8, DEEP - recess - 0.3, shelfZ);
      lb(xAft, r0, -13.4, -13.2, DEEP - recess - 0.3, -9);
      for (let i = 2; i < iRow - 1; i += 2) lb(E[i] - ox, E[i + 1] - ox - 3, -13.4, -13.2, -9, -2);
    },
    { age: 0.2, tint: [1.3, 1.25, 1.2] },
  );
  buildBayFitout(K, {
    L,
    lb,
    recess,
    xAft,
    r0,
    r1,
    RE,
    hy,
    hz,
    DEEP,
    yTop: yTopB - oy,
    stations: E.slice(1, iBay1 + 1).map((x) => x - ox),
    iRow: iRow - 1,
    ceil: (y) => zHull(oy + y) - oz,
  });
  buildBayInterior(K, {
    L,
    lb,
    wall: DEEP - recess,
    front: -11,
    yTop: yTopB - oy,
    yBot: yBotB - oy,
    st: E.slice(1, iRow).map((x) => x - ox),
  });
  if (lod < 2) dressBay(K, H, { L, ribs, longs, span, fTop, heavyD, webD, zw, hy, hz, RE });
  //
  buildWorks(K, { L, lb, wall: DEEP - recess, xs: xSplit - ox, r1, yTop: yTopB - oy, yBot: yBotB - oy, DEEP });
  if (lod < 2) {
    K.use(
      'paint-white',
      'bay-lamps',
      () => {
        for (const [i, y] of [
          [2, 17],
          [4, 19],
          [6, 17],
        ])
          if (i < iBay1 && oy + y < yTopB - 1) {
            const z = DEEP - recess;
            lb(E[i] - ox + 1.4, E[i] - ox + 2.6, y, y + 0.5, z + 0.2, z + 1);
          }
      },
      { role: 'lamp', emit: [5, 5, 4.6], keep: true },
    );
  }
  for (const x of [-40, 5, 40]) b.light(L(x, 6, -11), [40, 40, 38], 40, 1);
  //
  const rc = Math.min(ry * 0.4, 12.5, zb - 6),
    kr = rc / k,
    ca = E[1] / k - 2,
    cb = E[iBay1] / k + 2;
  K.use(
    'steel',
    'inner-bulkheads',
    () => {
      b.loft([ring(E[1], -wall), ring(E[1] + 1, -wall)]);
      b.loft([ring(E[iBay1] - 0.5, -wall), ring(E[iBay1] + 0.5, -wall)]);
    },
    { age: 0.2 },
  );
  K.use(
    'paint-white',
    'pressure-core',
    () =>
      K.rev(
        [
          [ca, kr],
          [cb, kr],
        ],
        { n: 40 },
      ),
    { age: 0.12 },
  );
  K.use(
    'paint-grey',
    'core-wrap',
    () =>
      K.rev(
        [
          [E[1] / k, kr + 0.3],
          [E[4] / k, kr + 0.3],
        ],
        { n: 40 },
      ),
    { tint: [1.1, 1.05, 1] },
  );
  K.use('anodised', 'core-flanges', () => {
    for (let i = 2; i < iBay1; i += 3) K.rev(K.hoop(E[i] / k, kr + 0.5, 1.8, 2), { n: 40 });
  });
  if (lod < 2) {
    K.use('brushed', 'core-conduits', () => {
      for (const [a, r] of [
        [0.2, 0.7],
        [0.38, 0.5],
        [0.9, 0.8],
      ])
        K.rod(
          [E[1], (rc + 1.2) * Math.cos(a), (rc + 1.2) * Math.sin(a)],
          [E[iBay1], (rc + 1.2) * Math.cos(a), (rc + 1.2) * Math.sin(a)],
          r,
          K.C8,
        );
    });
  }
  const inset = fTop + heavyD;
  K.use(
    FRAME[0],
    'core-webs',
    () => {
      for (let i = 2; i < iBay1; i += 3)
        for (const c of [-2.5, -1])
          if (!full(i, c)) {
            const q = surf(E[i], A(c), -fTop - webD + 0.3);
            K.beam(madd([E[i], 0, 0], norm([0, q[1], q[2]]), rc), q, 0.35, 0.6, AX, K.I);
          }
    },
    { keep: true, age: 0.08 },
  );
  const lv = [];
  for (let y = 3; y < ry - 9; y += 3) lv.push(y);
  K.use(
    'paint-white',
    'bay-decks',
    () =>
      lv.forEach((y, j) => {
        if (lod === 2 && j % 2) return;
        const i0 = Math.min(iBay1 - 1, 1 + Math.floor(j / 2) * 2),
          zi = Math.sqrt(Math.max(0, rc * rc - y * y)) - 0.5,
          zo = -zHull(y) + inset;
        const xa = E[i0],
          xb = E[iBay1];
        K.box([(xa + xb) / 2, y, (-zi + zo) / 2], (xb - xa) / 2, 0.14, (-zi - zo) / 2);
        const zq = Math.min(zw - 1, zHull(y) - inset);
        if (zq - zi > 3) K.box([(xa + xb) / 2, y, (zi + zq) / 2], (xb - xa) / 2, 0.14, (zq - zi) / 2);
      }),
    { keep: true, age: 0.15, tint: [0.7, 0.7, 0.7] },
  );
  const tr = Math.min(4.5, ry * 0.16);
  K.tank(E[1] / k + 3, E[3] / k - 2, tr / k, [0, rc * 0.55 + tr, -rz * 0.3], 'mli-silver', 'bay-tank', { n: 20 });
  Object.assign(H, { inset });
  b.light([E[3], ry * 0.7, 0], [90, 90, 85], 50, 1);
  //
  b.socket('bay-anchor', 'mount', bay.o, AX, UP, 7);
  b.meta.bayCount = bay.count;
  b.meta.bay = {
    count: bay.count,
    anchor: 'bay-anchor',
    clearance: bay.zones.map((z, i) => ({ name: i ? 'corridor' : 'row', min: z.min, max: z.max })),
  };
  let w = 1;
  const weld = (x, c, along) => b.socket('weld-' + w++, 'weld', surf(x, A(c)), nrm(A(c)), along || tng(A(c)), 0.2);
  for (const c of [15, 16, 17, 0, 1, 2, 3, 4]) weld(E[open[col(c)][1]], c + 0.5);
  for (const f of [0.2, 0.45, 0.75, 0.9]) weld(mix(E[1], E[iBay1], f), 5, AX);
  for (const i of [open[15][1], open[16][1], open[17][1], open[17][1] + 1]) weld((E[i] + E[i + 1]) / 2, topOpen(i), AX);
  b.socket('open-bay', 'work', [(H.b0 + H.b1) / 2, oy, oz - 5], [0, 0, 1], AX, (H.b1 - H.b0) / 2);
  //
  const zin = oz - 10.5,
    yun = oy - 8.5;
  b.colCapsule([x0, 0, -rz * 0.35], [H.x1, 0, -rz * 0.35], ry * 0.8);
  b.colBox([(E[1] + E[iBay1]) / 2, 0, (zin - rz * 0.5) / 2], [E[iBay1] - E[1], ry * 1.6, zin + rz * 0.5]);
  b.colBox(
    [(E[1] + E[iBay1]) / 2, (yun - ry * 0.7) / 2, (zin - 5 + oz + 4) / 2],
    [E[iBay1] - E[1], yun + ry * 0.7, oz + 9 - zin],
  );
  b.colBox([(E[iBay1] + E[NB]) / 2 + 2, 0, rz * 0.45], [E[NB] - E[iBay1], ry * 1.3, rz * 0.9]);
  const mx = (H.b0 + H.b1) / 2;
  b.view('construction-bay', [mx - 50, ry + 55, rz + 135], [mx + 5, 0, rz * 0.5], 46);
  b.view('cassette-row', L(-48, 18, 62), L(14, 0, -4), 46);
}
