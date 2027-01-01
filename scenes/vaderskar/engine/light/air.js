export const PARAMS = {
  'light.skyDepth': { value: 1, min: 0, max: 2 },
  'light.skyExposure': { value: 0, min: -1, max: 1 },
  'light.skyChroma': { value: 0, min: 0, max: 1.25 },
  'light.skyGradient': { value: 1, min: 0, max: 3 },
  'light.skyGlow': { value: 1, min: 0, max: 3 },
  'light.skyHue': { value: 0, min: -1, max: 1 },
  'light.airNear': { value: 1, min: 0, max: 6 },
  'light.airBlue': { value: 0.7, min: 0, max: 1.5 }, // colour of short-path airlight
  'light.skyLow': { value: 1, min: -2, max: 3 },
  'light.airNearRange': { value: 400, min: 100, max: 3000 },
  'light.airWarm': { value: 0, min: -1, max: 2 },
  'light.airGlow': { value: 1, min: 0, max: 3 },
};

export const VIEW_LOOK = { skyChroma: [0, -1, 1.25], skyExposure: [0, -1, 1] };

const num = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let host = null;

export function update(u, P, L, shadows) {
  const F = host?.F;
  let look = L.camLook || F?.look;
  if (!look) look = F ? { ...(F.viewName && host.look?.views?.[F.viewName]), ...F.cam?.look } : {};
  const g = (k) => num(P[k], PARAMS[k].value);
  u[0] = clamp(g('light.skyDepth'), 0, 2);
  u[1] = 2 ** clamp(g('light.skyExposure') + num(look.skyExposure, 0), -1.5, 1.5);
  u[2] = clamp(g('light.skyChroma') + num(look.skyChroma, 0), -1, 1.25);
  u[3] = 1;
  u.set([g('light.skyGradient'), g('light.skyGlow'), g('light.skyLow'), g('light.skyHue')], 4);
  u.set([g('light.airNear'), g('light.airBlue'), g('light.airGlow'), 1], 8);
  u.set([g('light.airNearRange'), g('light.airWarm'), 0, 0], 12);
}

export async function install(E) {
  host = E;
}

export const WGSL = /* wgsl */ `
fn skyRadiance(d: vec3f) -> vec3f { return textureSampleLevel(vk_tSky, vk_sSky, vk_skyUV(d), 0.0).rgb; }
fn envRadiance(d: vec3f, roughness: f32) -> vec3f {
  if (roughness < 0.08) { return skyRadiance(d); }
  return textureSampleLevel(vk_tEnv, vk_sSky, vk_skyUV(d), clamp(roughness, 0.0, 1.0) * vk_L.misc.z).rgb;
}
fn skyIrradiance(n: vec3f) -> vec3f {
  let x = n.x; let y = n.y; let z = n.z;
  var c = vk_L.sh[0].rgb * 0.282095 + (vk_L.sh[1].rgb * y + vk_L.sh[2].rgb * z + vk_L.sh[3].rgb * x) * 0.488603;
  c += (vk_L.sh[4].rgb * (x * y) + vk_L.sh[5].rgb * (y * z) + vk_L.sh[7].rgb * (x * z)) * 1.092548 + vk_L.sh[6].rgb * (0.315392 * (3.0 * z * z - 1.0)) + vk_L.sh[8].rgb * (0.546274 * (x * x - y * y));
  return max(c, vec3f(0.0));
}

struct AirLight { transmittance: vec3f, inscatter: vec3f };
fn vk_airSide(d: vec3f) -> f32 {
  let a = normalize(d.xz + vec2f(1e-5, 0.0)); let b = normalize(frame.sunDir.xz + vec2f(1e-5, 0.0));
  return dot(a, b);
}
fn airLight(p: vec3f) -> AirLight {
  let dv = p - frame.camPos; let dist = length(dv);
  if (dist < vk_L.air2.w) { return AirLight(vec3f(1.0), vec3f(0.0)); }
  let d = dv / dist;
  let A = vk_L.sky[2];
  let e = dist - vk_L.air2.w;
  let L = e * e / (e + vk_L.air2.y) * mix(1.0, 0.25, smoothstep(0.3, 0.9, -d.y) * smoothstep(150.0, 600.0, frame.camPos.y));
  let hm = max(0.5 * (p.y + frame.camPos.y), 0.0);
  var od = vk_L.air.rgb * L * exp(-hm / vk_L.air.w);
  let en = max(dist - 30.0, 0.0);
  od += vec3f(0.85, 1.0, 1.25) * (A.x * 1.6e-4) * (en * en / (en + 60.0)) * (1.0 - 0.8 * smoothstep(vk_L.sky[3].x * 0.6, vk_L.sky[3].x * 2.5, dist)) * exp(-hm / 60.0);
  od = vk_L.air2.z * (1.0 - exp(-od / vk_L.air2.z));
  let T = exp(-od);
  let sky = skyRadiance(normalize(vec3f(d.x, max(d.y, 0.03), d.z)));
  let side = vk_airSide(d);
  let src = max(mix(vec3f(vkLuma(sky)), sky, mix(A.y, max(A.y, 1.0), saturate(od.g * 2.0))), vec3f(0.0)) * vk_L.air2.x * (1.0 + 0.25 * A.z * side) * exp(vec3f(0.25, 0.05, -0.35) * vk_L.sky[3].y);
  return AirLight(T, src * (1.0 - T));
}
fn aerialPerspective(color: vec3f, p: vec3f) -> vec3f {
  let a = airLight(p); return color * a.transmittance + a.inscatter;
}

fn vk_skyBack(d: vec3f) -> vec3f {
  let c0 = skyRadiance(d); let K = vk_L.sky[0];
  if (K.w < 0.5) { return c0; }
  let S = vk_L.sky[1]; let W = vk_L.sky[3];
  let y = max(d.y, 0.0); let Y = max(vkLuma(c0), 1e-6);
  let mu = dot(d, frame.sunDir);
  let away = 1.0 - smoothstep(0.2, 0.85, mu);
  let band = K.x * away * (1.0 - smoothstep(0.15, 0.32, y));
  let h = 0.05 * band + 0.12 * S.w;
  var c = c0 * vec3f(1.0 + h, 1.0 - 0.5 * h, 1.0);
  var n = vkLuma(c);
  c = max(n + (c - n) * (1.0 + 0.1 * band), vec3f(0.0));
  var g = K.y * exp(-0.15 * band * mix(0.6, 1.0, smoothstep(0.0, 0.14, y)));
  if (K.z != 0.0) {
    let w = K.z * select(1.0, 1.0 - smoothstep(-0.25, 0.95, mu), K.z > 0.0);
    c *= exp(vec3f(-1.7, 0.0, 0.34) * w);
    g *= exp(0.04 * w);
  }
  let up = smoothstep(0.0, 0.32, y);
  let low = exp(-y / 0.045);
  n = vkLuma(c);
  c = max(n + (c - n) * max(1.0 + S.x * (0.16 * up - 0.22 * low), 0.0), vec3f(0.0));
  g *= exp(0.12 * S.z * exp(-y / 0.08) - 0.30 * S.x * up);
  let side = vk_airSide(d);
  let glow = S.y * (0.55 * side + 0.45 * (mu + 0.1) * 1.4) * (1.0 - 0.5 * smoothstep(0.3, 0.9, y));
  g *= exp(0.32 * glow);
  c *= exp(vec3f(0.10, 0.02, -0.10) * glow);
  n = max(vkLuma(c), 1e-6);
  c = c * (Y / n * g);
  return c;
}
`;
