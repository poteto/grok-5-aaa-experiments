import { loadPlants, addPlants, outsideView } from './plants.js';
export const order = 15;
export const liveSun = true;
export const params = {
  rockGain: { value: 1, min: 0.3, max: 2 },
  turfGain: { value: 1, min: 0.3, max: 2 },
  tint: [1, 1, 1],
  relief: { value: 1, min: 0, max: 3 },
  cavity: { value: 1, min: 0, max: 2 },
  shadow: { value: 1, min: 0, max: 1 },
  sharp: { value: 1.0, min: 0.3, max: 1.5 },
  tuftGain: { value: 1, min: 0.3, max: 2 },
};

async function bitmap(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
async function tex(ctx, im, srgb) {
  const w = im.width,
    h = im.height;
  const t = ctx.device.createTexture({
    size: [w, h],
    format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    mipLevelCount: Math.floor(Math.log2(Math.max(w, h))) + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  ctx.device.queue.copyExternalImageToTexture({ source: im }, { texture: t }, [w, h]);
  im.close?.();
  ctx.genMips(t);
  return ctx.device.vkBC7 ? await ctx.device.vkBC7(t, 1) : t;
}
const f5 = (v) => (+v).toFixed(5);
const rngf = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function patchCode(m) {
  return /* wgsl */ `
@group(1) @binding(0) var gA: texture_2d<f32>;
@group(1) @binding(1) var gN: texture_2d<f32>;
@group(1) @binding(2) var gL: texture_2d<f32>;
@group(1) @binding(3) var gS: sampler;
@group(1) @binding(4) var gT: texture_2d<f32>;
const GR = vec2f(${m.r.map(f5)}); const GF = vec2f(${m.f.map(f5)}); const GO = vec2f(${m.o.map(f5)});
const GX = vec2f(${f5(m.x0)}, ${f5(m.f0)}); const GS = vec2f(${f5(m.W)}, ${f5(m.D)});
struct GV { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f) -> GV { return GV(toClip(p), p, n); }
fn gUV(q: vec2f) -> vec2f { return vec2f(dot(q, GR), dot(q, GF)) / GS; }
@fragment fn fs(v: GV) -> SurfaceOut {
  let p = v.p; let uv = (vec2f(dot(p.xz - GO, GR), dot(p.xz - GO, GF)) - GX) / GS;
  let dx = gUV(dpdx(p.xz)) * param_sharp(); let dy = gUV(dpdy(p.xz)) * param_sharp();

  var a = textureSampleGrad(gA, gS, uv, dx, dy).rgb;
  let t = textureSampleGrad(gN, gS, uv, dx, dy).rgb;
  let l = textureSampleGrad(gL, gS, uv, dx, dy).rgb;
  let n0 = normalize(v.n);
  let dpx = dpdx(p); let dpy = dpdy(p);
  let steep = smoothstep(${f5(m.st0 || 0.8)}, ${f5(m.st1 || 0.55)}, n0.y) * l.z;
  if (steep > 0.0) {
    let sc = 1.0 / ${f5(m.side || 4)};
    let su = vec2f(dot(p.xz, GR) + dot(p.xz, GF) * 0.5, -p.y) * sc;
    let sx = vec2f(dot(dpx.xz, GR) + dot(dpx.xz, GF) * 0.5, -dpx.y) * sc;
    let sy = vec2f(dot(dpy.xz, GR) + dot(dpy.xz, GF) * 0.5, -dpy.y) * sc;
    let g = textureSampleGrad(gT, sAniso, su, sx, sy).rgb;
    let lo = textureSampleLevel(gA, gS, uv, 5.0).rgb;
    a = mix(a, lo * g / vec3f(0.265, 0.26, 0.255), steep);
  }
  let q = t.xy * 2.0 - 1.0;
  let w = GR * q.x + GF * q.y;
  var n = normalize(vec3f(w.x, sqrt(max(1.0 - dot(q, q), 0.04)), w.y));
  n = normalize(n0 + (n - n0) * param_relief());
  var s = makeSurface(p, n);
  s.geoNormal = n0;
  s.albedo = a * mix(param_turfGain(), param_rockGain(), l.z) * param_tint();
  s.roughness = clamp(t.z, 0.35, 1.0);
  s.ao = clamp(mix(1.0, l.x, param_cavity()), 0.0, 1.0);
  s.sunOcclusion = mix(1.0, l.y, param_shadow());
  s.specular = mix(0.02, 0.035, l.z);
  s.wrap = (1.0 - l.z) * 0.25;
  return shade(s);
}`;
}

const TUFT = /* wgsl */ `
struct TV {
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) pp: vec3f, @location(2) n: vec3f, @location(3) c: vec4f
};
fn sway(p: vec3f, k: f32, t: f32) -> vec3f {
  let g = windGust(p.xz, t);
  let ph = sin(t * 2.3 + p.x * 1.7 + p.z * 1.3) * 0.5 + sin(t * 3.7 + p.x * 3.1) * 0.25;
  let o = frame.windDir * (0.02 + 0.05 * g) * (0.7 + ph) * k * k;
  return p + vec3f(o.x, 0.0, o.y);
}
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f) -> TV {
  let a = sway(p, c.w, frame.time); return TV(toClip(a), a, sway(p, c.w, frame.prevTime), n, c);
}
@fragment fn fs(v: TV) -> SurfaceOut {
  var s = makeSurface(v.p, normalize(v.n));
  s.prevPos = v.pp;
  s.albedo = v.c.rgb * param_tuftGain();
  s.roughness = 0.6; s.specular = 0.03; s.wrap = 0.4;
  s.transmission = v.c.rgb * 0.8;
  s.ao = mix(0.45, 1.0, saturate(v.c.w * 1.3));
  return shade(s);
}`;

const STONE = /* wgsl */ `
struct SV { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f) -> SV { return SV(toClip(p), p, n, c); }
@fragment fn fs(v: SV) -> SurfaceOut {
  let n0 = normalize(v.n);
  let g = noiseTex(v.p.xz * 3.0 + v.p.y * 2.0, 0.0);
  let h = noiseTex(v.p.xy * 11.0 + v.p.z * 7.0, 0.0);
  var s = makeSurface(v.p, normalize(n0 + (vec3f(g.g, h.a, g.b) - 0.5) * 0.7));
  s.geoNormal = n0;
  s.albedo = v.c.rgb * (0.7 + 0.6 * g.g) * (0.8 + 0.4 * h.a) * param_rockGain();
  s.roughness = 0.8; s.specular = 0.03; s.ao = v.c.w;
  return shade(s);
}`;

const VB3 = [
  {
    arrayStride: 40,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
      { shaderLocation: 2, offset: 24, format: 'float32x4' },
    ],
  },
];

function buildTufts(list, W, R, scale = 1) {
  const out = [];
  for (const [x, y, f, h, r, dry] of list) {
    const [cx, cy, cz] = W(x, y, f);
    const nb = Math.round((14 + r * 200) * scale);
    const lean = R() * 6.283,
      tone = 0.8 + R() * 0.4;
    for (let b = 0; b < nb; b++) {
      const a = R() * 6.283,
        d = Math.sqrt(R()) * r;
      const bx = cx + Math.cos(a) * d,
        bz = cz + Math.sin(a) * d;
      const L = h * (dry > 1.5 ? 0.45 : 1) * (0.5 + 0.7 * R()) * (1 - (0.35 * d) / r);
      const dir = R() < 0.5 ? lean + (R() - 0.5) * 1.6 : R() * 6.283;
      const bend = (0.3 + 0.9 * R()) * L,
        wd = (0.0025 + 0.002 * R()) / Math.sqrt(scale);
      const dx = Math.cos(dir),
        dz = Math.sin(dir),
        px = -dz,
        pz = dx;
      const dr = Math.min(1, Math.max(0, dry + (R() - 0.5) * 0.5));
      const k = tone * (0.75 + 0.5 * R());
      const rust = dry > 1.5 && R() < 0.8;
      const col = rust
        ? [(0.15 + 0.08 * R()) * k, (0.07 + 0.04 * R()) * k, 0.04 * k]
        : [(0.08 + 0.17 * dr) * k, (0.11 + 0.09 * dr) * k, (0.03 + 0.08 * dr) * k];
      const P = (t) => [
        bx + dx * bend * t * t,
        cy - 0.01 + L * (t - (0.25 * t * t * bend) / L),
        bz + dz * bend * t * t,
      ];
      const nrm = [dx * 0.4 + (R() - 0.5) * 0.5, 1, dz * 0.4 + (R() - 0.5) * 0.5];
      const V = (q, s, t) => {
        const c = 0.6 + 0.45 * t;
        out.push(
          q[0] + px * wd * s,
          q[1],
          q[2] + pz * wd * s,
          nrm[0],
          nrm[1],
          nrm[2],
          col[0] * c,
          col[1] * c,
          col[2] * c,
          t,
        );
      };
      const p0 = P(0),
        p1 = P(0.55),
        p2 = P(1);
      V(p0, -1, 0);
      V(p0, 1, 0);
      V(p1, 0.8, 0.55);
      V(p0, -1, 0);
      V(p1, 0.8, 0.55);
      V(p1, -0.8, 0.55);
      V(p1, -0.8, 0.55);
      V(p1, 0.8, 0.55);
      V(p2, 0, 1);
    }
  }
  return new Float32Array(out);
}

function buildStones(list, roots, W, R) {
  const out = [];
  const V = (p, n, c, ao) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], ao);
  for (const [x, y, f, r, s] of list) {
    const c0 = W(x, y, f),
      g = 0.12 + 0.2 * s,
      col = [g * 1.03, g, g * 0.95];
    const NU = 9,
      NV = 5,
      rot = R() * 6.28,
      el = 1 + R() * 0.6,
      fl = 0.45 + R() * 0.35;
    const bump = Array.from({ length: NU }, () => 0.75 + R() * 0.45);
    const cr = Math.cos(rot),
      sr = Math.sin(rot);
    const pt = (i, j) => {
      const u = ((i % NU) / NU) * 6.283,
        v = -0.3 + (j / NV) * 1.87,
        k = bump[i % NU] * (j === NV ? 1 : 1 + 0.1 * Math.sin(i * 3 + j));
      const lx = Math.cos(u) * Math.cos(v) * k,
        lz = Math.sin(u) * Math.cos(v) * k,
        ly = Math.sin(v);
      const ex = lx * el,
        wx = ex * cr - lz * sr,
        wz = ex * sr + lz * cr;
      return [
        [c0[0] + wx * r, c0[1] + ly * r * fl, c0[2] + wz * r],
        [wx, ly * 1.4, wz],
        0.5 + 0.5 * Math.min(1, Math.max(0, ly + 0.3)),
      ];
    };
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const a = pt(i, j),
          b = pt(i + 1, j),
          c = pt(i + 1, j + 1),
          d = pt(i, j + 1);
        for (const q of [a, c, b, a, d, c]) V(q[0], q[1], col, q[2]);
      }
  }
  for (const rt of roots || []) {
    const P = rt.map(([x, y, f, r]) => [...W(x, y, f), r]),
      N = 7;
    const ring = (i, k) => {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(P.length - 1, i + 1)];
      let tx = b[0] - a[0],
        tz = b[2] - a[2];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const an = (k / N) * 6.283,
        cx = Math.cos(an),
        cy = Math.sin(an),
        n = [-tz * cx, cy, tx * cx],
        r = P[i][3];
      return [[P[i][0] + n[0] * r, P[i][1] + n[1] * r * 0.8, P[i][2] + n[2] * r], n, 0.45 + 0.55 * Math.max(0, cy)];
    };
    for (let i = 0; i + 1 < P.length; i++)
      for (let k = 0; k < N; k++) {
        const a = ring(i, k),
          b = ring(i, k + 1),
          c = ring(i + 1, k + 1),
          d = ring(i + 1, k);
        for (const q of [a, b, c, a, c, d]) V(q[0], q[1], [0.16, 0.115, 0.085], q[2]);
      }
  }
  return new Float32Array(out);
}

