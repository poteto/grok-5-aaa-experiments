export const blank = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
export function close(s, o, a = '{', b = '}') {
  let i = o + 1,
    d = 1;
  const A = a.charCodeAt(0),
    B = b.charCodeAt(0);
  while (d && i < s.length) {
    const c = s.charCodeAt(i++);
    if (c === A) d++;
    else if (c === B) d--;
  }
  return d ? -1 : i;
}
export function fns(S) {
  const F = new Map(),
    re = /\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(S))) {
    const pe = close(S, re.lastIndex - 1, '(', ')');
    if (pe < 0) break;
    const o = S.indexOf('{', pe);
    if (o < 0) break;
    const e = close(S, o);
    if (e < 0) break;
    const pre = S.slice(Math.max(0, m.index - 120), m.index),
      st = /@(vertex|fragment|compute)\b[^;{}]*$/.exec(pre);
    const r = /->\s*([^{]+?)\s*$/.exec(S.slice(pe, o));
    F.set(m[1], {
      n: m[1],
      a: st ? m.index - pre.length + st.index : m.index,
      at: m.index,
      o,
      e,
      args: S.slice(re.lastIndex, pe - 1),
      ret: r ? r[1] : null,
      stage: st?.[1],
      body: S.slice(o + 1, e - 1),
    });
    re.lastIndex = e;
  }
  return F;
}
export function reach(F, roots) {
  const seen = new Set(),
    todo = [...roots];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !F.has(n)) continue;
    seen.add(n);
    for (const [id] of F.get(n).body.matchAll(/(?<![.\w])[A-Za-z_]\w*(?=\s*\()/g))
      if (F.has(id) && !seen.has(id)) todo.push(id);
  }
  return seen;
}

export function prune(S, roots) {
  const F = fns(S),
    keep = reach(F, roots);
  let o = '',
    p = 0;
  for (const f of F.values())
    if (!keep.has(f.n)) {
      o += S.slice(p, f.a);
      p = f.e;
    }
  return (o + S.slice(p)).replace(/\n\s*\n+/g, '\n');
}

export function blocks(s, test) {
  const out = [],
    re = /\bif\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    const i = close(s, re.lastIndex - 1, '(', ')');
    if (i < 0) break;
    const cond = s.slice(re.lastIndex, i - 1).trim();
    if (!test(cond)) continue;
    const o = s.indexOf('{', i);
    if (o < 0 || s.slice(i, o).trim()) continue;
    const e = close(s, o);
    if (e < 0) continue;
    if (/^\s*else\b/.test(s.slice(e, e + 200)) || /\belse\s*$/.test(s.slice(Math.max(0, m.index - 200), m.index)))
      continue;
    out.push([m.index, e, cond, o]);
    re.lastIndex = e;
  }
  return out;
}
export const cut = (s, B, f = () => '') => {
  let o = '',
    p = 0;
  for (const b of B) {
    o += s.slice(p, b[0]) + f(b);
    p = b[1];
  }
  return o + s.slice(p);
};

export const flat = (s) => s.replace(/\s+/g, '');

export function like(t, flags = '') {
  const T = t.match(/\w+(?:\.\d+)?|\.\d+|[^\s\w]/g) || [];
  let o = '';
  T.forEach((x, i) => {
    if (i) o += /\w$/.test(T[i - 1]) && /^\w/.test(x) ? '\\s+' : '\\s*';
    o += x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  if (/^\w/.test(T[0] || '')) o = '(?<![.\\w])' + o;
  if (/\w$/.test(T[T.length - 1] || '')) o += '(?![\\w])';
  return new RegExp(o, flags);
}

export function split(s, sep = ',') {
  const out = [];
  let d = 0,
    p = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '{') d++;
    else if (c === ')' || c === ']' || c === '}') d--;
    else if (!d && s.startsWith(sep, i)) {
      out.push(s.slice(p, i).trim());
      p = i + sep.length;
      i = p - 1;
    }
  }
  out.push(s.slice(p).trim());
  return out;
}

export const bare = (s) => {
  s = s.trim();
  while (s[0] === '(' && close(s, 0, '(', ')') === s.length) s = s.slice(1, -1).trim();
  return s;
};

export const terms = (c) => {
  c = bare(c);
  return split(c, '||').length > 1 ? null : split(c, '&&').map(bare);
};

