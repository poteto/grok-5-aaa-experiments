const AMP = 0.25,
  CAP = 0.28,
  FLOOR = 0.004;
const FROND = 0,
  BROAD = 1,
  TWIG = 2,
  HANG = 3,
  STEM = 4,
  LOW = 5,
  SWAG = 6;
const KIND = ['frond', 'broad', 'twig', 'hang', 'stem', 'low', 'swag'];

const REACH = [0.13, 0.1, 0.08, 0.2, 0.12, 0.06, 0.07];

const SKIP = /^(phys-|crt-|sim-|hrlily-|hrbloom-perch|bloom-perch|drop-|mot-fig)/;

const DROP = [-3.03, -19.25];
const nearDrop = (x, z) => Math.hypot(x - DROP[0], z - DROP[1]) < 5;

const F_NONE = 0,
  F_FROND = 1,
  F_BROAD = 2,
  F_VINE = 3,
  F_TWIG = 4,
  F_STRAP = 5,
  F_HERB = 6;
const FAM = new Uint8Array(32);
for (const c of [1, 2, 8, 9, 10, 23]) FAM[c] = F_FROND;
for (const c of [3, 4, 5, 6, 7, 14, 17, 20]) FAM[c] = F_BROAD;
FAM[13] = F_VINE;
for (const c of [12, 15]) FAM[c] = F_TWIG;
for (const c of [11, 16, 18]) FAM[c] = F_STRAP;
for (const c of [19, 21]) FAM[c] = F_HERB;

const R_LEAF = 0,
  R_STEM = 1,
  R_CANE = 2,
  R_DEAD = 3;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
