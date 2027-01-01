import { DOOR } from '../../../gen/arch-wing-plan.js';
import { rebody, f4 } from './woodA-util.js';

const HEAD = 'let f = bsFrame(si);';
const END = 's.model = vec4f(saturate(nm.z * 0.7 + 0.25 - chip * 0.25), nm.w, chip, 0.0);';
const BEND = 's.model = vec4f(nm.z, nm.w, tarn, 0.0);';
const TAIL = '// moss creeps out of damp hollows';
const ON = 'clamp(srfWoodAK() * (1.0 + srfWoodAD(0)), 0.0, 2.0)';
const Z = DOOR.face - 0.32;

const help = (L) => /* wgsl */ `
const srfWoodADoor = vec3f(${f4(DOOR.cx)}, ${f4(DOOR.spring)}, ${f4(Z)});
var<private> srfWoodAMoss: f32;
fn srfWoodADoorAt(q: vec2f, l: i32, lod: f32) -> vec4f {
  return srfLod(clamp(q, vec2f(0.002), vec2f(0.998)), ${L} + l, lod);
}
`;

const BODY = /* wgsl */ `
let K = ${ON}; let k1 = saturate(K);
let k = vec2f(2.5, 1.25); let q = (f.uv + vec2f(rnd * 5.3, rnd * 1.9)) * k;
let m = bsC(q, f, k); let nm = bsG(q, f, k); let far = smoothstep(0.004, 0.015, f.fp);
let p = vec2f(wp.x - srfWoodADoor.x, wp.y);
var c = base * mix(1.0, m.r * 2.0, 0.6) * (0.96 + 0.08 * A.r) * mix(vec3f(1.0), vec3f(1.0, 0.97, 0.9), B.g);
var loss = 0.0; var dirt = 0.0; var rub = 0.0; var under = 0.0; var lipg = vec2f(0.0); var hand = 0.0;
let more = srfWoodAD(3) + (K - 1.0); let shift = more * 0.08;
if (p.y < 2.2 && abs(p.x) < 1.27) {
  let t = vec2f((p.x + 1.28) / 2.56, (2.24 - p.y) / 2.24);
  let lod = log2(max(f.fp * 430.0, 1.0));
  let a = srfWoodADoorAt(t, 1, lod); let h = srfWoodADoorAt(t, 0, lod);
  let hz = step(abs(p.x), 0.105) * smoothstep(0.80, 0.86, p.y) * (1.0 - smoothstep(1.65, 1.75, p.y));
  hand = hz;
  let F = a.r + shift + (m.b - 0.5) * mix(0.10, 0.05, hz) * (1.0 - far);
  let w = mix(0.01 + a.b * 0.2, 0.2, hz) + f.fp * 6.0;
  let cov = saturate((0.8 - h.z) / 0.4 * (1.0 + more * 0.6));
  loss = mix(smoothstep(0.5 - w, 0.5 + w, F), cov, smoothstep(0.006, 0.02, f.fp) * 0.8 * (1.0 - a.b) * (1.0 - hz));
  under = smoothstep(0.44, 0.495, F) * 0.35 * (1.0 - far * 0.6) * (1.0 - a.b) * (1.0 - hz);
  dirt = a.g; rub = a.b;
  lipg = (h.xy - 0.5) * 2.0 * (1.0 - far);
} else {
  let low = 1.0 - smoothstep(0.0, 0.5, p.y - srfWoodADoor.y);
  let cl = tnoise4(p * 0.9 + 0.3);
  let e = clamp(0.04 + (cl.r - 0.5) * 0.9 + low * 0.18 + max(si.n.y, 0.0) * 0.06 + shift * 2.0, 0.0, 0.6);
  let w = 0.008 + f.fp * 5.0;
  loss = mix(smoothstep(1.0 - e - w, 1.0 - e + w, m.g) * step(0.01, e), e, far * 0.5);
  dirt = 0.12 + 0.35 * low + 0.25 * saturate(si.n.y) + 0.4 * saturate(gVary.w) + (cl.g - 0.45) * 0.8;
}
dirt = saturate(dirt * k1 * (1.0 + more * 0.4)); rub = saturate(rub * k1 * (1.0 + more * 0.4));
c *= 1.0 - dirt * vec3f(0.36, 0.39, 0.45);
c *= 1.0 - rub * vec3f(0.30, 0.33, 0.38);
c *= mix(vec3f(1.0), vec3f(1.15, 1.16, 1.18) * (1.0 + more * 0.07), k1);
c = mix(c, vec3f(0.30, 0.27, 0.22) * (0.9 + 0.2 * m.b), under);
let low = 1.0 - smoothstep(0.1, 0.6, p.y);
var bare = mix(vec3f(0.25, 0.185, 0.12), vec3f(0.17, 0.14, 0.105), low) * mix(m.b * mix(1.1, 0.6, hand) + mix(0.45, 0.7, hand), 1.0, far);
bare = mix(bare, vec3f(luma(bare)) * 1.25, 0.5 * rub);
alb = mix(c, bare, loss);
rough = mix(0.50 + 0.08 * B.r + (m.b - 0.5) * 0.2 + dirt * 0.2 - rub * 0.12, 0.82 - rub * 0.25, loss);
por = mix(0.1, 0.7, loss); spec = 0.4;
n = bsBump(n, f, (nm.xy - 0.5) * 2.0 * (0.3 + loss * 0.5) * (1.0 - 0.5 * far));
let g3 = vec3f(lipg.x, -lipg.y, 0.0) * 0.6;
n = norm_safe(n - (g3 - si.n * dot(g3, si.n)));
ao = 1.0 - 0.08 * dirt;
srfWoodAMoss = 0.8 * k1;
s.model = vec4f(saturate(nm.z * 0.7 + 0.25 - loss * 0.25), nm.w, loss, 0.0);`;

