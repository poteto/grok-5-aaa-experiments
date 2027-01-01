export const LIGHT = /* wgsl */ `
fn bLocal(O: BO, p: vec3f) -> vec3f {
  let d = p - O.o.xyz; return vec3f(d.x * O.o.w - d.z * O.r.x, d.y, d.x * O.r.x + d.z * O.o.w);
}
fn bLocalD(O: BO, d: vec3f) -> vec3f { return vec3f(d.x * O.o.w - d.z * O.r.x, d.y, d.x * O.r.x + d.z * O.o.w); }
fn bSkyVis(O: BO, p: vec3f, n: vec3f) -> f32 {
  if (O.r.z < 0.5 || bOff(4u)) { return 1.0; }
  let q = (bLocal(O, p) + bLocalD(O, n) * O.r.y * 1.3 - O.vlo.xyz) / O.r.y;
  if (any(q < vec3f(0.0)) || any(q > O.vn.xyz)) { return 1.0; }
  let t = (clamp(q, vec3f(0.5), O.vn.xyz - 0.5) + O.voff.xyz) / bU.vol.xyz;
  return textureSampleLevel(bVol, bLin, t, 0.0).r;
}
fn bFine(O: BO, p: vec3f, n: vec3f) -> f32 {
  if (O.voff.w < 0.5 || bOff(2u)) { return 1.0; }
  let ts = O.st.w;
  let q = vec4f(p + n * ts * 1.5, 1.0);
  let c = vec3f(dot(O.s0, q), dot(O.s1, q), dot(O.s2, q));
  if (any(c.xy < vec2f(0.0)) || any(c.xy > vec2f(1.0)) || c.z > 1.0) { return 1.0; }
  let uv = O.st.xy + c.xy * O.st.z;
  let z = c.z - bU.sh.y * ts / O.x0.x;
  let tx = bU.sh.x * 0.9;
  return 0.25 * (textureSampleCompareLevel(bSh, bCmp, uv + vec2f(tx, tx * 0.4), z) + textureSampleCompareLevel(bSh, bCmp, uv + vec2f(-tx * 0.4, tx), z)
    + textureSampleCompareLevel(bSh, bCmp, uv + vec2f(-tx, -tx * 0.4), z) + textureSampleCompareLevel(bSh, bCmp, uv + vec2f(tx * 0.4, -tx), z));
}
fn bPick8(a: vec4f, b: vec4f, i: i32) -> f32 { let k = i & 7; let v = select(a, b, k >= 4); return v[k & 3]; }
fn bEnv(O: BO, p: vec3f, r: vec3f, rough: f32) -> vec3f {
  let sky = hEnv(p, normalize(vec3f(r.x, max(r.y, 0.03), r.z)), rough);
  let az = atan2(r.z, r.x) / (2.0 * BPI) * 8.0 + 8.0;
  let i = i32(floor(az)); let f = fract(az);
  let hz = mix(bPick8(O.hz0, O.hz1, i), bPick8(O.hz0, O.hz1, i + 1), f);
  let wt = mix(bPick8(O.wt0, O.wt1, i), bPick8(O.wt0, O.wt1, i + 1), f);
  let lod = 2.0 + rough * 6.0;
  let nz = bL(8, vec2f(az * 0.35, 0.3), lod);
  let top = hz * (0.6 + 0.8 * nz.r) + (nz.g - 0.5) * 0.08 * (1.0 - wt * 0.7);
  let soft = 0.01 + rough * 0.4;
  let L = hSunDir();
  let lit = clamp(0.35 - dot(normalize(vec3f(r.x, 0.0, r.z) + 1e-4), L) * 0.8, 0.0, 1.0);
  let amb = hAmb(p, vec3f(0, 1, 0));
  let fol = bL(8, vec2f(az * 1.3, r.y * 3.0), lod);
  let land = mix(vec3f(0.05, 0.065, 0.035), vec3f(0.16, 0.14, 0.10), bss(0.02, -0.1, r.y) * 0.8 + (fol.b - 0.5) * 0.3) * (0.6 + 0.8 * fol.g);
  var below = land * (amb + hSunE() * lit * 0.6);
  let water = sky * 0.5 + vec3f(0.01, 0.025, 0.04) * (amb + hSunE() * 0.5);
  below = mix(below, water, wt * bss(0.0, -0.03 - soft, r.y));
  return mix(below, sky, bss(top - soft, top + soft, r.y));
}

fn bShade(s: BS, O: BO, p: vec3f, G: vec3f, V: vec3f, aoV: f32) -> vec3f {
  let L = hSunDir(); let E = hSunE();
  let vis = mix(1.0, bSkyVis(O, p, G), gSkyK);
  let occ = mix(1.0, vis, bU.k0.z);
  var sun = 0.0;
  let nl = dot(s.n, L);
  if ((dot(G, L) > -0.05 || s.trans > 0.0) && s.sh > 0.0) { sun = min(hSunVis(p, G), bFine(O, p, G)) * s.sh; }
  let ao = s.ao * aoV;
  var amb = hAmb(p + G * 0.3, s.n) * bU.k0.y;
  let bounce = O.bounce.rgb * (E * max(L.y, 0.0) * 0.5 + amb) * (1.0 - vis) * 0.6;
  amb = amb * occ * ao + bounce * ao;
  let nv = max(dot(s.n, V), 1e-3);
  let f0 = mix(vec3f(0.04 * s.spec), s.alb, s.metal);
  let dif = s.alb * (1.0 - s.metal);
  var d = max(nl, 0.0);
  if (s.sheen > 0.0) { let lv = dot(L, V); d = d * (1.0 + s.sheen * 0.25 * (lv - 0.3)) ; d = max(d, 0.0); }
  var col = dif * (E * d * sun + amb);
  if (s.trans > 0.0) { col += dif * E * max(-nl, 0.0) * s.trans * sun; }
  if (s.spec > 0.0 || s.metal > 0.0) {
    let fe = bEnvBRDF(f0, s.rough, nv) * select(s.spec, 1.0, s.metal > 0.5);
    let R = reflect(-V, s.n);
    var env: vec3f;
    if (s.rough < 0.6) {
      env = bEnv(O, p, R, s.rough) * occ;
      if (s.rough > 0.4) {
        env = mix(env, amb / max(ao, 0.05), (s.rough - 0.4) * 5.0);
      }
    }
    else { env = amb / max(ao, 0.05); }
    let so = clamp(ao * ao * 1.1, 0.0, 1.0);
    col = col * (1.0 - fe * (1.0 - s.metal)) + fe * env * so + bGGX(s.n, V, L, max(s.rough, 0.08), f0) * E * sun * select(s.spec, 1.0, s.metal > 0.5);
  }
  return col + s.emit;
}

fn bBox(ro: vec3f, rd: vec3f, lo: vec3f, hi: vec3f) -> f32 {
  let inv = 1.0 / rd; let a = (lo - ro) * inv; let b = (hi - ro) * inv;
  let t0 = min(a, b); let t1 = max(a, b);
  let tn = max(max(t0.x, t0.y), t0.z); let tf = min(min(t1.x, t1.y), t1.z);
  return select(1e9, tn, tf > max(tn, 0.0));
}
var<private> gCol: vec3f;
fn bGlass(O: BO, p: vec3f, G: vec3f, V: vec3f) -> vec3f {
  let P = gP; let L = hSunDir(); let E = hSunE();
  let has = gKind == 7u;
  var U = P.u.xyz; var W = P.v.xyz; var N = P.n.xyz; var size = vec2f(P.o.w, P.u.w); var q = gUV;
  var grid = P.prof.xy; var depth = P.prof.z; var sill = P.prof.w; var sd = P.n.w;
  if (!has) {
    U = gT; W = gB; N = G; size = vec2f(1.0); grid = vec2f(1.0); depth = 2.0; sill = 1.0; sd = gSeed; q = fract(gUV);
  }
  let r = bH3(vec2f(sd * 997.0, 1.0), 0.5); let r2 = bH3(vec2f(sd * 991.0, 2.0), 0.25);
  let sunC = hSunVis(p + N * 0.15, N);
  var sunOut = sunC; var sun = sunC;
  for (var fi = 0; fi < 2; fi++) {
    let fv = bFine(O, p + N * select(0.0, 0.15, fi == 0), N);
    if (fi == 0) { sunOut = min(sunC, fv); } else { sun = min(sunOut, fv); }
  }
  var amb = vec3f(0.0); var skyA = vec3f(0.0);
  for (var ai = 0; ai < 2; ai++) {
    let av = hAmb(p + N * 0.3, select(vec3f(0, 1, 0), N, ai == 0));
    if (ai == 0) { amb = av; } else { skyA = av; }
  }
  let cell = floor(q / size * grid); let cf = fract(q / size * grid);
  let pr = bH3(cell + 3.0, sd);
  let wv = bL(14, q * 0.9 + pr.xy * 3.0, 1.0 + gPx * 40.0);
  let tilt = (pr.xy - 0.5) * 0.035 + bSl(wv) * 0.012;
  let n = normalize(N + U * tilt.x + W * tilt.y);
  let nv = max(dot(n, V), 0.02);
  let F1 = 0.04 + 0.96 * pow(1.0 - nv, 5.0); let F = 2.0 * F1 / (1.0 + F1);
  let R = reflect(-V, n);
  var refl = bEnv(O, p, R, 0.02);
  let rec = select(0.0, P.misc.y, has);
  let rl = vec3f(dot(R, U), dot(R, W), max(dot(R, N), 0.05));
  let ex = q + rl.xy / rl.z * rec;
  let outside = bPulse(ex.x, 0.0, size.x, 0.02) * bPulse(ex.y, 0.0, size.y, 0.02);
  refl = mix(P.col.rgb * amb * 0.6, refl, select(1.0, outside, has));
  refl *= mix(0.5, 1.0, bSkyVis(O, p + N * 0.3, N));

  if (!has) {
    let body = gCol * (amb * 0.8 + E * max(dot(L, N), 0.0) * sun * 0.7) * mix(0.12, 0.8, gPar);
    return body * (1.0 - F) + refl * F * bU.k1.x + bGGX(n, V, L, 0.06, vec3f(0.04)) * E * sun;
  }
  var room = i32(P.misc.x + 0.5);
  if (!has) { room = 3; }
  if (room == 0) { room = select(select(select(1, 2, r.x < 0.3), 5, r.x < 0.09), 3, r.x < 0.05); }
  let rd0 = vec3f(dot(-V, U), dot(-V, W), max(dot(V, N), 0.03));
  let rd = rd0 + select(vec3f(0.0), vec3f(1e-4), abs(rd0) < vec3f(1e-4));
  let ro = vec3f(q.x - size.x * 0.5, q.y + sill, 0.0);
  let hw = size.x * 0.5 + 0.6 + 1.6 * r.y; let cx = (r.z - 0.5) * 1.2;
  let lo2 = vec3f(min(cx - hw, -size.x * 0.5 - 0.2), 0.0, 0.0);
  let hi = vec3f(max(cx + hw, size.x * 0.5 + 0.2), max(2.4, sill + size.y + 0.3), depth);
  let ird = 1.0 / rd;
  let tt = max((lo2 - ro) * ird, (hi - ro) * ird);
  var tm = min(min(tt.x, tt.y), tt.z);
  var h = ro + rd * tm;
  let home = select(0.6, 1.0, room == 4);
  let dayIn = (skyA * 0.9 + E * max(dot(L, N), 0.0) * sunOut * 0.25) * select(1.0, P.misc.w, has) * bU.sh.w * home;
  var wallC = mix(vec3f(0.62, 0.58, 0.50), vec3f(0.45, 0.50, 0.50), step(0.6, r2.x));
  wallC = mix(wallC, vec3f(0.40, 0.28, 0.17), step(0.8, r2.y));
  var alb = wallC; var nI = vec3f(0, 0, -1);
  if (tm == tt.y) {
    if (rd.y < 0.0) {
      alb = vec3f(0.30, 0.20, 0.12) * (0.8 + 0.4 * bH2(vec2f(floor(h.x / 0.14), 1.0), sd)); nI = vec3f(0, 1, 0);
      if (abs(h.x - cx) < 0.9 && abs(h.z - depth * 0.5) < 0.7 && r2.z > 0.4) {
        alb = mix(vec3f(0.35, 0.12, 0.10), vec3f(0.15, 0.2, 0.3), r.y) * (0.8 + 0.3 * step(0.5, fract(h.z * 6.0)));
      }
    }
    else { alb = vec3f(0.7, 0.68, 0.64); nI = vec3f(0, -1, 0); }
  } else {
    let sAlong = select(h.z, h.x, tm == tt.z);
    nI = select(vec3f(-sign(rd.x), 0, 0), vec3f(0, 0, -1), tm == tt.z);
    alb *= 0.92 + 0.08 * step(0.5, fract(sAlong * 5.0));
    if (h.y < 0.1) { alb = vec3f(0.6); }
    let dpos = fract(sAlong / 3.1 + r.z) * 3.1;
    if (tm == tt.z && dpos < 0.85 && h.y < 2.0 && r2.x > 0.3) {
      alb = select(vec3f(0.08, 0.07, 0.06), vec3f(0.55, 0.53, 0.5), r.y > 0.5);
    }
    else if (abs(dpos - 2.0) < 0.3 && abs(h.y - 1.55) < 0.22) {
      alb = select(mix(vec3f(0.2, 0.25, 0.3), vec3f(0.4, 0.3, 0.2), step(1.55, h.y)), vec3f(0.1, 0.08, 0.06), abs(dpos - 2.0) > 0.26 || abs(h.y - 1.55) > 0.18);
    }
    if (tm == tt.z && r2.z > 0.55 && abs(h.x - cx - 0.5) < 0.45 && abs(h.y - 1.5) < 0.55) { alb = vec3f(-1.0); }
  }
  var gain = 1.0;
  if (room == 3) {
    alb = vec3f(0.16, 0.12, 0.09) * (0.7 + 0.6 * bH2(vec2f(floor((h.x + h.z) / 0.2), 2.0), sd)); gain = 0.35;
  }
  if (room == 4) {
    alb = vec3f(0.55, 0.53, 0.5); if (tm == tt.y && rd.y < 0.0) { alb = vec3f(0.3, 0.27, 0.23); }
    gain = 0.8;
  }
  let fz = depth * (0.45 + 0.2 * r.y);
  var tb = 1e9; var fc = vec3f(0.0);
  if (room == 4) {
    for (var k = 0; k < 4; k++) {
      let z = 1.0 + f32(k) * 0.9; let t = bBox(ro, rd, vec3f(lo2.x + 0.3, 0.0, z), vec3f(hi.x - 0.3, 0.85, z + 0.08));
      if (t < tb && abs(ro.x + rd.x * t - cx) > 0.5) { tb = t; fc = vec3f(0.5, 0.5, 0.48); }
    }
  } else if (room == 2) {
    let t = bBox(ro, rd, vec3f(cx - 0.6, 0.70, 0.5), vec3f(cx + 0.6, 0.75, 1.3));
    if (t < tb) { tb = t; fc = vec3f(0.5, 0.42, 0.32); }
    let t2 = bBox(ro, rd, vec3f(lo2.x, 0.0, depth - 0.6), vec3f(hi.x, 0.9, depth));
    if (t2 < tb) { tb = t2; fc = vec3f(0.55, 0.55, 0.5); }
    let t3 = bBox(ro, rd, vec3f(lo2.x, 1.5, depth - 0.35), vec3f(cx + 0.5, 2.2, depth));
    if (t3 < tb) { tb = t3; fc = vec3f(0.6, 0.6, 0.56); }
  } else {
    let t = bBox(ro, rd, vec3f(cx - 1.0, 0.0, depth - 0.9), vec3f(cx + 0.9, 0.45, depth - 0.05));
    if (t < tb) {
      tb = t; fc = mix(vec3f(0.25, 0.22, 0.2), vec3f(0.2, 0.25, 0.3), r2.y);
    }
    let t1 = bBox(ro, rd, vec3f(cx - 1.0, 0.0, depth - 0.25), vec3f(cx + 0.9, 0.85, depth - 0.05));
    if (t1 < tb) {
      tb = t1; fc = mix(vec3f(0.25, 0.22, 0.2), vec3f(0.2, 0.25, 0.3), r2.y);
    }
    let t2 = bBox(ro, rd, vec3f(lo2.x, 0.0, fz - 0.5), vec3f(lo2.x + 0.4, 1.8, fz + 0.5));
    if (t2 < tb && r.z > 0.3) {
      tb = t2;
      fc = vec3f(0.25, 0.16, 0.1) * (0.6 + 0.8 * bH2(floor(vec2f((ro.z + rd.z * t2) * 12.0, (ro.y + rd.y * t2) * 3.0)), sd));
    }
  }
  if (tb < tm) { tm = tb; h = ro + rd * tm; alb = fc; nI = vec3f(0, 0.5, -0.8); }
  let fall = 1.0 / (1.0 + 0.9 * h.z * h.z + 0.3 * h.x * h.x);
  var inside = alb * dayIn * (0.07 + 0.45 * fall) * gain * (0.8 + 0.3 * nI.y);
  if (alb.x < 0.0) { inside = skyA * 1.2 * gain; }
  let lI = vec3f(dot(L, U), dot(L, W), -dot(L, N));
  if (lI.z > 0.05 && sunOut > 0.0) {
    let e = h - lI * (h.z / lI.z);
    let sp = bPulse(e.x, -size.x * 0.5, size.x * 0.5, 0.05) * bPulse(e.y - sill, 0.0, size.y, 0.05);
    inside += max(alb, vec3f(0.0)) * E * sp * sunOut * 0.5 * max(dot(nI, -lI), 0.2);
  }
  let front = dayIn * 0.9 + E * max(dot(L, N), 0.0) * sun * 0.3;
  let px = max(gPx, 0.002);
  if (room != 3 && room != 4) {
    let zc = 0.12; let c = ro + rd * (zc / rd.z); let cq = vec2f(c.x, c.y - sill);
    let pxl = (r2.x - 0.5) * size.x * 0.6;
    if (r.y > 0.35 && room != 5) {
      let d = cq - vec2f(pxl, 0.0);
      let pot = bPulse(d.x, -0.07 - d.y * 0.15, 0.07 + d.y * 0.15, px) * bPulse(d.y, -0.1, 0.13, px);
      let lf = d - vec2f(0.0, 0.27); let ln = bL(8, lf * 3.0 + r.xy, 1.0);
      let leaf = bss(0.17, 0.12, length(lf * vec2f(1.0, 1.2)) + (ln.g - 0.5) * 0.2);
      let bloom = step(0.62, ln.b) * step(0.5, r2.z);
      inside = mix(inside, vec3f(0.35, 0.14, 0.08) * front, pot);
      inside = mix(inside, mix(vec3f(0.06, 0.12, 0.04), vec3f(0.6, 0.08, 0.1), bloom) * front * (0.6 + 0.8 * ln.r), leaf);
    } else if (r.z > 0.6) {
      let d = cq - vec2f(pxl * 0.5, 0.0);
      let stem = bPulse(d.x, -0.012, 0.012, px) * bPulse(d.y, 0.0, 0.3, px);
      let shade = bPulse(d.x, -0.13 + (d.y - 0.28) * 0.3, 0.13 - (d.y - 0.28) * 0.3, px) * bPulse(d.y, 0.28, 0.46, px);
      inside = mix(inside, vec3f(0.3, 0.25, 0.15) * front, stem);
      inside = mix(inside, vec3f(0.7, 0.65, 0.55) * front, shade);
    }
    let cc = ro + rd * (0.08 / rd.z); let u = (cc.x + size.x * 0.5) / size.x; let v = (cc.y - sill) / size.y;
    var cur = r2.y; if (has && P.misc.z >= 0.0) { cur = P.misc.z; }
    let ccol = mix(vec3f(0.75, 0.73, 0.68), mix(vec3f(0.55, 0.2, 0.15), vec3f(0.3, 0.4, 0.5), step(0.5, r.z)), step(0.7, r2.z) * 0.7);
    let fold = 0.75 + 0.25 * sin(cc.x * 70.0 + sin(cc.x * 23.0) * 2.0);
    var cm = 0.0; var ca = 0.92;
    if (cur >= 3.0) {
      cm = 1.0; ca = 0.82;
    }
    else if (cur > 1.5) {
      let k = clamp(cur - 1.5, 0.0, 0.5) * 2.0;
      let e = min(u, 1.0 - u); let sw = 0.10 + 0.22 * k + 0.10 * (v - 0.35) * (v - 0.35) * 3.0;
      let ew = 0.01 + px / size.x;
      cm = 1.0 - bss(sw - ew, sw + ew, e);
      cm = max(cm, bss(0.80 - 0.1 * k - ew, 0.80 - 0.1 * k + ew, v + 0.02 * sin(u * 18.0)));
      cm = max(cm, (1.0 - bss(0.2 + 0.25 * k - ew, 0.2 + 0.25 * k + ew, v)) * 0.85);
      ca = 0.95;
    }
    else if (room == 5) { cm = step(0.25 + 0.5 * r.y, v); }
    else if (cur < 0.45) {
      let w = 0.12 + 0.15 * r.x + 0.06 * sin(v * 3.0 + 1.0) * step(0.5, r.z); let e = min(u, 1.0 - u);
      cm = 1.0 - bss(w - 0.01, w + 0.01, e); cm = max(cm, step(0.86 + 0.02 * sin(u * 20.0), v) * step(cur, 0.25));
    }
    else if (cur < 0.58) { cm = step(v, 0.38) ; ca = 0.75; }
    else if (cur < 0.72) { cm = step(0.75 + 0.15 * r.x, v); ca = 0.8; }
    var ccl = ccol * fold;
    if (cur > 1.5) {
      ccl = vec3f(0.72, 0.70, 0.65) * mix(0.85, 0.7 + 0.3 * sin(cc.x * 45.0 + sin(cc.x * 13.0) * 2.0), bKeep(0.14, px));
    }
    if (cur >= 0.45 && cur < 0.7 && r.x > 0.5) {
      ccl *= 0.75 + 0.25 * (step(0.5, fract(cc.x * 25.0)) + step(0.5, fract(cc.y * 25.0))) * 0.5 * 2.0 * 0.5 + 0.1;
    }
    var cl = select(front * 0.5, (amb * 0.9 + E * max(dot(L, N), 0.0) * sunOut * 0.65) * 0.8, cur > 1.5);
    if (cur >= 3.0) {
      let warm = cur >= 6.0;
      let folds = 0.5 + 0.5 * sin(cc.x * 17.0 + sin(cc.x * 5.3 + sd * 9.0) * 2.5);
      let bay = floor(cc.x / 0.8); let br = bH3(vec2f(bay, 5.0), sd);
      let hem = mix(0.72, 1.08, bss(0.0, 0.9, v));
      let behind = mix(1.0, 0.62, (1.0 - bss(0.2, 0.45, v - 0.25 * br.y)) * step(0.45, br.z) * (1.0 - bss(0.15, 0.4, abs(fract(cc.x / 0.8) - 0.5))));
      ccl = select(vec3f(0.80, 0.75, 0.68), vec3f(0.86, 0.50, 0.36), warm) * mix(0.95, 0.8 + 0.3 * folds, bKeep(0.3, px)) * (0.88 + 0.24 * br.x) * hem * behind * 1.05;
      cl *= cur - select(3.0, 6.0, warm);
    }
    inside = mix(inside, ccl * cl, cm * ca);
  }
  var col = inside * (1.0 - F) * vec3f(0.92, 0.96, 0.94) + refl * F * bU.k1.x;
  col += bGGX(n, V, L, 0.06, vec3f(0.04)) * E * sun;
  let ce = min(min(cf.x, 1.0 - cf.x) * size.x / grid.x, min(cf.y, 1.0 - cf.y) * size.y / grid.y);
  var dust = ((1.0 - bss(0.04, 0.12, ce)) * 0.06 + 0.015) * select(0.35, 1.0, room == 4);
  if (VIL && gOld > 0.0) { dust += gOld * (0.02 + 0.05 * (1.0 - bss(0.0, 0.5, cf.y)) * (0.4 + pr.z)); }
  col += vec3f(0.5, 0.48, 0.45) * dust * (amb + E * max(dot(L, N), 0.0) * sun) * (0.5 + gAge);
  if (gMode == 1u && has) {
    let cs = size / grid; let fw = max(gPx, 1e-4);
    let bx = bBand(q.x / cs.x + 0.022 / cs.x, 0.044 / cs.x, fw / cs.x);
    let by = bBand(q.y / cs.y + 0.012 / cs.y, 0.024 / cs.y, fw / cs.y);
    let fr = 1.0 - bPulse(q.x, 0.04, size.x - 0.04, fw) * bPulse(q.y, 0.05, size.y - 0.04, fw);
    let bar = clamp(max(max(bx, by), fr), 0.0, 1.0);
    col = mix(col, P.col.rgb * (amb * 0.7 + E * max(dot(L, N), 0.0) * sun * 0.85), bar);
  }
  return col;
}

fn bCover(i: BV) -> f32 {
  let px = max(length(fwidth(i.uv)), 1e-5);
  if (i.id.x >= 32u) { return xCover(i.id.x); }
  let m = (i.uv + vec2f(i.uv.y, -i.uv.x)) / 0.06; return max(bBand(m.x, 0.12, px / 0.04), bBand(m.y, 0.12, px / 0.04));
}
fn bCutout(i: BV) {
  if (i.id.x >= 32u) { bSetup(i, true); }
  let k = bCover(i);
  let dith = fract(52.9829189 * fract(dot(floor(i.pos.xy), vec2f(0.06711056, 0.00583715))));
  if (k < dith * 0.9 + 0.05) { discard; }
}
var<private> gO: BO; var<private> gAO: f32;
var<private> gPid: u32; var<private> gOid: u32; var<private> gMat: u32; var<private> gKind0: u32;
var<private> gWx0: vec4f; var<private> gAOv: f32; var<private> gFrag: vec2f; var<private> gFront: bool;
var<private> gTaken: bool; var<private> gGain: vec3f; var<private> gGainK: f32; var<private> gWetK: f32;
var<private> gAtlK: f32;
var<private> gWrap: f32; var<private> gReact: f32; var<private> gGeo: vec3f; var<private> gShOff: f32;
var<private> gGlassSun: f32; var<private> gSkyK: f32;
var<private> gMean: vec4f; var<private> gMeanL: vec2f;
fn bSetup(i: BV, ff: bool) {
  gPid = i.id.y; gOid = i.id.z; gMat = i.id.x; gAOv = i.b.y; gFrag = i.pos.xy; gFront = ff;
  gTaken = false; gGain = vec3f(1.0); gGainK = 1.0; gWetK = 1.0; gAtlK = 1.0; gWrap = 0.0; gReact = 0.0; gShOff = 0.0;
  gGlassSun = 0.3; gSkyK = 1.0; gMean = vec4f(0.0); gMeanL = vec2f(1.0);
  gW = i.w; gWx = dpdx(i.w); gWy = dpdy(i.w); gUV = i.uv; gDx = dpdx(i.uv); gDy = dpdy(i.uv);
  let V = normalize(hCam() - i.w); gV = V;
  var G = normalize(i.n); if (!ff) { G = -G; } gN = G; gGeo = G;
  gPx = max(sqrt(length(gWx) * length(gWy)), 1e-5);
  let p2 = cross(gWy, G); let p1 = cross(G, gWx);
  var T = p2 * gDx.x + p1 * gDy.x; var B = p2 * gDx.y + p1 * gDy.y;
  let tl = max(dot(T, T), dot(B, B));
  if (tl > 1e-30) { let k = inverseSqrt(tl); gT = T * k; gB = B * k; } else {
    gT = normalize(cross(G, vec3f(0.3, 0.9, 0.1))); gB = cross(G, gT);
  }
  let mat = i.id.x; gMode = i.id.w;
  gSeed = i.a.x; gWear = i.a.y; gPar = i.a.z; gRoughIn = i.a.w;
  gAge = clamp(i.b.x * bU.k0.w, 0.0, 1.0); gAux = i.b.z; gExt = i.b.w * 0.51;
  gP = bP[i.id.y]; gKind = u32(gP.v.w + 0.5); gCol = i.c;
  gO = bO[i.id.z]; gFine = select(gO.voff.w, 0.0, bOff(2u)); gVil = gO.x1.w > 0.5;
  gOld = select(0.0, clamp(gO.r.w * bU.k0.w, 0.0, 1.3), gVil && !bOff(64u)); gOrg = gO.o.xyz;
  gRot = vec2f(gO.o.w, gO.r.x);
  gWx4 = vec4f(0.0, 0.7, 0.0, 1.0); gQ = i.uv; gQx = gDx; gQy = gDy;
  if (gKind != 0u) {
    let d = i.w - gP.o.xyz;
    gQ = vec2f(dot(d, gP.u.xyz), dot(d, gP.v.xyz));
    gQx = vec2f(dot(gWx, gP.u.xyz), dot(gWx, gP.v.xyz)); gQy = vec2f(dot(gWy, gP.u.xyz), dot(gWy, gP.v.xyz));
    if (gP.rect.z > 0.0 && !bOff(1u)) {
      gWx4 = textureSampleLevel(bAtl, bLin, gP.rect.xy + clamp(gQ / vec2f(gP.o.w, gP.u.w), vec2f(0.0), vec2f(1.0)) * gP.rect.zw, 0.0);
    }
  }
  gKind0 = gKind; gWx0 = gWx4;
}
fn xOld(c: vec3f, mat: u32) -> BS {
  var s: BS;
  let mar = bIsMarine();
  var k = 9u;
  switch mat {
    case 1u: { k = select(1u, 9u, mar); }
    case 2u: { k = select(1u, 7u, mar && gAux > 0.19); }
    case 3u: { k = select(2u, select(8u, 7u, gAux > 0.19), mar); }
    case 22u: { k = select(2u, 8u, mar); }
    case 4u, 6u: { k = select(3u, 9u, mar); }
    case 5u: { k = select(6u, 3u, !mar && gKind >= 3u && gKind <= 6u); }
    case 7u: { k = 0u; }
    case 8u: { k = 4u; }
    case 10u: { k = select(4u, 9u, mar); }
    case 9u: { k = select(5u, 9u, mar); }
    case 16u: { k = 5u; }
    case 12u: { k = 6u; }
    case 17u: { k = select(6u, 7u, mar && gAux > 0.19); }
    case 24u: { k = select(6u, 9u, mar); }
    default: {}
  }
  switch k {
    case 0u: { s = bStone(c); }
    case 1u: { s = bSiding(c, mat == 2u); }
    case 2u: { s = bBareWood(c, mat == 22u); }
    case 3u: { s = bRoof(c, mat); }
    case 4u: { s = bConcrete(c, mat == 10u); }
    case 5u: { s = bMasonry(c, mat == 9u); }
    case 6u: { s = bMetal(c, mat); }
    case 7u: { s = bHull(c, mat); }
    case 8u: { s = bMarineWood(c, mat == 22u); }
    default: { s = bOther(c, mat); }
  }
  if (mar && gAux < 0.19 && mat != 15u && mat != 13u && mat != 14u) { s = bMarineWet(s, 1.0); }
  return s;
}
fn bEval(i: BV) -> BS {
  let mat = i.id.x;
  var s: BS;
  let c = i.c;
  let onPanel = gKind == 1u || gKind == 2u || gKind == 9u;
  let clad = onPanel && gMode != 2u && gMode != 3u && (mat == 1u || mat == 3u || mat == 22u || mat == 2u);
  if (!clad && onPanel) { gKind = 0u; gWx4 = vec4f(gWx4.x * 0.5, gWx4.y, gWx4.z * 0.6, mix(1.0, gWx4.w, 0.6)); }
  let marine = bIsMarine();
  if (mat == 1u) { gGain = bU.k1.y * bU.k2.yzw * gO.x0.yzw; }
  if (mat == 4u || mat == 6u || (mat == 5u && gKind >= 3u && gKind <= 6u)) { gGain = bU.k1.z * bU.k3.yzw * gO.x1.xyz; }
  s = xTake(c, mat);
  if (!gTaken) { s = xOld(c, mat); }
  if (i.w.y < 0.8 && mat != 15u && mat != 13u && !marine && gWetK > 0.0) {
    let nz = bL(8, i.w.xz * 0.21 + i.w.y * 0.3, 2.0);
    let wl = i.w.y + (nz.r - 0.5) * 0.3 + (nz.g - 0.5) * 0.1;
    let wet = (1.0 - bss(0.05, 0.4, wl)) * gWetK;
    let weed = (1.0 - bss(-0.05, 0.12, wl)) * gWetK;
    s.alb = bWet(s.alb, wet * (1.0 - s.metal));
    s.alb = mix(s.alb, vec3f(0.035, 0.04, 0.02), weed * 0.8);
    s.rough = mix(s.rough, 0.35, wet * 0.8);
  }
  s.alb *= mix(vec3f(1.0), gGain, gGainK);
  s = xPost(s, c, mat);
  var alb = bSat(s.alb, bU.k1.w);
  s.alb = clamp(alb * bU.k0.x, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(s.rough * bU.k2.x, 0.05, 1.0);
  gAO = gAOv * mix(1.0, gWx4.w, gAtlK);
  if (bOff(8u)) { s.n = gN; }
  if (bOff(16u)) { s.sh = 1.0; s.ao = 1.0; }
  if (bOff(32u)) { s.sheen = 0.0; }
  return s;
}
fn bSurface(i: BV, ff: bool) -> vec4f {
  bSetup(i, ff);
  if (bU.k3.x > 0.5 && bU.k3.x < 3.5) {
    let m = i32(bU.k3.x);
    if (m == 1) { return vec4f(gN * 0.5 + 0.5, 1.0); }
    if (m == 2) { return vec4f(vec3f(bSkyVis(gO, i.w, gN) * i.b.y * gWx4.w), 1.0); }
    return vec4f(gWx4.xyz, 1.0);
  }
  if (i.id.x == 11u) { return vec4f(xGlass(), 1.0); }
  var s = bEval(i);
  if (bU.k3.x > 3.5) { if (bU.k3.x < 4.5) { return vec4f(s.alb, 1.0); } s = bS(vec3f(0.5), 0.8); }
  return vec4f(bShade(s, gO, i.w, gN, gV, gAO), 1.0);
}
`;

