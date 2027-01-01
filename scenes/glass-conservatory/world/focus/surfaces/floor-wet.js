import { FM } from './floor-map.js';
const f = (v) => (+v).toFixed(4);
const NX = Math.ceil((FM.x1 - FM.x0) / FM.c) * FM.c,
  NZ = Math.ceil((FM.z1 - FM.z0) / FM.c) * FM.c;
export const FLOOR_MAP_WGSL = `
fn srfFloor(p: vec2f) -> vec4f {
  return textureSampleLevel(srfFloorTex, linSamp, (p - vec2f(${f(FM.x0)}, ${f(FM.z0)})) / vec2f(${f(NX)}, ${f(NZ)}), 0.0);
}
`;
const sub = (s, a, b) => {
  if (!s.includes(a)) {
    console.warn('floor: anchor missing ' + a.slice(0, 40));
    return s;
  }
  return s.replace(a, () => b);
};
const SHORE = 3;

const TUNE = /* wgsl */ `
fn srfWetT(p: vec2f, clay: f32) -> vec4f {
  let corr = 1.0 - smoothstep(-10.5, -9.0, p.y);
  let door = smoothstep(3.0, 7.0, p.y);
  var t = mix(vec4f(-0.03, 1.3, 0.9, 0.5), vec4f(-0.06, 1.1, 0.95, 0.6), door);
  t = mix(t, vec4f(-0.03, 1.2, 0.85, 0.5), corr);
  t = mix(t, vec4f(-0.08, 1.0, 0.8, 0.4), clay);
  return t;
}
fn srfBreak() -> f32 { return 1.0; }

fn srfPart(p: vec2f, clay: f32) -> f32 {
  return (1.0 - step(0.5, srfD(0))) * (1.0 - clay) * smoothstep(-8.0, -6.0, p.y);
}
fn srfPartK() -> f32 { return 1.0; }
// Ragged shore field in roughly -1..1, filtered by distance.
fn srfShore(p: vec2f, size: f32, dist: f32) -> vec3f {
  let fp = dist * F.viewport.w * 2.0 / F.proj[1][1] * 2.5;
  let lod = log2(max(fp / size * 1024.0, 1.0));
  return (srfLod(p / size, ${SHORE}, lod).rgb - 0.5) * 3.0;
}`;

export function field(src) {
  let s = src;
  s = sub(
    s,
    'let lev0 = water + basin - 0.95 + clay * 0.05;',
    `let sOn = step(0.5, srfK(0)); let sT = srfWetT(p, clay); let sM = srfFloor(p);
  let sDist = length(wp - F.camPos.xyz);
  let sA = srfShore(p, mix(1.7, 2.3, clay), sDist); let sB = srfShore(p.yx + 0.37, 0.6, sDist);
  let sShape = (sM.r - 0.5) * 1.5;

  let sCap = mix(1.0, 1.15, clay); let sW = select(water, sCap + (water - sCap) * 0.4, water > sCap);
  let sBasin = big.z * 0.8 + mid.x * mix(0.7, 1.4, clay) + dish.x * mix(0.3, 0.5, clay) + sShape * sT.y + low + sA.y * 0.16 * srfBreak();
  let sL0 = sW + sBasin - 0.95 + clay * 0.05 - sT.x;

  let sP = srfPart(p, clay) * sOn; let sK = srfPartK();
  let sBroad = sL0 - sShape * sT.y;
  let sHeld = select(sBroad, 0.08 + (sBroad - 0.08) * 0.4, sBroad > 0.08) - mix(0.02, 0.12, sK);
  let sOwn = sShape * 1.9 + (sM.a - 0.5) * 0.25 + sA.z * 0.12;
  let sL1 = mix(sL0, sHeld + sOwn, sP);
  let lev0 = mix(water + basin - 0.95 + clay * 0.05, sL1, sOn);`,
  );
  s = sub(
    s,
    'let lev = lev0 + (fine.x * 0.4 + grit * 0.22) * B.w * mix(1.0, 0.6, clay);',
    `let sJ = (1.0 - smoothstep(0.0, 0.1 + 0.08 * sP, sM.g + sB.z * (0.03 + 0.06 * sP))) * (1.0 - clay) * (1.0 - far * (1.0 - 0.6 * sP)) * (1.0 + 0.5 * sP);
  let lev = lev0 + mix((fine.x * 0.4 + grit * 0.22) * B.w * mix(1.0, 0.6, clay), (sA.x * mix(0.1, 0.06, clay) + sB.x * mix(0.04, 0.015, clay)) * srfBreak() - sJ * 0.1, sOn);`,
  );
  s = sub(
    s,
    'let damp = max(pool, smoothstep(-0.06, 0.12, shore) * 0.7 + 0.3 * smoothstep(0.05, 0.45, shore));',
    `let sShore = shore + sOn * (sShape * 0.25 + max(sL0 + 0.25, 0.0) * 0.5 * sOn + (1.0 - sOn) * max(lev0 + 0.25, 0.0) * 0.5);
  let damp = max(pool, smoothstep(-0.06, 0.12, sShore) * 0.7 + 0.3 * smoothstep(0.05, 0.45, sShore));`,
  );
  s = sub(s, 'let e = 0.01 + 0.035 * far;', 'let e = 0.01 + 0.035 * far + 0.012 * sOn + 0.015 * sP;');
  return FLOOR_MAP_WGSL + TUNE + s;
}

