import { buildLedgeMesh } from './ledge.js';
let WORLD = {};
try {
  WORLD = await import('./world.js');
} catch (e) {
  WORLD = {};
}

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(i, j, s = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const NT = new Float32Array(4096);
for (let i = 0; i < 4096; i++) NT[i] = hash(i, 77, 5) * 2 - 1;
function n3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = (i * 57 + j * 113 + k * 311) & 4095,
    b = (a + 57) & 4095,
    c = (a + 113) & 4095,
    d = (a + 170) & 4095;
  const e = (a + 311) & 4095,
    f = (a + 368) & 4095,
    g = (a + 424) & 4095,
    h = (a + 481) & 4095;
  const p = NT[a] + (NT[b] - NT[a]) * u,
    q = NT[c] + (NT[d] - NT[c]) * u,
    r = NT[e] + (NT[f] - NT[e]) * u,
    s = NT[g] + (NT[h] - NT[g]) * u;
  const m = p + (q - p) * v,
    n = r + (s - r) * v;
  return m + (n - m) * w;
}
function rng(seed) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r();
  r.range = (a, b) => a + (b - a) * r();
  r.g = () => (r() + r() + r() + r() - 2) * 1.73;
  r.s = () => r() * 2 - 1;
  return r;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function box(c, ax, ay, az, hx, hy, hz, tag) {
  const A = [ax, ay, az],
    H = [hx, hy, hz],
    F = [];
  for (let i = 0; i < 3; i++)
    for (const s of [1, -1]) {
      const n = mul(A[i], s),
        u = A[(i + 1) % 3],
        v = A[(i + 2) % 3],
        hu = H[(i + 1) % 3],
        hv = H[(i + 2) % 3];
      const o = add(c, n, H[i]);
      let p = [
        add(add(o, u, -hu), v, -hv),
        add(add(o, u, hu), v, -hv),
        add(add(o, u, hu), v, hv),
        add(add(o, u, -hu), v, hv),
      ];
      if (s < 0) p.reverse();
      F.push({ n, d: dot(n, o), p, t: typeof tag === 'function' ? tag(i, s) : tag });
    }
  return F;
}
const cloneS = (S) => S.map((f) => ({ n: f.n, d: f.d, p: f.p, t: f.t, r: f.r }));

function cut(S, n, d, tag) {
  const out = [],
    cap = [];
  let any = false;
  const eps = 1e-6;
  for (const f of S) {
    const P = f.p,
      m = P.length,
      Q = [];
    let prev = P[m - 1],
      dp = dot(n, prev) - d;
    for (let i = 0; i < m; i++) {
      const cur = P[i],
        dc = dot(n, cur) - d;
      if (dp > eps !== dc > eps) {
        const t = dp / (dp - dc),
          x = [prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t, prev[2] + (cur[2] - prev[2]) * t];
        Q.push(x);
        cap.push(x);
      }
      if (dc <= eps) Q.push(cur);
      else any = true;
      prev = cur;
      dp = dc;
    }
    if (Q.length >= 3)
      out.push(Q.length === m && Q.every((q, i) => q === P[i]) ? f : { n: f.n, d: f.d, p: Q, t: f.t, r: f.r });
  }
  if (!any) return S;
  if (out.length < 3 || cap.length < 3) return null;
  let c = [0, 0, 0];
  for (const q of cap) c = add(c, q);
  c = mul(c, 1 / cap.length);
  const u = norm(sub(cap[0], c)),
    v = cross(n, u);
  const pts = cap
    .map((q) => {
      const r = sub(q, c);
      return [Math.atan2(dot(r, v), dot(r, u)), q];
    })
    .sort((a, b) => a[0] - b[0]);
  const P = [];
  for (const [, q] of pts) {
    const l = P[P.length - 1];
    if (!l || Math.abs(l[0] - q[0]) + Math.abs(l[1] - q[1]) + Math.abs(l[2] - q[2]) > 1e-5) P.push(q);
  }
  if (P.length > 2) {
    const a = P[0],
      b = P[P.length - 1];
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-5) P.pop();
  }
  if (P.length < 3) return null;
  out.push({ n, d, p: P, t: tag });
  return out;
}
const cutAt = (S, n, at, tag) => {
  if (!S) return S;
  const r = cut(S, n, dot(n, at), tag);
  return r || S;
};

const inside = (S, x) => {
  let m = -1e9;
  for (const f of S) {
    const v = dot(f.n, x) - f.d;
    if (v > m) m = v;
  }
  return m;
};
function xform(S, M, o) {
  const R = (q) => [
    M[0][0] * q[0] + M[1][0] * q[1] + M[2][0] * q[2],
    M[0][1] * q[0] + M[1][1] * q[1] + M[2][1] * q[2],
    M[0][2] * q[0] + M[1][2] * q[1] + M[2][2] * q[2],
  ];
  return S.map((f) => {
    const n = R(f.n);
    return { n, d: f.d + dot(n, o), p: f.p.map((q) => add(R(q), o)), t: f.t, r: f.r };
  });
}

function edgesOf(S) {
  const key = (q) => Math.round(q[0] * 2000) + ',' + Math.round(q[1] * 2000) + ',' + Math.round(q[2] * 2000);
  const map = new Map(),
    out = [];
  S.forEach((f, fi) => {
    const P = f.p;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        ka = key(a),
        kb = key(b);
      if (ka === kb) continue;
      const k = ka < kb ? ka + '|' + kb : kb + '|' + ka,
        o = map.get(k);
      if (o) out.push({ a, b, f: o.f, g: fi, len: len(sub(a, b)) });
      else map.set(k, { f: fi });
    }
  });
  return out;
}

function bevel(S, radius, segs = 2, minLen = 0.05) {
  const E = edgesOf(S).filter((e) => e.len > minLen && dot(S[e.f].n, S[e.g].n) < 0.94);
  const jobs = [];
  for (const e of E) {
    const A = S[e.f],
      B = S[e.g],
      r = radius(A, B, e);
    if (r > 0.004) jobs.push({ e, A, B, r });
  }
  jobs.sort((a, b) => b.r - a.r);
  let out = S;
  for (const { e, A, B, r } of jobs) {
    const c = dot(A.n, B.n);
    if (c < -0.7) continue;
    const C = add(e.a, add(A.n, B.n), -r / (1 + c));
    const axis = norm(sub(e.b, e.a));
    const k = r < 0.04 ? 1 : r < 0.12 ? Math.min(2, segs) : segs;
    const fil = { C, axis, A: A.n, B: B.n, r };
    const tag = { ...(A.t || {}), fil, parent: A.t, parentB: B.t };
    for (let i = 0; i < k; i++) {
      const t = (i + 0.5) / k,
        n = norm(add(mul(A.n, 1 - t), B.n, t));
      const ang = Math.acos(clamp(c, -1, 1)) / k;
      const d = dot(n, C) + r;
      const res = cut(out, n, d, tag);
      if (res) out = res;
    }
  }
  return out;
}

