import { CFG } from '../../stage/perch.js';

const hash = (a, b, c) => {
  let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function thin(g, o) {
  const P = g.position,
    C = g.color,
    E = g.extra,
    I = g.index,
    nv = P.length / 3,
    R = o.r ?? 1.5;
  const grp = new Int32Array(nv).fill(-1),
    G = [];
  let cur = null;
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    if (Math.abs(x - CFG.x) > R || Math.abs(z - CFG.z) > R || E[v * 4] !== 4) {
      cur = null;
      continue;
    }
    const tag = Math.floor(E[v * 4 + 2]);
    if (!cur || cur.tag !== tag || Math.hypot(x - cur.x, y - cur.y, z - cur.z) > 0.07) {
      cur = { tag, x, y, z, i: G.length, sx: 0, sy: 0, sz: 0, n: 0 };
      G.push(cur);
    }
    grp[v] = cur.i;
    cur.sx += x;
    cur.sy += y;
    cur.sz += z;
    cur.n++;
  }
  if (!G.length) return g;
  const K = [];
  for (const f of G) {
    f.x = f.sx / f.n;
    f.y = f.sy / f.n;
    f.z = f.sz / f.n;
    let k = K.find((k) => Math.hypot(k.x - f.x, k.y - f.y, k.z - f.z) < 0.1);
    if (!k) {
      const h = hash(Math.round(f.x * 50), Math.round(f.y * 50), Math.round(f.z * 50)),
        d = Math.hypot(f.x - CFG.x, f.z - CFG.z);
      k = {
        x: f.x,
        y: f.y,
        z: f.z,
        h,
        drop: d < R && h < (o.drop ?? 0.45),
        s: 0.75 + 0.35 * hash(f.i, 7, 3),
        w: hash(f.i, 11, 5),
      };
      K.push(k);
    }
    f.k = k;
  }
  const pos = P.slice(),
    col = C.slice(),
    sat = o.sat ?? 0.75,
    gain = o.gain ?? 0.9;
  for (let v = 0; v < nv; v++) {
    const i = grp[v];
    if (i < 0) continue;
    const f = G[i],
      k = f.k;
    if (k.drop) continue;
    pos[v * 3] = f.x + (P[v * 3] - f.x) * k.s;
    pos[v * 3 + 1] = f.y + (P[v * 3 + 1] - f.y) * k.s;
    pos[v * 3 + 2] = f.z + (P[v * 3 + 2] - f.z) * k.s;
    const r = C[v * 4],
      gg = C[v * 4 + 1],
      b = C[v * 4 + 2],
      l = 0.3 * r + 0.6 * gg + 0.1 * b,
      s = sat * (0.8 + 0.4 * k.w);
    col[v * 4] = (l + (r - l) * s) * gain;
    col[v * 4 + 1] = (l + (gg - l) * s) * gain * (0.95 + 0.1 * k.w);
    col[v * 4 + 2] = (l + (b - l) * s) * gain * (1.08 - 0.16 * k.w);
  }
  const J = new Uint32Array(I.length);
  let n = 0;
  for (let t = 0; t < I.length; t += 3) {
    const i = grp[I[t]];
    if (i >= 0 && G[i].k.drop) continue;
    J[n++] = I[t];
    J[n++] = I[t + 1];
    J[n++] = I[t + 2];
  }
  return { ...g, position: pos, color: col, index: J.slice(0, n) };
}

export default {
  prepare(parts, ctx) {
    const o = CFG.thin;
    if (!o || ctx.engine?.options?.tune?.crtthin === 0) return parts;
    return parts.map((p) =>
      /-bloom$/.test(p.name || '') && p.geometry?.extra && p.geometry.color && !p.instances
        ? { ...p, geometry: thin(p.geometry, o) }
        : p,
    );
  },
};
