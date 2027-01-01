const g9 = (x) => (+x).toExponential(7);
const v3 = (a) => `vec3f(${g9(a[0])},${g9(a[1])},${g9(a[2])})`;
export const BX = 12,
  BZ = 32,
  NROW = 32;

export const LOOKW = {
  wpDet: 0.58,
  wpDet2: 0.36,
  wpLDet: 0.55,
  wpDetS: 0.5,
  wpCrisp: 1.4,
  wpStep: 1.0,
  wpView: 4,
  wpLK: 0.5,
  wpTap: 1.3,
  wpLift: 0.3,
  wpMicro: 1.0,
  wpSkyK: 0.16,
  wpShadow: 0.5,
  wpDbg: 0,
  wpFireH: 25,
  wpLump: 0.5,
  wpFringe: 0.4,
  wpGain: 1.0,
  wpLayer: 1.0,
  wpSurf: 0.5,
  wpWrap: 0.2,
  wpFarC: 0.2,
  wpHiDet: 0.7,
  wpHiView: 1.8,
  wpHiForm: 1.0,
};

export function mapWGSL(F) {
  const G = F.grid;
  return /* wgsl */ `
@in uniform wp_g: array<vec4f, ${G.NT * 2}>;
const wp_CT = vec2f(${g9(G.ct)},${g9(G.st)});
const wp_O = ${v3(F.vent)}; const wp_WA = vec2f(${g9(F.wind[0])},${g9(F.wind[1])}); const wp_WB = vec2f(${g9(-F.wind[1])},${g9(F.wind[0])});
const wp_Y0 = ${g9(G.y0)}; const wp_Y1 = ${g9(G.y1)}; const wp_G0 = ${g9(G.g0)}; const wp_G1 = ${g9(G.g1)}; const wp_LU = ${g9(G.LU)};
const wp_SUNL = ${v3(F.sunL)};
fn wp_loc(p: vec3f) -> vec3f { let d = p - wp_O; return vec3f(dot(d.xz, wp_WA), d.y, dot(d.xz, wp_WB)); }
fn wp_wld(l: vec3f) -> vec3f { let h = wp_WA * l.x + wp_WB * l.z; return wp_O + vec3f(h.x, l.y, h.y); }
fn wp_dl(d: vec3f) -> vec3f { return vec3f(dot(d.xz, wp_WA), d.y, dot(d.xz, wp_WB)); }
fn wp_half(h: f32) -> f32 { return wp_G0 + wp_G1 * max(h - wp_Y0, 0.0); }
fn wp_wz(h: f32) -> f32 { return log(wp_half(h) / wp_G0) / (wp_G1 * wp_LU); }
fn wp_hz(w: f32) -> f32 { return wp_Y0 + wp_G0 * (exp(w * wp_LU * wp_G1) - 1.0) / wp_G1; }
fn wp_m(l: vec3f) -> vec3f { return vec3f(l.x * wp_CT.x - l.y * wp_CT.y, l.x * wp_CT.y + l.y * wp_CT.x, l.z); }
fn wp_unm(m: vec3f) -> vec3f { return vec3f(m.x * wp_CT.x + m.y * wp_CT.y, m.y * wp_CT.x - m.x * wp_CT.y, m.z); }

fn wp_row(w: f32) -> vec4f {
  let f = sat(w) * ${G.NT - 1}.0; let i = min(i32(f), ${G.NT - 2}); return mix(wp_g[i], wp_g[i + 1], f - f32(i));
}

fn wp_row2(w: f32) -> vec4f {
  let f = sat(w) * ${G.NT - 1}.0; let i = min(i32(f), ${G.NT - 2}) + ${G.NT}; return mix(wp_g[i], wp_g[i + 1], f - f32(i - ${G.NT}));
}
fn wp_uvwm(m: vec3f) -> vec3f {
  let w = wp_wz(m.y);
  return vec3f((m.x - wp_row(w).x) / wp_row2(w).x * 0.5 + 0.5, m.z / wp_half(m.y) * 0.5 + 0.5, select(w, -1.0, m.y < wp_Y0));
}
fn wp_uvw(l: vec3f) -> vec3f { return wp_uvwm(wp_m(l)); }
fn wp_fromuvw(q: vec3f) -> vec3f { let h = wp_hz(q.z); return wp_unm(vec3f(wp_row(q.z).x + (q.x * 2.0 - 1.0) * wp_row2(q.z).x, h, (q.y * 2.0 - 1.0) * wp_half(h))); }
fn wp_inside(q: vec3f) -> bool { return all(q > vec3f(0)) && all(q < vec3f(1)); }
fn wp_axisW(w: f32) -> vec4f { let r = wp_row(w); return vec4f(wp_wld(wp_unm(vec3f(r.y, wp_hz(w), 0.0))), r.z); }
fn wp_axis(h: f32) -> vec4f {
  var a = wp_axisW(0.0);
  for (var i = 1; i <= 16; i++) {
    let b = wp_axisW(f32(i) / 16.0); let ha = a.y - wp_O.y; let hb = b.y - wp_O.y;
    if hb >= h { return mix(a, b, sat((h - ha) / max(hb - ha, 1e-3))); } a = b;
  }
  return a;
}
`;
}

export function commonWGSL(F, keys) {
  const n = Math.ceil(keys.length / 4);
  return /* wgsl */ `
struct wp_U { a: vec4f, b: vec4f, k: array<vec4f, ${n}> };
@in uniform wp_u: wp_U;
${keys.map((k, i) => `fn K_${k}() -> f32 { return wp_u.k[${i >> 2}][${i & 3}]; }`).join('\n')}
`;
}

