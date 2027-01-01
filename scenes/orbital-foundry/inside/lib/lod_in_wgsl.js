export const REC = 12;
export const MOVE = /* wgsl */ `
struct Job { first: u32, count: u32, mode: u32, bay: u32, w: f32, defBase: u32, stride: u32, pad: u32 };
@group(0) @binding(0) var<storage, read> rec: array<u32>;
@group(0) @binding(1) var<storage, read> jobs: array<Job>;
@group(0) @binding(2) var<storage, read_write> pos: array<f32>;
@group(0) @binding(3) var<storage, read_write> attr: array<u32>;
@group(0) @binding(4) var<storage, read_write> prev: array<vec4f>;
fn wrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn pack(n0: vec3f) -> u32 { let n = n0 / max(abs(n0.x) + abs(n0.y) + abs(n0.z), 1e-9); var e = n.xy; if (n.z < 0.0) { e = wrap(e); } return max(pack2x16snorm(e), 1u); }
fn unpack(p: u32) -> vec3f { let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(wrap(n.xy), n.z); } return normalize(n); }
fn v3(o: u32) -> vec3f { return vec3f(bitcast<f32>(rec[o]), bitcast<f32>(rec[o + 1u]), bitcast<f32>(rec[o + 2u])); }
fn P(v: u32) -> vec3f { return vec3f(pos[v * 3u], pos[v * 3u + 1u], pos[v * 3u + 2u]); }
fn nz(v: vec3f, d: vec3f) -> vec3f { let l = dot(v, v); return select(d, v * inverseSqrt(max(l, 1e-30)), l > 1e-20); }
fn frame(n: vec3f, e: vec3f) -> mat3x3f {
  var t = e - n * dot(e, n);
  if (dot(t, t) < 1e-14) { t = cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.9)); }
  t = normalize(t);
  return mat3x3f(t, cross(n, t), n);
}
@compute @workgroup_size(64) fn lod_move(@builtin(global_invocation_id) g: vec3u) {
  let J = jobs[g.y + g.z * 32768u];
  if (g.x >= J.count) { return; }
  let s = J.first + g.x; let o = s * 12u; let v = J.pad + s;
  let off = mix(v3(o + 4u), v3(o + 7u), J.w);
  let nl = nz(mix(unpack(rec[o + 10u]), unpack(rec[o + 11u]), J.w), vec3f(0, 0, 1));
  var p = off; var n = nl;
  if (J.mode == 0u) {
    let a = rec[o]; let b = rec[o + 1u]; let c = rec[o + 2u];
    let w2 = unpack2x16unorm(rec[o + 3u]); let w = vec3f(w2, max(1.0 - w2.x - w2.y, 0.0));
    let pa = P(a); let pb = P(b); let pc = P(c);
    let F = frame(nz(unpack(attr[a * 8u + 3u]) * w.x + unpack(attr[b * 8u + 3u]) * w.y + unpack(attr[c * 8u + 3u]) * w.z, vec3f(0, 1, 0)), pb - pa);
    let d = F * off;
    p = pa * w.x + pb * w.y + pc * w.z + d; n = F * nl;
    let A = a - J.defBase; let B = b - J.defBase; let C = c - J.defBase; let O = v - J.defBase;
    prev[O] = vec4f(prev[A].xyz * w.x + prev[B].xyz * w.y + prev[C].xyz * w.z + d, prev[A].w);
    let r = J.stride; let ra = prev[A + r].xyz; let rb = prev[B + r].xyz; let rc = prev[C + r].xyz;
    let G = frame(nz(unpack(attr[a * 8u + 7u]) * w.x + unpack(attr[b * 8u + 7u]) * w.y + unpack(attr[c * 8u + 7u]) * w.z, vec3f(0, 1, 0)), rb - ra);
    prev[O + r] = vec4f(ra * w.x + rb * w.y + rc * w.z + G * off, 0.0);
    attr[v * 8u + 7u] = pack(G * nl);
  }
  pos[v * 3u] = p.x; pos[v * 3u + 1u] = p.y; pos[v * 3u + 2u] = p.z;
  attr[v * 8u + 3u] = pack(n);
}`;
