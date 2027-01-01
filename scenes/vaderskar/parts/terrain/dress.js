import { sat, clamp, mix, ss, hash, vnoise, rng, camBasis, project } from './util.js';
import { makeClear, known } from './dress-site.js';
import { GROUND } from './dress-ground.js';

const b64 = (s) => {
  const b = atob(s),
    u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
};

export const SKIP = ['north', 'point', 'inlet'];
let sitesCache = null;
function groundSites(L) {
  if (sitesCache && sitesCache.L === L) return sitesCache.list;
  const list = [];
  if (known(L))
    for (const g of GROUND) {
      if (SKIP.includes(g.name)) continue;
      const b = L.buildings.find((b) => b.id === g.anchor);
      if (!b) continue;
      const G = new Int16Array(b64(g.g).buffer),
        C = b64(g.a),
        n = g.w * g.h,
        veg = new Float32Array(n);
      const ref = new Float32Array(n),
        low = new Float32Array(n),
        wt = new Float32Array(n),
        soil = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        ref[i] = G[i * 2] / 500;
        low[i] = G[i * 2 + 1] / 500;
        wt[i] = C[i * 3] / 255;
        soil[i] = C[i * 3 + 1] / 255;
        veg[i] = C[i * 3 + 2] / 255;
      }
      const dx = b.x - g.ref[0],
        dz = b.z - g.ref[1];
      list.push({ ...g, ref, low, wt, soil, veg, dx, dz, X0: g.x0 + dx, Z0: g.z0 + dz, seen: null });
    }
  sitesCache = { L, list };
  return list;
}
function bil(g, A, x, z) {
  const u = clamp((x - g.X0) / g.c, 0, g.w - 1.001),
    v = clamp((z - g.Z0) / g.c, 0, g.h - 1.001),
    i = u | 0,
    j = v | 0,
    a = u - i,
    b = v - j,
    k = j * g.w + i;
  return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + g.w] * (1 - a) + A[k + g.w + 1] * a) * b;
}
const recess = (w) => ss(0.3, 0.9, w);

export function makeGround(L) {
  const list = groundSites(L);
  if (!list.length) return null;
  prefetch();
  const bb = [1e9, 1e9, -1e9, -1e9];
  for (const g of list) {
    g.X1 = g.X0 + (g.w - 1) * g.c;
    g.Z1 = g.Z0 + (g.h - 1) * g.c;
    bb[0] = Math.min(bb[0], g.X0);
    bb[1] = Math.min(bb[1], g.Z0);
    bb[2] = Math.max(bb[2], g.X1);
    bb[3] = Math.max(bb[3], g.Z1);
    g.seen = new Float32Array(g.w * g.h);
    g.cnt = new Float32Array(g.w * g.h);
    g.rock0 = new Float32Array(g.w * g.h);
  }
  return {
    bb,
    parts: list.map((g) => [g.X0, g.Z0, g.X1, g.Z1]),
    apply(x, z, base, h, o) {
      for (let n = 0; n < list.length; n++) {
        const g = list[n];
        if (x < g.X0 || z < g.Z0 || x >= g.X1 || z >= g.Z1) continue;
        const k = Math.round((z - g.Z0) / g.c) * g.w + Math.round((x - g.X0) / g.c);
        g.seen[k] += h;
        g.cnt[k]++;
        g.rock0[k] += o.rock;
        const r = recess(bil(g, g.wt, x, z));
        if (r <= 0) return h;
        const k2 = r * ss(-0.1, 0.05, o.rock);
        if (k2 <= 0) return h;
        const y = bil(g, g.low, x, z) + clamp(h - bil(g, g.ref, x, z), -1, 1) - 0.05;
        const soil = bil(g, g.soil, x, z);
        if (soil > 0.5) {
          const t = ss(0.5, 0.8, soil) * k2;
          o.rock = mix(o.rock, Math.min(o.rock, -0.2), t);
          o.soil = mix(o.soil, 0.2, t);
        }
        return mix(h, Math.min(h, y), k2);
      }
      return h;
    },
  };
}
export function excludeBoxes(L) {
  const out = [];
  for (const g of groundSites(L)) {
    const st = 8;
    for (let j = 0; j < g.h; j += st)
      for (let i = 0; i < g.w; i += st) {
        let s = 0,
          n = 0;
        for (let b = j; b < Math.min(g.h, j + st); b++)
          for (let a = i; a < Math.min(g.w, i + st); a++) {
            s += g.veg[b * g.w + a];
            n++;
          }
        if (s / n > 0.4) out.push([g.X0 + i * g.c, g.Z0 + j * g.c, g.X0 + (i + st) * g.c, g.Z0 + (j + st) * g.c]);
      }
  }
  return out;
}

let pending = null;
function prefetch() {
  if (pending || typeof fetch === 'undefined' || typeof document === 'undefined') return pending;
  const url = (f) => new URL('./data/' + f, import.meta.url);
  const get = (f) =>
    fetch(url(f)).then((r) => {
      if (!r.ok) throw new Error('dress: missing ' + f);
      return r;
    });
  const img = (f) =>
    get(f)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  pending = Promise.all([
    get('dress.bin').then((r) =>
      new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
    ),
    ...['m', 'a', 'b', 'c'].map((k) => img(`dress_${k}.webp`)),
  ]);
  pending.catch(() => {});
  return pending;
}
function parse(buf) {
  const jl = new Uint32Array(buf, 0, 1)[0],
    meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl))),
    o0 = 4 + jl,
    U = new Uint8Array(buf);
  const vi = (o, n) => {
    const out = new Int32Array(n);
    let p = o0 + o,
      acc = 0;
    for (let i = 0; i < n; i++) {
      let v = 0,
        s = 0,
        b;
      do {
        b = U[p++];
        v |= (b & 127) << s;
        s += 7;
      } while (b & 128);
      acc += v & 1 ? -((v + 1) >> 1) : v >> 1;
      out[i] = acc;
    }
    return out;
  };
  for (const f of meta.forms) {
    const gi = vi(f.gi, f.nv),
      hy = vi(f.hy, f.nv);
    const P = (f.P = new Float32Array(f.nv * 3));
    f.UV = new Float32Array(f.nv * 2);
    for (let i = 0; i < f.nv; i++) {
      const g = gi[i],
        a = g % f.nx,
        b = (g / f.nx) | 0;
      P[i * 3] = f.x0 + (a + 0.5) * f.res;
      P[i * 3 + 1] = hy[i] / 1000;
      P[i * 3 + 2] = f.z0 + (b + 0.5) * f.res;
      f.UV[i * 2] = (f.ax + a + 0.5) / meta.aw;
      f.UV[i * 2 + 1] = (f.ay + b + 0.5) / meta.ah;
    }
    f.W8 = f.site ? U.subarray(o0 + f.wt, o0 + f.wt + f.nv) : null;
    for (const l of f.lods) l.I = Uint32Array.from(vi(l.o, l.n));
    const M = f.sw * f.sh,
      Q = new Int16Array(M),
      D = U.subarray(o0 + f.so, o0 + f.so + M * 2);
    f.SH = new Float32Array(M);
    for (let j = 0; j < f.sh; j++)
      for (let i = 0; i < f.sw; i++) {
        const k = j * f.sw + i,
          z = D[k] | (D[M + k] << 8),
          pr = i && j ? Q[k - 1] + Q[k - f.sw] - Q[k - f.sw - 1] : i ? Q[k - 1] : j ? Q[k - f.sw] : 0;
        Q[k] = pr + (z & 1 ? -((z + 1) >> 1) : z >> 1);
        f.SH[k] = f.slo + Q[k] * f.sq;
      }
    const Nn = (f.N = new Float32Array(f.nv * 3)),
      I = f.lods[0].I;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      Nn[a] += nx;
      Nn[a + 1] += ny;
      Nn[a + 2] += nz;
      Nn[b] += nx;
      Nn[b + 1] += ny;
      Nn[b + 2] += nz;
      Nn[c] += nx;
      Nn[c + 1] += ny;
      Nn[c + 2] += nz;
    }
    for (let i = 0; i < f.nv * 3; i += 3) {
      const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]) || 1;
      Nn[i] /= l;
      Nn[i + 1] /= l;
      Nn[i + 2] /= l;
    }
  }
  return meta;
}

