const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a, b, k) => a + (b - a) * k,
  mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
const ASPECT = 16 / 9;
export const SHAPE = {
  env: 1,
  contrast: 1,
  direct: 1,
  tight: 0,
  out: 1,
  envOut: 1,
  envIn: 1,
  radius: 0.8,
  at: [0, 0],
  axis: 0.6,
  warm: 0,
  gain: 0,
  width: 1.3,
  height: 0.9,
  shift: [0, 0],
  color: [1, 1, 1],
  strips: 0,
  turn: 0,
  balance: 0,
  shade: 0,
  clean: 0,
  panels: 0,
  soft: 0.2,
  lean: 0.75,
  color2: [1, 1, 1],
  flag: 0,
};
export function shapeAt(rig, S, table) {
  const s = rig.shapeOverride || (S.off ? null : table && table[S.shot]);
  if (!s) return null;
  const o = { ...SHAPE, ...(typeof s === 'function' ? s(S.u || 0, rig) : s) };
  if (table && !rig.shapeOverride) trim(o, S);
  if (!rig.shapeOverride) o.retired = true;
  return o;
}
function trim(o, S) {
  o.gain *= 0.75;
  o.tight *= 0.7;
  const u = S.u || 0,
    b = S.shot === 7 ? sm(u, 0.37, 0.58) : 0;
  const c = S.shot === 6 ? 1 : S.shot === 7 ? 0.8 * (1 - b) : 0;
  if (c > 0) {
    o.envIn *= 1 + 0.1 * c;
    o.envOut *= 1 - 0.1 * c;
    o.out *= 1 - 0.1 * c;
    o.clean += 0.1 * c;
  }
  if (S.shot === 6) o.soft = 0.45;
  if (b > 0) {
    o.gain *= 1 - 0.45 * b;
    o.env *= 1 - 0.25 * b;
    o.direct *= 1 + 0.2 * b;
    o.color = mix3(o.color, WARM, 0.55 * b);
    const step = sm(u, 0.4, 0.5) * (1 - sm(u, 0.52, 0.68)),
      g = o.grade || {};
    o.grade = { ...g, extSpec: 1 + 0.25 * b, contrast: 0.03 * b, wb: (g.wb || 0) - 80 * step - 30 * b };
  }
}
export function createShape(api, C, U) {
  return (t, o, key = [1, 1, 1]) => {
    if (!o || o.retired) {
      if (U[19] > 0) C[55] = 0;
      U[19] = 0;
      U.fill(0, 160, 192);
      return;
    }
    const cam = api.cameraAt(t),
      v = sub(cam.target, cam.position),
      f = nrm(v),
      fd = cam.focusDistance || Math.hypot(...v);
    const tan = Math.tan(((cam.fovY || 30) * Math.PI) / 360),
      h = fd * tan,
      right = nrm(cross(f, [0, 1, 0])),
      up = cross(right, f);
    const ca = Math.cos(o.axis),
      sa = Math.sin(o.axis);
    const at = mad(mad(mad(cam.position, f, fd), right, o.at[0] * h * ASPECT), up, o.at[1] * h),
      A = nrm(
        mad(
          right.map((q) => q * ca),
          up,
          sa,
        ),
      );
    U[19] = Math.max(o.env, 1e-3);
    U[23] = o.contrast;
    U[27] = o.direct;
    U[31] = o.tight;
    U.set(
      [
        ...at,
        1 / (o.radius * h * ASPECT),
        o.out,
        o.envOut,
        o.envIn,
        o.strips,
        ...nrm(cross(f, A)),
        o.warm,
        ...A.map((q) => q * 0.8),
        Math.atan2(-f[0], f[2]) + o.turn,
      ],
      160,
    );
    const kl = 0.2126 * key[0] + 0.7152 * key[1] + 0.0722 * key[2];
    U.set(
      [
        ...key.map((v) => (kl / Math.max(v, 1e-3)) ** o.balance),
        o.shade,
        o.clean,
        o.panels,
        o.soft,
        o.lean,
        ...o.color2,
        o.flag,
      ],
      176,
    );
    const fw = nrm([f[0], 0, f[2]]),
      st = 1 / Math.max(0.4, -f[1]) ** 0.6,
      lay = (x, y) => mad([right[0] * x, 0.15 * y, right[2] * x], fw, y / st);
    const X = lay(-sa, ca),
      Y = lay(ca, sa),
      c0 = mad(cam.position, f, fd);
    U.set([...mad(mad(c0, fw, o.shift[1] * h * st), right, o.shift[0] * h * ASPECT), 1 / h], 188);
    C.set([...X, o.gain, ...Y, o.width, ...o.color, o.height], 52);
  };
}
const sm = (u, a, b) => {
  const x = Math.min(1, Math.max(0, (u - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const BASE = {
  env: 0.65,
  contrast: 1.35,
  direct: 0.5,
  tight: 0.4,
  out: 0.5,
  envOut: 0.7,
  envIn: 1.1,
  radius: 0.8,
  gain: 2.0,
  width: 1.8,
  height: 0.95,
  soft: 0.35,
  flag: 0.6,
  lean: 1.0,
  panels: 1.6,
  strips: 5,
  shade: 0.45,
  clean: 0.5,
  balance: 0.45,
  warm: 0.5,
  emitter: 16,
};
const WARM = [1.14, 0.99, 0.82],
  COOL = [0.8, 1.0, 1.32],
  AMBER = [1.12, 1.0, 0.86],
  SKY = [0.72, 1.0, 1.45],
  LAMP = [1.4, 0.94, 0.55];
const mood = (rig, panels) => {
  const T = rig.timeline || {},
    c = T.cold || 0,
    a = T.amber || 0;
  return {
    color: mix3(mix3(WARM, COOL, 0.8 * c), AMBER, 0.8 * a),
    color2: mix3(mix3(SKY, LAMP, 0.7 * c), [1.45, 0.93, 0.5], 0.8 * a),
    panels,
  };
};
export const SHAPES = {
  3: (u, rig) => {
    const k = sm(u, 0.1, 0.45),
      lo = sm(u, 0.55, 0.9);
    return {
      ...BASE,
      ...mood(rig, 1.8),
      axis: mix(0.3, 0.6, k),
      shift: [0.2, 0.05],
      at: [0.1, 0],
      direct: mix(mix(1.15, 1.0, k), 0.85, lo),
      tight: 0.55,
      out: 0.55,
      env: 0.9,
      height: mix(1.2, 1.05, k),
      gain: mix(mix(0.9, 1.5, k), 2.1, lo),
      flag: mix(0.4, 0.6, k),
      clean: 0.4,
      balance: 0.45,
      lean: 1.4,
      envOut: 0.7,
      warm: mix(0.6, 0.9, k),
      shade: 0.4,
      strips: 6,
      grade: { lift: mix(0.6, 0.15, k), ev: mix(-0.2, -0.05, k), ambient: 1.4, extGlow: 0.5, shoulder: 2 },
    };
  },
  6: (u, rig) => ({
    ...BASE,
    ...mood(rig, 2.2),
    axis: 0.3,
    shift: [0.3, 0.1],
    at: [0.1, -0.1],
    radius: 0.6,
    direct: 0.95,
    out: 0.35,
    env: 1.0,
    clean: 0.4,
    envOut: 0.6,
    height: 1.1,
    flag: 0.8,
    warm: 1,
    gain: 3.0,
    strips: 5,
    grade: { shoulder: 0.6 },
  }),
  7: (u, rig) => {
    const T = rig.timeline || {},
      cold = T.cold || 0,
      amber = T.amber || 0,
      a = sm(u, 0.15, 0.95),
      e = sm(u, 0.72, 0.9),
      k = mix(1.5, 1.75, sm(u, 0.35, 0.75)) * mix(1, 0.75, e);
    const color = mix3(mix3(WARM, COOL, 0.6 * (1 - a)), AMBER, 0.35 * a),
      color2 = mix3(mix3(COOL, [1.2, 0.98, 0.8], 0.75 * (1 - 0.5 * a)), [1.25, 0.97, 0.7], 0.6 * a);
    return {
      ...BASE,
      color,
      color2,
      panels: 1.3 * k,
      axis: mix(0.3, 0.7, sm(u, 0.2, 0.9)),
      shift: [mix(0.1, 0.2, e), 0.15 * e],
      at: [mix(0.05, -0.1, a) * (1 - e), 0.05 * e],
      radius: mix(0.8, 0.72, a),
      direct: mix(0.75, 1.15, e),
      tight: mix(0.55, 0.65, e),
      out: mix(mix(0.55, 0.45, a), 0.5, e),
      env: 0.62 * k,
      clean: mix(0.35, 0.5, a),
      envOut: mix(0.8, 0.7, a),
      envIn: 1.15,
      flag: 0.6,
      height: mix(1.2, 0.9, e),
      gain: mix(1.6, 0.7, e) * k,
      balance: mix(0.55, 0.65, e),
      warm: mix(mix(0.3, -0.5, a), -0.8, e),
      strips: 4.5 * k,
      grade: {
        ev: -0.15 * e,
        lift: mix(0.5, 0.4, e),
        mood: 0.5,
        wb: 1.0 * (200 * cold - 200 * amber) + mix(-80, 20, a),
        shoulder: 0.5,
        ambient: 1 + 0.4 * e,
      },
    };
  },
};
