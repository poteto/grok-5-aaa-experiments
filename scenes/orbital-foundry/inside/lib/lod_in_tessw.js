export const PATCH = 16,
  CAGE = 12,
  SRCW = 20,
  JOB = 6;
const HEAD = /* wgsl */ `
struct LsIn { p: vec3f, n: vec3f, uv: vec2f, edge: f32, wear: f32, ao: f32, user: u32, user2: u32, extra: vec4f, ext: vec2f, drive: f32, k: vec4f, t: f32, src: u32, aux: f32, seed: f32, tag: u32, mask: f32, kind: u32, ex: f32 };
struct U { a: vec4u, b: vec4u, c: vec4f, j: vec4u, n: vec4u }; //                                                                                              
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> pos: array<f32>;
@group(0) @binding(2) var<storage, read_write> attr: array<u32>;
@group(0) @binding(3) var<storage, read_write> idx: array<u32>;
@group(0) @binding(4) var<storage, read_write> prev: array<vec4f>;
@group(0) @binding(5) var<storage, read> S: array<u32>;
@group(0) @binding(6) var<storage, read> J: array<u32>;
fn sf(i: u32) -> f32 { return bitcast<f32>(S[i]); }
fn s3(i: u32) -> vec3f { return vec3f(sf(i), sf(i + 1u), sf(i + 2u)); }
fn wrapN(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn packN(n0: vec3f) -> u32 { let l = abs(n0.x) + abs(n0.y) + abs(n0.z); if (l <= 1e-12) { return 0u; } let n = n0 / l; var e = n.xy; if (n.z < 0.0) { e = wrapN(e); } return max(pack2x16snorm(e), 1u); }
fn unpackN(p: u32) -> vec3f { if (p == 0u) { return vec3f(0, 1, 0); } let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(wrapN(n.xy), n.z); } return normalize(n); }
fn unit(v: vec3f, f: vec3f) -> vec3f { let l = dot(v, v); return select(f, v * inverseSqrt(max(l, 1e-30)), l > 1e-24); }
fn P(v: u32) -> vec3f { return vec3f(pos[v * 3u], pos[v * 3u + 1u], pos[v * 3u + 2u]); }
fn turnv(a: vec3f, b: vec3f, v: vec3f) -> vec3f { let k = cross(a, b); let d = dot(a, b); if (d < -0.95) { return v; } return v * d + cross(k, v) + k * (dot(k, v) / (1.0 + d)); }
fn ls_hash(p: vec3f) -> f32 { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
fn ls_hash2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn ls_noise(p: vec3f) -> f32 {
  let c = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ls_hash(c), ls_hash(c + vec3f(1, 0, 0)), s.x), mix(ls_hash(c + vec3f(0, 1, 0)), ls_hash(c + vec3f(1, 1, 0)), s.x), s.y),
             mix(mix(ls_hash(c + vec3f(0, 0, 1)), ls_hash(c + vec3f(1, 0, 1)), s.x), mix(ls_hash(c + vec3f(0, 1, 1)), ls_hash(c + vec3f(1, 1, 1)), s.x), s.y), s.z);
}
fn ls_noise2(p: vec2f) -> f32 {
  let c = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(ls_hash2(c), ls_hash2(c + vec2f(1, 0)), s.x), mix(ls_hash2(c + vec2f(0, 1)), ls_hash2(c + vec2f(1, 1)), s.x), s.y);
}
fn ls_keep(size: f32, edge: f32) -> f32 { return smoothstep(1.5, 3.5, size / max(edge, 1e-6)); }
fn ls_data(s: LsIn, i: u32) -> f32 { return sf(S[u.a.z + s.src * ${SRCW}u + 12u] + i); }
var<private> lodr_k: vec4f;
fn lodr_map(uv: vec2f) -> f32 { return 0.0; }
fn gidx(i: u32, j: u32, n: u32) -> u32 { return i * (n + 1u) - (i * (i + 1u)) / 2u + i + j; }
`;

