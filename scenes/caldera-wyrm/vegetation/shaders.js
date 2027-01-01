import * as OP from './offpath.js';
export const NA = 8,
  NE = 2,
  ELEV = [0.02, 0.5],
  TILE = 128,
  CHUNK = 64;
import * as VD from './detail.js';
const f = (x) => (+x).toFixed(5);

export const SHAPE = /* wgsl */ `
fn vg_h(x: f32) -> f32 { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }

fn vg_shape(st: i32, u: f32, v: f32, sd: f32, fine: f32) -> vec2f {
  let av = abs(v);
  if (st >= 4) {
    let bark = 0.8 + 0.4 * vg_h(floor(v * 3.0 + sd * 7.0) + floor(u * 6.0 + sd * 3.0) * 0.37);
    return vec2f(1.0, mix(1.0, bark, fine));
  }
  if (st == 3) {
    let w = (1.0 - u) * 0.9 + 0.1; return vec2f(select(0.0, 1.0, av < w), 0.7 + 0.6 * u);
  }
  var env: f32; var cov: f32; var det: f32;
  if (st == 0) {
    env = sin(3.14159 * clamp(u * 0.92 + 0.08, 0.0, 1.0)); env = sqrt(env) * (1.1 - 0.5 * u);
    let k = u * 7.0 - av * 1.6 + sd * 5.0 + step(0.0, v) * 0.5; let id = floor(k); let f = fract(k);
    let reach = env * (0.65 + 0.5 * vg_h(id + sd * 31.0));
    let tw = 1.0 - abs(f - 0.5) * 2.0;
    let needle = 0.5 + 0.5 * sin(av * 40.0 + id);
    cov = select(0.0, 1.0, (av < reach && tw > 0.25 + 0.3 * av + 0.15 * needle) || av < 0.12 * (1.0 - u) + 0.05);
    det = 0.55 + 0.55 * tw + 0.45 * av;
  } else if (st == 1) {
    env = smoothstep(0.0, 0.35, u) * (1.0 - smoothstep(0.7, 1.05, u) * 0.8);
    let k = (u * 9.0 - av * 3.0) + sd * 9.0 + step(0.0, v) * 0.37; let id = floor(k); let f = fract(k);
    let reach = env * (0.55 + 0.6 * vg_h(id * 1.7 + sd * 17.0));
    let tw = 1.0 - abs(f - 0.5) * 2.0;
    cov = select(0.0, 1.0, (av < reach && tw > 0.2 + 0.45 * av) || (av < 0.3 * env));
    det = 0.5 + 0.6 * av + 0.3 * u + 0.25 * tw;
  } else {
    env = sqrt(max(sin(3.14159 * clamp(u, 0.0, 1.0)), 0.0));
    let g = vec2f(u * 4.0, v * 2.0 + 0.5 * floor(u * 4.0)) + sd * 3.0; let id = floor(g); let f = fract(g) - 0.5;
    let r = vg_h(id.x * 7.0 + id.y * 13.0);
    let o = f + (vec2f(r, fract(r * 7.3)) - 0.5) * 0.3;
    let e = length(o * vec2f(1.0, 1.5));
    cov = select(0.0, 1.0, av < env * 1.05 && e < 0.48 && r > 0.15);
    det = 0.7 + 0.6 * r;
  }
  return vec2f(cov, det);
}
struct vg_Q { p: vec3f, uv: vec2f, n: vec3f };

fn vg_quad(a: vec3f, ra: f32, b: vec3f, rb: f32, st: i32, c: vec2f, tv: vec3f, grow: f32, minw: f32) -> vg_Q {
  var q: vg_Q; let ax = b - a; let L = max(length(ax), 1e-5); let d = ax / L;
  var sd = cross(d, tv); let sl = length(sd);
  if (sl < 1e-3) { sd = normalize(cross(tv, vec3f(0.3, 1.0, 0.1))); } else { sd /= sl; }
  let side = c.y * 2.0 - 1.0;
  if (st >= 4) {
    let w = max(mix(ra, rb, c.x), minw);
    q.p = mix(a, b, c.x) + sd * side * w + d * (c.x * 2.0 - 1.0) * w * 0.5;
    q.n = normalize(sd * side * 0.9 + tv * 0.6);
  } else {
    let w = max(ra * grow, minw);

    let along = normalize(cross(tv, sd)); let m = (a + b) * 0.5;
    let pl = ax - tv * dot(ax, tv) * 0.6; let ext = max(length(pl), w * 1.6);
    let dir = select(along, normalize(pl), length(pl) > 1e-4);
    let e2 = dir * ext + along * select(0.0, w, sl < 0.3);
    q.p = m + e2 * (c.x - 0.5) + sd * side * w;
    q.n = normalize(sd * side * 0.7 + tv * 0.5 + vec3f(0, 0.6, 0) + d * (c.x - 0.3) * 0.6);
  }
  q.uv = vec2f(c.x, side); return q;
}
fn vg_corner(i: u32) -> vec2f {
  var k = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(1, 1), vec2f(0, 0), vec2f(1, 1), vec2f(0, 1)); return k[i % 6u];
}

fn vg_amb(ao: f32, n: vec3f, leaf: f32) -> f32 { return (0.08 + 0.92 * ao) * (0.6 + 0.4 * n.y) * mix(0.8, 1.0, leaf); }
`;

