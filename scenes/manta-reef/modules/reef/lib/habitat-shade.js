export function stainGround(vb, vf, nv, tint) {
  const U = new Uint32Array(vb.buffer, vb.byteOffset, vb.byteLength >> 2),
    W = 7;
  const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 31);
  for (let v = 0; v < nv; v++) U[v * 8 + 6] &= 0xfff00000;
  if (!tint) return;
  const n = Math.ceil(tint.length / W),
    T = new Float64Array(n * 8);
  for (let i = 0; i < n; i++) {
    const o = i * W,
      t = i * 8,
      R = tint[o + 3],
      L = R + 0.7 + 1e-3;
    for (let k = 0; k < W; k++) T[t + k] = tint[o + k];
    T[t + 7] = L * L;
  }
  const G = discBins(T, 8, n, (t) => (T[t + 3] >= 0 && Number.isFinite(T[t + 1]) ? T[t + 3] + 0.7 + 1e-3 : NaN));
  if (!G) return stainSlow(U, vf, nv, tint);
  stainAll(U, vf, nv, T, G);
}

export function discBins(D, st, n, reach) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let t = 0; t < n * st; t += st) {
    const R = reach(t),
      x = D[t],
      z = D[t + 2];
    if (!(R > 0 && R < 200 && Math.abs(x) < 900 && Math.abs(z) < 900)) return null;
    x0 = Math.min(x0, x - R);
    x1 = Math.max(x1, x + R);
    z0 = Math.min(z0, z - R);
    z1 = Math.max(z1, z + R);
  }
  if (!n) return { x0: 0, z0: 0, inv: 1, nx: 0, nz: 0, head: new Int32Array(1), list: new Int32Array(0) };
  const S = Math.max(0.5, Math.sqrt(((x1 - x0) * (z1 - z0)) / 200000)),
    inv = 1 / S;
  const nx = Math.floor((x1 - x0) * inv) + 1,
    nz = Math.floor((z1 - z0) * inv) + 1,
    nc = nx * nz;
  const box = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = i * st;
    box[i * 3] = (D[t] - x0) * inv;
    box[i * 3 + 1] = (D[t + 2] - z0) * inv;
    box[i * 3 + 2] = reach(t) * inv + 1e-6;
  }
  const head = new Int32Array(nc + 1);
  fillBins(box, n, st, nx, nz, head, null, null);
  for (let c = 0; c < nc; c++) head[c + 1] += head[c];
  const list = new Int32Array(head[nc]);
  fillBins(box, n, st, nx, nz, head, list, head.slice(0, nc));
  return { x0, z0, inv, nx, nz, head, list };
}
function fillBins(box, n, st, nx, nz, head, list, fill) {
  for (let i = 0; i < n; i++) {
    const x = box[i * 3],
      z = box[i * 3 + 1],
      R = box[i * 3 + 2],
      R2 = R * R;
    const a0 = Math.max(0, Math.floor(x - R)),
      a1 = Math.min(nx - 1, Math.floor(x + R)),
      b0 = Math.max(0, Math.floor(z - R)),
      b1 = Math.min(nz - 1, Math.floor(z + R));
    for (let b = b0; b <= b1; b++) {
      const gz = z < b ? b - z : z > b + 1 ? z - b - 1 : 0,
        g2 = gz * gz;
      for (let a = a0; a <= a1; a++) {
        const gx = x < a ? a - x : x > a + 1 ? x - a - 1 : 0;
        if (g2 + gx * gx > R2) continue;
        const c = b * nx + a;
        if (list) list[fill[c]++] = i * st;
        else head[c + 1]++;
      }
    }
  }
}

function stainAll(U, vf, nv, T, G) {
  const { x0, z0, inv, nx, nz, head, list } = G;
  const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 31);
  for (let v = 0; v < nv; v++) {
    const x = vf[v * 8],
      z = vf[v * 8 + 2],
      fx = (x - x0) * inv,
      fz = (z - z0) * inv;
    if (!(fx >= 0 && fz >= 0 && fx < nx && fz < nz)) continue;
    const c = (fz | 0) * nx + (fx | 0),
      e = head[c + 1];
    let i = head[c];
    if (i === e) continue;
    const y = vf[v * 8 + 1];
    let w = 0,
      r = 0,
      g = 0,
      b = 0;
    for (; i < e; i++) {
      const o = list[i],
        dx = T[o] - x,
        dz = T[o + 2] - z,
        L2 = T[o + 7],
        h2 = dx * dx + dz * dz;
      if (h2 > L2) continue;
      const dy = (T[o + 1] - y) * 1.2,
        d2 = dx ** 2 + dy ** 2 + dz ** 2;
      if (d2 > L2) continue;
      const R = T[o + 3],
        d = Math.sqrt(d2);
      let f = 1 - (d - R * 0.7) / (R * 0.3 + 0.7);
      if (f <= 0) continue;
      f = Math.min(1, f);
      f *= f;
      w += f;
      r += T[o + 4] * f;
      g += T[o + 5] * f;
      b += T[o + 6] * f;
    }
    if (w < 0.03) continue;
    U[v * 8 + 6] |=
      q(Math.sqrt(r / w / 0.6)) |
      (q(Math.sqrt(g / w / 0.6)) << 5) |
      (q(Math.sqrt(b / w / 0.6)) << 10) |
      (q(w * 0.8) << 15);
  }
}

function stainSlow(U, vf, nv, tint) {
  const W = 7,
    q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 31);
  const bins = new Map(),
    key = (i, j) => (i + 512) * 1024 + j + 512,
    S = 2.5;
  for (let o = 0; o < tint.length; o += W) {
    const R = tint[o + 3] + 0.7;
    for (let a = Math.floor((tint[o] - R) / S); a <= Math.floor((tint[o] + R) / S); a++)
      for (let b = Math.floor((tint[o + 2] - R) / S); b <= Math.floor((tint[o + 2] + R) / S); b++) {
        const k = key(a, b);
        let l = bins.get(k);
        if (!l) bins.set(k, (l = []));
        l.push(o);
      }
  }
  for (let v = 0; v < nv; v++) {
    const x = vf[v * 8],
      y = vf[v * 8 + 1],
      z = vf[v * 8 + 2],
      l = bins.get(key(Math.floor(x / S), Math.floor(z / S)));
    if (!l) continue;
    let w = 0,
      r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < l.length; i++) {
      const o = l[i],
        R = tint[o + 3],
        d = Math.sqrt((tint[o] - x) ** 2 + ((tint[o + 1] - y) * 1.2) ** 2 + (tint[o + 2] - z) ** 2);
      let f = 1 - (d - R * 0.7) / (R * 0.3 + 0.7);
      if (f <= 0) continue;
      f = Math.min(1, f);
      f *= f;
      w += f;
      r += tint[o + 4] * f;
      g += tint[o + 5] * f;
      b += tint[o + 6] * f;
    }
    if (w < 0.03) continue;
    const e = (c) => q(Math.sqrt(c / w / 0.6));
    U[v * 8 + 6] |= e(r) | (e(g) << 5) | (e(b) << 10) | (q(w * 0.8) << 15);
  }
}
export const STAIN_WGSL = `
fn stainOf(c: u32) -> vec4f {
  let k = vec4f(vec4u(c, c >> 5u, c >> 10u, c >> 15u) & vec4u(31u)) / 31.0;
  return vec4f(k.rgb * k.rgb * 0.6 * k.w, k.w);
}
fn cellOf(c: u32) -> f32 { return round(bitcast<f32>(c & 0xfff00000u) * 10.0) * 0.1; }
`;
