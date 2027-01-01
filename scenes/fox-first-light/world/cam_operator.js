import { DURATION } from './staging.js';
import { CAM, editCuts } from './cam_edit.js';
import { chosen, describe, scout, fromTrees, offSun } from './cam_scout.js';

export const OPERATOR = {
  delay: 0.22,
  carry: 0.75,
  ff: 0.92,
  w: 3.2,
  zeta: 0.82,
  dead: 0.035,
  acc: 0.9,
  vmax: 0.7,
  wander: 0.03,
  sway: 0.004,
};

const HZ = 60,
  dt = 1 / HZ,
  ASP = 16 / 9,
  PAD = 60;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const mj = (u) => ((u = clamp(u, 0, 1)), u * u * u * (u * (u * 6 - 15) + 10));
const ss = (a, b, x) => mj((x - a) / (b - a));

function reframe(u, over = 0.04) {
  if (u <= 0) return 0;
  if (u >= 1.6) return 1;
  const k = Math.min(1, u),
    s = mj(1 - (1 - k) ** 1.45);
  const o = over * Math.sin(Math.PI * clamp((u - 0.45) / 1.15, 0, 1)) ** 2;
  return s + o;
}
function smooth(a, sig) {
  const n = a.length,
    out = new Float64Array(n);
  if (sig < 0.3) {
    out.set(a);
    return out;
  }
  const R = Math.ceil(sig * 2.5),
    w = [];
  let ws = 0;
  for (let k = -R; k <= R; k++) ws += w[k + R] = Math.exp(-0.5 * (k / sig) ** 2);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = -R; k <= R; k++) v += a[clamp(i + k, 0, n - 1)] * w[k + R];
    out[i] = v / ws;
  }
  return out;
}

function smoothX(a, sig) {
  const n = a.length,
    K = Math.ceil(sig * 2.5) + 1,
    m = Math.min(n - 1, 12);
  if (m < 1) return Float64Array.from(a);
  const v0 = (a[m] - a[0]) / m,
    v1 = (a[n - 1] - a[n - 1 - m]) / m,
    e = new Float64Array(n + 2 * K);
  for (let i = 0; i < K; i++) {
    e[i] = a[0] - v0 * (K - i);
    e[K + n + i] = a[n - 1] + v1 * (i + 1);
  }
  e.set(a, K);
  return smooth(e, sig).slice(K, K + n);
}
const arr = (n, f) => Float64Array.from({ length: n }, (_, i) => f(i));
const hash = (s) => {
  const x = Math.sin(s * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const wander = (t, seed, f = 0.3) =>
  0.55 * Math.sin(6.283 * f * t + 6.28 * hash(seed)) +
  0.3 * Math.sin(6.283 * f * 1.73 * t + 6.28 * hash(seed + 1)) +
  0.15 * Math.sin(6.283 * f * 2.91 * t + 6.28 * hash(seed + 2));

export function follow(g, o, x0, v0 = 0, seed = 1) {
  const O = { ...OPERATOR, ...o },
    n = g.length,
    out = new Float64Array(n),
    lag = Math.round(O.delay * HZ);
  let x = x0,
    v = v0,
    vh = v0,
    f = 0;
  const kv = 1 - Math.exp(-dt / 0.18),
    kf = 1 - Math.exp(-dt / 0.08);
  for (let i = 0; i < n; i++) {
    const j = Math.max(0, i - lag),
      seen = g[j];
    const raw = j >= 6 ? ((g[j] - g[j - 6]) * HZ) / 6 : v0;
    vh += (raw - vh) * kv;
    const moving = clamp(Math.abs(vh) / 0.12, 0, 1);
    const pred = seen + vh * O.delay * O.carry + O.wander * moving * wander(i * dt, seed, 0.28);
    const err = pred - x,
      d2 = O.dead * O.dead * (1 - 0.7 * moving) + 1e-9;
    const e = (err * (err * err)) / (err * err + d2);
    const a = clamp(O.w * O.w * e + 2 * O.zeta * O.w * (O.ff * vh - v), -O.acc, O.acc);
    f += (a - f) * kf;
    v = clamp(v + f * dt, -O.vmax, O.vmax);
    x += v * dt;
    out[i] = x;
  }
  return out;
}

function bodyCloud(S) {
  const B = S.world.fox?.hero?.body,
    rest = B?.rest;
  if (!rest?.data || !rest.skinIndex || !rest.skinWeight || !B.boneMatrices || !(B.boneCount > 1)) return S.cloud;
  const st = B.skin?.stride || 20,
    nb = B.boneCount,
    d = rest.data,
    D = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const s = Math.abs(x) + Math.abs(y) + Math.abs(z);
        if (s === 1 || s === 3) D.push([x, y, z]);
      }
  const best = new Float32Array(nb * D.length).fill(-1e9),
    pick = new Int32Array(nb * D.length).fill(-1);
  const fur = (o) => Math.min(0.08, Math.max(0, d[o + 3] || 0)) * 0.7;
  for (let k = 0; k < rest.vertexCount; k++) {
    let b = 0,
      w = -1;
    for (let j = 0; j < 4; j++)
      if (rest.skinWeight[k * 4 + j] > w) {
        w = rest.skinWeight[k * 4 + j];
        b = rest.skinIndex[k * 4 + j];
      }
    if (b >= nb) continue;
    const o = k * st,
      F = fur(o),
      px = d[o] + d[o + 4] * F,
      py = d[o + 1] + d[o + 5] * F,
      pz = d[o + 2] + d[o + 6] * F;
    for (let j = 0; j < D.length; j++) {
      const s = px * D[j][0] + py * D[j][1] + pz * D[j][2];
      if (s > best[b * D.length + j]) {
        best[b * D.length + j] = s;
        pick[b * D.length + j] = k;
      }
    }
  }
  const V = [...new Set(pick)].filter((k) => k >= 0);
  if (V.length < 20) return S.cloud;
  const P = new Float32Array(V.length * 3),
    BI = new Uint16Array(V.length * 4),
    BW = new Float32Array(V.length * 4);
  V.forEach((k, i) => {
    const o = k * st,
      F = fur(o);
    for (let c = 0; c < 3; c++) P[i * 3 + c] = d[o + c] + d[o + 4 + c] * F;
    for (let j = 0; j < 4; j++) {
      BI[i * 4 + j] = rest.skinIndex[k * 4 + j];
      BW[i * 4 + j] = rest.skinWeight[k * 4 + j];
    }
  });
  return (t) => {
    const m = B.boneMatrices(t),
      out = new Float32Array(V.length * 3);
    for (let i = 0; i < V.length; i++) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2];
      let X = 0,
        Y = 0,
        Z = 0;
      for (let j = 0; j < 4; j++) {
        const w = BW[i * 4 + j];
        if (w <= 0) continue;
        const q = BI[i * 4 + j] * 16;
        X += w * (m[q] * x + m[q + 4] * y + m[q + 8] * z + m[q + 12]);
        Y += w * (m[q + 1] * x + m[q + 5] * y + m[q + 9] * z + m[q + 13]);
        Z += w * (m[q + 2] * x + m[q + 6] * y + m[q + 10] * z + m[q + 14]);
      }
      out[i * 3] = X;
      out[i * 3 + 1] = Y;
      out[i * 3 + 2] = Z;
    }
    return out;
  };
}

