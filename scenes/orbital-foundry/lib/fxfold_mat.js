import { memo as __memo } from './memo.js';

const strip = (c) => c.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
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
const ids = (s) => new Set(s.match(/(?<![.\w])[A-Za-z_]\w*/g) || []);
function functions(c) {
  const F = new Map();
  for (const m of c.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    const p = m.index + m[0].length - 1,
      q = close(c, p, '(', ')');
    if (q < 0) continue;
    const o = c.indexOf('{', q),
      e = close(c, o);
    if (o < 0 || e < 0) continue;
    F.set(m[1], {
      params: c
        .slice(p + 1, q - 1)
        .split(',')
        .map((s) => s.split(':').map((t) => t.trim()))
        .filter((a) => a[0]),
      ret: c.slice(q, o).replace(/->|\s/g, ''),
      body: c.slice(o + 1, e - 1),
    });
  }
  return F;
}

function reach(F, name, seen = new Set(), out = new Set()) {
  if (seen.has(name) || !F.has(name)) return out;
  seen.add(name);
  for (const n of ids(F.get(name).body)) {
    out.add(n);
    if (F.has(n)) reach(F, n, seen, out);
  }
  return out;
}
/*                                                        */
export function skipBase(src) {
  return __memo('skip', [src], () => skipBase0(src));
}
function skipBase0(src) {
  const re =
    /(let\s+o\s*=\s*sf_base\(\s*i\s*,\s*V\s*,\s*x\s*\)\s*;)(\s*(?:if\s*([^{};]*?)\s*\{\s*return\s+o\s*;\s*\}\s*)?)return\s+sf_finish\(\s*o\s*,\s*i\s*,\s*V\s*,\s*x\s*\)\s*;/g;
  const all = [...src.matchAll(re)];
  if (all.length !== 1) return null;
  const m = all[0],
    c = strip(src),
    F = functions(c);
  const gate = (m[3] || '').trim();
  if (gate && !/^(\(?\s*(true|false)\s*\)?|\(?\s*ofm_special\(\s*x\s*\)\s*\)?)$/.test(gate)) return null;
  if (/true/.test(gate)) return null;
  const priv = [...c.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((x) => x[1]);
  const fromBase = reach(F, 'sf_base'),
    shared = priv.filter((n) => fromBase.has(n));
  if (shared.length) {
    const roots = [...c.matchAll(/@(?:fragment|compute|vertex)\b[^{;]*?\bfn\s+(\w+)/g)].map((x) => x[1]);
    const outer = new Set(),
      seen = new Set(['sf_base', 'sf_finish']);
    if (roots.length) for (const n of roots) reach(F, n, seen, outer);
    else {
      const inner = new Set();
      reach(F, 'sf_base', inner);
      reach(F, 'sf_finish', inner);
      for (const [n, f] of F) if (!inner.has(n)) for (const v of ids(f.body)) outer.add(v);
    }
    if (shared.some((v) => outer.has(v))) return null;
  }
  const pre = [];
  const rename = (s, map) => s.replace(/(?<![.\w])[A-Za-z_]\w*/g, (n) => map[n] ?? n);
  const isChain = (f) => f && f.ret === 'MkOut' && f.params.map((p) => p[1]).join() === 'MkOut,MkIn,vec3f,MkExtra';
  let name = 'sf_finish',
    depth = 0;
  walk: while (name && depth++ < 16) {
    const f = F.get(name);
    if (!isChain(f)) break;
    const [o, i, V, x] = f.params.map((p) => p[0]),
      map = { [o]: 'o', [i]: 'i', [V]: 'V', [x]: 'x' };
    let b = f.body.trim();
    for (;;) {
      b = b.trimStart();
      const t = /^if\s*/.exec(b);
      if (t) {
        const open = b.indexOf('{');
        if (open < 0) break walk;
        const end = close(b, open);
        if (end < 0) break walk;
        const cond = b.slice(t[0].length, open).trim(),
          then = b.slice(open + 1, end - 1).trim();
        if (/^\s*else\b/.test(b.slice(end))) break walk;
        const r = /^return\s+([^;{}]+);$/.exec(then);
        if (!r || ids(cond).has(o) || ids(r[1]).has(o)) break walk;
        if (!/^\w+\s*\([^;]*\)$/.test(r[1].trim()) || !F.has(/^\w+/.exec(r[1].trim())[0])) break walk;
        const used = new Set();
        for (const n of ids(cond + ' ' + r[1])) {
          used.add(n);
          reach(F, n, new Set(), used);
        }
        if (shared.some((n) => used.has(n))) break walk;
        if (priv.length) {
          const seen = new Set();
          for (const n of ids(cond)) {
            seen.add(n);
            reach(F, n, new Set(), seen);
          }
          if (priv.some((n) => seen.has(n))) break walk;
        }
        pre.push(`if (${rename(cond, map)}) { return ${rename(r[1].trim(), map)}; }`);
        b = b.slice(end);
        continue;
      }
      const nx = /^return\s+(\w+)\s*\(\s*(\w+)\s*,\s*(\w+)\s*,\s*(\w+)\s*,\s*(\w+)\s*\)\s*;\s*$/.exec(b);
      if (nx && nx.slice(2).join() === [o, i, V, x].join()) {
        name = nx[1];
        continue walk;
      }
      break walk;
    }
  }
  if (!pre.length) return null;
  const body = pre.join('\n  ');
  const lead = /ofm_special/.test(gate) ? `if (!ofm_special(x)) {\n  ${body}\n  }\n  ` : body + '\n  ';
  return { code: src.slice(0, m.index) + lead + src.slice(m.index), moved: pre.length };
}
export function skipBaseIn(src, config) {
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  if (pc.skipBase === false || pc.lean === false) return src;
  try {
    const r = skipBase(src);
    if (r) {
      globalThis.__skipBase = r.moved;
      return r.code;
    }
  } catch (e) {
    console.warn('skip base: ' + e.message);
  }
  return src;
}
