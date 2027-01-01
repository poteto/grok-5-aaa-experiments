//
//

/*                                                            */
export function hash(i) {
  let h = Math.imul(i | 0, 0x9e3779b1 | 0) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h >>> 8) / 16777216;
}
/*                                        */
export function noise(x, seed = 0) {
  const i = Math.floor(x),
    w = x - i,
    k = i + seed * 4099;
  const a = hash(k),
    b = hash(k + 1);
  return a + (b - a) * w * w * (3 - 2 * w);
}

/* 
               
                                                                                                                 
                                                                                                                       
                                                                                  
 */
export const WELDS = {
  hand: {
    style: 'hand',
    width: 0.0135,
    height: 0.0013,
    ripple: 0.0036,
    rippleHeight: 0.00015,
    bow: 0.4,
    wander: 0.001,
    drift: 0.16,
    vary: 0.3,
    scallop: 0.04,
    run: 0.36,
    band: 0.022,
  },
  weld: {
    style: 'weld',
    width: 0.011,
    height: 0.001,
    ripple: 0.003,
    rippleHeight: 0.00012,
    bow: 0.4,
    wander: 0.0006,
    drift: 0.1,
    vary: 0.25,
    scallop: 0.03,
    run: 0.36,
    band: 0.018,
  },
};

/*                                                                                                                           */
export function along(a, W = WELDS.hand) {
  const v = noise(a * 2.1),
    v2 = noise(a * 13 + 400),
    v3 = noise(a * 41 + 900);
  const r = a / W.run,
    ri = Math.floor(r),
    at = (ri + 0.2 + 0.6 * hash(ri + 7777)) * W.run;
  return {
    shift: ((v2 - 0.5) * 1.6 + (v3 - 0.5) * 0.4) * W.wander,
    scale: 1 + ((v2 - 0.5) * 1.2 + (noise(a * 7.3 + 1300) - 0.5) * 0.8) * W.drift,
    strength: 0.25 + 0.75 * Math.min(1, Math.max(0, (v * 0.7 + noise(a * 0.9 + 3100) * 0.3 - 0.3) / 0.4)),
    stop: a - at, //
  };
}

/* 
                                                                                                                     
                                       
 */
export function bead(a, t, W = WELDS.hand, fine = true) {
  const A = along(a, W);
  let hw = (W.width / 2) * A.scale;
  const d = t - A.shift;
  //
  const sw = Math.exp(-((A.stop / (W.width * 1.1)) ** 2));
  hw *= 1 + 0.18 * sw;
  let ph = 0;
  if (fine) {
    const jit = (noise(a * 23 + 2100) - 0.5) * W.vary * 6;
    ph = a / W.ripple + jit;
    hw *= 1 + W.scallop * Math.sin(ph * 6.2831853);
  }
  const u = d / hw;
  if (Math.abs(u) >= 1) return 0;
  let z = W.height * (1 - u * u) * (1 + 0.25 * sw);
  const cr = Math.hypot((A.stop - W.width * 0.2) / (W.width * 0.45), d / (W.width * 0.32));
  if (cr < 1) z -= W.height * 0.6 * (1 - cr * cr);
  if (fine) {
    const bow = W.bow * W.width * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
    const p = ph - bow / W.ripple,
      f = p - Math.floor(p);
    //
    const s = f < 0.72 ? f / 0.72 : (1 - f) / 0.28;
    z += W.rippleHeight * (s * s * (3 - 2 * s) * 2 - 1) * (1 - u ** 4);
  }
  return z;
}

/*                          */
export const SCATTER = {
  along: 0.3, //
  across: 0.8, //
  size: [0.72, 0.42],
  turn: 0.24,
  gap: 0.12, //
  group: 0.27, //
  quiet: [0.27, 0.4], //
  floor: 0.22,
  gain: [0.6, 0.6],
  cut: 0.24,
};

/*                                                         */
export function markGroup(i, seed) {
  const S = SCATTER;
  return Math.min(1, Math.max(0, (noise(i * S.group + seed * 17.25 + 5000) - S.quiet[0]) / S.quiet[1]));
}

/*                                                                                                    */
export const STEADY = {
  along: 0.12,
  across: 0.4,
  size: [0.85, 0.25],
  turn: 0.16,
  gap: 0.03,
  floor: 0.65,
  gain: [0.8, 0.35],
};

/* 
                                                                                              
                                                                                                              
                                                                      
 */
export function markVar(i, seed, steady = false) {
  const S = steady ? STEADY : SCATTER,
    k = i * 7 + seed * 131;
  const r0 = hash(k),
    r1 = hash(k + 1),
    r2 = hash(k + 2),
    r3 = hash(k + 3),
    r4 = hash(k + 4);
  const s = r3 < S.gap ? 0 : (S.floor + (1 - S.floor) * markGroup(i, seed)) * (S.gain[0] + S.gain[1] * r3);
  return {
    along: (r0 - 0.5) * S.along,
    across: (r1 - 0.5) * S.across,
    size: S.size[0] + S.size[1] * r2,
    strength: s < S.cut ? 0 : s,
    turn: (r4 - 0.5) * S.turn,
  };
}

/*                                                                                       */
export function slot(x, y, len = 0.06, width = 0.02, height = 0.0015, ripples = 8) {
  const r = width / 2,
    hl = Math.max(0, len / 2 - r);
  const ex = x - Math.max(-hl, Math.min(hl, x)),
    u = Math.hypot(ex, y) / r;
  if (u >= 1) return 0;
  let z = height * (1 - u * u);
  const p = (x + 0.4 * width * (1 - Math.sqrt(Math.max(0, 1 - (y / r) ** 2)))) / (len / ripples),
    f = p - Math.floor(p);
  const s = f < 0.7 ? f / 0.7 : (1 - f) / 0.3;
  z += height * 0.12 * (s - 0.5) * (1 - u ** 4);
  const pit = Math.hypot(x - hl, y) / (r * 0.45);
  if (pit < 1) z -= height * 0.5 * (1 - pit * pit);
  return Math.max(0, z);
}
