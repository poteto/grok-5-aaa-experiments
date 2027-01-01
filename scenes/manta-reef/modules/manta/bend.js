import { SPAN_LAG, swimState, swimAlong } from './swim.js';
import { DURATION, MANTA_BEATS_PER_LOOP } from '../../scene/layout.js';
import { solveLoad } from './motion-wing.js';
import { solveTail } from './motion-tail.js';
import { heaveWave } from './motion-loop.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const BEND = { x0: 0.32, x1: 1.86, n: 40, tailN: 24, tailL: 1.656 };

export const strokeWave = (p0) => heaveWave(p0);
const N = BEND.n,
  SUB = 2,
  M = (N - 1) * SUB,
  LEN = BEND.x1 - BEND.x0,
  DS = LEN / M;

const P = {
  kIn: 0.25,
  kA: 0.25,
  kB: 1.0,
  kDrop: 0.85,
  up: 1.22,
  down: 0.98,
  cap: 1.25,
  capLow: 1.15,
  capMin: 0.6,
  lag: 1.9,
  lagOut: 0.9,
  inner: 0.12,
  outer: 0.04,
  bias: 0.05,
  low: 0.06,
  drift: 0.06,
  dn: 0.46,
  twist: 0.7,
  tlag: 0.65,
  axis: 0.4,
  camber: 0.8,
  sweep: 0.06,
  fwd: 1.0,
};
const share = (fn) => {
  const a = Float64Array.from({ length: M }, (_, i) => fn((i + 0.5) / M));
  const sum = a.reduce((x, y) => x + y);
  return a.map((x) => x / sum);
};

const K = share((s) => smooth(0.0, P.kIn, s) * (1 - P.kDrop * smooth(P.kA, P.kB, s)));

const KO = share((s) => smooth(0.25, 0.7, s) * (1 - 0.5 * smooth(0.8, 1, s)));
const UP = P.up,
  DOWN = P.down,
  MEAN = 0.5 * (UP - DOWN),
  CHORD_K = 1.4;

const lagS = (s) => (P.lag * SPAN_LAG * (Math.min(s, 0.5) + P.lagOut * Math.max(0, s - 0.5))) / TAU;

const phaseAngle = (p) => TAU * (p + ((0.5 - P.dn) * (1 - Math.cos(TAU * p))) / 2);

const chordWave = (p) => {
  const a = phaseAngle(p);
  return [Math.sin(a), Math.cos(a)];
};

const reach = (peak, lim) => {
  const r = lim / peak,
    k = 0.15;
  return clamp(0.5 * (r + 1.05 - Math.hypot(r - 1.05, k)), P.capMin, 1);
};

function settings(phase, turn, A, bank, side, twist = 1) {
  const sg = side ? -1 : 1,
    o = side ? 2.3 : 0;
  const inner = Math.max(0, -sg * turn),
    outer = Math.max(0, sg * turn);
  const drift = 0.6 * Math.sin(5 * A + 1.1 + o) + 0.5 * Math.sin(3 * A + 2.2 * o + (side ? 1 : 0));
  const roll = sg * bank;
  const amp = (1 - P.inner * inner - P.outer * outer) * (1 + P.drift * drift);
  const mean =
    MEAN +
    P.bias * (inner - outer) +
    P.low * Math.max(0, -roll) +
    0.07 * Math.sin((side ? 4 : 6) * A + o + 0.3) +
    sg * 0.04 * Math.sin(2 * A + 0.7);
  const half = 0.5 * (UP + DOWN) * amp;
  const dph = 0.03 * Math.sin(3 * A + 0.5) + 0.014 * Math.sin(5 * A + 2);
  const kU = reach(MEAN + 0.5 * (UP + DOWN), P.cap - roll),
    kD = reach(DOWN, P.capLow + roll);
  return {
    sg,
    roll,
    amp,
    mean,
    half,
    kU,
    kD,
    live: twist * Math.min(amp, 1.1),
    ph: phase + sg * dph,
    lagK: 1 + 0.08 * Math.sin(4 * A + o),
  };
}
function angle(q, lagPh) {
  const W = q.mean + q.half * Math.cos(phaseAngle(q.ph - lagPh));
  const g = clamp(0.5 + W / 0.6, 0, 1),
    e = g * g * (3 - 2 * g);
  return W * (q.kD + (q.kU - q.kD) * e);
}

const wingDrive = (A0) => (S, side, s) => {
  const q = settings(S.phase, clamp(S.turn / 0.3, -1, 1), TAU * S.u + A0, S.bank, side);
  return angle(q, q.lagK * lagS(s));
};
const NS = 360;
const PH0 = new Float64Array(NS + 1);
for (let i = 0; i <= NS; i++) PH0[i] = swimState(Math.min(DURATION - 1e-6, (i / NS) * DURATION)).phase;
const LOAD = solveLoad({ state: swimAlong, drive: wingDrive(0) });

function timeOfArgs(loopA, phase) {
  const t = (loopA / TAU) * DURATION,
    i = clamp(Math.round((t / DURATION) * NS), 0, NS);
  let d = phase - PH0[i];
  d -= MANTA_BEATS_PER_LOOP * Math.round(d / MANTA_BEATS_PER_LOOP);
  return Math.abs(d) < 0.1 ? t : null;
}
const RAMP = Float64Array.from({ length: N }, (_, i) => {
  const s = i / (N - 1);
  return P.twist * smooth(0.0, 0.6, s) * (0.7 + 0.3 * s) * (1 - 0.5 * smooth(0.6, 1.02, s));
});

