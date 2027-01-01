export const stripComments = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');

export function matchClose(src, open) {
  const a = src[open],
    b = a === '(' ? ')' : a === '[' ? ']' : '}';
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === a) depth++;
    else if (c === b && --depth === 0) return i;
  }
  return -1;
}
const FIELDS = [
  'albedo',
  'roughness',
  'metalness',
  'specular',
  'n',
  'ao',
  'transmission',
  'emissive',
  'alpha',
  'clearcoat',
  'clearcoatRough',
  'sheen',
  'transFwd',
  'aoBack',
];

export function dropDeadStores(src, keep) {
  src = stripComments(src);
  const fns = [];
  for (const h of src.matchAll(/\bfn\s+(\w+)\s*\([^)]*\)\s*->\s*Surface\s*\{/g)) {
    const o = h.index + h[0].length - 1,
      c = matchClose(src, o);
    fns.push({ name: h[1], o, c, body: src.slice(o, c + 1) });
  }
  if (!fns.length) return src;
  const makers = ['defaultSurface', ...fns.map((f) => f.name)].join('|');
  const reads = new Set();
  let outside = src;
  for (const f of fns) {
    outside = outside.replace(f.body, '');
    const vars = [
      ...f.body.matchAll(new RegExp(`\\bvar\\s+(\\w+)\\s*(?::\\s*Surface\\s*(?=[;=])|=\\s*(?:${makers})\\s*\\()`, 'g')),
    ].map((m) => m[1]);
    if (!vars.length) {
      if (/\bSurface\b/.test(f.body) || new RegExp(`\\b(?:let|var)\\s+\\w+\\s*=\\s*(?:${makers})`).test(f.body))
        return src;
      continue;
    }
    if (vars.length > 1) return src;
    const V = (f.V = vars[0]);
    const rest = f.body
      .replace(new RegExp(`\\bvar\\s+${V}\\b`), '')
      .replace(new RegExp(`\\breturn\\s+${V}\\s*;`, 'g'), '')
      .replace(new RegExp(`(?<![\\w.])${V}\\s*=\\s*(?=(?:${makers})\\s*\\()`, 'g'), '');
    if (new RegExp(`(?<![\\w.])${V}\\b(?!\\s*\\.)`).test(rest)) return src;
    f.store = new RegExp(`(?<![\\w.])${V}\\.(\\w+)((?:\\.\\w+)?)\\s*([-+*/]?)=(?!=)([^;{}]*);`, 'g');
    for (const m of rest.replace(f.store, '$4;').matchAll(new RegExp(`(?<![\\w.])${V}\\s*\\.\\s*(\\w+)`, 'g')))
      reads.add(m[1]);
  }
  if (new RegExp(`\\bSurface\\b|\\b(?:${makers})\\s*\\(`).test(outside.replace(/->\s*Surface|\bfn\s+\w+/g, '')))
    return src;
  if (fns.some((f) => new RegExp(`(?:=\\s*|return\\s+)(?:${makers})\\s*\\([^;]*\\)\\s*\\.`).test(f.body))) return src;
  const dead = new Set(FIELDS.filter((f) => !keep.includes(f) && !reads.has(f)));
  const writers = sideEffectFns(src);
  let out = '',
    last = 0;
  for (const f of fns) {
    if (!f.V) continue;
    out +=
      src.slice(last, f.o) +
      f.body.replace(f.store, (all, fld, sw, op, rhs) => {
        if (!dead.has(fld)) return all;
        if (writers.size && (rhs.match(/[A-Za-z_]\w*/g) || []).some((w) => writers.has(w))) return all;
        return ';';
      });
    last = f.c + 1;
  }
  return out + src.slice(last);
}
function sideEffectFns(src) {
  const priv = [...src.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((m) => m[1]);
  const out = new Set();
  if (!priv.length && !/ptr\s*</.test(src)) return out;
  const fns = [];
  const re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const o = src.indexOf('{', m.index),
      c = matchClose(src, o);
    fns.push([m[1], src.slice(m.index, c + 1)]);
  }
  const w = priv.length
    ? new RegExp(
        `(?<![\\w.])(${priv.join('|')})(\\s*\\.\\w+|\\[[^\\]]*\\])*\\s*([-+*/%&|^]|<<|>>)?=(?!=)|&\\s*(${priv.join('|')})\\b|(${priv.join('|')})\\s*(\\+\\+|--)`,
      )
    : null;
  for (const [n, b] of fns) if ((w && w.test(b)) || /ptr\s*</.test(b)) out.add(n);
  for (let ch = true; ch;) {
    ch = false;
    for (const [n, b] of fns)
      if (!out.has(n) && (b.match(/[A-Za-z_]\w*/g) || []).some((x) => out.has(x))) {
        out.add(n);
        ch = true;
      }
  }
  return out;
}
