import { GROUND, CELLS } from './shore-ground.js';
import { ss, mix, outsideView } from './util.js';

const known = (L) => {
  const v = L && L.views && L.views.v3;
  return (
    !!v &&
    v.name === 'shore' &&
    Math.hypot(v.position[0] - GROUND.cam[0], v.position[2] - GROUND.cam[2]) < 2 &&
    Math.abs(v.position[1] - GROUND.cam[1]) < 0.5
  );
};

export const replaces = GROUND.replaces || [];
export const excludeBoxes = (L) => (known(L) ? GROUND.boxes : []);

let pending = null;
function fetchAll() {
  if (pending || typeof fetch === 'undefined' || typeof document === 'undefined') return pending;
  const url = (f) => new URL('./' + f, import.meta.url);
  const img = (f) =>
    fetch(url(f))
      .then((r) => {
        if (!r.ok) throw new Error('shore: missing ' + f);
        return r.blob();
      })
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  const bin = fetch(url('shore.bin'))
    .then((r) => {
      if (!r.ok) throw new Error('shore: missing shore.bin');
      return r.arrayBuffer();
    })
    .then((b) => {
      const h = new Uint8Array(b, 0, 2);
      return h[0] === 0x1f && h[1] === 0x8b
        ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
        : b;
    });
  pending = Promise.all([bin, img('shore-a.jpg'), img('shore-n.jpg'), img('shore-s.jpg')]);
  pending.catch(() => {});
  return pending;
}

export function makeGround(L) {
  if (!known(L)) return null;
  fetchAll();
  const g = GROUND,
    s = atob(CELLS),
    C = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) C[i] = s.charCodeAt(i);
  const [px, pz] = g.P,
    [fx, fz] = g.F,
    rx = -fz,
    rz = fx;
  return {
    bb: g.bb,
    apply(x, z, base, h, o) {
      const dx = x - px,
        dz = z - pz,
        fi = (dx * rx + dz * rz - g.a0) / g.c,
        fj = (dx * fx + dz * fz - g.d0) / g.c;
      if (fi < 0 || fj < 0 || fi >= g.w - 1 || fj >= g.h - 1) return h;
      const i = fi | 0,
        j = fj | 0,
        u = fi - i,
        v = fj - j,
        k = (j * g.w + i) * 6,
        r = g.w * 6;
      const w00 = (1 - u) * (1 - v),
        w10 = u * (1 - v),
        w01 = (1 - u) * v,
        w11 = u * v;
      const at = (c) => (C[k + c] * w00 + C[k + 6 + c] * w10 + C[k + r + c] * w01 + C[k + r + 6 + c] * w11) / 255;
      const lift = at(3) * 1.5,
        w = at(2),
        rock = at(4);
      let y = h + lift;
      if (w > 0) {
        const H_ = (q) => C[q] | (C[q + 1] << 8);
        y = mix(y, (H_(k) * w00 + H_(k + 6) * w10 + H_(k + r) * w01 + H_(k + r + 6) * w11) / 2000 - 8, w);
      }
      if (rock > 0) {
        const planned = at(5),
          free = rock * (1 - ss(0.02, 0.15, planned));
        if (o.rock < 0.3) o.rock = mix(o.rock, 0.3, free);
        o.moss *= 1 - free;
        o.rust *= 1 - free;
      }
      return y;
    },
  };
}

function parse(buf) {
  const dv = new DataView(buf),
    ml = dv.getUint32(4, true),
    pad = (n) => (n + 3) & ~3;
  const m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, ml)));
  let o = 8 + pad(ml);
  const take = (T, n) => {
    const a = new T(buf, o, n);
    o += pad(n * T.BYTES_PER_ELEMENT);
    return a;
  };
  const M = m.mw * m.mh;
  m.D0 = take(Float32Array, m.mw);
  m.rows = take(Uint16Array, m.mh);
  const hb = take(Uint8Array, M * 2);
  m.w = take(Uint8Array, M);
  const q = new Int16Array(M),
    mw = m.mw;
  for (let j = 0; j < m.mh; j++)
    for (let i = 0; i < mw; i++) {
      const k = j * mw + i,
        v = hb[k] | (hb[M + k] << 8),
        dl = v & 1 ? -((v + 1) >> 1) : v >> 1;
      q[k] = dl + (i && j ? q[k - 1] + q[k - mw] - q[k - mw - 1] : i ? q[k - 1] : j ? q[k - mw] : 0);
    }
  m.h = Float32Array.from(q, (v) => v / 1000);
  return m;
}

