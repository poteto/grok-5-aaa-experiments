//
//
//
//
//
//
//
import * as TAB from './fume-shape-keys.js';

export const FSBODY = {
  fsBody: 1.0, //
  fsPath: 1.0, //
  fsSwell: 0.5, //
  fsCrownS: 1.65, //
  fsNeck: 0.92, //
  fsSpine: 1.0, //
  fsSeat: 0.9, //
  fsLiftS: 0.8, //
  fsOver: 0.6, //
  fsRound: 1.1, //
  fsGather: 0.55, //
  fsNest: 0.7, //
  fsNotch: 0.8, //
  fsEven: 0.8, //
  fsFree: 0.5, //
  fsFill: 1.08, //
  fsEase: 0.4, //
  fsNear: 0.35, //
  fsHoldS: 0.2, //
  fsPart: 0.7, //
  fsOpenL: 0.05, //
  fsRoom: 0.25, //
  fsMass: 1.02, //
  fsMassM: 0.9, //
  //
  fsLaw: 0.9, //
  fsLaw0: 2.0, //
  fsClimb: 1.6, //
  fsClimb0: 1.05, //
  fsClimbN: 1.05, //
  fsClimbF: 0.75, //
  fsFrontS: 0.65, //
  fsFrontM: 0.98, //
  fsFrontD: 1.01, //
  fsGrow: 0.07, //
  fsGrowN: 0.06, //
  fsCrisp: 1.25, //
  fsDense: 1.08, //
  //
  fsFar: 1.0,
  fsLife: 25, //
  fsFar0: 0.13,
  fsFar1: 0.18, //
  fsFarT0: 7,
  fsFarT1: 12, //
  fsFarMin: 0.1, //
  fsFarDry: 2.4, //
  fsFarEnd: 22.5, //
  fsFarK: 0.3,
  fsFarM: 0.44, //
  fsFarHold: 1.0, //
  fsFarW: -0.18, //
  fsFarWL: 0.0, //
  fsFarSw: 0.5, //
  fsFarUp: 0.3, //
  fsFarB: 0.3, //
  fsFarH: 0.6, //
  fsFarP: 1.4, //
  fsFarLow: 0.0, //
  fsFarKeep: 0.15, //
  fsFarZ: 0.12, //
  fsFarF0: 24,
  fsFarF1: 28.5, //
  fsFarFW: 0.1, //
  fsFarFH: 0.25, //
  fsFarClimb: 2.8, //
  fsFarBack: -0.9, //
  fsFarBackL: 0.8, //
};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const REF = 4,
  REFF = 10;
//
export const grow = (a) => {
  const f = (x) => {
    x = Math.max(x - 0.05, 0);
    return (x * x) / (x + 0.4) / (1 + x / 3);
  };
  return f(a) / f(REF);
};
export const growF = (a) => {
  const f = (x) => {
    x = Math.max(x - 0.5, 0);
    return (x * x) / (x + 3) / (1 + x / 30);
  };
  return f(a) / f(REFF);
};

const DT = 0.05,
  NC = 8; //
function table(rows, t0, n, out) {
  if (!rows || !rows.length) return;
  const R = rows.slice().sort((a, b) => a[0] - b[0]);
  let i = 0;
  for (let k = 0; k < n; k++) {
    const t = t0 + k * DT;
    while (i < R.length - 2 && R[i + 1][0] < t) i++;
    const A = R[i],
      B = R[Math.min(R.length - 1, i + 1)],
      u = A === B ? 0 : smooth(A[0], B[0], t),
      o = k * NC;
    for (let j = 0; j < 3; j++) out[o + j] = mix(A[j + 1], B[j + 1], u);
    out[o + 3] = Math.log(Math.max(0.2, mix(A[4], B[4], u)));
    out[o + 4] = Math.log(Math.max(0.2, mix(A[5], B[5], u)));
  }
}
//
//
const skew = (x) => (x > 0 ? x * 1.25 : x * 0.8);
const dome = (x) => {
  x = skew(x);
  const a = Math.max(0, 1 - x * x);
  return Math.sqrt(a) * (0.5 + 0.5 * a);
};
function swells(SW, t0, n, out) {
  for (let k = 0; k < n; k++) {
    const t = t0 + k * DT;
    let v = 0,
      d0 = 0,
      cover = 0;
    for (const [c, h, s] of SW) {
      const x = (t - c) / h;
      if (x > 8 || x < -8) continue;
      const d = dome(x);
      if (d * s > v) {
        v = d * s;
        d0 = d;
      }
      cover = Math.max(cover, 1 - smooth(1.5, 3, Math.abs(t - c) / Math.max(h, 0.7)));
    }
    out[k * NC + 5] = v;
    out[k * NC + 6] = d0;
    out[k * NC + 7] = cover;
  }
  //
  const W = 80,
    acc = new Float64Array(n + 1),
    aw = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) {
    acc[k + 1] = acc[k] + out[k * NC + 5] * out[k * NC + 7];
    aw[k + 1] = aw[k] + out[k * NC + 7];
  }
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - W),
      b = Math.min(n, k + W + 1),
      m = aw[b] - aw[a] > 1e-3 ? (acc[b] - acc[a]) / (aw[b] - aw[a]) : 0;
    out[k * NC + 5] = (out[k * NC + 5] - m) * out[k * NC + 7];
  }
}
export function compileKeys(tab, t0, t1) {
  const n = Math.ceil((t1 - t0) / DT) + 2,
    A = new Float32Array(n * NC),
    F = new Float32Array(n * NC);
  table(tab.PATH, t0, n, A);
  table(tab.FARPATH, t0, n, F);
  const SW = (tab.SWELLS || []).slice().sort((a, b) => a[0] - b[0]);
  swells(SW, t0, n, A);
  swells(tab.FARSWELLS?.length ? tab.FARSWELLS : SW, t0, n, F);
  return { t0, n, A, F, SW };
}

