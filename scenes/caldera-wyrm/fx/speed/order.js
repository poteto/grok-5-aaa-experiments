import { need } from './wgsl.js';
export function reorder(code) {
  const re =
    /@compute\s*@workgroup_size\(\s*8\s*,\s*8\s*(?:,\s*1\s*)?\)\s*fn\s+main\s*\(\s*@builtin\(global_invocation_id\)\s*(\w+)\s*:\s*vec3u\s*\)\s*\{/g;
  const all = [...code.matchAll(re)];
  need(all.length === 1 && (code.match(/@compute/g) || []).length === 1, 'entry point of the march changed');
  need(!/var<workgroup>|workgroupBarrier/.test(code), 'march uses workgroup memory');
  const m = all[0];
  return (
    code.slice(0, m.index) +
    `@compute @workgroup_size(64) fn main(@builtin(workgroup_id) spd_wg: vec3u, @builtin(local_invocation_index) spd_li: u32) {
  let ${m[1]} = vec3u(spd_wg.xy * 8u + vec2u((spd_li & 3u) | ((spd_li >> 3u) & 4u), (spd_li >> 2u) & 7u), spd_wg.z);` +
    code.slice(m.index + m[0].length)
  );
}
