import { SSV } from './params.js';
import { LEAF_WGSL } from './leaf.js';

const disc = (n, f, rot = 0.3) =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n),
      a = i * 2.39996323 + rot;
    return f(`vec2f(${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)})`);
  }).join('\n  ');

function kernel() {
  let o = '';
  for (let i = 0; i < 4; i++)
    o += `  let dx${i} = ${(i - 1).toFixed(1)} - fr.x; let dy${i} = ${(i - 1).toFixed(1)} - fr.y;\n  let kx${i} = ssvK(dx${i} * inv); let ky${i} = ssvK(dy${i} * inv);\n  let px${i} = 1.0 - 0.5 * abs(dx${i}); let py${i} = 1.0 - 0.5 * abs(dy${i});\n`;
  for (let b = 0; b < 2; b++)
    for (let a = 0; a < 2; a++) {
      const x0 = a * 2,
        x1 = x0 + 1,
        y0 = b * 2,
        y1 = y0 + 1;
      const v = (p) =>
        `vec4f(${p}x${x0} * ${p}y${y1}, ${p}x${x1} * ${p}y${y1}, ${p}x${x1} * ${p}y${y0}, ${p}x${x0} * ${p}y${y0})`;
      o += `  {
    let z = textureGather(shadowMap, ssvNear, (base + vec2f(${x1}.0, ${y1}.0)) * F.ssvA.zw, 0) * F.ssvB.y;
    let dist = (zc - z) + g.x * vec4f(dx${x0}, dx${x1}, dx${x1}, dx${x0}) + g.y * vec4f(dy${y1}, dy${y1}, dy${y0}, dy${y0});
    let m = select(vec4f(0.0), vec4f(1.0), dist > vec4f(0.0));
    let own = m * step(vec4f(cut), z);
    acc += vec2f(dot(${v('k')}, m), dot(${v('p')}, own));
  }\n`;
    }
  return o + '  return vec2f(acc.x / ((kx0 + kx1 + kx2 + kx3) * (ky0 + ky1 + ky2 + ky3)), acc.y);';
}

