import { context } from '../../modules/decorate/look/util.js';
import { headLayer, throatLayer } from '../../modules/decorate/look/head.js';
import { adjacency } from '../../modules/creature/keyed/meshutil.js';
import { smooth, normals } from './rig-fast.js';
import { g3, ss } from './v3.js';
import { install as installGrow, adopt, nearest } from './rig-grow.js';
import { checkCoat, keepCoat } from './rig-coat.js';
import { coatOf } from './furlib.js';

export const PART = { body: 0, globe: 1, lid: 2, nose: 3, lip: 4, ear: 5, caruncle: 6, extra: 7 };
export const STOCK_N = 42793;

function parts(m, X) {
  const n = X.n,
    I = m.index,
    par = new Int32Array(n),
    P = m.pos;
  for (let i = 0; i < n; i++) par[i] = i;
  const f = (a) => {
    while (par[a] !== a) a = par[a] = par[par[a]];
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const slot = new Int32Array(n).fill(-1),
    C = [];
  for (let i = 0; i < n; i++) {
    const r = (par[i] = f(i));
    let c = C[slot[r]];
    if (!c) {
      slot[r] = C.length;
      C.push((c = { r, n: 0, i0: i, i1: i, ids: 0, ear: 0, z: 0 }));
    }
    c.n++;
    c.i1 = i;
    c.ids |= 1 << (Math.round(m.mat[4 * i]) & 15);
    if (X.dom[i] >= 12 && X.dom[i] < 16) c.ear++;
    c.z += P[3 * i + 2];
  }
  let body = C[0];
  for (const c of C) if (c.n > body.n) body = c;
  const part = new Uint8Array(n),
    list = [],
    has = (c, k) => c.ids & (1 << k);
  for (const c of C) {
    c.k = c === body ? 0 : c.ear > c.n / 3 ? 5 : has(c, 3) ? 1 : has(c, 1) ? 3 : has(c, 6) ? 6 : has(c, 0) ? 2 : 4;
    list.push({ k: c.k, i0: c.i0, i1: c.i1 + 1, side: c.z >= 0 ? 1 : -1, r: c.r });
  }
  for (let i = 0; i < n; i++) part[i] = C[slot[par[i]]].k;
  return { part, list };
}

export function prepare(spec, P, api) {
  const m = spec.mesh,
    C = spec.coat,
    n = m.count,
    K = C.k;
  if (n !== STOCK_N) throw new Error('unexpected mesh ' + n);
  const X = context(spec),
    L = headLayer(X),
    T = throatLayer(X);
  const raw = m.pos.slice();
  for (let i = 0; i < 3 * n; i++) {
    m.pos[i] += L.D[i];
    if (L.dN) m.nrm[i] += L.dN[i];
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(m.nrm[3 * i], m.nrm[3 * i + 1], m.nrm[3 * i + 2]) || 1;
    for (let k = 0; k < 3; k++) m.nrm[3 * i + k] /= l;
  }
  const I = m.index,
    D = L.D,
    CP = C.pos,
    CN = C.nrm,
    S3 = 3 * K,
    LD = L.sD,
    TD = T.sD,
    LN = L.sN,
    LW = L.sW,
    CT = C.tri,
    CB = C.bary,
    CW = C.width;
  const mv = new Uint8Array(I.length / 3);
  for (let t = 0, i = 0; i < I.length; t++, i += 3)
    for (let k = 0; k < 3; k++) {
      const o = 3 * I[i + k];
      if (D[o] !== 0 || D[o + 1] !== 0 || D[o + 2] !== 0) {
        mv[t] = 1;
        break;
      }
    }
  for (let s = 0, o = 0, q = 0; s < C.count; s++, o += S3, q += 3) {
    let go = mv[CT[s]];
    if (!go)
      for (let e = o + S3 - 1; e >= o; e--)
        if (LD[e] !== 0 || TD[e] !== 0) {
          go = 1;
          break;
        }
    if (go) {
      const t = 3 * CT[s],
        A = 3 * I[t],
        B = 3 * I[t + 1],
        E = 3 * I[t + 2],
        b1 = CB[2 * s],
        b2 = CB[2 * s + 1],
        b0 = 1 - b1 - b2;
      const dx = D[A] * b0 + D[B] * b1 + D[E] * b2,
        dy = D[A + 1] * b0 + D[B + 1] * b1 + D[E + 1] * b2,
        dz = D[A + 2] * b0 + D[B + 2] * b1 + D[E + 2] * b2;
      for (let i = o; i < o + S3; i += 3) {
        CP[i] += dx + LD[i] + TD[i];
        CP[i + 1] += dy + LD[i + 1] + TD[i + 1];
        CP[i + 2] += dz + LD[i + 2] + TD[i + 2];
      }
    }
    if (LW && LW[s] !== 1) CW[s] *= LW[s];
    CN[q] += LN[q];
    CN[q + 1] += LN[q + 1];
    CN[q + 2] += LN[q + 2];
    const l = Math.hypot(CN[q], CN[q + 1], CN[q + 2]) || 1;
    CN[q] /= l;
    CN[q + 1] /= l;
    CN[q + 2] /= l;
  }
  if (spec.whiskers) {
    const W = spec.whiskers;
    for (let s = 0; s < W.count; s++) {
      const v = m.index[3 * W.tri[s]];
      for (let i = 0; i < W.k; i++) for (let k = 0; k < 3; k++) W.pos[3 * (s * W.k + i) + k] += L.D[3 * v + k];
    }
  }
  spec.eyes = spec.eyes.map((e, i) => ({
    ...e,
    open: { ...e.open },
    center: e.center.map((v, k) => v + L.eyes[i].d[k]),
  }));
  spec.marks = {
    ...spec.marks,
    nose: spec.marks.nose.map((v, k) => v + L.marks.nose[k]),
    mouth: spec.marks.mouth.map((v, k) => v + L.marks.mouth[k]),
  };
  if (spec.nose) spec.nose = { ...spec.nose, center: spec.nose.center.map((v, k) => v + L.marks.nose[k]) };
  const { part, list } = parts(m, X);
  const hw = new Float32Array(n),
    headW = X.weight(/^(head|jaw|eye|ear)/),
    neckW = X.weight(/^neck/);
  for (let i = 0; i < n; i++) hw[i] = part[i] ? 1 : Math.min(1, headW[i]);
  const strands = { 0: [], 2: [], 5: [] },
    inSet = new Uint8Array(C.count),
    lock = new Uint8Array(C.count);
  {
    const sel = new Int8Array(n).fill(-1);
    for (let v = 0; v < n; v++) {
      const k = part[v],
        x = raw[3 * v],
        y = raw[3 * v + 1],
        w = headW[v] + neckW[v];
      if (k ? strands[k] : x > 0.17 && y > 0.2 && w > 0.3) sel[v] = k;
      else if (x < 0.12 || y < 0.17 || (k ? 1 : Math.min(1, headW[v])) + neckW[v] < 0.02) sel[v] = -2;
    }
    const sv = X.sv,
      s0 = strands[0];
    for (let s = 0; s < C.count; s++) {
      const k = sel[sv[s]];
      if (k === 0) {
        s0.push(s);
        inSet[s] = 1;
      } else if (k > 0) {
        strands[k].push(s);
        inSet[s] = 1;
      } else if (k === -2) lock[s] = 1;
    }
  }
  const ctx = {
    spec,
    m,
    C,
    P,
    api,
    n,
    K,
    part,
    list,
    dom: X.dom,
    BI: X.BI,
    raw,
    headW: hw,
    neckW,
    base: {
      pos: m.pos.slice(),
      nrm: m.nrm.slice(),
      color: m.color.slice(),
      eyes: spec.eyes.map((e) => ({ ...e, open: { ...e.open } })),
      nose: { ...spec.nose },
      marks: { ...spec.marks },
    },
    strands,
    own: new Uint8Array(C.count),
    w: new Float32Array(n),
    A: null,
    fx: { info: {} },
    adj: null,
    n0: n,
    nc0: C.count,
    shapes: [],
  };
  ctx.range = (k, side = 0) => ctx.list.filter((l) => l.k === k && (!side || l.side === side));
  ctx.verts = (k, side = 0) => {
    const o = [];
    for (const l of ctx.range(k, side)) for (let i = l.i0; i < l.i1; i++) o.push(i);
    return o;
  };
  ctx.getAdj = () => (ctx.adj ||= adjacency(ctx.n, m.index));
  ctx.smooth = (A, c, it, lam = 0.5, w = null) => smooth(A, c, ctx.getAdj(), it, lam, w);
  ctx.nearest = (p, k = 0, side = 0) => nearest(ctx, p, k, side);
  ctx.len = (s) => strandLen(ctx.C, s);
  ctx.carry = (o) => carryStrands(ctx, o);
  const free = !!coatOf(ctx.P) && !ctx.P.fur?.off;
  const coat = {};
  for (const k in C)
    if (
      ArrayBuffer.isView(C[k]) &&
      C[k].length % C.count === 0 &&
      (!free || k === 'tri' || k === 'bary' || k === 'width')
    )
      coat[k] = C[k].slice();
  const keep = (ctx.keep = {
    tri: coat.tri,
    bary: coat.bary,
    len: X.len,
    width: coat.width,
    carried: null,
    boneIdx: m.boneIdx.slice(),
    boneW: m.boneW.slice(),
    index: m.index.slice(),
    whisk: spec.whiskers ? spec.whiskers.pos.slice() : null,
  });
  keep.inSet = inSet;
  keep.coat = coat;
  keep.lock = lock;
  for (const k of [0, 2, 5]) for (const s of strands[k]) keep.len[s] = strandLen(C, s);
  if (C.groom?.len) keep.groom = { len: C.groom.len.slice(), width: C.groom.width?.slice() };
  installGrow(ctx);
  return ctx;
}

export function strandLen(C, s) {
  const K = C.k,
    P = C.pos;
  let L = 0;
  for (let i = 1, o = 3 * K * s + 3; i < K; i++, o += 3)
    L += Math.hypot(P[o] - P[o - 3], P[o + 1] - P[o - 2], P[o + 2] - P[o - 1]);
  return L;
}

export function renorm(ctx, mask) {
  const { m, n, base } = ctx;
  let M = null;
  if (mask) {
    M = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (mask(i)) M[i] = 1;
  }
  const G0 = normals(base.pos, m.index, M),
    G1 = normals(m.pos, m.index, M),
    B = base.nrm,
    N = m.nrm;
  for (let i = 0; i < n; i++) {
    if (M && !M[i]) continue;
    const o = 3 * i;
    const sg = G0[o] * B[o] + G0[o + 1] * B[o + 1] + G0[o + 2] * B[o + 2] < 0 ? -1 : 1;
    N[o] = sg * G1[o];
    N[o + 1] = sg * G1[o + 1];
    N[o + 2] = sg * G1[o + 2];
  }
}
export function interp(ctx, A, s, c = 3) {
  const C = ctx.C,
    I = ctx.m.index,
    t = 3 * C.tri[s],
    b1 = C.bary[2 * s],
    b2 = C.bary[2 * s + 1],
    b0 = 1 - b1 - b2,
    i = c * I[t],
    j = c * I[t + 1],
    l = c * I[t + 2];
  if (c === 3)
    return [
      A[i] * b0 + A[j] * b1 + A[l] * b2,
      A[i + 1] * b0 + A[j + 1] * b1 + A[l + 1] * b2,
      A[i + 2] * b0 + A[j + 2] * b1 + A[l + 2] * b2,
    ];
  if (c === 1) return [A[i] * b0 + A[j] * b1 + A[l] * b2];
  const o = [];
  for (let k = 0; k < c; k++) o.push(A[i + k] * b0 + A[j + k] * b1 + A[l + k] * b2);
  return o;
}

export function moved(ctx) {
  const { m, n, base } = ctx,
    D = new Float32Array(3 * n);
  for (let i = 0; i < 3 * n; i++) D[i] = m.pos[i] - base.pos[i];
  return D;
}

export function neckFill(ctx) {
  const F = ctx.neckFill;
  return F && ArrayBuffer.isView(F) && F.length >= 3 * ctx.n0 ? F : null;
}

export function field(ctx, D = moved(ctx), cell = 0.012) {
  const P = ctx.base.pos,
    n = ctx.n0,
    G = new Map(),
    key = (i, j, k) => (i + 256) * 262144 + (j + 256) * 512 + k + 256;
  for (let v = 0; v < n; v++) {
    if (ctx.part[v] || P[3 * v] < 0.1) continue;
    const x = P[3 * v] / cell,
      y = P[3 * v + 1] / cell,
      z = P[3 * v + 2] / cell,
      i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      a = x - i,
      b = y - j,
      c = z - k;
    for (let q = 0; q < 8; q++) {
      const w = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c);
      if (w < 1e-3) continue;
      const id = key(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1));
      let e = G.get(id);
      if (!e) G.set(id, (e = [0, 0, 0, 0]));
      e[0] += w * D[3 * v];
      e[1] += w * D[3 * v + 1];
      e[2] += w * D[3 * v + 2];
      e[3] += w;
    }
  }
  return (x, y, z, out = [0, 0, 0]) => {
    x /= cell;
    y /= cell;
    z /= cell;
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      a = x - i,
      b = y - j,
      c = z - k;
    let sx = 0,
      sy = 0,
      sz = 0,
      sw = 0;
    for (let q = 0; q < 8; q++) {
      const e = G.get(key(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1)));
      if (!e) continue;
      const w = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c) * Math.min(1, e[3]);
      sx += (w * e[0]) / e[3];
      sy += (w * e[1]) / e[3];
      sz += (w * e[2]) / e[3];
      sw += w;
    }
    if (sw < 1e-4) return null;
    out[0] = sx / sw;
    out[1] = sy / sw;
    out[2] = sz / sw;
    return out;
  };
}

