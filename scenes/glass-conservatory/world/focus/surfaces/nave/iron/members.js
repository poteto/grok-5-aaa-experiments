import { clamp, hash3, weld, components } from '../../iron-mesh.js';

export const TAG = 16;
const FAR = 4;

export function memberData(g) {
  const P = g.position,
    N = g.normal,
    I = g.index,
    S = g.wind,
    E = g.extra,
    nv = P.length / 3;
  const W = weld(P, 1500),
    C = components(g, W),
    nc = C.ranges.length;
  const flag = new Uint8Array(nv),
    above = new Float32Array(nv).fill(-1e9),
    below = new Float32Array(nv).fill(1e9);
  const vUp = new Uint8Array(nv),
    vDn = new Uint8Array(nv),
    deg = new Int32Array(nv + 1);
  const bb = new Float32Array(nc * 6),
    area = new Float32Array(nc),
    per = new Float32Array(nc);
  for (let c = 0; c < nc; c++) {
    bb[c * 6] = bb[c * 6 + 1] = bb[c * 6 + 2] = 1e9;
    bb[c * 6 + 3] = bb[c * 6 + 4] = bb[c * 6 + 5] = -1e9;
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      A = a * 3,
      B = b * 3,
      D = c * 3;
    const ux = P[B] - P[A],
      uy = P[B + 1] - P[A + 1],
      uz = P[B + 2] - P[A + 2],
      vx = P[D] - P[A],
      vy = P[D + 1] - P[A + 1],
      vz = P[D + 2] - P[A + 2];
    const fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx,
      l = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1e-12;
    let ny = fy / l;
    if (fx * N[A] + fy * N[A + 1] + fz * N[A + 2] < 0) ny = -ny;
    const f = ny > 0.55 ? 1 : ny < -0.55 ? 2 : 4,
      o = C.comp[a];
    area[o] += l * 0.5;
    const wx = vx - ux,
      wy = vy - uy,
      wz = vz - uz;
    const l1 = ux * ux + uy * uy + uz * uz,
      l2 = vx * vx + vy * vy + vz * vz,
      l3 = wx * wx + wy * wy + wz * wz;
    per[o] += (l / (Math.sqrt(Math.max(l1, l2, l3)) + 1e-9)) * l * 0.5;
    const y0 = Math.min(P[A + 1], P[B + 1], P[D + 1]),
      y1 = Math.max(P[A + 1], P[B + 1], P[D + 1]);
    for (let e = 0; e < 3; e++) {
      const v = I[t + e],
        w = W[v],
        y = P[v * 3 + 1];
      flag[w] |= f;
      deg[w + 1] += 2;
      if (y1 > above[w]) above[w] = y1;
      if (y0 < below[w]) below[w] = y0;
      if (y1 > y + 0.004) vUp[v] = 1;
      if (y0 < y - 0.004) vDn[v] = 1;
    }
  }
  for (let i = 0; i < nv; i++) deg[i + 1] += deg[i];
  const adj = new Int32Array(deg[nv]),
    cur = deg.slice(0, nv);
  for (let t = 0; t < I.length; t += 3) {
    const a = W[I[t]],
      b = W[I[t + 1]],
      c = W[I[t + 2]];
    adj[cur[a]++] = b;
    adj[cur[a]++] = c;
    adj[cur[b]++] = a;
    adj[cur[b]++] = c;
    adj[cur[c]++] = a;
    adj[cur[c]++] = b;
  }
  let nn = 0,
    ylo = 1e9,
    yhi = -1e9;
  const nodes = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    if (W[i] !== i || !flag[i]) continue;
    nodes[nn++] = i;
    const o = C.comp[i] * 6,
      y = P[i * 3 + 1];
    if (y < ylo) ylo = y;
    if (y > yhi) yhi = y;
    for (let k = 0; k < 3; k++) {
      const v = P[i * 3 + k];
      if (v < bb[o + k]) bb[o + k] = v;
      if (v > bb[o + 3 + k]) bb[o + 3 + k] = v;
    }
  }
  if (!nn) return null;
  const nb = Math.ceil((yhi - ylo) * 500) + 2,
    bk = new Int32Array(nb + 1),
    order = new Int32Array(nn);
  for (let q = 0; q < nn; q++) bk[(((yhi - P[nodes[q] * 3 + 1]) * 500) | 0) + 1]++;
  for (let b = 0; b < nb; b++) bk[b + 1] += bk[b];
  for (let q = 0; q < nn; q++) order[bk[((yhi - P[nodes[q] * 3 + 1]) * 500) | 0]++] = nodes[q];
  let cap = 1024;
  while (cap < nn * 2) cap *= 2;
  const mask = cap - 1,
    key = new Int32Array(cap),
    own = new Int32Array(cap);
  const cellOf = (i) =>
    hash3(Math.floor(P[i * 3] * 25), Math.floor(P[i * 3 + 1] * 25), Math.floor(P[i * 3 + 2] * 25)) | 1;
  for (let q = 0; q < nn; q++) {
    const i = nodes[q],
      h = cellOf(i),
      o = C.comp[i] + 1;
    let s = (h >>> 3) & mask;
    for (;;) {
      if (!key[s]) {
        key[s] = h;
        own[s] = o;
        break;
      }
      if (key[s] === h) {
        if (own[s] !== o) own[s] = -1;
        break;
      }
      s = (s + 1) & mask;
    }
  }
  const shared = (i) => {
    const h = cellOf(i);
    let s = (h >>> 3) & mask;
    for (;;) {
      if (key[s] === h) return own[s] < 0;
      if (!key[s]) return false;
      s = (s + 1) & mask;
    }
  };
  const src = new Uint8Array(nv),
    sup = new Uint8Array(nv),
    top = new Float32Array(nv),
    bot = new Float32Array(nv);
  for (let q = 0; q < nn; q++) {
    const i = order[q],
      y = P[i * 3 + 1],
      f = flag[i],
      up = above[i] - y,
      dn = y - below[i];
    const j = (dn > 0.15 || up > 0.15) && shared(i);
    if (
      (dn > 0.01 && up < 0.006) ||
      (f & 2 && dn > 0.01) ||
      (f & 1 && f & 4 && dn > 0.03 && up < 0.03) ||
      (j && dn > 0.15)
    )
      src[i] = 1;
    if ((up > 0.01 && dn < 0.006) || (f & 1 && up > 0.01) || (j && up > 0.15)) sup[i] = 1;
    let best = 1e9;
    for (let e = deg[i]; e < deg[i + 1]; e++) {
      const w = adj[e],
        yw = P[w * 3 + 1];
      if (yw > y + 0.002) {
        const s = src[w] ? yw : top[w];
        if (s < best) best = s;
      }
    }
    top[i] = best > 1e8 ? y + FAR : Math.min(best, y + FAR);
  }
  for (let q = nn - 1; q >= 0; q--) {
    const i = order[q],
      y = P[i * 3 + 1];
    let best = -1e9;
    for (let e = deg[i]; e < deg[i + 1]; e++) {
      const w = adj[e],
        yw = P[w * 3 + 1];
      if (yw < y - 0.002) {
        const s = sup[w] ? yw : bot[w];
        if (s > best) best = s;
      }
    }
    bot[i] = best < -1e8 ? y - FAR : Math.max(best, y - FAR);
  }
  const code = new Uint8Array(nc);
  for (let c = 0; c < nc; c++) {
    const o = c * 6;
    if (bb[o] > 1e8) continue;
    const dx = bb[o + 3] - bb[o],
      dy = bb[o + 4] - bb[o + 1],
      dz = bb[o + 5] - bb[o + 2],
      len = Math.max(dx, dy, dz, 0.01);
    const girth = area[c] / len,
      strip = per[c] / (area[c] || 1);
    const th = Math.min(girth / 3, strip * 1.5);
    const cls = th > 0.09 ? 0 : th > 0.045 ? 1 : th > 0.022 ? 2 : 3;
    const v0 = C.ranges[c][0],
      r = Math.round(E[v0 * 4 + 3] * 997);
    const big = len > 0.6;
    const cx = (bb[o] + bb[o + 3]) / 2,
      cy = (bb[o + 1] + bb[o + 4]) / 2,
      cz = (bb[o + 2] + bb[o + 5]) / 2;
    const h = big
      ? hash3(Math.round(cx * 10), Math.round(cy * 10), Math.round(cz * 10) + r)
      : hash3(Math.floor(cx / 1.5) + r, Math.floor(cy / 1.5), Math.floor(cz / 1.5));
    code[c] = cls + 4 * (h & 15);
  }
  const out = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const w = W[i],
      y = P[i * 3 + 1];
    let drop = top[w] - y,
      rise = y - bot[w];
    if (src[w] && (vDn[i] || !vUp[i])) drop = 0;
    if (sup[w] && (vUp[i] || !vDn[i])) rise = 0;
    if (!flag[w]) {
      drop = FAR;
      rise = FAR;
    }
    out[i * 4] = -(TAG + Math.round(clamp(drop, 0, FAR) * 100) / 100);
    out[i * 4 + 1] = Math.round(clamp(S[i * 4 + 1], -1, 1) * 32) / 32;
    out[i * 4 + 2] = -(TAG + Math.round(clamp(rise, 0, FAR) * 100) / 100);
    out[i * 4 + 3] = Math.round(clamp(S[i * 4 + 3]) * 32) / 32 + 2 * code[C.comp[i]];
  }
  return out;
}
