//
//

//
export function groundCover(T, x, z, F) {
  const c = T.coverAt(x, z);
  const rock = T.rockAt?.(x, z) ?? c.rock ?? 0;
  let soil = c.soil ?? 0,
    grass = c.grass ?? 0;
  const can = F?.canopyAt?.(x, z) ?? 0,
    open = Math.max(0, 1 - rock);
  let litter = c.litter ?? open * 0.8 * Math.min(1, can * 1.6);
  const rest = Math.max(open - (c.litter ?? 0), 0),
    tot = soil + grass || 1,
    k = c.litter != null ? rest / tot : (open - litter) / tot;
  soil *= k;
  grass *= k;
  return {
    cover: [rock, soil, grass, litter],
    wet: c.wet ?? 0,
    extra: [c.snow ?? 0, F?.burnAt?.(x, z) ?? 0, T.gullyAt?.(x, z) ?? 0, 0],
  };
}

const GEN = /*wgsl*/ `
fn matGHash(c: vec2f, per: vec2f, sd: f32) -> vec3f { return matH2v(mgW(c, per, sd)); }
// pile of cut polyhedra. round 0 angular .. 1 pebble. returns (h, id, id2, rim)
fn matGStones(uv: vec2f, f: f32, sd: f32, rnd: f32, spread: f32, dens: f32, flat_: f32) -> vec4f {
  let per = vec2f(f); let p = uv * f; let i = floor(p); let t = p - i; var best = vec4f(-1.0, 0.0, 0.0, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2f(f32(x), f32(y)); let a = matGHash(i + o, per, sd); let b = matGHash(i + o, per, sd + 17.0);
    if (fract(b.z * 9.7 + a.y * 3.1) > dens) { continue; }
    let d = t - (o + 0.15 + 0.7 * a.xy);
    let R = (0.70 + spread * (a.z - 0.5)); let an = b.x * 6.2832; let ax = vec2f(cos(an), sin(an));
    let e = mix(1.0, 1.5, b.y); var l = vec2f(dot(d, ax) * 1.1, dot(d, vec2f(-ax.y, ax.x)) * e * 1.05) / R;
    let top = 0.35 + 0.65 * fract(b.z * 5.3 + a.x * 2.9);
    let tilt = (vec2f(fract(a.x * 7.7), fract(b.x * 5.9)) - 0.5) * 0.9 * (1.0 - 0.5 * rnd);
    var h = top + dot(l, tilt) * 0.8;
    for (var k = 0; k < 6; k++) {
      let r = matH2v(mgW(i + o, per, sd + 31.0 + f32(k) * 3.0));
      let th = (f32(k) + r.x * 0.8) * 1.0472; let n = vec2f(cos(th), sin(th));
      let dist = 0.62 + 0.38 * r.y; let sl = mix(1.6, 0.45, step(0.6, r.z) * (1.0 - flat_)) + r.z * 0.6;
      h = min(h, top + (dist - dot(l, n)) * sl * 1.3 - 0.35);
    }
    let rr = dot(l, l); let hp = top - 0.1 + 0.9 * (sqrt(max(1.05 - rr, 0.0)) - 0.75) - max(rr - 1.0, 0.0) * 4.0;
    h = mix(h, hp, rnd);
    if (h > best.x) { best = vec4f(h, fract(a.y * 11.3 + b.y * 3.7), fract(a.z * 5.1 + b.x * 7.9), saturate(rr)); }
  } }
  return best;
}
// strewn fibres (needles, blades). returns (h, id, across, along)
fn matGFibres(uv: vec2f, f: f32, sd: f32, len: f32, wid: f32, bend: f32, dir: f32, align: f32) -> vec4f {
  let per = vec2f(f); let p = uv * f; let i = floor(p); let t = p - i; var best = vec4f(-1.0, 0.0, 0.0, 0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let o = vec2f(f32(x), f32(y)); let a = matGHash(i + o, per, sd); let b = matGHash(i + o, per, sd + 11.0);
    if (b.x < best.x) { continue; }
    let d = t - (o + a.xy); let an = mix(a.z * 6.2832, dir + (a.z - 0.5) * 3.0, align); let ax = vec2f(cos(an), sin(an));
    let L = len * (0.6 + 0.5 * b.y); let u = dot(d, ax) / L; if (abs(u) > 1.0) { continue; }
    let v = dot(d, vec2f(-ax.y, ax.x)) - bend * (b.z - 0.5) * (u * u - 0.3) * L;
    let w = wid * (1.0 - u * u * 0.7 * step(0.1, bend) - smoothstep(0.7, 1.0, abs(u)) * 0.6);
    if (abs(v) < w) { best = vec4f(b.x, fract(a.x * 9.1 + b.z * 4.3), v / w, u); }
  } }
  return best;
}
// hard tilted facets from a warped cell partition with true edge distance. (h, id, edge, id2)
fn matGFacet(uv: vec2f, per: vec2f, sd: f32) -> vec4f {
  let p = uv * per; let i = floor(p); let t = p - i; var a = 9.0; var mo = vec2f(0); var mr = vec2f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2f(f32(x), f32(y)); let r = o + 0.1 + 0.8 * matGHash(i + o, per, sd).xy - t; let l = dot(r, r); if (l < a) { a = l; mo = o; mr = r; } } }
  var e = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = mo + vec2f(f32(x), f32(y)); if (x == 0 && y == 0) { continue; } let r = o + 0.1 + 0.8 * matGHash(i + o, per, sd).xy - t; e = min(e, dot(0.5 * (mr + r), normalize(r - mr))); } }
  let b = matGHash(i + mo, per, sd + 5.0);
  return vec4f((b.z - 0.5) * 0.5 + dot(b.xy - 0.5, -mr * vec2f(1.0, per.x / per.y)), b.z, e, fract(b.x * 7.3 + b.y * 3.3));
}
fn matGRidge(uv: vec2f, f: vec2f, sd: f32) -> f32 { return 1.0 - abs(mgG(uv, f, sd)) * 2.0; }
`;

