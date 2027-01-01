//
//
//
import { EYE } from './layout.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

//
export const LOOK = {
  dark: 0.9, //
  cast: 1.4, //
  reach: 16,
  lip: 0.5, //
  tilt: 0.3,
  form: 0.5,
  fform: 0.8,
  floor: 0.3, //
  hold: 0.8, //
  chip: 2.5,
  edge: 6, //
  soft: 2,
  move: 1,
  push: 1,
  tree: [2, 6],
};

export function camera() {
  const F = norm(sub(EYE.target, EYE.position)),
    R = norm(cross(F, [0, 1, 0])),
    U = cross(R, F);
  return { e: EYE.position, F, R, U, k: 540 / Math.tan((EYE.fovY * Math.PI) / 360) };
}

function blur(a, W, r) {
  if (r < 1) return a;
  const t = new Float32Array(a.length),
    o = new Float32Array(a.length),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < W; j++) {
    let s = 0;
    const b = j * W;
    for (let i = -r; i <= r; i++) s += a[b + cl(i, 0, W - 1)];
    for (let i = 0; i < W; i++) {
      t[b + i] = s * k;
      s += a[b + Math.min(W - 1, i + r + 1)] - a[b + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < W; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += t[cl(j, 0, W - 1) * W + i];
    for (let j = 0; j < W; j++) {
      o[j * W + i] = s * k;
      s += t[Math.min(W - 1, j + r + 1) * W + i] - t[Math.max(0, j - r) * W + i];
    }
  }
  return o;
}
function dist(m, W) {
  const d = new Float32Array(W * W);
  for (let k = 0; k < d.length; k++) d[k] = m[k] ? 1e9 : 0;
  const up = (k, q, c) => {
    if (d[q] + c < d[k]) d[k] = d[q] + c;
  };
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!d[k]) continue;
      if (i > 0) up(k, k - 1, 1);
      if (j > 0) {
        up(k, k - W, 1);
        if (i > 0) up(k, k - W - 1, 1.41);
        if (i < W - 1) up(k, k - W + 1, 1.41);
      }
    }
  for (let j = W - 1; j >= 0; j--)
    for (let i = W - 1; i >= 0; i--) {
      const k = j * W + i;
      if (!d[k]) continue;
      if (i < W - 1) up(k, k + 1, 1);
      if (j < W - 1) {
        up(k, k + W, 1);
        if (i > 0) up(k, k + W - 1, 1.41);
        if (i < W - 1) up(k, k + W + 1, 1.41);
      }
    }
  return d;
}

