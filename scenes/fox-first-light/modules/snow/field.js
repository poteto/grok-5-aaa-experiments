import { shader } from '../../engine/gpu.js';

const UNPACK = /* wgsl */ `
fn unp(w: u32) -> vec3f { return vec3f(f32(bitcast<i32>(w << 16u) >> 16u) / 20000.0, f32((w >> 16u) & 255u) / 255.0, f32(w >> 24u) / 255.0); }
@group(0) @binding(0) var<storage, read> snaps: array<u32>;
@group(0) @binding(1) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn resolve(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let J = jobs[wg.x >> 4u]; let s = wg.x & 15u;
  let o = vec2u(s & 3u, s >> 2u) * 8u + l.xy; let i = o.y * 32u + o.x;
  let v = mix(unp(snaps[J.y * 1024u + i]), unp(snaps[J.z * 1024u + i]), bitcast<f32>(J.w));
  let p = vec2u(J.x & 0xffffu, J.x >> 16u) * 32u + o;
  let d = clamp(max(max(v.y * 1.5, v.z * 2.0), abs(v.x) * 120.0), 0.0, 1.0);
  textureStore(dst, p, vec4f(v, d));
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let c = g.xy * 2u;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, c, 0) + textureLoad(src, c + vec2u(1, 0), 0) + textureLoad(src, c + vec2u(0, 1), 0) + textureLoad(src, c + vec2u(1, 1), 0)));
}`;

