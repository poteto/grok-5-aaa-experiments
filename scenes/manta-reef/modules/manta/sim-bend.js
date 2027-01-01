import { BEND } from './bend.js';
import { writeWing, sparAt } from './wing-keys.js';
import { MUSCLE, TAIL_VIS } from './flesh.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const soft = (x, m) => m * Math.tanh(x / m);

export const STROKE = {
  top: 0.12,
  least: 0.94,
  most: 1.06,
  asym: 0.26,
  full: 0.66,
  tuck: 0.04,
  drift: 0.05,
  idleT: 3.2,
  slowT: 3.6,
  maxHz: 0.38,
  ease: 1.0,
  build: 0.8,
  tailLen: 1.22,
  tailTurn: 1.6,
  tailBeat: 0.21,
  tailSway: 0.09,
  tailSag: 0.12,
  tailMax: 0.62,
  heave: 0.28,
  nod: 0.055,
  fin: 0.15,
  finMate: 0.5,
  apart: 0.25,
  ...(globalThis.__STROKE || {}),
};
const P = STROKE;
const N = BEND.n;
const wrapH = (x) => x - Math.round(x);

const HZ = 30,
  DT = 1 / HZ;
function blur(a, sigma) {
  const n = a.length,
    R = Math.ceil((2.5 * sigma) / DT),
    w = new Float64Array(2 * R + 1);
  let sum = 0;
  for (let k = -R; k <= R; k++) sum += w[k + R] = Math.exp(-0.5 * ((k * DT) / sigma) ** 2);
  const o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -R; k <= R; k++) {
      const j = i + k;
      s += w[k + R] * a[j < 0 ? 0 : j >= n ? n - 1 : j];
    }
    o[i] = s / sum;
  }
  return o;
}
const deriv = (a) =>
  a.map((_, i) => {
    const j = Math.max(0, i - 1),
      k = Math.min(a.length - 1, i + 1);
    return (a[k] - a[j]) / ((k - j) * DT);
  });
function follow(u, hz, zeta) {
  const w = TAU * hz,
    o = new Float64Array(u.length),
    h = DT / 4;
  let x = u[0],
    v = 0;
  for (let i = 0; i < u.length; i++) {
    o[i] = x;
    for (let k = 0; k < 4; k++) {
      v += (w * w * (u[i] - x) - 2 * zeta * w * v) * h;
      x += v * h;
    }
  }
  return o;
}

