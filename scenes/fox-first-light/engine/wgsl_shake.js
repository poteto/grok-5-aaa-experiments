function stripComments(src) {
  let out = '',
    i = 0,
    n = src.length;
  while (i < n) {
    const c = src.charCodeAt(i),
      c2 = i + 1 < n ? src.charCodeAt(i + 1) : 0;
    if (c === 47 && c2 === 47) {
      i += 2;
      while (i < n && src.charCodeAt(i) !== 10) i++;
      out += '\n';
    } else if (c === 47 && c2 === 42) {
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        const a = src.charCodeAt(i),
          b = i + 1 < n ? src.charCodeAt(i + 1) : 0;
        if (a === 47 && b === 42) {
          depth++;
          i += 2;
        } else if (a === 42 && b === 47) {
          depth--;
          i += 2;
        } else i++;
      }
      out += ' ';
    } else {
      out += src[i++];
    }
  }
  return out;
}

function parseDecls(code) {
  const decls = [];
  let i = 0,
    n = code.length;
  const skipWS = () => {
    while (i < n && code.charCodeAt(i) <= 32) i++;
  };
  while (i < n) {
    skipWS();
    if (i >= n) break;
    const start = i;
    let brace = 0,
      paren = 0,
      seenBrace = false;
    while (i < n) {
      const ch = code[i];
      if (ch === '(') paren++;
      else if (ch === ')') paren = Math.max(0, paren - 1);
      else if (ch === '{') {
        brace++;
        seenBrace = true;
      } else if (ch === '}') {
        brace--;
        if (brace <= 0 && seenBrace) {
          i++;
          let j = i;
          while (j < n && code.charCodeAt(j) <= 32) j++;
          if (j < n && code[j] === ';') i = j + 1;
          break;
        }
      } else if (ch === ';' && brace === 0 && paren === 0) {
        i++;
        break;
      }
      i++;
    }
    const text = code.slice(start, i).trim();
    if (!text) continue;
    let kind = 'other',
      name = null,
      isGroupVar = false,
      alwaysKeep = false;
    if (/^(enable|requires|diagnostic|const_assert)\b/.test(text)) {
      kind = 'directive';
      alwaysKeep = true;
    } else {
      let rest = text;
      while (rest.startsWith('@')) {
        if (/^@group\b/.test(rest)) isGroupVar = true;
        let p = 1;
        while (p < rest.length && /\w/.test(rest[p])) p++;
        while (p < rest.length && rest.charCodeAt(p) <= 32) p++;
        if (rest[p] === '(') {
          let d = 1;
          p++;
          while (p < rest.length && d > 0) {
            if (rest[p] === '(') d++;
            else if (rest[p] === ')') d--;
            p++;
          }
        }
        while (p < rest.length && rest.charCodeAt(p) <= 32) p++;
        rest = rest.slice(p);
      }
      let m;
      if ((m = /^fn\s+([A-Za-z_]\w*)\b/.exec(rest))) {
        kind = 'fn';
        name = m[1];
      } else if ((m = /^struct\s+([A-Za-z_]\w*)\b/.exec(rest))) {
        kind = 'struct';
        name = m[1];
        alwaysKeep = true;
      } else if ((m = /^alias\s+([A-Za-z_]\w*)\b/.exec(rest))) {
        kind = 'alias';
        name = m[1];
        alwaysKeep = true;
      } else if ((m = /^const\s+([A-Za-z_]\w*)\b/.exec(rest))) {
        kind = 'const';
        name = m[1];
        alwaysKeep = true;
      } else if ((m = /^override\s+([A-Za-z_]\w*)\b/.exec(rest))) {
        kind = 'override';
        name = m[1];
        alwaysKeep = true;
      } else if ((m = /^var\s*(?:<[^>]*>)?\s*([A-Za-z_]\w*)\b/.exec(rest))) {
        kind = 'var';
        name = m[1];
        alwaysKeep = true;
      } else {
        alwaysKeep = true;
      }
    }
    decls.push({ text, kind, name, isGroupVar, alwaysKeep });
  }
  return decls;
}

