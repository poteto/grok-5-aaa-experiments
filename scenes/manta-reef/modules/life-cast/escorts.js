import { adaptMerit, adaptTimes } from '../../scene/xtr-adapt.js';
import { drawnGrip } from '../../scene/xtr-grip.js';

import { SP, SPECIES } from './species.js';
import { HZ, track, clamp, mix, sstep, wrapA, rng } from './sim.js';
import { NC } from './rig.js';
import { bodyShape } from './mesh.js';
import { hosts } from './host.js';

const TAU = Math.PI * 2,
  DEG = Math.PI / 180;

const GRIP = { k: 6, a0: 0, a1: -0.08, a2: 0.2, stiff: 0.4, bendMax: 1.6 };

export const ESCORT = { trevally: 0, remora: 2, size: 0.27 };

export const SWIM = {
  vmin: 0.5,
  over: 0.8,
  acc: 1.8,
  burst: 2.6,
  brake: 1.5,
  turn: 1.8,
  radius: 0.7,
  slope: 11 * DEG,
  clear: 0.26,
};

const SLOTS = [
  [0.3, -0.2, 1.3],
  [0.9, -0.3, 0.75],
  [-0.6, -0.26, 1.0],
  [-0.75, -0.12, 1.0],
  [0.5, -0.04, 1.8],
  [-0.55, -0.14, 1.95],
];

const mv = (t, k, who, o = {}) => ({ t, k, who, ...o });
export const MERIT = [
  mv(0.0, 'arc', [2], { r: 0.4 }),
  mv(3.6, 'scatter'),
  mv(8.0, 'dash', [2], { r: 0.5 }),
  mv(10.4, 'fan'),
  mv(12.8, 'arc', [1], { r: 0.4 }),
  mv(16.0, 'dash', [0], { r: 0.4 }),
  mv(19.2, 'fan'),
  mv(23.0, 'arc', [1], { r: 0.45 }),
  mv(26.4, 'fan'),
  mv(28.8, 'dash', [0], { r: 0.45 }),
  mv(31.6, 'scatter'),
  mv(34.4, 'dash', [2], { r: 0.4 }),
];

const glide = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u - Math.sin(TAU * u) / TAU);
const leg = (x, d, up, hold, down) => d * (glide(x / up) - glide((x - up - hold) / down));

const MOVES = {
  dash(x, m, i, side, o) {
    const r = m.r || 0.5,
      dn = Math.max(2.2, r * m.back);
    o[2] += leg(x, r, 1.5, 0.2, dn);
    o[0] += leg(x, side * 0.15, 1.6, 0.4, dn);
    return x < 1.5 ? 0.7 : 0;
  },
  arc(x, m, i, side, o) {
    const r = m.r || 0.5,
      f = r * 0.7,
      dn = Math.max(2.4, f * m.back),
      n = m.who.indexOf(i);
    o[2] += leg(x, f, 1.5, 0.2, dn);
    o[0] += leg(x - 0.25, side * r * (1 - 0.25 * n), 1.9, 0.5, 2.6);
    return x < 1.7 ? 0.7 : 0;
  },
  fan(x, m, i, side, o) {
    const A = [0.2, 0.35, -0.2, -0.35, 0.45, -0.45][i],
      F = 0.25 - 0.3 * Math.abs(A);
    o[0] += leg(x, A, 1.8, 0.5, 2.4);
    o[2] += leg(x, F, 1.6, 0.3, 2.2);
    return x < 1.5 ? 0.5 : 0;
  },
  scatter(x, m, i, side, o) {
    const A = [
      [0.35, 0.4],
      [0.55, 0.25],
      [-0.35, 0.45],
      [-0.55, 0.3],
      [0.6, 0.4],
      [-0.6, 0.35],
    ][i];
    const hold = 0.4 + ((i * 3) % 5) * 0.12,
      dn = Math.max(2.6, A[1] * m.back);
    o[0] += leg(x, A[0] * 0.8, 1.5, hold, dn);
    o[2] += leg(x, A[1], 1.4, hold, dn);
    return x < 1.4 ? 1 : 0;
  },
};

function smooth(A, sigma) {
  const n = A.length,
    w = Math.max(1, Math.ceil(sigma * 2.5)),
    K = new Float64Array(2 * w + 1);
  for (let j = -w; j <= w; j++) K[j + w] = Math.exp(-0.5 * (j / sigma) ** 2);
  const o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0,
      c = 0;
    for (let j = Math.max(-w, -i), e = Math.min(w, n - 1 - i); j <= e; j++) {
      s += A[i + j] * K[j + w];
      c += K[j + w];
    }
    o[i] = s / c;
  }
  return o;
}