export function post(src) {
  let s = src;
  s = sub(
    s,
    'let skin = saturate((W4.z + 0.45) * 2.5 + (0.5 - Q.h) * 2.0 * LB.w + (B.r - 0.5)) * fdamp * (1.0 - mk);',
    `let pOn = step(0.5, srfK(0)); let pT = srfWetT(wp.xz, fclay);
    let pP = srfPart(wp.xz, fclay) * pOn;
    let skin = saturate((W4.z + 0.45) * 2.5 + (0.5 - Q.h) * 2.0 * LB.w + (B.r - 0.5)) * fdamp * (1.0 - mk) * mix(1.0, 0.5 + 0.5 * pT.w, pOn) * (1.0 - 0.4 * pP);`,
  );
  s = sub(s, 'fpool * 0.9));', 'fpool * (0.9 - 0.3 * pP)));');
  s = sub(
    s,
    'rough = mix(dry, mix(0.5, 0.62, fclay), fdamp);',
    'rough = mix(dry, mix(mix(0.5, 0.56, pOn), 0.62, fclay), fdamp);',
  );
  s = sub(s, 'spec *= 1.0 - 0.8 * fpool;', 'spec *= 1.0 - mix(0.8, 0.6, pOn) * fpool;');
  return s;
}

const REFL = /* wgsl */ `
fn srfRefl(o: vec3f, d: vec3f, lod: f32) -> vec4f {
  var t = 0.15; var st = 0.12; var hit = vec4f(0.0); var near = vec4f(0.0);
  for (var i = 0; i < 24; i++) {
    let q = toUV(o + d * t);
    if (q.z < 0.1 || any(q.xy < vec2f(0.0)) || any(q.xy > vec2f(1.0))) { break; }
    let dz = q.z - sDepth(q.xy); let th = st * 1.5 + 0.2;
    if (dz > 0.0 && dz < th) {
      var a = t - st; var b = t;
      for (var k = 0; k < 4; k++) {
        let m = 0.5 * (a + b); let r = toUV(o + d * m); if (r.z > sDepth(r.xy)) { b = m; } else { a = m; }
      }
      let r = toUV(o + d * b); let e = min(r.xy, 1.0 - r.xy);
      hit = vec4f(min(textureSampleLevel(matTex0, linSamp, r.xy, lod).rgb, vec3f(60.0)), smoothstep(0.0, 0.12, min(e.x, e.y)) * smoothstep(24.0, 17.0, f32(i)));
      break;
    }
    if (dz >= th && near.a <= 0.0) {
      let e = min(q.xy, 1.0 - q.xy);
      near = vec4f(min(textureSampleLevel(matTex0, linSamp, q.xy, 3.0).rgb, vec3f(30.0)), 0.6 * smoothstep(0.0, 0.12, min(e.x, e.y)) * (1.0 - smoothstep(th, th + 4.0, dz)) + 0.001);
    }
    t += st; st *= 1.14;
  }
  if (hit.a > 0.98) { return hit; }
  let sky = skyRadiance(vec3f(d.x, max(d.y, 0.03), d.z));
  let c = cacheTrace(o, d, 0.3, 1.1, 36);
  var back = c.rgb + c.a * sky * 0.7 * smoothstep(-0.1, 0.5, d.y + 0.25);
  back = mix(back, near.rgb, near.a);
  return vec4f(mix(back, hit.rgb, hit.a), hit.a);
}`;

