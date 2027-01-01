export const SOLID_HEAD = /* wgsl */ `
struct EU { a: vec4f, b: vec4f, c: vec4f };   // a: wood gain, snow gain, min px, legacy   b: nb, time, grass gain, 0
@group(2) @binding(0) var<uniform> eu: EU;
@group(2) @binding(1) var<storage, read> ev: array<vec4f>;
@group(2) @binding(2) var<storage, read> eb: array<vec4f>;
fn evRot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
struct Sk { p: vec3f, n: vec3f, t: vec3f, s: f32 };
fn evSkin(vi: u32, off: u32) -> Sk {
  let A = ev[vi * 5u]; let B = ev[vi * 5u + 1u]; let D = ev[vi * 5u + 3u]; let E = ev[vi * 5u + 4u];
  let i0 = (off + u32(A.w)) * 2u; let t0 = eb[i0]; let q0 = eb[i0 + 1u];
  var o: Sk; o.p = evRot(q0, A.xyz * t0.w) + t0.xyz; o.n = evRot(q0, B.xyz); o.t = evRot(q0, E.xyz); o.s = t0.w;
  if (D.w > 0.001) {
    let i1 = (off + u32(B.w)) * 2u; let t1 = eb[i1]; let q1 = eb[i1 + 1u];
    o.p = mix(o.p, evRot(q1, A.xyz * t1.w) + t1.xyz, D.w);
    o.n = normalize(mix(o.n, evRot(q1, B.xyz), D.w)); o.t = normalize(mix(o.t, evRot(q1, E.xyz), D.w));
  }
  return o;
}
fn evThin(k: f32) -> bool { return (k > 0.5 && k < 1.5) || (k > 2.5 && k < 4.5); }
`;

