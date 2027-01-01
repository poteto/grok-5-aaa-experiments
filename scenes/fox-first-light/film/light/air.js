import { COMMON_WGSL } from '../../engine/common.js';
import { screenPass, E } from '../../engine/fullscreen.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import { buildNoise3D } from '../../modules/volumetric/noise3d.js';
import { kernel, ubo } from './gpu.js';

export const AIR = {
  grid: [128, 72, 48],
  near: 0.5,
  far: 160,
  haze: 0.0009,
  hazeH: 7,
  open: 0.35,
  ground: 0.006,
  mistH: 0.9,
  patch: 0.7,
  g: 0.72,
  sun: 1.0,
  amb: 0.8,
  ms: 0.5,
  clear: 0.3,
  temporal: 0.9,
  fogDensity: 0.0012,
  mistDensity: 0.003,
  poolDensity: 0.05,
  ambient: 0.5,
};

const VC = /* wgsl */ `
@group(1) @binding(0) var<uniform> V: array<vec4f, 12>;
// 0-3 prev vp ; 4 grid, valid ; 5 near, far, log, frame ; 6 haze, hazeH, open, mist ; 7 mistH, patch, g, sun
// 8 amb, ms, clear, subj ; 9 jitter, time ; 10 temporal, tele, far shadow k, 0
fn vDepth(s: f32) -> f32 { return V[5].x * exp(V[5].z * s); }
fn vSlice(d: f32) -> f32 { return log(max(d, V[5].x) / V[5].x) / V[5].z; }
fn vRay(uv: vec2f) -> vec3f {
  let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let v = vec3f(n.x / frame.proj[0][0], n.y / frame.proj[1][1], -1.0);
  return normalize((vec4f(v, 0.0) * frame.view).xyz);
}`;

