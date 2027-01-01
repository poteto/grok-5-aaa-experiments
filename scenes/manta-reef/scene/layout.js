import { makeLoopBSpline, clamp, smoothstep, mix } from '../engine/math.js';
import { makeNoise } from '../engine/rng.js';
import { attachWorld } from '../engine/camera-link.js';
import * as layoutSelf from './layout.js';
import { bindStaging } from './shots/staging.js';

export const DURATION = 36;

import { bindLand, landHeight, LAND_BOMMIES } from './wland.js';
export const CHANNEL_FLOOR = -15;

export const BOMMIES = LAND_BOMMIES;

export function channelCenter(z) {
  return Math.sin(z * 0.045) * 3.0 + 1.0;
}

bindLand(() => ({ cameraAt, mantaAt, duration: DURATION, path: mantaPath, events: STAGING.events }));

export function macroHeight(x, z) {
  return landHeight(x, z);
}

export const CAVES = [{ x: -5.2, y: -12.5, z: 0.5, r: 1.6 }];

export const MANTA_DISC_WIDTH = 3.6;

export const MANTA_BODY_LENGTH = (MANTA_DISC_WIDTH * 1.85) / 3.5;
const mantaPts = [
  [-2.5, -9.11, -6.5],
  [-2.5, -9.02, -4.85],
  [-2.5, -8.89, -3.21],
  [-2.5, -8.74, -1.56],
  [-2.5, -8.59, 0.08],
  [-2.43, -8.43, 1.73],
  [-1.8, -8.29, 3.23],
  [-0.6, -8.17, 4.35],
  [0.94, -8.08, 4.87],
  [2.57, -8.02, 4.72],
  [3.99, -8.0, 3.91],
  [4.96, -8.02, 2.6],
  [5.3, -8.09, 1.0],
  [5.3, -8.18, -0.65],
  [5.3, -8.31, -2.29],
  [5.3, -8.46, -3.94],
  [5.3, -8.61, -5.58],
  [5.23, -8.77, -7.23],
  [4.6, -8.91, -8.73],
  [3.4, -9.03, -9.85],
  [1.86, -9.12, -10.37],
  [0.23, -9.18, -10.22],
  [-1.19, -9.2, -9.41],
  [-2.16, -9.18, -8.1],
];
export const mantaPath = makeLoopBSpline(mantaPts);

export function mantaWingbeatHz(speed) {
  return 0.189 + (0.223 * speed) / MANTA_BODY_LENGTH;
}

function mantaSpeedWeight(s) {
  const p = mantaPath.at(s);
  const near = smoothstep(-8, 1, p[2]);
  const turn = Math.min(1, Math.abs(mantaPath.curvature(s)) * 4);
  return 1.12 - 0.22 * near - 0.08 * turn;
}

const MANTA_TABLE = (() => {
  const N = 1024,
    ds = mantaPath.length / N;
  const w = [],
    time = [0];
  for (let i = 0; i < N; i++) w.push(mantaSpeedWeight((i + 0.5) / N));
  let raw = 0;
  for (let i = 0; i < N; i++) raw += ds / w[i];
  const k = raw / DURATION;
  const beats = [0];
  for (let i = 0; i < N; i++) {
    const dt = ds / (w[i] * k);
    time.push(time[i] + dt);
    beats.push(beats[i] + dt * mantaWingbeatHz(w[i] * k));
  }
  const totalBeats = Math.max(1, Math.round(beats[N]));
  const beatScale = totalBeats / beats[N];
  return { N, k, time, beats: beats.map((b) => b * beatScale), totalBeats, beatScale };
})();
export const MANTA_BEATS_PER_LOOP = MANTA_TABLE.totalBeats;

function mantaArcAtTime(t) {
  const { N, time } = MANTA_TABLE;
  const laps = Math.floor(t / DURATION);
  const tt = t - laps * DURATION;
  let lo = 0,
    hi = N;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time[mid] <= tt) lo = mid;
    else hi = mid;
  }
  const f = (tt - time[lo]) / (time[hi] - time[lo]);
  return {
    s: (lo + f) / N,
    beat: mix(MANTA_TABLE.beats[lo], MANTA_TABLE.beats[hi], f) + laps * MANTA_TABLE.totalBeats,
  };
}

export const MANTA_TIME0 = (() => {
  const { N, time } = MANTA_TABLE;
  for (let i = 0; i < N; i++) if (mantaPath.at(i / N)[2] > 0.5) return (time[i] - 7 + DURATION) % DURATION;
  return 0;
})();

export function mantaAt(u) {
  const { s, beat } = mantaArcAtTime(u * DURATION + MANTA_TIME0);
  const speed = mantaSpeedWeight(s) * MANTA_TABLE.k;
  const curvature = mantaPath.curvature(s);
  return {
    position: mantaPath.at(s),
    forward: mantaPath.tangent(s),
    speed,
    curvature,
    turnRate: curvature * speed,
    beat,
    beatHz: mantaWingbeatHz(speed) * MANTA_TABLE.beatScale,
    arc: s,
  };
}

export const STAGING = bindStaging({ mantaAt, span: MANTA_DISC_WIDTH });

