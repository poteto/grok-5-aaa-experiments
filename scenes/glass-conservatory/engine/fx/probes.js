import { tex } from '../gpu.js';
import { lookAt } from '../math.js';
import { pass, ubuf, target } from './util.js';

export const OCT = /* wgsl */ `
fn octEnc(d: vec3f) -> vec2f { let p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  let q = select((1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), p, d.y >= 0.0);
  return q * 0.5 + 0.5;
}
fn octDec(uv: vec2f) -> vec3f { let p = uv * 2.0 - 1.0; var d = vec3f(p.x, 1.0 - abs(p.x) - abs(p.y), p.y);
  if (d.y < 0.0) {
    let q = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); d.x = q.x; d.z = q.y;
  }
  return normalize(d);
}
`;

const FACES = [
  [
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
  ],
];

export async function captureProbes(
  r,
  points,
  { size = 1024, face = 512, gain = 0.94, max = 60, near = 0.08, farNear = 0 } = {},
) {
  const d = r.device,
    np = points.length,
    n = farNear ? np * 2 : np,
    mips = 5;
  const fmt = d.features.has('rg11b10ufloat-renderable') ? 'rg11b10ufloat' : 'rgba16float';
  const C = tex(d, size, size, fmt, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
    depth: n,
    mips,
  });
  const D = tex(d, size, size, 'r16float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
    depth: n,
  });
  const faces = target(d, face, face, 'rgba16float', { depth: 6 });
  faces.v = faces.createView({ dimension: '2d-array' });
  const gather = pass(
    r,
    'fxProbeGather',
    ['u:M:array<vec4f, 18>', 'a:src', 'm:sm'],
    OCT +
      `
struct O { @location(0) c: vec4f, @location(1) z: vec4f };
@fragment fn fs(i: FSOut) -> O { let dd = octDec(i.uv); var o: O;
  for (var f = 0; f < 6; f++) { let zf = -dot(M[f * 3 + 2].xyz, dd); if (zf < 0.5) { continue; }
    let q = vec2f(dot(M[f * 3].xyz, dd), dot(M[f * 3 + 1].xyz, dd)) / zf; if (any(abs(q) > vec2f(1.0001))) { continue; }
    let uv = q * vec2f(0.5, -0.5) + 0.5; let s = textureSampleLevel(src, sm, uv, f, 0.0);
    let dim = vec2f(textureDimensions(src)); let z = textureLoad(src, vec2i(clamp(uv * dim, vec2f(0.0), dim - 1.0)), f, 0).a;
    // captures skip near-field occlusion, so trim them slightly
    o.c = vec4f(min(s.rgb * ${gain.toFixed(3)}, vec3f(${max.toFixed(1)})), 1.0); o.z = vec4f(min(select(z, 200.0, z <= 0.0 || z > 200.0) / zf, 100.0)); break; }
  return o; }`,
    { frame: false, fmt: [fmt, 'r16float'] },
  );
  const down = pass(
    r,
    'fxDown',
    ['t:src', 'm:sm'],
    `@fragment fn fs(i: FSOut) -> @location(0) vec4f { let e = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    c += textureSampleLevel(src, sm, i.uv + e * vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - e, 0.0).rgb * 0.25;
  }
  return vec4f(c, 1.0);
}`,
    { frame: false, fmt },
  );
  await Promise.all([gather.ready, down.ready]);
  const mb = ubuf(d, 18 * 16),
    M = new Float32Array(72);
  const lay = (t, l, m = 0) =>
    t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
  const gbg = gather.bind([mb, faces, r.linSamp]);
  for (let i = 0; i < n; i++) {
    const c = points[i % np],
      nr = i < np ? near : farNear;
    for (let f = 0; f < 6; f++) {
      const tg = c.map((v, k) => v + FACES[f][0][k]);
      r.renderView({
        position: c,
        target: tg,
        up: FACES[f][1],
        fovY: Math.PI / 2,
        near: nr,
        w: face,
        h: face,
        out: lay(faces, f),
      });
      const V = lookAt(c, tg, FACES[f][1]);
      for (let a = 0; a < 3; a++) M.set([V[a], V[4 + a], V[8 + a], 0], (f * 3 + a) * 4);
      if (f === 2) await d.queue.onSubmittedWorkDone();
    }
    const enc = d.createCommandEncoder();
    d.queue.writeBuffer(mb, 0, M);
    gather.run(enc, gbg, [lay(C, i), lay(D, i)]);
    for (let m = 1; m < mips; m++) down.run(enc, [lay(C, i, m - 1), r.linSamp], lay(C, i, m));
    d.queue.submit([enc.finish()]);
    await d.queue.onSubmittedWorkDone();
  }
  faces.destroy();
  mb.destroy();
  return {
    C,
    D,
    cv: C.createView({ dimension: '2d-array' }),
    dv: D.createView({ dimension: '2d-array' }),
    points,
    dispose() {
      C.destroy();
      D.destroy();
    },
  };
}
