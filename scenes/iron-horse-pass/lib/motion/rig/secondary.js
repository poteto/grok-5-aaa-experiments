//
import { bakeRide } from './ride.js';
export const CH = {
  ds: 0,
  gap: 1,
  deckF: 2,
  deckR: 3,
  lat: 4,
  surge: 5,
  heave: 6,
  sway: 7,
  roll: 8,
  pitch: 9,
  yaw: 10,
  jolt: 11,
  swingX: 12,
  swingZ: 13,
  loadX: 14,
  loadR: 15,
  tremor: 16,
  pull: 17,
};
export const NCH = 18;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
function noise(x, seed) {
  const i = Math.floor(x),
    u = x - i,
    w = u * u * (3 - 2 * u),
    a = hash(i + seed * 57.3),
    b = hash(i + 1 + seed * 57.3);
  return (a + (b - a) * w) * 2 - 1;
}

class Osc {
  constructor(f, z) {
    this.w = TAU * f;
    this.z = z;
    this.x = 0;
    this.v = 0;
  }
  set(f, z) {
    this.w = TAU * f;
    this.z = z;
    return this;
  }
  //
  step(g, dt, acc = 0) {
    const w = this.w;
    this.v += (w * w * (g - this.x) - 2 * this.z * w * this.v + acc) * dt;
    this.x += this.v * dt;
    return this.x;
  }
  prime(g) {
    this.x = g;
    this.v = 0;
  }
}

//
const CHAR = {
  loco: {
    fz: 2.4,
    fr: 1.25,
    fp: 1.7,
    fy: 1.5,
    z: 0.28,
    heave: 0.004,
    roll: 0.0022,
    pitch: 0.0006,
    yaw: 0.0005,
    sway: 0.003,
  },
  tender: {
    fz: 2.3,
    fr: 1.2,
    fp: 1.6,
    fy: 1.3,
    z: 0.24,
    heave: 0.004,
    roll: 0.003,
    pitch: 0.0008,
    yaw: 0.0007,
    sway: 0.005,
  },
  box: {
    fz: 2.1,
    fr: 1.0,
    fp: 1.35,
    fy: 1.1,
    z: 0.2,
    heave: 0.005,
    roll: 0.0045,
    pitch: 0.0009,
    yaw: 0.0009,
    sway: 0.007,
  },
  canvas: {
    fz: 2.1,
    fr: 1.05,
    fp: 1.35,
    fy: 1.1,
    z: 0.2,
    heave: 0.005,
    roll: 0.0042,
    pitch: 0.0009,
    yaw: 0.0009,
    sway: 0.007,
  },
  flat: {
    fz: 2.2,
    fr: 1.15,
    fp: 1.4,
    fy: 1.1,
    z: 0.22,
    heave: 0.0045,
    roll: 0.0038,
    pitch: 0.0009,
    yaw: 0.0009,
    sway: 0.0065,
  },
  caboose: {
    fz: 1.9,
    fr: 0.9,
    fp: 1.25,
    fy: 1.0,
    z: 0.18,
    heave: 0.006,
    roll: 0.005,
    pitch: 0.0011,
    yaw: 0.0011,
    sway: 0.008,
  },
};
CHAR.boxcar = CHAR.box;

/*                                    */
export const SECONDARY = {
  gain: 1,
  core: 1,
  effort: 1,
  nosing: 1,
  shudder: 1,
  bite: 1,
  track: 1,
  coupler: 1,
  loose: 1,
};