//
export function survey(S, pc, set, trees, clear, look, G = 128) {
  const K = camera(),
    [bx, by, bs] = S.box,
    sc = G / bs,
    n = G * G;
  const proj = (x, y, z, o) => {
    const a = x - K.e[0],
      b = y - K.e[1],
      c = z - K.e[2],
      d = a * K.F[0] + b * K.F[1] + c * K.F[2];
    o[0] = (960 + ((a * K.R[0] + b * K.R[1] + c * K.R[2]) / d) * K.k - bx) * sc;
    o[1] = (540 - ((a * K.U[0] + b * K.U[1] + c * K.U[2]) / d) * K.k - by) * sc;
    o[2] = d;
    return o;
  };
  const D = new Float32Array(n).fill(1e9),
    Gr = new Float32Array(n),
    L = new Float32Array(n);
  const P = pc.pos,
    I = pc.idx,
    uv = pc.uv,
    A = pc.atlas,
    nv = P.length / 3,
    Q = new Float32Array(nv * 3),
    o = [0, 0, 0];
  for (let i = 0; i < nv; i++) {
    proj(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o);
    Q[i * 3] = o[0];
    Q[i * 3 + 1] = o[1];
    Q[i * 3 + 2] = o[2];
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      ax = Q[a * 3],
      ay = Q[a * 3 + 1],
      bx2 = Q[b * 3],
      by2 = Q[b * 3 + 1],
      cx = Q[c * 3],
      cy = Q[c * 3 + 1];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx2, cx))),
      x1 = Math.min(G - 1, Math.floor(Math.max(ax, bx2, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by2, cy))),
      y1 = Math.min(G - 1, Math.floor(Math.max(ay, by2, cy)));
    if (x0 > x1 || y0 > y1) continue;
    let g = 0,
      l = 0.8;
    if (uv && A?.lit) {
      const q = (cl((uv[a * 2 + 1] * A.h) | 0, 0, A.h - 1) * A.w + cl((uv[a * 2] * A.w) | 0, 0, A.w - 1)) * 4;
      l = A.lit[q + 2] / 255;
      if (A.aux) g = ss(0.3, 0.7, A.aux[q + 3] / 255);
      if (A.col) g = Math.max(g, ss(0.02, 0.1, (A.col[q + 1] - Math.max(A.col[q], A.col[q + 2])) / 255));
    }
    const put = (k, d) => {
      if (d < D[k]) {
        D[k] = d;
        Gr[k] = g;
        L[k] = l;
      }
    };
    if (ax >= 0 && ay >= 0 && ax < G && ay < G) put((ay | 0) * G + (ax | 0), Q[a * 3 + 2]);
    const det = (bx2 - ax) * (cy - ay) - (cx - ax) * (by2 - ay);
    if (Math.abs(det) < 1e-6 || (x0 === x1 && y0 === y1)) continue;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const px = i + 0.5 - ax,
          py = j + 0.5 - ay,
          w1 = (px * (cy - ay) - (cx - ax) * py) / det,
          w2 = ((bx2 - ax) * py - px * (by2 - ay)) / det,
          w0 = 1 - w1 - w2;
        if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02)
          put(j * G + i, w0 * Q[a * 3 + 2] + w1 * Q[b * 3 + 2] + w2 * Q[c * 3 + 2]);
      }
  }
  //
  let on = Uint8Array.from(D, (d) => (d < 1e8 ? 1 : 0));
  const inside = on.slice();
  let mean = 0,
    cnt = 0;
  for (let k = 0; k < n; k++)
    if (on[k]) {
      mean += D[k];
      cnt++;
    }
  if (!cnt) return null;
  mean /= cnt;
  for (let pass = 0; pass < 40; pass++) {
    const nx = on.slice();
    let any = false;
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const k = j * G + i;
        if (on[k]) continue;
        let s = 0,
          g = 0,
          l = 0,
          c = 0;
        const take = (q) => {
          if (on[q]) {
            s += D[q];
            g += Gr[q];
            l += L[q];
            c++;
          }
        };
        if (i > 0) take(k - 1);
        if (i < G - 1) take(k + 1);
        if (j > 0) take(k - G);
        if (j < G - 1) take(k + G);
        if (c) {
          D[k] = s / c;
          Gr[k] = g / c;
          L[k] = l / c;
          nx[k] = 1;
          any = true;
        }
      }
    on = nx;
    if (!any) break;
  }
  for (let k = 0; k < n; k++)
    if (!on[k]) {
      D[k] = mean;
      L[k] = 0.8;
    }
  const mpp = mean / K.k,
    cell = mpp / sc; //
  const world = (i, j, d) => {
    const x = (bx + (i + 0.5) / sc - 960) / K.k,
      y = (540 - by - (j + 0.5) / sc) / K.k;
    return [0, 1, 2].map((a) => K.e[a] + (K.F[a] + K.R[a] * x + K.U[a] * y) * d);
  };
  //
  const free = new Uint8Array(n).fill(1);
  const mark = (x, y, z, r) => {
    proj(x, y, z, o);
    const R = Math.max(0.8, r / cell);
    for (let j = Math.max(0, Math.floor(o[1] - R)); j <= Math.min(G - 1, Math.ceil(o[1] + R)); j++)
      for (let i = Math.max(0, Math.floor(o[0] - R)); i <= Math.min(G - 1, Math.ceil(o[0] + R)); i++) {
        const k = j * G + i;
        if ((i + 0.5 - o[0]) ** 2 + (j + 0.5 - o[1]) ** 2 <= R * R && Math.abs(o[2] - D[k]) < 12) free[k] = 0;
      }
  };
  for (let t = 0; t < trees.length; t += 3) mark(trees[t], trees[t + 1], trees[t + 2], look.tree[0]);
  for (const q of set.pieces || [])
    if (q !== pc && q.pos && /scrub|plant|bush/i.test(q.name || ''))
      for (let i = 0; i < q.pos.length; i += 45) mark(q.pos[i], q.pos[i + 1], q.pos[i + 2], 1.2);
  const near = dist(free, G),
    Gb = blur(Gr, G, 2),
    Lb = blur(blur(L, G, 2), G, 2);
  const room = new Float32Array(n),
    bare = new Float32Array(n);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const k = j * G + i;
      const box = ss(1, 8, Math.min(i, j, G - 1 - i, G - 1 - j));
      let c = 1;
      if (clear && box > 0) {
        const w = world(i, j, D[k]);
        c = clear(w[0], w[1], w[2]);
      }
      bare[k] = box * c * (1 - 0.8 * ss(0.4, 0.8, Gb[k]));
      room[k] = box * c * ss(0, look.tree[1], near[k] * cell);
    }
  const mid = norm(sub(world(G / 2, G / 2, mean), K.e));
  return { G, K, D, L: Lb, room: blur(room, G, 1), bare: blur(bare, G, 1), inside, mpp, mid, near };
}

