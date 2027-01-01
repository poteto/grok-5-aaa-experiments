import { clamp, ss } from './util.js';
import { reframe, LOOK } from './skerryx/frame.js';

const find = (L) => (L.buildings || []).find((b) => b.kind === 'lighthouse');

function anchor(L) {
  const lh = find(L);
  if (!lh) return null;
  const v = L.views && L.views.v1;
  let yaw = lh.rotY || 0;
  if (v && v.position) {
    const dx = v.position[0] - lh.x,
      dz = v.position[2] - lh.z;
    if (Math.hypot(dx, dz) > 1) yaw = Math.atan2(dx, dz);
  }
  const s = clamp((lh.h || 7.3) / 7.3, 0.7, 1.4);
  return {
    lh,
    x: lh.x,
    z: lh.z,
    c: Math.cos(yaw),
    s: Math.sin(yaw),
    k: s,
    lift: clamp((lh.y ?? 0.36) - 0.36, -0.3, 0.3),
  };
}

const at = (f) => new URL('./data/' + f, import.meta.url).href;
const MAPS = [
  ['skerry-alb.jpg', true],
  ['skerry-nrm.jpg', false],
  ['skerry-occ.jpg', false],
];

let early = null;
function prefetch() {
  if (
    early ||
    typeof createImageBitmap === 'undefined' ||
    typeof DecompressionStream === 'undefined' ||
    !/^https?:|^blob:/.test(at(''))
  )
    return;
  const get = async (f) => {
    const r = await fetch(at(f));
    if (!r.ok) throw new Error('missing ' + f);
    return r;
  };
  const bin = (async () => {
    let b = await (await get('skerry.bin')).arrayBuffer();
    const h = new Uint8Array(b, 0, 2);
    if (h[0] === 0x1f && h[1] === 0x8b)
      b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return decode(b);
  })();
  const img = MAPS.map(async ([f]) =>
    createImageBitmap(await (await get(f)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
  );
  early = Promise.all([bin, ...img]);
  early.catch(() => {});
}

export function makeGround(L) {
  const A = anchor(L);
  if (!A) return null;
  const R = 14 * A.k;
  prefetch();
  return {
    bb: [A.x - R, A.z - R, A.x + R, A.z + R],
    apply(x, z, base, h, o) {
      const dx = (x - A.x) / A.k,
        dz = (z - A.z) / A.k,
        lx = dx * A.c - dz * A.s,
        lz = dx * A.s + dz * A.c;
      const r = Math.hypot(lx, lz);
      if (r > 14) return h;
      const e = Math.hypot((lx + 0.4) / 2.4, (lz - 0.4) / 1.9);
      const cap = 0.12 - 0.5 * ss(0.8, 1.3, e) + 3 * ss(11, 14, r);
      if (o) {
        o.stain = 0;
        o.shore = 1;
      }
      if (r < 2.0) return Math.min(h, 0.5 * A.k + A.lift);
      return Math.min(h, cap);
    },
  };
}
export function excludeBoxes(L) {
  const A = anchor(L);
  if (!A) return [];
  const R = 11 * A.k;
  return [[A.x - R, A.z - R, A.x + R, A.z + R]];
}

function decode(buf) {
  const jl = new Uint32Array(buf, 0, 1)[0],
    meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl)));
  const n = meta.nv,
    P = new Uint8Array(buf, 4 + jl, n * 16),
    IB = new Uint8Array(buf, 4 + jl + n * 16, meta.ib);
  const hm = meta.hm,
    HB = new Uint8Array(buf, 4 + jl + n * 16 + meta.ib, hm.w * hm.h);
  const vb = new ArrayBuffer(n * 28),
    F = new Float32Array(vb),
    U = new Uint32Array(vb),
    prev = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 5; c++) {
      const d = P[c * 2 * n + i] | (P[(c * 2 + 1) * n + i] << 8);
      prev[c] = (prev[c] + d) & 0xffff;
    }
    const o = i * 7;
    F[o] = meta.lo[0] + prev[0] * meta.q;
    F[o + 1] = meta.lo[1] + prev[1] * meta.q;
    F[o + 2] = meta.lo[2] + prev[2] * meta.q;
    F[o + 3] = prev[3] / 65535;
    F[o + 4] = prev[4] / 65535;
    U[o + 5] = P[10 * n + i] | (P[11 * n + i] << 8);
    U[o + 6] = (P[12 * n + i] | (P[13 * n + i] << 8) | (P[14 * n + i] << 16) | (P[15 * n + i] << 24)) >>> 0;
  }
  const idx = new Uint32Array(meta.nt * 3);
  let hi = 0,
    p = 0;
  for (let i = 0; i < idx.length; i++) {
    let d = 0,
      sh = 0,
      b;
    do {
      b = IB[p++];
      d |= (b & 127) << sh;
      sh += 7;
    } while (b & 128);
    idx[i] = d === 0 ? hi++ : hi - d;
  }
  const H = new Float32Array(hm.w * hm.h);
  for (let j = 0; j < hm.h; j++) {
    let a = 0;
    for (let i = 0; i < hm.w; i++) {
      a = (a + HB[j * hm.w + i]) & 255;
      H[j * hm.w + i] = hm.lo + (a / 255) * (hm.hi - hm.lo);
    }
  }
  const vis = meta.vis || { s: 1024, suns: [] },
    VB = new Uint8Array(buf, 4 + jl + n * 16 + meta.ib + hm.w * hm.h);
  const baked = (s) => {
    const N = vis.s * vis.s,
      o = new Uint8Array(N),
      b = (s * N) / 2;
    for (let i = 0; i < N / 2; i++) {
      const v = VB[b + i];
      o[i * 2] = (v & 15) * 17;
      o[i * 2 + 1] = (v >> 4) * 17;
    }
    return o;
  };
  return { meta, vb: new Uint8Array(vb), idx, H, vis, baked };
}

