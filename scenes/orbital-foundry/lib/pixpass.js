import { __fitIn } from './fit-twin-2.js';
const FMT = {
  rgba8unorm: [8, 1, 'vec4f'],
  r8unorm: [1, 1, 'vec4f'],
  rgba16float: [8, 2, 'vec4f'],
  rg16float: [4, 2, 'vec4f'],
  r16float: [2, 2, 'vec4f'],
  r32float: [4, 4, 'vec4f'],
  rg32float: [8, 4, 'vec4f'],
  rgba32float: [16, 4, 'vec4f'],
  r32uint: [4, 4, 'vec4u'],
  rg32uint: [8, 4, 'vec4u'],
  rgba32uint: [16, 4, 'vec4u'],
};
const TRI_ = 'vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1)';
function close(s, i) {
  const o = s[i],
    c = o === '(' ? ')' : '}';
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === o) d++;
    else if (s[k] === c && !--d) return k + 1;
  }
  throw new Error('unbalanced');
}
function split(s) {
  const out = [];
  let d = 0,
    a = 0;
  for (let k = 0; k < s.length; k++) {
    if (s[k] === '(') d++;
    else if (s[k] === ')') d--;
    else if (s[k] === ',' && !d) {
      out.push(s.slice(a, k).trim());
      a = k + 1;
    }
  }
  out.push(s.slice(a).trim());
  return out;
}

