import { maps, hard } from './common.js';
export default hard({
  textures: maps('wood', { gain: 2.0, cav: 1.4, alpha: '0.5 + (1.0 - lum(c) * 2.0) * -0.12' }),
  body: /* wgsl */ `
    let f = bsFrame(si); let k = vec2f(2.5, 1.25); let q = (f.uv + vec2f(rnd * 5.3, rnd * 2.9)) * k;
    let cm = bsC(q, f, k); let nm = bsG(q, f, k);
    let far = smoothstep(0.004, 0.015, f.fp);
    alb *= mix(cm.rgb * 2.0, vec3f(1.0), 0.2 + far * 0.3) * (1.04 + (nm.w - 0.62) * 0.5);
    alb = mix(alb, vec3f(luma(alb)) * 1.2, 0.25 + wear * 0.4);
    let polish = saturate(wear * (0.4 + nm.z));
    rough = 0.8 - polish * 0.3 + cm.a - 0.5; ao = 1.0 - 0.5 * max(0.6 - nm.w, 0.0);
    n = bsBump(n, f, (nm.xy - 0.5) * 2.0 * (1.0 - 0.4 * polish) * (1.0 - 0.5 * far));
    s.model = vec4f(nm.z, nm.w, polish, 0.0);`,
});
