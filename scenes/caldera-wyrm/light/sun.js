import { sliced } from './bake.js';
const f = (x) => (+x).toFixed(4);
export const SUN_N = 1024;
const v3 = (m) => `vec3f(${f(m.c[0])}, ${f(m.c[1])}, ${f(m.size)})`;
const K = (L) => `const l_S0 = ${v3(L[0])}; const l_S1 = ${v3(L[1])}; const l_S2 = ${v3(L[2])};`;

export const sunWgsl = (C) => `
//
fn l_cloudAt(p: vec3f) -> vec2f { return p.xz - SUN.xz / max(SUN.y, 0.15) * (p.y - 2400.0); }
const l_STG = vec3f(${C.map(f).join(',')});
fn l_sunRaw(sh: vec4f, y: f32, soft: f32) -> f32 { let w = 0.08 + sh.y * 8.0 + soft; return smoothstep(-w * 0.5, w, y - sh.x); }`;

export const formMaps = `
@in tex l_tForm;

fn l_fTap(uv: vec2f, i: f32) -> vec4f {
  let e = ${f(0.5 / 512)}; let c = clamp(uv, vec2f(e), vec2f(1.0 - e));
  return textureSampleLevel(l_tForm, sLin, vec2f((c.x + i) / 2.0, c.y), 0.0);
}
fn l_formAt(p: vec2f) -> vec4f {
  let u1 = (p - l_S1.xy) / l_S1.z + 0.5; let w1 = l_sW(u1); if (w1 >= 1.0) { return l_fTap(u1, 0.0); }
  let b = l_fTap((p - l_S2.xy) / l_S2.z + 0.5, 1.0);
  if (w1 > 0.0) { return mix(b, l_fTap(u1, 0.0), w1); } return b; }
`;

export const sunMaps = (L) => `@in tex l_tSun; ${K(L)}
fn l_sTap(uv: vec2f, i: f32) -> vec4f {
  let e = ${f(0.5 / SUN_N)}; let c = clamp(uv, vec2f(e), vec2f(1.0 - e));
  return textureSampleLevel(l_tSun, sLin, vec2f((c.x + i) / 3.0, c.y), 0.0);
}
fn l_sW(uv: vec2f) -> f32 { let d = abs(uv - 0.5) * 2.0; return 1.0 - smoothstep(0.85, 0.98, max(d.x, d.y)); }
fn l_shadowAt(p: vec2f) -> vec4f {
  let u0 = (p - l_S0.xy) / l_S0.z + 0.5; let w0 = l_sW(u0); var a = vec4f(0);
  if (w0 > 0.0) { a = l_sTap(u0, 0.0); if (w0 >= 1.0) { return a; } }
  let u1 = (p - l_S1.xy) / l_S1.z + 0.5; let w1 = l_sW(u1); var b = vec4f(0);
  if (w1 < 1.0) { b = l_sTap((p - l_S2.xy) / l_S2.z + 0.5, 2.0); }
  if (w1 > 0.0) { b = mix(b, l_sTap(u1, 1.0), w1); }
  return mix(b, a, w0); }
`;

