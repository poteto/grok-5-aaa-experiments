import { vkc, vkcFetch } from './vkc.js';

const NEAR = {
  gain: { v4: [1, 1, 1], v2: [1, 1, 1] },
  veg: { v4: [1, 1, 1], v2: [1, 1, 1] },
  bump: 1.0,
  ao: 1.0,
  mesh: 3.0,
  meshFar: 16,
  generic: 0.8,
  far0: 4,
  far1: 9,
};

let nearState = null;
export const nearActive = () => !!nearState;
export const nearPatches = () => (nearState ? nearState.patches : []);

const f5 = (v) => (+v).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f5).join(',')})`;
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

async function nearImage(device, url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = device.createTexture({
    size: [bmp.width, bmp.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: bmp }, { texture: t }, [bmp.width, bmp.height]);
  bmp.close();
  return t;
}
async function nearBin(url) {
  return new Uint8Array(await vkcFetch(url));
}

const pipes = new WeakMap();
function pipe(device, key, code) {
  let c = pipes.get(device);
  if (!c) pipes.set(device, (c = {}));
  return (
    c[key] ||
    (c[key] = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code, label: 'near-' + key }), entryPoint: 'main' },
    }))
  );
}
const job = (device, key, code, res, w, h) => {
  const p = pipe(device, key, code);
  return {
    p,
    bg: device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: res.map((r, i) => ({ binding: i, resource: r })),
    }),
    w: Math.ceil(w / 8),
    h: Math.ceil(h / 8),
  };
};
const run = (enc, jobs) => {
  const pass = enc.beginComputePass();
  for (const j of jobs) {
    pass.setPipeline(j.p);
    pass.setBindGroup(0, j.bg);
    pass.dispatchWorkgroups(j.w, j.h, 1);
  }
  pass.end();
};
const HEAD = `@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = vec2i(textureDimensions(dst)); let p = vec2i(g.xy); if (p.x >= n.x || p.y >= n.y) { return; }`;

const MIP = (sq) => `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
fn dec(c: vec4f) -> vec4f { ${sq ? 'return vec4f(c.rgb * c.rgb, c.a);' : 'return c;'} }
${HEAD}
  let m = vec2i(textureDimensions(src)) - 1; let q = p * 2;
  var c = (dec(textureLoad(src, min(q, m), 0)) + dec(textureLoad(src, min(q + vec2i(1, 0), m), 0)) + dec(textureLoad(src, min(q + vec2i(0, 1), m), 0)) + dec(textureLoad(src, min(q + vec2i(1, 1), m), 0))) * 0.25;
  ${sq ? 'c = vec4f(sqrt(c.rgb), c.a);' : ''}
  textureStore(dst, p, c);
}`;
const PACK_A = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var msk: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba8unorm, write>;
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c < vec3f(0.04045)); }
${HEAD}
  let m = vec2i(textureDimensions(msk));
  textureStore(dst, p, vec4f(sqrt(lin(textureLoad(src, p, 0).rgb)), textureLoad(msk, min(p * m / n, m - 1), 0).r));
}`;

const COMMON = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> U: array<vec4f, 3>;
fn H(p: vec2i, n: vec2i) -> f32 { return textureLoad(src, clamp(p, vec2i(0), n - 1), 0).r; }
fn enc(g: f32) -> f32 { return 0.5 + 0.5 * g / (1.0 + abs(g)); }`;

const BAKE_S =
  COMMON +
  HEAD +
  `
  let tx = U[0].xy; let h = H(p, n);
  let gu = (H(p + vec2i(1, 0), n) - H(p - vec2i(1, 0), n)) / (2.0 * tx.x);
  let gv = (H(p + vec2i(0, 1), n) - H(p - vec2i(0, 1), n)) / (2.0 * tx.y);
  let gw = U[1].xy * gu + U[1].zw * gv;
  var fine = 0.0; var broad = 0.0;
  let jit = fract(sin(dot(vec2f(p), vec2f(12.9898, 78.233))) * 43758.5453);
  for (var d = 0; d < 10; d++) {
    let a = (f32(d) + jit) * 0.6283185; let dir = vec2f(cos(a), sin(a));
    var m = 0.0; var mf = 0.0; var s = 1.0;
    for (var i = 0; i < 16; i++) {
      let o = vec2i(round(dir * s)); let l = length(vec2f(o) * tx);
      let t = (H(p + o, n) - h) / max(l, 1e-4);
      m = max(m, t); if (l < 0.06 * U[0].z) { mf = m; }
      s = s * 1.42 + 0.6; if (l > 0.4 * U[0].z) { break; }
    }
    fine += 1.0 / (1.0 + mf * mf); broad += 1.0 / (1.0 + m * m);
  }
  fine /= 10.0; broad /= 10.0;
  let ao = min(fine, broad * 1.05) * mix(1.0, max(fine, broad), 0.5);
  textureStore(dst, p, vec4f(enc(gw.x), enc(gw.y), ao, 1.0));
}`;

const BAKE_L =
  COMMON +
  `
