//
//
//
//

const SHIFT = 24;
const TYPES = {
  f32: ['x', '0'],
  vec2f: ['xy', '00'],
  vec3f: ['xyz', '0'],
  vec4f: ['xyzw', ''],
  u32: ['x', '0'],
  vec2u: ['xy', '00'],
  vec3u: ['xyz', '0'],
  vec4u: ['xyzw', ''],
};

const clean = (s) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
function closeOf(s, i, a = '{', b = '}') {
  let d = 0;
  for (; i < s.length; i++) {
    if (s[i] === a) d++;
    else if (s[i] === b && !--d) return i;
  }
  return -1;
}
function split(s) {
  const out = [];
  let d = 0,
    f = 0;
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '<') d++;
    else if (c === ')' || c === '>') d--;
    else if ((c === ',' || i === s.length) && !d) {
      const p = s.slice(f, i).trim();
      if (p) out.push(p);
      f = i + 1;
    }
  }
  return out;
}
// '@location(0) @interpolate(flat) a: vec4f' -> { attr, name, type }
function field(p) {
  const m = /^((?:@\w+(?:\([^)]*\))?\s*)*)(\w+)\s*:\s*(.+)$/s.exec(p.trim());
  return (
    m && {
      attr: m[1].trim(),
      name: m[2],
      type: m[3].replace(/\s/g, '').replace(/^vec(\d)<(f32|u32)>$/, (_, n, t) => `vec${n}${t[0]}`),
    }
  );
}
const splitTop = (s) => {
  const out = [];
  let d = 0,
    start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') {
      if (!d) {
        i = closeOf(s, i);
        if (i < 0) return null;
        if (s[i + 1] === ';') i++;
        out.push(s.slice(start, i + 1).trim());
        start = i + 1;
      } else d++;
    } else if (c === ';' && !d) {
      out.push(s.slice(start, i + 1).trim());
      start = i + 1;
    } else if (c === '(') d++;
    else if (c === ')') d--;
  }
  return out.filter(Boolean);
};
const nameOf = (decl) => /(?:^|[\s)>])(?:fn|struct|const|override|alias|var(?:<[^>]*>)?)\s+(\w+)/.exec(decl)?.[1];

function parseEntry(decl) {
  const at = /\bfn\s+(\w+)\s*/.exec(decl),
    o = decl.indexOf('(', at.index),
    c = closeOf(decl, o, '(', ')'),
    b = decl.indexOf('{', c);
  const params = split(decl.slice(o + 1, c)).map(field);
  if (params.some((p) => !p)) return null;
  return {
    name: at[1],
    params,
    ret: decl
      .slice(c + 1, b)
      .replace(/^\s*->/, '')
      .trim(),
    body: decl.slice(b),
  };
}

