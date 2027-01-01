const EDITS = [
  [
    'float inc = luminance(engineEnvSpecular(vec3(0, 1, 0), 1.0)) * 0.45 + E * (0.07 + 0.1 * vis);',
    'float inc = uFx[6].w > 0.5 ? (0.22 + 0.2 * vis) / max(uFx[9].x > 0.0 ? uFx[9].x : uFx[5].w, 0.05) : luminance(engineEnvSpecular(vec3(0, 1, 0), 1.0)) * 0.45 + E * (0.07 + 0.1 * vis);',
  ],
  [
    'float hs = clamp(H / R, 0.4, 0.7), deep = cap ? 0.32 : hs * 0.8,',
    'float hs = clamp(H / R, 0.4, 0.7), deep = cap ? 0.45 : hs * 1.05,',
  ],
  [
    'vec3 body = mix(vec3(0.8, 0.035, 0.2), vec3(0.92, 0.045, 0.12), hot)',
    'vec3 body = mix(vec3(0.72, 0.03, 0.10), vec3(0.95, 0.07, 0.10), hot)',
  ],
  [
    'return (body + ek + glint * 0.75 * uMlGem.w) * inc;',
    `vec3 Rw = reflect(-V, Nw);
  vec2 kd = normalize(K.xz + 1e-4);
  vec2 rq = vec2(dot(Rw.xz, kd), dot(Rw.xz, vec2(-kd.y, kd.x)));
  float pane = (1.0 - smoothstep(0.18, 0.24, abs(rq.x - 0.35))) * (1.0 - smoothstep(0.3, 0.36, abs(rq.y))) * step(0.03, abs(fract(rq.y * 4.0) - 0.5));
  float fr = 0.077 + 0.923 * pow5(1.0 - saturate(dot(Nw, V)));
  vec3 crown = vec3(0.9, 0.95, 1.0) * pane * fr * 2.5 * uMlGem.y * refl;
  return (body + ek + crown + glint * 0.75 * uMlGem.w) * inc;`,
  ],
];
export const withJewelLook = (ctx, make) => withEdits(ctx, make, EDITS, 'lighting');
function withEdits(ctx, make, edits, key) {
  const lib = ctx.materials,
    own = Object.prototype.hasOwnProperty.call(lib, 'defineModel'),
    def = lib.defineModel;
  lib.defineModel = function (name, d) {
    let src = d[key];
    if (typeof src === 'string') for (const [a, b] of edits) if (src.includes(a)) src = src.replace(a, b);
    return def.call(lib, name, { ...d, [key]: src });
  };
  try {
    return make();
  } finally {
    if (own) lib.defineModel = def;
    else delete lib.defineModel;
  }
}