/*                                                                            */
export function sampleRun(src) {
  const { t0, t1, nv } = src;
  const hz = 60,
    n = Math.ceil((t1 - t0) * hz) + 2;
  //
  const lead = {
    s: new Float64Array(n),
    v: new Float64Array(n),
    a: new Float64Array(n),
    e: new Float64Array(n),
    slip: new Float64Array(n),
    th: new Float64Array(n),
    te: new Float64Array(n),
    dem: new Float64Array(n),
  };
  for (let k = 0; k < n; k++) {
    const q = src.lead(t0 + k / hz);
    lead.s[k] = q.s;
    lead.v[k] = q.v;
    lead.a[k] = q.a;
    lead.e[k] = q.e;
    lead.slip[k] = q.slip;
    lead.th[k] = q.th;
    lead.te[k] = q.te;
    lead.dem[k] = q.dem;
  }
  //
  const chz = 20,
    cn = Math.ceil(t1 * chz) + 2,
    CC = 10,
    body = new Float64Array(cn * nv * CC),
    tmp = new Float64Array(CC * nv);
  for (let k = 0; k < cn; k++) {
    const t = Math.min(t1, k / chz);
    src.bodies(t, tmp, CC);
    body.set(tmp, k * nv * CC);
  }
  src.restore?.();
  //
  const eps = [];
  let cur = null;
  for (let k = 0; k < n; k++) {
    const t = t0 + k / hz,
      w = lead.slip[k];
    if (!cur && w > 0.4) cur = { t0: t, t1: t, peak: w, k0: k };
    if (cur) {
      cur.peak = Math.max(cur.peak, w);
      if (w < 0.05 || k === n - 1) {
        cur.t1 = t;
        cur.k1 = k;
        if (cur.t1 - cur.t0 > 0.15) eps.push(cur);
        cur = null;
      }
    }
  }
  for (const ev of src.events || []) {
    const e = eps.find((e) => Math.abs((ev.kind === 'grip' ? e.t1 : e.t0) - ev.t) < 0.3);
    if (e) {
      if (ev.kind === 'grip') e.t1 = ev.t;
      else e.t0 = ev.t;
    }
  }
  const teMax = Math.max(1e-3, Float64Array.from(lead.te).sort()[Math.floor(n * 0.97)]);
  return { t0, t1, nv, hz, n, lead, chz, cn, CC, body, eps, teMax, list: src.core ? src.list : null, bents: src.bents };
}

