import { view, limbs, Out, mixRest, s8, q8, g8, rnd as iround } from '../../lib.js';
import { views as gviews, Out as GOut, traceLight } from './grow-core.js';
import { growSkeleton, emitSkeleton, fitQ } from './grow-branch.js';

export const takes = ['corymb', 'bush', 'hispid', 'branch'];

const K = {
  strength: 1,
  base: 1.5,
  size: 1.3,
  lean: 0.15,
  splay: 0.18,
  thick: 0.08,
  sink: 0.12,
  rise: 0.03,
  cut: 0.4,
  gap: 1.35,
  dome: 0.27,
  own: 0.55,
  ownFar: 0.3,
  cav: 1.1,
  shade: 1.05,
  form: 1.2,
  push: 0.05,
  follow: 1,
  maps: 0.7,
  gain: 1.03,
  depth: 0.85,
  plateau: 0.55,
  sunK: 3,
  toneK: 0.3,
  back: 0.2,
  flat: 0.4,
  calm: 1,
  fork: 1,
  shared: 12,
  near: 4,
  bushy: 0.8,
  nearGain: 0.95,
  spend: 1.0,
  shoots: 1,
  levels: 0,
  deepen: 0,
};

const FORM = {
  corymb: [1, 1, 1, 1, 1],
  bush: [0.95, 1, 0.9, 0.9, 0.9],
  hispid: [1.1, 1, 1, 0.8, 1.4],
  branch: [1.15, 1.3, 1.3, 0.8, 2.0],
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function rngOf(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function build(col, env) {
  if (!takes.includes(col.form) || col.ground || !col.v || col.tris < 24) return null;
  const o = { ...K };
  const g = col.opts || env.opts || {};
  for (const k in K) if (typeof g[k] === 'number') o[k] = g[k];
  const m = view(col.v),
    F = m.F,
    S8 = m.S,
    U = m.U,
    Q = m.Q;
  const pieces = limbs(col);
  const T = [],
    rest = [];
  let tubeTris = 0,
    restTris = 0;
  for (const p of pieces) {
    if (p.tube && p.limb && p.tube.len > 1e-4) {
      T.push(p);
      tubeTris += (p.i1 - p.i0) / 3;
    } else {
      rest.push(p);
      restTris += (p.i1 - p.i0) / 3;
    }
  }
  if (T.length < 6 || tubeTris < col.tris * 0.4) return null;
  const rnd = rngOf(col.seed || col.id);
  const [fs, fl, ft, fk, fc] = FORM[col.form];
  const tree = col.form === 'branch' || col.form === 'hispid';
  const st = clamp(o.strength * o.base, 0, 3);
  const sun = col.sun || env.sun || [0.26, 0.93, -0.24];
  let ax = col.axis[0],
    ay = col.axis[1],
    az = col.axis[2];
  {
    const l = Math.hypot(ax, ay, az);
    if (l < 0.1) {
      ax = 0;
      ay = 1;
      az = 0;
    } else {
      ax /= l;
      ay /= l;
      az /= l;
    }
  }
  const dist = Math.max(1.2, col.dist || 6),
    fd = col.filmDist || Math.max(col.dist || 6, 6);
  const sc = clamp(Math.pow(fd / 7, 0.6), 0.85, 1.5);
  const width = 2 * col.rad * 0.8;
  let D = clamp(0.3 * sc * fs * o.size * (width > 2 ? 1.2 : 1), 0.15, 0.7);
  D = Math.max(0.12, Math.min(D, width / 2.2));
  const n = T.length;
  let meanSun = 0;
  for (let i = 0; i < n; i++) {
    const p = T[i],
      t = p.tube,
      N = t.R.length,
      e = (N - 1) * 3,
      v = p.v1 - 1,
      q = Q[v * 16 + 9];
    p.N = N;
    p.tip = [t.P[e], t.P[e + 1], t.P[e + 2]];
    p.sun = q & 4096 ? ((q >> 6) & 63) / 63 : 0.5;
    p.sky = q & 4096 ? (q & 63) / 63 : 0.5;
    p.ao = U[v * 32 + 20] / 255;
    p.ao0 = U[p.v0 * 32 + 20] / 255;
    let dx = t.P[e] - t.P[0],
      dy = t.P[e + 1] - t.P[1],
      dz = t.P[e + 2] - t.P[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    p.dir = [dx / l, dy / l, dz / l];
    p.rank = rnd();
    p.kids = 0;
    p.par = -1;
    p.id = i;
    p.w = t.len * t.rmax;
    meanSun += p.sun;
  }
  meanSun /= n;
  {
    const c = 0.05;
    let tot = 0;
    for (let i = 0; i < n; i++) tot += T[i].N;
    const G3 = new Grid(tot),
      K3 = new Int32Array(tot * 3);
    let w3 = 0;
    for (let i = 0; i < n; i++) {
      const p = T[i],
        P = p.tube.P;
      for (let k = 0; k < p.N; k++, w3 += 3) {
        const a = (K3[w3] = Math.floor(P[k * 3] / c)),
          b = (K3[w3 + 1] = Math.floor(P[k * 3 + 1] / c)),
          d = (K3[w3 + 2] = Math.floor(P[k * 3 + 2] / c));
        G3.bound(a, b, d);
      }
    }
    G3.alloc();
    const E = new Int32Array(tot),
      first = new Int32Array(n),
      RM = new Float64Array(n),
      LN = new Float64Array(n);
    let ne = 0;
    w3 = 0;
    for (let i = 0; i < n; i++) {
      const p = T[i];
      first[i] = w3;
      RM[i] = p.tube.rmax;
      LN[i] = p.tube.len;
      for (let k = 1; k < p.N; k++) {
        const o = w3 + k * 3;
        E[ne++] = i * 64 + Math.min(k, 63);
        G3.add(K3[o], K3[o + 1], K3[o + 2]);
      }
      w3 += p.N * 3;
    }
    G3.seal();
    const ord = G3.ord,
      SE = new Int32Array(ne),
      SD = new Float64Array(ne * 6);
    for (let s = 0; s < ne; s++) {
      const e = (SE[s] = E[ord[s]]),
        j = e >> 6,
        k = e & 63,
        qt = T[j].tube,
        o = s * 6;
      SD[o] = qt.P[k * 3];
      SD[o + 1] = qt.P[k * 3 + 1];
      SD[o + 2] = qt.P[k * 3 + 2];
      SD[o + 3] = qt.R[Math.min(k, qt.rings - 1)];
      SD[o + 4] = RM[j];
      SD[o + 5] = LN[j];
    }
    for (let i = 0; i < n; i++) {
      const p = T[i],
        P = p.tube.P,
        px = P[0],
        py = P[1],
        pz = P[2],
        ci = K3[first[i]],
        cj = K3[first[i] + 1],
        ck = K3[first[i] + 2];
      const pr = RM[i],
        pl = LN[i] * 0.8;
      let best = 1e9,
        lim0 = 0.008 + 1e-6;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const s0 = G3.rowStart(ci + a, cj + b, ck - 1),
            s1 = G3.rowEnd(ci + a, cj + b, ck + 1);
          for (let s = s0; s < s1; s++) {
            const o = s * 6,
              rr = SD[o + 3],
              lim = rr + lim0;
            const dx = SD[o] - px;
            if (dx > lim || dx < -lim) continue;
            const dy = SD[o + 1] - py;
            if (dy > lim || dy < -lim) continue;
            const dz = SD[o + 2] - pz;
            if (dz > lim || dz < -lim) continue;
            const e = SE[s],
              j = e >> 6;
            if (j === i) continue;
            const qr = SD[o + 4];
            if (qr < pr || (qr === pr && j > i) || SD[o + 5] < pl) continue;
            const dd = Math.hypot(dx, dy, dz) - rr;
            if (dd < 0.008 && dd < best) {
              best = dd;
              lim0 = dd + 1e-6;
              p.par = j;
              p.pk = e & 63;
            }
          }
        }
      if (p.par >= 0) T[p.par].kids++;
    }
  }
  const gc = D * 0.4,
    G = new Grid(n),
    CK = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = T[i];
    CK[i * 3] = Math.floor(p.tip[0] / gc);
    CK[i * 3 + 1] = Math.floor(p.tip[1] / gc);
    CK[i * 3 + 2] = Math.floor(p.tip[2] / gc);
    G.bound(CK[i * 3], CK[i * 3 + 1], CK[i * 3 + 2]);
  }
  G.alloc();
  const cellOf = new Int32Array(G.size).fill(-1),
    GV = new Float64Array(n * 8),
    GA = new Float64Array(n * 8),
    seenA = new Uint8Array(n);
  let ng = 0;
  for (let i = 0; i < n; i++) {
    const p = T[i],
      g = G.at(CK[i * 3], CK[i * 3 + 1], CK[i * 3 + 2]);
    let q = cellOf[g];
    if (q < 0) q = cellOf[g] = ng++;
    const c = q * 8,
      w = p.w;
    GV[c] += w;
    GV[c + 1] += p.tip[0] * w;
    GV[c + 2] += p.tip[1] * w;
    GV[c + 3] += p.tip[2] * w;
    GV[c + 4] += p.dir[0] * w;
    GV[c + 5] += p.dir[1] * w;
    GV[c + 6] += p.dir[2] * w;
  }
  const r = new Float64Array(8);
  const around = (ci, cj, ck) => {
    const q0 = cellOf[G.at(ci, cj, ck)],
      o = q0 * 8;
    if (!seenA[q0]) {
      seenA[q0] = 1;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let d = -1; d <= 1; d++) {
            const g = G.find(ci + a, cj + b, ck + d);
            if (g < 0) continue;
            const q = cellOf[g];
            if (q < 0) continue;
            for (let k = 0; k < 7; k++) GA[o + k] += GV[q * 8 + k];
          }
    }
    for (let k = 0; k < 7; k++) r[k] = GA[o + k];
    return r;
  };
  let wsum = 0,
    ssum = 0;
  for (let i = 0; i < n; i++) {
    const p = T[i],
      r = around(CK[i * 3], CK[i * 3 + 1], CK[i * 3 + 2]),
      w = r[0] || 1;
    let nx = (r[4] / w) * 0.6 + ax * 0.6,
      ny = (r[5] / w) * 0.6 + ay * 0.6 + 0.15,
      nz = (r[6] / w) * 0.6 + az * 0.6;
    const l = Math.hypot(nx, ny, nz) || 1;
    p.up = [nx / l, ny / l, nz / l];
    p.prom = ((p.tip[0] - r[1] / w) * p.up[0] + (p.tip[1] - r[2] / w) * p.up[1] + (p.tip[2] - r[3] / w) * p.up[2]) / D;
    p.dens = r[0];
    p.merit = p.ao * 1.0 + p.sun * 1.2 + p.sky * 0.5 + clamp(p.prom, -0.5, 0.5) * 2;
    wsum += p.w;
    ssum += p.merit * p.w;
  }
  const meanMerit = ssum / (wsum || 1);
  let densMean = 0;
  for (const p of T) densMean += p.dens;
  densMean /= n;
  const dirTo = (E) => {
    if (!E) return [0, 1, 0];
    const e = [E[0] - col.c[0], E[1] - col.c[1], E[2] - col.c[2]],
      l = Math.hypot(...e) || 1;
    return e.map((v) => v / l);
  };
  const eye = dirTo(col.filmEye || col.eye),
    eyeNear = dirTo(col.eye || col.filmEye);
  for (const p of T) p.ord = p.merit + 0.5 * sat(p.dens / densMean) + p.rank * 0.3;
  const order = T.slice().sort((a, b) => b.ord - a.ord);
  const C = [];
  for (const p of order) {
    if (C.length >= 32) break;
    const R = D * 0.5 * mix(0.6, 1.65, Math.pow(rnd(), 1.2));
    let ok = true;
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (closer(c.x - p.tip[0], c.y - p.tip[1], c.z - p.tip[2], (c.R + R) * 1.05)) {
        ok = false;
        break;
      }
    }
    if (ok)
      C.push({
        x: p.tip[0],
        y: p.tip[1],
        z: p.tip[2],
        R,
        ux: p.up[0],
        uy: p.up[1],
        uz: p.up[2],
        h: mix(0.5, 1.4, rnd()),
        gap: mix(0.7, 1.4, rnd()),
        ph: rnd() * 6.28,
      });
  }
  const NC = C.length,
    CF = new Float64Array(NC * 7),
    ex0 = eye[0],
    ey0 = eye[1],
    ez0 = eye[2],
    flatK = o.flat;
  const loadC = () => {
    for (let i = 0; i < NC; i++) {
      const c = C[i],
        q = i * 7;
      CF[q] = c.x;
      CF[q + 1] = c.y;
      CF[q + 2] = c.z;
      CF[q + 3] = c.ux;
      CF[q + 4] = c.uy;
      CF[q + 5] = c.uz;
      CF[q + 6] = c.R;
    }
  };
  loadC();
  const near = (x, y, z, out) => nearC(CF, NC, x, y, z, ex0, ey0, ez0, flatK, out);
  const NB = new Float64Array(4),
    CS = new Float64Array(NC * 8),
    PW = new Float64Array(n);
  for (let i = 0; i < n; i++) PW[i] = T[i].w * Math.exp(2.5 * (T[i].merit - meanMerit));
  for (let it = 0; it < 3; it++) {
    CS.fill(0);
    for (let i = 0; i < n; i++) {
      const p = T[i],
        s = nearC1(CF, NC, p.tip[0], p.tip[1], p.tip[2], ex0, ey0, ez0, flatK) * 8,
        w = PW[i];
      CS[s] += w;
      CS[s + 1] += p.tip[0] * w;
      CS[s + 2] += p.tip[1] * w;
      CS[s + 3] += p.tip[2] * w;
      CS[s + 4] += p.up[0] * w;
      CS[s + 5] += p.up[1] * w;
      CS[s + 6] += p.up[2] * w;
      CS[s + 7] += p.sun * w;
    }
    for (let i = 0; i < NC; i++) {
      const c = C[i],
        s = i * 8,
        w = CS[s];
      if (w <= 0) continue;
      c.x = CS[s + 1] / w;
      c.y = CS[s + 2] / w;
      c.z = CS[s + 3] / w;
      const l = Math.hypot(CS[s + 4], CS[s + 5], CS[s + 6]) || 1;
      c.ux = CS[s + 4] / l;
      c.uy = CS[s + 5] / l;
      c.uz = CS[s + 6] / l;
      c.sun = CS[s + 7] / w;
    }
    loadC();
  }
  for (const c of C) {
    c.e = 0;
    c.ew = 0;
    c.top = 0;
  }
  for (const p of T) {
    near(p.tip[0], p.tip[1], p.tip[2], NB);
    p.c = NB[0];
    p.na = NB[2];
    p.nb = NB[3];
    p.c0 = NB[0];
    const c = C[NB[0]];
    p.c2 = NB[1];
    p.d = NB[2] + c.R;
    p.edge = NB[1] < 0 ? 9 : (NB[3] - NB[2]) * 0.5;
    c.e += p.d * p.d * p.w;
    c.ew += p.w;
  }
  for (const c of C) c.ext = clamp(Math.sqrt(c.e / (c.ew || 1)) * 1.35, c.R * 0.6, c.R * 1.5);
  const gapW = clamp(0.04 * sc * o.gap * (tree ? 1.25 : 1), 0.03, 0.09);
  const closeK = mix(0.5, 1, sstep(2, 4.5, dist));
  const lean = Math.min(0.6, o.lean * fl * st),
    thick = o.thick * ft * st * closeK,
    sink = o.sink * fk * st * sc,
    rise = Math.min(0.06, o.rise * st * sc);
  const litK = (s) => 0.45 + 0.55 * sstep(0.08, 0.4, s);
  const colK = 0.5 + 0.5 * sstep(0.1, 0.35, meanSun);
  const W = new Float64Array(9),
    seedF = rnd() * 100;
  const PD = new Float64Array(NC * NC * 4),
    pushK = o.push * fl * sc * Math.min(1.6, st);
  for (let i = 0; i < NC; i++)
    for (let j = 0; j < NC; j++) {
      if (i === j) continue;
      const c = C[i],
        o2 = C[j],
        q = (i * NC + j) * 4;
      let ex = c.x - o2.x,
        ey = c.y - o2.y,
        ez = c.z - o2.z;
      const eh = ex * c.ux + ey * c.uy + ez * c.uz;
      ex -= c.ux * eh;
      ey -= c.uy * eh;
      ez -= c.uz * eh;
      PD[q] = ex;
      PD[q + 1] = ey;
      PD[q + 2] = ez;
      PD[q + 3] = Math.hypot(ex, ey, ez) || 1;
    }
  const field = (x, y, z, ci, move = true, nrm = true, known = false) => {
    if (!known) near(x, y, z, NB);
    if (ci === undefined || ci < 0) ci = NB[0];
    const c = C[ci];
    let dx = x - c.x,
      dy = y - c.y,
      dz = z - c.z;
    const h = dx * c.ux + dy * c.uy + dz * c.uz;
    dx -= c.ux * h;
    dy -= c.uy * h;
    dz -= c.uz * h;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz),
      t = d / c.ext;
    const edge = NB[1] < 0 ? 9 : Math.max(0, (NB[3] - NB[2]) * 0.5);
    let bk = 1,
      px = 0,
      py = 0,
      pz = 0;
    if (NB[1] >= 0) {
      const i0 = NB[0] < NB[1] ? NB[0] : NB[1],
        i1 = NB[0] < NB[1] ? NB[1] : NB[0];
      bk = BK[i0 * NC + i1];
      if (move) {
        const q = (ci * NC + (NB[0] === ci ? NB[1] : NB[0])) * 4;
        const pu = (pushK * bk * colK * (1 - sstep(0, gapW * 2.5, edge))) / PD[q + 3];
        px = PD[q] * pu;
        py = PD[q + 1] * pu;
        pz = PD[q + 2] * pu;
      }
    }
    const gw = gapW * c.gap * bk;
    const gap = (1 - sstep(gw * 0.6, gw * 1.3, edge)) * Math.min(1, bk * 1.15);
    const core = (1 - sstep(0.4, 1.15, t)) * (1 - gap);
    if (move) {
      const pull = lean * (1 - sstep(1.1, 1.8, t)) * colK;
      const prof = rise * c.h * core - sink * colK * (0.35 * sstep(0.45, 1.15, t) * c.h + 0.9 * gap);
      W[0] = -dx * pull + px + c.ux * prof;
      W[1] = -dy * pull + py + c.uy * prof;
      W[2] = -dz * pull + pz + c.uz * prof;
    }
    W[3] = core;
    W[4] = gap;
    if (nrm) {
      const up = c.ext * 0.75 + clamp(h, -c.ext, c.ext) * 0.5;
      let nx = dx + c.ux * up,
        ny = dy + c.uy * up + c.ext * 0.15,
        nz = dz + c.uz * up;
      const l = Math.hypot(nx, ny, nz) || 1;
      W[5] = nx / l;
      W[6] = ny / l;
      W[7] = nz / l;
    }
    W[8] = ci;
    return W;
  };
  const BS = new Float32Array(NC * NC * 2),
    BK = new Float32Array(NC * NC);
  for (const c of C) {
    c.sc = 0;
  }
  for (const p of T) {
    C[p.c].sc += p.merit * p.w;
    if (p.c2 >= 0 && p.edge < gapW * 1.5) {
      const b = (Math.min(p.c, p.c2) * NC + Math.max(p.c, p.c2)) * 2;
      BS[b] += p.merit * p.w;
      BS[b + 1] += p.w;
    }
  }
  for (const c of C) c.sc = c.ew > 0 ? c.sc / c.ew : meanMerit;
  for (let i = 0; i < NC; i++)
    for (let j = i + 1; j < NC; j++) {
      const b = (i * NC + j) * 2,
        r = (((Math.sin(i * 12.9898 + j * 78.233 + seedF) * 43758.5453) % 1) + 1) % 1;
      const hollow = BS[b + 1] > 0 ? (C[i].sc + C[j].sc) / 2 - BS[b] / BS[b + 1] : 0.3;
      BK[i * NC + j] = clamp(0.85 + 1.6 * hollow * o.follow + (r - 0.5) * 1.0, 0.35, 1.6);
    }
  {
    let ux = eye[2],
      uy = 0,
      uz = -eye[0],
      l = Math.hypot(ux, uz);
    if (l < 0.1) {
      ux = 1;
      uz = 0;
      l = 1;
    }
    ux /= l;
    uz /= l;
    const vx = eye[1] * uz - eye[2] * uy,
      vy = eye[2] * ux - eye[0] * uz,
      vz = eye[0] * uy - eye[1] * ux;
    const cs = Math.max(0.05, D * 0.3),
      G2 = new Grid(0);
    let tot = 0;
    for (let i = 0; i < n; i++) tot += T[i].N;
    const SI = new Int32Array(tot * 2);
    let m2 = 0;
    for (const p of T) {
      const P = p.tube.P;
      for (let k = 0; k < p.N; k++) {
        const x = P[k * 3] - col.c[0],
          y = P[k * 3 + 1] - col.c[1],
          z = P[k * 3 + 2] - col.c[2];
        p.si = Math.floor((x * ux + y * uy + z * uz) / cs);
        p.sj = Math.floor((x * vx + y * vy + z * vz) / cs);
        SI[m2++] = p.si;
        SI[m2++] = p.sj;
        G2.bound(p.si, p.sj, 0);
      }
    }
    const i0 = G2.i0 - 2,
      j0 = G2.j0 - 2,
      ni = G2.i1 - G2.i0 + 5,
      nj = G2.j1 - G2.j0 + 5,
      M2 = new Uint8Array(ni * nj);
    for (let e = 0; e < m2; e += 2) M2[(SI[e] - i0) * nj + SI[e + 1] - j0] = 1;
    for (const p of T) {
      let f = 0;
      const g = (p.si - i0) * nj + p.sj - j0;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) f += M2[g + a * nj + b];
      p.inner = sstep(0.6, 0.95, f / 25);
    }
  }
  let area0 = 0,
    area1 = 0,
    cutArea = 0;
  const byGirth = T.slice().sort((a, b) => b.tube.rmax - a.tube.rmax || a.id - b.id);
  const maxMove = 0.12 * sc;
  for (const p of T) p.sub = p.w;
  for (let i = n - 1; i >= 0; i--) {
    const p = byGirth[i];
    if (p.par >= 0) T[p.par].sub += p.sub;
  }
  const cutCap = wsum * (tree ? 0.08 : 0.12) * Math.min(1.3, st);
  const splay = o.splay * Math.min(1.3, st);
  let ao = 0,
    maxN = 0;
  for (const p of T) {
    ao += p.N * 15;
    if (p.N > maxN) maxN = p.N;
  }
  const ARENA = new Float32Array(ao);
  ao = 0;
  const along = new Float64Array(maxN);
  for (const p of byGirth) {
    const t = p.tube,
      N = p.N,
      par = p.par >= 0 ? T[p.par] : null;
    if (tree && par && t.len < 0.25) p.c = par.c;
    NB[0] = p.c0;
    NB[1] = p.c2;
    NB[2] = p.na;
    NB[3] = p.nb;
    field(p.tip[0], p.tip[1], p.tip[2], p.c, true, false, true);
    p.core = W[3];
    p.gap = W[4] * mix(0.6, 1, p.inner);
    const leaf = p.kids === 0,
      tipMove = [W[0], W[1], W[2]];
    const chance = Math.min(0.95, o.cut * fc * Math.min(1.5, st) * p.gap * colK);
    if (par && par.gone) p.gone = true;
    else if (tree)
      p.gone =
        p.gap > 0.45 &&
        p.inner > 0.4 &&
        p.sub < wsum * 0.035 &&
        (par || t.len < 0.4) &&
        p.rank < chance &&
        cutArea < cutCap &&
        n > 20;
    else p.gone = leaf && p.gap > 0.5 && p.inner > 0.6 && t.len < 0.3 && p.rank < chance && cutArea < cutCap && n > 20;
    if (p.gone && !(par && par.gone)) cutArea += p.sub;
    const P = ARENA.subarray(ao, ao + N * 3),
      R = ARENA.subarray(ao + N * 3, ao + N * 4),
      A = ARENA.subarray(ao + N * 4, ao + N * 12);
    p.M = ARENA.subarray(ao + N * 12, ao + N * 15);
    ao += N * 15;
    const slim = sstep(2.5, 6, t.len / Math.max(t.rmax, 1e-3));
    const shorten = leaf ? 1 - Math.min(0.6, 0.55 * st * fk * p.gap) * mix(0.4, 1, p.inner) * mix(0.5, 1, slim) : 1;
    const girth =
      1 +
      thick * colK * p.core * (0.4 + 0.6 * sstep(0.1, 0.4, p.sun)) * clamp(0.025 / t.rmax, 0.4, 1.2) -
      0.1 * Math.min(1.5, st) * p.gap;
    p.girth = girth;
    const keep = mix(0.6, 1, p.inner);
    let r0, r1, r2;
    if (par && par.M) {
      r0 = par.M[p.pk * 3];
      r1 = par.M[p.pk * 3 + 1];
      r2 = par.M[p.pk * 3 + 2];
    } else {
      const w0 = tree ? 0.15 : 0.45,
        c = C[p.c],
        up = tipMove[0] * c.ux + tipMove[1] * c.uy + tipMove[2] * c.uz,
        wu = 0.3;
      r0 = ((tipMove[0] - c.ux * up) * w0 + c.ux * up * wu) * keep;
      r1 = ((tipMove[1] - c.uy * up) * w0 + c.uy * up * wu) * keep;
      r2 = ((tipMove[2] - c.uz * up) * w0 + c.uz * up * wu) * keep;
    }
    {
      const c = C[p.c],
        [dx, dy, dz] = p.dir;
      let sx = rnd() - 0.5,
        sy = rnd() - 0.5,
        sz = rnd() - 0.5;
      let ox = p.tip[0] - c.x,
        oy = p.tip[1] - c.y,
        oz = p.tip[2] - c.z;
      const ol = Math.hypot(ox, oy, oz) || 1;
      sx += (ox / ol) * 0.35;
      sy += (oy / ol) * 0.35;
      sz += (oz / ol) * 0.35;
      const d = sx * dx + sy * dy + sz * dz;
      sx -= dx * d;
      sy -= dy * d;
      sz -= dz * d;
      const sl = Math.hypot(sx, sy, sz) || 1,
        amt = (Math.min(t.len, 0.3) * splay * mix(0.4, 1.3, rnd()) * mix(0.5, 1, slim)) / sl;
      tipMove[0] = tipMove[0] * keep + sx * amt;
      tipMove[1] = tipMove[1] * keep + sy * amt;
      tipMove[2] = tipMove[2] * keep + sz * amt;
      p.sp = [sx * amt, sy * amt, sz * amt];
    }
    const bend = Math.min(maxMove, t.len * mix(0.25, 0.45, slim));
    let acc = 0;
    for (let k = 1; k < N; k++) {
      acc += Math.hypot(t.P[k * 3] - t.P[k * 3 - 3], t.P[k * 3 + 1] - t.P[k * 3 - 2], t.P[k * 3 + 2] - t.P[k * 3 - 1]);
      along[k] = acc;
    }
    const long = t.len > D * 0.8;
    const gone = !!p.gone;
    const gk0 = mix(1, shorten, 0.6),
      st1 = Math.min(1, st),
      inK = mix(0.6, 1, p.inner);
    let fb = 0,
      fx = 0,
      fy = 0,
      fz = 0;
    if (!long) {
      fx = tipMove[0] - r0;
      fy = tipMove[1] - r1;
      fz = tipMove[2] - r2;
      fb = Math.hypot(fx, fy, fz);
      if (fb > bend) {
        fx *= bend / fb;
        fy *= bend / fb;
        fz *= bend / fb;
      }
    }
    for (let k = 0; k < N; k++) {
      const f = along[k] / (acc || 1);
      let x = t.P[k * 3],
        y = t.P[k * 3 + 1],
        z = t.P[k * 3 + 2];
      if (shorten < 1) {
        x = t.P[0] + (x - t.P[0]) * shorten;
        y = t.P[1] + (y - t.P[1]) * shorten;
        z = t.P[2] + (z - t.P[2]) * shorten;
      }
      let bx = fx,
        by = fy,
        bz = fz;
      if (long || !gone) field(x, y, z, p.c, long, !gone);
      if (long) {
        bx = W[0] * keep + p.sp[0] - r0;
        by = W[1] * keep + p.sp[1] - r1;
        bz = W[2] * keep + p.sp[2] - r2;
        const bl = Math.hypot(bx, by, bz);
        if (bl > bend) {
          bx *= bend / bl;
          by *= bend / bl;
          bz *= bend / bl;
        }
      }
      const w = f * (0.7 + 0.3 * f);
      let mx = r0 + bx * w,
        my = r1 + by * w,
        mz = r2 + bz * w;
      if (my > 0.07) my = 0.07;
      p.M[k * 3] = mx;
      p.M[k * 3 + 1] = my;
      p.M[k * 3 + 2] = mz;
      P[k * 3] = x + mx;
      P[k * 3 + 1] = y + my;
      P[k * 3 + 2] = z + mz;
      if (gone) continue;
      const gk =
        mix(1, girth, girth > 1 ? 1 - 0.8 * sstep(0.3, 1, f) : 1) * gk0 * (1 - 0.12 * sstep(0.5, 0.9, f) * st1);
      R[k] = t.R[k] * gk;
      const a = k * 8;
      A[a] = W[3];
      A[a + 1] = W[4] * inK;
      A[a + 2] = W[5];
      A[a + 3] = W[6];
      A[a + 4] = W[7];
      A[a + 5] = f;
    }
    p.P = P;
    p.R = R;
    p.A = A;
    p.len = t.len * shorten;
    area0 += p.w;
    if (!p.gone) area1 += p.w * girth * shorten;
  }
  const hold = clamp(area0 / Math.max(area1, 1e-9), 0.97, tree ? 1.1 : 1.08);
  for (const p of T) if (!p.gone) for (let k = 0; k < p.N; k++) p.R[k] *= hold;
  const L = bakeGrid(T, sun, Math.max(0.03, D / 9), D * 1.2, eye);
  let kx = sun[0] * 1.6,
    ky = 0.5 + sun[1] * 0.6,
    kz = sun[2] * 1.6;
  {
    const l = Math.hypot(kx, ky, kz);
    kx /= l;
    ky /= l;
    kz /= l;
  }
  const cst = Math.min(1.6, st) * mix(0.9, 1, sstep(2, 4.5, col.filmDist || dist));
  const px = Math.max(0.002, (col.filmDist || dist) * 0.0014);
  for (const p of T) {
    if (p.gone) continue;
    const thin = mix(1, sstep(0.7, 2.2, (2 * p.tube.rmax) / px), o.calm);
    p.thin = thin;
    const lk = mix(0.8, 1, litK(p.sun)) * mix(0.7, 1, thin),
      c = C[p.c],
      low = sstep(0.1, -0.5, p.merit - meanMerit);
    for (let k = 0; k < p.N; k++) {
      const a = k * 8,
        A = p.A,
        x = p.P[k * 3],
        y = p.P[k * 3 + 1],
        z = p.P[k * 3 + 2];
      const r = L(x, y, z, A[a + 2], A[a + 3], A[a + 4]);
      const core = tree ? mix(A[a], p.core, 0.4) : mix(A[a], p.core, 0.7),
        gap = tree ? mix(A[a + 1], p.gap, 0.4) : mix(A[a + 1], p.gap, 0.7);
      const h = ((x - c.x) * c.ux + (y - c.y) * c.uy + (z - c.z) * c.uz) / D;
      const deep = sstep(0.0, -0.4, h);
      const form = (A[a + 2] - c.ux) * kx + (A[a + 3] - c.uy) * ky + (A[a + 4] - c.uz) * kz;
      let cv =
        1 - o.cav * (1.1 * gap + 0.35 * deep + 0.2 * (1 - r[0]) + 0.1 * low) + 0.6 * core * c.h + (c.h - 0.95) * 0.6;
      cv += o.form * form * 0.8;
      let sv =
        1 - o.shade * (1.1 * gap + 0.35 * deep + 0.4 * (1 - r[1]) + 0.1 * low) + 0.6 * core * c.h + (c.h - 0.95) * 0.6;
      sv += o.form * form * 0.8;
      A[a + 6] = clamp(1 + (cv - 0.6) * 0.6 * lk, 0.05, 1.95);
      A[a + 7] = clamp(1 + (sv - 0.6) * 0.6 * lk, 0.05, 1.95);
    }
  }
  const shared = !!col.filmDist && col.filmDist < o.shared;
  const budget = Math.max(
    col.tris,
    Math.min(
      (col.budget || col.tris * 3) * o.spend,
      dist < o.near && !shared
        ? 1e9
        : col.tris * (dist < 5 ? mix(6, 3, sstep(2, 5, dist)) : mix(3, 1.6, sstep(5, 12, dist))),
    ),
  );
  const live = T.filter((p) => !p.gone);
  const near01 = 1 - sstep(2, 4.5, col.filmDist ? Math.max(dist, col.filmDist * 0.8) : dist),
    dk = col.form === 'branch' ? 0.75 : 1;
  const dome = clamp(o.dome * dk * mix(1, 0.6, near01) * Math.min(1.2, st), 0, 0.95);
  const facing = eye[0] * sun[0] + eye[1] * sun[1] + eye[2] * sun[2],
    bl = sstep(0.15, 0.5, -facing);
  const own = o.own * mix(o.ownFar * mix(1.2, 0.4, bl), 1, near01) * Math.min(1.2, st);
  const gainK = o.gain * (1 + o.back * (bl - 0.5) * Math.min(1.3, st));
  const isNear = dist < o.near && !shared && o.shoots > 0 && budget > col.tris * 2.5 && live.length > 3;
  const holdLight = makeBalance(col, isNear ? eyeNear : eye, sun, o);
  const SUNS = new Float64Array(n);
  for (let i = 0; i < n; i++) SUNS[i] = T[i].sun;
  const sunHi = SUNS.sort()[Math.floor(n * 0.75)];
  const depthK = Math.min(0.92, o.depth * cst * mix(0.55, 1, sstep(0.12, 0.4, sunHi)));
  const emitRest = (O) => {
    for (const p of rest) {
      const v0 = O.nv;
      for (let v = p.v0; v < p.v1; v++) {
        const i = O.copy(m, v),
          x = F[v * 8],
          y = F[v * 8 + 1],
          z = F[v * 8 + 2];
        field(x, y, z, -1, true, false);
        const s = Math.min(0, W[0] * ax + W[1] * ay + W[2] * az) * 0.6;
        O.pos(i, x + ax * s, y + ay * s, z + az * s);
        const lk = 1;
        const r = L(x, y, z, ax, ay, az);
        O.light(
          i,
          clamp(1 + (0.4 - o.cav * (0.8 * W[4] + 0.3 + 0.5 * (1 - r[0]))) * 0.6 * lk, 0.05, 1.9),
          clamp(1 + (0.4 - o.shade * (0.9 * W[4] + 0.4 + 0.6 * (1 - r[1]))) * 0.6 * lk, 0.05, 1.9),
          0.6,
          0,
        );
      }
      for (let e = p.i0; e < p.i1; e += 3)
        O.tri(col.i[e] - p.v0 + v0, col.i[e + 1] - p.v0 + v0, col.i[e + 2] - p.v0 + v0);
    }
  };
  const foot = col.foot || dist * 0.00094;
  if (isNear) {
    const tubes = [];
    for (const p of live) {
      const t = p.tube,
        Cc = new Float32Array(t.rings * 4),
        src = new Int32Array(t.rings);
      for (let k = 0; k < t.rings; k++) {
        Cc[k * 4] = p.P[k * 3];
        Cc[k * 4 + 1] = p.P[k * 3 + 1];
        Cc[k * 4 + 2] = p.P[k * 3 + 2];
        Cc[k * 4 + 3] = p.R[k];
        src[k] = p.v0 + k * t.sides;
      }
      const e = (p.N - 1) * 3,
        tip = [p.P[e], p.P[e + 1], p.P[e + 2]];
      tubes.push({
        rings: t.rings,
        C: Cc,
        src,
        wk: (t.sides / Math.PI) * Math.sin(Math.PI / t.sides),
        cap: t.cap,
        tip,
        capLen: t.cap ? Math.hypot(tip[0] - p.P[e - 3], tip[1] - p.P[e - 2], tip[2] - p.P[e - 1]) : 0,
        len: p.len,
        tipV: p.v1 - 1,
        own: p,
        bushy: (1 - 0.9 * p.gap) * mix(0.7, 1.15, p.core) * mix(0.5, 1, sstep(0.05, 0.3, p.sun)),
      });
    }
    let ux = 0,
      uy = 0,
      uz = 0;
    for (const p of live) {
      ux += p.dir[0];
      uy += p.dir[1];
      uz += p.dir[2];
    }
    {
      const l = Math.hypot(ux, uy, uz) || 1;
      ux /= l;
      uy = uy / l + 0.4;
      uz /= l;
      const l2 = Math.hypot(ux, uy, uz) || 1;
      ux /= l2;
      uy /= l2;
      uz /= l2;
    }
    const up = [ux, uy, uz],
      sv = { M: gviews(m.buf) };
    const scale = clamp(Math.pow(dist / 2, 0.6), 1, 2.6),
      edge = col.edge || Math.max(0.006, dist * 0.00376);
    const limbB = Math.max(col.tris, (budget - restTris) * (tree ? 0.6 : 0.8));
    const sk = growSkeleton(col, sv, tubes, {
      scale,
      up,
      perLimb: limbB / tubes.length,
      cover: tree ? 1.15 : 1.05,
      bushy: o.bushy * o.shoots * (tree ? 0.75 : 1),
      nubs: tree ? 0.6 : 1,
      root: tree ? 0 : 0.02,
    });
    sk.limbs = sk.limbs.filter((l) => {
      if (!l.order) return true;
      const e = (l.n - 1) * 3;
      field(l.P[e], l.P[e + 1], l.P[e + 2], l.own.c, false, false);
      return W[4] < 0.5;
    });
    const post = (G) => (l, v0, v1) => {
      const p = l.own,
        A = p.A,
        N = p.N;
      for (let i = v0; i < v1; i++) {
        const x = G.F[i * 8],
          y = G.F[i * 8 + 1],
          z = G.F[i * 8 + 2];
        let k = 0,
          bd = 1e9;
        for (let j = 0; j < N; j++) {
          const d = (p.P[j * 3] - x) ** 2 + (p.P[j * 3 + 1] - y) ** 2 + (p.P[j * 3 + 2] - z) ** 2;
          if (d < bd) {
            bd = d;
            k = j;
          }
        }
        const a = k * 8,
          e = i * 32;
        G.X[i * 4] = A[a + 6] * mix(1, G.X[i * 4] / 0.8, 0.25);
        G.X[i * 4 + 1] = A[a + 7] * mix(1, G.X[i * 4 + 1] / 0.85, 0.25);
        const qx = mix(G.S[e + 12] / 127, A[a + 2], dome),
          qy = mix(G.S[e + 13] / 127, A[a + 3], dome),
          qz = mix(G.S[e + 14] / 127, A[a + 4], dome);
        G.nrm(i, qx, qy, qz);
        G.A[i * 3] = x - p.M[k * 3];
        G.A[i * 3 + 1] = y - p.M[k * 3 + 1];
        G.A[i * 3 + 2] = z - p.M[k * 3 + 2];
      }
    };
    const emitG = (q, keep, fat) => {
      const G = new GOut(sv.M, (limbB * 0.8) | 0, true);
      emitSkeleton(G, sk, q, { keep, fat, edge, own, maps: o.maps, post: post(G) });
      traceLight(G, sun, { cell: Math.max(0.015, edge * 2), reach: 0.12 * scale, up, cav: 0.35, sun: 0.3, kappa: 1.2 });
      const O = new Out(G.nv + 1024);
      O.hasX = true;
      O.hasAnchor = true;
      O.W.set(G.W.subarray(0, G.nv * 8));
      O.A.set(G.A.subarray(0, G.nv * 3));
      O.nv = G.nv;
      for (let i = 0; i < G.nv; i++) O.light(i, G.X[i * 4], G.X[i * 4 + 1], G.X[i * 4 + 2], G.X[i * 4 + 3]);
      O.room(G.ni);
      O.I.set(G.I.subarray(0, G.ni));
      O.ni = G.ni;
      emitRest(O);
      const r = O.pack();
      holdLight(r, gainK * o.nearGain, depthK, 0.7);
      return r;
    };
    if (sk.limbs.length) {
      const q = fitQ(sk, limbB, edge),
        base = emitG(q, 1, 1),
        levels = [];
      if (o.levels) {
        let prev = base.i.length / 3;
        [
          [0.62, 0.7, 1.08],
          [0.42, 0.45, 1.16],
          [0.28, 0.25, 1.25],
          [0.18, 0.1, 1.35],
        ].forEach(([f, keep, fat], i) => {
          if (prev * 0.6 < col.tris * 1.3) return;
          const r = emitG(Math.max(0.15, q * f), keep, fat),
            nt = r.i.length / 3;
          if (nt > prev * 0.8) return;
          levels.push({ err: foot * 1.5 * Math.pow(1.8, i) * 1.3, ...r });
          prev = nt;
        });
      }
      return { ...base, levels, hold: false, reduce: 'thin', deepen: o.deepen > 0 ? o.deepen : false };
    }
  }
  const shoots = [];
  if (o.fork > 0 && st > 0 && budget > col.tris * 1.7 && dist < 11) {
    const room = Math.floor((budget * 0.2) / 15),
      rate = (tree ? 0.7 : 0.3) * o.fork * mix(1, 1.6, near01);
    const off = Math.floor(rnd() * live.length);
    for (let j = 0; j < live.length && shoots.length < room; j++) {
      const p = live[(j + off) % live.length];
      if (p.core < 0.4 || p.gap > 0.2 || p.sun < 0.15 || p.len < 0.07 || p.tube.rmax < 0.012 || !p.tube.cap || p.N < 3)
        continue;
      const cnt = tree ? Math.floor((p.len / 0.14) * rate + rnd()) : rnd() < rate ? 1 : 0;
      for (let c = 0; c < Math.min(cnt, 3); c++) {
        const N = p.N,
          k = clamp(Math.round((N - 1) * mix(0.35, 0.65, rnd())), 1, N - 2);
        const P = p.P,
          a = k * 3,
          tx = P[a + 3] - P[a - 3],
          ty = P[a + 4] - P[a - 2],
          tz = P[a + 5] - P[a - 1],
          tl = Math.hypot(tx, ty, tz) || 1;
        let sx = rnd() - 0.5,
          sy = rnd() - 0.3,
          sz = rnd() - 0.5;
        const d = (sx * tx + sy * ty + sz * tz) / (tl * tl);
        sx -= tx * d;
        sy -= ty * d;
        sz -= tz * d;
        const sl = Math.hypot(sx, sy, sz) || 1;
        let dx = (tx / tl) * 0.75 + (sx / sl) * 0.8,
          dy = (ty / tl) * 0.75 + (sy / sl) * 0.8,
          dz = (tz / tl) * 0.75 + (sz / sl) * 0.8;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        const r = Math.max(px * 0.9, p.R[k] * 0.75);
        if (r > p.R[k] * 1.05) continue;
        const len = clamp(p.len * mix(0.4, 0.65, rnd()), 0.04, tree ? 0.14 : 0.1);
        field(P[a] + dx * len, P[a + 1] + dy * len, P[a + 2] + dz * len, p.c, false, false);
        if (W[4] > 0.4) continue;
        shoots.push({ p, k, r, len, d: [dx, dy, dz], t: [tx / tl, ty / tl, tz / tl], rank: rnd() });
      }
    }
  }
  const CT = costTable(live);
  const cost = (mult, cap = Infinity) => costAll(CT, live.length, restTris, mult, cap);
  let mult = 1;
  {
    const target = budget - shoots.length * 15;
    let lo = 1,
      hi = 8;
    if (cost(hi, target) <= target) mult = hi;
    else {
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (cost(mid, target) <= target) lo = mid;
        else hi = mid;
      }
      mult = lo;
    }
  }
  const emit = (mult, keepShoots) => {
    const O = new Out(Math.ceil(cost(mult) * 0.8) + 256);
    O.hasX = true;
    O.hasAnchor = true;
    emitRest(O);
    for (const p of live) {
      const r = resOf(p, mult);
      skin(O, m, p, r[0], r[1], r[2], dome, own * mix(0.4, 1, p.thin), o.maps);
    }
    for (const s of shoots) {
      if (s.rank > keepShoots) continue;
      const p = s.p,
        a = s.k * 3,
        P = p.P,
        [dx, dy, dz] = s.d,
        [tx, ty, tz] = s.t,
        len = s.len + p.R[s.k];
      const pts = [
        P[a],
        P[a + 1],
        P[a + 2],
        P[a] + dx * len * 0.6,
        P[a + 1] + dy * len * 0.6,
        P[a + 2] + dz * len * 0.6,
        P[a] + dx * len * 0.9 + tx * len * 0.25,
        P[a + 1] + dy * len * 0.9 + ty * len * 0.25,
        P[a + 2] + dz * len * 0.9 + tz * len * 0.25,
      ];
      const t = p.tube,
        src = p.v0 + Math.min(s.k, t.rings - 1) * t.sides,
        A = p.A,
        b = s.k * 8,
        b1 = (p.N - 1) * 8;
      const tipv = U[(p.v1 - 1) * 32 + 21],
        yv = U[(p.v1 - 1) * 32 + 31],
        aov = U[(p.v1 - 1) * 32 + 20];
      O.tube(m, src, pts, [s.r, s.r * 0.7, 0], 5, (i, f) => {
        const e = i * 32;
        O.nrm(
          i,
          mix(O.S[e + 12] / 127, A[b + 2], dome),
          mix(O.S[e + 13] / 127, A[b + 3], dome),
          mix(O.S[e + 14] / 127, A[b + 4], dome),
        );
        O.U[e + 20] = mix(U[src * 32 + 20], aov, f);
        O.U[e + 21] = mix(U[src * 32 + 21], tipv, f * 0.9);
        O.U[e + 31] = mix(U[src * 32 + 31], yv, f * 0.9);
        O.anchor(i, O.F[i * 8] - p.M[a], O.F[i * 8 + 1] - p.M[a + 1], O.F[i * 8 + 2] - p.M[a + 2]);
        O.light(
          i,
          mix(A[b + 6], A[b1 + 6], f * 0.6) * mix(0.85, 1.05, f),
          mix(A[b + 7], A[b1 + 7], f * 0.6) * mix(0.85, 1.05, f),
          o.maps,
          own * mix(0.4, 1, p.thin) * 0.8,
        );
      });
    }
    const r = O.pack();
    holdLight(r, gainK, depthK);
    return r;
  };
  const base = emit(mult, 1);
  const levels = [];
  if (o.levels) {
    let prev = base.i.length / 3,
      mu = mult,
      l = 0;
    while (l < 4 && mu > 1.05) {
      const target = prev / 2;
      let lo = 1,
        hi = mu;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (cost(mid) <= target) lo = mid;
        else hi = mid;
      }
      mu = lo;
      l++;
      const r = emit(mu, l === 1 ? 0.8 : 0.5);
      const nt = r.i.length / 3;
      if (nt > prev * 0.8) {
        if (mu <= 1.05) break;
        continue;
      }
      levels.push({ err: foot * 1.5 * Math.pow(1.8, l - 1) * 1.3, ...r });
      prev = nt;
    }
  }
  return { ...base, levels, hold: false, reduce: 'thin', deepen: o.deepen > 0 ? o.deepen : false };
}

