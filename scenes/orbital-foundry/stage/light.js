//
//
//

const D2R = Math.PI / 180;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const vec = (x) => !!x && (Array.isArray(x) || ArrayBuffer.isView(x));
const obj = (x) => !!x && typeof x === 'object' && !vec(x);
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
const merge = (a, b) => {
  if (!obj(a) || !obj(b)) return b === undefined ? a : b;
  const o = { ...a };
  for (const k in b) o[k] = merge(a[k], b[k]);
  return o;
};

/*
 */
export const LIGHT_DEFAULTS = {
  sun: { az: 115, el: 30, strength: 1.25 },
  exposure: 1.15,
  sky: { horizon: -0.25, heading: 60, gain: 0.9 },
  look: {},
  light: { color: [1, 0.93, 0.84], intensity: 1, range: 30, cone: 35 },
};
/*                                                                                                          */
export const LIGHT_CONFIG = {};

/*                                                                   */
export const SUNS = {
  rake: { az: 115, el: 30 },
  left: { az: -115, el: 30 },
  side: { az: 95, el: 30 },
  front: { az: 150, el: 35 },
  back: { az: 35, el: 15 },
  rim: { az: 60, el: 20 },
  top: { az: 120, el: 65 },
  low: { az: 100, el: 10 },
  dawn: { az: 70, el: 4, elEnd: 14, strength: 0.3, strengthEnd: 1.2 },
};
/*                                                                                                          */
export const LOOKS = {
  orbit: {},
  soft: { ind: 1.2, contrast: 1.0, ao: 1.4, occ: 0.7, grade: { contrast: 1.15, toe: 0.4 } },
  hard: { ind: 0.5, contrast: 1.45, ao: 2.1, grade: { contrast: 1.3, toe: 0.15 } },
  neutral: { warm: 0, cool: 0, planet: 0.3, grade: { split: 0, saturation: 1.05 } },
  warm: { warm: 0.12, grade: { split: 0.8 } },
  cool: { warm: -0.06, cool: 0.15, grade: { split: 0.6 } },
};

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const PLANET = { center: [0, -69e6, 0], radius: 6e7 };
let PLAN = null,
  CONFIG = null,
  YARD = null;
/*                                            */
export function setupLight(ctx) {
  if (ctx?.plan) PLAN = ctx.plan;
  if (ctx?.config) CONFIG = ctx.config;
  if (ctx?.yard) YARD = ctx.yard;
}

function frame(Y) {
  const M = Y?.matrix && vec(Y.matrix) ? Array.from(Y.matrix) : vec(Y) && Y.length === 16 ? Array.from(Y) : ID;
  const D = (d) => [0, 1, 2].map((r) => M[r] * d[0] + M[4 + r] * d[1] + M[8 + r] * d[2]);
  return {
    M,
    P: (p) => (Y?.point ? Array.from(Y.point(p)) : add(D(p), [M[12], M[13], M[14]])),
    D: (d) => norm(Y?.dir ? Array.from(Y.dir(d)) : D(d)),
  };
}

