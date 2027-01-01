//
import * as C from './core.js';
import { add, sub, madd, norm, cross, mix, AX, UP, RECT } from './vessel-kit.js';
const ZZ = [0, 0, 1];

//
function makeFab(K) {
  const G = {};
  const put = (g, f) => (G[g] ||= []).push(f);
  const api = {
    put,
    //
    haunch(g, c, d1, d2, L1, L2, w = 0.3) {
      const q1 = madd(c, d1, L1),
        q2 = madd(c, d2, L2);
      put(g, () => {
        K.gusset(c, q1, q2, w * 0.5);
        K.beam(q1, q2, w, 0.08, C.perp(norm(sub(q2, q1)), add(d1, d2)), RECT);
      });
    },
    //
    splice(g, gb, c, t, n, hl, hw) {
      const y = norm(cross(n, t));
      put(g, () => K.obox(madd(c, n, 0.05), t, n, hl, 0.06, hw));
      for (const i of [-0.7, -0.25, 0.25, 0.7])
        for (const j of [-0.6, 0.6])
          put(gb, () => {
            const p = madd(madd(madd(c, n, 0.11), t, i * hl), y, j * hw);
            K.beam(p, madd(p, n, 0.08), 0.08, 0.08, UP, RECT);
          });
    },
    flush(map) {
      for (const [g, fs] of Object.entries(G)) K.use(map[g][0], map[g][1], () => fs.forEach((f) => f()), map[g][2]);
    },
  };
  return api;
}

export const FRAME = ['paint-grey', { tint: [1.35, 1.3, 1.22], age: 0.12 }];
export const WARM = ['paint-grey', { tint: [0.55, 0.47, 0.41], age: 0.2 }];
export const BACKDROP = ['paint-grey', { tint: [0.3, 0.27, 0.25], age: 0.25 }];
const FIN = {
  pale: ['paint-grey', 'fab-knees', FRAME[1]],
  steel: ['steel', 'fab-splices', { age: 0.1, tint: [1.2, 1.2, 1.2] }],
  warm: ['paint-grey', 'fab-band', WARM[1]],
  temp: ['paint-safety', 'temporary-works', { tint: [0.55, 0.6, 0.6], age: 0.3 }],
  edge: ['paint-grey', 'hatch-coamings', { age: 0.18, tint: [0.7, 0.7, 0.7] }],
  mid: ['paint-grey', 'hatch-leaves', { age: 0.15 }],
  rail: ['anodised-gold', 'traverse-rails', { contact: 0.8, age: 0.1 }],
};