export const profWGSL = /* wgsl */ `
fn wp_ageS(s: f32) -> f32 { return smoothstep(60.0, 1100.0, s); }
fn wp_cw(age: f32) -> f32 { return mix(0.05, 0.16, age); }
fn wp_core(e: f32, w: f32) -> f32 { let k = sat(e / w); return k * k * (3.0 - 2.0 * k); }
fn wp_lw(age: f32) -> f32 { return mix(0.06, 0.2, age); }
fn wp_loose(e: f32, w: f32) -> f32 { let k = sat(e / w); return k * k * (3.0 - 2.0 * k) * (0.45 + 1.1 * sat(e * 4.0)); }
`;

export const readWGSL = /* wgsl */ `
@in tex3 wp_d; @in tex3 wp_l; @in tex3 wp_l2;
fn wp_sigL(l: vec3f) -> f32 { let q = wp_uvw(l); if !wp_inside(q) { return 0.0; } return textureSampleLevel(wp_d, sLin, q, 0.0).x;
}
fn wp_sig(p: vec3f) -> f32 { return wp_sigL(wp_loc(p)); }
fn wp_sunOD(p: vec3f) -> f32 {
  let q = wp_uvw(wp_loc(p)); if !wp_inside(q) { return 0.0; } return textureSampleLevel(wp_l, sLin, q, 0.0).x;
}
`;

export const evalWGSL = /* wgsl */ `
@in ro wp_p: array<vec4f>; @in ro wp_bin: array<u32>; @in ro wp_idx: array<u32>;
@in tex3 wp_n; @in tex3 fx_lob;
fn wp_binAt(q: vec3f) -> vec2u {
  let b = min(vec3u(max(q, vec3f(0)) * vec3f(${BX}.0, ${BX}.0, ${BZ}.0)), vec3u(${BX - 1}u, ${BX - 1}u, ${BZ - 1}u));
  let bi = (b.z * ${BX}u + b.y) * ${BX}u + b.x; let i0 = wp_bin[bi]; return vec2u(i0, min(wp_bin[bi + 1u], i0 + 96u));
}
fn wp_edge(q: vec3f, h: f32) -> f32 {
  return smoothstep(0.0, 0.08, min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y))) * (1.0 - smoothstep(0.92, 1.0, q.z)) * smoothstep(-18.0, 15.0, h);
}
fn wp_smax(a: f32, b: f32, k: f32) -> f32 {
  let h = sat(0.5 + 0.5 * (b - a) / k); return mix(a, b, h) + k * h * (1.0 - h);
}
fn wp_eval(l: vec3f, rg: vec2u, R: f32) -> vec4f {
  var fc = -0.6; var ac = 0.0; var wc = 0.0; var sc = 0.0;
  var fl = -0.6; var al = 0.0; var wl = 0.0; var sl = 0.0;
  var held = false; var oc = 0.0; var ol = 0.0;
  let lump = K_wpLump(); let lay = K_wpLayer(); let fringe = K_wpFringe();
  for (var i = rg.x; i < rg.y; i++) {
    let o = wp_idx[i] * 8u;
    let bd = wp_p[o + 6u]; let d0 = l - bd.xyz;
    if dot(d0, d0) > bd.w * bd.w { continue; }
    let P0 = wp_p[o]; let d = l - P0.xyz;
    let A = wp_p[o + 1u]; let B = wp_p[o + 2u]; let C = wp_p[o + 3u];
    var u = vec3f(dot(d, A.xyz), dot(d, B.xyz), dot(d, C.xyz));
    let r2 = dot(u.xy, u.xy); if r2 > 1.56 { continue; }
    u.z += A.w * min(r2, 1.0);
    let e0 = 0.8 - length(u);
    if e0 < -0.45 { continue; }
    let S = wp_p[o + 4u]; let M = wp_p[o + 5u]; var E = wp_p[o + 7u];

    var hold = 1.0;
    if E.y < 0.0 {
      let hq = floor(-E.y / 4.0); hold = hq / 255.0; E.y = -E.y - 4.0 * hq;
      if !held { held = true; oc = max(ac / max(wc, 1e-12), sc * 0.7); ol = max(al / max(wl, 1e-12), sl * 0.6); }
    }
    let fc0 = fc; let fl0 = fl;
    let asym = E.w;
    let lee = asym * (1.0 - smoothstep(-0.7, 0.4, u.z));
    let tear = sat(B.w + 0.25 * lee);
    let nq = u * M.xyz * E.y + S.xyz + vec3f(0.0, S.w, S.w * 0.5);
    let n = textureSampleLevel(wp_n, sRep, nq, 1.0) - 0.5;
    let cq = nq * 0.9 + vec3f(n.z, n.w, n.z - n.w) * (0.04 + 0.14 * tear);
    let cb = textureSampleLevel(fx_lob, sRep, cq, 1.0).xy - 0.5;
    let bil = cb.x * 1.1 + n.x * 0.6;
    let torn = n.y * 1.0 + cb.y * 0.5;

    let th = 1.0 / length(C.xyz); let ra = 1.0 / length(A.xyz);
    let k = mix(th, ra, 0.25) / R;
    let lim = (e0 + 0.45) * 1.5 - 0.45;
    var e = e0 + mix(bil, torn, tear) * lump + n.z * E.z * 0.4 - tear * 0.05 - M.w;
    let lam = E.x * lay;
    if lam > 0.01 {
      let ph = (u.z * 0.9 + 0.25 * r2) * 1.6 + n.w * 1.4 + n.y * 0.6;
      e -= lam * smoothstep(0.35, 1.0, abs(fract(ph) - 0.5) * 2.0) * 0.4;
    }
    let loose = sat(C.w);
    let core = 1.0 - smoothstep(0.3, 0.9, loose);
    if core > 0.0 {
      let ec = min(e - 0.14 * lee - 0.5 * (1.0 - core), lim) * k;
      fc = wp_smax(fc, ec, 0.08);
      let w = sat((ec + 0.45) / 0.5); let a = P0.w * (0.4 + 0.6 * core);
      ac += a * a * w; wc += a * w; sc += a * w * sat((ec + 0.2) / 0.3);
    }

    let fr = (1.0 - core) + core * fringe * lee * lee * (0.3 + 0.7 * tear);
    if fr > 0.005 {
      let et = e0 + 0.25 * core * lee + (torn * 1.3 + n.z * E.z * 0.5) * lump - 0.04 - M.w;
      let el = min(mix(et, e, 1.0 - core), lim) * k;
      fl = wp_smax(fl, el, 0.1);
      let a = mix(P0.w, min(P0.w, 1.2 / R), core) * fr;
      let w = sat((el + 0.4) / 0.5);
      al += a * a * w; wl += a * w; sl += a * w * sat((el + 0.15) / 0.3);
    }
    if hold < 1.0 {
      let c2 = max(ac / max(wc, 1e-12), sc * 0.7); let l2 = max(al / max(wl, 1e-12), sl * 0.6);

      oc = mix(select(oc, c2, oc <= 0.0), c2, hold); ol = mix(select(ol, l2, ol <= 0.0), l2, hold);
      fc = mix(fc0, fc, hold); fl = mix(fl0, fl, hold);
    }
  }
  if held { return vec4f(max(fc, -0.6), oc, max(fl, -0.6), ol); }
  let c1 = ac / max(wc, 1e-12); let l1 = al / max(wl, 1e-12);
  return vec4f(max(fc, -0.6), max(c1, sc * 0.7), max(fl, -0.6), max(l1, sl * 0.6));
}
`;

