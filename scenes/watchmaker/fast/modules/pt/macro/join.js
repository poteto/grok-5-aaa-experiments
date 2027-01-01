const SURF = /\(\s*in\s+SurfaceInput\s+\w+\s*,\s*inout\s+Surface\s+\w+\s*\)/;

function items(src) {
  const out = [];
  let i = 0,
    a = 0,
    d = 0,
    open = -1,
    lineStart = true;
  const n = src.length;
  const push = (b, fn) => {
    const text = src.slice(a, b);
    a = b;
    const bare = text
      .replace(/\/\/[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    if (!bare) {
      if (out.length) out[out.length - 1].text += text;
      else a = b - text.length;
      return;
    }
    const it = { text, bare, kind: 'decl', key: bare.replace(/\s+/g, '') };
    if (fn) {
      const o = open - (b - text.length);
      it.kind = 'fn';
      it.head = text.slice(0, o);
      it.body = text.slice(o + 1, text.lastIndexOf('}'));
      const h = bare.slice(0, bare.indexOf('{'));
      const m = /(\w+)\s*\(([^]*)\)\s*$/.exec(h);
      if (!m) {
        it.kind = 'decl';
      } else {
        it.name = m[1];
        it.args = m[2];
        it.ret = h.slice(0, m.index).trim();
        it.key = 'fn ' + h.replace(/\s+/g, '');
      }
    } else if (bare[0] === '#') {
      it.kind = 'pp';
      if (/^#\s*(if|elif|else|endif|undef)/.test(bare)) it.odd = true;
    } else {
      const m =
        /^(?:layout\s*\([^)]*\)\s*)?(?:(?:uniform|const|in|out|flat|highp|mediump|lowp|centroid|invariant)\s+)*(\w+)\s+(\w+)\s*(\[[^\]]*\])?\s*(=|;)/.exec(
          bare,
        );
      if (m && (m[4] === ';' || !/\)\s*,\s*\w+\s*=/.test(bare))) {
        it.name = m[2];
        it.key = 'v ' + m[2];
      }
      const s = /^struct\s+(\w+)/.exec(bare);
      if (s) it.key = 's ' + s[1];
      const pr = /^\w+\s+(\w+)\s*\([^)]*\)\s*;$/.exec(bare);
      if (pr) it.key = 'p ' + bare.replace(/\s+/g, '');
    }
    out.push(it);
  };
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      const e = src.indexOf('\n', i);
      i = e < 0 ? n : e;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (c === '#' && lineStart && d === 0) {
      let e = src.indexOf('\n', i);
      if (e < 0) e = n;
      while (src[e - 1] === '\\' && e < n) {
        e = src.indexOf('\n', e + 1);
        if (e < 0) e = n;
      }
      push(e, false);
      i = e;
      continue;
    }
    if (c === '\n') {
      lineStart = true;
      i++;
      continue;
    }
    if (c !== ' ' && c !== '\t' && c !== '\r') lineStart = false;
    if (c === '{') {
      if (d++ === 0) open = i;
    } else if (c === '}') {
      if (--d === 0) {
        const h = src
          .slice(a, open)
          .replace(/\/\/[^\n]*/g, '')
          .trim();
        if (/\)$/.test(h) && !/=/.test(h)) push(i + 1, true);
      }
      if (d < 0) return null;
    } else if (c === ';' && d === 0) push(i + 1, false);
    i++;
  }
  if (d !== 0) return null;
  if (a < n) {
    if (
      src
        .slice(a)
        .replace(/\/\/[^\n]*/g, '')
        .trim()
    )
      return null;
    if (out.length) out[out.length - 1].text += src.slice(a);
  }
  return out;
}

