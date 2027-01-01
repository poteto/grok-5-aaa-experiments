import { constTables } from './consttables.js';

import { gbufWgsl, GPACK, GFORMATS } from './gbuf.js';

const ALL = ['normal', 'albedo', 'emission', 'depth', 'id', 'motion', 'lobes', 'source'];
export const SHARED = gbufWgsl(3, { omit: ALL }).replace(/@group\(\d+\)\s*@binding\(0\)[^;]*;/, '');
export const COMMON = /* wgsl */ `
const MR_NONE = 0xffffffffu;
struct MrAttr { uv: vec2f, edge: f32, n: u32, part: u32, ext: u32, ao: u32, pad: u32 };
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(2) @binding(0) var<storage, read> mr_pos: array<f32>;
@group(2) @binding(1) var<storage, read> mr_attr: array<MrAttr>;
@group(2) @binding(2) var<storage, read> mr_idx: array<u32>;
@group(2) @binding(3) var<storage, read> mr_tab: array<vec4u>;   //                     
@group(2) @binding(4) var<storage, read> mr_frm: array<vec4u>;   //                             
@group(2) @binding(5) var<storage, read> mr_prev: array<vec4f>;  //                                     
@group(2) @binding(6) var<uniform> mr_cfg: array<vec4u, 2>; // [1].x part extras.                // x: first deformer vertex, y: zone table, z: copy table, w: zone list

struct MrX { a: vec4f, b: vec4f, c: vec4f };
fn mr_fx(i: u32) -> MrX { return MrX(bitcast<vec4f>(mr_frm[i]), bitcast<vec4f>(mr_frm[i + 1u]), bitcast<vec4f>(mr_frm[i + 2u])); }
fn mr_tx(i: u32) -> MrX { return MrX(bitcast<vec4f>(mr_tab[i]), bitcast<vec4f>(mr_tab[i + 1u]), bitcast<vec4f>(mr_tab[i + 2u])); }
fn mr_p(m: MrX, p: vec3f) -> vec3f { let h = vec4f(p, 1.0); return vec3f(dot(m.a, h), dot(m.b, h), dot(m.c, h)); }
fn mr_m3(m: MrX) -> mat3x3f { return transpose(mat3x3f(m.a.xyz, m.b.xyz, m.c.xyz)); }
fn mr_cat(o: MrX, m: MrX) -> MrX {
  let c0 = vec4f(m.a.x, m.b.x, m.c.x, 0.0); let c1 = vec4f(m.a.y, m.b.y, m.c.y, 0.0); let c2 = vec4f(m.a.z, m.b.z, m.c.z, 0.0); let c3 = vec4f(m.a.w, m.b.w, m.c.w, 1.0);
  return MrX(vec4f(dot(o.a, c0), dot(o.a, c1), dot(o.a, c2), dot(o.a, c3)), vec4f(dot(o.b, c0), dot(o.b, c1), dot(o.b, c2), dot(o.b, c3)), vec4f(dot(o.c, c0), dot(o.c, c1), dot(o.c, c2), dot(o.c, c3)));
}
fn mr_world(inst: vec4u, g: u32, prev: u32) -> MrX {
  var m = mr_fx(inst.x + g * 6u + prev);
  if (inst.y != MR_NONE) { m = mr_cat(m, mr_tx(mr_cfg[0].z + inst.y * 3u)); }
  return m;
}
fn mr_P(v: u32) -> vec3f { return vec3f(mr_pos[v * 3u], mr_pos[v * 3u + 1u], mr_pos[v * 3u + 2u]); }
`;
const VERT = /* wgsl */ `
struct MrView { vp: mat4x4f, off: vec4f };
@group(1) @binding(0) var<uniform> mr_view: MrView;
@group(1) @binding(1) var<storage, read> mr_list: array<u32>;
fn mr_vpos(ii: u32, v: u32) -> vec4f {
  let inst = mr_frm[ii]; let at = mr_attr[v];
  if (inst.z != MR_NONE) {
    let l = mr_tab[at.part * 4u + 3u].x; let w = mr_frm[inst.z + (l >> 7u)][(l >> 5u) & 3u];
    if ((w & (1u << (l & 31u))) != 0u) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  }
  let p = mr_p(mr_world(inst, at.ao >> 16u, 0u), mr_P(v));
  return mr_view.vp * vec4f(p + mr_view.off.xyz, 1.0);
}
@vertex fn mr_vsShadow(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f { return mr_vpos(mr_list[k], v); }
`;
export const GEO =
  SHARED.match(/struct OfFrame[\s\S]*?\}/)[0] +
  COMMON +
  VERT +
  /* wgsl */ `
struct MrV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: vec2u };
@vertex fn mr_vs(@builtin(vertex_index) k: u32, @builtin(instance_index) n: u32) -> MrV { let ii = mr_list[n]; return MrV(mr_vpos(ii, mr_idx[k]), vec2u(ii + 1u, k / 3u)); }
@fragment fn mr_fs(i: MrV) -> @location(0) vec2u { return i.id; }
`;