export const buildWGSL = (F) =>
  evalWGSL +
  /* wgsl */ `
@out tex3 wp_o: rgba16float;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(wp_o); if any(id >= D) { return; }
  let q = (vec3f(id) + 0.5) / vec3f(D); let l = wp_fromuvw(q);
  let v = wp_eval(l, wp_binAt(q), wp_row(q.z).z); let ef = wp_edge(q, l.y);
  textureStore(wp_o, id, vec4f(clamp(mix(-0.6, v.x, ef), -0.6, 1.0), v.y * ef, clamp(mix(-0.6, v.z, ef), -0.6, 1.0), v.w * ef));
}`;

export const densWGSL = /* wgsl */ `
@in tex3 wp_f; @out tex3 wp_o: rgba16float;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(wp_o); if any(id >= D) { return; }
  let age = wp_ageS(wp_row2((f32(id.z) + 0.5) / f32(D.z)).y);
  let cw = wp_cw(age) * 1.5; let lw = wp_lw(age);
  var c = 0.0; var s = 0.0; var occ = 0.0;
  for (var k = 0; k < 8; k++) {
    let v = textureLoad(wp_f, vec3i(id) * 2 + vec3i(k & 1, (k >> 1) & 1, k >> 2), 0);
    c += v.y * wp_core(v.x + 0.03, cw); s += v.w * wp_loose(v.z + 0.04, lw);
    occ = max(occ, select(0.0, 1.0, (v.x > -0.4 && v.y > 0.0) || (v.z > -0.4 && v.w > 0.0)));
  }
  c /= 8.0; s /= 8.0;
  textureStore(wp_o, id, vec4f(c + s * mix(0.6, 1.0, age), c, s, occ));
}`;

export const noiseWGSL = /* wgsl */ `
@out tex3 o: rgba8unorm;
fn wn_w(i: vec3i, per: i32) -> vec3i { return ((i % per) + per) % per; }
fn wn_p(p: vec3f, per: i32) -> f32 {
  let i = vec3i(floor(p)); let fr = fract(p); let u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
  var acc = array<f32, 8>();
  for (var k = 0; k < 8; k++) {
    let o3 = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let gr = normalize(h33(wn_w(i + o3, per) + per * 71) * 2.0 - 1.0 + 1e-3); acc[k] = dot(gr, fr - vec3f(o3));
  }
  return mix(mix(mix(acc[0], acc[1], u.x), mix(acc[2], acc[3], u.x), u.y), mix(mix(acc[4], acc[5], u.x), mix(acc[6], acc[7], u.x), u.y), u.z);
  }
fn wn_c(p: vec3f, per: i32) -> f32 { let i = vec3i(floor(p)); let fr = fract(p); var m = 4.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let q = vec3i(x, y, z); let hh = h33(wn_w(i + q, per) + 191); let r = vec3f(q) + hh - fr; m = min(m, dot(r, r));
      }
    }
  }
  return sqrt(m);
  }
fn wn_f(uv: vec3f, per: i32, n: i32) -> f32 {
  var s = 0.0; var a = 1.0; var q = per;
  for (var i = 0; i < 5; i++) {
    if i >= n { break; } s += a * wn_p(uv * f32(q), q); q *= 2; a *= 0.5;
  }
  return s;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec3f(id) + 0.5) / 128.0;
  let w1 = wn_f(uv, 3, 2); let w2 = wn_f(uv + 0.37, 3, 2); let w3 = wn_f(uv + 0.71, 3, 2);
  let w = uv + vec3f(w1, w2, w3) * 0.12;
  let base = wn_f(w, 4, 4);
  let bil = (1.0 - wn_c(w * 4.0, 4)) * 0.55 + (1.0 - wn_c(w * 8.0, 8)) * 0.3 + (1.0 - wn_c(w * 16.0, 16)) * 0.15;
  let r = sat(0.5 + base * 0.7 + (bil - 0.5) * 1.1);
  let w4 = uv + vec3f(w2, w3, w1) * 0.25;
  let t1 = wn_f(w4, 4, 5); let rid = 1.0 - abs(wn_p(w4 * 6.0, 6)) * 2.5;
  let g = sat(0.5 + t1 * 1.25 + (rid - 0.6) * 0.18);
  textureStore(o, id, vec4f(r, g, sat(0.5 + w1 * 1.5), sat(0.5 + w2 * 1.5)));
}`;

