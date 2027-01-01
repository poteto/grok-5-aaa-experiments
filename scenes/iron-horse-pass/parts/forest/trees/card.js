export const CARD_BUILD = (K) => `
fn cdH3(h: u32) -> vec3f { return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
// x: width over height of the sprays an aggregate stands for; y, w: how their light rises upward and outward
fn cdAgg(u: u32) -> vec4f { return vec4f(exp2((f32((u >> 17u) & 15u) - 7.5) / 6.0), (f32((u >> 21u) & 15u) - 8.0) / 7.0, 0.0, (f32(u >> 28u) - 8.0) / 7.0); }
fn cdWood(O: Lit, D: vec3f, V: vec3f) -> Lit {
  var s = cross(O.a.xyz, V); let l = length(s); s = select(s / max(l, 1e-7), vec3f(1.0, 0.0, 0.0), l < 1e-7);
  let mv = motion(O.c.xyz, O.c.xyz + O.v.xyz);
  return Lit(vec4f(O.c.xyz, 1.0), vec4f(s * O.c.w, 0.0), vec4f(O.a.xyz * 1.04, 0.0), vec4u(trPack(D), pack2x16float(mv), 31u, 0u));
}
// crown: offset from the trunk axis over the crown radius (xz), crown radius, nearness to the top
fn cdBuild(O: Lit, D0: vec3f, A0: vec3f, V: vec3f, pxu: f32, lvl: f32, kind: u32, crown: vec4f, spreadK: f32, agg4: vec4f) -> Lit {
  let h0 = trHash(O.k.w & 0x00ffff0fu); let re = cdH3(h0); let re2 = cdH3(trHash(h0 + 1u));
  let fine = agg4.z > 0.5;
  let coarse = saturate(lvl); let larch = kind == 0u;
  let rt = normalize(vec3f(V.z, 0.0, -V.x) + vec3f(1e-5, 0.0, 0.0)); let upv = cross(V, rt);
  let L = frame.sunDir.xyz;
  let len = length(O.a.xyz) + 1e-5;
  let area = 2.0 * len * O.c.w * select(${K[1].toFixed(3)} * mix(1.0, 0.93, saturate((lvl - 0.5) / 2.0)), ${K[0].toFixed(3)}, larch);
  let cov = select(select(0.4, 0.38, kind == 3u), 0.36, larch);
  let rad = sqrt(area / (4.0 * cov)) * select(1.0, select(0.97, mix(0.97, 0.92, saturate(lvl)), larch), fine);
  let side = dot(crown.xy, rt.xz);
  let ax2 = vec2f(dot(O.a.xyz, rt), dot(O.a.xyz, upv));
  let top = crown.w > 0.25 + 0.5 * re2.x && lvl > select(1.5, 0.5, fine);
  let flip = select(-1.0, 1.0, side + (re.x - 0.5) * 0.3 > 0.0);
  let w2 = O.c.w * O.c.w;
  let ex = sqrt((ax2.x * ax2.x + w2) / (ax2.y * ax2.y + w2));
  var asp = clamp(mix(mix(select(1.55, 1.4, larch), ex * 1.15, 0.5), agg4.x, 0.8) * (0.85 + 0.5 * re.z), 0.85, 2.6);
  var tilt = clamp(1.2 * ax2.x * ax2.y / (len * len) * flip, -0.6, 0.6) + (re.y - 0.5) * 0.35;
  if (fine) { asp = clamp(mix(select(1.6, 1.5, larch), agg4.x, 0.4) * (0.85 + 0.45 * re.z), 1.0, 2.3); tilt = tilt * 0.8 + select(-0.18, 0.12, larch); }
  if (top) { asp = 0.68 + 0.25 * re.z; tilt = (re.y - 0.5) * 0.12; }
  let sa = sqrt(asp); let hw = rad * sa; let hh = rad / sa;
  let ct = cos(tilt); let stt = sin(tilt);
  let bx = rt * flip * ct + upv * stt; let by = -rt * flip * stt + upv * ct;
  let sx = bx * hw + V * (re2.y - 0.5) * rad; let sy = by * hh + V * 0.25 * rad;
  let c = O.c.xyz + vec3f(0.0, O.a.w * 0.6 + select(0.0, hh * 0.2, top), 0.0) + V * rad * select(0.2, 0.45, larch);
  // light across the card continues the crown's own turn from sun to shade
  let crownR = max(crown.z, 0.3);
  let Ls = vec3f(L.x, 0.0, L.z) / max(length(L.xz), 1e-3) + vec3f(0.0, 0.25, 0.0);
  let g = tu.look2.x * ${K[5].toFixed(3)};
  let gain = select(${K[3].toFixed(3)}, ${K[2].toFixed(3)}, larch) * select(1.0, select(1.05, 1.22, larch), fine);
  // live cards read a little bluer and greener than the reference conifers
  let D = D0 * gain * select(vec3f(1.0, 1.0, 0.92), select(vec3f(1.0), vec3f(1.0, 1.04, 1.1), fine), larch); let A = A0 * gain * select(vec3f(1.0), vec3f(1.0, 1.04, 1.1), fine && larch);
  let dl = dot(D, vec3f(0.3, 0.6, 0.1)); let al = dot(A, vec3f(0.3, 0.6, 0.1));
  let dshare = dl / (dl + al + 1e-6);
  let own = mix(0.5, 0.15, coarse) / (rad + 1e-4) * select(1.0, 0.5, fine);
  // plus the rise of light measured among the sprays inside this aggregate
  let outward = normalize(vec3f(crown.x, 0.0, crown.y) + vec3f(1e-3, 0.0, 0.0));
  let inner = select(1.0, 0.45, fine);
  let gdir = (Ls * 2.2 / crownR + (L * 0.7 + vec3f(0.0, 0.8, 0.0)) * own) * g * dshare + (vec3f(0.0, 0.25 * g * (1.0 - dshare) * inner + agg4.y * 0.6 * inner, 0.0) + outward * agg4.w * 0.8 * inner) / (rad + 1e-4);
  var fam = select(select(4.0, 8.0, kind == 3u), 0.0, larch) + select(0.0, 12.0, top) + floor(re2.z * 3.999);
  if (fine) { fam = 32.0 + select(4.0, 0.0, larch) + select(0.0, 8.0, top) + floor(re2.z * 3.999); }
  let mip = clamp(log2(128.0 / max(2.0 * rad * pxu, 0.5)) - 1.2, 0.0, 6.0);
  let sg = select(0.8, 1.05, larch) * ${K[4].toFixed(3)} * mix(0.5, 1.0, coarse) * (0.55 + 0.75 * saturate(spreadK)) * select(1.0, 0.95, fine);
  let Lsun = normalize(L + vec3f(0.0, 0.6, 0.0));
  let lv = mix(vec2f(bx.y, -by.y), vec2f(dot(bx, Lsun), -dot(by, Lsun)), dshare);
  let mv = motion(O.c.xyz, O.c.xyz + O.v.xyz);
  return Lit(vec4f(c, 1.0), vec4f(sx, clamp(dot(sx, gdir), -0.9, 0.9)), vec4f(sy, clamp(dot(sy, gdir), -0.9, 0.9)),
    vec4u(trPack(finite3(D + A)), pack2x16float(mv), pack4x8unorm(vec4f(fam / 255.0, mip / 6.0, fract(re.z * 5.13 + re.y), min(sg, 1.5) / 1.5)), pack4x8unorm(vec4f(lv * 0.5 + 0.5, dshare, select(0.0, 1.0, larch)))));
}
`;
export const CARD_DRAW = () => `
@group(1) @binding(3) var trGrain: texture_2d_array<f32>;
struct VO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) sh: f32,
  @location(2) @interpolate(flat) k: vec4u,
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let E = lits[strandList[vi / 4u] >> 5u];
  let cn = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  return VO(frame.viewProj * vec4f(E.c.xyz + E.a.xyz * cn.x + E.v.xyz * cn.y, 1.0), vec2f(cn.x, -cn.y) * 0.5 + 0.5, max(1.0 + E.a.w * cn.x + E.v.w * cn.y, 0.25), E.k);
}
@fragment fn fs(i: VO) -> GOut {
  let col = trUnpack(i.k.x) * i.sh; let mv = unpack2x16float(i.k.y);
  let lay = i.k.z & 255u;
  if (lay == 31u) { return GOut(vec4f(col, 1.0), mv); }
  let gi = unpack4x8unorm(i.k.z); let mip = gi.y * 6.0;
  let fine = lay >= 32u;
  let m = textureSampleLevel(trGrain, sLin, i.uv, select(lay, lay - 8u, fine), mip);
  let n = fract(ign(i.pos.xy) + gi.z * 13.7);
  let crisp = 1.0 - saturate((mip - 2.5) / 3.0);
  let a = select(mix(m.r, smoothstep(0.18, 0.68, m.r), 0.2 + 0.5 * crisp), mix(m.r, smoothstep(0.14, 0.7, m.r), 0.15 + 0.35 * crisp), fine);
  if (a <= n) { discard; }
  let lt = unpack4x8unorm(i.k.w);
  let q = (m.gba - 0.5) * 2.0;
  let z = select(q.x * 2.6 + dot(q.yz, lt.xy * 2.0 - 1.0) * 1.4, q.x * 2.8 + dot(q.yz, lt.xy * 2.0 - 1.0) * 0.8, fine);
  // an aggregate holds lit and shaded sprays: spread its sunlight over them with the mean kept
  let sg = gi.w * 1.5;
  let v = mix(clamp(1.0 + 0.3 * z, 0.45, 1.6), min(exp2(1.4427 * (sg * z - 0.5 * sg * sg)), 2.1) * 1.04, lt.z);
  var c = col * v;
  if (lt.w > 0.5) { c.g *= 1.0 - 0.08 * clamp(1.0 - v, -1.0, 1.0); }
  return GOut(vec4f(min(c, vec3f(200.0)), 1.0), mv);
}
`;
export const STRIP_VERTS = 18;
export const FARTRUNK = (BK, head, tail) => {
  const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(', ')})`;
  return (
    head +
    `