const MODELS = /* wgsl */ `
struct vg_M { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };

@in ro vg_mod: array<vg_M>;
`;

export const BAKE =
  SHAPE +
  MODELS +
  /* wgsl */ `
@in ro vg_prim: array<vec4f>;
struct vg_J { v: vec4f, x: vec4f, s: vec4f, e: vec4f };
@in ro vg_job: array<vg_J>;
@in uniform vg_bu: vec4f;
struct vg_BO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) n: vec3f, @location(2) sun: vec4f,
  @location(3) k: vec4f, @location(4) tc: vec2f };
fn vg_xf(J: vg_J, l: vec3f) -> vec3f {
  return vec3f((J.x.x * l.x - J.x.y * l.z) * J.x.z, l.y, (J.x.y * l.x + J.x.x * l.z) * J.x.z);
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> vg_BO {
  var o: vg_BO; o.pos = vec4f(2, 2, 0, 1);
  let J = vg_job[ii]; let M = vg_mod[u32(J.v.w)]; let pi = vi / 6u;
  if (f32(pi) >= M.a.y) { return o; }
  let b = (u32(M.a.x) + pi) * 4u; let A = vg_prim[b]; let B = vg_prim[b + 1u]; let S = vg_prim[b + 2u];
  let K = vg_prim[b + 3u];
  let tv = J.v.xyz; let rt = normalize(cross(vec3f(0, 1, 0), tv)); let up = cross(tv, rt);
  let c = vec3f(0, J.e.z, 0); let a = vg_xf(J, A.xyz); let e = vg_xf(J, B.xyz);
  let st = i32(K.y);
  let q = vg_quad(a, A.w, e, B.w, st, vg_corner(vi), tv, 1.0, J.e.y * 1.2 / vg_bu.z);
  let r = q.p - c; let tc = vec2f(dot(r, rt) / J.e.x, dot(r, up) / J.e.y);
  let z = clamp(0.5 + 0.45 * dot(r, tv) / J.e.w, 0.01, 0.99);
  let cl = clamp(tc, vec2f(-1), vec2f(1));
  let px = vec2f(J.s.z + 0.5 + cl.x * 0.5, J.s.w - vg_bu.w + 0.5 - cl.y * 0.5) / vg_bu.xy;
  o.pos = vec4f(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, z, 1.0);
  o.uv = q.uv; o.n = q.n; o.k = K; o.tc = tc;
  o.sun = S; return o;
}
struct vg_BF { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: vg_BO) -> vg_BF {
  let st = i32(i.k.y + 0.5); let sh = vg_shape(st, i.uv.x, i.uv.y, i.k.w, 1.0);
  if (sh.x < 0.5 || abs(i.tc.x) > 0.985 || abs(i.tc.y) > 0.985) { discard; }
  let leaf = select(1.0, 0.0, st >= 4);
  let am = vg_amb(i.k.x, normalize(i.n), leaf) * sh.y;
  let d = min(sh.y, 1.3) * 0.75;
  return vg_BF(vec4f(min(am * 0.6, 1.0), leaf, i.k.w, 1.0), i.sun * d);
}`;

