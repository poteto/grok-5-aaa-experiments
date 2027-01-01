const BUILTIN_ARGS = {
  global_invocation_id: 'vec3u',
  local_invocation_id: 'vec3u',
  workgroup_id: 'vec3u',
  num_workgroups: 'vec3u',
  local_invocation_index: 'u32',
};

export function strip(src) {
  return src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}
const ID = /(?<![\w.])[A-Za-z_]\w*/g;

const REF = /(?<![\w.@])(?<!\.\s+)(?<!@\s*)[A-Za-z_]\w*/g;

function close(s, a, o, c) {
  let d = 0;
  for (let k = a; k < s.length; k++) {
    const ch = s[k];
    if (ch === o) d++;
    else if (ch === c && --d === 0) return k;
  }
  return -1;
}

function splitTop(s) {
  const out = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '<' || ch === '[') d++;
    else if (ch === ')' || ch === '>' || ch === ']') d--;
    else if (ch === ',' && !d) {
      out.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  const t = s.slice(a).trim();
  if (t) out.push(t);
  return out;
}

export function parseModule(src) {
  if (src.includes('/*') && (src.match(/\/\*[\s\S]*?\*\//g) || []).some((c) => c.indexOf('/*', 2) >= 0)) return null;
  const s = strip(src),
    decls = [],
    dirs = [];
  let i = 0;
  const n = s.length;
  const ws = () => {
    while (i < n && /\s/.test(s[i])) i++;
  };
  while (true) {
    ws();
    if (i >= n) break;
    if (s[i] === ';') {
      i++;
      continue;
    }
    const start = i,
      attrs = [];
    while (s[i] === '@') {
      const m = /^@\s*(\w+)\s*/.exec(s.slice(i, i + 80));
      if (!m) return null;
      i += m[0].length;
      let arg = '';
      if (s[i] === '(') {
        const e = close(s, i, '(', ')');
        if (e < 0) return null;
        arg = s.slice(i + 1, e).trim();
        i = e + 1;
      }
      attrs.push([m[1], arg]);
      ws();
    }
    const kw = /^(\w+)/.exec(s.slice(i, i + 40))?.[1];
    if (!kw) return null;
    const semi = () => {
      const e = s.indexOf(';', i);
      return e;
    };
    if (kw === 'enable' || kw === 'requires' || kw === 'diagnostic') {
      const e = semi();
      if (e < 0) return null;
      dirs.push(s.slice(i, e + 1).replace(/\s+/g, ' '));
      i = e + 1;
      continue;
    }
    if (kw === 'fn' || kw === 'struct') {
      const m = /^\w+\s+(\w+)/.exec(s.slice(i, i + 200));
      if (!m) return null;
      let a = i + m[0].length,
        params = '';
      if (kw === 'fn') {
        const p = s.indexOf('(', a),
          q = close(s, p, '(', ')');
        if (p < 0 || q < 0) return null;
        params = s.slice(p + 1, q);
        a = q + 1;
      }
      const o = s.indexOf('{', a),
        e = close(s, o, '{', '}');
      if (o < 0 || e < 0) return null;
      const d = {
        kind: kw,
        name: m[1],
        attrs,
        text: s.slice(start, e + 1),
        head: s.slice(i, o),
        body: s.slice(o + 1, e),
      };
      if (kw === 'fn') {
        d.params = params;
        d.ret = s.slice(a, o).trim();
        d.stage = attrs.find(([k]) => k === 'compute' || k === 'vertex' || k === 'fragment')?.[0] || null;
      }
      decls.push(d);
      i = e + 1;
      continue;
    }
    if (kw === 'const_assert') {
      const e = semi();
      if (e < 0) return null;
      decls.push({ kind: 'assert', name: null, attrs, text: s.slice(start, e + 1) });
      i = e + 1;
      continue;
    }
    if (kw === 'override') return null;
    if (kw === 'const' || kw === 'alias' || kw === 'var') {
      const e = semi();
      if (e < 0) return null;
      const t = s.slice(i, e);
      const m = /^\w+\s*(?:<([^>]*)>)?\s*(\w+)\s*(?::\s*([^=]*?))?\s*(?:=([\s\S]*))?$/.exec(t);
      if (!m) return null;
      const d = {
        kind: kw,
        name: m[2],
        attrs,
        space: (m[1] || '').replace(/\s+/g, ''),
        type: (m[3] || '').trim(),
        init: m[4],
        text: s.slice(start, e + 1),
      };
      const g = attrs.find(([k]) => k === 'group'),
        b = attrs.find(([k]) => k === 'binding');
      if (g || b) {
        if (!g || !b || !/^\d+[iu]?$/.test(g[1]) || !/^\d+[iu]?$/.test(b[1]) || attrs.length !== 2) return null;
        d.kind = 'bind';
        d.group = parseInt(g[1]);
        d.binding = parseInt(b[1]);
      } else if (attrs.length) return null;
      decls.push(d);
      i = e + 1;
      continue;
    }
    return null;
  }
  return { decls, dirs };
}

const norm = (t) =>
  t
    .replace(/\s+/g, '')
    .replace(/vec([234])<(f32|i32|u32|f16)>/g, (m, k, c) => `vec${k}${c[0] === 'f' && c === 'f16' ? 'h' : c[0]}`);
const DIM = { '1d': '1d', '2d': '2d', '2d_array': '2d-array', '3d': '3d', cube: 'cube', cube_array: 'cube-array' };

function bound(t, by, depth) {
  if (depth > 8) return Infinity;
  let m;
  if (/^(f16|f32|i32|u32|vec[234][fiuh]|atomic<[iu]32>)$/.test(t)) return 16;
  if (/^mat[234]x[234][fh]$/.test(t)) return 64;
  if ((m = /^array<(.+?)(?:,(\w+))?>$/.exec(t))) {
    let n = 1;
    if (m[2]) {
      const c = by.get(m[2]),
        v = c && c.kind === 'const' ? (c.init || '').trim() : m[2];
      if (!/^\d+[iu]?$/.test(v)) return Infinity;
      n = parseInt(v);
    }
    return bound(m[1], by, depth + 1) * n;
  }
  const d = by.get(t);
  if (!d) return Infinity;
  if (d.kind === 'alias') return bound(norm(d.init || ''), by, depth + 1);
  if (d.kind !== 'struct' || /@/.test(d.body)) return Infinity;
  let s = 0;
  for (const f of splitTop(d.body)) s += bound(norm(f.slice(f.indexOf(':') + 1)), by, depth + 1);
  return s;
}

export function describe(src, entry, layout) {
  const M = parseModule(src);
  if (!M) return 'unparsed';
  for (const d of M.dirs) if (!/^diagnostic/.test(d) && !/^enable f16;$/.test(d)) return 'directive';
  const by = new Map();
  for (const d of M.decls)
    if (d.name) {
      if (by.has(d.name)) return 'duplicate';
      by.set(d.name, d);
    }
  const ents = M.decls.filter((d) => d.stage === 'compute');
  const E = entry ? by.get(entry) : ents.length === 1 ? ents[0] : null;
  if (!E || E.stage !== 'compute') return 'entry';
  if (E.ret) return 'returns';
  const wgA = E.attrs.find(([k]) => k === 'workgroup_size');
  if (!wgA || E.attrs.length !== 2) return 'attrs';
  const val = (x) => {
    x = x.trim();
    if (/^\d+[iu]?$/.test(x)) return parseInt(x);
    const c = by.get(x);
    return c && c.kind === 'const' && /^\s*\d+[iu]?\s*$/.test(c.init || '') ? parseInt(c.init) : NaN;
  };
  const wg = wgA[1]
    .split(',')
    .filter((x) => x.trim())
    .map(val);
  while (wg.length < 3) wg.push(1);
  if (wg.length !== 3 || wg.some((v) => !(v > 0))) return 'workgroup';
  const args = [];
  for (const p of splitTop(E.params)) {
    const m = /^@builtin\s*\(\s*(\w+)\s*\)\s*(\w+)\s*:\s*(.+)$/.exec(p);
    if (!m || !BUILTIN_ARGS[m[1]] || norm(m[3]) !== BUILTIN_ARGS[m[1]]) return 'args';
    args.push({ b: m[1], name: m[2] });
  }
  const live = new Set([E]),
    todo = [E];
  for (const d of M.decls)
    if (d.kind === 'assert') {
      live.add(d);
      todo.push(d);
    }
  while (todo.length) {
    const d = todo.pop();
    for (const w of d.text.match(REF) || []) {
      const q = by.get(w);
      if (q && !live.has(q)) {
        if (q.stage) return 'calls entry';
        live.add(q);
        todo.push(q);
      }
    }
  }
  const decls = M.decls.filter((d) => live.has(d));
  const hidden = new Set();
  for (const d of decls)
    if (d.kind === 'fn') {
      for (const m of d.body.matchAll(/\b(?:let|var|const)\s*(?:<[^>]*>)?\s*(\w+)/g)) hidden.add(m[1]);
      for (const m of d.params.matchAll(/(\w+)\s*:/g)) hidden.add(m[1]);
    }
  for (const w of hidden) {
    const q = by.get(w);
    if (q && q.kind === 'bind') return 'shadowed';
  }
  if (decls.some((d) => d.kind === 'struct' && /@/.test(d.body) && /@\w+\s*\(\s*[A-Za-z_]/.test(d.body)))
    return 'struct attrs';
  const code = decls
    .filter((d) => d.kind === 'fn')
    .map((d) => d.body)
    .join('\n');
  if (/\b(workgroupBarrier|storageBarrier|textureBarrier|workgroupUniformLoad|subgroup\w*|quad\w*)\b/.test(code))
    return 'barrier';
  if (decls.some((d) => d.kind === 'var' && d.space !== 'private')) return 'space';
  if (decls.some((d) => d.kind === 'fn' && d !== E && d.attrs.length)) return 'fn attrs';
  if (decls.some((d) => d.kind === 'fn' && /\b(texture_\w+|sampler\w*)\b/.test(d.params))) return 'texture param';
  const binds = [];
  const lay = layout && layout !== 'auto' ? layout : null;
  if (lay && (lay.length !== 1 || !lay[0])) return 'groups';
  for (const d of decls) {
    if (d.kind !== 'bind') continue;
    if (d.group !== 0) return 'groups';
    const t = norm(d.type),
      b = { d, name: d.name, binding: d.binding, type: d.type };
    const le = lay ? lay[0].find((e) => e.binding === d.binding) : null;
    if (lay && !le) return 'layout';
    if (
      le &&
      Object.keys(le).some(
        (k) => !['binding', 'visibility', 'buffer', 'sampler', 'texture', 'storageTexture'].includes(k),
      )
    )
      return 'layout';
    let m;
    if (d.space) {
      const kind =
        d.space === 'uniform'
          ? 'uniform'
          : d.space === 'storage' || d.space === 'storage,read'
            ? 'read-only-storage'
            : d.space === 'storage,read_write'
              ? 'storage'
              : null;
      if (!kind) return 'space';
      if (le && (!le.buffer || (le.buffer.type || 'uniform') !== kind || le.buffer.hasDynamicOffset)) return 'buffer';
      b.cls = 'buf';
      b.kind = kind;
      b.entry = { buffer: { type: kind } };
      const plain =
        /^(f32|i32|u32|vec[234][fiu]|mat[234]x[234]f|array<(f32|i32|u32|vec[234][fiu]|mat[234]x[234]f|atomic<[iu]32>)(,\d+[iu]?)?>)$/.test(
          t,
        );
      b.key = plain ? `b:${kind}:${t}` : null;
      b.space = d.space;
      b.ntype = t;
      b.bytes = bound(t, by, 0);
      if (!(b.bytes <= (kind === 'uniform' ? 65536 : 1 << 20))) return 'buffer size';
    } else if (t === 'sampler' || t === 'sampler_comparison') {
      const type = le ? le.sampler?.type || 'filtering' : t === 'sampler' ? 'filtering' : 'comparison';
      if (le && !le.sampler) return 'layout';
      b.cls = 'smp';
      b.entry = { sampler: { type } };
      b.key = `s:${type}`;
      b.ntype = t;
    } else if ((m = /^texture_storage_(1d|2d|2d_array|3d)<(\w+),(write|read|read_write)>$/.exec(t))) {
      const access = { write: 'write-only', read: 'read-only', read_write: 'read-write' }[m[3]];
      b.cls = 'sto';
      b.dim = m[1];
      b.entry = { storageTexture: { access, format: m[2], viewDimension: DIM[m[1]] } };
      b.key = `w:${t}`;
      b.ntype = t;
    } else if ((m = /^texture_(1d|2d|2d_array|3d|cube|cube_array)<(f32|i32|u32)>$/.exec(t))) {
      let st = { f32: 'float', i32: 'sint', u32: 'uint' }[m[2]];
      if (le) {
        if (!le.texture || le.texture.multisampled) return 'layout';
        st = le.texture.sampleType || 'float';
      } else if (m[2] === 'f32') {
        const uses = (code.match(new RegExp(`(?<![\\w.])${d.name}\\b`, 'g')) || []).length;
        const direct = (
          code.match(new RegExp(`\\btexture\\w*\\s*\\(\\s*(?:[^,()]+,\\s*)?${d.name}\\s*[,)]`, 'g')) || []
        ).length;
        if (uses !== direct) return 'texture use';
        const sampled = new RegExp(`\\btexture(Sample\\w*|Gather)\\s*\\(\\s*(?:[^,()]+,\\s*)?${d.name}\\s*,`).test(
          code,
        );
        if (!sampled) st = 'unfilterable-float';
      }
      b.cls = 'tex';
      b.dim = m[1];
      b.entry = { texture: { sampleType: st, viewDimension: DIM[m[1]] } };
      b.key = `t:${t}:${st}`;
      b.ntype = t;
    } else if ((m = /^texture_depth_(2d|2d_array|cube|cube_array)$/.exec(t))) {
      b.cls = 'tex';
      b.dim = 'd' + m[1];
      b.entry = { texture: { sampleType: 'depth', viewDimension: DIM[m[1]] } };
      b.key = `t:${t}`;
      b.ntype = t;
    } else return 'type';
    binds.push(b);
  }
  binds.sort((a, b) => a.binding - b.binding);
  const size = code.replace(/\s+/g, '').length;
  const shape = [...new Set(binds.filter((b) => b.dim).map((b) => b.cls + b.dim))].sort().join(',');
  return { decls, dirs: M.dirs, E, wg, args, binds, size, shape, by };
}

const rename = (text, map) => text.replace(REF, (w) => map.get(w) || w);

const renameStruct = (d, map) =>
  `struct ${map.get(d.name)} {${splitTop(d.body)
    .map((f) => {
      const m = /^((?:@\w+\s*(?:\([^)]*\))?\s*)*)(\w+)\s*:\s*([\s\S]*)$/.exec(f);
      if (!m) throw new Error('struct');
      return `${m[1]}${m[2]}: ${rename(m[3], map)}`;
    })
    .join(', ')}}`;

export function plan(list, lim = {}, o = {}) {
  const L = {
    tex: lim.maxSampledTexturesPerShaderStage || 16,
    sto: lim.maxStorageTexturesPerShaderStage || 4,
    smp: lim.maxSamplersPerShaderStage || 16,
    uniform: (lim.maxUniformBuffersPerShaderStage || 12) - 1,
    buf: lim.maxStorageBuffersPerShaderStage || 8,
  };
  const maxN = o.max || 12,
    maxSize = o.maxSize || 24000;
  const cap = (b) =>
    b.cls === 'buf' ? (b.kind === 'uniform' ? ['uniform', L.uniform] : ['buf', L.buf]) : [b.cls, L[b.cls]];
  const groups = [];
  const fresh = (shape) => ({ shape, members: [], slots: [], count: {}, size: 0 });
  const fit = (G, K) => {
    const used = new Set(),
      add = [],
      map = [];
    const cnt = { ...G.count };
    for (const b of K.binds) {
      let s = b.key ? G.slots.find((q) => q.key === b.key && !used.has(q)) : null;
      if (!s) {
        const [c, max] = cap(b);
        cnt[c] = (cnt[c] || 0) + 1;
        if (cnt[c] > max) return null;
        s = { key: b.key, b, K };
        add.push(s);
      }
      used.add(s);
      map.push(s);
    }
    return () => {
      G.slots.push(...add);
      G.count = cnt;
      G.members.push({ K, map });
      G.size += K.size;
    };
  };
  const order = list
    .map((K, i) => ({ K, i }))
    .sort((a, b) => (a.K.shape < b.K.shape ? -1 : a.K.shape > b.K.shape ? 1 : a.i - b.i));
  for (const { K } of order) {
    let done = false;
    for (const G of groups) {
      if (G.shape !== K.shape || G.members.length >= maxN || G.size + K.size > maxSize) continue;
      const w0 = G.members[0].K.wg,
        n = (w) => w[0] * w[1] * w[2];
      if (n(w0) !== n(K.wg) || (n(w0) !== 64 && w0.join() !== K.wg.join())) continue;
      const f = fit(G, K);
      if (f) {
        f();
        done = true;
        break;
      }
    }
    if (!done) {
      const G = fresh(K.shape),
        f = fit(G, K);
      if (f) {
        f();
        groups.push(G);
      }
    }
  }
  return groups.filter((G) => G.members.length > 1);
}

export function join(G) {
  const dirs = new Set();
  G.slots.forEach((s, i) => {
    s.i = i;
    s.name = `pf_b${i}`;
  });
  let body = '',
    cases = '';
  const maps = G.members.map(({ K }, k) => {
    const map = new Map();
    for (const d of K.decls) if (d.name) map.set(d.name, `pf${k}_${d.name}`);
    for (const d of K.dirs) dirs.add(d);
    return map;
  });
  G.members.forEach(({ K, map }, k) => K.binds.forEach((b, j) => maps[k].set(b.name, map[j].name)));
  let decl = '';
  for (const s of G.slots) {
    const b = s.b,
      k = G.members.findIndex((m) => m.K === s.K);
    decl += `@group(0) @binding(${s.i}) var${b.space ? `<${b.space}>` : ''} ${s.name}: ${b.key ? b.ntype : rename(b.type, maps[k])};\n`;
  }
  G.members.forEach(({ K }, k) => {
    const map = maps[k];
    for (const d of K.decls) {
      if (d.kind === 'bind') continue;
      if (d === K.E)
        body += `fn ${map.get(d.name)}(${K.args.map((a) => `${map.get(a.name) || a.name}: ${BUILTIN_ARGS[a.b]}`).join(', ')}) {${rename(d.body, map)}}\n`;
      else if (d.kind === 'struct') body += renameStruct(d, map) + '\n';
      else body += rename(d.text, map) + '\n';
    }
    const [x, y, z] = K.wg;
    const A = {
      global_invocation_id: `(pf_w * vec3u(${x}u, ${y}u, ${z}u) + pf_l)`,
      local_invocation_id: 'pf_l',
      workgroup_id: 'pf_w',
      num_workgroups: 'pf_n',
      local_invocation_index: 'pf_i',
    };
    cases += `    case ${k}u: { ${map.get(K.E.name)}(${K.args.map((a) => A[a.b]).join(', ')}); }\n`;
  });
  const wgs = new Set(G.members.map((m) => m.K.wg.join()));
  const same = wgs.size === 1,
    W = same ? G.members[0].K.wg : [64, 1, 1];
  let pre = 'let pf_l = pf_lid;';
  if (!same) {
    pre = `var pf_l = pf_lid;\n  switch pf_sel {\n${G.members
      .map(({ K }, k) => {
        const [x, y] = K.wg;
        return `    case ${k}u: { pf_l = vec3u(pf_i % ${x}u, (pf_i / ${x}u) % ${y}u, pf_i / ${x * y}u); }`;
      })
      .join('\n')}\n    default: {}\n  }`;
  }
  const code = `${[...dirs].join('\n')}\n@group(0) @binding(${G.slots.length}) var<uniform> pf_sel: u32;\n${decl}${body}
@compute @workgroup_size(${W.join(', ')}) fn pf_main(@builtin(workgroup_id) pf_w: vec3u, @builtin(local_invocation_id) pf_lid: vec3u, @builtin(local_invocation_index) pf_i: u32, @builtin(num_workgroups) pf_n: vec3u) {
  ${pre}
  switch pf_sel {
${cases}    default: {}
  }
}
`;
  return {
    code,
    entries: [
      ...G.slots.map((s) => ({ binding: s.i, visibility: 4, ...s.b.entry })),
      { binding: G.slots.length, visibility: 4, buffer: { type: 'uniform' } },
    ],
    sel: G.slots.length,
    maps: G.members.map(({ K, map }) => K.binds.map((b, j) => [b.binding, map[j].i])),
  };
}
