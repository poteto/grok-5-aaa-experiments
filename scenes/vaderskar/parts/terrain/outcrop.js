import { vkc, vkcFetch } from './vkc.js';

import { sat, clamp, mix, ss } from './util.js';
import { CAM, SITES } from './outcrop-site.js';

export const replaces = [...new Set(SITES.map((s) => s.kind || 'ledge'))];

const known = (L) => {
  const v = L && L.views && L.views.v2;
  return !!(v && v.name === 'meadow' && v.position);
};

const shiftOf = (L) => {
  const p = L.views.v2.position;
  return [p[0] - CAM[0], 0, p[2] - CAM[2]];
};

function b64(s) {
  const b = atob(s),
    u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}

let decoded = null;
function sites(L) {
  if (decoded && decoded.L === L) return decoded.list;
  const sh = shiftOf(L);
  const list = SITES.map((S) => {
    const hb = b64(S.h),
      H = new Int16Array(hb.buffer),
      C = b64(S.w),
      Gd = S.guard ? b64(S.guard) : null;
    const ox = S.O[0] + sh[0],
      oz = S.O[2] + sh[2],
      ax = S.A[0],
      az = S.A[1],
      dx = az,
      dz = -ax;
    const oy = S.O[1] + (S.g0 !== undefined ? L.height(ox, oz) - S.g0 : 0);
    const box = (s0, d0, s1, d1) => {
      const b = [1e9, 1e9, -1e9, -1e9];
      for (const s of [s0, s1])
        for (const d of [d0, d1]) {
          const x = ox + ax * s + dx * d,
            z = oz + az * s + dz * d;
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], z);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], z);
        }
      return b;
    };
    return {
      ...S,
      ox,
      oy,
      oz,
      ax,
      az,
      dx,
      dz,
      H,
      C,
      Gd,
      box: box(S.s0, S.d0, S.s0 + (S.ns - 1) * S.c, S.d0 + (S.nd - 1) * S.c),
      boxes: (S.ex || [[S.bb[0], S.bb[2], S.bb[3], S.bb[5]]]).map((e) => box(...e)),
    };
  });
  decoded = { L, list };
  return list;
}

export function makeGround(L) {
  if (!known(L)) return null;
  const list = sites(L),
    bb = [1e9, 1e9, -1e9, -1e9];
  for (const s of list) {
    bb[0] = Math.min(bb[0], s.box[0]);
    bb[1] = Math.min(bb[1], s.box[1]);
    bb[2] = Math.max(bb[2], s.box[2]);
    bb[3] = Math.max(bb[3], s.box[3]);
  }
  return {
    bb,
    parts: list.map((s) => s.box),
    apply(x, z, base, h, o) {
      for (let n = 0; n < list.length; n++) {
        const S = list[n],
          b = S.box;
        if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
        const ex = x - S.ox,
          ez = z - S.oz;
        const fx = (ex * S.ax + ez * S.az - S.s0) / S.c,
          fz = (ex * S.dx + ez * S.dz - S.d0) / S.c;
        if (fx < 0 || fz < 0 || fx >= S.ns - 1 || fz >= S.nd - 1) continue;
        const i = fx | 0,
          j = fz | 0,
          u = fx - i,
          v = fz - j,
          k = j * S.ns + i,
          r = S.ns,
          H = S.H,
          C = S.C;
        const w00 = (1 - u) * (1 - v),
          w10 = u * (1 - v),
          w01 = (1 - u) * v,
          w11 = u * v;
        const w = (C[k * 2] * w00 + C[k * 2 + 2] * w10 + C[(k + r) * 2] * w01 + C[(k + r) * 2 + 2] * w11) / 255;
        if (w <= 0.002) continue;
        const y = S.oy + (H[k] * w00 + H[k + 1] * w10 + H[k + r] * w01 + H[k + r + 1] * w11) / 500;
        const c0 = C[k * 2 + 1],
          c1 = C[k * 2 + 3],
          c2 = C[(k + r) * 2 + 1],
          c3 = C[(k + r) * 2 + 3];
        const rock = ((c0 >> 4) * w00 + (c1 >> 4) * w10 + (c2 >> 4) * w01 + (c3 >> 4) * w11) / 15;
        const cov = ((c0 & 15) * w00 + (c1 & 15) * w10 + (c2 & 15) * w01 + (c3 & 15) * w11) / 15;
        h = mix(h, clamp(y, base - 1.6, base + 1.6), w);
        const t = rock > 0.3 ? 0.4 : -0.4;
        const kc = Math.max(cov, w * S.clear);
        let g = 0;
        if (S.Gd) {
          const G = S.Gd;
          g = Math.max(G[k], G[k + 1], G[k + r], G[k + r + 1]) / 255;
        }
        if (g > 0.3) {
          o.rock = Math.min(o.rock, mix(o.rock, t, kc));
          continue;
        }
        o.rock = mix(o.rock, t, kc);
        o.joint *= 1 - kc;
        o.moss *= 1 - kc * 0.7;
        o.rust *= 1 - kc * 0.7;
        o.soil *= 1 - kc * 0.6;
        o.dry = mix(o.dry, Math.max(o.dry, S.dry), kc);
        o.cav = mix(o.cav, 0.5, kc);
      }
      return h;
    },
  };
}