export function carryStrands(ctx, o = {}) {
  adopt(ctx);
  const { m, C, K, base, own, n, keep } = ctx,
    I = m.index,
    P = m.pos,
    CP = C.pos,
    S3 = 3 * K;
  const R = { turn: 0.6, fill: 0, ...(ctx.P?.rig || {}), ...o };
  const prev = keep.carried || base.pos,
    prevN = keep.carriedN || base.nrm;
  const D = new Float32Array(3 * n),
    hot = new Uint8Array(n);
  let any = false;
  for (let v = 0; v < n; v++) {
    const i = 3 * v;
    if (i + 2 >= prev.length) continue;
    D[i] = P[i] - prev[i];
    D[i + 1] = P[i + 1] - prev[i + 1];
    D[i + 2] = P[i + 2] - prev[i + 2];
    if (D[i] || D[i + 1] || D[i + 2]) {
      hot[v] = 1;
      any = true;
    }
  }
  keep.carried = P.slice();
  keep.carriedN = m.nrm.slice();
  if (!any) return 0;
  const N0 = prevN,
    N1 = m.nrm,
    depth = R.fill > 0 && ctx.A?.depth?.length >= n ? ctx.A.depth : null;
  let count = 0;
  const hotT = new Uint8Array(I.length / 3);
  for (let t = 0, i = 0; i < I.length; t++, i += 3) hotT[t] = hot[I[i]] | hot[I[i + 1]] | hot[I[i + 2]];
  const CT = C.tri,
    lim = Math.min(C.count, ctx.nc0);
  for (let s = 0; s < lim; s++) {
    if (!hotT[CT[s]] || own[s]) continue;
    const t = 3 * CT[s],
      a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1],
      b0 = 1 - b1 - b2,
      A = 3 * a,
      B = 3 * b,
      E = 3 * c;
    const at = (X, k) => X[A + k] * b0 + X[B + k] * b1 + X[E + k] * b2;
    const dx = at(D, 0),
      dy = at(D, 1),
      dz = at(D, 2),
      r = S3 * s;
    count++;
    let ux = at(N0, 0),
      uy = at(N0, 1),
      uz = at(N0, 2),
      vx = at(N1, 0),
      vy = at(N1, 1),
      vz = at(N1, 2);
    let l = Math.hypot(ux, uy, uz) || 1;
    ux /= l;
    uy /= l;
    uz /= l;
    l = Math.hypot(vx, vy, vz) || 1;
    vx /= l;
    vy /= l;
    vz /= l;
    let kx = uy * vz - uz * vy,
      ky = uz * vx - ux * vz,
      kz = ux * vy - uy * vx;
    const sn = Math.hypot(kx, ky, kz),
      cs = ux * vx + uy * vy + uz * vz;
    const ang = sn > 1e-5 ? Math.min(1.2, Math.atan2(sn, cs)) * R.turn : 0;
    const x0 = CP[r],
      y0 = CP[r + 1],
      z0 = CP[r + 2];
    let grow = 1;
    if (depth && !ctx.part[a]) {
      const want = depth[a] * b0 + depth[b] * b1 + depth[c] * b2,
        e = r + S3 - 3;
      const h = (CP[e] - x0) * ux + (CP[e + 1] - y0) * uy + (CP[e + 2] - z0) * uz;
      if (want > 0 && h > 2e-4) {
        const L0 = strandLen(C, s);
        grow = 1 + (Math.min(4, Math.max(0.5, want / Math.max(h, 0.15 * L0))) - 1) * R.fill;
      }
    }
    if (ang > 1e-4 || grow !== 1) {
      if (sn > 1e-5) {
        kx /= sn;
        ky /= sn;
        kz /= sn;
      }
      const co = Math.cos(ang),
        si = Math.sin(ang),
        ic = 1 - co;
      for (let i = r + 3; i < r + S3; i += 3) {
        const x = (CP[i] - x0) * grow,
          y = (CP[i + 1] - y0) * grow,
          z = (CP[i + 2] - z0) * grow,
          d = (kx * x + ky * y + kz * z) * ic;
        CP[i] = x0 + x * co + (ky * z - kz * y) * si + kx * d;
        CP[i + 1] = y0 + y * co + (kz * x - kx * z) * si + ky * d;
        CP[i + 2] = z0 + z * co + (kx * y - ky * x) * si + kz * d;
      }
    }
    for (let i = r; i < r + S3; i += 3) {
      CP[i] += dx;
      CP[i + 1] += dy;
      CP[i + 2] += dz;
    }
    const q = 3 * s,
      nx = C.nrm[q] + vx - ux,
      ny = C.nrm[q + 1] + vy - uy,
      nz = C.nrm[q + 2] + vz - uz;
    l = Math.hypot(nx, ny, nz);
    if (l > 1e-6) {
      C.nrm[q] = nx / l;
      C.nrm[q + 1] = ny / l;
      C.nrm[q + 2] = nz / l;
    } else {
      C.nrm[q] = vx;
      C.nrm[q + 1] = vy;
      C.nrm[q + 2] = vz;
    }
  }
  return count;
}

