import { FISH_WATER_WGSL } from '../../water/fishwater.js';

export const KNOBS = {
  level: 0.22,
  spread: 0.6,
  flash: 0.25,
  flashAt: 0.9,
  backlit: 0.4,
  occ: 0.5,
  pig: 0.0,
  hold: 0.8,
  mirror: 1.0,
  grad: 0.45,
  vert: 0.75,
  knee: 1.4,
  fill: 0.2,
  form: 1.0,
  sweep: 0.5,
  hue: 0.4,
  split: 0.0,
  spark: 0.35,
  patch: 1.0,
  small: 0.01,
  rare: 0.0,
  vary: 0.14,
  amp: 1.1,
  twist: 0.2,
  finOp: 1.0,
  scale: 0.35,
  deep: 1.0,
  glint: 0.15,
  field: 0.35,
  ceil: 0.6,
  floor: -1.3,
  sat: 0.8,
  stretch: 0.5,
  phys: 0.5,
};
export const KNOB_NAMES = Object.keys(KNOBS);
const KN = Math.ceil(KNOB_NAMES.length / 4);
const KNOB_WGSL =
  `struct Knobs { v: array<vec4f, ${KN}> };\n` +
  KNOB_NAMES.map((k, i) => `fn K_${k}() -> f32 { return knobs.v[${i >> 2}][${i & 3}]; }`).join('\n') +
  '\n';

const COMMON =
  KNOB_WGSL +
  `
struct XtrFish {
  pos: vec4f,   //
  fwd: vec4f,   //
  anim: vec4f,  //
  misc: vec4f,  //
  look: vec4f,  //
};
struct XtrForm { pect: vec4f, pf: vec4f, dim: vec4f, ext: vec4f };
struct XtrLight { sun: vec4f, up: vec4f, dn: vec4f, back: vec4f, gain: vec4f, env: vec4f };
const LW8 = vec3f(0.2126, 0.7152, 0.0722);
fn nz8(v: vec3f, f: vec3f) -> vec3f { let l = dot(v, v); return select(f, v * inverseSqrt(max(l, 1e-20)), l > 1e-12); }
fn sq8(x: f32) -> f32 { return x * x; }
struct Fr8 { X: vec3f, Y: vec3f, Z: vec3f };
fn frame8(f: vec4f) -> Fr8 {
  let Z = nz8(f.xyz, vec3f(0.0, 0.0, 1.0));
  let X = nz8(cross(vec3f(0.0, 1.0, 0.0), Z), vec3f(1.0, 0.0, 0.0));
  let Y = cross(Z, X);
  let c = cos(f.w); let s = sin(f.w);
  return Fr8(X * c + Y * s, Y * c - X * s, Z);
}
`;

