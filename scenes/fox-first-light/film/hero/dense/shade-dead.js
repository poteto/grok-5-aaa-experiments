import * as HERO from '../index.js';
queueMicrotask(() => {
  const L = HERO.LOOK;
  if (L) {
    L.lx3 = 1;
    L.lx4 = 1;
    L.lx5 = 1;
  }
});

export const FN = /* wgsl */ `
fn ddHash(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn ddNoise(p: vec3f) -> f32 {
  let c = floor(p); let f = p - c; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ddHash(c), ddHash(c + vec3f(1, 0, 0)), u.x), mix(ddHash(c + vec3f(0, 1, 0)), ddHash(c + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(ddHash(c + vec3f(0, 0, 1)), ddHash(c + vec3f(1, 0, 1)), u.x), mix(ddHash(c + vec3f(0, 1, 1)), ddHash(c + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
`;
export const BODY = /* wgsl */ `
  if (hwU.lx.w > 0.5 && ((i.e.w > 0.985 && i.e.w < 0.995) || (i.e.w > 0.712 && i.e.w < 0.73)) && gk > 0.0) {
    let ddK = max(hwU.lz.x, 0.0);
    let ddSh = saturate(i.gc.w * hwU.lx.y);
    // take back the shared term; it is applied again below under this knob
    if (i.gc.w > 0.0 && hwU.lx.y > 0.0) { vis /= max(1.0 - ddSh, 0.02); gShade /= 1.0 - 0.35 * ddSh; }
    let ddKey = normalize(vec3f(L.x * 0.7, 1.0, L.z * 0.7));
    let ddPx = max(length(wx), length(wy));
    if (mat == 2) {
      let k = ddK * max(hwU.lz.y, 0.0);
      let form = i.gu.x; let brk = saturate(i.gu.y);
      // the modeled form leads: fade the painted clumps beneath it
      n = normalize(mix(n, ng, 0.6 * saturate(k)));
      // granular crust, coarser on snapped faces; fades before it can shimmer
      let fade = 1.0 - smoothstep(0.004, 0.012, ddPx);
      if (fade > 0.0) {
        let q = wp * 38.0; let e = 0.35; let h0 = ddNoise(q);
        let g = vec3f(ddNoise(q + vec3f(e, 0, 0)) - h0, ddNoise(q + vec3f(0, e, 0)) - h0, ddNoise(q + vec3f(0, 0, e)) - h0);
        n = normalize(n - (g - ng * dot(g, ng)) * (0.5 + 1.3 * brk) * fade * min(k, 1.5));
      }
      // hollows between clumps hold blue shade, crests catch the sky
      let dirK = dot(ng, ddKey) - 0.55;
      gShade *= clamp(1.0 + k * (0.4 * form + 0.3 * dirK + 0.08), 0.55, 1.5);
      vis *= 1.0 - saturate(ddSh * k);
      gThrough *= clamp(1.0 + 0.45 * form * k, 0.6, 1.4);
    } else if (mat <= 1 || mat == 5) {
      let k = ddK * max(hwU.lz.z, 0.0);
      let form = select(i.gu.x, i.gc.x * 2.0 - 1.0, mat <= 1);
      let w8 = 1.0 - snow;
      // where the geometry carries relief, the painted relief gives way to it
      let own = saturate(abs(form) * 2.0) * saturate(k) * w8;
      n = normalize(mix(n, ng, 0.65 * own));
      gShade *= clamp(1.0 + k * (0.7 * form + 0.12) * w8, 0.45, 1.9);
      // splits stay dark and worn crests pale
      alb *= clamp(1.0 + k * (select(0.4, 0.35, form > 0.0) * form + 0.06) * w8, 0.55, 1.45);
      rough = clamp(rough - 0.15 * max(form, 0.0) * k, 0.3, 1.0);
      vis *= 1.0 - saturate(ddSh * k);
      gShade *= 1.0 - 0.1 * saturate(ddSh * k);
    } else {
      vis *= 1.0 - saturate(ddSh * ddK);
    }
  }
`;
