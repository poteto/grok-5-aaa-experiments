import { buf } from '../../../core/gpu.js';
import { exposureAt } from '../../../core/look.js';
import { GRADE, SHAPE, strengths } from './grade.js';
import { STEEL_KNOBS } from '../surf-steel.js';
import { SLOTS, splice, HEAD, NREF } from './comp.js';
import { CH, nodeWeights, massBox, solveFrame, smoothAlong } from './mass.js';
import { onNodes, liftToMass, massWeight, placeMass, onWok, mirror } from './paint.js';
import { CAMS, STROKES, LIGHTS } from './strokes.js';

const MAPN = 64,
  CHN = { gloss: 8, dodge: 9, glow: 10, sauce: 11 },
  WCH = { gloss: 0, burn: 1, warm: 2 };
const nrm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const q8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
const pk = (a, b, c) => q8(a) + q8(b) * 256 + q8(c) * 65536;

export const altOn = (K) => {
  const a = K.O.alt;
  return !(a === 0 || a === false || a === '0');
};

const toWorld = (drive, v) => {
  const f = drive.fwd,
    s = [-f[2], 0, f[0]];
  return nrm([f[0] * v[0] + s[0] * v[2], v[1], f[2] * v[0] + s[2] * v[2]]);
};

function sampled(K) {
  const F = K.food,
    C = F.N * 3,
    P = Float32Array.from(F.P),
    out = new Float32Array((K.f0 + F.N) * 12);
  for (const f of [0, F.F - 1]) {
    const Q = F.frames(f / F.fps, out, K.f0);
    if (Q && Q.length >= C) P.set(Q.subarray(0, C), f * C);
  }
  return { ...F, P };
}
function shapes(K) {
  const food = sampled(K),
    { drive } = K,
    N = food.N,
    W = nodeWeights(food),
    L = toWorld(drive, LIGHTS.shape);
  const keys = [0, food.F - 1];
  const S = keys.map((f) => {
    const A = new Float32Array(N * CH);
    const box = solveFrame(food, drive, f, W, L, A);
    smoothAlong(food, A, [0, 1, 2, 3, 4, 5, 6, 15, 16], 2);
    return { A, box };
  });
  return { keys, S, food };
}

