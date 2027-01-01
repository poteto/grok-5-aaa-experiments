//
//
import * as V from '../../world/geo/vast.js';
import { DROP } from './dims.js';
import { MAT, SHAPE, CL, add, mul, mad, nrm, clamp, lerp, noise1, UP } from './kit.js';
import { planFrame, schemeFor, IRON_KEEP } from './greatframe.js';

//
function rock(K, R, p, r, o = {}) {
  const b = o.ang ?? R() * 6.283,
    ax = nrm([Math.cos(b), R.s(o.tilt ?? 0.25), Math.sin(b)]),
    ln = r * R.r(1.5, 2.3);
  const tone = (K.D.rockTone ?? 0.62) * R.r(0.8, 1.2);
  return K.W.part(
    r > 0.5 ? (R() < 0.5 ? SHAPE.ROCK : SHAPE.CHUNK) : SHAPE.CHUNK,
    MAT.ROCK,
    mad(p, ax, -ln / 2),
    ax,
    [R.s(0.3), 1, R.s(0.3)],
    ln,
    r * R.r(0.55, 0.85),
    r * R.r(0.8, 1.1),
    {
      cl: r > 0.45 ? CL.MAIN : CL.MID,
      keep: r > 0.45 ? undefined : [0.35, 0.9],
      flex: null,
      s: o.s ?? K.s,
      seed: R(),
      gnd: p[1] - 0.5 - r * 0.6,
      tone,
      wear: 0.9,
      rubble: r > 0.8 ? 0 : 1,
    },
  );
}

/*                                                                                        */
function toe(K, F, R, u0, v0, u1, v1, nu, nv, top, o = {}) {
  const L = Math.hypot(u1 - u0, v1 - v0),
    n = Math.ceil(L / (o.step ?? 0.7)),
    ph = R() * 40,
    bat = o.bat ?? 0.1;
  for (let i = 0; i < n; i++) {
    const t = (i + R()) / n,
      drift = noise1(ph + t * L * 0.5);
    if (R() > (o.amt ?? 0.8) * (0.3 + drift)) continue;
    const u = lerp(u0, u1, t),
      v = lerp(v0, v1, t);
    const r = (o.r ?? 0.45) * (0.5 + 1.1 * R() ** 1.6) * (0.7 + 0.6 * drift);
    let off = bat * Math.max(0, top - F.g(u + nu * 0.5, v + nv * 0.5));
    off =
      bat * Math.max(0, top - F.g(u + nu * (off + 0.3), v + nv * (off + 0.3))) +
      r * R.r(0.2, 1.0) +
      (o.spread ?? 0.8) * R() ** 2;
    const g = F.g(u + nu * off, v + nv * off);
    if (g > top - 0.6) continue;
    rock(K, R, F.P(u + nu * off, v + nv * off, g - r * 0.1), r, { s: F.s + u });
  }
}

/* 
                                                                                        
                                      
 */
