export const FAR = {
  rock: [0.2, 0.19, 0.175],
  shore: [0.14, 0.12, 0.098],
  bare: [0.2, 0.19, 0.172],
  wet: [0.05, 0.044, 0.036],
  tread: [0.17, 0.145, 0.105],
  fill: [0.13, 0.11, 0.075],
  fillG: [0.085, 0.095, 0.05],
  sod: [0.1, 0.135, 0.05],
  sodD: [0.2, 0.175, 0.1],
  sodK: 0.75,
  under: [0.095, 0.078, 0.04],
  underK: 1.0,
  fillK: 0.2,
  spread: 0.5,
  nearCon: 1.5,
  con: 1.0,
  relief: 1.0,
  landK: 1.0,
  eMean: 0.9,
  ground: [1, 1, 1],
  par: 0.4,
  lich0: 0.1,
  lich1: 0.95,
};

const v3 = (a) => `vec3f(${a.map((v) => (+v).toFixed(4)).join(',')})`;
const f1 = (v) => (+v).toFixed(5);

export function wrapFar(code, opt = {}, grain = -0.62, ice = [0.45, 0.893], ext = null, scan = null, near = null) {
  const F = { ...FAR, ...opt };
  let src = code.replace(/fn\s+shadeTerrain\s*\(/, 'fn shadeNear(');
  if (src === code) return code;
  let disp = 'h += mesoDisp(p, 1.0 - smoothstep(0.03, 0.12, q));';
  let add = '';
  if (ext && ext.disp) add += ' + extDisp(p, h, q)';
  if (near && near.disp) add += ' + nearDisp(p, h, q)';
  if (add) src = src.replace(disp, disp.replace(';', add + ';'));
  const S = scan.slab,
    Ld = scan.land;
  const nearW = near && /fn\s+nearWeight\s*\(/.test(near.code);
  return (
    src +
    /* wgsl */ `
@group(1) @binding(12) var tM2: texture_2d_array<f32>;
@group(1) @binding(13) var tSA: texture_2d_array<f32>;
@group(1) @binding(14) var<storage, read> frac: array<vec4f>;
@group(1) @binding(15) var tSD: texture_2d_array<f32>;
fn airRock(c: vec3f, w: vec3f, r: f32) -> vec3f {
  let e = frame.mainCamPos - w; let d = max(length(e), 1e-3);
  let k = smoothstep(0.4, 0.9, e.y / d) * smoothstep(25.0, 60.0, d) * saturate(r) * smoothstep(-0.2, 0.3, w.y);
  let g = param_airRock();
  let t = mix(vec3f(1.0), vec3f(0.95, 1.02, 0.9), saturate((1.0 - g) * 3.0));
  return c * mix(vec3f(1.0), t * g, k);
}
const FR_ROCK = ${v3(F.rock)};
const FR_SHORE = ${v3(F.shore)};
const FR_BARE = ${v3(F.bare)};
const FR_WET = ${v3(F.wet)};
const FR_TREAD = ${v3(F.tread)};
const FR_FILL = ${v3(F.fill)};
const FR_FILLG = ${v3(F.fillG)};
const FR_SOD = ${v3(F.sod)};
const FR_SODD = ${v3(F.sodD)};
const FR_UNDER = ${v3(F.under)};
const FR_GND = ${v3(F.ground)};
const FR_GR = vec2f(${f1(Math.cos(grain))}, ${f1(Math.sin(grain))});
const FR_ICE = vec2f(${f1(ice[0])}, ${f1(ice[1])});
const SA_K = ${f1(1 / S.size)};
const SA_R = ${f1(S.range)};
const SA_AO = ${f1(S.ao)};
const SL_K = ${f1(1 / Ld.size)};
const SL_AO = ${f1(Ld.ao)};
const SL_M = ${v3(Ld.mean)};
const SN = ${f1(scan.n)};
const SA_M = array<vec3f, 3>(${S.mean.map(v3).join(',')});

struct FC { g: vec4f, m0: vec4f, m1: vec4f, m2: vec4f };
fn fcAt(p: vec2f, l: i32, fp: f32) -> FC {
  let uv = gUV(p, l); let lod = max(log2(fp / T.grid[l].w), 0.0);
  return FC(textureSampleLevel(tG, sCl, uv, l, lod), textureSampleLevel(tM0, sCl, uv, l, lod), textureSampleLevel(tM1, sCl, uv, l, lod), textureSampleLevel(tM2, sCl, uv, l, lod));
}
fn fLum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
fn fRot(p: vec2f) -> vec2f { return vec2f(dot(p, FR_GR), dot(p, vec2f(-FR_GR.y, FR_GR.x))); }

struct FT { r: vec3f, h: f32, g: vec2f, ao: f32, sh: f32 };
fn fTap(m: i32, q: vec2f, dx: vec2f, dy: vec2f, fp: f32) -> FT {
  let s = MAT[m].x;
  let a = textureSampleGrad(tA, sRep, q * s, m, dx * s, dy * s);
  let d = textureSampleLevel(tD, sRep, q * s, m, max(log2(fp * s * 1024.0) + 0.6, 0.0));
  return FT(a.rgb * a.rgb * GAIN[m] / max(MEAN[m], vec3f(1e-3)), a.a, decG(d.xy), d.z / max(MAT[m].w, 0.1), d.w);
}

fn fracAt(p: vec2f) -> vec4f {
  let H = frac[0]; let n = i32(H.w);
  let c = vec2i(floor((p - H.xy) * H.z));
  var best = vec4f(9.0, 0.0, 0.0, 9.0);
  if (c.x < 0 || c.y < 0 || c.x >= n || c.y >= n) { return best; }
  let B = frac[1 + c.y * n + c.x]; let o = i32(B.x); let cnt = min(i32(B.y), 24);
  for (var i = 0; i < cnt; i++) {
    let S = frac[o + i * 2]; let Wd = frac[o + i * 2 + 1];
    let e = S.zw - S.xy; let r = p - S.xy;
    let t = saturate(dot(r, e) / max(dot(e, e), 1e-6));
    let d = length(r - e * t); let w = mix(Wd.x, Wd.y, t);
    let od = d - w + (1.0 - saturate(w * 200.0)) * 0.3;
    if (od < best.x) { best = vec4f(od, w, Wd.z, select(-d, d, e.x * r.y - e.y * r.x > 0.0)); }
  }
  return best;
}

fn fUnrot(g: vec2f) -> vec2f { return FR_GR * g.x + vec2f(-FR_GR.y, FR_GR.x) * g.y; }

struct SC { c: vec3f, g: vec2f, ao: f32, e: f32, veg: f32, h: f32 };
fn scMix(a: SC, b: SC, t: f32) -> SC {
  return SC(mix(a.c, b.c, t), mix(a.g, b.g, t), mix(a.ao, b.ao, t), mix(a.e, b.e, t), mix(a.veg, b.veg, t), mix(a.h, b.h, t));
}

fn scSlab(uv: vec2f, dx: vec2f, dy: vec2f, lv: f32, lod: f32) -> SC {
  let l = clamp(lv, 0.0, 1.999); let i = i32(floor(l)); let t = l - f32(i);
  let d = textureSampleGrad(tSD, sRep, uv, 0, dx, dy);
  var c: vec3f; var veg = 0.0;
  let soft = 0.03 + 0.5 * smoothstep(0.5, 4.0, lod);
  if (t < 0.04) {
    let a = textureSampleGrad(tSA, sRep, uv, i, dx, dy); c = a.rgb * a.rgb / SA_M[i]; if (i == 1) { veg = a.a * 0.7; }
  }
  else if (t > 0.96) {
    let b = textureSampleGrad(tSA, sRep, uv, i + 1, dx, dy); c = b.rgb * b.rgb / SA_M[i + 1];
    if (i == 0) { veg = b.a * 0.7; } else { veg = 0.0; }
  }
  else {
    let a = textureSampleGrad(tSA, sRep, uv, i, dx, dy); let b = textureSampleGrad(tSA, sRep, uv, i + 1, dx, dy);
    var rk = b.a;
    if (i == 0) {
      rk = textureSampleGrad(tSA, sRep, uv, 2, dx, dy).a; veg = b.a * 0.7 * t;
    } else { veg = a.a * 0.8; }
    let w = mix(t, 1.0 - smoothstep(t - soft, t + soft, rk), 1.0 - smoothstep(1.5, 4.0, lod));
    c = mix(a.rgb * a.rgb / SA_M[i], b.rgb * b.rgb / SA_M[i + 1], w);
  }
  return SC(c, decG(d.xy), d.z / SA_AO, d.w * 2.0, veg, 0.0);
}

fn scCell(r: vec2f, wob: vec2f) -> vec3f {
  let q = (r + wob) / vec2f(13.0, 9.0);
  let row = floor(q.y); let x = q.x + row * 0.37;
  let id = vec2f(floor(x), row);
  let f = vec2f(fract(x), fract(q.y));
  let e = min(min(f.x, 1.0 - f.x) * 13.0, min(f.y, 1.0 - f.y) * 9.0);
  return vec3f(hsh2(id, 17.0), e);
}

fn scPar(uv: vec2f, v: vec2f, depth: f32, lod: f32) -> vec2f {
  let st = v * depth * SA_K; let o0 = uv + st * 0.5;
  var t0 = 0.0; var d0 = 1.0 - textureSampleLevel(tSA, sRep, o0, 0, lod).a; var hit = 1.0;
  for (var i = 1; i <= 10; i++) {
    let t1 = f32(i) / 10.0; let d1 = (1.0 - t1) - textureSampleLevel(tSA, sRep, o0 - st * t1, 0, lod).a;
    if (d1 < 0.0) { hit = mix(t0, t1, saturate(d0 / max(d0 - d1, 1e-4))); break; }
    t0 = t1; d0 = d1;
  }
  return st * (0.5 - hit);
}

fn scSoil(m: vec4f, c: f32, far: f32) -> f32 {
  let near = smoothstep(1.0 - c - 0.03, 1.0 - c + 0.03, m.x);
  var f = m.y * saturate(c / 0.1);
  if (c > 0.1) { f = mix(m.y, m.z, saturate((c - 0.1) / 0.2)); }
  if (c > 0.3) { f = mix(m.z, m.w, saturate((c - 0.3) / 0.25)); }
  if (c > 0.55) { f = mix(m.w, 1.0, saturate((c - 0.55) / 0.45)); }
  return mix(near, f, far) * saturate(c * 30.0);
}

struct RockIn {
  w: vec3f, n0: vec3f, dpx: vec3f, dpy: vec3f,
  fp: f32,
  lich: f32, tone: f32,
  shore: f32, path: f32, moss: f32, rust: f32,
  joint: f32, cvx: f32, stain: f32,
  edge: f32,
  gao: f32, gsh: f32,
  cheap: bool,
};
struct RockOut { alb: vec3f, n: vec3f, rough: f32, ao: f32, sh: f32, w: f32 };
${ext ? ext.code : ''}

${near ? near.code : ''}

fn shadeFar(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS {
  let p = w.xz; let V = normalize(hostCam() - w);
  var dx = dpx.xz; var dy = dpy.xz;
  let lx = length(dx); let ly = length(dy);
  let lim = max(min(lx, ly) * 4.0, 1e-5);
  dx *= min(1.0, lim / max(lx, 1e-6)); dy *= min(1.0, lim / max(ly, 1e-6));
  let fp = max(min(lx, ly), max(lx, ly) * 0.25);

  var l = 0;
  for (var i = NG - 1; i > 0; i--) { if (gIn(gUV(p, i)) > 0.0) { l = i; break; } }
  var C = fcAt(p, l, fp);
  if (l > 0) {
    let e = smoothstep(0.0, 0.06, gIn(gUV(p, l)));
    if (e < 1.0) {
      let D = fcAt(p, l - 1, fp); C = FC(mix(D.g, C.g, e), mix(D.m0, C.m0, e), mix(D.m1, C.m1, e), mix(D.m2, C.m2, e));
    }
  }
  let nxz = C.g.xy * 2.0 - 1.0; let n0 = vec3f(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.02)), nxz.y);

  let steep = 1.0 - smoothstep(0.72, 0.9, n0.y);
  var q = p; var qx = dx; var qy = dy; var tu = vec3f(1, 0, 0); var tv = vec3f(0, 0, 1);
  let jit = textureSampleLevel(tS0, sRep, p * 0.37, 3.0).b - 0.5;
  let side = steep + jit * 0.5 > 0.5;
  if (side) {
    let ai = round(atan2(n0.z, n0.x) / 0.7853982 + jit * 0.6); let ang = (ai - 8.0 * floor(ai / 8.0)) * 0.7853982;
    let hz = vec2f(cos(ang), sin(ang)); let tg = vec2f(-hz.y, hz.x);
    let lean = 0.5;
    tu = vec3f(tg.x, 0.0, tg.y); tv = normalize(vec3f(-hz.x * lean, 1.0, -hz.y * lean));
    q = vec2f(dot(w, tu), dot(w, tv)) + ang * 3.7;
    qx = vec2f(dot(dpx, tu), dot(dpx, tv)); qy = vec2f(dot(dpy, tu), dot(dpy, tv));
  }
  let fq = max(min(length(qx), length(qy)), max(length(qx), length(qy)) * 0.25);

  let joint = C.m2.r; let lich = C.m2.g; let cvx = C.m2.b - 0.5; let stain = C.m2.a;
  let tone = C.m0.g; let shore = C.m1.a; let path = C.m1.b; let dry = C.m1.r; let soil = C.m1.g;

  let mlod = log2(max(fq * MESO * 2048.0, 1.0));
  let rq = fRot(q); let rx = fRot(qx); let ry = fRot(qy);
  var s0 = vec4f(0.5, 0.5, 0.5, 0.0);
  if (mlod < 8.0) { s0 = textureSampleGrad(tS0, sRep, rq * MESO, rx * MESO, ry * MESO); }
  let k2 = vec2f(MESO * 0.2, MESO * 0.3);
  let s2 = textureSampleLevel(tS0, sRep, rq * k2 + 0.37, max(log2(max(fq * MESO * 512.0, 1.0)), 0.0));
  let k3 = vec2f(MESO * 1.3, MESO * 1.6);
  var s3 = vec4f(0.5, 0.5, 0.5, 0.0);
  if (mlod < 6.0) { s3 = textureSampleGrad(tS0, sRep, rq * k3 + 0.61, rx * k3, ry * k3); }

  let rp = fRot(p);
  let luv = rp * SL_K; let ldx = fRot(dx) * SL_K; let ldy = fRot(dy) * SL_K;
  let llod = log2(max(fp * SL_K * SN, 1e-3));
  let LS = textureSampleGrad(tSA, sRep, luv, 4, ldx, ldy);
  let lfar = smoothstep(1.0, 3.0, llod);

  let field = (C.m0.r - 0.5) * 0.8;
  let far = smoothstep(0.03, 0.25, fp);
  let fray = ((0.5 - LS.x) * 0.22 * (1.0 - lfar * 0.7) + (s3.b - 0.5) * 0.04 + (s0.b - 0.5) * 0.04);
  let fe = field + fray * (1.0 - smoothstep(0.25, 0.38, abs(field)));
  let ew = 0.01 + min(fp, 0.3) * 0.15;
  var rockC = smoothstep(-ew, ew, fe);
  rockC = max(rockC, (1.0 - smoothstep(0.6, 0.75, n0.y)) * smoothstep(-0.15, 0.0, field));

  let washed = 1.0 - smoothstep(0.05, 0.3, stain);
  let wet = max(1.0 - smoothstep(0.06, 0.3, w.y + (s0.b - 0.5) * 0.2 + (LS.x - 0.5) * 0.2), washed * 0.75);

  var det = 1.0 - smoothstep(0.03, 0.08, fq);
  if (cheap) { det = 0.0; }
  var rc = vec3f(0); var gc = vec3f(0);
  var g = vec2f(0); var mao = 1.0; var msh = 1.0;
  let off = hsh2(floor(q / 3.1 + (s2.b - 0.5) * 0.8), 5.0) * 2.0;
  let strong = smoothstep(0.3, 0.9, lich);
  let tread = saturate((path - 0.3) / 0.7); let verge = saturate(path / 0.3);
  var rough = 0.9;

  var LA = vec3f(1); var LD = vec4f(0.5, 0.5, SL_AO, ${f1(F.eMean * 0.5)});
  let lk = ${f1(F.landK)} * (1.0 - steep * 0.8) * mix(0.45, 1.25, joint);
  { let a = textureSampleGrad(tSA, sRep, luv, 3, ldx, ldy); LA = a.rgb * a.rgb / SL_M;
    LD = textureSampleGrad(tSD, sRep, luv, 1, ldx, ldy);
  }
  let le = mix(1.0, LD.w * 2.0 / ${f1(F.eMean)}, lk);
  let lao = mix(1.0, LD.z / SL_AO, lk);

  let dw = smoothstep(0.25, 0.75, dry + (s2.b - 0.5) * 0.35 + (s0.b - 0.5) * 0.25);
  let turf = mix(MEAN[M_TURF], MEAN[M_DRYTURF], dw);

  if (rockC > 0.0) {
    let t = tone - 0.5;
    var k = exp2(t * ${f1(F.spread)} * 2.0) * (1.0 + cvx * 0.3);
    let ck = kContrast() * 1.25 * ${f1(F.con)};
    let warm = (stain - 0.5) * 2.0;
    var base = FR_ROCK * vec3f(1.0 + warm * 0.06, 1.0, 1.0 - warm * 0.08);
    let shw = smoothstep(0.15, 0.9, shore + (s2.b - 0.5) * 0.5 + (s0.b - 0.5) * 0.3);
    base = mix(base, FR_SHORE, shw);
    let pw = smoothstep(0.0, 0.5, tread + (s0.b - 0.5) * 0.2 * verge) * 0.8;
    base = mix(base, FR_BARE, pw);

    var fr4 = vec4f(9.0, 0.0, 0.0, 9.0);
    let fnear = 1.0 - smoothstep(0.04, 0.12, fp);
    if (fnear > 0.0 && !cheap) {
      fr4 = fracAt(p + vec2f(s3.b - 0.5, s3.r - 0.5) * 0.06 + vec2f(s0.b - 0.5, s0.g - 0.5) * 0.1);
    }
    let halo = (1.0 - smoothstep(0.0, 0.8, fr4.x)) * fnear;

    let grow = saturate((lich - ${f1(F.lich0)}) / ${f1(F.lich1 - F.lich0)} + (LS.x - 0.5) * 0.25 + (s2.b - 0.5) * 0.3 + halo * 0.15 - shw * 0.4 - pw * 0.8);
    let lv = grow * 2.0;

    let slod = log2(max(fq * SA_K * SN, 1e-3));
    var sw = 1.0 - smoothstep(3.5, 5.5, slod);
    if (cheap) { sw = 0.0; }
    var R = SC(vec3f(1), vec2f(0), 1.0, 1.0, 0.0, 0.0);
    if (sw > 0.0) {
      let cell = scCell(rq, vec2f(s2.r - 0.5, s2.g - 0.5) * 4.0);
      var uv = rq * SA_K + cell.xy;
      let pk = (1.0 - smoothstep(0.5, 2.0, slod)) * ${f1(F.par)} * smoothstep(0.0, 0.5, cell.z);
      if (pk > 0.01 && !side) {
        let vr = fRot(V.xz) / max(V.y, 0.35);
        uv += scPar(uv, vr, SA_R * pk, max(slod, 0.0) + 0.5);
      }
      R = scSlab(uv, rx * SA_K, ry * SA_K, lv, slod);
      R.e = max(R.e / ${f1(F.eMean)}, 0.12);
      R = scMix(SC(vec3f(1), vec2f(0), 1.0, 1.0, 0.0, 0.0), R, sw);
    }
    let lcon = mix(0.6, 1.0, 1.0 - sw) * min(lk, 1.1) * mix(0.8, 1.1, grow);
    var c = max(mix(vec3f(1), R.c, ck * mix(mix(1.0, ${f1(F.nearCon)}, grow), 0.7, smoothstep(1.0, 3.5, slod))), vec3f(0.15)) * max(mix(vec3f(1), LA, lcon * ck), vec3f(0.3));
    var col = base * max(k, 0.25) * c;

    let aa = max(fp * 0.75, 0.002);
    let brk = smoothstep(0.35, 0.6, s0.b + (s3.r - 0.5) * 0.6);
    let line = (1.0 - smoothstep(-aa, aa, fr4.x)) * saturate(fr4.y * 2.0 / aa + 0.25) * mix(0.25, 1.0, brk);
    let crackA = line * fnear;
    col *= 1.0 - crackA * 0.45;

    let fillc = ${f1(F.fillK)} * smoothstep(0.4, 2.2, w.y + (s2.g - 0.5)) * (1.0 - shw * 0.6) * (1.0 - pw) * (1.0 - washed) * mix(0.7, 1.6, saturate(1.0 - fe * 4.0)) * (0.5 + 1.0 * joint);
    let fill = scSoil(LS, fillc, lfar) * (1.0 - steep * 0.7);
    let fl = clamp(fLum(c), 0.6, 1.5);
    let fillCol = mix(FR_FILL, FR_FILLG, saturate((LS.x - 0.9) * 4.0 + (s2.r - 0.5) * 1.5 - (dry - 0.6))) * mix(1.0, fl, 0.7);
    col = mix(col, fillCol, fill * 0.92);

    let hol = (LS.x - 0.5) * 0.8 + (1.0 - R.ao) * 1.5;
    let moss = smoothstep(0.45, 0.7, C.m0.b + hol * saturate(C.m0.b * 4.0));
    let rust = smoothstep(0.45, 0.7, C.m0.a + hol * saturate(C.m0.a * 4.0));
    col = mix(col, MEAN[M_MOSS] * clamp(c, vec3f(0.5), vec3f(1.6)), moss * 0.7);
    col = mix(col, mix(MEAN[M_STONECROP], MEAN[M_DRYTURF] * 0.7, 0.35) * clamp(c, vec3f(0.5), vec3f(1.6)), rust * 0.6);
    col = mix(col, col * vec3f(0.92, 0.86, 0.74), (1.0 - smoothstep(0.0, 0.08, fe)) * 0.7);
    col = mix(col, FR_WET * clamp(c, vec3f(0.5), vec3f(1.8)), smoothstep(0.15, 0.7, wet));
    rc = col;

    let rk = ${f1(F.relief)} * kBump();
    let lr = mix(0.7, 1.0, 1.0 - sw);
    var e = mix(1.0, R.e * mix(1.0, le, lr * (1.0 - fill * 0.5)), rk);
    mao = mix(1.0, R.ao * mix(1.0, lao, lr), min(rk, 1.0)) * (1.0 - crackA * 0.5);
    e *= 1.0 - crackA * 0.5;
    if (side) { g = fUnrot(R.g) * 0.8; msh = mix(1.0, min(e, 1.0), 0.4); } else { msh = e; }
    rough = mix(0.78, 0.92, grow) - shw * 0.05;
    rough = mix(rough, 0.95, fill);
  }
  if (rockC < 1.0) {
    let thinT = smoothstep(-0.3, -0.02, fe) * (1.0 - verge);
    let sod = saturate(soil / 0.2) * ${f1(F.sodK)};
    let sd2 = saturate(dw + (s2.r - 0.5) * 0.5 + (0.6 - LS.x) * 0.8);
    let sodC = mix(FR_SOD, FR_SODD, sd2) * (0.88 + 0.24 * s3.g);
    var col = mix(mix(turf, sodC, sod), mix(FR_FILLG, FR_FILL, 0.4 + 0.6 * dw) * 1.2, thinT * 0.75) * (0.86 + 0.28 * s2.b) * (0.9 + 0.2 * s0.g);
    let sw2 = smoothstep(0.4, 0.85, soil + (s0.b - 0.5) * 0.4) * 0.85;
    col = mix(col, mix(MEAN[M_LITTER] * 1.4, MEAN[M_DRYTURF] * 0.6, 0.4), sw2);
    col = mix(col, MEAN[M_MOSS], smoothstep(0.4, 0.65, C.m0.b) * 0.7);
    col = mix(col, mix(MEAN[M_STONECROP], MEAN[M_DRYTURF] * 0.7, 0.35), smoothstep(0.4, 0.65, C.m0.a) * 0.6);
    let tl = clamp(fLum(LA), 0.5, 1.6);
    col *= mix(1.0, tl, 0.35 * min(lk, 1.0) + 0.1 * sod);
    let under = smoothstep(0.2, 0.27, soil) * (1.0 - smoothstep(0.3, 0.45, soil)) * ${f1(F.underK)};
    col = mix(col, FR_UNDER * (0.8 + 0.4 * s2.b) * (0.85 + 0.3 * s0.g) * mix(1.0, tl, 0.5), under);
    col = mix(col, col * vec3f(1.12, 1.08, 1.03) + vec3f(0.004, 0.003, 0.002), verge * 0.8);
    let pw = saturate(tread * 1.25 + ((s0.b - 0.5) * 0.8 + (LS.x - 0.5) * 0.5) * saturate(tread * 4.0) * (1.0 - far * 0.7));
    col = mix(col, FR_TREAD * (0.8 + 0.4 * s0.g) * mix(1.0, tl, 0.4), pw * 0.9);
    var ge = mix(1.0, le, 0.15 + 0.2 * thinT + 0.1 * sod); var gao = mix(1.0, lao, 0.3);
    var gg = vec2f(0);
    if (det > 0.0) {
      let m = select(select(select(M_TURF, M_DRYTURF, dw > 0.5), M_LITTER, sw2 > 0.5), M_GRIT, pw > 0.5);
      let T0 = fTap(m, q + off, qx, qy, fq);
      col *= max(mix(vec3f(1), T0.r, 0.8 * det), vec3f(0.2));
      gg = T0.g * det; gao *= mix(1.0, T0.ao, det * 0.7); ge *= mix(1.0, T0.sh, det * 0.7);
    }
    g = mix(gg, g, rockC); mao = mix(gao, mao, rockC); msh = mix(ge, msh, rockC);
    gc = col * FR_GND;
  }
  ${
    ext
      ? `var X = RockOut(vec3f(0), n0, 0.9, 1.0, 1.0, 0.0);
  if (rockC > 0.0) { X = extRock(RockIn(w, n0, dpx, dpy, fp, lich, tone, shore, path, C.m0.b, C.m0.a, joint, cvx, stain, fe, C.g.z, C.g.w, cheap)); rc = mix(rc, X.alb, X.w); }`
      : ''
  }
  var alb = mix(gc, rc, rockC);
  alb *= mix(kGround(), kGain(), rockC) * kTint(); alb = airRock(alb, w, rockC);
  let cn = kCanopy(p); alb = mix(alb, cn.rgb, cn.a * (1.0 - rockC * 0.7));

  var n = normalize(n0 - (tu * g.x + tv * g.y) * kBump());
  let nv = dot(n, V); if (nv < 0.08) { n = normalize(n + V * (0.08 - nv)); }

  let wt = wet * rockC;
  rough = mix(0.95, rough, rockC);
  rough = mix(rough, 0.4 + 0.3 * s0.b, wt * (1.0 - smoothstep(0.0, 0.3, w.y)));
  let cav = kCavity();
  let gao = mix(mix(MAT[M_TURF].w, MAT[M_LICHEN].w, rockC), 1.0, 0.2);
  let ao = saturate(1.0 - (1.0 - C.g.z * saturate(gao * mao)) * cav);
  let E = clamp(1.0 - (1.0 - msh * 0.93) * cav, 0.0, 1.8);
  alb *= 1.0 + max(E - 1.0, 0.0) * 0.85 * C.g.w;
  let sh = mix(1.0, C.g.w, 0.9) * min(E, 1.0);
  if (T.lod.z > 0.5) { alb = select(vec3f(C.m2.r, C.m2.g, C.m2.b), vec3f(tone, rockC, steep), T.lod.z < 1.5); }
  ${
    ext
      ? `{ let xw = X.w * rockC;
    let xn = normalize(n0 + (X.n - n0) * kBump());
    return TS(alb, normalize(mix(n, xn, xw)), n0, mix(rough, X.rough, xw), mix(ao, saturate(1.0 - (1.0 - C.g.z * X.ao) * cav), xw), mix(sh, min(mix(1.0, C.g.w, 0.9), saturate(1.0 - (1.0 - X.sh) * cav)), xw), rockC); }`
      : 'return TS(alb, n, n0, rough, ao, sh, rockC);'
  }
}

${
  nearW
    ? `fn shadeTerrain(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS {
  let fp = max(min(length(dpx), length(dpy)), max(length(dpx), length(dpy)) * 0.25);
  let l = gLevel(w.xz);
  let lich = textureSampleLevel(tM2, sCl, gUV(w.xz, l), l, 0.0).g;
  let k = saturate(nearWeight(w, fp, lich));
  var a: TS; var b: TS;
  if (k < 1.0) { a = shadeFar(w, dpx, dpy, cheap); ${/fn nearDetail\(/.test(near.code) ? 'a = nearDetail(a, w, dpx, dpy, fp, lich, cheap);' : ''} }
  if (k <= 0.0) { return a; }
  b = shadeNear(w, dpx, dpy, cheap);
  if (k >= 1.0) { return b; }
  return TS(mix(a.alb, b.alb, k), normalize(mix(a.n, b.n, k)), mix(a.n0, b.n0, k), mix(a.rough, b.rough, k), mix(a.ao, b.ao, k), mix(a.sh, b.sh, k), mix(a.rock, b.rock, k));
}`
    : 'fn shadeTerrain(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS { return shadeFar(w, dpx, dpy, cheap); }'
}
`
  );
}