export async function init(ctx) {
  const t0 = performance.now();
  const meta = await ctx.loadJSON('data/ground.json');
  const side = await tex(ctx, await bitmap(ctx.url('data/side.jpg')), true);
  const smp = ctx.device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
  });
  let tris = 0;
  const draws = [];
  const plants = await loadPlants(ctx, meta);
  const add = (o) => {
    const d = ctx.addDraw(o);
    draws.push(d);
    return d;
  };
  await Promise.all(
    meta.map(async (m, mi) => {
      const [bin, ...ims] = await Promise.all([
        ctx.load(`data/${m.name}.bin`),
        ...['a', 'n', 'l'].map((k) => bitmap(ctx.url(`data/${m.name}-${k}.jpg`))),
      ]);
      const { nx, nf } = m,
        N = nx * nf;
      const buf =
        bin.buffer && bin.byteLength !== undefined && ArrayBuffer.isView(bin)
          ? bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)
          : bin;
      const Q = new Uint16Array(buf, 0, N),
        C = new Uint8Array(buf, N * 2, N);
      const wx = (x, f) => m.o[0] + m.r[0] * x + m.f[0] * f,
        wz = (x, f) => m.o[1] + m.r[1] * x + m.f[1] * f;
      const D = new Float32Array(289);
      for (let j = 0; j < 17; j++)
        for (let i = 0; i < 17; i++) {
          const x = m.x0 + (m.W * i) / 16,
            f = m.f0 + (m.D * j) / 16;
          const d = ctx.terrain.height(wx(x, f), wz(x, f)) - m.base[j * 17 + i];
          D[j * 17 + i] = Math.abs(d) < 0.01 ? 0 : d;
        }
      const corr = (x, f) => {
        const u = Math.min(15.999, Math.max(0, ((x - m.x0) / m.W) * 16)),
          v = Math.min(15.999, Math.max(0, ((f - m.f0) / m.D) * 16)),
          i = u | 0,
          j = v | 0,
          a = u - i,
          b = v - j,
          o = j * 17 + i;
        return (D[o] * (1 - a) + D[o + 1] * a) * (1 - b) + (D[o + 17] * (1 - a) + D[o + 18] * a) * b;
      };
      const W = (x, y, f) => [wx(x, f), y + corr(x, f), wz(x, f)];
      const H = new Float32Array(N),
        sx = m.W / (nx - 1),
        sf = m.D / (nf - 1);
      for (let j = 0; j < nf; j++)
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i;
          H[k] = m.lo + (Q[k] / 65535) * (m.hi - m.lo) + corr(m.x0 + i * sx, m.f0 + j * sf);
        }
      const V = new Float32Array(N * 6);
      for (let j = 0; j < nf; j++)
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i,
            x = m.x0 + i * sx,
            f = m.f0 + j * sf;
          const gx = (H[j * nx + Math.min(nx - 1, i + 1)] - H[j * nx + Math.max(0, i - 1)]) / (2 * sx),
            gf = (H[Math.min(nf - 1, j + 1) * nx + i] - H[Math.max(0, j - 1) * nx + i]) / (2 * sf);
          const ax = -(gx * m.r[0] + gf * m.f[0]),
            az = -(gx * m.r[1] + gf * m.f[1]),
            l = Math.hypot(ax, 1, az);
          const o = k * 6;
          V[o] = wx(x, f);
          V[o + 1] = H[k];
          V[o + 2] = wz(x, f);
          V[o + 3] = ax / l;
          V[o + 4] = 1 / l;
          V[o + 5] = az / l;
        }
      const I = new Uint32Array((nx - 1) * (nf - 1) * 6);
      let n = 0;
      for (let j = 0; j < nf - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i,
            b = a + 1,
            c = a + nx,
            d = c + 1;
          if (C[a] + C[b] + C[c] + C[d] < 8) continue;
          I[n++] = a;
          I[n++] = c;
          I[n++] = b;
          I[n++] = b;
          I[n++] = c;
          I[n++] = d;
        }
      tris += n / 3;
      const out = outsideView(V, 6),
        vb = ctx.buffer(V, 'vertex'),
        ib = ctx.buffer(I.slice(0, n), 'index');
      const bg = ctx.bindGroup([
        await tex(ctx, ims[0], true),
        await tex(ctx, ims[1], false),
        await tex(ctx, ims[2], false),
        smp,
        side,
      ]);
      const cx = wx(m.x0 + m.W / 2, m.f0 + m.D / 2),
        cz = wz(m.x0 + m.W / 2, m.f0 + m.D / 2);
      const near = (v) => {
        const e = v.lodEye || v.camPos;
        return v.kind === 'bake' || v.bake || v.fixed || Math.hypot(e[0] - cx, e[2] - cz) < 120;
      };
      add({
        label: m.name,
        code: patchCode(m),
        layouts: [bg.layout],
        bindGroups: [bg.group],
        cull: 'none',
        contactClass: 'ground',
        maxCascade: 1,
        reflect: false,
        visible: near,
        buffers: [
          {
            arrayStride: 24,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
            ],
          },
        ],
        draw(pass, v) {
          if (out(v)) return;
          pass.setVertexBuffer(0, vb);
          pass.setIndexBuffer(ib, 'uint32');
          pass.drawIndexed(n);
        },
      });
      const R = rngf(17 + mi * 101);
      const T = buildTufts(m.tufts, W, R, m.tuftK || 1);
      if (T.length) {
        const tb = ctx.buffer(T, 'vertex'),
          tn = T.length / 10,
          tout = outsideView(T, 10, 2);
        tris += T.length / 30;
        add({
          label: m.name + '-tufts',
          code: TUFT,
          buffers: VB3,
          cull: 'none',
          shadow: 'static',
          maxCascade: 0,
          reflect: false,
          contactClass: 'turf',
          visible: near,
          draw(pass, v) {
            if (tout(v)) return;
            pass.setVertexBuffer(0, tb);
            pass.draw(tn);
          },
        });
      }
      tris += addPlants(ctx, add, plants, m, W, rngf(91 + mi), near);
      const S = buildStones(m.stones, m.roots, W, R);
      if (S.length) {
        const sb = ctx.buffer(S, 'vertex'),
          sn = S.length / 10,
          sout = outsideView(S, 10);
        tris += S.length / 30;
        add({
          label: m.name + '-stones',
          code: STONE,
          buffers: VB3,
          cull: 'none',
          maxCascade: 0,
          reflect: false,
          visible: near,
          draw(pass, v) {
            if (sout(v)) return;
            pass.setVertexBuffer(0, sb);
            pass.draw(sn);
          },
        });
      }
    }),
  );
  await Promise.all(draws.map((d) => d.ready));
  const ms = Math.round(performance.now() - t0);
  return { stats: () => ({ tris, ms }) };
}
