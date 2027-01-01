import { HEAD, TRACE, TSM, RES, NV } from './pt-kernels.js';

export const SF = 4,
  NS = NV * SF;
export const MMAX = 3;

const COMMON =
  HEAD +
  TRACE +
  TSM +
  RES +
  /* wgsl */ `
const NS = ${NS}; const SF = ${SF};
struct CU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@in uniform C: CU;
@in ro src: array<vec4f>;
@in ro fg: array<vec4f>;
@in ro fa: array<vec4u>;
fn fidx(c: vec2i) -> u32 { let q = clamp(c, vec2i(0), vec2i(NS - 1)); return u32(q.y * NS + q.x); }
fn fcell() -> f32 { return U.org.w / f32(SF); }
fn fpos(c: vec2i) -> vec2f { return U.org.xz + (vec2f(c) + 0.5) * fcell(); }
fn fAt(p: vec2f) -> vec2i { return vec2i(floor((p - U.org.xz) / fcell())); }
fn inF(c: vec2i) -> bool { return all(c >= vec2i(0)) && all(c < vec2i(NS)); }

fn pcell(p: vec3f) -> vec3f {
  return clamp((p - U.org.xyz) / (vsz() * 2.0) - 0.5, vec3f(0.0), vec3f(f32(NP - 1), f32(NPY - 1), f32(NP - 1)) - 0.001);
}
fn probeR(p: vec3f, n: vec3f, r: f32) -> vec4f {
  let g = pcell(p); let b = vec3i(g); let f = g - vec3f(b);
  let w = n * n;
  let ix = select(1u, 0u, n.x >= 0.0); let iz = select(5u, 4u, n.z >= 0.0);
  var o = vec4f(0.0);
  for (var k = 0; k < 8; k++) {
    let d = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let t = mix(1.0 - f, f, vec3f(d)); let ww = t.x * t.y * t.z;
    let i = pidx(b + d) * NF;
    let side = (src[i] + src[i + 1u] + src[i + 4u] + src[i + 5u]) * 0.25;
    o += (src[i + ix] * w.x + recv(src[i + 2u], side, r) * w.y + src[i + iz] * w.z) * ww;
  }
  return o;
}
fn probe1(p: vec3f, n: vec3f) -> vec4f {
  let g = clamp(vec3i((p - U.org.xyz) / (vsz() * 2.0)), vec3i(0), vec3i(NP - 1, NPY - 1, NP - 1));
  let w = n * n; let i = pidx(g) * NF;
  return src[i + select(1u, 0u, n.x >= 0.0)] * w.x + src[i + select(3u, 2u, n.y >= 0.0)] * w.y + src[i + select(5u, 4u, n.z >= 0.0)] * w.z;
}
fn openAt(p: vec3f) -> vec2f {
  let g = clamp(vec3i((p - U.org.xyz) / (vsz() * 2.0)), vec3i(0), vec3i(NP - 1, NPY - 1, NP - 1));
  let dk = deepK(src[pidx(g) * NF + 6u].a); return vec2f(mix(1.0, dk, Q.x2.w), dk);
}
fn join(v: vec4f, up: f32, k: vec2f) -> vec3f { return sunOf(v.rgb) * k.x + skyOf(v.a, up) * k.y; }
fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn fNrm(c: vec2i, e: i32) -> vec3f {
  let d = fcell() * f32(e) * 2.0;
  return normalize(vec3f(fg[fidx(c - vec2i(e, 0))].x - fg[fidx(c + vec2i(e, 0))].x, d, fg[fidx(c - vec2i(0, e))].x - fg[fidx(c + vec2i(0, e))].x));
}

struct NH { t: f32, kind: u32, c: vec2i, tr: f32, leaf: f32 };
fn near(o: vec3f, d: vec3f, reach: f32, steps: i32, useLeaf: bool) -> NH {
  var H: NH; H.t = reach; H.kind = 0u; H.tr = 1.0; H.leaf = 0.0; H.c = vec2i(0);
  let cs = fcell(); var t = cs * 0.7; var st = cs * 0.8;
  let grow = pow(max(reach / (cs * 0.8) / f32(steps), 1.0) * 3.0, 2.0 / f32(steps));
  for (var i = 0; i < steps; i++) {
    if (t > reach) { break; }
    let p = o + d * t; let c = fAt(p.xz);
    if (!inF(c)) { break; }
    let F = fg[fidx(c)];
    if (p.y < F.x) { H.t = t; H.kind = 1u; H.c = c; return H; }
    if (F.y > F.z && p.y < F.y && p.y > F.z - 0.02) { H.t = t; H.kind = 2u; H.c = c; return H; }
    if (useLeaf && p.y < F.w) {
      let a = exp(-C.b.z * f32(fa[fidx(c)].x >> 24u) / 255.0 * st);
      H.leaf += H.tr * (1.0 - a); H.tr *= a;
      if (H.tr < 0.05) { H.t = t; H.c = c; H.kind = 3u; return H; }
    }
    t += st; st *= grow;
  }
  H.t = min(t, reach);
  return H;
}
`;

