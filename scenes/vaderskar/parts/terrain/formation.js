import { ss, mix, sat, clamp, outsideView } from './util.js';

let pending = null,
  G = null;
const known = (L) =>
  !!(
    globalThis.__vkStage &&
    L &&
    (L.buildings || []).some((b) => b.id === 'boathouse-red' && Math.abs(b.x + 31.52) < 0.5)
  );

function decode(U, o, w, h) {
  const M = w * h,
    q = new Int16Array(M),
    out = new Float32Array(M);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        v = U[o + k] | (U[o + M + k] << 8),
        dl = v & 1 ? -((v + 1) >> 1) : v >> 1;
      q[k] = dl + (i && j ? q[k - 1] + q[k - w] - q[k - w - 1] : i ? q[k - 1] : j ? q[k - w] : 0);
      out[k] = q[k] / 2000;
    }
  return out;
}
function parse(buf) {
  const ml = new Uint32Array(buf, 0, 1)[0],
    m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, ml))),
    U = new Uint8Array(buf);
  let o = 4 + ml;
  const M = m.mw * m.mh,
    N = m.gw * m.gh;
  m.h = decode(U, o, m.mw, m.mh);
  o += M * 2;
  m.c = U.subarray(o, o + M);
  o += M;
  m.g = decode(U, o, m.gw, m.gh);
  o += N * 2;
  m.gm = U.subarray(o, o + N * 4);
  return m;
}

export async function preload(L, opts = {}) {
  G = null;
  if (!known(L) || opts.formation === false || typeof fetch === 'undefined') return;
  const url = (f) => new URL('./data/' + f, import.meta.url);
  const get = (f) =>
    fetch(url(f)).then((r) => {
      if (!r.ok) throw new Error('formation: missing ' + f);
      return r;
    });
  const img = (f) =>
    get(f)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  const bin = get('form.bin')
    .then((r) => r.arrayBuffer())
    .then((b) => {
      const h = new Uint8Array(b, 0, 4);
      return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    });
  pending = Promise.all(['a', 'n', 's', 'side'].map((k) => img(`form-${k}.webp`)));
  pending.catch(() => {});
  try {
    G = parse(await bin);
  } catch (e) {
    console.warn(String(e));
    G = null;
  }
}
export const replaces = [];

const S5 = [0, 0, 0, 0, 0];
function ground(x, z) {
  const m = G,
    fi = (x - m.gx) / m.gc,
    fj = (z - m.gz) / m.gc;
  if (fi < 0 || fj < 0 || fi >= m.gw - 1 || fj >= m.gh - 1) {
    S5[0] = 0;
    return S5;
  }
  const i = fi | 0,
    j = fj | 0,
    u = fi - i,
    v = fj - j,
    k = j * m.gw + i,
    w = m.gw,
    C = m.gm;
  const a = (1 - u) * (1 - v),
    b = u * (1 - v),
    c = (1 - u) * v,
    d = u * v;
  const ch = (n) =>
    (C[k * 4 + n] * a + C[k * 4 + 4 + n] * b + C[(k + w) * 4 + n] * c + C[(k + w) * 4 + 4 + n] * d) / 255;
  S5[0] = ch(0);
  if (S5[0] <= 0) return S5;
  S5[1] = m.g[k] * a + m.g[k + 1] * b + m.g[k + w] * c + m.g[k + w + 1] * d;
  S5[2] = ch(1);
  S5[3] = ch(2);
  S5[4] = ch(3);
  return S5;
}

export function makeGround(L) {
  if (!G) return null;
  return {
    bb: [G.gx, G.gz, G.gx + G.gw * G.gc, G.gz + G.gh * G.gc],
    apply(x, z, base, h, o) {
      const s = ground(x, z),
        w = s[0];
      if (w <= 0) return h;
      const t = ss(0.2, 0.8, w);
      const veg = Math.max(s[2], s[3] * 0.9);
      o.rock = mix(o.rock, mix(0.4, -0.3, ss(0.25, 0.6, veg)), t);
      o.moss = mix(o.moss, s[4], t);
      o.rust *= 1 - t;
      o.soil = mix(o.soil, 0.2 * veg, t);
      o.path *= 1 - t;
      o.dry = mix(o.dry, 0.6, t);
      o.joint = mix(o.joint, 0.3, t);
      return mix(h, s[1], ss(0, 0.6, w));
    },
  };
}

