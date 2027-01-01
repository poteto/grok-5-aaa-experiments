import * as layout from '../../scene/layout.js';
import { swimAlong, glideHold, layoutLean } from './swim.js';
import { cephPose } from './ceph.js';
import { table, at, vel, blur, frameOf, NL, DT, idx, wrapI, tOf, OPEN, clamp, smooth } from './motion-loop.js';

const { DURATION, cameraAt, macroHeight, MANTA_BODY_LENGTH, MANTA_BEATS_PER_LOOP } = layout;
const TAU = Math.PI * 2;

export const FOLLOW = { scale: 0.74, lag: 2.4, reach: 1.2, low: -0.4 };

const beatHz = (speed) => 0.189 + 0.223 * clamp(speed / (MANTA_BODY_LENGTH * FOLLOW.scale), 0.3, 1.6);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};

function proj(c, p) {
  const f = norm(sub(c.target, c.position)),
    r = norm([-f[2], 0, f[0]]),
    u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = sub(p, c.position),
    z = dot(d, f),
    k = Math.tan((c.fovY * Math.PI) / 360);
  return [dot(d, r) / (z * k), dot(d, u) / (z * k), z];
}

function solve() {
  const track = Array.from({ length: NL }, (_, i) => swimAlong(tOf(i) - FOLLOW.lag));
  const place = (S, ox, oy) => {
    const l = Math.hypot(S.forward[0], S.forward[2]);
    return [S.position[0] + (S.forward[2] / l) * ox, S.position[1] + oy, S.position[2] - (S.forward[0] / l) * ox];
  };
  const STEP = 10,
    K = Math.ceil(NL / STEP),
    cand = [];
  for (let a = -3; a <= 3; a++) for (let b = -2; b <= 1; b++) cand.push([(a / 3) * FOLLOW.reach, FOLLOW.low + b * 0.3]);
  const cost = [];
  for (let k = 0; k < K; k++) {
    const i = k * STEP,
      t = tOf(i),
      S = track[i],
      L = swimAlong(t),
      F = frameOf(L.forward, layoutLean(t)),
      c = cameraAt(OPEN ? clamp(t, 0, DURATION - 0.01) : t);
    const pl = proj(c, L.position),
      rl = 1.7 / (pl[2] * Math.tan((c.fovY * Math.PI) / 360));
    cost.push(
      cand.map(([ox, oy]) => {
        const p = place(S, ox, oy);
        let e = 0.3 * ox * ox + 0.5 * (oy - FOLLOW.low) ** 2;
        const d = sub(p, L.position);
        const q = Math.hypot(dot(d, F.l) / 3.3, dot(d, F.u) / 1.6, dot(d, F.f) / 2.5);
        e += 20 * smooth(1.15, 0.85, q);
        e += 3 * smooth(1.5, 0.8, Math.hypot(ox / (0.8 * FOLLOW.scale), oy / (0.7 * FOLLOW.scale)));
        let g = -1e9;
        for (const [dx, dz] of [
          [0, 0],
          [1.5, 0],
          [-1.5, 0],
          [0, 1.5],
          [0, -1.5],
        ])
          g = Math.max(g, macroHeight(p[0] + dx, p[2] + dz));
        e += 10 * smooth(3.2, 2.0, p[1] - g);
        const pf = proj(c, p);
        if (pf[2] > 1 && pl[2] > 1) {
          const rf = (1.7 * FOLLOW.scale) / (pf[2] * Math.tan((c.fovY * Math.PI) / 360));
          e += 4 * smooth(0.95, 0.4, Math.hypot(pf[0] - pl[0], pf[1] - pl[1]) / (rl + rf));
          e += 5 * smooth(0.9, 1.1, Math.abs(pf[1]) + rf * 0.5) + 5 * smooth(1.65, 1.9, Math.abs(pf[0]) + rf * 0.6);
          e += 6 * smooth(5.6, 4.5, pf[2]) + 3 * smooth(0.8, -0.8, pf[2] - pl[2]);
        }
        return e;
      }),
    );
  }
  const move = cand.map((a) => cand.map((b) => 3 * ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)));
  const laps = OPEN ? 1 : 2,
    T = K * laps;
  let acc = cand.map(() => 0);
  const back = [];
  for (let n = 0; n < T; n++) {
    const cc = cost[n % K],
      bk = new Int16Array(cand.length);
    acc = cand.map((_, j) => {
      let m = 1e18;
      for (let i = 0; i < cand.length; i++) {
        const v = acc[i] + move[i][j];
        if (v < m) {
          m = v;
          bk[j] = i;
        }
      }
      return m + cc[j];
    });
    back.push(bk);
  }
  let j = acc.indexOf(Math.min(...acc));
  const pick = new Array(K);
  for (let n = T - 1; n >= 0; n--) {
    if (n >= T - K) pick[n % K] = cand[j];
    j = back[n][j];
  }
  const raw = (q) =>
    blur(
      blur(
        table((_, i) => pick[Math.floor(i / STEP)][q]),
        1.2,
      ),
      1.0,
    );
  const ox = raw(0),
    oy = raw(1);
  const P = track.map((S, i) => place(S, ox[i], oy[i]));
  const ch = [0, 1, 2].map((q) =>
    blur(
      Float64Array.from(P, (p) => p[q]),
      0.4,
    ),
  );
  const raw3 = ch.map(vel),
    V = raw3.map((a) => blur(a, 0.5));
  const speed = blur(
    table((_, i) => Math.hypot(raw3[0][i], raw3[1][i], raw3[2][i])),
    0.3,
  );
  const yaw = table((_, i) => Math.atan2(V[0][i], V[2][i]));
  const turnRaw = table((_, i) => {
    const a = wrapI(i - 1),
      b = wrapI(i + 1);
    let d = yaw[a] - yaw[b];
    d -= TAU * Math.round(d / TAU);
    return OPEN ? d / (Math.max(1, b - a) * DT) : d / (2 * DT);
  });
  const turn = blur(blur(turnRaw, 0.5), 0.3);
  const hz = table((_, i) => beatHz(speed[i]));
  const beat = new Float64Array(NL);
  for (let i = 1; i < NL; i++) beat[i] = beat[i - 1] + 0.5 * (hz[i] + hz[i - 1]) * DT;
  let beats = beat[NL - 1] + (OPEN ? 0 : 0.5 * (hz[NL - 1] + hz[0]) * DT),
    gain = 1;
  if (!OPEN) {
    let n = Math.max(1, Math.round(beats));
    if (n === MANTA_BEATS_PER_LOOP) n += 1;
    gain = n / beats;
    beats = n;
  }
  const lead = Array.from({ length: NL }, (_, i) => swimAlong(tOf(i)));
  const phaseAt = (i, o) => beat[wrapI(i)] * gain + o + (OPEN ? 0 : beats * Math.floor(i / NL));
  let off = 0,
    best = -1;
  for (let k = 0; k < 40; k++) {
    let s = 0;
    for (let i = 0; i < NL; i += 6) {
      const d = phaseAt(i, k / 40) - lead[i].phase;
      s += Math.abs(Math.sin(Math.PI * d));
    }
    if (s > best) {
      best = s;
      off = k / 40;
    }
  }
  const refTurn = blur(
    table((_, i) => track[i].turn),
    0.3,
  );
  const lean = blur(
    table((t, i) => {
      const L = track[i],
        a = (t / DURATION) * TAU,
        k = 1 + 0.1 * Math.sin(5 * a + 2.1);
      return clamp(L.bank * k + 0.9 * clamp(turn[i] - refTurn[i], -0.3, 0.3), -0.8, 0.8);
    }),
    0.4,
  );
  const arcT = OPEN
    ? null
    : (() => {
        const c = new Float64Array(NL);
        for (let i = 1; i < NL; i++) c[i] = c[i - 1] + speed[i] * DT;
        const n = c[NL - 1] + speed[0] * DT;
        return c.map((v) => v / n);
      })();
  return {
    ch,
    V: raw3.map((a) => blur(a, 0.1)),
    F: V,
    speed,
    turn,
    curv: blur(turnRaw, 0.2),
    bank: lean,
    beat,
    gain,
    beats,
    off,
    arcT,
  };
}
let T = null;
const wrapT = (t) => ((t % DURATION) + DURATION) % DURATION;

