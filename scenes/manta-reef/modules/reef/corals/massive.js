import { noise, clamp, sat, mix, sstep, TAU } from './util.js';
import { sheet } from './emit.js';

export function detail(s) {
  return clamp(s.dist * 0.0042, 0.011, 0.16);
}

const HABIT = {
  porites: { lobe: 1.3, scale: 0.11, gain: 0.5, diff: 0.5, smin: 0.0, skirt: 0.3, bulge: 0.05 },
  favites: { lobe: 1.3, scale: 0.1, gain: 0.4, diff: 0.5, smin: 0.0, skirt: 0.35, bulge: 0.0 },
  dipsastraea: { lobe: 1.25, scale: 0.1, gain: 0.4, diff: 0.5, smin: 0.0, skirt: 0.35, bulge: 0.0 },
  platygyra: { lobe: 1.0, scale: 0.14, gain: 0.25, diff: 0.5, smin: 0.0, skirt: 0.35, bulge: 0.0 },
  lobophyllia: { lobe: 1.0, scale: 0.07, gain: 0.4, diff: 0.4, smin: 0.1, skirt: 0.2, bulge: 0.06 },
  crust: { lobe: 1.3, scale: 0.07, gain: 0.4, diff: 0.4, smin: -0.5, skirt: 0, bulge: 0 },
};

let SC = new Float32Array(12 * 512),
  SA = new Float32Array(2 * 128),
  CEN = new Float64Array(4 * 64),
  ROW = new Float64Array(6 * 64);
const ANG = [];
function angles(na) {
  let A = ANG[na];
  if (!A) {
    A = ANG[na] = new Float32Array(na * 2);
    for (let i = 0; i < na; i++) {
      const a = (i / na) * TAU;
      A[i] = Math.cos(a);
      A[na + i] = Math.sin(a);
    }
  }
  return A;
}

