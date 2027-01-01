const OUT = /* wgsl */ `
fn outRes() -> vec4f { return vec4f(U.l.zw, 1.0 / U.l.zw); }
fn toIn(p: vec2i, d: vec2u) -> vec2i { return clamp(vec2i((vec2f(p) + 0.5) / U.l.zw * vec2f(d)), vec2i(0), vec2i(d) - 1); }
fn upZ(t: texture_depth_2d, p: vec2i, l: i32) -> f32 { return textureLoad(t, toIn(p, textureDimensions(t)), 0); }
fn upV(t: texture_2d<f32>, p: vec2i, l: i32) -> vec4f { return textureLoad(t, toIn(p, textureDimensions(t)), 0); }
`;

function swap(src, a, b) {
  if (!src.includes(a)) throw new Error('upscale: shader anchor missing: ' + a);
  return src.split(a).join(b);
}

export function remap(src) {
  let s = src
    .replace(/frame\.resolution/g, 'outRes()')
    .replace(/textureLoad\((depthTex|dofDepth),/g, 'upZ($1,')
    .replace(/textureLoad\(velTex,/g, 'upV(velTex,')
    .replace('depthAt(dofDepth, p)', 'depthAt(dofDepth, toIn(p, textureDimensions(dofDepth)))')
    .replace('let dim = vec2i(textureDimensions(velTex)) - 1;', 'let dim = vec2i(U.l.zw) - 1;');
  if (s.includes('fn cocBlock')) {
    s = swap(
      s,
      'let g = textureGather(t, s, vec2f(p0 + o + 1) * inv);',
      'let g = textureGather(t, s, (floor((vec2f(p0 + o + 1)) / U.l.zw / inv + 0.5)) * inv);',
    );
  }
  if (s.includes('return vec4f(sanitize(textureLoad(colTex, p, 0).rgb), cov);')) {
    s = swap(s, 'let f = vec2f(p);', 'let f = (vec2f(p) + 0.5) / U.l.zw / inv;');
    s = swap(
      s,
      'sanitize(textureLoad(colTex, p, 0).rgb)',
      'sanitize(textureSampleLevel(colTex, linearSmp, i.uv, 0.0).rgb)',
    );
  }
  if (s.includes('vis += select(0.0, 1.0')) s = s.replace('upZ(depthTex,', 'textureLoad(depthTex,');
  return s + OUT;
}

export function taaU(src, kernel = 2.0, gain = 1.0) {
  let s = src;
  s = swap(s, 'KW = array<f32, 9>(U.m.x, U.m.y, U.m.z, U.m.w, U.n.x, U.n.y, U.n.z, U.n.w, U.o.x);', '');
  s = swap(
    s,
    `let px = vec2i(i.pos.xy);
  let dim = vec2i(textureDimensions(curTex));
  let size = vec2f(dim);
  let inv = 1.0 / size;`,
    `let dim = vec2i(textureDimensions(curTex));
  let inv = 1.0 / vec2f(dim);
  let size = U.l.zw;
  let sp = i.uv * vec2f(dim) + U.o.zw - 0.5;
  let px = clamp(vec2i(floor(sp + 0.5)), vec2i(0), dim - 1);
  // separable Gaussian weights in output pixels
  let kg = ${kernel.toFixed(2)} / pow(clamp(vec2f(dim) / size, vec2f(0.5), vec2f(1.0)), vec2f(2.0));
  let dx = vec2f(px) - sp;
  let ex = (dx.x + vec3f(-1.0, 0.0, 1.0)); let ey = (dx.y + vec3f(-1.0, 0.0, 1.0));
  let wx = exp(-kg.x * ex * ex); let wy = exp(-kg.y * ey * ey);
  KW = array<f32, 9>(wx.x * wy.x, wx.y * wy.x, wx.z * wy.x, wx.x * wy.y, wx.y * wy.y, wx.z * wy.y, wx.x * wy.z, wx.y * wy.z, wx.z * wy.z);`,
  );
  s = swap(
    s,
    'fcur = (dot(a0, vec4f(U.m.w, U.n.x, U.m.y, U.m.x)) + dot(a1, vec4f(U.m.z, U.n.y, U.n.z, U.n.w)) + a2c * U.o.x) / wsum;',
    'fcur = (dot(a0, vec4f(KW[3], KW[4], KW[1], KW[0])) + dot(a1, vec4f(KW[2], KW[5], KW[6], KW[7])) + a2c * KW[8]) / wsum;',
  );
  s = swap(s, 'histCR(huv, size, inv)', 'histCR(huv, size, 1.0 / size)');
  s = swap(s, 'clamp(vec2i(round(hpos)), vec2i(0), lim)', 'clamp(vec2i(round(hpos)), vec2i(0), vec2i(size) - 1)');
  s = swap(
    s,
    'let a2 = select(clamp(alpha * mix(0.6, 1.2, wBest), 0.0, 1.0), 1.0, age <= 1.01);',
    `let conf = mix(mix(0.35, 1.9, wBest) * ${gain.toFixed(2)}, mix(0.6, 1.2, wBest), max(disocc, 1.0 - smoothstep(2.0, 8.0, age)));
    let a2 = select(clamp(alpha * conf, 0.0, 1.0), 1.0, age <= 1.01);`,
  );
  return s;
}

export function upscalePasses(r, ctx, make, taa, others) {
  const uo = ctx?.options?.upscale || {};
  const rw = (label, code) => (label === 'taa' ? taaU(code, uo.kernel, uo.gain) : remap(code));
  if (r.scale < 1)
    try {
      rw('taa', taa);
      others.forEach((c) => rw('', c));
    } catch (e) {
      console.warn(e.message + '; rendering at full resolution');
      r.scale = 1;
    }
  return {
    up: r.scale < 1,
    uo,
    makePass: (r, label, code, e, t) => make(r, label, r.scale < 1 ? rw(label, code) : code, e, t),
  };
}