const smp = new Float64Array(NC),
  smf = new Float64Array(NC);
function look(K, arr, te, o) {
  const f = clamp((te - K.t0) / DT, 0, K.n - 1.001),
    i = f | 0,
    u = f - i,
    a = i * NC;
  for (let c = 0; c < NC; c++) o[c] = arr[a + c] + (arr[a + NC + c] - arr[a + c]) * u;
  return o;
}

//
const inAt = (age, m) => smooth(mix(0.9, 0.5, m), mix(1.8, 1.4, m), age);
const spineK = (P, o, on, age, m) =>
  Math.exp(P.fsSpine * clamp(o[5] - 0.03 * o[7], -0.3, 0.6) * on * inAt(age, m) * (1 - 0.5 * smooth(4.5, 8, age)));

export const lifeOf = (P) => (P.fShape > 0 && P.fsFar > 0 ? Math.max(P.life, P.fsLife) : P.life);

//
//
export function extendLife(S, P, KEYS, KA, NV) {
  const L = lifeOf(P);
  if (L <= P.life) return;
  const old = S.ages,
    c = Math.log(1 + L / KA) / (KEYS - 1),
    ages = Array.from({ length: KEYS }, (_, k) => KA * (Math.exp(c * k) - 1));
  const map = ages.map((a) => {
    const kf = Math.min(KEYS - 1.001, Math.log(1 + a / KA) / S.c),
      k = kf | 0;
    return [k, clamp((a - old[k]) / (old[k + 1] - old[k]))];
  });
  const res = (src, stride) => {
    const dst = new Float32Array(src.length),
      cnt = src.length / (KEYS * stride);
    for (let n = 0; n < cnt; n++)
      for (let k = 0; k < KEYS; k++) {
        const [i, u] = map[k],
          a = (n * KEYS + i) * stride,
          o = (n * KEYS + k) * stride;
        for (let j = 0; j < stride; j++) dst[o + j] = src[a + j] + (src[a + stride + j] - src[a + j]) * u;
      }
    return dst;
  };
  const keys = res(S.keys, 8),
    end = old[KEYS - 1],
    k0 = KEYS - 3,
    dt = end - old[k0];
  S.slugs.forEach((s, n) => {
    const a = (n * KEYS + k0) * 8,
      b = (n * KEYS + KEYS - 1) * 8,
      Q = S.keys;
    const vx = (Q[b] - Q[a]) / dt,
      vy = (Q[b + 1] - Q[a + 1]) / dt,
      vz = (Q[b + 2] - Q[a + 2]) / dt,
      vr = (Q[b + 3] - Q[a + 3]) / dt;
    for (let k = 0; k < KEYS; k++) {
      const e = ages[k] - end;
      if (e <= 0) continue;
      const o = (n * KEYS + k) * 8,
        h = 8 * (1 - Math.exp(-e / 8)),
        v = 4 * (1 - Math.exp(-e / 4));
      keys[o] = Q[b] + vx * h;
      keys[o + 1] = Q[b + 1] + Math.max(0, vy) * v;
      keys[o + 2] = Q[b + 2] + vz * h;
      keys[o + 3] = Q[b + 3] + Math.max(0, vr) * 0.7 * h;
    }
  });
  S.keys = keys;
  S.vkeys = res(S.vkeys, NV * 8);
  S.c = c;
  S.ages = ages;
  P.life0 = P.life;
  P.life = L;
}