export const RESOLVE = /* wgsl */ `
@in tex sa; @in tex sb; @out tex da: rgba8unorm; @out tex db: rgba8unorm; @in uniform vg_ru: vec4f;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(sa) / 2u; if (id.x >= d.x || id.y >= d.y) { return; }
  var a = vec4f(0); var b = vec4f(0);
  for (var k = 0; k < 4; k++) {
    let p = vec2i(id.xy) * 2 + vec2i(k & 1, k >> 1); a += textureLoad(sa, p, 0); b += textureLoad(sb, p, 0);
  }
  textureStore(da, vec2i(id.xy) + vec2i(0, i32(vg_ru.x)), a * 0.25);
  textureStore(db, vec2i(id.xy) + vec2i(0, i32(vg_ru.x)), b * 0.25);
}`;

export const COMMON =
  MODELS +
  /* wgsl */ `
struct vg_I { a: vec4f, b: vec4f, c: vec4f, d: vec4f };

struct vg_V { a: vec4f, b: vec4f, sun: vec4f, amb: vec4f, ind: vec4f, c: vec4f, d: vec4f, s0: vec4f, s1: vec4f };
struct vg_U { k: vec4f, l: vec4f, m: vec4f, n: vec4f, o: vec4f, p: vec4f, q: vec4f };

@in uniform vg_u: vg_U;
` +
  OP.COMMON_Q;