const VS = 8;
class MeshBuf {
  constructor() {
    this.cap = 1 << 16;
    this.alloc(this.cap);
    this.nv = 0;
    this.I = new Uint32Array(1 << 18);
    this.ni = 0;
  }
  alloc(c) {
    const b = new ArrayBuffer(c * VS * 4);
    if (this.buf) new Uint8Array(b).set(new Uint8Array(this.buf));
    this.buf = b;
    this.f = new Float32Array(b);
    this.u = new Uint32Array(b);
    this.cap = c;
  }
  v(x, y, z, nx, ny, nz, s, t, a0, a1, a2, a3, id) {
    if (this.nv >= this.cap) this.alloc(this.cap * 2);
    const o = this.nv * VS,
      f = this.f,
      u = this.u;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = z;
    u[o + 3] =
      ((Math.round(nx * 127) & 255) | ((Math.round(ny * 127) & 255) << 8) | ((Math.round(nz * 127) & 255) << 16)) >>> 0;
    f[o + 4] = s;
    f[o + 5] = t;
    u[o + 6] = ((sat(a0) * 255) | ((sat(a1) * 255) << 8) | ((sat(a2) * 255) << 16) | ((sat(a3) * 255) << 24)) >>> 0;
    u[o + 7] = id;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
}

function frameOf(n, world) {
  if (world && n[1] > 0.75)
    return [
      [1, 0, 0],
      [0, 0, 1],
    ];
  let t = Math.abs(n[1]) > 0.97 ? [1, 0, 0] : norm([n[2], 0, -n[0]]);
  t = norm(add(t, n, -dot(t, n)));
  return [t, cross(n, t)];
}

function tessellate(S, step, skip) {
  const P = [],
    map = new Map(),
    T = [],
    TF = [];
  const vid = (q) => {
    const k =
      (Math.round(q[0] * 4000) * 73856093) ^
      (Math.round(q[1] * 4000) * 19349663) ^
      (Math.round(q[2] * 4000) * 83492791);
    let i = map.get(k);
    if (
      i !== undefined &&
      Math.abs(P[i * 3] - q[0]) + Math.abs(P[i * 3 + 1] - q[1]) + Math.abs(P[i * 3 + 2] - q[2]) < 2e-3
    )
      return i;
    i = P.length / 3;
    P.push(q[0], q[1], q[2]);
    map.set(k, i);
    return i;
  };
  S.forEach((f, fi) => {
    if (skip && skip(f)) return;
    const ids = [];
    for (const q of f.p) {
      const i = vid(q);
      if (ids[ids.length - 1] !== i) ids.push(i);
    }
    if (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
    if (ids.length < 3) return;
    const L2 = (a, b) => {
      const x = P[a * 3] - P[b * 3],
        y = P[a * 3 + 1] - P[b * 3 + 1],
        z = P[a * 3 + 2] - P[b * 3 + 2];
      return x * x + y * y + z * z;
    };
    while (ids.length > 3) {
      let best = 0,
        bl = 1e18;
      const m = ids.length;
      for (let i = 0; i < m; i++) {
        const l = L2(ids[(i + m - 1) % m], ids[(i + 1) % m]);
        if (l < bl) {
          bl = l;
          best = i;
        }
      }
      T.push(ids[(best + m - 1) % m], ids[best], ids[(best + 1) % m]);
      TF.push(fi);
      ids.splice(best, 1);
    }
    T.push(ids[0], ids[1], ids[2]);
    TF.push(fi);
  });
  let tri = T,
    tf = TF;
  if (step > 0) {
    const s2 = step * step;
    for (let pass = 0; pass < 7; pass++) {
      const mid = new Map();
      const ek = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
      const split = (a, b) => {
        const k = ek(a, b);
        let m = mid.get(k);
        if (m !== undefined) return m;
        const x = P[a * 3] - P[b * 3],
          y = P[a * 3 + 1] - P[b * 3 + 1],
          z = P[a * 3 + 2] - P[b * 3 + 2];
        if (x * x + y * y + z * z <= s2) {
          mid.set(k, -1);
          return -1;
        }
        m = P.length / 3;
        P.push((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2);
        mid.set(k, m);
        return m;
      };
      const nt = [],
        nf = [];
      let any = false;
      for (let i = 0; i < tf.length; i++) {
        let a = tri[i * 3],
          b = tri[i * 3 + 1],
          c = tri[i * 3 + 2];
        const f = tf[i];
        let ab = split(a, b),
          bc = split(b, c),
          ca = split(c, a);
        const cnt = (ab >= 0) + (bc >= 0) + (ca >= 0);
        if (!cnt) {
          nt.push(a, b, c);
          nf.push(f);
          continue;
        }
        any = true;
        if (cnt === 3) {
          nt.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
          nf.push(f, f, f, f);
          continue;
        }
        if (cnt === 1) {
          if (bc >= 0) {
            [a, b, c, ab] = [b, c, a, bc];
          } else if (ca >= 0) {
            [a, b, c, ab] = [c, a, b, ca];
          }
          nt.push(a, ab, c, ab, b, c);
          nf.push(f, f);
          continue;
        }
        if (ab < 0) {
          [a, b, c, ab, bc] = [b, c, a, bc, ca];
        } else if (bc < 0) {
          [a, b, c, ab, bc] = [c, a, b, ca, ab];
        }
        nt.push(ab, b, bc, a, ab, bc, a, bc, c);
        nf.push(f, f, f);
      }
      tri = nt;
      tf = nf;
      if (!any || tf.length > 6000) break;
    }
  }
  return { P, T: tri, TF: tf };
}

function emit(M, S, o) {
  const { P, T, TF } = tessellate(S, o.step || 0, o.skip);
  const nv = P.length / 3;
  if (!TF.length) return;
  const Q = o.disp ? new Float64Array(P.length) : P;
  const cav = new Float32Array(nv);
  if (o.disp)
    for (let i = 0; i < nv; i++) {
      const r = o.disp(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      Q[i * 3] = P[i * 3] + r[0];
      Q[i * 3 + 1] = P[i * 3 + 1] + r[1];
      Q[i * 3 + 2] = P[i * 3 + 2] + r[2];
      cav[i] = r[3] || 0;
    }
  const key = new Map(),
    vn = [],
    vf = [],
    vv = [],
    idx = new Uint32Array(T.length);
  for (let t = 0; t < TF.length; t++) {
    const f = TF[t],
      a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      c = T[t * 3 + 2] * 3;
    const ux = Q[b] - Q[a],
      uy = Q[b + 1] - Q[a + 1],
      uz = Q[b + 2] - Q[a + 2],
      wx = Q[c] - Q[a],
      wy = Q[c + 1] - Q[a + 1],
      wz = Q[c + 2] - Q[a + 2];
    const nx = uy * wz - uz * wy,
      ny = uz * wx - ux * wz,
      nz = ux * wy - uy * wx;
    for (let k = 0; k < 3; k++) {
      const v = T[t * 3 + k],
        kk = v * 1024 + f;
      let j = key.get(kk);
      if (j === undefined) {
        j = vv.length;
        key.set(kk, j);
        vv.push(v);
        vf.push(f);
        vn.push(0, 0, 0);
      }
      vn[j * 3] += nx;
      vn[j * 3 + 1] += ny;
      vn[j * 3 + 2] += nz;
      idx[t * 3 + k] = j;
    }
  }
  let sm = null;
  if (S.some((f) => f.t && f.t.sm)) {
    sm = new Map();
    for (let j = 0; j < vv.length; j++) {
      const t = S[vf[j]].t;
      if (!t || !t.sm) continue;
      const k = vv[j] * 64 + t.sm;
      let a = sm.get(k);
      if (!a) sm.set(k, (a = [0, 0, 0]));
      a[0] += vn[j * 3];
      a[1] += vn[j * 3 + 1];
      a[2] += vn[j * 3 + 2];
    }
  }
  const frames = S.map((f) => {
    const t = f.t || {};
    const n = t.fil ? (dot(t.fil.A, f.n) > dot(t.fil.B, f.n) ? t.fil.A : t.fil.B) : f.n;
    return frameOf(t.fn || n, o.world);
  });
  const base = M.nv,
    aoC = new Map();
  for (let j = 0; j < vv.length; j++) {
    const v = vv[j],
      f = S[vf[j]],
      t = f.t || {},
      x = Q[v * 3],
      y = Q[v * 3 + 1],
      z = Q[v * 3 + 2];
    let n;
    if (t.sm && sm) n = norm(sm.get(v * 64 + t.sm));
    else if (t.fil) {
      const F = t.fil,
        r = sub([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], F.C);
      n = norm(add(r, F.axis, -dot(r, F.axis)));
      if (dot(n, f.n) < 0.5) n = f.n;
    } else if (o.disp) {
      n = norm([vn[j * 3], vn[j * 3 + 1], vn[j * 3 + 2]]);
      if (dot(n, f.n) < 0.3) n = f.n;
    } else n = f.n;
    const [fu, fw] = frames[vf[j]],
      q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    const isTop = o.world && fu[0] === 1 && fu[1] === 0 && fu[2] === 0 && fw[2] === 1;
    const fo = isTop ? [0, 0] : t.off || o.off || [0, 0];
    let ao = aoC.get(v);
    if (ao === undefined) {
      ao = o.ao ? o.ao(x, y, z, n) : 1;
      aoC.set(v, ao);
    }
    const tag = t.fil ? t.parent || {} : t;
    const age = t.fil ? Math.max((t.parent || {}).age ?? 1, (t.parentB || {}).age ?? 1) : (tag.age ?? 1);
    M.v(
      x,
      y,
      z,
      n[0],
      n[1],
      n[2],
      dot(fu, q) + fo[0],
      dot(fw, q) + fo[1],
      ao * (1 - 0.5 * sat(cav[v])),
      age,
      isTop ? 1 : 0,
      tag.wear ?? 0.5,
      o.id,
    );
  }
  for (let i = 0; i < idx.length; i += 3) M.tri(base + idx[i], base + idx[i + 1], base + idx[i + 2]);
}

function jointFrame(G, dx, dz, R, pull = 0.75) {
  const a = Math.atan2(dz, dx);
  let best = a,
    bd = 9,
    set = 0;
  G.sets.forEach((s, i) => {
    for (const o of [Math.PI / 2, -Math.PI / 2]) {
      const c = s + o,
        d = Math.abs(Math.atan2(Math.sin(c - a), Math.cos(c - a)));
      if (d < bd) {
        bd = d;
        best = c;
        set = i;
      }
    }
  });
  const diff = Math.atan2(Math.sin(best - a), Math.cos(best - a));
  const fa = a + diff * pull;
  const other = G.sets[1 - set];
  return { fa, other, set, off: diff };
}

function fragment(G, R, x, z, s, yaw, o = {}) {
  const slab = o.slab ?? R() < 0.5;
  const hx = s / 2,
    hz = hx * R.range(0.45, 0.95),
    hy = hx * (slab ? R.range(0.18, 0.38) : R.range(0.45, 0.8));
  const age = o.age ?? R.range(0.3, 0.9);
  let S = box([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], hx * 1.3, hy * 1.3, hz * 1.3, { age, k: 'side' });
  const jit = (n, a) => norm([n[0] + R.g() * a, n[1] + R.g() * a, n[2] + R.g() * a]);
  S = cutAt(S, jit([0, 1, 0], 0.1), [0, hy, 0], { age, k: 'top', wear: 0.7 });
  S = cutAt(S, jit([0, -1, 0], 0.1), [0, -hy, 0], { age, k: 'bot' });
  const sides = [
    [1, 0, 0, hx],
    [-1, 0, 0, hx],
    [0, 0, 1, hz],
    [0, 0, -1, hz],
  ];
  for (const [a, b, c, h] of sides)
    S = cutAt(S, jit([a, b, c], 0.3), [a * h, 0, c * h], { age: age * R.range(0.5, 1), k: 'side', wear: 0.4 });
  const nc = 3 + ((R() * 3) | 0);
  for (let i = 0; i < nc; i++) {
    const n = norm([R.s(), R.range(-0.3, 1), R.s()]);
    const ext = Math.abs(n[0]) * hx + Math.abs(n[1]) * hy + Math.abs(n[2]) * hz;
    S = cutAt(S, n, mul(n, ext * R.range(0.55, 0.8)), { age: age * R.range(0.3, 0.9), k: 'chip', wear: 0.3 });
  }
  if (s > 0.35)
    S = bevel(
      S,
      (A, B) =>
        A.t.k === 'bot' || B.t.k === 'bot'
          ? 0
          : s * 0.05 * Math.min(A.t.age, B.t.age) * (A.t.k === 'top' || B.t.k === 'top' ? 1.3 : 0.6),
      s > 0.8 ? 2 : 1,
      s * 0.15,
    );
  const e = Math.max(0.2, hx);
  const gx = (G.H(x + e, z) - G.H(x - e, z)) / (2 * e),
    gz = (G.H(x, z + e) - G.H(x, z - e)) / (2 * e);
  const tilt = o.tilt ?? 0.12;
  const up = norm([-gx * 0.8 + R.g() * tilt + (o.tx || 0), 1, -gz * 0.8 + R.g() * tilt + (o.tz || 0)]);
  let ax = [Math.cos(yaw), 0, Math.sin(yaw)];
  const az = norm(cross(ax, up));
  ax = cross(up, az);
  const bury = o.bury ?? R.range(0.15, 0.45);
  const y = G.H(x, z) + hy * (1 - 2 * bury) - 0.02;
  return { S: xform(S, [ax, up, az], [x, y, z]), size: s, c: [x, y, z], h: hy * 2 };
}

function emitDebris(G, M, group, pieces, info, amount = 1) {
  const { site, W, F } = group,
    R = rng(site.seed + 4242);
  let src = group.shed;
  if (!src.length && R() < 0.5 * amount) src = [{ u: R.s() * site.L * 0.3, f: 0.5, vol: 0.2, size: site.H * 0.6 }];
  const keepK = amount * (site.shore > 0.5 ? 0.45 : 1);
  const placed = [];
  let budget = Math.round(8 * keepK * (site.detail > 0.7 ? 1.5 : site.detail > 0.3 ? 0.8 : 0.4));
  const order = src
    .slice()
    .sort((a, b) => b.vol - a.vol)
    .slice(0, 2);
  for (const s of src.length ? order : []) {
    if (budget <= 0) break;
    const big = clamp(s.size * R.range(0.45, 0.8), 0.25, 1.2);
    const n = Math.min(budget, 1 + Math.floor(R() * 5 * keepK + Math.min(3, s.vol * 2)));
    const spread = 0.3 + big * 0.7;
    for (let i = 0; i < n; i++) {
      const sz =
        i === 0 && R() < 0.7 ? big : clamp(0.1 * Math.pow(1 - R() * 0.97, -0.6) * (0.7 + big * 0.6), 0.08, big * 0.8);
      if (sz < (site.detail > 0.7 ? 0.1 : site.detail > 0.3 ? 0.25 : 0.5)) continue;
      const dist = 0.25 + sz * 0.5 + Math.abs(R.g()) * (0.3 + site.H * 0.6) * (i === 0 ? 0.5 : 1);
      const u = s.u + R.g() * spread;
      let f = s.f + dist,
        p = W(u, f);
      let k = 0;
      for (; k < 10; k++) {
        const hit = group.inside(u, f - sz * 0.4);
        if (!hit) break;
        f += 0.3;
        p = W(u, f);
      }
      if (k === 10) continue;
      if (!G.free(p[0], p[2], sz * 0.5)) continue;
      if (G.H(p[0], p[2]) < -0.5) continue;
      if (G.limit(p[0], p[2]) - G.H(p[0], p[2]) < sz * 0.5) continue;
      if (placed.some((o) => Math.hypot(o[0] - p[0], o[1] - p[2]) < (o[2] + sz) * 0.55)) continue;
      placed.push([p[0], p[2], sz]);
      const yaw = Math.atan2(F[2], F[0]) + Math.PI / 2 + R.g() * (i === 0 ? 0.3 : 0.9);
      const fr = fragment(G, R, p[0], p[2], sz, yaw, { age: R.range(0.35, 0.9), slab: R() < 0.7, tilt: 0.1 });
      const id = pieces.length;
      pieces.push({
        x: p[0],
        y: fr.c[1],
        z: p[2],
        size: sz,
        kind: 1,
        ...info,
        tone: sat(info.tone + R.g() * 0.06),
        moss: info.moss * 0.5,
        seed: R(),
        ax: p[0],
        az: p[2],
        sink: fr.h,
      });
      const gy = G.H(p[0], p[2]);
      emit(M, fr.S, {
        id,
        step: 0,
        world: false,
        off: [R() * 10, R() * 10],
        skip: (f) => f.p.every((q) => q[1] < G.H(q[0], q[2]) - 0.05),
        ao: (x, y, z, nn) =>
          mix(0.45, 1, ss(-0.02, Math.max(0.08, fr.h * 0.6), y - G.H(x, z)) * 0.8 + 0.2 * sat(nn[1] + 0.5)),
      });
      budget--;
    }
  }
  return placed.length;
}

function buildLedge(G, site, M, pieces) {
  const R = rng(site.seed),
    Hat = G.H;
  const { fa, other } = jointFrame(G, site.dx, site.dz, R, site.pull ?? 0.6);
  const F = [Math.cos(fa), 0, Math.sin(fa)],
    U = [F[2], 0, -F[0]];
  let sk = Math.atan2(Math.sin(2 * (other - fa)), Math.cos(2 * (other - fa))) / 2;
  sk = clamp(sk, -0.5, 0.5);
  const skew = Math.tan(sk) * 0.7;
  const wx = (u, f) => site.x + U[0] * u + F[0] * f,
    wz = (u, f) => site.z + U[2] * u + F[2] * f;
  const W = (u, f, y = 0) => [wx(u, f), y, wz(u, f)];
  const g = (u, f) => Hat(wx(u, f), wz(u, f));
  const H = site.H,
    Lh = site.L / 2,
    shore = site.shore || 0,
    det = site.detail || 1;
  const info = G.info(site.x - site.dx * 1.5, site.z - site.dz * 1.5);
  if (site.tone !== undefined) info.tone = site.tone;
  const group = { shed: [], site, F, U, W, g, fronts: [], info };
  const sd = R() * 60,
    nz = (x, k = 0) => n3(x, sd + k * 7.1, k * 3.3 + 0.5);
  const id = pieces.length;
  pieces.push({ x: site.x, y: Hat(site.x, site.z), z: site.z, size: site.L, kind: 0, ...info, seed: R() });
  const uvOff = R() * 30;
  const ceil = (u, f) => G.limit(wx(u, f), wz(u, f));
  const hi = det > 0.7,
    md = det > 0.3;
  const res = hi ? 0.3 : md ? 0.6 : 1.2;
  const dmg = site.damage ?? 0.6,
    dmgC = R.s() * Lh * 0.55,
    dmgW = Lh * R.range(0.3, 0.6);
  const dmgAt = (u) => sat(dmg * (1.3 - Math.abs(u - dmgC) / dmgW));
  const reach = site.flat ? 0 : clamp(H * 2 + 1.5, 2, 5);
  const nC = Math.max(7, Math.ceil(site.L)) | 1,
    mid = nC >> 1,
    cu = (i) => mix(-Lh, Lh, i / (nC - 1)),
    cf = new Array(nC).fill(0);
  const smooth = (a, it) => {
    for (let k = 0; k < it; k++) {
      const b = a.slice();
      for (let i = 0; i < a.length; i++)
        a[i] = (b[Math.max(0, i - 1)] + 2 * b[i] + b[Math.min(a.length - 1, i + 1)]) / 4;
    }
    return a;
  };
  if (!site.flat) {
    const trace = (u, f0, r) => {
      let best = f0,
        bs = -1e9;
      for (let f = f0 - r; f <= f0 + r; f += 0.25) {
        const s = g(u, f - 1) - g(u, f + 1) - Math.abs(f - f0) * 0.1;
        if (s > bs) {
          bs = s;
          best = f;
        }
      }
      return best;
    };
    cf[mid] = trace(0, 0, reach * 0.7);
    for (let i = mid + 1; i < nC; i++) cf[i] = clamp(trace(cu(i), cf[i - 1], 1.2), -reach, reach);
    for (let i = mid - 1; i >= 0; i--) cf[i] = clamp(trace(cu(i), cf[i + 1], 1.2), -reach, reach);
    smooth(cf, 5);
  }
  const tab = (a, u, u0, u1) => {
    const x = clamp((u - u0) / (u1 - u0), 0, 1) * (a.length - 1),
      i = Math.min(a.length - 2, x | 0);
    return mix(a[i], a[i + 1], x - i);
  };
  const line = (u) => tab(cf, u, -Lh, Lh);
  let slope = 0;
  if (!site.flat) {
    for (const q of [-0.5, 0, 0.5]) {
      const u = q * Lh;
      slope += (g(u, line(u) - 2) - g(u, line(u) + 2)) / 12;
    }
    slope = clamp(slope, 0.08, 1.5);
  }
  const vert = (p, n, s, t, age, top) =>
    M.v(
      wx(p[0], p[2]),
      p[1],
      wz(p[0], p[2]),
      U[0] * n[0] + F[0] * n[2],
      n[1],
      U[2] * n[0] + F[2] * n[2],
      s,
      t,
      p[3],
      age,
      top,
      age,
      id,
    );
  const fnorm = (a, b, c) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return cross(e1, e2);
  };
  const grid = (P, age, mode) => {
    const ni = P.length,
      nj = P[0].length,
      base = M.nv,
      N = new Float32Array(ni * nj * 3);
    for (let i = 0; i < ni - 1; i++)
      for (let j = 0; j < nj - 1; j++) {
        const n = fnorm(P[i][j], P[i][j + 1], P[i + 1][j + 1]),
          m = fnorm(P[i][j], P[i + 1][j + 1], P[i + 1][j]);
        for (const k of [i * nj + j, i * nj + j + 1, (i + 1) * nj + j + 1, (i + 1) * nj + j]) {
          N[k * 3] += n[0] + m[0];
          N[k * 3 + 1] += n[1] + m[1];
          N[k * 3 + 2] += n[2] + m[2];
        }
      }
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        const k = i * nj + j,
          p = P[i][j];
        let n = norm([N[k * 3], N[k * 3 + 1], N[k * 3 + 2]]);
        if (!N[k * 3 + 1] && !N[k * 3]) n = [0, 1, 0];
        if (mode === 0) vert(p, n, wx(p[0], p[2]), wz(p[0], p[2]), p[4] ?? age, 1);
        else vert(p, n, p[5] + uvOff, p[1] - p[2] * 0.3, p[4] ?? age, 0);
      }
    for (let i = 0; i < ni - 1; i++)
      for (let j = 0; j < nj - 1; j++) {
        const a = base + i * nj + j,
          b = a + nj;
        M.tri(a, a + 1, b + 1);
        M.tri(a, b + 1, b);
      }
  };
  const quad = (a, b, c, d, age, nOver) => {
    let n = add(fnorm(a, b, c), fnorm(a, c, d));
    const l = len(n);
    if (l < 1e-9) return;
    n = nOver || mul(n, 1 / l);
    const wn = [U[0] * n[0] + F[0] * n[2], n[1], U[2] * n[0] + F[2] * n[2]];
    const top = wn[1] > 0.8;
    let fu, fv;
    if (top) {
      fu = [1, 0, 0];
      fv = [0, 0, 1];
    } else {
      const az = Math.round(Math.atan2(wn[2], wn[0]) / 0.5236) * 0.5236,
        el = Math.round(Math.asin(clamp(wn[1], -1, 1)) / 0.5236) * 0.5236;
      [fu, fv] = frameOf([Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], false);
    }
    const o = top ? 0 : uvOff,
      base = M.nv;
    for (const p of [a, b, c, d]) {
      const w = [wx(p[0], p[2]), p[1], wz(p[0], p[2])];
      vert(p, n, dot(fu, w) + o, dot(fv, w) + o, p[4] ?? age, top ? 1 : 0);
    }
    M.tri(base, base + 1, base + 2);
    M.tri(base, base + 2, base + 3);
  };
  const total = Math.min(site.maxH || 1.8, H);
  const nT =
    site.tiers || (total > 1.1 ? 2 + (R() < 0.4 ? 1 : 0) : total > 0.6 && R() < (shore > 0.5 ? 0.65 : 0.35) ? 2 : 1);
  const lean0 = site.lean ?? (shore > 0.5 ? R.range(0.2, 0.55) : R.range(0.08, 0.35));
  const weights = [];
  let wsum = 0;
  for (let i = 0; i < nT; i++) {
    const w = Math.exp(R.g() * 0.55);
    weights.push(w);
    wsum += w;
  }
  let fTier = site.flat ? 0 : clamp((total / slope) * 0.3, 0.2, 2.0),
    acc = 0;
  for (let tier = 0; tier < nT; tier++) {
    const th = Math.max(0.18, (total * weights[tier]) / wsum);
    acc += weights[tier] / wsum;
    const cutA = tier ? R.range(0, 0.35) : 0,
      cutB = tier ? R.range(0, 0.35) : 0;
    const ua = -Lh + site.L * cutA,
      ub = Lh - site.L * cutB,
      span = ub - ua;
    if (span < 1.5) continue;
    const nom = (u) => line(u) + fTier;
    const dipK = R.range(0.2, 0.5);
    const depth = clamp(
      site.flat ? th * 7 + 2 : (th / Math.max(0.1, slope * (1 - dipK))) * 1.3 + 0.8,
      1.5,
      site.flat ? 9 : site.tight ? 3 : 7,
    );
    const stack = site.flat ? total * (acc - weights[tier] / wsum) : 0;
    const nS = Math.max(4, Math.ceil(span)),
      gs = [],
      gb = [];
    for (let i = 0; i <= nS; i++) {
      const u = mix(ua, ub, i / nS);
      gs.push(g(u, nom(u)));
      gb.push(g(u, nom(u) - depth * 0.6));
    }
    smooth(gs, 3);
    smooth(gb, 3);
    const gS = (u) => tab(gs, u, ua, ub),
      gB = (u) => tab(gb, u, ua, ub);
    const hardK = shore > 0.5 ? 0.4 : 1,
      hardA = R() < 0.4 * hardK,
      hardB = !hardA && R() < 0.5 * hardK;
    const endA = hardA ? 0.01 : clamp(span * R.range(0.15, 0.4), 1, 6),
      endB = hardB ? 0.01 : clamp(span * R.range(0.12, 0.35), 1, 5);
    const env = (u) => {
      const a = sat((u - ua) / endA),
        b = sat((ub - u) / endB);
      const e = Math.min(a, b);
      return (hardA && a < b) || (hardB && b < a) ? 0.55 + 0.45 * sat(Math.min(u - ua, ub - u) / 2) : Math.pow(e, 0.8);
    };
    const P = [];
    {
      let u = ua;
      const mean = clamp(1.0 + th * 3.5, 1.3, 4.5) * (site.segK || 1);
      while (u < ub - 0.01) {
        let w = clamp(
          mean * Math.exp(R.g() * 0.8) * (1.25 - 0.8 * dmgAt(u + mean * 0.4)),
          Math.max(0.5, res * 1.2),
          mean * 3,
        );
        if (ub - u - w < Math.max(0.6, mean * 0.4)) w = ub - u;
        P.push({ u0: u, u1: u + w });
        u += w;
      }
    }
    let drift = R.g() * 0.2,
      prev = null;
    for (const q of P) {
      const w = q.u1 - q.u0,
        uc = (q.u0 + q.u1) / 2,
        dm = dmgAt(uc);
      q.dm = dm;
      q.uc = uc;
      q.brk = !!prev && R() < 0.45 + dm * 0.6;
      let jog = 0;
      if (q.brk)
        jog =
          (R() < 0.65 ? -1 : 1) *
          clamp(0.12 * Math.pow(1 - R() * 0.93, -0.8), 0.1, 1.2) *
          (0.6 + th) *
          (0.6 + dm * 0.8);
      drift = clamp(drift * 0.7 + jog, -(0.6 + th * 1.5), 0.4 + th * 0.6);
      q.f0 = prev ? prev.f1 + (q.brk ? clamp(nom(q.u0) + drift - prev.f1, -1.5, 1.2) : 0) : nom(q.u0) + drift;
      const turn = R.g() * (0.05 + 0.15 * dm) + (R() < 0.15 + dm * 0.3 ? R.s() * 0.5 : 0);
      q.f1 = clamp(
        mix(q.f0 + nom(q.u1) - nom(q.u0), nom(q.u1) + drift, 0.5) + turn * Math.min(w, 3),
        nom(q.u1) - 1 - th * 1.5,
        nom(q.u1) + 0.6 + th,
      );
      q.k = q.brk || !prev ? clamp(R.range(0.75, 1.2) - (jog < 0 ? 0.25 * dm + R() * 0.2 : 0), 0.45, 1.3) : prev.k;
      q.lean = q.brk || !prev ? clamp(lean0 * R.range(0.3, 1.8) + (R() < 0.15 ? 0.5 : 0), 0.03, 1.1) : prev.lean;
      q.age = q.brk && dm > 0.3 && R() < 0.7 ? R.range(0.2, 0.55) : R.range(0.75, 1);
      q.cleft = q.brk && md && R() < 0.2 + dm * 0.45 ? R.range(0.03, 0.1) * (0.8 + th) : 0;
      q.cl = R.range(0.6, 2.2) * (0.7 + th * 0.6);
      q.bev = (0.03 + 0.12 * th) * R.range(0.4, 1.8) * (q.age < 0.6 ? 0.35 : 1);
      q.sub =
        th > 0.45 && md && R() < 0.2 + dm * 0.4 ? { t: R.range(0.35, 0.65), d: R.range(0.08, 0.3) * (0.6 + th) } : null;
      q.tu = q.brk ? R.g() * 0.06 : 0;
      if (q.brk && jog < -0.15)
        group.shed.push({
          u: uc,
          f: Math.max(q.f0, prev.f1) + 0.3,
          vol: w * th * -jog,
          size: Math.min(w * 0.8, th * 1.4 + 0.15),
        });
      prev = q;
    }
    const thick = (q, u) => th * q.k * env(u) * (0.8 + 0.3 * nz(u * 0.25, tier + 3));
    const yLipN = (q, u) => gS(u) + stack + thick(q, u) + q.tu * (u - q.uc);
    const depthAt = (u) => depth * (0.65 + 0.35 * (nz(u * 0.35, tier + 7) * 0.5 + 0.5) + 0.15 * nz(u * 1.3, 11));
    const surf = (q, u, f) => {
      const back = nom(u) - f,
        gy = g(u, f),
        D = depthAt(u);
      const rise = site.flat ? -0.02 : Math.max(0, (gB(u) - gS(u)) / (depth * 0.6)) * dipK;
      let y = yLipN(q, u) + rise * back;
      y += (n3(u * 0.5 + sd, f * 0.5, tier * 3.1) * 0.035 + n3(u * 1.7, f * 1.7 + sd, 5.5) * 0.012) * (0.6 + th);
      const t = sat(back / D);
      const hold = Math.max(y, gy + 0.03 * (1 - t));
      y = mix(hold, gy - 0.2, ss(site.flat ? 0.1 : 0.45, 1, t));
      const e = env(u);
      if (e < 1 && !(hardA && u - ua < ub - u) && !(hardB && ub - u < u - ua)) y = mix(gy - 0.2, y, sat(e * 2.5));
      y = Math.min(y, gy + total * 1.25 + 0.15);
      const c = ceil(u, f);
      if (y > c) y = Math.max(gy - 0.2, c);
      return y;
    };
    const nRows = hi ? 8 : md ? 5 : 3;
    for (let r = 0; r < P.length; r++) {
      const q = P[r],
        nx = P[r + 1],
        pv = P[r - 1];
      const w = q.u1 - q.u0;
      const pts = [[q.u0, q.f0]];
      const facet = (hi ? 0.5 : md ? 0.9 : 2.0) * (1.6 - q.dm);
      let u = q.u0;
      while (true) {
        u += facet * Math.exp(R.g() * 0.6) + 0.1;
        if (u > q.u1 - facet * 0.5) break;
        const t = (u - q.u0) / w,
          base = mix(q.f0, q.f1, t);
        const amp = (0.04 + 0.12 * th) * (0.5 + q.dm * 1.5);
        let o = R.g() * amp;
        if (R() < 0.08 + 0.3 * q.dm) o -= R.range(0.1, 0.35) * (0.5 + th);
        pts.push([u, base + o * Math.sin(Math.PI * t) * 1.2 + o * 0.3]);
      }
      pts.push([q.u1, q.f1]);
      if (pts.length > 2 || w > 0.8) {
        if ((q.brk || (r === 0 && hardA)) && R() < 0.6) {
          const c = Math.min(w * 0.3, R.range(0.1, 0.5) * (0.6 + th));
          pts[0] = [q.u0, q.f0 - c];
          if (pts.length < 3 || pts[1][0] > q.u0 + c * 1.3) pts.splice(1, 0, [q.u0 + c, mix(q.f0, q.f1, c / w)]);
        }
        if (((nx && nx.brk) || (!nx && hardB)) && R() < 0.6) {
          const c = Math.min(w * 0.3, R.range(0.1, 0.5) * (0.6 + th)),
            L_ = pts.length - 1;
          pts[L_] = [q.u1, q.f1 - c];
          if (pts[L_ - 1][0] < q.u1 - c * 1.3) pts.splice(L_, 0, [q.u1 - c, mix(q.f0, q.f1, 1 - c / w)]);
        }
      }
      const S = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, fa_] = pts[i],
          [b, fb] = pts[i + 1],
          n = Math.max(1, Math.ceil((b - a) / (res * 1.5)));
        for (let k = 0; k < n; k++) S.push({ u: mix(a, b, k / n), f: mix(fa_, fb, k / n), corner: k === 0 });
      }
      S.push({ u: q.u1, f: pts[pts.length - 1][1], corner: true });
      const gapL = q.cleft,
        gapR = nx ? nx.cleft : 0;
      const top = [],
        cols = [];
      const D = depth * 1.15;
      for (let i = 0; i < S.length; i++) {
        const s = S[i],
          t01 = (s.u - q.u0) / w;
        const shift = (back) =>
          (gapL ? gapL * 0.5 * (1 - ss(0, q.cl, back)) * (1 - t01) : 0) -
          (gapR ? gapR * 0.5 * (1 - ss(0, nx.cl, back)) * t01 : 0);
        const fN = nom(s.u);
        let yl = surf(q, s.u, s.f);
        const gF = Math.min(g(s.u, s.f + 0.15), g(s.u, s.f + 0.15 + q.lean * th));
        let hgt = Math.max(0.02, yl - gF);
        const bev = Math.min(q.bev, hgt * 0.35);
        const col = [];
        const fEnd = Math.min(fN - D, s.f - 0.8),
          fStart = s.f - bev;
        for (let j = 0; j <= nRows; j++) {
          const tt = Math.pow(j / nRows, 0.6),
            f = mix(fEnd, fStart, tt),
            back = s.f - f;
          const uu = s.u + shift(back) + skew * Math.min(back, 3) * 0.5;
          const y = j === 0 ? g(uu, f) - 0.25 : surf(q, uu, f);
          const near = Math.min(gapL ? s.u - q.u0 + back * 0.3 : 9, gapR ? q.u1 - s.u + back * 0.3 : 9);
          col.push([uu, y, f, 0.7 + 0.3 * sat(near / 0.4)]);
        }
        top.push(col);
        const uL = s.u + shift(0),
          p0 = col[nRows];
        yl = p0[1];
        const yb = Math.min(gF, yl) - 0.3,
          hh = yl - yb;
        const jit = R.g() * 0.03 * (0.5 + th);
        const A = [uL, yl, fStart, p0[3]];
        const B = [uL, yl - bev * 0.8, s.f + q.lean * bev * 0.5, 1];
        const fz = (y) => s.f + q.lean * (yl - y);
        const prof = [A, B];
        const aoAt = (y) => mix(0.5, 1, sat((y - gF) / Math.max(0.3, th * 0.8)));
        if (q.sub && hgt > 0.3) {
          const ym = yl - hgt * q.sub.t,
            d = q.sub.d * Math.min(1, hgt / th + 0.2);
          prof.push([uL, ym, fz(ym) + jit, 0.8], [uL, ym - d * 0.25, fz(ym) + d, 0.95], [uL, yb, fz(yb) + d, 0.5]);
        } else if (q.sub) {
          const ym = yl - hh * 0.4;
          prof.push([uL, ym, fz(ym), 0.8], [uL, ym - 0.01, fz(ym) + 0.01, 0.8], [uL, yb, fz(yb), 0.5]);
        } else if (md) {
          const ym = yl - hh * 0.45;
          prof.push([uL, ym, fz(ym) + jit + 0.02 * th, aoAt(ym)], [uL, yb, fz(yb) + jit, 0.5]);
        } else prof.push([uL, yb, fz(yb), 0.55]);
        cols.push(prof);
      }
      grid(top, 1, 0);
      for (let i = 0; i < cols.length - 1; i++)
        for (let j = 0; j < cols[i].length - 1; j++) {
          const a = cols[i][j],
            b = cols[i][j + 1],
            c = cols[i + 1][j + 1],
            d = cols[i + 1][j];
          quad(a, b, c, d, j === 0 ? Math.max(q.age, 0.6) : q.age);
        }
      group.fronts.push([q.u0, q.u1, q.f0, q.f1 + q.lean * th]);
      const wall = (i, dir, ao, lim) => {
        const pr = [...top[i], ...cols[i].slice(1)];
        for (let k = 0; k < pr.length - 1; k++) {
          const a = pr[k],
            b = pr[k + 1];
          const a2 = [a[0] + dir * 0.04, Math.min(g(a[0], a[2]), a[1]) - 0.3, a[2], 0.4],
            b2 = [b[0] + dir * 0.04, Math.min(g(b[0], b[2]), b[1]) - 0.3, b[2], 0.4];
          const A = [a[0], a[1], a[2], ao],
            B = [b[0], b[1], b[2], ao];
          if (dir < 0) quad(A, a2, b2, B, 0.6);
          else quad(A, B, b2, a2, 0.6);
        }
      };
      if (q.brk || (r === 0 && hardA)) wall(0, -1, q.cleft ? 0.55 : 0.9);
      if ((nx && nx.brk) || (!nx && hardB)) wall(S.length - 1, 1, nx && nx.cleft ? 0.55 : 0.9);
    }
    fTier -= site.flat ? R.range(1, 2.5) : clamp((th / Math.max(0.15, slope)) * R.range(0.8, 1.5), 0.7, 5);
  }
  group.inside = (u, f) =>
    group.fronts.some(
      ([a, b, f0, f1]) => u > a - 0.2 && u < b + 0.2 && f < mix(f0, f1, sat((u - a) / (b - a))) + 0.1 && f > f0 - 5,
    );
  return group;
}