const tiles = {
  //
  frac: {
    size: 6,
    depth: 0.5,
    slope: 1.6,
    gen: /*wgsl*/ `fn matGen(uv: vec2f) -> MatTexel {
    let w = vec2f(mgF(uv, vec2f(6, 8), 4, 0.55, 1.0), mgF(uv, vec2f(6, 8), 4, 0.55, 9.0));
    let q = uv + w * 0.018;
    let A = matGFacet(q, vec2f(5, 11), 3.0); let B = matGFacet(q + w * 0.01, vec2f(17, 29), 7.0); let C = matGFacet(q, vec2f(61, 67), 13.0);
    let zone = mgF(uv, vec2f(4, 4), 3, 0.5, 40.0);
    let fine = mgF(uv, vec2f(64, 64), 4, 0.6, 50.0);
    let rdg = matGRidge(uv + w * 0.03, vec2f(12, 16), 60.0);
    let lam = mgG(q * vec2f(1, 1) + vec2f(0.0, A.y * 0.01), vec2f(4, 160), 70.0);
    let ca = (1.0 - smoothstep(0.0, 0.02 + 0.03 * saturate(zone + 0.2), A.z)) * step(0.45, A.w + zone * 0.5);
    let cb = (1.0 - smoothstep(0.0, 0.035, B.z)) * step(0.55, B.w + zone * 0.6);
    let rd2 = matGRidge(q, vec2f(29, 37), 64.0); let h = 0.5 + A.x * 0.4 * (0.3 + A.w) + B.x * 0.22 * (0.5 + zone) + C.x * 0.06 + rdg * 0.09 + rd2 * 0.05 + fine * 0.04 + lam * 0.012 - ca * 0.12 - cb * 0.06;
    let c = 1.0 + (A.y - 0.5) * 0.09 + (B.w - 0.5) * 0.07 + (C.y - 0.5) * 0.1 + fine * 0.25 + lam * 0.08 + (h - 0.5) * 0.4 - ca * 0.35 - cb * 0.2 + 0.02;
    return MatTexel(vec3f(c) * vec3f(1.0 + A.y * 0.04 - 0.02, 1.0, 1.02 - A.y * 0.04), saturate(h), saturate(0.5 + (C.w - 0.5) * 0.3 + B.w * 0.5 - 0.25 + mgF(uv, vec2f(8, 8), 5, 0.6, 80.0) * 0.9));
  }`,
  },
  //
  stone: {
    size: 1.6,
    depth: 0.05,
    slope: 3.0,
    gen: /*wgsl*/ `fn matGen(uv: vec2f) -> MatTexel {
    let A = matGStones(uv, 32.0, 2.0, 0.0, 0.5, 1.0, 0.0); let B = matGStones(uv + 0.37, 36.0, 21.0, 0.0, 0.5, 1.0, 0.3);
    let C = matGStones(uv, 70.0, 44.0, 0.0, 0.6, 1.0, 0.3);
    var S = A; var off = 0.12; if (B.x - 0.2 > A.x + 0.12) { S = B; off = -0.2; } if (C.x * 0.35 - 0.15 > S.x + off) { S = vec4f(C.x * 0.35, C.yzw); off = -0.15; }
    let g = mgF(uv, vec2f(256, 256), 2, 0.6, 5.0); let g2 = mgG(uv, vec2f(96, 96), 6.0);
    let h = saturate(((S.x + off) - 0.35) * 1.3 + g * 0.006);
    let occ = mix(0.3, 1.2, smoothstep(0.0, 0.55, h));
    var c = vec3f(0.78 + 0.5 * S.y) * occ * (1.0 + g * 0.18 + g2 * 0.06);
    c *= mix(vec3f(1.06, 1.0, 0.94), vec3f(0.94, 1.0, 1.06), S.z);
    return MatTexel(c, h, S.z);
  }`,
  },
  //
  soil: {
    size: 1.5,
    depth: 0.05,
    slope: 1.6,
    gen: /*wgsl*/ `fn matGen(uv: vec2f) -> MatTexel {
    let a = mgF(uv, vec2f(6, 6), 7, 0.6, 3.0); let b = mgF(uv, vec2f(48, 48), 4, 0.6, 13.0);
    let K = mgC(uv + a * 0.02, vec2f(40), 1.0, 4.0); let clod = saturate(0.7 - K.x) * step(0.4, K.z);
    let P = matGStones(uv, 22.0, 8.0, 0.45, 0.9, 0.35, 0.2); let P2 = matGStones(uv, 64.0, 18.0, 0.5, 0.9, 0.4, 0.3);
    let base = 0.45 + a * 0.35 + b * 0.12 + clod * 0.2; let ph = P.x * 0.7 + 0.15; let ph2 = P2.x * 0.3 + base - 0.12;
    let onp = step(base, max(ph, ph2)); let h = max(base, max(ph, ph2));
    let id = select(P2.y, P.y, ph > ph2);
    var c = vec3f(1.0 + a * 0.3 + b * 0.3 + (h - 0.45) * 0.8);
    c = mix(c, vec3f(1.25, 1.4, 1.6) * (0.75 + 0.5 * id) * (1.0 + b * 0.2), onp);
    return MatTexel(c, saturate(h), saturate(0.4 + a * 0.5 + b * 0.3 + onp * 0.5));
  }`,
  },
  //
  litter: {
    size: 0.8,
    depth: 0.03,
    slope: 2.0,
    gen: /*wgsl*/ `fn matGen(uv: vec2f) -> MatTexel {
    let a = mgF(uv, vec2f(5, 5), 6, 0.6, 23.0); let b = mgF(uv, vec2f(64, 64), 3, 0.6, 33.0);
    let N1 = matGFibres(uv, 40.0, 1.0, 1.4, 0.11, 0.25, 0.0, 0.0); let N2 = matGFibres(uv + 0.21, 44.0, 5.0, 1.4, 0.11, 0.25, 0.0, 0.0);
    let N3 = matGFibres(uv + 0.5, 36.0, 9.0, 1.5, 0.1, 0.3, 0.0, 0.0);
    let T = matGFibres(uv, 12.0, 15.0, 1.6, 0.07, 0.2, 0.0, 0.0);
    var N = N1; if (N2.x > N.x) { N = N2; } if (N3.x - 0.15 > N.x) { N = N3; N.x -= 0.15; }
    var h = 0.35 + a * 0.3 + b * 0.1; var c = vec3f(0.62, 0.62, 0.66) * (1.0 + b * 0.4); var aux = 0.3 + a * 0.3;
    if (N.x > -0.5) { let k = saturate(N.x); h += 0.05 + 0.2 * k + 0.04 * (1.0 - N.z * N.z);
      c = mix(vec3f(0.72, 0.68, 0.66), vec3f(1.75, 1.75, 1.65), saturate(k * 0.7 + N.y * 0.5)); aux = 0.45 + 0.55 * N.y; }
    if (T.x > 0.8) { h += 0.4 * (1.0 - 0.4 * T.z * T.z); c = vec3f(0.7, 0.8, 1.0) * (0.8 + T.y * 0.8); aux = 0.1; }
    c *= 1.0 + a * 0.3;
    return MatTexel(c, saturate(h), saturate(aux));
  }`,
  },
  //
  grass: {
    size: 1.6,
    depth: 0.12,
    slope: 2.5,
    gen: /*wgsl*/ `fn matGen(uv: vec2f) -> MatTexel {
    let a = mgF(uv, vec2f(4, 4), 5, 0.55, 77.0);
    let K = mgCO(uv + a * 0.06, vec2f(7), 1.0, 3.0);
    let tuss = saturate(1.0 - K.z * 1.3 - 0.4 * K.w + a * 0.4) ; let ang = atan2(K.y, K.x);
    let F1 = matGFibres(uv, 22.0, 2.0, 1.7, 0.09, 0.35, ang, 0.35); let F2 = matGFibres(uv + 0.3, 26.0, 6.0, 1.7, 0.1, 0.35, 0.7, 0.5);
    let F3 = matGFibres(uv + 0.6, 30.0, 8.0, 1.6, 0.12, 0.3, 2.0, 0.3);
    var F = F1; if (F2.x > F.x) { F = F2; } if (F3.x - 0.2 > F.x) { F = F3; F.x -= 0.2; }
    let mound = tuss * tuss * (3.0 - 2.0 * tuss);
    var h = 0.25 + 0.35 * mound + a * 0.15; var c = vec3f(0.6, 0.6, 0.62); var aux = 0.2;
    if (F.x > -0.5) { let k = saturate(F.x); h += 0.1 + 0.2 * k + 0.05 * (1.0 - abs(F.z));
      c = mix(vec3f(0.85, 0.92, 0.9), vec3f(1.9, 1.85, 1.9), saturate(k * 0.6 + F.y * 0.5 + F.w * 0.15)); aux = 0.4 + F.y * 0.6; }
    c *= (0.85 + 0.3 * mound) * (1.0 + a * 0.35) * (0.9 + 0.2 * K.w);
    return MatTexel(c, saturate(h), aux);
  }`,
  },
};

//
const FIX = {
  frac: [0.952, 0.952, 0.952],
  stone: [1.075, 1.075, 1.075],
  soil: [0.862, 0.82, 0.758],
  litter: [0.885, 0.885, 0.909],
  grass: [0.885, 0.885, 0.87],
};
//
const GAIN = {
  rock: [
    [1.108, 1.119, 1.158],
    [1.11, 1.118, 1.154],
  ],
  rockFresh: [
    [1.013, 1.027, 1.045],
    [1.014, 1.026, 1.04],
  ],
  scree: [
    [1.077, 1.082, 1.099],
    [1.083, 1.087, 1.101],
  ],
  soil: [
    [1.139, 1.131, 1.135],
    [1.099, 1.093, 1.081],
  ],
  litter: [
    [1.067, 1.075, 1.091],
    [1.061, 1.075, 1.1],
  ],
  meadow: [
    [1.129, 1.132, 1.162],
    [1.129, 1.134, 1.165],
  ],
  ballast: [
    [1.044, 1.047, 1.048],
    [1.081, 1.081, 1.082],
  ],
  gravel: [
    [1.027, 1.073, 1.12],
    [1.061, 1.105, 1.152],
  ],
  snow: [
    [1.01, 1.01, 1.009],
    [1.01, 1.01, 1.009],
  ],
  moss: [
    [1.032, 1.081, 1.094],
    [1.027, 1.078, 1.106],
  ],
  burn: [
    [1.17, 1.184, 1.19],
    [1.068, 1.08, 1.07],
  ],
  cinder: [
    [1.032, 1.079, 1.091],
    [1.028, 1.099, 1.135],
  ],
};

const v3 = (c) => `vec3f(${c.map((x) => x.toFixed(3)).join(',')})`;
const TI = { frac: 0, stone: 1, soil: 2, litter: 3, grass: 4 };

function wgsl({ tex, ref }) {
  const G = [
    'rock',
    'rockFresh',
    'scree',
    'soil',
    'litter',
    'meadow',
    'ballast',
    'gravel',
    'snow',
    'moss',
    'burn',
    'cinder',
  ];
  return (
    COMMON +
    `
fn matGGain(id: u32) -> vec3f { switch (id) { ${G.filter((g) => GAIN[g])
      .map((g) => `case MAT_${g}: { return ${v3(GAIN[g][tex ? 0 : 1])}; }`)
      .join(' ')} default: { return vec3f(1.0); } } }
` +
    SAMPLE(tex, ref) +
    BODY(tex, ref)
  );
}