//
export function bodyShape(S, P, KEYS) {
  if (!(P.fShape > 0) || S.slugs.length < 3) return;
  const sl = S.slugs;
  const K = (S.fsK = compileKeys(globalThis.__fsTab || TAB, sl[0].t - 1, sl[sl.length - 1].t + 1));
  const on = clamp(P.fShape) * P.fsBody;
  if (on > 0 && P.kMidT) P.kMidT *= mix(1, P.fsCrisp, on);
  //
  const k25 = Math.max(
      1,
      S.ages.findIndex((a) => a > 2.5),
    ),
    rr = sl.map((s, n) => S.keys[(n * KEYS + k25) * 8 + 3]),
    W = Math.round(2.5 / ((sl[sl.length - 1].t - sl[0].t) / sl.length));
  sl.forEach((s, n) => {
    let a = 0,
      w = 0;
    for (let j = Math.max(0, n - W); j <= Math.min(sl.length - 1, n + W); j++) {
      a += rr[j];
      w++;
    }
    s.fsDev = clamp(Math.sqrt(a / w / rr[n]), 0.85, 1.18);
    const o = look(K, K.A, s.t, smp);
    const dx = o[0] * P.fsPath * on,
      dy = o[1] * P.fsPath * on,
      dz = o[2] * P.fsPath * on;
    s.fsSw = o[5];
    s.fsD = o[6];
    s.fsC = o[7] * on;
    for (let k = 1; k < KEYS; k++) {
      const i = (n * KEYS + k) * 8,
        g = grow(S.ages[k]);
      S.keys[i] += dx * g;
      S.keys[i + 2] += dz * g;
      S.keys[i + 1] += dy * g;
    }
  });
}

//
export function bodyHeads(heads, S, P) {
  const K = S.fsK;
  if (!K) return;
  const on = clamp(P.fShape) * P.fsBody;
  if (!(on > 0)) return;
  const SW = K.SW,
    main = heads.filter((h) => h.gen && !h.sub),
    crown = new Map();
  for (const sw of SW.slice().sort((a, b) => b[2] - a[2])) {
    let best = null,
      bd = Math.max(0.55, sw[1]);
    for (const h of main) {
      const d = Math.abs(h.t - sw[0]);
      if (d < bd && !crown.has(h)) {
        bd = d;
        best = h;
      }
    }
    if (best) crown.set(best, sw);
  }
  const cs = (s) => P.fsCrownS * Math.exp(P.fsSwell * (s - 1));
  const L = [];
  for (const h of main) {
    const cov = S.slugs[h.n].fsC;
    if (!(cov > 0.01)) continue;
    const rel = Math.max(3, S.slugs[h.n].rel);
    let sw = crown.get(h);
    if (sw) {
      h.fsR = 2;
      h.fsK = cs(sw[2]) * S.slugs[h.n].fsDev;
      h.fsG = clamp((sw[0] - h.t) * rel, -2.5, 2.5);
      h.fsSt = P.fsRound + 0.1 * clamp((sw[1] * rel) / 5 - 0.6);
    } else {
      sw = SW[0];
      for (const w of SW) if (Math.abs(w[0] - h.t) < Math.abs(sw[0] - h.t)) sw = w;
      const sh = 1 - smooth(0.6, 1.3, Math.abs(skew((h.t - sw[0]) / sw[1])));
      h.fsR = sh > 0.5 ? 1 : 0;
      h.fsK = mix(P.fsNeck, cs(sw[2]), 0.6 * sh) * S.slugs[h.n].fsDev;
      h.fsG = clamp((sw[0] - h.t) * rel * P.fsGather * sh, -2.5, 2.5);
      h.fsSt = mix(1.7, 1.2, sh);
    }
    h.fsC = cov;
    L.push(h);
  }
  //
  const bal = L.map((h) => {
    let a = 0,
      b = 0;
    for (const o of L) {
      const w = 1 - Math.abs(o.t - h.t) / 4;
      if (w > 0) {
        a += w * o.size * o.size;
        b += w * o.fsK * o.fsK;
      }
    }
    return (b > 1e-6 ? clamp(Math.sqrt(a / b), 0.5, 2) : 1) * P.fsFill;
  });
  L.forEach((h, i) => {
    h.fsK = mix(h.size, h.fsK * bal[i], P.fsEven * h.fsC);
  });
  let last = null,
    nb = 0;
  for (const h of heads) {
    if (!h.gen) {
      h.up = Math.max(h.up, mix(h.up, 0.05, on));
      continue;
    }
    h.fsS0 = h.size;
    if (!h.sub) {
      last = h;
      nb = 0;
    } else if (last && last.fsC && Math.abs(last.t - h.t) < 0.05) {
      h.fsR = 3;
      h.fsC = last.fsC;
      h.fsG = last.fsG;
      h.fsTop = last.fsR;
      h.fsSt = 1.1;
      h.fsP = last;
      const j = nb++,
        u = hash(h.t * 3.3 + j * 7.1),
        w = hash(h.t * 1.9 + j * 2.3);
      //
      h.fsA = hash(h.t) < 0.7 !== !!j ? -mix(0.55, 1.15, u) : mix(0.2, 0.8, u);
      h.fsZ = (w - 0.5) * 0.9;
      h.fsK = mix(h.size, last.fsK * (last.fsR === 2 ? 0.6 : 0.55) * clamp(h.size / 0.5, 0.8, 1.25), h.fsC);
    }
    if (h.fsC) {
      h.near = mix(h.near ?? 0.6, [0.3, 0.6, 0.95, h.fsTop === 2 ? 0.8 : 0.3][h.fsR], h.fsC * 0.5);
    }
    const f = look(K, K.F, h.t, smf),
      v = clamp(f[5] * 1.6, -1, 1.2),
      c = f[7] * on * 0.7;
    if (c > 0) {
      h.fsF = clamp(f[5] * 2, -1, 1) * on * mix(0.4, 1, smooth(P.fsFarT0 + 6, P.fsFarT1 + 8, h.t));
      h.puff = mix(h.puff ?? 0.6, clamp(0.6 + 0.5 * v, 0.15, 1), c);
      h.psz = mix(h.psz ?? 1, (h.sub ? 0.72 : 1.02) * (1 + 0.1 * v), c);
    }
  }
  if (globalThis.__fsProbe) fsProbe.heads = heads;
}