struct VO { @builtin(position) pos: vec4f, @location(0) c: vec3f, @location(1) @interpolate(flat) mv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let C = chunks[tierU.x + ii]; let T = trees[C.x]; let F = tfs[C.x]; let K = C.y;
  let ci = vi % 6u; let seg = vi / 6u + ((44u >> ci) & 1u); let side = f32((50u >> ci) & 1u) * 2.0 - 1.0;
  let ri = select(select(10u, 6u, seg == 1u), select(16u, 0u, seg == 0u), seg == 0u || seg == 3u);
  let R = trunks[K].ring[ri]; let H = trunks[K].h;
  let P0 = T.p.xyz + trXS(T, R.xyz, trShape(T, R.xyz));
  var p = P0; var pp = P0;
  if (F.amb.w > 0.0) { p = P0 + trTrunkMove(T, F.sw0, P0, tu.lod.z); pp = P0 + trTrunkMove(T, F.sw1, P0, tu.lod.w); }
  let R2 = trunks[K].ring[min(ri + 4u, 16u)].xyz - trunks[K].ring[max(ri, 4u) - 4u].xyz;
  let ax = normalize(trX(T, R2) + vec3f(0.0, 1e-4, 0.0));
  let toEye = frame.camPos.xyz - p; let dist = length(toEye); let V = toEye / max(dist, 0.1);
  let sd = normalize(cross(ax, V) + vec3f(1e-4, 0.0, 0.0));
  let r0 = R.w * T.p.w; let r = max(r0, select(0.25 * dist / tu.cam.w, 0.0, ri == 16u && r0 < 0.02));
  let hgt = max(P0.y - T.p.y, 0.0); let hu = saturate((hgt - T.ext.x) / max(T.ext.y - T.ext.x, 0.5));
  let tau = trTau(vec4u(trunks[K].tau[ri / 2u].xy, 0u, 0u), u32(round(T.info.w)) & 7u);
  let L = frame.sunDir.xyz;
  var vis = mix(F.f1.w, F.f0.w, hu);
  if (vis > 0.002) {
    let c2 = smUV(frame.sm1, P0);
    if (max(abs(c2.x - 0.5), abs(c2.y - 0.5)) < 0.49) {
      let ex = select(r0 * 1.5 + 0.25, T.info.y * 0.9, hgt > T.ext.x - T.info.y * 0.25 && T.id.y < 4u);
      vis *= objShadow1(P0 + L * ex) * dynShadow1(P0);
    } else { vis *= T.ext.w; }
  }
  var alb = ${v3(BK[1])};
  if (T.id.y == 0u) { alb = ${v3(BK[0].map((v) => v * 1.08))}; } else if (T.id.y == 2u) { alb = ${v3(BK[2].map((v) => v * 0.9))}; } else if (T.id.y == 3u) { alb = ${v3(BK[3].map((v) => v * 1.08))}; }
  alb = mix(alb, vec3f(0.17, 0.16, 0.15), select(H.y, 1.0, R.y > H.w));
  alb = mix(alb, vec3f(0.025, 0.023, 0.022), max(H.z, f32(T.id.w & 1u))) * (0.85 + 0.3 * T.info.z);
  let n = normalize(V * 0.6 + sd * side * 0.8);
  let am = F.f0.rgb * mix(F.amb.rgb, vec3f(1.0), hu) * T.ext.z * mix(0.55, 1.0, saturate(hgt / 1.5)) * 0.75 * mix(1.0, 0.45, saturate(tau * 0.3));
  let c = alb * (am + frame.sunE.rgb * max(dot(n, L), 0.0) * vis * exp(-tau * 0.8));
  return VO(frame.viewProj * vec4f(p + sd * side * r, 1.0), finite3(c * 0.62), motion(p, pp));
}
@fragment fn fs(i: VO) -> GOut { return GOut(vec4f(i.c, 1.0), i.mv); }
` +
    tail
  );
};
