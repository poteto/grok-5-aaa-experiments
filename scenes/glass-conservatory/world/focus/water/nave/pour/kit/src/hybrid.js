import { f, v3 } from './gpu.js';

export const HYB = {
  skirt: 0.15,
  clear: 0.85,
  clearL: 0.4,
  gaps: 1.0,
  tsc: 0.85,
  elong: 2.6,
  body: 1.15,
  side2: 0.0,
  bulk: 0.22,
  lumpS: 0.2,
  fillW: 0.58,
  gapT: 0.38,
  crispW: 0.22,
  reliefW: 1.0,
  wetW: 1.0,
  edgeW: 1.0,
  gshade: 1.0,
  strand: 0.8,
  dark: 0.6,
  churnS: 0.0,
  foamS: 1.0,
  halo: 1.2,
  churnW: 0.88,
  warp: 1.0,
  grainMix: 1.0,
  coreW2: 0.1,
  laneW: 0.6,
  smoothG: 1.0,
  mouth: 1.0,
  glintW: 1.4,
  glassR: 0.8,
  conW: 1.45,
  lobes: 1.0,
  crest: 1.3,
  heave: 1.2,
  tuft: 1.0,
};
export const HYB_KEYS = Object.keys(HYB);

export function hybridCode(axis, lip, land, loop, dir) {
  const N = 16,
    rows = [];
  for (let i = 0; i < N; i++) {
    const y = (i / (N - 1)) * axis.top,
      q = Math.min(axis.N - 1, Math.max(0, (y / axis.top) * axis.N - 0.5)),
      a = Math.min(axis.N - 2, Math.floor(q)),
      u = q - a;
    const g = (k) => axis.data[a * 8 + k] * (1 - u) + axis.data[(a + 1) * 8 + k] * u;
    rows.push(`vec4f(${[g(0), g(1), g(2), g(3)].map(f).join(', ')})`);
  }
  const k0 = 24;
  const acc = HYB_KEYS.map((k, i) => `fn u_${k}() -> f32 { return F.k${k0 + (i >> 2)}.${'xyzw'[i & 3]}; }`).join('\n');
  return /* wgsl */ `
${acc}
const MOUTH = ${f(dir[3] ?? 0.04)}; const OPENT = ${f((dir[3] ?? 0.04) < lip[0] - 0.2 ? 1 : 0)}; const HLIP = ${v3(lip)}; const HLAND = vec2f(${f(axis.data[0] + 0.06)}, ${f(axis.data[1])}); const HLOOP = ${f(loop)};
const HTOP = ${f(axis.top)}; const HDIR = ${v3(dir.slice(0, 3))}; const HDIRN = ${v3([-dir[1], dir[0], 0])};
var<private> FAXT: array<vec4f, ${N}> = array<vec4f, ${N}>(${rows.join(', ')});

fn fax(y: f32) -> vec4f {
  let q = clamp(y / HTOP * ${N - 1}.0, 0.0, ${N - 1}.0 - 0.001); let i = i32(q);
  var a = mix(FAXT[i], FAXT[i + 1], q - f32(i));
  a.x += max(0.28 - y, 0.0) * 0.3;
  return a;
}

fn lrate(s: f32) -> f32 { if (HLOOP > 0.0) { return max(round(s * HLOOP), 1.0) / HLOOP; } return s; }
const MSCALE = 3.0;

fn mcoord(p: vec3f, a: vec4f) -> vec3f {
  var age = a.w; var across = p.x - a.x;
  if (OPENT > 0.5 && p.y > HLIP.y - 0.3) {
    let c0 = vec2f(HLIP.x - 0.3, HLIP.y - 0.15);
    let dv = p.xy - c0;
    let ang = atan2(dv.x, dv.y);
    let s = select(ang * 0.32, dv.x, dv.x < 0.0);
    let k = (1.0 - smoothstep(0.9, 1.5, ang)) * smoothstep(HLIP.y - 0.3, HLIP.y - 0.15, p.y);
    let a0 = fax(c0.y + 0.05).w;
    age = mix(age, a0 + (s - 0.45) / 2.4, k);
    across = mix(across, 0.0, k);
  }
  return vec3f(across, (now() - age) * MSCALE, p.z - a.y);
}
fn inTrough(p: vec3f) -> f32 {
  return OPENT * (1.0 - smoothstep(HLIP.x - 0.12, HLIP.x + 0.1, p.x)) * smoothstep(HLIP.y - 0.3, HLIP.y - 0.15, p.y);
}
fn mtex(m: vec3f, s: f32, k: f32, off: f32) -> vec4f {
  let sy = lrate(s / k * MSCALE) / MSCALE;
  return textureSampleLevel(noiseT, rep, vec3f(m.x * s, m.y * sy, m.z * s) + off, 0.0) - 0.5;
}

fn bulkAt(p: vec3f, v: vec3f) -> vec3f {
  let a = fax(p.y);
  let o = p.xz - a.xy; let d = length(o);
  let w = smoothstep(HLIP.x - 0.1, HLIP.x + 0.1, p.x) * smoothstep(0.03, 0.3, p.y - POOLY) * (1.0 - smoothstep(a.z * 1.6, a.z * 2.6, d)) * smoothstep(0.5, 1.8, -v.y);
  let tr = (1.0 - smoothstep(HLIP.x + 0.05, HLIP.x + 0.25, p.x)) * smoothstep(HLIP.y - 0.3, HLIP.y - 0.1, p.y);
  var q = p;
  if (tr > 0.0) {
    let ph = now() * 6.2832 * lrate(1.7) - p.x * 9.0;
    let sw = sin(ph + p.z * 5.0) * 0.6 + sin(now() * 6.2832 * lrate(2.6) - p.x * 13.0 - p.z * 9.0 + 1.0) * 0.4;
    let top = smoothstep(HLIP.y - 0.12, HLIP.y + 0.1, p.y - max(HLIP.x - p.x, 0.0) * 0.5);
    q += HDIRN * sw * 0.014 * u_crest() * tr * mix(0.2, 1.0, top) * smoothstep(HLIP.x - 0.5, HLIP.x - 0.25, p.x);
  }
  if (w <= 0.0) { return q; }
  let od = o / max(d, 1e-3) * 0.12;
  let m0 = mcoord(p, a);
  let m = vec3f(od.x, m0.y, od.y);
  let n = mtex(m, 1.8, 1.6, 0.21);
  let n2 = mtex(m, 3.6, 1.8, 0.63);
  let grow = smoothstep(-0.05, 0.2, a.w);
  var lp = clamp(n.x * 3.6 + n.z * 2.4 + n2.x * 1.6 + n2.z * 1.0, -1.2, 1.2);
  lp = select(lp * 0.6, lp, lp > 0.0);
  let k = (u_bulk() * (0.4 + 0.6 * grow) + u_lumpS() * lp * (0.4 + 0.6 * grow)) * w;
  let push = o / max(d, 1e-3) * min(d, a.z * 1.15) * k * (1.0 - 0.5 * smoothstep(a.z * 1.15, a.z * 1.6, d));
  return q + vec3f(push.x, 0.0, push.y);
}

fn whiteAt(p: vec3f, a: vec4f, aer: f32) -> f32 {
  let o = p.xz - a.xy;
  let dn = max(HLIP.y + 0.15 - p.y, 0.0) * mix(1.0, smoothstep(HLIP.x - 0.3, HLIP.x, p.x), OPENT);
  let side = smoothstep(-0.12, 0.12, o.y * 0.8 - o.x * 0.5);
  let wn = mtex(mcoord(p, a), 2.2, 2.5, 0.57);
  let reach = u_clearL() * mix(1.0 - u_side2(), 1.0 + u_side2() * 1.2, side) * clamp(1.0 + wn.x * 1.5, 0.6, 1.4);
  let g = (1.0 - smoothstep(reach * 0.1, reach * 1.7, dn)) * u_clear();
  let solved = clamp((aer - 0.5) * 0.3, -0.06, 0.08);
  return saturate(u_fillW() + solved - g * 0.5 + 0.06 * smoothstep(0.4, 1.1, dn));
}

fn clumpAt(m: vec3f) -> f32 {
  let s = u_tsc(); let k = u_elong();
  let w = mtex(m, 1.4 * s, k * 1.1, 0.13);
  let q = m + vec3f(w.x, w.y * 2.0, w.y) * 0.06 * u_warp();
  let a = mtex(q, 2.4 * s, k, 0.0);
  let b = mtex(q, 5.3 * s, k * 1.1, 0.41);
  let streaky = a.z * 1.8 + a.x * 1.8 + b.z * 1.2 + b.x * 1.0;
  let l0 = mtex(q, 1.5 * s, 1.4, 0.67);
  let l1 = mtex(q, 2.3 * s, 1.3, 0.29);
  let l2 = mtex(q, 4.4 * s, 1.4, 0.83);
  let big = smoothstep(-0.12, 0.12, w.z);
  let lobed = mix(l1.z * 2.2 + l2.z * 2.0 + l1.x * 1.0, l0.z * 2.4 + l1.z * 1.8 + l0.x * 0.8 + l2.z * 1.0, big) - 0.25;
  let sel = mix(0.2, 0.75, smoothstep(-0.15, 0.15, w.y)) * saturate(u_lobes());
  let mixd = mix(streaky, lobed, sel) * inverseSqrt(sel * sel + (1.0 - sel) * (1.0 - sel));
  return (mixd + (w.x * 2.0 + w.z * 1.0) * u_laneW() + 0.1) * 0.8;
}
`;
}
