import { composeMap } from './compose.js';
import { fieldAt, fieldMap, fieldAtlas } from './sunfield.js';
import { BOLD_K, BOLD_MUL, BOLD_GRADE } from './gi.js';
import { CM } from './remap.js';
import { AT_KNOBS, LOOKS, shotKind, bakeMist, putMist, atRows, atOn } from './atmo.js';
import { toHalf, lum, hue, mix3, mul3, ss, clamp } from './gpu.js';

export const RL_KNOBS = {
  remaster: 1,
  rlShade: 1,
  rlOpen: 1,
  rlTrunk: 0.6,
  rlKeep: 7,
  rlCoat: 1,
  rlCross: 1,
  rlContrast: 1,
  rlWarm: 1,
  rlBounce: 1,
  rlEdge: 1,
  rlBeams: 0,
  rlAir: 1,
  rlFar: 1,
  rlSky: 1,
  rlDepth: 1,
  rlForm: 0,
  rlLens: 1,
  rlTone: 1,
  rlEv: 0,
  rlClear: 0.3,
  rlSoft: 0,
  ...AT_KNOBS,
};

const AIM = {
  sky: [0.9, -1],
  sunSat: [1.15, 1],
  skySat: [0.92, -1],
  sun: [1.1, 1],
  gold: [1.35, 1],
  closeGold: [1.0, 1],
  wideGold: [1.3, 1],
  blue: [0.85, 1],
  dapple: [0.15, -1],
  barkEase: [0.25, -1],
  woodDeep: [0.5, 1],
  steps: [0.25, -1],
  stepLift: [0.5, -1],
  drain: [0.35, -1],
  edgeBreak: [0, -1],
  pool: [0, -1],
  foxShade: [0.1, -1],
  calm: [0, -1],
  calmSurf: [0, -1],
  airWarm: [0.6, 1],
  sunAir: [0.7, 1],
  woodShade: [0.45, -1],
  closeAir: [1.0, -1],
  alpGain: [1.6, 1],
  alpShade: [1.6, -1],
  wideAlpenglow: [1.4, 1],
  skyChroma: [0.95, 1],
  skyCloud: [1.0, 1],
  standSun: [2.3, 1],
  twigHold: [1.8, 1],
  winter: [0.35, -1],
  trans: [1.8, 1],
  glow: [1.0, 1],
  sheen: [0.4, 1],
  backdrop: [0, -1],
  snowHold: [0.8, -1],
};
const CAM_AIM = {
  closeBlur: [15, -1],
  midBlur: [13, -1],
  stalkBlur: [0.8, 1],
  closeRise: [70, 1],
  closeShape: [1.05, 1],
  bgSharp: [0.6, 1],
  bokeh: [0.45, 1],
  glow: [0.5, 1],
  bloom: [0.045, 1],
  diffuse: [0.06, 1],
  vignette: [0.5, 1],
  clarity: [0.45, 1],
};
const GRADE_AIM = {
  contrast: [1.65, 1],
  white: [6.5, 1],
  hiDesat: [0.3, 1],
  hueKeep: [0.85, 1],
  sat: [1.08, 1],
  hiWarm: [0.0, 1],
  shadeCool: [0.05, 1],
  snowLift: [0.05, -1],
  black: [0.006, -1],
};

const aim = (v, [t, s], k) => {
  const w = s > 0 ? Math.max(v, t) : Math.min(v, t);
  return v + (w - v) * k;
};
export function rlEffective(P, out = {}) {
  Object.assign(out, P);
  const k = clamp(P.remaster || 0, 0, 1.5);
  if (k > 0) for (const n in AIM) if (Number.isFinite(P[n])) out[n] = Math.max(0, aim(P[n], AIM[n], k));
  if (P.gi > 0) {
    for (const n in BOLD_MUL) if (Number.isFinite(out[n])) out[n] *= BOLD_MUL[n];
    Object.assign(out, BOLD_K);
  }
  return out;
}