//
//
function outline(pts, chip, r) {
  const Q = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      c = chip > 0 ? Math.max(1, Math.round(l / 20)) : 1;
    for (let s = 0; s < c; s++) {
      const f = s / c,
        o = s ? (r() * 2 - 1) * chip : 0;
      Q.push([a[0] + (b[0] - a[0]) * f - ((b[1] - a[1]) / l) * o, a[1] + (b[1] - a[1]) * f + ((b[0] - a[0]) / l) * o]);
    }
  }
  const nq = Q.length,
    E = new Float32Array(nq * 5),
    box = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i < nq; i++) {
    const a = Q[i],
      b = Q[(i + 1) % nq],
      ex = b[0] - a[0],
      ey = b[1] - a[1];
    E.set([a[0], a[1], ex, ey, 1 / (ex * ex + ey * ey || 1)], i * 5);
    box[0] = Math.min(box[0], a[0]);
    box[1] = Math.min(box[1], a[1]);
    box[2] = Math.max(box[2], a[0]);
    box[3] = Math.max(box[3], a[1]);
  }
  const sd = (x, y, o) => {
    let d2 = 1e9,
      ins = false;
    for (let e = 0; e < nq * 5; e += 5) {
      const px = E[e],
        py = E[e + 1],
        ex = E[e + 2],
        ey = E[e + 3],
        wx = x - px,
        wy = y - py;
      const t = cl((wx * ex + wy * ey) * E[e + 4], 0, 1),
        dx = wx - ex * t,
        dy = wy - ey * t,
        q = dx * dx + dy * dy;
      if (q < d2) {
        d2 = q;
        o[0] = dx;
        o[1] = dy;
      }
      if (py > y !== py + ey > y && x < px + (ex * wy) / ey) ins = !ins;
    }
    const d = Math.sqrt(d2) || 1e-6;
    o[0] /= d;
    o[1] /= d;
    return ins ? d : -d;
  };
  return { sd, box };
}