const COMMON = /* wgsl */ `
struct SkU { xf: vec4f, org: vec4f, hm: vec4f, sun: vec4f, k0: vec4f, k1: vec4f, k2: vec4f, tint: vec4f, k3: vec4f };
@group(1) @binding(0) var<uniform> skU: SkU;
fn skOct(e: vec2f) -> vec3f {
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) {
    let s = select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)); n = vec3f((1.0 - abs(n.yx)) * s, n.z);
  }
  return normalize(n);
}
fn skRot(v: vec3f) -> vec3f { return vec3f(v.x * skU.xf.x + v.z * skU.xf.y, v.y, -v.x * skU.xf.y + v.z * skU.xf.x); }
`;

const BAKE =
  COMMON.replace('@group(1)', '@group(0)') +
  /* wgsl */ `
@group(0) @binding(1) var skH: texture_2d<f32>;
@group(0) @binding(2) var skS: sampler;
struct BO { @builtin(position) c: vec4f, @location(0) p: vec3f, @location(1) n: vec3f };
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) n: vec4f) -> BO { return BO(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5, 1.0), p, skOct(n.xy)); }
fn hAt(q: vec2f) -> f32 { return textureSampleLevel(skH, skS, (q - skU.hm.xy) * skU.hm.zw, 0.0).r; }
fn tower(q: vec3f) -> f32 { let r = length(q.xz); return min(min(max(r - 1.53, q.y - 1.195), max(r - 1.0, q.y - 7.0)), max(r - 1.6, abs(q.y - 3.7) - 0.12)); }
@fragment fn fs(i: BO) -> @location(0) vec4f {
  let n = normalize(i.n); let L = skU.sun.xyz;
  if (dot(n, L) < -0.35) { return vec4f(0.0); }
  let s = i.p + n * 0.05 + vec3f(0.0, 0.01, 0.0);
  var vis = 1.0; var t = 0.03;
  for (var k = 0; k < 72; k++) {
    let q = s + L * t;
    let d = min(q.y - hAt(q.xz), tower(q));
    vis = min(vis, clamp(0.5 + d / (0.012 + t * 0.03), 0.0, 1.0));
    if (vis <= 0.0 || q.y > 7.5 || t > 14.0) { break; }
    t += clamp(d * 0.7, 0.025, 0.6);
  }
  return vec4f(vis);
}`;