function resOf(p, mult) {
  const t = p.tube;
  if (mult <= 1.05) return [t.sides, 1, 0];
  const k = 1 + (mult - 1) * (0.55 + 0.9 * p.core) * clamp(t.rmax / 0.02, 0.6, 1.4);
  const seg = t.len / Math.max(1, t.rings - 1);
  let sub = 1;
  if (k > 2.4 && seg > t.rmax * 1.5) sub = 2;
  if (k > 6 && seg > t.rmax * 3) sub = 3;
  const sides = clamp(Math.round((t.sides * k) / sub), t.sides, 12);
  const tip = t.cap && k > 3 && sides >= 6 ? 1 : 0;
  return [sides, t.rings > 1 ? sub : 1, tip];
}

function costTable(live) {
  const T = new Float64Array(live.length * 8);
  for (let i = 0; i < live.length; i++) {
    const p = live[i],
      t = p.tube,
      o = i * 8;
    T[o] = 0.55 + 0.9 * p.core;
    T[o + 1] = clamp(t.rmax / 0.02, 0.6, 1.4);
    T[o + 2] = t.len / Math.max(1, t.rings - 1);
    T[o + 3] = t.rmax;
    T[o + 4] = t.sides;
    T[o + 5] = t.rings;
    T[o + 6] = t.cap ? 1 : 0;
  }
  return T;
}
function costAll(T, n, s, mult, cap) {
  const plain = mult <= 1.05,
    m1 = mult - 1;
  for (let o = 0, e = n * 8; o < e; o += 8) {
    let sd = T[o + 4],
      sub = 1,
      tip = 0;
    const rings = T[o + 5],
      cp = T[o + 6];
    if (!plain) {
      const k = 1 + m1 * T[o] * T[o + 1],
        seg = T[o + 2],
        rm = T[o + 3];
      if (k > 2.4 && seg > rm * 1.5) sub = 2;
      if (k > 6 && seg > rm * 3) sub = 3;
      sd = clamp(iround((sd * k) / sub), sd, 12);
      tip = cp && k > 3 && sd >= 6 ? 1 : 0;
      if (!(rings > 1)) sub = 1;
    }
    s += ((rings - 1) * sub + tip) * sd * 2 + (cp ? sd : 0);
    if (s > cap) return s;
  }
  return s;
}