export function growBody(M, s, F, rng, o = {}) {
  const hb = { ...(HABIT[F.id] || HABIT.porites), ...o };
  const crust = F.form === 'crust' || o.crust;
  const R = s.rmean * (o.scale ?? 1),
    head = !crust && !o.scale;
  const e = detail(s) * (o.coarse ?? (crust ? 1.6 : s.dist > 10 ? 1.2 : 1.05));
  const na = clamp(Math.round((TAU * R) / e / 4) * 4, o.minA ?? (head ? 12 : 8), o.maxA ?? 72);
  const nr = clamp(Math.round((R * 1.3) / e), o.minR ?? (head ? 4 : 3), o.maxR ?? 20);
  const N = na * nr;
  const life = s.life;
  const ph = rng.range(0, 100);
  const outR = new Float32Array(na),
    Fr = new Float32Array(nr),
    Hh = new Float32Array(N);
  if (SC.length < 12 * N) SC = new Float32Array(24 * N);
  if (SA.length < 2 * na) SA = new Float32Array(4 * na);
  if (ROW.length < 6 * nr) ROW = new Float64Array(12 * nr);
  SC.fill(0, 0, 12 * N);
  const A2 = angles(na),
    ca = A2.subarray(0, na),
    sa = A2.subarray(na),
    con = SA.subarray(0, na),
    lean = SA.subarray(na, 2 * na);
  const bare = M.bare;
  const lobeN = crust ? 0.24 : head ? 0.14 : 0.16;
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU;
    con[i] = s.contact(a);
    lean[i] = o.scale ? 0 : s.lean(a);
    const w =
      noise(ca[i] * 2.2 + ph, sa[i] * 2.2, 1.3) * lobeN +
      noise(ca[i] * 6 + ph, sa[i] * 6, 4.1) * lobeN * 0.5 +
      (crust ? noise(ca[i] * 11 + ph, sa[i] * 11, 8.3) * 0.1 : 0);
    outR[i] =
      s.r(a) *
      (o.scale ?? 1) *
      (1 - ((o.scale ? 0.5 : 0.25) + 0.5 * clamp(w / lobeN, -1, 1)) * lobeN * (o.scale ? 1.6 : 1.4) * (1 - con[i]));
  }
  const U = SC.subarray(0, N),
    V = SC.subarray(N, 2 * N),
    Gd = SC.subarray(2 * N, 3 * N);
  for (let j = 0; j < nr; j++) {
    const f = (j + 1) / nr;
    Fr[j] = crust ? f : Math.sin(f * Math.PI * 0.5) * 0.6 + f * 0.4;
  }
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < na; i++) {
      const k = j * na + i,
        r = outR[i] * Fr[j];
      U[k] = ca[i] * r;
      V[k] = sa[i] * r;
      Gd[k] = s.groundAF((i / na) * TAU, Fr[j] * (o.scale ?? 1));
    }
  const g0 = s.gnd[0];
  const vig = SC.subarray(3 * N, 4 * N),
    ls = Math.max(Math.max(hb.scale, head ? R * 0.33 : 0) * rng.range(0.8, 1.3), e * 2.2);
  const lobeAmt =
    (head ? Math.min(1, (0.3 / Math.max(R, 0.05)) ** 0.4) * mix(1, 1.3, sstep(5, 12, s.dist)) : 1) *
    hb.lobe *
    ((head ? 0.55 : 0.3) + (head ? 0.5 : 0.8) * sstep(0.1, 0.7, life)) *
    rng.range(0.75, 1.25);
  const nc = clamp(Math.round((Math.PI * R * R) / (ls * ls * 2.2)), 2, 60),
    cen = CEN,
    ncen = nc * 4;
  for (let c = 0; c < ncen; c += 4) {
    const a = rng.range(0, TAU),
      r = Math.sqrt(rng.next()) * s.r(a) * (o.scale ?? 1);
    cen[c] = Math.cos(a) * r;
    cen[c + 1] = Math.sin(a) * r;
    const cr = ls * rng.range(0.8, 1.5);
    cen[c + 2] = cr * cr;
    cen[c + 3] = rng.range(0.5, 1);
  }
  const offA = rng.range(0, TAU),
    offK = head ? rng.range(0.1, 0.3) : 0,
    offU = (Math.cos(offA) * offK) / R,
    offV = (Math.sin(offA) * offK) / R;
  const fineF = Math.min(22, 0.35 / e);
  for (let k = 0; k < N; k++) {
    let m = 0;
    const uk = U[k],
      vk = V[k];
    for (let c = 0; c < ncen; c += 4) {
      const dx = uk - cen[c],
        dz = vk - cen[c + 1],
        d2 = dx * dx + dz * dz,
        c2 = cen[c + 2];
      if (d2 >= c2) continue;
      const q = 1 - d2 / c2;
      if (q > 0) {
        const v = Math.sqrt(q) * cen[c + 3];
        const hh = Math.max(0.25 - Math.abs(m - v), 0) / 0.25;
        m = Math.max(m, v) + hh * hh * 0.06;
      }
    }
    vig[k] =
      (m - 0.5) * 1.1 +
      noise(uk * 3 + ph, 0.5, vk * 3) * 0.5 +
      (head ? (uk * offU + vk * offV) * 0.6 + noise(uk * fineF, 2.5 + ph, vk * fineF) * 0.15 : 0);
  }
  let ratio =
    (o.h ?? F.h) *
    rng.range(0.8, 1.2) *
    mix(0.6, 1.1, sstep(0.05, 0.6, life)) *
    mix(0.75, 1.05, sstep(0.55, 1, s.light)) *
    (o.scale ? 1 : mix(0.65, 1, sstep(0.65, 0.95, s.upH)));
  let Hmax = crust ? (o.thick ?? Math.min(0.06, 0.022 + 0.07 * R * rng.range(0.7, 1.3))) : R * ratio;
  if (head) {
    let gLo = g0;
    for (let i = 0; i < na; i++) gLo = Math.min(gLo, Gd[(nr - 1) * na + i]);
    Hmax = Math.max(Hmax * 0.55, Hmax - 0.5 * (g0 - gLo)) * 1.08;
  }
  Hmax = Math.min(Hmax, s.hmax);
  const scars = [];
  const old = sstep(0.3, 0.8, life);
  if (!o.clean && rng.chance(0.05 + 0.35 * old) && life > 0.3) {
    const nS = rng.chance(0.4) ? 2 : 1;
    for (let q = 0; q < nS; q++) {
      const a = rng.range(0, TAU),
        f = q === 0 && F.id === 'porites' && rng.chance(0.5) ? rng.range(0, 0.25) : rng.range(0.2, 0.85);
      scars.push({
        u: Math.cos(a) * f * R,
        v: Math.sin(a) * f * R,
        r: R * rng.range(0.18, 0.35),
        t: rng.range(0.8, 0.92),
        heal: rng.range(0.3, 0.8),
      });
    }
  }
  const steps = s.dist > 12 || o.scale || crust ? 6 : clamp(Math.round(6 + s.age * 0.25), 6, 11);
  const T = SC.subarray(4 * N, 5 * N),
    B = SC.subarray(5 * N, 6 * N),
    Q = SC.subarray(6 * N, 7 * N),
    dead = SC.subarray(7 * N, 8 * N),
    alive = SC.subarray(8 * N, 9 * N).fill(1);
  const blurN = Math.max(1, Math.round((hb.scale * 0.8) / ((TAU * R) / na)));
  const lx = s.lx,
    ly = s.ly,
    lz = s.lz;
  const pe = o.scale ? 2.2 : rng.range(2.2, 2.9),
    pq = o.scale ? 0.6 : rng.range(0.55, 0.7);
  const prof = (x) =>
    crust ? sstep(0, 0.5, 1 - x) * 0.75 + 0.25 * (1 - x) : Math.pow(Math.max(0, 1 - Math.pow(x, pe)), pq);
  const prev = SC.subarray(9 * N, 10 * N);
  const bw = Math.min(na >> 2, blurN),
    cmin = head ? 0.45 : 0.2,
    gain = hb.gain * 0.4,
    vk2 = crust ? 1.6 : 0.9,
    smin = hb.smin,
    diff = hb.diff;
  let Tc = 0;
  for (let st = 1; st <= steps; st++) {
    const m = st / steps,
      mp = (st - 1) / steps;
    if (st > 2 && lobeAmt > 0.05 && st & 1) {
      const w = bw,
        qd = Hmax * 0.15 + 1e-4;
      for (let j = 0; j < nr; j++) {
        const r0 = j * na,
          ru = Math.min(nr - 1, j + w) * na,
          rd = Math.max(0, j - w) * na;
        for (let i = 0; i < na; i++) {
          const k = r0 + i,
            ip = i + w >= na ? i + w - na : i + w,
            im = i - w < 0 ? i - w + na : i - w;
          const avg = (T[r0 + ip] + T[r0 + im] + T[ru + i] + T[rd + i]) * 0.25;
          Q[k] = (T[k] - avg) / qd;
        }
      }
      for (let j = 0; j < nr; j++) {
        const r0 = j * na,
          ru = Math.min(nr - 1, j + 1) * na,
          rd = Math.max(0, j - 1) * na;
        for (let i = 0; i < na; i++) {
          const k = r0 + i;
          B[k] = mix(
            Q[k],
            0.25 * (Q[r0 + (i + 1 === na ? 0 : i + 1)] + Q[r0 + (i === 0 ? na - 1 : i - 1)] + Q[ru + i] + Q[rd + i]),
            diff,
          );
        }
      }
    }
    for (const c of scars)
      if (m >= c.t && mp < c.t) {
        for (let k = 0; k < N; k++) {
          const d = Math.hypot(U[k] - c.u, V[k] - c.v) / c.r + 0.45 * noise(U[k] * 9 + ph, V[k] * 9, 7);
          if (d < 1 && Fr[(k / na) | 0] < m) {
            alive[k] = 0;
            dead[k] = 0.8 * (1 - c.heal * sstep(0.3, 1, d)) * (1 - 0.5 * sstep(0.8, 1, d));
          }
        }
      }
    for (let j = 0; j < nr; j++) {
      const f = Fr[j];
      if (f >= m) break;
      const x = f / m,
        p1 = prof(x) * (crust ? 0.4 + 0.6 * m : m),
        lyx = ly * (1 - x * x * 0.8);
      for (let i = 0; i < na; i++) {
        const k = j * na + i;
        const inc = (p1 - prev[k]) * Hmax;
        prev[k] = p1;
        if (alive[k] === 0) {
          if (dead[k] < 0.5) {
            T[k] += inc * 0.8;
          } else T[k] += inc * 0.6;
          continue;
        }
        const xi = lyx + (lx * ca[i] + lz * sa[i]) * x;
        const orient = xi < smin ? 0.55 : 0.8 + 0.3 * sat(xi);
        const c = Math.max(cmin, 1 + gain * clamp(B[k], -1, 1) * lobeAmt + vig[k] * vk2 * lobeAmt);
        const cc = c * (0.8 + 0.2 * c),
          g = (2 * cc) / (1 + cc);
        T[k] += inc * orient * g * 0.95;
      }
    }
    Tc = Hmax * (crust ? 0.4 + 0.6 * m : m);
  }
  if (!crust) {
    Q.set(T);
    for (let j = 0; j < nr - 1; j++)
      for (let i = 0; i < na; i++) {
        const k = j * na + i;
        T[k] = 0.5 * Q[k] + 0.25 * (Q[j * na + ((i + 1) % na)] + Q[j * na + ((i + na - 1) % na)]);
      }
  }
  let tIn = 0;
  for (let i = 0; i < na; i++) tIn += T[i] / na;
  Tc = Math.max(tIn, Tc * 0.9);
  let cdead = 0;
  for (let i = 0; i < na; i++) cdead += dead[i] / na;
  const cav = SC.subarray(10 * N, 11 * N);
  if (!bare)
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++) {
        const k = j * na + i,
          w = Math.max(1, Math.min(na >> 2, blurN));
        const avg = (T[j * na + ((i + w) % na)] + T[j * na + ((i - w + na) % na)]) * 0.5;
        const rad = (T[Math.min(nr - 1, j + 1) * na + i] + T[Math.max(0, j - 1) * na + i]) * 0.5;
        cav[k] = clamp(
          1 + (T[k] - avg + (j > 0 && j < nr - 1 ? (T[k] - rad) * 2 : 0)) / (0.02 + Hmax * 0.25),
          0.45,
          1.1,
        );
      }
  const sink = o.sink ?? 0.04,
    embed = o.scale ? 0 : Hmax * rng.range(0.22, 0.36);
  const skirt = hb.skirt;
  const Rr = SC.subarray(11 * N, 12 * N);
  for (let j = 0; j < nr; j++) {
    const f = Fr[j],
      r6 = j * 6;
    ROW[r6] = crust ? 1 : sstep(0.1, 0.9, f);
    ROW[r6 + 1] = Math.sin(Math.PI * sat((f - 0.5) * 2));
    ROW[r6 + 2] = Math.sin(Math.PI * f);
    ROW[r6 + 3] = 1 - sstep(0.7, 1.05, f);
    ROW[r6 + 4] = sstep(0.5, 0.8, f);
    ROW[r6 + 5] = skirt * Hmax * 0.5 * (1 - sstep(0.75, 1, f)) * sstep(0.6, 0.8, f) * 0.3;
  }
  for (let i = 0; i < na; i++) {
    const skinN = head ? 0.6 + 0.6 * sat(0.5 + noise(ca[i] * 3 + ph, sa[i] * 3, 5)) : 0;
    for (let j = 0; j < nr; j++) {
      const k = j * na + i,
        f = Fr[j],
        r6 = j * 6;
      let t = Math.max(0, T[k]);
      const follow = ROW[r6];
      const base = mix(g0 + (Gd[k] - g0) * 0.85, Gd[k], follow) - (crust ? 0 : embed);
      let h = base + t;
      if (!crust) {
        if (head) {
          const skin = skirt * Math.min(Hmax, 0.3) * 0.35 * ROW[r6 + 3] * skinN;
          h = Math.max(h + skin * ROW[r6 + 4], Gd[k] + skin * 0.6);
        } else {
          h += ROW[r6 + 5];
          h = Math.max(h, Gd[k] + Math.min(t, 0.01));
        }
      }
      let r = outR[i] * f;
      r += hb.bulge * R * ROW[r6 + 1] * 0.5 * (1 - con[i]);
      if (!crust)
        r += clamp(vig[k] * lobeAmt, -0.6, 0.6) * 0.07 * Math.min(R, 0.5) * ROW[r6 + 2] * f * 1.6 * (1 - con[i] * 0.8);
      if (o.scale) r += 0;
      else r += lean[i] * sstep(0.0, 0.5, sat(t / (Hmax + 1e-4))) * f;
      if (j === nr - 1) {
        h = Gd[k] - (crust ? 0.03 : sink);
        r = outR[i] + (crust ? 0.01 : 0.01) * (1 - con[i]);
      } else if (crust) h = Gd[k] + t - 0.003 - 0.008 * sstep(0.7, 1, f);
      Hh[k] = h;
      Rr[k] = r;
    }
  }
  const edge = o.edge ?? (crust ? 0.12 : 0.1);
  if (head) M.uvs /= mix(1, F.id === 'porites' ? 1.3 : 1.1, sstep(6, 14, s.dist));
  M.extra = !crust && !o.scale && F.id !== 'porites' ? 1 : 0;
  if (bare) {
    M.reserve(N + 1, 0);
    const Fv = M.F;
    let w = M.nv * 8;
    const h0 = g0 + Tc - (crust ? 0 : embed);
    Fv[w] = s.wx(0, h0, 0);
    Fv[w + 1] = s.wy(0, h0, 0);
    Fv[w + 2] = s.wz(0, h0, 0);
    w += 8;
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++, w += 8) {
        const k = j * na + i,
          u = ca[i] * Rr[k],
          h = Hh[k],
          v = sa[i] * Rr[k];
        Fv[w] = s.wx(u, h, v);
        Fv[w + 1] = s.wy(u, h, v);
        Fv[w + 2] = s.wz(u, h, v);
      }
    M.nv += N + 1;
  } else
    sheet(M, s, na, nr, (i, j, a, f, out) => {
      if (j === 0) {
        out[0] = 0;
        out[1] = g0 + Tc - (crust ? 0 : embed);
        out[2] = 0;
        out[3] = 0;
        out[4] = 0;
        out[5] = o.ao ?? 1;
        out[6] = 0;
        out[7] = cdead;
        out[8] = 0.6;
        return;
      }
      const k = (j - 1) * na + i,
        ff = Fr[j - 1];
      M.soft = crust
        ? sstep(0.62, 0.97, ff) * (1 - 0.7 * con[i])
        : head
          ? sstep(0.88, 1.0, ff) * 0.6 * (1 - con[i])
          : 0;
      out[0] = ca[i] * Rr[k];
      out[1] = Hh[k];
      out[2] = sa[i] * Rr[k];
      const foot = sstep(1.0, 0.7, ff);
      out[5] =
        Math.min(1, cav[k]) *
        mix(crust ? 0.92 : 0.45, 1, foot) *
        (1 - 0.5 * con[i] * (1 - sstep(1.0, 0.55, ff))) *
        (o.ao ?? 1);
      out[6] = edge * sstep(0.86, 0.97, ff) * (1 - con[i]) * (crust ? 1 : 0.7);
      out[7] = Math.max(dead[k], o.dead ?? 0, crust || o.scale ? 0 : sstep(0.9, 1, ff) * (0.2 + 0.3 * old));
      out[8] = sat(0.5 + vig[k] * 0.8);
    });
  M.extra = 0;
  M.soft = 0;
  const heightAtAR = (u, v, a, r) => {
    if (a < 0) a += TAU;
    const i = Math.round((a / TAU) * na) % na,
      f = r / outR[i];
    if (f >= 1) return s.ground(u, v);
    let j = 0;
    while (j < nr - 1 && Fr[j] < f) j++;
    return j === 0
      ? mix(g0 + Tc, Hh[i], f / Fr[0])
      : mix(Hh[(j - 1) * na + i], Hh[j * na + i], (f - Fr[j - 1]) / (Fr[j] - Fr[j - 1]));
  };
  return { H: Tc, heightAt: (u, v) => heightAtAR(u, v, Math.atan2(v, u), Math.hypot(u, v)), heightAtAR };
}
