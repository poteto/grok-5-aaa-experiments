//
//
//
//
//
const f = (v) => (+v).toFixed(4);
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
export function material(Z) {
  const m = { fsize2: 3.1, key: [0.3, 0.8, -0.5], keyK: 0.8, tone: 1.2, ...Z.mat };
  return /*wgsl*/ `
@group(1) @binding(8) var arFrac: texture_2d<f32>;
@group(1) @binding(9) var arGrain: texture_2d<f32>;
fn arF(q: vec2f, a: vec2f, b: vec2f) -> vec3f { return textureSampleGrad(arFrac, fRep, q, a, b).rgb - 0.5; }
fn arG(q: vec2f, a: vec2f, b: vec2f) -> vec3f { return textureSampleGrad(arGrain, fRep, q, a, b).rgb - 0.5; }
struct ArT { g: vec3f, t: f32 };
// One octave of fracture on three axes. Returns the world gradient and the tone.
fn arTri(p: vec3f, dx: vec3f, dy: vec3f, w: vec3f, s: f32, o: f32, U: vec3f, W: vec3f) -> ArT {
  let Y = vec3f(0.0, 1.0, 0.0);
  var g = vec3f(0.0); var t = 0.0;
  if (w.x > 0.02) { let a = arF(p.zy * s + 0.37 + o, dx.zy * s, dy.zy * s); g += (W * a.x + Y * a.y) * w.x; t += a.z * w.x; }
  if (w.y > 0.02) { let a = arF(p.xz * s + 0.71 + o, dx.xz * s, dy.xz * s); g += (U * a.x + W * a.y) * w.y; t += a.z * w.y; }
  if (w.z > 0.02) { let a = arF(p.xy * s + o, dx.xy * s, dy.xy * s); g += (U * a.x + Y * a.y) * w.z; t += a.z * w.z; }
  return ArT(g, t);
}
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  if (I.aux.b > 0.5) { return O; }
  let ca = ${f(Z.axis[0])}; let sa = ${f(Z.axis[1])};
  let U = vec3f(ca, 0.0, sa); let W = vec3f(-sa, 0.0, ca); let Y = vec3f(0.0, 1.0, 0.0);
  let p = vec3f(dot(I.p, U), I.p.y, dot(I.p, W));
  let dx = vec3f(dot(I.dx, U), I.dx.y, dot(I.dx, W)); let dy = vec3f(dot(I.dy, U), I.dy.y, dot(I.dy, W));
  var gf = normalize(cross(I.dx, I.dy) + I.gn * 1e-9); if (dot(gf, I.gn) < 0.0) { gf = -gf; }
  let g = normalize(mix(gf, I.gn, 0.5));
  let gl = vec3f(dot(g, U), g.y, dot(g, W));
  var w = pow(abs(gl), vec3f(8.0)); w /= (w.x + w.y + w.z + 1e-6);
  let foot = sqrt(max(length(I.dx) * length(I.dy), 1e-10));
  let hasA = fu.a.x > 0.5;
  var st = 1.0; var near = 0.0;
  if (hasA) {
    // metres covered by one texel along the most stretched direction of the chart
    let dim = vec2f(textureDimensions(fCol));
    let a = I.ux * dim; let b = I.uy * dim;
    let det = a.x * b.y - a.y * b.x;
    let tx = max(fu.n.w, 0.01);
    st = I.aux.g;
    if (abs(det) > 1e-8) {
      let tu = (I.dx * b.y - I.dy * a.y) / det; let tv = (I.dy * a.x - I.dx * b.x) / det;
      let aa = dot(tu, tu); let bb = dot(tv, tv); let ab = dot(tu, tv);
      let big = sqrt(max(0.5 * (aa + bb) + sqrt(0.25 * (aa - bb) * (aa - bb) + ab * ab), 0.0));
      st = max(st, smoothstep(1.7, 3.2, big / tx));
      near = 1.0 - smoothstep(0.5, 1.6, foot / big);
    } else { st = 1.0; }
  }
  let A = arTri(p, dx, dy, w, ${f(1 / m.fsize)}, 0.0, U, W);
  let B = arTri(p, dx, dy, w, ${f(1 / m.fsize2)}, 0.53, U, W);
  // finer octave and grain
  let s2 = ${f(1 / m.gsize)};
  let gx = arG(p.zy * s2, dx.zy * s2, dy.zy * s2);
  let gy = arG(p.xz * s2 + 0.5, dx.xz * s2, dy.xz * s2);
  let gz = arG(p.xy * s2 + 0.21, dx.xy * s2, dy.xy * s2);
  let gr = gx * w.x + gy * w.y + gz * w.z;
  let gp = (W * gx.x + Y * gx.y) * w.x + (U * gy.x + W * gy.y) * w.y + (U * gz.x + Y * gz.y) * w.z;
  let fresh = I.aux.r;
  // fracture gathers in some places and thins in others
  let zone = arG(p.xy / 61.0 + p.z / 83.0, dx.xy / 61.0, dy.xy / 61.0).z;
  let vary = clamp(1.0 + zone * 5.0, 0.55, 1.4);
  let crag = step(0.12, I.aux.b);
  let k = mix(${f(m.fine)} * vary * (1.0 + 0.5 * crag), ${f(m.fill)}, max(st, near * 0.5)) * mix(1.0, 0.65, fresh);
  let k2 = k * mix(0.6, 1.0, max(st, near));
  var alb = I.albedo;
  var n0 = I.n;
  var cav = I.cav;
  if (hasA && st > 0.0) {
    let bl = textureSampleLevel(fCol, fS, I.uv, 3.5).rgb;
    alb = mix(alb, bl * bl, st * 0.8);
    n0 = normalize(mix(I.n, g, st * 0.85));
    cav = mix(cav, textureSampleLevel(fLit, fS, I.uv, 3.0).g, st * 0.7);
  }
  let pert = A.g * k * 1.5 + B.g * k2 * 1.1 + gp * ${f(m.grain)} * 1.5;
  let tilt = -(pert - n0 * dot(pert, n0));
  let n = normalize(n0 + tilt);
  let tt = A.t * k + B.t * k2 * 0.7;
  // in shade the added facets take light from a sky key of their own
  let sh = 1.0 - saturate(I.sun * saturate(dot(n0, ${v3(Z.sun)}) * 4.0 + 0.3));
  let key = clamp(dot(tilt, ${v3(m.key)}) * ${f(m.keyK)}, -0.35, 0.4) * sh;
  alb *= max(0.3, 1.0 + tt * ${f(m.tone)} + gr.z * ${f(m.grain)} + key);
  cav *= clamp(1.0 + min(tt, 0.0) * 1.5, 0.5, 1.0);
  // turf in crisp patches, only where the ground lies flat enough to hold it
  let turf = I.aux.a;
  let e = clamp(foot * 1.2, 0.02, 0.2);
  let gm = smoothstep(0.55 - e, 0.55 + e, turf + A.t * 1.2 + gr.z * 0.6) * step(0.05, turf) * smoothstep(0.55 - 0.2 * crag, 0.72 - 0.2 * crag, I.gn.y) * (1.0 - st * 0.7 * (1.0 - crag));
  let dry = smoothstep(-0.15, 0.2, arF(p.xz / 47.0 + p.y / 90.0, dx.xz / 47.0, dy.xz / 47.0).z);
  let grass = mix(vec3f(0.07, 0.075, 0.035), vec3f(0.13, 0.11, 0.055), dry) * max(0.3, 1.0 + gr.z * 2.0 + A.t * 1.2);
  O.albedo = mix(alb, grass, gm);
  O.n = normalize(mix(n, normalize(I.gn + gp), gm * 0.7));
  O.cav = cav;
  O.rough = mix(I.rough, 0.95, gm);
  return O;
}`;
}