const DRAW =
  COMMON +
  /* wgsl */ `
@group(1) @binding(1) var skA: texture_2d<f32>;
@group(1) @binding(2) var skN: texture_2d<f32>;
@group(1) @binding(3) var skO: texture_2d<f32>;
@group(1) @binding(4) var skV: texture_2d<f32>;
@group(1) @binding(5) var skSmp: sampler;
struct SkO {
  @builtin(position) c: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) a: vec4f, @location(4) l: vec3f
};
fn skWorld(p: vec3f) -> vec3f {
  var q = p * skU.xf.z; q.y += skU.xf.w * smoothstep(0.0, 0.5, p.y); return skRot(q) + skU.org.xyz;
}
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) n: vec4f, @location(3) a: vec4f) -> SkO {
  let w = skWorld(p); return SkO(toClip(w), w, skOct(n.xy), uv, a, p);
}
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return toClip(skWorld(p)); }
@fragment fn fs(i: SkO) -> SurfaceOut {
  let alb = textureSample(skA, skSmp, i.uv).rgb * skU.org.w;
  let nt = textureSample(skN, skSmp, i.uv).xyz * 2.0 - 1.0;
  let oc = textureSample(skO, skSmp, i.uv);
  let vis = textureSampleLevel(skV, sLinear, i.uv, 0.0).r;
  let gn = normalize(skRot(i.n));
  var n = normalize(skRot(nt));
  n = normalize(mix(n, gn, oc.g));
  n = normalize(mix(gn, n, skU.k1.x));
  var s = makeSurface(i.w, n); s.geoNormal = gn;
  let sky = oc.b; let wet = i.a.y; let gl = oc.g;
  s.albedo = alb * skU.k0.x * skU.tint.rgb;
  let ao = pow(saturate(sky * skU.k0.z), skU.k0.y) * mix(1.0, oc.r, skU.k0.w);
  s.ao = ao;
  s.roughness = mix(mix(i.a.z, skU.k1.y, wet), skU.k1.w, gl);
  s.specular = mix(mix(skU.k2.x, skU.k1.z, wet), skU.k2.y, gl);
  s.sunOcclusion = mix(1.0, vis, skU.k2.z) * mix(1.0, oc.r, skU.k2.w);
  s.shadowOffset = skU.tint.w;
  if (skU.k3.x > 0.5) {
    s.sunOcclusion = mix(1.0, vis, skU.k2.z);
    s.cavity = clamp(mix(pow(oc.r, skU.k3.y), 1.0, 0.5 * gl), 0.05, 1.0);
    s.diffuseRoughness = mix(skU.k3.z, 0.2, gl);
    s.normalVariance = skU.k3.w * gl;
  }
  return shade(s);
}`;

const KEEP =
  COMMON +
  /* wgsl */ `
struct KpO { @builtin(position) c: vec4f, @location(0) w: vec3f };
@vertex fn vs(@location(0) p: vec3f) -> KpO {
  var q = p * skU.xf.z; q.y += skU.xf.w * smoothstep(0.0, 0.5, p.y); let w = skRot(q) + skU.org.xyz; var c = toClip(w);
  c.z *= 1.0003; return KpO(c, w);
}
@fragment fn fs(i: KpO) -> SurfaceOut {
  if (i.w.y > 1.3 || i.w.y < -0.35) { discard; }
  return makeOutput(sceneColor(screenUV(i.c)), i.w, i.w);
}`;

export const DEFAULTS = {
  keep: 1,
  gain: 1,
  aoPow: 1.6,
  skyK: 1.0,
  cav: 1.0,
  bump: 1,
  wetRough: 0.85,
  wetSpec: 0.008,
  glRough: 0.3,
  spec: 0.008,
  glSpec: 0.05,
  shadow: 1,
  micro: 0.8,
  tint: [1, 1, 1],
  off: 12,
  host: 0,
  cavP: 1,
  dRough: 0.6,
  glVar: 0.01,
};

const LAYOUT = [
  {
    arrayStride: 28,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x2' },
      { shaderLocation: 2, offset: 20, format: 'snorm8x4' },
      { shaderLocation: 3, offset: 24, format: 'unorm8x4' },
    ],
  },
];

async function assets(ctx) {
  const dev = ctx.device,
    pre = early;
  early = null;
  if (pre)
    try {
      const [D, ...img] = await pre;
      const tex = await Promise.all(
        img.map(async (im, i) => {
          const t = dev.createTexture({
            size: [im.width, im.height],
            format: MAPS[i][1] ? 'rgba8unorm-srgb' : 'rgba8unorm',
            mipLevelCount: Math.floor(Math.log2(Math.max(im.width, im.height))) + 1,
            usage:
              GPUTextureUsage.TEXTURE_BINDING |
              GPUTextureUsage.COPY_DST |
              GPUTextureUsage.COPY_SRC |
              GPUTextureUsage.RENDER_ATTACHMENT,
          });
          dev.queue.copyExternalImageToTexture({ source: im }, { texture: t }, [im.width, im.height]);
          ctx.genMips(t);
          im.close();
          return dev.vkBC7 ? await dev.vkBC7(t, 1) : t;
        }),
      );
      return [D, ...tex];
    } catch (e) {}
  return Promise.all([
    ctx.load(at('skerry.bin')).then(decode),
    ...MAPS.map(([f, srgb]) => ctx.loadTexture(at(f), { srgb })),
  ]);
}