function closer(x, y, z, d) {
  const l = Math.sqrt(x * x + y * y + z * z),
    m = d * 1e-9 + 1e-300;
  if (l < d - m) return true;
  if (l > d + m) return false;
  return Math.hypot(x, y, z) < d;
}

const sideTabs = new Map();
function sideTab(s0, sides) {
  const key = s0 * 64 + sides;
  let T = sideTabs.get(key);
  if (!T) {
    T = {
      i0: new Int32Array(sides),
      i1: new Int32Array(sides),
      w: new Float64Array(sides),
      wk:
        sides === s0
          ? 1
          : clamp(
              Math.sqrt((s0 * Math.sin((2 * Math.PI) / s0)) / (sides * Math.sin((2 * Math.PI) / sides))),
              0.75,
              1.2,
            ) * (s0 === 3 ? 1.16 : 1.06),
    };
    for (let s = 0; s < sides; s++) {
      const u = (s / sides) * s0,
        i0 = Math.min(s0 - 1, Math.floor(u + 1e-6));
      T.i0[s] = i0;
      T.i1[s] = (i0 + 1) % s0;
      T.w[s] = u - i0;
    }
    sideTabs.set(key, T);
  }
  return T;
}
let SKQ = new Float64Array(256),
  SKL = new Float64Array(9 * 32),
  SKE = new Float64Array(1024);

