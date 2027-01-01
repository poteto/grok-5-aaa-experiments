export function filtCode(src, zone, soft = 0.5) {
  const a = '  var h = mix(min(m.r, hi2 + 0.004), acc.r, 0.8);\n  let wp = G.xy + vec2f(c) * G.z;';
  const b = 'textureStore(dst, c, vec4f(h, acc.g, acc.b, dmask));';
  if (!src.includes(a) || !src.includes(b)) {
    console.warn('tracks: filter splice skipped');
    return src;
  }
  const f = (v) => (+v).toFixed(4);
  return src
    .replace(
      a,
      a +
        `
  let trkO = smoothstep(${f(zone.r * 0.7)}, ${f(Math.max(zone.r, 0.01))}, distance(wp, vec2f(${f(zone.x)}, ${f(zone.z)})));
  let trkH = mix(m.r, acc.r, ${f(soft)});
  let trkD = clamp(max(max(acc.g * 1.5, acc.b * 1.5), smoothstep(0.0015, 0.012, abs(trkH))), 0.0, 1.0);
  if (trkO >= 1.0) { textureStore(dst, c, vec4f(trkH, acc.g, acc.b, trkD)); return; }`,
    )
    .replace(b, 'textureStore(dst, c, vec4f(mix(h, trkH, trkO), acc.g, acc.b, mix(dmask, trkD, trkO)));');
}