function hash(a, b) {
  let h = Math.imul(a ^ 0x85ebca6b, 0xcc9e2d51) ^ Math.imul(b + 0x165667b1, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

function alongOf(w) {
  const x = w * 16,
    f = x - Math.floor(x);
  return (f - 0.04) / 0.92;
}

function eligible(p, ctx) {
  const g = p && p.geometry;
  if (!g || !g.wind || !g.position || !g.index || g.index.length < 12) return false;
  if (SKIP.test(p.name || '')) return false;
  if (p.skin || g.skin || p.rig || p.far || p.dynamic || p.soft || p.bind || p.ownPipeline || p.vertexWgsl || p.flow)
    return false;
  if (p.mat !== 'leaf' && p.mat !== 'bark' && !(p.mat === 'hrBloom' && g.uv && g.extra && !p.instances)) return false;
  const m = p.material || ctx?.engine?.mats?.[p.mat];
  if (m && (m.vertexWgsl || m.ownPipeline)) return false;
  return g.wind.length >= (g.position.length / 3) * 4;
}

function union(I, par, i0, i1) {
  for (let i = i0; i < i1; i += 3) {
    let a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    let pa = par[a],
      pb = par[b],
      pc = par[c];
    if (pa < 0) {
      par[a] = pa = a;
    }
    if (pb < 0) {
      par[b] = pb = b;
    }
    if (pc < 0) {
      par[c] = pc = c;
    }
    while (pa !== a) {
      a = pa;
      pa = par[a] = par[pa];
    }
    while (pb !== b) {
      b = pb;
      pb = par[b] = par[pb];
    }
    if (a !== b) {
      if (a < b) par[b] = a;
      else {
        par[a] = b;
        a = b;
      }
    }
    while (pc !== c) {
      c = pc;
      pc = par[c] = par[pc];
    }
    if (a !== c) {
      if (a < c) par[c] = a;
      else par[a] = c;
    }
  }
}
function connect(I, nv) {
  const ni = I.length;
  const par = new Int32Array(nv).fill(-1);
  let lo0 = nv,
    hi0 = 0;
  for (let i0 = 0; i0 < ni; i0 += 30000) {
    union(I, par, i0, Math.min(ni, i0 + 30000));
  }
  for (let v = 0; v < nv; v++)
    if (par[v] >= 0) {
      lo0 = v;
      break;
    }
  for (let v = nv - 1; v >= 0; v--)
    if (par[v] >= 0) {
      hi0 = v;
      break;
    }
  let nc = 0,
    live = 0,
    mixed = false,
    prev = -1;
  let cnt = new Int32Array(Math.max(256, (ni / 24) | 0));
  for (let v = lo0; v <= hi0; v++) {
    const q = par[v];
    if (q < 0) continue;
    live++;
    let c;
    if (q === v) {
      if (nc === cnt.length) {
        const t = new Int32Array(nc * 2);
        t.set(cnt);
        cnt = t;
      }
      c = nc++;
    } else {
      c = par[q];
      if (c !== prev) mixed = true;
    }
    par[v] = c;
    prev = c;
    cnt[c]++;
  }
  const start = new Int32Array(nc + 1);
  for (let c = 0; c < nc; c++) start[c + 1] = start[c] + cnt[c];
  const verts = new Int32Array(live);
  if (mixed) {
    const fill = start.slice(0, nc);
    for (let v = lo0; v <= hi0; v++) {
      const c = par[v];
      if (c >= 0) verts[fill[c]++] = v;
    }
  } else {
    let j = 0;
    for (let v = lo0; v <= hi0; v++) if (par[v] >= 0) verts[j++] = v;
  }
  return { nc, live, start, verts };
}
function survey(R, P, W, E, start, verts, c0, c1, bark) {
  const { box, a0, a1, mx, mz, key, mode, cls, wc, role } = R;
  for (let c = c0; c < c1; c++) {
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9,
      lo = 9,
      hi = -9,
      X = 0,
      Z = 0,
      k = -1;
    for (let j = start[c], e = start[c + 1]; j < e; j++) {
      const v = verts[j],
        q = v * 3,
        o = v * 4,
        x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      const wx = W[o],
        wz = W[o + 2],
        ww = W[o + 3];
      if (wx > X) X = wx;
      if (wz > Z) Z = wz;
      if (wx > 0 || wz > 0) {
        if (ww < lo) lo = ww;
        if (ww > hi) hi = ww;
        if (k < 0) k = v;
      }
    }
    const b = c * 6;
    box[b] = x0;
    box[b + 1] = y0;
    box[b + 2] = z0;
    box[b + 3] = x1;
    box[b + 4] = y1;
    box[b + 5] = z1;
    const v0 = verts[start[c]],
      o0 = v0 * 4;
    key[c] = Math.round(W[(k < 0 ? v0 : k) * 4 + 1] * 4096);
    mx[c] = X;
    mz[c] = Z;
    if (k < 0) {
      const ww = W[o0 + 3],
        f = (ww * 16) % 1;
      if (ww > 0 && ww < 1 && Math.abs(f - 0.04) < 0.004) {
        a0[c] = a1[c] = 0;
        wc[c] = Math.floor(ww * 16);
      } else {
        a0[c] = a1[c] = -1;
        wc[c] = -1;
      }
    } else {
      a0[c] = Math.max(0, alongOf(lo));
      a1[c] = Math.max(0, alongOf(hi));
      wc[c] = Math.floor(W[k * 4 + 3] * 16);
    }
    if (bark) {
      role[c] = R_STEM;
      continue;
    }
    if (!E) continue;
    const m = Math.floor(E[o0] + 0.005),
      t = E[o0 + 3],
      sp = Math.floor(E[o0 + 2] / 32);
    mode[c] = m < 255 && m >= 0 ? m : 255;
    cls[c] = sp > 0 && sp < 32 ? sp : 0;
    if (m === 63) role[c] = R_STEM;
    else if (m === 64 || m === 65) role[c] = R_CANE;
    else if (m === 3 && t < 0.42 && Z < 0.05) role[c] = R_STEM;
    else if (m === 6) role[c] = t < 0.1 ? R_DEAD : R_STEM;
    else if (
      m === 0 &&
      t < 0.36 &&
      Z < 0.02 &&
      (sp === 6 || sp === 7 || sp === 4 || sp === 5 || sp === 17 || sp === 20)
    )
      role[c] = R_STEM;
  }
}
function pieces(p, id, only) {
  const g = p.geometry,
    P = g.position,
    W = g.wind,
    I = g.index,
    E = g.extra,
    nv = (P.length / 3) | 0,
    ni = I.length;
  let moving = false;
  for (let i = 0; i < ni; i += 3) {
    const o = I[i] * 4;
    if (W[o + 3] >= 2) return null;
    if (W[o] > 0 || W[o + 2] > 0) {
      moving = true;
      break;
    }
  }
  if (!moving) return null;
  let J = I;
  if (only) {
    J = new Uint32Array(ni);
    let m = 0;
    for (let i = 0; i < ni; i += 3)
      if (only.has(Math.round(W[I[i] * 4 + 1] * 4096))) {
        J[m++] = I[i];
        J[m++] = I[i + 1];
        J[m++] = I[i + 2];
      }
    if (!m) return null;
    J = J.subarray(0, m);
  }
  const { nc, live, start, verts } = connect(J, nv);
  const box = new Float32Array(nc * 6),
    a0 = new Float32Array(nc),
    a1 = new Float32Array(nc),
    mx = new Float32Array(nc),
    mz = new Float32Array(nc);
  const key = new Int32Array(nc),
    mode = new Uint8Array(nc),
    cls = new Uint8Array(nc),
    wc = new Int8Array(nc),
    role = new Uint8Array(nc);
  const bark = p.mat === 'bark';
  const R = { box, a0, a1, mx, mz, key, mode, cls, wc, role };
  for (let c = 0; c < nc; c += 2048) survey(R, P, W, E, start, verts, c, Math.min(nc, c + 2048), bark);
  let sc = 1,
    up = [0, 1, 0];
  const A = p.instances;
  if (A && A.length >= 16) {
    let s = 0,
      n = 0;
    for (let i = 0; i + 15 < A.length && n < 16; i += 16 * Math.max(1, (A.length / 256) | 0)) {
      s += Math.hypot(A[i], A[i + 4], A[i + 8]);
      n++;
    }
    sc = s / n || 1;
    const l = Math.hypot(A[4], A[5], A[6]) || 1;
    up = [A[4] / l, A[5] / l, A[6] / l];
  }
  return {
    id,
    p,
    g,
    P,
    W,
    E,
    U: g.uv,
    nv,
    nc,
    live,
    start,
    verts,
    box,
    a0,
    a1,
    mx,
    mz,
    key,
    mode,
    cls,
    wc,
    role,
    bark,
    sc,
    up,
    inst: !!A,
    limbs: [],
    vl: null,
    vs: null,
    touched: 0,
  };
}

const ext = (M, c) => {
  const b = c * 6,
    B = M.box,
    x = B[b + 3] - B[b],
    y = B[b + 4] - B[b + 1],
    z = B[b + 5] - B[b + 2];
  return Math.sqrt(x * x + y * y + z * z);
};

function spine(M, c, maxN = 12, rope = false) {
  const P = M.P,
    W = M.W,
    V = M.verts,
    s = M.start[c],
    n = M.start[c + 1] - s;
  const k = clamp(Math.floor(n / 4), 2, maxN);
  let pts = new Float32Array(k * 3),
    al = new Float32Array(k).fill(-1);
  for (let i = 0; i < k; i++) {
    const j0 = s + Math.floor((i * n) / k),
      j1 = s + Math.floor(((i + 1) * n) / k);
    let x = 0,
      y = 0,
      z = 0,
      a = 0,
      na = 0;
    for (let j = j0; j < j1; j++) {
      const v = V[j],
        q = v * 3,
        o = v * 4;
      x += P[q];
      y += P[q + 1];
      z += P[q + 2];
      if (W[o] > 0 || W[o + 2] > 0) {
        a += alongOf(W[o + 3]);
        na++;
      }
    }
    const m = j1 - j0;
    pts[i * 3] = x / m;
    pts[i * 3 + 1] = y / m;
    pts[i * 3 + 2] = z / m;
    if (na) al[i] = Math.max(0, a / na);
  }
  let len = 0,
    turn = 0;
  for (let i = 1; i < k; i++) {
    const dx = pts[i * 3] - pts[i * 3 - 3],
      dy = pts[i * 3 + 1] - pts[i * 3 - 2],
      dz = pts[i * 3 + 2] - pts[i * 3 - 1],
      d = Math.hypot(dx, dy, dz);
    len += d;
    if (i > 1) {
      const ex = pts[i * 3 - 3] - pts[i * 3 - 6],
        ey = pts[i * 3 - 2] - pts[i * 3 - 5],
        ez = pts[i * 3 - 1] - pts[i * 3 - 4];
      if (dx * ex + dy * ey + dz * ez < 0) turn++;
    }
  }
  const chord = Math.hypot(pts[k * 3 - 3] - pts[0], pts[k * 3 - 2] - pts[1], pts[k * 3 - 1] - pts[2]),
    diag = ext(M, c);
  let ordered = true;
  if (
    rope
      ? turn > 2 || len > 4 * diag
      : turn > 1 || (chord < 0.45 * diag && turn > 0) || len > 2.2 * diag + 1e-4 || chord < 0.3 * diag
  ) {
    ordered = false;
    const q0 = V[s] * 3;
    let far = q0,
      fd = -1;
    for (let j = s; j < s + n; j++) {
      const q = V[j] * 3,
        d = (P[q] - P[q0]) ** 2 + (P[q + 1] - P[q0 + 1]) ** 2 + (P[q + 2] - P[q0 + 2]) ** 2;
      if (d > fd) {
        fd = d;
        far = q;
      }
    }
    let near = q0;
    fd = -1;
    for (let j = s; j < s + n; j++) {
      const q = V[j] * 3,
        d = (P[q] - P[far]) ** 2 + (P[q + 1] - P[far + 1]) ** 2 + (P[q + 2] - P[far + 2]) ** 2;
      if (d > fd) {
        fd = d;
        near = q;
      }
    }
    const ax = P[far] - P[near],
      ay = P[far + 1] - P[near + 1],
      az = P[far + 2] - P[near + 2],
      L2 = fd || 1;
    const acc = new Float32Array(k * 6);
    for (let j = s; j < s + n; j++) {
      const v = V[j],
        q = v * 3,
        o = v * 4;
      const t = ((P[q] - P[near]) * ax + (P[q + 1] - P[near + 1]) * ay + (P[q + 2] - P[near + 2]) * az) / L2,
        i = clamp(Math.floor(t * k), 0, k - 1) * 6;
      acc[i] += P[q];
      acc[i + 1] += P[q + 1];
      acc[i + 2] += P[q + 2];
      acc[i + 3]++;
      if (W[o] > 0 || W[o + 2] > 0) {
        acc[i + 4] += alongOf(W[o + 3]);
        acc[i + 5]++;
      }
    }
    for (let i = 0; i < k; i++) {
      const b = i * 6,
        m = acc[b + 3];
      if (m) {
        pts[i * 3] = acc[b] / m;
        pts[i * 3 + 1] = acc[b + 1] / m;
        pts[i * 3 + 2] = acc[b + 2] / m;
      } else {
        const t = (i + 0.5) / k;
        pts[i * 3] = P[near] + ax * t;
        pts[i * 3 + 1] = P[near + 1] + ay * t;
        pts[i * 3 + 2] = P[near + 2] + az * t;
      }
      al[i] = acc[b + 5] ? Math.max(0, acc[b + 4] / acc[b + 5]) : -1;
    }
    len = 0;
    for (let i = 1; i < k; i++)
      len += Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
  }
  for (let a = 0; a < 3; a++) {
    const d0 = pts[a] - pts[3 + a],
      d1 = pts[k * 3 - 3 + a] - pts[k * 3 - 6 + a];
    pts[a] += d0 * 0.5;
    pts[k * 3 - 3 + a] += d1 * 0.5;
  }
  const S = {
    M,
    c,
    k,
    pts,
    al,
    arc: new Float32Array(k),
    len: 0,
    rad: 0,
    ordered,
    parent: null,
    at: 0,
    kids: 0,
    leaves: [],
    mapped: [],
    amax: -1,
    off: 0,
    limb: null,
    map: false,
    a0: M.a0[c],
    a1: M.a1[c],
    mx: M.mx[c],
    fixed: false,
    swag: false,
    cls16: M.wc[c],
    reach: 0,
    ext: diag,
  };
  let first = -1,
    last = -1;
  for (let i = 0; i < k; i++)
    if (al[i] >= 0) {
      if (first < 0) first = i;
      last = i;
    }
  if (first >= 0) {
    for (let i = 0; i < first; i++) al[i] = 0;
    for (let i = last + 1; i < k; i++) al[i] = al[last];
    for (let i = first + 1; i < last; i++) if (al[i] < 0) al[i] = al[i - 1];
    if (al[k - 1] < al[0] - 0.04) flip(S);
  }
  measure(S);
  if (S.map) fit(S);
  let r = 0,
    rn = 0;
  const st = Math.max(1, (n / 12) | 0);
  for (let j = s; j < s + n; j += st) {
    const q = V[j] * 3;
    r += project(S, P[q], P[q + 1], P[q + 2]);
    rn++;
  }
  S.rad = r / rn;
  return S;
}

function fit(S) {
  const M = S.M,
    P = M.P,
    W = M.W,
    V = M.verts,
    s = M.start[S.c],
    e = M.start[S.c + 1],
    k = S.k;
  const sa = new Float32Array(k),
    sn = new Float32Array(k),
    inv = (k - 1) / (S.len || 1);
  let lo = 9,
    hi = -9,
    tl = 0,
    th = 0;
  const st = Math.max(1, ((e - s) / 48) | 0);
  const one = (j) => {
    const v = V[j],
      o = v * 4,
      a = W[o] > 0 || W[o + 2] > 0 ? Math.max(0, alongOf(W[o + 3])) : 0;
    project(S, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    const i = Math.round(T * inv);
    sa[i] += a;
    sn[i]++;
    if (a < lo) {
      lo = a;
      tl = T;
    }
    if (a > hi) {
      hi = a;
      th = T;
    }
  };
  for (let j = s; j < e; j += st) one(j);
  for (let j = Math.max(s, e - 4); j < e; j++) one(j);
  const ma = new Float32Array(k + 2),
    mt = new Float32Array(k + 2);
  let m = 0;
  ma[m] = lo;
  mt[m++] = tl;
  for (let i = 1; i < k - 1; i++)
    if (sn[i]) {
      const a = sa[i] / sn[i],
        t = i / inv;
      if (a > ma[m - 1] + 1e-4 && a < hi && t > mt[m - 1] && t < th) {
        ma[m] = a;
        mt[m++] = t;
      }
    }
  if (th <= tl + 0.5 * S.len) {
    S.map = false;
    return;
  }
  ma[m] = hi;
  mt[m++] = th;
  S.ma = ma;
  S.mt = mt;
  S.mn = m;
}
function flip(S) {
  S.mn = 0;
  const { k, pts, al } = S;
  for (let i = 0, j = k - 1; i < j; i++, j--) {
    for (let a = 0; a < 3; a++) {
      const t = pts[i * 3 + a];
      pts[i * 3 + a] = pts[j * 3 + a];
      pts[j * 3 + a] = t;
    }
    const t = al[i];
    al[i] = al[j];
    al[j] = t;
  }
  S.flipped = !S.flipped;
  measure(S);
}
function measure(S) {
  const { k, pts, al, arc } = S;
  arc[0] = 0;
  for (let i = 1; i < k; i++)
    arc[i] =
      arc[i - 1] +
      Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
  S.len = arc[k - 1];
  let ok = al[0] >= 0 && al[k - 1] - al[0] > 0.08;
  if (ok)
    for (let i = 1; i < k; i++)
      if (al[i] < al[i - 1] - 0.02) {
        ok = false;
        break;
      }
  S.map = ok;
}
let T = 0;
function project(S, x, y, z) {
  const p = S.pts,
    k = S.k;
  let best = 1e18,
    bt = 0;
  let ax = p[0],
    ay = p[1],
    az = p[2];
  for (let i = 1; i < k; i++) {
    const bx = p[i * 3],
      by = p[i * 3 + 1],
      bz = p[i * 3 + 2],
      dx = bx - ax,
      dy = by - ay,
      dz = bz - az;
    const L2 = dx * dx + dy * dy + dz * dz;
    let t = L2 > 0 ? ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / L2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x,
      ey = ay + dy * t - y,
      ez = az + dz * t - z,
      d = ex * ex + ey * ey + ez * ez;
    if (d < best) {
      best = d;
      bt = S.arc[i - 1] + (S.arc[i] - S.arc[i - 1]) * t;
    }
    ax = bx;
    ay = by;
    az = bz;
  }
  T = bt;
  return Math.sqrt(best);
}

function arcAt(S, a) {
  if (S.mn) {
    const ma = S.ma,
      mt = S.mt,
      n = S.mn;
    if (a <= ma[0]) return mt[0];
    for (let i = 1; i < n; i++)
      if (a <= ma[i]) return mt[i - 1] + ((mt[i] - mt[i - 1]) * (a - ma[i - 1])) / (ma[i] - ma[i - 1]);
    return mt[n - 1] + ((a - ma[n - 1]) * (mt[n - 1] - mt[0])) / (ma[n - 1] - ma[0]);
  }
  const { k, al, arc } = S;
  if (a <= al[0]) return 0;
  for (let i = 1; i < k; i++)
    if (a <= al[i]) {
      const d = al[i] - al[i - 1];
      return d > 1e-6 ? arc[i - 1] + ((arc[i] - arc[i - 1]) * (a - al[i - 1])) / d : arc[i];
    }
  return S.len + ((a - al[k - 1]) * S.len) / (al[k - 1] - al[0]);
}
function alAt(S, t) {
  const { k, al, arc } = S;
  for (let i = 1; i < k; i++)
    if (t <= arc[i]) {
      const d = arc[i] - arc[i - 1];
      return al[i - 1] + (al[i] - al[i - 1]) * (d > 0 ? (t - arc[i - 1]) / d : 0);
    }
  return al[k - 1];
}
const height = (M, x, y, z) => x * M.up[0] + y * M.up[1] + z * M.up[2];
const drop = (S) => {
  const p = S.pts,
    e = S.k * 3 - 3;
  return height(S.M, p[0], p[1], p[2]) - height(S.M, p[e], p[e + 1], p[e + 2]);
};

function profile(L, s) {
  switch (L.kind) {
    case FROND:
      return Math.pow(s, 1.7);
    case BROAD: {
      const b = L.bend;
      if (s <= b) {
        const u = s / b;
        return 0.86 * u * u * (2 - u);
      }
      return 0.86 + (0.14 * (s - b)) / (1 - b);
    }
    case HANG:
      return Math.pow(s, 1.1);
    case SWAG:
      return Math.sin((s * Math.PI) / 2);
    case TWIG:
      return Math.pow(s, 1.5);
    case STEM:
      return Math.pow(s, 1.5);
    default:
      return s * s;
  }
}
function limb(G, kind, len, o = {}) {
  const i = G.limbs.length,
    sc = G.sc,
    Lm = Math.max(0.03, len * sc);
  const h = hash(G.salt, i * 7 + 1),
    u = ((h >>> 8) & 1023) / 1023;
  const vary = 0.75 + 0.5 * (i & 1 ? 0.5 + 0.5 * u : 0.5 * u);
  let own = ((o.reach ?? REACH[kind]) * Lm * vary) / AMP;
  const cap = (CAP / AMP) * (0.86 + 0.14 * u);
  if (own > cap) own = cap;
  const base = o.base || 0;
  if (base + own > 1.16) own = Math.max(0.02, 1.16 - base);
  const q = clamp(Math.round(10 * Math.log2(Lm / 0.1)), 0, 63);
  const carry = base > 0 ? clamp(Math.round((15 * base) / (base + own)), 1, 15) : 0;
  const seed = (h + i * 97) & 255;
  const L = {
    i,
    kind,
    len: Math.max(len, 1e-4),
    Lm,
    own,
    base,
    bend: o.bend || 0.5,
    code: 2 + (seed | (kind << 8) | (q << 11) | (carry << 17)),
    swag: kind === SWAG,
    tab: null,
    n: 0,
  };
  L.give = (o.reach ?? REACH[kind]) / REACH[kind];
  L.pivot = null;
  L.tip = null;
  L.spine = null;
  L.parent = null;
  L.parentS = 0;
  G.limbs.push(L);
  return L;
}
function ride(L, P, s) {
  L.parent = P;
  L.parentS = s;
  if (L.par === undefined) {
    L.par = P;
    L.at = s;
  }
}
function travel(L, s) {
  return Math.min(1.2, Math.max(FLOOR, L.base + L.own * profile(L, s)));
}

function prep(M) {
  if (!M.vl) {
    M.vl = new Int32Array(M.nv).fill(-1);
    M.vs = new Float32Array(M.nv);
  }
}
function slot(M, L) {
  if (L.mesh !== M) {
    L.mesh = M;
    L.slot = M.limbs.length;
    M.limbs.push(L);
  }
  return L.slot;
}

function apart(G) {
  const out = [],
    l = G.list;
  for (let i = 0; i < l.length; i += 2) {
    const M = l[i],
      c = l[i + 1],
      b = c * 6,
      B = M.box;
    let H;
    const x0 = B[b],
      z0 = B[b + 2],
      x1 = B[b + 3] + 1,
      z1 = B[b + 5] + 1;
    for (let k = 0; k < out.length; k++) {
      const O = out[k];
      if (x0 < O.hi[0] + 1 && O.lo[0] < x1 && z0 < O.hi[2] + 1 && O.lo[2] < z1) {
        H = O;
        break;
      }
    }
    if (!H)
      out.push(
        (H = {
          ...G,
          list: [],
          limbs: [],
          lo: [1e9, 1e9, 1e9],
          hi: [-1e9, -1e9, -1e9],
          cls: 0,
          wc: -1,
          mx: 0,
          n: 0,
          salt: hash(G.key, M.id * 131 + c),
        }),
      );
    H.list.push(M, c);
    H.n += M.start[c + 1] - M.start[c];
    for (let a = 0; a < 3; a++) {
      H.lo[a] = Math.min(H.lo[a], B[b + a]);
      H.hi[a] = Math.max(H.hi[a], B[b + 3 + a]);
    }
    if (!H.cls && M.cls[c]) H.cls = M.cls[c];
    if (H.wc < 0 && M.wc[c] >= 0) H.wc = M.wc[c];
    if (M.mx[c] > H.mx) H.mx = M.mx[c];
  }
  return out;
}
function groups(meshes) {
  const out = [],
    byKey = new Map();
  for (const M of meshes) {
    const local = new Map();
    let last = -1,
      G = null;
    for (let c = 0; c < M.nc; c++) {
      const k = M.key[c];
      if (k !== last || !G) {
        last = k;
        G = local.get(k);
        if (!G) {
          G = {
            key: k,
            list: [],
            lo: [1e9, 1e9, 1e9],
            hi: [-1e9, -1e9, -1e9],
            cls: 0,
            wc: -1,
            mx: 0,
            sc: M.sc,
            inst: M.inst,
            limbs: [],
            salt: hash(k, M.id * 131 + c),
            bark: M.bark,
            leaf: !M.bark,
            n: 0,
            name: M.p.name || '',
          };
          local.set(k, G);
        }
      }
      G.list.push(M, c);
      G.n += M.start[c + 1] - M.start[c];
      const b = c * 6,
        B = M.box,
        lo = G.lo,
        hi = G.hi;
      if (B[b] < lo[0]) lo[0] = B[b];
      if (B[b + 1] < lo[1]) lo[1] = B[b + 1];
      if (B[b + 2] < lo[2]) lo[2] = B[b + 2];
      if (B[b + 3] > hi[0]) hi[0] = B[b + 3];
      if (B[b + 4] > hi[1]) hi[1] = B[b + 4];
      if (B[b + 5] > hi[2]) hi[2] = B[b + 5];
      if (!G.cls && M.cls[c]) G.cls = M.cls[c];
      if (G.wc < 0 && M.wc[c] >= 0) G.wc = M.wc[c];
      if (M.mx[c] > G.mx) G.mx = M.mx[c];
    }
    for (const G of [...local.values()].flatMap((G) =>
      !M.inst && !M.bark && G.cls !== 13 && M.p.mat === 'leaf' && Math.max(G.hi[0] - G.lo[0], G.hi[2] - G.lo[2]) > 8
        ? apart(G)
        : [G],
    )) {
      if (M.inst) {
        out.push(G);
        continue;
      }
      let arr = byKey.get(G.key);
      if (!arr) byKey.set(G.key, (arr = []));
      arr.push(G);
    }
  }
  const near = (A, B, m) =>
    A.lo[0] < B.hi[0] + m &&
    B.lo[0] < A.hi[0] + m &&
    A.lo[1] < B.hi[1] + m &&
    B.lo[1] < A.hi[1] + m &&
    A.lo[2] < B.hi[2] + m &&
    B.lo[2] < A.hi[2] + m;
  for (const arr of byKey.values()) {
    if (arr.length > 1) {
      for (const B of arr) {
        if (!B.bark || B.leaf) continue;
        for (const A of arr)
          if (A.leaf && !A.bark && near(A, B, 0.3) && A.cls === 13) {
            A.list = B.list.concat(A.list);
            A.bark = true;
            A.n += B.n;
            A.mx = Math.max(A.mx, B.mx);
            if (A.wc < 0) A.wc = B.wc;
            for (let a = 0; a < 3; a++) {
              A.lo[a] = Math.min(A.lo[a], B.lo[a]);
              A.hi[a] = Math.max(A.hi[a], B.hi[a]);
            }
            B.gone = true;
            break;
          }
      }
    }
    for (const G of arr) if (!G.gone) out.push(G);
  }
  return out;
}

class Grid {
  constructor(cell) {
    this.cell = cell;
    this.inv = 1 / cell;
    this.m = new Map();
  }
  k(x, y, z) {
    return ((x + 512) & 1023) | (((y + 512) & 1023) << 10) | (((z + 512) & 1023) << 20);
  }
  add(S) {
    const { k, pts } = S,
      step = this.cell * 0.5;
    for (let i = 1; i < k; i++) {
      const ax = pts[i * 3 - 3],
        ay = pts[i * 3 - 2],
        az = pts[i * 3 - 1],
        dx = pts[i * 3] - ax,
        dy = pts[i * 3 + 1] - ay,
        dz = pts[i * 3 + 2] - az;
      const n = Math.min(64, Math.ceil((S.arc[i] - S.arc[i - 1]) / step) || 1);
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const t = j / n,
          key = this.k(
            Math.floor((ax + dx * t) * this.inv),
            Math.floor((ay + dy * t) * this.inv),
            Math.floor((az + dz * t) * this.inv),
          );
        let a = this.m.get(key);
        if (!a) this.m.set(key, (a = []));
        if (a[a.length - 1] !== S && !a.includes(S)) a.push(S);
      }
    }
  }
  each(x, y, z, f) {
    const cx = Math.floor(x * this.inv),
      cy = Math.floor(y * this.inv),
      cz = Math.floor(z * this.inv),
      st = ++this.stamp;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let l = -1; l <= 1; l++) {
          const a = this.m.get(this.k(cx + i, cy + j, cz + l));
          if (!a) continue;
          for (let q = 0; q < a.length; q++) {
            const S = a[q];
            if (S.st !== st) {
              S.st = st;
              f(S);
            }
          }
        }
  }
}
Grid.prototype.stamp = 0;

const A = { d: 0, t: 0, x: 0, y: 0, z: 0, far: 0 };
function attach(S, M, c) {
  const P = M.P,
    V = M.verts,
    s = M.start[c],
    e = M.start[c + 1],
    st = Math.max(1, ((e - s) / 10) | 0);
  let best = 1e9,
    bt = 0,
    bq = V[s] * 3;
  for (let j = s; j < e; j += st) {
    const q = V[j] * 3,
      d = project(S, P[q], P[q + 1], P[q + 2]);
    if (d < best) {
      best = d;
      bt = T;
      bq = q;
    }
  }
  A.d = best;
  A.t = bt;
  A.x = P[bq];
  A.y = P[bq + 1];
  A.z = P[bq + 2];
  return A;
}
function hang(S, M, c, how, t, x, y, z, gain) {
  S.leaves.push({ M, c, how, t, x, y, z, gain });
}
function farFrom(M, c, x, y, z) {
  const P = M.P,
    V = M.verts;
  let f = 0;
  for (let j = M.start[c], e = M.start[c + 1]; j < e; j++) {
    const q = V[j] * 3,
      dx = P[q] - x,
      dy = P[q + 1] - y,
      dz = P[q + 2] - z,
      d = dx * dx + dy * dy + dz * dz;
    if (d > f) f = d;
  }
  return Math.sqrt(f);
}

function addLeaf(S, M, c, gain, useMap) {
  const a0 = M.a0[c],
    a1 = M.a1[c];
  if (useMap && S.map && M === S.M && a0 >= 0 && a0 >= S.a0 - 0.12 && a0 <= S.a1 + 0.15) {
    S.mapped.push(c);
    if (a1 > S.amax) {
      S.amax = a1;
      const r = Math.min(arcAt(S, a1), S.len * 1.35);
      if (r > S.reach) S.reach = r;
    }
    return;
  }
  const r = Math.min(A.t + gain * farFrom(M, c, A.x, A.y, A.z), S.len * 1.35 + 0.02 / M.sc);
  hang(S, M, c, 1, A.t, A.x, A.y, A.z, gain);
  if (r > S.reach) S.reach = r;
}

function put(M, v, sl, s) {
  M.vl[v] = sl;
  M.vs[v] = s < 0 ? 0 : s > 1 ? 1 : s;
}

function emit(S) {
  const L = S.limb;
  if (!L) return;
  if (!S.off && !L.spine) {
    L.spine = S;
    const p = S.pts,
      e = S.k * 3 - 3;
    L.pivot = [p[0], p[1], p[2]];
    L.tip = [p[e], p[e + 1], p[e + 2]];
    if (!L.S) L.S = S;
  }
  const M = S.M,
    P = M.P,
    W = M.W,
    V = M.verts,
    inv = 1 / L.len,
    off = S.off,
    lim = S.len * 1.35 + 0.02 / M.sc;
  prep(M);
  let sl = slot(M, L);
  const f = L.swag ? (t) => 1 - Math.abs(2 * clamp((off + t) * inv, 0, 1) - 1) : (t) => (off + t) * inv;
  const useMap = S.map && S.useMap;
  for (let j = M.start[S.c], e = M.start[S.c + 1]; j < e; j++) {
    const v = V[j],
      o = v * 4;
    let t;
    if (useMap) t = W[o] > 0 || W[o + 2] > 0 ? arcAt(S, alongOf(W[o + 3])) : 0;
    else {
      project(S, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      t = T;
    }
    put(M, v, sl, f(t));
  }
  M.touched += M.start[S.c + 1] - M.start[S.c];
  if (S.mapped.length) {
    const lut = new Float32Array(257),
      vl = M.vl,
      vs = M.vs;
    for (let i = 0; i <= 256; i++) lut[i] = clamp(f(Math.min(arcAt(S, i / 240), lim)), 0, 1);
    const base = S.cls16;
    for (let q = 0; q < S.mapped.length; q++) {
      const c = S.mapped[q],
        s0 = M.start[c],
        e0 = M.start[c + 1];
      M.touched += e0 - s0;
      for (let j = s0; j < e0; j++) {
        const v = V[j],
          o = v * 4;
        const a = W[o] > 0 || W[o + 2] > 0 ? (W[o + 3] * 16 - base - 0.04) * (240 / 0.92) : M.a0[c] * 240;
        vl[v] = sl;
        vs[v] = lut[a <= 0 ? 0 : a >= 256 ? 256 : (a + 0.5) | 0];
      }
    }
  }
  for (const q of S.leaves) {
    const N = q.M;
    prep(N);
    sl = slot(N, L);
    const P2 = N.P,
      W2 = N.W,
      V2 = N.verts,
      s0 = N.start[q.c],
      e0 = N.start[q.c + 1];
    N.touched += e0 - s0;
    if (q.how === 0) {
      let la = -9,
        ls = 0;
      for (let j = s0; j < e0; j++) {
        const v = V2[j],
          o = v * 4,
          a = W2[o] > 0 || W2[o + 2] > 0 ? W2[o + 3] : -1;
        if (a !== la) {
          la = a;
          ls = f(a < 0 ? arcAt(S, N.a0[q.c]) : Math.min(arcAt(S, alongOf(a)), lim));
        }
        put(N, v, sl, ls);
      }
    } else if (q.how === 1) {
      for (let j = s0; j < e0; j++) {
        const v = V2[j],
          b = v * 3,
          dx = P2[b] - q.x,
          dy = P2[b + 1] - q.y,
          dz = P2[b + 2] - q.z;
        const t = q.t + q.gain * Math.sqrt(dx * dx + dy * dy + dz * dz);
        put(N, v, sl, f(t < lim ? t : lim));
      }
    } else {
      for (let j = s0; j < e0; j++) {
        const v = V2[j],
          b = v * 3,
          dx = P2[b] - q.x,
          dy = P2[b + 1] - q.y,
          dz = P2[b + 2] - q.z;
        put(N, v, sl, f(q.t + q.gain * Math.sqrt(dx * dx + dy * dy + dz * dz)));
      }
    }
  }
}
function emitAll(M, c, L, s) {
  prep(M);
  const sl = slot(M, L);
  for (let j = M.start[c], e = M.start[c + 1]; j < e; j++) put(M, M.verts[j], sl, s);
  M.touched += M.start[c + 1] - M.start[c];
}
function emitRadial(M, c, L, x, y, z, t0, gain) {
  if (!t0 && !L.pivot) {
    L.pivot = [x, y, z];
    if (!L.root) L.root = [x, y, z];
  }
  prep(M);
  const sl = slot(M, L),
    P = M.P,
    inv = 1 / L.len;
  for (let j = M.start[c], e = M.start[c + 1]; j < e; j++) {
    const v = M.verts[j],
      b = v * 3;
    put(M, v, sl, (t0 + gain * Math.hypot(P[b] - x, P[b + 1] - y, P[b + 2] - z)) * inv);
  }
  M.touched += M.start[c + 1] - M.start[c];
}

const centre = (M, c, o) => {
  const b = c * 6,
    B = M.box;
  o[0] = (B[b] + B[b + 3]) / 2;
  o[1] = (B[b + 1] + B[b + 4]) / 2;
  o[2] = (B[b + 2] + B[b + 5]) / 2;
  return o;
};
const C3 = [0, 0, 0];
const tipD = (S, x, y, z) => {
  const e = S.k * 3 - 3;
  return Math.hypot(S.pts[e] - x, S.pts[e + 1] - y, S.pts[e + 2] - z);
};

function bladeBase(M, c, root) {
  const P = M.P,
    W = M.W,
    U = M.U,
    V = M.verts,
    s = M.start[c],
    e = M.start[c + 1];
  let best = 1e18,
    bq = V[s] * 3;
  const useA = M.a1[c] - M.a0[c] > 0.08;
  let useU = false;
  if (!useA && U && !M.bark) {
    let lo = 9,
      hi = -9;
    for (let j = s; j < e; j++) {
      const u = U[V[j] * 2 + 1];
      if (u < lo) lo = u;
      if (u > hi) hi = u;
    }
    useU = lo >= -0.01 && hi <= 1.01 && hi - lo > 0.5;
  }
  for (let j = s; j < e; j++) {
    const v = V[j],
      q = v * 3,
      o = v * 4;
    const d = Math.hypot(P[q] - root[0], P[q + 1] - root[1], P[q + 2] - root[2]);
    let sc = d;
    if (useA) sc = (W[o] > 0 || W[o + 2] > 0 ? alongOf(W[o + 3]) : 0) * 100 + d;
    else if (useU) sc = U[v * 2 + 1] * 100 + d;
    if (sc < best) {
      best = sc;
      bq = q;
    }
  }
  return [P[bq], P[bq + 1], P[bq + 2]];
}
function rootOf(G) {
  let x = 0,
    y = 0,
    z = 0,
    n = 0,
    amin = 9;
  const l = G.list;
  for (let i = 0; i < l.length; i += 2) {
    const a = l[i].a0[l[i + 1]];
    if (a >= 0 && a < amin) amin = a;
  }
  for (let i = 0; i < l.length; i += 2) {
    const M = l[i],
      c = l[i + 1],
      a = M.a0[c];
    if (a >= 0 && a <= amin + 0.06 && M.a1[c] - a > 0.08) {
      let best = 9,
        bq = 0;
      for (let j = M.start[c]; j < M.start[c + 1]; j++) {
        const v = M.verts[j],
          o = v * 4,
          w = M.W[o] > 0 || M.W[o + 2] > 0 ? alongOf(M.W[o + 3]) : 0;
        if (w < best) {
          best = w;
          bq = v * 3;
        }
      }
      x += M.P[bq];
      y += M.P[bq + 1];
      z += M.P[bq + 2];
      n++;
      if (n > 24) break;
    }
  }
  if (n) return [x / n, y / n, z / n];
  if (G.inst) return [0, 0, 0];
  return [(G.lo[0] + G.hi[0]) / 2, G.lo[1], (G.lo[2] + G.hi[2]) / 2];
}

function isSpineLike(M, c, next) {
  return M.a1[c] - M.a0[c] > 0.45 && M.start[c + 1] - M.start[c] >= 6 && next;
}

function fronds(G, single) {
  const l = G.list,
    n = l.length / 2,
    sc = G.sc,
    u = 1 / sc;
  let maxE = 0,
    nStem = 0,
    live = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] === R_STEM) {
      nStem++;
      const e = ext(M, c);
      if (e > maxE) maxE = e;
      if (M.mx[c] >= 0.02) live++;
    }
  }
  if (nStem && !live && !single && n < 400 && G.mx >= 0.03) return straps(G, FROND, undefined, false, true);
  const minE = Math.max(0.06 * u, Math.min(0.3 * maxE, 0.25 * u));
  const spines = [];
  let cur = null,
    orphans = [],
    got = 0,
    total = 0;
  const grid = n > 400 || nStem > 30 ? new Grid(Math.max(0.12 * u, maxE * 0.35)) : null;
  const find = (x, y, z, f) => {
    if (grid) grid.each(x, y, z, f);
    else for (const S of spines) f(S);
  };
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      r = M.role[c],
      nv = M.start[c + 1] - M.start[c];
    if (r === R_CANE || r === R_DEAD) continue;
    total += nv;
    const e = ext(M, c);
    let stem = r === R_STEM && e >= minE;
    if (
      !stem &&
      !nStem &&
      r === R_LEAF &&
      i + 3 < n &&
      isSpineLike(M, c, true) &&
      ext(l[i * 2 + 2], l[i * 2 + 3]) < 0.6 * e &&
      (!cur || cur.leaves.length + cur.mapped.length > 3)
    )
      stem = true;
    if (stem) {
      if (
        cur &&
        cur.M === M &&
        (single ||
          (M.a1[c] - M.a0[c] < 0.12 && cur.map && e < 0.7 * cur.len) ||
          (e < 0.45 * cur.len && cur.map && M.a0[c] > cur.al[0] + 0.1))
      ) {
        attach(cur, M, c);
        if (single || A.d < 0.5 * cur.len + 0.03 * u) {
          addLeaf(cur, M, c, 0.5, true);
          got += nv;
          continue;
        }
      }
      const S = spine(M, c, 12);
      if (!S.map && S.a1 - S.a0 < 0.08 && !S.flipped && drop(S) > 0.5 * S.len && !single) flip(S);
      S.reach = S.len;
      S.useMap = S.map;
      S.idx = spines.length;
      {
        const b = c * 6,
          m = 0.4 * S.len + 0.03 * u,
          B = M.box;
        S.bb = [B[b] - m, B[b + 1] - m, B[b + 2] - m, B[b + 3] + m, B[b + 4] + m, B[b + 5] + m];
        S.lo = S.a0 - 0.12;
        S.hi = S.a1 + 0.15;
      }
      let par = null,
        pd = 1e9,
        pt = 0;
      if (!single)
        find(S.pts[0], S.pts[1], S.pts[2], (Q) => {
          const d = project(Q, S.pts[0], S.pts[1], S.pts[2]);
          if (d < 0.03 * u + Q.rad * 1.5 + 0.03 * Q.len && d < pd && T > 0.15 * Q.len && S.len < 0.8 * Q.len) {
            pd = d;
            par = Q;
            pt = T;
          }
        });
      if (par) {
        S.parent = par;
        S.at = pt;
        S.root = par.root;
        par.kids++;
        S.off = par.off + pt;
      } else S.root = S;
      spines.push(S);
      if (grid) grid.add(S);
      if (!par || !cur || cur.root !== S.root) cur = S;
      got += nv;
      continue;
    }
    if (cur && cur.M === M) {
      const b = c * 6,
        B = M.box,
        K = cur.bb,
        a0 = M.a0[c];
      if (
        single ||
        (B[b + 3] > K[0] && B[b] < K[3] && B[b + 4] > K[1] && B[b + 1] < K[4] && B[b + 5] > K[2] && B[b + 2] < K[5])
      ) {
        if (cur.map && a0 >= 0 && a0 >= cur.lo && a0 <= cur.hi) {
          cur.mapped.push(c);
          const a1 = M.a1[c];
          if (a1 > cur.amax) {
            cur.amax = a1;
            const r = Math.min(arcAt(cur, a1), cur.len * 1.35);
            if (r > cur.reach) cur.reach = r;
          }
        } else {
          attach(cur, M, c);
          addLeaf(cur, M, c, 0.45, true);
        }
        got += nv;
        continue;
      }
    }
    orphans.push(i);
  }
  if (!spines.length) return single ? whole(G, FROND) : straps(G, FROND);
  const left = [];
  for (const i of orphans) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      e = ext(M, c);
    centre(M, c, C3);
    let best = null,
      bd = 1e9;
    const a0 = M.a0[c];
    find(C3[0], C3[1], C3[2], (S) => {
      const R = S.root;
      let d = project(S, C3[0], C3[1], C3[2]);
      if (d > 0.45 * R.len + e + 0.03 * u) return;
      if (S.map && a0 >= 0) d += Math.abs(arcAt(S, a0) - T) * 0.5;
      if (d < bd) {
        bd = d;
        best = S;
      }
    });
    if (best) {
      attach(best, M, c);
      addLeaf(best, M, c, 0.45, true);
      got += M.start[c + 1] - M.start[c];
    } else left.push(i);
  }
  if (got < 0.7 * total) return false;
  for (const S of spines)
    if (S.parent) {
      const r = S.off + S.reach;
      if (r > S.root.reach) S.root.reach = r;
    }
  for (const S of spines) {
    if (S.parent) {
      S.limb = S.root.limb;
      continue;
    }
    if (!S.leaves.length && !S.mapped.length && !S.kids && S.mx <= 0.02 && !single) continue;
    if (S.len * sc < 0.08 && !single) continue;
    if (S.mx < 0.02 && !single) continue;
    const dr = drop(S);
    const kind = /hang/.test(G.name)
      ? dr > 0.25 * S.len
        ? HANG
        : FROND
      : /veil/.test(G.name) || G.cls === 13
        ? dr > 0.3 * S.len
          ? HANG
          : TWIG
        : FROND;
    S.limb = limb(G, kind, Math.max(S.reach, S.len));
  }
  for (const S of spines) emit(S);
  for (const i of left) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      e = ext(M, c);
    if (e * sc > 0.15 && M.a1[c] - M.a0[c] > 0.2) strap(G, M, c, FROND, G.root || (G.root = rootOf(G)));
  }
  return G.limbs.length > 0;
}