function smoothPath(A, sigma, hz) {
  const n = A.length,
    w = Math.ceil(sigma * 2.5),
    m = Math.min(n - 1, Math.round(hz * 0.5)),
    E = new Float64Array(n + 2 * w);
  const a = (A[m] - A[0]) / m,
    b = (A[n - 1] - A[n - 1 - m]) / m;
  for (let i = 0; i < E.length; i++) {
    const k = i - w;
    E[i] = k < 0 ? A[0] + a * k : k >= n ? A[n - 1] + b * (k - n + 1) : A[k];
  }
  return smooth(E, sigma).slice(w, w + n);
}

function limitRate(h, lim) {
  const n = h.length,
    lo = Float64Array.from(h),
    hi = Float64Array.from(h),
    o = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    lo[i] = Math.min(lo[i], lo[i - 1] + lim[i]);
    hi[i] = Math.max(hi[i], hi[i - 1] - lim[i]);
  }
  for (let i = n - 2; i >= 0; i--) {
    lo[i] = Math.min(lo[i], lo[i + 1] + lim[i + 1]);
    hi[i] = Math.max(hi[i], hi[i + 1] - lim[i + 1]);
  }
  for (let i = 0; i < n; i++) o[i] = 0.5 * (lo[i] + hi[i]);
  return o;
}

export async function escorts(ctx, env) {
  const MERIT8 = adaptMerit(ctx, MERIT);
  const cfg = { ...ESCORT, ...(ctx.options?.lifeEscortCfg || {}) };
  const T = env.T,
    n = Math.round(T * HZ) + 1;
  const H0 = await hosts(ctx, env);
  if (!H0) return [];
  const merit = MERIT8.filter(() => true);
  H0.flicks = [];
  for (const ts of (env.xtrts ||= adaptTimes(ctx, [3.6, 31.6]))) H0.flicks.push(ts);
  const out_ =
    cfg.trevally > 0
      ? H0.bodies[0].jumps?.length
        ? legs(cfg, env, H0, T, n, merit)
        : trevally(cfg, env, H0, T, n, merit)
      : [];
  if (cfg.remora > 0) out_.push(...remoras(cfg, H0, T, n, await drawn(ctx, H0, T, cfg)));
  return out_;
}

const GRIPS = [
  [0.16, 0.27, 0.018, -0.12],
  [-0.17, 0.27, -0.161, 0.14],
  [0.0, 0.25, -0.34, 0.0],
];
async function drawn(ctx, H0, T, cfg) {
  const lead = H0.bodies[0],
    K = -1,
    mid = [
      [0, 0],
      [0, 0],
    ],
    j = 0,
    a = 0,
    list = [];
  const host0 = (t) => {
    return { ...lead.at(t), s: lead.scale };
  };
  const grip8 = await drawnGrip(ctx, host0, T, GRIPS, cfg.remora),
    host = grip8 ? grip8.host : host0;
  for (let k = 0; k <= K && !grip8; k++) {
    let hv = 0,
      sl = 0;
    mid[0] = [hv, sl];
  }
  for (let i = 0; i < cfg.remora; i++) {
    const [gx, depth0, gz, gy] = GRIPS[i % GRIPS.length],
      depth = grip8 ? 0 : depth0,
      size = 0.52 - 0.06 * i;
    const dz = gz + 0.35 * size;
    if (depth > 0) return null;
    list.push((k) => {
      const t = k / HZ,
        H = grip8 ? grip8.grip(i, t) : host(t),
        lift = grip8 ? 0.012 : 0;
      const hv = grip8 ? 0 : mix(mid[j][0], mid[j + 1][0], a),
        sl = grip8 ? 0 : mix(mid[j][1], mid[j + 1][1], a);
      return {
        p: [0, 1, 2].map(
          (c) => H.p[c] + H.r[c] * gx * H.s + H.f[c] * (gz * H.s + (dz - gz)) + H.u[c] * (hv + sl + lift),
        ),
        f: H.f,
        u: H.u,
        r: H.r,
        gy,
      };
    });
  }
  return list;
}