const MATS = ['lichen', 'lichenDark', 'lichenPale', 'granite', 'shore', 'wet', 'moss', 'stonecrop'];
const FALLBACK = {
  lichen: [0.244, 0.238, 0.219],
  lichenDark: [0.078, 0.071, 0.065],
  lichenPale: [0.344, 0.339, 0.314],
  granite: [0.291, 0.268, 0.245],
  shore: [0.132, 0.112, 0.082],
  wet: [0.053, 0.047, 0.038],
  moss: [0.093, 0.097, 0.034],
  stonecrop: [0.197, 0.104, 0.058],
};
const v3s = (a) => `vec3f(${a.map((v) => (+v).toFixed(5)).join(',')})`;

function borrow(T) {
  const code = T && T.code;
  if (typeof code !== 'string' || !T.bgl || !T.bindGroup) return null;
  const bind = {};
  for (const m of code.matchAll(/@group\(1\)\s*@binding\((\d+)\)\s*var(?:<uniform>)?\s+(\w+)\s*:\s*([^;]+);/g))
    bind[m[2]] = { b: +m[1], type: m[3].trim() };
  const need = {
    tG: 'texture_2d_array<f32>',
    tM0: 'texture_2d_array<f32>',
    tM1: 'texture_2d_array<f32>',
    tA: 'texture_2d_array<f32>',
    tD: 'texture_2d_array<f32>',
    tS0: 'texture_2d<f32>',
    tS1: 'texture_2d<f32>',
    sRep: 'sampler',
    sCl: 'sampler',
  };
  for (const k in need) if (!bind[k] || bind[k].type.replace(/\s/g, '') !== need[k]) return null;
  const arr = (name, n) => {
    const m = code.match(new RegExp(`const\\s+${name}\\s*=\\s*array<vec${n}f,\\s*\\d+>\\(([\\s\\S]*?)\\);`));
    if (!m) return null;
    return [...m[1].matchAll(/vec\df\(([^)]*)\)/g)].map((q) => q[1].split(',').map(Number));
  };
  const MAT = arr('MAT', 4),
    GAIN = arr('GAIN', 3),
    MEAN = arr('MEAN', 3);
  if (!MAT || !GAIN || !MEAN) return null;
  const ids = MATS.map((n) => {
    const m = code.match(new RegExp(`const\\s+M_${n.toUpperCase()}\\s*(?::\\s*\\w+)?\\s*=\\s*(\\d+)`));
    return m ? +m[1] : -1;
  });
  if (ids.some((i) => i < 0 || !MAT[i] || !GAIN[i] || !MEAN[i])) return null;
  const num = (n, d) => {
    const m = code.match(new RegExp(`const\\s+${n}\\s*(?::\\s*\\w+)?\\s*=\\s*([-\\d.e]+)`));
    return m ? +m[1] : d;
  };
  const grids = (T.grids || []).slice(0, num('NG', (T.grids || []).length));
  if (!grids.length) return null;
  const f5 = (v) => (+v).toFixed(5);
  const decl = Object.keys(need)
    .map((k) => `@group(1) @binding(${bind[k].b}) var rk_${k}: ${need[k]};`)
    .join('\n');
  return `${decl}
const RK_MAT = array<vec4f, 8>(${ids.map((i) => `vec4f(${MAT[i].map(f5).join(',')})`).join(',')});
const RK_GAIN = array<vec3f, 8>(${ids.map((i) => v3s(GAIN[i])).join(',')});
const RK_MEAN = array<vec3f, 8>(${ids.map((i) => v3s(MEAN[i])).join(',')});
const RK_ID = array<i32, 8>(${ids.join(',')});
const RK_MESO = ${f5(num('MESO', 0.1))};
const RK_NG = ${grids.length};
const RK_GRID = array<vec4f, ${grids.length}>(${grids.map((g) => `vec4f(${f5(g.x0)},${f5(g.z0)},${(1 / g.size).toFixed(8)},${f5(g.cell)})`).join(',')});
fn rkSeed(m: i32) -> f32 { return f32(RK_ID[m] * 7 + 1); }
fn rkDec(e: vec2f) -> vec2f { let g = clamp(e * 2.0 - 1.0, vec2f(-0.97), vec2f(0.97)); return g / (1.0 - abs(g)); }
fn rkTap(m: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> RkM {
  let k = RK_MAT[m].x; let id = RK_ID[m];
  let a = textureSampleGrad(rk_tA, rk_sRep, uv * k, id, dx * k, dy * k);
  let d = textureSampleGrad(rk_tD, rk_sRep, uv * k, id, dx * k, dy * k);
  return RkM(a.rgb * a.rgb * RK_GAIN[m], a.a, rkDec(d.xy), d.z, d.w);
}
fn rkS0(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(rk_tS0, rk_sRep, uv * RK_MESO, dx * RK_MESO, dy * RK_MESO); }
fn rkS0l(uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(rk_tS0, rk_sRep, uv, l); }
fn rkS1(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { let s = textureSampleGrad(rk_tS1, rk_sRep, uv * RK_MESO, dx * RK_MESO, dy * RK_MESO); return vec4f(rkDec(s.xy), s.zw); }
fn rkCtl(p: vec2f, fp: f32) -> RkC {
  var l = 0;
  for (var i = RK_NG - 1; i > 0; i--) { let uv = (p - RK_GRID[i].xy) * RK_GRID[i].z; if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) > 0.03) { l = i; break; } }
  let uv = (p - RK_GRID[l].xy) * RK_GRID[l].z; let lod = max(log2(fp / RK_GRID[l].w), 0.0);
  return RkC(textureSampleLevel(rk_tG, rk_sCl, uv, l, lod), textureSampleLevel(rk_tM0, rk_sCl, uv, l, lod), textureSampleLevel(rk_tM1, rk_sCl, uv, l, lod));
}
`;
}
function fallbackLib() {
  return `
const RK_MAT = array<vec4f, 8>(${MATS.map(() => 'vec4f(0.5,0.03,0.9,0.75)').join(',')});
const RK_MEAN = array<vec3f, 8>(${MATS.map((n) => v3s(FALLBACK[n])).join(',')});
const RK_MESO = 0.1;
fn rkSeed(m: i32) -> f32 { return f32(m * 7 + 1); }
fn rkTap(m: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> RkM {
  let l = log2(max(length(dx) * 256.0, 1.0)); let n = noiseTex(uv * 0.25 + f32(m) * 0.37, l - 1.0); let n2 = noiseTex(uv * 1.3, l + 1.4);
  let h = smoothstep(0.4, 0.6, n.g * 0.6 + n2.r * 0.4);
  return RkM(RK_MEAN[m] * (0.6 + 0.8 * h), h, (n2.rg - 0.5) * 0.8, 0.65 + 0.2 * h, 1.0);
}
fn rkS0(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { let n = noiseTex(uv * 0.1, log2(max(length(dx) * 51.2, 1.0))); return vec4f(n.r, n.g, n.r, 0.0); }
fn rkS0l(uv: vec2f, l: f32) -> vec4f { let n = noiseTex(uv, l - 2.0); return vec4f(n.r, n.g, n.r, 0.0); }
fn rkS1(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return vec4f(0.0, 0.0, 1.0, 1.0); }
fn rkCtl(p: vec2f, fp: f32) -> RkC { return RkC(vec4f(0.5, 0.5, 1.0, 1.0), vec4f(-1.0), vec4f(-1.0)); }
`;
}

