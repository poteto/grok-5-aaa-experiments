import { addMass } from './massgain.js';
import { shader, buffer } from '../gpu.js';
import { toHalf } from '../half.js';
import { TRACE_WGSL, MARCH_WGSL } from '../../world/lighting/bake/trace.js';

export const BOUNCE = {
  rays: 128,
  near: 1.0,
  far: 2.2,
  leafFrom: 0.3,
  gain: 1.0,
  from: 0.5,
  most: 1.35,
  cap: 0.7,
  local: 0.5,
  spread: 3.0,
  soft: 0.4,
  low: 3.5,
  high: 0.2,
  pay: 0.55,
  hue: 0.15,
  leaf: 0.6,
  recess: 0.3,
  open: 0.4,
  floor: 0.5,
  bloom: 0.3,
  taper: 0.3,
  close: 0.8,
  closeAt: 3.0,
  closeTo: 5.0,
  dir: 0.3,
  guard: 1,
  amount: 1,
  debug: 0,
};

const TRACE =
  /* wgsl */ `
struct VoxU { vmin: vec4f, dims: vec4u, p0: vec4f, p1: vec4f };
struct heirBU { sun: vec4f, pmin: vec4f, pdims: vec4u, k: vec4f };
@group(0) @binding(0) var<uniform> VU: VoxU;
@group(0) @binding(1) var<uniform> heirB: heirBU;
@group(0) @binding(2) var<storage, read> heirVox: array<vec4u>;
@group(0) @binding(3) var<storage, read> heirBrick: array<u32>;
@group(0) @binding(4) var<storage, read> heirSun: array<u32>;
@group(0) @binding(5) var<storage, read> heirState: array<vec4f>;
@group(0) @binding(6) var<storage, read> heirProbe: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> heirOut: array<vec4f>;
fn brickOcc(b: vec3u) -> bool { let bd = brickDims(); return heirBrick[b.x + bd.x * (b.y + bd.y * b.z)] != 0u; }
fn loadVox(i: u32) -> Vox { return unpackVox(heirVox[i * 2u], heirVox[i * 2u + 1u]); }
` +
  TRACE_WGSL +
  /* wgsl */ `
fn heirY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn heirHash(x: u32) -> f32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return f32(((h >> 22u) ^ h) & 0xffffffu) / 16777216.0;
}
var<private> heirT: f32; var<private> heirS: vec3f; var<private> heirF: vec3f;
fn visit(vi: u32, v: Vox, t0: f32, l: f32, d: vec3f) -> bool {
  let to = dot(abs(d), v.eop) * l; let tf = folTau(v, d, l); let tt = to + tf;
  if (tt > 1e-5) {
    let w = heirT * (1.0 - exp(-tt)) * (1.0 - smoothstep(heirB.k.y, heirB.k.z, (t0 + 0.5 * l) * VU.vmin.w));
    let sv = unpack4x8unorm(heirSun[vi]).rgb * (w / 3.14159);
    let sh = to / tt; let L = heirB.sun.xyz;
    if (sh > 0.0) {
      var lit = 0.25 + 0.25 * max(-dot(d, L), 0.0);
      if (v.coh > 0.5) { lit = select(0.0, max(dot(v.n, L), 0.0), -dot(v.n, d) > -0.1); }
      heirS += v.alb * sv * (lit * sh);
    }
    if (sh < 1.0) {
      let back = saturate(0.5 + 0.5 * dot(d, L));
      heirF += mix(v.alb, v.ftr * 0.5, back * back) * sv * (0.5 * (1.0 - sh));
    }
  }
  heirT *= exp(-to - tf * (1.0 - heirY(v.ftr) * 0.5) - heirY(glassTau(v, d, l)));
  return heirT > 0.01;
}
` +
  MARCH_WGSL +
  /* wgsl */ `
//
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; let D = heirB.pdims; if (i >= D.w) { return; }
  let st = heirState[i * 2u];
  let c = vec3u(i % D.x, (i / D.x) % D.y, i / (D.x * D.y));
  let ro = (heirB.pmin.xyz + vec3f(c) * heirB.pmin.w + st.xyz - VU.vmin.xyz) / VU.vmin.w;
  let n = select(0u, u32(heirB.k.x), st.w > 0.5); let rot = heirHash(i * 3u + 1u) * 6.2831853;
  var s = vec4f(0.0); var f = vec4f(0.0); var col = vec3f(0.0);
  for (var k = 0u; k < n; k++) {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / f32(n); let r = sqrt(max(1.0 - z * z, 0.0)); let a = f32(k) * 2.39996323 + rot;
    let d = vec3f(cos(a) * r, z, sin(a) * r);
    heirT = 1.0; heirS = vec3f(0.0); heirF = vec3f(0.0);
    march(ro, d, 0.0, heirB.k.z / VU.vmin.w);
    s += vec4f(d, 1.0) * heirY(heirS); f += vec4f(d, 1.0) * heirY(heirF); col += heirS + heirF * heirB.k.w;
  }
  let inv = 1.0 / max(f32(n), 1.0);
  heirOut[i * 3u] = s * inv; heirOut[i * 3u + 1u] = f * inv;
  heirOut[i * 3u + 2u] = vec4f(col * inv, select(-1.0, heirY(heirProbe[i * 8u].rgb), st.w > 0.5));
}`;

