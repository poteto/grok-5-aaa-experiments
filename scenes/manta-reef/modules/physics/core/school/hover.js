import {
  TAU,
  clamp,
  mix,
  sstep,
  makeFocus,
  makeRng,
  hnoise,
  hashSeed,
  makeFloor,
  makeCeiling,
  newManta,
  readManta,
  pushOut,
  wrapAngle,
} from './util.js';
import { STREAM_DEFAULTS } from './stream.js';
import { makeFlow } from './flow.js';

export const HOVER_DEFAULTS = {
  ...STREAM_DEFAULTS,
  maxPitch: 0.28,
  maxPitchEscape: 0.55,
  turnRate: 3.5,
  turnRateEscape: 11,
  clearance: 0.5,
  lookahead: 1.0,
  floorClearance: 0.12,
  flowCell: 0.6,
  ambientAlarm: 0.03,
  lengthVar: 0.13,
  preroll: 2,
  dartEvery: 3.2,
  dartLength: 2.2,
  headingSpread: 0.2,
  duckRange: 2.2,
  duckDepth: 0.7,
  duckHold: 1.2,
  riseTime: 4.0,
  hoverSwim: 0,
  surge: 0.04,
};

export function simulateHover(C, env, O, rec) {
  const { n, t0, center, ext, L, speed, current, seed } = C;
  const rng = makeRng(hashSeed(seed + ':hover'));
  const pad = Math.max(ext[0], ext[2]) * 2 + 2;
  const F = makeFloor(env, center[0] - pad, center[2] - pad, center[0] + pad, center[2] + pad, 0.1);
  const CE = makeCeiling(env);
  let ch = Math.hypot(current[0], current[2]);
  let fx = 1,
    fz = 0;
  if (ch > 1e-4) {
    fx = -current[0] / ch;
    fz = -current[2] / ch;
  } else if (O.facing) {
    const l = Math.hypot(O.facing[0], O.facing[2] ?? O.facing[1]) || 1;
    fx = O.facing[0] / l;
    fz = (O.facing[2] ?? O.facing[1]) / l;
  } else {
    const a = rng() * TAU;
    fx = Math.cos(a);
    fz = Math.sin(a);
  }
  const baseYaw = Math.atan2(-fz, fx);
  const cruise = clamp(speed, 1.5 * L, 6 * L);
  const idle = O.hoverSwim > 0 ? O.hoverSwim : clamp(ch, 1.2 * L, 5 * L);
  const dartV = clamp(Math.max(cruise * 1.6, ch + 3 * L), 3.5 * L, 8 * L);
  const floorAt = (x, z, y) => {
    const f = F.at(x, z);
    return f < -1e8 ? Math.min(y, center[1]) - ext[1] * 1.2 : f;
  };
  const home = new Float64Array(n * 3),
    hide = new Float64Array(n * 3);
  const nc = Math.round(clamp(n / 35, 2, 7));
  const cl = [];
  for (let i = 0; i < nc; i++) {
    const a = rng() * TAU,
      r = Math.sqrt(rng()) * 0.6;
    cl.push([Math.cos(a) * r, rng.range(-0.45, 0.3), Math.sin(a) * r, rng.range(0.3, 0.5)]);
  }
  for (let i = 0; i < n; i++) {
    let x, y, z;
    if (rng() < 0.65 * Math.min(1.3, O.irregularity)) {
      const c = cl[(rng() * nc) | 0];
      x = c[0] + rng.gauss() * c[3] * 0.8;
      y = c[1] + rng.gauss() * c[3] * 0.7;
      z = c[2] + rng.gauss() * c[3] * 0.8;
      const e = Math.hypot(x, y, z);
      if (e > 1.15) {
        x *= 1.15 / e;
        y *= 1.15 / e;
        z *= 1.15 / e;
      }
    } else {
      const a = rng() * TAU,
        zz = Math.pow(rng(), 1.25) * 2 - 1,
        rr = Math.sqrt(1 - zz * zz) * Math.cbrt(rng());
      x = Math.cos(a) * rr;
      z = Math.sin(a) * rr;
      y = zz * 0.95;
    }
    const lean = 0.25 * Math.max(0, y + 0.6) * Math.min(1, ch / 0.2) * ext[0];
    home[i * 3] = center[0] + x * ext[0] + fx * lean;
    home[i * 3 + 1] = center[1] + y * ext[1];
    home[i * 3 + 2] = center[2] + z * ext[2] + fz * lean;
  }
  const vol = (4 / 3) * Math.PI * ext[0] * ext[1] * ext[2];
  const minD = Math.min(1.5 * L, 0.7 * Math.cbrt(vol / Math.max(n, 1)));
  const relax = (A, md, it) => {
    if (n > 2500) return;
    for (let k = 0; k < it; k++)
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const dx = A[j * 3] - A[i * 3],
            dy = A[j * 3 + 1] - A[i * 3 + 1],
            dz = A[j * 3 + 2] - A[i * 3 + 2],
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < md * md && d2 > 1e-12) {
            const d = Math.sqrt(d2),
              w = ((md - d) / d) * 0.5;
            A[i * 3] -= dx * w;
            A[i * 3 + 1] -= dy * w;
            A[i * 3 + 2] -= dz * w;
            A[j * 3] += dx * w;
            A[j * 3 + 1] += dy * w;
            A[j * 3 + 2] += dz * w;
          }
        }
  };
  relax(home, minD, 4);
  const minClear = Math.max(O.floorClearance, 0.8 * L);
  let lowHome = center[1];
  for (let i = 0; i < n; i++) lowHome = Math.min(lowHome, home[i * 3 + 1]);
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const f = floorAt(home[o], home[o + 2], home[o + 1]);
    home[o + 1] = Math.min(Math.max(home[o + 1], f + minClear + L), CE.at(home[o], home[o + 2]) - 3 * L);
  }
  const depth = Math.min(1.2, O.duckDepth);
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      k = rng.range(0.05, 0.2),
      fw_ = rng.range(1.5, 4) * L;
    const hx = mix(home[o], center[0], k) + fx * fw_,
      hz = mix(home[o + 2], center[2], k) + fz * fw_;
    const bot = Math.max(floorAt(hx, hz, home[o + 1]) + minClear, lowHome - Math.max(0.4, ext[1]));
    const keep = clamp(1 - depth * rng.range(0.85, 1.1), 0.08, 1);
    hide[o] = hx;
    hide[o + 2] = hz;
    hide[o + 1] = Math.min(home[o + 1], bot + (home[o + 1] - bot) * keep + 0.05 * rng());
  }
  relax(hide, Math.min(minD, 1.0 * L) * 0.85, 4);
  for (let i = 0; i < n * 3; i += 3) hide[i + 1] = Math.max(hide[i + 1], F.top(hide[i], hide[i + 2]) + minClear * 1.2);
  const P = Float64Array.from(home),
    W = new Float64Array(n * 3),
    V = new Float64Array(n * 3);
  const yaw = new Float64Array(n),
    yr = new Float64Array(n),
    pit = new Float64Array(n),
    al = new Float64Array(n);
  const T = new Float64Array(n * 12);
  const dOff = new Float64Array(n * 3),
    dT = new Float64Array(n),
    next = new Float64Array(n),
    dLen = new Float64Array(n);
  const duck = new Float64Array(n),
    hold = new Float64Array(n),
    fear = new Float64Array(n),
    fear2 = new Float64Array(n),
    effort = new Float64Array(n),
    src = new Float64Array(n);
  const sm_ = new Float64Array(n);
  const dt = rec.dt,
    nPre = Math.round(O.preroll / dt),
    tStart = t0 - nPre * dt;
  const ev = Math.max(0.3, O.dartEvery);
  for (let i = 0; i < n; i++) {
    let yo = rng.gauss() * O.headingSpread;
    if (rng() < 0.06) yo *= 2.3;
    T.set(
      [
        yo,
        rng() * TAU,
        rng() * TAU,
        rng() * TAU,
        rng.range(0.7, 1.3),
        rng.range(0.7, 1.4) * ev,
        rng.range(0, 0.4),
        rng.range(0.6, 1.5),
        0.7 + 0.6 * rng(),
        0,
        0,
        0.75 + 0.25 * rng(),
      ],
      i * 12,
    );
    yaw[i] = baseYaw + yo;
    next[i] = tStart + rng() * ev;
    dT[i] = 99;
    dLen[i] = 1;
    W[i * 3] = Math.cos(yaw[i]) * idle;
    W[i * 3 + 2] = -Math.sin(yaw[i]) * idle;
    sm_[i] = idle;
  }
  const nb = [];
  const nbR2 = Math.max(6 * L, 2.5 * minD) ** 2,
    stride = Math.max(1, Math.floor(n / 500));
  for (let i = 0; i < n; i++) {
    const l = [];
    for (let j = i % stride; j < n; j += stride) {
      if (j === i) continue;
      const d2 =
        (home[i * 3] - home[j * 3]) ** 2 +
        (home[i * 3 + 1] - home[j * 3 + 1]) ** 2 +
        (home[i * 3 + 2] - home[j * 3 + 2]) ** 2;
      if (d2 < nbR2 * stride) l.push([d2, j]);
    }
    l.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    nb.push(l.slice(0, 7).map((e) => e[1]));
  }
  const M = newManta(),
    M2 = newManta(),
    M3 = newManta();
  const dist = (m, x, y, z) => {
    const dx = x - m.p[0],
      dy = y - m.p[1],
      dz = z - m.p[2];
    const a = (dx * m.r[0] + dy * m.r[1] + dz * m.r[2]) / m.rx,
      b = (dx * m.u[0] + dy * m.u[1] + dz * m.u[2]) / m.ry,
      c = (dx * m.f[0] + dy * m.f[1] + dz * m.f[2]) / m.rz;
    const k0 = Math.sqrt(a * a + b * b + c * c),
      k1 = Math.sqrt((a / m.rx) ** 2 + (b / m.ry) ** 2 + (c / m.rz) ** 2);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -m.ry;
  };
  const focus = makeFocus(C.spec.focus, Math.max(0.1, O.focusWindow)),
    fp = [0, 0, 0];
  const sp1 = rng() * TAU;
  const FE = makeFlow(env, n, O.flowGain, Math.max(0.1, O.flowCell), dt, seed, 2.0);
  const fGain = O.flowGain * clamp(Math.sqrt(0.1 / L), 0.5, 1.3),
    fTB = FE ? 1 - Math.exp(-dt / 0.7) : 0;
  for (let step = 0; step < nPre + rec.nS; step++) {
    const t = tStart + step * dt;
    if (step >= nPre) {
      if (M.on) for (let i = 0; i < n; i++) pushOut(M, P, i * 3, 0.5 * L + 0.03);
      rec.put(step - nPre, P, W, yr, al);
      if (step === nPre + rec.nS - 1) break;
    }
    const tn = t + dt;
    readManta(env, tn, M, O);
    if (M.on) {
      readManta(env, tn + O.lookahead * 0.5, M2, O);
      readManta(env, tn + O.lookahead, M3, O);
    }
    const fw = focus ? Math.min(1, focus(tn, fp) * O.focusStrength) : 0;
    const sg = Math.sin(tn * 0.9 + sp1) * O.surge + Math.sin(tn * 0.53) * O.surge * 0.6;
    if (FE) FE.sample(P, tn);
    for (let i = 0; i < n; i++) {
      const o = i * 3,
        q = i * 12;
      let tb = 0;
      if (FE) {
        const { WT, WF, AD, TB } = FE;
        let j2 = 0;
        for (let a = o; a < o + 3; a++) {
          AD[a] += (WT[a] - AD[a]) * FE.kAdapt;
          const j = WT[a] - AD[a];
          j2 += j * j;
          WF[a] += ((WT[a] - 0.75 * AD[a]) * fGain - WF[a]) * FE.kCarry;
        }
        const e = sstep(0.1, 0.6, Math.sqrt(j2) * fGain) * FE.WM[i] * (1 - 0.5 * duck[i]);
        tb = TB[i] += (e - TB[i]) * (e > TB[i] ? FE.kCarry * 1.5 : fTB);
      }
      let d = 1e9;
      if (M.on && O.avoid > 0) {
        d = dist(M, home[o], home[o + 1], home[o + 2]);
        if (M2.on) d = Math.min(d, dist(M2, home[o], home[o + 1], home[o + 2]));
        if (M3.on) d = Math.min(d, dist(M3, home[o], home[o + 1], home[o + 2]) + 0.4);
      }
      const R = O.duckRange * T[q + 4];
      const own = O.avoid > 0 ? clamp(sstep(R, R * 0.4, d) * Math.min(1.5, O.avoid) * 1.1, 0, 1) : 0;
      src[i] = own;
      let f = own;
      for (const j of nb[i]) {
        const v = Math.max(src[j] * 0.8, fear[j] * 0.7 - 0.08);
        if (v > f) f = v;
      }
      fear2[i] = f > fear[i] ? fear[i] + (f - fear[i]) * Math.min(1, dt * 5) : Math.max(f, fear[i] - dt * 1.2);
      const trigger = fear[i] > 0.2;
      if (trigger) {
        T[q + 9] += dt;
      } else T[q + 9] = Math.max(0, T[q + 9] - dt);
      if (trigger && T[q + 9] >= T[q + 6]) {
        const goal = clamp((0.45 + fear[i] * 0.9) * T[q + 11], 0, 1);
        T[q + 10] = Math.max(T[q + 10], goal);
        hold[i] = O.duckHold * T[q + 7];
      } else if (hold[i] > 0) hold[i] -= dt;
      else T[q + 10] = 0;
      if (T[q + 10] > duck[i]) duck[i] = Math.min(T[q + 10], duck[i] + dt * 1.3 * T[q + 8]);
      else duck[i] = Math.max(T[q + 10], duck[i] - dt / Math.max(0.2, O.riseTime * T[q + 7]));
      dT[i] += dt;
      if (tn >= next[i]) {
        const key = Math.floor(i * 131 + step * 17 + (seed & 1023));
        const r1 = hnoise(key, 1),
          r2 = hnoise(key, 2),
          r3 = hnoise(key, 3),
          r4 = hnoise(key, 4),
          r5 = hnoise(key, 5);
        const big = r5 < 0.1 ? 2 : 1;
        const len = O.dartLength * L * (0.5 + r1) * big;
        const a = baseYaw + T[q] + (r2 - 0.5) * (big > 1 ? 2.2 : 1.3),
          e = (r3 - 0.4) * 0.45;
        dOff[o] = Math.cos(a) * len;
        dOff[o + 1] = e * len;
        dOff[o + 2] = -Math.sin(a) * len;
        dT[i] = 0;
        dLen[i] = clamp((len / dartV) * 1.5, 0.3, 0.8);
        next[i] = tn + T[q + 5] * (0.35 - 0.65 * Math.log(1 - r4 * 0.98)) + dLen[i];
      }
      const calm = 1 - sstep(0.1, 0.6, duck[i]) * 0.9;
      const out_ = dLen[i],
        backT = 2.0 + dLen[i] * 4;
      const pulse =
        dT[i] < out_ ? sstep(0, out_, dT[i]) : dT[i] < out_ + 0.15 ? 1 : 1 - sstep(0, backT, dT[i] - out_ - 0.15);
      const dk = duck[i];
      let tx = mix(home[o], hide[o], dk),
        ty = mix(home[o + 1], hide[o + 1], dk),
        tz = mix(home[o + 2], hide[o + 2], dk);
      if (fw > 0) {
        const ex = fp[0] - home[o],
          ey = fp[1] - home[o + 1],
          ez = fp[2] - home[o + 2];
        const w = 0.35 * fw * (1 - dk);
        tx += clamp(ex, -ext[0] * 1.5, ext[0] * 1.5) * w;
        ty += clamp(ey, -ext[1] * 1.5, ext[1] * 1.5) * w;
        tz += clamp(ez, -ext[2] * 1.5, ext[2] * 1.5) * w;
      }
      const wAmp = 0.7 * L * O.wander;
      tx -= fx * sg;
      tz -= fz * sg;
      tx += wAmp * Math.sin(tn * 0.7 + T[q + 1]) + dOff[o] * pulse * calm;
      ty += wAmp * 0.5 * Math.sin(tn * 0.55 + T[q + 2]) + dOff[o + 1] * pulse * calm;
      tz += wAmp * Math.sin(tn * 0.62 + T[q + 3]) + dOff[o + 2] * pulse * calm;
      const darting = dT[i] < out_ && calm > 0.3,
        diving = T[q + 10] > 0 && (fear[i] > 0.2 || P[o + 1] - ty > L);
      const rate = darting ? 7 : diving ? 4 : 2.2;
      let vx = (tx - P[o]) * rate,
        vy = (ty - P[o + 1]) * rate,
        vz = (tz - P[o + 2]) * rate;
      let push = 0;
      if (M.on && O.avoid > 0) {
        const dm = dist(M, P[o], P[o + 1], P[o + 2]);
        if (dm < O.clearance + 0.1) {
          push = clamp(1 - dm / (O.clearance + 0.1), 0, 1.5);
          let ex = P[o] - M.p[0],
            ey = P[o + 1] - M.p[1],
            ez = P[o + 2] - M.p[2];
          const l = Math.hypot(ex, ey, ez) || 1;
          vx += (ex / l) * push * 12 * L;
          vy += (ey / l) * push * 8 * L;
          vz += (ez / l) * push * 12 * L;
        }
      }
      if (tb > 0) {
        vx *= 1 - 0.7 * tb;
        vy *= 1 - 0.7 * tb;
        vz *= 1 - 0.7 * tb;
      }
      const vmax = diving || push > 0 ? Math.max(11 * L, dartV * 1.8) : dartV * 1.3;
      let vl = Math.hypot(vx, vy, vz);
      if (vl > vmax) {
        vx *= vmax / vl;
        vy *= vmax / vl;
        vz *= vmax / vl;
      }
      const sm = 1 - Math.exp(-dt / (darting || diving ? 0.05 : 0.15));
      V[o] += (vx - V[o]) * sm;
      V[o + 1] += (vy - V[o + 1]) * sm;
      V[o + 2] += (vz - V[o + 2]) * sm;
      P[o] += V[o] * dt;
      P[o + 1] += V[o + 1] * dt;
      P[o + 2] += V[o + 2] * dt;
      if (FE) {
        P[o] += FE.WF[o] * dt;
        P[o + 1] += FE.WF[o + 1] * dt;
        P[o + 2] += FE.WF[o + 2] * dt;
      }
      const fl = F.top(P[o], P[o + 2]) + minClear * 0.8;
      if (P[o + 1] < fl) {
        P[o + 1] = fl;
        if (V[o + 1] < 0) V[o + 1] = 0;
      }
      const cc = CE.at(P[o], P[o + 2]) - L;
      if (P[o + 1] > cc) P[o + 1] = cc;
      let tyaw = baseYaw + T[q] + 0.09 * Math.sin(tn * 0.8 + T[q + 2]) + 0.03 * Math.sin(tn * 1.7 + T[q + 1]);
      let tpit = 0.06 + 0.05 * Math.sin(tn * 0.9 + T[q + 3]);
      const gs = Math.hypot(V[o], V[o + 2]);
      const g3 = Math.hypot(gs, V[o + 1]);
      const active = (dT[i] < out_ + 0.2 && calm > 0.3) || diving || push > 0;
      const m = active ? sstep(0.8 * L, 2.5 * L, Math.max(gs, g3 * 0.8)) : sstep(1.8 * L, 3.5 * L, gs);
      if (m > 0 && gs > 1e-5) {
        const kb = idle * (diving ? 1.0 : 0.3),
          fxw = diving ? Math.cos(tyaw) : fx,
          fzw = diving ? -Math.sin(tyaw) : fz;
        const ma = Math.atan2(-(V[o + 2] + fzw * kb), V[o] + fxw * kb);
        let dd = wrapAngle(ma - tyaw);
        if (diving && push === 0) dd = clamp(dd, -1.1, 1.1);
        tyaw += dd * m;
      }
      if (tb > 0.01) {
        tyaw += tb * 1.1 * Math.sin(tn * 6 + T[q + 1]);
        tpit += tb * 0.5 * Math.sin(tn * 5 + T[q + 3]);
      }
      const mp = diving || push > 0 || tb > 0.2 ? O.maxPitchEscape : O.maxPitch;
      tpit = clamp(tpit + Math.atan2(V[o + 1], Math.max(gs, idle)) * (0.25 + 0.75 * m), -mp, mp);
      const urg = diving || push > 0 ? 1 : 0;
      const lim = urg || tb > 0.2 ? O.turnRateEscape : darting ? O.turnRate * 1.6 : O.turnRate * 0.8;
      const dr = clamp(wrapAngle(tyaw - yaw[i]) * (active || tb > 0.2 ? 7 : 4), -lim, lim);
      yr[i] += (dr - yr[i]) * (1 - Math.exp(-dt / 0.07));
      yaw[i] += yr[i] * dt;
      pit[i] += (tpit - pit[i]) * (1 - Math.exp(-dt / 0.12));
      const fwdv = V[o] * Math.cos(yaw[i]) - V[o + 2] * Math.sin(yaw[i]);
      const swimT = Math.max(idle * 0.6, Math.hypot(Math.max(0, fwdv) + idle * (1 - m * 0.7), m * V[o + 1]));
      const swim = (sm_[i] += (swimT - sm_[i]) * (1 - Math.exp(-dt / 0.08)));
      W[o] = Math.cos(yaw[i]) * Math.cos(pit[i]) * swim;
      W[o + 1] = Math.sin(pit[i]) * swim;
      W[o + 2] = -Math.sin(yaw[i]) * Math.cos(pit[i]) * swim;
      effort[i] = darting ? 0.2 : effort[i] * 0.9;
      const ta = clamp(
        Math.max(
          O.ambientAlarm,
          effort[i],
          tb * 0.6,
          T[q + 10] > 0 ? 0.35 + 0.65 * Math.max(fear[i] * 0.8, Math.min(1, g3 / (6 * L))) : Math.min(0.25, dk * 0.25),
          Math.min(1, push),
        ),
        0,
        1,
      );
      al[i] += (ta - al[i]) * (1 - Math.exp(-dt / (ta > al[i] ? 0.07 : 0.6)));
    }
    fear.set(fear2);
  }
}
