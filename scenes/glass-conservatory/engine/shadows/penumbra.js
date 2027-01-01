import { shader, tex, buffer, FULLSCREEN_VS } from '../gpu.js';

export const PENUMBRA = { slope: 0.0055, start: 1.2, mid: 0.022, far: 0.038, guard: 4.0 };

const HEAD = /* wgsl */ `
struct KU { cut: vec4f, off: vec4f, so: vec4f, a: vec4f, b: vec4f };
@group(0) @binding(0) var<uniform> K: KU;
`;

const SPLIT =
  HEAD +
  /* wgsl */ `
@group(0) @binding(1) var dmap: texture_depth_2d;
struct O { @location(0) m: vec4f, @location(1) w: vec4f };
@fragment fn fs(i: FSOut) -> O {
  let p = vec2i(i.pos.xy) * 4; let off = dot(K.so.xyz, vec3f(i.uv, 1.0));
  var m = vec4f(0.0); var w = vec4f(0.0);
  for (var k = 0; k < 16; k++) {
    let d = textureLoad(dmap, p + vec2i(k & 3, k >> 2), 0);
    let s = select(d * K.so.w + off, 1000.0, d > 0.99999);
    let c = step(vec4f(s), K.cut);
    let dist = max(K.cut - s, vec4f(0.0)) + K.off;
    let r = K.a.x + K.a.y * max(dist - K.a.z, vec4f(0.0));
    let u = 0.5 * (saturate((r - K.a.x) / (K.b.x - K.a.x)) + saturate((r - K.b.x) / (K.b.y - K.b.x)));
    let g = c * mix(vec4f(1.0), vec4f(1.0 / K.a.w), saturate(u * 2.0));
    m += g * u; w += g;
  }
  return O(m / 16.0, w / 16.0);
}`;

const BLUR =
  HEAD +
  /* wgsl */ `
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var sm: sampler;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let t = K.a.xy / vec2f(textureDimensions(src)); let R = K.a.z; let n = i32(ceil(R * 1.3));
  var s = vec4f(0.0); var w = 0.0;
  for (var k = -n; k <= n; k++) {
    let x = f32(k) / R; let g = exp(-2.2 * x * x); s += g * textureSampleLevel(src, sm, i.uv + t * f32(k), 0.0); w += g;
  }
  return s / w;
}`;
const JOIN = /* wgsl */ `
@group(0) @binding(0) var vol: texture_2d<f32>;
@group(0) @binding(1) var m0: texture_2d<f32>;
@group(0) @binding(2) var w0: texture_2d<f32>;
@group(0) @binding(3) var m1: texture_2d<f32>;
@group(0) @binding(4) var w1: texture_2d<f32>;
@group(0) @binding(5) var b1: texture_2d<f32>;
@group(0) @binding(6) var b2: texture_2d<f32>;
@group(0) @binding(7) var sm: sampler;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let v0 = textureLoad(vol, vec2i(i.pos.xy), 0);
  let m = textureSampleLevel(m0, sm, i.uv, 0.0) * 3.0 + textureSampleLevel(m1, sm, i.uv, 0.0);
  let w = textureSampleLevel(w0, sm, i.uv, 0.0) * 3.0 + textureSampleLevel(w1, sm, i.uv, 0.0);
  let u = 2.0 * saturate(m / max(w, vec4f(1e-3)));
  let v1 = textureSampleLevel(b1, sm, i.uv, 0.0); let v2 = textureSampleLevel(b2, sm, i.uv, 0.0);
  return mix(mix(v0, v1, saturate(u)), v2, saturate(u - 1.0));
}`;
const DOWN = `@group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var sm: sampler;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { return textureSampleLevel(src, sm, i.uv, 0.0); }`;

async function pipes(d) {
  const mk = (n, code, k = 1) => {
    const module = shader(d, FULLSCREEN_VS + code, 'heir-' + n);
    return d.createRenderPipelineAsync({
      label: 'heir-' + n,
      layout: 'auto',
      vertex: { module, entryPoint: 'vsFull' },
      fragment: { module, entryPoint: 'fs', targets: Array(k).fill({ format: 'rgba8unorm' }) },
    });
  };
  const [split, blur, join, down] = await Promise.all([
    mk('split', SPLIT, 2),
    mk('blur', BLUR),
    mk('join', JOIN),
    mk('down', DOWN),
  ]);
  return { split, blur, join, down };
}