function whole(G, kind, o) {
  const l = G.list;
  let f = 0;
  const b = o?.at || [0, 0, 0];
  for (let i = 0; i < l.length; i += 2) {
    const d = farFrom(l[i], l[i + 1], b[0], b[1], b[2]);
    if (d > f) f = d;
  }
  if (f * G.sc < 0.05) return false;
  const L = limb(G, kind, f, o);
  for (let i = 0; i < l.length; i += 2) emitRadial(l[i], l[i + 1], L, b[0], b[1], b[2], 0, 1);
  return true;
}

function strap(G, M, c, kind, root, reach) {
  const b = bladeBase(M, c, root),
    len = farFrom(M, c, b[0], b[1], b[2]);
  if (len * G.sc < 0.06) return null;
  const L = limb(G, kind, len, { reach, bend: 0.3 });
  emitRadial(M, c, L, b[0], b[1], b[2], 0, 1);
  return L;
}

function straps(G, kind, reach, strict, loose) {
  const l = G.list,
    n = l.length / 2,
    u = 1 / G.sc;
  if (n > (strict ? 120 : 600)) return false;
  let amin = 9,
    amax = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.a0[c] >= 0 && M.mx[c] > 0) {
      if (M.a0[c] < amin) amin = M.a0[c];
      if (M.a1[c] > amax) amax = M.a1[c];
    }
  }
  const root = rootOf(G),
    chains = [];
  let cur = null,
    all = 0,
    got = 0;
  const near = (A, a, B, b, m) => {
    const X = A.box,
      Y = B.box,
      i = a * 6,
      j = b * 6;
    return (
      X[i] < Y[j + 3] + m &&
      Y[j] < X[i + 3] + m &&
      X[i + 1] < Y[j + 4] + m &&
      Y[j + 1] < X[i + 4] + m &&
      X[i + 2] < Y[j + 5] + m &&
      Y[j + 2] < X[i + 5] + m
    );
  };
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      r = M.role[c],
      nv = M.start[c + 1] - M.start[c];
    if (r === R_DEAD || r === R_CANE) continue;
    if (M.mx[c] <= 0.01 && !(loose && cur && M.a0[c] > cur.a0 + 0.02 && Math.abs(M.a0[c] - cur.a1) < 0.05)) {
      cur = null;
      continue;
    }
    all += nv;
    const a0 = M.a0[c],
      a1 = M.a1[c],
      e = ext(M, c);
    const id = M.E ? M.E[M.verts[M.start[c]] * 4 + 2] : -1;
    if (
      cur &&
      a0 > cur.a0 + 0.04 &&
      (loose
        ? (a0 >= cur.a1 - 0.08 &&
            a0 <= cur.top + 0.12 &&
            near(M, c, cur.M, cur.c, 0.06 * u + 0.2 * e + (cur.kids.length ? cur.kid : 0))) ||
          (id === cur.id && id >= 0 && a0 <= cur.top + 0.08 && near(M, c, cur.M, cur.c, 0.1 * u + cur.e + cur.kid))
        : a0 >= cur.a1 - 0.08 && a0 <= cur.a1 + 0.12 && near(M, c, cur.M, cur.c, 0.06 * u + 0.2 * e))
    ) {
      cur.kids.push(M, c);
      got += nv;
      if (a1 > cur.top) cur.top = a1;
      if (e > cur.kid) {
        cur.kid = e;
        cur.kM = M;
        cur.kc = c;
      }
      continue;
    }
    if (a0 <= amin + (loose ? 0.3 : 0.2) * (amax - amin) + 0.02 && e * G.sc > 0.08) {
      cur = { M, c, a0, a1, e, id, top: a1, kids: [], kid: 0 };
      chains.push(cur);
      got += nv;
    } else cur = null;
  }
  if (!chains.length || got < (loose ? 0.7 : 0.75) * all) return false;
  for (const C of chains) {
    const b = bladeBase(C.M, C.c, root),
      len0 = farFrom(C.M, C.c, b[0], b[1], b[2]);
    if (!C.kids.length) {
      const L = limb(G, kind, len0, { reach, bend: 0.3 });
      emitRadial(C.M, C.c, L, b[0], b[1], b[2], 0, 1);
      continue;
    }
    if (loose && (kind === FROND || C.kids.length > 12) && C.top - C.a0 > 0.3) {
      let len = len0;
      for (let i = 0; i < C.kids.length; i += 2)
        len = Math.max(len, farFrom(C.kids[i], C.kids[i + 1], b[0], b[1], b[2]));
      const L = limb(G, kind === FROND ? FROND : STEM, len, { reach }),
        all2 = [C.M, C.c, ...C.kids];
      const S = axis(C.M, C.c, [b, farPoint(all2, b)]);
      S.ma = Float32Array.of(C.a0, C.top);
      S.mt = Float32Array.of(0, len);
      S.mn = 2;
      S.map = S.useMap = true;
      S.len = len;
      S.limb = L;
      for (let i = 2; i < all2.length; i += 2) {
        if (all2[i] === C.M && all2[i].wc[all2[i + 1]] === S.cls16) S.mapped.push(all2[i + 1]);
        else hang(S, all2[i], all2[i + 1], 0, 0, 0, 0, 0, 0);
      }
      emit(S);
      continue;
    }
    centre(C.kM, C.kc, C3);
    const P = C.M.P;
    let bd = 1e18,
      jq = 0;
    const K = C.kM,
      kq = K.verts[K.start[C.kc]] * 3;
    for (let j = C.M.start[C.c]; j < C.M.start[C.c + 1]; j++) {
      const q = C.M.verts[j] * 3;
      const d = (P[q] - K.P[kq]) ** 2 + (P[q + 1] - K.P[kq + 1]) ** 2 + (P[q + 2] - K.P[kq + 2]) ** 2;
      if (d < bd) {
        bd = d;
        jq = q;
      }
    }
    const jx = P[jq],
      jy = P[jq + 1],
      jz = P[jq + 2],
      t0 = Math.hypot(jx - b[0], jy - b[1], jz - b[2]);
    let far = 0;
    for (let i = 0; i < C.kids.length; i += 2) far = Math.max(far, farFrom(C.kids[i], C.kids[i + 1], jx, jy, jz));
    const len = Math.max(len0, t0 + far),
      blade = C.kids.length <= 6 && C.kid * G.sc > 0.08 && t0 > 0.3 * len0;
    const L = limb(G, blade ? BROAD : kind === BROAD ? STEM : kind, len, {
      reach: blade ? undefined : reach,
      bend: clamp(t0 / len, 0.2, 0.85),
    });
    emitRadial(C.M, C.c, L, b[0], b[1], b[2], 0, 1);
    for (let i = 0; i < C.kids.length; i += 2) emitRadial(C.kids[i], C.kids[i + 1], L, jx, jy, jz, t0, 1);
  }
  return G.limbs.length > 0;
}