export const SHADOW_WGSL = /* wgsl */ `
fn ssvCoord(wp: vec3f) -> vec4f {
  let p = vec4f(wp, 1.0);
  return vec4f(dot(F.ssvU, p), dot(F.ssvV, p), dot(F.ssvZ, p), dot(F.ssvS, p));
}
fn ssvInside(c: vec4f) -> bool { return all(c.xy > vec2f(0.001)) && all(c.xy < vec2f(0.999)); }
fn ssvK(x: f32) -> f32 { return max(1.0 - x * x, 0.0); }
fn ssvRadius(d: f32) -> f32 { return F.ssvE.w + F.ssvF.x * d / (d + F.ssvF.y); }
fn ssvCmp(uv: vec2f, z: f32) -> f32 {
  return textureSampleCompareLevel(shadowMap, shadowSamp, uv, 0, min(z * F.ssvB.z, 0.9999));
}
fn ssvDepth(uv: vec2f) -> f32 { return textureLoad(shadowMap, vec2i(uv * F.ssvA.xy), 0, 0) * F.ssvB.y; }

fn ssvNearOcc(c: vec4f, g: vec2f, cut: f32, r: f32) -> vec2f {
  let zc = min(c.z, F.ssvB.y - 0.01);
  let tc = c.xy * F.ssvA.xy - 0.5;
  let fl = floor(tc); let fr = tc - fl; let base = fl - 1.0;
  let inv = 1.0 / clamp(r * 1.12, 1.3, 2.0);
  var acc = vec2f(0.0);
  ${kernel()}
}

fn ssvDirect(c: vec4f, g: vec2f, fp: f32) -> f32 {
  let wide = max(F.ssvE.w + F.ssvF.x * 0.8, fp);
  let q = c.z - textureGather(shadowMap, ssvNear, c.xy, 0) * F.ssvB.y + vec4f(dot(g, vec2f(-0.5, 0.5)), dot(g, vec2f(0.5, 0.5)), dot(g, vec2f(0.5, -0.5)), dot(g, vec2f(-0.5, -0.5)));
  let qm = max(q, vec4f(0.0));
  var sum = vec2f(dot(qm, vec4f(0.5)), dot(step(vec4f(1e-5), qm), vec4f(0.5)));
  ${disc(4, (v) => `{ let o = ${v} * (wide * 1.1); let d = c.z + dot(g, o) - ssvDepth(c.xy + o * F.ssvA.zw); if (d > 0.0) { sum += vec2f(d, 1.0); } }`, 0.7)}
  if (sum.y == 0.0) { return 1.0; }
  let r = max(max(ssvRadius(sum.x / sum.y), F.ssvF.z), fp);
  let k = sqrt(max(r * r - 0.67, 0.15));
  var v = 0.0;
  ${disc(SSV.taps, (v) => `{ let o = ${v} * k; v += ssvCmp(c.xy + o * F.ssvA.zw, c.z + dot(g, o)); }`)}
  return v / ${SSV.taps}.0;
}

fn ssvSlice(c: vec4f, g: vec2f, k: i32, gr: vec4f, fp: f32) -> f32 {
  let v = dot(textureSampleGrad(ssvVol, ssvSamp, c.xy, gr.xy, gr.zw), vec4f(vec4i(k) == vec4i(0, 1, 2, 3)));
  if (v < 0.003 || k == 3) { return v; }
  let behind = c.w - F.ssvC[k];
  let o = ssvNearOcc(c, g, c.z - behind, max(ssvRadius(behind * 0.6), fp));
  return mix(v, 1.0 - o.x, saturate(o.y * 2.5));
}

fn ssvEval(c: vec4f, g: vec2f, fp: f32, gr: vec4f) -> f32 {
  if (!ssvInside(c)) { return 1.0; }
  let a = saturate((vec4f(c.w) - F.ssvC - F.ssvD.x + vec4f(0.0, 0.0, 0.0, F.ssvB.w)) * F.ssvD.y) * F.ssvY.w;
  if (a.x <= 0.0) { return ssvDirect(c, g, fp); }
  let k = i32(dot(step(vec4f(0.001), a), vec4f(1.0)) + 0.5) - 1;
  let w = a[k];
  var v = ssvSlice(c, g, k, gr, fp);
  if (w < 1.0) {
    var o: f32;
    if (k == 0) { o = ssvDirect(c, g, fp); } else { o = ssvSlice(c, g, k - 1, gr, fp); }
    v = mix(o, v, w);
  }
  return v;
}

var<private> shadowRest: vec3f = vec3f(0.0);
var<private> ssvGeoN: vec3f = vec3f(0.0);

fn ssvSurface(wp: vec3f, gn: vec3f) -> f32 {
  let t = F.ssvB.x;
  let nl = saturate(dot(gn, F.sunDir.xyz));
  let sn = sqrt(1.0 - nl * nl);
  var c = ssvCoord(wp + gn * (t * (F.ssvE.x + F.ssvE.y * sn)));
  c.z -= t * F.ssvE.z; c.w -= t * F.ssvE.z;
  let g = clamp(vec2f(dot(gn, F.ssvX.xyz), dot(gn, F.ssvY.xyz)) / max(nl, 0.3), vec2f(-3.0), vec2f(3.0)) * t;
  let ray = wp - F.camPos.xyz;
  let dist = max(length(ray), 1e-3);
  let dir = ray / dist;
  let px = dist * F.ssvX.w / abs(F.proj[1][1]) * F.viewport.w;
  let dn = dot(gn, dir);
  let idn = select(-1.0, 1.0, dn >= 0.0) / max(abs(dn), 0.12);
  let rx = vec3f(F.view[0].x, F.view[1].x, F.view[2].x); let ry = vec3f(F.view[0].y, F.view[1].y, F.view[2].y);
  let ex = (rx - dir * (dot(gn, rx) * idn)) * px; let ey = (ry - dir * (dot(gn, ry) * idn)) * px;
  let gx = vec2f(dot(ex, F.ssvX.xyz), dot(ex, F.ssvY.xyz)); let gy = vec2f(dot(ey, F.ssvX.xyz), dot(ey, F.ssvY.xyz));
  let foot = sqrt(sqrt(dot(gx, gx) * dot(gy, gy)));
  let fp = min(foot * F.ssvF.w, 3.5);
  let v = ssvEval(c, g, fp, vec4f(gx, gy) * F.ssvA.zwzw * F.ssvD.z);
  return mix(1.0, v, F.sunColor.w);
}

fn ssvQuick(wp: vec3f) -> f32 { return ssvQuickRaw(wp) * cloudSun(wp); }
fn ssvQuickRaw(wp: vec3f) -> f32 {
  let c = ssvCoord(wp);
  if (!ssvInside(c)) { return 1.0; }
  let z = c.z - 0.06;
  let e = F.ssvA.zw * vec2f(1.2, 0.6);
  return 0.5 * (ssvCmp(c.xy + e, z) + ssvCmp(c.xy - e, z));
}

fn ssvLit(wp: vec3f, n: vec3f) -> f32 {
  var gn = n;
  if (dot(ssvGeoN, ssvGeoN) > 0.5) { gn = select(-ssvGeoN, ssvGeoN, dot(ssvGeoN, F.sunDir.xyz) >= 0.0); }
  return ssvSurface(wp, gn);
}

fn sunShadowRGB(wp: vec3f, n: vec3f, fragCoord: vec2f) -> vec3f { return vec3f(ssvLit(wp, n) * cloudSun(wp)); }

fn dynShadow(wp: vec3f) -> f32 {
  if (F.look[1].z <= 0.0) { return 1.0; }
  let fm = engMShadow(ssvCoord(wp).xyz); if (fm.y >= 1.0) { return fm.x; }
  if (fm.y > 0.0) { return mix(engMCoarse(wp), fm.x, fm.y); }
  return engMCoarse(wp);
}
${LEAF_WGSL}
fn engMCoarse(wp: vec3f) -> f32 {
  if (F.look[1].z <= 0.0) { return 1.0; }
  let c = ssvCoord(wp); let uv = (c.xy - F.look[1].xy) * F.look[1].zw;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let z = (c.z - select(0.03, 0.003, F.ext[32].x > 0.5)) * F.ssvB.z; let e = 1.0 / 1024.0;
  return 0.25 * (textureSampleCompareLevel(dynMap, shadowSamp, uv + vec2f(e, e), z) + textureSampleCompareLevel(dynMap, shadowSamp, uv + vec2f(-e, e), z)
    + textureSampleCompareLevel(dynMap, shadowSamp, uv + vec2f(e, -e), z) + textureSampleCompareLevel(dynMap, shadowSamp, uv - vec2f(e, e), z));
}

fn liveBoth(now: vec3f, rest: vec3f, rad: f32) -> vec2f {
  let z0 = min(now.z * F.ssvB.z, 0.9999); let z1 = min(rest.z * F.ssvB.z, 0.9999);
  let a = (now.xy * F.ssvA.xy * 0.5 - F.ext[0].xy); let b = rest.xy * F.ssvA.xy * 0.5;
  let ka = vec2f(F.ext[0].z); let kb = F.ssvA.zw * 2.0;
  var s = vec2f(0.0);
  ${disc(6, (v) => `{ let o = ${v} * rad; s += vec2f(textureSampleCompareLevel(liveNow, shadowSamp, (a + o) * ka, z0), textureSampleCompareLevel(liveRest, shadowSamp, (b + o) * kb, z1)); }`, 0.5)}
  return s / 6.0;
}
fn liveApply(v: f32, wp: vec3f) -> f32 {
  if (F.ext[0].w <= 0.0 || F.sunColor.w <= 0.0) { return v; }
  let p = wp + shadowRest;
  var c0 = ssvCoord(wp); var c1 = ssvCoord(p);
  let e = abs((c1.xy * F.ssvA.xy * 0.5 - F.ext[0].xy) * F.ext[0].z * 2.0 - 1.0);
  let w = 1.0 - smoothstep(0.75, 0.95, max(e.x, e.y));
  if (w <= 0.0) { return v; }
  let leaf = ssvLeaf > 0.5;
  let back = select(0.0, 1.0 - smoothstep(-0.2, 0.1, dot(ssvGeoN, F.sunDir.xyz)), leaf);
  let bias = mix(0.05, F.ssvG.z + F.ssvG.w * 0.5, ssvLeaf);
  c0.z -= bias; c1.z -= bias;
  let d = liveBoth(c0.xyz, c1.xyz, mix(1.0, 2.0, back));
  let k = w * F.ext[0].w * F.sunColor.w * (1.0 - back * F.ssvH.x);
  let ch = d.x - d.y;
  let solid = mix(v, mix(1.0, d.x, F.sunColor.w), saturate(abs(ch) * 2.5) * w * F.ext[0].w);
  return mix(solid, saturate(v + ch * k), back);
}
fn sunShadow(wp: vec3f, n: vec3f, fragCoord: vec2f) -> f32 {
  let s = liveApply(sunShadowStatic(wp, n, fragCoord), wp);
  if (s <= 0.0) { return 0.0; }
  return dynShadow(wp + ssvGeoN * select(0.01, 0.002, F.ext[32].x > 0.5) * sign(dot(ssvGeoN, F.sunDir.xyz))) * s * cloudSun(wp);
}
fn sunShadowStatic(wp: vec3f, n: vec3f, fragCoord: vec2f) -> f32 {
  let p = wp + shadowRest;
  var v = 0.0; var w = 0.0;
  if (ssvLeaf > 0.5) {
    let sl = dot(ssvGeoN, F.sunDir.xyz);
    let b = 1.0 - smoothstep(-0.2, 0.1, sl);
    let ab = saturate((p.y - F.ssvH.yz) * 3.0);
    w = mix(ab.y, ab.x, b);
    if (w > 0.0) {
      v = ssvLeafLit(p, select(-ssvGeoN, ssvGeoN, sl >= 0.0), b);
      if (w >= 1.0) { return v; }
    }
  }
  return mix(ssvLit(p, n), v, w);
}

fn sunShadowTint(shadow: f32) -> vec3f { return vec3f(1.0); }

fn sunTransmittanceCheap(wp: vec3f) -> vec3f { return vec3f(ssvQuick(wp)); }
fn sunShadowCheap(wp: vec3f) -> f32 { return ssvQuick(wp); }

fn sunShadowGlass(wp: vec3f) -> f32 { return ssvGlassRaw(wp) * cloudSun(wp); }
fn ssvGlassRaw(wp: vec3f) -> f32 {
  let c = ssvCoord(wp);
  if (!ssvInside(c)) { return 1.0; }
  let z = min(c.z * F.ssvB.z, 0.9999);
  let e = F.ssvA.zw * F.ssvD.w;
  let o = vec2f(e.x, e.y * 0.5);
  let v = 0.25 * (textureSampleCompareLevel(ssvSolid, shadowSamp, c.xy + o, 0, z) + textureSampleCompareLevel(ssvSolid, shadowSamp, c.xy - o, 0, z)
    + textureSampleCompareLevel(ssvSolid, shadowSamp, c.xy + vec2f(-0.5 * e.x, e.y), 0, z) + textureSampleCompareLevel(ssvSolid, shadowSamp, c.xy + vec2f(0.5 * e.x, -e.y), 0, z));
  return mix(1.0, v, F.sunColor.w);
}

fn sunShadowGround(wp: vec3f) -> vec3f { return vec3f(ssvSurface(wp, vec3f(0.0, 1.0, 0.0)) * cloudSun(wp)); }

fn sunVisVolume(wp: vec3f) -> vec2f {
  let c = ssvCoord(wp);
  if (!ssvInside(c)) { return vec2f(1.0); }
  return vec2f(ssvCmp(c.xy, c.z), 1.0);
}
`;