export function solveOperator(S) {
  const fox = S.world.fox,
    E = editCuts({ stop: S.tStop, exit: S.tExit }, fox),
    { M, at, cuts } = E;
  const hero = fox.hero,
    cloudOf = bodyCloud(S),
    prey = fox.prey || S.world.motion?.prey;
  const tc = (t) => clamp(t, 0, DURATION);
  const cache = new Map();
  const sample = (t) => {
    const k = Math.round(tc(t) * HZ);
    let s = cache.get(k);
    if (s) return s;
    const tt = k / HZ,
      e = S.fox(tt) || {},
      h0 = hero?.state ? hero.state(tt) : e;
    const c = e.com || h0.com || (e.root ? [e.root[0], e.root[1] + 0.3, e.root[2]] : S.center(tt));
    const h = h0.head || e.head || c,
      f = e.fwd ? [e.fwd[0], e.fwd[2] ?? e.fwd[1]] : [h[0] - c[0], h[2] - c[2]],
      l = Math.hypot(f[0], f[1]) || 1;
    s = {
      t: tt,
      c: [c[0], c[1], c[2]],
      h: [h[0], h[1], h[2]],
      f: [f[0] / l, f[1] / l],
      g: S.ground(c[0], c[2]),
      shake: e.shake || 0,
    };
    cache.set(k, s);
    return s;
  };
  const ccache = new Map();
  const cloud = (t) => {
    const k = Math.round((tc(t) * HZ) / 2) * 2;
    let p = ccache.get(k);
    if (p) return p;
    const s = sample(k / HZ);
    p = Float32Array.from(cloudOf(k / HZ));
    const pr = prey?.at?.(k / HZ);
    if (pr?.p && (pr.v ?? 1) > 0.3 && (pr.held || Math.hypot(pr.p[0] - s.c[0], pr.p[2] - s.c[2]) < 1)) {
      const q = new Float32Array(p.length + 6);
      q.set(p);
      q.set([pr.p[0], pr.p[1] + 0.05, pr.p[2], pr.p[0], pr.p[1] - 0.05, pr.p[2]], p.length);
      p = q;
    }
    for (let i = 1; i < p.length; i += 3) if (p[i] < s.g) p[i] = s.g;
    ccache.set(k, p);
    return p;
  };
  const route = (t) => {
    const s = sample(t);
    return [s.c[0], s.c[2], (Math.atan2(s.f[1], s.f[0]) * 180) / Math.PI];
  };
  let spots = chosen()?.shots;
  const same =
    spots &&
    spots.length === cuts.length - 1 &&
    chosen().cuts.every((c, i) => Math.abs(c - cuts[i]) < 0.3) &&
    spots.every((s) => {
      const p = route((s.a + s.b) / 2),
        q = chosen().route((s.a + s.b) / 2);
      return Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5;
    });
  if (same) spots = spots.map((s, i) => ({ ...s, a: cuts[i], b: cuts[i + 1] }));
  else spots = scout(describe(E, route), fromTrees(S.world.forest?.trees), false);
  const imp = fox.impact?.position || sample(M.impact + 0.1).h;
  const hole = [imp[0], S.ground(imp[0], imp[2]), imp[2]];
  const master = S.master ? S.master(M.launch) : { frameWidth: 2.8 };
  const X = { S, M, at, sample, cloud, hole, master, hero, huntW: 0 },
    shots = [];
  for (const sp of spots.slice().sort((p, q) => (q.role === 'hunt') - (p.role === 'hunt'))) {
    const sh = solveShot(sp, X);
    shots[sp.i] = sh;
    if (sp.role === 'hunt') X.huntW = Math.max(X.huntW, sh.width);
  }
  return { shots, moments: M, cuts, source: S, operator: true };
}

