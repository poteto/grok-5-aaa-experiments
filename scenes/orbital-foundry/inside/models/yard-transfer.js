//
//
//

export const LOOP_S = 24;
const TAU = Math.PI * 2;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mod = (x, m) => ((x % m) + m) % m;

export const FLOW_TRAVEL = 144; //
export const FLOW_SPEED = FLOW_TRAVEL / LOOP_S;

//
//
export const SURGES = [
  [1.0, 8.8, 0.0, 0.15],
  [0.86, 7.8, 1.0, -0.1],
  [1.04, 9.6, 0.4, 0.3],
  [0.92, 8.2, -0.8, 0.0],
  [1.0, 9.2, 0.8, -0.15],
  [0.85, 8.0, -0.6, 0.2],
  [0.97, 9.0, 0.2, 0.05],
];
export const SURGE_P = FLOW_TRAVEL / SURGES.length;
export const surgeCentre = (k) => (k + 0.5) * SURGE_P + SURGES[mod(k, SURGES.length)][2];
//
//
export function surge(m) {
  const k0 = Math.floor(m / SURGE_P);
  let f = 0;
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const [sz, hl] = SURGES[mod(k, SURGES.length)];
    let x = m - surgeCentre(k);
    x /= x > 0 ? hl * 0.9 : hl * 1.12;
    const q = Math.max(1 - x * x, 0),
      a = q * q,
      b = (1 - q) * (1 - q);
    f += (sz * a) / (a + 1.1 * b);
  }
  return Math.min(f, 1.1);
}

let cached = null;
export function transferLayout() {
  if (cached) return cached;
  const mouthR = 6.8;
  const mouth = [-430 + Math.cos(Math.asin(mouthR / 22)) * 22 + 1.4, 0, 0];
  //
  //
  const recv = { c: [-346, -21, 5], r: 13.5, y0: -8, y1: 5 };
  const bend = add(mouth, [0.5, 0, 0]);
  const intake = add(recv.c, [-7.5, 12, -0.6]); //
  const dir = norm(sub(intake, bend));
  const o = madd(bend, dir, 5); //
  const L = Math.hypot(...sub(intake, o));
  const intakeR = 8.8;
  const back = norm([-dir[0], 0, -dir[2]]);
  const inN = norm(add(back, [0, 0.9, 0])); //
  //
  const side = norm(cross(dir, [0, 1, 0])),
    up = cross(side, dir);
  const at = (s, x = 0, y = 0) => madd(madd(madd(o, dir, s), side, x), up, y);
  //
  const neck = 2.2,
    body = 5.3,
    railX = 7.0,
    railY = -2.7;
  const focus = L * 0.5; //
  const ch0 = 2.5,
    ch1 = L - 8; //
  //
  const outDir = norm([1, 0, 0.42]);
  const outSide = norm(cross(outDir, [0, 1, 0]));
  const die = madd(add(recv.c, [0, -5, 0]), outDir, recv.r + 4);
  const cast = {
    o: die,
    dir: outDir,
    side: outSide,
    up: [0, 1, 0],
    w: 7.0,
    h: 2.6,
    len: 28,
    shear: 9.5,
    pitch: 8,
    gap: 4,
    steps: 6,
  };
  cast.at = (s, x = 0, y = 0) => add(madd(madd(die, outDir, s), outSide, x), [0, y, 0]);
  cached = {
    mouth,
    mouthR,
    mouthDir: [1, 0, 0],
    bend,
    o,
    dir,
    side,
    up,
    L,
    at,
    neck,
    body,
    railX,
    railY,
    focus,
    ch0,
    ch1,
    recv,
    intake,
    intakeR,
    inN,
    cast,
  };
  return cached;
}

//
export const castSpeed = () => {
  const C = transferLayout().cast;
  return (C.pitch * C.steps) / LOOP_S;
};
export const castPhase = (t) => mod((t / LOOP_S) * transferLayout().cast.steps, 1);
//
export function shearAt(t) {
  const C = transferLayout().cast,
    ph = castPhase(t);
  const ride = 0.4,
    travel = C.pitch * ride;
  let d;
  if (ph < ride) d = C.pitch * ph;
  else {
    const u = (ph - ride) / (1 - ride),
      m = C.pitch * (1 - ride),
      u2 = u * u,
      u3 = u2 * u;
    d = (2 * u3 - 3 * u2 + 1) * travel + (u3 - 2 * u2 + u) * m + (u3 - u2) * m;
  }
  const glow = smooth(0.04, 0.12, ph) * (1 - smooth(0.28, 0.36, ph));
  return { s: C.shear + d, glow, ph, cut: 0.34 };
}
