export const GROWN_U = /* wgsl */ `  i: vec4f, j: vec4f, k: vec4f, l: vec4f,
`;
export const GROWN_HEAD = /* wgsl */ `@group(2) @binding(5) var hwG: texture_2d_array<f32>;
// old slabs give way to the pillows once the grown look is on
fn hwGrownP(p: vec3f, d: vec3f, mode: f32) -> vec4f {
  let on = hwU.i.x > 0.0;
  if (mode > 0.5) { return select(vec4f(p, 1.0), vec4f(0.0, -1e4, 0.0, 0.0), on); }
  if (mode < -0.5) { return select(vec4f(0.0, -1e4, 0.0, 0.0), vec4f(p + d * (1.0 - saturate(hwU.i.x)) * 0.15, 1.0), on); }
  return vec4f(p, 1.0);
}
`;

export const GROWN_FN = /* wgsl */ `
fn gT(uv: vec2f, l: i32, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(hwG, repeatSmp, uv, l, gx, gy); }
fn gL(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(hwG, repeatSmp, uv, l, lod); }
// coverage of a growth front: the cells reached earliest show first
fn gGrow(age: f32, amt: f32, w: f32) -> f32 { let a = saturate(amt); return smoothstep(1.0 - a - w, 1.0 - a + w, age) * smoothstep(0.0, 0.04, a); }

struct GSurf { alb: vec3f, tn: vec2f, h: f32, cav: f32, rough: f32, layer: i32, depth: f32, snow: f32, frost: f32, soft: f32, pale: f32 };

// Sunlight caught by the relief of the grown height field.
fn gSelf(uv: vec2f, l: i32, h0: f32, lt: vec3f, depth: f32, lod: f32, j: f32) -> f32 {
  let run = length(lt.xy); if (run < 1e-3) { return 1.0; }
  let dir = lt.xy / max(lt.z, 0.15) * depth;
  var occ = 0.0;
  for (var i = 0; i < 6; i++) {
    let s = (f32(i) + 0.3 + j * 0.7) / 6.0; let dh = s * s * 0.7 + 0.03;
    let h = gL(uv + dir * dh, l, lod).a;
    occ = max(occ, saturate((h - (h0 + dh)) * 4.0) * (1.0 - 0.5 * s));
  }
  return 1.0 - occ;
}

fn gWood(uv: vec2f, gx: vec2f, gy: vec2f, base: vec3f, x: vec4f, e: vec4f, b: vec4f, c: vec4f, ng: vec3f, mat: i32, w: f32, scars: vec4f) -> GSurf {
  var o: GSurf;
  let deadK = smoothstep(0.5, 0.7, e.w); let isLog = step(0.9, e.w);
  let nearS = b.x; let hag = b.y * 2.0; let damp = b.z; let over = b.w; let girth = c.x; let z1 = c.y; let z2 = c.z;
  let gl = gT(uv, 6, gx, gy); let gf = gT(uv + vec2f(0.31, 0.57), 7, gx, gy);
  let wa = gT(uv, 4, gx, gy); let wn = gT(uv, 5, gx, gy);
  let wcol = wa.rgb * wa.rgb * (0.24 / 0.14) * hwU.j.z;
  o.pale = 0.0;
  var cm = 0.0; var lsm = 0.0; var yg = 0.0; var lich = 0.0; var wear = 0.5;
  if (mat == 0) {
    yg = x.w; let old = 1.0 - yg; wear = e.x; lich = e.y;
    let pa = gT(uv, 0, gx, gy); let pn = gT(uv, 1, gx, gy);
    let pc = pa.rgb * pa.rgb / vec3f(0.554, 0.529, 0.502);
    // keep the paper's own warmth; on dead wood it dulls toward grey tan
    var pap = base * pc * 0.97;
    let pl = dot(pc, vec3f(0.3, 0.6, 0.1));
    // living stems: chalk-white paper above a dark foot, its markings held crisp
    let pk = saturate(hwU.l.x) * (1.0 - deadK) * old;
    let chalk = mix(base, vec3f(0.80, 0.78, 0.75), 0.75);
    let mark = pow(clamp(pc, vec3f(0.02), vec3f(1.3)), vec3f(1.0 + 0.5 * hwU.l.w));
    pap = mix(pap, chalk * mark * mix(vec3f(1.0), vec3f(0.86, 0.82, 0.78), smoothstep(0.35, 0.8, z2) * (0.4 + 0.6 * girth)), pk);
    let deadP = base * mix(vec3f(0.95, 0.93, 0.9), vec3f(1.02, 0.88, 0.72), z1) * mix(vec3f(pl), pc, 0.6) * (0.8 + 0.4 * z2) * mix(vec3f(1.0), vec3f(0.62, 0.55, 0.5), gGrow(gl.a, 0.25 * wear, 0.15));
    pap = mix(pap, deadP, deadK * 0.8);
    // old scars round the stem, shared with the base look
    pap = mix(pap, vec3f(0.07, 0.064, 0.06), saturate(scars.r * (0.5 + e.w)) * 0.7 * (1.0 - isLog) * step(0.01, e.w));
    pap = mix(pap, vec3f(0.15, 0.14, 0.13), scars.r * 0.45 * isLog);
    o.alb = mix(pap, base * (0.75 + 0.5 * pa.a) + vec3f(0.05, 0.04, 0.03) * (1.0 - saturate(pl)), yg);
    o.tn = (pn.xy * 2.0 - 1.0) * 1.3; o.h = pa.a; o.cav = mix(1.0, pn.z, 0.8); o.rough = mix(0.5, 0.75, deadK); o.layer = 0; o.depth = 0.008;
    // crust spreads out from the oldest splits; paper survives longest on the backs of the ridges
    let cn = gT(uv, 3, gx, gy);
    // the dark crust keeps to the foot; only the oldest splits climb on up the stem
    let footH = hwU.l.z * (0.6 + 0.8 * z1) * (0.8 + 0.7 * girth);
    let climb = 1.0 - smoothstep(footH * 0.5, footH * 2.6, hag);
    let foot = 1.0 - smoothstep(footH * 0.4, footH * 1.1, hag);
    let cx = mix(x.x, min(x.x, mix(mix(0.0, 0.2 + 0.1 * girth, climb), 1.0, foot)), pk);
    let ce = pow(cx, 0.6) * 1.25 - 0.1 - cn.a;
    cm = select(select(smoothstep(-w, w, ce), 1.0, cx >= 0.995), 0.0, cx <= 0.004);
    let halo = saturate(1.0 - abs(ce + 0.07) / 0.1) * step(0.004, cx) * (1.0 - cm);
    o.alb *= mix(vec3f(1.0), vec3f(0.74, 0.69, 0.65), halo);
    // paper left between the splits of old bark is weathered and stained
    o.alb *= mix(vec3f(1.0), vec3f(0.55, 0.51, 0.48), smoothstep(0.2, 0.7, cx) * (1.0 - isLog) * (1.0 - 0.6 * pk));
    if (cm > 0.0) {
      let ca = gT(uv, 2, gx, gy);
      var cc = ca.rgb * ca.rgb * (0.17 / 0.054) * hwU.j.y * (hwU.d.w / 1.2);
      cc *= mix(vec3f(0.92, 0.95, 1.0), vec3f(1.1, 1.0, 0.9), z1) * (0.85 + 0.3 * z2);
      cc = mix(cc, cc * 0.9 + vec3f(0.04, 0.038, 0.036), isLog);
      // a mid grey-brown body on the ridges, dark only down in the splits
      let body = vec3f(0.30, 0.265, 0.23) * (0.25 + 1.25 * smoothstep(0.15, 0.85, ca.a)) * (0.85 + 0.3 * z2);
      cc = mix(cc, mix(cc, body, 0.65), pk);
      o.alb = mix(o.alb, cc, cm); o.tn = mix(o.tn, cn.xy * 2.0 - 1.0, cm); o.cav = mix(o.cav, cn.z, cm); o.rough = mix(o.rough, 0.92, cm);
      if (cm > 0.5) { o.h = ca.a; o.layer = 2; o.depth = 0.045; }
    }
    // bark shell lost along the grain
    let le = x.y * 1.2 - 0.1 + 0.22 * isLog * smoothstep(0.35, 0.8, z1) - (0.65 * (1.0 - wn.a) + 0.35 * (1.0 - gl.a));
    lsm = select(select(smoothstep(-w, w, le), 1.0, x.y >= 0.995), 0.0, x.y <= 0.004 && isLog < 0.5);
    let rim = saturate(1.0 - abs(le + 0.04) / (0.05 + w)) * max(step(0.004, x.y), isLog);
    o.alb *= 1.0 - 0.4 * rim;
    let wc = wcol * mix(1.0, 0.85, deadK) * mix(1.0, 0.5 + 0.5 * smoothstep(0.0, 0.12, le), step(x.y, 0.99));
    o.alb = mix(o.alb, wc, lsm); o.tn = mix(o.tn, wn.xy * 2.0 - 1.0, lsm); o.cav = mix(o.cav, wn.z, lsm); o.rough = mix(o.rough, 0.85, lsm);
    if (lsm > 0.5) { o.h = wa.a; o.layer = 4; o.depth = 0.025; }
    o.cav = mix(o.cav, 1.0, 0.5 * pk * (1.0 - max(cm, lsm)));
    o.pale = pk * (1.0 - 0.25 * max(cm, lsm));
  } else {
    o.alb = base / vec3f(0.28, 0.235, 0.19) * wcol * 1.05;
    o.alb = mix(o.alb, o.alb * vec3f(0.75, 0.62, 0.52), x.x * wn.a);
    o.tn = wn.xy * 2.0 - 1.0; o.h = wa.a; o.cav = wn.z; o.rough = 0.85; o.layer = 4; o.depth = 0.02; lsm = 1.0;
    if (x.w > 0.5) {
      let rr = x.y + (gf.b - 0.4) * 0.15;
      let fq = max(length(gx), length(gy)) / 0.15;
      let ring = hwBand(rr * 14.0, fq * 14.0);
      o.alb *= 0.85 + 0.3 * ring;
      o.alb = mix(o.alb, o.alb * vec3f(0.6, 0.48, 0.4), (1.0 - smoothstep(0.2, 0.8, rr)) * smoothstep(0.3, 0.8, x.x));
      o.alb *= 1.0 + 0.35 * smoothstep(0.7, 0.95, x.y);
    }
  }
  // melt from the load above and from the snow at the foot darkens the wood
  let wet = saturate(max(nearS * 0.8, 1.0 - smoothstep(0.0, 0.25, hag + (z2 - 0.5) * 0.2)) * hwU.k.w);
  o.alb *= mix(vec3f(1.0), vec3f(0.8, 0.76, 0.72), wet * (0.4 + 0.6 * max(deadK, cm)));
  o.rough = mix(o.rough, 0.55, wet * 0.5);

  // lichen colonies: most on crust and dead wood, on the damp side, riding the ridges
  let lw = mix(mix(0.12, 0.5, cm), 0.5, deadK) * (1.0 - 0.6 * lsm) * (1.0 - 0.7 * yg);
  let la = lich * lw * (0.45 + 0.9 * damp) * hwU.i.z * (0.55 + 0.9 * o.h * cm + 0.45 * (1.0 - cm));
  let lm = gGrow(gl.r, la, w * 0.6);
  let edgeL = saturate(1.0 - (gl.r - (1.0 - saturate(la))) * 8.0);
  var lc = mix(vec3f(0.24, 0.27, 0.21), vec3f(0.40, 0.42, 0.36), smoothstep(0.2, 0.6, gl.b));
  lc = mix(lc, vec3f(0.42, 0.38, 0.20), smoothstep(0.82, 0.9, gl.b) * 0.7);
  lc *= (0.6 + 0.7 * gl.g) * (1.0 + 0.25 * edgeL);
  // moss low on the damp side
  let ma = (damp * (1.0 - smoothstep(0.1, 0.7, hag)) * 0.3 + 0.12 * isLog * saturate(ng.y + 0.3)) * max(cm, deadK * 0.7) * hwU.i.z * (0.4 + 0.8 * z1);
  let mm = gGrow(gl.a, ma, w);
  o.alb = mix(o.alb, mix(vec3f(0.07, 0.085, 0.035), vec3f(0.16, 0.17, 0.07), gf.g * 0.5 + gl.g * 0.5), mm * 0.85);
  o.alb = mix(o.alb, lc, lm * 0.9);
  o.rough = mix(o.rough, 0.95, max(lm, mm));
  o.tn *= 1.0 - 0.4 * mm;
  o.soft = max(lm, mm);

  // snow settles in clumps on ledges and upward faces, and spills from the load above
  let up = ng.y + o.tn.y * 0.0;
  let ledge = smoothstep(0.3, 0.7, up) * (0.1 + 0.4 * z1) * (1.0 - isLog);
  let sa = max(x.z * hwU.d.z * 0.7, max(ledge, nearS * nearS * nearS * 0.35 * isLog * (0.4 + z2))) * hwU.j.w;
  o.snow = gGrow(mix(gf.a, 0.5 * gf.a + 0.5 * (1.0 - o.h), 0.5 * cm), sa, 0.04 + w);
  // hoar grows on exposed ridges and near the snow
  let fa = (0.04 + 0.16 * damp + 0.2 * nearS + 0.12 * (1.0 - smoothstep(0.0, 0.6, hag))) * (0.3 + 1.0 * z2) * (0.3 + 1.0 * o.h) * hwU.i.w;
  o.frost = gGrow(gf.r, fa, 0.05 + w) * (0.35 + 0.65 * gf.g) * (1.0 - o.snow);
  o.cav *= 1.0 - 0.2 * over * isLog;
  return o;
}
`;
