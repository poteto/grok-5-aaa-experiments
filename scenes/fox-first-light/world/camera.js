import { bindCoverage } from './camera_cover.js';
import { COVER } from './shots.js';
import { shotAt, retime, baseHeight, BEATS, FOX_PATH, DURATION, CAMERA_TRACK } from './layout.js';

export const SENSOR_HEIGHT_MM = 20.25;
const ASPECT = 16 / 9;

let world = null;
let table = null;
let tableKey = null;

export function setCameraWorld(w) {
  w = w?.physics?.authored?.camera || w;
  if (w === world) return;
  world = w;
  table = null;
  tableKey = null;
  COVER.reset();
}
export function setCameraFox(fox) {
  setCameraWorld({ fox });
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);

function keyedSmooth(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const t0 = keys[i][0],
    t1 = keys[i + 1][0],
    h = t1 - t0,
    u = (t - t0) / h;
  const tan = (k) => {
    if (k <= 0 || k >= n - 1) return 0;
    const d0 = (keys[k][1] - keys[k - 1][1]) / (keys[k][0] - keys[k - 1][0]);
    const d1 = (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]);
    if (d0 * d1 <= 0) return 0;
    return ((keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0])) * 0.5 + (d0 + d1) * 0.25;
  };
  const m0 = tan(i) * h,
    m1 = tan(i + 1) * h;
  const u2 = u * u,
    u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * keys[i][1] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * keys[i + 1][1] + (u3 - u2) * m1
  );
}

function fallbackFox(t) {
  const land = FOX_PATH.pounceLand[0] - 0.3;
  const x = keyedSmooth(
    [
      [0, FOX_PATH.start[0]],
      [BEATS.stalkEnd, FOX_PATH.stalkEnd[0]],
      [BEATS.launch, FOX_PATH.stalkEnd[0] + 0.1],
      [BEATS.impact, land],
      [BEATS.restEnd, land + 0.2],
      [DURATION, FOX_PATH.exit[0]],
    ],
    t,
  );
  const z = keyedSmooth(
    [
      [0, FOX_PATH.start[1]],
      [BEATS.stalkEnd, FOX_PATH.stalkEnd[1]],
      [BEATS.impact, FOX_PATH.pounceLand[1]],
      [BEATS.restEnd, FOX_PATH.pounceLand[1]],
      [DURATION, FOX_PATH.exit[1]],
    ],
    t,
  );
  let y = 0;
  if (t > BEATS.launch && t < BEATS.impact) {
    const u = (t - BEATS.launch) / (BEATS.impact - BEATS.launch);
    y = 4 * 0.3 * u * (1 - u);
  }
  const root = [x, baseHeight(x, z) + y, z];
  return { root, head: [x + 0.36, root[1] + 0.45, z], nose: [x + 0.55, root[1] + 0.42, z], headFwd: [1, 0, 0] };
}

function terrainH(x, z) {
  const h = world?.terrain?.height;
  return h ? h(x, z) : baseHeight(x, z);
}

const DOLLY_LONG = [
  [0.0, -4.6, 13.5, 0.52],
  [3.5, -3.9, 13.35, 0.51],
  [7.0, -3.0, 13.1, 0.5],
  [9.6, -2.5, 12.95, 0.49],
  [11.4, -2.3, 12.9, 0.5],
  [14.5, -1.8, 12.8, 0.5],
  [17.0, -1.3, 12.75, 0.51],
  [20.0, -0.5, 12.8, 0.53],
];

const DOLLY_NEAR = [
  [0.0, -3.4, 7.3, 0.5],
  [3.5, -2.4, 7.0, 0.48],
  [7.0, -1.4, 6.7, 0.46],
  [9.6, -0.8, 6.5, 0.45],
  [11.4, -0.6, 6.45, 0.46],
  [14.5, 0.2, 6.2, 0.46],
  [17.0, 0.9, 6.0, 0.48],
  [20.0, 2.2, 6.2, 0.54],
];
let mode = 'auto';

export function setCameraMode(m) {
  mode = m;
  table = null;
}
function pickDolly() {
  if (mode === 'long') return DOLLY_LONG;
  if (mode === 'near') return DOLLY_NEAR;
  const trees = world?.forest?.trees;
  if (!trees || !trees.length) return DOLLY_LONG;
  let blocked = 0;
  for (const tr of trees) {
    for (const d of DOLLY_LONG) {
      for (const f of [FOX_PATH.start, FOX_PATH.stalkEnd, FOX_PATH.pounceLand, FOX_PATH.exit]) {
        if (Math.abs(f[0] - d[1]) > 9) continue;
        const vx = f[0] - d[1],
          vz = f[1] - d[2];
        const u = clamp(((tr.x - d[1]) * vx + (tr.z - d[2]) * vz) / (vx * vx + vz * vz), 0, 1);
        if (u > 0.92) continue;
        if (Math.hypot(tr.x - d[1] - vx * u, tr.z - d[2] - vz * u) < 0.5 + (tr.r || 0.15)) {
          blocked++;
          break;
        }
      }
      if (blocked > 2) return DOLLY_NEAR;
    }
  }
  return DOLLY_LONG;
}

const TRIPOD_AT = retime(8.0);