const pipes = new Map();
function pipe(dev, key, code) {
  let p = pipes.get(key);
  if (!p) {
    p = dev.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: dev.createShaderModule({ code, label: key }), entryPoint: 'main' },
    });
    pipes.set(key, p);
  }
  return p;
}
function run(dev, enc, p, res, w, h, d = 1) {
  const bg = dev.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: res.map((r, i) => ({ binding: i, resource: r })),
  });
  const pass = enc.beginComputePass();
  pass.setPipeline(p);
  pass.setBindGroup(0, bg);
  pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8), d);
  pass.end();
}
const MAT = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dA: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var dB: texture_storage_2d_array<rgba8unorm, write>;
fn S(p: vec2i, l: i32) -> vec3f {
  let o = vec2i(l & 1, l >> 1) * 1024; return textureLoad(src, o + ((p + 4096) & vec2i(1023)), 0).rgb;
}
fn enc(g: f32) -> f32 { return 0.5 + 0.5 * g / (1.0 + abs(g)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let l = i32(g.z); let s = S(p, l);
  var k = 14.0; if (l == 1) { k = 26.0; } if (l == 3) { k = 16.0; }
  let hc = select(1, 2, l == 2);
  let h = s[hc];
  let gx = (S(p + vec2i(1, 0), l)[hc] - S(p - vec2i(1, 0), l)[hc]) * 0.5 * k;
  let gy = (S(p + vec2i(0, 1), l)[hc] - S(p - vec2i(0, 1), l)[hc]) * 0.5 * k;
  var m1 = 0.0; var m2 = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7854; let d = vec2f(cos(a), sin(a)); m1 += S(p + vec2i(round(d * 4.0)), l)[hc];
    m2 += S(p + vec2i(round(d * 14.0)), l)[hc];
  }
  let cav = saturate(1.0 - max(0.0, m1 / 8.0 - h) * 5.0 - max(0.0, m2 / 8.0 - h) * 2.5);
  textureStore(dA, p, l, vec4f(s, cav));
  textureStore(dB, p, l, vec4f(enc(gx), enc(gy), 0.0, 1.0));
}`;
const ATL = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var c: texture_2d<f32>;
@group(0) @binding(3) var d: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(d); if (g.x >= n.x || g.y >= n.y) { return; }
  let p = vec2i(g.xy); let A = textureLoad(a, p, 0); let B = textureLoad(b, p, 0); let C = textureLoad(c, p, 0);
  textureStore(d, p, 0, vec4f(A.rgb, B.g));
  textureStore(d, p, 1, vec4f(B.r, B.b, C.r, C.g));
  textureStore(d, p, 2, vec4f(C.b, 0.0, 0.0, 1.0));
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let p = vec2i(g.xy) * 2; let l = i32(g.z);
  textureStore(dst, vec2i(g.xy), l, (textureLoad(src, p, l, 0) + textureLoad(src, p + vec2i(1, 0), l, 0) + textureLoad(src, p + vec2i(0, 1), l, 0) + textureLoad(src, p + vec2i(1, 1), l, 0)) * 0.25);
}`;

const SUN = /* wgsl */ `
@group(0) @binding(0) var<storage, read> hgt: array<f32>;
@group(0) @binding(1) var<storage, read> own: array<u32>;
@group(0) @binding(2) var<storage, read> rect: array<vec4f>;
@group(0) @binding(3) var<uniform> sun: vec4f;
@group(0) @binding(4) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst); if (g.x >= n.x || g.y >= n.y) { return; }
  let W = i32(n.x); let p = vec2i(g.xy); let id = own[p.y * W + p.x];
  if (id == 0u) { textureStore(dst, p, 0, vec4f(1)); return; }
  let r = vec4i(rect[id * 2u]); let cell = rect[id * 2u + 1u].x; let turns = i32(rect[id * 2u + 1u].y);
  let h = hgt[p.y * W + p.x] + cell * 0.4;
  let hl = max(length(sun.xz), 1e-3); let rise = max(sun.y, 0.08) / hl;
  var res4 = vec4f(1);
  var d = sun.xz / hl;
  for (var t = 0; t < turns; t++) {
    var vis = 1.0; var s = 1.0;
    for (var i = 0; i < 40; i++) {
      let dist = s * cell; if (dist > 4.0) { break; }
      let q = p + vec2i(round(d * s));
      if (any(q < r.xy) || any(q >= r.zw)) { break; }
      let o = hgt[q.y * W + q.x] - (h + dist * rise);
      vis = min(vis, saturate(0.5 - o / (dist * 0.08 + cell * 0.6)));
      if (vis <= 0.0) { break; }
      s = s * 1.12 + 0.6;
    }
    res4[t] = vis; d = vec2f(-d.y, d.x);
  }
  textureStore(dst, p, 0, res4);
}`;
const mkTex = (dev, w, h, layers, levels) =>
  dev.createTexture({
    size: [w, h, layers],
    format: 'rgba8unorm',
    mipLevelCount: levels,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });
