//
//
//
//
//
//
//
//
//
//
//
//
//

const N = 128; //
const G = 64; //
const NB = 2048; //
const SNAPS = 6; //
const WARP_RMS = 0.35; //

const RAW = N ** 3,
  GS = G ** 3;
const grid = (i) => RAW + i * GS;
const gSnap = 3,
  gSrc = gSnap + SNAPS,
  gFine = gSrc + 1,
  gLow = gSrc + 2,
  gWarp = 1,
  gMass = gSrc + 3,
  gCount = gSrc + 4; //

const WGSL = /* wgsl */ `
struct U { mode: u32, n: u32, src: u32, dst: u32, aux: u32, aux2: u32, f0: f32, f1: f32, f2: f32, f3: f32, f4: f32, f5: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> S: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> H: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> O: array<u32>;

const NB = ${NB}u;
const GS = ${GS}u;
const LAST = ${grid(gSnap + SNAPS - 1)}u;
const SRC = ${grid(gSrc)}u;
const FINE = ${grid(gFine)}u;
const LOW = ${grid(gLow)}u;
const MASS = ${grid(gMass)}u;
const FLOW = ${grid(2)}u;
const RANGE = ${4 * NB}u;
const WSUM = ${4 * NB + 8}u;
const CDF = ${4 * NB + 16}u;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn u01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }

fn gi(c: vec3i) -> u32 {
  let q = vec3u(c & vec3i(63));
  return q.x | (q.y << 6u) | (q.z << 12u);
}
fn samp(p: vec3f, off: u32) -> vec4f {
  let q = p * 64.0 - 0.5;
  let fl = floor(q); let f = q - fl; let i = vec3i(fl);
  let a = mix(S[off + gi(i)], S[off + gi(i + vec3i(1, 0, 0))], f.x);
  let b = mix(S[off + gi(i + vec3i(0, 1, 0))], S[off + gi(i + vec3i(1, 1, 0))], f.x);
  let c = mix(S[off + gi(i + vec3i(0, 0, 1))], S[off + gi(i + vec3i(1, 0, 1))], f.x);
  let d = mix(S[off + gi(i + vec3i(0, 1, 1))], S[off + gi(i + vec3i(1, 1, 1))], f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
fn back(p: vec3f, off: u32, dt: f32) -> vec3f {
  let v = samp(p, off).xyz;
  return p - dt * samp(p - 0.5 * dt * v, off).xyz;
}

fn sabs(x: f32, e: f32) -> f32 { return sqrt(x * x + e * e); }
// One octave of billow source: a plain field mixed with a softly folded one.
fn billow(v: vec2f) -> f32 { return 0.75 * v.x + 0.81 * (sabs(v.y, 0.5) - 1.2); }

fn shapeAt(p: vec3f) -> vec4f {
  let low = samp(p, LOW);

  // R: advected, rounded masses plus a finer octave carried a shorter way.
  let mass = samp(p, MASS);
  let pf = back(p, FLOW, 0.022);
  let fine = samp(pf, FINE);
  let rough = clamp(1.0 + 0.25 * low.y, 0.5, 1.5);
  let r = mass.x + 0.5 * mass.y + rough * 0.25 * fine.x;

  // G: long backward trace through the evolving flow.
  var pg = p;
  for (var s = 0u; s < ${SNAPS}u; s++) { pg = back(pg, LAST - s * GS, 0.024); }
  let sg = samp(pg, SRC);
  let g = 0.8 * sg.x - 0.5 * sabs(sg.y, 0.35) + 0.2 * sg.z;

  // B: finer octaves in the same flow, with a share of more strongly folded wisps.
  let pb = back(back(p, LAST - GS, 0.02), LAST - 2u * GS, 0.02);
  let sb = samp(pb, FINE);
  let wisp = 0.8 * sb.z - 0.5 * (sabs(sb.w, 0.35) - 0.9);
  let b = 0.35 * mass.y + 0.6 * mass.z + 0.7 * fine.y + 0.45 * wisp;

  return vec4f(r, g, b, low.x);
}

fn toOrd(f: f32) -> u32 {
  let b = bitcast<u32>(f);
  return select(b | 0x80000000u, ~b, (b & 0x80000000u) != 0u);
}
fn fromOrd(o: u32) -> f32 { return bitcast<f32>(select(~o, o & 0x7fffffffu, (o & 0x80000000u) != 0u)); }
fn hpos(v: f32, c: u32) -> f32 {
  let lo = fromOrd(atomicLoad(&H[RANGE + c])); let hi = fromOrd(atomicLoad(&H[RANGE + 4u + c]));
  return clamp((v - lo) / max(hi - lo, 1e-9), 0.0, 1.0) * f32(NB - 1u);
}
fn cdfAt(x: f32, c: u32) -> f32 {
  let i = min(u32(x), NB - 2u);
  let a = bitcast<f32>(atomicLoad(&H[CDF + c * NB + i]));
  let b = bitcast<f32>(atomicLoad(&H[CDF + c * NB + i + 1u]));
  return mix(a, b, x - f32(i));
}

var<workgroup> FA: array<vec4f, 64>;
var<workgroup> FB: array<vec4f, 64>;
fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
fn lineIdx(l: u32, i: u32, ax: u32) -> u32 {
  let a = l & 63u; let b = l >> 6u;
  if (ax == 0u) { return i | (a << 6u) | (b << 12u); }
  if (ax == 1u) { return a | (i << 6u) | (b << 12u); }
  return a | (b << 6u) | (i << 12u);
}
fn wave(i: u32) -> f32 { return select(f32(i), f32(i) - 64.0, i >= 32u); }
fn noise4(idx: u32, seed: u32) -> vec4f {
  let h0 = pcg(idx + pcg(seed)); let h1 = pcg(h0); let h2 = pcg(h1); let h3 = pcg(h2);
  return vec4f(u01(h0), u01(h1), u01(h2), u01(h3)) - 0.5;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw: vec3u,
        @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wid: vec3u) {
  if (u.mode == 16u) { // parabolic dilation along one axis: rounds peaks and leaves creases between them
    let ix = u.src + lineIdx(wid.x + wid.y * nw.x, li, u.aux);
    FA[li] = S[ix];
    workgroupBarrier();
    let cv = vec4f(u.f0, u.f1, u.f2, u.f3);
    let w = i32(u.aux2);
    var m = FA[li];
    for (var j = 1; j <= w; j++) {
      let o = max(FA[(li + u32(j)) & 63u], FA[(li + 64u - u32(j)) & 63u]);
      m = max(m, o - cv * f32(j * j));
    }
    S[ix] = m;
    return;
  }
  if (u.mode == 0u) { // one axis of a 64^3 FFT, two complex signals per texel
    let ix = u.src + lineIdx(wid.x + wid.y * nw.x, li, u.aux);
    FA[li] = S[ix];
    workgroupBarrier();
    let j = li & 31u; let upper = li >= 32u;
    for (var st = 0u; st < 6u; st++) {
      let ns = 1u << st; let r = j & (ns - 1u);
      let ang = u.f0 * 3.14159265 * f32(r) / f32(ns);
      let w = vec2f(cos(ang), sin(ang));
      var v0: vec4f; var v1: vec4f;
      if ((st & 1u) == 0u) { v0 = FA[j]; v1 = FA[j + 32u]; } else { v0 = FB[j]; v1 = FB[j + 32u]; }
      v1 = vec4f(cmul(v1.xy, w), cmul(v1.zw, w));
      let o = select(v0 + v1, v0 - v1, upper);
      let d = (j - r) * 2u + r + select(0u, ns, upper);
      if ((st & 1u) == 0u) { FB[d] = o; } else { FA[d] = o; }
      workgroupBarrier();
    }
    S[ix] = FA[li] * u.f1;
    return;
  }
  let idx = gid.x + gid.y * nw.x * 64u;
  let n = u.n;
  if (idx >= select(n * n * n, n * n, u.mode == 14u)) { return; }
  let c = vec3u(idx % n, (idx / n) % n, idx / (n * n));
  let p = (vec3f(c) + 0.5) / f32(n);
  switch u.mode {
    case 1u: { // random band-limited spectrum; removes divergence from xyz when aux2 == 1
      let k = vec3f(wave(c.x), wave(c.y), wave(c.z));
      let kl = length(k);
      let c2 = (vec3u(64u) - c) & vec3u(63u);
      let a = noise4(idx, u.aux); let b = noise4(c2.x | (c2.y << 6u) | (c2.z << 12u), u.aux);
      var amp = 0.0;
      if (kl >= u.f0 && kl <= u.f1) { amp = pow(kl / u.f0, u.f2) * u.f3; }
      var amp2 = amp;
      if (u.f5 > 0.0) { amp2 = select(0.0, pow(max(kl, 1.0) / u.f4, u.f2) * u.f5, kl >= u.f4 && kl <= u.f4 * 2.0); }
      var X = 0.5 * vec2f(a.x + b.x, a.y - b.y) * amp;
      var Y = 0.5 * vec2f(a.y + b.y, b.x - a.x) * amp;
      var Z = 0.5 * vec2f(a.z + b.z, a.w - b.w);
      let Wq = 0.5 * vec2f(a.w + b.w, b.z - a.z) * amp2;
      if (u.aux2 == 1u) {
        Z *= amp;
        let d = (k.x * X + k.y * Y + k.z * Z) / max(kl * kl, 1.0);
        X -= k.x * d; Y -= k.y * d; Z -= k.z * d;
      } else { Z *= amp2; }
      S[u.dst + idx] = vec4f(X.x - Y.y, X.y + Y.x, Z.x - Wq.y, Z.y + Wq.x);
    }
    case 2u: { // project onto divergence-free fields and damp the smallest scales
      let k = vec3f(wave(c.x), wave(c.y), wave(c.z));
      let c2 = (vec3u(64u) - c) & vec3u(63u);
      let a = S[u.src + idx]; let b = S[u.src + (c2.x | (c2.y << 6u) | (c2.z << 12u))];
      let X = 0.5 * vec2f(a.x + b.x, a.y - b.y);
      let Y = 0.5 * vec2f(a.y + b.y, b.x - a.x);
      let Z = 0.5 * vec2f(a.z + b.z, a.w - b.w);
      let k2 = dot(k, k);
      let kk = k2 / 1024.0;
      var filt = exp(-u.f0 * kk * kk) * u.f1;
      if (k2 == 0.0 || any(c == vec3u(32u))) { filt = 0.0; }
      let d = (k.x * X + k.y * Y + k.z * Z) / max(k2, 1.0);
      let X2 = (X - k.x * d) * filt; let Y2 = (Y - k.y * d) * filt; let Z2 = (Z - k.z * d) * filt;
      S[u.dst + idx] = vec4f(X2.x - Y2.y, X2.y + Y2.x, Z2);
    }
    case 3u: { // semi-Lagrangian self-advection
      let v = S[u.src + idx].xyz;
      let vm = samp(p - 0.5 * u.f0 * v, u.src).xyz;
      S[u.dst + idx] = vec4f(samp(p - u.f0 * vm, u.src).xyz, 0.0);
    }
    case 4u: { // clamped MacCormack correction
      let v = S[u.src + idx].xyz;
      let vm = samp(p - 0.5 * u.f0 * v, u.src).xyz;
      let rv = samp(p + u.f0 * vm, u.aux).xyz;
      let i = vec3i(floor((p - u.f0 * vm) * 64.0 - 0.5));
      var lo = vec3f(1e9); var hi = vec3f(-1e9);
      for (var k = 0; k < 8; k++) {
        let t = S[u.src + gi(i + vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1))].xyz;
        lo = min(lo, t); hi = max(hi, t);
      }
      S[u.dst + idx] = vec4f(clamp(S[u.aux + idx].xyz + 0.5 * (v - rv), lo, hi), 0.0);
    }
    case 5u: { // fold a source field into two billow octaves; zw keep the raw field
      let v = S[u.src + idx];
      S[u.dst + idx] = vec4f(billow(v.xy), billow(v.zw), v.z, v.w);
    }
    case 17u: { // push dense parcels along a slowly varying direction, over the simulated turbulence
      let m = tanh(1.2 * (S[u.src + idx].x + 0.5 * S[u.aux2 + idx].x));
      S[u.dst + idx] = vec4f(u.f0 * m * S[u.aux + idx].xyz + u.f1 * S[LAST + idx].xyz, 0.0);
    }
    case 18u: { // carry the two coarse octaves through that flow
      var q = p;
      for (var s = 0; s < 4; s++) { q = back(q, FLOW, u.f0); }
      let d = q - p;
      let mid = samp(p + u.f1 * d, u.aux);
      S[u.dst + idx] = vec4f(samp(q, u.src).x, mid.xy, 0.0);
    }
    case 6u: { S[idx] = shapeAt(p); }
    case 14u: { // separable [w 1 w] blur along one axis, in place, one line per thread
      let ax = vec3u(u32(u.aux == 0u), u32(u.aux == 1u), u32(u.aux == 2u));
      let o = select(select(vec3u(c.x, c.y, 0u), vec3u(c.x, 0u, c.y), u.aux == 1u), vec3u(0u, c.x, c.y), u.aux == 0u);
      let st = ax.x + 128u * ax.y + 16384u * ax.z; let b0 = o.x + 128u * o.y + 16384u * o.z;
      let w = vec4f(u.f0, u.f1, u.f2, u.f3);
      let first = S[b0]; var prev = S[b0 + 127u * st]; var cur = first;
      for (var i = 0u; i < 128u; i++) {
        let nxt = select(S[b0 + ((i + 1u) & 127u) * st], first, i == 127u);
        S[b0 + i * st] = (cur + w * (prev + nxt)) / (1.0 + 2.0 * w);
        prev = cur; cur = nxt;
      }
    }
    case 15u: {
      let v = S[idx];
      for (var k = 0u; k < 4u; k++) {
        let o = toOrd(v[k]);
        if (o < atomicLoad(&H[RANGE + k])) { atomicMin(&H[RANGE + k], o); }
        if (o > atomicLoad(&H[RANGE + 4u + k])) { atomicMax(&H[RANGE + 4u + k], o); }
      }
    }
    case 7u: {
      let v = S[idx];
      for (var k = 0u; k < 4u; k++) { atomicAdd(&H[k * NB + u32(hpos(v[k], k) + 0.5)], 1u); }
    }
    case 8u: {
      if (idx >= 4u) { return; }
      var acc = 0u;
      for (var b = 0u; b < NB; b++) {
        let h = atomicLoad(&H[idx * NB + b]);
        atomicStore(&H[CDF + idx * NB + b], bitcast<u32>((f32(acc) + 0.5 * f32(h)) / ${RAW}.0));
        acc += h;
      }
    }
    case 9u: {
      let v = S[idx];
      O[idx] = pack4x8unorm(vec4f(cdfAt(hpos(v.x, 0u), 0u), cdfAt(hpos(v.y, 1u), 1u), cdfAt(hpos(v.z, 2u), 2u), cdfAt(hpos(v.w, 3u), 3u)));
    }
    case 10u: { // box-filtered mip
      let m = n * 2u;
      var acc = vec4f(0.0);
      for (var k = 0u; k < 8u; k++) {
        let q = c * 2u + vec3u(k & 1u, (k >> 1u) & 1u, (k >> 2u) & 1u);
        acc += unpack4x8unorm(O[u.src + q.x + max(m, 64u) * (q.y + m * q.z)]);
      }
      O[u.dst + c.x + max(n, 64u) * (c.y + n * c.z)] = pack4x8unorm(acc * 0.125);
    }
    case 11u: { // warp energy in fixed point, so the sum does not depend on order
      let v = S[u.src + idx];
      atomicAdd(&H[WSUM], u32(dot(v.xyz, v.xyz) * 256.0 + 0.5));
      atomicAdd(&H[WSUM + 1u], u32(v.w * v.w * 256.0 + 0.5));
    }
    case 12u: {
      let v = S[u.src + idx];
      let rms = sqrt(f32(atomicLoad(&H[WSUM])) / (256.0 * 3.0 * ${GS}.0));
      let ra = sqrt(f32(atomicLoad(&H[WSUM + 1u])) / (256.0 * ${GS}.0));
      let e = clamp(v.xyz * (${WARP_RMS} / rms), vec3f(-1.0), vec3f(1.0)) * 0.5 + 0.5;
      let a = 1.0 / (1.0 + exp(-1.702 * v.w / ra)); // logistic fit of the normal CDF
      O[u.dst + idx] = pack4x8unorm(vec4f(e, a));
    }
    case 13u: { if (idx < 4u) { atomicStore(&H[RANGE + idx], 0xffffffffu); } }
    default: {}
  }
}
`;