const FRAME = {
  fill: 0.37,
  main: 2.7,
  exit: 1.22,
  leadStart: 0.21,
  lead: 0.19,
  leadListen: 0.16,
  leadLand: 0.1,
  leadRest: 0.17,
  leadExit: 0.12,
  lift: 0.05,
  react: 0.05,
  settle: 0.45,
  chunk: 0.6,
  swell: 0.1,
  exitDelay: 0.1,
  exitEase: 1.8,
};
const FSTOP = 4.2;

function gauss(arr, sigma) {
  const n = arr.length,
    R = Math.max(1, Math.ceil(sigma * 3));
  const w = [];
  let ws = 0;
  for (let k = -R; k <= R; k++) {
    const v = Math.exp(-0.5 * (k / sigma) ** 2);
    w.push(v);
    ws += v;
  }
  const isV = Array.isArray(arr[0]);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    if (isV) {
      const acc = new Array(arr[0].length).fill(0);
      for (let k = -R; k <= R; k++) {
        const v = arr[clamp(i + k, 0, n - 1)],
          g = w[k + R] / ws;
        for (let c = 0; c < acc.length; c++) acc[c] += v[c] * g;
      }
      out[i] = acc;
    } else {
      let acc = 0;
      for (let k = -R; k <= R; k++) acc += (arr[clamp(i + k, 0, n - 1)] * w[k + R]) / ws;
      out[i] = acc;
    }
  }
  return out;
}

const DIRS = (() => {
  const d = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) === 1 || Math.abs(x) + Math.abs(y) + Math.abs(z) === 3)
          d.push([x, y, z]);
      }
  return d;
})();
function buildProxy(fox) {
  const rest = fox?.rest;
  if (
    !rest?.data ||
    !rest.vertexCount ||
    !rest.skinIndex ||
    !rest.skinWeight ||
    !fox.boneMatrices ||
    !(fox.boneCount > 1)
  )
    return null;
  const st = fox.skin?.stride || 20,
    nb = fox.boneCount,
    d = rest.data;
  const best = new Float32Array(nb * DIRS.length).fill(-Infinity);
  const pick = new Int32Array(nb * DIRS.length).fill(-1);
  const eyeIdx = (fox.bones || []).map((b, i) => (/^eye/.test(b) ? i : -1)).filter((i) => i >= 0);
  const eyeAcc = eyeIdx.map(() => [0, 0, 0, 0]);
  const dom = (k) => {
    let b = 0,
      w = -1;
    for (let j = 0; j < 4; j++)
      if (rest.skinWeight[k * 4 + j] > w) {
        w = rest.skinWeight[k * 4 + j];
        b = rest.skinIndex[k * 4 + j];
      }
    return b;
  };
  for (let k = 0; k < rest.vertexCount; k++) {
    const b = dom(k);
    if (b >= nb) continue;
    const o = k * st,
      fur = Math.min(0.08, Math.max(0, d[o + 3] || 0)) * 0.7;
    const px = d[o] + d[o + 4] * fur,
      py = d[o + 1] + d[o + 5] * fur,
      pz = d[o + 2] + d[o + 6] * fur;
    for (let j = 0; j < DIRS.length; j++) {
      const s = px * DIRS[j][0] + py * DIRS[j][1] + pz * DIRS[j][2];
      if (s > best[b * DIRS.length + j]) {
        best[b * DIRS.length + j] = s;
        pick[b * DIRS.length + j] = k;
      }
    }
    const ei = eyeIdx.indexOf(b);
    if (ei >= 0) {
      const a = eyeAcc[ei];
      a[0] += d[o];
      a[1] += d[o + 1];
      a[2] += d[o + 2];
      a[3]++;
    }
  }
  const verts = [...new Set(pick)].filter((k) => k >= 0);
  const P = new Float32Array(verts.length * 3),
    BI = new Uint16Array(verts.length * 4),
    BW = new Float32Array(verts.length * 4);
  verts.forEach((k, i) => {
    const o = k * st,
      fur = Math.min(0.08, Math.max(0, d[o + 3] || 0)) * 0.7;
    for (let c = 0; c < 3; c++) P[i * 3 + c] = d[o + c] + d[o + 4 + c] * fur;
    for (let j = 0; j < 4; j++) {
      BI[i * 4 + j] = rest.skinIndex[k * 4 + j];
      BW[i * 4 + j] = rest.skinWeight[k * 4 + j];
    }
  });
  const eyes = eyeAcc
    .map((a, i) => (a[3] ? { b: eyeIdx[i], p: [a[0] / a[3], a[1] / a[3], a[2] / a[3]] } : null))
    .filter(Boolean);
  const xf = (m, b, x, y, z, out, o, w) => {
    const q = b * 16;
    out[o] += w * (m[q] * x + m[q + 4] * y + m[q + 8] * z + m[q + 12]);
    out[o + 1] += w * (m[q + 1] * x + m[q + 5] * y + m[q + 9] * z + m[q + 13]);
    out[o + 2] += w * (m[q + 2] * x + m[q + 6] * y + m[q + 10] * z + m[q + 14]);
  };
  return {
    count: verts.length,
    at(t) {
      const m = fox.boneMatrices(t);
      const out = new Float32Array(verts.length * 3);
      for (let i = 0; i < verts.length; i++)
        for (let j = 0; j < 4; j++) {
          const w = BW[i * 4 + j];
          if (w > 0) xf(m, BI[i * 4 + j], P[i * 3], P[i * 3 + 1], P[i * 3 + 2], out, i * 3, w);
        }
      const ey = eyes.map((e) => {
        const o = [0, 0, 0];
        xf(m, e.b, e.p[0], e.p[1], e.p[2], o, 0, 1);
        return o;
      });
      return { pts: out, eyes: ey };
    },
  };
}

