export const R_KM = 6371,
  ALT_KM = 400,
  D = (R_KM + ALT_KM) / R_KM,
  LIMB = Math.asin(1 / D),
  DIP = Math.acos(1 / D);
const D2R = Math.PI / 180;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return mad(mad(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};
export const perp = (v, ax) => {
  const p = mad(v, ax, -dot(v, ax));
  return len(p) > 1e-5 ? norm(p) : norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
};
export const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const vec = (v, n = 3) =>
  (Array.isArray(v) || ArrayBuffer.isView(v)) &&
  v.length >= n &&
  Number.isFinite(+v[0]) &&
  Number.isFinite(+v[1]) &&
  (n < 3 || Number.isFinite(+v[2]));
const v3 = (v) => [+v[0], +v[1], +v[2]];
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const angle = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));
const OWN = [
  'exposure',
  'hold',
  'sun',
  'clouds',
  'glint',
  'stars',
  'drift',
  'rise',
  'earthshine',
  'clear',
  'low',
  'at',
  'strength',
  'glare',
  'haze',
  'land',
  'cover',
  'seed',
  'light',
  'lift',
  'sunEl',
  'env',
  'sunDisk',
  'scale',
  'weather',
];
const PLACE = ['horizon', 'height', 'roll', 'tilt', 'limb', 'dir', 'toward', 'side', 'arc', 'aim', 'up'];
const KEYS = [
  ...OWN,
  ...PLACE,
  'preset',
  'planet',
  'earth',
  'giant',
  'rings',
  'ring',
  'center',
  'radius',
  'fill',
  'light',
  'shadow',
  'air',
  'off',
  'ringAngle',
  'ringGap',
  'ringWidth',
];
const table = (v) =>
  v === true || v === false || typeof v === 'string'
    ? { '*': v }
    : isObj(v)
      ? KEYS.some((k) => k in v)
        ? { '*': v }
        : v
      : {};
/*                                                       */
export function kitOf(v) {
  if (v === undefined || v === null) return undefined;
  if (v === false || v === 0 || v === 'off' || v === 'false' || v === 'giant') return false;
  if (v === true || v === 'on') return {};
  if (typeof v === 'number') return v > 0 ? { strength: v } : false;
  if (v === 'low') return { low: true };
  if (isObj(v)) return v.off || v.on === false || v.strength === 0 ? false : v;
  return {};
}
export const globalOf = (cfg) =>
  kitOf(globalThis.__cfg?.config?.fx_earth ?? globalThis.__cfg?.fx_earth ?? cfg?.fx_earth);
function placement(x) {
  const P = isObj(x.planet) ? x.planet : {},
    o = {};
  for (const k of PLACE) {
    const v = P[k] ?? x[k];
    if (v != null) o[k] = v;
  }
  if (!vec(o.side, 2)) delete o.side;
  if (o.height != null) {
    o.horizon ??= o.height;
    delete o.height;
  }
  if (o.tilt != null) {
    if (typeof o.tilt === 'number') o.roll ??= o.tilt;
    delete o.tilt;
  }
  if (vec(o.arc, 2)) {
    const [ax, ay, t = 0] = o.arc,
      a = t * D2R;
    o.horizon ??= (-Math.sin(a) * ax * 16) / 9 + Math.cos(a) * ay;
    o.roll ??= t;
  }
  delete o.arc;
  if (vec(o.up) && len(o.up) > 1e-6) o.dir ??= mul(norm(v3(o.up)), -1);
  delete o.up;
  if (!vec(o.aim)) delete o.aim;
  else o.aim = v3(o.aim);
  if (!vec(o.dir) || len(o.dir) < 1e-6) delete o.dir;
  else o.dir = norm(v3(o.dir));
  if (!(vec(o.limb, 2) || (Array.isArray(o.limb) && vec(o.limb[0], 2) && vec(o.limb[1], 2)))) delete o.limb;
  if (typeof o.horizon !== 'number') delete o.horizon;
  if (typeof o.roll !== 'number') delete o.roll;
  return o;
}
function mergeInto(K, x) {
  const p = placement(x);
  if (['dir', 'limb', 'horizon', 'aim'].some((k) => p[k] != null))
    for (const k of ['dir', 'limb', 'horizon', 'side', 'toward', 'aim', 'lift']) delete K[k];
  Object.assign(K, p);
}
function mergeOwn(K, x) {
  mergeInto(K, x);
  for (const k of OWN) if (x[k] !== undefined) K[k] = isObj(x[k]) && isObj(K[k]) ? { ...K[k], ...x[k] } : x[k];
  if (x.sun !== undefined && x.light === undefined) delete K.light;
  if (x.light !== undefined && x.sun === undefined) delete K.sun;
  if (
    x.clouds !== undefined &&
    x.cover === undefined &&
    (typeof x.clouds !== 'object' || x.clouds?.cover !== undefined)
  )
    delete K.cover;
}
/*                                                            */
export function fromHost(e) {
  const { roll, drift, alt, gain, heading, ...o } = e;
  o.preset = 'earth';
  o.host = true;
  if (roll != null) o.roll = -roll;
  if (typeof drift === 'number') o.drift = drift / 7.7;
  o.horizon ??= o.aim || o.up ? undefined : -0.25;
  if (o.horizon === undefined) delete o.horizon;
  o.cover ??= 0.4;
  o.seed ??= 3;
  o.sunEl ??= 38;
  if (!o.keepLand) delete o.land;
  delete o.keepLand;
  return o;
}
/* 
                                                                                                                 
                                                       
 */
