export const DEEPEN = {
  clump: 0,
  reach: 0,
  cav: 1,
  shade: 1,
  depth: 0.75,
  band: 0.45,
  maxLift: 0.4,
  most: 0.08,
  keep: 1,
  guard: 0.55,
  follow: 0.5,
  litRank: 0.7,
  even: 0.6,
  evenR: 1.4,
  valley: 0.6,
  face: 0.6,
  local: 0.6,
  form: 0.6,
  sink: 0.4,
  sunMix: 0.4,
  cavMix: 0.6,
  fadeLo: 0.15,
  fadeHi: 0.5,
  fadeMin: 0.35,
  solidK: 0.7,
  plateK: 0.85,
  ground: false,
  gain: 0.985,
  refit: false,
  kappa: 1,
};

export const STATS = {};
const pool = {};
function buf(name, n) {
  let b = pool[name];
  if (!b || b.length < n) b = pool[name] = new Float32Array(Math.ceil(n * 1.25) + 64);
  return b;
}
const cache = new WeakMap(),
  bySrc = new WeakMap(),
  recent = new Map();
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function view(m) {
  const v = m.v,
    tv = ArrayBuffer.isView(v),
    b = tv ? v.buffer : v,
    o = tv ? v.byteOffset : 0,
    nv = v.byteLength >> 5;
  let I = m.i;
  if (!(I instanceof Uint32Array) && !(I instanceof Int32Array)) I = Uint32Array.from(I || []);
  return {
    F: new Float32Array(b, o, nv * 8),
    S: new Int8Array(b, o, nv * 32),
    Q: new Uint16Array(b, o, nv * 16),
    I,
    nv,
    nt: (I.length / 3) | 0,
  };
}
function frame(d) {
  let x = +d[0] || 0,
    y = +d[1] || 0,
    z = +d[2] || 0,
    l = Math.hypot(x, y, z);
  if (l < 1e-6) {
    x = 0;
    y = 1;
    z = 0;
    l = 1;
  }
  x /= l;
  y /= l;
  z /= l;
  let hx = 0,
    hz = 1;
  if (Math.abs(z) > 0.9) {
    hx = 1;
    hz = 0;
  }
  let ux = -hz * y,
    uy = hz * x - hx * z,
    uz = hx * y;
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul;
  uy /= ul;
  uz /= ul;
  return Float64Array.of(ux, uy, uz, y * uz - z * uy, z * ux - x * uz, x * uy - y * ux, x, y, z);
}

export function deepen(r, sun = [0.26, 0.93, -0.24], k = 1, opts = {}) {
  opts = opts || {};
  if (k && typeof k === 'object') {
    opts = Object.assign({}, k, opts);
    k = opts.k ?? opts.strength ?? 1;
  } else if (k === true || k === undefined || k === null) k = opts.k ?? opts.strength ?? 1;
  k = +k;
  if (!r || !r.v || !r.i || !r.x || !(k > 0)) return r && r.x;
  const m = view(r);
  if (!m.nv || !m.nt || r.x.length < m.nv * 4) return r.x;
  const o = Object.assign({}, DEEPEN, opts),
    col = o.col && typeof o.col === 'object' ? o.col : null;
  if (col && (col.ground || col.kind === 'ground') && !o.ground) return r.x;
  let key = '';
  if (col) for (const q in DEEPEN) key += o[q] + '|';
  key += k;
  let fld = null;
  const src = o.src && typeof o.src === 'object' ? o.src : null;
  if (src) {
    if (src !== r) fld = bySrc.get(src) || null;
  } else if (col) {
    fld = cache.get(col) || null;
    if (!fld && col.id !== undefined) {
      const f = recent.get(col.id);
      if (f && m.nt < f.nt && f.at === where(col)) fld = f;
    }
    if (fld && m.nt >= fld.nt) fld = null;
  }
  if (fld && fld.key !== key) fld = null;
  if (!fld) {
    fld = build(m, sun || [0.26, 0.93, -0.24], k, o, col, r.x);
    if (!fld) return r.x;
    fld.key = key;
    fld.nt = m.nt;
    fld.at = col ? where(col) : '';
    if (src) bySrc.set(src, fld);
    if (col) {
      cache.set(col, fld);
      if (col.id !== undefined) {
        recent.delete(col.id);
        recent.set(col.id, fld);
        if (recent.size > 4) recent.delete(recent.keys().next().value);
      }
    }
  }
  apply(fld, m, r.x);
  fld.debug = null;
  if (!col && !src && o.levels !== false && r.levels)
    for (const L of r.levels) {
      if (!L || !L.v || !L.i || !L.x || L.x === r.x) continue;
      const q = view(L);
      if (q.nv && q.nt && L.x.length >= q.nv * 4) apply(fld, q, L.x);
    }
  return r.x;
}

const where = (c) => (c.c ? c.c[0] + ',' + c.c[1] + ',' + c.c[2] : '') + (c.form || '');

