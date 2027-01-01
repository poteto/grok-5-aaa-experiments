export default {
  name: 'finish',
  replace: [9, 10],
  knobs: {
    matWarmR: 0.0,
    matWarmS: 0.0,
    matGrow: 0.4,
    matTurf: 0.65,
    matWash: 1.0,
    matAge: 1.0,
    matFrac: 1.0,
    matDull: 1.0,
  },
  layers: [
    {
      key: 'turf',
      k: 26,
      code: /* wgsl */ `
    // wind-combed coastal turf: tussocks ~0.5 m in an 8 m tile. r value, g dryness, b bare soil, a light (cavity)
    let q = uv + w1 * 0.04;
    let big = fb(q, 3, 5, 501); let mid = fb(q, 12, 5, 502);
    let t1 = vor(q, vec2i(16, 14), 503, 1.0); let t2 = vor(q + 0.2, vec2i(34, 30), 504, 1.0);
    let comb = fbm(q + vec2f(mid * 0.02), vec2i(12, 96), 3, 505);
    let lump = saturate(1.0 - t1.x * 1.5 + mid * 0.8) * (0.4 + 0.8 * t1.z) + saturate(0.8 - t2.x * 1.6) * 0.5;
    h = saturate(0.25 + lump * 0.55 + comb * 0.35 + big * 0.3);
    c = vec3f(saturate(0.5 + (h - 0.5) * 1.3 + (t1.w - 0.5) * 0.3), saturate(0.4 + big * 1.6 + (t1.z - 0.5) * 0.5), saturate(smoothstep(0.2, 0.4, -big + mid * 0.5) ));
    r = smoothstep(0.15, 0.6, h); m = comb * 0.5 + 0.5;`,
    },
    {
      key: 'frac',
      k: 30,
      code: /* wgsl */ `
    //
    let w2 = vec2f(fb(uv, 16, 3, 611), fb(uv + 0.5, 16, 3, 612));
    let q = uv + w1 * 0.08 + w2 * 0.04;
    let zone = fb(uv + 0.2, 3, 3, 613);
    let A = vor(q, vec2i(6, 9), 614, 1.0); let ga = gc;
    let B = vor(q + 0.31, vec2i(13, 17), 615, 1.0); let gb = gc;
    let C = vor(q + 0.7, vec2i(29, 37), 616, 1.0);
    let split = smoothstep(-0.15, 0.05, zone + (A.z - 0.5) * 0.3);
    let gateA = smoothstep(-0.15, 0.05, fb(uv + 0.6, 8, 3, 617));
    let ca = (1.0 - smoothstep(0.0, 0.09 + 0.08 * A.w, A.y)) * (0.35 + 0.65 * gateA);
    let cb = (1.0 - smoothstep(0.0, 0.12, B.y)) * split;
    let cc = (1.0 - smoothstep(0.0, 0.16, C.y)) * (0.3 + 0.5 * split);
    let crack = saturate(max(ca, max(cb * 0.8, cc * 0.5)));
    let ta = (A.zw - 0.5) * 1.6; let tb = (B.zw - 0.5) * 1.2;
    let tilt = mix(ta, ta * 0.6 + tb * 0.7, split) + (C.zw - 0.5) * 0.35;
    let grit = fb(uv, 48, 3, 618);
    h = saturate(0.6 + dot(ga, ta) * 0.25 + dot(gb, tb) * 0.15 * split - crack * 0.45 + grit * 0.4 + (A.z - 0.5) * 0.15);
    c = vec3f(clamp(tilt * 0.6 + 0.5, vec2f(0.0), vec2f(1.0)), saturate(0.5 + (A.z - 0.5) * 0.6 + (B.w - 0.5) * 0.4 * split + grit * 0.8));
    r = 1.0 - crack; m = crack;`,
    },
  ],
  code: (B) => /* wgsl */ `
fn finish_warm(c: vec3f, k: f32) -> vec3f {
  let t = max(mix(vec3f(1.0), vec3f(1.25, 1.0, 0.72), k), vec3f(0.2));
  return c * t / luminance(t);
}
fn finish_wash(xz: vec2f) -> vec4f {
${
  B.wash
    ? `  let o = fldPhys[0]; let n = fldPhys[1];
  if (n.z < 0.5 || o.z <= 0.0 || n.x * n.y > 8190.0) { return vec4f(0.0); }
  let g = (xz - o.xy) / o.z - 0.5; let sz = vec2i(n.xy);
  if (any(g < vec2f(0.0)) || any(g >= n.xy - 1.0)) { return vec4f(0.0); }
  let i = vec2i(g); let f = fract(g); let k = 2 + i.y * sz.x + i.x;
  return mix(mix(fldPhys[k], fldPhys[k + 1], f.x), mix(fldPhys[k + sz.x], fldPhys[k + sz.x + 1], f.x), f.y);`
    : '  return vec4f(0.0);'
}
}
fn finish_mat(M0: Mat, I: MatIn) -> Mat {
  var M = M0; let m = I.m; let P = I.P; let N = I.N;
  if (m == 12 || m == 13) { return M; }
  if (m == 9 || m == 10) {
    let A = tap(finish_turf, P.xz / 8.0, gDx.xz / 8.0, gDy.xz / 8.0, true);
    let B = tap(finish_turf, vec2f(P.z, -P.x) / 23.0 + 0.3, gDx.zx / 23.0, gDy.zx / 23.0, true);
    let dry = saturate(A.c.g * 0.6 + B.c.g * 0.6 - 0.1 + gH.swell * 0.2 - gH.flow * 0.3);
    var c = mix(vec3f(0.052, 0.074, 0.024), vec3f(0.135, 0.112, 0.048), dry);
    c = mix(c, vec3f(0.06, 0.045, 0.03), A.c.b * 0.6);
    c *= mix(0.6, 1.35, A.c.r) * su.matTurf * mix(0.8, 1.2, B.c.r);
    if (m == 10) { c *= mix(0.8, 1.25, fract(I.seed * 17.3)); M.trans = 0.6; M.rough = 0.55; M.film = 0.2; M.filmR = 0.4; M.n = normalize(mix(N, vec3f(0, 1, 0), 0.45)); M.ao = I.vao; }
    else { M.rough = 0.85; M.f0 = 0.025; M.n = normalize(N + vec3f(A.dn.x, 0, A.dn.y) * 0.8); M.ao = I.vao * mix(0.7, 1.0, A.r); c = mix(c, vec3f(0.06, 0.05, 0.04), (1.0 - smoothstep(0.3, 0.6, N.y)) * 0.6); }
    M.nc = M.n; M.alb = sat3(c * I.tint, su.sat * (0.8 + 0.4 * su.matGrow)) * su.albedo;
    return M;
  }
  if (m <= 3) { M.alb = finish_warm(M.alb, select(su.matWarmS, su.matWarmR, m == 0)); }
  if (m == 0 && P.y < 14.0) {
    let Wn = volNoise(P / 22.0);
    let soakR = (1.0 - smoothstep(1.5, 10.0, P.y + (Wn.a - 0.5) * 14.0)) * su.matAge;
    M.alb *= 1.0 - 0.35 * soakR;
    M.film = min(max(M.film, 0.4 * soakR * saturate(su.wet)), 0.5); M.glaze = min(max(M.glaze, 0.3 * soakR * su.glaze), 0.45);
  }
  if (m == 0) {
    let dryR = smoothstep(3.0, 10.0, P.y);
    let gr1 = volNoise(P / 7.0); let gr2 = volNoise(P / 19.0 + 0.4);
    M.glaze *= 1.0 - 0.8 * dryR; M.film *= 1.0 - 0.8 * dryR; M.rough = mix(max(M.rough, 0.45), max(M.rough, 0.75), dryR);
    M.alb *= mix(clamp(1.0 + (gr2.a - 0.5) * 1.2 + (gr1.g - 0.5) * 0.9, 0.6, 1.5), 1.0, select(0.0, 0.35 * saturate(su.stSRelief), (gRock.on > 0.5 && su.stSOn > 0.5)));
  }
  var fracC = 0.0;
  if (m == 0 && su.matFrac > 0.0) {
    let F1 = tri(finish_frac, 17.0, vec3f(0.13, 0.4, 0.7), geoFrame(), true);
    let F2 = tri(finish_frac, 7.0, vec3f(0.61, 0.2, 0.1), geoFrame(), true);
    let fk = su.matFrac * (1.0 - M.mirror) * select(1.0, mix(1.0, mix(0.55, 0.9, stsZone(P)), saturate(su.stSRelief)), (gRock.on > 0.5 && su.stSOn > 0.5));
    let fk2 = fk * (1.0 - smoothstep(0.12, 0.4, I.fp));
    let an = abs(N);
    let t1 = F1.c.rg - 0.5; let t2 = (F2.c.rg - 0.5) * fk2;
    let tt = t1 * fk + t2 * 0.6;
    let T1 = normalize(cross(N, select(vec3f(0, 1, 0), vec3f(1, 0, 0), an.y > 0.9))); let T2 = cross(N, T1);
    fracC = saturate(F1.m * 1.3 * fk + F2.m * 0.8 * fk2) * select(1.0, mix(1.0, mix(0.7, 1.0, stsZone(P)), saturate(su.stSRelief)), (gRock.on > 0.5 && su.stSOn > 0.5));
    M.n = normalize(M.n + (T1 * tt.x + T2 * tt.y) * 1.1 + F1.dn * 0.5 * fk);
    M.nc = normalize(mix(M.nc, M.n, 0.6 * saturate(fk)));
    M.alb *= mix(1.0, 0.95 + 0.7 * F1.c.b, saturate(fk)) * (1.0 + (F2.c.b - 0.5) * 0.5 * fk2) * (1.0 - 0.5 * fracC);
    M.ao *= 1.0 - 0.45 * fracC;
  }
  if (m >= 1 && m <= 3 && su.matAge > 0.0) {
    let low = (1.0 - smoothstep(10.0, 22.0, P.y)) * su.matAge;
    if (low > 0.01) {
      let A = volNoise(P / vec3f(34.0, 22.0, 34.0));
      let B = volNoise(P / 11.0 + 0.31);
      let Cq = volNoise(vec3f(P.x / 16.0, P.y / 45.0, P.z / 16.0) + (B.a - 0.5) * 0.05 + 0.6);
      let age = clamp((A.a - 0.5) * 4.0 + (A.g - 0.5) * 2.0, -1.0, 1.0);
      let blot = clamp((B.a - 0.5) * 3.5, -1.0, 1.0);
      let wallF = 1.0 - smoothstep(0.5, 0.85, N.y);
      let fan = smoothstep(0.0, 0.7, (Cq.a - 0.5) * 4.0 + blot * 0.4) * wallF;
      let weed = (1.0 - smoothstep(0.5, 4.0, P.y - (A.a - 0.5) * 10.0 - blot * 0.8)) * wallF;
      var k = vec3f(1.0 + 0.38 * age + 0.18 * blot) * mix(vec3f(0.93, 1.0, 1.04), vec3f(1.08, 1.0, 0.9), saturate(age + 0.5));
      k *= 1.0 - 0.35 * fan;
      k *= mix(vec3f(1.0), vec3f(0.52, 0.56, 0.42), weed * 0.85);
      M.alb *= max(mix(vec3f(1.0), k, low), vec3f(0.25));
      M.glaze = saturate(M.glaze + (0.35 * fan + 0.3 * weed) * low * su.glaze);
      M.n = normalize(M.n + (vec3f(B.r, A.g, B.g) - 0.5) * 0.5 * low);
    }
  }
  if (m <= 3 && su.matWash > 0.0) {
    let w = finish_wash(P.xz + gN.xz * 0.8);
    let near = (1.0 - smoothstep(2.0, 8.0, gH.drop)) * (1.0 - smoothstep(18.0, 26.0, gH.y));
    let wet = saturate(w.x) * near * su.matWash * saturate(su.wet);
    if (wet > 0.01) {
      if (m == 0) {
        M.alb *= 1.0 - 0.25 * wet; M.glaze = max(M.glaze, wet * 0.85 * su.glaze); M.film = max(M.film, wet * 0.6);
      } else {
        M.alb *= 1.0 - 0.15 * wet; M.glaze = saturate(M.glaze * (1.0 + 0.2 * wet));
      }
    }
  }
  if (m == 0) {
    let dk = su.matDull;
    M.glaze *= (1.0 - 0.6 * dk) * (1.0 - fracC); M.film *= 1.0 - 0.6 * dk; M.rough = max(M.rough, mix(0.0, 0.62, dk));
  }
  return M;
}`,
};
