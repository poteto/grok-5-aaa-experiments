import { COMMON8, DEFORM8, DRAW_WGSL } from './xtr-draw.wgsl.js';
import { FISH_WATER_WGSL } from '../../water/fishwater.js';

export const SKIN = {
  on: 1,
  gain: 1.2,
  sun: 0.14,
  mirror: 1.1,
  tilt: 3.8,
  glint: 1.2,
  rare: 0.85,
  occ: 0.65,
  knee: 1.6,
  sat: 0.8,
  roll: 0.12,
  fill: 0.05,
  diff: 1.8,
  deep: 1.1,
  vary: 0.14,
  tone: 0.25,
  grey: 0.55,
  around: 0.7,
  form: 0.42,
  fin: 1.15,
};

export const skinKnobs = (o = {}) => {
  const k = { ...SKIN, ...o };
  return {
    level: k.gain,
    spread: k.sun,
    mirror: k.mirror,
    grad: k.tilt,
    flash: k.glint,
    rare: k.rare,
    occ: k.occ,
    knee: k.knee,
    sat: k.sat,
    split: k.roll,
    fill: k.fill,
    form: k.diff,
    deep: k.deep,
    vary: k.vary,
    field: k.tone,
    hue: k.grey,
    hold: k.around,
    sweep: k.form,
    finOp: k.fin,
  };
};

const MODEL = `
//
fn water8(env: vec3f, e: f32) -> vec3f {
  let g = exp(K_grad() * clamp(e, -0.7, 0.8));
  return env * (g / (1.0 + 0.15 * g) * 1.15);
}
fn amb8(N: vec3f, up: vec3f, side: vec3f, dn: vec3f) -> vec3f {
  return select(mix(side, dn, -N.y), mix(side, up, N.y), N.y > 0.0);
}
`;

export const SKIN_LIGHT_WGSL =
  COMMON8 +
  MODEL +
  FISH_WATER_WGSL +
  `
@group(2) @binding(0) var<storage, read> fishes: array<XtrFish>;
@group(2) @binding(1) var<storage, read> forms: array<XtrForm>;
@group(2) @binding(2) var<storage, read_write> lights: array<XtrLight>;
@group(2) @binding(3) var<uniform> knobs: Knobs;
@group(2) @binding(4) var<uniform> cnt: vec4u;

@compute @workgroup_size(64) fn cs(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= cnt.x) { return; }
  let F = fishes[g.x];
  let fm = forms[u32(F.misc.x)];
  let p = F.pos.xyz; let len = F.pos.w;
  let L = frame.sunDir.xyz;
  let fr = frame8(F.fwd);
  let vis = sunShadow(p + L * (0.05 + 0.3 * len), L);
  let occ = clamp(F.look.y, 0.0, 1.0) * K_occ();
  let caus = clamp(volumeCaustic(p), 0.7, 1.4);
  let sun = sunIrradiance(p) * vis * mix(1.0, caus, 0.4) * (1.0 - occ);
  let up = ambientIrradiance(p, vec3f(0.0, 1.0, 0.0)) * (1.0 - 0.8 * occ);
  let dn = ambientIrradiance(p, vec3f(0.0, -1.0, 0.0)) * (1.0 - 0.4 * occ);
  let side = ambientIrradiance(p, nz8(vec3f(fr.X.x, 0.0, fr.X.z), vec3f(1.0, 0.0, 0.0)));
  //
  let V = nz8(frame.camPos.xyz - p, vec3f(0.0, 0.0, 1.0));
  let Nf = fr.X * select(-1.0, 1.0, dot(fr.X, V) >= 0.0);
  let jit = vec3f(fract(F.misc.y * 3.3) - 0.5, fract(F.misc.y * 9.1) - 0.5, fract(F.misc.y * 5.9) - 0.5) * 0.3;
  let Nm = nz8(Nf + fr.Y * 0.5 + jit + fr.Z * 0.15 * sin(F.anim.x), Nf);
  let sc = dot(Nm, nz8(L + V, L)) + 0.1 * clamp(F.look.x, 0.0, 1.0);
  let fl = smoothstep(0.87, 0.93, sc) * vis * (1.0 - occ) * smoothstep(0.3, 0.6, fm.dim.z) * step(K_rare(), fract(F.misc.y * 11.3));
  //
  let FW = wFishAt(p).xyz;
  let lb = clamp(dot(FW, LW8), 0.05, 0.8);
  let ls = max(dot(side, LW8) / PI, 1e-4);
  let lvl = exp(mix(log(ls), log(lb), K_hold()));
  let wh = clamp(FW / max(dot(FW, LW8), 1e-4), vec3f(0.4), vec3f(1.8));
  let hue = mix(vec3f(1.0), wh / dot(wh, LW8), K_hue());
  let tone = 1.0 + K_field() * (F.look.z * 2.0 - 1.0) * 1.4;
  let k = lvl / ls;
  let env = hue * lvl * (1.0 - 0.75 * occ);
  lights[g.x] = XtrLight(vec4f(sun * hue, vis), vec4f(up * hue * k, 0.0), vec4f(dn * hue * k, 0.0), vec4f(FW, lvl), vec4f(K_level() * tone, fl, 0.0, 0.0), vec4f(env, occ));
}
`;

const VERT = DRAW_WGSL.slice(
  DRAW_WGSL.indexOf('@group(2) @binding(0) var<storage, read> fishes', DRAW_WGSL.indexOf('fn deform8')),
  DRAW_WGSL.indexOf('fn shade8'),
);