export function abutment(K, s0, dir) {
  const { W, D, G, STR_BOT, M } = K,
    F = K.frameAt(s0),
    f = -dir; //
  const U = (a, b) => (f > 0 ? [a, b] : [-b, -a]);
  const P = (u, l, y) => F.P(f * u, l, y),
    g = (u, l) => F.g(f * u, l);
  const R = K.at('abut' + dir, s0);
  K.env = null;
  K.detail = 1;
  W.flex = null;
  const wtop = -DROP + 0.02,
    head = F.o[1] + 0.6;
  const tone = D.abutTone ?? 0.95;
  const st = (a, b, v0, v1, top, o = {}) => {
    const [x0, x1] = U(a, b);
    return K.stone(F, x0, x1, v0, v1, top, {
      batter: 1 / 14,
      course: 0.5,
      coping: 0.4,
      keep: [0.3, 0.9],
      embed: 3,
      rough: head,
      calm: 1,
      tone,
      kind: 'abutment',
      ...o,
    });
  };
  //
  let back = 1.1;
  while (back < 8 && g(-back, 0) < -DROP - 0.35) back += 0.25;
  back += 1.0;
  const shelf = g(0, 0);
  let lip = 0;
  while (lip < 3 && g(lip + 0.2, 0) > shelf - 0.4) lip += 0.2;
  const seat = (V.SEATS || []).find((q) => q.kind === 'end-bent' && Math.abs((q.s0 + q.s1) / 2 - s0) < 6);
  const w = clamp((seat?.halfWidth ?? 3.5) - 0.2, 2.8, 3.4);
  const PLATE = 0.3,
    seatY = STR_BOT - PLATE,
    bw = -0.5;
  const face = clamp(lip - 0.4, 0.8, 1.1);
  //
  for (const sd of [-1, 1]) {
    K.stain(P(face, sd * K.SC, seatY), 0.7, 7, 1, 0.9);
    K.stain(P(face, sd * 2.2, seatY), 0.8, 8, 0, 0.85);
    K.stain(P(face - 0.6, sd * w, seatY), 0.9, 8, 0, 0.85);
    K.stain(P(bw - 1.2, sd * w, wtop), 0.8, 6, 1, 0.7);
  }
  K.stain(P(face, 0, seatY), 1.0, 9, 0, 0.9);
  //
  st(-back, face, -w, w, seatY, { weeps: 0.4, batter: 1 / 16 });
  //
  st(-back, bw, -w + 0.02, w - 0.02, wtop, {
    noCoping: true,
    batter: 0.02,
    depth: wtop - seatY + 0.3,
    course: 0.42,
    kind: 'backwall',
  });
  //
  for (const sd of [-1, 1]) {
    const v0 = sd > 0 ? w - 0.75 : -w - 0.05,
      v1 = sd > 0 ? w + 0.05 : -w + 0.75;
    st(-back - 1.0, bw + 0.1, v0, v1, wtop + 0.3, {
      batter: 0.03,
      course: 0.4,
      coping: 0.3,
      depth: 3.2,
      kind: 'abutment-cheek',
    });
    const q0 = sd > 0 ? w - 0.95 : -w - 0.2,
      q1 = sd > 0 ? w + 0.2 : -w + 0.95;
    st(bw - 1.0, bw + 0.25, q0, q1, wtop + 0.6, {
      batter: 0.02,
      course: 0.42,
      coping: 0.32,
      depth: 3.4,
      kind: 'abutment-pier',
    });
  }
  //
  const steps = [[0.5, 0.6, 2.2]];
  for (const [du, dw, dy] of steps) {
    const top = seatY - dy;
    if (g(face + du + 0.6, 0) > top + 0.5) continue;
    st(-back + 0.5, face + du, -w - dw, w + dw, top, {
      batter: 1 / 12,
      course: 0.62,
      coping: 0.42,
      kind: 'abutment-plinth',
      embed: 4,
      weeps: 0.25,
    });
  }
  //
  const wings = {};
  for (const sd of [-1, 1]) {
    const ang = K.frozen ? 0.6 : 0.75,
      ca = Math.cos(ang),
      sa = Math.sin(ang);
    const A = add(mul(F.H, dir * ca), mul(F.R, sd * sa)),
      B = add(mul(F.H, -dir * sa), mul(F.R, sd * ca));
    const o = P(-back + 1.6, sd * (w - 0.4), 0);
    const WF = {
      s: s0,
      o,
      H: A,
      R: B,
      P: (u, v, y) => [o[0] + A[0] * u + B[0] * v, o[1] + y, o[2] + A[2] * u + B[2] * v],
    };
    WF.g = (u, v) => {
      const p = WF.P(u, v, 0);
      return K.site.gh(p[0], p[2]) - o[1];
    };
    let t = 0,
      y = wtop + 0.3;
    for (let k = 0; k < (K.frozen ? 1 : 3); k++) {
      const gg = Math.min(WF.g(t + 0.8, 0.9), WF.g(t + 0.8, -0.9));
      if (k > 1 && y - gg < 0.2) break;
      K.stone(WF, t - 0.05, t + 1.7, -0.45, 0.45, y, {
        free: 1,
        batter: 1 / 10,
        course: 0.45,
        coping: 0.32,
        keep: [0.3, 0.9],
        embed: 2.5,
        rough: head,
        calm: 1,
        tone,
        kind: 'abutment-wing',
      });
      toe(K, WF, R, t, 0.5, t + 1.7, 0.5, 0, 1, y, { r: 0.4, amt: 0.7 });
      toe(K, WF, R, t, -0.5, t + 1.7, -0.5, 0, -1, y, { r: 0.4, amt: 0.7 });
      t += 1.6;
      y -= 0.55;
    }
    wings[sd] = t;
  }
  //
  const FF = { s: s0, P, g };
  for (const sd of [-1, 1]) {
    toe(K, FF, R, -back, sd * w, face, sd * w, 0, sd, seatY, { r: 0.45, amt: 0.9, step: 0.7, spread: 0.6 });
  }
  toe(K, FF, R, face + 0.5, -w - 0.5, face + 0.5, w + 0.5, 1, 0, seatY - 2.2, {
    r: 0.6,
    amt: 0.9,
    step: 0.9,
    bat: 1 / 12,
    spread: 0.4,
  });
  //
  for (const sd of [-1, 1]) W.foot.push({ c: P(-0.5, sd * (w + 1.2), 0), U: F.H, V: F.R, hu: 3, hv: 1.4, k: 0.9 });
  //
  const py = seatY + PLATE / 2;
  for (const u of [bw + 0.45, face - 0.5]) {
    M('sill', P(u, -2.3, py), P(u, 2.3, py), PLATE, 0.45, UP, { creo: 0.4, foot: 1, open: 3 });
    for (const sd of [-1, 1]) {
      K.iron(P(u - 0.26, sd * K.SC, STR_BOT + 0.01), P(u + 0.26, sd * K.SC, STR_BOT + 0.01), 0.04, K.SCW + 0.1, UP, {
        shape: SHAPE.TIE,
        keep: IRON_KEEP,
        vis1: 0.8,
      });
    }
  }
  //
  M('block', P(0.2, D.walk * 2.2, seatY), P(0.2, D.walk * 2.2, K.STR_TOP - K.JD), 0.34, 0.3, F.H);
  const s = s0 + dir * 0.5;
  return { s, back: s + dir * 0.1, fill: s0 + dir * back, dir, wings, abut: { face: s0 + f * face, seatY, w } };
}

