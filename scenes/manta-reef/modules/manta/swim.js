import * as layout from '../../scene/layout.js';

const { mantaAt, cameraAt, DURATION } = layout;

const OPEN = layout.mantaPath?.open === true;

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const wrapT = (t) => ((t % DURATION) + DURATION) % DURATION;
const diffT = (a, b) => (OPEN ? a - b : wrapT(a - b + DURATION / 2) - DURATION / 2);

export function glideHold() {
  return 0;
}

export const SPAN_LAG = 1.3;
const MID_LAG = (SPAN_LAG * 0.6) / TAU;

const beatAt = (t) => mantaAt(t / DURATION).beat;

export const CLOSE_T = (() => {
  let best = 0,
    bd = Infinity;
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * DURATION,
      m = mantaAt(t / DURATION).position,
      c = cameraAt(t).position;
    const d = Math.hypot(m[0] - c[0], m[1] - c[1], m[2] - c[2]);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best;
})();

const LEAD = 1.65;
const PHASE_OFF = (() => {
  const b = beatAt(CLOSE_T - LEAD);
  const o = MID_LAG - (b - Math.floor(b));
  return o - Math.round(o);
})();
export function glideWeight() {
  return 0;
}

const NT = 360,
  PADT = 120;
const TURN = (() => {
  const R = 16,
    n = OPEN ? NT + 1 : NT;
  const raw = Array.from(
    { length: n + (OPEN ? 2 * (R + PADT) : 0) },
    (_, i) => mantaAt((OPEN ? i - R - PADT : i) / NT).turnRate,
  );
  const out = new Float32Array(OPEN ? n + 2 * PADT : NT);
  for (let i = 0; i < out.length; i++) {
    let s = 0,
      w = 0;
    for (let k = -R; k <= R; k++) {
      const g = Math.exp(-(k * k) / 72);
      s += g * raw[OPEN ? i + k + R : (i + k + NT) % NT];
      w += g;
    }
    out[i] = s / w;
  }
  return out;
})();
function turnAt(t) {
  if (OPEN) {
    const q = clamp((t / DURATION) * NT + PADT, 0, TURN.length - 1.000001),
      j = Math.floor(q);
    return mix(TURN[j], TURN[j + 1], q - j);
  }
  const f = (wrapT(t) / DURATION) * NT,
    i = Math.floor(f) % NT;
  return mix(TURN[i], TURN[(i + 1) % NT], f - Math.floor(f));
}

const C_FAR = CLOSE_T + DURATION / 2;
const CRUISE = { b1: 0.3, b2: 0.12, steep: 0, lean: 0.34, soft: 0.45 };

const LAYOUT_LEAN = { b1: 0.22, b2: 0.1, steep: 0.35, lean: 0.52, soft: 0.36 };
const BEATS = layout.MANTA_BEATS_PER_LOOP,
  HERO = Math.round(beatAt(CLOSE_T - LEAD) + PHASE_OFF - MID_LAG) + MID_LAG;
const PAUSES = [3, 7]
  .filter((k) => k < BEATS - 2)
  .map((k) => {
    let b0 = HERO + k;
    const start = beatAt(0) + PHASE_OFF;
    while (b0 >= start + BEATS) b0 -= BEATS;
    while (b0 < start) b0 += BEATS;
    return { b0, b1: b0 + 1 };
  });
function pauseAt(beat) {
  let w = 0;
  for (const g of PAUSES) {
    const b = OPEN ? beat : g.b0 + ((((beat - g.b0 + 1) % BEATS) + BEATS) % BEATS) - 1;
    if (b > g.b1 + 0.1) continue;
    w = Math.max(w, smooth(g.b0 - 0.06, g.b0 + 0.1, b) * (1 - smooth(g.b1 - 0.14, g.b1 + 0.02, b)));
  }
  return w;
}
export function layoutLean(t) {
  const tt = OPEN ? t : (wrapT(t) / DURATION) * DURATION;
  return bankAt(tt, turnAt(tt), LAYOUT_LEAN, pauseAt(mantaAt(tt / DURATION).beat + PHASE_OFF));
}
function bankAt(t, turn, L = CRUISE, pause = 0) {
  const a = (t / DURATION) * TAU;
  const breathe = 1 + L.b1 * Math.sin(4 * a + 0.8) + L.b2 * Math.sin(7 * a + 2.0);
  const entry = clamp((Math.abs(turnAt(t + 1.0)) - Math.abs(turnAt(t - 1.0))) / 0.15, -1, 1);
  const dc = diffT(t, CLOSE_T) / 3.5;
  const far = smooth(0.5, 1, Math.cos(a - (C_FAR / DURATION) * TAU) * 0.5 + 0.5);
  const k = breathe * (1 + 0.25 * entry) * (1 + L.steep * pause) * (1 - 0.7 * far);
  return L.lean * (1 + 0.5 * Math.exp(-dc * dc)) * Math.tanh((turn * k) / L.soft);
}

function pulse(t, c, w) {
  const d = diffT(t, c) / w;
  return Math.exp(-d * d);
}
function cephAt(t, side) {
  const a = (t / DURATION) * TAU,
    C = CLOSE_T,
    L = side > 0;
  const o = L ? 0 : 1.5;
  const dip =
    pulse(t, C - 1.0 + o, 0.8) + pulse(t, C - 7 + o, 1.0) + pulse(t, C + 4.5 + o, 0.9) + pulse(t, C + 12 + o, 1.1);
  const tuck = pulse(t, C + 1.0 - o * 1.4, 0.9) + pulse(t, C - 3.5 + o, 1.0) + pulse(t, C + 17 + o, 1.3);
  const k = L ? 0 : 2.3;
  return [
    0.18 * Math.sin((L ? 11 : 13) * a + k) + 0.2 * dip - 0.12 * tuck,
    0.16 * Math.sin((L ? 12 : 10) * a + 1.0 + k) + 0.22 * tuck - 0.14 * dip,
    clamp(0.2 + 0.2 * Math.sin((L ? 5 : 4) * a + k) + 0.6 * dip, 0, 1),
    0.25 * Math.sin((L ? 9 : 8) * a + k) + 0.2 * tuck,
  ];
}

function stateAt(u, tt) {
  const m = mantaAt(u);
  const phase = m.beat + PHASE_OFF;
  const glide = glideWeight(phase);
  const turn = turnAt(tt);
  return {
    ...m,
    u,
    phase,
    glide,
    turn,
    hold: glideHold(m.speed),
    pastCurve: turnAt(tt - 0.8) / Math.max(m.speed, 0.5),
    bank: bankAt(tt, turn),
    cephL: cephAt(tt, 1),
    cephR: cephAt(tt, -1),
  };
}

export function swimState(t) {
  const u = wrapT(t) / DURATION;
  return stateAt(u, u * DURATION);
}

export const swimAlong = (t) => (OPEN ? stateAt(t / DURATION, t) : swimState(t));