function stmts(body) {
  const out = [];
  let a = 0,
    d = 0,
    p = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '/' && body[i + 1] === '/') {
      const e = body.indexOf('\n', i);
      i = e < 0 ? body.length : e;
      if (
        d === 0 &&
        p === 0 &&
        !body
          .slice(a, i)
          .replace(/\/\/[^\n]*/g, '')
          .trim()
      ) {
        out.push(body.slice(a, i + 1));
        a = i + 1;
      }
      continue;
    }
    if (c === '#' && d === 0) return null;
    if (c === '(') p++;
    else if (c === ')') p--;
    else if (c === '{') d++;
    else if (c === '}') {
      if (--d === 0 && p === 0 && !/^\s*(else\b|while\b|;|,|\))/.test(body.slice(i + 1, i + 40))) {
        out.push(body.slice(a, i + 1));
        a = i + 1;
      }
    } else if (c === ';' && d === 0 && p === 0 && !/^\s*else\b/.test(body.slice(i + 1, i + 40))) {
      out.push(body.slice(a, i + 1));
      a = i + 1;
    }
  }
  if (a < body.length) out.push(body.slice(a));
  return out;
}
const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');

function declared(s) {
  const t = s.replace(/\/\/[^\n]*/g, '').trim();
  const m = /^(?:(?:const|highp|mediump|lowp)\s+)*(\w+)\s+(\w+)\s*(?:=|;|,|\[)/.exec(t);
  if (!m || m[1] === 'return' || m[1] === 'else') return [];
  const names = [m[2]];
  let d = 0;
  for (let i = m.index + m[0].length - 1; i < t.length; i++) {
    const c = t[i];
    if (c === '(' || c === '[' || c === '{') d++;
    else if (c === ')' || c === ']' || c === '}') d--;
    else if (c === ',' && d === 0) {
      const k = /^\s*(\w+)/.exec(t.slice(i + 1));
      if (k) names.push(k[1]);
    }
  }
  return names;
}

function weave(bodies, sel) {
  const S = bodies.map(stmts);
  if (S.some((s) => !s)) return null;
  const N = S.map((s) => s.map(norm));
  const least = Math.min(...N.map((s) => s.length));
  let pre = 0;
  while (pre < least && N.every((s) => s[pre] === N[0][pre])) pre++;
  let post = 0;
  while (post < least - pre && N.every((s) => s[s.length - 1 - post] === N[0][N[0].length - 1 - post])) post++;
  const tail = N[0].slice(N[0].length - post).join('\n'),
    tailRaw = S[0].slice(S[0].length - post).join('');
  let mid = '',
    size = 0;
  for (let k = 0; k < S.length; k++) {
    const part = S[k].slice(pre, S[k].length - post);
    const text = part.join('');
    if (!norm(text)) continue;
    for (const s of part) for (const v of declared(s)) if (new RegExp('\\b' + v + '\\b').test(tail)) return null;
    size += text.length;
    mid += `\nif(${sel(k)}){${text}\n}`;
  }
  if (size > bodies[0].length * 0.6 + 2000) return null;
  return S[0].slice(0, pre).join('') + mid + '\n' + tailRaw;
}

const argNames = (a) =>
  a
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x && x !== 'void')
    .map((x) => /(\w+)\s*(\[[^\]]*\])?\s*$/.exec(x)[1]);

function describe(src) {
  const L = items(src);
  if (!L || L.some((x) => x.odd)) return null;
  const fns = L.filter((x) => x.kind === 'fn' && x.ret === 'void' && SURF.test('(' + x.args + ')'));
  if (!fns.length) return null;
  const host = fns.reduce((a, b) => (b.body.length > a.body.length ? b : a));
  const entry = fns.find((x) => x.name === 'materialSurface');
  if (!entry) return null;
  const w = entry === host ? null : halves(entry, host.name, argNames(host.args));
  if (entry !== host && !w) return null;
  return { L, host, entry, src, rewrites: !!(w && w.rewrites) };
}

const rename = (s, a, b) => (a === b ? s : s.replace(new RegExp('\\b' + a + '\\b', 'g'), b));

