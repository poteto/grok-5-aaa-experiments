export function pruneWGSL(code, keepEntries) {
  if (typeof code !== 'string' || code.length < 4000) return code;
  const keepSet = new Set(Array.isArray(keepEntries) ? keepEntries : [keepEntries]);
  const fns = [];
  const len = code.length;
  let i = 0;
  const skipComment = (p) => {
    if (code[p] === '/' && code[p + 1] === '/') {
      const nl = code.indexOf('\n', p + 2);
      return nl < 0 ? len : nl + 1;
    }
    if (code[p] === '/' && code[p + 1] === '*') {
      let depth = 1,
        q = p + 2;
      while (q < len && depth > 0) {
        if (code[q] === '/' && code[q + 1] === '*') {
          depth++;
          q += 2;
        } else if (code[q] === '*' && code[q + 1] === '/') {
          depth--;
          q += 2;
        } else q++;
      }
      return q;
    }
    return p;
  };
  let depth = 0;
  let declStart = 0;
  while (i < len) {
    const c = skipComment(i);
    if (c !== i) {
      i = c;
      continue;
    }
    const ch = code[i];
    if (ch === '{') {
      depth++;
      i++;
      continue;
    }
    if (ch === '}') {
      depth--;
      i++;
      if (depth === 0) declStart = i;
      continue;
    }
    if (ch === ';' && depth === 0) {
      i++;
      declStart = i;
      continue;
    }
    if (
      depth === 0 &&
      ch === 'f' &&
      code[i + 1] === 'n' &&
      /\s/.test(code[i + 2] || '') &&
      (i === 0 || !/[A-Za-z0-9_]/.test(code[i - 1]))
    ) {
      let p = i + 2;
      while (p < len && /\s/.test(code[p])) p++;
      const ns = p;
      while (p < len && /[A-Za-z0-9_]/.test(code[p])) p++;
      const name = code.slice(ns, p);
      let fnStart = i;
      const prefix = code.slice(declStart, i);
      const attrMatch = prefix.match(/((?:@[A-Za-z0-9_]+(?:\s*\([^)]*\))?\s*)+)$/);
      if (attrMatch) fnStart = i - attrMatch[1].length;
      let b = p;
      while (b < len) {
        const b2 = skipComment(b);
        if (b2 !== b) {
          b = b2;
          continue;
        }
        if (code[b] === '{') break;
        b++;
      }
      if (b < len && code[b] === '{') {
        let bd = 1,
          q = b + 1;
        while (q < len && bd > 0) {
          const q2 = skipComment(q);
          if (q2 !== q) {
            q = q2;
            continue;
          }
          if (code[q] === '{') bd++;
          else if (code[q] === '}') bd--;
          q++;
        }
        fns.push({ name, start: fnStart, end: q, text: code.slice(fnStart, q) });
        i = q;
        declStart = q;
        continue;
      }
    }
    i++;
  }
  if (!fns.length || !fns.some((f) => keepSet.has(f.name))) return code;
  const byName = new Map();
  for (const f of fns) {
    if (!byName.has(f.name)) byName.set(f.name, []);
    byName.get(f.name).push(f);
  }
  const alive = new Set();
  const queue = [...keepSet];
  while (queue.length) {
    const name = queue.pop();
    if (alive.has(name)) continue;
    alive.add(name);
    const list = byName.get(name);
    if (!list) continue;
    for (const f of list) {
      const ids = f.text.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g);
      for (const m of ids) {
        const id = m[1];
        if (!alive.has(id) && byName.has(id)) queue.push(id);
      }
    }
  }
  let out = '',
    cur = 0;
  for (const f of fns) {
    if (!alive.has(f.name)) {
      out += code.slice(cur, f.start);
      cur = f.end;
    }
  }
  out += code.slice(cur);
  return out;
}
