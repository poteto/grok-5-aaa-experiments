//
//
//
export const sceneCode = /*wgsl*/ `
@group(2) @binding(0) var tScene: texture_2d<f32>;
@group(2) @binding(1) var tDepth: texture_depth_2d;
fn sceneColor(uv: vec2f) -> vec3f { return textureSampleLevel(tScene, sLin, uv, 0.0).rgb; }
fn worldAt(uv: vec2f, d: f32) -> vec3f { let q = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0); return q.xyz / q.w; }
`;
const SCN = /*wgsl*/ `
fn wScr(p: vec3f) -> vec3f { let c = frame.viewProj * vec4f(p, 1.0); let n = c.xy / max(c.w, 1e-4); return vec3f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5, c.w); }
fn wDep(uv: vec2f) -> f32 { let dims = vec2f(textureDimensions(tDepth)); return textureLoad(tDepth, clamp(vec2i(uv * dims), vec2i(0), vec2i(dims) - 1), 0); }
`;
export const SPRAY_RANGE = 150;

const COMMON = /*wgsl*/ `
struct WU { absorb: vec4f, scat: vec4f, tune: vec4f, tune2: vec4f, brA: vec4f, brB: vec4f, wall: vec4f, wind: vec4f, grid: vec4f, look: vec4f };
// tune: roughness, foam, foam light, reflection lift.  tune2: displacement, wetness, debug, refraction
// brA: bridge origin xyz, dir x; brB: dir z, s0, s1, deck depth
@group(1) @binding(0) var<uniform> wu: WU;
@group(1) @binding(1) var wField: texture_2d_array<f32>;
@group(1) @binding(2) var wDet: texture_2d_array<f32>;
@group(1) @binding(3) var wEnv: texture_2d_array<f32>;
@group(1) @binding(4) var wAniso: sampler;
@group(1) @binding(5) var wWrap: sampler;
@group(1) @binding(6) var<storage, read> wRows: array<vec4f>;
@group(1) @binding(7) var wLit: texture_2d_array<f32>;   // 0 ambient + sun, 1 fog, 2 ambient direction
fn wLitAt(uv: vec2f, l: i32) -> vec4f { return textureSampleLevel(wLit, sLin, vec2f(uv.x, (uv.y * (WLH - 1.0) + 0.5) / WLH), l, 0.0); }
const WLH = 256.0;
const WTAU = 6.2831853;
fn wF(uv: vec2f, l: i32) -> vec4f { return textureSampleLevel(wField, sLin, uv, l, 0.0); }
fn wH2(p: vec2f) -> vec2f { return hash33(vec3f(p, 7.31)).xy; }
fn wFres(c: f32) -> f32 { let m = 1.0 - saturate(c); let m2 = m * m; return 0.02 + 0.98 * m2 * m2 * m; }
fn wDt() -> f32 { return clamp(frameTime() - framePrevTime(), 0.0, 0.1); }
fn wSun(p: vec3f) -> f32 { let v = sunVisVolume(p); if (v <= 0.001) { return 0.0; } return v * sunAtt(p) * wSteam(p); }
fn wFogTo(p: vec3f) -> vec4f { let dc = p - frame.camPos.xyz; let dl = max(length(dc), 1e-3); return fogInt(frame.camPos.xyz, dc / dl, dl, 4, 0.5); }
// irradiance on froth: it gathers light from the whole sky and bounces between heaps
fn wFroth(alb: vec3f, amb: vec3f, sun: f32, n: vec3f, shade: f32) -> vec3f {
  let dif = saturate((dot(n, frame.sunDir.xyz) + 0.25) / 1.25);
  return alb * (amb * wu.tune.z + frame.sunE.rgb * (sun * dif * shade * 0.7));
}
`;

const refl2 = /*wgsl*/ `
fn wBaseR(V: vec3f, B: vec4f) -> vec3f { let n = normalize(vec3f(-B.x * 0.6, 1.0, -B.y * 0.6)); let r = reflect(-V, n); return normalize(mix(vec3f(r.x, abs(r.y) + 0.01, r.z), vec3f(-V.x, abs(V.y) + 0.03, -V.z), 0.35 + 0.3 * B.w)); }
// Screen-space trace for nearby walls, boulders and the bridge; the skyline table fills in where the ray leaves the screen.
var<private> wNear: f32;
fn wZ(uv: vec2f) -> f32 { return wNear / max(wDep(uv), 1e-7); }
fn wUV(c: vec4f) -> vec2f { let n = c.xy / max(c.w, 1e-4); return vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5); }
fn wReflect2(p: vec3f, R: vec3f, sig: f32, st: f32, amb: vec3f, fog: vec4f, F: f32) -> vec3f {
  if (F < select(0.05, 0.03, WREF)) { return wReflect(p, R, sig, st, amb); }
  let c0 = frame.viewProj * vec4f(p, 1.0); let dc = frame.viewProj * vec4f(R, 0.0);
  let n = select(7, 24, WREF); let grow = select(1.95, 1.24, WREF);
  var tt = select(1.0, 0.7, WREF); var prev = 0.1; var hitC = vec3f(0.0); var w = 0.0;
  for (var k = 0; k < 24; k++) {
    if (k >= n) { break; }
    let cc = c0 + dc * tt; let uv = wUV(cc);
    if (cc.w < 0.3 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { break; }
    let dz = cc.w - wZ(uv);
    if (dz > 0.0) {
      if (dz > (tt - prev) * 1.5 + 1.0 + 0.03 * cc.w) { break; }
      var a = prev; var b = tt;
      let nr = select(3, 4, WREF);
      for (var m = 0; m < 4; m++) { if (m >= nr) { break; } let md = 0.5 * (a + b); let c2 = c0 + dc * md; if (c2.w > wZ(wUV(c2))) { b = md; } else { a = md; } }
      let hp = p + R * b; let s3 = wUV(c0 + dc * b);
      let e = min(min(s3.x, 1.0 - s3.x), min(s3.y, 1.0 - s3.y));
      let o = vec2f(0.0, clamp(sig * 0.5, 0.002, 0.02));
      let c = 0.5 * (sceneColor(s3 + o * 0.5) + sceneColor(s3 - o * 0.5));
      w = smoothstep(0.0, 0.1, e) * smoothstep(0.2, 0.8, hp.y - p.y) * (1.0 - smoothstep(0.12, 0.3, sig) * 0.6);
      hitC = min(max(c - fog.rgb, vec3f(0.0)) / max(fog.a, 0.3), vec3f(12.0));
      break;
    }
    prev = tt; tt = tt * grow + 0.3;
  }
  if (w > 0.98) { return hitC; }
  return mix(wReflect(p, R, sig, st, amb), hitC, w);
}
`;
//
const mirrorRead = `@group(2) @binding(2) var tMirror: texture_2d<f32>;
fn wMirror(uv: vec2f, p: vec3f, R: vec3f, R0: vec3f, sig: f32, st: f32, amb: vec3f) -> vec3f {
  let m0 = textureSampleLevel(tMirror, sLin, uv, 0.0);
  if (m0.a < 0.3) { return wReflect(p, R, sig, st, amb); }
  let d = mix(12.0, 30.0, smoothstep(20.0, 120.0, distance(p, frame.camPos.xyz)));
  let sh = clamp((wScr(p + R * d).xy - wScr(p + R0 * d).xy) * 0.6, vec2f(-0.03, -0.06), vec2f(0.03, 0.06));
  let m1 = textureSampleLevel(tMirror, sLin, uv + sh, 0.0);
  let m = mix(m0 / m0.a, m1 / max(m1.a, 0.01), smoothstep(0.5, 0.95, m1.a));
  return m.rgb;
}`;
//
export const fogHook = (common = '') => {
  const has = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(common || '');
  const on = has('fogApply') ? 'fogApply(c, F, frame.camPos.xyz, d / l, l)' : 'c * F.a + F.rgb';
  return (
    `\nfn wFogOn(c: vec3f, F: vec4f, p: vec3f) -> vec3f { let d = p - frame.camPos.xyz; let l = max(length(d), 1e-3); return ${on}; }\n` +
    'fn wFogT(F: vec4f, p: vec3f) -> vec3f { return max(wFogOn(vec3f(1.0), F, p) - wFogOn(vec3f(0.0), F, p), vec3f(0.0)); }\n' +
    `fn wSteam(p: vec3f) -> f32 { return ${has('steamShadow') ? 'steamShadow(p)' : '1.0'}; }\n`
  );
};

//
export const lightCode = /*wgsl*/ `
@group(1) @binding(0) var<storage, read> wLat: array<vec4f>;
struct LOut { @location(0) a: vec4f, @location(1) f: vec4f, @location(2) d: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> LOut {
  let p = wLat[u32(fc.y) * 8u + u32(fc.x)].xyz; let up = vec3f(0.0, 1.0, 0.0); let lp = p + up;
  let F = field(lp);
  let amb = mix(groundAmbient(p, up, up), fieldE(F, up), 0.35);
  var v = sunVisVolume(p + up * 0.4); if (v > 0.001) { v *= sunAtt(p) * wSteam(p); }
  let dc = lp - frame.camPos.xyz; let dl = max(length(dc), 1e-3);
  let dirv = F.g.yzw / max(F.g.x, 1e-4);
  return LOut(vec4f(finite3(amb), v), fogInt(frame.camPos.xyz, dc / dl, dl, 5, 0.5), vec4f(clamp(dirv, vec3f(-1.5), vec3f(1.5)), 0.0));
}`;

