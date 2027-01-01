import { Churn, loadChurn } from './churn.js';

const on = (t, n) => t?.pour !== 0 && +(t?.ws_splash ?? 1) !== 0 && +(t?.['ws_' + n] ?? 1) !== 0;
export function preloadSim(t) {
  if (on(t, 'splash')) loadChurn().catch(() => {});
}

export function warpFroth(m, t = {}) {
  if (!on(t, 'warp') || !m?.impact || !m.wgsl) return m;
  const k = +(t.wsc_warp ?? 1),
    f = (v) => v.toFixed(4);
  const A = 'let qs = q + wob0 * 0.8;',
    B = 'let L3 = impAdv(q, dir * 0.4, t, 0.3, 7.0, 0.13);';
  const C = '* exp(-rl * rl / (0.03 + 0.01 * afar));',
    D = 'impCell((q - dir * FV';
  if (![A, B, C, D].every((s) => m.wgsl.includes(s))) return m;
  const fn = /* wgsl */ `
@group(0) @binding(29) var wtrFlow: texture_3d<f32>;

fn wtrFlowAt(q: vec2f, t: f32) -> vec3f {
  let n = f32(textureDimensions(wtrFlow).z); if (n < 2.0) { return vec3f(0.0); }
  let uv = clamp(q / 0.5 + 0.5, vec2f(0.03), vec2f(0.97));
  let s = (textureSampleLevel(wtrFlow, repSamp, vec3f(uv, fract(t / 6.0) + 0.5 / n), 0.0).xyz * 255.0 - 128.0) / 120.0;
  let w = smoothstep(0.02, 0.07, length(q)) * (1.0 - smoothstep(0.14, 0.25, length(q))) * ${f(k)};
  return vec3f(s.xy * ${f(0.05)}, s.z) * w;
}
`;
  const F0 = 'let d = wp.xz - M.p[0].xy; let l = length(d);';
  if (m.wgsl.includes(F0))
    m.wgsl = m.wgsl.replace(
      F0,
      'var d = wp.xz - M.p[0].xy; if (M.p[2].z > 0.0 && dot(d, d) < 0.07) { d -= impWld(wtrFlowAt(impLoc(d, M.p[2].xy), t).xy, M.p[2].xy); } let l = length(d);',
    );
  m.wgsl =
    fn +
    m.wgsl
      .replace(A, 'let wf = wtrFlowAt(q, t); let qw = q - wf.xy; let qs = qw + wob0 * 0.8;')
      .replace(B, 'let L3 = impAdv(qw, dir * 0.4, t, 0.3, 7.0, 0.13);')
      .replace(C, `* exp(-dot(qw, qw) / (0.03 + 0.01 * afar)) * clamp(1.0 + 0.6 * wf.z, 0.5, 1.6);`)
      .split(D)
      .join('impCell((qw - dir * FV');
  return m;
}

export function attachSim(engine, r, pour, S) {
  const t = r.opts.tune || {},
    ov = S.find((f) => f.name === 'overflow');
  if (!on(t, 'splash') || !ov) return;
  const l = Math.hypot(ov.v0[0], ov.v0[2]) || 1;
  const splash = new Churn(r, pour, ov.to, [ov.v0[0] / l, ov.v0[2] / l]);
  engine.wtrSim = { splash };
  const draw = on(t, 'spray');
  engine.addFeature({
    name: 'wtr churn',
    owner: 'effects',
    drawLiquid: (enc) => {
      if (draw) splash.draw(enc);
    },
    dispose: () => splash.dispose(),
  });
}