export const mipWGSL = (fmt) => `@in tex3 a; @out tex3 o: ${fmt};
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(o); if any(id >= D) { return; } let p = vec3i(id) * 2; var s = vec4f(0);
  for (var k = 0; k < 8; k++) { s += textureLoad(a, p + vec3i(k & 1, (k >> 1) & 1, k >> 2), 0); }
  textureStore(o, id, s / 8.0); }`;

export const lightGridWGSL = (F) => /* wgsl */ `
@in tex3 wp_d; @out tex3 wp_o: rgba16float; @out tex3 wp_o2: rgba16float;
fn sg(l: vec3f, lod: f32) -> f32 {
  let q = wp_uvw(l); if !wp_inside(q) { return 0.0; } return textureSampleLevel(wp_d, sLin, q, lod).x;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(wp_o); if any(id >= D) { return; }
  let q = (vec3f(id) + 0.5) / vec3f(D);
  let row = wp_row(q.z); let l = wp_fromuvw(q); let R = row.z;
  let lk = K_wpLK() * (1.0 + 2.2 * wp_ageS(wp_row2(q.z).y));
  var od = 0.0; var near = 0.0; var t = 0.0; var s = R * 0.06;
  for (var i = 0; i < 12; i++) {
    let v = sg(l + wp_SUNL * (t + 0.5 * s), min(f32(i) * 0.3, 2.5)) * s; od += v; if t < R * 0.3 { near += v; } t += s;
    s *= 1.4;
  }

  let e = R * 0.3;
  let gx = sg(l - vec3f(e, 0, 0), 2.0) - sg(l + vec3f(e, 0, 0), 2.0);
  let gy = sg(l - vec3f(0, e, 0), 2.0) - sg(l + vec3f(0, e, 0), 2.0);
  let gz = sg(l - vec3f(0, 0, e), 2.0) - sg(l + vec3f(0, 0, e), 2.0);
  let ax = wp_unm(vec3f(row.y, wp_hz(q.z), 0.0));
  let outw = (l - ax) / R;
  let gr = vec3f(gx, gy, gz) * R / 4.0;
  let N = normalize(gr + outw * 0.35 + vec3f(0, 1e-3, 0));
  ${
    F.P.full
      ? `//
  let ld = normalize(wp_SUNL + vec3f(0, 0.35, 0)); var tw = 0.0; var aw = 0.0;
  for (var i = 1; i <= 4; i++) {
    let dd = ld * (R * 0.2 * f32(i)); tw += sg(l + dd, 1.0 + f32(i) * 0.4); aw += sg(l - dd, 1.0 + f32(i) * 0.4);
  }
  let form0 = clamp(dot(N, normalize(wp_SUNL + vec3f(0, 0.25, 0))), -1.0, 1.0);
  let form = clamp(mix(form0, 1.3 * (aw - tw) / (aw + tw + 0.5 / R) - 0.1, 0.5 * K_wpHiForm()), -1.0, 1.0);`
      : 'let form = clamp(dot(N, normalize(wp_SUNL + vec3f(0, 0.25, 0))), -1.0, 1.0);'
  }
  let key = dot(N, normalize(vec3f(wp_SUNL.x * 0.6, 0.8, wp_SUNL.z * 0.6)));
  var sky = 0.0; let sk = K_wpSkyK();
  for (var j = 0; j < 5; j++) {
    let an = f32(j) * 1.5708 + 0.4;
    var d = normalize(vec3f(cos(an) * 0.8 + wp_SUNL.x * 0.4, 0.6, sin(an) * 0.8 + wp_SUNL.z * 0.4)); var w = 0.15;
    if j == 4 {
      d = normalize(vec3f(wp_SUNL.x * 0.35, 1.0, wp_SUNL.z * 0.35)); w = 0.4;
    }
    var o = 0.0; var tt = 0.0; var st = R * 0.1;
    for (var i = 0; i < 5; i++) { o += sg(l + d * (tt + 0.5 * st), 0.5 + f32(i) * 0.5) * st; tt += st; st *= 1.7; }
    sky += w * exp(-o * sk);
  }
  var lo = 0.0;
  {
    var tt = 0.0; var st = R * 0.12;
    for (var i = 0; i < 4; i++) {
      lo += sg(l - vec3f(0, tt + 0.5 * st, 0), 1.0) * st; tt += st; st *= 1.7;
    }
  }
  var fo = 30.0;
  let src = vec3f(0, K_wpFireH(), 0); let fd = l - src; let fl = length(fd);
  if fl < 400.0 {
    fo = 0.0; let st = max(fl - 15.0, 0.0) / 8.0;
    for (var i = 0; i < 8; i++) { fo += sg(l - fd / max(fl, 1e-3) * (f32(i) + 0.5) * st, 0.5) * st; } fo = min(fo, 25.0);
  }
  textureStore(wp_o, id, vec4f(min(od * lk, 60.0), min(near * lk, 60.0), sky, min(fo, 60.0)));
  textureStore(wp_o2, id, vec4f(form, exp(-lo * sk), key, dot(N, -fd / max(fl, 1e-3))));
}`;

