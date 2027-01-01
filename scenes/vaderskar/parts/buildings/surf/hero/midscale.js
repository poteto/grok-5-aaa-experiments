import { rnd, cl, ss, mix, nz } from './noise.js';
import * as C2 from './compose2.js';

const CH_T = [0.03, -0.04, -0.13];
const HB_R = {
  amp: 1.6,
  flat: 0,
  tone: 0.12,
  group: 0.4,
  course: 0.4,
  wash: 0.6,
  moss: 0.55,
  patch: 0.45,
  lich: 0.4,
  warm: 1,
  lift: 0.11,
  trim: [0.07, 0, -0.06],
};
export const LOOK = {
  wall: { tone: 0.12, group: 0.4, groups: 0.55, fade: 0.34, rich: 0.34, run: 0.9, runs: 1.1, damp: 0.28, grain: 0.13 },
  tiles: { tone: 0.14, course: 0.3, group: 0.28, moss: 0.5, lich: 0.45, patch: 0.36, wash: 0.45, flat: 0.35 },
  metal: {
    amp: 1.15,
    sheet: 0.28,
    streak: 0.95,
    dirt: 0.8,
    chalk: 0.55,
    swap: 0.5,
    lich: 0.6,
    lift: 0.12,
    trim: [0.13, -0.06, 0.12],
  },
  deck: { tone: 0.5, group: 0.5, walk: 0.55, damp: 0.45, grain: 0.2, lift: 0.15, trim: [0.06, 0, -0.05] },
  faces: {
    'chapel:31': { amp: 1.15, lift: -0.02, trim: CH_T },
    'chapel:32': { amp: 1.2, lift: -0.02, trim: CH_T },
    'chapel:33': { amp: 1.25, trim: CH_T },
    'chapel:34': { amp: 1.25, trim: CH_T },
    'chapel:9': { amp: 1.35, course: 0.38, group: 0.36, lift: 0.08, trim: [0.08, -0.02, -0.02] },
    'chapel:8': { amp: 1.0, lift: 0.06, trim: [0.08, -0.02, -0.02] },
    'cottage-east:5': { amp: 0.6 },
    'cottage-east:21': { amp: 0.8 },
    'cottage-east:22': { amp: 0.8 },
    'boathouse-red:11': { amp: 1.5, top: 0.45, low: 0.8, run: 1.0, lift: -0.04 },
    'boathouse-red:12': { amp: 1.8, run: 1.0 },
    'boathouse-h1:41': { amp: 1.7, run: 0.78, lift: 0.03 },
    'boathouse-h1:42': { amp: 1.75, run: 0.78, lift: 0.03 },
    'boathouse-h2:51': { amp: 1.8, run: 0.8 },
    'boathouse-h1:14': HB_R,
    'boathouse-h2:17': HB_R,
  },
};

const gs = (i, k, s) => cl((rnd(i, k, s) + rnd(i, k + 401, s) + rnd(i, k + 802, s) - 1.5) * 1.3, -1, 1);
const hashOf = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 9973;
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const at = (P, x, y, z = 0) => [0, 1, 2].map((a) => P.o[a] + P.U[a] * x + P.V[a] * y + P.N[a] * z);

function topAt(P, x) {
  const T = P.topPts;
  if (!T || T.length < 2) return P.h;
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) {
      const a = T[i - 1],
        b = T[i];
      return mix(a[1], b[1], (x - a[0]) / Math.max(b[0] - a[0], 1e-4));
    }
  return T[T.length - 1][1];
}

export function context(env) {
  const cams = [];
  try {
    for (const s of (env.ctx && env.ctx.shots) || []) {
      const c = s.mid || (env.ctx.camera && s.t1 > s.t0 ? env.ctx.camera((s.t0 + s.t1) / 2) : null);
      if (c && c.position && c.target)
        cams.push({ p: Array.from(c.position), t: Array.from(c.target), fov: c.fovY || 40 });
    }
  } catch {}
  const by = new Map();
  for (const P of env.panels)
    if (!P.level && (P.wall || P.roof) && P.o && P.N) {
      let L = by.get(P.obj);
      if (!L) by.set(P.obj, (L = []));
      L.push(P);
    }
  return { cams, by, sun: env.sun ? Array.from(env.sun) : null };
}

function blocked(L, self, o, d, far = 1e9) {
  for (const Q of L) {
    if (Q === self) continue;
    const dn = dot(d, Q.N);
    if (Math.abs(dn) < 1e-4) continue;
    const t = dot(sub(Q.o, o), Q.N) / dn;
    if (t < 0.02 || t > far) continue;
    const h = [o[0] + d[0] * t - Q.o[0], o[1] + d[1] * t - Q.o[1], o[2] + d[2] * t - Q.o[2]];
    const x = dot(h, Q.U),
      y = dot(h, Q.V);
    if (x > 0 && x < Q.w && y > 0 && y < (Q.wall ? topAt(Q, x) : Q.h)) return true;
  }
  return false;
}

