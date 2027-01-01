export const blank = (s) => s.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

export function fns(code) {
  const s = blank(code),
    out = new Map(),
    re = /(^|[\s;})])fn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    const at = m.index + m[1].length;
    let a = at;
    const pm = /(?:@\w+(?:\s*\([^()]*\))?\s*)+$/.exec(s.slice(Math.max(0, at - 120), at));
    if (pm) a = at - pm[0].length;
    const o = s.indexOf('{', re.lastIndex);
    let i = o + 1,
      d = 1;
    while (d && i < s.length) {
      const c = s.charCodeAt(i++);
      if (c === 123) d++;
      else if (c === 125) d--;
    }
    const head = s.slice(a, o),
      r = /\)\s*->\s*([^{]+?)\s*$/.exec(head);
    out.set(m[2], { n: m[2], a, at, o, b: i, head, ret: r ? r[1] : null, body: code.slice(o + 1, i - 1) });
    re.lastIndex = i;
  }
  return out;
}

export function members(code, name) {
  const m = new RegExp(`struct\\s+${name}\\s*\\{([^}]*)\\}`).exec(blank(code));
  if (!m) return null;
  return m[1]
    .split(/,(?![^<(]*[>)])/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf(':'),
        l = s.slice(0, i).trim(),
        n = /(\w+)$/.exec(l)[1];
      return { n, t: s.slice(i + 1).trim(), attr: l.slice(0, l.length - n.length).trim() };
    });
}

export function entryOf(F, stage, name) {
  if (name) return F.get(name) || null;
  const L = [...F.values()].filter((f) => new RegExp('@' + stage + '\\b').test(f.head));
  return L.length === 1 ? L[0] : null;
}

export function reach(F, root) {
  const live = new Set(),
    todo = [root];
  while (todo.length) {
    const n = todo.pop();
    if (live.has(n) || !F.has(n)) continue;
    live.add(n);
    for (const w of calls(F.get(n).body)) if (F.has(w)) todo.push(w);
  }
  return live;
}
export const calls = (s) => new Set([...blank(s).matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]));

export function writes(code, F, roots) {
  if (/var\s*<\s*storage\s*,\s*(read_write|write)\s*>|texture_storage/.test(blank(code))) {
    const W = [
      ...blank(code).matchAll(
        /var\s*(?:<\s*storage\s*,\s*(?:read_write|write)\s*>\s*(\w+)|(\w+)\s*:\s*texture_storage)/g,
      ),
    ].map((m) => m[1] || m[2]);
    for (const r of roots)
      for (const n of reach(F, r)) {
        const b = blank(F.get(n).body);
        if (W.some((w) => new RegExp(`(?<![.\\w])${w}\\b`).test(b))) return true;
      }
  }
  return false;
}