export function carve(S, sv, look, W = 512) {
  look = { ...look, ...(S.look || {}) };
  const [bx, by, bs] = S.box,
    sc = W / bs,
    n = W * W,
    G = sv.G,
    F = () => new Float32Array(n);
  const at = (A, i, j) => {
    const fx = cl(((i + 0.5) / W) * G - 0.5, 0, G - 1.001),
      fy = cl(((j + 0.5) / W) * G - 0.5, 0, G - 1.001),
      x = fx | 0,
      y = fy | 0,
      a = fx - x,
      b = fy - y,
      k = y * G + x;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + G] * (1 - a) + A[k + G + 1] * a) * b;
  };
  const H = F(),
    MV = F(),
    IN = F(),
    SHD = F(),
    PX = F(),
    PY = F(),
    TU = F(),
    TV = F(),
    LIP = F(),
    EDGE = F(),
    CAST = F().fill(1),
    DK = F(),
    FL = F(),
    CUT = F();
  const kl = Math.hypot(S.key[0], S.key[1]),
    kx = S.key[0] / kl,
    ky = S.key[1] / kl;
  const r = rng(91),
    o2 = [0, 0];
  const each = (box, pad, fn) => {
    const i0 = Math.max(0, Math.floor((box[0] - pad - bx) * sc)),
      i1 = Math.min(W - 1, Math.ceil((box[2] + pad - bx) * sc)),
      j0 = Math.max(0, Math.floor((box[1] - pad - by) * sc)),
      j1 = Math.min(W - 1, Math.ceil((box[3] + pad - by) * sc));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn(bx + (i + 0.5) / sc, by + (j + 0.5) / sc, j * W + i);
  };
  for (const m of S.masses) {
    const { sd, box } = outline(m.p, m.chip ?? look.chip, r),
      E = m.edge ?? look.edge,
      pad = E + 4;
    const gx = m.b[0] - m.a[0],
      gy = m.b[1] - m.a[1],
      gl = gx * gx + gy * gy || 1,
      gn = Math.sqrt(gl),
      mv = m.move ?? 1;
    let fx = 0,
      fy = 0;
    if (m.f) {
      const fl = Math.hypot(m.f[2] - m.f[0], m.f[3] - m.f[1]);
      fx = (m.f[2] - m.f[0]) / fl;
      fy = (m.f[3] - m.f[1]) / fl;
    }
    each(box, pad, (x, y, k) => {
      const d = sd(x, y, o2);
      if (d < -pad) return;
      const q = cl(((x - m.a[0]) * gx + (y - m.a[1]) * gy) / gl, 0, 1);
      let h = m.lo + (m.hi - m.lo) * q,
        s = m.s ?? 0,
        tu = (-gx / gn) * 0.6,
        tv = (-gy / gn) * 0.6;
      if (m.f) {
        //
        const w = fx * (y - m.f[1]) - fy * (x - m.f[0]) + 1.0 * Math.sin((fx * x + fy * y) * 0.17);
        s = m.f[5] + (m.f[4] - m.f[5]) * ss(-(look.ridge ?? 1), look.ridge ?? 1, w);
        h -= Math.abs(w) * sv.mpp * (m.roof ?? 0.15);
        const sg = w > 0 ? 1 : -1;
        tu = -fy * sg;
        tv = fx * sg;
      }
      const e = cl(d / E + 0.5, 0, 1),
        v = h * e,
        hc = (m.lo + (m.hi - m.lo) * q) * cl(d / 2 + 0.5, 0, 1);
      if (Math.abs(d) < E + 2 && mv !== 0) EDGE[k] = 1;
      if (m.cut) {
        H[k] = Math.min(H[k], -hc);
        CUT[k] = Math.max(CUT[k], cl(d / 3 + 0.5, 0, 1));
        if (d > 0) MV[k] = Math.min(MV[k], -v * mv);
        return;
      }
      if (hc > H[k] && m.cast !== 0) {
        H[k] = hc;
        CAST[k] = m.cast ?? 1;
        DK[k] = m.dark ?? look.dark;
      }
      const vm = m.mh ? (m.mh[0] + (m.mh[1] - m.mh[0]) * q) * e : v * mv;
      if (Math.abs(vm) > Math.abs(MV[k])) MV[k] = vm;
      const c = cl(d / (m.feather ?? look.feather ?? 1.5) + 0.5, 0, 1);
      if (c > 0) {
        IN[k] = Math.max(IN[k], c);
        SHD[k] += (s - SHD[k]) * c;
        TU[k] = tu * c;
        TV[k] = tv * c;
        FL[k] = m.flank ? c : FL[k] * (1 - c);
        LIP[k] = c * ss(5, 1.5, d) * ss(0.1, 0.6, -(o2[0] * kx + o2[1] * ky)) * (m.lip ?? 1);
      }
    });
  }
  //
  for (const m of S.steps || []) {
    const { sd, box } = outline(m.p, 0, r),
      E = m.edge ?? 6;
    //
    const gx = m.b[0] - m.a[0],
      gy = m.b[1] - m.a[1],
      gl = gx * gx + gy * gy;
    each(box, E, (x, y, k) => {
      const d = sd(x, y, o2);
      if (d < -E) return;
      const e = ss(-E, E, d) * (1 - ss(0, 1, ((x - m.a[0]) * gx + (y - m.a[1]) * gy) / gl));
      PX[k] += m.d[0] * e;
      PY[k] += m.d[1] * e;
      if (Math.abs(d) < E + 2) EDGE[k] = 1;
    });
  }
  //
  const SH = F(),
    SD = F(),
    steps = Math.ceil((look.reach / sv.mpp) * sc),
    rise = sv.mpp / sc / look.cast;
  let a0 = W,
    a1 = 0,
    b0 = W,
    b1 = 0;
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++)
      if (H[j * W + i] !== 0) {
        if (i < a0) a0 = i;
        if (i > a1) a1 = i;
        if (j < b0) b0 = j;
        b1 = j;
      }
  const ox = Int32Array.from({ length: steps }, (_, t) => Math.round(kx * (t + 1))),
    oy = Int32Array.from({ length: steps }, (_, t) => Math.round(ky * (t + 1)));
  for (let j = b0; j < Math.min(W, b1 + steps); j++)
    for (let i = a0; i < Math.min(W, a1 + steps); i++) {
      const k = j * W + i,
        h0 = H[k];
      let o = 0;
      for (let t = 0; t < steps; t++) {
        const x = i + ox[t],
          y = j + oy[t];
        if (x < 0 || y < 0 || (h0 >= 0 && (x < a0 || y < b0))) break;
        const q = y * W + x;
        if (H[q] <= h0) continue;
        const e = H[q] - h0 - (rise * (t + 1)) / CAST[q];
        if (e > 0) {
          const v = Math.min(1, e / ((look.pen ?? 0.35) * (1 + t / 40)));
          if (v > o) {
            o = v;
            SD[k] = DK[q];
            if (o >= 1) break;
          }
        }
      }
      SH[k] = o;
    }
  const Hs = blur(MV, W, look.soft ?? 1),
    SHs = blur(SH, W, look.ssoft ?? 1),
    PXs = blur(PX, W, 2),
    PYs = blur(PY, W, 2);
  const out = {
    h: F(),
    px: F(),
    py: F(),
    dep: F(),
    tone: F(),
    cav: F(),
    occ: F(),
    form: F(),
    tu: F(),
    tv: F(),
    m: F(),
    fine: F(),
  };
  const act = F(),
    vis = S.seen || [0, 0, 9999, 9999],
    V = F();
  let sum = 0,
    wsum = 0,
    wlit = 0;
  //
  const seen = (v) => (v < 0 ? 1 + 0.75 * v : 1 + 0.12 * v);
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const room = at(sv.room, i, j),
        bare = at(sv.bare, i, j),
        L = at(sv.L, i, j),
        light = look.floor + (1 - look.floor) * ss(0.1, 0.6, L);
      out.dep[k] = at(sv.D, i, j);
      out.h[k] = Hs[k] * room * look.move;
      out.px[k] = PXs[k] * room * look.push;
      out.py[k] = PYs[k] * room * look.push;
      const fl = FL[k] > 0.5,
        o = SHs[k] * (SD[k] || look.dark);
      let v = SHD[k] + look.lip * LIP[k] * light * (1 - SHs[k]);
      v = fl ? v - o * 1.6 : Math.min(v, -o * light, -(look.cut ?? 0.5) * CUT[k]);
      V[k] = cl(v, -1, 1) * bare;
      out.form[k] = (fl ? look.fform : look.form) * Math.max(IN[k], SHs[k], CUT[k]) * bare;
      out.tu[k] = TU[k] * look.tilt * bare;
      out.tv[k] = -TV[k] * look.tilt * bare;
      out.m[k] = bare;
      act[k] =
        IN[k] > 0 ||
        CUT[k] > 0 ||
        SHs[k] > 0 ||
        Math.abs(out.h[k]) > 0.05 ||
        Math.abs(out.px[k]) + Math.abs(out.py[k]) > 0.05
          ? 1
          : 0;
      out.fine[k] = EDGE[k] && room > 0.1 ? 1 : 0;
    }
  const near = blur(act, W, Math.round(20 * sc));
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      out.m[k] *= ss(0, 0.5, near[k]);
      const x = bx + i / sc,
        y = by + j / sc;
      if (
        out.m[k] > 0 &&
        x > vis[0] &&
        x < vis[2] &&
        y > vis[1] &&
        y < vis[3] &&
        sv.inside[(((j * G) / W) | 0) * G + (((i * G) / W) | 0)]
      ) {
        const w = 0.2 + at(sv.L, i, j);
        sum += w * (FL[k] > 0.5 ? 1 + V[k] : seen(V[k]));
        wsum += w;
        if (V[k] > -0.1 && FL[k] <= 0.5) wlit += w * out.m[k];
      }
    }
  //
  const lift = (wlit > 0 ? cl(((wsum - sum) * look.hold) / wlit / 0.12, 0, look.most ?? 1.3) : 0) + (S.lift ?? 0);
  out.g = lift;
  for (let k = 0; k < n; k++) {
    const v = V[k];
    if (FL[k] > 0.5) {
      //
      const u = Math.max(0, v),
        d = Math.max(0, -v);
      out.tone[k] = u > 0 ? 3 * u : -0.7 * d;
      out.cav[k] = 0.9 * u - 0.5 * d;
      out.occ[k] = d;
      out.tu[k] = -0.8 * u;
      out.tv[k] = 1.3 * u;
      continue;
    }
    if (v < 0) {
      const d = -v,
        e = ss(-0.15, 0, v);
      out.tone[k] = (1 - 0.8 * d) * (1 + 0.5 * lift * out.m[k] * e) - 1;
      out.cav[k] = -0.55 * d;
      out.occ[k] = Math.min(1, 1.05 * d);
    } else {
      const u = v + lift * out.m[k];
      out.tone[k] = Math.min(2.5, 0.5 * u + 0.25 * u * u);
      out.cav[k] = Math.min(0.8, 0.4 * u);
    }
  }
  out.live = near;
  out.fine = blur(out.fine, W, 3);
  return out;
}