function viewOf(P, X) {
  const out = { su: 1, sv: 1, cam: null, L: [], sun: null };
  if (!X || !P.o || !P.U) return out;
  out.L = X.by.get(P.obj) || [];
  out.sun = X.sun;
  const c = at(P, P.w / 2, P.h / 2);
  let best = 1e9;
  for (const k of X.cams) {
    const d = sub(k.p, c),
      l = Math.hypot(...d);
    if (l > 80 || l < 1) continue;
    const n = d.map((v) => v / l),
      f = sub(k.t, k.p),
      fl = Math.hypot(...f) || 1;
    if (-dot(n, f) / fl < Math.cos(Math.min(1.2, (k.fov * Math.PI) / 180))) continue;
    if (dot(n, P.N) < 0.02 || l >= best) continue;
    best = l;
    out.cam = k.p;
    const u = dot(n, P.U),
      v = dot(n, P.V);
    out.su = cl(1 / Math.sqrt(Math.max(1 - u * u, 0.01)), 1, 4);
    out.sv = cl(1 / Math.sqrt(Math.max(1 - v * v, 0.01)), 1, 4);
  }
  return out;
}

function grid(P, f, cell = 0.25) {
  const nx = Math.max(2, Math.ceil(P.w / cell) + 1),
    ny = Math.max(2, Math.ceil(P.h / cell) + 1),
    A = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) A[j * nx + i] = f(at(P, (i / (nx - 1)) * P.w, (j / (ny - 1)) * P.h, 0.08));
  return (x, y) => {
    const fx = cl(x / P.w) * (nx - 1.001),
      fy = cl(y / P.h) * (ny - 1.001),
      i = fx | 0,
      j = fy | 0,
      u = fx - i,
      v = fy - j,
      k = j * nx + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + nx], A[k + nx + 1], u), v);
  };
}

function seenMask(M, P, V) {
  if (!V.cam || V.L.length < 2) return null;
  const g = grid(P, (o) => {
    const d = sub(V.cam, o),
      l = Math.hypot(...d);
    return blocked(
      V.L,
      P,
      o,
      d.map((v) => v / l),
      l,
    )
      ? 0
      : 1;
  });
  const S = new Uint8Array(M.w * M.h);
  let on = 0,
    all = 0;
  for (let j = 0; j < M.h; j++)
    for (let i = 0; i < M.w; i++) {
      const k = j * M.w + i;
      if (M.ID[k] < 0) continue;
      all++;
      if (g(M.x0 + (i + 0.5) / M.ppm, M.y0 + (j + 0.5) / M.ppm) > 0.5) {
        S[k] = 1;
        on++;
      }
    }
  return on > all * 0.25 && on < all * 0.97 ? S : null;
}

function piecesOf(M) {
  const { w, h, ID, Z, ppm, x0, y0 } = M;
  let n = 0;
  for (let k = 0; k < ID.length; k++) if (ID[k] >= n) n = ID[k] + 1;
  const L = Array.from({ length: n }, (_, id) => ({ id, i0: 1e9, i1: -1, j0: 1e9, j1: -1, n: 0, z: 0 }));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const p = L[id];
      p.n++;
      p.z += Z ? Z[k] : 0;
      if (i < p.i0) p.i0 = i;
      if (i > p.i1) p.i1 = i;
      if (j < p.j0) p.j0 = j;
      if (j > p.j1) p.j1 = j;
    }
  for (const p of L) {
    if (!p.n) continue;
    p.x0 = x0 + p.i0 / ppm;
    p.x1 = x0 + (p.i1 + 1) / ppm;
    p.y0 = y0 + p.j0 / ppm;
    p.y1 = y0 + (p.j1 + 1) / ppm;
    p.cx = (p.x0 + p.x1) / 2;
    p.cy = (p.y0 + p.y1) / 2;
    p.w = p.x1 - p.x0;
    p.h = p.y1 - p.y0;
    p.z /= p.n;
  }
  return L;
}

function boardsOf(M, L) {
  const B = [];
  if (Array.isArray(M.boards) && M.boards.length && M.boards[0].ps) {
    for (const q of M.boards) {
      const b = { x0: q.f0 ?? q.x0, x1: q.f1 ?? q.x1, y0: q.y0, y1: q.y1, cx: q.cx, cover: !!q.cover, n: 0 };
      b.w = b.x1 - b.x0;
      for (const p of q.ps)
        if (L[p.id] && L[p.id].n) {
          L[p.id].b = b;
          b.n += L[p.id].n;
        }
      if (b.n) B.push(b);
    }
  } else {
    for (const p of L.filter((p) => p.n > 3).sort((a, b) => b.n - a.n)) {
      let b = B.find(
        (b) =>
          Math.abs(b.cx - p.cx) < Math.max(0.03, Math.min(b.w, p.w) * 0.5) ||
          (p.w < 0.05 && p.cx > b.x0 - 0.02 && p.cx < b.x1 + 0.02),
      );
      if (!b) {
        b = { x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, cx: p.cx, w: p.w, cover: false, n: 0 };
        B.push(b);
      } else if (p.w > b.w * 0.6) {
        b.y0 = Math.min(b.y0, p.y0);
        b.y1 = Math.max(b.y1, p.y1);
      }
      b.n += p.n;
      p.b = b;
    }
  }
  return B.sort((a, b) => a.cx - b.cx);
}