function camKeys(camera, F, duration) {
  const c = vec(camera) ? { keys: camera } : camera || {};
  const raw = (c.keys?.length ? c.keys : c.position ? [c] : [{ position: [0, 50, 300], target: [0, 0, 0] }]).filter(
    (k) => vec(k?.position),
  );
  if (!raw.length) raw.push({ position: [0, 50, 300], target: [0, 0, 0] });
  const fov = (k) => k.fovY ?? k.fov ?? (k.focalMm ? (2 * Math.atan(12 / k.focalMm)) / D2R : null);
  return raw
    .map((k, i) => ({
      o: k.frameOffset || c.frameOffset || null,
      u: k.u ?? (k.t != null && duration > 0 ? k.t / duration : raw.length > 1 ? i / (raw.length - 1) : 0),
      p: F.P(k.position),
      t: F.P(k.target || [0, 0, 0]),
      up: F.D(k.up || c.up || [0, 1, 0]),
      fov: clamp(num(fov(k) ?? fov(c), 35), 1, 150),
    }))
    .sort((a, b) => a.u - b.u);
}
function camAt(K, u) {
  if (K.length === 1 || u <= K[0].u) return K[0];
  for (let i = 1; i < K.length; i++)
    if (u <= K[i].u) {
      const a = K[i - 1],
        b = K[i],
        w = (u - a.u) / Math.max(1e-9, b.u - a.u);
      return {
        u,
        o: a.o,
        p: mix(a.p, b.p, w),
        t: mix(a.t, b.t, w),
        up: norm(mix(a.up, b.up, w)),
        fov: a.fov + (b.fov - a.fov) * w,
      };
    }
  return K[K.length - 1];
}
function basis(f, up) {
  f = norm(f);
  let r = cross(f, up);
  if (len(r) < 1e-4) r = cross(f, Math.abs(f[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  r = norm(r);
  return { f, r, u: cross(r, f) };
}

function boundsOf(b, F) {
  if (!b) return null;
  if (typeof b === 'number') return b > 0 ? { c: null, r: b } : null;
  if (vec(b) && b.length === 3 && typeof b[0] === 'number') return { c: F.P(b), r: null };
  if (vec(b.min) && vec(b.max)) {
    const box = Array.from({ length: 8 }, (_, i) => F.P([0, 1, 2].map((k) => b[(i >> k) & 1 ? 'max' : 'min'][k])));
    return {
      c: F.P(vec(b.center) ? b.center : mix(b.min, b.max, 0.5)),
      r: num(b.radius, 0) || len(sub(b.max, b.min)) / 2 || null,
      box,
    };
  }
  const c = b.center || b.centre || b.at || b.position;
  const r = num(b.radius ?? b.r ?? b.half, 0) || null;
  return vec(c) || r ? { c: vec(c) ? F.P(c) : null, r } : null;
}

//
//
const toSky = (R, w) => R.map((r) => dot(r, w)),
  toWorld = (R, s) => [0, 1, 2].map((j) => R[0][j] * s[0] + R[1][j] * s[1] + R[2][j] * s[2]);
const spin = (h) => {
  const c = Math.cos(h * D2R),
    s = Math.sin(h * D2R);
  return (v) => [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
};

/*                                                                                                                              */
function skyBase(planet, cam, S, up) {
  const dip = Math.acos(clamp(planet.radius / len(planet.center), -1, 1));
  let B = basis(sub(cam.t, cam.p), cam.up);
  if (cam.o && (cam.o[0] || cam.o[1])) {
    const ty = Math.tan((cam.fov * D2R) / 2);
    B = basis(add(add(B.f, B.r, (-cam.o[0] * ty * 16) / 9), B.u, -cam.o[1] * ty), B.u);
  }
  if (S.roll) {
    const c = Math.cos(S.roll * D2R),
      s = Math.sin(S.roll * D2R);
    B = basis(B.f, add(mul(B.u, c), B.r, s));
  }
  let R;
  if (S.level || S.horizon === 'level') {
    //
    const f = add(B.f, up, -dot(B.f, up)),
      x = len(f) < 1e-3 ? norm(add(B.u, up, -dot(B.u, up))) : norm(f);
    R = [x, up, cross(x, up)];
  } else {
    const e = clamp(
      -dip - Math.atan(num(S.horizon, LIGHT_DEFAULTS.sky.horizon) * Math.tan((cam.fov * D2R) / 2)),
      -1.55,
      1.55,
    );
    const K = basis([Math.cos(e), Math.sin(e), 0], [0, 1, 0]);
    R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => K.f[i] * B.f[j] + K.r[i] * B.r[j] + K.u[i] * B.u[j]));
  }
  return { R, dip };
}
const headed = (R, h) => {
  const f = spin(h),
    cols = [0, 1, 2].map((j) => f([R[0][j], R[1][j], R[2][j]]));
  return [0, 1, 2].map((i) => cols.map((c) => c[i]));
};

function sunSpec(s) {
  const D = LIGHT_DEFAULTS.sun;
  if (s == null || s === true) return { ...D };
  if (s === false || s === 'off' || s === 'none') return { ...D, strength: 0 };
  if (typeof s === 'number') return { ...D, strength: s };
  if (typeof s === 'string') return { ...D, ...(SUNS[s] || {}) };
  if (vec(s)) return { strength: D.strength, dir: Array.from(s) };
  const o = { ...D, ...(SUNS[s.preset || s.style || s.name] || {}), ...s };
  o.az = num(s.az ?? s.sunAz ?? s.azimuth, o.az);
  o.el = num(s.el ?? s.sunEl ?? s.elevation, o.el);
  o.azEnd = s.azEnd ?? s.sunAzEnd ?? o.azEnd;
  o.elEnd = s.elEnd ?? s.sunElEnd ?? o.elEnd;
  o.strength = num(s.strength ?? s.intensity ?? s.gain, o.strength);
  if (o.dir == null && (o.at || o.direction || o.from)) o.dir = o.at || o.direction || o.from;
  if (o.dirEnd == null && o.to) o.dirEnd = o.to;
  if (o.dir && !vec(o.dir)) delete o.dir;
  if (s.strength != null && s.strengthEnd == null) delete o.strengthEnd;
  return o;
}

function sunFor(spec, cam, F, up, duration) {
  const B = basis(sub(cam.t, cam.p), up);
  let fwd = add(B.f, up, -dot(B.f, up));
  fwd = len(fwd) < 1e-3 ? norm(add(B.u, up, -dot(B.u, up))) : norm(fwd);
  const right = cross(fwd, up);
  const rel = (az, el) =>
    norm(
      add(
        mul(add(mul(fwd, Math.cos(az * D2R)), right, Math.sin(az * D2R)), Math.cos(el * D2R)),
        up,
        Math.sin(el * D2R),
      ),
    );
  //
  const fixed = (d) =>
    d.length === 2
      ? F.D([
          Math.sin(d[0] * D2R) * Math.cos(d[1] * D2R),
          Math.sin(d[1] * D2R),
          Math.cos(d[0] * D2R) * Math.cos(d[1] * D2R),
        ])
      : F.D(d);
  const out = { dir: spec.dir ? fixed(spec.dir) : rel(spec.az, spec.el), strength: Math.max(0, spec.strength) };
  if (num(spec.strengthEnd, null) != null) out.strengthEnd = Math.max(0, spec.strengthEnd);
  if (vec(spec.dirEnd)) out.dirEnd = fixed(spec.dirEnd);
  else if (!spec.dir && (spec.azEnd != null || spec.elEnd != null))
    out.dirEnd = rel(spec.azEnd ?? spec.az, spec.elEnd ?? spec.el);
  if (Array.isArray(spec.keys) && spec.keys.length) {
    const n = spec.keys.length;
    out.keys = spec.keys.map((k, i) => ({
      u: k.u ?? (k.t != null && duration > 0 ? k.t / duration : i / Math.max(1, n - 1)),
      dir: vec(k.dir || k.at) ? fixed(k.dir || k.at) : rel(k.az ?? spec.az, k.el ?? spec.el),
    }));
    out.dir = out.keys[0].dir;
    const st = spec.keys.filter((k) => num(k.strength, null) != null);
    if (st.length) {
      out.strength = st[0].strength;
      if (st.length > 1) out.strengthEnd = st[st.length - 1].strength;
    }
  }
  return out;
}
/*                                                                       */
function clearLimb(sun, R, dip) {
  const lo = Math.sin(Math.min(1.2, -dip + 6 * D2R));
  const fix = (d) => {
    const s = toSky(R, d);
    if (s[1] >= lo) return d;
    const hz = Math.hypot(s[0], s[2]),
      k = Math.sqrt(1 - lo * lo);
    return norm(toWorld(R, hz < 1e-4 ? [k, lo, 0] : [(s[0] / hz) * k, lo, (s[2] / hz) * k]));
  };
  sun.dir = fix(sun.dir);
  if (sun.dirEnd) sun.dirEnd = fix(sun.dirEnd);
  if (sun.keys) sun.keys = sun.keys.map((k) => ({ ...k, dir: fix(k.dir) }));
}

//
function across(sun) {
  const f = mul(sun, -1),
    r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]));
  return { r, u: cross(r, f) };
}
const off = (A, c, p) => {
  const d = sub(p, c);
  return Math.max(Math.abs(dot(d, A.r)), Math.abs(dot(d, A.u)));
};
const hold = (A, c, list) => Math.max(0, ...list.map((s) => off(A, c, s.c) + s.r));

