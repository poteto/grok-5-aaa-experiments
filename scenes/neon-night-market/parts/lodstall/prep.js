import { GW, octDec, octEnc } from './scene.js';

export const SW = 20;
export const TW = 12;
export const NMAX = 16;
export const GRW = 24;
const CAP = 0.05;

class Grow {
  constructor(T, n = 1024) {
    this.T = T;
    this.a = new T(n);
    this.n = 0;
  }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new this.T(Math.max(this.a.length * 2, this.n + k));
      b.set(this.a);
      this.a = b;
    }
  }
  push(v) {
    this.need(1);
    this.a[this.n++] = v;
  }
  out() {
    return this.a.subarray(0, this.n);
  }
}

class PairMap {
  constructor(n = 1024) {
    let c = 1024;
    while (c < n * 2) c *= 2;
    this.init(c);
  }
  init(c) {
    this.m = c - 1;
    this.A = new Int32Array(c);
    this.B = new Int32Array(c);
    this.V = new Int32Array(c).fill(-1);
    this.n = 0;
  }
  slot(a, b) {
    let i = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b);
    i = (i ^ (i >>> 15)) & this.m;
    while (this.V[i] >= 0 && (this.A[i] !== a || this.B[i] !== b)) i = (i + 1) & this.m;
    return i;
  }
  get(a, b) {
    return this.V[this.slot(a, b)];
  }
  set(a, b, v) {
    if (this.n * 2 > this.m) {
      const { A, B, V } = this;
      this.init((this.m + 1) * 2);
      for (let i = 0; i < V.length; i++) if (V[i] >= 0) this.set(A[i], B[i], V[i]);
    }
    const i = this.slot(a, b);
    if (this.V[i] < 0) {
      this.A[i] = a;
      this.B[i] = b;
      this.n++;
    }
    this.V[i] = v;
  }
}
const hyp = Math.hypot;

const mix8 = (a, b) => {
  let r = 0;
  for (let s = 0; s < 32; s += 8) r |= ((((a >>> s) & 255) + ((b >>> s) & 255) + 1) >> 1) << s;
  return r >>> 0;
};
const dec9 = (v, o) => {
  const e = 2 ** ((v >>> 27) - 24);
  o[0] = (v & 511) * e;
  o[1] = ((v >>> 9) & 511) * e;
  o[2] = ((v >>> 18) & 511) * e;
  return o;
};
function enc9(r, g, b) {
  const m = Math.max(r, g, b);
  if (m < 1e-8) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(m))) + 16,
    d = 2 ** (e - 24);
  if (Math.floor(m / d + 0.5) === 512) {
    d *= 2;
    e++;
  }
  return (Math.floor(r / d + 0.5) | (Math.floor(g / d + 0.5) << 9) | (Math.floor(b / d + 0.5) << 18) | (e << 27)) >>> 0;
}

