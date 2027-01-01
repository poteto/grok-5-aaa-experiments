export const SURF = /* wgsl */ `
fn detailTakes(mat: u32) -> bool {
  if (mat >= 64u && mat < 73u) { return true; }
  return mat == 7u || mat == 8u || mat == 9u || mat == 10u || mat == 16u || mat == 12u;
}
fn detailCov(r: f32, c: f32, w: f32) -> f32 {
  let t = 1.0 - c; let k = clamp(c, 0.0, 1.0);
  return mix(smoothstep(t - w, t + w, r) * step(0.004, c), k, smoothstep(0.15, 0.45, w));
}
fn detailD8(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(detailB, xRep, uv, l, dx, dy); }
fn detailCol(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  return textureSampleGrad(detailA, xRep, uv, l, dx, dy).rgb;
}

fn detailSurf(c0: vec3f, mat0: u32) -> BS {
  var s = bS(c0, 0.85);
  var mat = mat0;
  var q = gUV; var qx = gDx; var qy = gDy; var T = xT(); var B = xB();
  var wear = gWear; var par = gPar; var up = gAux * 4.0 - 1.0; var dn = gRoughIn * 4.0 - 1.0; var edge = gExt * 2.0;
  let own = mat0 >= 64u;
  if (!own) {
    up = 0.6; dn = 1.5; edge = 0.0; par = 0.0; wear = 0.0;
    switch mat0 {
      case 7u: { mat = 64u; wear = 0.3; }
      case 8u: { mat = 65u; wear = 0.2; }
      case 9u: { mat = 66u; wear = gWear; }
      case 10u: { mat = 68u; }
      case 16u: { mat = 67u; wear = 0.3; }
      case 12u: { mat = 69u; wear = 0.35; par = 0.3; }
      default: { mat = 69u; wear = gWear; par = gPar; }
    }
    if (mat0 != 9u && mat0 != 16u) { bSetProj(); q = gPU; qx = gPx2; qy = gPy2; T = gPT; B = gPB; }
  }
  let age = gAge; let old = min(gOld, 1.0);
  let px = gPx;
  let near = 1.0 - smoothstep(0.006, 0.03, px);
  let main = xMain();
  let r = bH3(vec2f(gSeed * 255.0, 3.0), 0.41);
  let fl = vec2f(1.0, -1.0);
  let tq = q * fl; let tx = qx * fl; let ty = qy * fl;

  if (mat == 70u) {
    let w = detailD8(7, tq * 0.6, tx * 0.6, ty * 0.6);
    s = bS(c0 * (0.6 + 0.8 * w.r) * (0.7 + 0.6 * w.b), 1.0);
    s.spec = 0.0; s.sh = par * 0.5; s.ao = 0.4 + 0.6 * par;
    return s;
  }

  let L = hSunDir();
  let lt = vec3f(dot(L, T), dot(L, B), dot(L, gN));
  let upF = clamp(gN.y, 0.0, 1.0); let vert = 1.0 - abs(gN.y);
  let wp = gW - gOrg;
  let wq = vec2f(dot(wp, T), -dot(wp, B));
  let wk = vec2f(0.33, 0.25);
  let W = detailD8(7, wq * wk + vec2f(gOrg.x * 0.37, gOrg.z * 0.21), tx * wk, ty * wk);
  let soft = clamp(px * 6.0, 0.02, 0.5);
  let low = 1.0 - smoothstep(0.0, 0.35, up + (W.b - 0.5) * 0.25);
  let under = 1.0 - smoothstep(0.0, 0.12, dn);

  if (mat == 69u) {
    let k = 1.1; let o = r.xy * 3.0;
    let M = detailD8(8, tq * k + o, tx * k, ty * k);
    let D = detailD8(11, tq * k + o, tx * k, ty * k).zw * 2.0 - 1.0;
    let bare = par;
    let amt = clamp(((age - 0.5) * 0.12 + old * 0.02) * smoothstep(0.0, 0.2, wear) + wear * 0.5 + edge * 0.3 + (W.b - 0.5) * 0.12 * min(wear * 4.0 + edge, 1.0), 0.0, 0.9);
    let rust = detailCov(M.g, amt, soft * 0.6 + 0.01);
    let halo = detailCov(M.g, amt * 1.8 + 0.03 * age, 0.12) * (1.0 - rust);
    let rustC = mix(vec3f(0.30, 0.105, 0.035), vec3f(0.10, 0.042, 0.022), clamp(M.b * 1.6, 0.0, 1.0));
    let chalk = clamp(age * 0.7 + (M.r - 0.5) * 1.2 + (W.b - 0.5) * 0.4, 0.0, 1.0);
    var paint = mix(c0, bSat(c0, 0.7) * 1.12 + 0.01, chalk * 0.55);
    paint *= 1.0 - 0.22 * detailCov(W.g, 0.3, 0.15) * age * vert + 0.05 * age;
    let zinc = mix(c0, vec3f(0.30, 0.30, 0.29), age * 0.45) * (0.75 + 0.5 * M.r);
    var c = mix(paint, zinc, bare);
    c = mix(c, c * vec3f(0.9, 0.7, 0.55) + rustC * 0.15, halo * 0.6);
    c = mix(c, c * vec3f(0.85, 0.6, 0.42), clamp(M.a * 1.5, 0.0, 1.0) * min(wear * 2.0, 0.8) * vert);
    c = mix(c, rustC, rust * 0.92);
    c *= 1.0 - 0.15 * M.a * near * (1.0 - bare);
    s.alb = c;
    s.metal = bare * mix(0.85, 0.6, age) * (1.0 - rust);
    s.rough = mix(mix(mix(0.38, 0.62, chalk), 0.42 + (M.r - 0.5) * 0.4, bare), 0.92, rust);
    s.n = normalize(gN + (T * D.x + B * D.y) * (0.5 + 0.6 * age) * detailK().w);
    s.spec = mix(0.8, 0.4, rust);
    return s;
  }

  var l = 0; var gain = vec3f(1.0); var off = r.xy * 7.0; var bump = 1.0; var lich = 0.0; var moss = 0.0;
  var soot = 0.0; var damp = wear;
  var rough = 0.85; var spec = 0.6; var deep = 0.0; var scaleK = 1.0;
  switch mat {
    case 64u: {
      l = select(0, 1, par > 0.5); lich = 0.06 + 0.3 * age * (0.2 + 1.3 * r.z * r.z); moss = damp; bump = 1.4;
      rough = 0.82; spec = 0.7; scaleK = 0.9 + 0.5 * r.z;
    }
    case 65u: { l = 2; lich = 0.05 * age; moss = damp * 0.25; bump = 0.7; rough = 0.92; spec = 0.5; }
    case 66u: {
      l = 3; off = vec2f(floor(r.x * 4.0) * 0.25, floor(r.y * 7.0) * 2.0 / 14.0); soot = wear; damp = 0.0;
      lich = 0.03 * age; deep = 1.0; bump = 1.2;
    }
    case 67u: { l = 4; lich = 0.10 + 0.2 * age; moss = damp; deep = 1.0; bump = 1.1; }
    case 68u: { l = 5; soot = wear; damp = 0.0; rough = 0.9; spec = 0.5; bump = 1.3; }
    case 71u: { l = 3; off = vec2f(0.0); soot = wear; damp = 0.0; lich = 0.02 * age; bump = 1.2; }
    default: { l = 2; soot = wear; damp = 0.0; scaleK = 2.5; rough = 0.95; }
  }
  let MD = detailD(u32(l));
  let k = MD.w * scaleK;
  var uv = tq * k + off; let dx = tx * k; let dy = ty * k;
  if (mat == 71u) { uv = tq; }
  let ddx = select(dx, tx, mat == 71u); let ddy = select(dy, ty, mat == 71u);
  let depth = detailD(u32(l) + 6u).x * MD.w;
  var sh = 1.0;
  if (deep > 0.0 && main && px < 0.012) {
    let vt = vec3f(dot(gV, T), -dot(gV, B), max(dot(gV, gN), 0.25));
    let st = -vt.xy / vt.z * depth * (1.0 - smoothstep(0.006, 0.012, px));
    var hcur = 1.0; var cur = uv; let n = 8;
    var hs = textureSampleLevel(detailB, xRep, cur, l, 1.0).b;
    for (var i = 0; i < n; i++) {
      if (hs >= hcur) { break; }
      hcur -= 1.0 / f32(n); cur += st / f32(n); hs = textureSampleLevel(detailB, xRep, cur, l, 1.0).b;
    }
    uv = cur;
  }
  var R = detailD8(l, uv, ddx, ddy);
  var tex = detailCol(l, uv, ddx, ddy);
  if (deep > 0.0 && main && px < 0.02 && lt.z > 0.02) {
    let ld = vec2f(lt.x, -lt.y) / max(lt.z, 0.2) * depth;
    var o = 0.0;
    for (var i = 1; i <= 4; i++) {
      let f = f32(i) * 0.2; let hs = textureSampleLevel(detailB, xRep, uv + ld * f, l, 1.0).b;
      o = max(o, (hs - R.b - f) * 6.0);
    }
    sh = 1.0 - clamp(o, 0.0, 1.0) * 0.85 * (1.0 - smoothstep(0.01, 0.02, px));
  }
  var mean = MD.rgb;
  if (mat == 71u) { mean = vec3f(0.293, 0.126, 0.081); }
  if (mat == 67u) { mean = MD.rgb * 1.08; }
  var c = tex / mean * c0;
  var nxy = (R.xy * 2.0 - 1.0) * bump * detailK().w;
  var ao = R.a;
  if (mat == 64u) {
    c = max(c0 + (c - c0) * (1.25 + 0.6 * (1.0 - near)), vec3f(0.01));
    //DETAIL_LIB
  }
  if (!own && mat == 66u) { c = tex * mix(vec3f(1.0), c0 / vec3f(0.26, 0.10, 0.06), 0.8) * 0.92; }
  let cav = 1.0 - ao;

  if (mat == 64u || mat == 67u) {
    c *= 0.8 + 0.4 * W.b;
    c *= 1.0 + (W.r - 0.5) * (0.4 + 0.5 * old);
    let crust = detailCov(W.r * 0.6 + W.b * 0.4, 0.1 + 0.18 * old + 0.1 * age, soft + 0.1);
    c = mix(c, c * vec3f(0.6, 0.58, 0.56), crust * 0.7);
    c *= 1.1;
  } else if (mat == 65u || mat == 72u) {
    c *= 0.84 + 0.32 * W.b;
    let grp = smoothstep(0.3, 0.7, W.b);
    let run = detailCov(W.g, 0.2 + 0.4 * grp, 0.14) * (0.25 + 0.75 * (1.0 - smoothstep(0.0, 0.5 + grp, dn))) * vert;
    c *= 1.0 - 0.32 * run * (0.4 + age) + 0.04 * age;
    let rise = (1.0 - smoothstep(0.0, 0.22 + 0.2 * W.r, up)) * (0.4 + 0.6 * damp) * step(f32(mat), 65.5);
    c = mix(c, c * vec3f(0.62, 0.64, 0.56), rise * 0.8);
    let eff = detailCov(1.0 - W.g, 0.08, 0.05) * vert * age;
    c = mix(c, c * 1.35 + 0.02, eff * 0.5);
  } else if (mat == 66u || mat == 71u) {
    c = mix(c, bSat(c, 0.65) * 0.8, age * 0.6 * detailCov(W.b, 0.5, 0.2));
    c *= 1.0 - 0.3 * detailCov(W.g, 0.3, 0.12) * age * vert;
    c *= 1.0 + (W.r - 0.5) * 0.5 * age;
  } else if (mat == 68u) {
    let loss = detailCov(W.a, clamp((age - 0.45) * 0.15 + (1.0 - smoothstep(0.0, 0.3, dn)) * 0.04, 0.0, 0.12), soft * 0.5 + 0.01);
    if (loss > 0.01) {
      let bu = tq * 0.96; let bk = detailCol(3, bu, tx * 0.96, ty * 0.96);
      let br = detailD8(3, bu, tx * 0.96, ty * 0.96);
      c = mix(c, mix(bSat(bk, 0.6) * 0.8, c0 * 0.5, 0.5), loss); nxy = mix(nxy, (br.xy * 2.0 - 1.0) * 1.2, loss);
      ao = mix(ao, br.a * 0.8, loss);
    }
    c *= 0.88 + 0.2 * W.b;
    c *= 1.0 - 0.35 * detailCov(W.g, 0.35, 0.15) * age * vert * (1.0 - smoothstep(0.2, 1.6, dn));
  }

  if (soot > 0.0) {
    let reach = 0.25 + 0.6 * soot;
    let f = (1.0 - smoothstep(0.0, reach * (0.5 + W.g), dn)) * soot;
    let sm = clamp(f * 1.5 + (W.r - 0.5) * 0.9 * min(f * 3.0, 1.0) + cav * 0.4 * f, 0.0, 1.0);
    c = mix(c, vec3f(0.028, 0.026, 0.025), sm * 0.85);
    rough = mix(rough, 0.95, sm);
  }
  if (mat == 64u || mat == 65u || mat == 67u) {
    let soil = low * (0.5 + 0.5 * W.r);
    c = mix(c, c * vec3f(0.66, 0.62, 0.56), soil * 0.6);
  }

  let gk = 0.9;
  let guv = tq * gk + r.zx * 5.0;
  let G = detailD8(6, guv, tx * gk, ty * gk);
  let gsoft = clamp(px * 8.0, 0.015, 0.5);
  let lc = clamp(lich * (0.3 + 1.4 * W.b) * (0.7 + 0.8 * upF) * (1.0 - under * 0.7), 0.0, 0.6);
  let li = detailCov(G.g, lc, gsoft + 0.01) * (1.0 - cav * 0.7);
  var lcol = mix(vec3f(0.30, 0.32, 0.25), vec3f(0.40, 0.40, 0.36), smoothstep(0.3, 0.5, G.a));
  lcol = mix(lcol, vec3f(0.07, 0.068, 0.06), smoothstep(0.62, 0.68, G.a));
  lcol = mix(lcol, vec3f(0.30, 0.23, 0.11), smoothstep(0.9, 0.93, G.a));
  lcol *= 0.6 + 0.8 * G.b;
  lcol = mix(c, lcol, select(0.75, 0.4, mat == 65u));
  c = mix(c, lcol, li * 0.85);
  rough = mix(rough, 0.95, li);
  if (moss > 0.0) {
    let ledge = smoothstep(0.35, 0.8, upF);
    let foot = 1.0 - smoothstep(0.0, 0.18, up + (W.b - 0.5) * 0.15);
    let mc = clamp(moss * (0.7 * ledge + 0.55 * foot + 0.35 * cav) * (0.3 + 1.3 * (1.0 - W.b)) * (0.5 + age * 0.7), 0.0, 0.7);
    let mo = detailCov(G.r + (R.b - 0.5) * 0.35, mc, gsoft + 0.08);
    if (mo > 0.01) {
      let mr = detailD8(11, guv, tx * gk, ty * gk).xy * 2.0 - 1.0;
      let fine = dot(tex / mean, vec3f(0.33));
      let mcol = mix(vec3f(0.04, 0.05, 0.018), vec3f(0.10, 0.105, 0.035), clamp(0.5 + mr.y * 1.5 + (W.r - 0.5), 0.0, 1.0)) * clamp(fine, 0.6, 1.5);
      c = mix(c, mcol, mo * select(0.85, 0.5, mat == 65u)); nxy = mix(nxy, mr * 1.0 + nxy * 0.5, mo);
      rough = mix(rough, 1.0, mo); spec = mix(spec, 0.3, mo);
      s.sheen = mo;
    }
  }
  s.alb = c; s.rough = rough; s.spec = spec;
  s.n = normalize(gN + T * nxy.x + B * nxy.y);
  let contact = (1.0 - 0.45 * under) * (1.0 - 0.35 * (1.0 - smoothstep(-0.02, 0.15, up)));
  s.ao = ao * select(1.0, contact, own && mat != 66u && mat != 68u && mat != 71u && mat != 72u);
  s.sh = sh * mix(1.0, ao, 0.35);
  return s;
}
`;

const LIB = `{
      c = max(c0 + (tex / mean * c0 - c0) * (1.1 + 0.9 * (1.0 - near)), vec3f(0.01)) * mix(1.0, 1.06, 1.0 - near);
      lich *= 0.3; rough = 0.81;
    }`;
export const surfCode = (lib) => SURF.replace('//DETAIL_LIB', lib ? LIB : '');
