export const SHADING_WGSL = /* wgsl */ `fn baseGrad(p: vec2f, e: f32) -> vec2f {
  return vec2f(baseH(p + vec2f(e, 0.0)) - baseH(p - vec2f(e, 0.0)), baseH(p + vec2f(0.0, e)) - baseH(p - vec2f(0.0, e))) / (2.0 * e);
}
fn nrm(g: vec2f) -> vec3f { return normalize(vec3f(-g.x, 1.0, -g.y)); }
fn lodFor(r: f32) -> f32 { return clamp(log2(max(r, 1e-4) / TP.deform2.x), 0.0, 5.0); }

// ---- glints: gated binomial counts of ice facets per world cell (after Deliot & Belcour 2023)
fn gh(c: vec2i, s: u32) -> u32 { return hashU((u32(c.x) * 0x8da6b343u) ^ hashU((u32(c.y) * 0xd8163841u) ^ s)); }
fn glintLevel(p: vec2f, cell: f32, toPx: mat2x2f, hv: vec3f, prob: f32, nfl: f32, s: u32) -> f32 {
  let g = p / cell; let c = vec2i(floor(g));
  let dir = vec2i(floor(hv.xz * 40.0 + hv.y * 17.0));
  let h0 = gh(c, s);
  let u = hashUf(h0 ^ (u32(dir.x) * 7919u) ^ (u32(dir.y) * 104729u));
  let pl = 1.0 - pow(1.0 - prob, nfl);
  if (u > pl) { return 0.0; }
  let hh = hashU(h0 + 17u);
  let off = vec2f(f32(hh & 255u), f32((hh >> 8u) & 255u)) / 255.0 * 0.7 + 0.15;
  let d = toPx * ((g - vec2f(c) - off) * cell);
  let w = 0.12 + 1.9 * pow(f32((hh >> 16u) & 255u) / 255.0, 6.0);
  let cnt = 1.0 + nfl * prob;
  return exp(-dot(d, d) * 1.1) * w * cnt;
}
fn glints(p: vec2f, fp: f32, toPx: mat2x2f, hv: vec3f, prob: f32, dens: f32) -> f32 {
  let lv = clamp(log2(fp * 6.0 / 0.002), 0.0, 7.0); let l0 = floor(lv); let lf = lv - l0;
  let c0 = 0.002 * exp2(l0);
  // facets thin out per area as cells grow so far fields don't turn to noise
  let n0 = dens * (1.0 - smoothstep(1.0, 4.5, lv) * 0.75);
  var g = glintLevel(p, c0, toPx, hv, prob, n0 * (1.0 - lf), u32(l0) * 13u + 1u);
  if (lf > 0.02) { g += glintLevel(p, c0 * 2.0, toPx, hv, prob, n0 * lf * 1.2, u32(l0 + 1.0) * 13u + 1u); }
  return g * (1.0 - smoothstep(4.0, 5.5, lv));
}

// Relief of broken snow in one projection plane at two scales.
fn soft3(t: vec3f) -> vec3f { return t / (1.0 + 0.5 * length(t.xy)); }
fn rubS(q: vec2f, gx: vec2f, gy: vec2f, off: vec2f, deep: f32) -> vec3f {
  let T1 = TRUB * 0.9; let T2 = TRUB * 2.0;
  let a = soft3(textureSampleGrad(tRub, repSmp, q / T1 + off, gx / T1, gy / T1).xyz);
  let b = soft3(textureSampleGrad(tRub, repSmp, q.yx / T2 + off * 0.3, gx.yx / T2, gy.yx / T2).xyz);
  return a * mix(1.0, 0.8, deep) + vec3f(b.yx, b.z) * mix(0.5, 1.2, deep);
}
fn openSun(wp: vec3f, v: vec3f) -> f32 {
  let q = wp + vec3f(0.0, 0.15, 0.0); let e = vec3f(-frame.sunDir.z, 0.0, frame.sunDir.x) * 0.12;
  return 0.25 * (sunShadowCheap(q + e) + sunShadowCheap(q - e) + sunShadowCheap(q + e * 0.4 + vec3f(0, 0.05, 0)) + sunShadowCheap(q - e * 0.4 - vec3f(0, 0.04, 0)));
}
@fragment fn fs(i: VOut) -> GOut { if (vmask(i.gp) > VCUT) { discard; } return shade(i); }
fn shade(i: VOut) -> GOut {
  let wp = i.wp; let p = i.gp;
  let toC = frame.camPos.xyz - wp; let dist = length(toC); let v = toC / dist;
  let l = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let pxw = dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  var dpx = dpdx(p); var dpy = dpdy(p); var dwx = dpdx(wp); var dwy = dpdy(wp);
  let uv = defUV(p); let inside = defInside(uv);
  let lod0 = max(0.0, log2(pxw / TP.deform2.x));

  var a = vec4f(0.0); var b = vec4f(0.0, 0.0, 1.0, 1.0); var c = vec4f(0.0);
  var wide = 0.0; var efade = 1.0; var reach = 0.0;
  if (inside) {
    a = textureSampleLevel(fA, linearSmp, uv, lod0);
    b = textureSampleLevel(fB, linearSmp, uv, lod0);
    c = textureSampleLevel(fC, linearSmp, uv, lod0);
    wide = textureSampleLevel(fA, linearSmp, uv, 4.0).a;
    reach = smoothstep(0.004, 0.08, wide);
    // fade out toward the border of the simulated region
    let eb = min(uv, 1.0 - uv) / TP.deform.zw; let ef = smoothstep(0.0, 0.15, min(eb.x, eb.y)); reach *= ef;
    if (ef < 1.0) { b.z = mix(1.0, b.z, ef); b.w = mix(1.0, b.w, ef); c = mix(vec4f(c.r, 0.0, 0.0, 0.0), c, ef); wide *= ef; efade = ef; }
  }
  if (gVol > 0.0) {
    // inside the 3D region gradients and visibility come from the volume
    let vv = 1.0 - smoothstep(0.0, 0.012, gVPath);
    c.r = mix(c.r, vv * max(dot(gVN, l), 0.0), gVol); c.g = mix(c.g, gVPath, gVol);
    b = mix(b, vec4f(vg(gVN) - baseGrad(p, 0.02), vv, max(gVSky, 0.03)), gVol);
    c.a = mix(c.a, (gVCrease - 0.1) * 0.012, gVol);
    a.r = min(a.r, mix(a.r, wp.y - baseH(p), gVol)); a.a = max(a.a, gVol * smoothstep(0.002, 0.02, abs(wp.y - baseH(p))));
  }
  let dist01 = a.a; let loose = sat(a.b * 2.5); let comp = a.g * (1.0 - loose);
  let inX = 1.0;

  // smooth analytic footprint on disturbed relief
  let gb0 = baseGrad(p, clamp(pxw * 1.5, TP.nearTex.z, 1.5));
  if (gVol > 0.0) { dpx = vec2f(pxw, 0.0); dpy = vec2f(0.0, pxw); wide = 1.0; }
  let gM = gb0 + b.xy; let nM = nrm(gM);
  {
    let ns = normalize(mix(nM, vec3f(0, 1, 0), 0.3));
    let rt = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x);
    let dn = -vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    let vn = -max(dot(v, ns), 0.06);
    let k = sat(wide * 4.0 + dist01);
    dwx = mix(dwx, (rt + v * (dot(rt, ns) / vn)) * pxw, k); dwy = mix(dwy, (dn + v * (dot(dn, ns) / vn)) * pxw, k);
    dpx = dwx.xz; dpy = dwy.xz;
  }
  let fa = max(length(dpx), 1e-5); let fb = max(length(dpy), 1e-5);
  let fmin = min(fa, fb); let fmax = max(fa, fb);

  let aux = textureSampleLevel(nearAux, linearSmp, nearUV(p), 0.0);
  let hz = textureSampleLevel(horizonTex, linearSmp, nearUV(p), 0.0);

  // ---- undisturbed detail from simulated tiles
  let det = TP.feat.z;
  let graze = smoothstep(3.0, 14.0, fmax / fmin);
  let lx0 = dpx * min(1.0, fmin * 4.0 / fa); let ly0 = dpy * min(1.0, fmin * 4.0 / fb);
  let soft = max(1.0, 0.006 / frame.params2.w / fmin); let lx = lx0 * soft; let ly = ly0 * soft;
  // two offset copies, never rotated, so the baked self-shadow stays valid
  let sel = smoothstep(0.44, 0.56, vnoise(p * 0.37 + 3.7));
  var grip = vec2f(0.0); let busy = smoothstep(0.3, 0.7, vnoise(p * 0.6 - 7.0));
  var st = vec4f(0.0, 0.0, 0.0, 1.0); var stb = vec4f(0.0, 0.0, 0.0, 1.0);
  let TB = TSET * 3.3;
  if (det > 0.0) {
    if (sel < 1.0) { st = textureSampleGrad(tMid, repSmp, p / TSET, lx / TSET, ly / TSET); }
    if (sel > 0.0) { st = mix(st, textureSampleGrad(tMid, repSmp, p / TSET + vec2f(0.43, 0.71), lx / TSET, ly / TSET), sel); }
    stb = textureSampleGrad(tMid, repSmp, p / TB + 0.2, lx / TB, ly / TB);
    // faint wind ripples on scoured, wind-packed patches; tile x runs downwind
    let wu = TP.wind.xy; let wv2 = vec2f(-wu.y, wu.x); let TR = 2.0;
    let rp = textureSampleGrad(tRip, repSmp, vec2f(dot(p, wu), dot(p, wv2)) / TR, vec2f(dot(lx, wu), dot(lx, wv2)) / TR, vec2f(dot(ly, wu), dot(ly, wv2)) / TR).xy;
    grip = (wu * rp.x + wv2 * rp.y) * TP.wind.z * sat(aux.r * 2.5) * (1.0 - busy * 0.6) * 1.6;
  }
  let f1 = textureSampleGrad(tFine, repSmp, p / TFINE, dpx / TFINE, dpy / TFINE);
  let calm = smoothstep(0.3, 0.65, vnoise(p * 1.3 + 11.0) * 0.7 + vnoise(p * 4.0) * 0.3);
  let gk = mix(0.45, 1.2, sat(calm + aux.b * 2.0));
  let lk = (0.35 + 0.45 * busy + 0.8 * sat(aux.b * 3.0) - 0.2 * aux.r) * mix(0.75, 1.25, graze) * TP.tune2.x;
  let lb = (0.35 + 0.4 * (1.0 - busy)) * mix(0.7, 1.5, graze) * TP.tune2.x;
  let keep = (1.0 - dist01) * det * TP.tune.x;
  let gLm = (st.xy * lk + stb.xy * lb + grip) * keep;
  let gDet = gLm + f1.xy * keep * gk * frame.params2.z;
  let crisp = frame.lk[0].w; let gDetSoft = gLm + f1.xy * (0.2 + 0.6 * crisp) * keep * frame.params2.z;
  let lvis = mix(1.0, st.w, sat(lk * keep) * 0.6) * mix(1.0, stb.w, sat(lb * keep) * 0.5);

  // ---- disturbed relief
  let rad = optDiffuseRadius(comp);
  let rl = max(lod0, lodFor(rad.y * 2.0 * TP.tune.y));
  var steep = 0.0; var gS = b.xy; var rub = vec3f(0.0); var rcav = 0.0; var bs = b; var cs3 = c; var cw = c; var ao = b.w;
  reach = max(max(reach, dist01), sat(max(1.0 - b.z, 1.0 - b.w) * 20.0)) ; reach = max(reach, gVol);
  if (inside && reach > 0.0) {
    bs = textureSampleLevel(fB, linearSmp, uv, rl);
    cs3 = mix(vec4f(c.r, c.g, 0.0, 0.0), textureSampleLevel(fC, linearSmp, uv, rl), reach);
    cw = mix(vec4f(c.r, c.g, 0.0, 0.0), textureSampleLevel(fC, linearSmp, uv, max(rl, lodFor(rad.y * 12.0 * TP.tune.y))), reach);
    gS = mix(b.xy, bs.xy, 0.6); ao = mix(1.0, textureSampleLevel(fB, linearSmp, uv, max(lod0, 1.5)).w, efade); bs.z = mix(1.0, bs.z, efade); cs3 = mix(vec4f(cs3.r, vec3f(0.0)), cs3, efade); cw = mix(vec4f(cw.r, vec3f(0.0)), cw, efade);
    if (gVol > 0.0) {
      let gw3 = vg(gVW) - gb0; bs = mix(bs, vec4f(gw3, b.z, b.w), gVol); cs3 = mix(cs3, vec4f((1.0 - smoothstep(0.0, 0.02, gVPath)) * max(dot(gVW, l) + 0.03, 0.0), gVPath, c.b, c.a), gVol);
      gS = mix(b.xy, bs.xy, 0.6); ao = mix(ao, b.w, gVol);
    }
    // Steep height-field walls smear column noise into vertical flutes: smooth their macro slope.
    steep = smoothstep(0.3, 0.6, 1.0 - nM.y);
    if (steep > 0.0) { let gw = textureSampleLevel(fB, linearSmp, uv, max(rl, 2.2)).xy; gS = mix(gS, gw * 1.15, steep * 0.8 * (1.0 - gVol)); }
    // pressed faces stay smoother where the body packed them; broken faces collect crumbs in patches
    let rvar = mix(1.0, mix(0.3, 1.15, smoothstep(0.35, 0.65, vnoise3(wp * 7.0))) * mix(1.0, 0.45, sat(a.g * 1.4 - a.b * 2.0)), TP.wind.w);
    let rk = dist01 * TP.feat.w * max((1.0 - 0.6 * comp) * (0.6 + 0.4 * loose), steep) * rvar;
    if (rk > 0.01) {
      let deep = smoothstep(0.05, 0.2, -a.r);
      // triplanar rubble: two scales, weights from the smoothed wall normal
      let nW = nrm(gS + gb0);
      var w3 = abs(nW); w3 = w3 * w3; w3 *= w3; w3 /= (w3.x + w3.y + w3.z);
      var gsum = vec3f(0.0); var cv = 0.0;
      if (w3.y > 0.04) { let t = rubS(wp.xz, dwx.xz, dwy.xz, vec2f(0.1), deep); gsum += vec3f(t.x, 0.0, t.y) * w3.y; cv += t.z * w3.y; }
      if (w3.x > 0.04) { let t = rubS(wp.zy, dwx.zy, dwy.zy, vec2f(0.4), deep); gsum += vec3f(0.0, t.y, t.x) * w3.x; cv += t.z * w3.x; }
      if (w3.z > 0.04) { let t = rubS(wp.xy, dwx.xy, dwy.xy, vec2f(0.7), deep); gsum += vec3f(t.x, t.y, 0.0) * w3.z; cv += t.z * w3.z; }
      gsum /= max(w3.x * step(0.04, w3.x) + w3.y * step(0.04, w3.y) + w3.z * step(0.04, w3.z), 0.1);
      gsum -= nW * dot(gsum, nW); rub = gsum * rk * TP.tune.z * (1.0 + 0.4 * steep) * mix(1.0, VP.sun.w, gVol); rcav = cv * rk;
    }
  }
  let nSharp = normalize(nrm(gb0 + b.xy + gDet) - rub);
  let nD = normalize(nrm(gb0 + gS + gDetSoft) - rub * 0.6);
  let nGeo = nrm(gb0);

  // ---- sun
  let sv = sunVis(wp, nrm(gb0 + gS * 0.5), i.pos.xy);
  let sss = TP.feat.x;
  let driftVis = hz.r;
  let outer = min(sv.sharp, driftVis);
  let fvis = mix(b.z, bs.z, 0.7 * sss);

  // direct irradiance: texture-space diffusion inside disturbed snow
  let nlSharp = max(dot(nrm(gb0 + b.xy + gDetSoft), l), 0.0);
  var irr = vec3f(nlSharp * b.z * lvis);
  let kT = sat(wide * 6.0 + dist01) * sss;
  if (kT > 0.0) {
    // per-channel blend of a narrow and wide kernel follows the Burley profile
    let diff = vec3f(c.r) * optGaussWeight(0u) + vec3f(cs3.r) * optGaussWeight(1u) + vec3f(cw.r) * optGaussWeight(2u);
    let rubMod = clamp(1.0 + (dot(nD, l) - dot(nrm(gS + gb0), l)) * 2.0, 0.6, 1.5);
    // on walls the texels are stretched, so light them per pixel with the wall's own relief
    let wallMod = clamp(1.0 + (dot(nD, l) - dot(nrm(bs.xy + gb0), l)) * 1.2, 0.6, 1.4);
    irr = mix(irr, mix(diff * rubMod, mix(diff, vec3f(cw.r), 0.35 * (1.0 - 0.7 * gVol)) * wallMod, steep), kT);
  }
  if (sss > 0.0 && kT < 1.0) {
    // soft terminator for centimeter relief on open snow
    let nlD = dot(nD, l);
    let wrap = max((nlD + 0.3) / 1.3, 0.0) * smoothstep(-0.03, 0.08, dot(nGeo, l));
    let gate = smoothstep(-0.03, 0.08, dot(nGeo, l)); let w0 = mix(max(dot(nGeo, l), 0.0), max((dot(nGeo, l) + 0.3) / 1.3, 0.0) * gate, 0.4);
    irr = mix(vec3f(max(mix(mix(max(nlD, 0.0), wrap, 0.4), w0 + 1.3 * (nlD - dot(nGeo, l)) * max(gate, 0.3), crisp), 0.0) * b.z * lvis) * mix(1.0, 1.0, 0.0) , irr, kT);
  }
  let nB = select(nD, normalize(nD + l * (0.12 - dot(nD, l))), dot(nD, l) < 0.12);
  let brdf = min(vec3f(0.6), optBrdf(nB, l, v, comp, mix(0.8, 0.65, aux.r * (1.0 - dist01)) - 0.15 * comp));
  let alb = TP.tune2.y;
  var direct = brdf * irr * E * outer * alb * frame.params2.x;

  let inCav0 = 1.0 - b.w;
  // transmission through rims and crests
  if (sss > 0.0) {
    let pathF = max(mix(mix(c.g, cs3.g, 0.6), cw.g, steep * (1.0 - gVol)), 0.0);
    let tf = optTrans(max(pathF, 0.004), comp) * (1.0 - fvis) * sv.sharp * driftVis;
    let td = (1.0 - 0.7 * crisp) * optTrans(max(hz.b * 0.5, 0.03), 0.0) * (1.0 - driftVis) * sv.sharp;
    let back = 0.85 + 0.6 * pow(max(dot(v, -l), 0.0), 4.0);
    // light entering the far face of a rim: E * cos(lit face) / PI
    direct += mix(E, vec3f(dot(E, vec3f(0.2126, 0.7152, 0.0722))), 0.35 * inCav0) * (tf * 0.7 + td * 0.6) * (0.5 / PI) * (back * TP.tune.w) * sss * alb;
    // bleed past cast shadow edges
    direct += E * optTrans(0.015, comp) * max(sv.soft - sv.sharp, 0.0) * driftVis * 0.25 * max(dot(nM, l) + 0.15, 0.0) / PI * sss;
  }

  // ice glints and a weak grazing sheen
  let hv = normalize(l + v);
  let vis = outer * fvis * lvis;
  direct += min(specGGX(nSharp, v, l, mix(0.6, 0.5, comp), vec3f(0.018)), vec3f(0.3)) * E * vis * 0.4 * (1.0 - 0.7 * crisp) * (1.0 - inCav0);
  let gvis = smoothstep(0.6, 1.0, vis) * smoothstep(0.03, 0.1, dot(normalize(mix(nGeo, nM, 0.5)), l)) * (1.0 - dist01 * 0.7);
  if (TP.feat.y > 0.0 && gvis > 0.01) {
    let det2 = dpx.x * dpy.y - dpy.x * dpx.y; let id = select(0.0, 1.0 / det2, abs(det2) > 1e-14);
    let toPx = mat2x2f(dpy.y * id, -dpx.y * id, -dpy.x * id, dpx.x * id);
    let fp = max(max(fmax * 0.5, sqrt(fmax * fmin) * 1.2), 1e-4);
    let cl = 0.06 + smoothstep(0.45, 0.8, vnoise(p * 1.7) * 0.65 + vnoise(p * 6.1 + 3.0) * 0.35);
    let N = 1.1 * cl * (1.0 - 0.8 * comp) * TP.feat.y;
    let g = glints(p, fp, toPx, hv, 0.02 * (0.15 + 2.0 * D_GGX(max(dot(nGeo, hv), 0.0), 0.45)), N);
    let lw = vec3f(0.2126, 0.7152, 0.0722);
    direct += mix(E / dot(E, lw), vec3f(1.0), 0.4) * max(dot(E, lw) * 0.05, 0.0) * min(g * 14.0, 12.0) * gvis;
  }

  // ---- sky
  let V = clamp(ao * min(mix(1.0, min(hz.a, max(aux.a, 0.9)), 0.6), mix(0.45, 1.0, min(aux.a / 0.9, 1.0))), 0.03, 1.0);
  let asp = max(cs3.b, 0.0);
  let cav = snowCavity(V, asp, comp, TP.tune2.z) * optAlbedo(comp);
  let skyOpen = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let skyN = skyIrradiance(nD);
  // Inside a cavity the form of each facet still follows how much of the opening it faces.
  let inCav = sat(wide * 5.0 + dist01);
  let up = skyN / max(skyOpen, vec3f(1e-4));
  let form = mix(vec3f(1.0), vec3f(0.72 + 0.32 * sat(nD.y)), inCav * TP.tune2.z);
  let skyL = mix(skyN, skyOpen * form * clamp(1.0 + 0.85 * dot(nD - nGeo, normalize(vec3f(l.x, 0.9, l.z))), 0.65, 1.35), inCav);
  let crease = clamp(1.0 - (c.a * 0.5 + cs3.a * 0.5) * 9.0 * TP.tune2.w + rcav * 1.6, 0.7, 1.2);
  let oc = 1.0 - 0.25 * max(-(st.z * lk + stb.z * lb), 0.0) * keep;
  let micro = clamp(1.0 + crisp * (1.4 * dot(normalize(nrm(gb0 + gDet)) - nGeo, normalize(vec3f(l.x, 0.9, l.z))) + 0.04 * (vnoise(p * 0.45 + 3.0) - 0.5)), 0.8, 1.2);
  var amb = micro * skyL * cav * alb * mix(oc, crease, inCav) * frame.params2.y;
  if (V < 0.99) { let aspS = cw.b; amb += snowBounce(E, comp) * optCavitySun(V, max(aspS, sqrt(1.0 / V - 1.0)), comp, l.y) * alb * l.y / PI * (1.0 - outer * sat(cs3.r * 6.0)) * openSun(wp, v) * crease; }
  amb += skyRadianceLod(reflect(-v, nSharp), 5.0) * F_Schlick1(0.018, max(dot(nSharp, v), 0.0)) * 0.2 * V * (1.0 - 0.6 * crisp);

  var sunL = direct;
  if (frame.fm[0].w > 0.0) {
    // soft light from the key on drifts and broad swells; fine grain is left alone
    let kh = normalize(frame.fm[0].xz); let F = frame.fm[10];
    let face = -dot(gb0, kh) * F.x - dot(gLm, kh) * F.y + F.w;
    let swell = face / (1.0 + abs(face));
    amb *= fmFill(swell, 1.0, 0.2, frame.fm[11].w);
    sunL *= mix(vec3f(1.0), vec3f(1.25, 1.0, 0.7) * 0.95, F.z);
  }
  let col = sunL + amb;
  setAmbientFraction(amb * snowAoShare(inCav), col);
  if (TP.deform2.z > 0.5) { return gOut(select(vec3f(dist01, comp, loose) + 0.05, b.zyx * vec3f(1, 1, 1) , TP.deform2.z > 1.5), staticVelocity(wp), nD, 0.6, 1.0); }
  let ng = normalize(nD + v * max(0.05 - dot(nD, v), 0.0));
  return gOut(col, staticVelocity(wp), ng, 0.6, 1.0);
}
`;
