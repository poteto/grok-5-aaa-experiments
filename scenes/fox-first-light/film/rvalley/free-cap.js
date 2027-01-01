export const CAP = {
  groups: 320,
  area: 2.5,
  quads: 2000,
  hide: 2.8,
  soft: 1.2,
  front: -0.93,
  rise: 0.12,
  depth: 160,
  depthN: 24,
  most: 6,
  gain: 1,
  ones: 2,
  plan: 200,
  planGroups: 240,
  planArea: 2.0,
  ext: 16,
  extGroups: 80,
  extArea: 0.9,
  narrow: 0.36,
  fine: 7,
  fineFree: 9,
  cheap: 2.5,
  op: 0.7,
  pw: 0.5,
  band: 0.35,
  ease: 0.2,
  wide: 3,
  wideFree: 3,
  fill: 1.0,
  want: 0.8,
  need: 0.15,
  oneLoad: 2,
  frontMost: 0.65,
};

const sm = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};

export function prepare(X, height) {
  const n = X.count.length,
    G = {
      x: new Float32Array(n),
      z: new Float32Array(n),
      lo: new Float32Array(n),
      hi: new Float32Array(n),
      r: new Float32Array(n),
      solid: new Float32Array(n),
      rank: new Float32Array(n),
      height,
    };
  for (const B of X.bodies) {
    const k = B.i - X.n0,
      t = B.t,
      L = t.gv.list;
    let lo = 1e9,
      hi = -1e9,
      r = 0,
      area = 0,
      sx = 0,
      sz = 0;
    for (const e of L) {
      lo = Math.min(lo, e.y);
      hi = Math.max(hi, e.y + e.h);
      sx += e.x;
      sz += e.z;
      area += e.h * e.h * 0.6 * e.w * 0.45;
    }
    sx /= L.length;
    sz /= L.length;
    for (const e of L) r = Math.max(r, Math.hypot(e.x - sx, e.z - sz));
    r = Math.max(4, r + 3);
    G.x[k] = sx;
    G.z[k] = sz;
    G.lo[k] = lo;
    G.hi[k] = hi;
    G.r[k] = r;
    G.solid[k] = Math.min(2.5, (area / (2 * r * Math.max(6, hi - lo))) * 1.3);
    G.rank[k] = (((Math.sin(k * 12.9898) * 43758.5453) % 1) + 1) % 1;
  }
  wideOf(X, G);
  return G;
}

const NA = 128,
  NE = 64;
const occ = new Float32Array(NA * NE);

const HA = 24,
  HS = 40,
  HL = Math.log(4000 / 4) / (HS - 1),
  HD = Float32Array.from({ length: HS }, (_, s) => 4 * Math.exp(s * HL));
const HZ = { c: null, yaw: 0, half: 0, e: new Float32Array(HA * HS), m: new Float32Array(HA * HS) };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function horizon(H, cam, yaw, half) {
  if (
    HZ.c &&
    Math.hypot(cam[0] - HZ.c[0], cam[1] - HZ.c[1], cam[2] - HZ.c[2]) < 1.5 &&
    Math.abs(wrap(yaw - HZ.yaw)) + half <= HZ.half + 1e-6
  )
    return;
  HZ.c = [cam[0], cam[1], cam[2]];
  HZ.yaw = yaw;
  HZ.half = Math.min(1.6, half + 0.15);
  for (let a = 0; a < HA; a++) {
    const an = yaw - HZ.half + (2 * HZ.half * a) / (HA - 1),
      dx = Math.cos(an),
      dz = Math.sin(an);
    let m = -1e9;
    for (let s = 0; s < HS; s++) {
      const d = HD[s],
        e = (H(cam[0] + dx * d, cam[2] + dz * d) - cam[1]) / d;
      if (e > m) m = e;
      HZ.e[a * HS + s] = m;
    }
  }
  for (let a = 0; a < HA; a++)
    for (let s = 0; s < HS; s++) {
      const k = a * HS + s;
      HZ.m[k] = Math.min(HZ.e[k], HZ.e[Math.max(0, a - 1) * HS + s], HZ.e[Math.min(HA - 1, a + 1) * HS + s]);
    }
}
function hidAt(dx, dz, d) {
  const s = Math.min(HS - 1, Math.floor(Math.log(Math.max(4, d) / 4) / HL) - 1);
  if (s < 0) return -1e9;
  const a = Math.round(((wrap(Math.atan2(dz, dx) - HZ.yaw) + HZ.half) / (2 * HZ.half)) * (HA - 1));
  return a < 0 || a >= HA ? -1e9 : HZ.c[1] + HZ.m[a * HS + s] * d;
}

