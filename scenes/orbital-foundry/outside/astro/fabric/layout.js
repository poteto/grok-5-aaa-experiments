import { sewn } from './x13fabric-plan.js';
export const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ramp = (x, w) => {
  const t = clamp(x / w);
  return t * t * (3 - 2 * t);
};
const bell = (x) => Math.exp(-x * x);
const wrap = (x, C) => x - C * Math.round(x / C);
const F = (v) => (+v).toFixed(5);
/*                                                                           */
export const FRAME = { arm: [-0.1, 0.6, 0.3], leg: [-0.12, 1.0, 0.43], brief: [-0.04, 0.4, 0], torso: [0.11, 0.48, 0] };
export const LAYERS = ['folds', 'seams', 'tapes', 'bend'];
export const LIMIT = 0.008;
// ------------------------------------------------------------------ profiles

export const STEP = 0.003;
const BANDW = 0.003;

function puff(dl, P, e) {
  return 0.45 * ramp(dl - BANDW, Math.max(e * 1.5, 0.005)) + 0.55 * Math.sqrt(ramp(dl - BANDW, P * 0.5 - BANDW));
}

const full = (f, u) => 1 - f.lean * Math.cos(u * f.kc + f.pc);

const own = (f, u, n) => 0.86 + 0.14 * Math.sin(n * 2.4 + f.p2) + 0.14 * Math.sin(2 * u * f.kc + n * 1.7 + f.p1);
function profile(f, d, e) {
  const W = f.width,
    H = f.height;
  switch (f.kind) {
    case 'seam': {
      const up = ramp(d + e * 0.5, e),
        dn = ramp(d - W * 0.85, Math.max(W * 0.6, e * 1.5));
      const q = clamp(d / W) * 2 - 1;
      return H * (up - dn) * (1 - 0.3 * q * q) - 0.4 * H * bell((d + e * 0.8) / (e * 0.9));
    }
    case 'hem': {
      const up = ramp(d + e * 0.5, e * 1.2),
        dn = ramp(d - W * 0.35, W * 0.9);
      return H * (up - dn) - 0.3 * H * bell((d + e) / (e * 1.2));
    }
    case 'tape':
    case 'velcro': {
      return H * ramp(W * 0.5 - Math.abs(d) + e * 0.5, e);
    }
    case 'patch':
      return H * ramp(d + e * 0.5, e);
  }
  return 0;
}
/*                                      */
function stiffOf(f, d) {
  const W = f.width;
  switch (f.kind) {
    case 'seam':
    case 'hem':
      return f.hold * sstep(-0.01, 0.002, d) * (1 - sstep(W, W + 0.012, d));
    case 'tape':
    case 'velcro':
      return f.hold * (1 - sstep(W * 0.5, W * 0.5 + 0.01, Math.abs(d)));
    case 'patch':
      return f.hold * sstep(-f.soft, 0.002, d);
  }
  return 0;
}
const reach = (f) =>
  f.kind === 'tape' || f.kind === 'velcro'
    ? [-f.width / 2 - 0.03, f.width / 2 + 0.03]
    : f.kind === 'patch'
      ? [-Math.max(f.soft, 0.02), 1]
      : [-0.035, f.width * 1.8 + 0.03];

const wav = (f, t) => (f.wa ? f.wa * (Math.sin(t * f.k1 + f.p1) + 0.45 * Math.sin(t * f.k2 + f.p2)) : 0);

