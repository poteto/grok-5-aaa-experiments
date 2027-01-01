import { ss, cl, mix, curve } from './v3.js';

export const COATS = ['a', 'b'];
export const coatOf = (P) => (P && COATS.includes(P.coat) ? P.coat : null);

export const PALETTE = {
  a: {
    back: [0.34, 0.18, 0.09],
    flank: [0.43, 0.2, 0.08],
    shoulder: [0.48, 0.215, 0.08],
    haunch: [0.37, 0.22, 0.13],
    face: [0.49, 0.21, 0.07],
    buff: [0.52, 0.27, 0.12],
    white: [0.74, 0.69, 0.6],
    under: [0.17, 0.1, 0.065],
    tick: [0.62, 0.5, 0.36],
    tip: [0.07, 0.045, 0.03],
    leg: [0.05, 0.035, 0.028],
    tail: [0.31, 0.18, 0.1],
    tailTip: [0.7, 0.66, 0.58],
  },
  b: {
    back: [0.36, 0.26, 0.17],
    flank: [0.47, 0.27, 0.11],
    shoulder: [0.53, 0.28, 0.09],
    haunch: [0.37, 0.28, 0.2],
    face: [0.52, 0.27, 0.1],
    buff: [0.56, 0.36, 0.18],
    white: [0.76, 0.72, 0.65],
    under: [0.15, 0.12, 0.1],
    tick: [0.66, 0.58, 0.47],
    tip: [0.06, 0.05, 0.045],
    leg: [0.06, 0.045, 0.035],
    tail: [0.36, 0.28, 0.2],
    tailTip: [0.74, 0.71, 0.65],
  },
};

export const ZONE = { head: 1, body: 2, tail: 3, leg: 4 };

export const LAYER = { none: 0, under: 1, cover: 2, guard: 3, stray: 4 };