@group(0) @binding(3) var stat: texture_2d<f32>;
${HEAD}
  let tx = U[0].xy; let h = H(p, n); let s = textureLoad(stat, p, 0);
  let L = U[2].xyz; let hl = max(length(L.xz), 1e-3); let dir = L.xz / hl / tx; let rise = max(L.y, 0.05) / hl;
  let k = 1.0 / max(abs(dir.x), abs(dir.y));
  var vis = 1.0; var d = k;
  for (var i = 0; i < 40; i++) {
    let o = H(p + vec2i(round(dir * d)), n) - (h + d * rise);
    vis = min(vis, saturate(0.5 - o / (d * 0.06 + 0.0015)));
    if (vis <= 0.0 || d > 0.35 * U[0].z) { break; }
    d = d * 1.2 + k * 0.7;
  }
  textureStore(dst, p, vec4f(s.xyz, vis));
}`;

function tex(device, w, h, format = 'rgba8unorm', mips = 0, layers = 1) {
  const levels = mips || Math.floor(Math.log2(Math.max(w, h))) + 1;
  return device.createTexture({
    size: [w, h, layers],
    format,
    mipLevelCount: levels,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      (format === 'rgba8unorm' ? GPUTextureUsage.STORAGE_BINDING : 0),
  });
}
const lv = (t, m, l = 0) =>
  t.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
function mipJobs(device, t, sq, l = 0) {
  const J = [];
  for (let m = 1; m < t.mipLevelCount; m++)
    J.push(
      job(
        device,
        'mip' + sq,
        MIP(sq),
        [lv(t, m - 1, l), lv(t, m, l)],
        Math.max(1, t.width >> m),
        Math.max(1, t.height >> m),
      ),
    );
  return J;
}

function decode(P, b) {
  const [w, h] = P.height,
    n = w * h,
    Q = new Int32Array(n),
    H = new Float32Array(n);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        a = i ? Q[k - 1] : j ? Q[k - w] : 0,
        c = j ? Q[k - w] : a,
        d = i && j ? Q[k - w - 1] : c;
      const p = Math.max(Math.min(a, c), Math.min(Math.max(a, c), a + c - d)),
        z = b[k] | (b[n + k] << 8);
      Q[k] = p + ((z >>> 1) ^ -(z & 1));
      H[k] = Q[k] * P.step;
    }
  return { H, C: b.subarray(n * 2) };
}
function boxBlur(src, w, h, r) {
  const a = Float32Array.from(src),
    t = new Float32Array(w * h),
    k = 1 / (2 * r + 1);
  for (let it = 0; it < 2; it++) {
    for (let j = 0; j < h; j++) {
      let s = 0;
      const o = j * w;
      for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))];
      for (let i = 0; i < w; i++) {
        t[o + i] = s * k;
        s += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += t[Math.min(h - 1, Math.max(0, j)) * w + i];
      for (let j = 0; j < h; j++) {
        a[j * w + i] = s * k;
        s += t[Math.min(h - 1, j + r + 1) * w + i] - t[Math.max(0, j - r) * w + i];
      }
    }
  }
  return a;
}
const toHalf = (() => {
  const f = new Float32Array(1),
    u = new Uint32Array(f.buffer);
  return (v) => {
    f[0] = v;
    const x = u[0];
    const e = ((x >> 23) & 255) - 112;
    if (e <= 0) return 0;
    return ((x >> 16) & 0x8000) | (e << 10) | ((x >> 13) & 1023);
  };
})();

function makePatch(P, H, C) {
  const [w, h] = P.height,
    [cw, ch] = P.coarse,
    cn = cw * ch,
    [u0, v0, su, sv] = P.rect;
  const [ex, , ez] = P.eye,
    [rx, rz] = P.right,
    [fx, fz] = P.fwd;
  const S = new Float32Array(cn),
    cnt = new Float32Array(cn);
  for (let j = 0; j < h; j++) {
    const cj = Math.min(ch - 1, ((j * ch) / h) | 0);
    for (let i = 0; i < w; i++) {
      const c = cj * cw + Math.min(cw - 1, ((i * cw) / w) | 0);
      S[c] += H[j * w + i];
      cnt[c]++;
    }
  }
  for (let c = 0; c < cn; c++) S[c] /= cnt[c] || 1;
  const M = boxBlur(S, cw, ch, Math.max(1, Math.round((0.04 * (P.meshScale || 1)) / (su / cw))));
  const bil = (A, off, s, t) => {
    let x = s * cw - 0.5,
      y = t * ch - 0.5;
    x = x < 0 ? 0 : x > cw - 1.001 ? cw - 1.001 : x;
    y = y < 0 ? 0 : y > ch - 1.001 ? ch - 1.001 : y;
    const i = x | 0,
      j = y | 0,
      a = x - i,
      b = y - j,
      k = off + j * cw + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + cw] * (1 - a) + A[k + cw + 1] * a) * b;
  };
  const toST = (x, z, o) => {
    const dx = x - ex,
      dz = z - ez;
    o[0] = (dx * rx + dz * rz - u0) / su;
    o[1] = (dx * fx + dz * fz - v0) / sv;
    return o;
  };
  const toW = (s, t) => {
    const u = u0 + s * su,
      v = v0 + t * sv;
    return [ex + rx * u + fx * v, ez + rz * u + fz * v];
  };
  const st = [0, 0];
  const ch_ = (c, x, z) => {
    toST(x, z, st);
    if (st[0] <= 0 || st[1] <= 0 || st[0] >= 1 || st[1] >= 1) return 0;
    return bil(C, c * cn, st[0], st[1]) / 255;
  };
  const fine = (s, t) => {
    const i = Math.min(w - 1, Math.max(0, (s * w) | 0)),
      j = Math.min(h - 1, Math.max(0, (t * h) | 0));
    return H[j * w + i] + P.lo;
  };
  const corners = [toW(0, 0), toW(1, 0), toW(0, 1), toW(1, 1)];
  const box = [
    Math.min(...corners.map((c) => c[0])),
    Math.min(...corners.map((c) => c[1])),
    Math.max(...corners.map((c) => c[0])),
    Math.max(...corners.map((c) => c[1])),
  ];
  let mid = 0;
  for (let c = 0; c < cn; c++) mid += M[c];
  mid = mid / cn + P.lo;
  return {
    ...P,
    H,
    C,
    M,
    bil,
    toST,
    toW,
    box,
    cn,
    mid,
    hsize: P.height,
    weight: (x, z) => ch_(0, x, z),
    cover: (x, z) => ({
      w: ch_(0, x, z),
      rock: ch_(1, x, z),
      rust: ch_(2, x, z),
      grass: ch_(3, x, z),
      dry: ch_(4, x, z),
      tone: ch_(5, x, z),
    }),
    height: (x, z) => {
      toST(x, z, st);
      return fine(st[0], st[1]);
    },
    mesh: (s, t) => bil(M, 0, s, t) + P.lo,
  };
}

function editGrid(g, pt) {
  const n = g.n,
    st = [0, 0];
  const i0 = Math.max(0, Math.floor((pt.box[0] - g.x0) / g.cell)),
    i1 = Math.min(n - 1, Math.ceil((pt.box[2] - g.x0) / g.cell));
  const j0 = Math.max(0, Math.floor((pt.box[1] - g.z0) / g.cell)),
    j1 = Math.min(n - 1, Math.ceil((pt.box[3] - g.z0) / g.cell));
  const C = pt.C,
    cn = pt.cn,
    mix8 = (A, q, v, w) => {
      A[q] = A[q] + (v - A[q]) * w;
    };
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      pt.toST(g.x0 + (i + 0.5) * g.cell, g.z0 + (j + 0.5) * g.cell, st);
      const s = st[0],
        t = st[1];
      if (s <= 0 || t <= 0 || s >= 1 || t >= 1) continue;
      const w = pt.bil(C, 0, s, t) / 255;
      if (w <= 0) continue;
      const k = j * n + i,
        q = k * 4,
        rock = pt.bil(C, cn, s, t) / 255,
        rust = pt.bil(C, cn * 2, s, t) / 255;
      g.H[k] += (pt.mesh(s, t) - g.H[k]) * w;
      mix8(g.M0, q, 255 * sat(0.5 + (Math.max(rock, rust * 0.8) - 0.5) * 1.2), w);
      mix8(g.M0, q + 1, pt.bil(C, cn * 5, s, t), w);
      mix8(g.M0, q + 2, 0, w);
      mix8(g.M0, q + 3, rust * 255, w);
      mix8(g.M1, q, pt.bil(C, cn * 4, s, t), w);
      mix8(g.M1, q + 1, 0, w);
      if (!pt.keepPath) mix8(g.M1, q + 2, 0, w);
      mix8(g.M1, q + 3, 0, w);
      if (g.M2) {
        mix8(g.M2, q, 0, w);
        mix8(g.M2, q + 1, 240, w);
        mix8(g.M2, q + 2, 128, w);
      }
    }
}

export const NEAR_STUB = `
fn nearCover(p: vec2f) -> f32 { return 0.0; }
fn nearDisp(p: vec2f, h: f32, quad: f32) -> f32 { return 0.0; }
fn nearShade(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS { return TS(vec3f(0.2), vec3f(0, 1, 0), vec3f(0, 1, 0), 0.9, 1.0, 1.0, 1.0); }`;

function nearCode(patches, O) {
  const n = patches.length,
    arr = (t, f) => `array<${t}, ${n}>(${patches.map(f).join(', ')})`;
  const key = (P) => P.name.split('_')[0];
  return /* wgsl */ `
@group(1) @binding(30) var nearA: texture_2d_array<f32>;   //
@group(1) @binding(31) var nearD: texture_2d_array<f32>;   //
@group(1) @binding(32) var nearH: texture_2d_array<f32>;   //
@group(1) @binding(33) var nearSmp: sampler;
const NEAR_N = ${n};
const NEAR_E = ${arr('vec4f', (P) => `vec4f(${f5(P.eye[0])}, ${f5(P.eye[2])}, ${f5(P.lo)}, ${f5(P.rect[2] / P.hsize[0])})`)};
const NEAR_R = ${arr('vec4f', (P) => `vec4f(${f5(P.right[0])}, ${f5(P.right[1])}, ${f5(P.fwd[0])}, ${f5(P.fwd[1])})`)};
const NEAR_U = ${arr('vec4f', (P) => `vec4f(${f5(P.rect[0] / P.rect[2])}, ${f5(P.rect[1] / P.rect[3])}, ${f5(1 / P.rect[2])}, ${f5(1 / P.rect[3])})`)};
const NEAR_G = ${arr('vec4f', (P) => `vec4f(${(O.gain[key(P)] || [1, 1, 1]).map(f5).join(',')}, ${f5(P.meshScale || 1)})`)};
const NEAR_V = ${arr('vec4f', (P) => `vec4f(${(O.veg[key(P)] || [1, 1, 1]).map(f5).join(',')}, ${f5((P.look && P.look.face) || 0)})`)};
const NEAR_F = ${arr('vec2f', (P) => {
    const f = (P.look && P.look.at) || [0.3, 0.3];
    return `vec2f(${f5(f[0])}, ${f5(f[1])})`;
  })};
const NEAR_Q = ${arr('vec2f', (P) => `vec2f(${f5(O.aniso ?? (P.look && P.look.aniso) ?? 5)}, ${f5(O.bias ?? (P.look && P.look.bias) ?? 1.15)})`)};
fn nearRot(i: i32, d: vec2f) -> vec2f { let r = NEAR_R[i]; return vec2f(dot(d, r.xy), dot(d, r.zw)) * NEAR_U[i].zw; }
fn nearUV(i: i32, p: vec2f) -> vec2f { return nearRot(i, p - NEAR_E[i].xy) - NEAR_U[i].xy; }
fn nearPick(p: vec2f) -> vec4f {
  for (var i = 0; i < NEAR_N; i++) {
    let uv = nearUV(i, p);
    if (all(uv > vec2f(0)) && all(uv < vec2f(1))) { let c = textureSampleLevel(nearH, sCl, uv, i, 3.0).g; if (c > 0.004) { return vec4f(uv, c, f32(i)); } }
  }
  return vec4f(0);
}
fn nearCover(p: vec2f) -> f32 { return nearPick(p).z; }
fn nearDisp(p: vec2f, h: f32, quad: f32) -> f32 {
  let k = nearPick(p); if (k.z <= 0.0) { return 0.0; }
  let i = i32(k.w); let E = NEAR_E[i]; let ms = NEAR_G[i].w;
  let f = textureSampleLevel(nearH, sCl, k.xy, i, clamp(log2(quad / E.w) + 0.5, 0.0, 4.0)).r + E.z;
  return (f - h) * k.z * (1.0 - smoothstep(0.03 * ms, 0.08 * ms, quad));
}
fn nearShade(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS {
  let k = nearPick(w.xz); let i = i32(k.w); let uv = nearUV(i, w.xz);
  var dx = nearRot(i, dpx.xz); var dy = nearRot(i, dpy.xz);
  let lx = max(length(dpx.xz), length(dpx) * 0.3); let ly = max(length(dpy.xz), length(dpy) * 0.3);
  let lim = max(min(lx, ly) * NEAR_Q[i].x, 1e-5);
  let bias = NEAR_Q[i].y;
  dx *= min(1.0, lim / max(lx, 1e-6)) * bias; dy *= min(1.0, lim / max(ly, 1e-6)) * bias;
  let V = normalize(hostCam() - w);
  var a = textureSampleGrad(nearA, nearSmp, uv, i, dx, dy);
  let d = textureSampleGrad(nearD, nearSmp, uv, i, dx, dy);
  let e = clamp(d.xy * 2.0 - 1.0, vec2f(-0.97), vec2f(0.97)); let g0 = e / (1.0 - abs(e));
  var g = g0 * kBump() * ${f5(O.bump)};
  //
  var face = 0.0; var fsh = 1.0; var fao = 1.0;
  if (NEAR_V[i].w > 0.0) {
    let ds = textureSampleLevel(nearD, sCl, uv, i, 2.5);
    let es = clamp(ds.xy * 2.0 - 1.0, vec2f(-0.97), vec2f(0.97)); let gs = es / (1.0 - abs(es));
    face = smoothstep(0.6, 1.1, max(length(gs) * 1.3, length(g0) * 0.8)) * NEAR_V[i].w;
    if (face > 0.0) {
      g = mix(g, gs * kBump() * ${f5(O.bump * 0.6)}, face * 0.85);
      fsh = ds.w; fao = ds.z;
      if (!cheap) {
        let sc = NEAR_U[i].zw; let r = NEAR_R[i];
        let gu = vec2f(dot(gs, r.xy), dot(gs, r.zw));
        let alongU = abs(gu.y) > abs(gu.x);
        let pu = uv / sc;
        let q = vec2f(select(pu.y, pu.x, alongU), w.y * 1.2 + select(pu.x, pu.y, alongU) * 0.3);
        let ex = nearRot(i, dpx.xz) / sc; let ey = nearRot(i, dpy.xz) / sc;
        let qx = vec2f(select(ex.y, ex.x, alongU), dpx.y * 1.2) * 1.5; let qy = vec2f(select(ey.y, ey.x, alongU), dpy.y * 1.2) * 1.5;
        let fm = abs(fract(q * sc * 1.5) * 2.0 - 1.0) * 0.16 + NEAR_F[i];
        let b = textureSampleGrad(nearA, nearSmp, fm, i, qx * sc * 0.5, qy * sc * 0.5);
        let m = textureSampleLevel(nearA, sCl, NEAR_F[i] + 0.08, i, 8.0);
        let det = clamp(dot(b.rgb * b.rgb, vec3f(0.33)) / max(dot(m.rgb * m.rgb, vec3f(0.33)), 0.01), 0.5, 1.8);
        let top = textureSampleLevel(nearA, sCl, uv, i, 2.5);
        let base = top.rgb * top.rgb;
        a = vec4f(sqrt(mix(a.rgb * a.rgb, base * mix(1.0, det, 0.8) * 0.88, face)), mix(a.a, max(a.a, top.a), face));
        let bd = textureSampleGrad(nearD, nearSmp, fm, i, qx * sc * 0.5, qy * sc * 0.5);
        g += clamp(bd.xy * 2.0 - 1.0, vec2f(-0.3), vec2f(0.3)) * face * 1.5;
      }
    }
  }
  let rock = a.a;
  var alb = a.rgb * a.rgb * mix(NEAR_V[i].rgb, NEAR_G[i].rgb, rock);
  alb *= mix(kGround(), kGain(), rock) * kTint(); alb = airRock(alb, w, rock);
  let cn = kCanopy(w.xz); alb = mix(alb, cn.rgb, cn.a * (1.0 - rock));
  var n = normalize(vec3f(-g.x, 1.0, -g.y));
  let nv = dot(n, V); if (nv < 0.08) { n = normalize(n + V * (0.08 - nv)); }
  let l = gLevel(w.xz); let G = textureSampleLevel(tG, sCl, gUV(w.xz, l), l, 2.0);
  let nxz = G.xy * 2.0 - 1.0; let n0 = vec3f(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.02)), nxz.y);
  let cav = kCavity();
  let lum = dot(alb, vec3f(0.3, 0.59, 0.11));
  let ao0 = saturate(1.0 - (1.0 - mix(d.z, fao, face * 0.7)) * cav * ${f5(O.ao)});
  let ao = ao0 / (1.0 - lum + lum * ao0 + 1e-4); //
  let sh = min(mix(1.0, G.w, 0.9), saturate(1.0 - (1.0 - mix(d.w, fsh, face * 0.7)) * cav));
  return TS(alb, n, n0, mix(0.95, 0.88, rock), saturate(ao), sh, rock);
}
//
fn nearWeight(w: vec3f, fp: f32, lich: f32) -> f32 { return nearCover(w.xz); }
//
//
fn nearDetail(t: TS, w: vec3f, dpx: vec3f, dpy: vec3f, fp: f32, lich: f32, cheap: bool) -> TS {
  let k = ${f5(O.generic)} * t.rock * (1.0 - smoothstep(${f5(O.far0)}, ${f5(O.far1)}, distance(w, hostCam()))) * (1.0 - smoothstep(0.006, 0.012, fp)) * smoothstep(0.6, 0.85, t.n0.y) * smoothstep(0.3, 0.8, w.y);
  if (k <= 0.01 || cheap) { return t; }
  let m = select(M_GRANITE, M_LICHEN, lich > 0.4);
  let s = MAT[m].x * 0.8;
  let wob = textureSampleLevel(tS0, sRep, w.xz * 0.05, 4.0).rb - 0.5;
  let off = hsh2(floor(w.xz / 2.7 + wob * 1.5), 23.0);
  let uv = w.xz * s + off;
  let a = textureSampleGrad(tA, sRep, uv, m, dpx.xz * s, dpy.xz * s);
  let am = textureSampleLevel(tA, sRep, uv, m, log2(LIBN) - 4.0);
  let lw = vec3f(0.3, 0.59, 0.11);
  let r = clamp(dot(a.rgb * a.rgb, lw) / max(dot(am.rgb * am.rgb, lw), 0.01), 0.3, 2.5);
  let d = textureSampleLevel(tD, sRep, uv, m, max(log2(fp * s * LIBD) + 0.5, 0.0));
  let g = decG(d.xy) * kBump() * k;
  var o = t;
  o.alb = t.alb * mix(1.0, r, k * mix(0.5, 0.8, saturate(lich)));
  o.n = normalize(t.n + vec3f(-g.x, 0.0, -g.y) * 0.8);
  o.ao = saturate(t.ao * mix(1.0, clamp(d.z / max(MAT[m].w, 0.1), 0.6, 1.2), k * 0.6));
  return o;
}
`;
}

function makeRefine(patches, O) {
  const out = [],
    st = [0, 0];
  const hit = (x, z, s) => patches.find((P) => x < P.box[2] && x + s > P.box[0] && z < P.box[3] && z + s > P.box[1]);
  const live = (P, x, z, s) => {
    if (s > 1.5 * (P.meshScale || 1)) return true;
    const [cw, ch] = P.coarse;
    for (let j = 0; j <= 3; j++)
      for (let i = 0; i <= 3; i++) {
        P.toST(x + (s * i) / 3, z + (s * j) / 3, st);
        if (st[0] < 0 || st[1] < 0 || st[0] >= 1 || st[1] >= 1) continue;
        if (P.C[((st[1] * ch) | 0) * cw + ((st[0] * cw) | 0)] > 0) return true;
      }
    return false;
  };
  return (data, count, cam, pa) => {
    const F0 = 1 / (24 * O.mesh * Math.max(pa, 2e-4)),
      cap = data.length / 4;
    out.length = 0;
    let any = false;
    for (let t = 0; t < count; t++) {
      const x = data[t * 4],
        z = data[t * 4 + 1],
        q = data[t * 4 + 2],
        tw = data[t * 4 + 3],
        s = q * 32;
      const P = s <= 16 ? hit(x, z, s) : null;
      if (!P) {
        out.push(x, z, q, tw);
        continue;
      }
      const F = P.meshPx ? (F0 * NEAR.mesh) / P.meshPx : F0;
      const y = P.mid,
        minS = 32 * Math.max(P.rect[2] / P.hsize[0], 0.004) * 0.9;
      const dist = (x, z, s) =>
        Math.hypot(
          Math.max(x - cam[0], 0, cam[0] - x - s),
          Math.max(z - cam[2], 0, cam[2] - z - s),
          Math.max(0, Math.abs(cam[1] - y) - 0.5),
        );
      const d0 = dist(x, z, s);
      if (d0 > O.meshFar * (P.meshScale > 1 ? 1.3 : 1) || !(s > minS && d0 < s * 0.5 * F)) {
        out.push(x, z, q, tw);
        continue;
      }
      any = true;
      const rec = (x, z, s, top) => {
        const d = dist(x, z, s);
        if (s > minS && d < s * 0.5 * F && (top || live(P, x, z, s))) {
          const h = s / 2;
          rec(x, z, h);
          rec(x + h, z, h);
          rec(x, z + h, h);
          rec(x + h, z + h, h);
          return;
        }
        out.push(x, z, s / 32, top ? tw : s * F);
      };
      rec(x, z, s, true);
    }
    if (!any || out.length / 4 > cap) return count;
    data.set(out);
    return out.length / 4;
  };
}

let pending = null;
export function nearFetch(device, base, L) {
  if (pending && pending.base === base && pending.device === device) return pending.p;
  const p = (async () => {
    let meta;
    try {
      const r = await fetch(base + 'near.json');
      if (!r.ok) return [];
      meta = await r.json();
    } catch (e) {
      return [];
    }
    let list = meta.patches.filter((P) => {
      const v = L.views && L.views[P.name.split('_')[0]];
      return v && v.name === P.view && Math.hypot(v.position[0] - P.eye[0], v.position[2] - P.eye[2]) < 0.5;
    });
    list = list.filter(
      (P) =>
        P.albedo[0] === list[0].albedo[0] &&
        P.albedo[1] === list[0].albedo[1] &&
        P.height[0] === list[0].height[0] &&
        P.height[1] === list[0].height[1],
    );
    return Promise.all(
      list.map(async (P) => ({
        P,
        r: await Promise.all([
          nearImage(device, `${base}near-${P.name}-a.jpg`),
          nearImage(device, `${base}near-${P.name}-m.jpg`),
          nearBin(`${base}near-${P.name}.bin`),
        ]),
      })),
    );
  })();
  p.catch(() => {});
  pending = { base, device, p };
  return p;
}

export async function nearPrepare(env) {
  nearState = null;
  const { device, L, grids, base, sun, baker, ctx } = env;
  const opts = (env.opts && env.opts.near) || {};
  if (env.opts && (env.opts.near === false || env.opts.hero === false)) return null;
  const O = {
    ...NEAR,
    ...opts,
    gain: { ...NEAR.gain, ...(opts.gain || {}) },
    veg: { ...NEAR.veg, ...(opts.veg || {}) },
  };
  const t0 = performance.now();
  let list;
  try {
    list = await nearFetch(device, base, L);
  } catch (e) {
    console.warn('near bakes unavailable', e);
    list = [];
  }
  pending = null;
  if (O.only) list = list.filter((e) => O.only.includes(e.P.name));
  if (!list.length) return null;
  const owned = [],
    patches = [],
    sunJobs = [],
    setU = [],
    tmp = [],
    ubs = [];
  const smp = device.createSampler({
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
  });
  const enc = device.createCommandEncoder();
  const [aw, ah] = list[0].P.albedo,
    [w, h] = list[0].P.height,
    nl = list.length;
  let tA = tex(device, aw, ah, 'rgba8unorm', 0, nl);
  const tD = tex(device, w, h, 'rgba8unorm', 0, nl),
    tH = tex(device, w, h, 'rg16float', 5, nl);
  owned.push(tD, tH);
  list.forEach(({ P, r: [ia, im, bin] }, i) => {
    const { H, C } = decode(P, bin);
    const pt = makePatch(P, H, C);
    patches.push(pt);
    if (!P.name.includes('_') || i === 0)
      for (const g of grids.slice(1)) if (g.cell < 0.1 || P.meshScale > 1) editGrid(g, pt);
    const tS = tex(device, w, h, 'rgba8unorm', 1);
    tmp.push(tS, ia, im);
    {
      let A = new Float32Array(w * h * 2),
        mw = w,
        mh = h;
      for (let j = 0; j < h; j++)
        for (let x = 0; x < w; x++) {
          const k = j * w + x;
          A[k * 2] = H[k];
          A[k * 2 + 1] = pt.bil(C, 0, (x + 0.5) / w, (j + 0.5) / h) / 255;
        }
      for (let m = 0; m < 5; m++) {
        const half = new Uint16Array(mw * mh * 2);
        for (let k = 0; k < half.length; k++) half[k] = toHalf(A[k]);
        device.queue.writeTexture({ texture: tH, mipLevel: m, origin: [0, 0, i] }, half, { bytesPerRow: mw * 4 }, [
          mw,
          mh,
          1,
        ]);
        if (m == 4) break;
        const nw = Math.max(1, mw >> 1),
          nh = Math.max(1, mh >> 1),
          B = new Float32Array(nw * nh * 2),
          r2 = mw * 2;
        for (let j = 0; j < nh; j++)
          for (let x = 0; x < nw; x++)
            for (let c = 0; c < 2; c++) {
              const k = j * 2 * r2 + x * 4 + c;
              B[(j * nw + x) * 2 + c] = (A[k] + A[k + 2] + A[k + r2] + A[k + r2 + 2]) * 0.25;
            }
        A = B;
        mw = nw;
        mh = nh;
      }
    }
    const U = new Float32Array([
      P.rect[2] / w,
      P.rect[3] / h,
      P.meshScale || 1,
      1,
      P.right[0],
      P.right[1],
      P.fwd[0],
      P.fwd[1],
      0,
      1,
      0,
      0,
    ]);
    const ub = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    owned.push(ub);
    setU.push((s) => {
      const l = Math.hypot(s[0], s[1], s[2]) || 1;
      U[8] = (s[0] * P.right[0] + s[2] * P.right[1]) / l;
      U[9] = s[1] / l;
      U[10] = (s[0] * P.fwd[0] + s[2] * P.fwd[1]) / l;
      device.queue.writeBuffer(ub, 0, U);
    });
    run(enc, [
      job(device, 'packA', PACK_A, [ia.createView(), im.createView(), lv(tA, 0, i)], aw, ah),
      ...mipJobs(device, tA, true, i),
      job(device, 'bakeS', BAKE_S, [lv(tH, 0, i), lv(tS, 0), { buffer: ub }], w, h),
    ]);
    ubs.push(ub);
    sunJobs.push(
      job(device, 'bakeL', BAKE_L, [lv(tH, 0, i), lv(tD, 0, i), { buffer: ub }, lv(tS, 0)], w, h),
      ...mipJobs(device, tD, false, i),
    );
  });
  setU.forEach((f) => f(sun));
  run(enc, sunJobs);
  device.queue.submit([enc.finish()]);
  sunJobs.length = 0;
  if (device.vkBC7) tA = await device.vkBC7(tA, 1);
  owned.push(tA);
  const bindings = [tA, tD, tH].map((t, k) => ({
    binding: 30 + k,
    entry: { texture: { viewDimension: '2d-array' } },
    resource: t.createView({ dimension: '2d-array' }),
  }));
  bindings.push({ binding: 33, entry: { sampler: {} }, resource: smp });
  const setSun = async (s) => {
    const d = s.dir || s;
    setU.forEach((f) => f(d));
    const e = device.createCommandEncoder(),
      tS = tex(device, w, h, 'rgba8unorm', 1);
    ubs.forEach((ub, i) =>
      run(e, [
        job(device, 'bakeS', BAKE_S, [lv(tH, 0, i), lv(tS, 0), { buffer: ub }], w, h),
        job(device, 'bakeL', BAKE_L, [lv(tH, 0, i), lv(tD, 0, i), { buffer: ub }, lv(tS, 0)], w, h),
        ...mipJobs(device, tD, false, i),
      ]),
    );
    device.queue.submit([e.finish()]);
    tS.destroy();
    await device.queue.onSubmittedWorkDone();
  };
  if (ctx && ctx.onSun) ctx.onSun(setSun);
  else if (baker && baker.setSun) {
    const prev = baker.setSun;
    baker.setSun = async (s) => {
      await prev(s);
      await setSun(s);
    };
  }
  device.queue.onSubmittedWorkDone().then(() => tmp.forEach((t) => t.destroy()));
  const code = nearCode(patches, O);
  nearState = {
    patches: patches
      .filter((p, i) => i === 0 || !p.name.includes('_'))
      .map((p) => (p.name.includes('_') ? { ...p, name: p.name.split('_')[0] } : p)),
    code,
  };
  const refine = O.mesh > 0 ? makeRefine(patches, O) : null;
  const bytes = nl * ((aw * ah + w * h) * 4 * 1.333 + w * h * 9.3);
  return {
    code,
    bindings,
    disp: false,
    refine,
    setSun,
    patches,
    stats: {
      patches: patches.map((p) => p.name),
      ms: Math.round(performance.now() - t0),
      gpuMB: Math.round(bytes / 1e6),
    },
    dispose() {
      owned.forEach((t) => t.destroy());
      nearState = null;
    },
  };
}
