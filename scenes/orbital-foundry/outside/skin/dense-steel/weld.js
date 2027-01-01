//
//
import { Mesh, clamp, mix, ss, n1, rng } from './kit.js';

/*                                                                                                                        */
export const CROWN = 0.0012;

//
//
//
//
const ROBO = {
  pitch: 0.004,
  rip: 0.2,
  bend: 0.8,
  wander: 0.0004,
  jit: 0.12,
  uneven: 0.5,
  toe: 0.08,
  draw: 0.08,
  reach: 0.08,
  restart: 4,
  ex: 1,
  sc: 0.02,
  lump: 0.5,
};
export const KINDS = {
  ring: { ...ROBO, code: 0, w: 0.0105, h: 1.0 },
  joint: { ...ROBO, code: 1, w: 0.0135, h: 1.25, pitch: 0.0045, draw: 0.09, reach: 0.09, restart: 3 },
  seam: { ...ROBO, code: 2, w: 0.0095, h: 0.95, draw: 0.07, reach: 0.07 },
  gore: { ...ROBO, code: 3, w: 0.0095, h: 0.9, draw: 0.065, reach: 0.07 },
};

//
export const LIP = 0.35;
/*                                                                          */
export const lagOf = (e) => {
  const q = Math.min(1, Math.abs(e));
  return (1 - Math.sqrt(1 - q * q * 0.96)) / 0.8;
};
export const gainOf = (k) => 0.85 + 0.15 * Math.sin(k * 2.399) + 0.1 * Math.sin(k * 0.731 + 1.3);
/*                                                                                     */
export function ripple(ph) {
  const k = Math.floor(ph),
    t = ph - k;
  const f = t < LIP ? ss(0, LIP, t) : 1 - ((t - LIP) / (1 - LIP)) * (0.6 + (0.4 * (t - LIP)) / (1 - LIP));
  return (f - 0.45) * gainOf(k);
}
export const crownOf = (e, ex = 1) => Math.pow(Math.max(0, 1 - e * e), ex);

/*                                                                                                            */
export function bead(run, strength = 1) {
  const K = { ...(KINDS[run.kind] || KINDS.ring), ...(run.shape || {}) };
  const hw0 = (run.width ?? K.w) / 2,
    H = (run.crown ?? CROWN * K.h * (run.gain ?? 1)) * strength;
  const seed = run.seed | 0,
    R = rng(seed * 7919 + 13);
  const closed = !!run.closed,
    L = run.len;
  const nr = Math.max(1, Math.round(L / K.pitch)),
    pitch = closed ? L / nr : K.pitch;
  const dir = run.dir ?? (R() < 0.5 ? 1 : -1),
    off = Math.floor(R() * 200);
  const nz = (f, s) => {
    if (!closed) return (x) => n1(x * f, seed + s);
    const per = Math.max(1, Math.round(L * f));
    return (x) => n1((x / L) * per, seed + s, per);
  };
  const nA = nz(2.2, 1),
    nB = nz(11, 2),
    nC = nz(31, 3),
    nD = nz(5, 4),
    nE = nz(1.3, 5),
    nF = nz(17, 6),
    nG = nz(3.1, 7);
  const stops = run.restarts ? [...run.restarts] : [];
  if (!run.restarts) {
    let x = 0.1 + R() * K.restart;
    while (x < L - 0.08) {
      stops.push(x);
      x += K.restart * (0.5 + R());
    }
  }
  const sw = hw0 * 2,
    reach = run.reach ?? K.reach;
  const lagK = (K.bend * hw0) / pitch; //
  function state(s, o = {}) {
    const a = nA(s),
      b = nB(s),
      c = nC(s);
    o.c = K.wander * (a * 0.8 + b * 0.45);
    //
    const un = (K.uneven || 0) * clamp(1.3 * nG(s) + 0.6 * nD(s + 7.7), -1, 1);
    o.un = un;
    o.hw = hw0 * (1 + K.jit * (0.45 * b + 0.3 * c) + 0.3 * un);
    o.H = H * (1 + (0.1 + K.jit * 0.8) * (0.6 * b + 0.5 * nD(s) + (K.hand ? 0.7 * c : 0)) + un);
    o.lump = 0;
    o.pit = 0;
    for (let i = 0; i < stops.length; i++) {
      let d = s - stops[i];
      if (closed) d -= L * Math.round(d / L);
      d *= dir;
      if (d < -sw * 4 || d > sw * 5) continue;
      //
      const lump = ss(-sw * 0.7, 0, d) * (1 - ss(sw * 0.3, sw * 3.5, d));
      o.lump = lump * K.lump;
      o.hw *= 1 + 0.25 * o.lump;
      o.H *= 1 + 0.5 * o.lump;
      o.c += sw * 0.06 * o.lump;
      o.pit = Math.exp(-(((d + sw * 1.2) / (sw * 0.5)) ** 2)) * K.lump;
      o.H *= 1 - 0.3 * o.pit;
      o.hw *= 1 - 0.12 * o.pit;
    }
    o.draw = K.draw * strength * Math.max(0.25, 1 + 0.45 * nE(s) + 0.35 * nD(s + 3.1) + 0.5 * un);
    o.side = 0.35 * nA(s + 11.3);
    o.ph = (dir * s) / pitch + off + nF(s) * (0.1 + K.jit * 2.2) + (K.hand ? nB(s + 5.1) * 1.6 : 0);
    return o;
  }
  /*                                                                                                               */
  function drawSlope(d, o) {
    const t = clamp((Math.abs(d) - hw0) / (reach - hw0), 0, 1),
      k = (1 - t) * (1 - t * 0.6) * (1 - ss(0.7, 1, t));
    return Math.sign(d) * o.draw * k * (1 + o.side * Math.sign(d)) * ss(0, hw0, Math.abs(d));
  }
  const res0 = {};
  /*                                                                 */
  function evalAt(d, o, fine = 1, res = res0) {
    let e = (d - o.c) / o.hw,
      rp = 0,
      hw = o.hw;
    if (fine > 0) {
      rp = ripple(o.ph - lagK * lagOf(e)) * fine;
      hw = o.hw * (1 + K.sc * rp);
      e = (d - o.c) / hw;
    }
    const ae = Math.abs(e);
    const dr = drawSlope(d, o);
    let h = 0,
      cav = 1;
    if (ae < 1) {
      const u = 1 - e * e,
        w = 1 - e * e * e * e;
      h = o.H * (K.ex === 1 ? u : Math.pow(u, K.ex)) + rp * K.rip * o.H * w;
      if (o.pit > 0.01) h -= o.pit * 0.45 * H * Math.exp(-e * e * 6);
      cav = 1 - 0.2 * ss(0.6, 1, ae) - 0.18 * clamp(-rp * 2.4, 0, 1) * w - 0.2 * o.pit * u;
    }
    const td = (ae - 1) * hw,
      tw = 0.0006 + hw0 * 0.14;
    const tq = (td - tw * 0.7) / tw;
    if (tq > -3 && tq < 3) h -= Math.exp(-tq * tq) * K.toe * o.H;
    if (ae >= 1) cav = 1 - 0.3 * Math.exp(-((td / (tw * 1.8)) ** 2));
    res.h = h;
    res.top = h;
    res.base = dr;
    res.e = e;
    res.cav = cav;
    res.hw = hw;
    return res;
  }
  return {
    K,
    kind: run.kind,
    hw0,
    H,
    pitch,
    dir,
    reach,
    stops,
    state,
    evalAt,
    drawSlope,
    lagK,
    closed,
    L,
    seed,
    core: hw0 * (1.3 + 0.25 * K.lump) + K.wander * 1.3,
  };
}