export const tessWgsl = (fns, count) =>
  HEAD +
  fns +
  /* wgsl */ `
fn relief(s: LsIn) -> f32 {
  var h = 0.0;
  switch S[u.a.z + s.src * ${SRCW}u] {
${Array.from({ length: count }, (_, i) => `    case ${i + 1}u: { h = lir_${i}(s); }`).join('\n')}
    default: {}
  }
  return select(0.0, h, abs(h) < 1e3);
}
var<private> wide: bool;
fn samp(o: u32, i: u32) -> vec4f { if (wide) { return vec4f(unpack2x16float(S[o + i * 2u]), unpack2x16float(S[o + i * 2u + 1u])); } return vec4f(unpack2x16float(S[o + i]).x, 0.0, 0.0, unpack2x16float(S[o + i]).y); }
//                                                             
fn baked(o: u32, bl: u32, i: u32, j: u32, l: u32) -> vec4f {
  let bn = 1u << bl;
  if (l <= bl) { let s = bl - l; return samp(o, gidx(i << s, j << s, bn)); }
  let s = l - bl; let m = (1u << s) - 1u; let bi = i >> s; let bj = j >> s;
  let fi = f32(i & m) / f32(1u << s); let fj = f32(j & m) / f32(1u << s);
  if (fi + fj <= 1.0) { let a = samp(o, gidx(bi, bj, bn)); var r = a; if (fi > 0.0) { r += (samp(o, gidx(bi + 1u, bj, bn)) - a) * fi; } if (fj > 0.0) { r += (samp(o, gidx(bi, bj + 1u, bn)) - a) * fj; } return r; }
  let a = samp(o, gidx(bi + 1u, bj + 1u, bn));
  return a + (samp(o, gidx(bi, bj + 1u, bn)) - a) * (1.0 - fi) + (samp(o, gidx(bi + 1u, bj, bn)) - a) * (1.0 - fj);
}
var<workgroup> shO: array<vec4f, 153>;  //                             
var<workgroup> shG: array<vec4f, 153>;  //                    

fn tess(l: u32, lanes: u32, j0: u32, cnt: u32, wg: vec3u, li: u32) {
  let kk = (wg.x + wg.y * 32768u) * (64u / lanes) + li / lanes; let live = kk < cnt;
  let lane = li % lanes; let base = (li / lanes) * lanes;
  let jo = (j0 + min(kk, cnt - 1u)) * ${JOB}u; let po = u.b.x + J[jo] * ${PATCH}u; let vo = J[jo + 1u]; let io = J[jo + 2u];
  let n = 1u << l; let nv = (n + 1u) * (n + 2u) / 2u;
  let c01 = unpack2x16float(J[jo + 4u]); let c2d = unpack2x16float(J[jo + 5u]);
  let cv = vec3f(c01, c2d.x); let drive = c2d.y;
  let ca = u.a.w + S[po] * ${CAGE}u; let cb = u.a.w + S[po + 1u] * ${CAGE}u; let cc = u.a.w + S[po + 2u] * ${CAGE}u;
  let va = S[po + 3u]; let vb = S[po + 4u]; let vc = S[po + 5u];
  let src = S[po + 6u]; let r = u.a.z + src * ${SRCW}u;
  let fnI = S[r]; let mode = S[r + 1u]; let sm = sf(r + 2u); let gain = sf(r + 3u) * drive; let depth = sf(r + 4u); let ns = sf(r + 5u); let cav = sf(r + 6u);
  let so = u.b.z + S[po + 7u]; let bl = S[po + 8u] & 7u; let hasB = (S[po + 8u] & 8u) != 0u; wide = (S[po + 8u] & 16u) != 0u;
  let qa = s3(ca); let qb = s3(cb); let qc = s3(cc);
  let na = unpackN(S[ca + 3u]); let nb = unpackN(S[cb + 3u]); let nc = unpackN(S[cc + 3u]);
  let da = unpackN(S[ca + 10u]); let db = unpackN(S[cb + 10u]); let dc = unpackN(S[cc + 10u]);
  let ua = vec2f(sf(ca + 4u), sf(ca + 5u)); let ub = vec2f(sf(cb + 4u), sf(cb + 5u)); let uc = vec2f(sf(cc + 4u), sf(cc + 5u));
  let E3 = vec3f(sf(ca + 6u), sf(cb + 6u), sf(cc + 6u)); let A3 = vec3f(sf(ca + 7u), sf(cb + 7u), sf(cc + 7u)); let W3 = vec3f(sf(ca + 11u), sf(cb + 11u), sf(cc + 11u));
  let e1 = qb - qa; let e2 = qc - qa; let fnr = cross(e1, e2); let a2 = max(dot(fnr, fnr), 1e-30);
  let len = sqrt(sqrt(a2)); let el = len / f32(n);
  let g1 = cross(e2, fnr) / a2; let g2 = cross(fnr, e1) / a2;
  var inp: LsIn; inp.src = src; inp.drive = drive; inp.t = u.c.x; inp.edge = max(el, sf(r + 15u)); inp.k = vec4f(sf(r + 7u), sf(r + 8u), sf(r + 9u), sf(r + 10u)); lodr_k = inp.k;
  inp.extra = inp.k; inp.user = S[po + 15u]; inp.user2 = 0u; inp.kind = inp.user; inp.ex = 0.0;
  if (mode == 2u) { inp.tag = S[po + 9u]; inp.seed = f32((inp.tag >> 10u) & 4095u) / 4095.0 + 1e-6; inp.ext = vec2f(sf(po + 10u), sf(po + 11u)); inp.aux = E3.x; inp.ex = sf(po + 12u); inp.kind = S[po + 13u]; }
  else { inp.ext = unpack2x16float(S[po + 10u]); inp.tag = 0u; inp.seed = 0.0; inp.aux = 0.0; inp.extra = vec4f(sf(r + 16u), sf(r + 17u), sf(r + 18u), sf(r + 19u)); }
  let reps = (nv + lanes - 1u) / lanes;
  for (var it = 0u; it < reps; it++) {
    let me = lane + it * lanes; if (me >= nv || !live) { break; } let sm_ = base + me;
    let gi = rowOf(me, n); let gj = me - gidx(gi, 0u, n);
    let b = vec3f(f32(n - gi - gj), f32(gi), f32(gj)) / f32(n);
    let p = qa * b.x + qb * b.y + qc * b.z; let d = unit(da * b.x + db * b.y + dc * b.z, da);
    let w = dot(b, W3);
    var off = vec3f(0);
    if (sm > 0.0) { off = -(da * (b.x * dot(p - qa, da)) + db * (b.y * dot(p - qb, db)) + dc * (b.z * dot(p - qc, dc))) * sm * w; let ol = length(off); let lim = len * 0.15; if (ol > lim) { off *= lim / ol; } }
    var h = 0.0; var occ = 0.0; var gr = vec3f(0);
    var ov = vec3f(0);
    if (hasB) { let s = baked(so, bl, gi, gj, l); occ = s.w * min(drive, 1.0); if (wide) { ov = s.xyz * gain; h = dot(ov, d); } else { h = s.x * gain; ov = d * h; } }
    else if (fnI != 0u && w > 0.0) {
      inp.p = p; inp.n = d; inp.uv = ua * b.x + ub * b.y + uc * b.z; inp.wear = dot(b, E3); inp.mask = inp.wear; if (mode == 2u) { inp.aux = inp.wear; inp.mask = 0.0; } inp.ao = dot(b, A3);
      let k = gain * w; h = clamp(relief(inp), -depth, depth) * k;
      if (ns > 0.0 || cav > 0.0) {
        let T = unit(e1 - d * dot(e1, d), vec3f(1, 0, 0)); let B = cross(d, T); let st = max(el, 3e-4);
        var q = inp; let dt = T * st; let db2 = B * st;
        q.p = p + dt; q.uv = inp.uv + (ub - ua) * dot(g1, dt) + (uc - ua) * dot(g2, dt); let h1 = clamp(relief(q), -depth, depth) * k;
        q.p = p + db2; q.uv = inp.uv + (ub - ua) * dot(g1, db2) + (uc - ua) * dot(g2, db2); let h2 = clamp(relief(q), -depth, depth) * k;
        gr = (T * (h1 - h) + B * (h2 - h)) / st;
        occ = cav * saturate(-h * 1.5 / max(depth, 1e-5));
      }
      ov = d * h;
    }
    shO[sm_] = vec4f(off + ov, h); shG[sm_] = vec4f(gr, occ);
  }
  workgroupBarrier();
  if (u.c.y > 0.5) {
    //                                           
    for (var it = 0u; it < reps; it++) {
      let me = lane + it * lanes; if (me >= nv || !live || !hasB || ns <= 0.0) { break; } let sm_ = base + me;
      let gi = rowOf(me, n); let gj = me - gidx(gi, 0u, n);
      let i0 = select(gi - 1u, 0u, gi == 0u); let i1 = select(gi + 1u, gi, gi + gj == n);
      let j0 = select(gj - 1u, 0u, gj == 0u); let j1 = select(gj + 1u, gj, gi + gj == n);
      var di = 0.0; var dj = 0.0; let fnn = f32(n);
      if (i1 > i0) { di = (shO[base + gidx(i1, gj, n)].w - shO[base + gidx(i0, gj, n)].w) * fnn / f32(i1 - i0); }
      if (j1 > j0) { dj = (shO[base + gidx(gi, j1, n)].w - shO[base + gidx(gi, j0, n)].w) * fnn / f32(j1 - j0); }
      if (i1 == i0) { di = dj + (shO[base + gidx(1u, gj - 1u, n)].w - shO[sm_].w) * fnn; }
      if (j1 == j0) { dj = di + (shO[base + gidx(gi - 1u, 1u, n)].w - shO[sm_].w) * fnn; }
      shG[sm_] = vec4f(g1 * di + g2 * dj, shG[sm_].w);
    }
    workgroupBarrier();
  }
  //                                       
  for (var it = 0u; it < reps; it++) {
    let me = lane + it * lanes; if (me >= nv || !live) { break; } let sm_ = base + me;
    let gi = rowOf(me, n); let gj = me - gidx(gi, 0u, n);
    if ((gi == 0u || gi == n) && (gj == 0u || gj == n)) {
      let w = saturate(dot(vec3f(f32(n - gi - gj), f32(gi), f32(gj)) / f32(n), cv));
      shO[sm_] *= w; shG[sm_] *= w;
    }
  }
  workgroupBarrier();
  for (var q = 1u; q <= l; q++) {
    let stp = n >> q;
    for (var it = 0u; it < reps; it++) {
      let me = lane + it * lanes; if (me >= nv || !live) { break; } let sm_ = base + me;
      let gi = rowOf(me, n); let gj = me - gidx(gi, 0u, n);
      if (((gi | gj) & (stp - 1u)) != 0u) { continue; }
      let oi = (gi / stp) & 1u; let oj = (gj / stp) & 1u; if ((oi | oj) == 0u) { continue; }
      let w = saturate(dot(vec3f(f32(n - gi - gj), f32(gi), f32(gj)) / f32(n), cv) - f32(q - 1u));
      if (w >= 1.0) { continue; }
      var i0 = 0u; var i1 = 0u;
      if (oi == 1u && oj == 0u) { i0 = gidx(gi - stp, gj, n); i1 = gidx(gi + stp, gj, n); }
      else if (oi == 0u) { i0 = gidx(gi, gj - stp, n); i1 = gidx(gi, gj + stp, n); }
      else { i0 = gidx(gi + stp, gj - stp, n); i1 = gidx(gi - stp, gj + stp, n); }
      shO[sm_] = mix(0.5 * (shO[base + i0] + shO[base + i1]), shO[sm_], w); shG[sm_] = mix(0.5 * (shG[base + i0] + shG[base + i1]), shG[sm_], w);
    }
    workgroupBarrier();
  }
  //            
  var pa = qa; var pb = qb; var pc = qc; var ma = na; var mb = nb; var mc = nc;
  var ba = vec3f(1, 0, 0); var bb = vec3f(0, 1, 0); var bc3 = vec3f(0, 0, 1);
  if (mode == 0u) {
    pa = P(va); pb = P(vb); pc = P(vc); ma = unpackN(attr[va * 8u + 3u]); mb = unpackN(attr[vb * 8u + 3u]); mc = unpackN(attr[vc * 8u + 3u]);
    if ((S[r + 14u] & 2u) != 0u) { let x = unpack2x16unorm(S[po + 12u]); let y = unpack2x16unorm(S[po + 13u]); let z = unpack2x16unorm(S[po + 14u]);
    ba = vec3f(1.0 - x.x - x.y, x); bb = vec3f(1.0 - y.x - y.y, y); bc3 = vec3f(1.0 - z.x - z.y, z); }
  }
  let flatE = (S[r + 14u] & 1u) != 0u; let ib = select(0u, 0x80000000u, mode == 2u);
  for (var it = 0u; it < reps; it++) {
    let me = lane + it * lanes; if (me >= nv || !live) { break; } let sm_ = base + me;
    let gi = rowOf(me, n); let gj = me - gidx(gi, 0u, n);
    let b = vec3f(f32(n - gi - gj), f32(gi), f32(gj)) / f32(n);
    let O = shO[sm_].xyz; var g = shG[sm_].xyz * ns;
    let nr = unit(na * b.x + nb * b.y + nc * b.z, na);
    g -= nr * dot(g, nr); let gl = length(g); if (gl > 1.0) { g /= gl; }
    let sn = unit(nr - g, nr);
    let uv = ua * b.x + ub * b.y + uc * b.z; let ao = saturate(dot(b, A3) * (1.0 - shG[sm_].w)); let ed = select(dot(b, E3), E3.x, flatE);
    let v = vo + me; let V = v * 8u; var p = qa * b.x + qb * b.y + qc * b.z + O;
    attr[V] = bitcast<u32>(uv.x); attr[V + 1u] = bitcast<u32>(uv.y);
    if (mode == 2u) {
      attr[V + 2u] = S[po + 10u]; attr[V + 3u] = S[po + 11u]; attr[V + 4u] = packN(sn); attr[V + 5u] = S[ca + 9u];
      attr[V + 6u] = pack2x16float(vec2f(ao, ed)); attr[V + 7u] = S[po + 9u];
    } else {
      var n2 = sn;
      if (mode == 0u) {
        let w = ba * b.x + bb * b.y + bc3 * b.z;
        let np = unit(ma * w.x + mb * w.y + mc * w.z, ma);
        let d = turnv(nr, np, O); n2 = turnv(nr, np, sn);
        p = pa * w.x + pb * w.y + pc * w.z + d;
        let A = va - u.a.x; let B = vb - u.a.x; let C = vc - u.a.x; let Q = v - u.a.x;
        let pv = prev[A];
        prev[Q] = vec4f(pv.xyz * w.x + prev[B].xyz * w.y + prev[C].xyz * w.z + d, pv.w);
        prev[Q + u.a.y] = vec4f(qa * b.x + qb * b.y + qc * b.z, 0.0);
        attr[V + 7u] = packN(sn);
      } else { attr[V + 7u] = 0u; }
      attr[V + 2u] = bitcast<u32>(ed); attr[V + 3u] = packN(n2); attr[V + 4u] = S[po + 9u]; attr[V + 5u] = S[po + 10u];
      attr[V + 6u] = (S[po + 11u] & 0xffff0000u) | u32(ao * 65535.0 + 0.5);
    }
    pos[v * 3u] = p.x; pos[v * 3u + 1u] = p.y; pos[v * 3u + 2u] = p.z;
    if (gi + gj < n) {
      let c0 = io + (gi * (2u * n - gi) + 2u * gj) * 3u;
      let i0 = (vo + me) | ib; let i1 = (vo + gidx(gi + 1u, gj, n)) | ib; let i2 = i0 + 1u;
      idx[c0] = i0; idx[c0 + 1u] = i1; idx[c0 + 2u] = i2;
      if (gi + gj + 1u < n) { idx[c0 + 3u] = i1; idx[c0 + 4u] = i1 + 1u; idx[c0 + 5u] = i2; }
    }
  }
}
@compute @workgroup_size(64) fn lod_tess1(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { tess(1u, 8u, u.j.x, u.n.x, wg, li); }
@compute @workgroup_size(64) fn lod_tess2(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { tess(2u, 16u, u.j.y, u.n.y, wg, li); }
@compute @workgroup_size(64) fn lod_tess3(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { tess(3u, 64u, u.j.z, u.n.z, wg, li); }
@compute @workgroup_size(64) fn lod_tess4(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) { tess(4u, 64u, u.j.w, u.n.w, wg, li); }
fn rowOf(me: u32, n: u32) -> u32 {
  let m = f32(2u * n + 3u); var i = u32(max(floor((m - sqrt(max(m * m - 8.0 * f32(me), 0.0))) * 0.5), 0.0));
  if (i > 0u && gidx(i, 0u, n) > me) { i--; } if (i < n && gidx(i + 1u, 0u, n) <= me) { i++; }
  return i;
}`;