export const CULL =
  COMMON +
  /* wgsl */ `
@in ro vg_ins: array<vg_I>;
@in rw vg_vis: array<vg_V>;
@in rw vg_arg: array<atomic<u32>>;
@in rw vg_chk: array<vec2u>;
struct vg_L { sun: vec4f, amb: vec4f, ind: vec4f };
@in rw vg_lc: array<vg_L>;
@in ro vg_sway: array<vec4f>;
fn vg_probe(p: vec3f, n: vec3f, so: f32, ind: f32) -> vec3f {
  var s = surfacePoint(p, n, 4.0, SURFACE_ROCK); var m = defaultMaterial(n);
  m.albedo = vec3f(0.08); m.rough = 1.0; m.spec = 0.0; m.sunOcc = so; m.indirect = ind;
  return max(lightSurfaceVis(s, m).rgb, vec3f(0)) / 0.08;
}
fn vg_sw(slot: f32, t: f32) -> vec4f {
  if (slot < 0.0) { return vec4f(0); }
  let n = u32(vg_u.m.x); let x = clamp(t * vg_u.m.y, 0.0, f32(n) - 1.001); let i = u32(x); let o = u32(slot) * n + i;
  return mix(vg_sway[o], vg_sway[o + 1u], fract(x));
}
fn vg_breeze(t: f32, ph: f32) -> f32 { return sin(t * 1.3 - ph) * 0.6 + sin(t * 2.9 - ph * 1.7) * 0.4 + 0.5; }
${VD.CULL}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (f32(i) >= vg_u.k.x) { return; }
  var I = vg_ins[i]; I.a.w *= vg_u.o.z; ${VD.CULL_PRE} let M = vg_mod[u32(I.b.w)]; let h = I.a.w;
  let c = I.a.xyz + vec3f(0, h * 0.5, 0); let R = h * max(0.6, M.a.z * I.b.z) + 0.5;
  let r = c - F.eye.xyz; let z = dot(r, F.fwd.xyz); if (z < -R) { return; }
  let tx = length(F.right.xyz); let ty = length(F.up.xyz);
  let x = dot(r, F.right.xyz / tx); let y = dot(r, F.up.xyz / ty);
  if (abs(x) > z * tx + R * 1.2 || abs(y) > z * ty + R * 1.2) { return; }
  let px = h / (max(z, 0.5) * ty * 2.0) * 1080.0;
  if (px < vg_u.o.x) { return; }
  let hero = floor(I.d.w / 4096.0); let slotS = I.d.w - hero * 4096.0 - 1.0;
  var hk = 0.0;
  if (hero > 0.5) { hk = smoothstep(vg_u.k.y * 0.8, vg_u.k.y * 1.2, px); }

  var L = vg_lc[i];
  if (L.amb.w < 0.5 || px > 60.0 || (i + u32(vg_u.p.x)) % 8u == 0u || vg_u.p.y > 0.5) {
    let top = I.a.xyz + vec3f(0, h * 0.8, 0); let off = SUN * (M.a.z * h * I.b.z + 1.0);
    let nA = normalize(vec3f(-r.x, 0.0, -r.z) * 0.6 / max(length(r.xz), 1e-3) + vec3f(0, 1, 0));
    let amb = vg_probe(top, nA, 0.0, 0.0);
    var ind = vec3f(0);
    if (distance(top, VENT) < 900.0 || distance(top, POND) < 700.0) { ind = max(vg_probe(top, nA, 0.0, 1.0) - amb, vec3f(0)); }
    let sp = top + off; let lit = vg_probe(sp, SUN, 1.0, 0.0); var sun = vec3f(0);
    if (lit.r > amb.r * 1.5) { sun = max(lit - vg_probe(sp, SUN, 0.0, 0.0), vec3f(0)); }
    if (px > 60.0) {
      let s2 = I.a.xyz + vec3f(0, h * 1.05, 0) + SUN * 0.5;
      sun = max(sun, vg_probe(s2, SUN, 1.0, 0.0) - vg_probe(s2, SUN, 0.0, 0.0));
    }
    L = vg_L(vec4f(sun, 0), vec4f(amb, 1), vec4f(ind, 0)); vg_lc[i] = L;
  }
  let sun = L.sun.rgb; let amb = L.amb.rgb; let ind = L.ind.rgb;
  var V: vg_V; V.a = I.a; V.b = I.b; V.sun = vec4f(sun, I.c.z); V.amb = vec4f(amb, hk); V.ind = vec4f(ind, I.c.x);
  V.c = vec4f(I.c.y, I.c.w, I.d.z, px); ${VD.CULL_POST} V.d = vec4f(I.d.xy, f32(i % 1024u), hero - 1.0);
  let ph = dot(I.a.xz, vg_u.n.xy) * 0.08 + I.c.y * 6.28; let fl = M.a.w * vg_u.n.z * smoothstep(30.0, 90.0, px);
  let g = vec4f(vec3f(M.a.w), min(M.a.w, 1.2)) * vg_u.m.z; let wd = vec4f(vg_u.n.x, 0.0, vg_u.n.y, 0.0) * fl;
  let calm = vec4f(0, 0, 0, 0.12 * min(M.a.w, 1.0));
  V.s0 = vg_sw(slotS, vg_u.k.z) * g + wd * vg_breeze(vg_u.k.z, ph) + calm;
  V.s1 = vg_sw(slotS, vg_u.k.w) * g + wd * vg_breeze(vg_u.k.w, ph) + calm;
  V.d.w = clamp(px / vg_u.o.y, 0.3, 1.0);
  ${OP.CULL_PRE}
  let slot = atomicAdd(&vg_arg[1], 1u); vg_vis[slot] = V;
  ${OP.CULL_POST}
  if (hk > 0.0) {
    let nc = (u32(ceil(M.a.y * V.d.w)) + ${CHUNK - 1}u) / ${CHUNK}u; let at = atomicAdd(&vg_arg[5], nc);
    for (var k = 0u; k < nc; k++) { vg_chk[at + k] = vec2u(slot, k); }
  }
}`;