//
function module_(code, vs, fs, consts = {}) {
  const decls = splitTop(clean(code));
  if (!decls) return null;
  const map = new Map();
  for (const d of decls) {
    const n = nameOf(d);
    if (!n) return null;
    map.set(n, d);
  }
  const need = new Set(),
    walk = (n) => {
      if (need.has(n) || !map.has(n)) return;
      need.add(n);
      for (const m of map.get(n).matchAll(/(?<![.\w])([A-Za-z_]\w*)/g)) walk(m[1]);
    };
  walk(vs);
  walk(fs);
  let used = decls.filter((d) => need.has(nameOf(d)));
  const V = parseEntry(map.get(vs) || 'fn x(){return;}'),
    F = parseEntry(map.get(fs) || 'fn x(){return;}');
  if (!V || !F || !/^@location\(0\)\s*vec4f$|^@location\(0\)\s*vec4<f32>$/.test(F.ret)) return null;
  const all = used.join('\n');
  if (
    /dpdx|dpdy|fwidth|textureSample\(|@group\(\s*[1-9]|diagnostic|requires|enable /.test(all) ||
    (all.match(/@(vertex|fragment|compute)/g) || []).length !== 2
  )
    return null;
  //
  for (const d of used)
    if (d.startsWith('struct'))
      for (const m of d.slice(d.indexOf('{')).matchAll(/(\w+)\s*:/g)) if (need.has(m[1])) return null;
  //
  let io,
    ioStruct = null;
  if (/^@builtin\(position\)/.test(V.ret)) io = [{ attr: '@builtin(position)', name: 'pos', type: 'vec4f' }];
  else {
    ioStruct = V.ret;
    const sd = map.get(ioStruct);
    if (!sd) return null;
    io = split(sd.slice(sd.indexOf('{') + 1, closeOf(sd, sd.indexOf('{')))).map(field);
  }
  if (io.some((f) => !f || !(/^@builtin\(position\)$/.test(f.attr) || (/^@location/.test(f.attr) && TYPES[f.type]))))
    return null;
  return { used, V, F, io, ioStruct, consts };
}

const autoEntry = (d) => {
  const binding = +/@binding\((\d+)\)/.exec(d)[1],
    visibility = 3;
  if (/var<uniform>/.test(d)) return { binding, visibility, buffer: { type: 'uniform' } };
  if (/var<storage,\s*read>/.test(d)) return { binding, visibility, buffer: { type: 'read-only-storage' } };
  if (/var<storage,\s*read_write>/.test(d)) return { binding, visibility: 2, buffer: { type: 'storage' } };
  if (/:\s*texture_2d<f32>/.test(d)) return { binding, visibility, texture: { sampleType: 'unfilterable-float' } };
  return null;
};

//
function join(mods) {
  let nS = 0,
    nF = 0;
  const slots = [];
  for (const M of mods) {
    let s = 0,
      f = 0;
    M.slots = M.io.map((x) => {
      if (x.attr.startsWith('@builtin')) return null;
      const flat = x.type.endsWith('u') || /flat/.test(x.attr);
      if (!flat && /@interpolate/.test(x.attr)) return undefined;
      const k = flat ? 'f' + f++ : 's' + s++;
      if (!slots.includes(k)) slots.push(k);
      return k;
    });
    if (M.slots.includes(undefined)) return null;
    nS = Math.max(nS, s);
    nF = Math.max(nF, f);
  }
  if (nS + nF + 1 > 15) return null;
  const pack = (k, x, v) => {
    const t = k[0] === 'f' ? 'u' : 'f',
      T = TYPES[x.type],
      val = x.type.endsWith('u') || t === 'f' ? v : `bitcast<${x.type.replace('f', 'u')}>(${v})`;
    return T[1] === ''
      ? val
      : `vec4${t}(${val}, ${'000'
          .slice(T[0].length - 1)
          .split('')
          .join(',')})`;
  };
  const unpack = (k, x) => {
    const v = TYPES[x.type][1] ? `z.${k}.${TYPES[x.type][0]}` : `z.${k}`;
    return k[0] === 'f' && !x.type.endsWith('u') ? `bitcast<${x.type}>(${v})` : v;
  };
  const posName = (M) => M.io.find((x) => x.attr.startsWith('@builtin')).name;
  const seen = new Set();
  let src = `struct ZF { @builtin(position) pos: vec4f, @location(15) @interpolate(flat) m: u32, ${slots.map((k, i) => `@location(${i})${k[0] === 'f' ? ' @interpolate(flat)' : ''} ${k}: vec4${k[0] === 'f' ? 'u' : 'f'}, `).join('')}}\n`;
  const VC = [],
    FC = [];
  for (const [i, M] of mods.entries()) {
    const P = `q${M.group}_`,
      names = new Set(M.used.map(nameOf));
    const rn = (s) => s.replace(/(?<![.\w])([A-Za-z_]\w*)/g, (w) => (names.has(w) ? P + w : w));
    for (let d of M.used) {
      const n = nameOf(d);
      if (seen.has(P + n)) continue;
      seen.add(P + n);
      if (/@group\(/.test(d)) d = d.replace(/@group\(\s*0\s*\)/, `@group(${M.group})`);
      if (/^override\b/.test(d)) {
        const t = /:\s*(\w+)/.exec(d)?.[1],
          v = M.consts[n];
        d = d.replace(/^override/, 'const');
        if (v !== undefined) {
          if (!t || t === 'bool') return null;
          d = `const ${n}: ${t} = ${t}(${v});`;
        }
      }
      if (M.ioStruct && n === M.ioStruct) d = `struct ${n} { ${M.io.map((x) => `${x.name}: ${x.type}`).join(', ')} }`;
      for (const E of [M.V, M.F])
        if (n === E.name)
          d = `fn ${n}(${E.params.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${E === M.V ? E.ret.replace(/^@builtin\(position\)\s*/, '') : 'vec4f'} ${E.body}`;
      src += rn(d) + '\n';
    }
    const va = M.V.params.map((p) => (/vertex_index/.test(p.attr) ? 'vi' : /instance_index/.test(p.attr) ? 'ii' : '?'));
    if (va.includes('?') || M.F.params.length > 1) return null;
    const fp = M.F.params[0];
    let fa = '',
      pre = '';
    if (fp && M.ioStruct) {
      if (fp.type !== M.ioStruct) return null;
      fa = 'a';
      pre =
        `var a: ${P}${M.ioStruct}; ` +
        M.io.map((x, j) => `a.${x.name} = ${M.slots[j] ? unpack(M.slots[j], x) : 'z.pos'}; `).join('');
    } else if (fp) {
      if (!/position/.test(fp.attr)) return null;
      fa = 'z.pos';
    }
    VC.push(
      `case ${i}u: { let r = ${P}${M.V.name}(${va.join(', ')}); ` +
        (M.ioStruct
          ? M.io
              .map((x, j) =>
                M.slots[j] ? `z.${M.slots[j]} = ${pack(M.slots[j], x, 'r.' + x.name)};` : `z.pos = r.${x.name};`,
              )
              .join(' ')
          : 'z.pos = r;') +
        ' }',
    );
    FC.push(`case ${i}u: { ${pre}return ${P}${M.F.name}(${fa}); }`);
  }
  return (
    src +
    `@vertex fn zvs(@builtin(vertex_index) vi: u32, @builtin(instance_index) zi: u32) -> ZF { var z: ZF; let ii = zi & ${(1 << SHIFT) - 1}u; z.m = zi >> ${SHIFT}u; switch z.m { ${VC.join('\n')} default: {} } return z; }
@fragment fn zfs(z: ZF) -> @location(0) vec4f { switch z.m { ${FC.join('\n')} default: { return vec4f(0); } } }`
  );
}

const std = (d) => {
  const t = d.fragment?.targets;
  return (
    d.fragment &&
    t?.length === 1 &&
    t[0].format === 'rgba16float' &&
    t[0].blend &&
    !d.depthStencil &&
    !d.multisample &&
    !d.vertex.buffers?.length &&
    (d.primitive?.topology ?? 'triangle-list') === 'triangle-list' &&
    (d.primitive?.cullMode ?? 'none') === 'none' &&
    (t[0].writeMask ?? 15) === 15
  );
};

//
export function fuser(device, pick, limit = 4) {
  const picked = (k) => pick.some((q) => (q instanceof RegExp ? q.test(k) : q === k)),
    rank = (k) => pick.findIndex((q) => (q instanceof RegExp ? q.test(k) : q === k));
  const info = new WeakMap(),
    pending = [],
    handles = new WeakMap(),
    owned = [];
  const F = { open: true, merged: [], dispose: () => owned.splice(0).forEach((x) => x.destroy()) };
  const remember = (n, val) => (d) => {
    const o = device[n](d);
    info.set(o, val(d));
    return o;
  };
  const asLay = (d) => ({ d, real: device.createBindGroupLayout(d) });
  F.methods = {
    createShaderModule: remember('createShaderModule', (d) => d),
    createBindGroupLayout: (d) => {
      const L = asLay(d);
      info.set(L.real, L);
      return L.real;
    },
    createPipelineLayout: remember('createPipelineLayout', (d) => d),
    createRenderPipelineAsync: (d) => {
      const code = info.get(d.vertex.module),
        key = code && `${code.label}.${d.fragment?.entryPoint}`;
      if (
        !F.open ||
        !picked(key) ||
        !std(d) ||
        d.vertex.module !== d.fragment.module ||
        pending.some((p) => p.key === key)
      )
        return device.createRenderPipelineAsync(d);
      const pl = d.layout === 'auto' ? null : info.get(d.layout);
      if (d.layout !== 'auto' && (!pl || pl.bindGroupLayouts.length !== 1)) return device.createRenderPipelineAsync(d);
      const M = module_(code.code, d.vertex.entryPoint, d.fragment.entryPoint, {
        ...d.vertex.constants,
        ...d.fragment.constants,
      });
      if (!M) return device.createRenderPipelineAsync(d);
      let L = pl && info.get(pl.bindGroupLayouts[0]);
      if (!L) {
        const entries = M.used.filter((x) => /@group\(/.test(x)).map(autoEntry);
        if (entries.some((e) => !e)) return device.createRenderPipelineAsync(d);
        L = asLay({ entries });
        info.set(L.real, L);
      }
      if (!pl && /textureSample/.test(M.used.join(''))) return device.createRenderPipelineAsync(d);
      const h = { getBindGroupLayout: () => L.real },
        rec = { key, d, L, M, h };
      pending.push(rec);
      return new Promise((res, rej) => {
        rec.res = res;
        rec.rej = rej;
      });
    },
  };
  //
  F.host = (code, key) => {
    if (!F.open || !picked(key)) return null;
    const m = F.methods.createShaderModule({ code, label: key.split('.')[0] }),
      e = key.split('.')[1];
    return F.methods.createRenderPipelineAsync({
      layout: 'auto',
      label: key,
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: e, targets: [{ format: 'rgba16float', blend: BLEND }] },
    });
  };
  const solo = (r) => {
    const p = r.d.label && r.d.label === r.key ? null : device.createRenderPipelineAsync(r.d);
    if (!p) r.res(null);
    else p.then(r.res, r.rej);
  };
  F.flush = () => {
    if (!F.open) return;
    F.open = false;
    const L = pending.sort((a, b) => rank(a.key) - rank(b.key)),
      sig = (r) => JSON.stringify(r.d.fragment.targets[0].blend);
    const take = [],
      gl = [];
    let stor = 0;
    if (L.every((r) => r.d.label === r.key)) {
      L.forEach(solo);
      return;
    }
    for (const r of L) {
      const host = r.d.label === r.key,
        s = r.L.d.entries.filter((e) => e.buffer && e.buffer.type && e.buffer.type !== 'uniform').length;
      const g0 = gl.find((q) => q.L === r.L && q.m === r.d.vertex.module),
        g = g0 ? g0.g : gl.length,
        ng = g0 ? 0 : s;
      if (g < limit && (!take.length || sig(take[0]) === sig(r)) && stor + ng <= 8) {
        if (!g0) gl.push({ L: r.L, g, m: r.d.vertex.module });
        r.M.group = g;
        take.push(r);
        stor += ng;
      } else solo(r);
    }
    const src = take.length > 1 && join(take.map((r) => r.M));
    if (!src) {
      take.forEach(solo);
      return;
    }
    let job;
    try {
      const module = device.createShaderModule({ code: src, label: 'fx-fused' });
      job = device.createRenderPipelineAsync({
        label: 'fx-fused',
        layout: device.createPipelineLayout({ bindGroupLayouts: gl.map((q) => q.L.real) }),
        vertex: { module, entryPoint: 'zvs' },
        fragment: { module, entryPoint: 'zfs', targets: take[0].d.fragment.targets },
      });
    } catch (err) {
      job = Promise.reject(err);
    }
    job.then(
      (pipe) => {
        let dummy;
        try {
          dummy = gl.map((q) => dummyGroup(device, q.L, owned));
        } catch {
          dummy = [null];
        }
        if (dummy.some((x) => !x)) {
          take.forEach(solo);
          return;
        }
        const G = { pipe, dummy };
        F.merged = take.map((r) => r.key);
        take.forEach((r, i) => {
          handles.set(r.h, { G, i, g: r.M.group });
          r.res(r.h);
        });
      },
      (err) => {
        console.warn('fx: fused pipeline failed, using separate ones. ' + err);
        take.forEach(solo);
      },
    );
  };
  //
  const through = (o, own) =>
    new Proxy(own, {
      get(t, k) {
        if (Object.hasOwn(t, k)) return t[k];
        const v = o[k];
        return typeof v === 'function' ? v.bind(o) : v;
      },
    });
  F.encoder = (enc) => {
    if (!F.merged.length) return enc;
    return through(enc, {
      beginRenderPass: (desc) => {
        const p = enc.beginRenderPass(desc);
        let bg = null,
          off,
          cur = null,
          bound = null,
          shown = null,
          rawBg = true;
        const put = (i, g, o) => (o ? p.setBindGroup(i, g, o) : p.setBindGroup(i, g));
        return through(p, {
          setPipeline: (h) => {
            const H = handles.get(h);
            cur = H || null;
            if (H) {
              if (bound !== H.G) {
                p.setPipeline(H.G.pipe);
                H.G.dummy.forEach((g, i) => p.setBindGroup(i, g));
                bound = H.G;
                rawBg = false;
                shown = null;
              }
            } else {
              p.setPipeline(h);
              bound = null;
              if (!rawBg && bg) {
                put(0, bg, off);
                rawBg = true;
              }
            }
          },
          setBindGroup: (i, g, o, ...more) => {
            if (i) {
              p.setBindGroup(i, g, o, ...more);
              return;
            }
            bg = g;
            off = o;
            shown = null;
            if (!cur) {
              put(0, g, o);
              rawBg = true;
            }
          },
          draw: (n, c = 1, v = 0, i = 0) => {
            if (cur) {
              if (shown !== cur) {
                put(cur.g, bg, off);
                shown = cur;
              }
              p.draw(n, c, v, i + cur.i * (1 << SHIFT));
            } else p.draw(n, c, v, i);
          },
          drawIndexed: (n, c = 1, v = 0, b = 0, i = 0) => {
            if (cur) {
              put(cur.g, bg, off);
              shown = cur;
            }
            p.drawIndexed(n, c, v, b, i + (cur ? cur.i * (1 << SHIFT) : 0));
          },
        });
      },
    });
  };
  return F;
}
const BLEND = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'zero', dstFactor: 'one' },
};

function dummyGroup(device, L, owned) {
  const U = GPUBufferUsage,
    entries = [];
  for (const e of L.d.entries) {
    let r = null;
    if (e.buffer) {
      const b = device.createBuffer({
        size: 4096,
        usage: !e.buffer.type || e.buffer.type === 'uniform' ? U.UNIFORM : U.STORAGE,
      });
      owned.push(b);
      r = { buffer: b };
    } else if (
      e.texture &&
      (e.texture.viewDimension ?? '2d') === '2d' &&
      (e.texture.sampleType ?? 'float').endsWith('float')
    ) {
      const t = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
      owned.push(t);
      r = t.createView();
    } else if (e.texture && e.texture.sampleType === 'depth') {
      const t = device.createTexture({
        size: [1, 1],
        format: 'depth32float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      owned.push(t);
      r = t.createView();
    } else if (e.sampler) r = device.createSampler();
    if (!r) return null;
    entries.push({ binding: e.binding, resource: r });
  }
  return device.createBindGroup({ layout: L.real, entries });
}