function exposureOf(e, duration) {
  const D = LIGHT_DEFAULTS.exposure;
  if (e == null || e === 'auto' || e === true) return { exposure: D };
  if (typeof e === 'number') return { exposure: num(e, D) };
  let keys = vec(e) ? Array.from(e) : e.keys,
    k0 = 1;
  if (obj(e)) {
    k0 = 2 ** num(e.ev ?? e.stops, 0);
    const base = num(e.value ?? e.v ?? e.gain ?? e.exposure, D);
    if (!keys && (e.from != null || e.to != null))
      keys = [
        [0, num(e.from, base)],
        [1, num(e.to, num(e.from, base))],
      ];
    if (!keys?.length) return { exposure: base * k0 };
  }
  if (!keys?.length) return { exposure: D };
  const n = keys.length,
    at = (i) => (n > 1 ? i / (n - 1) : 0);
  const K = keys
    .map((k, i) => ({
      u: clamp(
        vec(k) ? k[0] : typeof k === 'number' ? at(i) : (k.u ?? (k.t != null && duration > 0 ? k.t / duration : at(i))),
        0,
        1,
      ),
      v: Math.max(0, num(vec(k) ? k[1] : typeof k === 'number' ? k : (k.v ?? k.value ?? k.exposure), D)) * k0,
    }))
    .sort((a, b) => a.u - b.u);
  if (K.length === 1) return { exposure: K[0].v };
  return { exposure: K[0].v, exposureKeys: K };
}