function carryWhiskers(ctx, D) {
  const W = ctx.spec.whiskers,
    W0 = ctx.keep.whisk;
  if (!W || !W0 || ctx.ownWhiskers || W.pos.length !== W0.length) return 0;
  let F = null,
    cnt = 0;
  const S3 = 3 * W.k;
  for (let s = 0; s < W.count; s++) {
    const r = S3 * s;
    let same = true;
    for (let i = r; i < r + S3; i++)
      if (W.pos[i] !== W0[i]) {
        same = false;
        break;
      }
    if (!same) continue;
    F ||= field(ctx, D, 0.01);
    let d = F(W.pos[r], W.pos[r + 1], W.pos[r + 2]);
    if (!d && ctx.keep.sinkD && W.pos[r] < 0.2) {
      const v = 3 * ctx.m.index[3 * W.tri[s]];
      if (v + 2 < ctx.keep.sinkD.length) d = [ctx.keep.sinkD[v], ctx.keep.sinkD[v + 1], ctx.keep.sinkD[v + 2]];
    }
    if (!d || !(d[0] || d[1] || d[2])) continue;
    for (let i = r; i < r + S3; i += 3) {
      W.pos[i] += d[0];
      W.pos[i + 1] += d[1];
      W.pos[i + 2] += d[2];
    }
    cnt++;
  }
  return cnt;
}