export const SC_GEO =
  HEAD +
  /* wgsl */ `
const NS = ${NS}; const SF = ${SF};
struct CU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@in uniform C: CU;
@in ro gnd: array<vec4f>; @in ro low: array<vec2f>; @in ro vox: array<vec2u>; @in ro col: array<vec4f>;
@in tex cC; @in texD cD; @in tex sC; @in texD sT; @in texD lT;
@in rw fg: array<vec4f>; @in rw fa: array<vec4u>;
fn hgt(d: f32) -> f32 { return C.a.x + (d - 0.5) * C.a.y; }
fn gBil(q: vec2f) -> f32 {
  let g = q - 0.5; let b = vec2i(floor(g)); let f = g - floor(g);
  return mix(mix(gnd[gidx(b) * 2u].x, gnd[gidx(b + vec2i(1, 0)) * 2u].x, f.x), mix(gnd[gidx(b + vec2i(0, 1)) * 2u].x, gnd[gidx(b + vec2i(1, 1)) * 2u].x, f.x), f.y);
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(NS) || id.y >= u32(NS)) { return; }
  let c = vec2i(id.xy); let k = id.y * u32(NS) + id.x;
  let gc = c / SF; let gk = gidx(gc);
  var h = gBil((vec2f(c) + 0.5) / f32(SF));
  var alb = gnd[gk * 2u + 1u].rgb;
  if (C.a.z > 0.5) {
    let d = textureLoad(cD, c, 0); let col = textureLoad(cC, c, 0);
    if (d > 0.0 && col.a > 0.0) { let y = hgt(d); if (abs(y - h) < 3.0) { h = max(y, 0.0); } }
  }
  var top = -100.0; var foot = -100.0; var sa = vec3f(0.2);
  if (C.a.w > 0.5) {
    let d = textureLoad(sT, c, 0);
    if (d > 0.0) {
      top = hgt(d);
      let K = col[gk];
      foot = select(top - 0.3, min(K.x, top - 0.1), K.x > -50.0);
      if (K.x < -50.0 && K.z > -50.0) { foot = min(K.z, top - 0.1); }
      var ins = K.y;
      ins = max(ins, max(max(col[gidx(gc + vec2i(1, 0))].y, col[gidx(gc - vec2i(1, 0))].y), max(col[gidx(gc + vec2i(0, 1))].y, col[gidx(gc - vec2i(0, 1))].y)) * step(0.5, K.y + 0.01));
      if (ins > 0.8 || foot < h + max(0.6, U.vox.x * 1.5)) { foot = h - 1.0; }
      sa = clean(textureLoad(sC, c, 0).rgb); sa = max(mix(vec3f(luma(sa)), sa, U.k2.w), vec3f(0.0)) * U.k0.y;
      sa /= max(1.0, max(sa.r, max(sa.g, sa.b)) / U.k4.w);
      let j = i32(floor((max(foot, h) + min(1.0, (top - max(foot, h)) * 0.5) - U.org.y) * U.vox.z));
      for (var s = 0; s < 6; s++) {
        var o = vec3i(gc.x, j + (s >> 2u) * 2, gc.y);
        if (s == 1) { o.x += 1; } if (s == 2) { o.x -= 1; } if (s == 3) { o.z += 1; } if (s == 4) { o.z -= 1; }
        if (inV(o)) {
          let v = vox[vidx(o)]; if ((v.x >> 24u) == 255u && abs(unN(v.y).y) < 0.6) { sa = unA(v.x); break; }
        }
      }
      if (top < h + 0.03) { top = -100.0; foot = -100.0; }
    }
  }
  var leaf = -100.0; var den = 0.0;
  if (C.d.x > 0.5) {
    var cov = 0.0; var hs = 0.0;
    for (var j = -3; j <= 3; j++) { for (var i = -3; i <= 3; i++) {
      let d = textureLoad(lT, clamp(c + vec2i(i, j), vec2i(0), vec2i(NS - 1)), 0);
      if (d > 0.0) { cov += 1.0; hs = max(hs, hgt(d)); }
    } }
    if (cov > 0.0) { leaf = hs; den = sat(cov / 8.0); }
  }
  let g = (vec2f(c) + 0.5) / f32(SF) - 0.5; let b = vec2i(floor(g)); let f = g - floor(g);
  let lw = mix(mix(low[gidx(b)], low[gidx(b + vec2i(1, 0))], f.x), mix(low[gidx(b + vec2i(0, 1))], low[gidx(b + vec2i(1, 1))], f.x), f.y);
  if (lw.x > 0.05) { leaf = max(leaf, h + lw.x); den = max(den, min(lw.y / 1.5, 1.0)); }
  fg[k] = vec4f(h, top, foot, leaf);
  fa[k] = vec4u(packA(alb, u32(den * 255.0)), packA(sa, 0u), 0u, 0u);
}`;

