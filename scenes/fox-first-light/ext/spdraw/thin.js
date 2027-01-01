const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const u32 = (a) =>
  a instanceof ArrayBuffer ? new Uint32Array(a) : new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);
const h2f = (h) => {
  const e = (h >> 10) & 31,
    f = h & 1023,
    v = e ? (1 + f / 1024) * 2 ** (e - 15) : f * 2 ** -24;
  return h & 0x8000 ? -v : v;
};

export const THIN = {
  from: 110,
  cut: 0.85,
  least: 0.64,
  len: 1.5,
  turn: 1,
  dark: 0.45,
  head: 1.5,
  face: 2.5,
  hold: 14,
  tail: 1.5,
  floor: 0.3,
  near: 0.5,
};

export const THIN_ONE = 60;

const BODY = 0,
  TAIL = 1,
  HEAD = 2,
  FACE = 3;
const region = (c, name) =>
  c.face || c.ear || /^ear/.test(name)
    ? FACE
    : c.head || /^(head|jaw|eye)/.test(name)
      ? HEAD
      : /^tail/.test(name)
        ? TAIL
        : BODY;

function share(c, ppm, prm) {
  let fr = cl((c.width * ppm) / (prm.targetPx || 0.32), prm.minFrac ?? 0.06, 1) * cl((c.len * ppm) / 10, 0.5, 1);
  if (c.ear) fr = Math.min(1, fr * 1.6);
  if (c.head) fr = Math.min(1, fr * (1 + (c.face ? 2 : 0.3) * cl((ppm - 700) / 500)));
  return fr;
}

export function strands(head, pts, K, nc) {
  const hu = u32(head),
    hf = new Float32Array(hu.buffer, hu.byteOffset, hu.length),
    pu = u32(pts);
  if (!(K >= 2) || !(nc > 1) || hu.length < nc * 12) return null;
  let bad = 0,
    tried = 0;
  for (let s = 0; s + 1 < nc; s += Math.max(1, (nc / 200) | 0)) {
    tried++;
    const l = hf[12 * s + 9],
      w = hf[12 * s + 8];
    if (hu[12 * s + 19] - hu[12 * s + 7] !== K || !(l >= 0 && l < 2) || !(w >= 0 && w < 0.1)) bad++;
  }
  if (bad > tried * 0.1) return null;
  const j0 = K >> 1,
    j1 = Math.max(0, K - 2),
    lum = new Uint8Array(nc),
    dir = new Int8Array(nc * 3);
  const L = (w) => (0.3 * (w & 255) + 0.59 * ((w >> 8) & 255) + 0.11 * ((w >> 16) & 255)) / 2;
  for (let s = 0; s < nc; s++) {
    const pi = hu[12 * s + 7];
    if ((pi + K) * 4 > pu.length) return null;
    lum[s] = Math.round(L(pu[4 * (pi + j0) + 2]) + L(pu[4 * (pi + j1) + 2]));
    const q = 4 * (pi + K - 1),
      x = h2f(pu[q] & 65535),
      y = h2f(pu[q] >>> 16),
      z = h2f(pu[q + 1] & 65535),
      d = Math.hypot(x, y, z) || 1;
    dir[3 * s] = Math.round((127 * x) / d);
    dir[3 * s + 1] = Math.round((127 * y) / d);
    dir[3 * s + 2] = Math.round((127 * z) / d);
  }
  return { lum, dir, nc, K };
}

const DIRS = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++)
      if (x || y || z) {
        const l = Math.hypot(x, y, z);
        DIRS.push([x / l, y / l, z / l]);
      }

