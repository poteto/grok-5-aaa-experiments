import { fullscreenPipeline, tex, mipGenerator } from '../../engine/gpu.js';

const TBL = [
  {
    top: [0.0246, 0.0502, 0.0207, 0.41],
    g: [0.526, 0.5829, 0.4872, 1.1],
    o: [0.0227, 0.0341, 0.0197, 1.1582],
    t: [0.0134, 0.0234, 0.0016, 0.15],
    rc: [0.00586, 0.00586, 0.2749, 0.44727],
    ms: [0.37, 0.62, 0.65, 0.25],
  },
  {
    top: [0.0231, 0.0472, 0.0194, 0.41],
    g: [0.5321, 0.5919, 0.5167, 1.1],
    o: [0.0221, 0.0332, 0.0186, 1.16284],
    t: [0.0106, 0.0191, 0.0013, 0.15],
    rc: [0.29248, 0.00586, 0.25439, 0.44727],
    ms: [0.37, 0.62, 0.85, 0.25],
  },
  {
    top: [0.0309, 0.0579, 0.0217, 0.41],
    g: [0.4329, 0.5354, 0.6542, 1.1],
    o: [0.0256, 0.0382, 0.0182, 1.15959],
    t: [0.0243, 0.0356, 0.0037, 0.15],
    rc: [0.55859, 0.00586, 0.20459, 0.38037],
    ms: [0.37, 0.62, 0.15, 0.25],
  },
  {
    top: [0.0288, 0.0587, 0.0185, 0.48],
    g: [0.4659, 0.4477, 0.4942, 1.1],
    o: [0.0314, 0.0501, 0.0214, 1.15746],
    t: [0.0217, 0.037, 0.0022, 0.16],
    rc: [0.00586, 0.46484, 0.22998, 0.52197],
    ms: [0.28, 0.64, 0.5, 0.25],
  },
  {
    top: [0.0276, 0.0561, 0.0177, 0.48],
    g: [0.4743, 0.4537, 0.503, 1.1],
    o: [0.0305, 0.0489, 0.0208, 1.16141],
    t: [0.0189, 0.0328, 0.002, 0.16],
    rc: [0.24756, 0.46484, 0.23145, 0.52197],
    ms: [0.28, 0.64, 0.65, 0.25],
  },
  {
    top: [0.0259, 0.0527, 0.0166, 0.48],
    g: [0.4867, 0.4627, 0.5162, 1.1],
    o: [0.0294, 0.0472, 0.0201, 1.15868],
    t: [0.0156, 0.0277, 0.0017, 0.16],
    rc: [0.49072, 0.46484, 0.23535, 0.52197],
    ms: [0.28, 0.64, 0.85, 0.25],
  },
  {
    top: [0.0256, 0.0493, 0.0236, 0.4],
    g: [0.4643, 0.4347, 0.4276, 1.1],
    o: [0.0277, 0.047, 0.0236, 1.15051],
    t: [0.0161, 0.031, 0.0025, 0.1],
    rc: [0.7749, 0.00586, 0.2168, 0.35596],
    ms: [0.38, 0.68, 0.65, 0.25],
  },
  {
    top: [0.0268, 0.0515, 0.0247, 0.4],
    g: [0.4562, 0.42, 0.42, 1.1],
    o: [0.0285, 0.0486, 0.0242, 1.15809],
    t: [0.0178, 0.034, 0.0027, 0.1],
    rc: [0.73779, 0.46484, 0.25342, 0.42773],
    ms: [0.38, 0.68, 0.5, 0.25],
  },
];
function pick(col) {
  const c = (k) => 'vec4f(' + TBL[k][col].join(', ') + ')';
  const q = (k) =>
    `select(select(${c(k)}, ${c(k + 1)}, i == ${k + 1}), select(${c(k + 2)}, ${c(k + 3)}, i == ${k + 3}), i >= ${k + 2})`;
  return `select(${q(0)}, ${q(4)}, i >= 4)`;
}
const TABLE = /* wgsl */ `
struct BladeVar { top: vec4f, g: vec4f, o: vec4f, t: vec4f, rc: vec4f, ms: vec4f };
fn bladeVar(i: i32) -> BladeVar {
  var v: BladeVar;
  v.top = ${pick('top')};
  v.g = ${pick('g')};
  v.o = ${pick('o')};
  v.t = ${pick('t')};
  v.rc = ${pick('rc')};
  v.ms = ${pick('ms')};
  return v;
}
fn bladeNormal(n: vec3f, d1: vec3f, d2: vec3f, u1: vec2f, u2: vec2f, t: vec2f) -> vec3f {
  let p2 = cross(d2, n); let p1 = cross(n, d1);
  let sg = select(1.0, -1.0, dot(d1, p2) < 0.0);
  let T = (p2 * u1.x + p1 * u2.x) * (sg * 1e6); let Bt = (p2 * u1.y + p1 * u2.y) * (sg * 1e6);
  let tt = dot(T, T); let bb = dot(Bt, Bt);
  if (tt < 1e-24 || bb < 1e-24) { return n; }
  let z = sqrt(max(1.0 - dot(t, t), 0.05));
  return norm_safe(T * inverseSqrt(tt) * t.x + Bt * inverseSqrt(bb) * t.y + n * z);
}
`;