export const SC_SUN =
  COMMON.replace('@in ro fa: array<vec4u>;', '@in rw fa: array<vec4u>;') +
  /* wgsl */ `
fn sunAt(p: vec3f) -> f32 {
  let reach = C.b.x * 2.0;
  let N = near(p, U.sun.xyz, reach, 20, true);
  if (N.kind == 1u || N.kind == 2u) { return 0.0; }
  var v = N.tr;
  let H = trace(p + U.sun.xyz * reach, U.sun.xyz, 300.0, true, select(0.0, 1e9, U.k5.w > 0.0));
  v *= select(H.tr, 0.0, H.kind == 1u || H.kind == 2u);
  return v * treeSun(p);
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(i32(id.x), i32(id.y) + i32(U.vox.w)); if (!inF(c)) { return; }
  let k = fidx(c); let F = fg[k]; let xz = fpos(c); let cs = fcell();
  let n = fNrm(c, 1); let nl = max(dot(n, U.sun.xyz), 0.0);
  let r = mix(nl, sqrt(nl) * 0.85 + 0.1 * step(0.001, nl), U.k0.z);
  let p = vec3f(xz.x, F.x, xz.y) + n * cs * 0.8 + vec3f(0.0, cs * 0.3, 0.0);
  var v = 0.0;
  if (!(F.y > F.z && F.z < F.x + 0.1)) { v = sunAt(p); }
  var w = 0.0;
  if (F.y > F.z) { w = sunAt(vec3f(xz.x, F.y + cs, xz.y)) * 0.6; }
  fa[k].z = pack2x16float(vec2f(v * r, v)); fa[k].w = pack2x16float(vec2f(w, 0.0));
}`;

