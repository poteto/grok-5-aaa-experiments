//
//
//
//
//
//
//

import { FUME, FUME_MARK } from './weld_fume.js';

export const CLOSE_LOOKS = {
  //
  spray: {
    drops: true,
    slot: 0.12,
    count: 20,
    burst: 0.6,
    free: 0.4,
    speed: [7, 30],
    life: [0.28, 0.7],
    trail: 0.05,
    elev: [0.15, 1.15],
    deflect: 0,
    shutter: 0.04,
    spread: 0.5,
    maxLen: 20,
    size: 0.006,
    sig: 0.56,
    peak: 65,
    ratio: 7,
    white: 0.6,
    coat: 0.3,
    tail: 0.35,
    core: 1.15,
    coreR: 0.85,
    coreGlow: 0.6,
    halo: 0.25,
    tint: [0.95, 0.96, 1.0],
    pool: 6,
    poolR: 11,
    poolCap: 4.5,
    poolH: 1.4,
    poolEdge: 0.6,
    light: 1.8,
    lightR: 1.6,
    range: 0.8,
    lift: 1.3,
    flick: 0.2,
    lightC: [0.88, 0.92, 1.0],
  },
  fine: {
    slot: 0.2,
    count: 14,
    burst: 0.45,
    free: 0.7,
    speed: [10, 36],
    life: [0.4, 0.9],
    trail: 0.22,
    elev: [0.2, 1.3],
    deflect: 0.25,
    shutter: 0.034,
    spread: 1.2,
    maxLen: 28,
    size: 0.012,
    sig: 0.68,
    peak: 28,
    ratio: 5,
    white: 0.25,
    core: 1.0,
    coreR: 1.0,
    coreGlow: 0.8,
    halo: 0.4,
    tint: [0.92, 0.94, 1.0],
    pool: 6,
    poolR: 11,
    poolCap: 4.5,
    poolH: 1.4,
    poolEdge: 0.5,
    light: 1.8,
    lightR: 1.6,
    range: 0.8,
    lift: 1.3,
    flick: 0.2,
    lightC: [0.88, 0.92, 1.0],
  },
  core: {
    slot: 0.16,
    count: 34,
    burst: 0.45,
    free: 0.75,
    speed: [10, 40],
    life: [0.3, 0.75],
    trail: 0.12,
    elev: [0.2, 1.35],
    deflect: 0.2,
    shutter: 0.028,
    spread: 1.6,
    maxLen: 28,
    size: 0.008,
    sig: 0.62,
    peak: 26,
    ratio: 8,
    white: 0.35,
    core: 1.3,
    coreR: 1.0,
    coreGlow: 0.55,
    halo: 0.2,
    tint: [0.97, 0.98, 1.0],
    pool: 5,
    poolR: 12,
    poolCap: 4,
    poolH: 1.6,
    poolEdge: 0.7,
    light: 2.0,
    lightR: 2.5,
    range: 0.7,
    lift: 1.8,
    flick: 0.24,
    lightC: [0.95, 0.97, 1.0],
  },
};

//
export const CLOSE_MARK = 1000;

const f = (x) => (+x).toFixed(4);
const v3 = (c) => `vec3f(${c.map(f).join(', ')})`;