const firm = (f, t) => (f.vary ? 1 - f.vary * (0.5 + 0.5 * Math.sin(t * f.k3 + f.p1 * 1.7)) : 1);
const lineAt = (f, v) => {
  const s = v - f.v0;
  return f.at + f.sl * s + f.cu * s * s + wav(f, v);
};
const lineSlope = (f, v) => f.sl + 2 * f.cu * (v - f.v0);
const span = (f, v) => sstep(f.v0 - f.fade, f.v0 + f.fade, v) * (1 - sstep(f.v1 - f.fade, f.v1 + f.fade, v));
function boxD(f, u, v, C) {
  const qx = wrap(u - f.cu, C) * f.su,
    qy = v - f.cv;
  const ex = Math.abs(qx) - f.hx + f.r,
    ey = Math.abs(qy) - f.hy + f.r;
  return -(Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) + Math.min(Math.max(ex, ey), 0) - f.r);
}
/*                                                            */
function evalF(f, u, v, C, e, out) {
  out.h = 0;
  out.s = 0;
  if (f.kind === 'patch' && f.name === 'patch') return;
  if (v < f.lo || v > f.hi) return;
  if (f.shape === 'bands') {
    const vv = v + wav(f, u);
    const inside = sstep(f.v0 - 0.01, f.v0 + 0.005, vv) * (1 - sstep(f.v1 - 0.005, f.v1 + 0.01, vv));
    if (inside <= 0) return;
    const q = (vv - f.v0) / f.pitch,
      ph = q - Math.floor(q),
      dl = Math.min(ph, 1 - ph) * f.pitch;
    const m = inside * sstep(0, 1, (Math.abs(wrap((u - f.gap) * 2, C)) * 0.5 - f.gapW) / 0.008);
    const sw = puff(dl, f.pitch, e);
    out.h = f.height * sw * m * firm(f, u) * full(f, u) * own(f, u, Math.floor(q));
    out.s = f.hold * m * (1 - sstep(BANDW, BANDW + 0.006, dl));
    return;
  }
  let d,
    t,
    m = 1;
  if (f.shape === 'ring') {
    d = (v - f.at - wav(f, u)) * f.dir;
    t = u;
  } else if (f.shape === 'line') {
    const sl = lineSlope(f, v);
    d = (wrap(u - lineAt(f, v), C) * f.dir) / Math.sqrt(1 + sl * sl);
    if (d < f.r0 || d > f.r1) return;
    t = v;
    m = span(f, v);
  } else if (f.shape === 'arc') {
    const qx = wrap(u - f.cu, C),
      qy = v - f.cv;
    d = (Math.sqrt(qx * qx + qy * qy) - f.rad) * f.dir;
    if (d < f.r0 || d > f.r1) return;
    t = Math.atan2(qy, qx) * f.rad;
    m = 1 - sstep(f.top - 0.01, f.top + 0.005, v);
  } else {
    d = boxD(f, u, v, C);
    t = 0;
  }
  if (d < f.r0 || d > f.r1) return;
  out.h = profile(f, d, e) * m * (f.shape === 'box' ? 1 : firm(f, t));
  out.s = stiffOf(f, d) * m;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const DEF = {
  seam: { layer: 'seams', width: 0.016, height: 0.0026, hold: 0.7 },
  hem: { layer: 'seams', width: 0.025, height: 0.004, hold: 0.7 },
  band: { layer: 'seams', width: 0.03, height: 0.0038, hold: 0.8, lean: 0.2 },
  tape: { layer: 'tapes', width: 0.02, height: 0.0008, hold: 1 },
  velcro: { layer: 'tapes', width: 0.025, height: 0.0025, hold: 0.85 },
  patch: { layer: 'tapes', width: 0.1, height: 0.001, hold: 1, soft: 0.014 },
};
/* 
                                                                                                                    
 */
export function layout(L, P) {
  const { role, side, who, C } = P,
    R = C / TAU,
    sg = side ? -1 : 1,
    cage = P.cage || {};
  const r = rng(role.length * 7919 + side * 131 + who * 977 + 17);
  const U = (a) => ((((a / TAU) % 1) + 1) % 1) * C;
  const feats = [];
  const add = (kind, shape, o) => {
    const f = { kind, shape, ...DEF[kind], dir: 1, wa: 0.004, vary: 0.3, fade: 0.012, sl: 0, cu: 0, ...o };
    f.p1 = r() * TAU;
    f.p2 = r() * TAU;
    if (shape === 'ring' || shape === 'bands') {
      f.k1 = (TAU / C) * (2 + Math.floor(r() * 2));
      f.k2 = (TAU / C) * (5 + Math.floor(r() * 3));
      f.k3 = (TAU / C) * (3 + Math.floor(r() * 3));
    } else {
      f.k1 = TAU / (0.22 + 0.1 * r());
      f.k2 = TAU / (0.09 + 0.04 * r());
      f.k3 = TAU / (0.15 + 0.1 * r());
    }
    if (shape === 'bands') {
      f.kc = TAU / C;
      f.pc = -(f.crook || 0);
    }
    if (shape === 'arc') f.k3 = (TAU / (TAU * f.rad)) * 4;
    if (shape !== 'bands') {
      [f.r0, f.r1] = reach(f);
      f.reach = Math.max(-f.r0, f.r1);
    }
    if (shape === 'ring') {
      f.lo = f.at - f.reach - f.wa * 1.5;
      f.hi = f.at + f.reach + f.wa * 1.5;
    } else if (shape === 'bands') {
      f.lo = f.v0 - 0.03;
      f.hi = f.v1 + 0.03;
    } else if (shape === 'line') {
      f.lo = f.v0 - f.fade;
      f.hi = f.v1 + f.fade;
    } else if (shape === 'arc') {
      f.lo = f.cv - f.rad - f.reach;
      f.hi = f.top + 0.005;
    } else {
      f.lo = f.cv - f.hy + f.r0;
      f.hi = f.cv + f.hy - f.r0;
    }
    f.id = feats.length;
    f.name ||= kind + f.id;
    feats.push(f);
    return f;
  };
  const joint = (at, o = {}) => {
    const fw = cage.flaps?.[at.toFixed(2)];
    if (fw) return add('hem', 'ring', { at, dir: -1, width: fw, height: 0.0025, wa: 0, vary: 0.25, cage: true, ...o });
    return add('hem', 'ring', { at, dir: -1, ...o });
  };
  const bands = P.bands ?? true;
  const patches = [];
  let gain = () => 1;
  if (role === 'arm') {
    const A = L.arm,
      cr = A.crook,
      out = (sg * Math.PI) / 2,
      b0 = P.b0,
      b1 = P.b1,
      B = A.bearing,
      E = A.end;
    const fw = cage.flaps?.[b0.toFixed(2)];
    joint(b0, { name: 'elbow-top' });
    add('seam', 'ring', {
      at: b1,
      dir: 1,
      width: 0.014,
      height: 0.0026,
      wa: cage.seams ? 0 : 0.003,
      name: 'elbow-low',
    });
    const tw = 0.02,
      th = cage.tape ? 0.0005 : 0.0008;
    for (const k of [-1, 1])
      add('tape', 'line', {
        at: U(cr + (k * Math.PI) / 2),
        v0: b0 + 0.008,
        v1: b1 - 0.008,
        width: tw,
        height: th,
        wa: cage.tape ? 0 : 0.002,
        fade: 0.015,
        vary: 0,
        cage: !!cage.tape,
        name: 'tape' + (k > 0 ? 'A' : 'B'),
      });
    if (bands) {
      const n = Math.max(1, Math.round((b1 - b0 - 0.03) / 0.03));
      add('band', 'bands', {
        v0: b0 + 0.015,
        v1: b1 - 0.015,
        pitch: (b1 - b0 - 0.03) / n,
        width: (b1 - b0 - 0.03) / n,
        gap: U(cr + Math.PI / 2),
        gapW: tw / 2,
        wa: 0.0015,
        vary: 0.15,
        crook: cr,
        name: 'elbow-bands',
      });
    }
    const su = cage.scale || 1.2;
    const mg = side ? 0.005 : 0.007,
      hx = (side ? A.patchR : A.patchHalf[0]) + mg,
      hy = (side ? A.patchR : A.patchHalf[1]) + mg;
    const clear = hx / su + 0.012;
    const v0 = -0.01,
      v1 = B - 0.02,
      len = v1 - v0;
    const sweep = 0.035,
      sl = ((sg * sweep) / len) * 1.5,
      cu = ((-sg * sweep) / (len * len)) * 0.5;
    const sAt = A.patch + hy * 0.3 - v0,
      off = sl * sAt + cu * sAt * sAt;
    add('seam', 'line', {
      at: U(out) - sg * (clear + 0.004) - off,
      v0,
      v1,
      sl,
      cu,
      dir: -sg,
      width: 0.017,
      height: 0.0028,
      wa: 0.0015,
      vary: 0.2,
      name: 'shoulder',
    });
    add('seam', 'line', {
      at: U(-out + sg * 0.5),
      v0,
      v1,
      sl: -sg * 0.25,
      dir: sg,
      width: 0.015,
      height: 0.0025,
      wa: 0.002,
      name: 'underarm',
    });
    add('hem', 'ring', {
      at: B - 0.014,
      dir: -1,
      width: 0.014,
      height: 0.0035,
      wa: 0.001,
      vary: 0.2,
      name: 'bearing-top',
    });
    if (!fw || b0 - fw - B > 0.05)
      add('hem', 'ring', {
        at: B + 0.016,
        dir: 1,
        width: 0.016,
        height: 0.0035,
        wa: 0.001,
        vary: 0.2,
        name: 'bearing-low',
      });
    if (E - b1 > 0.06)
      add('seam', 'line', {
        at: U(cr - sg * 0.8),
        v0: b1 + 0.012,
        v1: E - 0.02,
        dir: sg,
        width: 0.014,
        height: 0.0024,
        wa: 0.001,
        fade: 0.008,
        name: 'forearm',
      });
    add('patch', 'box', {
      cu: U(out),
      cv: A.patch,
      hx,
      hy,
      r: side ? hx : 0.005,
      su,
      wa: 0,
      vary: 0,
      width: hx * 2,
      name: 'patch',
    });
    patches.push({
      name: side ? 'patch' : 'flag',
      round: !!side,
      rect: [U(out) - hx / su, A.patch - hy, U(out) + hx / su, A.patch + hy],
    });
    const st = A.strap?.[side] ?? E,
      sw = A.strapW ?? 0.014;
    gain = (v) =>
      sstep(-0.07, -0.02, v) *
      sstep(0.008, 0.03, Math.abs(v - B)) *
      (1 - sstep(E - 0.06, E - 0.025, v)) *
      (0.4 + 0.6 * sstep(sw, sw + 0.02, Math.abs(v - st)));
  } else if (role === 'leg') {
    const G = L.leg,
      cr = G.crook,
      out = (sg * Math.PI) / 2,
      b0 = P.b0,
      b1 = P.b1,
      hem = G.hem;
    const fw = cage.flaps?.[b0.toFixed(2)];
    joint(b0, { name: 'knee-top' });
    joint(b1, { name: 'knee-low' });
    const tw = 0.022,
      th = cage.tape ? 0.0005 : 0.0008;
    for (const k of [-1, 1])
      add('tape', 'line', {
        at: U(cr + (k * Math.PI) / 2),
        v0: b0 + 0.012,
        v1: b1 - 0.012,
        width: tw,
        height: th,
        wa: cage.tape ? 0 : 0.002,
        fade: 0.015,
        vary: 0,
        cage: !!cage.tape,
        name: 'tape' + (k > 0 ? 'A' : 'B'),
      });
    if (bands) {
      const n = Math.max(1, Math.round((b1 - b0 - 0.04) / 0.04));
      add('band', 'bands', {
        v0: b0 + 0.02,
        v1: b1 - 0.02,
        pitch: (b1 - b0 - 0.04) / n,
        width: (b1 - b0 - 0.04) / n,
        gap: U(cr + Math.PI / 2),
        gapW: tw / 2,
        wa: 0.002,
        vary: 0.15,
        height: 0.005,
        crook: cr,
        name: 'knee-bands',
      });
    }
    const vel = who ? [0, 1].map((k) => G.stripe[0] - 0.0275 + k * 0.036 - (fw ? 0.03 : 0)) : [];
    const lo = cage.line
      ? { at: U(out) - sg * 0.007, dir: sg, width: 0.016, height: 0.002, wa: 0, cage: true }
      : { at: U(cr + Math.PI + sg * 1.0), dir: -sg, width: 0.016, height: 0.0028, wa: 0.004 };
    add('seam', 'line', { ...lo, v0: 0.07, v1: (who ? vel[0] - 0.012 : fw ? b0 - fw : b0) - 0.012, name: 'thigh' });
    add('seam', 'line', { ...lo, v0: b1 + 0.015, v1: hem - 0.045, name: 'shin' });
    add('seam', 'ring', { at: 0.16, width: 0.015, name: 'hip' });
    add('hem', 'ring', {
      at: hem + 0.008,
      dir: -1,
      width: 0.035,
      height: cage.seams ? 0.0025 : 0.005,
      wa: 0,
      vary: 0.2,
      cage: !!cage.seams,
      name: 'ankle',
    });
    if (who) vel.forEach((at, k) => add('velcro', 'ring', { at, wa: 0.0015, vary: 0, name: 'velcro' + k }));
    else
      add('velcro', 'ring', {
        at: (G.stripe[0] + G.stripe[1]) / 2,
        width: G.stripe[1] - G.stripe[0],
        height: 0.0015,
        wa: 0,
        vary: 0,
        hold: 0.8,
        stripe: true,
        name: 'stripe',
      });
    gain = (v) => sstep(-0.03, 0.05, v) * (1 - sstep(hem - 0.04, hem - 0.01, v));
  } else if (role === 'brief') {
    const w0 = P.b0,
      E = L.brief.end;
    add('hem', 'ring', { at: w0 + 0.015, dir: 1, width: 0.022, height: 0.004, wa: 0.002, name: 'waist' });
    add('seam', 'ring', { at: w0 + 0.07, width: 0.015, height: 0.003, name: 'waist-low' });
    for (const k of [0, 1])
      add('seam', 'line', {
        at: (k * C) / 2,
        v0: w0 + 0.09,
        v1: E - 0.05,
        width: 0.016,
        wa: 0.003,
        name: k ? 'back' : 'front',
      });
    gain = (v) => sstep(0.01, 0.05, v) * (1 - sstep(E - 0.06, E - 0.015, v));
  } else if (role === 'torso') {
    const T = L.torso,
      y0 = P.b0,
      y1 = P.b1,
      sh = P.shoulder ?? 0.445;
    const TU = (a) => U((a - T.u0) * T.dir);
    add('hem', 'ring', { at: y0 + 0.012, dir: 1, width: 0.035, height: 0.004, wa: 0.002, name: 'waist' });
    add('seam', 'ring', { at: y1 - 0.045, dir: -1, width: 0.015, wa: 0.002, name: 'collar' });
    for (const k of [-1, 1]) {
      const cu = TU((k * Math.PI) / 2);
      add('seam', 'arc', {
        cu,
        cv: sh - 0.01,
        rad: 0.17,
        top: y1 - 0.05,
        width: 0.017,
        height: 0.003,
        wa: 0,
        name: 'scye' + (k > 0 ? 'L' : 'R'),
      });
      add('seam', 'line', {
        at: cu,
        v0: y0 + 0.055,
        v1: sh - 0.2,
        width: 0.015,
        wa: 0.003,
        name: 'side' + (k > 0 ? 'L' : 'R'),
      });
    }
    add('patch', 'box', {
      cu: TU(0),
      cv: y0 + 0.11,
      hx: 0.12,
      hy: 0.04,
      r: 0.01,
      su: 1,
      wa: 0,
      vary: 0,
      width: 0.24,
      height: 0.003,
      hold: 0.7,
      soft: 0.02,
      name: 'flap',
    });
    gain = (v) => sstep(y0, y0 + 0.03, v) * (1 - sstep(y1 - 0.05, y1 - 0.01, v));
  }
  const fr = FRAME[role],
    shift = fr[2] ? P.J - fr[2] : 0,
    v0 = fr[0] + shift,
    H = fr[1];
  const t = { h: 0, s: 0 };
  const lay = {
    ...P,
    feats,
    patches,
    rect: [0, v0, C, v0 + H],
    /*                                                 */
    eval(u, v, e = STEP, o = { seams: 0, tapes: 0, s: 0 }) {
      o.seams = 0;
      o.tapes = 0;
      o.s = 0;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (v < f.lo || v > f.hi) continue;
        evalF(f, u, v, C, e, t);
        o[f.layer] += t.h;
        if (t.s > o.s) o.s = t.s;
      }
      return o;
    },
    /*                                                       */
    raster(w, h, e = STEP) {
      const n = w * h,
        G = { seams: new Float32Array(n), tapes: new Float32Array(n), s: new Float32Array(n) };
      const du = C / w,
        dv = H / h;
      for (const f of feats) {
        const O = G[f.layer];
        const j0 = Math.max(0, Math.floor((f.lo - v0) / dv)),
          j1 = Math.min(h - 1, Math.ceil((f.hi - v0) / dv));
        for (let j = j0; j <= j1; j++) {
          const v = v0 + (j + 0.5) * dv;
          if (v < f.lo || v > f.hi) continue;
          let i0 = 0,
            cnt = w;
          if (f.shape === 'line') {
            const sl = lineSlope(f, v),
              ext = f.reach * Math.sqrt(1 + sl * sl);
            cnt = Math.min(w, Math.ceil((2 * ext) / du) + 2);
            i0 = Math.floor((lineAt(f, v) - ext) / du) - 1;
          } else if (f.shape === 'box') {
            const ext = (f.hx - f.r0) / f.su;
            cnt = Math.min(w, Math.ceil((2 * ext) / du) + 2);
            i0 = Math.floor((f.cu - ext) / du) - 1;
          }
          for (let c = 0; c < cnt; c++) {
            const i = (((i0 + c) % w) + w) % w,
              k = j * w + i;
            evalF(f, (i + 0.5) * du, v, C, e, t);
            O[k] += t.h;
            if (t.s > G.s[k]) G.s[k] = t.s;
          }
        }
      }
      return G;
    },
    end: gain,
  };
  let sw = null;
  Object.defineProperty(lay, 'sewn', { get: () => (sw ||= sewn(L, lay)) });
  return lay;
}
/*                                                */
export function features(lay, step = 0.01) {
  const C = lay.C,
    out = [],
    k = lay.ks ?? 1;
  const base = (f) => ({
    kind: f.kind,
    name: f.name,
    layer: f.layer,
    width: f.width,
    height: f.height * k,
    closed: f.shape !== 'line',
    cage: !!f.cage,
  });
  const ring = (at) => {
    const n = Math.ceil(C / step),
      p = [];
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * C;
      p.push([u, at(u)]);
    }
    return p;
  };
  for (const f of lay.feats) {
    const centred = f.kind === 'tape' || f.kind === 'velcro';
    if (f.shape === 'ring') out.push({ ...base(f), side: centred ? 0 : f.dir, path: ring((u) => f.at + wav(f, u)) });
    else if (f.shape === 'bands') {
      const n = Math.round((f.v1 - f.v0) / f.pitch);
      for (let q = 0; q <= n; q++)
        out.push({ ...base(f), name: f.name + q, side: 0, path: ring((u) => f.v0 + q * f.pitch - wav(f, u)) });
    } else if (f.shape === 'line') {
      const n = Math.max(2, Math.ceil((f.v1 - f.v0) / step)),
        p = [];
      for (let i = 0; i <= n; i++) {
        const v = f.v0 + ((f.v1 - f.v0) * i) / n;
        p.push([lineAt(f, v), v]);
      }
      out.push({ ...base(f), side: centred ? 0 : f.dir, path: p });
    } else if (f.shape === 'arc') {
      const a0 = Math.asin(clamp((f.top - f.cv) / f.rad, -1, 1)),
        a1 = Math.PI - a0,
        sweep = TAU - (a1 - a0);
      const n = Math.ceil((sweep * f.rad) / step),
        p = [];
      for (let i = 0; i <= n; i++) {
        const a = a1 + (i / n) * sweep;
        p.push([f.cu + Math.cos(a) * f.rad, f.cv + Math.sin(a) * f.rad]);
      }
      out.push({ ...base(f), closed: false, side: f.dir, path: p });
    } else {
      const hx = f.hx / f.su,
        p = [];
      if (f.r >= f.hx - 1e-6)
        for (let i = 0; i <= 32; i++) {
          const a = (i / 32) * TAU;
          p.push([f.cu + Math.cos(a) * hx, f.cv + Math.sin(a) * f.hy]);
        }
      else
        for (const [x, y] of [
          [-hx, -f.hy],
          [hx, -f.hy],
          [hx, f.hy],
          [-hx, f.hy],
          [-hx, -f.hy],
        ])
          p.push([f.cu + x, f.cv + y]);
      out.push({ ...base(f), side: 0, rect: [f.cu - hx, f.cv - f.hy, f.cu + hx, f.cv + f.hy], path: p });
    }
  }
  return out;
}

