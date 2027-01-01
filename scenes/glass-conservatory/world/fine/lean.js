const HELP = /* wgsl */ `
fn lnFar(wp: vec3f) -> f32 {
  let d = ftQ2().y; if (d <= 0.0) { return 0.0; }
  return smoothstep(d * 0.55, d * 1.5, distance(wp, F.camPos.xyz));
}
fn lnMix(a: Surface, b: Surface, t: f32) -> Surface {
  var s = a;
  s.albedo = mix(a.albedo, b.albedo, t); s.roughness = mix(a.roughness, b.roughness, t);
  s.metalness = mix(a.metalness, b.metalness, t);
  s.specular = mix(a.specular, b.specular, t); s.n = normalize(mix(a.n, b.n, t)); s.ao = mix(a.ao, b.ao, t);
  s.transmission = mix(a.transmission, b.transmission, t); s.emissive = mix(a.emissive, b.emissive, t);
  s.clearcoat = mix(a.clearcoat, b.clearcoat, t); s.clearcoatRough = mix(a.clearcoatRough, b.clearcoatRough, t);
  s.sheen = mix(a.sheen, b.sheen, t);
  s.model = vec4f(mix(a.model.xyz, b.model.xyz, t), select(a.model.w, b.model.w, t > 0.5));
  let ax = select(vec3f(0.0), a.aux.xyz, a.aux.w == 2.0);
  if (a.aux.w == 2.0 || a.aux.w == 0.0) { s.aux = vec4f(ax * (1.0 - t), a.aux.w); }
  return s;
}
`;

const UNDER = /* wgsl */ `
fn lnUnder(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si); let wp = si.wp; let rnd = si.extra.w;
  let A = nz4((wp.xz + vec2f(wp.y * 0.7, -wp.y * 0.6)) * 0.23 + rnd * 3.7);
  var alb = si.col.rgb * (0.82 + 0.36 * rnd) * (0.85 + 0.3 * A.r);
  alb = mix(alb, alb * vec3f(0.95, 1.0, 1.08), fract(rnd * 7.3));
  alb = mix(alb * vec3f(0.8, 0.78, 0.74), alb * 1.08, 0.6);
  let wet = clamp(si.extra.z + (A.r - 0.5) * 0.5 * smoothstep(0.0, 0.3, si.extra.z), 0.0, 1.0);
  alb = mix(alb, wetAlbedo(alb, 0.5), wet * 0.85);
  let W4 = srfNaveFloorWater(wp, vec4f(0.0), 0.0, 1.0);
  alb = mix(alb, mix(alb * vec3f(0.62, 0.58, 0.52), wetAlbedo(alb, 0.5) * 1.25, 0.4), max(W4.x * 0.9 - wet * 0.8, 0.0));
  alb *= mix(0.88, 1.0, W4.x) * (1.0 - 0.25 * W4.y);
  s.albedo = alb * select(vec3f(1.2), vec3f(1.47, 1.44, 1.5), gVary.x < -1003.5);
  s.model = vec4f(saturate((W4.z + 0.45) * 2.5) * W4.x, W4.y, 0.0, 5.0);
  s.roughness = mix(0.7, 0.3, W4.y); s.ao = 0.95 * si.col.a; s.specular = 0.5 * (1.0 - 0.6 * W4.y);
  return s;
}
`;

