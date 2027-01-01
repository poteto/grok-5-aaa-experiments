//
//
import { calmGround } from './calmground.js';
export const CFLOOR = { sun: 0.55, sky: 0.45, floor: 0.85, calm: 1, hummock: 1, relief: 0.55 };

//
export function canopyLayers(ctx, n, g) {
  if (!(ctx.param?.('canopy', 1) ?? 1)) return null;
  const blank = new Uint8Array(n * n * 4),
    calm = (ctx.param?.('cncalm', CFLOOR.calm) ?? 1) ? calmGround(g) : null;
  const up = (M) => {
    const o = new Uint32Array(n * n),
      s = new Uint32Array(M.px.buffer),
      f = n / M.n;
    for (let j = 0; j < n; j++) {
      const r = ((j / f) | 0) * M.n;
      for (let i = 0; i < n; i++) o[j * n + i] = s[r + ((i / f) | 0)];
    }
    return new Uint8Array(o.buffer);
  };
  return {
    blank: [blank, blank, calm ? calm.mask : blank],
    geo: calm?.geo || g.geo,
    fill: (maps, write) => {
      if (maps) write([up(maps.inner), up(maps.outer)]);
    },
  };
}

export function canopyFloorWGSL(ctx, layer, half) {
  const P = (k, d) => (+(ctx.param?.(k, d) ?? d)).toFixed(3),
    S0 = (0.5 / half).toFixed(8);
  return /*wgsl*/ `
const CF_SUN = ${P('cnsun', CFLOOR.sun)}; const CF_SKY = ${P('cnsky', CFLOOR.sky)}; const CF_FLOOR = ${P('cnfl', CFLOOR.floor)};
const CF_HUM = ${P('cnhum', CFLOOR.hummock)}; const CF_REL = ${P('cnrel', CFLOOR.relief)};
fn cfCalm(xz: vec2f) -> vec4f {
  if (max(abs(xz.x), abs(xz.y)) > ${half - 2}.0) { return vec4f(0.0); }
  return textureSampleLevel(lMaps, rgClamp, xz * ${S0} + 0.5, ${layer + 2}, 0.0);
}
fn cfMap(xz: vec2f) -> vec4f {
  let e = max(abs(xz.x), abs(xz.y));
  if (e > 760.0) { return vec4f(0.0); }
  if (e < ${half - 30}.0) { return textureSampleLevel(lMaps, rgClamp, xz * ${S0} + 0.5, ${layer}, 0.0); }
  var m = textureSampleLevel(lMaps, rgClamp, xz * ${(0.5 / 768).toFixed(8)} + 0.5, ${layer + 1}, 0.0) * (1.0 - smoothstep(700.0, 760.0, e));
  if (e < ${half - 4}.0) { m = mix(textureSampleLevel(lMaps, rgClamp, xz * ${S0} + 0.5, ${layer}, 0.0), m, smoothstep(${half - 30}.0, ${half - 4}.0, e)); }
  return m;
}
// Clumps of turf and dwarf shrub on three fixed planes, so no slope stretches them.
struct CfHum { g: vec3f, h: f32, tone: f32, fine: f32 };
fn cfTap(q: vec2f, a: vec2f, b: vec2f, s: f32, l: i32) -> vec4f { return textureSampleGrad(rgDet, lSharp, q * s, l, a * s, b * s); }
fn cfHum(p: vec3f, n: vec3f, dx: vec3f, dy: vec3f) -> CfHum {
  var w = pow(abs(n), vec3f(4.0)); w = w / (w.x + w.y + w.z);
  var o: CfHum; o.g = vec3f(0.0); o.h = 0.0; o.fine = 0.0;
  let s1 = 1.0 / 22.0; let s2 = 1.0 / 7.0;
  if (w.y > 0.08) { let A = cfTap(p.xz, dx.xz, dy.xz, s1, 16); let B = cfTap(p.xz + 3.1, dx.xz, dy.xz, s2, 12);
    o.g += w.y * vec3f(A.x - 0.5, 0.0, A.y - 0.5); o.h += w.y * (A.z - 0.33); o.fine += w.y * (B.z - 0.39); }
  if (w.x > 0.08) { let A = cfTap(p.zy + 7.0, dx.zy, dy.zy, s1, 16); let B = cfTap(p.zy, dx.zy, dy.zy, s2, 12);
    o.g += w.x * vec3f(0.0, A.y - 0.5, A.x - 0.5); o.h += w.x * (A.z - 0.33); o.fine += w.x * (B.z - 0.39); }
  if (w.z > 0.08) { let A = cfTap(p.xy + 13.0, dx.xy, dy.xy, s1, 16); let B = cfTap(p.xy, dx.xy, dy.xy, s2, 12);
    o.g += w.z * vec3f(A.x - 0.5, A.y - 0.5, 0.0); o.h += w.z * (A.z - 0.33); o.fine += w.z * (B.z - 0.39); }
  let k = vec2f(0.3, 0.5);
  let C = textureSampleGrad(rgDet, rgRep, (p.xz - p.y * k) / 31.0, 3, (dx.xz - dx.y * k) / 31.0, (dy.xz - dy.y * k) / 31.0) - 0.5;
  let D = textureSampleGrad(rgDet, rgRep, (p.zx - p.y * k) / 9.7, 3, (dx.zx - dx.y * k) / 9.7, (dy.zx - dy.y * k) / 9.7) - 0.5;
  o.tone = C.z * 4.0 + D.z * 2.5;
  o.g *= 2.4;
  return o;
}
// albedo of the wooded floor: moss and dwarf shrub in the half shade, needle duff in the deep shade
fn cfAlbedo(c: vec3f, m: vec4f, n1: f32, n2: f32, n3: f32) -> vec3f {
  let w = smoothstep(0.25, 0.6, m.z + 0.25 * n1 + 0.15 * n2) * CF_FLOOR;
  let deep = smoothstep(0.35, 0.8, m.y + 0.2 * n2);
  let moss = mix(vec3f(0.058, 0.064, 0.034), vec3f(0.085, 0.078, 0.042), saturate(0.5 + n3));
  let duff = mix(vec3f(0.066, 0.052, 0.038), vec3f(0.115, 0.086, 0.045), m.w * saturate(0.6 + 0.6 * n2));
  let f = mix(moss, duff, saturate(deep + 0.4 * m.w)) * max(1.0 + 0.35 * n2 + 0.2 * n3, 0.5);
  return mix(c, f, w);
}
`;
}