export const OUT_A = ['normal', 'emission', 'motion', 'source'];
export const OUT_B = ['albedo', 'depth', 'id', 'lobes'];
const sto = (names, base) =>
  names
    .map((n, i) => `@group(2) @binding(${base + i}) var mr_o_${n}: texture_storage_2d<${GFORMATS[n]}, write>;`)
    .join('\n');
export const UNPACK = /* wgsl */ `
@group(0) @binding(0) var mr_vis: texture_2d<u32>;
@group(0) @binding(1) var<storage, read> mr_tmp: array<vec4u>;
${sto(OUT_B, 2).replaceAll('@group(2)', '@group(0)')}
@compute @workgroup_size(8, 8) fn mr_unpack(@builtin(global_invocation_id) g: vec3u) {
  let sz = textureDimensions(mr_vis); if (g.x >= sz.x || g.y >= sz.y) { return; }
  let px = vec2i(g.xy); if (textureLoad(mr_vis, px, 0).x == 0u) { return; }
  let t = mr_tmp[g.y * sz.x + g.x];
  textureStore(mr_o_albedo, px, unpack4x8unorm(t.x));
  textureStore(mr_o_depth, px, vec4f(bitcast<f32>(t.y)));
  textureStore(mr_o_id, px, vec4u(t.z));
  textureStore(mr_o_lobes, px, unpack4x8unorm(t.w));
}`;
export const resolveWgsl = (...a) => constTables(resolveWgsl0(...a));
const resolveWgsl0 = (iface, mat, scene = '') =>
  SHARED +
  GPACK +
  iface +
  '\n' +
  mat +
  '\n' +
  scene +
  COMMON +
  sto(OUT_A, 9) +
  /* wgsl */ `
@group(2) @binding(7) var mr_vis: texture_2d<u32>;
@group(2) @binding(8) var<storage, read_write> mr_tmp: array<vec4u>;
@group(2) @binding(13) var<uniform> mr_off: vec4f;

fn mr_n(v: vec3f, d: vec3f) -> vec3f { let l = dot(v, v); return select(d, v * inverseSqrt(max(l, 1e-30)), l > 1e-20 && l < 1e30); }
fn mr_fin(v: f32, d: f32) -> f32 { return select(d, v, (bitcast<u32>(v) & 0x7f800000u) != 0x7f800000u); }
fn mr_fin3(v: vec3f, d: vec3f) -> vec3f { return vec3f(mr_fin(v.x, d.x), mr_fin(v.y, d.y), mr_fin(v.z, d.z)); }
//                                                                                      
fn mr_zone(p: vec3f, n: vec3f, c: vec4f, dir: vec4f, str: f32) -> f32 {
  let d = p - c.xyz; let r = length(d); if (r >= c.w) { return 0.0; }
  var f = 1.0 - r / c.w; f = f * f * (3.0 - 2.0 * f);
  let w = d / max(r, 1e-5);
  if (dot(dir.xyz, dir.xyz) > 0.25) { let th = acos(clamp(dot(w, dir.xyz), -1.0, 1.0)); f *= 1.0 - smoothstep(dir.w * 0.75, dir.w * 1.25 + 1e-3, th); }
  return f * str * mix(0.55, 1.15, saturate(dot(n, -w) * 0.8 + 0.45));
}

//                                     
fn mr_turn(a: vec3f, b: vec3f) -> mat3x3f {
  let k = cross(a, b); let d = dot(a, b); if (d < -0.95) { let ax = normalize(cross(a, select(vec3f(1, 0, 0), vec3f(0, 1, 0), abs(a.x) > 0.9))); return mat3x3f(ax * (2.0 * ax.x) - vec3f(1, 0, 0), ax * (2.0 * ax.y) - vec3f(0, 1, 0), ax * (2.0 * ax.z) - vec3f(0, 0, 1)); }
  let K = mat3x3f(vec3f(0, k.z, -k.y), vec3f(-k.z, 0, k.x), vec3f(k.y, -k.x, 0));
  return mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1) + K + K * K * (1.0 / (1.0 + d));
}

@compute @workgroup_size(8, 8) fn mr_resolve(@builtin(global_invocation_id) gid: vec3u) {
  let sz = textureDimensions(mr_vis); if (gid.x >= sz.x || gid.y >= sz.y) { return; }
  let px = vec2i(gid.xy); let vis = textureLoad(mr_vis, px, 0).xy;
  if (vis.x == 0u) { return; }
  let ii = vis.x - 1u; let t = vis.y * 3u;
  let i0 = mr_frm[ii]; let i1 = mr_frm[ii + 1u]; let i2 = bitcast<vec4f>(mr_frm[ii + 2u]); let i3 = bitcast<vec4f>(mr_frm[ii + 3u]);
  let va = mr_idx[t]; let vb = mr_idx[t + 1u]; let vc = mr_idx[t + 2u];
  let A = mr_attr[va]; let B = mr_attr[vb]; let C = mr_attr[vc];
  let pa = mr_P(va); let pb = mr_P(vb); let pc = mr_P(vc);
  let g = A.ao >> 16u;
  let X = mr_world(i0, g, 0u);
  let wa = mr_p(X, pa) + mr_off.xyz; let wb = mr_p(X, pb) + mr_off.xyz; let wc = mr_p(X, pc) + mr_off.xyz;

  //                                                                  
  let ca = OF.vp * vec4f(wa, 1.0); let cb = OF.vp * vec4f(wb, 1.0); let cc = OF.vp * vec4f(wc, 1.0);
  let ha = ca.xyw; let hb = cb.xyw; let hc = cc.xyw;
  let ra = cross(hb, hc); let rb = cross(hc, ha); let rc = cross(ha, hb);
  let Mi = transpose(mat3x3f(ra, rb, rc));
  let pix = vec2f(px) + 0.5; let ndc = vec3f(pix.x * OF.res.z * 2.0 - 1.0, 1.0 - pix.y * OF.res.w * 2.0, 1.0);
  let q = Mi * ndc; var qs = q.x + q.y + q.z; if (abs(qs) < 1e-30) { qs = 1e-30; }
  var bc = q / qs;
  let ex = Mi * vec3f(2.0 * OF.res.z, 0.0, 0.0); let ey = Mi * vec3f(0.0, -2.0 * OF.res.w, 0.0);
  let bx = (ex - bc * (ex.x + ex.y + ex.z)) / qs; let by = (ey - bc * (ey.x + ey.y + ey.z)) / qs;
  bc = clamp(bc, vec3f(0.0), vec3f(1.0)); bc /= max(bc.x + bc.y + bc.z, 1e-6);

  let kind = i0.w & 255u; let two = (i0.w & 256u) != 0u; let def = (i0.w & 512u) != 0u;
  let pos = wa * bc.x + wb * bc.y + wc * bc.z;
  let wdepth = dot(pos, OF.fwd.xyz);
  let Vw = -normalize(pos);

  var prevp: vec3f; var kelvin = i3.x;
  if (def) {
    let o = mr_cfg[0].x; let a = mr_prev[va - o]; let b = mr_prev[vb - o]; let c = mr_prev[vc - o];
    prevp = mr_p(X, a.xyz * bc.x + b.xyz * bc.y + c.xyz * bc.z) + mr_off.xyz;
    let kk = dot(bc, vec3f(a.w, b.w, c.w)); if (kk > 0.0) { kelvin = kk; }
  } else {
    prevp = mr_p(mr_world(i0, g, 3u), pa * bc.x + pb * bc.y + pc * bc.z) + mr_off.xyz;
  }
  let motion = g_motionOf(pos, prevp + OF.camDelta.xyz);

  //             
  let M = mr_m3(X);
  let C3 = mat3x3f(cross(M[1], M[2]), cross(M[2], M[0]), cross(M[0], M[1])); //                                   
  let sg = select(1.0, -1.0, dot(M[0], C3[0]) < 0.0);
  let N3 = C3 * sg; let Minv = transpose(N3);
  let Vo = mr_n(Minv * Vw, vec3f(0, 0, 1));
  var op = pa * bc.x + pb * bc.y + pc * bc.z;
  var e1 = pb - pa; var e2 = pc - pa;
  let fn_ = mr_n(cross(e1, e2), Vo);
  let na = select(of_octUnpack(A.n), fn_, A.n == 0u); let nb = select(of_octUnpack(B.n), fn_, B.n == 0u); let nc = select(of_octUnpack(C.n), fn_, C.n == 0u);
  var no = mr_n(na * bc.x + nb * bc.y + nc * bc.z, fn_);
  let back = two && dot(fn_, Vo) < 0.0;
  if (back) { no = -no; }
  //                                                                                
  var turn = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);
  if ((i0.w & 1024u) != 0u) {
    let rb = mr_cfg[1].y;
    let ra = mr_prev[va + rb - mr_cfg[0].x].xyz; let rq = mr_prev[vb + rb - mr_cfg[0].x].xyz; let rc = mr_prev[vc + rb - mr_cfg[0].x].xyz;
    op = ra * bc.x + rq * bc.y + rc * bc.z; e1 = rq - ra; e2 = rc - ra;
    let fr = mr_n(cross(e1, e2), fn_);
    var nr = mr_n(select(of_octUnpack(A.pad), fr, A.pad == 0u) * bc.x + select(of_octUnpack(B.pad), fr, B.pad == 0u) * bc.y + select(of_octUnpack(C.pad), fr, C.pad == 0u) * bc.z, fr);
    if (back) { nr = -nr; }
    turn = mr_turn(nr, no); no = nr;
  }

  var dpx = mr_fin3(e1 * bx.y + e2 * bx.z, vec3f(0)); var dpy = mr_fin3(e1 * by.y + e2 * by.z, vec3f(0));
  let d1 = B.uv - A.uv; let d2 = C.uv - A.uv;
  let p0 = mr_tab[A.part * 4u]; let p1 = mr_tab[A.part * 4u + 1u]; let p2 = mr_tab[A.part * 4u + 2u];
  let pf = bitcast<vec4f>(p2); let flags = p1.w >> 8u;
  var i = mk_default_in(op, no, length(dpx), p0.w);
  i.dpx = dpx; i.dpy = dpy; i.flags = flags; i.seed = pf.z;
  let det = d1.x * d2.y - d2.x * d1.y;
  if ((flags & 1u) == 0u && abs(det) > 1e-12) {
    i.uv = A.uv + d1 * bc.y + d2 * bc.z; i.ext = unpack2x16float(A.ext);
    i.duvx = mr_fin3(vec3f(d1 * bx.y + d2 * bx.z, 0), vec3f(0)).xy; i.duvy = mr_fin3(vec3f(d1 * by.y + d2 * by.z, 0), vec3f(0)).xy;
    let T = (e1 * d2.y - e2 * d1.y) / det; let Bt = (e2 * d1.x - e1 * d2.x) / det;
    i.tangent = mr_n(T - no * dot(T, no), i.tangent);
    let cr = cross(no, i.tangent); i.btan = select(cr, -cr, dot(cr, Bt) < 0.0);
  } else if ((flags & 1u) == 0u) {
    i.flags |= 1u; i.duvx = vec2f(length(dpx), 0); i.duvy = vec2f(0, length(dpy));
  } else { i.duvx = vec2f(length(dpx), 0); i.duvy = vec2f(0, length(dpy)); }
  i.edge = max(dot(bc, vec3f(A.edge, B.edge, C.edge)), 0.0);
  i.ao = dot(bc, vec3f(f32(A.ao & 65535u), f32(B.ao & 65535u), f32(C.ao & 65535u))) / 65535.0;
  i.age = pf.x; i.tint = bitcast<vec3f>(p0.xyz) * i2.xyz;
  //                                                             
  i.uvDose = i.ao * i.ao; i.ramDose = 0.5 * i.ao;

  var zc = vec4f(0.0); var zh = 0.0;
  let zn = min(p2.w & 255u, 8u); let zs = p2.w >> 8u;
  if (zn > 0u) {
    var zp = op; var zno = no;
    if (i0.y != MR_NONE) { let cp = mr_tx(mr_cfg[0].z + i0.y * 3u); zp = mr_p(cp, op); zno = normalize(mr_m3(cp) * no); }
    for (var k = 0u; k < zn; k++) {
      let li = zs + k; let zi = mr_cfg[0].y + mr_tab[mr_cfg[0].w + (li >> 2u)][li & 3u] * 3u;
      let zk = mr_tab[zi + 2u];
      let v = mr_zone(zp, zno, bitcast<vec4f>(mr_tab[zi]), bitcast<vec4f>(mr_tab[zi + 1u]), bitcast<f32>(zk.x));
      if (zk.y == 4u) { zh += v; } else { zc[min(zk.y, 3u)] += v; }
    }
  }
  let zm = 1.0 - exp(-1.5 * zc);
  i.heat = zm.x; i.deposit = zm.y; i.soot = zm.z; i.slag = zm.w;
  i.contact = 1.0 - (1.0 - saturate(pf.y)) * exp(-1.5 * zh);

  let xe0 = mr_cfg[1].x + A.part * 3u; let xe1 = mr_tab[xe0 + 1u]; let p3 = mr_tab[A.part * 4u + 3u];
  let R3 = mat3x3f(mr_n(M[0], vec3f(1, 0, 0)), mr_n(M[1], vec3f(0, 1, 0)), mr_n(M[2], vec3f(0, 0, 1)));
  var x: MkExtra;
  x.inst = i1.y; x.open = 1.0; x.pos = pos; x.wpos = pos + OF.cam.xyz; x.wn = normalize(R3 * no); x.toWorld = R3; x.restToWorld = R3;
  x.color = bitcast<vec4f>(mr_tab[xe0]); x.layoutScale = bitcast<f32>(xe1.x); x.batch = xe1.y; x.batchSeed = bitcast<f32>(xe1.z);
  x.zone = (flags >> 4u) & 15u; x.user = p3.zw; x.extra = bitcast<vec4f>(mr_tab[xe0 + 2u]);
${scene ? SCENE_MESH : ''}

  x.role = p1.w & 255u; x.emit = bitcast<vec3f>(p1.xyz); x.kelvin = kelvin; x.state = i2.w;
  ${mat.includes('var<private> ks_v') ? 'ks_v = select(va, 0xffffffffu, def); ks_sc = length(M[0]);' : ''} x.instanceSeed = bitcast<f32>(i1.z) + i3.z; x.part = A.part + 1u; x.time = OF.cam.w; x.moving = select(0.0, 1.0, kind != 32u);
  let o = of_material(i, transpose(turn) * Vo, x);

  var n = mr_n(N3 * (turn * mr_fin3(o.s.n, no)), Vw);
  let nv = dot(n, Vw); if (nv < 0.0) { n = mr_n(n - Vw * (nv - 0.02), Vw); }
  let ad = mr_n(M * (turn * mr_fin3(o.s.anisoDir, i.tangent)), vec3f(1, 0, 0));
  let alb = saturate(mr_fin3(o.s.albedo, vec3f(0.5)));
  let em = clamp(mr_fin3(o.emit, vec3f(0.0)), vec3f(0.0), vec3f(16000.0));
  textureStore(mr_o_normal, px, vec4f(n, saturate(mr_fin(o.s.rough, 0.5))));
  textureStore(mr_o_emission, px, vec4f(em, saturate(mr_fin(o.occl, 1.0))));
  textureStore(mr_o_motion, px, vec4f(mr_fin3(vec3f(motion, 0), vec3f(0)).xy, i3.y, 0.0));
  textureStore(mr_o_source, px, gp_source(A.part + 1u, ad, saturate(mr_fin(o.s.f0, 0.04)), max(kelvin, 0.0), i1.y));
  mr_tmp[gid.y * sz.x + gid.x] = vec4u(pack4x8unorm(gp_albedo(alb, mr_fin(o.s.metal, 0.0))), bitcast<u32>(wdepth),
    gp_id(kind, mr_fin(o.selfShadow, 0.0), i1.x),
    pack4x8unorm(saturate(vec4f(mr_fin3(vec3f(o.s.aniso, o.s.coat, o.s.coatRough), vec3f(0)), mr_fin(o.s.sheen, 0.0)))));
}
`;

const SCENE_MESH = /* wgsl */ `
  if (i1.y != 0u && f32(i1.y) <= rmS[0].z) {
    let ri = u32(rmS[0].y) + (i1.y - 1u) * 3u; var RX = MrX(rmS[ri], rmS[ri + 1u], rmS[ri + 2u]);
    if (i0.y != MR_NONE) { RX = mr_cat(RX, mr_tx(mr_cfg[0].z + i0.y * 3u)); }
    let RM = mr_m3(RX); x.restToWorld = mat3x3f(normalize(RM[0]), normalize(RM[1]), normalize(RM[2]));
    x.wpos = mr_p(RX, op); x.wn = x.restToWorld * no;
  }
  x.open = rm_open(x.wpos, x.wn);
  i = rm_expose(i, x.wn, i.ao * i.ao * mix(0.6, 1.0, x.open), transpose(x.restToWorld));
  x.causes = rm_causes(x.wpos, x.wn);
  i = rm_merge(i, x.causes);`;
