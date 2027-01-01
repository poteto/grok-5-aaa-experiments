const TAU = Math.PI * 2,
  G = 9.81;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lim = (x, m) => m * Math.tanh(x / m);
export const RAIL = 10.0584;
export const SPOTS = [
  [-176, 16, 0.016, 1],
  [-150, 14, 0.014, -1],
  [-128, 12, 0.013, 1],
  [-112, 10, 0.012, -1],
  [-101, 11, 0.015, 1],
  [-88, 9, 0.012, -1],
  [-74, 8, 0.01, 0],
  [-60, 7, 0.011, 1],
];
export function makeProfile(trestle, bents) {
  const t0 = trestle ? trestle[0] : 1e9,
    t1 = trestle ? trestle[1] : -1e9;
  const waves = [
    [27, 0.004, 0.3],
    [17.3, 0.004, 1.9],
    [11.1, 0.003, 4.1],
    [6.7, 0.0015, 2.2],
  ];
  const cross = [
    [23, 0.004, 1.1],
    [13.7, 0.004, 5.0],
    [8.3, 0.002, 0.7],
  ];
  const side = [
    [21, 0.004, 2.0],
    [12.3, 0.003, 0.4],
  ];
  const sum = (W, s) => {
    let v = 0;
    for (const [l, a, p] of W) v += a * Math.sin((TAU * s) / l + p);
    return v;
  };
  const joint = (s, ph, sd) => {
    const k = Math.round((s - ph) / RAIL),
      d = s - ph - k * RAIL;
    const depth = 0.003 + 0.005 * hash(k * 2 + sd);
    return depth * (0.26 - Math.exp(-(d * d) / 2.2));
  };
  const bay = bents && bents.length > 2 ? bents[1] - bents[0] : 4.25;
  return (s, out) => {
    const on = smooth(t0 - 3, t0 + 2, s) * (1 - smooth(t1 - 2, t1 + 3, s)),
      earth = 1 - 0.75 * on;
    let z = sum(waves, s) * earth,
      c = sum(cross, s) * earth,
      y = sum(side, s) * earth;
    let l = joint(s, 0, 0) * earth,
      r = joint(s, RAIL / 2, 1) * earth;
    for (const [c0, h, d, sd] of SPOTS) {
      const u = (s - c0) / h;
      if (u < -2 || u > 2) continue;
      const w = Math.exp(-u * u * 1.5) * d;
      const pump = 0.55 + 0.45 * Math.cos((TAU * (s - (sd > 0 ? RAIL / 2 : 0))) / RAIL);
      const e = w * (pump * 1.6 - (1.1 - pump) * 1.2) * 0.6 + w * 0.3;
      if (sd > 0) {
        r -= e;
        l += e * 0.7;
      } else if (sd < 0) {
        l -= e;
        r += e * 0.7;
      } else z -= w * 1.3;
      y += w * 0.3 * (sd || 1);
    }
    const a = (s - (t0 - 3)) / 2.5;
    z -= 0.014 * Math.exp(-a * a);
    if (on > 0) z -= on * 0.003 * (0.5 - 0.5 * Math.cos((TAU * (s - t0)) / bay));
    out[0] = z + c + l;
    out[1] = z - c + r;
    out[2] = y;
    return out;
  };
}
const STOCK = {
  loco: {
    sag: 0.05,
    roll: 1.05,
    z: 0.3,
    zr: 0.25,
    fr: 0.02,
    cg: 1.3,
    gain: 0.8,
    maxRoll: 0.014,
    maxHeave: 0.035,
    maxPitch: 0.008,
  },
  tender: {
    sag: 0.06,
    roll: 0.66,
    z: 0.25,
    zr: 0.13,
    fr: 0.02,
    cg: 1.2,
    gain: 1.3,
    maxRoll: 0.024,
    maxHeave: 0.035,
    maxPitch: 0.008,
  },
  box: {
    sag: 0.07,
    roll: 0.62,
    z: 0.22,
    zr: 0.12,
    fr: 0.015,
    cg: 1.5,
    gain: 1.25,
    maxRoll: 0.034,
    maxHeave: 0.04,
    maxPitch: 0.008,
  },
  flat: {
    sag: 0.07,
    roll: 0.72,
    z: 0.24,
    zr: 0.12,
    fr: 0.015,
    cg: 1.2,
    gain: 1.1,
    maxRoll: 0.03,
    maxHeave: 0.04,
    maxPitch: 0.008,
  },
  canvas: {
    sag: 0.07,
    roll: 0.72,
    z: 0.24,
    zr: 0.12,
    fr: 0.015,
    cg: 1.2,
    gain: 1.1,
    maxRoll: 0.03,
    maxHeave: 0.04,
    maxPitch: 0.008,
  },
  caboose: {
    sag: 0.09,
    roll: 0.7,
    z: 0.2,
    zr: 0.1,
    fr: 0.015,
    cg: 1.4,
    gain: 1.2,
    maxRoll: 0.04,
    maxHeave: 0.045,
    maxPitch: 0.01,
  },
};
STOCK.boxcar = STOCK.box;
class Mode {
  constructor(f, z, fr = 0) {
    this.w = TAU * f;
    this.k = this.w * this.w;
    this.c = 2 * z * this.w;
    this.fr = fr;
    this.x = 0;
    this.v = 0;
    this.a = 0;
  }
  step(g, gv, f, dt) {
    const rv = this.v - gv;
    this.a = -this.k * (this.x - g) - this.c * rv - this.fr * Math.tanh(rv / 0.02) + f;
    this.v += this.a * dt;
    this.x += this.v * dt;
    return this.x;
  }
}
class Pend {
  constructor(L, z = 0.06) {
    this.L = L;
    this.w = Math.sqrt(G / L);
    this.c = 2 * z * this.w;
    this.x = 0;
    this.v = 0;
  }
  step(a, dt, rest = 0, push = 0) {
    const th = this.x - rest;
    this.v += (-(G / this.L) * Math.sin(th) - (a / this.L) * Math.cos(th) - this.c * this.v + push) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}
export const DRAFT = { slack: 0.03, bar: 0.004, k: 4e6, unload: 0.3, stop: 0.07, check: 0.22 };
function bakeChain(run, masses, track, U) {
  const { t0, nv, lead, hz } = run,
    N = run.n,
    sub = 10,
    dt = 1 / hz / sub;
  const off = new Float32Array(N * nv),
    acc = new Float32Array(N * nv),
    force = new Float32Array(N * nv);
  const M = masses,
    x = new Float64Array(nv),
    v = new Float64Array(nv),
    F = new Float64Array(nv),
    C = new Float64Array(nv),
    R = new Float64Array(nv);
  const nom = [0];
  for (let i = 1; i < nv; i++) nom.push(nom[i - 1] - run.list[i - 1].length);
  const T = new Float64Array(10),
    total = M.reduce((a, b) => a + b, 0);
  const resist = (s, sp) => {
    for (let i = 0; i < nv; i++) {
      track.at(s + nom[i] - 6, T);
      const m = M[i] / 1000,
        kmh = sp * 3.6;
      R[i] =
        M[i] * G * T[4] +
        (i ? 1 : 3.2) * m * (2.943 + 89.2 / (m / 4) + 0.0306 * kmh + (0.122 * kmh * kmh) / m) +
        6116 * m * Math.abs(T[9]);
    }
  };
  const te = new Float64Array(N);
  {
    let p = lead.te[0];
    for (let k = 0; k < N; k++) {
      p += (lead.te[k] - p) * (1 - Math.exp(-1 / hz / 0.15));
      te[k] = p;
    }
  }
  const slack = (i) => (i === 1 ? DRAFT.bar : DRAFT.slack);
  const gear = (e, ev, i) => {
    const h = slack(i) / 2,
      d = Math.abs(e) - h;
    if (d <= 0) return 0;
    const sg = Math.sign(e),
      k = i === 1 ? DRAFT.k * 3 : DRAFT.k;
    let load = k * d * (1 + (d / DRAFT.stop) ** 2 * 2);
    const w = clamp(0.5 + (sg * ev) / 0.04, 0, 1);
    return sg * load * (DRAFT.unload + (1 - DRAFT.unload) * w) + 0.2 * Math.sqrt(k * M[i]) * ev;
  };
  resist(lead.s[0], lead.v[0]);
  {
    let behind = 0;
    for (let i = nv - 1; i > 0; i--) {
      behind += R[i];
      const k = i === 1 ? DRAFT.k * 3 : DRAFT.k;
      C[i] = slack(i) / 2 + behind / k / 0.65;
    }
    for (let i = 1; i < nv; i++) x[i] = x[i - 1] - C[i];
  }
  for (let i = 0; i < nv; i++) v[i] = lead.v[0];
  const rest = Float64Array.from(x),
    events = [],
    state = new Int8Array(nv).fill(1);
  for (let k = 0; k < N; k++) {
    const t = t0 + k / hz;
    if (k % 15 === 0) resist(lead.s[k], lead.v[k]);
    let chk = 0;
    for (const e of run.eps)
      chk = Math.max(chk, smooth(e.t0 + 0.1, e.t0 + 0.5, t) * (1 - smooth(e.t1 - 0.3, e.t1 + 0.1, t)));
    const hold = total * (1.5 * (lead.v[k] - v[0]) + 1.0 * (lead.s[k] - lead.s[0] - x[0]));
    const drive =
      te[k] * (1 + 0.16 * Math.sin(4 * lead.th[k])) * (1 - chk) -
      chk * DRAFT.check * M[0] * (U.coupler ?? 1) +
      hold * (1 - chk);
    let a0 = 0;
    for (let q = 0; q < sub; q++) {
      for (let i = 0; i < nv; i++) F[i] = -R[i];
      F[0] += drive;
      for (let i = 1; i < nv; i++) {
        const e = x[i - 1] - x[i],
          f = gear(e, v[i - 1] - v[i], i);
        C[i] = f;
        F[i] += f;
        F[i - 1] -= f;
      }
      for (let i = 0; i < nv; i++) {
        v[i] += (F[i] / M[i]) * dt;
        x[i] += v[i] * dt;
      }
      a0 += F[0] / M[0];
      for (let i = 1; i < nv; i++) acc[k * nv + i] += F[i] / M[i] / sub;
    }
    acc[k * nv] = a0 / sub;
    for (let i = 1; i < nv; i++) {
      off[k * nv + i] = x[i] - x[0] - rest[i];
      force[k * nv + i] = C[i];
      const st = C[i] > 15e3 ? 1 : C[i] < -15e3 ? -1 : state[i];
      if (st !== state[i]) {
        events.push({ t, i, kind: st < 0 ? 'run-in' : 'run-out' });
        state[i] = st;
      }
    }
  }
  const mean = Float64Array.from({ length: nv }, (_, i) => off[i]),
    al = 1 - Math.exp(-1 / hz / 6);
  for (let k = 0; k < N; k++)
    for (let i = 1; i < nv; i++) {
      const j = k * nv + i;
      mean[i] += (off[j] - mean[i]) * al;
      off[j] -= mean[i];
    }
  return { off, acc, force, events };
}
export function bakeRide(run, lay, track, U, NCH) {
  const { t0, t1, nv, lead, hz } = run,
    N = run.n,
    sub = 2,
    dt = 1 / hz / sub;
  const data = new Float32Array(N * nv * NCH),
    L0 = lay.vehicles;
  const bodyAt = (i, c, t) => {
    const x = clamp(t, 0, t1) * run.chz,
      k = Math.min(run.cn - 2, Math.floor(x)),
      u = x - k,
      o = (k * nv + i) * run.CC + c,
      o2 = o + nv * run.CC;
    return run.body[o] + (run.body[o2] - run.body[o]) * u;
  };
  const masses = Array.from({ length: nv }, (_, i) => run.list?.[i]?.mass || (i ? 50000 : 120000));
  const chain = run.list
    ? bakeChain(run, masses, track, U)
    : { off: new Float32Array(N * nv), acc: new Float32Array(N * nv), force: new Float32Array(N * nv), events: [] };
  const prof = makeProfile(run.trestle, run.bents),
    P = [0, 0, 0],
    T = new Float64Array(10);
  const pull = new Float64Array(N),
    slipE = new Float64Array(N),
    accS = new Float64Array(N);
  {
    let p = lead.te[0] / run.teMax,
      se = 0,
      ac = lead.a[0];
    for (let k = 0; k < N; k++) {
      p += (lead.te[k] / run.teMax - p) * (1 - Math.exp(-1 / hz / 0.12));
      const w = clamp(lead.slip[k] / 3.5, 0, 1.6);
      se += (w - se) * (1 - Math.exp(-1 / hz / 0.1));
      ac += (clamp(lead.a[k], -2, 2) - ac) * (1 - Math.exp(-1 / hz / 0.15));
      pull[k] = p;
      slipE[k] = se;
      accS[k] = ac;
    }
  }
  const ex = [];
  let nex = 0;
  for (let i = 0; i < nv; i++)
    for (const b of L0[i]?.bones || [])
      if (b.kind === 'extra') {
        b.slot = nex;
        nex += 2;
        ex.push({ i, b });
      }
  const extra = new Float32Array(N * Math.max(1, nex));
  const g = U.gain,
    stats = [];
  const axles = new Float32Array(N * 4);
  for (let i = 0; i < nv; i++) {
    const V = L0[i]?.v;
    if (!V) continue;
    const loco = V.type === 'loco' && i === 0;
    const S = { ...(STOCK[loco ? 'loco' : V.look] || STOCK.box), ...(V.ride || {}) };
    const jit = 0.95 + 0.1 * hash(i + 3),
      vg = g * (V.gain ?? 1),
      tg = vg * U.track * S.gain;
    const [sf, sr] = V.supports,
      half = Math.max(1, (sr - sf) / 2),
      mid = (sf + sr) / 2;
    const fz = (Math.sqrt(G / S.sag) / TAU) * jit,
      rp = Math.max(2, V.length / 3.4);
    const heave = new Mode(fz, S.z, S.fr * G),
      pitch = new Mode(fz * clamp(half / rp, 0.75, 1.3) * 0.85, S.z, (S.fr * G) / rp);
    const roll = new Mode(S.roll * jit, S.zr, 0.004),
      sway = new Mode(1.1 * jit, 0.25),
      yaw = new Mode(1.0 * jit, 0.3);
    const surge = new Mode(1.6, 0.5);
    stats.push({
      i,
      look: V.look,
      mass: masses[i],
      fz,
      fp: pitch.w / TAU,
      fr: roll.w / TAU,
      z: S.z,
      zr: S.zr,
      gain: tg,
    });
    const sup = loco ? V.drivers : V.trucks.flatMap((t) => t.axles.map((d) => t.station - d));
    const nS = sup.length;
    const sx = new Pend(0.6, 0.12),
      sz = new Pend(0.7, 0.12),
      lx = new Mode(1.8, 0.3),
      lr = new Mode(2.2, 0.25);
    const mine = ex
      .filter((e) => e.i === i)
      .map((e) => {
        const b = e.b,
          o = { b };
        if (b.drive === 'links' || b.links) {
          o.K = new Links(b.links || b.len);
          o.u = [0, 0];
          o.w = [0, 0];
        } else if (b.type === 'swing' || b.drive === 'pend' || b.drive === 'span') {
          const L = b.len ?? G / (TAU * (b.freq || 1)) ** 2;
          o.A = new Pend(L, b.zeta ?? 0.07);
          o.B = new Pend(L * 1.04, b.zeta ?? 0.07);
        } else if (b.type === 'load') {
          o.A = new Mode(b.freq, b.damping);
          o.B = new Mode(b.freq, b.damping);
        } else if (b.drive === 'bell' || b.drive === 'cord') {
          o.A = new Pend(b.len ?? 0.24, 0.03);
        } else if (b.drive === 'clapper') {
          o.A = new Pend(b.len, 0.02);
        } else if (b.drive === 'brake' || b.drive === 'pull') {
          o.A = new Mode(2.2, 0.3);
          o.B = new Pend(0.7, 0.15);
        } else if (b.type !== 'mech') {
          o.A = new Mode(b.freq, b.damping);
          o.B = new Mode(b.freq, b.damping);
        }
        return o;
      });
    const bell = mine.find((e) => e.b.drive === 'bell');
    for (const e of mine) if (e.b.drive === 'links2') e.up = mine.find((m) => m.b.name === e.b.of);
    let pz = 0,
      pp = 0,
      pr = 0,
      py = 0,
      pw = 0,
      jolt = 0,
      first = true;
    const lo = U.loose * vg * (U.swing ?? 2.2);
    for (let k = 0; k < N; k++) {
      const t = t0 + k / hz,
        v = lead.v[k],
        cOff = chain.off[k * nv + i] * U.coupler * Math.min(1, vg);
      const s = lead.s[k] + bodyAt(i, 0, t) + cOff;
      let z = 0,
        m = 0,
        r = 0,
        y = 0,
        w = 0,
        mm = 0;
      for (let j = 0; j < nS; j++) {
        prof(s - sup[j], P);
        const zj = (P[0] + P[1]) / 2,
          d = mid - sup[j];
        z += zj;
        m += zj * d;
        mm += d * d;
        r += (P[1] - P[0]) / 1.5;
        y += P[2];
        w += -P[2] * d;
        if (loco && j < 4) axles[k * 4 + j] = zj;
      }
      z /= nS;
      m /= mm || 1;
      r /= nS;
      y /= nS;
      w /= mm || 1;
      z *= tg;
      m *= tg;
      r *= tg * (U.rollGain ?? 0.62);
      y *= tg;
      w *= tg;
      if (first) {
        heave.x = pz = z;
        pitch.x = pp = m;
        roll.x = pr = r;
        sway.x = py = y;
        yaw.x = pw = w;
        first = false;
      }
      track.at(s - mid, T);
      const lat = v * v * T[9] - G * T[7];
      const th = lead.th[k],
        Pl = pull[k],
        ca = chain.acc[k * nv + i];
      const ax = loco ? accS[k] : lim(ca, 3) * U.coupler;
      let fzA = 0,
        fpA = 0,
        frA = ((-0.25 * lat * S.cg * roll.k) / G) * vg,
        fsA = 0;
      if (loco) {
        const E = U.effort * vg;
        const thr = (a) => {
          const sn = Math.sin(a);
          return Math.abs(sn) * (0.35 + 0.65 * smooth(-0.2, 0.6, Math.cos(a) * Math.sign(sn || 1) + 0.3));
        };
        const tr = thr(th),
          tl = thr(th - Math.PI / 2),
          F = 1.2 * Pl * E;
        frA += F * (tr - tl) * 0.9;
        fzA += F * (tr + tl - 1.1) * 0.35;
        fpA += F * (tr + tl - 1.1) * 0.05;
        fpA += 0.003 * Pl * E * pitch.k;
        fzA -= 0.005 * Pl * E * heave.k;
        for (const e of run.eps) {
          const a = clamp(e.peak / 4.5, 0.4, 1.3) * U.bite * vg,
            d0 = t - e.t0,
            d1 = t - e.t1;
          if (d0 > 0 && d0 < 0.25) {
            const q = Math.sin((Math.PI * d0) / 0.25) * a;
            fpA -= 0.35 * q;
            fsA -= 3 * q;
            frA += 0.8 * q;
          }
          if (d1 > -0.05 && d1 < 0.25) {
            const q = Math.sin((Math.PI * (d1 + 0.05)) / 0.3) * a;
            fpA += 0.6 * q;
            fzA -= 3.2 * q;
            fsA += 6 * q;
            frA -= 1.0 * q;
          }
        }
        fsA += 0.5 * Pl * E * Math.sin(2 * th + 1.2);
      } else {
        fpA += ((ax * 0.9) / (rp * rp)) * 4 * vg;
      }
      const h = 1 / hz;
      for (let q = 0; q < sub; q++) {
        const u = (q + 1) / sub;
        heave.step(pz + (z - pz) * u, (z - pz) / h, fzA, dt);
        pitch.step(pp + (m - pp) * u, (m - pp) / h, fpA, dt);
        roll.step(pr + (r - pr) * u, (r - pr) / h, frA, dt);
        sway.step(py + (y - py) * u, (y - py) / h, 0, dt);
        yaw.step(pw + (w - pw) * u, (w - pw) / h, 0, dt);
        surge.step(0, 0, fsA, dt);
        const aX = ax + surge.a - pitch.a * 1.0,
          aZ = sway.a - roll.a * 1.2 - lat * 0.3;
        const drag = -0.0012 * v * v * vg;
        sx.step(aX * lo * 0.3, dt, drag);
        sz.step(aZ * lo * 0.3, dt, -roll.x);
        lx.step(clamp(-0.01 * ax, -0.02, 0.02) * vg, 0, 0, dt);
        lr.step(0, 0, roll.a * 0.08 * vg, dt);
        for (const e of mine) {
          const b = e.b;
          if (e.K) {
            const at = b.at || b.pivot,
              hgt = at[1] - V.springHeight,
              amp = lo * (b.gain ?? 1);
            const bx = ax + surge.a - pitch.a * hgt + yaw.a * at[2],
              bz = sway.a - roll.a * hgt - yaw.a * (at[0] + mid) - lat * 0.3;
            e.K.step(
              bx * amp + 0.015 * v * v * Math.min(1, vg) + G * pitch.x,
              clamp(heave.a, -4, 4) * 0.5,
              bz * amp + G * roll.x,
              dt,
            );
          } else if (e.A instanceof Pend && e.B) {
            const at = b.at || b.pivot,
              hgt = at[1] - V.springHeight,
              amp = lo * (b.gain ?? 1);
            const bx = ax + surge.a - pitch.a * hgt + yaw.a * at[2],
              bz = sway.a - roll.a * hgt - yaw.a * (at[0] + mid) - lat * 0.3;
            const dr = -(b.drag ?? 0.0015) * v * v * Math.min(1, vg);
            e.A.step(bx * amp, dt, -pitch.x + dr);
            e.B.step(bz * amp, dt, -roll.x);
          } else if (b.type === 'load') {
            e.A.step(clamp(-0.012 * ax, -0.03, 0.03) * vg, 0, 0, dt);
            e.B.step(0, 0, roll.a * 0.1 * vg, dt);
          } else if (b.drive === 'bell') {
            const on = bellOn(t, run) * Math.min(1, vg),
              A = e.A,
              en = A.x * A.x + (A.v / A.w) ** 2;
            if (on > 0 && en < 1e-4) A.v += 0.3;
            A.step(aX, dt, 0, on * 4 * (1 - en / 0.3) * A.v);
          } else if (b.drive === 'clapper' && bell) {
            const A = e.A;
            A.step(aX * 2, dt);
            const d = A.x - bell.A.x,
              gapA = 0.32;
            if (Math.abs(d) > gapA) {
              A.x = bell.A.x + Math.sign(d) * gapA;
              const rv = A.v - bell.A.v;
              if (rv * d > 0) A.v = bell.A.v - 0.3 * rv;
            }
          } else if (b.drive === 'brake' || b.drive === 'pull') {
            let on = 0;
            for (const ep of run.eps)
              on = Math.max(on, smooth(ep.t0 + 0.1, ep.t0 + 0.3, t) * (1 - smooth(ep.t1 - 0.3, ep.t1, t)));
            e.A.step(on * Math.min(1, vg), 0, 0, dt);
            e.B.step(aX * lo, dt);
          }
        }
      }
      pz = z;
      pp = m;
      pr = r;
      py = y;
      pw = w;
      const kick = Math.max(0, Math.abs(heave.a) - 0.5) * 0.2 + Math.max(0, Math.abs(ax) - 0.6) * 0.25;
      jolt = Math.max(jolt * Math.exp(-h / 0.3), Math.min(1.5, kick));
      const o = (k * nv + i) * NCH,
        pre = t < 0 ? clamp(1 + t / 1.5, 0, 1) : 1,
        cg = U.core * pre;
      let nz = 0,
        ny = 0;
      if (loco) {
        const q = (0.45 + 0.55 * Pl) * U.nosing * vg * (1 + slipE[k]);
        ny = 0.0012 * q * Math.cos(th + 0.785);
        nz = 0.003 * q * Math.cos(th + 1.6);
      }
      data[o] = bodyAt(i, 0, t) + lim(cOff, 0.25);
      data[o + 1] = bodyAt(i, 1, t) - (i ? chain.off[k * nv + i] - chain.off[k * nv + i - 1] : 0);
      data[o + 2] = bodyAt(i, 2, t) * pre;
      data[o + 3] = bodyAt(i, 3, t) * pre;
      data[o + 4] = bodyAt(i, 4, t) * pre;
      data[o + 5] = lim(surge.x, 0.07);
      data[o + 6] = lim(heave.x + cg * clamp(bodyAt(i, 5, t), -0.03, 0.03), S.maxHeave);
      data[o + 7] = lim(sway.x + nz + cg * clamp(bodyAt(i, 6, t), -0.03, 0.03), 0.04);
      data[o + 8] = lim(roll.x + cg * bodyAt(i, 8, t), S.maxRoll);
      data[o + 9] = lim(pitch.x + cg * bodyAt(i, 7, t), S.maxPitch);
      data[o + 10] = lim(yaw.x + ny + cg * bodyAt(i, 9, t), loco ? 0.005 : 0.008);
      data[o + 11] = clamp(jolt + (loco ? 0.6 * slipE[k] : 0), 0, 1.5) * Math.min(1, vg);
      data[o + 12] = lim(sx.x, 0.35);
      data[o + 13] = lim(sz.x, 0.3);
      data[o + 14] = lim(lx.x, 0.025);
      data[o + 15] = lim(lr.x, 0.012);
      data[o + 16] = (0.15 * clamp(v / 6, 0.3, 1.4) + (loco ? slipE[k] + 0.12 * Pl : 0) + 0.1 * jolt) * vg;
      data[o + 17] = Pl;
      for (const e of mine) {
        if (e.K || e.up) {
          const K = (e.K ? e : e.up).K,
            h = K.n >> 1,
            mx = e.b.max ?? 0.4,
            j = k * nex + e.b.slot;
          const r = e.b.links ? K.ang(0, K.n, e.u) : e.K ? K.ang(0, h, e.u) : K.ang(h, K.n, e.up.w);
          extra[j] = lim(r[0], mx);
          extra[j + 1] = lim(r[1], mx);
        }
        if (!e.A) continue;
        const b = e.b,
          j = k * nex + b.slot;
        if (b.drive === 'bell' || b.drive === 'clapper') extra[j] = e.A.x;
        else if (b.drive === 'cord') extra[j] = bell ? bell.A.x : 0;
        else if (b.drive === 'brake' || b.drive === 'pull') {
          extra[j] = e.A.x;
          extra[j + 1] = lim(e.B.x, 0.08);
        } else if (b.type === 'load') {
          extra[j] = lim(e.A.x, b.max ?? 0.03);
          extra[j + 1] = lim(e.B.x, b.maxRoll ?? 0.012);
        } else if (e.B instanceof Pend) {
          const mx = b.max ?? 0.35;
          extra[j] = lim(e.A.x, mx);
          extra[j + 1] = lim(e.B.x, b.maxZ ?? mx);
        }
      }
    }
  }
  return { t0, hz, n: N, nv, data, extra, nex, eps: run.eps, tune: U, chain, stats, axles, masses };
}
export function bellOn(t, run) {
  const w = (a, b) => smooth(a, a + 0.4, t) * (1 - smooth(b - 0.4, b, t));
  return Math.max(w(3.2, 11.5), w(15.5, 21.5));
}
export class Links {
  constructor(L, n = 8) {
    this.n = n;
    this.l = L / n;
    this.p = new Float64Array((n + 1) * 3);
    this.v = new Float64Array((n + 1) * 3);
    this.d = new Float64Array((n + 1) * 3);
    this.q = new Float64Array((n + 1) * 3);
    for (let i = 0; i <= n; i++) this.p[i * 3 + 1] = -i * this.l;
  }
  step(ax, ay, az, dt, drag = 0.6) {
    const { n, l, p, v, d, q } = this;
    for (let i = 3; i < p.length; i += 3) {
      v[i] -= ax * dt;
      v[i + 1] -= (G + ay) * dt;
      v[i + 2] -= az * dt;
      for (let c = 0; c < 3; c++) {
        v[i + c] *= 1 - drag * dt;
        q[i + c] = p[i + c] + v[i + c] * dt;
      }
    }
    for (let i = 3; i < p.length; i += 3) {
      const x = q[i] - q[i - 3],
        y = q[i + 1] - q[i - 2],
        z = q[i + 2] - q[i - 1],
        k = l / (Math.hypot(x, y, z) || 1);
      d[i] = q[i - 3] + x * k - q[i];
      d[i + 1] = q[i - 2] + y * k - q[i + 1];
      d[i + 2] = q[i - 1] + z * k - q[i + 2];
      for (let c = 0; c < 3; c++) q[i + c] += d[i + c];
    }
    for (let i = 3; i < p.length; i++) {
      v[i] = (q[i] - p[i]) / dt - (i + 3 < p.length ? (0.9 * d[i + 3]) / dt : 0);
      p[i] = q[i];
    }
  }
  ang(a, b, out) {
    const p = this.p,
      y = p[a * 3 + 1] - p[b * 3 + 1];
    out[0] = Math.atan2(p[b * 3] - p[a * 3], y);
    out[1] = Math.atan2(p[b * 3 + 2] - p[a * 3 + 2], y);
    return out;
  }
}