export function bakeMasks(K, strokes = STROKES) {
  const step = K.food.F,
    drive = K.drive,
    G0 = toWorld(drive, LIGHTS.gloss);
  const { keys, S, food } = shapes(K),
    N = food.N;
  const list = [],
    map = new Float32Array(MAPN * MAPN * 4),
    refs = [];
  for (const s of strokes) {
    const cam = CAMS[s.cam];
    if (!cam) continue;
    if (s.on === 'wok') {
      onWok(s, cam, map, MAPN, WCH[s.ch] ?? 0);
      if (s.ch === 'gloss' && s.ref && refs.length < NREF) refs.push([...s.ref, s.k ?? 1]);
    } else if (s.on === 'mass') list.push({ s, cam, L: liftToMass(s, cam, massBox(food.P, 0, N)) });
    else list.push({ s, cam, w: onNodes(food, s, cam) });
  }
  const oilP = new Float32Array(N),
    o0 = 0;
  {
    const hs = (x, y, z) => {
      let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const vn = (x, y, z) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        k = Math.floor(z),
        f = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
      let v = 0;
      for (let c = 0; c < 8; c++) {
        const a = c & 1,
          b = (c >> 1) & 1,
          e = c >> 2;
        v += hs(i + a, j + b, k + e) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (e ? f[2] : 1 - f[2]);
      }
      return v;
    };
    for (let i = 0; i < N; i++) {
      const x = food.P[o0 + i * 3] * 30 + 1000,
        y = food.P[o0 + i * 3 + 1] * 40 + 1000,
        z = food.P[o0 + i * 3 + 2] * 30 + 1000;
      oilP[i] = Math.min(
        1,
        Math.max(0, (vn(x + 50, y, z + 200) * 0.7 + vn(x * 2.3 + 90, y * 2.3, z * 2.3 + 400) * 0.3 - 0.5) * 2.4 + 0.5),
      );
    }
  }
  const data = new Float32Array(keys.length * N * 8),
    A = new Float32Array(N * CH),
    wts = new Float32Array(N),
    R = new Float32Array(N * 4);
  keys.forEach((f, ki) => {
    const o = f * N * 3,
      box = S[ki].box;
    A.set(S[ki].A);
    R.fill(0);
    for (let i = 0; i < N; i++) {
      const q = i * CH;
      A[q + 8] = 0;
      A[q + 9] = 0.5;
      A[q + 10] = 0;
      A[q + 11] = 0;
      A[q + 17] = oilP[i];
    }
    for (const { s, cam, w, L } of list) {
      const e = s.k ?? 1;
      if (e === 0) continue;
      const c = CHN[s.ch];
      if (L) {
        placeMass(L, box);
        for (let i = 0; i < N; i++)
          wts[i] = massWeight(L, box, food.P[o + i * 3], food.P[o + i * 3 + 1], food.P[o + i * 3 + 2]);
      } else wts.set(w);
      for (let i = 0; i < N; i++) if (wts[i] > 0) A[i * CH + c] += wts[i] * e * (c === 9 ? 0.5 : 1);
      if (c === 8) {
        const n = [0, 0, 0],
          p = [0, 0, 0];
        let sw = 0;
        for (let i = 0; i < N; i++) {
          const k = wts[i] * (1.1 - A[i * CH + 3]);
          if (wts[i] <= 0) continue;
          sw += k;
          for (let a = 0; a < 3; a++) {
            n[a] += (A[i * CH + a] * 2 - 1) * k;
            p[a] += food.P[o + i * 3 + a] * k;
          }
        }
        if (sw > 0) {
          const v = nrm([0, 1, 2].map((a) => cam.position[a] - p[a] / sw)),
            m = mirror(v, nrm(n));
          const dir = nrm([0, 1, 2].map((a) => m[a] + G0[a] * (s.lean ?? 0.35)));
          for (let i = 0; i < N; i++)
            if (wts[i] > 0) {
              const k = wts[i] * e;
              for (let a = 0; a < 3; a++) R[i * 4 + a] += dir[a] * k;
              R[i * 4 + 3] += k;
            }
        }
      }
    }
    for (let i = 0; i < N; i++) {
      const d = nrm([0, 1, 2].map((a) => R[i * 4 + a] + G0[a] * 0.08));
      for (let a = 0; a < 3; a++) A[i * CH + 12 + a] = d[a] * 0.5 + 0.5;
    }
    smoothAlong(food, A, [8, 9, 10, 11, 12, 13, 14], 2);
    for (let i = 0; i < N; i++) {
      const q = i * CH,
        d = (ki * N + i) * 8;
      for (let c = 0; c < 6; c++) data[d + c] = pk(A[q + c * 3], A[q + c * 3 + 1], A[q + c * 3 + 2]);
    }
  });
  const mp = new Float32Array(MAPN * MAPN * 4);
  for (let i = 0; i < MAPN * MAPN; i++) mp[i * 4] = pk(map[i * 4], map[i * 4 + 1], map[i * 4 + 2]);
  return { keys, data, map: mp, boxes: S.map((x) => x.box), step, refs };
}