function legs(cfg, env, host, T, n, merit) {
  const cuts = [0, ...host.bodies[0].jumps.filter((t, i, a) => t - (a[i - 1] || 0) > 1 && t < T - 1), T];
  let all = null;
  for (let s = 0; s < cuts.length - 1; s++) {
    const a = cuts[s],
      b = cuts[s + 1],
      lo = s ? a + 0.01 : -1e9,
      hi = s < cuts.length - 2 ? b - 0.06 : 1e9,
      len = Math.ceil((b - a) * HZ) / HZ;
    const bodies = host.bodies.map((B) => {
      const carry = (t) => {
        const u = clamp(t, lo, hi),
          F = B.at(u),
          e = t - u;
        return e ? { ...F, p: F.p.map((c, i) => c + F.v[i] * e) } : F;
      };
      return {
        ...B,
        at: (t) => carry(t + a),
        skin: (t) => {
          const u = clamp(t + a, lo, hi),
            S = B.skin(u),
            e = t + a - u;
          if (!e) return S;
          const v = B.at(u).v;
          return S.map((c, i) => c + v[i % 3] * e);
        },
      };
    });
    const part = trevally(
      cfg,
      { ...env, view: (t) => env.view(clamp(t + a, a, b - 0.01)) },
      { ...host, bodies },
      len,
      Math.round(len * HZ) + 1,
      merit.map((m) => ({ ...m, t: m.t - a })),
    );
    if (!all) all = part.map(({ track: _, ...f }) => track(new Float32Array(n * NC), n, f));
    const k0 = Math.round(a * HZ),
      k1 = s === cuts.length - 2 ? n : Math.round(b * HZ);
    part.forEach((f, i) => {
      for (let k = k0; k < k1; k++) {
        const j = Math.min(k - k0, f.track.length / NC - 1);
        all[i].track.set(f.track.subarray(j * NC, j * NC + NC), k * NC);
      }
    });
  }
  return all;
}