function putN(S, e, nx, ny, nz, dx, dy, dz, dome) {
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (l > 1e-100 && l < 1e100) {
    const qx = mix(nx / l, dx, dome),
      qy = mix(ny / l, dy, dome),
      qz = mix(nz / l, dz, dome),
      ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (ql > 1e-3 && ql < 1e100) {
      const x = (qx / ql) * 127 + 0.5,
        y = (qy / ql) * 127 + 0.5,
        z = (qz / ql) * 127 + 0.5;
      const fx = Math.floor(x),
        fy = Math.floor(y),
        fz = Math.floor(z),
        rx = x - fx,
        ry = y - fy,
        rz = z - fz;
      if (rx > 1e-6 && rx < 0.999999 && ry > 1e-6 && ry < 0.999999 && rz > 1e-6 && rz < 0.999999) {
        S[e + 12] = fx;
        S[e + 13] = fy;
        S[e + 14] = fz;
        return;
      }
    }
  }
  const h = Math.hypot(nx, ny, nz) || 1;
  const qx = mix(nx / h, dx, dome),
    qy = mix(ny / h, dy, dome),
    qz = mix(nz / h, dz, dome),
    ql = Math.hypot(qx, qy, qz) || 1;
  S[e + 12] = s8(qx / ql);
  S[e + 13] = s8(qy / ql);
  S[e + 14] = s8(qz / ql);
}