const KIND = { seam: 0, hem: 1, tape: 2, velcro: 3, patch: 4 };
export const PROFILE_WGSL = /* wgsl */ `
fn fab_wrapc(x: f32, C: f32) -> f32 { return x - C * round(x / C); }
fn fab_rmp(x: f32, w: f32) -> f32 { let t = saturate(x / w); return t * t * (3.0 - 2.0 * t); }
fn fab_prof(k: u32, d: f32, W: f32, H: f32, e: f32) -> f32 {
  switch k {
    case 0u: {
      let up = fab_rmp(d + e * 0.5, e); let dn = fab_rmp(d - W * 0.85, max(W * 0.6, e * 1.5));
      let q = saturate(d / W) * 2.0 - 1.0;
      return H * (up - dn) * (1.0 - 0.3 * q * q) - 0.4 * H * fab_bell((d + e * 0.8) / (e * 0.9));
    }
    case 1u: {
      let up = fab_rmp(d + e * 0.5, e * 1.2); let dn = fab_rmp(d - W * 0.35, W * 0.9);
      return H * (up - dn) - 0.3 * H * fab_bell((d + e) / (e * 1.2));
    }
    case 2u, 3u: {
      return H * fab_rmp(W * 0.5 - abs(d) + e * 0.5, e);
    }
    default: { return H * fab_rmp(d + e * 0.5, e); }
  }
}
fn fab_hold(k: u32, d: f32, W: f32, soft: f32) -> f32 {
  switch k {
    case 0u, 1u: { return smoothstep(-0.01, 0.002, d) * (1.0 - smoothstep(W, W + 0.012, d)); }
    case 2u, 3u: { return 1.0 - smoothstep(W * 0.5, W * 0.5 + 0.01, abs(d)); }
    default: { return smoothstep(-soft, 0.002, d); }
  }
}
//                                                                                                   
// k: 0 seam, 1 hem, 2 tape, 3 velcro, 4 patch, 5 joint bands (body drawn by the caller), 6 plain seam, 7 plain hem, 8 bare rows.
//                                                                                          
fn fab_feat(s: ptr<function, FabS>, k: u32, d: f32, t: f32, ax: vec2f, al: vec2f, W: f32, H: f32, hold: f32, soft: f32, m: f32, g: f32, f: f32, seed: u32) {
  if (m <= 0.001) { return; }
  var along = 1.0;
  if (k == 0u || k == 6u || k == 7u) { along = fab_along(t, seed); }
  //       
  var gd = 0.0; var gdep = 0.0; var gax = ax; var gm = 0.0;
  //                                                      
  var r0 = vec3f(1.0, 0.0, 0.0); var r1 = vec3f(1.0, 0.0, 0.0); var rows = 2u;
  //                                       
  var pk = vec3f(1.0, -1.0, 0.0); var pks = seed + 2u;
  if (k <= 4u) {
    let e = max(0.0032, f * 1.3);
    let dd = max(0.0008, f * 0.5);
    var h = 0.0; var hp = 0.0; var hm = 0.0;
    let taps = select(1u, 3u, g > 0.0);
    for (var n = 0u; n < taps; n++) {
      let p = fab_prof(k, d + select(select(0.0, dd, n == 1u), -dd, n == 2u), W, H, e);
      if (n == 0u) { h = p; } else if (n == 1u) { hp = p; } else { hm = p; }
    }
    (*s).h += h * m;
    (*s).g += ax * ((hp - hm) / (2.0 * dd)) * m * g;
    (*s).stiff = max((*s).stiff, fab_hold(k, d, W, soft) * m * hold);
    (*s).crest = max((*s).crest, saturate(h / max(H, 1e-4)) * m * 0.7);
    //                                             
    var foot = d + 0.0025;
    if (k == 2u || k == 3u) { foot = abs(d) - W * 0.5 - 0.0025; }
    let cw = max(0.0028, f);
    (*s).cav = max((*s).cav, fab_bell(foot / cw) * (0.0028 / cw * 0.5 + 0.5) * select(0.8, 0.3, k == 2u) * select(1.0, 0.5, k == 4u) * m * saturate(H / 0.0025 + select(0.0, 1.0, k == 2u)));
    if (k == 0u) {
      gd = d + 0.0025; gdep = 0.0005; gm = m * along;
      r0 = vec3f(d - 0.004, 0.0, m); r1 = vec3f(d - W + 0.004, 0.0013, m);
      pk = vec3f(-d, -1.0, 0.0006 * m);
    } else if (k == 1u) {
      let o = min(W * 0.3, 0.006);
      r0 = vec3f(d - o, 0.0, m); r1 = vec3f(d - o - 0.005, 0.0013, m * step(0.013, W));
      pk = vec3f(-d - 0.002, -1.0, 0.0005 * m);
    } else if (k == 2u) {
      r0 = vec3f(d + W * 0.5 - 0.004, 0.0, m); r1 = vec3f(d - W * 0.5 + 0.004, 0.002, m);
    } else if (k == 3u) {
      gd = abs(d) - W * 0.5 - 0.002; gdep = 0.0006; gax = ax * select(-1.0, 1.0, d > 0.0); gm = m;
      r0 = vec3f(d + W * 0.5 - 0.003, 0.0, m); r1 = vec3f(d - W * 0.5 + 0.003, 0.002, m);
    } else {
      r0 = vec3f(d - 0.0035, 0.0, m * 0.6); rows = 1u;
    }
  } else if (k == 5u) {
    r0 = vec3f(d + 0.0025, 0.0, m); r1 = vec3f(d - 0.0025, 0.0017, m);
  } else if (k == 6u) {
    //                                                                       
    let kk = along * m;
    let ew = max(0.008, f * 1.5);
    let up = fab_ramp(d + ew * 0.4, ew); let dn = fab_ramp(d - W * 0.5, W * 0.9 + 0.006);
    let hh = 0.0008 * FAB_SEAM * kk * mix(0.6, 1.0, 0.008 / ew);
    fab_add(s, ax, vec2f(0), hh * (up.x - dn.x), hh * (up.y - dn.y), 0.0);
    (*s).stiff = max((*s).stiff, (up.x - dn.x) * 0.5 * m); (*s).crest = max((*s).crest, (up.x - dn.x) * 0.6 * m);
    gd = d + 0.003; gdep = 0.0004; gm = kk;
    r0 = vec3f(d - W + 0.004, 0.0, m); rows = 1u;
    pk = vec3f(-d, -1.0, 0.0006 * m);
  } else if (k == 7u) {
    //                                              
    let w = max(0.008, f); let gg = fab_g(d, w);
    fab_add(s, ax, al, -0.0007 * gg.x, -0.0007 * along * gg.y * FAB_SEAM * (0.008 / w), 0.0);
    r0 = vec3f(d, 0.0, 0.9); rows = 1u;
    pk = vec3f(d, 1.0, 0.0005 * m); pks = seed + 5u;
  } else {
    r0 = vec3f(d, 0.0, m); r1 = vec3f(d - 0.006, 0.0, m);
  }
  if (gdep > 0.0) { fab_groove(s, gd, gdep, gax, f, gm); }
  for (var n = 0u; n < rows; n++) {
    let r = select(r0, r1, n == 1u);
    fab_row(s, r.x, t + r.y, ax, al, f, seed + n, r.z);
  }
  if (pk.z > 0.0) { fab_puck(s, pk.x, t, ax * pk.y, al, 0.02, pk.z, f, pks); }
}
`;