export function followState(t) {
  return stateAt(wrapT(t));
}

export const followAlong = (t) => stateAt(OPEN ? t : wrapT(t));
function stateAt(t) {
  T ||= solve();
  const g = (a) => a.map((c) => at(c, t));
  const f = idx(t),
    i = Math.floor(f),
    u = f - i,
    j = wrapI(i),
    k = wrapI(i + 1);
  const b1 = T.beat[k] + (!OPEN && k === 0 ? T.beats / T.gain : 0),
    b = T.beat[j] + (b1 - T.beat[j]) * u;
  const beat = b * T.gain,
    phase = beat + T.off,
    speed = at(T.speed, t),
    turn = at(T.turn, t);
  const rate = at(T.curv, t);
  const a0 = T.arcT ? T.arcT[j] : 0,
    a1 = T.arcT ? (k === 0 ? 1 : T.arcT[k]) : 0;
  return {
    position: g(T.ch),
    forward: norm(g(T.F)),
    speed,
    curvature: rate / Math.max(speed, 0.3),
    turnRate: rate,
    beat,
    beatHz: beatHz(speed) * T.gain,
    arc: T.arcT ? a0 + (a1 - a0) * u : swimAlong(t - FOLLOW.lag).arc,
    u: t / DURATION,
    phase,
    glide: 0,
    turn,
    hold: glideHold(speed / FOLLOW.scale),
    pastCurve: at(T.turn, t - 0.8) / Math.max(speed, 0.5),
    bank: at(T.bank, t),
    cephL: fin(t, 1),
    cephR: fin(t, -1),
    velocity: g(T.V),
  };
}

const fin = (t, side) => {
  const c = swimAlong(t + 9)[side > 0 ? 'cephL' : 'cephR'];
  return [c[0], c[1], 0.5 + 0.3 * c[2], c[3]];
};

export function followCeph(t, side) {
  const c = cephPose(t + 9, side);
  return [c[0], c[1], 0.5 + 0.3 * c[2], c[3]];
}
