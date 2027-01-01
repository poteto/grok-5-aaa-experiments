export function volumeWGSL(light, two, sf, cal) {
  return /*wgsl*/ `struct SFV { @builtin(position) pos: vec4f, @location(0) o: vec4f,
  @location(1) @interpolate(flat) A: vec4f, @location(2) @interpolate(flat) B: vec4f,
  @location(3) @interpolate(flat) hi: vec4f, @location(4) @interpolate(flat) lo: vec4f, @location(5) @interpolate(flat) am: vec4f,
  @location(6) @interpolate(flat) D: vec4f, @location(7) @interpolate(flat) M: vec4f };
fn stfN(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SFV {
  let A = cfT[ii * 5u]; let B = cfT[ii * 5u + 1u]; let C = cfT[ii * 5u + 2u]; let D = cfT[ii * 5u + 3u]; let S = cfT[ii * 5u + 4u];
  let sw = D.z;
  let sp = floor(B.z); let hue = fract(B.z); let larch = sp < 0.5;
  let H = A.w * mix(1.0, ${two(sf.h)}, sw); let R = B.x * 1.15 * $vwide * ${two(cal.w)} * mix(1.0, ${two(sf.w)}, sw); let base = select(0.0, 0.1, larch) + (0.06 + 0.08 * $vvary) * fract(B.y * 17.1);
  let foot = H * base; let mid = A.xyz + vec3f(0.0, 0.5 * (H + foot), 0.0);
  let toC = frame.camPos.xyz - mid; let dist = length(toC); let V = toC / dist;
  let rgt = normalize(vec3f(V.z, 0.0, -V.x) + vec3f(1e-5, 0.0, 0.0)); let up = cross(V, rgt);
  let hs = max(sqrt(max(1.0 - V.y * V.y, 0.0)), 0.15);
  let hh = 0.5 * (H - foot) * 1.04; let bulge = R * abs(V.y);
  var lut = array<vec2f, 6>(vec2f(-0.9, 0.0), vec2f(0.9, 0.0), vec2f(-1.3, 0.3), vec2f(1.3, 0.3), vec2f(-0.4, 1.0), vec2f(0.4, 1.0));
  let c = lut[vi]; let fl = saturate(abs(V.y) * 1.6 - 0.3); 
  let qx = c.x * mix(1.0, 1.25 / abs(c.x), fl) * R; let qy = mix(-hh * hs - bulge, hh * hs + bulge * 0.8, c.y);
  let off = rgt * qx + up * qy + V * R * 0.4;
  ${light}
  let fpx = dist * frame.res.w * 2.0 / length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y));
  let k1 = saturate(R * 0.9 / fpx - 0.4);
  let ck = $calm * saturate(1.0 - (H / fpx - 8.0) / 24.0); let mean = mix(lo, hi, 0.45); hi = mix(hi, mean, ck); lo = mix(lo, mean, ck); shade *= 1.0 - 0.6 * ck;
  let o = off + vec3f(0.0, 0.5 * (H - foot), 0.0);
  let vh0 = -normalize(-V.xz + vec2f(1e-4)); let lh0 = normalize(frame.sunDir.xz + vec2f(1e-4));
  let fd0 = normalize(lh0 - vh0 * dot(lh0, vh0) * 0.6 + lh0 * 0.15 + vec2f(1e-4));
  return SFV(frame.viewProj * vec4f(mid + off, 1.0), vec4f(o, k1), vec4f(A.x, A.y + foot, A.z, 1.0 / (H - foot)), vec4f(R, B.y, cfPack(S, larch), 1.0 / max(fpx * 1.2, R * 0.08)),
    vec4f(hi, saturate((shade * H - foot) / (H - foot))), vec4f(lo, D.w), vec4f(am, sw), vec4f(-V, 1.0 / (hs * hs)), vec4f(fd0, max($turn, sw * ${two(sf.turn)}), sun));
}
fn stfProf(u: f32, l: f32, v: f32) -> f32 { let x = saturate(u); let w0 = 1.0 - x; let w = mix(w0, w0 * w0 * 1.15, max(v, 0.0)) ; let w2 = mix(w, sqrt(w0) * 0.9, max(-v, 0.0)); return mix(w2 * 1.08 * (1.0 + $vfull * w0 * w0), sqrt(w0) * (0.9 + 0.5 * saturate(x * 3.0)) * mix(1.0, w0, min(1.0, 0.7 + $vtaper + 0.3 * v)), l) * saturate(u * 12.0 + 0.4); }
fn stfBough(q: vec3f, sc: f32, lar: f32, seed: f32) -> vec3f {
  let p = vec3f(q.x, q.y + length(q.xz) * 0.6, q.z) * sc;
  let n = stfN(vec3f(p.x, p.y * mix(1.7, 1.2, lar), p.z) * 0.36 + seed * vec3f(13.7, 7.3, 3.1));
  let ph = fract((p.y + 0.22 * n.x + 0.15 * n.w) * mix(3.6, 2.4, lar) + seed * 9.0);
  let tier = mix(1.0, 0.75, lar); let lobe = mix(0.8, 1.1, lar);
  return vec3f((0.5 - ph) * 0.45 * tier + (n.x * 0.3 + n.w * 0.25) * lobe, (ph - 0.45) * 1.5 * tier + (n.w * 0.7 + n.z * 0.5) * lobe, n.y * 0.7 - n.w * 0.4 + (ph - 0.5) * tier);
}
@fragment fn fs(i: SFV) -> GOut {
  let d = i.D.xyz; let R = i.B.x; let pq = u32(i.B.z + 0.5); let lar = f32(pq & 1u); let inv = i.A.w; let dd = i.D.w;
  let snag = pq >= 64u && pq < 128u;
  let vv = (fract(i.B.y * 31.7) - 0.5) * 1.2 * $vvary;
  let s = -dot(i.o.xz, d.xz) * dd; let m0 = i.o.xyz + d * s;
  let la = fract(i.B.y * 57.3) * 6.2832; let lu = saturate(m0.y * inv);
  let m = m0 - vec3f(cos(la), 0.0, sin(la)) * R * 0.28 * $vvary * (lu * lu + 0.3 * sin(lu * 7.0 + la * 3.0));
  let lat = length(m.xz);
  let ihh = sqrt(dd);
  let front = saturate(-d.y * 2.0);
  let mf = m - d * (R * ihh * 0.6 * front);
  var r0 = R * max(stfProf(m.y * inv, lar, vv), stfProf(mf.y * inv, lar, vv) * 0.85 * min(1.0, front * 4.0));
  if (snag) { r0 = max(R * 0.22, r0 * (0.35 + 0.9 * step(0.7, fract(lu * 9.0 + la)))); }
  if (lat > r0 * 1.35) { discard; }
  let k1 = i.o.w * mix(1.0, select(${(+sf.grain[1]).toFixed(3)}, ${(+sf.grain[0]).toFixed(3)}, lar > 0.5), i.am.w); let sc = 1.0 / max(R, 2.0);
  let ch = sqrt(max(r0 * r0 - lat * lat, 0.0)) * ihh;
  let q = mix(m - d * ch, mf - d * ch * 0.3, front);
  let bq = stfBough(q, sc, lar, i.B.y) * k1;
  let bb = bq * vec3f($vrag, $vgrain, 1.0);
  let edge = r0 * (1.0 + bb.x * 0.85 - i.am.w * select(${(+sf.taper[1]).toFixed(3)}, ${(+sf.taper[0]).toFixed(3)}, lar > 0.5) * saturate(m.y * inv)) - lat;
  if (edge * i.B.w + 0.45 - max(bb.z - 0.5 + $vopen * lar, 0.0) * mix(0.8, 1.6 + $vopen * 2.0, lar) - x_leaf_farGap(lar > 0.5, max(bb.z + 0.2, 0.0) * 1.5) < 0.5 + 0.3 * (ign(i.pos.xy) - 0.5)) { discard; }
  let u = saturate(q.y * inv); let cl = bb.y;
  let nr = normalize(vec3f(q.x, 0.35 * r0 + 1e-3, q.z));
  let wl = saturate((dot(nr, frame.sunDir.xyz) + 0.4) / 1.4 + cl * 0.3);
  let outside = saturate((u - i.hi.w + cl * 0.07) * 5.0 + 0.5) * 0.95 + 0.05;
  let open = mix($deep, 1.05, smoothstep(0.1, 0.9, u)) * (1.0 - i.lo.w * (1.0 - u)) * clamp(0.95 + 0.35 * cl, 0.45, 1.35);
  let w = i.A.xyz + q;
  let hard = wl * wl;
  let side = dot(q.xz / max(r0, 0.3), i.M.xy);
  let lit = mix(hard, smoothstep(0.35 - $vsoft, 1.0 - $vsoft, side + cl * 0.4 + (u - 0.5) * 0.4), i.M.z);
  let sky = mix(0.5, 1.0, u) * max(0.2, 1.0 + $skySide * clamp(side, -1.0, 1.0) * (1.0 - 0.6 * i.M.w));
  var xc = (mix(i.lo.rgb, i.hi.rgb, lit) * outside + i.am.rgb * sky) * open;
  if (x_leaf_onF()) { xc = x_leaf_farC(xc, lar > 0.5, cl, u, i.B.y); }
  xc = cfGrade(xc, i.B.z);
  return makeOut(xc, w, w);
}`;
}
