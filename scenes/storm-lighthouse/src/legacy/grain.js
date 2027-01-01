export const GRAIN = 512;
export const BAKE = /* wgsl */ `
@group(1) @binding(0) var outT: texture_storage_2d<rgba16float, write>;
fn hh(i: vec2i, per: i32, s: u32) -> vec3f { let w = ((i % per) + per) % per; return vec3f(pcg3(vec3u(vec2u(w), s))) / 4294967295.0; }
fn gn(p: vec2f, per: i32, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(normalize(hh(i, per, s).xy - 0.5 + 1e-3), f);
  let b = dot(normalize(hh(i + vec2i(1, 0), per, s).xy - 0.5 + 1e-3), f - vec2f(1, 0));
  let c = dot(normalize(hh(i + vec2i(0, 1), per, s).xy - 0.5 + 1e-3), f - vec2f(0, 1));
  let d = dot(normalize(hh(i + vec2i(1, 1), per, s).xy - 0.5 + 1e-3), f - vec2f(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm(uv: vec2f, per: i32, oct: i32, s: u32) -> f32 {
  var a = 0.5; var r = 0.0; var pr = per;
  for (var i = 0; i < oct; i++) { r += a * gn(uv * f32(pr), pr, s + u32(i)); pr *= 2; a *= 0.62; }
  return r;
}
fn dots(p: vec2f, per: i32, s: u32, rad: f32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); var acc = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = hh(i + o, per, s);
    let c = vec2f(o) + h.xy - f; let r = rad * (0.4 + 1.2 * h.z * h.z);
    acc += exp(-dot(c, c) / (r * r)) * (0.3 + h.z);
  } }
  return acc;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${GRAIN}.0;
  let w = vec2f(fbm(uv, 4, 3, 11u), fbm(uv, 4, 3, 21u));
  let q = uv + w * 0.06;
  let cl = fbm(q, 5, 7, 31u);
  let d1 = dots(q * 24.0, 24, 41u, 0.3); let d2 = dots(q * 56.0, 56, 51u, 0.32); let d3 = dots(uv * 110.0, 110, 61u, 0.35);
  let soft = fbm(uv, 3, 4, 71u);
  textureStore(outT, g.xy, vec4f(saturate(cl * 1.8 + 0.5), saturate((d1 * 0.6 + d2 * 0.6) * (0.7 + cl * 2.0)), saturate(d3 * 0.8), saturate(soft * 1.8 + 0.5)));
}`;

export function getSharedGrain(ctx, kit) {
  const E = ctx.engine;
  if (!E._sharedGrainP) {
    E._sharedGrainP = (async () => {
      const dev = kit.dev,
        T = GPUTextureUsage;
      const Lb = kit.layout(['s2']);
      const pipe = await kit.compute('sharedGrain', BAKE, Lb);
      const tx = dev.createTexture({
        label: 'sharedGrain',
        size: [GRAIN, GRAIN],
        format: 'rgba16float',
        mipLevelCount: 9,
        usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.RENDER_ATTACHMENT,
      });
      const enc = dev.createCommandEncoder(),
        cp = kit.computePass(enc);
      cp.setPipeline(pipe);
      cp.setBindGroup(1, kit.group(Lb, [tx.createView({ baseMipLevel: 0, mipLevelCount: 1 })]));
      cp.dispatchWorkgroups(GRAIN / 8, GRAIN / 8);
      cp.end();
      await E.mipGen.prepare('rgba16float');
      E.mipGen.generate(enc, tx);
      dev.queue.submit([enc.finish()]);
      return tx.createView();
    })();
  }
  return E._sharedGrainP;
}