export function excludeBoxes(L) {
  return known(L) ? sites(L).flatMap((s) => s.boxes) : [];
}

const BAKE = /* wgsl */ `
struct Site { rect: vec4f, sun: vec4f, prm: vec4f };
@group(0) @binding(0) var<storage, read> hgt: array<u32>;
@group(0) @binding(1) var<storage, read> sites: array<Site>;
@group(0) @binding(2) var<uniform> G: vec4f;
@group(0) @binding(3) var aux: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var dst: texture_storage_2d<rgba8unorm, write>;
var<private> R: vec4i; var<private> QS: f32;
fn H(p: vec2i) -> f32 {
  let q = clamp(p, R.xy, R.xy + R.zw - 1); let k = u32(q.y) * u32(G.x) + u32(q.x); let w = hgt[k >> 1u];
  return f32(select(w & 0xffffu, w >> 16u, (k & 1u) == 1u)) * QS;
}
fn Hb(p: vec2f) -> f32 {
  let f = floor(p); let i = vec2i(f); let t = p - f;
  return mix(mix(H(i), H(i + vec2i(1, 0)), t.x), mix(H(i + vec2i(0, 1)), H(i + vec2i(1, 1)), t.x), t.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let S = sites[u32(G.z)]; R = vec4i(S.rect); QS = S.prm.y;
  if (i32(id.x) >= R.z || i32(id.y) >= R.w) { return; }
  let p = R.xy + vec2i(id.xy); let cell = S.prm.z; let h0 = H(p);
  let gx = (H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) / (2.0 * cell);
  let gy = (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) / (2.0 * cell);
  let n = normalize(vec3f(-gx, -gy, 1.0));
  let L = S.sun.xyz; let nl = max(dot(n, L), 0.0);
  var vis = 0.0;
  if (nl > 0.0 && L.z > 0.02) {
    vis = 1.0; let hl = max(length(L.xy), 1e-4); let dir = L.xy / hl; let rise = L.z / hl;
    var s = 1.0; let maxS = S.prm.w / cell;
    for (var i = 0; i < 64; i++) {
      if (s > maxS) { break; }
      let q = vec2f(p) + dir * s;
      if (any(q < S.rect.xy) || any(q > S.rect.xy + S.rect.zw - 1.0)) { break; }
      let e = Hb(q) - (h0 + cell * 0.35 + s * cell * rise);
      vis = min(vis, saturate(0.5 - e / (s * cell * 0.025 + cell * 0.6)));
      if (vis <= 0.0) { break; }
      s = s * 1.1 + 0.6;
    }
  }
  let uv = (vec2f(p) + 0.5) / G.xy;
  let ao = textureSampleLevel(aux, smp, uv, 0.0).r;
  textureStore(dst, p, vec4f(n.xy * 0.5 + 0.5, ao, nl * vis));
}`;

