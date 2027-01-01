import './sew-index.js';
const HEAD = 'var<private> fab_pose: vec4f;';
const AT = 'x.restToWorld = R3;';
const NEED = [
  'var turn = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);',
  'let d1 = B.uv - A.uv; let d2 = C.uv - A.uv;',
  'let det = d1.x * d2.y - d2.x * d1.y;',
  'let p3 = mr_tab[A.part * 4u + 3u];',
  'let wa = ',
  'let wb = ',
  'let wc = ',
  'fn mr_n(',
  'transpose(turn) * Vo',
  'let N3 = ',
  'var no = ',
  'let Vw = ',
  'OF.sun.xyz',
];
export function patchResolve(code, gate, twist = true) {
  if (typeof code !== 'string' || !code.includes(HEAD) || code.includes('fab_pn')) return code;
  const at = code.indexOf(AT);
  if (at < 0 || code.indexOf(AT, at + 1) >= 0 || !NEED.every((n) => code.includes(n))) return code;
  const body = code.slice(Math.max(0, code.lastIndexOf('let wa = ', at)), at);
  if (!body.includes('var turn = mat3x3f') || !body.includes('let det = ')) return code;
  const add = `
  if ((p3.z >> 24u) == ${gate}u && abs(det) > 1e-12) {
    let fab_pn = mr_n(N3 * (turn * no), Vw);
    let fab_e1 = wb - wa; let fab_e2 = wc - wa;
    let fab_t0 = (fab_e1 * d2.y - fab_e2 * d1.y) / det; let fab_b0 = (fab_e2 * d1.x - fab_e1 * d2.x) / det;
    let fab_t = mr_n(fab_t0 - fab_pn * dot(fab_t0, fab_pn), vec3f(0));
    if (dot(fab_t, fab_t) > 0.5) {
      let fab_c = cross(fab_pn, fab_t); let fab_b = select(fab_c, -fab_c, dot(fab_c, fab_b0) < 0.0);
      let fab_l = mr_n(OF.sun.xyz, vec3f(0, 1, 0));
      //                                                                                               
      fab_pose = vec4f(dot(fab_l, fab_t), dot(fab_l, fab_b), dot(fab_l, fab_pn), clamp(length(fab_b0) / max(length(fab_t0), 1e-4), 0.25, 4.0));${
        code.includes('var<private> x13fabric_fill')
          ? `
      let x13fabric_d = normalize(-OF.up.xyz - 0.8 * OF.fwd.xyz + 0.35 * OF.right.xyz); x13fabric_fill = vec4f(dot(x13fabric_d, fab_t), dot(x13fabric_d, fab_b), dot(x13fabric_d, fab_pn), 1.0);`
          : ''
      }
      ${twist ? 'if (A.edge < 1100.0) { turn = transpose(R3) * mat3x3f(fab_t, fab_b, fab_pn) * transpose(mat3x3f(i.tangent, i.btan, no)); }' : ''}
    }
  }
`;
  return code.slice(0, at + AT.length) + add + code.slice(at + AT.length);
}
const ST = (globalThis.__fabricPose ||= { patched: 0, missed: 0 });
export function hookResolve(gate, twist = true) {
  try {
    const P = globalThis.GPUDevice?.prototype;
    if (!P?.createShaderModule || ST.on) return;
    ST.on = true;
    const make = P.createShaderModule;
    P.createShaderModule = function (d) {
      if (d && typeof d.code === 'string' && d.code.includes(HEAD)) {
        let c = d.code;
        try {
          c = patchResolve(d.code, gate, twist);
        } catch {
          c = d.code;
        }
        if (c !== d.code) {
          ST.patched++;
          d = { ...d, code: c };
        } else if (d.code.includes('mr_attr')) ST.missed++;
      }
      return make.call(this, d);
    };
  } catch {}
}
