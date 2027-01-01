export async function makeMipper(g) {
  const mk = (fmt) =>
    g.compute(
      'engine/mip' + fmt,
      `@in tex src; @out tex dst: ${fmt};
  @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; } let p = vec2i(id.xy) * 2;
  textureStore(dst, id.xy, 0.25 * (textureLoad(src, p, 0) + textureLoad(src, p + vec2i(1, 0), 0) + textureLoad(src, p + vec2i(0, 1), 0) + textureLoad(src, p + vec2i(1, 1), 0))); }`,
    );
  const P = {
    rgba8unorm: await mk('rgba8unorm'),
    rgba16float: await mk('rgba16float'),
    r32float: await mk('r32float'),
  };
  return (t) =>
    g.run((e) => {
      const c = e.beginComputePass();
      const p = P[t.format];
      c.setPipeline(p.pipe);
      for (let m = 1; m < t.mips; m++) {
        c.setBindGroup(0, p.bind({ src: t.mip(m - 1), dst: t.mip(m) }));
        const s = Math.ceil(Math.max(1, t.w >> m) / 8),
          s2 = Math.ceil(Math.max(1, t.h >> m) / 8);
        c.dispatchWorkgroups(s, s2);
      }
      c.end();
    });
}

export async function buildNoise(g) {
  const S = 1024;
  const det = g.tex(S, S, 'rgba8unorm', { mips: 11 });
  const gen = await g.compute(
    'engine/noise',
    `@out tex o: rgba8unorm;
  fn rock(uv: vec2f) -> vec4f {
    let w = vec2f(fbmT(uv * 8.0, 8, 4), fbmT(uv * 8.0 + 5.0, 8, 4));
    let a = worley(uv * 8.0 + w * 0.9, 8); let b = worley(uv * 24.0 + w * 2.0, 24);
    let c = worley(uv * 64.0 + w * 3.0, 64);
    let r = 1.0 - abs(fbmT(uv * 6.0 + w, 6, 6)) * 2.0;
    let h = (1.0 - a.x) * 0.35 + a.z * 0.2 * smoothstep(0.0, 0.2, a.y - a.x) + (1.0 - b.x) * 0.25 + (1.0 - c.x) * 0.12 + r * 0.3;
    let grit = (1.0 - smoothstep(0.1, 0.7, c.x)) * (0.5 + 0.5 * c.z) * 0.6 + vnoise(uv * 256.0, 256) * 0.25 + (1.0 - b.x) * 0.25;
    return vec4f(h * 0.8, grit, sat(fbmT(uv * 4.0 + 11.0, 4, 7) * 1.3 + 0.5), sat((a.y - a.x) * 1.5));
  }
  @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { textureStore(o, id.xy, rock((vec2f(id.xy) + 0.5) / ${S}.0)); }`,
  );
  g.dispatch(gen, { o: det }, S / 8, S / 8);
  g.mips(det);
  return det;
}

export async function buildNoise3(g) {
  const V = 96;
  const vol = g.tex(V, V, 'rgba8unorm', { d3: V });
  const vg = await g.compute(
    'engine/noise3',
    `@out tex3 o: rgba8unorm;
  fn w3(i: vec3i, per: i32) -> vec3i { return ((i % per) + per) % per; }
  fn pn(p: vec3f, per: i32) -> f32 {
    let i = vec3i(floor(p)); let fr = fract(p); let u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
    var acc = array<f32, 8>();
    for (var k = 0; k < 8; k++) {
      let o3 = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let gr = normalize(h33(w3(i + o3, per)) * 2.0 - 1.0 + 1e-3);
      acc[k] = dot(gr, fr - vec3f(o3));
    }
    return mix(mix(mix(acc[0], acc[1], u.x), mix(acc[2], acc[3], u.x), u.y), mix(mix(acc[4], acc[5], u.x), mix(acc[6], acc[7], u.x), u.y), u.z);
    }
  fn wo(p: vec3f, per: i32) -> f32 { let i = vec3i(floor(p)); let fr = fract(p); var m = 1.0;
    for (var z = -1; z <= 1; z++) {
      for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
          let q = vec3i(x, y, z); let r = vec3f(q) + h33(w3(i + q, per)) - fr; m = min(m, dot(r, r));
        }
      }
    }
    return 1.0 - sqrt(m);
    }
  @compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
    let uv = (vec3f(id) + 0.5) / ${V}.0;
    let P = pn(uv * 4.0, 4) * 0.55 + pn(uv * 8.0, 8) * 0.3 + pn(uv * 16.0, 16) * 0.15;
    let w4 = wo(uv * 4.0, 4) * 0.62 + wo(uv * 8.0, 8) * 0.26 + wo(uv * 16.0, 16) * 0.12;
    let w8 = wo(uv * 8.0, 8) * 0.65 + wo(uv * 16.0, 16) * 0.35;
    let w16 = wo(uv * 16.0, 16) * 0.7 + wo(uv * 32.0, 32) * 0.3;
    let p01 = sat(P * 1.3 + 0.5);
    textureStore(o, id, vec4f(sat(p01 * 0.6 + w4 * 0.75 - 0.2), w8, w16, sat(pn(uv * 6.0 + 2.0, 6) * 1.1 + pn(uv * 12.0, 12) * 0.5 + 0.5))); }`,
  );
  g.dispatch(vg, { o: vol }, V / 4, V / 4, V / 4);
  return vol;
}
