import { DETAIL } from './detail-hide.js';

export const DETAIL_WGSL = !DETAIL.on
  ? ''
  : /* wgsl */ `
@in texA c_hideD;
var<private> g_dEn: f32 = 1.0;
var<private> g_d0: vec4f; var<private> g_d1: vec4f;

fn dPrep(uv: vec2f, du: vec2f, dv: vec2f) {
  g_dEn = 1.0; g_d1 = vec4f(-1.0);
  let k = sat(lk_detail());
  if (k <= 0.0) { return; }
  g_d0 = textureSampleGrad(c_hideD, skinSampClamp, uv, 0, du * 0.8, dv * 0.8);
  if (lk_detailCheap() > 0.5) { return; }
  g_d1 = textureSampleGrad(c_hideD, skinSampClamp, uv, 1, du * 0.8, dv * 0.8);
  g_dEn = mix(1.0, mix(0.3, 1.3, g_d1.b) * (1.0 - sat(g_d0.r + g_d0.b * 2.0)), k);
}
fn dHide(m0: HideM, r: vec3f, n: vec3f, a0: vec4f, a2: vec4f, fp: f32, du: vec2f, dv: vec2f, N: vec4f, pm: vec3f, far: f32, mac: f32) -> HideM {
  var m = m0;
  let K = max(lk_detail(), 0.0);
  if (K <= 0.0) { return m; }
  let cheap = lk_detailCheap() > 0.5;
  let mo = smoothstep(0.3, 0.75, a2.w);
  let k = K * (1.0 - mo) * (1.0 - far);
  let k1 = sat(k);
  let D0 = g_d0;
  let ax = abs(r.x); let onArm = sat(-g_x.y);
  let head = smoothstep(-7.2, -8.0, r.z) * (1.0 - onArm);
  let neck = smoothstep(-8.0, -6.9, r.z) * smoothstep(-2.0, -3.8, r.z) * (1.0 - onArm);
  let leg = smoothstep(-1.2, -2.2, r.y) * step(ax, 4.0) * (1.0 - onArm);
  var D1 = vec4f(0.5 + 0.3 * neck - 0.3 * head, 0.5 + 0.3 * mac, 0.5, 0.0);
  if (!cheap) { D1 = g_d1; }
  let warm = D1.r * 2.0 - 1.0; let gloss = D1.g * 2.0 - 1.0;
  let crown = sat((0.85 - N.z) / 0.4);
  let cav = sat((1.0 - m.occ) * 2.5);

  let kc = k * lk_dColor();
  var c = m.alb; let L0 = max(luma(c), 1e-3);

  c = mix(vec3f(L0), c, 1.12) * 0.86;

  let rust = vec3f(1.18, 0.97, 0.82); let slate = vec3f(0.88, 0.99, 1.10);
  c *= mix(vec3f(1.0), select(slate, rust, warm > 0.0), sat(abs(warm)));
  c *= 1.0 - 0.12 * sat(-warm);

  let jaw = smoothstep(0.75, 0.35, r.y) * head;
  c *= 1.0 - 0.32 * head * (1.0 - 0.7 * jaw);
  let hinge = smoothstep(1.2, 0.3, length(vec2f(r.z + 7.9, r.y - 0.3))) * (1.0 - onArm);
  c *= 1.0 - 0.2 * hinge;
  c *= 1.0 - 0.12 * onArm;

  c = mix(c, c * vec3f(0.42, 0.40, 0.40), sat(D1.a) * 0.8);
  c = mix(m.alb, max(c, vec3f(0)), kc);
  m.sunK *= 1.0 - (0.15 * head * (1.0 - jaw) + 0.2 * hinge + 0.1 * onArm) * sat(kc);

  let ks = sat(k * lk_dScar());
  let scar = D0.r * ks; let scuff = D0.a * ks;
  let L1 = luma(c);
  let scarL = clamp(L1 * 1.4 + 0.03, 0.1, 0.16);
  let scarC = scarL * vec3f(1.16, 0.97, 0.86) * clamp(1.0 + 0.8 * (pm.x - 1.15), 0.75, 1.2);
  c = mix(c, scarC, sat(scar * 0.95));
  c = mix(c, mix(c, vec3f(luma(c)), 0.5) * 1.2 + vec3f(0.02, 0.017, 0.014), sat(scuff * 0.6));

  let kg = k * lk_dSheen();
  let lo = smoothstep(-0.3, -0.75, pm.y);
  let allow = (1.0 - 0.8 * lo) * (1.0 - 0.8 * head) * (1.0 - hinge) * smoothstep(0.2, 0.6, m0.spec);
  let pol = sat(gloss * 1.4) * (0.35 + 0.65 * crown) * allow;
  let dull = sat(-gloss * 1.3);
  m.spec = min(m.spec * max(0.2, 1.0 + kg * (0.6 * pol - 0.5 * dull)), max(m.spec, 1.5));
  m.rough = clamp(m.rough + kg * (-0.06 * pol + 0.15 * dull), min(m.rough, 0.4), 1.0);
  m.crown = sat(m.crown + kg * (0.3 * pol - 0.3 * dull));
  m.glint = min(m.glint * max(0.0, 1.0 + kg * (0.2 * pol - 0.8 * dull)), max(m.glint, 0.6));
  m.sheen *= max(0.0, 1.0 + kg * 0.8 * pol);
  if (cheap) { m.glint = min(m.glint, m0.glint); } else {

    let up = sat(dot(normalize(n + m.dn), normalize(vec3f(0.3, 1.0, 0.2))));
    m.sunK *= 1.0 + 0.15 * pol * up * sat(kg);
    c = mix(c, c * vec3f(0.93, 0.92, 0.92), pol * sat(kg));
  }
  m.rough = mix(m.rough, max(m.rough, 0.4), scar * 0.5); m.spec = mix(m.spec, min(m.spec, 1.0), scar * 0.6);
  m.glint *= 1.0 - 0.7 * scar;
  m.spec *= 1.0 - 0.5 * scuff; m.rough = mix(m.rough, 0.75, scuff * 0.6);

  var ash = sat(D0.g * k * lk_dAsh());
  var grit = 0.0;
  if (!cheap && ash > 0.02) {
    let fd = 1.0 - smoothstep(0.01, 0.035, fp);
    if (fd > 0.0) { grit = (hn(r * 30.0) - 0.5) * fd; }
  }
  let ashC = vec3f(0.16, 0.148, 0.136) * (1.0 + 0.6 * grit);
  c = mix(c, ashC, ash * 0.6);
  m.spec *= 1.0 - 0.85 * ash; m.glint *= 1.0 - ash; m.rough = mix(m.rough, 0.95, ash);
  m.sheen = mix(m.sheen, 1.2, ash * 0.5);
  m.occ = mix(m.occ, 1.0, ash * 0.3);

  let km = sat(k * lk_dMud());
  let mud = sat(D0.b * 1.9) * km; let thick = smoothstep(0.6, 1.0, D0.b);
  let mudC = mix(vec3f(0.085, 0.066, 0.054), vec3f(0.045, 0.036, 0.031), thick) * clamp(0.55 + 0.5 * pm.x, 0.6, 1.3);
  c = mix(c, mudC, mud * 0.85);
  m.rough = mix(m.rough, 0.92, mud); m.spec = mix(m.spec, 0.2, mud); m.glint *= 1.0 - mud;
  m.sheen = mix(m.sheen, 0.6, mud); m.crown = mix(m.crown, 0.2, mud);
  m.sunK *= 1.0 - 0.15 * mud;

  m.alb = c * mix(1.0, lk_dGain(), k1);
  return m;
}
`;
export const DETAIL_PREP = DETAIL.on ? 'dPrep(a0.xy, du, dv); ' : '';
export const DETAIL_CG = DETAIL.on ? 'g_dEn * ' : '';
export const DETAIL_CALL = DETAIL.on ? 'm = dHide(m, r, n, a0, a2, fp, du, dv, N, pm, far, mac); ' : '';
