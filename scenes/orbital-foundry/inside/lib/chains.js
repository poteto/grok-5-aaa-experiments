//
//
//
import { add, sub, madd, mix, dot, len, norm, qrot } from './math.js';

export const CHAIN_BIT = 1 << 28;

export function linkChains(src) {
  const u = Uint32Array.from(src),
    f = new Float32Array(u.buffer),
    n = u.length / 16;
  const inv = (q) => [-q[0], -q[1], -q[2], q[3]];
  const items = [];
  for (let i = 0; i < n; i++) {
    const o = i * 16,
      info = u[o + 3],
      kind = info & 7;
    if (kind === 3) continue;
    const c = [f[o], f[o + 1], f[o + 2]],
      q = [f[o + 4], f[o + 5], f[o + 6], f[o + 7]];
    const hx = f[o + 8],
      hy = f[o + 9],
      hz = f[o + 10];
    const tx = kind === 0 ? 1 : f[o + 12],
      tz = kind === 0 ? 1 : kind === 1 ? f[o + 13] : tx;
    const ay = qrot(q, [0, 1, 0]),
      ax = qrot(q, [1, 0, 0]);
    items.push({
      i,
      o,
      kind,
      cls: kind <= 1 ? 0 : kind,
      g: (info >> 9) & 63,
      rec: (info >> 15) & 31,
      c,
      q,
      ax,
      ay,
      hx,
      hy,
      hz,
      tx,
      tz,
      cut: kind === 4 ? f[o + 13] : 0,
      a: madd(c, ay, -hy),
      b: madd(c, ay, hy),
      sx: ((tx - 1) * hx) / (2 * hy),
      sz: ((tz - 1) * hz) / (2 * hy),
      idx: items.length,
    });
  }
  const C = 32,
    grid = new Map(),
    K = (x, y, z) => `${x},${y},${z}`;
  for (const it of items) {
    const k = K(Math.floor(it.a[0] / C), Math.floor(it.a[1] / C), Math.floor(it.a[2] / C));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(it);
  }
  const fits = (A, B) => {
    if (A === B || B.prev || A.cls !== B.cls || A.g !== B.g) return -1;
    const d = dot(A.ay, B.ay);
    if (d < 0.95) return -1;
    if ((A.cls !== 2 || A.rec || Math.abs(A.hz / A.hx - 1) > 0.02) && dot(A.ax, B.ax) < 0.97) return -1;
    if (Math.abs(A.cut - B.cut) > 0.05) return -1;
    const wx = A.hx * A.tx,
      wz = A.hz * A.tz;
    if (Math.abs(wx - B.hx) > 0.06 * wx + 0.02 || Math.abs(wz - B.hz) > 0.06 * wz + 0.02) return -1;
    if (Math.abs(Math.atan(A.sx) - Math.atan(B.sx)) > 0.45 || Math.abs(Math.atan(A.sz) - Math.atan(B.sz)) > 0.45)
      return -1;
    const R = Math.max(wx, wz),
      v = sub(B.a, A.b),
      al = dot(v, A.ay),
      lat = len(madd(v, A.ay, -al));
    if (lat > Math.min(wx, wz) * 0.12 + 0.05) return -1;
    if (al > 0.1 + 0.02 * R || al < -(0.9 * R + 0.5) || al < -Math.min(A.hy, B.hy) * 1.2) return -1;
    return Math.abs(al) * 0.2 + lat + Math.abs(wx - B.hx) + Math.abs(wz - B.hz);
  };
  for (const A of items) {
    let best = null,
      bs = 1e9;
    const tryB = (B) => {
      if (!B) return;
      const s = fits(A, B);
      if (s >= 0 && s < bs) {
        bs = s;
        best = B;
      }
    };
    for (let j = 1; j <= 12; j++) {
      tryB(items[A.idx + j]);
      tryB(items[A.idx - j]);
    }
    if (!best) {
      const x = Math.floor(A.b[0] / C),
        y = Math.floor(A.b[1] / C),
        z = Math.floor(A.b[2] / C);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) for (const B of grid.get(K(x + dx, y + dy, z + dz)) || []) tryB(B);
    }
    if (best) {
      A.next = best;
      best.prev = A;
    }
  }
  const recs = [];
  const heads = items.filter((it) => !it.prev && it.next);
  const walk = (head) => {
    const g = [];
    for (let c = head; c && !c.done; c = c.next) {
      c.done = true;
      g.push(c);
    }
    if (g.length < 2) return;
    //
    const smoothW = g[0].cls === 2 || g.length >= 6 ? 1 : 0;
    let arc = 0,
      RX = 0,
      RZ = 0,
      pit = 0,
      np = 0;
    g.forEach((c, k) => {
      c.j0 = k > 0 ? g[k - 1].j1 : c.a;
      c.j1 = k < g.length - 1 ? mix(c.b, g[k + 1].a, 0.5) : c.b;
      RX = Math.max(RX, c.hx * Math.max(1, c.tx));
      RZ = Math.max(RZ, c.hz * Math.max(1, c.tz));
      if (c.rec) {
        pit += f[c.o + 15] || 12;
        np++;
      }
    });
    pit = np ? Math.max(3, Math.round(pit / np)) : Math.max(3, Math.min(20, Math.round(Math.min(RX, RZ) * 0.7)));
    const tp = Math.pow(2, Math.round(Math.log2(pit)));
    const cseed = Math.imul(u[head.o + 11] ^ (head.i * 2654435761), 2246822519) >>> 0;
    let arcMid = [];
    for (const c of g) {
      const L = dot(sub(c.j1, c.j0), c.ay);
      arcMid.push(arc + dot(sub(c.c, c.j0), c.ay));
      arc += L;
    }
    g.forEach((c, k) => {
      const P = k > 0 ? g[k - 1] : null,
        N = k < g.length - 1 ? g[k + 1] : null,
        iq = inv(c.q);
      const end = (o, p) => {
        const y = dot(sub(p, c.c), c.ay);
        if (!o) return { y, n: [0, 1, 0], sx: 0, sz: 0 };
        const sm = Math.abs(o.sx - c.sx) + Math.abs(o.sz - c.sz) > 0.25 && c.cls !== 2 ? 0 : smoothW;
        return { y, n: qrot(iq, norm(add(c.ay, o.ay))), sx: sm * 0.5 * (o.sx - c.sx), sz: sm * 0.5 * (o.sz - c.sz) };
      };
      const e0 = end(P, c.j0),
        e1 = end(N, c.j1);
      recs.push({
        c,
        e0,
        e1,
        flags: (P ? 1 : 0) | (N ? 2 : 0) | (smoothW ? 4 : 0),
        arc: arcMid[k],
        RX,
        RZ,
        cseed,
        tp,
        pit,
        k,
        total: arc,
      });
    });
  };
  heads.forEach(walk);
  for (const it of items) if (it.next && !it.done) walk(it);
  const out = new Uint32Array((n + recs.length * 2) * 16),
    of = new Float32Array(out.buffer);
  out.set(u);
  recs.forEach((r, j) => {
    const at = n + j * 2,
      o = at * 16,
      c = r.c;
    //
    of.set([r.arc, r.RX, r.RZ], o);
    out[o + 3] = r.cseed;
    of.set([r.e0.sx, r.e0.sz, r.e1.sx, r.e1.sz], o + 4);
    of.set([r.e0.y, r.e1.y, r.k], o + 8);
    out[o + 11] = r.flags;
    of[o + 12] = r.e0.n[0] / r.e0.n[1];
    of[o + 13] = r.e0.n[2] / r.e0.n[1];
    of[o + 15] = r.tp;
    //
    of.set([r.e1.n[0] / r.e1.n[1], r.e1.n[2] / r.e1.n[1], r.total], o + 16);
    out[c.o + 3] = (out[c.o + 3] | CHAIN_BIT) >>> 0;
    out[c.o + 11] = at;
    if (c.rec) of[c.o + 15] = r.pit;
  });
  return out;
}