export function choose(list, X, G, cam, fwd, fov, asp, K = CAP) {
  let st;
  if (fov >= K.narrow) {
    const front = frontalWide(list, X, G, cam, K);
    st = front
      ? chooseFront(list, X, G, cam, fwd, fov, asp, K, K.wideFree, 0)
      : chooseWide(list, X, G, cam, fwd, fov, asp, K);
    glide(list, X, G, cam, K, false, 1);
    return st;
  }
  if (frontal(list, X, G, cam, K)) st = chooseFine(list, X, G, cam, fwd, fov, asp, K, K.fineFree, true);
  else st = chooseWide(list, X, G, cam, fwd, fov, asp, K);
  glide(list, X, G, cam, K);
  return st;
}

function frontal(list, X, G, cam, K) {
  let off = 0;
  for (const e of list) {
    const k = e.i - X.n0,
      dx = G.x[k] - cam[0],
      dz = G.z[k] - cam[2],
      l = Math.hypot(dx, dz) || 1;
    const back = (-dx * X.dir[k * 2] - dz * X.dir[k * 2 + 1]) / l;
    const rise = Math.abs((cam[1] - G.lo[k]) / l - (2 - G.lo[k]) / (Math.hypot(G.x[k], G.z[k]) || 1));
    if (back > -0.8 || rise > K.rise) off++;
  }
  return off <= list.length * 0.2;
}