function build(m, sun, k, o, col, X) {
  const { F, S, Q, I, nv, nt } = m;
  const R = frame(sun),
    cx = F[0],
    cy = F[1],
    cz = F[2];
  const W3 = buf('W3', nv * 3),
    P = buf('P', nv * 3);
  const BB = new Float64Array(12);
  toFrame(F, nv, R, cx, cy, cz, W3, P, BB);
  const x0 = BB[0],
    y0 = BB[1],
    z0 = BB[2],
    x1 = BB[3],
    y1 = BB[4],
    z1 = BB[5];
  const ex = x1 - x0,
    ey = y1 - y0,
    ez = z1 - z0;
  if (!(ex + ey + ez > 1e-4) || !isFinite(ex + ey + ez)) return null;
  const rad = col && col.rad > 0 ? col.rad : Math.hypot(ex, ey, ez) / 2;
  const dist = Math.max((col && (col.filmDist || col.dist)) || 7, 6);
  let clump = o.clump > 0 ? o.clump : clamp(0.2 * Math.sqrt(rad / 1.25) * Math.sqrt(dist / 7), 0.15, 0.3);
  if (!(o.clump > 0)) clump = Math.min(clump, Math.max(0.08, rad * 0.45));
  const reach = o.reach > 0 ? o.reach : clamp(0.5 + (clump - 0.15) * 3.3, 0.5, 1);
  STATS.clump = clump;
  STATS.reach = reach;
  let h = clump / 3.5;
  const pad = 2,
    cap = clamp(nt * 0.4, 3000, 30000);
  const vol = (ex + 5 * h) * (ey + 5 * h) * (ez + 5 * h);
  if (vol / (h * h * h) > cap) h = Math.cbrt(vol / cap);
  const inv = 1 / h;
  const nx = Math.ceil(ex * inv) + 2 * pad + 1,
    ny = Math.ceil(ey * inv) + 2 * pad + 1,
    nz = Math.ceil(ez * inv) + 2 * pad + 1,
    sxy = nx * ny,
    nc = sxy * nz;
  const ox = x0 - pad * h,
    oy = y0 - pad * h,
    oz = z0 - pad * h;
  STATS.h = h;
  STATS.cells = nc;
  toGrid(P, nv, ox, oy, oz, inv);
  const D = new Float32Array(nc);
  const tstep = nt > 16000 ? Math.min(4, Math.ceil(nt / 16000)) : 1;
  const area = splat(P, I, nt, D, nx, sxy, tstep) * h * h;
  if (!(area > 1e-9)) return null;
  const edge = Math.sqrt(area / nt / 0.43);
  let nl = 0,
    ns = 0,
    nsol = 0;
  const st = Math.max(1, (nv / 4000) | 0) | 1;
  const hist = new Float32Array(64);
  for (let i = 0; i < nv; i += st) {
    ns++;
    if (S[i * 32 + 15] > 0) nl++;
    const q = Q[i * 16 + 9];
    if (q & 4096) {
      hist[(q >> 6) & 63]++;
      nsol++;
    }
  }
  const kind = col && col.kind,
    form = col && col.form;
  const solid = kind ? kind === 'solid' || kind === 'crust' : nl / ns < 0.3;
  const T = new Float32Array(nc),
    SUN = new Float32Array(nc);
  const nR = Math.max(2, reach / h),
    dec = Math.exp(-1.5 / nR);
  sunSweep(D, T, SUN, nx, ny, nz, dec, 1.0 * o.kappa);
  const B = D.slice();
  blur(B, T, nx, ny, nz, Math.max(2, Math.round((clump * 1.6) / h)));
  let ax = 0,
    ay = 0,
    az = 0;
  if (col && col.axis && Math.hypot(col.axis[0], col.axis[1], col.axis[2]) > 0.5) [ax, ay, az] = col.axis;
  else
    for (let i = 0; i < nv; i += 3) {
      ax += S[i * 32 + 12];
      ay += S[i * 32 + 13];
      az += S[i * 32 + 14];
    }
  const A0 = frame([ax, ay, az]);
  const axis = [A0[6], A0[7], A0[8]];
  let lo = 1e9,
    hi = -1e9,
    ulo = 1e9,
    uhi = -1e9,
    vlo = 1e9,
    vhi = -1e9;
  for (let p = 0; p < nv * 3; p += 9) {
    const x = W3[p],
      y = W3[p + 1],
      z = W3[p + 2],
      w = x * A0[6] + y * A0[7] + z * A0[8],
      u = x * A0[0] + y * A0[1] + z * A0[2],
      v = x * A0[3] + y * A0[4] + z * A0[5];
    if (w < lo) lo = w;
    if (w > hi) hi = w;
    if (u < ulo) ulo = u;
    if (u > uhi) uhi = u;
    if (v < vlo) vlo = v;
    if (v > vhi) vhi = v;
  }
  const thick = (hi - lo) / Math.max(1e-3, Math.max(uhi - ulo, vhi - vlo));
  const dirs = [axis];
  const flat = form === 'table' || thick < 0.3;
  const eye = col && (col.filmEye || col.eye);
  if (!flat && eye && col.c && o.face > 0) {
    let ex_ = eye[0] - col.c[0],
      ey_ = eye[1] - col.c[1],
      ez_ = eye[2] - col.c[2];
    const el = Math.hypot(ex_, ey_, ez_) || 1;
    ex_ /= el;
    ey_ /= el;
    ez_ /= el;
    const dd = ex_ * axis[0] + ey_ * axis[1] + ez_ * axis[2];
    if (dd > -0.5) {
      const t = o.face * (1 - sstep(0.5, 0.9, dd));
      const f = frame([
        axis[0] + (ex_ - axis[0]) * t,
        axis[1] + (ey_ - axis[1]) * t + 0.15 * t,
        axis[2] + (ez_ - axis[2]) * t,
      ]);
      dirs[0] = [f[6], f[7], f[8]];
    }
  } else if (!flat) {
    const tl = 1.15,
      ct = Math.cos(tl),
      stl = Math.sin(tl);
    for (let j = 0; j < 3; j++) {
      const a = j * 2.0944 + 0.6,
        cu = Math.cos(a) * stl,
        cv = Math.sin(a) * stl;
      dirs.push([0, 1, 2].map((q) => axis[q] * ct + A0[q] * cu + A0[3 + q] * cv));
    }
  }
  const L = [R[6], R[7], R[8]];
  const maps = dirs.map((d, j) => envelope(W3, I, nv, nt, d, L, clump, reach, edge, j ? 0.7 : 1, o, j));
  let fade0 = 1,
    FADE = null;
  if (nsol > ns * 0.3) {
    let acc = 0,
      q75 = 1;
    for (let b = 0; b < 64; b++) {
      acc += hist[b];
      if (acc >= 0.75 * nsol) {
        q75 = b / 63;
        break;
      }
    }
    fade0 = o.fadeMin + (1 - o.fadeMin) * sstep(o.fadeLo, o.fadeHi, q75);
    FADE = fadeField(P, Q, nv, nx, ny, nz, Math.max(2, Math.round((clump * 2) / h)), o, q75);
    STATS.sun75 = q75;
  }
  STATS.fade = fade0;
  const G = new Float32Array(nc * 3),
    done = new Uint8Array(nc);
  const la = [
    axis[0] * R[0] + axis[1] * R[1] + axis[2] * R[2],
    axis[0] * R[3] + axis[1] * R[4] + axis[2] * R[5],
    axis[0] * R[6] + axis[1] * R[7] + axis[2] * R[8],
  ];
  gather(P, nv, B, G, done, maps, la, R, nx, ny, nz, h, ox, oy, oz, FADE, fade0);
  const Wt = new Float32Array(nc),
    Mn = new Float32Array(nc);
  for (let c = 0; c < nc; c++)
    if (done[c]) {
      Wt[c] = 1;
      Mn[c] = SUN[c];
    }
  const rw = Math.max(2, Math.round((clump * 1.8) / h));
  blur(Wt, T, nx, ny, nz, rw);
  blur(Mn, T, nx, ny, nz, rw);
  for (let c = 0; c < nc; c++)
    if (done[c]) {
      const s = SUN[Math.min(nc - 1, c + sxy)] * 0.5 + SUN[c] * 0.5,
        mean = Wt[c] > 1e-5 ? Mn[c] / Wt[c] : s;
      G[c * 3 + 1] = (s - o.local * mean) * 2 + G[c * 3 + 1];
    }
  dilate(G, done, nx, ny, nz);
  const fld = { R, cx, cy, cz, ox, oy, oz, inv, nx, ny, nz, G, o, k, edge, solid, box: BB.slice(6) };
  const rec = col && col.rec && col.rec.length >= 8 ? col.rec : null;
  const mu = (x0 + x1) / 2,
    mv = (y0 + y1) / 2,
    mw = (z0 + z1) / 2;
  const cc = rec
    ? [rec[0], rec[1], rec[2]]
    : [
        cx + mu * R[0] + mv * R[3] + mw * R[6],
        cy + mu * R[1] + mv * R[4] + mw * R[7],
        cz + mu * R[2] + mv * R[5] + mw * R[8],
      ];
  const cr = rec ? rec[3] : rad;
  fld.dome = [cc[0] - axis[0] * cr * 0.35, cc[1] - axis[1] * cr * 0.35, cc[2] - axis[2] * cr * 0.35];
  {
    const ux = axis[0],
      uy = axis[1] + 0.6,
      uz = axis[2],
      ul = Math.hypot(ux, uy, uz) || 1;
    fld.crown = [
      cc[0] - axis[0] * cr * 0.25,
      cc[1] - axis[1] * cr * 0.25,
      cc[2] - axis[2] * cr * 0.25,
      ux / ul,
      uy / ul,
      uz / ul,
      Math.max(cr, 0.05),
    ];
  }
  fld.strength =
    k *
    (solid ? o.solidK : kind === 'plate' || form === 'table' || form === 'shelf' || form === 'whorl' ? o.plateK : 1);
  fld.views = viewsFor(m, col);
  const smp = seen(fld, m);
  const n = smp.n,
    ra = new Float32Array(n),
    rs = new Float32Array(n),
    out = new Float32Array(3);
  for (let j = 0; j < n; j++) {
    raw(fld, F, smp.i[j], out);
    ra[j] = out[0];
    rs[j] = out[1];
  }
  const wc = new Float32Array(n),
    ws = new Float32Array(n);
  lightOf(fld, m, smp, wc, ws, X);
  let tc = 0,
    ts = 0,
    tw = 0;
  for (let j = 0; j < n; j++) {
    tc += wc[j];
    ts += ws[j];
    tw += smp.w[j];
  }
  const rcw = new Float32Array(n),
    rsw = new Float32Array(n),
    rk = o.litRank;
  for (let j = 0; j < n; j++) {
    const u = smp.w[j] / tw;
    rcw[j] = u * (1 - rk) + rk * (tc > 0 ? wc[j] / tc : u);
    rsw[j] = u * (1 - rk) + rk * (ts > 0 ? ws[j] / ts : u);
  }
  smp.wc = wc;
  smp.ws = ws;
  const ra_ = rangeOf(ra, rcw, n, 0.4),
    rs_ = rangeOf(rs, rsw, n, 0.4);
  mixGrid(G, done, nc, ra_, rs_, o.cavMix, o.sunMix);
  const mc = new Float32Array(n),
    ms = new Float32Array(n);
  if (o.follow > 0) followGiven(fld, F, P, X, nv, done, smp, rcw, rsw, o.follow, clump / h);
  for (let j = 0; j < n; j++) {
    raw(fld, F, smp.i[j], out);
    mc[j] = out[0];
    ms[j] = out[1];
  }
  if (o.even > 0) {
    evenOut(G, done, P, smp, mc, ms, rcw, nx, ny, nz, Math.max(1, Math.round((clump * o.evenR) / (2 * h))), o.even);
    for (let j = 0; j < n; j++) {
      raw(fld, F, smp.i[j], out);
      mc[j] = out[0];
      ms[j] = out[1];
    }
  }
  const rc = rangeOf(mc, rcw, n, 0.25),
    rd = rangeOf(ms, rsw, n, 0.25);
  shapeGrid(G, done, nc, rc, rd);
  fld.smp = smp;
  if (o.debug) fld.debug = o.debug;
  return fld;
}