const lv = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
const mips = (dev, enc, p, t) => {
  for (let m = 1; m < t.mipLevelCount; m++)
    run(
      dev,
      enc,
      p,
      [lv(t, m - 1), lv(t, m)],
      Math.max(1, t.width >> m),
      Math.max(1, t.height >> m),
      t.depthOrArrayLayers,
    );
};
const startPipes = (dev) =>
  Promise.all([pipe(dev, 'mat', MAT), pipe(dev, 'atl', ATL), pipe(dev, 'mip', MIP), pipe(dev, 'sun', SUN)]);
function gbuf(dev, data, usage) {
  const b = dev.createBuffer({
    size: Math.max(16, (data.byteLength + 3) & ~3),
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  dev.queue.writeBuffer(b, 0, data);
  return b;
}

async function buildTextures(dev, meta, bmps, owned) {
  const [pm, pa, pp, ps] = await startPipes(dev);
  const imgs = bmps.map((b) => {
    const t = dev.createTexture({
      size: [b.width, b.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    dev.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [b.width, b.height]);
    b.close();
    return t;
  });
  let tM = mkTex(dev, 1024, 1024, 4, 11),
    tG = mkTex(dev, 1024, 1024, 4, 11),
    tA = mkTex(dev, meta.aw, meta.ah, 3, 5);
  const sw = meta.aw / 2,
    sh = meta.ah / 2,
    tS = mkTex(dev, sw, sh, 1, 4);
  const H = new Float32Array(sw * sh),
    own = new Uint32Array(sw * sh),
    R = new Float32Array((meta.forms.length + 1) * 8);
  meta.forms.forEach((f, n) => {
    const ox = (f.ax + f.ci) / 2,
      oy = (f.ay + f.cj) / 2;
    for (let j = 0; j < f.sh; j++)
      for (let i = 0; i < f.sw; i++) {
        const k = (oy + j) * sw + ox + i;
        H[k] = f.SH[j * f.sw + i];
        own[k] = n + 1;
      }
    R.set([ox, oy, ox + f.sw, oy + f.sh, f.res * 2, f.site ? 1 : 4, 0, 0], (n + 1) * 8);
    f.SH = null;
  });
  const bH = gbuf(dev, H, GPUBufferUsage.STORAGE),
    bO = gbuf(dev, own, GPUBufferUsage.STORAGE),
    bR = gbuf(dev, R, GPUBufferUsage.STORAGE),
    bS = gbuf(dev, new Float32Array(4), GPUBufferUsage.UNIFORM);
  const enc = dev.createCommandEncoder();
  run(dev, enc, pm, [imgs[0].createView(), lv(tM, 0), lv(tG, 0)], 1024, 1024, 4);
  run(dev, enc, pa, [imgs[1].createView(), imgs[2].createView(), imgs[3].createView(), lv(tA, 0)], meta.aw, meta.ah);
  for (const t of [tM, tG, tA]) mips(dev, enc, pp, t);
  dev.queue.submit([enc.finish()]);
  imgs.forEach((t) => t.destroy());
  if (dev.vkBC7) {
    tM = await dev.vkBC7(tM, 1);
    tG = await dev.vkBC7(tG, 1);
    tA = await dev.vkBC7(tA, 1);
  }
  owned.push(tM, tG, tA, tS, bH, bO, bR, bS);
  const bakeSun = (s) => {
    const d = s.dir || s;
    dev.queue.writeBuffer(bS, 0, new Float32Array([d[0], d[1], d[2], 0]));
    const e = dev.createCommandEncoder();
    run(dev, e, ps, [{ buffer: bH }, { buffer: bO }, { buffer: bR }, { buffer: bS }, lv(tS, 0)], sw, sh);
    mips(dev, e, pp, tS);
    dev.queue.submit([e.finish()]);
  };
  return { tM, tG, tA, tS, bakeSun };
}

const VS = 9;
class Mesh {
  constructor(nv, ni) {
    this.ab = new ArrayBuffer(Math.max(1, nv) * VS * 4);
    this.F = new Float32Array(this.ab);
    this.U8 = new Uint8Array(this.ab);
    this.I8 = new Int8Array(this.ab);
    this.U32 = new Uint32Array(this.ab);
    this.I = new Uint32Array(Math.max(3, ni));
    this.nv = 0;
    this.ni = 0;
    this.inst = [];
    this.chunks = [];
  }
  v(x, y, z, u, w, nx, ny, nz, e, t, s, l, d, sx, sz, veg) {
    const o = this.nv++ * VS,
      b = o * 4,
      F = this.F,
      I8 = this.I8,
      U8 = this.U8;
    F[o] = x;
    F[o + 1] = y;
    F[o + 2] = z;
    F[o + 3] = u;
    F[o + 4] = w;
    I8[b + 20] = nx * 127;
    I8[b + 21] = ny * 127;
    I8[b + 22] = nz * 127;
    I8[b + 23] = sat(e) * 127;
    U8[b + 24] = sat(t) * 255;
    U8[b + 25] = sat(s) * 255;
    U8[b + 26] = sat(l) * 255;
    U8[b + 27] = sat(d) * 255;
    I8[b + 28] = clamp(sx, -1, 1) * 127;
    I8[b + 29] = clamp(sz, -1, 1) * 127;
    I8[b + 30] = sat(veg) * 127;
    I8[b + 31] = 0;
    this.U32[o + 8] = this.inst.length;
  }
  end(f, v0, inst, extra) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = v0; i < this.nv; i++)
      for (let k = 0; k < 3; k++) {
        const q = this.F[i * VS + k];
        if (q < lo[k]) lo[k] = q;
        if (q > hi[k]) hi[k] = q;
      }
    const ch = {
      c: lo.map((q, i) => (q + hi[i]) / 2),
      r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
      lods: [],
      ...extra,
    };
    for (const l of f.lods) {
      const I = l.I;
      for (let i = 0; i < I.length; i++) this.I[this.ni + i] = I[i] + v0;
      ch.lods.push([this.ni, I.length, l.err * (extra.s || 1)]);
      this.ni += I.length;
    }
    this.chunks.push(ch);
    this.inst.push(inst);
  }
}
function blurGrid(A, w, h, r) {
  const t = new Float32Array(w * h),
    o = new Float32Array(w * h),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += A[j * w + clamp(i + d, 0, w - 1)];
      t[j * w + i] = s * k;
    }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += t[clamp(j + d, 0, h - 1) * w + i];
      o[j * w + i] = s * k;
    }
  return o;
}

