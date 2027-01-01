export const GLASS = /* wgsl */ `
fn detailTakesGlass() -> bool { return gKind == 7u && i32(gP.misc.x + 0.5) != 4; }

fn detailCloth(t: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  let o = vec2f(f32(t & 1), f32(t >> 1u)) * 0.5;
  let f = clamp(fract(uv), vec2f(0.004), vec2f(0.996));
  return textureSampleGrad(detailB, xClamp, o + f * 0.5, 10, clamp(dx * 0.5, vec2f(-0.05), vec2f(0.05)), clamp(dy * 0.5, vec2f(-0.05), vec2f(0.05))).rgb;
}
fn detailItem(i: f32, d: vec2f, sz: f32, lod: f32) -> vec4f {
  let f = vec2f(d.x / sz + 0.5, 1.0 - d.y / sz);
  if (i < 0.0 || f.x < 0.0 || f.x > 1.0 || f.y < 0.0 || f.y > 1.0) { return vec4f(0.0); }
  let cell = vec2f(i - 4.0 * floor(i / 4.0), floor(i / 4.0));
  return textureSampleLevel(detailA, xClamp, (cell + clamp(f, vec2f(0.01), vec2f(0.99))) * 0.25, 6, lod);
}
fn detailBars(q: vec2f, size: vec2f, grid: vec2f, mul: f32, fr: f32, fw: f32) -> f32 {
  let cs = size / grid;
  let bx = bBand(q.x / cs.x + mul / cs.x, 2.0 * mul / cs.x, fw / cs.x);
  let by = bBand(q.y / cs.y + 0.013 / cs.y, 0.026 / cs.y, fw / cs.y);
  let f = 1.0 - bPulse(q.x, fr, size.x - fr, fw) * bPulse(q.y, fr * 1.2, size.y - fr, fw);
  return clamp(max(max(bx, by), f), 0.0, 1.0);
}

fn detailGlazing() -> vec3f {
  let P = gP; let L = hSunDir(); let E = hSunE(); let V = gV; let p = gW;
  let U = P.u.xyz; let W = P.v.xyz; let N = P.n.xyz; let size = vec2f(P.o.w, P.u.w); let q = gUV;
  let grid = max(P.prof.xy, vec2f(1.0)); let depth = P.prof.z; let sill = P.prof.w; let sd = P.n.w;
  let A0 = detailP(0u); let A1 = detailP(1u);
  let mode = i32(A0.w + 0.5);
  let r = bH3(vec2f(sd * 997.0, 1.0), 0.5); let r2 = bH3(vec2f(sd * 991.0, 2.0), 0.25);
  let K = detailK();
  let main = xMain();
  let px = max(gPx, 0.0015);

  let sunC = hSunVis(p + N * 0.15, N);
  var sunOut = sunC; var sun = sunC;
  for (var i = 0; i < 2; i++) {
    let v = bFine(gO, p + N * select(0.0, 0.15, i == 0), N);
    if (i == 0) { sunOut = min(sunC, v); } else { sun = min(sunOut, v); }
  }
  var amb = vec3f(0.0); var skyA = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let v = hAmb(p + N * 0.3, select(vec3f(0, 1, 0), N, i == 0));
    if (i == 0) { amb = v; } else { skyA = v; }
  }
  let nl = max(dot(L, N), 0.0);

  let cs = size / grid;
  let cell = floor(q / cs); let cf = fract(q / cs);
  let pr = bH3(cell + 3.0, sd);
  let hx = q.x / size.x;
  let open = (mode == 1 && hx < 0.5) || (mode == 2 && hx >= 0.5);
  let mul = select(0.022, A0.z, A0.z > 0.0); let fr = select(0.045, A1.w, A1.w > 0.0);

  let gk = 1.1;
  let gq = select(q, q.yx, pr.z > 0.6);
  let G = textureSampleGrad(detailB, xRep, vec2f(gq.x, -gq.y) * gk + pr.xy * 3.0, 9, gDx * gk, gDy * gk);
  var wv = (G.rg - 0.5) * 5.0; wv.y = -wv.y;
  if (pr.z > 0.6) { wv = wv.yx; }
  let bow = (cf - 0.5) * (pr.z - 0.5) * 0.03;
  let tilt = ((pr.xy - 0.5) * 0.04 + wv * 0.014 * (0.6 + 0.8 * A1.y) + bow * 1.5) * K.z;
  let n = normalize(N + U * tilt.x + W * tilt.y);
  let nv = max(dot(n, V), 0.02);
  let F1 = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  var F = 2.0 * F1 / (1.0 + F1);
  if (open) { F = 0.0; }
  let R = reflect(-V, n);

  let sky = hEnv(p, normalize(vec3f(R.x, max(R.y, 0.03), R.z)), 0.02);
  let az = atan2(R.z, R.x) / (2.0 * BPI) * 8.0 + 8.0;
  let ai = i32(floor(az)); let af = fract(az);
  let hz = mix(bPick8(gO.hz0, gO.hz1, ai), bPick8(gO.hz0, gO.hz1, ai + 1), af);
  let wt = mix(bPick8(gO.wt0, gO.wt1, ai), bPick8(gO.wt0, gO.wt1, ai + 1), af);
  let stretch = clamp((hz + 0.015) / 0.2, 0.2, 1.8);
  let ry = select(R.y, R.y / stretch, R.y > 0.0);
  let pl = clamp(log2(max(px * 60.0, 1.0)) + 0.5, 0.0, 5.0);
  let pano = textureSampleLevel(detailE, xRep, vec2f(az / 8.0 + fract(gOrg.x * 0.013 + gOrg.z * 0.007), clamp(0.6 - ry, 0.01, 0.99)), 0, pl);
  let lit = clamp(0.35 - dot(normalize(vec3f(R.x, 0.0, R.z) + 1e-4), L) * 0.8, 0.0, 1.0);
  var land = pano.rgb * (skyA + E * lit * 0.6);
  land = mix(land, vec3f(0.13, 0.12, 0.09) * (skyA + E * lit * 0.6), bss(-0.3, -0.45, R.y));
  let water = sky * 0.5 + vec3f(0.01, 0.025, 0.04) * (skyA + E * 0.5);
  land = mix(land, water, wt * bss(0.0, -0.04, R.y));
  let cover = max(pano.a * (1.0 - wt * 0.7 * bss(0.0, 0.03, R.y)), bss(hz * 0.7 + 0.01, hz * 0.7 - 0.01, R.y));
  var refl = mix(sky, land, cover);
  let rec = P.misc.y;
  let rl = vec3f(dot(R, U), dot(R, W), max(dot(R, N), 0.05));
  let ex = q + rl.xy / rl.z * rec;
  let outside = bPulse(ex.x, 0.0, size.x, 0.02) * bPulse(ex.y, 0.0, size.y, 0.02);
  refl = mix(P.col.rgb * amb * 0.6, refl, outside);
  refl *= mix(0.5, 1.0, bSkyVis(gO, p + N * 0.3, N));

  var room = i32(P.misc.x + 0.5);
  if (room == 0) { room = select(select(select(1, 2, r.x < 0.3), 5, r.x < 0.09), 3, r.x < 0.05); }
  var layer = i32(A0.x + 0.5);
  let pick = fract(sd * 7.31 + r2.x * 3.7);
  if (room == 3) { layer = 9 + i32(pick * 2.99); }
  else if (P.misc.x < 0.5 && room == 2) { layer = 6 + i32(pick * 2.99); }
  else if (layer > 8) { layer = i32(pick * 5.99); }

  let rd0 = vec3f(dot(-V, U) + tilt.x * 0.3, dot(-V, W) + tilt.y * 0.3, max(dot(V, N), 0.03));
  let rd = rd0 + select(vec3f(0.0), vec3f(1e-4), abs(rd0) < vec3f(1e-4));
  let ro = vec3f(q.x - size.x * 0.5, q.y + sill, 0.0);
  let dayIn = (skyA * 0.9 + E * nl * sunOut * 0.25) * P.misc.w * bU.sh.w * 0.6;

  let sx = max(0.72, (size.x * 0.5 + 0.5) / 2.0) * (0.9 + 0.2 * r.y);
  let sy = max(1.0, (sill + size.y + 0.25) / 2.6);
  let sz = clamp(depth / 3.6, 0.6, 1.4);
  let shift = clamp((r.z - 0.5) * 0.9, -(2.0 * sx - size.x * 0.5 - 0.1), 2.0 * sx - size.x * 0.5 - 0.1);
  let mir = select(1.0, -1.0, r2.z > 0.5);
  let sc = vec3f(sx, sy, sz);
  let bo = (ro - vec3f(shift, 0.0, 0.0)) / sc;
  var bd = rd / sc; bd.x *= 0.8;
  let tt = vec3f((sign(bd.x) * 2.0 - bo.x) / bd.x, (select(0.0, 2.6, bd.y > 0.0) - bo.y) / bd.y, (3.6 - bo.z) / bd.z);
  let tm = max(min(min(tt.x, tt.y), tt.z), 0.0);
  let hb = bo + bd * tm;
  let pj = 3.4 / (hb.z + 3.4);
  let im = vec2f(hb.x * mir * pj, 1.4 + (hb.y - 1.4) * pj);
  let ruv = clamp(vec2f(im.x * 0.25 + 0.5, 1.0 - im.y / 2.6), vec2f(0.004), vec2f(0.996));
  let rlod = clamp(log2(max(px * 110.0 * pj * 1.6, 1.0)), 0.0, 6.0);
  let rc = textureSampleLevel(detailC, xClamp, ruv, layer, rlod).rgb * 1.6;
  let gain = select(0.62, 0.2, room == 3) * K.y;
  var inside = rc * dayIn * gain;
  inside += mix(rc, vec3f(dot(rc, vec3f(0.33))), 0.4) * skyA * bss(0.6, 1.0, rc.b) * select(0.7, 0.3, room == 3) * P.misc.w * K.y;
  let lI = vec3f(dot(L, U), dot(L, W), -dot(L, N));
  if (lI.z > 0.05 && sunOut > 0.0) {
    let h = ro + rd * tm;
    let e = h - lI * (h.z / lI.z);
    let sp = bPulse(e.x, -size.x * 0.5, size.x * 0.5, 0.06) * bPulse(e.y - sill, 0.0, size.y, 0.06);
    if (sp > 0.0) {
      let bars = 1.0 - detailBars(vec2f(e.x + size.x * 0.5, e.y - sill), size, grid, mul, fr, 0.04);
      inside += min(rc * 4.0, vec3f(0.8)) * E * sp * bars * sunOut * 0.35 * select(1.0, 0.4, room == 3);
    }
  }

  let front = dayIn * 0.9 + E * nl * sun * 0.3;
  if (mode == 3) {
    inside = mix(vec3f(0.05, 0.04, 0.035), P.col.rgb * 0.15, 0.3) * (amb + E * nl * sun * 0.3);
  } else if (room != 4) {
    let zc = 0.14; let c = ro + rd * (zc / rd.z); let cq = vec2f(c.x, c.y - sill - 0.03);
    let ilod = clamp(log2(max(px * 420.0, 1.0)), 0.0, 5.0);
    let isz = clamp(min(size.y * 0.75, 0.6), 0.3, 0.6) ;
    var cur = r2.y; if (P.misc.z >= 0.0) { cur = P.misc.z; }
    let showItems = room != 5 && cur < 3.0 && mode != 4 && mode != 5;
    if (showItems && main) {
      let pxl = (r2.x - 0.5) * size.x * 0.6;
      for (var i = 0; i < 2; i++) {
        let it = select(A0.y, A1.z, i == 1);
        let ox = select(pxl, select(pxl - size.x * 0.42, pxl + size.x * 0.42, pxl < 0.0), i == 1);
        let itc = detailItem(it, vec2f((cq.x - ox) * mir, cq.y), isz * select(1.0, 0.85, i == 1), ilod);
        inside = mix(inside, itc.rgb * front * 1.4, itc.a);
      }
    }
    if (room != 3) {
      let cc = ro + rd * (0.08 / rd.z); let u = (cc.x + size.x * 0.5) / size.x; let v = (cc.y - sill) / size.y;
      let ccol = mix(vec3f(0.75, 0.73, 0.68), mix(vec3f(0.55, 0.2, 0.15), vec3f(0.3, 0.4, 0.5), step(0.5, r.z)), step(0.7, r2.z) * 0.7);
      let ew = 0.008 + px / size.x; let ev = 0.008 + px / size.y;
      var cm = 0.0; var ca = 0.92;
      var cloth = i32(A1.x + 0.5);
      var cuv = vec2f(cc.x / 0.9, -cc.y / 1.4) + r.xy;
      var ck = vec2f(1.0 / 0.9, 1.0 / 1.4);
      var hem = 0.0;
      if (cur >= 3.0) { cm = 1.0; ca = 0.82; cloth = 3; ck = vec2f(0.6, 0.6); cuv = vec2f(cc.x, -cc.y) * ck + r.xy; }
      else if (cur > 1.5) {
        let k = clamp(cur - 1.5, 0.0, 0.5) * 2.0;
        let e = min(u, 1.0 - u); let sw = 0.10 + 0.22 * k + 0.10 * (v - 0.35) * (v - 0.35) * 3.0;
        let w2 = 0.01 + px / size.x;
        cm = 1.0 - bss(sw - w2, sw + w2, e);
        cuv.x = e / max(sw, 0.05) * 0.35 + step(0.5, u) * 0.5;
        let swag = abs(sin(u * 9.42 + r.x * 0.6));
        let val = bss(0.80 - 0.1 * k - w2, 0.80 - 0.1 * k + w2, v + 0.012 * swag - 0.006 + 0.008 * sin(u * 41.0 + sin(u * 13.0) * 2.0));
        let lowc = (1.0 - bss(0.2 + 0.25 * k - w2, 0.2 + 0.25 * k + w2, v)) * 0.85;
        if (max(val, lowc) > cm) { cuv.x = cc.x / 0.7 + 0.3; }
        hem = (1.0 - bss(0.0, 0.03, abs(e - sw))) * step(0.5, cm);
        cm = max(cm, max(val, lowc));
        ca = 0.95; cloth = 0;
      }
      else if (room == 5) {
        let b = 0.25 + 0.5 * r.y; cm = bss(b - ev, b + ev, v); hem = 1.0 - bss(0.0, 0.025, abs(v - b - 0.012)); cloth = 3;
      }
      else if (cur < 0.45) {
        let w = 0.12 + 0.15 * r.x + 0.06 * sin(v * 3.0 + 1.0) * step(0.5, r.z); let e = min(u, 1.0 - u);
        cm = 1.0 - bss(w - ew, w + ew, e);
        cuv.x = e / w * 0.3 + step(0.5, u) * 0.5;
        let val = bss(0.86 - ev, 0.86 + ev, v + 0.01 * abs(sin(u * 9.42)) - 0.005 + 0.008 * sin(u * 43.0 + sin(u * 11.0) * 2.0)) * step(cur, 0.25);
        if (val > cm) { cuv.x = cc.x / 0.7; }
        cm = max(cm, val); cloth = 0;
      }
      else if (cur < 0.58) {
        cm = 1.0 - bss(0.38 - ev, 0.38 + ev, v); ca = 0.75; hem = 1.0 - bss(0.0, 0.03, abs(v - 0.365));
        cloth = select(1, 2, r.x > 0.5); ck = vec2f(1.6); cuv = vec2f(cc.x, -cc.y) * ck + r.xy;
      }
      else if (cur < 0.72) {
        let b = 0.75 + 0.15 * r.x; cm = bss(b - ev, b + ev, v); ca = 0.8; hem = 1.0 - bss(0.0, 0.03, abs(v - b - 0.015));
        cloth = select(0, 2, r.x > 0.5 && cur < 0.7); ck = vec2f(1.4); cuv = vec2f(cc.x, -cc.y) * ck + r.xy;
      }
      if (cm > 0.001) {
        let C = detailCloth(cloth, cuv, gDx * ck, gDy * ck);
        let broad = sin(cuv.x * 6.2832 * 5.0 + sin(cuv.x * 6.2832 * 2.0 + cuv.y * 3.0) * 1.8 + r.y * 9.0);
        let fold = 1.0 + (C.r / 0.72 - 1.0) * 0.9 + broad * 0.08;
        var ccl = ccol * (0.75 * mix(1.0 + broad * 0.12, fold, bKeep(0.08, px)));
        if (cloth == 1) { ca = clamp(ca * (0.55 + 0.9 * C.g), 0.0, 1.0); }
        if (cloth == 2) {
          ccl *= 1.1 * mix(1.0, 0.75 + 0.5 * (1.0 - C.b), 0.8) * 0.95 + 0.0;
          ccl = mix(ccl, ccl * vec3f(1.0, 0.8, 0.75), C.b * 0.5 * step(r2.z, 0.7));
        }
        if (cur > 1.5) {
          ccl = vec3f(0.72, 0.70, 0.65) * 0.85 * (1.0 + (C.r / 0.72 - 1.0) * 0.7 * bKeep(0.1, px) + 0.17 * sin(cc.x * 45.0 + sin(cc.x * 13.0) * 2.0) * bKeep(0.14, px) * mix(0.5, 1.0, bss(0.005, 0.02, px)));
        }
        var cs = sunOut;
        if (nl > 0.05 && sunOut > 0.0 && main) {
          let e2 = vec2f(cc.x + size.x * 0.5, cc.y - sill) + vec2f(dot(L, U), dot(L, W)) / max(nl, 0.15) * 0.08;
          let e3 = e2 + vec2f(dot(L, U), dot(L, W)) / max(nl, 0.15) * rec;
          let fw2 = max(px, 0.008);
          cs *= (1.0 - 0.85 * detailBars(e2, size, grid, mul, fr, fw2)) * bPulse(e3.x, 0.0, size.x, fw2) * bPulse(e3.y, -1.0, size.y, fw2);
          cs = mix(sunOut, cs, 0.8);
          cs = mix(cs, sunOut, 0.25);
        }
        var cl = select(dayIn * 0.45 + E * nl * min(sun, cs) * 0.17, (amb * 0.9 + E * nl * cs * 0.72) * 0.8, cur > 1.5);
        if (cur >= 3.0) {
          let warm = cur >= 6.0;
          let bay = floor(cc.x / 0.8); let br = bH3(vec2f(bay, 5.0), sd);
          let hm = mix(0.72, 1.08, bss(0.0, 0.9, v));
          let behind = mix(1.0, 0.62, (1.0 - bss(0.2, 0.45, v - 0.25 * br.y)) * step(0.45, br.z) * (1.0 - bss(0.15, 0.4, abs(fract(cc.x / 0.8) - 0.5))));
          ccl = select(vec3f(0.80, 0.75, 0.68), vec3f(0.86, 0.50, 0.36), warm) * (0.95 * (1.0 + (C.r / 0.72 - 1.0) * 0.6 * bKeep(0.2, px)) + 0.15 * sin(cc.x * 17.0 + sin(cc.x * 5.3 + sd * 9.0) * 2.5) * bKeep(0.3, px)) * (0.88 + 0.24 * br.x) * hm * behind * 1.05 * (0.94 + 0.12 * C.g);
          cl *= cur - select(3.0, 6.0, warm);
        }
        ccl *= 1.0 - 0.25 * hem;
        let topS = mix(0.7, 1.0, bss(0.0, 0.12 + rec, size.y - q.y));
        inside = mix(inside, ccl * cl * mix(1.0, topS, 0.8), cm * ca);
      }
    }
  }

  var col = inside * (1.0 - F) * select(vec3f(0.92, 0.96, 0.94), vec3f(1.0), open) + refl * F * bU.k1.x;
  if (!open) {
    col += bGGX(n, V, L, 0.06, vec3f(0.04)) * E * sun;
    let ex2 = min(cf.x, 1.0 - cf.x) * cs.x; let ey2 = min(cf.y, 1.0 - cf.y) * cs.y;
    let ce = min(ex2, ey2);
    let corner = 1.0 - bss(0.03, 0.16, ce);
    let foot = 1.0 - bss(0.0, 0.45, cf.y);
    let dirt = G.b / 0.27;
    var dust = (corner * 0.022 + 0.006) * (0.4 + 0.6 * dirt) * (0.6 + 0.8 * A1.y);
    dust += (gOld * 0.8 + A1.y * 0.4) * (0.012 + 0.05 * foot * (0.4 + pr.z)) * dirt;
    col += vec3f(0.5, 0.48, 0.45) * dust * (amb + E * nl * sun) * (0.5 + gAge);
  }
  let edgeD = min(min(q.x, size.x - q.x), min(q.y, size.y - q.y));
  col *= mix(0.78, 1.0, bss(0.0, 0.1 + rec, size.y - q.y - select(0.0, fr, gMode == 1u)));
  if (gMode == 1u) {
    let fw = max(gPx, 1e-4);
    var bar = detailBars(q, size, grid, mul, fr, fw);
    if (open) {
      bar = 1.0 - bPulse(q.x, fr * 0.7, size.x - fr * 0.7, fw) * bPulse(q.y, fr * 0.8, size.y - fr * 0.8, fw);
    }
    var bs = sun;
    if (nl > 0.02 && rec > 0.0) {
      let o2 = q + vec2f(dot(L, U), dot(L, W)) / max(nl, 0.1) * (rec + 0.03);
      let an = bPulse(o2.x, 0.0, size.x, fw + 0.01) * bPulse(o2.y, -1.0, size.y, fw + 0.01);
      bs = select(sunOut * an, sun * mix(1.0, an, 0.6), gFine > 0.5);
    }
    let keep = bKeep(0.05, fw);
    let fy = (fract(q.y / cs.y + 0.5) - 0.5) * cs.y; let fx = (fract(q.x / cs.x + 0.5) - 0.5) * cs.x;
    var bev = clamp(fy / 0.013, -1.0, 1.0) * 0.18 * step(abs(fy), 0.016) + clamp(fx / mul, -1.0, 1.0) * dot(L, U) * 0.2 * step(abs(fx), mul);
    bev += select(0.0, -0.2, q.y > size.y - fr) + select(0.0, 0.1, q.y < fr * 1.2);
    let seam = select(0.0, bPulse(fx, -0.003, 0.003, fw), mul > 0.025) * step(fr, q.x) * step(q.x, size.x - fr);
    let occ = mix(0.72, 1.0, bss(0.0, 0.08, min(edgeD, size.y - q.y)));
    let bc = P.col.rgb * (amb * 0.72 * occ + E * nl * bs * 0.85 * (1.0 + bev * keep)) * (1.0 - 0.5 * seam) * (1.0 + bev * 0.4 * keep);
    col = mix(col, bc, bar);
  } else {
    let ex3 = min(cf.x, 1.0 - cf.x) * cs.x - mul; let ey3 = min(cf.y, 1.0 - cf.y) * cs.y - 0.013;
    let d3 = max(min(min(ex3, ey3), edgeD - fr), 0.0);
    col *= mix(0.6, 1.0, bss(0.0, 0.02, d3));
  }
  return col;
}
`;