export const shakeStats = { origBytes: 0, shakenBytes: 0, pipelines: 0, maxShakenKB: 0 };

export function shakeWGSL(rawCode, entryPoints) {
  if (!rawCode || rawCode.length < 4000 || !entryPoints.length) return rawCode;
  const clean = stripComments(rawCode);
  const decls = parseDecls(clean);
  const byName = new Map();
  for (let idx = 0; idx < decls.length; idx++) {
    const d = decls[idx];
    if (d.name) {
      let arr = byName.get(d.name);
      if (!arr) byName.set(d.name, (arr = []));
      arr.push(idx);
    }
  }
  const keep = new Uint8Array(decls.length);
  const queue = [];
  const mark = (idx) => {
    if (!keep[idx]) {
      keep[idx] = 1;
      queue.push(idx);
    }
  };
  for (const ep of entryPoints) {
    const idxs = byName.get(ep);
    if (!idxs) return rawCode;
    for (const idx of idxs) mark(idx);
  }
  for (let idx = 0; idx < decls.length; idx++) {
    if (decls[idx].alwaysKeep) mark(idx);
  }
  const identRe = /\b[A-Za-z_]\w*\b/g;
  while (queue.length) {
    const idx = queue.pop();
    const txt = decls[idx].text;
    identRe.lastIndex = 0;
    let m;
    while ((m = identRe.exec(txt))) {
      const idxs = byName.get(m[0]);
      if (idxs) for (const j of idxs) mark(j);
    }
  }
  const parts = [];
  for (let idx = 0; idx < decls.length; idx++) if (keep[idx]) parts.push(decls[idx].text);
  const compact = parts
    .join('\n')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ ?([,;{}()[\]:]) ?/g, '$1')
    .replace(/ ?(==|!=|<=|>=|\+=|-=|\*=|\/=|&&|\|\||->|[=*]) ?/g, '$1')
    .replace(/\n{2,}/g, '\n');
  return compact.length < rawCode.length ? compact : rawCode;
}

let installed = false;
const modSource = new WeakMap();
const shakenModCache = new WeakMap();

export function installWGSLShaker(renderer) {
  if (renderer?.device) trackGpuMemory(renderer);
  if (installed) return;
  installed = true;
  const origCreateMod = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (desc) {
    if (desc?.code && desc.code.length >= 4000) {
      const lazyMod = {
        label: desc.label || '',
        getCompilationInfo: () => Promise.resolve({ messages: [] }),
        __lazyCode: desc.code,
      };
      modSource.set(lazyMod, { code: desc.code, label: desc.label || '', lazy: true });
      return lazyMod;
    }
    const m = origCreateMod.call(this, desc);
    if (desc?.code) modSource.set(m, { code: desc.code, label: desc.label || '', lazy: false });
    return m;
  };
  function shakeModule(dev, mod, eps) {
    const info = modSource.get(mod);
    if (!info) return mod;
    if (info.code.length < 4000) return mod;
    const key = eps.join(',');
    let map = shakenModCache.get(mod);
    if (!map) shakenModCache.set(mod, (map = new Map()));
    if (map.has(key)) return map.get(key);
    const shaken = shakeWGSL(info.code, eps);
    shakeStats.origBytes += info.code.length;
    shakeStats.shakenBytes += shaken.length;
    shakeStats.pipelines++;
    const kb = shaken.length / 1024;
    if (kb > shakeStats.maxShakenKB) shakeStats.maxShakenKB = +kb.toFixed(1);
    const outMod =
      !info.lazy && shaken === info.code ? mod : origCreateMod.call(dev, { code: shaken, label: info.label });
    map.set(key, outMod);
    return outMod;
  }
  function rewriteRenderDesc(dev, desc) {
    if (!desc?.vertex?.module) return desc;
    const vm = desc.vertex.module,
      fm = desc.fragment?.module;
    const vep = desc.vertex.entryPoint || 'vs',
      fep = desc.fragment?.entryPoint || 'fs';
    if (fm && fm === vm) {
      const sm = shakeModule(dev, vm, [vep, fep]);
      if (sm === vm) return desc;
      return { ...desc, vertex: { ...desc.vertex, module: sm }, fragment: { ...desc.fragment, module: sm } };
    }
    const svm = shakeModule(dev, vm, [vep]);
    const sfm = fm ? shakeModule(dev, fm, [fep]) : fm;
    if (svm === vm && sfm === fm) return desc;
    return {
      ...desc,
      vertex: svm === vm ? desc.vertex : { ...desc.vertex, module: svm },
      ...(desc.fragment ? { fragment: sfm === fm ? desc.fragment : { ...desc.fragment, module: sfm } } : {}),
    };
  }
  function rewriteComputeDesc(dev, desc) {
    if (!desc?.compute?.module) return desc;
    const cm = desc.compute.module,
      cep = desc.compute.entryPoint || 'main';
    const scm = shakeModule(dev, cm, [cep]);
    if (scm === cm) return desc;
    return { ...desc, compute: { ...desc.compute, module: scm } };
  }
  for (const fn of ['createRenderPipeline', 'createRenderPipelineAsync']) {
    const orig = GPUDevice.prototype[fn];
    GPUDevice.prototype[fn] = function (desc) {
      return orig.call(this, rewriteRenderDesc(this, desc));
    };
  }
  for (const fn of ['createComputePipeline', 'createComputePipelineAsync']) {
    const orig = GPUDevice.prototype[fn];
    GPUDevice.prototype[fn] = function (desc) {
      return orig.call(this, rewriteComputeDesc(this, desc));
    };
  }
}

