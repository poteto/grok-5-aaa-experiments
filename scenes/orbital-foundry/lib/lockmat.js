//
//
//
//
//
//
//
//
//

const KEY = Symbol.for('of.lockMat');
const MARK = 'lkm_';

function close(c, open, a = '{', b = '}') {
  let i = open + 1,
    d = 1;
  while (d && i < c.length) {
    const ch = c[i++];
    if (ch === a) d++;
    else if (ch === b) d--;
  }
  return d ? -1 : i;
}
const blank = (c) => c.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const count = (s, re) => (s.match(re) || []).length;

function fnAt(c, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(c);
  if (!m) return null;
  const p = m.index + m[0].length - 1,
    q = close(c, p, '(', ')');
  if (q < 0) return null;
  const o = c.indexOf('{', q),
    e = close(c, o);
  if (o < 0 || e < 0) return null;
  return {
    name,
    at: m.index,
    o,
    e,
    params: c.slice(p + 1, q - 1),
    ret: c.slice(q, o).replace(/->|\s/g, ''),
    body: c.slice(o + 1, e - 1),
  };
}

//
function statements(body) {
  const L = [];
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i++;
    if (i >= body.length) break;
    const a = i;
    let d = 0,
      blk = false;
    for (; i < body.length; i++) {
      const ch = body[i];
      if (ch === '(' || ch === '[') d++;
      else if (ch === ')' || ch === ']') d--;
      else if (ch === ';' && !d) {
        i++;
        break;
      } else if (ch === '{' && !d) {
        blk = true;
        i = close(body, i);
        if (i < 0) return null;
        const nx = /^\s*else\b/.exec(body.slice(i, i + 20));
        if (!nx) break;
        i += nx[0].length - 1;
      }
    }
    L.push({ s: body.slice(a, i).trim(), a, b: i, top: !blk });
  }
  return L;
}

const BUILTIN = new Set([
  'u32',
  'i32',
  'f32',
  'bool',
  'true',
  'false',
  'select',
  'min',
  'max',
  'bitcast',
  'vec2u',
  'vec3u',
  'vec4u',
  'vec2i',
  'vec4i',
  'vec2',
  'vec3',
  'vec4',
  'vec2f',
  'vec3f',
  'vec4f',
  'if',
  'for',
  'while',
  'switch',
  'return',
]);
const TABLE = new Set(['mr_tab', 'mr_cfg']);
const ids = (s) =>
  [
    ...s
      .replace(/(?<![\w.])(?:0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fhiu]?)/g, ' ')
      .matchAll(/(?<![.\w])([A-Za-z_]\w*)(\s*\()?/g),
  ].map((m) => ({ n: m[1], call: !!m[2] }));