const INJ = /* wgsl */ `
@group(1) @binding(1) var nz3: texture_3d<f32>;
@group(1) @binding(2) var rep: sampler;
@group(1) @binding(3) var hist: texture_3d<f32>;
@group(1) @binding(4) var dst: texture_storage_3d<rgba16float, write>;
fn flVolVis(p: vec3f) -> f32 {
  var ci = cascadeIndex(viewDepth(p));
  for (var k = 0; k < 4; k++) {
    if (ci > 3) { break; }
    let sp = frame.shadowMat[ci] * vec4f(p, 1.0); let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
    if (all(uv > vec2f(0.002)) && all(uv < vec2f(0.998)) && sp.z > 0.0 && sp.z < 1.0) { return textureSampleCompareLevel(shadowMap, shadowSmp, uv, ci, sp.z); }
    ci++;
  }
  return -1.0;
}
fn at(uvw: vec3f) -> vec3f { let rd = vRay(uvw.xy); return frame.camPos.xyz + rd * (vDepth(uvw.z) / max(dot(rd, frame.camFwd.xyz), 0.05)); }
fn reproj(c: vec3f) -> vec4f {
  if (V[4].w < 0.5) { return vec4f(-1.0); }
  let pc = mat4x4f(V[0], V[1], V[2], V[3]) * vec4f(at((c + 0.5) / V[4].xyz), 1.0);
  if (pc.w <= 0.0) { return vec4f(-1.0); }
  let uv = pc.xy / pc.w * vec2f(0.5, -0.5) + 0.5; let z = vSlice(pc.w);
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0)) || z <= 0.0 || z >= 1.0) { return vec4f(-1.0); }
  return textureSampleLevel(hist, linearSmp, vec3f(uv, z), 0.0);
}
fn fill(g: vec3u) {
  let c = vec3f(g); let h = reproj(c);
  let jit = fract(V[9].xyz + hash33(c + 0.5));
  let uvw = (c + jit) / V[4].xyz;
  let rd = vRay(uvw.xy); let vd = vDepth(uvw.z);
  let p = frame.camPos.xyz + rd * (vd / max(dot(rd, frame.camFwd.xyz), 0.05));
  if (flP(92).x > 0.0) {
    // The mist of the wood, lit through the one light field and broken by the casters near each point.
    var cb = vec4f(0.0);
    if (flP(114).w > 0.0) {
      let wind = vec3f(frame.wind.x, 0.0, frame.wind.y) * V[9].w;
      let n1 = textureSampleLevel(nz3, rep, (p - wind) * vec3f(0.03, 0.07, 0.03), 0.0).x;
      let sig = rlMistD(p) * mix(0.6, 1.4, smoothstep(0.3, 0.7, n1)) * (1.0 - smoothstep(0.8, 1.0, uvw.z));
      if (sig > 1e-6) {
        let m = rlMap(p);
        var vis = flVolVis(p);
        // inside the wood most of the low sun arrives through the gaps of the field
        if (vis > 0.0) { vis *= 0.12; }
        if (vis < 0.0) { vis = 0.06; } else { vis = mix(vis, 0.06, flBeyond(p)); }
        var g = m.z * flP(115).x;
        // each beam thins as it runs on through the wood, away from where it came in
        let Wd = flP(117); let o2 = p.xz - Wd.xy; let side = dot(o2, vec2f(-Wd.w, Wd.z)) * sign(dot(frame.sunDir.xz, vec2f(-Wd.w, Wd.z)) + 1e-4);
        let reach = 3.0 + 0.12 * max(dot(o2, Wd.zw), 0.0);
        g *= mix(0.3, 1.0, smoothstep(-reach, reach * 0.8, side));
        // the beams show most where the bank of mist lies; light grazing the floor scatters less
        let dep = dot(o2, Wd.zw); let bk = (dep - 32.0) / 11.0;
        g *= mix(0.3, 1.0, exp(-bk * bk)) * mix(0.6, 1.0, smoothstep(0.0, 0.6, p.y - rlMistAt(p.xz).y));
        // real trunks and limbs just up-sun break the beam
        if (g > 0.01 && vis < g) { let nv = flVolVis(p + frame.sunDir.xyz * 6.0); vis = max(vis, g * mix(0.4, 1.0, select(nv, 1.0, nv < 0.0))); }
        let a = flLandF(p.xz);
        vis *= mix(1.0, flCeil(a, max(p.y, a.x), 0.5), flP(0).y) * m.w;
        cb = vec4f(rlMistL(rd, vis) * sig, sig);
      }
    }
    if (h.a >= 0.0) { cb = mix(cb, h, V[10].x); }
    textureStore(dst, g, cb); return;
  }
  let l = flLandAt(p.xz);
  let hag = max(p.y - l.a.x, 0.0);
  let wind = vec3f(frame.wind.x, 0.0, frame.wind.y) * V[9].w;
  let q = (p - wind) * vec3f(0.03, 0.07, 0.03);
  let n1 = textureSampleLevel(nz3, rep, q, 0.0);
  let n2 = textureSampleLevel(nz3, rep, q * 3.1 + n1.x * 0.2, 0.0).y;
  let bank = mix(1.0, 0.15 + 2.2 * smoothstep(0.35, 0.75, n1.x * 0.75 + n2 * 0.35), V[7].y);
  let wood = mix(V[6].z, 1.0, saturate(l.b.x * 2.5));
  var sig = V[6].x * wood * exp(-hag / V[6].y) * bank;
  sig += V[6].w * l.b.w * exp(-hag / V[7].x) * (0.3 + 1.4 * smoothstep(0.3, 0.8, n2 * 0.6 + n1.y * 0.6));
  sig *= mix(1.0, V[8].z, V[10].y * (1.0 - smoothstep(V[8].w * 0.8, V[8].w * 1.3, vd)));
  sig *= 1.0 - smoothstep(0.7, 1.0, uvw.z);
  var cur = vec4f(0.0);
  if (sig > 1e-6) {
    var vis = flVolVis(p);
    let land = mix(1.0, flCeil(l.a, max(p.y, l.a.x), 0.5), flP(0).y) * flGobo(p);
    let farV = mix(l.b.y, 1.0, smoothstep(0.2, 1.1, hag / flP(1).w));
    if (vis < 0.0) { vis = farV; } else { vis = mix(vis, farV, flBeyond(p)); }
    vis *= land;
    let cs = dot(rd, frame.sunDir.xyz);
    let ph = mix(phaseHG(cs, V[7].z), phaseHG(cs, -0.25), 0.12);
    let phm = mix(phaseHG(cs, 0.3), 0.0796, 0.5);
    let sun = frame.sunColor.rgb * (vis * ph + (0.25 * vis + 0.1 * farV * land) * phm * V[8].y) * V[7].w;
    var amb = (flP(3).rgb * mix(1.0, l.a.w, 0.8) * 0.7 + flBounce0(p, l) * 0.3) * V[8].x;
    if (flP(52).w > 0.0) { let gg = giMean(p.xz, max(p.y - l.a.x, 0.0)); amb = mix(amb, gg.rgb * 0.75 * V[8].x, gg.w); }
    cur = vec4f((sun + amb) * sig * vec3f(0.96, 0.98, 1.0), sig);
  }
  if (h.a >= 0.0) { cur = mix(cur, h, V[10].x); }
  textureStore(dst, g, cur);
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) t: vec3u) {
  let dim = vec3u(V[4].xyz);
  for (var s = 0u; s < 2u; s++) {
    let g = vec3u(t.x * 2u + s, t.yz);
    if (any(g >= dim)) { continue; }
    if (V[4].w > 0.5 && s != ((u32(V[5].w) + g.y + g.z) & 1u)) { let h = reproj(vec3f(g)); if (h.a >= 0.0) { textureStore(dst, g, h); continue; } }
    fill(g);
  }
}`;

