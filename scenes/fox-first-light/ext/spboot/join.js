const ATTRS = '(?:@\\w+(?:\\s*\\([^)]*\\))?\\s*)*';
const HEAD = new RegExp(`^${ATTRS}(fn|struct)\\b`),
  FN = new RegExp(`^${ATTRS}fn\\s+(\\w+)`);
const BIND = /^@group\(\s*0u?\s*\)\s*@binding\(\s*(\d+)u?\s*\)\s*var\s*(<[^>]*>)?\s*(\w+)\s*:\s*([\s\S]*);$/;
const MAIN = /^@compute\s*@workgroup_size\(([^)]*)\)\s*fn\s+(\w+)\s*\(([^]*?)\)\s*\{/;
const ARGS = {
  global_invocation_id: 'vec3u',
  local_invocation_id: 'vec3u',
  workgroup_id: 'vec3u',
  num_workgroups: 'vec3u',
  local_invocation_index: 'u32',
};

function items(src) {
  const out = [];
  let st = 0,
    depth = 0,
    kind = '';
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === 123) {
      if (depth++ === 0) kind = HEAD.exec(src.slice(st, i).trim())?.[1] || '';
    } else if (c === 125) {
      if (--depth < 0) return null;
      if (depth === 0 && kind) {
        let e = i + 1;
        if (kind === 'struct') {
          const m = /^\s*;/.exec(src.slice(e, e + 20));
          if (m) e += m[0].length;
        }
        out.push(src.slice(st, e).trim());
        st = e;
        i = e - 1;
        kind = '';
      }
    } else if (c === 59 && depth === 0) {
      const t = src.slice(st, i + 1).trim();
      if (t !== ';') out.push(t);
      st = i + 1;
    }
  }
  return depth !== 0 || src.slice(st).trim() ? null : out;
}
function decl(t) {
  let m;
  if (t[0] === '@' && (m = BIND.exec(t)))
    return {
      kind: 'bind',
      name: m[3],
      b: +m[1],
      space: (m[2] || '').replace(/\s/g, ''),
      type: m[4].replace(/\s+/g, ''),
    };
  if ((m = FN.exec(t))) return { kind: 'fn', name: m[1] };
  if ((m = /^struct\s+(\w+)/.exec(t))) return { kind: 'struct', name: m[1] };
  if ((m = /^const\s+(\w+)/.exec(t))) return { kind: 'const', name: m[1] };
  if ((m = /^alias\s+(\w+)/.exec(t))) return { kind: 'alias', name: m[1] };
  if ((m = /^var\s*<\s*(private|workgroup)\s*>\s*(\w+)/.exec(t))) return { kind: m[1], name: m[2] };
  return null;
}
const TOK = /\.\s*[A-Za-z_]\w*|[A-Za-z_]\w*|\d[\w.]*/g;
const rename = (t, map) => t.replace(TOK, (w) => (w.charCodeAt(0) === 46 ? w : map.get(w) || w));
const ids = (t) => (t.match(TOK) || []).filter((w) => /^[A-Za-z_]/.test(w));
const renameItem = (it, map) => {
  if (it.kind !== 'struct') return rename(it.t, map);
  const o = it.t.indexOf('{');
  return (
    rename(it.t.slice(0, o), map) +
    it.t.slice(o).replace(/:((?:[^,}<]|<[^<>]*(?:<[^<>]*>[^<>]*)*>)*)/g, (w) => rename(w, map))
  );
};
const strip = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
const BUILTIN = /^(?:array|vec[234][fiu]?|mat[234]x[234]f?|f32|i32|u32|atomic|\d+[ui]?|[<>,])+$/;

function entryFor(d) {
  if (d.space === '<uniform>') return { c: 'u', e: { buffer: { type: 'uniform' } } };
  if (d.space === '<storage,read>' || d.space === '<storage>')
    return { c: 's', e: { buffer: { type: 'read-only-storage' } } };
  if (d.space === '<storage,read_write>') return { c: 's', e: { buffer: { type: 'storage' } } };
  if (d.space) return null;
  if (d.type === 'texture_2d<f32>') return { c: 't', e: { texture: { sampleType: 'unfilterable-float' } } };
  if (d.type === 'texture_depth_2d') return { c: 't', e: { texture: { sampleType: 'depth' } } };
  return null;
}