const DRAW = (k) => /* wgsl */ `
struct Site { U: vec4f, V: vec4f, W: vec4f, rect: vec4f, look: vec4f };
@group(1) @binding(0) var<storage, read> ocS: array<Site>;
@group(1) @binding(1) var ocA: texture_2d<f32>;
@group(1) @binding(2) var ocB: texture_2d<f32>;
@group(1) @binding(3) var ocC: texture_2d<f32>;
@group(1) @binding(4) var ocSmp: sampler;
struct VO { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) uv: vec2f, @location(2) @interpolate(flat) id: u32 };
@vertex fn vs(@location(0) p: vec3f, @location(1) id: f32, @location(2) uv: vec2f) -> VO {
  var o: VO; o.clip = toClip(p); o.w = p; o.uv = uv; o.id = u32(id); return o; }
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return toClip(p); }
@fragment fn fs(i: VO) -> SurfaceOut {
  let S = ocS[i.id];
  let dx = dpdx(i.uv) * S.look.y; let dy = dpdy(i.uv) * S.look.y;
  let gx = dpdx(i.w); let gy = dpdy(i.w);
  let uv = clamp(i.uv, S.rect.xy, S.rect.zw);
  let a = textureSampleGrad(ocA, ocSmp, uv, dx, dy).rgb;
  let b = textureSampleGrad(ocB, ocSmp, uv, dx, dy);
  let c = textureSampleGrad(ocC, ocSmp, uv, dx, dy).rgb;
  let nxy = b.xy * 2.0 - 1.0;
  let nl_ = vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.02)));
  let n = normalize(S.U.xyz * nl_.x + S.V.xyz * nl_.y + S.W.xyz * nl_.z);
  //
  let bb = textureSampleLevel(ocB, ocSmp, uv, 3.5).xy * 2.0 - 1.0;
  let n0 = normalize(S.U.xyz * bb.x + S.V.xyz * bb.y + S.W.xyz * sqrt(max(1.0 - dot(bb, bb), 0.05)));
  let veg = c.b;
  var s = makeSurface(i.w, n);
  s.geoNormal = n0;
  let cav = ${k('cavity', '1.0')};
  s.albedo = a * S.look.x * mix(${k('rockGain', '1.0')} * (mix(1.0, ${k('airRock', '1.0')}, smoothstep(0.4, 0.9, normalize(frame.mainCamPos - i.w).y) * smoothstep(25.0, 60.0, distance(frame.mainCamPos, i.w)))), ${k('groundGain', '1.0')}, veg) * ${k('tint', 'vec3f(1.0)')};
  s.roughness = clamp((0.5 + c.g * 0.5) * ${k('rough', '1.0')}, 0.05, 1.0);
  s.ao = saturate(1.0 - (1.0 - b.z) * cav);
  //
  let ndl = dot(n, frame.sunDir);
  let e = b.w;
  var vis = saturate(e / max(ndl, 0.02));
  if (ndl < 0.08 && e > 0.0) { //
    let want = min(e, 0.08); s.normal = normalize(n + frame.sunDir * max(want - ndl, 0.0)); vis = saturate(e / max(dot(s.normal, frame.sunDir), 0.02)); }
  //
  let ease = S.look.w;
  s.sunOcclusion = mix(1.0, mix(vis, 1.0, ease * 0.6), saturate(cav));
  s.specular = mix(0.025, 0.02, veg);
  s.wrap = max(veg * 0.25, ease);
  s.shadowOffset = S.look.z + pixelSize(i.w) * 3.0;
  return shade(s);
}`;