export const SOLID = /* wgsl */ `
struct EVO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uvk: vec4f, @location(3) c: vec4f,
  @location(4) vel: vec2f, @location(5) lp: vec3f, @location(6) @interpolate(flat) kind: f32,
  @location(7) @interpolate(flat) m0: vec3f, @location(8) @interpolate(flat) m1: vec3f, @location(9) @interpolate(flat) m2: vec3f,
};
fn evLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn evCyl(T: vec3f, V: vec3f, L: vec3f) -> f32 {
  let lp = L - T * dot(L, T); let vp = V - T * dot(V, T); let ll = length(lp); let vl = length(vp);
  let ca = clamp(dot(lp, vp) / max(ll * vl, 1e-6), -1.0, 1.0); let a = acos(ca);
  return ll * (sin(a) + (PI - a) * ca) / 4.0;
}
// fibre light in the manner of the woodland's twigs and the undergrowth's grass
fn evFiber(p: vec3f, T: vec3f, N: vec3f, alb: vec3f, ao: f32, grass: bool) -> vec3f {
  if (!EV_LEGACY) { return flFiber(p, T, N, alb * select(1.5, 1.0, grass), ao, select(0.3, 0.8, grass)) * select(eu.a.x, eu.b.z, grass); }
  let L = frame.sunDir.xyz; let V = normalize(frame.camPos.xyz - p);
  let sh = sunShadowCheap(p + L * 0.12);
  let E0 = frame.sunColor.rgb; let E = select(mix(E0, vec3f(evLum(E0)) * vec3f(1.08, 1.0, 0.92), 0.35), E0, grass);
  let sun = E * sh; let ct = dot(-V, L);
  let up = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let bounce = (E0 * max(L.y, 0.0) * 0.85 / PI + up * 0.8) * 0.9;
  let amb = skyIrradiance(N) + bounce * (0.5 - 0.5 * N.y) * 0.6;
  let fwd = 0.35 + 0.65 * pow(saturate(ct * 0.8 + 0.3), 3.0);
  if (grass) {
    let tl = dot(T, L); let sinL = sqrt(saturate(1.0 - tl * tl));
    var d = alb / PI * evCyl(T, V, L) * sun * 1.1;
    let back = saturate(0.55 - 0.6 * dot(N, L)) * sinL;
    d += alb * vec3f(1.0, 0.86, 0.72) * sun * (0.5 / PI * back + phaseHG(ct, 0.55) * 1.3) * (0.4 + 0.6 * ao);
    d += (alb * 1.2 + vec3f(0.06, 0.045, 0.03)) * sun * fwd * 0.10 * ao;
    let a = (alb * amb * ao + alb * ao * (skyIrradiance(normalize(vec3f(-V.x, 0.6, -V.z))) * 0.3 + bounce * 0.12)) * 1.1;
    return (a + d * 0.8) * eu.b.z;
  }
  let al = alb * 1.25;
  var c = al / PI * evCyl(T, V, L) * sun * 1.2 + al * sun * pow(max(ct, 0.0), 5.0) * 0.12;
  c += (al * 1.6 + vec3f(0.10, 0.075, 0.05)) * sun * fwd * (1.0 - abs(dot(T, L)) * 0.6) * 0.12;
  c += al * amb * 1.75 * ao;
  return c * eu.a.x;
}
@vertex fn vs(@builtin(vertex_index) vi: u32) -> EVO {
  var o: EVO;
  let C = ev[vi * 5u + 2u]; let D = ev[vi * 5u + 3u]; let E = ev[vi * 5u + 4u];
  let k = evSkin(vi, 0u); var kp = evSkin(vi, u32(eu.b.x));
  if (kp.s < 0.01) { kp.p = k.p; }
  if (k.s < 0.01) { o.pos = vec4f(2.0, 2.0, 0.0, 1.0); return o; }
  var p = k.p; var pp = kp.p; var n = k.n;
  o.kind = C.w; o.uvk = C; o.c = vec4f(D.xyz, E.w); o.lp = ev[vi * 5u].xyz;
  if (C.w > 1.5 && C.w < 2.5) {
    o.lp = E.xyz; let q0 = eb[u32(ev[vi * 5u].w) * 2u + 1u];
    let X = evRot(q0, vec3f(1, 0, 0)); let Y = evRot(q0, vec3f(0, 1, 0)); let Z = evRot(q0, vec3f(0, 0, 1));
    o.m0 = vec3f(X.x, Y.x, Z.x); o.m1 = vec3f(X.y, Y.y, Z.y); o.m2 = vec3f(X.z, Y.z, Z.z);
  }
  if (evThin(C.w)) {
    let V = normalize(frame.camPos.xyz - p);
    let px = 2.0 * max(viewDepth(p), 0.05) * frame.resolution.w / abs(frame.proj[1][1]);
    let r = max(C.z, eu.a.z * px);
    var off = n * r;
    let grass = C.w > 2.5;
    var N = normalize(V - k.t * dot(V, k.t) + vec3f(0.0, 0.3, 0.0) + 1e-4);
    if (C.w > 2.5 && C.w < 3.5) {
      // keep blades from vanishing edge-on
      let S = normalize(cross(k.t, V) + 1e-5) * C.y;
      let face = abs(dot(n, S));
      off = normalize(mix(S, n, smoothstep(0.2, 0.7, face))) * r;
      var fn_ = normalize(cross(k.t, n)); if (dot(fn_, V) < 0.0) { fn_ = -fn_; }
      N = normalize(fn_ + n * 0.5 + vec3f(0.0, 0.25, 0.0));
    }
    p += off; pp += off; n = N;
    var col = evFiber(k.p, k.t, N, D.xyz, E.w, grass);
    // sub-pixel fibres: ease toward the surroundings
    let cov = saturate(C.z / r);
    o.c = vec4f(col, cov);
  }
  o.wp = p; o.n = n;
  o.pos = frame.viewProj * vec4f(p, 1.0);
  o.vel = velocityOf(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(pp, 1.0));
  return o;
}
// One value-noise lookup with its gradient: x value, yzw d/dp.
fn evNG(p: vec3f) -> vec4f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = hash13(i); let b = hash13(i + vec3f(1, 0, 0)); let c = hash13(i + vec3f(0, 1, 0)); let d = hash13(i + vec3f(1, 1, 0));
  let e = hash13(i + vec3f(0, 0, 1)); let g = hash13(i + vec3f(1, 0, 1)); let h = hash13(i + vec3f(0, 1, 1)); let k = hash13(i + vec3f(1, 1, 1));
  let k1 = b - a; let k2 = c - a; let k3 = e - a; let k4 = a - b - c + d; let k5 = a - c - e + h; let k6 = a - b - e + g; let k7 = -a + b + c - d + e - g - h + k;
  return vec4f(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3f(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
// share of a feature of size s metres that survives at this pixel footprint
fn evKeep(s: f32, px: f32) -> f32 { return 1.0 - smoothstep(s * 0.35, s * 1.1, px); }
// lenticels: short dashes around the stem, 1-2.5 cm apart along it. dens thins or crowds them.
fn evLent(u: f32, v: f32, circ: f32, sd: f32, px: f32, dens: f32) -> f32 {
  let pitch = 0.016; let rows = v / pitch; let row = floor(rows);
  let cols = max(2.0, round(circ / 0.035));
  let x = u * cols + hash11(row + sd * 17.0) * 7.0; let cx = floor(x);
  let h = hash22(vec2f(cx - cols * floor(cx / cols), row) + sd * 31.0);
  let f = vec2f(fract(x) - 0.5, fract(rows) - 0.5 + (h.y - 0.5) * 0.4);
  let w = 0.18 + 0.3 * h.x;
  let th = 0.09 + 0.06 * h.x; let aa = clamp(px / pitch, 0.02, 0.5);
  let m = (1.0 - smoothstep(w * 0.6, w, abs(f.x))) * (1.0 - smoothstep(max(th - aa, 0.0), th + aa, abs(f.y))) * min(1.0, th * 1.6 / (th + aa));
  return mix(0.12 * dens, m * step(1.0 - dens, fract(h.y * 7.31)), evKeep(pitch * 0.8, px));
}
@fragment fn fs(i: EVO) -> GOut {
  let px = max(length(fwidth(i.wp)), 1e-4);
  let V = normalize(frame.camPos.xyz - i.wp); let L = frame.sunDir.xyz;
  var n = normalize(i.n);
  if (evThin(i.kind)) {
    let grass = i.kind > 2.5;
    var c = i.c.rgb;
    if (grass) {
      // a paler midrib and faint lengthwise striping on blades; dark nodes along culms
      if (i.kind < 3.5) { c *= 0.82 + 0.3 * (1.0 - abs(i.uvk.y)) + 0.06 * sin(i.uvk.y * 9.0) * evKeep(0.004, px); }
      
    }
    return flOut(c, i.vel, n, 0.7, select(FL_TWIG, FL_LEAF, grass));
  }
  let ng = n;
  let isSnow = i.kind > 1.5 && i.kind < 2.5;
  // both materials fill in one surface and light it from a single call, which the compiler inlines once
  var s: FlSurf; var thick = 0.0; var tr = 0.0; var edge = 0.0; var alb = vec3f(0.0); var dust = 0.0; var rad = 0.0; var k2 = 0.0;
  let q = i.lp;
  if (isSnow) {
    // snow. Settled tops stay smooth; relief gathers on torn faces and in the creases between lobes.
    let torn = i.c.y; thick = i.uvk.z;
    let k1 = evKeep(0.03, px); k2 = evKeep(0.012, px);
    let g1 = evNG(q * 30.0);
    let patchy = smoothstep(0.35, 0.7, g1.x + (torn - 0.4) * 0.6);
    let g2 = evNG(q * 85.0 + 3.7);
    // billowed relief: rounded bumps with sharper creases between them
    let sg = select(-1.0, 1.0, g2.x > 0.5);
    let rot = mat3x3f(vec3f(i.m0.x, i.m1.x, i.m2.x), vec3f(i.m0.y, i.m1.y, i.m2.y), vec3f(i.m0.z, i.m1.z, i.m2.z));
    let bump = g1.yzw * (0.10 + 0.22 * torn) * k1 + g2.yzw * sg * (0.03 + 0.2 * patchy) * k2;
    let bw = rot * bump;
    n = normalize(n - (bw - ng * dot(bw, ng)));
    let cav = (1.0 - abs(g2.x - 0.5) * 2.0) * patchy * k2;
    edge = 1.0 - saturate(dot(ng, V));
    // diffuse transmission through a slab of this thickness, mostly near the silhouette
    tr = 0.97 / (1.0 + thick * (1.0 - 0.75 * edge * edge) * 160.0);
    s = flSurf(i.wp + L * 0.03, n, vec3f(0.90, 0.92, 0.95)); s.ng = ng; s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018;
    s.ao = clamp(i.c.x * (1.0 - 0.25 * cav * cav), 0.3, 1.0); s.trans = saturate(tr * 0.9);
  } else {
    // birch bark of a young stem. i.c: x how far the bark has paled, y snow left on top, z seed, w scar at a fork.
    rad = i.uvk.z; let circ = rad * TAU; let sd = fract(i.c.z); let foot = floor(i.c.z);
    let ang = i.uvk.x * TAU; let cs = vec2f(cos(ang), sin(ang)); let v = i.uvk.y;
    let k1 = evKeep(0.02, px); k2 = evKeep(0.008, px);
    let big = vnoise3(vec3f(cs * 0.8, v * 3.0) + sd * 20.0);
    let mid = vnoise3(vec3f(cs * 1.2, v * 22.0) + sd * 9.0);
    let fine = mix(0.5, vnoise3(vec3f(cs * 2.0, v * 110.0) + sd * 5.0), k2);
    // one flank is rougher than the other, and rough stretches alternate with calm ones
    let flank = 0.5 + 0.5 * dot(cs, vec2f(cos(sd * 40.0), sin(sd * 40.0)));
    let rough = saturate(smoothstep(0.35, 0.7, big) * 0.7 + flank * 0.45 + i.c.w * 0.6);
    let lent = evLent(i.uvk.x, v, circ, sd, px, 0.3 + 0.6 * rough);
    // papery white, kept below snow white, with warm and grey bands where the outer layer peeled
    var w = mix(vec3f(0.56, 0.545, 0.52), vec3f(0.45, 0.43, 0.41), smoothstep(0.4, 0.75, big));
    let peel = smoothstep(0.6, 0.66 + 0.1 * (1.0 - k1), mid) * rough;
    w = mix(w, vec3f(0.46, 0.33, 0.25), peel * 0.7);
    w *= 0.94 + 0.12 * fine;
    // dark chevrons under forks and the odd scar
    let chev = i.c.w * (0.55 + 0.9 * mid) ;
    let scarN = vnoise3(vec3f(cs * 1.1, v * 9.0 + abs(cs.x) * 0.8) + sd * 40.0) + (fine - 0.5) * 0.2;
    let scar = max(smoothstep(0.74, 0.8, scarN) * rough, smoothstep(0.45, 0.7, chev));
    w = mix(w, vec3f(0.06, 0.052, 0.05), max(lent * 0.85, scar * 0.9));
    // young red-brown bark, greyer toward the twigs, with pale lenticel flecks
    var y = mix(vec3f(0.12, 0.085, 0.075), vec3f(0.22, 0.17, 0.15), big) * (0.85 + 0.3 * mid);
    y = mix(y, vec3f(0.36, 0.32, 0.29), lent * 0.55);
    y *= 1.0 - 0.4 * smoothstep(0.4, 0.8, chev);
    // white breaks in as bands around the stem
    let wm = smoothstep(0.42, 0.58, i.c.x + (mid - 0.5) * 0.8 + (big - 0.5) * 0.5);
    alb = mix(y, w, wm);
    // darker, fissured crust at the foot, ending in ragged tongues
    if (foot > 0.5) {
      let hgt = v - 0.1; let tongue = vnoise3(vec3f(cs * 2.2, v * 6.0) + sd * 3.0);
      let crust = 1.0 - smoothstep(0.06, 0.12, hgt - (tongue - 0.5) * 0.2 - flank * 0.05);
      let fis = mix(0.5, vnoise3(vec3f(cs * 4.0, v * 25.0)), k1);
      alb = mix(alb, mix(vec3f(0.05, 0.045, 0.042), vec3f(0.16, 0.14, 0.13), smoothstep(0.4, 0.7, fis)), crust * 0.75);
    }
    // a thin broken line of snow left on the upper side
    dust = smoothstep(0.62, 0.85, ng.y + (mid - 0.5) * 0.5 + (big - 0.5) * 0.7) * i.c.y;
    n = normalize(n + (vec3f(fine, mid, big) - 0.5) * (0.15 + 0.35 * rough) * k1);
    s = flSurf(i.wp, n, mix(alb, vec3f(0.9, 0.92, 0.95), dust)); s.ng = ng; s.rough = mix(0.55, 0.9, max(scar, wm * 0.5)); s.snow = dust; s.wrap = 0.2;
    s.ao = 1.0 - 0.3 * scar * wm;
  }
  let o = flLight(s, i.pos.xy);
  if (isSnow) {
    var d = o.direct; var a = o.ambient;
    if (EV_LEGACY) {
      d *= frame.params2.x; a *= frame.params2.y * 1.1;
      if (frame.fm[0].w > 0.0) {
        d *= mix(vec3f(1.0), vec3f(1.25, 1.0, 0.7) * 0.95, frame.fm[10].z);
        let face = dot(n.xz, normalize(frame.fm[0].xz)) * frame.fm[10].x * 0.6 + frame.fm[10].w;
        a *= fmFill(face / (1.0 + abs(face)), 1.0, 0.2, frame.fm[11].w);
      }
    }
    // Form of a free body of snow: the sky lights its top, its underside sees only the ground and its
    // own shadow, so it falls off into a cooler shade. Fixed in the world, so a tumbling clump turns through it.
    let key = normalize(vec3f(L.x * 0.45, 1.0, L.z * 0.45));
    let up = saturate(dot(n, key) * 0.65 + 0.55);
    let form = mix(vec3f(0.62, 0.68, 0.82), vec3f(1.4, 1.36, 1.3), up * up * (3.0 - 2.0 * up)) * (0.7 + 0.3 * i.c.x);
    a *= mix(vec3f(1.0), form, eu.b.w);
    // light that crossed the body leaves through its thin sunward rim
    let thru = o.vis;   // snow always transmits, so the light call has looked this up
    let rim = pow(edge, 2.0) * saturate(dot(ng, L) * 0.8 + 0.6);
    let wrapL = saturate(dot(n, L) * 0.5 + 0.5);
    d += flSunColor() * vec3f(0.95, 0.95, 1.0) * thru * (0.012 + 0.08 * tr * (0.3 + rim) + 0.035 * wrapL * wrapL * up) * (0.7 + 0.6 * pow(saturate(dot(-V, L)), 2.0));
    // sparse glints on the lit side
    let gc = floor(q * 260.0); let gh = hash13(gc);
    if (gh > 0.975) { d += flSunColor() * o.vis * saturate(dot(ng, L) * 2.0) * 0.25 * k2 * saturate(dot(normalize(hash33(gc) - 0.5), normalize(L + V)) * 3.0); }
    d *= eu.a.y; a *= eu.a.y;
    setAmbientFraction(a, d + a);
    return flOut(d + a, i.vel, normalize(n + V * max(0.05 - dot(n, V), 0.0)), 0.7, FL_SNOW);
  }
  var c = o.color; var a = o.ambient;
  if (EV_LEGACY) {
    // match the base woodland's fill and soft key on bark
    let E0 = frame.sunColor.rgb; let E = mix(E0, vec3f(evLum(E0)) * vec3f(1.08, 1.0, 0.92), 0.35);
    let bounce = (E * max(L.y, 0.0) * 0.27 + skyIrradiance(vec3f(0, 1, 0)) * 0.8) * 0.9;
    var amb = (skyIrradiance(n) + bounce * (0.5 - 0.5 * n.y) * 0.6) * 1.75;
    var d = o.direct * 0.6;
    if (frame.fm[0].w > 0.0) {
      let K = normalize(frame.fm[0].xyz); let wrap = frame.fm[2].x;
      let wd = saturate((dot(n, L) + wrap) / (1.0 + wrap)); let wk = saturate((dot(n, K) + wrap) / (1.0 + wrap));
      let sh = sunShadowCheap(i.wp + L * (rad * 2.0 + 0.05));
      let cres = max(wd * wd * sh, wk * wk * 0.45);
      let lumS = evLum(E);
      var ds = (alb + 0.016) / PI * mix(E, lumS * vec3f(1.5, 0.95, 0.48), 0.9) * cres * 1.3;
      ds /= 1.0 + evLum(ds) / max(frame.fm[2].w * lumS / PI * 0.3, 1e-3);
      d += ds;
      amb *= 1.2 * fmFill(clamp(dot(n, K) + frame.fm[1].w, -1.0, 1.0), frame.fm[1].x, frame.fm[1].y, frame.fm[1].z);
    }
    let aw = (alb + 0.016) * amb * s.ao;
    a = mix(aw, o.ambient * 1.15, dust); c = mix(d + aw, o.color * 1.1, dust);
  }
  if (!EV_LEGACY) { c += a * 0.35 * (1.0 - dust); a *= 1.0 + 0.35 * (1.0 - dust); }
  c *= eu.a.x; a *= eu.a.x;
  setAmbientFraction(a, c);
  return flOut(c, i.vel, n, s.rough, select(FL_BARK, FL_SNOW, dust > 0.5));
}
`;

