import { META } from './meta.js';
import { surfCode } from './surf.js';
import { GLASS } from './glass.js';
import { SHADE } from './shade.js';
import { compose } from './compose.js';

export const knobs = [1, 1, 1, 1];

const N = 1024;

const BUILD = /* wgsl */ `
@group(0) @binding(0) var hgt: texture_2d<f32>;
@group(0) @binding(1) var dat: texture_2d<f32>;
@group(0) @binding(2) var aux: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(4) var<storage, read> K: array<vec4f>;
fn H(p: vec2i, l: i32) -> f32 { let q = p & vec2i(1023); return textureLoad(hgt, vec2i(q.x, q.y + l * 1024), 0).r; }
fn X(p: vec2i, l: i32) -> vec4f { let q = p & vec2i(511); return textureLoad(aux, vec2i(q.x, q.y + l * 512), 0); }
fn XS(p: vec2i, l: i32) -> vec4f {
  let f = (vec2f(p) + 0.5) * 0.5 - 0.5; let i = vec2i(floor(f)); let t = f - floor(f);
  return mix(mix(X(i, l), X(i + vec2i(1, 0), l), t.x), mix(X(i + vec2i(0, 1), l), X(i + vec2i(1, 1), l), t.x), t.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let l = i32(id.z);
  var o = vec4f(0.5);
  if (l < 6) {
    let k = K[l];
    let h = H(p, l);
    let dx = (H(p + vec2i(1, 0), l) - H(p - vec2i(1, 0), l)) * 0.5 + (H(p + vec2i(1, 1), l) + H(p + vec2i(1, -1), l) - H(p + vec2i(-1, 1), l) - H(p + vec2i(-1, -1), l)) * 0.25;
    let dy = (H(p + vec2i(0, 1), l) - H(p - vec2i(0, 1), l)) * 0.5 + (H(p + vec2i(1, 1), l) + H(p + vec2i(-1, 1), l) - H(p + vec2i(1, -1), l) - H(p + vec2i(-1, -1), l)) * 0.25;
    let n = normalize(vec3f(-dx * 0.5 * k.x, dy * 0.5 * k.x, 1.0));
    var occ = 0.0;
    for (var d = 0; d < 8; d++) {
      let a = (f32(d) + 0.5) * 0.7854; let dir = vec2f(cos(a), sin(a));
      var mx = 0.0; var s = 2.0;
      for (var i = 0; i < 6; i++) {
        mx = max(mx, (H(p + vec2i(round(dir * s)), l) - h) * k.x / s); s *= 1.7; if (s > k.y) { break; }
      }
      occ += mx / sqrt(1.0 + mx * mx);
    }
    o = vec4f(n.xy * 0.5 + 0.5, h, clamp(1.0 - occ / 8.0 * k.z, 0.0, 1.0));
  } else if (l < 11) {
    let j = l - 6; o = vec4f(textureLoad(dat, vec2i(p.x, p.y + j * 1024), 0).rgb, 0.5);
    if (j == 0) { o.a = XS(p, 0).r; }
    if (j == 1) { o.a = XS(p, 1).r; }
    if (j == 2) { o.a = XS(p, 1).g; }
    if (j == 3) { o.a = XS(p, 1).b; }
  } else {
    let q = p / 2;
    let e = XS(p + vec2i(2, 0), 0); let w = XS(p - vec2i(2, 0), 0); let s = XS(p + vec2i(0, 2), 0);
    let n = XS(p - vec2i(0, 2), 0);
    let m = normalize(vec3f(-(e.g - w.g) * 5.0, (s.g - n.g) * 5.0, 1.0));
    let t = normalize(vec3f(-(e.b - w.b) * 6.0, (s.b - n.b) * 6.0, 1.0));
    o = vec4f(m.xy, t.xy) * 0.5 + 0.5;
  }
  textureStore(dst, p, l, o);
}`;

export async function load(env) {
  const dev = env.dev;
  const pipeP = env.compute(BUILD);
  const [col, hgt, dat, aux, rooms, sill, pano] = await Promise.all(
    ['col.jpg', 'hgt.jpg', 'dat.jpg', 'aux.jpg', 'rooms.jpg', 'sill.webp', 'pano.webp'].map((f) =>
      env.image('data/' + f),
    ),
  );
  const put = (tex, img, l, y = 0, w = tex.width, h = tex.height) =>
    dev.queue.copyExternalImageToTexture({ source: img, origin: [0, y] }, { texture: tex, origin: [0, 0, l] }, [w, h]);
  const tmp = (img) => {
    const t = env.array({ width: img.width, height: img.height, data: [img], mips: false });
    return t;
  };
  const nm = META.mats.length;
  const a = env.array({ width: N, layers: nm + 1, format: 'rgba8unorm-srgb' });
  for (let i = 0; i < nm; i++) put(a, col, i, i * N);
  put(a, sill, nm);
  env.mips(a);
  const c = env.array({ width: 384, layers: 12, format: 'rgba8unorm-srgb' });
  for (let i = 0; i < 12; i++) put(c, rooms, i, i * 384);
  env.mips(c);
  const e = env.array({ width: pano.width, height: pano.height, format: 'rgba8unorm-srgb', data: [pano] });
  const b = env.array({ width: N, layers: 12, storage: true });
  const AO = {
    granite: [16, 1.0],
    field: [16, 1.0],
    concrete: [12, 1.2],
    brick: [20, 1.3],
    rubble: [40, 1.5],
    render: [12, 1.0],
  };
  const K = new Float32Array(nm * 4);
  META.mats.forEach((m, i) => K.set([(m.depth / m.m) * N, ...AO[m.n], 0], i * 4));
  const T = [tmp(hgt), tmp(dat), tmp(aux)],
    kb = env.buffer(K);
  env.dispatch(
    await pipeP,
    [...T.map((t) => t.createView()), b.createView({ dimension: '2d-array', mipLevelCount: 1 }), kb],
    N / 8,
    N / 8,
    12,
  );
  env.mips(b);
  dev.queue.onSubmittedWorkDone().then(() => {
    T.forEach((t) => t.destroy());
    kb.destroy();
  });
  for (const i of [col, hgt, dat, aux, rooms, sill, pano]) i.close && i.close();
  const data = [];
  for (const m of META.mats) data.push(...m.mean, 1 / m.m);
  for (const m of META.mats) data.push(m.depth, 0, 0, 0);
  compose(env, data);
  return { a, b, c, e, data };
}

export const wgsl = surfCode(!!META.mats[0].shared) + GLASS + SHADE;