function skin(O, m, p, sides, sub, tip, dome, own, maps) {
  const t = p.tube,
    s0 = t.sides,
    F = m.F,
    S = m.S,
    SW = m.W,
    P = p.P,
    A = p.A,
    N = p.N,
    tP = t.P;
  const v0 = O.nv,
    rings = (t.rings - 1) * sub + 1;
  const tab = sideTab(s0, sides),
    wk = tab.wk,
    I0 = tab.i0,
    I1 = tab.i1,
    WT = tab.w;
  const need = (rings + tip) * sides + 1;
  while (v0 + need > O.cap) O.alloc(O.cap * 2);
  const OF = O.F,
    OS = O.S,
    OW = O.W,
    OA = O.A,
    OX = O.X,
    maps8 = q8(maps),
    own8 = q8(own);
  if (SKQ.length < N * 4) SKQ = new Float64Array(N * 8);
  const Q = SKQ;
  for (let k = 0; k < N; k++) {
    const a = Math.max(0, k - 1) * 3,
      b = Math.min(N - 1, k + 1) * 3;
    let x0 = tP[b] - tP[a],
      y0 = tP[b + 1] - tP[a + 1],
      z0 = tP[b + 2] - tP[a + 2],
      l = Math.hypot(x0, y0, z0) || 1;
    x0 /= l;
    y0 /= l;
    z0 /= l;
    let x1 = P[b] - P[a],
      y1 = P[b + 1] - P[a + 1],
      z1 = P[b + 2] - P[a + 2];
    l = Math.hypot(x1, y1, z1) || 1;
    x1 /= l;
    y1 /= l;
    z1 /= l;
    Q[k * 4] = y0 * z1 - z0 * y1;
    Q[k * 4 + 1] = z0 * x1 - x0 * z1;
    Q[k * 4 + 2] = x0 * y1 - y0 * x1;
    Q[k * 4 + 3] = 1 / (1 + Math.max(-0.5, x0 * x1 + y0 * y1 + z0 * z1));
  }
  const nsrc = t.rings * s0;
  if (SKE.length < nsrc * 4) SKE = new Float64Array(nsrc * 8);
  const E = SKE;
  for (let k = 0, e = 0, v = p.v0 * 8; k < t.rings; k++)
    for (let s = 0; s < s0; s++, e += 4, v += 8) {
      const ex = F[v] - tP[k * 3],
        ey = F[v + 1] - tP[k * 3 + 1],
        ez = F[v + 2] - tP[k * 3 + 2];
      E[e] = ex;
      E[e + 1] = ey;
      E[e + 2] = ez;
      E[e + 3] = Math.sqrt(ex * ex + ey * ey + ez * ez);
    }
  const g0 = (k) => (t.R[k] > 1e-6 ? (p.R[k] / t.R[k]) * wk : 1);
  const cr = (c, k, f) => {
    const b = P[k * 3 + c],
      cc = P[k * 3 + 3 + c],
      a = k > 0 ? P[k * 3 - 3 + c] : 2 * b - cc,
      d = k + 2 < N ? P[k * 3 + 6 + c] : 2 * cc - b;
    return b + 0.5 * f * (cc - a + f * (2 * a - 5 * b + 4 * cc - d + f * (3 * (b - cc) + d - a)));
  };
  const last = SKL;
  let i = v0;
  for (let r = 0; r < rings; r++) {
    const k = Math.min(t.rings - 1, Math.floor(r / sub)),
      f = (r - k * sub) / sub,
      k1 = Math.min(t.rings - 1, k + 1);
    const cx = f ? cr(0, k, f) : P[k * 3],
      cy = f ? cr(1, k, f) : P[k * 3 + 1],
      cz = f ? cr(2, k, f) : P[k * 3 + 2];
    const gk = mix(g0(k), g0(k1), f),
      keepLast = tip && r === rings - 1;
    const qa = Q[k * 4],
      qb = Q[k * 4 + 1],
      qc = Q[k * 4 + 2],
      qs = Q[k * 4 + 3];
    const aa = k * 8,
      ab = Math.min(N - 1, k + 1) * 8;
    const dx = mix(A[aa + 2], A[ab + 2], f),
      dy = mix(A[aa + 3], A[ab + 3], f),
      dz = mix(A[aa + 4], A[ab + 4], f);
    const l0 = g8(mix(A[aa + 6], A[ab + 6], f)),
      l1 = g8(mix(A[aa + 7], A[ab + 7], f));
    const ra = k * s0,
      rc = k1 * s0,
      f0 = 1 - f;
    for (let s = 0; s < sides; s++, i++) {
      const i0 = I0[s],
        i1 = I1[s],
        w = WT[s];
      const va = p.v0 + ra + i0,
        vb = p.v0 + ra + i1,
        vc = p.v0 + rc + i0,
        vd = p.v0 + rc + i1;
      if (w < 1e-4 && f === 0) {
        const o = i * 8,
          q = va * 8;
        OW[o + 3] = SW[q + 3];
        OW[o + 4] = SW[q + 4];
        OW[o + 5] = SW[q + 5];
        OW[o + 6] = SW[q + 6];
        OW[o + 7] = SW[q + 7];
      } else if (f === 0) mixRest(O, i, m, va, vb, w);
      else if (w < 1e-4) mixRest(O, i, m, va, vc, f);
      else mixRest(O, i, m, w < 0.5 ? va : vb, w < 0.5 ? vc : vd, f);
      let ox = 0,
        oy = 0,
        oz = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        px = 0,
        py = 0,
        pz = 0,
        rl = 0;
      const w0 = 1 - w;
      for (let q = 0; q < 4; q++) {
        const ww = (q & 1 ? w : w0) * (q & 2 ? f : f0);
        if (ww < 1e-5) continue;
        const v = q === 0 ? va : q === 1 ? vb : q === 2 ? vc : vd,
          e = (v - p.v0) * 4;
        px += F[v * 8] * ww;
        py += F[v * 8 + 1] * ww;
        pz += F[v * 8 + 2] * ww;
        ox += E[e] * ww;
        oy += E[e + 1] * ww;
        oz += E[e + 2] * ww;
        rl += E[e + 3] * ww;
        nx += S[v * 32 + 12] * ww;
        ny += S[v * 32 + 13] * ww;
        nz += S[v * 32 + 14] * ww;
      }
      let sc = gk;
      if (w > 1e-4) sc *= rl / (Math.hypot(ox, oy, oz) || 1);
      const e = i * 32;
      if (OS[e + 27] > 0) OS[e + 27] = Math.min(127, iround(OS[e + 27] * gk));
      let x = ox * sc,
        y = oy * sc,
        z = oz * sc;
      let ux = qb * z - qc * y,
        uy = qc * x - qa * z,
        uz = qa * y - qb * x;
      const rx = x + ux + (qb * uz - qc * uy) * qs,
        ry = y + uy + (qc * ux - qa * uz) * qs,
        rz = z + uz + (qa * uy - qb * ux) * qs;
      if (keepLast) {
        const o = s * 9;
        last[o] = rx;
        last[o + 1] = ry;
        last[o + 2] = rz;
        last[o + 3] = nx;
        last[o + 4] = ny;
        last[o + 5] = nz;
        last[o + 6] = px;
        last[o + 7] = py;
        last[o + 8] = pz;
      }
      OF[i * 8] = cx + rx;
      OF[i * 8 + 1] = cy + ry;
      OF[i * 8 + 2] = cz + rz;
      ux = qb * nz - qc * ny;
      uy = qc * nx - qa * nz;
      uz = qa * ny - qb * nx;
      putN(
        OS,
        e,
        nx + ux + (qb * uz - qc * uy) * qs,
        ny + uy + (qc * ux - qa * uz) * qs,
        nz + uz + (qa * uy - qb * ux) * qs,
        dx,
        dy,
        dz,
        dome,
      );
      OA[i * 3] = px;
      OA[i * 3 + 1] = py;
      OA[i * 3 + 2] = pz;
      OX[i * 4] = l0;
      OX[i * 4 + 1] = l1;
      OX[i * 4 + 2] = maps8;
      OX[i * 4 + 3] = own8;
    }
  }
  const put = (i, k, f, cx, cy, cz, ox, oy, oz, nx, ny, nz, ax_, ay_, az_) => {
    const a = k * 8,
      b = Math.min(N - 1, k + 1) * 8;
    OF[i * 8] = cx + ox;
    OF[i * 8 + 1] = cy + oy;
    OF[i * 8 + 2] = cz + oz;
    const qa = Q[k * 4],
      qb = Q[k * 4 + 1],
      qc = Q[k * 4 + 2],
      qs = Q[k * 4 + 3],
      ux = qb * nz - qc * ny,
      uy = qc * nx - qa * nz,
      uz = qa * ny - qb * nx;
    putN(
      OS,
      i * 32,
      nx + ux + (qb * uz - qc * uy) * qs,
      ny + uy + (qc * ux - qa * uz) * qs,
      nz + uz + (qa * uy - qb * ux) * qs,
      mix(A[a + 2], A[b + 2], f),
      mix(A[a + 3], A[b + 3], f),
      mix(A[a + 4], A[b + 4], f),
      dome,
    );
    OA[i * 3] = ax_;
    OA[i * 3 + 1] = ay_;
    OA[i * 3 + 2] = az_;
    OX[i * 4] = g8(mix(A[a + 6], A[b + 6], f));
    OX[i * 4 + 1] = g8(mix(A[a + 7], A[b + 7], f));
    OX[i * 4 + 2] = maps8;
    OX[i * 4 + 3] = own8;
  };
  let total = rings;
  if (tip) {
    const k = N - 2,
      v = p.v1 - 1,
      f = 0.5,
      cx = mix(P[k * 3], P[k * 3 + 3], f),
      cy = mix(P[k * 3 + 1], P[k * 3 + 4], f),
      cz = mix(P[k * 3 + 2], P[k * 3 + 5], f);
    const tx = S[v * 32 + 12],
      ty = S[v * 32 + 13],
      tz = S[v * 32 + 14];
    for (let s = 0; s < sides; s++) {
      const e = s * 9,
        src = p.v0 + k * s0 + Math.min(s0 - 1, Math.round((s / sides) * s0) % s0);
      mixRest(O, i, m, src, v, 0.45);
      put(
        i++,
        k,
        f,
        cx,
        cy,
        cz,
        last[e] * 0.55,
        last[e + 1] * 0.55,
        last[e + 2] * 0.55,
        last[e + 3] + tx * 0.6,
        last[e + 4] + ty * 0.6,
        last[e + 5] + tz * 0.6,
        mix(last[e + 6], F[v * 8], f),
        mix(last[e + 7], F[v * 8 + 1], f),
        mix(last[e + 8], F[v * 8 + 2], f),
      );
    }
    total++;
  }
  O.room((total - 1) * sides * 6 + sides * 3);
  const OI = O.I;
  let ni = O.ni;
  for (let r = 0; r < total - 1; r++)
    for (let s = 0; s < sides; s++) {
      const a = v0 + r * sides + s,
        b = v0 + r * sides + (s + 1 === sides ? 0 : s + 1);
      OI[ni] = a;
      OI[ni + 1] = b;
      OI[ni + 2] = b + sides;
      OI[ni + 3] = a;
      OI[ni + 4] = b + sides;
      OI[ni + 5] = a + sides;
      ni += 6;
    }
  if (t.cap) {
    const v = p.v1 - 1,
      k = N - 1;
    for (let c = 3; c < 8; c++) OW[i * 8 + c] = SW[v * 8 + c];
    put(
      i,
      k,
      0,
      P[k * 3],
      P[k * 3 + 1],
      P[k * 3 + 2],
      0,
      0,
      0,
      S[v * 32 + 12],
      S[v * 32 + 13],
      S[v * 32 + 14],
      F[v * 8],
      F[v * 8 + 1],
      F[v * 8 + 2],
    );
    const Lr = v0 + (total - 1) * sides;
    for (let s = 0; s < sides; s++) {
      OI[ni++] = Lr + s;
      OI[ni++] = Lr + (s + 1 === sides ? 0 : s + 1);
      OI[ni++] = i;
    }
    i++;
  }
  O.nv = i;
  O.ni = ni;
}

