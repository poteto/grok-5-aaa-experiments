export const KNOBS = [1.06, 1.1, 1, 0.72, 0.08, -0.07, 0.8, 1.2, 0.9, 0.9, 1.2, 0.5, 0, 0.6, 0, 1];

const PETAL = /* wgsl */ `
fn folLilyPetalSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let K0 = folKnob(0); let K1 = folKnob(1);
  let code = si.extra.y - ${(128 + 2 * 3920).toFixed(1)};
  let kind = i32(floor((code + 0.25) * 0.5)); let age = saturate(code - 2.0 * f32(kind));
  let rnd = fract(si.extra.z); let h = fract(rnd * vec2f(13.73, 29.31) + 0.37);
  let q = vec2f(si.uv.x * 2.0 - 1.0, saturate(si.uv.y)); let a = saturate(abs(q.x));
  let fu = (abs(folF.dx.x) + abs(folF.dy.x)) * 2.0;
  let blade = select(1.0, 0.0, kind == 9); let big = select(0.0, 1.0, kind == 2);
  let N4 = tnoise4(vec2f(q.x * 0.5, q.y * 0.8) + h) - 0.5; let nz = N4.r;
  let nV = select(select(7.0, 9.0, kind == 2), 5.0, kind == 1 || kind == 3);
  let f = q.x * nV * (1.2 - 0.35 * q.y) + h.x * 5.0 + nz * 1.2;
  let vf = saturate(1.2 - fu * nV * 2.0) * blade * K0.z;
  let fr = fract(f) - 0.5; let vary = 0.4 + 0.6 * hash12(vec2f(floor(f), h.y * 91.0));
  let vein = (1.0 - smoothstep(0.04, 0.26, abs(fr))) * vf * vary * (1.0 - smoothstep(0.35 + 0.35 * vary, 1.0, q.y));
  let pleat = sin(f * 2.6 + N4.g * 3.0) * vf * smoothstep(0.1, 0.5, q.y);
  let rim = smoothstep(0.6, 1.0, max(q.y, a * 0.95) + nz * 0.3) * blade;
  let bowl = select(0.0, 1.0, kind == 0 || kind == 2);
  let cav = (1.0 - smoothstep(0.0, 0.45 + 0.12 * bowl, q.y + 0.1 * a - 0.12 * vein * big + nz * 0.15)) * blade * K1.w;
  let crease = exp(-q.x * q.x * 40.0) * (1.0 - q.y) * select(0.0, 1.0, kind == 0);
  var alb = max(si.col.rgb, vec3f(0.002));
  let tex = 1.0 + 0.6 * big;
  alb *= (1.0 - vec3f(0.1, 0.32, 0.26) * vein * tex) * (1.0 - 0.1 * crease) * (1.0 + (0.16 * nz + 0.07 * pleat) * tex) * (0.96 + 0.08 * h.y);
  alb = mix(alb, mix(alb, vec3f(luma(alb)), 0.1) * 1.04, rim * 0.5);
  alb *= vec3f(1.0, 1.0 + K1.y, 1.0 - K1.y) * K0.x;
  alb = max(mix(vec3f(luma(alb)), alb, folKnob(3).y + 0.12 * saturate(cav) + select(0.0, 0.05, kind == 0)), vec3f(0.0));
  let old = smoothstep(0.55, 0.95, age) * rim;
  alb = mix(alb, alb * vec3f(0.8, 0.85, 0.7), old * 0.6);
  var g = vec2f(q.x * (0.35 + 0.3 * bowl) + sign(q.x) * crease * 0.4 + fr * 0.4 * vf * vary + pleat * 0.25 * tex, (q.y - 0.4) * 0.35) * blade;
  g += N4.gb * 0.5 * tex * blade;
  g.y += sin(q.y * 11.0 + h.x * 30.0 + q.x * 2.5) * smoothstep(0.45, 1.0, a) * 0.2 * big;
  if (!si.front) { g = -g; alb = mix(alb, vec3f(luma(alb)), 0.08) * select(0.92, 0.62, kind == 1); }
  let mx = max(max(alb.r, alb.g), max(alb.b, 1e-3));
  let thin = mix(0.35, saturate(smoothstep(0.35, 1.0, q.y) * 0.75 + 0.45 * rim + nz * 0.3), blade);
  let T = alb * pow(alb / mx, vec3f(0.3)) * si.extra.w * K0.y * mix(0.25, select(1.8, 1.5, kind == 0), thin) * (1.0 - 0.35 * vein);
  s.n = folBump(si.n, g);
  s.albedo = min(alb * max(1.0 - vec3f(0.3, 0.45, 0.4) * cav, vec3f(0.0)), vec3f(0.85));
  s.transmission = clamp(T * (1.0 - 0.45 * cav), vec3f(1e-3), vec3f(0.6));
  s.transFwd = 0.28;
  s.roughness = clamp(K0.w + (h.x - 0.5) * 0.08 + 0.06 * vein, 0.3, 0.95);
  s.specular = 0.2;
  s.ao = si.col.a * K1.z * (1.0 - 0.25 * saturate(cav));
  s.sheen = K1.x * si.col.a * blade;
  s.model = vec4f(0.0, 0.0, 0.0, 6.0);
  s.aux = vec4f(0.0, 0.0, 0.0, 0.9);
  if (folKnob(3).x > 0.5) { s.albedo = vec3f(0.0); s.transmission = vec3f(1e-3); s.emissive = vec3f(4.0, 0.0, 4.0); }
  return s;
}`;