export function dressBay(K, H, B) {
  const { lod } = K,
    { E, A, surf, nrm, bay, iBay1, tng } = H,
    { L, ribs, longs, span, fTop, heavyD, webD, zw, hy, hz, RE } = B;
  const o = bay.o,
    fab = makeFab(K),
    NX = [-1, 0, 0],
    DN = [0, -1, 0],
    NZ = [0, 0, -1],
    gy = 13;
  const ok = (p, m = 0.4) =>
    !bay.zones.some((Z) =>
      [0, 1, 2].every((i) => p[i] - o[i] > Z.min[i] - m && (i === 2 || p[i] - o[i] < Z.max[i] + m)),
    );
  const all = (...P) => P.every((p) => ok(p));
  //
  const zr = ribs[0].zr;
  fab.put('warm', () => K.beam([E[1], gy, zr], [ribs[ribs.length - 1].x + 0.4, gy, zr], 0.35, 0.6, UP, K.I));
  for (const R of ribs) {
    if (!R.main) continue;
    fab.haunch('warm', [R.x, gy - 0.6, zr - 1.1], NZ, DN, Math.min(2.4, zr - zw - 1.6), 2.4);
    fab.haunch('warm', [R.x - 0.5, gy - 0.6, zr], NX, DN, 1.8, 1.8);
    fab.haunch('warm', [R.x + 0.5, gy - 0.6, zr], AX, DN, 1.8, 1.8);
    if (!lod) for (const g of [-1, 1]) fab.splice('steel', 'steel', [R.x + g * 0.14, 5.5, zr], ZZ, [g, 0, 0], 0.9, 0.7);
  }
  //
  if (!lod)
    for (const [s0, s1, c] of longs) {
      if (c < -1) continue;
      const t = tng(A(c));
      for (let i = s0 + 1; i < s1; i++) {
        if (i % 3 !== 2) continue;
        const p = surf(E[i], A(c), -fTop - 0.5);
        for (const d1 of [AX, NX]) {
          const q = madd(madd(p, d1, 0.5), t, 0.25);
          if (all(q, madd(q, d1, 2), madd(q, t, 2))) fab.haunch('pale', q, d1, t, 1.8, 1.6, 0.2);
        }
      }
    }
  //
  for (let i = 2; i < iBay1; i++) {
    const sp = span(E[i], fTop + heavyD, 2.5);
    if (!sp || E[i] - o[0] < -8) continue;
    const end = surf(E[i], A(sp[1]), -fTop - webD / 2),
      foot = [end[0], o[1] + hy + 0.6, o[2] + hz],
      inn = [end[0], foot[1], Math.min(foot[2] - 3, end[2])];
    if (end[1] - foot[1] > 0.3 && all(end, foot, inn))
      fab.put('pale', () => {
        K.beam(end, foot, 0.42, 0.85, ZZ, K.I, 0.7);
        K.gusset(end, foot, inn, 0.18);
        K.beam(foot, inn, 0.25, 0.3, UP, K.T);
      });
  }
  //
  if (!lod && ribs.length > 4)
    fab.put('temp', () => {
      const a = ribs[2],
        c = ribs[3],
        y = Math.min(c.y1, a.y1) - 2;
      K.rod([a.x, gy + 0.6, zr - 0.5], [c.x, y, zr - 0.5], 0.14, K.C6);
      K.rod([c.x, gy + 0.6, zr - 0.5], [a.x, y, zr - 0.5], 0.14, K.C6);
    });
  for (let x = -4; x < RE; x += 15) {
    const h = L(x, hy, hz - 0.5);
    if (x > 0) fab.haunch('steel', madd(h, AX, -0.4), NX, NZ, 2, 2, 0.25);
    fab.haunch('steel', madd(h, AX, 0.4), AX, NZ, 2, 2, 0.25);
  }
  const edge = (x, c, d) => surf(x, A(c), d);
  //
  const rail = (xa, xb, c, d = 0) =>
    fab.put('rail', () => {
      K.rod(edge(xa, c, d + 0.35), edge(xb, c, d + 0.35), 0.07, RECT);
      for (let x = xa; x <= xb + 0.01; x += (xb - xa) / Math.max(1, Math.round((xb - xa) / 3)))
        K.beam(edge(x, c, d - 0.1), edge(x, c, d + 0.35), 0.06, 0.06, AX, RECT, 1, false);
    });
  const hatch = (x, c, d = 0) => {
    const n = nrm(A(c)),
      p = edge(x, c, d);
    fab.put('edge', () => K.obox(madd(p, n, 0.1), AX, n, 1.3, 0.22, 1.7, K.CH));
    fab.put('mid', () => K.obox(madd(p, n, 0.36), AX, n, 0.8, 0.1, 1.2, K.CH));
    if (!lod) {
      const t = tng(A(c));
      for (const g of [-1, 1])
        fab.put('rail', () =>
          K.rod(
            madd(madd(madd(p, n, 0.6), AX, g * 1.6), t, -1),
            madd(madd(madd(p, n, 0.6), AX, g * 1.6), t, 1),
            0.07,
            RECT,
          ),
        );
      fab.put('rail', () => {
        for (const g of [-1, 1]) K.beam(madd(p, AX, g * 1.6), madd(madd(p, AX, g * 1.6), n, 0.6), 0.06, 0.06, AX, RECT);
      });
    }
  };
  rail(E[2], E[iBay1] - 2, 5.9);
  hatch(mix(E[4], E[5], 0.5), 6.08);
  hatch(mix(E[iBay1 - 3], E[iBay1 - 2], 0.5), 6.08);
  const r0 = H.open[1][1];
  if (r0 < iBay1) {
    rail(E[r0] + 2, E[iBay1] - 2, 1.4);
    hatch(E[r0 + 1 < iBay1 ? r0 + 1 : r0] + 5, 1.62);
  }
  rail(E[2], E[iBay1] - 4, 13.1);
  rail(E[2], E[iBay1] - 4, 12.1);
  hatch(E[5], 12.9);
  hatch(E[iBay1 - 3], 12.9);
  hatch(mix(E[iBay1], E[iBay1 + 1], 0.5), 13.3);
  //
  fab.put('rail', () => {
    K.rod(L(2, hy + 0.4, hz + 0.85), L(RE - 4, hy + 0.4, hz + 0.85), 0.07, RECT);
    for (let x = 2; x < RE - 3.9; x += (RE - 6) / 14)
      K.beam(L(x, hy + 0.4, hz + 0.4), L(x, hy + 0.4, hz + 0.85), 0.06, 0.06, UP, RECT, 1, false);
  });
  fab.flush(FIN);
}
