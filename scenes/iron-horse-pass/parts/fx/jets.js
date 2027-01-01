//
//
//
//
import { add, sub, mul, mad, dot, cross, norm, len, clamp, mix, smooth, hash, qrot, apply, curve } from './util.js';

export const JET = {
  //
  reach: 4.4,
  fast: 0.55,
  t1: 0.18,
  t2: 0.55,
  creep: 0.2,
  duty: 0.65,
  sweep: -0.45,
  sweep0: -0.8,
  steer: 0.2,
  fan: 0.6,
  slowR: 0.4,
  pwV: 0.4,
  carry: 0.75,
  carryT: 0.55,
  keep: 0.06,
  wind: 0.3,
  sag: 0.35,
  trail: 1.5,
  r0: 0.05,
  spread: 0.17,
  grow: 0.22,
  open: 0.1,
  lift: 0.7,
  liftT: 1.2,
  roll: 1.0,
  rollR: 0.6,
  turb: 0.3,
  flat: 0.55,
  wide: 3.0,
  //
  core: 4,
  jL: 0.4,
  jW0: 0.06,
  jW: 0.24,
  jF: 6,
  jB: 1.2,
  bleed: 0.35,
  //
  tau: 2.3,
  dil: 0.6,
  life: 2.4,
  lifeV: 0.6,
  ero: 0.75,
  ero0: 0.15,
  crisp: 1.0,
  asp: 1.25,
  stretch: 2.0,
  fade: 0.12,
  dec: 13,
  rest: 0.1,
  young: 0.3,
  old0: 0.2,
  old1: 0.55,
  szV: 1.3,
  n: 18,
  sat: 2,
  satK: 0.8,
  nw: 18,
  wispA: 0.35,
  wispL: 1.3,
  free: 0.6,
  gEnd: 3.0,
  farK: 0.6,
  churn: 0.05,
  //
  clear: 0.8,
  clearY: 0.3,
  cap: 0.75,
  slipK: 0.22,
  slipR: 0.4,
  slipL: 0.7,
  slipA: 0.2,
  //
  dReach: 6.5,
  dSize: 2.5,
  dDip: 3.6,
  dLift: 0.5,
  dLife: 0.9,
  dTau: 1.5,
  dDuty: 0.25,
  dEnd: 1.1,
  dLean: -0.7,
  dCarry: 0.6,
  dFan: 0.3,
  dDec: 12,
  dJL: 0.55,
  dCore: 2,
  dFill: 0.6,
  dTilt: 0.4,
  dB: 1.15,
  dRoll: 0.9,
  //
  sun: 1.75,
  amb: 1.2,
  ambS: 0.78,
  desat: 0.38,
  knee: 3.6,
  shade: 1.0,
  ao: 1.0,
  hk: 0.65,
  f0: 0.33,
  f1: 2.3,
  con: 1.4,
  top: 0.25,
  shd: 0.04,
  shadeUp: 0.9,
  fill: 0.3,
  glow: 0.6,
  macro: 1.5,
  mf: 0.16,
  ms2: 2.0,
  soft: 0.6,
};

const AN = 128,
  NB = 8,
  NL = 4,
  NW = 4,
  NT = NB + NL + NW,
  T_LOOSE = NB,
  T_WISP = NB + NL;
const CAP = 1024,
  ST = 28,
  GX = 32,
  GY = 12,
  GZ = 16,
  NC = GX * GY * GZ,
  PD = [16, 8, 8];

