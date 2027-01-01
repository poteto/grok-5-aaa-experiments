import { Organs, expand, clamp } from './form.js';
import { OUTLINES, POSES } from './specimens.js';
import { windW } from './_core.js';

export const SHAPES = Object.keys(OUTLINES),
  POSE_NAMES = Object.keys(POSES);
export const LF = 16,
  LB = 20,
  SF = 12,
  SB = 8;
const dc = (x) => (x / 255) ** 2;
const dn = (x) => (x / 255) * 2 - 1;

export const finalWind = (gain) => (s, ph, f) => [clamp(s * gain), ph, f, windW(2, s * 1.2)];

export function decode({ H, S }, m, shift = 0) {
  const O = new Organs(),
    { lf, lb, sf, sb, pf } = S;
  for (let i = m.l0; i < m.l1; i++) {
    const a = i * LF,
      b = i * LB,
      k = lb[b + 16];
    O.leaves.push({
      p: [lf[a], lf[a + 1], lf[a + 2]],
      from: lb[b + 19] ? [lf[a + 3], lf[a + 4], lf[a + 5]] : null,
      s: lf[a + 6],
      tr: lf[a + 7],
      rnd: lf[a + 8],
      tag: lf[a + 9],
      nrm: lf[a + 13] ? [lf[a + 10], lf[a + 11], lf[a + 12]] : null,
      nk: lf[a + 13],
      sway: lf[a + 14],
      sway1: lf[a + 15],
      ph: m.ph,
      d: [dn(lb[b]), dn(lb[b + 1]), dn(lb[b + 2])],
      u: [dn(lb[b + 3]), dn(lb[b + 4]), dn(lb[b + 5])],
      col: [dc(lb[b + 6]), dc(lb[b + 7]), dc(lb[b + 8])],
      age: lb[b + 9] / 255,
      ao: lb[b + 10] / 255,
      dmg: lb[b + 11] / 255,
      flut: lb[b + 12] / 255,
      wide: lb[b + 13] / 255 + 0.5,
      shape: SHAPES[lb[b + 14]],
      pose: POSE_NAMES[lb[b + 15]],
      lod: clamp((k & 7) + shift, 0, 4),
      flip: (k >> 3) & 1,
      mode: k >> 4,
      id: lb[b + 17],
      grad: lb[b + 18] / 255,
    });
  }
  let si = 0;
  for (let i = m.s0; i < m.s1; i++) {
    const a = i * SF,
      b = i * SB,
      col1 = [sf[a], sf[a + 1], sf[a + 2]],
      col = [sf[a + 3], sf[a + 4], sf[a + 5]];
    const st = sb[b] ? m.strips[si++] : null,
      o = st ? st[0] : sf[a + 10],
      n = st ? st[1] : sf[a + 11];
    const pts = [],
      w = [],
      sway = [],
      ao = [];
    for (let j = 0; j < n; j++) {
      const q = (o + j) * 6;
      pts.push([pf[q], pf[q + 1], pf[q + 2]]);
      w.push(pf[q + 3]);
      sway.push(pf[q + 4]);
      ao.push(pf[q + 5]);
    }
    if (st)
      O.strips.push({
        pts,
        w,
        sway,
        ao,
        col,
        col1,
        tr: sf[a + 6],
        tag: sf[a + 7],
        rnd: sf[a + 8],
        age: sf[a + 9],
        cup: [sf[a + 10], sf[a + 11]],
        na: sb[b + 1],
        mode: sb[b + 2],
        id: sb[b + 3],
        dmg: sb[b + 4] / 255,
        flut: sb[b + 5] / 255,
        v0: sb[b + 6] / 255,
        v1: sb[b + 7] / 255,
        up: st[2],
        twist: st[3],
        roll: st[4],
        wave: st[5],
        ph: m.ph,
      });
    else
      O.stems.push({
        pts,
        r: n === 2 ? [w[0], w[1]] : w,
        sway,
        ao,
        col,
        col1,
        tr: sf[a + 6],
        kind: sf[a + 7],
        flute: sf[a + 8],
        twist: sf[a + 9],
        seg: sb[b + 1],
        id: sb[b + 3],
        ph: m.ph,
      });
  }
  return O;
}
export const build = (B, m, shift, mesh) => expand(decode(B, m, shift), { wind: finalWind(m.gain), mesh });