const FWD = Float64Array.from(LOAD.at(0).side[0].front, (f, i) => P.axis * f * smooth(0, 0.3, i / (N - 1)));
const PIV = Float64Array.from({ length: N }, (_, i) => {
  const s = i / (N - 1);
  return 0.03 + 0.09 * Math.sin(Math.PI * s) - 0.06 * smooth(0.7, 1, s) + FWD[i];
});

const UNHOOK = Float64Array.from({ length: N }, (_, i) => {
  const x = (i / (N - 1)) * LEN + BEND.x0,
    e = Math.max(0, Math.min(x, 1.82) - 1.35);
  return P.fwd * e * e * 0.9 + P.fwd * 0.1 * smooth(0.6, 1.6, x);
});
const D = new Float64Array(M);

export function bendWings(out, off, args) {
  const t = timeOfArgs(args.loopA ?? 0, args.phase);
  bendFrom(out, off, args, t === null ? null : LOAD.at(t));
}
function bendFrom(out, off, { phase, turn = 0, loopA = 0 }, L, twist = 1) {
  let o = off;
  for (let side = 0; side < 2; side++) {
    const q = settings(phase, turn, loopA, L ? L.bank : 0, side, twist);
    const { live, ph } = q;
    const ld = L ? L.side[side] : null;
    for (let i = 0; i < M; i++) {
      const s = (i + 0.5) / M;
      D[i] = angle(q, q.lagK * lagS(s)) * K[i] + (ld ? ld.flex[i] : 0) * KO[i];
    }
    let th = 0,
      x = BEND.x0,
      y = 0;
    for (let i = 0; i <= M; i++) {
      if (i % SUB === 0) {
        const s = i / M,
          j = i / SUB;
        const [rate, heave] = chordWave(ph - P.tlag * q.lagK * lagS(s));
        const ramp = RAMP[j] * live * (1 - 0.25 * smooth(0.4, 1.2, Math.abs(th + q.roll)));
        let tw = -ramp * rate,
          cb = -0.5 * P.camber * CHORD_K * ramp * heave * (0.6 + 0.4 * smooth(0.2, 0.6, s));
        if (ld) {
          const e = ld.edge[j],
            a = ld.front[j] - FWD[j],
            c = ld.rear[j] + FWD[j],
            k = e / (c * c + a * c);
          tw -= twist * k * a;
          cb += twist * k;
          tw += ld.ctl * smooth(0.1, 0.6, s);
        }
        out[o++] = x;
        out[o++] = y;
        out[o++] = Math.cos(th);
        out[o++] = Math.sin(th);
        out[o++] = tw;
        out[o++] = P.sweep * (0.7 * rate + 0.72 * heave) * live * s * s + UNHOOK[j];
        out[o++] = PIV[j];
        out[o++] = cb;
      }
      if (i === M) break;
      const d = D[i],
        tm = th + 0.5 * d;
      x += Math.cos(tm) * DS;
      y += Math.sin(tm) * DS;
      th += d;
    }
  }
}

const whip = solveTail({ state: swimAlong, wave: strokeWave, n: BEND.tailN, len: BEND.tailL });
export function bendTail(out, off, args) {
  const t = timeOfArgs(args.loopA, args.phase);
  if (t === null) return plainTail(out, off, args);
  whip(out, off, t, args.pitch);
}

export function ownBend(state, { drift = 0, scale = 1, twist = 0.7 } = {}) {
  const load = solveLoad({ state: (t) => ({ ...state(t), glide: 0 }), drive: wingDrive(drift) });
  const inModel = (t) => {
    const S = state(t);
    return { ...S, position: S.position.map((v) => v / scale), speed: S.speed / scale };
  };
  const tail = solveTail({ state: inModel, wave: strokeWave, n: BEND.tailN, len: BEND.tailL });
  return {
    bendWings: (out, off, args) => bendFrom(out, off, { ...args, loopA: args.loopA + drift }, load.at(args.t), twist),
    bendTail: (out, off, args) => tail(out, off, args.t, args.pitch),
  };
}

function plainTail(out, off, { phase, flapW, turn, loopA, pitch }) {
  const n = BEND.tailN,
    ds = BEND.tailL / (n - 1);
  let x = 0,
    y = 0,
    z = 0,
    o = off;
  for (let i = 0; i < n; i++) {
    out[o++] = x;
    out[o++] = y;
    out[o++] = z;
    out[o++] = 0;
    const s = (i + 0.5) / (n - 1);
    const give = 0.35 + 0.65 * s;
    const yaw = turn * (i + 0.5) * ds * (0.4 + 0.4 * s) + 0.06 * Math.sin(loopA * 13 - 3.2 * s) * give * s * 1.4;
    const wave = 0.12 * Math.sin(TAU * (phase - 0.25 - 0.4 * s)) * flapW * give;
    const droop = -0.05 - 0.06 * s;
    const el = droop + pitch * smooth(0, 0.5, s) + wave + 0.03 * Math.sin(loopA * 9 - 2.6 * s + 1) * s;
    x += Math.sin(yaw) * ds;
    y += Math.sin(el) * ds;
    z += (1 - Math.cos(yaw) * Math.cos(el)) * ds;
  }
}
