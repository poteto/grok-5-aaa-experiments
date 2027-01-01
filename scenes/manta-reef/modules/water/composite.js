import { fxOn } from '../../engine/xtr-switches.js';

import { shaderModule, FULLSCREEN_VS } from '../../engine/gpu.js';
import { SURFACE_WGSL } from './surface.js';
import { SWELL_WGSL } from './common.js';
import { BODY_WGSL } from './bodyshadow.js';
import { CAL_HAZE, CAL_X, SKY_WGSL, GLARE_WGSL } from './color.js';
import { BODY_TAG } from './bodyceiling.js';
import { FISH_TAG, FISH_WATER_WGSL } from './fishwater.js';
import { FT_CARRY_IN } from '../reef/finetex/carry.js';

const COMPOSITE_WGSL =
  SKY_WGSL +
  GLARE_WGSL +
  FISH_WATER_WGSL +
  FT_CARRY_IN +
  `
@group(2) @binding(0) var hdrTex: texture_2d<f32>;
@group(2) @binding(1) var depthTex: texture_depth_2d;
@group(2) @binding(3) var wWaveSlope: texture_2d_array<f32>;
@group(2) @binding(4) var wWaveDisp: texture_2d_array<f32>;
@group(2) @binding(5) var bodyTex: texture_2d<f32>;

//
fn reflectionRadiance(p: vec3f, R: vec3f) -> vec4f {
  let down = max(-R.y, 0.02);
  let zf = max(seaZ(wBottomHeight(p.xz)), 1.0);
  let r = min(zf / down, 200.0);
  let k = W.cEff + W.Kd * down;
  let hit = p + R * r;
  let z = wDepth(hit);
  let c = wSliceC(wQ(hit), z, 3.0);
  let beam = wEbeamPerp(z) * W.sunDirW.w;
  let E = beam * mix(1.0, c, 0.7) + max(wEd(z) - beam, vec4f(0.0));
  let L = W.refl * (1.0 - 0.6 * down) * (1.0 - exp(-k * r)) / k * W.light2.w;
  return L + exp(-W.betaD * r) * wBottomAlbedo(hit.xz) * E / PI * vec4f(1.0, 0.97, 0.92, 0.88);
}
` +
  SURFACE_WGSL +
  BODY_WGSL +
  `

fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let p = frame.invViewProj * vec4f(ndc, d, 1.0);
  return p.xyz / p.w;
}
fn worldAtPx(px: vec2i) -> vec3f {
  let q = clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1);
  return worldFromDepth((vec2f(q) + 0.5) * frame.resolution.zw, max(textureLoad(depthTex, q, 0), 1e-6));
}
//
fn onBody(a: f32, cov: f32, p: vec3f) -> f32 {
  if (W.look4.w > 0.5) { if (ftCarried(a / cov)) { return 0.0; } return saturate((a / cov - 1.0) / ${(BODY_TAG - 1).toFixed(1)}); }
  let db = min(min(distance(p, W.body.xyz), distance(p, W.more[0].xyz)), min(distance(p, W.more[1].xyz), distance(p, W.more[2].xyz)));
  return 1.0 - smoothstep(2.4, 3.2, db);
}

//
fn onFish(a: f32, cov: f32) -> f32 { return saturate((1.0 - a / cov) / ${(1 - FISH_TAG).toFixed(2)}); }

fn viewRay(uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let p = frame.invViewProj * vec4f(ndc, 1.0, 1.0);
  return normalize(p.xyz / p.w - frame.camPos.xyz);
}

//
fn hitSurface(o: vec3f, v: vec3f) -> f32 {
  if (v.y <= 1e-4) { return -1.0; }
  var t = (SEA - o.y) / v.y;
  for (var i = 0; i < 3; i++) {
    let p = o + v * t;
    let h = waveHeight(p.xz);
    t = (SEA + h - o.y) / v.y;
  }
  return max(t, 0.0);
}

//
fn wLayer(q: vec2i, uv: vec2f, v: vec3f, c: vec4f, d: f32) -> vec3f {
  let wp = worldFromDepth(uv, d); let r = distance(wp, frame.camPos.xyz);
  let m = wCell(vec3f(uv, r));
  let sl = c.rgb;
  let S4 = wCellAt(m, 1.0); let S = S4.rgb; let L = wCellAt(m, 0.0) * vec4f(vec3f(S4.a), 1.0);
  if (onFish(c.a, 1.0) > 0.5) { return wFishOver(sl, L, S, r); }
  return max(wSharedOver(sl, L, S, v, r), vec3f(0.0)) * ftCarriedGain(c.a);
}
//
fn wTag(a: f32) -> f32 { return select(select(1.0, ${BODY_TAG}.0, a > ${(1 + BODY_TAG) / 2}.0), ${FISH_TAG.toFixed(2)}, a < ${((1 + FISH_TAG) / 2).toFixed(2)}); }
//
//
fn wEdgeOver(px: vec2i, uv: vec2f, v: vec3f, c: vec4f, es: vec3f) -> vec3f {
  let mx = vec2i(frame.resolution.xy) - 1; let mid = sqrt(es.x * es.y);
  var qn = px; var qf = px; var bn = 9.0; var bf = 9.0;
  for (var k = 0; k < 16; k++) {
    let j = k & 7; let i = select(j, j + 1, j >= 4); let st = 1 + (k >> 3);
    if (k == 8 && bn < 9.0 && bf < 9.0) { break; }
    let o = vec2i(i % 3 - 1, i / 3 - 1) * st; let q = clamp(px + o, vec2i(0), mx);
    let e = wEdgeSpan(q); let w = length(vec2f(o));
    if (e.y <= 0.0 || e.x > e.y * 1.25) { continue; }
    if (e.y > mid) { let s = w + 4.0 * abs(log(e.x / es.x)); if (s < bn) { bn = s; qn = q; } }
    else if (e.x < mid) { let s = w + 2.0 * abs(log(e.y / es.y)); if (s < bf) { bf = s; qf = q; } }
  }
  let f = es.z; var cn = c; var cf = c;
  if (bn < 9.0 && bf < 9.0) {
    cn = textureLoad(hdrTex, qn, 0); cf = textureLoad(hdrTex, qf, 0);
    //
    let sum = cn.rgb * f + cf.rgb * (1.0 - f);
    let g = clamp(c.rgb / max(sum, vec3f(1e-5)), vec3f(0.5), vec3f(2.0));
    cn = vec4f(cn.rgb * g, cn.a); cf = vec4f(cf.rgb * g, cf.a);
  } else if (bf < 9.0) {
    cf = textureLoad(hdrTex, qf, 0); cf = vec4f(min(cf.rgb, c.rgb / (1.0 - f)), cf.a);
    cn = vec4f(max((c.rgb - cf.rgb * (1.0 - f)) / f, vec3f(0.0)), wTag((c.a - cf.a * (1.0 - f)) / f));
  } else if (bn < 9.0) {
    cn = textureLoad(hdrTex, qn, 0); cn = vec4f(min(cn.rgb, c.rgb / f), cn.a);
    cf = vec4f(max((c.rgb - cn.rgb * f) / (1.0 - f), vec3f(0.0)), wTag((c.a - cn.a * f) / (1.0 - f)));
  }
  return mix(wLayer(qf, uv, v, cf, es.y), wLayer(qn, uv, v, cn, es.x), f);
}

@fragment fn fsComposite(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let uv = i.uv;
  let d = textureLoad(depthTex, px, 0);
  let o = frame.camPos.xyz;
  let v = viewRay(uv);
  let dvx = dpdx(v); let dvy = dpdy(v);
  var col = vec3f(0.0);
  var cov = 0.0;
  if (d > 0.0) {
    cov = coverage(px);
    let wp = worldFromDepth(uv, d);
    let r = distance(wp, o);
    //
    let px4 = textureLoad(hdrTex, px, 0);
    let src = px4.rgb / cov;
    let m = wCell(vec3f(uv, r));
    let S4 = wCellAt(m, 1.0); let S = S4.rgb; let L = wCellAt(m, 0.0) * vec4f(vec3f(S4.a), 1.0);
    let es = wEdgeSplit(px);
    if (es.z > 0.0 && cov >= 1.0) {
      col = wEdgeOver(px, uv, v, px4, es);
    } else {
    var o3 = vec3f(0.0);
    let ofs = onFish(px4.a, cov);
    if (ofs < 1.0) {
      let sl = src;
      o3 = max(wSharedOver(sl, L, S, v, r), vec3f(0.0)) * ftCarriedGain(px4.a / cov);
    }
    if (ofs > 0.0) { o3 = mix(o3, wFishOver(src, L, S, r), ofs); }
    col = o3 * cov;
    }
  }
  if (cov < 1.0) {
    let tS = hitSurface(o, v);
    var tV = W.vol.x; var tR = W.vol.x; var lit = vec3f(0.0);
    if (tS > 0.0) {
      let p = o + v * tS;
      let pixAng = 2.0 / (frame.resolution.y * frame.proj[1][1]);
      //
      let vy = max(v.y, 0.05);
      let fx = tS * (dvx.xz - v.xz * (dvx.y / vy));
      let fy = tS * (dvy.xz - v.xz * (dvy.y / vy));
      let Ls = surfaceRadiance(p, v, fx, fy, pixAng);
      //
      tR = tS;
      //
      let tO = tS * (seaZ(o.y) / max(SEA - o.y, 1.0));
      let tW = tO / ${CAL_HAZE}; tV = tW;
      for (var j = 0; j < 4; j++) {
        let k = W.clear.x * exp(-tV / W.clear.y);
        tV = max(tV - (tV - k * tV - tW) / max(1.0 - k * (1.0 - tV / W.clear.y), 0.2), 0.0);
      }
      lit = camToRgb(Ls * exp(-W.betaD * tO));
    }
    //
    let S4 = wCellAt(wCell(vec3f(uv, tR)), 1.0);
    let veil = wCellAt(wCell(vec3f(uv, tV)), 0.0).rgb * S4.a;
    let fl = wVeilFloor(v) * redFloorWeight(gamutClip(veil));
    lit = wColSky(gamutClip(lit), veil, v);
    col += (redFloor(gamutClip(lit + veil), fl) + S4.rgb) * (1.0 - cov);
  }
  return vec4f(max(col, vec3f(0.0)), 1.0);
}
`;