function halves(x, host, [si, s]) {
  const S = stmts(x.body);
  if (!S) return null;
  const [wi, ws] = argNames(x.args);
  const re = new RegExp('^' + host + '\\((\\w+),' + ws + '\\);$');
  const at = S.findIndex((t) => re.test(norm(t)));
  if (at < 0) return null;
  const arg = re.exec(norm(S[at]))[1];
  let before = S.slice(0, at),
    after = S.slice(at + 1);
  const word = (v) => new RegExp('\\b' + v + '\\b');
  let copy = null;
  if (arg !== wi) {
    const c = before.findIndex((t) => norm(t) === `SurfaceInput${arg}=${wi};`);
    if (c < 0) return null;
    if (before.slice(0, c).some((t) => word(arg).test(t))) return null;
    before = before.filter((_, i) => i !== c);
    copy = arg;
  } else if (before.some((t) => new RegExp('\\b' + wi + '(\\s*\\.\\s*\\w+)+\\s*([-+*/]?=)(?!=)').test(t))) return null;
  const A = before.join(''),
    B = after.join('');
  if (new RegExp('\\b(return|' + host + '|materialSurface)\\b').test(A + B)) return null;
  for (const t of before) if (declared(t).some((n) => word(n).test(B))) return null;
  const fix = (t) => {
    t = rename(rename(t, wi, '\u0001'), ws, '\u0002');
    if (copy) t = rename(t, copy, 'ptjIn');
    return t.replace(/\u0001/g, si).replace(/\u0002/g, s);
  };
  return { before: fix(A), after: fix(B), rewrites: !!copy };
}

