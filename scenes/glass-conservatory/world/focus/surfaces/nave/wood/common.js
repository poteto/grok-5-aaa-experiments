import { WLIB, BLIB } from '../../bkit.js';
import { TANK } from '../../../../gen/arch-wing-plan.js';

export const TAIL = '// moss creeps out of damp hollows';
export const f = (v) => (+v).toFixed(4);

export function insert(m, body, help, post = '', mossK = '') {
  let s = m?.wgsl;
  if (!s || !s.includes(TAIL)) return null;
  s = s.replace(TAIL, () => `{\n${body}\n}\n  ` + TAIL);
  if (mossK) {
    const j = s.indexOf(TAIL),
      e = s.indexOf('return s;', j);
    s =
      s.slice(0, j) +
      s
        .slice(j, e)
        .replace(/\bmoss \* 0\.6\b/, `(moss * ${mossK}) * 0.6`)
        .replace('smoothstep(0.0, 0.15, moss)', `smoothstep(0.0, 0.15, moss * ${mossK})`) +
      s.slice(e);
  }
  if (post) {
    const a = 's.albedo = alb; s.roughness = rough;';
    if (s.includes(a))
      s = s
        .replace(a, () => a)
        .replace(/(s\.albedo = alb; s\.roughness = rough;[^\n]*?s\.n = n;)/, (x) => x + `\n  { ${post} }`);
  }
  return {
    ...m,
    wgsl: s + (s.includes('struct SrfF ') ? '' : WLIB) + (s.includes('fn srfAdd(') ? '' : BLIB) + '\n' + help + '\n',
  };
}

const BX = TANK.bx1 + 0.05 + 0.69,
  BZ = TANK.cz + 1.85 - 0.45;

export const lib = (K) =>
  K.wgsl +
  /* wgsl */ `
fn srfNaveWoodS(i: i32) -> f32 { return clamp(srfNaveWoodK() * (1.0 + srfNaveWoodD(i)), 0.0, 2.0); }
fn srfNaveWoodN(p: vec2f) -> vec4f { return tnoise4(p) - vec4f(0.552, 0.445, 0.529, 0.515); }
// coverage of a ranked order field: share c of the surface lies below the threshold
fn srfNaveWoodCov(o: f32, c: f32, w: f32) -> f32 {
  return saturate((c - o) / max(w, 0.004) + 0.5) * smoothstep(0.0, 0.03, c);
}
fn srfNaveWoodLod(dx: vec2f, dy: vec2f) -> f32 {
  let a = length(dx); let b = length(dy); return log2(max(max(max(a, b) * 0.35, min(a, b)) * 1024.0, 1.0));
}

fn srfNaveWoodG(q: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let across = max(abs(dx.x), abs(dy.x)); let along = max(abs(dx.y), abs(dy.y));
  let lod = log2(max(max(across, along * 0.15) * 1024.0, 1.0));
  return 0.5 * (srfLod(q + vec2f(0.0, along * 0.25), l, lod) + srfLod(q - vec2f(0.0, along * 0.25), l, lod));
}

fn srfNaveWoodStrip(a: f32, t: f32, strip: f32) -> vec2f {
  return vec2f((strip + clamp(a / 0.24, 0.012, 0.988)) * 0.25, t / 1.6);
}
const srfNaveWoodGS = vec2f(1.0417, 0.625);
fn srfNaveWoodBarrow(wp: vec3f) -> vec3f {
  let d = wp.xz - vec2f(${f(BX)}, ${f(BZ)}); return vec3f(d.x * 0.5403 - d.y * 0.8415, wp.y, d.x * 0.8415 + d.y * 0.5403);
}
fn srfNaveWoodInBarrow(b: vec3f) -> bool { return b.x > -1.0 && b.x < 0.95 && abs(b.z) < 0.42 && b.y < 0.8; }
fn srfNaveWoodBell(x: f32) -> f32 { return exp(-x * x); }
fn srfNaveWoodTilt(n: vec3f, n0: vec3f, g: vec3f) -> vec3f { return norm_safe(n - (g - n0 * dot(g, n0))); }
`;
