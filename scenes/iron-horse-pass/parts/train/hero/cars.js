import { readContainer } from '../container.js';
import { texBinding, decodeImage } from './kit.js';
import { CARS, K, X0, Y1, Z0, AW, AH, FACES } from './carsLayout.js';
import { WEAR } from '../../../lib/wear/switch.js';
import { livery } from '../wear/freight/index.js';
let ready = false;
export const transfer = 'train-cars-light.bin';
const f = (v) => (+v).toFixed(4);
async function upload(dev, imgs) {
  const levels = 9,
    tex = dev.createTexture({
      size: [AW, AH, imgs.length],
      format: 'rgba8unorm',
      mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  imgs.forEach((img, k) => {
    let src = img,
      w = AW,
      h = AH;
    for (let l = 0; l < levels; l++) {
      dev.queue.copyExternalImageToTexture({ source: src }, { texture: tex, mipLevel: l, origin: [0, 0, k] }, [w, h]);
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      const c = new OffscreenCanvas(w, h),
        g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, w, h);
      src = c;
    }
    img.close?.();
  });
  return tex;
}
export async function load(ctx, dev) {
  ready = false;
  const buf = await ctx.loadAsset('train-cars-skin.bin', true);
  if (!buf) return null;
  const S = await readContainer(buf);
  const imgs = await Promise.all(CARS.flatMap((_, i) => [0, 1].map((j) => decodeImage(S(i * 2 + j, Uint8Array)))));
  const a = await upload(
      dev,
      imgs.filter((_, i) => !(i & 1)),
    ),
    b = await upload(
      dev,
      imgs.filter((_, i) => i & 1),
    );
  ready = true;
  return { bindings: [texBinding(26, a), texBinding(27, b)], res: [a, b] };
}
const face = (i) => `vec4f(${FACES[i].map(f).join(', ')})`;
const wood = (o) => ready && o.has(7),
  ore = (o) => ready && o.has(30);
export const help = (o) =>
  !wood(o) && !ore(o)
    ? ''
    : `
@group(1) @binding(26) var hcA: texture_2d_array<f32>;
@group(1) @binding(27) var hcB: texture_2d_array<f32>;
fn hcLayer(v: u32) -> i32 { ${CARS.map((c, i) => `if (v == ${c}u) { return ${i}; }`).join(' ')} return -1; }
// Projects a body point into its face of the atlas. Returns false off the baked faces.
fn hcSkin(s0: Surf, p: vec3f, ln: vec3f, ng: vec3f, R: Bn, layer: i32, px: f32, wp: vec3f, mid: u32, sub: u32) -> Surf {
  var s = s0; let a = abs(ln);
  var q: vec2f; var F: vec4f; var U = vec3f(1, 0, 0); var V = vec3f(0, -1, 0); var k = 1.0;
  if (a.z >= a.x && a.z >= a.y) { q = vec2f(p.x - ${f(X0)}, ${f(Y1)} - p.y); F = select(${face(1)}, ${face(0)}, ln.z > 0.0); k = a.z; }
  else if (a.x >= a.y) { q = vec2f(p.z - ${f(Z0)}, ${f(Y1)} - p.y); F = select(${face(4)}, ${face(3)}, ln.x > 0.0); U = vec3f(0, 0, 1); k = a.x; }
  else {
    if (ln.y < 0.0) { s.albedo *= 0.8; return s; }
    q = vec2f(p.x - ${f(X0)}, p.z - ${f(Z0)}); F = ${face(2)}; V = vec3f(0, 0, 1); k = a.y;
    if (layer == ${CARS.indexOf(4)}) { return s; }
  }
  let t = q * ${f(K)};
  if (any(t < vec2f(0.0)) || any(t > F.zw)) { return s; }
  // anisotropic footprint from the view angle
  let nv = max(abs(dot(ng, normalize(rlCam() - wp))), 0.2);
  let lod = clamp(log2(max(px * ${f(K)} / sqrt(nv), 1.0)), 0.0, 6.0);
  let m = exp2(lod) * 0.5 + 0.5;
  let uv = (F.xy + clamp(t, vec2f(m), F.zw - m)) / vec2f(${f(AW)}, ${f(AH)});
  let A = textureSampleLevel(hcA, smc, uv, layer, lod).rgb;
  let B = textureSampleLevel(hcB, smc, uv, layer, lod).rgb;
  var alb = A * A;${WEAR.freight ? livery(o) : ''}
  // fine fibre for close views
  let fine = 1.0 - smoothstep(0.002, 0.008, px);
  if (fine > 0.0 && mid == 7u) { let g = noise3(vec3f(q.x * 9.0, q.y * 1.2, 0.3)).x + noise3(vec3f(q.x * 1.2, q.y * 9.0, 0.7)).y - 1.0; alb *= 1.0 + g * 0.25 * fine; }
  let sl = (B.xy - 0.5) * 1.33;
  var w = rlXd(R, U * sl.x + V * sl.y); w -= ng * dot(w, ng);
  let wgt = smoothstep(0.5, 0.8, k);
  var o = surf(alb, 0.82, 0.0, normalize(ng - w * 0.8));
  o.f0 = vec3f(0.03); o.gn = ng;
  let gloss = saturate((B.z - 0.6) * 3.0);
  o.rough = mix(0.9, 0.6, gloss); o.ao = mix(0.45, 1.0, saturate(B.z / 0.62)) * mix(1.0, s.ao, 0.3);
  o.fuzz = 0.1;
  o.shade = 1.0 - 0.5 * saturate(1.0 - B.z / 0.6);
  if (wgt < 1.0) { o.n = normalize(mix(ng, o.n, wgt)); }
  return o;
}
fn hcOre(p: vec3f, ln: vec3f, ng: vec3f, R: Bn, tint: vec3f, ao: f32, sub: u32, px: f32) -> Surf {
  let n1 = noise3(p * 0.35); let n2 = noise3(p * 1.7); let n3 = noise3(p * 5.0);
  let fine = 1.0 - smoothstep(0.01, 0.05, px);
  var c = mix(vec3f(0.15, 0.148, 0.148), vec3f(0.18, 0.155, 0.13), smoothstep(0.35, 0.65, n1.x)) * tint;
  c *= 0.8 + 0.4 * n2.y;
  var g = (n2.xyz - 0.5) * 0.5 + (n3.xyz - 0.5) * 0.5 * fine;
  var o = surf(c, 0.85, 0.0, ng);
  if (sub == 0u) {
    // gravel between the lumps
    let cell = noise3(p * 3.1); let cav = smoothstep(0.35, 0.6, cell.w);
    o.albedo = c * mix(0.7, 1.1, mix(0.5, cav, 0.2 + 0.6 * fine)); o.ao = ao * mix(0.6, 1.0, cav);
    g = (cell.xyz - 0.5) * 1.0 * (0.2 + 0.8 * fine);
  } else { o.ao = ao; o.rough = 0.7 + 0.2 * n2.w; }
  var w = rlXd(R, g); w -= ng * dot(w, ng);
  o.n = normalize(ng + w * 0.6); o.f0 = vec3f(0.035);
  return o;
}
`;
export const pre = (o) =>
  !wood(o) && !ore(o)
    ? ''
    : `{
  let hcL = hcLayer(i.bi.y);
  if (hcL >= 0 && i.bi.x == i.bi.z) {
    ${wood(o) ? 'if (mid == 7u || mid == 10u || mid == 13u) { s = hcSkin(s, lp, normalize(i.ln), ng, Rv, hcL, px, i.wp, mid, sub); }' : ''}
    ${ore(o) ? 'if (mid == 30u) { s = hcOre(lp, i.ln, ng, Rv, i.col.rgb, i.col.a, sub, px); }' : ''}
  }
}`;
export const late = (o) => '';
export const light = (o) => '';
export const post = (o) => '';