export function hash(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export const rnd = (s, k) => hash(Math.imul(s + 1, 0x9e3779b1) + Math.imul(k + 1, 7919));
export const gauss = (s, k) => (rnd(s, k) + rnd(s, k + 101) + rnd(s, k + 211) - 1.5) * 2;

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sat = (r, g, b) => {
  const m = Math.max(r, g, b, 1e-4);
  return (m - Math.min(r, g, b)) / m;
};

const REC = {
  on: Float32Array,
  zone: Uint8Array,
  layer: Uint8Array,
  lock: Int32Array,
  white: Float32Array,
  dark: Float32Array,
  griz: Float32Array,
  depth: Float32Array,
  len: Float32Array,
  open: Float32Array,
  tone: Float32Array,
};
const FILL = { lock: -1, open: 0.5 };

export function fur(ctx) {
  if (ctx.fur) return ctx.fur;
  const coat = coatOf(ctx.P);
  if (!coat) return null;
  const { m, n, spec, C, K } = ctx,
    B = spec.bones,
    P = m.pos,
    N = m.nrm,
    I = m.index;
  const F = (ctx.fur = { coat, pal: { ...PALETTE[coat], ...(ctx.P.pal || {}) }, dense: ctx.P.dense ?? 1, tune: {} });
  const wsum = (re) => {
    const ok = B.map((b) => re.test(b.name)),
      o = new Float32Array(n);
    for (let v = 0; v < n; v++) for (let j = 4 * v; j < 4 * v + 4; j++) if (ok[m.boneIdx[j]]) o[v] += m.boneW[j];
    return o;
  };
  const tail = wsum(/^tail/),
    fore = wsum(/^F[RL]_(hum|rad|mc|toe)/),
    hind = wsum(/^H[RL]_/),
    neck = wsum(/^neck/),
    scap = wsum(/_scap/);
  const low = wsum(/_(mc|mt|toe)/),
    mid = wsum(/_(rad|tib)/);
  const top = curve([
    [-0.25, 0.337],
    [-0.2, 0.37],
    [-0.1, 0.384],
    [0, 0.387],
    [0.1, 0.392],
    [0.15, 0.398],
    [0.2, 0.416],
    [0.25, 0.431],
  ]);
  const bot = curve([
    [-0.25, 0.232],
    [-0.2, 0.244],
    [-0.1, 0.233],
    [0, 0.209],
    [0.1, 0.206],
    [0.15, 0.215],
    [0.2, 0.251],
    [0.25, 0.308],
  ]);
  const V = (F.v = {
    tail,
    fore,
    hind,
    neck,
    scap,
    low,
    mid,
    head: ctx.w,
    h: new Float32Array(n),
    along: new Float32Array(n),
    back: new Float32Array(n),
    belly: new Float32Array(n),
    brush: new Float32Array(n),
    tailT: new Float32Array(n),
    col: new Float32Array(3 * n),
    white: new Float32Array(n),
    dark: new Float32Array(n),
    len0: new Float32Array(n),
    depth0: new Float32Array(n),
    flow0: new Float32Array(3 * n),
  });
  const T = B.filter((b) => /^tail/.test(b.name)),
    ax = [...T.map((b) => b.head), T[T.length - 1].tail],
    acc = [0];
  for (let i = 1; i < ax.length; i++)
    acc.push(acc[i - 1] + Math.hypot(ax[i][0] - ax[i - 1][0], ax[i][1] - ax[i - 1][1]));
  F.tailAxis = ax;
  F.tailLen = acc[acc.length - 1];
  F.tailAt = (t) => {
    const d = cl(t) * F.tailLen;
    let i = 1;
    while (i < acc.length - 1 && acc[i] < d) i++;
    const f = (d - acc[i - 1]) / (acc[i] - acc[i - 1]);
    return [mix(ax[i - 1][0], ax[i][0], f), mix(ax[i - 1][1], ax[i][1], f), 0];
  };
  const tailT = (x, y) => {
    let best = 1e9,
      t = 0;
    for (let i = 1; i < ax.length; i++) {
      const a = ax[i - 1],
        dx = ax[i][0] - a[0],
        dy = ax[i][1] - a[1],
        l2 = dx * dx + dy * dy,
        f = cl(((x - a[0]) * dx + (y - a[1]) * dy) / l2),
        d = (x - a[0] - f * dx) ** 2 + (y - a[1] - f * dy) ** 2;
      if (d < best) {
        best = d;
        t = (acc[i - 1] + f * (acc[i] - acc[i - 1])) / F.tailLen;
      }
    }
    return t;
  };
  for (let v = 0; v < n; v++) {
    const x = P[3 * v],
      y = P[3 * v + 1],
      ny = N[3 * v + 1];
    const h = (V.h[v] = cl((y - bot(x)) / (top(x) - bot(x))));
    V.along[v] = cl((x + 0.23) / 0.4);
    const trunk = 1 - cl(tail[v]);
    V.back[v] = trunk * ss(0.55, 0.9, h) * ss(0.1, 0.7, ny);
    V.belly[v] = trunk * ss(0.4, 0.1, h) * ss(0.1, -0.6, ny) * (1 - cl(mid[v] + low[v]));
    const isF = fore[v] >= hind[v];
    V.brush[v] = cl(Math.max(fore[v], hind[v]) * 1.5) * (isF ? ss(0.185, 0.15, y) : ss(0.165, 0.13, y));
    if (tail[v] > 0) V.tailT[v] = tailT(x, y);
  }
  const cnt = new Float32Array(n),
    Q = C.pos,
    CC = C.color;
  for (let s = 0; s < C.count; s++) {
    const t = 3 * C.tri[s],
      v = I[t];
    if (ctx.part[v]) continue;
    const o = 3 * K * s,
      e = o + 3 * (K - 1),
      c = o + 3 * (K - 2);
    let L = 0;
    for (let i = 3; i < 3 * K; i += 3)
      L += Math.hypot(Q[o + i] - Q[o + i - 3], Q[o + i + 1] - Q[o + i - 2], Q[o + i + 2] - Q[o + i - 1]);
    const dx = Q[e] - Q[o],
      dy = Q[e + 1] - Q[o + 1],
      dz = Q[e + 2] - Q[o + 2],
      d = Math.max(0, dx * C.nrm[3 * s] + dy * C.nrm[3 * s + 1] + dz * C.nrm[3 * s + 2]);
    const r = CC[c],
      g = CC[c + 1],
      b = CC[c + 2],
      l = lum(r, g, b),
      wh = (1 - ss(0.3, 0.6, sat(r, g, b))) * ss(0.15, 0.3, l),
      dk = ss(0.12, 0.05, l);
    for (let j = 0; j < 3; j++) {
      const u = I[t + j];
      cnt[u]++;
      V.len0[u] += L;
      V.depth0[u] += d;
      V.white[u] += wh;
      V.dark[u] += dk;
      V.col[3 * u] += r;
      V.col[3 * u + 1] += g;
      V.col[3 * u + 2] += b;
      V.flow0[3 * u] += dx;
      V.flow0[3 * u + 1] += dy;
      V.flow0[3 * u + 2] += dz;
    }
  }
  const cs = ctx.smooth(cnt, 1, 6, 0.6);
  for (const [k, c] of [
    ['col', 3],
    ['white', 1],
    ['dark', 1],
    ['len0', 1],
    ['depth0', 1],
    ['flow0', 3],
  ]) {
    const A = (V[k] = ctx.smooth(V[k], c, 6, 0.6));
    for (let v = 0; v < n; v++) {
      const q = cs[v] > 1e-3 ? 1 / cs[v] : 0;
      for (let j = 0; j < c; j++) A[c * v + j] *= q;
    }
  }
  for (let v = 0; v < n; v++) {
    const i = 3 * v,
      A = V.flow0,
      l = Math.hypot(A[i], A[i + 1], A[i + 2]);
    if (l > 1e-6) {
      A[i] /= l;
      A[i + 1] /= l;
      A[i + 2] /= l;
    } else for (let j = 0; j < 3; j++) A[i + j] = m.comb[i + j];
  }
  F.zoneAt = (v, r) => {
    if (ctx.part[v]) return 0;
    if (r < ctx.w[v]) return ZONE.head;
    const q = hash(Math.floor(r * 4294967295) ^ 0x51ed);
    if (q < ss(0.25, 0.75, tail[v])) return ZONE.tail;
    if (q < V.brush[v]) return ZONE.leg;
    return ZONE.body;
  };
  F.share = (v, z) => {
    const hd = ctx.w[v],
      tl = ss(0.25, 0.75, tail[v]),
      lg = V.brush[v];
    return z === ZONE.head
      ? hd
      : z === ZONE.tail
        ? (1 - hd) * tl
        : z === ZONE.leg
          ? (1 - hd) * (1 - tl) * lg
          : (1 - hd) * (1 - tl) * (1 - lg);
  };
  const rec = (F.rec = {});
  for (const k in REC) {
    rec[k] = new REC[k](C.count);
    if (k in FILL) rec[k].fill(FILL[k]);
  }
  for (let s = 0; s < C.count; s++) rec.zone[s] = F.zoneAt(I[3 * C.tri[s]], rnd(s, 9001));
  F.list = (z) => {
    const o = [];
    for (let s = 0; s < ctx.C.count; s++) if (rec.zone[s] === z) o.push(s);
    return o;
  };
  F.sync = () => {
    const c = ctx.C.count;
    for (const k in REC)
      if (rec[k].length < c) {
        const A = new REC[k](c);
        if (k in FILL) A.fill(FILL[k]);
        A.set(rec[k]);
        rec[k] = A;
      }
    return rec;
  };
  F.grow = (count, like, z) => {
    if (count <= 0) return ctx.C.count;
    const L0 = ctx.strands[0].length,
      s0 = ctx.addStrands(count, like);
    if (z !== ZONE.head) ctx.strands[0].length = L0;
    F.sync();
    for (let i = 0; i < count; i++) {
      rec.zone[s0 + i] = z;
      if (ctx.C.groom?.on) ctx.C.groom.on[s0 + i] = 0;
    }
    return s0;
  };
  F.take = (s) => {
    ctx.own[s] = 1;
    rec.on[s] = 1;
    const G = ctx.C.groom;
    if (G?.on) G.on[s] = 0;
  };
  F.at = (A, s, c = 0, k = 1) => {
    const C = ctx.C,
      t = 3 * C.tri[s],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1],
      I = ctx.m.index;
    return A[k * I[t] + c] * (1 - b1 - b2) + A[k * I[t + 1] + c] * b1 + A[k * I[t + 2] + c] * b2;
  };
  F.sink = (d) => {
    const { m, C, n } = ctx,
      D = new Float32Array(3 * n);
    for (let v = 0; v < n; v++)
      if (d[v])
        for (let j = 0; j < 3; j++) {
          D[3 * v + j] = -m.nrm[3 * v + j] * d[v];
          m.pos[3 * v + j] += D[3 * v + j];
        }
    for (let s = 0; s < C.count; s++) {
      const t = 3 * C.tri[s],
        I = m.index;
      if (!d[I[t]] && !d[I[t + 1]] && !d[I[t + 2]]) continue;
      const dx = F.at(D, s, 0, 3),
        dy = F.at(D, s, 1, 3),
        dz = F.at(D, s, 2, 3);
      for (let i = 3 * K * s, e = i + 3 * K; i < e; i += 3) {
        C.pos[i] += dx;
        C.pos[i + 1] += dy;
        C.pos[i + 2] += dz;
      }
    }
    const kc = ctx.keep.carried;
    if (kc) for (let i = 0; i < 3 * n; i++) kc[i] += D[i];
    else {
      const kc2 = (ctx.keep.carried = ctx.base.pos.slice());
      ctx.keep.carriedN = ctx.base.nrm.slice();
      for (let i = 0; i < 3 * n; i++) kc2[i] += D[i];
    }
    F.sunk ||= new Float32Array(n);
    for (let v = 0; v < n; v++) F.sunk[v] += d[v];
  };
  ctx.fx.fur = { coat };
  return F;
}
