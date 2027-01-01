import { shader } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import { smoothstep, clamp, rng } from '../../engine/math.js';
import { FX_COMMON } from './common.js';

export const VAPOR = {
  on: 1,
  gain: 2.8,
  size: 1.25,
  light: 1.05,
  calm: 'drift',
  hot: 'curl',
  wind: 0.25,
  erode: 0,
  strands: 0.3,
  early: 1,
  rate: 1.1,
  carry: 0.8,
  rise: 0,
  soft: 0,
  cap: 0.4,
  walk: 0.6,
  fade0: 0.5,
  fade1: 0.8,
  base: 0.55,
  hold: 0.8,
  vary: 0,
  knee: 0.3,
};

async function load(url) {
  const res = await fetch(url);
  const raw = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const dv = new DataView(raw),
    jl = dv.getInt32(4, true);
  const { variants } = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, jl)));
  let o = 8 + jl;
  for (const v of variants) {
    const n = v.n[0] * v.n[1] * v.n[2] * v.frames;
    v.data = new Uint8Array(raw, o, n);
    o += n;
  }
  return variants;
}

const MAX = 3,
  F = 44;
const WGSL =
  FX_COMMON +
  /* wgsl */ `
struct B {
  o: vec4f,    // origin, gain
  x: vec4f,    // forward axis (unit / size), frame index
  y: vec4f,    // up axis, blend
  z: vec4f,    // side axis (unit / size, signed), extinction scale
  lo: vec4f,   // local box min, slab stride
  hi: vec4f,   // local box max, column
  n: vec4f,    // grid size, light
  s: vec4f,    // head offset at the muzzle (local), mouth reach
  w: vec4f,    // drift (local), erosion
  g: vec4f,    // velocity, ground y
  k: vec4f,    // rise of the front, softness, opacity knee
};
@group(2) @binding(0) var<uniform> U: array<B, ${MAX}>;
@group(2) @binding(1) var vol: texture_3d<f32>;
@group(2) @binding(2) var depthTex: texture_depth_2d;
@group(2) @binding(3) var nA: texture_3d<f32>;
fn toL(b: B, v: vec3f) -> vec3f { return vec3f(dot(v, b.x.xyz), dot(v, b.y.xyz), dot(v, b.z.xyz)); }
fn toW(b: B, l: vec3f) -> vec3f { let k = 1.0 / dot(b.x.xyz, b.x.xyz); return b.o.xyz + (b.x.xyz * l.x + b.y.xyz * l.y + b.z.xyz * l.z) * k; }
const PAD: f32 = 0.03;
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) @interpolate(flat) id: u32,
  @location(2) @interpolate(flat) lit: vec4f, @location(3) @interpolate(flat) und: vec4f, @location(4) @interpolate(flat) fog: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; let b = U[ii];
  let c = toW(b, (b.lo.xyz + b.hi.xyz) * 0.5); let rad = length(toW(b, b.hi.xyz) - c) * 1.15 + PAD;
  let q = vec2f(select(-1.0, 1.0, vi == 1u || vi == 4u || vi == 5u), select(-1.0, 1.0, vi == 2u || vi == 3u || vi == 5u));
  let fw = frame.camFwd.xyz; let rt = normalize(cross(fw, vec3f(0.0, 1.0, 0.0))); let up = cross(rt, fw);
  // conservative billboard on the near side
  let d = max(length(c - frame.camPos.xyz), rad * 1.5);
  o.wp = c + (rt * q.x + up * q.y) * rad * d / sqrt(max(d * d - rad * rad, 1e-4));
  o.pos = frame.viewProj * vec4f(o.wp, 1.0); o.id = ii;
  let rd = normalize(c - frame.camPos.xyz);
  let cosT = dot(rd, frame.sunDir.xyz);
  let sky = skyIrradiance(vec3f(0.0, 1.0, 0.0)); let E = frame.sunColor.rgb;
  let snow = fxLuma(sky + E * max(frame.sunDir.y, 0.12) * 0.85 / PI);
  let sh = fxShadowSoft(c + vec3f(0.0, 0.06, 0.0), 0.08);
  let st = E / max(fxLuma(E), 1e-4); let kt = sky / max(fxLuma(sky), 1e-4);
  let phys = E * min(fxVaporPhase(cosT, 0.75) * 3.2, 3.0) * (0.4 + 0.6 * sh) + sky * 1.5;
  let crown = mix(vec3f(1.0), st, 0.35) * snow * (1.5 + 0.9 * smoothstep(0.2, 0.95, cosT)) * mix(0.8, 1.0, sh);
  o.lit = vec4f(mix(crown, phys, 0.35) * b.n.w, fract(b.lo.w) * 1.25);
  o.und = vec4f(mix(mix(vec3f(1.0), kt, 0.55) * snow * 0.8 * mix(0.85, 1.0, sh), phys * 0.7, 0.35) * b.n.w, fract((b.o.x + b.o.z) * 7.31) * step(b.k.w, 0.299));
  o.fog = fxFog(c);
  return o;
}
fn dens(b: B, dims: vec3f, l: vec3f) -> f32 {
  // the stem stays on the muzzle, the body of the plume stays in the air
  let far_ = saturate(l.x / max(b.s.w, 0.02));
  let p = l - b.s.xyz * (1.0 - far_) - b.w.xyz * far_ - vec3f(0.0, b.k.x * far_ * (0.4 + 0.6 * far_), 0.0);
  let t = (p - b.lo.xyz) / (b.hi.xyz - b.lo.xyz);
  if (any(t < vec3f(0.0)) || any(t > vec3f(1.0))) { return 0.0; }
  let v = t * b.n.xyz + vec3f(b.hi.w, 0.0, b.x.w * floor(b.lo.w));
  let a = textureSampleLevel(vol, linearSmp, v / dims, 0.0).rg;
  // r and g hold consecutive frames
  let qa = max(a.x - b.w.w, 0.0) / (1.0 - b.w.w); let qb = max(a.y - b.w.w, 0.0) / (1.0 - b.w.w);
  let q2 = mix(qa * qa, qb * qb, b.y.w); return mix(q2, 0.45 * sqrt(q2) * (1.0 + q2), b.k.y);
}
struct M { c: vec4f, w: vec3f };
fn march(i: VO, sceneT: f32, steps: i32) -> M {
  var o: M; let b = U[i.id];
  let ro = frame.camPos.xyz; let rd = normalize(i.wp - ro);
  let lo = toL(b, ro - b.o.xyz); let ld = toL(b, rd);
  let inv = 1.0 / select(ld, vec3f(1e-6), abs(ld) < vec3f(1e-6));
  let ext = abs(b.s.xyz) + abs(b.w.xyz) + vec3f(0.0, b.k.x, 0.0);
  let ta = (b.lo.xyz - ext - lo) * inv; let tb = (b.hi.xyz + ext - lo) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  let t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)); let t1 = min(min(tf.x, min(tf.y, tf.z)), sceneT);
  if (t1 <= t0) { discard; }
  let dims = vec3f(textureDimensions(vol));
  let dt = (t1 - t0) / f32(steps); let j = 0.5 + (ign(i.pos.xy) - 0.5) * 0.8;
  let L = toL(b, normalize(frame.sunDir.xyz + vec3f(0.0, 0.8, 0.0)));
  let k = b.z.w * b.o.w;
  // fine strands that outlive integration, anchored in the plume's frame and carried outward with it
  let cm = lo + ld * ((t0 + t1) * 0.5);
  let gp = (cm - b.w.xyz) * vec3f(4.0, 7.0, 7.0) - vec3f(b.x.w * 0.05, b.x.w * 0.015, 0.0) + i.und.w * vec3f(0.37, 0.61, 0.83);
  let fz = textureSampleLevel(nA, repeatSmp, gp, 0.0);
  let gm = mix(1.0, 0.35 + 1.5 * smoothstep(0.36, 0.68, fz.a * 0.6 + fz.b * 0.4 - 0.04), i.lit.w);
  var T = 1.0; var acc = vec3f(0.0); var tw = 0.0;
  for (var s = 0; s < steps; s++) {
    let t = t0 + (f32(s) + j) * dt;
    let l = lo + ld * t;
    var d = dens(b, dims, l) * k * gm;
    if (d < 0.01) { continue; }
    d *= saturate((sceneT - t) / 0.02) * smoothstep(0.0, 0.03, ro.y + rd.y * t - b.g.w);
    let a = 1.0 - exp(-d * dt);
    let od = (dens(b, dims, l + L * 0.012) + dens(b, dims, l + L * 0.03)) * k * 0.022;
    acc += T * a * mix(i.und.rgb, i.lit.rgb, exp(-od * 4.0));
    tw += T * a * t; T *= 1.0 - a;
  }
  let alpha = 1.0 - T;
  if (alpha < 0.003) { discard; }
  o.c = vec4f(acc * i.fog.a + i.fog.rgb * alpha, alpha);
  o.w = ro + rd * (tw / alpha);
  return o;
}
fn capA(c: vec4f, kn: f32, rg: f32) -> vec4f { if (c.a > kn) { let a2 = kn + rg * (1.0 - exp(-(c.a - kn) / rg)); return c * (a2 / c.a); } return c; }
struct FO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: VO) -> FO {
  let rd = normalize(i.wp - frame.camPos.xyz);
  let m = march(i, linearDepth(textureLoad(depthTex, vec2i(i.pos.xy), 0)) / max(dot(rd, frame.camFwd.xyz), 1e-4), 44);
  var o: FO; o.c = capA(m.c, U[i.id].k.z, U[i.id].k.w); return o;
}
// Into the shared half-resolution buffers, whose composite gives vapor a soft depth for focus and motion.
struct FO2 { @location(0) c: vec4f, @location(1) d: vec4f, @location(2) s: vec2f };
@fragment fn fsOff(i: VO) -> FO2 {
  let dim = vec2i(textureDimensions(depthTex)) - 1; let p = vec2i(i.pos.xy) * 2;
  let sd = min(min(textureLoad(depthTex, min(p, dim), 0), textureLoad(depthTex, min(p + vec2i(1, 0), dim), 0)), min(textureLoad(depthTex, min(p + vec2i(0, 1), dim), 0), textureLoad(depthTex, min(p + 1, dim), 0)));
  let rd = normalize(i.wp - frame.camPos.xyz); let cz = max(dot(rd, frame.camFwd.xyz), 1e-4);
  let m = march(i, linearDepth(sd) / cz, 44);
  var o: FO2; o.c = capA(m.c, U[i.id].k.z, U[i.id].k.w);
  let z = dot(m.w - frame.camPos.xyz, frame.camFwd.xyz); let w = min(1.0, o.c.a * 1.6);
  let v = velocityOf(frame.viewProjNJ * vec4f(m.w, 1.0), frame.prevViewProjNJ * vec4f(m.w - U[i.id].g.xyz * frame.misc.y, 1.0));
  o.d = vec4f(z * w, w, v * w); o.s = vec2f(sd, 1.0);
  return o;
}
`;