export async function add(ctx, T, L, opts = {}) {
  if (!known(L) || !ctx.addDraw || opts.outcrop === false) return null;
  const t0 = performance.now(),
    o = opts.outcrop || {};
  let [buf, tA, tC] = await Promise.all([
    ctx.load('data/outcrop.bin').then(vkc),
    ctx.loadTexture('data/outcrop-alb.jpg'),
    ctx.loadTexture('data/outcrop-aux.jpg', { srgb: false }),
  ]);
  const jl = new DataView(buf).getUint32(4, true),
    M = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))),
    B0 = 8 + jl;
  const dev = ctx.device,
    HW = M.aw / M.hs,
    HH = M.ah / M.hs,
    NH = HW * HH;
  const hb = new Uint8Array(buf, B0 + M.hgt, NH * 2),
    hg = new Uint16Array(NH + (NH & 1));
  for (let j = 0; j < HH; j++)
    for (let i = 0; i < HW; i++) {
      const k = j * HW + i,
        a = i ? hg[k - 1] : 0,
        b = j ? hg[k - HW] : a,
        c = i && j ? hg[k - HW - 1] : b;
      let p = a + b - c;
      p = p < 0 ? 0 : p > 65535 ? 65535 : p;
      const z = hb[k] | (hb[NH + k] << 8);
      hg[k] = (p + ((z >>> 1) ^ -(z & 1))) & 0xffff;
    }
  const G = sites(L);
  let nv = 0,
    ni = 0;
  for (const s of M.sites) {
    nv += s.nv;
    ni += s.ni;
  }
  const VB = new Float32Array(nv * 6),
    IB = new Uint32Array(ni);
  const SD = new Float32Array(M.sites.length * 20),
    SB = new Float32Array(M.sites.length * 12);
  const draws = [];
  let v0 = 0,
    i0 = 0;
  M.sites.forEach((s, si) => {
    const g = G.find((q) => q.name === s.name) || G[si];
    const O = [g.ox, g.oy, g.oz],
      A = s.A,
      D = s.D,
      ct = Math.cos(s.tilt),
      st = Math.sin(s.tilt);
    const toW = (x, y, z) => [A[0] * x + D[0] * z, y, A[2] * x + D[2] * z];
    const U = toW(1, 0, 0),
      V = toW(0, st, ct),
      W = toW(0, ct, -st);
    s.U = U;
    s.V = V;
    s.W = W;
    const vi = new Uint16Array(buf, B0 + s.vi, s.nv * 4),
      vg = new Int16Array(buf, B0 + s.vg, s.nv * 2);
    for (let i = 0; i < s.nv; i++) {
      const u = s.u0 + (vi[i * 4] + 0.5) * s.cell,
        v = s.v0 + (vi[i * 4 + 1] - 1024 + 0.5) * s.cell,
        h = s.vlo + vi[i * 4 + 2] * s.vs;
      const ly = v * st + h * ct,
        ld = v * ct - h * st;
      const x = O[0] + A[0] * u + D[0] * ld,
        z = O[2] + A[2] * u + D[2] * ld;
      let y = O[1] + ly;
      const seat = (vg[i * 2 + 1] & 255) / 255;
      if (seat > 0) {
        const exp = O[1] + s.glo + vi[i * 4 + 3] * s.gs,
          act = T.heightAt(x, z);
        y += seat * clamp(act - exp, -1.5, 1.5);
        if (seat > 0.97) y = Math.min(y, act - 0.03);
      }
      const q = (v0 + i) * 6;
      VB[q] = x;
      VB[q + 1] = y;
      VB[q + 2] = z;
      VB[q + 3] = si;
      VB[q + 4] = (s.ax + vi[i * 4] + 0.5) / M.aw;
      VB[q + 5] = (s.ay + vg[i * 2] + 0.5) / M.ah;
    }
    const id = new Int32Array(buf, B0 + s.idx, s.ni);
    let prev = 0;
    for (let i = 0; i < s.ni; i++) {
      prev += id[i];
      IB[i0 + i] = prev + v0;
    }
    const c = toW((s.bb[0] + s.bb[3]) / 2, (s.bb[1] + s.bb[4]) / 2, (s.bb[2] + s.bb[5]) / 2);
    draws.push({
      c: [O[0] + c[0], O[1] + c[1], O[2] + c[2]],
      r: Math.hypot(s.bb[3] - s.bb[0], s.bb[4] - s.bb[1], s.bb[5] - s.bb[2]) / 2,
      i0,
      ni: s.ni,
    });
    const e = 1.5;
    SD.set(
      [
        ...U,
        0,
        ...V,
        0,
        ...W,
        0,
        (s.ax + e) / M.aw,
        (s.ay + e) / M.ah,
        (s.ax + s.w - e) / M.aw,
        (s.ay + s.h - e) / M.ah,
        s.gain * (o.gain ?? 1),
        o.bias ?? s.bias ?? 0.7,
        0.08 + s.cell * 6,
        o.comp ?? s.comp ?? 0,
      ],
      si * 20,
    );
    SB.set([s.ax / M.hs, s.ay / M.hs, s.w / M.hs, s.h / M.hs, 0, 0, 1, 0, s.lo, s.qs, s.cell * M.hs, s.reach], si * 12);
    v0 += s.nv;
    i0 += s.ni;
  });
  buf = null;
  const hbuf = ctx.buffer(hg, 'storage'),
    sbuf = ctx.buffer(SB, 'storage');
  const tB = ctx.texture({
    width: HW,
    height: HH,
    format: 'rgba8unorm',
    mips: true,
    storage: true,
    label: 'outcrop-light',
  });
  const smp = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
  });
  const lin = ctx.samplers.linear;
  const ubs = M.sites.map((s, i) => ctx.buffer(new Float32Array([HW, HH, i, M.hs]), 'uniform'));
  const view0 = tB.createView({ baseMipLevel: 0, mipLevelCount: 1 });
  let bgl = null;
  const groups = ubs.map((ub) => {
    const g = ctx.bindGroup([hbuf, sbuf, { uniform: ub }, tC, lin, { storageTexture: tB, view: view0 }], {
      visibility: GPUShaderStage.COMPUTE,
      layout: bgl,
    });
    bgl = g.layout;
    return g.group;
  });
  const pipe = await ctx.compute({ label: 'outcrop-bake', code: BAKE, layouts: [bgl], shared: false });
  const bake = (dir) => {
    M.sites.forEach((s, i) => {
      const d = (a) => a[0] * dir[0] + a[1] * dir[1] + a[2] * dir[2];
      SB.set([d(s.U), d(s.V), d(s.W), 0], i * 12 + 4);
    });
    dev.queue.writeBuffer(sbuf, 0, SB);
    ctx.submit((enc) => {
      const cp = enc.beginComputePass();
      cp.setPipeline(pipe);
      M.sites.forEach((s, i) => {
        cp.setBindGroup(0, groups[i]);
        cp.dispatchWorkgroups(Math.ceil(s.w / M.hs / 8), Math.ceil(s.h / M.hs / 8));
      });
      cp.end();
      ctx.genMips(tB, enc);
    });
  };
  bake(ctx.sun.dir);
  const P = ctx.params || {},
    k = (n, d) => (P[n] !== undefined ? `param_${n}()` : d);
  const vb = ctx.buffer(VB, 'vertex'),
    ib = ctx.buffer(IB, 'index'),
    db = ctx.buffer(SD, 'storage');
  const bg = ctx.bindGroup([db, tA, tB, tC, smp], { visibility: GPUShaderStage.FRAGMENT });
  const vis = (v, d) => {
    const pl = v.planes;
    if (!pl) return true;
    for (let i = 0; i < pl.length; i++) {
      const p = pl[i];
      if (p[0] * d.c[0] + p[1] * d.c[1] + p[2] * d.c[2] + p[3] < -d.r) return false;
    }
    return true;
  };
  const draw = (pass, v) => {
    let set = false;
    for (const d of draws) {
      if (!vis(v, d)) continue;
      if (!set) {
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        set = true;
      }
      pass.drawIndexed(d.ni, 1, d.i0);
    }
  };
  const h1 = ctx.addDraw({
    label: 'outcrop',
    code: DRAW(k),
    layouts: [bg.layout],
    bindGroups: [bg.group],
    buffers: [
      {
        arrayStride: 24,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32' },
          { shaderLocation: 2, offset: 16, format: 'float32x2' },
        ],
      },
    ],
    cull: 'back',
    shadow: 'static',
    maxCascade: 2,
    bake: false,
    contactClass: 'ground',
    draw,
    drawShadow: draw,
  });
  const stats = {
    sites: M.sites.length,
    tris: ni / 3,
    ms: Math.round(performance.now() - t0),
    gpuMB: Math.round((M.aw * M.ah * 4 * 1.33 + NH * 4 * 1.33 + NH * 2 + M.aw * M.ah * 1.33) / 1e6),
  };
  return {
    stats,
    setSun(sun) {
      bake(sun.dir || sun);
    },
    dispose() {
      h1.remove();
      [hbuf, sbuf, tB, tA, tC, vb, ib, db, ...ubs].forEach((b) => b && b.destroy());
    },
  };
}
