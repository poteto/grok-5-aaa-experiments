import { createBuffer, storageBuffer, uniformBuffer, computePipeline, bindGroup } from '../../engine/gpu.js';
import { whenReady } from '../../engine/loader.js';

const fl = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

function fftCore(N, sets) {
  return /* wgsl */ `
const N = ${N}u;
const HALF = ${N / 2}u;
const TAU_ = 6.28318530718;
var<workgroup> sh: array<vec4f, ${N * 2 * sets}>;
fn rot(a: vec2f, w: vec2f) -> vec2f { return vec2f(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x); }
fn rot2(a: vec4f, w: vec2f) -> vec4f { return vec4f(rot(a.xy, w), rot(a.zw, w)); }
fn butterflies(j: u32) -> u32 {
  var src = 0u;
  for (var span = 1u; span < N; span = span << 1u) {
    let k = j & (span - 1u);
    let ang = 3.14159265359 * f32(k) / f32(span);
    let w = vec2f(cos(ang), sin(ang));
    let o = (j - k) * 2u + k;
    let dst = N - src;
    ${Array.from({ length: sets }, (_, s) => `{ let B = ${s * 2 * N}u; let a = sh[B + src + j]; let b = rot2(sh[B + src + j + HALF], w); sh[B + dst + o] = a + b; sh[B + dst + o + span] = a - b; }`).join('\n    ')}
    src = dst;
    workgroupBarrier();
  }
  return src;
}
`;
}

