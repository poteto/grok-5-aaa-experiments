import { maps, hard } from './common.js';
export default hard({
  textures: maps('clay', { mask: true, gain: 1.8, cav: 1.3, alpha: 'mask.r' }),
  body: /* wgsl */ `
    let f = bsFrame(si); let k = vec2f(2.0, 4.0); let q = (f.uv + vec2f(rnd * 3.1, rnd * 1.7)) * k;
    let cm = bsC(q, f, k); let nm = bsG(q, f, k);
    let far = smoothstep(0.004, 0.015, f.fp);
    alb *= (0.8 + 0.4 * B.r) * cm.rgb * 2.0 * (1.0 + (nm.w - 0.62) * 0.5);

    let fire = B.g - 0.5;
    alb *= vec3f(1.0) + fire * vec3f(0.22, 0.2, 0.16);
    let zone = smoothstep(0.52, 0.72, A.r * 0.6 + B.r * 0.5 + wear * 0.2 + (cm.a - 0.12) * 0.3 + (luma(cm.rgb) - 0.5) * 0.8);
    let salt = saturate(mix(cm.a, 0.13, far) * (0.5 + zone) + zone * (0.55 + (luma(cm.rgb) - 0.5) * 1.5 + (nm.z - 0.5) * 0.2) - 0.05);
    alb = mix(alb, mix(vec3f(0.37, 0.32, 0.27), alb * 1.6, 0.25) * (0.9 + 0.2 * nm.z), salt * 0.7);
    rough = 0.82 + (0.6 - nm.w) * 0.3 + salt * 0.1; por = 1.0; spec = 0.4; ao = 1.0 - 0.3 * max(0.6 - nm.w, 0.0);
    n = bsBump(n, f, (nm.xy - 0.5) * 2.0 * (1.0 - 0.5 * far));
    s.model = vec4f(nm.z, nm.w, salt, 0.0);`,
});