function fans(G) {
  const l = G.list,
    n = l.length / 2,
    u = 1 / G.sc,
    root = rootOf(G),
    F = [];
  let cur = null,
    total = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] !== R_LEAF || M.mx[c] <= 0) continue;
    const b = bladeBase(M, c, root),
      a0 = M.a0[c];
    if (
      !cur ||
      Math.hypot(b[0] - cur.b[0], b[1] - cur.b[1], b[2] - cur.b[2]) > 0.12 * u ||
      Math.abs(a0 - cur.a0) > 0.08
    ) {
      cur = { b, a0, list: [], r: 0 };
      F.push(cur);
    }
    cur.list.push(M, c);
    cur.r = Math.max(cur.r, farFrom(M, c, cur.b[0], cur.b[1], cur.b[2]));
    total++;
  }
  if (!F.length || total / F.length < 6) return false;
  const crown = crownOf(F);
  for (const f of F) {
    const k = clamp(f.a0, 0.3, 0.7),
      len = f.r / (1 - k),
      L = limb(G, BROAD, len, { bend: k });
    for (let i = 0; i < f.list.length; i += 2)
      emitRadial(f.list[i], f.list[i + 1], L, f.b[0], f.b[1], f.b[2], k * len, 1);
    fanRoot(L, f, crown, root, k * len);
  }
  return true;
}