export function prepare(D, groups, side, nside, o = {}) {
  const { U, F, I } = D;
  let nb = 0;
  for (const g of groups) nb += g.tris.length;
  let capV = Math.max(1024, nb);
  let V = new Uint32Array(capV * SW),
    VF = new Float32Array(V.buffer),
    weld = new Int32Array(capV),
    nv = 0;
  const growV = () => {
    capV *= 2;
    const V2 = new Uint32Array(capV * SW);
    V2.set(V);
    V = V2;
    VF = new Float32Array(V.buffer);
    const w2 = new Int32Array(capV);
    w2.set(weld);
    weld = w2;
  };
  let capW = capV,
    WP = new Float32Array(capW * 3),
    nw = 0;
  const tol = o.weld || 0.00015;
  const newW = (x, y, z) => {
    if (nw === capW) {
      capW *= 2;
      const b = new Float32Array(capW * 3);
      b.set(WP);
      WP = b;
    }
    WP[nw * 3] = x;
    WP[nw * 3 + 1] = y;
    WP[nw * 3 + 2] = z;
    return nw++;
  };
  const wmap = new PairMap(capV),
    wnext = new Int32Array(capV * 2 + 1024).fill(-1),
    wdom = new Int32Array(capV * 2 + 1024);
  let wN = wnext,
    wD = wdom;
  const linkW = (w, dom) => {
    if (w >= wN.length) {
      const a = new Int32Array(wN.length * 2).fill(-1),
        b = new Int32Array(wN.length * 2);
      a.set(wN);
      b.set(wD);
      wN = a;
      wD = b;
    }
    wD[w] = dom;
    return w;
  };
  const tl = tol * 1.01;
  const weldOf = (x, y, z, dom) => {
    const kx = Math.round(x / tol) + 32768,
      ky = Math.round(y / tol) + 8192,
      kz = Math.round(z / tol) + 49152;
    const lo = (kz & 131071) * 1024 + (ky & 1023),
      hi = (kx ^ Math.imul(dom, 0x2545f491)) | 0;
    let L = wmap.get(hi, lo);
    if (L < 0) {
      const w = linkW(newW(x, y, z), dom);
      wmap.set(hi, lo, w);
      wK(w, kx);
      return w;
    }
    for (;;) {
      if (wD[L] === dom && wX[L] === kx && Math.abs(WP[L * 3 + 1] - y) <= tl && Math.abs(WP[L * 3 + 2] - z) <= tl)
        return L;
      const n = wN[L];
      if (n < 0) break;
      L = n;
    }
    const w = linkW(newW(x, y, z), dom);
    wN[L] = w;
    wK(w, kx);
    return w;
  };
  let wX = new Float64Array(wN.length);
  const wK = (w, kx) => {
    if (w >= wX.length) {
      const a = new Float64Array(wN.length);
      a.set(wX);
      wX = a;
    }
    wX[w] = kx;
  };
  const vmap = new PairMap(capV);
  const srcV = (v, dom, g) => {
    let s = vmap.get(v, dom);
    if (s >= 0) return s;
    if (nv === capV) growV();
    s = nv++;
    const o2 = s * SW,
      i = v * GW;
    for (let k = 0; k < GW; k++) V[o2 + k] = U[i + k];
    V[o2 + 15] = v;
    if (g.uvOf) {
      const q = g.uvOf(F[i], F[i + 1], F[i + 2], v);
      VF[o2 + 4] = q[0];
      VF[o2 + 5] = q[1];
    }
    if (side && v < nside) {
      V[o2 + 16] = side[v * 2];
      V[o2 + 17] = side[v * 2 + 1];
    }
    const w = weldOf(F[i], F[i + 1], F[i + 2], dom);
    weld[s] = w;
    VF[o2] = WP[w * 3];
    VF[o2 + 1] = WP[w * 3 + 1];
    VF[o2 + 2] = WP[w * 3 + 2];
    vmap.set(v, dom, s);
    return s;
  };
  const base = new Int32Array(nb),
    bGroup = new Int32Array(nb),
    bCl = new Int32Array(nb);
  const clusters = [];
  let bi = 0;
  let T = new Int32Array(Math.max(1024, nb * 2) * 4),
    nt = 0;
  const pushT = (a, b, c, p) => {
    if ((nt + 1) * 4 > T.length) {
      const t2 = new Int32Array(T.length * 2);
      t2.set(T);
      T = t2;
    }
    T[nt * 4] = a;
    T[nt * 4 + 1] = b;
    T[nt * 4 + 2] = c;
    T[nt * 4 + 3] = p;
    nt++;
  };
  const doms = new Map();
  groups.forEach((g, gi) => {
    g.edge ||= 0.0015;
    g.amp ??= 0.003;
    g.err ??= 0.35;
    g.cell ||= 0.12;
    g.fade ??= 0.01;
    g.smooth ??= 0;
    g.shadow ??= 1;
    g.bump ??= 1;
    g.reach ??= 8;
    const dk = g.domain ?? g.part + ':' + (g.weldKey ?? (g.whole ? gi : 'all'));
    let dom = doms.get(dk);
    if (dom === undefined) doms.set(dk, (dom = doms.size));
    g.dom = dom;
    g.lo = [1e9, 1e9, 1e9];
    g.hi = [-1e9, -1e9, -1e9];
    g.area = 0;
    const cells = new Map();
    for (const t of g.tris) {
      const a = I[t * 3],
        b = I[t * 3 + 1],
        c = I[t * 3 + 2];
      const sa = srcV(a, dom, g),
        sb = srcV(b, dom, g),
        sc = srcV(c, dom, g);
      if (weld[sa] === weld[sb] || weld[sb] === weld[sc] || weld[sa] === weld[sc]) continue;
      let key = 0;
      if (!g.whole) {
        const x = (VF[sa * SW] + VF[sb * SW] + VF[sc * SW]) / 3,
          y = (VF[sa * SW + 1] + VF[sb * SW + 1] + VF[sc * SW + 1]) / 3,
          z = (VF[sa * SW + 2] + VF[sb * SW + 2] + VF[sc * SW + 2]) / 3;
        key =
          (Math.floor(x / g.cell) + 512) * 1048576 +
          (Math.floor(y / g.cell) + 512) * 1024 +
          (Math.floor(z / g.cell) + 512);
      }
      let cl = cells.get(key);
      if (cl === undefined) {
        cl = clusters.length;
        cells.set(key, cl);
        clusters.push({ g: gi, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], nb: 0, area: 0, kind: g.chunkKind || 0 });
      }
      const C = clusters[cl];
      C.nb++;
      const cl0 = C.lo,
        ch0 = C.hi,
        gl0 = g.lo,
        gh0 = g.hi;
      for (let j = 0; j < 3; j++) {
        const s = (j === 0 ? sa : j === 1 ? sb : sc) * SW;
        for (let k = 0; k < 3; k++) {
          const x = VF[s + k];
          if (x < cl0[k]) cl0[k] = x;
          if (x > ch0[k]) ch0[k] = x;
          if (x < gl0[k]) gl0[k] = x;
          if (x > gh0[k]) gh0[k] = x;
        }
      }
      base[bi] = t;
      bGroup[bi] = gi;
      bCl[bi] = cl;
      pushT(sa, sb, sc, bi);
      bi++;
    }
  });
  nb = bi;
  const elen = (a, b) => hyp(WP[a * 3] - WP[b * 3], WP[a * 3 + 1] - WP[b * 3 + 1], WP[a * 3 + 2] - WP[b * 3 + 2]);
  const n0 = [0, 0, 0],
    n1 = [0, 0, 0];
  const FN = new Float32Array(nb * 4);
  for (let t = 0; t < nt; t++) {
    const a = weld[T[t * 4]] * 3,
      b = weld[T[t * 4 + 1]] * 3,
      c = weld[T[t * 4 + 2]] * 3;
    const ux = WP[b] - WP[a],
      uy = WP[b + 1] - WP[a + 1],
      uz = WP[b + 2] - WP[a + 2],
      vx = WP[c] - WP[a],
      vy = WP[c + 1] - WP[a + 1],
      vz = WP[c + 2] - WP[a + 2];
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = hyp(x, y, z) || 1e-12;
    x /= l;
    y /= l;
    z /= l;
    octDec(V[T[t * 4] * SW + 3], n0);
    if (x * n0[0] + y * n0[1] + z * n0[2] < 0) {
      x = -x;
      y = -y;
      z = -z;
    }
    FN[t * 4] = x;
    FN[t * 4 + 1] = y;
    FN[t * 4 + 2] = z;
    FN[t * 4 + 3] = l / 2;
    clusters[bCl[t]].area += l / 2;
    groups[bGroup[t]].area += l / 2;
  }
  const E0 = new PairMap(nt * 2);
  const E1 = new Int32Array(nt * 3).fill(-1);
  for (let h = 0; h < nt * 3; h++) {
    const t = (h / 3) | 0,
      k = h % 3,
      a = weld[T[t * 4 + k]],
      b = weld[T[t * 4 + ((k + 1) % 3)]],
      lo = a < b ? a : b,
      hi = a < b ? b : a;
    const f = E0.get(lo, hi);
    if (f < 0) E0.set(lo, hi, h);
    else if (E1[f] < 0) {
      E1[f] = h;
      E1[h] = f;
    }
  }
  const HF = new Uint8Array(nt * 3);
  const same = (s, r) =>
    s === r || (Math.abs(VF[s * SW + 4] - VF[r * SW + 4]) < 1e-3 && Math.abs(VF[s * SW + 5] - VF[r * SW + 5]) < 1e-3);
  for (let h = 0; h < nt * 3; h++) {
    const t = (h / 3) | 0,
      k = h % 3,
      h2 = E1[h];
    if (h2 < 0) {
      HF[h] = 1;
      continue;
    }
    const t2 = (h2 / 3) | 0,
      k2 = h2 % 3,
      g = groups[bGroup[t]];
    let f = 0;
    const d = FN[t * 4] * FN[t2 * 4] + FN[t * 4 + 1] * FN[t2 * 4 + 1] + FN[t * 4 + 2] * FN[t2 * 4 + 2];
    const sa = T[t * 4 + k],
      sb = T[t * 4 + ((k + 1) % 3)];
    let ra = T[t2 * 4 + k2],
      rb = T[t2 * 4 + ((k2 + 1) % 3)];
    if (weld[ra] !== weld[sa]) {
      const q = ra;
      ra = rb;
      rb = q;
    }
    if (d < (g.crease ?? 0.75)) {
      const o2 = weld[T[t2 * 4 + ((k2 + 2) % 3)]] * 3,
        p = weld[sa] * 3;
      const s =
        (WP[o2] - WP[p]) * FN[t * 4] +
        (WP[o2 + 1] - WP[p + 1]) * FN[t * 4 + 1] +
        (WP[o2 + 2] - WP[p + 2]) * FN[t * 4 + 2];
      f |= 2 | (s < 0 ? 8 : 16);
    }
    if (!same(sa, ra) || !same(sb, rb)) f |= 4;
    if (bGroup[t] !== bGroup[t2] && (groups[bGroup[t2]].part !== g.part || groups[bGroup[t2]].kind !== g.kind)) f |= 4;
    HF[h] = f;
  }
  const WN = new Float32Array(nw * 3);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const s = T[t * 4 + k],
        w = weld[s] * 3,
        a = FN[t * 4 + 3] + 1e-9;
      octDec(V[s * SW + 3], n0);
      WN[w] += n0[0] * a;
      WN[w + 1] += n0[1] * a;
      WN[w + 2] += n0[2] * a;
    }
  for (let w = 0; w < nw; w++) {
    const l = hyp(WN[w * 3], WN[w * 3 + 1], WN[w * 3 + 2]) || 1;
    WN[w * 3] /= l;
    WN[w * 3 + 1] /= l;
    WN[w * 3 + 2] /= l;
  }
  const WD = new Float32Array(nw * 3).fill(CAP),
    WC = new Float32Array(nw);
  const adjS = new Int32Array(nw + 1);
  for (let h = 0; h < nt * 3; h++) adjS[weld[T[((h / 3) | 0) * 4 + (h % 3)]] + 1] += 2;
  for (let w = 0; w < nw; w++) adjS[w + 1] += adjS[w];
  const adj = new Int32Array(adjS[nw]),
    adjL = new Float64Array(adjS[nw]),
    fillp = adjS.slice(0, nw);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = weld[T[t * 4 + k]],
        b = weld[T[t * 4 + ((k + 1) % 3)]],
        l = elen(a, b);
      adjL[fillp[a]] = l;
      adj[fillp[a]++] = b;
      adjL[fillp[b]] = l;
      adj[fillp[b]++] = a;
      const f = HF[t * 3 + k];
      if (!f) continue;
      for (let j = 0; j < 2; j++) {
        const w = j ? b : a;
        if (f & 3) WD[w * 3] = 0;
        if (f & 4) WD[w * 3 + 1] = 0;
        if (f & 1) WD[w * 3 + 2] = 0;
        if (f & 8) WC[w] += 1;
        if (f & 16) WC[w] -= 1;
      }
    }
  for (let w = 0; w < nw; w++) WC[w] = Math.sign(WC[w]);
  for (let ch = 0; ch < 3; ch++) {
    let Q = [];
    for (let w = 0; w < nw; w++) if (WD[w * 3 + ch] === 0) Q.push(w);
    for (let it = 0; it < 12 && Q.length; it++) {
      const N = [];
      for (const w of Q) {
        const d0 = WD[w * 3 + ch];
        for (let j = adjS[w]; j < adjS[w + 1]; j++) {
          const u = adj[j],
            d = d0 + adjL[j];
          if (d < WD[u * 3 + ch] - 1e-5) {
            WD[u * 3 + ch] = d;
            if (ch === 0 && WD[u * 3] > 0) WC[u] = WC[w];
            N.push(u);
          }
        }
      }
      Q = N;
    }
  }
  const OT = T.slice(0, nt * 4);
  let DN = new Float32Array(nw * 3 * 2);
  DN.set(WN);
  const ca = [0, 0, 0],
    cb = [0, 0, 0];
  const midW = new PairMap(4096),
    midV = new PairMap(4096);
  const mid = (s, r) => {
    const va = s < r ? s : r,
      vb = s < r ? r : s;
    let m = midV.get(va, vb);
    if (m >= 0) return m;
    const wa = weld[s],
      wb = weld[r],
      ka = wa < wb ? wa : wb,
      kb = wa < wb ? wb : wa;
    let w = midW.get(ka, kb);
    if (w < 0) {
      w = newW(
        (WP[wa * 3] + WP[wb * 3]) / 2,
        (WP[wa * 3 + 1] + WP[wb * 3 + 1]) / 2,
        (WP[wa * 3 + 2] + WP[wb * 3 + 2]) / 2,
      );
      midW.set(ka, kb, w);
      if (w * 3 + 3 > DN.length) {
        const b = new Float32Array(DN.length * 2);
        b.set(DN);
        DN = b;
      }
      let x = DN[wa * 3] + DN[wb * 3],
        y = DN[wa * 3 + 1] + DN[wb * 3 + 1],
        z = DN[wa * 3 + 2] + DN[wb * 3 + 2];
      const l = hyp(x, y, z) || 1;
      DN[w * 3] = x / l;
      DN[w * 3 + 1] = y / l;
      DN[w * 3 + 2] = z / l;
    }
    if (nv === capV) growV();
    m = nv++;
    const A = s * SW,
      B = r * SW,
      O = m * SW;
    weld[m] = w;
    VF[O] = WP[w * 3];
    VF[O + 1] = WP[w * 3 + 1];
    VF[O + 2] = WP[w * 3 + 2];
    octDec(V[A + 3], n0);
    octDec(V[B + 3], n1);
    V[O + 3] = octEnc(n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]);
    VF[O + 4] = (VF[A + 4] + VF[B + 4]) / 2;
    VF[O + 5] = (VF[A + 5] + VF[B + 5]) / 2;
    V[O + 6] = ((mix8(V[A + 6], V[B + 6]) & 0xffffff) | (V[A + 6] & 0xff000000)) >>> 0;
    V[O + 7] = mix8(V[A + 7], V[B + 7]);
    V[O + 8] = ((mix8(V[A + 8], V[B + 8]) & 0xff00ffff) | (V[A + 8] & 0xff0000)) >>> 0;
    V[O + 9] = V[A + 9];
    dec9(V[A + 10], ca);
    dec9(V[B + 10], cb);
    V[O + 10] = enc9((ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, (ca[2] + cb[2]) / 2);
    V[O + 11] = ((mix8(V[A + 11], V[B + 11]) & 0xffff0000) | (V[A + 11] & 0xffff)) >>> 0;
    V[O + 12] = mix8(V[A + 12], V[B + 12]);
    V[O + 13] = V[A + 13];
    V[O + 15] = V[A + 15];
    V[O + 16] = mix8(V[A + 16], V[B + 16]);
    V[O + 17] = mix8(V[A + 17], V[B + 17]);
    midV.set(va, vb, m);
    return m;
  };
  const limit = groups.map((g) => g.edge * (g.nmax || NMAX) * 0.95);
  const maxT = o.maxSource || 600000;
  for (let pass = 0; pass < 8 && nt < maxT; pass++) {
    const cut = new PairMap(4096),
      hot = new Uint8Array(nw);
    for (let t = 0; t < nt; t++) {
      const L = limit[bGroup[T[t * 4 + 3]]],
        L2 = L * L;
      for (let k = 0; k < 3; k++) {
        const a = weld[T[t * 4 + k]],
          b = weld[T[t * 4 + ((k + 1) % 3)]],
          dx = WP[a * 3] - WP[b * 3],
          dy = WP[a * 3 + 1] - WP[b * 3 + 1],
          dz = WP[a * 3 + 2] - WP[b * 3 + 2];
        if (dx * dx + dy * dy + dz * dz > L2 * 0.999 && elen(a, b) > L) {
          cut.set(a < b ? a : b, a < b ? b : a, 1);
          hot[a] = hot[b] = 1;
        }
      }
    }
    if (!cut.n) break;
    const old = T.slice(0, nt * 4),
      on = nt;
    nt = 0;
    const v = [0, 0, 0],
      m = [0, 0, 0];
    for (let t = 0; t < on; t++) {
      v[0] = old[t * 4];
      v[1] = old[t * 4 + 1];
      v[2] = old[t * 4 + 2];
      const p = old[t * 4 + 3];
      const wa = weld[v[0]],
        wb = weld[v[1]],
        wc = weld[v[2]];
      if (hot[wa] + hot[wb] + hot[wc] < 2) {
        pushT(v[0], v[1], v[2], p);
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const s = v[k],
          r = v[(k + 1) % 3],
          a = weld[s],
          b = weld[r];
        m[k] = cut.get(a < b ? a : b, a < b ? b : a) > 0 ? mid(s, r) : -1;
      }
      const c = (m[0] >= 0) + (m[1] >= 0) + (m[2] >= 0);
      if (!c) {
        pushT(v[0], v[1], v[2], p);
        continue;
      }
      if (c === 3) {
        pushT(v[0], m[0], m[2], p);
        pushT(m[0], v[1], m[1], p);
        pushT(m[2], m[1], v[2], p);
        pushT(m[0], m[1], m[2], p);
        continue;
      }
      const r = c === 1 ? m.findIndex((x) => x >= 0) : (m.findIndex((x) => x < 0) + 1) % 3;
      const A = v[r],
        B = v[(r + 1) % 3],
        C = v[(r + 2) % 3],
        ab = m[r],
        bc = m[(r + 1) % 3];
      if (c === 1) {
        pushT(A, ab, C, p);
        pushT(ab, B, C, p);
      } else {
        pushT(ab, B, bc, p);
        if (elen(weld[A], weld[bc]) < elen(weld[ab], weld[C])) {
          pushT(A, ab, bc, p);
          pushT(A, bc, C, p);
        } else {
          pushT(A, ab, C, p);
          pushT(ab, bc, C, p);
        }
      }
    }
  }
  const nw0 = WN.length / 3;
  const segD = (px, py, pz, a, b) => {
    const ax = WP[a * 3],
      ay = WP[a * 3 + 1],
      az = WP[a * 3 + 2],
      bx = WP[b * 3] - ax,
      by = WP[b * 3 + 1] - ay,
      bz = WP[b * 3 + 2] - az;
    const t = Math.min(
      1,
      Math.max(0, ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / (bx * bx + by * by + bz * bz || 1e-12)),
    );
    return hyp(px - ax - bx * t, py - ay - by * t, pz - az - bz * t);
  };
  const SD = new Float32Array(nv * 4).fill(-1);
  const q8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  const bary = (p, x, y, z, out) => {
    const a = weld[OT[p * 4]] * 3,
      b = weld[OT[p * 4 + 1]] * 3,
      c = weld[OT[p * 4 + 2]] * 3;
    const ux = WP[b] - WP[a],
      uy = WP[b + 1] - WP[a + 1],
      uz = WP[b + 2] - WP[a + 2],
      vx = WP[c] - WP[a],
      vy = WP[c + 1] - WP[a + 1],
      vz = WP[c + 2] - WP[a + 2],
      wx = x - WP[a],
      wy = y - WP[a + 1],
      wz = z - WP[a + 2];
    const d00 = ux * ux + uy * uy + uz * uz,
      d01 = ux * vx + uy * vy + uz * vz,
      d11 = vx * vx + vy * vy + vz * vz,
      d20 = wx * ux + wy * uy + wz * uz,
      d21 = wx * vx + wy * vy + wz * vz,
      den = d00 * d11 - d01 * d01 || 1e-20;
    out[1] = (d11 * d20 - d01 * d21) / den;
    out[2] = (d00 * d21 - d01 * d20) / den;
    out[0] = 1 - out[1] - out[2];
    return out;
  };
  const bc3 = [0, 0, 0],
    MASK = [3, 4, 1],
    w3 = [0, 0, 0];
  const distAt = (p, x, y, z, out) => {
    bary(p, x, y, z, bc3);
    const w = w3;
    w[0] = weld[OT[p * 4]];
    w[1] = weld[OT[p * 4 + 1]];
    w[2] = weld[OT[p * 4 + 2]];
    let cv = 0,
      best = CAP;
    for (let ch = 0; ch < 3; ch++) {
      let d = 0,
        any = false,
        ex = CAP;
      for (let k = 0; k < 3; k++) {
        d += bc3[k] * WD[w[k] * 3 + ch];
        const f = HF[p * 3 + k];
        if (f & MASK[ch]) {
          any = true;
          const e = segD(x, y, z, w[k], w[(k + 1) % 3]);
          if (e < ex) {
            ex = e;
            if (ch === 0) {
              best = e;
              cv = f & 8 ? 1 : f & 16 ? -1 : 0;
            }
          }
        }
      }
      out[ch] = Math.min(CAP, any ? Math.min(ex, Math.max(d, 0) + (ex > 0 ? Math.max(0, ex - d) * 0.5 : 0)) : d);
    }
    if (best >= CAP) cv = bc3[0] * WC[w[0]] + bc3[1] * WC[w[1]] + bc3[2] * WC[w[2]];
    out[3] = cv;
    return out;
  };
  const dd = [0, 0, 0, 0];
  const canon = new Int32Array(nw).fill(-1);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const s = T[t * 4 + k],
        w = weld[s];
      if (canon[w] < 0) canon[w] = s;
      if (SD[s * 4] >= 0) continue;
      if (w < nw0) {
        SD[s * 4] = WD[w * 3];
        SD[s * 4 + 1] = WD[w * 3 + 1];
        SD[s * 4 + 2] = WD[w * 3 + 2];
        SD[s * 4 + 3] = WC[w];
      } else {
        distAt(T[t * 4 + 3], WP[w * 3], WP[w * 3 + 1], WP[w * 3 + 2], dd);
        SD[s * 4] = dd[0];
        SD[s * 4 + 1] = dd[1];
        SD[s * 4 + 2] = dd[2];
        SD[s * 4 + 3] = dd[3];
      }
    }
  for (let s = 0; s < nv; s++) {
    const w = weld[s],
      c = canon[w] < 0 ? s : canon[w],
      O = s * SW;
    V[O + 14] = octEnc(DN[w * 3], DN[w * 3 + 1], DN[w * 3 + 2]);
    V[O + 18] =
      (q8(SD[c * 4] / CAP) |
        (q8(SD[c * 4 + 1] / CAP) << 8) |
        (q8(SD[c * 4 + 2] / CAP) << 16) |
        (q8(SD[c * 4 + 3] * 0.5 + 0.5) << 24)) >>>
      0;
    V[O + 19] = 0xffffffff;
  }
  const order = new Int32Array(nt),
    cStart = new Int32Array(clusters.length + 1);
  for (let t = 0; t < nt; t++) cStart[bCl[T[t * 4 + 3]] + 1]++;
  for (let c = 0; c < clusters.length; c++) cStart[c + 1] += cStart[c];
  {
    const f = cStart.slice(0, clusters.length);
    for (let t = 0; t < nt; t++) order[f[bCl[T[t * 4 + 3]]]++] = t;
  }
  const emap = new PairMap(nt * 2),
    eL = new Float32Array(nt * 3),
    eT = new Int32Array(nt * 3),
    eT2 = new Int32Array(nt * 3);
  let ne = 0;
  const tf = new Float32Array(1),
    tu = new Uint32Array(tf.buffer);
  const tri = new Uint32Array(nt * TW),
    triE = new Int32Array(nt * 3),
    triC = new Int32Array(nt),
    triD = new Float32Array(nt);
  const par = new Uint32Array(nb * 4);
  for (let p = 0; p < nb; p++) {
    par[p * 4] = OT[p * 4];
    par[p * 4 + 1] = OT[p * 4 + 1];
    par[p * 4 + 2] = OT[p * 4 + 2];
    par[p * 4 + 3] = HF[p * 3] | (HF[p * 3 + 1] << 8) | (HF[p * 3 + 2] << 16);
  }
  for (let i = 0; i < nt; i++) {
    const t = order[i],
      p = T[t * 4 + 3],
      O = i * TW;
    triC[i] = bCl[p];
    triD[i] = 1;
    {
      const g = groups[bGroup[p]];
      if (g.density) {
        const a = T[t * 4] * SW,
          b = T[t * 4 + 1] * SW,
          c = T[t * 4 + 2] * SW;
        triD[i] = Math.min(
          8,
          Math.max(
            0.5,
            g.density(
              (VF[a] + VF[b] + VF[c]) / 3,
              (VF[a + 1] + VF[b + 1] + VF[c + 1]) / 3,
              (VF[a + 2] + VF[b + 2] + VF[c + 2]) / 3,
              base[p],
            ) || 1,
          ),
        );
      }
    }
    let flip = 0;
    for (let k = 0; k < 3; k++) {
      const s = T[t * 4 + k],
        r = T[t * 4 + ((k + 1) % 3)],
        a = weld[s],
        b = weld[r];
      tri[O + k] = s;
      const lo = a < b ? a : b,
        hi = a < b ? b : a;
      let e = emap.get(lo, hi);
      if (e < 0) {
        e = ne++;
        emap.set(lo, hi, e);
        eL[e] = elen(a, b);
        eT[e] = i * 4 + k;
        eT2[e] = -1;
      } else if (eT2[e] < 0) eT2[e] = i;
      triE[i * 3 + k] = e;
      tri[O + 4 + k] = eT[e];
      if (a > b) flip |= 1 << k;
    }
    tri[O + 3] = bGroup[p];
    tri[O + 7] = flip;
    tri[O + 8] = p;
    tri[O + 9] = bCl[p];
    {
      const g = groups[bGroup[p]];
      if (g.tag) {
        tf[0] = g.tag(base[p]) || 0;
        tri[O + 11] = tu[0];
      }
    }
  }
  const seamW = new Uint8Array(nw);
  for (let s = 0; s < nv; s++) {
    const c = canon[weld[s]];
    if (c >= 0 && c !== s) seamW[weld[s]] = 1;
  }
  for (let i = 0; i < nt; i++) {
    let f = 0;
    for (let k = 0; k < 3; k++) {
      const s = tri[i * TW + k],
        r = tri[i * TW + ((k + 1) % 3)];
      if (seamW[weld[s]]) f |= 1 << k;
      const ce = tri[i * TW + 4 + k],
        ct = ce >> 2,
        ck = ce & 3;
      if (ct !== i) {
        const x = tri[ct * TW + ck],
          y = tri[ct * TW + ((ck + 1) % 3)];
        if (!((x === s && y === r) || (x === r && y === s)) || tri[ct * TW + 3] !== tri[i * TW + 3]) f |= 8 << k;
      } else {
        const o2 = eT2[triE[i * 3 + k]];
        if (o2 >= 0 && tri[o2 * TW + 3] !== tri[i * TW + 3]) f |= 8 << k;
      }
    }
    tri[i * TW + 10] = f;
  }
  {
    const own = new Int32Array(nw).fill(-1);
    for (let i = 0; i < nt; i++)
      for (let k = 0; k < 3; k++) {
        const w = weld[tri[i * TW + k]];
        if (own[w] < 0) own[w] = i * 4 + k;
      }
    for (let s = 0; s < nv; s++) V[s * SW + 19] = Math.max(0, own[weld[s]]);
  }
  const G = new Float32Array(Math.max(1, groups.length) * GRW),
    GU = new Uint32Array(G.buffer);
  groups.forEach((g, i) => {
    const O = i * GRW;
    G.set((g.g0 || [0, 0, 0, 0]).slice(0, 4), O);
    G.set((g.g1 || [0, 0, 0, 0]).slice(0, 4), O + 4);
    G.set([...g.lo, g.edge], O + 8);
    G.set([...g.hi, g.amp], O + 12);
    G.set([g.smooth, g.fade, g.shadow, g.bump], O + 16);
    GU[O + 20] = g.partIndex || 0;
    GU[O + 21] = g.kind || 0;
    GU[O + 22] = (g.map ? 1 : 0) | (g.map === 2 ? 4 : 0) | (g.noShadow ? 2 : 0) | (g.broad ? 8 : 0) | (g.flags || 0);
    G[O + 23] = g.estock || 0.004;
  });
  const bStart = new Int32Array(clusters.length + 1);
  for (let p = 0; p < nb; p++) bStart[bCl[p] + 1]++;
  for (let c = 0; c < clusters.length; c++) bStart[c + 1] += bStart[c];
  const bList = new Int32Array(nb);
  {
    const f = bStart.slice(0, clusters.length);
    for (let p = 0; p < nb; p++) bList[f[bCl[p]]++] = base[p];
  }
  return {
    V: V.subarray(0, nv * SW),
    nv,
    tri,
    nt,
    triE,
    triC,
    triD,
    par,
    G,
    groups,
    clusters,
    cStart,
    bStart,
    bList,
    nb,
    ne,
    eL: eL.subarray(0, ne),
    eT: eT.subarray(0, ne),
    eT2: eT2.subarray(0, ne),
  };
}
