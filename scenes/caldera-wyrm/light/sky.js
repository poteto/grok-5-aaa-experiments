export const SKY_W = 2048,
  SKY_H = 1024;
export const skyGen = (core, o) =>
  core +
  `
const l_SKYS = vec3f(${o.dir.map((x) => x.toFixed(5)).join(',')});
@in uniform l_row: vec4f; @out tex l_osky: rgba16float;
const l_RE = 6360.0; const l_RA = 6440.0;
const l_BR = vec3f(5.8e-3, 13.5e-3, 33.1e-3); const l_BM = ${o.mie.toFixed(4)}; const l_BO = vec3f(0.65e-3, 1.88e-3, 0.085e-3);
fn l_dens(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.6), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn l_ext(d: vec3f) -> vec3f { return l_BR * d.x + vec3f(l_BM * 1.1) * d.y + l_BO * ${(o.ozone ?? 1.5).toFixed(2)} * d.z; }
fn l_sph(o: vec3f, d: vec3f, r: f32) -> f32 {
  let b = dot(o, d); let c = dot(o, o) - r * r; return -b + sqrt(max(b * b - c, 0.0));
}
fn l_tSun(p: vec3f) -> vec3f { let L = min(l_sph(p, l_SKYS, l_RA), 900.0) / 10.0; var od = vec3f(0);
  let b = dot(p, l_SKYS); let c = dot(p, p); var sh = 1.0;
  if (b < 0.0) { sh = smoothstep(-4.0, 6.0, sqrt(max(c - b * b, 0.0)) - l_RE); if (sh <= 0.0) { return vec3f(0); } }
  for (var i = 0; i < 10; i++) {
    od += l_ext(l_dens(max(length(p + l_SKYS * ((f32(i) + 0.5) * L)) - l_RE, 0.0))) * L;
  }
  return exp(-od) * sh;
  }
fn l_dir(uv: vec2f) -> vec3f {
  let az = (uv.x - 0.5) * TAU; var e = (0.5 - uv.y) * 2.0; e = sign(e) * e * e; e = max(e, 0.004);
  let r = sqrt(1.0 - e * e); return vec3f(cos(az) * r, e, sin(az) * r);
}
fn l_phg(mu: f32, g: f32) -> f32 {
  let q = 1.0 + g * g - 2.0 * g * mu; return (1.0 - g * g) / (4.0 * PI) / (q * sqrt(q));
}

fn l_cd(q: vec2f, oct: i32) -> f32 {
  let w = vec2f(fbm(q * 0.08 + 3.1, 2), fbm(q * 0.08 + 9.7, 2));
  let r = q + w * 2.2;
  let mass = fbm(r * vec2f(0.05, 0.085) + 21.0, 3);
  var body = 0.0; var a = 0.5; var p = r * 0.45;
  for (var i = 0; i < oct; i++) {
    body += a * (0.3 - abs(gnoise(p, 0)) * 1.1); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 11.7; a *= 0.52;
  }
  return sat((mass * 1.7 + body * 0.75 + ${o.cover.toFixed(3)} - 0.18) * 2.6);
}

@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = vec2u(gid.x, gid.y + u32(l_row.x)); if (id.y >= ${SKY_H}u) { return; }
  let d = l_dir((vec2f(id) + 0.5) / vec2f(${SKY_W}.0, ${SKY_H}.0));
  let o = vec3f(0, l_RE + 1.5, 0); let tmax = min(l_sph(o, d, l_RA), 700.0); let mu = dot(d, l_SKYS);
  let pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu); let pm = min(mix(l_phg(mu, 0.78), l_phg(mu, 0.3), 0.3), 3.0);
  var T = vec3f(1); var L = vec3f(0); var tp = 0.0;
  for (var i = 0; i < 24; i++) {
    let f = (f32(i) + 1.0) / 24.0; let t = tmax * f * f; let dt = t - tp; let p = o + d * (tp + 0.5 * dt); tp = t;
    let dn = l_dens(max(length(p) - l_RE, 0.0)); let ex = l_ext(dn) + 1e-7; let st = exp(-ex * dt);
    let S = (l_BR * dn.x * pr + vec3f(l_BM * dn.y * pm)) * l_tSun(p) + (l_BR * dn.x + vec3f(l_BM * dn.y)) * vec3f(0.007, 0.008, 0.011);
    L += T * (S - S * st) / ex; T *= st; }
  L *= ${o.gain.toFixed(2)};

  let sd = normalize(l_SKYS.xz + 1e-5);
  let warm = vec3f(${o.cloud.map((x) => x.toFixed(3)).join(',')});

  let hd = dot(normalize(d.xz + 1e-6), sd);
  let band = exp(-d.y / 0.14);
  L += warm * ${o.belt.toFixed(3)} * band * (0.12 + 0.88 * pow(0.5 + 0.5 * hd, 3.0));
  L += vec3f(1.0, 0.62, 0.55) * ${o.belt.toFixed(3)} * 0.12 * sat(-hd) * exp(-(d.y - 0.14) * (d.y - 0.14) / 0.012);

  let pale = exp(-d.y / ${(o.paleH ?? 0.22).toFixed(3)}) * ${(o.pale ?? 0.5).toFixed(3)};
  L = mix(vec3f(luma(L)), L, ${o.chroma.toFixed(2)} * (1.0 - pale));
  L *= (1.0 + pale * 0.3) * vec3f(${(o.tint ?? [1, 1, 1]).map((x) => x.toFixed(3)).join(',')});
  { let hb = exp(-d.y / ${(o.horH ?? 0.15).toFixed(3)}) * ${(o.hor ?? 0).toFixed(3)} * (0.6 + 0.4 * pow(0.5 + 0.5 * hd, 2.0));
    let hcol = vec3f(${(o.horC ?? [1, 0.8, 0.6]).map((x) => x.toFixed(3)).join(',')});
    L = mix(L, hcol / luma(hcol) * luma(L) * 1.15, sat(hb)); }

  let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let cph = 0.5 + 2.0 * min(l_phg(mu, 0.55), 0.6);
  var keep = 1.0;
  if (d.y > 0.02) {

  let t2 = l_sph(o, d, l_RE + 10.0); let q2 = rot * (d.xz * t2);
  let cw = fbm(q2 * 0.03, 3);
  let ci = sat(fbm(q2 * vec2f(0.03, 0.11) + cw * 1.5, 6) * 2.6) * smoothstep(0.05, 0.25, d.y);
  L = mix(L, L * 0.9 + warm * cph * 0.7, ci * ${(o.cirrus ?? 0.4).toFixed(3)});

  let s2 = rot * sd; let t1 = l_sph(o, d, l_RE + 6.5); let q1 = rot * (d.xz * t1);
  let oct = i32(mix(4.0, 7.0, smoothstep(0.1, 0.5, d.y)));
  let dn = l_cd(q1, oct) * smoothstep(0.04, 0.16, d.y);
  if (dn > 0.001) {
    var od = 0.0; for (var i = 1; i < 5; i++) { od += l_cd(q1 + s2 * (0.15 * f32(i * i)), 3); }
    let tr = exp(-od * 0.45 - dn * 0.9);
    let base = mix(L, vec3f(luma(L)), 0.4) * (0.7 - 0.2 * dn);
    let col = base + warm * cph * (0.18 + 1.2 * tr);
    let a = smoothstep(0.0, 0.8, dn) * 0.85 * exp(-t1 / 110.0);
    L = mix(L, col, a); keep = 1.0 - a;
  }
  }
  textureStore(l_osky, id, vec4f(min(L, vec3f(40.0)), keep)); }`;
