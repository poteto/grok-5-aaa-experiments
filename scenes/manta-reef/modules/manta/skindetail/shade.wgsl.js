import { FINE_TILE } from './fine.wgsl.js';

export const SHADE_WGSL = `
//
//
//
struct SkinU { a: vec4f, b: vec4f, c: vec4f };
@group(2) @binding(4) var<uniform> sku: SkinU;
@group(2) @binding(5) var skFine: texture_2d<f32>;
@group(2) @binding(6) var skRep: sampler;
const SK_T = ${(1 / FINE_TILE).toFixed(5)};

//
fn skFlow(p: vec2f) -> vec2f {
  let ax = abs(p.x);
  let lean = 0.45 * smoothstep(0.2, 1.3, ax);
  return vec2f(p.x + sign(p.x) * lean * (p.y - 0.1) * 1.2, p.y + 0.125 * ax * ax) * SK_T;
}
fn skLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

//
fn skGill(p: vec2f, fp: f32) -> vec2f {
  let q = vec2f(abs(p.x), p.y);
  if (q.x > 0.5 || q.x < 0.08 || q.y > 0.52 || q.y < -0.1) { return vec2f(1.0, 0.0); }
  let base = select(5, 0, p.x >= 0.0);
  var r = vec2f(1.0, 0.0);
  for (var i = 0; i < 5; i++) {
    let A = gillA(base + i); let B = gillB(base + i);
    let h = (q.x - A.x) / (A.z - A.x);
    if (h < 0.0 || h > 1.0) { continue; }
    let arc = -B.x * 4.0 * h * (1.0 - h);
    let hook = 0.006 * (exp(-h * 14.0) + 0.7 * exp(-(1.0 - h) * 14.0));
    let d = mix(A.y, A.w, h) + arc + hook - q.y;
    if (d < -0.03 || d > 0.05) { continue; }
    let lens = pow(max(sin(3.14159 * h), 0.0), 0.4);
    let W = B.z * lens;
    let pitch = 0.011;
    let vis = smoothstep(3.0, 8.0, pitch / fp);
    let x = (q.x - A.x) / pitch;
    let comb = 0.5 + 0.5 * cos(6.2832 * (x + 0.4 * sin(x * 0.7 + f32(i)) + d * 20.0));
    let vary = 0.6 + 0.4 * sin(x * 0.37 + f32(i) * 2.0);
    let inS = smoothstep(0.2 * W, 0.6 * W + fp, d) * (1.0 - smoothstep(0.7 * W, 1.3 * W + fp, d));
    r.x *= 1.0 + (comb * comb - 0.375) * 0.9 * vary * inS * vis * lens;
    let e = (d + 0.004) / max(0.003, fp);
    r.x *= 1.0 + 0.03 * exp(-e * e) * lens;
    r.y += 0.08 * e * exp(-e * e) * lens;
  }
  return r;
}

fn skSheen(n: vec3f, ng: vec3f, V: vec3f, L: vec3f, gloss: f32, E: vec4f, F: vec3f, keep: f32) -> f32 {
  let R = reflect(-V, n);
  let nv = clamp(dot(n, V), 0.0, 1.0);
  let fr = min(0.02 + 0.98 * pow(1.0 - nv, 5.0), 0.3);
  let up = exp(2.5 * (dot(R, W.ambDir.xyz) - 1.0)) * 1.6 + exp(5.0 * (dot(R, W.sunDirW.xyz) - 1.0)) * E.y / max(E.x, 1e-4) * 2.0;
  let env = E.x * up * keep * F.x + (E.z + max(F.y - F.z, 0.0)) * (0.5 - 0.5 * R.y);
  let gl = mix(0.3, 1.7, gloss);
  let sharp = mix(10.0, 40.0, gloss);
  let lobe = pow(max(dot(n, normalize(V + L)), 0.0), sharp) * (sharp + 2.0) / 8.0 * smoothstep(0.0, 0.2, dot(ng, L));
  return env * fr * gl + E.w * lobe * 0.03 * gl * F.x;
}

//
fn skSoftA(t: texture_2d<f32>, uv: vec2f) -> f32 {
  let o = vec2f(0.75 / 2048.0, 0.75 / 2048.0);
  return 0.25 * (textureSampleLevel(t, tS, uv + o, 0.0).a + textureSampleLevel(t, tS, uv - o, 0.0).a
    + textureSampleLevel(t, tS, uv + vec2f(o.x, -o.y), 0.0).a + textureSampleLevel(t, tS, uv + vec2f(-o.x, o.y), 0.0).a);
}
`;