const LIGHT = /* wgsl */ `
@in ro vg_vis: array<vg_V>;
@in tex vg_ta; @in tex vg_tb;
const VG_ID = 7.0;
fn vg_albedo(V: vg_V, M: vg_M, leaf: f32, tint: f32) -> vec3f {
  let t = V.c.x; var g = M.c.rgb * (0.8 + 0.4 * t) * (0.85 + 0.3 * tint);
  g *= mix(vec3f(0.95, 1.0, 1.08), vec3f(1.06, 1.0, 0.92), fract(t * 7.31));
  g = mix(g, vec3f(0.065, 0.038, 0.022) * (0.7 + 0.6 * tint), sat(V.c.z * smoothstep(0.2, 0.9, tint + V.c.z * 0.5)));
  return mix(M.d.rgb * (0.85 + 0.3 * t), g, leaf);
}

fn vg_light(V: vg_V, alb: vec3f, am: f32, sn: f32, leaf: f32, y: f32, v: vec3f) -> vec3f {
  let open = mix(1.0, mix(0.3, 1.0, smoothstep(0.1, 1.0, y)), V.c.y);
  let lit = select(smoothstep(V.sun.w - 0.15, V.sun.w + 0.15, y), 1.0, V.sun.w < 0.01);
  var S = V.sun.rgb * vg_u.l.x * lit; S = mix(vec3f(luma(S)), S, vg_u.o.w);
  let nearT = smoothstep(60.0, 200.0, V.c.w); let ambG = vg_u.l.y * mix(1.15, 1.0, nearT);

  let mu = dot(v, SUN); let back = 1.0 + 0.35 * mu * leaf;
  var c = alb * (V.amb.rgb * ambG * am * open + S * sn * back * mix(1.0, 1.15, nearT) + V.ind.rgb * (0.4 + 0.6 * am) * (1.0 - 0.5 * y));
  let fw = max(-mu, 0.0);
  c += alb * vec3f(1.3, 1.5, 0.5) * S * leaf * vg_u.l.z * (0.1 + 1.5 * fw * fw * fw) * am * am;

  c += V.amb.rgb * 0.006 * leaf * am * am * open;

  return c / (1.0 + max(luma(c) - 0.12, 0.0) * 2.0);
}
fn vg_dither(p: vec2f, s: f32) -> f32 { return fract(ign(p) + F.prm.x * 0.618034 + s * 0.7548); }
fn vg_bend(y: f32) -> f32 { let q = y * y; return 0.45 * q + 0.55 * q * q; }
fn vg_at(t: u32, cols: u32, tile: f32, uv: vec2f, lod: f32) -> vec2f {
  let dim = vec2f(textureDimensions(vg_ta, 0)) / tile;
  let m = min(0.5, 0.5 * exp2(ceil(lod)) / tile);
  return (vec2f(f32(t % cols), f32(t / cols)) + clamp(uv, vec2f(m), vec2f(1.0 - m))) / dim;
}
`;