export function kernel(code, entry) {
  if (typeof code !== 'string' || code.length > 12000) return null;
  const src = strip(code);
  if (
    /\boverride\b|\benable\s|\bdiagnostic\b|\brequires\s|const_assert|@must_use|@id\s*\(|subgroup|@(vertex|fragment)\b|\bjn[s\d_]|immediate|textureSample|textureGather|sampler|\bptr\s*</.test(
      src,
    )
  )
    return null;
  const its = items(src);
  if (!its) return null;
  const K = { items: [], names: new Set(), binds: [], ws: null, main: null, size: src.length };
  const all = [];
  for (const t of its) {
    const d = decl(t);
    if (!d || K.names.has(d.name)) return null;
    K.names.add(d.name);
    if (d.kind === 'bind') {
      const q = entryFor(d);
      if (!q) return null;
      all.push({ ...d, ...q, key: d.space && !BUILTIN.test(d.type) ? null : d.space + d.type });
      continue;
    }
    if (d.kind === 'fn' && t[0] === '@') {
      const m = MAIN.exec(t);
      if (!m || K.main || (entry && m[2] !== entry)) return null;
      const ws = m[1]
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => (/^\d+[ui]?$/.test(x) ? parseInt(x) : NaN));
      if (!ws.length || ws.length > 3 || ws.some((x) => !(x > 0))) return null;
      while (ws.length < 3) ws.push(1);
      const args = [];
      for (const a of m[3]
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)) {
        const q = /^@builtin\(\s*(\w+)\s*\)\s*(\w+)\s*:\s*(.+)$/.exec(a);
        if (!q || !ARGS[q[1]]) return null;
        if (q[3].replace(/\s/g, '').replace('vec3<u32>', 'vec3u') !== ARGS[q[1]]) return null;
        args.push({ b: q[1], n: q[2], t: ARGS[q[1]] });
      }
      K.ws = ws.join(',');
      K.main = { args, body: t.slice(m[0].length, t.lastIndexOf('}')) };
      continue;
    }
    if (/@/.test(t)) return null;
    K.items.push({ ...d, t });
  }
  if (!K.main) return null;
  const by = new Map(K.items.map((it) => [it.name, it])),
    used = new Set(),
    todo = [K.main.body];
  while (todo.length)
    for (const w of ids(todo.pop()))
      if (K.names.has(w) && !used.has(w)) {
        used.add(w);
        const it = by.get(w);
        if (it) todo.push(it.t);
      }
  K.binds = all.filter((b) => used.has(b.name));
  if (!K.binds.some((b) => b.c === 't')) return null;
  return K;
}

export const group = () => ({ ks: [], slots: [], byKey: new Map(), cnt: { u: 0, s: 0, t: 0 }, ws: null, size: 0 });
export function join(G, K, lim, max = 10, maxSize = 24000) {
  if (G.ks.length && (G.ws !== K.ws || G.ks.length >= max || G.size + K.size > maxSize)) return false;
  const used = new Map(),
    add = [],
    map = [],
    cnt = { ...G.cnt };
  for (const b of K.binds) {
    let s = -1;
    if (b.key) {
      const l = G.byKey.get(b.key),
        u = used.get(b.key) || 0;
      used.set(b.key, u + 1);
      if (l && u < l.length) s = l[u];
    }
    if (s < 0) {
      if (++cnt[b.c] > lim[b.c]) return false;
      s = G.slots.length + add.length;
      add.push({ b, k: G.ks.length });
    }
    map.push(s);
  }
  for (const a of add) {
    const s = G.slots.push(a) - 1;
    if (a.b.key) {
      if (!G.byKey.has(a.b.key)) G.byKey.set(a.b.key, []);
      G.byKey.get(a.b.key).push(s);
    }
  }
  G.cnt = cnt;
  G.ws = K.ws;
  G.size += K.size;
  G.ks.push({ K, map });
  return true;
}

export function source(G) {
  let head = '@group(0) @binding(0) var<uniform> jn_sel: vec4u;\n',
    body = '',
    calls = '';
  const entries = [{ binding: 0, visibility: 4, buffer: { type: 'uniform' } }],
    maps = [],
    need = new Set();
  G.ks.forEach(({ K, map }, i) => {
    const R = new Map();
    maps.push(R);
    for (const it of K.items) R.set(it.name, `jn${i}_${it.name}`);
    K.binds.forEach((b, j) => R.set(b.name, `jns_${map[j]}`));
    for (const it of K.items) body += renameItem(it, R) + '\n';
    const A = K.main.args;
    for (const a of A) need.add(a.b);
    body += `fn jn${i}__main(${A.map((a) => `${rename(a.n, R)}: ${a.t}`).join(', ')}) {${rename(K.main.body, R)}}\n`;
    calls += `  case ${i}u: { jn${i}__main(${A.map((a) => 'jn_' + a.b).join(', ')}); }\n`;
  });
  G.slots.forEach(({ b, k }, j) => {
    entries.push({ ...b.e, binding: j + 1, visibility: 4 });
    head += `@group(0) @binding(${j + 1}) var${b.space} jns_${j}: ${b.key ? b.type : rename(b.type, maps[k])};\n`;
  });
  return {
    code:
      head +
      body +
      `@compute @workgroup_size(${G.ws}) fn main(${[...need].map((b) => `@builtin(${b}) jn_${b}: ${ARGS[b]}`).join(', ')}) {\n  switch jn_sel.x {\n${calls}  default: {}\n  }\n}\n`,
    entries,
  };
}