function crownOf(F) {
  const c = [0, 0, 0];
  let r = 0,
    w = 0;
  for (const f of F) {
    for (let a = 0; a < 3; a++) c[a] += f.b[a] / F.length;
    r += f.r / F.length;
  }
  for (const f of F) w += Math.hypot(f.b[0] - c[0], f.b[2] - c[2]) / F.length;
  c[1] -= Math.max(0.5 * r, 0.8 * w);
  return c;
}
function fanRoot(L, f, crown, root, stalk) {
  const d = [0, 0, 0];
  for (let i = 0; i < f.list.length; i += 2) {
    centre(f.list[i], f.list[i + 1], C3);
    for (let a = 0; a < 3; a++) d[a] += C3[a] - f.b[a];
  }
  let dl = Math.hypot(d[0], d[1], d[2]);
  if (dl < 1e-6) {
    d[1] = 1;
    dl = 1;
  }
  const o = [f.b[0] - crown[0], f.b[1] - crown[1], f.b[2] - crown[2]],
    ol = Math.hypot(o[0], o[1], o[2]) || 1,
    back = Math.min(stalk, ol);
  L.pivot = f.b.map((v, a) => v - (o[a] / ol) * back);
  L.tip = f.b.map((v, a) => v + (d[a] / dl) * f.r);
  L.spine = axis(f.list[0], f.list[1], [L.pivot, f.b, L.tip]);
  L.spine.limb = L;
  if (L.hub === undefined) L.hub = f.b.slice();
  if (L.home === undefined) L.home = root.slice();
}

function branches(G, fam) {
  const l = G.list,
    n = l.length / 2,
    sc = G.sc,
    u = 1 / sc;
  let maxE = 0,
    size = Math.hypot(G.hi[0] - G.lo[0], G.hi[1] - G.lo[1], G.hi[2] - G.lo[2]);
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] === R_STEM) maxE = Math.max(maxE, ext(M, c));
  }
  if (maxE * sc < 0.08) return fam === F_TWIG ? false : fam === F_BROAD && straps(G, BROAD, 0.1, true);
  const minE = Math.max(0.07 * u, Math.min(0.2 * maxE, 0.15 * u));
  const spines = [],
    order = new Int32Array(n).fill(-1);
  const grid = new Grid(Math.max(0.15 * u, Math.min(0.4 * u, size / 6)));
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] !== R_STEM || ext(M, c) < minE) continue;
    const S = spine(M, c, 8);
    if (!S.map && drop(S) > 0.2 * S.len) flip(S);
    const prev = spines[spines.length - 1];
    if (
      prev &&
      Math.hypot(prev.pts[0] - S.pts[0], prev.pts[1] - S.pts[1], prev.pts[2] - S.pts[2]) < 0.02 * u &&
      tipD(prev, S.pts[S.k * 3 - 3], S.pts[S.k * 3 - 2], S.pts[S.k * 3 - 1]) < 0.02 * u
    ) {
      order[i] = -2;
      continue;
    }
    let par = null,
      pd = 1e9,
      pt = 0;
    grid.each(S.pts[0], S.pts[1], S.pts[2], (Q) => {
      const d = project(Q, S.pts[0], S.pts[1], S.pts[2]);
      if (d < 0.025 * u + Q.rad * 1.5 && T > 0.2 * Q.len && d < pd) {
        pd = d;
        par = Q;
        pt = T;
      }
    });
    if (par) {
      S.parent = par;
      S.at = pt;
      par.kids++;
    }
    S.idx = spines.length;
    S.reach = S.len;
    S.nl = 0;
    S.big = 0;
    order[i] = S.idx;
    spines.push(S);
    grid.add(S);
  }
  if (!spines.length) return false;
  let cur = null,
    got = 0,
    total = 0;
  const left = [],
    twins = [];
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      r = M.role[c],
      nv = M.start[c + 1] - M.start[c];
    if (r === R_CANE || r === R_DEAD) continue;
    total += nv;
    if (order[i] >= 0) {
      cur = spines[order[i]];
      got += nv;
      continue;
    }
    if (order[i] === -2) {
      twins.push([cur, M, c]);
      got += nv;
      continue;
    }
    const e = ext(M, c);
    let S = null;
    if (cur && cur.M === M) {
      attach(cur, M, c);
      if (
        A.d < 0.04 * u + cur.rad * 2 + 0.15 * e &&
        !(fam === F_BROAD && cur.nl >= 1 && r === R_LEAF && e > 0.5 * cur.big && cur.big > 0)
      )
        S = cur;
    }
    if (!S) {
      centre(M, c, C3);
      let bd = 1e9,
        cand = [];
      grid.each(C3[0], C3[1], C3[2], (Q) => {
        const d = project(Q, C3[0], C3[1], C3[2]);
        if (d < e + 0.05 * u) cand.push([d, Q]);
      });
      cand.sort((a, b) => a[0] - b[0]);
      for (let j = 0; j < Math.min(6, cand.length); j++) {
        const Q = cand[j][1];
        attach(Q, M, c);
        let d = A.d;
        if (fam === F_BROAD) {
          if (Q.nl) d += 0.08 * u;
          d += 0.3 * (Q.len - A.t);
        }
        if (A.d < 0.05 * u + Q.rad * 2 + 0.2 * e && d < bd) {
          bd = d;
          S = Q;
        }
      }
      if (S) attach(S, M, c);
    }
    if (!S) {
      left.push(i);
      continue;
    }
    got += nv;
    if (r === R_LEAF) {
      S.nl++;
      if (e > S.big) S.big = e;
    }
    hang(S, M, c, 2, A.t, A.x, A.y, A.z, 1);
    S.leaves[S.leaves.length - 1].far = farFrom(M, c, A.x, A.y, A.z);
  }
  if (got < 0.7 * total) return false;
  for (const [S, M, c] of twins) {
    hang(S, M, c, 2, 0, S.pts[0], S.pts[1], S.pts[2], 1);
    S.leaves[S.leaves.length - 1].far = S.len;
  }
  for (const S of spines) {
    const P = S.parent;
    S.own = !P || (S.len * sc > (fam === F_TWIG ? 0.3 : 0.18) && (S.len > 0.35 * P.len || fam !== F_TWIG));
    if (!P && S.len * sc < 0.1 && !S.kids) S.skip = true;
    if (P && !S.own) {
      S.host = P.host;
      S.off = P.off + S.at;
      S.skip = P.skip;
    } else {
      S.host = S;
      S.off = 0;
    }
    S.host.reach = Math.max(S.host.reach, S.off + S.len);
  }
  for (const S of spines) {
    const H = S.host;
    if (S.own) {
      let nl = S.nl,
        top = 0,
        far = 0;
      for (const q of S.leaves)
        if (q.M.role[q.c] === R_LEAF && q.far > far) {
          far = q.far;
          top = q.t;
        }
      S.blade = fam !== F_TWIG && nl >= 1 && nl <= 3 && far * sc > 0.08 && top > 0.6 * S.len && !S.kids;
    }
    for (const q of S.leaves) {
      if (H.blade) {
        if (q.M.role[q.c] === R_LEAF) {
          q.t = Math.max(q.t, 0.85 * S.len);
        } else q.gain = 0.5;
      } else q.gain = 0.5;
      H.reach = Math.max(H.reach, S.off + q.t + q.gain * q.far);
      if (H.blade && q.M.role[q.c] === R_LEAF) H.top = Math.max(H.top || 0, q.t);
    }
  }
  for (const S of spines) {
    if (S.skip) continue;
    if (!S.own) {
      S.limb = S.host.limb;
      continue;
    }
    const kind = S.blade
      ? BROAD
      : fam === F_TWIG
        ? TWIG
        : fam === F_HERB
          ? S.nl > 3
            ? TWIG
            : STEM
          : S.len * sc > 0.6 && S.kids
            ? STEM
            : TWIG;
    const o = { bend: S.blade ? clamp(S.top / S.reach, 0.2, 0.85) : 0.5 };
    if (kind === STEM && S.kids) o.reach = 0.07;
    if (S.parent && S.parent.limb) {
      const P = S.parent;
      o.base = travel(P.limb, clamp((P.off + S.at) / P.limb.len, 0, 1));
    }
    S.limb = limb(G, kind, S.reach, o);
    if (S.parent && S.parent.limb) ride(S.limb, S.parent.limb, clamp((S.parent.off + S.at) / S.parent.limb.len, 0, 1));
  }
  for (const S of spines) emit(S);
  for (const i of left) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] === R_LEAF && ext(M, c) * sc > 0.15 && fam !== F_TWIG)
      strap(G, M, c, BROAD, G.root || (G.root = rootOf(G)));
  }
  return G.limbs.length > 0;
}

