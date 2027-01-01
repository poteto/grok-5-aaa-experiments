import { RG, NODES, NCH, NFAM, CH_FLOW, CH_DRIFT } from './field.js';
import { MW, MH } from '../anim/table.js';
import { MAX_LIMBS, LIMB_F } from './rig.js';

export const BASE = MW * MH;
export const LIMB_BASE = BASE + NCH * NODES * RG.frames;
export const TABLE_LEN = LIMB_BASE + (MAX_LIMBS * LIMB_F) / 2;
const f = (v) => (+v).toFixed(5);
const [nx, ny, nz] = RG.n;

export const DRAFT_UNIFORMS =
  ', dA: vec4f, dB: vec4f, dC: vec4f, dD: vec4f, dE: vec4f, dF: vec4f, dG: vec4f, dH: vec4f';
export const DRAFT_NU = 8;

const taps = [];
for (let c = 0; c < 8; c++) {
  const b = [c & 1, (c >> 1) & 1, c >> 2],
    off = (b[0] + nx * (b[1] + ny * b[2])) * RG.frames;
  const w = b.map((v, a) => (v ? 'u.' + 'xyz'[a] : '(1.0 - u.' + 'xyz'[a] + ')')).join(' * ');
  taps.push(
    `  { let a = spdTabAt(i + ${off}); let d = (spdTabAt(i + ${off + 1}) - a) * (${w}); o += a * (${w}); dv += d; }`,
  );
}

export const DRAFT_WGSL = /* wgsl */ `
var<private> draftVel: vec3f;
fn draftGain() -> f32 { return animAir.dA.x; }

var<private> draftCast: f32;
fn draftCastK() -> f32 { return select(1.0, animAir.dF.z, draftCast > 0.5); }
fn draftQuick() -> f32 { return select(1.0, 0.25, draftCast > 0.5); }
fn draftCell(p: vec3f) -> vec3f {
  return clamp((p - vec3f(${RG.o.map(f).join(', ')})) * vec3f(${RG.d.map((v) => f(1 / v)).join(', ')}), vec3f(0.0), vec3f(${f(nx - 1.001)}, ${f(ny - 1.001)}, ${f(nz - 1.001)}));
}
fn draftIdx(c: vec3i, ch: i32) -> i32 { return ${BASE} + (ch * ${NODES} + c.x + ${nx} * (c.y + ${ny} * c.z)) * ${RG.frames}; }
fn draftFrame(t: f32) -> f32 { return clamp((t - (${f(RG.t0)})) * ${f(RG.fps)}, 0.0, ${f(RG.frames - 1.001)}); }
fn draftRaw(p: vec3f, t: f32, ch: i32) -> vec4f {
  let g = draftCell(p); let c = vec3i(g); let u = g - vec3f(c);
  let ff = draftFrame(t); let fi = i32(ff); let s = ff - f32(fi);
  let i = draftIdx(c, ch) + fi;
  var o = vec4f(0.0); var dv = vec4f(0.0);
  ${taps.join('\n')}
  draftVel = dv.xyz * (${f(RG.fps)} * animAir.dA.x);
  o += dv * s;
  return o;
}
fn draftLimb(i: i32, k: i32) -> vec4f {
  let j = ${LIMB_BASE} + i * ${LIMB_F / 2} + k * 2; return vec4f(bitcast<vec2f>(animTab[j]), bitcast<vec2f>(animTab[j + 1]));
}

fn draftFlow(p: vec3f, t: f32) -> vec4f { return draftRaw(p, t, ${CH_FLOW}) * animAir.dA.x; }

fn draftBend(p: vec3f, t: f32, fam: u32) -> vec4f { return draftRaw(p, t, i32(min(fam, ${NFAM - 1}u))) * animAir.dA.x; }

fn draftDrift(p: vec3f, t: f32) -> vec4f { let d = draftRaw(p, t, ${CH_DRIFT}); return vec4f(d.xyz * animAir.dA.x, d.w); }
`;