export const tableWGSL = /* wgsl */ `
@out tex wp_to: rgba16float;
@compute @workgroup_size(1, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let w = max(f32(id.y) / ${NROW - 1}.0, 0.12); let A = wp_axisW(w); let p = A.xyz; let r = A.w;
  var L = lightProbe(p);
  let o1 = vec3f(r * 0.6, 0, r * 0.4); let l1 = lightProbe(p + o1); let l2 = lightProbe(p - o1);
  var vis = 0.0;
  for (var j = -2; j <= 2; j++) {
    vis += lightProbe(wp_axisW(clamp(w + f32(j) * 0.04, 0.14, 1.0)).xyz + SUN * r * 1.5 + o1 * f32(j) * 0.4).sunVis;
  }
  textureStore(wp_to, vec2u(0, id.y), vec4f(L.sun * max(vis * 0.2, 0.8), 1));
  textureStore(wp_to, vec2u(1, id.y), vec4f((L.sky + l1.sky + l2.sky) / 3.0, 1));
  textureStore(wp_to, vec2u(2, id.y), vec4f((L.bounce + l1.bounce + l2.bounce) / 3.0, 1));
}`;

export function sunMap(F) {
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nm = (a) => {
    const l = Math.hypot(...a);
    return a.map((x) => x / l);
  };
  const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const S = nm(F.sun),
    X = nm(cr([0, 1, 0], S)),
    Y = cr(S, X);
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) {
    const p = [0, 1, 2].map((k) => ((i >> k) & 1 ? F.max[k] : F.min[k]) - F.vent[k]);
    [X, Y, S].forEach((a, k) => {
      const v = dt(p, a);
      lo[k] = Math.min(lo[k], v);
      hi[k] = Math.max(hi[k], v);
    });
  }
  const head = `const wp_SX = ${v3(X)}; const wp_SY = ${v3(Y)}; const wp_SB = vec4f(${g9(lo[0])},${g9(lo[1])},${g9(hi[0] - lo[0])},${g9(hi[1] - lo[1])});`;
  const build =
    head +
    /* wgsl */ `
@in tex3 wp_d; @out tex wp_so: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = wp_SB.xy + (vec2f(id.xy) + 0.5) / 128.0 * wp_SB.zw; let o = wp_O + wp_SX * a.x + wp_SY * a.y;
  var od = 0.0; var zc = 0.0; let st = ${g9((hi[2] - lo[2]) / 64)};
  for (var i = 0; i < 64; i++) {
    let z = ${g9(lo[2])} + (f32(i) + 0.5) * st; let q = wp_uvw(wp_loc(o + SUN * z));
    if wp_inside(q) {
      let v = textureSampleLevel(wp_d, sLin, q, 2.0).x * st; od += v; zc += v * z;
    }
  }
  textureStore(wp_so, id.xy, vec4f(min(od * K_wpShadow(), 20.0), zc / max(od, 1e-5), 120.0, 0));
}`;
  const pub =
    head +
    /* wgsl */ `
@in tex wp_sm; @in tex3 wp_d;
const FX_TOP = 0.0; const FX_RANGE = 1.0;
fn fxMedium(p: vec3f, ground: f32, dist: f32, detail: bool) -> Medium { return defaultMedium(); }
fn fxExtinction(p: vec3f) -> f32 {
  let q = wp_uvw(wp_loc(p)); if !wp_inside(q) { return 0.0; } return textureSampleLevel(wp_d, sLin, q, 1.0).x;
}
fn fxSunVisibility(p: vec3f) -> f32 {
  let d = p - wp_O; let uv = (vec2f(dot(d, wp_SX), dot(d, wp_SY)) - wp_SB.xy) / wp_SB.zw;
  if any(uv <= vec2f(0)) || any(uv >= vec2f(1)) { return 1.0; }
  let s = textureSampleLevel(wp_sm, sLin, uv, 0.0); if s.x <= 0.001 { return 1.0; }
  return exp(-s.x * smoothstep(-s.z, s.z, s.y - dot(d, SUN)));
}
fn fxParticleT(p: vec3f) -> f32 {
  let d = p - F.eye.xyz; let l = length(d); let r = max(150.0, min(l * 0.5, 1200.0)); var od = 0.0;
  if distance(p.xz, wp_O.xz) > 6000.0 || l < 1.0 { return 1.0; }
  for (var i = 0; i < 8; i++) {
    let k = (f32(i) + 0.5) / 8.0; let span = r / 64.0 * (2.0 * f32(i) + 1.0);
    od += fxExtinction(p - d / l * min(r * k * k, l)) * span;
  }
  return exp(-od * 0.35 * mix(0.5, 1.1, smoothstep(25.0, 110.0, p.y - wp_O.y)));
}`;
  return { build, pub };
}