export const rocksParams = {
  rocksAlbedo: { value: 0.185, min: 0.08, max: 0.35, label: 'Rock faces: base albedo' },
  rocksLichen: { value: 0.3, min: 0, max: 1.5, label: 'Rock faces: lichen contrast' },
};

function rkCommon(o) {
  return /* wgsl */ `
struct RkP { a: vec4f, b: vec4f, c: vec4f };
@group(${o.group}) @binding(0) var<storage, read> rkP: array<RkP>;
struct RkU { look: vec4f, eye: vec4f };
@group(${o.group}) @binding(1) var<uniform> rkU: RkU;

struct RkV {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) at: vec4f, @location(4) @interpolate(flat) id: u32
};
fn rkPlace(p: vec3f, id: u32) -> vec3f {
  let c = rkP[id].c;
  if (c.w <= 0.0) { return p; }
  let a = rkP[id].a;
  let held = rkU.eye.w > 0.0;
  let px = a.w / max(distance(a.xyz, select(frame.mainCamPos, rkU.eye.xyz, held)) * select(frame.mainPixelAngle, rkU.eye.w, held), 1e-5);
  let s = 1.0 - smoothstep(c.w, c.w * 2.0, px);
  return p - vec3f(0.0, s * c.z * 1.3, 0.0);
}
@vertex fn rkvs(@location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) at: vec4f, @location(4) id: u32) -> RkV {
  var o: RkV; o.w = rkPlace(p, id); o.pos = toClip(o.w); o.n = n.xyz; o.uv = uv; o.at = at; o.id = id; return o;
}
@vertex fn rkvsShadow(@location(0) p: vec3f, @location(4) id: u32) -> @builtin(position) vec4f {
  if (rkP[id].c.x > 0.5 && rkP[id].a.w < 0.4) { return vec4f(0.0, 0.0, -1.0, 1.0); }
  return toClip(p);
}
`;
}

