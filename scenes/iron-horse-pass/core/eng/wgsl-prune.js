//
//
export function pruneWGSL(code) {
  if (typeof code !== 'string' || code.length < 4000) return code;
  const clean = code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
  const fns = [];
  const byName = new Map();
  const re = /(?:@\w+(?:\s*\([^)]*\))?\s*)*\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(clean))) {
    const start = m.index,
      name = m[1];
    let i = re.lastIndex,
      pd = 1;
    for (; i < clean.length && pd > 0; i++) {
      const c = clean.charCodeAt(i);
      if (c === 40) pd++;
      else if (c === 41) pd--;
    }
    if (pd !== 0) return code;
    const b = clean.indexOf('{', i);
    if (b < 0) return code;
    let d = 0,
      j = b;
    for (; j < clean.length; j++) {
      const c = clean.charCodeAt(j);
      if (c === 123) d++;
      else if (c === 125 && --d === 0) break;
    }
    if (d !== 0) return code;
    const end = j + 1;
    const head = clean.slice(start, b);
    const body = clean.slice(start, end);
    const ids = new Set(body.match(/[A-Za-z_]\w*/g) || []);
    const isEntry = /@(vertex|fragment|compute)\b/.test(head);
    const rec = { start, end, name, ids, isEntry };
    fns.push(rec);
    if (byName.has(name)) return code;
    byName.set(name, rec);
    re.lastIndex = end;
  }
  if (fns.length < 4) return code;
  const roots = new Set();
  for (const f of fns) if (f.isEntry) roots.add(f.name);
  if (!roots.size) return code;
  let cur = 0;
  for (const f of fns) {
    if (f.start > cur) {
      for (const id of clean.slice(cur, f.start).match(/[A-Za-z_]\w*/g) || []) if (byName.has(id)) roots.add(id);
    }
    cur = f.end;
  }
  if (cur < clean.length) {
    for (const id of clean.slice(cur).match(/[A-Za-z_]\w*/g) || []) if (byName.has(id)) roots.add(id);
  }
  const keep = new Set();
  const stack = [...roots];
  while (stack.length) {
    const n = stack.pop();
    if (keep.has(n)) continue;
    const f = byName.get(n);
    if (!f) continue;
    keep.add(n);
    for (const id of f.ids) if (byName.has(id) && !keep.has(id)) stack.push(id);
  }
  const parts = [];
  let pos = 0;
  for (const f of fns) {
    if (!keep.has(f.name)) {
      parts.push(clean.slice(pos, f.start));
      pos = f.end;
    }
  }
  parts.push(clean.slice(pos));
  const out = parts
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return out.length < code.length ? out : code;
}

export function installWgslPrune(dev, query, options = {}) {
  const S = ((globalThis.__briskStats ||= {}).prune = { on: false, pruned: 0, fallbacks: 0, savedKB: 0 });
  if (query?.get?.('brisk.prune') === '0' || options?.baking || options?.isolate) return;
  S.on = true;
  const nat = {};
  for (const k of [
    'createShaderModule',
    'createRenderPipeline',
    'createComputePipeline',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
  ])
    nat[k] = dev[k].bind(dev);
  const made = new WeakMap();
  const orig = (r) => {
    if (!r.o) {
      r.o = nat.createShaderModule({ code: r.code, label: r.label });
      S.fallbacks++;
    }
    return r.o;
  };
  dev.createShaderModule = (d) => {
    const code = d && d.code;
    if (typeof code !== 'string' || code.length < 4000) return nat.createShaderModule(d);
    let out = code;
    try {
      out = pruneWGSL(code);
    } catch {
      out = code;
    }
    if (out === code) return nat.createShaderModule(d);
    const m = nat.createShaderModule({ ...d, code: out });
    const r = { code, label: d.label };
    made.set(m, r);
    S.pruned++;
    S.savedKB += Math.round((code.length - out.length) / 1024);
    const info = m.getCompilationInfo.bind(m);
    m.getCompilationInfo = async () => {
      const i = await info();
      return i.messages.some((x) => x.type === 'error') ? orig(r).getCompilationInfo() : i;
    };
    return m;
  };
  const ST = ['compute', 'vertex', 'fragment'];
  const touched = (d, all) =>
    ST.some((s) => {
      const r = d[s] && made.get(d[s].module);
      return r && (all || r.o);
    });
  const swap = (d, all) => {
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && made.get(d[s].module);
      if (r && (all || r.o)) o[s] = { ...d[s], module: orig(r) };
    }
    return o;
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync'])
    dev[k] = (d) => {
      if (!d || !touched(d, true)) return nat[k](d);
      return nat[k](touched(d) ? swap(d) : d).catch(() => nat[k](swap(d, true)));
    };
  for (const k of ['createRenderPipeline', 'createComputePipeline'])
    dev[k] = (d) => nat[k](d && touched(d) ? swap(d) : d);
}
