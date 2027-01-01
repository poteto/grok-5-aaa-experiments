import { maps, hard } from './common.js';
export default hard({
  textures: maps('iron', { mask: true, rawc: true, gain: 1.7, cav: 1.2, alpha: '0.6 + 0.4 * mask.r' }),
  body: /* wgsl */ `
let f = bsFrame(si);
let k = vec2f(1.0 / 0.7);
let q = (f.uv + vec2f(rnd * 7.3, rnd * 3.1)) * k;
let m = bsC(q, f, k); let nm = bsG(q, f, k);
let calm = smoothstep(0.0025, 0.014, f.fp);
let joint = saturate((0.97 - si.col.a) * 3.0);
let foot = (1.0 - smoothstep(0.0, 0.25 + 0.2 * A.g, f.uv.y)) * step(-0.001, f.uv.y);

let pale = smoothstep(0.1, 0.45, luma(si.col.rgb));
let light = smoothstep(0.16, 0.3, luma(si.col.rgb));
let tone = mix(m.r * 2.0, 1.0, min(0.1 + 0.5 * pale + 0.3 * calm, 1.0));
alb *= (0.86 + 0.28 * A.r) * tone;
let chalk = smoothstep(0.45, 0.85, A.g * 0.7 + saturate(si.n.y) * 0.2 + (m.r - 0.5));
alb = mix(alb, min(mix(alb, vec3f(luma(alb)), 0.35) * 1.18 + 0.004, vec3f(0.9)), chalk * 0.5 * (1.0 - 0.5 * light));
rough = 0.42 + 0.2 * B.r + (A.b - 0.5) * 0.08 + (m.b - 0.1) * 0.15 + (0.5 - m.r) * 0.4 + chalk * 0.08; spec = 0.43;

let clus = 0.5 + 1.1 * smoothstep(0.25, 0.75, B.g);
let e = clamp((wear * 0.4 + 0.2 * max(wear - 0.6, 0.0)) * clus * (1.0 - 0.6 * light) + 0.006 * clus * (1.0 - light), 0.0, 0.45);
let w = 0.008 + f.fp * 3.0;
var chip = smoothstep(1.0 - e - w, 1.0 - e + w, m.g);
var core = smoothstep(1.0 - e * 0.8 - w, 1.0 - e * 0.8 + w, m.g);
let halo = smoothstep(1.0 - e * 1.6 - 0.06 - w, 1.0 - e + w, m.g);
let far = smoothstep(0.01, 0.03, f.fp);
chip = mix(chip, e, far); core = mix(core, e * 0.8, far);

let site = 0.55 * B.g + 0.3 * A.r + 0.25 * C.g - 0.535 + (m.g - 0.5) * 0.1 * (1.0 - far) + 0.06 * min(wear, 0.3) + 0.04 * joint - light * (0.05 + 0.2 * (1.0 - smoothstep(0.2, 0.7, wear + 0.2 * joint)));
let big = smoothstep(0.215 - w * 0.5, 0.225 + w * 0.5, site) * (1.0 - 0.6 * smoothstep(0.3, 0.7, wear));
let bigH = smoothstep(0.15, 0.23, site) * (1.0 - 0.6 * smoothstep(0.3, 0.7, wear));
chip = max(chip, big); core = max(core, big * smoothstep(0.22, 0.245, site + 0.012));

let vert = smoothstep(0.4, 0.8, abs(f.B.y));
var up = m.a;
if (f.B.y < -0.25 && wear > 0.1 && far < 1.0) {
  up = textureSampleLevel(matTex0, repSamp, q - vec2f(0.0, 0.06), 3.5).g;
}
let bleed = smoothstep(1.0 - e * 1.2 - 0.03, 1.0 - e * 0.5, up) * step(0.01, e) * vert * 0.7;
let streak = smoothstep(0.22, 0.6, m.b);
let drain = saturate(joint * 0.8 + foot * 0.5 + wear * 0.8);
let rustH = saturate(max(max(halo * 0.5 * step(0.01, e), bigH * 0.6), max(bleed, streak * drain * (0.3 + 0.9 * A.b)))) * (1.0 - 0.3 * far);
let grime = saturate(streak * 0.5 + joint * 0.35);
alb *= 1.0 - mix(0.2, 0.1, pale) * grime * (1.0 - 0.4 * calm);
let rustC = mix(vec3f(0.065, 0.031, 0.016), vec3f(0.11, 0.05, 0.024), saturate((m.r - 0.3) * 2.5 + (nm.z - 0.5)));
let under = mix(vec3f(min(luma(si.col.rgb) * 1.5 + 0.02, 0.2)), vec3f(0.09, 0.045, 0.028), 0.6);
alb = mix(alb, mix(rustC * 0.8, vec3f(0.2, 0.11, 0.06), light), rustH * mix(0.75, 0.5, pale) * (1.0 - 0.3 * light));
alb = mix(alb, under, chip);
alb = mix(alb, rustC * (0.6 + 0.5 * nm.z + (C.g - 0.5) * 0.8 + (0.5 - m.r) * 2.0), core);
rough = mix(rough, 0.85, max(max(core, rustH * 0.6), grime * 0.3)); por = 0.1 + 0.4 * core;
ao = 1.0 - 0.15 * halo * (1.0 - far);
let g = (nm.xy - 0.5) * 1.0 * (1.0 + core * 1.8) * (1.0 - 0.7 * calm);
n = bsBump(n, f, g);
s.model = vec4f(saturate(nm.z * 0.6 + 0.3 - chip * 0.25), nm.w, max(chip, rustH), 0.0);`,
});