export function makeAlt(host, K) {
  if (!altOn(K)) return null;
  const d = host.d,
    { food, drive, fire } = K,
    user = { ...(K.O.grade || {}), ...(typeof K.O.alt === 'object' ? K.O.alt : {}) };
  const t0 = performance.now();
  let B;
  try {
    B = bakeMasks(K);
  } catch (e) {
    console.warn('kitchen alt:', e);
    return null;
  }
  const O = K.O,
    num = (v) => (v !== undefined && v !== null && v !== '' && isFinite(+v) ? Math.max(0, Math.min(3, +v)) : 1);
  const U = { ...O, ...(K.user || {}) };
  const grade = {
    ...strengths(GRADE, { sauce: num(U.altSauce), gloss: num(U.altGloss), core: num(U.altCore) }),
    ...user,
  };
  const lift = (o) => {
    if (SHAPE.steelTop && grade.steelMix > 0 && grade.mix > 0 && o && !o.steelK && STEEL_KNOBS) {
      o.steelK = STEEL_KNOBS.slice();
      o.steelK[5] = Math.max(o.steelK[5], SHAPE.steelTop);
    }
  };
  lift(O);
  const S = host.S;
  let filled = false,
    tries = 0;
  const join = () => {
    const R = S && S.lightRig,
      mir = R && R.mirror;
    tries++;
    if (!mir || !R.on) return;
    const c = R.rig && R.rig.C && R.rig.C.mirror;
    if (c === 0 || (c && c.on === 0) || (R.rig && R.rig.C && !c)) return;
    filled = !(S.lightMirror && S.lightMirror.on === 0);
  };
  const base = K.nFrames * 3,
    map = Math.max(SLOTS.__n, 64),
    keys = map + MAPN * MAPN;
  const cfg = { base, N: food.N, map, mapN: MAPN, keys, fixed: user.live ? null : grade };
  const H = new Float32Array(map * 4);
  const shape = toWorld(drive, LIGHTS.shape),
    gloss = toWorld(drive, LIGHTS.gloss),
    back = toWorld(drive, LIGHTS.back);
  let fb = null,
    level = 0;
  const src = {};
  const A = {
    grade,
    cfg,
    bakeMs: performance.now() - t0,
    src,
    ok: true,
    G0: GRADE,
    S0: SLOTS,
    frames(FR) {
      const all = new Float32Array((base + keys) * 4 + B.data.length);
      all.set(FR, 0);
      all.set(B.map, (base + map) * 4);
      all.set(B.data, (base + keys) * 4);
      fb = buf(d, all);
      return fb;
    },
    code(c, part = '') {
      src[part] = c;
      const r = splice(c, cfg, part);
      if (!r) A.ok = false;
      return r || c;
    },
    rebake(strokes) {
      B = bakeMasks(K, strokes);
      d.queue.writeBuffer(fb, (base + map) * 16, B.map);
      d.queue.writeBuffer(fb, (base + keys) * 16, B.data);
    },
    get filled() {
      return filled;
    },
    frame(t, cam, L, O) {
      if (!filled && tries < 30) join();
      lift(K.O);
      lift(O);
      const f = Math.min(food.F - 1, Math.max(0, t * food.fps)),
        a = Math.min(B.keys.length - 2, Math.floor(f / B.step));
      const u = Math.min(1, Math.max(0, (f - B.keys[a]) / (B.keys[a + 1] - B.keys[a])));
      const ex = exposureAt(host.look, t) * (O.exposure ?? 1);
      if (!level && L.length) {
        const c = [drive.burner.x, drive.burner.top + 0.05, drive.burner.z];
        let E = 0;
        for (const l of L) {
          if (l.fire) continue;
          const d2 = (l.p[0] - c[0]) ** 2 + (l.p[1] - c[1]) ** 2 + (l.p[2] - c[2]) ** 2;
          E += lum(l.I) / (d2 + l.r * l.r);
        }
        level = Math.min(2.5, Math.max(0.4, (E * ex) / SHAPE.level)) || 1;
        A.level = E * ex;
      }
      const bx = B.boxes[a],
        by = B.boxes[a + 1],
        mx = (k) => bx[k].map((v, i) => v + (by[k][i] - v) * u);
      H.fill(0, 0, HEAD * 4);
      H.set(
        [
          a,
          a + 1,
          u,
          ex,
          ...mx('c'),
          0,
          ...shape,
          Math.min(1, fire.power(t)),
          ...gloss,
          level || 1,
          ...back,
          filled ? 1 : 0,
          drive.burner.x,
          drive.burner.top,
          drive.burner.z,
          0,
          ...mx('e'),
          0,
        ],
        0,
      );
      B.refs.forEach((r, i) => H.set(r, 32 + i * 4));
      if (!cfg.fixed)
        for (const k in A.G0) {
          const v = A.grade[k] ?? A.G0[k];
          if (Array.isArray(v)) H.set(v, A.S0[k]);
          else H[A.S0[k]] = v;
        }
      d.queue.writeBuffer(fb, base * 16, H);
    },
  };
  K.alt = A;
  return A;
}