const GATHER = /* wgsl */ `
struct GA { L: vec4f, vis: f32, tight: f32 };
fn sideSun(p: vec3f, n: vec3f) -> f32 {
  let nl = dot(n, U.sun.xyz); if (nl <= 0.0) { return 0.0; }
  let q = p + n * U.org.w * 1.2;
  for (var s = 0; s < 4; s++) {
    let cc = vec3i(floor(toG(p - n * U.org.w * (f32(s) * 0.7 - 0.3))));
    if (inV(cc)) {
      let v = vox[vidx(cc)]; if ((v.x >> 24u) == 255u && dot(unN(v.y), n) > 0.3) { return unpack4x8unorm(v.y).z; }
    }
  }
  let e = src[pidx(clamp(vec3i((q - U.org.xyz) / (vsz() * 2.0)), vec3i(0), vec3i(NP - 1, NPY - 1, NP - 1))) * NF + 7u].x;
  return nl * e;
}
fn gather(o: vec3f, n: vec3f, far: vec4f, reach: f32, N: i32, steps: i32, rot: f32, useLeaf: bool, r: f32) -> GA {
  let B = basis(n); var L = vec4f(0.0); var O = vec2f(0.0); var E = vec2f(0.0); var vis = 0.0; var tight = 0.0;
  for (var q = 0; q < N; q++) {
    let ct = 1.0 - (f32(q) + 0.5) / f32(N) * 0.97; let ph = f32(q) * 2.39996323 + rot;
    let rr = sqrt(max(1.0 - ct * ct, 0.0));
    let d = B * vec3f(rr * cos(ph), rr * sin(ph), ct);
    let hz = abs(d.x) + abs(d.z);
    let wb = mix(2.0 * ct, hz, r); let ws = mix(2.0 * ct, hz, r * Q.x2.x);
    O += vec2f(wb, ws);
    let H = near(o, d, reach, steps, useLeaf);
    let hp = o + d * H.t;
    var l = vec4f(0.0);
    var hit = 0.0;
    if (H.kind == 1u) {
      let k = fidx(H.c); let a = unA(fa[k].x); let hn = fNrm(H.c, 2);
      let s = unpack2x16float(fa[k].z).x;
      let ind = probe1(hp + vec3f(0.0, U.vox.x * 1.5, 0.0), hn);
      l = vec4f(a * (U.sunC.rgb * s + ind.rgb), luma(a) * ind.a); hit = 1.0;
    } else if (H.kind == 2u) {
      let k = fidx(H.c); let F = fg[k]; let a = unA(fa[k].y);
      var hn = normalize(vec3f(-d.x, 0.0, -d.z) + vec3f(1e-4, 0.0, 0.0)); var s: f32;
      if (hp.y > F.y - fcell() * 1.5 && d.y < 0.0) { hn = vec3f(0.0, 1.0, 0.0); s = unpack2x16float(fa[k].w).x; }
      else if (d.y > 0.0 && hp.y < F.z + fcell() * 1.5) { hn = vec3f(0.0, -1.0, 0.0); s = 0.0; }
      else { s = sideSun(hp, hn); }
      let ind = probe1(hp + hn * U.org.w * 2.0, hn);
      l = vec4f(a * (U.sunC.rgb * s * mix(U.k4.y, U.k4.x, exp(-H.t / U.k4.z)) + ind.rgb), luma(a) * ind.a); hit = 1.0;
    }
    let keep = hit * (1.0 - smoothstep(reach * 0.7, reach, H.t));
    let la = vec3f(0.07, 0.1, 0.045) * U.k0.w;
    let tr = select(H.tr, 0.0, H.kind == 3u);
    let esc = tr * (1.0 - keep);
    vis += esc; E += vec2f(wb, ws) * esc;
    tight += (1.0 - esc) * (1.0 - smoothstep(0.0, C.d.y, select(H.t, min(H.t, C.d.y * 0.5), hit == 0.0)));
    L += vec4f(l.rgb * wb, l.a * ws) * keep * tr + vec4f(la * (U.sunC.rgb * 0.1 + far.rgb) * wb, luma(la) * far.a * ws) * (1.0 - tr);
  }
  let inv = 1.0 / max(O, vec2f(1e-4));
  var G: GA; G.L = vec4f((L.rgb + far.rgb * E.x) * inv.x, (L.a + far.a * E.y) * inv.y); G.vis = vis / f32(N);
  G.tight = tight / f32(N); return G;
}
`;

const GIVEN = /* wgsl */ `
@in ro cmp: array<vec4f>;
fn given(p: vec3f, n: vec3f) -> vec3f {
  let g = pcell(p); let b = vec3i(g); let f = g - vec3f(b);
  var s = vec4f(0.0); var d = vec4f(0.0);
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let t = mix(1.0 - f, f, vec3f(o)); let ww = t.x * t.y * t.z;
    let i = pidx(b + o) * 2u; s += cmp[i] * ww; d += cmp[i + 1u] * ww;
  }
  let wy = n.y * n.y; let D = lean(s.rgb, d.w);
  let side = max(s.rgb * (1.0 - wy) + D * dot(d.xy, n.xz * abs(n.xz)), vec3f(0.0));
  return side + mix(D / max(luma(D), 1e-4), Q.x3.rgb, d.z) * s.w * wy;
}
`;