const REFL = /*wgsl*/ `// Skyline of the gorge from this station, so reflections carry the walls from any viewpoint.
fn wReflect(p: vec3f, R: vec3f, sig: f32, st: f32, amb: vec3f) -> vec3f {
  let hl = max(length(R.xz), 1e-4); let dir = R.xz / hl;
  let az = atan2(dir.y, dir.x) / WTAU;
  let hz = textureSampleLevel(wEnv, wWrap, vec2f(az, st), 0, 0.0);
  let el = atan(R.y / hl);
  let w = max(sig * 1.6, 0.03);
  let open = smoothstep(-w, w, el - hz.x);
  let rough = clamp(sqrt(sig * 1.4) * 1.2, 0.12, 1.0);
  let Ru = normalize(vec3f(R.x, max(R.y, 0.05), R.z));
  let env = envSpec(p, Ru, rough);
  let wall = wu.wall.rgb * (amb * 1.1 + frame.sunE.rgb * hz.z * 0.8);
  let sky = skyRad(normalize(vec3f(R.x, max(R.y, 0.12), R.z)));
  // baked probes carry walls and bridge near their stations; the skyline keeps them anchored elsewhere
  var col = mix(mix(wall, env, 0.55), mix(env, sky, 0.35 * smoothstep(0.05, 0.4, el - hz.x)), open);
  // bridge proxy from the layout, used when the ray crosses the deck plane
  let bd = vec2f(wu.brA.w, wu.brB.x); let bn = vec2f(-bd.y, bd.x);
  let dn = dot(R.xz, bn);
  if (wu.brB.w > 0.0 && abs(dn) > 0.02) {
    let tt = dot(wu.brA.xz - p.xz, bn) / dn;
    if (tt > 0.0 && tt < min(hz.y * 1.5 + 20.0, 250.0)) {
      let h = p + R * tt; let s = dot(h.xz - wu.brA.xz, bd); let dy = h.y - (wu.brA.y + wu.grid.z * s);
      let sf = 0.4 + sig * tt * 1.5;
      let cov = smoothstep(-sf, sf, s - wu.brB.y) * smoothstep(-sf, sf, wu.brB.z - s) * smoothstep(-sf, sf, 0.3 - dy) * smoothstep(-sf, sf, dy + wu.brB.w);
      col = mix(col, vec3f(0.14, 0.12, 0.10) * (amb * 1.3 + frame.sunE.rgb * 0.25), cov * 0.6);
    }
  }
  return col;
}

`;

//
const mirrorCode = /*wgsl*/ `
struct MOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) uv: vec2f, @location(2) amb: vec3f, @location(3) fog: vec4f };
@vertex fn vs(i: WIn) -> MOut {
  let p = i.a.xyz + vec3f(0.0, i.a.w * 0.14, 0.0);
  return MOut(frame.viewProj * vec4f(p, 1.0), p, i.b.xy, wLitAt(i.b.xy, 0).rgb, wLitAt(i.b.xy, 1));
}
@fragment fn fs(i: MOut) -> @location(0) vec4f {
  let p = i.w; let V = normalize(frame.camPos.xyz - p);
  let B = wF(i.uv, 1);
  let cc = frame.viewProj * vec4f(p, 1.0);
  wNear = i.pos.z * cc.w;
  // hidden well behind rock: nothing reads this texel
  let uv0 = wUV(cc); let tx = frame.res.zw * 6.0;
  if (max(max(wZ(uv0 + tx), wZ(uv0 - tx)), max(wZ(uv0 + tx * vec2f(1.0, -1.0)), wZ(uv0 + tx * vec2f(-1.0, 1.0)))) < cc.w - 4.0) { return vec4f(0.0); }
  let R0 = wBaseR(V, B);
  let c = wReflect2(p, R0, 0.03 + 0.05 * B.w, i.uv.y, i.amb, i.fog, 1.0);
  return vec4f(finite3(c), 1.0);
}`;

const VERT = (post) => /*wgsl*/ `@vertex fn vs(i: WIn) -> WOut {
  let f = wF(i.b.xy, 0); let t = frameTime();
  let dist = distance(i.a.xyz, frame.camPos.xyz);
  let near = 1.0 - smoothstep(select(170.0, 260.0, WREF), select(230.0, 360.0, WREF), dist);
  let p = i.a.xyz + vec3f(0.0, wLift(i, f, near, t), 0.0);
  let dt = wDt();
  // motion vectors follow the travelling froth; standing crests mostly hold still
  let mv = f.xy * dt * (1.0 - 0.6 * smoothstep(0.3, 0.9, i.a.w));
  let pp = i.a.xyz + vec3f(-mv.x, wLift(i, f, near, t - dt), -mv.y);
  var o: WOut;
  o.pos = frame.viewProj * vec4f(p, 1.0); o.w = p; o.pw = pp; o.uv = i.b; o.rb = i.c; o.heap = i.a.w * smoothstep(0.0, 0.4, f.z) * wu.tune2.x;
  ${
    post
      ? 'o.amb = wLitAt(i.b.xy, 0); o.ambD = wLitAt(i.b.xy, 2); o.fog = wLitAt(i.b.xy, 1); o.tr = wFogT(o.fog, p);'
      : `let up = vec3f(0.0, 1.0, 0.0); let F = field(i.a.xyz + up);
  o.amb = vec4f(mix(groundAmbient(i.a.xyz, up, up), fieldE(F, up), 0.35), 0.0); o.ambD = vec4f(clamp(F.g.yzw / max(F.g.x, 1e-4), vec3f(-1.5), vec3f(1.5)), 0.0); o.fog = vec4f(0.0, 0.0, 0.0, 1.0);`
  }
  return o;
}

`;

