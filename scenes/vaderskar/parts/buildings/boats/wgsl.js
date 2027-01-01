export function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
}

export function declarations(src) {
  const s = stripComments(src),
    out = [];
  let i = 0;
  const n = s.length;
  while (i < n) {
    while (i < n && /[\s;]/.test(s[i])) i++;
    if (i >= n) break;
    const start = i;
    let j = i;
    for (;;) {
      while (j < n && /\s/.test(s[j])) j++;
      if (s[j] !== '@') break;
      j++;
      while (j < n && /\w/.test(s[j])) j++;
      let k = j;
      while (k < n && /\s/.test(s[k])) k++;
      if (s[k] === '(') {
        let d = 0;
        do {
          if (s[k] === '(') d++;
          else if (s[k] === ')') d--;
          k++;
        } while (d && k < n);
        j = k;
      }
    }
    const head = /^(fn|struct|const|var|alias|override|const_assert|enable|requires|diagnostic)\b/.exec(
      s.slice(j, j + 16),
    );
    if (!head) throw new Error('unreadable WGSL near: ' + s.slice(i, i + 60));
    const kind = head[1];
    let end;
    if (kind === 'fn' || kind === 'struct') {
      let k = s.indexOf('{', j),
        d = 0;
      if (k < 0) throw new Error('unclosed WGSL block');
      do {
        if (s[k] === '{') d++;
        else if (s[k] === '}') d--;
        k++;
      } while (d && k < n);
      end = k;
    } else {
      end = s.indexOf(';', j);
      if (end < 0) throw new Error('unclosed WGSL statement');
      end++;
    }
    const text = s.slice(start, end);
    const m = /^(?:fn|struct|const|var|alias|override)\s*(?:<[^>]*>)?\s*(\w+)/.exec(s.slice(j, end));
    if (m)
      out.push({
        name: m[1],
        kind: kind === 'var' && /@group/.test(text) ? 'bind' : kind,
        text,
        entry: /@(vertex|fragment|compute)/.test(s.slice(start, j)),
      });
    i = end;
  }
  return out;
}

const ids = (text) => new Set(text.match(/(?<![\w.])[A-Za-z_]\w*/g) || []);

export function gather(root, libs, override = {}) {
  const table = new Map();
  for (const lib of libs) for (const d of lib) if (!d.entry && !table.has(d.name)) table.set(d.name, d);
  for (const [k, text] of Object.entries(override)) table.set(k, { name: k, kind: 'fn', text });
  const seen = new Set(),
    order = [],
    binds = [];
  const visit = (name) => {
    if (seen.has(name)) return;
    const d = table.get(name);
    if (!d) return;
    seen.add(name);
    if (d.kind === 'bind') {
      binds.push(d);
      for (const q of ids(d.text)) visit(q);
      return;
    }
    for (const q of ids(d.text)) visit(q);
    order.push(d.text);
  };
  for (const q of ids(stripComments(root))) visit(q);
  return { code: order.join('\n'), binds, names: seen, has: (k) => table.has(k) };
}

export function fnText(src, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(src);
  if (!m) return null;
  let k = src.indexOf('{', m.index),
    d = 0;
  const open = k;
  do {
    if (src[k] === '{') d++;
    else if (src[k] === '}') d--;
    k++;
  } while (d && k < src.length);
  return { start: m.index, open, end: k, text: src.slice(m.index, k) };
}