export const SHADOW =
  /* wgsl */ `
struct ShadowPass { viewProj: mat4x4f, cascade: vec4f };
@group(1) @binding(0) var<uniform> shadowPass: ShadowPass;
` +
  SOLID_HEAD +
  /* wgsl */ `@vertex fn vss(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let C = ev[vi * 5u + 2u]; let k = evSkin(vi, 0u);
  if (k.s < 0.01) { return vec4f(0.0, 0.0, -1.0, 1.0); }
  var p = k.p;
  if (evThin(C.w)) { p += k.n * max(C.z, min(shadowPass.cascade.y * 0.5, C.z * 2.5)); }
  return shadowPass.viewProj * vec4f(p, 1.0);
}
`;

export const KG = 3,
  KF = 2,
  KC = 2;

export const AIR = /* wgsl */ `
struct AU {
  a: vec4f,   // time, hz, first fine, count fine
  b: vec4f,   // first grain, count grain, first crumb, count crumb
  g0: vec4f,  // 0, 0, 0, scale
  g1: vec4f,  // sun visibility, 0, 0, shutter
  k0: vec4f,  // grain gain, fine gain, density, glint
  k1: vec4f,  // sun gain, ambient gain, vis floor, legacy
  k2: vec4f,  // total active, size, cover, spread
  k3: vec4f,  // streak, scatter, form, softness of loose snow
};
struct AH { a: vec4f, b: vec4f };   // a: offset(as f32), t0, n, life   b: size, mass, kind, seed
@group(2) @binding(0) var<uniform> au: AU;
@group(2) @binding(1) var<storage, read> ah: array<AH>;
@group(2) @binding(2) var<storage, read> asm_: array<vec4f>;   // xyz, packed optical depths
@group(2) @binding(3) var aDepth: texture_depth_2d;
fn ar3(s: u32) -> vec3f { let h = hashU(s); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
fn ag3(s: u32) -> vec3f { return (ar3(s) + ar3(s ^ 0x9e3779b9u) - 1.0) * 2.0; }
fn aAt(h: AH, s: f32) -> vec3f {
  let off = u32(h.a.x); let n = u32(h.a.z);
  let c = clamp(s, 0.0, f32(n - 1u)); let i = min(u32(c), n - 2u); let f = c - f32(i);
  let b = asm_[off + i].xyz; let d = asm_[off + i + 1u].xyz;
  var a = 2.0 * b - d; if (i > 0u) { a = asm_[off + i - 1u].xyz; }
  var e = 2.0 * d - b; if (i + 2u < n) { e = asm_[off + i + 2u].xyz; }
  return b + 0.5 * f * (d - a + f * (2.0 * a - 5.0 * b + 4.0 * d - e + f * (3.0 * (b - d) + e - a)));
}
fn aTau(w: f32) -> vec2f { let x = floor(w / 1024.0); return vec2f(x, w - x * 1024.0) / 64.0; }
fn aDepthAt(h: AH, s: f32) -> vec2f {
  let off = u32(h.a.x); let n = u32(h.a.z); let c = clamp(s, 0.0, f32(n - 1u)); let i = min(u32(c), n - 2u);
  return mix(aTau(asm_[off + i].w), aTau(asm_[off + i + 1u].w), c - f32(i)) * au.k0.z;
}
fn aFade(h: AH, age: f32) -> f32 {
  let life = h.a.w;
  if (h.b.z > 0.5 && h.b.z < 1.5) { return smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.2, 1.0, age / life)); }
  return smoothstep(0.0, 0.02, age) * (1.0 - smoothstep(life - min(0.1, life * 0.4), life, age));
}
fn alum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn aScatter(cs: f32, t: f32, fwd: f32) -> f32 {
  let ph = mix(phaseHG(cs, 0.35), phaseHG(cs, 0.8), fwd);
  let single = ph * exp(-t) * 1.1;
  let multi = 0.4 * phaseHG(cs, 0.3) * exp(-t * 0.4) + 0.1 * (0.25 + 0.75 * exp(-t * 0.5));
  let r = (single + multi) * au.k1.x;
  return 0.3 * (1.0 - exp(-r / 0.3));
}
fn aAmb(p: vec3f, up: f32, tau: f32) -> vec3f {
  var s: vec3f;
  if (EV_LEGACY) { s = skyIrradiance(vec3f(0.0, 1.0, 0.0)); } else { s = flAmbient(p, vec3f(0.0, 1.0, 0.0), 1.0); }
  let occ = 1.0 / (1.0 + 0.3 * tau);
  let tint = mix(vec3f(0.9, 0.97, 1.08), vec3f(1.0), occ);
  return mix(s, vec3f(alum(s)), 0.3) * tint * (0.8 + 0.65 * occ) * mix(0.9, 1.08, up) * au.k1.y;
}
struct AVO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f,
  @location(1) @interpolate(flat) c0: vec4f, @location(2) @interpolate(flat) c1: vec4f,
  @location(3) @interpolate(flat) k: vec4f, @location(4) @interpolate(flat) up: vec2f,
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> AVO {
  var o: AVO; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let nf = u32(au.a.w) * ${KF}u; let ng = u32(au.b.y) * ${KG}u;
  var ti: u32; var j: u32;
  if (ii < nf) { ti = u32(au.a.z) + ii / ${KF}u; j = ii % ${KF}u; }
  else if (ii < nf + ng) { ti = u32(au.b.x) + (ii - nf) / ${KG}u; j = (ii - nf) % ${KG}u; }
  else { ti = u32(au.b.z) + (ii - nf - ng) / ${KC}u; j = (ii - nf - ng) % ${KC}u; }
  let h = ah[ti]; let cls = u32(h.b.z);
  var age = au.a.x - h.a.y; let life = h.a.w;
  if (age < 0.0 || age > life + 0.2) { return o; }
  let sd = ti * 16u + j * 3u + 101u; let r1 = ar3(sd); let r2 = ar3(sd + 77777u);
  let sc = au.g0.w; let form = au.k3.z; let soft = au.k3.w;
  if (j > 0u) { age -= r1.x * select(0.16, mix(0.2, 0.06, form), cls == 1u) * au.k2.w * select(1.0, au.k3.y, cls != 1u); }
  if (age < 0.0 || age > life) { return o; }
  let s = age * au.a.y; let L = h.a.z - 1.0;
  var p = aAt(h, s);
  let v = (aAt(h, s + 0.5) - aAt(h, s - 0.5)) * au.a.y / max(min(s + 0.5, L) - max(s - 0.5, 0.0), 1e-3);
  let fade = aFade(h, age); let grow = sqrt(age + 0.02);
  var rad = 0.0;
  let stk = au.k3.x;
  if (cls == 1u) { rad = (0.018 + 0.07 * grow) * sc * au.k2.y * (0.7 + 0.6 * r1.y) * mix(1.0, 0.6, stk); p += ag3(sd + 5u) * rad * mix(0.6, 0.25, stk); }
  else if (cls == 0u) { if (j > 0u) { p += ag3(sd + 5u) * (0.004 + 0.022 * grow) * sc * au.k2.w; } rad = h.b.x * 0.5 * au.k2.y * select(1.0, 0.55 + 0.6 * r1.y, j > 0u); }
  else { if (j > 0u) { p += ag3(sd + 9u) * (0.01 + 0.05 * grow) * sc * au.k3.y; } rad = h.b.x * 0.5 * au.k2.y * select(1.0, 0.5 + 0.4 * r1.y, j > 0u); }
  let c = frame.viewProj * vec4f(p, 1.0);
  if (c.w < 0.05) { return o; }
  let ppm = abs(frame.proj[1][1]) * frame.resolution.y * 0.5 / c.w;
  let g = aDepthAt(h, s);
  let vd = normalize(p - frame.camPos.xyz); let cs = dot(vd, frame.sunDir.xyz);
  let E0 = flSunColor(); let E = mix(vec3f(alum(E0)), E0, 0.65);
  let vis = mix(au.k1.z, 1.0, au.g1.x * flSunVisCheap(p + frame.sunDir.xyz * 0.15));
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  let amb0 = aAmb(p, 0.7, g.y);
  var f0 = vec3f(0.0); var f1 = vec3f(0.0); var two = true;
  if (cls == 1u) {
    let sv = vec2f(dot(v, R_), dot(v, U_)) * mix(mix(0.12, 0.3, stk), 0.05, form); let sl = min(length(sv), rad * mix(mix(3.0, 7.0, stk), 0.7, form));
    let ax = select(vec2f(1.0, 0.0), normalize(sv + 1e-6), sl > 1e-4);
    let A = R_ * ax.x + U_ * ax.y; let B = U_ * ax.x - R_ * ax.y; let ln = rad + sl;
    o.pos = frame.viewProj * vec4f(p + A * q.x * ln + B * q.y * rad, 1.0); o.uv = q;
    let c0 = E * aScatter(cs, g.x * 0.5, 0.6) * vis + amb0 * mix(1.0, 1.1, form);
    let c1 = E * aScatter(cs, g.x + 0.8 * form + 0.3, 0.6) * vis + amb0 * mix(vec3f(0.9), vec3f(0.62, 0.68, 0.82), form);
    // optical depth from the parcel's extinction cross-section spread over the sprite
    let tau = h.b.y / f32(${KF}) * au.k0.y * fade / (PI * rad * ln + 0.002 * sc * sc) * 2.5;
    f0 = c0; f1 = c1; o.c0.w = min(tau, mix(mix(0.6, 0.4, stk), 0.7, form)); o.c1.w = rad;
    let key = normalize(mix(frame.sunDir.xyz, normalize(frame.sunDir.xyz + vec3f(0.0, 1.2, 0.0)), form));
    let lv = normalize(vec2f(dot(key, A), dot(key, B)) + 1e-4);
    o.k = vec4f(1.0 + 0.4 * stk, lv.x, lv.y, r1.z * 50.0 + age * 0.3);
    o.up = vec2f(form, 0.0);
  } else {
    let cb = frame.viewProj * vec4f(p - v * min(au.g1.w, age), 1.0);
    let rt = rad * ppm; let rp = clamp(rt * (1.0 + 0.45 * soft), 0.8 + 0.4 * soft, 24.0);
    let mv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5;
    let ml0 = length(mv); let ax = select(vec2f(1.0, 0.0), mv / max(ml0, 1e-5), ml0 > 1e-3);
    let ml = min(ml0, frame.resolution.y * 0.03); let hl = rp + ml * 0.5;
    o.pos = c + vec4f((ax * (q.x * hl - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp) * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
    o.uv = vec2f(q.x * hl / rp, q.y);
    let stretch = pow(rp / hl, mix(0.8, 0.65, soft));
    if (cls == 0u) {
      let cov = min(1.0, rt * rt / (rp * rp) * au.k2.z * au.k0.x);
      var tw = 0.0;
      if (r2.x < 0.07) { tw = pow(saturate(sin(age * (10.0 + 20.0 * r2.y) + r2.z * 40.0)), 8.0) * au.k0.w * exp(-g.x) * vis; }
      let col = E * (aScatter(cs, g.x, 0.4) * (0.5 + 1.0 * r1.z) * vis + tw * (0.5 + 1.5 * saturate(cs)));
      let a = saturate(cov + tw * 0.6) * stretch * fade;
      f0 = col + amb0 * (0.75 + 0.5 * r2.z); two = false; o.c0.w = a; o.c1 = vec4f(0.0);
      o.k = vec4f(0.0, hl / rp - 1.0, 0.0, 0.0); o.up = vec2f(soft, 0.0);
    } else {
      let A = R_ * ax.x + U_ * ax.y; let B = U_ * ax.x - R_ * ax.y;
      let key = normalize(mix(frame.sunDir.xyz, normalize(frame.sunDir.xyz * 0.6 + vec3f(0.0, 1.0, 0.0)), form));
      let Ls = vec3f(dot(key, A), dot(key, B), -dot(key, vd));
      let sv = vis * (0.5 + 0.5 * exp(-g.x * 0.5)); let base_ = aScatter(cs, g.x * 0.6, 0.4);
      f0 = E * min(base_ * 1.25 + 0.04, 0.32) * sv * (1.0 - 0.25 * soft) + amb0 * 1.05; o.c0.w = fade * mix(1.0, stretch, mix(0.6, 1.0, soft)) * min(1.0, rt * rt / (rp * rp) * (2.0 + soft)) * (1.0 - 0.2 * soft);
      f1 = amb0 * mix(vec3f(0.85, 0.9, 1.0), vec3f(0.55, 0.62, 0.78), form) + E * base_ * mix(0.45, 0.12, form) * sv; o.c1.w = Ls.z; o.up = vec2f(soft, 0.0);
      o.k = vec4f(2.0, hl / rp - 1.0, atan2(Ls.y, Ls.x), r1.z * 40.0 + age * 6.0 * form);
    }
  }
  // the air in front is evaluated once for both colours
  EV_FOG
  return o;
}
struct ATO { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: AVO) -> ATO {
  var o: ATO; o.v = vec2f(0.0);
  if (i.k.x > 0.5 && i.k.x < 1.5) {
    let r2 = dot(i.uv, i.uv); if (r2 > 1.0) { discard; }
    let body = (1.0 - r2) * (1.0 - r2);
    let stk = (i.k.x - 1.0) * 2.5;
    let nz = textureSampleLevel(noiseTex, repeatSmp, i.uv * mix(mix(vec2f(0.05, 0.22), vec2f(0.025, 0.4), stk), vec2f(0.11), i.up.x) + i.k.w, 0.0);
    let dn = body * saturate(0.1 + 0.25 * i.up.x + 2.0 * (nz.r - 0.36) + 0.8 * (nz.g - 0.5));
    let sd = linearDepth(textureLoad(aDepth, vec2i(i.pos.xy), 0)) - 1.0 / i.pos.w;
    let a = 1.0 - exp(-dn * i.c0.a * saturate(sd / (i.c1.w + 0.01) + 0.3));
    o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, saturate(0.5 + 0.7 * dot(i.uv, i.k.yz) + (nz.g - 0.5) * 0.5 * i.up.x)) * a, a); return o;
  }
  let d = vec2f(sign(i.uv.x) * max(abs(i.uv.x) - i.k.y, 0.0), i.uv.y);
  if (i.k.x > 1.5) {
    // an uneven, rounded crumb
    let an = atan2(d.y, d.x + 1e-5) + i.k.w;
    let rr = length(d) * (1.15 + 0.18 * sin(an * 2.0) + 0.1 * sin(an * 3.0 + i.k.w * 1.7));
    let a = (1.0 - smoothstep(mix(0.7, 0.15, i.up.x), 1.0, rr)) * i.c0.a * 0.95; if (a < 0.004) { discard; }
    let n = normalize(vec3f(d, sqrt(max(1.0 - dot(d, d), 0.05))));
    let l = vec3f(cos(i.k.z), sin(i.k.z), 0.0) * sqrt(max(1.0 - i.c1.w * i.c1.w, 0.0)) + vec3f(0.0, 0.0, i.c1.w);
    let w = saturate(dot(n, l) * 0.75 + 0.4);
    o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, w) * a, a); return o;
  }
  let a = (1.0 - smoothstep(mix(0.45, 0.0, i.up.x), 1.0, length(d))) * i.c0.a; if (a < 0.004) { discard; }
  o.c = vec4f(i.c0.rgb * a, a); return o;
}
`;