function toFrame(F, nv, R, cx, cy, cz, W3, P, BB) {
  let x0 = 1e30,
    y0 = 1e30,
    z0 = 1e30,
    x1 = -1e30,
    y1 = -1e30,
    z1 = -1e30,
    wx0 = 1e30,
    wy0 = 1e30,
    wz0 = 1e30,
    wx1 = -1e30,
    wy1 = -1e30,
    wz1 = -1e30;
  const a0 = R[0],
    a1 = R[1],
    a2 = R[2],
    b0 = R[3],
    b1 = R[4],
    b2 = R[5],
    c0 = R[6],
    c1 = R[7],
    c2 = R[8];
  for (let i = 0, p = 0; i < nv; i++, p += 3) {
    const x = F[i * 8] - cx,
      y = F[i * 8 + 1] - cy,
      z = F[i * 8 + 2] - cz;
    W3[p] = x;
    W3[p + 1] = y;
    W3[p + 2] = z;
    if (x < wx0) wx0 = x;
    if (x > wx1) wx1 = x;
    if (y < wy0) wy0 = y;
    if (y > wy1) wy1 = y;
    if (z < wz0) wz0 = z;
    if (z > wz1) wz1 = z;
    const u = x * a0 + y * a1 + z * a2,
      v = x * b0 + y * b1 + z * b2,
      w = x * c0 + y * c1 + z * c2;
    P[p] = u;
    P[p + 1] = v;
    P[p + 2] = w;
    if (u < x0) x0 = u;
    if (u > x1) x1 = u;
    if (v < y0) y0 = v;
    if (v > y1) y1 = v;
    if (w < z0) z0 = w;
    if (w > z1) z1 = w;
  }
  BB[0] = x0;
  BB[1] = y0;
  BB[2] = z0;
  BB[3] = x1;
  BB[4] = y1;
  BB[5] = z1;
  BB[6] = wx0 + cx;
  BB[7] = wy0 + cy;
  BB[8] = wz0 + cz;
  BB[9] = wx1 + cx;
  BB[10] = wy1 + cy;
  BB[11] = wz1 + cz;
}
function toGrid(P, nv, ox, oy, oz, inv) {
  for (let p = 0; p < nv * 3; p += 3) {
    P[p] = (P[p] - ox) * inv;
    P[p + 1] = (P[p + 1] - oy) * inv;
    P[p + 2] = (P[p + 2] - oz) * inv;
  }
}
function gather(P, nv, B, G, done, maps, la, R, nx, ny, nz, h, ox, oy, oz, FADE, fade0) {
  const sxy = nx * ny,
    nc = sxy * nz;
  const e = new Float32Array(2);
  let last = -1;
  const mark = new Uint8Array(nc);
  for (let i = 0; i < nv; i++) {
    const c0 = ((P[i * 3] - 0.5) | 0) + ((P[i * 3 + 1] - 0.5) | 0) * nx + ((P[i * 3 + 2] - 0.5) | 0) * sxy;
    if (c0 === last || mark[c0]) continue;
    last = c0;
    mark[c0] = 1;
    for (let q = 0; q < 8; q++) {
      const c = c0 + (q & 1) + ((q >> 1) & 1) * nx + (q >> 2) * sxy;
      if (done[c]) continue;
      done[c] = 1;
      const iz = (c / sxy) | 0,
        rem = c - iz * sxy,
        iy = (rem / nx) | 0,
        ix = rem - iy * nx;
      let gx = 0,
        gy = 0,
        gz = 0;
      if (ix > 0 && ix < nx - 1 && iy > 0 && iy < ny - 1 && iz > 0 && iz < nz - 1) {
        gx = B[c - 1] - B[c + 1];
        gy = B[c - nx] - B[c + nx];
        gz = B[c - sxy] - B[c + sxy];
      }
      let gl = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9;
      gx = gx / gl + la[0] * 0.6;
      gy = gy / gl + la[1] * 0.6;
      gz = gz / gl + la[2] * 0.6;
      gl = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      const wx = gx * R[0] + gy * R[3] + gz * R[6],
        wy = gx * R[1] + gy * R[4] + gz * R[7],
        wz = gx * R[2] + gy * R[5] + gz * R[8];
      const u = (ix + 0.5) * h + ox,
        v = (iy + 0.5) * h + oy,
        w = (iz + 0.5) * h + oz;
      const px = u * R[0] + v * R[3] + w * R[6],
        py = u * R[1] + v * R[4] + w * R[7],
        pz = u * R[2] + v * R[5] + w * R[8];
      let sr = 0,
        ss = 0,
        sw = 0;
      for (let j = 0; j < maps.length; j++) {
        const M = maps[j];
        let wt = 1;
        if (maps.length > 1) {
          const dd = wx * M.R[6] + wy * M.R[7] + wz * M.R[8] - 0.35;
          if (dd <= 0) continue;
          wt = dd * dd * dd;
        }
        const pr = readEnv(M, px, py, pz, e) * wt;
        sr += e[0] * pr;
        ss += e[1] * pr;
        sw += pr;
      }
      const fill = sw + 0.02;
      G[c * 3] = (sr - 0.3 * 0.02) / fill;
      G[c * 3 + 1] = ss / fill;
      let fd = fade0;
      if (FADE) fd = FADE.A[((ix / 2) | 0) + ((iy / 2) | 0) * FADE.mx + ((iz / 2) | 0) * FADE.mx * FADE.my];
      G[c * 3 + 2] = fd;
    }
  }
}
function mixGrid(G, done, nc, ra_, rs_, cm, sm) {
  for (let c = 0; c < nc; c++) {
    if (!done[c]) {
      G[c * 3] = 0.3;
      G[c * 3 + 1] = 0.3;
      continue;
    }
    const a = rank(ra_, G[c * 3]),
      s = rank(rs_, G[c * 3 + 1]);
    G[c * 3] = a + (s - a) * cm;
    G[c * 3 + 1] = s + (a - s) * sm;
  }
}
function shapeGrid(G, done, nc, rc, rd) {
  for (let c = 0; c < nc; c++)
    if (done[c]) {
      G[c * 3] = rank(rc, G[c * 3]);
      G[c * 3 + 1] = rank(rd, G[c * 3 + 1]);
    }
}

function followGiven(f, F, P, X, nv, done, smp, wc, ws, amt, cr) {
  const { nx, ny, nz, G } = f,
    mx = (nx >> 1) + 2,
    my = (ny >> 1) + 2,
    mz = (nz >> 1) + 2,
    mxy = mx * my,
    mc = mxy * mz;
  const A = new Float32Array(mc),
    B = new Float32Array(mc),
    W = new Float32Array(mc),
    T = new Float32Array(mc);
  const st = nv > 24000 ? 3 : 1;
  let ga = 0,
    gb = 0,
    gw = 0;
  for (let i = 0; i < nv; i += st) {
    const c =
      ((P[i * 3] * 0.5) | 0) + 1 + (((P[i * 3 + 1] * 0.5) | 0) + 1) * mx + (((P[i * 3 + 2] * 0.5) | 0) + 1) * mxy;
    A[c] += X[i * 4];
    B[c] += X[i * 4 + 1];
    W[c] += 1;
    ga += X[i * 4];
    gb += X[i * 4 + 1];
    gw++;
  }
  if (!(ga > 0) || !(gb > 0)) return;
  ga /= gw;
  gb /= gw;
  const r = cr > 6 ? 2 : 1;
  blur(A, T, mx, my, mz, r);
  blur(B, T, mx, my, mz, r);
  blur(W, T, mx, my, mz, r);
  const eps = (gw / mc) * 0.05;
  for (let c = 0; c < mc; c++) {
    A[c] = (A[c] + ga * eps) / (W[c] + eps);
    B[c] = (B[c] + gb * eps) / (W[c] + eps);
  }
  const n = smp.n,
    qa = new Float32Array(n),
    qb = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const p = smp.i[j] * 3,
      c = ((P[p] * 0.5) | 0) + 1 + (((P[p + 1] * 0.5) | 0) + 1) * mx + (((P[p + 2] * 0.5) | 0) + 1) * mxy;
    qa[j] = A[c];
    qb[j] = B[c];
  }
  const ra = rangeOf(qa, wc, n, 128 * 0.6),
    rb = rangeOf(qb, ws, n, 128 * 0.6),
    ka = amt * ra.k,
    kb = amt * rb.k;
  if (!(ka > 0) && !(kb > 0)) return;
  const need = new Uint8Array(mc);
  for (let z = 0, c = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, c++)
        if (done[c]) {
          const a = ((x + 1) >> 1) + ((y + 1) >> 1) * mx + ((z + 1) >> 1) * mxy;
          need[a] =
            need[a + 1] =
            need[a + mx] =
            need[a + mx + 1] =
            need[a + mxy] =
            need[a + mxy + 1] =
            need[a + mxy + mx] =
            need[a + mxy + mx + 1] =
              1;
        }
  for (let c = 0; c < mc; c++)
    if (need[c]) {
      A[c] = rank(ra, A[c]);
      B[c] = rank(rb, B[c]);
    }
  over(G, done, A, B, nx, ny, nz, mx, mxy, ka, kb, true);
}

function over(G, done, A, B, nx, ny, nz, mx, mxy, ka, kb, blend) {
  const sxy = nx * ny;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const c = x + y * nx + z * sxy;
        if (!done[c]) continue;
        const u = (x + 0.5) * 0.5 + 0.5,
          v = (y + 0.5) * 0.5 + 0.5,
          t = (z + 0.5) * 0.5 + 0.5;
        const ix = u | 0,
          iy = v | 0,
          iz = t | 0,
          fx = u - ix,
          fy = v - iy,
          fz = t - iz,
          a = ix + iy * mx + iz * mxy,
          b = a + mxy;
        const w11 = fx * fy,
          w10 = fx - w11,
          w01 = fy - w11,
          w00 = 1 - fx - w01;
        const p =
          (A[a] * w00 + A[a + 1] * w10 + A[a + mx] * w01 + A[a + mx + 1] * w11) * (1 - fz) +
          (A[b] * w00 + A[b + 1] * w10 + A[b + mx] * w01 + A[b + mx + 1] * w11) * fz;
        const q =
          (B[a] * w00 + B[a + 1] * w10 + B[a + mx] * w01 + B[a + mx + 1] * w11) * (1 - fz) +
          (B[b] * w00 + B[b + 1] * w10 + B[b + mx] * w01 + B[b + mx + 1] * w11) * fz;
        if (blend) {
          G[c * 3] += (p - G[c * 3]) * ka;
          G[c * 3 + 1] += (q - G[c * 3 + 1]) * kb;
        } else {
          G[c * 3] -= p;
          G[c * 3 + 1] -= q;
        }
      }
}