const KU = 'BK:array<vec4f, 6>';

const GAIN = /* wgsl */ `
fn heirBounceGain(q: HeirIn) -> HeirGain {
  let leaf = q.leaf;
  let g = probeGrid(q.wp + mix(q.N, -normalize(q.ray), leaf) * 0.3);
  let s = textureSampleLevel(field, sm, (clamp(g, vec3f(0.0), F.probeDims.xyz - 1.0) + 0.5) / F.probeDims.xyz, 0.0);
  let occ = saturate((1.0 - q.vis) * BK[2].z);
  //
  let up = length(s.xyz);
  let gain = min(up, BK[4].z);
  let face = max(1.0 + BK[0].z * 2.0 * dot(s.xyz / max(up, 1e-4), q.N) * BK[2].w, 0.0);
  let lvl = log2(max(q.fi * P.fr.z, 1e-5) / 0.18);
  let seat = mix(max(1.0 + BK[1].w * (0.5 - occ), 0.3), mix(1.0, 0.4 + 1.2 * occ, BK[0].y), leaf);
  let ground = (1.0 - leaf) * smoothstep(0.6, 0.9, q.N.y) * (1.0 - smoothstep(0.2, 0.6, q.wp.y));
  //
  let close = BK[5].x * leaf * (1.0 - smoothstep(BK[5].y, BK[5].z, q.z)) * smoothstep(-0.5, 1.0, log2(max(lum(q.c) * P.fr.z, 1e-5) / 0.18));
  let add = gain * (1.0 - close) * BK[0].w * mix(1.0, BK[0].x, leaf) * seat * face * (1.0 - BK[3].w * smoothstep(0.0, 2.0, lvl)) * mix(1.0, BK[4].x, ground) * mix(1.0, BK[4].y, q.petal);
  let back = s.w * BK[0].w * mix(1.0, mix(0.4, 1.0, smoothstep(-5.0, -2.5, lvl)), BK[2].x);
  let k = max(1.0 + add * BK[1].rgb * (1.0 - back) - back + (BK[3].rgb - 1.0) * BK[0].w, vec3f(0.2));
  let y = lum(k);
  var ev = log2(y); if (BK[2].y > 0.5) { ev *= 4.0; }
  //
  return HeirGain(ev, 0.0, clamp((1.0 - k.b / y) / 0.14, -2.0, 2.0), 0.0, 0.0);
}`;

const Y = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export async function traceBounce(r, bake, o = {}) {
  const k = { ...BOUNCE, ...o },
    d = r.device,
    b = bake.buffers,
    n = bake.nprobes,
    t0 = performance.now();
  const pipe = await (o.pipe || compileBounce(d));
  const U_ = new ArrayBuffer(64),
    f = new Float32Array(U_),
    u = new Uint32Array(U_);
  f.set([...r.env.sunDir, 0, ...bake.pmin, bake.spacing]);
  u.set([...bake.pdims, n], 8);
  f.set([k.rays, k.near, k.far, k.leafFrom], 12);
  const ub = buffer(d, new Uint8Array(U_), GPUBufferUsage.UNIFORM);
  const ob = d.createBuffer({ size: n * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rb = d.createBuffer({ size: n * 48, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const e = d.createCommandEncoder(),
    p = e.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(
    0,
    d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [b.vuBuf, ub, b.voxBuf, b.brickBuf, b.sunVisBuf, b.stateBuf, b.probeBuf, ob].map((x, binding) => ({
        binding,
        resource: { buffer: x },
      })),
    }),
  );
  p.dispatchWorkgroups(Math.ceil(n / 64));
  p.end();
  e.copyBufferToBuffer(ob, 0, rb, 0, n * 48);
  d.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const data = new Float32Array(rb.getMappedRange().slice(0));
  for (const x of [ub, ob, rb]) x.destroy();
  return { data, min: bake.pmin, dims: bake.pdims, spacing: bake.spacing, ms: performance.now() - t0 };
}
export const compileBounce = (d) => {
  const j = d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: shader(d, TRACE, 'heirBounceTrace'), entryPoint: 'main' },
  });
  j.catch(() => {});
  return j;
};

