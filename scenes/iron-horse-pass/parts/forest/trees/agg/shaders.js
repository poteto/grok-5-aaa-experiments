//

export function directions(n0 = 6, n1 = 3, n2 = 0) {
  const D = [];
  const ring = (n, el, off) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + off) / n) * Math.PI * 2,
        e = (el * Math.PI) / 180;
      D.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
    }
  };
  ring(n0, 6, 0);
  if (n1) ring(n1, 48, 0.25);
  if (n1) D.push([0, 1, 0]);
  if (n2) ring(n2, -35, 0.5);
  return D;
}
export function basis(d) {
  let r = Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [d[2], 0, -d[0]];
  const l = Math.hypot(...r);
  r = r.map((v) => v / l);
  return [r, [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]]];
}
const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(5)).join(',')})`;
export const NSLOT = 16;

export const DEFS = (D) => /*wgsl*/ `
const AD = ${D.length}u;
const NSL = ${NSLOT}u;
var<private> ADV = array<vec3f, ${D.length}>(${D.map(v3).join(',')});
var<private> ADR = array<vec3f, ${D.length}>(${D.map((d) => v3(basis(d)[0])).join(',')});
var<private> ADU = array<vec3f, ${D.length}>(${D.map((d) => v3(basis(d)[1])).join(',')});
struct ACl { c: vec4f, m: vec4u, s: vec4f }; // c: centre, depth half range. m: first tile, wood slot, first element. s: strand scale, fill, texel size, most strands
struct ATile { o: vec4f, m: vec4u }; // o: offset x,y in plane, half w, half h. m: texel offset, w, h, ss offset
// The resolver builds an intermediate texel and stores
// 16-bit texels, two per word: bits 0-2 coverage in quarters, 3-7 light sample, 8-12 shade over 0.3..1.85, 13-15 direction from the spray centre
`;

export const BAKE = (strand, PER, RL) => /*wgsl*/ `
struct AgF { sunDir: vec4f };
var<private> agf = AgF(vec4f(0.0, 1.0, 0.0, 0.0));
@group(0) @binding(0) var<storage, read> elems: array<Elem>;
@group(0) @binding(1) var<storage, read> cls: array<ACl>;
@group(0) @binding(2) var<storage, read> tiles: array<ATile>;
@group(0) @binding(3) var<storage, read> items: array<vec2u>; // element index in cluster | slot << 24, cluster
@group(0) @binding(4) var<storage, read_write> ss: array<atomic<u32>>;
@group(0) @binding(5) var<uniform> bu: vec4u;
${strand.replace(/\bframe\./g, 'agf.')}
fn agTri(p0: vec2f, p1: vec2f, p2: vec2f, key: u32, dim: vec2i, base: u32) {
  let lo = max(vec2i(ceil(min(min(p0, p1), p2) - 0.5)), vec2i(0)); let hi = min(min(vec2i(floor(max(max(p0, p1), p2) - 0.5)), dim - 1), lo + vec2i(128));
  if (any(hi < lo)) { return; }
  let e1 = p1 - p0; let e2 = p2 - p0; let ar = e1.x * e2.y - e1.y * e2.x;
  if (abs(ar) < 1e-7) { return; }
  let inv = 1.0 / ar;
  let db1 = vec2f(e2.y, -e2.x) * inv; let db2 = vec2f(-e1.y, e1.x) * inv;
  for (var y = lo.y; y <= hi.y; y++) {
    let q = vec2f(f32(lo.x) + 0.5, f32(y) + 0.5) - p0;
    var b1 = dot(q, db1); var b2 = dot(q, db2);
    let row = base + u32(y * dim.x);
    for (var x = lo.x; x <= hi.x; x++) {
      if (b1 >= 0.0 && b2 >= 0.0 && b1 + b2 <= 1.0) { atomicMax(&ss[row + u32(x)], key); }
      b1 += db1.x; b2 += db2.x;
    }
  }
}
@compute @workgroup_size(64) fn bake(@builtin(global_invocation_id) g: vec3u) {
  let gi = g.x + g.y * 32768u * 64u; let it = gi / ${PER}u; let sub = gi % ${PER}u;
  if (it >= bu.y) { return; }
  let I = items[bu.x + it]; let C = cls[I.y]; let ei = I.x & 0x1fffu;
  let X = elems[C.m.z + ei]; let kind = X.l.w & 15u; let wood = kind >= 4u;
  if (wood && sub > 0u) { return; }
  let w = select(X.c.w * C.s.y, X.c.w, wood);
  let want = clamp(2.0 * length(X.a.xyz) * X.c.w * C.s.x, 1.0, C.s.w);
  let cnt = max(want, ${RL.minCount}.0 * saturate(want / ${RL.w0.toFixed(2)}));
  let m = select(0.0, saturate((want - ${RL.w0.toFixed(2)}) / ${RL.w1.toFixed(2)}), want > ${RL.w0.toFixed(2)});
  var E: Lit; E.c = vec4f(X.c.xyz, w); E.a = vec4f(X.a.xyz, select(X.a.w, 0.0, wood));
  E.v = vec4f(0.0, 0.0, 0.0, cnt); E.k = vec4u(0u, 0u, pack2x16float(vec2f(m, trRnd(X.m.w))), (X.m.w & 0xffffff00u) | kind);
  let nf = select(min(u32(ceil(cnt)), NS), 1u, m <= 0.0);
  let kite = wood || m <= 0.0;
  let nj = select(nf, 1u, kite);
  let pay = ei | ((I.x >> 24u) << 13u);
  let inv = 2.0 / C.s.z;
  for (var j = sub; j < min(nj, NS); j += ${PER}u) {
    var s: Strand;
    if (kite) { s.c = E.c.xyz; s.a = E.a.xyz; s.w = w; s.on = true; s.shade = 1.0; s.tone = 0.0; s.r = h3(trHash(trHash(E.k.w))); s.mid = vec3f(0.0, E.a.w * 0.6, 0.0); s.side = vec3f(1, 0, 0); }
    else { s = strand(vec3f(0.0), E, j, ADV[0], true); if (!s.on) { break; } }
    let o = s.c - C.c.xyz;
    var val = u32(clamp(s.shade / 2.0, 0.0, 1.0) * 63.0 + 0.5);
    var ww = s.w;
    if (wood) { let mn = 0.6 / inv; val = u32(clamp(s.w / mn, 0.1, 1.0) * 63.0); ww = max(s.w, mn); }
    s.w = ww;
    for (var d = 0u; d < AD; d++) {
      let f = ADV[d]; let R = ADR[d]; let U = ADU[d]; let T = tiles[C.m.x + d];
      var sd = cross(s.a, f); let l = length(sd); s.side = select(sd / max(l, 1e-7), R, l < 1e-6);
      let z = u32(clamp(dot(o, f) / C.c.w * 0.5 + 0.5, 0.0, 1.0) * 510.0) + 1u;
      let key = (z << 23u) | (val << 17u) | pay;
      let p = (vec2f(dot(o, R), dot(o, U)) - T.o.xy + T.o.zw) * inv;
      let dim = vec2i(T.m.yz) * 2;
      if (kite) {
        let a0 = kiteOff(s, 0u, kind); let a1 = kiteOff(s, 1u, kind); let a2 = kiteOff(s, 2u, kind); let a3 = kiteOff(s, 3u, kind);
        let q0 = p + vec2f(dot(a0, R), dot(a0, U)) * inv; let q1 = p + vec2f(dot(a1, R), dot(a1, U)) * inv;
        let q2 = p + vec2f(dot(a2, R), dot(a2, U)) * inv; let q3 = p + vec2f(dot(a3, R), dot(a3, U)) * inv;
        agTri(q0, q1, q2, key, dim, T.m.w); agTri(q1, q3, q2, key, dim, T.m.w);
      } else {
        let a0 = needleOff(s, 0u); let a1 = needleOff(s, 1u); let a2 = needleOff(s, 2u);
        agTri(p + vec2f(dot(a0, R), dot(a0, U)) * inv, p + vec2f(dot(a1, R), dot(a1, U)) * inv, p + vec2f(dot(a2, R), dot(a2, U)) * inv, key, dim, T.m.w);
      }
    }
  }
}
`;

//
export const RESOLVE = /*wgsl*/ `
@group(0) @binding(0) var<storage, read> ss: array<u32>;
@group(0) @binding(1) var<storage, read> cls: array<ACl>;
@group(0) @binding(2) var<storage, read> tiles: array<ATile>;
@group(0) @binding(3) var<storage, read_write> tex: array<u32>;
@group(0) @binding(4) var<storage, read_write> reps: array<vec2u>;
@group(0) @binding(5) var<storage, read> elems: array<Elem>;
@group(0) @binding(6) var<storage, read> tileCl: array<u32>;
@group(0) @binding(7) var<uniform> ru: vec4u;
var<workgroup> cnt: array<atomic<u32>, 16>;
var<workgroup> pickA: array<u32, 16>;
var<workgroup> pickB: array<u32, 16>;
fn agKey(T: ATile, x: u32, y: u32, k: u32) -> u32 { return ss[T.m.w + (y * 2u + (k >> 1u)) * T.m.y * 2u + x * 2u + (k & 1u)]; }
@compute @workgroup_size(64) fn resolve(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ti = ru.x + wg.x + wg.y * 32768u;
  if (ti >= ru.y) { return; }
  let T = tiles[ti]; let C = cls[tileCl[ti]]; let d = ti - C.m.x; let n = T.m.y * T.m.z;
  if (li < 16u) { atomicStore(&cnt[li], 0u); pickA[li] = 0xffffffffu; pickB[li] = 0xffffffffu; }
  workgroupBarrier();
  for (var i = li; i < min(n * 4u, 262144u); i += 64u) { let v = ss[T.m.w + i]; if (v != 0u) { atomicAdd(&cnt[(v >> 13u) & 15u], 1u); } }
  workgroupBarrier();
  if (li < 16u) {
    let c = atomicLoad(&cnt[li]);
    if (c > 0u) {
      let h = trHash(ti * 16u + li);
      let a = h % (c * 8u);
      let t0 = min(u32(f32(c) * (f32(a) / f32(c * 8u))), c - 1u); let t1 = (t0 + c / 2u) % c;
      var seen = 0u;
      for (var i = 0u; i < min(n * 4u, 262144u); i++) {
        let v = ss[T.m.w + i];
        if (v != 0u && ((v >> 13u) & 15u) == li) { if (seen == t0) { pickA[li] = v & 0x1fffu; } if (seen == t1) { pickB[li] = v & 0x1fffu; } seen++; if (seen > max(t0, t1)) { break; } }
      }
    }
    reps[ti * NSL + li] = vec2u(select(C.m.z + pickA[li], 0xffffffffu, pickA[li] == 0xffffffffu), select(C.m.z + pickB[li], 0xffffffffu, pickB[li] == 0xffffffffu));
  }
  workgroupBarrier();
  let R = ADR[d]; let U = ADU[d];
  for (var pr = li; pr < min(n / 2u, 32768u); pr += 64u) {
   var pk = 0u;
   for (var hf = 0u; hf < 2u; hf++) {
    let i = pr * 2u + hf;
    let x = i % T.m.y; let y = i / T.m.y; let h = trHash(T.m.x + i);
    var cov = 0.0; var best = 0u; var sh = 0.0; var ws = 0.0; var wd = 0u;
    for (var j = 0u; j < 4u; j++) {
      let v = agKey(T, x, y, (j + (h & 3u)) & 3u); if (v == 0u) { continue; }
      let val = f32((v >> 17u) & 63u) / 63.0;
      if (((v >> 13u) & 15u) == C.m.y) { cov += val; wd = v; continue; }
      if (best == 0u) { best = v; } cov += 1.0; sh += val; ws += 1.0;
    }
    var o = 0u;
    if (best == 0u && wd != 0u) { o = u32(cov * 15.75 + 0.5) | (C.m.y << 16u) | (32u << 10u) | (16u << 22u) | (16u << 27u); }
    else if (best != 0u) {
      let sl = (best >> 13u) & 15u; let e = best & 0x1fffu; let E = elems[C.m.z + e].c.xyz;
      var b2 = (h >> 5u) & 1u;
      if (e == pickA[sl]) { b2 = 0u; } else if (e == pickB[sl]) { b2 = 1u; }
      else { let pa = elems[C.m.z + pickA[sl]].c.xyz; let pb = elems[C.m.z + pickB[sl]].c.xyz; b2 = select(0u, 1u, distance(E, pb) < distance(E, pa)); }
      let q = C.c.xyz + R * (T.o.x - T.o.z + (f32(x) + 0.5) * C.s.z) + U * (T.o.y - T.o.w + (f32(y) + 0.5) * C.s.z);
      let off = q - E; var o2 = vec2f(dot(off, R), dot(off, U)); o2 = o2 / (length(o2) + 0.05);
      let qq = vec2u(clamp(o2 * 15.0 + 16.0, vec2f(0.0), vec2f(31.0)));
      o = u32(cov * 15.75 + 0.5) | (sl << 16u) | (b2 << 20u) | (u32(sh / ws * 63.0 + 0.5) << 10u) | (qq.x << 22u) | (qq.y << 27u);
    }
    if (o != 0u) {
      let c4 = min(4u, u32(f32(o & 63u) / 15.75 + f32((h >> 12u) & 255u) / 256.0));
      if (c4 > 0u) {
        let s5 = u32(clamp((f32((o >> 10u) & 63u) / 31.5 - 0.3) * 20.0 + 0.5, 0.0, 31.0));
        let d2 = (vec2f(f32((o >> 22u) & 31u), f32(o >> 27u)) - 16.0) / 15.0;
        var dc = 0u;
        if (length(d2) > 0.12) { dc = min(6u, u32(fract(atan2(d2.y, d2.x) / 6.2831853 + 1.0) * 7.0)) + 1u; }
        pk |= (c4 | (((o >> 16u) & 31u) << 3u) | (s5 << 8u) | (dc << 13u)) << (hf * 16u);
      }
    }
   }
   tex[T.m.x / 2u + pr] = pk;
  }
}
`;

const RT = /*wgsl*/ `
struct AU { k: vec4f, k2: vec4f, k3: vec4f, n: vec4u };
@group(1) @binding(0) var<uniform> tu: TU;
@group(1) @binding(1) var<storage, read> trees: array<Tree>;
@group(1) @binding(2) var<storage, read> tfs: array<TF>;
@group(1) @binding(3) var<storage, read> acl: array<ACl>;
@group(1) @binding(4) var<storage, read> tiles: array<ATile>;
@group(1) @binding(5) var<storage, read> draws: array<vec4u>; // tree, tile, level fade, opacity
@group(1) @binding(6) var<uniform> au: AU;
`;

export const LIGHTC = (light) =>
  RT +
  /*wgsl*/ `