export function guardBody(ctx) {
  const { C, keep, m, n0, nc0, raw, headW, neckW } = ctx,
    I = keep.index;
  const lock = (keep.lock ||= (() => {
    const L = new Uint8Array(nc0);
    for (let s = 0; s < nc0; s++) {
      if (keep.inSet[s]) continue;
      const v = I[3 * keep.tri[s]];
      if (v < n0 && (raw[3 * v] < 0.12 || raw[3 * v + 1] < 0.17 || headW[v] + neckW[v] < 0.02)) L[s] = 1;
    }
    return L;
  })());
  const runs = (keep.runs ||= (() => {
    const r = [];
    for (let s = 0; s < nc0; s++) {
      if (!lock[s]) continue;
      const a = s;
      while (s + 1 < nc0 && lock[s + 1]) s++;
      r.push(a, s + 1);
    }
    return Int32Array.from(r);
  })());
  const words = (A) =>
    A.BYTES_PER_ELEMENT === 4 && !(A.byteOffset & 3) ? new Int32Array(A.buffer, A.byteOffset, A.length) : A;
  let hit = null,
    cnt = 0;
  for (const k in keep.coat) {
    const A = keep.coat[k],
      B = C[k];
    if (!B || B.length < A.length) continue;
    const c = A.length / nc0;
    const same = A.constructor === B.constructor,
      X = same ? words(A) : A,
      Y = same ? words(B) : B;
    for (let r = 0; r < runs.length; r += 2)
      for (let i = c * runs[r], e = c * runs[r + 1]; i < e; i++)
        if (X[i] !== Y[i]) {
          const s = (i / c) | 0,
            o = c * s;
          for (let q = o; q < o + c; q++) B[q] = A[q];
          i = o + c - 1;
          hit ||= new Uint8Array(nc0);
          if (!hit[s]) {
            hit[s] = 1;
            cnt++;
          }
        }
  }
  return cnt;
}