const HZ = 60;
const CH = 9;

function build() {
  const DOLLY = pickDolly();
  const foxEval = world?.fox?.evaluate ? (t) => world.fox.evaluate(t) : fallbackFox;
  const proxy = buildProxy(world?.fox);
  motionProxy = proxy;
  motionProxyKey = world?.fox;
  const n = Math.round(DURATION * HZ) + 1;
  const dt = 1 / HZ;
  const smooth = (arr, sigma) => {
    if (sigma <= 0) return arr.slice();
    const a = 1 - Math.exp(-dt / (sigma * 0.7));
    const out = arr.map((v) => (Array.isArray(v) ? v.slice() : v));
    const isV = Array.isArray(arr[0]);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < n; i++) {
        if (isV) for (let k = 0; k < out[i].length; k++) out[i][k] = out[i - 1][k] + (out[i][k] - out[i - 1][k]) * a;
        else out[i] = out[i - 1] + (out[i] - out[i - 1]) * a;
      }
      for (let i = n - 2; i >= 0; i--) {
        if (isV) for (let k = 0; k < out[i].length; k++) out[i][k] = out[i + 1][k] + (out[i][k] - out[i + 1][k]) * a;
        else out[i] = out[i + 1] + (out[i] - out[i + 1]) * a;
      }
    }
    return out;
  };
  const follow = (arr, omega, init) => {
    const isV = Array.isArray(arr[0]);
    const dim = isV ? arr[0].length : 1;
    const get = (v, k) => (isV ? v[k] : v);
    const x = new Array(dim),
      v = new Array(dim).fill(0);
    for (let k = 0; k < dim; k++) x[k] = get(init ?? arr[0], k);
    const out = [];
    for (let i = 0; i < n; i++) {
      const w = typeof omega === 'function' ? omega(i * dt) : omega;
      const e = Math.exp(-w * dt);
      for (let k = 0; k < dim; k++) {
        const g = get(arr[i], k),
          d = x[k] - g,
          tmp = (v[k] + w * d) * dt;
        x[k] = g + (d + tmp) * e;
        v[k] = (v[k] - w * tmp) * e;
      }
      out.push(isV ? x.slice() : x[0]);
    }
    return out;
  };
  const eyes = [],
    com = [],
    fwd = [],
    cloud = [];
  let tailLen = 0.7,
    noseLen = 0.45;
  {
    const rest = world?.fox?.rest;
    if (!proxy && rest?.data && rest.vertexCount) {
      let mn = Infinity,
        mx = -Infinity;
      const st = world.fox.skin?.stride || 20;
      for (let k = 0; k < rest.vertexCount; k++) {
        const x = rest.data[k * st];
        if (x < mn) mn = x;
        if (x > mx) mx = x;
      }
      if (isFinite(mn) && mx > mn) {
        tailLen = Math.max(0.3, -mn) + 0.06;
        noseLen = Math.max(0.3, mx) + 0.03;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    const e = foxEval(t) || fallbackFox(t);
    const r = e.root || e.head;
    const h = e.head || [r[0] + 0.35, r[1] + 0.45, r[2]];
    let f = e.fwd ? [e.fwd[0], e.fwd[2] ?? e.fwd[1]] : [h[0] - r[0], h[2] - r[2]];
    const fl = Math.hypot(f[0], f[1]) || 1;
    f = [f[0] / fl, f[1] / fl];
    fwd.push(f);
    com.push(e.com || [r[0], r[1] + 0.3, r[2]]);
    let pts, ey;
    if (proxy) {
      const p = proxy.at(t);
      pts = p.pts;
      ey = p.eyes;
    } else {
      const g = Math.min(terrainH(r[0], r[2]), r[1]);
      const at = (s, y) => [r[0] + f[0] * s, y, r[2] + f[1] * s];
      pts = Float32Array.from([
        ...at(noseLen, h[1]),
        ...at(-tailLen, r[1] + 0.25),
        ...at(-tailLen, r[1] + 0.42),
        h[0],
        h[1] + 0.13,
        h[2],
        ...at(0.2, g),
        ...at(-0.2, g),
        ...at(0, r[1] + 0.45),
      ]);
      ey = [];
    }
    if (!ey.length)
      ey = [e.nose ? [mix(h[0], e.nose[0], 0.3), mix(h[1], e.nose[1], 0.3) + 0.02, mix(h[2], e.nose[2], 0.3)] : h];
    for (let k = 0; k < pts.length; k += 3) {
      const g = terrainH(pts[k], pts[k + 2]);
      if (pts[k + 1] < g) pts[k + 1] = g;
    }
    cloud.push(pts);
    eyes.push(ey);
  }
  const idx = (t) => clamp(Math.round(t * HZ), 0, n - 1);
  const comS = smooth(
    com.map((c) => [c[0], c[2]]),
    0.08,
  );
  const speed = comS.map((_, i) => {
    const a = Math.max(0, i - 4),
      b = Math.min(n - 1, i + 4);
    return Math.hypot(comS[b][0] - comS[a][0], comS[b][1] - comS[a][1]) / ((b - a) * dt);
  });
  const travel = (a, b) => Math.hypot(comS[b][0] - comS[a][0], comS[b][1] - comS[a][1]);
  const bouts = (i0, i1, th = 0.12) => {
    let out = [];
    for (let i = i0; i <= i1; i++) {
      if (speed[i] <= th) continue;
      let j = i;
      while (j < i1 && speed[j + 1] > th) j++;
      if (out.length && i - out[out.length - 1][1] < 0.3 * HZ) out[out.length - 1][1] = j;
      else out.push([i, j]);
      i = j;
    }
    return out.filter(([a, b]) => travel(a, b) > 0.2);
  };
  const dollyKeys = (k) => DOLLY.map((d) => [retime(d[0]), d[k]]);
  const kx = dollyKeys(1),
    kz = dollyKeys(2),
    kh = dollyKeys(3);
  const trackRaw = [];
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    trackRaw.push([keyedSmooth(kx, t), keyedSmooth(kh, t), keyedSmooth(kz, t)]);
  }
  const trackS = smooth(trackRaw, 0.6);
  const groundS = smooth(
    trackS.map((c) => terrainH(c[0], c[2])),
    1.2,
  );
  const iT = idx(TRIPOD_AT);
  const tripod = [trackS[iT][0], groundS[iT] + trackS[iT][1], trackS[iT][2]];
  const tL = BEATS.launch,
    tI = BEATS.impact;
  const stalkBouts = bouts(0, idx(BEATS.listenEnd));
  const iStop = stalkBouts.length ? stalkBouts[stalkBouts.length - 1][1] : 0;
  const tStop = iStop * dt;
  const tRelease = tL - 0.2;
  const tSettle = Math.min(tStop + 0.45, tRelease - 0.6);
  const exitBouts = bouts(idx(BEATS.emerge + 0.6), n - 1, 0.25).filter(([a, b]) => travel(a, b) > 0.6);
  const iExit = exitBouts.length ? exitBouts[0][0] : n - 1;
  const tExit = iExit * dt;
  const cam = new Array(n).fill(tripod);
  const basis = (c, a) => {
    let fx = a[0] - c[0],
      fy = a[1] - c[1],
      fz = a[2] - c[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const ux = -rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy;
    return { f: [fx, fy, fz], r: [rx, 0, rz], u: [ux, uy, uz], dist: fl };
  };
  const boxOf = (i, c, a) => {
    const B = basis(c, a),
      pts = cloud[i];
    let lo = Infinity,
      hi = -Infinity,
      vlo = Infinity,
      vhi = -Infinity;
    for (let k = 0; k < pts.length; k += 3) {
      const dx = pts[k] - c[0],
        dy = pts[k + 1] - c[1],
        dz = pts[k + 2] - c[2];
      const z = Math.max(0.1, dx * B.f[0] + dy * B.f[1] + dz * B.f[2]);
      const sx = (dx * B.r[0] + dz * B.r[2]) / z;
      const sy = (dx * B.u[0] + dy * B.u[1] + dz * B.u[2]) / z;
      if (sx < lo) lo = sx;
      if (sx > hi) hi = sx;
      if (sy < vlo) vlo = sy;
      if (sy > vhi) vhi = sy;
    }
    return { lo, hi, vlo, vhi, B };
  };
  const shiftAim = (c, a, B, sx, sy) => [
    a[0] + (B.r[0] * sx + B.u[0] * sy) * B.dist,
    a[1] + B.u[1] * sy * B.dist,
    a[2] + (B.r[2] * sx + B.u[2] * sy) * B.dist,
  ];
  const center = [],
    size = [];
  for (let i = 0; i < n; i++) {
    const c = cam[i];
    const a0 = [com[i][0], Math.max(com[i][1], terrainH(com[i][0], com[i][2]) + 0.15), com[i][2]];
    const b = boxOf(i, c, a0);
    center.push(shiftAim(c, a0, b.B, (b.lo + b.hi) * 0.5, (b.vlo + b.vhi) * 0.5));
    size.push([(b.hi - b.lo) * b.B.dist, (b.vhi - b.vlo) * b.B.dist]);
  }
  const angOf = (c, p) => {
    const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    return [Math.atan2(d[0], -d[2]), Math.asin(clamp(d[1] / len3(d), -1, 1))];
  };
  const dirOf = (y, p) => [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
  const dist = center.map((a, i) => len3([a[0] - cam[i][0], a[1] - cam[i][1], a[2] - cam[i][2]]));
  const ang = center.map((a, i) => angOf(cam[i], a));
  const angS = smooth(ang, 0.1);
  const angSlow = smooth(ang, 0.35);
  const faceS = smooth(
    fwd.map((f, i) => {
      const B = basis(cam[i], center[i]);
      return f[0] * B.r[0] + f[1] * B.r[2];
    }),
    0.4,
  );
  const mean = (arr, a, b) => {
    let s = 0;
    for (let i = a; i <= b; i++) s += arr[i];
    return s / (b - a + 1);
  };
  const maxOf = (arr, a, b) => {
    let s = -Infinity;
    for (let i = a; i <= b; i++) s = Math.max(s, arr[i]);
    return s;
  };
  const iRel = idx(tRelease),
    iLand = idx(tI + 0.6),
    iRest = Math.min(n - 1, idx(BEATS.emerge + 0.5));
  const iHoldEnd = Math.max(iRest, iExit);
  const sizeW = size.map((s) => s[0]),
    sizeH = size.map((s) => s[1]);
  const dMain = dist[idx(mix(tSettle, tRelease, 0.5))];
  let arcLo = Infinity,
    arcHi = -Infinity;
  for (let i = iRel; i <= iHoldEnd; i++) {
    const h = sizeH[i] / dist[i] / 2;
    arcLo = Math.min(arcLo, ang[i][1] - h);
    arcHi = Math.max(arcHi, ang[i][1] + h);
  }
  const wFit = proxy
    ? clamp(mean(sizeW, idx(tSettle), Math.max(idx(tSettle), idx(BEATS.listenEnd))) / FRAME.fill, 2.3, 3.4)
    : FRAME.main;
  const wMain = Math.max(
    wFit,
    maxOf(sizeW, 0, iHoldEnd) / 0.5,
    (maxOf(sizeH, 0, iHoldEnd) * ASPECT) / 0.66,
    ((arcHi - arcLo) * dMain * ASPECT) / 0.64,
  );
  const A = wMain / dMain;
  const AH = A / ASPECT;
  const compose = (i, lead, lift = FRAME.lift, src = angS) => [
    src[i][0] + clamp(faceS[i] * 1.3, -1, 1) * lead * A,
    src[i][1] + lift * AH,
  ];
  const meanAng = (a, b) => {
    let y = 0,
      p = 0;
    for (let i = a; i <= b; i++) {
      y += ang[i][0];
      p += ang[i][1];
    }
    return [y / (b - a + 1), p / (b - a + 1)];
  };
  const composeHold = (a, b, lead, lift = FRAME.lift) => {
    const m = meanAng(a, b);
    return [m[0] + clamp(mean(faceS, a, b) * 1.3, -1, 1) * lead * A, m[1] + lift * AH];
  };
  const aim = new Array(n);
  const moves = [];
  let cur = compose(0, FRAME.leadStart),
    filled = 0;
  const holdTo = (i) => {
    for (; filled <= Math.min(n - 1, i); filled++) aim[filled] = cur;
  };
  const moveTo = (ta, tb, to) => {
    const a = Math.max(filled, idx(ta)),
      b = Math.min(n - 1, Math.max(a + 12, idx(tb)));
    holdTo(a);
    const from = cur;
    for (let i = a; i <= b; i++) {
      const w = sstep(a, b, i);
      aim[i] = [mix(from[0], to[0], w), mix(from[1], to[1], w)];
    }
    filled = b + 1;
    cur = to;
    moves.push([+(a * dt).toFixed(2), +(b * dt).toFixed(2)]);
  };
  stalkBouts.forEach(([a, b], k) => {
    const last = k === stalkBouts.length - 1;
    const next = last ? iRel : stalkBouts[k + 1][0];
    const D = Math.abs(angS[b][0] - angS[a][0]) / A;
    const parts = Math.max(1, Math.ceil(D / FRAME.chunk - 0.25));
    {
      const s0 = a,
        s1 = b,
        final = last;
      let r = s0;
      while (r < s1 && Math.abs(angS[r][0] - angS[s0][0]) < FRAME.react * A && r - s0 < 0.55 * HZ) r++;
      let ta = Math.max(r * dt, filled * dt);
      let tb = s1 * dt + (final ? 0.3 : FRAME.settle);
      if (final) tb = Math.min(tb, tRelease - 0.4);
      tb = Math.max(tb, ta + 1.1);
      if (final && tb > tRelease - 0.2) {
        tb = tRelease - 0.2;
        ta = Math.min(ta, tb - 1.0);
      }
      const h0 = Math.min(iRel, b + 12);
      const to = final
        ? composeHold(h0, Math.max(h0, idx(BEATS.listenEnd)), FRAME.leadListen)
        : composeHold(b, next, FRAME.lead);
      if (parts > 1) {
        const i0 = Math.max(filled, idx(ta)),
          i1 = Math.max(i0 + 60, idx(tb));
        holdTo(i0);
        const from = cur,
          seg = [];
        const cyc = Math.max(1, Math.round(((i1 - i0) * dt) / 2.6));
        for (let i = i0; i <= i1; i++) {
          const u = (i - i0) / (i1 - i0);
          const lag = FRAME.swell * (0.5 - 0.5 * Math.cos(u * cyc * 2 * Math.PI));
          const g = compose(Math.min(i, b), FRAME.lead - lag, FRAME.lift, angSlow);
          const wi = sstep(0, 1.0, (i - i0) * dt),
            wo = sstep(1.2, 0, (i1 - i) * dt);
          seg.push([0, 1].map((c) => mix(mix(from[c], g[c], wi), to[c], wo)));
        }
        const sm = gauss(seg, 0.15 * HZ);
        for (let i = i0; i <= Math.min(n - 1, i1); i++) {
          const e = sstep(0, 20, i - i0) * sstep(0, 20, i1 - i);
          aim[i] = [0, 1].map((c) => mix(seg[i - i0][c], sm[i - i0][c], e));
        }
        filled = i1 + 1;
        cur = to;
        moves.push([+(i0 * dt).toFixed(2), +(i1 * dt).toFixed(2)]);
        return;
      }
      const over = (t0) => {
        for (let i = s0; i <= idx(tb); i += 2) {
          const y = mix(cur[0], to[0], sstep(t0, tb, i * dt));
          if ((Math.abs(angS[i][0] - y) + sizeW[i] / dist[i] / 2) / A > 0.42) return true;
        }
        return false;
      };
      while (ta > Math.max(s0, filled) * dt + 0.05 && over(ta)) ta -= 0.05;
      moveTo(ta, tb, to);
    }
  });
  if (!stalkBouts.length) {
    cur = composeHold(0, Math.max(0, idx(BEATS.listenEnd)), FRAME.leadListen);
  }
  {
    const land = meanAng(Math.min(iLand, idx(tI + 0.3)), Math.max(iLand, idx(tI + 0.3)));
    const rest = meanAng(iRest, iHoldEnd);
    const face = clamp(mean(faceS, iRest, iHoldEnd) * 1.3, -1, 1);
    let lo = Infinity,
      hi = -Infinity;
    for (let i = iRel; i <= iHoldEnd; i++) {
      const h = sizeH[i] / dist[i] / 2;
      lo = Math.min(lo, ang[i][1] - h);
      hi = Math.max(hi, ang[i][1] + h);
    }
    const pitch = clamp(rest[1] + FRAME.lift * AH, hi - 0.38 * AH, lo + 0.36 * AH);
    const yawRest = rest[0] + face * FRAME.leadRest * A;
    const yawLand = land[0] + face * FRAME.leadLand * A;
    if (Math.abs(yawLand - yawRest) / A < 0.16) {
      moveTo(tRelease, tI + 0.55, [yawRest, pitch]);
    } else {
      let dlo = Infinity,
        dhi = -Infinity;
      for (let i = idx(tI + 0.3); i <= idx(BEATS.emerge - 0.5); i++) {
        const h = sizeH[i] / dist[i] / 2;
        dlo = Math.min(dlo, ang[i][1] - h);
        dhi = Math.max(dhi, ang[i][1] + h);
      }
      const pLand = clamp(mix(pitch, (dlo + dhi) / 2 + FRAME.lift * AH, 0.6), hi - 0.4 * AH, lo + 0.45 * AH);
      moveTo(tRelease, tI + 0.5, [yawLand, pLand]);
      moveTo(BEATS.emerge - 0.6, BEATS.emerge + 0.8, [yawRest, rest[1] + FRAME.lift * AH]);
    }
  }
  {
    const a = idx(tRelease),
      b = idx(tI + 0.5),
      pk = idx(mix(tL, tI, 0.6));
    let need = 0;
    const bump = (i) => (i < pk ? sstep(a, pk, i) : sstep(b, pk, i));
    for (let i = a; i <= b; i++) {
      const w = bump(i);
      if (w > 0.3) need = Math.max(need, (ang[i][1] + sizeH[i] / dist[i] / 2 - aim[i][1] - 0.35 * AH) / w);
    }
    need = Math.min(need, 0.08 * AH);
    if (need > 0) for (let i = a; i <= b; i++) aim[i] = [aim[i][0], aim[i][1] + need * bump(i)];
  }
  const width = new Array(n).fill(A);
  if (iExit < n - 30) {
    const t0 = tExit + FRAME.exitDelay;
    const wEnd = (wMain * FRAME.exit) / dist[n - 1];
    const Aend = Math.max(A, wEnd);
    for (let i = iExit; i < n; i++) width[i] = mix(A, Aend, sstep(t0, t0 + 2.2, i * dt));
    const K = 120,
      ext = ang.map((v) => v.slice());
    const vEnd = [0, 1].map((c) => (ang[n - 1][c] - ang[n - 31][c]) / 30);
    for (let k = 1; k <= K; k++) ext.push([ang[n - 1][0] + vEnd[0] * k, ang[n - 1][1] + vEnd[1] * k]);
    const tr = gauss(ext, 0.45 * HZ)
      .slice(0, n)
      .map((v, i) => [
        v[0] + clamp(faceS[i] * 1.3, -1, 1) * FRAME.leadExit * width[i],
        v[1] + (FRAME.lift * width[i]) / ASPECT,
      ]);
    const a = Math.max(filled, idx(t0));
    holdTo(a);
    const T = Math.min(FRAME.exitEase, (n - 1 - a) * dt);
    const b = idx(a * dt + T);
    const from = cur,
      L = (b - a) * dt;
    const bb = Math.min(n - 5, b);
    const co = [0, 1].map((c) => [
      tr[b][c] - from[c],
      ((tr[bb + 2][c] - tr[bb - 2][c]) / (4 * dt)) * L,
      ((tr[bb + 4][c] - 2 * tr[bb][c] + tr[bb - 4][c]) / (16 * dt * dt)) * L * L,
    ]);
    const seg = [];
    for (let i = a; i < n; i++) {
      if (i >= b) {
        seg.push(tr[i]);
        continue;
      }
      const u = (i - a) / (b - a),
        u3 = u * u * u,
        u4 = u3 * u,
        u5 = u4 * u;
      seg.push(
        [0, 1].map(
          (c) =>
            from[c] +
            co[c][0] * (10 * u3 - 15 * u4 + 6 * u5) +
            co[c][1] * (-4 * u3 + 7 * u4 - 3 * u5) +
            co[c][2] * (0.5 * u3 - u4 + 0.5 * u5),
        ),
      );
    }
    const pad = 40,
      ext2 = new Array(pad).fill(from).concat(seg);
    const ve = [0, 1].map((c) => seg[seg.length - 1][c] - seg[seg.length - 2][c]);
    for (let k = 1; k <= pad; k++) ext2.push([seg[seg.length - 1][0] + ve[0] * k, seg[seg.length - 1][1] + ve[1] * k]);
    const sm = gauss(ext2, 0.12 * HZ).slice(pad);
    for (let i = a; i < n; i++) aim[i] = [0, 1].map((c) => mix(seg[i - a][c], sm[i - a][c], sstep(0, 30, i - a)));
    filled = n;
    moves.push([+(a * dt).toFixed(2), DURATION]);
  }
  holdTo(n - 1);
  const distS = smooth(dist, 0.5);
  const toWorld = (i) => {
    const d = dirOf(aim[i][0], aim[i][1]),
      c = cam[i],
      L = distS[i];
    return [c[0] + d[0] * L, c[1] + d[1] * L, c[2] + d[2] * L];
  };
  for (let iter = 0; iter < 4; iter++) {
    const corr = [],
      grow = [];
    let any = false;
    for (let i = 0; i < n; i++) {
      const b = boxOf(i, cam[i], toWorld(i));
      const halfW = Math.tan(width[i] / 2),
        halfH = halfW / ASPECT;
      const mw = halfW * 0.88,
        mh = halfH * 0.86;
      let dx = 0,
        dy = 0;
      if (b.hi - b.lo > 2 * mw) dx = (b.hi + b.lo) * 0.5;
      else if (b.hi > mw) dx = b.hi - mw;
      else if (b.lo < -mw) dx = b.lo + mw;
      if (b.vhi - b.vlo > 2 * mh) dy = (b.vhi + b.vlo) * 0.5;
      else if (b.vhi > mh) dy = b.vhi - mh;
      else if (b.vlo < -mh) dy = b.vlo + mh;
      const g = Math.max(1, (b.hi - b.lo) / (2 * mw), (b.vhi - b.vlo) / (2 * mh));
      if (dx || dy || g > 1) any = true;
      corr.push([dx, dy]);
      grow.push(g);
    }
    if (!any) break;
    const R = Math.round(0.3 * HZ);
    const dil = corr.map((_, i) => {
      let best = corr[i],
        bl = Math.hypot(...best);
      for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k += 2) {
        const l = Math.hypot(corr[k][0], corr[k][1]);
        if (l > bl) {
          bl = l;
          best = corr[k];
        }
      }
      return best;
    });
    const gdil = grow.map((_, i) => {
      let g = 1;
      for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k += 2) g = Math.max(g, grow[k]);
      return g;
    });
    const cs = gauss(dil, 0.25 * HZ),
      gs = gauss(gdil, 0.3 * HZ);
    for (let i = 0; i < n; i++) {
      aim[i] = [aim[i][0] + cs[i][0], aim[i][1] + cs[i][1]];
      width[i] *= Math.max(1, gs[i]);
    }
  }
  const aimS = aim.map((_, i) => toWorld(i));
  const pounceW = (t) => sstep(tL - 0.9, tL - 0.2, t) * (1 - sstep(BEATS.emerge - 0.2, BEATS.emerge + 0.8, t));
  const diop = [];
  for (let i = 0; i < n; i++) {
    const c = cam[i],
      B = basis(c, aimS[i]);
    const depth = (p) => (p[0] - c[0]) * B.f[0] + (p[1] - c[1]) * B.f[1] + (p[2] - c[2]) * B.f[2];
    let e = eyes[i][0];
    for (const q of eyes[i]) if (depth(q) < depth(e)) e = q;
    const buried = sstep(0.0, 0.08, terrainH(e[0], e[2]) - e[1]);
    const z = mix(depth(e), depth(center[i]), buried);
    diop.push(1 / Math.max(0.5, z));
  }
  const diopAhead = diop.map((_, i) => {
    const la = mix(0.06, 0.15, pounceW(i * dt));
    return diop[Math.min(n - 1, i + Math.round(la * HZ))];
  });
  {
    let g = diopAhead[0];
    for (let i = 0; i < n; i++) {
      const dz = 0.02 * g * g;
      const d = diopAhead[i] - g;
      if (Math.abs(d) > dz) g += d - Math.sign(d) * dz;
      diopAhead[i] = g;
    }
  }
  const diopS = smooth(
    follow(diopAhead, (t) => mix(9, 16, pounceW(t)), diopAhead[0]),
    0.04,
  );
  const focus = diopS.map((v) => 1 / v);
  const out = new Float64Array(n * CH);
  for (let i = 0; i < n; i++) {
    const c = cam[i],
      o = i * CH;
    const focal = clamp(18 / Math.tan(width[i] / 2), 50, 400);
    out[o] = c[0];
    out[o + 1] = c[1];
    out[o + 2] = c[2];
    out[o + 3] = aim[i][0];
    out[o + 4] = aim[i][1];
    out[o + 5] = focal;
    out[o + 6] = focus[i];
    out[o + 7] = FSTOP;
    out[o + 8] = (36 / focal) * distS[i];
  }
  return {
    n,
    out,
    tL,
    tI,
    tStop,
    tExit,
    center,
    eyes,
    foxEval,
    cloud,
    moves,
    dolly: DOLLY === DOLLY_LONG ? 'long' : 'near',
  };
}

