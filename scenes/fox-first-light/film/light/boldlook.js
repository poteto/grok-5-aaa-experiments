export const BK = {
  bK: 1,
  bLocal: 0.3,
  bGlow: 1.0,
  bForm: 0.3,
  bMist: 0.18,
  bMistH: 110,
  bSky: 1.2,
  bCloud: 0,
  bWood: 0.75,
  bSplit: 0.5,
  bGlowH: 200,
  bShade: 0.5,
  bNear: 0.3,
  bSat: 0.95,
  bWoodAir: 0.2,
  bVale: 0.8,
  vK: 1,
  vAir: 0.065,
  vAir0: 350,
  vCurve: 1,
  vAirL: 0.2,
  vCool: 0.4,
  vDeep: -0.05,
  vKeep: 0.85,
  vBright: 0.55,
  vCalm: 0.25,
  vCrisp: 0,
  vForm: 0.15,
  vWarm: 0.7,
  vHue: 0.35,
  vRich: 1.1,
  vGreen: 0.3,
  vEven: 0.1,
  vDark: -1.6,
  vRise: 0.2,
  vSplit: -0.8,
  vMist: 0.35,
  vNear: 95,
  vFar: 3600,
  vHigh: 420,
  vAir1: 2000,
  vSnow: 0.35,
  vEase: 0.1,
  vBack: 0.35,
};
export const QROWS = 14;