function evenOut(G, done, P, smp, mc, ms, w, nx, ny, nz, r, amt) {
  const mx = (nx >> 1) + 2,
    my = (ny >> 1) + 2,
    mz = (nz >> 1) + 2,
    mxy = mx * my,
    n = mxy * mz;
  const A = new Float32Array(n),
    B = new Float32Array(n),
    W = new Float32Array(n),
    T = new Float32Array(n);
  let ga = 0,
    gb = 0,
    gw = 0;
  for (let j = 0; j < smp.n; j++) {
    const p = smp.i[j] * 3,
      c = ((P[p] * 0.5) | 0) + 1 + (((P[p + 1] * 0.5) | 0) + 1) * mx + (((P[p + 2] * 0.5) | 0) + 1) * mxy,
      q = w[j] * 1000;
    A[c] += mc[j] * q;
    B[c] += ms[j] * q;
    W[c] += q;
    ga += mc[j] * q;
    gb += ms[j] * q;
    gw += q;
  }
  if (gw <= 0) return;
  ga /= gw;
  gb /= gw;
  for (let it = 0; it < 2; it++) {
    blur(A, T, mx, my, mz, r);
    blur(B, T, mx, my, mz, r);
    blur(W, T, mx, my, mz, r);
  }
  const eps = (gw / n) * 0.05;
  for (let c = 0; c < n; c++) {
    A[c] = ((A[c] + ga * eps) / (W[c] + eps) - ga) * amt;
    B[c] = ((B[c] + gb * eps) / (W[c] + eps) - gb) * amt;
  }
  over(G, done, A, B, nx, ny, nz, mx, mxy, 1, 1, false);
}
function proj(W3, nv, vs, R, P, BB) {
  let x0 = 1e30,
    y0 = 1e30,
    x1 = -1e30,
    y1 = -1e30;
  const a0 = R[0],
    a1 = R[1],
    a2 = R[2],
    b0 = R[3],
    b1 = R[4],
    b2 = R[5],
    c0 = R[6],
    c1 = R[7],
    c2 = R[8];
  for (let p = 0, q = 0; p < nv * 3; p += 3 * vs, q += 3) {
    const x = W3[p],
      y = W3[p + 1],
      z = W3[p + 2];
    const u = x * a0 + y * a1 + z * a2,
      v = x * b0 + y * b1 + z * b2;
    P[q] = u;
    P[q + 1] = v;
    P[q + 2] = x * c0 + y * c1 + z * c2;
    if (u < x0) x0 = u;
    if (u > x1) x1 = u;
    if (v < y0) y0 = v;
    if (v > y1) y1 = v;
  }
  BB[0] = x0;
  BB[1] = y0;
  BB[2] = x1;
  BB[3] = y1;
}
function heights(P, ns, vs, I, nt, x0, y0, h, inv, nx, Hm) {
  for (let p = 0; p < ns * 3; p += 3) {
    const c = (((P[p] - x0) * inv) | 0) + (((P[p + 1] - y0) * inv) | 0) * nx;
    if (P[p + 2] > Hm[c]) Hm[c] = P[p + 2];
  }
  if (vs === 1) {
    const big = h * h;
    for (let t = 0; t < nt * 3; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        ar = Math.abs(ux * vy - uy * vx) * 0.5;
      if (ar < big) continue;
      const s = Math.min(8, Math.ceil(Math.sqrt(ar) * inv * 1.4)),
        uz = P[b + 2] - P[a + 2],
        vz = P[c + 2] - P[a + 2];
      for (let i = 0; i < s; i++)
        for (let j = 0; j < s; j++) {
          let f = (i + 0.5) / s,
            g = (j + 0.5) / s;
          if (f + g > 1) {
            f = 1 - f;
            g = 1 - g;
          }
          const k = (((P[a] + ux * f + vx * g - x0) * inv) | 0) + (((P[a + 1] + uy * f + vy * g - y0) * inv) | 0) * nx,
            z = P[a + 2] + uz * f + vz * g;
          if (z > Hm[k]) Hm[k] = z;
        }
    }
  }
}
function dilate(G, done, nx, ny, nz) {
  const sxy = nx * ny,
    nc = sxy * nz,
    nb = [1, -1, nx, -nx, sxy, -sxy];
  for (let c = sxy + nx + 1; c < nc - sxy - nx - 1; c++) {
    if (done[c]) continue;
    for (let j = 0; j < 6; j++) {
      const q = c + nb[j];
      if (done[q] === 1) {
        G[c * 3] = G[q * 3];
        G[c * 3 + 1] = G[q * 3 + 1];
        G[c * 3 + 2] = G[q * 3 + 2];
        done[c] = 2;
        break;
      }
    }
  }
  for (let c = 0; c < nc; c++)
    if (!done[c]) {
      G[c * 3] = -0.3;
      G[c * 3 + 1] = 0;
      G[c * 3 + 2] = 0.5;
    }
}

function envelope(W3, I, nv, nt, d, L, clump, reach, edge, res, o, j0) {
  const R = frame(d),
    vs = nv > 12000 ? Math.min(4, Math.ceil(nv / 12000)) : 1,
    ns = Math.ceil(nv / vs),
    P = buf('EP', ns * 3),
    BB = new Float64Array(4);
  proj(W3, nv, vs, R, P, BB);
  const h = Math.max(
    clump / (5 * res),
    Math.min(edge, clump / 3),
    Math.max(BB[2] - BB[0], BB[3] - BB[1]) / (j0 ? 48 : 72),
  );
  const inv = 1 / h,
    nx = Math.ceil((BB[2] - BB[0]) * inv) + 3,
    ny = Math.ceil((BB[3] - BB[1]) * inv) + 3,
    n = nx * ny,
    x0 = BB[0] - h,
    y0 = BB[1] - h;
  const Hm = new Float32Array(n).fill(-1e9);
  heights(P, ns, vs, I, nt, x0, y0, h, inv, nx, Hm);
  const Wt = new Float32Array(n),
    Hs = new Float32Array(n),
    T = new Float32Array(n);
  let cnt = 0;
  for (let c = 0; c < n; c++)
    if (Hm[c] > -1e8) {
      Wt[c] = 1;
      Hs[c] = Hm[c];
      cnt++;
    }
  const wc = {};
  const nb = (src, r) => {
    const a = src.slice();
    blur2(a, T, nx, ny, r);
    let b = wc[r];
    if (!b) {
      b = wc[r] = Wt.slice();
      blur2(b, T, nx, ny, r);
    }
    for (let c = 0; c < n; c++) a[c] = b[c] > 1e-4 ? a[c] / b[c] : 0;
    return [a, b];
  };
  const r0 = Math.max(1, Math.round((clump * 0.3) / h)),
    r1 = Math.max(r0 + 1, Math.round((clump * 1.2) / h)),
    r2 = Math.max(r1 + 1, Math.round((clump * 3) / h));
  const [H0, W0] = nb(Hs, r0),
    [H1, W1] = nb(Hs, r1);
  const Rl = new Float32Array(n),
    E = new Float32Array(n);
  let ge = 0;
  if (o.valley > 0) valleys(H0, W0, Wt, Rl, nx, ny, Math.max(2, (clump * 0.9) / h), clump);
  for (let c = 0; c < n; c++)
    if (Wt[c]) {
      const q = clamp(H0[c] - H1[c], -clump, clump);
      const v = q + (Rl[c] - q) * o.valley;
      Rl[c] = v;
      E[c] = v * v;
      ge += v * v;
    }
  const [E1] = nb(E, r2),
    [Rf] = nb(Rl, 1);
  const g = Math.sqrt(ge / Math.max(cnt, 1)),
    floorA = 0.06 * clump;
  for (let c = 0; c < n; c++) Hs[c] = H0[c] - 0.7 * H1[c];
  const lu = L[0] * R[0] + L[1] * R[1] + L[2] * R[2],
    lv = L[0] * R[3] + L[1] * R[4] + L[2] * R[5],
    lw = L[0] * R[6] + L[1] * R[7] + L[2] * R[8];
  const lh = Math.hypot(lu, lv);
  const ku = lh > 1e-3 ? lu / lh : 1,
    kv = lh > 1e-3 ? lv / lh : 0;
  const out = new Float32Array(n * 3);
  const amp0 = Math.max(floorA, g),
    ex = clamp((0.35 * clump) / amp0, 1, 6);
  const steps = Math.max(2, Math.min(5, Math.round(Math.min(reach, clump * 3) / (h * 1.5))));
  const rise = Math.max(0.25, lw / Math.max(lh, 0.2));
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const c = x + y * nx;
      if (W0[c] < 1e-3) {
        out[c * 3 + 2] = W1[c] > 1e-3 ? H1[c] : 0;
        continue;
      }
      const amp = Math.max(floorA, 0.5 * Math.sqrt(Math.max(0, E1[c])) + 0.5 * g);
      out[c * 3] = clamp(Rf[c] / (amp * 1.8), -1.3, 1.3);
      out[c * 3 + 2] = H0[c];
      const xa = x > 0 && W0[c - 1] > 1e-3 ? Hs[c - 1] : Hs[c],
        xb = x < nx - 1 && W0[c + 1] > 1e-3 ? Hs[c + 1] : Hs[c];
      const ya = y > 0 && W0[c - nx] > 1e-3 ? Hs[c - nx] : Hs[c],
        yb = y < ny - 1 && W0[c + nx] > 1e-3 ? Hs[c + nx] : Hs[c];
      const sl = clamp(((-(xb - xa) * ku - (yb - ya) * kv) / (2 * h)) * ex, -1, 1);
      let occ = 0;
      if (lw > -0.1)
        for (let s = 1; s <= steps; s++) {
          const qx = Math.round(x + ku * s * 1.5),
            qy = Math.round(y + kv * s * 1.5);
          if (qx < 0 || qy < 0 || qx >= nx || qy >= ny) break;
          const q = qx + qy * nx;
          if (W0[q] < 1e-3) continue;
          const over = ((Hs[q] - Hs[c]) * ex - s * 1.5 * h * rise) / (0.15 * clump);
          if (over > occ) occ = over;
        }
      out[c * 3 + 1] = o.form * sl - 0.8 * sat(occ);
    }
  return {
    R,
    x0,
    y0,
    inv,
    nx,
    ny,
    M: out,
    deep: Math.max(0.06, Math.min(clump * 1.2, 3 * amp0 + 0.3 * clump)),
    sink: o.sink,
  };
}

