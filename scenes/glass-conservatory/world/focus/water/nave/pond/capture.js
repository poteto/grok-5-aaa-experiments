import { tex } from '../../../../../engine/gpu.js';
import { lookAt } from '../../../../../engine/math.js';
import { pass, ubuf, target } from '../../../../../engine/fx/util.js';

export const SKY_N = 1024,
  SKY_MIPS = 7;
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
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
  ],
];

export async function captureSky(r, c) {
  const d = r.device,
    F = 512,
    U = GPUTextureUsage;
  const T = tex(d, SKY_N, SKY_N, 'rgba16float', U.TEXTURE_BINDING | U.RENDER_ATTACHMENT, {
    depth: 2,
    mips: SKY_MIPS,
    label: 'wtrNaveSky',
  });
  const faces = target(d, F, F, 'rgba16float', { depth: 5 });
  faces.v = faces.createView({ dimension: '2d-array' });
  const lay = (t, l, m = 0) =>
    t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
  const g = pass(
    r,
    'wtrNaveGather',
    ['u:M:array<vec4f, 15>', 'a:src', 'm:sm'],
    `
fn dec(uv: vec2f) -> vec3f { let q = uv * 2.0 - 1.0; let p = vec2f(q.x + q.y, q.x - q.y) * 0.5; return normalize(vec3f(p.x, max(1.0 - abs(p.x) - abs(p.y), 0.0), p.y)); }
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let dd = dec(i.uv); var o = vec4f(0.0, 0.0, 0.0, 30.0);
  for (var f = 0; f < 5; f++) { let zf = -dot(M[f * 3 + 2].xyz, dd); if (zf < 0.5) { continue; }
    let q = vec2f(dot(M[f * 3].xyz, dd), dot(M[f * 3 + 1].xyz, dd)) / zf; if (any(abs(q) > vec2f(1.0001))) { continue; }
    let uv = q * vec2f(0.5, -0.5) + 0.5; let s = textureSampleLevel(src, sm, uv, f, 0.0);
    let dim = vec2f(textureDimensions(src)); let z = textureLoad(src, vec2i(clamp(uv * dim, vec2f(0.0), dim - 1.0)), f, 0).a;
    o = vec4f(min(s.rgb, vec3f(60.0)), min(select(z, 40.0, z <= 0.0) / zf, 40.0)); break; }
  return o; }`,
    { frame: false },
  );
  const down = pass(
    r,
    'wtrNaveDown',
    ['t:src', 'm:sm'],
    `@fragment fn fs(i: FSOut) -> @location(0) vec4f { return textureSampleLevel(src, sm, i.uv, 0.0); }`,
    { frame: false },
  );
  await Promise.all([g.ready, down.ready]);
  if (!g.pipe || !down.pipe) {
    T.destroy();
    faces.destroy();
    return null;
  }
  const M = new Float32Array(60),
    mb = ubuf(d, 240);
  FACES.forEach(([fw, up], i) => {
    const V = lookAt(
      c,
      c.map((v, k) => v + fw[k]),
      up,
    );
    for (let a = 0; a < 3; a++) M.set([V[a], V[4 + a], V[8 + a], 0], (i * 3 + a) * 4);
  });
  d.queue.writeBuffer(mb, 0, M);
  for (let l = 0; l < 2; l++) {
    FACES.forEach(([fw, up], i) =>
      r.renderView({
        position: c,
        target: c.map((v, k) => v + fw[k]),
        up,
        fovY: Math.PI / 2,
        near: l ? 2.2 : 0.25,
        w: F,
        h: F,
        out: lay(faces, i),
      }),
    );
    const enc = d.createCommandEncoder();
    g.run(enc, [mb, faces, r.linSamp], lay(T, l));
    for (let m = 1; m < SKY_MIPS; m++) down.run(enc, [lay(T, l, m - 1), r.linSamp], lay(T, l, m));
    d.queue.submit([enc.finish()]);
    await d.queue.onSubmittedWorkDone();
  }
  faces.destroy();
  mb.destroy();
  r.setExt(30, T.createView({ dimension: '2d-array' }));
  return T;
}