const LEAF = /* wgsl */ `
fn folLilyLeafSurface(si: SurfaceIn) -> Surface {
  var s = folPrev(si);
  if (s.model.w < 7.5) { return s; }
  let K = folKnob(2); let K3 = folKnob(3);
  let kind = folTag - 3900;
  let q = vec2f(si.uv.x * 2.0 - 1.0, saturate(si.uv.y)); let a = saturate(abs(q.x)); let sx = select(-1.0, 1.0, q.x >= 0.0);
  let fu = (abs(folF.dx.x) + abs(folF.dy.x)) * 2.0; let fv = abs(folF.dx.y) + abs(folF.dy.y);
  let rnd = fract(si.extra.z);
  let live = saturate(s.aux.z); let k = K.z * live;
  let rich = mix(vec3f(1.0), vec3f(0.82, 1.04, 0.86), k) * vec3f(1.0 + K3.z, 1.0, 1.0 - K3.z);
  s.ao *= K3.w;
  var g = vec2f(0.0); var tone = 1.0; var sheen = K.w;
  if (kind == 1) {
    let f = q.x * 9.0 + rnd * 7.0; let fd = saturate(1.2 - fu * 9.0 * 2.5);
    let v = sin(f * 6.2832) * fd;
    g = vec2f(v * 0.08, 0.0); tone = 1.0 + 0.05 * v; sheen *= 1.3;
  } else {
    let n = select(8.0, 6.0, kind == 2);
    let f = q.y * n - a * 2.2 - a * a * 0.6 + rnd * 5.0; let fd = saturate(1.2 - fv * n * 3.0) * smoothstep(0.05, 0.3, a);
    let w = sin(f * 6.2832) * fd;
    g = vec2f(-sx * 0.3, 1.0) * cos(f * 6.2832) * 0.16 * fd; tone = 1.0 + 0.07 * w;
    let rib = (1.0 - smoothstep(0.02, 0.07 + fu, a)) * (1.0 - 0.6 * q.y);
    tone *= 1.0 + 0.2 * rib;
  }
  if (!si.front) { g = -g; }
  let n0 = s.n; s.n = folBump(n0, g * saturate(K.z));
  if (dot(folN, folN) > 0.5) { folN = norm_safe(folN + (s.n - n0)); }
  s.albedo *= rich * K.x * tone * select(1.0, 0.82, !si.front);
  let tl = luma(s.transmission) / max(luma(si.col.rgb), 1e-3);
  s.transmission *= rich * K.y / (1.0 + max(tl - 0.5, 0.0) * 1.2);
  s.aux.x *= sheen;
  folSpec.x *= sheen; folSpec.y *= sheen;
  s.roughness = max(s.roughness, 0.62 * saturate(k));
  return s;
}`;

export function layers() {
  const y0 = (128 + 2 * 3920 - 0.5).toFixed(1),
    y1 = (128 + 2 * 3960).toFixed(1);
  return [
    {
      id: 'LilyPetal',
      prio: 20,
      claim: `mode == 4 && cls == 30 && si.extra.y > ${y0} && si.extra.y < ${y1}`,
      surface: PETAL,
    },
    { id: 'LilyLeaf', prio: 20, claim: 'folTag >= 3900 && folTag < 3920', surface: LEAF },
  ];
}