function trevally(cfg, env, host, T, n, merit) {
  const S = SWIM,
    K = 60,
    dt = 1 / K,
    PRE = 3,
    POST = 5,
    M = Math.round((T + PRE + POST) * K) + 1,
    tOf = (k) => k / K - PRE;
  const MEND = Math.round((T + PRE + 1) * K);
  const lead = host.bodies[0],
    sc = lead.scale;
  const ch = () => new Float64Array(M),
    ch3 = () => [ch(), ch(), ch()];
  const deriv = (a) =>
    a.map((_, k) => {
      const i = Math.max(0, k - 3),
        j = Math.min(M - 1, k + 3);
      return (a[j] - a[i]) / ((j - i) * dt);
    });
  const raw = ch3(),
    hx = ch(),
    hz = ch(),
    bk = ch();
  for (let k = 0; k < M; k++) {
    const b = lead.at(tOf(k));
    for (let c = 0; c < 3; c++) raw[c][k] = b.p[c];
    hx[k] = b.f[0];
    hz[k] = b.f[2];
    bk[k] = clamp(b.r[1], -0.4, 0.4);
  }
  const BK = smooth(bk, 0.6 * K);
  const P = raw.map((a) => smoothPath(a, 0.4 * K, K)),
    Q = raw.map((a) => smoothPath(a, 0.7 * K, K));
  const V = P.map(deriv),
    QV = Q.map(deriv);
  const DX = ch(),
    DZ = ch();
  for (let k = 0; k < M; k++) {
    const hl = Math.hypot(hx[k], hz[k]) || 1;
    DX[k] = QV[0][k] + (0.4 * hx[k]) / hl;
    DZ[k] = QV[2][k] + (0.4 * hz[k]) / hl;
  }
  const SX = smooth(DX, 0.45 * K),
    SZ = smooth(DZ, 0.45 * K);
  const yawH = ch(),
    hs = ch(),
    arcL = ch();
  for (let k = 0; k < M; k++) {
    const y = Math.atan2(SX[k], SZ[k]);
    yawH[k] = k ? yawH[k - 1] + wrapA(y - yawH[k - 1]) : y;
    hs[k] = Math.hypot(V[0][k], V[2][k]);
    if (k) arcL[k] = arcL[k - 1] + Math.max(0.3 * dt, Math.hypot(Q[0][k] - Q[0][k - 1], Q[2][k] - Q[2][k - 1]));
  }
  const hsS = smooth(hs, 0.5 * K),
    wH = deriv(yawH);
  const ahead = (k, d) => {
    const s = arcL[k] + d;
    let lo = k,
      hi = M - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (arcL[m] < s) lo = m;
      else hi = m;
    }
    return lo;
  };
  const lim = Float64Array.from(hsS, (v) => Math.max(0.7, v) * Math.tan(S.slope * 0.75) * dt);
  const YH = smoothPath(limitRate(smoothPath(raw[1], 0.5 * K, K), lim), 0.3 * K, K);
  const SK = 10,
    NS = Math.ceil((MEND / K) * SK) + 12;
  const skins = host.bodies.map((b, idx) => {
    const tab = new Array(NS),
      ctr = new Float32Array(NS * 3);
    for (let i = 0; i < NS; i++) ctr.set(b.at(i / SK - PRE).p, i * 3);
    return { mate: idx > 0, R: b.span * 0.62 + 0.4, ctr, get: (i) => tab[i] || (tab[i] = b.skin(i / SK - PRE)) };
  });
  const push = (x, y, z, t, R, o) => {
    const i = clamp(Math.round((t + PRE) * SK), 0, NS - 1);
    let best = 9;
    o[0] = o[1] = o[2] = 0;
    for (const s of skins) {
      const cx = x - s.ctr[i * 3],
        cy = y - s.ctr[i * 3 + 1],
        cz = z - s.ctr[i * 3 + 2],
        RR = s.R + R;
      if (cx * cx + cy * cy + cz * cz > RR * RR) continue;
      const A = s.get(i);
      let d2 = 81,
        bi = -1;
      for (let j = 0; j < A.length; j += 3) {
        const a = x - A[j],
          b = y - A[j + 1],
          c = z - A[j + 2],
          d = a * a + b * b + c * c;
        if (d < d2) {
          d2 = d;
          bi = j;
        }
      }
      const d = Math.sqrt(d2);
      if (d < best) best = d;
      if (d < R && bi >= 0) {
        let a = (x - A[bi]) / (d || 1),
          b = (y - A[bi + 1]) / (d || 1),
          c = (z - A[bi + 2]) / (d || 1);
        const cl = Math.hypot(cx, cy, cz) || 1;
        a += (0.6 * cx) / cl;
        b += (0.6 * cy) / cl;
        c += (0.6 * cz) / cl;
        if (s.mate) {
          a *= 0.5;
          c *= 0.5;
          b += cy < 0.3 ? -0.8 : 0.8;
        } else b *= 0.3;
        const g = (R - d) / (Math.hypot(a, b, c) || 1);
        o[0] += a * g;
        o[1] += b * g;
        o[2] += c * g;
      }
    }
    return best;
  };
  const nar = ch().fill(1);
  try {
    for (let k = 0; k < M; k += 6) {
      const c = env.view(clamp(tOf(k), 0, T - 0.01)).position,
        dx = c[0] - P[0][k],
        dy = c[1] - P[1][k],
        dz = c[2] - P[2][k],
        l = Math.hypot(dx, dy, dz) || 1;
      const across = Math.abs(dx * Math.cos(yawH[k]) - dz * Math.sin(yawH[k])) / l,
        under = Math.abs(dy) / l;
      const g = 1 - 0.4 * sstep(0.55, 0.9, across) * sstep(0.1, 0.3, under);
      for (let j = k; j < Math.min(M, k + 6); j++) nar[j] = g;
    }
  } catch (e) {
    nar.fill(1);
  }
  const NAR = smooth(nar, 0.5 * K);
  const R0 = rng(77),
    out_ = [],
    done = [],
    o3 = [0, 0, 0];
  for (let idx = 0; idx < cfg.trevally; idx++) {
    const i = idx % 6,
      lap = Math.floor(idx / 6),
      home = [SLOTS[i][0] * (1 + 0.3 * lap), SLOTS[i][1] - 0.1 * lap, SLOTS[i][2] + 0.5 * lap];
    const side = home[0] >= 0 ? 1 : -1,
      size = cfg.size * (0.88 + 0.24 * R0());
    const moves = merit
      .filter((m) => !m.who || m.who.includes(i))
      .map((m) => {
        const t = m.t + (m.who ? m.who.indexOf(i) * 0.25 : ((i * 5) % 6) * (m.k === 'scatter' ? 0.03 : 0.08));
        const k = clamp(Math.round((t + 1.8 + PRE) * K), 0, M - 1);
        return { ...m, t, back: clamp(2 / Math.max(0.25, (hsS[k] - S.vmin) * 0.9), 2.5, 5) };
      });
    const ph0 = R0() * TAU,
      j1 = R0() * TAU,
      j2 = R0() * TAU,
      j3 = R0() * TAU;
    const G = ch3(),
      urge = new Float32Array(M),
      o = [0, 0, 0];
    for (let k = 0; k < M; k++) {
      const t = tOf(k);
      o[0] = home[0] + 0.1 * Math.sin(t * 0.6 + j1) + 0.05 * Math.sin(t * 0.95 + j3);
      o[1] = home[1] + 0.03 * Math.sin(t * 0.5 + j2);
      o[2] = home[2] + 0.18 * Math.sin(t * 0.65 + j2 * 2);
      let u = 0;
      for (const m of moves) {
        const x = t - m.t;
        if (x >= 0 && x < 8) u = Math.max(u, MOVES[m.k](x, m, i, side, o));
      }
      urge[k] = u;
      const ka = ahead(k, o[2] * sc),
        ya = mix(yawH[k], yawH[ka], 0.6),
        fx = Math.sin(ya),
        fz = Math.cos(ya);
      const wide = (1 - 0.45 * sstep(0.3, 1.0, Math.abs(wH[k]))) * NAR[k];
      o[2] += (1 - NAR[k]) * 0.6;
      const bx = P[0][k] + mix(Math.sin(yawH[k]) * o[2] * sc, Q[0][ka] - Q[0][k], 0.5),
        bz = P[2][k] + mix(Math.cos(yawH[k]) * o[2] * sc, Q[2][ka] - Q[2][k], 0.5);
      G[0][k] = bx + fz * o[0] * wide * sc;
      G[2][k] = bz - fx * o[0] * wide * sc;
      G[1][k] = YH[k] + clamp(0.5 * (Q[1][ka] - Q[1][k]), -0.5, 0.5) + (o[1] + 0.5 * BK[k] * o[0]) * sc;
    }
    G[0] = smoothPath(G[0], 0.18 * K, K);
    G[2] = smoothPath(G[2], 0.18 * K, K);
    G[1] = smoothPath(limitRate(smoothPath(G[1], 0.3 * K, K), lim), 0.25 * K, K);
    const SH = ch3();
    const shift = (src, R, gain) => {
      const st = 6,
        m = Math.ceil(MEND / st),
        C = [0, 1, 2].map(() => new Float64Array(m));
      let any = false;
      for (let q = 0; q < m; q++) {
        const k = q * st,
          x = src[0][k],
          y = src[1][k],
          z = src[2][k];
        push(x, y, z, tOf(k), R, o3);
        const c = env.sdf(x, y, z);
        if (c < 0.7) o3[1] += 0.7 - c;
        if (o3[0] || o3[1] || o3[2]) {
          any = true;
          for (let e = 0; e < 3; e++) C[e][q] = o3[e] * gain;
        }
      }
      if (!any) return false;
      for (let e = 0; e < 3; e++) {
        const D = new Float64Array(m);
        for (let q = 0; q < m; q++) {
          let v = 0;
          for (let j = -6; j <= 9; j++) {
            const c = C[e][clamp(q + j, 0, m - 1)] * (1 - Math.abs(j) / 12);
            if (Math.abs(c) > Math.abs(v)) v = c;
          }
          D[q] = v;
        }
        const B = smooth(D, 4);
        for (let k = 0; k < M; k++) {
          const f = Math.min(m - 1.001, k / st),
            q = Math.floor(f),
            s = clamp(SH[e][k] + mix(B[q], B[q + 1], f - q), -1.2, 1.2);
          G[e][k] += s - SH[e][k];
          SH[e][k] = s;
        }
      }
      return true;
    };
    shift(G, S.clear + 0.12, 1.2);
    shift(G, S.clear + 0.06, 1.2);
    G[1] = smoothPath(limitRate(G[1], lim), 0.2 * K, K);
    const X = ch3(),
      YAW = ch(),
      PIT = ch(),
      SPD = ch(),
      WR = ch(),
      ACC = ch();
    const swim = () => {
      const GV = G.map(deriv),
        GY = ch();
      for (let k = 0; k < M; k++) {
        const y = Math.atan2(GV[0][k] + 0.5 * Math.sin(yawH[k]), GV[2][k] + 0.5 * Math.cos(yawH[k]));
        GY[k] = k ? GY[k - 1] + wrapA(y - GY[k - 1]) : y;
      }
      const GW = smooth(deriv(GY), 0.1 * K);
      let x = G[0][0],
        y = G[1][0],
        z = G[2][0],
        yaw = GY[0],
        w = 0,
        pit = 0,
        pw = 0;
      let v = Math.max(S.vmin, hs[0]),
        a = 0,
        ax = 0,
        ay = 0,
        az = 0,
        near = 9;
      for (let k = 0; k <= MEND; k++) {
        const t = tOf(k),
          kf = k + 6;
        const ex = G[0][k] - x,
          ey = G[1][k] - y,
          ez = G[2][k] - z;
        const fx = Math.sin(yawH[k]),
          fz = Math.cos(yawH[k]);
        const ga = GV[0][kf] * fx + GV[2][kf] * fz,
          gc = GV[0][kf] * fz - GV[2][kf] * fx;
        const u = urge[k],
          um = Math.min(1, u),
          kp = 1.4 + 0.5 * um;
        const close = (e, cap) => Math.sign(e) * Math.min(cap, kp * Math.abs(e), Math.sqrt(2 * Math.abs(e)));
        const gs = Math.hypot(ga, gc),
          lean = 0.25 + 0.6 * (1 - sstep(0.3, 1.2, gs));
        const ca = ga + lean,
          cl = Math.hypot(ca, gc) || 1,
          cx = (fx * ca + fz * gc) / cl,
          cz = (fz * ca - fx * gc) / cl;
        const ea = ex * cx + ez * cz,
          ec = ex * cz - ez * cx;
        const sp = Math.max(S.vmin, Math.max(0, ga * ca + gc * gc) / cl + close(ea, 0.7 + 0.3 * um));
        const corr = clamp(Math.atan2(kp * ec, Math.max(sp, 1.2)), -0.6, 0.6),
          cc = Math.cos(corr),
          sn = Math.sin(corr);
        let dx = (cx * cc + cz * sn) * sp,
          dz = (cz * cc - cx * sn) * sp,
          dy = GV[1][kf] + 1.2 * ey;
        if (k % 3 === 0) {
          const la = 0.4,
            cp = Math.cos(pit),
            lx = x + Math.sin(yaw) * cp * v * la,
            ly = y + Math.sin(pit) * v * la,
            lz = z + Math.cos(yaw) * cp * v * la;
          let tx = 0,
            ty = 0,
            tz = 0;
          near = push(x, y, z, t, S.clear + 0.1, o3);
          tx += o3[0] * 5;
          ty += o3[1] * 5;
          tz += o3[2] * 5;
          near = Math.min(near, push(lx, ly, lz, t + la, S.clear + 0.1, o3));
          tx += o3[0] * 4;
          ty += o3[1] * 4;
          tz += o3[2] * 4;
          const c = env.sdf(lx, ly, lz);
          if (c < 0.6) ty += (0.6 - c) * 4;
          for (const D of done) {
            const qx = lx - D[0][k + 24],
              qy = ly - D[1][k + 24],
              qz = lz - D[2][k + 24],
              d = Math.hypot(qx, qy, qz);
            if (d < 0.4 && d > 1e-4) {
              const g = ((0.4 - d) / d) * 4;
              tx += qx * g;
              ty += qy * g * 0.3;
              tz += qz * g;
            }
          }
          const f = 1 - Math.exp(-3 * dt * 5);
          ax += (tx - ax) * f;
          ay += (ty - ay) * f;
          az += (tz - az) * f;
        }
        dx += ax;
        dy += ay;
        dz += az;
        const urgent = Math.max(u, sstep(S.clear + 0.1, S.clear - 0.15, near));
        const err = wrapA(Math.atan2(dx, dz) - yaw);
        const wmax = Math.min(S.turn * (0.85 + 0.15 * Math.min(1, urgent)), v / S.radius);
        const wd = clamp(clamp(GW[kf], -2, 2) * 0.8 + err * (3 + 1 * urgent), -wmax, wmax),
          wa = 6 + 4 * urgent;
        w += clamp((wd - w) * 7, -wa, wa) * dt;
        const dh = Math.hypot(dx, dz);
        const pr = Math.atan2(dy, Math.max(dh, 0.8)),
          soft = S.slope * 0.7,
          over = Math.abs(pr) - soft;
        const pd = over <= 0 ? pr : Math.sign(pr) * (soft + (S.slope - soft) * Math.tanh(over / (S.slope - soft)));
        pw += (clamp((pd - pit) * 3, -0.6, 0.6) - pw) * (1 - Math.exp(-dt * 7));
        const vmax = Math.max(1.6, hsS[k] + S.over);
        const vd = clamp(Math.hypot(dh, dy) * (1 - 0.2 * sstep(1.0, 2.2, Math.abs(err))), S.vmin, vmax);
        const amax = mix(S.acc, S.burst, Math.min(1, urgent)),
          bmax = S.brake + 0.6 * urgent;
        const ad = clamp((vd - v) * (3.5 + 1.5 * urgent), -bmax, amax);
        a += clamp(ad - a, -10 * dt, 11 * dt);
        X[0][k] = x;
        X[1][k] = y;
        X[2][k] = z;
        YAW[k] = yaw;
        PIT[k] = pit;
        SPD[k] = v;
        WR[k] = w;
        ACC[k] = a;
        v = Math.max(S.vmin, v + a * dt);
        if (v <= S.vmin && a < 0) a = 0;
        yaw += w * dt;
        pit = clamp(pit + pw * dt, -S.slope, S.slope);
        const cp = Math.cos(pit);
        x += Math.sin(yaw) * cp * v * dt;
        y += Math.sin(pit) * v * dt;
        z += Math.cos(yaw) * cp * v * dt;
      }
      for (let k = MEND + 1; k < M; k++) for (let c = 0; c < 3; c++) X[c][k] = X[c][MEND];
    };
    swim();
    for (let it = 0; it < 3; it++) {
      if (!shift(X, S.clear, 1.6)) break;
      swim();
    }
    done.push(X.map((a) => Float32Array.from(a)));
    const out = new Float32Array(n * NC),
      N2 = MEND + 1;
    const thr = new Float64Array(N2);
    for (let k = 0; k < N2; k++) {
      const v = SPD[k];
      thr[k] =
        2.2 * ACC[k] + 0.5 * v * v + 0.5 * v + 5 * Math.max(-0.15, Math.sin(PIT[k])) * Math.min(1.5, 0.4 + v * 0.5);
    }
    const TH = smooth(thr, 0.05 * K),
      WS = smooth(WR.subarray(0, N2), 0.08 * K),
      AS = smooth(ACC.subarray(0, N2), 0.1 * K);
    let ph = ph0,
      pph = ph0,
      roll = 0,
      eff = 0.4;
    const bendAt = (k) => {
      k = clamp(k, 0, N2 - 1);
      return 0.4 * Math.tanh(((WS[k] / Math.max(SPD[k], 0.8)) * size * 1.5) / 0.4);
    };
    for (let k = PRE * K - 60; k <= (PRE + T) * K; k++) {
      const e = clamp((TH[Math.min(N2 - 1, k + 11)] - 0.6) / 2.6, 0, 1);
      eff += (e - eff) * (1 - Math.exp(-dt * (e > eff ? 25 : 10)));
      const v = SPD[k],
        amp = 0.2 + 0.85 * Math.pow(eff, 0.7);
      ph += TAU * clamp(2.2 + (v / size) * 0.35 + 2.0 * eff, 2.2, 6.5) * dt;
      pph += TAU * 2.5 * dt;
      roll += (clamp(WS[k] * 0.22 * Math.min(1.3, 0.5 + v * 0.4), -0.3, 0.3) - roll) * (1 - Math.exp(-dt * 8));
      const q = k - PRE * K;
      if (q < 0 || q % 2) continue;
      const vx = X[0][k + 2] - X[0][k - 2],
        vy = X[1][k + 2] - X[1][k - 2],
        vz = X[2][k + 2] - X[2][k - 2];
      const yaw = YAW[k] + wrapA(Math.atan2(vx, vz) - YAW[k]),
        pit = Math.atan2(vy, Math.hypot(vx, vz));
      const brake = clamp((-AS[k] - 0.6) / 1.5, 0, 0.5),
        tn = clamp(WS[k] / 2, -1, 1);
      out.set(
        [
          X[0][k],
          X[1][k],
          X[2][k],
          yaw,
          pit,
          roll,
          ph,
          amp,
          pph,
          0.15 + 0.5 * brake,
          Math.max(brake, Math.max(0, tn) * 0.6),
          Math.max(brake, Math.max(0, -tn) * 0.6),
          clamp(0.45 + brake + Math.abs(tn) * 0.4 - eff * 0.3, 0, 1),
          bendAt(k + 3),
          bendAt(k),
          bendAt(k - 5),
          -tn * 0.25,
          0,
          0,
          0,
          0,
          0,
          0.15 * sstep(0.5, 1, eff),
        ],
        (q / 2) * NC,
      );
    }
    out_.push(
      track(out, n, {
        sp: SP.trevally,
        name: 'trevally',
        size,
        seed: R0(),
        variant: R0(),
        build: 1,
        alt: 2.6,
        fade: 0.5,
        escort: true,
        log: [],
        wave: 0.9 + 0.2 * R0(),
      }),
    );
  }
  return out_;
}