@group(1) @binding(7) var<storage, read> elems: array<Elem>;
@group(1) @binding(8) var<storage, read> reps: array<vec2u>;
@group(1) @binding(9) var<storage, read_write> lit: array<vec2u>;
${light}
fn agOne(T: Tree, F: TF, E: Elem, P0: vec3f, vis: f32) -> TrLit {
  let kind = E.l.w & 15u; var na = unpack4x8unorm(E.l.z); na = vec4f(na.xyz * 2.0 - 1.0, na.w);
  var r = trLightV(T, F, P0, normalize(tu.cam.xyz - P0), vis, na, trTauAt(E.l, T.info.w), f32((E.l.w >> 4u) & 255u) / 255.0, f32(E.m.z & 255u) / 255.0, kind, E.m.w);
  let g = select(select(vec2f(au.k.z, au.k.w), au.k.xy, kind == 0u), vec2f(1.0), kind >= 4u);
  return TrLit(r.D * g.x, r.Am * g.y);
}
fn agLit(D: vec3f, A: vec3f) -> vec2u { return vec2u(trPack(D + A * 0.7), trPack(A * 0.3)); }
// two lights per slot
@compute @workgroup_size(64) fn lightc(@builtin(global_invocation_id) g: vec3u) {
  let gi = g.x + g.y * 32768u * 64u; let di = gi / NSL; let s = gi % NSL;
  if (di >= au.n.x) { return; }
  let Dd = draws[di]; let Q = reps[Dd.y * NSL + s];
  if (Q.x == 0xffffffffu) { lit[gi * 2u] = vec2u(0u); lit[gi * 2u + 1u] = vec2u(0u); return; }
  let T = trees[Dd.x]; let F = tfs[Dd.x];
  let E = elems[Q.x]; let P0 = T.p.xyz + trX(T, E.c.xyz);
  let vis = trSunVis(T, F, P0, E.l.w & 15u, 0.6 + length(trX(T, E.a.xyz)), trRnd(E.m.w + 7u) * 6.28, i32(au.n.y));
  let a = agOne(T, F, E, P0, vis);
  var b = a;
  if (Q.y != Q.x && au.n.z > 0u) { let E2 = elems[Q.y]; b = agOne(T, F, E2, T.p.xyz + trX(T, E2.c.xyz), vis); }
  let mx = au.k3.w;
  // colour = (D + 0.7 Am) * shade + 0.3 Am
  lit[gi * 2u] = agLit(mix(a.D, b.D, mx), mix(a.Am, b.Am, mx));
  lit[gi * 2u + 1u] = agLit(mix(b.D, a.D, mx), mix(b.Am, a.Am, mx));
}
`;

export const DRAWC = (move, ONE = 1) =>
  RT +
  /*wgsl*/ `