export const SC_GROUND =
  COMMON +
  GATHER +
  GIVEN +
  /* wgsl */ `
@in rw sres: array<vec4f>;
fn skirt(o: vec3f, n: vec3f, reach: f32, rot: f32) -> vec3f {
  var acc = vec3f(0.0);
  let cs = fcell();
  for (var a = 0; a < 8; a++) {
    let ph = (f32(a) + fract(rot * 0.37)) * 0.785398; let d = vec2f(cos(ph), sin(ph));
    let slope = -dot(n.xz, d) / max(n.y, 0.5);
    var t = cs; var st = cs; var hs = 0.0; var hr = 0.0; var hb = 0.0;
    for (var i = 0; i < 12; i++) {
      if (t > reach) { break; }
      let c = fAt(o.xz + d * t); if (!inF(c)) { break; }
      let k = fidx(c); let F = fg[k];
      let y0 = o.y + slope * t; let fw = 1.0 - smoothstep(reach * 0.15, reach, t);
      let fn_ = 1.0 - smoothstep(0.0, reach * 0.6, t);
      let er = max(F.x - y0 - 0.03, 0.0); hr = max(hr, sqrt(er / sqrt(er * er + t * t)) * fn_);
      if (F.y > F.z && F.z < y0 + 0.5 + t * 0.5) {
        let e = max(F.y - y0, 0.0); hb = max(hb, sqrt(e / sqrt(e * e + t * t)) * fn_);
      }
      if (F.w > y0) {
        let e = F.w - y0; hs = max(hs, sqrt(e / sqrt(e * e + t * t)) * fw * sat(f32(fa[k].x >> 24u) / 160.0));
      }
      t += st; st *= 1.35;
    }
    acc += vec3f(hs, hr, hb);
  }
  return acc / 8.0;
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(i32(id.x), i32(id.y) + i32(U.vox.w)); if (!inF(c)) { return; }
  let k = fidx(c); let F = fg[k]; let xz = fpos(c); let cs = fcell();
  let lift = vec3f(0.0, min(U.vox.x * 1.8, 2.5), 0.0);
  if (F.y > F.z && F.z < F.x + 0.1) {
    sres[k * 2u] = vec4f(0.0, 0.0, 0.0, -1.0); sres[k * 2u + 1u] = vec4f(0.0); return;
  }
  let nf = fNrm(c, 1); let nb = fNrm(c, 6);
  let n = normalize(mix(fNrm(c, 2), fNrm(c, 10), 0.6) + vec3f(0.0, 0.15, 0.0));
  let p = vec3f(xz.x, F.x, xz.y);
  let o = p + nf * cs * 0.5 + vec3f(0.0, cs * 0.5, 0.0);
  let r = Q.x2.z;
  let far = probeR(p + lift, n, r);
  let rot = f32((c.x & 3) + 4 * (c.y & 3)) * 2.39996;
  let G = gather(o, n, far, C.b.x, i32(C.b.y), 24, rot, true, r);
  let up = max(n.y, 0.0) * max(n.y, 0.0);
  var sv = 0.0;
  let SB = basis(U.sun.xyz); let sr = min(C.b.x * 0.4, U.k6.w);
  for (var i = 0; i < 6; i++) {
    let a = f32(i) * 2.39996 + rot; let rr = sqrt((f32(i) + 0.5) / 6.0) * C.c.z;
    let d = normalize(SB * vec3f(rr * cos(a), rr * sin(a), 1.0));
    let H = near(o, d, sr, 12, true);
    sv += select(H.tr, smoothstep(0.0, sr, H.t), H.kind == 1u || H.kind == 2u) / 6.0;
  }
  let sk = skirt(o, n, C.d.w, rot);
  let dry = smoothstep(-0.1, 0.25, F.x);
  let occ = 0.5 * (1.0 - exp(-(sk.x + sk.y * U.k7.y + sk.z * U.farK.w) * U.k7.x)) * dry;
  sv = min(mix(1.0, sv, U.k6.z), 1.0 - occ * U.k7.z);
  sres[k * 2u] = vec4f(join(G.L, up, openAt(p + lift)) * (1.0 - sat(G.tight * C.d.z)) * (1.0 - occ), G.vis);
  let off = min(U.org.w * 1.8, 2.5);
  sres[k * 2u + 1u] = vec4f(given(p + nb * vec3f(off, off * min(1.5, U.vox.x / U.org.w), off), nb), sv);
}`;

