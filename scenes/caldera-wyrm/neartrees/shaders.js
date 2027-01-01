const f = (x) => (+x).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(',')})`;
const COMMON = /* wgsl */ `
struct nt_T { a: vec4f, b: vec4f, c: vec4f };

struct nt_U { k: vec4f, l: vec4f, m: vec4f, n: vec4f };

@in uniform nt_u: nt_U;
@in ro nt_t: array<nt_T>;
`;

const MOVE =
  COMMON +
  /* wgsl */ `
@in ro nt_geo: array<vec4f>;
@in ro nt_sway: array<vec4f>;
fn nt_sw(slot: u32, t: f32) -> vec4f {
  let n = u32(nt_u.l.y); let x = clamp(t * nt_u.l.z, 0.0, f32(n) - 1.001); let o = slot * n + u32(x);
  return mix(nt_sway[o], nt_sway[o + 1u], fract(x));
}
fn nt_state(T: nt_T, i: u32, t: f32) -> vec4f {
  let ph = T.c.y * 6.28; let g = vec4f(vec3f(T.b.y), min(T.b.y * 1.2, 1.2)) * nt_u.k.w;
  let br = sin(t * 1.3 - ph) * 0.6 + sin(t * 2.9 - ph * 1.7) * 0.4 + 0.5;
  return nt_sw(i, t) * g + vec4f(nt_u.m.x, 0.0, nt_u.m.y, 0.0) * nt_u.m.z * min(T.b.y, 1.0) * br + vec4f(0, 0, 0, 0.12 * min(T.b.y, 1.0));
}
fn nt_bend(y: f32) -> f32 { let q = y * y; return 0.45 * q + 0.55 * q * q; }