export const CLOTH = /* wgsl */ `
struct CIn {
  @location(0) p: vec3f, @location(1) n: vec3f, @location(2) pp: vec3f, @location(3) uv: vec2f, @location(4) id: u32
};
struct COut {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) pp: vec3f, @location(3) uv: vec2f, @location(4) @interpolate(flat) id: u32
};
@group(1) @binding(10) var<storage, read> bC: array<vec4f>;
@vertex fn vs(i: CIn) -> COut {
  var o: COut; o.pos = hClip(i.p); o.w = i.p; o.n = i.n; o.pp = i.pp; o.uv = i.uv; o.id = i.id; return o;
}
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return hShadowClip(p); }
var<private> gCT: f32;
fn bClothCol(i: COut) -> vec3f {
  let A = bC[i.id * 3u]; let B = bC[i.id * 3u + 1u]; let C = bC[i.id * 3u + 2u];
  let uv = i.uv; let fw = max(fwidth(uv), vec2f(1e-4));
  let pat = i32(A.w + 0.5);
  var c = A.rgb;
  if (pat == 0) {
    let k = max(bPulse(uv.x, 5.0 / 16.0, 7.0 / 16.0, fw.x), bPulse(uv.y, 0.4, 0.6, fw.y)); c = mix(A.rgb, B.rgb, k);
  } else if (pat == 1) { c = mix(A.rgb, B.rgb, bPulse(uv.y, 0.5, 1.5, fw.y)); }
  else if (pat == 3) { c = mix(A.rgb, B.rgb, bBand(uv.x * 6.0, 0.5, fw.x * 6.0)); }
  let q = uv * C.xy;
  let f = textureSampleLevel(bTex, bRep, q * 1.5, 15, clamp(log2(max(fw.x * C.x * 1500.0, 1.0)), 0.0, 10.0));
  let m = textureSampleLevel(bTex, bRep, q * 0.7 + C.z, 8, 2.0);
  c *= (0.92 + 0.16 * f.r) * (0.93 + 0.14 * m.r);
  if (pat <= 1) { c = mix(c, vec3f(0.7), bPulse(uv.x, -1.0, 0.025 / max(C.x, 0.5) * 1.6, fw.x)); }
  gCT = C.w;
  c = xCloth(c, i, A, B, C);
  return c * bU.k0.x;
}
fn bCloth(i: COut) -> vec3f {
  let c = bClothCol(i); let tr = gCT;
  let V = normalize(hCam() - i.w); var n = normalize(i.n); if (dot(n, V) < 0.0) { n = -n; }
  let L = hSunDir(); let E = hSunE();
  let sun = hSunVis(i.w, L);
  let nl = dot(n, L);
  let amb = hAmb(i.w, n) * bU.k0.y; let ambB = hAmb(i.w, -n) * bU.k0.y;
  let tc = c * mix(vec3f(1.0), c / max(max(c.r, max(c.g, c.b)), 0.05), 0.5);
  var col = c * (E * (max(nl, 0.0) * 0.85 + 0.15 * max(nl + 0.3, 0.0) / 1.3) * sun + amb);
  col += tc * tr * (E * max(-nl, 0.0) * sun * (1.0 + 1.5 * pow(max(dot(-V, L), 0.0), 4.0)) + ambB * 0.6);
  let nv = max(dot(n, V), 0.0);
  col += (amb + E * max(nl, 0.0) * sun) * pow(1.0 - nv, 4.0) * 0.08;
  return col;
}
`;
