const GROUPS = [
  {
    l: [
      'dress-rim',
      'dress-banks',
      'river-rocks',
      'ride',
      'dress-river',
      'corefloor',
      'cover-wground',
      'ledge-veg',
      'cover-drape',
      'wear.track',
      'ledge',
      'cover-solids',
    ],
  },
  { l: ['horn', 'horn-far'], n: 2 },
  { l: ['stands-far'], n: 2 },
  { l: ['trees-s2', 'trees-s2-fine'], n: 2 },
];
const no = (m) => {
  throw new Error(m);
};
const ID = /(\.\s*)?(?<![\w.])([A-Za-z_]\w*)/g;
const ids = (t) => new Set([...t.matchAll(ID)].filter((m) => !m[1]).map((m) => m[2]));
const ren = (t, M) => (M.size ? t.replace(ID, (s, d, k) => (!d && M.get(k)) || s) : t);
const list = (s) => {
  const o = [];
  let d = 0,
    a = 0;
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '<') d++;
    else if (c === ')' || c === '>') d--;
    else if (!d && (c === ',' || i === s.length)) {
      const x = s.slice(a, i).trim();
      if (x) o.push(x);
      a = i + 1;
    }
  }
  return o;
};
const grow = (S, items) => {
  for (let g = true; g;) {
    g = false;
    for (const x of items)
      if (!S.has(x.n) && [...x.ids].some((r) => S.has(r))) {
        S.add(x.n);
        g = true;
      }
  }
  return S;
};
const TY = /^(f32|u32|i32|vec[234][fui])$/;
const width = (t) => (t[0] === 'v' ? +t[3] : 1);
const kind = (t) => (t[0] === 'v' ? t[4] : t[0]);
const sw = (n) => (n === 4 ? '' : '.' + 'xyzw'.slice(0, n));
function field(f) {
  const m = /^((?:@\w+\([^)]*\)\s*)*)(\w+)\s*:\s*(.+)$/s.exec(f) || no('field ' + f);
  const o = { n: m[2], ty: m[3].replace(/\s+/g, '') };
  for (const [, a, v] of m[1].matchAll(/@(\w+)\(([^)]*)\)/g)) {
    if (a === 'location') o.loc = +v;
    else if (a === 'builtin') o.bi = v.trim();
    else if (a === 'interpolate' && /^flat/.test(v)) o.flat = 1;
    else no('attribute ' + a);
  }
  return o;
}
const bi = (f, vert) => {
  f.v =
    vert && f.bi === 'vertex_index'
      ? 'jnVi'
      : vert && f.bi === 'instance_index'
        ? 'jnIi'
        : !vert && f.bi === 'front_facing'
          ? 'jnFf'
          : no('builtin ' + f.bi);
  return f;
};
export function parse(code) {
  const s = code.replace(/\/\/[^\n]*/g, '');
  if (s.includes('/*') || /\b(jn[A-Z]|Jn[A-Z])/.test(s)) no('text');
  const items = [],
    re = /((?:@\w+(?:\([^)]*\))?\s*)*)(fn|struct|const|alias|var)\b\s*(?:<[^>]*>)?\s*(\w+)/g;
  let at = 0,
    m;
  while (((re.lastIndex = at), (m = re.exec(s)))) {
    if (s.slice(at, m.index).trim()) no('declaration');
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
    if (e <= 0) no('end');
    const t = s.slice(m.index, e),
      x = { t, k: m[2], n: m[3], ids: ids(t), key: t.replace(/\s+/g, ' ') };
    at = e;
    if (m[1]) {
      if (/^@(vertex|fragment)\s+$/.test(m[1])) x.entry = 1;
      else {
        const b =
          /^@group\(1\)\s*@binding\((\d+)\)\s*var(<\s*(uniform|storage(\s*,\s*read)?)\s*>)?\s*\w+\s*:\s*([^;]+);$/.exec(
            t,
          ) || no('binding');
        x.b = +b[1];
        x.sp = b[2] || '';
        x.ty = b[5].trim();
        if ((!x.sp && !/^(texture_|sampler)/.test(x.ty)) || /storage_/.test(x.ty)) no('resource');
      }
    } else if (m[2] === 'var' && !/^var\s*<\s*private\s*>/.test(t)) no('var');
    if (m[2] === 'struct') x.f = list(t.slice(t.indexOf('{') + 1, t.lastIndexOf('}'))).map(field);
    items.push(x);
  }
  if (s.slice(at).trim()) no('tail');
  const by = new Map(items.map((x) => [x.n, x]));
  const sig = (n) => {
    const t = by.get(n)?.t || no(n),
      m = /^@\w+\s+fn\s+\w+\s*\(([^]*?)\)\s*->\s*(\w+)\s*\{/.exec(t) || no(n);
    return { a: list(m[1]).map(field), r: m[2], body: t.slice(m[0].length - 1), ids: by.get(n).ids };
  };
  const V = sig('vs'),
    F = sig('fs'),
    st = by.get(V.r);
  if (F.r !== 'GOut' || !st?.f) no('signature');
  for (const f of st.f) if (f.bi ? f.bi !== 'position' : f.loc === undefined || !TY.test(f.ty)) no('varying');
  const io = (a, vert) =>
    a.map((p) => {
      if (p.bi) return bi(p, vert);
      if (p.loc !== undefined) return vert && TY.test(p.ty) ? p : no('input');
      const S = by.get(p.ty);
      if (!S?.f || (!vert && S !== st)) no('input');
      if (vert)
        for (const f of S.f) {
          if (f.bi) bi(f, 1);
          else if (f.loc === undefined || !TY.test(f.ty)) no('input');
        }
      return { ...p, S };
    });
  const live = new Set(),
    todo = [...V.ids, ...F.ids];
  while (todo.length) {
    const n = todo.pop(),
      x = by.get(n);
    if (x && !live.has(n)) {
      live.add(n);
      for (const r of x.ids) todo.push(r);
    }
  }
  const own = items.filter((x) => !x.entry && live.has(x.n));
  return { items: own, V, F, st, vin: io(V.a, 1), fin: io(F.a, 0), pos: (st.f.find((f) => f.bi) || no('position')).n };
}
const FMT = {
  float32: ['f', 1],
  float32x2: ['f', 2],
  float32x3: ['f', 3],
  float32x4: ['f', 4],
  uint32: ['u', 1],
  uint32x2: ['u', 2],
  uint32x3: ['u', 3],
  uint32x4: ['u', 4],
  sint32: ['i', 1],
  sint32x2: ['i', 2],
  sint32x3: ['i', 3],
  sint32x4: ['i', 4],
  unorm8x4: ['f', 4, 'unpack4x8unorm'],
  snorm8x4: ['f', 4, 'unpack4x8snorm'],
};
const pullable = (vb) =>
  vb.length <= 2 &&
  vb.every((b) => b && b.arrayStride % 4 === 0 && b.attributes.every((a) => FMT[a.format] && a.offset % 4 === 0));
