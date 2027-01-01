import { GRID, LOOP } from './spectrum.js';

const COMMON = /* wgsl */ `
const N = ${GRID}u; const HALF = ${GRID / 2}u;
var<workgroup> sh: array<vec4f, ${GRID * 2}>;
fn rot(a: vec2f, w: vec2f) -> vec2f { return vec2f(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x); }
fn rot2(a: vec4f, w: vec2f) -> vec4f { return vec4f(rot(a.xy, w), rot(a.zw, w)); }
fn butterflies(j: u32) -> u32 {
  var src = 0u;
  for (var span = 1u; span < N; span = span << 1u) {
    let k = j & (span - 1u);
    let ang = 3.14159265359 * f32(k) / f32(span);
    let w = vec2f(cos(ang), sin(ang));
    let a = sh[src + j]; let b = rot2(sh[src + j + HALF], w);
    let o = (j - k) * 2u + k; let dst = N - src;
    sh[dst + o] = a + b; sh[dst + o + span] = a - b;
    src = dst; workgroupBarrier();
  }
  return src;
}`;
const ROWS =
  COMMON +
  /* wgsl */ `
struct Mode { h: vec4f, k: vec4f };
struct Cfg { clock: vec4f, band: array<vec4f, 4> };
@group(0) @binding(0) var<storage, read> modes: array<Mode>;
@group(0) @binding(1) var<storage, read_write> mid: array<vec4f>;
@group(0) @binding(2) var<uniform> cfg: Cfg;
fn iMul(a: vec2f) -> vec2f { return vec2f(-a.y, a.x); }
fn pack(a: vec2f, b: vec2f) -> vec2f { return a + iMul(b); }
fn evolve(idx: u32, band: u32, part: u32) -> vec4f {
  let m = modes[band * N * N + idx]; let k = m.k.xy; let kl = length(k);
  if (m.k.z == 0.0 || kl == 0.0) { return vec4f(0.0); }
  let turns = fract(m.k.z * cfg.clock.x);
  let e = vec2f(cos(turns * 6.28318530718), -sin(turns * 6.28318530718));
  let h = rot(m.h.xy, e) + rot(m.h.zw, vec2f(e.x, -e.y));
  let dir = k / kl; let B = cfg.band[band]; let ih = iMul(h);
  let dx = ih * (B.x * dir.x) + h * B.y; let dz = ih * (B.x * dir.y) + h * B.z;
  if (part == 0u) { return vec4f(pack(dx, dz), pack(h, iMul(dx) * k.y)); }
  return vec4f(pack(ih * k.x, ih * k.y), pack(iMul(dx) * k.x, iMul(dz) * k.y));
}
@compute @workgroup_size(${GRID / 2}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let row = g.x; let band = g.y / 2u; let part = g.y % 2u;
  sh[l.x] = evolve(row * N + l.x, band, part); sh[l.x + HALF] = evolve(row * N + l.x + HALF, band, part);
  workgroupBarrier();
  let r = butterflies(l.x); let base = g.y * N * N;
  mid[base + l.x * N + row] = sh[r + l.x]; mid[base + (l.x + HALF) * N + row] = sh[r + l.x + HALF];
}`;
const COLS =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<storage, read> mid: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> waves: array<vec4f>;
@compute @workgroup_size(${GRID / 2}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let base = g.y * N * N; let col = g.x;
  sh[l.x] = mid[base + col * N + l.x]; sh[l.x + HALF] = mid[base + col * N + l.x + HALF];
  workgroupBarrier();
  let r = butterflies(l.x);
  waves[base + l.x * N + col] = sh[r + l.x]; waves[base + (l.x + HALF) * N + col] = sh[r + l.x + HALF];
}`;

const PACK = /* wgsl */ `
const N = ${GRID}i;
struct Cfg { clock: vec4f, band: array<vec4f, 4>, turn: array<vec4f, 4>, shape: array<vec4f, 4> };
@group(0) @binding(0) var<storage, read> waves: array<vec4f>;
@group(0) @binding(1) var oWave: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var<uniform> cfg: Cfg;
@group(0) @binding(3) var oFine: texture_storage_2d<rgba16float, write>;
fn rot(a: vec2f, w: vec2f) -> vec2f { return vec2f(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x); }
fn at(base: i32, c: vec2i) -> vec4f { let w = c & vec2i(N - 1); return waves[base + w.y * N + w.x]; }
fn bil(base: i32, q: vec2f) -> vec4f {
  let fl = floor(q); let f = q - fl; let c = vec2i(fl) + vec2i(N * 4);
  return mix(mix(at(base, c), at(base, c + vec2i(1, 0)), f.x), mix(at(base, c + vec2i(0, 1)), at(base, c + vec2i(1, 1)), f.x), f.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let base = i32(g.z) * 2 * N * N; let S = cfg.shape[g.z];
  let x = vec2f(g.xy);
  var q = x;
  if (S.w > 0.0) { for (var i = 0; i < 3; i++) { q = x - bil(base, q).xy * S.z; } }
  let A = bil(base, q); let B = bil(base + N * N, q);
  let jxx = 1.0 + B.z; let jzz = 1.0 + B.w; let jxz = A.w;
  let J = jxx * jzz - jxz * jxz;
  var s = vec2f(jzz * B.x - jxz * B.y, jxx * B.y - jxz * B.x) / max(J, 0.3);
  let lim = length(B.xy) * 3.5 + 0.03; let sl = length(s); if (sl > lim) { s *= lim / sl; }
  var h = A.z + cfg.band[g.z].w;
  let a = S.y;
  if (a > 0.0) {
    let z = h * S.x; let th = tanh(z / 2.8); let zc = 2.8 * th;
    let nrm = 1.06 / sqrt(1.0 + 1.6 * a * a);
    h = (zc + a * (zc * zc - 0.95)) * nrm / S.x;
    s *= max(1.0 + 2.0 * a * zc, 0.3) * (1.0 - th * th) * nrm;
  }
  s = rot(s, cfg.turn[g.z].xy);
  let o = vec4f(h, s, dot(s, s));
  if (g.z < 2u) { textureStore(oWave, g.xy, g.z, o); } else { textureStore(oFine, g.xy, o); }
}`;

const COMP = /* wgsl */ `
struct Cfg {
  clock: vec4f, band: array<vec4f, 4>, turn: array<vec4f, 4>, shape: array<vec4f, 4>, comp: vec4f, comp2: vec4f
};
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<uniform> cfg: Cfg;
@group(0) @binding(4) var nzT: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(dst).x);
  let uv = (vec2f(g.xy) + 0.5) / n;
  let A = textureSampleLevel(src, smp, uv, 0, 0.0);
  let C = cfg.comp; let D = cfg.comp2;
  let q = textureSampleLevel(nzT, smp, uv - D.zw, 2.0) - 0.5;
  let q2 = textureSampleLevel(nzT, smp, uv * 2.0 - D.zw * 2.0 + 0.41, 3.0) - 0.5;
  let w = smoothstep(-0.08, 0.08, q.g);
  let ub = uv * C.x;
  let b0 = textureSampleLevel(src, smp, ub, 1, 0.0).xyz;
  let b1 = textureSampleLevel(src, smp, ub + vec2f(0.43, 0.71), 1, 0.0).xyz;
  let B = mix(b0, b1, w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
  let m = clamp(1.0 + C.y * (A.x * C.w - 6.0 * dot(A.yz, D.xy)) + C.z * q2.r * 5.0, 0.35, 1.8);
  let e0 = clamp(1.0 + C.z * q.r * 4.0, 0.5, 1.5);
  let v = A.xyz * e0 + B * m;
  textureStore(dst, g.xy, vec4f(v, dot(v.yz, v.yz)));
}`;
export const DOWN = /* wgsl */ `
@group(0) @binding(0) var a0: texture_2d<f32>;
@group(0) @binding(1) var a1: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(a1); if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy) * 2;
  textureStore(a1, g.xy, 0.25 * (textureLoad(a0, p, 0) + textureLoad(a0, p + vec2i(1, 0), 0) + textureLoad(a0, p + vec2i(0, 1), 0) + textureLoad(a0, p + vec2i(1, 1), 0)));
}`;

export function cpipe(device, code, label) {
  const module = device.createShaderModule({ code, label });
  module.getCompilationInfo().then((i) => {
    for (const m of i.messages) if (m.type === 'error') console.error(`${label}:${m.lineNum} ${m.message}`);
  });
  const pipe = device.createComputePipeline({ label, layout: 'auto', compute: { module, entryPoint: 'main' } });
  return {
    pipe,
    group: (res) =>
      device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      }),
  };
}

export const DOWN4 = /* wgsl */ `
@group(0) @binding(0) var a0: texture_2d<f32>;
@group(0) @binding(1) var a1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var a2: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var a3: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var a4: texture_storage_2d<rgba16float, write>;
var<workgroup> sm: array<vec4f, 64>;
fn h16(v: vec4f) -> vec4f { return bitcast<vec4f>(bitcast<vec4u>(v) & vec4u(0xffffe000u)); }
fn quad(i: u32, s: u32) -> vec4f { return 0.25 * (sm[i] + sm[i + s] + sm[i + 8u * s] + sm[i + 9u * s]); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let p = vec2i(g.xy) * 2; let i = l.y * 8u + l.x;
  let v = 0.25 * (textureLoad(a0, p, 0) + textureLoad(a0, p + vec2i(1, 0), 0) + textureLoad(a0, p + vec2i(0, 1), 0) + textureLoad(a0, p + vec2i(1, 1), 0));
  textureStore(a1, g.xy, v); sm[i] = h16(v);
  workgroupBarrier();
  let e2 = ((l.x | l.y) & 1u) == 0u; var w = vec4f(0.0);
  if (e2) { w = quad(i, 1u); textureStore(a2, g.xy >> vec2u(1u), w); }
  workgroupBarrier(); if (e2) { sm[i] = h16(w); } workgroupBarrier();
  let e4 = ((l.x | l.y) & 3u) == 0u;
  if (e4) { w = quad(i, 2u); textureStore(a3, g.xy >> vec2u(2u), w); }
  workgroupBarrier(); if (e4) { sm[i] = h16(w); } workgroupBarrier();
  if (i == 0u) { textureStore(a4, g.xy >> vec2u(3u), quad(0u, 4u)); }
}`;

export function mipChain(device) {
  const D = cpipe(device, DOWN, 'w.down'),
    D4 = cpipe(device, DOWN4, 'w.down4');
  return (t, m, w) => {
    const v = (i) => t.createView({ baseMipLevel: i, mipLevelCount: 1 }),
      o = [];
    for (let i = 1; i < m;) {
      if (i + 3 < m && w >> i >= 8) {
        o.push([D4.pipe, D4.group([v(i - 1), v(i), v(i + 1), v(i + 2), v(i + 3)]), (w >> i) / 8]);
        i += 4;
      } else {
        o.push([D.pipe, D.group([v(i - 1), v(i)]), Math.ceil((w >> i) / 8)]);
        i++;
      }
    }
    return o;
  };
}
export function runMips(p, list) {
  let cur = null;
  for (const [pipe, g, s] of list) {
    if (pipe !== cur) {
      p.setPipeline(pipe);
      cur = pipe;
    }
    p.setBindGroup(0, g);
    p.dispatchWorkgroups(s, s);
  }
}

export function createWaves(device, spec, windAng, noiseView, CN = 1024) {
  const n = GRID,
    nb = 3;
  const buf = (size, usage = 128 | 8 | 4) => device.createBuffer({ size, usage });
  const modes = buf(spec.data.byteLength);
  device.queue.writeBuffer(modes, 0, spec.data);
  const bytes = n * n * 16 * nb * 2,
    mid = buf(bytes),
    wav = buf(bytes),
    cfgB = buf(240, 64 | 8);
  const raw = device.createTexture({ size: [n, n, 2], format: 'rgba16float', usage: 4 | 8 });
  const cm = Math.log2(CN) + 1;
  const comp = device.createTexture({ size: [CN, CN], format: 'rgba16float', mipLevelCount: cm, usage: 4 | 8 | 1 });
  const fine = device.createTexture({ size: [n, n], format: 'rgba16float', mipLevelCount: 9, usage: 4 | 8 | 1 });
  const view = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const smp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const R = cpipe(device, ROWS, 'w.rows'),
    C = cpipe(device, COLS, 'w.cols'),
    P = cpipe(device, PACK, 'w.pack'),
    M = cpipe(device, COMP, 'w.comp'),
    D = cpipe(device, DOWN, 'w.down');
  const gR = R.group([modes, mid, cfgB]),
    gC = C.group([mid, wav]);
  const gP = P.group([wav, raw.createView({ dimension: '2d-array' }), cfgB, view(fine, 0)]);
  const gM = M.group([raw.createView({ dimension: '2d-array' }), smp, view(comp, 0), cfgB, noiseView]);
  const chain = (t, m, w) => {
    const o = [];
    for (let i = 1; i < m; i++) o.push([D.group([view(t, i - 1), view(t, i)]), Math.ceil((w >> i) / 8)]);
    return o;
  };
  const downs = [...chain(comp, cm, CN), ...chain(fine, 9, n)];
  const cfg = new Float32Array(60);
  let last = '';
  return {
    comp,
    fine,
    CN,
    compView: comp.createView(),
    fineView: fine.createView(),
    setSpec(s) {
      spec = s;
      device.queue.writeBuffer(modes, 0, s.data);
      last = '';
    },
    update(enc, t, o = {}) {
      const { chopK = 1, leanK = 1, crestK = 1, mod = 0.15, env = 0.15 } = o;
      const key = [t, chopK, leanK, crestK, mod, env].join();
      if (key === last) return;
      last = key;
      const tl = ((t % LOOP) + LOOP) % LOOP;
      cfg[0] = tl / LOOP;
      spec.bands.forEach((b, i) => {
        const a = windAng - b.turn;
        cfg.set(
          [b.chop * chopK, Math.cos(a) * b.lean * leanK, Math.sin(a) * b.lean * leanK, b.chop * chopK * b.m1],
          4 + i * 4,
        );
        cfg.set([Math.cos(b.turn), Math.sin(b.turn), 0, 0], 20 + i * 4);
        cfg.set(
          [1 / Math.sqrt(Math.max(b.var, 1e-12)), b.crest * crestK, n / b.size, b.chop * chopK > 0 ? 1 : 0],
          36 + i * 4,
        );
      });
      const wx = Math.cos(windAng),
        wz = Math.sin(windAng),
        cg = ((spec.len / spec.tp) * 0.5) / spec.bands[0].size;
      const dx = (Math.round(wx * cg * LOOP) * tl) / LOOP,
        dz = (Math.round(wz * cg * LOOP) * tl) / LOOP;
      cfg.set([spec.rep, mod, env, 1 / Math.sqrt(spec.bands[0].var), wx, wz, dx % 1, dz % 1], 52);
      device.queue.writeBuffer(cfgB, 0, cfg);
      const p = enc.beginComputePass({ label: 'water.fft' });
      p.setPipeline(R.pipe);
      p.setBindGroup(0, gR);
      p.dispatchWorkgroups(n, nb * 2);
      p.setPipeline(C.pipe);
      p.setBindGroup(0, gC);
      p.dispatchWorkgroups(n, nb * 2);
      p.setPipeline(P.pipe);
      p.setBindGroup(0, gP);
      p.dispatchWorkgroups(n / 8, n / 8, nb);
      p.setPipeline(M.pipe);
      p.setBindGroup(0, gM);
      p.dispatchWorkgroups(CN / 8, CN / 8);
      p.setPipeline(D.pipe);
      for (const [g, s] of downs) {
        p.setBindGroup(0, g);
        p.dispatchWorkgroups(s, s);
      }
      p.end();
    },
    dispose() {
      for (const o of [modes, mid, wav, cfgB, raw, comp, fine]) o.destroy();
    },
  };
}