const code = (C) => /* wgsl */ `
// ---- close welds
const CL_TINT = ${v3(C.tint)};
const CL_SLOT = ${f(C.slot)};
fn clN(s: u32, x: f32) -> f32 { let i = floor(x); let u = x - i; return mix(wr(s, i32(i)), wr(s, i32(i) + 1), u * u * (3.0 - 2.0 * u)); }
//                                                                                         
fn clStreak(vi: u32, p0: vec3f, p1: vec3f, r: f32, L: vec3f, bias: f32) -> SV {
  var o: SV; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let c0 = g.vp * vec4f(p0, 1.0); let c1 = g.vp * vec4f(p1, 1.0);
  if (c0.w < 0.03 || c1.w < 0.03) { return o; }
  let k = g.res.y / 1080.0;
  let a = toPx(c0); let b = toPx(c1);
  let ms = max(${f(C.sig)} * k, 0.5);
  let rp = min(r / (c1.w * g.fwd.w), 0.7 * k);
  let sig = sqrt(rp * rp * 0.5 + ms * ms);
  let dv = b - a; let l0 = length(dv);
  let dir = select(vec2f(1, 0), dv / max(l0, 1e-5), l0 > 1e-3);
  let sl = min(l0, ${f(C.maxLen)} * k);
  let ext = sig * 3.0; let q = corner(vi);
  let along = mix(-ext, sl + ext, q.x); let across = mix(-ext, ext, q.y);
  let px = b - dir * sl + dir * along + vec2f(-dir.y, dir.x) * across;
  o.pos = vec4f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 0.5, 1.0);
  o.loc = vec2f(along, across); o.col = vec4f(L * UNIT, 4.0); o.prm = vec4f(sl, sig, ms * ms / (sig * sig) * 0.4 + 0.6, bias);
  o.z = mix(mix(c1.w, c0.w, min(1.0, sl / max(l0, 1e-3))), c1.w, clamp(along / max(sl, 1e-3), 0.0, 1.0));
  return o;
}
//                                                                    
fn clPath(v: vec3f, w: vec3f, tk: f32, a: f32) -> vec3f {
  let e = max(a - tk, 0.0);
  //                                                  
  ${C.drops ? 'return v * a + w * e;' : 'return v * (a - 0.45 * a * a) + w * e * e / (e + 0.1);'}
}
${
  C.drops
    ? `fn clSpark(vi: u32, o: u32, j: u32, up3: vec3f, ppm: f32, liftA: f32) -> SV {
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let sc = D[o].w; let t = g.right.w; let seed = u32(D[o + 3u].w);
  let n = D[o + 1u].xyz; let d = D[o + 2u].xyz; let sd = D[o + 3u].xyz;
  let slot = i32(floor(t / CL_SLOT)) - i32(j / PER_SLOT); let m = j % PER_SLOT; let key = slot * 64 + i32(m) + 7;
  let rate = clamp(D[o + 5u].w - ${CLOSE_MARK}.0, 0.0, 1.5);
  let spell = clN(seed + 112u, f32(slot) * CL_SLOT * 2.5) * 0.5 + wr(seed + 111u, slot) * 0.5;
  let dens = mix(0.5, 1.0, smoothstep(3.0, 12.0, ppm)) * (1.0 + 0.4 * smoothstep(30.0, 80.0, ppm));
  let count = min(${f(C.count)} * rate * dens * max(0.5, 1.0 + ${f(C.burst)} * (spell * 2.0 - 1.0) * 1.4), f32(PER_SLOT));
  let cov = clamp(count - f32(m), 0.0, 1.0);
  if (cov <= 0.0) { return none; }
  let r0 = wr(seed + 120u, key); let r1 = wr(seed + 121u, key); let r2 = wr(seed + 122u, key); let r3 = wr(seed + 123u, key);
  let r4 = wr(seed + 124u, key); let r5 = wr(seed + 125u, key); let r6 = wr(seed + 126u, key); let r7 = wr(seed + 127u, key);
  let age = t - (f32(slot) + mix(r0, wr(seed + 113u, slot) * 0.7 + r0 * 0.3, 0.6)) * CL_SLOT;
  let life = min(mix(${f(C.life[0])}, ${f(C.life[1])}, r2 * r2) * select(1.0, 1.25, r7 < ${f(C.trail)}), CL_SLOT * 6.8);
  if (age < 0.0 || age > life) { return none; }
  let H = histAt(o, age);
  if (H.w < 0.05 + 0.6 * r4) { return none; }
  let ph = select(clN(seed + 116u, (f32(slot)) * CL_SLOT * 1.5) * 9.0 + (wr(seed + 114u, slot) - 0.5) * 1.6 + (wr(seed + 133u, key) + r6 - 1.0) * 1.3, r6 * 6.2832, wr(seed + 128u, key) < ${f(C.free)});
  let el = mix(${f(C.elev[0])}, ${f(C.elev[1])}, select(wr(seed + 134u, slot) * 0.6 + r5 * 0.4, pow(r5, 1.3), r4 < 0.5));
  let sp = mix(${f(C.speed[0])}, ${f(C.speed[1])}, pow(r1, 1.5)) * sc * mix(1.0, 0.85, smoothstep(14.0, 32.0, ppm));
  let v = (d * cos(ph) + sd * sin(ph)) * cos(el) * sp + n * sin(el) * sp;
  let wa = wr(seed + 130u, key) * 6.2832;
  let w = ((d * cos(wa) + sd * sin(wa)) * 0.6 + n * 0.2) * sp * select(0.0, 1.0, wr(seed + 129u, key) < ${f(C.deflect)});
  let tk = 0.4 * life;
  let org = H.xyz + up3 + n * 0.06 * sc;
  let lr = wr(seed + 131u, key);
  let sh = min(age * 0.8, ${f(C.shutter)} * max(0.15, 1.0 + ${f(C.spread)} * (lr - 0.5)));
  let u = age / life;
  let bri = pow(wr(seed + 132u, key), 1.4);
  let mag = mix(1.0 / sqrt(${f(C.ratio)}), sqrt(${f(C.ratio)}), bri);
  let cool = (1.0 - u * u) * (1.0 - 0.75 * u) * cov;
  let tum = 0.85 + 0.15 * sin(age * (18.0 + 14.0 * r2) + r0 * 6.0);
  let hot = clamp((1.0 - u * 1.2) * (0.6 + 0.5 * bri) + 0.2, 0.0, 1.0);
  let colr = mix(mix(vec3f(1.4, 0.4, 0.07), vec3f(1.3, 0.75, 0.32), smoothstep(0.0, 0.6, hot)), vec3f(1.05, 0.92, 0.8), smoothstep(0.5, 1.0, hot));
  let L = colr * ${f(C.peak)} * mag * cool * tum * mix(1.3, 1.0, smoothstep(6.0, 20.0, ppm));
  let p1 = org + clPath(v, w, tk, age); let p0 = org + clPath(v, w, tk, max(age - sh, 0.004));
  return clStreak(vi, p0, p1, ${f(C.size)} * (0.5 + bri) * sc, L, max(0.5 * sc, liftA));
}
`
    : ''
}
fn ${C.drops ? 'clSpark0' : 'clSpark'}(vi: u32, o: u32, j: u32, up3: vec3f, ppm: f32, liftA: f32) -> SV {
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let sc = D[o].w; let t = g.right.w; let seed = u32(D[o + 3u].w);
  let n = D[o + 1u].xyz; let d = D[o + 2u].xyz; let sd = D[o + 3u].xyz;
  let slot = i32(floor(t / CL_SLOT)) - i32(j / PER_SLOT); let m = j % PER_SLOT; let key = slot * 64 + i32(m) + 7;
  let rate = clamp(D[o + 5u].w - ${CLOSE_MARK}.0, 0.0, 1.5);
  let act = wr(seed + 111u, slot);
  //                                            
  let spell = clN(seed + 112u, f32(slot) * 0.45) * 0.6 + act * 0.4;
  let dens = mix(0.4, 1.0, smoothstep(3.0, 12.0, ppm)) * (1.0 + 0.5 * smoothstep(30.0, 80.0, ppm));
  let count = min(${f(C.count)} * rate * dens * mix(1.0 - ${f(C.burst)}, 1.0 + ${f(C.burst)}, spell), f32(PER_SLOT));
  let cov = clamp(count - f32(m), 0.0, 1.0);
  if (cov <= 0.0) { return none; }
  let r0 = wr(seed + 120u, key); let r1 = wr(seed + 121u, key); let r2 = wr(seed + 122u, key); let r3 = wr(seed + 123u, key);
  let r4 = wr(seed + 124u, key); let r5 = wr(seed + 125u, key); let r6 = wr(seed + 126u, key); let r7 = wr(seed + 127u, key);
  //                                                 
  let spit = mix(r0, wr(seed + 113u, slot) * 0.6 + r0 * 0.4, 0.5);
  let age = t - (f32(slot) + spit) * CL_SLOT;
  let linger = select(0.0, 1.0, r7 < ${f(C.trail)});
  let life = mix(mix(${f(C.life[0])}, ${f(C.life[1])}, r2 * r2 * 0.7 + r3 * 0.3), min(0.9 + 0.4 * r2, CL_SLOT * 6.8), linger);
  if (age < 0.0 || age > life) { return none; }
  let H = histAt(o, age);
  if (H.w < 0.05 + 0.6 * r4) { return none; }
  let cph = wr(seed + 114u, slot) * 6.2832 + wr(seed + 115u, i32(floor(t / 1.3 - age / 1.3))) * 3.0;
  let ph = select(cph + (wr(seed + 133u, key) + r6 - 1.0) * 2.4, r6 * 6.2832, wr(seed + 128u, key) < ${f(C.free)});
  let el = mix(${f(C.elev[0])}, ${f(C.elev[1])}, pow(r5, 1.4));
  let sp = mix(${f(C.speed[0])}, ${f(C.speed[1])}, pow(r1, 1.2)) * mix(1.15, 0.75, r2) * mix(1.0, 0.65, linger) * sc * mix(1.0, 0.75, smoothstep(14.0, 32.0, ppm));
  let v = (d * cos(ph) + sd * sin(ph)) * cos(el) * sp + n * sin(el) * sp;
  let kicked = select(0.0, 1.0, wr(seed + 129u, key) < ${f(C.deflect)});
  let wa = wr(seed + 130u, key) * 6.2832;
  let w = ((d * cos(wa) + sd * sin(wa)) * 0.8 + n * 0.3) * sp * kicked;
  let tk = 0.04 + 0.2 * r3 * life;
  let org = H.xyz + up3 + n * 0.1 * sc;
  let lr = wr(seed + 131u, key);
  let sh = min(age, ${f(C.shutter)} * max(0.3, 1.0 + ${f(C.spread)} * (lr - 0.4)));
  let u = age / life;
  let bri = wr(seed + 132u, key);
  //                                     
  let mag = mix(1.0 / sqrt(${f(C.ratio)}), sqrt(${f(C.ratio)}), pow(bri, 1.6));
  let fade = smoothstep(0.01, 0.06, age) * (1.0 - smoothstep(mix(0.55, 0.7, linger), 1.0, u)) * cov * mix(1.0, mix(0.6, 0.85, linger), u);
  let tum = 0.8 + 0.2 * sin(age * (16.0 + 14.0 * r2) + r0 * 6.0);
  let hot = clamp((1.0 - u * 1.3) * (0.45 + 0.75 * bri) + ${f(C.white)} * 0.35 - 0.2, 0.0, 1.0);
  let colr = mix(mix(vec3f(1.4, 0.42, 0.08), vec3f(1.25, 0.72, 0.3), smoothstep(0.0, 0.6, hot)), vec3f(1.0, 0.9, 0.78), smoothstep(0.55, 1.0, hot));
  //                                         
  let L = colr * ${f(C.peak)} * mag * fade * tum * mix(1.0, 1.2, linger) * mix(1.3, 1.0, smoothstep(6.0, 20.0, ppm));
  return clStreak(vi, org + clPath(v, w, tk, age - sh), org + clPath(v, w, tk, age), ${f(C.size)} * (0.6 + 0.8 * bri) * sc, L, max(0.4 * sc, liftA));
}
fn clArc(vi: u32, o: u32, k: u32, foot: vec3f, tip: vec3f, ppm: f32, liftA: f32, far: f32) -> SV {
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let sc = D[o].w; let n = D[o + 1u].xyz; let lv = D[o + 1u].w; let fl = D[o + 2u].w; let J = D[o + 5u];
  let fu = J.w > ${FUME_MARK - 1}.0;
  let cap = min(1.0, 45.0 / max(ppm, 1.0));
  // never let the core collapse below about a pixel
  let one = sc / max(ppm, 1.0);
  let bias = max(0.6 * sc, liftA);
  var kk = k;
  if (fu) { //                                                   
    if (k == 0u) { return fuCard(vi, o, foot, ppm, liftA); }
    if (k == 3u) { kk = 0u; }
  }
  let soft = select(1.0, 0.6, fu);
  switch (kk) {
    case 0u: { return mote(vi, foot, mix(foot, tip, (0.25 + 0.2 * J.z)), max(0.1 * ${f(C.coreR)} * sc * cap, one * 1.1 * ${f(C.coreR)}), CL_TINT * 90.0 * ${f(C.core)} * lv * fl, bias, 1.0, 24.0, 1.0); }
    case 1u: { return mote(vi, foot, foot, 0.2 * sc * max(cap, 0.6) * (0.5 + 0.5 * ${f(C.coreR)}), CL_TINT * 45.0 * ${f(C.coreGlow)} * soft * lv * fl, bias, 0.8, 4.0, 1.0); }
    case 2u: { let q = foot + (D[o + 3u].xyz * J.y - D[o + 2u].xyz * J.x) * 0.22 * sc; return mote(vi, q, mix(foot, tip, 0.5), 0.03 * sc * cap, CL_TINT * 14.0 * lv * J.z * fl, 0.5 * sc, 0.3, 20.0, 0.7); }
    case 3u: { let c = mix(foot, tip, 0.25); return mote(vi, c, c, 0.7 * sc * max(cap, 0.6), mix(CL_TINT, vec3f(0.62, 0.68, 1.0), 0.5) * 2.7 * ${f(C.halo)} * lv * (0.6 + 0.4 * fl), max(0.8 * sc, liftA * 1.2), 0.5, 4.0, 1.0); }
    default: {
      let src = foot + n * ${f(C.poolH)} * sc;
      let c = g.vp * vec4f(src, 1.0); if (c.w < 0.3 * sc) { return none; }
      let ctr = toPx(c); let full = ${f(C.poolR)} * sc * select(1.0, 0.6, fu) / (c.w * g.fwd.w); let ext = min(full, 380.0 * g.res.y / 1080.0);
      let q = (corner(vi) * 2.0 - 1.0) * ext; let px = ctr + q;
      var o3: SV; o3.pos = vec4f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 0.5, 1.0);
      o3.loc = q / ext; o3.col = vec4f(${v3(C.lightC)} * select(1.0, 0.75, fu) * lv * (0.82 + 0.2 * fl) * (1.0 - 0.7 * far) * mix(1.0, 0.35, smoothstep(14.0, 32.0, ppm)), 5.0);
      //                                                                                       
      o3.prm = vec4f(src, sc * mix(1.0, ext / full, 0.6)); o3.z = f32(o);
      return o3; }
  }
}
fn clShade(i: SV) -> vec4f {
  if (i.col.w > 5.5) { return fuShade(i); }
  if (i.col.w < 4.5) {
    let vis = clamp((sceneZ(i.pos.xy) - i.z) / (i.prm.w + 2.0 * i.z * g.fwd.w) + 0.5, 0.0, 1.0);
    if (vis <= 0.0) { discard; }
    let sl = i.prm.x; let s = i.prm.y;
    let dx = max(max(-i.loc.x, i.loc.x - sl), 0.0);
    let u = clamp(i.loc.x / max(sl, 1.0), 0.0, 1.0);
    let body = max(exp(-0.5 * (dx * dx + i.loc.y * i.loc.y) / (s * s)) - 0.012, 0.0);
    let tp = mix(1.0, ${C.tail ? f(C.tail) + ' + ' + f(1 - C.tail) + ' * u * u' : '0.3 + 0.7 * u'}, smoothstep(1.5, 6.0, sl));
    //                                                        
    let cvg = body * tp * vis * i.prm.z;
    return vec4f(safe(i.col.rgb * cvg), cvg * ${C.coat ? f(C.coat) : '0.45'} * clamp(i.col.r / (UNIT * 8.0), 0.0, 1.0));
  }
  let c2 = i.pos.xy - g.res.xy * 0.5;
  let ray = g.fwd.xyz + (g.right.xyz * c2.x - g.up.xyz * c2.y) * g.fwd.w;
  let zs = sceneZ(i.pos.xy); let hit = ray * zs;
  let toL = (i.prm.xyz - hit) / i.prm.w; let d2 = dot(toL, toL);
  let R = ${f(C.poolR)} * select(1.0, 0.6, D[u32(i.z + 0.5) + 5u].w > ${FUME_MARK - 1}.0);
  let win = (1.0 - smoothstep(R * R * 0.2, R * R, d2)) * (1.0 - smoothstep(0.55, 1.0, length(i.loc)));
  if (win <= 0.0) { discard; }
  let st = round(max(2.0, 2.0 * g.res.y / 1080.0)); let rx = g.right.xyz * g.fwd.w * st; let ry = -g.up.xyz * g.fwd.w * st;
  let zx0 = sceneZ(i.pos.xy + vec2f(st, 0.0)); let zx1 = sceneZ(i.pos.xy - vec2f(st, 0.0));
  let zy0 = sceneZ(i.pos.xy + vec2f(0.0, st)); let zy1 = sceneZ(i.pos.xy - vec2f(0.0, st));
  let tx = select(hit - (ray - rx) * zx1, (ray + rx) * zx0 - hit, abs(zx0 - zs) < abs(zx1 - zs));
  let ty = select(hit - (ray - ry) * zy1, (ray + ry) * zy0 - hit, abs(zy0 - zs) < abs(zy1 - zs));
  var N = cross(tx, ty); N = N / max(length(N), 1e-20); if (dot(N, ray) > 0.0) { N = -N; }
  let Ld = toL * inverseSqrt(d2 + 1e-4);
  let face = clamp(dot(N, Ld), 0.0, 1.0);
  //                                                                                              
  let up = D[u32(i.z + 0.5) + 1u].xyz;
  let tilt = 1.0 - clamp(dot(N, up), 0.0, 1.0);
  let V = -normalize(ray);
  let spec = pow(clamp(dot(N, normalize(Ld + V)), 0.0, 1.0), 10.0);
  let shape = face * mix(1.0, 0.45 + 1.4 * smoothstep(0.02, 0.4, tilt), ${f(C.poolEdge)}) + spec * 0.5;
  let sunny = clamp(dot(N, g.sun.xyz), 0.0, 1.0) * clamp(dot(g.sunc.rgb, vec3f(0.333)) / (6.0 * UNIT), 0.0, 1.0);
  let e = ${f(C.pool)} * shape * (R * R * 0.08) / (d2 + R * R * 0.08);
  let held = ${f(C.poolCap)} * e / (${f(C.poolCap)} + e);
  return vec4f(safe(i.col.rgb * UNIT * held * win * mix(1.0, 0.5, sunny)), 0.0);
}
`;

