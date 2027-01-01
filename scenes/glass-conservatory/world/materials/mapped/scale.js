import { maps, hard, tint } from './common.js';
export default hard({
  textures: maps('scale', { gain: 7.0, cav: 1.6 }),
  body:
    tint([0.38, 0.36, 0.31]) +
    /* wgsl */ `
    let f = bsFrame(si); let k = vec2f(3.6); let q = (f.uv + rnd * 3.0) * k;
    let cm = bsC(q, f, k); let nm = bsG(q, f, k);
    alb = base * cm.rgb * 2.0 * (0.85 + 0.3 * A.r) * (1.04 + (nm.w - 0.6) * 0.5);
    rough = 0.85 - wear * 0.25 - 0.1 * nm.z + cm.a - 0.5; por = 0.9; ao = min(0.6 + 0.65 * nm.w, 1.0);
    n = bsBump(n, f, (nm.xy - 0.5) * 2.0);
    s.model = vec4f(nm.zw, 0.0, 0.0);`,
});
