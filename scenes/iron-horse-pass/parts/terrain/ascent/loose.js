//
const enc = (v) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v)) * 255)));
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

//
export const STRIDE = 10;

export function expandStones(K, I) {
  const n = I.length / STRIDE;
  let nv = 0,
    ni = 0;
  for (let i = 0; i < n; i++) {
    const P = K[I[i * STRIDE + 9]];
    nv += P.pos.length / 3;
    ni += P.idx.length;
  }
  const pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    col = new Uint8Array(nv * 4),
    lit = new Uint8Array(nv * 4),
    aux = new Uint8Array(nv * 4),
    uv = new Float32Array(nv * 2),
    idx = new Uint32Array(ni);
  let v = 0,
    t = 0;
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE,
      x = I[o],
      y = I[o + 1],
      z = I[o + 2],
      s = I[o + 3],
      yaw = I[o + 4],
      tilt = I[o + 5],
      tone = I[o + 6],
      sun = I[o + 7],
      sky = I[o + 8],
      P = K[I[o + 9]];
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      ct = Math.cos(tilt),
      st = Math.sin(tilt),
      m = P.pos.length / 3;
    const warm = ((i * 7919) % 13) / 13 - 0.5;
    for (let k = 0; k < m; k++) {
      let a = P.pos[k * 3],
        b = P.pos[k * 3 + 1],
        c = P.pos[k * 3 + 2],
        b2 = b * ct - c * st,
        c2 = b * st + c * ct;
      const q = (v + k) * 3;
      pos[q] = x + (a * cy - c2 * sy) * s;
      pos[q + 1] = y + b2 * s;
      pos[q + 2] = z + (a * sy + c2 * cy) * s;
      a = P.nrm[k * 3];
      b = P.nrm[k * 3 + 1];
      c = P.nrm[k * 3 + 2];
      b2 = b * ct - c * st;
      c2 = b * st + c * ct;
      nrm[q] = a * cy - c2 * sy;
      nrm[q + 1] = b2;
      nrm[q + 2] = a * sy + c2 * cy;
      const sh = P.sh[k * 2] / 255,
        ao = P.sh[k * 2 + 1] / 255,
        e = (v + k) * 4,
        g = tone * (0.6 + 0.8 * sh) * 0.17;
      col[e] = enc(g * (1.02 + warm * 0.08));
      col[e + 1] = enc(g);
      col[e + 2] = enc(g * (0.96 - warm * 0.1));
      col[e + 3] = 225;
      lit[e] = u8(sky * (0.55 + 0.45 * ao));
      lit[e + 1] = u8(ao);
      lit[e + 2] = u8(sun);
      lit[e + 3] = 0;
      aux[e] = 0;
      aux[e + 1] = 255;
      aux[e + 2] = 0;
      aux[e + 3] = 0;
    }
    for (let k = 0; k < P.idx.length; k++) idx[t++] = P.idx[k] + v;
    v += m;
  }
  return { name: 'ascent-talus', pos, nrm, col, lit, aux, uv, idx };
}

//
export function expandPlants(K, I, L = [-0.65, 0.24, 0.72]) {
  const n = I.length / STRIDE;
  let nv = 0,
    ni = 0;
  for (let i = 0; i < n; i++) {
    const P = K[I[i * STRIDE + 9]];
    nv += P.pos.length / 3;
    ni += P.idx.length * 2;
  }
  const pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    col = new Uint8Array(nv * 4),
    lit = new Uint8Array(nv * 4),
    aux = new Uint8Array(nv * 4),
    uv = new Float32Array(nv * 2),
    idx = new Uint32Array(ni);
  let v = 0,
    t = 0;
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE,
      x = I[o],
      y = I[o + 1],
      z = I[o + 2],
      s = I[o + 3],
      yaw = I[o + 4],
      dry = I[o + 5],
      tone = I[o + 6],
      sun = I[o + 7],
      sky = I[o + 8],
      P = K[I[o + 9]];
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      m = P.pos.length / 3;
    for (let k = 0; k < m; k++) {
      const a = P.pos[k * 3],
        b = P.pos[k * 3 + 1],
        c = P.pos[k * 3 + 2],
        q = (v + k) * 3,
        e = (v + k) * 4;
      pos[q] = x + (a * cy - c * sy) * s;
      pos[q + 1] = y + b * s;
      pos[q + 2] = z + (a * sy + c * cy) * s;
      const na = P.nrm[k * 3],
        nc = P.nrm[k * 3 + 2],
        nx = na * cy - nc * sy,
        ny = P.nrm[k * 3 + 1],
        nz = na * sy + nc * cy;
      const g = (2 * tone * P.sh[k * 2]) / 128,
        ao = P.sh[k * 2 + 1] / 255,
        C = P.col;
      const d = nx * L[0] + ny * L[1] + nz * L[2],
        R = (0.75 * Math.min(1, Math.max(0, d * 0.9 + 0.3)) + 0.22) * (0.35 + 0.9 * ao),
        nl = Math.min(0.98, Math.max(0.03, R * 0.47));
      let tx = nx - L[0] * d,
        ty = ny - L[1] * d,
        tz = nz - L[2] * d,
        tl = Math.hypot(tx, ty, tz) || 1,
        sc = Math.sqrt(1 - nl * nl) / tl;
      nrm[q] = L[0] * nl + tx * sc;
      nrm[q + 1] = L[1] * nl + ty * sc;
      nrm[q + 2] = L[2] * nl + tz * sc;
      col[e] = enc(C[0] * g * (1 + dry * 0.7));
      col[e + 1] = enc(C[1] * g * (1 + dry * 0.15));
      col[e + 2] = enc(C[2] * g);
      col[e + 3] = 255;
      lit[e] = u8((sky * (0.5 + 0.75 * ao)) / 1.3);
      lit[e + 1] = 255;
      lit[e + 2] = u8(sun);
      lit[e + 3] = 0;
      aux[e + 2] = 255;
    }
    for (let k = 0; k < P.idx.length; k += 3) {
      const a = P.idx[k] + v,
        b = P.idx[k + 1] + v,
        c = P.idx[k + 2] + v;
      idx[t++] = a;
      idx[t++] = b;
      idx[t++] = c;
      idx[t++] = a;
      idx[t++] = c;
      idx[t++] = b;
    }
    v += m;
  }
  return { name: 'ascent-plants', pos, nrm, col, lit, aux, uv, idx };
}