export function createComposite(engine, lightBGL, lightingWGSL, bodyView) {
  const d = engine.device;
  const entries = [
    { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
    { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
    { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
    { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
  ];
  const ms = engine.sampleCount === 4 && fxOn('edgeBlend');
  engine.coverageResolve = ms;
  if (ms)
    entries.push({
      binding: 10,
      visibility: GPUShaderStage.FRAGMENT,
      texture: { sampleType: 'depth', multisampled: true },
    });
  const bgl = d.createBindGroupLayout({ entries });
  const COV = ms
    ? `@group(2) @binding(10) var depthMS: texture_depth_multisampled_2d;
fn coverage(px: vec2i) -> f32 {
  let s = vec4f(textureLoad(depthMS, px, 0), textureLoad(depthMS, px, 1), textureLoad(depthMS, px, 2), textureLoad(depthMS, px, 3));
  return max(dot(select(vec4f(0.0), vec4f(0.25), s > vec4f(0.0)), vec4f(1.0)), 0.25);
}
fn wEdgeSpan(px: vec2i) -> vec2f {
  let s = vec4f(textureLoad(depthMS, px, 0), textureLoad(depthMS, px, 1), textureLoad(depthMS, px, 2), textureLoad(depthMS, px, 3));
  return vec2f(max(max(s.x, s.y), max(s.z, s.w)), min(min(s.x, s.y), min(s.z, s.w)));
}
//
fn wEdgeSplit(px: vec2i) -> vec3f {
  let s = vec4f(textureLoad(depthMS, px, 0), textureLoad(depthMS, px, 1), textureLoad(depthMS, px, 2), textureLoad(depthMS, px, 3));
  let hi = max(max(s.x, s.y), max(s.z, s.w)); let lo = min(min(s.x, s.y), min(s.z, s.w));
  if (lo <= 0.0 || hi < lo * 1.3) { return vec3f(hi, lo, 0.0); }
  let n = select(vec4f(0.0), vec4f(1.0), s > vec4f(sqrt(hi * lo)));
  let k = dot(n, vec4f(1.0));
  return vec3f(dot(s, n) / k, dot(s, 1.0 - n) / (4.0 - k), k * 0.25);
}`
    : 'fn coverage(px: vec2i) -> f32 { return 1.0; }\nfn wEdgeSpan(px: vec2i) -> vec2f { return vec2f(0.0); }\nfn wEdgeSplit(px: vec2i) -> vec3f { return vec3f(0.0); }';
  const mod = shaderModule(
    d,
    lightingWGSL.prefix + lightingWGSL.light + SWELL_WGSL + FULLSCREEN_VS + COV + COMPOSITE_WGSL,
    'water.composite',
  );
  const pipe = d.createRenderPipeline({
    label: 'water.composite',
    layout: d.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, lightBGL, bgl] }),
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: { module: mod, entryPoint: 'fsComposite', targets: [{ format: 'rgba16float' }] },
  });
  const cache = new Map();
  return {
    pipe,
    bgl,
    bindGroup(hdrView, depthView, aoView, waves) {
      const key = hdrView;
      let e = cache.get(key);
      if (!e || e.depthView !== depthView || e.aoView !== aoView) {
        if (cache.size > 6) cache.clear();
        e = {
          depthView,
          aoView,
          bg: d.createBindGroup({
            layout: bgl,
            entries: [
              { binding: 0, resource: hdrView },
              { binding: 1, resource: depthView },
              { binding: 3, resource: waves.slopeView },
              { binding: 4, resource: waves.dispView },
              { binding: 5, resource: bodyView },
              ...(ms ? [{ binding: 10, resource: engine.targets.depthMS.view }] : []),
            ],
          }),
        };
        cache.set(key, e);
      }
      return e.bg;
    },
  };
}
