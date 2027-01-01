import * as __L1 from '../../../lib/l1snap.js';

import { CODE } from './gpu.js';
import { seatRow } from './x13clip-patch-dense.js';
import { sample } from './cut.js';
import { blur } from './cloth.js';
import { ELBOW, EROW, elbowRows } from './elbow.js';
import { REC, trimOn, trimFor, bindTrim } from './x13fabric-carry.js';
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v;
  const b = u32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  if (e >= 31) return s | 0x7bff;
  if (e <= 0) return s;
  return Math.min(s | 0x7bff, s | ((e << 10) + ((m + 0x1000) >> 13)));
}
const half2 = (a, b) => (half(a) | (half(b) << 16)) >>> 0;
function oct(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!(l > 1e-12)) return 0;
  x /= l;
  y /= l;
  z /= l;
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  return ((Math.round(x * 32767) & 0xffff) | ((Math.round(y * 32767) & 0xffff) << 16)) >>> 0 || 1;
}
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hermite(x0, x1, x2, x3, t, k = 1) {
  const d = x2 - x1,
    t2 = t * t,
    t3 = t2 * t;
  const a = 2 * t3 - 3 * t2 + 1,
    b = t3 - 2 * t2 + t,
    c = -2 * t3 + 3 * t2,
    e = t3 - t2;
  const A = 6 * t2 - 6 * t,
    B = 3 * t2 - 4 * t + 1,
    C = -6 * t2 + 6 * t,
    E = 3 * t2 - 2 * t;
  const s1 = (k * d) / Math.max(x2 - x0, 1e-9),
    s2 = (k * d) / Math.max(x3 - x1, 1e-9);
  return [
    [-b * s1, a - e * s2, c + b * s1, e * s2],
    [(-B * s1) / d, (A - E * s2) / d, (C + B * s1) / d, (E * s2) / d],
  ];
}
export function packMap(R, edge, out, off) {
  const fk = R.filter ?? (R.sleeve ? 0.4 : 0.3),
    r = Math.round((edge / R.dx) * fk),
    ry = Math.round((edge / R.dy) * fk),
    key = r + '/' + ry,
    memo = (R.packed ||= {});
  if (!memo[key]) {
    const H = blur(R.H, R.w, R.h, r, ry),
      B = R.B ? blur(R.B, R.w, R.h, r, ry) : null,
      P = (memo[key] = new Uint32Array(R.w * R.h));
    if (B) for (let i = 0; i < P.length; i++) P[i] = half2(H[i], B[i]);
    else for (let i = 0; i < P.length; i++) P[i] = half(H[i]);
    globalThis.__mf?.(H, B);
  }
  out.set(memo[key], off);
}
/*                                                        */
function tubesOf(R, suit) {
  const soft = suit.soft,
    G = R.G,
    h = R.h,
    S = R.S,
    n0 = h.nV;
  const hOf = new Int32Array(G.n).fill(-1);
  for (let i = 0; i < n0; i++) {
    const g = S[R.mBase + i];
    if (hOf[g] < 0) hOf[g] = i;
  }
  const owner = R.C.owner,
    out = [];
  for (const seg of soft.segs) {
    if (!seg.piece || !/^(arm|leg|brief)/.test(seg.piece)) continue;
    const { rows, cols, W } = seg,
      gi = new Int32Array(rows * cols),
      hi = new Int32Array(rows * cols);
    let ok = true;
    for (let j = 0; j < rows && ok; j++)
      for (let i = 0; i < cols; i++) {
        const m = soft.map[seg.base + j * W + i],
          g = m >= 0 && m < G.map.length ? G.map[m] : -1;
        if (g < 0 || hOf[g] < 0) {
          ok = false;
          break;
        }
        gi[j * cols + i] = g;
        hi[j * cols + i] = hOf[g];
      }
    if (!ok) continue;
    const seam = new Int32Array(rows);
    for (let j = 0; j < rows; j++) {
      const m = soft.map[seg.base + j * W + cols],
        g = m >= 0 && m < G.map.length ? G.map[m] : -1;
      seam[j] = g >= 0 && hOf[g] >= 0 ? hOf[g] : hi[j * cols];
    }
    out.push({
      seg,
      rows,
      cols,
      gi,
      hi,
      seam,
      S: Float32Array.from(seg.S),
      C: seg.circ,
      rowPart: new Int32Array(rows - 1).fill(-1),
      base: [],
    });
  }
  const where = new Int32Array(n0).fill(-1);
  out.forEach((T, k) => {
    for (let j = 0; j < T.rows; j++)
      for (let i = 0; i <= T.cols; i++) {
        const m = soft.map[T.seg.base + j * T.seg.W + i],
          g = m >= 0 ? G.map[m] : -1;
        if (g >= 0 && hOf[g] >= 0) where[hOf[g]] = k * 65536 + j;
      }
  });
  const twin = new Int32Array(G.n).fill(-1);
  out.forEach((T, k) => {
    if (/^leg/.test(T.seg.piece))
      for (let q = 0; q < T.rows * T.cols; q++) twin[T.gi[q]] = k * 65536 + ((q / T.cols) | 0);
  });
  for (let i = 0; i < n0; i++) if (where[i] < 0) where[i] = twin[S[R.mBase + i]] ?? -1;
  const rest = [];
  for (let t = 0; t < h.indexCount; t += 3) {
    const a = h.idx[t],
      b = h.idx[t + 1],
      c = h.idx[t + 2],
      w = where[a];
    if (w < 0) {
      rest.push(a, b, c);
      continue;
    }
    const T = out[w >> 16],
      j = Math.min(w & 65535, where[b] & 65535, where[c] & 65535);
    if (j < T.rows - 1) {
      T.rowPart[j] = owner[a];
      (T.spanPart ||= new Int32Array(T.rows - 1).fill(-1))[j] = owner[a];
    }
    if (!T.wind) {
      const U = (v) => h.af[v * 8],
        V = (v) => h.af[v * 8 + 1];
      T.wind = (U(b) - U(a)) * (V(c) - V(a)) - (V(b) - V(a)) * (U(c) - U(a)) > 0 ? 1 : -1;
    }
    T.base.push(a, b, c);
  }
  for (const T of out) {
    T.base = Uint32Array.from(T.base);
    for (let j = 1; j < T.rows - 1; j++) if (T.rowPart[j] < 0) T.rowPart[j] = T.rowPart[j - 1];
  }
  for (const T of out) if (T.rowPart[0] < 0) for (const i of T.base) rest.push(i);
  return { tubes: out.filter((T) => T.base.length && T.rowPart[0] >= 0), rest: Uint32Array.from(rest) };
}
function rowAt(S, v) {
  let lo = 0,
    hi = S.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (S[m] <= v) lo = m;
    else hi = m - 1;
  }
  return lo;
}
/*                                                                                                     */
function density(E, gain, wrap, cover) {
  const n = E.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += E[i];
  mean /= n;
  const cum = new Float64Array(n + 1);
  const cv = (x) => {
    if (!cover) return 1;
    const m = cover.length,
      f = x * m - 0.5,
      i = Math.floor(f),
      t = f - i,
      at = (k) => cover[wrap ? (k + m) % m : clamp(k, 0, m - 1)];
    return at(i) + (at(i + 1) - at(i)) * t;
  };
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let k = -3; k <= 3; k++) {
      const q = i + k;
      e += E[wrap ? (q + n) % n : clamp(q, 0, n - 1)];
    }
    cum[i + 1] = cum[i] + cv((i + 0.5) / n) * (1 + (mean > 0 ? (gain - 1) * sm(0.5, 3, e / 7 / mean) : 0));
  }
  const at = (x) => {
    const f = clamp(x) * n,
      i = Math.min(n - 1, Math.floor(f));
    return cum[i] + (cum[i + 1] - cum[i]) * (f - i);
  };
  const inv = (c) => {
    let lo = 0,
      hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (cum[m] <= c) lo = m;
      else hi = m - 1;
    }
    return (lo + (c - cum[lo]) / (cum[lo + 1] - cum[lo])) / n;
  };
  return {
    span: (a, b, cnt) => {
      const c0 = at(a),
        c1 = at(b),
        o = [];
      for (let i = 0; i < cnt; i++) o.push(i ? inv(c0 + ((c1 - c0) * i) / cnt) : a);
      return o;
    },
  };
}
/*                                                                                         */
function snap(xs, marks, lo, hi, e, gap) {
  if (!marks?.length) return xs;
  const add = [];
  for (const m of marks) for (const x of [m - e / 2, m + e / 2]) if (x > lo + gap && x < hi - gap) add.push(x);
  if (!add.length) return xs;
  add.sort((a, b) => a - b);
  const kept = [];
  for (const x of add) if (!kept.length || x - kept[kept.length - 1] > e * 0.6) kept.push(x);
  const out = kept.slice();
  let q = 0;
  for (const x of xs) {
    while (q < kept.length - 1 && kept[q + 1] <= x) q++;
    const d = Math.min(Math.abs(x - kept[q]), q + 1 < kept.length ? Math.abs(x - kept[q + 1]) : 1e9);
    if (d > gap || x === lo) out.push(x);
  }
  return out.sort((a, b) => a - b);
}
const newF = () => ({ c: [0, 0, 0], x: [1, 0, 0], z: [0, 0, 1], y: [0, 1, 0], dir: [0, 0] });
function frameAt(seg, pose, st, j, F) {
  F.comp = 0;
  F.amp = 1;
  F.scale = 1;
  F.bulge = 0;
  F.sx = 1;
  F.sz = 1;
  F.shear = 0;
  F.taut = 0;
  F.stretch = 0;
  seg.frame(pose, seg.S[j], F, st, j);
  return F;
}
/*                                                                                                    */
/*                                                                                 */
function elbowTable(T, body, cfg) {
  const seg = T.seg,
    { rows, cols } = T;
  if (!seg?.L || !seg.prep || !body?.state) return null;
  let pose, st;
  try {
    pose = body.state(0).P;
    st = seg.prep(pose, seg);
  } catch {
    return null;
  }
  if (!st?.H?.d1) return null;
  const L = seg.L,
    n = rows * cols,
    sw = seg.swell ?? 0.002,
    F = newF(),
    tab = new Uint32Array(n * 4),
    Q = new Float32Array(n);
  const E = { ...ELBOW, ...(cfg.elbow || {}), ...(T.spec.elbow || {}) },
    pu = (T.spec.side ? 0.75 : 0.25) * T.C,
    ph = T.spec.side ? 0.05 : 0.035;
  for (let j = 0; j < rows; j++) {
    const v = T.S[j];
    frameAt(seg, pose, st, j, F);
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      let hold = 1;
      if (v < 0.14) {
        let du = Math.abs((i / cols) * T.C - pu);
        du = Math.min(du, T.C - du);
        hold = 1 - (1 - sm(0.05, 0.1, du)) * (1 - sm(ph, ph + 0.05, Math.abs(v - 0.06)));
      }
      Q[k] = hold * (v >= 0.14 ? 1 - E.keep : 1 - E.keepRoot);
      tab[k * 4] = half2(seg.off[k * 3], seg.off[k * 3 + 1]);
      tab[k * 4 + 1] = half2(L[0][k] * F.amp + seg.gain[k] * sw, L[1][k]);
      tab[k * 4 + 2] = half2(L[2][k], seg.off[k * 3 + 2]);
      tab[k * 4 + 3] = half2(hold, 0);
    }
  }
  if (T.spec.clear > 0) {
    const { clear, stop } = T.spec,
      R = T.R,
      fh = sample(R, R.H),
      fb = sample(R, R.B),
      need = new Float32Array(n),
      g = T.spec.gain ?? 1;
    for (let j = 0; j < rows; j++) {
      const v = T.S[j];
      if (v < stop - 0.12) continue;
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i,
          u = (i / cols) * T.C;
        const low = Math.min(0, L[0][k] + seg.gain[k] * sw + 0.8 * L[1][k] + 0.5 * L[2][k]);
        const crest = Math.min(T.spec.grow ?? 1, Math.max(0, fh(u, v) + Math.max(0, fb(u, v))) * g);
        need[k] = clear + 0.0005 - low + crest;
      }
    }
    const wideN = new Float32Array(n);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        let m = 0;
        for (let b = -3; b <= 3; b++)
          for (let a = -2; a <= 2; a++)
            m = Math.max(m, need[clamp(j + b, 0, rows - 1) * cols + ((i + a + cols) % cols)]);
        wideN[j * cols + i] = m;
      }
    const sink = blur(wideN, cols, rows, 3, 4);
    for (let j = 0; j < rows; j++) {
      const v = T.S[j],
        w = sm(stop - 0.1, stop, v) * (1 - sm(0.45, 0.475, v));
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        tab[k * 4 + 3] = half2(1, Math.min(0.01, sink[k]) * w);
      }
    }
  }
  return { Q, tab, out: new Float32Array(rows * EROW), F: newF(), E, w1: 0, w2: 0, bend: 0 };
}
function calmTable(T, body, cfg) {
  const seg = T.seg,
    R = T.R,
    { rows, cols } = T;
  if (R.sleeve) return elbowTable(T, body, cfg);
  if (R.shape) {
    const n = rows * cols,
      f = new Float32Array(n * 4);
    return { Q: new Float32Array(n).fill(0.95), tab: new Uint32Array(f.buffer), f, out: f, F: newF() };
  }
  if (!R.calmAt || !seg?.L || !seg.prep || !body?.state) return null;
  let pose, st;
  try {
    pose = body.state(0).P;
    st = seg.prep(pose, seg);
  } catch {
    return null;
  }
  const L = seg.L,
    n = rows * cols,
    sw = seg.swell ?? 0.002,
    K = R.calmAt,
    F = newF();
  const A = [0, 1, 2].map(() => new Float32Array(n)),
    Q = new Float32Array(n),
    lift = new Float32Array(n);
  for (let j = 0; j < rows; j++) {
    const v = T.S[j];
    let amp = 1;
    try {
      frameAt(seg, pose, st, j, F);
      amp = F.amp ?? 1;
    } catch {}
    const lk = R.unlift ? R.unlift(v) : 0;
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i,
        q = clamp(K((i / cols) * T.C, v), 0, 0.97);
      Q[k] = q;
      A[0][k] = (L[0][k] * amp + seg.gain[k] * sw) * q;
      A[1][k] = L[1][k] * amp * q;
      A[2][k] = L[2][k] * amp * q;
      lift[k] = seg.off[k * 3 + 2] * lk;
    }
  }
  const rx = Math.max(1, 0.1 / (T.C / cols)),
    ry = Math.max(1, 0.1 / ((T.S[rows - 1] - T.S[0]) / rows));
  const out = A.map((a) => {
    const m = blur(a, cols, rows, rx, ry);
    return a.map((x, i) => x - m[i]);
  });
  for (let k = 0; k < n; k++) out[0][k] += lift[k];
  if (R.keep?.root)
    for (let j = 0; j < rows; j++) {
      const g = sm(R.keep.root[0], R.keep.root[1], T.S[j]);
      if (g < 1) for (let i = 0; i < cols; i++) for (const o of out) o[j * cols + i] *= g;
    }
  const arm = T.spec.kind === 'arm',
    pu = (T.spec.side ? 0.75 : 0.25) * T.C,
    ph = T.spec.side ? 0.05 : 0.035,
    tab = new Uint32Array(n * 4);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i,
        v = T.S[j];
      let hold = 1;
      if (arm && v < 0.12) {
        let du = Math.abs((i / cols) * T.C - pu);
        du = Math.min(du, T.C - du);
        hold = 1 - (1 - sm(0.05, 0.1, du)) * (1 - sm(ph, ph + 0.05, Math.abs(v - 0.06)));
      }
      tab[k * 4] = half2(seg.off[k * 3], seg.off[k * 3 + 1]);
      tab[k * 4 + 1] = half2(out[0][k], out[1][k]);
      tab[k * 4 + 2] = half2(out[2][k], Q[k]);
      tab[k * 4 + 3] = half2(hold, 0);
    }
  return { Q, tab, out: new Float32Array(rows * ROW), F: newF(), F2: newF() };
}
const ROW = 28;
/*                                                                                           */
function calmNow(T, pose, cfg) {
  const C = T.calmT,
    seg = T.seg,
    rows = T.rows,
    st = seg.prep(pose, seg),
    w1 = st.w1 ?? 0,
    w2 = st.w2 ?? 0;
  if (T.R.shape) {
    T.R.shape(seg, pose, st, C.f, (j, F) => frameAt(seg, pose, st, j, F), C.F);
    return C.f;
  }
  if (C.E) {
    C.w1 = w1;
    C.w2 = w2;
    C.bend = st.H.bend;
    return seatRow(
      seg,
      pose,
      elbowRows(seg, pose, st, C.out, (j, F) => frameAt(seg, pose, st, j, F), C.F, C.E, T.spec.end ?? 0.4),
    );
  }
  const arm = T.spec.kind === 'arm',
    leg = T.spec.kind === 'leg',
    F = C.F,
    F2 = C.F2,
    o = C.out,
    K = T.R.keep || {};
  const ang = st.B?.ang || 0,
    reach = arm ? sm(0.1, 0.6, ang) : 0,
    spread = cfg.spread * (K.spread ?? 1),
    swell = cfg.swell * (K.swell ?? 1);
  let st2 = null,
    H = st.H,
    w = 0;
  if ((arm || leg) && H?.p0 && spread > 0 && H.bend > 0.05) {
    w = Math.min(
      H.w + spread * (arm ? 0.06 : 0.07) * sm(0.2, 1.4, H.bend),
      arm ? H.l1 - 0.165 : Math.min(0.17, H.l1 - 0.2),
    );
    if (w > H.w + 1e-4)
      st2 = { ...st, H: { ...H, w, p0: H.b.map((x, i) => x - H.d1[i] * w), p1: H.b.map((x, i) => x + H.d2[i] * w) } };
  }
  const put = (q, v, s) => {
    o[q] = v[0];
    o[q + 1] = v[1];
    o[q + 2] = v[2];
    o[q + 3] = s;
  };
  const lim = arm ? 0.12 : 0.2;
  for (let j = 0; j < rows; j++) {
    const v = T.S[j],
      q = j * ROW;
    frameAt(seg, pose, st, j, F);
    const root = v < lim;
    const g = K.root ? sm(K.root[0], K.root[1], v) : 1;
    const take = K.root
      ? g * (cfg.shoulder + (swell - cfg.shoulder) * sm(K.root[0], K.root[1], v))
      : root
        ? arm
          ? cfg.shoulder
          : cfg.shoulder * 0.5 * (K.swell ?? 1)
        : swell;
    const tuck = arm && root ? cfg.tuck * reach * g * sm(-0.08, -0.02, v) * (1 - sm(0.07, 0.125, v)) : 0;
    const turn = !!st2 && !root && Math.abs(v - H.l1) < w;
    put(q, F.c, take);
    put(q + 4, F.x, F.scale - 1);
    put(q + 8, F.z, F.stretch);
    o[q + 12] = F.dir[0];
    o[q + 13] = F.dir[1];
    o[q + 14] = F.bulge;
    o[q + 15] = tuck;
    if (turn) {
      frameAt(seg, pose, st2, j, F2);
      put(q + 16, F2.c, 1);
      put(q + 20, F2.x, w1);
      put(q + 24, F2.z, w2);
    } else {
      o[q + 19] = 0;
      o[q + 23] = w1;
      o[q + 27] = w2;
    }
  }
  return o;
}
/*                                                                                                        */
function thin(T, step) {
  const { rows, cols, hi } = T,
    js = [0];
  for (let j = 1; j < rows; j++)
    if (j === rows - 1 || T.rowPart[j] !== T.rowPart[j - 1] || j - js[js.length - 1] >= step) js.push(j);
  const is = [];
  const n = Math.max(8, Math.round(cols / step));
  for (let i = 0; i < n; i++) is.push(Math.round((i * cols) / n));
  is.push(cols);
  const I = new Uint32Array((js.length - 1) * n * 6);
  let m = 0;
  const at = (j, i) => (i === cols ? (T.seam ? T.seam[j] : hi[j * cols]) : hi[j * cols + i]);
  for (let r = 0; r < js.length - 1; r++)
    for (let i = 0; i < n; i++) {
      const a = at(js[r], is[i]),
        b = at(js[r], is[i + 1]),
        c = at(js[r + 1], is[i + 1]),
        d = at(js[r + 1], is[i]);
      if (T.wind > 0) {
        I[m++] = a;
        I[m++] = b;
        I[m++] = c;
        I[m++] = a;
        I[m++] = c;
        I[m++] = d;
      } else {
        I[m++] = a;
        I[m++] = c;
        I[m++] = b;
        I[m++] = a;
        I[m++] = d;
        I[m++] = c;
      }
    }
  return I;
}
/*                                                                                 */
function layout(T, edge, fine) {
  const { S, rows, R } = T,
    cuts = [0],
    cov = T.spec.cover;
  if (R.sleeve) return formLayout(T, edge, fine);
  for (let j = 1; j < rows - 1; j++) if (T.rowPart[j] !== T.rowPart[j - 1]) cuts.push(j);
  cuts.push(rows - 1);
  const vs = [],
    part = [],
    L = S[rows - 1] - S[0],
    avg = (a) => (a ? a.reduce((s, x) => s + x, 0) / a.length : 1);
  const DV = density(R.dv, 1.3, false, cov?.v),
    DU = density(R.du, 1.4, true, cov?.u),
    kv = avg(cov?.v),
    ku = avg(cov?.u);
  for (let c = 0; c < cuts.length - 1; c++) {
    const a = S[cuts[c]],
      b = S[cuts[c + 1]],
      n = Math.max(1, Math.round(((b - a) / edge) * kv));
    let ys = DV.span((a - S[0]) / L, (b - S[0]) / L, n).map((x) => S[0] + x * L);
    if (fine) ys = snap(ys, R.lines?.v, a, b, R.legs ? 0.0025 : 0.003, edge * 0.6);
    for (const y of ys) {
      vs.push(y);
      part.push(T.rowPart[cuts[c]]);
    }
  }
  vs.push(S[rows - 1]);
  part.push(part[part.length - 1]);
  let us = DU.span(0, 1, Math.max(16, Math.round((T.C / (edge * 1.1)) * ku)));
  if (fine)
    us = snap(
      us.map((x) => x * T.C),
      R.lines.u,
      0,
      T.C,
      0.003,
      edge * 0.6,
    ).map((x) => x / T.C);
  const nc = us.length;
  us.push(1);
  return { vs, part, nc, us };
}
/*                                                                                                            */
function formLayout(T, edge, fine) {
  const { S, rows, R } = T,
    cuts = [0],
    cov = T.spec.cover;
  for (let j = 1; j < rows - 1; j++) if (T.rowPart[j] !== T.rowPart[j - 1]) cuts.push(j);
  cuts.push(rows - 1);
  const vs = [],
    part = [],
    wide = T.spec.wide || 1.5,
    avg = (a) => (a ? a.reduce((s, x) => s + x, 0) / a.length : 1);
  const v0 = R.rect[1],
    span = R.rect[3] - v0,
    DV = density(R.dv, 1.8, false, cov?.v),
    kv = avg(cov?.v);
  for (let c = 0; c < cuts.length - 1; c++) {
    const a = S[cuts[c]],
      b = S[cuts[c + 1]],
      n = Math.max(1, Math.round(((b - a) / edge) * kv));
    let ys = DV.span((a - v0) / span, (b - v0) / span, n).map((x) => v0 + x * span);
    ys[0] = a;
    if (fine) ys = snap(ys, R.lines?.v, a, b, 0.003, edge * 0.6);
    for (const y of ys) {
      vs.push(y);
      part.push(T.rowPart[cuts[c]]);
    }
  }
  vs.push(S[rows - 1]);
  part.push(part[part.length - 1]);
  const DU = density(R.du, 1.2, true, cov?.u);
  let us = DU.span(0, 1, Math.max(16, Math.round((T.C / (edge * wide)) * avg(cov?.u))));
  if (fine)
    us = snap(
      us.map((x) => x * T.C),
      R.lines?.u,
      0,
      T.C,
      0.003,
      edge * wide * 0.5,
    ).map((x) => x / T.C);
  const nc = us.length;
  us.push(1);
  return { vs, part, nc, us };
}
function sampleRest(T, G, j, fj, i, fi, o, k) {
  const c = T.cols,
    P = G.rest,
    N = G.nrm,
    a = T.gi[j * c + (i % c)] * 3,
    b = T.gi[j * c + ((i + 1) % c)] * 3,
    d = T.gi[(j + 1) * c + (i % c)] * 3,
    e = T.gi[(j + 1) * c + ((i + 1) % c)] * 3;
  for (let q = 0; q < 3; q++) {
    o.P[k * 3 + q] = (P[a + q] * (1 - fi) + P[b + q] * fi) * (1 - fj) + (P[d + q] * (1 - fi) + P[e + q] * fi) * fj;
    o.N[q] = (N[a + q] * (1 - fi) + N[b + q] * fi) * (1 - fj) + (N[d + q] * (1 - fi) + N[e + q] * fi) * fj;
  }
}