function pull(vb, f) {
  for (let j = 0; j < vb.length; j++)
    for (const a of vb[j].attributes)
      if (a.shaderLocation === f.loc) {
        const [c, n, un] = FMT[a.format],
          w = width(f.ty),
          B = `jnB${j}`,
          o = `(${vb[j].stepMode === 'instance' ? 'jnIi' : 'jnVi'} * ${vb[j].arrayStride / 4}u + ${a.offset / 4}u`;
        if (c !== kind(f.ty) || w > n) no('format');
        const at = (i) => `${B}[${o} + ${i}u)]`,
          cv = (x) => (c === 'u' ? x : `bitcast<${c}32>(${x})`);
        if (un) return `${un}(${at(0)})${sw(w)}`;
        return w === 1 ? cv(at(0)) : `vec${w}${c}(${[...Array(w)].map((_, i) => cv(at(i))).join(', ')})`;
      }
  no('attribute');
}
export function joinShaders(L, twin) {
  const out = [],
    have = new Map(),
    res = [],
    resAt = new Map();
  const same = L.every((v) => JSON.stringify(v.vb) === JSON.stringify(L[0].vb));
  if (!same && !L.every((v) => pullable(v.vb))) no('vertex layout');
  L.forEach((v, k) => {
    const own = v.P.items,
      priv = new Set();
    for (const x of own) {
      if (x.f?.some((f) => f.loc !== undefined || f.bi)) {
        priv.add(x.n);
        continue;
      }
      if (x.b !== undefined) {
        x.rk = (twin ? x.b : v.res(x.b)) + '|' + x.sp + x.ty;
        x.key = 'r' + x.rk;
        if (twin && resAt.has(x.b) && resAt.get(x.b) !== x.rk) no('bindings differ');
        if (twin) resAt.set(x.b, x.rk);
      }
      const h = have.get(x.n);
      if (h && h.key !== x.key) priv.add(x.n);
    }
    v.M = new Map([...grow(priv, own)].map((n) => [n, n + '_jn' + k]));
    for (const x of own) {
      if (!priv.has(x.n)) {
        if (have.has(x.n)) continue;
        have.set(x.n, x);
      }
      const nm = v.M.get(x.n) || x.n;
      if (x.b !== undefined) {
        let b = x.b;
        if (!twin) {
          const rk = x.rk + ([...ids(x.ty)].some((i) => v.M.has(i)) ? '#' + k : '');
          if (!resAt.has(rk)) resAt.set(rk, res.push({ k, b }) - 1);
          b = resAt.get(rk);
        }
        out.push(`@group(1) @binding(${b}) var${x.sp} ${nm}: ${ren(x.ty, v.M)};`);
      } else if (x.f) out.push(`struct ${nm} { ${x.f.map((f) => f.n + ': ' + ren(f.ty, v.M)).join(', ')} }`);
      else out.push(ren(x.t, v.M));
    }
  });
  const slots = [],
    ins = new Map();
  const slot = (used, cls) => {
    const j = (used[cls] = (used[cls] || 0) + 1);
    let S = slots.find((s) => s.cls === cls && s.j === j);
    if (!S) slots.push((S = { cls, j, i: slots.length }));
    return 's' + S.i;
  };
  let vs = '',
    fs = '',
    ff = false,
    nb = 0;
  L.forEach((v, k) => {
    const { P, M } = v,
      T = M.get(P.st.n),
      c = k < L.length - 1 ? `case ${k}u` : 'default';
    const used = {};
    let put = '',
      get = '';
    for (const f of P.st.f) {
      if (f.bi) continue;
      const w = width(f.ty),
        kd = kind(f.ty),
        s = slot(used, kd + (f.flat || kd !== 'f' ? 'F' : ''));
      put += `o.${s} = vec4${kd}(r.${f.n}${`, 0${kd}`.repeat(4 - w)}); `;
      get += `r.${f.n} = i.${s}${sw(w)}; `;
    }
    const val = (f) => {
      if (f.v) return f.v;
      if (!same) return pull(v.vb, f);
      if (ins.has(f.loc) && ins.get(f.loc) !== f.ty) no('input types');
      ins.set(f.loc, f.ty);
      return 'jnI.a' + f.loc;
    };
    if (!same) nb = Math.max(nb, v.vb.length);
    const va = P.vin.map((p) => (p.S ? `${ren(p.ty, M)}(${p.S.f.map(val).join(', ')})` : val(p)));
    const fa = P.fin.map((p) => {
      if (p.v) ff = true;
      return p.S ? 'r' : p.v;
    });
    const args = (a) => a.map((p) => `${ren(p.n, M)}: ${ren(p.ty, M)}`).join(', ');
    out.push(
      `fn jnV${k}(${args(P.vin)}) -> ${T} ${ren(P.V.body, M)}`,
      `fn jnF${k}(${args(P.fin)}) -> GOut ${ren(P.F.body, M)}`,
    );
    vs += `${c}: { let r = jnV${k}(${va.join(', ')}); o.pos = r.${P.pos}; ${put}}\n`;
    fs += `${c}: { var r: ${T}; r.${P.pos} = i.pos; ${get}return jnF${k}(${fa.join(', ')}); }\n`;
  });
  if (slots.length > (ff ? 15 : 16)) no('too many varyings');
  const I = [...ins].map(([l, t]) => `@location(${l}) a${l}: ${t}`);
  const code = [
    '@group(2) @binding(0) var<uniform> jnK: vec4u;',
    ...[...Array(nb)].map((_, j) => `@group(2) @binding(${j + 1}) var<storage, read> jnB${j}: array<u32>;`),
    ...out,
    I.length ? `struct JnI { ${I} }` : '',
    `struct JnV { ${['@builtin(position) pos: vec4f', ...slots.map((s) => `@location(${s.i}) ${s.cls[1] ? '@interpolate(flat) ' : ''}s${s.i}: vec4${s.cls[0]}`)]} }`,
    `@vertex fn vs(@builtin(vertex_index) jnVi: u32, @builtin(instance_index) jnIi: u32${I.length ? ', jnI: JnI' : ''}) -> JnV { var o: JnV; switch jnK.x {\n${vs}} return o; }`,
    `@fragment fn fs(i: JnV${ff ? ', @builtin(front_facing) jnFf: bool' : ''}) -> GOut { switch jnK.x {\n${fs}} }`,
  ].join('\n');
  return { code, res, nb, vb: same ? L[0].vb : [] };
}
const KNOWN = new Set([
  'label',
  'code',
  'order',
  'vertexBuffers',
  'bindGroupLayout',
  'bindGroup',
  'cullMode',
  'shadowCull',
  'topology',
  'draw',
  'castsStaticShadow',
  'castsDynamicShadow',
  'layer',
  'cacheLive',
  'cacheCost',
  'liveUpdate',
  'keepUpdating',
]);
const PASS = [
  'setIndexBuffer',
  'setScissorRect',
  'setViewport',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
  'setBlendConstant',
  'setStencilReference',
  'executeBundles',
];
const DRAWS = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'];
const LIM = [
  ['maxSampledTexturesPerShaderStage', (e) => e.texture],
  ['maxSamplersPerShaderStage', (e) => e.sampler],
  ['maxStorageBuffersPerShaderStage', (e) => /storage/.test(e.buffer?.type)],
  ['maxUniformBuffersPerShaderStage', (e) => e.buffer && !/storage/.test(e.buffer.type)],
];
const fits = (lim, E) =>
  [1, 2].every((st) => LIM.every(([k, f]) => E.filter((e) => e.visibility & st && f(e)).length <= lim[k]));
