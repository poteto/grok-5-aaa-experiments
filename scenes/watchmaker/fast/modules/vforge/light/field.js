const BODY = `
uniform sampler2D uRad; uniform sampler2D uNrm;
uniform vec4 uCfg;
uniform vec4 uVfA;
out vec4 o;
void main() {
  ivec2 p = min(ivec2(vUv * uRes.xy), ivec2(uRes.xy) - 1);
  vec4 g = texelFetch(uRad, p, 0), nn = texelFetch(uNrm, p, 0);
  if (nn.w < 0.5) { o = vec4(0, 0, 0, 1); return; }
  vec3 P = (uInvView * vec4(viewAt((vec2(p) + 0.5) * uRes.zw, g.a), 1.0)).xyz, N = normalize(mat3(uInvView) * nn.xyz);
  vec3 n0 = uVolN[0].xyz * uVolLo[0].w, m = min(P - uVolLo[0].xyz, uVolLo[0].xyz + n0 - P);
  float w0 = smoothstep(0.0, 1.5 * uVolLo[0].w, min(m.x, min(m.y, m.z)));
  vec4 F = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float w = i == 0 ? w0 : 1.0 - w0; if (w <= 0.0) continue;
    vec4 a, b, c, d; volAt(i, P + N * uVolLo[i].w * 0.6, a, b, c, d);
    F += w * vec4(sh1(a, N), sh1(b, N), sh1(c, N), d.x);
  }
  o = vec4(F.rgb * uVfA.z, max(saturate(F.a), uCfg.y));
}`;
export function makeField(gi, S) {
  if (!S.HEAD || !S.FIELD_GLSL || !/void volAt/.test(S.FIELD_GLSL) || !/float sh1/.test(S.FIELD_GLSL))
    throw new Error('field pass has an unknown layout');
  const lib = gi.e.programs,
    was = lib && lib.defer;
  if (lib) lib.defer = false;
  let p;
  try {
    p = gi.e.program({
      name: 'gi.FIELD',
      fs: S.HEAD + S.FIELD_GLSL + BODY,
      defines: { VF_FIELD: 1 + [...BODY].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 99991, 7) },
    });
    p.validate();
    p.bindBlock('FrameBlock', 0);
  } finally {
    if (lib) lib.defer = was;
  }
  return p;
}