function bakeGrid(T, sun, cell, reach, eye) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (const p of T)
    for (let k = 0; k < p.N; k++) {
      const x = p.P[k * 3],
        y = p.P[k * 3 + 1],
        z = p.P[k * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  cell = Math.max(cell, Math.max(x1 - x0, y1 - y0, z1 - z0) / 64);
  const inv = 1 / cell;
  x0 -= cell;
  y0 -= cell;
  z0 -= cell;
  const nx = Math.ceil((x1 - x0) * inv) + 2,
    ny = Math.ceil((y1 - y0) * inv) + 2,
    nz = Math.ceil((z1 - z0) * inv) + 2,
    G = new Float32Array(nx * ny * nz);
  const idx = (x, y, z) => {
    const i = Math.floor((x - x0) * inv),
      j = Math.floor((y - y0) * inv),
      k = Math.floor((z - z0) * inv);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  for (const p of T) {
    if (p.gone) continue;
    for (let k = 1; k < p.N; k++) {
      const a = k * 3 - 3,
        P = p.P,
        l = Math.hypot(P[a + 3] - P[a], P[a + 4] - P[a + 1], P[a + 5] - P[a + 2]),
        n = Math.max(1, Math.ceil(l * inv * 1.5)),
        w = ((2 * p.R[k - 1] * l) / n) * inv * inv;
      for (let s = 0; s < n; s++) {
        const f = (s + 0.5) / n,
          e = idx(mix(P[a], P[a + 3], f), mix(P[a + 1], P[a + 4], f), mix(P[a + 2], P[a + 5], f));
        if (e >= 0) G[e] += w;
      }
    }
  }
  const steps = Math.max(3, Math.round(reach * inv)),
    out = new Float64Array(2),
    sx = sun[0],
    sy = sun[1],
    sz = sun[2];
  const B = { G, nx, ny, nz, x0, y0, z0, cell, inv, steps };
  return (x, y, z, ux, uy, uz) => {
    out[0] = 0.5 * march(B, x, y, z, ux, uy, uz) + 0.5 * marchUp(B, x, y, z);
    out[1] = march(B, x, y, z, sx, sy, sz);
    return out;
  };
}
function march(B, x, y, z, dx, dy, dz) {
  const G = B.G,
    nx = B.nx,
    ny = B.ny,
    nz = B.nz,
    x0 = B.x0,
    y0 = B.y0,
    z0 = B.z0,
    cell = B.cell,
    inv = B.inv,
    steps = B.steps;
  let tau = 0;
  for (let s = 1; s <= steps; s++) {
    const i = Math.floor((x + dx * s * cell - x0) * inv),
      j = Math.floor((y + dy * s * cell - y0) * inv),
      k = Math.floor((z + dz * s * cell - z0) * inv);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) break;
    const g = G[(j * nz + k) * nx + i];
    tau += s === 1 ? g * 0.4 : g * 1;
    if (tau > 4) break;
  }
  return tau === 0 ? 1 : Math.exp(-tau * 0.9);
}

function marchUp(B, x, y, z) {
  const G = B.G,
    nx = B.nx,
    ny = B.ny,
    nz = B.nz,
    y0 = B.y0,
    cell = B.cell,
    inv = B.inv,
    steps = B.steps;
  const i = Math.floor((x + 0 - B.x0) * inv),
    k = Math.floor((z + 0 - B.z0) * inv);
  if (i < 0 || k < 0 || i >= nx || k >= nz) return 1;
  let tau = 0;
  const sy = nz * nx,
    c = k * nx + i;
  for (let s = 1; s <= steps; s++) {
    const j = Math.floor((y + 1 * s * cell - y0) * inv);
    if (j < 0 || j >= ny) break;
    const g = G[j * sy + c];
    tau += s === 1 ? g * 0.4 : g * 1;
    if (tau > 4) break;
  }
  return tau === 0 ? 1 : Math.exp(-tau * 0.9);
}

let SQ = new Float32Array(3 * 8192),
  SB = new Int32Array(8192);
const SZ = new Float32Array(4096),
  ST = new Int32Array(4096);
function seenFrom(m, I, eye, c, rad) {
  const N = 64;
  let ux = eye[2],
    uz = -eye[0],
    l = Math.hypot(ux, uz);
  if (l < 0.1) {
    ux = 1;
    uz = 0;
    l = 1;
  }
  ux /= l;
  uz /= l;
  const vx = eye[1] * uz,
    vy = eye[2] * ux - eye[0] * uz,
    vz = -eye[1] * ux;
  const F = m.F,
    nv = m.nv,
    sc = (N - 2) / (2 * rad * 1.15);
  if (SQ.length < nv * 3) {
    SQ = new Float32Array(Math.ceil(nv * 4));
    SB = new Int32Array(Math.ceil(nv * 1.4));
  }
  const Q = SQ,
    B = SB,
    c0 = c[0],
    c1 = c[1],
    c2 = c[2],
    e0 = eye[0],
    e1 = eye[1],
    e2 = eye[2],
    h = N / 2;
  for (let i = 0; i < nv; i++) {
    const x = F[i * 8] - c0,
      y = F[i * 8 + 1] - c1,
      z = F[i * 8 + 2] - c2;
    Q[i * 3] = (x * ux + z * uz) * sc + h;
    Q[i * 3 + 1] = (x * vx + y * vy + z * vz) * sc + h;
    Q[i * 3 + 2] = x * e0 + y * e1 + z * e2;
    const qx = Q[i * 3],
      qy = Q[i * 3 + 1];
    if (qx > 0.01 && qx < 1000 && qy > 0.01 && qy < 1000) {
      const ix = qx | 0,
        iy = qy | 0;
      B[i] = ix === qx || iy === qy ? -1 : ix | (iy << 12);
    } else B[i] = -1;
  }
  const Z = SZ.fill(-1e9),
    T = ST.fill(-1);
  const NM = N - 1;
  for (let e = 0; e < I.length; e += 3) {
    const ia = I[e],
      ib = I[e + 1],
      id = I[e + 2],
      ka = B[ia],
      kb = B[ib],
      kc = B[id];
    if ((ka | kb | kc) >= 0) {
      const dif = (ka ^ kb) | (ka ^ kc);
      if (dif < 4096 || (dif & 4095) === 0) continue;
    }
    const a = ia * 3,
      b = ib * 3,
      d = id * 3;
    const ax = Q[a],
      ay = Q[a + 1],
      bx = Q[b] - ax,
      by = Q[b + 1] - ay,
      cx = Q[d] - ax,
      cy = Q[d + 1] - ay;
    let lo = bx < cx ? bx : cx,
      hi = bx > cx ? bx : cx;
    if (lo > 0) lo = 0;
    if (hi < 0) hi = 0;
    let x0 = Math.ceil(ax + lo),
      x1 = Math.floor(ax + hi);
    if (x0 < 0) x0 = 0;
    if (x1 > NM) x1 = NM;
    if (x1 < x0) continue;
    lo = by < cy ? by : cy;
    hi = by > cy ? by : cy;
    if (lo > 0) lo = 0;
    if (hi < 0) hi = 0;
    let y0 = Math.ceil(ay + lo),
      y1 = Math.floor(ay + hi);
    if (y0 < 0) y0 = 0;
    if (y1 > NM) y1 = NM;
    if (y1 < y0) continue;
    const ar = bx * cy - by * cx;
    if (Math.abs(ar) < 1e-9) continue;
    const inv = 1 / ar,
      az = Q[a + 2],
      bz = Q[b + 2] - az,
      cz = Q[d + 2] - az;
    for (let y = y0; y <= y1; y++) {
      const py = y - ay,
        pyc = py * cx,
        bxp = bx * py;
      for (let x = x0; x <= x1; x++) {
        const px = x - ax,
          u = (px * cy - pyc) * inv,
          v = (bxp - by * px) * inv;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + u * bz + v * cz,
          k = x + y * N;
        if (z > Z[k]) {
          Z[k] = z;
          T[k] = I[e + (u > 0.4 ? 1 : v > 0.4 ? 2 : 0)];
        }
      }
    }
  }
  const out = [];
  for (let k = 0; k < N * N; k++) if (T[k] >= 0) out.push(T[k]);
  if (out.length < 12) {
    out.length = 0;
    const s = Math.max(1, (nv / 200) | 0);
    for (let i = 0; i < nv; i += s) out.push(i);
  }
  return out;
}

function lightAt(m, i, own, B, out) {
  const S = m.S,
    b = i * 32,
    q = m.Q[i * 16 + 9],
    sol = (q & 4096) !== 0,
    cb = S[b + 15] / 127;
  const sky = sol ? clamp((q & 63) / 63 / 0.46, 0.1, 2.2) : 1,
    sn = sol ? clamp(((q >> 6) & 63) / 63 / 0.46, 0, 2.2) : 1,
    ao = m.U[b + 20] / 255;
  const nx = S[b + 12] / 127,
    ny = S[b + 13] / 127,
    nz = S[b + 14] / 127;
  let gx = nx,
    gy = ny,
    gz = nz;
  if (cb > 0) {
    const P = B.anchor ? B.anchor : null,
      px = P ? P[i * 3] : m.F[i * 8],
      py = P ? P[i * 3 + 1] : m.F[i * 8 + 1],
      pz = P ? P[i * 3 + 2] : m.F[i * 8 + 2];
    let dx = px - B.d[0],
      dy = py - B.d[1],
      dz = pz - B.d[2],
      l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    if (sol) {
      let ox = S[b + 24] / 127,
        oy = S[b + 25] / 127 - 0.3,
        oz = S[b + 26] / 127;
      l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
      dx = dx * 0.65 + (ox / l) * 0.35;
      dy = dy * 0.65 + (oy / l) * 0.35;
      dz = dz * 0.65 + (oz / l) * 0.35;
    }
    const t = 0.85 * Math.max(cb, 0.5);
    gx += (dx - gx) * t;
    gy += (dy - gy) * t;
    gz += (dz - gz) * t;
    l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    gx /= l;
    gy /= l;
    gz /= l;
    if (B.dense) {
      gx += (nx - gx) * own;
      gy += (ny - gy) * own;
      gz += (nz - gz) * own;
      l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
    }
  }
  const nl = gx * B.sun[0] + gy * B.sun[1] + gz * B.sun[2],
    side = gx * B.k[0] + gy * B.k[1] + gz * B.k[2];
  const mdl =
    Math.max(0.45, 1 + 1.2 * clamp(side - 0.4, -0.8, 0.6)) * (1 - 0.4 * (1 - sstep(0.3, 0.85, 0.55 * ao + 0.4 * sky)));
  const occ = clamp(0.75 * Math.pow(sky, 1.15), 0.08, 1.5);
  const amb =
    occ * (0.45 + 0.9 * sat(gy * 0.5 + 0.5)) * 0.5 +
    B.sunK * (0.15 * sat(nl * 0.6 + 0.5) + 0.07 * sat(0.45 - gy * 0.6)) * occ +
    B.sunK * 0.16 * sstep(-0.3, 0.8, side) * clamp(0.4 + 0.6 * sn, 0, 1.3) * sstep(0.25, 0.9, ao);
  const dir =
    B.sunK *
    Math.max(0, (nl + 0.2) / 1.2) *
    sstep(-0.35, 0.15, nl) *
    (0.45 + 0.55 * Math.min(1.4, sn)) *
    (0.3 + 0.7 * Math.min(1, sn));
  out[0] = amb * mdl;
  out[1] = dir * mdl;
  return out;
}

function makeBalance(col, eye, sun, o) {
  const nz3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return v.map((x) => x / l);
  };
  const rec = col.rec && col.rec.length >= 8 ? col.rec : null;
  const c = rec ? [rec[0], rec[1], rec[2]] : col.c,
    r = rec ? rec[3] : col.rad,
    ax = rec ? [rec[4], rec[5], rec[6]] : col.axis;
  const B = {
    sun,
    d: [c[0] - ax[0] * r * 0.35, c[1] - ax[1] * r * 0.35, c[2] - ax[2] * r * 0.35],
    k: nz3([sun[0] * 1.2, 0.6 + sun[1] * 1.2, sun[2] * 1.2]),
    sunK: o.sunK,
    dense: false,
    anchor: null,
  };
  const tone = (v) => {
    const t = v / (1 + v * o.toneK);
    return Math.sqrt(t);
  };
  const L = [0, 0];
  let fit = null;
  const knee = (v) => (v < 1.6 ? v : 1.6 + 0.39 * (1 - 1 / (1 + (v - 1.6) / 0.39)));
  return (res, gain, depth, pl = o.plateau) => {
    const M = view(res.v),
      X = res.x,
      nv = M.nv;
    if (!fit) {
      const s = seenFrom(M, res.i, eye, col.c, col.rad),
        n = s.length,
        A = new Float32Array(n * 4);
      const cdf = [0, 1].map((ch) => {
        const H = new Float32Array(257);
        for (const i of s) H[X[i * 4 + ch] + 1]++;
        for (let b = 0; b < 256; b++) H[b + 1] += H[b];
        const C2 = new Float32Array(256);
        for (let b = 0; b < 256; b++) C2[b] = (H[b] + H[b + 1]) / (2 * n);
        return C2;
      });
      let goal = 0;
      for (let j = 0; j < n; j++) {
        const i = s[j];
        B.dense = false;
        B.anchor = res.anchor;
        lightAt(M, i, 0, B, L);
        goal += tone(L[0] + L[1]);
        B.dense = true;
        lightAt(M, i, X[i * 4 + 3] / 255, B, L);
        A[j * 4] = L[0];
        A[j * 4 + 1] = L[1];
        A[j * 4 + 2] = cdf[0][X[i * 4]];
        A[j * 4 + 3] = cdf[1][X[i * 4 + 1]];
      }
      goal *= gain;
      let d = depth,
        k = 1;
      let pw = pl;
      const curve = (u, d) => 1 - d * (1 - sstep(0.08, pw, u));
      const BI = new Uint8Array(n * 2),
        LA = new Float64Array(n * 2),
        T0 = new Float64Array(256),
        T1 = new Float64Array(256),
        U0 = new Float64Array(256),
        U1 = new Float64Array(256);
      let b0 = 255,
        e0 = 0,
        b1 = 255,
        e1 = 0;
      for (let j = 0; j < n; j++) {
        const i = s[j],
          c0 = X[i * 4],
          c1 = X[i * 4 + 1];
        BI[j * 2] = c0;
        BI[j * 2 + 1] = c1;
        LA[j * 2] = A[j * 4];
        LA[j * 2 + 1] = A[j * 4 + 1];
        if (c0 < b0) b0 = c0;
        if (c0 > e0) e0 = c0;
        if (c1 < b1) b1 = c1;
        if (c1 > e1) e1 = c1;
      }
      const toneK = o.toneK;
      for (let tries = 0; tries < 6; tries++) {
        let lo = 0.6,
          hi = 2.6;
        for (let b = b0; b <= e0; b++) U0[b] = curve(cdf[0][b], d);
        for (let b = b1; b <= e1; b++) U1[b] = curve(cdf[1][b], d);
        for (let it = 0; it < 12; it++) {
          k = (lo + hi) / 2;
          for (let b = b0; b <= e0; b++) T0[b] = knee(U0[b] * k);
          for (let b = b1; b <= e1; b++) T1[b] = knee(U1[b] * k);
          let t = 0;
          for (let j = 0; j < n * 2; j += 2) {
            const v = LA[j] * T0[BI[j]] + LA[j + 1] * T1[BI[j + 1]];
            t += Math.sqrt(v / (1 + v * toneK));
          }
          if (t < goal) lo = k;
          else hi = k;
        }
        if (k < 1.9 || d < 0.3) break;
        if (pw > 0.36) pw *= 0.85;
        else d *= 0.88;
      }
      fit = cdf.map((C2) => {
        const T2 = new Uint8Array(256);
        for (let b = 0; b < 256; b++) T2[b] = Math.min(255, Math.round(knee(curve(C2[b], d) * k) * 128));
        return T2;
      });
    }
    for (let i = 0; i < nv; i++) {
      X[i * 4] = fit[0][X[i * 4]];
      X[i * 4 + 1] = fit[1][X[i * 4 + 1]];
    }
  };
}