function valleys(H, W, Wt, out, nx, ny, r, lim) {
  const D = [
      [1, 0],
      [0, 1],
      [0.707, 0.707],
      [0.707, -0.707],
    ],
    off = [];
  for (const f of [0.55, 1.1])
    for (const [dx, dy] of D) off.push([Math.round(dx * r * f), Math.round(dy * r * f), 1 / f]);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const c = x + y * nx;
      if (!Wt[c]) continue;
      let s = 0,
        n = 0;
      const h0 = H[c];
      for (let j = 0; j < 8; j++) {
        const ox = off[j][0],
          oy = off[j][1],
          ax = x + ox,
          ay = y + oy,
          bx = x - ox,
          by = y - oy;
        const ia = ax >= 0 && ay >= 0 && ax < nx && ay < ny && W[ax + ay * nx] > 0.2,
          ib = bx >= 0 && by >= 0 && bx < nx && by < ny && W[bx + by * nx] > 0.2;
        if (ia && ib) {
          s += clamp(h0 - 0.5 * (H[ax + ay * nx] + H[bx + by * nx]), -lim, lim) * off[j][2];
          n += 1;
        } else if (ia || ib) {
          s += 0.5 * clamp(h0 - (ia ? H[ax + ay * nx] : H[bx + by * nx]), -lim, lim) * off[j][2];
          n += 0.5;
        }
      }
      out[c] = n > 0 ? s / n : 0;
    }
}

function readEnv(M, x, y, z, e) {
  const R = M.R;
  let px = (x * R[0] + y * R[1] + z * R[2] - M.x0) * M.inv - 0.5,
    py = (x * R[3] + y * R[4] + z * R[5] - M.y0) * M.inv - 0.5;
  const pz = x * R[6] + y * R[7] + z * R[8];
  px = px < 0 ? 0 : px > M.nx - 1.001 ? M.nx - 1.001 : px;
  py = py < 0 ? 0 : py > M.ny - 1.001 ? M.ny - 1.001 : py;
  const ix = px | 0,
    iy = py | 0,
    fx = px - ix,
    fy = py - iy,
    a = (ix + iy * M.nx) * 3,
    b = a + M.nx * 3,
    A = M.M;
  const w00 = (1 - fx) * (1 - fy),
    w10 = fx * (1 - fy),
    w01 = (1 - fx) * fy,
    w11 = fx * fy;
  const r = A[a] * w00 + A[a + 3] * w10 + A[b] * w01 + A[b + 3] * w11,
    s = A[a + 1] * w00 + A[a + 4] * w10 + A[b + 1] * w01 + A[b + 4] * w11;
  const hh = A[a + 2] * w00 + A[a + 5] * w10 + A[b + 2] * w01 + A[b + 5] * w11;
  const below = (hh - pz) / M.deep,
    sk = clamp(below, -0.5, 1.5) * M.sink;
  e[0] = r - sk;
  e[1] = s - 0.5 * sk;
  return below < 1 ? 1 : 1 / (1 + (below - 1) * (below - 1) * 2);
}

function rawAll(f, F, nv, C, Sv, Wd) {
  const R = f.R,
    G = f.G,
    nx = f.nx,
    ny = f.ny,
    nz = f.nz,
    s = nx * 3,
    t = nx * ny * 3,
    inv = f.inv,
    cx = f.cx,
    cy = f.cy,
    cz = f.cz;
  const r0 = R[0] * inv,
    r1 = R[1] * inv,
    r2 = R[2] * inv,
    r3 = R[3] * inv,
    r4 = R[4] * inv,
    r5 = R[5] * inv,
    r6 = R[6] * inv,
    r7 = R[7] * inv,
    r8 = R[8] * inv;
  const ox = -f.ox * inv - 0.5,
    oy = -f.oy * inv - 0.5,
    oz = -f.oz * inv - 0.5,
    mx = nx - 1.001,
    my = ny - 1.001,
    mz = nz - 1.001;
  for (let i = 0; i < nv; i++) {
    const x = F[i * 8] - cx,
      y = F[i * 8 + 1] - cy,
      z = F[i * 8 + 2] - cz;
    let u = x * r0 + y * r1 + z * r2 + ox,
      v = x * r3 + y * r4 + z * r5 + oy,
      w = x * r6 + y * r7 + z * r8 + oz;
    u = u < 0 ? 0 : u > mx ? mx : u;
    v = v < 0 ? 0 : v > my ? my : v;
    w = w < 0 ? 0 : w > mz ? mz : w;
    const ix = u | 0,
      iy = v | 0,
      iz = w | 0,
      fx = u - ix,
      fy = v - iy,
      fz = w - iz,
      a = ix * 3 + iy * s + iz * t,
      b = a + t;
    const w11 = fx * fy,
      w10 = fx - w11,
      w01 = fy - w11,
      w00 = 1 - fx - w01;
    C[i] =
      (G[a] * w00 + G[a + 3] * w10 + G[a + s] * w01 + G[a + s + 3] * w11) * (1 - fz) +
      (G[b] * w00 + G[b + 3] * w10 + G[b + s] * w01 + G[b + s + 3] * w11) * fz;
    Sv[i] =
      (G[a + 1] * w00 + G[a + 4] * w10 + G[a + s + 1] * w01 + G[a + s + 4] * w11) * (1 - fz) +
      (G[b + 1] * w00 + G[b + 4] * w10 + G[b + s + 1] * w01 + G[b + s + 4] * w11) * fz;
    Wd[i] = G[a + 2];
  }
}
function raw(f, F, i, out) {
  const R = f.R,
    x = F[i * 8] - f.cx,
    y = F[i * 8 + 1] - f.cy,
    z = F[i * 8 + 2] - f.cz,
    nx = f.nx,
    ny = f.ny,
    nz = f.nz;
  let u = (x * R[0] + y * R[1] + z * R[2] - f.ox) * f.inv - 0.5,
    v = (x * R[3] + y * R[4] + z * R[5] - f.oy) * f.inv - 0.5,
    w = (x * R[6] + y * R[7] + z * R[8] - f.oz) * f.inv - 0.5;
  u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u;
  v = v < 0 ? 0 : v > ny - 1.001 ? ny - 1.001 : v;
  w = w < 0 ? 0 : w > nz - 1.001 ? nz - 1.001 : w;
  const ix = u | 0,
    iy = v | 0,
    iz = w | 0,
    fx = u - ix,
    fy = v - iy,
    fz = w - iz,
    s = nx * 3,
    t = nx * ny * 3,
    a = (ix + iy * nx + iz * nx * ny) * 3,
    b = a + t,
    G = f.G;
  for (let c = 0; c < 2; c++) {
    const p = a + c,
      q = b + c;
    const p0 = G[p] + (G[p + 3] - G[p]) * fx,
      p1 = G[p + s] + (G[p + s + 3] - G[p + s]) * fx,
      p2 = G[q] + (G[q + 3] - G[q]) * fx,
      p3 = G[q + s] + (G[q + s + 3] - G[q + s]) * fx;
    const q0 = p0 + (p1 - p0) * fy,
      q1 = p2 + (p3 - p2) * fy;
    out[c] = q0 + (q1 - q0) * fz;
  }
}

function rangeOf(v, w, n, minSpan) {
  let lo = 1e9,
    hi = -1e9;
  for (let j = 0; j < n; j++) {
    if (v[j] < lo) lo = v[j];
    if (v[j] > hi) hi = v[j];
  }
  const N = 128,
    cdf = new Float32Array(N + 1);
  if (!(hi - lo > 1e-6)) {
    cdf.fill(1);
    return { lo: 0, s: 1, cdf, k: 0 };
  }
  const s = (N - 0.001) / (hi - lo),
    H = new Float64Array(N);
  let tot = 0;
  for (let j = 0; j < n; j++) {
    H[((v[j] - lo) * s) | 0] += w[j];
    tot += w[j];
  }
  let a = 0;
  for (let b = 0; b < N; b++) {
    cdf[b] = a / tot;
    a += H[b];
  }
  cdf[N] = 1;
  let q0 = 0,
    q1 = N;
  while (q0 < N - 1 && cdf[q0 + 1] < 0.05) q0++;
  while (q1 > 1 && cdf[q1 - 1] > 0.95) q1--;
  const k = Math.min(1, (q1 - q0) / s / minSpan);
  for (let b = 0; b <= N; b++) cdf[b] = 1 - (1 - cdf[b]) * k;
  return { lo, s, cdf, k };
}
function rank(r, v) {
  const t = (v - r.lo) * r.s;
  if (t <= 0) return r.cdf[0];
  if (t >= 128) return 1;
  const b = t | 0;
  return r.cdf[b] + (r.cdf[b + 1] - r.cdf[b]) * (t - b);
}

