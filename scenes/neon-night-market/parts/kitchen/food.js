import { loadBin } from '../../core/mesh.js';
import { sameFrames, steadyFrames } from './steady.js';
import { QUALITY, DEFAULT_QUALITY } from './quality.js';

export const KIND = ['noodle', 'sprout', 'scallion', 'cabbage', 'beef', 'chili', 'carrot', 'onion'];

const ARRAYS = { Float32Array, Uint16Array, Uint8Array };

export async function loadPack(url) {
  const bytes = await loadBin(url),
    size = new DataView(bytes).getUint32(0, true),
    index = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size)));
  const pack = { meta: index.meta };
  for (const name of Object.keys(index.sec)) {
    const [kind, start, count] = index.sec[name];
    pack[name] = new ARRAYS[kind](bytes, 4 + size + start, count);
  }
  return pack;
}

export async function loadFood(url = new URL('./food.bin', import.meta.url), opts = {}) {
  const D = await loadPack(url),
    { N, NB, F, fps, origin: O } = D.meta,
    C = N * 3;
  const P = new Float32Array(C * F);
  for (let f = 0; f < F; f++) P.set(D.pos, f * C);
  const bodies = [];
  for (let i = 0; i < NB; i++) {
    const b = D.bodies.subarray(i * 8, i * 8 + 8);
    bodies.push({ i0: b[0], n: b[1], kind: b[2], rails: b[3], seed: b[4], len: b[5], wid: b[6], rad: b[7] });
  }
  const SIDE = D.side;
  const fr = (t) => Math.min(F - 1, Math.max(0, t * fps));
  const fast = !!((opts && opts.fastFood) ?? (QUALITY[(opts && opts.quality) ?? DEFAULT_QUALITY] || {}).fastFood);
  let NB0 = null,
    NB1 = null,
    NH = null;
  if (fast) {
    NB0 = new Int32Array(N);
    NB1 = new Int32Array(N);
    NH = new Float32Array(N);
    for (const b of bodies) {
      const st = b.rails,
        m = b.n / st;
      for (let i = 0; i < m; i++)
        for (let r = 0; r < st; r++) {
          const k = b.i0 + i * st + r;
          NB0[k] = (b.i0 + Math.max(0, i - 1) * st + r) * 3;
          NB1[k] = (b.i0 + Math.min(m - 1, i + 1) * st + r) * 3;
          NH[k] = i === 0 || i === m - 1 ? 1 : 0.5;
        }
    }
  }
  function motion(t0, t1, out) {
    const xa = fr(t0),
      xb = fr(t1),
      fa = Math.min(F - 2, Math.floor(xa)),
      fb = Math.min(F - 2, Math.floor(xb)),
      ua = xa - fa,
      ub = xb - fb,
      a = fa * C,
      b = fb * C;
    for (let i = 0; i < C; i++)
      out[i] = P[b + i] + (P[b + C + i] - P[b + i]) * ub - P[a + i] - (P[a + C + i] - P[a + i]) * ua;
    return out;
  }
  let kept;
  const keep = () => {
    if (!fast) return null;
    if (kept === undefined) kept = sameFrames(P, C, F) ? steadyFrames(P, N, SIDE, NB0, NB1, NH) : null;
    return kept;
  };
  function frames(t, out, base) {
    const x = fr(t),
      f = Math.min(F - 2, Math.floor(x)),
      u = x - f;
    if (u === u && out instanceof Float32Array) {
      const K = keep();
      if (K) return K(u, out, base, tmp);
    }
    const o0 = Math.max(0, f - 1) * C,
      o1 = f * C,
      o2 = (f + 1) * C,
      o3 = Math.min(F - 1, f + 2) * C;
    const u2 = u * u,
      u3 = u2 * u,
      w0 = -0.5 * u3 + u2 - 0.5 * u,
      w1 = 1.5 * u3 - 2.5 * u2 + 1,
      w2 = -1.5 * u3 + 2 * u2 + 0.5 * u,
      w3 = 0.5 * u3 - 0.5 * u2;
    const Q = tmp;
    for (let i = 0; i < C; i++) Q[i] = w0 * P[o0 + i] + w1 * P[o1 + i] + w2 * P[o2 + i] + w3 * P[o3 + i];
    if (fast) {
      const v = 1 - u;
      for (let j = 0, k = 0, w = base * 12; j < N; j++, k += 3, w += 12) {
        const k0 = NB0[j],
          k1 = NB1[j],
          h = NH[j];
        const tx = (Q[k1] - Q[k0]) * h,
          ty = (Q[k1 + 1] - Q[k0 + 1]) * h,
          tz = (Q[k1 + 2] - Q[k0 + 2]) * h,
          tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        const ax = tx / tl,
          ay = ty / tl,
          az = tz / tl;
        let sx = SIDE[k] * v + SIDE[k] * u,
          sy = SIDE[k + 1] * v + SIDE[k + 1] * u,
          sz = SIDE[k + 2] * v + SIDE[k + 2] * u;
        const d = sx * ax + sy * ay + sz * az;
        sx -= d * ax;
        sy -= d * ay;
        sz -= d * az;
        const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
        sx /= l;
        sy /= l;
        sz /= l;
        out[w] = sx;
        out[w + 1] = ay * sz - az * sy;
        out[w + 2] = tx;
        out[w + 3] = Q[k];
        out[w + 4] = sy;
        out[w + 5] = az * sx - ax * sz;
        out[w + 6] = ty;
        out[w + 7] = Q[k + 1];
        out[w + 8] = sz;
        out[w + 9] = ax * sy - ay * sx;
        out[w + 10] = tz;
        out[w + 11] = Q[k + 2];
      }
      return Q;
    }
    for (const b of bodies) {
      const st = b.rails,
        m = b.n / st;
      for (let i = 0; i < m; i++)
        for (let r = 0; r < st; r++) {
          const k = (b.i0 + i * st + r) * 3,
            k0 = (b.i0 + Math.max(0, i - 1) * st + r) * 3,
            k1 = (b.i0 + Math.min(m - 1, i + 1) * st + r) * 3,
            h = i === 0 || i === m - 1 ? 1 : 0.5;
          const tx = (Q[k1] - Q[k0]) * h,
            ty = (Q[k1 + 1] - Q[k0 + 1]) * h,
            tz = (Q[k1 + 2] - Q[k0 + 2]) * h,
            tl = Math.hypot(tx, ty, tz) || 1;
          const ax = tx / tl,
            ay = ty / tl,
            az = tz / tl;
          let sx = SIDE[k] * (1 - u) + SIDE[k] * u,
            sy = SIDE[k + 1] * (1 - u) + SIDE[k + 1] * u,
            sz = SIDE[k + 2] * (1 - u) + SIDE[k + 2] * u;
          const d = sx * ax + sy * ay + sz * az;
          sx -= d * ax;
          sy -= d * ay;
          sz -= d * az;
          const l = Math.hypot(sx, sy, sz) || 1;
          sx /= l;
          sy /= l;
          sz /= l;
          const ux = ay * sz - az * sy,
            uy = az * sx - ax * sz,
            uz = ax * sy - ay * sx,
            w = (base + k / 3) * 12;
          out[w] = sx;
          out[w + 1] = ux;
          out[w + 2] = tx;
          out[w + 3] = Q[k];
          out[w + 4] = sy;
          out[w + 5] = uy;
          out[w + 6] = ty;
          out[w + 7] = Q[k + 1];
          out[w + 8] = sz;
          out[w + 9] = uz;
          out[w + 10] = tz;
          out[w + 11] = Q[k + 2];
        }
    }
    return Q;
  }
  const tmp = new Float32Array(C);
  const stat = (t, k) => {
    const x = fr(t),
      f = Math.min(F - 2, Math.floor(x)),
      u = x - f;
    return D.stat[k] * (1 - u) + D.stat[k] * u;
  };
  const centre = (t) => [stat(t, 5) + O[0], stat(t, 6) + O[1], stat(t, 7) + O[2]];
  return {
    kept: keep,
    part: (t) => {
      const x = fr(t);
      return x - Math.min(F - 2, Math.floor(x));
    },
    N,
    F,
    fps,
    bodies,
    P,
    frames,
    motion,
    stat,
    centre,
    char: D.char,
    sauce: D.sauce,
    wear: D.wear,
    tails: new Set(D.tails),
    meta: D.meta,
  };
}