function track(R, T) {
  const C = R.cache;
  if (!C?.out) return null;
  if (C.fill) {
    let lastF = -1;
    const probes = T.probes,
      np = probes.length,
      K = C.ring,
      o1 = new Float32Array(np * 3),
      s16 = (v) => (((v & 0xffff) << 16) >> 16) / 32767;
    return {
      lazy(f) {
        if (f === lastF) return o1;
        lastF = f;
        const o0 = C.fill(f);
        o1.fill(0);
        for (let p = 0; p < np; p++)
          for (const g of probes[p]) {
            const o = o0 + C.pt[g] * 2,
              w0 = K[o],
              w1 = K[o + 1],
              q = p * 3,
              k = 1 / probes[p].length;
            o1[q] += (R.G.rest[g * 3] + C.mid[0] + s16(w0) * C.sc[0]) * k;
            o1[q + 1] += (R.G.rest[g * 3 + 1] + C.mid[1] + s16(w0 >>> 16) * C.sc[1]) * k;
            o1[q + 2] += (R.G.rest[g * 3 + 2] + C.mid[2] + s16(w1) * C.sc[2]) * k;
          }
        return o1;
      },
    };
  }
  const probes = T.probes,
    np = probes.length,
    frames = C.frames,
    out = new Float32Array(frames * np * 3);
  const s16 = (v) => (((v & 0xffff) << 16) >> 16) / 32767;
  for (let f = 0; f < frames; f++)
    for (let p = 0; p < np; p++)
      for (const g of probes[p]) {
        const o = (f * C.np + C.pt[g]) * 2,
          w0 = C.out[o],
          w1 = C.out[o + 1],
          q = (f * np + p) * 3,
          k = 1 / probes[p].length;
        out[q] += (R.G.rest[g * 3] + C.mid[0] + s16(w0) * C.sc[0]) * k;
        out[q + 1] += (R.G.rest[g * 3 + 1] + C.mid[1] + s16(w0 >>> 16) * C.sc[1]) * k;
        out[q + 2] += (R.G.rest[g * 3 + 2] + C.mid[2] + s16(w1) * C.sc[2]) * k;
      }
  return out;
}
function probesAt(R, T, o) {
  const np = T.probes.length;
  if (T.track?.lazy) {
    o.set(T.track.lazy(R.cache.still ? 0 : R.a.near));
    return o;
  }
  if (T.track) {
    const f = R.cache.still ? 0 : R.a.near;
    o.set(T.track.subarray(f * np * 3, (f + 1) * np * 3));
    return o;
  }
  const P = R.a?.P || R.G.rest;
  T.probes.forEach((L, p) => {
    let x = 0,
      y = 0,
      z = 0;
    for (const g of L) {
      x += P[g * 3];
      y += P[g * 3 + 1];
      z += P[g * 3 + 2];
    }
    o[p * 3] = x / L.length;
    o[p * 3 + 1] = y / L.length;
    o[p * 3 + 2] = z / L.length;
  });
  return o;
}
function ring(T, v) {
  const j = rowAt(T.S, v),
    L = [];
  for (let i = 0; i < 8; i++) L.push(T.gi[j * T.cols + Math.floor((i * T.cols) / 8)]);
  return L;
}
function bendOf(o) {
  const ax = o[6] - o[3],
    ay = o[7] - o[4],
    az = o[8] - o[5],
    bx = o[9] - o[6],
    by = o[10] - o[7],
    bz = o[11] - o[8];
  const d = (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1);
  return Math.acos(clamp(d, -1, 1));
}
const SLOT = 256;
const REG = globalThis[Symbol.for('of.chars')];
export function createCarrier(ctx, api, L, find) {
  const device = ctx.device,
    Q = device.queue,
    BU = GPUBufferUsage,
    owned = [],
    recs = [];
  const cfg = L.cfg;
  const buffer = (label, size, usage, data) => {
    const b = device.createBuffer({
      label: 'dense suit ' + label,
      size: Math.max(256, Math.ceil(size / 16) * 16),
      usage: usage | BU.COPY_DST,
    });
    owned.push(b);
    if (data) Q.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  let gpu = null,
    frame = null;
  const init = () => {
    if (gpu) return gpu;
    const mod = device.createShaderModule({ code: CODE, label: 'dense suit' });
    mod.getCompilationInfo?.().then((i) => {
      for (const m of i.messages) if (m.type === 'error') console.warn('dense suit shader:', m.lineNum, m.message);
    });
    const ro = (b) => ({ binding: b, visibility: 4, buffer: { type: 'read-only-storage' } }),
      rw = (b) => ({ binding: b, visibility: 4, buffer: { type: 'storage' } });
    const lay = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 4, buffer: { hasDynamicOffset: true } },
        ro(1),
        ro(2),
        ro(3),
        rw(4),
        rw(5),
        rw(6),
      ],
    });
    return (gpu = {
      lay,
      pipe: device.createComputePipeline({
        label: 'dense suit',
        layout: device.createPipelineLayout({ bindGroupLayouts: [lay] }),
        compute: { module: mod, entryPoint: 'main' },
      }),
    });
  };
  function grow(R, who) {
    const t0 = performance.now(),
      h = R.h,
      G = R.G;
    let { tubes, rest } = tubesOf(R, who.suit);
    const live = [];
    for (const T of tubes) {
      const spec = who.tube(T.seg);
      if (!spec) continue;
      T.spec = spec;
      T.R = spec.relief;
      live.push(T);
      if (T.R.legs && T.spanPart)
        for (let j = 0; j < T.rows - 1; j++) if (T.spanPart[j] >= 0) T.rowPart[j] = T.spanPart[j];
      const v0 = T.S[0],
        v1 = T.S[T.rows - 1],
        J = spec.joint ?? (v0 + v1) / 2,
        d = 0.12;
      T.probes = [
        ring(T, v0 + 0.08),
        ring(T, J - d),
        ring(T, J),
        ring(T, Math.min(J + d, v1 - 0.01)),
        ring(T, v1 - 0.05),
      ];
      T.now = new Float32Array(15);
      let rad = 0;
      const j = T.rows >> 1,
        a = T.gi[j * T.cols] * 3,
        b = T.gi[j * T.cols + (T.cols >> 1)] * 3;
      rad = Math.hypot(G.rest[a] - G.rest[b], G.rest[a + 1] - G.rest[b + 1], G.rest[a + 2] - G.rest[b + 2]) / 2;
      T.rad = rad;
      T.track = track(R, T);
    }
    if (!live.length) return null;
    const kept = tubes.filter((T) => !live.includes(T));
    if (kept.length) {
      const all = new Uint32Array(rest.length + kept.reduce((n, T) => n + T.base.length, 0));
      all.set(rest);
      let o = rest.length;
      for (const T of kept) {
        all.set(T.base, o);
        o += T.base.length;
      }
      rest = all;
    }
    const n0 = h.nV;
    let nV = n0,
      words = 0,
      texels = 0,
      slots = 0,
      maxI = rest.length,
      maxS = rest.length,
      stored = 0;
    for (const T of live) {
      T.cage = words;
      words += T.rows * T.cols * 4;
      T.calmAt = words;
      words += T.rows * T.cols * 4;
      T.rowAt = words;
      words += T.rows * (T.R.sleeve ? EROW : ROW);
      T.levels = T.spec.edges.map((edge, l) => {
        const Y = layout(T, edge, l === 0 && edge < 0.006),
          nr = Y.vs.length,
          cnt = (Y.nc + 1) * nr;
        const lv = {
          ...Y,
          nr,
          cnt,
          edge,
          l,
          v: nV,
          co: words,
          ro: words + (Y.nc + 1) * 12,
          map: texels,
          slot: slots++,
          tris: Y.nc * (nr - 1) * 2,
        };
        nV += cnt;
        words += (Y.nc + 1 + nr) * 12;
        texels += T.R.w * T.R.h;
        stored += lv.tris;
        return lv;
      });
      maxI += Math.max(T.base.length, T.levels[0].tris * 3);
      maxS += Math.max(T.base.length, T.levels[0].tris * 3);
      if (trimOn(T, who.shot))
        try {
          const X = (T.x13 = trimFor(T, who.shot, sample, blur));
          X.v = nV;
          X.tab = words;
          X.slot = slots++;
          nV += X.n;
          words += X.n * REC;
          stored += X.tris;
          maxI += X.I.length;
          maxS += X.I.length;
        } catch (e) {
          T.x13 = null;
          L.lod.warn('dense suit trim', e);
        }
    }
    const sb = new ArrayBuffer(words * 4),
      SU = new Uint32Array(sb),
      SF = new Float32Array(sb),
      HM = new Uint32Array(texels);
    const ab = new ArrayBuffer(nV * 32),
      au = new Uint32Array(ab),
      af = new Float32Array(ab),
      restP = new Float32Array(nV * 3),
      owner = new Int32Array(nV);
    au.set(h.au.subarray(0, n0 * 8));
    restP.set(h.soft.rest.subarray(0, n0 * 3));
    for (let i = 0; i < n0; i++) owner[i] = R.C.owner[i];
    const tmp = { P: restP, N: [0, 0, 0] };
    for (const T of live) {
      T.calmT = calmTable(T, who.body, cfg);
      T.calmed = !!T.calmT;
      if (T.calmed) SU.set(T.calmT.tab, T.calmAt);
      T.low = cfg.thin && T.cols >= 24 ? thin(T, 2) : null;
      for (let k = 0; k < T.rows * T.cols; k++) {
        const o = T.cage + k * 4,
          i = T.hi[k],
          e = h.af[i * 8 + 2];
        let ao = (h.au[i * 8 + 6] & 65535) / 65535;
        SU[o + 3] = half2(ao, 0);
        if (T.calmed && T.seg.fold) {
          const c = clamp(1 + Math.min(0, T.seg.fold[k]) * 60, 0.5, 1);
          ao = Math.min(1, ao / (1 - (1 - c) * T.calmT.Q[k]));
        }
        if (T.calmed && T.R.sleeve) {
          const v = T.S[(k / T.cols) | 0];
          ao = Math.min(1, ao / (1 - 0.13 * Math.exp(-(((v - 0.208) / 0.007) ** 2))));
        }
        SU[o] = T.gi[k];
        SU[o + 1] = i;
        SU[o + 2] = half2(ao, e > 50 ? 0 : clamp(e));
      }
      const M = T.R,
        du = T.C / T.cols;
      for (const lv of T.levels) {
        packMap(M, lv.edge, HM, lv.map);
        for (let i = 0; i <= lv.nc; i++) {
          const ii = i % lv.nc,
            un = lv.us[ii],
            x = un * T.cols,
            c = Math.min(T.cols - 1, Math.floor(x)),
            f = x - c,
            o = lv.co + i * 12;
          const step = Math.max(0.7, (lv.us[ii + 1] - un) * M.w * (M.legs ? 0.5 : 0.6));
          const [w, d] = hermite(-du, 0, du, 2 * du, f);
          SU[o] = c;
          SF[o + 1] = f;
          SF[o + 2] = un * M.w - 0.5;
          SF[o + 3] = step;
          SF.set(w, o + 4);
          SF.set(d, o + 8);
        }
        for (let r = 0; r < lv.nr; r++) {
          const v = lv.vs[r],
            j = rowAt(T.S, v),
            S = T.S,
            d = S[j + 1] - S[j],
            f = clamp((v - S[j]) / d),
            o = lv.ro + r * 12;
          const x0 = j > 0 ? S[j - 1] : S[j],
            x3 = j + 2 < T.rows ? S[j + 2] : S[j + 1];
          const [w, dw] = hermite(x0, S[j], S[j + 1], x3, f);
          if (j === 0) {
            w[1] += w[0];
            w[0] = 0;
            dw[1] += dw[0];
            dw[0] = 0;
          }
          SU[o] = j;
          SF[o + 1] = f;
          SF[o + 2] = (v - M.rect[1]) / M.dy - 0.5;
          SF[o + 3] = Math.max(0.7, ((r < lv.nr - 1 ? lv.vs[r + 1] - v : v - lv.vs[r - 1]) / M.dy) * 0.6);
          SF.set(w, o + 4);
          SF.set(dw, o + 8);
          for (let i = 0; i <= lv.nc; i++) {
            const k = lv.v + r * (lv.nc + 1) + i,
              co = lv.co + i * 12,
              c = SU[co];
            sampleRest(T, G, j, f, c, SF[co + 1], tmp, k);
            const src = T.hi[j * T.cols + c] * 8,
              q = k * 8;
            af[q] = lv.us[i] * T.C;
            af[q + 1] = v;
            af[q + 2] = h.af[src + 2];
            au[q + 3] = au[q + 7] = oct(tmp.N[0], tmp.N[1], tmp.N[2]);
            au[q + 5] = h.au[src + 5];
            au[q + 6] = h.au[src + 6];
            owner[k] = lv.part[r];
          }
        }
        const I = new Uint32Array(lv.tris * 3);
        let n = 0,
          hs = null;
        if (lv.l === 0) {
          hs = new Float32Array(lv.cnt);
          const f = sample(M, M.H);
          for (let r = 0; r < lv.nr; r++)
            for (let i = 0; i <= lv.nc; i++) hs[r * (lv.nc + 1) + i] = f(lv.us[i] * T.C, lv.vs[r]);
        }
        for (let r = 0; r < lv.nr - 1; r++)
          for (let i = 0; i < lv.nc; i++) {
            const a = lv.v + r * (lv.nc + 1) + i,
              b = a + 1,
              c = a + lv.nc + 2,
              d = a + lv.nc + 1;
            const q = r * (lv.nc + 1) + i,
              alt = hs && Math.abs(hs[q + 1] - hs[q + lv.nc + 1]) < Math.abs(hs[q] - hs[q + lv.nc + 2]) - 2e-4;
            if (!alt) {
              if (T.wind > 0) {
                I[n++] = a;
                I[n++] = b;
                I[n++] = c;
                I[n++] = a;
                I[n++] = c;
                I[n++] = d;
              } else {
                I[n++] = a;
                I[n++] = c;
                I[n++] = b;
                I[n++] = a;
                I[n++] = d;
                I[n++] = c;
              }
            } else if (T.wind > 0) {
              I[n++] = a;
              I[n++] = b;
              I[n++] = d;
              I[n++] = b;
              I[n++] = c;
              I[n++] = d;
            } else {
              I[n++] = a;
              I[n++] = d;
              I[n++] = b;
              I[n++] = b;
              I[n++] = d;
              I[n++] = c;
            }
          }
        lv.I = I;
      }
      T.errors = T.spec.errors;
      T.level = T.levels.length;
      if (T.x13) bindTrim(T, T.x13, { SU, SF, af, au, h, owner, restP, sampleRest, rowAt, half2, oct, G });
    }
    const idx = new Uint32Array(maxI + maxS);
    idx.set(h.idx.subarray(0, h.indexCount));
    const D = {
      R,
      h,
      who,
      tubes: live,
      rest,
      n0,
      nV,
      baseCount: h.indexCount,
      SU,
      HM,
      slots,
      maxI,
      out: new Uint32Array(maxI + maxS),
      key: '',
      dirty: true,
      stored,
    };
    Object.assign(h, { nV, cap: nV, au, af, idx, pos: restP });
    h.soft.rest = restP;
    R.C.owner = owner;
    h.lodShadow = { first: 0, count: h.indexCount };
    D.ms = performance.now() - t0;
    for (const T of live)
      T.rec = L.report({
        team: 'owner',
        name: `${R.X.d.id}/${T.seg.piece}`,
        kind: 'displace',
        half: 'suit',
        shot: who.shot,
        rung: T.spec.first,
        stored: T.levels.reduce((s, l) => s + l.tris, 0) + (T.x13?.tris || 0),
        bytes: T.levels.reduce((s, l) => s + l.cnt * 64 + l.tris * 12 + T.R.w * T.R.h * 4, 0),
        ms: D.ms / live.length,
        levels: T.levels.length,
        errors: T.errors,
        farError: T.spec.farError,
        at: [0, 0, 0, 0],
      });
    return D;
  }
  function select(D, view) {
    const R = D.R,
      M = R.M,
      c = L.lod.cfg();
    for (const T of D.tubes) {
      const o = probesAt(R, T, T.now);
      let d = Infinity,
        seen = !view.viewProj;
      const VP = view.viewProj,
        pad = T.rad + 0.15;
      for (let p = 0; p < 15; p += 3) {
        const x = M[0] * o[p] + M[4] * o[p + 1] + M[8] * o[p + 2] + M[12],
          y = M[1] * o[p] + M[5] * o[p + 1] + M[9] * o[p + 2] + M[13],
          z = M[2] * o[p] + M[6] * o[p + 1] + M[10] * o[p + 2] + M[14];
        const ex = x - view.eye[0],
          ey = y - view.eye[1],
          ez = z - view.eye[2];
        d = Math.min(d, Math.hypot(ex, ey, ez) - T.rad);
        if (p === 6) {
          const a = T.rec.at;
          a[0] = x;
          a[1] = y;
          a[2] = z;
          a[3] = (T.S[T.rows - 1] - T.S[0]) / 2 + T.rad;
        }
        if (!seen) {
          const cx = VP[0] * ex + VP[4] * ey + VP[8] * ez + VP[12],
            cy = VP[1] * ex + VP[5] * ey + VP[9] * ez + VP[13],
            cw = VP[3] * ex + VP[7] * ey + VP[11] * ez + VP[15];
          const m = pad / view.tanY;
          if (cw > -pad && Math.abs(cx) < cw + m / view.aspect && Math.abs(cy) < cw + m) seen = true;
        }
      }
      T.bend = T.spec.drive ? T.spec.drive(bendOf(o)) : 0;
      if (cfg.bend != null) T.bend = cfg.bend;
      const k = L.lod.pxPerM(Math.max(d, 0.05), view) * (L.lod.LOD.softK || 1),
        opt = { bias: cfg.bias, farError: T.spec.farError };
      let l = cfg.off || (!seen && c.force == null) ? T.levels.length : L.lod.choose(T.errors, k, opt);
      if (cfg.force != null) l = cfg.force === 'base' ? T.levels.length : Math.min(T.levels.length, cfg.force);
      const free = !cfg.off && c.force == null && cfg.force == null,
        px = ((c.error || 1) * cfg.bias) / k;
      T.level = l;
      T.k = k;
      T.blend = L.lod.blendOf(T.errors, l, k, opt);
      const fade = cfg.fade && free ? 1 - sm(T.spec.fadeFrom, 0.97, px / T.spec.farError) : 1;
      if (Math.abs(fade - (T.fade ?? -1)) > 1e-3) D.dirty = true;
      T.fade = fade;
      T.far = !!T.low && free && seen && l === T.levels.length && px > T.spec.lowAt;
    }
  }
  /*                                                                                      */
  function fit(list) {
    const c = L.lod.cfg();
    if (c.force == null && cfg.force == null)
      for (const arm of [true, false]) {
        const all = [];
        for (const D of list)
          for (const T of D.tubes) if (T.level < T.levels.length && (T.spec.kind === 'arm') === arm) all.push(T);
        if (!all.length) continue;
        const own = all.find((T) => T.spec.budget)?.spec.budget;
        const cap =
          (own || (all[0].spec.cap ?? (arm ? cfg.budget : cfg.legBudget)) * 1.1) * Math.max(1, L.lod.LOD.softK || 1);
        if (!(cap > 0)) continue;
        const extra = (T) =>
          T.level < T.levels.length
            ? own
              ? T.levels[T.level].tris
              : Math.max(0, T.levels[T.level].tris - T.base.length / 3)
            : 0;
        let tot = all.reduce((s, T) => s + extra(T), 0);
        for (let n = 0; tot > cap && n < 40; n++) {
          let w = null;
          for (const T of all)
            if (T.level < T.levels.length - 1 && (!w || T.k / T.spec.weight < w.k / w.spec.weight)) w = T;
          if (!w) break;
          tot -= extra(w);
          w.level++;
          w.blend = 0;
          tot += extra(w);
        }
      }
    for (const D of list) {
      let key = '';
      for (const T of D.tubes) {
        T.sl =
          T.level >= T.levels.length
            ? T.level
            : L.lod.shadowLevel(
                T.level,
                T.levels.length,
                T.R.sleeve
                  ? cfg.formShadow
                  : T.R.legs
                    ? cfg.legLight?.fshadow || T.R.light?.fshadow || cfg.shadow
                    : cfg.shadow,
              );
        key += T.level + ':' + T.sl + (T.far ? 'f,' : ',');
      }
      if (key !== D.key) write(D, key);
    }
  }
  function write(D, key) {
    const h = D.h,
      o = D.out,
      v0 = h.v0;
    let n = 0;
    const tags = [];
    const put = (I) => {
      for (let i = 0; i < I.length; i++) o[n++] = I[i] + v0;
    };
    put(D.rest);
    for (const T of D.tubes) {
      const s = n,
        lv = T.levels[T.level];
      put(lv ? lv.I : T.far ? T.low : T.base);
      if (lv && T.x13) put(T.x13.idx);
      if (lv) tags.push({ start: h.i0 + s, count: n - s, level: T.level + (T.spec.first || 0), blend: T.blend });
      T.rec.drawn = lv ? lv.tris + (T.x13?.tris || 0) : 0;
      T.rec.level = lv ? T.level : -1;
      T.rec.thinned = T.far ? T.low.length / 3 : 0;
    }
    h.indexCount = n;
    Q.writeBuffer(D.scene.bs[2], h.i0 * 4, o, 0, n);
    const s0 = D.leanS ?? D.maxI;
    n = s0;
    put(D.rest);
    for (const T of D.tubes) {
      const lv = T.levels[T.sl];
      put(lv ? lv.I : T.far ? T.low : T.base);
      if (lv && T.x13 && T.sl === T.level) put(T.x13.idx);
    }
    h.lodShadow.first = h.i0 + D.maxI;
    h.lodShadow.count = n - s0;
    Q.writeBuffer(D.scene.bs[2], (h.i0 + D.maxI) * 4, o, s0, n - s0);
    L.lod.tag(D, tags);
    D.key = key;
    D.dirty = true;
  }
  function clayBase(D) {
    const on = !!cfg.clay && L.marker;
    if (on === !!D.clayBase) return;
    D.clayBase = on;
    const h = D.h,
      a = new Uint32Array(h.au.subarray(0, D.n0 * 8)),
      f = new Float32Array(a.buffer);
    for (let i = 0; i < D.n0; i++) {
      a[i * 8 + 3] = a[i * 8 + 7];
      if (on) f[i * 8 + 2] = clamp(f[i * 8 + 2] > 50 ? 0 : f[i * 8 + 2]) + 44;
    }
    Q.writeBuffer(D.scene.bs[1], h.v0 * 32, a);
    D.R.key = '';
    D.dirty = true;
  }
  const handle0 = api.handle,
    commit0 = api.commit,
    flush0 = api.flush,
    dispose0 = api.dispose;
  api.handle = (d, make) => {
    const h = handle0(d, make);
    if (!h?.ch?.S) return h;
    try {
      const R = h.ch,
        who = find(R);
      if (!who) return h;
      const D = grow(R, who);
      if (!D) return h;
      recs.push(D);
      R.denseSuit = D;
      const show0 = R.show;
      R.show = (...a) => {
        const r = show0(...a);
        if (r) D.f = a[4]?.f;
        if (r && h.visible && D.scene) {
          const view = L.lod.LOD.view;
          if (view) {
            try {
              clayBase(D);
              select(D, view);
              D.picked = true;
            } catch (e) {
              if (!D.failed) {
                D.failed = true;
                L.lod.warn('dense suit', e);
              }
            }
          }
          h.sphere[3] += 0.03;
        }
        return r;
      };
    } catch (e) {
      L.lod.warn('dense suit skipped', e);
    }
    return h;
  };
  const settle = () => {
    const list = recs.filter((D) => D.picked && D.h.visible && D.scene);
    for (const D of recs) {
      D.picked = false;
      if (!D.h.visible && D.key) {
        D.key = '';
        L.lod.tag(D, null);
      }
      if (!D.h.visible)
        for (const T of D.tubes) {
          T.rec.drawn = 0;
          T.rec.level = -1;
        }
    }
    if (list.length) fit(list);
    if (L.settle && recs.some((D) => D.sb)) {
      const f = L.settle;
      L.settle = null;
      try {
        f();
      } catch (e) {
        L.lod.warn('dense suit release', e);
      }
    }
  };
  L.lod.LOD.hooks.frame.push(settle);
  api.commit = (sc) => {
    commit0(sc);
    for (const D of recs) {
      const g = init(),
        h = D.h;
      D.scene = sc;
      D.key = '';
      D.dirty = true;
      D.clayBase = false;
      h.lodShadow.first = h.i0;
      h.lodShadow.count = D.baseCount;
      D.sb ||= buffer('tables', D.SU.byteLength, BU.STORAGE, D.SU);
      D.hb ||= buffer('relief', D.HM.byteLength, BU.STORAGE, D.HM);
      D.ub ||= buffer('params', D.slots * SLOT, BU.UNIFORM);
      D.pb ||= new ArrayBuffer(D.slots * SLOT);
      D.bg = device.createBindGroup({
        layout: g.lay,
        entries: [
          { binding: 0, resource: { buffer: D.ub, size: 192 } },
          ...[D.sb, D.hb, D.R.wb, sc.bs[0], sc.bs[1], sc.prev].map((b, i) => ({
            binding: i + 1,
            resource: { buffer: b },
          })),
        ],
      });
    }
  };
  api.flush = (enc) => {
    try {
      settle();
    } catch (e) {
      if (!frame) {
        frame = true;
        L.lod.warn('dense suit', e);
      }
    }
    const todo = [];
    for (const D of recs) {
      if (D.R.queued && D.h.visible) D.dirty = true;
      if (D.dirty && D.h.visible && D.bg && D.R.a) todo.push(D);
      D.h.nV = D.n0;
    }
    try {
      flush0(enc);
    } finally {
      for (const D of recs) D.h.nV = D.nV;
    }
    if (!todo.length) return;
    const f = L.lod.LOD.frame,
      sun = f?.sun?.dir || f?.sunDir || [0, 1, 0];
    let pass = null;
    for (const D of todo) {
      D.dirty = false;
      const M = D.R.M,
        h = D.h;
      let pose = null;
      const at = D.f ? (D.f.local ?? 0) + (REG?.trim?.[D.f.shot?.id] || 0) : -1;
      if (D.f && D.who.body?.state)
        try {
          pose = D.who.body.state(at).P;
        } catch {}
      const lx = M[0] * sun[0] + M[1] * sun[1] + M[2] * sun[2],
        ly = M[4] * sun[0] + M[5] * sun[1] + M[6] * sun[2],
        lz = M[8] * sun[0] + M[9] * sun[1] + M[10] * sun[2],
        ll = Math.hypot(lx, ly, lz) || 1;
      for (const T of D.tubes) {
        if (T.calmed && pose && T.level < T.levels.length && T.calmFor !== at)
          try {
            Q.writeBuffer(D.sb, (T.R.shape ? T.calmAt : T.rowAt) * 4, calmNow(T, pose, cfg));
            T.calmOk = true;
            T.calmFor = at;
          } catch (e) {
            T.calmOk = false;
            if (!D.failed) {
              D.failed = true;
              L.lod.warn('dense suit', e);
            }
          }
      }
      for (const T of D.tubes)
        for (const l of T.sl !== T.level ? [T.level, T.sl] : [T.level]) {
          const lv = T.levels[l];
          if (!lv) continue;
          const U = new Uint32Array(D.pb, lv.slot * SLOT, 48),
            F = new Float32Array(D.pb, lv.slot * SLOT, 48),
            m = T.R,
            main = l === T.level;
          U.set([
            lv.nc,
            lv.nr,
            h.v0 + lv.v,
            h.v0 - D.scene.defBase + lv.v,
            T.cols,
            T.rows,
            T.cage,
            lv.co,
            lv.ro,
            lv.map,
            m.w,
            m.h,
            D.R.G.n,
            h.v0,
            T.calmAt,
            T.rowAt,
          ]);
          const fade = T.fade ?? 1;
          const calm = T.calmed && T.calmOk ? cfg.calm * fade : 0;
          const mark = L.marker
            ? fade < 0.35 && !cfg.clay
              ? 0
              : 8 + 4 * Math.min(l + (T.spec.first || 0), 3) + (cfg.clay ? 20 : 0)
            : 0;
          F.set(
            [
              cfg.gain * fade,
              T.bend,
              T.bend,
              main ? cfg.normals : 0,
              m.dx,
              m.dy,
              main ? 0 : cfg.sink * fade,
              calm,
              lx / ll,
              ly / ll,
              lz / ll,
              mark,
              cfg.clay ? 1 : cfg.share,
              fade,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
            ],
            16,
          );
          const sp = T.spec;
          if (m.sleeve) {
            const E = T.calmT,
              bend = cfg.bend ?? (E && T.calmOk ? sp.drive(E.bend) : T.bend);
            const mapped = L.maps && !cfg.clay;
            F.set([cfg.gain * (sp.gain ?? 1) * fade, bend, bend, main && !mapped ? cfg.formNormals : 0], 16);
            F[22] = main ? 0 : cfg.formSink * fade;
            F[27] = mapped ? 100 : mark;
            F.set(
              [
                mapped ? 0 : 1,
                fade,
                1,
                cfg.formRoom,
                sp.stop ?? 9,
                sp.grow ?? 1,
                E?.w1 || 0,
                E?.w2 || 0,
                m.rect[1] + m.dy / 2,
                m.dy,
                sp.growAll ?? 1,
                fade,
                0,
                sp.up || 0,
                sp.clear || 0,
                sp.shade ?? 1,
              ],
              28,
            );
          } else if (m.legs) {
            const c = { ...m.light, ...cfg.legLight };
            F.set([cfg.gain * (sp.gain ?? 1) * fade, 0, 0, main ? c.fnorm : 0], 16);
            F[22] = 0;
            F.set(
              [1, fade, 2, c.froom, c.fcast, c.fdir, c.freach, c.fbias, c.fcap, c.flift, 0, c.fsoft, 0, c.fcav, 0, 0],
              28,
            );
            if (m.slot >= 0) {
              F[19] = 0;
              F[32] = 0;
              F[27] = 0;
              F[22] = main ? 0 : (c.fsink ?? 0.003) * fade;
              F[40] = 200 + 2 * (m.slot * 33 + Math.round(32 * sm(m.leave ?? 0.3, 1, fade)));
            }
          } else if (sp.gain != null) F[16] *= sp.gain;
          pass ||= ((p) => (p.setPipeline(gpu.pipe), p))(enc.beginComputePass({ label: 'dense suit' }));
          pass.setBindGroup(0, D.bg, [lv.slot * SLOT]);
          const wg = Math.ceil(lv.cnt / 64);
          pass.dispatchWorkgroups(Math.min(wg, 65535), Math.ceil(wg / 65535));
          if (main && T.x13) {
            const X = T.x13,
              XU = new Uint32Array(D.pb, X.slot * SLOT, 48);
            XU.set(U);
            XU[0] = X.n;
            XU[1] = 0;
            XU[2] = h.v0 + X.v;
            XU[3] = h.v0 - D.scene.defBase + X.v;
            XU[7] = X.tab;
            pass.setBindGroup(0, D.bg, [X.slot * SLOT]);
            const xg = Math.ceil(X.n / 64);
            pass.dispatchWorkgroups(Math.min(xg, 65535), Math.ceil(xg / 65535));
          }
        }
      Q.writeBuffer(D.ub, 0, D.pb);
    }
    pass?.end();
  };
  api.dispose = () => {
    for (const D of recs) L.lod.tag(D, null);
    const hk = L.lod.LOD.hooks.frame,
      hi = hk.indexOf(settle);
    if (hi >= 0) hk.splice(hi, 1);
    owned.forEach((b) => b.destroy());
    owned.length = 0;
    recs.length = 0;
    dispose0();
  };
  return {
    recs,
    /*                                                                                    */
    release() {
      let n = 0;
      const seen = new Set();
      for (const D of recs) {
        if (!D.sb) continue;
        if (D.SU) {
          n += D.SU.byteLength + D.HM.byteLength;
          globalThis.__mf?.(D.SU, D.HM);
          D.SU = D.HM = null;
        }
        for (const T of D.tubes) {
          if (T.calmT && !T.R.shape && T.calmT.tab) {
            n += T.calmT.tab.byteLength + T.calmT.Q.byteLength;
            T.calmT.tab = T.calmT.Q = null;
          }
          for (const R of [T.R, T.spec.relief]) {
            if (!R || seen.has(R)) continue;
            seen.add(R);
            for (const k in R.packed || {}) n += R.packed[k].byteLength;
            for (const k of ['H', 'B', 'du', 'dv', 'tex'])
              if (R[k]?.byteLength) {
                n += R[k].byteLength;
                R[k] = null;
              }
            R.packed = null;
          }
          T.spec.cover = null;
        }
      }
      return n;
    },
    touch() {
      for (const D of recs) {
        D.dirty = true;
        for (const T of D.tubes) T.calmFor = null;
      }
    },
    remap(fn) {
      for (const D of recs) {
        for (const T of D.tubes) {
          const R = fn(T);
          if (!R || R.w !== T.R.w || R.h !== T.R.h) continue;
          T.R = R;
          T.calmFor = null;
          if (T.calmed) {
            T.calmT = calmTable(T, D.who.body, cfg);
            if (D.sb) Q.writeBuffer(D.sb, T.calmAt * 4, T.calmT.tab);
          }
          for (const lv of T.levels) {
            if (D.HM) packMap(R, lv.edge, D.HM, lv.map);
            else if (D.hb) {
              const o = new Uint32Array(R.w * R.h);
              packMap(R, lv.edge, o, 0);
              Q.writeBuffer(D.hb, lv.map * 4, o);
            }
          }
        }
        if (D.hb && D.HM) Q.writeBuffer(D.hb, 0, D.HM);
        D.dirty = true;
      }
    },
  };
}