//
export const surfaceCode = (ref, post, mirror = false, trim = false) =>
  COMMON +
  (post ? SCN : '') +
  /*wgsl*/ `
const WREF = ${ref ? 'true' : 'false'};
struct WIn { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct WOut {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) uv: vec4f, @location(3) rb: vec4f,
  @location(4) amb: vec4f, @location(5) ambD: vec4f, @location(6) fog: vec4f, @location(7) heap: f32, @location(8) tr: vec3f };

// Standing oscillations wander in phase so that no rhythm settles into a fixed period.
fn wSw(t: f32, w: f32, p: f32) -> f32 { return sin(t * w + p + 2.6 * sin(t * w * 0.2171 + p * 1.7 + 1.3 * sin(t * 0.131 + p * 0.7))); }
fn wBreathe(p: vec2f, t: f32) -> f32 { return wSw(t, 3.3, p.x * 0.9 + p.y * 0.6) * 0.6 + wSw(t, 5.1, -p.x * 1.3 + p.y * 1.1) * 0.4; }
// Churn turns over in place. Two staggered generations of heaps, each lasting WCHURN seconds with its own offset,
// roll slowly back upstream while they live. Returns (density, slope across, slope along, grain).
const WCHURN = 0.9;
const WBACK = 0.8;   // m/s of backwash in a full roller
const WCW = 1.0 / 8.0;
fn wChJ(l: vec2f) -> f32 { return 0.8 * sin(l.x * 0.45 + sin(l.y * 0.3) * 1.5) + 0.6 * sin(l.y * 0.37 - l.x * 0.2); }
fn wChMix(a: vec4f, b: vec4f, w: f32) -> vec4f {
  let c = vec4f(0.5, 0.0, 0.0, 0.5);
  return c + (mix(b, a, w) - c) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
// Irregular surge of a breaking crest: builds over about 2 s and spills in about 0.5 s. Each patch keeps its own clock.
fn wSurge(l: vec2f, t: f32) -> f32 {
  let per = 2.6;
  let x = t / per + 3.0 * sin(l.x * 0.23 + 1.3 * sin(l.y * 0.19)) + 2.0 * sin(l.y * 0.29 + l.x * 0.1) + 0.25 * sin(t * 0.37 + l.y * 0.2) + 64.0;
  let f = fract(x); let amp = 0.5 + 0.5 * wH2(vec2f(floor(x) % 509.0, 3.3)).x;
  return amp * select(1.0 - smoothstep(0.8, 1.0, f), smoothstep(0.0, 0.8, f), f < 0.8);
}
fn wHeapF(l: vec2f, t: f32, lod: f32) -> vec4f {
  let x = t / (WCHURN * 1.6) + wChJ(l) + 64.0; let y = x + 0.5; let p0 = fract(x); let p1 = fract(y);
  let w = 1.0 - abs(2.0 * p0 - 1.0);
  let a = textureSampleLevel(wDet, sRep, (l + vec2f(0.0, WBACK * (p0 - 0.5))) * WCW * 0.7 + wH2(vec2f(floor(x) % 499.0, 1.7)), 10, lod);
  let b = textureSampleLevel(wDet, sRep, (l + vec2f(0.0, WBACK * (p1 - 0.5))) * WCW * 0.7 + wH2(vec2f(floor(y) % 499.0, 5.1)), 10, lod);
  return wChMix(a, b, w);
}
fn wLift(i: WIn, f: vec4f, near: f32, t: f32) -> f32 {
  if (near <= 0.0) { return 0.0; }
  let br = f.w * 0.35 * wBreathe(i.c.xy, t);
  if (i.a.w < 0.02) { return near * br * wu.tune2.x; }
  let hp = clamp((wHeapF(i.c.xy, t, 2.5).x - 0.5) * 2.0, -1.0, 1.0);
  return near * wu.tune2.x * (br + i.a.w * smoothstep(0.0, 0.4, f.z) * (0.08 + 0.1 * wSurge(i.c.xy, t) + 0.18 * hp));
}
${mirror ? '' : VERT(post)}struct Ph { t0: f32, t1: f32, w: f32, o0: vec2f, o1: vec2f, n: f32 };
fn wPh(len: f32, jit: f32) -> Ph {
  var o: Ph;
  let x = frameTime() / len + jit + 64.0; let y = x + 0.5;
  let p0 = fract(x); let p1 = fract(y);
  o.t0 = (p0 - 0.5) * len; o.t1 = (p1 - 0.5) * len;
  o.w = 1.0 - abs(2.0 * p0 - 1.0); o.w = o.w * o.w * (3.0 - 2.0 * o.w);
  o.o0 = wH2(vec2f(floor(x) + 0.5, len * 3.7)) * 32.0; o.o1 = wH2(vec2f(floor(y) + 17.5, len * 1.3)) * 32.0;
  o.n = inverseSqrt(o.w * o.w + (1.0 - o.w) * (1.0 - o.w));
  return o;
}
var<private> wgx: vec2f; var<private> wgy: vec2f; var<private> wlx: vec2f; var<private> wly: vec2f;
fn wD(q: vec2f, l: i32, size: f32) -> vec4f { let s = 1.0 / size; return textureSampleGrad(wDet, wAniso, q * s, l, wgx * s, wgy * s); }
fn wD2(q: vec2f, l: i32, size: f32) -> vec4f { let s = 0.75 / size; return textureSampleGrad(wDet, sRep, q / size, l, wgx * s, wgy * s); }
// flow frame lookup; q.x metres across, q.y seconds along. sec: seconds per tile
fn wL(q: vec2f, l: i32, w: f32, sec: f32) -> vec4f { let s = vec2f(1.0 / w, 1.0 / sec); return textureSampleGrad(wDet, wAniso, vec2f(q.x * s.x, (q.y - frameTime()) * s.y), l, wlx * s, wly * s); }
// The same lookup without a repeat: the water passing a point is cut into stretches, each taking its own random offset
// into the tile. Stretches overlap only near their ragged joins, which travel with the water and so cause no pulsing.
// c is the mean of each channel; the blend keeps the contrast.
fn wLN(q: vec2f, l: i32, w: f32, sec: f32, c: vec4f) -> vec4f {
  let s = vec2f(1.0 / w, 1.0 / sec); let tv = q.y - frameTime(); let uv = vec2f(q.x * s.x, tv * s.y);
  let x = tv / (sec * 0.83) + 0.22 * sin(q.x * 0.7 + w) + 0.08 * sin(q.x * 2.3) + 512.0; let n = floor(x); let f = x - n;
  let o0 = wH2(vec2f(n % 997.0 + 0.37, w));
  let k = saturate((f - 0.8) / 0.2);
  var r: vec4f;
  if (k <= 0.0) { return textureSampleGrad(wDet, wAniso, uv + o0, l, wlx * s, wly * s); }
  let o1 = wH2(vec2f((n + 1.0) % 997.0 + 0.37, w));
  let a = textureSampleGrad(wDet, wAniso, uv + o0, l, wlx * s, wly * s);
  let b = textureSampleGrad(wDet, wAniso, uv + o1, l, wlx * s, wly * s);
  let kk = k * k * (3.0 - 2.0 * k);
  r = c + (mix(a, b, kk) - c) * inverseSqrt(kk * kk + (1.0 - kk) * (1.0 - kk));
  // the stored second moment of froth follows the restored contrast
  if (l == 4 || l == 2 || l == 11) { r = saturate(r); r.y = r.x * r.x + max(mix(a.y - a.x * a.x, b.y - b.x * b.x, kk), 0.0); }
  return r;
}
fn wCov(m: f32, sd: f32, c: f32, soft: f32) -> f32 {
  let w = soft + 1.3 * sd;
  let k = smoothstep(0.0, 1.0, (m - (1.0 - c)) / (2.0 * w) + 0.5);
  return mix(k, c, smoothstep(0.22, 0.45, sd)) * smoothstep(0.0, 0.05, c);
}
fn wLost(a: vec4f) -> f32 { return 0.5 * max(a.z - dot(a.xy, a.xy), 0.0); }

${REFL}${post ? refl2 + (ref || mirror ? '' : mirrorRead) : ''}
${
  mirror
    ? mirrorCode
    : /*wgsl*/ `@fragment fn fs(i: WOut) -> GOut {
  let q = i.rb.xy; let lag = i.uv.zw;
  wgx = dpdx(q); wgy = dpdy(q); wlx = dpdx(lag); wly = dpdy(lag);
  let cover = i.rb.z;
  var A = wF(i.uv.xy, 0); var B = wF(i.uv.xy, 1); var C = wF(i.uv.xy, 2);
  let p = i.w; let t = frameTime();
  let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist; let L = frame.sunDir.xyz;
  var thick = A.z;
  ${
    post
      ? `let suv = i.pos.xy * frame.res.zw;
  let d0 = textureLoad(tDepth, vec2i(i.pos.xy), 0);
  ${trim ? '' : 'if (cover < 0.02) { discard; }'}
  let c0 = textureLoad(tScene, vec2i(i.pos.xy), 0).rgb;
  let vz = (frame.viewProj * vec4f(p, 1.0)).w; let nearZ = i.pos.z * vz; wNear = nearZ;
  // true depth below the surface from the scene behind it
  var rayT = 1e3;
  if (d0 > 0.0) { rayT = max(nearZ / d0 - vz, 0.0) * dist / vz; thick = rayT * max(V.y, 0.05); A.z = mix(max(thick, rayT * 0.25), A.z, 0.5 * step(A.z * 2.0 + 1.0, thick)); }
  ${trim ? '' : 'if (d0 > 0.0 && rayT <= 0.0) { discard; }'}`
      : 'if (cover < 0.02 || A.z < -0.6) { discard; }'
  }
  let pixA = 2.0 * frame.res.w / length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y));
  let footA = dist * pixA / max(V.y, 0.1);
  let foot = clamp(max(length(wgx), length(wgy)), footA * 0.7, footA * 1.6 + 0.02);
  let spd = length(A.xy);
  // ribbon-space velocity
  let cdir = vec2f(cos(i.rb.w), sin(i.rb.w)); let side = vec2f(cdir.y, -cdir.x);
  let rv = vec2f(dot(A.xy, side), dot(A.xy, cdir)) * 3.0 / (3.0 + spd * 0.5);
  let jit = 0.6 * sin(q.x * 0.21 + sin(q.y * 0.13) * 2.0) + 0.4 * sin(q.y * 0.17 - q.x * 0.11);
  let q0 = q + vec2f(0.0, -t * 1.5);
  let phB = wPh(1.6, jit * 0.15 + 0.37);
  let wcov0 = B.z * wu.tune.y;
  let K = wF(i.uv.xy, 4); let G = wF(i.uv.xy, 5);
  let fq = lag; let puv = i.uv.xy;

  let steepF = smoothstep(0.35, 0.8, length(B.xy));
  let lok = C.z * (1.0 - steepF);
  let tr0 = wL(lag + vec2f(-0.6 * t, 0.0), 5, 15.0, 8.3);
  let slick = 0.5 + (saturate(0.5 + (tr0.w - 0.5) * 2.2) - 0.5) * (0.4 + 0.6 * smoothstep(0.3, 1.6, spd));
  let turb = B.w * smoothstep(0.0, 0.25, A.z);
  let g = wu.tune.x * mix(0.4 + 0.8 * slick, 0.8 + 0.4 * slick, turb);
  let fast = smoothstep(0.5, 2.8, spd);
  let a1 = g * (0.012 + 0.05 * turb + 0.02 * fast); let a2 = g * (0.012 + 0.05 * turb + 0.025 * fast);
  let r1a = wD(q - rv * phB.t0 + phB.o0, 0, 9.3); let r1b = wD(q - rv * phB.t1 + phB.o1, 0, 9.3);
  let r1 = mix(r1b, r1a, phB.w) * phB.n; let r2 = wL(lag + vec2f(0.37 * t, 0.0), 0, 5.1, 1.45);
  var vari = (mix(wLost(r1b), wLost(r1a), phB.w)) * a1 * a1 + wLost(r2) * a2 * a2;
  // chop riding the current between breaking zones
  let gm = vec2f(lag.x, (lag.y - t) * 3.5);
  let gl1 = wL(lag + vec2f(0.55 * t, 0.0), 9, 11.0, 3.1);
  let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let gl2 = wD(rot * gm + vec2f(0.0, t * 0.5), 9, 7.3);
  // a broad, slowly travelling mask breaks the surface into calm slicks and rough patches
  let wide = wL(lag + vec2f(11.0 + 0.2 * t, 3.0 + 0.3 * t), 11, 37.0, 13.0).w;
  let roughK = smoothstep(0.15, 0.85, 0.6 * wide + 0.4 * slick + 0.25 * (turb - 0.3));
  let gls = mix(gl1.xy, (gl2.xy * rot) * 1.2, smoothstep(0.3, 0.7, 0.5 * slick + 0.5 * (1.0 - wide))) * (0.7 + 0.6 * slick);
  let ga = wu.tune.x * (0.02 + 0.075 * fast * (0.55 + 0.9 * slick)) * (1.0 - 0.5 * steepF);
  let ta = wu.tune.x * lok * (0.05 + 0.05 * turb) * (0.5 + slick);
  // patches in open water trade fine ripples for broader chop
  let patchK = clamp(0.5 + 2.4 * (slick - 0.5) + 0.5 * tr0.x * lok, 0.0, 1.0);
  var micro = (r1.xy * a1 * mix(1.6, 0.7, patchK) + r2.xy * a2 * mix(0.7, 1.4, patchK) + gls * ga * mix(0.6, 1.3, patchK)) * mix(0.45, 1.3, roughK) * (1.0 - 0.25 * G.x) + tr0.xy * ta * 0.7;
  vari += wLost(tr0) * ta * ta * 0.36 + wLost(gl1) * ga * ga * 0.4 + 0.0005 + 0.002 * turb;
  var hgt = gl1.w * 0.7 + r1.w * 0.4;
  let ch = smoothstep(0.2, 0.8, turb); let br = wBreathe(q, t);
  if (ch > 0.0) {
    // standing chop over the bed
    let c = wD(rot * q + vec2f(br, -br) * 0.2, 1, 10.7);
    let ca = wu.tune.x * 0.08 * ch * (1.0 + 0.25 * br) * (0.5 + roughK);
    micro += (c.xy * rot) * ca; vari += wLost(c) * ca * ca;
  }
  // water crowding around a rock, and steep faces in broken reaches, are chopped up and never mirror cleanly
  let nearRock = smoothstep(0.45, 0.85, B.w) * (1.0 - smoothstep(0.2, 0.6, wcov0));
  let hump = max(max(smoothstep(0.0, 0.3, K.y) * smoothstep(0.1, 0.5, B.w), 0.8 * nearRock * fast), smoothstep(0.18, 0.45, length(B.xy)) * fast * smoothstep(0.1, 0.4, B.w) * (1.0 - steepF));
  micro = micro * (1.0 + 0.4 * hump) + (gls * 0.09 + r1.xy * 0.06) * hump * wu.tune.x;
  vari += 0.006 * hump;
  let ms = side * micro.x + cdir * micro.y;
  let sl = B.xy * (1.0 + 0.15 * br) * mix(0.7, 1.0, steepF) * (1.0 - 0.4 * hump * (1.0 - steepF)) + ms;
  var N = normalize(vec3f(-sl.x, 1.0, -sl.y));
  N = normalize(N + V * max(0.06 - dot(N, V), 0.0));
  let NoV = max(dot(N, V), 0.03);
  let vr = min(vari + 0.004 * smoothstep(0.3, 2.0, foot), 0.2); let sig = sqrt(vr);
  let up = vec3f(0.0, 1.0, 0.0);
  var sh: f32; if (WREF) { sh = sunVis(p + up * 0.3, up); } else { sh = wSun(p + up * 0.3); }
  let amb = i.amb.rgb;

  // ---- whitewater in layers, each with its own motion.
  // churn (B.z, K.x): holds to the bed feature, renews every WCHURN s and rolls back in breaking crests.
  // bubbles (C.y): a soft cloud 0.4 m down, travelling at 0.7 of the surface speed.
  // drifting froth (C.x): loose bubble clusters at full surface speed, thinning with distance from their source.
  // threads: the last of that froth, drawn out along the current at 0.85 of the surface speed.
  var fA = 0.0; var wA = 0.0; var fS = vec2f(0.0); var bill = 0.5; var core = 0.0; var heap = 0.0; var cloud = 0.0; var cn = 0.0;
  let surge = 0.5 + 0.5 * wSw(t, 2.4, q.x * 0.6 + q.y * 0.9);
  let farW = smoothstep(0.05, 0.25, foot);
  let farC = smoothstep(0.1, 0.3, foot);
  let wcov = wcov0 * (1.3 + 0.15 * farC);
  let lap = smoothstep(0.3 + 0.2 * surge, 0.05, A.z) * smoothstep(0.4, 2.5, spd + 3.0 * wcov0 + 2.0 * turb) * smoothstep(0.1, 0.5, K.x) * 0.7;
  let cn0 = saturate(max(K.x * (0.8 + 0.4 * surge), lap) * wu.tune.y);
  let nearK = 1.0 - smoothstep(0.025, 0.06, footA);
  let anyF = max(max(wcov, cn0), max(C.x - 0.04, C.y * 0.6 - 0.04));
  if (anyF > 0.03) {
    let gate = smoothstep(0.03, 0.1, anyF);
    let zone = max(wcov, cn0);
    let farO = smoothstep(0.15, 0.22, footA);
    let c0 = vec4f(0.5, 0.33, 0.5, 0.5);
    // drifting froth at full speed
    var trA = c0;
    if (farO < 1.0) { trA = wLN(fq, 11, 10.0, 3.6, c0); }
    if (farO > 0.0) {
      let trF = wLN(fq + vec2f(4.0, 0.0), 11, 18.0, 5.9, c0);
      let vv = mix(max(trA.y - trA.x * trA.x, 0.0), max(trF.y - trF.x * trF.x, 0.0), farO);
      let mm = saturate(0.5 + (mix(trA, trF, farO) - 0.5) * inverseSqrt(farO * farO + (1.0 - farO) * (1.0 - farO)));
      trA = vec4f(mm.x, mm.x * mm.x + vv, mm.zw);
    }
    let sdT = min(sqrt(max(trA.y - trA.x * trA.x, 0.0)), 0.14);
    // fine bubbles, kept a few pixels wide at every distance by handing over between fixed scales
    var fb = trA.z - 0.5;
    if (nearK > 0.0) {
      let fn1 = wL(fq + vec2f(0.7 + 0.3 * t, 2.0 + 0.08 * t), 11, 2.6, 0.95);
      fb = mix(fb, (fn1.x - 0.5) * 0.8 + (fn1.z - 0.5) * 0.6, nearK);
    }
    let midK = smoothstep(0.05, 0.1, footA) * (1.0 - farO);
    if (midK > 0.0) { fb = mix(fb, wL(fq + vec2f(6.1 - 0.3 * t, 1.7 + 0.06 * t), 11, 15.0, 4.7).z - 0.5, midK); }
    // threads
    let bendq = vec2f((trA.w - 0.5) * 0.8 + tr0.x * 0.12, 0.0);
    let st7 = wL(fq + vec2f(5.0 - 0.3 * t, 0.3 + 0.15 * t) + bendq, 7, 12.0, 5.2);
    let thr = st7.x - 0.5; let rib = st7.y - 0.5;
    let clump = saturate(0.5 + (trA.w - 0.5) * 0.9 + rib * 0.5);

    // submerged bubbles
    let vy0 = saturate(V.y); let under = -vec2f(dot(V.xz, side), dot(V.xz, cdir)) * (0.3 / sqrt(1.0 - 0.565 * (1.0 - vy0 * vy0)));
    let bc = wL(lag + vec2f(under.x + 2.0 + 0.2 * t, under.y / 3.2 + 0.3 * t), 11, 14.0, 4.6);
    let puff = saturate(0.5 + (bc.w - 0.5) * 1.0 + (bc.x - 0.5) * 0.4);

    // churn
    var chn = vec4f(0.5, 0.0, 0.0, 0.5); var lean = 0.0; var sg = 0.4;
    if (zone > 0.02) {
      sg = wSurge(q, t);
      let x = t / WCHURN + wChJ(q) + 64.0; let y = x + 0.5; let p0 = fract(x); let p1 = fract(y);
      var w = 1.0 - abs(2.0 * p0 - 1.0); w = w * w * (3.0 - 2.0 * w);
      let vel = mix(rv * 0.6, vec2f(rv.x * 0.2, -WBACK), saturate(G.z * 1.5)) * WCHURN;
      let sc = vec2f(WCW, WCW * 0.7);
      let a0 = textureSampleGrad(wDet, wAniso, (q - vel * (p0 - 0.5)) * sc + wH2(vec2f(floor(x) % 499.0, 2.9)), 10, wgx * sc, wgy * sc);
      let a1c = textureSampleGrad(wDet, wAniso, (q - vel * (p1 - 0.5)) * sc + wH2(vec2f(floor(y) % 499.0, 8.3)), 10, wgx * sc, wgy * sc);
      chn = wChMix(a0, a1c, w);
      let al = vec2f(0.0, 1.5) / wu.grid.xy;
      lean = clamp((wF(puv + al, 1).z - wF(puv - al, 1).z) * 2.0, -1.0, 1.0);
    }
    let m = chn.x - 0.5; let firm = clamp(lean, 0.0, 1.0);
    let drift = trA.x - 0.5;
    // the outline rides with the travelling froth and the surge, so it never holds still
    let zs = zone * (0.7 + 0.6 * clump) + (0.3 * sg - 0.1) * smoothstep(0.05, 0.4, zone);
    let dens = saturate(smoothstep(0.1, 0.9, zs) + 0.14 * firm * smoothstep(0.15, 0.5, zone));
    let live = smoothstep(0.08, 0.45, zs + 0.4 * drift + 0.2 * thr);
    let thin = (1.0 - smoothstep(0.3, 0.8, dens)) * (1.0 - 0.6 * steepF) * (1.0 - 0.5 * nearK);
    var boat = mix(m * (0.8 + 0.3 * nearK) + drift * (0.8 - 0.3 * nearK) + thr * 0.2 * (1.0 - nearK), drift * 0.8 + thr * 0.8 + rib * 0.4 + m * 0.3, thin) + fb * (0.5 + 0.25 * nearK) + (chn.w - 0.5) * 0.3;
    boat *= 1.0 - 0.25 * steepF;
    // graded froth: a filled core, then a wide band in which fine bubbles thin out
    let body0 = wCov(0.5 + boat, sdT, min(dens * (1.5 + 0.2 * farC), 0.9 - 0.06 * farC - 0.14 * nearK), 0.1) * live;
    let skirtC = min(dens * 1.8 + 0.1 * live, 0.95);
    let skirt = wCov(0.5 + boat * 0.6 + fb * 0.9, sdT, skirtC, 0.16) * live * 0.5;
    let froth = smoothstep(-0.15, 0.6, dens + 0.35 * boat + 0.2 * firm) * live;
    let haze = saturate(zone * 1.7 + 0.4 * smoothstep(0.15, 0.8, C.y) + 0.2 * rib) * smoothstep(0.03, 0.25, zone + 0.4 * C.y);
    let fringe = smoothstep(0.12, 0.9, haze * (0.6 + 0.6 * puff) + (0.4 * drift + 0.3 * thr + 0.3 * fb) * (1.0 - 0.6 * steepF) * min(haze * 2.5, 1.0)) * smoothstep(0.06, 0.35, haze);
    cn = cn0 * live;
    // loose drifting froth: translucent clusters, never cut-out shards
    let supply = saturate(max(C.x * 1.3 - 0.08, C.y * 0.8 - 0.32) * wu.tune.y) * (1.0 - 0.4 * G.x);
    let raft = smoothstep(0.25, 0.85, clump + 0.5 * (supply - 0.45));
    let lc0 = saturate(supply * raft * (0.6 - 0.12 * farC));
    let lace = wCov(0.5 + drift * 0.6 + thr * 0.8 + rib * 0.5 + fb * 0.8, sdT, lc0, 0.13) * 0.7 * (0.45 + 0.55 * smoothstep(0.1, 0.6, supply));
    cloud = max(haze * (0.6 + 0.8 * puff) * 0.95, smoothstep(0.14, 0.9, saturate(C.y * 1.4) * (0.5 + 1.0 * puff)) * 0.8 * wu.tune.y);
    cloud = max(cloud, 0.35 * wCov(0.5 + drift + rib * 0.5, 0.1, lc0 * 1.6, 0.3));
    cloud = saturate(cloud * (1.0 + 0.3 * drift + 0.2 * thr)) * gate;
    wA = body0;
    let veil = fringe * (0.42 - 0.12 * farC);
    fA = saturate(max(max(body0 * (0.8 + 0.2 * froth), max(skirt, veil)), lace)) * gate;
    core = max(max(froth, max(fringe * 0.6, skirt)), 0.7 * saturate(lace * 1.8) * (1.0 - body0));
    bill = saturate(0.58 + m * 0.6 + drift * 0.4 + (clump - 0.5) * 0.3 + fb * 0.7 + (chn.w - 0.5) * 0.35 + 0.25 * firm);
    heap = m * 2.0 + boat;
    let fsr = chn.yz * (0.26 + 0.1 * nearK) * (1.0 - 0.5 * farC) * (0.3 + 0.7 * body0);
    fS = side * fsr.x + cdir * fsr.y;
  }

  let vh = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));
  let Na = normalize(N + vh * 1.3 * sig); let Nb = normalize(N - vh * 1.3 * sig);
  let ka = max(dot(Na, V), 0.0); let kb = max(dot(Nb, V), 0.0);
  let fa = 0.25 * ka * wFres(ka); let fc = 0.5 * NoV * wFres(NoV); let fb = 0.25 * kb * wFres(kb);
  let F0 = (fa + fc + fb) / (0.25 * ka + 0.5 * NoV + 0.25 * kb);
  // tilt of this facet away from the viewer against the mean surface; exaggerates the play of sky on calm water seen from above
  let Ms = vec3f(ms.x, 0.0, ms.y); let tilt = clamp(dot(Ms, vh) * 10.0, -1.0, 1.0) * (0.35 + 1.3 * slick);
  let glassy = (1.0 - 0.7 * max(ch, hump)) * smoothstep(0.3, 0.7, V.y + 0.2);
  let lift = 0.9 + wu.tune.w * smoothstep(0.85, 0.4, NoV) * (0.3 + 0.7 * smoothstep(10.0, 60.0, dist));
  // broken water hides part of its mirror facets and shows its body
  var F = 1.0 - exp(-F0 * lift * (1.4 - 0.8 * slick) * (1.0 - 0.3 * ch - 0.35 * hump) * (1.0 - 0.5 * smoothstep(60.0, 160.0, dist) * smoothstep(0.6, 0.25, V.y)) * (1.0 - 0.5 * smoothstep(200.0, 400.0, dist))) ;

  // ---- body
  var H = clamp(A.z, 0.0, 10.0);
  ${
    post
      ? `let Ng = normalize(vec3f(-B.x, 1.0, -B.y));
  let vh0 = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));
  var bedC = c0;
  let Hr = clamp(H, 0.0, 2.0);
  let cT0 = sqrt(1.0 - 0.565 * (1.0 - saturate(V.y) * saturate(V.y)));
  if (d0 > 0.0 && fA < 0.95 && H < 4.0) {
    let shiftR = clamp(Hr / max(V.y, 0.25) - Hr * 0.75 / cT0, 0.0, 1.5) * wu.tune2.w;
    let bp = p - V * (Hr / max(V.y, 0.1)) + vh0 * shiftR * 0.5 + vec3f(N.x - Ng.x, 0.0, N.z - Ng.z) * (Hr * 0.45);
    let bs = clamp(wScr(bp).xy, vec2f(0.0), vec2f(1.0));
    let bd = wDep(bs);
    if (bd > 0.0 && bd < i.pos.z) { bedC = sceneColor(bs); H = clamp(mix(H, max(p.y - worldAt(bs, bd).y, 0.0), 0.6), 0.0, 10.0); }
  }`
      : ''
  }
  let vy = saturate(V.y); let cosT = sqrt(1.0 - 0.565 * (1.0 - vy * vy));
  let path = min(H / cosT, 12.0);
  let ab = wu.absorb.rgb; let kap = ab + wu.scat.rgb; let u = wu.scat.rgb / kap;
  let sunI = frame.sunE.rgb * sh * max(L.y, 0.0) * (1.0 - wFres(L.y));
  let E = sunI + amb * 0.94;
  let od = kap * (H * 1.2 + path * 1.1) * (1.0 - 0.3 * G.x); let Tr = exp(-od);
  var bedL = E * 0.1;
  if (Tr.g > 0.02 && fA < 0.97) {
    ${
      post
        ? `if (d0 > 0.0) { bedL = max(bedC - i.fog.rgb, vec3f(0.0)) / max(i.tr, vec3f(0.3)) * 0.75; } else { bedL = wF(puv, 3).rgb * 0.75 * E; }`
        : `let bq = vec2f(dot(ms, side), dot(ms, cdir)) * min(H, 2.0) + vec2f(dot(-V.xz, side), dot(-V.xz, cdir)) * 0.3; bedL = wF(puv + bq / wu.grid.xy, 3).rgb * (0.6 + 0.5 * wD(q, 2, 4.7).w) * 0.75 * E;`
    }
    if (sh > 0.01 && H > 0.05 && H < 2.2) {
      let cz = wD2(q0 + vec2f(dot(V.xz, side), dot(V.xz, cdir)) * H * 0.4, 1, 3.1).w;
      bedL *= max(0.3, 1.0 + sunI.g / max(E.g, 1e-4) * clamp(-cz * 0.35, -0.5, 1.2) * smoothstep(0.05, 0.4, H) * exp(-wu.absorb.w * H));
    }
  }
  // light reaching into the water has partly bounced off the gorge walls, which tempers the cast of the sky
  let ambW = mix(amb, vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))), 0.45);
  var body = bedL * Tr + (ambW * 0.94 + sunI * 0.35) * (PI * (0.1 + 0.19 * u) * u) * (1.0 - Tr);
  // milky glacial flour suspended through the whole river
  let milkT = 1.0 - exp(-(path + 0.4) * 1.3);
  // a touch greener than plain glacial grey, deeper in the main thread and clearer in calm reaches
  let deepK = saturate(smoothstep(0.4, 2.0, H) * 0.7 + 0.3 * G.y);
  let milk = (ambW * 0.55 + sunI * 0.28) * mix(vec3f(0.35, 0.55, 0.45), vec3f(0.24, 0.47, 0.41), deepK) * (0.8 + 0.4 * slick) * (0.9 + 0.2 * wide) * (1.0 - 0.15 * G.x);
  body = mix(body, milk, (0.46 - 0.14 * G.x) * milkT);
  // bubble plume under the surface: white-grey where densest, green-grey as it thins
  let air = saturate(0.1 * smoothstep(0.05, 0.6, C.y) * wu.tune.y + 0.8 * cloud + (0.015 * fast + 0.06 * fast * smoothstep(0.1, 0.5, turb + 0.2 * C.y)) * (1.0 - G.x) + 0.05 * hump * (0.4 + 0.6 * slick));
  let Ta = exp(-air * (1.3 + 2.2 * air) * min(path + 0.3, 1.0));
  let Ea = mix(amb, ambW, 0.7) * wu.tune.z * (1.1 + 0.3 * smoothstep(0.12, 0.5, foot)) + frame.sunE.rgb * sh * (0.05 + 0.45 * max(L.y, 0.0));
  body = body * Ta + Ea * 0.5 * exp(-vec3f(0.56, 0.22, 0.33) * (0.3 + 1.2 * (1.0 - air))) * (1.0 - Ta) * (0.85 + 0.3 * slick);
  let crest = saturate(A.w * 4.0 + 0.3 * hgt * B.w);
  body += (frame.sunE.rgb * sh * 0.5 + amb) * 0.1 * crest * exp(-ab);
  // broad swells and current lanes riding downstream give clear water its own light and shade
  let lane_ = clamp(dot(side * tr0.x + cdir * tr0.y, vh.xz) * 0.8 * lok + 1.6 * (slick - 0.5), -1.0, 1.0) * fast;
  body *= (1.0 + 0.22 * lane_ + 0.08 * tilt) * (1.0 - 0.12 * G.x);
  body *= (1.0 - F * (1.0 - 0.6 * air)) * (0.9 + 0.2 * slick); F *= (1.0 - 0.6 * air) * clamp(1.0 + max(glassy, 0.55 * (1.0 - hump)) * (tilt * 0.8 + 0.6 * max(tilt, 0.0) * tilt + 0.15) + 0.45 * lane_, 0.4, 2.8);

  var col = body;
  if (fA < 0.97 && frame.tm.w < 0.5) {
    var R = reflect(-V, N) * fc + (reflect(-V, Na) * fa + reflect(-V, Nb) * fb) * 0.6;
    R = normalize(vec3f(R.x, abs(R.y) + 0.01 * length(R), R.z));
    ${post ? 'R = normalize(mix(R, vec3f(-V.x, abs(V.y) + 0.03, -V.z), 0.25 + 0.3 * turb));' : ''}
    let mirr = ${!post ? 'wReflect(p, R, sig, i.uv.y, amb)' : ref ? 'wReflect2(p, R, sig, i.uv.y, amb, i.fog, F)' : 'wMirror(suv, p, R, wBaseR(V, B), sig, i.uv.y, amb)'};
    // seen from afar, many facets blend and the reflection loses some of its tint
    col += mix(mirr, vec3f(0.9, 1.05, 1.0) * dot(mirr, vec3f(0.3, 0.55, 0.15)), 0.6 * smoothstep(80.0, 180.0, dist)) * F;
    if (sh > 0.001) { col += min(ggxSpec(N, V, L, sqrt(sqrt(2.0 * vr + 0.0006)), vec3f(0.02)) * frame.sunE.rgb * sh, vec3f(12.0)) * (1.0 - fA); }
  }
  if (fA > 0.002) {
    let fs = clamp(B.xy, vec2f(-0.8), vec2f(0.8)) * 0.7 + fS * 0.95;
    let Nf = normalize(vec3f(-fs.x, 1.0, -fs.y));
    let bend = normalize(vec3f(i.ambD.x * 3.0 - cdir.x * 0.45, 0.8, i.ambD.z * 3.0 - cdir.y * 0.45));
    let shape = clamp(1.08 + 2.0 * (dot(Nf, bend) - bend.y) + 0.25 * Nf.y - 0.2, 0.72, 1.45);
    let cav = (0.78 + 0.8 * bill) * (1.0 - 0.1 * sh * nearK) * (0.85 + 0.3 * saturate(0.5 + A.w * 2.2));
    // translucent green-grey skirts around a bright, opaque core
    let alb = mix(vec3f(0.52, 0.64, 0.6), vec3f(1.05, 1.05, 1.04), smoothstep(0.0, 1.0, core * (0.7 + 0.7 * bill)));
    var selfSh = 1.0;
    if (sh > 0.02) {
      let ls = normalize(vec2f(dot(L.xz, side), dot(L.xz, cdir)) + 1e-4);
      let h1 = (wHeapF(q + ls * 1.0, t, 3.0).x - 0.5) * 2.0;
      selfSh = 0.4 + 0.6 * saturate(1.0 - 1.5 * (h1 - heap - 0.15));
    }
    col = mix(col, wFroth(alb * cav, mix(amb, vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))) * vec3f(0.99, 1.03, 0.95), 0.48) * shape * 1.06 * (1.0 + 0.2 * farW + 0.12 * farC), sh, Nf, selfSh), fA);
  }
  // soften the last centimetres toward wet gravel
  if (wu.tune2.z > 0.5) { col = vec3f(B.z, G.x, C.y) * 0.5 + 0.02; if (wu.tune2.z > 1.5) { col = vec3f(spd / 5.0, H / 2.0, C.z) * 0.5; } }
  ${
    post
      ? `let edge = select(1.0, mix(smoothstep(0.0, 0.06 + dist * 0.0012, thick) * smoothstep(0.0, 0.3 + dist * 0.004, rayT), smoothstep(0.0, 0.04, thick), saturate(cn * 2.0)), d0 > 0.0) * cover;
  col = mix(c0, finite3(col) * i.tr + i.fog.rgb, edge);`
      : `col = mix(vec3f(0.07, 0.068, 0.064) * amb, col, mix(0.35, 1.0, smoothstep(-0.05, 0.12, A.z) * cover));`
  }
  return makeOut(col, p, i.pw);
}`
}`;

