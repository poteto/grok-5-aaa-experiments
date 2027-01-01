const f = (x) => (+x).toFixed(5),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const LU = `struct LU { eye: vec4f, f: vec4f, r: vec4f, u: vec4f, me: vec4f, mf: vec4f, mr: vec4f, mu: vec4f, res: vec4f, k: vec4f, k2: vec4f, k3: vec4f, fl: vec4f, fc: vec4f };`;

export function code({ R, F, FW, S, beams, flame }) {
  const B = [0, 1, 2, 3, 4].map((i) => `@group(1) @binding(${i})`);
  const stall = R.W.stall(R.H, B)
    .replace(/u\.res\.z/g, '0.0')
    .replace(/u\.res\.w/g, '2.0');
  const fb = [0, 1, 2].map((i) => `@group(2) @binding(${i})`);
  const ext = flame.n.map((x) => x * flame.cell);
  return /* wgsl */ `
${LU}
@group(0) @binding(0) var<uniform> U: LU;
@group(0) @binding(1) var tS: texture_2d_array<f32>;
@group(0) @binding(2) var tZ: texture_depth_2d;
@group(0) @binding(3) var tC: texture_2d<f32>;
@group(0) @binding(4) var sClamp: sampler;
@group(0) @binding(5) var tFl: texture_3d<f32>;
@group(0) @binding(6) var tAlb: texture_3d<f32>;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
${stall}
${FW.decl(fb)}
@group(2) @binding(3) var gfD: texture_2d_array<f32>;
${FW.readWGSL(F.H, F.L)}
${FW.depthWGSL(F.H)}
${FW.CURVE}

@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0, 1); }
fn rayAt(uv: vec2f) -> vec3f { let nd = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - U.k3.zw; return U.f.xyz + U.r.xyz * (nd.x * U.f.w * U.r.w) + U.u.xyz * (nd.y * U.f.w); }
fn toUV(p: vec3f) -> vec3f { let w = p - U.eye.xyz; let z = dot(w, U.f.xyz); let nd = vec2f(dot(w, U.r.xyz) / (U.f.w * U.r.w), dot(w, U.u.xyz) / U.f.w) / max(z, 1e-3) + U.k3.zw; return vec3f(nd.x * 0.5 + 0.5, 0.5 - nd.y * 0.5, z); }
fn depthAt(uv: vec2f) -> f32 { let z = textureLoad(tZ, clamp(vec2i(uv * U.res.xy), vec2i(0), vec2i(U.res.xy) - 1), 0); return select(80.0, 0.05 / max(z, 1e-7), z > 0.0); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

struct Sf { ok: bool, alb: vec3f, f0: vec3f, n: vec3f, r: f32, coat: f32, rc: f32, cav: f32, wet: bool, an: f32 };
const SW = ${S.w}.0; const SH = ${S.h}.0;
fn mapZ(c: vec4f) -> f32 { let q = round(c.x * 255.0) + round(c.y * 255.0) * 256.0; return select(-100.0, (exp2(q / 65535.0 * 11.0) - 1.0) / 20.0, q > 0.5); }
fn surf(p: vec3f) -> Sf {
  var s: Sf; s.ok = false; s.n = vec3f(0, 1, 0);
  let w = p - U.me.xyz; let z = dot(w, U.mf.xyz); if (z <= 0.05) { return s; }
  let nd = vec2f(dot(w, U.mr.xyz) / (U.mf.w * 1.7777778), dot(w, U.mu.xyz) / U.mf.w) / z;
  let g = vec2f(nd.x * 0.5 + 0.5, 0.5 - nd.y * 0.5) * vec2f(SW, SH);
  if (any(g < vec2f(0)) || any(g >= vec2f(SW, SH))) { return s; }
  let L = i32(U.me.w) * 4; let c0 = vec2i(g);
  var best = c0; var D = textureLoad(tS, c0, L + 3, 0); var be = abs(mapZ(D) - z);
  if (be > 0.008 * z) { for (var k = 0; k < 4; k++) { let o = vec2i(select(-1, 1, (k & 1) == 1), select(-1, 1, k > 1)); let c = clamp(c0 + o, vec2i(0), vec2i(${S.w - 1}, ${S.h - 1}));
    let E = textureLoad(tS, c, L + 3, 0); let e = abs(mapZ(E) - z); if (e < be) { be = e; best = c; D = E; } } }
  if (be > 0.025 * z + 0.015) { return s; }
  let A = textureLoad(tS, best, L, 0); let Bc = textureLoad(tS, best, L + 1, 0); let C = textureLoad(tS, best, L + 2, 0);
  s.ok = true; s.alb = A.rgb * A.rgb; s.coat = A.a; s.f0 = Bc.rgb * Bc.rgb; s.r = max(Bc.a, 0.05); s.n = normalize(C.rgb * 2.0 - 1.0 + 1e-5); s.rc = max(C.a, 0.05); s.cav = D.z;
  let fl = u32(round(D.w * 255.0)); s.wet = fl >= 128u; s.an = f32(fl & 127u) / 127.0;
  return s; }

//
const FL_LO = ${v3(flame.lo)}; const FL_EXT = ${v3(ext)};
//
fn flameAlong(o: vec3f, d: vec3f, tmax: f32, w: f32, steps: i32, j: f32) -> vec3f {
  let inv = 1.0 / select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
  let a = (FL_LO - o) * inv; let b = (FL_LO + FL_EXT - o) * inv;
  let lo = min(a, b); let hi = max(a, b); let t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)); let t1 = min(min(hi.x, hi.y), min(hi.z, tmax));
  if (t1 <= t0) { return vec3f(0); }
  let dt = (t1 - t0) / f32(steps); var c = vec3f(0);
  for (var i = 0; i < steps; i++) { let t = t0 + (f32(i) + j) * dt; let q = (o + d * t - FL_LO) / FL_EXT;
    let lod = clamp(log2(max(w * t / ${f(flame.cell)}, 1.0)), 0.0, 3.0);
    let em = textureSampleLevel(tFl, sClamp, q, lod).r;
    c += mix(${v3(flame.cool)}, ${v3(flame.hot)}, sat(sqrt(em * 3.0))) * em; }
  return c * (dt * U.fl.x); }
fn att(l: vec3f, d2: f32, r: f32) -> f32 { return mix(1.0, gfU.m.y, smoothstep(0.0, 0.8, -l.y)) * mix(1.0, gfU.m.z, smoothstep(0.0, 0.8, l.y)) / (d2 + r * r); }
//
fn flameVis(p: vec3f, n: vec3f, g: GfL, o: i32) -> vec2f { var s = 0.0; var ws = 0.0; let q = p + n * 0.015;
  for (var a = o; a < 16; a += 4) { let A = gfU.l[a * 2]; let I = gfLum(gfU.l[a * 2 + 1].rgb) * 4.0 * gfU.m.w; if (I <= 1e-5) { continue; }
    let dv = A.xyz - p; let d2 = dot(dv, dv); let e = I * att(dv * inverseSqrt(max(d2, 1e-8)), d2, A.w);
    s += e * gfRay(a, gfU.a[a].xyz, q, 0.02); ws += e; }
  let far = gfFar(p);
  return vec2f(gfCurve(ws * far * 0.8 + gfLum(g.B / max(g.k, 0.05))) * far, s / max(ws, 1e-6)); }
fn albAt(p: vec3f) -> vec3f { let c = textureSampleLevel(tAlb, sClamp, grFUV(p), 0.0).rgb; return c * c; }
//
fn fireAtHit(h: vec3f, d: vec3f, n: vec3f) -> vec3f {
  let g = gfGet(h, n); if (g.k <= 0.0) { return vec3f(0); }
  return albAt(h + d * GR_FC * 0.5) / GR_PI * (g.E * (gfLobe(dot(n, g.l), g.s) * g.k) + g.B * 0.5); }
fn fieldN(h: vec3f, d: vec3f) -> vec3f { let q = grFUV(h); let s = vec3f(GR_FC) / GR_FEXT;
  let g = vec3f(textureSampleLevel(grField, sClamp, q + vec3f(s.x, 0, 0), 0.0).a - textureSampleLevel(grField, sClamp, q - vec3f(s.x, 0, 0), 0.0).a,
    textureSampleLevel(grField, sClamp, q + vec3f(0, s.y, 0), 0.0).a - textureSampleLevel(grField, sClamp, q - vec3f(0, s.y, 0), 0.0).a,
    textureSampleLevel(grField, sClamp, q + vec3f(0, 0, s.z), 0.0).a - textureSampleLevel(grField, sClamp, q - vec3f(0, 0, s.z), 0.0).a);
  return select(-d, normalize(g), dot(g, g) > 1e-6); }

//
fn walk(o: vec3f, d: vec3f, n: vec3f, tmax: f32, j: f32, near: f32) -> vec2f {
  if (near > 0.0) { var t = 0.015 + 0.02 * j; var prev = 0.0;
    for (var i = 0; i < 16; i++) { let q = toUV(o + d * t); if (q.z < 0.05 || any(q.xy < vec2f(0)) || any(q.xy > vec2f(1))) { break; }
      let z = depthAt(q.xy); let dz = q.z - z;
      if (dz > 0.004 * z + 0.005 && dz < 0.08 + (t - prev) + 0.02 * z) { var a = prev; var b = t;
        for (var k = 0; k < 4; k++) { let m = 0.5 * (a + b); let r = toUV(o + d * m); if (r.z > depthAt(r.xy)) { b = m; } else { a = m; } }
        return vec2f(b, 1.0); }
      prev = t; t = t * 1.3 + 0.015; if (t > near) { break; } } }
  if (!grInF(o)) { return vec2f(-1.0); }
  return vec2f(grMarch(o, d, n, tmax, 28), 0.0); }
fn seen(h: vec3f, blur: f32) -> vec4f { let q = toUV(h); if (q.z < 0.05 || any(q.xy < vec2f(0)) || any(q.xy > vec2f(1))) { return vec4f(0); }
  let z = depthAt(q.xy); let e = abs(z - q.z); let edge = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
  let w = (1.0 - smoothstep(0.1, 0.3 + 0.05 * z, e)) * smoothstep(0.0, 0.08, edge);
  if (w <= 0.0) { return vec4f(0); }
  let o = vec2f(blur * 0.5, blur) / max(z, 0.3) / U.f.w * 0.5;
  let c = textureSampleLevel(tC, sClamp, q.xy, 0.0).rgb * 0.4 + (textureSampleLevel(tC, sClamp, q.xy + o, 0.0).rgb + textureSampleLevel(tC, sClamp, q.xy - o, 0.0).rgb) * 0.3;
  return vec4f(min(c, vec3f(10.0)) / U.k.w, w); }

//
fn clusters(p: vec3f, n: vec3f, v: vec3f, a: vec2f, step: i32, o0: i32) -> array<vec3f, 2> {
  var o = array<vec3f, 2>(vec3f(0), vec3f(0));
  for (var k = o0; k < 16; k += step) { let A = gfU.l[k * 2]; let I = gfU.l[k * 2 + 1].rgb * (f32(step) * gfU.m.w); if (I.g <= 1e-5) { continue; }
    let dv = A.xyz - p; let d2 = max(dot(dv, dv), 1e-4); let dl = sqrt(d2); let l = dv / dl; let rad = max(A.w, 0.04 * sqrt(f32(step)));
    let w = grSpot(l, min(rad / dl, 0.5), n, v, a); let E = I * att(l, d2, rad); o[0] += E * w.x; o[1] += E * w.y; }
  return o; }

struct Two { @location(0) a: vec4f, @location(1) b: vec4f };

@fragment fn ftrace(@builtin(position) fc: vec4f) -> Two {
  var o: Two; o.a = vec4f(0); o.b = vec4f(0);
  let uv = fc.xy / U.res.zw; let z = depthAt(uv); o.b.a = z; if (z > 40.0) { return o; }
  let ray = rayAt(uv); let p = U.eye.xyz + ray * z; let v = -normalize(ray);
  let s = surf(p); if (!s.ok) { return o; }
  if (U.fl.w > 1.5) { o.a = vec4f(select(s.n * 0.5 + 0.5, vec3f(s.coat, s.r, lum(s.f0)), U.fl.w > 2.5) * 0.3, 1); return o; }
  var n = s.n; if (dot(n, v) < 0.03) { n = normalize(n + v * (0.05 - dot(n, v))); }
  let nv = max(dot(n, v), 0.03); let j = ign(fc.xy); let j2 = ign(fc.yx + 17.0);
  let fire = gfOn();
  let cf0 = select(0.04, 0.025, s.wet);
  let wc = grBRDF(vec3f(cf0), s.rc, nv) * s.coat;
  let wb = grBRDF(s.f0, s.r, nv) * (1.0 - wc.g) * mix(1.0, grU.q4.x, smoothstep(0.45, 0.8, s.r) * (1.0 - smoothstep(0.06, 0.15, lum(s.f0))));
  let leadC = s.coat > 0.05 && s.rc < s.r && lum(wb) < 0.15;
  let W = select(wb, wc, leadC) * s.cav; let r = select(s.r, s.rc, leadC); let a = r * r;
  let lw = grLive(p, cf0, s.coat);
  let org = p + n * (0.004 + 0.002 * z);
  let d0 = reflect(-v, n);
  var g: GfL; if (fire) { g = gfGet(p, n); }
  let near = fire && gfFar(p) > 0.0;
  let glossy = lum(W) > 0.02 && r < 0.55; let ph4 = (i32(fc.x) & 1) + 2 * (i32(fc.y) & 1);
  var c = vec3f(0); var hit = 0.0;
  if ((glossy && near) || lw > 0.01) {
    let P = grPick(p);
    var T = normalize(cross(d0, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(d0.y) > 0.95))); var Bt = cross(d0, T);
    var sp = vec2f(a * 1.2);
    if (s.an > 0.05 && !leadC && abs(n.y) < 0.7) { let up = vec3f(0, 1, 0); let t2 = up - d0 * dot(up, d0); if (dot(t2, t2) > 1e-3) { T = normalize(t2); Bt = cross(d0, T); sp = vec2f(min(0.6, a * 1.2 * (1.0 + 2.0 * s.an)), a * 1.2 * (1.0 - 0.6 * s.an)); } }
    //
    if (s.wet) { sp = vec2f(a * 0.6, a * 2.4 + 0.01); }
    let nr = i32(U.k2.z);
    var env = vec3f(0); var fl = vec3f(0); var fm = vec3f(0);
    for (var i = 0; i < nr; i++) {
      let u1 = (f32(i) + j) / f32(nr); let u2 = fract(j2 + f32(i) * 0.618034); let rr = sqrt(u1) * 1.1; let ph = u2 * 6.2832;
      var d = normalize(d0 + T * (cos(ph) * rr * sp.x) + Bt * (sin(ph) * rr * sp.y)); d = normalize(d + n * max(0.02 - dot(d, n), 0.0));
      var H = vec2f(-1.0, 0.0);
      if (s.wet) { H = walk(org, d, n, 10.0, j, 2.5); } else if (grInF(org)) { H.x = grMarch(org, d, n, 5.0, 18); }
      let lr = r * 0.75;
      var e = vec3f(0); var fe = vec3f(0);
      if (H.x < 0.0) { if (lw > 0.01) { let k = i32(P.x); e = grTap(k, grPar(k, org, d, 3).xyz, lr); } }
      else { let h = org + d * H.x;
        var sw = 0.0;
        if (lw > 0.01) { let S2 = seen(h, a * H.x * 0.5); sw = S2.w;
          if (sw < 0.99) { let sc = sqrt(clamp(H.x / max(distance(h, grU.pr[i32(P.x)].xyz), 0.3), 0.15, 2.0)); e = grSeen(h, d, lr * sc, 2.5 * a * H.x, P); }
          e = mix(e, S2.rgb, sw); }
        if (near && sw < 0.99) { fe = fireAtHit(h, d, fieldN(h, d)) * (1.0 - sw * lw); } }
      env += e; fl += fe;
      if (near && r < 0.4) { fm += flameAlong(org, d, select(20.0, H.x + 0.1, H.x > 0.0), max(a * 1.2, 0.02), 8, j); }
    }
    env /= f32(nr); fl /= f32(nr); fm /= f32(nr);
    c = env * wc * (s.cav * lw * U.fc.x);
    if (near) {
      let kv = flameVis(p, n, g, ph4);
      grFr = vec2f(0); grAn = vec4f(0, 1, 0, select(0.0, s.an, abs(n.y) < 0.7));
      let X = clusters(p, n, v, vec2f(max(s.r * s.r, 0.01), max(s.rc * s.rc, 0.01)), 4, ph4);
      grAn = vec4f(0);
      let lead = select(X[0], X[1], leadC); let other = select(X[1] * wc, X[0] * wb, leadC) * s.cav;
      //
      let sharp = 1.0 - smoothstep(0.12, 0.4, r);
      let m = mix(lead, fm * U.fl.y, sharp) * W;
      c += ((m + other) * (kv.x * kv.y * U.fl.z)) + fl * W * U.fc.y;
    }
    hit = 1.0;
  } else if (near && lum(wb + wc) > 0.03) {
    grFr = vec2f(0); grAn = vec4f(0);
    let X = clusters(p, n, v, vec2f(max(s.r * s.r, 0.02), max(s.rc * s.rc, 0.02)), 4, ph4);
    let m = (X[0] * wb + X[1] * wc) * s.cav;
    if (lum(m) > 2e-3) { let kv = flameVis(p, n, g, ph4); c = m * (kv.x * kv.y * U.fl.z); }
    hit = 1.0;
  }
  o.a = vec4f(min(c, vec3f(20.0)), hit);
  //
  if (fire && U.k.y > 0.0 && lum(s.alb) > 0.02 && g.k > 0.0 && grInF(org)) {
    let T = normalize(cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.95))); let Bt = cross(n, T);
    let nb = i32(U.k2.w); var acc = vec3f(0); let o2 = org + n * 0.03;
    for (var i = 0; i < nb; i++) { let u1 = (f32(i) + j) / f32(nb) * 0.95; let ph = fract(j2 + f32(i) * 0.618034) * 6.2832; let rr = sqrt(u1);
      let d = T * (cos(ph) * rr) + Bt * (sin(ph) * rr) + n * sqrt(1.0 - u1);
      let t = grMarch(o2, d, n, 2.5, 12);
      if (t > 0.0) { let h = o2 + d * t; acc += fireAtHit(h, d, fieldN(h, d)); } }
    o.b = vec4f(acc / f32(nb) * s.alb * U.k.y, z);
  }
  return o; }

//
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566 * pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5)); }
fn beam(k: i32, p: vec3f, d: vec3f) -> vec3f {
  let L = grU.L[k]; let dv = L.p.xyz - p; let d2 = dot(dv, dv); let l = dv * inverseSqrt(max(d2, 1e-6));
  let x = sat((-dot(l, L.d.xyz) - L.d.w) / max(L.x.x - L.d.w, 1e-4)); if (x <= 0.0) { return vec3f(0); }
  return L.I.rgb * (x * x * (3.0 - 2.0 * x) / (d2 + 0.25) * grVis(k, p) * hg(dot(d, l), 0.4)); }
fn drift(p: vec3f) -> f32 { let q = p * 3.0 + vec3f(0.1, -0.35, 0.05) * U.u.w; return 0.75 + 0.3 * sin(q.x * 1.7 + sin(q.y * 1.3 + q.z)) * sin(q.z * 1.9 + sin(q.x * 1.1 + q.y * 1.2)) + 0.12 * sin(q.y * 4.1 + q.x * 3.3 - q.z * 2.7); }
@fragment fn fair(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / (U.res.zw * 0.5); let z = depthAt(uv); let ray = rayAt(uv); let rl = length(ray); let d = ray / rl;
  let T = min(z * rl, 12.0); let j = ign(fc.xy); var c = vec3f(0);
  let inv = 1.0 / select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
  let a = (vec3f(-6.2, 0.0, -9.4) - U.eye.xyz) * inv; let b = (vec3f(2.0, 2.9, -1.5) - U.eye.xyz) * inv; let lo = min(a, b); let hi = max(a, b);
  let t0 = max(max(lo.x, lo.y), max(lo.z, 0.4)); let t1 = min(min(hi.x, hi.y), min(hi.z, T));
  if (t1 > t0 && U.k.z > 0.0) { let N = i32(U.k.x); let dt = (t1 - t0) / f32(N); var s = vec3f(0);
    for (var i = 0; i < N; i++) { let p = U.eye.xyz + d * (t0 + (f32(i) + j) * dt); var e = vec3f(0);
      ${beams.map(([k, w]) => `e += beam(${k}, p, d) * ${f(w)};`).join(' ')}
      s += e * drift(p); }
    c += s * (dt * U.k.z); }
  if (gfOn() && U.k2.x > 0.0) {
    //
    let m = gfU.c.xyz - U.eye.xyz; let tc = dot(m, d); let h = max(length(m - d * tc), 0.3);
    let a0 = atan((0.2 - tc) / h); let a1 = atan((min(T, tc + 5.0) - tc) / h);
    if (a1 > a0) { let N = i32(U.k2.y); var s = vec3f(0);
      for (var i = 0; i < N; i++) { let an = mix(a0, a1, (f32(i) + j) / f32(N)); let t = tc + h * tan(an); let p = U.eye.xyz + d * t; let pdf = h / ((a1 - a0) * (h * h + (t - tc) * (t - tc)));
        var e = vec3f(0); var un = 0.0;
        for (var k = i % 4; k < 16; k += 4) { let A = gfU.l[k * 2]; let I = gfU.l[k * 2 + 1].rgb * (4.0 * gfU.m.w); if (I.g <= 1e-5) { continue; }
          let dv = A.xyz - p; let d2 = dot(dv, dv); let l = dv * inverseSqrt(d2 + 1e-6);
          let at = mix(1.0, max(gfU.m.y, 0.5), smoothstep(0.0, 0.8, -l.y)) / (d2 + 0.15);
          un += gfLum(I) * at; e += I * (at * gfRay(k, gfU.a[k].xyz, p, 0.0) * hg(dot(d, l), 0.3)); }
        s += e * (gfCurve(un) * drift(p) * gfFar(p) / pdf); }
      c += s / f32(N) * U.k2.x; } }
  return vec4f(min(c, vec3f(10.0)), z); }
`;
}

