export const FILM_LOOK = {
  filmAmt: 1.0,
  filmDark: 0.72,
  filmRich: 0.45,
  filmSheen: 1.3,
  filmRough: 0.22,
  filmPool: 1.0,
  filmRun: 1.4,
  filmGaps: 0.7,
  filmBend: 1.0,
  filmTint: 1.0,
  filmGloss: 1.5,
  filmRipple: 1.0,
  filmSpeed: 1.0,
  filmScale: 1.8,
  filmFoam: 1.0,
  filmChurn: 0.8,
  filmLife: 1.0,
  filmWhite: 1.0,
  filmSky: 1.3,
  filmDetail: 0.2,
  filmWet: 1.0,
  filmDebug: 0,
  filmFacet: 1.0,
  filmTravel: 1.0,
  filmSilver: 1.0,
  filmStone: 1.0,
  filmX1: 1.0,
  filmX2: 1.0,
};
const KN = Object.keys(FILM_LOOK);
const NV = Math.ceil(KN.length / 4);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const WGSL = /* wgsl */ `
struct FU { t: vec4f, g: vec4f, g2: vec4f, k: array<vec4f, ${NV}> };
//
@group(2) @binding(0) var<uniform> fu: FU;
@group(2) @binding(1) var<storage, read> FD: array<vec4f>;
${KN.map((k, i) => `fn K_${k.slice(4)}() -> f32 { return fu.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct FCell { o: i32, n: i32, f: vec2f };
fn fcell(xz: vec2f) -> FCell {
  let n = vec2i(fu.g2.xy);
  let q = clamp((xz - fu.g.xy) / fu.g.z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let c = vec2i(q);
  return FCell((c.x + c.y * n.x) * 4, n.x * 4, q - vec2f(c));
}
fn fat(c: FCell, k: i32) -> vec4f { let o = c.o + k; return mix(mix(FD[o], FD[o + 4], c.f.x), mix(FD[o + c.n], FD[o + c.n + 4], c.f.x), c.f.y); }
fn fun(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
fn fpos(px: vec2i) -> vec3f {
  let q = clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1);
  return worldFromDepth((vec2f(q) + 0.5) * frame.resolution.zw, max(textureLoad(sceneDepthCopy, q, 0), 1e-7));
}
fn famb() -> vec3f { let a = ambientDiffuse(vec3f(0.0, 1.0, 0.0)); return mix(vec3f(luminance(a)), a, 0.5); }
fn fsky(r: vec3f, rough: f32) -> vec3f {
  var c = envRadiance(normalize(vec3f(r.x, max(r.y, 0.04), r.z)), rough) * frame.keyColor.w;
  c = mix(vec3f(luminance(c)), c, 0.7) * mix(0.35, 1.0, smoothstep(-0.35, 0.12, r.y));
  return c / (1.0 + luminance(c) / (3.0 * frame.ev3.z)) * K_Sky();
}
//
fn fframe(p: vec3f, ax: vec2f, sg: f32) -> vec2f { return vec2f(dot(p.xz, vec2f(-ax.y, ax.x)), dot(p.xz, ax) * sg - p.y); }
fn fpat2(q: vec2f, s: f32) -> vec4f {
  let a = texNoise(vec2f(q.x * 0.8, q.y * 0.12) / s).r;
  let b = texNoise(vec2f(q.x * 1.2, q.y * 0.14) / s + 0.37).r;
  let rq = vec2f(q.x * 0.6, q.y * 0.4) / s + 0.61 + (a - 0.5) * 0.2;
  let r = texNoise(rq).r; let r2 = texNoise(rq + vec2f(0.0, 0.03)).r;
  return vec4f((a - 0.5) * 4.0, (r - 0.5) * 4.0, (b - 0.5) * 4.0, (r2 - r) * 16.0);
}

fn flum(px: vec2i) -> f32 { return luminance(textureLoad(sceneColorCopy, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0).rgb); }
//
fn fsilver(r: vec3f, rough: f32, amb: vec3f) -> vec3f {
  let c = fsky(r, rough);
  let La = max(luminance(amb), 1e-4);
  let l = clamp(luminance(c) / La, 0.6, 4.0);
  return mix(vec3f(luminance(c)), c, 0.35) / max(luminance(c), 1e-4) * La * (0.9 + 0.7 * l) * vec3f(0.9, 0.97, 1.08);
}
//
//
fn frill(q: vec2f, sp: f32, t: f32, spd: f32, seed: f32, pxw: f32) -> vec4f {
  let sway = (texNoise(vec2f(q.x * 0.015, q.y * 0.012) + seed).r - 0.5) * sp * 3.0;
  let u = (q.x + sway) / sp;
  let id = floor(u);
  let h = hash22(vec2f(id, seed * 91.0));
  let h2 = hash22(vec2f(id + 17.0, seed * 53.0 + 3.0));
  let wig = sin(q.y * (0.35 + 0.35 * h.x) + h.y * 6.28) * 0.12 + sin(q.y * 1.3 + h2.x * 6.28) * 0.04;
  let ctr = 0.5 + (h.x - 0.5) * 0.3 + wig;
  let x = (u - id - ctr) * sp;
  //
  let len = (4.5 + 4.5 * h2.y) * sp / 1.8;
  let v = spd * (0.75 + 0.5 * h.y);
  let s = (q.y - t * v) / len + h2.x * 7.0;
  let seg = floor(s); let f = s - seg;
  let hs = hash12(vec2f(seg, id + seed * 31.0));
  let pulse = smoothstep(0.0, 0.78, f) * (1.0 - smoothstep(0.8, 0.93, f)) * smoothstep(0.1, 0.45, hs) * (0.7 + 0.5 * hs);
  let hw0 = sp * (0.08 + 0.1 * h2.x); let hw = max(hw0 * (0.8 + 0.6 * pulse), pxw * 0.8);
  let lane = (1.0 - smoothstep(hw * 0.5, hw + pxw * 0.6, abs(x))) * min(1.0, hw0 * 2.0 / max(pxw, 1e-3) + 0.4);
  //
  let seg2 = smoothstep(0.33, 0.47, texNoise(vec2f(id * 0.137 + seed, q.y * 0.008)).r);
  return vec4f(lane * seg2, pulse, clamp(x / hw, -1.0, 1.0), h.y);
}

@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let uv = fc.xy * frame.resolution.zw;
  let dep = textureLoad(sceneDepthCopy, px, 0);
  if (dep <= 0.0) { discard; }
  let p = worldFromDepth(uv, dep);
  let gq = (p.xz - fu.g.xy) / fu.g.z;
  if (any(gq < vec2f(1.0)) || any(gq > fu.g2.xy - 1.0)) { discard; }
  let C = fcell(p.xz);
  let A = fat(C, 0);
  if (A.y < 0.01) { discard; }
  let t = fu.t.x;
  let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let Cc = fat(C, 2);
  let Nb = fun(vec3f(Cc.x, sqrt(max(1.0 - dot(Cc.xy, Cc.xy), 0.02)), Cc.y));
  //
  let tol = 3.0 + 5.0 * (1.0 - Nb.y);
  let near = 1.0 - smoothstep(tol, tol * 2.2, select((A.x - p.y) * 0.5, p.y - A.x, p.y > A.x));
  let B = fat(C, 1);
  let E = fat(C, 3);
  let amt = K_Amt() * fu.t.y;
  var src = textureLoad(sceneColorCopy, px, 0).rgb;
  let L0 = luminance(src);
  let amb = famb(); let La = max(luminance(amb), 1e-4);
  //
  let green = (src.g - max(src.r, src.b)) / max(L0, 1e-4);
  let gg = max(src.g, 1e-5);
  let olive = saturate(((src.g - src.b) / gg - 0.25) * 4.0) * saturate((src.g / max(src.r, 1e-5) - 0.85) * 8.0);
  let turf = max(smoothstep(0.05, 0.16, green), olive) * fu.g.w;
  let foamy = smoothstep(2.5, 5.0, L0 / La) * 0.8;
  let edgeN = (volNoise(p / vec3f(14.0, 40.0, 14.0)).a - 0.5) * 2.4;
  let on = smoothstep(A.z - 0.1, A.z + 0.5, t);
  var w = saturate(A.y * 1.15 + edgeN * (1.0 - A.y) * A.y * 3.0) * near * on * smoothstep(fu.t.z + 0.3, fu.t.z + 1.8, p.y) * (1.0 - turf);
  w = saturate(w * min(amt, 1.5)) * (1.0 - foamy);
  if (w < 0.01) { discard; }
  let gain = max(amt, 0.0);

  //
  let pxw = max(dist * frame.camRight.w * 2.0 * frame.resolution.w, 1e-3);
  let st = i32(clamp(0.12 / pxw, 1.0, 4.0));
  let pr = fpos(px + vec2i(st, 0)) - p; let pl = p - fpos(px - vec2i(st, 0));
  let pd = fpos(px + vec2i(0, st)) - p; let pu = p - fpos(px - vec2i(0, st));
  let ex = select(pl, pr, dot(pr, pr) < dot(pl, pl)); let ey = select(pu, pd, dot(pd, pd) < dot(pu, pu));
  var Nd = fun(cross(ex, ey)); if (dot(Nd, V) < 0.0) { Nd = -Nd; }
  let lim = max(1.5, pxw * f32(st) * 12.0);
  if (length(ex) > lim || length(ey) > lim) { Nd = Nb; }
  let facet = saturate(K_Facet());
  let N = fun(mix(Nb, Nd, clamp(mix(K_Detail(), 0.9, facet), 0.0, 1.0)));
  let open = mix(0.55, 1.0, smoothstep(0.5, 0.92, E.y));

  //
  let rr = i32(clamp(0.35 / pxw, 2.0, 7.0)); let r2 = rr * 3;
  let lm1 = 0.25 * (flum(px + vec2i(rr, 0)) + flum(px - vec2i(rr, 0)) + flum(px + vec2i(0, rr)) + flum(px - vec2i(0, rr)));
  let lm2 = 0.25 * (min(flum(px + vec2i(r2, r2)), lm1 * 2.0) + min(flum(px - vec2i(r2, r2)), lm1 * 2.0) + min(flum(px + vec2i(r2, -r2)), lm1 * 2.0) + min(flum(px + vec2i(-r2, r2)), lm1 * 2.0));
  let lc = clamp(log2((L0 + 0.02 * La) / (lm1 + 0.02 * La)), -1.5, 1.5);
  let lc2 = clamp(log2((L0 + 0.02 * La) / (lm2 + 0.02 * La)), -1.5, 1.5);
  let tex = mix(1.0, clamp(1.0 + 1.6 * lc + 0.7 * lc2, 0.15, 1.8), facet);

  //
  let age = t - A.w;
  let life = max(B.w * K_Life() * 1.3, 0.2);
  let run = smoothstep(-0.1, 0.5, age) * exp(-0.693 * max(age - 0.8, 0.0) / life);
  let fresh = smoothstep(0.0, 0.6, age) * exp(-max(age - 0.6, 0.0) / (life * 3.0));
  //
  //
  let e0 = FD[C.o + 3].w; let e1 = FD[C.o + 7].w; let e2 = FD[C.o + C.n + 3].w; let e3 = FD[C.o + C.n + 7].w;
  let ev4 = vec4f(e0, e1, e2, e3); let sv4 = step(vec4f(6.0), ev4); let dv4 = ev4 - sv4 * 8.0;
  let bw = vec4f((1.0 - C.f.x) * (1.0 - C.f.y), C.f.x * (1.0 - C.f.y), (1.0 - C.f.x) * C.f.y, C.f.x * C.f.y);
  let stone = dot(sv4, bw); let sdep = dot(dv4, bw);
  let wk = K_Wet() * mix(1.0, stone, fu.g2.w);
  //
  let high = stone * smoothstep(11.0, 14.0, A.x - fu.t.z);
  let pool = saturate(Cc.z * K_Pool() * wk) * smoothstep(0.0, 0.8, age);

  //
  let dk = clamp(K_Dark() * gain * wk * mix(mix(0.35, 1.0, smoothstep(0.08, 0.6, lm2 / La)), 1.45, stone), 0.0, 0.85);
  var base = max(mix(vec3f(L0), src, 1.0 + K_Rich() * gain * wk), vec3f(0.0));
  let rel = clamp(L0 / La, 0.0, 2.0);
  base *= (1.0 - dk * mix(1.05, 0.8, saturate(rel))) * mix(vec3f(1.0), vec3f(1.0, 0.97, 0.93), saturate(wk));
  //
  base *= mix(1.0, clamp(1.0 + 0.6 * lc, 0.6, 1.5), facet * saturate(wk));
  base *= 1.0 - 0.15 * pool;

  //
  let nov = max(dot(N, V), 0.05);
  let rough = mix(K_Rough(), K_Rough() * 0.5, pool);
  let Fr = 0.03 + 0.97 * pow(1.0 - nov, 5.0);
  let pn = texNoise(p.xz / 38.0 + 0.21).r; let pn2 = texNoise(p.xz / 11.0 + p.y * 0.05 + 0.63).r;
  let patchy = smoothstep(0.40, 0.62, pn * 0.65 + pn2 * 0.35 + Cc.z * 0.08);
  let up = smoothstep(0.55, 0.85, N.y);
  //
  let joint = smoothstep(-0.45, 0.05, lc);
  let mottle = smoothstep(-0.5, 0.5, lc2 + (pn2 - 0.5) * 3.0);
  let puddle = smoothstep(0.50, 0.60, pn * 0.5 + pn2 * 0.5 + 0.06 * lc2 + Cc.z * 0.05);
  let stoneK = mix(1.0, K_Stone() * joint * (0.06 + 0.4 * puddle * mix(0.5, 1.0, mottle)), stone);
  let R = reflect(-V, N);
  let sky = fsilver(R, rough, amb);
  let coat = (0.18 + 0.82 * smoothstep(0.25, 0.8, N.y)) * (0.8 + 0.4 * fresh) + pool * 0.5 * up;
  let sh = K_Sheen() * gain;
  var sheen = fsky(R, rough) * min(Fr * coat * sh * 1.4, 0.65) * open * tex;
  //
  let top = up * mix(patchy, 0.35 + 0.65 * patchy, pool);
  sheen += sky * top * (0.4 + 0.6 * saturate(Fr * 2.5)) * 0.9 * K_Silver() * sh * open * tex * (0.6 + 0.4 * fresh);
  let kd = fun(frame.camFwd.xyz * vec3f(0.5, 0.0, 0.5) + frame.camRight.xyz * 0.6 * sign(dot(frame.keyDir.xyz, frame.camRight.xyz) + 0.01) + vec3f(0.0, 1.0, 0.0));
  let hv = fun(kd + V);
  let lobe = pow(saturate(dot(N, hv)), 60.0);
  sheen += amb * lobe * 0.8 * sh * open * tex;
  if (frame.flashPos.w > 0.0) { let f = flashLight(p); sheen += frame.flashColor.rgb * min(f.w, 4.0) * INV_PI * (Fr + lobe * 0.3) * 0.5; }
  sheen *= stoneK;
  var col = base * (1.0 - min(Fr * coat, 0.5) * 0.4 * saturate(wk)) + sheen * wk;

  //
  //
  let wall = max(stone * (1.0 - smoothstep(0.35, 0.75, Nb.y)) * 0.75, high);
  let lvl = B.z * run * K_Run() * gain * (1.0 - wall);
  //
  let lvlR = max(B.z, 0.3 * smoothstep(0.6, 0.95, A.y) * mix(1.0, 0.5, stone)) * run * K_Run() * gain * (1.0 - wall);
  var dbg = vec3f(0.0);
  if (lvlR > 0.02) {
    let fd2 = normalize(B.xy + vec2f(1e-4, 0.0));
    var D3 = vec3f(fd2.x, 0.0, fd2.y);
    D3 = fun(D3 - Nb * dot(D3, Nb) + vec3f(0.0, -0.05, 0.0));
    if (D3.y > 0.2) { D3 = fun(vec3f(D3.x, 0.2, D3.z)); }
    let S3 = fun(cross(D3, Nb));
    let s = 14.0 * K_Scale();
    let spd = clamp(E.x, 3.0, 7.0) * K_Speed() * 1.1;
    let sp = 1.0 * K_Scale();
    //
    let ang = fract(atan2(fd2.y, fd2.x) / TAU + 1.0) * 6.0;
    let i0 = floor(ang); let fw = smoothstep(0.38, 0.62, ang - i0);
    var m = vec4f(0.0); var fixedS = 0.0; var wsum = 0.0; var rl = vec4f(0.0);
    for (var j = 0; j < 2; j++) {
      let wj = select(1.0 - fw, fw, j == 1);
      if (wj < 0.01) { continue; }
      let fi = (i0 + f32(j)) % 6.0;
      let an = fi * TAU / 6.0; let ax = vec2f(cos(an), sin(an));
      let q = fframe(p, ax, 1.0) + vec2f(fi * 13.0, 0.0);
      m += fpat2(q - vec2f(0.0, t * 5.0 * K_Speed()), s) * wj;
      fixedS += (texNoise(vec2f(q.x * 0.7, q.y * 0.12) / s + 0.13).r - 0.5) * 4.5 * wj;
      rl += frill(q, sp, t, spd, fi * 0.17 + 0.11, pxw) * wj;
      wsum += wj * wj;
    }
    m *= inverseSqrt(wsum); fixedS *= inverseSqrt(wsum);
    let L1 = min(lvl, 1.2);
    let field = L1 * 1.3 - 0.6 + (fixedS * 0.9 + m.x * 0.35) * K_Gaps() * 1.3;
    let on1 = smoothstep(0.02, 0.15, lvl);
    let steepB = 1.0 - smoothstep(0.45, 0.8, Nb.y);
    let cov = smoothstep(0.0, 0.3, field - 0.35 * steepB) * on1;
    //
    let th = saturate(field * 1.2) * mix(0.45, 1.0, smoothstep(0.2, 3.0, sdep)) * mix(0.6, 1.0, saturate(run));
    //
    let alive = smoothstep(rl.w * 0.8, rl.w * 0.8 + 0.2, min(lvlR, 1.2) * mix(1.0, 0.7, stone) + fixedS * 0.3);
    let trav = K_Travel();
    let lane = rl.x * alive * smoothstep(0.02, 0.15, lvlR);
    let pulse = rl.y * trav;
    dbg = vec3f(lane * 0.3 + lane * pulse, cov * 0.5, 0.0);
    if (cov > 0.005 || lane > 0.005) {
      let rip = K_Ripple();
      let Nw = fun(mix(Nb, N, 0.45) + D3 * (clamp(m.w, -1.5, 1.5) * 0.12 * rip + pulse * lane * 0.25) + S3 * (clamp(m.z, -1.5, 1.5) * 0.15 * rip + rl.z * lane * 0.4));
      let off = vec2f(dot(Nw - Nb, frame.camRight.xyz), -dot(Nw - Nb, frame.camUp.xyz)) * 0.008 * clamp(60.0 / dist, 0.4, 1.5) * K_Bend() * (0.4 + 0.6 * th);
      let buv = clamp(uv + off, vec2f(0.001), vec2f(0.999));
      let bq = vec2i(buv * frame.resolution.xy);
      let bd = textureLoad(sceneDepthCopy, bq, 0);
      var bent = textureSampleLevel(sceneColorCopy, sampClamp, buv, 0.0).rgb;
      if (abs(linearDepth(bd) - linearDepth(dep)) > 2.0) { bent = src; }
      let Lb = luminance(bent);
      var under = max(mix(vec3f(Lb), bent, 1.0 + K_Rich() * gain * wk), vec3f(0.0)) * (1.0 - dk);
      let absorb = exp(-vec3f(1.0, 0.6, 0.6) * (0.3 + 0.9 * th) * K_Tint());
      under = under * absorb + amb * vec3f(0.02, 0.04, 0.045) * th * K_Tint();
      let nw = max(dot(Nw, V), 0.05);
      let Fw = clamp(0.08 + 0.92 * pow(1.0 - nw, 4.0), 0.0, 0.9);
      let gl = K_Gloss() * gain;
      let wsky = fsilver(reflect(-V, Nw), 0.1, amb);
      //
      let flatw = smoothstep(0.55, 0.85, mix(Nb.y, N.y, 0.7));
      let silver = flatw * smoothstep(-0.3, 0.7, field + m.y * 0.35) * (0.35 + 0.65 * saturate(Fw * 2.5));
      let grain = mix(1.0, clamp(1.0 + 0.9 * lc, 0.5, 1.4), facet);
      var wc = mix(under * 0.9 + sheen * 0.5 * wk, wsky * open * grain, saturate(Fw * gl * 0.3) * mix(1.0, 0.12, stone));
      let deck = mix(1.0, 0.35 * K_Stone() * joint * puddle, stone);
      wc = mix(wc, wsky * 1.5 * open * grain * (0.85 + 0.3 * saturate(m.y * 0.5 + 0.5)), saturate(silver * K_Silver() * gl * 0.75) * deck);
      //
      let band = smoothstep(0.8, 1.9, m.y * 0.8 + m.x * 0.7);
      wc += amb * band * 1.3 * gl * open * (0.5 + 0.5 * th) * grain * mix(1.0, 0.2, stone);
      //
      let thread = (1.0 - smoothstep(0.02, 0.14 + 0.08 * saturate(dist / 150.0), abs(m.z - 0.3))) * smoothstep(-0.2, 0.8, m.x + m.y * 0.3);
      let early = 1.0 - smoothstep(0.2, 1.5, age);
      let ch = saturate((Cc.w + early * 0.5) * K_Churn()) * smoothstep(0.15, 0.7, run * gain);
      let white = smoothstep(0.3, 1.4, ch * 2.0 - 0.8 + m.y * 0.4 + m.x * 0.6 + m.z * 0.3) * smoothstep(0.1, 0.5, th);
      let foam = saturate(thread * 0.5 * K_Foam() * smoothstep(0.05, 0.4, lvl) + white * 0.8) * (1.0 - 0.85 * stone);
      var fcol = amb * 1.25 * 0.84 * 4.0 * K_White() * (0.8 + 0.3 * saturate(dot(Nw, kd) * 0.5 + 0.5)) * mix(0.6, 1.0, open);
      fcol = fcol / (1.0 + luminance(fcol) / (6.0 * frame.ev3.z));
      wc = mix(wc, fcol, foam);
      col = mix(col, wc, cov);
      //
      let steep = 1.0 - flatw;
      let rc = mix(col * 0.7, wsky * 1.2 * open, 0.35 * saturate(gl) * mix(1.0, 0.35, stone));
      let head = mix(wsky * 2.8, fcol, (0.25 + 0.35 * steep * saturate(K_Foam())) * (1.0 - 0.85 * stone)) * (0.6 + 0.4 * gl / 1.5) * mix(1.0, 0.5, stone);
      let rcol = mix(rc, head * mix(0.7, 1.0, open) * mix(1.0, grain, 0.6), saturate(pulse * 1.1));
      col = mix(col, rcol, saturate(lane * (0.5 + 0.5 * saturate(pulse))) * saturate(trav * 4.0));
    }
  }
  if (K_Debug() > 0.5) {
    if (K_Debug() < 1.5) { col = vec3f(A.y, B.z, Cc.z) * La * 2.0; }
    else if (K_Debug() < 2.5) { col = vec3f(B.xy * 0.5 + 0.5, Cc.w) * La * 2.0; }
    else if (K_Debug() < 3.5) { col = (N * 0.5 + 0.5) * La * 2.0; }
    else if (K_Debug() < 4.5) { col = dbg * La * 3.0; }
    else { col = vec3f(up, tex * 0.5, stone) * La * 2.0; }
  }
  col = col / (1.0 + max(luminance(col) - 2.5 * frame.ev3.z, 0.0) / (3.0 * frame.ev3.z));
  let a = saturate(w) * fu.t.y * (1.0 - high);
  return vec4f(max(col, vec3f(0.0)) * a, a);
}`;

export class Film {
  constructor(R, ctx, M, data) {
    this.R = R;
    this.ctx = ctx;
    this.M = M;
    this.F = M.film;
    this.data = data;
    this.dev = ctx.device;
    this.owned = [];
  }
  async init(code) {
    const { ctx, dev } = this,
      B = GPUBufferUsage;
    this.uf = new Float32Array(12 + NV * 4);
    const buf = (arr, usage) => {
      const b = dev.createBuffer({
        size: Math.max(16, Math.ceil(arr.byteLength / 16) * 16),
        usage: usage | B.COPY_DST,
      });
      dev.queue.writeBuffer(b, 0, arr.buffer, arr.byteOffset, arr.byteLength);
      this.owned.push(b);
      return b;
    };
    this.ub = buf(this.uf, B.UNIFORM);
    const db = buf(this.data, B.STORAGE);
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const lay = dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: V, buffer: {} },
        { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.bg = dev.createBindGroup({
      layout: lay,
      entries: [
        { binding: 0, resource: { buffer: this.ub } },
        { binding: 1, resource: { buffer: db } },
      ],
    });
    const mod = ctx.shader('// #include common\n// #include sceneinputs\n' + (code || WGSL), 'runoffFilm');
    const e = (await mod.getCompilationInfo()).messages.find((x) => x.type === 'error');
    if (e) throw new Error(`runoffFilm: ${e.message} @${e.lineNum}`);
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    this.pipe = await dev.createRenderPipelineAsync({
      label: 'runoffFilm',
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, lay, false),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: {
        module: mod,
        entryPoint: 'fs',
        targets: [
          { format: ctx.HDR_FORMAT, blend: { color: over, alpha: { srcFactor: 'zero', dstFactor: 'one' } } },
          { format: ctx.VELOCITY_FORMAT, writeMask: 0 },
        ],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
    });
  }
  update(t, fade, look, fr, engine) {
    const F = this.F,
      M = this.M,
      sk = this.R?.k?.flow ?? 1,
      wk = this.R?.k?.wet ?? 1;
    this.uf.set([t, fade, M.sea, M.KL, F.x0, F.z0, F.cell, F.turf || 0, F.nx, F.nz, F.tA, +this.crowned || 0]);
    KN.forEach((k, i) => {
      this.uf[12 + i] = (look[k] ?? FILM_LOOK[k]) * (k === 'filmRun' ? sk : k === 'filmWet' ? wk : 1);
    });
    this.live = this.uf[12] > 0 && fade > 0 && (sk > 0 || wk > 0);
    if (this.live) this.dev.queue.writeBuffer(this.ub, 0, this.uf);
  }
  draw(rp, t, look, fr, engine) {
    if (!this.pipe || !this.live) return;
    rp.setPipeline(this.pipe);
    rp.setBindGroup(2, this.bg);
    rp.draw(3);
  }
  wetAt(x, z, t) {
    const F = this.F,
      d = this.data;
    if (!F) return 0;
    const fx = (x - F.x0) / F.cell - 0.5,
      fz = (z - F.z0) / F.cell - 0.5;
    if (!(fx >= 0 && fz >= 0 && fx < F.nx - 1 && fz < F.nz - 1)) return 0;
    const i = Math.floor(fx),
      k = Math.floor(fz),
      a = fx - i,
      b = fz - k;
    const g = (ii, kk) => {
      const o = (kk * F.nx + ii) * 16;
      return d[o + 1] * ss(d[o + 2] - 0.1, d[o + 2] + 0.5, t);
    };
    const v = (g(i, k) * (1 - a) + g(i + 1, k) * a) * (1 - b) + (g(i, k + 1) * (1 - a) + g(i + 1, k + 1) * a) * b;
    return Math.min(1, Math.max(0, v));
  }
  heightAt(x, z) {
    const F = this.F,
      i = Math.min(F.nx - 1, Math.max(0, Math.floor((x - F.x0) / F.cell))),
      k = Math.min(F.nz - 1, Math.max(0, Math.floor((z - F.z0) / F.cell)));
    return this.data[(k * F.nx + i) * 16];
  }
  dispose() {
    this.owned.forEach((b) => b.destroy());
    this.owned = [];
    this.pipe = null;
  }
}