const BLADE =
  TABLE +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let u1 = dpdx(si.uv); let u2 = dpdy(si.uv);
  let m1 = dot(u1, u1) * 4194304.0; let m2 = dot(u2, u2) * 4194304.0;
  let lod = 0.5 * log2(max(max(min(m1, m2), max(m1, m2) * 0.0156), 1e-6));
  let c = textureSampleGrad(matTex0, anisoSamp, si.uv, u1, u2);
  let d1 = dpdx(si.wp); let d2 = dpdy(si.wp);
  let q = textureSampleGrad(matTex1, anisoSamp, si.uv, u1, u2);

  let id = clamp(i32(floor(si.extra.x + 0.005)), 0, 7);
  let dmg = clamp(si.extra.x - f32(id), 0.0, 1.0);
  let V = bladeVar(id);
  let tTop = V.top; let tG = V.g; let tO = V.o; let tT = V.t; let rc = V.rc; let ms = V.ms;
  let under = !si.front;
  let rnd = fract(fract(si.extra.z) + si.iparams.y * 0.618);
  let tag = floor(si.extra.z + 0.0001);
  let prn = fract((tag - 32.0 * floor(tag / 32.0)) * 0.0313725 * 7.0 + si.iparams.y * 0.731 + 0.137);
  let age = clamp(si.extra.y, 0.0, 1.0) - 0.45;      //
  let old = saturate(age * 1.8); let young = saturate(-age * 2.2);

  //
  let h1 = fract(rnd * 13.7) - 0.5; let h2 = fract(rnd * 5.31 + 0.17) - 0.5;
  let drift = vec3f(1.0 + h1 * 0.22 + h2 * 0.14 + (prn - 0.5) * 0.08, 1.0 + h1 * 0.18 + (prn - 0.5) * 0.04, 1.0 + h1 * 0.08 - h2 * 0.16)
    * (vec3f(1.0) + young * vec3f(0.2, 0.15, -0.03) + old * vec3f(0.02, -0.05, -0.04));
  let tint = max(si.col.rgb, vec3f(0.0)) * drift;

  var alb = select(c.rgb, max(c.rgb * tG.rgb + tO.rgb, vec3f(0.0)), under) * tint;
  let tr = max(q.b * q.b * 2.5, 0.02);
  var T = tT.rgb * vec3f(pow(tr, tG.w), tr, pow(tr, tO.w)) * tint * (1.0 + young * vec3f(0.2, 0.15, 0.3)) * (clamp(si.extra.w, 0.0, 3.0) * (1.0 - 0.15 * old + 0.2 * (fract(rnd * 3.9) - 0.5)));

  var dead = 0.0;
  let lp = clamp((si.uv - rc.xy) / rc.zw, vec2f(0.0), vec2f(1.0));
  let along = 1.0 - lp.y; let across = abs(lp.x * 2.0 - 1.0);
  if (dmg > 0.02) {
    let o = vec2f(rnd * 3.1, rnd * 1.7);
    let nz = tnoise4(lp * vec2f(0.035, 0.045) + o);
    let e = max(along * along * along, across * across * across * 0.85);
    let w = e * (0.3 + dmg * 1.1) + (nz.r - 0.5) * 0.7 + (q.a - 0.5) * 0.25 - (1.0 - dmg) * 0.6;
    dead = select(smoothstep(0.62, 0.68, w), 1.0, dmg > 0.95);
    let halo = smoothstep(0.42, 0.64, w) * (1.0 - dead);
    alb = mix(alb, vec3f(0.13, 0.115, 0.028), halo * 0.4);
    let brown = vec3f(0.105, 0.07, 0.038) * (0.45 + 0.35 * tr + 0.4 * (nz.g - 0.5));
    alb = mix(alb, brown, dead);
    T = mix(T, vec3f(0.045, 0.028, 0.012) * tr, dead);
  }

  let rv = (q.a - 0.5) * ms.w;
  var rough = select(tTop.w + rv, ms.y + rv * 0.6, under) + (fract(rnd * 7.13) - 0.5) * 0.06 + old * 0.06;
  rough = mix(rough, max(rough, 0.52), saturate((lod - 1.5) / 3.0));
  rough = mix(rough, 0.8, dead);
  let wet = select(saturate(si.iparams.z), 0.0, under);
  rough = mix(rough, 0.3, wet * 0.7);

  let tn = (q.rg * 2.0 - 1.0) * 0.8000 * select(1.0, -0.9, under);
  s.albedo = alb;
  s.transmission = max(T, vec3f(1e-4));
  s.transFwd = tT.w * (0.8 + 0.4 * saturate(tr * 0.7));
  s.roughness = clamp(rough, 0.25, 0.95);
  s.specular = ms.x * select(1.0 - rv * 1.2, 0.5, under) * (1.0 - 0.75 * dead);
  s.ao = si.col.a * 0.93;
  s.n = bladeNormal(si.n, d1, d2, u1, u2, tn);
  return s;
}
`;

async function pack(d, files, expr, fmt) {
  const U = GPUTextureUsage;
  const src = await Promise.all(
    files.map(async (f) => {
      const r = await fetch(new URL(`../../assets/materials/${f}`, import.meta.url));
      if (!r.ok) throw new Error('missing ' + f);
      const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const t = tex(d, b.width, b.height, 'rgba8unorm', U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
      d.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [b.width, b.height]);
      d.queue.onSubmittedWorkDone().then(() => b.close());
      return t;
    }),
  );
  const { width: w, height: h } = src[0],
    t = tex(d, w, h, fmt, U.TEXTURE_BINDING | U.RENDER_ATTACHMENT, {
      mips: Math.floor(Math.log2(Math.max(w, h))) + 1,
      label: 'blades',
    });
  const p = fullscreenPipeline(
    d,
    files.map((_, i) => `@group(0) @binding(${i}) var q${i}: texture_2d<f32>;`).join('\n') +
      `
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let p = vec2i(i.pos.xy); ${files.map((_, i) => `let t${i} = textureLoad(q${i}, p, 0);`).join(' ')} return ${expr}; }`,
    fmt,
    { label: 'bladePack' },
  );
  const bg = d.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: src.map((x, binding) => ({ binding, resource: x.createView() })),
  });
  const e = d.createCommandEncoder(),
    q = e.beginRenderPass({
      colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
    });
  q.setPipeline(p);
  q.setBindGroup(0, bg);
  q.draw(3);
  q.end();
  d.queue.submit([e.finish()]);
  mipGenerator(d)(t, fmt);
  d.queue.onSubmittedWorkDone().then(() => src.forEach((x) => x.destroy()));
  return t;
}

export function bladeMaterial(detail) {
  return {
    kind: 'custom',
    name: 'blade',
    wgsl: BLADE,
    tex0: detail,
    tex1: detail,
    doubleSided: true,
    noMerge: true,
    translucentShadow: true,
    giMode: 'foliage',
  };
}

export async function prepareBlades(parts, engine) {
  let any = false;
  for (const p of parts)
    if (p.mat === 'blade' || p.mat === 'bladecut') {
      p.mat = 'blade';
      any = true;
    }
  if (!any) return parts;
  const d = engine.device,
    dec = 'select(pow((t0.rgb + 0.055) / 1.055, vec3f(2.4)), t0.rgb / 12.92, t0.rgb <= vec3f(0.04045))';
  const [tex0, tex1] = await Promise.all([
    pack(d, ['blades_c.jpg'], `vec4f(${dec}, 1.0)`, 'rgba8unorm-srgb'),
    pack(d, ['blades_n.jpg', 'blades_r.jpg'], 'vec4f(t0.rgb, t1.r)', 'rgba8unorm'),
  ]);
  engine.mats.blade = engine.mats.bladecut = { ...engine.mats.blade, tex0, tex1 };
  return parts;
}