//
const DRAW = /*wgsl*/ `
struct U { vp: mat4x4f, cam: vec4f, go: vec4f, gx: vec4f, gz: vec4f, sun: vec4f, sunE: vec4f, k0: vec4f, k1: vec4f, k2: vec4f, fa: vec4f, fb: vec4f };
@group(0) @binding(0) var<uniform> U0: U;
@group(0) @binding(1) var<storage, read> S: array<vec4f>;
@group(0) @binding(2) var AT: texture_2d_array<f32>;
@group(0) @binding(3) var SM: sampler;
@group(0) @binding(4) var DP: texture_depth_2d;
@group(0) @binding(5) var NZ: texture_3d<f32>;
@group(0) @binding(6) var SR: sampler;
@group(0) @binding(7) var LS: texture_3d<f32>;
@group(0) @binding(8) var LA: texture_3d<f32>;
@group(0) @binding(9) var LG: texture_3d<f32>;
@group(0) @binding(10) var FG: texture_3d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) @interpolate(flat) i: u32, @location(2) m: vec4f, @location(3) li: vec4f, @location(4) sh: vec4f, @location(5) g: vec3f };
fn hg(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (12.566 * k * sqrt(k)); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let q = vec2f(f32((50u >> vi) & 1u), f32((44u >> vi) & 1u) * 2.0 - 1.0);
  let b = ii * 7u; let A = mix(S[b], S[b + 1u], q.x); let B = mix(S[b + 2u], S[b + 3u], q.x);
  let w = A.xyz + B.xyz * q.y; let c = U0.vp * vec4f(w, 1.0);
  let ctr = (S[b].xyz + S[b + 1u].xyz) * 0.5; let rd = normalize(ctr - U0.cam.xyz);
  let d = mix(ctr, w, 0.7) + rd * length(B.xyz) * 0.3 - U0.go.xyz;
  let g = vec3f(dot(d, U0.gx.xyz), d.y * U0.go.w, dot(d, U0.gz.xyz));
  let mu = dot(rd, U0.sun.xyz);
  // scene sun (undoing the probe's phase) and sky from the shared light pass
  let E0 = textureSampleLevel(LS, SM, g + vec3f(0.0, 0.1, 0.0), 0.0).rgb / (3.1416 * (mix(hg(mu, 0.5), hg(mu, -0.3), 0.4) + 0.05));
  var E = mix(E0, U0.sunE.rgb, U0.sunE.w);
  E = mix(E, vec3f(dot(E, vec3f(0.3, 0.6, 0.1))), U0.k0.z) * U0.k0.x;
  let amb = textureSampleLevel(LA, SM, g, 0.0).rgb * U0.k0.y;
  let br = S[b + 6u].w;
  let li = (E * (0.3 + 0.25 * pow(mu * 0.5 + 0.5, 3.0) + min(hg(mu, 0.6), 0.5) * U0.sun.w) + amb) * br;
  let sh = (E * U0.k1.z + amb * U0.k1.w * vec3f(0.92, 0.98, 1.08)) * br;
  let m = vec3f((dot(w, U0.fa.xyz) - U0.fa.w) / U0.k2.z, w.y - U0.fb.w, dot(w, U0.fb.xyz)) * U0.k2.y;
  return VO(c, vec4f(B.w, q.y, A.w, q.y * normalize(B.xyz + vec3f(0.0, 1e-5, 0.0)).y), b, vec4f(m, c.w), vec4f(li, 0.0), vec4f(sh, length(B.xyz)), g);
}
struct MO { @location(0) c: vec4f, @location(1) aux: vec4f };
@fragment fn fs(in: VO) -> MO {
  let D = S[in.i + 4u]; let M = S[in.i + 5u]; let G = S[in.i + 6u];
  let n1 = textureSampleLevel(NZ, SR, in.m.xyz, 0.0);
  let n2 = textureSampleLevel(NZ, SR, in.m.xyz * vec3f(1.7, 2.3, 2.3) + (n1.rga - 0.5) * 0.4, 0.0);
  var tau: f32; var rel: f32; var k = U0.k1.x;
  if (D.x < 0.0) {
    // jet: dense core that streaks and frays as it opens
    let u = mix(G.x, G.y, in.uv.x); let y = in.uv.y; let fl = mix(D.z, D.w, u);
    let a = textureSampleLevel(NZ, SR, vec3f(fl * 0.5, y * 0.3 + D.y, D.y * 3.1), 0.0);
    let b = textureSampleLevel(NZ, SR, vec3f(fl * 1.3, y * 0.7 + a.a * 0.4, D.y * 1.7), 0.0);
    let r = (y + (a.a - 0.5) * 0.8 * (0.2 + u)) * 1.25;
    let st = (a.r - 0.5) * 1.6 + (a.b - 0.45) + (b.g - 0.5) * 1.4 + (b.r - 0.5);
    tau = in.uv.z * max(exp(-r * r * 2.2) * exp2(st * (1.0 + 3.0 * u)) - 0.25 * u, 0.0) * (1.0 - smoothstep(0.7, 1.0, abs(y)));
    rel = 0.65 + 0.4 * st;
  } else {
    let uv = clamp(vec2f(in.uv.x * G.z, in.uv.y) * 0.5 + 0.5 + (n1.ar - 0.5) * U0.k2.w * M.w, vec2f(0.0), vec2f(1.0));
    var t = textureSampleLevel(AT, SM, uv, i32(D.x), G.x);
    if (D.z > 0.01) { t = mix(t, textureSampleLevel(AT, SM, uv, i32(D.y), G.x), D.z); }
    let mac = ((n1.r - 0.5) * 1.8 + (n1.g - 0.5) * 0.7 + (n2.b - 0.45) * 0.8 + (n2.r - 0.5) * 0.7) * U0.k2.x * M.w;
    // condensation threshold: thin parts evaporate first
    let c = max(t.a * (0.85 + 0.3 * t.b) * (1.0 + mac) + mac * 0.2 * saturate(t.a * 4.0), 0.0);
    var e = max(c - D.w, 0.0) / max(1.0 - D.w, 0.2);
    e = mix(e, smoothstep(0.04, 0.3, e) * (0.75 + 0.25 * e), M.z);
    tau = e * in.uv.z;
    rel = mix(t.g, t.r, G.y);
    k *= saturate(in.uv.z / 1.5 + 0.3);
  }
  let z = in.m.w; let sf = max(in.sh.w * U0.cam.w, 0.06);
  let dep = textureLoad(DP, vec2i(in.pos.xy), 0);
  tau *= saturate((select(1e9, 0.25 / max(dep, 1e-9), dep > 0.0) - z) / sf + 0.5) * saturate((z - 0.5) / 2.0);
  let al = 1.0 - exp(-tau);
  if (al < 0.004) { discard; }
  let f = saturate(textureSampleLevel(LG, SM, in.g, 0.0).r + (rel - 0.55) * k + in.uv.w * U0.k1.y);
  var col = mix(in.sh.rgb, in.li.rgb, f);
  col = col / (1.0 + col / U0.k0.w);
  col = col * textureLoad(FG, vec3u(1u, 0u, 0u), 0).rgb + textureLoad(FG, vec3u(0u), 0).rgb;
  return MO(vec4f(min(col * al, vec3f(60.0)), al), vec4f(M.xy * al, al / clamp(z, 0.25, 20000.0), al));
}`;