export function chopReaders(...sources) {
  const src = sources.join('\n');
  const disp = new Set(),
    slope = new Set();
  const strip = src
    .replace(/var (dispT|slopeT): texture_2d_array<f32>;/g, '')
    .replaceAll(
      'fn bandD(p: vec2f, i: i32, sp: f32) -> vec3f { let d = textureSampleLevel(dispT, rep, bUV(p, i), i, bLod(sp, i)).xyz;',
      '',
    );
  if (/\bdispT\b/.test(strip)) return null;
  let bad = false;
  strip.replace(/\bbandD\(([^;]*?),\s*([^,()]+),\s*[^,()]+\)/g, (m, a, i) => {
    if (/^\d$/.test(i.trim())) disp.add(+i);
    else bad = true;
    return m;
  });
  if ((strip.match(/\bbandD\(/g) || []).length !== (strip.match(/\bbandD\(([^;]*?),\s*\d,\s*[^,()]+\)/g) || []).length)
    bad = true;
  const reads = strip.match(/\bslopeT\b[^;]*/g) || [];
  const loop = strip.match(/for \(var b = (\d); b < (\d); b\+\+\) \{[^}]*?textureSampleGrad\(slopeT/);
  for (const r of reads) {
    const m = r.match(/^slopeT, rep, .*, (\w), [^;]*$/);
    const k = m && m[1];
    if (k && /^\d$/.test(k)) slope.add(+k);
    else if (k === 'b' && loop) for (let b = +loop[1]; b < +loop[2]; b++) slope.add(b);
    else bad = true;
  }
  if (bad || !(disp.size + slope.size)) return null;
  return { bands: [...new Set([...disp, ...slope])].sort(), dispBands: [...disp].sort() };
}

export const SLOPE8 = { R: 0.8, Z: 0.5 };
export function slope8Decode(src) {
  const dec = `fn slope8(v: vec4f) -> vec4f { return vec4f((v.xy - 0.5) * ${(2 * SLOPE8.R).toFixed(4)}, v.z * ${SLOPE8.Z.toFixed(4)}, 1.0); }\n`;
  let n = 0,
    bad = false;
  const fs = src.slice(Math.max(0, src.indexOf('@fragment')));
  const out = src.replace(/let (\w+) = textureSampleGrad\(slopeT, ([^;\n]*)\);/g, (m, v, a) => {
    n++;
    const at = fs.indexOf(m),
      near = fs.slice(at + m.length, at + m.length + 400);
    if (new RegExp(`(?<![.\\w])${v}\\.(\\w*[wa]\\w*|\\w{3,})\\b`).test(near)) bad = true;
    return `let ${v} = slope8(textureSampleGrad(slopeT, ${a}));`;
  });
  const total = (src.match(/\bslopeT\b/g) || []).length - 1;
  if (!n || n !== total || bad) return null;
  return out.replace(/(var slopeT: texture_2d_array<f32>;)/, (m) => m + '\n' + dec);
}
const ENC8 = `fn enc8(v: vec4f) -> vec4f { return vec4f(v.xy * ${(0.5 / SLOPE8.R).toFixed(5)} + 0.5, v.z * ${(1 / SLOPE8.Z).toFixed(4)}, 1.0); }
fn dec8(v: vec4f) -> vec4f { return vec4f((v.xy - 0.5) * ${(2 * SLOPE8.R).toFixed(4)}, v.z * ${SLOPE8.Z.toFixed(4)}, 1.0); }`;

export function createLeanFFT(
  dev,
  own,
  { spec, BANDS, GRID, LOOP, WIND, disp, slope, bands = [1, 2, 3], dispBands = [1, 2], slope8 = false },
) {
  if (GRID !== 256 || BANDS.length !== 4 || disp.mipLevelCount !== 9 || !bands.length) return null;
  if (dev.limits.maxStorageTexturesPerShaderStage < 8 || dev.limits.maxComputeWorkgroupStorageSize < 16384) return null;
  const N = GRID,
    NB = bands.length;
  const jobs = [];
  bands.forEach((b, bi) => {
    for (let r = 0; r < N; r++) {
      let any = false;
      for (let i = 0; i < N && !any; i++) any = spec.data[(b * N * N + r * N + i) * 8 + 6] !== 0;
      if (any) jobs.push(r | (bi << 16));
    }
  });
  const lw = BANDS.map((b) => {
    const c = Math.cos(-b.turn),
      s = Math.sin(-b.turn);
    return [WIND[0] * c - WIND[1] * s, WIND[0] * s + WIND[1] * c];
  });
  const pick = (fn) => bands.map((b, bi) => `case ${bi}u: { ${fn(b)} }`).join(' ');
  const consts = `fn bandOf(bi: u32) -> u32 { switch bi { ${pick((b) => `return ${b}u;`)} default: { return ${bands[0]}u; } } }
fn bandK(bi: u32) -> vec3f { switch bi { ${pick((b) => `return vec3f(${fl(BANDS[b].chop)}, ${(+lw[b][0].toFixed(5) * BANDS[b].lean).toPrecision(9)}, ${(+lw[b][1].toFixed(5) * BANDS[b].lean).toPrecision(9)});`)} default: { return vec3f(0.0); } } }`;
  const ROWS =
    fftCore(N, 2) +
    consts +
    /* wgsl */ `
struct Mode { h: vec4f, k: vec4f };
@group(0) @binding(0) var<storage, read> modes: array<Mode>;
@group(0) @binding(1) var<storage, read_write> mid: array<vec4f>;
@group(0) @binding(2) var<uniform> clock: vec4f;
@group(0) @binding(3) var<storage, read> jobs: array<u32>;
fn iMul(a: vec2f) -> vec2f { return vec2f(-a.y, a.x); }
fn pk(a: vec2f, b: vec2f) -> vec2f { return a + iMul(b); }
fn evolve(idx: u32, band: u32, K: vec3f, at: u32) {
  let m = modes[band * N * N + idx];
  let k = m.k.xy;
  let kl = length(k);
  if (m.k.z == 0.0 || kl == 0.0) { sh[at] = vec4f(0.0); sh[at + ${2 * N}u] = vec4f(0.0); return; }
  let turns = fract(m.k.z * clock.x / ${fl(LOOP)});
  let e = vec2f(cos(turns * TAU_), -sin(turns * TAU_));
  let h = rot(m.h.xy, e) + rot(m.h.zw, vec2f(e.x, -e.y));
  let dir = k / kl;
  let ih = iMul(h);
  let dx = ih * (K.x * dir.x) + h * K.y;
  let dz = ih * (K.x * dir.y) + h * K.z;
  sh[at] = vec4f(pk(dx, dz), pk(h, iMul(dx) * k.y));
  sh[at + ${2 * N}u] = vec4f(pk(ih * k.x, ih * k.y), pk(iMul(dx) * k.x, iMul(dz) * k.y));
}
@compute @workgroup_size(${N / 2}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let job = jobs[g.x]; let row = job & 0xffffu; let bi = job >> 16u;
  let band = bandOf(bi); let K = bandK(bi);
  evolve(row * N + l.x, band, K, l.x);
  evolve(row * N + l.x + HALF, band, K, l.x + HALF);
  workgroupBarrier();
  let r = butterflies(l.x);
  let base = bi * 2u * N * N;
  mid[base + l.x * N + row] = sh[r + l.x];
  mid[base + (l.x + HALF) * N + row] = sh[r + l.x + HALF];
  mid[base + N * N + l.x * N + row] = sh[${2 * N}u + r + l.x];
  mid[base + N * N + (l.x + HALF) * N + row] = sh[${2 * N}u + r + l.x + HALF];
}`;
  const SF = slope8 ? 'rgba8unorm' : 'rgba16float';
  const ENC = slope8 ? ENC8 : 'fn enc8(v: vec4f) -> vec4f { return v; }\nfn dec8(v: vec4f) -> vec4f { return v; }';
  const COLS =
    fftCore(N, 2) +
    consts +
    ENC +
    /* wgsl */ `
@group(0) @binding(0) var<storage, read> mid: array<vec4f>;
@group(0) @binding(1) var oDisp: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var oSlope: texture_storage_2d_array<${SF}, write>;
fn emit(p: vec2u, band: u32, A: vec4f, B: vec4f, wd: bool) {
  let jxx = 1.0 + B.z; let jzz = 1.0 + B.w; let jxz = A.w;
  let J = jxx * jzz - jxz * jxz;
  let inv = 1.0 / max(J, 0.4);
  var s = vec2f(jzz * B.x - jxz * B.y, jxx * B.y - jxz * B.x) * inv;
  let lim = length(B.xy) * 2.5 + 0.02;
  let sl = length(s);
  if (sl > lim) { s *= lim / sl; }
  if (wd) { textureStore(oDisp, p, band, vec4f(A.x, A.z, A.y, 0.0)); }
  textureStore(oSlope, p, band, enc8(vec4f(s, dot(s, s), J)));
}
@compute @workgroup_size(${N / 2}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let base = g.y * 2u * N * N + g.x * N;
  sh[l.x] = mid[base + l.x];
  sh[l.x + HALF] = mid[base + l.x + HALF];
  sh[${2 * N}u + l.x] = mid[base + N * N + l.x];
  sh[${2 * N}u + l.x + HALF] = mid[base + N * N + l.x + HALF];
  workgroupBarrier();
  let r = butterflies(l.x);
  let band = bandOf(g.y);
  let wd = ${dispBands.map((b) => `band == ${b}u`).join(' || ') || 'false'};
  emit(vec2u(g.x, l.x), band, sh[r + l.x], sh[${2 * N}u + r + l.x], wd);
  emit(vec2u(g.x, l.x + HALF), band, sh[r + l.x + HALF], sh[${2 * N}u + r + l.x + HALF], wd);
}`;
  const layers = [...bands.map((b) => [1, b]), ...dispBands.map((b) => [0, b])];
  const q16 = (x) => `vec4f(unpack2x16float(pack2x16float(${x}.xy)), unpack2x16float(pack2x16float(${x}.zw)))`;
  const MIPS =
    ENC +
    /* wgsl */ `
@group(0) @binding(0) var a0: texture_2d_array<f32>;
@group(0) @binding(1) var b0: texture_2d_array<f32>;
@group(0) @binding(2) var a1: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(3) var a2: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var a3: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var a4: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(6) var b1: texture_storage_2d_array<${SF}, write>;
@group(0) @binding(7) var b2: texture_storage_2d_array<${SF}, write>;
@group(0) @binding(8) var b3: texture_storage_2d_array<${SF}, write>;
@group(0) @binding(9) var b4: texture_storage_2d_array<${SF}, write>;
var<workgroup> tile: array<vec4f, 64>;
fn q(v: vec4f) -> vec4f { return ${q16('v')}; }
fn put(m: u32, isB: bool, p: vec2u, l: i32, v0: vec4f) {
  var v = v0;
  if (isB) { v = enc8(v0); switch m { case 0u: { textureStore(b1, p, l, v); } case 1u: { textureStore(b2, p, l, v); } case 2u: { textureStore(b3, p, l, v); } default: { textureStore(b4, p, l, v); } } }
  else { switch m { case 0u: { textureStore(a1, p, l, v); } case 1u: { textureStore(a2, p, l, v); } case 2u: { textureStore(a3, p, l, v); } default: { textureStore(a4, p, l, v); } } }
}
@compute @workgroup_size(8, 8) fn main(@builtin(local_invocation_id) li: vec3u, @builtin(workgroup_id) g: vec3u) {
  var isB = true; var l = 0;
  switch g.z { ${layers.map(([b, l], i) => `case ${i}u: { isB = ${b ? 'true' : 'false'}; l = ${l}; }`).join(' ')} default: {} }
  let o = g.xy * 8u + li.xy; let p = vec2i(o) * 2;
  var v: vec4f;
  if (isB) { v = dec8(0.25 * (textureLoad(b0, p, l, 0) + textureLoad(b0, p + vec2i(1, 0), l, 0) + textureLoad(b0, p + vec2i(0, 1), l, 0) + textureLoad(b0, p + vec2i(1, 1), l, 0))); }
  else { v = 0.25 * (textureLoad(a0, p, l, 0) + textureLoad(a0, p + vec2i(1, 0), l, 0) + textureLoad(a0, p + vec2i(0, 1), l, 0) + textureLoad(a0, p + vec2i(1, 1), l, 0)); }
  put(0u, isB, o, l, v);
  let me = li.y * 8u + li.x;
  tile[me] = q(v);
  workgroupBarrier();
  ${[1, 2, 3]
    .map((m) => {
      const s = 1 << m,
        h = s >> 1;
      return `var v${m} = vec4f(0.0); let on${m} = (li.x % ${s}u) == 0u && (li.y % ${s}u) == 0u;
  if (on${m}) { v${m} = 0.25 * (tile[me] + tile[me + ${h}u] + tile[me + ${8 * h}u] + tile[me + ${9 * h}u]); put(${m}u, isB, o >> vec2u(${m}u), l, v${m}); }
  ${m < 3 ? `workgroupBarrier(); if (on${m}) { tile[me] = q(v${m}); } workgroupBarrier();` : ''}`;
    })
    .join('\n  ')}
}`;
  const comp = (label, code) => computePipeline(dev, null, { label, code, later: true });
  const av = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
  const modes = own(createBuffer(dev, spec.data, GPUBufferUsage.STORAGE));
  const jobBuf = own(createBuffer(dev, new Uint32Array(jobs.length ? jobs : [0]), GPUBufferUsage.STORAGE));
  const mid = own(storageBuffer(dev, N * N * 2 * NB * 16));
  const clock = own(uniformBuffer(dev, 16));
  const self = { clock, rows: jobs.length, ready: false };
  const cv = new Float32Array(4);
  self.job = whenReady(dev, [comp('leanRows', ROWS), comp('leanCols', COLS), comp('leanMips', MIPS)], (r, c, m) => {
    const rbg = bindGroup(dev, r.getBindGroupLayout(0), [modes, mid, clock, jobBuf]);
    const cbg = bindGroup(dev, c.getBindGroupLayout(0), [mid, av(disp, 0), av(slope, 0)]);
    const mbg = [0, 4].map((b) =>
      bindGroup(dev, m.getBindGroupLayout(0), [
        av(disp, b),
        av(slope, b),
        ...[1, 2, 3, 4].map((i) => av(disp, b + i)),
        ...[1, 2, 3, 4].map((i) => av(slope, b + i)),
      ]),
    );
    self.run = (pass, t) => {
      cv[0] = t;
      dev.queue.writeBuffer(clock, 0, cv);
      if (jobs.length) {
        pass.setPipeline(r);
        pass.setBindGroup(0, rbg);
        pass.dispatchWorkgroups(jobs.length);
      }
      pass.setPipeline(c);
      pass.setBindGroup(0, cbg);
      pass.dispatchWorkgroups(N, NB);
      pass.setPipeline(m);
      pass.setBindGroup(0, mbg[0]);
      pass.dispatchWorkgroups(16, 16, layers.length);
      pass.setBindGroup(0, mbg[1]);
      pass.dispatchWorkgroups(1, 1, layers.length);
    };
    self.ready = true;
  });
  return self;
}