const INT = /* wgsl */ `
@group(1) @binding(1) var src: texture_3d<f32>;
@group(1) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec3u(V[4].xyz); if (g.x >= dim.x || g.y >= dim.y) { return; }
  let k = 1.0 / max(dot(vRay((vec2f(g.xy) + 0.5) / vec2f(dim.xy)), frame.camFwd.xyz), 0.05);
  var L = vec3f(0.0); var T = 1.0; var prev = 0.0;
  for (var z = 0u; z < 128u; z++) {
    if (z >= dim.z) { break; }
    let d = vDepth(f32(z + 1u) / f32(dim.z)); let ds = (d - prev) * k; prev = d;
    let s = textureLoad(src, vec3u(g.xy, z), 0); let e = max(s.a, 1e-7); let st = exp(-e * ds);
    L += T * s.rgb * (1.0 - st) / e; T *= st;
    textureStore(dst, vec3u(g.xy, z), vec4f(L, T));
  }
}`;

const COMP = /* wgsl */ `
@group(1) @binding(1) var vol: texture_3d<f32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var colTex: texture_2d<f32>;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let d = textureLoad(depthTex, px, 0); let col = textureLoad(colTex, px, 0).rgb;
  if (frame.params.z > 0.5 && frame.params.z != 3.0 && frame.params.z != 4.0) { return vec4f(col, 1.0); }
  let sky = d <= 0.0;
  let ro = frame.camPos.xyz;
  var rd = vRay(i.uv); var dist = 1e6;
  if (!sky) { let v = worldFromDepth(i.uv, d) - ro; dist = length(v); rd = v / dist; }
  let cf = max(dot(rd, frame.camFwd.xyz), 0.05);
  let n = V[4].z; let s = vSlice(min(dist * cf, V[5].y)) * n;
  var v = textureSampleLevel(vol, linearSmp, vec3f(i.uv, (max(s, 1.0) - 0.5) / n), 0.0);
  v = mix(vec4f(0.0, 0.0, 0.0, 1.0), v, saturate(s));
  var L = v.rgb; var T = vec3f(v.a);
  if (flP(92).x > 0.0) {
    let dd = select(dist, 2000.0, sky);
    var a = FlAir(vec3f(0.0), vec3f(1.0));
    if (!sky) { a = flAirFar(ro, rd, dist); }
    let m = rlMist(ro, rd, dd);
    var mc = rlMistL(rd, m.y); var om = m.x;
    let sh = flP(114).w;
    if (sh > 0.0 && m.x > 1e-4 && v.a < 0.9995) {
      // The engine's blend of its lit volume into the air, with the caps loosened a little. The volume carries
      // the mist; its light is held within a range around the mean light of the same mist.
      let lo = flP(115).z; let l1 = min(lo, 1.0);
      let ov = -log(max(v.a, 1e-3));
      let kv = min(ov, om * (1.3 + 0.5 * lo)) * min(sh * 2.0, 1.0);
      let vc = v.rgb / max(1.0 - v.a, 1e-4);
      // share of the path in sunlight, read back from the volume
      let base = flP(113).rgb; let sun = flP(114).rgb * rlPhase(rd);
      let f = max(dot(vc - base, sun) / max(dot(sun, sun), 1e-8), 0.0);
      let cap = mix(m.y + 0.12, m.y + 0.6, l1) + 0.3 * max(lo - 1.0, 0.0);
      let fc = cap * (1.0 - exp(-max(f - 0.07, 0.0) * 3.8 * max(sh, 1.0) / cap));
      let lit = mix(m.y, fc + 0.04, 1.0 - (0.6 - 0.45 * l1));
      let w = saturate(kv / max(om, 1e-4));
      mc = base + sun * mix(m.y, lit, w);
      // lit air reads a touch denser
      om = om * (1.0 + 0.25 * lo * saturate((lit - m.y) * 3.0) * w);
    }
    let tm = exp(-om);
    L = a.L * tm + mc * (1.0 - tm); T = a.T * tm;
  } else if (!sky) {
    let a = flAirAt(ro, rd, dist);
    // the near volume carries a share of the one air curve, with its shafts and patches
    let ov = -log(max(T.g, 1e-3)); let oa = -log(max(a.T.g, 1e-3));
    let sh = flP(75).x;
    let kv = min(ov, oa * sh * 1.3) * min(sh * 2.0, 1.0);
    let tv = exp(-kv);
    // its light leans toward that of the curve, keeping the contrast of the shafts
    let ac = a.L / max(1.0 - a.T.g, 1e-4);
    let vc = v.rgb / max(1.0 - v.a, 1e-4);
    let vl = max(flLum(vc), 1e-5); let al = max(flLum(ac), 1e-5);
    let lc = mix(vc, ac * clamp(vl / al, 0.6, 1.8), 0.6);
    let ta = exp(-max(oa - kv, 0.0));
    L = lc * (1.0 - tv) + tv * ac * (1.0 - ta); T = vec3f(tv * ta);
  }
  if (frame.params.z == 3.0) { return vec4f(L, 1.0); }
  if (frame.params.z == 4.0) { return vec4f(T, 1.0); }
  if (!sky && dist > 100.0) { return vec4f(flFarVale(select(col * T + L, col, flFarView()), ro + rd * dist), 1.0); }
  return vec4f(col * T + L, 1.0);
}`;