function ensure() {
  const key = world?.fox || null;
  const tkey = world?.terrain || null;
  const fkey = world?.forest?.trees || null;
  if (table && table.fkey !== fkey && table.dolly === (pickDolly() === DOLLY_LONG ? 'long' : 'near')) table.fkey = fkey;
  if (!table || tableKey !== key || table.tkey !== tkey || table.fkey !== fkey) {
    table = build();
    tableKey = key;
    table.tkey = tkey;
    table.fkey = fkey;
  }
  return table;
}

function sample(tb, t) {
  const x = clamp(t, 0, DURATION) * HZ;
  const i = Math.floor(x),
    u = x - i;
  const u2 = u * u,
    u3 = u2 * u;
  const w = [(1 - u) ** 3 / 6, (3 * u3 - 6 * u2 + 4) / 6, (-3 * u3 + 3 * u2 + 3 * u + 1) / 6, u3 / 6];
  const r = new Array(CH).fill(0);
  for (let k = 0; k < 4; k++) {
    const q = i - 1 + k;
    if (q > tb.n - 1) {
      const e = (tb.n - 1) * CH;
      for (let c = 0; c < CH; c++) r[c] += (2 * tb.out[e + c] - tb.out[e - CH + c]) * w[k];
      continue;
    }
    const j = Math.max(0, q) * CH;
    for (let c = 0; c < CH; c++) r[c] += tb.out[j + c] * w[k];
  }
  return r;
}

