//
//
//
//
//
//
import { CH, NCH } from '../../../../lib/motion/rig/secondary.js';
import { RIDE } from './looks.js';

const TAU = Math.PI * 2,
  G = 9.81,
  DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lim = (x, m) => m * Math.tanh(x / m);
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const noise = (x, s) => {
  const i = Math.floor(x),
    u = x - i,
    w = u * u * (3 - 2 * u);
  return (hash(i + s * 57.3) * (1 - w) + hash(i + 1 + s * 57.3) * w) * 2 - 1;
};

//
class Mode {
  constructor(f, z) {
    this.w = TAU * f;
    this.k = this.w * this.w;
    this.c = 2 * z * this.w;
    this.x = 0;
    this.v = 0;
    this.a = 0;
  }
  step(g, gv, f, dt) {
    this.a = this.k * (g - this.x) + this.c * (gv - this.v) + f;
    this.v += this.a * dt;
    this.x += this.v * dt;
    return this.x;
  }
}
//
class Pend {
  constructor(L, z) {
    this.L = L;
    this.k = G / L;
    this.c = 2 * z * Math.sqrt(this.k);
    this.x = 0;
    this.v = 0;
  }
  step(a, rest, dt) {
    this.v += (this.k * (rest - this.x) - a / this.L - this.c * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

//
//
export const STOCK = {
  2: { sag: 40, f: 1.25, z: 0.25, roll: 0.95, drop: 14, lean: 0.05 }, //
  3: { sag: 42, f: 1.1, z: 0.24, roll: 1.05, drop: 14, lean: -0.08 }, //
  4: { sag: 44, f: 1.15, z: 0.24, roll: 1.0, drop: 16, lean: 0.12 }, //
  5: { sag: 42, f: 1.1, z: 0.2, roll: 1.05, drop: 15, lean: 0.0 }, //
  6: { sag: 46, f: 1.35, z: 0.26, roll: 0.9, drop: 17, lean: -0.06 }, //
  7: { sag: 40, f: 1.1, z: 0.22, roll: 1.05, drop: 13, lean: 0.1 }, //
  8: { sag: 50, f: 1.0, z: 0.2, roll: 1.2, drop: 4, lean: -0.05 }, //
};

//
export const TRACK = { profile: 0.0045, cross: 0.0058, align: 0.0035, joint: [0.003, 0.008] };
const RAIL = 10.0584,
  GAUGE = 1.5;
function waves(rms, seed, l0 = 4, l1 = 30, N = 14) {
  const W = [];
  let e = 0;
  for (let j = 0; j < N; j++) {
    const l = l0 * (l1 / l0) ** ((j + hash(seed + j * 3.1)) / N),
      a = l / (1 + (l / 22) ** 2);
    W.push([TAU / l, a, TAU * hash(seed * 7 + j * 1.7)]);
    e += (a * a) / 2;
  }
  const k = rms / Math.sqrt(e);
  for (const w of W) w[1] *= k;
  return (s) => {
    let v = 0;
    for (let j = 0; j < N; j++) v += W[j][1] * Math.sin(W[j][0] * s + W[j][2]);
    return v;
  };
}
export function makeTrack(T = TRACK) {
  const z = waves(T.profile, 3),
    c = waves(T.cross, 11, 6, 30),
    y = waves(T.align, 23, 6, 30);
  const joint = (s, ph, sd) => {
    const k = Math.round((s - ph) / RAIL),
      d = s - ph - k * RAIL,
      dep = T.joint[0] + (T.joint[1] - T.joint[0]) * hash(k * 2 + sd);
    return dep * (0.2 - Math.exp(-(d * d) / 1.3));
  };
  //
  return (s, out) => {
    const l = joint(s, 0, 0),
      r = joint(s, RAIL / 2, 1);
    out[0] = z(s) + (l + r) / 2;
    out[1] = c(s) + r - l;
    out[2] = y(s);
    return out;
  };
}

export const NC = 12; //
//
//

export function bakeHaul(rig, gain = 1) {
  const sec = rig.secondary;
  if (!sec?.data) return null;
  const { t0, hz, n, nv, data } = sec,
    dt = 1 / hz,
    g = gain * (RIDE.gain ?? 1);
  const out = new Float32Array(n * nv * NC);
  const S0 = new Float64Array(n);
  for (let k = 0; k < n; k++) S0[k] = rig.stationOf(0, t0 + k / hz);
  const V0 = new Float64Array(n),
    A0 = new Float64Array(n),
    W = Math.round(0.25 * hz);
  //
  for (let k = 0; k < n; k++) {
    const c = clamp(k, W, n - 1 - W);
    V0[k] = Math.max(0, (S0[c + W] - S0[c - W]) / (2 * W * dt));
  }
  for (let k = 0; k < n; k++) {
    const c = clamp(k, 3 * W, n - 1 - 3 * W);
    A0[k] = clamp((V0[c + 2 * W] - V0[c - 2 * W]) / (4 * W * dt), -1, 1);
  }
  const track = makeTrack(),
    P = [0, 0, 0];
  const pulls = RIDE.pulls || [],
    rough = RIDE.track ?? 1,
    keep = RIDE.slack ?? 0.15,
    swing = RIDE.swing ?? 1,
    air = RIDE.cloth ?? 1;
  const chain = sec.chain?.off?.length === n * nv ? sec.chain : null,
    ck = sec.tune?.coupler ?? 1;
  const at = (k, i) => (k * nv + i) * NCH;
  //
  if (chain && keep < 1) {
    const cut = (1 - clamp(keep, 0, 1)) * ck;
    for (let k = 0; k < n; k++)
      for (let i = 1; i < nv; i++) {
        const j = k * nv + i,
          o = j * NCH;
        data[o + CH.ds] -= chain.off[j] * cut;
        data[o + CH.gap] += (chain.off[j] - chain.off[j - 1]) * cut;
      }
  }
  for (let i = 2; i < nv; i++) {
    const C = { ...(STOCK[i] || STOCK[3]), ...(RIDE.cars?.[i] || {}) };
    const Vh = rig.layout?.vehicles?.[i]?.v,
      [sf, sr] = Vh?.supports || [1.82, 11.18],
      mid = (sf + sr) / 2;
    const sup = [sf - 0.84, sf + 0.84, sr - 0.84, sr + 0.84],
      mm = sup.reduce((s, d) => s + (mid - d) ** 2, 0);
    const fz = Math.sqrt(G / (C.sag / 1000)) / TAU;
    const heave = new Mode(fz, 0.28),
      pitch = new Mode(fz * 1.2, 0.28),
      roll = new Mode(C.f, C.z),
      sway = new Mode(1.2, 0.3),
      yaw = new Mode(1.1, 0.3);
    const surge = new Mode(1.6, 0.6),
      cloth = new Mode(0.7, 0.7);
    const px = new Pend(0.9, 0.2),
      pz = new Pend(0.95, 0.2),
      qx = new Pend(0.45, 0.3),
      qz = new Pend(0.48, 0.3);
    //
    const behind = 24 + (i - 2) * 13 + 6,
      flow = 1 - (0.25 + 0.36 * (1 - Math.exp(-behind / 50))) * Math.exp(-0.5 / 2.6);
    const hits = pulls.map(([t, a, dir = 1]) => ({ t: t + (i - 1) * (RIDE.lag ?? 0.18), a: a * dir }));
    const extras = (rig.bones || []).filter(
      (b) => b.kind === 'extra' && b.vehicle === i && b.slot !== undefined && !b.drive && sec.extra,
    );
    let pz0 = 0,
      pm0 = 0,
      pr0 = 0,
      py0 = 0,
      pw0 = 0,
      jolt = 0;
    for (let k = 0; k < n; k++) {
      const t = t0 + k / hz,
        o = at(k, i),
        v = V0[k];
      const ca = chain ? clamp(chain.acc[k * nv + i] * ck * clamp(keep, 0, 1), -1, 1) : 0;
      const s = S0[k] + data[o + CH.ds];
      let z = 0,
        m = 0,
        r = 0,
        y = 0,
        w = 0;
      for (const d of sup) {
        track(s - d, P);
        const q = mid - d;
        z += P[0];
        m += P[0] * q;
        r += P[1] / GAUGE;
        y += P[2];
        w -= P[2] * q;
      }
      const K = rough * g;
      z *= K / 4;
      m *= K / mm;
      r *= (K * C.roll) / 4;
      y *= K / 4;
      w *= K / mm;
      if (!k) {
        heave.x = pz0 = z;
        pitch.x = pm0 = m;
        roll.x = pr0 = r;
        sway.x = py0 = y;
        yaw.x = pw0 = w;
      }
      //
      let tug = 0;
      for (const h of hits) {
        const u = (t - h.t) / 0.6;
        if (u > 0 && u < 1) tug += h.a * 0.4 * Math.sin(TAU * u) * g;
      }
      const ax = A0[k] + ca;
      //
      const lag = t - behind / 8,
        turb = 0.65 * noise(lag * 0.45, 11) + 0.35 * noise(lag * 1.3 + i * 0.37, 12);
      const u = v * (0.5 + (0.5 * flow) / 0.56) * (1 + 0.25 * turb),
        load = clamp((u / 7) ** 2, 0, 1.4) * air;
      if (!k) cloth.x = load;
      const sub = 3,
        h = dt / sub,
        drag = 0.0003 * v * v,
        dragQ = 0.0005 * v * v;
      for (let q = 0; q < sub; q++) {
        const f = (q + 1) / sub;
        surge.step(0, 0, tug, h);
        heave.step(pz0 + (z - pz0) * f, (z - pz0) / dt, 0, h);
        pitch.step(pm0 + (m - pm0) * f, (m - pm0) / dt, (ca + surge.a) * 0.1, h);
        roll.step(pr0 + (r - pr0) * f, (r - pr0) / dt, 0, h);
        sway.step(py0 + (y - py0) * f, (y - py0) / dt, 0, h);
        yaw.step(pw0 + (w - pw0) * f, (w - pw0) / dt, 0, h);
        cloth.step(load, 0, 0, h);
        //
        const bx = (ax + surge.a - pitch.a * 2) * swing,
          bz = (sway.a + roll.a * 2) * swing;
        const bxq = (ax + surge.a - pitch.a * 1.8) * swing,
          bzq = (sway.a + roll.a * 1.8 + yaw.a * 3) * swing;
        px.step(bx, -pitch.x - drag, h);
        pz.step(bz, roll.x, h);
        qx.step(bxq, -pitch.x - dragQ, h);
        qz.step(bzq, roll.x, h);
      }
      pz0 = z;
      pm0 = m;
      pr0 = r;
      py0 = y;
      pw0 = w;
      data[o + CH.roll] = lim(roll.x, 0.014) + C.lean * DEG * g;
      data[o + CH.heave] = lim(heave.x, 0.02) - (C.drop / 1000) * g;
      data[o + CH.pitch] = lim(pitch.x, 0.004);
      data[o + CH.sway] = lim(sway.x, 0.015);
      data[o + CH.yaw] = lim(yaw.x, 0.003);
      data[o + CH.ds] += surge.x;
      jolt = Math.max(jolt * Math.exp(-dt / 0.3), clamp((Math.abs(heave.a) - 0.1) * 2, 0, 1));
      data[o + CH.jolt] = jolt;
      const w0 = (k * nv + i) * NC;
      out[w0] = lim(px.x, 0.15);
      out[w0 + 1] = lim(pz.x, 0.12);
      out[w0 + 5] = Math.max(0, cloth.x);
      out[w0 + 6] = lim(qx.x, 0.15);
      out[w0 + 7] = lim(qz.x, 0.12);
      out[w0 + 8] = jolt;
      out[w0 + 9] = v;
      out[w0 + 10] = t;
      out[w0 + 11] = 1;
      data[o + CH.swingX] = out[w0];
      data[o + CH.swingZ] = out[w0 + 1];
      data[o + CH.loadX] = 0;
      data[o + CH.loadR] = 0;
      //
      for (const b of extras) {
        const j = k * sec.nex + b.slot;
        if (b.type === 'swing') {
          sec.extra[j] = out[w0 + 6];
          sec.extra[j + 1] = out[w0 + 7];
        } else if (b.type === 'load') {
          sec.extra[j] = 0;
          sec.extra[j + 1] = 0;
        }
      }
    }
  }
  return { t0, hz, n, nv, out };
}

export function joinRide(rig, ctx, BASE) {
  if (!rig?.secondary || rig.fallback || rig.haul) return;
  const gain = +(ctx.param ? ctx.param('haulride', 1) : 1);
  if (!gain) return;
  let B;
  try {
    B = bakeHaul(rig, gain);
  } catch (e) {
    console.warn('train: haul ride', e?.message || e);
    return;
  }
  if (!B) return;
  rig.haul = B;
  const sample = (i, t, dst, off, prevOff) => {
    const x = clamp((t - B.t0) * B.hz, 0, B.n - 1.001),
      k = x | 0,
      u = x - k,
      a = (k * B.nv + i) * NC,
      b = a + B.nv * NC;
    for (let c = 0; c < NC; c++) dst[off + c] = B.out[a + c] + (B.out[b + c] - B.out[a + c]) * u;
  };
  const now = new Float32Array(NC),
    pre = new Float32Array(NC);
  //
  const put = (tb, bone, slot, src, c) => {
    const w = bone * 32 + 24 + slot * 4;
    tb[w] = src[c];
    tb[w + 1] = src[c + 1];
    tb[w + 2] = src[c + 2];
    tb[w + 3] = 0;
  };
  const upd = rig.update;
  rig.update = (t, fr) => {
    const r = upd.call(rig, t, fr),
      tb = rig.table;
    for (let i = 2; i < Math.min(B.nv, BASE.length); i++) {
      sample(i, rig.t, now, 0);
      sample(i, rig.prevT, pre, 0);
      now[10] = rig.t;
      pre[10] = rig.prevT;
      const b = BASE[i];
      put(tb, b, 0, now, 0);
      put(tb, b, 1, now, 3);
      put(tb, b + 1, 0, now, 6);
      put(tb, b + 1, 1, now, 9);
      put(tb, b + 2, 0, pre, 0);
      put(tb, b + 2, 1, pre, 3);
      put(tb, b + 7, 0, pre, 6);
      put(tb, b + 7, 1, pre, 9);
    }
    if (rig.gpu) ctx.device.queue.writeBuffer(rig.gpu, 0, tb);
    return r;
  };
}
