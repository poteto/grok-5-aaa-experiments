import { layout, sampleWgsl, TSIZE } from './core.js';
import { FAMILIES, POOL } from './families.js';

const q = (() => {
  try {
    return new URLSearchParams(location.search);
  } catch {
    return new URLSearchParams();
  }
})();

export const ONLY = q.get('fine');
export const ON = ONLY !== '0' && typeof location !== 'undefined';
let FAMS = ON ? FAMILIES.filter((F) => F && (!ONLY || ONLY === '1' || ONLY.split(',').includes(F.name))) : [];
let L = { gens: [], charts: [], end: 64 };
try {
  L = layout(FAMS);
} catch (e) {
  console.warn('fine surfaces off: ' + e);
  FAMS = [];
}
export { FAMS, L };
export const state = { patched: [], missed: [] };

const close = (s, o) => {
  let d = 0;
  for (let i = o; i < s.length; i++) {
    const c = s[i];
    if (c === '{') d++;
    else if (c === '}' && --d === 0) return i;
  }
  return -1;
};
function fns(code) {
  const M = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(code))) {
    const o = code.indexOf('{', m.index),
      c = close(code, o);
    if (c < 0) break;
    M.set(m[1], { name: m[1], at: m.index, o, c, head: code.slice(m.index, o), body: code.slice(o + 1, c) });
    re.lastIndex = c;
  }
  return M;
}
const calls = (b) => new Set([...b.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]));

export const H = {
  fns,
  close,
  sub(code, a, b, opt) {
    const hit = typeof a === 'string' ? code.includes(a) : a.test(code);
    if (!hit) {
      if (!opt) H.miss.push(String(a).slice(0, 80));
      return code;
    }
    return code.replace(a, typeof b === 'function' ? b : () => b);
  },
  before(code, a, add, opt) {
    return H.sub(code, a, typeof a === 'string' ? add + '\n' + a : (m) => add + '\n' + m, opt);
  },
  after(code, a, add, opt) {
    return H.sub(code, a, typeof a === 'string' ? a + '\n' + add : (m) => m + '\n' + add, opt);
  },
  within(code, from, to, fn) {
    const i = code.indexOf(from);
    if (i < 0) {
      H.miss.push(from.slice(0, 80));
      return code;
    }
    const j = code.indexOf(to, i + from.length);
    if (j < 0) {
      H.miss.push(to.slice(0, 80));
      return code;
    }
    return code.slice(0, i) + fn(code.slice(i, j + to.length)) + code.slice(j + to.length);
  },
  entries(code, test) {
    const M = fns(code),
      top = M.get('materialSurface');
    if (!top) return [];
    const kids = [...calls(top.body)].filter(
      (n) => /^(merged_materialSurface|spdJ_materialSurface)/.test(n) && M.has(n),
    );
    const roots = kids.length ? kids : ['materialSurface'];
    return roots.filter((r) => {
      const seen = new Set([r]),
        todo = [r];
      while (todo.length) {
        const n = todo.pop(),
          F = M.get(n);
        if (!F) continue;
        test.lastIndex = 0;
        if (test.test(F.head + F.body)) return true;
        for (const k of calls(F.body))
          if (!seen.has(k) && M.has(k)) {
            seen.add(k);
            todo.push(k);
          }
      }
      return false;
    });
  },
  wrap(code, test, name, body, help = '') {
    const E = H.entries(code, test);
    if (!E.length) return code;
    let out = code;
    for (const e of E) {
      out = out.replace(new RegExp(`\\bfn\\s+${e}\\s*\\(`), `fn ${e}_${name}(`);
      out += `\nfn ${e}(si: SurfaceIn) -> Surface { var s = ${e}_${name}(si);\n${body}\nreturn s; }\n`;
    }
    return out + '\n' + help + '\n';
  },
  miss: [],
};

const memo = new Map();

export function tidy(code) {
  const s = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  let out = '',
    line = '',
    par = 0;
  const flush = () => {
    const t = line.trim();
    if (t) out += t + '\n';
    line = '';
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\n') {
      if (par) line += ' ';
      else flush();
      continue;
    }
    if (c === '(') par++;
    else if (c === ')') par--;
    if (par) {
      line += c;
      continue;
    }
    if (c === '}') {
      flush();
      out += '}';
      let j = i + 1;
      while (s[j] === ' ') j++;
      if (s[j] === ';') {
        out += ';';
        i = j;
      }
      out += '\n';
      continue;
    }
    line += c;
    if (c === ';' || c === '{') flush();
  }
  flush();
  return out;
}
const loose = (code) => /\n[ \t]+\S/.test(code) || code.includes('//');
const NEED = [
  ['linSamp', '@group(0) @binding(3) var linSamp: sampler;'],
  ['repSamp', '@group(0) @binding(4) var repSamp: sampler;'],
  ['srfTex', '@group(0) @binding(35) var srfTex: texture_2d_array<f32>;'],
  ['srfB', '@group(0) @binding(37) var<uniform> srfB: array<vec4f, 48>;'],
];