const COLS = [-1.25, -0.9, -0.45, 0, 0.45, 0.9, 1.25];
const ROW = 0.05;

/*                                                                                 */
export const codeOf = (B) => 64 * B.K.code;

/* 
                                         
                                                                                                     
                                                  
                                                                                    
 */
export function strip(B, map, s0, s1, lvl = 0, o = {}) {
  const M = o.mesh || new Mesh(512),
    len = s1 - s0;
  if (len <= 1e-5) return M;
  const code = codeOf(B) + 32,
    lift = o.lift ?? 0.0003;
  const F = { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0], b: [0, 0, 0] },
    S = {};
  const tap = o.taper || [0, 0],
    e0 = o.e0 ?? s0,
    e1 = o.e1 ?? s1;
  const env = (s) => (tap[0] ? ss(0, tap[0], s - e0) : 1) * (tap[1] ? ss(0, tap[1], e1 - s) : 1);
  const core = B.hw0 * 1.25;
  //
  const R = o.narrow ? B.hw0 * 3.6 : B.reach;
  const [lo, hi] = (o.flank || [-R, R]).map((v) => clamp(v, -R, R));
  //
  const cols = [];
  const side = (lim, sg) => {
    const out = [];
    if (lim > core + 0.004) for (const t of o.narrow ? [1] : [1, 0.4]) out.push({ d: sg * mix(core, lim, t) });
    return out;
  };
  cols.push(...side(-lo, -1));
  for (const e of o.narrow ? [-1.25, -0.6, 0, 0.6, 1.25] : COLS) cols.push({ e });
  cols.push(...side(hi, 1).reverse());
  const nc = cols.length,
    nr = Math.max(1, Math.ceil(len / ROW - 1e-6)),
    base = M.n;
  const P3 = [0, 0, 0],
    N3 = [0, 0, 0];
  for (let i = 0; i <= nr; i++) {
    const s = s0 + (len * i) / nr;
    map(s, F);
    B.state(s, S);
    const k = env(s);
    for (let j = 0; j < nc; j++) {
      const c = cols[j],
        d = c.e !== undefined ? S.c + c.e * S.hw : c.d,
        e = (d - S.c) / S.hw;
      const inside = Math.abs(e) < 1;
      const z = lift + (inside ? S.H * (1 - e * e) * k : 0) + (o.over ? o.over(s, d) : 0);
      const g = inside ? ((-2 * e * S.H) / S.hw) * k : 0;
      for (let a = 0; a < 3; a++) {
        P3[a] = F.p[a] + F.b[a] * d + F.n[a] * z;
        N3[a] = F.n[a] - F.b[a] * g;
      }
      const l = 1 / Math.hypot(N3[0], N3[1], N3[2]);
      N3[0] *= l;
      N3[1] *= l;
      N3[2] *= l;
      M.vert(P3, N3, s, d, code + clamp(e, -30, 30), 1);
    }
  }
  for (let i = 0; i < nr; i++)
    for (let j = 0; j < nc - 1; j++) {
      const a = base + i * nc + j;
      M.quad(a, a + nc, a + nc + 1, a + 1);
    }
  return M;
}
