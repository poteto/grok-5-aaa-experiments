const G = globalThis;
const st = (G.__saveCover = { on: true, active: false, why: '' });
const LOOK =
  /if \(mr_off\.w > 0\.5( && !isCh)?\) \{ let ic_h = mr_cfg\[(\d+)\]; if \(i1\.y != 0u && any\(ic_h == vec4u\(i1\.y\)\)\) \{ ic_c = true; if \(mr_off\.w < 1\.5 && A\.part < (\d+)u && x\.user\.x == 0u && x\.user\.y == 0u\) \{ ic_e = mr_cfg\[(\d+)u \+ \(A\.part >> 2u\)\]\[A\.part & 3u\]; \} \} \}/;
const AT = 'let M = mr_m3(X);';
const NEED = [
  'let motion = g_motionOf(pos, prevp + OF.camDelta.xyz);',
  'let wdepth = dot(pos, OF.fwd.xyz);',
  'var prevp: vec3f; var kelvin = i3.x;',
  'let kind = i0.w & 255u;',
  'let xe0 = mr_cfg[1].x + A.part * 3u; let xe1 = mr_tab[xe0 + 1u]; let p3 = mr_tab[A.part * 4u + 3u];',
  'x.user = p3.zw;',
  'fpx_mr_o_motion = vec4f(mr_fin3(vec3f(motion, 0), vec3f(0)).xy, i3.y, 0.0);',
  'gp_source(A.part + 1u, ad, saturate(mr_fin(o.s.f0, 0.04)), max(kelvin, 0.0), i1.y)',
  '(ic_e & 65535u)',
  'fpx_mr_o_depth = vec4f(wdepth);',
  '& 0xffff00ffu) |',
];
export function earlyCover(code) {
  if (typeof code !== 'string' || !code.includes('ic_e')) {
    st.why = 'no cover skip';
    return null;
  }
  const m = LOOK.exec(code);
  if (!m || code.split(AT).length !== 2 || NEED.some((s) => !code.includes(s))) {
    st.why = 'resolve shape';
    return null;
  }
  if ((code.match(/\bx\.user(\.\w+)?\s*=[^=]/g) || []).length !== 1) {
    st.why = 'tag rewritten';
    return null;
  }
  const at = code.indexOf(AT),
    mid = code.slice(at, m.index);
  if (/\breturn\b|\bdiscard\b|tx_fb|(?<![.\w])kelvin\s*=[^=]/.test(mid)) {
    st.why = 'resolve shape';
    return null;
  }
  const ch = m[1] ? ' && (i0.w & 2048u) == 0u' : '';
  if (m[1] && !mid.includes('let isCh = (i0.w & 2048u) != 0u;')) {
    st.why = 'resolve shape';
    return null;
  }
  const sh = code.includes('if (ch_u.n.x > 0u && !(ic_c') ? ' && ch_u.n.x == 0u' : '';
  if (!sh && /ic_s/.test(code)) {
    st.why = 'resolve shape';
    return null;
  }
  const ins = `if (mr_off.w > 0.5 && mr_off.w < 1.5${ch}${sh} && i1.y != 0u && A.part < ${m[3]}u && any(mr_cfg[${m[2]}] == vec4u(i1.y))) {
    let sv_q = mr_tab[A.part * 4u + 3u]; let sv_e = mr_cfg[${m[4]}u + (A.part >> 2u)][A.part & 3u];
    if (sv_e != 0u && sv_q.z == 0u && sv_q.w == 0u) {
      fpx_on = true; fpx_mr_o_normal = vec4f(0.0, 0.0, 1.0, 0.5); fpx_mr_o_emission = vec4f(0.5, 0.5, 0.5, 0.0);
      fpx_mr_o_motion = vec4f(mr_fin3(vec3f(motion, 0), vec3f(0)).xy, i3.y, 0.0);
      fpx_mr_o_source = vec4u(gp_source(A.part + 1u, vec3f(1, 0, 0), 0.04, max(kelvin, 0.0), i1.y).xy, sv_e & 65535u, i1.y);
      fpx_mr_o_albedo = vec4f(1, 0, 1, 0); fpx_mr_o_depth = vec4f(wdepth);
      fpx_mr_o_id = vec4u((gp_id(kind, 0.0, i1.x) & 0xffff00ffu) | (((sv_e >> 16u) & 255u) << 8u)); fpx_mr_o_lobes = vec4f(0);
      return;
    }
  }
  `;
  return code.slice(0, at) + ins + code.slice(at);
}
export function saveBuild(build, config) {
  const pc = { ...(config?.perfConfig || {}), ...(G.__cfg?.perfConfig || {}) };
  if (pc.saveCover === false || pc.save === false || pc.lean === false) {
    st.on = false;
    st.why = 'off';
    return build;
  }
  return async (code) => {
    let c = null;
    try {
      c = earlyCover(code);
    } catch (e) {
      st.why = String(e?.message || e);
    }
    if (c) {
      const p = await build(c);
      if (p) {
        st.active = true;
        st.why = '';
        return p;
      }
      st.why = 'compile failed';
    }
    return build(code);
  };
}