//
export function atlasTexture(d, raw) {
  const M = AN * AN * NT,
    mips = 5;
  const tex = d.createTexture({
    size: [AN, AN, NT],
    mipLevelCount: mips,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  let px = new Uint8Array(M * 4);
  for (let c = 0; c < 4; c++) {
    let v = 0;
    for (let i = 0; i < M; i++) {
      v = ((i % AN ? v : 0) + raw[c * M + i]) & 255;
      px[i * 4 + c] = v;
    }
  }
  for (let l = 0, n = AN; l < mips; l++, n >>= 1) {
    d.queue.writeTexture({ texture: tex, mipLevel: l }, px, { bytesPerRow: n * 4, rowsPerImage: n }, [n, n, NT]);
    const h = n >> 1,
      nx = new Uint8Array(h * h * NT * 4);
    for (let y = 0; y < h * NT; y++)
      for (let x = 0; x < h; x++)
        for (let c = 0; c < 4; c++) {
          const i = (y * 2 * n + x * 2) * 4 + c;
          nx[(y * h + x) * 4 + c] = (px[i] + px[i + 4] + px[i + n * 4] + px[i + n * 4 + 4] + 2) >> 2;
        }
    px = nx;
  }
  return tex;
}

export async function makeJetRenderer(ctx) {
  const d = ctx.device,
    BU = GPUBufferUsage,
    TU = GPUTextureUsage;
  const asset = Promise.resolve(ctx.loadAsset('fx-jets.bin', true)).catch(() => null);
  const md = await ctx.shader(DRAW, 'fx-jetdraw');
  const T = {
    u: { buffer: {} },
    r: { buffer: { type: 'read-only-storage' } },
    a: { texture: { viewDimension: '2d-array' } },
    s: { sampler: {} },
    d: { texture: { sampleType: 'depth' } },
    3: { texture: { viewDimension: '3d' } },
  };
  const lD = d.createBindGroupLayout({
    entries: [...'urasd3s3333'].map((s, binding) => ({ binding, visibility: 3, ...T[s] })),
  });
  const bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    tg1 = { format: 'rgba16float', blend: { color: bl, alpha: bl } };
  const pD = await d.createRenderPipelineAsync({
    label: 'fx-jetdraw',
    layout: d.createPipelineLayout({ bindGroupLayouts: [lD] }),
    vertex: { module: md, entryPoint: 'vs' },
    fragment: { module: md, entryPoint: 'fs', targets: [tg1, tg1] },
  });
  const raw = await asset;
  return (W, steam, noise, share, atlas) => {
    if (!atlas) {
      if (!raw || raw.byteLength !== AN * AN * NT * 4) return null;
      atlas = atlasTexture(d, new Uint8Array(raw.buffer || raw, raw.byteOffset || 0, raw.byteLength));
    }
    const sr = d.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
      }),
      smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const res = [atlas],
      own = (x) => (res.push(x), x),
      buf = (size, usage = BU.UNIFORM) => own(d.createBuffer({ size, usage: usage | BU.COPY_DST }));
    const U = new Float32Array(60),
      data = new Float32Array(CAP * ST),
      tmp = new Float32Array(CAP * ST),
      key = new Float32Array(CAP),
      ord = new Uint16Array(CAP),
      DU = new Float32Array(108);
    const uB = buf(U.byteLength),
      sB = buf(data.byteLength, BU.STORAGE),
      kB = buf(16),
      aB = buf(16),
      gS = buf(432),
      gA = buf(432);
    d.queue.writeBuffer(kB, 0, new Float32Array([1, 0, 0, 0]));
    const t3 = (size, format = 'rgba16float', usage = TU.STORAGE_BINDING) =>
      own(d.createTexture({ size, dimension: '3d', format, usage: usage | TU.TEXTURE_BINDING }));
    const one = t3([1, 1, 1], 'rgba16float', TU.COPY_DST);
    d.queue.writeTexture({ texture: one }, new Uint16Array([0, 0x3c00, 0, 0]), { bytesPerRow: 8 }, [1, 1, 1]);
    const lg = t3([GX, GY, GZ], 'r8unorm', TU.COPY_DST),
      [v1, vS, vA, vF] = [one, t3(PD), t3(PD), t3([2, 1, 1])].map((x) => x.createView());
    const bS = share.gL(gS, v1, vS),
      bA = share.gL(gA, v1, vA),
      bF = share.gL(gS, v1, vF);
    const bind = [
      { buffer: uB },
      { buffer: sB },
      atlas.createView({ dimension: '2d-array' }),
      smp,
      null,
      noise.createView(),
      sr,
      vS,
      vA,
      lg.createView(),
      vF,
    ];
    const den = new Float32Array(NC),
      occ = new Float32Array(NC),
      out = new Uint8Array(NC);
    const sun = norm(Array.from(ctx.layout.SUN_DIR || [0, 1, 0])),
      sunE = Array.from(ctx.sunE || [3, 2.5, 2]);
    let sim = makeStrokes(ctx, W, steam),
      n = 0,
      Tg = null,
      rect,
      cold = true;
    const R = {
      get strokes() {
        return sim.strokes;
      },
      get sim() {
        return sim;
      },
      get count() {
        return n;
      },
      get active() {
        return n > 0 || cold;
      },
      idle() {
        n = 0;
      },
      rebuild() {
        sim = makeStrokes(ctx, W, steam);
      },
      update(t, fr) {
        n = 0;
        const gain = ctx.param('fx.steam', 1);
        if (gain <= 0) return;
        const J = JET,
          m = fr.viewProj,
          pm = fr.prevViewProj || m,
          cam = fr.camPos,
          dt = fr.dt ?? 1 / 60;
        const sy = Math.hypot(m[1], m[5], m[9]),
          sx = Math.hypot(m[0], m[4], m[8]),
          pxa = 2 / sy / fr.height;
        let x0 = 9,
          y0 = 9,
          x1 = -9,
          y1 = -9;
        const pr = (M, i, x, y, z) => M[i] * x + M[i + 4] * y + M[i + 8] * z + M[i + 12];
        //
        const quad = (p, e, vel) => {
          if (n >= CAP) return -1;
          const w = pr(m, 3, p[0], p[1], p[2]);
          if (w < -e) return -1;
          const ww = Math.max(w, 0.3),
            x = pr(m, 0, p[0], p[1], p[2]) / ww,
            y = pr(m, 1, p[0], p[1], p[2]) / ww,
            ex = (e * sx) / ww,
            ey = (e * sy) / ww;
          if (x - ex > 1 || x + ex < -1 || y - ey > 1 || y + ey < -1) return -1;
          if (w < e) {
            x0 = y0 = -1;
            x1 = y1 = 1;
          } else {
            x0 = Math.min(x0, x - ex);
            x1 = Math.max(x1, x + ex);
            y0 = Math.min(y0, y - ey);
            y1 = Math.max(y1, y + ey);
          }
          const o = n * ST,
            bx = p[0] - vel[0] * dt,
            by = p[1] - vel[1] * dt,
            bz = p[2] - vel[2] * dt,
            wb = Math.max(0.3, pr(pm, 3, bx, by, bz));
          tmp[o + 20] = clamp((x - pr(pm, 0, bx, by, bz) / wb) * 0.5, -0.5, 0.5);
          tmp[o + 21] = clamp((y - pr(pm, 1, bx, by, bz) / wb) * -0.5, -0.5, 0.5);
          key[n] = w;
          ord[n] = n;
          n++;
          return o;
        };
        const v4 = (o, v, w, s = 1) => {
          tmp[o] = v[0] * s;
          tmp[o + 1] = v[1] * s;
          tmp[o + 2] = v[2] * s;
          tmp[o + 3] = w;
        };
        const f4 = (o, a, b, c, e) => {
          tmp[o] = a;
          tmp[o + 1] = b;
          tmp[o + 2] = c;
          tmp[o + 3] = e;
        };
        const emit = (p, r, ax, hl, tau, th, tile, spin, vel, morph, tile2, crisp, bright, mac) => {
          if (tau < 0.012) return;
          const o = quad(p, Math.max(r, hl), vel);
          if (o < 0) return;
          const toC = sub(cam, p),
            dist = len(toC) || 1,
            v = mul(toC, 1 / dist),
            q = mad(ax, v, -dot(ax, v)),
            al = len(q);
          let rt = norm([v[2] + 1e-3, 0, -v[0]]);
          const an = mul(q, 1 / Math.max(al, 1e-4));
          if (dot(an, rt) < 0) rt = mul(rt, -1);
          const ka = smooth(0.02, 0.35, al);
          let X = norm(add(mul(an, ka), mul(rt, 1.001 - ka))),
            Y = cross(v, X);
          const cs = Math.cos(spin),
            sn = Math.sin(spin);
          [X, Y] = [add(mul(X, cs), mul(Y, sn)), add(mul(Y, cs), mul(X, -sn))];
          if (Y[1] < 0) Y = mul(Y, -1);
          const h = mix(r, hl, al),
            kx = dot(sun, X);
          v4(o, mad(p, X, -h), tau * gain);
          v4(o + 4, mad(p, X, h), tau * gain);
          v4(o + 8, Y, -1, r);
          v4(o + 12, Y, 1, r);
          f4(o + 16, tile, tile2, morph, th);
          tmp[o + 22] = crisp;
          tmp[o + 23] = mac;
          f4(
            o + 24,
            Math.max(bright < 0 ? 2 : 0, Math.log2((AN * dist * pxa) / (r * 2))),
            Math.min(1, Math.abs(kx) * 1.3),
            kx < 0 ? -1 : 1,
            Math.abs(bright),
          );
        };
        const ribbon = (A, B, vel, bright, seed) => {
          if (A.tau < 0.01 && B.tau < 0.01) return;
          const o = quad(mul(add(A.w, B.w), 0.5), Math.max(A.wd, B.wd) + len(sub(A.w, B.w)) / 2, vel);
          if (o < 0) return;
          key[n - 1] -= 0.3;
          v4(o, A.w, A.tau * gain);
          v4(o + 4, B.w, B.tau * gain);
          v4(o + 8, A.s, 0, A.wd);
          v4(o + 12, B.s, 1, B.wd);
          f4(o + 16, -1, seed, A.f, B.f);
          tmp[o + 22] = 0;
          tmp[o + 23] = 0;
          f4(o + 24, A.u, B.u, 1, bright);
        };
        sim.emit(t, cam, emit, ribbon);
        if (!n) return;
        const idx = ord.subarray(0, n).sort((a, b) => key[b] - key[a] || a - b);
        for (let i = 0; i < n; i++) {
          const s = idx[i] * ST;
          for (let k = 0; k < ST; k++) data[i * ST + k] = tmp[s + k];
        }
        rect = [Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1)];
        //
        const F = sim.frame(t),
          ax = [F.a, [0, 1, 0], F.b],
          N3 = [GX, GY, GZ],
          lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9],
          C = [];
        for (let i = 0; i < n; i++) {
          const o = i * ST;
          if (data[o + 16] < 0) continue;
          const p = [(data[o] + data[o + 4]) / 2, (data[o + 1] + data[o + 5]) / 2, (data[o + 2] + data[o + 6]) / 2],
            r = Math.hypot(data[o + 8], data[o + 9], data[o + 10]),
            l = ax.map((a) => dot(a, p));
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], l[k] - r);
            hi[k] = Math.max(hi[k], l[k] + r);
          }
          C.push([l, r, Math.min(data[o + 3], 2.5) * (1 - data[o + 19])]);
        }
        if (!C.length) {
          const l = ax.map((a) => dot(a, data.subarray(0, 3)));
          for (let k = 0; k < 3; k++) lo[k] = hi[k] = l[k];
        }
        const cs = [0, 1, 2].map(
          (k) => 1.25 ** Math.ceil(Math.log(Math.max([6, 3, 4][k], (hi[k] - lo[k]) * 1.1) / N3[k]) / Math.log(1.25)),
        );
        const og = [0, 1, 2].map((k) => Math.floor((lo[k] + hi[k]) / 2 / cs[k] - N3[k] / 2) * cs[k]),
          vol = cs[0] * cs[1] * cs[2];
        den.fill(0);
        for (const [l, r, a] of C) {
          const c = [0, 1, 2].map((k) => (l[k] - og[k]) / cs[k] - 0.5),
            e = cs.map((s) => Math.max(1.2, (r * 0.9) / s)),
            w = (a * r * r * 0.9) / vol / (e[0] * e[1] * e[2] * 1.2);
          const b0 = c.map((v, k) => Math.max(0, Math.ceil(v - e[k]))),
            b1 = c.map((v, k) => Math.min(N3[k] - 1, Math.floor(v + e[k])));
          for (let k = b0[2]; k <= b1[2]; k++)
            for (let j = b0[1]; j <= b1[1]; j++)
              for (let i = b0[0]; i <= b1[0]; i++) {
                const s = 1 - ((i - c[0]) / e[0]) ** 2 - ((j - c[1]) / e[1]) ** 2 - ((k - c[2]) / e[2]) ** 2;
                if (s > 0) den[i + GX * (j + GY * k)] += w * s;
              }
        }
        //
        const K = norm([sun[0], sun[1] + J.shadeUp, sun[2]]),
          path = cs[1] / K[1],
          sx_ = (dot(K, F.a) * path) / cs[0],
          sz_ = (dot(K, F.b) * path) / cs[2];
        const ix = Math.floor(sx_),
          iz = Math.floor(sz_),
          fx = sx_ - ix,
          fz = sz_ - iz,
          L2 = GX * GY;
        const oc = (i, j, k) => (i < 0 || k < 0 || i >= GX || k >= GZ ? 0 : occ[i + GX * j + L2 * k]);
        for (let j = GY - 1; j >= 0; j--)
          for (let k = 0; k < GZ; k++)
            for (let i = 0; i < GX; i++) {
              const c = i + GX * j + L2 * k,
                a = i + ix,
                b = k + iz,
                u = j + 1;
              occ[c] =
                den[c] * path +
                (u < GY
                  ? mix(mix(oc(a, u, b), oc(a + 1, u, b), fx), mix(oc(a, u, b + 1), oc(a + 1, u, b + 1), fx), fz)
                  : 0);
            }
        const sg = Math.max(1, 0.9 / cs[1]),
          lift = F.deck ? 0.08 : 0;
        for (let k = 0; k < GZ; k++)
          for (let i = 0; i < GX; i++) {
            const c0 = i + L2 * k;
            let tot = 0,
              cen = 0,
              up = 0;
            for (let j = 0; j < GY; j++) {
              const dd = den[c0 + GX * j];
              tot += dd;
              cen += dd * j;
            }
            cen = tot > 0.05 ? cen / tot : GY * 0.4;
            for (let j = GY - 1; j >= 0; j--) {
              const c = c0 + GX * j,
                dd = den[c] * cs[1],
                f = mix(
                  0.6 / (1 + J.shade * Math.min(occ[c], 3)) + 0.4 / (1 + J.ao * (up + dd / 2)),
                  clamp(0.5 + ((j - cen) / sg) * 0.4, 0, 1),
                  J.hk,
                );
              out[c] = 255 * smooth(0, 1, (f - J.f0 + lift) * J.f1);
              up += dd;
            }
          }
        d.queue.writeTexture({ texture: lg }, out, { bytesPerRow: GX, rowsPerImage: GY }, N3);
        const size = cs.map((c, k) => c * N3[k]),
          O = add(add(mul(F.a, og[0]), [0, og[1], 0]), mul(F.b, og[2]));
        DU.fill(0);
        DU.set([
          O[0],
          O[1] + 0.3,
          O[2],
          1,
          ...F.a,
          1,
          0,
          1,
          0,
          0,
          ...F.b,
          0,
          ...size,
          1,
          ...PD,
          0,
          cam[0],
          cam[1],
          cam[2],
          0.01,
          1,
          1,
          1,
          0,
          0,
          0,
          0,
          1,
          0,
          1,
          0,
          8,
        ]);
        DU[61] = 1;
        d.queue.writeBuffer(gS, 0, DU);
        DU[36] = 1;
        DU[37] = 0;
        d.queue.writeBuffer(gA, 0, DU);
        U.set(m, 0);
        U.set(
          [
            cam[0],
            cam[1],
            cam[2],
            J.soft,
            ...O,
            1 / size[1],
            ...mul(F.a, 1 / size[0]),
            0,
            ...mul(F.b, 1 / size[2]),
            0,
            ...sun,
            J.glow,
            sunE[0],
            sunE[1],
            sunE[2],
            F.deck ? J.dFill : J.fill,
            J.sun,
            J.amb,
            J.desat,
            J.knee,
            J.con,
            J.top,
            J.shd,
            J.ambS,
            J.macro,
            J.mf,
            J.ms2,
            J.churn,
            ...F.a,
            F.oa,
            ...F.b,
            F.ob,
          ],
          16,
        );
        d.queue.writeBuffer(uB, 0, U);
        d.queue.writeBuffer(sB, 0, data, 0, n * ST);
      },
      draw(e, tg) {
        if ((tg.format || 'rgba16float') !== 'rgba16float') return;
        if (!Tg || Tg.key !== tg.depthView) {
          Tg?.t.forEach((x) => x.destroy());
          const t = [0, 1].map(() =>
              d.createTexture({
                size: [tg.width, tg.height],
                format: 'rgba16float',
                usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
              }),
            ),
            v = t.map((x) => x.createView());
          d.queue.writeBuffer(aB, 0, new Float32Array([tg.width, tg.height, 1, 0]));
          bind[4] = tg.depthView;
          Tg = {
            key: tg.depthView,
            t,
            v,
            gD: d.createBindGroup({ layout: lD, entries: bind.map((resource, binding) => ({ binding, resource })) }),
            gC: share.gK(v[0], tg.depthView, kB),
            gA: share.gA(v[1], aB),
          };
        }
        const warm = cold;
        cold = false;
        if (!n && !warm) return;
        const r = n ? rect : [0, 0, 0.01, 0.01];
        if (!n) {
          U.fill(0);
          d.queue.writeBuffer(uB, 0, U);
          DU.fill(0);
          DU.set([1, 1, 1, 1], 16);
          DU[61] = 1;
          d.queue.writeBuffer(gS, 0, DU);
          d.queue.writeBuffer(gA, 0, DU);
        }
        const c = e.beginComputePass();
        c.setPipeline(share.pL);
        c.setBindGroup(0, tg.frameBG);
        for (const g of [bS, bA]) {
          c.setBindGroup(1, g);
          c.dispatchWorkgroups(...PD.map((v) => v / 4));
        }
        c.setBindGroup(1, bF);
        c.dispatchWorkgroups(1);
        c.end();
        let p = e.beginRenderPass({
          colorAttachments: Tg.v.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
        });
        p.setPipeline(pD);
        p.setBindGroup(0, Tg.gD);
        p.draw(6, n || 1);
        p.end();
        const blit = (view, pipe, g, W_, H_) => {
          const x = clamp(Math.floor((r[0] * 0.5 + 0.5) * W_) - 2, 0, W_ - 1),
            y = clamp(Math.floor((0.5 - r[3] * 0.5) * H_) - 2, 0, H_ - 1);
          p = e.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
          p.setPipeline(pipe);
          p.setBindGroup(0, g);
          p.setScissorRect(
            x,
            y,
            clamp(Math.ceil((r[2] * 0.5 + 0.5) * W_) + 2 - x, 1, W_ - x),
            clamp(Math.ceil((0.5 - r[1] * 0.5) * H_) + 2 - y, 1, H_ - y),
          );
          p.draw(3);
          p.end();
        };
        blit(tg.colorView, share.pK, Tg.gC, tg.width, tg.height);
        const A = ctx.param('fx.aux', 1) > 0 ? ctx.lensAux?.acquire?.('fx', e, { clear: true }) : null;
        if (A?.view && (A.format || 'rgba16float') === 'rgba16float') blit(A.view, share.pA, Tg.gA, A.width, A.height);
      },
      dispose() {
        res.forEach((x) => x.destroy());
        Tg?.t.forEach((x) => x.destroy());
      },
    };
    return R;
  };
}