const DEFORM = `
struct D8 { p: vec3f, n: vec3f, lat: vec3f, tan: vec3f };
fn wave8(s: f32, ph: f32, k: f32) -> vec2f {
  //
  let e = (0.05 - 0.13 * s + 0.28 * s * s) * 0.5;
  let de = (-0.13 + 0.56 * s) * 0.5;
  let a = ph - k * s;
  return vec2f(e * sin(a) - 0.012 * sin(ph - 2.2), de * sin(a) - e * k * cos(a));
}
fn deform8(p0: vec3f, n0: vec3f, a: vec4f, b: vec4f, F: XtrFish, fm: XtrForm) -> D8 {
  var p = p0; var n = n0;
  let part = a.w; let flex = a.z; let s = a.x;
  //
  let dv = 1.0 + K_vary() * (F.look.w * 2.0 - 1.0);
  //
  let pk = floor(F.misc.w / 4.0);
  let st8 = select(0.0, pk / 100.0 - 0.5, pk > 0.5) * K_stretch();
  let E8 = F.misc.w - pk * 4.0;
  p.z *= 1.0 + st8; p.y *= 1.0 - 0.6 * st8; p.x *= 1.0 - 0.6 * st8;
  p.y *= K_deep() * dv; p.x *= mix(1.0, dv, 0.6) * (0.94 + 0.12 * fract(F.misc.y * 13.7));
  let amp = min(F.anim.y, 1.3) * K_amp() * fm.ext.z * (0.85 + 0.3 * fract(F.misc.y * 11.3)) * mix(1.2, 0.95, smoothstep(60.0, 200.0, F.misc.z));
  if (part > 4.5) {
    p.x += 0.06 * flex * flex * sin(F.anim.x * 0.5 - flex * 3.0 + F.misc.y * 6.0);
    p.y += 0.015 * flex * sin(F.anim.w - flex * 2.0);
  } else if (part > 3.5) {
    let sd = b.z; let base = vec3f(fm.pect.x * sd, fm.pect.y * K_deep() * dv, fm.pect.z);
    var q = p - base;
    let E = clamp(E8, 0.0, 1.0);
    let ph = F.anim.w + select(0.0, 2.4, sd < 0.0) - flex;
    let sw = 0.12 + E * (0.55 + 0.5 * sin(ph));
    let c = cos(sw); let sn = sin(sw);
    let back = -q.z;
    q = vec3f(sd * (back * sn) + q.x * c, q.y + E * 0.25 * back * cos(ph), -back * c);
    p = base + q;
    n = nz8(vec3f(sd * c, 0.3, -sn), n);
  } else if (part > 0.5) {
    //
    if (part < 1.5) { p.z -= (fract(F.misc.y * 7.31) - 0.5) * 0.05 * flex; }
    else { p.x += (0.012 + fm.ext.y * 0.04) * flex * sin(F.anim.x - s * 14.0); }
  }
  let lag = select(0.0, 0.8 * flex, part > 0.5 && part < 3.5);
  var w = wave8(s, F.anim.x - lag, 6.3 * (0.85 + 0.3 * fract(F.misc.y * 17.9))) * amp;
  //
  let tw = K_twist() * min(amp, 1.6) * s * s * sin(F.anim.x - 5.0 * s - 1.0);
  let ct = cos(tw); let st = sin(tw);
  p = vec3f(p.x * ct - p.y * st, p.x * st + p.y * ct, p.z);
  n = vec3f(n.x * ct - n.y * st, n.x * st + n.y * ct, n.z);
  //
  let k0 = F.anim.z * F.pos.w;
  let k = 0.6 * tanh(clamp(k0 / 0.6, -4.0, 4.0));
  let d = p.z - 0.15;
  let ang = k * d; let ca = cos(ang); let sa = sin(ang);
  var sx = 0.5 * k * d * d; var sz = d;
  if (abs(k) > 1e-3) { sx = (1.0 - ca) / k; sz = sa / k; }
  let slope = clamp(-w.y, -1.2, 1.2);
  let shrink = inverseSqrt(1.0 + 0.5 * slope * slope);
  let cw = inverseSqrt(1.0 + slope * slope); let sw = slope * cw;
  let lx = w.x + p.x * cw; let lz = -p.x * sw;
  let c2 = ca * cw - sa * sw; let s2 = sa * cw + ca * sw;
  return D8(vec3f(sx * shrink + ca * lx + sa * lz, p.y, sz * shrink - sa * lx + ca * lz + 0.15), vec3f(n.x * c2 + n.z * s2, n.y, -n.x * s2 + n.z * c2), vec3f(c2, 0.0, -s2), vec3f(s2, 0.0, c2));
}
`;

const MODEL = `
//
//
fn field8(env: vec3f, sky: vec3f, e: f32, k: f32) -> vec3f {
  let g = exp(k * clamp(e, -0.8, 1.0));
  let gg = g / (1.0 + 0.12 * g) * 1.12;
  return mix(env, sky, clamp(e * 1.4, 0.0, 0.8)) * gg;
}
fn diffuse8(alb: vec3f, N: vec3f, h: f32, sun: vec3f, up: vec3f, dn: vec3f) -> vec3f {
  let L = frame.sunDir.xyz;
  let nl = max((dot(N, L) + 0.25) / 1.5625, 0.0);
  let t = clamp(0.5 + 0.5 * N.y * 0.9 + 0.22 * h * K_form(), 0.0, 1.0);
  let amb = mix(dn, up, t) * mix(1.0, mix(0.55, 1.25, t), K_form());
  return alb * (sun * nl + amb + sun * K_fill() * (0.4 + 0.6 * t)) / PI;
}
`;