export function patch(code) {
  if (!FAMS.length || typeof code !== 'string' || code.length < 2000) return code;
  if (
    code.includes('fn ftSample(') ||
    !(code.includes('var s = materialSurface(si);') || FAMS.some((F) => F.marker && code.includes(F.marker)))
  )
    return code;
  let r = memo.get(code);
  if (r !== undefined) return r;
  const live = loose(code);
  r = live ? tidy(code) : code;
  const who = [];
  for (const F of FAMS) {
    if (!F.patch) continue;
    H.miss = [];
    try {
      const n = F.patch(r, H);
      if (n && n !== r && (!H.miss.length || F.partial)) {
        r = n;
        who.push(F.name);
      }
    } catch (e) {
      H.miss.push(String(e));
    }
    for (const m of H.miss) if (state.missed.length < 40) state.missed.push(F.name + ': ' + m);
  }
  if (!who.length) r = code;
  else {
    for (const [n, d] of NEED) if (!new RegExp(`\\bvar(<uniform>)?\\s+${n}\\s*:`).test(r)) r += '\n' + d + '\n';
    r = r.replace(/var<uniform>\s+srfB\s*:\s*array<vec4f,\s*48>/, `var<uniform> srfB: array<vec4f, ${TSIZE}>`);
    if (!/diagnostic\(off,\s*derivative_uniformity\)/.test(r)) r = 'diagnostic(off, derivative_uniformity);\n' + r;
    r += '\n' + sampleWgsl(L, r);
    state.patched.push(who.join('+'));
  }
  if (memo.size > 200) memo.clear();
  memo.set(code, r);
  return r;
}

export function hookDevice(device, quiet) {
  if (!FAMS.length) return;
  const D = (device.__fine = { wear: null, layer0: 0, layers: 0, table: null });
  const mk = device.createShaderModule.bind(device),
    plain = new WeakMap();
  device.createShaderModule = (desc) => {
    let c = desc.code;
    try {
      c = patch(desc.code);
    } catch (e) {
      c = desc.code;
    }
    if (c === desc.code) return mk(desc);
    const m = mk({ ...desc, code: c });
    plain.set(m, desc);
    return m;
  };
  const back = (desc) => {
    let o = null;
    for (const s of ['vertex', 'fragment']) {
      const d = desc?.[s] && plain.get(desc[s].module);
      if (!d) continue;
      o ||= { ...desc };
      let m = plain.get(d);
      if (!m) plain.set(d, (m = mk(d)));
      o[s] = { ...desc[s], module: m };
    }
    if (o) state.refused = (state.refused || 0) + 1;
    return o;
  };
  const orig = (d) => {
    let m = plain.get(d);
    if (!m) plain.set(d, (m = mk(d)));
    return m;
  };
  const bare = (desc) => {
    const d = !desc?.fragment && desc?.vertex && plain.get(desc.vertex.module);
    return d ? { ...desc, vertex: { ...desc.vertex, module: orig(d) } } : desc;
  };
  const rs = device.createRenderPipeline.bind(device);
  device.createRenderPipeline = (desc) => rs(bare(desc));
  const ra = device.createRenderPipelineAsync.bind(device);
  device.createRenderPipelineAsync = (desc) => {
    desc = bare(desc);
    const p = ra(desc);
    if (!plain.has(desc?.fragment?.module) && !plain.has(desc?.vertex?.module)) return p;
    return p.catch((e) => {
      const o = back(desc);
      if (!o) throw e;
      return ra(o).catch(() => {
        throw e;
      });
    });
  };
  if (quiet) return;
  const ct = device.createTexture.bind(device),
    cb = device.createBuffer.bind(device);
  device.createTexture = (desc) => {
    if (desc.label === 'wear' && desc.format === 'rgba8unorm' && Array.isArray(desc.size) && desc.size[0] === 1024) {
      const n = desc.size[2],
        want = Math.max(8, +(q.get('finepool') || globalThis.finePool || POOL) & ~1);
      const add = Math.min(want, (device.limits.maxTextureArrayLayers - n) & ~1);
      if (add >= 2) {
        D.layer0 = n;
        D.layers = add;
        return (D.wear = ct({
          ...desc,
          size: [1024, 1024, n + add],
          usage: desc.usage | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        }));
      }
    }
    return ct(desc);
  };
  device.createBuffer = (desc) =>
    desc.label === 'srfB' && desc.size === 768 ? (D.table = cb({ ...desc, size: TSIZE * 16 })) : cb(desc);
}