function chooseWide(list, X, G, cam, fwd, fov, asp, K = CAP) {
  const fl = Math.hypot(fwd[0], fwd[2]) || 1,
    fx = fwd[0] / fl,
    fz = fwd[2] / fl;
  const halfA = Math.min(1.5, Math.atan(Math.tan(fov / 2) * asp) * 1.15 + 0.03);
  const pitch = Math.asin(Math.max(-1, Math.min(1, fwd[1]))),
    halfE = Math.min(1.5, (fov / 2) * 1.3 + 0.05);
  occ.fill(0);
  const trueA = Math.atan(Math.tan(fov / 2) * asp) + 0.02 + Math.abs(pitch) * 0.3,
    trueE = fov / 2 + 0.03 + trueA * trueA * Math.abs(pitch) * 0.5;
  if (G.height) horizon(G.height, cam, Math.atan2(fz, fx), halfA);
  list.sort((a, b) => a.d - b.d || a.i - b.i);
  let total = 0;
  for (const e of list) {
    const k = e.i - X.n0,
      dx = G.x[k] - cam[0],
      dz = G.z[k] - cam[2],
      l = Math.hypot(dx, dz) || 1;
    const al = dx * fx + dz * fz,
      ac = -dx * fz + dz * fx;
    const a = Math.atan2(ac, al),
      wa = Math.atan(G.r[k] / l);
    e.f0 = e.fade;
    const hid = G.height ? hidAt(dx, dz, l - G.r[k]) - 2 - l * 0.006 - X.reach[k] * 0.3 : -1e9;
    const lo = Math.max(G.lo[k], Math.min(hid, G.hi[k] - 1)),
      sunk = sm(G.hi[k] - 3, G.hi[k] + 3, hid);
    const e0 = Math.atan2(lo - cam[1], l),
      e1 = Math.atan2(G.hi[k] - cam[1], l);
    const ca = (v) => ((v + halfA) / (2 * halfA)) * NA,
      ce = (v) => ((v - pitch + halfE) / (2 * halfE)) * NE;
    const a0 = ca(a - wa),
      a1 = ca(a + wa),
      b0 = ce(e0),
      b1 = ce(e1);
    const i0 = Math.max(0, Math.floor(a0)),
      i1 = Math.min(NA - 1, Math.floor(a1)),
      j0 = Math.max(0, Math.floor(b0)),
      j1 = Math.min(NE - 1, Math.floor(b1));
    let vis = 1,
      open = 1;
    if (i1 >= i0 && j1 >= j0 && l > G.r[k] * 1.5 && sunk < 1) {
      let least = 1e9,
        sum = 0,
        cnt = 0;
      const si = Math.max(1, ((i1 - i0) / 6) | 0),
        sj = Math.max(1, ((j1 - j0) / 4) | 0);
      for (let j = j1; j >= j0; j -= sj)
        for (let i = i0; i <= i1; i += si) {
          const o = occ[j * NA + i];
          if (o < least) least = o;
          sum += Math.exp(-o);
          cnt++;
        }
      open = sum / cnt;
      const o2 = occ[j0 * NA + ((i0 + i1) >> 1)];
      if (o2 < least) least = o2;
      vis = 1 - sm(K.hide, K.hide + K.soft, least * K.gain);
      const fill = Math.min(1, (a1 - a0) / (i1 - i0 + 1)) * Math.min(1, (b1 - b0) / (j1 - j0 + 1));
      const add = G.solid[k] * fill * e.fade;
      const c0 = Math.max(i0, Math.ceil(ca(a - wa * 0.8))),
        c1 = Math.min(i1, Math.floor(ca(a + wa * 0.8)) - 1);
      const d1 = Math.min(j1, Math.floor(ce(e0 + (e1 - e0) * 0.7)) - 1),
        d0 = Math.max(j0, Math.ceil(b0));
      if (c1 >= c0 && d1 >= d0)
        for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) occ[j * NA + i] += G.solid[k] * e.fade;
      else if (a1 - a0 < 2 || b1 - b0 < 2)
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) occ[j * NA + i] += add;
    }
    e.vis = vis * (1 - sunk * Math.min(1, K.gain));
    const back = (-dx * X.dir[k * 2] - dz * X.dir[k * 2 + 1]) / l;
    const rise = Math.abs((cam[1] - G.lo[k]) / l - (2 - G.lo[k]) / (Math.hypot(G.x[k], G.z[k]) || 1));
    e.one = back > K.front || rise > K.rise;
    e.back = back;
    const cover =
      ((Math.max(0, Math.min(NA, a1) - Math.max(0, a0)) * Math.max(0, Math.min(NE, b1) - Math.max(0, b0))) /
        (NA * NE)) *
      1.5;
    const inA = Math.abs(a) - wa < trueA,
      inE = e1 > pitch - trueE && e0 < pitch + trueE;
    if (l > G.r[k] * 2 && !X.reach[k] && (!inA || !inE)) e.vis = 0;
    e.cost = e.one ? Math.max(0.25 / K.groups, cover / (K.area * K.ones)) : Math.max(1 / K.groups, cover / K.area);
    e.pri = (1.15 - open) * (0.8 + 0.4 * G.rank[k]) * (1 + e.d / 2500) * (e.bias || 1);
    if (vis > 0.02) total += e.cost;
  }
  let cut = Infinity;
  if (total > 1) {
    const S = list.filter((e) => e.vis > 0.02).sort((p, q) => p.pri - q.pri);
    let acc = 0;
    for (const e of S) {
      acc += e.cost;
      if (acc > 1) {
        cut = e.pri;
        break;
      }
    }
  }
  let want = 0;
  const ppm = 540 / Math.tan(fov / 2);
  for (const e of list) {
    e.fade *= e.vis * (cut < Infinity ? 1 - sm(cut * 0.85, cut * 1.05, e.pri) : 1);
    if (e.fade <= 0.02) {
      e.fade = 0;
      continue;
    }
    if (e.one) {
      e.px = (20 / e.d) * ppm;
      want += X.count[e.i - X.n0];
    }
  }
  const strideAt = (e, s) =>
    Math.max(1, Math.min(K.most, Math.floor(Math.max(1, (s * 60) / e.px) + G.rank[e.i - X.n0] * 0.999)));
  let s = 0.5;
  const count = (s) => {
    let c = 0;
    for (const e of list) if (e.fade > 0 && e.one) c += Math.ceil(X.count[e.i - X.n0] / strideAt(e, s));
    return c;
  };
  if (want > 0 && count(s) > K.quads) {
    let lo = 0.5,
      hi = 64;
    for (let it = 0; it < 12; it++) {
      const m = Math.sqrt(lo * hi);
      if (count(m) > K.quads) lo = m;
      else hi = m;
    }
    s = hi;
  }
  let quads = 0,
    groups = 0,
    ones = 0,
    dep = 0;
  for (const e of list) {
    e.code = 0;
    e.dep = false;
    if (e.fade <= 0) {
      if (e.one) {
        e.px = (20 / e.d) * ppm;
        const v = X.count[e.i - X.n0] + 256 * strideAt(e, s);
        e.code = e.back > 0 ? -v : v;
      }
      continue;
    }
    groups++;
    if (e.one) {
      const n = X.count[e.i - X.n0],
        st = strideAt(e, s),
        v = n + 256 * st;
      e.code = e.back > 0 ? -v : v;
      quads += Math.ceil(n / st);
      ones++;
    }
    if (e.d < K.depth && e.fade > 0.5 && dep < K.depthN) {
      e.dep = true;
      dep++;
    }
  }
  return { seen: list.length, groups, ones, quads };
}

export function offPath(all, cam) {
  let best = 1e9;
  for (let k = 0; k < all.length; k += 2) {
    const p = all[k].cam.position,
      d = Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]);
    if (d < best) best = d;
  }
  return best;
}