function seatSite(M, f, g, T, o) {
  const n = g.w * g.h,
    carved = !!g.seen;
  const sh = new Float32Array(n),
    rk = new Float32Array(n),
    A = [0, 1, 2, 3].map(() => new Float32Array(n));
  const pl = T.surf && T.surf.planting && T.surf.planting.at ? T.surf.planting : null,
    live = new Float32Array(n),
    cov = new Float32Array(n);
  for (let j = 0; j < g.h; j++)
    for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i,
        x = g.X0 + i * g.c,
        z = g.Z0 + j * g.c;
      const seen = carved && g.cnt[k] > 0,
        q = T.sample(x, z);
      sh[k] = clamp((seen ? g.seen[k] / g.cnt[k] : T.heightAt(x, z)) - g.ref[k], -1, 1);
      rk[k] = g.ref[k] < 0.2 ? 1 : seen ? sat(0.5 + (g.rock0[k] / g.cnt[k]) * 1.25) : q.rock;
      live[k] = T.heightAt(x, z);
      cov[k] = pl ? +pl.at(x, z) || 0 : 0;
      A[0][k] = q.tone;
      A[1][k] = q.shore;
      A[2][k] = q.lich;
      A[3][k] = q.dry;
    }
  const CV = blurGrid(cov, g.w, g.h, 2),
    S = blurGrid(sh, g.w, g.h, 2),
    RK = blurGrid(rk, g.w, g.h, 2),
    [tn, sr, li, dr] = A.map((a) => blurGrid(a, g.w, g.h, 3));
  const v0 = M.nv,
    P = f.P,
    N = f.N;
  for (let i = 0; i < f.nv; i++) {
    const x = P[i * 3] + g.dx,
      z = P[i * 3 + 2] + g.dz;
    const gone = 1 - ss(0.12, 0.3, bil(g, RK, x, z));
    let y = P[i * 3 + 1] + bil(g, S, x, z) - gone * 0.8 - (f.W8[i] < 8 ? 0.1 : 0);
    const cv = pl ? ss(0.6, 0.9, bil(g, CV, x, z)) : 0;
    if (cv > 0) y = mix(y, Math.min(y, bil(g, live, x, z) - 0.05), cv);
    M.v(
      x,
      y,
      z,
      f.UV[i * 2],
      f.UV[i * 2 + 1],
      N[i * 3],
      N[i * 3 + 1],
      N[i * 3 + 2],
      1,
      bil(g, tn, x, z),
      bil(g, sr, x, z),
      bil(g, li, x, z),
      bil(g, dr, x, z),
      0,
      0,
      0,
    );
  }
  M.end(f, v0, [1, 0, 1, hash(f.nv, 3, 1), 1, 1, 1, 0, 0, 0, 0, 0], { size: 3, site: true });
}

function placeLoose(T, L, shots, meta, sites, o) {
  const kit = meta.forms.filter((f) => !f.site);
  if (!kit.length || o.loose === false) return [];
  const clear = makeClear(L, shots, o.exclude || []),
    H = T.heightAt,
    out = [],
    q = [0, 0, 0];
  const cams = shots
    .filter((s) => ['shore', 'harbour', 'island'].includes(s.name))
    .flatMap((s) => [s.from, s.mid, s.to].filter(Boolean).map((c) => ({ B: camBasis(c), far: s.name === 'island' })));
  if (!cams.length) return [];
  const inSite = (x, z) =>
    sites.some(
      (g) => x > g.X0 && z > g.Z0 && x < g.X0 + g.w * g.c && z < g.Z0 + g.h * g.c && bil(g, g.veg, x, z) > 0.02,
    );
  const C = 5,
    dens = o.density ?? 1;
  for (let j = -28; j < 6; j++)
    for (let i = -16; i < 28; i++) {
      const R = rng((hash(i, j, 91) * 4294967296) >>> 0),
        x = (i + R()) * C,
        z = (j + R()) * C,
        pick = R(),
        sc = R(),
        turn = R(),
        roll = R();
      const y = H(x, z);
      if (y < 0.1 || y > 8) continue;
      let seen = 0;
      for (const c of cams) {
        project(c.B, x, y, z, q);
        if (q[2] > 16 && q[2] < (c.far ? 190 : 70) && q[0] > -0.05 && q[0] < 1.05 && q[1] > 0.4 && q[1] < 1.05)
          seen = Math.max(seen, c.far ? 0.5 : 1);
      }
      if (!seen) continue;
      const clus = ss(0.45, 0.7, vnoise(x / 14, z / 14, 5));
      const e = 2.5,
        gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
        gz = (H(x, z + e) - H(x, z - e)) / (2 * e),
        sl = Math.hypot(gx, gz);
      const foot = (H(x + 4, z) + H(x - 4, z) + H(x, z + 4) + H(x, z - 4)) / 4 - y;
      if (roll > (0.03 + 0.3 * clus + ss(0.05, 0.4, foot) * 0.3) * dens * (seen < 1 ? 0.6 : 1)) continue;
      if (sl > 0.45 || clear(x, z) < 1.8 || inSite(x, z)) continue;
      const s = T.sample(x, z);
      let rk = 0;
      for (let a = 0; a < 6; a++) rk += T.sample(x + Math.cos(a) * 1.5, z + Math.sin(a) * 1.5).rock / 6;
      if (s.rock < 0.6 || rk < 0.6 || s.path > 0.3) continue;
      const pl = T.surf && T.surf.planting;
      if (pl && pl.at && pl.at(x, z) > 0.2) continue;
      if (o.avoid && o.avoid(x, z)) continue;
      if (Math.hypot(x + 32, z + 62) < 40) continue;
      out.push({
        f: kit[(pick * kit.length) | 0],
        x,
        z,
        y,
        turn: (turn * 4) | 0,
        s: 0.4 + sc * sc * 0.6,
        gx,
        gz,
        q: s,
      });
    }
  return out;
}
function seatLoose(M, it, T) {
  const f = it.f,
    v0 = M.nv,
    a = (it.turn * Math.PI) / 2,
    c = Math.round(Math.cos(a)),
    s = Math.round(Math.sin(a));
  let lo = it.y;
  for (let k = 0; k < 6; k++) lo = Math.min(lo, T.heightAt(it.x + Math.cos(k) * it.s, it.z + Math.sin(k) * it.s));
  const y0 = mix(lo, it.y, 0.5) - 0.12 * it.s;
  for (let i = 0; i < f.nv; i++) {
    const lx = f.P[i * 3] * it.s,
      ly = f.P[i * 3 + 1] * it.s,
      lz = f.P[i * 3 + 2] * it.s;
    const wx = c * lx + s * lz,
      wz = -s * lx + c * lz,
      nx = f.N[i * 3],
      nz = f.N[i * 3 + 2];
    const tilt = (it.gx * wx + it.gz * wz) * 0.6;
    M.v(
      it.x + wx,
      y0 + ly + tilt - (ly < 0 ? 0.2 : 0),
      it.z + wz,
      f.UV[i * 2],
      f.UV[i * 2 + 1],
      c * nx + s * nz,
      f.N[i * 3 + 1],
      -s * nx + c * nz,
      1,
      it.q.tone,
      it.q.shore,
      it.q.lich,
      it.q.dry,
      it.gx * 0.6,
      it.gz * 0.6,
      0,
    );
  }
  M.end(f, v0, [c, s, 1, hash(it.x * 10, it.z * 10, 2), 0.6, 1.03, 1, it.turn, 0, 0, 0, 0], {
    size: f.H * it.s,
    s: it.s,
  });
}

