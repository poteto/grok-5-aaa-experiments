export const MERGE = { on: true, least: 1500, done: [], failed: 0 };
function close(s, i, a = '{', b = '}') {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === a) d++;
    else if (c === b && !--d) return i;
  }
  return -1;
}
const blank = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DECL = /(?:^|[;{}])\s*(?:const\s+|highp\s+|mediump\s+)?([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*(?=[=;,\[])/g;
function functions(s) {
  const out = [],
    re = /(?:^|\n)[ \t]*(?:highp\s+)?([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*\{/g;
  let m;
  while ((m = re.exec(s))) {
    if (/^(return|else|struct)$/.test(m[1])) continue;
    const a = m.index + m[0].length - 1,
      b = close(s, a);
    if (b < 0) break;
    out.push({ type: m[1], name: m[2], a, b });
    re.lastIndex = b;
  }
  return out;
}
function stmtEnd(s, i) {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '{') d++;
    else if (c === ')' || c === '}') {
      if (--d < 0) return -1;
      if (c === '}' && d === 0) return i;
    } else if (c === ';' && d === 0) return i;
  }
  return -1;
}
function mergeIn(src, s, fn, big, id) {
  const body = s.slice(fn.a + 1, fn.b);
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i++;
    if (i >= body.length || body[i] === '#') return null;
    const m = /^if\s*\(/.exec(body.slice(i, i + 8));
    if (m) {
      const c0 = i + m[0].length - 1,
        c1 = close(body, c0, '(', ')');
      if (c1 < 0) return null;
      const e = /^\s*(\{)?\s*return\s+([A-Za-z_]\w*)\s*\(([^;{}]*)\)\s*;\s*(\})?/.exec(body.slice(c1 + 1));
      if (e && !!e[1] === !!e[4] && big.has(e[2])) {
        const call = `${e[2]}(${e[3]})`,
          from = c1 + 1 + e[0].length;
        if (/^\s*else\b/.test(body.slice(from, from + 20))) return null;
        const re = new RegExp(
          `(?<![.\\w])${esc(call).replace(/\s+/g, '').replace(/,/g, '\\s*,\\s*').replace('\\(', '\\s*\\(\\s*').replace(/\\\)$/, '\\s*\\)')}`,
          'g',
        );
        re.lastIndex = from;
        const hit = re.exec(body);
        if (!hit) return null;
        let j = from,
          k = -1;
        for (;;) {
          while (j < body.length && /\s/.test(body[j])) j++;
          if (body[j] === '#') return null;
          k = stmtEnd(body, j);
          if (k < 0) return null;
          if (hit.index <= k) break;
          j = k + 1;
        }
        const pre = body.slice(from, j),
          st = body.slice(j, k + 1),
          rest = body.slice(k + 1);
        if (/\b(return|discard|break|continue)\b|#/.test(pre) || /^\s*else\b/.test(st)) return null;
        for (const d of pre.matchAll(DECL))
          if (!/^(return|else)$/.test(d[1]) && new RegExp(`(?<![.\\w])${d[2]}\\b`).test(st + rest)) return null;
        const lead = st.slice(0, hit.index - j).trim();
        if (!/^(?:return|(?:(?:const\s+)?\w+\s+)?\w+(?:\.\w+)?\s*=)\s*(?:[A-Za-z_]\w*\s*\(\s*)*$/.test(lead))
          return null;
        const len = hit[0].length,
          tail = st.slice(hit.index - j + len);
        if (/[A-Za-z_]\w*\s*\(/.test(tail.replace(/\b(vec[234]|float|max|min|mix|clamp|saturate)\s*\(/g, '(')))
          return null;
        const o = fn.a + 1,
          T = big.get(e[2]),
          cond = src.slice(o + c0 + 1, o + c1);
        const text =
          `bool vfe${id} = bool(${cond}); if (!vfe${id}) {${src.slice(o + from, o + j)}} ${T} vfv${id} = ${call}; if (vfe${id}) return vfv${id}; ` +
          src.slice(o + j, o + hit.index) +
          `vfv${id}` +
          src.slice(o + hit.index + len, o + k + 1);
        MERGE.done.push(fn.name + '>' + e[2]);
        return src.slice(0, o + i) + text + src.slice(o + k + 1);
      }
    }
    const k = stmtEnd(body, i);
    if (k < 0) return null;
    i = k + 1;
    const el = /^\s*else\b/.exec(body.slice(i, i + 12));
    if (el) i += el[0].length;
  }
  return null;
}
export function mergeCalls(src) {
  if (!MERGE.on || !src || !/\breturn\s+\w+\s*\(/.test(src)) return src;
  try {
    for (let n = 0; n < 4; n++) {
      const s = blank(src),
        F = functions(s),
        big = new Map(),
        seen = new Map();
      for (const f of F) seen.set(f.name, (seen.get(f.name) || 0) + 1);
      for (const f of F)
        if (f.b - f.a >= MERGE.least && seen.get(f.name) === 1 && f.type !== 'void') big.set(f.name, f.type);
      if (!big.size) return src;
      let out = null;
      for (const f of F) {
        const body = s.slice(f.a, f.b);
        if (![...big.keys()].some((g) => body.indexOf(g + '(') !== body.lastIndexOf(g + '('))) continue;
        if ((out = mergeIn(src, s, f, big, n))) break;
      }
      if (!out) return src;
      src = out;
    }
  } catch (e) {}
  return src;
}
