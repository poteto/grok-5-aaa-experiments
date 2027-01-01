const swap = (src, a, b) => {
  if (!src.includes(a)) throw new Error('dof source changed: ' + a);
  return src.replace(a, b);
};
const HEAD =
  'uniform vec2 uNF;\nuniform vec4 uMacro; // crisp core, falloff gain, foreground ceiling, extra blur beyond the subject';
const SHAPE = `float top = uLens.z;
  if (uMacro.x > 0.0) {
    //
    a = max(abs(c) - uMacro.x, 0.0) * uMacro.y; a = a * a / (a + 0.5 * uMacro.x);
    //
    if (c > 0.0) { float g = saturate((c / max(uLens.x, 1e-4) - 0.45) / 0.55); a += uMacro.w * g * g * (2.0 - g); }
    else if (uMacro.z > 0.0) top = min(top, uMacro.z);
  }
  float kn = 0.6 * top, sp = top - kn; if (a > kn) a = kn + sp * (1.0 - exp((kn - a) / sp));
  return sign(c) * a;`;
const coc = (s) => swap(swap(s, 'uniform vec2 uNF;', HEAD), 'return sign(c) * min(a, uLens.z);', SHAPE);
function gather(s) {
  s = swap(
    s,
    'layout(location = 0) out vec4 oFar;',
    'uniform vec4 uRot; // per-pixel kernel turn\nlayout(location = 0) out vec4 oFar;',
  );
  s = swap(
    s,
    'vec4 m0 = texelFetch(uM, ip, 0);',
    `vec4 m0 = texelFetch(uM, ip, 0);
  float an = ign(gl_FragCoord.xy) * 6.2831853 * uRot.x, cs = cos(an), sn = sin(an); mat2 turn = mat2(cs, sn, -sn, cs);`,
  );
  s = swap(s, 'vec2 q = uv + t.xy * rr * uInv;', 'vec2 q = uv + (turn * t.xy) * rr * uInv;');
  s = swap(
    s,
    'float rn = tile.x;\n  if (rn > 0.4) {',
    `float rn = tile.x;
  //
  if (m0.y > 0.99 && uRot.y > 0.0) {
    float cover = textureLod(uM, uv, clamp(log2(max(rn, 1.0)), 0.0, 3.0)).y;
    rn = mix(rn, min(rn, max(m0.a * 1.25, 0.6)), smoothstep(0.9, 1.0, cover));
  }
  if (rn > 0.4) {`,
  );
  return swap(s, 'vec2 q = uv + t.xy * rn * uInv;', 'vec2 q = uv + (turn * t.xy) * rn * uInv;');
}
function comp(s) {
  s = coc(s);
  const tent = (n) =>
    `(texture(${n}, uv + uC.xy * vec2(1.5, 0.5)) + texture(${n}, uv + uC.xy * vec2(-0.5, 1.5)) + texture(${n}, uv + uC.xy * vec2(-1.5, -0.5)) + texture(${n}, uv + uC.xy * vec2(0.5, -1.5))) * 0.25`;
  s = swap(s, 'vec4 n = texture(uNear, uv);', `vec4 n = texture(uNear, uv); if (n.a > 0.0) n = ${tent('uNear')};`);
  return swap(
    s,
    'vec4 f = texture(uFar, uv);',
    `vec4 f = texture(uFar, uv); if (c > 1.5) f = mix(f, ${tent('uFar')}, saturate(c - 1.5));`,
  );
}
export function reshape(fx, dof, G, taps) {
  let src;
  try {
    src = { setup: coc(G.SETUP), comp: comp(G.COMP), gather: gather(G.GATHER) };
  } catch (e) {
    console.warn('effects: ' + e.message);
    return null;
  }
  const lib = fx.r.programs,
    was = lib.defer;
  lib.defer = true;
  const N = Math.max(6, Math.min(64, (taps || dof.settings.taps) | 0));
  try {
    const mk = (n, defines = {}) => fx.e.program({ name: 'fx.dof.' + n, fs: src[n], defines });
    const P = {
      setup: mk('setup'),
      comp: mk('comp'),
      gather: typeof dof._kernel === 'function' ? mk('gather', { TILE: 8, TAPS: N }) : null,
      N,
    };
    (fx.progs[fx.cur] ||= []).push(P.setup, P.comp);
    if (P.gather) fx.progs[fx.cur].push(P.gather);
    return P;
  } finally {
    lib.defer = was;
  }
}