function borrowScan(T) {
  try {
    const c = T.code;
    if (typeof c !== 'string' || !T.bgl || !T.bindGroup) return null;
    const a = /@group\(1\)\s*@binding\((\d+)\)\s*var\s+tSA\s*:\s*texture_2d_array<f32>/.exec(c),
      d = /@group\(1\)\s*@binding\((\d+)\)\s*var\s+tSD\s*:\s*texture_2d_array<f32>/.exec(c);
    const K = /const SA_K = ([\d.]+);/.exec(c),
      AO = /const SA_AO = ([\d.]+);/.exec(c),
      M = /const SA_M = (array<vec3f, 3>\([^;]+\));/.exec(c),
      G = /const FR_GR = (vec2f\([^;]+\));/.exec(c);
    const col = (n, dflt) => (new RegExp(`const ${n} = (vec3f\\([^;]+\\));`).exec(c) || [0, dflt])[1];
    if (!a || !d || !K || !AO || !M || !G) return null;
    const LK = /const SL_K = ([\d.]+);/.exec(c),
      LAO = /const SL_AO = ([\d.]+);/.exec(c),
      LM = /const SL_M = (vec3f\([^;]+\));/.exec(c),
      land = !!(LK && LAO && LM);
    return {
      land,
      code:
        `@group(1) @binding(${a[1]}) var dSA: texture_2d_array<f32>;\n@group(1) @binding(${d[1]}) var dSD: texture_2d_array<f32>;\nconst DSK = ${K[1]}; const DSAO = ${AO[1]}; const DSM = ${M[1]}; const DGR = ${G[1]};\n` +
        (land ? `const DLK = ${LK[1]}; const DLAO = ${LAO[1]}; const DLM = ${LM[1]};\n` : ''),
      rock: col('FR_ROCK'),
      shore: col('FR_SHORE'),
      wet: col('FR_WET'),
      fill: col('FR_FILL'),
      fillG: col('FR_FILLG'),
    };
  } catch (e) {
    return null;
  }
}