/*                                                                                    */
export function earlyTest(src) {
  const c = blank(src),
    B = fnAt(c, 'fpx_body');
  if (!B || B.ret) return null;
  const L = statements(B.body);
  if (!L) return null;
  //
  let k = -1,
    cond = null,
    neg = false,
    from = -1;
  for (let j = 0; j < L.length; j++) {
    const m = /^if\s*([^{]*)\{\s*discard\s*;\s*(?:return\s*;)?\s*\}$/.exec(L[j].s);
    if (!m) continue;
    if (k >= 0) return null;
    k = from = j;
    cond = m[1].trim();
    const v = /^\(?\s*(!?)\s*(\w+)\s*\)?$/.exec(cond);
    const d = v && j > 0 && new RegExp(`^let\\s+${v[2]}\\s*(?::\\s*bool\\s*)?=\\s*([^;]+);$`).exec(L[j - 1].s);
    if (d) {
      cond = d[1].trim();
      neg = !!v[1];
      from = j - 1;
      if (count(B.body, new RegExp(`\\b${v[2]}\\b`, 'g')) !== 2) return null;
    }
  }
  if (k < 0) return null;
  const at = L.findIndex((s) => /^let\s+A\s*=\s*mr_attr\[\s*va\s*\]\s*;$/.test(s.s));
  const xi = L.findIndex((s) => /^var\s+x\s*:\s*MkExtra\s*;$/.test(s.s));
  if (at < 0 || xi < at || from < xi) return null;
  const mid = B.body.slice(L[at].b, L[from].a);
  if (/\breturn\b|\bdiscard\b/.test(mid)) return null;
  //
  if (
    /(?<![.\w])x\s*=[^=]|(?:^|[(,=])\s*&\s*x\b|(?<![.\w])(?:let|var)\s+(?:A|x|mr_tab|mr_cfg)\b/.test(
      B.body.slice(L[xi].b, L[from].a),
    )
  )
    return null;
  if (/(?<![.\w])(?:let|var)\s+A\b/.test(mid)) return null;
  //
  const need = new Set();
  const fields = (e, v, depth) => {
    if (depth > 3) return false;
    let rest = e;
    for (const m of e.matchAll(/(?<![.\w])(\w+)\s*\(\s*(\w+)\s*\)/g)) {
      if (m[2] !== v) continue;
      const f = fnAt(c, m[1]);
      if (!f || f.body.length > 400 || f.ret !== 'bool') return false;
      const p = /^\s*(\w+)\s*:\s*MkExtra\s*,?\s*$/.exec(f.params);
      if (!p || !/^\s*return\s[^;{}]*;\s*$/.test(f.body)) return false;
      if (!fields(f.body.replace(/^\s*return\s/, ''), p[1], depth + 1)) return false;
      rest = rest.replace(m[0], 'true');
    }
    rest = rest.replace(new RegExp(`(?<![.\\w])${v}\\s*\\.\\s*(\\w+)`, 'g'), (_, f) => {
      need.add(f);
      return '0u';
    });
    return ids(rest).every(
      (t) => BUILTIN.has(t.n) || (depth > 0 && !t.call && new RegExp(`\\bconst\\s+${t.n}\\b`).test(c)),
    );
  };
  if (!fields(cond, 'x', 0) || !need.size) return null;
  //
  if (/(?<![.\w])x\b(?!\s*\.)/.test(B.body.slice(L[xi].b, L[from].a))) return null;
  //
  const defs = new Map();
  for (let j = at + 1; j < from; j++) {
    if (!L[j].top) continue;
    const m = /^let\s+(\w+)\s*(:\s*[\w<>]+\s*)?=\s*([^;]+);$/.exec(L[j].s);
    if (m) defs.set(m[1], { e: m[3].trim(), ty: m[2] || '' });
  }
  const pre = [],
    done = new Set();
  const trace = (e, depth = 0) => {
    if (depth > 6) return null;
    for (const t of ids(e)) {
      if (BUILTIN.has(t.n) || (!t.call && TABLE.has(t.n))) continue;
      if (t.call) return null;
      if (t.n === 'A') {
        if (/(?<![.\w])A\b(?!\s*\.\s*part\b)/.test(e)) return null;
        continue;
      }
      const d = defs.get(t.n);
      if (!d) return null;
      if (count(mid, new RegExp(`\\b(?:let|var)\\s+${t.n}\\b`, 'g')) !== 1) return null;
      if (!done.has(t.n)) {
        if (trace(d.e, depth + 1) === null) return null;
        done.add(t.n);
        pre.push(`let ${t.n}${d.ty} = ${d.e};`);
      }
    }
    return e;
  };
  const after = B.body.slice(L[xi].b, L[from].a),
    set = [];
  for (const f of need) {
    const W = new RegExp(
      `(?<![.\\w])x\\s*\\.\\s*${f}\\b(?:\\s*\\.\\s*\\w+|\\s*\\[[^\\]]*\\])*\\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\\+\\+|--)`,
      'g',
    );
    if (count(after, W) !== 1) return null;
    const re = new RegExp(`^x\\s*\\.\\s*${f}\\s*=\\s*([^;]+);$`);
    const s = L.slice(xi + 1, from).find((q) => q.top && re.test(q.s));
    if (!s) return null;
    const e = trace(re.exec(s.s)[1].trim());
    if (e === null) return null;
    set.push(`x.${f} = ${e};`);
  }
  const test = ` { var x: MkExtra; ${pre.join(' ')} ${set.join(' ')} let lkm_half = ${cond}; if (${neg ? '!' : ''}lkm_half) { discard; return; } }`;
  const o = B.o + 1;
  return src.slice(0, o + L[at].b) + test + src.slice(o + L[at].b, o + L[from].a) + src.slice(o + L[k].b);
}

/*                                                                        */
export function lazyLookup(src) {
  const c = blank(src),
    CALL = /lodc_load\(\s*t\s*,\s*A\.pad\s*,\s*i0\.w\s*\)\s*;/g;
  const calls = [...c.matchAll(CALL)];
  if (calls.length !== 1 || count(c, /\blodc_load\b/g) !== 2) return null;
  const F = fnAt(c, 'lodc_load'),
    B = fnAt(c, 'fpx_body');
  if (!F || !B || F.ret) return null;
  const call = calls[0];
  if (call.index < B.o || call.index > B.e) return null;
  if (!/^t\s*:\s*u32\s*,\s*\w+\s*:\s*u32\s*,\s*\w+\s*:\s*u32$/.test(F.params.trim())) return null;
  //
  const L = statements(B.body);
  if (!L || !L.some((s) => s.top && s.a + B.o + 1 === call.index)) return null;
  //
  const priv = [...c.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((m) => m[1]);
  const used = new Set(ids(F.body).map((t) => t.n)),
    G = priv.filter((n) => used.has(n));
  if (!G.length || ids(F.body).some((t) => t.call && !BUILTIN.has(t.n))) return null;
  if (/\b(?:mr_vis)\b/.test(F.body)) return null;
  //
  const re = new RegExp(`(?<![.\\w])(?:${G.join('|')})\\b`, 'g'),
    readers = new Map();
  for (const m of c.matchAll(re)) {
    if (m.index > F.o && m.index < F.e) continue;
    if (/var\s*<\s*private\s*>\s*$/.test(c.slice(Math.max(0, m.index - 30), m.index))) continue;
    const h = c.lastIndexOf('fn ', m.index),
      n = /^fn\s+(\w+)/.exec(c.slice(h, h + 80));
    if (!n) return null;
    const R = readers.get(n[1]) || fnAt(c, n[1]);
    if (!R || m.index < R.o || m.index > R.e || R.params.trim() || !R.ret || R.body.length > 200) return null;
    if (new RegExp(`(?<![.\\w])(?:${G.join('|')})\\b[\\w.\\s]*=(?!=)`).test(R.body)) return null;
    readers.set(n[1], R);
  }
  if (!readers.size) return null;
  //
  const head = B.body.slice(0, call.index - B.o - 1);
  //
  const seen = new Set(),
    todo = ids(head)
      .filter((t) => t.call)
      .map((t) => t.n);
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || BUILTIN.has(n)) continue;
    seen.add(n);
    if (readers.has(n) || seen.size > 40) return null;
    const f = fnAt(c, n);
    if (f) for (const t of ids(f.body)) if (t.call) todo.push(t.n);
  }
  const E = [[call.index, call.index + call[0].length, 'lkm_t = t; lkm_p = A.pad; lkm_f = i0.w; lkm_go = true;']];
  for (const R of readers.values()) E.push([R.o + 1, R.o + 1, ' lkm_load();']);
  E.sort((a, b) => a[0] - b[0]);
  let out = '',
    at = 0;
  for (const [a, b, s] of E) {
    out += src.slice(at, a) + s;
    at = b;
  }
  return (
    out +
    src.slice(at) +
    '\nvar<private> lkm_t: u32; var<private> lkm_p: u32; var<private> lkm_f: u32; var<private> lkm_go: bool;\nfn lkm_load() { if (lkm_go) { lkm_go = false; lodc_load(lkm_t, lkm_p, lkm_f); } }\n'
  );
}

/*                                 */
export function rewrite(src) {
  if (typeof src !== 'string' || src.includes(MARK) || !src.includes('fn fpx_body(')) return null;
  let code = src;
  const did = [];
  const e = earlyTest(code);
  if (e) {
    code = e;
    did.push('early test');
  }
  const l = lazyLookup(code);
  if (l) {
    code = l;
    did.push('lazy lookup');
  }
  return did.length ? { code, did } : null;
}

//
function install() {
  const D = globalThis.GPUDevice?.prototype,
    P = globalThis.GPURenderPassEncoder?.prototype;
  if (!D || !P || globalThis[KEY]) return;
  const S = (globalThis.__lockMat = {
    active: false,
    on: true,
    built: 0,
    failed: 0,
    skipped: 0,
    rewrites: [],
    ms: 0,
    why: 'no resolve built yet',
  });
  globalThis[KEY] = S;
  const make = D.createShaderModule,
    later = D.createRenderPipelineAsync,
    held = new WeakMap();
  let base = {};
  import('./config.js').then(
    (m) => {
      base = m.CONFIG?.perfConfig || {};
    },
    () => {},
  );
  const mode = () => {
    const G = globalThis.__cfg || {},
      pc = { ...base, ...(G.config?.perfConfig || {}), ...(G.perfConfig || {}) },
      v = pc.lockMat;
    return v === false || v === 'off' || (v === undefined && pc.lean === false) ? false : (v ?? true);
  };
  if (mode() === false) S.why = 'switched off';
  //
  let twin = null;
  const live = () => {
    if (twin) return;
    twin = new WeakMap();
    const set = P.setPipeline;
    P.setPipeline = function (q) {
      return set.call(this, S.on ? q : twin.get(q) || q);
    };
  };
  if (mode() === 'test') live();
  //
  D.createShaderModule = function (d) {
    const c = d && d.code;
    if (
      typeof c !== 'string' ||
      c.length <= 2000 ||
      d.compilationHints ||
      !c.includes('fn fpx_body(') ||
      !c.includes('mr_tab[') ||
      c.includes(MARK)
    )
      return make.call(this, d);
    //
    if (
      globalThis[Symbol.for('skin.split')] &&
      c.includes('fn skn_eval(') &&
      !c.includes('discard') &&
      /\bfn\s+sk_dense_/.test(c) &&
      globalThis.__cfg?.skin?.split !== false
    )
      return make.call(this, d);
    if (mode() === false) {
      S.why = 'switched off';
      return make.call(this, d);
    }
    const t = performance.now();
    let r = null;
    try {
      r = rewrite(c);
    } catch (e) {
      console.warn('lockMat: ' + e.message);
    }
    S.ms += Math.round(performance.now() - t);
    if (!r) {
      S.skipped++;
      if (!S.active) S.why = 'nothing to rewrite';
      return make.call(this, d);
    }
    this.pushErrorScope('validation');
    let m;
    try {
      m = make.call(this, { ...d, code: r.code });
    } finally {
      this.popErrorScope().catch(() => {});
    }
    held.set(m, { code: c, label: d.label || '', did: r.did });
    return m;
  };
  D.createRenderPipelineAsync = function (d) {
    const mod = d?.fragment?.module,
      h = mod && held.get(mod);
    if (!h) return later.call(this, d);
    held.delete(mod);
    const dev = this,
      code = h.code;
    h.code = null;
    const orig = () => {
      const module = make.call(dev, { code, label: h.label });
      return later.call(dev, {
        ...d,
        vertex: d.vertex?.module === mod ? { ...d.vertex, module } : d.vertex,
        fragment: { ...d.fragment, module },
      });
    };
    if (!d.layout || d.layout === 'auto') {
      S.skipped++;
      if (!S.active) S.why = 'unfamiliar pipeline';
      return orig();
    }
    let job;
    try {
      job = later.call(dev, d);
    } catch (e) {
      job = Promise.reject(e);
    }
    const old = mode() === 'test' && twin ? orig() : null;
    old?.catch(() => {});
    return job.then(
      async (p) => {
        if (old) twin.set(p, await old);
        S.built++;
        S.active = true;
        S.why = '';
        for (const w of h.did) if (!S.rewrites.includes(w)) S.rewrites.push(w);
        return p;
      },
      (e) => {
        S.failed++;
        S.why = 'rewrite failed: ' + String(e?.message || e).slice(0, 200);
        console.warn('lockMat: ' + S.why);
        return old || orig();
      },
    );
  };
}
try {
  install();
} catch (e) {
  console.warn('lockMat off: ' + e);
}