export const LIGHT_WGSL =
  COMMON +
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
  let o = frame.camPos.xyz;
  var dv = p - o; let r = max(length(dv), 1e-3); dv /= r;
  let fr = frame8(F.fwd);
  let vis = 0.5 * (sunShadow(p + L * (0.02 + 0.25 * len) + fr.Z * 0.25 * len, L) + sunShadow(p + L * (0.02 + 0.25 * len) - fr.Z * 0.25 * len, L));
  let caus = clamp(volumeCaustic(p), 0.6, 1.6);
  let occ = clamp(F.look.y, 0.0, 1.0);
  let sun0 = sunIrradiance(p);
  let up = ambientIrradiance(p, vec3f(0.0, 1.0, 0.0));
  let dn = ambientIrradiance(p, vec3f(0.0, -1.0, 0.0));

  //
  let FW = wFishAt(p);
  let back = FW.xyz;
  let lb = max(dot(back, LW8), 1e-4);

  //
  let hz = nz8(vec3f(dv.x, 0.0, dv.z), vec3f(0.0, 0.0, 1.0));
  let side = ambientIrradiance(p, nz8(vec3f(-dv.x, 0.0, -dv.z), vec3f(1.0, 0.0, 0.0))) / PI;
  let ls = max(dot(side, LW8), 1e-4);
  let wh = clamp(back / lb, vec3f(0.3), vec3f(2.2));
  let envL = mix(ls, lb, 0.5);
  let env = mix(side / ls, wh / max(dot(wh, LW8), 1e-3), K_hue()) * envL;

  let sgn = clamp(dot(fr.X, -dv) * 4.0, -1.0, 1.0);
  let Nf = fr.X * sgn;
  let az = nz8(vec3f(L.x, 0.0, L.z), vec3f(1.0, 0.0, 0.0));
  let toward = dot(hz, az);
  let facing = dot(Nf, az) + toward * 0.85;
  let climb = clamp(Nf.y * 5.0, -1.2, 1.6);
  let Q = p * 1.7 * K_patch();
  let field = 0.6 * sin(Q.x * 1.3 + 1.1 * sin(Q.z * 0.9)) + 0.6 * sin(Q.z * 1.6 + Q.y * 1.9 + 0.7 * sin(Q.x * 0.8));
  let own = F.look.z * 2.0 - 1.0;
  let silver = fm.dim.z;
  let sun = sun0 * vis * mix(1.0, caus, 0.5) * (1.0 - 0.6 * occ);
  let upO = up * (1.0 - 0.35 * occ);

  //
  let alb = vec3f(fm.dim.w);
  let Nm = nz8(Nf + vec3f(0.0, 0.1, 0.0), vec3f(0.0, 1.0, 0.0));
  let nomD = diffuse8(alb, Nm, 0.0, sun, upO, dn);
  let nomM = field8(env, env, 0.0, 2.5) * 0.75 * K_mirror();
  let nom = max(mix(nomD, nomM, silver), vec3f(1e-4));

  //
  //
  let ln = max(dot(nom, LW8), 1e-5);
  let c = log2(0.2 + 0.8 * ln / lb);

  //
  let Rf = reflect(dv, nz8(Nf, -dv));
  let dirK = clamp(log2(max(dot(backgroundRadiance(Rf), LW8), 1e-5) / max(dot(backgroundRadiance(dv), LW8), 1e-5)), -1.5, 1.5);
  let drive0 = 0.7 * facing + 0.7 * climb + K_field() * field + 0.6 * own + 0.12 * sin(F.anim.x);
  //
  let drive = mix(tanh(drive0), tanh(3.0 * drive0), K_split());
  //
  let jit = vec3f(fract(F.misc.y * 3.3) - 0.5, fract(F.misc.y * 9.1) - 0.5, fract(F.misc.y * 5.9) - 0.5) * 0.25;
  let Hv = nz8(L - dv, L);
  let Nm2 = nz8(Nf + fr.Y * 0.45 + jit + fr.Z * 0.12 * sin(F.anim.x), Nf);
  let merit = dot(Nm2, Hv) + 0.25 * clamp(F.look.x, 0.0, 1.0) + 0.04 * field;
  let fl = smoothstep(K_flashAt(), K_flashAt() + 0.06, merit) * vis * (1.0 - occ) * smoothstep(0.3, 0.6, silver) * step(K_rare(), fract(F.misc.y * 11.3));
  let bl = smoothstep(0.25, 0.65, dv.y + 0.05 * toward);
  let below = smoothstep(0.1, 0.6, -dv.y);
  var goal = mix(c + K_pig(), K_level(), K_hold() * mix(0.5, 1.0, silver));
  goal += K_spread() * drive * mix(0.6, 1.0, silver) + K_phys() * dirK * silver * 0.5;
  goal -= K_backlit() * bl;
  goal += 0.3 * below;
  goal -= K_occ() * occ;
  goal -= 0.35 * (1.0 - vis);
  goal += F.look.x + fm.ext.w;
  goal += K_spark() * K_flash() * fl;
  //
  let hi = K_ceil() + max(0.6, K_spark() * K_flash()) * fl;
  let lo8 = mix(max(K_floor(), -1.5), K_floor(), smoothstep(3.0, 8.0, r));
  if (goal > 0.0) { goal = hi * tanh(goal / hi); } else { goal = lo8 * tanh(goal / lo8); }
  //
  let g8 = goal * mix(1.0, wFishK().y, smoothstep(6.0, 14.0, r));
  let own8 = max(1.0 + (exp2(g8) - 1.0) / 0.8, 0.03);
  let gain = exp2(clamp(log2(own8 * lb / ln), -6.0, 5.0));
  //
  let sm = clamp(log(0.5 / max(0.5 * fm.dim.y * len, 0.005)) / log(50.0), 0.0, 1.0);
  let veil = 1.0 - exp(-K_small() * sm * max(r - 3.0, 0.0));
  lights[g.x] = XtrLight(vec4f(sun, vis), vec4f(upO, min(veil, 0.85)), vec4f(dn, 0.0), vec4f(back, dot(nom, LW8)), vec4f(gain, fl, facing, climb), vec4f(env, occ));
}
`;

export const DRAW_WGSL =
  COMMON +
  DEFORM +
  MODEL +
  `
