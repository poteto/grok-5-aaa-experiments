const no = (m) => {
  throw new Error(m);
};
const ID = /(\.\s*)?(?<!\w)([A-Za-z_]\w*)/g;
const ids = (t) => new Set([...t.matchAll(ID)].filter((m) => !m[1]).map((m) => m[2]));
const ren = (t, M) => (M.size ? t.replace(ID, (s, d, k) => (!d && M.get(k)) || s) : t);
const MAIN = /^@compute @workgroup_size\(8, 8\) fn main\(@builtin\(global_invocation_id\) g: vec3u\) \{/;
function parse(code) {
  const items = [],
    s = code.replace(/\/\/[^\n]*/g, '');
  let at = 0;
  for (const m of s.matchAll(/((?:@\w+(?:\([^)]*\))?\s*)*)(fn|struct|const|alias|var)\s*(?:<[^>]*>)?\s*(\w+)/g)) {
    if (m.index < at) continue;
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
    const t = s.slice(m.index, e);
    at = e;
    items.push({ t, k: m[2], n: m[3], at: m[1], ids: ids(t), key: t.replace(/\s+/g, ' ') });
  }
  if (s.slice(at).trim()) no('declaration');
  return items;
}
export function joinGen(codes) {
  const out = [],
    have = new Map(),
    cases = [];
  codes.forEach((c, k) => {
    const items = parse(c),
      main = items.find((x) => x.n === 'main');
    if (!main || !MAIN.test(main.t) || /\bg\.z|\bg\b(?!\.xy)/.test(main.t.replace(MAIN, ''))) no('main');
    const own = items.filter((x) => x !== main),
      priv = new Set();
    for (const x of own) {
      if (x.at && !/^@group\(0\)\s*@binding\(\d\)\s*$/.test(x.at)) no('attribute');
      const h = have.get(x.n);
      if (h && h.key !== x.key) {
        if (x.at) no('binding');
        priv.add(x.n);
      }
    }
    for (let g = true; g;) {
      g = false;
      for (const x of own)
        if (!priv.has(x.n) && [...x.ids].some((r) => priv.has(r))) {
          priv.add(x.n);
          g = true;
        }
    }
    const M = new Map([...priv].map((n) => [n, n + '_sw' + k]));
    for (const x of own) {
      if (!priv.has(x.n)) {
        if (have.has(x.n)) continue;
        have.set(x.n, x);
      }
      out.push(ren(x.t, M));
    }
    out.push(`fn swg${k}(g: vec3u) ` + ren(main.t.replace(MAIN, '{'), M));
    cases.push(`case ${k}u: { swg${k}(g); }`);
  });
  out.push(
    `@group(0) @binding(2) var<uniform> swK: vec4u;\n@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { switch swK.x { ${cases.join(' ')} default: {} } }`,
  );
  return out.join('\n');
}
export function swiftGen(make, dev, ctx) {
  const E = ctx.engine,
    per = ctx.param('swift.gen', 8);
  if (ctx.baking || ctx.quality === 'ref' || E.isolate || ctx.query.has('nooverlap') || !(per > 1))
    return make(dev, ctx);
  const mods = new Map(),
    own = new Map();
  let plan = null,
    lay,
    pl;
  const build = () => {
    plan = new Map();
    const L = [...mods],
      n = Math.ceil(L.length / per);
    lay = dev.createBindGroupLayout({
      entries: [0, 1]
        .map((binding) => ({ binding, visibility: 4, storageTexture: { format: 'rgba16float' } }))
        .concat({ binding: 2, visibility: 4, buffer: {} }),
    });
    pl = dev.createPipelineLayout({ bindGroupLayouts: [lay] });
    for (let i = 0; i < n; i++) {
      const part = L.slice(Math.round((i * L.length) / n), Math.round(((i + 1) * L.length) / n)),
        label = part[0][1].label;
      if (part.length < 2) continue;
      const p = (async () =>
        dev.createComputePipelineAsync({
          label,
          layout: pl,
          compute: {
            module: dev.createShaderModule({ code: joinGen(part.map((x) => x[1].code)), label }),
            entryPoint: 'main',
          },
        }))();
      p.catch((e) => console.warn('swift gen:', e.message));
      part.forEach(([m], k) => plan.set(m, { p, k }));
    }
  };
  const F = {
    createShaderModule(d) {
      const m = dev.createShaderModule(d);
      if (d.label?.startsWith('tile ')) mods.set(m, d);
      return m;
    },
    createComputePipelineAsync(d) {
      if (!mods.has(d.compute.module) || d.layout !== 'auto') return dev.createComputePipelineAsync(d);
      if (!plan) build();
      const a = plan.get(d.compute.module);
      if (!a) return dev.createComputePipelineAsync(d);
      return a.p.then(
        (p) => {
          const u = dev.createBuffer({ size: 16, usage: 72 });
          dev.queue.writeBuffer(u, 0, new Uint32Array([a.k, 0, 0, 0]));
          const key = {};
          own.set(key, u);
          return { swPipe: p, getBindGroupLayout: () => key };
        },
        () => dev.createComputePipelineAsync(d),
      );
    },
    createBindGroup(d) {
      const u = own.get(d.layout);
      return dev.createBindGroup(
        u ? { layout: lay, entries: [...d.entries, { binding: 2, resource: { buffer: u } }] } : d,
      );
    },
    createCommandEncoder(d) {
      const e = dev.createCommandEncoder(d),
        b = e.beginComputePass.bind(e);
      e.beginComputePass = (x) => {
        const c = b(x),
          s = c.setPipeline.bind(c);
        c.setPipeline = (p) => s(p.swPipe || p);
        return c;
      };
      return e;
    },
  };
  const facade = new Proxy(dev, {
    get: (o, k) => {
      if (Object.hasOwn(F, k)) return F[k];
      const v = o[k];
      return typeof v === 'function' ? v.bind(o) : v;
    },
  });
  return make(facade, ctx);
}