function box(src, dst, dims, axis, rad) {
  const st = [1, dims[0], dims[0] * dims[1]][axis],
    n = dims[axis],
    N = src.length;
  for (let i = 0; i < N; i++) {
    if (Math.floor(i / st) % n) continue;
    let s = 0;
    for (let c = 0; c < Math.min(rad, n); c++) s += src[i + c * st];
    for (let c = 0; c < n; c++) {
      if (c + rad < n) s += src[i + (c + rad) * st];
      if (c - rad - 1 >= 0) s -= src[i + (c - rad - 1) * st];
      dst[i + c * st] = s;
    }
  }
}
function blur(a, dims, rad, passes = 2) {
  let x = Float32Array.from(a),
    y = new Float32Array(a.length);
  for (let p = 0; p < passes; p++)
    for (let ax = 0; ax < 3; ax++) {
      box(x, y, dims, ax, rad[ax]);
      [x, y] = [y, x];
    }
  return x;
}

export function bounceField(T, k, { room, top = () => 1 }) {
  const [nx, ny, nz] = T.dims,
    N = nx * ny * nz,
    D = T.data,
    sp = T.spacing;
  const R = new Int8Array(N),
    E = new Int8Array(N),
    H = new Float32Array(N);
  const ch = [0, 1, 2, 3].map(() => new Float32Array(N)),
    V = new Float32Array(N),
    W = new Float32Array(N),
    L = new Float32Array(N);
  const sum = [],
    cnt = [],
    col = [0, 0, 0];
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        const px = T.min[0] + x * sp,
          py = T.min[1] + y * sp,
          pz = T.min[2] + z * sp;
        const m = (R[i] = room(px, py, pz, 0));
        E[i] = m >= 0 ? m : room(px, py, pz, -0.6);
        H[i] = E[i] >= 0 ? py / top(E[i]) : 0;
        if (D[i * 12 + 11] < 0) continue;
        V[i] = 1;
        for (let c = 0; c < 4; c++) ch[c][i] = D[i * 12 + c] + k.leafFrom * D[i * 12 + 4 + c];
        if (m < 0) continue;
        W[i] = 1;
        L[i] = ch[3][i];
        if (H[i] < k.low) {
          sum[m] = (sum[m] || 0) + L[i];
          cnt[m] = (cnt[m] || 0) + 1;
          for (let c = 0; c < 3; c++) col[c] += D[i * 12 + 8 + c];
        }
      }
  const one = [1, 1, 1],
    w1 = blur(V, T.dims, one, 1),
    w3 = blur(V, T.dims, one, 3);
  const S = ch.map((a) => {
    const b1 = blur(a, T.dims, one, 1),
      b3 = blur(a, T.dims, one, 3),
      o = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const near = w1[i] > 1e-3 ? b1[i] / w1[i] : b3[i] / Math.max(w3[i], 1e-3);
      o[i] = V[i] ? a[i] + (near - a[i]) * Math.min(1, k.soft * 2) : near;
    }
    return o;
  });
  const rr = Math.max(1, Math.round(k.spread / sp)),
    rad = [rr, Math.max(1, rr >> 1), rr];
  const ww = blur(W, T.dims, rad),
    wl = blur(L, T.dims, rad);
  const out = new Float32Array(N * 4),
    tot = [],
    G = new Float32Array(N),
    M = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const m = R[i];
    if (m < 0 || !cnt[m]) continue;
    const usual = sum[m] / cnt[m],
      ref = Math.max(usual + (wl[i] / Math.max(ww[i], 1e-3) - usual) * k.local, 1e-5);
    let v = k.gain * Math.max(0, S[3][i] / ref - k.from);
    v = (k.most * v) / Math.sqrt(k.most * k.most + v * v);
    const t = Math.min(1, Math.max(0, (H[i] - k.low * 0.85) / (k.low * 0.6)));
    v *= 1 + (k.high - 1) * t * t * (3 - 2 * t);
    G[i] = v;
    M[i] = 1;
    if (V[i] && H[i] < k.low) {
      const a = (tot[m] ||= [0, 0]);
      a[0] += v;
      a[1]++;
    }
  }
  const g1 = blur(G, T.dims, one, 1),
    m1 = blur(M, T.dims, one, 1);
  const back = Array.from(tot, (a) => (a ? k.pay * (1 - 1 / (1 + a[0] / a[1])) : 0));
  for (let i = 0; i < N; i++) {
    if (E[i] < 0) continue;
    const v = M[i] ? G[i] : g1[i] / Math.max(m1[i], 1e-3),
      l = Math.hypot(S[0][i], S[1][i], S[2][i]);
    if (l > 1e-9) for (let c = 0; c < 3; c++) out[i * 4 + c] = (S[c][i] / l) * v;
    else out[i * 4 + 1] = v;
    out[i * 4 + 3] = back[E[i]] || 0;
  }
  const cy = Y(...col) || 1,
    t0 = col.map((c) => (Math.max(c, 1e-6) / cy) ** k.hue),
    ty = Y(...t0),
    tint = t0.map((c) => c / ty);
  const mean = back.reduce((s, b) => s + b, 0) / Math.max(back.length, 1) / Math.max(k.pay, 1e-3),
    added = mean / Math.max(1 - mean, 0.1);
  return { out, tint, back, hold: tint.map((c) => 1 / (1 + added * (c - 1) * 0.5)) };
}