export const marchWGSL = (F) => /* wgsl */ `
@in tex wp_t; @in tex3 wp_f; @in tex3 wp_n;
const wp_MIN = ${v3(F.min)}; const wp_MAX = ${v3(F.max)};
fn wp_span(ro: vec3f, rd: vec3f) -> vec2f {
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6)); let a = (wp_MIN - ro) * inv;
  let b = (wp_MAX - ro) * inv;
  let lo = min(a, b); let hi = max(a, b);
  return vec2f(max(max(lo.x, lo.y), max(lo.z, 0.0)), min(min(hi.x, hi.y), hi.z));
}
fn wp_tab(i: f32, w: f32) -> vec3f {
  return textureSampleLevel(wp_t, sLin, vec2f((i + 0.5) / 3.0, (sat(w) * ${NROW - 1}.0 + 0.5) / ${NROW}.0), 0.0).rgb;
}

struct wp_Ph { a: vec3f, b: vec3f, w: f32, g: f32 };
fn wp_phase(c: vec3f, v: vec3f) -> wp_Ph {
  let per = 3.5; let p0 = fract(F.eye.w / per + c.z * 0.13); let p1 = fract(p0 + 0.5); let wb = abs(p0 * 2.0 - 1.0);
  return wp_Ph(c - v * (p0 - 0.5) * per, c - v * (p1 - 0.5) * per + vec3f(0.61, 0.23, 0.4), wb, 1.0 + 1.2 * wb * (1.0 - wb));
}

fn wp_lod(x: f32) -> f32 { let f = floor(x); return f + smoothstep(0.35, 0.65, x - f); }
fn wp_dn(P: wp_Ph, o: vec3f, sc: f32, lod: f32) -> vec2f {
  return (mix(textureSampleLevel(fx_lob, sRep, (P.a + o) * sc, lod).xy, textureSampleLevel(fx_lob, sRep, (P.b + o) * sc, lod).xy, P.w) - 0.5) * P.g;
}
fn wp_fn(P: wp_Ph, o: vec3f, sc: f32, lod: f32) -> vec2f {
  return (mix(textureSampleLevel(fx_lob, sRep, (P.a + o).yzx * sc, lod).xy, textureSampleLevel(fx_lob, sRep, (P.b + o).yzx * sc, lod).xy, P.w) - 0.5) * P.g;
}
fn wp_march(ro: vec3f, rd: vec3f, sp: vec2f, jit: f32, pix: f32, first: f32, acc: ptr<function, fx_Acc>) {
  let o = wp_loc(ro); let d = wp_dl(rd); let mu = dot(rd, SUN);
  let dbg = i32(K_wpDbg()); let stp = K_wpStep() * first; let det = K_wpDet(); let det2 = K_wpDet2();
  let crisp = K_wpCrisp();
  let dsc = K_wpDetS(); let nk = K_wpTap(); let mk = K_wpMicro(); let vk = K_wpView(); let ldet = K_wpLDet();
  var t = sp.x; var lastC = vec3f(0); var lastT = -1e9; var lastCore = 0.0;
  let fireC = vec3f(1.0, 0.32, 0.08) * wp_u.a.y; let src = vec3f(0, K_wpFireH(), 0);
  let sunT = normalize(wp_SUNL + vec3f(0, K_wpLift(), 0)); let sunM = wp_m(sunT);

  var started = false; var inside2 = false; var miss = 0; var tmin = -1.0;
  for (var i = 0; i < 260; i++) {
    if t > sp.y || (*acc).T < 0.02 { break; }
    let l = o + d * t; let m = wp_m(l); let g = wp_half(m.y); let w = wp_wz(m.y); let row = wp_row(w);
    let r2 = wp_row2(w); let gx = r2.x;
    let q = vec3f((m.x - row.x) / gx * 0.5 + 0.5, m.z / g * 0.5 + 0.5, w);
    let cell = g * ${g9(2 / F.grid.NC)};
    let out2 = max(max(abs(m.x - row.x) - gx, abs(m.z) - g), max(max(wp_Y0 - m.y, m.y - wp_Y1), -20.0 - l.y));
    if out2 > 0.0 { t += max(out2 * 0.8, cell * 2.0); continue; }
    let R = row.z; let fpx = t * pix;
    var st = max(R * 0.04 * stp * (1.5 - 0.5 * (*acc).T), fpx * 1.0);
    if !started { started = true; t += st * jit; continue; }
    let coarse = textureSampleLevel(wp_d, sLin, q, 1.5);
    if coarse.w < 0.01 { t += max(cell * 3.0, st * 2.0); inside2 = false; continue; }
    let D = textureSampleLevel(wp_f, sLin, q, 0.0);
    let hasC = D.x > -0.32 && D.y > 0.0; let hasL = D.z > -0.32 && D.w > 0.0;
    if !hasC && !hasL { t += st * 1.6; inside2 = false; continue; }
    let age = wp_ageS(r2.y);

    let c = vec3f(m.x / g, w * wp_LU, m.z / g);
    let rg = R / g; let sc = dsc / 0.45;
    let vel = wp_m(vec3f(r2.zw, 0.0)) * (wp_u.a.z * mix(K_wpSurf(), 0.9, age) / g);
    let P = wp_phase(c, vel);
    let dl = wp_lod(clamp(log2(fpx * sc * 128.0 / g) - 0.3, 0.0, 3.0));
    let fine = sat(2.4 - fpx / (R * 0.012));
    let l2 = wp_lod(clamp(log2(fpx * sc * 2.9 * 128.0 / g) - 0.3, 0.0, 3.0));

    let fineT = fine * (1.0 - smoothstep(0.008, 0.012, fpx / R));
    let leeS = smoothstep(-0.2, 1.0, (m.x - row.y) / R);
    let wisp = sat(0.05 + 0.45 * age + 0.4 * leeS);
    ${F.P.full ? 'let amp = det * (1.0 - 0.3 * age) * mix(1.0, K_wpHiDet(), smoothstep(120.0, 400.0, r2.y));' : 'let amp = det * (1.0 - 0.3 * age);'}
    let cw = wp_cw(age) / crisp * (1.0 + 1.2 * leeS * (0.2 + age));
    let ew = smoothstep(-0.32, -0.1, D.x);

    let nb0 = 0.5 * P.g; let el0 = smoothstep(-0.32, -0.1, D.z) * (1.0 - 0.4 * age);
    if !(hasC && D.x + nb0 * (amp + det2 * fine) * ew > 0.0) && !(hasL && D.z + (nb0 * (2.2 + fine) * ldet - 0.05) * el0 > 0.0) { miss += 1; if miss > 6 { inside2 = false; } t += st * 1.3; continue; }
    let n0 = wp_dn(P, vec3f(0), sc, dl);
    let dn0 = mix(n0.x, n0.y, wisp) * amp;
    if !(hasC && D.x + (dn0 + nb0 * det2 * fine) * ew > 0.0) && !(hasL && D.z + ((n0.y * 0.7 + n0.x * 0.4 + nb0 * (1.1 + fine)) * ldet - 0.05) * el0 > 0.0) { miss += 1; if miss > 6 { inside2 = false; } t += st * 1.3; continue; }
    var n1 = vec2f(0); if fine > 0.0 { n1 = wp_fn(P, vec3f(0), sc * 2.9, l2) * fine; }
    let dn = dn0 + mix(n1.x, n1.y, 0.15 + 0.8 * wisp) * det2;
    let core = select(0.0, wp_core(D.x + dn * ew, cw), hasC);

    let lw = wp_lw(age) / crisp;
    var tn = 0.0;
    if hasL {
      let n3 = (mix(textureSampleLevel(wp_n, sRep, P.a * sc * 0.8 + 0.3, dl), textureSampleLevel(wp_n, sRep, P.b * sc * 0.8 + 0.3, dl), P.w).xy - 0.5) * P.g;
      tn = ((n3.y * 1.1 + n0.y * 0.7 + n0.x * 0.4) * ldet + n1.y * ldet * 1.0 - 0.05) * (1.0 - 0.4 * age);
    }
    let loose = select(0.0, wp_loose(D.z + tn * smoothstep(-0.32, -0.1, D.z), lw), hasL);
    let sc0 = core * D.y * mix(vk, ${F.P.full ? 'K_wpHiView()' : '1.0'}, age * 0.7); let sl0 = loose * D.w;
    let sig = sc0 + sl0;
    if sig * R < 0.01 { miss += 1; if miss > 6 { inside2 = false; } t += st * 1.3; continue; }
    miss = 0;
    if !inside2 { inside2 = true; if t > tmin { tmin = t + st; t = max(sp.x, t - st * 0.8); continue; } }
    st *= mix(1.2, 0.65, core);
    let al = 1.0 - exp(-sig * st);
    var c0 = lastC;
    if dbg == 1 { c0 = vec3f(0); } else if dbg == 2 { c0 = vec3f(1); }
    else if !(t - lastT < R * 0.08 && ((core < 0.15 && al < 0.12) || (lastCore > 0.3 && core > 0.3 && al * (*acc).T < 0.12))) {
      let L = textureSampleLevel(wp_l, sLin, q, 0.0); let L2 = textureSampleLevel(wp_l2, sLin, q, 0.0);
      var far = max(L.x - L.y, 0.0); far = far / (1.0 + K_wpFarC() * far * (1.0 - 0.7 * age) * (0.4 + 0.6 * core));

      var near = L.y;

      if nk > 0.0 && al * (*acc).T > 0.02 {
        near = 0.0;
        for (var j = 0; j < 3; j++) {
          let lj = select(select(0.22, 0.1, j == 1), 0.035, j == 0);
          let wj = select(select(0.15, 0.09, j == 1), 0.06, j == 0);
          let Dj = textureSampleLevel(wp_f, sLin, wp_uvw(l + sunT * (lj * R)), 0.0);

          let nb = 0.5 * P.g; let ej = smoothstep(-0.32, -0.1, Dj.x); let fb = select(0.0, nb * det2 * fine, j == 0);
          let cj = Dj.y > 0.0 && Dj.x + 0.02 + nb * amp * ej + fb > 0.0; let lj2 = Dj.w > 0.0 && Dj.z + nb * 1.4 * ldet > 0.0;
          if !cj && !lj2 { continue; }
          let ij = cj && Dj.x + 0.02 - nb * amp * ej - fb < cw;
          var tj = vec2f(0); if ij || (lj2 && Dj.z - nb * 1.4 * ldet < max(lw, 0.25)) { tj = wp_dn(P, sunM * (lj * rg), sc, dl + floor(f32(j) * 0.5 + 0.5)); }
          var vj = Dj.x + mix(tj.x, tj.y, wisp) * amp * ej + 0.02;
          if ij { if j == 0 && fineT > 0.0 { vj += wp_fn(P, sunM * (lj * rg), sc * 2.9, l2).x * det2 * fineT; } }
          near += (sat(vj / cw) * Dj.y * nk * (1.0 + 1.5 * age) + wp_loose(Dj.z + (tj.y * 0.9 + tj.x * 0.5) * ldet, lw) * Dj.w * 1.5) * R * wj;
        }
      }
      var nU = 0.0; var nD = 0.0;
      let ow = normalize(vec2f(m.x - row.y, m.z) + vec2f(1e-3, 0));
      let upM = normalize(wp_m(normalize(vec3f(wp_SUNL.x * 0.7, 0.8, wp_SUNL.z * 0.7))) + vec3f(ow.x, 0, ow.y) * 0.6);
      let upT = wp_unm(upM);
      let fd = l - src; let fl = length(fd); let lit = fl < 320.0;
      let fdir = normalize(-fd / max(fl, 1e-3) * 0.6 - vec3f(0, 1.0, 0)); let fM = wp_m(fdir);
      if mk > 0.0 {
        for (var j = 0; j < 2; j++) {
          let lj = select(0.2, 0.06, j == 0); let wj = select(0.2, 0.1, j == 0);
          let Dj = textureSampleLevel(wp_f, sLin, wp_uvw(l + upT * (lj * R)), 0.0);
          let nb = 0.5 * P.g; let cb = nb * (amp + select(0.0, det2 * fine, j == 0)) * smoothstep(-0.32, -0.1, Dj.x);
          let ij = Dj.y > 0.0 && Dj.x + 0.02 + cb > 0.0 && Dj.x + 0.02 - cb < cw * 2.0;
          let lj2 = Dj.w > 0.0 && Dj.z + nb * ldet > 0.0 && Dj.z - nb * ldet < max(lw, 0.25);
          var tj = vec2f(0); if ij || lj2 { tj = wp_dn(P, upM * (lj * rg), sc, dl + f32(j)); }
          var fu = 0.0; if ij { if j == 0 && fineT > 0.0 { fu = wp_fn(P, upM * (lj * rg), sc * 2.9, l2).x * det2 * fineT; } }
          nU += (sat((Dj.x + (mix(tj.x, tj.y, wisp) * amp + fu) * smoothstep(-0.32, -0.1, Dj.x) + 0.02) / (cw * 2.0)) * min(Dj.y * R, 14.0) + wp_loose(Dj.z + tj.y * ldet, lw) * Dj.w * R) * wj;
          if lit {
            let Dk = textureSampleLevel(wp_f, sLin, wp_uvw(l + fdir * (lj * R)), 0.0);
            let kb = nb * amp * smoothstep(-0.32, -0.1, Dk.x);
            var tk = vec2f(0); if Dk.y > 0.0 && Dk.x + 0.02 + kb > 0.0 && Dk.x + 0.02 - kb < cw * 2.0 { tk = wp_dn(P, fM * (lj * rg), sc, dl + f32(j)); }
            nD += sat((Dk.x + mix(tk.x, tk.y, wisp) * amp * smoothstep(-0.32, -0.1, Dk.x) + 0.02) / (cw * 2.0)) * min(Dk.y * R, 14.0) * wj;
          }
        }
      }
      var I: wp_In;
      I.sig = sig; I.dens = sat(max(core * D.y, coarse.y) * R / 6.0); I.od = near + far; I.odNear = near;
      I.sky = mix(0.3, 1.0, L.z) * exp(-nU * mk) * (0.6 + 0.9 * sat(L2.z * 0.65 + 0.4)) * clamp(1.0 + dn * 1.0, 0.75, 1.25);
      I.low = select(L2.y, sat(exp(-nD * 0.9) * (0.35 + 0.8 * sat(0.4 + L2.w))), lit);
      I.fireOD = min(L.w, 14.0) * 0.5 - log(max(L2.y, 0.02)) * 2.5;
      I.fireD = wp_wld(fd) - wp_O; I.mu = mu; I.form = clamp(L2.x + K_wpWrap() * (1.0 - age), -1.0, 1.0); I.age = age;
      I.R = R;
      I.sunC = wp_tab(0.0, w); I.skyC = wp_tab(1.0, w); I.bounceC = wp_tab(2.0, w); I.fireC = fireC;
      c0 = wp_light(I) * K_wpGain(); lastC = c0; lastT = t; lastCore = core;
      if dbg == 3 { c0 = vec3f(exp(-I.od)) * 0.4; } if dbg == 4 { c0 = vec3f(I.sky) * 0.3; }
      if dbg == 5 { c0 = vec3f(0.5 + 0.5 * L2.x) * 0.3; } if dbg == 6 { c0 = vec3f(core, loose, 0.0) * 0.3; }
    }
    (*acc).L += (*acc).T * al * c0; (*acc).w += (*acc).T * al * t; (*acc).T *= 1.0 - al;
    t += st;
  }
}
fn wp_shaftsAt(ro: vec3f, rd: vec3f, far: f32, jit: f32, T0: f32, acc: fx_Acc) -> vec4f {
  if K_wpDbg() > 0.5 { return vec4f(0); }
  let s = wp_shafts(ro, rd, 0.0, far, jit); if s.r + s.g + s.b <= 0.0 { return vec4f(0); }
  let cov = 1.0 - acc.T; let zc = select(far, acc.w / max(cov, 1e-4), cov > 1e-3);
  return vec4f(s.rgb * mix(T0 * mix(1.0, acc.T, 0.6), acc.T, smoothstep(zc - 60.0, zc + 60.0, s.a)), s.a);
}
`;