const COMMON = /*wgsl*/ `
const matGRot = mat3x3f(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
const matGBed0 = vec3f(-0.370, 0.927, 0.060);   // default bedding normal (22 deg dip)
fn matGU(c: vec3i) -> u32 { let u = bitcast<vec3u>(c); return matU((u.x * 73856093u) ^ (u.y * 19349663u) ^ (u.z * 83492791u)); }
fn matGU1(i: f32, s: u32) -> u32 { return matU((bitcast<u32>(i32(i)) * 2654435761u) ^ s); }
fn matGV4(h: u32) -> vec4f { return unpack4x8unorm(h); }
// centred volume noise, about +-0.5 at one sigma. per = repeat in metres (x: per/4, y: per/8, z: per/16, w cells per/8)
fn matGN(p: vec3f, per: f32) -> vec4f { return (noise3(p / per) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn matGNa(p: vec3f, per: vec3f) -> vec4f { return (noise3(p / per) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
// fade for a feature of size s
fn matGK(px: f32, s: f32) -> f32 { return saturate(s / (px * 3.0) - 0.6); }
fn matGKf(n: vec4f, px: f32, per: f32) -> vec4f { return n * saturate(per / vec4f(4.0, 8.0, 16.0, 8.0) / (px * 3.0) - 0.6); }
// coverage-keeping mask: nz roughly -1..1, c 0..1
fn matGMask(nz: f32, c: f32, soft: f32) -> f32 { let k = saturate(c); let th = mix(1.1 + soft, -1.1 - soft, k); return smoothstep(th - soft, th + soft, nz); }
// shared scales
struct matGCtx { q: vec3f, a: vec4f, b: vec4f, c: vec4f, d: vec4f };   // a 600 m, b 60 m, c 6 m, d scale held near the pixel
fn matGMake(m: MatIn) -> matGCtx {
  var C: matGCtx; C.q = m.q + vec3f(m.seed - 0.5) * vec3f(173.0, 61.0, 97.0); let r = matGRot * C.q;
  C.a = matGN(r + 11.0, 2400.0);                              // 600, 300, 150 m
  C.b = matGKf(matGN(r.yzx + 5.0, 130.0), m.px, 130.0);       // 32, 16, 8 m
  C.c = vec4f(0.0); if (m.px < 1.5) { C.c = matGKf(matGN(r.zxy + 3.0, 11.0), m.px, 11.0); }
  C.d = vec4f(0.0);
  return C;
}
// 1D layers of random tone, antialiased. returns (tone -0.5..0.5, id 0..1, f, edge distance in layer units)
fn matGTri(x: f32) -> f32 { let f = abs(fract(x) - 0.5) * 4.0 - 1.0; return f * (1.5 - 0.5 * f * f); }
fn matGLayer(x0: f32, fw: f32, s: u32) -> vec4f {
  let x = x0 + 0.45 * matGTri(x0 * 0.218) + 0.5 * matGTri(x0 * 0.084 + 0.3);
  let i = floor(x); let f = x - i; var A = matGV4(matGU1(i, s)).xy;
  let w = clamp(fw, 0.002, 0.5); let ed = min(f, 1.0 - f);
  if (ed < w) { let B = matGV4(matGU1(i + select(-1.0, 1.0, f > 0.5), s)).xy; A = mix(B, A, 0.5 + 0.5 * ed / w); }
  A = mix(vec2f(0.5), A, saturate(1.5 - fw * 3.0));
  return vec4f(A.x - 0.5, A.y, f, ed);
}
// 3D fracture partition in bedding space. o.xyz tilt, w tone; e edge distance (bed units), en edge direction
struct matGJ { r: vec4f, e: f32, en: vec3f };
fn matGJoint(g: vec3f, an: vec3f, s: u32) -> matGJ {
  var o: matGJ;
  let qy = g.y / an.y; let wy = qy + 0.3 * matGTri(qy * 0.27); let iy = floor(wy); let hy = matGU1(iy, s); let ry = matGV4(hy);
  let sx = an.x * (0.6 + 0.9 * ry.z);
  let ux = (g.x + 0.45 * g.z + (ry.w - 0.5) * g.y) / sx + ry.x * 9.0; let qx = ux + 0.3 * matGTri(ux * 0.21 + ry.y);
  let ix = floor(qx); let hx = matU(hy ^ (bitcast<u32>(i32(ix)) * 92821u));
  let qz = (g.z - 0.35 * g.x + 0.2 * g.y) / an.z + matF(hx) * 9.0; let iz = floor(qz);
  let hz = (hx ^ (bitcast<u32>(i32(iz)) * 68917u)) * 2654435761u; o.r = matGV4(matU(hz));
  let f = vec3f(qx - ix, wy - iy, qz - iz) - 0.5; let a = (0.5 - abs(f)) * vec3f(sx, an.y, an.z);
  o.e = a.z; o.en = sign(f.z) * vec3f(-0.33, 0.0, 0.94);
  if (a.y < o.e) { o.e = a.y; o.en = vec3f(0.0, sign(f.y), 0.0); }
  if (a.x < o.e) { o.e = a.x; o.en = sign(f.x) * vec3f(0.91, 0.0, 0.41); }
  // one oblique chip splits most blocks into two facets
  let r2 = matGV4((hz ^ 0x9e3779b9u) * 2246822519u) - 0.5;
  if (dot(f, r2.xyz) > r2.w * 0.25) { o.r = vec4f(fract(o.r.xyz + r2.zxy + 0.37), o.r.w); }
  return o;
}
// dominant projection with a ragged hard switch, so nothing is cross-faded
fn matGFace(m: MatIn, q: vec3f, j: f32, biasY: f32) -> MatFace {
  let a = abs(m.qn) + vec3f(j, biasY - j * 0.7, -j * 0.5);
  if (a.y >= a.x && a.y >= a.z) { return MatFace(q.xz, vec3f(1, 0, 0), vec3f(0, 0, 1), 0.0); }
  if (a.x > a.z) { return MatFace(q.zy, vec3f(0, 0, 1), vec3f(0, 1, 0), 1.0); }
  return MatFace(q.xy, vec3f(1, 0, 0), vec3f(0, 1, 0), 0.0);
}
// wetness w from height above water (m) and band height
fn matWetBand(above: f32, band: f32) -> f32 { return 1.0 - saturate((above - 0.4 * band) / (1.2 * band)); }
`;

const SAMPLE = (tex, ref) =>
  tex
    ? /*wgsl*/ `
// cheap de-tiling: offset per patch, blended only across a narrow seam by height
fn matGTile(t: i32, uv: vec2f, m: MatIn, nz: f32, sc: f32) -> MatS {
  let I = matTI[MAT_T_land_frac + t]; let ti = MAT_T_land_frac + t; let s = I.xy / sc; let d = matDeriv(m, s);
  let k = nz * 3.0; let i = floor(k); let f = k - i;
  let o0 = vec2f(fract(i * 0.618), fract(i * 0.382 + 0.17)); 
  var A = matTap(ti, uv * s + o0, d, I.z);
  ${
    ref
      ? 'A = matSHex(ti, uv / sc, m);'
      : `if (f > 0.82) { let o1 = vec2f(fract((i + 1.0) * 0.618), fract((i + 1.0) * 0.382 + 0.17)); let B = matTap(ti, uv * s + o1, d, I.z);
    let w = (f - 0.82) / 0.18; let kb = saturate((w - 0.5) * 4.0 + (B.h - A.h) * 1.2 + 0.5); A = matSMix(A, B, kb); }`
  }
  var fx = array<vec3f, 5>(${Object.keys(TI)
    .map((k) => v3(FIX[k]))
    .join(',')});
  A.col *= fx[t];
  return A;
}
`
    : '';