/*                                                    */
export const westOn = (K) => K.D.west !== 0 && !!K.west;

/*                                                                                    */
export function planWest(K, sp, bay) {
  const { D, CAP_BOT } = K,
    nb = D.westBays ?? 2,
    lenT = bay * nb,
    s1 = sp.s0,
    s0 = s1 - lenT,
    sm = (s0 + s1) / 2;
  const F = K.frameAt(sm),
    head = sp.z.depth ? CAP_BOT - sp.z.seat : 0;
  const through = (D.westThrough ?? D.through) !== 0 && head > 2.5;
  const t = planFrame(K, {
    F,
    x0: -lenT / 2,
    x1: lenT / 2,
    nb,
    r0: 0,
    r1: D.westRake ?? (K.frozen ? 0 : 1 / 14),
    flare: 0,
    wflare: 0,
    u0: through ? 3.0 : 2.4,
    bat: D.westBatter ?? (K.frozen ? 1 / 8.5 : 1 / 7),
    la: 0.4,
    gap: 0.07,
    TS: 0.42,
    tag: 'west',
    clear: 0.6,
    scheme: schemeFor(K, 5),
    head: head > 2.5 ? head : 0,
  });
  if (head > 2.5) {
    t.seats[nb] = t.line(t.k1);
    t.through = through;
    t.gauge = 2.0;
  }
  return Object.assign(t, {
    s0,
    s1,
    sm,
    heavy: false,
    rake: 0.05,
    near: 1,
    opts: {
      nearK: 8,
      detK: 6,
      kind: 'bench',
      nearStone: 1,
      camps: [
        { k: 1, e: 1, c: 2, h: 1 },
        { k: 2, e: 0, c: 1, h: 2 },
      ],
    },
  });
}