function wall(F, M, P, C, seed, K, V) {
  const { w, h, ppm, x0, y0, ID } = M,
    G = F.G;
  const L = piecesOf(M),
    B = boardsOf(M, L);
  if (!B.length) return false;
  const pitch = cl((P.prof && P.prof[0]) || 0.2, 0.08, 0.4),
    su = Math.min(V.su, 2.5);
  const foot = new Float32Array(w),
    head = new Float32Array(w),
    low = new Float32Array(w),
    high = new Float32Array(w);
  const maxFoot = C.maxFoot ?? 0.4;
  for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) / ppm;
    head[i] = C.head ?? topAt(P, x);
    let f = -1,
      t = -1;
    for (let j = 0; j < h; j++)
      if (ID[j * w + i] >= 0) {
        f = y0 + j / ppm;
        break;
      }
    for (let j = h - 1; j >= 0; j--)
      if (ID[j * w + i] >= 0) {
        t = y0 + (j + 1) / ppm;
        break;
      }
    low[i] = f;
    high[i] = t;
    if (M.foot && M.foot.length === w) foot[i] = M.foot[i];
    else {
      let q = f > maxFoot || f < 0 ? 0 : f;
      if (typeof C.floor === 'function') q = Math.max(q, C.floor(x));
      else if (typeof C.floor === 'number') q = Math.max(q, C.floor);
      foot[i] = q;
    }
  }
  const col = (x) => cl(Math.floor((x - x0) * ppm), 0, w - 1);
  const covered = (x, y) => {
    const j = Math.floor((y - y0) * ppm);
    return j >= 0 && j < h && ID[j * w + col(x)] >= 0;
  };
  let lit = () => 1,
    sunny = cl((P.facing ?? 0.6) * 1.2, 0.3, 1);
  if (V.sun && P.N) {
    const d = dot(V.sun, P.N);
    sunny = cl(0.35 + d * 1.6, 0.35, 1);
    if (d > 0.03 && V.L.length > 1) lit = grid(P, (o) => (blocked(V.L, P, o, V.sun) ? 0 : 1), 0.2);
  }
  const over = cl(C.head ? 0.6 : (P.over ?? P.eave ?? 0.3), 0.15, 0.6);
  const nb = Math.ceil(P.w / pitch) + 2,
    grp = new Array(nb).fill(null);
  const span = Math.max(1, Math.round(su));
  for (let i = Math.floor(rnd(0, 1, seed + 21) * 3), g = 0, sg = rnd(0, 2, seed + 21) < 0.5 ? 1 : -1; i < nb; g++) {
    const len = (1 + Math.floor(rnd(g, 1, seed + 22) * 3)) * span;
    const q = {
      v: sg * (0.6 + 0.4 * rnd(g, 2, seed + 22)),
      lo: 0.2 + 0.9 * rnd(g, 3, seed + 22),
      hi: (1.4 + 1.6 * rnd(g, 4, seed + 22)) * (sg > 0 ? (K.low ?? 1) : 1),
      full: sg < 0 && rnd(g, 5, seed + 22) < 0.3,
    };
    for (let j = 0; j < len && i < nb; j++) grp[i++] = q;
    i += Math.round((1 + 4 * rnd(g, 6, seed + 22)) * (1 - K.groups) * 1.6 * span);
    if (rnd(g, 7, seed + 22) < 0.75) sg = -sg;
  }
  B.forEach((b, i) => {
    const r = (k) => rnd(i, k, seed + 31);
    b.i = i;
    b.g = grp[cl(Math.floor(b.cx / pitch), 0, nb - 1)];
    b.o = r(1) * 8;
    b.o2 = r(2) * 8;
    b.t = gs(i, 3, seed + 31) * K.tone * (b.cover ? 0.5 : 1);
    b.shel = (0.3 + over) * (0.75 + 0.5 * r(5));
    b.reach = (r(6) - 0.5) * 0.9;
    b.soak = 0.55 + 0.9 * r(8);
    b.damp = 0.2 + 0.5 * r(7) * r(7);
  });
  const S = [];
  let s = seed * 7 + 100;
  const streak = (x, y, len, wd, a) => {
    s++;
    if (y == null) {
      const c = col(x);
      if (high[c] < 0) return;
      y = Math.min(head[c], high[c]) + 0.03;
      len += 0.15;
    }
    if (covered(x, y - 0.15) || covered(x, y - 0.4)) S.push({ x, y, len, wd: wd * su, a, o: rnd(s, 1, seed) * 8 });
  };
  const comb = (x, y, len, a, n, spread) => {
    for (let i = 0; i < n; i++) {
      const r = (k) => rnd(s * 3 + i, k, seed + 57),
        c = n > 1 ? i / (n - 1) - 0.5 : 0;
      streak(
        x + (c + (r(1) - 0.5) * 0.7) * spread * su,
        y == null ? null : y - r(2) * 0.06,
        len * (1 - Math.abs(c) * 0.6) * (0.5 + 0.9 * r(3)),
        (0.07 + 0.09 * r(4)) * (i === n >> 1 ? 1.3 : 1),
        a * (0.65 + 0.35 * r(5)),
      );
    }
  };
  for (const o of P.ops || []) {
    if (!(o.x1 > o.x0)) continue;
    const cs = (o.trim && o.trim.w) || o.casing || 0.08;
    if (o.y0 > 0.35) {
      const room = Math.min(1.7, o.y0 + 0.2);
      comb(o.x0 - cs * 0.5, o.y0 - 0.03, room, 1, 3, 0.3);
      comb(o.x1 + cs * 0.5, o.y0 - 0.03, room * 0.8, 0.9, 3, 0.26);
      comb(mix(o.x0, o.x1, 0.3 + 0.4 * rnd(s, 9, seed)), o.y0 - 0.06, room * 0.6, 0.7, 3, ((o.x1 - o.x0) * 0.5) / su);
    } else if (o.y1 > 1) {
      comb(o.x0 - cs - 0.06, o.y1 + cs, 1.5, 0.95, 2, 0.14);
      comb(o.x1 + cs + 0.06, o.y1 + cs, 1.2, 0.85, 2, 0.14);
    }
  }
  for (const Q of V.L) {
    if (Q === P || !Q.roof) continue;
    for (const e of [0, Q.w]) {
      const d = sub(at(Q, e, 0), P.o),
        z = dot(d, P.N),
        x = dot(d, P.U),
        y = dot(d, P.V);
      if (Math.abs(z) < 0.5 && x > 0.1 && x < P.w - 0.1 && y > 0.8 && y < topAt(P, x) - 0.1) comb(x, y, 1.9, 1, 4, 0.4);
    }
  }
  const n = Math.max(2, Math.round((P.w / su / 1.5) * K.runs));
  const gaps = Array.from({ length: n + 1 }, (_, i) => 0.25 + 1.6 * rnd(i, 30, seed + 51) ** 1.5),
    tot = gaps.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += gaps[i];
    const r = (k) => rnd(i, k, seed + 51),
      x = cl(acc / tot, 0.04, 0.96) * P.w,
      c = col(x);
    if (high[c] < 0) continue;
    const y = Math.min(head[c], high[c] + 0.02) - 0.12,
      room = y - Math.max(low[c], foot[c]);
    if (room < 0.6) continue;
    comb(
      x,
      null,
      Math.min(room * 0.9, 0.7 + 2.1 * r(2) ** 1.2),
      0.75 + 0.25 * r(3),
      1 + Math.floor(r(4) * 3.8),
      0.2 + 0.5 * r(5),
    );
  }
  const R = new Float32Array(w * h);
  for (const q of S) {
    const i0 = col(q.x - q.wd * 2),
      i1 = col(q.x + q.wd * 2);
    const j0 = cl(Math.floor((q.y - q.len - y0) * ppm), 0, h - 1),
      j1 = cl(Math.ceil((q.y - y0) * ppm), 0, h - 1);
    for (let j = j0; j <= j1; j++) {
      const d = q.y - (y0 + (j + 0.5) / ppm),
        t = d / q.len;
      if (t < 0 || t > 1) continue;
      const wd = q.wd * (1 - 0.75 * t * t) * (0.85 + 0.3 * nz(1, q.o, d * 2.5)),
        cx = q.x + (nz(0, q.o, d * 1.2) - 0.5) * q.wd * 0.8;
      const a = q.a * ss(0, 0.08, d) * (1 - 0.88 * ss(0.22, 1, t)) * (1 - ss(0.8, 1, t));
      for (let i = i0; i <= i1; i++) {
        const e = Math.abs(x0 + (i + 0.5) / ppm - cx) / wd;
        if (e > 1.5) continue;
        const v = a * (1 - ss(0.2, 1.45, e)),
          k = j * w + i;
        if (v > R[k]) R[k] = v;
      }
    }
  }
  const bare = !!C.bare;
  const FADE = bare ? [1, 1.05, 1.15] : [0.85, 1.6, 1.7],
    RICH = bare ? [0.9, 1, 1.15] : [0.9, 1.3, 1.35],
    WET = bare ? [1, 1, 1.1] : [1, 1.05, 1.05];
  for (let j = 0; j < h; j++) {
    const y = y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const b = L[id].b;
      if (!b) continue;
      const x = x0 + (i + 0.5) / ppm,
        up = y - Math.max(foot[i], 0),
        dn = head[i] - y;
      const finger = nz(1, x * 12 + b.o, b.o2) - 0.5;
      const grain = nz(0, x * 9 + b.o, y * 0.8 + b.o2) - 0.5;
      const broad = nz(2, (x / su) * 0.7 + seed, y * 0.8 + 3.1) - 0.5;
      const sun = lit(x, y);
      const sh = 1 - ss(b.shel * 0.6, b.shel * 1.3, dn + finger * 0.35 + broad * 0.3);
      const hgt = 1 - ss(1.3, 2.1, up + b.reach + finger * 0.6 + broad * 1.0);
      const fade = cl(
        sunny *
          (0.2 + 0.8 * ss(0.3, 0.7, sun + b.reach * 0.5)) *
          (0.2 + 0.8 * hgt) *
          ss(0.05, 0.4, up + finger * 0.2) *
          (1 - sh) *
          b.soak *
          (0.8 + broad),
      );
      const rich = cl(Math.max(sh, (1 - sun) * 0.45 * sunny));
      let f = K.fade * fade,
        r = K.rich * rich,
        t = b.t + grain * K.grain * (0.5 + fade);
      if (b.g) {
        const g = b.g,
          e = g.full
            ? 1
            : ss(g.lo - 0.25, g.lo + 0.25, up + b.reach * 0.6 + finger * 0.5) *
              (1 - ss(g.hi - 0.4, g.hi + 0.4, up + b.reach + finger * 0.6));
        if (g.v > 0) f += K.group * g.v * e;
        else r += K.group * -g.v * e;
      }
      const top = K.top ?? 0.5;
      if (f > top * 0.6) f = top * 0.6 + top * 0.4 * Math.tanh((f - top * 0.6) / (top * 0.4));
      const dm = (1 - ss(b.damp * 0.3, b.damp, up + finger * 0.35)) * K.damp;
      const wet = R[k] * K.run * (0.85 + grain * 0.5);
      for (let a = 0; a < 3; a++) G[k * 3 + a] = t + f * FADE[a] - r * RICH[a] - wet * WET[a] - dm;
    }
  }
  return true;
}