export const SKIN_DRAW_WGSL =
  COMMON8 +
  DEFORM8 +
  MODEL +
  VERT +
  `
fn shade8(i: O8, A: vec4f, B: vec4f) -> vec4f {
  let F = fishes[i.id.x];
  let fi = i32(F.misc.x);
  let uv = clamp(i.uvh.xy, vec2f(0.002), vec2f(0.998));
  let Lt = lights[i.id.x];
  let fm = forms[fi];
  let part = i.id.y;
  let V = nz8(frame.camPos.xyz - i.wpos, vec3f(0.0, 0.0, 1.0));
  let L = frame.sunDir.xyz;
  let lat = nz8(i.lat, vec3f(1.0, 0.0, 0.0));
  let tan = nz8(i.tan, vec3f(0.0, 0.0, 1.0));
  let upB = cross(tan, lat);
  let Nv = lat * select(-1.0, 1.0, dot(lat, V) >= 0.0);
  var N = nz8(i.nrm, Nv);
  let h = clamp(i.uvh.z, -1.0, 1.0);
  let u = uv.x / fm.dim.x;
  var alb = A.rgb * A.rgb;
  var silver = A.a;
  var op = 1.0;
  if (part == 4u) { alb = fm.pf.rgb; op = fm.pf.a * mix(1.0, 0.5, i.uvh.w); silver = 0.0; }
  else if (part == 5u) { alb = vec3f(0.44, 0.45, 0.45); silver = 0.0; }
  else if (part > 0u) { op = B.z; }
  let tr = F.look.z - 0.5;
  let tr2 = fract(F.misc.y * 5.17) - 0.5;
  alb *= vec3f(1.0 + 0.16 * tr2, 1.0, 1.0 - 0.16 * tr2);
  alb = max(mix(vec3f(dot(alb, LW8)), alb, K_sat()), vec3f(0.0));
  let sun = Lt.sun.xyz; let env = Lt.env.xyz; let side = env * PI;
  var col: vec3f; var glint = vec3f(0.0);
  if (part == 0u) {
    if (dot(N, V) < -0.3) { N = -N; }
    let near = smoothstep(50.0, 140.0, F.misc.z);
    let tl = (B.xy - 0.5) * 2.0 * K_scale() * near;
    let Ns = nz8(N - tan * tl.x * 0.5 + upB * tl.y * 0.5, N);
    let nl = dot(Ns, L);
    let key = max((nl + 0.3) / 1.3, 0.0);
    let amb = amb8(Ns, Lt.up.xyz, side, Lt.dn.xyz);
    col = alb * (amb * K_form() + sun * (K_spread() * key * key + K_fill() * (0.5 + 0.5 * nl))) / PI;
    //
    let own = (fract(F.misc.y * 7.13) - 0.5) * 2.0 * K_split();
    let flankW = smoothstep(0.1, 0.5, abs(dot(N, lat)));
    let Np = nz8(mix(Ns, Nv, 0.65 * flankW) + upB * (K_sweep() * h + own) + tan * ((0.4 - u) * 0.4), Ns);
    let R = reflect(-V, Np);
    //
    let e = R.y + V.y * 0.85;
    let F0 = mix(vec3f(0.85), alb / max(max(alb.r, max(alb.g, alb.b)), 0.05) * 0.85, 0.4);
    let cosT = clamp(dot(Np, V), 0.0, 1.0);
    //
    let H = nz8(V + nz8(L + Nv * 0.7, L), Ns);
    let sw = exp(-sq8((dot(Np, tan) - dot(H, tan) * 0.6 - tr * 0.3) / 0.25)) * exp(-sq8((h - 0.05) / 0.6));
    let m = water8(env, e) * K_mirror() * F0 * mix(0.75, 1.0, smoothstep(0.2, 0.8, cosT)) * (1.0 + 0.4 * sw * Lt.sun.w);
    col = col * (1.0 - silver * 0.85) + m * silver;
    let u0 = 0.42 + 0.25 * dot(V, tan) + 0.1 * tr;
    let spot = exp(-sq8((u - u0) / 0.2) - sq8((h - 0.1) / 0.4));
    glint = env * (3.0 * K_flash() * Lt.gain.y * spot * silver);
  } else {
    op = clamp(op * K_finOp(), 0.0, 1.0);
    col = alb * (side * K_form() * 1.2 + sun * (K_spread() * (0.2 + 0.5 * abs(dot(Nv, L))) + K_fill())) / PI;
    col += env * silver * 0.6;
  }
  col *= Lt.gain.x;
  let l = dot(col, LW8);
  let kn = K_knee() * Lt.back.w;
  let ex = max(l - kn, 0.0);
  col *= (min(l, kn) + ex / (1.0 + ex / kn)) / max(l, 1e-6);
  return vec4f(clamp(col + glint * Lt.gain.x, vec3f(0.0), vec3f(32.0)), op);
}
@fragment fn fs(i: O8) -> @location(0) vec4f {
  let fi = i32(fishes[i.id.x].misc.x);
  let uv = clamp(i.uvh.xy, vec2f(0.002), vec2f(0.998));
  let c = shade8(i, textureSample(texA, linearClamp, uv, fi), textureSample(texB, linearClamp, uv, fi));
  return vec4f(applyMedium(mix(lights[i.id.x].back.xyz, c.rgb, mix(0.5, 1.0, c.a)), i.wpos), 1.0);
}
@fragment fn fsFin(i: O8) -> @location(0) vec4f {
  let fi = i32(fishes[i.id.x].misc.x);
  let uv = clamp(i.uvh.xy, vec2f(0.002), vec2f(0.998));
  let c = shade8(i, textureSample(texA, linearClamp, uv, fi), textureSample(texB, linearClamp, uv, fi));
  return vec4f(applyMediumForward(c.rgb, i.wpos) * c.a, c.a);
}
`;