/* 
                                                                            
                                                                                                                      
 */
export function lightFor({
  id,
  duration,
  bounds,
  camera,
  sun,
  exposure,
  look,
  sky,
  yard,
  plan,
  config,
  focus: focusIn,
  shadow: shadowIn,
  moverShadow: moverIn,
  def,
  skyKit,
} = {}) {
  shadowIn ??= def?.shadow;
  moverIn ??= def?.moverShadow;
  const F = frame(yard || YARD),
    up = F.D([0, 1, 0]);
  const cfg = config || CONFIG || {},
    over = obj(cfg.stageLight) ? cfg.stageLight : {};
  const P = (plan || PLAN)?.planet || PLANET,
    planet = { center: P.center || PLANET.center, radius: P.radius || PLANET.radius };
  const K = camKeys(camera, F, duration),
    cam = camAt(K, 0.5);
  const path = Array.from({ length: 9 }, (_, i) => camAt(K, i / 8));
  const reach = (c) => Math.max(0.5, len(sub(c.t, c.p))) * Math.tan((c.fov * D2R) / 2); //
  const seen = (c) => reach(c) * 1.8; //
  const L = typeof look === 'string' ? { style: look } : obj(look) ? look : {};
  const B = bounds?.empty ? null : boundsOf(bounds, F),
    view = seen(cam),
    given = !!B?.r;
  const whole = { c: B?.c || cam.t, r: Math.max(0.5, B?.r || view) };
  //
  const fi = boundsOf(focusIn || L.focus, F);
  let focus;
  if (fi)
    focus = { center: fi.c || (given ? whole.c : cam.t), radius: Math.max(0.25, fi.r || Math.min(whole.r, view)) };
  else {
    const travel = Math.max(...path.map((c) => len(sub(c.t, cam.t))));
    const r = Math.max(view, ...path.map(seen)) * 0.85 + travel * 0.5;
    //
    focus =
      given && r >= whole.r * 0.8
        ? { center: whole.c, radius: whole.r }
        : { center: cam.t, radius: Math.max(0.5, given ? Math.min(r, whole.r) : r) };
  }
  //
  const spec = sunSpec(sun ?? over.sun);
  const sunOut = sunFor(spec, cam, F, up, duration);
  sky ??= over.sky;
  const S =
    typeof sky === 'number'
      ? { gain: sky }
      : sky === false || sky === 'off' || sky === 'black'
        ? { gain: 0 }
        : sky === 'level'
          ? { level: true }
          : obj(sky)
            ? sky
            : {};
  const sk = skyBase(planet, cam, S, up);
  let heading = num(S.heading, null);
  if (heading == null) {
    //
    const s0 = toSky(sk.R, sunOut.dir),
      a0 = Math.atan2(s0[2], s0[0]) / D2R,
      el = Math.asin(clamp(s0[1], -1, 1)) / D2R;
    const clearAt = (h) => {
      const a = (((a0 + h) % 360) + 360) % 360;
      return el > 48 || (a > 20 && a < 215);
    };
    heading = LIGHT_DEFAULTS.sky.heading;
    for (let k = 0; k <= 180; k += 10) {
      const h = [1, -1].map((g) => LIGHT_DEFAULTS.sky.heading + g * k).find(clearAt);
      if (h != null) {
        heading = h;
        break;
      }
    }
  }
  const R = vec(S.rotation)
    ? S.rotation.length === 9
      ? [0, 3, 6].map((i) => Array.from(S.rotation).slice(i, i + 3))
      : S.rotation.map((r) => Array.from(r))
    : headed(sk.R, heading);
  const eclipse = spec.eclipse === true || spec.clamp === false;
  //
  const kit = skyKit ?? (sky === 'kit' || (L.skyStage != null && L.skyStage !== false));
  if (!eclipse && !kit) clearLimb(sunOut, R, sk.dip);
  const mid = sunOut.keys
    ? sunOut.keys[sunOut.keys.length >> 1].dir
    : sunOut.dirEnd
      ? norm(mix(sunOut.dir, sunOut.dirEnd, 0.5))
      : sunOut.dir;
  //
  const A = across(mid);
  const views = path.map((c) => ({ c: c.t, r: reach(c) }));
  const drift = Math.max(...views.map((v) => off(A, focus.center, v.c))),
    h0 = Math.max(...views.map((v) => v.r));
  const span = B?.box ? Math.max(...B.box.map((p) => off(A, whole.c, p))) : whole.r;
  const outer = Math.max(span, hold(A, whole.c, [{ c: focus.center, r: Math.min(focus.radius, span) }])) * 1.05;
  const want = Math.max(0.5, fi?.r ? Math.max(fi.r * 1.1, h0 * 0.8 + drift) : h0 * 1.3 + drift);
  const near = clamp(want, Math.min(0.5, outer / 4), outer / 2);
  const middle = clamp(Math.max(Math.sqrt(near * outer), h0 * 2.2 + drift), near * 1.4, outer / 1.2);
  let shadow = [
    { center: whole.c, half: outer },
    { center: focus.center, half: middle },
    { center: focus.center, half: near },
  ];
  //
  let moverShadow = {
    center: focus.center,
    half: Math.max(h0 * 2.5 + drift, focus.radius * 1.5, Math.min(outer, h0 * 5)),
  };
  if (moverShadow.half >= outer * 0.8) moverShadow = { center: whole.c, half: outer };
  const win = (w) => {
    const b = boundsOf(w, F);
    return b ? { center: b.c || focus.center, half: b.r || focus.radius } : null;
  };
  const so = shadowIn || L.shadow;
  let auto = true,
    keepMoving = false;
  if (vec(so) && so.length) {
    shadow = so.map(win).filter(Boolean);
    auto = false;
  } else if (obj(so) || typeof so === 'number') {
    const o = obj(so) ? so : { scale: so };
    if (o.scale) {
      shadow = shadow.map((w) => ({ ...w, half: w.half * o.scale }));
      moverShadow = { ...moverShadow, half: moverShadow.half * o.scale };
      auto = false;
    }
    if (vec(o.windows) && o.windows.length) {
      shadow = o.windows.map(win).filter(Boolean);
      auto = false;
    }
    if (o.moving && win(o.moving)) {
      moverShadow = win(o.moving);
      keepMoving = true;
    }
    if (o.auto === false) auto = false;
  }
  if (moverIn && win(moverIn)) {
    moverShadow = win(moverIn);
    keepMoving = true;
  }
  if (!shadow.length) shadow = [{ center: whole.c, half: outer }];
  //
  const { style, preset, focus: _f, shadow: _s, ...own } = L;
  const out = merge(
    merge(merge({ ...LIGHT_DEFAULTS.look }, obj(over.look) ? over.look : {}), LOOKS[style || preset] || {}),
    own,
  );
  const trim = {};
  for (const k of ['aureole', 'glowCore', 'stars', 'lowSun', 'taper']) if (S[k] != null) trim[k] = S[k];
  if (obj(S.trim)) Object.assign(trim, S.trim);
  if (Object.keys(trim).length)
    out.sky = { ...(typeof out.sky === 'number' ? { gain: out.sky } : {}), ...trim, ...(obj(out.sky) ? out.sky : {}) };
  if (S.stage !== undefined && out.skyStage === undefined) out.skyStage = S.stage;
  const keepSky = !!S.rotation || eclipse || !!kit || S.keep === true || S.clearRings === false;
  return {
    sun: sunOut,
    planet: { rotation: R },
    ...exposureOf(exposure ?? over.exposure, duration),
    focus,
    shadow,
    moverShadow,
    look: out,
    sky: Math.max(0, num(S.gain, LIGHT_DEFAULTS.sky.gain)),
    stageLight: {
      bounds: { center: whole.c, radius: whole.r },
      auto,
      near: want,
      ...(given ? {} : { given: false }),
      ...(keepSky ? { keepSky: true } : {}),
      ...(keepMoving ? { keepMoving: true } : {}),
    },
  };
}

