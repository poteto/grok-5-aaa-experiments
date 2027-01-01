import { close, open, strip } from './wgsl.js';

const TEX = { fx_lob: 'spd_lob', wp_n: 'spd_n' };

export function channels(code, name) {
  const re = new RegExp(`\\b${name}\\b`, 'g');
  let m,
    used = '',
    n = 0;
  while ((m = re.exec(code))) {
    const before = code.slice(Math.max(0, m.index - 40), m.index);
    if (/@in\s+tex3\s+$/.test(before)) continue;
    const call = /textureSampleLevel\s*\(\s*$/.exec(before);
    if (!call) return null;
    let a = m.index - call[0].length + call[0].lastIndexOf('('),
      b = close(code, a);
    if (b < 0) return null;
    let sw = null;
    for (let hop = 0; hop < 3 && b >= 0; hop++) {
      const rest = code.slice(b + 1, b + 80),
        s = /^\s*\.\s*([xyzwrgba]{1,4})\b/.exec(rest);
      if (s) {
        sw = s[1];
        break;
      }
      let k = b + 1,
        d = 0;
      for (; k < code.length; k++) {
        const ch = code[k];
        if (ch === '(') d++;
        else if (ch === ')') {
          if (!d) break;
          d--;
        } else if (ch === ';' || ch === '{' || ch === '}') {
          k = -1;
          break;
        }
      }
      if (k < 0 || k >= code.length) return null;
      a = open(code, k);
      if (a < 0) return null;
      const f = /(\w+)\s*$/.exec(code.slice(Math.max(0, a - 20), a));
      if (f && f[1] !== 'mix') return null;
      b = k;
    }
    if (!sw) return null;
    used += sw.replace(/r/g, 'x').replace(/g/g, 'y').replace(/b/g, 'z').replace(/a/g, 'w');
    n++;
  }
  return n ? [...new Set(used)].sort().join('') : '';
}

export function plan(code, live, region) {
  const copies = [];
  let body = code.slice(region[0], region[1]);
  let decl = '';
  for (const [name, to] of Object.entries(TEX)) {
    const ch = channels(live.slice(region[0], region[1]), name);
    if (!ch || !/^[xy]+$/.test(ch)) continue;
    body = body.replace(new RegExp(`(textureSampleLevel\\s*\\(\\s*)${name}\\b`, 'g'), `$1${to}`);
    decl += `@in tex3 ${to};\n`;
    copies.push({ name, to });
  }
  if (!copies.length) throw new Error('no two-channel noise reads found in the march');
  return { code: decl + code.slice(0, region[0]) + body + code.slice(region[1]), copies };
}

export const COPY = `@in tex3 spd_a; @out tex3 spd_o: rg8unorm;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) { if any(id >= textureDimensions(spd_o)) { return; } textureStore(spd_o, id, textureLoad(spd_a, vec3i(id), 0)); }`;

const copiers = new WeakMap();
export async function makeCopies(E, copies) {
  const g = E.g;
  if (copies.every(({ name, to }) => g.named[to]?.from === g.named[name])) return;
  if (!copiers.has(g)) copiers.set(g, g.compute('spd/copy', COPY));
  const cp = await copiers.get(g);
  for (const { name, to } of copies) {
    const s = g.named[name];
    if (g.named[to]?.from === s) continue;
    const d = s.t.depthOrArrayLayers,
      T = g.tex(s.w, s.h, 'rg8unorm', { d3: d, mips: s.mips });
    g.run((e) => {
      const c = e.beginComputePass();
      c.setPipeline(cp.pipe);
      for (let m = 0; m < s.mips; m++) {
        c.setBindGroup(0, cp.bind({ spd_a: s.mip(m), spd_o: T.mip(m) }));
        c.dispatchWorkgroups(
          Math.ceil(Math.max(1, s.w >> m) / 4),
          Math.ceil(Math.max(1, s.h >> m) / 4),
          Math.ceil(Math.max(1, d >> m) / 4),
        );
      }
      c.end();
    });
    T.from = s;
    g.named[to] = T;
  }
}
export function usable(E, copies) {
  if (!E.device.features.has('texture-formats-tier1')) throw new Error('device lacks rg8unorm storage');
  for (const { name } of copies) {
    const s = E.g.named[name];
    if (!s || s.format !== 'rgba8unorm' || s.t.dimension !== '3d')
      throw new Error(name + ' is not an rgba8unorm volume');
  }
}

export function adoptLobes(E, ...sources) {
  const g = E.g,
    T = g.named.spd_lob,
    s = g.named.fx_lob;
  if (!T || T.from !== s || !sources.every((c) => /^[xy]*$/.test(channels(strip(c), 'fx_lob') ?? '?'))) return;
  g.named.fx_lob = T;
  s.destroy();
}
