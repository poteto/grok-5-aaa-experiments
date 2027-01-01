import { grow } from './forms.js';
import { GROUPS, CLEAR, TUNE } from './groups.js';

const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

function merge(L) {
  let nv = 0,
    ni = 0;
  for (const g of L) {
    nv += g.position.length / 3;
    ni += g.index.length;
  }
  const o = { index: new Uint32Array(ni) };
  for (const k in CH) o[k] = new Float32Array(nv * CH[k]);
  let v = 0,
    i = 0;
  for (const g of L) {
    for (const k in CH) o[k].set(g[k], v * CH[k]);
    for (let j = 0; j < g.index.length; j++) o.index[i + j] = g.index[j] + v;
    v += g.position.length / 3;
    i += g.index.length;
  }
  return o;
}

const SKY = (() => {
  const d = [[0, 1, 0, 1.5]];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047;
    d.push([Math.cos(a) * 0.7, 0.7, Math.sin(a) * 0.7, 1]);
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566 + 0.5;
    d.push([Math.cos(a), 0.15, Math.sin(a), 0.6]);
  }
  return d;
})();
function occlude(g, cell = 0.035) {
  const P = g.position,
    I = g.index,
    K = g.color,
    E = g.extra,
    n = P.length / 3,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) {
    const k = i % 3,
      v = P[i];
    if (v < lo[k]) lo[k] = v;
    if (v > hi[k]) hi[k] = v;
  }
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1,
    ny = Math.ceil((hi[1] - lo[1]) / cell) + 1,
    nz = Math.ceil((hi[2] - lo[2]) / cell) + 1,
    D = new Float32Array(nx * ny * nz),
    iv = 1 / (cell * cell);
  const at = (v, a, m) => Math.max(0, Math.min(m - 1, ((v - lo[a]) / cell) | 0));
  const key = (x, y, z) => (at(x, 0, nx) * ny + at(y, 1, ny)) * nz + at(z, 2, nz);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const qx = uy * vz - uz * vy,
      qy = uz * vx - ux * vz,
      qz = ux * vy - uy * vx;
    D[key(P[a] + (ux + vx) / 3, P[a + 1] + (uy + vy) / 3, P[a + 2] + (uz + vz) / 3)] +=
      0.5 * Math.sqrt(qx * qx + qy * qy + qz * qz) * iv;
  }
  const S = SKY.map((d) => {
    const o = [];
    for (let j = 1; j < 9; j++) o.push(Math.round(d[0] * j), Math.round(d[1] * j), Math.round(d[2] * j));
    return o;
  });
  let ws = 0;
  for (const d of SKY) ws += d[3];
  const V = new Float32Array(D.length).fill(-1);
  for (let i = 0; i < n; i++) {
    const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    if (V[k] < 0) {
      const c = k % nz,
        b = ((k - c) / nz) % ny,
        a = Math.floor(k / (nz * ny));
      let s = 0;
      for (let r = 0; r < S.length; r++) {
        let o = D[k] * 0.25;
        const st = S[r];
        for (let j = 0; j < st.length; j += 3) {
          const x = a + st[j],
            y = b + st[j + 1],
            z = c + st[j + 2];
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
          o += D[(x * ny + y) * nz + z];
        }
        s += Math.exp(-o * 0.8) * SKY[r][3];
      }
      V[k] = s / ws;
    }
    const v = V[k],
      o = i * 4;
    if (E[o] === 4) K[o + 3] = clamp(K[o + 3] * (0.8 + 0.25 * v), 0.35, 1);
    else K[o + 3] = clamp(K[o + 3] * (TUNE.ao[0] + (TUNE.ao[1] - TUNE.ao[0]) * clamp(v * 1.3)), 0.55, 1);
  }
}