//
export const fsProbe = {};
let cur = null; //
export function bodyView(V, P, S) {
  const K = S.fsK;
  if (!K) return V;
  V.fsOn = 1;
  if (globalThis.__fsProbe)
    Object.assign(fsProbe, {
      V,
      P,
      S,
      at: (te, age) => {
        const sl = S.slugs;
        if (te < sl[0].t) return null;
        let n = 0;
        while (n < sl.length - 1 && sl[n].t < te) n++;
        const kf = Math.min(S.ages.length - 1.001, Math.log(1 + age / 0.45) / S.c),
          k = kf | 0,
          u = clamp((age - S.ages[k]) / (S.ages[k + 1] - S.ages[k])),
          i = (n * S.ages.length + k) * 8;
        return V.adj(
          [0, 1, 2, 3].map((j) => S.keys[i + j] + (S.keys[i + 8 + j] - S.keys[i + j]) * u),
          age,
        );
      },
    });
  const on = clamp(P.fShape),
    body = on * P.fsBody,
    far = on * clamp(P.fsFar);
  const set0 = V.set,
    adj0 = V.adj,
    dry0 = V.dry,
    prog0 = V.prog,
    keep0 = V.keep,
    size0 = V.size,
    room0 = V.room,
    join0 = V.join,
    ys0 = V.youngSize,
    wide0 = V.wide;
  const sl = S.slugs;
  //
  const bk = new Float32Array(K.n * 2);
  {
    let j = 0;
    for (let k = 0; k < K.n; k++) {
      const t = K.t0 + k * DT;
      while (j < sl.length - 1 && sl[j].t < t) j++;
      const fw = sl[j].fw,
        l = Math.hypot(fw[0], fw[2]) || 1;
      bk[k * 2] = -fw[0] / l;
      bk[k * 2 + 1] = -fw[2] / l;
    }
  }
  V.fsF = 0;
  V.fsZ = 0;
  V.fsG = 0;
  V.fsN = 1;
  V.fsM = 0;
  V.fsFr = 0;
  V.fsLE = 0;
  //
  //
  const LA = [0.4, 0.7, 1.1, 1.6, 2.3, 3.2, 4.5, 6.5, 9, 13],
    NA = LA.length,
    LS = 0.5,
    LN = Math.ceil((K.n * DT) / LS) + 1,
    KN = S.ages.length;
  const LT = new Float32Array(LN * NA),
    LH = new Float32Array(LN * NA);
  {
    const find = (te) => {
      let lo = 0,
        hi = sl.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (sl[m].t <= te) lo = m;
        else hi = m;
      }
      return lo;
    };
    const RX = new Float32Array(LN * NA),
      RH = new Float32Array(LN * NA),
      last = sl[sl.length - 1];
    for (let r = 0; r < LN; r++)
      for (let i = 0; i < NA; i++) {
        const a = LA[i],
          kf = Math.min(KN - 1.001, Math.log(1 + a / 0.45) / S.c),
          k = kf | 0,
          u = clamp((a - S.ages[k]) / (S.ages[k + 1] - S.ages[k]));
        for (let j = -2; j <= 2; j++) {
          const n = find(K.t0 + r * LS + j * 0.1),
            s = sl[n],
            o = (n * KN + k) * 8,
            w = look(K, K.A, s.t, smp),
            g = grow(a) * body * P.fsPath;
          const x = mix(S.keys[o], S.keys[o + 8], u) - w[0] * g,
            y = mix(S.keys[o + 1], S.keys[o + 9], u) - w[1] * g,
            z = mix(S.keys[o + 2], S.keys[o + 10], u) - w[2] * g;
          const h = sl[find(s.t + a)],
            ex = Math.max(0, s.t + a - last.t) * last.spd,
            fl = Math.hypot(last.fw[0], last.fw[2]) || 1;
          RX[r * NA + i] += Math.hypot(x - h.x0[0] - (last.fw[0] / fl) * ex, z - h.x0[2] - (last.fw[2] / fl) * ex) / 5;
          RH[r * NA + i] += (y - h.x0[1]) / 5;
        }
      }
    const C = new Float32Array(LN);
    for (let r = 0; r < LN; r++) {
      let num = 0,
        den = 0;
      for (let i = 0; i < NA; i++) {
        const W = 2 + (LA[i] >> 1);
        let X = 0,
          H = 0,
          ws = 0;
        for (let j = -W; j <= W; j++) {
          const q = clamp(r + j, 0, LN - 1) * NA + i,
            g = W + 1 - Math.abs(j);
          X += g * RX[q];
          H += g * RH[q];
          ws += g;
        }
        const a = LA[i],
          u = Math.max(a - 1, 0);
        X = Math.cbrt(X / ws + P.fsLaw0) ** 2;
        H = (H / ws) * (1 - (P.yLowM || 0) * smooth(0.2, 1.5, a)) - ((P.nLow || 0) * u * u) / (u + 2);
        LT[r * NA + i] = X;
        LH[r * NA + i] = H;
        if (a > 1 && a < 7) {
          num += H * X;
          den += X * X;
        }
      }
      C[r] = clamp(num / den, 0.6, 2);
    }
    for (let r = 0; r < LN; r++) {
      let c = 0,
        ws = 0;
      for (let j = -6; j <= 6; j++) {
        c += C[clamp(r + j, 0, LN - 1)];
        ws++;
      }
      for (let i = 0; i < NA; i++) LT[r * NA + i] *= c / ws;
    }
  }
  const lawAt = (te, a) => {
    if (a <= LA[0] || !(V.fsLE > 0)) return 0;
    const f = clamp((te - K.t0) / LS, 0, LN - 1.001),
      r = f | 0,
      v = f - r;
    let i = 1;
    while (i < NA - 1 && LA[i] < a) i++;
    const u = clamp((a - LA[i - 1]) / (LA[i] - LA[i - 1])),
      o = r * NA + i - 1,
      at = (A) => mix(mix(A[o], A[o + 1], u), mix(A[o + NA], A[o + NA + 1], u), v);
    const gain = mix(P.fsClimbN, mix(mix(P.fsClimb0, P.fsClimb, smooth(1, 9, te)), P.fsClimbF, V.front || 0), V.fsM);
    return V.fsLE * smooth(0.3, 1.4, a) * clamp(gain * at(LT) - at(LH), -1.5, 14);
  };
  const Q = (V.fsQ = [0, 1, 1]); //
  const share = (te) => V.fsF * mix(P.fsFarMin, 1, smooth(P.fsFarT0, P.fsFarT1, te));
  V.set = (fr, head, t) => {
    set0(fr, head, t);
    V.fsF = 0;
    V.fsZ = 0;
    V.fsG = 0;
    cur = V;
    V.fsM = (V.mid || 0) * (1 - (V.tight || 0));
    V.fsFr = (V.front || 0) * V.fsM;
    V.fsN = mix(P.fsNear, 1, V.mid || 0) * (1 - V.k) * mix(1, P.fsFrontS, V.fsFr);
    V.fsLE = P.fsLaw * body * (1 - (V.tight || 0)) * mix(0.5, 1, V.fsM);
    const M = fr.viewProj,
      c = fr.camPos || fr.cam?.position,
      fy = M && c ? Math.hypot(M[1], M[5], M[9]) : 0;
    if (fy > 1e-3 && far > 0) {
      const pxm = (Math.hypot(head[0] - c[0], head[1] - c[1], head[2] - c[2]) * 2) / (720 * fy);
      V.fsF = far * smooth(P.fsFar0, P.fsFar1, pxm);
      V.fsZ = smooth(0.33, 0.58, pxm);
      V.fsG = smooth(P.fsFarF0, P.fsFarF1, t || 0);
    }
  };
  //
  if (wide0)
    V.wide = (te) => {
      const i = (clamp((te - K.t0) / DT, 0, K.n - 1) | 0) * NC + 7;
      return wide0(te) * (1 - 0.4 * body * mix(K.A[i] * V.fsN, K.F[i], V.k));
    };
  const fgate = (te) => mix(0.4, 1, smooth(P.fsFarT0 + 6, P.fsFarT1 + 8, te));
  const fsw = (f, age) =>
    P.fsFarSw *
    (clamp(f[5] * 2, -0.6, 1) - P.fsFarB * f[7]) *
    body *
    fgate(V.now - age) *
    smooth(1.0, 3.5, age) *
    (1 - 0.4 * smooth(10, 18, age));
  const farScale = (f, age, sh) =>
    Math.exp(f[3] * smooth(0.2, 2, age) * V.fsF) *
    (1 + fsw(f, age)) *
    (1 + sh * ((P.fsFarW + P.fsFarFW * V.fsG) * smooth(0.3, 2.5, age) + P.fsFarWL * smooth(5, 18, age)));
  V.adj = (q, age) => {
    adj0(q, age);
    const r0x = q[0],
      r0y = q[1],
      r0z = q[2];
    const te = V.now - age,
      o = look(K, K.A, te, smp),
      near = 1 - V.k;
    let ks = 1,
      lift = 0;
    if (near > 0 && body > 0) {
      const fr_ = V.fsFr,
        e = smooth(0.2, 1.5, age) * near,
        op = P.fsOpenL * smooth(2.5, 8, age) * body * (1 - fr_);
      if (fr_ > 0 && o[1] > 0) q[1] -= o[1] * grow(age) * body * P.fsPath * near * fr_;
      const gr =
        mix(P.fsGrowN, P.fsGrow * (1 - fr_), V.fsM) *
        body *
        (1 - (V.tight || 0)) *
        (1 - Math.exp(-Math.max(age - 0.5, 0) / 2.2));
      q[1] += lawAt(te, age) * near;
      const k =
        mix(1, mix(P.fsMass, P.fsMassM * mix(1, P.fsFrontM, fr_), V.mid) * (1 + op) * Math.exp(o[3] * body), e) *
        (1 + gr * near);
      ks = spineK(P, o, body * V.fsN, age, V.fsM);
      q[1] += 0.85 * (k - 1) * q[3];
      q[3] *= k;
      lift = P.fsSeat * (ks - 1) * Math.min(q[3], 4);
      q[1] += lift;
      q[3] *= ks;
    }
    Q[0] = q[1] - lift - (V.y0 || 0);
    Q[1] = q[3] / ks;
    Q[2] = ks;
    if (V.k > 0 || V.fsF > 0) {
      const f = look(K, K.F, te, smf),
        g = growF(age) * V.fsF * P.fsPath,
        sh = share(te);
      const i = (clamp((te - K.t0) / DT, 0, K.n - 1) | 0) * 2,
        u = Math.max(age - 2, 0),
        b = (mix(0.6, mix(P.fsFarBack, P.fsFarBackL, smooth(15, 21, te)), V.fsG) * sh * u * u) / (u + 3);
      const gn = grow(age) * body * P.fsPath * V.k;
      q[0] -= o[0] * gn;
      q[1] -= o[1] * gn;
      q[2] -= o[2] * gn;
      q[0] += f[0] * g + bk[i] * b;
      q[2] += f[2] * g + bk[i + 1] * b;
      const up = Math.max(q[1] - V.y0, 0);
      const uc = Math.max(age - 1.5, 0);
      q[1] +=
        f[1] * g -
        P.fsFarLow * sh * up * smooth(1, 6, age) +
        P.fsFarClimb * 1.4 * sh * V.fsG * (1 - 0.25 * V.fsZ) * Math.cbrt(uc) ** 2 * smooth(0, 3, uc);
      const k = mix(1, farScale(f, age, sh), Math.max(V.k, V.fsF));
      q[1] += 0.8 * (k - 1) * Math.min(q[3], 6);
      q[3] *= k;
    }
    if (!(q[3] > 0.05)) q[3] = 0.05;
    if (!Number.isFinite(q[0] + q[1] + q[2])) {
      q[0] = r0x;
      q[1] = r0y;
      q[2] = r0z;
    }
    return q;
  };
  //
  const clock = (age, te) => {
    const o = look(K, K.A, te, smp),
      L =
        o[4] +
        Math.log(mix(P.fsDense, P.fsFrontD, V.fsFr)) * V.fsM * (1 - smooth(4.5, 9, age)) +
        P.fsHoldS *
          clamp(o[5] * 1.5 - 0.15 * o[7], -0.7, 0.6) *
          V.fsM *
          mix(1, P.fsFrontS, V.fsFr) *
          mix(0.5, 1, smooth(0, 5, te));
    return L && body > 0 ? age / Math.exp(L * body * (1 - V.k) * smooth(0.5, 2, age)) : age;
  };
  const farProg = (age, te, lk) => {
    const f = look(K, K.F, te, smf),
      L = Math.exp(f[4]) * (1 - P.fsFarZ * V.fsZ);
    const t0 = (P.fsFarDry + 0.8 * V.fsG) * lk,
      end = Math.min(P.fsFarEnd * L * (0.5 + 0.5 * lk), P.life - 0.8);
    const x = (age - t0) / Math.max(3, end - t0);
    //
    if (x <= 0 || x >= 1) return x;
    const k = clamp(P.fsFarK, 0.05, 0.95),
      m = P.fsFarM;
    return x < k ? m * Math.pow(x / k, P.fsFarHold + P.fsFarFH * V.fsG) : m + ((1 - m) * (x - k)) / (1 - k);
  };
  V.prog = (age, lk = 1) => {
    const te = V.now - age,
      p = prog0(clock(age, te), lk);
    if (V.fsF <= 0 || V.k <= 0) return p;
    return mix(p, farProg(age, te, lk), share(te) * V.k);
  };
  //
  V.dry = (m, age, te, v = 0.6, lk = 1) => {
    const a2 = clock(age, te);
    return dry0(a2 !== age ? m + (a2 - age) / Math.max(2.2, P.dryT) : m, age, te, v, lk);
  };
  V.keep = (te) => {
    const f = V.k > 0.5,
      o = look(K, f ? K.F : K.A, te, f ? smf : smp);
    return clamp(
      keep0(te) * mix(1, 0.6, body * o[7]) +
        body *
          (f
            ? P.fsFarP * clamp(o[5] * 1.6, -0.8, 0.8) * fgate(te)
            : 2.5 *
              P.fsPart *
              V.fsM *
              mix(1, P.fsFrontS, V.fsFr) *
              clamp(o[5] - 0.05 * o[7], -0.45, 0.5) *
              mix(0.4, 1, smooth(0, 5, te))) +
        P.fsFarKeep * share(te) * V.fsG,
      -1,
      1.3,
    );
  };
  V.size = (h, age, r, rf) => {
    const z = size0(h, age, r, rf);
    if (V.k <= 0 || !h.gen) return z;
    //
    const f = look(K, K.F, h.t, smf),
      w = V.k * smooth(P.farDry - 1.5, P.farDry + 2.5, age);
    //
    const ev = f[7] * body * fgate(h.t) * V.k * smooth(1, 3, age),
      s = S.slugs[h.n];
    const own = Math.pow((h.sub ? 0.6 : 1.0) / h.size, 0.7 * ev * (1 - w)) * Math.pow(s.fsDev || 1, 0.8 * ev);
    return z * own * mix(1, farScale(f, age, share(h.t)), w) * (1 + P.fsFarH * fsw(f, age) * V.k);
  };
  //
  if (ys0)
    V.youngSize = (h, age) => {
      const z = ys0(h, age);
      if (!h.fsC || V.fsN <= 0) return z;
      const sn = V.fsN * (1 - P.fsEase * smooth(4, 8, age)) * inAt(age, V.fsM);
      const back = Math.pow(clamp(h.fsK / Math.max(h.fsS0, 0.1), 0.4, 2.5), sn);
      const o = look(K, K.A, h.t, smp),
        ks = spineK(P, o, body * V.fsN, age, V.fsM);
      //
      const vj = clamp(P.vK) * P.vJoin * (1 - V.mid) * (1 - V.k) * smooth(P.vJoin0, P.vJoin1, h.t);
      return (
        ((z * back) / ks) *
        (vj > 0 ? Math.exp(-P.vEven * vj * clamp(-Math.log(h.size / (h.sub ? 0.6 : 1.0)), -0.6, 0.6) * sn) : 1)
      );
    };
  V.join = (st, age) => {
    const s = join0(st, age);
    return V.k > 0 ? s * (1 + 0.15 * V.fsF * V.k) : s;
  };
  V.room = () => room0() + Math.max(0, P.fsRoom) * body;
  return V;
}