/*
 */
export function attachLight(q, ctx = {}) {
  const s = q?.shot;
  if (!s) return;
  if (!s.stageLight) {
    const Y = ctx.yard || YARD,
      loc = (p) => (Y?.local ? Array.from(Y.local(p)) : p),
      ld = (d) => (Y?.localDir ? Array.from(Y.localDir(d)) : d);
    if (!s.camera?.keys?.length) return;
    const camera = {
      ...s.camera,
      ...(s.camera.up ? { up: ld(s.camera.up) } : {}),
      keys: s.camera.keys.map((k) => ({
        ...k,
        position: loc(k.position),
        target: loc(k.target),
        ...(k.up ? { up: ld(k.up) } : {}),
      })),
    };
    const L = lightFor({
      id: ctx.id || q.id,
      duration: s.duration,
      bounds: ctx.bounds,
      camera,
      yard: Y,
      plan: ctx.plan,
      config: ctx.config,
      sun: s.sun?.dir
        ? { ...s.sun, dir: ld(s.sun.dir), ...(s.sun.dirEnd ? { dirEnd: ld(s.sun.dirEnd) } : {}), keys: undefined }
        : undefined,
      sky: s.planet?.rotation ? { rotation: s.planet.rotation } : undefined,
      focus: s.focus?.center ? { center: loc(s.focus.center), radius: s.focus.radius } : undefined,
    });
    q.shot = {
      ...L,
      ...s,
      look: merge(L.look, s.look || {}),
      stageLight: {
        ...L.stageLight,
        ...(s.shadow ? { auto: false } : {}),
        ...(s.moverShadow ? { keepMoving: true } : {}),
      },
    };
    return;
  }
  const G = s.stageLight,
    C = ctx.content,
    own = C?.def?.shot || {};
  if (own.shadow) G.auto = false;
  if (own.moverShadow || C?.raw?.length) G.keepMoving = true;
  if (own.planet?.rotation) G.keepSky = true;
  if (C?.items?.some((it) => it.o?.deform || it.o?.groups)) G.loose = true;
  //
  const out = (C?.items || []).filter((it) => it.o?.bounds === false && it.eid).map((it) => it.eid);
  if (out.length) G.skip = out;
}