export function sanitize(ctx) {
  const { m, C, K, n, base, spec } = ctx,
    bad = {};
  const hit = (k) => (bad[k] = (bad[k] || 0) + 1);
  const fin3 = (A, i) => Number.isFinite(A[i]) && Number.isFinite(A[i + 1]) && Number.isFinite(A[i + 2]);
  const hb = ctx.BI.head,
    nb = spec.bones.length;
  {
    const P = m.pos,
      N = m.nrm,
      Cl = m.color,
      Bl = m.blink || N,
      Cb = m.comb || N,
      Mt = m.mat,
      BW = m.boneW,
      BI = m.boneIdx;
    for (let v = 0; v < n; v++) {
      const i = 3 * v,
        j0 = 4 * v;
      {
        const x = N[i],
          y = N[i + 1],
          z = N[i + 2],
          w0 = BW[j0],
          w1 = BW[j0 + 1],
          w2 = BW[j0 + 2],
          w3 = BW[j0 + 3];
        const sum =
          P[i] +
          P[i + 1] +
          P[i + 2] +
          x +
          y +
          z +
          Cl[i] +
          Cl[i + 1] +
          Cl[i + 2] +
          Bl[i] +
          Bl[i + 1] +
          Bl[i + 2] +
          Cb[i] +
          Cb[i + 1] +
          Cb[i + 2] +
          Mt[j0] +
          Mt[j0 + 1] +
          Mt[j0 + 2] +
          Mt[j0 + 3] +
          w0 +
          w1 +
          w2 +
          w3;
        if (
          sum - sum === 0 &&
          x * x + y * y + z * z > 1e-10 &&
          w0 >= 0 &&
          w1 >= 0 &&
          w2 >= 0 &&
          w3 >= 0 &&
          w0 + w1 + w2 + w3 >= 1e-4 &&
          BI[j0] < nb &&
          BI[j0 + 1] < nb &&
          BI[j0 + 2] < nb &&
          BI[j0 + 3] < nb
        )
          continue;
      }
      if (!fin3(m.pos, i)) {
        for (let k = 0; k < 3; k++) m.pos[i + k] = base.pos[i + k];
        hit('pos');
      }
      if (
        !fin3(m.nrm, i) ||
        (!(Math.hypot(m.nrm[i], m.nrm[i + 1], m.nrm[i + 2]) > 1e-6) &&
          (v >= ctx.n0 || Math.hypot(base.nrm[i], base.nrm[i + 1], base.nrm[i + 2]) > 1e-6))
      ) {
        for (let k = 0; k < 3; k++) m.nrm[i + k] = base.nrm[i + k];
        if (!(Math.hypot(m.nrm[i], m.nrm[i + 1], m.nrm[i + 2]) > 1e-6)) m.nrm[i + 1] = 1;
        hit('nrm');
      }
      if (!fin3(m.color, i)) {
        for (let k = 0; k < 3; k++) m.color[i + k] = Number.isFinite(base.color[i + k]) ? base.color[i + k] : 0.2;
        hit('color');
      }
      if (m.blink && !fin3(m.blink, i)) {
        m.blink.fill(0, i, i + 3);
        hit('blink');
      }
      if (m.comb && !fin3(m.comb, i)) {
        for (let k = 0; k < 3; k++) m.comb[i + k] = m.nrm[i + k];
        hit('comb');
      }
      let ws = 0;
      for (let j = 4 * v; j < 4 * v + 4; j++) {
        if (!Number.isFinite(m.mat[j])) {
          m.mat[j] = 0;
          hit('mat');
        }
        if (!(m.boneW[j] >= 0) || !Number.isFinite(m.boneW[j]) || m.boneIdx[j] >= spec.bones.length) {
          m.boneW[j] = 0;
          if (m.boneIdx[j] >= spec.bones.length) m.boneIdx[j] = hb;
          hit('boneW');
        }
        ws += m.boneW[j];
      }
      if (ws < 1e-4) {
        m.boneIdx[4 * v] = hb;
        m.boneW[4 * v] = 1;
        hit('boneW');
      }
    }
  }
  const nt = m.index.length / 3;
  for (let i = 0; i < m.index.length; i++)
    if (m.index[i] >= n) {
      const t = i - (i % 3);
      m.index[t] = m.index[t + 1] = m.index[t + 2] = 0;
      hit('index');
    }
  const fixSet = (S, tag, skip) => {
    if (!S) return;
    const k = S.k,
      k3 = 3 * k,
      P = S.pos,
      Cl = S.color,
      AO = S.ao,
      N = S.nrm,
      W = S.width,
      Op = S.opacity,
      Gl = S.gloss,
      Ba = S.bary,
      Tr = S.tri;
    for (let s = 0; s < S.count; s++) {
      if (skip && skip[s]) continue;
      {
        let sum = Ba[2 * s] + Ba[2 * s + 1];
        const r0 = k3 * s,
          x = N[3 * s],
          y = N[3 * s + 1],
          z = N[3 * s + 2];
        for (let i = r0, e = r0 + k3; i < e; i++) sum += P[i] + Cl[i];
        if (AO) for (let i = k * s, e = i + k; i < e; i++) sum += AO[i];
        if (Op) sum += Op[s];
        if (Gl) sum += Gl[s];
        sum += W[s] + x + y + z;
        if (sum - sum === 0 && W[s] >= 0 && Tr[s] < nt && x * x + y * y + z * z > 1e-10) continue;
      }
      if (S.tri[s] >= nt) {
        S.tri[s] = 0;
        S.opacity && (S.opacity[s] = 0);
        hit(tag + 'tri');
      }
      let ok = true;
      const r = 3 * k * s;
      for (let i = r; i < r + 3 * k; i++)
        if (!Number.isFinite(S.pos[i])) {
          ok = false;
          break;
        }
      if (!ok) {
        const v = m.index[3 * S.tri[s]];
        for (let i = 0; i < k; i++)
          for (let c = 0; c < 3; c++) S.pos[r + 3 * i + c] = m.pos[3 * v + c] + (c === 1 ? 1e-4 * i : 0);
        S.width[s] = 0;
        if (S.opacity) S.opacity[s] = 0;
        hit(tag + 'pos');
      }
      for (let i = r; i < r + 3 * k; i++)
        if (!Number.isFinite(S.color[i])) {
          S.color[i] = 0.2;
          hit(tag + 'color');
        }
      if (S.ao)
        for (let i = k * s; i < k * s + k; i++)
          if (!Number.isFinite(S.ao[i])) {
            S.ao[i] = 1;
            hit(tag + 'ao');
          }
      if (!fin3(S.nrm, 3 * s) || !(Math.hypot(S.nrm[3 * s], S.nrm[3 * s + 1], S.nrm[3 * s + 2]) > 1e-6)) {
        const v = m.index[3 * S.tri[s]];
        for (let c = 0; c < 3; c++) S.nrm[3 * s + c] = m.nrm[3 * v + c];
        hit(tag + 'nrm');
      }
      if (!Number.isFinite(S.width[s]) || S.width[s] < 0) {
        S.width[s] = 0;
        hit(tag + 'width');
      }
      if (S.opacity && !Number.isFinite(S.opacity[s])) {
        S.opacity[s] = 0;
        hit(tag + 'opacity');
      }
      if (S.gloss && !Number.isFinite(S.gloss[s])) {
        S.gloss[s] = 1;
        hit(tag + 'gloss');
      }
      if (!Number.isFinite(S.bary[2 * s] + S.bary[2 * s + 1])) {
        S.bary[2 * s] = S.bary[2 * s + 1] = 0.33;
        hit(tag + 'bary');
      }
    }
  };
  fixSet(C, 'strand.', ctx.P?.rig?.guard !== 0 ? ctx.keep.lock : null);
  fixSet(spec.whiskers, 'whisker.');
  return bad;
}