const STRIDE = 6;
const SHAPE = { ring: 0, line: 1, arc: 2, box: 3, bands: 4 };
function packFeat(f) {
  const ext = 0.04,
    sh = SHAPE[f.shape];
  const flags =
    sh |
    ((KIND[f.kind] ?? 0) << 3) |
    ((f.layer === 'tapes' ? 1 : 0) << 6) |
    ((f.kind === 'velcro' && !f.stripe ? 1 : 0) << 7) |
    (f.id << 8);
  const lo = f.r0 - ext,
    hi = Math.min(f.r1 + ext, 9);
  const wav = [f.wa || 0, f.k1, f.p1, f.k2],
    firm = [f.p2, f.shape === 'box' ? 0 : f.vary || 0, f.k3, f.p1 * 1.7];
  const body =
    f.kind === 'patch' && f.name === 'patch' ? [-1, 0, 0, 0.03] : [f.width, f.height, f.hold, f.soft || 0.02];
  let A,
    B,
    G = [0, 0, 0, 0];
  switch (f.shape) {
    case 'ring': {
      const R = Math.max(-lo, hi) + f.wa * 1.5;
      A = [f.at - R, f.at + R, flags, f.dir];
      B = [f.at, 0, lo, hi];
      break;
    }
    case 'line':
      A = [f.lo, f.hi, flags, f.dir];
      B = [f.at, f.v0, lo, hi];
      G = [f.sl, f.cu, f.v1, f.fade];
      break;
    case 'arc':
      A = [f.lo - ext, f.hi, flags, f.dir];
      B = [f.cu, f.cv, lo, hi];
      G = [f.rad, f.top, 0, 0];
      break;
    case 'box':
      A = [f.lo - ext, f.hi + ext, flags, f.dir];
      B = [f.cu, f.cv, lo, hi];
      G = [f.hx, f.hy, f.r, f.su];
      break;
    default:
      A = [f.lo, f.hi, flags, 1];
      B = [f.gap, f.v0, f.pitch, f.gapW];
      G = [f.kc, f.pc, f.v1, f.lean];
  }
  return [A, B, body, wav, firm, G].map((r) => `vec4f(${r.map(F).join(', ')})`).join(', ');
}
/*                                                                       */
export function layoutsWGSL(lays) {
  const rows = [],
    idx = [];
  for (const l of lays) {
    idx.push(`vec4f(${F(rows.length)}, ${F(l.feats.length)}, ${F(l.C)}, 0.0)`);
    for (const f of l.feats) rows.push(packFeat(f));
  }
  if (!idx.length) idx.push('vec4f(0.0, 0.0, 1.0, 0.0)');
  if (!rows.length) rows.push(Array(STRIDE).fill('vec4f(9.0, -9.0, 0.0, 0.0)').join(', '));
  return /* wgsl */ `
const FAB_LAYS = array<vec4f, ${idx.length}>(${idx.join(', ')});
const FAB_FEATS = array<vec4f, ${rows.length * STRIDE}>(
${rows.join(',\n')});

fn fab_wav(t: f32, w: vec4f, p2: f32) -> f32 { return w.x * (sin(t * w.y + w.z) + 0.45 * sin(t * w.w + p2)); }
fn fab_firm(t: f32, q: vec4f) -> f32 { return 1.0 - q.y * (0.5 + 0.5 * sin(t * q.z + q.w)); }

// Draws the features of layout id (id >= ${idx.length}u draws none), or the np plain ones given in P.
//                                                                                 
var<private> fab_form: f32;
var<private> fab_leg: f32; //                       
fn fab_sew(s: ptr<function, FabS>, id: u32, uv: vec2f, f: f32, gs: f32, gt: f32, seed: u32, np: u32, pw: f32, P0: vec4f, P1: vec4f, P2: vec4f) {
  let u = uv.x; let v = uv.y;
  var L = vec4f(0.0, 0.0, 1.0, 0.0);
  if (id < ${idx.length}u) { L = FAB_LAYS[id]; }
  let first = u32(L.x); let C = L.z;
  let count = select(u32(L.y), np, np > 0u);
  for (var n = 0u; n < count; n++) {
    var k = 0u; var d = 0.0; var t = 0.0; var ax = vec2f(0, 1); var al = vec2f(1, 0);
    var W = 0.01; var H = 0.0; var hold = 0.0; var soft = 0.02; var m = 0.0; var g = 0.0; var sd = seed;
    if (np > 0u) {
      let p = select(select(P0, P1, n == 1u), P2, n == 2u);
      let c = u32(p.z); k = c & 15u; let a = (c >> 4u) & 3u;
      d = p.x; t = p.y; W = pw; m = p.w; sd = seed + (c >> 6u) * 10u;
      if (abs(d) > select(0.06, 0.07, k == 6u)) { continue; }
      if (a == 1u) { ax = vec2f(0, -1); } else if (a == 2u) { ax = vec2f(1, 0); al = vec2f(0, 1); }
    } else {
      let o = (first + n) * ${STRIDE}u;
      let A = FAB_FEATS[o];
      if (v <= A.x || v >= A.y) { continue; }
      let fl = u32(A.z); let sh = fl & 7u; let dir = A.w;
      let B = FAB_FEATS[o + 1u]; let Bd = FAB_FEATS[o + 2u]; let Wv = FAB_FEATS[o + 3u]; let Fm = FAB_FEATS[o + 4u]; let G = FAB_FEATS[o + 5u];
      k = (fl >> 3u) & 7u; W = Bd.x; hold = Bd.z; soft = Bd.w;
      g = select(gs, gt, (fl & 64u) != 0u);
      sd = seed + 100u + (fl >> 8u) * 8u;
      m = 1.0;
      if (sh == 4u) {
        if (fab_form > 0.5 || fab_leg > 0.99) { continue; }
        let vv = v + fab_wav(u, Wv, Fm.x);
        let inside = smoothstep(B.y - 0.01, B.y + 0.005, vv) * (1.0 - smoothstep(G.z - 0.005, G.z + 0.01, vv)) * (1.0 - fab_leg);
        if (inside <= 0.0) { continue; }
        let P = B.z; let q = (vv - B.y) / P;
        m = inside * smoothstep(0.0, 1.0, (abs(fab_wrapc((u - B.x) * 2.0, C)) * 0.5 - B.w) / 0.008);
        let nb = floor(q);
        let hb = Bd.y * m * fab_firm(u, Fm) * (1.0 - G.w * cos(u * G.x + G.y)) * (0.86 + 0.14 * sin(nb * 2.4 + Fm.x) + 0.14 * sin(u * 2.0 * G.x + nb * 1.7 + Wv.z));
        let kq = round(q); let dl = (q - kq) * P; let ad = abs(dl); let bw = ${F(BANDW)};
        let r1 = fab_ramp(ad - bw, max(0.006, f * 2.0)); let r2 = fab_ramp(ad - bw, P * 0.5 - bw);
        let q2 = sqrt(r2.x + 0.02); let sw = 0.45 * r1.x + 0.55 * q2; let vis = fab_vis(P * 0.5, f);
        (*s).h += hb * sw;
        (*s).g.y += hb * (0.45 * r1.y + 0.55 * 0.5 * r2.y / q2) * sign(dl) * g * vis;
        (*s).stiff = max((*s).stiff, hold * m * (1.0 - smoothstep(bw, bw + 0.006, ad)));
        (*s).cav = max((*s).cav, (1.0 - smoothstep(bw * 0.6, bw + 0.005 + f, ad)) * 0.75 * m * vis);
        (*s).crest = max((*s).crest, sw * m * 0.6);
        (*s).band = max((*s).band, (1.0 - smoothstep(bw, bw + 0.001 + f, ad)) * m);
        k = 5u; d = dl; t = u; sd += u32(max(kq, 0.0)) * 2u;
      } else {
        if (sh == 0u) {
          t = u; d = (v - B.x - fab_wav(u, Wv, Fm.x)) * dir; ax = vec2f(0.0, dir);
        } else if (sh == 1u) {
          t = v; let q = v - B.y; let sl = G.x + 2.0 * G.y * q; let nn = inverseSqrt(1.0 + sl * sl);
          d = fab_wrapc(u - (B.x + G.x * q + G.y * q * q + fab_wav(v, Wv, Fm.x)), C) * dir * nn;
          m = smoothstep(B.y - G.w, B.y + G.w, v) * (1.0 - smoothstep(G.z - G.w, G.z + G.w, v));
          ax = vec2f(nn, -sl * nn) * dir; al = vec2f(sl * nn, nn);
        } else if (sh == 2u) {
          let q = vec2f(fab_wrapc(u - B.x, C), v - B.y); let l = length(q) + 1e-5;
          d = (l - G.x) * dir;
          t = atan2(q.y, q.x) * G.x; m = 1.0 - smoothstep(G.y - 0.01, G.y + 0.005, v);
          ax = q / l * dir; al = vec2f(-ax.y, ax.x);
        } else {
          let q = vec2f(fab_wrapc(u - B.x, C) * G.w, v - B.y); let bx = fab_box(q, G.xy, G.z);
          d = -bx.x; t = bx.w; ax = -bx.yz; al = vec2f(-ax.y, ax.x);
        }
        if (d <= B.z || d >= B.w) { continue; }
        H = Bd.y * fab_firm(t, Fm);
        if ((fl & 128u) != 0u) { (*s).vel = max((*s).vel, fab_step(W * 0.5 - abs(d), f)); }
      }
    }
    if (k == 4u && W < 0.0) { continue; }
    fab_feat(s, k, d, t, ax, al, W, H, hold, soft, m, g, f, sd);
  }
}
`;
}
