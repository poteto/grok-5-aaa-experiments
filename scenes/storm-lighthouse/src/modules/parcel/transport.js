export const TRANSPORT_OFF = ['sea-shadow', 'sea-glint', 'sea-sss', 'sea-foamlight', 'sea-flash'];

export const TRANSPORT_SWITCH = /* wgsl */ `
fn tOff(bit: u32) -> bool { return (u32(view.clip.w) & bit) != 0u; }
`;

export const FIELD_TRANSPORT = /* wgsl */ `
fn fH(p: vec2f) -> f32 { return cA(p).y; }
fn waveCeil(p: vec2f, h: f32, L: vec3f, sp: f32) -> f32 {
  let hl = max(length(L.xz), 1e-3);
  let d = L.xz / hl; let m = max(L.y, 0.02) / hl;
  var c = h - 6.0;
  var r = max(2.0, sp * 0.8);
  for (var i = 0; i < 10; i++) {
    c = max(c, fH(p + d * r) - m * r);
    r = r * 1.38 + 1.0;
  }
  return c;
}
fn crestPath(p: vec2f, h: f32, s: vec2f, L: vec3f, sp: f32) -> vec3f {
  let Lh = normalize(L.xz + vec2f(1e-5, 0.0));
  let el = max(L.y, 0.05) / max(length(L.xz), 1e-3) + 0.06;
  let o = h - 0.7;
  var r = max(2.0, sp * 0.7); var r0 = 0.0; var g0 = 0.7;
  var len_ = -1.0;
  for (var i = 0; i < 8; i++) {
    let g = fH(p + Lh * r) - (o + el * r);
    if (g < 0.0) { len_ = mix(r0, r, g0 / max(g0 - g, 1e-4)); break; }
    r0 = r; g0 = g; r = r * 1.45 + 0.5;
  }
  var E = 0.0;
  if (len_ >= 0.0 && len_ < 40.0) {
    let q = p + Lh * max(len_, 3.0);
    let fs = cB(q).xy;
    let nE = normalize(vec3f(-fs.x, 1.0, -fs.y));
    let mu = dot(nE, L);
    E = (0.07 * log(1.0 + exp(min(mu, 3.0) / 0.07))) * smoothstep(1.5, 4.5, len_) * (1.0 - smoothstep(24.0, 40.0, len_));
  }
  let into2 = normalize(s + Lh * 0.08);
  var wid = 26.0; r = max(2.0, sp * 0.7); r0 = 0.0; g0 = 0.6;
  for (var i = 0; i < 6; i++) {
    let g = fH(p + into2 * r) - (h - 0.6);
    if (g < 0.0) { wid = mix(r0, r, g0 / max(g0 - g, 1e-4)); break; }
    r0 = r; g0 = g; r *= 1.6;
  }
  return vec3f(E, select(40.0, len_ + 0.5, len_ >= 0.0), 1.0 - smoothstep(4.0, 22.0, wid));
}
`;

