const NAME = 'vmparts.tweezers';
export const TW = { vmtA: [1.0, 0.6, 0.3, 1.0], vmtB: [0.6, 0.08, 0.45, 1.0], vmtC: [1.0, 1.0, 0.0, 0.0] };
const SURF_HEAD = `
float vmtEdge, vmtSlot, vmtScr, vmtGr, vmtSide, vmtUp, vmtPx;
//
float vmtScratch(vec2 p, float px, float seed) {
  float o = 0.0;
  for (int i = 0; i < 5; i++) {
    float k = float(i) + seed * 7.0;
    float h1 = hash11(k * 3.1 + 1.0), h2 = hash11(k * 5.7 + 2.0), h3 = hash11(k * 1.9 + 4.0);
    float x0 = 1.5 + 16.0 * h1 * h1 + 2.0 * float(i), L = 1.2 + 3.5 * h3;
    float t = (p.x - x0) / L;
    if (t > 0.0 && t < 1.0) {
      float y = (h2 - 0.5) * 1.2 + (h3 - 0.5) * 0.12 * (p.x - x0);
      float w = 0.018 * sin(t * 3.14159) * (1.2 - 0.6 * t), e = max(px, 0.01);
      o = max(o, (1.0 - smoothstep(w - e * 0.5, w + e, abs(p.y - y))) * min(1.0, w * 2.0 / e + 0.2));
    }
  }
  return o;
}
`;
const SURF_END = `
  {
    float wear = uVmtB.w;
    vmtSide = side; float across1 = max(fwidth(si.uv.y), 1e-3);
    //
    vec4 gg = texture(tVmtG, vec2(len + side * 5.0, si.uv.y + id * 2.3 + side * 3.1) / vec2(24.0, 12.0));
    vmtGr = (gg.y * 2.0 - 1.0) * wear;
    vmtScr = (id == 1.0 || id == 3.0) ? vmtScratch(vec2(len, id == 1.0 ? q * 0.8 : (q * 0.5)), across1, side + id) * wear : 0.0;
    //
    float clean = 1.0 - smoothstep(14.0, 26.0, len);
    twSmudge *= 1.0 - clean;
    twA = sqrt(min(mix(twA * twA, a0 * a0 + fgAA(G) * 0.5, clean), vec2(1)));
    s.baseColor = mix(s.baseColor, vec3(0.62, 0.615, 0.61), clean) * (1.0 + 0.1 * vmtGr);
    s.normal = normalize(N + B * (gg.x * 2.0 - 1.0) * 0.03 * wear * (edge ? 0.3 : 1.0));
    //
    float upq = normalize(si.objToWorld[2]).y < 0.0 ? -1.0 : 1.0;
    vmtUp = q * upq; vmtPx = max(fwidth(q), 0.01);
    vmtEdge = 0.0; vmtSlot = 0.0;
    if (id == 3.0) { vmtEdge = 0.9 * smoothstep(0.3, 0.9, q); vmtSlot = 1.0 - smoothstep(-1.0, -0.3, q); }
    s.roughness = sqrt(sqrt(twA.x * twA.y));
  }
`;
const LIGHT_END = `
  {
    vec3 tint = mix(vec3(1.0), mix(e.cool, e.warm, 0.8), uVmtB.z);
    float ref = e.level * 0.6;
    //
    float ph = twLen * 0.3 + dot(R, vec3(2.5, 3.0, 2.0)) + vmtSide * 2.4;
    float sw = 0.5 + 0.5 * sin(ph), sw2 = sw * sw * (3.0 - 2.0 * sw);
    vec3 Z = normalize(si.objToWorld[2]);
    float u = vmtUp, fw = clamp(vmtPx, 0.02, 0.6);
    float work = 1.0 - 0.5 * smoothstep(26.0, 44.0, twLen);
    float l = max(luminance(col), 1e-5);
    //
    vec3 c = col * clamp(pow(l / (ref * 0.45), 0.5 * uVmtA.w), 0.55, 2.0);
    float k = uVmtA.y * work, edge = 0.0, run = 0.65 + 0.7 * sw2;
    float hiT = uVmtB.x * (0.7 + 0.6 * sw2), loT = uVmtB.y;
    //
    vec3 X = normalize(cross(normalize(si.objToWorld[1]), Z)) * -vmtSide;
    float toward = dot(X - V * dot(X, V), Z - V * dot(Z, V));
    //
    float f = -twQ * clamp(toward * 4.0, -1.0, 1.0), lap = smoothstep(0.2, 0.6, abs(toward));
    if (twId == 1.0 || twId == 2.0) {
      //
      float w = mix(u, f, lap);
      if (twId == 1.0) {
        float c0 = 0.55 + 0.3 * (sw - 0.5);
        float band = smoothstep(-0.5 - fw, c0, w);
        vec3 d = tint * ref * mix(loT, hiT, band * band) * (1.0 + 0.3 * vmtGr);
        c = mix(c, d + c * mix(0.4, 0.2, lap), mix(k, max(k, 0.8 * work), lap));
        edge = 0.8 * smoothstep(0.7 - fw, 0.95, w);
      } else {
        float on = smoothstep(-0.2, 0.4, w);
        c = mix(c, mix(c * mix(0.5, 0.25, lap) + tint * ref * loT * 0.5, max(c, tint * ref * hiT), on), mix(k, max(k, 0.9 * work), lap));
        edge = mix(0.15 * (1.0 - lap), 1.0, on);
      }
    } else if (twId == 5.0 || twId == 4.0) {
      //
      float band = smoothstep(-0.5 - fw - 0.5 * lap, 0.6 - 0.5 * lap, f);
      vec3 d = tint * ref * mix(loT * 0.6, hiT, band * band) * uVmtC.y * (1.0 + 0.3 * vmtGr);
      c = mix(c * mix(uVmtA.z, 1.0, smoothstep(-0.8, 0.2, f)), d, max(k, 0.85 * work));
      edge = (twId == 4.0 ? step(0.0, f) : smoothstep(0.5 - fw - 0.5 * lap, 0.85 - 0.5 * lap, f)) * uVmtC.y;
    } else if (twId == 3.0) {
      c = mix(c, tint * ref * mix(loT, hiT, saturate(twQ * 0.5 + 0.5)) + c * 0.5, k);
      c *= mix(1.0, uVmtA.z, vmtSlot * work);
      edge = vmtEdge;
    } else if (twId == 7.0) edge = 0.4;
    //
    float near = 1.0 - smoothstep(0.5, 6.0, twLen);
    c = mix(c, c * vec3(1.3, 1.0, 0.6), near * 0.5);
    c += tint * ref * vmtScr * 0.25;
    c = mix(c, max(c, tint * ref * 1.3 * run * uVmtA.x), saturate(edge) * work * min(uVmtA.x, 1.0));
    float hi = luminance(c), knee = ref * 3.5;
    if (hi > knee) c *= (knee + (hi - knee) / (1.0 + (hi - knee) / knee)) / hi;
    col = c * uVmtC.x;
  }
`;
export function finish(surface, lighting) {
  const need = [
    [surface, 'vec2 twA;'],
    [surface, 's.occlusion = twOcc;'],
    [surface, 'vec3 across = normalize(si.objToWorld[2]);'],
    [lighting, 'return col * uTwGain.x;'],
  ];
  if (need.some(([s, k]) => !s || !s.includes(k))) return null;
  const rough =
    'vec2 a = edge ? vec2(0.015, 0.03) : face ? mix(vec2(0.03, 0.14), vec2(0.012, 0.04), jaw) : vec2(0.03, 0.1);';
  if (!surface.includes(rough)) return null;
  let s = surface
    .replace('vec2 twA;', () => SURF_HEAD + 'vec2 twA;')
    .replace(rough, () => rough + ' vec2 a0 = a;')
    .replace('s.occlusion = twOcc;', () => 's.occlusion = twOcc;' + SURF_END);
  s = s.replace('twSpot = saturate(twS1.g * 1.5)', 'twSpot = 0.4 * saturate(twS1.g * 1.5)');
  const l = lighting
    .replace(
      'env = mix(env, vec3(e.level * 1.1), twScr * 0.5);',
      'env = mix(env, vec3(e.level * 1.1), twScr * 0.5 * smoothstep(14.0, 26.0, twLen));',
    )
    .replace('return col * uTwGain.x;', () => LIGHT_END + 'return col * uTwGain.x;');
  return { surface: s, lighting: l };
}
export function dress(ctx, nodes, grain, o = {}) {
  const lib = ctx.materials,
    m0 = nodes[0] && nodes[0].material;
  if (!m0 || !m0.model || !lib.models) return null;
  const M = m0.model,
    F = finish(M.surface, M.lighting);
  if (!F) return null;
  const P = { ...TW };
  if (o.wear !== undefined) P.vmtB = [...TW.vmtB.slice(0, 3), o.wear];
  if (!lib.models.has(NAME))
    lib.defineModel(NAME, {
      ...F,
      params: {
        ...M.extraParams,
        ...Object.fromEntries(Object.entries(P).map(([k, v]) => [k, { type: 'vec4', default: v }])),
      },
      textures: { fgGrain: { srgb: false }, fgAge: { srgb: false }, fgAge2: { srgb: false }, vmtG: { srgb: false } },
      defaults: { metallic: 1 },
    });
  return nodes.map((n) => {
    const o = n.material;
    n.material = lib.create({
      model: NAME,
      name: NAME,
      textures: { ...o.textures, vmtG: grain },
      params: { twGain: o.params.twGain || [1, 0, 0, 0], ...P },
      castShadow: o.castShadow,
      receiveShadow: o.receiveShadow,
    });
    return n.material;
  });
}
