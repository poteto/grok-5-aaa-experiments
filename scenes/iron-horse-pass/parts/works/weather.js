//
//
//
//
//
import { SUN_DIR, TRESTLE, trackPos } from '../../layout.js';
import { HISTORY, VOLUME, ATLAS } from './ledger.js';
import { contactField } from './contact.js';
import { MAT, SHAPE, CL, rng, clamp, sstep, noise1, dot } from './kit.js';

export const BUILT = 1888,
  NOW = 1908;
export const FS = 4; //
export const ATLAS_W = 1024;

//
const LIFE = {
  decktie: 11,
  floor: 14,
  plank: 9,
  guard: 13,
  handrail: 12,
  railpost: 14,
  sill: 16,
  chock: 14,
  cleat: 16,
  bolster: 17,
  cap: 22,
  storycap: 24,
  stringer: 19,
  jack: 20,
  sway: 17,
  brace: 18,
  sash: 18,
  girt: 22,
  strut: 20,
  raker: 24,
  strain: 22,
  knee: 18,
  post: 28,
  batter: 26,
  endpost: 28,
  chord: 30,
  tie: 30,
  diagonal: 26,
  counter: 22,
  lateral: 22,
  swayframe: 24,
  thrust: 22,
  block: 18,
  helper: 28,
};

