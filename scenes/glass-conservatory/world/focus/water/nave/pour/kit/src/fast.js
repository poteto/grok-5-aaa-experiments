export const FAST = /* wgsl */ `
@group(0) @binding(12) var sceneT: texture_2d<f32>;
@group(0) @binding(13) var depthT: texture_depth_2d;
@group(0) @binding(14) var mirrorT: texture_2d<f32>;
@group(0) @binding(15) var foamT: texture_2d<f32>;
@group(0) @binding(16) var ripT: texture_2d<f32>;

@group(0) @binding(17) var psT: texture_2d_array<f32>;
@group(0) @binding(20) var strT: texture_3d<f32>;
@group(0) @binding(21) var grA: texture_2d<f32>;
@group(0) @binding(22) var grB: texture_2d<f32>;

fn sceneZ(uv: vec2f) -> f32 { return hostZ(textureLoad(depthT, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * F.res.xy), 0)); }
fn sceneDist(uv: vec2f) -> f32 { return sceneZ(uv) / dot(rayDir(uv), F.fwd.xyz); }
fn scene(uv: vec2f, lod: f32) -> vec3f { return textureSampleLevel(sceneT, clp, uv, lod).rgb * F.rot.w; }
fn neutral(c: vec3f, k: f32) -> vec3f { return mix(vec3f(lum(c)), c, k); }
fn rip(xz: vec2f) -> vec4f { return textureSampleLevel(ripT, clp, puv(xz), 0.0); }
fn boxHit(ro: vec3f, rd: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let a = (lo - ro) * inv; let b = (hi - ro) * inv;
  let n = min(a, b); let f = max(a, b);
  return vec2f(max(max(n.x, n.y), n.z), min(min(f.x, f.y), f.z));
}
fn behind(p: vec3f, d: vec3f, lod: f32) -> vec3f {
  var t = 0.15; var s = toScreen(p + d * t);
  for (var i = 0; i < 2; i++) {
    let gap = sceneZ(s.xy) - s.z;
    t = clamp(t + gap / max(dot(d, F.fwd.xyz), 0.3), 0.0, 3.0);
    s = toScreen(p + d * t);
  }
  let e = min(s.xy, 1.0 - s.xy);
  let ok = smoothstep(0.0, 0.06, min(e.x, e.y)) * step(0.0, s.z);
  return mix(env(d, lod + 1.0), scene(clamp(s.xy, vec2f(0.001), vec2f(0.999)), lod), ok);
}
fn gridN(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0);
  return -(k.xyy * body(p + k.xyy * e).x + k.yyx * body(p + k.yyx * e).x + k.yxy * body(p + k.yxy * e).x + k.xxx * body(p + k.xxx * e).x);
}
fn meanN(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0);
  return -(k.xyy * textureSampleLevel(flowT, clp, cuv(p + k.xyy * e), 0.0).w + k.yyx * textureSampleLevel(flowT, clp, cuv(p + k.yyx * e), 0.0).w + k.yxy * textureSampleLevel(flowT, clp, cuv(p + k.yxy * e), 0.0).w + k.xxx * textureSampleLevel(flowT, clp, cuv(p + k.xxx * e), 0.0).w);
}

fn frothL(n: vec3f, vis: f32) -> vec3f {
  return SUNC * WSUN * saturate((dot(n, SUN) + 0.4) / 1.4) * vis * 0.42 + SKYC * WSKY * (0.55 + 0.4 * n.y);
}

fn poolMask(xz: vec2f) -> f32 {
  if (F.pm0.x < 0.5) { return 1.0; }
  let shape = F.pm0.y;
  if (shape > 2.5) { return 0.0; }
  if (shape < 0.5) { return F.pm2.y; }
  let d = xz - F.pm1.xy;
  var e: f32;
  if (shape < 1.5) { e = F.pm1.z - length(d); }
  else {
    let q = vec2f(F.pm3.x * d.x + F.pm3.y * d.y, F.pm3.x * d.y - F.pm3.y * d.x);
    let k = F.pm1.zw - abs(q); e = min(k.x, k.y);
  }
  if (e <= 0.0) { return 0.0; }
  if (F.pm0.z <= 0.0) { return F.pm2.y; }
  let wob = (textureSampleLevel(noiseT, rep, vec3f(xz * 0.7, 0.37), 1.0).x - 0.5) * F.pm0.z * 0.8;
  return smoothstep(0.0, F.pm0.z, e + wob * smoothstep(0.0, F.pm0.z, e)) * F.pm2.y;
}
fn poolRefl(p: vec3f, r: vec3f, lod: f32) -> vec3f {
  var c = env(r, lod);
  if (SSR > 0.0 && HAS_MIRROR < 0.5) {
    var t = 0.25; var st = 0.3;
    for (var i = 0; i < 7; i++) {
      let q = p + r * t; let s = toScreen(q);
      if (s.z <= 0.0 || any(s.xy < vec2f(0.0)) || any(s.xy > vec2f(1.0))) { break; }
      let gap = s.z - sceneZ(s.xy);
      if (gap > 0.0 && gap < st * 2.5 + 0.3) {
        let e = min(s.xy, 1.0 - s.xy);
        c = mix(c, min(scene(s.xy, lod + 1.0), vec3f(0.8)), SSR * smoothstep(0.0, 0.1, min(e.x, e.y)) * (1.0 - 0.7 * smoothstep(0.35, 0.8, r.y)));
        break;
      }
      t += st; st *= 1.5;
    }
  }
  if (HAS_MIRROR > 0.5) {
    let m = F.mvp * vec4f(p + r * 1.2, 1.0); let n = m.xy / m.w; let uv = vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5);
    let e = min(uv, 1.0 - uv); let ok = smoothstep(0.0, 0.08, min(e.x, e.y)) * step(0.0, m.w);
    c = mix(c, min(textureSampleLevel(mirrorT, clp, uv, lod).rgb, vec3f(0.8)), ok * (1.0 - 0.7 * smoothstep(0.35, 0.8, r.y)));
  }
  let sky = mix(smoothstep(0.25, 0.8, r.y), saturate((r.y - 0.36) * 2.8), F.k22.w);
  let gap = textureSampleLevel(noiseT, rep, vec3f(r.xz / (r.y + 0.4) * 0.25, 0.3), 2.0).x;
  c = c * mix(1.0, 0.6 + 0.4 * sky, F.k22.w) + SKYC * sky * sky * (0.8 + 1.0 * smoothstep(0.35, 0.7, gap)) * F.k11.w;
  return neutral(c, 0.7);
}

fn foamTex(fl: Flow, S: f32, lod: f32, sw: bool) -> vec4f {
  var a = fl.a.xz / S; var b = fl.b.xz / S;
  if (sw) { a = a.yx + 0.37; b = b.yx + 0.37; }
  return mix(textureSampleLevel(foamT, rep, a, lod), textureSampleLevel(foamT, rep, b, lod), fl.w);
}

const NSEC = 7.0;
fn secUV(d: vec2f, k: f32, sp: f32) -> vec2f {
  let kk = k - NSEC * floor(k / NSEC);
  let a = (kk + 0.5) / NSEC * 6.2832;
  let dir = vec2f(cos(a), sin(a));
  let h = fract(kk * vec2f(0.618, 0.414) + 0.13);
  let along = dot(d, dir) - sp * (0.85 + 0.3 * h.x) * now();
  return vec2f(dot(d, vec2f(-dir.y, dir.x)), along) + h * 5.0;
}
struct Dr { a: vec2f, b: vec2f, w: f32, n: f32 };
fn driftAt(xz: vec2f, sp: f32) -> Dr {
  var o: Dr;
  let d = xz - LANDC;
  let wob = (textureSampleLevel(foamT, rep, xz * 0.6 + 0.2, 5.0).w - 0.5) * 0.5;
  let s = atan2(d.y, d.x) / 6.2832 * NSEC - 0.5 + wob;
  let k = floor(s);
  o.w = smoothstep(0.3, 0.7, fract(s));
  o.a = secUV(d, k, sp); o.b = secUV(d, k + 1.0, sp);
  o.n = inverseSqrt(o.w * o.w + (1.0 - o.w) * (1.0 - o.w));
  return o;
}
fn drTex(o: Dr, S: vec2f, lod: f32, off: f32) -> vec4f {
  return mix(textureSampleLevel(foamT, rep, o.a / S + off, lod), textureSampleLevel(foamT, rep, o.b / S + off + 0.5, lod), o.w);
}

fn foamLayer(xz: vec2f, amt0: f32, fl2: vec4f, foot: f32) -> vec3f {
  if (amt0 < 0.01) { return vec3f(0.0); }
  let sp = 0.28 * F.k14.w / 0.8;
  let wq = textureSampleLevel(foamT, rep, xz * 0.3 + 0.1, 4.0);
  let wq2 = textureSampleLevel(foamT, rep, xz * 0.3 + 0.6, 4.0);
  let xw = xz + (vec2f(wq.w, wq2.w) - 0.5) * 0.25 * u_foamS();
  let dr = driftAt(xw, sp);
  let st = mix(1.2, 1.8, u_foamS());
  let r1 = drTex(dr, vec2f(1.5, 1.5 * st), 3.0, 0.0);
  let r2 = drTex(dr, vec2f(3.2, 3.2 * st), 4.0, 0.31);
  let pn = 0.5 + ((r1.w - 0.5) * 1.3 + (r2.w - 0.5) * 1.2) * dr.n;
  let inner = smoothstep(0.6, 0.95, amt0) * 0.75;
  let raft = smoothstep(0.38, 0.68, pn);
  let amt = saturate(min(amt0, 0.72 + 0.28 * inner) * F.k2.x * mix(mix(1.0, 0.2 + 1.3 * raft, F.k23.x), 1.0, inner));
  let S = vec2f(0.62, 0.62 * mix(1.1, 1.45, u_foamS())); let lod = max(log2(foot / S.x * 1024.0), 0.0) + 0.3;
  let n = drTex(dr, S, lod, 0.11);
  let S2 = vec2f(0.3, 0.36); let lod2 = max(log2(foot / S2.x * 1024.0), 0.0) + 0.3;
  let m = drTex(dr, S2, lod2, 0.57);
  let web = 0.45 + ((n.z - 0.45) * 1.0 + (m.z - 0.45) * 0.5) * dr.n;
  let lace = 0.5 + ((n.x - 0.5) * 1.2 + (m.x - 0.5) * 0.6) * dr.n;
  let outer = 1.0 - smoothstep(0.25, 0.75, amt0);
  let cut = 1.0 - amt * 0.95 + (0.5 - lace) * 0.5;
  let soft = mix(0.16, 0.24, outer);
  let net = smoothstep(cut - soft, cut + soft, web);
  let fillc = smoothstep(0.65, 1.1, amt + (lace - 0.5) * 0.8) * 0.7;
  let cov = max(net * (0.55 + 0.45 * smoothstep(cut, cut + 0.35, web)), fillc) * (0.8 + 0.3 * m.y);
  return vec3f(saturate(cov) * mix(1.0, 0.6, outer) * smoothstep(0.02, 0.3, amt0) * smoothstep(0.03, 0.2, amt), m.y * 0.6 + n.y * 0.4, saturate((web - cut) * 2.5) * (1.0 - outer));
}

var<private> gCloudL: vec3f;
var<private> gHost: vec3f;
fn shadePool(p: vec3f, rd: vec3f, uv: vec2f, tHit: f32, jit: f32, cheap: bool) -> vec3f {
  wAt(-0.05);
  let pl = pool(p.xz); let p2 = pool2(p.xz);
  let rp = rip(p.xz);
  let foot = tHit * 2.0 * F.right.w * F.k3.w;
  let V = -rd;
  var N = normalize(vec3f(-rp.x, 1.0, -rp.y));
  let ndv0 = dot(N, V);
  if (ndv0 < 0.05) { N = normalize(N + V * (0.05 - ndv0)); }
  let w = inGrid(p);
  var vis = 1.0; var sunVis = 1.0;
  if (w > 0.0) { let l = light(p + vec3f(0, 0.03, 0)); vis = mix(1.0, l.w, w); sunVis = mix(1.0, l.w * wShadow(l.x), w); }
  let farP = smoothstep(0.7, 1.6, length(p.xz - HLAND));
  let Fr = min(wReflect(N, V, 0.1) * F.k7.w * (1.0 + 0.8 * farP), 1.0);
  var R = reflect(rd, N); R.y = abs(R.y);
  let refl = poolRefl(p, R, 0.2 + foot * mix(200.0, 80.0, farP)) * (1.0 + 0.5 * farP);
  let cw = p2.z;
  let rdT = refract(rd, normalize(mix(N, vec3f(0, 1, 0), 0.3 + 0.5 * saturate(cw * 1.5))), 1.0 / 1.333);
  var len = min((p.y - FLOORY) / max(-rdT.y, 0.05), 1.2);
  var ex = p + rdT * len;
  var suv = toScreen(ex).xy;
  let sd = sceneDist(suv);
  let hitD = length(F.cam.xyz + rayDir(suv) * sd - p);
  if (F.pm2.x > 0.0 && hitD < F.pm2.x * 2.0 + 0.05) { suv = clamp(uv + rp.xy * 0.02, vec2f(0.001), vec2f(0.999)); }
  else if (sd < tHit) { suv = uv; len = 0.05; } else if (hitD < len) { len = hitD; }
  let absb = W_MURK * F.k1.z;
  var L = vec3f(0.0); var T = vec3f(1.0);
  if (cw > 0.01 && !cheap) {
    let trust = F.k16.x;
    let reach = min(len, 0.4);
    let nS = i32(F.k18.w);
    let st = reach / f32(nS);
    let od = (p.xz - LANDC) / (length(p.xz - LANDC) + 0.05) * 0.2;
    let fl = flow(p, vec3f(od.x, 0.04, od.y), 1.4, 0.0);
    let nz = fnoiseC(fl, DSCALE * 0.7, 1.5);
    var tau = 0.0; var zc = 0.0;
    for (var i = 0; i < nS; i++) {
      let tt = st * (f32(i) + 0.5);
      let q = p + rdT * tt;
      let dep = max(POOLY - q.y, 0.0);
      let c2 = pool2(q.xz).z;
      let wg = inGrid(q);
      var a = 0.0;
      if (wg > 0.0) { a = body(q).y * wg; }
      let n2 = textureSampleLevel(noiseT, rep, (fl.a + rdT * tt) * DSCALE * 1.2, 1.2).x - 0.5;
      let haze = c2 * F.k21.y * exp(-dep / (0.05 + 0.14 * c2)) * max(0.8 + nz.x * 1.8 + n2 * 2.4, 0.0);
      var sig = wSigma(a) * F.k1.x * mix(0.3, 1.0, trust) * smoothstep(0.0, 0.4, c2) * max(1.0 + n2 * 1.5, 0.2);
      sig = max(sig, (haze * haze * 40.0 + haze * 3.0) * F.k12.y);
      tau += sig * st; zc += sig * st * dep;
    }
    zc /= max(tau, 1e-4);
    let tv = tau * max(-rdT.y, 0.5);
    let S = 0.19; let K = vec3f(0.012, 0.009, 0.011);
    let bb = sqrt(K * (K + 2.0 * S)); let ee = exp(-2.0 * bb * tv);
    let Rl = S * (1.0 - ee) / ((S + K) * (1.0 - ee) + bb * (1.0 + ee));
    let Rp = 0.513 * Rl / (1.0 - 0.475 * Rl);
    let att = 1.0 / (1.0 + zc * 4.0);
    T = exp(-absb * len - vec3f(tau));
    L = gCloudL * Rp * att * exp(-W_MURK * (0.1 + zc * 4.0) * 1.5) * mix(0.6, 1.0, vis) + (1.0 - exp(-absb * len)) * exp(-tau) * POOLC;
  } else {
    T = exp(-absb * len); L = (1.0 - T) * POOLC;
    if (cw > 0.01) { let a = 1.0 - exp(-cw * cw * 3.0 * F.k12.y); L = L * (1.0 - a) + gCloudL * a * 0.25; T *= 1.0 - a; }
  }
  var back = vec3f(0.0);
  let over = F.pm0.w;
  if (T.y > 0.02 && over < 1.0) {
    back = scene(clamp(suv, vec2f(0.001), vec2f(0.999)), 0.8 + len * 4.0);
    let cq = rip(ex.xz + SUN.xz * 0.08);
    back *= (1.0 + clamp(cq.z * 300.0, -0.4, 0.8) * F.k7.y) * F.k23.y;
  }
  var c = mix(L + T * back, refl, Fr) + wSpec(N, V, 0.05) * sunVis * F.k2.w * 0.6;
  let ringS = dot(rp.xy, normalize(V.xz + 1e-4));
  c = c * clamp(1.0 + ringS * 2.0 * F.k22.w, 0.6, 1.7) + SKYC * 0.14 * smoothstep(0.06, 0.28, ringS) * F.k22.w;
  if (over > 0.0) {
    let near = 1.0 - smoothstep(0.6, 2.2, length(p.xz - HLAND));
    let bub = saturate(1.0 - exp(-cw * cw * 4.0 * F.k12.y) ) * smoothstep(0.02, 0.3, cw);
    var h = gHost;
    if (F.pm3.z > 0.0) { h = scene(clamp(uv + rp.xy * 0.03 * near * F.pm3.z, vec2f(0.001), vec2f(0.999)), 0.0); }
    h = h * mix(1.0, clamp(1.0 + ringS * 2.0, 0.7, 1.5), near * F.pm3.z) + SKYC * 0.1 * smoothstep(0.06, 0.28, ringS) * near * F.pm3.z;
    let body2 = select(L / max(1.0 - T.y, 0.05), gCloudL * 0.3, cheap);
    h = mix(h, min(body2, gCloudL), bub * 0.8);
    c = mix(c, h, over);
  }
  {
    let dh = (p.xz + rdT.xz * 0.12) - HLAND; let rh = length(dh);
    let hn = textureSampleLevel(noiseT, rep, vec3f(dh * 0.9, now() * lrate(0.28)), 1.0) - 0.5;
    let hn2 = textureSampleLevel(noiseT, rep, vec3f(dh * 2.5 + rp.xy * 0.2, now() * lrate(0.56)), 0.5) - 0.5;
    let hal = (1.0 - smoothstep(0.25, 0.9, rh + hn.x * 0.5)) * saturate(0.75 + hn.z * 1.2 + hn2.z * 0.8);
    let hc = (SUNC * WSUN * 0.16 + SKYC * WSKY * 0.55) * vec3f(0.85, 1.0, 0.95) * F.k19.y;
    c = mix(c, hc + c * 0.3, saturate(hal * 0.75 * u_halo()));
  }
  let fm = foamLayer(p.xz, pl.y * (1.0 - 0.3 * saturate(p2.w * 1.2)), p2, foot * mix(1.9, 1.4, smoothstep(0.3, 0.65, pl.y)));
  if (fm.x > 0.002) {
    let rl = F.k23.z;
    let Nf = normalize(vec3f(-rp.x * 1.3 * rl, 1.0, -rp.y * 1.3 * rl));
    let tilt = clamp(1.0 + dot(rp.xy, -normalize(SUN.xz + 1e-4)) * 1.8 * rl, 0.6, 1.4);
    let bump = mix(1.0, 0.62 + 0.6 * fm.y, saturate(rl)) * (0.8 + 0.25 * fm.z);
    c = mix(c, frothL(Nf, mix(0.5, 1.0, sunVis)) * tilt * bump * F.k0.z * F.k19.x * vec3f(1.02, 1.0, 0.96), fm.x * 0.92);
  }
  let sk = saturate(p2.z);
  if (sk > 0.02) {
    let od = (p.xz - LANDC) / (length(p.xz - LANDC) + 0.05) * 0.5;
    let fl = flow(p, vec3f(od.x, 0.0, od.y), 0.9, 0.0);
    let q1 = fnoiseC(fl, 1.3, 0.5); let q2 = fnoiseC(fl, 3.5, 0.3);
    let nzs = q1.x * 1.3 + q1.z * 0.8 + q2.z * 0.6 + q2.x * 0.4;
    let cov = smoothstep(0.2, 0.95, sk * 1.2 + nzs * 0.7) * smoothstep(0.02, 0.25, sk) * F.k24.x;
    let Ns = normalize(vec3f(-rp.x, 1.0, -rp.y));
    let sc = (SUNC * WSUN * (0.3 + 0.25 * saturate(dot(Ns, SUN))) + SKYC * WSKY * 0.6) * (0.95 + 0.5 * q2.z + 0.3 * q1.y) * vec3f(1.05, 1.0, 0.9) * mix(0.6, 1.0, sunVis);
    c = mix(c, sc, saturate(cov) * 0.9);
  }
  return c;
}

fn churnAt(xz: vec2f) -> vec3f {
  let d = xz - HLAND; let r = length(d);
  let wob = textureSampleLevel(noiseT, rep, vec3f(d / (r + 0.05) * 0.3, 0.4), 1.0).x - 0.5;
  let R0 = 0.5 * u_churnW() * (1.0 + wob * 0.6);
  let core = pool2(xz).w;
  let m = saturate(max(1.0 - smoothstep(R0 * 0.4, R0, r), core * 0.6 * (1.0 - smoothstep(R0 * 0.8, R0 * 1.2, r))));
  if (m <= 0.0) { return vec3f(0.0); }
  let b = clamp(rip(xz).w, 0.0, 1.2);
  let heap = min(pool(xz).x, 0.1);
  let dome = m * m * (3.0 - 2.0 * m);
  let an = atan2(d.y, d.x);
  let pulse = sin(now() * 6.2832 * lrate(1.1) - r * 10.0 + wob * 8.0) * 0.5 + 0.5;
  let surge = sin(an * 3.0 + now() * 6.2832 * lrate(0.8) + wob * 5.0) * 0.5 + sin(an * 5.0 - now() * 6.2832 * lrate(1.4) + 1.3) * 0.3 + (b - 0.5) * 0.8;
  let collar = (1.0 - smoothstep(0.1, 0.38, r + wob * 0.12 - surge * 0.04)) * clamp(0.75 + 0.28 * surge + 0.3 * (pulse - 0.5), 0.4, 1.1) * u_heave();
  let h = (dome * (0.03 + 0.1 * b * (0.75 + 0.5 * pulse * u_heave())) + collar * (0.07 + 0.08 * b) + heap * 0.25 * dome) * F.k16.y;
  return vec3f(min(h, 0.3), m, b + heap * 2.0);
}
struct Ch { L0: vec3f, T0: f32, L1: vec3f, T1: f32 };
fn churn(ro: vec3f, rd: vec3f, tEnd: f32, tSplit: f32, jit: f32) -> Ch {
  var o: Ch; o.L0 = vec3f(0); o.T0 = 1.0; o.L1 = vec3f(0); o.T1 = 1.0;
  if (F.k16.y <= 0.0) { return o; }
  let bx = boxHit(ro, rd, CHLO, CHHI);
  let t0 = max(bx.x, 0.0); let t1 = min(bx.y, tEnd + 0.004);
  if (t1 <= t0) { return o; }
  let nS = CHSTEPS; let st = (t1 - t0) / f32(nS);
  let lit = SUNC * WSUN; let amb = SKYC * WSKY;
  let gain = F.k0.z * F.k19.x * 1.15;
  var t = t1; var prev = t0; var hit = false;
  for (var i = 0; i <= nS; i++) {
    let ti = t0 + st * f32(i); let p = ro + rd * ti;
    let c = churnAt(p.xz);
    let gap = p.y - POOLY - c.x;
    if (gap < 0.0 && c.y > 0.02) { t = ti; hit = true; break; }
    prev = ti;
  }
  if (!hit) { return o; }
  for (var k = 0; k < 5; k++) { let mm = 0.5 * (prev + t); let p = ro + rd * mm; if (p.y - POOLY < churnAt(p.xz).x) { t = mm; } else { prev = mm; } }
  let p = ro + rd * t;
  let c = churnAt(p.xz);
  let e = 0.04;
  let hx = churnAt(p.xz + vec2f(e, 0)).x - churnAt(p.xz - vec2f(e, 0)).x;
  let hz = churnAt(p.xz + vec2f(0, e)).x - churnAt(p.xz - vec2f(0, e)).x;
  let od = (p.xz - HLAND) / (length(p.xz - HLAND) + 0.05);
  let fl = flow(p, vec3f(od.x * 0.6, 0.3, od.y * 0.6), 1.0 / lrate(2.5), 0.0);
  let n1 = fnoiseC(fl, 3.0, 0.3); let n2 = fnoiseC(fl, 8.0, 0.0);
  let foot = t * 2.0 * F.right.w * F.k3.w;
  let ft = foamTex(fl, 0.3, max(log2(foot / 0.3 * 1024.0), 0.0), false);
  let N = normalize(vec3f(-hx, 2.0 * e * 0.9, -hz) + vec3f(n1.x, 0.0, n1.y) * 1.0 + vec3f(n2.x, 0.0, n2.y) * 0.4);
  let dens = c.y * 1.3 + (c.z - 0.5) * 0.9 * F.k21.z + n1.z * 0.9 + n1.x * 0.9 + n2.z * 0.4 + (ft.x - 0.5) * 1.0 + (ft.z - 0.45) * 0.6;
  var a = smoothstep(0.1, 0.95, dens) * smoothstep(0.03, 0.5, c.y) * 0.97;
  let Ng0 = normalize(vec3f(-hx, 2.0 * e, -hz));
  let graze = smoothstep(0.0, 0.35, dot(Ng0, -rd) + n1.x * 0.3 + n2.z * 0.2);
  a *= mix(0.35, 1.0, graze);
  if (F.pm0.x > 0.5 && F.pm0.y < 2.5) { a *= poolMask(p.xz); }
  if (t < tSplit && tSplit < 1e8) { a *= smoothstep(-0.02, 0.14, tSplit - t + n1.x * 0.15 + n1.z * 0.1); }
  let lam = saturate(dot(N, normalize(vec3f(SUN.x, SUN.y * 0.5, SUN.z))) * 1.1 + 0.2);
  let occ = saturate(0.5 + (c.z - 0.5) * 1.0 * F.k21.z + n1.z * 0.9 + n1.x * 0.5);
  let relief = 0.84 + 0.2 * ft.y + 0.15 * ft.z + n2.z * 0.3;
  var col = (lit * (0.08 + 0.8 * lam * lam * (0.4 + 0.6 * occ) + 0.1 * lam) + amb * (0.22 + 0.55 * occ)) * relief * gain;
  let hv = normalize(SUN - rd);
  col += SUNC * pow(saturate(dot(N, hv)), 30.0) * 0.3 * occ * u_wetW();
  if (t < tSplit) { o.L0 += col * a * o.T0; o.T0 *= 1.0 - a; } else { o.L1 += col * a * o.T1; o.T1 *= 1.0 - a; }
  return o;
}

struct MO { @location(0) c: vec4f, @location(1) z: vec4f, @location(2) m: vec4f };
fn stex(m: vec3f, s: f32, k: f32, off: f32) -> vec4f {
  let sy = lrate(s / k * MSCALE) / MSCALE;
  return textureSampleLevel(strT, rep, vec3f(m.x * s, m.y * sy, m.z * s) + off, 0.0) - 0.5;
}
fn reflEnv(R: vec3f, lod: f32) -> vec3f {
  var c = neutral(env(R, lod), 0.6);
  c += SKYC * 3.0 * smoothstep(0.35, 0.9, R.y) * (0.3 + lum(env(R, 2.0)) * 2.5) * F.k13.w;
  return c;
}

@fragment fn fs(@builtin(position) fc: vec4f) -> MO {
  let uv = fc.xy * F.k3.zw;
  let ro = F.cam.xyz; let rd = rayDir(uv);
  let tmax = sceneDist(uv);
  let bg = scene(uv, 0.0);
  let jit = ign(fc.xy);
  var o: MO; o.z = vec4f(min(tmax, 50.0), 0.0, 0.0, 0.0); o.m = vec4f(0.0);
  gCloudL = (SUNC * WSUN * SUN.y + SKYC * WSKY) * F.k0.z * F.k19.y;

  let sn = vec2f(textureDimensions(psT));
  let sc = textureSampleLevel(psT, clp, uv, 2, 0.0);
  var tP = -1.0; var sa = vec4f(0.0); var sb = vec4f(0.0);
  if (sc.x > 0.004) {
    let fq = uv * sn - 0.5; let q0 = vec2i(floor(fq)); let fr = fract(fq);
    var acc = vec4f(0.0); var ws = 0.0; var bacc = vec4f(0.0);
    for (var k = 0; k < 4; k++) {
      let o2 = vec2i(k & 1, k >> 1); let q = clamp(q0 + o2, vec2i(0), vec2i(sn) - 1);
      let t4 = textureLoad(psT, q, 0, 0);
      let ww = mix(1.0 - fr, fr, vec2f(o2)); let w4 = ww.x * ww.y + 1e-3;
      if (t4.w > -8.0) { acc += t4 * w4; bacc += textureLoad(psT, q, 1, 0) * w4; ws += w4; }
    }
    if (ws > 0.0) { sa = acc / ws; sb = bacc / ws; sa = vec4f(normalize(sa.xyz + 1e-6), sa.w); tP = sa.w + F.k8.w; if (tP > tmax + 0.005) { tP = -1.0; } }
  }
  var tW = -1.0; var pmask = 1.0; var tEnd = tmax;
  if (rd.y < -1e-4) {
    var t = (POOLY - ro.y) / rd.y;
    if (F.pm0.x < 0.5) {
      if (t > 0.0 && t < tmax + 0.05) {
        if (t < tmax) { tW = t; }
      }
    } else if (t > 0.0) {
      let tol = F.pm2.x / max(-rd.y, 0.1);
      if (t < tmax + tol) {
        pmask = poolMask((ro + rd * t).xz);
        if (pmask > 0.0) { tW = t; }
        if (F.pm2.x > 0.0) { tEnd = max(tmax, t); }
      }
    }
  }
  if (tP > 0.0 && tW > 0.0 && tP > tW) { tP = -1.0; }
  if (F.pm0.x > 0.5 && tP > 0.0 && tEnd > tmax && tP > tEnd) { tP = -1.0; }

  let ch = churn(ro, rd, select(tEnd, tW, tW > 0.0), select(1e9, tP + 0.14, tP > 0.0), jit);

  var col = bg;
  var alpha = 0.0;
  var fallC = vec3f(0.0); var cover = 0.0;
  var needBack = true;
  if (tP > 0.0) {
    let p = ro + rd * tP;
    wAt(max(p.y - POOLY, 0.08));
    let V = -rd;
    let chordL = (sb.x + sb.z) * F.k11.y;
    let aerM = (sb.y * sb.x + sb.w * sb.z) / max(sb.x + sb.z, 1e-5);
    cover = sc.x;
    let bi = body(p + rd * DX);
    let mv = meanVel(p);
    let vl = velAt(p);
    let v = select(vl, mix(vl, mv, 0.6), length(mv) > 0.2); let sp = length(v);
    let fd = v / max(sp, 1e-3);
    let lift = p.y - POOLY;
    let ax = fax(p.y);
    let off = p.xz - ax.xy; let rad = length(off) / ax.z;
    let trough = inTrough(p);
    let inFall = max(smoothstep(0.06, 0.22, lift) * smoothstep(0.8, 2.0, -v.y) * (1.0 - smoothstep(1.8, 2.8, rad)), trough);
    let thick = smoothstep(0.008, 0.04, chordL);
    let radial = normalize(vec3f(off.x, 0.0, off.y) + vec3f(1e-4, 0.3 * ax.z, 0.0));

    var Ng = sa.xyz;
    let g = gridN(p, DX * 1.8);
    if (dot(g, g) > 1e-6) { Ng = normalize(mix(sa.xyz, normalize(g), 0.6 * thick)); }
    let bz_ = sqrt(max(1.0 - dot(sc.zw, sc.zw), 0.0));
    let Nb = normalize(F.right.xyz * sc.z + F.up.xyz * sc.w - F.fwd.xyz * bz_);
    var Ns = normalize(mix(Nb, Ng, 0.4));
    let gm = meanN(p, CDX * 1.5);
    if (dot(gm, gm) > 1e-6) { Ns = normalize(mix(Ns, normalize(gm), mix(0.6, 0.85, trough) * inFall)); }
    Ns = normalize(mix(Ns, radial, 0.35 * inFall * (1.0 - trough) * smoothstep(0.2, 0.7, rad)));
    if (trough > 0.0) { let sl = mix(0.15, 0.9, smoothstep(-0.35, 0.05, p.x - HLIP.x)); Ns = normalize(mix(Ns, normalize(vec3f(sl, 1.0, off.y * 1.5)), 0.6 * trough)); }

    let pm = p - rd * dot(p - vec3f(ax.x, p.y, ax.y), rd) * 0.6 * inFall * (1.0 - trough);
    var m = mcoord(pm, ax);
    let s = u_tsc(); let k = u_elong();
    let strc = sc.y * F.k20.w * mix(0.6, 0.1, trough);
    var tex = 0.0; var fine = 0.0; var thr = 0.0; var rel = vec3f(0.0); var groove = 0.0;
    let T1 = normalize(cross(fd, Ns) + vec3f(1e-4));
    let T2 = normalize(cross(Ns, T1));
    if (inFall > 0.02) {
      let c0 = clumpAt(m);
      let e = 0.008 / s;
      let c1 = clumpAt(m + T1 * e);
      let c2 = clumpAt(m + vec3f(T2.x, dot(T2, fd) * 0.8, T2.z) * e * 1.5);
      rel = -(T1 * (c1 - c0) + T2 * (c2 - c0) * 0.7) * 3.0;
      let f1 = stex(m, 3.5 * s, k * 0.5, 0.2);
      let f2 = stex(m, 7.0 * s, k * 0.4, 0.7);
      let f3 = mtex(m, 10.0 * s, k, 0.6);
      let f0 = stex(m, 1.8 * s, k * 0.6, 0.45);
      fine = f1.z * 1.4 + f3.z * 1.3 + f2.x * 1.0;
      thr = f1.y * 2.2 + f1.x * 1.3 + f2.y * 1.2;
      groove = f0.y * 2.6 + f0.x * 1.6 + f1.y * 1.2 * (1.0 - trough);
      tex = c0 * 1.1 + fine * 0.25 + thr * 0.15 * u_strand();
    }
    if (inFall < 0.98) {
      let fl = flow(p, v, 0.25, 0.0);
      let n1 = fnoiseC(fl, 3.0 * s, 0.0); let n2 = fnoiseC(fl, 7.0 * s, 0.0);
      let t2 = n1.z * 2.2 + n1.x * 2.0 + n2.z * 1.2;
      tex = mix(t2, tex, inFall); fine = mix(n2.z * 1.8 + n2.x * 1.4, fine, inFall);
      rel = mix(vec3f(n1.x, 0.0, n1.y) * 2.5, rel, inFall);
      groove = mix(n1.y * 2.5 + n2.x * 1.5, groove, inFall);
      thr = mix(n2.w * 2.0, thr, inFall);
    }
    tex = (tex + strc * 0.3) * F.k0.y;

    var W = whiteAt(p, ax, aerM);
    let churnW = 1.0 - smoothstep(0.05, 0.3, lift);
    W = mix(W, 0.8, churnW);
    let thinE = 1.0 - smoothstep(0.01, 0.06, chordL);
    let lat = abs(dot(off, normalize(F.right.xz + vec2f(1e-4, 0.0)))) / (ax.z * (1.0 + u_bulk()));
    let midc = (1.0 - smoothstep(0.35, 1.1, lat)) * smoothstep(0.015, 0.05, chordL);
    W = saturate(W + u_coreW2() * (midc - 0.15) * smoothstep(0.2, 0.5, W) * (1.0 - trough));
    let th = (0.5 - W) * 2.8;
    let cw = u_crispW();
    let froth = smoothstep(th - cw, th + cw, tex);
    let deep = smoothstep(th, th + 1.2, tex);
    let bodyT = (1.0 - exp(-chordL / 0.03));
    let strands = smoothstep(0.6, 1.4, thr + fine * 0.5) * u_strand();
    let tauC = F.k15.w * u_body() * (0.5 + 0.5 * deep) * mix(0.6, 1.0, bodyT);
    let tauG = u_gapT() * (0.3 + 0.9 * bodyT) * smoothstep(0.15, 0.65, W) * (1.0 - 0.6 * trough) + strands * 0.8 * smoothstep(0.1, 0.45, W) * (1.0 - 0.6 * trough);
    let tau = mix(tauG, tauC, froth) + F.k20.x * 0.15 * bodyT * (1.0 - froth);

    let l = light(p + Ng * CDX);
    let sunVis = l.w * wShadow(l.x);
    let side = normalize(cross(Ns, fd) + vec3f(1e-4));
    let glassy = (1.0 - froth) * u_smoothG();
    var N = normalize(mix(Ns, sa.xyz, F.k9.x * mix(0.5, 0.15, glassy) * (1.0 - 0.7 * trough)) + rel * mix(0.5, 0.12, glassy) * u_reliefW() + side * groove * 0.1);
    let ndv0 = dot(N, V);
    if (ndv0 < 0.05) { N = normalize(N + V * (0.05 - ndv0)); }
    let Nc = normalize(Ns + rel * 0.8 * u_reliefW());

    let key = normalize(SUN + F.right.xyz * 0.3 * sign(dot(SUN, F.right.xyz) + 0.01) + vec3f(0, 0.3, 0) - F.fwd.xyz * 0.45);
    let rdT = refract(rd, N, 1.0 / 1.333);
    let Ts = exp(-tau);
    var L = vec3f(0.0);
    if (tau > 0.01) {
      let own = wBody(max(tau, 2.0), rdT, normalize(mix(Ns, normalize(V + vec3f(0, 0.4, 0)), 0.5)), mix(l.w, 1.0, 0.4), l.x * 0.1);
      let grid = radAt(p + rd * 0.01).rgb;
      var src = mix(grid, own, select(F.k12.w, 1.0, lum(grid) < 0.01));
      let lam = saturate(dot(Ns, key) * 0.6 + 0.48 + tex * 0.14);
      let sh = (0.52 + 0.85 * lam * lam + 0.2 * lam) * (0.85 + 0.3 * (Ns.y * 0.5 + 0.5));
      src *= mix(1.0, sh, saturate(F.k14.z));
      let lamc = dot(Nc, key) - dot(Ns, key);
      src *= clamp(1.0 + (lamc * 1.0 * u_gshade() + (deep - 0.45) * 0.45 * froth + fine * 0.12 + strc * 0.12) * u_conW(), 0.5, 1.6) * F.k0.z * F.k17.w;
      L = src * (1.0 - Ts);
    }
    var back = vec3f(0.0);
    let T = exp(-W_ABS * F.k1.y * min(chordL, 0.15) * 3.0) * Ts;
    if (Ts > 0.03) {
      let chord = clamp(chordL, 0.02, 0.15);
      let exP = p + rdT * chord;
      let Nr = normalize(mix(Ns, N, 0.6));
      let exb = normalize(rd + (Nr - V * dot(Nr, V)) * -0.6 * (0.4 + 0.6 * thick) * (1.0 - 0.6 * trough));
      var done = false;
      if (exb.y < -0.01) {
        let tw = (POOLY - exP.y) / exb.y;
        let q = exP + exb * tw; let sq = toScreen(q);
        if (F.pm0.x < 0.5) {
          if (tw > 0.0 && sq.z < sceneZ(sq.xy)) { back = shadePool(q, exb, sq.xy, length(q - ro), jit, true); done = true; }
        } else if (tw > 0.0 && sq.z < sceneZ(sq.xy) + F.pm2.x / max(-exb.y, 0.1)) {
          let mk = poolMask(q.xz);
          if (mk > 0.0) {
            gHost = behind(exP, exb, 1.0 + 1.5 * froth + 2.5 * trough);
            back = mix(gHost * (1.0 - 0.4 * trough), shadePool(q, exb, sq.xy, length(q - ro), jit, true), mk); done = true;
          }
        }
      }
      if (!done) { back = behind(exP, exb, 1.0 + 1.5 * froth + 2.5 * trough) * (1.0 - 0.4 * trough); }
      let ri = reflect(rdT, normalize(mix(-rdT, -N, 0.5)));
      let inner = neutral(env(ri, 2.5), 0.4) + SKYC * 1.2 * smoothstep(0.3, 0.8, ri.y) * F.k13.w;
      let rimI = 1.0 - smoothstep(0.3, 0.8, abs(dot(rdT, Ns)));
      back = mix(back * mix(1.0, 0.35, u_dark()) * vec3f(0.85, 1.0, 0.95), inner * 0.4, saturate(rimI * 0.35 * F.k12.z) * (1.0 - 0.7 * trough));
      back = back * ch.T1 + ch.L1;
    }
    let glass = 1.0 - froth * (1.0 - Ts);
    let Fr = min(wReflect(N, V, 0.1) * F.k6.w, mix(0.7, 0.2, trough)) * mix(0.35, u_glassR(), glass);
    let R = reflect(rd, N);
    var refl = reflEnv(R, F.k7.z + froth * 2.0 + trough * 2.0);
    refl += SKYC * 0.6 * smoothstep(0.1, 0.7, R.y) * glass * F.k20.y * (1.0 - 0.5 * trough);
    fallC = mix(L + T * back, refl, Fr);

    let sgn = sign(dot(SUN, F.right.xyz) + 0.01);
    let key2 = normalize(F.right.xyz * 0.6 * sgn + F.up.xyz * 0.5 - F.fwd.xyz * 0.75);
    let hv = normalize(key2 + V);
    let Nw = normalize(mix(Ns, N, 0.35));
    let nh = saturate(dot(Nw, hv));
    let nh2 = saturate(dot(N, hv));
    let brk = saturate(0.5 + groove * 0.5 + fine * 0.4 * froth + strc * 0.2);
    let vis = mix(0.35, 1.0, l.w);
    var spec = SUNC * (pow(nh, 10.0) * 0.10 + pow(nh, 40.0) * 0.6) * brk * (0.2 + 0.8 * froth) * F.k14.y;
    spec += SUNC * pow(nh2, 150.0) * 1.5 * mix(0.3, 1.0, glass) * F.k2.w * 0.5 * (1.0 - 0.6 * trough);
    let tg = normalize(fd - N * dot(fd, N) + vec3f(1e-4));
    let th_ = dot(tg, hv);
    let aniso = pow(saturate(1.0 - th_ * th_), 20.0) * smoothstep(0.6, 0.95, dot(N, hv));
    spec += SUNC * aniso * smoothstep(0.7, 1.6, groove) * 0.8 * mix(0.25, 1.0, glass) * F.k21.w * u_glintW();
    let gl = smoothstep(1.0, 1.5, groove + 0.4 * sin(groove * 3.0)) * smoothstep(0.3, 0.9, dot(Ns, hv) + 0.3) * (1.0 - 0.8 * trough);
    spec += (SUNC * 0.5 + SKYC * 0.8) * gl * glass * u_glintW();
    fallC += spec * vis * u_wetW() * (1.0 - 0.3 * trough);
    if (trough > 0.0) {
      let tq = vec3f(0.0, m.y, p.z);
      let r1 = mtex(tq, 2.6, 2.2, 0.31); let r2 = mtex(tq + vec3f(0.3, 0.0, r1.x * 0.1), 5.0, 3.0, 0.71);
      let rip2 = r1.x * 2.5 + r2.y * 1.5;
      fallC += (SKYC * 0.5 + SUNC * 0.15) * smoothstep(0.7, 1.3, rip2) * glass * trough * u_glintW() * 0.6;
      fallC += SKYC * 0.05 * (0.6 + rip2) * glass * trough;
    }
    let rimv = pow(1.0 - saturate(dot(normalize(mix(Ns, N, 0.5)), V)), 2.5);
    fallC += (SKYC * 0.6 + SUNC * 0.05) * rimv * glass * F.k20.y * (1.0 - 0.7 * trough);
    let mouth = (1.0 - smoothstep(MOUTH - 0.04, MOUTH + 0.1, p.x + select(0.0, (HLIP.y + 0.35 - p.y) * 0.5, MOUTH > HLIP.x - 0.2))) * step(HLIP.y, p.y) * u_mouth();
    fallC *= mix(1.0, 0.3, mouth);
    fallC *= mix(1.0, mix(0.35, 1.0, smoothstep(MOUTH - 0.12, MOUTH + 0.12, p.x)), OPENT * trough);

    let edge = 1.0 - smoothstep(0.015, 0.07, chordL);
    let tear = clamp(tex * 0.7 + thr * 0.5, -1.5, 1.3) * u_edgeW();
    let cutc = smoothstep(0.004, 0.012, chordL * exp2(tear * 1.5 * edge) * F.k9.z);
    cover = mix(min(cover * 1.5, 1.0), cutc, 0.8 * inFall * (1.0 - trough)) * smoothstep(0.0, 0.15, sc.x);
    cover = saturate(cover) * mix(1.0, smoothstep(0.03, 0.17, lift + tex * 0.04), saturate(u_heave()) * step(0.01, F.k16.y));
    needBack = cover < 0.98;
    o.z = vec4f(tP, 1.0, 1.0 - Ts, aerM);
    let s0 = toScreen(p); let s1 = toScreen(p + v * 0.01);
    o.m = vec4f((s1.xy - s0.xy) * 100.0 * mix(0.5, 1.0, froth), 1.0, 1.0);
    if (F.k3.x > 0.5) {
      if (F.k3.x < 1.5) { fallC = Ns * 0.5 + 0.5; } else if (F.k3.x < 2.5) { fallC = vec3f(W, froth, inFall); }
      else if (F.k3.x < 3.5) { fallC = vec3f(chordL * 5.0, sc.x, 0.0); } else if (F.k3.x < 4.5) { fallC = vec3f(max(0.3 + tex * 0.25, 0.0)); } else { fallC = vec3f(tau / 8.0); }
      cover = 1.0; needBack = false;
    }
  }
  let ga = textureSampleLevel(grA, clp, uv, 0.0);
  let gcov = saturate(ga.a);
  if (tW > 0.0) {
    gHost = bg;
    if (needBack && gcov < 0.98) { col = shadePool(ro + rd * tW, rd, uv, tW, jit, false); if (pmask < 1.0) { col = mix(bg, col, pmask); } }
    alpha = pmask;
    if (tP < 0.0) { o.z = vec4f(tW, 1.0, 0.0, 0.0); }
  }
  col = col * ch.T1 + ch.L1;
  alpha = alpha * ch.T1 + 1.0 - ch.T1;
  if (tP > 0.0) { col = mix(col, fallC, cover); alpha = mix(alpha, 1.0, cover); }
  if (ga.a > 1e-3) {
    let gb = textureSampleLevel(grB, clp, uv, 0.0);
    let gd = gb.x / max(gb.y, 1e-3) + F.k8.w;
    var gk = u_grainMix();
    if (tP > 0.0) { gk *= mix(1.0, 1.0 - smoothstep(0.01, 0.06, gd - tP), cover); }
    col = col * (1.0 - gcov * gk) + ga.rgb * gk;
    alpha = alpha * (1.0 - gcov * gk) + gcov * gk;
    if (gcov > 0.5 && tP < 0.0) { o.z = vec4f(gd, 1.0, gcov, 1.0); }
  }
  o.c = vec4f(col * ch.T0 + ch.L0, 1.0);
  if (F.pm3.w > 0.5) { o.c.a = saturate(alpha * ch.T0 + 1.0 - ch.T0); }
  return o;
}`;