@group(1) @binding(7) var<storage, read> tex: array<u32>;
@group(1) @binding(8) var<storage, read> lit: array<vec2u>;
${move}
// Per-cluster constants ride in four packed words.
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec4u, @location(2) @interpolate(flat) k2: vec2u };
fn q8(x: f32) -> u32 { return u32(saturate(x) * 255.0 + 0.5); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let Dd = draws[ii]; let Tl = tiles[Dd.y]; let ci = Dd.y / AD; let C = acl[ci]; let d = Dd.y - ci * AD;
  let T = trees[Dd.x]; let F = tfs[Dd.x];
  let c0 = T.p.xyz + trX(T, C.c.xyz);
  var dm = vec3f(0.0); var dp = vec3f(0.0);
  if (F.amb.w > 0.0) { dm = trTrunkMove(T, F.sw0, c0, tu.lod.z); dp = trTrunkMove(T, F.sw1, c0, tu.lod.w); }
  let c = c0 + dm;
  let V = normalize(frame.camPos.xyz - c);
  let n = normalize(mix(normalize(trX(T, ADV[d])), V, au.k3.x));
  let R1 = trX(T, ADR[d]); let U1 = trX(T, ADU[d]);
  let kr = length(R1); let ku = length(U1); let U0 = U1 / ku;
  let U = normalize(U0 - n * dot(U0, n)); let R = cross(U, n);
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  let pl = Tl.o.xy + (q * 2.0 - 1.0) * Tl.o.zw;
  let cc = c + (R * pl.x * kr + U * pl.y * ku);
  var pos = frame.viewProj * vec4f(cc, 1.0);
  // depth sits toward the front of the cluster so neighbouring clusters and trunks interleave
  let pd = frame.viewProj * vec4f(cc + normalize(frame.camPos.xyz - cc) * C.c.w * au.k3.y * kr, 1.0); pos.z = pd.z / pd.w * pos.w;
  let h = trRnd(ci * 7919u + Dd.x * 104729u);
  let L = normalize(frame.sunDir.xyz + vec3f(0.0, 0.7, 0.0));
  let fd = bitcast<f32>(Dd.z);
  let fade = (q8(abs(fd)) >> 1u) | select(0u, 128u, fd < 0.0);
  let ex = u32(clamp(T.col.w / C.s.y * au.k2.x * 64.0 + 0.5, 1.0, 255.0));
  let w = select(min(C.m.y + 1u, 16u), 0u, C.m.y > 15u);
  return VO(pos, q * vec2f(Tl.m.yz) - 0.5,
    vec4u(Tl.m.x, Tl.m.y | (Tl.m.z << 8u) | (w << 16u) | (q8(fract(h * 7.31)) << 24u), ii * 32u, pack2x16float(motion(c, c0 + dp))),
    vec2u(fade | (ex << 8u) | (q8(dot(L, R) * 0.5 + 0.5) << 16u) | (q8(dot(L, U) * 0.5 + 0.5) << 24u), bitcast<u32>(1.0 - bitcast<f32>(Dd.w))));
}
fn agTap(base: u32, wood: u32, lv: vec2f, t: u32) -> vec3f {
  let sm = (t >> 3u) & 31u; let sl = sm & 15u; let L = lit[base + sl * 2u + (sm >> 4u)];
  let dc = t >> 13u; let an = (f32(dc) - 0.5) * (6.2831853 / 7.0);
  let o2 = select(vec2f(0.0), vec2f(cos(an), sin(an)) * 0.75, dc > 0u);
  let s0 = 1.0 + (f32((t >> 8u) & 31u) * 0.05 - 0.7) * au.k3.z;
  let sh = select(clamp(s0 * (1.0 + dot(o2, lv)), 0.35, 1.7), 1.0, sl + 1u == wood);
  return trUnpack(L.x) * sh + trUnpack(L.y);
}
fn agCv(t: u32) -> f32 { return f32(t & 7u) * 0.25; }
fn agT(i: u32) -> u32 { return (tex[i >> 1u] >> ((i & 1u) << 4u)) & 0xffffu; }
@fragment fn fs(i: VO) -> GOut {
  let dim = vec2i(i32(i.k.y & 255u), i32((i.k.y >> 8u) & 255u));
  let wood = (i.k.y >> 16u) & 255u;
  let n = fract(ign(i.pos.xy) + f32(i.k.y >> 24u) * (11.3 / 255.0));
  let b = vec2i(floor(i.uv)); let w2 = clamp((i.uv - vec2f(b) - 0.5) * au.k2.z + 0.5, vec2f(0.0), vec2f(1.0));
  let p = vec2u(clamp(b, vec2i(0), dim - 1)); let r = vec2u(clamp(b + 1, vec2i(0), dim - 1));
  let W = u32(dim.x);
  let t0 = agT(i.k.x + p.y * W + p.x); let t1 = agT(i.k.x + p.y * W + r.x); let t2 = agT(i.k.x + r.y * W + p.x); let t3 = agT(i.k.x + r.y * W + r.x);
  let w = vec4f((1.0 - w2.x) * (1.0 - w2.y), w2.x * (1.0 - w2.y), (1.0 - w2.x) * w2.y, w2.x * w2.y) * vec4f(agCv(t0), agCv(t1), agCv(t2), agCv(t3));
  let cov = w.x + w.y + w.z + w.w;
  if (cov <= 0.0) { discard; }
  let ex = f32((i.k2.x >> 8u) & 255u) / 64.0;
  var a = min(cov, 1.0);
  if (abs(ex - 1.0) > 0.01 && a < 0.99) { a = 1.0 - pow(1.0 - a, ex); }
  if (au.k2.y > 0.0) { a = mix(a, smoothstep(0.15, 0.85, a), au.k2.y); }
  a *= 1.0 - bitcast<f32>(i.k2.y);
  if (a <= n) { discard; }
  let fc = i.k2.x & 127u;
  if (fc < 127u || (i.k2.x & 128u) != 0u) {
    let n2 = fract(ign(i.pos.yx * vec2f(1.0, -1.0) + 31.0)); let fd = f32(fc) / 127.0;
    if (select(n2 >= fd, n2 < fd, (i.k2.x & 128u) != 0u)) { discard; }
  }
  let lv = (vec2f(f32((i.k2.x >> 16u) & 255u), f32(i.k2.x >> 24u)) / 127.5 - 1.0) * au.k2.w;
${
  ONE == 0
    ? `
  let col = (agTap(i.k.z, wood, lv, t0) * w.x + agTap(i.k.z, wood, lv, t1) * w.y + agTap(i.k.z, wood, lv, t2) * w.z + agTap(i.k.z, wood, lv, t3) * w.w) / cov;`
    : ONE == 1
      ? `
  // one tap, drawn in proportion to its weight
  let u = fract(ign(i.pos.xy + 57.0) + f32(i.k.y >> 24u) * 0.0713) * cov;
  var t = t3;
  if (u < w.x) { t = t0; } else if (u < w.x + w.y) { t = t1; } else if (u < w.x + w.y + w.z) { t = t2; } else if (w.w <= 0.0) { t = select(select(t2, t1, w.z <= 0.0 && w.y > 0.0), t0, w.z <= 0.0 && w.y <= 0.0); }
  let col = agTap(i.k.z, wood, lv, t);`
      : `
  var t = t0; var m = w.x; if (w.y > m) { m = w.y; t = t1; } if (w.z > m) { m = w.z; t = t2; } if (w.w > m) { t = t3; }
  let col = agTap(i.k.z, wood, lv, t);`
}
  return GOut(vec4f(finite3(col), 1.0), unpack2x16float(i.k.w));
}
`;