function rockWGSL(ctx, lib, o) {
  const P = ctx.params || {};
  const k = (n, d) => (P[n] !== undefined ? `param_${n}()` : d);
  const f4 = (v) => (+v).toFixed(4);
  return /* wgsl */ `
struct RkM { c: vec3f, h: f32, g: vec2f, ao: f32, sh: f32 };
struct RkC { g: vec4f, m0: vec4f, m1: vec4f };
${rkCommon(o)}
${lib}
fn rkAlbedo() -> f32 { return ${k('rocksAlbedo', 'rkU.look.x')}; }
fn rkLichen() -> f32 { return ${k('rocksLichen', 'rkU.look.y')}; }
fn rkGain() -> f32 { return ${k('rockGain', '1.0')}; }
fn rkTint() -> vec3f { return ${k('tint', 'vec3f(1.0)')}; }
fn rkBump() -> f32 { return ${k('bump', '1.0')} * rkU.look.z; }
fn rkH(c: vec2f, s: f32) -> vec2f {
  let i = bitcast<vec2u>(vec2i(c)); var h = (i.x * 1597334677u) ^ (i.y * 3812015801u) ^ (u32(s) * 2654435769u);
  h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; h ^= h >> 16u;
  return vec2f(vec2u(h, h >> 12u) & vec2u(4095u)) / 4095.0;
}
fn rkLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

@fragment fn rkfs(i: RkV) -> SurfaceOut {
  let dpx = dpdx(i.w); let dpy = dpdy(i.w); var dx = dpdx(i.uv); var dy = dpdy(i.uv);
  ${o.stretch ? 'let rkSt = length(cross(dpx, dpy)) / max(abs(dx.x * dy.y - dx.y * dy.x), 1e-12);' : ''}
  let pc = rkP[i.id];
  let n0 = normalize(i.n);
  let V = viewDir(i.w);
  let p2 = cross(dpy, n0); let p1 = cross(n0, dpx);
  var T = p2 * dx.x + p1 * dy.x; var B = p2 * dx.y + p1 * dy.y;
  let tk = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30)); T *= tk; B *= tk;

  let lx = length(dx); let ly = length(dy); let lim = max(min(lx, ly) * 3.0, 1e-5);
  dx *= min(1.0, lim / max(lx, 1e-6)); dy *= min(1.0, lim / max(ly, 1e-6));
  let fp = max(min(lx, ly), max(lx, ly) * 0.25);
  let uv = i.uv;
  let loose = pc.c.x; let age = i.at.y; let isTop = i.at.z; let wear = i.at.w;
  let up = smoothstep(0.5, 0.85, n0.y);
  let steep = 1.0 - up;

  var C = rkCtl(i.w.xz, max(fp, 0.1));
  var tone0 = pc.b.x; var shore = pc.b.y; var moss = pc.b.z;
  if (C.m0.x >= 0.0) {
    let own = (1.0 - loose) * smoothstep(0.45, 0.7, C.m0.x);
    tone0 = mix(tone0, C.m0.y, own * 0.7); shore = mix(shore, C.m1.w, own * 0.7); moss = mix(moss, C.m0.z, own * 0.5);
  } else { C.g = vec4f(0.5, 0.5, 1.0, 1.0); }

  //
  let dist = select(fp, distance(i.w, rkU.eye.xyz) * rkU.eye.w, rkU.eye.w > 0.0) / 0.0007; //
  let nearK = (1.0 - smoothstep(6.0, 16.0, dist)) * rkU.look.w;
  let con = mix(rkLichen(), max(rkLichen(), 0.8), nearK);

  //
  let wz = i.w.xz + vec2f(i.w.y * 0.7, -i.w.y * 0.4);
  let z1 = noiseTex(wz / 220.0, 0.0);
  let z2 = noiseTex(wz / 60.0 + 0.31, max(log2(fp * 512.0 / 60.0), 0.0));
  let mlod = log2(max(fp * RK_MESO * 2048.0, 1.0));
  let s0 = rkS0(uv, dx, dy);
  let brk = (s0.b - 0.5);

  let base = rkAlbedo();
  let warm = vec3f(${(o.warm || [1.05, 1.0, 0.93]).map(f4).join(',')});
  var alb = base * warm;
  //
  let broad = (tone0 - 0.5) * 0.35 + (z1.r - 0.5) * 0.5 + (z2.g - 0.5) * 0.25 + (pc.c.y - 0.5) * 0.12;
  alb *= 1.0 + broad * (0.6 + 0.6 * con);
  //
  let shc = smoothstep(0.35, 0.75, shore + brk * 0.3);
  alb *= mix(vec3f(1.0), vec3f(${(o.shoreTint || [0.74, 0.68, 0.6]).map(f4).join(',')}), shc);
  //
  let young = 1.0 - smoothstep(0.2, 0.7, age);
  alb *= mix(1.0, 1.12, young) * mix(1.0, ${f4(o.sideTone ?? 0.9)}, steep * (1.0 - young));

  //
  var detail = 1.0 - smoothstep(0.03, 0.08, fp);
  if (!isMainView()) { detail = 0.0; }
  var g = vec2f(0.0); var mao = 1.0; var grain = 1.0; var hgt = 0.5;
  if (detail > 0.0) {
    let gq = uv / 1.7; let cell = floor(gq + brk * 0.6);
    let A = select(0, 4, shc > 0.5);
    let m = rkTap(A, uv + rkH(cell, rkSeed(A)) / RK_MAT[A].x, dx, dy);
    grain = clamp(rkLum(m.c) / max(rkLum(RK_MEAN[A]), 1e-3), 0.3, 2.2);
    hgt = m.h;
    g = m.g * detail * (0.55 + 0.45 * saturate(con)) * (1.0 - 0.4 * young);
    mao = mix(1.0, mix(1.0, m.ao / max(RK_MAT[A].w, 0.3), 0.5), detail);
    alb *= mix(1.0, 1.0 + (grain - 1.0) * (0.18 + 0.6 * con) * (1.0 - 0.5 * young), detail);
  }
  alb *= 1.0 + (s0.g - 0.5) * (0.12 + 0.5 * con);

  //
  let zone = z1.g * 0.6 + z2.r * 0.4 + (0.5 - tone0) * 0.3;
  let thr = 0.66 - 0.14 * saturate(con);
  let edgeN = brk * 0.12 + (hgt - 0.5) * 0.08 * detail;
  let dark = smoothstep(thr, thr + 0.03, zone + edgeN) * (1.0 - young) * (1.0 - shc * 0.6);
  alb = mix(alb, alb * vec3f(0.5, 0.49, 0.47), dark * saturate(0.35 + con));
  let fleck = smoothstep(0.68, 0.74, z2.g * 0.5 + s0.r * 0.5 + edgeN) * up * (1.0 - shc);
  alb = mix(alb, alb * 1.45, fleck * saturate(con * 1.5) * 0.7);

  var s1 = vec4f(0.0, 0.0, 1.0, 1.0);
  if (mlod < 6.0 && isMainView()) { s1 = rkS1(uv, dx, dy); }
  let crack = s0.a * (0.4 + 0.6 * saturate(con + 0.3));
  g += s1.xy * 0.8;
  g *= rkBump();
  alb *= 1.0 - crack * 0.35;

  //
  let mc = smoothstep(0.5, 0.62, moss * up * 0.8 + (1.0 - i.at.x) * 0.5 * up + brk * 0.4 - 0.1) * (1.0 - shc) * (1.0 - loose);
  alb = mix(alb, RK_MEAN[6] * (0.8 + 0.4 * hgt), mc * 0.8);

  let wet = 1.0 - smoothstep(0.1, 0.45, i.w.y + brk * 0.3 + (z2.g - 0.5) * 0.3);
  alb = mix(alb, alb * vec3f(0.36, 0.34, 0.31), wet);
  alb *= rkGain() * rkTint() * ${P.airRock !== undefined ? '(mix(1.0, param_airRock(), smoothstep(0.4, 0.9, normalize(frame.mainCamPos - i.w).y) * smoothstep(25.0, 60.0, distance(frame.mainCamPos, i.w))))' : '1.0'};
  let cn = groundCanopy(i.w.xz); alb = mix(alb, cn.rgb, cn.a * 0.3 * up);

  var n = normalize(n0 - T * g.x - B * g.y);
  let nv = dot(n, V); if (nv < 0.08) { n = normalize(n + V * (0.08 - nv)); }
  let hg = i.w.y - terrainHeight(i.w.xz);
  var s = makeSurface(i.w, n);
  s.geoNormal = n0;
  s.albedo = alb;
  s.roughness = clamp(mix(0.86 + (s0.b - 0.5) * 0.1, 0.4 + 0.25 * s0.b, wet * (1.0 - smoothstep(0.0, 0.35, i.w.y))), 0.05, 1.0);
  let gao = mix(C.g.z, 1.0, saturate(hg / 1.2) * 0.8 + 0.2);
  s.ao = saturate(i.at.x * gao * clamp(mao, 0.6, 1.1) * mix(1.0, s1.z, 0.6) * (1.0 - crack * 0.4));
  //
  s.sunOcclusion = mix(1.0, C.g.w, 0.9 * (1.0 - smoothstep(0.1, 0.8, hg)));
  s.specular = mix(0.025, 0.04, wet);
  ${o.debug ? 's.albedo = select(vec3f(0.6, 0.1, 0.1), vec3f(0.1, 0.5, 0.1), isTop > 0.5); if (loose > 0.5) { s.albedo = vec3f(0.1, 0.2, 0.8); }' : ''}
  ${o.checker ? 'let ck = (i32(floor(uv.x * 4.0)) + i32(floor(uv.y * 4.0))) & 1; s.albedo = vec3f(0.08 + 0.3 * f32(ck));' : ''}
  ${o.stretch ? 's.albedo = select(vec3f(0.05, 0.3, 0.05), vec3f(0.8, 0.0, 0.0), rkSt > 2.0);' : ''}
  return shade(s);
}`;
}