export function clusterOf(hu, hf, start, count, bones = [], taper = 0.3) {
  const c = [0, 0, 0],
    nn = [0, 0, 0],
    cum = new Float32Array(33),
    step = Math.max(1, (count / 48) | 0);
  let L = 0,
    W = 0,
    A = 0,
    ears = 0,
    j = 0;
  const area = (s) => (hf[12 * s + 9] * hf[12 * s + 8] * ((hu[12 * s + 10] >>> 24) / 255) * (1 + taper)) / 2;
  for (let i = 0; i <= 32; i++) {
    const lim = Math.round((count * i) / 32);
    for (; j < lim; j++) {
      const s = start + j;
      A += area(s);
      L += hf[12 * s + 9];
      W += hf[12 * s + 8];
    }
    cum[i] = A;
  }
  for (let i = 0; i <= 32; i++) cum[i] = A > 0 ? cum[i] / A : i / 32;
  const nrm = (s) => {
    const w = hu[12 * s + 10];
    return [(w & 255) / 127.5 - 1, ((w >> 8) & 255) / 127.5 - 1, ((w >> 16) & 255) / 127.5 - 1];
  };
  let m = 0;
  for (let s = start; s < start + count; s += step, m++) {
    const q = nrm(s),
      k = (hu[12 * s + 11] >>> 8) & 255;
    if (k === 2 || k === 4) ears++;
    for (let i = 0; i < 3; i++) {
      c[i] += hf[12 * s + 4 + i];
      nn[i] += q[i];
    }
  }
  for (let i = 0; i < 3; i++) c[i] /= m;
  let r = 0;
  for (let s = start; s < start + count; s += step)
    r = Math.max(r, Math.hypot(hf[12 * s + 4] - c[0], hf[12 * s + 5] - c[1], hf[12 * s + 6] - c[2]) + hf[12 * s + 9]);
  const nl = Math.hypot(...nn) || 1;
  const vis = DIRS.map((d) => {
    const e = (d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2]) / nl;
    return e < -0.45 ? 0 : 0.6 * Math.min(1, (e + 0.45) / 0.3);
  });
  const bone = hu[12 * start + 11] & 255,
    nm = bones[bone] || '',
    ear = nm ? /^ear/.test(nm) : ears * 2 > m,
    head = ear || /^(head|jaw|eye)/.test(nm);
  L /= count;
  return { start, count, bone, c, r, len: L, width: W / count, vis, cum, ear, head, face: head && !ear && L < 0.008 };
}
export const dirs26 = DIRS;