const MAX = 16;

export function joiner(dev, H, want) {
  const L = dev.limits || {};
  const lim = {
    u: (L.maxUniformBuffersPerShaderStage || 0) - 1,
    s: L.maxStorageBuffersPerShaderStage || 0,
    t: L.maxSampledTexturesPerShaderStage || 0,
  };
  const stats = { kernels: 0, groups: 0, joined: 0, failed: 0 };
  const owner = new WeakMap(),
    real = new WeakMap();
  let batch = [],
    timer = 0,
    on = lim.u > 0 && lim.s > 0 && lim.t > 0,
    sel = null;
  const pool = new Map(),
    get = (k, f) => {
      let v = pool.get(k);
      if (!v) pool.set(k, (v = f()));
      return v;
    };
  const filler = (e, j) => {
    if (e.buffer) {
      const t = e.buffer.type,
        u = t === 'uniform';
      return {
        buffer: get(`b${t}${t === 'storage' ? j : ''}`, () =>
          dev.createBuffer({ size: 65536, usage: u ? 64 : 128, label: 'spbootFill' }),
        ),
      };
    }
    const z = e.texture.sampleType === 'depth';
    return get('t' + z, () =>
      dev
        .createTexture({
          size: [1, 1],
          format: z ? 'depth32float' : 'rgba8unorm',
          usage: z ? 20 : 4,
          label: 'spbootFill',
        })
        .createView(),
    );
  };
  const select = (i) => {
    if (!sel) {
      sel = dev.createBuffer({ size: 256 * MAX, usage: 72, label: 'spbootSel' });
      const a = new Uint32Array(64 * MAX);
      for (let k = 0; k < MAX; k++) a[k * 64] = k;
      dev.queue.writeBuffer(sel, 0, a);
    }
    return { buffer: sel, offset: 256 * i, size: 16 };
  };
  const solo = (J) => {
    let p;
    try {
      p = H.cpa.call(dev, J.d);
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(J.ok, J.no);
  };
  function flush() {
    timer = 0;
    if (!batch.length) return;
    const list = batch,
      groups = [];
    batch = [];
    for (const J of list) {
      let G = groups.find((g) => join(g, J.K, lim));
      if (!G) {
        G = group();
        G.js = [];
        if (!join(G, J.K, lim)) {
          solo(J);
          continue;
        }
        groups.push(G);
      }
      G.js.push(J);
    }
    for (const G of groups) {
      if (G.js.length < 2) {
        solo(G.js[0]);
        continue;
      }
      let p;
      try {
        const S = source(G),
          label = 'spbootJoin';
        G.bgl = dev.createBindGroupLayout({ label, entries: S.entries });
        p = H.cpa.call(dev, {
          label,
          layout: dev.createPipelineLayout({ bindGroupLayouts: [G.bgl] }),
          compute: { module: H.mod.call(dev, { label, code: S.code }), entryPoint: 'main' },
        });
      } catch (e) {
        p = Promise.reject(e);
      }
      p.then(
        (pipe) => {
          stats.groups++;
          stats.joined += G.js.length;
          G.js.forEach((J, i) => {
            const lay = { label: J.d.label || '' };
            owner.set(lay, { G, i, map: new Map(J.K.binds.map((b, j) => [b.b, G.ks[i].map[j]])) });
            const face = { label: J.d.label || '', getBindGroupLayout: () => lay };
            real.set(face, pipe);
            J.ok(face);
          });
        },
        (e) => {
          stats.failed++;
          stats.why ||= String(e?.message || e).slice(0, 160);
          G.js.forEach(solo);
        },
      );
    }
  }
  return {
    stats,
    take(d, code) {
      if (!on || !d?.compute || d.layout !== 'auto' || d.compute.constants || !want.test(d.label || '')) return null;
      let K = null;
      try {
        K = kernel(code, d.compute.entryPoint);
      } catch {}
      if (!K) return null;
      stats.kernels++;
      const J = { K, d };
      const p = new Promise((ok, no) => {
        J.ok = ok;
        J.no = no;
      });
      batch.push(J);
      if (!timer) timer = setTimeout(flush, 20);
      return p;
    },
    bind(d) {
      const J = d && owner.get(d.layout);
      if (!J) return null;
      const at = new Map();
      for (const e of d.entries) {
        const s = J.map.get(e.binding);
        if (s !== undefined) at.set(s, e.resource);
      }
      const list = [{ binding: 0, resource: select(J.i) }];
      J.G.slots.forEach((s, j) => list.push({ binding: j + 1, resource: at.get(j) || filler(s.b.e, j) }));
      return { layout: J.G.bgl, entries: list };
    },
    pipe: (p) => real.get(p),
    stop() {
      on = false;
      if (timer) clearTimeout(timer);
      flush();
    },
  };
}