export async function bakeSun(g, world, L) {
  const P = await g.compute(
    'light/sunbake',
    world +
      K(L) +
      `@in uniform U: vec4f; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2u(id.x, id.y + u32(U.x)); let k = ip.x / ${SUN_N}u; var cell = l_S0; if (k == 1u) { cell = l_S1; }
  if (k == 2u) { cell = l_S2; }
  let p = (vec2f(f32(ip.x % ${SUN_N}u), f32(ip.y)) + 0.5) / ${f(SUN_N)} * cell.z + cell.xy - cell.z * 0.5; let tc = cell.z / ${f(SUN_N)};
  let d = normalize(SUN.xz); let tn = SUN.y / length(SUN.xz); let gr = select(1.035, 1.025, k == 0u);
  var t = select(tc, tc * 1.5, k < 2u); var best = -2000.0; var bt = 0.0; let y0 = l_sh(p, tc);
  for (var i = 0; i < 300; i++) {
    let s = l_sh(p + d * t, max(tc, t * 0.015)) - t * tn; if (s > best) { best = s; bt = t; } t = t * gr + tc;
    if (t > 16000.0) { break; }
  }

  let q = l_cloudAt(vec3f(p.x, y0, p.y)); let qs = l_cloudAt(l_STG) - q;
  let qq = vec2f(dot(q, vec2f(-d.y, d.x)) / 650.0, dot(q, d) / 1600.0);
  let nz = fbm(qq + 4.7, 3) ;
  let cover = smoothstep(-0.12, 0.14, nz + 0.04) * smoothstep(90.0, 320.0, length(vec2f(dot(qs, vec2f(-d.y, d.x)), dot(qs, d) / 2.5)));

  let bank = (1.0 - smoothstep(0.7, 1.0, length((p - vec2f(1250.0, -250.0)) / vec2f(520.0, 620.0)) + nz * 0.8)) * (1.0 - smoothstep(560.0, 720.0, y0 + nz * 250.0));
  textureStore(o, ip, vec4f(best, bt * 0.001, y0, max(cover, bank))); }`,
  );
  const o = g.tex(3 * SUN_N, SUN_N, 'rgba16float'),
    U = g.ubo(16);
  await sliced(g, SUN_N, 16, (y, c) => {
    g.d.queue.writeBuffer(U, 0, new Float32Array([y, 0, 0, 0]));
    g.dispatch(P, { U, o }, (3 * SUN_N) / 8, c / 8);
  });
  return o;
}

export async function bakeForm(g, world, L) {
  const N = 512;
  const P = await g.compute(
    'light/form',
    world +
      K(L) +
      `@in uniform U: vec4f; @out tex o: rgba16float;
fn H(p: vec2f, r: f32) -> f32 { return l_sh(p, r); }
fn rise(p: vec2f, h: f32, r: f32, ph: f32) -> f32 { var s = 0.0;
  for (var a = 0; a < 8; a++) { let an = (f32(a) + ph) * TAU / 8.0; s += H(p + vec2f(cos(an), sin(an)) * r, r * 0.5); }
  return (h - s / 8.0) / r; }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2u(id.x, id.y + u32(U.x)); let k = ip.x / ${N}u; var cell = l_S1; if (k == 1u) { cell = l_S2; }
  let p = (vec2f(f32(ip.x % ${N}u), f32(ip.y)) + 0.5) / ${f(N)} * cell.z + cell.xy - cell.z * 0.5; let tc = cell.z / ${f(N)};
  let r1 = max(24.0, tc * 1.2); let r2 = max(60.0, tc * 2.0); let h1 = H(p, r1 * 0.5);
  let mid = 0.6 * rise(p, h1, r1, 0.0) + 0.6 * rise(p, h1, r2, 0.5);
  let hb = H(p, 20.0); let big = 0.6 * rise(p, hb, 140.0, 0.25) + 0.6 * rise(p, hb, 320.0, 0.75);
  var lean = vec2f(0);
  for (var a = 0; a < 12; a++) {
    let an = (f32(a) + 0.5) * TAU / 12.0; let d = vec2f(cos(an), sin(an)); var m = -0.5; var r = max(25.0, tc);
    for (var i = 0; i < 6; i++) { m = max(m, (H(p + d * r, r * 0.25) - h1) / r); r *= 1.8; }
    lean += d * (1.0 - sin(atan(m))); }
  textureStore(o, ip, vec4f(lean / 6.0, mid, big)); }`,
  );
  const o = g.tex(2 * N, N, 'rgba16float'),
    U = g.ubo(16);
  await sliced(g, N, 16, (y, c) => {
    g.d.queue.writeBuffer(U, 0, new Float32Array([y, 0, 0, 0]));
    g.dispatch(P, { U, o }, (2 * N) / 8, c / 8);
  });
  return o;
}