const code = (hasP, scan) => {
  const G = scan ? 2 : 1,
    C = (k, d) => (scan && scan[k]) || d;
  return /* wgsl */ `
${scan ? scan.code : ''}
struct DInst { a: vec4f, b: vec4f, c: vec4f };
@group(${G}) @binding(0) var<storage, read> dI: array<DInst>;
@group(${G}) @binding(1) var<uniform> dU: array<vec4f, 2>;
@group(${G}) @binding(2) var dM: texture_2d_array<f32>;
@group(${G}) @binding(3) var dG: texture_2d_array<f32>;
@group(${G}) @binding(4) var dA: texture_2d_array<f32>;
@group(${G}) @binding(5) var dS: texture_2d_array<f32>;
fn dGain() -> vec3f { return ${hasP ? 'param_rockGain() * param_tint()' : 'vec3f(1)'} * dU[0].x; }
fn dBump() -> f32 { return ${hasP ? 'param_bump()' : '1.0'} * dU[0].y; }
fn dCav() -> f32 { return ${hasP ? 'param_cavity()' : '1.0'} * dU[0].z; }
fn dCon() -> f32 { return ${hasP ? 'param_contrast() * 1.25' : '1.0'} * dU[0].w; }

struct DVO {
  @builtin(position) p: vec4f, @location(0) w: vec3f, @location(1) uv: vec2f, @location(2) n: vec4f, @location(3) g: vec4f, @location(4) sl: vec3f, @location(5) @interpolate(flat) id: u32
};
@vertex fn dvs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) n: vec4f, @location(3) g: vec4f, @location(4) sl: vec4f, @location(5) id: u32) -> DVO {
  var o: DVO; o.p = toClip(p); o.w = p; o.uv = uv; o.n = n; o.g = g; o.sl = sl.xyz; o.id = id; return o;
}
@vertex fn dvsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return toClip(p); }

fn dDec(e: vec2f) -> vec2f { let g = clamp(e * 2.0 - 1.0, vec2f(-0.95), vec2f(0.95)); return g / (1.0 - abs(g)); }
fn dLum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
struct DTap { m: vec4f, b: vec3f };
fn dTap(l: i32, u: vec2f, ux: vec2f, uy: vec2f) -> DTap {
  return DTap(textureSampleGrad(dM, sAniso, u, l, ux, uy), vec3f(dDec(textureSampleGrad(dG, sAniso, u, l, ux, uy).xy), 0.0));
}
${
  scan
    ? `
struct DScan { c: vec3f, g: vec2f, ao: f32, e: f32 };
fn dScan(u: vec2f, ux: vec2f, uy: vec2f, grow: f32, lod: f32) -> DScan {
  let d = textureSampleGrad(dSD, sAniso, u, 0, ux, uy);
  let l = clamp(grow * 2.0, 0.0, 1.999); let i = i32(floor(l)); let t = l - f32(i);
  let a = textureSampleGrad(dSA, sAniso, u, i, ux, uy); let b = textureSampleGrad(dSA, sAniso, u, i + 1, ux, uy);
  var rk = b.a; if (i == 0) { rk = textureSampleGrad(dSA, sAniso, u, 2, ux, uy).a; }
  let soft = 0.03 + 0.5 * smoothstep(0.5, 4.0, lod);
  let w = mix(t, 1.0 - smoothstep(t - soft, t + soft, rk), 1.0 - smoothstep(1.5, 4.0, lod));
  return DScan(mix(a.rgb * a.rgb / DSM[i], b.rgb * b.rgb / DSM[i + 1], w), dDec(d.xy), d.z / DSAO, max(d.w * 2.0 / 0.9, 0.12));
}`
    : ''
}
${
  scan && scan.land
    ? `
fn dSoil(m: vec4f, c: f32, far: f32) -> f32 {
  let near = smoothstep(1.0 - c - 0.03, 1.0 - c + 0.03, m.x);
  var f = m.y * saturate(c / 0.1);
  if (c > 0.1) { f = mix(m.y, m.z, saturate((c - 0.1) / 0.2)); }
  if (c > 0.3) { f = mix(m.z, m.w, saturate((c - 0.3) / 0.25)); }
  return mix(near, f, far) * saturate(c * 30.0);
}`
    : ''
}

@fragment fn dfs(i: DVO) -> SurfaceOut {
  let w = i.w; let dx = dpdx(w); let dy = dpdy(w); let ux = dpdx(i.uv); let uy = dpdy(i.uv);
  let I = dI[i.id];
  let fp = max(min(length(dx), length(dy)), max(length(dx), length(dy)) * 0.25);
  let gv = normalize(i.n.xyz);
  var fn_ = cross(dx, dy); let fl = length(fn_);
  fn_ = select(gv, fn_ / max(fl, 1e-12), fl > 1e-10); if (dot(fn_, gv) < 0.0) { fn_ = -fn_; }
  let gn = normalize(mix(gv, fn_, 0.6 * (1.0 - smoothstep(0.5, 0.85, min(gv.y, fn_.y)))));
  let steep = 1.0 - smoothstep(0.5, 0.82, min(gv.y, fn_.y + 0.1));
  let bl = 1.0 + steep * 4.0; let bx = ux * bl + vec2f(steep * dU[1].y, 0.0);
  let by = uy * bl + vec2f(0.0, steep * dU[1].z);
  let A0 = textureSampleGrad(dA, sAniso, i.uv, 0, bx, by);
  let A1 = textureSampleGrad(dA, sAniso, i.uv, 1, bx, by);
  let A2 = textureSampleGrad(dA, sAniso, i.uv, 2, bx, by);
  let SV = textureSampleGrad(dS, sLinear, i.uv, 0, bx, by);
  let an = A0.xy * 2.0 - 1.0; let ay = sqrt(max(1.0 - dot(an, an), 0.02));
  var bn = vec3f(I.a.x * an.x + I.a.y * an.y, ay, -I.a.y * an.x + I.a.x * an.y);
  bn = normalize(vec3f(bn.x - i.sl.x * bn.y, bn.y, bn.z - i.sl.y * bn.y));
  let n0 = normalize(mix(bn, gn, steep));
  let ao0 = mix(A0.z, max(A0.z, 0.6), steep); let soil0 = A0.w; let tone0 = A1.x * 2.0; let fresh = A1.y;
  let lich0 = A1.z * 1.25; let moss0 = A1.w * I.b.x; let vein0 = A2.x * I.b.z;

  let cheap = !isMainView();
  let det = select(1.0 - smoothstep(0.06, 0.16, fp), 0.0, cheap);
  let nz = noiseTex(w.xz * 0.045 + w.y * 0.03, 0.0);
  let nz2 = noiseTex(w.xz * 0.21 + vec2f(w.y * 0.17, -w.y * 0.11), max(log2(fp * 100.0), 0.0));

  let side = steep + (nz2.a - 0.5) * 0.3 > 0.45;
  ${scan ? 'var tu = vec3f(DGR.x, 0.0, DGR.y); var tv = vec3f(-DGR.y, 0.0, DGR.x);' : 'var tu = vec3f(0.8134, 0.0, -0.5817); var tv = vec3f(0.5817, 0.0, 0.8134);'}
  var off = vec2f(I.a.w * 31.0, I.a.w * 17.0);
  var LA = vec3f(1); var le = 1.0; var lao = 1.0; var LS = vec4f(0.5, 0.0, 0.0, 0.0); var lfar = 0.0;
  ${
    scan && scan.land
      ? `if (!cheap) {
    let lq = vec2f(dot(w, tu), dot(w, tv)) * DLK; let lx = vec2f(dot(dx, tu), dot(dx, tv)) * DLK;
    let ly = vec2f(dot(dy, tu), dot(dy, tv)) * DLK;
    let la = textureSampleGrad(dSA, sAniso, lq, 3, lx, ly); LA = la.rgb * la.rgb / DLM;
    let ld = textureSampleGrad(dSD, sAniso, lq, 1, lx, ly); le = ld.w * 2.0 / 0.9; lao = ld.z / DLAO;
    LS = textureSampleGrad(dSA, sAniso, lq, 4, lx, ly);
    lfar = smoothstep(1.0, 3.0, log2(max(fp * DLK * 2048.0, 1e-3)));
  }`
      : ''
  }
  if (side) {
    let ai = round(atan2(gv.z, gv.x) / 0.7853982); let ang = ai * 0.7853982; let hz = vec2f(cos(ang), sin(ang));
    tu = vec3f(-hz.y, 0.0, hz.x); tv = normalize(vec3f(-hz.x * 0.4, 1.0, -hz.y * 0.4)); off += ai * 3.7;
  }
  let q = vec2f(dot(w, tu), dot(w, tv)) + off; let qx = vec2f(dot(dx, tu), dot(dx, tv));
  let qy = vec2f(dot(dy, tu), dot(dy, tv));
  let fq = max(min(length(qx), length(qy)), max(length(qx), length(qy)) * 0.25);

  let tone = i.g.x; let t = tone - 0.5;
  let shw = smoothstep(0.15, 0.9, i.g.y + (nz.r - 0.5) * 0.4);
  let base = mix(${C('rock', 'vec3f(0.2, 0.19, 0.175)')}, ${C('shore', 'vec3f(0.14, 0.12, 0.098)')}, shw);
  let k = max(exp2(t) * tone0 * I.b.y, 0.25);
  let grow = saturate(((i.g.z - 0.1) / 0.85 + dU[1].w) * lich0 + (LS.x - 0.5) * 0.25 + (nz2.r - 0.5) * 0.25 + (nz.g - 0.5) * 0.25 - shw * 0.35 - fresh * 0.3);
  let faceK = saturate(max(fresh * 0.5, steep));

  var c = vec3f(1); var g = vec2f(0); var mao = 1.0; var e = 1.0; var hgt = 0.5;
  if (det > 0.0) {
    ${
      scan
        ? `
    let sk = DSK * select(1.0, 1.6, side);
    let S = dScan(q * sk, qx * sk, qy * sk, grow, log2(max(fq * sk * 2048.0, 1e-3)));
    c = max(mix(vec3f(1), S.c, dCon() * mix(1.0, 1.3, grow) * mix(1.0, 0.75, faceK) * det), vec3f(0.35));
    mao = mix(1.0, max(S.ao, 0.6), det);
    if (side) {
      g = S.g * 0.5 * det; e = mix(1.0, clamp(S.e, 0.6, 1.0), 0.4 * det);
    } else {
      e = mix(1.0, clamp(S.e, 0.55, 1.4), det * 0.8); g = S.g * 0.15 * det;
    }
    hgt = saturate(0.5 + (S.ao - 1.0) * 2.0 + (dLum(S.c) - 1.0) * 0.3);`
        : `
    let T0 = dTap(0, q * 0.5, qx * 0.5, qy * 0.5); let T1 = dTap(0, q.yx * 0.17 + 0.3, qx.yx * 0.17, qy.yx * 0.17);
    c = vec3f(mix(1.0, T0.m.r * 2.0 * mix(1.0, T1.m.r * 2.0, 0.8), det)); g = (T0.b.xy * 0.5 + T1.b.yx * 0.5) * det; mao = mix(1.0, T0.m.a, det * 0.6); hgt = T0.m.g;
    let ls = 0.3; let L = textureSampleLevel(dM, sRepeat, q * ls, 2, max(log2(fq * ls * 1024.0), 0.0));
    let cd = 0.03 + 0.3 * grow; let cp = 0.02 + 0.35 * grow; let ee = 0.02 + fq * 1.5;
    let cv = mix(vec2f(1.0 - smoothstep(cd - ee, cd + ee, L.r + 0.004), 1.0 - smoothstep(cp - ee, cp + ee, L.g + 0.004)), vec2f(cd, cp), smoothstep(0.012, 0.04, fq));
    c *= mix(mix(vec3f(1), vec3f(0.45, 0.42, 0.4), cv.x), vec3f(1.5, 1.53, 1.58), cv.y) / (1.0 - cd * 0.57 + cp * 0.53);`
    }
    if (faceK > 0.05) {
      let F = dTap(1, q * 0.5, qx * 0.5, qy * 0.5);
      let fk = faceK * det;
      c *= mix(1.0, F.m.r * 2.0, fk * 0.7); g += F.b.xy * 0.5 * fk; mao *= mix(1.0, F.m.a, fk * 0.6);
      e *= mix(1.0, 0.6 + 0.4 * F.m.a, fk);
      hgt = mix(hgt, F.m.g, fk);
    }
  }
  let lk = 1.0 - steep * 0.7;
  c *= max(mix(vec3f(1), LA, mix(0.5, 0.7, 1.0 - det) * dCon() * lk), vec3f(0.5));
  let cl = dLum(c); if (cl > 1.0) { c *= (1.0 + (cl - 1.0) / (1.0 + (cl - 1.0) * 1.0)) / cl; }
  c *= 1.05;
  e *= mix(1.0, clamp(le, 0.6, 1.3), 0.4 * lk); mao *= mix(1.0, max(lao, 0.6), 0.4 * lk);
  let warm = (nz.b - 0.5) * 2.0;
  var col = base * vec3f(1.0 + warm * 0.05, 1.0, 1.0 - warm * 0.06) * k * c * mix(vec3f(1), vec3f(1.06, 1.05, 1.04), fresh);
  ${
    scan && scan.land
      ? `let lfill = dSoil(LS, 0.12 * smoothstep(0.4, 2.2, w.y + (nz2.g - 0.5)) * (1.0 - shw * 0.6) * (1.0 - fresh), lfar) * (1.0 - steep);
  col = mix(col, mix(${C('fill', '')}, ${C('fillG', '')}, saturate((LS.x - 0.9) * 4.0 + (nz2.r - 0.5) * 1.5)) * mix(1.0, clamp(dLum(c), 0.6, 1.5), 0.7), lfill * 0.85);`
      : ''
  }

  let vein = smoothstep(0.25, 0.8, vein0 + (hgt - 0.5) * 0.4 * saturate(vein0 * 4.0)) * (1.0 - steep);
  col = mix(col, vec3f(0.36, 0.35, 0.335) * clamp(dLum(c), 0.7, 1.3) * mix(0.85, 1.1, tone), vein * 0.45);

  let soilK = max(soil0, moss0) * (1.0 - steep);
  var soil = 0.0;
  if (soilK > 0.1) {
    var so = vec4f(0.5, 0.5, 0.4, 1.0);
    if (det > 0.0) { so = textureSampleGrad(dM, sAniso, q * 0.8, 3, qx * 0.8, qy * 0.8); }
    soil = smoothstep(0.35, 0.6, soilK + (so.g - 0.5) * 0.5 + (hgt - 0.5) * 0.4);
    let inland = smoothstep(0.4, 1.6, w.y + (nz2.g - 0.5) * 0.6);
    let fc = mix(mix(${C('fill', 'vec3f(0.13, 0.11, 0.075)')}, ${C('fillG', 'vec3f(0.085, 0.095, 0.05)')}, saturate(moss0 * 0.8 + (nz2.r - 0.5))), base * 0.6, 1.0 - inland);
    col = mix(col, fc * mix(1.0, so.r * 2.0, 0.7) * mix(1.0, clamp(dLum(c), 0.6, 1.5), 0.5), soil * mix(0.6, 0.9, inland));
    e = mix(e, min(e, 1.0) * 0.9, soil);
  }
  let wet = smoothstep(0.15, 0.7, 1.0 - smoothstep(0.06, 0.32, w.y + (nz2.r - 0.5) * 0.25 + (hgt - 0.5) * 0.15));
  col = mix(col, ${C('wet', 'vec3f(0.05, 0.044, 0.036)')} * clamp(c, vec3f(0.5), vec3f(1.8)), wet);
  col *= dGain() * ${hasP ? '(mix(1.0, param_airRock(), smoothstep(0.4, 0.9, normalize(frame.mainCamPos - w).y) * smoothstep(25.0, 60.0, distance(frame.mainCamPos, w))))' : '1.0'};

  var n = normalize(n0 - (tu * g.x + tv * g.y) * dBump());
  let V = viewDir(w); let nv = dot(n, V); if (nv < 0.08) { n = normalize(n + V * (0.08 - nv)); }
  let vis = mix(SV[i32(I.b.w)], 1.0, max(steep * 0.8, 1.0 - dU[1].x));
  let cavK = dCav();
  let E = clamp(1.0 - (1.0 - e * 0.93) * cavK, 0.0, 1.8);
  col *= 1.0 + max(E - 1.0, 0.0) * 0.85 * vis;

  var s = makeSurface(w, n);
  s.geoNormal = n0; s.albedo = col;
  s.roughness = mix(mix(mix(0.78, 0.92, grow), 0.95, soil), 0.5, wet * (1.0 - smoothstep(0.0, 0.3, w.y)));
  s.specular = mix(0.022, 0.04, 1.0 - smoothstep(0.5, 0.8, s.roughness));
  s.ao = saturate(1.0 - (1.0 - ao0 * saturate(0.82 * mao)) * cavK);
  s.sunOcclusion = mix(1.0, vis, 0.9) * min(E, 1.0);
  s.shadowOffset = 0.05 + pixelSize(w) * 4.0;
  return shade(s);
}`;
};