export function after(parts, ctx) {
  const H = ctx.hr;
  if (!H?.perch) return;
  const old = new Map(H.find({ src: 'bloom', tag: 'perch' }).map((p) => [p.name, p]));
  if (!old.size) return;
  const O = H.perch.o,
    X = H.perch.world(1, 0, 0),
    Z = H.perch.world(0, 0, 1),
    ax = [X[0] - O[0], X[2] - O[2]],
    az = [Z[0] - O[0], Z[2] - O[2]];
  let nearPath = 9,
    nearHead = 9;
  const made = {},
    box = [9, 9, 9, -9, -9, -9];
  for (const h of [...CLEAR.heads, ...CLEAR.path])
    for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], h[k]);
      box[k + 3] = Math.max(box[k + 3], h[k]);
    }
  for (const G of GROUPS) {
    if (!H.on(G.name)) continue;
    const list = [],
      gone = [];
    for (const S of G.plants) {
      const p = old.get('perch-' + S.i);
      if (!p) continue;
      let sway = 0.022,
        ph = (S.i * 0.618) % 1,
        cls = 4;
      const W0 = H.geo(p)[0]?.geometry?.wind;
      if (W0) {
        let m = 0;
        for (let i = 0; i < W0.length; i += 4)
          if (W0[i] > m) {
            m = W0[i];
            ph = W0[i + 1];
            cls = Math.floor(W0[i + 3] * 15.999);
          }
        if (m > 0) sway = m;
      }
      const { g } = grow({ sp: G.sp, pal: G.pal, ...S });
      const P = g.position,
        N = g.normal,
        W = g.wind,
        E = g.extra,
        r = p.root;
      for (let i = 0, n = P.length / 3; i < n; i++) {
        const a = i * 3,
          b = i * 4,
          x = P[a],
          z = P[a + 2],
          nx = N[a],
          nz = N[a + 2];
        P[a] = r[0] + ax[0] * x + az[0] * z;
        P[a + 1] += r[1];
        P[a + 2] = r[2] + ax[1] * x + az[1] * z;
        N[a] = ax[0] * nx + az[0] * nz;
        N[a + 2] = ax[1] * nx + az[1] * nz;
        const w = Math.round(clamp(W[b]) * 16) / 16;
        W[b] = sway * (TUNE.sway ?? 1) * w * Math.sqrt(w);
        W[b + 1] = ph;
        W[b + 2] = w > 0 && E[b] < 3 ? (Math.round(W[b + 2] * 4) / 4) * 0.1 : 0;
        W[b + 3] = (cls + 0.04 + 0.92 * w) / 16;
      }
      for (let i = 0; i < P.length; i += 3) {
        const dx = P[i] - O[0],
          dz = P[i + 2] - O[2],
          qy = P[i + 1] - O[1],
          qx = ax[0] * dx + ax[1] * dz,
          qz = az[0] * dx + az[1] * dz;
        const out = Math.hypot(
          Math.max(0, box[0] - qx, qx - box[3]),
          Math.max(0, box[1] - qy),
          Math.max(0, box[2] - qz, qz - box[5]),
        );
        if (out >= Math.max(nearPath, nearHead)) continue;
        if (out < nearHead)
          for (const h of CLEAR.heads) {
            const d = Math.hypot(qx - h[0], qy - h[1], qz - h[2]);
            if (d < nearHead) nearHead = d;
          }
        if (out < nearPath)
          for (const h of CLEAR.path) {
            const d = Math.hypot(qx - h[0], qy - h[1], qz - h[2]);
            if (d < nearPath) nearPath = d;
          }
      }
      list.push(g);
      gone.push(p);
    }
    if (!list.length) continue;
    const g = merge(list);
    occlude(g);
    H.remove(gone);
    H.add(G.name, g, { kind: 'flower', root: gone[0].root, settle: 'fixed' });
    made[G.name] = g.index.length / 3;
  }
  H.note('groups', made);
  H.note('clear', { path: +nearPath.toFixed(2), head: +nearHead.toFixed(2) });
}