export function weather(W) {
  const t0 = performance.now();
  const mem = W.parts.filter(
    (p) =>
      p.mat === MAT.WOOD &&
      p.role &&
      !p.track &&
      !p.lineside &&
      p.role !== 'proxy' &&
      p.role !== 'dap' &&
      p.shape !== SHAPE.BARREL,
  );
  if (!mem.length) return { atlas: new Uint8Array(ATLAS_W * 4 * 4), h: 4, stats: {} };
  //
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const p of mem)
    for (const e of [0, p.L])
      for (let a = 0; a < 3; a++) {
        const v = p.o[a] + p.ax[a] * e;
        lo[a] = Math.min(lo[a], v);
        hi[a] = Math.max(hi[a], v);
      }
  //
  if ([0, 1, 2].every((a) => lo[a] > VOLUME[a] - 0.9 && hi[a] < VOLUME[a + 3] + 0.9))
    for (let a = 0; a < 3; a++) {
      lo[a] = VOLUME[a];
      hi[a] = VOLUME[a + 3];
    }
  for (let a = 0; a < 3; a++) {
    lo[a] -= 1;
    hi[a] += 1;
  }
  const ext = hi.map((v, a) => v - lo[a]);
  const vs = Math.max(0.25, Math.cbrt((ext[0] * ext[1] * ext[2]) / 2.5e6));
  const [nx, ny, nz] = ext.map((e) => Math.ceil(e / vs));
  const N = nx * ny * nz,
    stride = nx * nz;
  const occ = new Uint8Array(N),
    own = new Uint16Array(N);
  const cell = (x, y, z) => {
    const i = ((x - lo[0]) / vs) | 0,
      j = ((y - lo[1]) / vs) | 0,
      k = ((z - lo[2]) / vs) | 0;
    return x < lo[0] || y < lo[1] || z < lo[2] || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  mem.forEach((p, id) => {
    p.id = id + 1;
    const na = Math.ceil(p.L / (vs * 0.6)),
      nb = Math.max(1, Math.ceil((p.hy * 2) / (vs * 0.7))),
      nc = Math.max(1, Math.ceil((p.hz * 2) / (vs * 0.7)));
    const dens = p.shape === SHAPE.TIE ? 110 : clamp((Math.max(p.hy, p.hz) * 2) / vs) * 230 + 25;
    for (let i = 0; i <= na; i++)
      for (let j = 0; j <= nb; j++)
        for (let k = 0; k <= nc; k++) {
          const x = p.L * (0.01 + (0.98 * i) / na),
            y = p.hy * 0.9 * ((2 * j) / nb - 1),
            z = p.hz * 0.9 * ((2 * k) / nc - 1);
          const c = cell(
            p.o[0] + p.ax[0] * x + p.ay[0] * y + p.az[0] * z,
            p.o[1] + p.ax[1] * x + p.ay[1] * y + p.az[1] * z,
            p.o[2] + p.ax[2] * x + p.ay[2] * y + p.az[2] * z,
          );
          if (c >= 0) {
            if (dens > occ[c]) {
              occ[c] = dens;
              own[c] = id + 1;
            }
          }
        }
  });
  for (const b of W.solidsBoxes) {
    const r = Math.hypot(b.hu, b.hv);
    const i0 = Math.max(0, ((b.c[0] - r - lo[0]) / vs) | 0),
      i1 = Math.min(nx - 1, ((b.c[0] + r - lo[0]) / vs) | 0);
    const k0 = Math.max(0, ((b.c[2] - r - lo[2]) / vs) | 0),
      k1 = Math.min(nz - 1, ((b.c[2] + r - lo[2]) / vs) | 0);
    const j0 = Math.max(0, ((b.c[1] - b.hh - lo[1]) / vs) | 0),
      j1 = Math.min(ny - 1, ((b.c[1] + b.hh - lo[1]) / vs) | 0);
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const dx = lo[0] + (i + 0.5) * vs - b.c[0],
          dz = lo[2] + (k + 0.5) * vs - b.c[2];
        if (Math.abs(dx * b.U[0] + dz * b.U[2]) > b.hu || Math.abs(dx * b.V[0] + dz * b.V[2]) > b.hv) continue;
        for (let j = j0; j <= j1; j++) if (!occ[(j * nz + k) * nx + i]) occ[(j * nz + k) * nx + i] = 255;
      }
  }
  const ground = new Float32Array(stride);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) ground[k * nx + i] = W.site.gh(lo[0] + (i + 0.5) * vs, lo[2] + (k + 0.5) * vs);
  //
  const caught = new Float32Array(N),
    fall = new Float32Array(stride).fill(1),
    next = new Float32Array(stride);
  for (let j = ny - 1; j >= 0; j--) {
    next.set(fall);
    for (let k = 1; k < nz - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const m = k * nx + i,
          c = j * stride + m,
          o = occ[c] / 255;
        if (o <= 0 || fall[m] < 0.01) continue;
        const below = j > 0 ? occ[c - stride] / 255 : 0;
        const above = j < ny - 1 ? occ[c + stride] / 255 : 0;
        const take = Math.min(fall[m], o * 0.55 * (1 - 0.6 * above));
        caught[c] = Math.min(1, take * 1.8 + above * Math.min(0.3, fall[m]));
        //
        const cling = 0.3 + 0.6 * below,
          spill = Math.min(fall[m] * 0.15, take * (1 - cling) * 0.25);
        next[m] -= spill * 4 + take * 0.35;
        next[m - 1] += spill;
        next[m + 1] += spill;
        next[m - nx] += spill;
        next[m + nx] += spill;
      }
    fall.set(next);
  }
  //
  const trace = (x, y, z, d, reach) => {
    let T = 1,
      t = 0.6;
    while (t < reach && T > 0.05) {
      const px = x + d[0] * t,
        py = y + d[1] * t,
        pz = z + d[2] * t;
      const i = Math.floor((px - lo[0]) / vs),
        j = Math.floor((py - lo[1]) / vs),
        k = Math.floor((pz - lo[2]) / vs);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) break;
      const m = k * nx + i;
      if (py < ground[m]) return 0;
      const o = occ[j * stride + m];
      const st = t < 3 ? vs : vs * 2;
      if (o) T *= Math.exp(((-o / 255) * 0.8 * st) / vs);
      t += st;
    }
    return T;
  };
  //
  const az0 = Math.atan2(SUN_DIR[2], SUN_DIR[0]);
  const dir = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
  const suns = [];
  for (const [da, el, w] of [
    [-1.3, 0.45, 0.8],
    [-0.65, 0.8, 1.1],
    [0, 0.95, 1.2],
    [0.65, 0.7, 1.1],
    [1.3, 0.4, 0.8],
    [0, 0.4, 0.8],
  ])
    suns.push({ d: dir(az0 + da, el), w });
  const skies = [[0, 1, 0]];
  for (let i = 0; i < 6; i++) {
    skies.push(dir(i * 1.047, 0.75));
    skies.push(dir(i * 1.047 + 0.5, 0.25));
  }
  const ps = 1.0,
    [mx, my, mz] = ext.map((e) => Math.ceil(e / ps) + 1);
  const ND = 6; //
  const AX = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const probeSky = new Float32Array(mx * my * mz * ND).fill(-1),
    probeSun = new Float32Array(mx * my * mz * ND);
  let sunMax = 0;
  for (const s of suns) sunMax += s.w * s.d[1];
  const bake = (i, j, k) => {
    const q = (j * mz + k) * mx + i,
      o = q * ND;
    if (probeSky[o] >= 0) return o;
    const x = lo[0] + i * ps,
      y = lo[1] + j * ps,
      z = lo[2] + k * ps;
    const tv = skies.map((d) => trace(x, y, z, d, 14)),
      ts = suns.map((s) => trace(x, y, z, s.d, 16));
    for (let a = 0; a < ND; a++) {
      const n = AX[a];
      let s = 0,
        w = 0,
        u = 0;
      for (let e = 0; e < skies.length; e++) {
        const c =
          Math.max(0, dot(n, skies[e]) + (a === 3 ? 0 : 0.15)) + (a === 3 && e > 0 && skies[e][1] < 0.5 ? 0.5 : 0);
        s += c * tv[e];
        w += c;
      }
      for (let e = 0; e < suns.length; e++) u += Math.max(0, dot(n, suns[e].d)) * suns[e].w * ts[e];
      probeSky[o + a] = w ? s / w : 0.5;
      probeSun[o + a] = clamp((u / sunMax) * 1.5);
    }
    return o;
  };
  const tmp = [0, 0];
  const expose = (x, y, z, n) => {
    const fx = clamp((x - lo[0]) / ps, 0, mx - 1.001),
      fy = clamp((y - lo[1]) / ps, 0, my - 1.001),
      fz = clamp((z - lo[2]) / ps, 0, mz - 1.001);
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0;
    let sk = 0,
      su = 0;
    const w0 = n[0] * n[0],
      w1 = n[1] * n[1],
      w2 = n[2] * n[2],
      a0 = n[0] > 0 ? 0 : 1,
      a1 = n[1] > 0 ? 2 : 3,
      a2 = n[2] > 0 ? 4 : 5;
    for (let c = 0; c < 8; c++) {
      const di = c & 1,
        dj = (c >> 1) & 1,
        dk = c >> 2,
        w = (di ? fx - i : 1 - fx + i) * (dj ? fy - j : 1 - fy + j) * (dk ? fz - k : 1 - fz + k);
      const o = bake(i + di, j + dj, k + dk);
      sk += w * (w0 * probeSky[o + a0] + w1 * probeSky[o + a1] + w2 * probeSky[o + a2]);
      su += w * (w0 * probeSun[o + a0] + w1 * probeSun[o + a1] + w2 * probeSun[o + a2]);
    }
    tmp[0] = sk;
    tmp[1] = su;
    return tmp;
  };
  const faceN = (p) => [p.ay, p.az, p.ay.map((v) => -v), p.az.map((v) => -v)];
  const colAt = (x, z) => {
    const i = Math.floor((x - lo[0]) / vs),
      k = Math.floor((z - lo[2]) / vs);
    return i < 0 || k < 0 || i >= nx || k >= nz ? -1 : k * nx + i;
  };
  const rainAt = (x, y, z) => {
    let r = 0;
    for (let d = 0; d < 3; d++) {
      const c = cell(x, y + d * vs, z);
      if (c >= 0) r = Math.max(r, caught[c]);
    }
    return r;
  };
  const deckAt = (s) => trackPos(clamp(s, TRESTLE.sStart - 20, TRESTLE.sEnd + 20))[1];
  //
  const rim = trackPos(TRESTLE.sStart)[1],
    gorge = (y) => 1 - 0.45 * sstep(4, 34, rim - y);
  //
  for (const p of mem) {
    const F = faceN(p);
    const c = p.c,
      col = colAt(c[0], c[2]);
    p.gnd = col >= 0 ? ground[col] : W.site.gh(c[0], c[2]);
    const st = W.site.stream(c[0], c[2]);
    const yLow = Math.min(p.o[1], p.o[1] + p.ax[1] * p.L);
    p.hag = Math.max(0, yLow - p.gnd);
    p.splash = st.off < st.half + 12 ? clamp(1 - (yLow - st.water) / 7) * clamp(1 - (st.off - st.half) / 12) : 0;
    p.depth = Math.max(0, deckAt(p.s) - c[1]);
    let sk = 0,
      su = 0;
    p.face = new Float32Array(4);
    F.forEach((n, f) => {
      const h = f & 1 ? p.hz : p.hy;
      const e = expose(c[0] + n[0] * (h + 0.3), c[1] + n[1] * (h + 0.3), c[2] + n[2] * (h + 0.3), n);
      p.face[f] = dose(e[0], e[1], n[1]) * gorge(c[1]);
      sk += e[0] / 4;
      su += e[1] / 4;
    });
    p.sky = sk;
    p.sun = su;
    let rain = 0;
    for (let i = 0; i <= 6; i++) {
      const t = p.L * (0.1 + (0.8 * i) / 6);
      rain = Math.max(rain, rainAt(p.o[0] + p.ax[0] * t, p.o[1] + p.ax[1] * t, p.o[2] + p.ax[2] * t));
    }
    p.rain = rain;
    //
    const trap =
      {
        sill: 0.35,
        cap: 0.3,
        bolster: 0.3,
        stringer: 0.2,
        chock: 0.25,
        cleat: 0.2,
        decktie: 0.2,
        thrust: 0.25,
        strain: 0.25,
        tie: 0.1,
      }[p.role] || 0;
    const near = clamp(1 - p.hag / 2.5);
    p.damp = clamp(0.45 * rain * (1.25 - su) + 0.5 * near + 0.6 * p.splash + trap * 0.7, 0, 1.3);
    p.soot0 = p.soot;
    p.soot = clamp(Math.max(p.soot, 0.95 * Math.exp(-p.depth / 6) * (0.55 + 0.45 * clamp(rain + 0.4))));
    p.wet = clamp(p.damp * 0.8);
  }
  //
  //
  //
  const mine = (p, salt) => rng(Math.floor(p.seed * 16777216) * 31 + salt);
  const book = new Map();
  const record = (p) => {
    let b = book.get(p.scope);
    if (!b) book.set(p.scope, (b = { i: 0, d: HISTORY[p.scope] ? atob(HISTORY[p.scope]) : '' }));
    const o = b.i++ * 16;
    if (o + 16 <= b.d.length) {
      const w = (k) => b.d.charCodeAt(o + k * 2) | (b.d.charCodeAt(o + k * 2 + 1) << 8),
        v = (k) => w(k) / 65535;
      return {
        year: BUILT + w(0),
        decay: v(1) * 4,
        damp: v(2) * 1.3,
        lot: v(3),
        open: v(4),
        soot: v(5),
        wj: v(6) * 0.3 - 0.15,
        wp: 0.4 + v(7) * 0.8,
      };
    }
    const H = mine(p, 51077),
      minor = ['sway', 'brace', 'sash', 'strut', 'girt', 'web'].includes(p.role);
    let year =
      p.renew ||
      p.added ||
      p.built ||
      (H() < (minor ? 0.55 : 0.3) ? H.pick([1895, 1899, 1902, 1902, 1905, 1907]) : BUILT);
    //
    if (p.scope === 'new') year = p.camp === 2 ? 1907 : p.camp === 1 ? 1902 : year > 1904 && H() < 0.6 ? 1902 : year;
    const damp = clamp(0.35 + 0.3 * sstep(10, 18, p.depth) + H.s(0.15));
    const lot = H();
    let open = H.r(0.5, 0.9);
    if (p.scope === 'new') open = clamp(0.35 + 0.7 * p.sky + (open - 0.7) * 0.5, 0.3, 1);
    return {
      year,
      decay: ((NOW - year) * (0.4 + 0.6 * damp)) / (LIFE[p.role] || 20),
      damp,
      lot,
      open,
      soot: clamp(Math.max(p.soot0, 0.95 * Math.exp(-p.depth / 6) * 0.8)),
      wj: H.s(0.15),
      wp: H.r(0.4, 1.2),
    };
  };
  const hist = {};
  for (const p of mem) {
    const r = record(p);
    p.year = r.year;
    p.decay = r.decay;
    p.soot = r.soot;
    p.years = NOW - p.year + 0.4;
    hist[p.year] = (hist[p.year] || 0) + 1;
    //
    if (p.role === 'decktie' || p.role === 'floor') p.creo = p.year >= 1900 ? 1 : 0.35;
    else if (p.role === 'sill' && p.year >= 1905) p.creo = 0.6;
    p.age = 1 - Math.exp(-p.years / 5);
    p.wear = clamp(0.2 + p.years / 22 + r.wj);
    p.warp = clamp(p.years / 15) * r.wp;
    p.rot = clamp(p.decay * sstep(0.2, 0.8, r.damp));
    p.soot *= clamp(0.25 + p.years / 6);
    //
    //
    const lot = r.lot,
      open = r.open;
    const pace = 0.25 + 2.2 * lot * lot;
    const heavy = ['post', 'batter', 'endpost', 'cap', 'sill', 'bolster'].includes(p.role);
    p.patina = clamp(
      1 -
        Math.exp((-p.years * pace * (0.45 + 0.75 * open)) / 9) -
        (heavy ? 0.22 : 0) -
        0.25 * sstep(0.5, 1, r.damp) +
        0.05,
      0.01,
      1,
    );
    //
    if (p.onto) p.patina = clamp(p.patina * 0.5, 0.01, 1);
    //
    if (p.role !== 'decktie' && p.role !== 'floor') p.soot *= 0.55;
    if (p.role === 'decktie' || p.role === 'floor') continue;
    //
    //
    const run = ['chord', 'tie', 'stringer', 'jack'].includes(p.role);
    p.young = (p.renew ? 1 : clamp((p.year - 1904) / 3.5)) * (run ? 0.4 : 1);
    //
    //
    const Q = rng(Math.floor(p.seed * 1e7) + 3),
      u = Q(),
      z = (u + Q() + Q() - 1.5) * 2;
    p.shade = clamp(0.98 * Math.exp((run ? 0.25 : 0.5) * z + (run ? 0 : 0.5 * sstep(0.85, 1, u))), 0.4, 3.4);
    if (p.role === 'counter' || p.role === 'lateral' || p.role === 'swayframe') p.shade *= 0.82;
    if (p.scope === 'new' && W.frame) p.shade = Math.min(3.6, p.shade * W.frame.lift);
    //
    p.patina = clamp(p.patina + 0.15 * z + (p.role === 'diagonal' ? 0.1 : p.role === 'counter' ? -0.15 : 0), 0.01, 1);
  }
  //
  const TEX = 0.1,
    clear = contactField(W); //
  let ax = 0,
    ay = 0,
    area = 0;
  const strips = [];
  for (const p of mem) {
    if (p.role === 'decktie' || p.L < 0.7) continue;
    const n = clamp(Math.ceil(p.L / TEX), 8, 160);
    strips.push([p, n]);
    area += (n + 2) * FS * 4;
  }
  const shrink = Math.min(1, (ATLAS_W * 2040) / area);
  for (const [p, n0] of strips) {
    const n = Math.max(4, Math.floor(n0 * shrink));
    if (ax + n + 2 > ATLAS_W) {
      ax = 0;
      ay += FS * 4;
    }
    p.uv = [ax + 1, ay, n, FS];
    ax += n + 2;
  }
  const AH = ay + FS * 4;
  const atlas = new Uint8Array(ATLAS_W * AH * 4);
  const buf = new Float32Array(4 * 170 * 4 * FS),
    GRIME = new Float32Array(170 * FS),
    IRON = new Float32Array(170 * FS),
    CON = new Float32Array(170 * FS);
  const order = [];
  const eh = (q, d) =>
    (Math.abs(dot(q.ax, d)) * q.L) / 2 + Math.abs(dot(q.ay, d)) * q.hy + Math.abs(dot(q.az, d)) * q.hz;
  const irons = W.parts.filter(
    (q) => q.mat === MAT.IRON && (q.shape === SHAPE.CASTING || (q.shape === SHAPE.BOX && q.cl === CL.MAIN)),
  );
  //
  //
  const carry = W.frame?.tone && !W.frame.old ? new Map() : null;
  const ck = (x, y, z) =>
    ((Math.floor(x / 0.35) + 2048) * 4096 + Math.floor(z / 0.35) + 2048) * 1024 + Math.floor(y / 0.35) + 512;
  if (carry) strips.sort((a, b) => b[0].c[1] - a[0].c[1]);
  for (const [p] of strips) {
    const outs = [];
    const [u0, v0, n] = p.uv,
      dx = p.L / n,
      R = mine(p, 77);
    if (ATLAS[p.id - 1] !== undefined && !W.frame) R.at(ATLAS[p.id - 1]);
    const F = faceN(p);
    const stainK = clamp(0.15 + p.years / 10);
    //
    const nk = Math.max(2, Math.ceil(p.L / 1.0) + 1);
    for (let f = 0; f < 4; f++) {
      const nf = F[f],
        h = f & 1 ? p.hz : p.hy,
        hw = f & 1 ? p.hy : p.hz,
        ac = f & 1 ? p.ay : p.az;
      //
      const keyD = [],
        keyR = [];
      for (let k = 0; k < nk; k++) {
        const t = (p.L * k) / (nk - 1),
          wx = p.o[0] + p.ax[0] * t,
          wy = p.o[1] + p.ax[1] * t,
          wz = p.o[2] + p.ax[2] * t;
        const e = expose(wx + nf[0] * (h + 0.3), wy + nf[1] * (h + 0.3), wz + nf[2] * (h + 0.3), nf);
        keyD.push(dose(e[0], e[1], nf[1]) * gorge(wy));
        keyR.push(rainAt(wx + nf[0] * h, wy + nf[1] * h, wz + nf[2] * h));
      }
      buf.fill(0);
      const M = n * FS;
      GRIME.fill(0, 0, M);
      IRON.fill(0, 0, M);
      CON.fill(0, 0, M);
      const lerpK = (K, i) => {
        const x = ((i + 0.5) / n) * (nk - 1),
          a = Math.min(nk - 2, x | 0);
        return K[a] + (K[a + 1] - K[a]) * (x - a);
      };
      //
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) * dx;
        for (let j = 0; j < FS; j++) {
          const w = (((j + 0.5) / FS) * 2 - 1) * hw,
            d = h + vs * 1.0;
          const c = cell(
            p.o[0] + p.ax[0] * t + ac[0] * w + nf[0] * d,
            p.o[1] + p.ax[1] * t + ac[1] * w + nf[1] * d,
            p.o[2] + p.ax[2] * t + ac[2] * w + nf[2] * d,
          );
          CON[i * FS + j] = c >= 0 && occ[c] && own[c] !== p.id ? occ[c] / 255 : 0;
          if (c >= 0 && !own[c] && occ[c]) CON[i * FS + j] = 0.6;
        }
      }
      //
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) * dx;
        let e = 0;
        if (endsTouch(p, 0, cell, occ, own, vs)) e = Math.max(e, 1 - t / 0.5);
        if (endsTouch(p, 1, cell, occ, own, vs)) e = Math.max(e, 1 - (p.L - t) / 0.5);
        for (let j = 0; j < FS; j++) buf[(i * FS + j) * 4 + 3] = Math.max(CON[i * FS + j], e * 0.8);
      }
      if (p.bolts)
        for (const b of p.bolts) {
          const facing = b[3] * (f === 0 ? 1 : f === 2 ? -1 : 0) + b[4] * (f === 1 ? 1 : f === 3 ? -1 : 0);
          if (facing < 0.5) continue;
          const w = f & 1 ? b[1] : b[2];
          const i = clamp((b[0] / dx) | 0, 0, n - 1),
            j = clamp((((w / hw) * 0.5 + 0.5) * FS) | 0, 0, FS - 1);
          IRON[i * FS + j] = 1;
          if (i > 0) IRON[(i - 1) * FS + j] = Math.max(IRON[(i - 1) * FS + j], 0.75);
          if (i < n - 1) IRON[(i + 1) * FS + j] = Math.max(IRON[(i + 1) * FS + j], 0.75);
        }
      for (const q of irons) {
        const v = [q.c[0] - p.o[0], q.c[1] - p.o[1], q.c[2] - p.o[2]],
          t = dot(v, p.ax),
          r = Math.min(0.5, q.L / 2);
        if (
          t < -r ||
          t > p.L + r ||
          Math.abs(dot(v, ac)) > hw + 0.25 + eh(q, ac) ||
          Math.abs(dot(v, nf)) > h + 0.2 + eh(q, nf)
        )
          continue;
        const along = eh(q, p.ax) * (0.5 + 0.4 * R());
        const wc = dot(v, ac);
        if (Math.abs(dot(v, nf)) < h && eh(q, nf) > h && wc < 0 && ac[1] > 0.5) continue; //
        const j0 = clamp((((wc / hw) * 0.5 + 0.5) * FS) | 0, 0, FS - 1),
          str = R.r(0.35, 0.75);
        for (let i = Math.max(0, Math.round((t - along) / dx)); i < Math.min(n, Math.round((t + along) / dx)); i++)
          IRON[i * FS + j0] = Math.max(IRON[i * FS + j0], str * R.r(0.5, 1.2));
      }
      const at3 = (i, j) => {
        const t = (i + 0.5) * dx,
          w = (((j + 0.5) / FS) * 2 - 1) * hw;
        return [0, 1, 2].map((a) => p.o[a] + p.ax[a] * t + ac[a] * w + nf[a] * h);
      };
      if (carry && carry.size && p.scope === 'new')
        for (let i = 0; i < n; i += 2)
          for (let j = 0; j < FS; j += 3) {
            const d = carry.get(ck(...at3(i, j)));
            if (!d) continue;
            for (let e = 0; e < 2 && i + e < n; e++)
              for (let q = j ? 2 : 0; q < (j ? 4 : 2); q++) {
                const r = (i + e) * FS + q;
                GRIME[r] = Math.max(GRIME[r], d[0]);
                IRON[r] = Math.max(IRON[r], d[1]);
              }
          }
      //
      const gx = -p.ax[1],
        gw = -ac[1],
        gl = Math.hypot(gx, gw);
      const vertical = sstep(0.1, 0.5, gl);
      //
      order.length = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < FS; j++) order.push(i * FS + j);
      const dw = (2 * hw) / FS;
      const hgt = (q) => -(((q / FS) | 0) * dx * gx + (q % FS) * dw * gw);
      if (vertical > 0) order.sort((a, b) => hgt(b) - hgt(a));
      const sx = Math.sign(gx),
        sw = Math.sign(gw);
      const lambda = 0.5 + 1.4 * vertical * stainK;
      for (const q of order) {
        const i = (q / FS) | 0,
          j = q % FS;
        const con = buf[q * 4 + 3];
        const rain = lerpK(keyR, i);
        const pulse = 0.4 + 1.2 * noise1(i * dx * 2.2 + p.seed * 100 + f * 7 + (Math.abs(gw) > 0.7 ? 0 : j * 3));
        const g = Math.min(1.2, GRIME[q] + con * 0.65 * pulse * (0.35 + rain)),
          ir = IRON[q];
        GRIME[q] = vertical <= 0 ? 0 : g;
        if (vertical <= 0) continue;
        //
        const rx = Math.abs(gx) / dx,
          rw = Math.abs(gw) / dw,
          tot = rx + rw || 1;
        for (let s = 0; s < 2; s++) {
          const ii = s ? i : i + sx,
            jj = s ? j + sw : j,
            frac = (s ? rw : rx) / tot,
            d = s ? dw : dx;
          if (
            carry &&
            frac > 0.5 &&
            (ii < 0 || ii >= n || jj < 0 || jj >= FS) &&
            (i + j) % 3 === 0 &&
            g + ir > 0.2 &&
            p.scope === 'new'
          )
            outs.push([...at3(i, j), g * 0.6, ir * 0.7]);
          if (frac <= 0 || ii < 0 || ii >= n || jj < 0 || jj >= FS) continue;
          const r = ii * FS + jj,
            keep = Math.exp(-d / lambda),
            keepI = Math.exp(-d / (0.35 + 0.9 * stainK));
          //
          const sh = Math.min(1, frac * 1.5);
          GRIME[r] = Math.max(GRIME[r], g * keep * sh);
          IRON[r] = Math.max(IRON[r], ir * keepI * sh);
        }
      }
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) * dx,
          wy = p.o[1] + p.ax[1] * t,
          col = colAt(p.o[0] + p.ax[0] * t, p.o[2] + p.ax[2] * t);
        const hag = col >= 0 ? wy - ground[col] : 5;
        const D = lerpK(keyD, i);
        let damp = 0.8 * clamp(1 - hag / 1.8) + 0.6 * p.splash;
        //
        if (carry && p.foot && Math.abs(p.ax[1]) > 0.8)
          damp = Math.max(damp, 0.7 * p.foot * (1 - sstep(0, 0.4 + 0.6 * p.foot, p.ax[1] > 0 ? t : p.L - t)));
        for (let j = 0; j < FS; j++) {
          const q = i * FS + j,
            o = ((v0 + f * FS + j) * ATLAS_W + u0 + i) * 4;
          const c0 = buf[q * 4 + 3];
          const c1 = Math.max(i > 0 ? buf[(q - FS) * 4 + 3] : 0, i < n - 1 ? buf[(q + FS) * 4 + 3] : 0);
          atlas[o] = 255 * clamp(D * (1 - 0.6 * c0));
          atlas[o + 1] = 255 * clamp(GRIME[q] * 0.8 * (0.3 + 0.7 * stainK) + damp * 0.6);
          atlas[o + 2] = 255 * clamp(IRON[q] * (0.45 + 0.55 * stainK));
          const w = (((j + 0.5) / FS) * 2 - 1) * hw * 0.95,
            hh = h + 0.004;
          const X = p.o[0] + p.ax[0] * t + ac[0] * w + nf[0] * hh,
            Yy = p.o[1] + p.ax[1] * t + ac[1] * w + nf[1] * hh,
            Z = p.o[2] + p.ax[2] * t + ac[2] * w + nf[2] * hh;
          atlas[o + 3] = 255 * clamp(clear(X, Yy, Z, nf, p) * (1 - 0.1 * c1));
        }
      }
    }
    for (const [x, y, z, g, ir] of outs)
      for (let d = 1; d <= 4; d++) {
        const k = ck(x, y - d * 0.35, z),
          f = 1 - d * 0.15,
          o = carry.get(k);
        if (o) {
          o[0] = Math.max(o[0], g * f);
          o[1] = Math.max(o[1], ir * f);
        } else carry.set(k, [g * f, ir * f]);
      }
    for (let r = 0; r < FS * 4; r++) {
      const o = ((v0 + r) * ATLAS_W + u0) * 4;
      atlas.copyWithin(o - 4, o, o + 4);
      atlas.copyWithin(o + n * 4, o + n * 4 - 4, o + n * 4);
    }
  }
  for (const p of W.parts) {
    if (p.of) {
      const o = p.of;
      for (const k of [
        'age',
        'wear',
        'seed',
        'creo',
        'soot',
        'wet',
        'face',
        'sky',
        'rot',
        'gnd',
        'warp',
        'renew',
        'patina',
        'young',
        'shade',
      ])
        if (o[k] !== undefined) p[k] = o[k];
      p.warp = 0;
    }
    if (p.host) p.age = p.host.age;
  }
  return {
    atlas,
    h: AH,
    stats: {
      members: mem.length,
      years: hist,
      voxel: vs,
      ms: Math.round(performance.now() - t0),
      strips: strips.length,
    },
    mem,
  };
}
//
const dose = (sky, sun, ny) => clamp((0.3 * sky + 1.15 * sun) * (ny < -0.5 ? 0.25 : 1.0));
function endsTouch(p, e, cell, occ, own, vs) {
  p.touch ||= [0, 1].map((k) => {
    const t = k ? p.L + vs * 0.8 : -vs * 0.8,
      c = cell(p.o[0] + p.ax[0] * t, p.o[1] + p.ax[1] * t, p.o[2] + p.ax[2] * t);
    return c >= 0 && occ[c] > 0 && own[c] !== p.id;
  });
  return p.touch[e];
}