function widen(S, G, o, vol) {
  const d = S.d,
    fit = S.fit,
    P = S.P,
    dmap = S.textures[0];
  if (!fit || fit.elev <= 0.25 || !vol || vol.width < 8) return null;
  const U = GPUTextureUsage,
    RT = U.RENDER_ATTACHMENT | U.TEXTURE_BINDING,
    trash = [];
  const { W, H } = fit,
    e = 1 / fit.elev;
  const cuts = P.cuts.map((c) => -c * e);
  const band = cuts.map((c, i) =>
    i === 3 ? 0 : i === 2 ? (P.cuts[2] - P.floor + P.fade) * e : cuts[i + 1] - c + (P.guard + P.fade) * e,
  );
  const evalOff = cuts.map((c, i) => (i === 3 ? -c : (P.guard * e + band[i]) / 2));
  const T = (k) => {
    const t = tex(d, W / k, H / k, 'rgba8unorm', RT);
    trash.push(t);
    return t.createView();
  };
  const ub = (a) => {
    const b = buffer(
      d,
      new Float32Array([...cuts, ...evalOff, ...fit.y0.map((v) => -v * e), fit.range, ...a, o.mid, o.far, 0, 0]),
      GPUBufferUsage.UNIFORM,
    );
    trash.push(b);
    return { buffer: b };
  };
  const enc = d.createCommandEncoder(),
    sm = S.r.linSamp;
  const draw = (p, list, out) => {
    const r = enc.beginRenderPass({
      colorAttachments: [].concat(out).map((view) => ({ view, loadOp: 'clear', storeOp: 'store' })),
    });
    r.setPipeline(p);
    r.setBindGroup(
      0,
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: list.map((resource, binding) => ({ binding, resource })),
      }),
    );
    r.draw(3);
    r.end();
  };
  const tmps = {};
  const blur = (src, k, rad) => {
    const R = Math.max(rad / (fit.texel * k), 0.7),
      t = (tmps[k] ||= T(k)),
      out = T(k);
    draw(G.blur, [ub([1, 0, R, 0]), src, sm], t);
    draw(G.blur, [ub([0, 1, R, 0]), t, sm], out);
    return out;
  };
  const m = T(4),
    w = T(4);
  draw(G.split, [ub([P.rmin + (P.rmax - P.rmin) * 0.3, o.slope, o.start, o.guard]), dmap.createView()], [m, w]);
  const mv = (t, i) => t.createView({ baseMipLevel: i, mipLevelCount: 1 });
  const m0 = blur(m, 4, o.mid * 0.6),
    w0 = blur(w, 4, o.mid * 0.6),
    m1 = blur(m, 4, o.far * 1.5),
    w1 = blur(w, 4, o.far * 1.5);
  const b1 = blur(mv(vol, 1), 2, o.mid),
    b2 = blur(mv(vol, 2), 4, o.far);
  const out = tex(d, W, H, 'rgba8unorm', RT, { mips: vol.mipLevelCount, label: 'sun-slices' });
  draw(G.join, [mv(vol, 0), m0, w0, m1, w1, b1, b2, sm], mv(out, 0));
  for (let i = 1; i < out.mipLevelCount; i++) draw(G.down, [mv(out, i - 1), sm], mv(out, i));
  d.queue.submit([enc.finish()]);
  for (const t of trash) t.destroy();
  return out;
}

export async function installPenumbra(r, opt = {}, keep = false, S = r.shadows) {
  if (!S) return null;
  if (S.heirPen) {
    S.heirPen.enable(false);
    S.heirPen.soft?.destroy();
  }
  const G = (S.heirPipes ||= await pipes(S.d));
  const use = (t) => {
    S.textures[1] = t;
    S.views[1] = t.createView();
    r._rebuildFrameBG();
  };
  const A = (S.heirPen = {
    on: true,
    set: { ...PENUMBRA, ...opt },
    sharp: null,
    soft: null,
    run() {
      const src = A.sharp || S.textures[1];
      if (!src) return;
      const t = widen(S, G, A.set, src);
      if (!t) return;
      A.soft?.destroy();
      A.soft = t;
      if (keep) A.sharp = src;
      else src.destroy();
      use(t);
    },
    enable(on) {
      A.on = !!on;
      if (A.sharp && A.soft) use(on ? A.soft : A.sharp);
    },
    rebake(v = {}) {
      Object.assign(A.set, v);
      if (A.sharp) A.run();
    },
  });
  const build = (S.heirBuild ||= S.build.bind(S));
  S.build = () => {
    if (A.sharp && A.soft) (S.textures[1] === A.soft ? A.sharp : A.soft).destroy();
    A.sharp = A.soft = null;
    build();
    if (A.on) A.run();
  };
  if (S.fit) A.run();
  return A;
}

export function autoPenumbra(r, S = r.shadows) {
  const t = r.opts?.tune || {},
    k = t.form_penumbra ?? 1;
  if (t.heir === 0 || t.h_form === 0 || !(k > 0)) return Promise.resolve(null);
  return installPenumbra(r, { slope: PENUMBRA.slope * +k }, !!t.form_keep, S).catch((e) => {
    if (t.hstrict) throw e;
    console.warn('form penumbra skipped: ' + (e?.message || e));
    return null;
  });
}