//
//
//
export const fallCode = (post, mode = post ? 1 : 0) =>
  COMMON +
  (post ? SCN : '') +
  /*wgsl*/ `
struct FIn { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec4f };
struct FOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec4f, @location(2) q: vec4f, @location(3) v: vec4f, @location(4) amb: vec4f, @location(5) fg: vec4f, @location(6) e: vec4f };
fn wPulse(x: f32, tt: f32, sd: f32, lod: f32) -> f32 { return textureSampleLevel(wDet, sRep, vec2f(x / 12.0 + sd + tt * 0.23, tt / 1.5 + sd * 0.61), 6, lod).x; }
// Falling packets without a repeat (the scheme of wLN): each stretch of water passing takes its own offset into the tile.
// The offset is varied along the time axis itself, so packets keep falling straight.
fn wFN(x: f32, tt: f32, w: f32, sec: f32) -> vec4f {
  let uv = vec2f(x / w, tt / sec); let gx = dpdx(uv); let gy = dpdy(uv); let c = vec4f(0.5, 0.0, 0.0, 0.5);
  let s = tt / (sec * 0.97) + 0.15 * sin(x * 0.9 + w) + 0.05 * sin(x * 2.9) + 512.0; let n = floor(s);
  let k = saturate((s - n - 0.8) / 0.2);
  let a = textureSampleGrad(wDet, wAniso, uv + wH2(vec2f(n % 997.0 + 0.61, w)), 6, gx, gy);
  if (k <= 0.0) { return a; }
  let b = textureSampleGrad(wDet, wAniso, uv + wH2(vec2f((n + 1.0) % 997.0 + 0.61, w)), 6, gx, gy);
  let kk = k * k * (3.0 - 2.0 * k);
  let r = c + (mix(a, b, kk) - c) * inverseSqrt(kk * kk + (1.0 - kk) * (1.0 - kk));
  return vec4f(saturate(r.x), clamp(r.yz, vec2f(-3.0), vec2f(3.0)), saturate(r.w));
}
@vertex fn vs(i: FIn) -> FOut {
  let u = saturate(i.a.w); let sd = fract(i.b.w * 0.137);
  let b = wPulse(i.c.x, i.c.y - frameTime(), 0.3, 4.0) - 0.5;
  let g = i.d.z;
  let p = i.a.xyz + i.b.xyz * (b * (1.4 * u + 0.2) * (0.5 + 0.9 * g)) * smoothstep(0.0, 0.2, u) * select(1.0, 0.3, i.e.z > 1.5);
  var o: FOut; o.pos = frame.viewProj * vec4f(p, 1.0); o.w = p; o.n = vec4f(i.b.xyz, sd);
  o.q = vec4f(i.c.xy, i.a.w, i.d.y); o.v = vec4f(i.c.zw, i.d.x, g); o.e = i.e;
  ${
    post
      ? 'let luv = vec2f(0.5, i.d.w); o.amb = wLitAt(luv, 0); o.fg = wLitAt(luv, 1); let lp = p + vec3f(0.0, 1.0, 0.0); o.amb.w = wSun(lp + i.b.xyz * 0.6);'
      : 'let lp = p + i.b.xyz * 0.8 + vec3f(0.0, 1.0, 0.0); let up = vec3f(0.0, 1.0, 0.0); o.amb = vec4f(mix(groundAmbient(lp, up, up), ambient(lp, up), 0.35), wSun(lp)); o.fg = vec4f(0.0, 0.0, 0.0, 1.0);'
  }
  return o;
}
@fragment fn fs(i: FOut) -> ${mode === 2 ? '@location(0) vec4f' : 'GOut'} {
  let t = frameTime(); let tt = i.q.y - t; let u = saturate(i.q.z); let g = i.v.w;
  let rope = i.e.z > 0.5 && i.e.z < 1.5; let spill = i.e.z > 1.5;
  let rm = i.e.x; let gap = i.e.y; let grow = i.e.w;
  // ropes share one mapping so the sheet is seamless over the lip
  let sd = select(0.3, i.n.w, spill);
  let xa = i.q.x + 0.2 * (u * sin(u * 4.0 + i.q.x * 0.6 + t * 0.7));
  let g1 = vec2f(xa / 7.0 + sd, tt / 0.7 + sd * 3.0);
  let a = wFN(xa + 2.1, tt, 7.0, 0.7);
  let b = wFN(xa + 1.7, tt, 3.4, 0.45);
  let c = wFN(i.q.x + 1.0, tt, 11.0, 1.4);
  // lines fixed on the lip, wandering slowly
  let st = textureSample(wDet, sRep, vec2f(i.q.x / 9.0 + sd, t * 0.012 + max(i.q.z, 0.0) * 0.08), 7);
  let st2 = textureSample(wDet, sRep, vec2f(i.q.x / 5.3 + sd * 2.0, t * 0.02 + tt * 0.06), 6);
  let fw = length(fwidth(g1)); let far = smoothstep(0.004, 0.03, fw);
  let dev = (a.x * 0.5 + b.x * 0.3 + c.x * 0.2 - 0.5) * (2.8 + far);
  let lump = (c.x - 0.5) * 3.0 + (a.x - 0.5) * 1.2;
  let strand = (st.y - 0.5) * 0.7 + (st2.x - 0.5) * 0.5;
  let edge0 = 1.0 - abs(i.q.w);   // 0 at the outer edge
  let lead = smoothstep(-2.8, -0.4, i.q.z + 1.2 * (st.w - 0.5) - 0.4);
  let foot = 1.0 - smoothstep(select(0.93, 0.75, rope), 1.0, i.q.z + select(0.03, 0.2, rope) * clamp(lump, -1.0, 1.0) + 0.25 * (st.w - 0.6) - 0.08);
  var cov: f32; var rim = 1.0;
  if (rope) {
    let d0 = edge0 * 2.0 - 0.5 + (st.w - 0.5) * 0.3 * (1.0 - smoothstep(0.7, 1.0, edge0));
    let c0 = smoothstep(0.0, 0.8, d0) * smoothstep(0.0, 0.3, edge0) * lead;
    // falling packets bulge past the mean outline, so the flank changes as they pass
    let m = abs(rm); rim = 1.0 - m;
    let reach = mix(1.6, mix(0.65 + 0.35 * g, 0.5 + 0.45 * g, smoothstep(0.0, 0.35, u)), smoothstep(0.2, 0.9, gap)) + clamp(lump * 0.13 + dev * 0.08, -0.2, 0.16) * gap * smoothstep(0.1, 0.5, u);
    let c1 = smoothstep(0.0, 0.4, (reach - m) * 2.2 + dev * 0.12 * gap) * select(1.0, smoothstep(1.0, 0.85, m), gap > 0.5);
    let thin = smoothstep(0.8, 0.25, g);
    let torn = smoothstep(-0.3, 0.3, strand * 1.5 + dev * 0.7 + lump * 0.6 + 0.5 - 0.6 * thin);
    cov = mix(c0, c1 * smoothstep(0.0, 0.5, edge0 + 0.6), smoothstep(0.1, 0.6, grow)) * mix(1.0, torn, (0.35 + 0.6 * thin) * smoothstep(-1.5, 0.1, i.q.z)) * foot;
  } else if (spill) {
    let d0 = edge0 * 2.0 - 0.6 + dev * 0.5;
    cov = smoothstep(0.1, 0.9, d0) * 0.0 * smoothstep(0.0, 0.3, edge0) * smoothstep(0.05, 0.2, u) * foot;
  } else {
    let wob = (st.w - 0.5) * 0.3 - 0.08 * sin(u * 3.1416);
    let d = edge0 * 2.0 - 0.5 + (wob + dev * 0.4) * (1.0 - smoothstep(0.7, 1.0, edge0));
    cov = smoothstep(0.0, 0.8, d) * smoothstep(0.0, 0.3, edge0) * lead;
    cov *= mix(1.0, 0.8 + 0.2 * smoothstep(-0.7, 0.2, dev * 0.8 + strand + (g - 0.15) * 7.0), smoothstep(0.08, 0.4, u));
    cov *= foot;
  }
  let V = normalize(frame.camPos.xyz - i.w);
  ${
    mode === 2
      ? `var soft = 1.0;
  { let uv = i.pos.xy * frame.res.zw; let d0 = wDep(uv); if (d0 > 0.0 && i.q.z > 0.1) { soft = mix(1.0, smoothstep(0.0, 0.5, distance(worldAt(uv, d0), i.w)), smoothstep(0.1, 0.3, u)); } }`
      : ''
  }
  ${mode === 0 ? 'if (cov < 0.25 + 0.5 * ign(i.pos.xy)) { discard; }' : mode === 1 ? 'if (cov < 0.85) { discard; }' : 'if (cov >= 0.85) { discard; } cov = cov / 0.85 * soft; if (cov < 0.01) { discard; }'}
  let T = normalize(i.v.xyz + vec3f(0.0, -1e-3, 0.0));
  var n0 = normalize(i.n.xyz); let ng = n0; if (dot(n0, V) < 0.0) { n0 = -n0; }
  let bump = smoothstep(0.02, 0.4, u);
  let sideX = -normalize(cross(T, ng));
  let n = normalize(n0 - sideX * (a.y * 0.3 + b.y * 0.1 + c.y * 0.3) * (0.25 + 0.75 * bump) - T * (a.z * 0.5 + b.z * 0.2 + c.z * 0.4) * (0.15 + 0.85 * bump));
  // glassy over the lip; light spill and fixed lines whiten first, heavy cores hold their colour longer
  let onset = 0.1 * g * g * g + 0.04 * (st.w - 0.4);
  let ramp = (u - max(onset, 0.0)) / (0.16 + 1.2 * max(onset, 0.0));
  // water arrives already cloudy; only the cores of heavy tongues stay glassy just past the lip
  let pre = (0.5 - 0.1 * g) * smoothstep(-2.5, -0.2, i.q.z) + (strand * 0.5 + dev * 0.2) ;
  let aer = select(max(saturate(pre) , smoothstep(0.0, 1.0, ramp + (strand * 0.7 + dev * 0.3 + (b.w - 0.5) * 0.3) * smoothstep(0.0, 0.07, u))), 1.0, spill);
  let sh = i.amb.w;
  // broad form: the crown catches sky, flanks and recessed ropes sit in their neighbours' shade
  let crown = select(1.0, rim, rope);
  let round_ = saturate(1.0 - rm * rm);
  let key = normalize(V * vec3f(1.0, 0.0, 1.0) + vec3f(0.0, 0.9, 0.0) + sideX * 0.35);
  let upl = saturate(0.42 + 0.75 * n.y + 0.12 * saturate(dot(n0, V)));
  let vol = mix(1.0, mix(0.75, 1.25, saturate(dot(n, key) * 1.3 - 0.2)) * mix(0.72, 1.1, smoothstep(0.0, 0.7, crown)) * mix(0.65, 1.15, smoothstep(0.3, 0.95, g)), select(0.0, grow * mix(0.7, 1.0, gap), rope));
  let form = mix(mix(0.6, 1.5, upl) * mix(0.66, 1.25, smoothstep(0.15, 0.95, g)), mix(0.8, 1.4, upl) * vol, select(0.0, grow, rope)) * (1.05 + 0.3 * strand);
  let cav = clamp(1.05 + dev * 0.25 + lump * 0.2 + strand * 0.15 * (0.4 + 0.6 * bump) + lump * 0.1 * bump * round_ + (b.w - 0.5) * 0.12, 0.6, 1.35);
  let nl = normalize(n + vec3f(0.0, 0.25, 0.0));
  let dif = saturate((dot(nl, frame.sunDir.xyz) + 0.35) / 1.35) * clamp(0.9 + dev * 0.4, 0.45, 1.15);
  let shadeK = select(1.0, 0.68, spill);
  let alb = mix(vec3f(0.52, 0.6, 0.56), vec3f(0.88, 0.88, 0.87), saturate(aer * 1.3 - 0.3 + dev * 0.2 + g * 0.2));
  let froth = alb * cav * shadeK * (i.amb.rgb * wu.tune.z * form + frame.sunE.rgb * sh * (dif * 0.62 * mix(0.5, 1.0, g) + 0.05));
  let R = reflect(-V, n);
  let Fr = 0.05 + wFres(max(dot(n, V), 0.08));
  let env = envSpec(i.w, normalize(vec3f(R.x, abs(R.y) + 0.08, R.z)), 0.2);
  let glint = (st2.w - 0.5) * 0.3 + (b.w - 0.5) * 0.4;
  let glass = vec3f(0.07, 0.1, 0.1) * (i.amb.rgb + frame.sunE.rgb * sh * 0.25) * (1.0 - Fr) + env * Fr * (1.5 + glint)
    + min(ggxSpec(n, V, frame.sunDir.xyz, 0.25, vec3f(0.03)) * frame.sunE.rgb * sh, vec3f(6.0));
  var col = mix(glass, froth + env * Fr * 0.15, aer);
  ${mode === 0 ? 'return makeOut(col, i.w, i.w - i.v.xyz * wDt() * 0.5);' : mode === 1 ? 'return makeOut(wFogOn(finite3(col), i.fg, i.w), i.w, i.w - i.v.xyz * wDt() * 0.5);' : 'return vec4f(finite3(wFogOn(finite3(col), i.fg, i.w)) * cov, cov);'}
}
`;