export async function createVapor(r, events, track, terrain, seed, ev, clouds, noise, opt = {}) {
  const P = { ...VAPOR, ...opt };
  const vars = await load(new URL('./breath.bin', import.meta.url));
  const dev = r.device;
  const H = Math.max(...vars.map((v) => v.n[1])),
    D = Math.max(...vars.map((v) => v.n[2] * (v.frames - 1)));
  let W = 0;
  for (const v of vars) {
    v.base = W;
    v.stride = v.n[2];
    W += v.n[0] + 1;
  }
  const tex = dev.createTexture({
    size: [W, H, D],
    format: 'rg8unorm',
    dimension: '3d',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'fxVapor',
  });
  for (const v of vars) {
    const [nx, ny, nz] = v.n,
      n = nx * ny * nz,
      out = new Uint8Array(n * 2 * (v.frames - 1));
    for (let i = 0; i < n * (v.frames - 1); i++) {
      out[i * 2] = v.data[i];
      out[i * 2 + 1] = v.data[i + n];
    }
    dev.queue.writeTexture({ texture: tex, origin: [v.base, 0, 0] }, out, { bytesPerRow: nx * 2, rowsPerImage: ny }, [
      nx,
      ny,
      nz * (v.frames - 1),
    ]);
    v.data = null;
  }
  const byName = (n) => vars.find((v) => v.name === n) || vars[0];
  const R = rng(seed * 31 + 5),
    tImp = ev?.impacts?.[0]?.t ?? 1e9;
  const shakes = track.shakeSpan ? [track.shakeSpan] : ev?.shakes || [];
  const list = events
    .map((e, i) => {
      const flip = R() < 0.5 ? -1 : 1,
        jit = R.range(0.94, 1.06);
      const tm = e.t + 0.2,
        o = track.at('nose', tm);
      let f = track.at('headFwd', tm),
        hx = f[0],
        hz = f[2];
      if (Math.hypot(hx, hz) < 0.3) {
        const a = track.at('root', tm),
          b = track.at('head', tm);
        hx = b[0] - a[0];
        hz = b[2] - a[2];
      }
      const hl = Math.hypot(hx, hz) || 1,
        a = track.at('root', e.t),
        b = track.at('root', e.t + 0.9);
      const sp = Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.9;
      const byMouth = (e.mouth ?? 0) > 0.5;
      const org = (byMouth ? track.at('mouth', tm) : o).slice();
      org[1] -= 0.004;
      const skip =
        shakes.some((s) => e.t > s[0] - 0.6 && e.t < s[1] - 0.05) || org[1] < terrain.height(org[0], org[2]) + 0.02;
      const speedGain = smoothstep(0.15, 0.5, sp) * 0.7 + smoothstep(0.6, 1.4, sp) * 0.3;
      return {
        e,
        org,
        key: byMouth ? 'mouth' : 'nose',
        x: [hx / hl, 0, hz / hl],
        flip,
        jit,
        skip,
        hot: (e.ex ?? 0) > 0.4 || (e.t > tImp && e.t < tImp + 7),
        moving: speedGain,
        gain: clamp(Math.sqrt((e.strength || 0.8) / 0.8), 0.75, 1.2) * clamp(0.6 + (0.5 * e.duration) / 0.6, 0.6, 1.05),
        gy: terrain.height(org[0], org[2]),
        k: i,
        dv: [0.618, 0.754, 0.57, 0.83, 0.67].map((g, j) => ((i + 1) * g + 0.21 * j) % 1),
      };
    })
    .filter((q) => !q.skip);
  const ubo = dev.createBuffer({ size: MAX * F * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const ents = [
    { binding: 0, visibility: V, buffer: { type: 'uniform' } },
    { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '3d' } },
    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '3d' } },
  ];
  const lay = dev.createBindGroupLayout({ entries: ents }),
    pl = r.pipelineLayout([lay]);
  const mod = shader(dev, r.commonWGSL + WGSL, 'fxVapor');
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    blend = { color: over, alpha: over };
  const vertex = { module: mod, entryPoint: 'vs' };
  const shared = clouds.offscreen;
  const pipe = shared
    ? dev.createRenderPipeline({
        label: 'fxVaporOff',
        layout: pl,
        vertex,
        fragment: {
          module: mod,
          entryPoint: 'fsOff',
          targets: [{ format: 'rgba16float', blend }, { format: 'rgba16float', blend }, { format: 'rg16float' }],
        },
      })
    : dev.createRenderPipeline({
        label: 'fxVapor',
        layout: pl,
        vertex,
        fragment: {
          module: mod,
          entryPoint: 'fs',
          targets: [
            { format: HDR_FORMAT, blend },
            { format: VEL_FORMAT, writeMask: 0 },
          ],
        },
        depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
      });
  const res = [
    { binding: 0, resource: { buffer: ubo } },
    { binding: 1, resource: tex.createView() },
    { binding: 3, resource: noise.viewA },
  ];
  let bg = null,
    dv = null,
    n = 0;
  const U = new Float32Array(MAX * F);
  const draw = (pass) => {
    if (dv !== r.views.depth) {
      dv = r.views.depth;
      bg = dev.createBindGroup({ layout: lay, entries: [...res, { binding: 2, resource: dv }] });
    }
    pass.setPipeline(pipe);
    pass.setBindGroup(1, r.emptyBG);
    pass.setBindGroup(2, bg);
    pass.draw(6, n);
  };
  const self = {
    params: P,
    list,
    centres: [],
    get count() {
      return shared ? n : 0;
    },
    update(t, wind) {
      n = 0;
      self.centres.length = 0;
      if (!P.on) return;
      for (const q of list) {
        if (n >= MAX) break;
        const kv = P.vary,
          [d0v, d1v, d2v, d3v, d4v] = q.dv;
        const v = byName(kv > 0 && d4v > 0.72 ? (q.hot ? 'drift' : 'curl') : q.hot ? P.hot : P.calm),
          age = t - q.e.t;
        const rate =
            clamp((v.emit || 0.7) / Math.max(0.3, q.e.duration), 0.85, 1.35) * P.rate * (1 + kv * (d1v - 0.5) * 0.5),
          fr = age * rate * v.hz;
        if (fr <= 0 || fr >= v.frames - 1) continue;
        const fi = Math.floor(fr),
          s = P.size * q.jit * (q.hot ? 1.08 : 1) * (1 + kv * (d2v - 0.4) * 0.6);
        let X = q.x,
          Yv = [0, 1, 0];
        if (kv > 0) {
          const ya = kv * (d3v - 0.5) * 0.7,
            pa = kv * (((d1v + d3v) % 1) - 0.55) * 0.7,
            hx = X[0] * Math.cos(ya) - X[2] * Math.sin(ya),
            hz = X[0] * Math.sin(ya) + X[2] * Math.cos(ya);
          X = [hx * Math.cos(pa), Math.sin(pa), hz * Math.cos(pa)];
          Yv = [-hx * Math.sin(pa), Math.cos(pa), -hz * Math.sin(pa)];
        }
        const Z = [-q.x[2] * q.flip, 0, q.x[0] * q.flip];
        if (kv > 0) {
          const l = Math.hypot(X[0], X[2]);
          Z[0] = (-X[2] / l) * q.flip;
          Z[2] = (X[0] / l) * q.flip;
        }
        const L = (w) => [
          (w[0] * X[0] + w[1] * X[1] + w[2] * X[2]) / s,
          (w[0] * Yv[0] + w[1] * Yv[1] + w[2] * Yv[2]) / s,
          (w[0] * Z[0] + w[2] * Z[2]) / s,
        ];
        const now = track.at(q.key, t),
          held = track.at(q.key, Math.min(t, q.e.t + (P.hold * q.e.duration) / rate));
        const lim = (d) => 0.1 * Math.tanh(d / 0.1),
          d0 = (k) => (k === 1 ? -0.004 : 0);
        const O = [0, 1, 2].map((k) => q.org[k] + P.carry * lim(held[k] + d0(k) - q.org[k]));
        const off = [0, 1, 2].map(
          (k) => lim(now[k] + d0(k) - O[k]) * (1 - smoothstep(v.emit * 0.8, v.emit * 1.5, age * rate)),
        );
        const wa = P.wind * (1 + kv * (d3v - 0.3) * 1.5) * Math.max(0, age - 0.25 * (1 - Math.exp(-age / 0.25)));
        let clear = 1;
        for (const sp of shakes) if (t < sp[1] && q.e.t < sp[0]) clear *= 1 - smoothstep(sp[0] - 0.3, sp[0], t);
        if (clear <= 0) continue;
        const reach = 0.03 + v.hi[0] * 0.6 * (1 - Math.exp(-age * 3));
        const life = (age * rate) / ((v.frames - 1) / v.hz);
        clear *= (1 - smoothstep(P.fade0 - 0.15 * q.moving, P.fade1 - 0.2 * q.moving, life)) * (1 - P.walk * q.moving);
        if (clear <= 0.01) continue;
        const gv = 1 + kv * ((0.35 + 1.0 * d0v) * (q.hot ? 1 : 0.6) - 1);
        const g = ((gv * P.gain * q.gain * clear) / s) * (P.early + (1 - P.early) * smoothstep(0.15, 0.6, age));
        U.set(
          [
            ...O,
            g,
            X[0] / s,
            X[1] / s,
            X[2] / s,
            fi,
            Yv[0] / s,
            Yv[1] / s,
            Yv[2] / s,
            fr - fi,
            Z[0] / s,
            0,
            Z[2] / s,
            v.scale,
            ...v.lo,
            v.stride + clamp(P.strands, 0, 1) * 0.8,
            ...v.hi,
            v.base,
            ...v.n,
            P.light,
            ...L(off),
            reach,
            ...L([wind[0] * wa, 0, wind[2] * wa]),
            P.erode,
            X[0] * 0.1 + wind[0] * P.wind,
            0.04,
            X[2] * 0.1 + wind[2] * P.wind,
            q.gy,
            Math.max(0, P.rise + kv * (d4v - 0.3) * 0.05) * (1 - Math.exp(-age * 1.6)),
            P.soft,
            P.cap,
            P.knee,
          ],
          n * F,
        );
        self.centres.push({ lo: q.org.map((c) => c - 0.45), hi: q.org.map((c) => c + 0.45) });
        n++;
      }
      if (n) dev.queue.writeBuffer(ubo, 0, U, 0, n * F);
    },
    drawOff: draw,
    draw(pass) {
      if (n && !shared) draw(pass);
    },
  };
  clouds.extra = self;
  return self;
}
