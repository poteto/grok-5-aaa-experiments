//
//
//
const f = (v) => (+v).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
export function ledgeMat(P) {
  const p = {
    calm: 0.5,
    busy: 1.2,
    s1: 9,
    s2: 2.3,
    k1: 1.0,
    k2: 0.8,
    tone: 1.1,
    key: [-0.3, 0.9, 0.33],
    keyK: 0.35,
    streak: 0.3,
    grain: 0.5,
    gain: 1,
    ...P,
  };
  return /*wgsl*/ `
@group(1) @binding(8) var ledgeA: texture_2d<f32>;
@group(1) @binding(9) var ledgeB: texture_2d<f32>;
@group(1) @binding(10) var ledgeM: texture_2d<f32>;
@group(1) @binding(11) var ledgeG: texture_2d<f32>;
struct ledgeT { g: vec3f, t: f32 };
fn ledgeTri(w1: bool, p: vec3f, dx: vec3f, dy: vec3f, w: vec3f, s: f32, o: f32) -> ledgeT {
  var g = vec3f(0.0); var t = 0.0;
  let q = p * s + o; let a = dx * s; let b = dy * s;
  if (w.x > 0.03) { var c: vec3f; if (w1) { c = textureSampleGrad(ledgeA, fRep, q.zy, a.zy, b.zy).rgb; } else { c = textureSampleGrad(ledgeB, fRep, q.zy, a.zy, b.zy).rgb; } c -= 0.5; g += vec3f(0.0, c.y, c.x) * w.x; t += c.z * w.x; }
  if (w.y > 0.03) { var c: vec3f; if (w1) { c = textureSampleGrad(ledgeA, fRep, q.xz + 0.37, a.xz, b.xz).rgb; } else { c = textureSampleGrad(ledgeB, fRep, q.xz + 0.37, a.xz, b.xz).rgb; } c -= 0.5; g += vec3f(c.x, 0.0, c.y) * w.y; t += c.z * w.y; }
  if (w.z > 0.03) { var c: vec3f; if (w1) { c = textureSampleGrad(ledgeA, fRep, q.xy + 0.61, a.xy, b.xy).rgb; } else { c = textureSampleGrad(ledgeB, fRep, q.xy + 0.61, a.xy, b.xy).rgb; } c -= 0.5; g += vec3f(c.x, c.y, 0.0) * w.z; t += c.z * w.z; }
  return ledgeT(g, t);
}
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  if (I.uv.y < -0.5) {
    // gravel bed draped on the ground
    let g1 = textureSampleGrad(ledgeG, fRep, I.p.xz / 3.2, I.dx.xz / 3.2, I.dy.xz / 3.2).rgb - 0.5;
    let q3 = vec2f(I.p.z, -I.p.x) / 7.5 + 0.3;
    let g2 = textureSampleGrad(ledgeG, fRep, q3, vec2f(I.dx.z, -I.dx.x) / 7.5, vec2f(I.dy.z, -I.dy.x) / 7.5).rgb - 0.5;
    let mk = textureSampleGrad(ledgeM, fRep, I.p.xz / 9.0, I.dx.xz / 9.0, I.dy.xz / 9.0).rgb - 0.5;
    let sel = smoothstep(-0.1, 0.15, mk.r + (I.aux.g - 0.5));
    let gg = mix(g1.xy, vec2f(-g2.y, g2.x), sel); let gt = mix(g1.z, g2.z, sel) + g1.z * 0.4 * sel;
    let tl = -vec3f(gg.x, 0.0, gg.y) * 1.6;
    let ky = clamp(dot(tl, ${v3(p.key)}) * 0.4, -0.2, 0.2);
    let bed = smoothstep(0.42, 0.58, I.aux.r + mk.g * 0.8 + gt * 0.9);
    let ga = I.albedo * max(0.4, 1.0 + gt * 1.1 + ky);
    let moss = vec3f(0.035, 0.045, 0.022) * max(0.3, 1.0 + g1.z * 1.5 + mk.g);
    O.albedo = mix(moss, ga, bed);
    O.n = normalize(I.n + tl * mix(0.4, 1.0, bed));
    O.cav = I.cav * clamp(1.0 + min(gt, 0.0) * 1.8, 0.5, 1.0);
    return O;
  }
  let X = ${v3(p.X)}; let Y = ${v3(p.Y)}; let Z = ${v3(p.Z)};
  let R = mat3x3f(X, Y, Z); let Rt = transpose(R);
  var gf = normalize(cross(I.dx, I.dy) + I.gn * 1e-9); if (dot(gf, I.gn) < 0.0) { gf = -gf; }
  let g = normalize(mix(I.gn, gf, 0.35));
  let gl = Rt * g;
  var w = pow(abs(gl), vec3f(12.0)); w /= (w.x + w.y + w.z + 1e-6);
  let loose = step(0.5, I.uv.y);
  let ds = max(I.uv.x, 0.2);
  let pl = Rt * I.p + vec3f(I.uv.y * 37.0 * loose); let dx = Rt * I.dx; let dy = Rt * I.dy;
  let fresh = I.aux.r; let dmg = I.aux.g;
  let A = ledgeTri(true, pl, dx, dy, w, 1.0 / (${f(p.s1)} * ds), 0.0);
  let B = ledgeTri(false, pl, dx, dy, w, 1.0 / (${f(p.s2)} * ds), 0.29);
  // masks in world space: streaks run plumb
  var wm = pow(abs(g), vec3f(6.0)); wm /= (wm.x + wm.y + wm.z + 1e-6);
  let ms = 1.0 / (7.0 * ds);
  let mq = select(I.p.xy, I.p.zy, wm.x > wm.z); let ma = select(I.dx.xy, I.dx.zy, wm.x > wm.z); let mb = select(I.dy.xy, I.dy.zy, wm.x > wm.z);
  let top = wm.y > 0.6;
  let q2 = select(mq, I.p.xz, top); let a2 = select(ma, I.dx.xz, top); let b2 = select(mb, I.dy.xz, top);
  let Mk = textureSampleGrad(ledgeM, fRep, q2 * ms, a2 * ms, b2 * ms).rgb - 0.5;
  let gs = 1.0 / (0.9 * ds);
  let Gr = textureSampleGrad(ledgeM, fRep, q2 * gs, a2 * gs, b2 * gs).b - 0.5;
  let kd = mix(${f(p.calm)}, ${f(p.busy)}, dmg) * mix(1.0, 0.85, fresh);
  let k1 = ${f(p.k1)} * kd * mix(1.0, 0.5, loose); let k2 = ${f(p.k2)} * mix(0.8, 1.2, dmg);
  let pert = R * (A.g * k1 + B.g * k2) * 2.0;
  let tilt = -(pert - I.n * dot(pert, I.n));
  var n = normalize(I.n + tilt);
  let tt = A.t * k1 + B.t * k2;
  let L = ${v3(p.sun)};
  let sh = 1.0 - saturate(I.sun * saturate(dot(I.n, L) * 4.0 + 0.3));
  let key = clamp(dot(tilt, ${v3(p.key)}) * ${f(p.keyK)}, -0.2, 0.2) * sh;
  var alb = I.albedo * ${f(p.gain)} * max(0.35, 1.0 + tt * ${f(p.tone)} + Gr * ${f(p.grain)} + key);
  let steep = 1.0 - smoothstep(0.55, 0.85, abs(g.y));
  let stk = smoothstep(0.08, 0.35, Mk.r) * steep * (1.0 - fresh) * (1.0 - loose);
  alb *= 1.0 - ${f(p.streak)} * stk;
  // the far flank carries longer runoff runs and mottled coatings on its broad faces
  let far = step(1.9, ds) * (1.0 - loose);
  var wrun = 0.0;
  if (far > 0.0) {
    let rs = vec2f(1.0 / 30.0, 1.0 / 140.0);
    let Rn = textureSampleGrad(ledgeM, fRep, q2 * rs + 0.21, a2 * rs, b2 * rs).rgb - 0.5;
    let cs = 1.0 / 27.0;
    let Ct = textureSampleGrad(ledgeM, fRep, q2 * cs + 0.57, a2 * cs, b2 * cs).rgb - 0.5;
    wrun = smoothstep(0.0, 0.35, Rn.r * 0.6 + Rn.g * 1.0 + Ct.g * 0.6) * (1.0 - smoothstep(0.7, 0.92, abs(g.y))) * (1.0 - fresh * 0.3);
    alb *= (1.25 - 0.75 * wrun) * max(0.5, 1.0 + Ct.g * 0.8 + Ct.b * 0.4);
    alb *= mix(vec3f(1.0), vec3f(1.1, 1.0, 0.88), smoothstep(0.0, 0.3, Ct.r));
  }
  var cav = I.cav * clamp(1.0 + min(tt, 0.0) * 1.6, 0.45, 1.0) * (1.0 - 0.25 * wrun);
  // growth gathers in hollows first, with a crisp broken edge
  let foot = sqrt(max(length(I.dx) * length(I.dy), 1e-10));
  let e = clamp(foot * 1.5, 0.03, 0.2);
  let gm = smoothstep(0.5 - e, 0.5 + e, I.aux.a + Mk.g * 0.9 - tt * 0.8 + Gr * 0.3) * step(0.04, I.aux.a);
  let dry = smoothstep(-0.2, 0.25, Mk.r + Mk.g * 0.5);
  let grass = mix(vec3f(0.066, 0.07, 0.034), vec3f(0.125, 0.105, 0.055), dry) * max(0.3, 1.0 + Gr * 1.6 + B.t * 1.5 + Mk.g * 0.5);
  O.albedo = mix(alb, grass, gm);
  O.n = normalize(mix(n, normalize(I.gn + tilt * 0.5), gm * 0.7));
  O.cav = cav;
  O.rough = mix(I.rough, 0.95, gm);
  ${
    p.debug
      ? `let ag = abs(gl); var cq = pl.xy; var cm = ag.z; if (ag.x > ag.y && ag.x > ag.z) { cq = pl.zy; cm = ag.x; } else if (ag.y > ag.z) { cq = pl.xz; cm = ag.y; }
  let cc = floor(cq / (${f(p.debug)} * ds)); let ck = fract((cc.x + cc.y) * 0.5) * 2.0; let an = saturate((1.0 / cm - 1.1) / 1.0);
  O.albedo = mix(vec3f(0.05, 0.3, 0.08), vec3f(0.5, 0.05, 0.03), an) * (0.35 + ck); O.n = I.gn;`
      : ''
  }
  return O;
}`;
}
