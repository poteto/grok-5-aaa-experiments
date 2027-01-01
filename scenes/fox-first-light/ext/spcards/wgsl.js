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
export const fn = (code, n) => fns(code).get(n) || null;
export function setBody(code, n, body) {
  const f = fn(code, n);
  if (!f) throw new Error('no fn ' + n);
  return code.slice(0, f.o + 1) + body + code.slice(f.b - 1);
}
export function rep(code, a, b) {
  if (!code.includes(a)) throw new Error('missing ' + a.slice(0, 60));
  return code.split(a).join(b);
}

export function members(code, name) {
  const m = new RegExp(`struct\\s+${name}\\s*\\{([^}]*)\\}`).exec(blank(code));
  if (!m) return null;
  return split(m[1]).map((s) => {
    const i = s.indexOf(':'),
      l = s.slice(0, i).trim(),
      n = /(\w+)$/.exec(l)[1];
    return { n, t: s.slice(i + 1).trim(), attr: l.slice(0, l.length - n.length).trim() };
  });
}

export function prune(code, roots) {
  const F = fns(code),
    live = new Set(),
    todo = [...roots];
  while (todo.length) {
    const n = todo.pop();
    if (live.has(n)) continue;
    const f = F.get(n);
    if (!f) continue;
    live.add(n);
    for (const w of new Set(blank(f.body).match(/[A-Za-z_]\w*/g) || [])) if (F.has(w)) todo.push(w);
  }
  let o = '',
    p = 0;
  for (const f of F.values())
    if (!live.has(f.n)) {
      o += code.slice(p, f.a);
      p = f.b;
    }
  return o + code.slice(p);
}

export function layoutOf(code, group, visibility) {
  const out = [],
    re = /@group\(\s*(\d+)u?\s*\)\s*@binding\(\s*(\d+)u?\s*\)\s*var\s*(<[^>]*>)?\s*(\w+)\s*:\s*([^;]+);/g;
  for (const m of blank(code).matchAll(re)) {
    if (+m[1] !== group) continue;
    const sp = (m[3] || '').replace(/\s/g, ''),
      t = m[5].replace(/\s/g, ''),
      e = { binding: +m[2], visibility };
    let q;
    if (sp === '<uniform>') e.buffer = { type: 'uniform' };
    else if (sp === '<storage,read>' || sp === '<storage>') e.buffer = { type: 'read-only-storage' };
    else if ((q = /^texture_(2d|2d_array|3d|cube)<f32>$/.exec(t)))
      e.texture = { sampleType: 'float', viewDimension: q[1].replace('_', '-') };
    else if (t === 'sampler') e.sampler = { type: 'filtering' };
    else throw new Error('binding ' + m[4] + ': ' + sp + t);
    out.push({ ...e, name: m[4] });
  }
  return out;
}
export const storageCount = (code) => (blank(code).match(/var\s*<\s*storage/g) || []).length;

export function stmts(body) {
  const s = blank(body),
    out = [];
  let a = 0,
    d = 0,
    p = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') p++;
    else if (c === ')') p--;
    else if (c === '{') d++;
    else if (c === '}') {
      d--;
      if (!d && !p && !/^\s*(else\b|[;,)])/.test(s.slice(i + 1, i + 40))) {
        out.push({ a, b: i + 1, s: s.slice(a, i + 1) });
        a = i + 1;
      }
    } else if (c === ';' && !d && !p) {
      out.push({ a, b: i + 1, s: s.slice(a, i + 1) });
      a = i + 1;
    }
  }
  return out;
}
export const ids = (s) => new Set(blank(s).match(/(?<![.\w])[A-Za-z_]\w*/g) || []);

export function split(s) {
  const out = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ('(<['.includes(c)) d++;
    else if (')>]'.includes(c)) d--;
    else if (c === ',' && !d) {
      out.push(s.slice(a, i));
      a = i + 1;
    }
  }
  out.push(s.slice(a));
  return out.map((x) => x.trim()).filter(Boolean);
}

export function params(f) {
  const h = blank(f.head),
    a = h.indexOf('(', h.indexOf(f.n));
  let i = a + 1,
    d = 1;
  while (d && i < h.length) {
    const c = h[i++];
    if (c === '(') d++;
    else if (c === ')') d--;
  }
  return split(h.slice(a + 1, i - 1)).map((s) => {
    const m = /^([\s\S]*?)(\w+)\s*:\s*([\s\S]+)$/.exec(s.replace(/@\w+\s*(\([^)]*\))?/g, (x) => ' '.repeat(x.length)));
    if (!m) throw new Error('parameter ' + s);
    return { n: m[2], t: m[3].trim(), attr: s.slice(0, m[1].length).trim(), raw: s };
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