export const SC_MEAN =
  HEAD +
  /* wgsl */ `
const NS = ${NS}; const SF = ${SF * 2};
@in ro sres: array<vec4f>; @in rw mean: array<vec4f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); if (any(c >= vec2i(NP))) { return; }
  var a = vec4f(0.0);
  for (var j = -SF; j < 2 * SF; j += 2) { for (var i = -SF; i < 2 * SF; i += 2) {
    let q = clamp(c * SF + vec2i(i, j), vec2i(0), vec2i(NS - 1));
    let v = sres[u32(q.y * NS + q.x) * 2u];
    if (v.a >= 0.0) { a += vec4f(v.rgb, 1.0); }
  } }
  mean[u32(c.y * NP + c.x)] = vec4f(a.rgb / max(a.a, 1.0), a.a);
}`;

export const SC_OUT =
  HEAD +
  /* wgsl */ `
const NS = ${NS};
struct CU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@in uniform C: CU;
@in ro sres: array<vec4f>; @in ro mean: array<vec4f>; @in ro fg: array<vec4f>;
@out texA oG: rgba8unorm;
fn meanAt(c: vec2i) -> vec3f {
  let g = clamp((vec2f(c) + 0.5) / ${SF * 2}.0 - 0.5, vec2f(0.0), vec2f(f32(NP) - 1.001)); let b = vec2i(g);
  let f = g - vec2f(b); let i = u32(b.y * NP + b.x);
  return mix(mix(mean[i].rgb, mean[i + 1u].rgb, f.x), mix(mean[i + u32(NP)].rgb, mean[i + u32(NP) + 1u].rgb, f.x), f.y);
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); if (any(c >= vec2i(NS))) { return; }
  let k = u32(c.y * NS + c.x); let h0 = fg[k].x;
  var a = vec4f(0.0); var b = vec4f(0.0); var w = 0.0;
  let tol = U.org.w / ${SF}.0 * 2.5;
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(NS - 1)); let m = u32(q.y * NS + q.x);
    let v = sres[m * 2u]; if (v.a < 0.0) { continue; }
    let ww = exp(-f32(i * i + j * j) / 2.2) * exp(-abs(fg[m].x - h0) / tol) + 1e-4;
    a += v * ww; b += sres[m * 2u + 1u] * ww; w += ww;
  } }
  if (w <= 0.0) {
    for (var j = -3; j <= 3; j++) { for (var i = -3; i <= 3; i++) {
      let q = clamp(c + vec2i(i, j) * 3, vec2i(0), vec2i(NS - 1)); let m = u32(q.y * NS + q.x);
      let v = sres[m * 2u]; if (v.a < 0.0) { continue; }
      a += v; b += sres[m * 2u + 1u]; w += 1.0;
    } }
  }
  var m = vec3f(1.0); var s = 1.0;
  if (w > 0.0) {
    a /= w; b /= w;
    let eps = vec3f(0.01);
    let mean3 = meanAt(c);
    var broad = (mean3 + eps) / (b.rgb + eps);
    let bl = max(luma(broad), 1e-3);
    broad = clamp(broad / bl, vec3f(0.6), vec3f(1.8)) * clamp(mix(1.0, bl, C.c.x), 0.6, 1.5);
    let det = pow((a.rgb + eps) / (mean3 + eps), vec3f(C.c.y));
    let dl = max(luma(det), 1e-3); let lim = select(dl, 1.0 + (dl - 1.0) / (1.0 + (dl - 1.0) * 1.0), dl > 1.0);
    m = broad * det * (lim / dl);
    let ml = luma(m);
    m = max(mix(vec3f(ml), m, U.k7.w), vec3f(0.0));
    s = b.a;
  }
  let e = vec2f(min(c, vec2i(NS - 1) - c)) / f32(NS); let f = sat(min(e.x, e.y) * 25.0);
  m = mix(vec3f(1.0), m, f); s = mix(1.0, s, f);
  textureStore(oG, c, i32(C.b.w), vec4f(sqrt(clamp(m / ${MMAX}.0, vec3f(0.0), vec3f(1.0))), s));
}`;

export const BW = 40,
  BD = 6,
  BCAP = BW * BW * BD,
  BT = 5;
