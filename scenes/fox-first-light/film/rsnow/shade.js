export const P = {
  k: 0.8,
  drift: 1.15,
  mid: 0.7,
  scal: 0.4,
  fine: 0.85,
  thru: 1.0,
  sky: 1.1,
  blue: 0.4,
  gain: 1.15,
  scale: 1.4,
  calm: 0.4,
  lane: 0.3,
  host: 0.9,
  lift: 0.35,
  warm: 1.0,
  close: 1.0,
  wide: 1.0,
  far: 1.0,
  cast: 0.85,
  floor: 0.85,
};
export const KEYS = Object.keys(P);
export const MAP = { x0: -24, z0: -20, size: 32, n: 256, row: 8 };

const decl = KEYS.map((k, i) => `fn bs_${k}() -> f32 { return bsP${i >> 2}.${'xyzw'[i & 3]}; }`).join('\n');

export function code() {
  const wgsl = /* wgsl */ `
var<private> bsP0: vec4f; var<private> bsP1: vec4f; var<private> bsP2: vec4f; var<private> bsP3: vec4f; var<private> bsP4: vec4f;
${decl}
const BS_LW = vec3f(0.2126, 0.7152, 0.0722);
var<private> bsW: f32 = 0.0;
var<private> bsD: vec4f = vec4f(0.0);   // sun deviation, carried light, sky deviation, convexity
var<private> bsF: vec2f = vec2f(0.0);   // fine sun and sky deviation
var<private> bsQ: f32 = 1.0;
fn bs_par(i: i32) -> vec4f { return textureLoad(pwfTex, vec2i(i, 0), bsnow_L0 + 4, 0); }
fn bs_path(p: vec2f) -> f32 {
  let q = (p - vec2f(${MAP.x0}.0, ${MAP.z0}.0)) / ${MAP.size}.0;
  if (any(q <= vec2f(0.0)) || any(q >= vec2f(1.0))) { return 8.0; }
  let dim = f32(textureDimensions(pwfTex).x);
  let uv = (q * ${MAP.n}.0 + vec2f(0.0, ${MAP.row}.0)) / dim;
  return textureSampleLevel(pwfTex, linearSmp, uv, bsnow_L0 + 4, 0.0).x;
}
fn bs_tap(p: vec2f, gx: vec2f, gy: vec2f, s: f32, L: i32, o: vec2f) -> vec4f {
  let t = textureSampleGrad(pwfTex, repSmp, p / s + o, bsnow_L0 + L, gx / s, gy / s);
  return vec4f(t.x * 3.0 - 1.0, t.y * 1.5, t.z - 0.5, (t.w - 0.5) * 5.0);
}
// two shifted copies, never turned, so baked shadows keep the sun's direction
fn bs_two(p: vec2f, gx: vec2f, gy: vec2f, s: f32, L: i32, o: vec2f, sel: f32) -> vec4f {
  var a = vec4f(0.0);
  if (sel < 0.999) { a = bs_tap(p, gx, gy, s, L, o); }
  if (sel > 0.001) {
    let b = bs_tap(p, gx, gy, s, L, o + vec2f(0.37, 0.61));
    let n = inverseSqrt((1.0 - sel) * (1.0 - sel) + sel * sel);
    let m = mix(a, b, sel);
    a = vec4f(m.x * n, m.y, m.zw * n);
  }
  return a;
}
// One layer at octaves fixed in the world; the footprint only chooses which two are blended.
fn bs_oct(p: vec2f, gx: vec2f, gy: vec2f, s0: f32, lv: f32, L: i32, sel: f32) -> vec4f {
  let b = floor(lv); let t = smoothstep(0.4, 1.0, lv - b);
  let s = s0 * exp2(b);
  var a = vec4f(0.0);
  if (t < 0.999) { a = bs_two(p, gx, gy, s, L, vec2f(b * 0.31, b * 0.57), sel); }
  if (t > 0.001) {
    let c = bs_two(p, gx, gy, s * 2.0, L, vec2f((b + 1.0) * 0.31, (b + 1.0) * 0.57), 1.0 - sel);
    let n = inverseSqrt((1.0 - t) * (1.0 - t) + t * t);
    let m = mix(a, c, t);
    a = vec4f(m.x * n, m.y, m.zw * n);
  }
  return a;
}
`;
  const at = {
    detail: `
  bsP0 = bs_par(0); bsW = 0.0; bsD = vec4f(0.0); bsF = vec2f(0.0); bsQ = 1.0;
  if (bsP0.x > 0.0) {
    bsP1 = bs_par(1); bsP2 = bs_par(2); bsP3 = bs_par(3); bsP4 = bs_par(4);
    // footprint at 1080p, from an analytic footprint so it does not depend on the mesh
    let px = dist * 2.0 / 1080.0 / abs(frame.proj[1][1]);
    let ns = normalize(mix(nrm(gb0), vec3f(0, 1, 0), 0.6));
    let rt = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let dn = -vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    let vn = -max(dot(v, ns), 0.03);
    let ax = ((rt + v * (dot(rt, ns) / vn)) * px).xz; let ay = ((dn + v * (dot(dn, ns) / vn)) * px).xz;
    let la = max(length(ax), 1e-5); let lb2 = max(length(ay), 1e-5); let lm = min(la, lb2);
    let gx = ax * min(1.0, lm * 8.0 / la); let gy = ay * min(1.0, lm * 8.0 / lb2);
    let an = max(la, lb2) / lm;
    let fp = sqrt(lm * min(max(la, lb2), lm * 10.0));
    let graze = 1.0 - 0.45 * smoothstep(6.0, 16.0, an);
    let wideK = smoothstep(0.005, 0.012, px) * smoothstep(0.2, 0.28, 1.0 / abs(frame.proj[1][1]));
    let k = bs_k() * mix(bs_close(), bs_wide(), wideK);
    let open = 1.0 - saturate(dist01 * 2.5);
    let reachK = 1.0 - smoothstep(110.0, 220.0, dist);
    bsW = saturate(k) * open * reachK;
    if (bsW > 0.001) {
      let amp = max(k, 1.0) ;
      let amp2 = 1.0 + (amp - 1.0) * 0.8;
      let sc = bs_scale() * mix(1.0, 1.2, wideK);
      // which ground the wind has worked
      let nz = vnoise(p * 0.22 + 8.3) * 0.65 + vnoise(p * 0.7 - 4.1) * 0.35;
      let worked = smoothstep(0.35, 0.62, nz);
      let sel = smoothstep(0.46, 0.54, vnoise(p * 0.09 + 17.0));
      let pd = bs_path(p) + (vnoise(p * 1.7 + 3.0) - 0.5) * 0.3;
      let away = smoothstep(0.15, 0.9, pd);
      let grp = mix(bs_calm(), 1.1, worked);
      // octaves: the largest form spans a steady share of the view, stepping by powers of two
      let lv = clamp(log2(max(fp, 1e-4) * 900.0 / 8.0), -1.5, 3.5);
      let farK = mix(1.0, bs_far(), smoothstep(15.0, 40.0, dist));
      // broad wind-carved drifts
      let A = bs_oct(p, gx, gy, 10.0 * sc, lv, 0, sel);
      var D = A * (bs_drift() * grp * mix(bs_lane() * 0.8, 1.0, away));
      // middling drifts between them
      let B = bs_oct(p, gx, gy, 6.0 * sc, lv, 1, 1.0 - sel);
      D += B * (bs_mid() * mix(1.2, 0.6, worked) * mix(bs_lane(), 1.0, away));
      // soft scallops
      let C = bs_oct(p, gx, gy, 7.0 * sc, lv, 2, sel);
      let pt = smoothstep(0.35, 0.65, vnoise(p * 0.8 + 21.0));
      D += C * (graze * bs_scal() * mix(0.6, 1.2, pt) * mix(bs_lane() * 1.2, 1.0, away));
      D = D * (amp2 * farK);
      // smaller lumps break up the turn from light to shade
      D.x += clamp(-dot(gLm, normalize(l.xz + vec2f(1e-5))), -0.2, 0.2) * 1.0;
      bsD = D;
      // crisp fine structure, a few pixels across at every distance
      if (bs_fine() > 0.0) {
        let lf = log2(max(fp, 1e-4) * 420.0 / 1.0);
        let ob = floor(lf); let t = smoothstep(0.3, 1.0, lf - ob); let s = exp2(ob);
        var F = bs_tap(p, gx, gy, s, 3, vec2f(ob * 0.23, ob * 0.71)).xz;
        if (t > 0.0) { F = mix(F, bs_tap(p, gx, gy, s * 2.0, 3, vec2f((ob + 1.0) * 0.23, (ob + 1.0) * 0.71)).xz, t) * inverseSqrt((1.0 - t) * (1.0 - t) + t * t); }
        bsF = F * bs_fine() * amp2 * graze * mix(0.7, 1.25, pt) * mix(0.8, 1.0, away);
      }
      // the host's own mid relief gives way in part
      let hk = mix(1.0, bs_host(), bsW);
      gDet = gLm * hk + (gDet - gLm); gDetSoft = gLm * hk + (gDetSoft - gLm); gLm *= hk;
      lvis = mix(1.0, lvis, hk);
    } else { bsW = 0.0; }
  }`,
    vis: `
  if (bsW > 0.0) { driftVis = mix(driftVis, 1.0, saturate(bsD.w * 0.8) * saturate(bsD.x * 2.0) * 0.5 * bsW); }`,
    end: `
  if (bsW > 0.0) {
    let w = bsW;
    let ly = max(l.y, 0.06); let f00 = 0.6 * ly + 0.4 * (ly + 0.3) / 1.3;
    let sl = dot(E * (f00 / PI) * alb * frame.params2.x, BS_LW);
    let lit = smoothstep(0.1, 1.0, outer);
    let d = bsD.x + bsF.x * 0.2;
    // crisp turn from light to shade
    let dn = smoothstep(0.08, 0.85, -d);
    let up = max(d, 0.0);
    let q = select(1.0 + bs_lift() * up / (1.0 + 0.6 * up), 1.0 - min(bs_floor(), 1.0) * dn, d < 0.0);
    bsQ = mix(1.0, q, w);
    let f = clamp(bsF.x, -0.6, 0.8);
    let s0 = dot(sunL, BS_LW);
    let g0 = bs_gain();
    let g = 1.0 + (g0 - 1.0) * smoothstep(0.2, 0.9, q);
    var s1 = sunL * (q * g * max(1.0 + f, 0.3));
    // crests catch sun where the ground itself turns away
    let low = 1.0 - smoothstep(0.0, 0.6, s0 / max(sl, 1e-4));
    s1 += E / max(dot(E, BS_LW), 1e-4) * (min(up, 1.0) * sl * 0.3 * low * lit);
    sunL = mix(sunL, s1, w);
    let shade = saturate(1.0 - bsQ);
    // warmth given back where extra sun would bleach
    let wm = bs_warm() * max(bsQ * g - 1.0, 0.0) * 3.0 * w;
    let wt = vec3f(1.0 + 0.04 * wm, 1.0, exp(-0.45 * wm));
    sunL *= wt / dot(wt, BS_LW);
    // form in sky light, stronger inside cast shadow
    let sunOn = lit * (1.0 - shade);
    let sk = clamp(((bsD.z + bsF.y * 0.7) * bs_sky() + 0.25 * clamp(d, -1.0, 1.0) * (1.0 - lit)) * mix(bs_cast(), 0.8, lit) * (1.0 - 0.6 * sunOn), -0.5, 0.8);
    let tn = mix(vec3f(1.0), vec3f(1.3, 1.0, 0.7), saturate(bs_blue()));
    var a2 = amb * (1.0 + sk * select(tn, vec3f(1.0), sk > 0.0));
    // luminous blue in hollows
    let hol = saturate(-bsD.w * 0.6 + shade * lit * 0.7);
    let shue = E / max(dot(E, BS_LW), 1e-4);
    let bl = vec3f(0.7, 1.0, 1.55); let bln = bl / dot(bl, BS_LW);
    let al = dot(a2, BS_LW);
    a2 = mix(a2, al * bln, saturate(hol * 0.55 * bs_blue()));
    a2 += bln * (shade * lit * 0.14 * bs_blue() * sl);
    // light through crests, warm where thin and cooler where deep
    let th = min(bsD.y, 1.5) * bs_thru() * lit;
    let tc = mix(mix(shue, vec3f(1.0), 0.3), bln, saturate(1.0 - th * 1.2) * 0.7);
    a2 += tc / dot(tc, BS_LW) * (th * 0.4 * sl);
    amb = mix(amb, max(a2, vec3f(0.0)), w);
    BS_RS
  }`,
  };
  const patch = (c) =>
    c.replace(
      'BS_RS',
      c.includes('var rsE = ') ? 'rsE *= smoothstep(0.35, 0.8, bsQ); rsIn *= mix(1.0, 0.7, shade);' : '',
    );
  return { wgsl, at, patch };
}
