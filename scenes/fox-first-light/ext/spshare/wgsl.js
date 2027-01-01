export const blank = (s) => {
  if (!s.includes('/*')) return s.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
  return s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
};

export function close(s, o, a = '{', b = '}') {
  let d = 0;
  for (let i = o; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === a.charCodeAt(0)) d++;
    else if (c === b.charCodeAt(0) && --d === 0) return i + 1;
  }
  return -1;
}

export function funcs(code) {
  const S = blank(code),
    F = new Map(),
    re = /\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(S))) {
    const p = re.lastIndex - 1,
      pe = close(S, p, '(', ')');
    if (pe < 0) break;
    const o = S.indexOf('{', pe);
    if (o < 0) break;
    const b = close(S, o);
    if (b < 0) break;
    const pre = S.slice(Math.max(0, m.index - 100), m.index),
      at = /@(compute|vertex|fragment)\b[^;{}]*$/.exec(pre);
    const a = at ? m.index - at[0].length : m.index;
    const sig = S.slice(pe, o),
      r = /->\s*(?:@\w+(?:\([^)]*\))?\s*)*([^{]+?)\s*$/.exec(sig);
    const args = split(S.slice(p + 1, pe - 1)).map((x) => {
      const i = x.indexOf(':');
      return [
        x
          .slice(0, i)
          .replace(/@\w+\([^)]*\)/g, '')
          .trim(),
        x.slice(i + 1).trim(),
      ];
    });
    F.set(m[1], {
      name: m[1],
      a,
      o,
      b,
      head: code.slice(a, o),
      args,
      ret: r ? r[1] : null,
      body: S.slice(o + 1, b - 1),
      entry: at?.[1] || null,
    });
    re.lastIndex = b;
  }
  return F;
}

export function split(s) {
  const out = [];
  let d = 0,
    st = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '<') d++;
    else if (c === ')' || c === ']' || (c === '>' && s[i - 1] !== '-')) d--;
    else if (c === ',' && d === 0) {
      out.push(s.slice(st, i).trim());
      st = i + 1;
    }
  }
  const t = s.slice(st).trim();
  if (t) out.push(t);
  return out;
}

export function splitArgs(s) {
  const out = [];
  let d = 0,
    st = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (c === ',' && d === 0) {
      out.push(s.slice(st, i).trim());
      st = i + 1;
    }
  }
  const t = s.slice(st).trim();
  if (t) out.push(t);
  return out;
}

export function parse(s) {
  let i = 0;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const word = () => {
    ws();
    const m = /^[A-Za-z_]\w*/.exec(s.slice(i, i + 12));
    return m ? m[0] : '';
  };
  const block = () => {
    ws();
    if (s[i] !== '{') throw new Error('block');
    i++;
    const L = list();
    if (s[i] !== '}') throw new Error('end');
    i++;
    return L;
  };
  const until = (ch) => {
    const st = i;
    let d = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') d--;
      else if (c === ch && d === 0) return s.slice(st, i);
      i++;
    }
    throw new Error('until ' + ch);
  };
  const stmt = () => {
    ws();
    const w = word();
    if (s[i] === '{') return { k: 'b', body: block() };
    if (w === 'if') {
      const arms = [];
      i += 2;
      for (;;) {
        const c = until('{').trim();
        arms.push({ c, body: block() });
        const save = i;
        if (word() === 'else') {
          i += 4;
          if (word() === 'if') {
            i += 2;
            continue;
          }
          arms.push({ c: null, body: block() });
        } else i = save;
        return { k: 'if', arms };
      }
    }
    if (w === 'for') {
      i += 3;
      ws();
      const e = close(s, i, '(', ')');
      const h = s.slice(i + 1, e - 1);
      i = e;
      return { k: 'for', h, body: block() };
    }
    if (w === 'while') {
      i += 5;
      const h = until('{').trim();
      return { k: 'while', h, body: block() };
    }
    if (w === 'switch' || w === 'loop') {
      const st = i,
        o = s.indexOf('{', i),
        e = o < 0 ? -1 : close(s, o);
      if (e < 0) throw new Error(w);
      i = e;
      return { k: 'o', t: s.slice(st, e) };
    }
    const t = until(';').trim();
    i++;
    return t ? { k: 's', t } : null;
  };
  const list = () => {
    const L = [];
    for (;;) {
      ws();
      if (i >= s.length || s[i] === '}') return L;
      const n = stmt();
      if (n) L.push(n);
    }
  };
  const L = list();
  if (i < s.length) throw new Error('stray');
  return L;
}
export function emit(L, ind = '  ') {
  return L.map((n) => {
    if (n.k === 's') return ind + n.t + ';\n';
    if (n.k === 'o') return ind + n.t + '\n';
    if (n.k === 'b') return ind + '{\n' + emit(n.body, ind + ' ') + ind + '}\n';
    if (n.k === 'for') return `${ind}for (${n.h}) {\n${emit(n.body, ind + ' ')}${ind}}\n`;
    if (n.k === 'while') return `${ind}while ${n.h} {\n${emit(n.body, ind + ' ')}${ind}}\n`;
    return (
      ind +
      n.arms
        .map(
          (a, j) =>
            (a.c === null ? 'else' : (j ? 'else if ' : 'if ') + a.c) + ' {\n' + emit(a.body, ind + ' ') + ind + '}',
        )
        .join(' ') +
      '\n'
    );
  }).join('');
}