const MOSS = [0.45, 0.56, 0.5],
  LICH = [1.35, 1.7, 2.1],
  FRESH = [1.5, 1.15, 0.9],
  OLD = [0.6, 0.66, 0.78];
const LICH_W = [1.5, 1.5, 1.2],
  OLD_W = [0.62, 0.64, 0.7];

function tiles(F, M, P, C, seed, K, V) {
  const { w, h, ppm, x0, y0, ID } = M,
    G = F.G;
  const pw = (P.prof && P.prof[0]) || 0.22,
    ch = (P.prof && P.prof[1]) || 0.33;
  const nx = Math.max(1, Math.round(P.w / pw)),
    ny = Math.max(1, Math.round(P.h / ch));
  const L = piecesOf(M);
  const warm = !!K.warm;
  const st = V.cam ? V.su : (C.st ?? 1),
    run = Math.max(2, Math.round(st * (warm ? 4 : 2)));
  const r0 = (k) => rnd(k, 7, seed + 61);
  const bands = [
    [0.3 + 0.2 * r0(1), 1 + (ny > 8 ? 1 : 0)],
    [0.68 + 0.15 * r0(2), 1 + (warm && ny > 10 ? 1 : 0)],
  ];
  const chans = [],
    nc = Math.max(1, Math.round(P.w / st / 2.2));
  for (let i = 0; i < nc; i++)
    chans.push([
      ((i + 0.25 + 0.5 * rnd(i, 1, seed + 62)) / nc) * P.w,
      (0.3 + 0.25 * rnd(i, 2, seed + 62)) * st,
      0.55 + 0.4 * rnd(i, 3, seed + 62),
    ]);
  const patches = [];
  const np = P.w / st > 4 ? 2 : 1;
  for (let i = 0; i < np; i++) {
    const pwid = Math.max(3, Math.round((3 + 2 * rnd(i, 1, seed + 71)) * st)),
      ph = ny > 8 ? 3 : 2;
    const pi = Math.floor(cl(((i + 0.2 + 0.5 * rnd(i, 2, seed + 71)) / np) * nx, 1, Math.max(1, nx - pwid - 1)));
    const pj = Math.floor(cl((0.35 + 0.35 * rnd(i, 3, seed + 71)) * ny, 1, Math.max(1, ny - ph - 1)));
    patches.push([pi, pj, pwid, ph]);
  }
  const inPatch = (i, j) =>
    patches.some(([pi, pj, a, b]) => {
      const r = j - pj;
      if (r < 0 || r >= b) return false;
      const cut = Math.round(r * a * 0.18);
      return i >= pi + cut && i < pi + a - (r === b - 1 ? Math.round(a * 0.3) : 0);
    });
  const lichs = [],
    nl = Math.max(2, Math.round(P.w / st / 1.8));
  for (let i = 0; i < nl; i++)
    lichs.push([
      ((i + 0.2 + 0.6 * rnd(i, 1, seed + 75)) / nl) * P.w,
      (0.25 + 0.5 * rnd(i, 2, seed + 75)) * P.h,
      0.35 + 0.35 * rnd(i, 3, seed + 75),
    ]);
  const LC = warm ? LICH_W : LICH,
    OC = warm ? OLD_W : OLD;
  const nr = P.w / st > 5 ? 3 : 2;
  const rows = warm
    ? [0, 1, 2]
        .slice(0, nr)
        .map((i) => [
          1 + Math.floor(rnd(i, 4, seed + 75) * Math.max(2, ny * 0.3)),
          Math.floor(((i + 0.15 + 0.4 * rnd(i, 5, seed + 75)) / nr) * nx),
          Math.round((4 + 4 * rnd(i, 6, seed + 75)) * st),
        ])
    : [];
  const T = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * pw,
        y = (j + 0.5) * ch,
        v = y / P.h,
        qx = x / st;
      const gi = Math.floor((i + Math.floor(rnd(j, 0, seed + 81) * run)) / run);
      let t = gs(i, j, seed + 82) * K.tone + gs(gi, j, seed + 83) * K.group;
      if (warm && t > 0) t *= 0.6;
      let old = 0;
      for (const [c, n] of bands) {
        const jc = Math.floor(c * ny) + (nz(0, qx * 0.8 + seed, c * 9) > 0.6 ? 1 : 0);
        if (j >= jc && j < jc + n)
          old = Math.max(old, ss(0.25, 0.5, nz(1, qx * 0.6 + seed * 3, c * 7)) * (0.7 + 0.3 * rnd(gi, j, seed + 84)));
      }
      let wash = 0;
      for (const [cx, hw, reach] of chans)
        wash = Math.max(
          wash,
          (1 - ss(0.5, 1.2, Math.abs(x - cx) / hw)) *
            (1 - ss(reach * 0.6, reach, v + (rnd(gi, 6, seed + 61) - 0.5) * 0.2)),
        );
      const reachM =
        (0.08 + 0.26 * ss(0.4, 0.8, nz(2, qx * 1.1 + seed, 4.4))) * Math.min(1.1, 4 / Math.max(P.h, 2.5)) + wash * 0.1;
      let moss = cl(
        (1 - ss(reachM * 0.4, reachM, v + (rnd(gi, j, seed + 85) - 0.5) * 0.12)) *
          (0.35 + 0.75 * rnd(gi, j, seed + 86)),
      );
      let lich = 0;
      if (warm) {
        for (const [rj, ri, rn] of rows) {
          if (j === rj && i >= ri && i < ri + rn)
            lich = (0.35 + 0.65 * rnd(i, j, seed + 87)) * Math.min(1, (Math.min(i - ri, ri + rn - 1 - i) + 1) / 3);
          else if (j === rj + 1 && i > ri + 1 && i < ri + rn - 2 && rnd(i, j, seed + 90) < 0.6) lich = 0.5;
        }
      } else {
        for (const [lx, ly, lr] of lichs)
          lich = Math.max(lich, 1 - ss(lr * 0.4, lr, Math.hypot((x - lx) / st, y - ly)));
        lich = cl(lich * (0.5 + 0.9 * rnd(gi, j, seed + 87)));
      }
      const fresh = inPatch(i, j) ? 1 : 0;
      if (fresh) {
        moss = 0;
        lich = 0;
        old = 0;
        wash = 0;
        t *= 0.5;
      }
      T.push({ t, old, wash, moss, lich, fresh, o: rnd(gi, j, seed + 88) * 8 });
    }
  const cell = (x, y) => cl(Math.floor(y / ch), 0, ny - 1) * nx + cl(Math.floor(x / pw), 0, nx - 1);
  const of = L.map((p) => (p.n && p.w < pw * 1.8 && p.h < ch * 2.2 ? cell(p.cx, Math.min(p.cy, p.y0 + ch * 0.5)) : -1));
  const base = C.mean || P.col || [0.3, 0.15, 0.1],
    mu = [0, 0, 0];
  let cnt = 0;
  for (let k = 0; k < ID.length; k += 3)
    if (ID[k] >= 0) {
      cnt++;
      for (let a = 0; a < 3; a++) mu[a] += Math.min(M.mul[k * 3 + a], 2) * base[a] + Math.min(M.add[k * 3 + a], 1);
    }
  for (let a = 0; a < 3; a++) mu[a] = Math.max(mu[a] / Math.max(cnt, 1), 1e-4);
  const g3 = [0, 0, 0];
  const over = (c, a) => {
    if (a > 0) for (let q = 0; q < 3; q++) g3[q] = mix(g3[q], c[q], a);
  };
  for (let j = 0; j < h; j++) {
    const y = y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const x = x0 + (i + 0.5) / ppm,
        c = of[id] >= 0 ? of[id] : cell(x, y),
        g = T[c];
      const f = cl(y / ch - Math.floor(c / nx)),
        qx = x / st;
      const tn = Math.exp(g.t - K.wash * g.wash * (0.7 + 0.5 * (1 - f)));
      g3[0] = g3[1] = g3[2] = tn;
      if (warm) {
        g3[0] *= 1.04;
        g3[2] = (tn > 1 ? 1 + (tn - 1) * 0.5 : tn) * 0.92;
      }
      let cov = 0;
      if (g.old > 0) {
        const a = cl(g.old * K.course * 2.6);
        over(OC, a);
        cov = Math.max(cov, a * 0.6);
      }
      if (g.fresh) {
        const a = cl(K.patch * 2.2);
        over(FRESH, a);
        cov = a;
      }
      if (g.moss > 0.03) {
        const n1 = nz(2, qx * 3 + g.o, y * 4 + g.o) * 0.6 + nz(3, qx * 2.5, y * 3) * 0.4;
        const a = ss(0.66 - g.moss * 0.42, 0.76 - g.moss * 0.42, n1 + (0.5 - f) * 0.3) * cl(K.moss * 1.4);
        over(MOSS, a);
        cov = Math.max(cov, a);
      }
      if (g.lich > 0.03) {
        const n1 = nz(3, qx * 1.8 + g.o, y * 2.2 + g.o);
        const a = warm
          ? (1 - ss(0.15 + 0.35 * g.lich, 0.4 + 0.35 * g.lich, f + (n1 - 0.5) * 0.5)) * cl(K.lich * 1.8)
          : ss(0.85 - g.lich * 0.45, 0.92 - g.lich * 0.45, n1) * cl(K.lich * 1.6);
        over(LC, a);
        cov = Math.max(cov, a);
      }
      for (let a = 0; a < 3; a++) {
        let v = Math.log(g3[a]);
        if (cov > 0) {
          const have = (Math.min(M.mul[k * 3 + a], 2) * base[a] + Math.min(M.add[k * 3 + a], 1)) / mu[a];
          v -= Math.log(cl(have, 0.5, 2)) * cov * K.flat;
        }
        G[k * 3 + a] = v;
      }
    }
  }
  return true;
}