export const POST = /* wgsl */ `
${LU}
@group(0) @binding(0) var<uniform> U: LU;
@group(0) @binding(1) var tA: texture_2d<f32>;
@group(0) @binding(2) var tB: texture_2d<f32>;
@group(0) @binding(3) var tV: texture_2d<f32>;
@group(0) @binding(4) var tZ: texture_depth_2d;
@group(0) @binding(5) var tC: texture_2d<f32>;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0, 1); }
struct Two { @location(0) a: vec4f, @location(1) b: vec4f };
//
@fragment fn fblur(@builtin(position) fc: vec4f) -> Two {
  let c = vec2i(fc.xy); let hi = vec2i(U.res.zw) - 1; let b0 = textureLoad(tB, c, 0); let a0 = textureLoad(tA, c, 0); let z = b0.a;
  var sa = vec3f(0); var wa = 0.0; var sb = vec3f(0); var wb = 0.0;
  if (a0.a > 0.0) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q1 = clamp(c + vec2i(x, y), vec2i(0), hi); let A = textureLoad(tA, q1, 0); let z1 = textureLoad(tB, q1, 0).a;
      let k1 = exp(-abs(z1 - z) / (0.015 * z + 0.005)) * exp(-f32(x * x + y * y) / 1.5) * A.a; sa += A.rgb * k1; wa += k1; } } }
  if (U.fl.x > 0.0) { for (var i = 0; i < 16; i++) { let an = f32(i) * 2.39996; let rr = sqrt((f32(i) + 0.5) / 16.0) * 7.0; let q = clamp(c + vec2i(round(vec2f(cos(an), sin(an)) * rr)), vec2i(0), hi); let B = textureLoad(tB, q, 0);
    let k2 = exp(-abs(B.a - z) / (0.015 * z + 0.005)) * exp(-rr * rr / 40.0); sb += B.rgb * k2; wb += k2; } }
  var o: Two; o.a = vec4f(sa / max(wa, 1e-4), a0.a); o.b = vec4f(sb / max(wb, 1e-4), z); return o; }
@fragment fn fcomp(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy); let c0 = textureLoad(tC, px, 0); let zz = textureLoad(tZ, px, 0); let z = select(80.0, 0.05 / max(zz, 1e-7), zz > 0.0);
  let g = fc.xy / U.res.xy * U.res.zw - 0.5; let b = vec2i(floor(g)); let fr = g - floor(g); let hi = vec2i(U.res.zw) - 1;
  var s = vec3f(0); var ws = 0.0; var v = vec3f(0); var wv = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let q = clamp(b + o, vec2i(0), hi); let w2 = select(1.0 - fr, fr, o == vec2i(1)); let w0 = w2.x * w2.y + 1e-3;
    let B = textureLoad(tB, q, 0); let w = w0 * (exp(-abs(B.a - z) / (0.02 * z + 0.01)) + 1e-3); s += (textureLoad(tA, q, 0).rgb + B.rgb) * w; ws += w; }
  let g2 = fc.xy / U.res.xy * U.res.zw * 0.5 - 0.5; let b2 = vec2i(floor(g2)); let f2 = g2 - floor(g2); let h2 = vec2i(textureDimensions(tV)) - 1;
  for (var y = -1; y <= 2; y++) { for (var x = -1; x <= 2; x++) { let q = clamp(b2 + vec2i(x, y), vec2i(0), h2); let V = textureLoad(tV, q, 0); let dd = vec2f(f32(x), f32(y)) - f2;
    let w = exp(-dot(dd, dd) / 1.6) * (exp(-abs(V.a - z) / (0.15 * z + 0.05)) + 0.05); v += V.rgb * w; wv += w; } }
  let add = (s / ws + v / wv) * U.k.w;
  if (U.fl.w > 0.5) { return vec4f(add, c0.a); }
  return vec4f(c0.rgb + add, c0.a); }
`;