const ODD = /setBindGroup|setPipeline|executeBundles|setVertexBuffer\s*\([^,()]*,[^,()]*,/;
const shape = (d) => (d.topology || 'triangle-list') + (d.cullMode || 'none');
export function joinLit(E, common, shader) {
  if (
    E.baking ||
    E.isolate ||
    E.quality === 'ref' ||
    !(E.params.read('headroom', 1) > 0) ||
    !(E.params.read('joinlit', 1) > 0)
  )
    return;
  const dev = E.device,
    seen = new WeakMap(),
    add = E.addDrawable.bind(E),
    stats = (E.joined = []);
  const mkL = (d) => dev.createBindGroupLayout(d),
    mkG = (d) => dev.createBindGroup(d);
  const L0 = dev.createBindGroupLayout.bind(dev),
    G0 = dev.createBindGroup.bind(dev),
    mkB = dev.createBuffer.bind(dev);
  dev.createBindGroupLayout = (d) => {
    const l = L0(d);
    seen.set(
      l,
      Array.from(d.entries, (e) => ({ ...e })),
    );
    return l;
  };
  dev.createBindGroup = (d) => {
    const g = G0(d);
    seen.set(
      g,
      Array.from(d.entries, (e) => ({
        binding: e.binding,
        resource: e.resource?.buffer ? { ...e.resource } : e.resource,
      })),
    );
    return g;
  };
  dev.createBuffer = (d) => mkB(d.usage & 32 ? { ...d, usage: d.usage | 128 } : d);
  const G = GROUPS.map((g) => ({ ...g, held: [] })),
    twins = new Map();
  const drop = (l, x) => {
    const i = l.indexOf(x);
    if (i >= 0) l.splice(i, 1);
  };
  const alone = (h) => {
    const o = E.owner;
    E.owner = h.dr.owner;
    let r;
    try {
      r = add({ ...h.d, bindGroup: h.dr.bindGroup });
    } finally {
      E.owner = o;
    }
    drop(E.drawables, r);
    drop(E.pending, r.job);
    return r.job.then(() => {
      h.dr.pipe = r.pipe;
      h.dr.spipe = r.spipe;
    });
  };
  const solo = (h) => {
    h.gone = true;
    const j = alone(h);
    j.catch(() => {});
    E.pending.push(j);
    h.fin(j);
  };
  const idOf = new Map();
  const oid = (o) => {
    if (!idOf.has(o)) idOf.set(o, idOf.size);
    return idOf.get(o);
  };
  const resOf = (h, b) => h.ent.find((e) => e.binding === b)?.resource || no('binding ' + b);
  const shadows = new Map();
  const shadow = (d) => {
    if (!d.castsStaticShadow) return null;
    const key = shape(d) + (d.shadowCull || '') + d.code;
    if (!shadows.has(key))
      shadows.set(
        key,
        shader(dev, common + d.code, d.label).then((module) =>
          dev.createRenderPipelineAsync({
            label: d.label + '-shadow',
            layout: dev.createPipelineLayout({ bindGroupLayouts: [E.bgl, d.bindGroupLayout || E.emptyBGL] }),
            vertex: { module, entryPoint: 'vsShadow', buffers: d.vertexBuffers || [] },
            fragment: /fn\s+fsShadow/.test(d.code) ? { module, entryPoint: 'fsShadow', targets: [] } : undefined,
            primitive: { topology: d.topology || 'triangle-list', cullMode: d.shadowCull || 'none' },
            depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true },
          }),
        ),
      );
    return shadows.get(key);
  };
  function plan(L) {
    const lay = (h) => JSON.stringify(h.lay);
    const twin = L.every((h) => lay(h) === lay(L[0]));
    for (const h of L)
      h.res = (b) => {
        const r = resOf(h, b);
        return r.buffer ? `${oid(r.buffer)}:${r.offset || 0}:${r.size || 0}` : '' + oid(r);
      };
    const J = joinShaders(L, twin);
    J.twin = twin;
    J.ents = twin
      ? L[0].lay
      : J.res.map((r, i) => ({ ...(L[r.k].lay.find((e) => e.binding === r.b) || no('layout')), binding: i }));
    if (!twin && J.ents.some((e) => e.buffer?.hasDynamicOffset)) no('dynamic offset');
    J.e2 = [
      { binding: 0, visibility: 3, buffer: {} },
      ...[...Array(J.nb)].map((_, j) => ({ binding: j + 1, visibility: 1, buffer: { type: 'read-only-storage' } })),
    ];
    if (!fits(dev.limits, [...(seen.get(E.bgl) || []), ...J.ents, ...J.e2])) no('limits');
    return J;
  }
  async function build(L, J) {
    const d0 = L[0].d;
    const l1 = J.twin ? d0.bindGroupLayout || E.emptyBGL : mkL({ entries: J.ents });
    const mk1 = (k, ent) =>
      mkG({
        layout: l1,
        entries: J.res.map((r, i) => ({ binding: i, resource: resOf(r.k === k ? { ent } : L[r.k], r.b) })),
      });
    const g1 = J.twin ? null : mk1(-1);
    const l2 = mkL({ entries: J.e2 });
    const layout = dev.createPipelineLayout({ bindGroupLayouts: [E.bgl, l1, l2] });
    const sh = Promise.all(L.map((h) => shadow(h.d)));
    sh.catch(() => {});
    const module = await shader(dev, common + J.code, d0.label);
    const pipes = new Map();
    const pipe = (d) => {
      const key = shape(d);
      if (!pipes.has(key))
        pipes.set(
          key,
          dev.createRenderPipelineAsync({
            label: d.label,
            layout,
            vertex: { module, entryPoint: 'vs', buffers: J.vb },
            fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'rg16float' }] },
            primitive: { topology: d.topology || 'triangle-list', cullMode: d.cullMode || 'none' },
            depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
          }),
        );
      return pipes.get(key);
    };
    await pipe(d0);
    const [P, S] = await Promise.all([Promise.all(L.map((h) => pipe(h.d))), sh]);
    const U = mkB({ size: 256 * L.length, usage: 64 | 8 }),
      u = new Uint32Array(64 * L.length);
    L.forEach((_, k) => {
      u[k * 64] = k;
    });
    dev.queue.writeBuffer(U, 0, u);
    const none = J.nb ? mkB({ size: 16, usage: 128 }) : null;
    L.forEach((h, k) => {
      const grp = (bufs) =>
        mkG({
          layout: l2,
          entries: [
            { binding: 0, resource: { buffer: U, offset: k * 256, size: 16 } },
            ...[...Array(J.nb)].map((_, j) => ({ binding: j + 1, resource: { buffer: bufs[j] || none } })),
          ],
        });
      const fixed = !h.vb.length || !J.nb ? grp([]) : null;
      h.use = (dr, spipe) => {
        const draw = dr.draw;
        let bg = dr.bindGroup,
          g = g1;
        dr.pipe = P[k];
        if (spipe) dr.spipe = spipe;
        const cache = [];
        let cur = null,
          p0 = null;
        const bufs = [];
        const bind = () => {
          if (cur) return;
          let c = cache.find((c) => c.a === bufs[0] && c.b === bufs[1]);
          if (!c) {
            c = { a: bufs[0], b: bufs[1], g: grp(bufs) };
            cache.unshift(c);
            if (cache.length > 8) cache.pop();
          }
          p0.setBindGroup(2, (cur = c.g));
        };
        const px = fixed
          ? null
          : {
              setVertexBuffer(i, b, o) {
                if (o) no(h.d.label + ': vertex offset');
                if (bufs[i] !== b) {
                  bufs[i] = b;
                  cur = null;
                }
              },
            };
        if (px) {
          for (const f of PASS) px[f] = (...a) => p0[f](...a);
          for (const f of DRAWS)
            px[f] = (...a) => {
              bind();
              p0[f](...a);
            };
        }
        dr.draw = (p, v) => {
          if (v?.kind && v.kind !== 'main') return draw.call(dr, p, v);
          if (g1) {
            if (dr.bindGroup !== bg) {
              bg = dr.bindGroup;
              try {
                g = mk1(k, seen.get(bg));
              } catch {
                g = g1;
              }
            }
            p.setBindGroup(1, g);
          }
          if (fixed) {
            p.setBindGroup(2, fixed);
            return draw.call(dr, p, v);
          }
          p0 = p;
          cur = null;
          draw.call(dr, px, v);
        };
      };
      h.use(h.dr, S[k]);
    });
    stats.push(L.map((h) => h.d.label));
  }
  const run = (L) => {
    if (L.length < 2) return Promise.all(L.map(alone));
    let J;
    try {
      J = plan(L);
    } catch (e) {
      if (L.length > 3) {
        const m = L.length >> 1;
        return Promise.all([run(L.slice(0, m)), run(L.slice(m))]);
      }
      console.warn('joined shaders off:', L.map((h) => h.d.label).join(' '), e.message);
      return Promise.all(L.map(alone));
    }
    return build(L, J).catch((e) => {
      console.warn('joined shaders off:', L.map((h) => h.d.label).join(' '), e.message);
      return Promise.all(L.map(alone));
    });
  };
  const go = (g) => {
    if (g.done) return;
    g.done = true;
    const L = [];
    for (const h of g.held) {
      if (h.gone) continue;
      if (h.dr.bindGroup !== h.d.bindGroup) {
        h.ent = seen.get(h.dr.bindGroup);
        h.d = { ...h.d, bindGroup: h.dr.bindGroup };
      }
      if (!E.drawables.includes(h.dr)) h.fin(null);
      else if (!h.ent || ODD.test(String(h.dr.draw))) solo(h);
      else L.push(h);
    }
    L.sort((a, b) =>
      a.d.label < b.d.label ? -1 : a.d.label > b.d.label ? 1 : a.d.code < b.d.code ? -1 : a.d.code > b.d.code ? 1 : 0,
    );
    const job = run(L);
    job.catch(() => {});
    E.pending.push(job);
    for (const h of L) h.fin(job);
  };
  const hold = (d, g) => {
    const dr = { ...d, layer: 'opaque', owner: E.owner, readsScene: false };
    const h = { d, dr, vb: d.vertexBuffers || [] };
    const job = (dr.job = new Promise((r) => {
      h.fin = r;
    }));
    job.catch(() => {});
    h.job = job;
    Object.defineProperty(dr, 'job', {
      configurable: true,
      enumerable: true,
      get() {
        if (!g.done && !h.gone) {
          if (g.n) setTimeout(() => go(g));
          else solo(h);
        }
        return h.gone || !h.wait ? job : h.wait;
      },
      set(v) {
        Object.defineProperty(dr, 'job', { value: v, writable: true, configurable: true, enumerable: true });
      },
    });
    E.drawables.push(dr);
    if (d.order) E.drawables.sort((a, b) => (a.order || 0) - (b.order || 0));
    return h;
  };
  E.addDrawable = function (d) {
    if (!E.bgl || typeof d.code !== 'string' || d.castsDynamicShadow || (d.layer && d.layer !== 'opaque'))
      return add(d);
    const g = G.find((g) => !g.done && g.l.includes(d.label)),
      T = !g && twins.get(d.code);
    if (
      (!g && !T) ||
      typeof d.draw !== 'function' ||
      ODD.test(String(d.draw)) ||
      Object.keys(d).some((k) => !KNOWN.has(k))
    )
      return add(d);
    if (T) {
      if (
        T.d.bindGroup !== d.bindGroup ||
        T.d.bindGroupLayout !== d.bindGroupLayout ||
        shape(T.d) !== shape(d) ||
        JSON.stringify(T.vb) !== JSON.stringify(d.vertexBuffers || [])
      )
        return add(d);
      const h = hold(d, T.g);
      h.wait = T.job.then(async () => {
        if (h.gone) return;
        h.gone = true;
        if (!T.use) return alone(h);
        T.use(h.dr, await shadow(d));
      });
      h.wait.catch(() => {});
      E.pending.push(h.wait);
      return h.dr;
    }
    const lay = d.bindGroupLayout ? seen.get(d.bindGroupLayout) : [],
      ent = d.bindGroup ? seen.get(d.bindGroup) : [];
    if (!lay || !ent) return add(d);
    let P;
    try {
      P = parse(d.code);
    } catch (e) {
      console.warn('joined shaders: ' + d.label + ' left out:', e.message);
      return add(d);
    }
    const h = Object.assign(hold(d, g), { P, lay, ent, g });
    g.held.push(h);
    twins.set(d.code, h);
    if (g.n && g.held.length >= g.n) go(g);
    return h.dr;
  };
  const flush = E.flush;
  E.flush = function () {
    for (const g of G) go(g);
    delete E.flush;
    return flush.call(this);
  };
}