class Grid {
  constructor(cap) {
    this.cap = cap;
    this.i0 = 1e9;
    this.j0 = 1e9;
    this.k0 = 1e9;
    this.i1 = -1e9;
    this.j1 = -1e9;
    this.k1 = -1e9;
  }
  bound(i, j, k) {
    if (i < this.i0) this.i0 = i;
    if (i > this.i1) this.i1 = i;
    if (j < this.j0) this.j0 = j;
    if (j > this.j1) this.j1 = j;
    if (k < this.k0) this.k0 = k;
    if (k > this.k1) this.k1 = k;
  }
  alloc() {
    this.ni = this.i1 - this.i0 + 1;
    this.nj = this.j1 - this.j0 + 1;
    this.nk = this.k1 - this.k0 + 1;
    this.size = this.ni * this.nj * this.nk;
    this.cell = new Int32Array(this.cap);
    this.n = 0;
  }
  at(i, j, k) {
    return ((i - this.i0) * this.nj + (j - this.j0)) * this.nk + (k - this.k0);
  }
  find(i, j, k) {
    i -= this.i0;
    j -= this.j0;
    k -= this.k0;
    return i < 0 || j < 0 || k < 0 || i >= this.ni || j >= this.nj || k >= this.nk
      ? -1
      : (i * this.nj + j) * this.nk + k;
  }
  add(i, j, k) {
    this.cell[this.n++] = this.at(i, j, k);
  }
  seal() {
    const off = (this.off = new Int32Array(this.size + 1)),
      ord = (this.ord = new Int32Array(this.n)),
      C = this.cell;
    for (let e = 0; e < this.n; e++) off[C[e] + 1]++;
    for (let c = 0; c < this.size; c++) off[c + 1] += off[c];
    const f = off.slice(0, this.size);
    for (let e = 0; e < this.n; e++) ord[f[C[e]]++] = e;
  }
  rowStart(i, j, k) {
    i -= this.i0;
    j -= this.j0;
    k -= this.k0;
    if (i < 0 || j < 0 || i >= this.ni || j >= this.nj || k >= this.nk) return 0;
    return this.off[(i * this.nj + j) * this.nk + (k < 0 ? 0 : k)];
  }
  rowEnd(i, j, k) {
    i -= this.i0;
    j -= this.j0;
    k -= this.k0;
    if (i < 0 || j < 0 || i >= this.ni || j >= this.nj || k < 0 || k - 2 >= this.nk) return 0;
    return this.off[(i * this.nj + j) * this.nk + (k >= this.nk ? this.nk : k + 1)];
  }
}