function fillsAll(body, name) {
  let b = body.trim().replace(/^(?:let\s+\w+\s*=[^;{}]*;\s*)?if\s*\([^{};]*>[^{};]*\)\s*\{\s*return;\s*\}/, '');
  const store = `fpx_on = true; fpx_${name} =`;
  b = b.replace(new RegExp(store + '[^;{}]*;\\s*return;', 'g'), '');
  if (/\breturn\b/.test(b)) return false;
  const branch = /^if\s*\(\w+\)\s*\{/.exec(b.trim());
  if (branch) {
    const o = b.indexOf('{'),
      e = close(b, o),
      rest = b.slice(e).trim();
    const m = /^else\s*\{/.exec(rest);
    return (
      !!m &&
      close(rest, m[0].length - 1) === rest.length &&
      fillsAll(b.slice(o + 1, e - 1), name) &&
      fillsAll(rest.slice(m[0].length, -1), name)
    );
  }
  const last = b.lastIndexOf(store);
  if (last < 0 || !/^[^{}]*?;\s*$/.test(b.slice(last))) return false;
  const pre = b.slice(0, last).trimEnd();
  return (
    (pre.match(/\{/g) || []).length === (pre.match(/\}/g) || []).length && !pre.endsWith(')') && !/\belse$/.test(pre)
  );
}
const ENTRY = /@compute\s*@workgroup_size\(([^)]*)\)\s*fn\s+(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)\s*\{/g;
const DECL =
  /@group\((\d+)u?\)\s*@binding\((\d+)u?\)\s*var\s+(\w+)\s*:\s*texture_storage_2d<\s*(\w+)\s*,\s*write\s*>\s*;/g;
/* 
                                                                        
                                                                                                            
                                                                                                          
                                                                                                                       
                                                                                       
                                                                                                                   
                                                                               
 */
export function pixelSource(code, entry, opts = {}) {
  try {
    let src = code.replace(/\/\/[^\n]*/g, '').replace(/\/\*[^]*?\*\//g, '');
    if (/\bfpx_/.test(src)) return null;
    const all = [];
    src = src.replace(
      DECL,
      (m, g, b, name, format) => (all.push({ group: +g, binding: +b, name, format }), `/*${all.length - 1}*/`),
    );
    if (!all.length) return null;
    const spare = [];
    src = src.replace(
      /@group\(\d+u?\)\s*@binding\(\d+u?\)\s*var\s+(\w+)\s*:\s*texture_storage[^;]*;/g,
      (m, n) => (spare.push(n), ''),
    );
    if (/texture_storage/.test(src)) return null;
    let body = null,
      g = '',
      rest = '',
      at = 0,
      m;
    const re = new RegExp(ENTRY.source, 'g');
    while ((m = re.exec(src))) {
      const open = m.index + m[0].length - 1,
        end = close(src, open);
      rest += src.slice(at, m.index);
      at = end;
      if (m[2] !== entry) continue;
      const p = /^@builtin\(global_invocation_id\)\s*(\w+)\s*:\s*vec3(?:u|<u32>)$/.exec(m[3].trim());
      if (!p) return null;
      g = p[1];
      body = src.slice(open + 1, end - 1);
      rest += '/*body*/';
    }
    rest += src.slice(at);
    if (
      body == null ||
      /@compute|workgroup|atomic|read_write/.test(rest.replace('var<storage, read_write> tx_fb:', '')) ||
      (!opts.anyShape && /textureStore/.test(rest))
    )
      return null;
    if (spare.some((n) => new RegExp(`(?<![\\w.])${n}\\b`).test(rest + body))) return null;
    const sq = (s) => s.replace(/\s+/g, '').replace(/^vec2(?:[iu]|<[iu]32>)?\((.*)\)$/, '$1');
    const own = new Set([sq(opts.offset ? `${g}.xy+${opts.offset}` : `${g}.xy`)]);
    for (const x of body.matchAll(/let\s+(\w+)\s*(?::[^=;{}]*)?=\s*([^;{}]*);/g)) if (own.has(sq(x[2]))) own.add(x[1]);
    const SPLIT = '\u0000';
    if (opts.anyShape) {
      body = rest.replace('/*body*/', () => SPLIT + body + SPLIT);
      rest = '/*body*/';
    }
    const at_ = [];
    for (let i; (i = body.indexOf('textureStore(')) >= 0;) {
      const p = i + 12,
        q = close(body, p),
        [t, where, v, more] = split(body.slice(p + 1, q - 1));
      if (more !== undefined || !(opts.anyShape || own.has(sq(where))) || !all.some((o) => o.name === t)) return null;
      const w = `fpx_on = true; fpx_${t} = ${v}`;
      at_.push([t, i, i + w.length]);
      body = body.slice(0, i) + w + body.slice(q);
    }
    const outs = all.filter((o) => at_.some((w) => w[0] === o.name));
    if (!outs.length) return null;
    if (!opts.anyShape) {
      const done = (b) => {
        const ok = outs.length < 2 || !b.w.length || (b.w.length === outs.length && new Set(b.w).size === outs.length);
        b.w = [];
        return ok;
      };
      const stack = [{ w: [] }];
      let k = 0;
      const feed = (to) => {
        for (const m of body.slice(k, to).matchAll(/[{}]|\b(?:return|break|continue)\b/g)) {
          const at = k + m.index;
          if (m[0] === '{')
            stack.push({
              w: [],
              loop: /(^|[;{}])\s*(for\s*\([^;{}]*;[^;{}]*;[^;{}]*\)|while\b[^;{}]*|loop)\s*$/.test(
                body.slice(Math.max(0, at - 400), at),
              ),
            });
          else if (m[0] === '}') {
            if (!done(stack.pop())) return false;
          } else {
            let d = stack.length - 1;
            while (d > 0 && (m[0] === 'return' || !stack[d].loop)) {
              if (!done(stack[d--])) return false;
            }
            if (!done(stack[d])) return false;
          }
        }
        return true;
      };
      for (const [t, i, e] of at_) {
        if (!feed(i) || !/(^|[;{}])\s*$/.test(body.slice(k, i))) return null;
        stack.at(-1).w.push(t);
        k = e;
      }
      if (!feed(body.length) || !done(stack[0])) return null;
    }
    const full = !!opts.full && !opts.offset && !opts.anyShape && outs.length === 1 && fillsAll(body, outs[0].name);
    if (full) body = body.replaceAll('fpx_on = true; ', '');
    let bytes = 0;
    for (const o of outs) {
      const f = FMT[o.format];
      if (!f) return null;
      o.type = f[2];
      bytes = Math.ceil(bytes / f[1]) * f[1] + f[0];
      const td = `textureDimensions(${o.name})`;
      if (body.includes(td)) {
        if (!opts.dims) return null;
        body = body.split(td).join(`(${opts.dims})`);
      }
    }
    for (const o of all) if (new RegExp(`\\btexture\\w*\\(\\s*${o.name}\\b`).test(body)) return null;
    if (opts.anyShape) {
      const [a, b, c] = body.split(SPLIT);
      body = b;
      rest = a + '/*body*/' + c;
    }
    src = rest
      .replace(/\/\*(\d+)\*\//g, (_, i) =>
        outs.includes(all[i]) ? `var<private> fpx_${all[i].name}: ${all[i].type};` : '',
      )
      .replace('/*body*/', () => `fn fpx_body(${g}: vec3u) {${body}}`);
    if (!/derivative_uniformity/.test(src)) src = 'diagnostic(off, derivative_uniformity);\n' + src;
    src +=
      `
${full ? '' : 'var<private> fpx_on: bool;\n'}struct fpx_O { ${outs.map((o, i) => `@location(${i}) o${i}: ${o.type}`).join(', ')} }
` +
      (opts.mode
        ? `struct fpx_V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) m: u32 }
@vertex fn fpx_vs(@builtin(vertex_index) i: u32, @builtin(instance_index) m: u32) -> fpx_V { return fpx_V(${TRI_}, m); }
@fragment fn fpx_fs(fv: fpx_V) -> fpx_O {
  let p = fv.p; ${opts.mode} = fv.m != 0u;`
        : `@vertex fn fpx_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return ${TRI_}; }
@fragment fn fpx_fs(@builtin(position) p: vec4f) -> fpx_O {`) +
      `
  fpx_body(vec3u(vec2u(p.xy)${opts.offset ? ` - vec2u(${opts.offset})` : ''}, 0u));
${full ? '' : '  if (!fpx_on) { discard; }\n'}  return fpx_O(${outs.map((o) => 'fpx_' + o.name).join(', ')});
}`;
    return { source: src, outs, bytes, full };
  } catch {
    return null;
  }
}
export function pixelBind(device, k, entries, group = 0, mode = 0) {
  const layout = k.getBindGroupLayout(group);
  const mine = k.pixel ? k.outs.map((o, i) => ({ ...o, i })).filter((o) => o.group === group) : [];
  if (!mine.length) return device.createBindGroup({ layout, entries });
  const att = mine.map((o) => {
    const r = entries.find((e) => e.binding === o.binding).resource;
    return [o.i, r.createView ? r.createView() : r];
  });
  const b = {
    g: device.createBindGroup({ layout, entries: entries.filter((e) => !mine.some((o) => o.binding === e.binding)) }),
    att,
    desc: null,
    mode,
  };
  const a = [];
  for (const [i, view] of att) a[i] = { view, loadOp: k.full ? 'clear' : 'load', storeOp: 'store' };
  b.desc = { colorAttachments: a };
  return b;
}
/*                                                                                        */
export function pixelRun(enc, k, groups, x, y, label = '', tile = null) {
  if (__fitIn) {
    if (k.opticsRun) return k.opticsRun(enc, groups[0]);
  }
  if (!k.pixel) {
    const p = enc.beginComputePass({ label });
    p.setPipeline(k);
    groups.forEach((g, i) => p.setBindGroup(i, g));
    p.dispatchWorkgroups(x, y);
    p.end();
    return;
  }
  let b = groups[0];
  for (const g of groups) if (g.att) b = g;
  b.desc.label = label;
  const p = enc.beginRenderPass(b.desc);
  p.setPipeline(k.pipe);
  groups.forEach((g, i) => p.setBindGroup(i, g.g || g));
  if (tile) p.setScissorRect(tile[0], tile[1], tile[2], tile[3]);
  p.draw(3, 1, 0, b.mode);
  p.end();
}
export const pixelList = (device, k, list, group = 0, mode = 0) =>
  __fitIn
    ? k.opticsBind
      ? k.opticsBind(list)
      : pixelBind(
          device,
          k,
          list.map((r, binding) => ({
            binding,
            resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
          })),
          group,
          mode,
        )
    : pixelBind(
        device,
        k,
        list.map((r, binding) => ({
          binding,
          resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
        })),
        group,
        mode,
      );