export const FAR =
  COMMON +
  LIGHT +
  /* wgsl */ `
struct vg_FO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) p: vec3f, @location(2) @interpolate(flat) id: vec4u,
  @location(3) k: vec4f, @location(4) cur: vec4f, @location(5) old: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> vg_FO {
  var o: vg_FO; let V = vg_vis[ii]; o.pos = vec4f(2, 2, 0, 1);
  if (V.amb.w >= 1.0) { return o; }
  let mi = u32(V.b.w); let M = vg_mod[mi];
  var k = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = k[vi];
  let c = V.a.xyz + vec3f(0, M.b.z * V.a.w, 0); let tv = normalize(F.eye.xyz - c);
  let lx = V.b.x * tv.x + V.b.y * tv.z; let lz = -V.b.y * tv.x + V.b.x * tv.z;
  let az = fract(atan2(lz, lx) / 6.2831853 + 1.0) * ${NA}.0;
  let el = clamp(asin(clamp(tv.y, -1.0, 1.0)) / ${f(ELEV[1])}, 0.0, 1.0);
  let j0 = u32(floor(az)) % ${NA}u; let j1 = (j0 + 1u) % ${NA}u;
  let rt = normalize(cross(vec3f(0, 1, 0), tv)); let up = cross(tv, rt);
  let off = rt * q.x * M.b.x * V.b.z * V.a.w + up * q.y * M.b.y * V.a.w;
  let ly = clamp(M.b.z + off.y / V.a.w, 0.0, 1.2); let bend = vg_bend(ly);
  let base = c + off + vec3f(V.d.x, 0, V.d.y) * ly * V.a.w + tv * M.a.z * V.a.w * V.b.z * 0.35;
  let p = base + V.s0.xyz * bend * V.a.w; let pp = base + V.s1.xyz * bend * V.a.w;
  o.pos = toClip(p); o.cur = o.pos; o.old = F.pvp * vec4f(pp - F.eye.xyz, 1.0);
  o.uv = vec2f(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5); o.p = p;
  let e = select(0u, ${NA}u, el > 0.55);
  o.id = vec4u(ii, mi * ${NA * NE}u + j0 + e, mi * ${NA * NE}u + j1 + e, 0u);
  let lod = log2(max(${f(TILE)} / max(V.c.w * M.b.y * 2.0 * F.res.y / 1080.0, 0.5), 1.0));
  o.k = vec4f(smoothstep(0.35, 0.65, fract(az)), ly, min(lod, 5.0), 0.0); return o;
}
${VD.FAR_FN}
@fragment fn fs(i: vg_FO) -> SurfaceOut {
  let V = vg_vis[i.id.x]; let lod = i.k.z; let cols = u32(vg_u.m.w); let w = i.k.x;
  let ua = vg_at(i.id.y, cols, ${f(TILE)}, i.uv, lod); let ub = vg_at(i.id.z, cols, ${f(TILE)}, i.uv, lod);
  var A = textureSampleLevel(vg_ta, sLin, ua, lod);
  if (w > 0.0) { A = mix(A, textureSampleLevel(vg_ta, sLin, ub, lod), w); }

  let nz = vg_dither(i.pos.xy, V.d.z); let far = smoothstep(0.5, 4.0, lod);
  let thr = vd_thr(vg_mod[u32(V.b.w)].e, mix(0.5, vg_u.l.w, far) + (nz - 0.5) * mix(0.3, 0.25, far), nz, far, i.k.y);
  if (A.a < max(thr, 0.06)) { discard; }
  if (V.amb.w > 0.0 && vg_dither(i.pos.xy + 17.0, 0.3) < V.amb.w) { discard; }
  var B = textureSampleLevel(vg_tb, sLin, ua, lod);
  if (w > 0.0) { B = mix(B, textureSampleLevel(vg_tb, sLin, ub, lod), w); }
  let M = vg_mod[u32(V.b.w)];
  let a = A.rgb / A.a; let sn = B[u32(V.ind.w)] / A.a / 0.75;
  let alb = vg_albedo(V, M, a.y, a.z); let v = normalize(F.eye.xyz - i.p);
  let vq = vd_crown(M.e, a.x / 0.6, sn, lod, a.y, i.k.y);
  let c = vg_light(V, alb, vq.x, vq.y, a.y, i.k.y, v);
  return surfaceOut(c, vg_u.n.w, clipMotion(i.cur, i.old), VG_ID, normalize(v + vec3f(0, 1, 0)), alb, sat(sn * 2.0));
}`;