export const EDITS = [
  [
    '@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {',
    SHADE_WGSL + '\n@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {',
  ],
  [
    'let fpz = fwidth(i.rp.z);',
    `let fpz = fwidth(i.rp.z);
  let skP = i.rp.xz;
  let skDx = dpdx(skP); let skDy = dpdy(skP);
  let skLa = length(skDx); let skLb = length(skDy);
  let skFp = max(max(min(skLa, skLb), max(skLa, skLb) * 0.25), 1e-5);
  let skNear = select(0.0, 1.0 - smoothstep(sku.a.x * 0.4, sku.a.x, skFp), part == 0);
  var skF = vec3f(0.0);
  var skE = 0.0;
  if (skNear > 0.0) {
    let fu = skFlow(skP) + vec2f(0.37, 0.61) * step(topW, 0.5);
    let bs = exp2(sku.a.y) * SK_T;
    let t1 = textureSampleGrad(skFine, skRep, fu, skDx * bs, skDy * bs);
    skF = (t1.xyz - 0.5) * 2.0;
    skE = t1.w - 0.5;
    //
    let skX = sku.a.z * (1.0 - smoothstep(0.0004, 0.0012, skFp));
    if (skX > 0.0) {
      let t2 = textureSampleGrad(skFine, skRep, fu * 2.7 + 0.21, skDx * bs * 2.7, skDy * bs * 2.7);
      skF += (t2.xyz - 0.5) * 1.2 * skX;
      skE += (t2.w - 0.5) * 0.5 * skX;
    }
  }
  var skCov = cV.a;
  var skTop = cD.rgb * cD.rgb;
  if (skNear > 0.0) {
    let ew = clamp(skFp / 0.005, 0.1, 0.5);
    if (topW < 1.0 && cV.a > 0.01 && cV.a < 0.99) {
      let cv = skSoftA(tC, uv + vec2f(0.0, 0.5));
      let m = 1.0 - abs(cv * 2.0 - 1.0);
      skCov = mix(cV.a, smoothstep(0.5 - ew, 0.5 + ew, cv + skE * 0.45 * m), skNear);
    }
    if (topW > 0.0 && cD.a > 0.03 && cD.a < 0.97) {
      let cv = skSoftA(tC, uv);
      let m = 1.0 - abs(cv * 2.0 - 1.0);
      let nc = smoothstep(0.15, 0.85, cv + skE * 0.35 * m);
      let pale = vec3f(0.40, 0.408, 0.408); let dark = vec3f(0.039, 0.040, 0.045);
      let k = skNear * 0.35 * m;
      skTop = max(skTop + (pale - dark) * (nc - cD.a) * k, min(skTop, dark * 0.8));
    }
  }`,
  ],
  [
    'let sk = mix(mu.pad[3].x, mu.pad[3].y, saturate(cV.a * 2.0 - 1.0));',
    'let sk = mix(mu.pad[3].x, mu.pad[3].y, dV.a);',
  ],
  ['let sc = select(sk, mix(1.0, mu.pad[3].x, cV.a * 2.0), cV.a < 0.5);', 'let sc = mix(1.0, sk, skCov);'],
  [
    'saturate(cV.a * 2.0)), cD.rgb * cD.rgb, topW);',
    `skCov), skTop, topW);
  var skRel = vec3f(0.0); var skGloss = 0.5; var skBody = 0.0; var skTilt = 0.0;`,
  ],
  [
    'var sl = (dd.xy - 0.5) * 2.0;',
    `var sl = (dd.xy - 0.5) * 2.0;
    let skFlat = clamp(i.ext.x, 0.0, 1.0) * smoothstep(0.3, 0.7, abs(i.rn.y));
    let skK = skNear * skFlat * sku.b.z;
    //
    let skW = wkOf(i.rp.x);
    let skSqueeze = 1.0 + clamp(skW.x * select(-1.0, 1.0, topW > 0.5), -1.0, 1.0) * 0.35 * smoothstep(0.3, 0.6, abs(i.rp.x));
    sl = sl * skSqueeze + skF.xy * skK * 0.7;
    alb *= max(1.0 + skF.z * skK * mix(0.35, 0.45, topW), 0.4);
    skGloss = mix(0.5 + clamp(dd.z * 4.0 - 4.0, -0.4, 0.0) + 1.5 * clamp(skLum(cV.rgb) - 0.84, -0.1, 0.1) - 0.15 * skCov, dD.a - 0.05, topW);
    skGloss = clamp(skGloss + skF.z * skK * 0.5, 0.0, 1.0);
    skBody = 1.0;`,
  ],
  [
    'sl.y -= G.tilt * under * mu.pad[3].z;',
    `sl.y -= G.tilt * under * mu.pad[3].z;
      skTilt = 0.85 * G.tilt * under * mu.pad[3].z;
      if (skNear > 0.0) { let gg = skGill(skP, skFp); let gk = skNear * under * (0.4 + 0.6 * sku.a.z); alb *= mix(1.0, gg.x, gk); sl.y += gg.y * gk; }`,
  ],
  [
    'n = normalize(n - (tw * sl.x + bw * sl.y) * clamp(i.ext.x, 0.0, 1.0) - (tw * fl.x + bw * fl.y));',
    `n = normalize(n - (tw * sl.x + bw * sl.y) * clamp(i.ext.x, 0.0, 1.0) - (tw * fl.x + bw * fl.y));
    //
    skRel = -(tw * sl.x + bw * (sl.y + skTilt)) * clamp(i.ext.x, 0.0, 1.0);`,
  ],
  [
    'return vec4f(applyMedium(lit, i.w), 1.0);',
    `if (part != 3) {
    let live = sku.a.w * (1.0 - cav);
    let V = normalize(frame.camPos.xyz - i.w);
    //
    let side = normalize(vec3f(W.sunDirW.x, 0.0, W.sunDirW.z) + vec3f(1e-4, 0.0, 0.0));
    let key = normalize(side * 0.8 + vec3f(0.0, select(-0.6, 0.6, ng.y > 0.0), 0.0) + bw * 0.35 * skBody);
    let resp = dot(skRel - ng * dot(skRel, ng), key);
    //
    let far = mix(0.9, 1.0, smoothstep(0.0015, 0.0045, skFp));
    lit *= clamp(1.0 + resp * sku.b.x * far * live * mix(1.0, 0.8, topW), 0.68, 1.32);
    //
    //
    let spec = skSheen(n, ng, V, L, skGloss, i.en, i.fld, keep);
    let even = skSheen(ng, ng, V, L, 0.5, i.en, i.fld, keep);
    let tint = wColAmb(vec3f(1.0), wDepth(i.w), 0.5);
    let k = sku.b.y * live / PI * ao * (1.0 - gopen) * mix(1.0, sku.c.y, topW);
    lit = max(lit * mix(1.0, mix(sku.b.w, sku.c.x, topW), live) + tint * ((spec - even * sku.c.z) * k), lit * 0.6);
  }
  return vec4f(applyMedium(lit, i.w), 1.0);`,
  ],
];

export function withSkin(src) {
  let s = src;
  for (const [a, b] of EDITS) {
    if (!s.includes(a)) throw new Error('skin detail: missing ' + a);
    s = s.replace(a, () => b);
  }
  return s;
}