const BRICKS = /* wgsl */ `
const BW = ${BW}; const BCAP = ${BCAP}u; const BT = ${BT}; const AD = ${BD * BT};
fn tile(i: u32) -> vec3i { let q = i32(i); return vec3i(q % BW, (q / BW) % BW, q / (BW * BW)) * BT; }
`;
export const SC_LIST =
  HEAD +
  BRICKS +
  /* wgsl */ `
struct CU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@in uniform C: CU;
@in ro brk: array<u32>; @in rw cnt: array<atomic<u32>>; @in rw list: array<u32>; @in rw widx: array<u32>;
@out tex3 oI: rgba8unorm;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let b = vec3i(id); if (any(b >= vec3i(NB, NBY, NB))) { return; }
  var hit = (brk[bidx(b)] & 2u) != 0u;
  for (var k = 0; k < 6; k++) {
    let sg = select(1, -1, (k & 1) == 1);
    let q = b + vec3i(select(0, sg, k < 2), select(0, sg, k / 2 == 1), select(0, sg, k > 3));
    if (all(q >= vec3i(0)) && all(q < vec3i(NB, NBY, NB)) && (brk[bidx(q)] & 2u) != 0u) { hit = true; }
  }
  var e = 0u;
  if (hit) {
    let i = atomicAdd(&cnt[0], 1u);
    if (i < BCAP && i < u32(C.d.y)) { list[i] = bidx(b); e = i + 1u; }
  }
  widx[bidx(b)] = e;
  textureStore(oI, vec3i(vec2i(C.d.zw) + b.xz, b.y), vec4f(f32(e & 255u), f32((e >> 8u) & 255u), 0.0, 255.0) / 255.0);
}`;

export const SC_WALL =
  COMMON +
  BRICKS +
  /* wgsl */ `
@in ro list: array<u32>;
@in rw wres: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let t = id.x + u32(U.vox.w); let bi = u32(C.d.z) + t / 64u;
  if (bi >= u32(C.d.w)) { return; }
  let s = i32(t % 64u); let l = vec3i(s & 3, (s >> 2u) & 3, s >> 4u);
  let bb = i32(list[bi]); let b = vec3i(bb % NB, bb / (NB * NB), (bb / NB) % NB);
  let c0 = b * BR + l;
  wres[t * 2u] = vec4f(-1.0); wres[t * 2u + 1u] = vec4f(0.0);
  if ((vox[vidx(c0)].x >> 24u) == 255u) { return; }
  var o = toW(vec3f(c0) + 0.5);
  let gh = fg[fidx(fAt(o.xz))].x;
  if (o.y < gh - U.vox.x * 0.5) { return; }
  o.y = max(o.y, gh + 0.06);
  let reach = C.b.x; let N = i32(C.b.y);
  var V = vec4f(0.0); var W = vec4f(0.0); var Bn = vec3f(0.0); var bw = 0.0;
  let st0 = U.org.w * 0.6;
  for (var r = 0; r < N; r++) {
    let y = 1.0 - 1.7 * (f32(r) + 0.5) / f32(N); let rr = sqrt(max(1.0 - y * y, 0.0)); let ph = f32(r) * 2.39996323;
    let d = vec3f(rr * cos(ph), y, rr * sin(ph));
    var tt = st0; var st = st0; var occ = 0.0; var tr = 1.0; var l3 = vec3f(0.0);
    for (var i = 0; i < 14; i++) {
      if (tt > reach) { break; }
      let p = o + d * tt; let fc = fAt(p.xz);
      if (!inF(fc)) { break; }
      let k = fidx(fc);
      let fall = 1.0 - smoothstep(reach * 0.25, reach, tt);
      if (p.y < fg[k].x) {
        let a = unA(fa[k].x);
        l3 = a * U.sunC.rgb * unpack2x16float(fa[k].z).x * fall;
        occ = fall * C.c.z; break;
      }
      let c = vec3i(floor(toG(p)));
      if (!inV(c)) { break; }
      let v = vox[vidx(c)]; let kind = v.x >> 24u;
      if (kind == 255u) {
        let vn = unN(v.y);
        if (dot(vn, d) < 0.0) { l3 = unA(v.x) * U.sunC.rgb * unpack4x8unorm(v.y).z * fall; }
        occ = fall; break;
      }
      if (kind > 0u) { tr *= exp(-f32(kind) / 60.0 * st * fall); }
      tt += st; st *= 1.15;
    }
    let vis = tr * (1.0 - occ);
    let sw = 0.25 + 0.75 * smoothstep(-0.5, 0.4, d.y);
    let w = max(vec4f(d.x, -d.x, d.z, -d.z), vec4f(0.0));
    V += w * sw * vis; W += w * sw;
    Bn += l3; bw += 1.0;
  }
  wres[t * 2u] = V / max(W, vec4f(1e-3));
  wres[t * 2u + 1u] = vec4f(sunOf(Bn / bw * 2.0), 1.0);
}`;

