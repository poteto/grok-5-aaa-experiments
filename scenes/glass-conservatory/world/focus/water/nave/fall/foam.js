import { NAVE_SPILLS, NAVE_SPOUT } from '../flow.js';
const f = (v) => (+v).toFixed(4),
  v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;

export function foamSources(basin) {
  if (basin) {
    const s = NAVE_SPOUT,
      l = Math.hypot(s.v0[0], s.v0[2]);
    const o = [s.v0[0] / l, s.v0[2] / l];
    return [{ c: [s.to[0], s.to[2]], ax: [-o[1], o[0]], out: o, hw: 0.03, k: 0.6, reach: 0.08 }];
  }
  return NAVE_SPILLS.map((s) => ({
    c: [s.to[0], s.to[2]],
    ax: s.axis,
    out: s.out,
    hw: s.land / 2 + 0.02,
    k: 0.45 + 0.55 * Math.sqrt(s.flow),
    reach: 0.05 + 0.08 * s.flow,
  }));
}

export function patchFoam(m, K, basin) {
  const ea = 'let ea = smoothstep(0.0, 0.03, th0);';
  if (!m?.wgsl?.includes(ea) || !m.wgsl.includes('fn materialSurface(')) return m;
  const S = foamSources(basin);
  const calls = S.map(
    (s, i) =>
      `  wtrNaveFoam1(wp.xz - ${v2(s.c)}, ${v2(s.ax)}, ${v2(s.out)}, ${f(s.hw)}, ${f(s.k)}, ${f(s.reach)}, ${f(i * 3.7 + 1)}, t, px, &acc);`,
  ).join('\n');
  const code =
    K.wgsl +
    /* wgsl */ `
//
fn wtrNaveFoam1(d0: vec2f, ax: vec2f, o: vec2f, hw: f32, k: f32, reach: f32, sd: f32, t: f32, px: f32, acc: ptr<function, vec3f>) {
  let lim = reach * 3.2 + hw; if (dot(d0, d0) > lim * lim) { return; }
  let along = clamp(dot(d0, ax), -hw, hw);
  let d = d0 - ax * along; let l = length(d) + 1e-4; let dir = d / l;
  let fwd = dot(dir, o);
  //
  let R = reach * (0.75 + 0.5 * fwd) * (0.7 + 0.6 * tnoise(vec2f(along * 9.0 + sd, t * 0.23)));
  //
  let ph = t * 1.6 + sd; let ia = floor(ph); let ib = floor(ph + 0.5); let a = ph - ia; let b = fract(ph + 0.5);
  let tg = vec2f(-dir.y, dir.x);
  let sp = 0.22 * k / (1.0 + l * 6.0);
  let qa = d0 - dir * sp * (a - 0.5) * 0.62; let qb = d0 - dir * sp * (b - 0.5) * 0.62;
  //
  let sa = vec2f(dot(qa, dir) * 0.6, dot(qa, tg) * 1.3); let sb = vec2f(dot(qb, dir) * 0.6, dot(qb, tg) * 1.3);
  let oa = hash22(vec2f(ia, sd)) * 20.0; let ob = hash22(vec2f(ib, sd + 5.0)) * 20.0;
  let A = tnoise4(sa * 5.0 + oa) * 0.6 + tnoise4(sa * 13.0 + oa.yx) * 0.4;
  let B = tnoise4(sb * 5.0 + ob) * 0.6 + tnoise4(sb * 13.0 + ob.yx) * 0.4;
  let w = abs(a * 2.0 - 1.0);
  let n = (mix(A, B, w) - 0.5) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w)) * 1.6;
  let ends = 1.0 - 0.35 * smoothstep(0.5, 1.0, abs(along) / max(hw, 0.01));
  let dens = exp(-l / (R * 0.4)) * k * ends * 1.1;
  let near = 1.0 - smoothstep(0.002, 0.007, px);
  var cov = smoothstep(0.4, 1.1, dens + n.x * 0.9 * saturate(dens * 2.0));
  //
  let lace = smoothstep(0.35, 0.7, n.y + dens * 0.9 - 0.1) * saturate(dens * 3.0) * 0.3;
  cov = max(cov, lace);
  if (near > 0.0 && cov > 0.02) {
    let qq = select(qa + oa, qb + ob, w > 0.5);
    let cl = voronoi(qq * 150.0);
    let bub = smoothstep(cl.z - 0.1, cl.z + 0.2, cov * 1.2) * (0.5 + 0.5 * smoothstep(0.1, 0.6, cl.x));
    cov = mix(cov, bub * 0.8 + cov * 0.3, near * 0.8);
  }
  let fade = 1.0 - smoothstep(lim * 0.7, lim, length(d0));
  let aer = exp(-l / (R * 0.6)) * k * saturate(0.7 + n.z);
  (*acc) = vec3f(max((*acc).x, cov * fade), max((*acc).y, aer * fade), (*acc).z + n.w);
}
fn wtrNaveFoam(c0: vec3f, wp: vec3f, t: f32, amb: vec3f, sun: vec3f) -> vec3f {
  let K = saturate(srfNaveFallK()); if (K <= 0.0) { return c0; }
  let px = distance(F.camPos.xyz, wp) / (F.proj[1][1] * F.viewport.y * 0.5);
  var acc = vec3f(0.0);
${calls}
  if (acc.x + acc.y < 0.003) { return c0; }
  let g = max(1.0 + srfNaveFallD(5), 0.0);
  let sl = sun * F.sunDir.y / PI * 0.14 * max(1.0 + srfNaveFallD(6), 0.0);
  let li = (amb * 0.95 + sl / (1.0 + luma(sl) / (luma(amb) * 5.0 + 0.5))) * vec3f(0.5, 0.52, 0.52);
  let lc = li / (1.0 + luma(li) * 0.08);
  var c = mix(c0, lc * vec3f(0.5, 0.58, 0.58), saturate(acc.y * 0.35 * g) * K);
  return mix(c, lc * (0.75 + 0.3 * saturate(0.5 + acc.z)), saturate(acc.x * 0.4 * g) * K);
}
`;
  m.wgsl = m.wgsl
    .replace('fn materialSurface(', () => code + 'fn materialSurface(')
    .replace(ea, () => 'c = wtrNaveFoam(c, si.wp, t, amb, sun);\n  ' + ea);
  m.noMerge = true;
  return m;
}
