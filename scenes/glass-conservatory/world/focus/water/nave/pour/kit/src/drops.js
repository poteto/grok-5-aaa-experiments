export const DROPS = /* wgsl */ `
@group(0) @binding(12) var<storage, read> D: array<vec4f>;
@group(0) @binding(13) var zT: texture_2d<f32>;
@group(0) @binding(14) var sceneT: texture_2d<f32>;
struct DO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) e: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> DO {
  var o: DO; o.pos = vec4f(2, 2, 2, 1);
  let i = ii / KIDS + u32(F.k4.w); let kid = ii % KIDS;
  let A = D[i * 3u]; let B = D[i * 3u + 1u]; let C = D[i * 3u + 2u];
  let h = hash3(vec3u(i, kid, 3u)); let h2 = hash3(vec3u(i, kid, 9u));
  var age = F.k16.w - A.x;
  if (age < 0.0 || age > A.y) { return o; }
  let hb = hash3(vec3u(i / 6u, 1u, 77u));
  if (hb.x > F.k11.z * select(1.0, 2.0, C.z < 0.5 || C.z > 1.5)) { return o; }
  if (length(B.yw) > 2.2 && hb.y > 0.3) { return o; }
  if (A.w > 0.5 && hb.z > 0.5) { return o; }
  if (A.w > 0.6 && A.z < 0.12) { return o; }
  var x0 = vec3f(A.zw, B.x); var v0 = B.yzw; var k = max(C.x, 0.02);
  var r = C.y * F.k4.x * (0.6 + 1.3 * h.x * h.x * h.x);
  let cls = C.z;
  var alpha = 1.0;
  if (kid > 0u) {
    let sp = length(v0);
    let spread = select(0.18, 0.2, cls < 0.5);
    v0 += (h - 0.5) * 2.0 * spread * (0.4 + sp * 0.5) + v0 * (h2.x - 0.5) * 0.15;
    x0 += (h2 - 0.5) * r * 4.0;
    r *= 0.35 + 0.5 * h2.y * h2.y;
    k *= 1.0 + 0.6 * h.z;
    age = max(age - h2.z * 0.01, 0.0);
  }
  let vinf = WIND + vec3f(0, -9.81 / k, 0);
  let ex = exp(-k * age);
  let p = x0 + vinf * age + (v0 - vinf) * (1.0 - ex) / k;
  let v = vinf + (v0 - vinf) * ex;
  alpha *= smoothstep(0.0, 0.02, age) * (1.0 - smoothstep(A.y - 0.03, A.y, age));
  if (cls > 1.5) { r *= 1.0 + age * 2.0; alpha *= 0.3 * (1.0 - age / A.y); }
  let toC = p - F.cam.xyz; let z = dot(toC, F.fwd.xyz); if (z < 0.05) { return o; }
  let px = 2.0 * z * F.right.w * F.res.w;
  let rr = max(r, px * 0.7);
  let cover = (r * r) / (rr * rr);
  let vd = normalize(toC);
  let tv = v - vd * dot(v, vd); let tl = length(tv);
  let ax = select(F.up.xyz, tv / max(tl, 1e-5), tl > 1e-3);
  let sd = normalize(cross(vd, ax));
  let blur = tl * SHUTTER * 0.5 * (0.3 + 1.2 * h.z * h.z);
  let hl = rr + blur;
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = cs[vi];
  o.pos = F.vp * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let l = light(p);
  let w = inGrid(p);
  let vis = mix(1.0, l.w, w);
  let rnd = normalize(h * 2.0 - 1.0 + vec3f(0, 0.6, 0));
  let gathered = env(normalize(vd + rnd * 0.9), 3.0);
  let dc = wDrop(cls, r, h2.x, vd, l.x * w, l.y * w, vis);
  var c = dc.rgb / max(dc.a, 1e-3);
  c = c * (0.4 + 1.2 * h.y * h.y) + gathered * 0.5;
  alpha *= dc.a * 1.4;
  let a = alpha * cover * mix(1.0, rr / hl, 0.85) * F.k4.y;
  o.q = q; o.c = vec4f(c * F.k4.z, a); o.e = vec4f(length(toC), hl / rr, 0, 0);
  return o;
}
@fragment fn fs(i: DO) -> @location(0) vec4f {
  let uv = i.pos.xy * F.res.zw;
  let zz = textureSampleLevel(zT, clp, uv, 0.0).x;
  let vis = saturate((zz - i.e.x) / 0.01 + 0.5);
  let y = max(abs(i.q.y) * i.e.y - (i.e.y - 1.0), 0.0);
  let d = length(vec2f(i.q.x, y));
  let prof = saturate(1.0 - d * d); let along = 0.55 + 0.45 * (i.q.y * 0.5 + 0.5);
  let a = prof * prof * 1.4 * along * i.c.a * vis;
  return vec4f(i.c.rgb * a, a);
}`;