function splat(P, I, nt, D, nx, sxy, step) {
  let tot = 0;
  for (let t = 0, e = nt * 3; t < e; t += 3 * step) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = P[a],
      ay = P[a + 1],
      az = P[a + 2];
    const ux = P[b] - ax,
      uy = P[b + 1] - ay,
      uz = P[b + 2] - az,
      vx = P[c] - ax,
      vy = P[c + 1] - ay,
      vz = P[c + 2] - az;
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx,
      ar = 0.5 * step * Math.sqrt(cx * cx + cy * cy + cz * cz);
    tot += ar;
    if (ar < 0.4) {
      D[
        ((ax + (ux + vx) * 0.33333) | 0) +
          ((ay + (uy + vy) * 0.33333) | 0) * nx +
          ((az + (uz + vz) * 0.33333) | 0) * sxy
      ] += ar;
      continue;
    }
    let n = Math.ceil(Math.sqrt(ar * 2));
    if (n > 8) n = 8;
    const w = ar / (n * n),
      s = 1 / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let f = (i + 0.5) * s,
          g = (j + 0.5) * s;
        if (f + g > 1) {
          f = 1 - f;
          g = 1 - g;
        }
        D[((ax + ux * f + vx * g) | 0) + ((ay + uy * f + vy * g) | 0) * nx + ((az + uz * f + vz * g) | 0) * sxy] += w;
      }
  }
  return tot;
}

function sunSweep(D, T, SUN, nx, ny, nz, dec, kap) {
  const sxy = nx * ny;
  T.fill(0, (nz - 1) * sxy, nz * sxy);
  for (let z = nz - 2; z >= 0; z--) {
    const b = z * sxy;
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1, c = b + y * nx + 1; x < nx - 1; x++, c++) {
        const u = c + sxy,
          far = (T[u] * 4 + T[u - 1] + T[u + 1] + T[u - nx] + T[u + nx]) * 0.125;
        T[c] = far * dec + D[u];
        const tau = (T[c] - 0.5 * D[u] + 0.25 * D[c]) * kap;
        SUN[c] = tau === 0 ? 1 : Math.exp(-tau);
      }
  }
  SUN.fill(1, (nz - 1) * sxy, nz * sxy);
}

let ACC = new Float64Array(2048);
function blur(A, T, nx, ny, nz, r) {
  const sxy = nx * ny,
    rr = Math.max(1, Math.round(r * 0.8));
  rows(A, T, sxy * nz, nx, rr);
  for (let z = 0; z < nz; z++) lines(T, A, z * sxy, nx, nx, ny, rr);
  lines(A, T, 0, sxy, sxy, nz, rr);
  A.set(T.subarray(0, sxy * nz));
}
function rows(A, B, N, n, r) {
  const inv = 1 / (2 * r + 1),
    r1 = r + 1;
  if (n > 2 * r + 2) {
    for (let o = 0; o < N; o += n) {
      let s = 0;
      for (let i = 0; i <= r; i++) s += A[o + i];
      for (let i = 0; i < r; i++) {
        B[o + i] = s * inv;
        s += A[o + i + r1];
      }
      for (let i = r, e = n - r1; i < e; i++) {
        B[o + i] = s * inv;
        s = s + A[o + i + r1] - A[o + i - r];
      }
      for (let i = n - r1; i < n; i++) {
        B[o + i] = s * inv;
        s -= A[o + i - r];
      }
    }
  } else for (let o = 0; o < N; o += n) line(A, B, o, n, r);
}
function line(A, B, o, n, r) {
  const inv = 1 / (2 * r + 1);
  let s = 0;
  for (let i = 0; i <= r && i < n; i++) s += A[o + i];
  for (let i = 0; i < n; i++) {
    B[o + i] = s * inv;
    if (i + r + 1 < n) s += A[o + i + r + 1];
    if (i - r >= 0) s -= A[o + (i - r)];
  }
}

function lines(A, B, o, w, st, n, r) {
  if (ACC.length < w) ACC = new Float64Array(w * 2);
  const S = ACC,
    inv = 1 / (2 * r + 1);
  for (let c = 0; c < w; c++) S[c] = 0;
  for (let i = 0; i <= r && i < n; i++) {
    const a = o + i * st;
    for (let c = 0; c < w; c++) S[c] += A[a + c];
  }
  for (let i = 0; i < n; i++) {
    const b = o + i * st,
      add = i + r + 1 < n,
      sub = i - r >= 0,
      p = b + (r + 1) * st,
      q = b - r * st;
    if (add && sub)
      for (let c = 0; c < w; c++) {
        const s = S[c];
        B[b + c] = s * inv;
        S[c] = s + A[p + c] - A[q + c];
      }
    else if (add)
      for (let c = 0; c < w; c++) {
        const s = S[c];
        B[b + c] = s * inv;
        S[c] = s + A[p + c];
      }
    else if (sub)
      for (let c = 0; c < w; c++) {
        const s = S[c];
        B[b + c] = s * inv;
        S[c] = s - A[q + c];
      }
    else for (let c = 0; c < w; c++) B[b + c] = S[c] * inv;
  }
}

function fadeField(P, Q, nv, nx, ny, nz, r, o, q80) {
  const f = 2,
    mx = Math.ceil(nx / f) + 1,
    my = Math.ceil(ny / f) + 1,
    mz = Math.ceil(nz / f) + 1,
    mc = mx * my * mz;
  const A = new Float32Array(mc),
    N = new Float32Array(mc),
    T = new Float32Array(mc);
  const st = nv > 20000 ? 3 : 1;
  for (let i = 0; i < nv; i += st) {
    const q = Q[i * 16 + 9];
    if (!(q & 4096)) continue;
    const c = ((P[i * 3] / f) | 0) + ((P[i * 3 + 1] / f) | 0) * mx + ((P[i * 3 + 2] / f) | 0) * mx * my;
    const s = ((q >> 6) & 63) / 63;
    A[c] += s * s;
    N[c] += 1;
  }
  const rr = Math.max(1, Math.round(r / f));
  blur(A, T, mx, my, mz, rr);
  blur(N, T, mx, my, mz, rr);
  for (let c = 0; c < mc; c++) {
    const s = N[c] > 1e-4 ? Math.sqrt(Math.max(0, A[c] / N[c])) * 1.25 : q80;
    A[c] = o.fadeMin + (1 - o.fadeMin) * sstep(o.fadeLo, o.fadeHi, 0.6 * s + 0.4 * q80);
  }
  return { A, mx, my, mz, f };
}

function blur2(A, T, nx, ny, r) {
  const rr = Math.max(1, Math.round(r * 0.6));
  for (let p = 0; p < 2; p++) {
    rows(A, T, nx * ny, nx, rr);
    lines(T, A, 0, nx, nx, ny, rr);
  }
}

function viewsFor(m, col) {
  const V = [];
  let az0 = 0.4,
    el0 = 0.05;
  const eye = col && (col.filmEye || col.eye);
  if (eye && col.c) {
    const dx = eye[0] - col.c[0],
      dy = eye[1] - col.c[1],
      dz = eye[2] - col.c[2],
      l = Math.hypot(dx, dy, dz);
    if (l > 1e-3) {
      az0 = Math.atan2(dz, dx);
      el0 = clamp(Math.asin(dy / l), -0.6, 1.3);
      V.push([az0, el0, 2], [az0 + 0.4, el0 + 0.15, 0.5]);
      return V;
    }
  }
  return [
    [az0, 0.1, 1],
    [az0 + 2.09, 0.3, 1],
    [az0 + 4.19, 0.1, 1],
  ];
}
function seen(f, m, few) {
  const { F, I, nv, nt } = m,
    B = f.box;
  const cx = (B[0] + B[3]) / 2,
    cy = (B[1] + B[4]) / 2,
    cz = (B[2] + B[5]) / 2,
    rad = Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2 + 1e-6;
  const n = clamp(Math.ceil((2 * rad) / Math.max(f.edge, 0.004)), 32, 256),
    K = Math.max(1, n / (few ? 26 : 48)),
    ny = Math.ceil(n / K) + 1,
    sc = (n - 4) / (2 * rad);
  const Z = new Float32Array(n * ny),
    T = new Int32Array(n * ny),
    Q = buf('VQ', nv * 3);
  if (BIN.length < nv) BIN = new Int32Array(Math.ceil(nv * 1.25));
  const si = new Int32Array(n * ny * f.views.length),
    sw = new Float32Array(si.length);
  let ns = 0;
  for (let vi = 0; vi < f.views.length; vi++) {
    const [az, el, wt] = f.views[vi];
    if (few && vi > 0 && f.views.length === 2) break;
    const dx = Math.cos(az) * Math.cos(el),
      dy = Math.sin(el),
      dz = Math.sin(az) * Math.cos(el);
    const tx = -Math.sin(az),
      tz = Math.cos(az);
    const sx = dy * tz,
      sy = dz * tx - dx * tz,
      sz = -dy * tx;
    const kk = vi > 0 && f.views.length === 2 ? 2 : 1,
      rows = Math.ceil(ny / kk);
    project(
      F,
      nv,
      Q,
      BIN,
      cx,
      cy,
      cz,
      tx * sc,
      tz * sc,
      n / 2,
      (sx * sc) / (K * kk),
      (sy * sc) / (K * kk),
      (sz * sc) / (K * kk),
      n / 2 / (K * kk) + ((0.37 * vi) % 1) * 0.5,
      dx,
      dy,
      dz,
    );
    Z.fill(-1e30);
    T.fill(-1);
    zfill(Q, BIN, I, nt, n, rows, Z, T);
    for (let k = 0; k < n * rows; k++) {
      const e = T[k];
      if (e < 0) continue;
      si[ns] = I[e + ((k * 7 + vi) % 3)];
      sw[ns++] = wt * kk;
    }
  }
  if (ns < 16) {
    ns = Math.min(nv, 2000, si.length);
    for (let j = 0; j < ns; j++) {
      si[j] = Math.floor(((j + 0.5) * nv) / ns);
      sw[j] = 1;
    }
  }
  return { i: si, w: sw, n: ns };
}