fn nt_move(l: vec3f, rel: vec2f, sw: vec4f, t: f32, T: nt_T) -> vec3f {
  let seed = T.c.y * 6.28; let R = T.b.x;
  let ph = 0.5 + 0.5 * sin(l.x * 9.0 + l.y * 13.0 + l.z * 7.0 + seed);
  let b = nt_bend(max(l.y, 0.0));
  var o = sw.xyz * b; o.y -= dot(sw.xz, sw.xz) * b * 0.5;
  let rad = length(rel); let out = sat(rad / max(R, 0.05));
  let arm = out * out * (3.0 - 2.0 * out) * min(R, 0.35) * T.c.z * smoothstep(0.04, 0.15, l.y);
  let hit = max(sw.w - 0.15, 0.0);
  let push = length(sw.xz); let gd = sw.xz / max(push, 1e-3); let dir = rel / max(rad, 1e-3);
  let face = dot(dir, -gd);
  o += vec3f(gd.x, 0.0, gd.y) * push * 1.8 * (1.0 + 0.6 * face) * arm;
  o.y -= (push * 0.7 + hit * 0.06) * arm * (0.7 + 0.6 * ph);
  let w = t * 8.0 + ph * 9.0 + l.y * 6.0 + seed;
  let amp = (0.012 * min(sw.w * 8.0, 1.0) + 0.11 * hit) * arm;
  o += vec3f(sin(w), 1.3 * sin(w * 1.31 + 1.7), cos(w * 0.87 + 0.6)) * amp;
  let w2 = t * 21.0 + dot(l, vec3f(61.0, 47.0, 53.0));
  o += vec3f(sin(w2), cos(w2 * 1.2), sin(w2 * 0.8 + 2.0)) * (0.005 * hit * out * min(T.c.z, 1.0));
  return o;
}
`;
const VERT = /* wgsl */ `
struct nt_O {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec4f,
  @location(3) q: vec3f, @location(4) cur: vec4f, @location(5) old: vec4f, @location(6) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> nt_O {
  let A = nt_geo[vi * 4u]; let N = nt_geo[vi * 4u + 1u]; let K = nt_geo[vi * 4u + 2u]; let B = nt_geo[vi * 4u + 3u];
  let i = u32(A.w); let T = nt_t[i]; let h = T.a.w; let l = A.xyz / h;
  var o: nt_O; var d0 = vec3f(0); var d1 = vec3f(0);
  if (T.b.y > 0.0) {
    d0 = nt_move(l, B.xy, nt_state(T, i, nt_u.k.y), nt_u.k.y, T) * h;
    d1 = nt_move(l, B.xy, nt_state(T, i, nt_u.k.z), nt_u.k.z, T) * h;
  }
  let rest = T.a.xyz + A.xyz; o.p = rest + d0; o.q = rest;
  o.pos = toClip(o.p); o.cur = o.pos; o.old = F.pvp * vec4f(rest + d1 - F.eye.xyz, 1.0);
  o.n = N.xyz; o.a = K; o.id = i; return o;
}
`;
const NOISE = /* wgsl */ `
fn nt_n(p: vec3f, sc: f32, fp: f32) -> vec4f {
  return textureSampleLevel(tNoise3, sRep, p / sc, clamp(log2(max(fp * 96.0 / sc, 1e-3)), 0.0, 6.0));
}
`;
const SHADE = (O) => /* wgsl */ `
fn nt_shade(i: nt_O) -> SurfaceOut {
  let T = nt_t[i.id]; let ao = i.a.x; let leaf = i.a.y; let rnd = i.a.z; let hf = i.a.w;
  let tone = T.b.w; let scorch = T.c.x; let kind = T.b.z;
  let fp = distance(i.p, F.eye.xyz) * F.prm.y; let px = T.a.w / max(fp, 1e-4);
  let gn = normalize(i.n);

  let q = i.q + T.c.y * 17.0;
  let n1 = nt_n(q, 1.6, fp); let n2 = nt_n(q + 3.0, 5.0, fp); let n3 = nt_n(q * vec3f(1.0, 1.6, 1.0) + 7.0, 0.7, fp);
  let fine = smoothstep(50.0, 140.0, px);
  let isLeaf = leaf > 0.5 && leaf < 1.5;
  let n4 = nt_n(q * vec3f(1.0, 1.3, 1.0) + 11.0, 0.32, fp);
  if (isLeaf && fine > 0.0 && (n1.w - 0.5) * 2.0 + (n3.w - 0.5) * 2.5 + (n4.w - 0.5) * 1.5 + (0.8 - ao) * 0.8 < mix(-2.0, -0.75 + nt_u.l.w, fine)) { discard; }
  let lf = select(0.0, 1.0, isLeaf);
  var n = normalize(gn + (n1.yzw - 0.5) * 1.4 * lf + (n2.xyz - 0.5) * 0.8 * lf + (n3.wyz - 0.5) * 1.2 * lf * fine);
  var s = surfacePoint(i.p, gn, 5.0, SURFACE_ROCK); s.fp = fp;
  var m = defaultMaterial(n);
  var col: vec3f;
  if (isLeaf) {
    col = mix(${v3(O.leaf)}, ${v3(O.leaf2)}, saturate(tone * 0.8 + (rnd - 0.5) * 0.6));
    if (kind > 1.5) { col = mix(${v3(O.scrub)}, ${v3(O.leaf2)}, tone); }
    col = mix(col, vec3f(0.085, 0.058, 0.032), min(scorch * 0.8 * saturate(rnd + 0.2 + max(scorch - 1.0, 0.0)), 0.9));
    col = mix(vec3f(luma(col)), col, nt_u.n.z);
    col *= (0.65 + 0.7 * n1.x) * mix(1.0, (0.55 + 0.9 * n3.w) * (0.75 + 0.5 * n4.x), fine);
    m.wrap = 0.6; m.trans = col * 0.15;
  } else if (leaf > 2.5) {
    col = mix(vec3f(0.04, 0.036, 0.024), vec3f(0.07, 0.06, 0.038), rnd) * (0.5 + 0.5 * hf); m.wrap = 0.3;
  } else if (leaf > 1.5) {
    let g1 = nt_n(q * vec3f(1.0, 2.0, 1.0), 1.2, fp);
    let g2 = nt_n(vec3f(q.x + q.z, q.y * 3.0, (q.z - q.x) * 3.0), 0.8, fp);
    col = mix(vec3f(0.034, 0.027, 0.022), vec3f(0.075, 0.052, 0.034), smoothstep(0.4, 0.65, g1.x) * rnd) * (0.6 + 0.8 * g2.w);
    m.n = normalize(gn + (g1.yzw - 0.5) * 1.0);
  } else {
    col = select(${v3(O.bark)}, mix(${v3(O.dead)}, ${v3(O.char)}, saturate(scorch * 1.2 - hf * 0.4)), kind > 0.5 && kind < 1.5) * (0.75 + 0.5 * n2.x);
    let bk = nt_n(q * vec3f(3.0, 0.5, 3.0), 0.8, fp); col *= mix(1.0, 0.5 + 0.9 * bk.w, fine);
    m.n = normalize(gn + (bk.xyz - 0.5) * 0.8 * fine);
  }
  m.albedo = col; m.rough = 0.9; m.spec = 0.02;
  let low = select(mix(0.7, 1.0, smoothstep(0.0, 0.4, hf)), 1.0, leaf > 1.5);
  m.occ = mix(0.4, 1.05, ao) * low * mix(1.0, 0.7 + 0.5 * n1.y, lf);
  let out_ = normalize(vec3f(i.q.x - T.a.x, 0.0, i.q.z - T.a.z) + vec3f(1e-3, 0, 0));
  m.sunOcc = nt_u.l.x * mix(1.0, mix(0.35, 1.0, smoothstep(-0.6, 0.5, dot(out_.xz, normalize(SUN.xz)))) * mix(0.55, 1.0, ao) * mix(0.6, 1.25, n1.x), lf);
  m.indirect = 0.7;
  return nt_light(i, s, m, clipMotion(i.cur, i.old));
}
`;
export const mesh = (O) =>
  MOVE +
  VERT +
  NOISE +
  `fn nt_light(i: nt_O, s: SurfacePoint, m: Material, mo: vec4f) -> SurfaceOut { return shadeSurface(s, m, mo); }\n` +
  SHADE(O) +
  `@fragment fn fs(i: nt_O) -> SurfaceOut { return nt_shade(i); }`;

const RESP = /* wgsl */ `
fn nt_rsp(dif: f32, pale: f32) -> f32 {
  return mix(dif * 1.25 / (1.0 + dif), 0.95 * pow(dif, 1.05), max(sat(l_u.x3.z), l_u.z2.y) * (1.0 - 0.8 * pale) * 0.5);
}
fn nt_dif(n: vec3f, n0: vec3f, wrap: f32, rib: f32) -> f32 {
  let nl = dot(n, SUN); let w = wrap * 0.3; let nr = nl + l_u.x3.z * 0.02 * min(rib, 0.0) * smoothstep(0.05, 0.25, nl);
  return sat((nr + w) / (1.0 + w)) * smoothstep(-0.2, 0.12, dot(n0, SUN));
}
fn nt_horn(n: vec3f, v: vec3f, wrap: f32) -> f32 {
  let nl = dot(n, SUN); let nv = clamp(dot(n, v), 0.02, 1.0); let s2 = 0.45; let oA = 1.0 - 0.5 * s2 / (s2 + 0.33);
  let oB = 0.45 * s2 / (s2 + 0.09);
  let vt = v - n * dot(n, v); let lt = SUN - n * nl;
  let cphi = dot(vt, lt) * inverseSqrt(max(dot(vt, vt) * dot(lt, lt), 1e-6));
  let cmax = max(sat(nl), nv); let cmin = min(sat(nl), nv);
  let oren = (oA + oB * max(cphi, 0.0) * sqrt(max(1.0 - cmin * cmin, 0.0)) * sqrt(max(1.0 - cmax * cmax, 0.0)) / max(cmax, 0.25)) * 1.12;
  return mix(mix(1.0, 1.0 - 0.1 * pow(sat(dot(v, SUN)), 2.0), 0.9 * (1.0 - wrap)), clamp(oren, 0.8, 1.35), sat(l_u.z0.w) * (1.0 - wrap));
}
fn nt_k(n: vec3f, n0: vec3f, sd: vec3f) -> f32 {
  let dn = 1.2 * dot(n - n0, sd) + 1.0 * (dot(n0, sd) - sd.y * 0.8);
  let k = exp2(clamp(select(1.7, 1.4, dn > 0.0) * dn + 0.1, -1.0, 0.75));
  return (0.62 + 0.7 * (0.5 + 0.5 * dot(n, normalize(vec3f(SUN.x, 0.8, SUN.z))))) * mix(1.0, k, min(1.2 * l_u.amb.y * l_u.x3.y, 1.5) * (1.0 - 0.5 * max(smoothstep(0.92, 0.6, n0.y), 0.3)));
}
`;

export const probe = () =>
  MOVE +
  RESP +
  /* wgsl */ `
@in ro nt_cl: array<vec4f>; @in rw nt_lo: array<vec4f>;
fn nt_ask(s: SurfacePoint, m: Material) -> vec4f { return lightSurfaceVis(s, m); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let c = gid.x; if (c >= u32(nt_u.m.w)) { return; }
  let A = nt_cl[c * 2u]; let B = nt_cl[c * 2u + 1u]; let i = u32(A.w); let T = nt_t[i]; let h = T.a.w;
  var d = vec3f(0); if (T.b.y > 0.0) { d = nt_move(A.xyz / h, A.xz / h, nt_state(T, i, nt_u.k.y), nt_u.k.y, T) * h; }
  let p = T.a.xyz + A.xyz + d; let n0 = normalize(B.xyz); let wrap = B.w;
  let fm = l_formAt(p.xz); let rib = tanh(fm.z * 7.5);
  let sd = normalize(vec3f(fm.x, 0.7, fm.y) + vec3f(SUN.x, 0.0, SUN.z) * 0.6);
  var s = surfacePoint(p, n0, 5.0, SURFACE_ROCK);
  var m = defaultMaterial(n0); m.albedo = vec3f(0.08); m.rough = 0.9; m.spec = 0.0; m.indirect = 0.7; m.wrap = wrap;
  m.sunOcc = 0.0;
  let a0 = nt_ask(s, m).rgb;

  let n1 = normalize(n0 + vec3f(0.35, 0.3, -0.25) * select(1.0, -1.0, n0.y > 0.5)); m.n = n1;
  let a1 = nt_ask(s, m).rgb; let k0 = nt_k(n0, n0, sd); let k1 = nt_k(n1, n0, sd);
  let share = clamp((luma(a1) / max(luma(a0), 1e-7) - 1.0) / select(k1 / k0 - 1.0, 1e-3, abs(k1 / k0 - 1.0) < 1e-3), 0.0, 1.0);

  var g0 = n0; let nl0 = dot(n0, SUN);
  if (nl0 < 0.2) {
    g0 = normalize(n0 + SUN * (0.25 - nl0) * 1.6); if (dot(g0, SUN) < 0.15) { g0 = SUN; }
  }
  var s2 = s; s2.n = g0; m.n = SUN; let base = nt_ask(s2, m).rgb;
  m.sunOcc = 1.0; let r = nt_ask(s2, m);
  let sun = max(r.rgb - base, vec3f(0)) / (0.08 * nt_rsp(nt_dif(SUN, g0, wrap, rib), 0.0) * nt_horn(SUN, s.v, wrap));
  var tr = vec3f(0);
  if (r.a > 0.0 && wrap > 0.5) {
    m.sunOcc = 0.0; m.albedo = vec3f(0); m.n = -SUN; let t0 = nt_ask(s2, m).rgb; m.trans = vec3f(1);
    tr = max(nt_ask(s2, m).rgb - t0 - SKYC * 0.2, vec3f(0)) * 2.0;
  }
  nt_lo[c * 4u] = vec4f(a0 / 0.08, share); nt_lo[c * 4u + 1u] = vec4f(sun, r.a); nt_lo[c * 4u + 2u] = vec4f(tr, rib);
  nt_lo[c * 4u + 3u] = vec4f(sd, k0);
}`;

export const fast = (O, cut = true) =>
  MOVE +
  RESP +
  VERT.replace(
    '@location(6) @interpolate(flat) id: u32 };',
    '@location(6) @interpolate(flat) id: u32, @location(7) @interpolate(flat) cl: u32 };',
  ).replace('o.id = i; return o;', 'o.id = i; o.cl = u32(N.w); return o;') +
  NOISE +
  /* wgsl */ `
@in ro nt_lo: array<vec4f>;
fn nt_light(i: nt_O, s: SurfacePoint, m: Material, mo: vec4f) -> SurfaceOut {
  let c = i.cl * 4u; let A = nt_lo[c]; let S = nt_lo[c + 1u]; let R = nt_lo[c + 2u]; let K = nt_lo[c + 3u];
  let n = m.n; let v = s.v; let occ = m.occ; let al = luma(m.albedo); let pale = smoothstep(0.25, 0.6, al);
  let amb = A.rgb * (1.0 + A.w * (nt_k(n, s.n, K.xyz) / K.w - 1.0)) * occ;
  let sv = S.w; let nl = dot(n, SUN);
  var col = amb;
  if (sv > 0.0) { let ease = 1.0 / (1.0 + l_u.x8.y * max(al - 0.08, 0.0) * (1.0 - 0.5 * smoothstep(0.4, 0.7, al)));
    col += S.rgb * ease * mix(1.0, occ, 0.25) * nt_rsp(nt_dif(n, s.n, m.wrap, R.w), pale) * m.sunOcc * nt_horn(n, v, m.wrap);
    }
  var o = m.albedo * col;
  let nv = clamp(dot(n, v), 0.02, 1.0); let fr = m.spec + (1.0 - m.spec) * pow(1.0 - nv, 5.0) * 0.1;
  let Rf = reflect(-v, n);
  o += SKYC * l_u.amb.x * fr * 0.6 * occ * 0.6 * 0.37 * sat(Rf.y * 4.0 + 0.5);
  if (sv > 0.0) {
    let hv = normalize(v + SUN + vec3f(0, 1e-5, 0)); let a2 = 0.6561; let nh = sat(dot(n, hv));
    let q = nh * nh * (a2 - 1.0) + 1.0; let kk = 0.45; let l1 = sat(nl);
    let gg = a2 / (PI * q * q) * 0.25 / ((l1 * (1.0 - kk) + kk) * (max(dot(n, v), 0.05) * (1.0 - kk) + kk) + 1e-4) * l1;
    o += S.rgb * PI * min(gg, 6.0) * m.spec * m.sunOcc * 0.47; }
  if (m.trans.r > 0.0) { o += m.trans * (R.rgb * sat(-nl) * 0.5 + SKYC * 0.2); }
  return surfaceOut(o, m.ao, mo, s.id, m.n, m.albedo, sv);
}
` +
  (cut ? SHADE(O) : SHADE(O).replace('if (isLeaf && fine > 0.0 &&', 'if (false &&')) +
  `@fragment fn fs(i: nt_O) -> SurfaceOut { return nt_shade(i); }`;

export const bake = (O, n) =>
  COMMON +
  NOISE +
  /* wgsl */ `
@in ro nt_geo: array<vec4f>; @in rw nt_ix: array<u32>;
fn nt_val(q: vec3f, ao: f32, fp: f32) -> f32 {
  let n1 = nt_n(q, 1.6, fp); let n3 = nt_n(q * vec3f(1.0, 1.6, 1.0) + 7.0, 0.7, fp);
  let n4 = nt_n(q * vec3f(1.0, 1.3, 1.0) + 11.0, 0.32, fp);
  return (n1.w - 0.5) * 2.0 + (n3.w - 0.5) * 2.5 + (n4.w - 0.5) * 1.5 + (0.8 - ao) * 0.8; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let t = gid.x; if (t >= ${n}u) { return; }
  let a = nt_ix[t * 3u] * 4u; let b = nt_ix[t * 3u + 1u] * 4u; let c = nt_ix[t * 3u + 2u] * 4u;
  let ka = nt_geo[a + 2u]; if (!(ka.y > 0.5 && ka.y < 1.5)) { return; }
  let kb = nt_geo[b + 2u]; let kc = nt_geo[c + 2u];
  let pa = nt_geo[a]; let T = nt_t[u32(pa.w)]; let o = T.a.xyz + T.c.y * 17.0;
  let A = pa.xyz + o; let B = nt_geo[b].xyz + o; let C = nt_geo[c].xyz + o; let M = (A + B + C) / 3.0;
  let km = (ka.x + kb.x + kc.x) / 3.0;
  let fp = max(T.a.w, 6.0) / 320.0; let th = ${f(-0.75 + O.rag + (O.bias || 0))};
  var v = nt_val(M, km, fp) * 0.4;
  v += 0.2 * (nt_val(mix(M, A, 0.6), mix(km, ka.x, 0.6), fp) + nt_val(mix(M, B, 0.6), mix(km, kb.x, 0.6), fp) + nt_val(mix(M, C, 0.6), mix(km, kc.x, 0.6), fp));
  if (v < th) { nt_ix[t * 3u + 1u] = a / 4u; nt_ix[t * 3u + 2u] = a / 4u; }
}`;

export const canCache = (src) =>
  [
    'fn l_formAt',
    'dif * 1.25 / (1.0 + dif)',
    'let dn = 1.2 * dot(n - n0, sd)',
    'm.trans * (SUNC * gs * sv * sat(-nl) * 0.5 + SKYC * 0.2)',
    'mix(1.0, occ, 0.25) * sv * rsp * m.sunOcc',
    'l_u.z0.w',
    'l_u.x8.y',
    'l_u.z2.y',
  ].every((k) => src.includes(k));

export const CAST = /* wgsl */ `
@in ro nt_cp: array<vec4f>;
@vertex fn vsCaster(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return casterClip(nt_cp[vi].xyz); }`;
export const CAST2 = /* wgsl */ `
@in ro nt_cp: array<vec4f>; @in uniform nt_sv: mat4x4f;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return nt_sv * vec4f(nt_cp[vi].xyz, 1); }`;

export const DECAL =
  COMMON +
  /* wgsl */ `