export async function add(ctx, T, L, opts = {}) {
  if ((opts && opts.dress === false) || !T || !T.heightAt || !T.sample) return null;
  const o = (opts && opts.dress) || {},
    t0 = performance.now(),
    dev = ctx.device;
  startPipes(dev);
  let data;
  try {
    data = await prefetch();
  } catch (e) {
    ctx.warn?.(String(e));
    return null;
  } finally {
    pending = null;
  }
  const meta = parse(data[0]),
    t1 = performance.now(),
    owned = [];
  const texP = buildTextures(dev, meta, data.slice(1), owned);
  const shots = (ctx.shots && ctx.shots.length ? ctx.shots : (ctx.layout && ctx.layout.shots) || L.shots || []).filter(
    (s) => s && s.mid,
  );
  const sites = groundSites(L)
    .map((g) => ({ g, f: meta.forms.find((f) => f.name === g.name) }))
    .filter((s) => s.f);
  const loose = placeLoose(
    T,
    L,
    shots,
    meta,
    sites.map((s) => s.g),
    o,
  );
  const t2 = performance.now();
  let nv = 0,
    ni = 0;
  for (const f of [...sites.map((s) => s.f), ...loose.map((l) => l.f)]) {
    nv += f.nv;
    for (const l of f.lods) ni += l.n;
  }
  const tex = await texP;
  if (!nv) {
    owned.forEach((b) => b.destroy());
    return { stats: { sites: 0 } };
  }
  tex.bakeSun(ctx.sun.dir);
  const M = new Mesh(nv, ni);
  for (const s of sites) seatSite(M, s.f, s.g, T, o);
  for (const l of loose) seatLoose(M, l, T);
  const t3 = performance.now();
  const buf = (d, u) => {
    const b = gbuf(dev, d, u);
    owned.push(b);
    return b;
  };
  const vb = buf(M.ab, GPUBufferUsage.VERTEX),
    ib = buf(M.I, GPUBufferUsage.INDEX),
    sb = buf(new Float32Array(M.inst.flat()), GPUBufferUsage.STORAGE);
  const U = new Float32Array([
      o.gain ?? 1,
      o.bump ?? 1,
      o.cav ?? 1,
      o.con ?? 1,
      o.vis ?? 1,
      6 / meta.aw,
      6 / meta.ah,
      o.grow ?? 0.1,
    ]),
    ub = buf(U, GPUBufferUsage.UNIFORM);
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    FR = GPUShaderStage.FRAGMENT;
  const ta = (b) => ({ binding: b, visibility: FR, texture: { viewDimension: '2d-array' } });
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: VF, buffer: { type: 'uniform' } },
      ta(2),
      ta(3),
      ta(4),
      ta(5),
    ],
  });
  const av = (t) => t.createView({ dimension: '2d-array' });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [{ buffer: sb }, { buffer: ub }, av(tex.tM), av(tex.tG), av(tex.tA), av(tex.tS)].map(
      (resource, binding) => ({ binding, resource }),
    ),
  });
  const stats = {
    sites: sites.length,
    loose: loose.length,
    carved: sites.some((s) => s.g.seen),
    verts: M.nv,
    tris: M.chunks.reduce((a, c) => a + c.lods[0][1] / 3, 0),
    msLoad: Math.round(t1 - t0),
    msPlace: Math.round(t2 - t1),
    msBuild: Math.round(t3 - t2),
  };
  const lists = new Map(),
    tol = o.lod ?? 1.5;
  const select = (v, f) => {
    const out = [],
      pl = v.planes || [],
      eye = v.lodEye || (f && f.lodEye) || v.camPos;
    let pa = (f && f.pixelAngle) || v.pixelAngle || 0.001;
    if (f && f.shot && f.shot.mid && f.shot.mid.fovY && f.height)
      pa = (2 * Math.tan((f.shot.mid.fovY * Math.PI) / 360)) / f.height;
    let tris = 0;
    for (const c of M.chunks) {
      let vis = true;
      for (let k = 0; k < pl.length; k++) {
        const p = pl[k];
        if (p[0] * c.c[0] + p[1] * c.c[1] + p[2] * c.c[2] + p[3] < -c.r) {
          vis = false;
          break;
        }
      }
      if (!vis) continue;
      const d = Math.max(1, Math.hypot(c.c[0] - eye[0], c.c[1] - eye[1], c.c[2] - eye[2]) - c.r * 0.6),
        mpp = d * pa;
      let l = 0;
      while (l < 2 && c.lods[l + 1][2] < mpp * tol) l++;
      if (v.kind === 'shadow') {
        const ci = v.index || 0;
        if (!c.site && ci > 1) continue;
        l = Math.min(2, Math.max(l, 1) + (ci > 1 ? 1 : 0));
      } else if (v.kind !== 'main') {
        if (!c.site) continue;
        l = 2;
      } else if (c.size / mpp < 1.5) continue;
      out.push(c.lods[l]);
      tris += c.lods[l][1] / 3;
    }
    lists.set(v.key, out);
    if (v.kind === 'main') stats.drawn = tris;
  };
  const draw = (pass, v) => {
    const l = lists.get(v.key);
    if (!l || !l.length) return;
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const [a, n] of l) pass.drawIndexed(n, 1, a);
  };
  const hasP = !!(
    ctx.params &&
    ctx.params.rockGain !== undefined &&
    ctx.params.cavity !== undefined &&
    ctx.params.groundGain !== undefined
  );
  const scan = o.scan === false ? null : borrowScan(T);
  stats.scan = !!scan;
  const h = ctx.addDraw({
    label: 'dress',
    code: code(hasP, scan),
    vs: 'dvs',
    fs: 'dfs',
    vsShadow: 'dvsShadow',
    layouts: scan ? [T.bgl, bgl] : [bgl],
    bindGroups: scan ? [T.bindGroup('main'), bg] : [bg],
    buffers: [
      {
        arrayStride: VS * 4,
        attributes: [
          [0, 'float32x3'],
          [12, 'float32x2'],
          [20, 'snorm8x4'],
          [24, 'unorm8x4'],
          [28, 'snorm8x4'],
          [32, 'uint32'],
        ].map(([offset, format], shaderLocation) => ({ shaderLocation, offset, format })),
      },
    ],
    cull: 'back',
    shadow: o.shadow ?? 'static',
    maxCascade: 2,
    reflect: true,
    bake: false,
    contactClass: 'ground',
    order: 11,
    beforeView(enc, v, f) {
      select(v, f);
    },
    draw,
    drawShadow: draw,
  });
  stats.ms = Math.round(performance.now() - t0);
  return {
    stats,
    setSun(s) {
      tex.bakeSun(s);
    },
    setLook(a) {
      U.set(a);
      dev.queue.writeBuffer(ub, 0, U);
    },
    dispose() {
      h.remove?.();
      owned.forEach((b) => b.destroy());
    },
  };
}
