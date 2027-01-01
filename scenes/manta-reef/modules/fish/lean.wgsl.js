export const CORE_WGSL = `
struct CoreOut {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) wpos: vec3f,
  @location(1) @interpolate(perspective, centroid) nrm: vec3f,
  @location(2) @interpolate(perspective, centroid) uh: vec3f,   //
  @location(3) @interpolate(flat) sunV: vec4f,                   //
  @location(4) @interpolate(flat) up: vec4f,                     //
  @location(5) @interpolate(flat) dn: vec3f,
  @location(6) @interpolate(flat) gain: vec4f,
  @location(7) @interpolate(flat) veil: vec4f,
  @location(8) @interpolate(flat) back: vec3f,
};
@vertex fn vsCore(vi: VIn, @builtin(instance_index) ii: u32) -> CoreOut {
  let idx = remap[ii];
  let I = insts[idx];
  let D = deformFish(vi, I);
  let F = fishFrame(I);
  let fl = fishLights[idx];
  var o: CoreOut;
  o.nrm = F.X * D.nrm.x + F.Y * D.nrm.y + F.Z * D.nrm.z;
  o.wpos = I.posSize.xyz + (F.X * D.pos.x + F.Y * D.pos.y + F.Z * D.pos.z) * I.posSize.w - o.nrm * (0.5 * (I.posSize.w / max(I.misc.z, 4.0)));
  o.clip = frame.viewProj * vec4f(o.wpos, 1.0);
  o.uh = vec3f(vi.uv.x, vi.color.xy);
  o.sunV = vec4f(fl.sun.xyz * mix(fl.sun.w, fl.back.w, clamp(0.5 + D.rest.z / 0.6, 0.0, 1.0)), I.anim2.z - 2.0 * floor((I.anim2.z + 0.5) / 2.0));
  o.up = vec4f(fl.up.xyz, I.misc.x);
  o.dn = fl.dn.xyz; o.gain = fl.gain; o.veil = fl.veil; o.back = fl.back.xyz;
  return o;
}
@fragment fn fsCore(i: CoreOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  var N = safeNormalize(i.nrm, vec3f(0.0, 1.0, 0.0));
  if (!front) { N = -N; }
  let b = BodyCoord(clamp(i.uh.x, 0.0, 1.0), clamp(i.uh.z, -1.0, 1.0), abs(clamp(i.uh.y, -1.0, 1.0)), vec3f(0.0));
  let m = speciesMat(u32(round(i.up.w)), b, PART_BODY, vec2f(0.0), i.sunV.w);
  let e = mix(i.dn, i.up.xyz, N.y * 0.5 + 0.5) + i.sunV.xyz * max(dot(N, frame.sunDir.xyz), 0.0);
  return vec4f(applyMedium(lkApply(m.albedo * e / PI, i.gain, i.veil, i.back), i.wpos), 1.0);
}
`;

export function bodyOnlyWGSL(src, sp) {
  const edits = [
    ['let sp = u32(I.misc.x);', `const sp: u32 = ${sp}u;`],
    ['if (I.misc.w > 0.5 && i.shell == 0u)', 'if (false)'],
    ['if (part == PART_BODY && i.shell == 1u)', 'if (false)'],
    ['if (I.misc.w > 0.5 && vi.extra.x == PART_BODY)', 'if (false)'],
    ['if (part == PART_EYE) {', 'if (false) {'],
    ['if (fl.up.w < 0.5) {', 'if (false) {'],
    ['if (part >= PART_CAUDAL) {', 'if (false) {'],
  ];
  let s = src;
  for (const [a, b] of edits) s = s.split(a).join(b);
  return s;
}