const halton = (i, b) => {
  let f = 1,
    x = 0;
  while (i > 0) {
    f /= b;
    x += f * (i % b);
    i = Math.floor(i / b);
  }
  return x;
};

export function createAir(r, ctx, cfg, focusOf) {
  const dev = r.device,
    P = { ...AIR, mistSun: 0.6, landShadow: 0.8, ...cfg };
  const [GX, GY, GZ] = P.grid;
  const mk = (label) =>
    dev
      .createTexture({
        size: [GX, GY, GZ],
        dimension: '3d',
        format: HDR_FORMAT,
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        label,
      })
      .createView();
  const sc = [mk('flVol0'), mk('flVol1')],
    integ = mk('flVolI');
  const nz = buildNoise3D(dev, (ctx.seed || 1) + 5).createView();
  const rep = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  const U = ubo(r, 12, 'flAir'),
    V = U.d;
  const inj = kernel(r, 'flVolInj', COMMON_WGSL + VC + INJ, 'uTsTW'),
    int = kernel(r, 'flVolInt', COMMON_WGSL + VC + INT, 'uTW');
  const bi = [0, 1].map((k) => inj.bind([U.buf, nz, rep, sc[k ^ 1], sc[k]])),
    bn = [0, 1].map((k) => int.bind([U.buf, sc[k], integ]));
  const comp = screenPass(r, 'flAirComp', VC + COMP, [HDR_FORMAT], {
    entries: [E.ubo(0), E.tex(1, 'float', '3d'), E.depth(2), E.tex(3)],
  });
  let bgs = {},
    idx = 0,
    valid = false,
    prev = null;
  Object.assign(r.settings, {
    fogDensity: P.haze * 0.6,
    fogFalloff: 1 / P.hazeH,
    fogBase: 0,
    fogG: P.g,
    fogAlbedo: [0.96, 0.98, 1],
    mist: 1,
  });
  return {
    params: P,
    resize() {
      bgs = {};
    },
    resetHistory() {
      valid = false;
    },
    encode(enc, f, io) {
      const ok = valid && f.historyValid && prev;
      const tanY = Math.tan(f.cam.fovY / 2),
        F = focusOf(f.cam);
      const near = Math.max(P.near, Math.min(6, 0.3 / tanY)),
        far = Math.max(P.far, Math.min(400, F * 4));
      V.set(ok ? prev : f.viewProjNJ, 0);
      V.set(
        [
          GX,
          GY,
          GZ,
          ok ? 1 : 0,
          near,
          far,
          Math.log(far / near),
          r.frameIndex & 1023,
          P.haze,
          P.hazeH,
          P.open,
          P.ground,
          P.mistH,
          P.patch,
          P.g,
          P.sun,
          P.amb,
          P.ms,
          P.clear,
          F,
        ],
        16,
      );
      const j = (r.frameIndex & 1023) + 1;
      V.set(
        [
          halton(j, 2),
          halton(j, 3),
          halton(j, 5),
          f.time * 0.4 * (r.settings.wind?.[2] ?? 1),
          P.temporal * P.temporal,
          clamp01((0.3 - tanY) / 0.15),
          P.landShadow,
          0,
          P.mistSun,
          0,
          0,
          0,
        ],
        36,
      );
      U.put();
      const cp = enc.beginComputePass({ label: 'flAir' });
      inj.run(cp, bi[idx], Math.ceil(GX / 16), Math.ceil(GY / 8), GZ);
      int.run(cp, bn[idx], Math.ceil(GX / 8), Math.ceil(GY / 8));
      cp.end();
      const k = io.color();
      bgs[k] ||= comp.bind([{ buffer: U.buf }, integ, r.views.depth, io.src()]);
      comp.run(enc, bgs[k], [io.dst()], [0, 0, 0, 1]);
      io.swap();
      idx ^= 1;
      valid = true;
      prev = Float32Array.from(f.viewProjNJ);
    },
  };
}
const clamp01 = (x) => Math.min(1, Math.max(0, x));