function sharedWGSL(ctx, T, o) {
  let code = T && T.code;
  if (typeof code !== 'string' || !T.bgl || !T.bindGroup) return null;
  const dec = /let\s+nxz\s*=\s*C\.g\.xy\s*\*\s*2\.0\s*-\s*1\.0;\s*let\s+n0\s*=\s*vec3f\([^;]*;/;
  const at = code.search(/fn\s+shadeFar\s*\(/);
  if (
    at < 0 ||
    !/fn\s+fcAt\s*\(\s*p\s*:\s*vec2f\s*,\s*l\s*:\s*i32\s*,\s*fp\s*:\s*f32\s*\)\s*->\s*FC/.test(code) ||
    !dec.test(code.slice(at))
  )
    return null;
  if (
    !/struct\s+FC\s*\{\s*g:\s*vec4f,\s*m0:\s*vec4f,\s*m1:\s*vec4f,\s*m2:\s*vec4f\s*\}/.test(code) ||
    !/struct\s+TS\s*\{\s*alb:\s*vec3f,\s*n:\s*vec3f,\s*n0:\s*vec3f,\s*rough:\s*f32,\s*ao:\s*f32,\s*sh:\s*f32,\s*rock:\s*f32\s*\}/.test(
      code,
    )
  )
    return null;
  if (!/fn\s+shadeFar\s*\(\s*w:\s*vec3f,\s*dpx:\s*vec3f,\s*dpy:\s*vec3f,\s*cheap:\s*bool\s*\)\s*->\s*TS/.test(code))
    return null;
  const m = /const\s+FR_ROCK\s*=\s*vec3f\(([^)]*)\)/.exec(code);
  if (!m) return null;
  const rc = m[1].split(',').map(Number),
    ref = 0.2126 * rc[0] + 0.7152 * rc[1] + 0.0722 * rc[2];
  if (!(ref > 0.01)) return null;
  code = (
    code.slice(0, at) +
    code
      .slice(at)
      .replace(dec, 'let n0 = rkN;')
      .replace('if (fnear > 0.0 && !cheap) {', 'if (fnear > 0.0 && !cheap && rkC.z > -0.5) {')
      .replace(
        'let fq = max(min(length(qx), length(qy)), max(length(qx), length(qy)) * 0.25);',
        'if (rkC.z < -0.5) { q = rkQ; qx = rkQx; qy = rkQy; let ht = select(normalize(vec3f(rkN.z, 0.0, -rkN.x) + vec3f(1e-4, 0.0, 0.0)), vec3f(1, 0, 0), abs(rkN.y) > 0.97); tu = normalize(ht - rkN * dot(ht, rkN)); tv = cross(rkN, tu); } let fq = max(min(length(qx), length(qy)), max(length(qx), length(qy)) * 0.25);',
      )
      .replace(
        'let fp = max(min(lx, ly), max(lx, ly) * 0.25);',
        'let fp = max(max(min(lx, ly), max(lx, ly) * 0.25), min(length(dpx), length(dpy)));',
      )
  ).replace(/fn\s+fcAt\s*\(/, 'fn rkFcAt0(');
  const P = ctx.params || {},
    k = (n, d) => (P[n] !== undefined ? `param_${n}()` : d),
    f4 = (v) => (+v).toFixed(4);
  const hooks = {
    hostClip: 'fn hostClip(p: vec3f) -> vec4f { return toClip(p); }',
    hostCam: 'fn hostCam() -> vec3f { return frame.camPos; }',
    hostEye: 'fn hostEye() -> vec3f { return select(frame.mainCamPos, rkU.eye.xyz, rkU.eye.w > 0.0); }',
    kGain: `fn kGain() -> f32 { return ${k('rockGain', '1.0')}; }`,
    kGround: `fn kGround() -> f32 { return ${k('groundGain', '1.0')}; }`,
    kTint: `fn kTint() -> vec3f { return ${k('tint', 'vec3f(1.0)')}; }`,
    kContrast: `fn kContrast() -> f32 { return ${k('contrast', '0.8')} * (0.4 + 0.6 * rkLK()); }`,
    kBump: `fn kBump() -> f32 { return ${k('bump', '1.0')} * rkU.look.z; }`,
    kCavity: `fn kCavity() -> f32 { return ${k('cavity', '1.0')}; }`,
    kCanopy: 'fn kCanopy(p: vec2f) -> vec4f { return groundCanopy(p); }',
  };
  const defined = new Set([...code.matchAll(/\bfn\s+(\w+)\s*\(/g)].map((q) => q[1]));
  for (const q of code.matchAll(/\b((?:host|k)[A-Z]\w*)\s*\(/g)) if (!hooks[q[1]] && !defined.has(q[1])) return null;
  const H = Object.keys(hooks)
    .filter((n) => !new RegExp(`fn\\s+${n}\\s*\\(`).test(code))
    .map((n) => hooks[n])
    .join('\n');
  const hasMeso =
    /fn\s+decG\s*\(/.test(code) &&
    /var\s+tS1\s*:/.test(code) &&
    /const\s+MESO\b/.test(code) &&
    /const\s+FR_BARE\b/.test(code);
  return /* wgsl */ `
${rkCommon(o)}
var<private> rkN: vec3f;
var<private> rkA: vec4f;
var<private> rkB: vec4f;
var<private> rkC: vec4f;
var<private> rkQ: vec2f; var<private> rkQx: vec2f; var<private> rkQy: vec2f;
fn rkLK() -> f32 { return ${k('rocksLichen', 'rkU.look.y')} / ${f4(rocksParams.rocksLichen.value)}; }
${H}
fn fcAt(p: vec2f, l: i32, fp: f32) -> FC {
  let up = smoothstep(0.55, 0.85, rkN.y);
  var C = rkFcAt0(p, l, max(fp, (1.0 - up) * 2.5));
  let hero = rkC.z < -0.5;
  let own = select((1.0 - rkC.x) * smoothstep(0.35, 0.65, C.m0.x), 0.0, hero);
  let hg = rkA.w; let young = 1.0 - smoothstep(0.25, 0.7, rkA.y);
  let lk = rkLK();
  let tone = saturate(mix(rkB.x, C.m0.y, own) + (rkC.y - 0.5) * 0.08 * rkC.x);
  let shore = mix(rkB.y, C.m1.w, own);
  let moss = mix(rkB.z, C.m0.z, own) * up * (1.0 - 0.6 * rkC.x);
  let rust = mix(rkB.w, C.m0.w, own) * up * 0.6 * (1.0 - rkC.x);
  let free = smoothstep(0.05, 0.6, hg);
  C.g = vec4f(C.g.xy, mix(C.g.z, 1.0, 0.3 + 0.6 * free), mix(C.g.w, 1.0, smoothstep(0.1, 0.9, hg)));
  if (hero) { C.g = vec4f(C.g.xy, 1.0, 1.0); }
  C.m0 = vec4f(1.0, tone, moss, rust);
  C.m1 = vec4f(C.m1.x, C.m1.y, young * (1.0 - up) * ${f4(o.fresh ?? 0.4)}, shore);
  var lich = saturate(C.m2.y * lk + max(lk - 1.0, 0.0) * 0.2) * (1.0 - young);
  if (hero) { lich = max(lich, 0.8); C.m1.z = 0.0; }
  C.m2 = vec4f(C.m2.x * up * (1.0 - rkC.x) * 0.6 * select(1.0, 0.0, hero), lich, saturate(mix(C.m2.z, 0.5 + (rkA.x - 0.8) * 0.6, 0.7)), C.m2.w);
  return C;
}
${code}
@fragment fn rkfs(i: RkV) -> SurfaceOut {
  let dpx = dpdx(i.w); let dpy = dpdy(i.w);
  let pc = rkP[i.id];
  rkN = normalize(i.n);
  rkA = vec4f(i.at.xyz, i.w.y - terrainHeight(i.w.xz));
  rkB = pc.b; rkC = pc.c; rkQ = i.uv; rkQx = dpdx(i.uv); rkQy = dpdy(i.uv);
  let t = shadeFar(i.w, dpx, dpy, !isMainView());
  var n = t.n; var ao = t.ao * i.at.x; var alb = t.alb;
  ${
    hasMeso
      ? `//
  let steep = 1.0 - smoothstep(0.72, 0.9, rkN.y);
  let fp = max(length(dpx), length(dpy));
  if (steep > 0.5 && fp < 0.3 && isMainView()) {
    let ang = round(atan2(rkN.z, rkN.x) / 0.7853982) * 0.7853982;
    let hz = vec2f(cos(ang), sin(ang)); let tu = vec3f(-hz.y, 0.0, hz.x);
    let tv = normalize(vec3f(-hz.x * 0.3, 1.0, -hz.y * 0.3));
    let q = vec2f(dot(i.w, tu) * 1.3, dot(i.w, tv) * 0.8) * MESO * 1.4 + ang;
    let s1 = textureSampleLevel(tS1, sRep, q, log2(max(fp * MESO * 1.4 * 2048.0, 1.0)));
    let g = decG(s1.xy) * ${f4(o.faceRelief ?? 0.45)} * rkU.look.z * (0.5 + 0.5 * i.at.y);
    n = normalize(n - tu * g.x - tv * g.y);
    let V = viewDir(i.w); let nv = dot(n, V); if (nv < 0.08) { n = normalize(n + V * (0.08 - nv)); }
    ao *= mix(1.0, s1.z, 0.7);
  }`
      : ''
  }
  alb *= ${k('rocksAlbedo', 'rkU.look.x')} / ${f4(rocksParams.rocksAlbedo.value)};
  var s = makeSurface(i.w, n);
  s.geoNormal = rkN; s.albedo = alb; s.roughness = clamp(t.rough * ${k('rough', '1.0')}, 0.05, 1.0);
  s.ao = saturate(ao); s.sunOcclusion = t.sh; s.specular = 0.022;
  return shade(s);
}`;
}

function camBasis(v) {
  const P = v.position,
    f = norm(sub(v.target, P));
  const r = norm([-f[2], 0, f[0]]),
    u = cross(r, f);
  const fov = v.fovY < Math.PI ? v.fovY : (v.fovY * Math.PI) / 180;
  return { P, f, r, u, t: Math.tan(fov / 2), aspect: v.aspect || 16 / 9 };
}
function project(B, p) {
  const d = sub(p, B.P),
    z = dot(d, B.f);
  return [0.5 + (0.5 * dot(d, B.r)) / (z * B.t * B.aspect), 0.5 - (0.5 * dot(d, B.u)) / (z * B.t), z];
}
function unproject(B, u, v, H, maxD = 600) {
  const a = (u * 2 - 1) * B.t * B.aspect,
    b = (1 - v * 2) * B.t;
  const d = norm(add(add(B.f, B.r, a), B.u, b));
  let prev = 0.5;
  for (let s = 0.5; s < maxD; s += Math.max(0.1, s * 0.01)) {
    const p = add(B.P, d, s);
    if (p[1] <= Math.max(0, H(p[0], p[2]))) {
      let lo = prev,
        hi = s;
      for (let i = 0; i < 14; i++) {
        const m = (lo + hi) / 2,
          q = add(B.P, d, m);
        if (q[1] <= Math.max(0, H(q[0], q[2]))) hi = m;
        else lo = m;
      }
      return add(B.P, d, hi);
    }
    prev = s;
  }
  return null;
}

const HEROES = [
  ['v2', 0.5, 0.55, { L: 12, search: 14, boost: 1.3, damage: 0.9, name: 'v2-ridge-a' }],
  ['v2', 0.6, 0.55, { L: 16, search: 14, boost: 1.4, damage: 0.9, name: 'v2-ridge-b' }],
  ['v2', 0.7, 0.55, { L: 10, search: 14, boost: 1.2, damage: 0.9, name: 'v2-ridge-c' }],
  ['v2', 0.8, 0.55, { L: 16, search: 14, boost: 1.4, damage: 0.9, name: 'v2-ridge-d' }],
  ['v2', 0.9, 0.555, { L: 12, search: 12, boost: 1.3, damage: 0.9, name: 'v2-ridge-e' }],
  ['v3', 0.4, 0.685, { L: 12, search: 10, boost: 1.1, name: 'v3-a' }],
  ['v3', 0.56, 0.685, { L: 14, search: 10, boost: 1.1, name: 'v3-b' }],
  ['v3', 0.72, 0.68, { L: 12, search: 10, boost: 1.1, name: 'v3-c' }],
  ['v3', 0.86, 0.685, { L: 12, search: 10, boost: 1.1, name: 'v3-d' }],
  ['v3', 0.25, 0.69, { L: 10, search: 10, boost: 1.1, name: 'v3-e' }],
];

function makeGround(T, L, o) {
  const H = T.heightAt;
  const G = { H, T, L };
  const grain = o.grain ?? T.params?.grain ?? T.P?.grain ?? T.ctl?.grain ?? T.grain ?? WORLD.PARAMS?.grain ?? -0.62;
  G.grain = grain;
  G.sets = [grain, grain + (o.cross ?? 1.35)];
  const ice = o.ice ?? 1.1;
  G.ice = [Math.cos(ice), Math.sin(ice)];
  const blds = (L.buildings || []).map((B) => ({
    x: B.x,
    z: B.z,
    c: Math.cos(B.rotY || 0),
    s: Math.sin(B.rotY || 0),
    hw: (B.w || 4) / 2,
    hd: (B.d || 4) / 2,
    ext: B.porch ? B.porch.d || 0 : 0,
  }));
  const segs = [];
  for (const J of L.jetties || []) segs.push([J.x0, J.z0, J.x1, J.z1, (J.w || 2) / 2 + 2]);
  for (const P of L.paths || []) {
    const pts = P.pts || P.points;
    if (!pts) continue;
    for (let i = 0; i + 1 < pts.length; i++)
      segs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], (P.w || 1.5) / 2 + 0.8]);
  }
  const discs = [];
  for (const p of L.props || [])
    if (p && isFinite(p.x) && !/afloat/.test(p.kind || ''))
      discs.push([p.x, p.z, Math.max(p.w || 0.5, p.d || 0.5) / 2 + 1]);
  for (const t of L.trees || []) if (t && isFinite(t.x)) discs.push([t.x, t.z, 1.2]);
  const BK = 16,
    buckets = new Map();
  const put = (x0, z0, x1, z1, it) => {
    for (let j = Math.floor(z0 / BK); j <= Math.floor(z1 / BK); j++)
      for (let i = Math.floor(x0 / BK); i <= Math.floor(x1 / BK); i++) {
        const k = i * 4096 + j;
        let a = buckets.get(k);
        if (!a) buckets.set(k, (a = []));
        a.push(it);
      }
  };
  const M8 = 8;
  for (const b of blds) {
    const r = Math.hypot(b.hw, b.hd + b.ext) + M8 + 3;
    put(b.x - r, b.z - r, b.x + r, b.z + r, b);
  }
  for (const s of segs) {
    const r = s[4] + M8;
    put(Math.min(s[0], s[2]) - r, Math.min(s[1], s[3]) - r, Math.max(s[0], s[2]) + r, Math.max(s[1], s[3]) + r, {
      seg: s,
    });
  }
  for (const d of discs) {
    const r = d[2] + M8;
    put(d[0] - r, d[1] - r, d[0] + r, d[1] + r, { disc: d });
  }
  const hero = T.hero && T.hero.centre ? [T.hero.centre[0], T.hero.centre[2], (T.hero.radius || 14) * 0.8] : null;
  const v4 = L.views && L.views.v4;
  const keepOut = [...(o.exclude || [])];
  if (hero) keepOut.push(hero);
  if (v4) {
    const B = camBasis(v4);
    keepOut.push([B.P[0] + B.f[0] * 6, B.P[2] + B.f[2] * 6, 9]);
  }
  for (const k in L.views || {}) {
    const v = L.views[k];
    if (v.position[1] - H(v.position[0], v.position[2]) < 6) keepOut.push([v.position[0], v.position[2], 6]);
  }
  const boxes = [...(o.excludeBoxes || [])];
  const crop = T.surf?.geo?.A?.crops?.[0]?.plan ? T.surf.geo.A.crops[0].bb : null;
  if (crop && crop.length >= 4 && o.skipLedge !== false) boxes.push(crop);
  G.boxes = boxes;
  G.clear = (x, z) => {
    let m = 1e9;
    for (const b of boxes)
      m = Math.min(m, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])) - 0.5);
    for (const d of keepOut) m = Math.min(m, Math.hypot(x - d[0], z - d[1]) - d[2]);
    const a = buckets.get(Math.floor(x / BK) * 4096 + Math.floor(z / BK));
    if (a)
      for (const b of a) {
        if (b.seg) {
          const s = b.seg,
            ex = s[2] - s[0],
            ez = s[3] - s[1],
            t = sat(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1));
          m = Math.min(m, Math.hypot(x - s[0] - ex * t, z - s[1] - ez * t) - s[4]);
        } else if (b.disc) m = Math.min(m, Math.hypot(x - b.disc[0], z - b.disc[1]) - b.disc[2]);
        else {
          const dx = x - b.x,
            dz = z - b.z,
            lx = b.c * dx - b.s * dz,
            lz = b.s * dx + b.c * dz;
          m = Math.min(
            m,
            Math.hypot(Math.max(Math.abs(lx) - b.hw, 0), Math.max(lz > 0 ? lz - b.hd - b.ext : -lz - b.hd, 0)) - 2.5,
          );
        }
      }
    return m;
  };
  const planted = T.surf && T.surf.planting;
  G.free = (x, z, r = 0) => G.clear(x, z) > r && T.sample(x, z).path < 0.25 && !(planted && planted.at(x, z) > 0.4);
  const ctl = T.ctl;
  G.forest = ctl && ctl.at && ctl.C && ctl.C[4] ? (x, z) => ctl.at(ctl.C[4], x, z) : () => 0;
  const FL = o.flightLayout || L;
  G.FL = FL;
  const lows = [];
  for (const s of FL.shots || []) {
    if (!s || !s.mid || !s.mid.position) continue;
    for (const c of [s.from, s.mid, s.to]) {
      if (!c) continue;
      const p = c.position,
        gy = Math.max(0, H(p[0], p[2]));
      if (p[1] - gy > 9) continue;
      const dx = c.target[0] - p[0],
        dz = c.target[2] - p[2],
        l = Math.hypot(dx, dz) || 1;
      lows.push({ x: p[0], y: p[1], z: p[2], fx: dx / l, fz: dz / l });
    }
  }
  G.limit = (x, z) => {
    let m = 1e9;
    const CLR = globalThis.__vkStage ? globalThis.__vkStage.baseClear : FL.clearance;
    if (CLR) {
      const c = CLR(x, z);
      if (c < m) m = c;
    }
    for (const c of lows) {
      const dx = x - c.x,
        dz = z - c.z;
      if (dx > 30 || dx < -30 || dz > 30 || dz < -30) continue;
      const al = dx * c.fx + dz * c.fz,
        side = Math.abs(dx * c.fz - dz * c.fx);
      if (al > -4 && al < 24 && side < 4 + Math.max(al, 0) * 0.7) {
        const gy = H(x, z);
        m = Math.min(m, Math.max(gy, 0) + 0.4 + Math.max(0, al - 6) * 0.05);
      }
    }
    return m;
  };
  G.info = (x, z) => {
    let tone = 0,
      shore = 0,
      moss = 0,
      rust = 0,
      w = 0;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = i ? 1 + i * 0.4 : 0,
        s = T.sample(x + Math.cos(a) * r, z + Math.sin(a) * r),
        k = 0.05 + ss(0.4, 0.8, s.rock);
      tone += s.tone * k;
      shore += s.shore * k;
      moss += s.moss * k;
      rust += s.rust * k;
      w += k;
    }
    return { tone: tone / w, shore: shore / w, moss: moss / w, rust: rust / w };
  };
  return G;
}