function nearC(F, n, x, y, z, ex, ey, ez, flat, out) {
  let a = 1e9,
    b = 1e9,
    ia = -1,
    ib = -1;
  for (let i = 0, q = 0; i < n; i++, q += 7) {
    const dx = x - F[q],
      dy = y - F[q + 1],
      dz = z - F[q + 2],
      h = dx * F[q + 3] + dy * F[q + 4] + dz * F[q + 5];
    const z2 = dx * ex + dy * ey + dz * ez;
    let m = dx * dx + dy * dy + dz * dz - 0.5 * h * h - flat * z2 * z2;
    if (m < 0) m = 0;
    const d = Math.sqrt(m) - F[q + 6];
    if (d < a) {
      b = a;
      ib = ia;
      a = d;
      ia = i;
    } else if (d < b) {
      b = d;
      ib = i;
    }
  }
  out[0] = ia;
  out[1] = ib;
  out[2] = a;
  out[3] = b;
  return out;
}
function nearC1(F, n, x, y, z, ex, ey, ez, flat) {
  let a = 1e9,
    ia = -1;
  for (let i = 0, q = 0; i < n; i++, q += 7) {
    const dx = x - F[q],
      dy = y - F[q + 1],
      dz = z - F[q + 2],
      h = dx * F[q + 3] + dy * F[q + 4] + dz * F[q + 5];
    const z2 = dx * ex + dy * ey + dz * ez;
    let m = dx * dx + dy * dy + dz * dz - 0.5 * h * h - flat * z2 * z2;
    if (m < 0) m = 0;
    const d = Math.sqrt(m) - F[q + 6];
    if (d < a) {
      a = d;
      ia = i;
    }
  }
  return ia;
}
