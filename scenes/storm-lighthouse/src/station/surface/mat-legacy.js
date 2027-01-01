export const LEGACY = /* wgsl */ `
struct TS { c: vec3f, r: f32, h: f32, m: f32, dn: vec3f };
var<private> gP: vec3f; var<private> gN: vec3f; var<private> gDx: vec3f; var<private> gDy: vec3f;

fn tap(l: i32, uv: vec2f, dx: vec2f, dy: vec2f, raw: bool) -> TS {
  let a = textureSampleGrad(texA, sampRepeat, uv, l, dx, dy); let b = textureSampleGrad(texB, sampRepeat, uv, l, dx, dy);
  var t: TS; t.c = select(a.rgb * a.rgb, a.rgb, raw); t.r = a.a; t.h = b.b; t.m = b.a; t.dn = vec3f(-(b.rg * 2.0 - 1.0), 0.0); return t;
}
var<private> gFrameT: vec3f; var<private> gFrameB: vec3f;

//
fn setFrame() {
  let an = abs(gN);
  if (an.y > 0.75) { gFrameT = vec3f(1, 0, 0); gFrameB = vec3f(0, 0, 1); }
  else { gFrameT = normalize(vec3f(gN.z, 0.0, -gN.x)); gFrameB = vec3f(0, 1, 0); }
}
fn planeUV(p: vec3f) -> vec2f { return vec2f(dot(p, gFrameT), dot(p, gFrameB)); }

fn plane(l: i32, tile: vec2f, off: vec2f, raw: bool) -> TS {
  var t = tap(l, planeUV(gP) / tile + off, vec2f(dot(gDx, gFrameT), dot(gDx, gFrameB)) / tile, vec2f(dot(gDy, gFrameT), dot(gDy, gFrameB)) / tile, raw);
  t.dn = gFrameT * t.dn.x + gFrameB * t.dn.y; return t;
}

//
fn tri(l: i32, tile: f32, off: vec3f, R: mat3x3f, raw: bool) -> TS {
  let Rt = transpose(R);
  let p = (Rt * gP) / tile + off; let dx = (Rt * gDx) / tile; let dy = (Rt * gDy) / tile; let n = Rt * gN;
  var w = pow(abs(n), vec3f(8.0)); w = w / (w.x + w.y + w.z); w = max(w - select(0.04, 0.15, FAST()), vec3f(0.0)); w /= (w.x + w.y + w.z);
  var o: TS; o.c = vec3f(0); o.r = 0; o.h = 0; o.m = 0; o.dn = vec3f(0);
  if (w.x > 0.0) { let t = tap(l, p.zy, dx.zy, dy.zy, raw); o.c += t.c * w.x; o.r += t.r * w.x; o.h += t.h * w.x; o.m += t.m * w.x; o.dn += vec3f(0, t.dn.y, t.dn.x) * w.x; }
  if (w.y > 0.0) { let t = tap(l, p.xz, dx.xz, dy.xz, raw); o.c += t.c * w.y; o.r += t.r * w.y; o.h += t.h * w.y; o.m += t.m * w.y; o.dn += vec3f(t.dn.x, 0, t.dn.y) * w.y; }
  if (w.z > 0.0) { let t = tap(l, p.xy + 0.31, dx.xy, dy.xy, raw); o.c += t.c * w.z; o.r += t.r * w.z; o.h += t.h * w.z; o.m += t.m * w.z; o.dn += vec3f(t.dn.x, t.dn.y, 0) * w.z; }
  o.dn = R * o.dn; return o;
}
const IDM = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);
//
const GEO_X = vec3f(0.8809, 0.3194, -0.3492); const GEO_N = vec3f(-0.2469, 0.9397, 0.2366); const GEO_Z = vec3f(0.4037, -0.1223, 0.9067);
fn geoFrame() -> mat3x3f { return mat3x3f(GEO_X, GEO_N, GEO_Z); }

//
//
var<private> rU: array<vec3f, 4>; var<private> rV: array<vec3f, 4>; var<private> rW: vec4f; var<private> rO: array<vec2f, 4>;
fn rockFrame() {
  let n = transpose(geoFrame()) * gN; let G = geoFrame();
  let Q = 0.7853982;
  let az = (atan2(n.z, n.x) + 6.2831853) / Q; let el = asin(clamp(n.y, -1.0, 1.0)) / Q;
  let a0 = floor(az); let e0 = min(floor(el), 1.0);
  //
  let jit = (textureSampleLevel(texA, sampRepeat, gP.xz / 7.0 + gP.y * 0.07, 15, 1.0).b - 0.5) * 0.5;
  let fa = smoothstep(0.42, 0.58, az - a0 + jit); let fe = smoothstep(0.42, 0.58, el - e0 - jit);
  var w = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let ia = f32(i & 1); let ie = f32(i >> 1);
    let wt = select(1.0 - fa, fa, ia > 0.5) * select(1.0 - fe, fe, ie > 0.5);
    let a = (a0 + ia) % 8.0; let e = e0 + ie;
    if (abs(e) > 1.5) { rU[i] = G[0]; rV[i] = G[2]; rO[i] = vec2f(0.37, 0.61); }
    else {
      let ca = cos(a * Q); let sa = sin(a * Q); let ce = cos(e * Q); let se = sin(e * Q);
      rU[i] = G * vec3f(-sa, 0.0, ca); rV[i] = G * vec3f(-ca * se, ce, -sa * se); rO[i] = fract(vec2f(a * 0.618 + e * 0.29, a * 0.377 + e * 0.71));
    }
    w[i] = select(wt, 0.0, wt < 0.03);
  }
  rW = w / (w.x + w.y + w.z + w.w);
}
fn rockTap(l: i32, tile: f32, off: f32, raw: bool) -> TS {
  var o: TS; o.c = vec3f(0); o.r = 0; o.h = 0; o.m = 0; o.dn = vec3f(0);
  for (var i = 0; i < 4; i++) {
    let w = rW[i];
    if (w > 0.0) {
      let U = rU[i]; let V = rV[i];
      let t = tap(l, vec2f(dot(gP, U), dot(gP, V)) / tile + rO[i] + off, vec2f(dot(gDx, U), dot(gDx, V)) / tile, vec2f(dot(gDy, U), dot(gDy, V)) / tile, raw);
      o.c += t.c * w; o.r += t.r * w; o.h += t.h * w; o.m += t.m * w; o.dn += (U * t.dn.x + V * t.dn.y) * w;
    }
  }
  return o;
}

fn hb(i: f32, s: f32) -> f32 { return hash12(vec2f(i + 0.5, s)); }
//
fn split1(x: f32, s: f32) -> vec3f {
  let i = floor(x); let lo = i + (hb(i, s) - 0.5) * 0.75;
  var k = i; var a = lo; var b = i + 1.0 + (hb(i + 1.0, s) - 0.5) * 0.75;
  if (x < lo) { k = i - 1.0; b = lo; a = k + (hb(k, s) - 0.5) * 0.75; }
  else if (x > b) { k = i + 1.0; a = b; b = i + 2.0 + (hb(i + 2.0, s) - 0.5) * 0.75; }
  return vec3f(k, x - a, b - x);
}
struct Bed { tone: f32, warm: f32, crack: f32, dn: vec3f };
//
//
fn beds(q0: vec3f, ln: vec3f, th: f32, asp: f32, fw: vec3f, s: f32, n: vec3f) -> Bed {
  var o: Bed; o.tone = 0.0; o.warm = 0.0; o.crack = 0.0; o.dn = vec3f(0.0);
  let vis = 1.0 - smoothstep(0.12, 0.4, fw.y / th);
  if (vis <= 0.0) { return o; }
  let q = q0;
  let y = split1(q.y / th, s); let bh = hash33(vec3f(y.x + 0.5, s, 3.1));
  let span = th * asp * (0.7 + 0.8 * bh.y);
  let lean = (bh.z - 0.5) * 1.0 * (y.y * th);
  let x = split1((q.x + lean) / span + bh.x * 7.0, s + y.x * 1.37 + 11.0);
  let z = split1((q.z - lean) / (span * 1.3) + bh.y * 5.0 + x.x * 0.37, s + y.x * 0.71 + 29.0);
  let ch = hash33(vec3f(x.x, y.x, z.x) + s * 3.3 + 0.5);
  let side = 1.0 - smoothstep(0.35, 0.6, abs(ln.y));
  let hw = th * 0.035 * saturate((n.z - 0.3) * 2.5);
  let dy = min(y.y, y.z) * th; let ky = select(y.x, y.x + 1.0, y.z < y.y);
  let wy = max(hw, fw.y * 0.5); let cy = saturate((wy - dy) / fw.y + 0.5) * min(1.0, hw * 2.5 / fw.y + 0.3);
  let gy = smoothstep(0.5, 0.72, hb(ky, s + 5.0) * 0.5 + n.x * 0.8) * side;
  let dx = min(x.y, x.z) * span; let dz = min(z.y, z.z) * span * 1.3;
  let wx = max(hw, fw.x * 0.5); let wz = max(hw, fw.z * 0.5);
  let gj = smoothstep(0.65, 0.9, ch.z * 0.5 + n.y * 0.8);
  let cx = saturate((wx - dx) / fw.x + 0.5) * min(1.0, hw * 2.5 / fw.x + 0.3) * (1.0 - smoothstep(0.4, 0.65, abs(ln.x)));
  let cz = saturate((wz - dz) / fw.z + 0.5) * min(1.0, hw * 2.5 / fw.z + 0.3) * (1.0 - smoothstep(0.4, 0.65, abs(ln.z)));
  o.crack = max(cy * gy, max(cx, cz) * gj) * vis * saturate(hw / (th * 0.008));
  let f = y.y / (y.y + y.z);
  //
  let tv = (bh.x - 0.5) * 0.8 + (ch.x - 0.5) * 0.8 * (0.4 + n.y) + (f - 0.5) * 0.3 * bh.y;
  o.tone = tv * vis * mix(0.3, 1.0, side); o.warm = (bh.z - 0.5) * vis;
  //
  let bev = 1.0 - smoothstep(0.0, 0.1 + 0.2 * n.z, min(f, 1.0 - f));
  let jx = 1.0 - smoothstep(0.0, 0.12, min(x.y, x.z)); let jz = 1.0 - smoothstep(0.0, 0.12, min(z.y, z.z));
  let g = vec3f((ch.y - 0.5) * 0.45 - jx * sign(x.z - x.y) * 0.45 * gj, (bh.y - 0.4) * 0.5 + (ch.z - 0.5) * 0.3 + bev * sign(f - 0.5) * 0.5 * (0.3 + 0.7 * gy), (ch.x - 0.5) * 0.45 - jz * sign(z.z - z.y) * 0.45 * gj);
  o.dn = (g - ln * dot(g, ln)) * vis;
  return o;
}
fn sat3(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(luminance(c)), c, s), vec3f(0.0)); }
fn rotFrame(a: f32) -> mat3x3f { let c = cos(a); let s = sin(a); return mat3x3f(c, 0, -s, 0, 1, 0, s, 0, c); }

//
fn streaks(sc: vec2f, scroll: f32, off: f32) -> vec4f {
  let w = smoothstep(0.35, 0.65, abs(gN.x) / (abs(gN.x) + abs(gN.z) + 1e-4));
  let a = textureSampleGrad(texA, sampRepeat, vec2f(gP.z, gP.y) / sc + vec2f(off, scroll), 13, gDx.zy / sc, gDy.zy / sc);
  let b = textureSampleGrad(texA, sampRepeat, vec2f(gP.x, gP.y) / sc + vec2f(off + 0.5, scroll), 13, gDx.xy / sc, gDy.xy / sc);
  return mix(b, a, w);
}

//
fn runs(sc: vec2f, off: f32) -> vec4f {
  let w = smoothstep(0.35, 0.65, abs(gN.x) / (abs(gN.x) + abs(gN.z) + 1e-4));
  let a = textureSampleGrad(texA, sampRepeat, vec2f(gP.z, gP.y) / sc + off, 17, gDx.zy / sc, gDy.zy / sc);
  let b = textureSampleGrad(texA, sampRepeat, vec2f(gP.x, gP.y) / sc + off + 0.5, 17, gDx.xy / sc, gDy.xy / sc);
  return mix(b, a, w);
}

struct Mat { alb: vec3f, rough: f32, metal: f32, n: vec3f, nc: vec3f, ao: f32, emi: vec3f, film: f32, f0: f32, trans: f32, mirror: f32, filmR: f32, glaze: f32 };

//
fn rings(p: vec2f, t: f32) -> vec3f {
  var o = vec3f(0.0);
  for (var k = 0; k < 2; k++) {
    let q = p * (3.0 + f32(k) * 1.3) + f32(k) * 7.3; let i = floor(q); let f = fract(q) - 0.5;
    let h = hash22(i + f32(k) * 31.0); let ph = t * (1.5 + h.x) + h.y * 10.0; let a = fract(ph);
    let c = (hash22(i + floor(ph) * 0.37) - 0.5) * 0.3; let d = f - c; let r = length(d);
    let x = (r - a * 0.32) * 28.0; let w = exp(-x * x * 0.5) * (1.0 - a);
    o += vec3f(d / max(r, 1e-3) * w * cos(x * 2.0), select(0.0, exp(-r * 12.0) * (1.0 - smoothstep(0.0, 0.12, a)), k == 0));
  }
  return o;
}

var<private> gG: mat2x2f; var<private> gT: vec3f; var<private> gB: vec3f; var<private> gTN: f32; var<private> gInst: bool;

//
fn rillOff(w: f32) -> vec3f { return mix(vec3f(1, 0, 0), vec3f(0, 0, 1), w); }

fn material(m0: i32, P: vec3f, N: vec3f, V: vec3f, uvIn: vec2f, seed: f32, wear: f32, cav: f32, tint: vec3f, vao: f32, fp: f32) -> Mat {
  var M: Mat; M.metal = 0.0; M.ao = 1.0; M.emi = vec3f(0.0); M.film = 0.0; M.f0 = 0.035; M.trans = 0.0; M.mirror = 0.0; M.glaze = 0.0; M.filmR = 0.2; M.n = N; M.nc = N;
  let t = frame.camPos.w; let mat16 = m0 == 16; let m = select(m0, 0, mat16);
  let far = smoothstep(0.02, 0.2, fp);
  let rainAmt = frame.fogColor.w * su.rain;
  let seed2 = fract(seed * 7.13 + 0.37); let seed3 = fract(seed * 23.7 + 0.11);
  let up = saturate(N.y); let wall = 1.0 - smoothstep(0.5, 0.85, abs(N.y));
  let inside = inVol(vuv(P));
  var wx = textureSampleLevel(wxT, sampClamp, vuv(P + N * PCELL * 0.8), 0.0);
  if (!inside) { wx = vec4f(1.0, 1.0, 0.0, 1.0); }

  // ---- emitters, glass, foliage ----
  if (m == 12) {
    //
    let c = LAMP; let near = distance(P, c) < 6.0;
    let dl = distance(P, c);
    let h = select(P.y, P.y - c.y, near);
    let band = abs(fract(h * 3.2) - 0.5) * 2.0;
    let prism = mix(0.6 + 0.8 * smoothstep(0.1, 0.9, band), 1.0, smoothstep(0.04, 0.12, fp)) * (0.7 + 0.6 * pow(saturate(dot(N, V)), 2.0));
    let axial = select(saturate(dot(N, V)), max(dot(V, frame.beamDir0.xyz), dot(V, frame.beamDir1.xyz)), near);
    var core = pow(saturate(dot(N, V)), 3.0);
    if (near) { let ray = -V; let oc = c - P; let miss = length(oc - ray * dot(oc, ray)); core = exp(-miss * miss * 0.3); }
    let flare = pow(saturate(axial), 60.0);
    let e = (1.3 + 4.0 * core) * (1.0 + 3.0 * smoothstep(0.01, 0.08, fp)) * prism * (1.0 + 6.0 * flare) * clamp(tint.g, 0.4, 1.5);
    M.alb = vec3f(0.02); M.rough = 0.15; M.f0 = 0.04;
    M.n = normalize(N + vec3f(0, (fract(h * 3.2) - 0.5) * 0.6 * (1.0 - far), 0)); M.nc = M.n;
    M.emi = mix(vec3f(1.0, 0.66, 0.36), frame.beamColor.rgb, saturate(core)) * e * su.lens;
    return M;
  }
  if ((m == 13 || m == 11) && distance(P, LAMP) < 3.4) {
    //
    let oc = LAMP - P; let ray = -V; let miss = length(oc - ray * dot(oc, ray)); let core = exp(-miss * miss * 0.25);
    let face = 0.6 + 0.6 * pow(saturate(dot(N, V)), 2.0); let farK = smoothstep(0.01, 0.08, fp);
    M.alb = vec3f(0.02); M.rough = 0.15; M.f0 = 0.04; M.film = 0.5; M.filmR = 0.15;
    if (m == 13) { M.emi = vec3f(1.0, 0.66, 0.36) * (0.35 + 0.9 * core) * face * (1.0 + 4.0 * farK) * clamp(tint.r, 0.3, 1.5) * su.lens; }
    else { M.emi = vec3f(1.0, 0.6, 0.3) * (0.04 + 0.12 * core) * (1.0 + 8.0 * farK) * su.lens; }
    return M;
  }
  if (m == 13) {
    let u = planeUV(P);
    let gl = textureSampleLevel(texA, sampRepeat, u * 0.07 + seed, 11, 3.0).r;
    //
    let depthK = 0.45 + 0.55 * saturate(vao) * (1.0 - cav * 0.6);
    let var0 = 0.65 + 0.7 * seed2;
    let slow = 0.96 + 0.04 * sin(t * 2.617991 * 3.0 + seed * 40.0);
    let g = saturate((gl - 0.3) * 2.2);
    M.alb = vec3f(0.015); M.rough = 0.12; M.f0 = 0.04; M.film = 0.6; M.filmR = 0.12;
    M.emi = mix(vec3f(1.0, 0.42, 0.14), vec3f(1.0, 0.62, 0.30), g) * tint * (0.6 + 1.1 * g) * depthK * var0 * slow * su.windows;
    return M;
  }
  if (m == 11) {
    let s = streaks(vec2f(1.5, 3.0), t * (6.0 / 24.0), seed);
    let drop = smoothstep(0.62, 0.8, s.g) * rainAmt * (1.0 - far);
    M.alb = vec3f(0.012, 0.014, 0.015); M.rough = mix(0.07, 0.16, s.b * 0.6 + drop * 0.4); M.f0 = 0.045; M.film = 1.0; M.filmR = M.rough; M.mirror = 0.7;
    M.n = normalize(N + rillOff(step(abs(N.z), abs(N.x))) * (s.r - 0.5) * 0.03); M.nc = N;
    return M;
  }
  if (m == 10 || m == 15) {
    let weed = m == 15;
    let v = textureSampleLevel(texA, sampRepeat, P.xz * 0.05 + seed * 0.1, 11, 4.0).g;
    let dry = saturate((v - 0.35) * 2.0 + (seed2 - 0.5) * 0.6);
    var c = mix(vec3f(0.075, 0.10, 0.04), vec3f(0.17, 0.145, 0.085), dry) * mix(0.75, 1.2, seed3);
    if (weed) { c = mix(vec3f(0.045, 0.04, 0.018), vec3f(0.085, 0.065, 0.025), seed2); }
    M.alb = sat3(c * tint * su.albedo, su.sat) * 0.85;
    M.rough = select(0.5, 0.3, weed); M.f0 = 0.03; M.trans = select(0.8, 0.4, weed); M.film = select(0.25, 0.8, weed); M.filmR = 0.35;
    M.n = normalize(mix(N, vec3f(0, 1, 0), select(0.45, 0.2, weed))); M.nc = N;
    M.ao = vao; return M;
  }

  let mac = tri(11, 47.0, vec3f(0.0), IDM, true);
  let mac2 = tri(14, 11.0, vec3f(0.3), rotFrame(0.9), true);
  let so = vec3f(seed * 17.31, seed * 5.77, seed * 11.13);
  let facing = dot(N, vec3f(-WIND.x, 0.0, -WIND.y));          //
  let windExp = saturate(wx.r * 1.15) * saturate(0.5 + facing * 1.1);
  let lee = saturate((1.0 - wx.r) * 0.8 + saturate(-facing * 1.3) * 0.55);

  let tone = tri(15, 40.0, vec3f(0.17, 0.4, 0.8), IDM, true);
  var T: TS; var bump = 1.0; var porous = 1.0; var stone = 0.0; var tn = tint;
  switch (m) {
  case 0, 16: {
    let G = geoFrame(); let Gt = transpose(G);
    let calm = smoothstep(0.38, 0.62, tone.c.g * 0.6 + tone.r * 0.4 + (tone.c.r - 0.5) * 0.4);
    rockFrame();
    T = rockTap(0, 8.0, 0.0, false);
    let mean = vec3f(0.13, 0.122, 0.115);
    if (fp < 0.03) {
      let T2 = rockTap(0, 2.1, 0.5, false); let k = (1.0 - smoothstep(0.01, 0.03, fp)) * (0.5 + 0.5 * (1.0 - calm));
      T.c *= mix(vec3f(1.0), T2.c / mean, 0.5 * k); T.dn += T2.dn * 0.8 * k;
    }
    T.c = mix(T.c, mean, 0.85) * mix(1.08, 1.0, saturate(su.rockDetail)) * mix(vec3f(0.94, 0.94, 0.94), vec3f(1.06, 1.04, 1.02), seed);
    let bk = su.bedding * select(1.0, 0.4, gInst);
    //
    let rd = su.rockDetail;
    let G0 = rockTap(19, 26.0, 0.13, true); let G1 = rockTap(19, 15.0, 0.57, true);
    let G1b = 0.35 + 0.65 * smoothstep(0.4, 0.8, G0.r);
    let G2 = rockTap(18, 6.1, 0.81, true);
    let amt = 0.7 + 0.5 * (1.0 - calm);
    let tv0 = (G0.c.r - 0.5) * 0.6 + (G1.c.r - 0.5) * 0.35 * G1b + (G2.c.g - 0.5) * 0.15;
    T.c *= 1.0 + tv0 * su.tone * rd;
    let fk = 0.4 + 0.6 * rd;
    T.dn = T.dn * 0.15 + (G0.dn * 0.8 + G1.dn * 0.5 * amt * G1b) * fk + G2.dn * 0.15 * amt;
    T.h = 0.5 + (G0.h - 0.5) * 0.6 + (G1.h - 0.5) * 0.6 + (G2.h - 0.45) * 0.5;
    T.m = max(max(G0.m, G1.m * 0.7 * G1b), G2.m * 0.4);
    T.c *= 1.0 - 0.4 * saturate(T.m) * saturate(rd);
    //
    if (bk > 0.0) {
      let q0 = Gt * (P - vec3f(20, 0, -20)); let ln = Gt * N;
      let fw = abs(Gt * gDx) + abs(Gt * gDy) + 1e-4;
      let wq = textureSampleLevel(texA, sampRepeat, q0.xz / 90.0, 15, 2.0);
      let wr = textureSampleLevel(texA, sampRepeat, (q0.xz + q0.y) / 23.0 + 0.3, 15, 2.0);
      let q = q0 + vec3f((wq.g - 0.5) * 0.6, (wq.r - 0.5) * 0.6, (wq.a - 0.5) * 0.6);   //
      let gate = saturate((wr.r - 0.5) * 1.5 + 0.6 + (0.5 - calm) * 0.6);
      let B0 = beds(q, ln, 5.5, 1.6, fw, 1.0, vec3f(saturate(wq.g * 1.4 - 0.1), wr.g, 0.5 + (G0.c.g - 0.5)));
      let B1 = beds(q, ln, 1.8, 1.6, fw, 2.0, vec3f(gate + (G0.c.b - 0.5) * 0.3, G0.c.b * 0.5 + wr.g * 0.6, G1.c.g + 0.1));
      var B2: Bed; B2.tone = 0; B2.warm = 0; B2.crack = 0; B2.dn = vec3f(0);
      if (!FAST()) { B2 = beds(q + vec3f(3.1, 0.7, 1.9), ln, 0.6, 1.8, fw, 3.0, vec3f(G1.c.b * 0.8, G1.c.b, G2.c.g)); }
            let tv = 0.08 + B0.tone * 0.16 + B1.tone * 0.1 + B2.tone * 0.04;
      let crk = max(B0.crack * 0.8, max(B1.crack * 0.6, B2.crack * 0.25)) * saturate(bk);
      let wm = (B0.warm * 0.6) * bk;
      T.c *= (1.0 + tv * bk * su.tone) * mix(vec3f(1.0), vec3f(1.0 + wm * 0.14, 1.0, 1.0 - wm * 0.17), su.warmth) * (1.0 - 0.55 * crk);
      T.dn += G * (B0.dn * 0.8 + B1.dn * 0.7 + B2.dn * 0.2) * bk * fk;
      T.m = max(T.m, crk);
    }
    T.m = saturate(T.m);
    stone = 1.0; M.ao = 1.0 - T.m * 0.65;
  }
  case 1: {
    T = tri(1, 3.4, so, IDM, false);
    T.c *= mix(0.99, mix(0.88 - 0.06 * far, 1.1 + 0.06 * far, seed), su.blockVar) * mix(vec3f(1.04, 1.0, 0.95), vec3f(0.97, 1.0, 1.03), seed2) * mix(0.9, 1.08, mac.c.r);
    bump = 0.8; stone = 1.0;
  }
  case 2: {
    T = tri(2, 3.0, so, IDM, false);
    T.c *= 0.9 * mix(1.0, mix(0.88 - 0.04 * far, 1.1 + 0.04 * far, seed) + (fract(seed * 13.31) - 0.5) * 0.16 * su.grime, su.blockVar) * mix(0.88, 1.08, mac.c.r); stone = 1.0; bump = 0.5;
  }
  case 3: { T = tri(3, 2.0, vec3f(0.0), IDM, false); stone = 1.0; bump = 0.7; }
  case 4: {
    T = tri(4, 2.5, so, IDM, false);
    let rust = saturate(T.m * (0.25 + 0.45 * su.rust) + (wear - 0.5) * 0.4 + (windExp - 0.3) * 0.2);
    T.c = mix(vec3f(0.10, 0.098, 0.096), T.c * 1.1, rust); T.r = mix(0.42, 0.8, rust);
    M.metal = (1.0 - rust) * 0.5; porous = 0.6; bump = 0.35;
  }
  case 5: {
    T = tri(5, 3.0, so, IDM, false);
    let chroma = maxComp(tint) - min(tint.r, min(tint.g, tint.b));
    let paint = mix(vec3f(0.075, 0.082, 0.08), vec3f(0.13), smoothstep(0.1, 0.6, chroma)) * T.c.r * mix(vec3f(1.0), tint, 0.8);
    let loss = T.m + (wear - 0.55) * 0.35 + (mac2.c.g - 0.5) * 0.2 + windExp * 0.04;
    let off = smoothstep(0.70, 0.73, loss);
    let rc = sat3(mix(vec3f(0.07, 0.04, 0.028), vec3f(0.18, 0.09, 0.05), T.c.b), 0.75);
    T.c = mix(mix(paint, rc, T.c.g * 0.5 * su.rust), rc, off); T.r = mix(T.r, 0.82, off); porous = mix(0.15, 0.7, off); bump = 0.25; tn = vec3f(1.0);
  }
  case 6: {
    T = tri(6, 4.0, so, IDM, false);
    //
    let brass = smoothstep(1.5, 2.4, tint.r / max(tint.b, 0.1));
    let w2 = max(smoothstep(0.7, 1.0, wear) * 0.5, brass); let bare = saturate(T.m + w2);
    T.c = mix(T.c, vec3f(0.42, 0.30, 0.16) * (0.8 + 0.4 * T.h), w2); T.r = mix(T.r, 0.4, bare); tn = mix(sqrt(max(tint, vec3f(0.1))), vec3f(1.0), brass);
    M.metal = bare * 0.7; porous = 0.4; bump = 0.3;
  }
  case 7, 14: {
    let rope = m == 14; let l = select(7, 10, rope); let tile = select(vec2f(2.4), vec2f(0.25), rope);
    if (gTN > 0.5) {
      T = tap(l, uvIn / tile + vec2f(seed * 3.1, seed2), gG[0] / tile, gG[1] / tile, false); T.dn = gT * T.dn.x + gB * T.dn.y;
    } else { T = plane(l, tile, vec2f(seed), false); }
    T.c *= mix(0.85, 1.12, seed); bump = select(0.4, 0.8, rope); porous = 1.1;
  }
  case 8: {
    if (gInst || tint.g < 0.7) { T = tri(2, 1.7, so, IDM, false); T.c = T.c / 0.285 * vec3f(0.075, 0.082, 0.094) * mix(0.8, 1.2, seed); T.r = 0.5 + 0.15 * seed2; }
    else { T = plane(8, vec2f(2.4), vec2f(0.0), false); }
    bump = 0.4; porous = 0.5;
  }
  case 9: {
    T = tri(9, 4.0, vec3f(0.0), IDM, false);
    let T2 = tri(9, 11.0, vec3f(0.4), rotFrame(1.1), false);
    T.c = mix(T.c, T2.c, 0.4) * mix(0.8, 1.2, mac.c.g); T.dn = T.dn * 0.8 + T2.dn * 0.6; bump = 0.7; porous = 0.4; M.ao = 0.8 + 0.2 * T.h; M.f0 = 0.025;
  }
  default: { T.c = vec3f(0.1); T.r = 0.6; T.h = 0.5; T.m = 0.0; T.dn = vec3f(0.0); }
  }
  var c = T.c * tn; var r = T.r; var dn = T.dn * bump * su.relief; let h = T.h;
  if (gInst && (m == 1 || m == 2)) { dn += (gFrameT * (fract(seed * 91.7) - 0.5) + gFrameB * (fract(seed * 57.3 + 0.2) - 0.5)) * 0.14 * smoothstep(0.02, 0.08, fp) * su.joints * su.blockVar; }

  //
  let W = tri(12, 5.3, vec3f(0.1, 0.6, 0.2), IDM, true);
  var run = textureSampleLevel(runT, sampClamp, vuv(P + N * 0.35 + vec3f((tone.c.b - 0.5) * 0.8, -0.4, (mac2.c.g - 0.5) * 0.8)), 0.0);
  var run2 = textureSampleLevel(runT, sampClamp, vuv(P - N * 0.6 + vec3f(0, 0.6, 0)), 0.0);
  if (!inside) { run = vec4f(0.0); run2 = vec4f(0.0); }
  let rustS = max(run.r, run2.r); let soilS = max(run.g, run2.g); let verdS = max(run.b, run2.b);
  var S = vec4f(0.5); var Sf = vec4f(0.5);
  let steep = select(1.0, 0.0, m == 0);   //
  if (wall > 0.01 && steep > 0.01) { S = mix(vec4f(0.5), streaks(vec2f(7.0, 16.0), 0.0, 0.13), steep); Sf = mix(vec4f(0.5), streaks(vec2f(2.3, 6.0), 0.0, 0.61), steep); }
  let open = mix(wx.g, 1.0, 0.15);
  //
  let sprayTop = su.sprayLine * mix(0.55, 1.25, windExp) + (mac.c.r - 0.5) * 10.0 + (S.b - 0.5) * 5.0 * wall;
  let splash = 1.0 - smoothstep(sprayTop * 0.45, sprayTop, P.y);
  var growth = 0.0;
  let rock = m == 0;
  //
  var soak = 0.0;
  if (rock) {
    let reach = 7.0 + 3.5 * windExp + (mac.c.r - 0.5) * 4.0 + (S.r - 0.5) * 3.0 + (T.h - 0.5) * 4.0 + cav * 2.5 - (wear - 0.4) * 1.0;
    soak = (1.0 - smoothstep(reach - 1.2, reach + 1.2, P.y)) * saturate(su.soak);
  }

  if (stone > 0.0) {
    //
    c *= 1.0 + (tone.c.r - 0.5) * 0.3 * su.tone;
    c *= mix(vec3f(1.0), mix(vec3f(0.96, 1.0, 1.05), vec3f(1.09, 0.99, 0.88), tone.c.g), su.tone * su.warmth);
    if (m == 1 || m == 2 || m == 3) {
      //
      let lift = P.y + (seed - 0.5) * 1.6;
      let cellI = floor(vec2f(dot(P.xz, vec2f(0.8, 0.6)), lift) / vec2f(60.0, 9.0) + vec2f(0.37, 0.15));
      let ph = hash22(cellI + 3.0);
      let ph2 = hash12(vec2f(floor(lift / 3.1), cellI.y + cellI.x * 7.0));
      let pc = mix(vec3f(0.90, 0.93, 0.97), vec3f(1.13, 1.05, 0.95), ph.x) * mix(0.9, 1.08, ph.y) * mix(0.94, 1.06, ph2);
      c *= mix(vec3f(1.0), pc, su.tone * su.blockVar);
    }
    //
    if (wall > 0.01) {
      let wb = smoothstep(0.35, 0.65, abs(N.x) / (abs(N.x) + abs(N.z) + 1e-4)); let bs = vec2f(30.0, 60.0);
      let b1 = textureSampleGrad(texA, sampRepeat, vec2f(P.z + P.x * 0.3, P.y) / bs, 16, gDx.zy / bs, gDy.zy / bs);
      let b2 = textureSampleGrad(texA, sampRepeat, vec2f(P.x - P.z * 0.3, P.y) / bs + vec2f(0.37, 0.1), 16, gDx.xy / bs, gDy.xy / bs);
      let bb = mix(b2, b1, wb);
      let dark = smoothstep(0.5, 0.78, bb.r + (run.a - 0.2) * 0.15 + (seed3 - 0.5) * 0.08 + (bb.a - 0.5) * 0.15) * smoothstep(0.3, 0.6, bb.b + 0.1);
      let pale = smoothstep(0.45, 0.25, bb.r);
      let kk = wall * su.tone * (1.0 - 0.5 * splash) * select(0.35, 0.3 * steep, rock);
      c *= mix(vec3f(1.0), mix(vec3f(1.0), vec3f(0.66, 0.64, 0.61), dark) * (1.0 + 0.14 * pale), kk);
    }
    if (!rock && wall > 0.01) {
      //
      var drop = 12.0;
      if (inside && su.grime > 0.0) {
        let hq = normalize(vec3f(N.x, 0.0, N.z) + vec3f(1e-4, 0, 0)); let o = P - hq * 0.9;
        for (var k = 0; k < 7; k++) { let dd = 0.8 * pow(1.55, f32(k)); let oc = occ(o + vec3f(0, dd, 0), 0.5).r; if (oc < 0.35) { drop = dd * (1.0 - 0.3 * (0.35 - oc) / 0.35); break; } }
      }
      //
      let r1 = runs(vec2f(22.0, 26.0), 0.13); let r2 = runs(vec2f(9.5, 11.0), 0.61);
      let len1 = 2.0 + 9.0 * saturate(S.b * 1.2 + (r1.a - 0.5));
      let hang = max(1.0 - smoothstep(len1 * 0.3, len1, drop), saturate(run.a * 1.5));
      let sc = smoothstep(0.45, 0.8, S.r * 0.6 + r1.r * 0.5 + Sf.g * 0.3) * hang;
      let clu = saturate(0.3 + 0.9 * run.a + (tone.c.g - 0.5) * 1.5 + (1.0 - smoothstep(10.0, 40.0, P.y)) * 0.3);
      let k = wall * su.grime;
      let soil = max(max(r1.r, r2.r * 0.7) * (0.45 + clu + 0.6 * hang), sc * 1.1);
      //
      let dampF = r1.a * 0.5 + S.b * 0.35 + W.c.g * 0.2 + hang * 0.2 + (1.0 - smoothstep(6.0, 22.0, P.y)) * 0.15 + cav * 0.1;
      let dampP = smoothstep(0.66, 0.8, dampF) * saturate(k);
      c *= mix(vec3f(1.0), vec3f(0.55, 0.55, 0.52), saturate(soil * k * 0.9));
      c *= mix(vec3f(1.0), vec3f(0.72, 0.72, 0.7), dampP); r = mix(r, 0.4, dampP);
      c *= 1.0 + max(r1.g, r2.g * 0.6) * 0.35 * k * (1.0 - dampP) + (r1.b - 0.5) * 0.2 * k + (r2.b - 0.5) * 0.12 * k + 0.08 * saturate(k) * wall;
    }
    // edge wear: fresher, slightly paler stone
    c *= 1.0 + smoothstep(0.4, 1.0, wear) * 0.05;
    //
    c *= 1.0 - cav * select(0.22, 0.45, m == 0);
    //
    let scour = windExp * (0.5 + 0.5 * smoothstep(0.3, 0.8, h + wear * 0.3)) * (1.0 - cav);
    c = mix(c, sat3(c, 0.6) * 1.2, scour * select(0.45, 0.1, rock)); dn *= 1.0 - 0.3 * scour;
    //
    let below = 0.25 + 0.6 * saturate(run.a * smoothstep(0.35, 0.7, S.b + 0.1) * 1.3 + (mac.c.b - 0.55) * 2.5);
    let st = smoothstep(0.58, 0.95, S.r * 0.55 + Sf.g * 0.25 + S.b * 0.4 - 0.1 + (mac2.c.r - 0.5) * 0.7) * wall * below * su.streak * select(1.0, 0.25, rock);
    c *= mix(vec3f(1.0), vec3f(0.72, 0.71, 0.68), saturate(st) * (1.0 - 0.6 * splash));
    c = mix(c, c * vec3f(0.75, 0.62, 0.5), saturate(soilS * 1.6 * smoothstep(0.35, 0.7, S.r + Sf.r * 0.3)) * su.streak * select(0.9, 0.0, rock));
    c = mix(c, c * vec3f(0.7, 1.0, 0.9), saturate(verdS * 1.3 * smoothstep(0.4, 0.7, S.g * 0.5 + S.r * 0.6)) * 0.8);
    //
    let bandS = smoothstep(sprayTop * 0.7, sprayTop * 1.1, P.y) * (1.0 - smoothstep(sprayTop * 1.3, sprayTop * 2.4 + 6.0, P.y));
    let saltF = W.c.b * 0.55 + mac2.c.r * 0.45 + Sf.r * 0.25 * wall;
    let salt = smoothstep(0.66, 0.86, saltF + (0.5 - h) * 0.4 + cav * 0.25) * bandS * saturate(windExp * 1.4) * (1.0 - st * 0.8);
    let saltA = saturate(salt * su.salt) * select(1.0, 0.2 * wall, rock);
    c = mix(c, vec3f(0.36, 0.355, 0.34) * (0.8 + 0.4 * W.m), saltA * 0.55); r = mix(r, 0.9, saltA);
    //
    let dryZ = smoothstep(sprayTop * 0.6, sprayTop * 1.2, P.y + (1.0 - windExp) * 8.0) * smoothstep(3.0, 7.0, P.y);
    let Wc = tri(12, 17.0, vec3f(0.4), rotFrame(2.0), true).c.r;
    let colony = smoothstep(0.4, 0.7, mac.c.g * 0.8 + W.c.g * 0.2 + (Wc - 0.4) * 0.4);
    let lich = smoothstep(0.35, 0.75, mac2.c.g * 0.35 + Wc * 0.5 + W.c.r * 0.3 + (lee - 0.6) * 0.3) * colony * dryZ * saturate(lee * 1.5 + 0.1 * up) * (0.4 + 0.6 * open);
    let lc = mix(vec3f(0.23, 0.235, 0.215), vec3f(0.24, 0.19, 0.12), smoothstep(0.45, 0.6, mac.c.r));
    let lichA = saturate(lich * su.lichen) * select(1.0, 0.45, rock);
    c = mix(c, select(lc, lc * vec3f(0.66, 0.6, 0.45), rock) * (0.8 + 0.3 * W.m), lichA * 0.6);
    if (rock && !mat16) {
      //
      let high = smoothstep(9.0, 16.0, P.y + (mac.c.g - 0.5) * 6.0) * saturate(su.patina);
      let gr = smoothstep(0.6, 0.7, mac.c.g * 0.45 + W.c.g * 0.3 + mac2.c.g * 0.25 + cav * 0.15 + up * 0.08 - (T.h - 0.5) * 0.3) * high;
      let oc = smoothstep(0.6, 0.72, tone.c.g * 0.4 + mac2.c.r * 0.35 + W.c.r * 0.3 + wear * 0.08) * high * (1.0 - gr);
      c = mix(c, vec3f(0.062, 0.085, 0.036) * (0.75 + 0.5 * W.m), gr * 0.55 * saturate(su.moss));
      c = mix(c, vec3f(0.2, 0.15, 0.04) * (0.8 + 0.4 * W.m), oc * 0.6 * saturate(su.lichen));
    }
r = mix(r, 0.9, lichA);
    //
    let mossF = W.c.g * 0.5 + mac2.c.r * 0.35 + lee * 0.35 + cav * 0.35 + up * 0.12 - wx.a * 0.15 + (0.5 - h) * 0.2;
    let moss = smoothstep(0.9, 1.12, mossF + (mac.c.r - 0.5) * 0.5 - select(0.0, 0.12 * wall + 0.25 * smoothstep(18.0, 30.0, P.y), m != 0)) * 0.85 * smoothstep(3.5, 7.0, P.y) * (1.0 - scour) * saturate(su.moss) * select(1.0, 0.5, m == 2 && up > 0.8);
    c = mix(c, mix(vec3f(0.05, 0.058, 0.035), vec3f(0.09, 0.095, 0.055), W.r * 0.6 + W.m * 0.4), moss);
    r = mix(r, 0.92, moss); dn = mix(dn, W.dn * 0.8, moss); growth = moss;
    c = mix(c, pow(max(c, vec3f(1e-4)), vec3f(1.12)) * 0.82, soak);
    //
    let top = select(5.5 + (S.r - 0.5) * 3.0, 3.0, rock) + 2.0 * windExp + (mac2.c.r - 0.5) * 2.5 + (S.b - 0.5) * 1.2 + (tone.c.r - 0.5) * 2.0;
    let alg = (1.0 - smoothstep(top - 0.8, top + 1.6, P.y + (W.c.b - 0.5) * 1.5)) * saturate(su.algae);
    let lowA = 1.0 - smoothstep(-1.0, 1.6, P.y + (W.c.g - 0.5) * 1.5 + (mac.c.g - 0.5) * 2.0);
    let ac = mix(select(vec3f(0.03, 0.04, 0.02), vec3f(0.028, 0.029, 0.026), rock), mix(vec3f(0.05, 0.052, 0.022), vec3f(0.06, 0.045, 0.022), mac.c.r), lowA * 0.85);
    c = mix(c, ac * (0.7 + 0.6 * h), alg * 0.8); r = mix(r, 0.45, alg);
    if (mat16) {
      let wm = tri(9, 3.0, so, IDM, false); let cover = 0.65 + 0.35 * smoothstep(0.3, 0.6, W.c.g + wm.h * 0.3);
      c = mix(c, mix(vec3f(0.035, 0.036, 0.018), vec3f(0.085, 0.07, 0.03), saturate(wm.h * 1.2 - 0.2 + (W.c.b - 0.5))), cover); dn = mix(dn, wm.dn * 0.7, cover * 0.7);
    }
  }
  // rust bleeding from iron above, on every porous surface
  if ((m >= 1 && m <= 3) || m == 7 || m == 8) {
    let rr = saturate(sqrt(rustS) * 1.1 - 0.15 + (S.r - 0.5) * 1.2 + (Sf.g - 0.5) * 1.2) * smoothstep(0.03, 0.3, rustS) * smoothstep(0.45, 0.7, tone.c.b * 0.4 + S.b * 0.6) * mix(0.3, 1.0, wall);
    let ra = 0.75 * saturate(smoothstep(0.1, 1.0, rr) * su.rust) * (0.6 + 0.4 * S.g);
    c = mix(c, c * vec3f(1.0, 0.72, 0.55), ra * 0.75);
  }
  if (m == 9) { c = mix(c, vec3f(0.06, 0.05, 0.04), (1.0 - smoothstep(0.3, 0.6, N.y)) * 0.6); c *= mix(0.85, 1.15, seed); }

  // ---- water ----
  let shelter = mix(0.35, 1.0, open);
  var wet = saturate(su.wet * (0.55 + 0.45 * saturate(splash + wall * windExp * 0.5 + up * 0.4)) * shelter + cav * 0.2 * open + splash * 0.3);
  wet *= 1.0 - 0.7 * saturate(-N.y * 2.0);
  //
  let pw = saturate(wet * porous);
  c = mix(c, pow(max(c, vec3f(1e-4)), vec3f(1.15)) * select(select(0.82, 0.8, m == 1 || m == 2), 0.66, (m == 1 || m == 2) && N.y > 0.8), pw);
  if (rock && !mat16) {
    //
    let rl = luminance(c); let rk = select(rl, 0.1 + (rl - 0.1) * 0.4, rl > 0.1); c *= rk / max(rl, 1e-4);
    c *= mix(vec3f(1.0), vec3f(1.28, 1.0, 0.78), su.neutral) * sqrt(su.rockTone) * mix(1.0, 0.42, soak);
  }
  if (m >= 1 && m <= 3) { c *= mix(vec3f(1.0), vec3f(1.06, 1.0, 0.94), su.neutral) * sqrt(su.stoneTone); }
  c = sat3(c, su.sat) * su.albedo;
  var film = wet * (0.2 + 0.55 * splash + 0.35 * up) * (1.0 - growth) * clamp(porous * 0.6 + 0.4, 0.0, 1.0);
  if (m == 9) { film = 0.0; }
  //
  let brk = textureSampleGrad(texA, sampRepeat, planeUV(P) / 3.7 + vec2f(0.2), 15, vec2f(0.0, max(fp, 0.004) / 3.7 * 1.5), vec2f(max(fp, 0.004) / 3.7 * 2.5, 0.0));
  let pocket = W.c.g * 0.45 + brk.g * 0.35 + brk.b * 0.2 + (0.5 - h) * 0.9 + T.m * 0.3 + cav * 0.2;
  film *= mix(0.15, 1.5, smoothstep(0.38, 0.66, pocket)) * su.sheen * select(1.0, 0.25, m == 0);
  var filmR = mix(0.42, 0.25, saturate(splash)) + (mac2.c.g - 0.5) * 0.15 + (brk.b - 0.5) * 0.25 * (1.0 - far);
  var nc = dn * select(0.7, 0.3, rock);
  if (rock) { filmR += 0.06; }

  // running films down the faces
  if (wall > 0.01 && su.flow > 0.0 && steep > 0.01) {
    let ch = smoothstep(0.64, 0.85, S.r * 0.7 + Sf.r * 0.4 + (0.5 - h) * 0.3 + (mac.c.g - 0.5) * 0.6) * wall * select(select(1.0, 0.35 * steep, rock), 0.55, m == 1 || m == 2);
    let spd = 30.0 / 24.0;                       //
    let f1 = streaks(vec2f(2.0, 3.0), t * spd * 0.4, 0.3);
    let f2 = streaks(vec2f(1.3, 1.7), t * spd * 0.6, 0.77);
    let riv = saturate(ch * su.flow * (0.35 + 0.65 * splash + run.a * 0.2) * shelter) * (1.0 - growth);
    let pulse = smoothstep(0.4, 0.75, f1.a * 0.6 + f2.g * 0.5);
    film = max(film, riv * (0.7 + 0.5 * pulse)); filmR = mix(filmR, 0.2 + 0.1 * pulse, riv);
    c *= 1.0 - riv * 0.12 * saturate(porous);
    nc = mix(nc, dn * 0.2 + rillOff(step(abs(N.z), abs(N.x))) * (f2.r - 0.5) * 0.35 + vec3f(0, (f1.a - 0.5) * 0.5, 0) * (1.0 - far), riv);
  }
  // standing water in hollows
  var pud = 0.0;
  let level = max(smoothstep(0.93, 0.975, N.y), smoothstep(0.85, 0.97, N.y) * saturate(cav * 3.0));
  if (level > 0.01 && m <= 3) {
    let gq = max(fp * 2.0, 0.3) / 23.0; let pf = textureSampleGrad(texA, sampRepeat, P.xz / 23.0, 14, vec2f(gq, 0.0), vec2f(0.0, gq)).r;
    let pg = textureSampleGrad(texA, sampRepeat, P.xz / 9.1 + 0.4, 12, vec2f(0.02, 0.0), vec2f(0.0, 0.02)).g;
    let depthF = (pf - 0.5) * 1.8 + (pg - 0.5) * 0.18 + cav * 0.9 + (0.45 - h) * 0.1 * (1.0 - far) + select(0.0, (seed2 - 0.5) * 0.12, m != 0) + (su.puddles - 1.0) * 0.3 - select(0.0, 0.2, m == 0);
    let th = 0.13;
    let damp = smoothstep(th - 0.2, th, depthF) * level;
    pud = smoothstep(th - 0.02, th + 0.07 + far * 0.05, depthF) * level * saturate(su.puddles * 2.0) * saturate(open * 2.0);
    film = max(film, damp); filmR = mix(filmR, 0.2, damp);
    c *= 1.0 - 0.25 * damp;
  }
  var n = normalize(N + dn);
  var n2 = normalize(N + nc);
  if (up > 0.6 && rainAmt > 0.0 && fp < 0.06) {
    let rg = rings(P.xz, t) ; let k = (1.0 - smoothstep(0.015, 0.06, fp)) * rainAmt * saturate(open * 1.3);
    let off = vec3f(rg.x, 0.0, rg.y) * k;
    n2 = normalize(mix(n2, vec3f(0, 1, 0), pud) + off * (0.12 + 0.35 * pud));
    M.emi += vec3f(0.10, 0.11, 0.12) * rg.z * k * 0.2;
  } else { n2 = normalize(mix(n2, vec3f(0, 1, 0), pud)); }
  film = mix(saturate(film), 1.0, pud);
  filmR = mix(filmR + far * 0.08 + (T.h - 0.5) * 0.05, 0.04 + 0.04 * rainAmt, pud);
  M.mirror = pud;
  if (stone > 0.0 || m == 8) {
    //
    let gz = tri(15, 60.0, vec3f(0.53, 0.21, 0.77), IDM, true);
    let low = 1.0 - smoothstep(16.0, 32.0, P.y + (gz.c.r - 0.5) * 10.0);
    let cope = smoothstep(0.25, 0.8, N.y);
    var run1 = vec4f(0.5);
    if (wall > 0.01) { run1 = streaks(vec2f(26.0, 40.0), 0.0, 0.41); }
    let breakup = (run1.b - 0.5) * 0.5 * wall + (run1.r - 0.5) * 0.22 * wall + (gz.c.b - 0.5) * 0.5 * (1.0 - wall);
    let per = (seed3 - 0.5) * select(0.12 + 0.06 * wall, 0.2, m == 0) * select(0.0, 1.0, gInst);
    let field = gz.c.g + breakup + per + (0.5 - h) * 0.25 - wear * 0.08 + select(0.0, (cope - 0.6) * 0.12 + (mac2.c.g - 0.5) * 0.4, m == 0);
    let cover = 0.1 + 0.85 * smoothstep(0.44, 0.7, field);
    let zone = max(low, max(cope * 0.7, select(0.0, 0.8, m == 0)));
    M.glaze = saturate(cover * (0.1 + 0.9 * zone) * (0.8 + 0.4 * windExp) * mix(0.35, 1.0, open) * (1.0 - growth) * (1.0 - cav * 0.8) * (1.0 - 0.7 * pud) * su.glaze * saturate(su.wet) * select(1.0, 0.3, m == 3) * select(1.0, 0.7, m == 8)) * smoothstep(-0.3, 0.0, N.y);
    if (rock) {
      //
      let rf = 0.55 + (S.r - 0.5) * 0.3 * steep + (mac.c.g - 0.5) * 0.4 + (h - 0.5) * 1.5 - T.m * 0.6;
      let rc = mix(0.3, 1.0, smoothstep(0.3, 0.7, rf));
      M.glaze = saturate(rc * mix(0.55, 1.0, max(soak, splash * 0.8)) * mix(0.35, 1.0, open) * (1.0 - growth) * (1.0 - cav * 0.6) * su.glaze * saturate(su.wet) * select(1.0, 0.5, mat16)) * smoothstep(-0.3, 0.05, N.y);
    }
  }
  M.alb = c; M.rough = clamp(mix(r, r * 0.8, pw), 0.05, 1.0); M.n = normalize(mix(n, vec3f(0, 1, 0), pud * 0.7)); M.nc = n2;
  M.film = film; M.filmR = filmR; M.f0 = mix(M.f0, 0.02, pud);
  M.ao *= mix(vao, 1.0, select(0.0, 0.3, m == 0)) * (1.0 - cav * select(0.4, 0.3, m == 0)) * mix(0.85, 1.05, saturate(h));
  return M;
}
`;