function around(x, z, e, ch) {
  let m = 0,
    c = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const v = ground(x + i * e, z + j * e)[ch];
      m = Math.max(m, v);
      c += v;
    }
  return [m, c / 9];
}
export function cover(x, z, cell, d, o) {
  if (!G) return;
  const s = ground(x, z),
    w = s[0],
    h = s[1];
  if (w < 0.5 || h < 0.15) return;
  const e = cell * 0.4,
    [sm, sa] = around(x, z, e, 3),
    tf = around(x, z, e, 2)[1];
  const seam = h > 0.5 ? sat(Math.max(sa * 2.2, sm * 0.7)) : 0,
    g = sat(Math.max(tf * 1.1, seam));
  d[o] = (1 - g) * 255;
  d[o + 1] = g * 255;
  d[o + 2] = 0.6 * 255;
  d[o + 3] = 0;
  d[o + 5] = 0;
  d[o + 6] = d[o + 6] * (1 - 0.9 * g);
}
export function sample(x, z, q) {
  if (!G) return q;
  const s = ground(x, z);
  if (s[0] < 0.5) return q;
  const h = s[1];
  const [sm, sa] = around(x, z, 0.15, 3),
    j = h > 0.35 ? sat(sm * 0.6 + sa * 1.2) : 0;
  q.joint = j * 1.6;
  q.soil = j * 2.4;
  q.brk = j;
  return q;
}
export function excludeBoxes(L) {
  if (!G) return [];
  const out = [],
    st = 16;
  for (let j = 0; j < G.gh; j += st)
    for (let i = 0; i < G.gw; i += st)
      if (G.gm[((j + 8) * G.gw + i + 8) * 4] > 60)
        out.push([G.gx + i * G.gc, G.gz + j * G.gc, G.gx + (i + st) * G.gc, G.gz + (j + st) * G.gc]);
  return out;
}

export function sinkCode() {
  if (!G) return '';
  const m = G,
    [px, pz] = m.P,
    [fx, fz] = m.F,
    d1 = (m.a0 + m.a1 * m.d0) * Math.exp(m.H / m.kc),
    D1 = (d1 - m.a0) / m.a1,
    f = (v) => v.toFixed(5);
  return `fn formSink(p: vec2f, q: f32) -> f32 {
  let r = p - vec2f(${f(px)}, ${f(pz)}); let F = vec2f(${f(fx)}, ${f(fz)});
  let d = dot(r, F); let a = dot(r, vec2f(-F.y, F.x));
  let e = min(min(${f(m.a0)} + ${f(m.a1)} * d - abs(a) - 1.6, ${f(D1 - 6.2)} - d), d - ${f(m.d0 + 0.2)});
  return smoothstep(0.0, 0.6 + q, e) * (0.35 + q);
}`;
}

export function detailGrid(heightAt) {
  if (!G) return null;
  const n = 1024,
    size = 48,
    x0 = -58,
    z0 = -90,
    H = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) H[j * n + i] = heightAt(x0 + ((i + 0.5) / n) * size, z0 + ((j + 0.5) / n) * size);
  return { bounds: { minX: x0, minZ: z0, maxX: x0 + size, maxZ: z0 + size }, width: n, height: n, heights: H };
}
export function exact(x, z, h) {
  if (!G) return h;
  const s = ground(x, z);
  return s[0] > 0 ? mix(h, s[1], ss(0.6, 1, s[0])) : h;
}