@in texD nt_z; @in ro nt_g: array<vec4f>;

struct nt_D { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> nt_D {
  var o: nt_D; o.pos = vec4f(2, 2, 0, 1); o.id = ii;
  let G = nt_g[ii * 2u]; let r = G.xyz - F.eye.xyz; let z = dot(r, F.fwd.xyz); let R = G.w * 1.6 + 1.0;
  if (z < R) { return o; }
  let tx = length(F.right.xyz); let ty = length(F.up.xyz);
  let c = vec2f(dot(r, F.right.xyz / tx) / (z * tx), dot(r, F.up.xyz / ty) / (z * ty));
  let e = vec2f(R / ((z - R) * tx), R / ((z - R) * ty));
  var k = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  o.pos = vec4f(c + k[vi] * e, 0.5, 1); return o;
}
fn nt_at(px: vec2i) -> vec3f {
  let p = clamp(px, vec2i(0), vec2i(F.res.xy) - 1); let uv = (vec2f(p) + 0.5) * F.res.zw;
  let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - F.lens.xy;
  return F.eye.xyz + (F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y) * (F.lens.z / max(textureLoad(nt_z, p, 0), 1e-7));
}
fn nt_n3(p: vec3f, s: f32) -> vec4f { return textureSampleLevel(tNoise3, sRep, p / s, 0.0); }
@fragment fn fs(i: nt_D) -> @location(0) vec4f {
  let G = nt_g[i.id * 2u]; let Q = nt_g[i.id * 2u + 1u];
  let px = vec2i(i.pos.xy); let p = nt_at(px); let d = p - G.xyz;
  let r = length(d.xz); if (r > G.w * 1.5) { discard; }
  let hy = d.y - dot(d.xz, Q.xy);
  if (abs(hy) > 1.6 + r * 0.3) { discard; }

  let own = smoothstep(Q.z * 1.6, Q.z * 2.6, r) + (1.0 - smoothstep(0.05, 0.3, hy));
  let up = (1.0 - smoothstep(0.7, 1.6, hy - r * 0.2)) * sat(own);
  let n1 = nt_n3(p + G.xyz * 0.37, 9.0); let n2 = nt_n3(p, 2.3);
  let n3 = nt_n3(vec3f(p.x * 1.0 + p.z * 0.6, p.y * 2.0, p.z * 2.5 - p.x), 0.9);
  let e = r / G.w + (n1.x - 0.5) * 0.7 + (n2.y - 0.5) * 0.35;
  let soil = (1.0 - smoothstep(0.35, 1.0, e)) * up;

  let drift = smoothstep(0.42, 0.62, n2.x * 0.6 + n1.z * 0.4) * (1.0 - smoothstep(0.6, 1.25, e)) * up * Q.w;
  var m = mix(vec3f(1), vec3f(0.62, 0.50, 0.40), soil * 0.85);
  m = mix(m, vec3f(1.05, 0.78, 0.55) * (0.6 + 0.8 * n3.w), drift * 0.7);

  let contact = mix(0.25, 1.0, smoothstep(Q.z, Q.z + 0.9 + 0.3 * n2.z, r));
  let crown = mix(0.62, 1.0, smoothstep(0.2, 1.3, e));
  m *= mix(1.0, contact * crown, up);
  return vec4f(mix(vec3f(1), m, nt_u.n.y), 1);
}`;
