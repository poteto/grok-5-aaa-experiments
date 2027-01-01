import { ss, mix, norm, cross, dot } from './flow.js';

export const PARCELS = {
  wpDens: 1.0,
  wpDisp: 1.0,
  wpGap: 5.0,
  wpTau: 16.0,
  wpDil: 0.9,
  wpLoose: 1.4,
  wpHoles: 0.4,
  wpSheet: 0.8,
  wpLobe: 1.0,
  wpRem: 1.0,
  wpVeil: 1.3,
  wpFall: 1.0,
  wpRoot: 1.0,
  wpSize: 1.0,
  wpSway: 0.5,
  wpRoll: 1.0,
  wpStretch: 1.0,
  wpTear: 1.0,
  wpOpen: 20,
  wpOpenL: 280,
  wpMerge: 1.0,
  wpVeer: 0.15,
  wpLee: 1.0,
  wpSeed: 5,
  wpFull: 0,
};

export const PV = 8;
export const MAXP = 640;

function rng(seed) {
  let a = (Math.imul(seed, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const perp = (n, h) => {
  const c = cross(n, h);
  return Math.hypot(...c) < 1e-3 ? norm(cross(n, [0.3, 0.1, 0.9])) : norm(c);
};
const orth = (v, n) => {
  const r = add(v, n, -dot(v, n));
  return Math.hypot(...r) < 1e-3 ? perp(n, [0.2, 0.3, 1]) : norm(r);
};

export function makeParcels(F, K, erupt = () => 0.4) {
  const life = F.P.life,
    R = rng(K.wpSeed);
  const B = [];
  const full = K.wpFull || 0,
    f1 = Math.min(full, 1);
  let t = -(full > 0 ? 110 : life) - 60,
    i = 0,
    az = R() * 6.28,
    since = 0;
  while (t < 80) {
    az += 1.9 + R() * 1.4;
    const e = erupt(t),
      big = R();
    const weakB = since >= 2 && (since >= 3 || R() < 0.6);
    since = weakB ? 0 : since + 1;
    B.push({
      i,
      t,
      az,
      off: 0.6 + 0.8 * R(),
      size: (weakB ? 0.75 + 0.15 * big : 0.85 + 0.45 * big) + 0.1 * Math.max(0, e - 0.4),
      mass: (0.65 + 0.7 * R()) * (0.85 + 0.35 * e),
      gap: weakB ? 0.3 * R() : 0.5 + 0.5 * R(),
      rank: R() + 0.3 * e + (weakB ? -1 : 0),
      roll: 0.6 + 0.8 * R(),
      v: R() - 0.5,
    });
    if (full > 0) {
      const b = B[B.length - 1],
        lead = since === 1;
      b.size *= 1 + full * (lead ? 0.12 : weakB ? -0.1 : -0.08);
      b.mass *= 1 + full * (lead ? 0.3 : 0);
      b.rank += lead ? 0.5 * f1 : 0;
    }
    t += K.wpGap * (0.7 + 0.6 * R());
    i++;
  }
  let level = B.map((b) => ({ t: b.t, lead: b, members: [b] }));
  for (const b of B) b.chain = [];
  const LV = [18, 40, 80, 160];
  for (let L = 0; L < LV.length; L++) {
    const nx = [];
    for (let j = L & 1; j < level.length; j += 2) {
      const a = level[j],
        c = level[j + 1];
      if (!c) {
        nx.push(a);
        continue;
      }
      const lead = a.lead.rank > c.lead.rank ? a.lead : c.lead;
      const g = { t: (a.t + c.t) / 2, lead, members: [...a.members, ...c.members] };
      for (const m of g.members) m.chain[L] = g;
      nx.push(g);
    }
    if (L & 1) nx.unshift(level[0]);
    level = nx;
  }
  for (const b of B) {
    const r = rng(K.wpSeed * 7919 + b.i + 13),
      U = (a, c) => a + (c - a) * r();
    b.parts = [];
    const P = (o) => b.parts.push({ seed: [r(), r(), r()], spin: U(-1, 1), ...o });
    P({
      k: 0,
      az: U(0, 6.28),
      el: U(0.6, 1.3),
      d: U(0.1, 0.2),
      s: U(0.95, 1.1),
      th: U(0.8, 0.92),
      st: U(1.0, 1.2),
      tau: 1.0,
      bend: 0.12,
    });
    P({
      k: 0,
      az: U(0.9, 2.9),
      el: U(-0.3, 0.6),
      d: U(0.55, 0.7),
      s: U(0.55, 0.75),
      th: 0.85,
      st: U(1.0, 1.25),
      tau: 0.8,
      bend: 0.12,
    });
    if (r() < 0.5)
      P({
        k: 0,
        az: U(0, 6.28),
        el: U(0.2, 1.0),
        d: U(0.6, 0.75),
        s: U(0.38, 0.5),
        th: 0.85,
        st: 1.1,
        tau: 0.6,
        bend: 0.1,
      });
    const sa = U(0, 6.28);
    for (let j = 0; j < 3; j++)
      P({
        k: 1,
        az: (j - 1) * 0.8 - 0.2 + 0.0 * sa + U(-0.4, 0.4),
        ph: (j / 3 + U(0, 0.3)) % 1,
        d: U(0.85, 1.05),
        s: j === 0 ? U(1.05, 1.3) : U(0.6, 0.85),
        th: U(0.16, 0.24),
        st: U(1.2, 1.7),
        tau: U(1.0, 1.7),
        bend: U(0.22, 0.35),
        rate: U(0.7, 1.3),
      });
    const la = U(0, 6.28);
    for (let j = 0; j < 2; j++)
      P({
        k: 2,
        az: la + U(-1.2, 1.2),
        ph: r(),
        d: U(0.8, 0.95),
        s: U(0.25, 0.42),
        th: 0.85,
        st: 1.1,
        tau: 0.5,
        bend: 0.1,
        rate: U(0.8, 1.3),
      });
    P({
      k: 4,
      z: U(-0.5, 0.5),
      y: U(-0.4, 0.4),
      go: U(0.6, 1.2),
      t0: U(0, 0.25),
      s: U(0.85, 1.15),
      th: U(0.18, 0.26),
      st: U(1.5, 2.1),
      tau: U(0.7, 1.2),
      bend: U(-0.3, 0.35),
      tilt: U(-1.3, 1.3),
      pitch: U(-0.2, 0.4),
    });
    if (r() < 0.6)
      P({
        k: 4,
        z: U(-0.6, 0.6),
        y: U(-0.6, 0.6),
        go: U(0.8, 1.4),
        t0: U(0.15, 0.5),
        s: U(0.5, 0.8),
        th: U(0.22, 0.32),
        st: U(1.4, 2.0),
        tau: U(0.7, 1.2),
        bend: U(-0.3, 0.35),
        tilt: U(-1.3, 1.3),
        pitch: U(-0.3, 0.5),
      });
    if (r() < 0.5) {
      const rz = U(-0.6, 0.6),
        ry = U(-0.5, 0.5),
        rt = U(0.15, 0.6);
      for (let j = 0; j < 2; j++)
        P({
          k: 3,
          z: rz + U(-0.3, 0.3),
          y: ry + U(-0.3, 0.3),
          t0: rt + U(0, 0.2),
          go: U(0.7, 1.3),
          s: j ? U(0.2, 0.28) : U(0.35, 0.5),
          th: U(0.45, 0.6),
          st: U(1.2, 1.7),
          tau: U(1.5, 2.5),
          bend: U(-0.2, 0.3),
          tilt: U(-1, 1),
          pitch: U(-0.3, 0.4),
        });
    }
    if (r() < 0.5)
      P({
        k: 5,
        z: U(-0.4, 0.4),
        x: U(0.2, 0.7),
        s: U(0.55, 0.8),
        th: 0.6,
        st: U(1.4, 1.8),
        tau: U(0.35, 0.55),
        bend: 0,
        drop: U(0.6, 1.0),
      });
    if (full > 0) {
      const ha = U(0.8, 3.0);
      [
        [ha, U(0.2, 0.8), 0.68, U(0.55, 0.7)],
        [ha + U(1.8, 2.8), U(0.1, 0.9), 0.7, U(0.42, 0.55)],
        [U(0, 6.28), U(1.0, 1.4), 0.85, U(0.4, 0.55)],
        [ha - U(1.2, 2.2), U(-0.3, 0.4), 0.75, U(0.3, 0.4)],
      ].forEach(([a0, e0, d0, s0]) => P({ k: 6, az: a0, el: e0, d: d0, s: s0 }));
    }
  }
  const buf = new Float32Array(MAXP * PV * 4),
    bound = new Float32Array(MAXP * 4),
    ext3 = new Float32Array(MAXP * 3);
  const out = { buf, bound, ext3, n: 0, bursts: B };
  const EASE = 0.3,
    NP = 6,
    late = [];
  let probe = false,
    holds = false,
    kept = 1,
    cyc = 0,
    id = 0;
  const margin = (tau, fade) => Math.min(fade / 0.01 - 1, tau / 0.02 - 1, kept / 0.02 - 1);
  const ROWS = B.length * 32,
    pm = new Float64Array(ROWS * (NP + 1)),
    pc = new Int32Array(ROWS * (NP + 1)),
    holdV = new Float64Array(ROWS),
    holdC = new Int32Array(ROWS),
    touched = new Int32Array(ROWS),
    pSeen = new Uint8Array(ROWS);
  let pAt = 0,
    nT = 0;
  for (const b of B) {
    b.ca = Math.cos(b.az) * b.off;
    b.sa = Math.sin(b.az) * b.off;
  }
  const mark = (tau, fade) => {
    const k = id * (NP + 1) + pAt;
    pm[k] = margin(tau, fade);
    pc[k] = cyc & 4095;
    if (!pSeen[id]) {
      pSeen[id] = 1;
      touched[nT++] = id;
    }
  };
  function put(c, X, Z, a, b, th, tau, bend, tear, soft, seed, fade, churn, lam, nsc, fold, asym = 1) {
    const hold = holds ? (holdC[id] === (cyc & 4095) ? holdV[id] : 0) : margin(tau, fade) > 0 ? 1 : 0;
    if (out.n >= MAXP || hold <= 0.004) return;
    tau = Math.max(tau, 0.002);
    fade = Math.max(fade, 0);
    const core = 1 - ss(0.3, 0.9, soft);
    const cell = F.grid.cellAt(c);
    th = Math.max(th, cell * 2.0);
    const Y = cross(Z, X),
      o = out.n * 32;
    buf[o] = c[0];
    buf[o + 1] = c[1];
    buf[o + 2] = c[2];
    buf[o + 3] = (tau / (th * 1.5)) * mix(fade, 1, core);
    buf[o + 4] = X[0] / a;
    buf[o + 5] = X[1] / a;
    buf[o + 6] = X[2] / a;
    buf[o + 7] = (bend * a) / th;
    buf[o + 8] = Y[0] / b;
    buf[o + 9] = Y[1] / b;
    buf[o + 10] = Y[2] / b;
    buf[o + 11] = tear;
    buf[o + 12] = Z[0] / th;
    buf[o + 13] = Z[1] / th;
    buf[o + 14] = Z[2] / th;
    buf[o + 15] = soft;
    buf[o + 16] = seed[0];
    buf[o + 17] = seed[1];
    buf[o + 18] = seed[2];
    buf[o + 19] = churn;
    const m = Math.sqrt(a * b);
    buf[o + 20] = Math.pow(a / m, 0.75);
    buf[o + 21] = Math.pow(b / m, 0.75);
    buf[o + 22] = Math.max(th / m, 0.5);
    buf[o + 23] = (1 - fade) * mix(0.3, 0.7, core);
    const sag = bend * a,
      bc = add(c, Z, -sag * 0.5),
      hz = th * 1.3 + Math.abs(sag) * 0.5,
      ha = a * 1.25,
      hb = b * 1.25;
    for (let k = 0; k < 3; k++) {
      ext3[out.n * 3 + k] = Math.abs(X[k]) * ha + Math.abs(Y[k]) * hb + Math.abs(Z[k]) * hz;
      buf[o + 24 + k] = bound[out.n * 4 + k] = bc[k];
    }
    buf[o + 27] = bound[out.n * 4 + 3] = Math.sqrt(Math.max(ha, hb) ** 2 + hz * hz);
    buf[o + 28] = lam;
    buf[o + 29] = nsc;
    buf[o + 30] = fold;
    buf[o + 31] = asym;
    if (hold < 0.996) {
      buf[o + 29] = -(nsc + 4 * Math.max(1, Math.round(hold * 255)));
      late.push(buf.slice(o, o + 32), ext3.slice(out.n * 3, out.n * 3 + 3));
      return;
    }
    out.n++;
  }
  out.place = (time) => {
    probe = true;
    pc.fill(-1);
    nT = 0;
    for (pAt = 0; pAt <= NP; pAt++) place(time + EASE * (pAt / NP - 0.5));
    probe = false;
    holds = true;
    holdC.fill(-1);
    late.length = 0;
    for (let q = 0; q < nT; q++) {
      const id = touched[q],
        o = id * (NP + 1),
        c = pc[o + NP / 2];
      pSeen[id] = 0;
      if (c < 0) continue;
      let h = 0,
        a = pc[o] === c ? pm[o] : -1;
      for (let i = 1; i <= NP; i++) {
        const b = pc[o + i] === c ? pm[o + i] : -1;
        if (a > 0 && b > 0) h += 1;
        else if (a > 0 || b > 0) h += Math.max(a, b) / Math.abs(a - b);
        a = b;
      }
      if (h > 0) {
        holdV[id] = h / NP;
        holdC[id] = c;
      }
    }
    place(time);
    for (let i = 0; i < late.length && out.n < MAXP; i += 2) {
      buf.set(late[i], out.n * 32);
      bound.set(late[i].subarray(24, 28), out.n * 4);
      ext3.set(late[i + 1], out.n * 3);
      out.n++;
    }
    return out.n;
  };
  out.rough = (time) => {
    holds = false;
    late.length = 0;
    return place(time);
  };
  const place = (time) => {
    out.n = 0;
    const T = time * F.P.speed,
      D = K.wpDisp,
      D1 = Math.min(D, 1);
    for (const b of B) {
      const age0 = T - b.t;
      if (age0 < -2.5 || age0 > life + 30) continue;
      let age = age0,
        keep = 1,
        grow2 = 1,
        ox = b.ca,
        oz = b.sa,
        vv = b.v;
      for (let L = 0; L < LV.length; L++) {
        const g = b.chain[L];
        if (!g) continue;
        const m = ss(LV[L] * 0.6, LV[L] * 1.4, age0) * K.wpMerge;
        if (m <= 0) break;
        age = mix(age, T - g.t, m);
        if (g.lead === b) grow2 *= 1 + (0.2 - 0.06 * f1) * m;
        else keep *= 1 - m;
        ox = mix(ox, g.lead.ca, m);
        oz = mix(oz, g.lead.sa, m);
        vv = mix(vv, g.lead.v, m);
      }
      if (keep < 0.001 || age > life) continue;
      kept = keep;
      id = b.i * 32;
      cyc = 0;
      const f = F.at(age);
      const born = age0 < -1.5 ? (age0 + 1.5) * 0.05 : ss(-1.5, 0.8, age0),
        die = 1 - ss(life * 0.72, life, age);
      const u0 = (f.s - K.wpOpen) / K.wpOpenL;
      const dsp = Math.min(1.25, ss(0, 1, u0) * D),
        d1 = Math.min(dsp, 1);
      const ageN = ss(0, 1200, f.s);
      const dil = Math.pow(1 + Math.max(f.s, 0) / 200, -K.wpDil * (0.4 + 0.6 * D));
      const weak = b.gap < K.wpHoles ? ss(40, 120, f.s) * (1 - 0.4 * (1 - 0.3 * f1) * ss(350, 700, f.s)) * D1 : 0;
      const Rm = f.R * b.size * K.wpSize * grow2 * mix(0.7, 1, ss(-1.5, 2, age0)) * (1 - 0.4 * weak);
      const env = born * die * keep;
      const amt =
        K.wpTau * K.wpDens * b.mass * dil * (1 - 0.6 * weak) * (full > 0 ? 1 + 0.6 * full * ss(150, 500, f.s) : 1);
      const lo =
        K.wpDens *
        K.wpLoose *
        Math.pow(1 + Math.max(f.s, 0) / 400, -0.5) *
        (full > 0 ? 1 - 0.35 * f1 * ss(250, 700, f.s) : 1);
      if (probe) {
        const roll = (Math.log(1 + Math.max(f.s, 0) / 250) / 0.2) * 0.16 * b.roll * K.wpRoll;
        mark(amt * 0.6 * K.wpRoot * (1 - 0.4 * d1), env * (1 - 0.95 * weak));
        for (let j = 0; j < b.parts.length; j++) {
          const p = b.parts[j];
          id++;
          cyc = 0;
          if (p.k === 0) mark(amt * p.tau, env);
          else if (p.k === 6) {
            if (f.s > 100) mark(amt * 0.8, env * (full > 0 ? ss(120, 400, f.s) * f1 : 0));
          } else if (p.k <= 2) {
            cyc = Math.floor(p.ph + roll * p.rate);
            const ph = (p.ph + roll * p.rate) % 1,
              vis = ss(0, 0.2, ph) * (1 - ss(0.72, 1, ph));
            if (p.k === 1) {
              const el = mix(1.25, -0.7, ph),
                se = Math.sin(el),
                k = Math.cos(p.az + p.spin * ph * 0.7) * Math.cos(el),
                d0 = f.tx * se + f.ty * k + 0,
                d1_ = f.ty * se + -f.tx * k + 0;
              mark(
                lo *
                  p.tau *
                  K.wpSheet *
                  (0.15 + 1.0 * ss(-0.3, 0.6, d0 - 0.3 * d1_)) *
                  (0.3 + 0.9 * d1) *
                  ss(50, 120, f.s) *
                  (1 - 0.85 * ss(250, 550, f.s)),
                env * vis,
              );
            } else mark(amt * p.tau * K.wpLobe, env * vis * (1 - 0.6 * d1));
          } else if (p.k <= 4) {
            const u = u0 - p.t0;
            if (u <= -0.1 || D <= 0) continue;
            const rem = p.k === 3,
              on = ss(0, rem ? 0.25 : 0.35, u) * (rem ? 1 - ss(1.0, 2.0, u) : 1) * D1;
            mark(lo * p.tau * (rem ? K.wpRem : K.wpVeil) * Math.max(1, Math.min(D, 1.5)), u < 0 ? u : on * env);
          } else if (!(f.s <= 170 || D1 <= 0)) mark(lo * p.tau * K.wpFall, ss(200, 500, f.s) * D1 * env);
        }
        continue;
      }
      const Tg = [f.tx, f.ty, 0],
        Nn = [f.ty, -f.tx, 0],
        Bz = [0, 0, 1];
      const sw = K.wpSway * f.R * ss(20, 160, f.s);
      const A0 = [f.x, f.y + 10, K.wpVeer * f.x * (0.5 + vv)];
      const C = add(add(A0, Nn, (ox - 0.25) * sw), Bz, (oz + 0.2) * sw * 0.8);
      const hi = full > 0 ? ss(120, 400, f.s) * f1 : 0;
      if (full > 0) C[0] -= 0.3 * f.R * f1 * ss(20, 100, f.s) * (1 - ss(300, 600, f.s));
      if (hi > 0) {
        const ph = b.t * 0.33;
        C[0] += Nn[0] * Math.sin(ph) * 0.25 * f.R * hi;
        C[1] += Nn[1] * Math.sin(ph) * 0.25 * f.R * hi;
        C[2] += Math.cos(ph * 0.8) * 0.2 * f.R * hi;
      }
      const stretch = 1 + 1.0 * K.wpStretch * ss(80, 1300, f.s) * Math.min(D, 1.5) * (1 - 0.3 * f1);
      const UPW = norm([-0.75, 0.65 + 0.5 * ageN, 0]);
      const turned = (Math.log(1 + Math.max(f.s, 0) / 250) / 0.2) * 0.16 * b.roll * K.wpRoll;
      const dirOf = (a, el) => {
        const ce = Math.cos(el);
        return add(add(mul(Tg, Math.sin(el)), Nn, Math.cos(a) * ce), Bz, Math.sin(a) * ce);
      };
      const at = (d, k) => add(add(C, d, k), Tg, dot(d, Tg) * k * (stretch - 1) * 0.7);
      const churn = age * 0.006,
        tk = K.wpTear;
      const old = ss(0.5, 1.1, ageN) * D1 * (1 - 0.4 * f1);
      {
        const Z = orth(UPW, Tg),
          a = f.R * 0.95 * (1 - 0.2 * hi);
        put(
          add(
            A0,
            C.map((v, k) => v - A0[k]),
            0.5,
          ),
          Tg,
          Z,
          a * 1.3 * stretch * grow2,
          a * 0.9,
          a * 0.9,
          amt * 0.6 * K.wpRoot * (1 - 0.4 * d1),
          0,
          (0.15 + 0.5 * dsp) * tk,
          0.1 + 0.5 * old,
          b.parts[1].seed,
          env * (1 - 0.95 * weak),
          churn,
          0.4 * d1,
          0.4,
          0.1,
          0.5,
        );
      }
      for (const p of b.parts) {
        id++;
        cyc = 0;
        if (p.k === 0) {
          const d = dirOf(p.az + turned * p.spin, p.el);
          const c = at(d, p.d * Rm * (1 + 0.3 * dsp));
          const a = p.s * Rm * 1.1;
          const Z = norm(add(add(mul(d, 0.5), Tg, 0.5), UPW, 0.4 + 0.8 * d1)),
            X = orth(add(Tg, [1, 0, 0], 0.3 + 0.8 * dsp), Z);
          const st = Math.sqrt(Math.min(2.3, p.st * stretch));
          put(
            c,
            X,
            Z,
            a * st,
            a / st,
            a * p.th * (1 - 0.25 * ageN * D1),
            amt * p.tau,
            p.bend,
            (0.05 + 0.2 * dsp + 0.35 * ageN * D) * tk,
            0.05 + 0.1 * dsp + 0.45 * old,
            p.seed,
            env,
            churn,
            0.6 * ss(0.3, 0.9, ageN) * D1,
            0.36,
            0.1 + 0.3 * dsp,
            1,
          );
        } else if (p.k === 6) {
          if (f.s <= 100) continue;
          const d = dirOf(p.az + turned * b.v, p.el),
            c = at(d, p.d * Rm * (0.6 + 0.4 * hi)),
            a = p.s * Rm * 1.1;
          const Z = norm(add(add(mul(d, 0.6), Tg, 0.4), UPW, 0.5)),
            X = orth(Tg, Z);
          put(
            c,
            X,
            Z,
            a * 1.08,
            a,
            a * 0.9,
            amt * 0.8,
            0.08,
            (0.05 + 0.25 * ageN * D) * tk,
            0.05 + 0.4 * old,
            p.seed,
            env * hi,
            churn,
            0,
            0.32,
            0.15,
            0.8,
          );
        } else if (p.k <= 2) {
          cyc = Math.floor(p.ph + turned * p.rate);
          const ph = (p.ph + turned * p.rate) % 1,
            el = mix(1.25, -0.7, ph),
            vis = ss(0, 0.2, ph) * (1 - ss(0.72, 1, ph));
          const d = dirOf(p.az + p.spin * ph * 0.7, el),
            sheet = p.k === 1;
          const lee = Math.max(0, d[0]) * dsp * K.wpLee;
          const c = at(d, p.d * Rm * (1 + (sheet ? 0.2 : 0.1) * dsp));
          c[0] += lee * 0.4 * (1 - 0.6 * f1) * Rm;
          const a = p.s * Rm * (0.8 + 0.3 * Math.sin(Math.PI * ph));
          let M = orth(mul(Tg, -1), d);
          const S2 = cross(d, M),
            tw = p.spin * 0.8;
          M = norm(add(mul(M, Math.cos(tw)), S2, Math.sin(tw)));
          const st = Math.sqrt(Math.min(2.2, p.st * (1 + (stretch - 1) * 0.6)));
          const side = 0.15 + 1.0 * ss(-0.3, 0.6, d[0] - 0.3 * d[1]);
          if (sheet)
            put(
              c,
              M,
              d,
              a * st,
              a / st,
              a * p.th,
              lo * p.tau * K.wpSheet * side * (0.3 + 0.9 * d1) * ss(50, 120, f.s) * (1 - 0.85 * ss(250, 550, f.s)),
              p.bend * (1 - 0.5 * ss(150, 450, f.s)),
              (0.35 + 0.4 * dsp) * tk,
              1,
              p.seed,
              env * vis,
              churn,
              0.3 * d1,
              0.4,
              0.5,
              0.5,
            );
          else
            put(
              c,
              M,
              d,
              a,
              a,
              a * p.th,
              amt * p.tau * K.wpLobe,
              p.bend,
              (0.05 + 0.4 * dsp) * tk,
              0.1 + 0.2 * dsp,
              p.seed,
              env * vis * (1 - 0.6 * d1),
              churn,
              0,
              0.3,
              0.1,
            );
        } else if (p.k <= 4) {
          const u = u0 - p.t0;
          if (u <= -0.1 || D <= 0) continue;
          const rem = p.k === 3;
          const on = ss(0, rem ? 0.25 : 0.35, u) * (rem ? 1 - ss(1.0, 2.0, u) : 1) * D1;
          const reach = full > 0 ? mix(1 - 0.6 * f1, 1, ss(250, 550, f.s)) : 1;
          const go = p.go * (1 - Math.exp(-Math.max(u, 0) * 1.8)) * K.wpLee * reach,
            Rb = f.R;
          const c = add(add(C, Tg, p.y * Rb), Bz, p.z * Rb);
          c[0] += (rem ? 0.8 * reach + 0.7 * go : 0.55 * reach + 0.45 * go) * Rb;
          c[1] -= (rem ? 0.2 : 0.15) * go * Rb;
          const a = p.s * Rb * (0.75 + 0.3 * go) * (0.5 + 0.5 * reach);
          const X = norm([1, 0.2 + p.pitch + 0.4 * f.ty * (1 - ageN), p.spin * 0.5]),
            Z = orth([0.1, Math.cos(p.tilt), Math.sin(p.tilt)], X);
          const st = Math.sqrt(p.st);
          put(
            c,
            X,
            Z,
            a * st * 1.1,
            a / st,
            a * p.th,
            lo * p.tau * (rem ? K.wpRem : K.wpVeil) * Math.max(1, Math.min(D, 1.5)),
            p.bend,
            (rem ? 0.6 : 0.65) * tk,
            rem ? 0.75 : 1,
            p.seed,
            u < 0 ? u : on * env,
            churn,
            rem ? 0.2 : 0.5,
            0.4,
            0.6,
            0.6,
          );
        } else {
          const on = ss(200, 500, f.s) * D1;
          if (f.s <= 170 || D1 <= 0) continue;
          const a = p.s * f.R,
            c = [C[0] + p.x * f.R, C[1] - (0.8 + 0.4 * p.drop) * f.R, C[2] + p.z * f.R];
          const X = norm([0.35, -1, 0.15 * p.spin]),
            Z = perp(X, [p.spin, 0, 1]);
          put(
            c,
            X,
            Z,
            a * p.st,
            a,
            a * p.th,
            lo * p.tau * K.wpFall,
            0,
            0.8,
            1,
            p.seed,
            on * env,
            churn,
            0,
            0.4,
            0.3,
            0,
          );
        }
      }
    }
    return out.n;
  };
  return out;
}
