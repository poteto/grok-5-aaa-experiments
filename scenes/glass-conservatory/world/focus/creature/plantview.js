import { fullscreenPipeline, tex, mipGenerator } from '../../../engine/gpu.js';
import { DENTS } from './kit/core.js';

const VERT = /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let nb = u32(inst.params.x); let o = select(1u, ${1 + DENTS}u + nb, vPrev > 0.5);
  var p = v.pos; var n0 = v.nrm;
  vVary = vec4f(v.pos, v.wind.x);
  if (v.wind.w > 0.0) {
    for (var k = 0u; k < ${DENTS}u; k++) { let D = instances[o + nb + k]; let r = D.m0.w;
      if (r > 0.0) {
        let e = v.pos - D.m0.xyz; let q = length(e) / r;
        if (q < 1.0) {
          let w = 1.0 - q * q; p += D.m1.xyz * (w * w * v.wind.w);
          let g = e * (-4.0 * w * v.wind.w / (r * r)); n0 -= (g - v.nrm * dot(g, v.nrm)) * dot(D.m1.xyz, v.nrm);
        }
      }
    }
  }
  let A = instances[o + u32(v.wind.x)]; let B = instances[o + u32(v.wind.y)];
  if (vPrev < 0.5) { vN = normalize(mix(instXformDir(B, n0), instXformDir(A, n0), v.wind.z)); }
  return mix(instXform(B, p), instXform(A, p), v.wind.z);
}`;

const FRAG = /* wgsl */ `
fn crtNormal(n: vec3f, d1: vec3f, d2: vec3f, u1: vec2f, u2: vec2f, t: vec2f) -> vec3f {
  let p2 = cross(d2, n); let p1 = cross(n, d1);
  let sg = select(1.0, -1.0, dot(d1, p2) < 0.0);
  let T = (p2 * u1.x + p1 * u2.x) * (sg * 1e6); let Bt = (p2 * u1.y + p1 * u2.y) * (sg * 1e6);
  let tt = dot(T, T); let bb = dot(Bt, Bt);
  if (tt < 1e-24 || bb < 1e-24) { return n; }
  return norm_safe(T * inverseSqrt(tt) * t.x + Bt * inverseSqrt(bb) * t.y + n * sqrt(max(1.0 - dot(t, t), 0.05)));
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let u1 = dpdx(si.uv); let u2 = dpdy(si.uv); let d1 = dpdx(si.wp); let d2 = dpdy(si.wp);
  var c = textureSampleGrad(matTex0, anisoSamp, si.uv, u1, u2).rgb;
  var q = textureSampleGrad(matTex1, anisoSamp, si.uv, u1, u2).rgb;
  if (M.p[0].x < 0.5) { c = vec3f(1.0); q = vec3f(0.5, 0.5, 0.5); }
  let kind = i32(si.extra.z + 0.5); let under = !si.front;
  var alb = c * si.col.rgb; var tn = (q.rg * 2.0 - 1.0) * M.p[1].x;
  let tr = q.b * 2.0 * si.extra.y * M.p[0].w;
  s.ao = si.col.a; s.roughness = clamp(si.extra.x, 0.2, 0.95);
  if (kind == 0) {
    alb *= M.p[0].y;
    let green = saturate((alb.g - alb.r) / max(alb.g, 1e-3) * 2.5);
    var T = alb * mix(vec3f(1.0, 0.9, 0.6), vec3f(1.35, 1.2, 0.45), green) * tr * 0.8;
    if (under) { alb = alb * vec3f(1.25, 1.2, 1.3) + vec3f(0.006, 0.008, 0.006); tn *= -0.8; }
    s.transmission = max(T, vec3f(1e-4)); s.transFwd = 0.2;
    s.specular = 0.46; s.roughness = select(clamp(si.extra.x + M.p[1].y, 0.3, 0.9), max(si.extra.x, 0.62), under);
    s.model = vec4f(select(M.p[1].z + si.extra.w, 0.0, under), -0.2, green * 0.8, 10.0);
    s.aux = vec4f(select(M.p[1].w, 0.6, under), 0.0, green, 0.0);
    s.aux.w = M.p[2].x;
  } else if (kind == 1) {
    alb *= M.p[0].z;
    let vr = M.p[2].y;
    if (vr > 0.0) {
      let q3 = gVary.xyz * 95.0; let cell = floor(q3 + 0.35 * sin(q3.yzx * 0.7));
      let h1 = fract(sin(dot(cell, vec3f(12.9898, 78.233, 37.719))) * 43758.5453); let h2 = fract(h1 * 57.31 + 0.13);
      let lum = dot(alb, vec3f(0.3, 0.6, 0.1));
      var a2 = mix(alb, vec3f(lum) * vec3f(1.25, 0.9, 0.95), 0.35 * h2 * vr);
      a2 *= mix(vec3f(1.0), vec3f(1.0, 1.25, 0.8), (1.0 - h2) * vr * 0.6) * mix(1.0, 0.72 + 0.5 * h1, vr);
      alb = a2 * mix(1.0, 0.55 + 0.6 * si.col.a, vr); s.ao = mix(s.ao, s.ao * s.ao * 1.1, vr);
    }
    let mx = max(max(alb.r, alb.g), max(alb.b, 1e-3));
    s.transmission = max(alb * mix(vec3f(1.0), alb / mx, 0.5) * tr * 0.8, vec3f(1e-4)); s.transFwd = 0.25;
    s.specular = 0.25; s.sheen = 0.25 + si.extra.w * 0.5; s.roughness = max(s.roughness, 0.5);
    if (under) { tn *= -0.8; }
  } else if (kind == 2) {
    s.n = select(-si.n, si.n, si.front); ssvGeoN = s.n; s.specular = 0.35; s.sheen = si.extra.w * 0.5;
    s.transmission = alb * vec3f(0.4, 0.45, 0.15) * min(tr, 1.0) + vec3f(1e-4);
  } else { s.specular = 0.4; s.sheen = si.extra.w * 0.5; }
  s.albedo = min(alb, vec3f(0.9));
  s.n = crtNormal(s.n, d1, d2, u1, u2, tn);
  return s;
}`;

async function bitmap(file) {
  const r = await fetch(new URL(`../../../assets/focus/creature/${file}`, import.meta.url));
  if (!r.ok) throw new Error('missing ' + file);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

export function texAhead(atlas, n = 1) {
  if (atlas)
    for (const f of [atlas.color, atlas.data])
      for (let i = 0; i < n; i++) later('crtp:' + f + ':' + i, () => bitmap(f));
}
const takeBitmap = (f) => {
  for (let i = 0; i < 4; i++) if (held('crtp:' + f + ':' + i)) return take('crtp:' + f + ':' + i, () => bitmap(f));
  return bitmap(f);
};
export async function loadTex(d, file, srgb) {
  const U = GPUTextureUsage,
    b = await takeBitmap(file);
  const src = tex(d, b.width, b.height, 'rgba8unorm', U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
  d.queue.copyExternalImageToTexture({ source: b }, { texture: src }, [b.width, b.height]);
  const fmt = srgb ? 'rgba8unorm-srgb' : 'rgba8unorm';
  const t = tex(d, b.width, b.height, fmt, U.TEXTURE_BINDING | U.RENDER_ATTACHMENT, {
    mips: Math.floor(Math.log2(Math.max(b.width, b.height))) + 1,
    label: file,
  });
  const e1 = srgb ? 'select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045))' : 'c';
  const p = fullscreenPipeline(
    d,
    `@group(0) @binding(0) var q: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let c = textureLoad(q, vec2i(i.pos.xy), 0).rgb; return vec4f(${e1}, 1.0); }`,
    fmt,
    { label: 'crtPack' },
  );
  const bg = d.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: src.createView() }],
  });
  const e = d.createCommandEncoder(),
    ps = e.beginRenderPass({
      colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
    });
  ps.setPipeline(p);
  ps.setBindGroup(0, bg);
  ps.draw(3);
  ps.end();
  d.queue.submit([e.finish()]);
  mipGenerator(d)(t, fmt);
  d.queue.onSubmittedWorkDone().then(() => {
    src.destroy();
    b.close();
  });
  return t;
}

const shared = new WeakMap();
function shareTex(d, file, srgb) {
  let M = shared.get(d);
  if (!M) shared.set(d, (M = new Map()));
  const k = (srgb ? 's:' : 'l:') + file;
  let e = M.get(k);
  if (!e) {
    M.set(k, (e = { n: 0 }));
    const mine = e;
    e.p = loadTex(d, file, srgb).then(
      (t) => (mine.t = t),
      (err) => {
        M.delete(k);
        throw err;
      },
    );
  }
  e.n++;
  return e.p.then((t) => ({
    t,
    free() {
      if (--e.n === 0) {
        M.delete(k);
        t.destroy();
      }
    },
  }));
}

export async function plantView(engine, plant, S, look = {}) {
  const d = engine.device,
    nb = plant.bones.length,
    per = (nb + DENTS) * 16,
    arr = new Float32Array(16 + 2 * per);
  arr.set([...S.M, nb, 0, 0, 0]);
  let held2 = plant.atlas
    ? await Promise.all([shareTex(d, plant.atlas.color, true), shareTex(d, plant.atlas.data, false)])
    : [];
  const [tex0, tex1] = held2.map((h) => h.t);
  const p2 = new Array(16).fill(0);
  p2[15] = 1;
  p2[0] = look.dry ?? 0.8;
  p2[1] = look.vary ?? 0;
  const write = (k, M, dents) => {
    const W = S.M,
      base = 16 + k * per;
    for (let i = 0; i < nb; i++) {
      const o = base + i * 16,
        m = i * 12;
      for (let r = 0; r < 12; r += 4) {
        const a = W[r],
          b = W[r + 1],
          c = W[r + 2];
        arr[o + r] = a * M[m] + b * M[m + 4] + c * M[m + 8];
        arr[o + r + 1] = a * M[m + 1] + b * M[m + 5] + c * M[m + 9];
        arr[o + r + 2] = a * M[m + 2] + b * M[m + 6] + c * M[m + 10];
        arr[o + r + 3] = a * M[m + 3] + b * M[m + 7] + c * M[m + 11] + W[r + 3];
      }
    }
    for (let j = 0; j < DENTS; j++)
      for (let q = 0; q < 8; q++) arr[base + (nb + j) * 16 + q] = dents ? dents[j * 8 + q] : 0;
  };
  const I = new Float32Array(nb * 12);
  for (let i = 0; i < nb; i++) {
    I[i * 12] = I[i * 12 + 5] = I[i * 12 + 10] = 1;
  }
  write(0, I);
  write(1, I);
  const obj = engine.addObject({
    name: 'crt-' + plant.name,
    skin: true,
    solid: true,
    dynamic: true,
    noLod: true,
    noGI: true,
    castShadow: false,
    dynShadow: true,
    bounds: { center: [0, -0.3, 0], radius: 1.3 },
    geometry: { ...plant.geometry, wind: plant.skin },
    instances: arr,
    instanceCount: 1,
    material: {
      kind: 'custom',
      name: 'crt-plant',
      wgsl: FRAG,
      vertexWgsl: VERT,
      tex0,
      tex1,
      doubleSided: true,
      noMerge: true,
      translucentShadow: false,
      params: [
        plant.atlas ? 1 : 0,
        look.leaf ?? 0.75,
        look.petal ?? 0.75,
        look.trans ?? 1,
        look.bump ?? 1,
        look.rough ?? 0.05,
        look.sky ?? 0.4,
        look.spec ?? 0.7,
      ],
      params2: p2,
    },
  });
  return {
    obj,
    update(M0, D0, M1, D1) {
      write(0, M0, D0);
      write(1, M1, D1);
      d.queue.writeBuffer(obj.instBuf, 64, arr, 16, 2 * per);
    },
    tune(a) {
      d.queue.writeBuffer(obj.mbuf, 0, new Float32Array(a));
    },
    tune2(a) {
      d.queue.writeBuffer(obj.mbuf, 64, new Float32Array(a));
    },
    dispose() {
      for (const h of held2) h.free();
      held2 = [];
    },
  };
}

import { later, take, held } from '../../../fast/cpu/early.js';
