export const TRACE_WGSL = /* wgsl */ `
struct Vox {
  eop: vec3f, efol: vec3f, gcov: vec3f, alb: vec3f, coh: f32, n: vec3f, ffrac: f32, ftr: vec3f, gtint: vec3f, occ: bool
};

fn unpackVox(a: vec4u, b: vec4u) -> Vox {
  var v: Vox;
  let x = unpack2x16float(a.x); let y = unpack2x16float(a.y); let z = unpack2x16float(a.z);
  let w = unpack2x16float(a.w);
  v.eop = vec3f(x, y.x); v.efol = vec3f(y.y, z);
  let al = unpack4x8unorm(b.x); v.alb = al.rgb; v.coh = al.a;
  let nn = unpack4x8snorm(b.y); v.n = nn.xyz; v.ffrac = nn.w * 0.5 + 0.5;
  let ft = unpack4x8unorm(b.z); v.ftr = ft.rgb;
  let gt = unpack4x8unorm(b.w); v.gtint = vec3f(gt.x, ft.a, gt.y);
  v.gcov = vec3f(w, gt.z * gt.z * 8.0);
  v.occ = any(a != vec4u(0u)) || gt.z > 0.0;
  return v;
}

fn voxIndex(c: vec3i) -> u32 { return u32(c.x) + VU.dims.x * (u32(c.y) + VU.dims.y * u32(c.z)); }
fn brickDims() -> vec3u { return (VU.dims.xyz + 3u) / 4u; }
fn inGrid(c: vec3i) -> bool { return all(c >= vec3i(0)) && all(c < vec3i(VU.dims.xyz)); }

fn folTau(v: Vox, d: vec3f, l: f32) -> f32 { return length(d * v.efol) * l; }

fn glassTau(v: Vox, d: vec3f, l: f32) -> vec3f {
  let gl = length(v.gcov);
  if (gl <= 1e-5) { return vec3f(0.0); }
  let k = dot(abs(d), v.gcov) * l;
  let ca = clamp(dot(abs(d), v.gcov) / gl, 0.05, 1.0);
  let f = 0.04 + 0.96 * pow(1.0 - ca, 5.0);
  let fr = 2.0 * f / (1.0 + f);
  return k * (vec3f(-log(max(1.0 - fr, 0.05))) - log(clamp(v.gtint, vec3f(0.05), vec3f(1.0))));
}
`;

export const MARCH_WGSL = /* wgsl */ `
fn march(ro: vec3f, d: vec3f, tStart: f32, tEnd: f32) -> f32 {
  let dims = vec3f(VU.dims.xyz);
  let inv = 1.0 / select(d, vec3f(1e-12), abs(d) < vec3f(1e-12));
  let ta = (vec3f(0.0) - ro) * inv; let tb = (dims - ro) * inv;
  let tmin3 = min(ta, tb); let tmax3 = max(ta, tb);
  var t = max(max(max(tmin3.x, tmin3.y), tmin3.z), tStart);
  let tExit = min(min(min(tmax3.x, tmax3.y), tmax3.z), tEnd);
  if (t >= tExit) { return tExit; }
  let stp = vec3i(sign(d));
  let ad = abs(d);
  var p = ro + d * t;
  var c = clamp(vec3i(floor(p)), vec3i(0), vec3i(VU.dims.xyz) - 1);
  let tDelta = 1.0 / max(ad, vec3f(1e-12));
  var tMax = t + (select(vec3f(c) + 1.0 - p, p - vec3f(c), stp < vec3i(0))) * tDelta;
  tMax = select(tMax, vec3f(1e30), ad < vec3f(1e-12));
  var iter = 0;
  loop {
    if (t >= tExit || iter > 4096) { break; }
    iter++;
    let b = vec3u(c) / 4u;
    if (!brickOcc(b)) {
      let bmin = vec3f(b * 4u); let bmax = bmin + 4.0;
      let pe = ro + d * t;
      let tx = select((bmax - ro) * inv, (bmin - ro) * inv, stp < vec3i(0));
      let txs = select(tx, vec3f(1e30), ad < vec3f(1e-12));
      let tn = min(min(txs.x, txs.y), txs.z);
      t = max(tn, t + 1e-4);
      if (t >= tExit) { break; }
      p = ro + d * (t + 1e-4);
      c = clamp(vec3i(floor(p)), vec3i(0), vec3i(VU.dims.xyz) - 1);
      let nb = vec3u(c) / 4u;
      if (all(nb == b)) {
        if (txs.x <= txs.y && txs.x <= txs.z) { c.x = select(i32(bmax.x), i32(bmin.x) - 1, stp.x < 0); }
        else if (txs.y <= txs.z) { c.y = select(i32(bmax.y), i32(bmin.y) - 1, stp.y < 0); }
        else { c.z = select(i32(bmax.z), i32(bmin.z) - 1, stp.z < 0); }
        if (!inGrid(c)) { break; }
      }
      let pn = ro + d * t;
      tMax = t + abs(select(vec3f(c) + 1.0 - pn, pn - vec3f(c), stp < vec3i(0))) * tDelta;
      tMax = select(tMax, vec3f(1e30), ad < vec3f(1e-12));
      continue;
    }
    let tn = min(min(tMax.x, tMax.y), tMax.z);
    let l = min(tn, tExit) - t;
    let vi = voxIndex(c);
    let v = loadVox(vi);
    if (v.occ && l > 0.0) {
      if (!visit(vi, v, t, l, d)) { return t; }
    }
    t = tn;
    if (tMax.x <= tMax.y && tMax.x <= tMax.z) { c.x += stp.x; tMax.x += tDelta.x; }
    else if (tMax.y <= tMax.z) { c.y += stp.y; tMax.y += tDelta.y; }
    else { c.z += stp.z; tMax.z += tDelta.z; }
    if (!inGrid(c)) { t = tExit; break; }
  }
  return min(t, tExit);
}
`;