export function choosePlan(L, X, G, cam, fwd, fov, asp, seen, off, one, K = CAP) {
  if (off <= 1) {
    G.seenAt = -1;
    return null;
  }
  const own = [],
    ext = [];
  for (let k = 0; k < L.length; k++) {
    const p = L[k],
      i = p.i,
      q = i - X.n0;
    if (q < 0 || !X.count[q] || !seen(i)) continue;
    (p.main ? own : ext).push({
      i,
      d: Math.max(0.5, Math.hypot(G.x[q] - cam[0], G.lo[q] - cam[1], G.z[q] - cam[2])),
      fade: 1,
    });
  }
  if (fov < K.narrow) {
    const list = own.concat(ext);
    if (!list.length) return null;
    const w = sm(1, 5, off),
      st = chooseFine(list, X, G, cam, fwd, fov, asp, K, K.fine * (1 + 3 * (1 - w)), false),
      m = new Map();
    if (!st) {
      glide(list, X, G, cam, K, true);
      return null;
    }
    glide(list, X, G, cam, K);
    for (const e of list) m.set(e.i, e);
    m.st = st;
    return m;
  }
  const list = own.concat(ext);
  if (!list.length) return null;
  const w = sm(1, 5, off),
    st = chooseFront(list, X, G, cam, fwd, fov, asp, K, K.wide * (1 + 3 * (1 - w)), one ? 2 : 1),
    m = new Map();
  glide(list, X, G, cam, K, false, L);
  for (const e of list) m.set(e.i, e);
  m.st = st;
  return m;
}

const FW = 128,
  FH = 72,
  fcov = new Float32Array(FW * FH);

function fineOf(X, G) {
  if (G.fine) return G.fine;
  const F = (G.fine = []);
  for (const B of X.bodies) {
    const t = B.t,
      L = B.list,
      n = L.length,
      step = Math.max(1, Math.ceil(n / 24)),
      m = Math.ceil(n / step),
      a = new Float32Array(m * 5);
    for (let j = 0, k = 0; k < n; k += step, j += 5) {
      const e = L[k];
      a[j] = t.x + B.rx * e.lx;
      a[j + 1] = t.y + e.ly;
      a[j + 2] = t.z + B.rz * e.lx;
      a[j + 3] = e.h;
      a[j + 4] = e.w * 0.3 * e.h * Math.sqrt(step);
    }
    const bx = B.box;
    F[B.i - X.n0] = {
      a,
      x: t.x,
      y: t.y,
      z: t.z,
      rx: B.rx,
      rz: B.rz,
      bx,
      sh: B.sh,
      load: 0.5 + (n / (B.nbin || 1)) * 0.25,
    };
  }
  return F;
}