@group(2) @binding(0) var<storage, read> fishes: array<XtrFish>;
@group(2) @binding(1) var<storage, read> forms: array<XtrForm>;
@group(2) @binding(2) var<storage, read> lights: array<XtrLight>;
@group(2) @binding(3) var<uniform> knobs: Knobs;
@group(2) @binding(4) var texA: texture_2d_array<f32>;
@group(2) @binding(5) var texB: texture_2d_array<f32>;

struct O8 {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) wpos: vec3f,
  @location(1) @interpolate(perspective, centroid) nrm: vec3f,
  @location(2) @interpolate(perspective, centroid) uvh: vec4f,   //
  @location(3) @interpolate(perspective, centroid) lat: vec3f,
  @location(4) @interpolate(perspective, centroid) tan: vec3f,
  @location(5) @interpolate(flat) id: vec2u,
};
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec4f, @location(3) b: vec4f, @builtin(instance_index) ii: u32) -> O8 {
  let F = fishes[ii];
  let fi = u32(F.misc.x);
  let D = deform8(p, n, a, b, F, forms[fi]);
  let fr = frame8(F.fwd);
  var o: O8;
  o.wpos = F.pos.xyz + (fr.X * D.p.x + fr.Y * D.p.y + fr.Z * D.p.z) * F.pos.w;
  o.clip = frame.viewProj * vec4f(o.wpos, 1.0);
  o.nrm = fr.X * D.n.x + fr.Y * D.n.y + fr.Z * D.n.z;
  o.lat = fr.X * D.lat.x + fr.Z * D.lat.z;
  o.tan = fr.X * D.tan.x + fr.Z * D.tan.z;
  o.uvh = vec4f(a.x, 0.5 - p.y / (2.0 * forms[fi].ext.x), a.y, a.z);
  o.id = vec2u(ii, u32(a.w));
  return o;
}