function texture(ctx, img, srgb) {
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
  return t;
}

const ROCK = /* wgsl */ `
@group(1) @binding(0) var shrA: texture_2d<f32>;
@group(1) @binding(1) var shrN: texture_2d<f32>;
@group(1) @binding(2) var shrS: texture_2d<f32>;
@group(1) @binding(3) var shrSmp: sampler;
@group(1) @binding(4) var<uniform> shrU: array<vec4f, 2>;
struct ShrV { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f };
@vertex fn shrVs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f) -> ShrV {
  var o: ShrV; o.clip = toClip(p); o.w = p; o.n = n; o.uv = uv; return o;
}
@fragment fn fsShadow(i: ShrV) { if (textureSampleLevel(shrS, shrSmp, i.uv, 2.0).z < 0.6) { discard; } }
@fragment fn shrFs(i: ShrV) -> SurfaceOut {
  let A = textureSample(shrA, shrSmp, i.uv).rgb * 0.5;
  let Nm = textureSample(shrN, shrSmp, i.uv);
  let S = textureSample(shrS, shrSmp, i.uv);
  let alpha = smoothstep(0.08, 0.92, S.z);
  alphaClip(alpha, i.w);
  var g0 = normalize(i.n);
  let nxz = Nm.xy * 2.0 - 1.0;
  var n = normalize(vec3f(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.03)), nxz.y));
  n = normalize(mix(g0, n, clamp(param_bump(), 0.0, 1.5)));
  if (alpha < 1.0) {
    let tn = terrainNormal(i.w.xz); n = normalize(mix(tn, n, 0.4 + 0.6 * alpha)); g0 = normalize(mix(tn, g0, alpha));
  }
  let cav = param_cavity();
  var alb = A * shrU[1].rgb * param_rockGain() * param_tint() * (mix(1.0, param_airRock(), smoothstep(0.4, 0.9, normalize(frame.mainCamPos - i.w).y) * smoothstep(25.0, 60.0, distance(frame.mainCamPos, i.w))));
  let cn = groundCanopy(i.w.xz); alb = mix(alb, cn.rgb, cn.a * 0.3);
  let ao = saturate(1.0 - (1.0 - Nm.z) * cav);
  let sh0 = mix(S.x, S.y, shrU[0].x);
  let sh = mix(0.93, saturate(1.0 - (1.0 - sh0) * cav), shrU[0].y);
  let wet = 1.0 - smoothstep(0.0, 0.3, i.w.y);
  var s = makeSurface(i.w, n);
  s.geoNormal = g0; s.albedo = alb; s.roughness = clamp(mix(0.85, 0.55, wet) * param_rough(), 0.05, 1.0); s.ao = ao;
  s.sunOcclusion = sh; s.alpha = alpha;
  s.shadowOffset = 0.08 + pixelSize(i.w) * 4.0;
  s.specular = mix(0.022, 0.035, wet);
  return shade(s);
}`;

