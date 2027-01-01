export const FN = /* wgsl */ `
fn fwIs(m: f32) -> bool { return m > 0.08 && m < 0.42; }
fn fwWeight(p: vec3f, reach: f32) -> f32 {
  let mpp = length(p - frame.camPos.xyz) * 2.0 / (abs(frame.proj[1][1]) * 1080.0) * select(1.0, hwU.h.w, hwU.h.w > 0.0);
  return 1.0 - smoothstep(min(0.0015, reach * 0.65), reach, mpp);
}
// gd packs the way out from the plain surface, the way to the next coarser level, and what else fades in with nearness
fn fwBits(g: vec3f) -> vec3u { let b = bitcast<vec3u>(g); return ((b & vec3u(0x7fffffffu)) - vec3u(0x20000000u)) | ((b >> vec3u(31u)) << vec3u(30u)); }
fn fwWay(b: vec3u) -> vec3f { return (vec3f(b & vec3u(4095u)) - 2048.0) * 0.0004; }
fn fwCoarse(b: vec3u) -> vec3f { let c = b >> vec3u(12u); return (vec3f(c & vec3u(255u, 255u, 127u)) - vec3f(128.0, 128.0, 64.0)) * vec3f(0.0004, 0.0004, 0.0008); }
fn fwUV(b: vec3u) -> vec4f { return (vec4f(vec4u((b.x >> 20u) & 63u, (b.y >> 20u) & 63u, (b.z >> 19u) & 63u, b.z >> 25u)) - 32.0) * 0.0002; }
fn fwAttr(b: vec3u) -> f32 { return f32((b.x >> 26u) | ((b.y >> 26u) << 5u)); }
fn fwHash(c: vec2f) -> vec3f {
  var p = fract(vec3f(c.x, c.y, c.x) * vec3f(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
fn fwNoise(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fwHash(i).x, fwHash(i + vec2f(1.0, 0.0)).x, u.x), mix(fwHash(i + vec2f(0.0, 1.0)).x, fwHash(i + vec2f(1.0, 1.0)).x, u.x), u.y);
}
// Lenticels: short raised lenses lying across the stem, one per cell at most. Returns height 0..1 and tone.
fn fwLens(p: vec2f, cell: vec2f, fill: f32, seed: f32) -> vec2f {
  let row = floor(p.y / cell.y);
  let x = p.x / cell.x + fwHash(vec2f(row, seed)).x * 7.0;
  let col = floor(x);
  let r = fwHash(vec2f(col, row) + seed);
  if (r.z > fill) { return vec2f(0.0); }
  let r2 = fwHash(vec2f(col + 17.0, row - 5.0) + seed);
  let hl = cell.x * (0.12 + 0.3 * r2.x * r2.x);
  let hh = cell.y * (0.16 + 0.16 * r2.y);
  let cx = (col + 0.5 + (r.x - 0.5) * (1.0 - 2.0 * hl / cell.x)) * cell.x;
  let cy = (row + 0.5 + (r.y - 0.5) * 0.3) * cell.y;
  let dx = (x * cell.x - cx) / hl;
  let e = saturate(1.0 - dx * dx);
  let dy = abs(p.y - cy - (r2.z - 0.5) * 0.08 * dx * hl) / (hh * (0.25 + 0.75 * sqrt(e)));
  let k = saturate(1.0 - dy * dy) * smoothstep(0.0, 0.3, e);
  return vec2f(k, r2.z);
}
fn fwPaper(p: vec2f, fine: f32) -> vec2f {
  let zone = 0.5 + 0.8 * fwNoise(p * vec2f(9.0, 14.0));
  let a = fwLens(p, vec2f(0.06, 0.014), 0.3 * zone, 3.0);
  let b = fwLens(p + vec2f(0.31, 0.17), vec2f(0.028, 0.008), 0.25 * zone, 11.0) * vec2f(fine, 1.0);
  return vec2f(a.x * 0.0011 + b.x * 0.0005, max(a.x * (0.4 + 0.6 * a.y), b.x * 0.6 * b.y));
}
// Split grain: fibres in narrow lanes, each running out and snapping off at its own place.
fn fwFibre(p: vec2f, w: f32, l: f32, seed: f32) -> f32 {
  let x = p.x / w; let lane = floor(x); let f = x - lane;
  let r = fwHash(vec2f(lane, seed));
  let y = p.y / (l * (0.6 + 0.8 * r.x)) + r.y * 9.0 + (f - 0.5) * (r.z - 0.5) * 0.6;
  let seg = floor(y); let g = y - seg;
  let q = fwHash(vec2f(lane * 1.7 + seed, seg));
  let d = select(g, 1.0 - g, q.y > 0.5);
  let side = smoothstep(0.0, 0.3, min(f, 1.0 - f));
  let on = smoothstep(0.25, 0.6, q.z);
  return (((q.x - 0.5) * 0.7 + (d * d - 0.33) * 0.7 * (1.0 - smoothstep(0.7, 1.0, d))) * (0.4 + 0.6 * side) - (1.0 - side) * 0.35) * on;
}
fn fwGrain(p: vec2f, fine: f32) -> f32 {
  let q = vec2f(p.x + (fwNoise(vec2f(p.x * 12.0, p.y * 3.0)) - 0.5) * 0.02 + (fwNoise(vec2f(p.x * 60.0, p.y * 20.0)) - 0.5) * 0.002, p.y);
  let zone = 0.4 + 0.9 * fwNoise(vec2f(p.x * 14.0, p.y * 5.0));
  return (fwFibre(q, 0.009, 0.2, 1.0) * 0.0035 + fwFibre(q + 0.37, 0.0045, 0.1, 5.0) * 0.0016 * fine) * zone;
}
`;
export const VERT = /* wgsl */ `
  o.fw = vec4f(0.0);
  if (fwIs(v.gn.w)) {
    // per tile, in the instance index: easing toward the coarser level, growth after a late arrival, kind of wood, reach
    let c = select(ii - 256u, 4032u | (192u << 14u), ii < 256u);
    let kind = (c >> 12u) & 3u;
    let fb = fwBits(v.gd); let rest = v.p; let fine = v.p + fwWay(fb) + fwCoarse(fb) * (f32(c & 63u) / 63.0);
    let w = fwWeight(rest, f32(c >> 14u) / 64000.0) * (f32((c >> 6u) & 63u) / 63.0); let kb = select(0.0, 4.0, kind == 1u);
    o.lv = 0.0;
    o.wp = mix(rest, fine, w);
    o.n = normalize(mix(v.n.xyz, v.gn.xyz, w) + vec3f(0.0, 1e-5, 0.0));
    let pk = floor(v.e.z * 255.0 + 0.5); let hi = floor(pk / 32.0);
    o.fw = vec4f(w, (pk - hi * 32.0) / 31.0 * 2.0 - 1.0, saturate((v.gn.w - 0.1) / 0.3), 1.0 + kb + hi / 7.0);
    o.e.z = 1.0;
    let du = fwUV(fb) * (1.0 - w);
    o.uv = v.uv + du.xy; o.gu = v.gu + du.zw;
    let at = fwAttr(fb);
    if (kind == 2u) {
      if (at < 512.0) { let g = at / 511.0 * w;
        o.x.y = mix(v.x.y, max(v.x.y, 0.95), 0.9 * g); o.gc.x = mix(v.gc.x, 128.0 / 255.0, 0.6 * g); o.gc.w = v.gc.w * (1.0 - 0.3 * g); }
    } else if (kind == 1u) { o.x.y = saturate(v.x.y + (at - 512.0) / 1000.0 * w); }
    else { o.e.x = saturate(v.e.x + (at - 512.0) / 1000.0 * w); }
  }
`;