function fine(list, X, G, cam, fwd, fov, asp, K) {
  const F = fineOf(X, G);
  const fl = Math.hypot(fwd[0], fwd[2]) || 1,
    fx = fwd[0] / fl,
    fz = fwd[2] / fl,
    cp = fl,
    sp = fwd[1];
  const ty = Math.tan(fov / 2) * 1.08,
    tx = Math.tan(fov / 2) * asp * 1.08;
  const sx = FW / 2 / tx,
    sy = FH / 2 / ty;
  if (G.height) horizon(G.height, cam, Math.atan2(fz, fx), Math.min(1.5, Math.atan(tx) + 0.05));
  fcov.fill(0);
  list.sort((a, b) => a.d - b.d || a.i - b.i);
  let total = 0;
  const P = (x, y, z, o) => {
    const dx = x - cam[0],
      dy = y - cam[1],
      dz = z - cam[2],
      al = dx * fx + dz * fz,
      w = al * cp + dy * sp;
    if (w < 1) return 0;
    o[0] = FW / 2 + ((-dx * fz + dz * fx) / w) * sx;
    o[1] = FH / 2 + ((dy * cp - al * sp) / w) * sy;
    return w;
  };
  const o = [0, 0],
    q = [0, 0];
  for (const e of list) {
    const k = e.i - X.n0,
      C = F[k],
      A = C.a,
      bx = C.bx;
    const w0 = P(C.x + C.rx * bx[0], C.y + bx[2] + C.sh * bx[0], C.z + C.rz * bx[0], o),
      w1 = P(C.x + C.rx * bx[1], C.y + bx[3] + C.sh * bx[1], C.z + C.rz * bx[1], q);
    let area = 0;
    if (w0 && w1)
      area =
        (Math.max(0, Math.min(FW, Math.max(o[0], q[0])) - Math.max(0, Math.min(o[0], q[0]))) *
          Math.max(0, Math.min(FH, Math.max(o[1], q[1])) - Math.max(0, Math.min(o[1], q[1])))) /
        (FW * FH);
    e.cost = area * C.load + 0.002;
    total += e.cost;
    const dx = G.x[k] - cam[0],
      dz = G.z[k] - cam[2],
      l = Math.hypot(dx, dz) || 1;
    const hid = G.height ? hidAt(dx, dz, l - G.r[k]) - 3 - l * 0.008 : -1e9;
    let gain = 0,
      all = 0;
    for (let j = 0; j < A.length; j += 5) {
      const h = A[j + 3],
        w = P(A[j], A[j + 1], A[j + 2], o);
      if (!w) continue;
      const hp = (h / w) * sy,
        wp = Math.max(0.5, (A[j + 4] / w) * sx * 0.6);
      const i0 = Math.max(0, Math.floor(o[0] - wp)),
        i1 = Math.min(FW - 1, Math.floor(o[0] + wp));
      const bot = Math.max(0, hid - A[j + 1]) / h;
      if (bot >= 1) continue;
      const j0 = Math.max(0, Math.floor(o[1] + hp * Math.max(0.1, bot))),
        j1 = Math.min(FH - 1, Math.floor(o[1] + hp * 0.85));
      if (i1 < i0 || j1 < j0) continue;
      const wt = Math.min(1, (2 * wp) / (i1 - i0 + 1)) * Math.min(1, (hp * 0.75) / (j1 - j0 + 1));
      const si = Math.max(1, ((i1 - i0) / 5) | 0),
        sj = Math.max(1, ((j1 - j0) / 6) | 0),
        ws = wt * si * sj;
      for (let v = j0; v <= j1; v += sj)
        for (let u = i0; u <= i1; u += si) {
          const c = fcov[v * FW + u];
          gain += (1 - c) * ws;
          all += ws;
        }
      for (let v = j0; v <= j1; v++)
        for (let u = i0; u <= i1; u++) {
          const c = v * FW + u;
          fcov[c] += (1 - fcov[c]) * K.op * wt * e.fade;
        }
    }
    e.gain = gain / (FW * FH);
    e.all = all / (FW * FH);
    e.share = all > 0 ? gain / all : 0;
  }
  return total;
}

function chooseFine(list, X, G, cam, fwd, fov, asp, K, budget, free) {
  for (const e of list) {
    e.f0 = e.fade;
    e.code = 0;
    e.dep = false;
  }
  const total = fine(list, X, G, cam, fwd, fov, asp, K);
  if (!free && total < K.cheap) return null;
  let groups = 0,
    dep = 0,
    cut = 0;
  if (total > budget) {
    for (const e of list) e.val = (e.gain / Math.pow(e.cost, K.pw)) * (0.25 + e.share);
    const S = list.slice().sort((p, q) => q.val - p.val || p.i - q.i);
    let acc = 0;
    for (const e of S) {
      acc += e.cost;
      if (acc > budget) {
        cut = e.val;
        break;
      }
    }
  }
  for (const e of list) {
    if (total > budget) e.fade *= e.val <= 0 ? 0 : cut > 0 ? sm(cut * (1 - K.band), cut * (1 + K.band), e.val) : 1;
    if (e.fade <= 0.02) {
      e.fade = 0;
      continue;
    }
    groups++;
    if (e.d < K.depth && e.fade > 0.5 && dep < K.depthN) {
      e.dep = true;
      dep++;
    }
  }
  return { seen: list.length, groups, ones: 0, quads: 0 };
}

let tick = 0,
  busy = false;
let left = 0;
export const pending = () => (busy && left-- > 0 ? ++tick : tick);
function glide(list, X, G, cam, K, plain, src = 0) {
  const n = G.x.length,
    now = performance.now() / 1000;
  if (!G.cur) {
    G.cur = new Float32Array(n);
    G.at = new Int32Array(n);
    G.gen = 0;
    G.seenAt = -1;
  }
  const c = G.cam,
    jump = G.seenAt < 0 || !c || Math.hypot(cam[0] - c[0], cam[1] - c[1], cam[2] - c[2]) > 6;
  const step = jump || !(K.ease > 0) ? 1 : Math.min(0.34, Math.max(src ? 0.1 : 0.02, (now - G.seenAt) / K.ease));
  const gen = ++G.gen;
  G.cam = [cam[0], cam[1], cam[2]];
  G.seenAt = now;
  busy = false;
  left = 60;
  const swap = src && G.src && src !== G.src && !jump;
  G.src = src;
  for (const e of list) {
    const k = e.i - X.n0,
      f0 = plain ? 1 : e.f0,
      want = plain ? 1 : f0 > 0 ? e.fade / f0 : 0;
    let v = want;
    if (swap && G.at[k] !== gen - 1 && e.inside) {
      G.cur[k] = 0;
      G.at[k] = gen - 1;
    }
    if (!jump && G.at[k] === gen - 1) {
      v = G.cur[k];
      if (v < want) v = Math.min(want, v + step);
      else if (v > want) v = Math.max(want, v - step);
      if (v !== want) busy = true;
    }
    G.cur[k] = v;
    G.at[k] = gen;
    if (!plain) {
      e.fade = f0 * v;
      if (e.fade <= 0.02) e.fade = 0;
    }
  }
}

