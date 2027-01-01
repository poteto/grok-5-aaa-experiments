export const ANCHORS = {
  bed: 'let gb = m_bed(sy - mB.x * 10.0); let wy2 = m_warpY(sy / 13.0 + 7.0);',
  mask: /let ks = [\d.]+ \* amt \* mix\(0\.15, 1\.0, lat\);/,
};

export const WALLS = /* wgsl */ `
@in uniform gl_su: vec4f;
var<private> gl_bed: vec4f;
var<private> gl_at: vec4f;

fn gl_step(e: f32, x: f32, aa: f32) -> f32 { return sat((x - e) / aa + 0.5); }

var<private> gl_id: vec2i;
fn gl_cell(p: vec2f, W: f32, ci: i32) -> vec3f {
  let o = h22(vec2i(ci, 911));
  let a = 0.35 + (o.x - 0.5) * 0.5; let cs = vec2f(cos(a), sin(a));
  var q = vec2f(dot(p, cs), dot(p, vec2f(-cs.y, cs.x))) / W + o * 37.0;
  q.x += q.y * (o.y - 0.5) * 0.9 + 0.25 * sin(q.y * 1.9 + o.x * 6.0);
  let row = floor(q.y);
  q.x += h21(vec2i(i32(row), ci)) * 3.0;
  q.x += 0.3 * sin(q.x * 1.3 + row) + 0.12 * sin(q.x * 2.9 + row * 2.0);
  let i = floor(q); let f = q - i;
  gl_id = vec2i(i) + vec2i(ci * 131, ci * 71);
  let e = min(f, 1.0 - f);
  return vec3f(f - 0.5, min(e.x, e.y));
}

fn gl_apply(s: ptr<function, SurfacePoint>, mo: ptr<function, Material>, n0: vec3f) {
  let K = gl_su; var m = *mo; let p = (*s).p; let fp = (*s).fp;
  let b = gl_bed; let at = gl_at;

  let k0 = at.z * mix(0.7, 1.0, at.w) * mix(0.8, 1.0, smoothstep(0.2, 0.7, b.y))
    * smoothstep(260.0, 380.0, distance(p.xz, VENT.xz)) * smoothstep(90.0, 160.0, distance(p.xz, vec2f(310.0, 250.0)))
    * (1.0 - sat(m.ext.x * 4.0)) * (1.0 - sat(m.wrap * 2.0));
  if (k0 <= 0.01) { return; }

  let pid = floor((at.x - b.z * b.w) * 0.25 + 0.5);
  let nc = clamp(floor(b.w / 46.0 + 0.2), 1.0, 3.0);
  let w = (b.z + 0.07 * sin(b.z * 6.2832 + pid) * sin(b.z * 3.1416)) * nc; let j = clamp(floor(w), 0.0, nc - 1.0);
  let u = w - j; let T = b.w / nc; let ci = i32(pid + j * 1000.0);
  let rb = h22(vec2i(ci, 17));
  let W = mix(36.0, 85.0, rb.x) * mix(0.8, 1.3, b.y);
  let c = gl_cell(p.xz, W, ci);
  let r = h33(vec3i(gl_id, 5)); let r2 = h33(vec3i(gl_id, 9));

  let run = smoothstep(0.25, 0.45, vnoise(p.xz / 200.0 + rb * 50.0, 0) + (b.y - 0.5) * 0.3);
  let k = k0 * mix(0.4, 1.0, run) * mix(0.7, 1.0, r2.z) * (1.0 - smoothstep(0.08, 0.25, fp / T));

  let hz = normalize(n0.xz + vec2f(1e-4, 0)); let tg = vec2f(-hz.y, hz.x);
  let aa = clamp(fp * 1.2 / T, 0.004, 0.2);
  let A = 0.16 + 0.1 * (1.0 - b.y) + 0.06 * rb.y + (r.z - 0.5) * 0.08;
  let B = 0.88 - 0.1 * r.x;
  let up = gl_step(A, u, aa); let face = up * (1.0 - gl_step(B, u, aa)); let tread = 1.0 - face;
  let v = sat((u - A) / (B - A));
  let cw = c.x * 0.8 + c.y * 0.6;
  let uc = min(0.1 + 0.1 * r2.x, 7.0 / T) * step(0.35, r2.y + b.y * 0.3) * sat(4.0 - abs(cw + (r.x - 0.5) * 0.3) * 7.0);
  let under = face * (1.0 - gl_step(uc, v, aa * 1.3)) * step(0.01, uc);
  let side = gl_step((r2.z - 0.5) * 0.5 + (v - 0.5) * (r.z - 0.5) * 0.5, cw, clamp(fp / W, 0.004, 0.2));
  let yaw = (r.z - 0.5) * 1.1 + step(0.4, r2.y) * (side - 0.5) * (0.6 + 0.5 * r2.x) * select(-1.0, 1.0, r.x > 0.3);
  let fh = normalize(hz + tg * yaw);
  let nf = normalize(vec3f(fh.x, n0.y * 0.2 + (r2.x - 0.5) * 0.35 - under * 0.7, fh.y));
  let nl = normalize(vec3f(hz.x + tg.x * yaw * 0.3, 0.9, hz.y + tg.y * yaw * 0.3));
  var n = normalize(mix(nl, nf, face));
  let jw = max(0.03, fp / W);
  let joint = (1.0 - smoothstep(jw * 0.4, jw, c.z)) * face * sat(0.05 / jw) * step(0.5, r.x);

  let key = normalize(vec2f(SUN.x, SUN.z) + tg * 0.35);
  let fac = clamp(dot(n.xz - n0.xz * (length(n.xz) / max(length(n0.xz), 0.1)), key) * 1.3, -0.7, 0.7);
  let thrown = (1.0 - up) * gl_step(max(0.55, 1.0 - 5.0 / (A * T)), u / A, aa * 5.0);
  let lip = tread * (1.0 - thrown);

  let f2 = fract(at.y); let h2 = m_hash1(at.y + 300.0); let a2 = clamp(fp / 13.0, 0.01, 0.4);
  let k2 = (1.0 - smoothstep(K.y * 0.4, K.y, fp)) * step(0.5, h2 + (r.y - 0.5) * 0.6) * face * (1.0 - under);
  let l2 = gl_step(0.86, f2, a2) * k2; let u2 = (1.0 - gl_step(0.14, f2, a2)) * k2;
  n = normalize(n + vec3f(0, 0.5 * l2 - 0.4 * u2, 0));

  var f3 = 0.0; var j3 = 0.0;
  let k3 = (1.0 - smoothstep(0.35, 0.8, fp)) * face;
  if (k3 > 0.01) {
    let c3 = gl_cell(p.xz + vec2f(p.y * 0.6, p.y * 0.4), 14.0, ci + 57 + i32(floor(at.y)));
    let r3 = h33(vec3i(gl_id, 13));
    let d3 = tg * (r3.x - 0.5) * 1.2;
    f3 = clamp(dot(d3, key) * 1.6, -0.6, 0.6) * k3;
    j3 = (1.0 - smoothstep(0.02, 0.05 + fp / 14.0, c3.z)) * step(0.5, r3.y) * k3;
    n = normalize(n + vec3f(d3.x, (r3.z - 0.5) * 0.4, d3.y) * 0.5 * k3);
  }

  var ao = 0.3 * lip - 0.08 * face + 0.8 * fac * face - 1.0 * under - 0.7 * thrown - 0.5 * joint + 0.15 * l2 - 0.4 * u2 + 0.6 * f3 - 0.4 * j3 + 0.1;
  let sh = 0.3 * lip + 1.0 * fac * face - 1.6 * under - 1.2 * thrown - 0.9 * joint + 0.15 * l2 - 0.6 * u2 + 0.8 * f3 - 0.6 * j3 + 0.16;
  let tone = (r.y - 0.5) * 0.2 * face + (h2 - 0.5) * 0.2 * k2 - 0.15 * under;

  let far = mix(0.75, 1.5, smoothstep(0.2, 1.0, fp));
  let g = k * K.x * far;
  ao *= g;
  ao = select(max(ao, -1.6), min(ao, 0.7), ao > 0.0);
  let kn = min(k * K.x, 1.0) * K.z * mix(0.6, 1.0, smoothstep(0.2, 0.6, fp));
  let n1 = normalize(mix(n0, n, kn));
  var nn = normalize(n1 + (m.n - n0) * mix(1.0, 0.9, kn * face));
  let nv = dot(nn, (*s).v); if (nv < 0.05) { nn = normalize(nn + (*s).v * (0.05 - nv)); }
  m.n = nn;
  m.occ *= exp2(ao);
  m.sunOcc *= exp2(clamp(sh * g, -2.8, 0.7));
  m.albedo *= 1.0 + tone * min(g, 1.3);
  (*s).n = normalize(mix((*s).n, n1, 0.4));
  *mo = m;
}
`;