function metal(F, M, P, C, seed, K) {
  const { w, h, ppm, x0, y0 } = M,
    G = F.G;
  let Lo;
  if (C.v2 && C2.sheetLayout) Lo = C2.sheetLayout(P, C);
  else {
    const ns = Math.max(3, Math.round(P.w)),
      sw = P.w / ns;
    Lo = { ns, sw, pw: sw / 5, lap: P.h * 0.56, capY: P.h - 0.22 };
  }
  const lapAt = (s) => (C.v2 && C2.lapAt ? C2.lapAt(Lo, s) : Lo.lap);
  const rib = (x) => {
    const f = x / Lo.pw;
    return 1 - ss(0.1, 0.3, Math.abs(f - Math.round(f)));
  };
  const S = [];
  const swapA = 1 + Math.floor(rnd(1, 1, seed) * Math.max(1, Lo.ns - 3)),
    chalkA = (swapA + 2 + Math.floor(rnd(2, 1, seed) * 2)) % Lo.ns;
  for (let s = 0; s < Lo.ns; s++)
    for (let up = 0; up < 2; up++) {
      const key = s * 2 + up,
        v = gs(key, 1, seed);
      const swap =
        (s === swapA && up === 0) || (s === swapA + 1 && up === 0) || (s === (swapA + 3) % Lo.ns && up === 1);
      const chalk = s === chalkA || (s === (chalkA + 1) % Lo.ns && up === 1) ? 1 : swap ? 0 : cl(0.25 + 0.3 * v);
      S.push({ t: v * K.sheet, swap: swap ? 1 : 0, chalk: swap ? 0 : chalk });
    }
  const nch = Math.ceil(P.w / Lo.pw) + 2,
    CH = [];
  for (let c = -1; c < nch; c++)
    for (let up = 0; up < 2; up++) {
      const x = (c + 0.5) * Lo.pw,
        r = (k) => rnd(c + 5, up * 10 + k, seed + 91);
      const grp = ss(0.4, 0.65, nz(1, x * 0.9 + seed, up * 3.3));
      CH.push({
        a: grp * (r(1) < 0.75 ? 0.6 + 0.4 * r(6) : 0.15),
        l: 0.6 + 1.3 * r(2),
        d: 0.3 + 0.7 * r(3),
        o: r(5) * 8,
      });
    }
  for (let j = 0; j < h; j++) {
    const y = y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = x0 + (i + 0.5) / ppm;
      if (y > Lo.capY) continue;
      const s = cl(Math.floor((x + Lo.pw * 0.3) / Lo.sw), 0, Lo.ns - 1),
        ly = lapAt(s),
        up = y > ly ? 1 : 0,
        sh = S[s * 2 + up];
      const c = cl(Math.floor(x / Lo.pw), -1, nch - 1),
        q = CH[(c + 1) * 2 + up];
      const pan = 1 - rib(x),
        top = up ? Lo.capY : ly,
        bot = up ? ly : 0,
        d = top - y,
        e = y - bot;
      const st = nz(0, x * 8 + q.o, y * 0.6 + q.o) - 0.5,
        broad = nz(2, x * 0.8 + s * 2.1, y * 0.7 + up * 4) - 0.5;
      const v = cl(e / Math.max(top - bot, 0.1));
      let t = sh.t,
        ch = 0,
        gr = 0;
      ch = sh.chalk * K.chalk * cl(0.55 + 0.5 * v + broad * 0.8 + (1 - pan) * 0.15, 0, 1.3);
      const sw = sh.swap * K.swap;
      const fc = Math.abs(x / Lo.pw - c - 0.5) * 2,
        tt = cl((d + st * 0.2) / q.l);
      const a = sh.swap ? 0 : q.a * (1 - ss(0.3, 1, tt)) * (1 - ss(0.9 - 0.7 * tt, 1.3 - 0.7 * tt, fc));
      t -= K.streak * a;
      const zone = ss(0.3, 0.7, nz(2, x * 0.7 + seed, 7.7));
      const reach = (up ? 0.12 : 0.25) + (up ? 0.25 : 0.7) * q.d * (0.4 + 0.8 * zone);
      const dd = (1 - ss(reach * 0.3, reach, e + st * 0.25)) * (0.6 + 0.4 * pan) * (sh.swap ? 0.3 : 1);
      t -= K.dirt * dd;
      gr = dd * (up ? 0.2 : 1) * K.lich * zone;
      const dk = t - sw * 0.8,
        dn = Math.min(dk, 0);
      G[k * 3] = dk + ch * 0.3;
      G[k * 3 + 1] = dk + ch * 0.55 + gr * 0.3;
      G[k * 3 + 2] = dk + dn * 0.4 + ch * 0.3 + gr * 0.05;
      F.R[k] = (a + dd) * 0.1 + sw * 0.2;
    }
  }
  return true;
}