export function bakeSecondary(run, lay, track, tune = {}) {
  if (tune.ride !== 0) return bakeRide(run, lay, track, { ...SECONDARY, ...tune }, NCH);
  const U = { ...SECONDARY, ...tune },
    { t0, t1, nv, lead, hz } = run;
  const outHz = 60,
    sub = 2,
    dt = 1 / (outHz * sub),
    N = run.n;
  const data = new Float32Array(N * nv * NCH);
  const L0 = lay.vehicles,
    ex = []; //
  let nex = 0;
  for (let i = 0; i < nv; i++)
    for (const b of L0[i]?.bones || [])
      if (b.kind === 'extra') {
        b.slot = nex;
        nex += 2;
        ex.push({ i, b, slot: b.slot, A: new Osc(b.freq, b.damping), B: new Osc(b.freq * 1.07, b.damping) });
      }
  const extra = new Float32Array(N * Math.max(1, nex));
  const at = (arr, k) => arr[Math.min(N - 1, Math.max(0, k))];
  const bodyAt = (i, c, t) => {
    const x = clamp(t, 0, t1) * run.chz,
      k = Math.min(run.cn - 2, Math.floor(x)),
      u = x - k,
      o = (k * nv + i) * run.CC + c,
      o2 = o + nv * run.CC;
    return run.body[o] + (run.body[o2] - run.body[o]) * u;
  };
  //
  const liveliness = (i) => {
    let s = 0,
      m = 0;
    for (let k = 0; k < run.cn; k++) m += run.body[(k * nv + i) * run.CC + 8];
    m /= run.cn;
    for (let k = 0; k < run.cn; k++) s += (run.body[(k * nv + i) * run.CC + 8] - m) ** 2;
    return Math.sqrt(s / run.cn);
  };
  //
  const pull = new Float64Array(N),
    kick = new Float64Array(N),
    slipE = new Float64Array(N),
    accS = new Float64Array(N);
  {
    let p = lead.te[0] / run.teMax,
      slow = p,
      se = 0,
      ac = lead.a[0];
    for (let k = 0; k < N; k++) {
      p += (lead.te[k] / run.teMax - p) * (1 - Math.exp(-1 / hz / 0.18));
      slow += (p - slow) * (1 - Math.exp(-1 / hz / 1.1));
      const w = clamp(lead.slip[k] / 3.5, 0, 1.6);
      se += (w - se) * (1 - Math.exp(-1 / hz / (w > se ? 0.06 : 0.04)));
      ac += (clamp(lead.a[k], -2, 2) - ac) * (1 - Math.exp(-1 / hz / 0.12));
      pull[k] = p;
      kick[k] = p - slow;
      slipE[k] = se;
      accS[k] = ac;
    }
  }
  const shocks = [];
  for (const e of run.eps) {
    const m = clamp(e.peak / 4.5, 0.4, 1.3);
    shocks.push({ t: e.t0, a: -0.7 * m, kind: 'slip' }, { t: e.t1, a: 1.15 * m, kind: 'bite' });
  }
  const leadKick = new Float64Array(N);
  const g = U.gain,
    rail = run.railLength || 10.06,
    tmpT = new Float64Array(10);
  for (let i = 0; i < nv; i++) {
    const V = L0[i]?.v;
    if (!V) continue;
    const loco = V.type === 'loco' && i === 0,
      C = { ...(CHAR[loco ? 'loco' : V.look] || CHAR.box), ...(V.character || {}) };
    const jit = 0.94 + 0.12 * hash(i + 3),
      vg = g * (V.gain ?? 1),
      vgT = vg * U.track * clamp(1 - (liveliness(i) - 0.0015) / 0.006, 0.35, 1);
    const O = {
      surge: new Osc(1.3, 0.35),
      heave: new Osc(C.fz * jit, C.z + 0.08),
      roll: new Osc(C.fr * jit, C.z),
      pitch: new Osc(C.fp * jit, C.z + 0.05),
      yaw: new Osc(C.fy, 0.3),
      sway: new Osc(C.fy * 0.8, 0.3),
      sq: new Osc(1.5, 0.32),
      sx: new Osc(1.15, 0.18),
      sz: new Osc(1.0, 0.18),
      lx: new Osc(1.8, 0.3),
      lr: new Osc(2.4, 0.25),
      tr: new Osc(9, 0.15),
      kx: new Osc(loco ? 2.2 : 1.9, loco ? 0.65 : 0.45),
      kp: new Osc(2.2, 0.4),
      kz: new Osc(2.8, 0.4),
    };
    const mine = ex.filter((e) => e.i === i);
    const [sf, sr] = V.supports,
      lag = i * 0.085 + (i ? 0.05 : 0),
      lagK = Math.round(lag * hz);
    const half = Math.max(1, (sr - sf) / 2),
      fade = i ? Math.max(0.35, 1 - i * 0.08) : 1;
    let jolt = 0,
      sh = 0,
      caught = -99,
      caughtA = 0;
    for (let k = 0; k < N; k++) {
      const t = t0 + k / hz,
        s = lead.s[k] + bodyAt(i, 0, t),
        v = lead.v[k],
        sp = clamp(v / 6, 0.3, 1.4);
      const P = at(pull, k - lagK),
        K = at(kick, k - lagK),
        S = loco ? slipE[k] : 0;
      track.at(s - (sf + sr) / 2, tmpT);
      const curv = tmpT[9],
        cant = tmpT[7];
      const lat = v * v * curv - 9.81 * cant; //
      //
      const irrF = noise((s - sf) / 3.1, 1) + 0.6 * noise((s - sf) / 7.3, 2),
        irrR = noise((s - sr) / 3.1, 1) + 0.6 * noise((s - sr) / 7.3, 2);
      const irrL = 0.7 * noise((s - sf) / 6.5, 3) + (loco ? 0.5 : 0.9) * noise((s - sr) / 4.1, 4);
      const irrY = noise((s - sf) / 5.5, 5) - 0.7 * noise((s - sr) / 5.5, 5);
      const deck = bodyAt(i, 2, t),
        deckR = bodyAt(i, 3, t);
      const gap = bodyAt(i, 1, t);
      const th = lead.th[k];
      for (let q = 0; q < sub; q++) {
        const tq = t + q * dt;
        if (k === 0 && q === 0) O.sq.prime(P);
        //
        while (sh < shocks.length && shocks[sh].t + lag <= tq) {
          const a = shocks[sh].a * U.bite * vg * (loco ? 1 : 0.55 * fade);
          sh++;
          if (loco) {
            //
            const m = a > 0 ? 1 : 0.7;
            O.kx.v += (a > 0 ? 1.0 : 0.68) * a * m;
            if (a > 0) {
              caught = tq;
              caughtA = a;
            }
            O.kp.v += 0.1 * a * m;
            O.kz.v -= (a > 0 ? 0.62 : 0.52) * Math.abs(a) * m;
            O.tr.v += 9 * Math.abs(a);
            O.roll.v += 0.045 * a;
            for (const e of mine) {
              const k = e.b.type === 'swing' ? 1.6 : e.b.type === 'load' ? 0.25 : 0.2;
              e.A.v -= k * a;
              e.B.v += 0.4 * k * a;
            }
          } else {
            O.kx.v += 0.3 * a;
            O.kp.v += 0.12 * a;
            O.kz.v -= 0.15 * Math.abs(a);
            O.tr.v += 6 * Math.abs(a);
            O.lx.v -= 0.2 * a;
            O.sx.v -= 1.0 * a;
            for (const e of mine) {
              e.A.v -= (e.b.type === 'swing' ? 1.0 : e.b.type === 'load' ? 0.25 : 0.2) * a;
              e.B.v += (e.b.type === 'swing' ? 0.4 : 0.1) * a;
            }
          }
          jolt = Math.min(1.5, jolt + Math.abs(a));
        }
        //
        const jf = Math.floor((s - sf + q * dt * v) / rail),
          jr = Math.floor((s - sr + rail / 2 + q * dt * v) / rail);
        if (O.jf !== undefined && on(s - sf)) {
          const amt = 0.045 * vgT * sp * (loco ? 0.4 : 1);
          if (jf !== O.jf) {
            O.heave.v -= amt;
            O.pitch.v -= (amt / half) * 0.6;
            O.roll.v += amt * 0.5;
            O.tr.v += 1.2 * sp;
            jolt = Math.min(1.5, jolt + 0.12 * sp);
            O.sz.v += 0.12;
          }
          if (jr !== O.jr) {
            O.heave.v -= amt;
            O.pitch.v += (amt / half) * 0.6;
            O.roll.v -= amt * 0.5;
            O.tr.v += 1.0 * sp;
            jolt = Math.min(1.5, jolt + 0.1 * sp);
          }
        }
        O.jf = jf;
        O.jr = jr;
        O.sq.step(P, dt);
        O.heave.step(C.heave * (irrF + irrR) * sp * vgT, dt);
        O.pitch.step(C.pitch * (irrF - irrR) * sp * vgT + (loco ? 0 : 0.006 * K * U.coupler * vg * fade), dt);
        O.roll.step(C.roll * irrL * 1.3 * sp * vgT + 0.012 * lat * vg, dt);
        O.sway.step(C.sway * irrL * sp * vgT, dt);
        O.yaw.step(C.yaw * irrY * sp * vgT, dt);
        O.surge.step(clamp(0.035 * K, -0.015, 0.015) * U.coupler * vg * (loco ? 1 : 0.5 * fade), dt);
        O.tr.step(0, dt);
        O.kx.step(0, dt);
        O.kp.step(0, dt);
        O.kz.step(0, dt);
        //
        const ax = accS[k],
          vR = O.roll.v,
          vP = O.pitch.v,
          wS = O.sx.w,
          lo = U.loose * vg;
        O.sx.step(-0.001 * v * v * vg, dt, (-0.5 * ax + 6 * vP + 0.35 * noise(tq * 2.3, i + 11) * sp) * lo * wS);
        O.sz.step(0, dt, (-8 * vR - 0.4 * lat + 0.4 * noise(tq * 1.9, i + 21) * sp) * lo * wS);
        //
        O.lx.step(clamp(-0.03 * ax, -0.02, 0.02) * lo, dt, 0.4 * noise(tq * 3, i + 31) * sp * lo);
        O.lr.step(0, dt, (-60 * vR + 0.5 * noise(tq * 2.7, i + 41) * sp) * lo);
        for (const e of mine) {
          const b = e.b,
            amp = (b.gain ?? 1) * vg * U.loose,
            w = e.A.w;
          if (b.type === 'swing') {
            e.A.step(0, dt, (-0.5 * ax + 0.5 * noise(tq * 2.1, e.slot) * sp) * w * amp);
            e.B.step(0, dt, (-8 * vR + 0.6 * noise(tq * 1.7, e.slot + 50) * sp) * w * amp);
          } else if (b.type === 'load') {
            e.A.step(-0.03 * ax * amp, dt, 0.4 * noise(tq * 3, e.slot + 9) * sp * amp);
            e.B.step(0, dt, (-60 * vR + 0.5 * noise(tq * 2.7, e.slot + 70) * sp) * amp);
          } else {
            const exc = (Math.abs(O.tr.v) * 0.3 + 0.5 * sp + 4 * Math.abs(O.heave.v)) * w * w * 0.005 * amp;
            e.A.step(0, dt, exc * (noise(tq * 13, e.slot + 3) * 2));
            e.B.step(0, dt, noise(tq * 9, e.slot + 90) * exc * 2);
          }
        }
        jolt *= Math.exp(-dt / 0.25);
      }
      if (loco) leadKick[k] = O.kx.x;
      //
      let surge = O.surge.x + O.kx.x + (i === 1 && V.look === 'tender' ? 0.6 * leadKick[k] : 0),
        heave = O.heave.x + O.kz.x,
        sway = O.sway.x,
        roll = O.roll.x,
        pitch = O.pitch.x + O.kp.x,
        yaw = O.yaw.x,
        trem = Math.abs(O.tr.x);
      if (loco) {
        const E = U.effort * vg,
          Nz = U.nosing * vg,
          Sh = U.shudder * vg * S;
        //
        pitch += 0.0028 * O.sq.x * E;
        heave -= 0.003 * O.sq.x * E;
        //
        const wade = clamp(1.6 - v / 10, 0.6, 1.3);
        roll += 0.0034 * P * E * wade * Math.sin(2 * th + 0.6);
        pitch += 0.0009 * P * E * Math.sin(2 * th - 0.4);
        surge += 0.005 * P * E * Math.sin(2 * th + 1.2);
        heave += 0.0022 * P * E * Math.sin(2 * th + 2.0);
        //
        const nz = (0.45 + 0.55 * P) * Nz * (1 + 1.3 * S * U.shudder);
        yaw += 0.0013 * nz * Math.cos(th + 0.785);
        sway += 0.0035 * nz * Math.cos(th + 1.6);
        roll += 0.0011 * nz * Math.sin(th);
        //
        if (Sh > 0.002) {
          //
          const c1 = Math.sin(th * 3 + 0.5),
            c2 = Math.sin(t * TAU * 7.3 + 1 + 0.8 * Math.sin(t * 5.1)),
            c3 = Math.sin(th * 2 + 2);
          heave += 0.0034 * Sh * (0.7 * c1 + 0.4 * c2);
          surge += 0.0022 * Sh * c2;
          pitch += 0.0006 * Sh * c2;
          roll += 0.0016 * Sh * c3;
          yaw += 0.0005 * Sh * c1;
          trem += Sh;
        }
        //
        const since = t - caught;
        if (since > 0 && since < 1) {
          const A = caughtA * Math.min(1, since / 0.04) * Math.exp(-since / 0.18);
          heave += 0.006 * A * Math.sin(since * TAU * 6.5);
          surge += 0.005 * A * Math.sin(since * TAU * 5.2 + 0.8);
          trem += A;
        }
        trem = Math.max(trem, 0.12 * P);
      } else {
        //
        surge += 0.003 * P * U.effort * vg * Math.exp(-i * 0.6) * Math.sin(2 * th + 1.2 - i * 0.9);
        roll += 0.0018 * P * U.effort * vg * Math.exp(-(i - 1) * 0.9) * Math.sin(2 * th + 0.6 - i * 1.3);
      }
      const cg = U.core,
        o = (k * nv + i) * NCH;
      const pre = t < 0 ? clamp(1 + t / 1.5, 0, 1) : 1;
      data[o] = bodyAt(i, 0, t);
      data[o + 1] = gap;
      data[o + 2] = deck * pre;
      data[o + 3] = deckR * pre;
      data[o + 4] = bodyAt(i, 4, t) * pre;
      const lim = (x, m) => m * Math.tanh(x / m);
      data[o + 5] = lim(surge, loco ? 0.07 : i === 1 ? 0.05 : 0.035);
      data[o + 6] = lim(heave + cg * pre * clamp(bodyAt(i, 5, t), -0.04, 0.04), 0.045);
      data[o + 7] = lim(sway + cg * pre * clamp(bodyAt(i, 6, t), -0.04, 0.04), 0.04);
      data[o + 8] = lim(roll + cg * pre * bodyAt(i, 8, t), 0.03);
      data[o + 9] = lim(pitch + cg * pre * bodyAt(i, 7, t), 0.012);
      data[o + 10] = lim(yaw + cg * pre * bodyAt(i, 9, t), loco ? 0.005 : 0.008);
      data[o + 11] = clamp(jolt + 0.5 * Math.abs(O.tr.x) + 0.6 * S + Math.abs(K) + 3 * Math.abs(O.heave.v), 0, 1.5);
      data[o + 12] = lim(O.sx.x, 0.35);
      data[o + 13] = lim(O.sz.x, 0.3);
      data[o + 14] = lim(O.lx.x, 0.025);
      data[o + 15] = lim(O.lr.x * 0.5, 0.012);
      data[o + 16] = clamp(trem, 0, 1.5) + 0.15 * sp * vg;
      data[o + 17] = P;
      for (const e of mine) {
        const b = e.b,
          m = b.max ?? (b.type === 'swing' ? 0.35 : b.type === 'load' ? 0.03 : 0.01);
        extra[k * nex + e.slot] = lim(e.A.x, m);
        extra[k * nex + e.slot + 1] = lim(
          b.type === 'load' ? e.B.x * 0.5 : e.B.x,
          b.type === 'load' ? (b.maxRoll ?? 0.012) : m,
        );
      }
    }
  }
  function on(s) {
    return !run.trestle || s < run.trestle[0] || s > run.trestle[1];
  }
  return { t0, hz: outHz, n: N, nv, data, extra, nex, eps: run.eps, tune: U };
}
