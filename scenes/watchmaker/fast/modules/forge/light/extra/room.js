const SHAPE = `
float l2Bars(float x, float pitch, float w, float s) { float d = abs(fract(x / pitch + 0.5) - 0.5) * pitch; return smoothstep(w - s, w + s, d); }
float l2Box(vec2 u, vec2 h, float r) { vec2 e = abs(u) - h + r; return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - r; }
//
float l2Away(vec3 P) { vec3 d = P - uStudio[2].xyz; d.y = max(d.y, d.y * 0.4); return smoothstep(650.0, 1300.0, length(d)); }
//
//
vec3 l2At = vec3(1e9); vec2 l2Was = vec2(0.0);
vec2 l2Shape(vec3 P) {
  vec3 C = uFx[12].xyz; float R = max(uFx[12].w, 1.0);
  vec3 q = (P - C) / R; float broad = exp(-dot(q, q));
  float away = l2Away(P);
  if (away <= 0.0) return vec2(mix(broad, uStudio[3].y * broad, uFx[13].w));
  vec3 D = normalize(uFx[14].xyz - C), X = normalize(cross(vec3(0.0, 1.0, 0.0), D) + vec3(1e-4, 0.0, 0.0)), Y = cross(D, X);
  vec3 o = P - C; vec2 u = vec2(dot(o, X), dot(o, Y)) / R; float along = dot(o, D) / R;
  vec4 K = uStudio[3];
  float st = max(uFx[7].z, 0.3), soft = max(K.w, 0.02);
  u.x += 0.25 * u.y * uFx[7].y;
  vec2 h = vec2(0.7, 0.7 * st);
  float open = 1.0 - smoothstep(-soft, soft * 1.6, l2Box(u, h, 0.25));
  float g = clamp(0.5 + 0.5 * (u.x * uFx[7].y / h.x * 0.75 + u.y / h.y * 0.55), 0.0, 1.0);
  float fall = mix(1.0, 0.3 + 1.4 * g * g * (1.5 - 0.5 * g), K.z);
  float pitch = 480.0, bs = soft * R * 0.2 + 12.0;
  vec2 mm = u * R + vec2(pitch * 0.35, pitch * 0.55);
  float bars = l2Bars(mm.x, pitch, 24.0, bs) * l2Bars(mm.y, pitch * 1.3, 20.0, bs);
  vec2 w = u * R / 700.0;
  float leaf = 0.5 + 0.5 * sin(w.x * 2.1 + 1.3 * sin(w.y * 1.4 + 0.7)) * sin(w.y * 1.6 + 1.1 * sin(w.x * 1.7 + 2.0));
  float reach = smoothstep(3.0, 1.6, along) * smoothstep(-3.0, -1.5, along) * away;
  //
  reach *= 1.0 - 0.6 * smoothstep(fglight_hi.y - 450.0, fglight_hi.y - 100.0, P.y);
  float patchL = open * fall * mix(1.0, 0.25 + 0.75 * bars, K.x) * mix(1.0, 0.7 + 0.6 * leaf, uFx[7].w) * reach;
  vec2 halo = (u - vec2(0.15 * uFx[7].y, 0.1)) / vec2(1.0, 1.0 * st);
  float spill = exp(-dot(halo, halo)) * reach;
  float a = mix(broad, K.y * broad + (1.0 - K.y) * (0.8 * spill * mix(1.0, fall, 0.7) + 0.7 * patchL), uFx[13].w);
  float b = mix(broad, K.y * broad + (1.0 - K.y) * 1.8 * patchL, uFx[13].w);
  return vec2(a, b);
}
//
vec2 l2Pool(vec3 P) { if (P != l2At) { l2At = P; l2Was = l2Shape(P); } return l2Was; }
`;
export function shapeCore(src) {
  const a = 'float fglight_mask(vec3 P, float soft, float bars, float gather, float grow) {';
  const fill =
    'if (uFx[12].w > 0.0) { vec3 q = (P - uFx[12].xyz) / uFx[12].w; k *= max(1.0 + uFx[13].x * exp(-dot(q, q))';
  const wash =
    /if \(uFx\[13\]\.z > 0\.0\) \{ vec3 w = uFx\[14\]\.xyz - P; float wl = max\(length\(w\), 1\.0\); vec3 q = \(P - uFx\[12\]\.xyz\) \/ max\(uFx\[12\]\.w, 1\.0\);\s*o \+= w \/ wl \* \(uFx\[13\]\.z \* exp\(-dot\(q, q\)\)\); \}/;
  if (!src.includes(a) || !src.includes(fill) || !wash.test(src)) return src;
  return src
    .replace(a, () => SHAPE + a)
    .replace(
      fill,
      () =>
        'if (uFx[12].w > 0.0) { vec3 q = (P - uFx[12].xyz) / uFx[12].w; float l2a = uFx[13].w > 0.0 ? l2Pool(P).x : exp(-dot(q, q)); k *= max(1.0 + uFx[13].x * l2a',
    )
    .replace(
      wash,
      () => `if (uFx[13].z > 0.0) { vec3 w = uFx[14].xyz - P; float wl = max(length(w), 1.0);
      if (uFx[13].w > 0.0) { vec3 D = normalize(mix(w / wl, normalize(uFx[14].xyz - uFx[12].xyz), 0.7 * uFx[13].w)); o += D * (uFx[13].z * l2Pool(P).y); }
      else { vec3 q = (P - uFx[12].xyz) / max(uFx[12].w, 1.0); o += w / wl * (uFx[13].z * exp(-dot(q, q))); } }`,
    );
}