function vines(G) {
  const l = G.list,
    n = l.length / 2,
    sc = G.sc,
    u = 1 / sc;
  const authored = /^at-vine/.test(G.name);
  const spines = [],
    order = new Int32Array(n).fill(-1),
    grid = new Grid(0.2 * u);
  let nStem = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] !== R_STEM) continue;
    const e = ext(M, c),
      nv = M.start[c + 1] - M.start[c];
    if (e * sc < 0.12 || nv < 8 || (!authored && e < 0.4 && M.a1[c] - M.a0[c] < 0.1 && M.a0[c] > 0.25)) continue;
    nStem++;
    const S = spine(M, c, clamp(Math.round((e * sc) / 0.08), 4, 24), true);
    let pk = 0,
      pi = 0;
    for (let j = 0; j < S.k; j++)
      if (S.al[j] > pk) {
        pk = S.al[j];
        pi = j;
      }
    const ends = Math.max(S.al[0], S.al[S.k - 1]);
    const p = S.pts,
      e3 = S.k * 3 - 3,
      span = Math.hypot(p[e3] - p[0], p[e3 + 2] - p[2]);
    if (
      S.k >= 6 &&
      pk > 0.08 &&
      pi > S.k * 0.2 &&
      pi < S.k * 0.8 &&
      ends < pk - 0.5 * (pk - Math.min(S.al[0], S.al[S.k - 1])) &&
      ends - Math.min(S.al[0], S.al[S.k - 1]) < 0.5 * (pk - ends) &&
      (span > 0.3 * S.len || !authored)
    ) {
      S.swag = true;
      S.map = false;
    }
    const rise = pk - Math.max(0, S.al[0]);
    S.fixed = authored
      ? S.a1 < 0.03
      : S.swag
        ? S.mx < 0.04
        : !((S.mx > 0.12 && rise > 0.2) || (S.mx > 0.03 && rise > 0.12 && S.len * sc > 0.3 && drop(S) > 0.6 * S.len));
    S.idx = spines.length;
    order[i] = S.idx;
    spines.push(S);
    S.reach = S.len;
  }
  if (!nStem) return loose(G);
  if (!authored && !spines.some((S) => !S.fixed)) return false;
  const seq = spines
    .slice()
    .sort((a, b) => b.fixed - a.fixed || b.swag - a.swag || (authored ? a.a0 - b.a0 : 0) || a.idx - b.idx);
  const still = new Grid(0.2 * u);
  for (const S of seq) {
    if (S.fixed) {
      still.add(S);
      continue;
    }
    if (S.swag) {
      const e = S.k * 3 - 3;
      for (const Q of spines)
        if (
          Q !== S &&
          Q.swag &&
          Q.placed &&
          !Q.parent &&
          Math.abs(Q.len - S.len) < 0.15 * S.len &&
          project(Q, S.pts[0], S.pts[1], S.pts[2]) < 0.1 * u &&
          project(Q, S.pts[e], S.pts[e + 1], S.pts[e + 2]) < 0.1 * u
        ) {
          S.twin = Q;
          break;
        }
    }
    S.placed = true;
    if (!S.swag && (!authored || S.a0 > 0.02)) {
      let par = null,
        pd = 1e9,
        pt = 0;
      const a0 = S.al[0];
      grid.each(S.pts[0], S.pts[1], S.pts[2], (Q) => {
        const d = project(Q, S.pts[0], S.pts[1], S.pts[2]);
        if (d > 0.06 * u + Q.rad * 2 || T < 0.08 * Q.len) return;
        const da = Math.abs(alAt(Q, T) - a0);
        if (authored && da > 0.08) return;
        const cost = d + da * 0.5;
        if (cost < pd) {
          pd = cost;
          par = Q;
          pt = T;
        }
      });
      if (par) {
        S.parent = par;
        S.at = pt;
        par.kids++;
      }
    }
    grid.add(S);
  }
  let got = 0,
    total = 0;
  const fixedLeaves = [];
  let last = null,
    lastC = null;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      nv = M.start[c + 1] - M.start[c];
    total += nv;
    if (order[i] >= 0) {
      got += nv;
      last = null;
      continue;
    }
    const a0 = M.a0[c],
      e = ext(M, c);
    if (
      last &&
      lastC &&
      lastC[0] === M &&
      lastC[1] === c - 1 &&
      M.role[c] === R_LEAF &&
      M.E &&
      M.E[M.verts[M.start[c]] * 4 + 2] === M.E[M.verts[M.start[c - 1]] * 4 + 2]
    ) {
      const q = last.leaves[last.leaves.length - 1];
      if (last.fixed) fixedLeaves.push(M, c);
      else hang(last, M, c, 1, q.t, q.x, q.y, q.z, 0.3);
      got += nv;
      last = null;
      continue;
    }
    last = null;
    if (authored && a0 < 0.02) {
      fixedLeaves.push(M, c);
      got += nv;
      continue;
    }
    centre(M, c, C3);
    const q0 = M.verts[M.start[c]] * 3,
      x = M.P[q0],
      y = M.P[q0 + 1],
      z = M.P[q0 + 2];
    let best = null,
      bd = 1e9,
      bt = 0;
    const look = (S) => {
      let d = project(S, x, y, z),
        t = T;
      const d2 = project(S, C3[0], C3[1], C3[2]) - 0.3 * e;
      if (d2 < d) {
        d = Math.max(0, d2);
        t = T;
      }
      if (d > 0.12 * u + e) return;
      const da = a0 >= 0 && S.al[0] >= 0 ? Math.abs(alAt(S, t) - a0) : 0;
      if (!authored && !S.fixed && da > 0.2) return;
      const cost = d + da * (authored ? 1.5 : 1.2) * u;
      if (cost < bd) {
        bd = cost;
        best = S;
        bt = t;
      }
    };
    grid.each(x, y, z, look);
    if (!authored) still.each(x, y, z, look);
    if (!best) {
      if (!authored) {
        fixedLeaves.push(M, c);
        got += nv;
      }
      continue;
    }
    got += nv;
    if (best.fixed) fixedLeaves.push(M, c);
    else {
      if (best.map && a0 >= 0) bt = Math.min(best.len, arcAt(best, a0));
      project(best, x, y, z);
      hang(best, M, c, 1, bt, x, y, z, 0.3);
    }
    if (M.role[c] === R_STEM) {
      last = best;
      lastC = [M, c];
    }
  }
  if (got < 0.7 * total) return false;
  for (const S of seq) {
    if (S.fixed) continue;
    const P = S.parent;
    S.own = !P || S.len * sc > 0.35;
    if (S.own) {
      S.host = S;
      S.off = 0;
    } else {
      S.host = P.host;
      S.off = P.off + S.at;
      if (!S.host.swag) S.host.reach = Math.max(S.host.reach, S.off + S.len);
    }
  }
  for (const S of seq) {
    if (S.fixed) continue;
    if (!S.own) {
      S.limb = S.host.limb;
      if (S.limb.swag) {
        S.off = S.parent.off + S.at;
      }
      continue;
    }
    if (S.twin && S.twin.limb) {
      S.limb = S.twin.limb;
      continue;
    }
    const dr = drop(S),
      o = {};
    let kind;
    if (S.swag) kind = SWAG;
    else if (dr > (authored ? 0.45 : 0.3) * S.len) {
      kind = HANG;
      if (authored && S.a1 < 0.35 && !S.parent) o.reach = 0.12;
    } else {
      kind = TWIG;
      if (authored && S.a1 < 0.2) o.reach = 0.06;
    }
    if (S.parent && S.parent.limb) {
      const P = S.parent,
        L = P.limb;
      let s = clamp((P.off + S.at) / L.len, 0, 1);
      if (L.swag) s = 1 - Math.abs(2 * s - 1);
      o.base = travel(L, s);
    }
    S.limb = limb(G, kind, S.swag ? S.len : S.reach, o);
    if (S.parent && S.parent.limb) {
      const Q = S.parent,
        R = Q.limb,
        s = clamp((Q.off + S.at) / R.len, 0, 1);
      ride(S.limb, R, R.swag ? 1 - Math.abs(2 * s - 1) : s);
    }
  }
  for (const S of seq)
    if (!S.fixed) {
      if (!S.own && S.limb.swag) {
        const L = S.limb,
          t = clamp(S.off / L.len, 0, 1),
          s = 1 - Math.abs(2 * t - 1);
        emitAll(S.M, S.c, L, s);
        for (const q of S.leaves) emitAll(q.M, q.c, L, s);
      } else emit(S);
    }
  const H = limb(G, LOW, Math.min(1, Math.max(0.3, (G.hi[1] - G.lo[1]) * sc)) * u, { reach: 0.012 });
  H.still = true;
  for (const S of seq) if (S.fixed) emitAll(S.M, S.c, H, 0.5);
  for (let i = 0; i < fixedLeaves.length; i += 2) emitAll(fixedLeaves[i], fixedLeaves[i + 1], H, 0.5);
  return true;
}

function loose(G) {
  const l = G.list,
    n = l.length / 2;
  if (n < 6) return false;
  return fronds(G, G.inst && n > 0 && countStrips(G) === 1);
}
function countStrips(G) {
  let k = 0;
  const l = G.list;
  for (let i = 0; i < l.length; i += 2) {
    const M = l[i],
      c = l[i + 1];
    if (M.a1[c] - M.a0[c] > 0.45) k++;
  }
  return k;
}