const mossOf = (lay) => /* wgsl */ `
fn lnMoss(si: SurfaceIn, pool: f32) {
  let p = si.wp.xz; let pbFp = length(fwidth(p)); let fe = max(pbFp * 0.5, 0.001);
  let raw = vec4f(si.uv, gVary.yw); let cut4 = step(vec4f(6.0), raw); let d = raw - cut4 * 8.0;
  let e2 = max(min(d.xz, d.yw), vec2f(0.0)); let edge = min(e2.x, e2.y);
  if (edge >= 0.3 || pbFp <= 0.0) { return; }
  let id = floor(-gVary.x - 4.0); let wing = step(999.5, id); let own = hash11(id * 0.731 + 3.0);
  let cut2 = select(cut4.xz, cut4.yw, d.yw < d.xz); let open = 1.0 - 0.8 * select(cut2.x, cut2.y, e2.y < e2.x);
  let H = srfPaveBMap(p, fe); let brk = (H.b - 0.5) * 2.0; let corner = exp(-max(e2.x, e2.y) / 0.1);
  let kM = max(1.0 + srfPaveBD(0), 0.0); let kR = max(1.0 + srfPaveBD(1), 0.0);
  let run = smoothstep(0.36, 0.52, H.r - 0.05 * wing + (kM - 1.0) * 0.25 + corner * 0.12 + (own - 0.5) * 0.1) * open * step(0.01, kM);
  if (run <= 0.01) { return; }
  let cl = (srfLod(p / 0.8 + 0.4, ${lay}, log2(max(fe / 0.8 * 1024.0, 1.0))).z - 0.5) * 4.0;
  let reach = max(min((0.016 + 0.05 * run) * (1.0 + brk * 0.7) * (1.0 - 0.3 * wing) * kR, 0.4 * min(d.x + d.y, d.z + d.w)), 0.004);
  let mv = 1.0 - (edge - 0.04 * corner) / reach + cl * 0.3 * smoothstep(-0.4, 0.3, 1.0 - edge / reach);
  if (mv <= -1.3) { return; }
  let f = floorFoot(dpdx(p), dpdy(p)); let m = flMoss(p, f); let far = smoothstep(0.0005, 0.0025, f);
  let t = floorCut(mv - mix(0.25, 0.33, far), m, mix(2.2, 1.8, far), 0.03 + fe * 20.0);
  flHand = saturate(t * saturate(run * (1.0 - 0.5 * pool) * 1.3)) * min(clamp(srfPaveBK(), 0.0, 1.5) * (1.0 - 0.8 * heirFitCalm(p)), 1.0) * m.k;
}
`;

export default {
  name: 'lean',
  partial: true,
  gens: [],
  charts: [],
  patch(code, H) {
    let c = code,
      add = '';
    const need = (...n) => n.every((x) => c.includes(`fn ${x}(`));
    if (!need('tnoise')) return code;
    if (c.includes('let hrC = c;') && need('hrGPrev', 'nz4', 'wetAlbedo', 'srfNaveFloorWater', 'srfNaveFloorWet')) {
      const m = /fn hrGPrev\(si: SurfaceIn\) -> Surface \{\s*var s = (srfNaveFloorPrev\d*)\(si\);/.exec(c);
      const lay = /let cl = \(srfLod\(p \/ 0\.8 \+ 0\.4, (\d+),/.exec(c);
      const keep =
        !!lay &&
        c.includes('fn flMoss(p: vec2f, f: f32) -> FtS { return flM; }') &&
        need('srfPaveBMap', 'srfPaveBD', 'srfPaveBK', 'heirFitCalm', 'hash11', 'srfLod');
      if (m && keep) add += mossOf(lay[1]);
      if (m) {
        c = c.replace(
          m[0],
          `fn hrGPrev(si: SurfaceIn) -> Surface {
var s: Surface;
var lnT = 0.0;
if (gVary.x < -3.5 && si.n.y > 0.8 && si.wp.y < 0.2 && si.wp.z > -20.17 && srfNaveFloorWet() >= 1.0) { lnT = ${keep ? 'select(lnFar(si.wp), 1.0, ftSave().y > 0.5)' : 'lnFar(si.wp)'}; }
if (lnT >= 1.0) { s = lnUnder(si);${keep ? ' if (ftSave().y > 0.5) { lnMoss(si, s.model.y); }' : ''} } else { s = ${m[1]}(si);
  if (lnT > 0.0) { let w0 = srfNaveFloorW; s = lnMix(s, lnUnder(si), lnT); srfNaveFloorW = mix(w0, srfNaveFloorW, lnT);${c.includes('var<private> flHand') ? ' flHand *= 1.0 - lnT; flUnder *= 1.0 - lnT;' : ''} } }`,
        );
        add += UNDER;
      }
    }
    if (add)
      c = c
        .replace(/kR > 0\.0 && mid > 0\.0/g, 'kR > 0.0 && mid > 0.0 && lnFar(si.wp) < 1.0')
        .replace(/sh \*= 0\.75 \* mid/g, 'sh *= (1.0 - lnFar(si.wp)) * 0.75 * mid')
        .replace(
          /sh = max\(sh, saturate\(\(hs - H\.z - r\) \* 5\.0\)\);/g,
          'sh = max(sh, saturate((hs - H.z - r) * 5.0) * (1.0 - lnFar(si.wp)));',
        );
    return add ? c + HELP + add : code;
  },
};