function follower(obj, table) {
  const st = {};
  return (k) => {
    if (!obj) return;
    for (const n in table) {
      if (!Number.isFinite(obj[n])) continue;
      let s = st[n];
      if (!s || obj[n] !== s.set) s = st[n] = { base: obj[n] };
      s.set = obj[n] = aim(s.base, table[n], k);
    }
  };
}

export const rlIsClose = (id, leap, est, w) =>
  leap || /hunt|pounce|leap|stalk|close|walk|approach|listen|catch/i.test(id)
    ? true
    : est || /establ|wide|vista|open|exit|leave|depart/i.test(id)
      ? false
      : w < 7;

export function setupRemaster({
  r,
  W,
  F,
  st,
  P,
  O,
  L,
  ax,
  ay,
  near,
  land,
  hunt,
  T0,
  T1,
  ev,
  alp,
  FL_N,
  trees = [],
  WD = null,
}) {
  const R = (st.rl = { ok: false, far: null });
  const camAt = (t) => (F?.cameraAt ? F.cameraAt(t) : st.CAM.authoredCamera(t));
  const foxAt = (t) => ev?.(t)?.com || F?.foxAt?.(t) || O;
  const ground = (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < 28 ? near(x, z) : land.at(x, z).h);
  let shots = [];
  try {
    shots = (F?.shots?.length ? F.shots : st.WL.SHOTS || [])
      .map((s) => ({
        id: String(s.id || ''),
        t0: Math.max(s.t0, T0),
        t1: Math.min(s.t1, T1),
        hunt: !!s.leap || /hunt|pounce|leap/i.test(s.id || ''),
        est: !!s.establish,
      }))
      .filter((s) => s.t1 - s.t0 > 0.1);
  } catch {}
  if (!shots.some((s) => s.hunt)) for (const s of shots) if (hunt.impact >= s.t0 && hunt.impact < s.t1) s.hunt = true;
  try {
    const path = [];
    for (let t = T0; t <= T1; t += 0.1) {
      const c = foxAt(t);
      path.push([c[0], c[1], c[2], 0.3]);
    }
    const lp = F?.leap || {};
    const pool = [hunt.p0, hunt.p1, hunt.pa, lp.coil, lp.land, lp.from, lp.to]
      .filter((p) => Array.isArray(p) || ArrayBuffer.isView(p))
      .map((p) => [p[0], p[1], p[2]]);
    for (let t = Math.max(T0, (lp.stop ?? hunt.gather) - 0.2); t <= Math.min(T1, hunt.settle); t += 0.5)
      pool.push(foxAt(t));
    const views = [];
    const hs = shots.find((s) => s.hunt) || { t0: T0, t1: T1 };
    const tPre = clamp(hunt.push - 1.5, hs.t0, hs.t1),
      tPost = clamp(Math.max(hunt.impact + 0.3, Math.min(hunt.settle + 0.3, hunt.leave - 0.3)), hs.t0, hs.t1);
    const holds = [
      foxAt(clamp(hunt.push - 1.5, T0, T1)),
      foxAt(clamp(Math.max(hunt.impact + 0.3, Math.min(hunt.settle + 0.3, hunt.leave - 0.3)), T0, T1)),
    ];
    const arc = [],
      walk = [];
    for (let t = hunt.push - 0.3; t <= hunt.impact + 0.2; t += 0.1) arc.push([...foxAt(t)]);
    for (const s of shots) {
      const tm = (s.t0 + s.t1) / 2,
        c0 = camAt(tm),
        f0 = foxAt(tm);
      const w =
        (2 * Math.hypot(f0[0] - c0.position[0], f0[2] - c0.position[2]) * Math.tan((c0.fovY * Math.PI) / 360) * 16) / 9;
      s.close = rlIsClose(s.id, s.hunt, s.est, w);
      s.w = w;
      s.kind = shotKind(s.id, s.hunt, s.est);
      const wood = !!LOOKS[s.kind]?.wood;
      const ts = s.hunt ? [tPre, tPost] : [tm];
      if (s.close && !s.hunt) holds.push(f0);
      if (wood)
        for (let t = s.t0 + 0.2; t < s.t1 - 0.2; t += 0.25) {
          const a = foxAt(t - 0.2),
            b = foxAt(t + 0.2);
          if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.12) holds.push(foxAt(t));
        }
      if (wood) for (let t = s.t0; t < s.t1; t += 0.2) walk.push([...foxAt(t)]);
      for (const t of ts) {
        const c = camAt(t);
        views.push({
          cam: { position: [...c.position], target: [...c.target], fovY: c.fovY },
          fox: [...foxAt(t)],
          wide: !s.close,
          hunt: s.hunt,
          wood,
        });
      }
    }
    const M = composeMap({
      O,
      L,
      ax,
      ay,
      ground,
      path,
      pool,
      views,
      holds,
      arc,
      walk,
      trees,
      clear: P.rlClear,
      cross: P.rlCross,
    });
    const SFA = st.field || new Float32Array(384 * 384 * 16).map((_, i) => ((i / (384 * 384)) | 0) & 1);
    r.device.queue.writeTexture(
      { texture: r.keyMap, origin: [0, FL_N * 5, 0] },
      toHalf(fieldAtlas(SFA, M.data)),
      { bytesPerRow: CM.nv * 8 },
      [CM.nv, CM.nu],
    );
    R.ok = true;
    R.info = M.info;
    const oldAt = (x, y, z) => {
      const q = [x - O[0], y - O[1], z - O[2]];
      return M.sample(q[0] * ax[0] + q[2] * ax[2], q[0] * ay[0] + q[1] * ay[1] + q[2] * ay[2]);
    };
    R.at = (x, y, z) => {
      const s = fieldAt(SFA, x, y, z, ground(x, z));
      if (s[2] <= 0) return oldAt(x, y, z);
      const o = oldAt(x, y, z),
        m = fieldMap(s[0], s[1], o);
      return s[2] >= 1 ? m : o.map((v, i) => v + (m[i] - v) * s[2]);
    };
    R.sample = (u, v) => {
      const b = [0, 1, 2].map((i) => O[i] + ax[i] * u + ay[i] * v);
      let t = (ground(b[0], b[2]) - b[1]) / L[1];
      for (let i = 0; i < 3; i++) {
        t = clamp(t, -120, 120);
        t += (ground(b[0] + L[0] * t, b[2] + L[2] * t) - (b[1] + L[1] * t)) / L[1];
      }
      t = clamp(t, -120, 120);
      const x = b[0] + L[0] * t,
        z = b[2] + L[2] * t;
      return R.at(x, ground(x, z) + 0.05, z);
    };
    R.views = views;
    const sunAt = (x, y, z) => {
      const a = land.at(x, z);
      let sum = 0;
      for (const h of [0.5, 1.2, 2.2, 3.5]) {
        const m = R.at(x, a.h + h, z);
        const e = 1,
          real = 0.06;
        sum += Math.max(real, m[2] * 0.65 * e * P.rlField) * (1 + (m[0] - 1) * e) * ss(-1, 1, y + h - a.ceil);
      }
      return sum / 4;
    };
    st.at = bakeMist({ O, land, trees, path, sunAt, wood: M.info.wood });
    putMist(r, st.at, WD, FL_N);
  } catch (e) {
    console.warn('[rlight] compose: ' + (e.stack || e));
  }
  try {
    const vs = (R.views || []).filter((v) => !v.wide);
    const use = vs.some((v) => v.hunt) ? vs.filter((v) => v.hunt) : vs;
    let sx = 0,
      sz = 0;
    const seen = [],
      dirs = [];
    for (const v of use) {
      const c = v.cam,
        a0 = Math.atan2(c.target[2] - c.position[2], c.target[0] - c.position[0]),
        ty = Math.tan((c.fovY * Math.PI) / 360),
        half = Math.atan((ty * 16) / 9);
      const top =
        (c.target[1] - c.position[1]) / (Math.hypot(c.target[0] - c.position[0], c.target[2] - c.position[2]) || 1) +
        ty * 1.1;
      sx += Math.cos(a0);
      sz += Math.sin(a0);
      dirs.push([a0, half]);
      for (let i = -10; i <= 10; i++) {
        const a = a0 + (half * i) / 10;
        let best = -1;
        for (let d = 60; d < 9000; d *= 1.02) {
          const x = c.position[0] + Math.cos(a) * d,
            z = c.position[2] + Math.sin(a) * d,
            h = land.at(x, z).h,
            e = (h - c.position[1]) / d;
          if (e > best) {
            best = e;
            if (d > 1200 && e < top) {
              const s = 40,
                gx = (land.at(x + s, z).h - land.at(x - s, z).h) / (2 * s),
                gz = (land.at(x, z + s).h - land.at(x, z - s).h) / (2 * s),
                l = Math.hypot(gx, 1, gz);
              seen.push([d, h, e, [-gx / l, 1 / l, -gz / l]]);
            }
          }
        }
      }
    }
    if (seen.length > 8) {
      const a = Math.atan2(sz, sx);
      let half = 0.1;
      for (const [b, h] of dirs) half = Math.max(half, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) + h);
      const ds = seen.map((s) => s[0]).sort((p, q) => p - q),
        hs = seen.map((s) => s[1]).sort((p, q) => p - q);
      const lo = hs[Math.floor(hs.length * 0.1)],
        hi = hs[Math.floor(hs.length * 0.95)];
      const fx = Math.cos(a),
        fz = Math.sin(a);
      let rx = -fz,
        rz = fx;
      if (rx * L[0] + rz * L[2] < 0) {
        rx = -rx;
        rz = -rz;
      }
      let K = [rx - fx * 0.35, 0.3, rz - fz * 0.35];
      const kl = Math.hypot(...K);
      K = K.map((v) => v / kl);
      const nl = seen.map((s) => s[3][0] * K[0] + s[3][1] * K[1] + s[3][2] * K[2]).sort((p, q) => p - q);
      R.far = {
        lo: lo - 10,
        span: clamp((hi - lo) * 0.25, 15, 150),
        d: Math.max(1200, ds[Math.floor(ds.length * 0.1)]),
        dir: [fx, fz],
        cos: Math.cos(Math.min(1.2, half + 0.1)),
        K,
        th: nl[Math.floor(nl.length * 0.45)],
      };
    }
  } catch (e) {
    console.warn('[rlight] far: ' + e);
  }
  const GA = { ...GRADE_AIM };
  if (P.gi > 0)
    for (const k in BOLD_GRADE) {
      delete GA[k];
    }
  let graded = !(P.gi > 0);
  const fc = follower(st.cam, CAM_AIM),
    fg = follower(st.grade, GA);
  let lastK = '';
  R.shots = shots;
  R.closeAt = (t) => {
    for (const s of shots) if (t >= s.t0 && t < s.t1) return s.close ? 1 : 0;
    return 0;
  };
  R.rows = (D, E, { close: close0, open, focus, id, t, own }) => {
    const k = clamp(P.remaster || 0, 0, 1.5),
      k1 = Math.min(k, 1);
    const close = own ? Math.max(close0, R.closeAt(t)) : close0;
    st.rlClose = close;
    st.rlSoft = R.ok ? close * open * k1 * P.rlLens * P.rlSoft : 0;
    const one = atOn(st, P),
      cl = close,
      farK = (1 - open) * (1 - one);
    const ck = k + '|' + P.rlLens + '|' + P.rlTone;
    if (!graded && st.grade) {
      graded = true;
      Object.assign(st.grade, BOLD_GRADE);
    }
    if (ck !== lastK) {
      lastK = ck;
      fc(k1 * P.rlLens);
      fg(k1 * P.rlTone);
    }
    const on = R.ok ? k : 0;
    D(92, on, P.rlShade * k1, P.rlOpen * k1, 160);
    D(93, st.gi?.on ? st.gi.K.form : P.rlBeams * k, st.gi?.on ? st.gi.K.stem : P.rlBounce * k, P.rlEdge * k, P.rlTrunk);
    const c = P.rlContrast * k * clamp(1 - (P.ratio - 2.0) * 0.6, 0.5, 0.6),
      w = P.rlWarm * k * clamp(1 - (P.gold - 1.2) * 1.0, 0.4, 1);
    const g = (x, a) => 2 ** (x * a);
    const tint = (h, a) => hue(mix3([1, 1, 1], hue(h), a).map((v) => Math.max(v, 0.1)));
    const cc = c * (st.gi?.on ? 1.25 : 1 + 0.25 * cl),
      lc = st.gi?.on ? st.gi.K.lift : 1;
    D(94, ...mul3(tint([1.1, 1.0, 0.85], w), g(0.2 * lc, cc)), st.gi?.on ? st.gi.K.inv : 1);
    D(95, ...mul3(tint([0.88, 1.0, 1.2], w * 0.9), g(-0.45, cc)), st.gi?.on && st.W?.fargi ? 2 : 1);
    D(96, ...mul3(tint([1.12, 1.0, 0.78], w * lc), g(0.45 * lc, cc)), st.gi?.on ? st.gi.K.tone : 1);
    D(97, ...mul3(tint([1.0, 1.0, 1.0], w), g(-0.25, cc)), st.gi?.on ? st.gi.K.bark : k);
    D(
      98,
      P.rlDepth * k * (st.gi?.on ? st.gi.K.depth : 1) * (1 - 0.5 * one * close),
      focus,
      cl,
      P.rlFar * k1 * (R.far ? 1 : 0.6) * farK,
    );
    const A = R.far;
    if (A) {
      D(99, A.lo, A.span, A.d, clamp(P.rlFar * k1, 0, 1) * farK);
      D(100, A.dir[0], A.dir[1], A.cos, P.rlSky * k1);
    } else {
      D(99, 0, 1, 3000, 0);
      D(100, 0, -1, 1, P.rlSky * k1);
    }
    const sunH = hue(st.sunE);
    D(101, ...mul3(hue(mix3(sunH, [1, 1, 1], 0.25)), 0.55 * P.rlBounce * k), P.rlAir * k);
    D(
      102,
      g(0.25 + 0.2 * close, P.rlForm * k),
      g(-0.12 + 0.1 * close, P.rlForm * k),
      0.35 * P.rlBounce * k * P.rlForm,
      P.rlForm * k,
    );
    const ev_ = (/hunt|pounce|leap/i.test(id) ? 0.1 : /stalk|walk|listen|catch/i.test(id) ? 0.0 : -0.1) * k1 + P.rlEv;
    D(103, 0.42 + 0.16 * w, one > 0 ? 1 : 2 ** ev_, 0.35 * P.rlDepth * k, 0.3 * P.rlDepth * k);
    const ref = st.litSnow;
    D(104, 0, 0, 0, 0);
    D(105, focus + 1.2, focus + 70, Math.max(P.rlKeep, 1), clamp(P.rlCoat * k1, 0, 1));
    D(106, ...hue([0.58, 0.98, 2.05]), st.gi?.on ? st.gi.K.stand : 1);
    D(107, ...hue([1.6, 0.94, 0.5]), st.gi?.on ? st.gi.K.pale : 1);
    if (A) D(108, ...A.K, A.th);
    D(109, ...mul3(hue([1.7, 0.94, 0.42]), ref * 1.35), st.gi?.on ? st.gi.K.woodCap : 0);
    D(110, ...mul3(hue([0.72, 1.0, 1.6]), ref * 0.36), 0.25);
    atRows(D, st, P, E, { t, own });
    st.dawnEv = one > 0 ? 0 : ev_;
    if (st.gi?.on) {
      const s = own && R.shots.find((q) => t >= q.t0 && t < q.t1);
      st.atEv = (st.atEv || 0) + st.gi.K.ev + (s ? st.gi.K.trim[s.kind] || 0 : 0);
    }
  };
  return R;
}

