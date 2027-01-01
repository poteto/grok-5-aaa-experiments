import { CONFIG } from '../../lib/config.js';
export const STRENGTH = 1;

const KNOBS = {
  veil: [1, 0.35],
  body: [1, 1.35],
  value: [1, 1.3],
  chroma: [1, 1.15],
  sharp: [1, 0.7],
  lobe: [1, 1.8],
  offAngle: [1, 0.7],
  vary: [0, 0.25],
  tilt: [0, 0.06],
  warm: [0, 0.025],
  cool: [0, 0.2],
  form: [0, 0.4],
  grade: [0, 1],
};

const GRADE_K = { contrast: 0.3, black: 0.006, white: 0.08, sat: 1.1, split: 0.025 };
export const FINISH_SHOTS = {
  open1: false,
  melt: { warm: -0.02, body: 1.3 },
  fresh: { veil: 0.45, warm: -0.08, chroma: 1, body: 1.4 },
  press10: { veil: 0.7, body: 1.05, value: 1.2, form: 0.5, grade: 0.7, warm: 0, lobe: 1.6, cool: 0.22 },
};
const obj = (x) => (x && typeof x === 'object' ? x : {});
const setting = (config) => {
  const c = (config || { ...CONFIG, ...globalThis.__cfg?.config })?.engine?.finish;
  return c;
};
const offv = (c) => c === false || c === 0 || c === 'off';
export const finishOn = (config) => !offv(setting(config));

const YIELD = { form: 0, lobe: 0.4, offAngle: 0.5, grade: 0.5, body: 0.8 };
/*                                                                                         */
export function finishFor(config, shot, shaped = false) {
  const c = setting(config);
  if (offv(c)) return null;
  const g = typeof c === 'number' ? { strength: c } : obj(c),
    id = shot?.id,
    own = FINISH_SHOTS[id] || {};
  const T = globalThis.__finTune || {};
  const layers = [own, g, g.shots?.[id], shot?.look?.finish, T.all, T[id]];
  let k = STRENGTH,
    on = true;
  const set = {};
  for (const l of layers) {
    if (l == null) continue;
    if (offv(l)) {
      on = false;
      continue;
    }
    if (l === true) {
      on = true;
      continue;
    }
    if (typeof l === 'number') {
      on = true;
      k *= l;
      continue;
    }
    on = true;
    if (l.strength != null) k *= l.strength;
    Object.assign(set, l);
  }
  if (!on || !(k > 0)) return null;
  const o = { strength: k };
  for (const n in KNOBS) {
    const [z, one] = KNOBS[n];
    o[n] = z + ((set[n] ?? one) - z) * k * (shaped ? (YIELD[n] ?? 1) : 1);
  }
  o.veil = Math.max(0.05, o.veil);
  o.offAngle = Math.max(0.2, o.offAngle);
  o.sharp = Math.max(0.4, o.sharp);
  o.form = Math.min(0.9, o.form);
  return o;
}

const S0 = 13,
  S1 = 14,
  S2 = 15,
  S3 = 4;