export function resolve(s, cfg, whole, rec) {
  const G = globalOf(cfg);
  if (G === false) return null;
  const g = globalThis.__cfg || {};
  const A = table(cfg?.skyStage),
    B = table(g.skyStage ?? g.config?.skyStage);
  const hostE = isObj(s.earth) ? fromHost(s.earth) : s.earth === false || rec?.noEarth ? false : null;
  const list = [A['*'], B['*'], A[s.id], whole?.skyStage, hostE, s.look?.skyStage, B[s.id]].filter((v) => v != null);
  const F = kitOf(
    rec?.fx ?? (isObj(s.fxKit) ? s.fxKit.earth : undefined) ?? (isObj(whole?.fxKit) ? whole.fxKit.earth : undefined),
  );
  if (F === false) return null;
  const cleared = !!whole && [].concat(whole.off || []).includes('all');
  if (!list.length && !cleared && !F) return null;
  let K = {},
    on = true,
    giant = null,
    explicit = false;
  for (const x0 of list) {
    const x = typeof x0 === 'string' ? { preset: x0 } : x0 === true ? {} : x0;
    if (x === false || x?.off) {
      on = false;
      giant = null;
      continue;
    }
    if (!isObj(x)) continue;
    if (x.preset === 'giant' || x.earth === false) {
      on = false;
      const { earth, giant: gp, ...rest } = x;
      if (x.preset === 'giant') {
        if (gp) rest.preset = gp;
        else delete rest.preset;
      }
      giant = rest;
      continue;
    }
    if (!on) {
      K = {};
      explicit = false;
    }
    on = true;
    giant = null;
    if (x.preset === 'earth' || x.earth === true || (!x.preset && explicit)) {
      explicit = true;
      mergeOwn(K, x);
      if (x.host) K.host = true;
    } else {
      if (x.preset) explicit = false;
      mergeInto(K, x);
    }
  }
  if (!on) {
    if (giant) return { giant };
    return null;
  }
  const out = {};
  if (G) mergeOwn(out, G);
  mergeOwn(out, K);
  if (F) mergeOwn(out, F);
  return { K: out };
}
export function camBasis(c) {
  const f = norm(mad(c.target, c.position, -1));
  let u0 = c.up || [0, 1, 0];
  if (len(cross(f, u0)) < 1e-5) u0 = Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [0, 0, -1];
  const r = norm(cross(f, u0));
  return { f, r, u: cross(r, f), ty: Math.tan(((c.fovY || 45) * D2R) / 2) };
}
const rayOf = (B, x, y) => norm(mad(mad(B.f, B.r, (x * B.ty * 16) / 9), B.u, y * B.ty));
const behind = (p, ang, C) => {
  const d = rayOf(C, p[0], p[1]),
    a = ang * D2R,
    dn = perp(mad(mul(C.r, Math.cos(a)), C.u, Math.sin(a)), d);
  return norm(mad(mul(d, Math.cos(LIMB)), dn, Math.sin(LIMB)));
};
export function riseOf(r) {
  if (!r) return null;
  if (r === true) return {};
  if (r === 'scene') return { scene: true };
  if (vec(r, 2)) return { at: [r[0], r[1]] };
  return isObj(r) ? r : null;
}
export function place(K, film, s, aim) {
  const camAt = (u) => {
    const c0 = film.cameraAt(s.start + s.duration * u),
      c = aim ? aim(c0, 16 / 9) : c0;
    return { ...camBasis(c), p: v3(c.position) };
  };
  const sunAt = (u) => norm(film.sunAt(s.start + s.duration * clamp(u, 0, 0.999)).dir);
  const at = clamp(num(K.at, 0.5), 0, 0.999),
    B = camAt(at),
    L0 = sunAt(at),
    ray = (x, y) => rayOf(B, x, y);
  const RISE = riseOf(K.rise);
  let c;
  const roll = num(K.roll, 0);
  if (K.dir) c = K.dir;
  else if (K.aim) {
    const g = norm(mad(K.aim, B.p, -1)),
      e = DIP + num(K.lift, 0) * D2R,
      uu = rot(perp(B.u, g), g, -roll * D2R);
    c = mul(norm(mad(mul(uu, Math.cos(e)), g, -Math.sin(e))), -1);
  } else if (K.limb && Array.isArray(K.limb[0])) {
    const a = ray(...K.limb[0]),
      b = ray(...K.limb[1]),
      m = norm(mad(a, b));
    if (len(cross(a, b)) < 1e-4) c = behind(K.limb[0], -90 + roll, B);
    else {
      let n = norm(cross(a, b));
      const want = K.side ? ray(...K.side) : mul(B.u, -1);
      if (dot(n, K.side ? mad(want, m, -dot(want, m)) : want) < 0) n = mul(n, -1);
      const k = clamp(Math.cos(LIMB) / dot(a, m), -1, 1);
      c = norm(mad(mul(m, k), n, Math.sqrt(1 - k * k)));
    }
  } else if (K.limb) c = behind(K.limb, num(K.toward, -90 + roll), B);
  else if (RISE && K.horizon == null && (RISE.at || RISE.scene)) {
    const C = camAt(num(RISE.brk, 0.3));
    if (RISE.at) c = behind(RISE.at, num(K.toward, -90 + roll), C);
    else {
      const Lr = sunAt(num(RISE.brk, 0.3));
      c = norm(mad(mul(Lr, Math.cos(LIMB)), perp(mul(C.u, -1), Lr), Math.sin(LIMB)));
    }
  } else {
    const cu = roll ? rot(B.u, mul(B.f, -1), roll * D2R) : B.u;
    const e = Math.min(1.5707, Math.max(-1.5707, -DIP - num(K.lift, 0) * D2R - Math.atan(num(K.horizon, -0.3) * B.ty)));
    c = mul(norm(mad(mul(cu, Math.cos(e)), B.f, Math.sin(e))), -1);
  }
  let moved = 0;
  if ((!K.dir && !K.aim && !K.host && K.clear !== false && !RISE) || (K.clear === true && !RISE)) {
    const min = LIMB + 4 * D2R;
    for (const u of [at, 0, 0.999]) {
      const L = sunAt(u),
        a = angle(c, L);
      if (a < min) {
        c = norm(mad(mul(L, Math.cos(min)), perp(c, L), Math.sin(min)));
        moved += min - a;
      }
    }
  }
  const up = mul(c, -1),
    o = mul(up, D);
  const hit = (d) => {
    const t = -dot(o, d),
      b2 = D * D - t * t;
    return t > 0 && b2 < 1 ? norm(mad(o, d, t - Math.sqrt(1 - b2))) : null;
  };
  let acc = [0, 0, 0],
    seen = 0;
  for (let j = 0; j <= 12; j++)
    for (let i = 0; i <= 20; i++) {
      const n = hit(ray(i / 10 - 1, j / 6 - 1));
      if (n) {
        acc = mad(acc, n);
        seen++;
      }
    }
  let anchor = seen > 3 ? norm(acc) : norm(mad(mul(up, Math.cos(0.12)), perp(B.f, up), Math.sin(0.12)));
  if (K.aim) {
    const g = norm(mad(K.aim, B.p, -1)),
      a = LIMB - 0.08;
    anchor = hit(norm(mad(mul(c, Math.cos(a)), perp(g, c), Math.sin(a)))) || anchor;
  }
  const fwd = perp(Math.abs(dot(B.f, anchor)) > 0.98 ? B.u : B.f, anchor),
    right = cross(fwd, anchor);
  const elAz = (el, az) => {
    const e = el * D2R,
      a = az * D2R;
    return norm(mad(mul(anchor, Math.sin(e)), mad(mul(fwd, Math.cos(a)), right, Math.sin(a)), Math.cos(e)));
  };
  const view = (v) => norm(mad(mad(mul(B.r, v[0]), B.u, v[1]), B.f, -v[2]));
  let L = L0,
    riseAt = null;
  const Q = vec(K.light) ? v3(K.light) : K.sun;
  if (vec(Q)) L = norm(v3(Q));
  else if (Q === 'scene' || Q?.scene) L = L0;
  else if (vec(Q?.dir)) L = norm(v3(Q.dir));
  else if (vec(Q?.view)) L = view(v3(Q.view));
  else {
    const h = perp(L0, anchor),
      az0 = Math.atan2(dot(h, right), dot(h, fwd)) / D2R,
      el0 = Math.asin(clamp(dot(L0, anchor), -1, 1)) / D2R;
    if (isObj(Q) && (Q.el != null || Q.az != null)) L = elAz(num(Q.el, clamp(el0, 22, 65)), num(Q.az, az0));
    else if (K.host && K.sunEl != null) {
      const e = Math.max(Math.asin(clamp(dot(L0, up), -1, 1)), K.sunEl * D2R);
      L = norm(mad(mul(perp(L0, up), Math.cos(e)), up, Math.sin(e)));
    } else L = elAz(num(K.sunEl, clamp(el0, 26, 60)), az0);
  }
  if (RISE) {
    const C = camAt(clamp(num(RISE.brk, 0.3), 0, 0.999));
    let d = RISE.at ? rayOf(C, RISE.at[0], RISE.at[1]) : null;
    if (!d) {
      const z = dot(L0, C.f),
        x = z > 0.1 ? dot(L0, C.r) / z / ((C.ty * 16) / 9) : 9,
        y = z > 0.1 ? dot(L0, C.u) / z / C.ty : 9;
      d = RISE.scene || (Math.abs(x) < 0.95 && Math.abs(y) < 0.95) ? L0 : rayOf(C, dot(L0, C.r) >= 0 ? 0.35 : -0.35, 0);
    }
    riseAt = norm(mad(mul(c, Math.cos(LIMB)), perp(d, c), Math.sin(LIMB)));
    const e = 3 * D2R - DIP;
    L = norm(mad(mul(perp(riseAt, up), Math.cos(e)), up, Math.sin(e)));
  }
  const C = isObj(K.clouds) ? K.clouds : { cover: K.clouds === false ? 0 : num(K.clouds, num(K.cover, 0.45)) };
  const cover = clamp(num(K.cover, num(C.cover, 0.45)));
  const land = clamp(K.land === true ? 0.35 : num(K.land, 0));
  let hs = 7;
  for (const ch of String(K.dir ? K.dir.map((v) => v.toFixed(2)).join() : s.id))
    hs = (hs * 31 + ch.charCodeAt(0)) % 100003;
  const seed = num(C.seed, num(K.seed, hs % 997));
  const rnd = (i) => (((Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1) + 1) % 1;
  let bx = K.dir ? perp([1, 0, 0.3], up) : perp(B.r, up),
    by = cross(up, bx);
  const turn = num(C.angle, rnd(1) * 360) * D2R;
  bx = rot(bx, up, turn);
  by = rot(by, up, turn);
  const off = vec(C.offset, 2) ? [+C.offset[0], +C.offset[1]] : [rnd(2) * 4000, rnd(3) * 4000];
  const Dr = isObj(K.drift) ? K.drift : { speed: K.drift === false ? 0 : num(K.drift, 1) };
  let dv;
  if (vec(Dr.dir)) dv = perp(norm(v3(Dr.dir)), up);
  else {
    const a = num(Dr.angle, 60) * D2R;
    dv = perp(mad(mul(B.r, Math.cos(a)), Math.abs(dot(B.f, up)) > 0.8 ? B.u : B.f, Math.sin(a)), up);
  }
  const speed = 7.7 * num(Dr.speed, 1);
  return {
    B,
    c,
    up,
    L,
    L0,
    anchor,
    bx,
    by,
    off,
    cover,
    seed,
    land,
    shadow: num(C.shadow, 1),
    kind: C.kind ?? K.weather,
    fixed: vec(C.offset, 2),
    aimDir: K.aim ? norm(mad(K.aim, B.p, -1)) : null,
    cirrus: num(C.cirrus, 1),
    vel: [dot(dv, bx) * speed, dot(dv, by) * speed],
    RISE,
    riseAt,
    moved,
    seen,
  };
}