export function syncGroom(ctx) {
  const { C, keep, nc0 } = ctx,
    G = C.groom;
  if (!G?.on) return 0;
  let cnt = 0;
  const G0 = keep.groom;
  if (!G0) return 0;
  const on = G.on,
    inSet = keep.inSet,
    GL = G.len,
    GW = G.width,
    L0s = G0.len,
    W0s = G0.width,
    KL = keep.len,
    KW = keep.width,
    CW = C.width;
  for (let s = 0; s < nc0; s++) {
    if (!inSet[s] || !on[s]) continue;
    if (GL[s] === L0s[s]) {
      const L0 = KL[s],
        L1 = strandLen(C, s);
      if (L0 > 1e-5 && Math.abs(L1 / L0 - 1) > 0.02) {
        GL[s] *= Math.min(8, Math.max(0.05, L1 / L0));
        cnt++;
      }
    }
    const w0 = KW[s];
    if (W0s && w0 > 0 && CW[s] !== w0 && GW[s] === W0s[s]) GW[s] *= CW[s] / w0;
  }
  return cnt;
}

export function plain(v, path = 'fx', dropped = []) {
  if (typeof v === 'function' || typeof v === 'symbol') {
    dropped.push(path);
    return undefined;
  }
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++)
      if (typeof v[i] === 'function' || (v[i] && typeof v[i] === 'object'))
        v[i] = plain(v[i], path + '[' + i + ']', dropped);
    return v;
  }
  if (v instanceof Map || v instanceof Set) return v;
  for (const k of Object.keys(v)) {
    const x = v[k];
    if (typeof x === 'function' || typeof x === 'symbol') {
      dropped.push(path + '.' + k);
      delete v[k];
    } else if (x && typeof x === 'object') plain(x, path + '.' + k, dropped);
  }
  return v;
}