export const rlAirAdd = (i, close, k) =>
  k *
  (close * [0, 0.005, 0.035, 0.08, 0.13, 0.16, 0.14, 0.08, 0, 0, 0, 0][i] +
    (1 - close) * [0, 0, 0.005, 0.015, 0.03, 0.04, 0.03, 0, 0, 0, 0, 0][i]);

export const RL_COMP = /* wgsl */ `
fn rlComp(c: vec3f, fa: f32, cls: f32, own: bool, wp: vec3f, n: vec3f, dc: f32, hag: f32, gl: f32, ao: f32, gw: f32, gb: f32) -> vec3f {
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let S = flP(98); let Z = flP(103);
  var dir = c * (1.0 - fa); var amb = c * fa;
  let L = frame.sunDir.xyz;
  let lh = normalize(vec3f(L.x, 0.0, L.z) + vec3f(1e-5, 0.0, 0.0));
  let nearW = 1.0 - smoothstep(250.0, 900.0, dc);
  let B = flP(101).rgb * (1.0 - step(0.001, flP(52).w));
  if (cls > 1.5 && cls < 2.5) {
    let Q = flP(102);
    dir *= Q.x; amb *= Q.y;
    return (dir + amb) * Z.y;
  }
  if (cls < 0.25 && !own) { return c * Z.y; }
  if (cls > 0.75 && cls < 1.5) {
    dir *= mix(vec3f(1.0), flP(94).rgb, nearW); amb *= mix(vec3f(1.0), flP(95).rgb, nearW);
  } else {
    let wood = select(0.6, 1.0, cls > 2.5 && cls < 3.5);
    dir *= mix(vec3f(1.0), flP(96).rgb, nearW); amb *= mix(vec3f(1.0), flP(97).rgb, nearW);
    // warm light thrown up off the sunlit snow around
    let up = saturate(0.75 - n.y * 0.8) * exp(-hag / 3.5);
    let side = 0.55 + 0.45 * saturate(dot(n, lh) * 0.5 + 0.5);
    let lit = smoothstep(0.05, 0.7, gl);
    amb += amb / max(flP(3).rgb, vec3f(1e-3)) * dot(flP(3).rgb, lw) * B * (up * side * lit * wood * (0.5 + 0.5 * ao)) * 2.2 * nearW * (1.0 - gw);
  }
  var o = dir + amb;
  // the far range behind the hunt keeps a lit and a shaded side
  if (dc > 900.0) {
    let fw = rlFarW(wp) * (1.0 - flAlpW(wp));
    if (fw > 0.0) {
      let lit = rlFarLit(wp, n);
      let l0 = max(dot(o, lw), 1e-4); let ref_ = max(flP(46).z, 1e-3);
      // keep the surface's own detail and some of its albedo
      let body = clamp(pow(l0 / (ref_ * 0.4), 0.45), 0.45, 1.3);
      let want = (flP(110).rgb * (1.0 - 0.4 * saturate(lit)) + flP(109).rgb * lit) * body;
      o = mix(o, want, fw * 0.85);
    }
  }
  // value falls away in front of and behind the plane of the subject
  if (S.x > 0.0) {
    let b = dc - S.y;
    let front = smoothstep(min(1.0, 0.3 * S.y), min(6.0, 0.8 * S.y), -b) * S.z + (1.0 - S.z) * smoothstep(S.y * 0.8, S.y * 0.45, dc) * 0.6;
    let back = smoothstep(6.0, 60.0, b) * (1.0 - smoothstep(300.0, 1200.0, dc)) * S.z;
    o *= exp2(-(Z.z * front + Z.w * back));
  }
  return o * Z.y;
}
`;
