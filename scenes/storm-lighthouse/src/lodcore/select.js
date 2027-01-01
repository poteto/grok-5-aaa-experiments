export function makeView(m, height, error, { eye = null, cull = true, far = false, margin = 0.004 } = {}) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = row(0),
    r1 = row(1),
    r2 = row(2),
    r3 = row(3);
  const mix = (s, b, e = 1 + margin) => [
    r3[0] * e + s * b[0],
    r3[1] * e + s * b[1],
    r3[2] * e + s * b[2],
    r3[3] * e + s * b[3],
  ];
  const f = Math.hypot(r1[0], r1[1], r1[2]),
    w = Math.hypot(r3[0], r3[1], r3[2]),
    ortho = w < 1e-6,
    iw = ortho ? 1 : 1 / w;
  const planes = cull ? [mix(1, r0), mix(-1, r0), mix(1, r1), mix(-1, r1), mix(-1, r2, 1)] : [];
  if (cull && far) planes.push(r2);
  for (const p of planes) {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let i = 0; i < 4; i++) p[i] /= l;
  }
  const focal = (f * iw * height) / 2;
  return {
    planes: Float64Array.from(planes.flat()),
    np: planes.length,
    ortho,
    ax: r3[0] * iw,
    ay: r3[1] * iw,
    az: r3[2] * iw,
    aw: r3[3] * iw,
    k: error > 0 ? error / focal : 0,
    focal,
    eye,
  };
}

export function boxVisible(V, b, o = 0) {
  const P = V.planes;
  for (let i = 0; i < V.np * 4; i += 4) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x * b[o + (x > 0 ? 3 : 0)] + y * b[o + (y > 0 ? 4 : 1)] + z * b[o + (z > 0 ? 5 : 2)] + P[i + 3] < 0)
      return false;
  }
  return true;
}

export function allowed(V, b, o, k) {
  if (V.ortho) return k;
  const z =
    b[o + (V.ax > 0 ? 0 : 3)] * V.ax +
    b[o + 1 + (V.ay > 0 ? 0 : 3)] * V.ay +
    b[o + 2 + (V.az > 0 ? 0 : 3)] * V.az +
    V.aw;
  return k * (z > 0.05 ? z : 0.05);
}
export function inRange(V, b, o, md) {
  if (!md || !V.eye) return true;
  const e = V.eye,
    dx = Math.max(b[o] - e[0], 0, e[0] - b[o + 3]),
    dy = Math.max(b[o + 1] - e[1], 0, e[1] - b[o + 4]),
    dz = Math.max(b[o + 2] - e[2], 0, e[2] - b[o + 5]);
  return dx * dx + dy * dy + dz * dz <= md * md;
}
export function pick(err, e) {
  let l = 0;
  while (l + 1 < err.length && err[l + 1] <= e) l++;
  return l;
}

export function cutTree(T, V, k, out) {
  const F = T.F,
    U = T.U,
    P = V.planes,
    np = V.np * 4,
    near = T.near,
    pad = T.pad,
    { ax, ay, az, aw, ortho } = V;
  let n = 0,
    idx = 0;
  for (let i = 0, p = 0; i < T.count; i++, p += 16) {
    const pe = F[p + 13],
      e = F[p + 12];
    if (pe < 1e38) {
      if (k > 0) {
        let a = k;
        if (!ortho) {
          const z = F[p + 8] * ax + F[p + 9] * ay + F[p + 10] * az + aw - F[p + 11];
          a = k * (z > near ? z : near);
        }
        if (pe <= a) continue;
      }
    }
    if (e > 0) {
      if (!(k > 0)) continue;
      let a = k;
      if (!ortho) {
        const z = F[p + 4] * ax + F[p + 5] * ay + F[p + 6] * az + aw - F[p + 7];
        a = k * (z > near ? z : near);
      }
      if (e > a) continue;
    }
    const r = F[p + 3] + pad;
    let vis = true;
    for (let j = 0; j < np; j += 4)
      if (P[j] * F[p] + P[j + 1] * F[p + 1] + P[j + 2] * F[p + 2] + P[j + 3] < -r) {
        vis = false;
        break;
      }
    if (!vis) continue;
    out[n++] = i;
    idx += U[p + 15];
  }
  T.n = n;
  T.ni = idx;
  return idx;
}