export const BODY = /* wgsl */ `
  if (i.fw.w > 4.5 && mat != 2) {
    // logs that keep their bark: gentle relief on the paper, split grain only where wood shows
    let fwW = i.fw.x; let fwF = i.fw.y * fwW; let fwS = i.fw.z * fwW; let fwK = saturate(i.fw.w - 5.0);
    let fwC = max(-fwF, 0.0);
    if (mat <= 1 || mat == 5) {
      let g0 = select(fwK, 1.0, mat == 1);
      n = normalize(mix(n, ng, mix(0.2, 0.7, g0) * fwW));
      ao *= 1.0 - mix(0.25, 0.45, g0) * fwC;
      gShade *= exp2(fwF * mix(0.45, 0.9, g0) + 0.1 * fwW);
      alb *= exp2(fwF * mix(0.2, 0.4, g0) + 0.05 * fwW);
      vis *= 1.0 - 0.6 * fwS;
      let px = sqrt(length(wx) * length(wy));
      let k = fwK * fwW * (1.0 - smoothstep(0.0015, 0.004, px)) * (1.0 - snow);
      let det = ux.x * uy.y - uy.x * ux.y;
      if (k > 0.01 && mat <= 1 && abs(det) > 1e-12) {
        var tu = (wx * uy.y - wy * ux.y) / det; var tv = (wy * ux.x - wx * uy.x) / det;
        tu = normalize(tu - ng * dot(tu, ng) + 1e-9); tv = normalize(tv - ng * dot(tv, ng) + 1e-9);
        let p = i.gu - floor(i.gu / 8.0) * 8.0;
        let fine = 1.0 - smoothstep(0.0007, 0.0018, px);
        let e = max(px, 0.0004);
        let h0 = fwGrain(p, fine);
        let g = clamp(vec2f(fwGrain(p + vec2f(e, 0.0), fine) - h0, (fwGrain(p + vec2f(0.0, e), fine) - h0) * 0.4) / e, vec2f(-1.6), vec2f(1.6)) * k;
        let cav = clamp(h0 / 0.002, -1.0, 1.0);
        let dn = -(tu * g.x + tv * g.y);
        n = normalize(n + dn * 0.8); ng = normalize(ng + dn);
        let kd = normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8));
        gShade *= clamp(1.0 + 0.45 * dot(dn, kd) + 0.22 * cav * k, 0.7, 1.4);
        alb *= 1.0 + 0.25 * cav * k;
        ao *= 1.0 - 0.25 * max(-cav, 0.0) * k;
      }
    }
  } else if (i.fw.w > 0.5) {
    let fwW = i.fw.x; let fwF = i.fw.y * fwW; let fwS = i.fw.z * fwW; let fwK = saturate(i.fw.w - 1.0);
    let fwC = max(-fwF, 0.0);
    if (mat == 2) {
      // hollows of the settled load see less sky
      ao *= 1.0 - 0.4 * fwC;
      gShade *= 1.0 + 0.2 * fwF + 0.01 * fwW;
      n = normalize(mix(n, ng, 0.6 * fwW));
      vis *= 1.0 - 0.5 * fwS;
    } else if (mat <= 1 || mat == 5) {
      let deadW = step(0.6, i.e.w);
      n = normalize(mix(n, ng, mix(0.1 + 0.2 * saturate(abs(fwF) * 1.5), 0.75 + 0.2 * saturate(abs(fwF) * 1.5), deadW) * fwW));
      ao *= 1.0 - mix(0.3, 0.55, deadW) * fwC;
      gShade *= exp2(fwF * mix(0.36, 1.0, deadW) + mix(0.06, 0.0, deadW) * fwW);
      alb *= exp2(fwF * mix(0.16, 0.45, deadW) + mix(0.02, 0.02, deadW) * fwW);
      if (deadW > 0.5) { let kd = normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8)); gShade *= mix(1.0, clamp(1.0 + 0.9 * (dot(ng, kd) - 0.4), 0.6, 1.5), 0.6 * fwW); }
      vis *= 1.0 - mix(0.6, 0.75, deadW) * fwS;
      // fine relief below the size of a triangle, from its own height
      let px = mix(max(length(wx), length(wy)), sqrt(length(wx) * length(wy)), deadW);
      let k = fwK * fwW * (1.0 - smoothstep(0.0015, 0.004, px)) * (1.0 - snow);
      if (k > 0.01 && mat <= 1) {
        let det = ux.x * uy.y - uy.x * ux.y;
        if (abs(det) > 1e-12) {
          var tu = (wx * uy.y - wy * ux.y) / det; var tv = (wy * ux.x - wx * uy.x) / det;
          tu = normalize(tu - ng * dot(tu, ng) + 1e-9); tv = normalize(tv - ng * dot(tv, ng) + 1e-9);
          let p = i.gu - floor(i.gu / 8.0) * 8.0;
          let fine = 1.0 - smoothstep(0.0007, 0.0018, px);
          let e = max(px, 0.0004);
          var g = vec2f(0.0); var cav = 0.0; var tone = 0.0;
          if (deadW > 0.5) {
            let h0 = fwGrain(p, fine);
            g = vec2f(fwGrain(p + vec2f(e, 0.0), fine) - h0, fwGrain(p + vec2f(0.0, e), fine) - h0) / e;
            g.y *= 0.4; cav = clamp(h0 / 0.002, -1.0, 1.0);
            alb *= 1.0 + 0.3 * cav * k;
          } else {
            let a = fwPaper(p, fine);
            g = vec2f(fwPaper(p + vec2f(e, 0.0), fine).x - a.x, fwPaper(p + vec2f(0.0, e), fine).x - a.x) / e;
            tone = a.y; cav = clamp(a.x / 0.0016, -0.3, 1.0) * 0.5;
          }
          g = clamp(g, vec2f(-1.6), vec2f(1.6)) * k;
          let dn = -(tu * g.x + tv * g.y);
          n = normalize(n + dn * mix(0.6, 0.8, deadW));
          ng = normalize(ng + dn);
          let kd = normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8));
          gShade *= clamp(1.0 + 0.45 * dot(dn, kd) + 0.25 * cav * k * deadW + 0.03 * k * deadW, 0.7, 1.4);
          ao *= 1.0 - 0.25 * max(-cav, 0.0) * k;
          alb *= mix(vec3f(1.0), vec3f(0.62, 0.56, 0.52), tone * k * 0.45) * (1.0 + 0.015 * k * (1.0 - deadW));
        }
      }
    }
  }
`;
