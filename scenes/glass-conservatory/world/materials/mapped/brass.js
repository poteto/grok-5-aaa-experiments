import { maps, hard, tint } from './common.js';
export default hard({
  textures: maps('brass', { rawc: true, gain: 1.2, cav: 1.2, alpha: '1.0' }),
  body:
    tint([0.55, 0.4, 0.18]) +
    /* wgsl */ `
    let f = bsFrame(si); let k = vec2f(6.0); let q = (f.uv + vec2f(rnd * 5.1, rnd * 2.3)) * k;
    let m = bsC(q, f, k); let nm = bsG(q, f, k); let far = smoothstep(0.002, 0.008, f.fp);
    let cover = clamp(0.8 - wear * 0.8 + (A.r - 0.5) * 0.35 + max(0.95 - si.col.a, 0.0) * 1.5, 0.05, 0.95);
    let tarn = mix(saturate((cover - 0.5) * 1.2 + 0.5 + (m.g - 0.5) * 0.6), cover, far);
    let mott = (m.r - 0.5) * (1.0 - far); let wipe = (m.b - 0.5) * (1.0 - far);
    alb = mix(base * 1.2, base * vec3f(0.62, 0.5, 0.42) * (1.0 + mott * 0.7), tarn);
    let crust = smoothstep(0.985, 0.995, m.g) * smoothstep(0.55, 0.85, cover) * (1.0 - far);
    alb = mix(alb, vec3f(0.1, 0.15, 0.11), crust * 0.6);
    s.metalness = mix(1.0, 0.9, tarn) - crust * 0.5;
    rough = mix(mix(0.34, 0.22, saturate(wear)), 0.46, tarn) + wipe * 0.22 + mott * 0.15 + far * 0.06;
    n = bsBump(n, f, (nm.xy - 0.5) * 0.8 * (1.0 - far));
    s.model = vec4f(nm.z, nm.w, tarn, 0.0);`,
});