const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('weld_close: missing ' + a);
  return s.replace(a, () => b);
};

export function closeShader(src, C, sparks) {
  src = swap(src, '@vertex fn vs(', FUME + code(C) + '\n@vertex fn vs(');
  src = swap(
    src,
    `  if (j < ${sparks}u) {`,
    `  let cl = J.w > ${CLOSE_MARK - 1}.0;\n  if (J.w > ${FUME_MARK - 1}.0 && j < ${sparks}u) { return fuSpark(vi, o, j, up3, ppm, liftA); }\n  if (cl && j < ${sparks}u) { return clSpark(vi, o, j, up3, ppm, liftA); }\n  if (j < ${sparks}u) {`,
  );
  src = swap(src, '  switch k {', '  if (cl) { return clArc(vi, o, k, foot, tip, ppm, liftA, far); }\n  switch k {');
  return swap(src, '  if (i.col.w > 1.5) {', '  if (i.col.w > 3.5) { return clShade(i); }\n  if (i.col.w > 1.5) {');
}

//
export function closeLight(l, C, head, I, g, placed) {
  //
  const y0 = I * Math.max(1, C.light * Math.min(1, 0.36 / Math.max(g, 1e-3)) * (placed ? 0.85 : 1));
  l.color = C.lightC.map((c) => c * y0);
  l.radius *= C.lightR;
  l.range *= C.range;
  l.pos = l.pos.map((p, i) => head[i] + (p - head[i]) * (placed ? 1 : C.lift));
  return l;
}
