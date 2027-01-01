import {
  TAU,
  clamp,
  mix,
  sstep,
  makeRng,
  hashSeed,
  makeCeiling,
  newManta,
  readManta,
  pushOut,
  wrapAngle,
} from './util.js';
import { STREAM_DEFAULTS, buildGuide } from './stream.js';

export const CRUISE_DEFAULTS = {
  ...STREAM_DEFAULTS,
  follow: 1,
  maxPitch: 0.3,
  maxPitchEscape: 0.42,
  turnRate: 1.4,
  turnRateEscape: 3.5,
  clearance: 0.9,
  lookahead: 1.8,
  escapeSpeed: 1.7,
  floorClearance: 0.6,
  ceilingClearance: 0.7,
  ambientAlarm: 0.02,
  lengthVar: 0.18,
  centerBlend: 0,
  preroll: 3,
  meander: 1.0,
  separation: 1.8,
  ripples: 0,
};

export function cruiseFish(n, L, O, seed, spec) {
  const rng = makeRng(hashSeed(seed + ':cruisefish'));
  const out = new Float32Array(n * 4);
  const perm = () => {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pl = perm(),
    pv = perm(),
    range = spec.lengthRange;
  for (let i = 0; i < n; i++) {
    const u = (pl[i] + 0.2 + 0.6 * rng()) / n;
    let l =
      range && range.length >= 2 ? mix(range[0], range[1], u) : L * Math.max(0.5, 1 + O.lengthVar * 1.6 * (u * 2 - 1));
    if (spec.lengths && spec.lengths[i] > 0) l = spec.lengths[i];
    out[i * 4] = l;
    out[i * 4 + 1] = Math.min(0.999999, rng());
    out[i * 4 + 2] = Math.min(0.999999, (pv[i] + 0.15 + 0.7 * rng()) / n);
    out[i * 4 + 3] = Math.min(0.999999, rng());
  }
  return out;
}

export function simulateCruise(C, env, O, rec, fish) {
  const { n, t0, ext, speed, seed } = C;
  const rng = makeRng(hashSeed(seed + ':cruise'));
  const G = buildGuide(C, O);
  const fl = typeof env.floor === 'function' ? env.floor : Number.isFinite(env.floor) ? () => env.floor : null;
  const floor = fl
    ? (x, z) => {
        const v = fl(x, z);
        return Number.isFinite(v) ? v : -1e9;
      }
    : () => -1e9;
  const CE = makeCeiling(env);
  const g = new Float64Array(6);
  G.at(G.sAt(t0), g);
  const A = Math.hypot(ext[0] * g[3], ext[2] * g[5]),
    B = Math.hypot(ext[0] * g[5], ext[2] * g[3]),
    H = ext[1];
  const P = new Float64Array(n * 3),
    V = new Float64Array(n * 3);
  const fs = [];
  const dt = rec.dt,
    nPre = Math.round(O.preroll / dt),
    tStart = t0 - nPre * dt;
  const mAmp = O.meander * clamp(O.wander, 0, 3);
  for (let i = 0; i < n; i++) {
    const L = fish[i * 4];
    const slot = n > 1 ? ((i + 0.5) / n) * 2 - 1 : 0;
    const w = () => ({
      f: rng.range(0.25, 0.6),
      g: rng.range(0.6, 1.1),
      p: rng() * TAU,
      q: rng() * TAU,
      a: rng.range(0.7, 1.3),
    });
    fs.push({
      L,
      a: slot * A * 0.8 + rng.gauss() * 0.1 * A,
      b: (((i * 0.618034) % 1) * 2 - 1) * B * 0.75 * rng.range(0.6, 1.1),
      h: rng.range(-0.7, 0.7) * H,
      wa: w(),
      wb: w(),
      wh: w(),
      ws: w(),
      yaw: 0,
      yr: 0,
      pit: 0,
      sp: speed,
      al: 0,
      side: 0,
      vside: 0,
      react: rng.range(0.8, 1.25),
      rate: rng.range(0.8, 1.2),
      s: 0,
      slip: [0, 0, 0],
      fl3: [0, 0, 0],
      carry: [0, 0, 0],
      ad: [0, 0, 0],
      tum: 0,
    });
  }
  const osc = (w, t) => w.a * (0.7 * Math.sin(w.f * t + w.p) + 0.35 * Math.sin(w.g * t + w.q));
  const lane = (F, t) => [
    F.a + osc(F.wa, t) * (0.35 * A + F.L) * mAmp,
    F.b + osc(F.wb, t) * (0.55 * B + 1.2 * F.L) * mAmp,
    F.h + osc(F.wh, t) * (0.4 * H + 0.4 * F.L) * mAmp,
  ];
  const top = (x, z, r) =>
    fl ? Math.max(floor(x, z), floor(x + r, z), floor(x - r, z), floor(x, z + r), floor(x, z - r)) : -1e9;
  let sC = G.sAt(tStart);
  const fp = [0, 0, 0];
  fs.forEach((F, i) => {
    const [a, b, h] = lane(F, tStart);
    F.s = sC + a;
    G.at(F.s, g);
    const x = g[0] + g[5] * b,
      z = g[2] - g[3] * b;
    P[i * 3] = x;
    P[i * 3 + 2] = z;
    P[i * 3 + 1] = Math.min(
      Math.max(g[1] + h, top(x, z, F.L * 0.5) + O.floorClearance),
      CE.at(x, z) - O.ceilingClearance * 0.6,
    );
    F.yaw = Math.atan2(-g[5], g[3]);
    F.sp = clamp((G.sAt(tStart + 0.5) - sC) * 2, 0.4 * speed, 3 * speed);
    V[i * 3] = Math.cos(F.yaw) * F.sp;
    V[i * 3 + 2] = -Math.sin(F.yaw) * F.sp;
  });
  const Y = new Float64Array(n),
    AL = new Float64Array(n),
    M = newManta(),
    Mf = [newManta(), newManta(), newManta()];
  const flow = typeof env.flow === 'function' && O.flowGain > 0 ? env.flow : null;
  const k_ = (tau) => 1 - Math.exp(-dt / tau);
  const sdf = (m, x, y, z, o) => {
    const dx = x - m.p[0],
      dy = y - m.p[1],
      dz = z - m.p[2];
    const a = (dx * m.r[0] + dy * m.r[1] + dz * m.r[2]) / m.rx,
      b = (dx * m.u[0] + dy * m.u[1] + dz * m.u[2]) / m.ry,
      c = (dx * m.f[0] + dy * m.f[1] + dz * m.f[2]) / m.rz;
    if (o) {
      o[0] = a;
      o[1] = b;
      o[2] = c;
    }
    const k0 = Math.hypot(a, b, c),
      k1 = Math.hypot(a / m.rx, b / m.ry, c / m.rz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -m.ry;
  };
  const loc = [0, 0, 0];
  readManta(env, tStart, M, O);
  for (let step = 0; step < nPre + rec.nS; step++) {
    const t = tStart + step * dt;
    if (M.on) for (let i = 0; i < n; i++) pushOut(M, P, i * 3, 0.5 * fs[i].L);
    if (step >= nPre) {
      for (let i = 0; i < n; i++) {
        Y[i] = fs[i].yr;
        AL[i] = fs[i].al;
      }
      rec.put(step - nPre, P, V, Y, AL);
      if (step === nPre + rec.nS - 1) break;
    }
    const tn = t + dt,
      s0 = sC;
    sC = G.sAt(tn);
    const vg = clamp((sC - s0) / dt, 0, speed * 4 + 4),
      vref = Math.max(vg, 0.45 * speed);
    readManta(env, tn, M, O);
    const la = Math.max(0.3, O.lookahead);
    if (M.on && O.avoid > 0) for (let j = 0; j < 3; j++) readManta(env, tn + (la * (j + 1)) / 3, Mf[j], O);
    const fw = G.focus ? Math.min(1, G.focus(tn, fp) * O.focusStrength) : 0;
    for (let i = 0; i < n; i++) {
      const F = fs[i],
        o = i * 3,
        L = F.L,
        px = P[o],
        py = P[o + 1],
        pz = P[o + 2];
      for (let it = 0; it < 2; it++) {
        G.at(F.s, g);
        F.s += clamp((px - g[0]) * g[3] + (pz - g[2]) * g[5], -2, 2);
      }
      G.at(F.s, g);
      const tx = g[3],
        tz = g[5];
      let [a, b, h] = lane(F, tn);
      const [a2, b2] = lane(F, tn + 0.3);
      let gyF = g[1] + h;
      const hx0 = g[0] + tz * b,
        hz0 = g[2] - tx * b;
      if (fw > 0) {
        const db = (fp[0] - hx0) * tz - (fp[2] - hz0) * tx;
        b += db * 0.4 * fw;
        gyF += (fp[1] - gyF) * 0.4 * fw;
      }
      const hx = Math.cos(F.yaw),
        hz = -Math.sin(F.yaw);
      const clearF = O.floorClearance + 0.25 * L;
      gyF = Math.max(gyF, floor(g[0] + tz * b, g[2] - tx * b) + clearF);
      const bb = (px - g[0]) * tz - (pz - g[2]) * tx;
      const kF = 0.6 * O.follow;
      let va =
        vg +
        clamp((a - (F.s - sC)) * kF + ((a2 - a) / 0.3) * 0.7, -0.5 * vref, 0.6 * vref) +
        0.1 * vref * osc(F.ws, tn) * O.wander;
      let vl = clamp((b - bb) * kF + ((b2 - b) / 0.3) * 0.7, -0.6 * vref, 0.6 * vref);
      let vu = clamp((gyF - py) * kF, -0.3 * vref, 0.3 * vref) + g[4] * vg;
      const R = (O.clearance + 0.5 * L) * F.react;
      let thr = 0,
        ex = 0,
        ey = 0,
        ez = 0;
      if (M.on && O.avoid > 0) {
        let best = 1e9,
          bm = M;
        const d0 = sdf(M, px, py, pz);
        best = d0;
        for (let j = 0; j < 3; j++) {
          if (!Mf[j].on) continue;
          const dtj = (la * (j + 1)) / 3,
            d = sdf(Mf[j], px + tx * vg * dtj, py, pz + tz * vg * dtj) + 0.15 * dtj;
          if (d < best) {
            best = d;
            bm = Mf[j];
          }
        }
        const tau = bm === M ? 0 : (la * (Mf.indexOf(bm) + 1)) / 3;
        thr = clamp(sstep(R + 0.8, R * 0.5, best) * O.avoid, 0, 1);
        if (thr > 0.01) {
          sdf(bm, px + tx * vg * tau, py, pz + tz * vg * tau, loc);
          if (!F.side || (F.side * loc[0] < -0.6 && tau === 0)) F.side = loc[0] >= 0 ? 1 : -1;
          const room = (loc[1] >= 0 ? CE.at(px, pz) - py : py - floor(px, pz)) > 1.2;
          if (!F.vside) F.vside = loc[1] >= 0 ? 1 : -1;
          let sx = bm.r[0] * F.side,
            sz = bm.r[2] * F.side;
          const sl = Math.hypot(sx, sz) || 1;
          sx /= sl;
          sz /= sl;
          const v = (1.1 * vref + 0.5) * thr * (1 + 1.5 * sstep(R * 0.6, 0, d0));
          ex = sx * v;
          ez = sz * v;
          ey = room && bm.u[1] > 0 ? F.vside * v * 0.35 * (1.2 - clamp(O.sideways, 0, 1)) : 0;
          vl *= 1 - thr;
          vu *= 1 - 0.8 * thr;
          va += 0.25 * (O.escapeSpeed - 1) * vref * thr;
        } else if (d0 > R + 1.5) {
          F.side = 0;
          F.vside = 0;
        }
      }
      let dx = tx * va + tz * vl + ex,
        dy = vu + ey,
        dz = tz * va - tx * vl + ez;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const qx = px - P[j * 3],
          qy = py - P[j * 3 + 1],
          qz = pz - P[j * 3 + 2],
          d = Math.hypot(qx, qy, qz) + 1e-6,
          S = O.separation * 0.5 * (L + fs[j].L);
        if (d < S) {
          const w = ((1 - d / S) * 1.2 * vref) / d;
          dx += qx * w;
          dy += qy * w * 0.6;
          dz += qz * w;
        }
      }
      if (fl) {
        let hi = top(px, pz, 0.5 * L);
        for (let s = 1; s <= 3; s++) {
          const dd = F.sp * 0.6 * s + L;
          hi = Math.max(hi, floor(px + hx * dd, pz + hz * dd) - 0.12 * s);
        }
        const gap = py - hi - clearF,
          band = 0.5 + L;
        if (gap < band) {
          dy = Math.max(dy, 0) + (band - gap) * 1.2;
          if (gap < 0) {
            const e = 0.5 + L,
              gx = floor(px + e, pz) - floor(px - e, pz),
              gz = floor(px, pz + e) - floor(px, pz - e),
              gl = Math.hypot(gx, gz);
            if (gl > 0.4 && gap < -0.4) {
              const k = (Math.min(1, -gap) * vref) / gl;
              dx -= gx * k;
              dz -= gz * k;
            }
          }
        }
      }
      const gc = CE.at(px, pz) - O.ceilingClearance - py;
      if (gc < 0.4) dy = Math.min(dy, 0) - (0.4 - gc) * 1.2;
      if (flow) {
        if (step % 3 === 0) {
          const v = flow(px, py, pz, tn) || [0, 0, 0];
          for (let c = 0; c < 3; c++) F.fl3[c] = Number.isFinite(v[c]) ? clamp(v[c], -4, 4) : 0;
        }
        const gain = O.flowGain * clamp(0.25 / L, 0.3, 1.2);
        let j2 = 0;
        for (let c = 0; c < 3; c++) {
          F.ad[c] += (F.fl3[c] - F.ad[c]) * k_(1.5);
          j2 += (F.fl3[c] - F.ad[c]) ** 2;
          F.carry[c] += ((F.fl3[c] - 0.7 * F.ad[c]) * gain - F.carry[c]) * k_(0.3);
        }
        const e = sstep(0.1, 0.6, Math.sqrt(j2) * gain * 1.4);
        F.tum += (e - F.tum) * k_(e > F.tum ? 0.2 : 0.7);
      }
      const urg = thr,
        hs = Math.hypot(dx, dz),
        maxT = mix(O.turnRate, O.turnRateEscape, urg) * F.rate;
      let da = wrapAngle(Math.atan2(-dz, dx) - F.yaw);
      if (Math.abs(da) > 2.9) da = (F.yr >= 0 ? 1 : -1) * Math.abs(da);
      const want = clamp(da * mix(2, 4.5, urg), -maxT, maxT) + F.tum * 1.5 * Math.sin(tn * 3.5 + F.wa.p);
      F.yr += (want - F.yr) * k_(mix(0.35, 0.12, urg));
      F.yaw += F.yr * dt;
      const ts = clamp(hs, 0.45 * Math.min(vref, speed), Math.max(vref, speed) * (1.6 + (O.escapeSpeed - 1) * urg));
      F.sp += (ts - F.sp) * k_(ts > F.sp ? mix(0.6, 0.25, urg) : 0.7);
      const mp = mix(O.maxPitch, O.maxPitchEscape, urg);
      F.pit += (clamp(Math.atan2(dy, Math.max(hs, 0.3 * vref)), -mp, mp) - F.pit) * k_(0.3);
      const cp = Math.cos(F.pit),
        vx = Math.cos(F.yaw) * cp * F.sp,
        vy = Math.sin(F.pit) * F.sp,
        vz = -Math.sin(F.yaw) * cp * F.sp;
      const close = urg > 0.6 ? (urg - 0.6) * 1.2 : 0;
      F.slip[0] += (ex * close - F.slip[0]) * k_(0.2);
      F.slip[1] += (ey * close - F.slip[1]) * k_(0.2);
      F.slip[2] += (ez * close - F.slip[2]) * k_(0.2);
      const nx = px + (vx + F.slip[0] + F.carry[0]) * dt,
        nz = pz + (vz + F.slip[2] + F.carry[2]) * dt;
      let ny = py + (vy + F.slip[1] + F.carry[1]) * dt;
      ny = Math.min(Math.max(ny, top(nx, nz, 0.35 * L) + 0.3 * L), CE.at(nx, nz) - 0.25 * L);
      P[o] = nx;
      P[o + 1] = ny;
      P[o + 2] = nz;
      V[o] = vx;
      V[o + 1] = vy;
      V[o + 2] = vz;
      const ta = clamp(Math.max(O.ambientAlarm, thr * 0.8, F.tum * 0.3), 0, 1);
      F.al += (ta - F.al) * k_(ta > F.al ? 0.15 : 0.8);
    }
  }
}