fn shade8(i: O8, A: vec4f, B: vec4f) -> vec4f {
  let F = fishes[i.id.x];
  let fi = i32(F.misc.x);
  let uv = clamp(i.uvh.xy, vec2f(0.002), vec2f(0.998));
  let Lt = lights[i.id.x];
  let fm = forms[fi];
  let part = i.id.y;
  let toEye = frame.camPos.xyz - i.wpos;
  let r = length(toEye);
  let V = toEye / max(r, 1e-4);
  let L = frame.sunDir.xyz;
  let lat = nz8(i.lat, vec3f(1.0, 0.0, 0.0));
  let tan = nz8(i.tan, vec3f(0.0, 0.0, 1.0));
  let upB = cross(tan, lat);
  let sg = select(-1.0, 1.0, dot(lat, V) >= 0.0);
  let Nv = lat * sg;
  var N = nz8(i.nrm, Nv);
  let h = clamp(i.uvh.z, -1.0, 1.0);
  let u = uv.x / fm.dim.x;
  let px = F.misc.z;
  var alb = A.rgb * A.rgb;
  var silver = A.a;
  var op = 1.0;
  if (part == 4u) { alb = fm.pf.rgb; op = fm.pf.a * mix(1.0, 0.5, i.uvh.w); silver = 0.0; }
  else if (part == 5u) { alb = vec3f(0.44, 0.45, 0.45); silver = 0.0; }
  else if (part > 0u) { op = B.z; }
  let tr = F.look.z - 0.5; let tr2 = fract(F.misc.y * 5.17) - 0.5;
  alb *= vec3f(1.0 + 0.2 * tr2, 1.0 + 0.08 * (fract(F.misc.y * 3.9) - 0.5), 1.0 - 0.2 * tr2) * (1.0 + 0.25 * tr);
  let al = dot(alb, LW8);
  //
  alb = max(mix(vec3f(al), alb, K_sat()), vec3f(0.0));
  let back = Lt.back.xyz; let nomL = Lt.back.w;
  let env = Lt.env.xyz;
  let skyH = mix(env / max(dot(env, LW8), 1e-5), vec3f(0.6, 1.07, 1.2), 0.6) * dot(env, LW8);
  var col: vec3f;
  var glint = vec3f(0.0);
  if (part == 0u) {
    if (dot(N, V) < -0.3) { N = -N; }
    let near = smoothstep(60.0, 160.0, px);
    let tl = (B.xy - 0.5) * 2.0 * K_scale() * near;
    let Ns = nz8(N - tan * tl.x * 0.5 + upB * tl.y * 0.5, N);
    let hh = h * clamp(upB.y, -1.0, 1.0);
    col = diffuse8(alb, Ns, hh, Lt.sun.xyz, Lt.up.xyz, Lt.dn.xyz);
    let own = (fract(F.misc.y * 7.13) - 0.5) * 0.08;
    let flankW = smoothstep(0.1, 0.5, abs(dot(N, lat)));
    let Np = nz8(mix(Ns, Nv, K_vert() * flankW) + upB * (0.25 * h * K_grad() + own) + tan * ((0.4 - u) * 0.3), Ns);
    let R = reflect(-V, Np);
    let e = R.y + V.y * mix(0.5, 1.0, K_vert());
    var m = field8(env, skyH, e * K_grad() + 0.08 * Lt.gain.z, 2.4);
    let H = nz8(V + nz8(L + Nv * 0.7, L), Ns);
    let sw = exp(-sq8((dot(Np, tan) - dot(H, tan) * 0.6 - tr * 0.3) / 0.25)) * exp(-sq8((h - 0.1) / 0.6));
    m *= (1.0 + K_sweep() * sw * Lt.sun.w) * K_mirror() * (1.0 - 0.4 * Lt.env.w);
    if (near > 0.0 && K_glint() > 0.0) {
      //
      let cell = floor(vec2f(uv.x * 60.0, uv.y * 40.0)) + floor(F.misc.y * 97.0);
      let ang = floor((dot(Np, tan) + dot(V, upB)) * 14.0);
      let on = step(0.94, hash12(cell + ang * 3.1));
      m *= 1.0 + K_glint() * near * on * Lt.sun.w;
    }
    let F0 = mix(vec3f(0.8), alb / max(max(alb.r, max(alb.g, alb.b)), 0.05) * 0.85, 0.5);
    let cosT = clamp(dot(Np, V), 0.0, 1.0);
    let refl = F0 * mix(0.72, 1.0, smoothstep(0.3, 0.85, cosT));
    col = col * (1.0 - silver * 0.8) + m * refl * silver;
    let rim = pow(1.0 - clamp(dot(Ns, V), 0.0, 1.0), 3.0);
    col += (1.0 - silver) * env * (0.08 * rim + 0.05 * sw) * smoothstep(-0.3, 0.6, hh);
    //
    let u0 = 0.42 + 0.25 * dot(V, tan) + 0.1 * tr;
    let spot = exp(-sq8((u - u0) / 0.2) - sq8((h - 0.1) / 0.4));
    glint = skyH / max(dot(skyH, LW8), 1e-5) * (nomL * 3.0 * K_flash() * Lt.gain.y * spot * silver);
  } else {
    op = clamp(op * K_finOp(), 0.0, 1.0);
    let amb = mix(Lt.dn.xyz, Lt.up.xyz, 0.55);
    col = alb * (amb + Lt.sun.xyz * (0.2 + 0.3 * abs(dot(Nv, L)) + K_fill())) / PI;
    col += alb * alb * Lt.sun.xyz * (0.3 * pow(max(dot(V, -L), 0.0), 2.0)) / PI;
    col += env * silver * 0.6;
  }
  let l = dot(col, LW8);
  let kn = nomL * K_knee();
  let ex = max(l - kn, 0.0);
  col *= (min(l, kn) + ex / (1.0 + ex / max(kn, 1e-4))) / max(l, 1e-6);
  col = (col + glint) * Lt.gain.x;
  col = mix(col, back, Lt.up.w);
  return vec4f(clamp(col, vec3f(0.0), vec3f(32.0)), op);
}
@fragment fn fs(i: O8) -> @location(0) vec4f {
  let fi = i32(fishes[i.id.x].misc.x);
  let uv = clamp(i.uvh.xy, vec2f(0.002), vec2f(0.998));
  let c = shade8(i, textureSample(texA, linearClamp, uv, fi), textureSample(texB, linearClamp, uv, fi));
  //
  return vec4f(applyMedium(mix(lights[i.id.x].back.xyz, c.rgb, mix(0.5, 1.0, c.a)), i.wpos), 1.0);
}
@fragment fn fsFin(i: O8) -> @location(0) vec4f {
  let fi = i32(fishes[i.id.x].misc.x);
  let uv = clamp(i.uvh.xy, vec2f(0.002), vec2f(0.998));
  let c = shade8(i, textureSample(texA, linearClamp, uv, fi), textureSample(texB, linearClamp, uv, fi));
  return vec4f(applyMediumForward(c.rgb, i.wpos) * c.a, c.a);
}
`;

export const SHADOW_WGSL =
  COMMON +
  DEFORM +
  `
@group(1) @binding(0) var<storage, read> fishes: array<XtrFish>;
@group(1) @binding(1) var<storage, read> forms: array<XtrForm>;
@group(1) @binding(3) var<uniform> knobs: Knobs;
@vertex fn vsShadow(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec4f, @location(3) b: vec4f, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let F = fishes[ii];
  let D = deform8(p, n, a, b, F, forms[u32(F.misc.x)]);
  let fr = frame8(F.fwd);
  return shadowView.viewProj * vec4f(F.pos.xyz + (fr.X * D.p.x + fr.Y * D.p.y + fr.Z * D.p.z) * F.pos.w, 1.0);
}
`;

export { COMMON as COMMON8, DEFORM as DEFORM8 };