export const sprayCode = (post) =>
  COMMON +
  /*wgsl*/ `
struct SIn { @builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f };
struct SOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) c: vec2f, @location(2) col: vec4f, @location(3) e: vec4f, @location(4) @interpolate(flat) k: u32 };
@vertex fn vs(i: SIn) -> SOut {
  var cs = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let c = cs[i.vi]; let T = frameTime(); let sd = fract(i.a.w);
  let h0 = wH2(vec2f(sd * 113.1, 5.3));
  let s = i.b.z; let k = u32(i.b.w + 0.5); let kind = min(f32(k), 1.0);
  var life = mix(1.1, 0.67, h0.x);
  if (k == 3u) { life = 3.5; } else if (k == 2u) { life = mix(0.85, 0.55, h0.x); } else if (k == 6u) { life = mix(1.3, 0.8, h0.x); } else if (k == 4u) { life = mix(1.6, 1.0, h0.x); } else if (k == 5u) { life = mix(1.8, 1.2, h0.x); }
  let x = T / life + h0.y * 7.0 + 100.0; let u = fract(x); let n = floor(x) % 251.0;
  let h = hash33(vec3f(sd * 71.3, n, 3.1)); let h2 = hash33(vec3f(n, sd * 39.7, 8.2));
  let U = min(length(i.b.xy), 5.0); let f = i.b.xy / max(length(i.b.xy), 0.1); let side = vec2f(-f.y, f.x);
  let pulse = 0.5 + 0.5 * sin((T - u * life) * 3.1 + i.a.x * 0.7 + i.a.z * 0.5);
  var hv = (f * (mix(-0.3, 0.45, kind) + (h.x - 0.4) * 0.45) + side * (h.y - 0.5) * mix(1.0, 0.6, kind)) * U;
  var vup = (1.3 + 0.75 * U) * mix(0.6, 1.35, h.z) * (0.7 + 0.5 * s);
  var kd = 1.3; var grav = 9.81;
  var rad = mix(0.14, 0.5, sqrt(u)) * (0.6 + 0.8 * s) * mix(0.7, 1.3, h2.x);
  var op = (0.35 + 0.65 * smoothstep(0.1, 0.8, pulse + 0.4 * h2.y)) * (0.5 + 0.5 * s) * 0.6;
  var air = wu.wind.xy * 0.2; var stretch = 0.22; var lift = 0.05; var range = ${SPRAY_RANGE}.0;
  if (k == 3u) { hv = f * U * 0.5 + side * (h.y - 0.5); vup = 1.1; kd = 0.8; grav = 0.0; rad = mix(1.0, 2.6, u) * (0.7 + 0.6 * s); op = 0.04 * s; stretch = 0.0; lift = 0.6; air = wu.wind.xy * 0.35; range = 450.0; }
  else if (k == 2u) { hv = (f * 0.6 + side * (h.y - 0.5) * 0.3) * U; vup = mix(1.0, 2.2, h.z) * (0.6 + 0.6 * s); kd = 2.0; grav = 6.0; air = hv;
    rad = mix(0.25, 0.6, sqrt(u)) * (0.7 + 0.6 * s) * mix(0.8, 1.3, h2.x); op = 0.4 * (0.5 + 0.5 * s); lift = 0.0; }
  else if (k == 4u) { hv = (f * (0.15 + 0.6 * h.x) + side * (h.y - 0.5) * 0.35) * U; vup = mix(2.2, 5.5, h.z) * s; kd = 1.6; grav = 5.0; rad = mix(0.4, 1.2, sqrt(u)) * mix(0.6, 1.3, h2.x); op = 0.42 * s; stretch = 0.12; lift = 0.2; range = 500.0; }
  else if (k == 5u) { hv = (f * (0.2 + 0.4 * h.x) + side * (h.y - 0.5) * 0.4) * U; vup = mix(0.8, 2.0, h.z); kd = 1.5; grav = 0.5; rad = mix(0.9, 1.8, u) * (0.6 + 0.6 * s); op = 0.5 + 0.3 * s; vup *= 2.0; rad *= 1.15; stretch = 0.0; lift = 0.5; range = 500.0; }
  else if (k == 6u) { hv = (f * (0.3 + 0.7 * h.x) + side * (h.y - 0.5) * 0.6) * U; vup = mix(0.5, 2.5, h.z); kd = 1.5; grav = 2.5; rad = mix(0.6, 1.2, sqrt(u)) * (0.7 + 0.6 * s) * mix(0.7, 1.3, h2.x); op = 0.55 * s; stretch = 0.1; lift = 0.2; range = 500.0; }
  let t = u * life; let e = (1.0 - exp(-kd * t)) / kd;
  let dh = air * t + (hv - air) * e; let dy = (vup + grav / kd) * e - grav * t / kd;
  let ctr = i.a.xyz + vec3f(dh.x, dy + lift, dh.y);
  let ex = exp(-kd * t); let vt = air + (hv - air) * ex; let vel = vec3f(vt.x, (vup + grav / kd) * ex - grav / kd, vt.y);
  let toC = frame.camPos.xyz - ctr; let dist = length(toC); let V = toC / dist;
  let al = op * smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.4, 1.0, u)) * smoothstep(-0.25, 0.1, dy + select(select(0.0, 0.8, k >= 4u), 3.0, k == 6u))
    * (1.0 - smoothstep(range * 0.65, range, dist)) * smoothstep(1.5 + rad, 5.0 + 3.0 * rad, dist);
  let vp = vel - V * dot(vel, V); let vl = length(vp);
  let ax = select(normalize(cross(V, vec3f(1e-3, 0.0, 1.0))), vp / max(vl, 1e-4), vl > 0.05);
  let off = ax * c.x * (1.0 + stretch * vl) + cross(V, ax) * c.y;
  let r = select(0.0, max(rad, dist * 0.0015), al > 0.003);
  var o: SOut; o.w = ctr + off * r; o.pos = frame.viewProj * vec4f(o.w, 1.0); o.c = c; o.e = vec4f(h2.xz, u, i.a.y - select(select(0.0, 1.2, k >= 4u), 3.0, k == 6u)); o.k = k; o.col = vec4f(0.0);
  if (r > 0.0) {
    ${
      post
        ? `let luv = vec2f(0.5, floor(i.a.w) * wu.wind.z / wu.grid.y); let lit = wLitAt(luv, 0); let sh = lit.w; let amb = lit.rgb;`
        : `let lp = i.a.xyz + vec3f(0.0, 0.8, 0.0); let sh = wSun(lp); let amb = ambient(lp, vec3f(0.0, 1.0, 0.0));`
    }
    let cs2 = dot(-V, frame.sunDir.xyz); let gg = 0.6; let hg = (1.0 - gg * gg) / pow(1.0 + gg * gg - 2.0 * gg * cs2, 1.5) * 0.25;
    let dense = select(0.0, 1.0, k == 2u || k >= 4u);
    let phs = mix(0.35, 0.65, dense) + mix(0.45, 0.2, dense) * min(hg, 3.0);
    let L = (mix(amb, vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))), 0.45) * wu.tune.z * select(1.1, 1.05, k >= 4u) + frame.sunE.rgb * sh * phs * 0.8) * (1.0 + 0.25 * off.y);
    let fg = ${post ? 'wLitAt(luv, 1)' : 'wFogTo(lp)'};
    o.col = vec4f(wFogOn(L, fg, ctr), al);
  }
  return o;
}
@fragment fn fs(i: SOut) -> @location(0) vec4f {
  let fl = saturate(1.0 - dot(i.c, i.c)); let age = i.e.z;
  let t = textureSampleLevel(wDet, sRep, i.c * vec2f(0.2, 0.3) + i.e.xy, 3, 1.0);
  let t2 = textureSampleLevel(wDet, sRep, i.c * vec2f(0.35, 0.55) + i.e.yx, 2, 1.5);
  var a = fl * saturate(fl * 0.9 + t.x * 0.7 + t2.w * 0.6 - 0.55 - 0.45 * age);
  if (i.k == 2u || i.k >= 4u) { let pf = textureSampleLevel(wDet, sRep, i.c * 0.3 + i.e.xy + vec2f(0.0, age * 0.1), 7, 1.0); a = smoothstep(0.0, 0.7, fl) * saturate(fl * 0.9 + 0.6 * pf.w + 0.4 * t.x + 0.3 * t2.x - 0.75 - 0.45 * age); }
  if (i.k == 3u) { a = fl * fl * (0.5 + t.x); }
  let mist = i.k == 3u;
  a *= smoothstep(0.0, select(0.4, 1.2, mist), i.w.y - i.e.w);
  let dims = vec2f(textureDimensions(tDepth)); let uv = i.pos.xy * frame.res.zw;
  let d = textureLoad(tDepth, clamp(vec2i(uv * dims), vec2i(0), vec2i(dims) - 1), 0);
  let sd = select(1e5, distance(worldAt(uv, d), frame.camPos.xyz), d > 0.0);
  a *= saturate((sd - distance(i.w, frame.camPos.xyz) + select(0.0, 0.8, i.k >= 4u)) / select(select(0.4, 2.0, mist), 1.8, i.k >= 4u)) * i.col.a;
  if (a < 0.002) { discard; }
  return vec4f(finite3(i.col.rgb) * (0.8 + 0.4 * t.x) * a, a);
}
`;