export function makeThin(X) {
  const { P, spec } = X;
  if (!P?.clusters?.length || !(P.K >= 2) || !(P.nc > 0) || !(P.dirs?.length >= 6) || !X.params || !X.r) return null;
  const G = X.G || (P.head && P.pts && strands(P.head, P.pts, P.K, P.nc));
  if (!G || G.nc < P.nc) return null;
  const B = spec?.bones || [],
    D = P.dirs;
  const VW = [];
  for (let i = 0; i < 24; i++) {
    const el = i & 1 ? 0.45 : 0,
      a = (i / 24) * 2 * Math.PI,
      v = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)],
      W = [];
    D.forEach((d, j) => {
      const e = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
      if (e > 0.8) W.push([j, (e - 0.8) ** 2]);
    });
    VW.push(W);
  }
  const info = new Map(),
    list = [];
  for (const c of P.clusters) {
    if (c && c.count === 0) continue;
    if (
      !c ||
      !(c.count > 0) ||
      !(c.start >= 0) ||
      c.start + c.count > P.nc ||
      !(c.vis?.length >= D.length) ||
      !(c.c?.length >= 3) ||
      !(c.bone >= 0) ||
      !(c.r >= 0) ||
      !(c.len > 0) ||
      !(c.width > 0)
    )
      return null;
    let l = 0,
      n = 0,
      dx = 0,
      dy = 0,
      dz = 0;
    const step = Math.max(1, (c.count / 48) | 0);
    for (let s = c.start; s < c.start + c.count; s += step) {
      l += G.lum[s] / 255;
      dx += G.dir[3 * s];
      dy += G.dir[3 * s + 1];
      dz += G.dir[3 * s + 2];
      n++;
    }
    const seen = Float32Array.from(VW, (W) => {
      let a = 0,
        ws = 0;
      for (const [j, w] of W) {
        a += w * c.vis[j];
        ws += w;
      }
      return ws ? a / ws : 1;
    });
    const dl = Math.hypot(dx, dy, dz) || 1;
    const I = {
      c,
      reg: region(c, B[c.bone]?.name || ''),
      dark: 1 - ss(0.15, 0.45, l / n),
      dir: [dx / dl, dy / dl, dz / dl],
      seen,
      keep: 1,
    };
    info.set(c, I);
    list.push(I);
  }
  if (!list.length) return null;
  const ext =
    P.bounds?.hi && P.bounds.lo ? Math.hypot(P.bounds.hi[0] - P.bounds.lo[0], P.bounds.hi[1] - P.bounds.lo[1]) : NaN;
  const size = ext > 0 && ext < 100 ? Math.max(0.2, ext) : 1.2;
  let cull = NaN;
  const T = { X, info, list, size, host: 0, kept: 0, load: 0, ppm: 0, E: [], cur: null };
  T.measure = (f, m) => {
    if (!(f.viewProjNJ?.length >= 16) || !(f.projNJ?.length >= 6) || !(f.cam?.fovY > 0) || !f.cam.position)
      throw new Error('frame data changed');
    const prm = X.params,
      vp = f.viewProjNJ,
      pxm = X.r.height / (2 * Math.tan(f.cam.fovY / 2)),
      cu = prm.cull ?? 1;
    if (cu !== cull) {
      cull = cu;
      for (const I of list) {
        const lo = I.c.ear || I.c.face ? 0.5 : 0.2;
        let s = 0;
        for (const v of I.seen) s += cl(0.2 + cu * 1.6 * v, lo, 1);
        I.keep = s / I.seen.length;
      }
    }
    let tot = 0,
      pw = 0;
    for (const I of list) {
      const c = I.c,
        o = 16 * c.bone,
        p = c.c;
      const x = m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
        y = m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
        z = m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14];
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15],
        rad = c.r + 0.02;
      if (w < -rad) continue;
      const ex = rad * f.projNJ[0] * 1.3,
        ey = rad * f.projNJ[5] * 1.3;
      const v =
        ss(0, 2 * ex, w + ex - Math.abs(vp[0] * x + vp[4] * y + vp[8] * z + vp[12])) *
        ss(0, 2 * ey, w + ey - Math.abs(vp[1] * x + vp[5] * y + vp[9] * z + vp[13]));
      if (v <= 0) continue;
      const ppm = pxm / Math.max(w, 0.1),
        n = Math.max(0.02, share(c, ppm, prm) * I.keep) * c.count * v;
      tot += n;
      pw += n * ppm;
    }
    T.ppm = tot ? pw / tot : 0;
    return (T.load = Math.min(tot, prm.maxBudget ?? Infinity, X.cap ?? Infinity));
  };
  T.take = (sel, sc, f, m) => {
    T.cur = { again: null, on: false, px: 972 / Math.max(1, X.r.height) };
    T.E.length = 0;
    T.host = 0;
    T.measure(f, m);
    const cam = f.cam.position;
    for (const q of sel) {
      const I = info.get(q.c);
      if (!I) {
        if (q.c?.count) throw new Error('clusters changed after load');
        continue;
      }
      if (!(q.frac > 0) || !(q.lenPx >= 0)) throw new Error('strand selection changed');
      const c = q.c,
        o = 16 * c.bone,
        p = c.c,
        d = I.dir;
      const n = Math.min(c.count, Math.max(4, c.count * q.frac * sc));
      T.host += n;
      if (o + 15 >= m.length) throw new Error('bone matrices changed');
      const vx = cam[0] - (m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12]),
        vy = cam[1] - (m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13]),
        vz = cam[2] - (m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14]);
      const ax = m[o] * d[0] + m[o + 4] * d[1] + m[o + 8] * d[2],
        ay = m[o + 1] * d[0] + m[o + 5] * d[1] + m[o + 9] * d[2],
        az = m[o + 2] * d[0] + m[o + 6] * d[1] + m[o + 10] * d[2];
      const cs = (ax * vx + ay * vy + az * vz) / (Math.hypot(vx, vy, vz) * Math.hypot(ax, ay, az) || 1);
      T.E.push({ q, I, n, f0: q.frac, side: Math.sqrt(Math.max(0, 1 - cs * cs)), w: 1, g: 1 });
    }
    T.kept = T.host;
  };
  return T;
}