export async function add(ctx, T, L, opts = {}) {
  if (!known(L) || opts.shore === false) return null;
  const t0 = performance.now(),
    O = opts.shore || {};
  let data;
  try {
    data = await fetchAll();
  } catch (e) {
    ctx.warn?.(String(e));
    return null;
  } finally {
    pending = null;
  }
  const m = parse(data[0]);
  const [px, pz] = m.P,
    [fx, fz] = m.F,
    rx = -fz,
    rz = fx;
  const { mw, mh, K } = m,
    M = mw * mh;
  const ST = 8,
    V = new Float32Array(M * ST),
    Y = new Float32Array(M);
  for (let j = 0; j < mh; j++)
    for (let i = 0; i < mw; i++) {
      const k = j * mw + i,
        ci = Math.min(m.W - 1, i * m.cs),
        a = m.a0 + ci * m.ca,
        f = m.D0[i] + m.rows[j] * m.cd;
      let h = m.h[k];
      const w = m.w[k] / 255;
      let d = f - K * h;
      let x = px + rx * a + fx * d,
        z = pz + rz * a + fz * d;
      if (w < 1 && m.w[k]) {
        const g = T.heightAt(x, z);
        h = Math.max(mix(g + 0.03, h, ss(0, 0.8, w)), g + 0.02);
        d = f - K * h;
        x = px + rx * a + fx * d;
        z = pz + rz * a + fz * d;
      }
      Y[k] = h;
      const o = k * ST;
      V[o] = x;
      V[o + 1] = h;
      V[o + 2] = z;
      V[o + 6] = (ci + 0.5) / m.W;
      V[o + 7] = (m.rows[j] + 0.5) / m.H;
    }
  for (let j = 0; j < mh; j++)
    for (let i = 0; i < mw; i++) {
      const a = (j * mw + Math.max(0, i - 1)) * ST,
        b = (j * mw + Math.min(mw - 1, i + 1)) * ST,
        c = (Math.max(0, j - 1) * mw + i) * ST,
        d = (Math.min(mh - 1, j + 1) * mw + i) * ST;
      const ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        vx = V[d] - V[c],
        vy = V[d + 1] - V[c + 1],
        vz = V[d + 2] - V[c + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = Math.hypot(nx, ny, nz) || 1;
      const o = (j * mw + i) * ST;
      V[o + 3] = nx / l;
      V[o + 4] = ny / l;
      V[o + 5] = nz / l;
    }
  const I = new Uint32Array((mw - 1) * (mh - 1) * 6);
  let n = 0;
  for (let j = 0; j < mh - 1; j++)
    for (let i = 0; i < mw - 1; i++) {
      const p = j * mw + i,
        q = p + 1,
        r = p + mw,
        s = r + 1;
      if (Y[p] < -0.7 && Y[q] < -0.7 && Y[r] < -0.7 && Y[s] < -0.7) continue;
      if (!(m.w[p] && m.w[q] && m.w[r] && m.w[s])) continue;
      if (Math.abs(Y[p] - Y[s]) < Math.abs(Y[q] - Y[r])) {
        I[n++] = p;
        I[n++] = q;
        I[n++] = s;
        I[n++] = p;
        I[n++] = s;
        I[n++] = r;
      } else {
        I[n++] = p;
        I[n++] = q;
        I[n++] = r;
        I[n++] = q;
        I[n++] = s;
        I[n++] = r;
      }
    }
  const tex = [texture(ctx, data[1], true), texture(ctx, data[2], false), texture(ctx, data[3], false)];
  const smp = ctx.device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
  });
  const U = new Float32Array(8);
  const gain = O.gain ?? 1;
  U.set([gain, gain, gain, 1], 4);
  const ub = ctx.buffer(U, 'uniform');
  const sunSel = (dir) => {
    const d = dir.dir || dir;
    const sc = m.suns.map((s) => s[0] * d[0] + s[1] * d[1] + s[2] * d[2]);
    const b = sc[1] > sc[0] ? 1 : 0;
    return [b, ss(0.93, 0.99, sc[b])];
  };
  const setSun = (s) => {
    const [b, w] = sunSel(s);
    U[0] = b;
    U[1] = w;
    ctx.device.queue.writeBuffer(ub, 0, U);
  };
  {
    const [b, w] = sunSel(ctx.sun.dir);
    U[0] = b;
    U[1] = w;
    ctx.device.queue.writeBuffer(ub, 0, U);
  }
  const bg = ctx.bindGroup([tex[0], tex[1], tex[2], smp, { uniform: ub }]);
  const out = outsideView(V, ST),
    vb = ctx.buffer(V, 'vertex'),
    ib = ctx.buffer(I.subarray(0, n), 'index');
  const buffers = [
    {
      arrayStride: ST * 4,
      attributes: [
        [0, 0, 'float32x3'],
        [1, 12, 'float32x3'],
        [2, 24, 'float32x2'],
      ].map(([shaderLocation, offset, format]) => ({ shaderLocation, offset, format })),
    },
  ];
  const draw = ctx.addDraw({
    label: 'shore-rock',
    code: ROCK,
    vs: 'shrVs',
    fs: 'shrFs',
    layouts: [bg.layout],
    bindGroups: [bg.group],
    buffers,
    cull: 'back',
    bake: false,
    order: 11,
    contactClass: 'ground',
    shadow: 'static',
    alpha: 'coverage',
    draw(pass, v = null) {
      if (out(v)) return;
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(n);
    },
  });
  return {
    setSun,
    stats: { tris: n / 3, ms: Math.round(performance.now() - t0) },
    dispose() {
      draw.remove();
      [...tex, ub, vb, ib].forEach((t) => t.destroy());
    },
  };
}