//
export const apronCode = (post) =>
  COMMON +
  /*wgsl*/ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 1.0, 1.0); }
fn wRowOf(p: vec3f, nz: i32) -> i32 {
  let g = (p.xz - wu.look.xy) / wu.look.z; let gn = wu.look.w;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= gn || g.y >= wu.wind.w) { return -1; }
  let gi = i32(g.y) * i32(gn) + i32(g.x);
  var cellv = wRows[nz * 2 + gi / 4]; return i32(cellv[gi % 4]);
}
fn wDepthAt(uv: vec2f) -> f32 { let dims = vec2f(textureDimensions(tDepth)); return textureLoad(tDepth, clamp(vec2i(uv * dims), vec2i(0), vec2i(dims) - 1), 0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.res.zw; let d = wDepthAt(uv);
  if (d <= 0.0) { discard; }
  let p = worldAt(uv, d);
  let nz = i32(wu.grid.y / wu.wind.z + 0.5); let r = wRowOf(p, nz);
  if (r < 0) { discard; }
  let cell = wu.wind.z;
  let camD = distance(p, frame.camPos.xyz);
  if (camD > 300.0 || abs(p.y - wRows[r * 2 + 1].x) > 12.0) { discard; }
  var j = r; var r0 = wRows[j * 2]; var al = 0.0;
  for (var k = 0; k < 3; k++) { r0 = wRows[j * 2]; al = dot(p.xz - r0.xy, r0.zw); j = clamp(j + i32(round(al / cell)), 0, nz - 1); }
  r0 = wRows[j * 2]; let r1 = wRows[j * 2 + 1];
  let rel = p.xz - r0.xy; let ac = dot(rel, vec2f(r0.w, -r0.z)); al = dot(rel, r0.zw);
  if (abs(ac) > wu.grid.x * 0.5 || abs(al) > 2.0) { discard; }
  let fuv = vec2f(ac / wu.grid.x + 0.5, (f32(j) + 0.5) / f32(nz));
  let reach0 = wF(fuv, 3).w;
  let h = p.y - r1.x;
  if (h > reach0 * 1.6 + 0.4 || h < -1.2) { discard; }
  let prox = wF(fuv, 2).w;
  if (prox <= 0.3) { discard; }
  ${post ? 'if (h < -0.3 && wF(fuv, 0).z > 0.6) { discard; }' : ''}
  let nz1 = textureSampleLevel(wDet, sRep, vec2f(ac, f32(j) * cell + p.y) / 9.0, 2, 4.0).z;
  let nz2 = textureSampleLevel(wDet, sRep, vec2f(p.x + p.z, p.y * 1.7) / 2.3, 3, 2.0).x;
  let reach = reach0 * (0.75 + 0.6 * nz1) * (1.0 + 0.05 * sin(frameTime() * 2.0 + p.z * 0.8)) + 0.12 * (nz2 - 0.5);
  let w = saturate((1.0 - smoothstep(reach * 0.4, reach + 0.05, h)) * smoothstep(-0.6, -0.1, h) * smoothstep(0.3, 0.75, prox)
    * smoothstep(0.5, 0.42, abs(ac) / wu.grid.x) * (1.0 - smoothstep(220.0, 300.0, camD)) * wu.tune2.y);
  if (w < 0.01) { discard; }
  ${post ? 'let fog = wLitAt(fuv, 1); let lit = wLitAt(fuv, 0);' : 'let fog = wFogTo(p); let lit = vec4f(ambientAvg(p), 0.0);'}
  let K = wF(fuv, 4); let rock = K.y;
  let dark = 0.45 * w;
  // sheen of the water film: the lowest band of the banks and of midstream boulders
  var sheen = vec3f(0.0);
  let film = w * max(1.0 - smoothstep(0.0, max(reach * 0.7, 0.2), h), rock);
  if (film > 0.02) {
    let V = (frame.camPos.xyz - p) / camD;
    let px = frame.res.zw * 2.0; let u1 = uv + vec2f(px.x, 0.0); let u2 = uv + vec2f(0.0, px.y);
    let p1 = worldAt(u1, wDepthAt(u1)); let p2 = worldAt(u2, wDepthAt(u2));
    let dome = normalize(vec3f(-K.z * 2.2, 1.0, -K.w * 2.2));
    var n = dome;
    let ok = distance(p1, p) + distance(p2, p) < 0.05 * camD;
    if (ok) { var nd = normalize(cross(p2 - p, p1 - p) + vec3f(0.0, 1e-6, 0.0)); if (dot(nd, V) < 0.0) { nd = -nd; } n = normalize(mix(nd, dome, rock * 0.2)); }
    let bankK = select(0.0, 1.0, ok) * (1.0 - smoothstep(90.0, 140.0, camD));
    sheen = (envBRDF(vec3f(0.02), 0.4, max(dot(n, V), 0.05)) * lit.rgb * (2.0 + 1.5 * n.y)
      + ggxSpec(n, V, frame.sunDir.xyz, 0.35, vec3f(0.02)) * frame.sunE.rgb * lit.w) * film * 0.5 * bankK * (1.0 - rock);
    if (rock > 0.02) {
      // water washing at the foot of the boulder in pulses; the flanks above stay bare wet stone
      let tt = frameTime();
      let rp = vec2f(ac / 5.0, (f32(j) * cell - p.y * 0.8 - tt * 1.2) / 6.0);
      let lod = max(log2(camD / 25.0), 1.0) * 0.8;
      let gl = textureSampleLevel(wDet, sRep, rp, 9, lod);
      let pat = textureSampleLevel(wDet, sRep, p.xz / 4.3 + vec2f(p.y * 0.3, tt * 0.05), 2, lod + 1.0).z;
      let skyC = lit.rgb * wu.tune.z;
      let wash = smoothstep(0.18, -0.05, h + 0.08 * sin(tt * 2.3 + ac * 1.7 + f32(j) * cell) + gl.w * 0.04) * rock;
      sheen = mix(sheen, skyC * 0.55 + frame.sunE.rgb * lit.w * 0.25, wash * smoothstep(0.35, 0.8, 0.6 * K.x + 0.5 * pat) * 0.8);
    }
  }
  return vec4f(min(sheen, vec3f(2.0)) * fog.a + fog.rgb * dark, dark);
}
`;

//
export const farCode = (post) =>
  COMMON +
  /*wgsl*/ `
struct DIn { @location(0) a: vec4f, @location(1) b: vec4f };
struct DOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) lit: vec4f, @location(2) refl: vec4f, @location(3) fog: vec4f, @location(4) s: vec2f };
@vertex fn vs(i: DIn) -> DOut {
  let p = i.a.xyz; let up = vec3f(0.0, 1.0, 0.0); let lp = p + up * 2.0; let V = normalize(frame.camPos.xyz - p);
  var o: DOut; o.pos = frame.viewProj * vec4f(p, 1.0); o.w = p;
  let amb = ambient(lp, up); let sh = wSun(lp);
  o.lit = vec4f(amb * wu.tune.z * 0.9 + frame.sunE.rgb * sh * max(frame.sunDir.y, 0.05) * 0.6, i.a.w);
  let R = normalize(vec3f(-V.x, abs(V.y) + 0.2, -V.z)); let sky = skyRad(normalize(vec3f(R.x, max(R.y, 0.25), R.z)));
  let rf = mix(envSpec(lp, R, 0.45), sky, 0.3);
  o.refl = vec4f(mix(vec3f(dot(rf, vec3f(0.25, 0.65, 0.1))), rf, 0.55) * 0.8, i.b.x);
  o.fog = ${post ? 'wFogTo(lp)' : 'vec4f(0.0, 0.0, 0.0, 1.0)'};
  o.s = vec2f(i.b.z, i.b.y);
  return o;
}
@fragment fn fs(i: DOut) -> GOut {
  let t = frameTime(); let g = i.w.xz / 60.0 + vec2f(t * 0.01, -t * 0.015);
  let n = textureSample(wDet, wAniso, g, 2).z; let n2 = textureSample(wDet, wAniso, g * 3.1, 0).x;
  // wind streaks and riffles drawn along the channel, and an uneven shoreline
  let r1 = textureSample(wDet, wAniso, vec2f(i.s.x / 3.0, (i.s.y - t * 1.5) / 160.0), 4);
  let r2 = textureSample(wDet, sRep, vec2f(i.s.x * 0.21, i.s.y / 230.0), 4).z;
  if (i.refl.w < 0.2 + 0.6 * r2 + 0.2 * n) { discard; }
  let V = normalize(frame.camPos.xyz - i.w);
  let N = normalize(vec3f(n2 * 0.05, 1.0, 0.0));
  let gust = 0.5 * (n + r1.z);
  let F = clamp(1.3 * wFres(max(dot(N, V), 0.12)), 0.05, 0.55) * (0.45 + 0.8 * gust);
  let kab = (wu.scat.rgb / (wu.scat.rgb + wu.absorb.rgb));
  let deep = i.lit.rgb * (PI * (0.084 + 0.17 * kab) * kab) * (0.8 + 0.6 * (1.0 - i.refl.w));
  var col = deep * (1.0 - F) + i.refl.rgb * F;
  let riff = saturate(i.lit.w * (r1.x * 1.6 - 0.4)) * 0.6 + 0.12 * smoothstep(0.75, 1.0, r1.x) ;
  col = mix(col, i.lit.rgb * 0.75, riff);
  return makeOut(${post ? 'wFogOn(finite3(col), i.fog, i.w)' : 'col'}, i.w, i.w);
}
`;