export function keepAt(D, k, Q) {
  const from = (Math.max(1, Q.from) * 1000) / (1 + 0.15 * Math.max(0, k - 1)),
    soft = 0.12 * from,
    x = D - from;
  const over = x <= -soft ? 0 : x >= soft ? x : (x + soft) ** 2 / (4 * soft);
  const cut = 1 - (1 - cl(Q.cut, 0, 0.98)) ** k,
    least = cl(Q.least, 0.3, 1) ** k;
  return Math.max(least, 1 - (cut * over) / Math.max(D, 1));
}

function weigh(T, Q) {
  const turn = cl(Q.turn),
    px = T.cur.px;
  for (const e of T.E) {
    const I = e.I,
      hd = I.reg >= HEAD;
    let len = e.q.lenPx * px * (1 + turn * (e.side - 1));
    if (hd) len = Math.max(len, Q.hold);
    let w = (Math.max(len, 3) / 16) ** Q.len * (hd ? 1 : 1 + (Q.dark - 1) * I.dark);
    w *= I.reg === FACE ? Q.face : I.reg === HEAD ? Q.head : I.reg === TAIL ? Q.tail : 1;
    e.w = T.amt / Math.max(w, 1e-3);
  }
}

export function allot(L, k, Q) {
  let D = 0,
    host = 0,
    want = 0;
  for (const T of L) {
    D += T.load;
    host += T.host;
  }
  const keep = keepAt(D, k, Q);
  for (const T of L) {
    T.amt = 1 + (cl(Q.near) - 1) * ss(950, 1400, T.ppm * T.size * T.cur.px);
    want += T.host * (1 - (1 - keep) * T.amt);
  }
  const on = keep < 0.998 && host > 0 && want < host;
  if (on) {
    const fl = cl(Q.floor / Math.max(1, k), 0.05, 0.85),
      goal = want / host;
    for (const T of L) weigh(T, Q);
    const g = (e, a) => {
      const v = 1 - a * e.w;
      return v > fl + 0.1 ? v : fl + 0.1 * Math.exp((v - fl - 0.1) / 0.1);
    };
    const sum = (a) => {
      let s = 0;
      for (const T of L) for (const e of T.E) s += e.n * g(e, a);
      return s / host;
    };
    let lo = 0,
      hi = 0.25;
    for (let i = 0; i < 10 && sum(hi) > goal; i++) {
      lo = hi;
      hi *= 2;
    }
    for (let i = 0; i < 14; i++) {
      const a = (lo + hi) / 2;
      if (sum(a) > goal) lo = a;
      else hi = a;
    }
    for (const T of L) for (const e of T.E) e.g = g(e, (lo + hi) / 2);
  }
  for (const T of L) {
    let kept = 0;
    for (const e of T.E) {
      const q = e.q;
      const nf = on ? Math.max(e.f0 * e.g, Math.min(e.f0, 0.02)) : e.f0;
      q.frac = nf > 0 && nf <= e.f0 ? nf : e.f0;
      kept += (e.n * q.frac) / e.f0;
    }
    T.kept = kept;
    T.cur.on = on;
  }
  return { load: Math.round(D), keep: host ? +(want / host).toFixed(3) : 1 };
}
