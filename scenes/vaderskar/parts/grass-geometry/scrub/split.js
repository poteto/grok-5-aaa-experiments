const sub = (s, a, b) => {
  if (!s.includes(a)) throw new Error('split: missing ' + a);
  return s.replace(a, b);
};

const CLIP = /*wgsl*/ `
fn cvStates() -> GOut { return gOutAL(vec3f(0.0), 1.0, vec3f(0.0), vec3f(0.0), 0.0); }
fn cvClip(p: vec3f, pull: f32) -> vec4f {
  var clip = gViewProj() * vec4f(p, 1.0);
  let cp = gPullClip(p, pull);
  clip.z = cp.z / cp.w * clip.w;
  return clip;
}`;

export function splitCover(code, vis) {
  try {
    const at = code.indexOf('// Cover on its own');
    if (at < 0) return null;
    const head = code.slice(0, at) + CLIP;
    for (const l of [
      'let fp = sqrt(length(gx) * length(gy)) * 256.0;',
      'let lim = min(1.0, 32.0 / max(fp, 1e-4)) * 0.8;',
      'let far = smoothstep(3.0, 24.0, fp);',
      'f.cov = clamp((t.a - 0.4) * mix(2.4, 3.0, far) + 0.5, 0.0, 1.0);',
      'f.alb = mix(i.lit, i.lit2.rgb, t.b * 0.7) * (1.0 + (t.g - 0.5) * (0.6 + 0.8 * far)) * 0.95;',
      'f.sh = mix(0.72, max(0.72 + (t.r * 1.15 - 0.72) * (1.0 + 0.8 * far), 0.2), ss_);',
      'let direct = f.alb * E * (f.dif * f.sh) + f.alb * vec3f(1.0, 1.0, 0.3) * E * (c.uv.w * f.sh * 0.6);',
    ])
      sub(code, l, l);
    const mat =
      sub(sub(head, 'if (vi < nmat) {', 'if (true) {'), 'if (i.cell.y < 0.5) {', 'if (false) {') +
      /*wgsl*/ `
struct CvMO {
  @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) amb: vec4f, @location(2) tr: vec4f, @location(3) ins: vec4f, @location(4) @interpolate(flat) gi: f32
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> CvMO {
  let r = cvVert(vi, cvV[inst]);
  let p = r.o.p;
  let ins = gAirIn(p);
  return CvMO(cvClip(p, r.pull), r.o.uv, vec4f(gAmbient(r.ap, r.an) * scU.b.x, ${vis}(r.sp)), vec4f(gAirT(p), r.o.lit.x), vec4f(ins, r.o.lit.y), r.o.cell.w);
}
@fragment fn fs(c: CvMO) -> GOut {
  var i: ScVO; i.uv = c.uv; i.cell = vec4f(0.0, 1.0, 0.0, c.gi); i.lit = vec3f(c.tr.w, c.ins.w, 0.0);
  let gx = dpdx(c.uv.xy); let gy = dpdy(c.uv.xy);
  let f = cvFrag(i, gx, gy);
  if (f.cov < 0.03) { discard; }
  let E = gSunE() * c.amb.w;
  let direct = f.alb * E * (f.dif * f.sh) + f.alb * vec3f(1.0, 1.0, 0.3) * E * (c.uv.w * f.sh * 0.6);
  let amb = f.alb * c.amb.rgb * f.sh;
  let dl = dot(direct, vec3f(0.3, 0.6, 0.1)); let al = dot(amb, vec3f(0.3, 0.6, 0.1));
  return gOutAV(gLookC(direct + amb) * c.tr.rgb + c.ins.rgb, f.cov, vec2f(0.0), dl / max(dl + al, 1e-5), c.pos);
}`;
    const card =
      sub(head, 'if (vi < nmat) {', 'if (false) {') +
      /*wgsl*/ `
struct CvKO {
  @builtin(position) pos: vec4f, @location(0) uv: vec3f, @location(1) a: vec4f, @location(2) b: vec4f, @location(3) m: vec4f
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> CvKO {
  var o: CvKO;
  let r = cvVert(vi, cvV[inst]);
  if (r.dead) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  var p = r.o.p; var q = r.o.q;
  let wk = r.wk * scU.a.w;
  if (wk > 0.0005) {
    for (var i = 0; i < 2; i++) {
      let a = scWind(r.root, select(gTime(), gPrevTime(), i == 1), r.wph) * wk;
      let d = vec3f(a.x, -0.3 * length(a), a.y);
      if (i == 0) { p += d; } else { q += d; }
    }
  }
  o.pos = cvClip(p, r.pull);
  let E = gSunE() * ${vis}(r.sp);
  let sun = E * (r.o.uv.z + vec3f(1.0, 1.0, 0.3) * (r.o.uv.w * 0.6));
  let amb = gAmbient(r.ap, r.an) * scU.b.x;
  let k = (sun + amb) * 0.95;
  let c0 = r.o.lit * k; let c1 = r.o.lit2.rgb * k;
  let T = gAirT(p); let ins = gAirIn(p);
  let w3 = vec3f(0.3, 0.6, 0.1);
  let dl = dot(r.o.lit * sun, w3); let al = dot(r.o.lit * amb, w3);
  o.uv = vec3f(r.o.uv.xy, r.o.cell.x);
  o.a = vec4f(gLookC(c0) * T, ins.x);
  o.b = vec4f(gLookC(c1) * T, ins.y);
  o.m = vec4f(gVertMotion(p, q), ins.z, dl / max(dl + al, 1e-5));
  return o;
}
@fragment fn fs(i: CvKO) -> GOut {
  let gx = dpdx(i.uv.xy); let gy = dpdy(i.uv.xy);
  let ss_ = min(scU.a.z, 1.0);
  let fp = sqrt(length(gx) * length(gy)) * 256.0;
  let lim = min(1.0, 32.0 / max(fp, 1e-4)) * 0.8;
  let t = textureSampleGrad(cvC, scS, i.uv.xy, i32(i.uv.z + 0.5), gx * lim, gy * lim);
  let far = smoothstep(3.0, 24.0, fp);
  let cov = clamp((t.a - 0.4) * mix(2.4, 3.0, far) + 0.5, 0.0, 1.0);
  if (cov < 0.03) { discard; }
  let sh = mix(0.72, max(0.72 + (t.r * 1.15 - 0.72) * (1.0 + 0.8 * far), 0.2), ss_);
  let col = mix(i.a.rgb, i.b.rgb, t.b * 0.7) * ((1.0 + (t.g - 0.5) * (0.6 + 0.8 * far)) * sh) + vec3f(i.a.w, i.b.w, i.m.z);
  return gOutAV(col, cov, i.m.xy, i.m.w, i.pos);
}`;
    return { mat, card };
  } catch (e) {
    console.warn(String(e));
    return null;
  }
}