export function simBend(read, { t0 = -10, t1 = 42, scale = 1, seed = 0, twist = 1, others = [] } = {}) {
  const n = Math.max(2, Math.round((t1 - t0) * HZ) + 1),
    T = (i) => t0 + i * DT;
  const S = Array.from({ length: n }, (_, i) => read(T(i)));
  const col = (f) => Float64Array.from(S, f);
  const at = (a, t) => {
    const f = clamp((t - t0) * HZ, 0, n - 1.000001),
      i = Math.floor(f),
      u = f - i;
    return a[i] + (a[i + 1] - a[i]) * u;
  };
  const cr = (a, t) => {
    const f = clamp((t - t0) * HZ, 0, n - 1.000001),
      i = Math.floor(f),
      u = f - i;
    const p1 = a[i],
      p2 = a[i + 1],
      p0 = i ? a[i - 1] : 2 * p1 - p2,
      p3 = i + 2 < n ? a[i + 2] : 2 * p2 - p1;
    return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
  };
  const raw = col((s) => s.phase);
  const coast = blur(
    col((s) => Math.max(clamp(s.coast, 0, 1), 1 - sm(0.1, 0.4, Math.max(s.ampL, s.ampR)))),
    P.ease,
  ).map((c) => sm(0.03, 0.97, c));
  const sq = Math.sqrt(scale),
    fIdle = 1 / (P.idleT + [0, -0.15, 0.15, -0.25, 0.25][seed % 5]),
    fMax = P.maxHz / Math.min(1, sq),
    fMin = 1 / P.slowT;
  const rate0 = blur(
      deriv(raw).map((v) => clamp(v, 0, 1)),
      0.3,
    ),
    rateS = blur(rate0, 0.8 * P.build);
  const free = blur(
    coast.map((c, i) => Math.max(sm(0.35, 0.8, c), 1 - sm(0.4 * fIdle, 0.6 * fIdle, rate0[i]))),
    0.4,
  );
  const rate = rateS.map((v, i) => {
    const w = clamp(v, fMin, fMax);
    return w + (fIdle - w) * free[i];
  });
  const phase = new Float64Array(n);
  phase[0] = raw[0];
  const i0 = clamp(Math.round(-t0 * HZ), 0, n - 1);
  for (let i = 1; i < n; i++) phase[i] = phase[i - 1] + 0.5 * (rate[i - 1] + rate[i]) * DT;
  {
    const e0 = wrapH(raw[i0] - phase[i0]);
    for (let i = 0; i < n; i++) phase[i] += e0;
  }
  const off0 = (i) => rateS[i] < fMin - 0.006 || rateS[i] > fMax + 0.006 || free[i] > 0.05;
  for (let i = Math.max(1, i0); i < n; i++) {
    if (!off0(i)) continue;
    let j = i;
    while (j < n - 1 && (off0(j) || off0(Math.min(n - 1, j + 30)))) j++;
    if (j >= n - 1) break;
    let best = null;
    for (const [pre, post] of [
      [15, 45],
      [30, 90],
      [45, 150],
      [60, 240],
      [90, 360],
    ]) {
      const beg = Math.max(0, i - pre),
        end = Math.min(n - 1, j + post),
        e0 = wrapH(raw[end] - phase[end]);
      for (const err of [e0, e0 > 0 ? e0 - 1 : e0 + 1]) {
        let cost = (0.002 * (pre + post)) / HZ,
          ok = true;
        for (let k = beg; k < end; k += 3) {
          const u = (k - beg) / (end - beg),
            r = rate[k] + (err * 6 * u * (1 - u)) / ((end - beg) * DT);
          if (
            r > Math.max(rate[k] + 1e-6, Math.min(fMax, 0.36 / Math.min(1, sq))) ||
            r < Math.min(rate[k] - 1e-6, fMin)
          ) {
            ok = false;
            break;
          }
          cost += 3 * DT * ((r - rate[k]) / fIdle) ** 2;
        }
        if (ok && (!best || cost < best.cost)) best = { cost, err, beg, end };
      }
    }
    if (best) for (let k = best.beg; k < n; k++) phase[k] += best.err * sm(best.beg, best.end, k);
    i = j;
  }
  for (let i = 1; i < n; i++) phase[i] = Math.max(phase[i], phase[i - 1] + 0.95 * fMin * DT);
  if (others.length && P.apart > 0) {
    const G = 30,
      NS = 100,
      steps = [];
    for (let i = i0; i < n && T(i) <= 36.5; i += G) steps.push(i);
    if (steps.length > 1) {
      const O = steps.map((i) =>
        [0, 0.5].map((h) => {
          const j = Math.min(n - 1, i + Math.round(h * G));
          return others.map((g) => phase[j] - g(T(j)));
        }),
      );
      const cost = (k, st) => {
        let c = 0;
        for (const row of O[k])
          row.forEach((e, m) => {
            const d = Math.abs(wrapH(e + st / NS));
            c += (m ? 0.25 : 1) * (1 - sm(0.6 * P.apart, 1.1 * P.apart, d));
          });
        return c / 2;
      };
      let C = Float64Array.from({ length: NS }, (_, st) => cost(0, st) + 0.3 * Math.abs(wrapH(st / NS)));
      const back = [];
      for (let k = 1; k < steps.length; k++) {
        const i = steps[k],
          r = (phase[i] - phase[steps[k - 1]]) / (G * DT),
          Cn = new Float64Array(NS).fill(1e9),
          bk = new Int16Array(NS);
        for (let st = 0; st < NS; st++) {
          const c0 = cost(k, st);
          for (let d = -4; d <= 4; d++) {
            const rr = r + d / NS / (G * DT);
            if ((d > 0 && rr > Math.max(r, Math.min(fMax, 0.37))) || (d < 0 && rr < fMin * 0.97)) continue;
            const pr = (st - d + NS) % NS,
              v = C[pr] + c0 + 0.04 * d * d;
            if (v < Cn[st]) {
              Cn[st] = v;
              bk[st] = pr;
            }
          }
        }
        C = Cn;
        back.push(bk);
      }
      let st = 0;
      for (let q = 1; q < NS; q++) if (C[q] < C[st]) st = q;
      const path = new Float64Array(steps.length);
      path[steps.length - 1] = st;
      for (let k = steps.length - 1; k > 0; k--) {
        const pr = back[k - 1][st];
        let d = st - pr;
        d -= NS * Math.round(d / NS);
        path[k - 1] = path[k] - d;
        st = pr;
      }
      const base = wrapH(path[0] / NS) - path[0] / NS;
      const off = blur(
        phase.map((_, i) => {
          const u = clamp((i - i0) / G, 0, steps.length - 1.000001),
            k = Math.floor(u);
          return base + (path[k] + (path[k + 1] - path[k]) * (u - k)) / NS;
        }),
        1.0,
      );
      for (let i = 0; i < n; i++) phase[i] += off[i];
    }
  }
  const bank = blur(
      col((s) => s.bank),
      0.5,
    ),
    turn = blur(
      col((s) => s.turn),
      0.6,
    );
  const trim = blur(
    col((s) => clamp(s.trim, -0.12, 0.12)),
    0.6,
  );
  const feed = blur(
    col((s) => clamp(s.feed, 0, 1)),
    0.4,
  );
  const aL = blur(
      col((s) => clamp(s.ampL, 0, 1.4)),
      0.8,
    ),
    aR = blur(
      col((s) => clamp(s.ampR, 0, 1.4)),
      0.8,
    );
  const force = blur(
    col((s) => 0.7 + 0.72 * clamp(((s.amp ?? 0.5 * (s.ampL + s.ampR)) - 1.02) / 0.11, -0.3, 1.2)),
    0.8,
  );
  const depth = force.map((f, i) => {
    const d = clamp(1 + 0.12 * (f - 1.2), P.least, P.most);
    return d + (P.least - d) * coast[i];
  });
  const eff = depth;
  const bal = blur(
    aL.map((v, i) => {
      const tn = Math.sign(turn[i]) * sm(0.06, 0.3, Math.abs(turn[i])),
        g = Math.sign(tn) * Math.log((v + 0.05) / (aR[i] + 0.05));
      return tn * clamp(Math.max(g, P.asym), 0, 1.3 * P.asym);
    }),
    0.8,
  );
  const rollRate = blur(
    deriv(
      blur(
        col((q) => q.bank),
        0.1,
      ),
    ),
    0.3,
  );
  const split = blur(
    col((q, i) => 0.3 * Math.tanh(((0.8 * q.turn * 0.9 * scale) / Math.max(0.5, q.speed) + 0.4 * rollRate[i]) / 0.3)),
    0.4,
  );
  const effort = [1, -1].map((sg) => force.map((f, i) => (f / Math.cos(clamp(bank[i], -1, 1))) * (1 + sg * split[i])));
  let eLo = 9,
    eHi = 0;
  for (const e of effort)
    for (let i = i0; i < n; i++) {
      eLo = Math.min(eLo, e[i]);
      eHi = Math.max(eHi, e[i]);
    }
  const eSpan = Math.max(0.5, eHi - eLo);
  const hash = (k, m) => {
    const v = Math.sin(k * 127.1 + m * 311.7 + seed * 74.7) * 43758.5453;
    return 2 * (v - Math.floor(v)) - 1;
  };
  const vary = (p, m) => {
    const k = Math.floor(p),
      u = sm(0, 1, p - k);
    return hash(k, m) + (hash(k + 1, m) - hash(k, m)) * u;
  };
  const sd = seed * 2.3 + 0.7,
    A0 = seed === 0 ? 0 : seed === 1 ? 2.6 : 1.3 * seed + 0.7,
    WA = TAU / 36;
  const W = [0, 1].map((side) => {
    const sg = side ? -1 : 1,
      w = {};
    for (const k of ['d', 'set', 'in', 'sw', 'dph', 'load']) w[k] = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const A = WA * T(i) + A0,
        b = Math.exp(0.5 * sg * bal[i]);
      w.d[i] = depth[i] * b * (1 + P.drift * (0.75 * vary(phase[i] - 0.3, 1) + 0.45 * vary(phase[i] - 0.3, 2 + side)));
      w.set[i] = 0.5 * trim[i];
      w.in[i] = clamp((-sg * bank[i]) / P.full, -1.1, 1.1);
      w.sw[i] = P.tuck * clamp((sg * bal[i]) / Math.max(0.05, P.asym), -1, 1);
      w.dph[i] = sg * (0.012 * Math.sin(3 * A + 0.5) + 0.012 * vary(phase[i] - 0.3, 5));
      w.load[i] = (0.6 + 0.55 * clamp((effort[side][i] - eLo) / eSpan, 0, 1)) * (1 - 0.5 * coast[i]);
    }
    return w;
  });
  const cyc = (w, t) => cr(phase, t) - P.top + at(w.dph, t);
  function bendWings(out, off, t) {
    for (let side = 0; side < 2; side++) {
      const w = W[side];
      writeWing(out, off + side * 8 * N, cyc(w, t), at(w.d, t), at(w.in, t), at(w.set, t), twist, at(w.sw, t));
    }
  }
  const H = 0.5 * P.heave * scale;
  const heave = blur(
    phase.map((p, i) => -H * Math.min(1.05, eff[i]) * Math.cos(TAU * (p - 0.12))),
    0.1,
  );
  const nod = blur(
    phase.map((p, i) => P.nod * Math.min(1.05, eff[i]) * Math.sin(TAU * (p - 0.1))),
    0.1,
  );
  const tense = (u) => {
    const o = new Float64Array(n);
    let x = u[0];
    for (let i = 0; i < n; i++) {
      x += (u[i] - x) * (1 - Math.exp(-DT / (u[i] > x ? 0.12 : 0.4)));
      o[i] = x;
    }
    return blur(o, 0.06);
  };
  for (const w of W) {
    const pz = new Float64Array(n),
      hy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = phase[i] - P.top + w.dph[i];
      pz[i] = sparAt(p, w.d[i], w.in[i], w.set[i], 0.6)[1];
      hy[i] = sparAt(p + 0.12, w.d[i], 0, 0, 1.2)[0];
    }
    const v = deriv(blur(hy, 0.08)),
      V = 0.6;
    w.pose = blur(
      pz.map((k) => 1.2 * Math.tanh(k / 1.1)),
      0.08,
    );
    w.down = tense(v.map((x, i) => clamp(-x / V, 0, 1) * w.load[i]));
    w.up = tense(v.map((x, i) => 0.82 * clamp(x / V, 0, 1) * w.load[i]));
    const acc = deriv(blur(deriv(hy), 0.1));
    w.soft = follow(
      acc.map((x) => clamp(-x / 3, -1.2, 1.2)),
      1.6,
      0.7,
    );
  }
  function extra(out, off, t) {
    const g = MUSCLE.strength;
    for (let side = 0; side < 2; side++) {
      const w = W[side],
        o = off + 4 * side;
      out[o] = g * at(w.pose, t);
      out[o + 1] = g * at(w.up, t);
      out[o + 2] = g * at(w.down, t);
      out[o + 3] = g * at(w.soft, t);
    }
  }
  const vis = TAIL_VIS * BEND.tailL * P.tailLen;
  const curv = blur(
    col((s) => clamp(s.turn / Math.max(0.8, s.speed), -0.4, 0.4)),
    0.3,
  );
  const hv = deriv(heave).map((v) => v / scale);
  const tx = follow(
    curv.map(
      (k, i) =>
        -P.tailTurn * k * vis + P.tailSway * (Math.sin(T(i) * 0.9 + sd) * 0.6 + Math.sin(TAU * (phase[i] - 0.3)) * 0.5),
    ),
    0.9,
    0.6,
  );
  const ty = follow(
    hv.map((v, i) => (-P.tailBeat * v) / ((Math.PI * P.heave) / 3) - P.tailSag),
    1.1,
    0.55,
  );
  function bendTail(out, off, t, pitch = 0) {
    const nt = BEND.tailN,
      ds = BEND.tailL / (nt - 1),
      dl = ds * P.tailLen,
      ca = Math.cos(pitch),
      sa = Math.sin(pitch);
    let bx = cr(tx, t),
      by = cr(ty, t);
    const m = Math.hypot(bx, by),
      k = m > 1e-6 ? soft(m, P.tailMax) / m : 0;
    bx *= k;
    by *= k;
    const ang = m * k,
      ux = ang > 1e-6 ? bx / ang : 0,
      uy = ang > 1e-6 ? by / ang : 0;
    let x = 0,
      y = 0,
      z = 0;
    for (let i = 0; i < nt; i++) {
      const o = off + 4 * i;
      out[o] = x;
      out[o + 1] = ca * y - sa * z;
      out[o + 2] = sa * y + ca * z + i * ds;
      out[o + 3] = 1;
      const u = Math.min(1.3, (i + 0.5) / (nt - 1) / TAIL_VIS),
        a = ang * (u < 1 ? u * (1.35 - 0.35 * u) : 1 + 0.65 * (u - 1));
      const c = Math.cos(a) * dl,
        s = Math.sin(a) * dl;
      x += ux * s;
      y += uy * s;
      z -= c;
    }
  }
  function fins(t, side) {
    const k = sd + (side > 0 ? 0 : 2.4),
      e = at(eff, t),
      ph = cr(phase, t),
      f = at(feed, t - (side > 0 ? 0 : 0.25));
    const drop =
      0.025 * Math.sin(t * 1.3 + k) + 0.015 * Math.sin(t * 0.47 + 2 * k) + 0.015 * e * Math.sin(TAU * (ph - 0.1) - 1);
    const inw = 0.025 * Math.sin(t * 0.9 + 1 + k) + 0.012 * Math.sin(t * 2.1 + k);
    const rest = (seed ? P.finMate : P.fin) + 0.06 * Math.sin(t * 0.7 + k);
    return [drop, inw, rest + (1 - rest) * f, t * (side > 0 ? 2.6 : 2.9) + k];
  }
  return {
    bendWings,
    bendTail,
    fins,
    extra,
    heave: (t) => cr(heave, t),
    nod: (t) => cr(nod, t),
    phase: (t) => cr(phase, t),
  };
}