const FILT = /* wgsl */ `
fn smax(a: f32, b: f32) -> f32 { let k = 0.008; let q = saturate(0.5 + (a - b) / k * 0.5); return mix(b, a, q) + q * (1.0 - q) * k * 0.5; }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(3) var rub: texture_2d<f32>;
@group(0) @binding(4) var rs: sampler;
// GG[2] plunge centre, radius, softness inside; GG[3].x softness outside
@group(0) @binding(5) var<uniform> GG: array<vec4f, 4>;
@compute @workgroup_size(8, 8) fn filt(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let G = GG[0];
  let J = jobs[wg.x >> 4u].x; let s = wg.x & 15u;
  let c = vec2i(vec2u(J & 0xffffu, J >> 16u) * 32u + vec2u(s & 3u, s >> 2u) * 8u + l.xy);
  let mx = vec2i(textureDimensions(src)) - 1;
  let m = textureLoad(src, c, 0);
  var acc = vec4f(0.0); var ws = 0.0; var hi = -9.0; var hi2 = -9.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let v = textureLoad(src, clamp(c + vec2i(i, j), vec2i(0), mx), 0);
    let w = f32((2 - abs(i)) * (2 - abs(j)));
    acc += v * w; ws += w;
    if (i != 0 || j != 0) { if (v.r > hi) { hi2 = hi; hi = v.r; } else if (v.r > hi2) { hi2 = v.r; } }
  } }
  acc /= ws;
  var h = mix(min(m.r, hi2 + 0.004), acc.r, 0.8);
  let wp = G.xy + vec2f(c) * G.z;
  // Slumping envelope: where a wall is steeper than loose snow holds, its lip crumbles back and
  // the foot fills with debris. The allowed slope varies over the surface so edges stay ragged.
  let wq = wp / 3.1;
  let sn = textureSampleLevel(rub, rs, vec2f(wq.y, wq.x) + 0.61, 5.0).w;
  let deepS = clamp(-h / 0.2, 0.0, 1.0);
  let slope = GG[1].x * clamp(1.0 + sn * 3.0, 0.6, 1.5) * (1.0 - 0.15 * deepS);
  var lo = -9.0; var hiE = 9.0; var mean = 0.0; var mw = 0.0; var distW = 0.0;
  // Spiral taps with a per-texel phase would add noise; a dense fixed spiral keeps the envelope round.
  for (var q = 0; q < 48; q++) {
    let R = 1.6 + 12.5 * pow((f32(q) + 0.5) / 48.0, 0.85);
    let an = f32(q) * 2.39996;
    let v = textureLoad(src, clamp(c + vec2i(round(vec2f(cos(an), sin(an)) * R)), vec2i(0), mx), 0);
    // smooth extrema hide the imprint of single taps
    let d = R * G.z * slope;
    lo = smax(lo, v.r - d); hiE = -smax(-hiE, -(v.r + d));
    let w = exp(-R * R / 30.0); mean += v.r * w; mw += w;
    distW = max(distW, v.a);
  }
  mean /= mw;
  if (distW > 0.0) {
    let fillK = max(lo - h, 0.0); let cutK = max(h - hiE, 0.0);
    // near the lip crumble more, at the foot fill; blend toward the local mean on steep ground
    let steep = smoothstep(0.004, 0.03, abs(mean - h));
    let inz = 1.0 - smoothstep(GG[2].z * 0.7, max(GG[2].z, 0.01), distance(wp, GG[2].xy));
    h = mix(h, mean, min(0.8, GG[1].y + 0.3 * GG[2].w * inz) * steep) + (fillK - cutK * 0.8) * GG[1].z * 0.5;
  }
    // sub-solver crumb relief, stronger in deep broken snow and loose cover
  let k1 = smoothstep(0.002, 0.03, abs(h)) + acc.b;
  let deep = smoothstep(0.04, 0.18, -h);
  let r1 = textureSampleLevel(rub, rs, wp / (G.w * 2.0), 2.0).w;
  let r2 = textureSampleLevel(rub, rs, vec2f(wp.y, -wp.x) / (G.w * 5.0) + 0.37, 2.0).w;
  let zone = 1.0 - smoothstep(GG[2].z * 0.7, max(GG[2].z, 0.01), distance(wp, GG[2].xy));
  let calmZ = 1.0 - 0.85 * mix(GG[3].x, GG[2].w, zone);
  h += calmZ * (r1 * 0.012 + r2 * 0.035 * (0.2 + deep)) * clamp(k1, 0.0, 1.2) * (1.0 - 0.5 * acc.g * (1.0 - acc.b)) * GG[1].w;
  let dmask = max(max(m.a * 0.8, acc.a), clamp(abs(h) * 120.0, 0.0, 1.0));
  textureStore(dst, c, vec4f(h, acc.g, acc.b, dmask));
}`;
const LIGHT = /* wgsl */ `
@group(0) @binding(0) var A: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var B: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var C: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> U: array<vec4f, 2>;   // sun dir, cell ; rect origin
fn Hc(c: vec2i) -> f32 { return textureLoad(A, clamp(c, vec2i(0), vec2i(textureDimensions(A)) - 1), 0).r; }
fn Hl(p: vec2f, lod: f32) -> f32 { return textureSampleLevel(A, smp, p / vec2f(textureDimensions(A)), lod).r; }
@compute @workgroup_size(8, 8) fn light(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy) + vec2i(U[1].xy);
  let dim = vec2i(textureDimensions(A));
  if (any(c >= dim)) { return; }
  let cs = U[0].w; let L = U[0].xyz;
  let a = textureLoad(A, c, 0); let p = vec2f(c) + 0.5; let h = a.r;
  let gx = (Hc(c + vec2i(1, -1)) + 2.0 * Hc(c + vec2i(1, 0)) + Hc(c + vec2i(1, 1)) - Hc(c + vec2i(-1, -1)) - 2.0 * Hc(c + vec2i(-1, 0)) - Hc(c + vec2i(-1, 1))) / (8.0 * cs);
  let gz = (Hc(c + vec2i(-1, 1)) + 2.0 * Hc(c + vec2i(0, 1)) + Hc(c + vec2i(1, 1)) - Hc(c + vec2i(-1, -1)) - 2.0 * Hc(c + vec2i(0, -1)) - Hc(c + vec2i(1, -1))) / (8.0 * cs);
  let n = normalize(vec3f(-gx, 1.0, -gz));
  // march toward the sun: visibility and the length of snow crossed
  let hl = length(L.xz); let dir = L.xz / hl; let rise = L.y / hl + U[1].z;
  var vis = 1.0; var path = 0.0; var d = 1.5; var prev = 0.75;
  let h0 = h + 0.0025;
  for (var i = 0; i < 28; i++) {
    let lod = clamp(log2(d / 6.0), 0.0, 4.0);
    let m = d * cs;
    let dz = Hl(p + dir * d, lod) - (h0 + m * rise);
    vis = min(vis, clamp(0.5 - dz / (0.003 + m * 0.06), 0.0, 1.0));
    path += clamp(dz / 0.006, 0.0, 1.0) * (d - prev) * cs * (1.0 / hl) ;
    prev = d; d *= 1.16;
    if (path > 0.25 || d * cs > 0.5) { if (path > 0.25) { vis = 0.0; path = max(path, 0.25); } break; }
  }
  // sky visibility from horizons in 8 directions, plus the radius of the rim
  var ao = 0.0; var asp = 0.0; var hc = Hl(p, 1.0);
  for (var k = 0; k < 10; k++) {
    let an = f32(k) * 0.6283 + 0.2; let o = vec2f(cos(an), sin(an));
    var mx = 0.0; var r = 2.5;
    for (var j = 0; j < 6; j++) {
      mx = max(mx, (Hl(p + o * r, 0.5 + f32(j) * 0.75) - hc) / (r * cs));
      r *= 1.8;
    }
    ao += 1.0 / (1.0 + mx * mx); asp += min(mx, 4.0);
  }
  ao /= 10.0; asp /= 10.0;
  textureStore(B, c, vec4f(gx, gz, vis, ao));
  let irr = max(dot(n, L), 0.0) * vis;
  textureStore(C, c, vec4f(irr, min(path, 0.5), asp, (Hl(p, 3.0) - h)));
}`;