let BIN = new Int32Array(4096);
function project(F, nv, Q, BIN, cx, cy, cz, ax, az, ao, bx, by, bz, bo, dx, dy, dz) {
  for (let i = 0; i < nv; i++) {
    const x = F[i * 8] - cx,
      y = F[i * 8 + 1] - cy,
      z = F[i * 8 + 2] - cz;
    Q[i * 3] = x * ax + z * az + ao;
    Q[i * 3 + 1] = x * bx + y * by + z * bz + bo;
    Q[i * 3 + 2] = x * dx + y * dy + z * dz;
    BIN[i] = Q[i * 3] | 0 | ((Q[i * 3 + 1] | 0) << 16);
  }
}
function zfill(Q, BIN, I, nt, n, ny, Z, T) {
  for (let e = 0, E = nt * 3; e < E; e += 3) {
    const ia = I[e],
      ib = I[e + 1],
      ic = I[e + 2],
      ka = BIN[ia],
      kb = BIN[ib],
      kc = BIN[ic];
    const dif = (ka ^ kb) | (ka ^ kc);
    if (dif < 65536 || (dif & 65535) === 0) continue;
    const a = ia * 3,
      b = ib * 3,
      c = ic * 3;
    const ay = Q[a + 1],
      by = Q[b + 1],
      qy = Q[c + 1];
    let lo = ay,
      hi = ay;
    if (by < lo) lo = by;
    else hi = by;
    if (qy < lo) lo = qy;
    else if (qy > hi) hi = qy;
    const y0 = (lo + 1) | 0;
    let y1 = hi | 0;
    if (y1 < y0) continue;
    const ax = Q[a],
      bx = Q[b],
      qx = Q[c];
    lo = ax;
    hi = ax;
    if (bx < lo) lo = bx;
    else hi = bx;
    if (qx < lo) lo = qx;
    else if (qx > hi) hi = qx;
    const x0 = (lo + 1) | 0,
      x1 = hi | 0;
    if (x1 < x0) continue;
    const ux = bx - ax,
      uy = by - ay,
      vx = qx - ax,
      vy = qy - ay,
      ar = ux * vy - uy * vx;
    if (ar <= 1e-12) continue;
    if (y1 >= ny) y1 = ny - 1;
    const inv = 1 / ar,
      az = Q[a + 2],
      bz = Q[b + 2] - az,
      cz = Q[c + 2] - az;
    for (let y = y0; y <= y1; y++) {
      const py = y - ay,
        pv = py * vx,
        up = ux * py,
        row = y * n;
      for (let x = x0; x <= x1; x++) {
        const px = x - ax,
          u = (px * vy - pv) * inv,
          v = (up - uy * px) * inv;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + u * bz + v * cz,
          k = x + row;
        if (z > Z[k]) {
          Z[k] = z;
          T[k] = e;
        }
      }
    }
  }
}

const EX = new Float32Array(1153);
for (let j = 0; j <= 1152; j++) EX[j] = Math.exp(j / 128 - 6);
const ex = (l) => EX[l <= -6 ? 0 : l >= 3 ? 1152 : ((l + 6) * 128 + 0.5) | 0];

const TIP = new Float32Array(512);
for (let j = 0; j < 256; j++) {
  TIP[j] = sstep(0.55, 0.8, j / 255);
  TIP[256 + j] = sstep(0.1, 0.4, j / 255);
}
function tips(m, T, R) {
  const S = m.S,
    U = new Uint8Array(S.buffer, S.byteOffset, S.length),
    lx = R[6] / 127,
    ly = R[7] / 127,
    lz = R[8] / 127;
  for (let i = 0, b = 0; i < m.nv; i++, b += 32) {
    let a = TIP[U[b + 31]];
    const c = TIP[256 + U[b + 21]];
    if (c > a) a = c;
    if (S[b + 15] <= 0) {
      const e = sstep(0.3, 0.8, S[b + 12] * lx + S[b + 13] * ly + S[b + 14] * lz) * sstep(0.5, 0.8, U[b + 20] / 255);
      if (e > a) a = e;
    }
    T[i] = a;
  }
}

function apply(f, m, X) {
  const { F, nv } = m,
    o = f.o;
  const C = buf('C', nv),
    Sv = buf('Sv', nv),
    Wd = buf('Wd', nv),
    Tp = buf('Tp', nv);
  rawAll(f, F, nv, C, Sv, Wd);
  tips(m, Tp, f.R);
  if (f.debug) f.debug({ C, Sv, Wd, f });
  const first = !!f.smp,
    smp = first ? f.smp : !o.refit ? null : seen(f, m, true);
  f.smp = null;
  if (first) f.fit = [null, null];
  const n0 = smp ? smp.n : 0,
    n = Math.min(n0, 1200),
    step = n ? n0 / n : 1;
  let wc = first ? smp.wc : null,
    ws = first ? smp.ws : null;
  if (smp && !first) {
    wc = new Float32Array(n0);
    ws = new Float32Array(n0);
    lightOf(f, m, smp, wc, ws, X);
  }
  const S = {
    x: new Float32Array(n),
    q: new Uint8Array(n),
    v: new Float32Array(n),
    w: new Float32Array(n),
    t: new Float32Array(n),
    L: new Float32Array(n),
    d: new Float32Array(n),
    r: new Float32Array(n),
    n,
    goal: 0,
  };
  for (let ch = 0; ch < 2; ch++) {
    const str = f.strength * (ch ? o.shade : o.cav);
    if (!(str > 0)) continue;
    const V = ch ? Sv : C,
      LW = ch ? ws : wc;
    let P = f.fit[ch],
      goal = 0,
      tot = 0;
    for (let j = 0; j < n; j++) {
      const s = n < n0 ? Math.min(n0 - 1, ((j + ((j * 0.618034) % 1)) * step) | 0) : j,
        i = smp.i[s],
        w = LW[s];
      S.q[j] = X[i * 4 + ch];
      S.x[j] = S.q[j] / 128;
      S.v[j] = V[i];
      S.w[j] = Wd[i];
      S.t[j] = Tp[i];
      S.L[j] = w;
      goal += w * S.x[j];
      tot += w;
    }
    if (tot > 0 && goal > 0) {
      const mid = goal / tot;
      if (!P) {
        P = {
          a: Math.min(2.5, -Math.log(1 - clamp(o.depth, 0, 0.95)) * str),
          b: 0,
          hi: clamp(o.band, 0.1, 1),
          mid,
          keep: o.keep,
        };
        tables(P, S, o);
      } else P = { ...P };
      shape(S, P);
      if (first) {
        const allow = Math.log(1 + Math.max(0.02, o.maxLift)) * Math.max(0.5, str),
          hiMin = P.hi * 0.6,
          most = o.most * Math.min(1.6, str);
        const aim = () => {
          const lost = 1 - total(S, 0) / goal;
          P.aim = o.gain < 1 ? 1 - Math.min(1 - o.gain, Math.max(0, lost) / 3) : o.gain;
          S.goal = goal * P.aim;
          return lost;
        };
        let lost = aim();
        for (let t = 0; t < 8; t++) {
          P.b = solve(S, P, t ? Math.min(P.b, allow * 1.5) : 0.1);
          const k = Math.min(P.b > 0 ? allow / P.b : 9, lost > 0 ? most / lost : 9);
          if (k > 0.96) break;
          if (P.hi > hiMin * 1.01) P.hi = Math.max(hiMin, P.hi * clamp(k, 0.8, 0.95));
          else P.a *= clamp(k, 0.5, 0.95);
          shape(S, P);
          lost = aim();
          if (t === 7) P.b = solve(S, P, Math.min(P.b, allow * 1.5));
        }
        if (P.b > allow * 1.5) P.b = allow * 1.5;
      } else {
        S.goal = goal * P.aim;
        P.b = clamp(solve(S, P, P.b), f.fit[ch].b - 0.1, f.fit[ch].b + 0.1);
      }
    } else if (!P) continue;
    if (first) f.fit[ch] = P;
    if (ch === 0) {
      STATS.lift = Math.exp(P.b);
      STATS.depth = 1 - Math.exp(-P.a);
      STATS.band = P.hi;
      STATS.mid = P.mid;
    } else STATS.liftS = Math.exp(P.b);
    write(X, nv, ch, V, Wd, Tp, P);
  }
}