function bloomStem(M, c) {
  const U = M.U,
    s = M.start[c],
    e = M.start[c + 1],
    v = M.verts[s],
    w = M.verts[e - 1];
  if (
    e - s < 6 ||
    w - v !== e - s - 1 ||
    U[v * 2] !== 0 ||
    U[v * 2 + 1] !== 0 ||
    U[w * 2 + 1] !== 1 ||
    U[v * 2 + 3] !== 0 ||
    !(U[v * 2 + 2] > 0)
  )
    return 0;
  const seg = Math.round(1 / U[v * 2 + 2]);
  return seg >= 3 && seg <= 12 && (e - s) % seg === 0 && Math.abs(U[v * 2 + 2] * seg - 1) < 1e-3 ? seg : 0;
}
function sameOrgan(a, b) {
  if (a === b) return true;
  for (let k = -3; k <= 3; k++) {
    let d = a - b - k * 0.618;
    d -= Math.round(d);
    if (d < 2e-3 && d > -2e-3) return true;
  }
  return false;
}
function flowers(G) {
  const l = G.list,
    n = l.length / 2,
    M = l[0],
    P = M.P,
    W = M.W,
    E = M.E,
    B = M.box;
  const spines = [],
    grid = new Grid(0.12),
    isS = new Uint8Array(n);
  let gain = 0;
  for (let i = 0; i < n; i++) {
    const c = l[i * 2 + 1];
    if (l[i * 2] !== M) return false;
    if (M.a1[c] > 0.3 && !gain) {
      const a = M.a1[c];
      gain = M.mx[c] / (a * Math.sqrt(a));
    }
    const seg = bloomStem(M, c);
    if (!seg) continue;
    isS[i] = 1;
    const v0 = M.verts[M.start[c]],
      k = (M.start[c + 1] - M.start[c]) / seg,
      pts = new Float32Array(k * 3),
      al = new Float32Array(k);
    for (let r = 0; r < k; r++) {
      for (let j = 0; j < seg; j++) {
        const q = (v0 + r * seg + j) * 3;
        pts[r * 3] += P[q] / seg;
        pts[r * 3 + 1] += P[q + 1] / seg;
        pts[r * 3 + 2] += P[q + 2] / seg;
      }
      const o = (v0 + r * seg) * 4;
      al[r] = W[o] > 0 ? alongOf(W[o + 3]) : 0;
    }
    const S = {
      M,
      c,
      k,
      seg,
      v0,
      pts,
      al,
      arc: new Float32Array(k),
      len: 0,
      rad: 0.003,
      ordered: true,
      parent: null,
      at: 0,
      kids: 0,
      leaves: [],
      mapped: [],
      amax: -1,
      off: 0,
      limb: null,
      map: false,
      a0: M.a0[c],
      a1: M.a1[c],
      mx: M.mx[c],
      fixed: false,
      swag: false,
      cls16: M.wc[c],
      reach: 0,
      ext: ext(M, c),
      organs: [],
    };
    measure(S);
    S.reach = S.len;
    let par = null,
      pd = 0.03,
      pt = 0;
    for (let j = spines.length - 1, m = 0; j >= 0 && m < 40; j--, m++) {
      const Q = spines[j],
        d = project(Q, pts[0], pts[1], pts[2]);
      if (d < pd && (T > 0.05 * Q.len || S.len < 0.15)) {
        pd = d;
        par = Q;
        pt = T;
        if (d < 0.004) break;
      }
    }
    if (!par && (al[0] > 0.2 || S.len < 0.15))
      grid.each(pts[0], pts[1], pts[2], (Q) => {
        const d = project(Q, pts[0], pts[1], pts[2]);
        if (d < pd && T > 0.05 * Q.len) {
          pd = d;
          par = Q;
          pt = T;
        }
      });
    if (par) {
      S.parent = par;
      S.at = pt;
      par.kids++;
    }
    spines.push(S);
    grid.add(S);
  }
  if (!spines.length) return false;
  for (const S of spines) {
    const Q = S.parent;
    if (!Q) {
      if (S.len < 0.12) S.skip = true;
      S.host = S;
      continue;
    }
    if (Q.skip) {
      S.skip = true;
      S.host = S;
      continue;
    }
    if (S.len > 0.3 && S.len > 0.4 * Q.len && S.at < 0.85 * Q.len) {
      S.host = S;
      continue;
    }
    S.host = Q.host;
    S.off = Q.off + S.at;
    S.host.reach = Math.max(S.host.reach, S.off + S.len);
  }
  let got = 0,
    total = 0,
    prev = null;
  const find = (x, y, z, a, c, leaf) => {
    let best = null,
      bd = 1e9,
      bt = 0;
    const look = (S) => {
      if (S.skip) return;
      if (a < S.al[0] - 0.1 || a > S.al[S.k - 1] + 0.12) return;
      let d = project(S, x, y, z),
        t = T;
      if (leaf) {
        if (d > 0.4) return;
        const q = M.verts[M.start[c]] * 3,
          r = M.verts[M.start[c + 1] - 1] * 3;
        const d1 = project(S, P[q], P[q + 1], P[q + 2]),
          t1 = T,
          d2 = project(S, P[r], P[r + 1], P[r + 2]);
        if (d1 < d2) {
          if (d1 < d) {
            d = d1;
            t = t1;
          }
        } else if (d2 < d) {
          d = d2;
          t = T;
        }
      }
      let cost = d + Math.abs(alAt(S, t) - a) * 0.8;
      if (S === prev || (prev && S.host === prev.host)) cost -= 0.01;
      if (cost < bd) {
        bd = cost;
        best = S;
        bt = t;
      }
    };
    grid.each(x, y, z, look);
    if (!best || bd > 0.15) for (const S of spines) if (S.len > 0.1 || !best) look(S);
    T = bt;
    return bd < 0.3 ? best : null;
  };
  for (let i = 0; i < n;) {
    if (isS[i]) {
      i++;
      continue;
    }
    const c = l[i * 2 + 1],
      a = M.a0[c],
      mode = M.mode[c];
    if (a < 0 || mode > 2) {
      i++;
      continue;
    }
    const seed = E[M.verts[M.start[c]] * 4 + 2];
    let x0 = B[c * 6],
      y0 = B[c * 6 + 1],
      z0 = B[c * 6 + 2],
      x1 = B[c * 6 + 3],
      y1 = B[c * 6 + 4],
      z1 = B[c * 6 + 5],
      j = i + 1;
    for (; j < n && !isS[j]; j++) {
      const d = l[j * 2 + 1],
        b = d * 6;
      if (M.a0[d] !== a || !sameOrgan(E[M.verts[M.start[d]] * 4 + 2], seed)) break;
      if (
        B[b] > x1 + 0.02 ||
        B[b + 3] < x0 - 0.02 ||
        B[b + 1] > y1 + 0.02 ||
        B[b + 4] < y0 - 0.02 ||
        B[b + 2] > z1 + 0.02 ||
        B[b + 5] < z0 - 0.02
      )
        break;
      x0 = Math.min(x0, B[b]);
      y0 = Math.min(y0, B[b + 1]);
      z0 = Math.min(z0, B[b + 2]);
      x1 = Math.max(x1, B[b + 3]);
      y1 = Math.max(y1, B[b + 4]);
      z1 = Math.max(z1, B[b + 5]);
    }
    let nv = 0;
    for (let q = i; q < j; q++) {
      const d = l[q * 2 + 1];
      nv += M.start[d + 1] - M.start[d];
    }
    total += nv;
    const leaf = mode === 0 && j === i + 1;
    if (leaf && a < 0.25 && M.mx[c] < 0.01 && Math.hypot(x1 - x0, y1 - y0, z1 - z0) > 0.3) {
      total -= nv;
      i = j;
      continue;
    }
    const S = find((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, a, c, leaf);
    if (S) {
      prev = S;
      got += nv;
      let t = T;
      if (leaf && S.map) t = clamp(arcAt(S, a), 0, S.len);
      S.organs.push(i, j, t);
    }
    i = j;
  }
  if (got < 0.8 * total) return false;
  const reach = 0.07 * clamp(gain / 0.07, 0.35, 1.2);
  prep(M);
  for (const S of spines) {
    if (S.skip) continue;
    if (S.host === S) {
      const o = { reach };
      if (S.parent && S.parent.limb) {
        const P = S.parent;
        o.base = travel(P.limb, clamp((P.off + S.at) / P.limb.len, 0, 1));
      }
      S.limb = limb(G, STEM, S.reach, o);
      if (S.parent) ride(S.limb, S.parent.limb, clamp((S.parent.off + S.at) / S.parent.limb.len, 0, 1));
    } else S.limb = S.host.limb;
    for (let q = 0; q < S.organs.length; q += 3)
      for (let i = S.organs[q]; i < S.organs[q + 1]; i++) hang(S, M, l[i * 2 + 1], 2, S.organs[q + 2], 0, 0, 0, 0);
    emit(S);
  }
  return G.limbs.length > 0;
}

function axis(M, c, P) {
  const k = P.length,
    pts = new Float32Array(k * 3);
  P.forEach((p, i) => pts.set(p, i * 3));
  const S = {
    M,
    c,
    k,
    pts,
    al: new Float32Array(k),
    arc: new Float32Array(k),
    len: 0,
    rad: 0,
    ordered: true,
    parent: null,
    at: 0,
    kids: 0,
    leaves: [],
    mapped: [],
    amax: -1,
    off: 0,
    limb: null,
    map: false,
    a0: M.a0[c],
    a1: M.a1[c],
    mx: M.mx[c],
    fixed: false,
    swag: false,
    cls16: M.wc[c],
    reach: 0,
    ext: 0,
  };
  measure(S);
  S.reach = S.ext = S.len;
  return S;
}
function farPoint(l, b) {
  let f = -1,
    r = b;
  for (let i = 0; i < l.length; i += 2) {
    const M = l[i],
      c = l[i + 1],
      P = M.P;
    for (let j = M.start[c]; j < M.start[c + 1]; j++) {
      const q = M.verts[j] * 3,
        d = (P[q] - b[0]) ** 2 + (P[q + 1] - b[1]) ** 2 + (P[q + 2] - b[2]) ** 2;
      if (d > f) {
        f = d;
        r = [P[q], P[q + 1], P[q + 2]];
      }
    }
  }
  return r;
}

function inner(M, c, n) {
  const S = spine(M, c, n),
    b = c * 6,
    B = M.box;
  for (const i of [0, S.k * 3 - 3])
    for (let a = 0; a < 3; a++) S.pts[i + a] = clamp(S.pts[i + a], B[b + a], B[b + 3 + a]);
  const map = S.map;
  measure(S);
  S.map = map;
  S.reach = S.len;
  return S;
}
const firstOf = (M, c) => {
  const q = M.verts[M.start[c]] * 3;
  return [M.P[q], M.P[q + 1], M.P[q + 2]];
};

function sprays(G, kind) {
  const l = G.list,
    n = l.length / 2,
    u = 1 / G.sc;
  if (n < 8 || n > 4000) return false;
  let amin = 9,
    amax = -9,
    runners = 0,
    others = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.a0[c] >= 0) {
      amin = Math.min(amin, M.a0[c]);
      amax = Math.max(amax, M.a1[c]);
    }
    if (M.mode[c] === 0) runners++;
    else others++;
  }
  const byRunner = runners >= 2 && others >= 4 * runners,
    span = amax - amin;
  if (!byRunner && span < 0.12) return false;
  const runs = [];
  let cur = null,
    got = 0,
    total = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      nv = M.start[c + 1] - M.start[c],
      a = M.a0[c];
    total += nv;
    if (byRunner ? M.mode[c] === 0 : !cur || a < cur.top - 0.3 * span) {
      cur = { l: [], top: a, lo: a, steps: [], last: -9 };
      runs.push(cur);
    }
    if (!cur) continue;
    cur.l.push(M, c);
    got += nv;
    if (M.a1[c] > cur.top) cur.top = M.a1[c];
    if (a > cur.last + 1e-4) {
      cur.steps.push(firstOf(M, c));
      cur.last = a;
    }
  }
  if (runs.length < 2 || runs.length > 60 || got < 0.9 * total || n / runs.length < 4) return false;
  for (const R of runs) {
    const M = R.l[0],
      c = R.l[1],
      b = firstOf(M, c);
    let S,
      graded = false;
    if (byRunner && M.a1[c] - M.a0[c] > 0.08) {
      S = inner(M, c, 6);
      S.useMap = S.map;
    } else if (!byRunner && R.steps.length >= 3 && R.top - R.lo > 0.3 * span) {
      const st =
        R.steps.length > 10
          ? R.steps.filter((_, i) => i % Math.ceil(R.steps.length / 10) === 0 || i === R.steps.length - 1)
          : R.steps;
      S = axis(M, c, st);
      if (S.len * G.sc > 0.05) {
        graded = true;
        S.ma = Float32Array.of(R.lo, R.top);
        S.mt = Float32Array.of(0, S.len);
        S.mn = 2;
        S.map = S.useMap = true;
      } else S = axis(M, c, [b, farPoint(R.l, b)]);
    } else if (!byRunner) continue;
    else S = axis(M, c, [b, farPoint(R.l, b)]);
    if (S.len * G.sc < 0.04) continue;
    S.reach = S.len;
    for (let i = 2; i < R.l.length; i += 2) {
      const N = R.l[i],
        d = R.l[i + 1];
      if (S.map && N === M && N.wc[d] === S.cls16 && N.a0[d] >= 0) S.mapped.push(d);
      else if (graded) hang(S, N, d, 0, 0, 0, 0, 0, 0);
      else if (S.map) {
        attach(S, N, d);
        hang(S, N, d, 2, A.t, A.x, A.y, A.z, 0);
      } else hang(S, N, d, 2, 0, b[0], b[1], b[2], 1);
    }
    S.limb = limb(G, kind, Math.max(S.len, 0.1 * u));
    emit(S);
  }
  return G.limbs.length > 0;
}

