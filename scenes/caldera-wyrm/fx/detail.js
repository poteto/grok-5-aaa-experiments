export const DETN = 128;
export async function buildDetail(E) {
  const g = E.g,
    V = DETN,
    t = g.tex(V, V, 'rgba8unorm', { d3: V, mips: 4 });
  const p = await E.compute(
    'detail',
    `@out tex3 o: rgba8unorm; struct Z0 { z: vec4u }; @in uniform z0: Z0;
fn w3(i: vec3i, per: i32) -> vec3i { return ((i % per) + per) % per; }
fn pn(p: vec3f, per: i32) -> f32 {
  let i = vec3i(floor(p)); let fr = fract(p); let u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
  var acc = array<f32, 8>();
  for (var k = 0; k < 8; k++) {
    let o3 = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let gr = normalize(h33(w3(i + o3, per) + per * 131) * 2.0 - 1.0 + 1e-3); acc[k] = dot(gr, fr - vec3f(o3));
  }
  return mix(mix(mix(acc[0], acc[1], u.x), mix(acc[2], acc[3], u.x), u.y), mix(mix(acc[4], acc[5], u.x), mix(acc[6], acc[7], u.x), u.y), u.z);
  }
fn wo(p: vec3f, per: i32) -> f32 { let i = vec3i(floor(p)); let fr = fract(p); var m = 4.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let q = vec3i(x, y, z); let hh = h33(w3(i + q, per) + 77);
    let r = vec3f(q) + hh - fr; m = min(m, dot(r, r) / (0.5 + hh.z)); } } } return m; }
fn fb(uv: vec3f, per: i32, n: i32) -> f32 {
  var s = 0.0; var a = 1.0; var q = per;
  for (var i = 0; i < 4; i++) {
    if i >= n { break; } s += a * pn(uv * f32(q), q); q *= 2; a *= 0.55;
  }
  return s;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid + z0.z.xyz;
  let uv = (vec3f(id) + 0.5) / ${V}.0;
  let wp = vec3f(fb(uv, 3, 2), fb(uv + 0.31, 3, 2), fb(uv + 0.67, 3, 2));
  let w = uv + wp * 0.08;
  let base = fb(w, 4, 4);
  let bil = sat(1.0 - sqrt(wo(w * 4.0, 4))) * 0.6 + sat(1.0 - sqrt(wo(w * 9.0, 9))) * 0.4;
  let ab = abs(pn(w * 5.0 + 1.3, 5)) * 0.6 + abs(pn(w * 10.0 + 1.3, 10)) * 0.4;
  let r = sat(0.5 + base * 0.6 + (bil - 0.4) * 1.0 + (ab - 0.16) * 0.8);
  let fine = sat(0.5 + fb(uv + wp * 0.2 + 0.13, 8, 3) * 1.3 + (0.6 - sqrt(wo(w * 14.0, 14))) * 0.35);
  textureStore(o, id, vec4f(r, fine, sat(wp.x * 1.6 + 0.5), sat(wp.y * 1.6 + 0.5)));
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

export async function buildLobes(E) {
  const g = E.g,
    V = DETN,
    t = g.tex(V, V, 'rgba8unorm', { d3: V, mips: 4 });
  const p = await E.compute(
    'lobes',
    `@out tex3 o: rgba8unorm; struct Z0 { z: vec4u }; @in uniform z0: Z0;
fn w3(i: vec3i, per: i32) -> vec3i { return ((i % per) + per) % per; }
fn pn(p: vec3f, per: i32) -> f32 {
  let i = vec3i(floor(p)); let fr = fract(p); let u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
  var acc = array<f32, 8>();
  for (var k = 0; k < 8; k++) {
    let o3 = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let gr = normalize(h33(w3(i + o3, per) + per * 57) * 2.0 - 1.0 + 1e-3); acc[k] = dot(gr, fr - vec3f(o3));
  }
  return mix(mix(mix(acc[0], acc[1], u.x), mix(acc[2], acc[3], u.x), u.y), mix(mix(acc[4], acc[5], u.x), mix(acc[6], acc[7], u.x), u.y), u.z);
  }
fn lobe(uv: vec3f, per: i32, sd: i32) -> f32 {
  let p = uv * f32(per); let i = vec3i(floor(p)); let fr = fract(p); var m = -2.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let q = vec3i(x, y, z); let c = w3(i + q, per) + sd * 311; let hh = h33(c); let s = h33(c + 1013).x;
    let d = (0.5 + 0.55 * s) - length(vec3f(q) + 0.15 + 0.7 * hh - fr);
    let k = 0.18; let hb = sat(0.5 + 0.5 * (d - m) / k); m = mix(m, d, hb) + k * hb * (1.0 - hb); } } } return m; }
fn lobes(w: vec3f, sd: i32) -> f32 {
  return lobe(w, 5, sd) * 0.7 + lobe(w, 10, sd + 1) * 0.5 + lobe(w, 20, sd + 2) * 0.3;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid + z0.z.xyz;
  let uv = (vec3f(id) + 0.5) / ${V}.0;
  let wp = vec3f(pn(uv * 4.0, 4), pn(uv * 4.0 + 1.31, 4), pn(uv * 4.0 + 2.67, 4));
  let w = uv + wp * 0.07;
  textureStore(o, id, vec4f(sat(0.5 + (lobes(w, 1) - 0.49) * 1.1), sat(0.5 + (pn(w * 8.0 + 1.3, 8) + 0.55 * pn(w * 16.0 + 2.6, 16) + 0.3 * pn(w * 32.0 + 5.2, 32)) * 1.1 + (lobe(w, 14, 9) - 0.32) * 0.35), 0.5, 0.5));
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