/*                                                       */
export function attachFinish(host, ctx, shots, grade) {
  if (!finishOn(ctx.config) || !host.core) return;
  const shaped = (s) => s?.shaping?.[0] > 0;
  if (grade) {
    const inner = grade.__finish || grade.params;
    grade.__finish = inner;
    grade.params = (f) =>
      finishParams(
        inner.call(grade, f),
        f,
        ctx.config,
        shaped(shots[f?.shotIndex ?? cur]),
        shots[f?.shotIndex ?? cur]?.shot,
      );
  }
  const core = host.core,
    update = core.update,
    encode = host.encode;
  let plans = null;
  let now = null;
  const put = (u, at) => {
    const F = now,
      w = (i, v) => u.set(v, at + i * 4);
    if (!F) {
      u[at + S3 * 4] = 0;
      return;
    }
    w(S0, [F.veil, F.body, F.value, F.chroma]);
    w(S1, [F.sharp, F.lobe, F.offAngle, F.vary]);
    w(S2, [F.tilt, F.warm, F.cool, F.form]);
    w(S3, [1, 0, 0, 0]);
  };
  core.update = function (f) {
    return update.call(this, { ...f, finish: put });
  };
  const onShot = host.onShot;
  let cur = 0;
  host.onShot = function (shot, info) {
    cur = info?.index ?? 0;
    return onShot.call(this, shot, info);
  };
  host.encode = function (frame) {
    const s = shots[frame.shotIndex ?? cur];
    now =
      frame.debugView === 'lighting-only'
        ? null
        : globalThis.__finTune
          ? finishFor(ctx.config, s?.shot, shaped(s))
          : (plans ||= shots.map((q) => finishFor(ctx.config, q.shot, shaped(q))))[s?.i ?? 0];
    try {
      encode.call(this, frame);
    } finally {
      now = null;
    }
  };
}
const CODE = /* wgsl */ `
fn fnOn() -> bool { return ltU.grpC[${S3}].x > 0.5; }
var<private> fnVar: vec3f;
fn fnHash(x: u32) -> f32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h; return f32(h & 65535u) / 65535.0 * 2.0 - 1.0; }
fn fnTint(c: vec3f, t: vec3f) -> vec3f { return c * t / ltLum(t); }
fn fnBegin() {
  if (!fnOn()) { return; }
  let A = ltU.grpC[${S0}]; let B = ltU.grpC[${S1}];
  let id = hkG.part * 2654435761u + hkG.inst * 40503u + hkG.mover * 977u;
  fnVar = select(vec3f(fnHash(id), fnHash(id + 7919u), fnHash(id + 104729u)), vec3f(0), hkG.part == 0u && hkG.inst == 0u);
  let a = hkG.albedo; let y = max(ltLum(a), 0.004);
  let y2 = clamp(0.22 * pow(y / 0.22, A.z), 0.0, 0.95);
  hkG.albedo = clamp(max(y + (a - y) * A.w, vec3f(0)) * (y2 / y), vec3f(0), vec3f(1));
  hkG.rough = clamp(hkG.rough * mix(1.0, B.x, hkG.metal) * (1.0 + B.w * fnVar.x), 0.12, 1.0);
}
//                                                                     
fn fnDirect(g0: G, o: vec3f, v: vec3f, l: vec3f) -> vec3f {
  let A = ltU.grpC[${S0}]; let B = ltU.grpC[${S1}]; let C = ltU.grpC[${S2}];
  let n = g0.n; let nl = max(dot(n, l), 0.0); if (nl <= 0.0) { return o; }
  let m = g0.metal;
  let d = min(g0.albedo * ((1.0 - m) * nl / LT_PI), o);
  let s = max(o - d, vec3f(0));
  //                                                                                   
  let matte = smoothstep(0.2, 0.55, g0.rough);
  let keep = mix(1.0, A.x, matte);
  let sd = s * keep; let cap = 0.02 + 0.6 * ltLum(d);
  let sdl = ltLum(sd); let sdc = sd * mix(1.0, 1.0 / (1.0 + sdl / cap), (1.0 - keep) * matte);
  let form = mix(1.0, 0.55 + 0.6 * smoothstep(0.05, 0.75, nl), C.w);
  //                                                                          
  let nt = normalize(n + fnVar * C.x);
  let h = normalize(l + v); let nh = max(dot(nt, h), 0.0);
  let r = clamp(g0.rough, 0.15, 0.9); let al = r * r; let a2 = al * al; let dd = nh * nh * (a2 - 1.0) + 1.0;
  let lobe = a2 / (LT_PI * dd * dd) * 0.25 / max(max(nl, dot(n, v)), 0.25) * nl;
  let sm = (s * 0.5 + g0.albedo * (min(lobe, 12.0) * 0.5)) * B.y * (1.0 + B.w * fnVar.y);
  let w = C.y; return fnTint(d * A.y * form + mix(sdc, sm, m), vec3f(1.0 + w, 1.0, 1.0 - w * 1.3));
}
fn fnEnv(g0: G, env: vec3f) -> vec3f {
  let B = ltU.grpC[${S1}]; let C = ltU.grpC[${S2}];
  let R = reflect(-g0.V, normalize(g0.n + fnVar * C.x));
  //                                                                     
  let side = smoothstep(-0.3, 0.8, dot(R, ltU.sun.xyz));
  let k = mix(B.z, 1.0, side) * (1.0 + B.w * fnVar.z);
  return env * mix(mix(1.0, ltU.grpC[${S0}].x, 0.5), min(k, 1.15), g0.metal);
}
fn fnCool(c: vec3f) -> vec3f {
  let k = ltU.grpC[${S2}].z; let mx = ltMax(c); let ch = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-6);
  return fnTint(c, mix(vec3f(1), vec3f(1.0 - k, 1.0 - k * 0.1, 1.0 + k * 1.4), 1.0 - smoothstep(0.5, 0.9, ch)));
}
`;
/*                                                   */
export function finishHooks(src, config) {
  if (!finishOn(config)) return src;
  const a = 'fn hkBegin(px: vec2i) { hkG = g_load(px); hkG.rough = clamp(hkG.rough * ltF.k1.z, 0.0, 1.0); }';
  const b = 'fn hkDirect(n: vec3f, v: vec3f, l: vec3f, a: f32, lr: f32) -> vec3f {';
  const c =
    'fn hkIndirect(E: vec3f, env: vec3f, ao: f32) -> vec3f { var g = hkG; g.occl = ao; return of_ambient(g, g.V, E, env * ltF.k1.w); }';
  if (![a, b, c].every((x) => src.includes(x))) return src;
  return src
    .replace(a, () => CODE + a.replace(' }', ' fnBegin(); }'))
    .replace(
      b,
      () =>
        'fn hkDirect(n: vec3f, v: vec3f, l: vec3f, a: f32, lr: f32) -> vec3f { let o = fnDirect0(n, v, l, a, lr); if (lr < 0.01 && fnOn()) { return min(fnDirect(hkG, o, v, l), vec3f(200.0)); } return o; }\nfn fnDirect0(n: vec3f, v: vec3f, l: vec3f, a: f32, lr: f32) -> vec3f {',
    )
    .replace(
      c,
      () =>
        'fn hkIndirect(E: vec3f, env: vec3f, ao: f32) -> vec3f { var g = hkG; g.occl = ao; if (fnOn()) { return fnCool(of_ambient(g, g.V, E, fnEnv(g, env) * ltF.k1.w)); } return of_ambient(g, g.V, E, env * ltF.k1.w); }',
    );
}