//
export function bodyHead(rec, h, age, P, V) {
  if (V.fsOn && h.gen && V.k > 0 && h.fsF) {
    const e = V.k * smooth(1.5, 4, age) * (1 - 0.5 * smooth(10, 18, age));
    rec[1] += h.fsF * P.fsFarUp * Math.min(rec[3], 5) * e;
    rec[7] = Math.min(2.3, Math.max(1, rec[7] * (1 - 0.15 * h.fsF * e)));
  }
  if (!V.fsOn || !h.fsC) return rec;
  const e = h.fsC * V.fsN * inAt(age, V.fsM) * (1 - 0.7 * P.fsEase * smooth(4, 8, age));
  if (!(e > 0)) return rec;
  const R0 = V.fsQ[1],
    y0 = V.fsQ[0] - P.sink * Math.max(0, age - 2),
    late = smooth(3.5, 8, age);
  const fr_ = 1 - 0.6 * (V.front || 0) * V.fsM,
    over = P.fsOver * Math.min(R0, 3) * smooth(0.8, 3, age) * fr_;
  rec[0] -= h.fsG * e; //
  if (h.fsR === 3) {
    rec[7] = mix(rec[7], h.fsSt + 0.3 * late, e);
    const p = h.fsP;
    if (p.seen === V.now) {
      const L = p.live,
        d = L[3] * (h.fsTop === 2 ? 0.75 : 0.6),
        a = h.fsA + 0.1 * Math.min(age, 5) * Math.sign(h.fsA),
        n = e * P.fsNest;
      rec[0] = mix(rec[0], L[0] + Math.sin(a) * d * L[7], n);
      rec[1] = mix(rec[1], L[1] + Math.cos(a) * d, n);
      rec[2] = mix(rec[2], L[2] + h.fsZ * L[3], n);
    }
    return rec;
  }
  const nom = R0 * 0.95;
  const seat =
    y0 + 0.1 * R0 + P.fsFree * h.up * R0 + P.fsSeat * (rec[3] - nom) + [-0.2, 0.3, 1][h.fsR] * P.fsLiftS * R0 * fr_;
  rec[1] = mix(rec[1], seat, e * (1 - 0.4 * late));
  if (h.fsR === 2) rec[0] -= over * e;
  rec[7] = clamp(mix(rec[7], h.fsSt + 0.35 * late, e), 0.8, 2.3);
  return rec;
}

//
export function bodyCluster(o, c, s, age, q, fr, P) {
  const V = cur;
  if (!V || !(s.fsC > 0) || c.small) return o;
  const h = c.h;
  const e = inAt(age, V.fsM) * s.fsC * V.fsN;
  if (!(e > 0)) return o;
  if (c.link) {
    const n = (1 - smooth(0.2, 0.8, s.fsD)) * e;
    const r = o[3] * mix(1, P.fsNotch, n);
    o[1] -= (o[3] - r) * P.fsSeat;
    o[3] = r;
  } else if (h && h.fsC) {
    const y = e * (h.seen === V.now ? 1 - smooth(0.6, 1.6, age) : 1);
    if (y > 0) {
      o[0] -= fr.ax[0] * h.fsG * y;
      o[2] -= fr.ax[2] * h.fsG * y;
      const kr = clamp(h.fsK / Math.max(h.fsS0, 0.1), 0.4, 2.5);
      o[3] *= Math.pow(kr, y);
      if (h.fsR !== 3) o[1] += y * (P.fsSeat * (1 - 1 / kr) * o[3] + (h.fsR === 2 ? P.fsLiftS * q[3] : 0));
    }
  }
  return o;
}
