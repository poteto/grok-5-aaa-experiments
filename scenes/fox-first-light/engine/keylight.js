import * as cfg from './light_key.js';

const SRC = (cfg.KEY_WGSL || '').trim(),
  MAP = cfg.KEY_MAP || {},
  OPT = cfg.KEY_SITES || {};
export const KEY_ON = !!SRC;
const BEGIN = '// keylight begin',
  END = '// keylight end';
const SITES = ['sunShadow', 'sunShadowCheap', 'shadowFixed', 'sceneShadow', 'cShadow'];
const OWNED = ['sunVis', 'volShadow', 'shadowAt'];

const INLINE = [
  ['textureStore(dstV, g.xy, vec4f(s / 8.0));', 's *= keyVisCoat(p); textureStore(dstV, g.xy, vec4f(s / 8.0));'],
];
const plain = (s) => s.replace(/\/\/[^\n]*/g, '');
const has = (n, s = SRC) => new RegExp(`\\bfn\\s+${n}\\s*\\(`).test(s);

function texName() {
  if (MAP.name) return MAP.name;
  const local = new Set([...plain(SRC).matchAll(/(\w+)\s*:\s*texture_/g)].map((m) => m[1]));
  for (const m of plain(SRC).matchAll(/texture\w+\s*\(\s*(\w+)/g))
    if (!local.has(m[1]) && !['noiseTex', 'skyCube', 'shadowMap'].includes(m[1])) return m[1];
  return 'keyMap';
}
const declared = plain(SRC).match(/@binding\((\d+)\)[^;]*@group\(0\)|@group\(0\)\s*@binding\((\d+)\)/);
const BINDING = declared ? +(declared[1] || declared[2]) : 7;

export function keyWGSL() {
  if (!KEY_ON) return '';
  return `${BEGIN}\n${declared ? '' : `@group(0) @binding(${BINDING}) var ${texName()}: texture_2d<f32>;\n`}${SRC}\n${has('keyVisCoat') ? '' : 'fn keyVisCoat(p: vec3f) -> f32 { return keyVis(p); }\n'}${END}\n`;
}

function functions(code) {
  const out = [],
    re = /\bfn\s+(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)\s*(?:->\s*([^{]+?))?\s*\{/g;
  for (let m; (m = re.exec(code));) {
    let d = 1,
      i = re.lastIndex;
    while (i < code.length && d) {
      const c = code[i++];
      if (c === '{') d++;
      else if (c === '}') d--;
    }
    const args = m[2]
      .split(/,(?![^<]*>)/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => ({ n: s.split(':')[0].trim(), t: s.slice(s.indexOf(':') + 1).trim() }));
    out.push({
      name: m[1],
      at: m.index,
      head: m[0],
      args,
      ret: (m[3] || '').trim(),
      src: code.slice(re.lastIndex, i - 1),
    });
    re.lastIndex = i;
  }
  return out;
}

export function wrapShadows(code, label = '') {
  const res = { code, wrapped: [], missed: [] };
  if (!KEY_ON || !code.includes(BEGIN) || !code.includes('shadowMap')) return res;
  const done = [];
  for (const [x, y] of [...(OPT.splice || []), ...INLINE])
    if (code.includes(x) && !done.length) {
      code = code.replace(x, y);
      done.push('inline');
    }
  res.wrapped.push(...done);
  const a = code.indexOf(BEGIN),
    b = code.indexOf(END, a);
  const scan = (
    code.slice(0, a).replace(/[^\n]/g, ' ') +
    code.slice(a, b).replace(/[^\n]/g, ' ') +
    code.slice(b)
  ).replace(/\/\/[^\n]*/g, (s) => ' '.repeat(s.length));
  const before = a ? functions(code.slice(0, a).replace(/\/\/[^\n]*/g, (s) => ' '.repeat(s.length))) : [];
  const fns = [...before, ...functions(scan)],
    calls = (f, n) => new RegExp(`\\b${n}\\s*\\(`).test(f.src);
  const known = new Set([...SITES, ...(OPT.add || [])]),
    skip = new Set([...OWNED, ...(OPT.skip || [])]);
  const fits = (f) =>
    f.args[0]?.t === 'vec3f' && f.ret === 'f32' && !f.args.some((x) => /texture|sampler|ptr/.test(x.t));
  const reach = new Set(
    fns.filter((f) => /\btexture(?:Sample|Gather|Load)\w*\s*\(\s*shadowMap\b/.test(f.src)).map((f) => f.name),
  );
  const byName = Object.fromEntries(fns.map((f) => [f.name, f]));
  for (let grew = true; grew;) {
    grew = false;
    for (const f of fns)
      if (
        !reach.has(f.name) &&
        [...reach].some(
          (n) => !fits(byName[n]) && !skip.has(n) && !/\bkeyVis\w*\s*\(/.test(byName[n].src) && calls(f, n),
        )
      ) {
        reach.add(f.name);
        grew = true;
      }
  }
  const edits = [];
  let tail = '';
  for (const n of reach) {
    const f = byName[n];
    if (skip.has(n) || /\bkeyVis\w*\s*\(/.test(f.src)) continue;
    if (!fits(f)) {
      if (!fns.some((g) => g !== f && reach.has(g.name) && calls(g, n))) res.missed.push(n);
      continue;
    }
    if (!known.has(n) && fns.some((g) => reach.has(g.name) && fits(g) && calls(g, n))) continue;
    const inner = f.head.match(/^fn\s+\w+/)[0],
      k = `${n === 'sceneShadow' ? 'keyVisCoat' : 'keyVis'}(${f.args[0].n})`;
    const own_ = OPT.route?.(
      n,
      f.args.map((x) => x.n),
      code,
      label,
    );
    if (own_) {
      edits.push([f.at, inner.length, `fn ${n}Raw`]);
      tail += `fn ${n}(${f.args.map((x) => `${x.n}: ${x.t}`).join(', ')}) -> f32 { return ${own_}; }\n`;
      res.wrapped.push(n);
      continue;
    }
    edits.push([f.at, inner.length, `fn ${n}Raw`]);
    const raw = `${n}Raw(${f.args.map((x) => x.n).join(', ')})`,
      lift = OPT.lift && (OPT.lift.sites || []).includes(n) && has(OPT.lift.fn);
    tail += `fn ${n}(${f.args.map((x) => `${x.n}: ${x.t}`).join(', ')}) -> f32 { return ${lift ? `${OPT.lift.by?.[n] || OPT.lift.fn}(${f.args[0].n}, ${raw})` : raw} * ${k}; }\n`;
    res.wrapped.push(n);
  }
  for (const [at, len, s] of edits.sort((x, y) => y[0] - x[0])) code = code.slice(0, at) + s + code.slice(at + len);
  if (done.length) res.missed.length = 0;
  res.code = code + '\n' + tail;
  return res;
}

let SHARED = null;
const ids = (s) => s.match(/[A-Za-z_]\w*/g) || [];
function shared() {
  const fns = functions(SRC).map((f) => ({
    name: f.name,
    at: f.at,
    end: f.at + f.head.length + f.src.length + 1,
    src: f.src,
  }));
  const by = new Map(fns.map((f) => [f.name, f]));
  for (const f of fns) f.deps = [...new Set(ids(f.src))];
  return by;
}
export function pruneShared(code) {
  const a = code.indexOf(SRC),
    b = a + SRC.length;
  if (a < 0 || code.indexOf(SRC, b) >= 0) return code;
  const by = (SHARED ||= shared());
  const blank = (t) => ' '.repeat(t.length);
  const rest = (code.slice(0, a) + blank(SRC) + code.slice(b)).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, blank);
  const fns = functions(rest),
    roots = [],
    outer = new Map();
  let gap = '',
    at = 0;
  for (const f of fns) {
    const pre = rest.slice(at, f.at);
    f.end = f.at + f.head.length + f.src.length + 1;
    if (rest[f.end - 1] !== '}' || outer.has(f.name)) return code;
    gap += pre + '\n';
    at = f.end;
    outer.set(f.name, f);
    const attr = pre.slice(Math.max(pre.lastIndexOf(';'), pre.lastIndexOf('}')) + 1);
    if (/@(vertex|fragment|compute)\b/.test(attr)) roots.push(f.name);
    else if (attr.includes('@')) return code;
  }
  gap += rest.slice(at);
  if (!roots.length || /\bfn\s/.test(gap)) return code;
  const live = new Set(),
    todo = [...roots, ...ids(gap)];
  while (todo.length) {
    const n = todo.pop();
    if (live.has(n)) continue;
    const f = by.get(n),
      g = outer.get(n);
    if (!f && !g) continue;
    live.add(n);
    if (f) for (const d of f.deps) todo.push(d);
    if (g) for (const d of ids(g.src)) if (by.has(d) || outer.has(d)) todo.push(d);
  }
  const cut = [];
  for (const f of by.values()) if (!live.has(f.name)) cut.push([a + f.at, a + f.end]);
  for (const f of fns) if (!live.has(f.name)) cut.push([f.at, f.end]);
  cut.sort((x, y) => x[0] - y[0]);
  let out = '',
    i = 0;
  for (const [x, y] of cut) {
    out += code.slice(i, x);
    i = y;
  }
  return out + code.slice(i);
}

const BPP = {
  r8unorm: 1,
  rg8unorm: 2,
  r16float: 2,
  rg16float: 4,
  rgba16float: 8,
  rgba32float: 16,
  rg32float: 8,
  r32float: 4,
};
export function installKey(r) {
  r.keySites = { wrapped: [], missed: [] };
  if (!KEY_ON) return null;
  const device = r.device,
    [w, h] = MAP.size || [1, 1],
    format = MAP.format || 'rgba8unorm',
    mips = MAP.mips || 1,
    U = GPUTextureUsage;
  const tex = device.createTexture({
    size: [w, h],
    format,
    mipLevelCount: mips,
    usage: U.TEXTURE_BINDING | U.COPY_DST | U.COPY_SRC | U.RENDER_ATTACHMENT | (MAP.usage || 0),
    label: 'keyMap',
  });
  for (let m = 0; m < mips; m++) {
    if (format === 'rgba8unorm' || format === 'r8unorm' || format === 'rg8unorm') {
      const W = Math.max(1, w >> m),
        H = Math.max(1, h >> m),
        n = (BPP[format] || 4) * W;
      device.queue.writeTexture({ texture: tex, mipLevel: m }, new Uint8Array(n * H).fill(255), { bytesPerRow: n }, [
        W,
        H,
      ]);
    } else {
      const e = device.createCommandEncoder();
      e.beginRenderPass({
        colorAttachments: [
          {
            view: tex.createView({ baseMipLevel: m, mipLevelCount: 1 }),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [1, 1, 1, 1],
          },
        ],
      }).end();
      device.queue.submit([e.finish()]);
    }
  }
  const own = Object.hasOwn(device, 'createShaderModule') ? device.createShaderModule.bind(device) : null;
  const make = (d) => (own ? own(d) : Object.getPrototypeOf(device).createShaderModule.call(device, d));
  const shield = OPT.shield || [];
  const pass = (d) => {
    const late = (c) => {
      const o = r.keyLate ? r.keyLate(c, d.label || '') : c;
      if (OPT.prune === false) return o;
      try {
        return pruneShared(o);
      } catch {
        return o;
      }
    };
    if (own || !r.keyHooks) return make(d);
    let code = d.code;
    const kept = [];
    for (const [a, b] of shield) {
      const i = code.indexOf(a),
        j = i < 0 ? -1 : code.indexOf(b, i);
      if (j < 0) continue;
      kept.push([code.slice(i, j), b]);
      code = code.slice(0, i) + code.slice(j);
    }
    const P = Object.getPrototypeOf(device);
    if (!P.__exMake) return make(d);
    for (const e of r.keyHooks) {
      try {
        const c = e.shader(code, d.label || '');
        if (typeof c === 'string') code = c;
      } catch (err) {
        console.error(`ext ${e.name} shader ${d.label || ''}: ${err.stack || err}`);
      }
    }
    for (const [s, b] of kept) {
      const j = code.indexOf(b);
      code = j < 0 ? code + '\n' + s : code.slice(0, j) + s + code.slice(j);
    }
    return P.__exMake.call(device, { ...d, code: late(code) });
  };
  device.createShaderModule = (d) => {
    const o = wrapShadows(d.code, d.label || '');
    for (const n of o.wrapped) if (!r.keySites.wrapped.includes(n)) r.keySites.wrapped.push(n);
    for (const n of o.missed)
      if (!r.keySites.missed.includes(n)) {
        r.keySites.missed.push(n);
        console.warn(
          `[keylight] ${d.label}: '${n}' reads the shadow map and skips keyVis; route it through sunShadow or call keyVis(p)`,
        );
      }
    return pass(o.wrapped.length ? { ...d, code: o.code } : d);
  };
  r.keyMap = tex;
  return { binding: BINDING, view: tex.createView() };
}