bindCoverage(
  () => {
    if (!world?.fox) return null;
    const tb = ensure(),
      i = (t) => clamp(Math.round(t * HZ), 0, tb.n - 1);
    return {
      world,
      tStop: tb.tStop,
      tExit: tb.tExit,
      master: mainCamera,
      ground: terrainH,
      fox: tb.foxEval,
      center: (t) => tb.center[i(t)],
      cloud: (t) => tb.cloud[i(t)],
      eye(t, c) {
        const E = tb.eyes[i(t)];
        let e = E[0];
        for (const q of E) if (len3(q.map((v, k) => v - c[k])) < len3(e.map((v, k) => v - c[k]))) e = q;
        return terrainH(e[0], e[2]) - e[1] > 0.04 ? tb.center[i(t)] : e;
      },
    };
  },
  () => world,
);

import { authoredCamera as filmCamera } from '../film/core/camera.js';
export function authoredCamera(t) {
  return filmCamera(t);
}
export function authoredCameraOld(t) {
  const sh = shotAt(t);
  if (sh.camera) {
    const c = sh.camera(t, sh, { world, base: mainCamera, terrainH, sensorHeightMm: SENSOR_HEIGHT_MM });
    return {
      fStop: FSTOP,
      sensorHeightMm: SENSOR_HEIGHT_MM,
      focusDist: len3(c.target.map((v, i) => v - c.position[i])),
      focalMm: SENSOR_HEIGHT_MM / 2 / Math.tan((c.fovY * Math.PI) / 360),
      ...c,
    };
  }
  return mainCamera(t);
}
function mainCamera(t) {
  const tb = ensure();
  const s = sample(tb, t);
  const pos = [s[0], s[1], s[2]];
  const yaw = s[3],
    pitch = s[4],
    focal = s[5],
    focus = s[6];
  const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const target = [pos[0] + dir[0] * focus, pos[1] + dir[1] * focus, pos[2] + dir[2] * focus];
  const fovY = (2 * Math.atan(SENSOR_HEIGHT_MM / 2 / focal) * 180) / Math.PI;
  return {
    position: pos,
    target,
    fovY,
    focalMm: focal,
    fStop: s[7],
    focusDist: focus,
    sensorHeightMm: SENSOR_HEIGHT_MM,
    frameWidth: s[8],
  };
}