function wideOf(X, G) {
  if (G.wide) return G.wide;
  const W = (G.wide = []),
    F = fineOf(X, G);
  for (const B of X.bodies) {
    const k = B.i - X.n0,
      t = B.t,
      C = F[k],
      L = t.gv.behind?.length ? B.list.concat(t.gv.behind) : B.list;
    const n = L.length,
      step = Math.max(1, Math.ceil(n / 16)),
      a = new Float32Array(Math.ceil(n / step) * 5);
    let lo = 1e9,
      hi = -1e9,
      r = G.r[k];
    for (const e of L) {
      lo = Math.min(lo, e.y);
      hi = Math.max(hi, e.y + e.h);
      r = Math.max(r, Math.hypot(e.x - G.x[k], e.z - G.z[k]));
    }
    for (let j = 0, i = 0; i < n; i += step, j += 5) {
      const e = L[i],
        h = e.w0 ? e.w0[3] : e.h;
      a[j] = e.x;
      a[j + 1] = e.y;
      a[j + 2] = e.z;
      a[j + 3] = h;
      a[j + 4] = e.w * 0.3 * h * Math.sqrt(step);
    }
    W[k] = { a, lo, hi, r };
    C.w = W[k];
    const m = C.a.length / 5,
      st = m > 12 ? 2 : 1,
      b = new Float32Array(Math.ceil(m / st) * 5);
    for (let i = 0, j = 0; i < m; i += st, j += 5) {
      for (let c = 0; c < 4; c++) b[j + c] = C.a[i * 5 + c];
      b[j + 4] = C.a[i * 5 + 4] * Math.sqrt(st);
    }
    W[k].c = b;
  }
  return W;
}

const wkeep = new Float32Array(FW * FH);
let wbox = new Float32Array(1 << 16),
  wn = 0;