function solveShot(sp, X) {
  const { S, M, at, sample, cloud, hole, master, hero } = X,
    { q, a, b, i: si } = sp;
  const tc = (t) => clamp(t, 0, DURATION);
  const hunt = sp.role === 'hunt';
  const n = Math.max(16, Math.ceil((b - a) * HZ) + 1),
    N = n + 2 * PAD;
  const T = (i) => a + (i - PAD) / HZ,
    I = (t) => clamp(Math.round((t - a) * HZ) + PAD, 0, N - 1);
  const i0 = PAD,
    i1 = PAD + n - 1,
    len = b - a;
  const F = Array.from({ length: N }, (_, i) => sample(T(i)));
  const O = { ...OPERATOR, ...(CAM.op || {}), ...(q.op || {}) };
  if (q.custom && q.lag !== undefined) O.delay = clamp(q.lag * 0.5, 0.1, 0.4);
  const seed = 11 + si * 7;
  const g0 = S.ground(sp.pivot[0], sp.pivot[1]);
  const hA = q.h ?? 0.5,
    hB = q.h1 ?? hA;
  const s0 = a,
    s1 = hunt ? Math.max(a + 0.5, Math.min(M.push - 0.25, a + 3.2)) : b;
  const slideOn = !hunt || M.push - 0.25 - a > 1.0;
  const prog = (t) => {
    if (hunt) {
      const u = clamp((t - s0) / (s1 - s0), 0, 1);
      return 1 - (1 - u) ** 2;
    }
    const u = clamp((t - a) / len, 0, 1);
    return q.rest ? (u < 0.5 ? (u * u) / 0.75 : (u - 0.25) / 0.75) : 0.5 * u + 0.5 * mj(u);
  };
  const clear = (x, z, y) => Math.max(y, S.ground(x, z) + 0.28);
  const yA = clear(sp.c0[0], sp.c0[1], g0 + hA),
    yB = clear(sp.c1[0], sp.c1[1], g0 + hB);
  const P = F.map((_, i) => {
    const u = slideOn ? clamp(prog(T(i)), 0, 1) : 1;
    return [mix(sp.c0[0], sp.c1[0], u), mix(yA, yB, u), mix(sp.c0[1], sp.c1[1], u)];
  });
  const yaw0 = Math.atan2(sp.pivot[0] - sp.c[0], -(sp.pivot[1] - sp.c[1]));
  const ang = (c, x, y, z) => {
    const dx = x - c[0],
      dy = y - c[1],
      dz = z - c[2],
      L = Math.hypot(dx, dz);
    let yw = Math.atan2(dx, -dz) - yaw0;
    yw -= 6.283185307 * Math.round(yw / 6.283185307);
    return [yw, Math.atan2(dy, L), L];
  };
  const D = Math.hypot(sp.pivot[0] - sp.c[0], sp.pivot[1] - sp.c[1]);
  const ext = new Array(N);
  for (let i = 0; i < N; i += 2) {
    const p = cloud(T(i)),
      c = P[i];
    let lo = 1e9,
      hi = -1e9,
      vl = 1e9,
      vh = -1e9;
    const cy = Math.cos(yaw0),
      sy = Math.sin(yaw0);
    for (let k = 0; k < p.length; k += 3) {
      const dx = p[k] - c[0],
        dy = p[k + 1] - c[1],
        dz = p[k + 2] - c[2];
      const fz = dx * sy - dz * cy,
        rx = dx * cy + dz * sy,
        yw = Math.atan2(rx, fz),
        pt = Math.atan2(dy, Math.hypot(dx, dz));
      if (yw < lo) lo = yw;
      if (yw > hi) hi = yw;
      if (pt < vl) vl = pt;
      if (pt > vh) vh = pt;
    }
    ext[i] = [lo, hi, vl, vh];
    if (i + 1 < N) ext[i + 1] = ext[i];
  }
  const A0 = (q.w || 3) / D;
  const ch = (k) => arr(N, (i) => ext[i][k] / A0);
  const LO = ch(0),
    HI = ch(1),
    VL = ch(2),
    VH = ch(3);
  const body = F.map((f, i) => ang(P[i], f.c[0], Math.max(f.c[1], f.g + 0.12), f.c[2]));
  const headA = F.map((f, i) => ang(P[i], f.h[0], Math.max(f.h[1], f.g + 0.08), f.h[2]));
  const floorA = arr(N, (i) => ang(P[i], F[i].c[0], F[i].g, F[i].c[2])[1] / A0);
  const look = q.look ?? 0.15;
  const subj = arr(N, (i) => mix(mix(body[i][0] / A0, (LO[i] + HI[i]) / 2, 0.6), headA[i][0] / A0, look));
  const faceR = arr(N, (i) => {
    const yw = yaw0 + body[i][0];
    return F[i].f[0] * Math.cos(yw) + F[i].f[1] * Math.sin(yw);
  });
  const avg = (A, t0, t1) => {
    const k0 = I(t0),
      k1 = Math.max(k0, I(t1));
    let s = 0;
    for (let i = k0; i <= k1; i++) s += A[i];
    return s / (k1 - k0 + 1);
  };
  const mx = (A, t0, t1) => {
    let s = -1e9;
    for (let i = I(t0); i <= I(t1); i++) s = Math.max(s, A[i]);
    return s;
  };
  const mn = (A, t0, t1) => {
    let s = 1e9;
    for (let i = I(t0); i <= I(t1); i++) s = Math.min(s, A[i]);
    return s;
  };
  const face0 = avg(faceR, hunt ? M.push - 0.4 : a, hunt ? M.impact : b),
    sg = face0 < 0 ? -1 : 1;
  const margin = q.fit !== undefined ? clamp((1 - q.fit) / 2, 0.03, 0.15) : 0.07;
  const floor = q.floor ?? 0.22,
    headroom = q.head ?? 0.08;
  const fitA = q.fitIn ? at(q.fitIn) : a,
    fitB = q.fitOut ? Math.max(a + 0.5, at(q.fitOut)) : b;
  const distS = smoothX(
      arr(N, (i) => body[i][2]),
      0.8 * HZ,
    ),
    keepSize = q.custom && q.keepSize === undefined ? 0 : (q.keepSize ?? 0.85);
  const hold = arr(N, (i) => clamp((D / distS[i]) ** keepSize, 0.75, 1.35));
  let K = 1,
    Y,
    Pt,
    Z;
  const plan = (K) => {
    const V = K / ASP;
    if (hunt) return planHunt(K, V);
    return planTravel(K, V);
  };
  function planTravel(K, V) {
    const zoom = q.w1 && q.w ? q.w1 / q.w : 1;
    Z = arr(N, (i) => {
      const u = clamp((T(i) - a) / len, 0, 1);
      return K * hold[i] * Math.exp(Math.log(zoom) * (q.rest ? mj(u) : 0.6 * u + 0.4 * mj(u)));
    });
    const sx = smoothX(subj, 0.12 * HZ);
    const vel = smoothX(
      arr(N, (i) => ((sx[Math.min(N - 1, i + 6)] - sx[Math.max(0, i - 6)]) * HZ) / 12 / K),
      0.3 * HZ,
    );
    const face = smooth(faceR, 0.5 * HZ);
    const travel = sx[i1] - sx[i0];
    const lead = q.lead ?? 0.12;
    const leadAt = (i) => {
      const dir = clamp(face[i] * 1.6, -1, 1),
        sp_ = clamp(Math.abs(vel[i]) / 0.15, 0, 1);
      return dir * lead * (0.8 + 0.3 * sp_) * Z[i];
    };
    const dist = new Float64Array(N);
    for (let i = i0 + 1; i < N; i++)
      dist[i] = dist[i - 1] + (i <= i1 ? Math.hypot(F[i].c[0] - F[i - 1].c[0], F[i].c[2] - F[i - 1].c[2]) : 0);
    const rx = Math.cos(yaw0),
      rz = Math.sin(yaw0),
      across = (F[i1].c[0] - F[i0].c[0]) * rx + (F[i1].c[2] - F[i0].c[2]) * rz;
    const total = Math.abs(across) / D / A0,
      cross = Math.min(q.cross ?? 0.15, (0.5 * total) / K, q.rest ? 1 : (0.7 * Math.abs(travel)) / K);
    const dirT = across < 0 ? -1 : 1,
      prog_ = smooth(dist, 0.25 * HZ);
    let goal;
    if (q.custom && q.follow !== undefined) {
      const mid = sx[i0] + travel / 2;
      goal = arr(N, (i) => mid + (sx[i] - mid) * q.follow + leadAt(i));
    } else
      goal = arr(N, (i) => {
        const u = prog_[i] / Math.max(1e-6, dist[i1]);
        return sx[i] + leadAt(i) + dirT * cross * ((q.rest ? 0.3 : 0.5) - u) * Z[i];
      });
    const v0 = ((goal[i0 + 10] - goal[i0]) * HZ) / 10 / K;
    const gK = arr(N, (i) => goal[i] / K);
    let y;
    if (q.rest || Math.abs(v0) < 0.03) {
      y = new Float64Array(N).fill(gK[i0]);
      y.set(
        follow(
          gK.subarray(i0),
          { ...O, delay: O.delay + 0.08, dead: O.dead * 1.3, w: O.w * 0.7, ff: 0.9, carry: 0.6, acc: 0.55 },
          gK[i0],
          0,
          seed,
        ),
        i0,
      );
    } else {
      y = follow(gK, O, gK[0] - Math.sign(v0) * 0.015, v0 * 0.9, seed);
    }
    Y = arr(N, (i) => y[i] * K);
    const fl = smoothX(floorA, 0.4 * HZ),
      fm = avg(fl, a, b),
      sv = q.followV ?? 0.8;
    const gv = arr(N, (i) => (mix(fm, fl[i], sv) + ((0.5 - floor) * Z[i]) / ASP) / K);
    const pv = follow(
      gv,
      { ...O, delay: 0.3, w: 2.2, zeta: 1, dead: 0.02, wander: 0.008, acc: 0.4 },
      gv[0],
      0,
      seed + 3,
    );
    Pt = arr(N, (i) => pv[i] * K);
  }
  function planHunt(K, V) {
    const tPre0 = Math.max(a, Math.min(M.stop, M.push - 0.6)),
      tPre1 = M.push - 0.1;
    const creep = q.custom && q.creep === undefined ? 0 : (q.creep ?? 0.15);
    const room = M.push - 0.3 - a,
      cr = room > 1.2 ? creep * clamp(room / 2.4, 0.5, 1) : 0;
    const cEnd = M.push - 0.3,
      cLen = Math.max(0.5, cEnd - a);
    const post = q.post ?? 0,
      pA = M.emerge - 0.1,
      pB = Math.max(pA + 0.8, Math.min(b, M.hasShake ? M.shake0 + 0.2 : pA + 1.6));
    const flL = avg(floorA, M.push - 0.5, M.push),
      topL = mx(VH, M.push, M.impact + 0.3);
    const needL = ((topL - flL) * ASP) / (1 - 0.06 - 0.04);
    const openL = clamp(needL / K - 1, 0, q.openMax ?? 0.14);
    const oA = M.push - 1.1,
      oB = M.launch + 0.1,
      oC = M.impact + 0.1,
      oD = Math.max(oC + 1.2, Math.min(b - 0.3, M.hasShake ? M.shake0 : oC + 2));
    const openAt = (t) => openL * mj((t - oA) / (oB - oA)) * (1 - mj((t - oC) / (oD - oC)));
    Z = arr(N, (i) => {
      const t = T(i),
        u = clamp((t - a) / cLen, 0, 1);
      return K * (1 + cr * (1 - (0.35 * u + 0.65 * mj(u)))) * (1 - post * mj((t - pA) / (pB - pA))) * (1 + openAt(t));
    });
    const mid = arr(N, (i) => (LO[i] + HI[i]) / 2);
    const xa = avg(subj, Math.max(a, tPre1 - 1.0), tPre1),
      xs = avg(subj, a, Math.min(tPre1, a + 0.8));
    const xb = avg(mid, M.impact + 0.1, Math.min(M.emerge, M.impact + 0.7));
    const hx = ang(P[I(M.impact)], hole[0], hole[1], hole[2])[0] / A0;
    const tR0 = Math.min(b - 0.2, M.emerge + 0.5),
      tR1 = Math.max(tR0 + 0.1, Math.min(b, M.exit + 0.3));
    const xc = avg(subj, tR0, tR1);
    const lead = q.lead ?? 0.12,
      leap = (xb - xa) * sg;
    let x1 = xa + sg * clamp(Math.max(lead * K, leap * 0.45, leap - 0.2 * K), 0, 0.17 * K);
    const fitX = (x, t0, t1, k, extra) => {
      let lo = mn(LO, t0, t1),
        hi = mx(HI, t0, t1);
      if (extra) {
        lo = Math.min(lo, extra[0]);
        hi = Math.max(hi, extra[1]);
      }
      const h = k * (0.5 - margin);
      return hi - lo > 2 * h ? (lo + hi) / 2 : clamp(x, hi - h, lo + h);
    };
    x1 = fitX(x1, Math.max(a, tPre1 - 0.8), M.launch, K);
    const x0 = fitX(xs + (x1 - xa) * 0.55, a, Math.min(tPre1, a + 0.6), K * (1 + cr));
    const spray = 0.32 / D / A0;
    const tEnd = Math.min(b, Math.max(tR1, M.exit + 0.3));
    const holeX = Math.abs(hx - xc) < 0.4 * K ? [hx - spray * 0.7, hx + spray * 0.7] : null;
    let x3 = fitX(mix(xc + sg * lead * 0.7 * K, (xc + hx) / 2, 0.4), tR0, tEnd, K * (1 - post), holeX);
    let x2 = fitX(mix(x1, xb + sg * 0.06 * K, q.share ?? 0.8), M.impact, Math.min(b, M.emerge), K, [
      hx - spray,
      hx + spray,
    ]);
    if (Math.abs(x3 - x2) < (q.oneHold ?? 0.1) * K) {
      const both = fitX(mix(x2, x3, 0.6), M.impact, tEnd, K * (1 - post), [hx - spray * 0.7, hx + spray * 0.7]);
      x2 = x3 = both;
    }
    const m1a = a + 0.2,
      m1d = clamp(cLen - 0.3, 0.8, 2.6);
    const far = clamp((Math.abs(x2 - x1) / K - 0.1) / 0.15, 0, 1.5);
    const m2a = M.push - 0.15 - 0.2 * far,
      m2d = Math.max(0.7, M.impact + 0.4 + 0.2 * far - m2a);
    const m3a = Math.max(M.impact + 0.8, M.emerge - 0.25),
      m3d = clamp((M.hasShake ? M.shake0 : m3a + 1.4) - m3a + 0.1, 0.8, 1.6);
    const doX0 = room > 1.0,
      doX3 = Math.abs(x3 - x2) > 0.025 * K && m3a < b - 0.4;
    const walkIn = M.stop - a > 0.6 && Math.abs(xs - xa) > 0.12 * K;
    let pre = null;
    if (walkIn) {
      const sx = smooth(subj, 0.3 * HZ),
        off = x1 - xa;
      pre = arr(N, (i) => mix(sx[i] + off, x1, ss(M.stop - 0.6, Math.min(M.push - 0.2, M.stop + 0.6), T(i))));
    }
    Y = arr(N, (i) => {
      const t = T(i);
      let x = pre ? pre[i] : doX0 ? mix(x0, x1, reframe((t - m1a) / m1d, 0.05)) : x1;
      x = mix(x, x2, reframe((t - m2a) / m2d, 0.035));
      if (doX3) x = mix(x, x3, reframe((t - m3a) / m3d, 0.05));
      return x;
    });
    const fl0 = avg(floorA, Math.max(tPre0, tPre1 - 1.5), tPre1),
      fl1 = avg(floorA, M.impact, tEnd);
    const top = mx(VH, M.push, M.impact + 0.3),
      top2 = mx(VH, M.impact + 0.6, tEnd);
    const base = (fl, k, f = floor) => fl + ((0.5 - f) * k) / ASP;
    const yL = base(fl0, K);
    const need0 = top - (0.5 - headroom) * V;
    const lift0 = clamp(need0 - yL, 0, 0.16 * V);
    const ride0 = clamp(Math.max(lift0 * 0.75, (q.ride ?? 0.03) * V), 0, (q.tilt ?? 0.3) * 0.3 * V);
    const held = Math.min(Math.max(0, lift0 - ride0), (q.heldMax ?? 0.012) * V);
    const y1 = yL + held;
    const VL_ = V * (1 + openL);
    const need = top - (0.5 - 0.06) * VL_;
    const ride = Math.max(ride0, Math.min(need - y1, Math.max(0, base(fl0, K * (1 + openL), 0.03) - y1)));
    const extra = ride - ride0;
    const y2 = clamp(
      Math.max(base(fl1, K * (1 - post * 0.5)), top2 - (0.5 - headroom) * V),
      y1 - 0.05 * V,
      y1 + 0.05 * V,
    );
    const yA = base(fl0, K * (1 + cr), floor + 0.03);
    Pt = arr(N, (i) => {
      const t = T(i);
      const y = doX0 ? mix(yA, y1, mj((t - a) / cLen)) : y1;
      const up = mj((t - (M.push - 0.35)) / (M.apex + 0.05 - (M.push - 0.35)));
      const up2 = mj((t - (M.push - 0.9)) / (M.apex - (M.push - 0.9)));
      const dn = reframe(
        (t - (M.apex + 0.05)) / (M.impact + 1.0 + 0.4 * clamp(extra / (0.1 * V), 0, 1) - (M.apex + 0.05)),
        extra > 0.02 * V ? 0 : 0.06,
      );
      return mix(y + ride0 * up + extra * up2, y2, dn);
    });
    if (b > M.exit + 0.6) {
      const k0 = I(M.exit),
        sx = smoothX(subj, 0.15 * HZ),
        off = Y[k0] - sx[k0];
      const g = arr(N - k0, (j) => (sx[k0 + j] + off) / K),
        f = follow(g, O, g[0], 0, seed);
      const fv = smoothX(floorA, 0.4 * HZ),
        gv = arr(N - k0, (j) => (Pt[k0] + fv[k0 + j] - fv[k0]) / K),
        fvv = follow(gv, { ...O, w: 2.2, zeta: 1, wander: 0 }, gv[0], 0, seed);
      for (let j = 0; j < N - k0; j++) {
        Y[k0 + j] = f[j] * K;
        Pt[k0 + j] = fvv[j] * K;
      }
    }
  }
  const needK = () => {
    let k = 0;
    for (let i = I(fitA); i <= I(fitB); i += 2) {
      const r = Z[i] / K,
        t = T(i),
        inLeap = hunt && t > M.push - 0.1 && t < M.impact + 0.5;
      k = Math.max(k, (HI[i] - LO[i]) / (1 - 2 * margin) / r);
      if (!inLeap)
        k = Math.max(k, ((VH[i] - Math.min(VL[i], floorA[i])) * ASP) / (1 - headroom - Math.min(floor, 0.1)) / r);
    }
    if (hunt) {
      const fl = avg(floorA, M.push - 0.5, M.push),
        top = mx(VH, M.push, M.impact + 0.3);
      const full = ((top - fl) * ASP) / (1 - headroom - Math.max(0.06, floor - 0.12));
      const tight = ((top - fl) * ASP) / (1 - 0.06 - 0.04) / (1 + (q.openMax ?? 0.14));
      k = Math.max(k, Math.min(full, (q.heldW ?? 2.04) / (q.w || 3)), tight);
    }
    return k;
  };
  K = Math.max(1, (q.custom ? 0 : CAM.minW) / (q.w || 3));
  if (!hunt && !q.custom && X.huntW) K = Math.max(K, (X.huntW * (CAM.step ?? 1.3)) / Math.min(q.w, q.w1 || q.w));
  plan(K);
  for (let it = 0; it < 3; it++) {
    const k = needK();
    if (k <= K * 1.005) break;
    K = Math.min(k * 1.01, 3);
    plan(K);
  }
  const contain = (A, L, H, scale, mLo, mHi) => {
    for (let it = 0; it < 3; it++) {
      const c = new Float64Array(N);
      let any = false;
      for (let i = i0; i <= i1; i++) {
        const t = T(i);
        if (t < fitA || t > fitB) continue;
        const s = Z[i] * scale,
          lo = H[i] - (0.5 - mHi) * s,
          hi = L[i] + (0.5 - mLo) * s;
        const v = lo > hi ? (lo + hi) / 2 - A[i] : A[i] < lo ? lo - A[i] : A[i] > hi ? hi - A[i] : 0;
        if (Math.abs(v) > 1e-4) {
          c[i] = v;
          any = true;
        }
      }
      if (!any) break;
      for (let i = 0; i < i0; i++) c[i] = c[i0];
      for (let i = i1 + 1; i < N; i++) c[i] = c[i1];
      const R = 24,
        d = arr(N, (i) => {
          let m = 0;
          for (let k = Math.max(0, i - R); k <= Math.min(N - 1, i + R); k += 2)
            if (Math.abs(c[k]) > Math.abs(m)) m = c[k];
          return m;
        });
      const sm = smooth(d, 0.2 * HZ);
      for (let i = 0; i < N; i++) A[i] += sm[i] * 1.15;
    }
  };
  contain(Y, LO, HI, 1, margin * 0.8, margin * 0.8);
  contain(Pt, VL, VH, 1 / ASP, 0.06, headroom * 0.7);
  const energy = smooth(
    arr(N, (i) => {
      const j = Math.max(0, i - 6),
        k = Math.min(N - 1, i + 6);
      return clamp(((Math.abs(Y[k] - Y[j]) / K) * HZ) / 12 / 0.2 + F[i].shake * 0.5, 0, 1);
    }),
    0.3 * HZ,
  );
  const life = q.life ?? 1;
  for (let i = 0; i < N; i++) {
    const t = T(i),
      calm = hunt ? 1 - 0.8 * ss(M.push - 0.4, M.push, t) * (1 - ss(M.impact + 0.5, M.impact + 1.2, t)) : 1;
    const amp = O.sway * life * (1 + 1.5 * energy[i]) * calm * Z[i];
    Y[i] += amp * wander(t, seed + 5, 0.35);
    Pt[i] += amp * 0.6 * wander(t, seed + 9, 0.3);
  }
  const dep = arr(N, (i) => {
    let e = S.eye(tc(T(i)), P[i]);
    if (hero?.headFrame) {
      const hf = hero.headFrame(tc(T(i)));
      if (hf?.eye && hf.eye[1] > F[i].g + 0.03) e = hf.eye;
    }
    return 1 / Math.max(0.5, Math.hypot(e[0] - P[i][0], e[1] - P[i][1], e[2] - P[i][2]));
  });
  let held = dep[0];
  const dz = 0.025 / (D * D);
  for (let i = 0; i < N; i++) {
    const d = dep[Math.min(N - 1, i + 4)] - held;
    if (Math.abs(d) > dz) held += d - Math.sign(d) * dz;
    dep[i] = held;
  }
  const dS = smooth(dep, 0.12 * HZ);
  const C = 8,
    tab = new Float64Array(n * C);
  const focalOf = (z) => clamp(18 / Math.tan((z * A0) / 2), 35, 400);
  const fMid = focalOf(hunt ? K : Z[i0 + (n >> 1)]);
  const blur = q.blur ?? 0.9;
  const fStop = q.fStop ?? clamp((4.65 * ((fMid / 220) * (13.1 / D)) ** 0.7 * (D / 13.1) ** 0.5) / blur, 2.8, 8);
  for (let j = 0; j < n; j++) {
    const i = i0 + j;
    tab.set([P[i][0], P[i][1], P[i][2], yaw0 + Y[i] * A0, Pt[i] * A0, focalOf(Z[i]), 1 / dS[i], fStop], j * C);
  }
  for (let j = 0; j < tab.length; j++) if (!Number.isFinite(tab[j])) throw new Error('non-finite camera in ' + q.id);
  const sh = { id: q.id, a, b, q, n, si, width: K * A0 * D, match: null, az: sp.B, spot: sp, light: offSun(sp.B) };
  sh.cam = (t) => {
    const x = clamp((t - a) * HZ, 0, n - 1.0001),
      i = Math.floor(x),
      u = x - i,
      o = i * C,
      g = (k) => tab[o + k] + (tab[o + C + k] - tab[o + k]) * u;
    const px = g(0),
      py = g(1),
      pz = g(2),
      yw = g(3),
      pt = g(4),
      f = g(5),
      fd = g(6),
      cp = Math.cos(pt),
      fw = (36 / f) * fd;
    return {
      position: [px, py, pz],
      target: [px + Math.sin(yw) * cp * fd, py + Math.sin(pt) * fd, pz - Math.cos(yw) * cp * fd],
      fovY: (Math.atan(10.125 / f) * 360) / Math.PI,
      focalMm: f,
      fStop: g(7),
      focusDist: fd,
      sensorHeightMm: 20.25,
      frameWidth: fw,
      ev: (sh.match?.ev || 0) + (q.ev || 0),
      shotId: q.id,
      bal: sh.match?.bal,
      zoom: (master.frameWidth || 2.8) / fw,
    };
  };
  return sh;
}