async function texture(ctx, img, srgb) {
  const mips = Math.floor(Math.log2(Math.max(img.width, img.height))) + 1;
  const t = ctx.device.createTexture({
    size: [img.width, img.height],
    format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  ctx.device.queue.copyExternalImageToTexture({ source: img }, { texture: t }, [img.width, img.height]);
  ctx.genMips(t);
  img.close?.();
  return ctx.device.vkBC7 ? await ctx.device.vkBC7(t, 1) : t;
}

const CODE = /* wgsl */ `
@group(1) @binding(0) var fmA: texture_2d<f32>;
@group(1) @binding(1) var fmN: texture_2d<f32>;
@group(1) @binding(2) var fmS: texture_2d<f32>;
@group(1) @binding(3) var fmSmp: sampler;
@group(1) @binding(4) var<uniform> fmU: array<vec4f, 3>;
@group(1) @binding(5) var fmG: texture_2d<f32>;
@group(1) @binding(6) var fmR: sampler;
struct FmV { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec3f };
@vertex fn fmVs(@location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f) -> FmV {
  var o: FmV; o.clip = toClip(p); o.w = p; o.n = n.xyz; o.uv = vec3f(uv, n.w); return o;
}
@vertex fn fmVsS(@location(0) p: vec3f) -> @builtin(position) vec4f { return toClip(p - vec3f(0.0, 0.04, 0.0)); }
@fragment fn fmFs(i: FmV) -> SurfaceOut {
  let uv = i.uv.xy;
  let g0 = normalize(i.n);
  let nb = (1.0 - smoothstep(5.0, 9.0, distance(i.w.xz, vec2f(-31.5, -66.8)))) * fmU[2].w;
  let steep = 1.0 - smoothstep(mix(0.55, 0.5, nb), mix(0.86, 0.8, nb), g0.y);
  let gx = dpdx(uv); let gy = dpdy(uv);
  let bl = 1.0 + steep * mix(10.0, 4.0, nb);
  var A = textureSampleGrad(fmA, fmSmp, uv, gx * bl, gy * bl).rgb * 0.5;
  let N = textureSampleGrad(fmN, fmSmp, uv, gx * bl, gy * bl).rgb;
  let S = textureSampleGrad(fmS, fmSmp, uv, gx * bl, gy * bl).rgb;
  let nxz = N.xy * 2.0 - 1.0;
  var n = normalize(vec3f(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.02)), nxz.y));
  let wx = dpdx(i.w) / 2.6; let wy = dpdy(i.w) / 2.6;
  if (steep > 0.01) {
    let tw = smoothstep(0.3, 0.7, abs(g0.x) / (abs(g0.x) + abs(g0.z) + 1e-4));
    let q1 = textureSampleGrad(fmG, fmR, i.w.xy / 2.6, wx.xy, wy.xy).rgb;
    let q2 = textureSampleGrad(fmG, fmR, i.w.zy / 2.6 + 0.37, wx.zy, wy.zy).rgb;
    let q = mix(q1, q2, tw);
    let rockw = steep * (1.0 - S.z);
    A *= mix(1.0, clamp(q.r * 2.0, mix(0.4, 0.65, nb), mix(1.7, 1.4, nb)), rockw * mix(0.9, 0.6, nb));
    let sl = (q.gb - 0.5) * 2.0;
    let bumpv = -mix(vec3f(sl.x, sl.y, 0.0), vec3f(0.0, sl.y, sl.x), tw) * 0.8;
    n = normalize(mix(n, normalize(g0 + bumpv), steep));
  }
  {
    let l = max(dot(A, vec3f(0.2126, 0.7152, 0.0722)), 0.004);
    let l2 = 0.18 * pow(l / 0.18, fmU[1].y);
    var c = mix(vec3f(l), A, fmU[2].y) * (l2 / l) * vec3f(1.0 + fmU[1].z, 1.0, 1.0 - fmU[1].z);
    let side = smoothstep(0.52, 0.62, uv.x) * (1.0 - smoothstep(0.6, 0.8, uv.y));
    c *= fmU[0].x * mix(1.0, fmU[1].w, side) * mix(vec3f(1.0), vec3f(1.0 - fmU[2].z, 1.0, 1.0 + fmU[2].z), side);
    A = mix(c, A * fmU[2].x, S.z);
  }
  n = normalize(mix(g0, n, clamp(param_bump() * fmU[0].y, 0.0, 1.5)));
  let V = viewDir(i.w); let nv = dot(n, V); if (nv < 0.05) { n = normalize(n + V * (0.05 - nv)); }
  let cav = param_cavity() * fmU[0].z;
  var s = makeSurface(i.w, n);
  s.geoNormal = g0;
  s.albedo = min(A * param_rockGain(), vec3f(0.9));
  s.roughness = clamp(S.x * param_rough(), 0.08, 1.0);
  s.ao = saturate(1.0 - (1.0 - N.z) * cav);
  s.sunOcclusion = mix(1.0, saturate(1.0 - (1.0 - S.y) * min(cav, 1.0)), fmU[0].w);
  s.specular = mix(0.04, 0.025, smoothstep(0.4, 0.85, S.x)) * (1.0 - S.z * 0.5);
  s.wrap = S.z * 0.25;
  s.shadowOffset = fmU[1].x + pixelSize(i.w) * 4.0;
  return shade(s);
}`;

export async function add(ctx, T, L, opts = {}) {
  if (!G || !pending) return null;
  const t0 = performance.now(),
    O = opts.formation || {},
    m = G;
  let imgs;
  try {
    imgs = await pending;
  } catch (e) {
    ctx.warn?.(String(e));
    return null;
  } finally {
    pending = null;
  }
  const { mw, mh } = m,
    M = mw * mh,
    st = m.W / mw,
    [px, pz] = m.P,
    [fx, fz] = m.F,
    rx = -fz,
    rz = fx;
  let ab = new ArrayBuffer(M * 24),
    V = new Float32Array(ab),
    I8 = new Int8Array(ab),
    P = new Float32Array(M * 3);
  const hw0 = m.a0 + m.a1 * m.d0;
  for (let j = 0; j < mh; j++) {
    const fj = (j + 0.5) * st,
      hw = hw0 * Math.exp(fj / m.kc),
      d = (hw - m.a0) / m.a1;
    for (let i = 0; i < mw; i++) {
      const k = j * mw + i,
        fi = (i + 0.5) * st,
        a = ((fi / m.W) * 2 - 1) * hw,
        x = px + rx * a + fx * d,
        z = pz + rz * a + fz * d;
      let h = m.h[k];
      const c = m.c[k] / 255;
      if (c < 1) {
        const g = T.rawHeightAt ? T.rawHeightAt(x, z) : T.heightAt(x, z);
        h = mix(g - 0.06, h, ss(0.15, 0.9, c));
      }
      P[k * 3] = x;
      P[k * 3 + 1] = h;
      P[k * 3 + 2] = z;
      V[k * 6] = x;
      V[k * 6 + 1] = h;
      V[k * 6 + 2] = z;
      V[k * 6 + 4] = fi / m.W;
      V[k * 6 + 5] = fj / m.H;
    }
  }
  for (let j = 0; j < mh; j++)
    for (let i = 0; i < mw; i++) {
      const a = (j * mw + Math.max(0, i - 1)) * 3,
        b = (j * mw + Math.min(mw - 1, i + 1)) * 3,
        c = (Math.max(0, j - 1) * mw + i) * 3,
        d = (Math.min(mh - 1, j + 1) * mw + i) * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[d] - P[c],
        vy = P[d + 1] - P[c + 1],
        vz = P[d + 2] - P[c + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = 127 / (Math.hypot(nx, ny, nz) || 1),
        k = j * mw + i,
        o = k * 24 + 12;
      I8[o] = nx * l;
      I8[o + 1] = ny * l;
      I8[o + 2] = nz * l;
      I8[o + 3] = m.c[k] >> 1;
    }
  const build = (s, cmin) => {
    const I = new Uint32Array(Math.ceil(mw / s) * Math.ceil(mh / s) * 6);
    let n = 0;
    for (let j = 0; j + s < mh; j += s)
      for (let i = 0; i + s < mw; i += s) {
        const p = j * mw + i,
          q = p + s,
          r = p + mw * s,
          t = r + s;
        if (m.c[p] < cmin && m.c[q] < cmin && m.c[r] < cmin && m.c[t] < cmin) continue;
        const yp = P[p * 3 + 1],
          yq = P[q * 3 + 1],
          yr = P[r * 3 + 1],
          yt = P[t * 3 + 1];
        if (yp < -0.75 && yq < -0.75 && yr < -0.75 && yt < -0.75) continue;
        if (Math.abs(yp - yt) < Math.abs(yq - yr)) {
          I[n++] = p;
          I[n++] = q;
          I[n++] = t;
          I[n++] = p;
          I[n++] = t;
          I[n++] = r;
        } else {
          I[n++] = p;
          I[n++] = q;
          I[n++] = r;
          I[n++] = q;
          I[n++] = t;
          I[n++] = r;
        }
      }
    return I.subarray(0, n);
  };
  let I0 = build(1, 30),
    I1 = build(3, 128);
  const n0 = I0.length,
    n1 = I1.length;
  const tex = await Promise.all([
    texture(ctx, imgs[0], true),
    texture(ctx, imgs[1], false),
    texture(ctx, imgs[2], false),
    texture(ctx, imgs[3], false),
  ]);
  const rep = ctx.device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const smp = ctx.device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
  });
  const U = new Float32Array([
    O.gain ?? 1.0,
    O.bump ?? 1,
    O.cav ?? 1,
    1,
    O.offset ?? 0.12,
    O.con ?? 0.95,
    O.warm ?? 0,
    O.ledge ?? 0.78,
    O.veg ?? 1,
    O.sat ?? 0.8,
    O.ledgeCool ?? 0.04,
    O.house ?? 1,
  ]);
  const ub = ctx.buffer(U, 'uniform');
  const sunW = (s) => {
    const d = s.dir || s;
    return ss(0.97, 0.995, d[0] * -0.82364 + d[1] * 0.5 + d[2] * 0.26762);
  };
  const setSun = (s) => {
    U[3] = sunW(s);
    ctx.device.queue.writeBuffer(ub, 0, U);
  };
  setSun(ctx.sun.dir);
  const bg = ctx.bindGroup([tex[0], tex[1], tex[2], smp, { uniform: ub }, tex[3], rep]);
  const vb = ctx.buffer(new Uint8Array(ab), 'vertex'),
    ib = ctx.buffer(I0, 'index'),
    ib1 = ctx.buffer(I1, 'index');
  const buffers = [
    {
      arrayStride: 24,
      attributes: [
        [0, 0, 'float32x3'],
        [1, 12, 'snorm8x4'],
        [2, 16, 'float32x2'],
      ].map(([shaderLocation, offset, format]) => ({ shaderLocation, offset, format })),
    },
  ];
  const out = outsideView(P, 3);
  const near = (v) => {
    const e = v.lodEye || v.camPos;
    return !e || Math.hypot(e[0] - px, e[2] - pz) < 80;
  };
  const draw = ctx.addDraw({
    label: 'shore-formation',
    code: CODE,
    vs: 'fmVs',
    fs: 'fmFs',
    vsShadow: 'fmVsS',
    layouts: [bg.layout],
    bindGroups: [bg.group],
    buffers,
    cull: 'back',
    bake: false,
    order: 9,
    contactClass: 'ground',
    shadow: 'static',
    maxCascade: 1,
    draw(pass, v) {
      if (out(v)) return;
      pass.setVertexBuffer(0, vb);
      const lo = v.kind !== 'main' || !near(v);
      pass.setIndexBuffer(lo ? ib1 : ib, 'uint32');
      pass.drawIndexed(lo ? n1 : n0);
    },
    drawShadow(pass, v) {
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib1, 'uint32');
      pass.drawIndexed(n1);
    },
  });
  ab = V = I8 = P = I0 = I1 = null;
  m.h = m.c = null;
  globalThis.__formLook = (a) => {
    U.set(a);
    ctx.device.queue.writeBuffer(ub, 0, U);
  };
  return {
    setSun,
    stats: { formation: true, tris: n0 / 3, tex: [m.W, m.H], ms: Math.round(performance.now() - t0) },
    dispose() {
      draw.remove();
      [...tex, ub, vb, ib, ib1].forEach((t) => t.destroy());
    },
  };
}