export const params = (f) =>
  split(f.args)
    .filter(Boolean)
    .map((a) => {
      const [n, t] = a
        .replace(/@\w+(\([^)]*\))?/g, '')
        .split(':')
        .map((x) => x.trim());
      return { n, t: (t || '').replace(/\s/g, '') };
    });

export function calls(s, n) {
  const out = [],
    re = new RegExp(`(?<![.\\w])${n}\\s*\\(`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const o = re.lastIndex - 1,
      e = close(s, o, '(', ')');
    if (e < 0) return null;
    const a = s.slice(o + 1, e - 1);
    out.push({ at: m.index, args: a.trim() ? split(a) : [] });
  }
  return out;
}

export function once(s, n) {
  const D = [...s.matchAll(new RegExp(`\\b(let|var|const)\\s+${n}\\b\\s*(?::\\s*\\w+\\s*)?=\\s*([^;]*);`, 'g'))];
  if (
    D.length !== 1 ||
    D[0][1] !== 'let' ||
    (s.match(new RegExp(`\\b(?:let|var|const)\\s+${n}\\b`, 'g')) || []).length !== 1
  )
    return null;
  return D[0][2].trim();
}
export const assigned = (s, n) =>
  new RegExp(
    `(?<![.\\w])${n}\\s*(?:\\.\\w+|\\[[^\\]]*\\])*\\s*(?:[-+*/%&|^]?=(?!=)|\\+\\+|--)|(^|[^&])&\\s*${n}\\b`,
  ).test(s);

export function layout(S, name, depth = 0) {
  const m = new RegExp(`\\bstruct\\s+${name}\\s*\\{([^}]*)\\}`).exec(S);
  if (!m || depth > 4 || /@/.test(m[1])) return null;
  const up = (v, a) => Math.ceil(v / a) * a;
  const type = (t) => {
    t = t.replace(/\s/g, '');
    let q;
    if (/^[fiu]32$/.test(t)) return [1, 1];
    if ((q = /^vec([234])(?:[fiu]|<[fiu]32>)$/.exec(t))) return [q[1] === '2' ? 2 : 4, +q[1]];
    if ((q = /^mat([234])x([234])(?:f|<f32>)$/.exec(t))) {
      const a = q[2] === '2' ? 2 : 4;
      return [a, a * +q[1]];
    }
    if ((q = /^array<(.+),(\w+)>$/.exec(t))) {
      const e = type(q[1]);
      let n = /^\d+[iu]?$/.test(q[2]) ? parseInt(q[2]) : NaN;
      if (!(n > 0)) {
        const c = new RegExp(`\\bconst\\s+${q[2]}\\s*(?::\\s*\\w+\\s*)?=\\s*(\\d+)[iu]?\\s*;`).exec(S);
        n = c ? +c[1] : NaN;
      }
      return e && n > 0 ? [e[0], up(e[1], e[0]) * n] : null;
    }
    if (/^\w+$/.test(t)) {
      const L = layout(S, t, depth + 1);
      return L && [L.align, L.size];
    }
    return null;
  };
  const at = {};
  let o = 0,
    align = 1;
  for (const f of m[1].split(/,(?![^<]*>)/)) {
    if (!f.trim()) continue;
    const i = f.indexOf(':'),
      n = f.slice(0, i).trim(),
      ty = f.slice(i + 1).replace(/\s/g, ''),
      T = i < 0 ? null : type(ty);
    if (!T) return { at, size: -1, align, open: true };
    o = up(o, T[0]);
    at[n] = { o, n: T[1], ty };
    o += T[1];
    align = Math.max(align, T[0]);
  }
  return { at, size: up(o, align), align };
}

export function binding(S, name) {
  const m = new RegExp(`((?:@\\w+\\s*\\([^)]*\\)\\s*)+)var\\s*(?:<([^>]*)>)?\\s*${name}\\s*:\\s*([^;]+);`).exec(S);
  if (!m) return null;
  const g = /@group\s*\(\s*(\d+)/.exec(m[1]),
    b = /@binding\s*\(\s*(\d+)/.exec(m[1]);
  return g && b ? { g: +g[1], b: +b[1], space: (m[2] || '').replace(/\s/g, ''), ty: m[3].replace(/\s/g, '') } : null;
}