function deck(F, M, P, C, seed, K) {
  const { w, h, ppm, x0, y0, ID } = M,
    G = F.G;
  const L = piecesOf(M),
    live = L.filter((p) => p.n > 3);
  if (!live.length) return false;
  let along = 0;
  for (const p of live) along += (p.w > p.h ? 1 : -1) * p.n;
  const ax = along >= 0;
  const longX = P.w >= P.h,
    len = longX ? P.w : P.h,
    wid = longX ? P.h : P.w;
  for (const p of live) {
    const c = ax ? p.cy : p.cx,
      a = ax ? p.cx : p.cy;
    const bi = Math.round(c / 0.07),
      ai = Math.round(a / 1.2),
      g = Math.floor(c / 0.45) + ai * 31;
    p.t = gs(bi, ai, seed) * K.tone + gs(g, 2, seed) * K.group;
    p.q = gs(bi, ai + 9, seed) * 0.6;
    p.o = rnd(bi, ai, seed + 4) * 8;
    p.d = rnd(bi, ai, seed + 5);
    if (rnd(g, 6, seed) < 0.12) {
      p.t = 0.2;
      p.q = 2;
    }
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const p = L[id];
      if (p.t === undefined) continue;
      const x = x0 + (i + 0.5) / ppm,
        y = y0 + (j + 0.5) / ppm;
      const a = ax ? x : y,
        b = ax ? y : x,
        end = ax ? Math.min(x - p.x0, p.x1 - x) : Math.min(y - p.y0, p.y1 - y);
      const u = longX ? x : y,
        v = longX ? y : x;
      const gr = nz(0, a * 0.8 + p.o, b * 8 + p.o) - 0.5;
      const mid = wid * (0.5 + (nz(1, u * 0.4 + seed, 2.2) - 0.5) * 0.35);
      const walk =
        (1 - ss(wid * 0.1, wid * 0.3, Math.abs(v - mid) + gr * 0.2 + (p.d - 0.5) * 0.15)) *
        ss(-0.5, 0.8, Math.min(u, len - u) + 0.3);
      const rim = 1 - ss(0.05, 0.3 + 0.4 * p.d, Math.min(end, Math.min(v, wid - v) * 1.5) + gr * 0.3);
      const t = p.t + gr * K.grain + K.walk * walk - K.damp * rim * (1 - walk * 0.7),
        q = p.q + walk * 0.8 - rim * 0.6;
      G[k * 3] = t + q * 0.1;
      G[k * 3 + 1] = t + rim * 0.02;
      G[k * 3 + 2] = t - q * 0.13;
    }
  return true;
}

export function field(M, P, name = '', look = LOOK, X = null) {
  const C = M.C || {},
    n = M.w * M.h;
  if (!M.ID || !M.mul || !M.add || !(M.ppm > 0)) return null;
  const seed = (C.seed || 0) * 13 + (hashOf(name) % 997);
  const type =
    C.type === 'deck' || P.kind === 9
      ? 'deck'
      : M.kind === 3
        ? 'metal'
        : M.kind === 2
          ? 'tiles'
          : M.kind === 1
            ? 'wall'
            : null;
  if (!type) return null;
  const F = { G: new Float32Array(n * 3), R: type === 'metal' ? new Float32Array(n) : null };
  const K = { ...look[type], ...((look.faces || {})[name + ':' + (C.seed ?? type)] || {}) };
  const V = viewOf(P, X);
  if (!{ wall, tiles, metal, deck }[type](F, M, P, C, seed, K, V)) return null;
  const amp = K.amp ?? 1,
    G = F.G;
  for (let i = 0; i < G.length; i++) G[i] = cl(G[i] * amp, -1.6, 1.3);
  return { G, R: F.R, seen: type === 'deck' ? null : seenMask(M, P, V), type, lift: K.lift || 0, trim: K.trim || null };
}
