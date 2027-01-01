import { maps, hard, tint } from './common.js';
export default hard({
  textures: maps('rope', { gain: 3.5, cav: 1.5 }),
  body:
    tint([0.25, 0.19, 0.12]) +
    /* wgsl */ `
    let f = bsFrame(si); let k = vec2f(10.0); let q = (f.uv + rnd * 3.0) * k;
    let cm = bsC(q, f, k); let nm = bsG(q, f, k); let far = smoothstep(0.0015, 0.005, f.fp);
    alb = base * cm.rgb * 2.0 * (0.85 + 0.3 * A.r) * (0.92 + 0.16 * B.g);
    alb = mix(alb, vec3f(luma(alb)) * 1.15, wear * 0.4);
    rough = 0.95; spec = 0.2; por = 1.0; s.sheen = 0.3; ao = mix(0.6 + 0.5 * nm.z, 0.9, far);
    n = bsBump(n, f, (nm.xy - 0.5) * 2.0 * 0.8);
    s.model = vec4f(nm.zw, 0.0, 0.0);`,
});