function build(M) {
  const H = 'ptjHost',
    sel = (k) => `ptJoin==${k}`;
  const first = M[0],
    hb = norm(first.host.body);
  const prep = M.map((m, k) => {
    const own = 'ptjSurf' + k;
    return m.L.map((x) => {
      if (x === m.host) return { ...x, key: 'host', host: true };
      if (x === m.entry) {
        const w = halves(x, m.host.name, argNames(first.host.args));
        return w && { key: 'entry', entry: true, kind: 'fn', ...w };
      }
      if (x.kind === 'fn' && x.name === 'main') return { ...x, key: 'main' };
      if (m.host !== m.entry && new RegExp('\\b' + m.host.name + '\\b').test(x.bare)) return null;
      if (/\bmaterialSurface\b/.test(x.bare)) return null;
      return x;
    });
  });
  if (prep.some((p) => p.includes(null))) return null;
  const order = [],
    at = new Map();
  const add = (x, k) => ({ key: x.key, x, by: new Map([[k, x]]) });
  for (const x of prep[0]) {
    if (at.has(x.key)) return null;
    const e = add(x, 0);
    at.set(x.key, e);
    order.push(e);
  }
  for (let k = 1; k < M.length; k++) {
    let pos = -1;
    const seen = new Set();
    for (const x of prep[k]) {
      const key = x.entry ? 'entry' + k : x.key;
      if (seen.has(key)) return null;
      seen.add(key);
      const e = at.get(key);
      if (e) {
        const i = order.indexOf(e);
        if (i < pos) return null;
        pos = i;
        e.by.set(k, x);
        continue;
      }
      const f = add(x, k);
      f.key = key;
      at.set(key, f);
      order.splice(++pos, 0, f);
    }
  }
  const names = new Map();
  for (const e of order) {
    const x = e.x;
    if (x.kind !== 'decl' || x.name) continue;
    const m = /^(?:(?:uniform|const|highp|mediump|lowp)\s+)*\w+\s+([^;()]*);$/.exec(x.bare);
    if (m)
      for (const v of m[1].split(',')) {
        const id = v.trim().replace(/\[.*$/, '');
        if (names.has(id)) return null;
        names.set(id, e);
      }
  }
  for (const e of order) if (e.x.kind === 'decl' && e.x.name && names.has(e.x.name)) return null;
  const args = first.host.args,
    call = argNames(args).join(',');
  let out = '',
    placed = false,
    last = -1;
  order.forEach((e, i) => {
    if (e.x.host || e.x.entry) last = i;
  });
  const place = () => {
    if (placed) return '';
    placed = true;
    return '\nuniform int ptJoin;\n';
  };
  for (let i = 0; i < order.length; i++) {
    const e = order[i],
      x = e.x;
    if (x.host) {
      const bodies = M.map((m) => m.host.body);
      if (M.some((m) => norm(m.host.args) !== norm(args) || !norm(m.host.body).endsWith(hb))) return null;
      const body = bodies.every((b) => b === bodies[0]) ? bodies[0] : weave(bodies, sel);
      if (body === null) return null;
      out += place() + rename(first.host.head, first.host.name, H) + '{' + body + '}';
    } else if (!x.entry) {
      const vs = [...e.by.values()];
      if (vs.every((v) => norm(v.bare) === norm(x.bare))) out += x.text;
      else if (x.kind === 'fn' && e.by.size === M.length) {
        const body = weave(
          M.map((_, k) => e.by.get(k).body),
          sel,
        );
        if (body === null) return null;
        out += place() + x.head + '{' + body + '}';
      } else return null;
    }
    if (i === last) {
      const W = prep.map((p, k) => [p.find((x) => x.entry), k]).filter(([w]) => w);
      const side = (f) => W.map(([w, k]) => (norm(w[f]) ? `if(${sel(k)}){${w[f]}\n}` : '')).join('\n');
      const [si, s] = argNames(args);
      out += `\nvoid materialSurface(${args}){SurfaceInput ptjIn=${si};\n${side('before')}\n${H}(ptjIn,${s});\n${side('after')}\n}\n`;
    }
  }
  return out;
}

export function join(list) {
  const D = list.map((e) => {
    try {
      return describe(e.fs);
    } catch (x) {
      return null;
    }
  });
  const idx = list
    .map((_, i) => i)
    .sort((a, b) =>
      list[a].name < list[b].name
        ? -1
        : list[a].name > list[b].name
          ? 1
          : list[a].fs.length - list[b].fs.length || (list[a].fs < list[b].fs ? -1 : 1),
    );
  const groups = [];
  idx.sort((a, b) => (D[a] ? D[a].host.body.length : 0) - (D[b] ? D[b].host.body.length : 0));
  for (const i of idx) {
    let home = null;
    if (D[i])
      for (const g of groups) {
        if (!g.d || list[g.members[0]].vs !== list[i].vs || g.d.rewrites !== D[i].rewrites) continue;
        if (!norm(D[i].host.body).endsWith(norm(g.d.host.body))) continue;
        let fs = null;
        try {
          fs = build([...g.members, i].map((k) => D[k]));
        } catch (x) {
          fs = null;
        }
        if (fs) {
          g.members.push(i);
          g.fs = fs;
          home = g;
          break;
        }
      }
    if (!home) groups.push({ d: D[i], members: [i], fs: list[i].fs });
  }
  return groups.map((g) => ({ fs: g.fs, members: g.members }));
}

export function plainCoord(fs) {
  try {
    const L = items(fs);
    if (!L || L.some((x) => x.odd)) return false;
    const fns = new Map();
    for (const x of L) if (x.kind === 'fn') (fns.get(x.name) || fns.set(x.name, []).get(x.name)).push(x);
    if (!fns.has('main')) return false;
    for (const x of L)
      if (x.kind !== 'fn' && /engFineCoord|uEngFine/.test(x.bare) && !/^uniform\s+vec2\s+uEngFine\s*;$/.test(x.bare))
        return false;
    const seen = new Set(),
      todo = ['main'];
    while (todo.length) {
      const f = todo.pop();
      if (seen.has(f)) continue;
      seen.add(f);
      for (const x of fns.get(f)) {
        const b = x.body
          .replace(/\/\/[^\n]*/g, '')
          .replace(/si\.screenUV\s*=\s*engFineCoord\(\)\.xy\s*\*\s*uViewport\.zw\s*;/, '');
        if (/engFineCoord|uEngFine|screenUV/.test(b)) return false;
        for (const m of b.matchAll(/\b(\w+)\s*\(/g)) if (fns.has(m[1]) && !seen.has(m[1])) todo.push(m[1]);
      }
    }
    for (const x of L)
      if (x.kind === 'pp') for (const m of x.bare.matchAll(/\b(\w+)\s*\(/g)) if (fns.has(m[1])) return false;
    return true;
  } catch (e) {
    return false;
  }
}
