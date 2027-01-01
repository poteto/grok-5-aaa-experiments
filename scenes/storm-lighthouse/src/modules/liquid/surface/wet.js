import * as __speedSurface from './speed-surface.js';
import { writePair } from '../../../engine/columns.js';

import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT, BODY } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON, CLUMP } from './shaders.js';

const CODE =
  '// #include gilfield\n// #include oceansample\n// #include stacksample\n' +
  COMMON +
  SEA +
  PARCEL_LIGHT.replace(/fn tOff[^\n]*\n/, 'fn tOff(bit: u32) -> bool { return false; }\n') +
  BODY +
  SURFACE_TRANSPORT +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
struct WU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
//
@group(2) @binding(1) var<uniform> wu: WU;
@group(2) @binding(2) var<storage, read> wS: array<vec4f>;   //
@group(2) @binding(3) var<storage, read> wD: array<vec4f>;   //
@group(2) @binding(4) var g0: texture_2d<f32>;
@group(2) @binding(5) var g1: texture_2d<f32>;
@group(2) @binding(6) var g2: texture_2d<f32>;
@group(2) @binding(7) var g3: texture_2d<f32>;
@group(2) @binding(8) var gD: texture_depth_2d;
@group(2) @binding(9) var gV: texture_2d<f32>;
${CLUMP}
fn un(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
struct WS { a: vec4f, b: vec4f, d: vec4f };
fn wAt(xz: vec2f) -> WS {
  let n = vec2i(wu.d.xy); let cn = n.x * n.y;
  let q = (xz - wu.c.xy) / wu.c.z - 0.5; let c = vec2i(floor(q)); let f = fract(q);
  var o: WS; o.a = vec4f(0.0); o.b = vec4f(0.0); o.d = vec4f(0.0);
  for (var j = 0; j < 4; j++) {
    let k = clamp(c + vec2i(j & 1, j >> 1), vec2i(0), n - 1); let i = k.x + n.x * k.y;
    let w = select(1.0 - f.x, f.x, (j & 1) == 1) * select(1.0 - f.y, f.y, (j >> 1) == 1);
    o.a += wS[i * 2] * w; o.b += wS[i * 2 + 1] * w; o.d += mix(wD[i], wD[cn + i], wu.a.x) * w;
  }
  let inside = min(min(q.x, q.y), min(f32(n.x) - 1.0 - q.x, f32(n.y) - 1.0 - q.y));
  o.d *= smoothstep(-1.0, 3.0, inside);
  return o;
}
fn wDyn(xz: vec2f) -> vec4f {
  let n = vec2i(wu.d.xy); let cn = n.x * n.y;
  let q = (xz - wu.c.xy) / wu.c.z - 0.5; let c = vec2i(floor(q)); let f = fract(q);
  var o = vec4f(0.0);
  for (var j = 0; j < 4; j++) {
    let k = clamp(c + vec2i(j & 1, j >> 1), vec2i(0), n - 1); let i = k.x + n.x * k.y;
    let w = select(1.0 - f.x, f.x, (j & 1) == 1) * select(1.0 - f.y, f.y, (j >> 1) == 1);
    o += mix(wD[i], wD[cn + i], wu.a.x) * w;
  }
  return o;
}
fn skyR(r: vec3f, rough: f32) -> vec3f {
  var s = skyAt(normalize(vec3f(r.x, max(r.y, 0.04), r.z)), rough);
  s /= 1.0 + luminance(s) / 1.2;
  return mix(vec3f(luminance(s)), s, 0.55);
}
//
//
struct RV { slope: vec2f, bed: f32, pulse: f32, thread: f32, churn: f32, lace: f32 };
fn rv1(q: vec2f, t: f32, size: f32, o: f32, lng: f32) -> RV {
  var r: RV;
  let w = texNoise(vec2f(q.x / (size * 16.0), q.y / (size * 30.0)) + o).r - 0.5;
  let x = q.x + w * size * 2.5;
  //
  let bq = vec2f(x / (size * 6.0), q.y / (size * 6.0 * 7.0 * lng)) + o;
  let b0 = texNoise(bq).r; let b1 = texNoise(bq + vec2f(0.015, 0.0)).r;
  r.bed = (b0 - 0.5) * 5.0;
  //
  let mq = vec2f(x / (size * 6.0), (q.y - t) / (size * 6.0 * 1.6)) + o * 1.7;
  let a0 = texNoise(mq); let a1 = texNoise(mq + vec2f(0.0, 0.02)).r; let a2 = texNoise(mq + vec2f(0.02, 0.0)).r;
  let pq = vec2f(x / (size * 9.0), (q.y - t * 1.1) / (size * 9.0 * 3.0 * lng)) + o + 0.37;
  let p0 = texNoise(pq);
  r.pulse = (p0.r - 0.5) * 5.0;
  r.slope = vec2f((b1 - b0) * 10.0 + (a2 - a0.r) * 6.0, (a1 - a0.r) * 9.0);
  //
  let tq = vec2f(x / (size * 3.5), (q.y - t) / (size * 3.5 * 9.0 * lng)) + o + 0.61;
  let t0 = (texNoise(tq).r - 0.5) * 5.0;
  r.thread = smoothstep(0.4, 1.15, t0 + r.pulse * 0.3) * smoothstep(-0.8, 0.2, r.pulse);
  r.churn = r.pulse * 0.8 + (a0.r - 0.5) * 3.0 + (0.45 - p0.g) * 1.5 + r.bed * 0.3;
  r.lace = (1.0 - smoothstep(0.0, 0.12, a0.b)) ;
  return r;
}
fn rvMix(A: RV, B: RV, w: f32) -> RV {
  var r: RV; let g = inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
  r.slope = mix(A.slope, B.slope, w) * g; r.bed = mix(A.bed, B.bed, w) * g; r.pulse = mix(A.pulse, B.pulse, w) * g;
  r.thread = mix(A.thread, B.thread, w); r.churn = mix(A.churn, B.churn, w) * g; r.lace = mix(A.lace, B.lace, w); return r;
}
fn rvAt(p: vec3f, dir: vec2f, t: f32, size: f32) -> RV {
  let ang = atan2(dir.y, dir.x) * 1.2732395; let i0 = floor(ang); let fr = smoothstep(0.35, 0.65, ang - i0);
  let lng = K_runLong();
  var A: RV; var B: RV;
  for (var k = 0; k < 2; k++) {
    if ((k == 0 && fr > 0.98) || (k == 1 && fr < 0.02)) { continue; }
    let id = i0 + f32(k); let a = id * 0.7853982; let d = vec2f(cos(a), sin(a));
    let q = vec2f(dot(p.xz, vec2f(-d.y, d.x)), dot(p.xz, d) - p.y);
    let r = rv1(q, t, size, fract((id - 8.0 * floor(id / 8.0)) * 0.618 + 0.13), lng);
    if (k == 0) { A = r; } else { B = r; }
  }
  if (fr < 0.02) { return A; } if (fr > 0.98) { return B; }
  return rvMix(A, B, fr);
}

@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return vec4f(mix(wu.e.xy, wu.e.zw, vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u))), 0.5, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ci = vec2i(fc.xy);
  let gd = textureLoad(gD, ci, 0);
  if (gd <= 0.0) { discard; }
  let sd = textureLoad(sceneDepthCopy, ci, 0);
  let z = linearDepth(gd);
  //
  if (sd <= 0.0 || abs(linearDepth(sd) - z) > 0.05 + z * 0.004) { discard; }
  let G = textureLoad(g0, ci, 0); let code = u32(G.w); let mat = code & 31u;
  if (mat != 0u && mat != 9u) { discard; }
  let uv = fc.xy * frame.resolution.zw;
  let rd = viewRayJittered(uv); let V = -rd;
  let dist = z / dot(rd, frame.camFwd.xyz);
  let p = frame.camPos.xyz + rd * dist;
  if (p.y < K_sea() - 1.0) { discard; }
  var N = un(G.xyz);
  if ((code & 192u) != 0u && dot(N, V) < -0.3) { N = -N; }
  let nh = N.xz;
  let steep = 1.0 - smoothstep(0.45, 0.85, N.y);
  var S = wAt(p.xz + nh * 0.6);
  //
  if (steep > 0.05) {
    let o = nh / max(length(nh), 1e-3);
    let f1 = wDyn(p.xz + o * 1.8); let f2 = wDyn(p.xz - o * 1.8);
    S.d = max(S.d, max(f1, f2 * vec4f(0.9, 0.8, 0.6, 0.9)) * steep);
  }
  let above = 1.0 - smoothstep(S.a.w + 0.5, S.a.w + 4.0, p.y);
  let soak0 = S.d.x * above; let film0 = S.d.y * above;
  let depth0 = S.d.z * above * wu.b.z;
  if (soak0 < 0.01 && depth0 < 0.01) { discard; }

  let bg = textureLoad(sceneColorCopy, ci, 0).rgb;
  let guv_ = textureLoad(g1, ci, 0).xy; let at = textureLoad(g2, ci, 0); let tn = textureLoad(g3, ci, 0);
  let gp = p + N * 2.5; let vis = vec4f(saturate(gilAmbient(gp).a * 1.5 + 0.25), gilDir(gp).w, z, 1.0);
  let ao = saturate(vis.x); let shv = saturate(vis.y);
  //
  let baked = guv_.x > 900.0 && mat == 0u;
  let lb = max(luminance(bg), 1e-4);
  let green = smoothstep(0.08, 0.3, (bg.g - max(bg.r * 0.95, bg.b)) / lb);
  var turf = select(green, smoothstep(0.18, 0.4, tn.b - 0.08 * (1.0 - smoothstep(0.3, 0.7, N.y))) * (1.0 - 0.5 * at.y), baked);
  if (mat == 9u) { turf = 1.0; }
  let cav = select(0.2, saturate(at.z / 0.8), baked);
  let drain = select(S.b.y, max(smoothstep(0.4, 0.95, guv_.x - 1000.0), S.b.y * 0.7), baked);
  let skyv = select(1.0, mix(0.45, 1.0, smoothstep(0.1, 0.7, (tn.a - 0.45) / 0.75)), baked);
  let open = mix(0.35, 1.0, smoothstep(0.2, 0.95, ao)) * skyv * (1.0 - 0.6 * cav);

  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5); let Vh = normalize(V.xz + 1e-5);
  let amb0 = ambientDiffuse(vec3f(0.0, 1.0, 0.0));
  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5);
  let back9 = smoothstep(0.2, 0.95, dot(-Vh, Lh));
  //
  let Nb = un(vec3f(S.a.x, 1.0, S.a.y));
  let Nm = un(mix(N, Nb + vec3f(nh.x, 0.0, nh.y) * 0.6, 0.55));
  let FD = formDir();
  let Ls = un(vec3f(L.x, 0.0, L.z) + vec3f(0.0, 0.9, 0.0) + vec3f(Vh.x, 0.0, Vh.y) * 0.2 * back9);
  let drift = volNoise(p / vec3f(40.0, 60.0, 40.0)).a - 0.5;
  let streak = volNoise(vec3f(p.x / 9.0, p.y / 40.0, p.z / 9.0) + 0.3).a - 0.5;

  //
  let wk = wu.a.y;
  let bare = 1.0 - turf;
  let soak = saturate(soak0 * (1.0 + drift * 1.5) * 1.15);
  let hold = max(S.a.z, drain);
  let film = saturate(max(film0, soak0 * 0.6) * (1.0 + 0.5 * hold) + (drift * 1.0 + streak * 1.0 * steep) * film0) * smoothstep(-0.5, 0.0, N.y);
  var col = bg;
  let hv = un(V + Ls); let hf = un(V + FD);
  if (wk > 0.0) {
    //
    let dk = min(saturate(wu.a.z * wk) * soak * clamp(0.9 + drift * 1.5 + cav * 0.3, 0.6, 1.2), 0.8);
    let rich = max(mix(vec3f(lb), bg, 1.0 + 0.6 * dk), vec3f(0.0));
    col = mix(bg * (1.0 - wu.b.w * soak * saturate(wk)), rich * (1.0 - dk), bare);
    //
    let Nc = un(mix(N, Nm, 0.7) + V * max(0.0, 0.1 - dot(N, V)) + vec3f(0.0, 0.25, 0.0));
    let mu = saturate(dot(Nc, V));
    let R = reflect(rd, Nc);
    let graze = pow(1.0 - mu, 2.0);
    let ledge = smoothstep(0.1, 0.75, mix(N.y, Nm.y, 0.6));
    let toB = smoothstep(-0.4, 0.9, dot(normalize(R.xz + 1e-4), Lh));
    let upR = mix(0.4, 1.0, smoothstep(-0.5, 0.25, R.y));
    let Ns = un(mix(Nm, N, 0.2));
    //
    let hu = un(V + un(vec3f(Vh.x * 0.3 + (FD.x) * 0.5, 1.0, Vh.y * 0.3 + FD.z * 0.5)));
    let lobe = pow(saturate(dot(Ns, hf)), 6.0) + 0.7 * pow(saturate(dot(Ns, hv)), 5.0) + 0.4 * pow(saturate(dot(Ns, hu)), 10.0);
    let facet = clamp(exp2(2.5 * (dot(N, hf) - dot(Nm, hf)) + 1.2 * (N.y - Nm.y)), 0.5, 1.6);
    let coat = (0.1 + 0.75 * graze) * upR * (0.65 + 0.7 * ledge) * (0.7 + 0.6 * toB);
    let sky = skyR(vec3f(R.x, max(R.y, 0.12), R.z), mix(0.4, 0.25, film));
    let openW = mix(0.45, 1.0, smoothstep(0.2, 0.95, ao)) * mix(0.5, 1.0, skyv) * (1.0 - 0.6 * cav);
    var spec = (sky * coat * 1.8 + amb * vec3f(0.95, 0.99, 1.05) * lobe * 0.7) * facet;
    spec *= film * openW * bare * wu.a.w * wk;
    spec = spec / (1.0 + luminance(spec) / 0.5);
    col += spec;
  }

  //
  var dbg = vec3f(0.0);
  if (wu.b.x > 0.0 && depth0 > 0.01) {
    var dir = select(vec2f(-K_dirx(), -K_dirz()), S.b.zw, dot(S.b.zw, S.b.zw) > 0.01);
    //
    dir = dir + S.a.xy * 0.8 * steep;
    let size = K_runSize();
    let t = u.dlo.w * 4.5 * K_runFlow();
    let rv = rvAt(p, dir, t, size);
    //
    let amt = sqrt(clamp(depth0, 0.0, 4.0));
    let lvl = min(amt, 1.3) * 0.9 - 0.5 + rv.bed * 0.6 + rv.pulse * 0.25 + (drain - 0.3) * 0.3;
    let cov = smoothstep(-0.2, 0.35, lvl) * smoothstep(0.02, 0.2, depth0) * smoothstep(-0.6, -0.1, N.y) * saturate(wu.b.x) * (1.0 - 0.75 * turf);
    if (cov > 0.005) {
      let inner = smoothstep(0.0, 0.8, lvl);
      let dd = clamp(depth0, 0.05, 2.0) * (0.3 + 0.7 * inner);
      //
      let Nw0 = un(mix(N, Nb, mix(0.3, 0.6, saturate(dd)) * (1.0 - 0.6 * steep)) + vec3f(0.0, 0.3 * steep, 0.0));
      let dn = normalize(dir + 1e-4);
      let fl = vec3f(dn.x, -1.0, dn.y);
      let along = un(fl - Nw0 * dot(fl, Nw0) + vec3f(0.0, -1e-3, 1e-3));
      let across = un(cross(Nw0, along));
      //
      let tip = (1.0 - smoothstep(0.45, 0.75, N.y)) * smoothstep(0.5, 0.8, Nb.y) * 0.5;
      let churn = saturate(max(S.d.w, tip + steep * 0.25 * S.b.x) * K_runWhite()) * (0.5 + 0.5 * smoothstep(0.1, 0.8, depth0));
      let rk = wu.b.y * (0.3 + 0.2 * churn);
      let bend = (across * rv.slope.x + along * rv.slope.y) * rk;
      var Nw = un(Nw0 + bend);
      Nw = un(Nw + V * max(0.0, 0.08 - dot(Nw, V)));
      let mu = max(dot(Nw, V), 0.03);
      //
      let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
      let off = vec2f(dot(bend, rx) / frame.camUp.w, -dot(bend, ry)) * (min(dd, 1.0) * 0.8) / (dist * frame.camRight.w * 2.0);
      let buv = clamp(uv + off, vec2f(0.001), vec2f(0.999));
      let bd = textureLoad(gD, vec2i(buv * frame.resolution.xy), 0);
      let okb = select(0.0, 1.0, bd > 0.0 && abs(linearDepth(bd) - z) < 1.0);
      let under = mix(col, textureSampleLevel(sceneColorCopy, sampClamp, buv, 0.0).rgb * clamp(col / max(bg, vec3f(1e-4)), vec3f(0.3), vec3f(3.0)), okb);
      let path = min(dd / max(mu, 0.35), 4.0) * K_runDark();
      let T = mix(vec3f(0.2), exp(-(W_A * 1.0 + vec3f(0.45)) * (path + 0.4)), saturate(K_runClear()));
      let Ein = amb * mix(0.6, 1.1, ao);
      let body = under * T + (vec3f(0.025, 0.04, 0.045) * K_body() + aeratedR(1.0 + 6.0 * churn, dd) * 0.2 * churn) * Ein * (1.0 - T);
      //
      let R = reflect(rd, Nw);
      let F = clamp((0.03 + 0.97 * pow(1.0 - mu, 4.0)) * K_runGloss(), 0.0, 0.85);
      let sky = skyR(vec3f(R.x, max(R.y, 0.08), R.z), 0.1) * mix(0.5, 1.0, smoothstep(-0.4, 0.1, R.y));
      let glint = pow(saturate(dot(Nw, hf)), 20.0) + pow(saturate(dot(Nw, hv)), 14.0) * 0.7;
      //
      let crestR = smoothstep(0.0, 1.2, rv.slope.x * 0.6 + rv.slope.y * 0.9 + rv.pulse * 0.6) * (0.5 + 0.5 * inner);
      var wc = body * (1.0 - F) + (sky * (F * 1.4 + crestR * 0.6 * K_runGloss()) + amb * glint * 1.0 * K_runGloss()) * mix(0.55, 1.0, ao) * mix(0.7, 1.0, skyv);
      //
      let soft = 0.3 * K_runSoft();
      let th = mix(2.1, -0.1, churn) + (1.0 - inner) * 0.6;
      let white = smoothstep(th - soft * 1.1, th + soft * 1.3, rv.churn) * smoothstep(0.08, 0.35, churn);
      let dens = smoothstep(th, th + 1.2, rv.churn);
      let threads = max(rv.thread * 0.85, rv.lace * 0.4 * smoothstep(0.2, 1.0, rv.pulse + churn)) * K_runThread() * smoothstep(-0.1, 0.4, inner) * mix(0.6, 1.2, saturate(max(S.b.x, tip * 2.0)));
      let fa = saturate(max(white * (0.55 + 0.4 * dens), threads * 0.8));
      if (fa > 0.003) {
        let Nf = un(Nw0 + vec3f(0.0, 0.9, 0.0));
        var fcol = aeroLight(p, Nf, V, 0.6 + 0.4 * dens, (1.0 + 0.18 * back9) * mix(0.7, 1.0, ao), mix(0.3, 1.0, shv) * 0.5);
        fcol *= K_white() * (1.0 + K_runLift()) * clamp(0.85 + 0.25 * dens + rv.slope.y * 0.1, 0.7, 1.15);
        fcol = softTop(foamKnee(fcol * frame.ev3.z, dist), K_knee() * frame.ev3.z);
        wc = mix(wc, fcol, fa * 0.8);
      }
      col = mix(col, wc, cov);
      dbg = vec3f(churn, cov, fa);
    }
  }
  let dm = i32(wu.d.z + 0.5);
  if (dm == 1) { return vec4f(vec3f(soak0, film0, turf) * 0.3, 1.0); }
  if (dm == 2) { return vec4f(dbg * 0.3, 1.0); }
  if (dm == 3) { return vec4f(Nm * 0.15 + 0.15, 1.0); }
  return vec4f(mix(bg, col, wu.c.w), 1.0);
}`;

export class WetRock {
  constructor(m, W, S) {
    this.m = m;
    this.W = W;
    this.bed = S.bed;
  }
  static available(ctx) {
    return typeof ctx.services?.station?.surface?.targets === 'function';
  }
  async init() {
    const m = this.m,
      ctx = m.ctx,
      dev = m.dev,
      c = m.h.core,
      n = c.nx * c.nz,
      W = this.W;
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const kinds = [
      { buffer: {} },
      { buffer: {} },
      { buffer: { type: 'read-only-storage' } },
      { buffer: { type: 'read-only-storage' } },
      { texture: {} },
      { texture: { sampleType: 'unfilterable-float' } },
      { texture: {} },
      { texture: {} },
      { texture: { sampleType: 'depth' } },
      { texture: {} },
    ];
    this.L = dev.createBindGroupLayout({ entries: kinds.map((k, binding) => ({ binding, visibility: V, ...k })) });
    const mod = __speedSurface.shader(ctx, '// #include common\n// #include sceneinputs\n' + CODE, 'lsWet');
    this.p = await __speedSurface.pipeline(dev, {
      label: 'lsWet',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, this.L, true),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: {
        module: mod,
        entryPoint: 'fs',
        targets: [
          {
            format: ctx.HDR_FORMAT,
            blend: { color: { srcFactor: 'one', dstFactor: 'zero' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
          },
        ],
      },
      primitive: { topology: 'triangle-strip' },
    });
    const st = new Float32Array(n * 8);
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    this.first = m.h.frames;
    const wd = W.data.packed ? W.data.all() : W.data;
    for (let i = 0; i < n; i++) {
      const s = W.stat;
      st.set(
        [
          s[i * 8],
          s[i * 8 + 1],
          s[i * 8 + 2],
          s[i * 8 + 3],
          s[i * 8 + 4],
          s[i * 8 + 5],
          this.bed[i * 4 + 2],
          this.bed[i * 4 + 3],
        ],
        i * 8,
      );
      let any = false;
      for (let f = 0; f < m.h.frames; f++) {
        const o = (f * n + i) * 4;
        if (wd[o] > 0 || wd[o + 2] > 0) {
          any = true;
          if (f < this.first) this.first = f;
          break;
        }
      }
      if (!any) continue;
      const x = c.x0 + ((i % c.nx) + 0.5) * c.cell,
        z = c.z0 + (((i / c.nx) | 0) + 0.5) * c.cell;
      box[0] = Math.min(box[0], x - 3);
      box[3] = Math.max(box[3], x + 3);
      box[2] = Math.min(box[2], z - 3);
      box[5] = Math.max(box[5], z + 3);
      box[1] = (m.h.sea || 0) - 1;
      box[4] = Math.max(box[4], s[i * 8 + 3] + 4);
    }
    this.box = box;
    this.n = n;
    this.u = m.buf(80, GPUBufferUsage.UNIFORM);
    this.uf = new Float32Array(20);
    this.sB = m.buf(st.byteLength);
    dev.queue.writeBuffer(this.sB, 0, st);
    this.dB = m.buf(n * 32);
    this.loaded = -1;
  }
  draw(enc, fr, engine, f, a, fade, wetOn, share = 1) {
    const m = this.m,
      K = m.look,
      c = m.h.core;
    const sf = m.ctx.services.station?.surface,
      T = sf?.targets?.();
    this.ok = !!(
      T &&
      !sf.off &&
      T.g &&
      T.dep &&
      T.vis &&
      !(T.all?.[0] && (T.all[0].width !== engine.width || T.all[0].height !== engine.height))
    );
    if (!this.ok || f + 1 < this.first) return false;
    const wet = wetOn ? Math.max(0, K.rockWet) * share : 0,
      run = Math.max(0, K.runOnRock) * (m.runK ?? 1);
    if (wet <= 0 && run <= 0) return false;
    const M = fr.frame.views.viewProj,
      b = this.box;
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1;
    for (let k = 0; k < 8; k++) {
      const p = [k & 1 ? b[3] : b[0], k & 2 ? b[4] : b[1], k & 4 ? b[5] : b[2]];
      const w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
      if (w < 0.5) {
        x0 = y0 = -1;
        x1 = y1 = 1;
        break;
      }
      const x = (M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w,
        y = (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    x0 = Math.max(-1, x0);
    y0 = Math.max(-1, y0);
    x1 = Math.min(1, x1);
    y1 = Math.min(1, y1);
    if (x1 <= x0 || y1 <= y0) return false;
    if (this.T !== T) {
      this.T = T;
      this.g = m.group(this.L, [m.u, this.u, this.sB, this.dB, T.g[0], T.g[1], T.g[2], T.g[3], T.dep, T.vis]);
    }
    const q = m.dev.queue;
    if (this.loaded !== f) {
      writePair(q, this.dB, 0, this.W.data, f, this.n * 4);
      this.loaded = f;
    }
    this.uf.set([
      a,
      wet,
      K.rockDark,
      K.rockSheen,
      run,
      K.runRipple,
      K.runDepth * (run > 1 ? run : 1),
      K.turfDamp,
      c.x0,
      c.z0,
      c.cell,
      fade,
      c.nx,
      c.nz,
      K.wetDebug,
      1,
      x0,
      y0,
      x1,
      y1,
    ]);
    q.writeBuffer(this.u, 0, this.uf);
    const p = enc.beginRenderPass({
      label: 'liquidWet',
      colorAttachments: [{ view: engine.views.color, loadOp: 'load', storeOp: 'store' }],
    });
    p.setPipeline(this.p);
    p.setBindGroup(0, engine.globalBG);
    p.setBindGroup(1, engine.sceneInputBG);
    p.setBindGroup(2, this.g);
    p.setBindGroup(3, m.ctx.sharedSvc.bindGroup);
    p.draw(4);
    p.end();
    const W_ = engine.width,
      H_ = engine.height;
    const ox = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * W_) - 1),
      oy = Math.max(0, Math.floor((0.5 - y1 * 0.5) * H_) - 1);
    const ex = Math.min(W_, Math.ceil((x1 * 0.5 + 0.5) * W_) + 1) - ox,
      ey = Math.min(H_, Math.ceil((0.5 - y0 * 0.5) * H_) + 1) - oy;
    if (ex > 0 && ey > 0)
      enc.copyTextureToTexture(
        { texture: engine.targets.color, origin: [ox, oy] },
        { texture: engine.targets.colorCopy, origin: [ox, oy] },
        [ex, ey],
      );
    return true;
  }
}