const ASG =
  /^([A-Za-z_]\w*)((?:\s*\.\s*\w+|\s*\[[^\]]*(?:\[[^\]]*\][^\]]*)*\])*)\s*(<<=|>>=|[-+*\/%&|^]?=)(?!=)([\s\S]*)$/;
const INC = /^([A-Za-z_]\w*)((?:\s*\.\s*\w+|\s*\[[^\]]*\])*)\s*(\+\+|--)$/;

export function effects(code, F) {
  const S = blank(code);
  const priv = new Set([...S.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((m) => m[1]));
  const outs = new Set(
    [...S.matchAll(/var\s*<\s*(?:storage\s*,\s*read_write|workgroup)\s*>\s*(\w+)/g)].map((m) => m[1]),
  );
  const E = new Map();
  for (const f of F.values()) {
    const rd = new Set(),
      wr = new Set(),
      calls = new Set();
    let out = false;
    for (const m of f.body.matchAll(/(?<![\w.])([A-Za-z_]\w*)(\s*\()?/g)) {
      const n = m[1];
      if (m[2] && F.has(n)) calls.add(n);
      else if (priv.has(n)) rd.add(n);
      else if (outs.has(n)) out = true;
      else if (n === 'textureStore' || n.startsWith('atomic')) out = true;
    }
    for (const m of f.body.matchAll(
      /(?<![\w.])([A-Za-z_]\w*)(?:\s*\.\s*\w+|\s*\[[^\]]*\])*\s*(?:<<=|>>=|[-+*\/%&|^]?=(?!=)|\+\+|--)/g,
    ))
      if (priv.has(m[1])) wr.add(m[1]);
    for (const m of f.body.matchAll(/(?<!&)&\s*([A-Za-z_]\w*)/g)) if (priv.has(m[1])) wr.add(m[1]);
    E.set(f.name, { rd, wr, calls, out, ptr: f.args.some((a) => a[1].startsWith('ptr')) });
  }
  const done = new Set();
  const fin = (n) => {
    if (done.has(n)) return E.get(n);
    done.add(n);
    const e = E.get(n);
    for (const c of e.calls) {
      const q = fin(c);
      q.rd.forEach((x) => e.rd.add(x));
      q.wr.forEach((x) => e.wr.add(x));
      e.out ||= q.out;
    }
    return e;
  };
  for (const n of E.keys()) fin(n);
  return { E, priv, outs };
}

export function slice(code, body, F = funcs(code), slots = {}) {
  const { E, outs } = effects(code, F);
  const L = parse(blank(body));
  let uid = 0,
    scope = new Map();
  const K = (id) => scope.get(id) || id;
  const decl = (id) => {
    const k = id + '#' + ++uid;
    scope.set(id, k);
    return k;
  };
  const info = (t) => {
    const rd = new Set(),
      wr = new Set();
    let out = false;
    for (const m of t.matchAll(/(?<![\w.])([A-Za-z_]\w*)(\s*\()?/g)) {
      const sl = m[2] && slots[m[1]];
      if (sl) {
        rd.add(sl[0]);
        if (sl[1]) wr.add(sl[0]);
        continue;
      }
      const e = m[2] && E.get(m[1]);
      if (e) {
        e.rd.forEach((x) => rd.add(x));
        e.wr.forEach((x) => wr.add(x));
        out ||= e.out;
      } else if (!m[2]) rd.add(K(m[1]));
      if (m[1] === 'textureStore' || m[1].startsWith('atomic') || m[1].endsWith('Barrier')) out = true;
    }
    for (const m of t.matchAll(/(?<!&)&\s*([A-Za-z_]\w*)/g)) wr.add(K(m[1]));
    return { rd, wr, out };
  };
  const merge = (acc, q) => {
    q.rd.forEach((x) => acc.rd.add(x));
    q.wr.forEach((x) => acc.wr.add(x));
    acc.out ||= q.out;
    acc.ret ||= !!q.ret;
    acc.brk ||= !!q.brk;
    return acc;
  };
  const inner = (X) => {
    const o = scope;
    scope = new Map(o);
    const r = scan(X);
    scope = o;
    return r;
  };
  const scan = (L) => {
    const acc = { rd: new Set(), wr: new Set(), out: false, ret: false, brk: false };
    for (const n of L) {
      if (n.k === 'o') {
        const q = info(n.t);
        for (const x of q.rd) q.wr.add(x);
        Object.assign(n, q, { out: true, ret: /\breturn\b/.test(n.t), brk: /\bbreak\b|\bcontinue\b/.test(n.t) });
      } else if (n.k === 's') {
        let m, q;
        if ((m = /^(?:let|var|const)\s+(\w+)\s*(?::[^=]*)?(?:=([\s\S]*))?$/.exec(n.t))) {
          q = info(m[2] || '');
          q.wr.add(decl(m[1]));
        } else if ((m = ASG.exec(n.t))) {
          q = info(m[4] + ' ' + m[2]);
          q.wr.add(K(m[1]));
          if (m[3] !== '=' || m[2]) q.rd.add(K(m[1]));
          if (outs.has(m[1])) q.out = true;
        } else if ((m = INC.exec(n.t))) {
          q = info(m[2]);
          q.wr.add(K(m[1]));
          q.rd.add(K(m[1]));
        } else if (/^return\b/.test(n.t)) {
          q = info(n.t);
          q.ret = true;
        } else if (/^(break|continue)$/.test(n.t)) {
          q = info('');
          q.brk = true;
        } else if (/^_\s*=/.test(n.t)) q = info(n.t);
        else {
          q = info(n.t);
          if (!/^\w+\s*\(/.test(n.t)) {
            q.out = true;
            for (const x of q.rd) q.wr.add(x);
          }
        }
        Object.assign(n, q);
      } else if (n.k === 'if') {
        Object.assign(n, { rd: new Set(), wr: new Set(), out: false, ret: false, brk: false, own: new Set() });
        for (const a of n.arms) {
          const h = info(a.c || '');
          h.rd.forEach((x) => n.own.add(x));
          h.wr.forEach((x) => n.own.add(x));
          merge(n, h);
          merge(n, inner(a.body));
        }
      } else {
        const o = scope;
        scope = new Map(o);
        let h = n.h || '';
        const m = n.k === 'for' && /^\s*var\s+(\w+)[^;]*=/.exec(h);
        if (m) {
          decl(m[1]);
          h = h.slice(m[0].length);
        }
        const q = info(h.replace(/(\w+)\s*(\+\+|--)/, '$1'));
        if (n.k === 'for' && !m) {
          const v = /^\s*(\w+)\s*=(?!=)/.exec(h);
          if (v) q.wr.add(K(v[1]));
        }
        Object.assign(n, scan(n.body));
        scope = o;
        n.own = new Set([...q.rd, ...q.wr]);
        merge(n, q);
        if (n.k !== 'b') n.brk = false;
      }
      merge(acc, n);
    }
    return acc;
  };
  scan(L);
  const live = new Set();
  const need = (n) => n.out || n.ret || n.brk || [...n.wr].some((x) => live.has(x));
  let grew = true;
  const mark = (L) => {
    for (const n of L) {
      if (!need(n)) continue;
      for (const x of n.own || n.rd)
        if (!live.has(x)) {
          live.add(x);
          grew = true;
        }
      if (n.arms) n.arms.forEach((a) => mark(a.body));
      else if (n.body) mark(n.body);
    }
  };
  while (grew) {
    grew = false;
    mark(L);
  }
  let cut = 0;
  const keep = (L) =>
    L.filter((n) => {
      if (!need(n)) {
        cut++;
        return false;
      }
      if (n.arms) {
        n.arms.forEach((a) => {
          a.body = keep(a.body);
        });
        if (n.arms.every((a) => !a.body.length)) {
          cut++;
          return false;
        }
      } else if (n.body) {
        n.body = keep(n.body);
        if (!n.body.length) {
          cut++;
          return false;
        }
      }
      return true;
    });
  return { body: emit(keep(L)), cut, live };
}

export const clone = (L) =>
  L.map((n) =>
    n.k === 's' || n.k === 'o'
      ? { k: n.k, t: n.t }
      : n.k === 'if'
        ? { k: 'if', arms: n.arms.map((a) => ({ c: a.c, body: clone(a.body) })) }
        : { k: n.k, h: n.h, body: clone(n.body) },
  );
export const text = (n) => emit([n], '');
export function walk(L, f) {
  for (const n of L) {
    f(n, L);
    if (n.arms) n.arms.forEach((a) => walk(a.body, f));
    else if (n.body) walk(n.body, f);
  }
}

export function prune(code, entries) {
  const F = funcs(code),
    seen = new Set(),
    todo = [...entries];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !F.has(n)) continue;
    seen.add(n);
    for (const m of F.get(n).body.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) if (F.has(m[1])) todo.push(m[1]);
  }
  let out = '',
    p = 0;
  for (const f of F.values())
    if (!seen.has(f.name)) {
      out += code.slice(p, f.a);
      p = f.b;
    }
  return out + code.slice(p);
}
