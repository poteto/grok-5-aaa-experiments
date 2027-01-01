const no = (m) => {
  throw new Error(m);
};
const ID = /(\.\s*)?(?<!\w)([A-Za-z_]\w*)/g;
const ids = (t) => new Set([...t.matchAll(ID)].filter((m) => !m[1]).map((m) => m[2]));
const ren = (t, M) => t.replace(ID, (s, d, k) => (!d && M.get(k)) || s);
const BI = {
  global_invocation_id: ['swG', 'vec3u'],
  local_invocation_id: ['swL', 'vec3u'],
  local_invocation_index: ['swI', 'u32'],
  workgroup_id: ['swW', 'vec3u'],
  num_workgroups: ['swN', 'vec3u'],
};
function parse(code) {
  const s = code.replace(/\/\/[^\n]*/g, ''),
    items = [];
  if (s.includes('/*') || /\bsw[A-Z]/.test(s)) no('text');
  for (const m of s.matchAll(/((?:@\w+(?:\([^)]*\))?\s*)*)(fn|struct|const|alias|var)\s*(<[^>]*>)?\s*(\w+)/g)) {
    const e0 = items.at(-1)?.e || 0;
    if (m.index < e0) continue;
    if (s.slice(e0, m.index).trim()) no('declaration');
    let e = m.index + m[0].length;
    if (m[2] === 'fn' || m[2] === 'struct') {
      let d = 0;
      e = s.indexOf('{', e);
      do {
        if (s[e] === '{') d++;
        else if (s[e] === '}') d--;
        e++;
      } while (d && e < s.length);
      if (s[e] === ';') e++;
    } else e = s.indexOf(';', e) + 1;
    const t = s.slice(m.index, e),
      x = { t, k: m[2], n: m[4], e, ids: ids(t), key: t.replace(/\s+/g, ' ') };
    if (m[1]) {
      if (/^@compute/.test(m[1])) {
        const q = /^@compute\s+@workgroup_size\(([\d,\s]+)\)\s*fn\s+(\w+)\s*\(([^]*?)\)\s*\{/.exec(t) || no('entry');
        x.wg = q[1].split(',').map(Number);
        while (x.wg.length < 3) x.wg.push(1);
        x.A = q[3]
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean)
          .map((a) => {
            const r = /^@builtin\((\w+)\)\s*(\w+)\s*:\s*(\w+)$/.exec(a),
              b = r && BI[r[1]];
            if (!b || b[1] !== r[3]) no('input');
            return [r[2], b];
          });
        x.body = t.slice(q[0].length - 1);
        x.entry = 1;
      } else {
        const q = /^@group\(0\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s*\w+\s*:\s*([^;]+);$/.exec(t) || no('binding');
        x.b = +q[1];
        x.sp = (q[2] || '').replace(/\s/g, '');
        x.ty = q[3].replace(/\s/g, '');
      }
    }
    items.push(x);
  }
  if (s.slice(items.at(-1)?.e || 0).trim()) no('declaration');
  const E = items.filter((x) => x.entry);
  if (E.length !== 1) no('entry');
  return { items, E: E[0], s };
}
function kind(x) {
  if (x.sp === '<uniform>') return { buffer: {} };
  if (x.sp === '<storage,read_write>') return { buffer: { type: 'storage' } };
  if (x.sp === '<storage,read>' || x.sp === '<storage>') return { buffer: { type: 'read-only-storage' } };
  if (x.sp) no('space');
  if (x.ty === 'sampler') return { sampler: {} };
  if (x.ty === 'texture_2d<f32>') return { texture: {} };
  if (x.ty === 'texture_depth_2d') return { texture: { sampleType: 'depth' } };
  const m = /^texture_storage_2d<(\w+),write>$/.exec(x.ty) || no('type');
  return { storageTexture: { format: m[1], access: 'write-only' } };
}
export function fuseCode(codes) {
  const V = codes.map(parse);
  const W = V[0].E.wg;
  if (V.some((v) => v.E.wg.join() !== W.join())) no('workgroup');
  const B = (v) => v.items.filter((x) => x.b != null);
  const shared = B(V[0]).filter((x) => V.every((v) => B(v).some((y) => y.n === x.n && y.sp === x.sp && y.ty === x.ty)));
  const defs = (v) => v.items.filter((x) => x.k !== 'fn' && x.b == null && x.k !== 'var');
  for (const x of shared)
    for (const v of V)
      for (const y of defs(v)) if (ids(x.ty).has(y.n) && defs(V[0]).find((z) => z.n === y.n)?.key !== y.key) no('type');
  const slots = shared.map((x) => ({ n: x.n, sp: x.sp, ty: x.ty })),
    pool = {};
  for (const v of V) {
    const used = {};
    v.map = [];
    v.M = new Map();
    for (const x of B(v)) {
      let i = shared.findIndex((y) => y.n === x.n);
      if (i < 0) {
        const k = x.sp + x.ty,
          j = (used[k] = (used[k] ?? -1) + 1),
          P = (pool[k] ||= []);
        if (P[j] == null) P[j] = slots.push({ n: 'swB' + slots.length, sp: x.sp, ty: x.ty }) - 1;
        i = P[j];
        v.M.set(x.n, slots[i].n);
      }
      v.map.push({ n: x.n, i });
    }
  }
  const L = slots.map(kind);
  if (
    L.filter((l) => l.storageTexture).length > 4 ||
    L.filter((l) => l.texture).length > 16 ||
    L.filter((l) => l.buffer?.type).length > 8 ||
    L.filter((l) => l.sampler).length > 16
  )
    no('limits');
  const out = [],
    have = new Map();
  let sw = '';
  V.forEach((v, k) => {
    const own = v.items.filter((x) => !x.entry && x.b == null),
      priv = new Set(v.M.keys());
    for (const x of own) {
      const h = have.get(x.n);
      if ((h && h !== x.key) || x.k === 'var') priv.add(x.n);
    }
    for (let g = true; g;) {
      g = false;
      for (const x of own)
        if (!priv.has(x.n) && [...x.ids].some((r) => r !== x.n && priv.has(r))) {
          priv.add(x.n);
          g = true;
        }
    }
    for (const x of own) if (priv.has(x.n)) v.M.set(x.n, x.n + '_sw' + k);
    for (const x of B(v)) if (v.M.has(x.n) && [...ids(x.ty)].some((r) => priv.has(r))) no('type');
    for (const x of own) {
      if (!priv.has(x.n)) {
        if (have.has(x.n)) continue;
        have.set(x.n, x.key);
      }
      out.push(ren(x.t, v.M));
    }
    out.push(`fn swP${k}(${v.E.A.map(([n, b]) => n + ': ' + b[1]).join(', ')}) ${ren(v.E.body, v.M)}`);
    sw += `case ${k}u: { swP${k}(${v.E.A.map((a) => a[1][0]).join(', ')}); }\n`;
  });
  const decl = slots.map((s, i) => `@group(0) @binding(${i}) var${s.sp} ${s.n}: ${s.ty};`);
  decl.push(`@group(0) @binding(${slots.length}) var<uniform> swK: vec4u;`);
  const code =
    decl.join('\n') +
    '\n' +
    out.join('\n') +
    `\n@compute @workgroup_size(${W}) fn main(${Object.entries(BI)
      .map(([k, b]) => `@builtin(${k}) ${b[0]}: ${b[1]}`)
      .join(', ')}) {\nswitch swK.x {\n${sw}default: {}\n} }`;
  return {
    code,
    maps: V.map((v) => v.map),
    layout: [...L, { buffer: {} }].map((l, binding) => ({ binding, visibility: 4, ...l })),
  };
}
export async function lensJoin(ctx, dev, list, shader) {
  if (ctx.query?.get('swift.lens') === '0' || ctx.baking || ctx.quality === 'ref' || ctx.engine?.isolate) return null;
  try {
    const J = fuseCode(list.map((l) => l[1]));
    const bgl = dev.createBindGroupLayout({ entries: J.layout });
    const p = await dev.createComputePipelineAsync({
      layout: dev.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      compute: { module: await shader(J.code, 'lens-joined'), entryPoint: 'main' },
    });
    const T = GPUTextureUsage,
      U = GPUBufferUsage,
      tex = (format, usage) => dev.createTexture({ size: [1, 1], format, usage }).createView();
    const fill = J.layout.map((l) =>
      l.sampler
        ? dev.createSampler()
        : l.storageTexture
          ? tex(l.storageTexture.format, T.STORAGE_BINDING)
          : l.texture
            ? tex(l.texture.sampleType === 'depth' ? 'depth32float' : 'rgba16float', T.TEXTURE_BINDING)
            : { buffer: dev.createBuffer({ size: 4096, usage: l.buffer.type ? U.STORAGE : U.UNIFORM }) },
    );
    const K = dev.createBuffer({ size: 256 * list.length, usage: U.UNIFORM | U.COPY_DST }),
      o = {};
    list.forEach(([name], k) => {
      dev.queue.writeBuffer(K, 256 * k, new Uint32Array([k, 0, 0, 0]));
      o[name] = {
        name,
        p,
        bind: (r) => {
          const R = fill.slice();
          R[R.length - 1] = { buffer: K, offset: 256 * k, size: 16 };
          for (const m of J.maps[k]) R[m.i] = r[m.n];
          return dev.createBindGroup({ layout: bgl, entries: R.map((resource, binding) => ({ binding, resource })) });
        },
      };
    });
    (globalThis.__swiftStats ||= {}).lens = { joined: list.length };
    return o;
  } catch (e) {
    console.warn('swift lens:', e?.message || e);
    return null;
  }
}