export function valeGate(K, st, authored) {
  if (!(K.vK > 0) || !(K.bK > 0)) return 0;
  if (!authored) return K.vK;
  if (/stalk|listen|catch/i.test(String(st.closeId || '')) || st.atBlur) return 0;
  return K.vK * (st.open || 0);
}
export const BKEYS = Object.keys(BK);
export const BOLD_WGSL = /* wgsl */ `
fn bN(p: vec2f) -> f32 { return textureSampleLevel(noiseTex, repeatSmp, p, 0.0).r; }
fn bN2(p: vec2f) -> vec4f { return textureSampleLevel(noiseTex, repeatSmp, p, 0.0); }
fn bHue(c: vec3f) -> vec3f { return c / max(luma(c), 1e-5); }
fn bZ(uv: vec2f) -> f32 { let d = vec2f(textureDimensions(dofDepth)); let z = textureLoad(dofDepth, clamp(vec2i(uv * d), vec2i(0), vec2i(d) - 1), 0); return select(linearDepth(z), 1e5, z <= 0.0); }
// Valley between the lip and the peaks: nearer masses sit deeper, farther ones step back lighter and cooler
// under one thin air, sunlit faces still read, and fine crunch eases with distance.
var<private> vFine: f32 = 0.0;   // fine detail from the clarity ring in the composite
var<private> vMask: f32 = 0.0;
var<private> vRec: f32 = 0.0;    // 0 on the near ranks .. 1 on the far slopes
fn valeW(wp: vec3f, z: f32) -> f32 {
  return smoothstep(Q[12].y, Q[12].y + 40.0, z) * (1.0 - smoothstep(Q[12].z * 0.7, Q[12].z, z)) * (1.0 - smoothstep(Q[12].w - 220.0, Q[12].w, wp.y)) * (1.0 - smoothstep(1850.0, 2050.0, length(wp.xz)) * smoothstep(110.0, 200.0, wp.y));
}
// Sets the mask for this pixel. Returns gains for the composite's sharpening and clarity.
fn valePre(uv: vec2f, zr: f32) -> vec2f {
  if (Q[7].x <= 0.0 || zr <= 0.0) { return vec2f(1.0); }
  let z = linearDepth(zr);
  if (z <= Q[12].y || z >= Q[12].z) { return vec2f(1.0); }
  let vn = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let vr = (vec4f(vn.x / frame.proj[0][0], vn.y / frame.proj[1][1], -1.0, 0.0) * frame.view).xyz;
  vMask = valeW(frame.camPos.xyz + vr * z, z) * (1.0 - smoothstep(4.0, 8.0, frame.proj[1][1])) * Q[7].x * Q[3].x;
  vRec = smoothstep(log2(500.0), log2(1400.0), log2(z));
  return vec2f(1.0 - saturate(mix(Q[13].z, Q[9].y, vRec)) * saturate(vMask));
}
fn valeL(uv: vec2f) -> f32 { return log2(max(luma(textureSampleLevel(dofColor, linearSmp, uv, 0.0).rgb), 1e-5)); }
fn valeSoft(d: f32, m: f32) -> f32 { return d / sqrt(1.0 + d * d / (m * m)); }
fn valeLook(cin: vec3f, uv: vec2f, z: f32, amt: f32, sunA: f32) -> vec3f {
  let e = log2(max(luma(cin), 1e-5) / 0.18);
  let lc = valeL(uv);
  let px = X.c.zw * (X.c.y / 1080.0);
  // one ring at crown and group size. Neighbours on another layer do not count.
  var O = array<vec2f, 6>(vec2f(8.0, 2.5), vec2f(-8.0, -2.5), vec2f(2.0, 11.0), vec2f(-2.0, -11.0), vec2f(-13.0, 10.0), vec2f(13.0, -10.0));
  var a2 = 0.0; var w2 = 0.0;
  for (var i = 0; i < 6; i++) {
    let r2 = uv + O[i] * px;
    let s2 = valeL(r2) - lc;
    let k2 = (1.0 - smoothstep(0.25, 0.6, abs(bZ(r2) - z) / z)) / (1.0 + s2 * s2 * 0.5);
    a2 += s2 * k2; w2 += k2;
  }
  let m2 = a2 / max(w2, 1e-3) * saturate(w2 / 2.0);
  let lz = log2(max(z, 120.0) / 300.0);
  let farK = smoothstep(1.0, 2.5, lz);
  let ep = e + m2 * 0.3;
  let base = e + m2 * 0.8;
  let cov = 1.0 - smoothstep(Q[11].w - 0.7, Q[11].w + 0.6, base);
  let warm = (cin.r - cin.b) / max(max(cin.r, cin.b), 1e-5);
  let lit = smoothstep(-0.22, 0.12, warm) * smoothstep(-2.0, -1.0, ep);
  let wood = 1.0 - smoothstep(0.1, 0.8, base);
  let sun = lit * wood;
  let nearK = 1.0 - vRec;
  var g = Q[8].z * (1.0 - smoothstep(0.2, 1.6, lz)) * mix(1.0, 0.5, lit) * mix(0.4, 1.0, wood);
  g += valeSoft((Q[11].y + Q[11].z * lz - base) * Q[11].x, 0.6) * cov;
  g += farK * (Q[9].x * lit + Q[13].y * smoothstep(Q[11].w + 0.3, Q[11].w + 1.4, ep));
  g += (vFine * Q[9].z + valeSoft(-m2, 0.6) * Q[9].w) * nearK;
  g -= (vFine * 0.9 + valeSoft(-m2, 0.8) * 0.3) * Q[9].y * vRec * (1.0 - 0.4 * lit);
  var c = cin * exp2(g * amt);
  let w = saturate(amt);
  let l = luma(c);
  let t = pow(saturate(log2(max(z, Q[7].z) / Q[7].z) / log2(Q[13].x / Q[7].z)), Q[7].w);
  let covP = 1.0 - smoothstep(Q[11].w - 0.6, Q[11].w + 0.4, ep);
  let green = bHue(vec3f(0.74, 1.1, 0.92));
  let cool = bHue(vec3f(0.76, 0.98, 1.4));
  let gold = bHue(mix(vec3f(1.3, 1.06, 0.55), vec3f(1.6, 0.95, 0.5), Q[10].y));
  c = max(mix(vec3f(l), c, mix(1.0, Q[10].z, w * wood)), vec3f(0.0));
  c = mix(c, green * l, saturate(Q[10].w * amt * covP * (1.0 - lit) * (1.0 - t)));
  c = mix(c, cool * l, saturate(Q[8].y * amt * covP * (1.0 - lit) * t));
  c = mix(c, gold * l, saturate(Q[10].x * amt * sun * mix(1.0, 0.8, t)));
  // one thin air over the valley, thicker with distance
  let air = bHue(mix(vec3f(0.78, 0.95, 1.4), vec3f(1.15, 0.98, 0.95), sunA * 0.4)) * Q[8].x;
  let hold = 1.0 - Q[8].w * lit * smoothstep(-1.5, 0.0, ep);
  return mix(c, air, saturate(Q[7].y * t * (1.0 - Q[13].w * smoothstep(1500.0, 2600.0, z)) * amt * hold));
}

fn boldLook(cin: vec3f, uv: vec2f, zr: f32, ex: f32, bl: vec3f, blur: f32) -> vec3f {
  let A = Q[3]; let M = Q[4]; let Wd = Q[5]; let N = Q[6];
  if (A.x <= 0.0) { return cin; }
  let k = A.x;
  var c = max(cin, vec3f(0.0));
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let ray = (vec4f(ndc.x / frame.proj[0][0], ndc.y / frame.proj[1][1], -1.0, 0.0) * frame.view).xyz;
  let dir = normalize(ray);
  let sky = zr <= 0.0;
  let z = select(linearDepth(zr), 1e5, sky);
  let wp = frame.camPos.xyz + ray * min(z, 2e4);
  let tele = smoothstep(4.0, 8.0, frame.proj[1][1]);
  let l0 = max(luma(c), 1e-5);
  let e0 = log2(l0 / 0.18);
  let lb = log2(max(luma(bl) * ex, 1e-5) / 0.18);
  // local exposure: compress bright regions only, keep their detail
  let over = max(lb - 0.9, 0.0);
  c *= exp2(-A.y * k * over * over / (over + 0.8) * smoothstep(-0.5, 1.0, e0));
  let warm = (c.r - c.b) / max(max(c.r, c.b), 1e-5);
  let lit = smoothstep(-0.05, 0.3, warm) * smoothstep(-1.5, 0.5, e0);
  let sunA = max(dot(normalize(dir.xz), normalize(frame.sunDir.xz)), 0.0);
  if (sky) {
    let el = max(dir.y, 0.0);
    let l = luma(c);
    // twigs drawn without depth are warm; leave them alone
    // a smooth gain by elevation, so faint cloud and twigs keep their own edges
    let blue = smoothstep(-0.3, 0.1, -warm);
    let g = mix(vec3f(1.12, 1.02, 0.94), vec3f(0.86, 0.93, 1.06), smoothstep(0.0, 0.3, el));
    c *= mix(vec3f(1.0), g, saturate(0.6 * M.z * k) * blue);
  } else {
    let twig = smoothstep(0.55, 0.75, warm) * (1.0 - smoothstep(0.0, 1.5, e0));
    let far = smoothstep(900.0, 2200.0, z) * (1.0 - tele) * (1.0 - twig);
    let va = vMask * (1.0 - twig); let vk = saturate(va);
    let mid = smoothstep(60.0, 300.0, z) * (1.0 - smoothstep(900.0, 2200.0, z)) * (1.0 - tele);
    // form on the range: broader local contrast on the same surface
    if (far > 0.01 && A.w > 0.0) {
      let rr = X.c.zw * (26.0 * X.c.y / 1080.0);
      let lc = log2(max(luma(textureSampleLevel(dofColor, linearSmp, uv, 0.0).rgb), 1e-5));
      var acc = 0.0; var ws = 0.0;
      for (var i = 0; i < 8; i++) {
        let a = f32(i) * 2.39996; let o = vec2f(cos(a), sin(a)) * rr * (0.5 + f32(i) * 0.18);
        let zz = bZ(uv + o);
        let s = log2(max(luma(textureSampleLevel(dofColor, linearSmp, uv + o, 0.0).rgb), 1e-5)) - lc;
        let w = (1.0 - smoothstep(0.15, 0.4, abs(zz - z) / z)) / (1.0 + s * s * 0.5);
        acc += s * w; ws += w;
      }
      let d = -acc / max(ws, 1e-3);
      c *= exp2(clamp(d, -0.8, 0.8) * A.w * k * far * saturate(ws / 3.0) * (1.0 - vk * Q[9].y));
    }
    // alpenglow on the high faces, cooler and deeper below
    let hi = smoothstep(Wd.z * 0.3, Wd.z * 3.0, wp.y);
    let lf = smoothstep(-0.3, 0.1, warm) * smoothstep(-1.5, 0.3, e0);
    let l = luma(c);
    let glowC = bHue(mix(vec3f(1.4, 0.96, 0.7), vec3f(1.6, 0.9, 0.68), hi)) * l * 1.3;
    let shC = bHue(vec3f(0.78, 0.96, 1.45)) * l * mix(0.72, 0.9, hi);
    let g = A.z * k * far;
    c = mix(c, mix(mix(c, shC, Wd.w * 1.4), glowC, lf), saturate(g * mix(0.75, 1.0, hi)));
    // middle ground: deeper shade, warmer light
    let lm = luma(c);
    let mc = mix(mix(c, bHue(vec3f(0.8, 1.0, 1.4)) * lm, 0.4) * 0.8, mix(c, bHue(vec3f(1.4, 0.97, 0.65)) * lm, 0.5) * 1.15, lit);
    c = mix(c, mc, saturate(mid * N.w * k));
    // shaped mist lying in the troughs
    if (M.x > 0.0 && z > 150.0 && tele < 1.0) {
      let mp = wp.xz;
      let n1 = bN(mp / 5200.0 + 0.21); let n2 = bN(mp / 1700.0 + 0.6); let n3 = bN(vec2f(mp.x, mp.y + wp.y * 3.0) / 600.0);
      let body = 0.25 + 0.75 * smoothstep(0.4, 0.6, n1 * 0.7 + n2 * 0.3);
      let top = M.y + (n1 - 0.5) * 260.0 + (n2 - 0.5) * 90.0 + (n3 - 0.5) * 30.0 + max(z - 1500.0, 0.0) * 0.05;
      let h = (top - wp.y) / 90.0;
      let dens = smoothstep(-0.6, 1.2, h) * body * smoothstep(250.0, 1200.0, z);
      let crest = 1.0 - smoothstep(0.0, 1.5, h);
      let mcol = mix(bHue(vec3f(0.85, 0.95, 1.35)) * 0.32, bHue(vec3f(1.35, 0.95, 0.8)) * 0.62, saturate(crest * 0.6 + sunA * 0.5));
      let onPk = smoothstep(1850.0, 2050.0, length(wp.xz)) * smoothstep(110.0, 200.0, wp.y) * step(0.001, Q[7].x);
      c = mix(c, mcol, saturate(dens * mix(M.x, 0.4, onPk) * k) * (1.0 - tele) * (1.0 - twig) * mix(1.0, Q[12].x, vk));
    }
    if (va > 0.002) { c = valeLook(c, uv, z, va, sunA); }
    // the wood: sun and shade pulled apart behind the subject
    let behind = smoothstep(U.b.x + 1.5, U.b.x + 10.0, z) * tele;
    if (behind > 0.0) {
      let lw = luma(c);
      let lwit = smoothstep(-0.1, 0.25, warm) * smoothstep(-1.8, 0.3, e0);
      let deep = smoothstep(U.b.x + 10.0, U.b.x + 90.0, z);
      let sc = mix(c, bHue(vec3f(0.8, 0.98, 1.35)) * lw, 0.5) * 0.8;
      let lc2 = mix(c, bHue(vec3f(1.4, 0.95, 0.65)) * lw, 0.5) * 1.3;
      var wc = mix(sc, lc2, lwit);
      wc = mix(wc, bHue(mix(vec3f(0.8, 0.97, 1.4), vec3f(1.3, 0.97, 0.75), sunA)) * 0.3, deep * N.z);
      c = mix(c, wc, saturate(behind * Wd.x * k));
    }
    // foreground falls off toward the lens
    let nr = 1.0 - smoothstep(U.b.x * 0.45, U.b.x * 0.9, z);
    c *= exp2(-N.x * k * nr);
    // split tone on everything
    // ease the yellow in sunlit foreground snow
    let ls = luma(c);
    let calm = (1.0 - smoothstep(40.0, 120.0, z)) * (1.0 - smoothstep(0.6, 0.8, warm));
    c = mix(c, vec3f(ls), 0.22 * saturate(k) * calm * smoothstep(0.0, 0.3, warm));
    let st = mix(vec3f(0.93, 1.0, 1.1), vec3f(1.06, 1.0, 0.94), lit);
    c = mix(c, c * bHue(st), saturate(Wd.y * k));
  }
  let lf2 = luma(c);
  c = max(mix(vec3f(lf2), c, mix(1.0, N.y, saturate(k))), vec3f(0.0));
  return c;
}
`;
