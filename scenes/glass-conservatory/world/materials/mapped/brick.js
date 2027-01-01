import { maps, hard } from './common.js';
export default hard({
  keepDetail: true,
  textures: maps('brick', { mask: true, rawc: true, gain: 11.0, cav: 1.5, nrm: 's.xy, c.r, mask.r' }),
  body: /* wgsl */ `
    var q = vec2f(uv.x / 0.2275, uv.y / 0.075);
    let row = floor(q.y); q.x += 0.5 * row;
    let fl = step(0.7, abs(si.n.y)); let id = floor(q); let fr = fract(q);
    let fw = max(length(fwidth(uv)) * 0.7, 0.0015);
    let k = vec2f(1.0 / (6.0 * 0.2275), 1.0 / (18.0 * 0.075));

    let pair = floor(row / 2.0);
    let off = vec2f(floor(hash11(pair + 17.0) * 6.0) / 6.0, floor(fract(pair * 0.618034 + 0.3) * 9.0) * 2.0 / 18.0);
    let t = uv * k + off; let dx = dpdx(uv) * k; let dy = dpdy(uv) * k;
    let nm = textureSampleGrad(matTex1, anisoSamp, t, dx, dy);
    let ex = min(fr.x, 1.0 - fr.x) * 0.2275; let ey = min(fr.y, 1.0 - fr.y) * 0.075; let e = min(ex, ey);

    let farK = clamp(0.012 / fw, 0.2, 1.0);

    let core = 1.0 - smoothstep(0.002 - fw * 0.5, 0.0035 + fw * 0.5, e);
    let midT = smoothstep(0.002, 0.007, fw) * (1.0 - smoothstep(0.015, 0.03, fw));
    let mortar = max(mix(nm.a, saturate((nm.a - 0.17) * 1.7 + 0.165), midT), core * clamp(0.006 / fw, 0.0, 1.0)) * max(farK, 0.45) * (1.0 - fl);
    let r1 = hash12(id + 3.1); let r2 = hash12(id * 1.7 + 9.2);
    let tone = mix(1.0 + (nm.b * 2.0 - 1.0) * (1.0 + 0.6 * midT), 1.0, fl);
    var bc = alb * (0.65 + 0.7 * r1);
    bc = mix(bc, bc * vec3f(0.55, 0.6, 0.75), step(0.86, r2));
    bc = mix(bc, vec3f(luma(bc)) * 1.15, step(r2, 0.2) * 0.5);
    let G1 = DL(uv * 0.9 + r1 * 7.0); let broad = G1.r;
    bc *= (0.8 + 0.4 * broad) * (0.85 + 0.3 * C.g) * (0.75 + 0.5 * A.r) * mix(tone, 1.0, mortar);
    let wash = smoothstep(0.52, 0.7, DL(uv * 0.07).r + (uv.y - 3.0) * 0.05 + (B.r - 0.5) * 0.3 + (tone - 1.0) * 0.08) * (1.0 - fl);
    bc = mix(bc, vec3f(0.30, 0.28, 0.23) * (0.7 + 0.5 * broad) * mix(tone, 1.0, 0.3 + 0.7 * mortar), wash * 0.55);
    let streak = DL(vec2f(uv.x * 0.9, uv.y * 0.08)).r;
    bc *= 1.0 - 0.35 * smoothstep(0.5, 0.8, streak);
    alb = mix(bc, vec3f(0.15, 0.14, 0.12) * (0.75 + 0.4 * C.g) * mix(1.0, tone, mortar), mortar * 0.85);
    ao = clamp(1.0 - (0.45 + 0.08 * midT) * mortar + ((tone - 1.0) * 0.25 + 0.06) * midT, 0.0, 1.0); rough = 0.88;
    por = 0.9;
    let mid = smoothstep(0.002, 0.007, fw); let keep = clamp(0.014 / fw, 0.0, 1.0) * (1.0 - fl);
    let bev = (1.0 - smoothstep(0.004, 0.018 + fw, e + (B.g - 0.5) * 0.006)) * keep * mid;
    let dirE = select(vec2f(0.0, sign(fr.y - 0.5)), vec2f(sign(fr.x - 0.5), 0.0), ex < ey);

    let grit = vec2f(G1.g - G1.r * 0.5 - 0.25, C.g - G1.b * 0.5 - 0.25);
    n = bsBumpW(n, si.n, (nm.xy - 0.5) * (2.1 + 2.4 * mid) * (1.0 - fl) + dirE * bev * 0.45 + grit * (0.1 + 0.25 * mid) * keep + (vec2f(r1, r2) - 0.5) * 0.14 * (1.0 - fl));
    s.model = vec4f(0.8 - 0.6 * mortar + (tone - 1.0) * 0.2 * (1.0 - mortar), 0.65 - 0.45 * mortar, mortar, 0.0);`,
});
