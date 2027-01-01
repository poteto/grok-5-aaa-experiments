//
//
//
//
//
//
//
//
//

export const DEEP = {
  top: -66, //
  floor: -142, //
  curve: 1.0, //
  wob: 14, //
  sun: 0.7, //
  sky: 0.42, //
  low: 0.42, //
  lift: 0.15, //
  cool: 0.15, //
  edge: 0.45, //
  edgeH: 26, //
  fill: 0.3, //
  relief: 0.8, //
  relR: 8, //
  keep: 0.85, //
  fall: 0.6, //
  far: 0.6, //
  water: 0.28, //
  mist: 0.22, //
  mistY: -136, //
  mistH: 12, //
  mistD: 0.022, //
  mistL: 0.45, //
  mistS: 0.03, //
  mistP: 0.1, //
  mistE: 0.4, //
  mistW: 0.5, //
  mistF: 0.08, //
};

const f = (v) => (+v).toFixed(4);
const consts = (K) =>
  Object.entries(K)
    .map(([k, v]) => `const SD_${k} = ${f(v)};`)
    .join('\n');

//
function common(K) {
  return /*wgsl*/ `
${consts(K)}
fn sd_w() -> f32 { if (frame.tm.z < 0.5 || frame.tm.w > 0.5) { return 0.0; } return smoothstep(15.9, 16.0, frame.camPos.w); }
fn sd_n(q: vec3f) -> f32 { return (noise3(q).r - 0.514) * 3.47; }
// the gorge below the crossing, easing out where it opens into the valley
fn sd_zone(p: vec3f) -> f32 {
  let r = length((p.xz - vec2f(45.0, 80.0)) * vec2f(0.8, 1.0));
  return mix(1.0, SD_far, smoothstep(180.0, 450.0, r)) * (1.0 - smoothstep(700.0, 1400.0, r)) * smoothstep(-260.0, -90.0, p.z);
}
fn sd_k(y: f32) -> f32 {
  let u = saturate((SD_top - y) / (SD_top - SD_floor));
  return pow(mix(u, u * u * (3.0 - 2.0 * u), 0.4), SD_curve);
}
// 1 inside the lower chasm below the basin
fn sd_inner(p: vec3f) -> f32 {
  return smoothstep(-45.0, -25.0, p.x) * (1.0 - smoothstep(100.0, 125.0, p.x)) * smoothstep(10.0, 25.0, p.z) * (1.0 - smoothstep(230.0, 320.0, p.z));
}
// 1 around the great fall and its basin, ending above the lip of the lower fall
fn sd_fall(p: vec3f, r: f32) -> f32 {
  return (1.0 - smoothstep(r, r + 14.0, abs(p.x - 26.0))) * smoothstep(-75.0, -60.0, p.z) * (1.0 - smoothstep(0.0, 34.0, p.z)) * smoothstep(-116.0, -100.0, p.y);
}
`;
}

function airWGSL(K) {
  return (
    common(K) +
    /*wgsl*/ `
fn sd_air(F: vec4f, o: vec3f, d: vec3f, t: f32, steps: i32) -> vec4f {
  let p = o + d * t;
  if (p.y > SD_top || t > 2500.0) { return F; }
  let z = sd_zone(p) * sd_w(); if (z <= 0.002) { return F; }
  // only the water's light probes ask for five steps (rt/parts/water/shader.js)
  let wet = steps == 5;
  var R = F;
  // lower water and the side cascade dim a little with depth
  if (wet) {
    let g = 1.0 - SD_water * sd_k(p.y) * z * (1.0 - sd_fall(p, 34.0));
    R = vec4f(R.rgb * g, R.a * g);
  }
  if (p.y > SD_mistY + 4.0 * SD_mistH || sd_inner(p) <= 0.0) { return R; }
  // wisps of damp air, gathered at fixed points along the last stretch of the ray
  let dr = vec3f(0.8, 0.0, 0.7) * (frame.camPos.w - 28.0);
  let len = min(t, 120.0); let dt = len / 6.0;
  var od = 0.0;
  for (var i = 0; i < 6; i++) {
    let q = p - d * (dt * (f32(i) + 0.3));
    let h = max(q.y - SD_mistY, 0.0);
    let e = exp(-h / SD_mistH);
    if (e < 0.02) { break; }
    let s = (q - dr) * vec3f(1.0, 2.5, 1.0);
    let n = sd_n(s / 600.0 + 0.71) * 0.8 + sd_n(s / 190.0 + 0.23) * 0.5;
    od += e * mix(SD_mistE, 1.0, smoothstep(SD_mistP - 0.6, SD_mistP + 0.9, n));
  }
  let zm = z * sd_inner(p) * (1.0 - sd_fall(p, 30.0)) * select(1.0, SD_mistW, wet) * mix(SD_mistF, 1.0, smoothstep(0.4, 0.65, -d.y));
  let a = SD_mist * (1.0 - exp(-od * dt * SD_mistD * zm / max(SD_mist, 0.01)));
  if (a < 0.002) { return R; }
  let vis = terrainSunVis(p + vec3f(0.0, 8.0, 0.0));
  let air = vec3f(0.84, 1.0, 1.26) * SD_mistL + mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, 0.6) * SD_mistS * vis;
  return vec4f(R.rgb * (1.0 - a) + air * a, R.a * (1.0 - a));
}
`
  );
}

