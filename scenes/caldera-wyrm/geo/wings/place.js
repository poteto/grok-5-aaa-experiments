const UNI = /* wgsl */ `
struct gw_U { eye: vec4f, key: vec4f, a: vec4f, k0: vec4f, k1: vec4f };
@in uniform gw_u: gw_U;
@in ro c_out: array<vec4f>;
@in rw gw_o: array<vec4f>;
@in ro gw_w: array<vec4f>;   //
@in ro gw_j: array<vec4u>;   //
`;

export const TUBE =
  UNI +
  /* wgsl */ `
@in ro gw_r: array<vec4u>;
@in ro gw_att: array<vec4f>;
fn gw_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn gw_mul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
struct gw_D { o: vec3f, c: f32, t: vec3f, w: f32 };
fn gw_d(v: u32) -> gw_D {
  let r = gw_r[v * 3u + 1u]; let a = unpack2x16float(r.x); let b = unpack2x16float(r.y); let t = unpack4x8snorm(r.z);
  return gw_D(vec3f(a, b.x), b.y, t.xyz, t.w);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let J = gw_j[id.y]; let st = J.z & 255u; let cnt = J.z >> 8u;
  let k = id.x; if (k >= cnt) { return; }
  let v = J.x + (k / J.y) * st * J.w + (k % J.y) * st;
  let r0 = gw_r[v * 3u]; let r1 = gw_r[v * 3u + 1u]; let r2 = gw_r[v * 3u + 2u];
  let ww = unpack2x16unorm(r0.w); let w = vec3f(max(1.0 - ww.x - ww.y, 0.0), ww);
  let pa = c_out[r0.x * 4u]; let pb = c_out[r0.y * 4u]; let pc = c_out[r0.z * 4u];
  let qa = c_out[r0.x * 4u + 1u]; var qb = c_out[r0.y * 4u + 1u]; var qc = c_out[r0.z * 4u + 1u];
  if (dot(qa, qb) < 0.0) { qb = -qb; } if (dot(qa, qc) < 0.0) { qc = -qc; }
  var q = normalize(qa * w.x + qb * w.y + qc * w.z);
  let P = pa * w.x + pb * w.y + pc * w.z;
  let pp = c_out[r0.x * 4u + 2u].xyz * w.x + c_out[r0.y * 4u + 2u].xyz * w.y + c_out[r0.z * 4u + 2u].xyz * w.z;
  let fr = unpack2x16float(r2.z);
  let S = mix(gw_w[r2.y], gw_w[r2.y + 1u], fr.x);
  var d = gw_d(v);
  if (S.y < 1.0 && r1.w != v) {
    let m0 = gw_d(r1.w); let m1 = gw_d(r2.x);
    d.o = mix(0.5 * (m0.o + m1.o), d.o, S.y); d.c = mix(0.5 * (m0.c + m1.c), d.c, S.y);
    d.t = mix(0.5 * (m0.t + m1.t), d.t, S.y); d.w = mix(0.5 * (m0.w + m1.w), d.w, S.y);
  }
  let fing = fr.y;
  let g = S.x * gw_u.a.x * mix(1.0, S.z, fing);
  var off = gw_rot(q, d.o) * g;

  if (fing < 0.5 && S.w > 0.0) {
    off.y = mix(off.y, max(off.y, 0.0), S.w); let hold = 1.0 - S.w * (1.0 - smoothstep(0.0, 0.1, P.y - S.z));
    off = vec3f(off.x * hold, off.y, off.z * hold);
  }
  let tq = d.t * min(g, 1.5);
  let tl = min(dot(tq, tq), 0.9);
  let n0 = normalize(gw_att[v * 5u + 1u].xyz);
  let g0 = gw_rot(q, n0);
  q = normalize(gw_mul(q, vec4f(tq, sqrt(1.0 - tl))));
  let g1 = gw_rot(q, n0);
  let L = gw_u.key.xyz;
  let cav = d.c * min(g, 1.5);
  let fz = smoothstep(0.012, 0.035, length(P.xyz - gw_u.eye.xyz) * gw_u.key.w); let far = 1.0 + gw_u.a.z * fz;
  let ks = mix(gw_u.k0.zw, gw_u.k0.xy, fing); let hold = mix(gw_u.k1.y, gw_u.k1.x + gw_u.a.w * fz, fing);
  let sh = clamp(gw_u.a.y * far * (ks.x * (dot(g1, L) - dot(g0, L)) + ks.y * cav) + hold * min(g, 1.0), -0.8, 0.8);
  let o = v * 4u;
  gw_o[o] = vec4f(P.xyz + off, P.w); gw_o[o + 1u] = q; gw_o[o + 2u] = vec4f(pp + off, 0);

  gw_o[o + 3u] = vec4f(sh, select(4.0 + 4.0 * round(sat(g) * 16.0), 0.0, fing > 0.5) + d.w * min(g, 1.0), 0, 0);
}`;

export const HIDE = /* wgsl */ `
@in rw gw_src: array<vec4f>;
@in ro gw_hide: array<vec2u>;
@in ro gw_on: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&gw_hide)) { return; }
  let h = gw_hide[id.x]; if (gw_on[h.y] == 0u) { return; }
  gw_src[h.x * 4u] = vec4f(0, -1e5, 0, 0);
}`;