//
const NAMED = {
  white: [1, 1, 1],
  warm: [1, 0.78, 0.55],
  cool: [0.75, 0.87, 1],
  red: [1, 0.12, 0.06],
  orange: [1, 0.45, 0.12],
  amber: [1, 0.62, 0.2],
  yellow: [1, 0.85, 0.3],
  green: [0.2, 1, 0.35],
  cyan: [0.25, 0.85, 1],
  blue: [0.25, 0.45, 1],
};
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function colorOf(c) {
  if (typeof c === 'number') return [c, c, c];
  if (typeof c === 'string') {
    if (NAMED[c]) return NAMED[c];
    let h = c.replace('#', '');
    if (h.length === 3) h = [...h].map((x) => x + x).join('');
    const n = parseInt(h, 16);
    return isFinite(n)
      ? [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => lin(v / 255))
      : LIGHT_DEFAULTS.light.color;
  }
  if (!vec(c) || c.length < 3) return LIGHT_DEFAULTS.light.color;
  return [c[0], c[1], c[2]].map((v) => Math.max(0, num(v, 0)));
}
const LIGHT_K = 0.06; //
const coneRad = (v) => {
  v = num(v, LIGHT_DEFAULTS.light.cone);
  return clamp(v > 3.2 ? v * D2R : v, 0.02, 1.6);
};