export async function add(ctx, T, L, opts = {}) {
  let A = anchor(L);
  if (!A || !ctx.addDraw || opts.skerry === false) return null;
  const t0 = performance.now(),
    dev = ctx.device,
    layout = LAYOUT;
  const [D, tA, tN, tO] = await assets(ctx),
    hm = D.meta.hm,
    F = reframe(A, D.meta),
    K = { ...DEFAULTS, ...(F ? LOOK : {}), ...(opts.skerry || {}) };
  if (F) A = F;
  const vb = ctx.buffer(D.vb, 'vertex'),
    ib = ctx.buffer(D.idx, 'index');
  const VS = D.vis.s,
    tV = ctx.texture({ width: VS, height: VS, format: 'r8unorm', render: true });
  const U = new Float32Array(36),
    ub = ctx.buffer(144, 'uniform');
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
  const write = () => {
    U.set(
      [
        A.c,
        A.s,
        A.k,
        A.lift,
        A.x,
        0,
        A.z,
        1 / D.meta.again,
        hm.x - hm.c / 2,
        hm.z - hm.c / 2,
        1 / (hm.w * hm.c),
        1 / (hm.h * hm.c),
      ],
      0,
    );
    U.set(
      [
        K.gain,
        K.aoPow,
        K.skyK,
        K.cav,
        K.bump,
        K.wetRough,
        K.wetSpec,
        K.glRough,
        K.spec,
        K.glSpec,
        K.shadow,
        K.micro,
        ...K.tint,
        K.off,
        K.host,
        K.cavP,
        K.dRough,
        K.glVar,
      ],
      16,
    );
    dev.queue.writeBuffer(ub, 0, U);
  };
  const bg = ctx.bindGroup([ub, tA, tN, tO, tV, smp]);
  const draw = (p) => {
    p.setVertexBuffer(0, vb);
    p.setIndexBuffer(ib, 'uint32');
    p.drawIndexed(D.idx.length);
  };
  const h = ctx.addDraw({
    label: 'skerry',
    code: DRAW,
    layouts: [bg.layout],
    bindGroups: [bg.group],
    buffers: layout,
    cull: 'back',
    shadow: 'static',
    contactClass: 'ground',
    bake: false,
    draw,
  });
  const seen = (v) => {
    if (!v.planes) return true;
    for (const q of v.planes) if (q[0] * A.x + q[2] * A.z + q[3] < -14 * A.k) return false;
    return true;
  };
  h.visible = seen;
  const keep =
    K.keep && ctx.has?.('water') && !ctx.isStandin?.('water')
      ? ctx.addDraw({
          label: 'skerry-keep',
          code: KEEP,
          layouts: [bg.layout],
          bindGroups: [bg.group],
          buffers: [{ arrayStride: 28, attributes: [layout[0].attributes[0]] }],
          cull: 'back',
          pass: 'water',
          order: -0.5,
          depthWrite: false,
          reflect: false,
          shadow: false,
          visible: seen,
          draw,
        })
      : null;
  let live = null,
    tH = null,
    gone = false,
    turn = 0;
  const compile = async () => {
    const mod = dev.createShaderModule({ code: BAKE });
    const pipe = await dev.createRenderPipelineAsync({
      layout: 'auto',
      vertex: {
        module: mod,
        entryPoint: 'vs',
        buffers: [{ arrayStride: 28, attributes: layout[0].attributes.slice(0, 3) }],
      },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'r8unorm' }] },
    });
    if (gone) return null;
    tH = ctx.texture({ width: hm.w, height: hm.h, format: 'r16float', data: D.H });
    return {
      pipe,
      view: tV.createView(),
      bg: dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: tH.createView() },
          { binding: 2, resource: ctx.samplers.linear },
        ],
      }),
    };
  };
  const setSun = async (sun) => {
    const d = sun.dir || sun,
      l = [d[0] * A.c - d[2] * A.s, d[1], d[0] * A.s + d[2] * A.c],
      my = ++turn;
    U.set([...l, 0], 12);
    write();
    let best = -1,
      bd = Math.cos((4 * Math.PI) / 180);
    D.vis.suns.forEach((q, i) => {
      const c = q[0] * l[0] + q[1] * l[1] + q[2] * l[2];
      if (c > bd) {
        bd = c;
        best = i;
      }
    });
    if (best >= 0 && !K.live) {
      dev.queue.writeTexture({ texture: tV }, D.baked(best), { bytesPerRow: VS }, [VS, VS]);
      return;
    }
    const B = await (live ||= compile());
    if (!B || gone || my !== turn) return;
    ctx.submit((e) => {
      const p = e.beginRenderPass({
        colorAttachments: [{ view: B.view, loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }],
      });
      p.setPipeline(B.pipe);
      p.setBindGroup(0, B.bg);
      draw(p);
      p.end();
    });
  };
  await setSun(ctx.sun);
  return {
    stats: { tris: D.meta.nt, verts: D.meta.nv, loadMs: Math.round(performance.now() - t0) },
    setSun,
    tune(o) {
      Object.assign(K, o);
      write();
    },
    dispose() {
      gone = true;
      h.remove();
      keep?.remove();
      for (const r of [vb, ib, ub, tA, tN, tO, tH, tV]) r?.destroy();
    },
  };
}