const flat = (v) => norm([v[0], 0, v[2]]);

export function makeStrokes(ctx, W, steam) {
  const J = JET,
    tr = ctx.train,
    strokes = [],
    list = [];
  const slips = (ctx.physics.slips || []).filter((s) => Number.isFinite(s.t0) && Number.isFinite(s.t1));
  const axles = (tr.vehicles?.[0]?.axles || []).filter((a) => a.driven);
  const wx0 = axles.length ? -Math.max(...axles.map((a) => a.station + a.radius)) : -11.1,
    wx1 = axles.length ? -Math.min(...axles.map((a) => a.station - a.radius)) : -4.6,
    wR = axles[0]?.radius || 0.75;
  const jets = steam.jets.filter((j) => j.hi !== undefined),
    sideOf = (j) => Math.sign(j.position[2]) || 1;
  //
  for (const j of jets) {
    const side = sideOf(j),
      mates = jets.filter((o) => o !== j && !!o.deck === !!j.deck && sideOf(o) === side).length,
      per = mates || j.deck ? 1 : 2,
      off = (j.pulse ?? 0) / (2 * Math.PI) / per;
    let prev = null,
      k = 0,
      last = -9;
    for (let t = j.lo; t <= j.hi && list.length < 300; t += 1 / 120) {
      const q = tr.state(t),
        ph = ((q.beats ?? (q.crank ?? 0) / (Math.PI / 2)) / 4 - off) * per,
        cyc = Math.floor(ph),
        o = curve(j.open, t, 1),
        gap = 4 / Math.max(1.2, q.beatRate ?? 4) / (per * (mates + 1));
      if (
        ((prev !== null && cyc !== prev && o > 0.15) || (!k && o > (j.deck ? 0.95 : 0.5) && ph - cyc < 0.7)) &&
        t - last > gap * 0.5
      ) {
        list.push({ j, t0: t, side, o, gap, q, id: j.i * 131 + k, k });
        k++;
        last = t;
      }
      prev = cyc;
    }
  }
  list.sort((a, b) => a.t0 - b.t0);
  for (const s of list) {
    const { j, t0, side, q } = s,
      R = (k) => hash(s.id + 7, k),
      o = apply(tr.pose(0, t0), j.position),
      st = q.s + j.position[0],
      f = W.frame(st);
    const deck = !!j.deck || W.onDeck(st),
      X = flat(f.f),
      Z = mul(flat(f.r), side),
      rear = /rear|back/i.test(j.name || '');
    let slim = 0,
      lim = j.hi + (deck ? J.dEnd : J.gEnd) - t0;
    if (!deck)
      for (const S of slips) {
        slim = Math.max(slim, smooth(S.t0 - 1.3, S.t0 - 0.9, t0) * (1 - smooth(S.t1 + 0.5, S.t1 + 1, t0)));
        if (t0 < S.t0 - 0.9) lim = Math.min(lim, Math.max(0.7, S.t0 - 0.25 - t0));
      }
    if (slim > 0.5 && s.k & 1) continue;
    const air = W.airAt([o[0], o[1] + 0.5, o[2]], t0, deck ? 8 : 0.8),
      V = Math.max(0, q.speed || 0);
    const pw =
      (1 - J.pwV / 2 + J.pwV * R(1)) *
      (deck ? 1 : clamp(0.6 + 0.55 * (q.effort ?? 0.8), 0.75, 1.1)) *
      mix(0.6, 1, s.o) *
      (rear ? 0.85 : 1);
    const slow = deck ? 0 : 1 - smooth(4, 5.2, V); //
    const life = mix((deck ? J.dLife : J.life) * (0.85 + 0.3 * R(2)), J.slipL, slim);
    const g0 = deck ? f.p[1] + W.deckTop : W.ground(o, f),
      D = clamp(s.gap * (deck ? J.dDuty : J.duty), 0.1, 0.5) * mix(1, 0.7, slim);
    const nxt = list.find((o) => o.side === side && o.t0 > t0 + 0.05 && !!o.j.deck === !!j.deck),
      gapN = nxt ? nxt.t0 - t0 : 0;
    const E = slim < 0.5 && !deck && gapN > D && gapN < 1.2 ? gapN : D;
    const S = {
      ...s,
      o,
      X,
      Z,
      deck,
      slim,
      slow,
      V,
      life,
      D,
      E,
      pw,
      end: t0,
      seed: R(9),
      P: [],
      fall: clamp(o[1] - g0, 0.2, 1),
      slope: deck ? 0 : clamp((g0 - W.ground(mad(o, Z, 3), f)) / 3, -0.3, 0.6),
      size: (deck ? J.dSize : 1) * mix(1, 0.6, slim) * (0.8 + 0.2 * pw),
      reach: (deck ? J.dReach : J.reach * (1 + J.slowR * slow)) * pw * mix(1, J.slipR, slim),
      lean:
        (deck ? J.dLean : mix(J.sweep, J.sweep0, slow) + (rear ? -0.12 : 0.08)) + (R(3) - 0.5) * 0.2 - slim * J.slipA,
      wx: clamp(dot(air, X) * J.wind, -1, 1),
      wz: clamp(dot(air, Z) * J.wind, -0.2, 0.7),
      dip: J.dDip * (0.8 + 0.4 * R(8)),
      tau: J.tau * (deck ? J.dTau : 1 + 0.25 * slow) * mix(1, J.slipK, slim) * (0.75 + 0.25 * pw),
    };
    const path = Array.from({ length: 9 }, (_, i) => apply(tr.pose(0, t0 + (E * i) / 8), j.position));
    //
    const rolls = [0, 1, 2].map((i) => ({
      u: [0.12, 0.45, 0.8][i] + (R(10 + i) - 0.5) * 0.1,
      k: [1, 0.72, 0.45][i] * (0.9 + 0.2 * R(20 + i)),
      a: (R(30 + i) - 0.5) * 1.4,
      up: 0.5 + R(40 + i),
      ph: R(50 + i) * 6.28,
      sz: [1.25, 1.05, 0.9][i] * (0.85 + 0.3 * R(60 + i)),
    }));
    const n = Math.round(J.n * mix(1, 0.5, slim)),
      nw = slim > 0.5 ? 0 : Math.round(J.nw * (deck ? 0.4 : 1)),
      nb = E > D ? Math.round((J.n * 0.35 * (E - D)) / s.gap + 2) : 0;
    for (let i = 0; i < n + nw + nb; i++) {
      const h = (k) => hash(s.id * 61 + i, 100 + k),
        bl = i >= n + nw,
        wisp = i >= n && !bl,
        rl = rolls[i % 3],
        free = wisp || bl || h(1) < J.free;
      const u = clamp(free ? ((i % n) + h(2)) / n : rl.u + (h(2) - 0.5) * 0.22, 0, 1),
        te = bl ? D + ((E - D) * (i - n - nw + h(2))) / nb : u * D;
      //
      const ex = (k, c) => -Math.log(1 - c * h(k)),
        surv = clamp(1 + (deck ? 0.3 : J.lifeV) * (ex(5, 0.95) - 0.85), 0.55, 1.6);
      const pi = (te / E) * 8,
        i0 = Math.min(7, pi | 0),
        lf = Math.max(0.3, Math.min(life * surv * (wisp ? (deck ? 1.05 : J.wispL) : 1), lim - te)),
        lat = h(19) - 0.5,
        dv = h(22) - 0.5;
      S.end = Math.max(S.end, t0 + te + lf);
      S.P.push({
        tb: t0 + te,
        org: mad(path[i0], sub(path[i0 + 1], path[i0]), pi - i0),
        wisp,
        life: lf,
        dv,
        lat,
        k: deck
          ? wisp
            ? 0.5 + 0.6 * h(3)
            : 0.25 + 0.85 * h(3) ** 0.4
          : bl
            ? 0.5 + 0.3 * h(3)
            : free
              ? (1.05 - 0.45 * u) * (0.5 + 0.65 * h(3))
              : rl.k * (0.85 + 0.3 * h(3)),
        da: (deck ? J.dFan : J.fan) * (free ? (h(4) - 0.5) * 2 : rl.a + (h(4) - 0.5) * 0.6),
        th: free ? h(6) * 6.28 : rl.ph + (h(6) - 0.5) * 4,
        rr: 0.3 + 0.9 * h(7),
        up: (free ? 1 : rl.up) * (0.4 + 1.1 * h(8)),
        sz: deck
          ? (0.4 + 0.9 * h(3)) * (0.8 + 0.5 * h(9))
          : (free ? 0.85 : rl.sz) * (1 - J.szV / 2 + J.szV * h(9) ** 1.6 * 1.3),
        m: (0.45 + 0.6 * ex(10, 0.93)) * (bl ? J.bleed * 1.2 : 1.4 - 0.8 * u),
        tile: (h(11) * NB) | 0,
        lt: T_LOOSE + ((h(20) * NL) | 0),
        wt: T_WISP + ((h(12) * NW) | 0),
        spin: (h(14) - 0.5) * 0.35,
        sv: (h(15) - 0.5) * 0.2,
        n1: h(17) * 6.28,
        n2: h(18) * 6.28,
        axO: norm([-X[0] + Z[0] * lat * 0.6, 0.05 + 0.15 * dv - (deck ? J.dTilt : 0), -X[2] + Z[2] * lat * 0.6]),
        sats: Array.from({ length: wisp || bl || slim > 0.5 ? 0 : deck ? 2 : J.sat }, (_, c) => ({
          a: h(30 + c),
          b: (h(40 + c) - 0.5) * 1.6,
          d: 0.55 + 0.35 * h(50 + c),
          s: 0.35 + 0.4 * h(60 + c),
          tile: (h(70 + c) * NB) | 0,
        })),
      });
    }
    strokes.push(S);
  }
  //
  const travel = (a) => J.fast * (1 - Math.exp(-a / J.t1)) + (1 - J.fast) * (1 - Math.exp(-a / J.t2));
  function at(S, p, a, steer = 0) {
    const ang = S.lean + steer + p.da,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      s = S.reach * p.k * travel(a) + J.creep * a * p.k;
    let x =
        sa * s +
        S.V * ((S.deck ? J.dCarry : J.carry) * J.carryT * (1 - Math.exp(-a / J.carryT)) + J.keep * a) +
        S.wx * a,
      z = ca * s + S.wz * a;
    const g = 1 - Math.exp(-a / 0.45),
      open = smooth(0, J.open, a);
    const r = (J.r0 + ((J.spread * s) / S.size) * (0.8 + 0.2 * open) + J.grow * Math.sqrt(a) * open) * S.size * p.sz;
    //
    const rot = p.th + J.roll * (3 * (1 - Math.exp(-a / 0.5)) + 0.6 * a),
      rr = J.rollR * r * p.rr * g * (S.deck ? J.dRoll : 1),
      ra = Math.cos(rot) * rr,
      ru = Math.sin(rot) * rr,
      rl = p.lat * r * J.wide * g * (S.deck ? 0.4 : 1);
    x += sa * ra + ca * rl + (p.dv + 0.15) * J.trail * Math.min(a, 2) * S.size * (S.deck ? 0.2 : 1);
    z += ca * ra - sa * rl;
    const tb = J.turb * Math.min(a, 3) * S.size;
    x += Math.sin(p.n1 + a * 1.3) * tb;
    z += Math.cos(p.n2 + a * 1.1) * tb;
    const lift =
      (S.deck ? J.dLift : J.lift) * p.up * mix(1, 0.25, S.slim) * (1 - Math.exp(-Math.max(0, a - 0.2) / J.liftT));
    let y;
    if (S.deck) {
      y = -S.dip * (1 - Math.exp(-s / 6)) * (1 + p.dv * 0.8) + lift + ru;
      const k0 = -Math.min(s, 3) * 0.2 + r * 0.2 * g,
        e = r * 0.5;
      if (y > k0 - e) y = k0 - e + e * Math.tanh((y - k0 + e) / e);
    } else {
      y =
        -(Math.min(S.fall - 0.12 - 0.1 * S.slim, s * 0.3) + S.slope * Math.max(0, z - 0.8) * J.sag * (1 - S.slim)) +
        r * 0.55 * g +
        lift +
        ru * J.flat;
      const k0 = (J.cap * mix(1, 0.3, S.slim)) / 2;
      if (y > k0) y = k0 + k0 * Math.tanh((y - k0) / k0);
    }
    y += Math.sin(p.n2 * 1.7 + a) * tb * 0.4;
    z = Math.max(z, Math.min(r, 1) * 0.5 * g);
    return { w: [p.org[0] + S.X[0] * x + S.Z[0] * z, p.org[1] + y, p.org[2] + S.X[2] * x + S.Z[2] * z], r, s, y, z };
  }
  for (const S of strokes)
    for (const p of S.P) {
      const v = mad(mul(sub(at(S, p, 0.15).w, at(S, p, 0.1).w), 20), S.X, -S.V * 0.8);
      p.axY = len(v) > 0.1 ? norm(v) : p.axO;
      if (dot(p.axY, p.axO) < 0) p.axY = mul(p.axY, -1);
    }
  const frames = [false, true].map((deck) => {
    const l = strokes.filter((S) => S.deck === deck),
      S = l[l.length >> 1];
    return S && { deck, t: l[0].t0, a: S.X, b: [-S.X[2], 0, S.X[0]], o: dot(S.o, S.X), v: S.V * J.keep + S.wx };
  });
  const RN = 12;
  return {
    strokes,
    at,
    frame(t) {
      const F = (frames[1] && t > frames[1].t - 0.5) || !frames[0] ? frames[1] : frames[0];
      return F ? { ...F, oa: F.o + F.v * t, ob: 0.3 * t } : { a: [1, 0, 0], b: [0, 0, 1], oa: 0, ob: 0 };
    },
    emit(t, cam, emit, ribbon) {
      if (!strokes.some((S) => t >= S.t0 && t < S.end)) return;
      const P = tr.pose(0, t),
        TX = qrot(P.quaternion, [1, 0, 0]),
        TZ = qrot(P.quaternion, [0, 0, 1]);
      const loc = (w) => {
        const d = sub(w, P.position);
        return [dot(d, TX), d[1], dot(d, TZ)];
      };
      const C = loc(cam),
        sd = Math.sign(C[2]) || 1,
        zp = sd * 0.9;
      //
      const guard = (w, r) => {
        const l = loc(w),
          dz = l[2] - C[2],
          u = (zp - C[2]) / dz;
        if ((l[2] - zp) * sd < 0 || Math.abs(dz) < 0.1 || !(u >= 1)) return 1;
        const hx = C[0] + (l[0] - C[0]) * u,
          hy = C[1] + (l[1] - C[1]) * u,
          e = r * 0.7 * u;
        return (
          1 -
          J.clear *
            smooth(wx0 - 1 - e, wx0 + 0.5, hx) *
            smooth(wx1 + 0.5 + e, wx1 - 0.5, hx) *
            smooth(J.clearY - e, J.clearY + 0.4, hy) *
            smooth(2 * wR + 1.5 + e, 2 * wR + 0.5, hy)
        );
      };
      //
      const ahead = Math.atan2(C[0] + 4, Math.max(Math.abs(C[2]), 1)),
        steer = -J.steer * smooth(0.5, 1.1, ahead) * (1 - smooth(1.3, 1.55, ahead));
      for (const S of strokes) {
        if (t < S.t0) break;
        if (t >= S.end) continue;
        const fk = smooth(1, 8, -C[2] * S.side),
          st = S.deck ? 0 : steer * (1 - fk) * (1 - S.slim),
          sa = t - S.t0,
          JL = S.deck ? J.dJL : J.jL;
        //
        if (ribbon && sa < S.E + JL) {
          const cp = {
              org: apply(P, S.j.position),
              k: 1,
              da: 0,
              th: 0,
              rr: 0,
              up: 0.5,
              sz: 1,
              n1: 0,
              n2: 0,
              lat: 0,
              dv: -0.15,
            },
            pts = [],
            vel = mul(TX, S.V);
          const force = (te) =>
            te < 0
              ? 0
              : smooth(0, 0.04, te) *
                Math.max(
                  (1 - smooth(S.D * 0.35, S.D + 0.06, te)) * (1.15 - 0.5 * Math.min(1, te / S.D)),
                  S.E > S.D ? J.bleed * (1 - smooth(S.E - 0.05, S.E + 0.05, te)) : 0,
                );
          for (let i = 0; i <= RN; i++) {
            const u = i / RN,
              a = JL * u * (0.4 + 0.6 * u),
              q = at(S, cp, a, st),
              k = force(sa - a);
            pts.push({
              u,
              w: mad(q.w, S.X, -S.V * a),
              f: (t - a) * J.jF,
              wd: (J.jW0 + ((J.jW * q.s) / S.size) * (0.35 + 0.75 * k) * (1 + u)) * S.size,
              tau:
                J.core *
                (S.deck ? J.dCore : 1) *
                k *
                (1 - smooth(0.25, 1, u)) *
                (1 - S.slim) *
                (0.8 + 0.2 * S.pw) *
                (S.deck ? 1 - fk : 1),
            });
          }
          pts.forEach((p, i) => {
            const c = cross(norm(sub(pts[Math.min(RN, i + 1)].w, pts[Math.max(0, i - 1)].w)), norm(sub(cam, p.w)));
            p.s = norm(c);
            p.tau *= smooth(0.15, 0.5, len(c));
          });
          for (let i = 0; i < RN; i++) ribbon(pts[i], pts[i + 1], vel, J.jB, S.seed);
        }
        for (let i = 0; i < S.P.length; i++) {
          const p = S.P[i],
            a = t - p.tb;
          if (a <= 0 || a >= p.life) continue;
          const sideK = i & 1 ? 1 - fk : mix(1, S.deck ? 0.1 : J.farK, fk);
          if (sideK < 0.01) continue;
          const lf = a / p.life,
            base = S.tau * p.m * sideK;
          let tau = p.wisp
            ? base * J.wispA * (S.deck ? 0.6 : 1) * smooth(0.1, 0.4, lf) * (1 - smooth(0.45, 1, lf))
            : base *
              smooth(0.01, 0.08, a) *
              (J.rest * (1 - lf) +
                (1 - J.rest) * Math.exp(-(S.deck ? J.dDec : J.dec) * Math.max(0, lf - (S.deck ? 0.33 : J.fade)))) *
              (1 - smooth(0.7, 1, lf));
          if (tau < 0.012) continue;
          const q = at(S, p, a, st),
            r = q.r * (p.wisp ? 1.25 : 1);
          if (!p.wisp) tau *= clamp((0.6 * S.size) / Math.max(r, 0.15), 0.4, 1.6) ** J.dil;
          if (!S.deck) tau *= mix(1, guard(q.w, r), Math.max(S.slim, smooth(0.1, 0.5, a)));
          if (tau < 0.012) continue;
          const vel = mul(sub(at(S, p, a + 0.03, st).w, q.w), 1 / 0.03),
            th = J.ero * smooth(S.deck ? 0.4 : J.ero0, 1, lf) + 0.08 * S.slim;
          if (p.wisp) {
            emit(
              q.w,
              r * 0.8,
              p.axO,
              r * 0.8 * ((S.deck ? 1.4 : J.stretch) + 0.8 * lf),
              tau,
              0.05 + th * 0.7,
              p.wt,
              p.spin * 0.6,
              vel,
              0,
              0,
              0,
              1,
              1,
            );
            continue;
          }
          //
          const crisp = J.crisp * (1 - smooth(0.25, 0.6, lf)) * (1 - S.slim),
            rel = mad(vel, S.X, -S.V * 0.8),
            sp = len(rel),
            young = 1 - smooth(0.05, J.young, a);
          const old = Math.max(S.deck ? smooth(0.4, 0.8, lf) : smooth(J.old0, J.old1, lf), S.slim * 0.7),
            thin = S.slim > 0.5;
          const ax = young > 0 ? norm(add(mul(p.axY, young), mul(p.axO, 1 - young))) : p.axO;
          const str =
            J.asp +
            young * clamp((sp * 0.03) / Math.max(r, 0.1), 0, S.deck || thin ? 0.7 : 1.4) +
            (J.stretch - J.asp) * (S.deck ? 0.15 : 1) * Math.max(smooth(0.3, 0.9, lf), S.slim * 0.6);
          const bright = (S.deck ? J.dB : 1 + 0.12 * S.slow) + (J.jB - 1) * 0.6 * (1 - smooth(0.05, 0.6, a));
          emit(
            q.w,
            r,
            ax,
            r * str,
            tau,
            th,
            p.tile,
            p.spin * (1 - young) + p.sv * Math.min(a, 2),
            vel,
            thin ? 0.5 : old,
            p.lt,
            crisp,
            thin ? -bright : bright,
            thin ? 0.15 : (0.1 + old) * (S.deck ? 0.6 : 1),
          );
          for (const c of p.sats) {
            const k = (1 - young) * (1 - smooth(0.25, 0.55, lf)) * (1 - fk);
            if (k < 0.03) break;
            //
            const an = 0.2 + 2.7 * c.a + 0.5 * Math.sin(a * 1.5 + c.a * 6) * J.roll,
              cb = Math.cos(c.b),
              dd = c.d * r * (0.75 + 0.4 * lf),
              ox = Math.cos(an) * cb * dd * 1.3,
              oz = Math.sin(c.b) * dd;
            emit(
              [
                q.w[0] + S.X[0] * ox + S.Z[0] * oz,
                q.w[1] + Math.sin(an) * cb * dd * (S.deck ? -0.5 : 0.7),
                q.w[2] + S.X[2] * ox + S.Z[2] * oz,
              ],
              r * c.s,
              p.axO,
              r * c.s * 1.2,
              tau * J.satK * k,
              th,
              c.tile,
              c.a - 0.5,
              vel,
              0,
              0,
              crisp,
              bright,
              0.2,
            );
          }
        }
      }
    },
  };
}