function remoraTail(t, i, ph0, o, k, flicks) {
  const per = 3.1 + i * 0.9,
    fx = (t + i * 1.3) % per,
    sg = Math.floor((t + i * 1.3) / per) % 2 ? 1 : -1;
  let fl = sg * 1.6 * Math.exp(-fx * 3) * Math.sin(fx * 8);
  for (const ts of flicks) {
    const x = t - ts - i * 0.15;
    if (x > 0) fl += 1.8 * Math.exp(-x * 2.5) * Math.sin(x * 9);
  }
  const sway = 1.2 * Math.sin(t * 2.1 + ph0) + 0.6 * Math.sin(t * 3.7 + ph0 * 2);
  const ph = ph0 + t * TAU * 1.1;
  o.set(
    [
      ph,
      0.6 + 0.3 * Math.exp(-fx * 3),
      ph * 0.5,
      0.1,
      0,
      0,
      0.2,
      0,
      clamp((sway * 0.6 + fl * 0.6) * 0.3, -0.5, 0.5),
      clamp((sway + fl) * 0.3, -0.6, 0.6),
      clamp(fl * 0.2, -0.5, 0.5),
      0,
      0,
      0,
      0,
      0,
      0,
    ],
    k + 6,
  );
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function orient(f, up, prev) {
  let yaw = Math.atan2(f[0], f[2]);
  if (prev) yaw = prev[0] + wrapA(yaw - prev[0]);
  const pitch = Math.asin(clamp(f[1], -1, 1));
  const x0 = [Math.cos(yaw), 0, -Math.sin(yaw)],
    y0 = [f[1] * x0[2], f[2] * x0[0] - f[0] * x0[2], -f[1] * x0[0]];
  let roll = Math.atan2(up[0] * x0[0] + up[2] * x0[2], dot(up, y0));
  if (prev) roll = prev[2] + wrapA(roll - prev[2]);
  return [yaw, pitch, roll];
}

const DISCS = [
  [0.16, 0.2, -0.12],
  [-0.17, 0.0, 0.14],
  [0.0, -0.2, 0.0],
];

function remoras(cfg, host, T, n, grip = null) {
  const B = host.belly,
    R = rng(77),
    shape = bodyShape(SPECIES[SP.remora]),
    DISC = 0.15;
  const fish = [];
  for (let i = 0; i < cfg.remora; i++) {
    const [gx, gz, gy] = DISCS[i % DISCS.length],
      size = 0.52 - 0.06 * (i % 3),
      L = size / B.scale;
    const dx = Math.sin(gy),
      dz = Math.cos(gy);
    const on = (s, w = 0) => B.rest(gx + dx * (DISC - s) * L + dz * w, gz + dz * (DISC - s) * L - dx * w);
    const st = [0.25, 0.34, 0.42, 0.5, 0.6, 0.7].map((s) => ({ s, q: on(s), top: (shape.top(s) - 0.012) * size }));
    fish.push({
      i,
      size,
      disc: on(DISC),
      a: on(DISC - 0.08),
      b: on(DISC + 0.12),
      l: on(DISC, 0.06),
      r: on(DISC, -0.06),
      st,
      top: shape.top(DISC) * size,
      out: new Float32Array(n * NC),
      ph0: R() * TAU,
      prev: null,
    });
  }
  for (let k = 0; k < n; k++) {
    const t = k / HZ;
    B.set(t);
    for (const F of fish) {
      const G = grip && grip[F.i] ? grip[F.i](k) : null;
      const at = G
        ? (q) => [0, 1, 2].map((c) => G.p[c] + (G.r[c] * (q.x - F.disc.x) + G.f[c] * (q.z - F.disc.z)) * B.scale)
        : B.at;
      const p = at(F.disc),
        t0 = unit(sub(at(F.a), at(F.b))),
        side = unit(sub(at(F.l), at(F.r)));
      let up = unit(cross(t0, side));
      const f0 = unit(cross(side, up));
      let lo = -1;
      for (const s of F.st) {
        const d = sub(at(s.q), p),
          al = Math.min(-0.02, dot(d, f0)),
          h = dot(d, up) - (s.top - F.top);
        lo = Math.max(lo, h / al);
      }
      const tilt = G ? 0.02 : Math.atan(clamp(lo, -0.3, 0.3));
      const c = Math.cos(tilt),
        sn = Math.sin(tilt);
      const f = [0, 1, 2].map((e) => f0[e] * c + up[e] * sn);
      up = [0, 1, 2].map((e) => up[e] * c - f0[e] * sn);
      const back = (0.5 - DISC) * F.size,
        sink = F.top - 0.003;
      const ctr = [0, 1, 2].map((e) => p[e] - f[e] * back - up[e] * sink);
      F.prev = orient(f, up, F.prev);
      F.out.set([...ctr, ...F.prev], k * NC);
      remoraTail(t, F.i, F.ph0, F.out, k * NC, host.flicks);
    }
  }
  return fish.map((F) =>
    track(F.out, n, {
      sp: SP.remora,
      name: 'remora',
      size: F.size,
      seed: R(),
      variant: R(),
      build: 1,
      alt: 2.6,
      fade: 1,
      escort: true,
      log: [],
      wave: 1,
      swim: GRIP,
    }),
  );
}