const half = (a) => {
  if (typeof Float16Array !== 'undefined') return new Float16Array(a);
  const o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = toHalf(a[i]);
  return o;
};

export async function installBounce(r, T, house, o = {}, pc = r.post) {
  const d = r.device;
  if (!pc?.mk || !pc.P?.gather || !T || !r.probeInfo) return null;
  pc.heirBounce?.dispose();
  const K = { buffer: d.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
  const field = d.createTexture({
    size: T.dims,
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'heir.bounce',
  });
  field.v = field.createView();
  const F = { on: true, set: { ...BOUNCE, ...o }, trace: T, stats: {} };
  F.update = (v = {}) => {
    Object.assign(F.set, v);
    const k = F.set,
      G = T.field || bounceField(T, k, house);
    d.queue.writeTexture(
      { texture: field },
      G.half || half(G.out),
      { bytesPerRow: T.dims[0] * 8, rowsPerImage: T.dims[1] },
      T.dims,
    );
    const occ = pc.heirContact?.on ? 3.0 : 2.0;
    d.queue.writeBuffer(
      K.buffer,
      0,
      new Float32Array([
        k.leaf,
        k.recess,
        k.dir,
        k.amount,
        ...G.tint,
        k.open,
        k.guard,
        k.debug,
        occ,
        0.6,
        ...G.hold,
        k.taper,
        k.floor,
        k.bloom,
        k.cap,
        0,
        k.close,
        k.closeAt,
        k.closeTo,
        0,
      ]),
    );
    F.stats = { ms: Math.round(T.ms), back: G.back, tint: G.tint };
  };
  F.update();
  F.live = () => F.on && !!r.probeInfo?.enabled;
  const drop = await addMass(
    r,
    {
      name: 'bounce',
      fn: 'heirBounceGain',
      binds: ['field:3', KU],
      wgsl: GAIN,
      res: { field, BK: K },
      live: () => F.live(),
    },
    pc,
  );
  const feat = { name: 'hrform-bounce', owner: 'form', dispose: () => F.dispose() };
  r.features.push(feat);
  F.dispose = () => {
    drop();
    field.destroy();
    K.buffer.destroy();
    const i = r.features.indexOf(feat);
    if (i >= 0) r.features.splice(i, 1);
    if (pc.heirBounce === F) pc.heirBounce = null;
  };
  pc.heirBounce = F;
  return F;
}

export const bounceAmount = (t) => {
  const k = t.form_bounce ?? 0;
  return t.heir === 0 || t.h_form === 0 || !(k > 0) ? 0 : +k;
};