export function cameraFoxBox(t) {
  const tb = ensure();
  const c = authoredCamera(t);
  const i = clamp(Math.round(t * HZ), 0, tb.n - 1);
  const f = c.target.map((v, k) => v - c.position[k]);
  const fl = len3(f);
  const F = f.map((v) => v / fl);
  let R = [-F[2], 0, F[0]];
  const rl = Math.hypot(R[0], R[2]);
  R = [R[0] / rl, 0, R[2] / rl];
  const U = [-R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1]];
  const th = Math.tan((c.fovY * Math.PI) / 360),
    tw = th * ASPECT;
  const pts = tb.cloud[i];
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pts.length; k += 3) {
    const d = [pts[k] - c.position[0], pts[k + 1] - c.position[1], pts[k + 2] - c.position[2]];
    const z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2];
    const x = 0.5 + (0.5 * (d[0] * R[0] + d[2] * R[2])) / z / tw;
    const y = 0.5 - (0.5 * (d[0] * U[0] + d[1] * U[1] + d[2] * U[2])) / z / th;
    b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  }
  return b;
}

let motionProxy = null,
  motionProxyKey = null;
export function foxMotionPoints(t) {
  const fox = world?.fox;
  if (motionProxyKey !== fox) {
    motionProxyKey = fox;
    motionProxy = buildProxy(fox);
  }
  if (!motionProxy) return null;
  return motionProxy.at(t).pts;
}

export const AUTHORED_CAMERA_TRACK = DOLLY_LONG.map((d) => [d[1], d[2]]);
export function cameraDollyMode() {
  return ensure().dolly;
}

export function cameraMoves() {
  return [];
}
export { CAMERA_TRACK };