const BPP = {
  r8unorm: 1,
  r8snorm: 1,
  r8uint: 1,
  r8sint: 1,
  r16float: 2,
  r16uint: 2,
  r16sint: 2,
  rg8unorm: 2,
  rg8snorm: 2,
  depth16unorm: 2,
  r32float: 4,
  r32uint: 4,
  r32sint: 4,
  rg16float: 4,
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
  bgra8unorm: 4,
  'bgra8unorm-srgb': 4,
  rgb10a2unorm: 4,
  rg11b10ufloat: 4,
  depth24plus: 4,
  depth32float: 4,
  rg32float: 8,
  rgba16float: 8,
  'depth32float-stencil8': 8,
  rgba32float: 16,
  'bc7-rgba-unorm': 1,
  'bc7-rgba-unorm-srgb': 1,
};

function texBytes(d) {
  const sz = Array.isArray(d.size) ? d.size : [d.size.width || 1, d.size.height || 1, d.size.depthOrArrayLayers || 1];
  const w = sz[0] || 1,
    h = sz[1] || 1,
    depth = sz[2] || 1;
  const bpp = BPP[d.format] || 4;
  const samples = d.sampleCount || 1;
  const mips = d.mipLevelCount || 1;
  let total = w * h * depth * bpp * samples;
  if (mips > 1) total = Math.round(total * 1.33);
  return total;
}

function trackGpuMemory(r) {
  const dev = r.device;
  r.gpuBytes = 0;
  r.peakGpuBytes = 0;
  const add = (n) => {
    r.gpuBytes += n;
    if (r.gpuBytes > r.peakGpuBytes) r.peakGpuBytes = r.gpuBytes;
  };
  const origBuf = dev.createBuffer.bind(dev);
  dev.createBuffer = (desc) => {
    const b = origBuf(desc);
    const sz = desc?.size || 0;
    add(sz);
    const od = b.destroy.bind(b);
    let gone = false;
    b.destroy = () => {
      if (!gone) {
        gone = true;
        r.gpuBytes = Math.max(0, r.gpuBytes - sz);
      }
      return od();
    };
    return b;
  };
  const origTex = dev.createTexture.bind(dev);
  dev.createTexture = (desc) => {
    const t = origTex(desc);
    const sz = texBytes(desc);
    add(sz);
    const od = t.destroy.bind(t);
    let gone = false;
    t.destroy = () => {
      if (!gone) {
        gone = true;
        r.gpuBytes = Math.max(0, r.gpuBytes - sz);
      }
      return od();
    };
    return t;
  };
}