const CAM_KEYS = [
  [-0.2, -11.4, 7.0, 6, -6],
  [-0.9, -11.5, 7.4, 7, -6],
  [-1.3, -11.5, 8.4, 8, -7],
  [-1.3, -11.5, 9.3, 8, -7],
  [-1.0, -11.5, 10.1, 6, -8],
  [-0.6, -11.4, 11.0, -1, -9],
  [-0.1, -11.4, 11.7, -6, -10],
  [0.4, -11.4, 11.9, -7, -10],
  [0.7, -11.4, 11.2, -6, -9],
  [0.7, -11.4, 10.0, -3, -8],
  [0.5, -11.4, 8.6, 2, -7],
  [0.2, -11.4, 7.6, 5, -6],
];
const CAM_FOV = 50;
const CAM_LOOK = 10;

const CAM_FIT = (() => {
  const N = 144,
    H = 4,
    D = 5,
    R = Math.PI / 180;
  const key = (u, c) => {
    const n = CAM_KEYS.length,
      f = u * n,
      i = Math.floor(f) % n,
      s = f - Math.floor(f);
    const a = CAM_KEYS[(i + n - 1) % n][c],
      b = CAM_KEYS[i][c],
      d = CAM_KEYS[(i + 1) % n][c],
      e = CAM_KEYS[(i + 2) % n][c];
    return 0.5 * (2 * b + (d - a) * s + (2 * a - 5 * b + 4 * d - e) * s * s + (3 * b - a - 3 * d + e) * s * s * s);
  };
  const rows = [];
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const p = [key(u, 0), key(u, 1), key(u, 2)];
    const m = mantaAt(u).position;
    const dx = m[0] - p[0],
      dy = m[1] - p[1],
      dz = m[2] - p[2];
    const my = Math.atan2(dx, -dz),
      mp = Math.atan2(dy, Math.hypot(dx, dz));
    rows.push([...p, my + key(u, 3) * R, mp + key(u, 4) * R]);
  }
  const fit = [];
  for (let c = 0; c < D; c++) {
    const co = [];
    for (let h = 0; h <= H; h++) {
      let re = 0,
        im = 0;
      for (let i = 0; i < N; i++) {
        const a = (2 * Math.PI * h * i) / N;
        re += rows[i][c] * Math.cos(a);
        im += rows[i][c] * Math.sin(a);
      }
      const g = (h ? 2 : 1) / N;
      co.push([re * g, im * g]);
    }
    fit.push(co);
  }
  return fit;
})();

export function cameraAt(t) {
  return shotCamera(t);
}

export function baseCameraAt(t) {
  const a = (t / DURATION) * Math.PI * 2;
  const v = CAM_FIT.map((co) => {
    let s = co[0][0];
    for (let h = 1; h < co.length; h++) s += co[h][0] * Math.cos(a * h) + co[h][1] * Math.sin(a * h);
    return s;
  });
  const sw = Math.sin(a * 4 + 0.6),
    sw2 = Math.sin(a * 6 + 2.1);
  const position = [
    v[0] + sw * 0.07 + sw2 * 0.025,
    v[1] + Math.sin(a * 4 + 2.0) * 0.06 + sw2 * 0.02,
    v[2] + Math.sin(a * 4 + 1.2) * 0.08,
  ];
  const yaw = v[3] + Math.sin(a * 5 + 0.3) * 0.006 + Math.sin(a * 9 + 1.7) * 0.002;
  const pitch = v[4] + Math.sin(a * 4 + 2.6) * 0.005 + Math.sin(a * 7 + 0.9) * 0.002;
  const cp = Math.cos(pitch) * CAM_LOOK;
  const target = [
    position[0] + Math.sin(yaw) * cp,
    position[1] + Math.sin(pitch) * CAM_LOOK,
    position[2] - Math.cos(yaw) * cp,
  ];
  return { position, target, fovY: CAM_FOV };
}

export const ANEMONE_ANCHORS = [
  { x: 3.6, z: 7.9, size: 1.0, species: 'magnifica' },
  { x: 5.0, z: 6.8, size: 0.7, species: 'magnifica' },
  { x: 4.4, z: 8.6, size: 0.55, species: 'entacmaea' },
  { x: -5.6, z: 3.2, size: 0.8, species: 'magnifica' },
  { x: -6.4, z: -6.5, size: 0.75, species: 'stichodactyla' },
];

export const SCHOOL_REGIONS = [
  { id: 'fusiliers', kind: 'fusilier', center: [0, -8.5, -8], radius: [7, 1.5, 10], count: 260 },
  { id: 'anthias-station', kind: 'anthias', center: [-10.5, -6.8, -3], radius: [4, 1.2, 5], count: 220 },
  { id: 'chromis-rock', kind: 'chromis', center: [4.5, -10.6, 7.0], radius: [1.6, 0.8, 1.4], count: 70 },
  { id: 'anthias-east', kind: 'anthias', center: [14.5, -8.0, -3], radius: [3, 1.0, 6], count: 160 },
  { id: 'jacks', kind: 'jack', center: [2, -6.5, -18], radius: [6, 1.5, 5], count: 18 },
];

export const SUN_DIR_AIR = [0.35, 0.88, -0.32];

const shotCamera = attachWorld({ duration: DURATION, layout: layoutSelf, mantaAt, macroHeight, baseCameraAt });