function blades(G, kind) {
  const l = G.list;
  let total = 0,
    got = 0;
  const pick = [];
  for (let i = 0; i < l.length; i += 2) {
    const M = l[i],
      c = l[i + 1];
    if (M.bark || M.mx[c] <= 0.02) continue;
    const nv = M.start[c + 1] - M.start[c];
    total += nv;
    if (M.a1[c] - M.a0[c] > 0.3 && ext(M, c) * G.sc > 0.08) {
      pick.push(M, c);
      got += nv;
    }
  }
  if (!pick.length || got < 0.8 * total || pick.length > 120) return false;
  const root = rootOf(G);
  for (let i = 0; i < pick.length; i += 2) {
    const M = pick[i],
      c = pick[i + 1];
    const S = inner(M, c, 6);
    S.useMap = S.map;
    if (S.len * G.sc < 0.06) {
      strap(G, M, c, kind, root);
      continue;
    }
    S.limb = limb(G, kind === HANG && drop(S) < 0.3 * S.len ? TWIG : kind, S.len);
    emit(S);
  }
  return G.limbs.length > 0;
}

function stalks(G) {
  const l = G.list,
    n = l.length / 2,
    u = 1 / G.sc,
    H = G.hi[1] - G.lo[1];
  if (n < 4 || n > 400 || H * G.sc < 0.15) return false;
  const runs = [];
  let cur = null,
    total = 0,
    got = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1],
      b = c * 6,
      B = M.box,
      nv = M.start[c + 1] - M.start[c];
    if (M.mx[c] <= 0.01) {
      cur = null;
      continue;
    }
    total += nv;
    if (B[b + 1] < G.lo[1] + 0.15 * H && B[b + 4] - B[b + 1] > 0.3 * H) {
      cur = { l: [M, c] };
      runs.push(cur);
      got += nv;
      continue;
    }
    if (!cur) continue;
    const R = cur.l[0].box,
      r = cur.l[1] * 6,
      m = 0.15 * u;
    if (B[b] > R[r + 3] + m || B[b + 3] < R[r] - m || B[b + 2] > R[r + 5] + m || B[b + 5] < R[r + 2] - m) {
      cur = null;
      continue;
    }
    cur.l.push(M, c);
    got += nv;
  }
  if (runs.length < 2 || got < 0.75 * total) return false;
  for (const R of runs) {
    const M = R.l[0],
      c = R.l[1],
      S = inner(M, c, 6);
    if (drop(S) > 0) flip(S);
    S.map = S.useMap = false;
    S.reach = S.len;
    let far = 0;
    for (let i = 2; i < R.l.length; i += 2) {
      const N = R.l[i],
        d = R.l[i + 1];
      attach(S, N, d);
      hang(S, N, d, 2, A.t, A.x, A.y, A.z, 1);
      const f = farFrom(N, d, A.x, A.y, A.z);
      far = Math.max(far, f);
      S.reach = Math.max(S.reach, A.t + f);
    }
    const blade = R.l.length === 4 && far * G.sc > 0.08;
    S.limb = limb(G, blade ? BROAD : STEM, S.reach, { bend: blade ? clamp(S.len / S.reach, 0.2, 0.85) : 0.5 });
    emit(S);
  }
  return true;
}

function fallback(G, fam) {
  if (!G.leaf || G.limbs.length || G.mx < 0.03) return false;
  if (fam === F_HERB) return sprays(G, LOW);
  if (fam === F_VINE) return G.bark ? blades(G, HANG) : sprays(G, LOW);
  if (fam === F_FROND || G.cls === 3)
    return blades(G, FROND) || straps(G, FROND, undefined, false, true) || sprays(G, FROND);
  if (fam === F_STRAP)
    return (
      (G.cls === 16
        ? stalks(G) || straps(G, STEM, undefined, false, true)
        : G.cls === 18
          ? straps(G, FROND, 0.07, false, true)
          : straps(G, FROND, undefined, false, true)) || blades(G, STEM)
    );
  if (fam === F_BROAD) return straps(G, BROAD, 0.1, true, true) || blades(G, BROAD);
  return false;
}

function settle(G) {
  const acc = new Map();
  for (const L of G.limbs) if (L.pivot && !L.tip) acc.set(L, [0, 0, 0, 0]);
  if (acc.size)
    for (let i = 0; i < G.list.length; i += 2) {
      const M = G.list[i],
        c = G.list[i + 1];
      if (!M.vl) continue;
      const k = M.vl[M.verts[M.start[c]]];
      if (k < 0) continue;
      const a = acc.get(M.limbs[k]);
      if (!a) continue;
      for (let j = M.start[c], e = M.start[c + 1]; j < e; j++) {
        const v = M.verts[j],
          s = M.vs[v],
          w = s * s * s * s + 1e-6;
        a[0] += M.P[v * 3] * w;
        a[1] += M.P[v * 3 + 1] * w;
        a[2] += M.P[v * 3 + 2] * w;
        a[3] += w;
      }
    }
  for (const L of G.limbs) {
    if (!L.pivot) L.pivot = G.inst ? [0, 0, 0] : [(G.lo[0] + G.hi[0]) / 2, G.lo[1], (G.lo[2] + G.hi[2]) / 2];
    const a = acc.get(L);
    if (a && a[3]) {
      const d = [a[0] / a[3] - L.pivot[0], a[1] / a[3] - L.pivot[1], a[2] / a[3] - L.pivot[2]],
        dl = Math.hypot(d[0], d[1], d[2]);
      if (dl > 1e-6) L.tip = L.pivot.map((v, q) => v + (d[q] / dl) * L.len);
    }
    if (!L.tip) L.tip = [L.pivot[0], L.pivot[1] + L.len, L.pivot[2]];
    if (!L.spine) {
      L.spine = axis(G.list[0], G.list[1], [L.pivot, L.tip]);
      L.spine.limb = L;
    }
  }
}

function table(L, steps) {
  const t = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i++) t[i] = travel(L, i / steps);
  return t;
}
function write(M, steps, fq) {
  const W = M.W,
    vl = M.vl,
    vs = M.vs,
    tabs = M.limbs.map((L) => table(L, steps)),
    codes = Float32Array.from(M.limbs.map((L) => L.code));
  const ws = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i++) ws[i] = 2 + (0.2 * i) / steps;
  for (let v = 0; v < M.nv; v++) {
    const k = vl[v];
    if (k < 0) continue;
    const o = v * 4,
      i = (vs[v] * steps + 0.5) | 0;
    W[o] = tabs[k][i];
    W[o + 1] = codes[k];
    W[o + 3] = ws[i];
    if (fq) W[o + 2] = W[o + 2] > 0 ? Math.max(1, Math.round(W[o + 2] * fq)) / fq : 0;
  }
}
function distinct(M, steps, fq, limit) {
  const seen = new Set(),
    W = M.W;
  for (let v = 0; v < M.nv; v++) {
    const k = M.vl[v];
    if (k < 0) continue;
    const z = W[v * 4 + 2],
      f = z > 0 ? Math.max(1, Math.round(z * fq)) : 0;
    seen.add((k * 128 + ((M.vs[v] * steps + 0.5) | 0)) * 64 + Math.min(63, f));
    if (seen.size > limit) return seen.size;
  }
  return seen.size;
}

function family(G) {
  if (G.cls) return FAM[G.cls];
  if (/fern|palm|frond/.test(G.name)) return F_FROND;
  const l = G.list,
    n = l.length / 2;
  if (n < 60 || !G.leaf) return F_NONE;
  let long = 0,
    small = 0;
  for (let i = 0; i < n; i++) {
    const M = l[i * 2],
      c = l[i * 2 + 1];
    if (M.role[c] === R_STEM && M.a1[c] - M.a0[c] > 0.4 && ext(M, c) * G.sc > 0.15) long++;
    else if (ext(M, c) * G.sc < 0.25) small++;
  }
  return long >= 3 && small > 15 * long && small > 0.9 * (n - long) ? F_FROND : F_NONE;
}

export function articulate(parts, ctx) {
  const t0 = performance.now();
  const stats = { ms: 0, meshes: 0, plants: 0, kept: 0, limbs: 0, kinds: {}, verts: 0, total: 0, errors: 0 };
  const users = new Map();
  for (const p of parts) {
    const w = p?.geometry?.wind;
    if (w) {
      const a = users.get(w);
      if (a) a.push(p);
      else users.set(w, [p]);
    }
  }
  const meshes = [],
    done = new Set();
  const later = [];
  let blooms = 0;
  for (const p of parts) {
    if (!eligible(p, ctx)) continue;
    if (p.mat === 'bark') {
      later.push(p);
      continue;
    }
    const g = p.geometry;
    let W = g.wind;
    if (done.has(W)) continue;
    const us = users.get(W);
    if (us.length > 1) {
      const same = us.every(
        (q) => q.geometry.position === g.position && q.geometry.index === g.index && eligible(q, ctx),
      );
      if (!same) {
        g.wind = W = W instanceof Float32Array ? new Float32Array(W) : Float32Array.from(W);
      }
    }
    done.add(W);
    try {
      const fl = p.mat === 'hrBloom',
        M = pieces(p, fl ? 100000 + blooms : meshes.length - blooms);
      if (M) {
        meshes.push(M);
        if (fl) blooms++;
      }
    } catch (e) {
      stats.errors++;
      stats.error = String((e && e.stack) || e);
    }
  }
  const want = new Set();
  for (const M of meshes) if (!M.inst) for (let c = 0; c < M.nc; c++) if (M.cls[c] === 13) want.add(M.key[c]);
  if (want.size)
    for (const p of later) {
      const g = p.geometry;
      if (p.instances || done.has(g.wind)) continue;
      if (users.get(g.wind).length > 1)
        g.wind = g.wind instanceof Float32Array ? new Float32Array(g.wind) : Float32Array.from(g.wind);
      done.add(g.wind);
      try {
        const M = pieces(p, meshes.length - blooms, want);
        if (M) meshes.unshift(M);
      } catch (e) {
        stats.errors++;
        stats.error = String((e && e.stack) || e);
      }
    }
  const split = [];
  for (const G of groups(meshes)) {
    stats.total += G.n;
    if (G.mx <= 0.005) continue;
    if (G.cls === 12 || /fig/i.test(G.name)) {
      const I = G.list[0].p.instances;
      let held = !G.inst && nearDrop(clamp(DROP[0], G.lo[0], G.hi[0]), clamp(DROP[1], G.lo[2], G.hi[2]));
      if (I) for (let i = 0; i + 15 < I.length && !held; i += 16) held = nearDrop(I[i + 3], I[i + 11]);
      if (held) {
        stats.kept++;
        continue;
      }
    }
    const fam = family(G);
    let ok = false;
    try {
      const single = G.inst && /fernlace|palmmech/.test(G.name);
      if (G.list[0].p.mat === 'hrBloom') ok = flowers(G);
      else if (G.inst && /figform/.test(G.name)) ok = whole(G, TWIG);
      else if (G.cls === 3) ok = fans(G);
      else if (fam === F_FROND) ok = fronds(G, single);
      else if (fam === F_BROAD || fam === F_HERB || (fam === F_TWIG && !G.bark)) ok = branches(G, fam);
      else if (fam === F_VINE) ok = vines(G);
      else if (fam === F_STRAP)
        ok = G.cls === 16 ? straps(G, STEM) : G.cls === 18 ? straps(G, FROND, 0.07) : straps(G, FROND);
      if (!ok && G.list[0].p.mat !== 'hrBloom') ok = fallback(G, fam);
      if (ok && ctx && ctx.draftRig) {
        settle(G);
        split.push(G);
      }
    } catch (e) {
      stats.errors++;
      stats.error = G.name + ': ' + String((e && e.stack) || e);
    }
    if (ok) {
      stats.plants++;
      for (const L of G.limbs) {
        if (L.still) continue;
        stats.limbs++;
        stats.kinds[KIND[L.kind]] = (stats.kinds[KIND[L.kind]] || 0) + 1;
      }
    } else stats.kept++;
  }
  if (ctx && ctx.draftRig) {
    for (const M of meshes)
      if (M.vl) {
        stats.meshes++;
        stats.verts += M.touched;
      }
    stats.ms = Math.round(performance.now() - t0);
    return { meshes, plants: split, parts, stats };
  }
  for (const M of meshes) {
    if (!M.vl) continue;
    let steps = 48,
      fq = 0;
    if (M.inst) {
      steps = 32;
      fq = 16;
      for (const [s, f] of [
        [32, 16],
        [32, 8],
        [24, 8],
        [16, 6],
        [12, 4],
        [8, 3],
      ]) {
        steps = s;
        fq = f;
        if (distinct(M, s, f, 3600) <= 3600) break;
      }
    }
    write(M, steps, fq);
    stats.meshes++;
    stats.verts += M.touched;
    M.vl = M.vs = null;
  }
  stats.ms = Math.round(performance.now() - t0);
  return { parts, stats };
}
