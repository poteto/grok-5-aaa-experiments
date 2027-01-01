const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);

function firm(x, e) {
  if (!Number.isFinite(x) || !(e < 1e-3)) return false;
  if (x === 0) return false;
  f32[0] = x + e;
  const a = u32[0];
  f32[0] = x - e;
  return a === u32[0];
}

export function sameFrames(P, C, F) {
  if (!(P instanceof Float32Array) || !(C > 0) || F < 2 || P.length < C * F) return false;
  for (let i = 0; i < C; i++) if (!Number.isFinite(P[i]) || Object.is(P[i], -0)) return false;
  for (let i = C, n = C * F; i < n; i++) if (P[i] !== P[i - C]) return false;
  return true;
}

function node(j, Q, SIDE, NB0, NB1, NH, u, out, w, probe) {
  const v = 1 - u,
    k = j * 3;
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
  const l0 = Math.sqrt(sx * sx + sy * sy + sz * sz),
    l = l0 || 1;
  sx /= l;
  sy /= l;
  sz /= l;
  const ux = ay * sz - az * sy,
    uy = az * sx - ax * sz,
    uz = ax * sy - ay * sx;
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
  if (!probe) return true;
  const m = Math.abs(SIDE[k]) + Math.abs(SIDE[k + 1]) + Math.abs(SIDE[k + 2]);
  if (m === 0) return true;
  if (!(l0 > 1e-6 * m)) return false;
  const e = (2e-13 * m) / l0;
  return firm(sx, e) && firm(sy, e) && firm(sz, e) && firm(ux, e) && firm(uy, e) && firm(uz, e);
}

export function steadyFrames(P, N, SIDE, NB0, NB1, NH) {
  const Q = P.slice(0, N * 3),
    O = new Float32Array(N * 12),
    loose = [];
  for (let j = 0; j < N; j++) if (!node(j, Q, SIDE, NB0, NB1, NH, 0, O, j * 12, true)) loose.push(j);
  if (loose.length > N / 4) return null;
  const run = (u, out, base, tmp) => {
    tmp.set(Q);
    out.set(O, base * 12);
    for (let i = 0; i < loose.length; i++) node(loose[i], Q, SIDE, NB0, NB1, NH, u, out, (base + loose[i]) * 12, false);
    return tmp;
  };
  run.loose = loose;
  run.again = (u, out, base) => {
    for (let i = 0; i < loose.length; i++) node(loose[i], Q, SIDE, NB0, NB1, NH, u, out, (base + loose[i]) * 12, false);
  };
  return run;
}
