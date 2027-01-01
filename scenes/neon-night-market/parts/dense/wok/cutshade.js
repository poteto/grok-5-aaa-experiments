export function patchPiece(code, X) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('dense wok shader: missing ' + a);
    code = code.replace(a, () => b);
  };
  rep(
    'fn place0(i: u32) -> VOut {',
    `const WXC = ${X.ctl}u; const WXI = ${X.ins}u; const WXV = ${X.v}u;
var<private> wFine: f32; var<private> wChar: f32; var<private> wRun: vec4f; var<private> wKind: f32; var<private> wSt: f32;
var<private> wE0: vec4f; var<private> wId: f32; var<private> wAdd: vec3f;
//
var<private> wTri: vec3u; var<private> wTw: vec3f; var<private> wGrow: f32; var<private> wLoc: f32; var<private> wNa: u32; var<private> wNb: u32; var<private> wNs: f32;
fn wWord(f: f32) -> u32 { let b = bitcast<u32>(f); return (b & 0x7fffffu) | ((((b >> 23u) & 255u) - 64u) << 23u) | ((b >> 31u) << 29u); }
fn place0(i: u32) -> VOut {`,
  );
  rep('fn dPiece(i: u32) -> VOut {', 'fn dPiece1(i: u32) -> VOut {');
  rep(
    'let e = DEXT + (i - DNV) * 2u; let E0 = V[e]; let E1 = V[e + 1u];\n  let PI_ = V[DINS + u32(E1.w)]; let pw = PI_.x;\n  var A = V[i*5u];',
    `var E0 = wE0; var E1 = vec4f(0, 0, 0, wId);
  if (i < WXV) { let e = DEXT + (i - DNV) * 2u; E0 = V[e]; E1 = V[e + 1u]; }
  let PI_ = V[select(DINS, WXI, V[DCTL + 2u].w > 0.5) + u32(E1.w)]; let pw = PI_.x;
  var A = V[i*5u]; var wB = V[i*5u+1u]; var wC = V[i*5u+2u];
  if (i >= WXV) { wB.w = A.w + wSt; wC.w = wKind;
    if (wLoc < 1.0) {
      //
      let f0_ = u32(PI_.y); let st_ = max(u32(PI_.z) / 1000u, 1u); let n_ = f32((u32(PI_.z) % 1000u) / st_);
      let pw0 = min(fract(pw) * 1.25, 1.0); var l_ = vec3f(0); var n3 = vec3f(0); var e_ = vec3f(0); var g_ = 0.0;
      for (var k = 0u; k < 3u; k++) { let j = wTri[k]; let w = wTw[k]; if (w <= 0.0) { continue; }
        let a_ = V[j*5u]; l_ += a_.xyz * w; n3 += V[j*5u+1u].xyz * w; g_ += (f32((u32(a_.w) - f0_) / st_) + V[j*5u+2u].z) * w;
        let x_ = DEXT + (j - DNV) * 2u; e_ += V[x_].xyz * w; if (pw0 < 0.999) { l_ -= V[x_ + 1u].xyz * (w * (1.0 - pw0)); } }
      A = vec4f(mix(l_, A.xyz, wLoc), A.w); wB = vec4f(normalize(mix(n3, wB.xyz, wLoc) + 1e-5), wB.w); E0 = vec4f(mix(e_, E0.xyz, wLoc), 0.0);
      let g2_ = clamp(mix(g_, f32((u32(A.w) - f0_) / st_) + wC.z, wLoc), 0.0, n_); let s_ = min(floor(g2_), n_ - 1.0);
      A.w = f32(f0_ + u32(s_) * st_); wB.w = A.w + f32(st_); wC.z = g2_ - s_;
}
    wNa = u32(A.w); wNb = u32(wB.w); wNs = wC.z; }`,
  );
  rep('} let Bq = V[i*5u+1u]; let C = V[i*5u+2u];', '} let Bq = wB; let C = wC;');
  rep(
    '@group(1) @binding(0) var nz: texture_3d<f32>;',
    `
fn dPiece(i: u32) -> VOut {
  wFine = 0.0; wChar = 0.0; wGrow = 1.0; wLoc = 1.0; wAdd = vec3f(0);
  if (i < WXV) { return dPiece1(i); }
  let C3 = V[i*5u+3u]; let k4 = wWord(C3.z); let ri = u32(V[WXC + 2u].x) + (k4 >> 18u) * 2u; let R1 = V[ri + 1u];
  wRun = V[ri]; wId = R1.x; wKind = R1.y; wSt = R1.z;
  wE0 = vec4f(f32(k4 & 63u) / 63.0, f32((k4 >> 6u) & 63u) / 63.0, f32((k4 >> 12u) & 63u) / 63.0 * 2.0 - 1.0, 0.0);
  let S = V[WXI + ${X.np}u + u32(R1.x)]; let second = S.z > 0.5;
  let kr = wWord(select(V[i*5u+1u].w, C3.x, second)); let kp = wWord(select(V[i*5u+2u].w, C3.y, second));
  let ko = wWord(V[i*5u+4u].z);
  let fw = S.x; let grow = fw < 0.999 && (kr & 134217728u) != 0u;
  let a = kr & 524287u; let nj = (kr >> 19u) & 127u; let s = f32(kp & 4095u) / 4095.0;
  let t = f32((kp >> 12u) & 4095u) / 4095.0;
  //
  var m = a + 1u; var tw = vec3f(1.0 - t, t - s, s);
  if ((kr & 67108864u) != 0u) { if (t < s) { m = a + nj; tw = vec3f(1.0 - s, s - t, t); } }
  else if (s >= t) { m = a + nj; tw = vec3f(1.0 - s, s - t, t); }
  wTri = vec3u(a, m, a + nj + 1u); wTw = tw;
  let add = (vec3f(f32(ko & 1023u), f32((ko >> 10u) & 1023u), f32(ko >> 20u)) / 1023.0 * 2.0 - 1.0) * 0.032;
  wAdd = add * fw; if (grow) { wLoc = fw; wGrow = fw; }
  let o = dPiece1(i);
  wFine = fw; wChar = f32(kp >> 24u) / 63.0 * fw; dO2 = vec4f(wChar, 0.0, wFine, 0.0);
  return o;
}
@group(1) @binding(0) var nz: texture_3d<f32>;
`,
  );
  rep(
    'chr = sat(chr*dChar);',
    `chr = sat(chr*dChar);
  if (i.d2.z > 0.001) {
    // char laid out with the relief, its border broken by finer grain
    let wc = i.d2.x; let wn = (B.r - 0.5) * 0.5 + (m0.a - 0.5) * 0.4;
    let wc2 = ss(0.35, 0.6, wc + wn * ss(0.0, 0.3, wc)) * ${X.charK.toFixed(3)};
    chr = max(chr * (1.0 - 0.25 * i.d2.z), wc2);
    tint *= 1.0 + ${X.gain.toFixed(3)} * i.d2.z;
    //
    let wv = (fract(sin(i.q.z * 913.7) * 4375.85) * 2.0 - 1.0) * 1.0;
    tint *= mix(vec3f(1), vec3f(1.0 + 0.07 * wv, 1.0 + 0.1 * wv, 1.0 + 0.12 * wv), i.d2.z);
    if (m == 4u) {
      //
      let crest = sat(0.5 + i.d0.z * 0.9 + (m0.r - 0.5) * 0.8);
      tint *= mix(vec3f(1), mix(vec3f(0.72, 0.6, 0.58), vec3f(1.25, 1.2, 1.15), crest), i.d2.z);
    } else if (m == 5u || m == 7u) {
      //
      let rn = A; let rn2 = B;
      let on = m == 7u;
      let par = max(ss(select(0.5, 0.3, on), select(0.95, 0.9, on), abs(x)), max(1.0 - ss(0.04, select(0.2, 0.32, on), un), ss(select(0.8, 0.68, on), 0.96, un)));
      let rimE = select(max(sat(i.d0.z), par), sat(i.d0.z) * 0.9, face >= 2u);
      let br = sat(rimE * 1.15 + ((rn.r - 0.5) * 0.9 + (rn2.a - 0.5) * 0.7) * ss(0.0, 0.35, rimE));
      let brown = select(vec3f(0.55, 0.35, 0.28), vec3f(0.8, 0.5, 0.28), on);
      let flesh = select(vec3f(1.4, 2.2, 1.8), vec3f(1.3, 1.25, 1.15), on);
      let core = select(vec3f(1.2, 1.25, 1.15), vec3f(1.05, 1.03, 1.0), on);
      let sl = select(core, flesh, face >= 2u) * mix(vec3f(1), brown, br * 0.7);
      tint = mix(tint, sl, i.d2.z * select(0.35, 0.6, on));
      chr = max(chr, ss(0.62, 0.92, br * (0.6 + rn.a * 0.8) + (rn2.r - 0.5) * 0.7) * 0.6 * i.d2.z);
      dThru *= mix(1.0, select(1.0, 1.3, face >= 2u), i.d2.z);
    } else if (m == 3u || m == 2u) {
      //
      let body = mix(vec3f(0.72, 0.8, 0.7), vec3f(1.05, 1.02, 0.9), sat(ft));
      let juicy = select(body, vec3f(1.35, 1.25, 1.0), face >= 2u);
      if (!(tube && face == 1u)) {
        tint *= mix(vec3f(1), juicy, i.d2.z * 0.6); dThru *= mix(1.0, select(0.9, 1.1, face >= 2u), i.d2.z);
      }
    }
  }
`,
  );
  rep(
    'o.c = V[i*5u+3u]; o.q = V[i*5u+4u];',
    `o.c = V[i*5u+3u]; o.q = V[i*5u+4u];
  if (i >= WXV) { o.c = vec4f(wRun.xyz, o.c.w); o.q.z = wRun.w;
    if (wGrow < 1.0) { var u_ = vec2f(0); var c_ = 0.0;
      for (var k = 0u; k < 3u; k++) {
        let j = wTri[k] * 5u; let w = wTw[k]; if (w <= 0.0) { continue; }
        u_ += V[j + 2u].xy * w; c_ += V[j + 3u].w * w;
      }
      o.uv = mix(u_, o.uv, wGrow); o.c.w = mix(c_, o.c.w, wGrow);
}
}
`,
  );
  rep('o.m = u32(V[i*5u+2u].w + 0.5);', 'o.m = u32(select(V[i*5u+2u].w, wKind, i >= WXV) + 0.5);');
  rep(
    'let A = aNode(fa, u32(V[i*5u+1u].w), V[i*5u+2u].z,',
    'let A = aNode(select(fa, wNa, i >= WXV), select(u32(V[i*5u+1u].w), wNb, i >= WXV), select(V[i*5u+2u].z, wNs, i >= WXV),',
  );
  return code;
}