export const SC_WOUT =
  HEAD +
  BRICKS +
  /* wgsl */ `
struct CU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@in uniform C: CU;
@in ro list: array<u32>; @in ro widx: array<u32>; @in ro wres: array<vec4f>;
@out tex3 oB: rgba8unorm;
fn at(c: vec3i) -> i32 {
  if (!inV(c)) { return -1; }
  let e = widx[bidx(c / BR)]; if (e == 0u) { return -1; }
  let l = c % BR;
  return i32((e - 1u - u32(C.d.z)) * 64u) + (l.x | (l.y << 2u) | (l.z << 4u));
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let per = u32(BT * BT * BT);
  let t = id.x + u32(U.vox.w); let bi = u32(C.d.z) + t / per;
  if (bi >= u32(C.d.w)) { return; }
  let s = i32(t % per); let l = vec3i(s % BT, (s / BT) % BT, s / (BT * BT));
  let bb = i32(list[bi]); let b = vec3i(bb % NB, bb / (NB * NB), (bb / NB) % NB);
  let c = b * BR + l;
  var V = vec4f(0.0); var Bn = vec3f(0.0); var w = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let i = at(c + vec3i(x, y, z)); if (i < 0) { continue; }
    let v = wres[u32(i) * 2u]; if (v.x < 0.0) { continue; }
    let ww = 1.0 / (1.0 + f32(x * x + y * y + z * z) * 1.5);
    V += v * ww; Bn += wres[u32(i) * 2u + 1u].rgb * ww; w += ww;
  } } }
  var o0 = vec4f(1.0); var o1 = vec3f(0.0);
  if (w > 0.0) { o0 = V / w; o1 = Bn / w; }
  let dst = tile(bi) + l;
  textureStore(oB, dst, o0);
  textureStore(oB, dst + vec3i(0, 0, AD), vec4f(sqrt(clamp(o1 / 2.0, vec3f(0.0), vec3f(1.0))), 1.0));
}`;

export const SC_COL =
  HEAD +
  /* wgsl */ `
@in ro vox: array<vec2u>; @in ro gnd: array<vec4f>; @in rw col: array<vec4f>;
fn sol(c: vec3i) -> bool { return inV(c) && (vox[vidx(c)].x >> 24u) == 255u; }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); if (any(c >= vec2i(NV))) { return; }
  let k = gidx(c); let h = gnd[k * 2u].x;
  let j0 = max(i32(floor((h - U.org.y) * U.vox.z)), 0);
  var lo = -1; var hi = -1;
  for (var j = j0; j < NVY; j++) { if (sol(vec3i(c.x, j, c.y))) { if (lo < 0) { lo = j; } hi = j; } }
  var inside = 0.0;
  if (hi >= 0) {
    let jm = min(j0 + max(i32(0.8 * U.vox.z), 2), NVY - 1);
    let reach = i32(clamp(14.0 * U.vox.y, 6.0, 80.0));
    var hits = 0.0;
    for (var a = 0; a < 8; a++) {
      let d = vec2f(cos(f32(a) * 0.7854 + 0.2), sin(f32(a) * 0.7854 + 0.2));
      for (var s = 0; s < reach; s++) {
        let q = c + vec2i(round(d * f32(s)));
        if (sol(vec3i(q.x, jm, q.y)) || sol(vec3i(q.x, jm + 1, q.y))) { hits += 1.0; break; }
      }
    }
    inside = hits / 8.0;
    if (hits >= 6.0) { inside = 1.0; }
  }
  var lon = lo;
  for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) {
    for (var j = j0; j < select(NVY, lon, lon >= 0); j++) { if (sol(vec3i(c.x + x, j, c.y + z))) { lon = j; break; } }
  } }
  col[k] = vec4f(select(-100.0, U.org.y + f32(lo) * U.vox.x, lo >= 0), inside, select(-100.0, U.org.y + f32(lon) * U.vox.x, lon >= 0), select(-100.0, U.org.y + f32(hi + 1) * U.vox.x, hi >= 0));
}`;
