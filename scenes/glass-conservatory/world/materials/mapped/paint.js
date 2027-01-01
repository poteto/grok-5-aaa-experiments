import { maps, hard, tint } from './common.js';
export default hard({
  textures: maps('paint', { rawc: true, gain: 2.0, cav: 1.2, alpha: '1.0' }),
  body:
    tint([0.55, 0.5, 0.4]) +
    /* wgsl */ `
    let f = bsFrame(si); let k = vec2f(2.5, 1.25); let q = (f.uv + vec2f(rnd * 5.3, rnd * 1.9)) * k;
    let m = bsC(q, f, k); let nm = bsG(q, f, k); let far = smoothstep(0.004, 0.015, f.fp);
    alb = base * m.r * 2.0 * (0.94 + 0.12 * A.r);
    alb *= mix(vec3f(1.0), vec3f(1.0, 0.97, 0.9), B.g);
    let e = clamp(wear * 0.28 * (0.3 + 1.4 * B.r), 0.0, 0.6); let w = 0.008 + f.fp * 8.0;
    let chip = mix(smoothstep(1.0 - e - w, 1.0 - e + w, m.g) * step(0.01, e), e, far);
    let bare = mix(vec3f(0.27, 0.19, 0.11), vec3f(0.17, 0.135, 0.10), B.g) * mix(m.b * 2.0, 1.0, far);
    let rim = smoothstep(1.0 - e - 0.05 - w, 1.0 - e, m.g) * step(0.01, e) * (1.0 - far);
    alb = mix(alb * (1.0 - 0.12 * rim), bare, chip);
    rough = mix(0.48 + 0.12 * B.r + (m.b - 0.5) * 0.3, 0.85, chip); por = mix(0.1, 0.7, chip); spec = 0.4;
    n = bsBump(n, f, (nm.xy - 0.5) * 2.0 * (0.5 + chip * 0.8) * (1.0 - 0.5 * far));
    s.model = vec4f(saturate(nm.z * 0.7 + 0.25 - chip * 0.25), nm.w, chip, 0.0);`,
});
