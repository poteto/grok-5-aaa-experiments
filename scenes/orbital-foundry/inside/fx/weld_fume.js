//
//
export const FUME_MARK = 2000;
export const FUME = /* wgsl */ `
fn fuH(p: vec2f) -> f32 { var q = fract(p * vec2f(0.1031, 0.1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
fn fuN(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fuH(i), fuH(i + vec2f(1, 0)), u.x), mix(fuH(i + vec2f(0, 1)), fuH(i + vec2f(1, 1)), u.x), u.y); }
fn fuF(p: vec2f) -> f32 { let r = mat2x2f(1.6, 1.2, -1.2, 1.6); let a = fuN(p); let q = r * p + 7.1; return a * 0.55 + fuN(q) * 0.3 + fuN(r * q + 3.3) * 0.15; }
fn fuSpark(vi: u32, o: u32, j: u32, up3: vec3f, ppm: f32, liftA: f32) -> SV {
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let m = j % PER_SLOT; if (m >= 28u) { return none; }
  let sc = D[o].w; let t = g.right.w; let seed = u32(D[o + 3u].w);
  let n = D[o + 1u].xyz; let d = D[o + 2u].xyz; let sd = D[o + 3u].xyz;
  let slot = i32(floor(t / 0.16)) - i32(j / PER_SLOT); let key = slot * 64 + i32(m) + 7;
  let rate = clamp(D[o + 5u].w - ${FUME_MARK}.0, 0.0, 1.5);
  //                                            
  let act = wr(seed + 211u, slot);
  let far = 1.0 - smoothstep(8.0, 20.0, ppm);
  let count = min(mix(15.0, 15.0, far) * max(rate, 0.8) * (0.4 + 1.3 * act * act), 28.0);
  let cov = clamp(count - f32(m), 0.0, 1.0);
  if (cov <= 0.0) { return none; }
  let r0 = wr(seed + 220u, key); let r1 = wr(seed + 221u, key); let r2 = wr(seed + 222u, key); let r3 = wr(seed + 223u, key);
  let r4 = wr(seed + 224u, key); let r5 = wr(seed + 225u, key); let r6 = wr(seed + 226u, key); let r7 = wr(seed + 227u, key);
  let age = t - (f32(slot) + mix(r0, wr(seed + 213u, slot) * 0.7 + r0 * 0.3, 0.5)) * 0.16;
  let life = mix(0.3, 1.0, r2);
  if (age < 0.0 || age > life) { return none; }
  let H = histAt(o, age);
  if (H.w < 0.05 + 0.6 * r4) { return none; }
  //                                                                                   
  let home = 3.1416 + (wr(seed + 210u, 3) - 0.5) * 2.6 + (clN(seed + 216u, (t - age) * 0.9) - 0.5) * 1.6;
  let ph = home + (r6 + r3 - 1.0) * select(1.5, 4.5, r7 < 0.15);
  let el = mix(0.12, 1.25, r5 * r5 * 0.6 + r5 * 0.4);
  let sp = mix(8.0, 28.0, pow(r1, 1.3)) * sc * mix(1.0, 0.8, smoothstep(14.0, 32.0, ppm)) * mix(1.0, 1.35, far);
  let v = (d * cos(ph) + sd * sin(ph)) * cos(el) * sp + n * sin(el) * sp;
  //                                                                                       
  let wa = wr(seed + 230u, key) * 6.2832;
  let w = ((d * cos(wa) + sd * sin(wa)) * 0.9 - n * 0.5) * sp * (0.4 + 0.8 * r3);
  let org = H.xyz + up3 + n * 0.08 * sc;
  let lr = wr(seed + 231u, key);
  let a0 = max(age - mix(0.016, 0.04, lr * lr) * mix(1.0, 1.5, far), 0.0);
  let p1 = org + v * (age - 0.4 * age * age) + w * age * age;
  let p0 = org + v * (a0 - 0.4 * a0 * a0) + w * a0 * a0;
  let u = age / life;
  let bri = pow(wr(seed + 232u, key), 1.5);
  let mag = mix(0.45, 2.2, bri);
  let cool = (1.0 - u * u) * (1.0 - 0.5 * u) * cov;
  let hot = clamp((1.0 - u * 1.3) * (0.5 + 0.5 * bri), 0.0, 1.0);
  let colr = mix(mix(vec3f(1.4, 0.38, 0.07), vec3f(1.35, 0.68, 0.26), smoothstep(0.0, 0.6, hot)), vec3f(1.15, 0.9, 0.65), smoothstep(0.6, 1.0, hot));
  let L = colr * 70.0 * mag * cool * mix(1.0, 1.5, far);
  return clStreak(vi, p0, p1, 0.007 * (0.5 + bri) * sc, L, max(0.5 * sc, liftA));
}
//                                                                                
fn fuCard(vi: u32, o: u32, foot: vec3f, ppm: f32, liftA: f32) -> SV {
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let sc = D[o].w; let n = D[o + 1u].xyz; let lv = D[o + 1u].w; let fl = D[o + 2u].w; let d = D[o + 2u].xyz;
  let seed = u32(D[o + 3u].w);
  let c = g.vp * vec4f(foot, 1.0); if (c.w < 0.3 * sc) { return none; }
  let k = g.res.y / 1080.0;
  let ctr = toPx(c);
  //                                                                                  
  let rise = normalize(n * 0.8 - d * mix(1.6, 0.8, 1.0 - smoothstep(8.0, 20.0, ppm)) + g.up.xyz * 0.35);
  var ax = vec2f(dot(rise, g.right.xyz), -dot(rise, g.up.xyz));
  ax = normalize(ax + vec2f((wr(seed + 240u, 1) - 0.5) * 0.6, -0.35));
  let len = clamp(6.0 * sc / (c.w * g.fwd.w), 42.0 * k, 105.0 * k);
  let q = corner(vi);
  let l = vec2f(mix(-0.75, 0.75, q.x), mix(-0.2, 1.15, q.y));
  let px = ctr + (ax * l.y + vec2f(-ax.y, ax.x) * l.x) * len;
  var seen = 0.0;
  let bias = max(1.5 * sc, liftA * 1.5);
  for (var i = 0; i < 5; i++) { var ofs = array<vec2f, 5>(vec2f(0, 0), vec2f(3, 0), vec2f(-3, 0), vec2f(0, 3), vec2f(0, -3));
    seen += clamp((sceneZ(ctr + ofs[i] * k) - c.w) / bias + 0.5, 0.0, 1.0); }
  if (seen <= 0.0) { return none; }
  var r: SV; r.pos = vec4f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 0.5, 1.0);
  r.loc = l; r.col = vec4f(lv * seen / 5.0, 0.85 + 0.2 * fl, f32(seed % 97u), 6.0);
  r.prm = vec4f(0.0, mix(1.0, 1.3, 1.0 - smoothstep(8.0, 20.0, ppm)), 0.0, 0.0); r.z = c.w;
  return r;
}
fn fuShade(i: SV) -> vec4f {
  let t = g.right.w; let s = i.col.z * 1.37;
  let y = i.loc.y; let yy = max(y, 0.0);
  //                                      
  let bend = (fuN(vec2f(yy * 2.2 - t * 1.3, s)) - 0.5) * 0.7 * yy;
  let x = i.loc.x - bend;
  let wd = 0.06 + 0.27 * pow(yy, 0.85);
  let env = exp(-x * x / (wd * wd)) * smoothstep(-0.12, 0.06, y) * (1.0 - smoothstep(0.3, 1.05, y));
  if (env < 0.02) { discard; }
  let p = vec2f(x * 5.0 + s, y * 4.0 - t * 2.4);
  let warp = fuN(p * 0.7 + vec2f(t * 0.4, 3.0));
  let nz = fuF(p + vec2f(warp * 1.4, warp * 0.6));
  let dens = smoothstep(0.32, 0.68, nz * 0.9 + env * 0.5 - 0.15) * smoothstep(0.03, 0.8, env);
  if (dens < 0.01) { discard; }
  //                                                             
  let nz2 = fuF((p + vec2f(warp * 1.4, warp * 0.6)) + vec2f(-x * 0.8, -0.45));
  let shade = clamp(0.75 + (nz - nz2) * 3.0, 0.3, 1.4);
  let rr = length(vec2f(i.loc.x, y));
  let fall = 1.0 / (1.0 + rr * rr * 12.0);
  let tint = mix(vec3f(1.0, 0.72, 0.42), vec3f(0.95, 0.93, 0.95), exp(-rr * 9.0));
  let a = clamp(dens * 0.8, 0.0, 0.75) * min(1.0, i.col.x * 1.4);
  let L = tint * (0.8 + 15.0 * fall) * shade * i.col.y * i.prm.y;
  return vec4f(safe(L * UNIT * a), a * 0.6);
}
`;