export const SURFACE_TRANSPORT = /* wgsl */ `
fn skyAt(r: vec3f, rough: f32) -> vec3f {
  let up = normalize(vec3f(r.x, max(r.y, 0.02), r.z));
  return envRadiance(up, rough) * frame.keyColor.w;
}

const W_A = vec3f(0.358, 0.080, 0.115);
const W_B = vec3f(0.406, 0.418, 0.432);
const INV_N2 = 0.557;

fn smithL(mu: f32, sig: f32) -> f32 {
  let a = max(mu, 1e-3) / (1.4142 * sig * sqrt(max(1.0 - mu * mu, 1e-4)));
  if (a >= 1.6) { return 0.0; }
  return (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}
fn seaSpec(s: vec2f, V: vec3f, L: vec3f, mU: f32, mC: f32) -> f32 {
  let H = normalize(V + L);
  if (H.y < 0.05) { return 0.0; }
  let N = normalize(vec3f(-s.x, 1.0, -s.y));
  let nov = dot(N, V); let nol = dot(N, L);
  let sig = sqrt(0.5 * (mU + mC));
  let fade = smoothstep(-1.2 * sig, 0.6 * sig, min(nov, nol));
  if (fade <= 0.0) { return 0.0; }
  let ds = -H.xz / H.y - s;
  let ac = vec2f(-WIND.y, WIND.x);
  let du = dot(ds, WIND); let dc = dot(ds, ac);
  let x = du * du / mU + dc * dc / mC;
  let norm_ = 1.0 / (TAU * sqrt(mU * mC));
  let pdf = norm_ * exp(-0.5 * x);
  let c4 = H.y * H.y * H.y * H.y;
  let mv = max(nov, 0.5 * sig + 0.01); let ml = max(nol, 0.3 * sig + 0.01);
  let G = 1.0 / (1.0 + smithL(mv, sig) + smithL(ml, sig));
  let F = F_Schlick1(0.02, saturate(dot(V, H)));
  return pdf / c4 * F * G / (4.0 * mv * N.y) * fade;
}

fn glintEnv(soft: vec2f, V: vec3f, L: vec3f, width: f32, grow: f32) -> f32 {
  let H = normalize(V + L);
  let ds = -H.xz / max(H.y, 0.05) - soft;
  let vh = normalize(V.xz + 1e-5);
  let along = dot(ds, vh); let side = dot(ds, vec2f(-vh.y, vh.x));
  let r = max(width, 0.05) * 0.15 + grow;
  return exp(-0.5 * (side * side / (r * r) + along * along / (1.8 * r * r)));
}
fn fleckLayer(p: vec2f, cell: f32, lvl: i32, right: vec2f, stretch: f32, chance: f32, t: f32) -> f32 {
  let q = p / cell + f32(lvl) * 3.7;
  let base = floor(q) - 1.0;
  var acc = 0.0;
  for (var k = 0; k < 9; k++) {
    let id = base + vec2f(f32(k % 3), f32(k / 3));
    let h = pcg3(vec3u(bitcast<vec2u>(vec2i(id)), u32(lvl + 64)));
    let r = vec3f(h >> vec3u(8u)) / 16777216.0;
    let turns = 24.0 + floor(r.x * 24.0);
    let ph = t / 24.0 * turns + r.y;
    let cyc = u32(floor(ph)) % u32(turns);
    let h2 = vec3f(pcg3(vec3u(h.xy, cyc + 7919u)) >> vec3u(8u)) / 16777216.0;
    if (h2.x > chance) { continue; }
    let on = saturate((chance - h2.x) * 8.0);
    let f = fract(ph);
    let life = sin(f * PI);
    let o = q - (id + 0.2 + 0.6 * h2.yz);
    let len_ = 0.4 + 0.4 * fract(h2.y * 13.1 + h2.z * 7.7);
    let u = dot(o, right) / len_; let v = dot(o, vec2f(-right.y, right.x)) / (0.8 / stretch);
    let e = u * u + v * v;
    acc += (1.0 - smoothstep(0.3, 1.0, e)) * life * life * on * (0.6 + 0.8 * h2.z);
  }
  return acc;
}
fn flecks(p: vec2f, fx: f32, fy: f32, chance: f32, t: f32) -> f32 {
  let right = normalize(frame.camRight.xz + vec2f(1e-5, 0.0));
  let minor = min(fx, fy); let major = max(fx, fy);
  let px = frame.resolution.y / 1080.0;
  let size = max(max(major * 2.6, minor * 18.0) * px, 0.2);
  let l = log2(size); let l0 = floor(l); let w = l - l0;
  let c0 = exp2(l0); let c1 = c0 * 2.0;
  let half_ = max(major * max(1.5 * px, 1.0), size * 0.1);
  let a = fleckLayer(p, c0, i32(l0), right, clamp(c0 * 0.8 / half_, 1.0, 6.0), chance, t);
  let b = fleckLayer(p, c1, i32(l0) + 1, right, clamp(c1 * 0.8 / half_, 1.0, 6.0), chance, t);
  return mix(a, b, w);
}
fn glints(env: f32, soft: vec2f, chopG: vec2f, V: vec3f, L: vec3f, mU: f32, mC: f32, width: f32, grow: f32, p: vec2f, fx: f32, fy: f32, t: f32) -> f32 {
  let k = max(width * width, 0.05);
  let a = (0.012 + mU) * k + grow * 0.3; let b = (0.008 + mC) * k + grow * 0.3;
  let sheen = seaSpec(soft + chopG * 0.25, V, L, a * 2.0, b * 2.0) * env;
  let facet = max(seaSpec(soft + chopG * 0.8, V, L, a * 1.5, b * 1.5), sheen / max(env, 0.01) * 0.5) * env;
  let chance = 0.35 * smoothstep(0.08, 1.4, facet);
  var fl_ = 0.0;
  if (chance > 0.01) { fl_ = flecks(p, fx, fy, chance, t); }
  return 0.12 * sheen / (1.0 + sheen / 1.0) + fl_ * (0.45 + 1.4 * facet / (1.0 + facet / 1.2)) * smoothstep(0.01, 0.1, chance);
}

fn foamBRDF(alb: vec3f, N: vec3f, V: vec3f, L: vec3f, r: f32) -> vec3f {
  let mi = dot(N, L); let mo = max(dot(N, V), 0.05);
  if (mi <= 0.0) { return vec3f(0.0); }
  let s = dot(L, V) - mi * mo;
  let st = select(s, s / max(max(mi, mo), 0.1), s > 0.0);
  let af = 1.0 / (1.0 + 0.2878 * r);
  return (alb * af * (1.0 + r * st) + alb * alb * (1.0 - af)) * INV_PI * mi;
}

fn lobeSky(r: vec3f, hz: f32, rough: f32, width: f32, bounce: vec3f) -> vec3f {
  let open = smoothstep(hz - width, hz + width, r.y);
  let up = normalize(vec3f(r.x, max(r.y, max(hz, 0.0) + 0.01), r.z));
  return mix(bounce, envRadiance(up, rough) * frame.keyColor.w, open);
}

`;
