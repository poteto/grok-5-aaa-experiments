//
//
//
export const CODE = /* wgsl */ `
struct U { a: vec4u, b: vec4u, c: vec4u }; //                                                                                                                             
@group(0) @binding(0) var<uniform> P: U;
@group(0) @binding(1) var<storage, read> S: array<u32>;
@group(0) @binding(2) var<storage, read> D: array<u32>;
@group(0) @binding(3) var<storage, read> W: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> C: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> oPos: array<f32>;
@group(0) @binding(6) var<storage, read_write> oAttr: array<u32>;
@group(0) @binding(7) var<storage, read_write> oPrev: array<vec4f>;
@group(0) @binding(8) var<storage, read> F: array<u32>;

fn wrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn packN(n0: vec3f) -> u32 { let l = abs(n0.x) + abs(n0.y) + abs(n0.z); if (l <= 1e-12) { return 0u; } let n = n0 / l; var e = n.xy; if (n.z < 0.0) { e = wrap(e); } return max(pack2x16snorm(e), 1u); }
fn unpackN(p: u32) -> vec3f { if (p == 0u) { return vec3f(0.0, 1.0, 0.0); } let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(wrap(n.xy), n.z); } return normalize(n); }
fn s3(i: u32) -> vec3f { return vec3f(bitcast<f32>(S[i]), bitcast<f32>(S[i + 1u]), bitcast<f32>(S[i + 2u])); }
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn unit(v: vec3f, f: vec3f) -> vec3f { let l = dot(v, v); if (l > 1e-24) { return v * inverseSqrt(l); } return f; }

//                                                                      
//                                             
fn turn(i: u32, base: u32) -> vec4f {
  let o = P.c.x + i * 8u;
  let r0 = s3(o); let n0 = unpackN(S[o + 3u]);
  let a = W[base + S[o + 4u]].xyz; let s = S[o + 5u]; let cnt = min(S[o + 6u], 64u);
  var acc = vec3f(0.0);
  for (var k = 0u; k < cnt; k++) {
    let b = W[base + S[P.c.x + S[s + k * 2u] * 8u + 4u]].xyz; let c = W[base + S[P.c.x + S[s + k * 2u + 1u] * 8u + 4u]].xyz;
    acc += cross(b - a, c - a);
  }
  let n1 = unit(acc, n0);
  let d = dot(n0, n1);
  var q = vec4f(cross(n0, n1), 1.0 + d);
  if (d < -0.999) {
    var ax = cross(n0, vec3f(1.0, 0.0, 0.0)); if (dot(ax, ax) < 0.01) { ax = cross(n0, vec3f(0.0, 1.0, 0.0)); }
    q = vec4f(normalize(ax), 0.0);
  }
  q = normalize(q);
  var cs = 0.0; var sn = 0.0;
  for (var k = 0u; k < cnt; k++) {
    let ob = P.c.x + S[s + k * 2u] * 8u;
    var e0 = qrot(q, s3(ob) - r0); var e1 = W[base + S[ob + 4u]].xyz - a;
    e0 -= n1 * dot(e0, n1); e1 -= n1 * dot(e1, n1);
    cs += dot(e0, e1); sn += dot(n1, cross(e0, e1));
  }
  let l = length(vec2f(cs, sn));
  if (l > 1e-20) {
    let c = cs / l; let s2 = sn / l;
    //           
    var h = vec2f(1.0 + c, s2);
    if (c < -0.999) { h = vec2f(0.0, 1.0); }
    h = normalize(h);
    q = qmul(vec4f(n1 * h.y, h.x), q);
  }
  return q;
}

@compute @workgroup_size(64) fn cage(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 4194240u; if (i >= P.a.x) { return; }
  C[i * 2u] = turn(i, 0u);
  C[i * 2u + 1u] = turn(i, P.a.y);
}

//                                                                
fn blendQ(a: vec4f, b: vec4f, c: vec4f, w: vec3f) -> vec4f {
  let sb = select(-1.0, 1.0, dot(a, b) >= 0.0); let sc = select(-1.0, 1.0, dot(a, c) >= 0.0);
  return normalize(a * w.x + b * (w.y * sb) + c * (w.z * sc));
}

//                                                                                                                                                             
@compute @workgroup_size(64) fn fine(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let gi = wg.x + wg.y * 65535u; if (gi >= P.c.y) { return; }
  let r = P.b.w + gi * 8u;
  if (li >= D[r + 1u]) { return; }
  let o = (D[r] + li) * 8u; let mp = D[r + 5u];
  let ia = S[mp + (F[o] & 0x3fffffu)]; let ib = S[mp + F[o + 1u]]; let ic = S[mp + F[o + 2u]];
  let ca = P.b.x + ia * 4u; let cb = P.b.x + ib * 4u; let cc = P.b.x + ic * 4u;
  let bb = unpack2x16unorm(F[o + 3u]); let w = vec3f(max(1.0 - bb.x - bb.y, 0.0), bb.x, bb.y);
  let pa = S[ca] * 2u; let pb = S[cb] * 2u; let pc = S[cc] * 2u;
  let ga = S[ca + 1u]; let gb = S[cb + 1u]; let gc = S[cc + 1u];
  var off = vec3f(bitcast<f32>(F[o + 4u]), bitcast<f32>(F[o + 5u]), bitcast<f32>(F[o + 6u])); var n = unpackN(F[o + 7u]);
  var offP = off;
  let ex = D[r + 2u];
  if (ex != 0xffffffffu) {
    let K = D[r + 3u]; var e = P.b.z + ex + li * K * 3u;
    for (var k = 0u; k < K; k++) {
      let ch = (D[r + 6u] + k) * 2u; let wt = bitcast<f32>(D[ch]); let wp = bitcast<f32>(D[ch + 1u]);
      let x = unpack2x16float(F[e]); let y = unpack2x16float(F[e + 1u]); let z = unpack2x16float(F[e + 2u]);
      let lo = vec3f(x, y.x);
      off += lo * wt; offP += lo * wp; n += vec3f(y.y, z) * wt;
      e += 3u;
    }
    n = unit(n, unpackN(F[o + 7u]));
  }
  let q = blendQ(C[pa], C[pb], C[pc], w);
  let qp = blendQ(C[pa + 1u], C[pb + 1u], C[pc + 1u], w);
  let p = W[ga].xyz * w.x + W[gb].xyz * w.y + W[gc].xyz * w.z + qrot(q, off);
  let N = P.a.y;
  let pp = W[N + ga].xyz * w.x + W[N + gb].xyz * w.y + W[N + gc].xyz * w.z + qrot(qp, offP);
  let v = D[r + 4u] + li;
  oPos[v * 3u] = p.x; oPos[v * 3u + 1u] = p.y; oPos[v * 3u + 2u] = p.z;
  oPrev[v - P.a.z] = vec4f(pp, 0.0);
  //                                                                      
  let c0 = unit(unpackN(S[ca + 2u]) * w.x + unpackN(S[cb + 2u]) * w.y + unpackN(S[cc + 2u]) * w.z, n);
  let c1 = unit(unpackN(oAttr[(P.c.z + ia) * 8u + 3u]) * w.x + unpackN(oAttr[(P.c.z + ib) * 8u + 3u]) * w.y + unpackN(oAttr[(P.c.z + ic) * 8u + 3u]) * w.z, c0);
  let turned = qrot(q, n);
  oAttr[v * 8u + 3u] = packN(unit(turned + (c1 - qrot(q, c0)), turned));
  //                                                                   
  if (D[r + 7u] != 0u) {
    let part = oAttr[(P.c.z + S[D[r + 7u] - 1u + (F[o] >> 22u)]) * 8u + 4u];
    var src = S[D[r + 7u] - 1u + (F[o] >> 22u)];
    var near = ia; if (w.y > w.x) { near = ib; if (w.z > w.y) { near = ic; } } else if (w.z > w.x) { near = ic; }
    if (oAttr[(P.c.z + near) * 8u + 4u] == part) { src = near; }
    oAttr[v * 8u + 4u] = part; oAttr[v * 8u + 5u] = oAttr[(P.c.z + src) * 8u + 5u];
  }
}
`;