function tables(P, S, o) {
  const H = new Float64Array(256);
  let tot = 0;
  for (let j = 0; j < S.n; j++) {
    H[S.q[j]] += S.L[j];
    tot += S.L[j];
  }
  const R = new Float32Array(256),
    M = new Float32Array(256);
  let acc = 0,
    q10 = -1,
    q90 = -1;
  for (let b = 0; b < 256; b++) {
    R[b] = (acc + 0.5 * H[b]) / tot;
    acc += H[b];
    if (q10 < 0 && acc >= 0.1 * tot) q10 = b;
    if (q90 < 0 && acc >= 0.9 * tot) q90 = b;
  }
  const spread = sstep(0.15, 0.6, (q90 - q10) / 128);
  P.M = M;
  for (let b = 0; b < 256; b++) {
    const x = b / 128;
    const byRank = 1 - sstep(o.guard, o.guard + 0.3, R[b]);
    M[b] = (1 + (byRank - 1) * spread) * (1 - sstep(1.3, 1.75, x));
  }
}
function gapOf(v, hi) {
  const t = sat((v / hi - 0.3) / 0.7);
  return 1 - t * t * (3 - 2 * t);
}
function shape(S, P) {
  const { M, hi, a } = P;
  for (let j = 0; j < S.n; j++) {
    const q = S.q[j],
      g = gapOf(S.v[j], hi);
    S.d[j] = -S.w[j] * a * g;
    S.r[j] = S.w[j] * M[q] * (1 - S.t[j] * P.keep) * (1 - g);
  }
}
function total(S, b) {
  const x = S.x,
    d = S.d,
    r = S.r,
    L = S.L,
    n = S.n;
  let s = 0;
  for (let j = 0; j < n; j++) {
    const l = d[j] + r[j] * b,
      v = x[j] * EX[l <= -6 ? 0 : l >= 3 ? 1152 : ((l + 6) * 128 + 0.5) | 0];
    s += L[j] * (v > 1.98 ? 1.98 : v);
  }
  return s;
}
function solve(S, P, b0) {
  let lo = -0.5,
    hi = 1.5,
    b = clamp(b0, -0.4, 1.4),
    pb = NaN,
    pe = 0;
  for (let it = 0; it < 16; it++) {
    const e = Math.log(Math.max(total(S, b), 1e-12) / S.goal);
    if (Math.abs(e) < 0.001) break;
    if (e < 0) lo = b;
    else hi = b;
    let sl = pb === pb && Math.abs(b - pb) > 1e-4 ? (e - pe) / (b - pb) : 0.4;
    if (!(sl > 0.05)) sl = 0.1;
    let nb = b - clamp(e / sl, -0.6, 0.6);
    if (!(nb > lo && nb < hi))
      nb = it > 5 || (nb <= lo && lo > -0.5) || (nb >= hi && hi < 1.5) ? 0.5 * (lo + hi) : clamp(nb, lo, hi);
    if (nb === b) break;
    pb = b;
    pe = e;
    b = nb;
    if (hi - lo < 0.001) break;
  }
  return b;
}
function write(X, nv, ch, V, Wd, Tp, P) {
  const { a, b, hi, M, keep } = P,
    G = new Float32Array(512);
  for (let j = 0; j <= 257; j++) G[j] = gapOf(j / 256, hi);
  for (let i = 0; i < nv; i++) {
    const q = X[i * 4 + ch],
      w = Wd[i],
      g = G[((V[i] * 256 + 0.5) | 0) & 511] || 0;
    const l = w * (b * M[q] * (1 - Tp[i] * keep) * (1 - g) - a * g);
    const v = (q * EX[l <= -6 ? 0 : l >= 3 ? 1152 : ((l + 6) * 128 + 0.5) | 0] + 0.5) | 0;
    X[i * 4 + ch] = v > 254 ? 254 : v;
  }
}

const PW72 = new Float64Array(65),
  PW115 = new Float64Array(65);
for (let j = 0; j <= 64; j++) {
  const vis = j < 64 ? j / 63 : 0.46;
  PW72[j] = Math.pow(vis, 0.72);
  PW115[j] = 0.756 * Math.pow(Math.max(Math.min(2.2, vis / 0.46), 0.02), 1.15);
}

function lightOf(f, m, smp, wc, ws, X) {
  const { F, S, Q } = m,
    U = new Uint8Array(S.buffer, S.byteOffset, S.length),
    R = f.R,
    D = f.dome,
    K = f.crown;
  const lx = R[6],
    ly = R[7],
    lz = R[8];
  let kx = lx * 1.2,
    ky = 0.6 + ly * 1.2,
    kz = lz * 1.2;
  const kl = Math.hypot(kx, ky, kz);
  kx /= kl;
  ky /= kl;
  kz /= kl;
  let ex = lx * 0.6,
    ey = 0.8 + ly * 0.6,
    ez = lz * 0.6;
  const el = Math.hypot(ex, ey, ez);
  ex /= el;
  ey /= el;
  ez /= el;
  let fx = lx * 0.8,
    fy = 0.7 + ly * 0.8,
    fz = lz * 0.8;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  for (let j = 0; j < smp.n; j++) {
    const i = smp.i[j],
      b = i * 32,
      q = Q[i * 16 + 9],
      sol = (q & 4096) !== 0,
      cb = S[b + 15] / 127,
      br = cb > 0;
    const vis = sol ? (q & 63) / 63 : 0.46,
      visR = Math.min(2.2, vis / 0.46),
      sunR = sol ? Math.min(2.2, ((q >> 6) & 63) / 63 / 0.46) : 1;
    const ao = U[b + 20] / 255,
      proud = sol ? clamp((0.4 - U[b + 23] / 255) * 5, -1, br ? 1 : 0.5) : 0;
    let nx = S[b + 12] / 127,
      ny = S[b + 13] / 127,
      nz = S[b + 14] / 127;
    const n0 = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= n0;
    ny /= n0;
    nz /= n0;
    let gx = nx,
      gy = ny,
      gz = nz;
    const px = F[i * 8],
      py = F[i * 8 + 1],
      pz = F[i * 8 + 2];
    let occ0 = ao * (0.75 + 0.35 * ao);
    if (br) {
      let dx = px - D[0],
        dy = py - D[1],
        dz = pz - D[2];
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      if (sol) {
        let ox = S[b + 24] / 127,
          oy = S[b + 25] / 127 - 0.3,
          oz = S[b + 26] / 127;
        const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
        ox /= ol;
        oy /= ol;
        oz /= ol;
        dx = dx * 0.65 + ox * 0.35;
        dy = dy * 0.65 + oy * 0.35;
        dz = dz * 0.65 + oz * 0.35;
        const bl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        dx /= bl;
        dy /= bl;
        dz /= bl;
        occ0 +=
          (PW72[q & 63] *
            clamp(0.55 + 0.75 * (dx * ox + dy * oy + dz * oz), 0.25, 1.3) *
            1.05 *
            (0.6 + 0.45 * sstep(0.2, 0.9, ao)) -
            occ0) *
          0.6;
      }
      const t = 0.85 * Math.max(cb, 0.5);
      gx += (dx - gx) * t;
      gy += (dy - gy) * t;
      gz += (dz - gz) * t;
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
    }
    const own = X ? X[i * 4 + 3] / 255 : 0;
    const g0l = gx * lx + gy * ly + gz * lz;
    const lform = br
      ? clamp(1 + 0.8 * ((nx - gx) * fx + (ny - gy) * fy + (nz - gz) * fz) * (1 - 0.5 * own), 0.45, 1.7)
      : 1;
    if (own > 0) {
      gx += (nx - gx) * own;
      gy += (ny - gy) * own;
      gz += (nz - gz) * own;
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
    }
    const gdl = gx * lx + gy * ly + gz * lz,
      side = gx * kx + gy * ky + gz * kz;
    const cr = K ? clamp(((px - K[0]) * K[3] + (py - K[1]) * K[4] + (pz - K[2]) * K[5]) / K[6], -0.8, 0.8) : 0;
    const occ =
      clamp(PW115[sol ? q & 63 : 64], 0.08, br ? 1.5 : 1.1) *
      (1 + (clamp(occ0 / 0.72, 0.4, 1.5) - 1) * (br ? 0.45 : 0.75)) *
      (1 + (br ? 0.25 : 0.12) * proud) *
      0.84;
    const oc1 = Math.min(occ, 1),
      occC = ((Math.max(occ, 1) * oc1) / (0.5 + 0.5 * oc1)) * 0.92;
    const up = gy * 0.5 + 0.5,
      amb = 0.78 * (0.45 + 0.55 * up);
    const fill =
      0.4 * (0.15 * sat(gdl * 0.6 + 0.5) + 0.07 * sat(0.45 - gy * 0.6)) * occ * 1.1 +
      0.6 *
        (0.5 *
          Math.max(0, gx * ex + gy * ey + gz * ez + 0.1) *
          sstep(-0.5, 0.2, g0l) *
          (0.5 + 0.5 * Math.min(sunR, 1)) +
          0.08) *
        occ *
        1.1;
    const glow =
      0.16 * (br ? 1 : 0.4) * sstep(-0.3, 0.8, side) * Math.min(1.3, 0.4 + 0.6 * sunR) * sstep(0.25, 0.9, ao) * 0.84;
    const bnc = (1.2 + amb * 0.5) * 0.22 * 1.0 * sat(1 - vis);
    const mdl = Math.max(0.45, 1 + 1.5 * clamp(side - (br ? 0.4 : 0.45), -0.8, 0.6) + 0.4 * Math.min(cr, 0.5));
    const deep = 1 - 0.405 * (1 - sstep(0.3, 0.85, 0.55 * ao + 0.4 * visR + 0.2 * proud));
    const alb = (0.75 + 0.3 * sstep(0.3, 1.5, visR)) * (1 + 0.6 * sstep(0.3, 1, U[b + 21] / 255)) * (1 + 0.15 * proud);
    const all = smp.w[j] * mdl * deep * alb;
    wc[j] = all * ((amb * occC * (0.45 + 0.9 * up) * 1.15 + 3.45 * (fill + glow)) * lform + 0.5 * bnc);
    const nl = Math.max((gdl + 0.2) / 1.2, 0) * sstep(-0.35, 0.15, gdl);
    const d1 =
      (br
        ? (0.45 + 0.55 * Math.min(sunR, 1.4)) * 1.23
        : (0.6 + 0.55 * sat(occ0)) * (0.45 + 0.55 * clamp(sunR, 0.4, 1.15))) *
      0.84 *
      (0.4 + 0.6 * clamp(0.55 + 0.6 * occ0, 0.7, 1.15));
    ws[j] = all * 3.45 * nl * d1 * (0.6 + 0.4 * Math.min(sunR, 1));
  }
}
