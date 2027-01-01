import { DURATION } from '../../world/staging.js';
import { fxEvents } from './events.js';

export const COAT = {
  gain: 1,
  legs: 0.55,
  body: 0.8,
  face: 1,
  stuck: 0.3,
  loose: 0.035,
  jolt: 0.05,
  calm: 0.05,
  cell: 0.035,
};
const HZ = 30,
  sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

export function coatLoad(world, opt = {}) {
  if (world.fxCoat && world.fxCoat.fox === world.fox) return world.fxCoat;
  const P = { ...COAT, ...opt },
    PH = world.physics?.for?.('effects');
  const fox = PH ? PH.fox(world.fox) : world.fox,
    T = world.terrain || { height: () => 0 },
    G = PH ? PH.ground(T) : T;
  const rest = fox?.rest;
  if (!rest?.skinIndex || !fox.boneMatrices) return null;
  const D = rest.data,
    NV = rest.vertexCount,
    SI = rest.skinIndex,
    ev = fxEvents(world, DURATION);
  let y0 = 1e9,
    y1 = -1e9;
  for (let v = 0; v < NV; v++) {
    y0 = Math.min(y0, D[v * 20 + 1]);
    y1 = Math.max(y1, D[v * 20 + 1]);
  }
  const sc = Math.min(2.5, Math.max(0.4, (y1 - y0) / 0.65)),
    cs = P.cell * sc;
  const key = (x, y, z) =>
    ((Math.floor(x / cs) + 512) * 1024 + Math.floor(y / cs) + 512) * 1024 + Math.floor(z / cs) + 512;
  const map = new Map(),
    patches = [];
  for (let v = 0; v < NV; v++) {
    const o = v * 20,
      g = Math.round(D[o + 15]);
    if (g === 7 || g === 8 || g === 9 || g === 10) continue;
    const k = key(D[o], D[o + 1], D[o + 2]);
    if (map.has(k)) continue;
    patches.push(v);
    map.set(k, patches.length - 1);
  }
  const N = Math.ceil(DURATION * HZ) + 2,
    M = [],
    com = new Float32Array(N * 3),
    drive = new Float32Array(N);
  const shakes = ev.shakes;
  let authored = false;
  for (let i = 0; i < N; i++) {
    const t = Math.min(i / HZ, DURATION);
    M.push(Float32Array.from(fox.boneMatrices(t)));
    const e = fox.evaluate?.(t) || {},
      c = e.com || e.root || [0, 0, 0];
    com.set([c[0], c[1], c[2]], i * 3);
    if (e.shake > 0.05) authored = true;
    drive[i] = e.shake || 0;
    if (!drive[i]) {
      for (const [a, b] of shakes) if (t >= a && t <= b + 0.05) drive[i] = 0.8;
    }
  }
  for (const s of ev.shed) {
    const i = Math.round(s.t * HZ);
    for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < N) drive[j] = Math.max(drive[j], 0.7);
  }
  let total = 0;
  for (let i = 0; i < N; i++) total += drive[i] / HZ;
  const off = world.snow?.offset,
    hc = new Map();
  const H = (x, z) => {
    const k = (Math.round(x * 25) + 8192) * 16384 + Math.round(z * 25) + 8192;
    let h = hc.get(k);
    if (h === undefined) {
      h = G.height(x, z);
      hc.set(k, h);
    }
    return h;
  };
  const curve = new Float32Array(patches.length * N),
    peak = new Float32Array(patches.length),
    loss = new Float32Array(N),
    body = [];
  const X = new Float32Array(N * 4),
    dt = 1 / HZ;
  patches.forEach((v, pi) => {
    const o = v * 20,
      g = Math.round(D[o + 15]),
      x = D[o],
      y = D[o + 1],
      z = D[o + 2],
      nx = D[o + 4],
      ny = D[o + 5],
      nz = D[o + 6],
      b = SI[v * 4] * 16;
    const leg = g === 3,
      face = g === 1 || g === 6,
      tail = g === 4,
      ear = g === 2;
    let any = false;
    for (let i = 0; i < N; i++) {
      const m = M[i];
      X[i * 4] = m[b] * x + m[b + 4] * y + m[b + 8] * z + m[b + 12];
      X[i * 4 + 1] = m[b + 1] * x + m[b + 5] * y + m[b + 9] * z + m[b + 13];
      X[i * 4 + 2] = m[b + 2] * x + m[b + 6] * y + m[b + 10] * z + m[b + 14];
      X[i * 4 + 3] = m[b + 1] * nx + m[b + 5] * ny + m[b + 9] * nz;
    }
    if (!(g === 3))
      for (let i = 0; i < N; i += 3) {
        if (H(X[i * 4], X[i * 4 + 2]) - X[i * 4 + 1] > -0.03 * sc) {
          any = true;
          break;
        }
      }
    else any = true;
    if (!any) return;
    const cap =
      (leg
        ? P.legs * (1 - 0.6 * sm(0.08, 0.2, (y - y0) / sc))
        : face
          ? P.face * (g === 6 ? 1 : 0.9)
          : ear
            ? 0.45
            : tail
              ? 0.5
              : P.body * (0.55 + 0.45 * sm(-0.8, 0.5, ny))) * P.gain;
    const stuck = Math.min(0.9, P.stuck * (face ? 1.1 : leg ? 1.2 : 0.8)) * cap;
    const fade = total > 0.1 ? 2.2 / Math.max(0.35, Math.min(total, 1.2)) : 0;
    let loose = 0,
      held = 0,
      mx = 0,
      lo = 1;
    for (let i = 1; i < N - 1; i++) {
      const a = i * 4,
        gy = H(X[a], X[a + 2]),
        dep = gy - X[a + 1],
        t = i / HZ;
      let under = dep > (leg ? 0.0 : 0.012 * sc);
      if (under && off && !leg && loose > 0.2 && (i & 1) === 0) {
        const s = off(X[a], X[a + 2], t);
        if (s < -0.05 && dep + s < -0.01) under = false;
      }
      if (under) {
        if (loose < 0.05) lo = ev.ground(X[a], X[a + 2]).loose;
        const target = cap * lo * sm(0, (leg ? 0.05 : 0.06) * sc, dep + 0.005);
        if (target > loose + held) {
          loose += (target - loose - held) * Math.min(1, dt * (leg ? 4 : 10));
        }
        if (held < Math.min(stuck, loose * 0.5 + held)) {
          const d = Math.min(loose, dt * 1.5);
          held += d;
          loose -= d;
        }
      } else if (loose + held > 0) {
        let acc = 0;
        for (let k = 0; k < 3; k++) {
          const q =
            (X[a + 4 + k] -
              2 * X[a + k] +
              X[a - 4 + k] -
              (com[i * 3 + 3 + k] - 2 * com[i * 3 + k] + com[i * 3 - 3 + k])) *
            HZ *
            HZ;
          acc += q * q;
        }
        acc = Math.min(200, Math.sqrt(acc));
        const hang = 1 - sm(-0.8, 0.4, X[a + 3]);
        let r = P.loose * (1 + 1.5 * hang) * (leg ? 6 : 1) + (tail ? 0.5 : 0);
        if (fade) r += drive[i] * fade;
        else r += P.calm;
        r += (leg ? 0.15 : total > 0.1 ? 0.3 : 1) * P.jolt * Math.max(0, acc - 15) * 0.4;
        const d = loose * (1 - Math.exp(-r * dt));
        loose -= d;
        const d2 = held > stuck * 0.6 ? held * Math.min(1, dt * (r - 0.2 > 1 ? 0.8 : 0.03)) : 0;
        held -= d2;
        if (!leg && !tail) loss[i] += d + d2;
      }
      const c = loose + held;
      curve[pi * N + i] = c;
      if (c > mx) mx = c;
    }
    curve[pi * N + N - 1] = curve[pi * N + N - 2];
    peak[pi] = mx;
    if (mx > 0.02 && !leg && !tail) body.push(pi);
  });
  const near = (x, y, z, r = 2) => {
    let best = -1,
      bd = 1e9;
    const cx = Math.floor(x / cs),
      cy = Math.floor(y / cs),
      cz = Math.floor(z / cs);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const p = map.get(((cx + i + 512) * 1024 + cy + j + 512) * 1024 + cz + k + 512);
          if (p === undefined) continue;
          const o = patches[p] * 20;
          const d = (D[o] - x) ** 2 + (D[o + 1] - y) ** 2 + (D[o + 2] - z) ** 2;
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
    return best;
  };
  const at = (p, t) => {
    if (p < 0) return 0;
    const f = Math.min(N - 1.001, Math.max(0, t * HZ)),
      i = f | 0,
      o = p * N + i;
    return curve[o] + (curve[o + 1] - curve[o]) * (f - i);
  };
  const dropTime = (p, t, u) => {
    let i = Math.min(N - 1, Math.max(0, Math.round(t * HZ))),
      top = 0;
    const o = p * N;
    for (; i < N; i++) {
      const c = curve[o + i];
      if (c > top) top = c;
      else if (top > 0.05 && c < top * (1 - u)) return i / HZ;
    }
    return -1;
  };
  let lost = 0;
  for (let i = 0; i < N; i++) lost += loss[i];
  const coat = (world.fxCoat = {
    dropTime,
    lost,
    loadAt(x, y, z, t) {
      return at(near(x, y, z), t);
    },
    fox: world.fox,
    hz: HZ,
    n: N,
    patches,
    curve,
    peak,
    near,
    at,
    sc,
    authored,
    total,
    loss,
    body,
  });
  return coat;
}

export function offerCoat(world, O = {}) {
  if (O.fxCoat === false) return;
  world.fxCoatLoad = () => coatLoad(world);
  world.fxCoatClaim = () => {
    world.fxCoatLive = { active: true, set() {}, bind() {}, tune() {} };
  };
}