export const NEAR =
  COMMON +
  LIGHT +
  SHAPE +
  /* wgsl */ `
@in ro vg_prim: array<vec4f>; @in ro vg_chk: array<vec2u>;
struct vg_NO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) p: vec3f, @location(2) @interpolate(flat) id: vec2u,
  @location(3) k: vec4f, @location(4) cur: vec4f, @location(5) old: vec4f, @location(6) @interpolate(flat) ex: vec2f };
fn vg_rot(V: vg_V, l: vec3f) -> vec3f {
  return vec3f((V.b.x * l.x - V.b.y * l.z) * V.b.z, l.y, (V.b.y * l.x + V.b.x * l.z) * V.b.z);
}

fn vg_move(V: vg_V, l: vec3f, tw: f32, sw: vec4f, t: f32, R: f32) -> vec3f {

  let ph = 0.5 + 0.5 * sin(l.x * 9.0 + l.y * 13.0 + l.z * 7.0 + V.d.z);
  let y = max(l.y, 0.0); let b = vg_bend(y);
  var o = sw.xyz * b; o.y -= dot(sw.xz, sw.xz) * b * 0.5;
  let rad = length(l.xz); let out = sat(rad / max(R, 0.05)); let arm = out * out * (3.0 - 2.0 * out) * min(R, 0.5);
  let hit = max(sw.w - 0.15, 0.0);
  let gd = sw.xz / max(length(sw.xz), 1e-3); let dir = l.xz / max(rad, 1e-3);
  let face = dot(dir, -gd);
  let push = length(sw.xz);

  let k = 1.0 + 0.6 * face;
  o += vec3f(gd.x, 0.0, gd.y) * push * 2.2 * k * arm;
  o.y -= (push * 0.9 + hit * 0.10) * arm * (0.7 + 0.6 * ph);

  let w = t * 8.0 + ph * 9.0 + l.y * 6.0 + V.d.z;
  let amp = (0.012 * min(sw.w * 8.0, 1.0) + 0.16 * hit) * arm;
  o += vec3f(sin(w), 1.3 * sin(w * 1.31 + 1.7), cos(w * 0.87 + 0.6)) * amp;

  let w2 = t * 21.0 + tw * 90.0;
  o += vec3f(sin(w2), cos(w2 * 1.2), sin(w2 * 0.8 + 2.0)) * (0.006 * hit * (0.3 + out));
  return o;
}
fn vg_world(V: vg_V, l: vec3f, off: vec3f) -> vec3f {
  return V.a.xyz + (l + off + vec3f(V.d.x, 0, V.d.y) * max(l.y, 0.0)) * V.a.w;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> vg_NO {
  var o: vg_NO; o.pos = vec4f(2, 2, 0, 1);
  let ch = vg_chk[ii]; let V = vg_vis[ch.x]; let M = vg_mod[u32(V.b.w)];
  let pi = ch.y * ${CHUNK}u + vi / 6u; if (f32(pi) >= ceil(M.a.y * V.d.w)) { return o; }
  let b = (u32(M.a.x) + pi) * 4u; let A = vg_prim[b]; let B = vg_prim[b + 1u]; let S = vg_prim[b + 2u];
  let K = vg_prim[b + 3u];
  let st = i32(K.y); let leaf = select(1.0, 0.0, st >= 4);
  let la = vg_rot(V, A.xyz); let lb = vg_rot(V, B.xyz); let R = M.a.z * V.b.z;
  let tw = select(0.5, K.w, st < 4);
  let ob = vg_move(V, lb, tw, V.s0, vg_u.k.z, R); var oa = ob;
  if (st >= 4) { oa = vg_move(V, la, tw, V.s0, vg_u.k.z, R); }
  let wa = vg_world(V, la, oa); let wb = vg_world(V, lb, ob);
  let pb = vg_world(V, lb, vg_move(V, lb, tw, V.s1, vg_u.k.w, R));
  let tv = normalize(F.eye.xyz - wb); let fp = distance(F.eye.xyz, wb) * F.prm.y;
  let grow = inverseSqrt(V.d.w);
  let q = vg_quad(wa, A.w * V.a.w, wb, B.w * V.a.w, st, vg_corner(vi), tv, grow, fp * 0.4);
  o.pos = toClip(q.p); o.cur = o.pos; o.old = F.pvp * vec4f(q.p + (pb - wb) - F.eye.xyz, 1.0);
  o.uv = q.uv; o.p = q.p; o.id = vec2u(ch.x, u32(st));
  var sn = S[u32(V.ind.w)];
  if (st >= 4) { sn *= 0.3 + 1.4 * sat(dot(q.n, SUN) * 0.8 + 0.3); }
  o.k = vec4f(vg_amb(K.x, q.n, leaf), sn, (la.y + lb.y) * 0.5, K.w);
  o.ex = vec2f((A.w * V.a.w * grow) / fp, max(V.s0.w - 0.15, 0.0));
  return o;
}
@fragment fn fs(i: vg_NO) -> SurfaceOut {
  let st = i32(i.id.y);
  var sh = vg_shape(st, i.uv.x, i.uv.y, i.k.w, 1.0);
  if (i.ex.x < 1.2 && st < 4) { sh = vec2f(select(0.0, 1.0, abs(i.uv.y) < 0.75 * sin(3.14159 * i.uv.x) + 0.1), 1.0); }
  if (sh.x < 0.5) { discard; }
  let V = vg_vis[i.id.x];
  if (V.amb.w < 1.0 && vg_dither(i.pos.xy + 17.0, 0.3) >= V.amb.w) { discard; }
  let M = vg_mod[u32(V.b.w)]; let leaf = select(1.0, 0.0, st >= 4);
  let alb = vg_albedo(V, M, leaf, i.k.w) * (1.0 + 0.2 * min(i.ex.y, 1.0) * leaf); let v = normalize(F.eye.xyz - i.p);
  let sn = i.k.y * min(sh.y, 1.3);
  let c = vg_light(V, alb, i.k.x * sh.y, sn, leaf, i.k.z, v);
  return surfaceOut(c, vg_u.n.w, clipMotion(i.cur, i.old), VG_ID, normalize(v + vec3f(0, 1, 0)), alb, sat(sn * 2.0));
}
`;