//
export const canopyFloorBody = /*wgsl*/ `
  let cfC = cfCalm(p.xz);
  var cfP = p;
  if (cfC.x > 0.01) {
    let cw = cfC.x * (1.0 - rockW);
    cfP = p + vec3f(0.0, cfC.y * 2.0 * cw, 0.0);
    let far = smoothstep(0.025, 0.08, fw) * cw * CF_HUM;
    if (far > 0.0) {
      let hm = cfHum(p, N0, dx, dy);
      let gg = hm.g - N0 * dot(hm.g, N0);
      // soft relief: under a low sun hard bumps smear into streaks, so clumps read through tone and cavity
      N = normalize(mix(N, normalize(N0 - gg * CF_REL), far));
      let cush = smoothstep(0.06, 0.2, hm.h + 0.12 * hm.tone + 0.25 * hm.fine);
      let dry = vec3f(0.150, 0.128, 0.084); let lush = vec3f(0.098, 0.104, 0.056); let shrub = vec3f(0.064, 0.070, 0.038); let rust = vec3f(0.112, 0.070, 0.046);
      var c = mix(dry, lush, smoothstep(-0.6, 0.8, hm.tone));
      c = mix(c, mix(shrub, rust, smoothstep(0.2, 1.2, -hm.tone) * 0.7), cush * 0.75);
      c *= clamp(1.02 + 1.0 * hm.fine + 0.5 * hm.h, 0.6, 1.45);
      alb = mix(alb, c, far * 0.85);
      micro = mix(micro, clamp(1.0 + 1.1 * hm.h + 1.0 * hm.fine, 0.55, 1.2), far);
      ao *= mix(1.0, clamp(0.95 + 0.8 * hm.h + 0.8 * hm.fine, 0.65, 1.1), far);
      wrap = mix(wrap, 0.25, far);

    }
  }
  {
    let cm = cfMap(p.xz);
    if (cm.x + cm.y + cm.z > 0.004) {
      let cn1 = textureSampleGrad(rgDet, rgRep, p.xz / 41.0, 3, dx.xz / 41.0, dy.xz / 41.0) - 0.5;
      let cn2 = textureSampleGrad(rgDet, rgRep, p.xz / 9.0 + 0.37, 3, dx.xz / 9.0, dy.xz / 9.0) - 0.5;
      let soft = (1.0 - 0.75 * rockW) * smoothstep(0.45, 0.7, N0.y);
      alb = mix(alb, cfAlbedo(alb, cm, cn1.z * 2.5, cn2.z * 2.5, cn2.w * 2.5 + cn1.w), soft);
      let fleck = saturate(cm.x + 0.5 * cn2.z * 4.0 * cm.x * (1.0 - cm.x));
      micro *= 1.0 - CF_SUN * fleck;
      ao *= 1.0 - CF_SKY * cm.y;
    }
  }`;