const BRASS = /* wgsl */ `
      let k = vec2f(6.0); let q = (f.uv + vec2f(rnd * 5.1, rnd * 2.3)) * k;
      let m = bsC(q, f, k); let nm = bsG(q, f, k); let far = smoothstep(0.002, 0.008, f.fp);
      let dx = wp.x - srfWoodADoor.x; let d = wp.z - srfWoodADoor.z;
      let o = vec2f(abs(dx) - 0.055, wp.y - 1.067);
      let busy = select(0.35, 1.0, dx > 0.0);
      let knob = smoothstep(0.05, 0.085, d);
      let grip = knob * (0.8 + 0.2 * smoothstep(0.005, 0.03, length(o)));
      let thumb = (1.0 - smoothstep(0.03, 0.09, length(o * vec2f(1.6, 0.8)))) * 0.5;
      let touch = saturate(max(grip, thumb) * busy + (m.b - 0.5) * 0.3);

      let pc = clamp(0.85 - touch * 0.95 + (m.g - 0.5) * 0.25 * (1.0 - far) + (0.5 - smoothstep(-0.12, 0.05, o.y)) * 0.15, 0.0, 1.0);
      let mott = (m.r - 0.5) * (1.0 - far);
      let bright = base * vec3f(1.45, 1.42, 1.35);
      let oxide = base * vec3f(0.62, 0.46, 0.36) * (1.0 + mott * 0.7);
      let crust = smoothstep(0.75, 1.0, pc) * (0.4 + 0.6 * saturate(m.g)) * (1.0 - knob);
      alb = mix(mix(bright, oxide, smoothstep(0.1, 0.7, pc)), vec3f(0.11, 0.15, 0.11), crust * 0.4);
      let pp = pc * 0.75;
      s.metalness = 0.03 + 0.94 * pow(1.0 - pp, 1.25) + 0.03;
      s.metalness = saturate(s.metalness);
      rough = 0.16 + 0.72 * pow(pp, 0.75) * 0.8 + (m.b - 0.5) * 0.12 * (1.0 - far) + far * 0.05;
      n = bsBump(n, f, (nm.xy - 0.5) * (0.4 + 1.2 * pc) * (1.0 - far));
      s.model = vec4f(nm.z, nm.w, pc, 0.0);`;

export default {
  textures: [{ name: 'woodA-door', h: 'woodA-door-h.jpg', m: 'woodA-door-m.jpg', gain: 5, cav: 1.0 }],
  materials(M, ctx) {
    const L = ctx.tex?.['woodA-door'];
    if (L == null) return false;
    const H = ctx.K.wgsl + help(L);
    const p = rebody(
      M.paint,
      HEAD,
      END,
      `f.fp > 0.0 && wp.z < srfWoodADoor.z + 0.3 && ${ON} > 0.0`,
      BODY,
      H,
      '    srfWoodAMoss = 0.0;',
    );
    if (!p) return false;
    M.paint = {
      ...p,
      wgsl: p.wgsl
        .replace('let moss = si.extra.y;', 'let moss0 = si.extra.y; var moss = moss0;')
        .replace(TAIL, () => 'moss = moss0 * (1.0 - srfWoodAMoss);\n  ' + TAIL),
    };
    const b = rebody(
      M.brass,
      HEAD,
      BEND,
      `f.fp > 0.0 && wp.z < srfWoodADoor.z + 0.3 && abs(wp.x - srfWoodADoor.x) < 0.2 && ${ON} > 0.0`,
      BRASS,
      H,
    );
    if (b) M.brass = b;
    return true;
  },
};