export function createField(...a) {
  const out = createField0(...a),
    K = out.perfK;
  delete out.perfK;
  return globalThis.__perfField ? incrementalField(a[0], out, K) : out;
}
function createField0(device, cache, sun, rub, rubScale = 0.5, slump = [1.7, 0.35, 0.3, 1.0], zones = []) {
  const { nx, nz } = cache,
    M = 6;
  const mk = (label) =>
    device.createTexture({
      size: [nx, nz],
      format: 'rgba16float',
      mipLevelCount: M,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label,
    });
  const RAW = device.createTexture({
    size: [nx, nz],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const A = mk('snowA'),
    B = mk('snowB'),
    C = mk('snowC');
  const pipe = (code, e) =>
    device.createComputePipeline({
      layout: 'auto',
      compute: { module: shader(device, code, 'field_' + e), entryPoint: e },
    });
  const pR = pipe(UNPACK, 'resolve'),
    lz = (c, e) => (globalThis.__perfField ? { lazy: () => pipe(c, e) } : pipe(c, e));
  let pM = lz(MIP, 'mip'),
    pL = lz(LIGHT, 'light'),
    pF = lz(FILT, 'filt');
  const NT = cache.tnx * cache.tnz;
  const snaps = device.createBuffer({
    size: cache.data.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(snaps, 0, cache.data);
  const jobs = device.createBuffer({ size: NT * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const jd = new Uint32Array(NT * 4),
    jf = new Float32Array(jd.buffer);
  const view = (t, m = 0, n) => t.createView({ baseMipLevel: m, mipLevelCount: n ?? M - m });
  const bg = (p, res) =>
    p.lazy
      ? { p, res }
      : device.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        });
  const bgR = bg(pR, [snaps, jobs, RAW.createView()]);
  const gb = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(gb, 0, new Float32Array([cache.x0, cache.z0, cache.cell, rubScale, ...slump, ...zones]));
  const fjobs = device.createBuffer({ size: NT * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    fd = new Uint32Array(NT * 4),
    fmark = new Int32Array(NT).fill(-1);
  let stampN = 0;
  let bgF = bg(pF, [
    RAW.createView(),
    view(A, 0, 1),
    fjobs,
    rub.createView(),
    device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    }),
    gb,
  ]);
  const mips = (t) => Array.from({ length: M - 1 }, (_, m) => bg(pM, [view(t, m, 1), view(t, m + 1, 1)]));
  const mA = mips(A),
    mB = mips(B),
    mC = mips(C);
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const ubs = [0, 1, 2, 3].map(() =>
    device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
  );
  const bgL = ubs.map((u) => bg(pL, [view(A), smp, view(B, 0, 1), view(C, 0, 1), u]));
  const state = new Float64Array(NT).fill(-1);
  const used = [];
  for (let i = 0; i < NT; i++) if (cache.tileOff[i + 1] > cache.tileOff[i]) used.push(i);
  let first = true;
  const doMips = (pass, list) => {
    pass.setPipeline(pM);
    list.forEach((b, m) => {
      pass.setBindGroup(0, b);
      pass.dispatchWorkgroups(Math.ceil((nx >> (m + 1)) / 8), Math.ceil((nz >> (m + 1)) / 8));
    });
  };
  const out = {
    A,
    B,
    C,
    bytes: cache.data.byteLength + nx * nz * 8 * 5,
    rise: 0.03,
    last: 0,
    perfK: {
      cache,
      sun,
      A,
      B,
      C,
      view,
      smp,
      pR,
      bgR,
      jobs,
      jd,
      jf,
      state,
      used,
      FILT,
      LIGHT,
      fbind: (fb) => [
        RAW.createView(),
        view(A, 0, 1),
        fb,
        rub.createView(),
        device.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
          addressModeU: 'repeat',
          addressModeV: 'repeat',
        }),
        gb,
      ],
      wake() {
        if (!pM.lazy) return;
        const m = new Map([pM, pL, pF].map((p) => [p, p.lazy()]));
        const fix = (g) => bg(m.get(g.p), g.res);
        [pM, pL, pF] = [pM, pL, pF].map((p) => m.get(p));
        bgF = fix(bgF);
        for (const L of [mA, mB, mC, bgL])
          L.forEach((g, i) => {
            L[i] = fix(g);
          });
      },
    },
    update(enc, t) {
      let n = 0,
        nf = 0,
        x0 = 1e9,
        x1 = -1,
        z0 = 1e9,
        z1 = -1;
      const cols = new Uint8Array(cache.tnx),
        zr = [];
      for (const ti of used) {
        const [a, b, f] = cache.seek(ti, t);
        const key = a === b ? a : a * 1e6 + b + Math.round(f * 512) / 1024 + 1e12;
        if (state[ti] === key) continue;
        state[ti] = key;
        const tx = ti % cache.tnx,
          tz = (ti / cache.tnx) | 0;
        jd[n * 4] = tx | (tz << 16);
        jd[n * 4 + 1] = a;
        jd[n * 4 + 2] = b;
        jf[n * 4 + 3] = f;
        n++;
        zr.push([tx, tz]);
        for (let q = -1; q <= 1; q++)
          for (let w = -1; w <= 1; w++) {
            const X = tx + w,
              Z = tz + q;
            if (X < 0 || Z < 0 || X >= cache.tnx || Z >= cache.tnz) continue;
            const t2 = Z * cache.tnx + X;
            if (fmark[t2] !== stampN) {
              fmark[t2] = stampN;
              fd[nf++ * 4] = X | (Z << 16);
            }
          }
      }
      stampN++;
      out.last = n;
      if (!n && !first) return;
      if (n) {
        device.queue.writeBuffer(jobs, 0, jd, 0, n * 4);
        device.queue.writeBuffer(fjobs, 0, fd, 0, nf * 4);
      }
      const pass = enc.beginComputePass();
      if (n) {
        pass.setPipeline(pR);
        pass.setBindGroup(0, bgR);
        pass.dispatchWorkgroups(n * 16);
        pass.setPipeline(pF);
        pass.setBindGroup(0, bgF);
        pass.dispatchWorkgroups(nf * 16);
      }
      doMips(pass, mA);
      let rects = [];
      if (first) rects = [[0, 0, cache.tnx, cache.tnz]];
      else {
        zr.sort((p, q) => p[0] - q[0]);
        const pad = 3;
        for (const [tx, tz] of zr) {
          const r = [
            Math.max(0, tx - pad),
            Math.max(0, tz - pad),
            Math.min(cache.tnx, tx + pad + 1),
            Math.min(cache.tnz, tz + pad + 1),
          ];
          const l = rects[rects.length - 1];
          if (l && (r[0] <= l[2] - pad || rects.length >= 4)) {
            l[1] = Math.min(l[1], r[1]);
            l[2] = Math.max(l[2], r[2]);
            l[3] = Math.max(l[3], r[3]);
          } else rects.push(r);
        }
      }
      first = false;
      pass.setPipeline(pL);
      rects.forEach((r, i) => {
        device.queue.writeBuffer(
          ubs[i],
          0,
          new Float32Array([sun[0], sun[1], sun[2], cache.cell, r[0] * 32, r[1] * 32, out.rise, 0]),
        );
        pass.setBindGroup(0, bgL[i]);
        pass.dispatchWorkgroups((r[2] - r[0]) * 4, (r[3] - r[1]) * 4);
      });
      doMips(pass, mB);
      doMips(pass, mC);
      pass.end();
    },
  };
  return out;
}

import { incrementalField } from '../../ext/perf/field.js';