/* 
                                                                                           
                                                                                                                                    
                                                                       
 */
export function lightRecord(l = {}) {
  const { position, at, pos, color, intensity, range, radius, direction, dir, aim, target, cone, ...rest } = l;
  const D = LIGHT_DEFAULTS.light,
    p = [position, at, pos].find(vec),
    P = p ? Array.from(p) : [0, 0, 0];
  let c = colorOf(color);
  const R = Math.max(0.1, num(range, D.range)),
    I = Math.max(0, num(intensity, D.intensity)),
    top = Math.max(...c);
  if (intensity != null || top <= 1.0001) c = mul(c, (I * LIGHT_K * R * R) / (top > 1.0001 ? top : 1));
  const kind = ['lamp', 'practical', 'melt', 'weld', 'plume'].includes(rest.kind) ? rest.kind : 'lamp';
  const o = {
    ...rest,
    position: P,
    color: c,
    range: R,
    radius: Math.max(0.02, num(radius, Math.max(0.1, R / 25))),
    kind,
  };
  if (o.id == null) delete o.id;
  const to = [aim, target].find(vec);
  let d = [direction, dir].find(vec);
  if (!d && to && len(sub(to, P)) > 1e-6) d = sub(to, P);
  if (!d && cone) d = [0, -1, 0];
  if (d && cone !== false && cone !== 0 && len(d) > 1e-6) {
    const outer = coneRad(vec(cone) ? cone[cone.length - 1] : cone);
    o.direction = norm(d);
    o.cone = [vec(cone) && cone.length > 1 ? Math.min(outer, coneRad(cone[0])) : outer * 0.7, outer];
  }
  return o;
}

export default lightFor;