export const CAST = /* wgsl */ `
@in ro vg_cp: array<vec4f>; @in ro vg_ci: array<vec4f>;
@vertex fn vsCaster(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let I = vg_ci[ii * 3u]; let J = vg_ci[ii * 3u + 1u]; let K = vg_ci[ii * 3u + 2u];
  let pi = vi / 6u; if (f32(pi) >= K.y) { return vec4f(2, 2, 0, 1); }
  let b = (u32(K.x) + pi * u32(K.z)) * 4u; let A = vg_cp[b]; let B = vg_cp[b + 1u]; let S = vg_cp[b + 3u];
  var k = array<vec2f, 6>(vec2f(0, -1), vec2f(1, -1), vec2f(1, 1), vec2f(0, -1), vec2f(1, 1), vec2f(0, 1));
  let q = k[vi % 6u];
  let l = mix(A.xyz, B.xyz, q.x); let leaf = S.y < 3.5;
  let w = select(mix(A.w, B.w, q.x) * 1.2, A.w * 0.75 * sqrt(K.z), leaf);
  var p = vec3f((J.x * l.x - J.y * l.z) * J.z, l.y, (J.y * l.x + J.x * l.z) * J.z);
  let side = normalize(cross(SUN, vec3f(0.0, 1.0, 0.0))); let up = cross(side, SUN);
  p += (side * q.y + up * (q.x - 0.5) * select(0.0, 1.5, leaf)) * w;
  return casterClip(I.xyz + p * I.w);
}`;

export const SELECT = OP.select(COMMON);
