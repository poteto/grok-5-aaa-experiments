import { MAX_BOXES } from './room.js';

export const U_VEC4 = 6 + MAX_BOXES * 2;

const COMMON = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
struct IU {
  eye: vec4f,
  fwd: vec4f,
  right: vec4f,
  up: vec4f,
  res: vec4f,
  k: vec4f,
  box: array<vec4f, ${MAX_BOXES * 2}>,
};
@group(0) @binding(0) var<uniform> u: IU;
@group(0) @binding(1) var tD: texture_depth_2d;
@group(0) @binding(2) var tA: texture_2d<f32>;

fn flag(b: u32) -> bool { return (u32(u.k.w) & b) != 0u; }
fn inRoom(px: vec2i, d: f32) -> bool {
  if (d <= 0.0) { return false; }
  let uv = (vec2f(px) + 0.5) * u.res.zw;
  let n = vec2f(uv.x * 2.0 - 1.0 - u.right.w, 1.0 - uv.y * 2.0 - u.up.w);
  let p = u.eye.xyz + (u.fwd.xyz + u.right.xyz * n.x + u.up.xyz * n.y) * (u.fwd.w / d);
  let cnt = i32(u.eye.w);
  for (var i = 0; i < cnt; i++) {
    if (all(p >= u.box[i * 2].xyz) && all(p <= u.box[i * 2 + 1].xyz)) { return true; }
  }
  return false;
}
fn owned(a: vec4f) -> bool { return a.w < -0.5; }
fn inside(px: vec2i, d: f32, a: vec4f) -> bool { return d > 0.0 && (owned(a) || inRoom(px, d)); }
`;

export const DIM_WGSL =
  COMMON +
  /* wgsl */ `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  if (inside(px, textureLoad(tD, px, 0), textureLoad(tA, px, 0))) { discard; }
  return vec4f(vec3f(u.k.x), 1.0);
}`;

export const RESTORE_WGSL =
  COMMON +
  /* wgsl */ `
@group(0) @binding(3) var tC: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  if (!inside(px, textureLoad(tD, px, 0), textureLoad(tA, px, 0))) { discard; }
  return vec4f(textureLoad(tC, px, 0).rgb, u.k.y);
}`;

export const FINISH_WGSL =
  COMMON +
  /* wgsl */ `
@group(0) @binding(3) var tC: texture_2d<f32>;
struct FO { @location(0) c: vec4f, @location(1) a: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> FO {
  let px = vec2i(fc.xy);
  var c = textureLoad(tC, px, 0);
  var a = textureLoad(tA, px, 0);
  let d = textureLoad(tD, px, 0);
  let own = owned(a);
  let ins = inside(px, d, a);
  if (flag(1u) && !ins) { c = vec4f(c.rgb * u.k.x, c.a); }
  if (flag(8u)) {
    c = vec4f(select(vec3f(0.6, 0.1, 0.1), select(vec3f(0.1, 0.2, 0.6), vec3f(0.1, 0.5, 0.1), own), ins) * u.k.z, 1.0);
  }
  if (own) { a.w = max(-a.w - 1.0, 0.0); }
  if (flag(4u) && ins && a.z < 3.5) { a.z = 16.0 + select(saturate(a.z), 2.0, a.z < -0.01); }
  return FO(c, a);
}`;

export const CLEAN_WGSL =
  COMMON +
  /* wgsl */ `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  var a = textureLoad(tA, vec2i(fc.xy), 0);
  if (owned(a)) { a.w = max(-a.w - 1.0, 0.0); }
  return a;
}`;

export function markCode(code, entry = 'fs') {
  const m = new RegExp(`@fragment\\s+fn\\s+${entry}\\s*\\(`).exec(code);
  if (!m) return null;
  let i = m.index + m[0].length,
    d = 1;
  const a0 = i;
  while (d && i < code.length) {
    const c = code[i++];
    if (c === '(') d++;
    else if (c === ')') d--;
  }
  const args = code.slice(a0, i - 1),
    open = code.indexOf('{', i);
  const ret = /^\s*->\s*(\w+)\s*$/.exec(code.slice(i, open))?.[1];
  if (!ret || (ret !== 'SurfaceOut' && !new RegExp(`alias\\s+${ret}\\s*=\\s*SurfaceOut\\s*;`).test(code))) return null;
  if (/struct\s+SurfaceOut\b/.test(code) || /\/\/|\/\*/.test(args)) return null;
  const parts = [];
  let depth = 0,
    cur = '';
  for (const ch of args) {
    if (ch === '(' || ch === '<') depth++;
    if (ch === ')' || ch === '>') depth--;
    if (ch === ',' && !depth) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  const inner = [],
    names = [];
  for (const a of parts.map((s) => s.trim()).filter(Boolean)) {
    const s = a.replace(/@\w+(\s*\([^)]*\))?/g, '').trim(),
      k = /^(\w+)\s*:\s*(.+)$/s.exec(s);
    if (!k) return null;
    inner.push(s);
    names.push(k[1]);
  }
  return (
    code.slice(0, m.index) +
    `fn vk_inMarked(${inner.join(', ')}) -> ${ret} ` +
    code.slice(open) +
    `
@fragment fn ${entry}(${args}) -> ${ret} {
  var vk_io = vk_inMarked(${names.join(', ')});
  if (frame.viewKind == 0.0 && !vk_DEPTH_ONLY) { vk_io.vk_aux.w = -1.0 - saturate(vk_io.vk_aux.w); }
  return vk_io;
}
`
  );
}