const f4 = (x) => (+x).toFixed(4);
export function finishGrade(src, config) {
  if (!finishOn(config)) return src;
  const head = 'fn of_grade(c0: vec3f, uv: vec2f, p0: vec4f) -> vec3f {';
  if (!src.includes(head)) return src;
  const g = obj(setting(config)),
    K = (n) => f4(g[n] ?? GRADE_K[n]);
  return (
    src.replace(head, 'fn fnGrade0(c0: vec3f, uv: vec2f, p0: vec4f) -> vec3f {') +
    /* wgsl */ `
${head}
  let q = floor(max(p0.z, 0.0) / 16.0);
  if (q < 1.0) { return fnGrade0(c0, uv, p0); }
  let k = q / 40.0;
  let o = fnGrade0(c0, uv, vec4f(p0.xy, p0.z - q * 16.0, p0.w));
  let mx = max(o.r, max(o.g, o.b)); let mn = min(o.r, min(o.g, o.b)); let ch = (mx - mn) / max(mx, 1e-3);
  let neutral = 1.0 - smoothstep(0.25, 0.6, ch);
  var y = grL(o);
  let bp = ${K('black')} * k;
  var y2 = max(y - bp, 0.0) / (1.0 - bp);
  //                  
  let cv = ${K('contrast')} * k * mix(0.5, 1.0, neutral);
  y2 = clamp(y2 + cv * (y2 - 0.4) * y2 * (1.0 - y2) * 3.0, 0.0, 1.0);
  let t = smoothstep(0.55, 1.0, y2);
  y2 = min(y2 + ${K('white')} * k * neutral * t * (1.0 - 0.5 * t), 1.0);
  var c = o * (y2 / max(y, 1e-4));
  let sp = ${K('split')} * k * neutral;
  let tn = mix(vec3f(1.0 - sp, 1.0, 1.0 + sp * 1.3), vec3f(1.0 + sp * 0.6, 1.0, 1.0 - sp * 0.8), smoothstep(0.15, 0.7, y2));
  c *= tn / grL(tn);
  let vib = 1.0 + (${K('sat')} - 1.0) * k * (1.0 - ch);
  c = max(y2 + (c - y2) * vib, vec3f(0));
  return clamp(c, vec3f(0), vec3f(1));
}
`
  );
}
export function finishParams(p, f, config, shaped, shot) {
  if (!finishOn(config)) return p;
  const F = finishFor(config, f?.shot || shot, shaped);
  if (!F || !(F.grade > 0.02)) return p;
  const q = Math.max(1, Math.min(120, Math.round(F.grade * 40)));
  return [p[0], p[1], p[2] + q * 16, p[3]];
}