function chooseFront(list, X, G, cam, fwd, fov, asp, K, budget, mode) {
  const F = fineOf(X, G);
  wideOf(X, G);
  const fl = Math.hypot(fwd[0], fwd[2]) || 1,
    fx = fwd[0] / fl,
    fz = fwd[2] / fl,
    cp = fl,
    sp = fwd[1];
  const ty = Math.tan(fov / 2) * 1.08,
    tx = Math.tan(fov / 2) * asp * 1.08;
  const sx = FW / 2 / tx,
    sy = FH / 2 / ty,
    ppm = 540 / Math.tan(fov / 2);
  if (G.height) horizon(G.height, cam, Math.atan2(fz, fx), Math.min(1.5, Math.atan(tx) + 0.05));
  fcov.fill(0);
  wn = 0;
  list.sort((a, b) => a.d - b.d || a.i - b.i);
  const cx = cam[0],
    cy = cam[1],
    cz = cam[2];
  let total = 0;
  for (const e of list) {
    e.f0 = e.fade;
    e.code = 0;
    e.dep = false;
    e.b0 = wn;
    e.b1 = wn;
    e.gain = 0;
    e.share = 0;
    e.inside = false;
    const k = e.i - X.n0,
      C = F[k],
      W = C.w,
      bx = C.bx;
    const dx = G.x[k] - cx,
      dz = G.z[k] - cz,
      l = Math.hypot(dx, dz) || 1;
    const back = (-dx * X.dir[k * 2] - dz * X.dir[k * 2 + 1]) / l;
    const rise = mode === 0 ? Math.abs((cy - G.lo[k]) / l - (2 - G.lo[k]) / (Math.hypot(G.x[k], G.z[k]) || 1)) : 0;
    const one = mode === 0 ? back > K.front || rise > K.rise : mode === 2 && back > -0.8;
    e.one = one;
    let area = 0;
    if (one) {
      const dy = (W.lo + W.hi) / 2 - cy,
        al = dx * fx + dz * fz,
        w = al * cp + dy * sp;
      if (w > 1) {
        const px = FW / 2 + ((-dx * fz + dz * fx) / w) * sx,
          py = FH / 2 + ((dy * cp - al * sp) / w) * sy,
          hw = (W.r / w) * sx,
          hh = ((W.hi - W.lo) / 2 / w) * sy;
        area =
          (Math.max(0, Math.min(FW, px + hw) - Math.max(0, px - hw)) *
            Math.max(0, Math.min(FH, py + hh) - Math.max(0, py - hh))) /
          (FW * FH);
        e.inside = Math.abs(px - FW / 2) < FW * 0.42 && Math.abs(py - FH / 2) < FH * 0.42;
      }
      e.cost = area * K.oneLoad + 0.002;
      e.back = back;
    } else {
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9,
        ok = 0;
      for (let c = 0; c < 2; c++) {
        const lx = bx[c],
          ly = bx[2 + c] + C.sh * lx,
          ax = C.x + C.rx * lx - cx,
          ay = C.y + ly - cy,
          az = C.z + C.rz * lx - cz;
        const al = ax * fx + az * fz,
          w = al * cp + ay * sp;
        if (w < 1) break;
        const px = FW / 2 + ((-ax * fz + az * fx) / w) * sx,
          py = FH / 2 + ((ay * cp - al * sp) / w) * sy;
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
        ok++;
      }
      if (ok === 2) {
        area =
          (Math.max(0, Math.min(FW, x1) - Math.max(0, x0)) * Math.max(0, Math.min(FH, y1) - Math.max(0, y0))) /
          (FW * FH);
        const mx = (x0 + x1) / 2,
          my = (y0 + y1) / 2;
        e.inside = Math.abs(mx - FW / 2) < FW * 0.42 && Math.abs(my - FH / 2) < FH * 0.42;
      }
      e.cost = area * C.load + 0.002;
    }
    total += e.cost;
    if (area <= 0 && l > W.r * 2) continue;
    const A = one ? W.a : W.c;
    const hid = G.height ? hidAt(dx, dz, l - (one ? W.r : G.r[k])) - 3 - l * 0.008 : -1e9;
    const skip = area * FW * FH < 16 ? 10 : 5,
      grow = skip === 10 ? 1.41 : 1;
    let gain = 0,
      all = 0;
    for (let j = 0; j < A.length; j += skip) {
      const h = A[j + 3],
        ax = A[j] - cx,
        ay = A[j + 1] - cy,
        az = A[j + 2] - cz,
        al = ax * fx + az * fz,
        w = al * cp + ay * sp;
      if (w < 1) continue;
      const bot = (hid - A[j + 1]) / h;
      if (bot >= 1) continue;
      const ox = FW / 2 + ((-ax * fz + az * fx) / w) * sx,
        oy = FH / 2 + ((ay * cp - al * sp) / w) * sy;
      const hp = (h / w) * sy,
        wp = Math.max(0.5, ((A[j + 4] * grow) / w) * sx * 0.6);
      const i0 = Math.max(0, Math.floor(ox - wp)),
        i1 = Math.min(FW - 1, Math.floor(ox + wp));
      const j0 = Math.max(0, Math.floor(oy + hp * Math.max(0.1, bot))),
        j1 = Math.min(FH - 1, Math.floor(oy + hp * 0.85));
      if (i1 < i0 || j1 < j0) continue;
      const wt = Math.min(1, (2 * wp) / (i1 - i0 + 1)) * Math.min(1, (hp * 0.75) / (j1 - j0 + 1));
      const si = Math.max(1, ((i1 - i0) / 5) | 0),
        sj = Math.max(1, ((j1 - j0) / 6) | 0),
        ws = wt * si * sj;
      for (let v = j0; v <= j1; v += sj)
        for (let u = i0; u <= i1; u += si) {
          gain += (1 - fcov[v * FW + u]) * ws;
          all += ws;
        }
      const o = K.op * wt * e.fade;
      for (let v = j0; v <= j1; v++) {
        const r0 = v * FW;
        for (let u = i0; u <= i1; u++) fcov[r0 + u] += (1 - fcov[r0 + u]) * o;
      }
      if (wn + 5 > wbox.length) {
        const nb = new Float32Array(wbox.length * 2);
        nb.set(wbox);
        wbox = nb;
      }
      wbox[wn++] = i0;
      wbox[wn++] = i1;
      wbox[wn++] = j0;
      wbox[wn++] = j1;
      wbox[wn++] = o;
    }
    e.b1 = wn;
    e.gain = gain / (FW * FH);
    e.share = all > 0 ? gain / all : 0;
  }
  let cut = 0;
  const over = total > budget;
  if (over) {
    for (const e of list) e.val = (e.gain / Math.sqrt(e.cost)) * (0.25 + e.share);
    let lo = 0,
      hi = 0;
    for (const e of list) if (e.val > hi) hi = e.val;
    for (let it = 0; it < 18; it++) {
      const mid = (lo + hi) / 2;
      let acc = 0;
      for (let i = 0; i < list.length; i++) if (list[i].val > mid) acc += list[i].cost;
      if (acc > budget) lo = mid;
      else hi = mid;
    }
    cut = hi;
    for (const e of list) e.keep = e.val <= 0 ? 0 : cut > 0 ? sm(cut * (1 - K.band), cut * (1 + K.band), e.val) : 1;
    if (cut > 0 && K.fill > 0) {
      wkeep.fill(0);
      const lay = (e, s) => {
        for (let b = e.b0; b < e.b1; b += 5) {
          const o = wbox[b + 4] * s;
          for (let v = wbox[b + 2]; v <= wbox[b + 3]; v++)
            for (let u = wbox[b] + v * FW, u1 = wbox[b + 1] + v * FW; u <= u1; u++) wkeep[u] += (1 - wkeep[u]) * o;
        }
      };
      for (const e of list) if (e.keep > 0.05) lay(e, e.keep);
      let room = budget * K.fill;
      for (const e of list) {
        if (e.keep >= 0.95 || e.b1 === e.b0) continue;
        let need = 0,
          all = 0;
        for (let b = e.b0; b < e.b1; b += 5) {
          const o = wbox[b + 4];
          const dv = wbox[b + 3] - wbox[b + 2] > 6 ? 2 : 1,
            du = wbox[b + 1] - wbox[b] > 6 ? 2 : 1;
          for (let v = wbox[b + 2]; v <= wbox[b + 3]; v += dv)
            for (let u = wbox[b] + v * FW, u1 = wbox[b + 1] + v * FW; u <= u1; u += du) {
              const gap = fcov[u] * K.want - wkeep[u];
              if (gap > 0) need += Math.min(gap, o);
              all += o;
            }
        }
        const s = all > 0 ? sm(K.need * 0.6, K.need * 1.4, need / all) * sm(0, budget * 0.15, room) : 0;
        if (s > e.keep) {
          room -= e.cost * (s - e.keep);
          lay(e, s - e.keep);
          e.keep = s;
        }
      }
    }
  }
  let groups = 0,
    dep = 0,
    ones = 0,
    quads = 0;
  const strideAt = (e, s) => {
    const px = ((20 / e.d) * ppm) / s;
    return s === 1 ? (px > 90 ? 1 : px > 45 ? 2 : px > 25 ? 3 : 4) : Math.min(K.most, Math.max(1, Math.round(90 / px)));
  };
  const count = (s) => {
    let c = 0;
    for (const e of list) if (e.one && (!over || e.keep > 0.02)) c += Math.ceil(X.count[e.i - X.n0] / strideAt(e, s));
    return c;
  };
  let sc = 1;
  if (count(sc) > K.quads) {
    let lo = 1,
      hi = 64;
    for (let it = 0; it < 10; it++) {
      const m = Math.sqrt(lo * hi);
      if (count(m) > K.quads) lo = m;
      else hi = m;
    }
    sc = hi;
  }
  for (const e of list) {
    if (e.one) {
      const n = X.count[e.i - X.n0],
        st = strideAt(e, sc),
        v = n + 256 * st;
      e.code = e.back > 0 ? -v : v;
      e.q = Math.ceil(n / st);
    }
    if (over) e.fade *= e.keep;
    if (e.fade <= 0.02) {
      e.fade = 0;
      continue;
    }
    groups++;
    if (e.one) {
      ones++;
      quads += e.q;
    }
    if (e.d < K.depth && e.fade > 0.5 && dep < K.depthN) {
      e.dep = true;
      dep++;
    }
  }
  return { seen: list.length, groups, ones, quads };
}

function frontalWide(list, X, G, cam, K) {
  let off = 0;
  for (const e of list) {
    const k = e.i - X.n0,
      dx = G.x[k] - cam[0],
      dz = G.z[k] - cam[2],
      l = Math.hypot(dx, dz) || 1;
    const back = (-dx * X.dir[k * 2] - dz * X.dir[k * 2 + 1]) / l;
    const rise = Math.abs((cam[1] - G.lo[k]) / l - (2 - G.lo[k]) / (Math.hypot(G.x[k], G.z[k]) || 1));
    if (back > -0.8 || rise > K.rise) off++;
  }
  G.offShare = list.length ? off / list.length : 0;
  return off <= list.length * K.frontMost;
}