function eyesOut(ctx) {
  const E = ctx.spec.eyes.map((e) => ({ bone: e.bone, c: e.center }));
  if (!ctx.fx.eyes) ctx.fx.eyes = E;
  else if (Array.isArray(ctx.fx.eyes))
    ctx.fx.eyes = ctx.fx.eyes.map((e, i) =>
      e && typeof e === 'object' && !Array.isArray(e) && !ArrayBuffer.isView(e) ? { ...E[i], ...e } : e,
    );
}

export function finish(ctx, settle) {
  adopt(ctx);
  const R = ctx.P?.rig || {},
    info = {};
  const fast = ctx.P?.fastFinish !== false && ctx.n === ctx.n0 + (ctx.n - ctx.n0);
  if (!fast) {
    if (R.guard !== 0) {
      const g = guardBody(ctx);
      if (g) info.bodyRestored = g;
    }
    const bad = sanitize(ctx);
    if (Object.keys(bad).length) info.repaired = bad;
    if (ctx.fur)
      try {
        checkCoat(ctx);
      } catch (e) {
        (ctx.fx.info.err ||= []).push('carry.coat: ' + (e?.stack || e));
      }
  }
  const c = carryStrands(ctx);
  if (c) info.carried = c;
  if (!ctx.ownWhiskers) {
    const D = moved(ctx);
    let any = false;
    for (let i = 0; i < D.length; i++)
      if (D[i]) {
        any = true;
        break;
      }
    if (any) {
      const w = carryWhiskers(ctx, D);
      if (w) info.whiskers = w;
    }
  }
  eyesOut(ctx);
  if (settle) {
    settle(ctx);
    adopt(ctx);
  }
  if (!fast && ctx.fur)
    try {
      keepCoat(ctx);
      const b2 = sanitize(ctx);
      if (Object.keys(b2).length) info.repairedLate = b2;
    } catch (e) {
      (ctx.fx.info.err ||= []).push('carry.coat: ' + (e?.stack || e));
    }
  else if (fast && ctx.fur)
    try {
      keepCoat(ctx);
    } catch (e) {
      (ctx.fx.info.err ||= []).push('carry.coat: ' + (e?.stack || e));
    }
  const g = syncGroom(ctx) + (ctx.synced || 0);
  if (g) info.regrown = g;
  {
    const F = neckFill(ctx);
    if (F) {
      let mx = 0;
      for (let i = 0; i < 3 * ctx.n0; i += 3) {
        const d = F[i] * F[i] + F[i + 1] * F[i + 1] + F[i + 2] * F[i + 2];
        if (d > mx) mx = d;
      }
      if (mx > 0) info.neckFill = +(Math.sqrt(mx) * 1000).toFixed(1);
    }
  }
  if (ctx.n > ctx.n0) info.added = ctx.n - ctx.n0;
  if (ctx.C.count > ctx.nc0) info.addedStrands = ctx.C.count - ctx.nc0;
  if (Object.keys(info).length) ctx.fx.info.carry = info;
  ctx.keep.coat = null;
}