//
function bandScale(k0, k1, slope) {
  let e = 0;
  const K = Math.ceil(k1);
  for (let z = -K; z <= K; z++)
    for (let y = -K; y <= K; y++)
      for (let x = -K; x <= K; x++) {
        const k = Math.sqrt(x * x + y * y + z * z);
        if (k >= k0 && k <= k1) e += Math.pow(k / k0, 2 * slope);
      }
  return 1 / Math.sqrt(e / 12);
}

export function createTurbulence(device) {
  const module = device.createShaderModule({ code: WGSL, label: 'turbulence' });
  const C = GPUShaderStage.COMPUTE;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true } },
      ...[1, 2, 3].map((binding) => ({ binding, visibility: C, buffer: { type: 'storage' } })),
    ],
  });
  const pipeP = device.createComputePipelineAsync({
    label: 'turbulence',
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    compute: { module, entryPoint: 'main' },
  });
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
  const shape = device.createTexture({
    size: [N, N, N],
    dimension: '3d',
    format: 'rgba8unorm',
    mipLevelCount: 8,
    usage,
    label: 'turbulence.shape',
  });
  const warp = device.createTexture({
    size: [G, G, G],
    dimension: '3d',
    format: 'rgba8unorm',
    usage,
    label: 'turbulence.warp',
  });
  const shapeView = shape.createView({ dimension: '3d' }),
    warpView = warp.createView({ dimension: '3d' });
  const ready = (async () => {
    const cmds = [];
    const cmd = (mode, n, src = 0, dst = 0, aux = 0, aux2 = 0, f = []) =>
      cmds.push({ mode, n, src, dst, aux, aux2, f });
    const fft = (b, dir) => {
      for (let a = 0; a < 3; a++) cmd(0, G, b, 0, a, 0, [dir, dir < 0 && a === 2 ? 1 / GS : 1]);
    };
    const field = (b, seed, vec, k0, k1, slope, k2 = 0) => {
      const s = bandScale(k0, k1, slope) * (vec ? Math.sqrt(1.5) : 1);
      cmd(1, G, 0, b, seed, vec ? 1 : 0, [k0, k1, slope, s, k2, k2 ? bandScale(k2, 2 * k2, slope) : 0]);
      fft(b, 1);
    };
    cmd(13, 2);
    field(grid(gSrc), 11, false, 2.2, 5, -2.4, 5);
    field(grid(gLow), 17, false, 1.7, 4.2, -2.0);
    field(grid(gWarp), 14, true, 2.8, 11, -2.3, 3);
    cmd(11, G, grid(gWarp));
    const mips = [];
    let off = 0;
    for (let l = 0; l < 8; l++) {
      const n = N >> l;
      mips.push({ n, off });
      off += Math.max(n, 64) * n * n;
    }
    const woff = off;
    off += GS;
    cmd(12, G, grid(gWarp), woff);
    //
    //
    let vel = grid(0);
    const t1 = grid(1),
      t2 = grid(2),
      dt = 0.01,
      warm = 12,
      every = 3;
    field(vel, 21, true, 2.5, 8, -1.8333);
    for (let i = 0; i < warm + every * (SNAPS - 1) + 1; i++) {
      cmd(3, G, vel, t1, 0, 0, [dt]);
      cmd(4, G, vel, t2, t1, 0, [dt]);
      fft(t2, -1);
      const j = i - warm;
      vel = j >= 0 && j % every === 0 ? grid(gSnap + j / every) : grid(0);
      cmd(2, G, t2, vel, 0, 0, [7.0, 1.005]);
      fft(vel, 1);
    }
    //
    const gA = grid(0),
      gB = grid(1),
      gFlow = grid(2),
      gT = grid(gMass);
    const octave = (b, seed, k0, k1) => {
      field(b, seed, false, k0, k1, -2.0, k0);
      cmd(5, G, b, b);
    };
    const round = (b, w, cv) => {
      for (let a = 0; a < 3; a++) cmd(16, G, b, 0, a, w, cv);
    };
    octave(gA, 61, 2.4, 4.8);
    octave(gB, 62, 4.8, 9.6);
    octave(grid(gFine), 63, 8.64, 16.8);
    field(gFlow, 42, true, 1.5, 3.5, -2.0);
    cmd(17, G, gA, gT, gFlow, gB, [1.1, 0.7]);
    fft(gT, -1);
    cmd(2, G, gT, gFlow, 0, 0, [120, 1]);
    fft(gFlow, 1);
    cmd(18, G, gA, gT, gB, 0, [0.02, 0.7]);
    round(gT, 10, [0.035, 0.14, 0.14, 10]);
    round(grid(gFine), 4, [0.42, 0.42, 10, 10]);
    cmd(6, N);
    for (let a = 0; a < 3; a++) {
      cmd(14, 128, 0, 0, a, 0, [0.3, 0.3, 0.2, 0]);
      cmds[cmds.length - 1].count = 128 * 128;
    }
    cmd(15, N);
    cmd(7, N);
    cmd(8, 2);
    cmd(9, N);
    for (let l = 1; l < 8; l++) cmd(10, mips[l].n, mips[l - 1].off, mips[l].off);
    const ub = new ArrayBuffer(cmds.length * 256);
    cmds.forEach((c, i) => {
      new Uint32Array(ub, i * 256, 6).set([c.mode, c.n, c.src, c.dst, c.aux, c.aux2]);
      new Float32Array(ub, i * 256 + 24, 6).set(c.f);
    });
    const pipe = await pipeP;
    const bufs = [];
    const mk = (size, use) => {
      const b = device.createBuffer({ size, usage: use, label: 'turbulence.scratch' });
      bufs.push(b);
      return b;
    };
    const ST = GPUBufferUsage.STORAGE;
    const Ub = mk(ub.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    device.queue.writeBuffer(Ub, 0, ub);
    const Sb = mk(grid(gCount) * 16, ST),
      Hb = mk((8 * NB + 16) * 4, ST);
    const Ob = mk(off * 4, ST | GPUBufferUsage.COPY_SRC);
    const bg = device.createBindGroup({
      layout: bgl,
      entries: [{ buffer: Ub, size: 48 }, ...[Sb, Hb, Ob].map((buffer) => ({ buffer }))].map((resource, binding) => ({
        binding,
        resource,
      })),
    });
    const enc = device.createCommandEncoder({ label: 'turbulence' });
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    cmds.forEach((c, i) => {
      pass.setBindGroup(0, bg, [i * 256]);
      const g = Math.ceil((c.count || c.n ** 3) / 64),
        gx = Math.min(g, 32768);
      pass.dispatchWorkgroups(gx, Math.ceil(g / gx));
    });
    pass.end();
    mips.forEach((m, l) =>
      enc.copyBufferToTexture(
        { buffer: Ob, offset: m.off * 4, bytesPerRow: Math.max(m.n, 64) * 4, rowsPerImage: m.n },
        { texture: shape, mipLevel: l },
        [m.n, m.n, m.n],
      ),
    );
    enc.copyBufferToTexture({ buffer: Ob, offset: woff * 4, bytesPerRow: G * 4, rowsPerImage: G }, { texture: warp }, [
      G,
      G,
      G,
    ]);
    device.queue.submit([enc.finish()]);
    for (const b of bufs) b.destroy();
    await device.queue.onSubmittedWorkDone();
  })();
  return { shape, shapeView, warp, warpView, ready };
}