export function film(src) {
  let s = src;
  s = sub(
    s,
    'let film = smoothstep(-0.05, 0.2, W4.z + 0.22 + g4.x * 0.7 * B.w) * W4.x * B.x * 0.3;',
    `let fOn = step(0.5, srfK(0)); let fT = srfWetT(p, clay);
  let fA = srfShore(p + 1.3, 1.3, dist); let fB = srfShore(p.yx, 0.45, dist);
  let film0 = smoothstep(-0.05, 0.2, W4.z + 0.22 + g4.x * 0.7 * B.w) * W4.x * B.x * 0.3;

  let film1 = smoothstep(-0.02, 0.06 + 0.1 * far, W4.z + 0.12 + fA.y * 0.1 + fB.x * mix(0.06, 0.03, clay)) * W4.x * B.x * 0.3 * (0.4 + fT.w);
  let fP = srfPart(p, clay) * fOn; let fK = srfPartK() * fP;
  let film = mix(film0, film1, fOn) * (1.0 - 0.4 * fP);`,
  );
  s = sub(
    s,
    'let pool = W4.y;',
    `//
  let fDeep = smoothstep(0.0, 0.22, W4.z);
  let fGap = smoothstep(-0.9, -0.3, fA.x * 0.7 + fB.x * 0.6 + fDeep * 1.2 + (1.0 - srfBreak()) * 0.8 + 0.1);
  let pool = W4.y * mix(1.0, mix(mix(0.35, 0.8, clay), 1.0, fGap) * mix(0.8, 1.0, fDeep), fOn);`,
  );
  s = sub(
    s,
    'var sl = g8.xy * 0.015 * pool + g4.zw * 0.12 * rough * (1.0 - 0.6 * far);',
    'var sl = mix(g8.xy * 0.015 * pool + g4.zw * 0.12 * rough * (1.0 - 0.6 * far), (fB.xy * 0.02 + g4.zw * 0.05) * rough * (1.0 - W4.y) * (1.0 - 0.6 * far), fOn);',
  );
  s = sub(s, '* 0.012 * (1.0 - clay)', '* mix(0.012, 0.004, fOn) * (1.0 - clay)');
  s = sub(
    s,
    'jt * (0.012 + 0.08 * rough)',
    'jt * mix(0.012 + 0.08 * rough, 0.012 + 0.03 * (1.0 - fDeep) + 0.06 * (1.0 - W4.y), fOn)',
  );
  s = sub(
    s,
    'if (F.cacheInv.w > 0.5 && glassHouseMask(si.wp) > 0.5) { refl = reflectScene(si.wp + vec3f(0.0, 0.03, 0.0), R, 22); }',
    `var seen = 1.0;
  if (fOn > 0.5 && F.cacheInv.w > 0.5 && glassHouseMask(si.wp) > 0.5) { let rr = srfRefl(si.wp + vec3f(0.0, 0.03, 0.0), R, 0.8 + 0.8 * clay + 0.8 * (1.0 - fDeep) + 1.0 * (1.0 - W4.y) + 0.3 * fP + 0.5 * fK); refl = rr.rgb; seen = rr.a; }
  else if (F.cacheInv.w > 0.5 && glassHouseMask(si.wp) > 0.5) { refl = reflectScene(si.wp + vec3f(0.0, 0.03, 0.0), R, 22); }`,
  );
  s = sub(
    s,
    'let a = saturate(Fr * wet * A.w * mix(1.0, 1.15, clay));',
    `var a = saturate(Fr * wet * A.w * mix(1.0, 1.15, clay));
if (fOn > 0.5) {
  let F2 = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  a = saturate(mix(Fr, F2, 0.3) * wet * A.w * fT.z * mix(0.7, 1.0, seen));
  a *= 1.0 - 0.08 * fP - 0.12 * fK;
  refl = refl / (1.0 + luma(refl) * (mix(0.03, 0.08, clay) + 0.03 * fP));
}`,
  );
  return REFL + s;
}