const FOG_AT = `{ let ro = frame.camPos.xyz; let fv = p - ro; let fd = max(length(fv), 1e-3); let fa = flAirAt(ro, fv / fd, fd);
  o.c0 = vec4f(f0 * fa.T + fa.L, o.c0.w); if (two) { o.c1 = vec4f(f1 * fa.T + fa.L, o.c1.w); } }`;
const FOG_LOOP = `for (var fk = 0; fk < select(1, 2, two) + i32(au.g1.y); fk++) { let fc = flAir(select(f0, f1, fk == 1), p);
  if (fk == 0) { o.c0 = vec4f(fc, o.c0.w); } else { o.c1 = vec4f(fc, o.c1.w); } }`;
const FOG_OLD = `{ let T = fogTransmittance(p); let Lf = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * frame.fogColor.rgb * (1.0 - T);
  o.c0 = vec4f(f0 * T + Lf, o.c0.w); if (two) { o.c1 = vec4f(f1 * T + Lf, o.c1.w); } }`;
const head = (common, legacy) => common + `\nconst EV_LEGACY: bool = ${legacy ? 'true' : 'false'};\n`;
export const solidCode = (common, legacy) => head(common, legacy) + SOLID_HEAD + SOLID;
export const airCode = (common, legacy) =>
  head(common, legacy) +
  AIR.replace(
    'EV_FOG',
    legacy
      ? FOG_OLD
      : /fn flAirAt\(/.test(common) && /struct FlAir\s*\{\s*L: vec3f,\s*T: vec3f/.test(common)
        ? FOG_AT
        : FOG_LOOP,
  );
