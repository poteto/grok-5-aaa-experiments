const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('anchor missing: ' + a.slice(0, 48));
  return s.replace(a, () => b);
};

export let BIND = 12;
export const layout = (have = []) => {
  BIND = Math.max(12, ...have.map((e) => e.binding + 1));
  return [
    ...have,
    { binding: BIND, visibility: 2, texture: {} },
    { binding: BIND + 1, visibility: 2, buffer: { type: 'uniform' } },
  ];
};

const DECL = () => /* wgsl */ `
@group(1) @binding(${BIND}) var tRL: texture_2d<f32>;
@group(1) @binding(${BIND + 1}) var<uniform> RLU: vec4f;   //
`;

export function patch(code, { plain = false } = {}) {
  try {
    let s = code;
    if (s.includes('@location(11)')) throw new Error('location 11 taken');
    s = swap(
      s,
      'struct VO { @builtin(position) clip: vec4f,',
      DECL() + 'struct VO { @location(11) rl: vec4f, @builtin(position) clip: vec4f,',
    );
    s = swap(
      s,
      'o.col = col; o.t = t;',
      'o.col = col; o.t = t; o.rl = vec4f(0.0, 0.0, -1.0, 0.0); if (abs(t.w) >= 1.5) { let rh = (length(t.xyz) - 1.0) * 0.05; o.rl = vec4f(abs(t.w) - 2.0, length(n) - 1.0, 1.0, rh); o.n = normalize(n); o.t = vec4f(normalize(t.xyz), sign(t.w)); o.p = p - o.n * rh; if (abs(t.w) >= 3.5) { let ro = floor((abs(t.w) - 3.5) * 0.5); o.rl = vec4f((abs(t.w) - 2.0 * ro - 4.5) * 4.0, (length(n) - 1.5) * 4.0, 3.0 + select(ro / 31.0, (ro - 32.0) / 31.0 * 1.2 - 0.2, ro > 31.5), 0.0); o.p = p; o.rl.w = rh * 2.0 + 0.003; } }',
    );
    s = swap(
      s,
      'let dpx = dpdx(i.uv.xy); let dpy = dpdy(i.uv.xy);',
      'let dpx = dpdx(i.uv.xy); let dpy = dpdy(i.uv.xy);\n  let rlx = dpdx(i.rl.xy); let rly = dpdy(i.rl.xy); var rl = vec4f(0.5, 0.5, 0.0, 0.0); var rT3 = vec3f(0.0);',
    );
    s = swap(
      s,
      'if (!front && dot(gn, v) < 0.0) { gn = -gn; n = -n; }',
      `if (i.rl.z > 0.5 && i.rl.z < 2.0) {
    rl = textureSampleGrad(tRL, sClamp, i.rl.xy, rlx, rly);
    let rT = normalize(i.t.xyz - gn * dot(gn, i.t.xyz) + vec3f(1e-6, 0.0, 0.0)); let rB = cross(gn, rT) * i.t.w;
    let re = rl.xy * 2.0 - 1.0; let rt = re * abs(re) * RLU.x * RLU.y;
    rT3 = rT * rt.x + rB * rt.y;
    n = normalize(n + rT3 * 0.6); ao *= 1.0 - 0.6 * saturate(rl.z * RLU.x * RLU.z);
  }
  if (i.rl.z > 2.0) {
    let rT = normalize(i.t.xyz - gn * dot(gn, i.t.xyz) + vec3f(1e-6, 0.0, 0.0)); let rB = cross(gn, rT) * i.t.w;
    rT3 = (rT * i.rl.x + rB * i.rl.y) * RLU.x * RLU.y;
    n = normalize(n + rT3 * 0.6); rl.z = (i.rl.z - 3.0) * 1.3; rl.w = max(i.rl.z - 3.0, 0.0) * 0.4;
  }
  if (!front && dot(gn, v) < 0.0) { gn = -gn; n = -n; }`,
    );
    const lead =
      /fn rf_key\(\)/.test(s) && /fn rf_fillN\(\)/.test(s) && /fn rf_fillS\(\)/.test(s)
        ? ' * vec3f(rf_key(), rf_fillN(), rf_fillS())[k]'
        : '';
    const traced = s.includes('fn rfFloor(') && s.includes('let spec = (amb + sh) * so;');
    s = swap(
      s,
      'var col = direct + ind + M.p3.rgb;',
      `direct *= 1.0 - saturate(rl.w * RLU.x * RLU.w);
  if (i.rl.z > 0.5) {
    var ld = L2.xyz * 0.5 + vec3f(0.0, 0.25, 0.0); var lw3 = vec3f(0.0); var ls = 1e-9;
    for (var k = 0; k < 3; k++) {
      let w = vkLuma(L0[k] * U.src[k].rgb)${lead}; lw3 += normalize(U.win[k * 3].xyz - i.p) * w; ls += w;
    }
    ld += lw3 / ls * saturate(ls * 400.0);
    var tg = ld - gn * dot(gn, ld); tg /= max(length(tg), 0.35);
    let rk2 = exp(0.6 * tanh(dot(rT3, tg) * 1.1 / 0.6)) * (1.0 - 0.6 * clamp(rl.z * RLU.x * RLU.z, -0.3, 1.0));
    ${traced ? 'let rs = select(vec3f(0.0), min(spec, ind), R.on.x > 0.5); ind = (ind - rs) * rk2 + rs * mix(1.0, rk2, select(0.6, 0.35, isFloor > 0.5));' : 'ind *= rk2;'}
  }
  var col = direct + ind + M.p3.rgb;`,
    );
    s = s
      .replace('sv = slSunVis(i.p,', 'sv = slSunVis(i.p + U.sun.xyz * select(0.0, i.rl.w, i.rl.z > 2.0),')
      .replace('sv = iSunVis(i.p,', 'sv = iSunVis(i.p + U.sun.xyz * select(0.0, i.rl.w, i.rl.z > 2.0),');
    if (plain) s = s.replace('if (alpha < M.alb.a) { discard; }', '');
    return s;
  } catch (e) {
    console.warn('[interior] relief: ' + e.message);
    return null;
  }
}