const BODY = (tex, ref) => /*wgsl*/ `
// intermediate land surface. c multiplier-applied colour, g height gradient in q space
struct matGO { c: vec3f, r: f32, g: vec3f, ao: f32, h: f32, fz: f32, wr: f32, por: f32, sh: f32, coat: f32, veg: f32 };

// ---------------- quartzite
fn matGRock(m: MatIn, C: matGCtx, base: vec3f, sig0: f32, fresh0: f32, runoff: f32) -> matGO {
  var o: matGO; let px = m.px; let q = C.q;
  var B = matGBed0; if (dot(m.ext.xyz, m.ext.xyz) > 0.01) { B = normalize(m.ext.xyz); }
  let refA = select(vec3f(0, 0, 1), vec3f(1, 0, 0), abs(B.z) > 0.9);
  let T1 = normalize(cross(refA, B)); let T2 = cross(T1, B);
  let sg = select(dot(q, B), sig0, abs(sig0) < 1e8);
  let sig = select(sg + C.a.x * 12.0 + C.b.x * 0.5, sg, abs(sig0) < 1e8) + C.c.x * 0.06;
  let g = vec3f(dot(q, T1), sig, dot(q, T2));
  let nB = dot(m.qn, B);
  let cut = sqrt(saturate(1.0 - nB * nB));             // 1 where beds are cut across
  let fwb = px * max(cut, 0.15);
  let far = smoothstep(0.4, 3.0, px);

  // bedding tone at four scales
  let L0 = matGLayer(sig / 90.0, fwb / 90.0 + 0.06, 11u);
  let L1 = matGLayer(sig / 9.0, fwb / 9.0, 23u);
  var L2 = vec4f(0.0, 0.5, 0.5, 0.5); if (fwb < 0.6) { L2 = matGLayer(sig / 1.3 + 3.0, fwb / 1.3, 37u); }
  let age = saturate(m.age);
  var tone = L0.x * 0.36 + L1.x * 0.40 + L2.x * 0.22 * (0.4 + 0.6 * cut);
  tone += C.a.y * 0.10 + C.b.y * 0.11 + C.c.y * 0.08;
  let warm = (L1.y - 0.5) * 0.9 + (L0.y - 0.5) * 0.6 + C.a.z * 0.35 + C.b.z * 0.2;
  var c = base * (1.0 + tone) * (vec3f(1.0) + vec3f(0.07, 0.005, -0.08) * warm);

  // fine structure near the pixel scale
  let lv = log2(max(px, 0.0006) * 96.0); let li = floor(lv / 2.0); let lf = lv / 2.0 - li; let per = exp2(li * 2.0);
  let rq = matGRot * q;
  let d1 = matGN(rq + 1.7, per); let d2 = matGN(rq.zxy + 9.1, per * 4.0);
  let gr = d1.x * (1.0 - lf) * 0.6 + d1.y * (1.0 - lf) * 0.4 + d2.y * 0.6 + d2.z * 0.4;
  c *= 1.0 + gr * 0.12;

  var dn = vec3f(0.0); var ao = 1.0; var h = 0.5 + gr * 0.15;
  let zone = saturate(0.55 + C.b.w * 0.4 + C.c.z * 0.4 + (L1.y - 0.5) * 0.6);
  // hard facets, nested by four; one partition is true 3D so it never smears
  let lj = max(log2(px * ${ref ? '16.0' : '24.0'}) / 2.0, -3.5); let lj0 = floor(lj); let ljt = lj - lj0;
  let gw = g + vec3f(C.c.x, C.c.y * 0.5, C.c.z) * 0.25 + d2.xyz * per * 0.03;
  let amp = (1.0 - 0.3 * far) * mix(1.0, 0.5, smoothstep(0.8, 0.97, m.n.y)) * (1.0 - 0.6 * m.wear); var tn = vec3f(0.0);
  for (var i = 0; i < ${ref ? 3 : 2}; i++) {
    let lev = lj0 + f32(i); let s = exp2(lev * 2.0);
    let w = ${ref ? 'select(select(ljt, 1.0, i == 1), 1.0 - ljt, i == 0)' : 'saturate(select(ljt, 1.0 - ljt, i == 0) * 1.6)'};
    if (w < 0.03) { continue; }
    let rr = matGTri(lev * 0.618); let cs = 0.8 - 0.3 * rr; let sn = 0.6 + 0.28 * rr;
    let gq = vec3f(gw.x * cs - gw.z * sn, gw.y + lev * 13.1, gw.x * sn + gw.z * cs) / s;
    let J = matGJoint(gq, mix(vec3f(1.7, 0.8, 1.4), vec3f(1.0, 2.0, 1.1), saturate((lev - 3.0) * 0.4)), u32(lev + 40.0) * 71u);
    let pres = w * amp * (0.35 + 0.65 * saturate((zone + (J.r.w - 0.5) * 0.9 - 0.2) * 1.4)) * saturate(60.0 / s + 0.3);
    let open = 0.8 * saturate((fract(J.r.w * 5.3 + J.r.x * 3.1) - 0.55) * 4.0) * saturate((d2.w + C.c.w + 0.4) * 1.4);
    let bev = saturate(1.0 - J.e / (0.10 + 0.2 * J.r.z));
    let tl = (J.r.xyz - 0.5) * 0.65 + J.en * (bev * bev) * 0.8 * (0.3 + 0.7 * open);
    tn += vec3f(tl.x * cs + tl.z * sn, tl.y, -tl.x * sn + tl.z * cs) * pres;
    let fp = px / s;
    let crack = saturate(1.0 - J.e / (0.02 + fp)) * open * pres * min(1.0, 0.05 / fp);
    c *= (1.0 - 0.45 * crack) * (1.0 + (J.r.z - 0.5) * 0.08 * pres);
    ao *= 1.0 - 0.5 * crack - 0.2 * bev * open * pres;
    h += (J.r.y - 0.5) * 0.3 * pres - crack * 0.3;
  }
  dn += T1 * tn.x + B * tn.y + T2 * tn.z;
  h += d2.w * 0.12;
  ao *= 1.0 - 0.22 * smoothstep(0.1, -0.8, d2.w * 0.7 + gr * 0.6);
  c *= 1.0 - 0.08 * smoothstep(0.2, -0.8, gr);

  // lamination inside softer beds
  if (fwb < 0.06) {
    let lk = cut * smoothstep(0.35, 0.8, fract(L1.y * 3.7) * 0.6 + L2.y * 0.6) * (0.6 + 0.6 * saturate(C.c.w + 0.5));
    let lmk = matGKf(matGN(vec3f(g.x * 0.08, sig, g.z * 0.08), 0.8), fwb, 0.8);
    ${ref ? 'let lm2 = matGKf(matGN(vec3f(g.x * 0.1, sig + 4.0, g.z * 0.1), 0.15), fwb, 0.15);' : 'let lm2 = vec4f(0.0, matGTri(sig * 31.0 + lmk.x * 0.4) * matGK(fwb, 0.03) * 0.7, 0.0, 0.0);'}
    c *= 1.0 + lk * (lmk.x * 0.10 + lmk.y * 0.16 + lmk.z * 0.12 + lm2.y * 0.10);
    dn += B * (lmk.z * 0.5 + lm2.y * 0.4) * lk * cut;
  }
  ${
    tex
      ? `
  // sampled fracture detail on one projection per pixel
  let tk = saturate(1.6 - px * 8.0);
  if (tk > 0.0) {
    let gn_ = vec3f(dot(m.qn, T1), nB, dot(m.qn, T2)); let ab = abs(gn_) + vec3f(gr * 0.25, 0.0, -gr * 0.25);
    var uv = g.zy; var U = T2; var V = B; if (ab.y > ab.x && ab.y > ab.z) { uv = g.xz; U = T1; V = T2; } else if (ab.z > ab.x) { uv = g.xy; U = T1; }
    let S = matGTile(0, uv, m, C.b.x, 1.0);
    c *= mix(vec3f(1.0), S.col, tk); dn -= (U * S.g.x + V * S.g.y) * 0.55 * tk * amp; h = mix(h, S.h, 0.6 * tk);
    ao *= 1.0 - 0.25 * tk * smoothstep(0.5, 0.2, S.h);
  } else { dn += (T1 * d1.y + B * d1.z + T2 * d2.z) * 0.22 * (1.0 - lf * 0.6) * amp; }`
      : `
  // creased grain: faceted micro relief from the folded volume
  dn += (T1 * d2.z * sign(d1.x) + B * d1.z + T2 * d2.y * sign(d1.y + 0.1)) * 0.22 * amp;`
  }

  // fresh breaks
  let fresh = max(saturate(fresh0), smoothstep(0.55, 0.7, C.b.w * 0.5 + C.c.x * 0.35 + (L2.y - 0.5) * 0.5 + gr * 0.3 + m.edge * 0.4) * 0.7 * cut);
  let old = saturate(age * 1.4 + max(-m.vary, 0.0)) * (1.0 - fresh);
  c = mix(c, base * vec3f(1.30, 1.29, 1.27) * (0.5 + 0.5 * c / max(base, vec3f(0.01))), fresh * (1.0 - step(0.99, fresh0)) * 0.85);

  // runoff: dark water stains and iron streaks hanging below source beds
  let vert = 1.0 - smoothstep(0.45, 0.8, abs(m.n.y + 0.1) );
  if (vert > 0.01) {
    let k1 = matGK(px, 1.25);
    let pw = q + vec3f(C.c.x * 0.25 + d2.x * per * 0.004, 0.0, C.c.y * 0.25);
    let s2 = matGKf(matGNa(pw, vec3f(36.0, 320.0, 36.0)), px, 36.0);
    var s1 = vec4f(0.0); if (k1 > 0.0) { s1 = matGKf(matGNa(pw + 7.0, vec3f(5.0, 70.0, 5.0)), px, 5.0); }
    var s3 = C.a * 0.6; if (px > 0.4) { s3 = mix(s3, matGKf(matGNa(q + 3.0, vec3f(400.0, 3000.0, 400.0)), px, 400.0), saturate(px - 0.4)); }
    // hanging below the top of each 9 m bed
    let src = smoothstep(0.45, 0.7, fract(L1.y * 4.31 + 0.2));
    let hang = mix(0.5, src * smoothstep(0.1 + 0.3 * saturate(s2.y + 0.5), 1.0, L1.z), saturate(1.2 - fwb / 3.0));
    let drive = s1.x * 0.55 + s1.y * 0.35 + s2.x * 0.6 + s2.y * 0.4 + s3.y * 0.5 + (hang - 0.3) * 0.8 + runoff * 1.2 + (1.0 - m.ao) * 0.6;
    let soft = 0.18 + far * 0.4;
    let stain = smoothstep(0.05 - soft, 0.05 + soft, drive) * vert * old;
    c *= mix(vec3f(1.0), vec3f(0.55, 0.57, 0.61), stain * 0.85);
    let ironz = smoothstep(0.15, 0.7, C.a.w * 0.6 + C.b.z * 0.5 + s2.y * 0.5 + (L0.y - 0.6) * 1.5 + m.rust * 2.0 - 0.2);
    let iron = saturate(smoothstep(0.0, 0.7, s1.y * 0.7 + s1.z * 0.3 + s2.z * 0.5 + hang * 0.6) ) * ironz * vert * (0.4 + 0.6 * old) ;
    c *= mix(vec3f(1.0), vec3f(1.10, 0.90, 0.70), saturate(iron * (0.7 + m.rust)));
    h -= stain * 0.08;
  }
  c *= mix(vec3f(1.0), vec3f(1.06, 0.95, 0.84), m.rust * (1.0 - vert) * saturate(0.5 + C.c.x + gr * 0.5) * 0.6);

  // lichen: crusts on old, exposed, upward faces
  let up = m.n.y;
  let licN = C.c.w * 0.5 + C.b.y * -0.4 + gr * 0.6 + d2.w * 0.4 + (up - 0.3) * 0.8 + (m.ao - 0.8) * 0.5;
  let lk2 = saturate(old * 1.1) * (1.0 - saturate(m.wet * 2.0)) * (1.0 - m.wear);
  let lsoft = 0.08 + 0.4 * saturate(px);
  var lic = smoothstep(0.55 - lsoft, 0.55 + lsoft, licN) * lk2;
  let bl = max(matL(base), 0.02);
  var lc = bl * mix(vec3f(0.62, 0.64, 0.56), vec3f(1.12, 1.16, 0.98), smoothstep(-0.3, 0.4, C.b.x + d1.w * 0.4 + C.c.z * 0.4));
  lc = mix(lc, bl * vec3f(1.35, 1.02, 0.62), smoothstep(0.75, 0.95, d2.z + C.c.y * 0.6) * 0.6 * (1.0 - far));
  c = mix(c, lc * (1.0 + gr * 0.15), lic * 0.65);
  // grime in recesses
  c *= mix(0.82, 1.0, saturate(m.ao * 1.2)) * 1.0;
  o.c = c; o.g = -dn; o.ao = ao; o.h = saturate(h + tone * 0.5 + C.c.x * 0.25);
  o.r = clamp(mix(0.74, 0.85, saturate(old)) + gr * 0.04 + lic * 0.1 - m.wear * 0.25, 0.5, 1.0);
  o.por = 0.85; o.sh = 1.0; o.fz = 0.0; o.wr = 0.0; o.coat = 0.0; o.veg = 0.0;
  return o;
}

// ---------------- loose stone and cover
// procedural 2D aggregate: 4 neighbours, highest stone wins. (h, id, gx, gy)
fn matGAgg(p: vec2f, rnd: f32, dens: f32, fw: f32, s: i32) -> vec4f {
  let b = floor(p - 0.5); var best = vec4f(0.0, 0.5, 0.0, 0.0);
  for (var k = 0; k < 4; k++) {
    let c = b + vec2f(f32(k & 1), f32(k >> 1)); let hs = matGU(vec3i(vec2i(c), s)); let r = matGV4(hs); let r2 = matGV4(hs * 2654435761u + 1013904223u);
    if (r2.w > dens) { continue; }
    let d = p - (c + 0.3 + 0.4 * r.xy);
    let an = (r.z - 0.5) * 6.28; let ax = vec2f(cos(an), sin(an)); let R = 0.55 + 0.3 * r.w;
    var l = vec2f(dot(d, ax), dot(d, vec2f(-ax.y, ax.x)) * (1.1 + 0.5 * r2.z)) / R;
    let al = abs(l); let poly = max(max(al.x, al.y), (al.x + al.y) * (0.72 + 0.15 * r2.x));
    let dist = mix(poly, length(l), rnd);
    let top = 0.5 + 0.5 * r2.y; let tilt = (r2.xy - 0.5) * 1.3 * (1.0 - rnd);
    let side = (1.0 - dist) / mix(0.4, 1.0, rnd);
    let topH = top + dot(d, tilt) * 0.6;
    let hh = min(topH - rnd * dist * dist * 0.8, side * 1.2);
    if (hh > best.x) {
      let outd = l / max(length(l), 1e-3); let ow = ax * outd.x + vec2f(-ax.y, ax.x) * outd.y;
      let onSide = select(0.0, 1.0, side * 1.2 < topH);
      let gg = mix(tilt * 0.8, -ow * 1.3, max(onSide, rnd * dist));
      best = vec4f(hh, fract(r.x * 7.1 + r2.z * 3.3), gg);
    }
  }
  return best;
}
struct matGD { col: vec3f, g: vec3f, h: f32, aux: f32, k: f32, v: f32 };

// detail for family kind: 0 aggregate, 1 soil, 2 litter, 3 grass. size in metres (stone or clump)
fn matGDet(m: MatIn, C: matGCtx, kind: i32, size: f32, rnd: f32) -> matGD {
  var D = matGD(vec3f(1.0), vec3f(0.0), 0.5, 0.5, 0.0, 0.0);
  let F = matGFace(m, C.q, C.c.z * 0.3, 0.25);
  ${
    tex
      ? `
  var t = 1; var sc = size / 0.045; var reach = 1.6;
  if (kind == 1) { t = 2; sc = size / 0.05; reach = 1.5; } else if (kind == 2) { t = 3; sc = size / 0.03; reach = 0.8; } else if (kind == 3) { t = 4; sc = size / 0.25; reach = 1.6; }
  reach *= sc;
  let k = saturate((reach / m.px - 12.0) / 16.0);
  if (k <= 0.0) { return D; }
  let S = matGTile(t, F.uv, m, C.c.x * 0.6 + C.b.x * 0.5, sc);
  let kr = select(1.0, 1.0 - rnd * 0.5, kind == 0);
  D.col = mix(vec3f(1.0), S.col, k * mix(1.0, 0.8, rnd * f32(kind == 0))); D.g = (F.u * S.g.x + F.v * S.g.y) * k * kr;
  D.h = mix(0.5, S.h, k); D.aux = mix(0.5, S.aux, k); D.k = k; D.v = S.v * k;
  `
      : `
  let uvr = matRot(F.uv);
  if (kind == 0) {
    let k = saturate(size / m.px / 2.2 - 0.4); if (k <= 0.0) { return D; }
    let wn = matGN(C.q, size * 24.0).xy; let A = matGAgg(uvr / size + wn * 0.35, rnd, 1.0, m.px / size, 3);
    let h = saturate(A.x);
    let c = (0.75 + 0.5 * A.y) * mix(0.5, 1.12, smoothstep(0.0, 0.6, h)) * (1.0 + wn.x * 0.08);
    D.col = vec3f(mix(1.0, c, k * (1.0 - rnd * 0.3)));
    let g = vec2f(0.8 * A.z + 0.6 * A.w, -0.6 * A.z + 0.8 * A.w);
    D.g = (F.u * g.x + F.v * g.y) * 0.8 * k; D.h = mix(0.5, h, k); D.aux = mix(0.5, fract(A.y * 5.3), k); D.k = k;
  } else {
    let k = saturate(size / m.px / 2.5 - 0.5); if (k <= 0.0) { return D; }
    let n1 = matN2d(uvr / size); let n2 = matN2d(F.uv / (size * 0.37) + 7.0);
    let k2 = saturate(size * 0.37 / m.px / 2.0 - 0.5);
    var val = (n1.x - 0.5) * 1.6 + (n2.x - 0.5) * 1.2 * k2;
    var g = vec2f(0.8 * n1.y + 0.6 * n1.z, -0.6 * n1.y + 0.8 * n1.z) * 0.35 + n2.yz * 0.3 * k2;
    D.aux = 0.5 + (n1.x - 0.5) * k;
    if (kind == 2) { // crossed fibres
      let f1 = matN2(vec2f(uvr.x / (size * 0.8), uvr.y / (size * 0.18))) - 0.5; let f2 = matN2(vec2f(F.uv.x / (size * 0.18), F.uv.y / (size * 0.8)) + 3.0) - 0.5;
      val = val * 0.6 + max(f1, f2) * 1.6 - 0.25; g += vec2f(f1, f2) * 0.6;
      D.col = mix(vec3f(1.0), vec3f(1.05, 1.02, 0.98) * (1.0 + val * 0.55), k);
    } else if (kind == 3) {
      let tn = matGN(C.q + 2.0, size * 14.0); let f1 = matN2(vec2f(uvr.x / (size * 0.6), uvr.y / (size * 0.2)) + tn.xy) - 0.5;
      val = val * 0.6 + tn.w * 0.5 * matGK(m.px, size * 1.5) + f1 * 0.9 * k2; g = g * 0.7 + vec2f(f1, tn.x * 0.3) * 0.4;
      D.col = mix(vec3f(1.0), vec3f(1.0 + val * 0.6), k);
    } else {
      D.col = mix(vec3f(1.0), vec3f(1.0 + val * 0.35), k);
      let ks = saturate(size / m.px / 5.0 - 0.5);
      if (ks > 0.0) { let A = matGAgg(uvr / (size * 1.6), rnd, 0.3, 0.05, 5); let on = smoothstep(0.1, 0.3, A.x) * ks;
        D.col *= mix(vec3f(1.0), vec3f(1.25, 1.38, 1.55) * (0.75 + 0.5 * A.y), on); val += A.x * 0.6; D.aux += on * 0.5;
        g += vec2f(0.8 * A.z + 0.6 * A.w, -0.6 * A.z + 0.8 * A.w) * 0.6 * on; }
    }
    D.g = (F.u * g.x + F.v * g.y) * k; D.h = saturate(0.5 + val * 0.5 * k); D.k = k;
  }`
  }
  return D;
}

// meso relief around the pixel footprint, shared by all cover
fn matGMeso(m: MatIn, C: matGCtx) -> vec4f {
  let lv = log2(max(m.px, 0.001) * 80.0) / 2.0; let li = floor(lv); let lf = lv - li; let per = exp2(li * 2.0);
  let r = matGRot * C.q; let a = matGN(r + 4.1, per); let b = matGN(r.zyx + 2.3, per * 4.0);
  let w = a.x * (1.0 - lf) * 0.7 + b.y * 0.7 + b.z * 0.5;
  return vec4f(a.y * (1.0 - lf) + b.z * 0.8, w, a.z * (1.0 - lf) + b.x * 0.5, b.w + a.w * (1.0 - lf) * 0.6);
}

fn matGLoose(id: u32, m: MatIn, C: matGCtx, base: vec3f, M: vec4f, moist: f32) -> matGO {
  var o = matGO(base, 0.92, vec3f(0.0), 1.0, 0.5, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0);
  var kind = 0; var size = 0.045; var rnd = 0.0; var depth = 1.0; var macroA = 0.1; var bump = 0.2;
  var c = base;
  switch (id) {
    case MAT_scree: { size = ${tex ? '0.075' : '0.12'}; depth = 0.8; bump = 0.3; }
    case MAT_ballast: { size = ${tex ? '0.036' : '0.06'}; depth = 1.2; macroA = 0.06; bump = 0.08; }
    case MAT_gravel: { size = ${tex ? '0.035' : '0.06'}; rnd = 0.6; depth = 0.9; }
    case MAT_cinder: { size = ${tex ? '0.02' : '0.04'}; rnd = 0.3; depth = 0.9; bump = 0.12; }
    case MAT_soil: { size = 0.05; kind = 1; rnd = 0.5; depth = 0.6; bump = 0.22; }
    case MAT_burn: { size = 0.06; kind = 1; rnd = 0.3; depth = 0.6; bump = 0.22; }
    case MAT_litter: { size = ${tex ? '0.03' : '0.06'}; kind = 2; depth = 0.6; bump = 0.14; }
    case MAT_meadow: { size = ${tex ? '0.25' : '0.16'}; kind = 3; depth = 0.8; bump = 0.2; macroA = 0.14; }
    case MAT_moss: { size = ${tex ? '0.07' : '0.05'}; kind = 3; depth = 0.6; bump = 0.3; }
    default: { kind = -1; }
  }
  let shadeSide = dot(m.n.xz, -normalize(frame.sunDir.xz + 1e-4));
  var D = matGD(vec3f(1.0), vec3f(0.0), 0.5, 0.5, 0.0, 0.0);
  if (kind >= 0) { D = matGDet(m, C, kind, size, rnd); }
  // a coarser layer keeps mid-range structure
  let graze = mix(0.45, 1.0, smoothstep(0.0, 0.6, dot(m.n, frame.sunDir.xyz)));
  var tone = C.a.x * macroA + C.b.y * macroA + C.c.y * 0.13 + C.c.w * 0.08 + M.y * (0.15 - 0.06 * D.k);
  D.g *= mix(graze, 1.0, select(0.3, 0.6, kind == 0)) * select(0.7, 1.0, kind == 0);
  var g = D.g * (1.0 - 0.6 * m.wear) - vec3f(M.x, 0.0, M.z) * bump * 0.6 * graze * (1.0 - 0.6 * D.k);
  var h = D.h + C.c.w * 0.15 + M.w * 0.1;
  var col = D.col;
  switch (id) {
    case MAT_scree: {
      // sorting into streaks and scattered larger blocks
      let fl = matGKf(matGNa(C.q, vec3f(8.0, 40.0, 8.0)), m.px, 8.0);
      tone += fl.y * 0.12;
      c *= mix(vec3f(1.0) + vec3f(-0.03, 0.0, 0.04), vec3f(1.06, 1.0, 0.93), saturate(0.4 + C.b.x * 0.6 + C.a.z * 0.4));
      if (m.px < 0.06) { let F = matGFace(m, C.q, 0.0, 0.25); let k = saturate(0.3 / m.px / 2.5 - 0.5);
        let A = matGAgg(matRot(F.uv) / 0.3 + M.xz * 0.08, 0.15, 0.1 + 0.3 * saturate(C.c.x + 0.2 + m.vary), 0.05, 9); let on = smoothstep(0.2, 0.3, A.x) * k;
        let ag = vec2f(0.8 * A.z + 0.6 * A.w, -0.6 * A.z + 0.8 * A.w);
        col = mix(col, vec3f(0.95 + 0.4 * A.y) * mix(vec3f(1.0), col, 0.5), on); g = mix(g, g * 0.3 + (F.u * ag.x + F.v * ag.y) * 0.4, on); h = mix(h, 0.6 + A.x * 0.4, on); }
      c *= mix(vec3f(1.0), vec3f(0.86, 0.88, 0.80), saturate(m.age - 0.4 - m.vary) * saturate(C.c.z + 0.6));
      o.r = 0.8;
    }
    case MAT_ballast: {
      // default fouling grows with age; ext.x = 1 lays it out across a framed track (q.z = lateral metres)
      var oil = m.oil; var rust = m.rust; var foul = saturate(m.age - 0.2) * 0.5 + m.soot;
      var auto_f = saturate(0.25 + C.c.x * 0.6 + C.b.z * 0.3) * m.age;
      if (m.ext.x > 0.5 && m.framed > 0.5) { let lat = abs(m.q.z);
        oil = max(oil, (1.0 - smoothstep(0.2, 0.6, lat + C.c.y * 0.3)) * 0.8); rust = max(rust, 1.0 - smoothstep(0.05, 0.4, abs(lat - 0.75) + C.c.z * 0.15)); foul += (1.0 - smoothstep(0.8, 2.0, lat)) * 0.4; auto_f *= 0.5; }
      let nzf = C.c.z * 0.6 + M.w * 0.6 + (D.aux - 0.5) * 0.8;
      let f = matGMask(nzf * 0.7 - (h - 0.5) * 2.2, foul, 0.35);
      c *= mix(vec3f(1.0), vec3f(0.50, 0.48, 0.47), f * 0.8);
      let ru = matGMask(C.c.w * 0.5 + M.x * 0.5 + (D.aux - 0.5), max(rust, auto_f * 0.5) * 0.8, 0.4);
      c *= mix(vec3f(1.0), vec3f(1.12, 0.86, 0.68), ru * 0.8);
      let ol = matGMask(C.c.z * 0.8 + M.w * 0.5 + (h - 0.5) * 0.8, max(oil, auto_f * 0.25), 0.25);
      c *= mix(vec3f(1.0), vec3f(0.42, 0.39, 0.36), ol);
      o.r = mix(0.78, 0.72, ol); o.coat = ol * 0.3;
      // individual cinders
      c *= mix(1.0, 0.45, step(0.93, D.aux) * D.k);
    }
    case MAT_gravel: { c *= 1.0 + (D.aux - 0.5) * 0.5 + C.c.x * 0.08; c *= mix(vec3f(1.0), vec3f(1.08, 1.0, 0.92), fract(D.aux * 3.1)); o.r = 0.8; }
    case MAT_cinder: { c *= mix(vec3f(1.0), vec3f(1.35, 0.95, 0.8), smoothstep(0.6, 0.9, D.aux + C.c.x * 0.2) * D.k + 0.1); o.r = 0.9; }
    case MAT_soil: { c *= 1.0 - 0.12 * saturate(moist + (1.0 - m.ao)) ; c *= mix(0.95, 1.15, m.wear); col = mix(col, vec3f(1.0), m.wear * 0.5); o.r = 0.95 - m.wear * 0.15; }
    case MAT_litter: {
      // fresh golden fall in drifts over old brown duff; vary > 0 more larch, < 0 dark spruce
      let fr = saturate(0.45 + C.c.x * 0.7 + C.b.x * 0.4 + M.y * 0.4 + (D.aux - 0.5) * 0.6 + m.vary * 0.7 - (1.0 - m.ao) * 0.3);
      c *= mix(vec3f(0.78, 0.82, 0.92), vec3f(1.25, 1.19, 1.06), fr); o.r = 0.95; o.veg = 0.25;
    }
    case MAT_meadow: {
      let mo = moist * 0.8 + C.a.y * 0.5 + C.b.x * 0.45 + C.c.z * 0.3 + shadeSide * 0.5 - m.vary * 0.8 + (1.0 - m.ao) * 0.8;
      let gk = smoothstep(-0.4, 0.8, mo + M.y * 0.3);
      c *= mix(vec3f(1.10, 1.06, 1.02), vec3f(0.72, 0.86, 0.84), gk);
      let heath = smoothstep(0.45, 0.8, C.b.z * 0.7 + C.c.x * 0.6 + M.w * 0.5 + C.a.w * 0.3) * (1.0 - m.wear);
      c = mix(c, c * vec3f(0.78, 0.62, 0.68), heath * 0.6);
      c = mix(c, mix(c, MATC_soil * 1.2, 0.5), m.wear * 0.7);
      o.r = 0.95; o.veg = 1.0 - 0.6 * m.wear;
    }
    case MAT_moss: { c *= mix(vec3f(0.85, 0.9, 0.95), vec3f(1.25, 1.1, 1.0), saturate(0.45 + C.c.x * 0.8 + M.y * 0.5 + m.vary)); o.r = 1.0; o.veg = 0.17; o.por = 0.6; }
    case MAT_burn: {
      // grey ash lies in patches over char; scorched brown margins
      let ash = matGMask(C.c.x * 0.7 + M.w * 0.7 + M.y * 0.4 - (h - 0.5) * 1.5 - (D.aux - 0.5), 0.3 + m.vary * 0.3, 0.3);
      c *= mix(vec3f(0.8, 0.8, 0.82), vec3f(2.1, 2.1, 2.05), ash);
      c *= mix(vec3f(1.0), vec3f(1.25, 1.0, 0.8), smoothstep(0.4, 0.9, C.b.z + M.x * 0.5) * 0.6); o.r = 0.95;
    }
    default: { // snow
      tone *= 0.15; col = vec3f(1.0) + vec3f(-0.02, 0.0, 0.02) * M.w; g = -vec3f(M.x, 0.0, M.z * 0.6) * 0.12 * (1.0 - 0.5 * m.wear);
      if (m.px < 0.05) { let F = matGFace(m, C.q, 0.0, 0.25); let s1 = matN2d(matRot(F.uv) * vec2f(3.0, 8.0)); let k = saturate(0.12 / m.px / 2.0 - 0.5) * (1.0 + m.vary);
        g += vec3f(0.8 * s1.y, 0.0, 2.0 * s1.z) * 0.05 * k; }
      o.r = 0.74; o.wr = 0.35; o.fz = 0.2; o.por = 0.25; depth = 0.1;
      c *= mix(vec3f(1.0), vec3f(0.85, 0.83, 0.8), saturate(m.age - 0.6) * saturate(0.5 + C.c.x));
    }
  }
  o.c = max(c * col * (1.0 + tone), vec3f(0.0)); o.g = g; o.h = saturate(h);
  let lw = saturate(1.0 - h * 1.3) ;
  let occ = lw * depth;
  if (kind == 0 && id != MAT_scree) { tone += m.vary * 0.25; }
  if (id == MAT_soil) { c *= vec3f(1.0 + 0.25 * m.vary); }
  // unresolved gaps keep their mean occlusion so that brightness holds with distance
  let near_k = D.k; let meanOcc = 0.3 * depth;
  o.ao = 1.0 - 0.6 * mix(meanOcc, saturate(occ * 1.3), near_k);
  let gl = saturate(dot(m.n, frame.sunDir.xyz) * 2.5);
  // only granular stone keeps unresolved gap shadow; the loose-layer kernel accounts for it on cover
  let keep = select(0.0, 1.0, kind == 0);
  o.sh = 1.0 - 0.5 * mix(meanOcc * (1.2 - gl) * keep, saturate(occ * (1.2 - gl) - 0.05), near_k) * mix(0.6, 1.0, keep);
  
  return o;
}

// frost settles on exposed tops of upward faces
fn matGFrostK(m: MatIn, h: f32, nz: f32, k: f32) -> f32 {
  let up = smoothstep(0.1, 0.75, m.n.y) * smoothstep(0.25, 0.8, m.ao);
  let c = saturate(k) * up; let far = saturate(m.px * 3.0);
  return saturate(c * (1.0 + (1.0 - far) * ((h - 0.5) * 2.0 + nz * 0.35)));
}
// thin ice layer over the ground (adding formula)
fn matGHoar(c: vec3f, k: f32) -> vec3f { let R = 0.3 * k; let T = 1.0 - R; return R * vec3f(0.97, 1.0, 1.04) + T * T * c / (1.0 - R * c); }
fn matGFinish(o: matGO, m: MatIn, C: matGCtx, frost: f32, ownSoot: bool) -> Surf {
  var s = surf(o.c, o.r, 0.0, m.n);
  s.sky = m.sky; s.n = matBump(m, o.g); s.ao = m.ao * o.ao; s.fuzz = o.fz; s.wrap = o.wr; s.shade = o.sh; s.tang = m.ax;
  if (o.coat > 0.0) { s.coat = o.coat; s.coatR = 0.3; }
  s.f0 = vec3f(mix(0.028, 0.012, saturate(o.veg * 4.0))); s.veg = o.veg;
  if (!ownSoot) {
    if (m.soot > 0.0) { let k = matGMask(C.c.x * 0.6 + C.b.y * 0.4 - (o.h - 0.5) * 1.5, m.soot * (0.5 + 0.5 * saturate(m.n.y + 0.3)), 0.4); s = matSoot(s, k * 0.7); }
    if (m.oil > 0.0) { s = matOil(s, m.oil * 0.7); }
  }
  if (m.wet > 0.0) {
    // capillary edge: broken, wicking up into hollows
    let e = 4.0 * saturate(m.wet) * (1.0 - saturate(m.wet));
    let w = saturate(m.wet * 1.0 + (C.c.x * 0.35 + C.c.w * 0.3 + (0.5 - o.h) * 1.2) * e);
    let wk = smoothstep(0.2, 0.55, w);
    s.albedo = matWetCol(s.albedo, (wk * 0.6 + w * 0.4) * o.por);
    s.albedo *= mix(vec3f(1.0), vec3f(0.9, 0.94, 0.86), wk * min(o.por, 1.0));
    let film = smoothstep(0.45, 0.95, w) * saturate(o.por * 1.2) * (1.0 - o.wr) * (1.0 - o.veg);
    let gloss = 1.0 - 0.7 * saturate(o.veg * 4.0);
    s.rough = mix(s.rough, mix(0.7, 0.35, gloss), wk * o.por * 0.8);
    let filmFar = saturate(m.px * 8.0); s.coat = max(s.coat, film * (0.7 - 0.35 * filmFar) * gloss); s.coatR = mix(0.45, 0.24 + 0.14 * filmFar, film); s.f0 = max(s.f0, vec3f(0.03 * wk)); s.fuzz *= 1.0 - wk * 0.7;
  }
  if (frost > 0.0) {
    let k = matGFrostK(m, o.h, C.c.y + C.b.x * 0.5, frost);
    s.albedo = matGHoar(s.albedo, k); s.veg *= 1.0 - 0.6 * k;
    s.rough = mix(s.rough, 0.74, k); s.fuzz = max(s.fuzz, k * 0.4); s.coat *= 1.0 - k; s.shade = mix(s.shade, 1.0, k * 0.5);
  }
  return s;
}
// frost over any surface
fn matFrost(s: Surf, m: MatIn, k: f32) -> Surf {
  if (k <= 0.0) { return s; } var o = s; let n = matGN(matGRot * m.q, 3.0);
  let f = matGFrostK(m, 0.5 + n.z * 0.2 * matGK(m.px, 0.2), n.x, k);
  o.albedo = matGHoar(s.albedo, f); o.rough = mix(s.rough, 0.55, f); o.fuzz = max(s.fuzz, f * 0.4); o.coat *= 1.0 - f; o.trans *= 1.0 - f * 0.6; return o;
}

fn matGOne(id: u32, m: MatIn, C: matGCtx, sig: f32, runoff: f32) -> matGO {
  let base = matCol(id, m) * matGGain(id); var o: matGO;
  if (id == MAT_rock || id == MAT_rockFresh) {
    let fr = select(clamp(m.vary, 0.0, 0.98), 1.0, id == MAT_rockFresh);
    let frsh = max(fr, (1.0 - smoothstep(0.0, 0.3, m.age)) * 0.9);
    o = matGRock(m, C, base, sig, frsh, runoff);
    if (id == MAT_rock && dot(m.col, m.col) > 0.0) { o.c /= 1.0 + 0.22 * frsh; }
  } else {
    let M = matGMeso(m, C); o = matGLoose(id, m, C, base, M, runoff + (m.wet * 0.3));
    if (id != MAT_ballast && m.rust > 0.0) { o.c *= mix(vec3f(1.0), vec3f(1.12, 0.86, 0.68), m.rust * saturate(0.6 + C.c.w * 0.5)); }
  }
  return o;
}
fn matLandS(id: u32, m: MatIn) -> Surf {
  let C = matGMake(m); return matGFinish(matGOne(id, m, C, 1e9, 0.0), m, C, m.ext.w, id == MAT_ballast);
}
// Quartzite with explicit bedding. bedUp: bedding normal in q space (0 = default); bedCoord: stratigraphic metres
// across the beds (use matBedCoord for the default); runoff 0..1 extra drainage (gullyAt / flow).
fn matBedCoord(m: MatIn, bedUp: vec3f) -> f32 { return dot(m.q, select(matGBed0, normalize(bedUp + vec3f(0, 1e-6, 0)), dot(bedUp, bedUp) > 0.01)); }
fn matRock(m0: MatIn, bedUp: vec3f, bedCoord: f32, runoff: f32) -> Surf {
  var m = m0; m.ext = vec4f(bedUp, m0.ext.w); let C = matGMake(m);
  return matGFinish(matGOne(MAT_rock, m, C, bedCoord, runoff), m, C, m.ext.w, false);
}
// for the RockSurf hook: keeps the mean of baseAlbedo
fn matRockAt(p: vec3f, n: vec3f, baseAlbedo: vec3f, wet: f32) -> Surf {
  var m = matIn(p, n); m.col = baseAlbedo; m.wet = wet; let C = matGMake(m);
  return matGFinish(matGOne(MAT_rock, m, C, 1e9, 0.0), m, C, 0.0, false);
}

// Ground blend. cover = (rock, soil, grass, litter). extra = (snow, burn, gully, frost).
fn matGroundX(m0: MatIn, cover: vec4f, extra: vec4f) -> Surf {
  var m = m0; let C = matGMake(m); let px = m.px;
  var w = max(cover, vec4f(0.0)); let tot = dot(w, vec4f(1.0)); w = select(vec4f(0, 1, 0, 0), w / max(tot, 1e-4), tot > 1e-3);
  let gul = saturate(extra.z); let burn = saturate(extra.y);
  // gullies scour soil to loose stone and keep grass greener beside them
  let scour = gul * smoothstep(0.97, 0.85, m.n.y);
  let M = matGMeso(m, C);
  let far = smoothstep(1.0, 6.0, px);
  let br = (1.0 - 0.6 * far);
  // vegetation cannot hold on steep faces
  // per-layer heights drive the blend
  var H = vec4f(C.c.x * 0.45 + C.b.y * 0.3 + M.w * 0.35 + C.a.z * 0.3 * far + (0.75 - m.n.y) * 1.0,
                C.c.z * 0.4 - M.w * 0.3 - C.b.y * 0.2,
                C.c.y * 0.45 + M.y * 0.4 + C.b.z * 0.35 + C.a.w * 0.3 * far,
                -C.c.y * 0.35 + M.x * 0.4 - C.c.w * 0.3);
  let lw = clamp(0.05 + px * 0.5, 0.05, 0.4);
  var sc = w + H * 0.35 * br * sqrt(saturate(w * 4.0));
  sc = select(sc, vec4f(-9.0), w <= vec4f(0.001));
  let top = max(max(sc.x, sc.y), max(sc.z, sc.w));
  var k = max(sc - (top - lw * 1.5), vec4f(0.0)); k /= max(dot(k, vec4f(1.0)), 1e-5);
  k = mix(k, w, far * 0.7);
  // loose side: dominant layer carries the detail, colours blend
  let lz = k.yzw; let lsum = lz.x + lz.y + lz.z;
  var lid = MAT_soil; var best = lz.x; if (lz.y > best) { lid = MAT_meadow; best = lz.y; } if (lz.z > best) { lid = MAT_litter; best = lz.z; }
  let ln = lz / max(lsum, 1e-4);
  var lc = ln.x * MATC_soil * matGGain(MAT_soil) + ln.y * MATC_meadow * matGGain(MAT_meadow) + ln.z * MATC_litter * matGGain(MAT_litter);
  let sc2 = matGMask(C.c.w * 0.6 + M.y * 0.6 + C.b.x * 0.4, scour * 0.8, 0.15 + far * 0.5);
  lc = mix(lc, MATC_scree * 0.9 * matGGain(MAT_scree), sc2); if (sc2 > 0.5) { lid = MAT_scree; }
  let bk = matGMask(C.c.y * 0.6 + M.w * 0.6 + C.b.w * 0.4, burn, 0.15 + far * 0.5);
  lc = mix(lc, MATC_burn * matGGain(MAT_burn), bk); if (bk > 0.5) { lid = MAT_burn; }
  var rc = MATC_rock * matGGain(MAT_rock);
  if (dot(m.col, m.col) > 0.0) { let avg = w.x * MATC_rock + w.y * MATC_soil + w.z * MATC_meadow + w.w * MATC_litter; let r = m.col / max(avg, vec3f(0.01)); rc *= r; lc *= r; }
  rc *= m.tint; lc *= m.tint;
  var ml = m; ml.vary = 0.0;
  var o: matGO; let kr = k.x;
  ${
    ref
      ? `o = matGO(vec3f(0.0), 0.0, vec3f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  for (var i = 0; i < 2; i++) { let wt = select(1.0 - kr, kr, i == 0); if (wt < 0.002) { continue; } var L: matGO;
    if (i == 0) { L = matGRock(m, C, rc, 1e9, clamp(m.vary, 0.0, 0.98), gul); } else { L = matGLoose(lid, ml, C, lc, M, gul); }
    o.c += L.c * wt; o.r += L.r * wt; o.g += L.g * wt; o.ao += L.ao * wt; o.h += L.h * wt; o.fz += L.fz * wt; o.wr += L.wr * wt; o.por += L.por * wt; o.sh += L.sh * wt; o.veg += L.veg * wt; }`
      : `// live: shade only the dominant side; the other side enters as its mean
  if (kr > 0.5) { o = matGRock(m, C, rc, 1e9, clamp(m.vary, 0.0, 0.98), gul); let u = (1.0 - kr) * 1.0;
    o.c = mix(o.c, lc * (1.0 + M.y * 0.15), u); o.g *= 1.0 - u; o.veg = ln.y * u; }
  else { o = matGLoose(lid, ml, C, lc, M, gul); o.c = mix(o.c, rc * (1.0 + M.y * 0.15), kr); o.veg = (ln.y + ln.z * 0.25) * (1.0 - kr) * (1.0 - max(sc2, bk)) * (1.0 - 0.6 * m.wear); }`
  }
  // snow fills hollows first and slides off steep faces
  var sn = 0.0;
  if (extra.x > 0.001) {
    let slope = smoothstep(0.45, 0.75, m.n.y + C.b.x * 0.1);
    let cap = saturate(extra.x * (0.25 + 0.75 * slope) + gul * 0.2 * extra.x);
    sn = matGMask((0.55 - o.h) * 1.6 + C.b.z * 0.5 + C.c.x * 0.4 + M.y * 0.4, cap, 0.08 + clamp(px * 0.05, 0.0, 0.5));
    let edge = 1.0 - smoothstep(0.0, 0.6, sn);
    o.c = mix(o.c * (1.0 - 0.15 * edge * step(0.01, sn)), MATC_snow * (0.97 + 0.03 * M.w), sn);
    o.g = mix(o.g, -vec3f(M.x, 0.0, M.z) * 0.08, sn * 0.9); o.ao = mix(o.ao, 1.0, sn * 0.8); o.r = mix(o.r, 0.74, sn); o.wr = mix(o.wr, 0.35, sn); o.fz = mix(o.fz, 0.15, sn); o.sh = mix(o.sh, 1.0, sn); o.por = mix(o.por, 0.2, sn); o.veg *= 1.0 - sn;
  }
  return matGFinish(o, m, C, max(extra.w, m0.ext.w) * (1.0 - sn), false);
}
fn matGround(m: MatIn, cover: vec4f) -> Surf { return matGroundX(m, cover, vec4f(0.0)); }
`;

const STUBS = /*wgsl*/ `
fn matWetBand(above: f32, band: f32) -> f32 { return 1.0 - saturate((above - 0.4 * band) / (1.2 * band)); }
fn matFrost(s: Surf, m: MatIn, k: f32) -> Surf { return s; }
fn matBedCoord(m: MatIn, bedUp: vec3f) -> f32 { return m.q.y; }
fn matRock(m: MatIn, bedUp: vec3f, bedCoord: f32, runoff: f32) -> Surf { return matBase(MAT_rock, m); }
fn matRockAt(p: vec3f, n: vec3f, baseAlbedo: vec3f, wet: f32) -> Surf { var m = matIn(p, n); m.col = baseAlbedo; return matBase(MAT_rock, m); }
fn matGroundX(m: MatIn, c: vec4f, e: vec4f) -> Surf { let t = max(dot(c, vec4f(1.0)), 1e-4); var col = (c.x * MATC_rock + c.y * MATC_soil + c.z * MATC_meadow + c.w * MATC_litter) / t;
  if (t <= 1e-3) { col = MATC_soil; } col = mix(mix(col, MATC_burn, e.y), MATC_snow, e.x); var q = m; if (dot(m.col, m.col) <= 0.0) { q.col = col; } var s = matBase(MAT_soil, q); s.rough = 0.8; return s; }
fn matGround(m: MatIn, cover: vec4f) -> Surf { return matGroundX(m, cover, vec4f(0.0)); }
`;

const MEANS = {
  gravel: { c: [0.24, 0.235, 0.228] },
  litter: { c: [0.155, 0.102, 0.058] },
  snow: { c: [0.87, 0.885, 0.895] },
  rock: { c: [0.205, 0.205, 0.205] },
  rockFresh: { c: [0.29, 0.29, 0.288] },
  scree: { c: [0.205, 0.203, 0.2] },
};
export default {
  name: 'land',
  needs: [],
  means: MEANS,
  genLib: GEN,
  tiles,
  entries: { '*': 'matLandS' },
  flatStubs: STUBS,
  wgsl,
};