function findSites(G, o) {
  const { T, L, H } = G;
  const grids = T.grids || [];
  const core = grids.filter((g) => g.size > 100).pop() || grids[0];
  const cb = L.coreBounds ||
    L.bounds || { minX: core.x0, minZ: core.z0, maxX: core.x0 + core.size, maxZ: core.z0 + core.size };
  const pad = o.pad ?? 30;
  let x0 = cb.minX - pad,
    z0 = cb.minZ - pad,
    x1 = cb.maxX + pad,
    z1 = cb.maxZ + pad;
  if (grids[0]) {
    const g = grids[0];
    x0 = Math.max(x0, g.x0 + 6);
    z0 = Math.max(z0, g.z0 + 6);
    x1 = Math.min(x1, g.x0 + g.size - 6);
    z1 = Math.min(z1, g.z0 + g.size - 6);
  }
  if (o.region) [x0, z0, x1, z1] = o.region;
  const cs = o.cell || 1,
    nx = Math.ceil((x1 - x0) / cs),
    nz = Math.ceil((z1 - z0) / cs),
    N = nx * nz;
  const hs = new Float32Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) hs[j * nx + i] = H(x0 + i * cs, z0 + j * cs);
  const cams = [];
  for (const k in L.views || {}) {
    const v = L.views[k];
    if (!v.ortho && v.position && v.target) cams.push({ ...camBasis(v), w: k === 'v2' || k === 'v3' ? 1 : 0.5, k });
  }
  const fly = [];
  const FL = G.FL;
  if (FL.shots && FL.shots.length && FL.shots[0].mid)
    for (const s of FL.shots)
      for (const c of [s.from, s.mid, s.to]) {
        if (c && c.position)
          fly.push({
            ...camBasis(c),
            focus: (o.focusShots || ['shore', 'harbour']).includes(s.name),
            shot: s.name,
            mid: c === s.mid,
          });
      }
  else if (FL.flight && FL.duration)
    for (let t = 0; t <= FL.duration; t += 1) {
      const c = FL.flight(t);
      if (c && c.position) fly.push(camBasis(c));
    }
  const seen = (x, y, z, dx, dz) => {
    let mpp = 1e9,
      imp = 0,
      focus = 0;
    for (const B of cams) {
      const q = project(B, [x, y, z]);
      if (q[2] < 1 || q[0] < -0.05 || q[0] > 1.05 || q[1] < -0.05 || q[1] > 1.1) continue;
      const m = (q[2] * 2 * B.t) / 1080;
      mpp = Math.min(mpp, m);
      const tx = B.P[0] - x,
        tz = B.P[2] - z,
        tl = Math.hypot(tx, tz) || 1,
        face = (tx * dx + tz * dz) / tl;
      const w = B.w * ss(-0.2, 0.6, face) * (1 - ss(0.08, 0.3, m));
      imp = Math.max(imp, w);
      if (B.k === 'v3' && q[2] < 260 && y < 3) focus = Math.max(focus, w);
      else if (B.k === 'v2' && y > 5.5 && q[2] > 70 && q[2] < 200) focus = Math.max(focus, w);
    }
    for (const B of fly) {
      const q = project(B, [x, y, z]);
      if (q[2] < 1 || q[0] < -0.1 || q[0] > 1.1 || q[1] < -0.1 || q[1] > 1.2) continue;
      const m = (q[2] * 2 * B.t) / 1080;
      mpp = Math.min(mpp, m * 1.3);
      const tx = B.P[0] - x,
        tz = B.P[2] - z,
        tl = Math.hypot(tx, tz) || 1,
        face = (tx * dx + tz * dz) / tl;
      const w = (0.3 + 0.7 * ss(-0.5, 0.5, face)) * (1 - ss(0.05, 0.2, m));
      imp = Math.max(imp, 0.8 * w);
      if (B.focus) focus = Math.max(focus, ss(-0.1, 0.6, face) * (1 - ss(40, 80, q[2])));
    }
    return { mpp, imp, focus };
  };
  G.seen = seen;
  const sl = new Float32Array(N),
    hist = [];
  const at = (i, j) => hs[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  for (let j = 3; j < nz - 3; j++)
    for (let i = 3; i < nx - 3; i++) {
      const k = j * nx + i;
      if (hs[k] < 0.05) continue;
      const s = Math.hypot(hs[k + 1] - hs[k - 1], hs[k + nx] - hs[k - nx]) / (2 * cs);
      sl[k] = s;
      if (((i * 7 + j * 13) & 7) === 0) hist.push(s);
    }
  hist.sort((a, b) => a - b);
  const pct = (p) => (hist.length ? hist[Math.min(hist.length - 1, (p * hist.length) | 0)] : 0.3);
  const thr = o.slope ?? clamp(pct(0.88), 0.18, 0.7),
    hi = Math.max(thr * 1.6, pct(0.985));
  G.thr = thr;
  const cand = [];
  for (let j = 4; j < nz - 4; j++)
    for (let i = 4; i < nx - 4; i++) {
      const k = j * nx + i,
        s = sl[k];
      if (s < thr) continue;
      const gx = (hs[k + 1] - hs[k - 1] + 0.5 * (hs[k + 2] - hs[k - 2])) / (4 * cs),
        gz = (hs[k + nx] - hs[k - nx] + 0.5 * (hs[k + 2 * nx] - hs[k - 2 * nx])) / (4 * cs);
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-3) continue;
      const dx = -gx / gl,
        dz = -gz / gl;
      const oi = Math.round(dx),
        oj = Math.round(dz);
      if (sl[k + oj * nx + oi] > s || sl[k - oj * nx - oi] > s) continue;
      cand.push({ i, j, x: x0 + i * cs, z: z0 + j * cs, y: hs[k], dx, dz, s });
    }
  const seed0 = o.seed ?? 7;
  for (const c of cand) {
    const smp = T.sample(c.x - c.dx * 1.2, c.z - c.dz * 1.2),
      smp2 = T.sample(c.x, c.z);
    const rock = Math.max(smp.rock, smp2.rock);
    c.rock = rock;
    c.shore = Math.max(smp.shore, smp2.shore);
    if (rock < 0.35 && c.shore < 0.5) {
      c.merit = 0;
      continue;
    }
    const up = at(Math.round(c.i - c.dx * 2.5), Math.round(c.j - c.dz * 2.5)),
      dn = at(Math.round(c.i + c.dx * 2.5), Math.round(c.j + c.dz * 2.5));
    c.drop = up - Math.max(dn, -0.3);
    const lee = c.dx * G.ice[0] + c.dz * G.ice[1];
    const cl = vnoise(c.x / 23, c.z / 23, seed0 + 3);
    c.merit =
      (0.4 + ss(thr, hi, c.s)) *
      (0.5 + 0.5 * ss(0.3, 1.8, c.drop)) *
      (0.75 + 0.35 * lee) *
      (0.35 + 1.1 * cl) *
      (0.4 + 0.6 * rock) *
      (1 - 0.7 * G.forest(c.x, c.z));
    c.merit *= 0.8 + 0.4 * hash(c.i, c.j, seed0);
  }
  let list = cand.filter((c) => c.merit > 0 && c.drop > 0.3);
  for (const c of list) {
    const v = seen(c.x, c.y + 0.5, c.z, c.dx, c.dz);
    c.mpp = v.mpp;
    c.imp = v.imp;
    c.focus = v.focus;
    c.merit *= 0.4 + 0.8 * v.imp + (o.focus ?? 1.6) * v.focus;
  }
  list.sort((a, b) => b.merit - a.merit);
  const sites = [];
  const near = (x, z, r) => sites.some((s) => Math.hypot(s.x - x, s.z - z) < r + s.L * 0.4);
  const detailOf = (mpp) => o.detail ?? (mpp < 0.025 ? 1 : mpp < 0.07 ? 0.5 : 0.25);
  const measure = (x, z, dx, dz, Lmax) => {
    const ux = dz,
      uz = -dx;
    let a = 0,
      b = 0;
    const ok = (u) => {
      let m = 0;
      for (let f = -2; f <= 2; f += 1) {
        const px = x + ux * u + dx * f,
          pz = z + uz * u + dz * f;
        m = Math.max(m, (H(px - dx, pz - dz) - H(px + dx, pz + dz)) / 2);
      }
      return m > thr * 0.7 && G.clear(x + ux * u, z + uz * u) > 0.5;
    };
    while (a < Lmax / 2 && ok(-a - 1)) a++;
    while (b < Lmax / 2 && ok(b + 1)) b++;
    return [a, b];
  };
  const make = (c, extra = {}) => {
    const R = rng(Math.round(c.x * 10) * 7919 + Math.round(c.z * 10) + seed0);
    const low = c.shore > 0.5 || c.y < 1.5;
    const drop = clamp(
      c.drop * (low ? 0.45 : 0.6) * (extra.boost || 1 + 0.25 * (c.focus || 0)) * (o.height ?? 1),
      0.3,
      low ? 0.75 : 1.6,
    );
    const want = extra.L || clamp((4 + drop * 8) * Math.exp(R.g() * 0.45), 3, low ? 12 : 18);
    const [a, b] = measure(c.x, c.z, c.dx, c.dz, want);
    const len = Math.max(extra.L ? want * 0.7 : 2.2, a + b + 1),
      sh = (b - a) / 2;
    const x = c.x + c.dz * sh,
      z = c.z - c.dx * sh;
    const mpp = c.mpp ?? 0.2;
    return {
      x,
      z,
      dx: c.dx,
      dz: c.dz,
      H: drop,
      L: len,
      seed: (R() * 1e9) | 0,
      shore: c.shore,
      damage: extra.damage ?? R.range(0.35, 0.9),
      detail: detailOf(mpp),
      mpp,
      merit: c.merit,
      focus: extra.name ? 1 : c.focus || 0,
      name: extra.name,
      maxH: extra.maxH || (low ? 0.9 : 1.8),
      segK: extra.segK,
    };
  };
  for (const s of o.sites || [])
    sites.push({ H: 1, L: 8, seed: 1 + sites.length, shore: T.sample(s.x, s.z).shore, detail: 1, fixed: true, ...s });
  if (o.heroes !== false && !o.only)
    for (const [vn, u, v, e] of o.heroes || HEROES) {
      const view = L.views && L.views[vn];
      if (!view) continue;
      const B = camBasis(view);
      const p = unproject(B, u, v, H);
      if (!p) continue;
      if (o.region && (p[0] < x0 || p[0] > x1 || p[2] < z0 || p[2] > z1)) continue;
      if (e.force) {
        let cx = p[0],
          cz = p[2],
          len = e.L || 10,
          dx = B.P[0] - cx,
          dz = B.P[2] - cz;
        if (e.to) {
          const q = unproject(B, e.to[0], e.to[1], H);
          if (q) {
            cx = (p[0] + q[0]) / 2;
            cz = (p[2] + q[2]) / 2;
            len = Math.hypot(q[0] - p[0], q[2] - p[2]);
            const ex = (q[0] - p[0]) / len,
              ez = (q[2] - p[2]) / len;
            const tx = B.P[0] - cx,
              tz = B.P[2] - cz;
            dx = -ez;
            dz = ex;
            if (dx * tx + dz * tz < 0) {
              dx = -dx;
              dz = -dz;
            }
          }
        }
        const l = Math.hypot(dx, dz);
        dx /= l;
        dz /= l;
        let best = 0,
          bs = -1e9;
        const sr = e.search ?? 4;
        for (let f = -sr; f <= sr; f += 0.5) {
          let sc = -Math.abs(f) * 0.03;
          for (let t = -0.4; t <= 0.41; t += 0.2) {
            const px = cx + dx * f + dz * t * len,
              pz = cz + dz * f - dx * t * len;
            sc +=
              H(px - dx * 1.5, pz - dz * 1.5) -
              H(px + dx * 1.5, pz + dz * 1.5) +
              T.sample(px - dx * 2, pz - dz * 2).rock * 0.3;
            if (G.clear(px, pz) < 1) sc -= 5;
          }
          if (sc > bs) {
            bs = sc;
            best = f;
          }
        }
        cx += dx * best;
        cz += dz * best;
        const drop = H(cx - dx * 2, cz - dz * 2) - H(cx + dx * 2, cz + dz * 2);
        const natural = drop > e.H * 0.8;
        sites.push({
          x: cx,
          z: cz,
          dx,
          dz,
          H: e.H,
          L: len,
          seed: e.seed || 101 + sites.length * 31,
          shore: 0,
          flat: !natural,
          lift: natural ? 0.2 : e.lift,
          damage: e.damage ?? 0.7,
          pull: e.pull ?? 0.35,
          detail: 1,
          name: e.name,
          segK: e.segK,
          mpp: 0.001,
          merit: 99,
          ...(e.extra || {}),
        });
        continue;
      }
      let best = null,
        bs = 0;
      const r = e.search || 10;
      for (const c of list) {
        const d = Math.hypot(c.x - p[0], c.z - p[2]);
        if (d > r) continue;
        const tx = B.P[0] - c.x,
          tz = B.P[2] - c.z,
          tl = Math.hypot(tx, tz);
        const face = (tx * c.dx + tz * c.dz) / tl;
        if (face < 0.2) continue;
        const sc = c.merit * (1 - d / (r * 1.5)) * (0.5 + face);
        if (sc > bs && G.free(c.x, c.z, 1.5) && !near(c.x, c.z, 2)) {
          bs = sc;
          best = c;
        }
      }
      if (best) {
        const s = make(best, e);
        s.detail = Math.max(s.detail, 0.5);
        s.merit = 50;
        sites.push(s);
      }
    }
  if (!o.only)
    for (const B of fly) {
      if (!B.focus || !B.mid) continue;
      const pick = [];
      for (const c of list) {
        const q = project(B, [c.x, c.y + 0.3, c.z]);
        if (q[2] < 14 || q[2] > 60 || q[0] < 0.04 || q[0] > 0.96 || q[1] < 0.3 || q[1] > 0.95) continue;
        const tx = B.P[0] - c.x,
          tz = B.P[2] - c.z,
          face = (tx * c.dx + tz * c.dz) / (Math.hypot(tx, tz) || 1);
        if (face < 0.25) continue;
        pick.push([c.merit * (0.4 + face) * (1 - Math.abs(q[0] - 0.5)), c]);
      }
      pick.sort((a, b) => b[0] - a[0]);
      let got = 0;
      for (const [, c] of pick) {
        if (got >= (o.perShot ?? 5)) break;
        if (near(c.x, c.z, 3) || !G.free(c.x, c.z, 0.8)) continue;
        const s = make(c, {
          L: clamp(5 + c.drop * 3, 5, 9),
          boost: 1.1,
          maxH: 1.0,
          name: B.shot + '-' + got,
          damage: 0.8,
        });
        const room = G.limit(s.x, s.z) - H(s.x, s.z);
        if (room < 0.25) continue;
        if (room < s.H) s.H = room;
        s.tight = true;
        s.merit = 20;
        sites.push(s);
        got++;
      }
    }
  const maxSites = o.only ? 0 : (o.count ?? 90);
  let n = 0,
    nFar = 0;
  for (const c of list) {
    if (n >= maxSites) break;
    if (c.merit < (o.minMerit ?? 0.25)) break;
    if (near(c.x, c.z, (o.spacing ?? 7) * (c.focus > 0.4 ? 0.7 : 1) + (c.imp < 0.2 ? 8 : 0))) continue;
    if (c.imp < 0.15 && nFar > maxSites * 0.25) continue;
    if (!G.free(c.x, c.z, 1.5)) continue;
    const s = make(c);
    const room = G.limit(s.x, s.z) - H(s.x, s.z);
    if (room < 0.25) continue;
    if (room < s.H) s.H = room;
    sites.push(s);
    n++;
    if (c.imp < 0.15) nFar++;
  }
  if (o.detail === undefined && !o.only) {
    const rank = sites.filter((s) => !s.fixed).sort((a, b) => a.mpp / (1 + a.focus) - b.mpp / (1 + b.focus));
    const nHi = o.high ?? 24,
      nMid = o.mid ?? 50;
    rank.forEach((s, i) => {
      s.detail = i < nHi && s.mpp < 0.08 ? 1 : i < nHi + nMid && s.mpp < 0.2 ? 0.5 : 0.25;
    });
  }
  return sites;
}