function lightWGSL(K) {
  return (
    common(K) +
    /*wgsl*/ `
// 1 on the timber and stone of the trestle
fn sd_trestle(p: vec3f) -> f32 {
  if (p.y < -75.0 || abs(p.z + 0.2 * p.x) > 90.0) { return 0.0; }
  let tc = litT(p); if (tc.w < 0.5) { return 0.0; }
  let foot = select(mix(67.0, 56.0, smoothstep(65.0, 105.0, tc.x)), mix(56.0, 40.0, smoothstep(145.0, 160.0, tc.x)), tc.x > 120.0);
  let wide = 7.0 + 0.13 * max(tc.z - p.y, 0.0);
  return (1.0 - smoothstep(wide, wide + 5.0, abs(tc.y))) * smoothstep(-foot - 5.0, -foot + 1.0, p.y - tc.z) * smoothstep(-40.0, -25.0, tc.x) * (1.0 - smoothstep(160.0, 175.0, tc.x));
}
// metres above the terrain's own shadow line
fn sd_above(p: vec3f) -> f32 {
  let l = gLevel(p);
  return p.y - textureSampleLevel(tSField, sLin, p.xz / (2.0 * GHF[l]) + 0.5, l, 0.0).x;
}
fn sd_at(uv: vec2f) -> vec3f {
  let q = clamp(vec2i(uv * frame.res.xy), vec2i(0), vec2i(frame.res.xy) - 1);
  return worldAt((vec2f(q) + 0.5) * frame.res.zw, textureLoad(tDepth, q, 0));
}
// Relief read from the frame: x how far the face turns to a high light from the sun's side, y how open the point
// stands among its neighbours, z how much brighter it is than they are. Each about -1..1.
fn sd_relief(p: vec3f, uv: vec2f, ray: vec4f, y: f32) -> vec3f {
  let t = ray.w; let vm = frame.viewProjNJ; let fy = length(vec3f(vm[0].y, vm[1].y, vm[2].y));
  let R = SD_relR * clamp(t / 220.0, 0.6, 2.0);
  let ru = clamp(R * fy * 0.5 / t, 0.004, 0.04);
  let asp = vec2f(frame.res.y / frame.res.x, 1.0);
  var open = 0.0; var acc = vec3f(0.0); var prev = vec3f(0.0); var first = vec3f(0.0); var lm = 0.0; var lw = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7854 + 0.3;
    let s = select(0.45, 1.0, (i & 1) == 0);
    let o = uv + vec2f(cos(a), sin(a)) * ru * s * asp;
    let v = sd_at(o) - p;
    let dd = -dot(v, ray.xyz);
    let w = 1.0 - smoothstep(R * 1.5, R * 3.0, abs(dd));
    open -= clamp(dd / (R * s), -1.0, 1.0) * w;
    lm += log2(max(lum(sceneColor(o)), 1e-3)) * w; lw += w;
    let e = v / max(length(v), 1e-3) * w;
    if (i == 0) { first = e; } else { acc += cross(prev, e); }
    prev = e;
  }
  acc += cross(prev, first);
  var nrm = acc / max(length(acc), 1e-4);
  if (dot(nrm, ray.xyz) > 0.0) { nrm = -nrm; }
  let key = normalize(vec3f(frame.sunDir.x, 0.6, frame.sunDir.z));
  let lc = select(0.0, log2(max(y, 1e-3)) - lm / max(lw, 1e-3), lw > 1.0);
  return vec3f(clamp((dot(nrm, key) - 0.55) * 1.8, -1.0, 1.0), clamp(open * 0.3, -1.0, 1.0), clamp(lc, -1.5, 1.5));
}
fn sd_deep(c0: vec3f, uv: vec2f, ray: vec4f) -> vec3f {
  let t = ray.w; let p = frame.camPos.xyz + ray.xyz * t;
  if (p.y > SD_top + 2.5 * SD_wob || t > 2500.0) { return c0; }
  let z = sd_zone(p) * sd_w(); if (z <= 0.002) { return c0; }
  // the onset wanders in broad patches and slants across the walls
  let n = sd_n(vec3f(p.x, p.y * 0.35 + p.x * 0.3, p.z) / 520.0 + 0.37) * 0.8 + sd_n(vec3f(p.x + p.y * 0.6, p.y * 0.5, p.z) / 170.0 + 0.11) * 0.4;
  let yy = p.y - n * SD_wob;
  let spare = 1.0 - max(SD_keep * sd_trestle(p), SD_fall * sd_fall(p, 20.0));
  let k = sd_k(yy) * z * spare;
  let band = smoothstep(SD_top - 6.0, SD_top - 26.0, yy) * z * spare;
  if (k <= 0.002 && band <= 0.002) { return c0; }
  let c = max(c0, vec3f(0.0)); let y = lum(c);
  let up = vec3f(0.0, 1.0, 0.0);
  let q = p + up * (2.0 + t * 0.01) - ray.xyz;
  let vis = terrainSunVis(q);
  let A = max(ambientAvg(p + up * 3.0), vec3f(0.2) * vec3f(0.8, 1.0, 1.35));
  let lit = max(vis * mix(1.0, smoothstep(0.01, 0.08, y), 0.5), smoothstep(0.12, 0.5, y) * 0.7);
  let D = frame.sunE.rgb * 0.7 * lit;
  // soften the terrain's shadow line: less sun just above it, some light given back just under it
  let h = sd_above(q) - n * SD_wob * 0.5;
  let edge = SD_edge * band * (1.0 - smoothstep(0.0, SD_edgeH, h));
  var g = (A * (1.0 - SD_sky * k) + D * (1.0 - SD_sun * k) * (1.0 - edge)) / max(A + D, vec3f(1e-4));
  g = max(mix(vec3f(lum(g)), g, 0.4), vec3f(SD_low));
  g = mix(g, vec3f(1.0), SD_lift * (1.0 - smoothstep(0.015, 0.15, y)));
  g *= mix(vec3f(1.0), vec3f(0.86, 1.0, 1.22), SD_cool * k);
  // shaded rock of the lower chasm: model its relief and give a little light back under the shadow line
  let mx = max(c.r, max(c.g, c.b));
  let inner = sd_inner(p);
  let green = smoothstep(0.12, 0.3, (c.g - max(c.r, c.b)) / max(mx, 1e-4));
  let shade = band * inner * (1.0 - 0.6 * green) * (1.0 - 0.7 * smoothstep(0.15, 0.5, y));
  if (shade > 0.01) {
    let r = sd_relief(p, uv, ray, y);
    let m = clamp(exp2(SD_relief * (0.45 * r.x + 0.5 * r.y + 0.6 * r.z)), 0.45, 2.0);
    let back = 1.0 + SD_fill * (1.0 - smoothstep(0.3, 0.9, k)) * (1.0 - 0.6 * vis);
    g *= mix(1.0, m * back, shade);
  }
  return c * g;
}
`
  );
}

//
export function scarpLight(src, o = {}) {
  const a = 'fn cl_surf(c0: vec3f, uv: vec2f, ray: vec4f) -> vec3f {';
  if (!src.includes(a)) return src;
  return (
    src.replace(a, lightWGSL({ ...DEEP, ...o }).replace(/\b(sd|SD)_/g, '$1l_') + a.replace('cl_surf', 'cl_surf0')) +
    'fn cl_surf(c0: vec3f, uv: vec2f, ray: vec4f) -> vec3f { return sdl_deep(cl_surf0(c0, uv, ray), uv, ray); }\n'
  );
}
export function scarpAir(src, o = {}) {
  const a = 'fn x_ca_fog(F: vec4f, o: vec3f, d: vec3f, t: f32, steps: i32, jit: f32) -> vec4f {';
  if (!src.includes(a)) return src;
  return (
    src.replace(a, airWGSL({ ...DEEP, ...o }) + a.replace('x_ca_fog', 'x_ca_fog0')) +
    a +
    ' return sd_air(x_ca_fog0(F, o, d, t, steps, jit), o, d, t, steps); }\n'
  );
}
