export const CN = 128;
export async function buildCauli(E) {
  const g = E.g,
    V = CN,
    t = g.tex(V, V, 'rgba8unorm', { d3: V, mips: 5 });
  const p = await E.compute(
    'cauli',
    `@out tex3 o: rgba8unorm; struct Z0 { z: vec4u }; @in uniform z0: Z0;
fn w3(i: vec3i, per: i32) -> vec3i { return ((i % per) + per) % per; }
fn pn(p: vec3f, per: i32) -> f32 {
  let i = vec3i(floor(p)); let fr = fract(p); let u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
  var acc = array<f32, 8>();
  for (var k = 0; k < 8; k++) {
    let o3 = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let gr = normalize(h33(w3(i + o3, per) + per * 91) * 2.0 - 1.0 + 1e-3); acc[k] = dot(gr, fr - vec3f(o3));
  }
  return mix(mix(mix(acc[0], acc[1], u.x), mix(acc[2], acc[3], u.x), u.y), mix(mix(acc[4], acc[5], u.x), mix(acc[6], acc[7], u.x), u.y), u.z);
  }

fn dome(uv: vec3f, per: i32, sd: i32, k: f32) -> f32 {
  let p = uv * f32(per); let i = vec3i(floor(p)); let fr = fract(p); var m = -1.5;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let q = vec3i(x, y, z); let c = w3(i + q, per) + sd * 517; let hh = h33(c); let s = h33(c + 771).x;
    let e = vec3f(q) + 0.2 + 0.6 * hh - fr; let d = (0.6 + 0.45 * s) - sqrt(dot(e, e) + 0.03);
    let hb = sat(0.5 + 0.5 * (d - m) / k); m = mix(m, d, hb) + k * hb * (1.0 - hb); } } } return m; }
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid + z0.z.xyz;
  let uv = (vec3f(id) + 0.5) / ${V}.0;
  let wp = vec3f(pn(uv * 4.0, 4), pn(uv * 4.0 + 1.31, 4), pn(uv * 4.0 + 2.67, 4));
  let w = uv + wp * 0.03;
  let a = dome(w, 4, 1, 0.35) - 0.45; let b = dome(w, 8, 2, 0.35) - 0.45; let c = dome(w, 16, 3, 0.35) - 0.45;
  let n = pn(w * 6.0 + 1.3, 6) + 0.5 * pn(w * 12.0 + 2.6, 12) + 0.25 * pn(w * 24.0 + 5.2, 24);
  textureStore(o, id, vec4f(sat(0.5 + (a + 0.55 * b + 0.3 * c) * 0.9 + n * 0.08), sat(0.5 + a * 1.1), sat(0.5 + n * 1.1), sat(0.5 + (b + 0.5 * c) * 1.0)));
}`,
  );
  const u = g.ubo(16),
    b = p.bind({ o: t, z0: u }),
    Q = E.device.queue;
  for (let z = 0; z < V; z += 32) {
    Q.writeBuffer(u, 0, new Uint32Array([0, 0, z, 0]));
    g.run((e) => {
      const c = e.beginComputePass();
      c.setPipeline(p.pipe);
      c.setBindGroup(0, b);
      c.dispatchWorkgroups(V / 4, V / 4, 8);
      c.end();
    });
    await Q.onSubmittedWorkDone();
  }
  u.destroy();
  return t;
}