export function buildRocks(T, L, o = {}) {
  const t0 = performance.now();
  const G = makeGround(T, L, o);
  const sites = findSites(G, o);
  const t1 = performance.now();
  const CH = 32;
  const keyOf = (s) => {
    const i = Math.floor(s.x / CH) + 64,
      j = Math.floor(s.z / CH) + 64;
    let m = 0;
    for (let b = 0; b < 8; b++) m |= (((i >> b) & 1) << (2 * b)) | (((j >> b) & 1) << (2 * b + 1));
    return m;
  };
  const order = sites.slice().sort((a, b) => keyOf(a) - keyOf(b));
  const M = new MeshBuf(),
    pieces = [],
    chunks = [],
    built = [];
  let nSolids = 0,
    nDebris = 0;
  for (const s of order) {
    const ux = s.dz,
      uz = -s.dx;
    let a = 0,
      b = 0;
    const half = s.L / 2;
    const ok = (u) => {
      for (const f of s.tight ? [-1.2, 0, 1] : [-2.5, 0, 1.5]) {
        const x = s.x + ux * u + s.dx * f,
          z = s.z + uz * u + s.dz * f;
        if (!G.free(x, z, s.tight ? -0.5 : 0.3)) return false;
      }
      return true;
    };
    if (!s.fixed) {
      if (!ok(0)) continue;
      while (a < half && ok(-a - 1)) a++;
      while (b < half && ok(b + 1)) b++;
      if (a + b < 2) continue;
      if (a < half || b < half) {
        a = Math.min(a, half);
        b = Math.min(b, half);
        const sh = (b - a) / 2;
        s.x += ux * sh;
        s.z += uz * sh;
        s.L = a + b;
      }
    }
    const i0 = M.ni,
      v0 = M.nv;
    const p0 = pieces.length;
    const g = buildLedge(G, s, M, pieces);
    if (!g) continue;
    const info = g.info,
      i1 = M.ni;
    if (i1 === i0) {
      M.nv = v0;
      pieces.length = p0;
      continue;
    }
    const nd = o.debris === 0 ? 0 : emitDebris(G, M, g, pieces, info, o.debris ?? 1);
    if (G.boxes.length && !s.fixed) {
      let hit = false;
      for (let v = v0; v < M.nv && !hit; v++) {
        const x = M.f[v * VS],
          z = M.f[v * VS + 2];
        for (const b of G.boxes)
          if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) {
            hit = true;
            break;
          }
      }
      if (hit) {
        M.nv = v0;
        M.ni = i0;
        pieces.length = p0;
        continue;
      }
    }
    nDebris += nd;
    nSolids++;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let v = v0; v < M.nv; v++)
      for (let k = 0; k < 3; k++) {
        const q = M.f[v * VS + k];
        if (q < lo[k]) lo[k] = q;
        if (q > hi[k]) hi[k] = q;
      }
    chunks.push({
      c: mul(add(lo, hi), 0.5),
      r: len(sub(hi, lo)) / 2,
      i0,
      n: i1 - i0,
      d0: i1,
      dn: M.ni - i1,
      size: s.H,
    });
    built.push({
      x: +s.x.toFixed(2),
      y: +G.H(s.x, s.z).toFixed(2),
      z: +s.z.toFixed(2),
      dx: +g.F[0].toFixed(3),
      dz: +g.F[2].toFixed(3),
      H: +s.H.toFixed(2),
      L: +s.L.toFixed(1),
      name: s.name,
      detail: s.detail,
      merit: +(s.merit || 0).toFixed(2),
      tris: (M.ni - i0) / 3,
    });
  }
  const plan = T.surf?.geo?.A?.crops?.[0]?.plan;
  if (plan && o.ledge !== false) {
    const i0 = M.ni,
      v0 = M.nv;
    buildLedgeMesh(plan, { box, cutAt, bevel, emit, add, sub, mul, dot, cross, norm, inside, n3 }, G, M, pieces);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let v = v0; v < M.nv; v++)
      for (let k = 0; k < 3; k++) {
        const q = M.f[v * VS + k];
        if (q < lo[k]) lo[k] = q;
        if (q > hi[k]) hi[k] = q;
      }
    chunks.push({ c: mul(add(lo, hi), 0.5), r: len(sub(hi, lo)) / 2, i0, n: M.ni - i0, d0: M.ni, dn: 0, size: 1.2 });
    built.push({ x: plan.cx, y: G.H(plan.cx, plan.cz), z: plan.cz, name: 'v2-ledge', tris: (M.ni - i0) / 3 });
  }
  const P = new Float32Array(Math.max(1, pieces.length) * 12);
  pieces.forEach((p, i) =>
    P.set(
      [
        p.x,
        p.y,
        p.z,
        p.size,
        p.tone,
        p.shore,
        p.moss,
        p.rust,
        p.kind,
        p.seed,
        p.hero ? -1 : p.sink || 0,
        p.kind ? (o.fadePx ?? 2.5) : 0,
      ],
      i * 12,
    ),
  );
  return {
    M,
    P,
    chunks,
    sites: built,
    stats: {
      outcrops: built.length,
      debris: nDebris,
      tris: M.ni / 3,
      verts: M.nv,
      slope: +G.thr.toFixed(3),
      msFind: Math.round(t1 - t0),
      msBuild: Math.round(performance.now() - t1),
    },
  };
}

export function addRocks(ctx, T, L, opts = {}) {
  const o = opts || {};
  const empty = { total: 0, handles: [], stats: { outcrops: 0, tris: 0 } };
  if (opts === false || o.enabled === false || !T || !T.heightAt || !T.sample) return empty;
  L = L || ctx.layout;
  const FL = ctx.layout && (ctx.layout.shots || ctx.layout.clearance) ? ctx.layout : L;
  let R;
  try {
    R = buildRocks(T, L, {
      flightLayout:
        ctx.shots && ctx.shots.length && FL.shots !== ctx.shots
          ? { shots: ctx.shots, clearance: FL.clearance, flight: FL.flight, duration: FL.duration }
          : FL,
      ...o,
    });
  } catch (e) {
    console.warn('rocks: build failed', e);
    return { ...empty, stats: { ...empty.stats, error: String((e && e.message) || e) } };
  }
  const { M, chunks } = R,
    stats = R.stats;
  if (!M.ni) return { ...empty, stats };
  const dev = ctx.device;
  const buf = (data, usage) => {
    const b = dev.createBuffer({
      size: Math.max(16, (data.byteLength + 3) & ~3),
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const vb = buf(new Uint8Array(M.buf, 0, M.nv * VS * 4), GPUBufferUsage.VERTEX),
    ib = buf(M.I.subarray(0, M.ni), GPUBufferUsage.INDEX),
    pb = buf(R.P, GPUBufferUsage.STORAGE);
  const look = new Float32Array([
    o.albedo ?? rocksParams.rocksAlbedo.value,
    o.lichen ?? rocksParams.rocksLichen.value,
    o.bump ?? 1,
    o.nearBoost ?? 0.5,
    0,
    0,
    0,
    0,
  ]);
  const ub = buf(look, GPUBufferUsage.UNIFORM);
  const bgl = dev.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: { type: 'read-only-storage' },
      },
      { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: pb } },
      { binding: 1, resource: { buffer: ub } },
    ],
  });
  let lib = null;
  try {
    lib = o.fallback ? null : borrow(T);
  } catch (e) {
    lib = null;
  }
  let shared = null;
  try {
    shared =
      o.fallback || o.ownShading || o.debug || o.checker || o.stretch ? null : sharedWGSL(ctx, T, { ...o, group: 2 });
  } catch (e) {
    shared = null;
  }
  stats.library = !!lib;
  stats.shading = shared ? 'terrain' : lib ? 'library' : 'plain';
  stats.gpuMB = +((M.nv * VS * 4 + M.ni * 4) / 1e6).toFixed(1);
  const lists = new Map();
  const select = (v, f) => {
    const out = [];
    const pl = v.planes || [];
    const eye = v.lodEye || (f && f.lodEye) || v.camPos;
    let pa = (f && f.pixelAngle) || v.pixelAngle || 0.001;
    if (f && f.shot && f.shot.mid && f.shot.mid.fovY && f.height)
      pa = (2 * Math.tan((f.shot.mid.fovY * Math.PI) / 360)) / f.height;
    if (
      v.kind === 'main' &&
      (look[4] !== Math.fround(eye[0]) ||
        look[5] !== Math.fround(eye[1]) ||
        look[6] !== Math.fround(eye[2]) ||
        look[7] !== Math.fround(pa))
    ) {
      look[4] = eye[0];
      look[5] = eye[1];
      look[6] = eye[2];
      look[7] = pa;
      dev.queue.writeBuffer(ub, 16, look, 4, 4);
    }
    let cur = null,
      tris = 0;
    const push = (a, n) => {
      if (!n) return;
      tris += n;
      if (cur && cur[0] + cur[1] === a) cur[1] += n;
      else out.push((cur = [a, n]));
    };
    const shadow = v.kind === 'shadow',
      refl = v.kind === 'reflection';
    for (const c of chunks) {
      let vis = true;
      for (let k = 0; k < pl.length; k++) {
        const p = pl[k];
        if (p[0] * c.c[0] + p[1] * c.c[1] + p[2] * c.c[2] + p[3] < -c.r) {
          vis = false;
          break;
        }
      }
      if (!vis) continue;
      const d = Math.max(1, Math.hypot(c.c[0] - eye[0], c.c[1] - eye[1], c.c[2] - eye[2]) - c.r);
      if (shadow) {
        push(c.i0, c.n);
        if ((v.index || 0) < 2) push(c.d0, c.dn);
        continue;
      }
      const px = c.size / (d * pa);
      if (px < 0.7) continue;
      push(c.i0, c.n);
      if (!refl && 1.6 / (d * pa) > (o.fadePx ?? 2.5)) push(c.d0, c.dn);
    }
    lists.set(v.key, out);
    if (v.kind === 'main') {
      stats.drawn = tris / 3;
      stats.calls = out.length;
    }
  };
  const draw = (pass, v) => {
    const l = lists.get(v.key);
    if (!l || !l.length) return;
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const [a, n] of l) pass.drawIndexed(n, 1, a);
  };
  const useT = !!(shared || lib);
  const own = () => rockWGSL(ctx, lib || fallbackLib(), { ...o, group: lib ? 2 : 1 });
  const desc = {
    label: 'rocks',
    code: shared || own(),
    vs: 'rkvs',
    fs: 'rkfs',
    vsShadow: 'rkvsShadow',
    layouts: useT ? [T.bgl, bgl] : [bgl],
    bindGroups: useT ? [() => T.bindGroup('main'), bg] : [bg],
    buffers: [
      {
        arrayStride: VS * 4,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
          { shaderLocation: 2, offset: 16, format: 'float32x2' },
          { shaderLocation: 3, offset: 24, format: 'unorm8x4' },
          { shaderLocation: 4, offset: 28, format: 'uint32' },
        ],
      },
    ],
    cull: 'back',
    shadow: o.shadow ?? 'static',
    maxCascade: o.maxCascade ?? 2,
    reflect: o.reflect ?? true,
    bake: false,
    beforeView(enc, v, f) {
      select(v, f);
    },
    draw,
    drawShadow: draw,
  };
  const h = ctx.addDraw(desc);
  const res = {
    total: stats.outcrops + stats.debris,
    handles: [h],
    stats,
    sites: R.sites,
    setLook(l = {}) {
      ['albedo', 'lichen', 'bump', 'nearBoost'].forEach((k, i) => {
        if (l[k] !== undefined) look[i] = l[k];
      });
      dev.queue.writeBuffer(ub, 0, look);
    },
    dispose() {
      h.remove?.();
      vb.destroy();
      ib.destroy();
      pb.destroy();
      ub.destroy();
    },
  };
  if (o.expose) globalThis.ROCKS = res;
  return res;
}
