import { memo as __memo } from './memo.js';

const TOK =
  /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fhiu]?)|([A-Za-z_]\w*)|(->|<<=|>>=|&&|\|\||==|!=|<=|>=|\+\+|--|<<|>>|[-+*\/%&|^]=|[-+*\/%&|^!<>=~?:;,.(){}\[\]@])/y;
function lex(src) {
  const T = [];
  TOK.lastIndex = 0;
  while (TOK.lastIndex < src.length) {
    const at = TOK.lastIndex,
      m = TOK.exec(src);
    if (!m) return null;
    if (m[1] || m[2] || m[3]) T.push({ s: m[0], k: m[1] ? 'n' : m[2] ? 'i' : 'p', a: at, b: TOK.lastIndex });
  }
  return T;
}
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
function split(s, tpl) {
  const out = [];
  let d = 0,
    at = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[' || (tpl && ch === '<')) d++;
    else if (ch === ')' || ch === ']' || (tpl && ch === '>')) d--;
    else if (ch === ',' && !d) {
      out.push(s.slice(at, i).trim());
      at = i + 1;
    }
  }
  const t = s.slice(at).trim();
  if (t) out.push(t);
  return out;
}
function functions(c) {
  const F = new Map();
  const re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    const p = m.index + m[0].length - 1,
      q = close(c, p, '(', ')');
    if (q < 0) return null;
    const o = c.indexOf('{', q),
      e = close(c, o);
    if (o < 0 || e < 0) return null;
    const head = c.slice(q, o);
    F.set(m[1], {
      name: m[1],
      at: m.index,
      o,
      e,
      params: split(c.slice(p + 1, q - 1), true).map((s) => {
        const k = s.indexOf(':');
        return [s.slice(0, k).trim(), s.slice(k + 1).trim()];
      }),
      ret: head.replace(/->|\s/g, ''),
      body: c.slice(o + 1, e - 1),
    });
    re.lastIndex = e;
  }
  return F;
}

function parse(T) {
  let i = 0;
  const is = (s) => T[i]?.s === s;
  const skip = (a, b) => {
    let d = 0;
    do {
      const t = T[i++];
      if (!t) throw 0;
      if (t.s === a) d++;
      else if (t.s === b) d--;
    } while (d);
  };
  const toBrace = () => {
    while (!is('{')) {
      if (!T[i]) throw 0;
      if (is('(')) skip('(', ')');
      else i++;
    }
  };
  const block = () => {
    const a = i;
    if (!is('{')) throw 0;
    i++;
    const list = [];
    while (!is('}')) {
      if (!T[i]) throw 0;
      list.push(stmt());
    }
    i++;
    return { k: 'block', a, b: i, list };
  };
  const ifS = () => {
    const a = i;
    i++;
    const c0 = i;
    toBrace();
    const c1 = i,
      then = block();
    let other = null;
    if (is('else')) {
      i++;
      other = is('if') ? ifS() : block();
    }
    return { k: 'if', a, b: i, c0, c1, then, other };
  };
  const stmt = () => {
    const a = i,
      s = T[i].s;
    if (s === 'if') return ifS();
    if (s === '{') return block();
    if (s === '@') throw 0;
    if (s === 'for' || s === 'while' || s === 'switch' || s === 'loop') {
      toBrace();
      skip('{', '}');
      return { k: 'ctl', a, b: i };
    }
    while (!is(';')) {
      if (!T[i] || is('{') || is('}')) throw 0;
      i++;
    }
    i++;
    return { k: 's', a, b: i };
  };
  const list = [];
  while (i < T.length) list.push(stmt());
  return { k: 'block', a: 0, b: T.length, list };
}
const IMPURE =
  /\b(textureStore|atomic\w*|workgroupBarrier|storageBarrier|textureBarrier|discard|dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare|subgroup\w*|quad\w*)\b/;
/*                                                         */
export function oneCall(src, opt = {}) {
  return __memo('once', [src, opt], () => oneCall0(src, opt));
}
function oneCall0(src, opt = {}) {
  const OUT = opt.out || 'MkOut',
    BIG = opt.big ?? 20000,
    SMALL = opt.small ?? 6000;
  if (typeof src !== 'string' || !src.includes(OUT) || src.includes('moc_')) return null;
  const c = src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const F = functions(c);
  if (!F) return null;
  const priv = new Set([...c.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((m) => m[1]));
  for (const f of F.values()) {
    f.calls = [];
    for (const m of f.body.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) if (F.has(m[1])) f.calls.push(m[1]);
    f.ids = null;
  }
  const size = new Map();
  const sz = (n) => {
    if (size.has(n)) return size.get(n);
    size.set(n, 0);
    const f = F.get(n);
    let s = f.body.length;
    for (const k of f.calls) s += sz(k);
    s = Math.min(s, 1e12);
    size.set(n, s);
    return s;
  };
  const reachM = new Map();
  const reach = (n) => {
    if (reachM.has(n)) return reachM.get(n);
    const r = new Set();
    reachM.set(n, r);
    for (const k of F.get(n).calls) {
      r.add(k);
      for (const q of reach(k)) r.add(q);
    }
    return r;
  };
  const idsOf = (f) => (f.ids ||= new Set(f.body.match(/(?<![.\w])[A-Za-z_]\w*/g) || []));
  const stateM = new Map();
  const stateful = (n) => {
    if (stateM.has(n)) return stateM.get(n);
    const f = F.get(n);
    let r = IMPURE.test(f.body) || [...idsOf(f)].some((v) => priv.has(v)) || f.params.some((p) => /ptr/.test(p[1]));
    if (!r)
      for (const k of reach(n)) {
        const g = F.get(k);
        if (IMPURE.test(g.body) || [...idsOf(g)].some((v) => priv.has(v))) {
          r = true;
          break;
        }
      }
    stateM.set(n, r);
    return r;
  };
  const isMat = (n) => F.get(n)?.ret === OUT;
  const plain = (f) => f.params.every((p) => /^\w+$/.test(p[0]) && /^\w+$/.test(p[1]));
  const shared = (f) => {
    const cnt = new Map();
    for (const k of f.calls) {
      if (!isMat(k)) continue;
      for (const q of [k, ...reach(k)]) if (isMat(q) && sz(q) >= BIG) cnt.set(q, (cnt.get(q) || 0) + 1);
    }
    let best = null;
    for (const [q, n] of cnt) if (n > 1 && (!best || sz(q) > sz(best))) best = q;
    return best;
  };
  let top = '',
    from = 0;
  for (const f of F.values()) {
    top += c.slice(from, f.at) + '\n';
    from = f.e;
  }
  top += c.slice(from);
  const glob = new Set(
    [...top.matchAll(/\b(?:const|var|override|alias|struct)\s*(?:<[^>]*>\s*)?(\w+)/g)].map((m) => m[1]),
  );
  let uid = 0;
  const flatten = (f, g, depth = 0) => {
    if (depth > 6) return null;
    let body = f.body;
    const T = lex(body);
    if (!T) return null;
    const edits = [];
    for (let i = 0; i < T.length - 1; i++) {
      const t = T[i];
      if (t.k !== 'i' || T[i + 1].s !== '(' || t.s === g || !F.has(t.s) || T[i - 1]?.s === '.') continue;
      if (!reach(t.s).has(g)) continue;
      const h = F.get(t.s);
      if (T[i - 1]?.s !== 'return' || h.ret !== f.ret || h.body.length > SMALL || !plain(h)) return null;
      const p = T[i + 1].a,
        q = close(body, p, '(', ')');
      if (q < 0) return null;
      const semi = body.indexOf(';', q);
      if (body.slice(q, semi).trim()) return null;
      const args = split(body.slice(p + 1, q - 1));
      if (args.length !== h.params.length) return null;
      const inner = flatten(h, g, depth + 1);
      if (inner == null) return null;
      const pre = `moc${++uid}_`,
        map = new Map(h.params.map((x) => [x[0], pre + x[0]]));
      for (const m of inner.matchAll(/\b(?:let|var|const)\s+(?:<[^>]*>\s*)?(\w+)/g)) map.set(m[1], pre + m[1]);
      for (const n of map.keys()) if (F.has(n) || glob.has(n)) return null;
      const ren = inner.replace(/(?<![.\w])[A-Za-z_]\w*/g, (n) => map.get(n) ?? n);
      edits.push([
        T[i - 1].a,
        semi + 1,
        `{ ${h.params.map((x, k) => `let ${pre + x[0]}: ${x[1]} = ${args[k]};`).join(' ')} ${ren} }`,
      ]);
    }
    for (const [a, b, s] of edits.reverse()) body = body.slice(0, a) + s + body.slice(b);
    return body;
  };
  const rewrite = (f, g) => {
    const G = F.get(g);
    if (!plain(G) || !plain(f)) return null;
    const body = flatten(f, g);
    if (body == null) return null;
    if (IMPURE.test(body)) return null;
    const T = lex(body);
    if (!T) return null;
    let root;
    try {
      root = parse(T);
    } catch {
      return null;
    }
    const text = (a, b) => (b > a ? body.slice(T[a].a, T[b - 1].b) : '');
    const hits = (a, b) => {
      let n = 0;
      for (let i = a; i < b; i++) if (T[i].s === g && T[i + 1]?.s === '(') n++;
      return n;
    };
    const dirty = (a, b) => {
      for (let i = a; i < b; i++) {
        const t = T[i];
        if (t.k !== 'i' || T[i - 1]?.s === '.') continue;
        if (priv.has(t.s)) return true;
        if (t.s !== g && T[i + 1]?.s === '(' && F.has(t.s) && stateful(t.s)) return true;
      }
      return false;
    };
    const returns = (s) =>
      s.k === 'block'
        ? s.list.some(returns)
        : s.k === 'if'
          ? !!s.other && returns(s.then) && returns(s.other)
          : s.k === 's' && T[s.a].s === 'return';
    let args;
    const callArgs = (a, b) => {
      if (T[a].s !== g || T[a + 1].s !== '(' || T[b - 1].s !== ')') return null;
      let d = 0;
      for (let i = a + 1; i < b; i++) {
        if (T[i].s === '(') d++;
        else if (T[i].s === ')' && !--d && i !== b - 1) return null;
      }
      const r = split(body.slice(T[a + 1].b, T[b - 1].a));
      return r.length === G.params.length ? r : null;
    };
    const set = (n) => G.params.map((p, k) => `moc_a${k} = ${args[k]};`).join(' ') + ` moc_k = ${n}u;`;
    let sites = 0;
    const raw = (L) => L.map((q) => text(q.a, q.b)).join('\n');
    const any = (L) => L.some((q) => hits(q.a, q.b));
    const end = (L) => (L.some(returns) ? raw(L) + '\n' : raw(L) + '\nreturn moc_r;\n');
    const cut = (list) => {
      let pre = '',
        post = '';
      for (let n = 0; n < list.length; n++) {
        const s = list[n],
          rest = list.slice(n + 1);
        if (!hits(s.a, s.b)) {
          if (dirty(s.a, s.b)) return null;
          const t = text(s.a, s.b) + '\n';
          pre += t;
          post += t;
          continue;
        }
        if (s.k === 's') {
          const e = s.b - 1;
          if (hits(s.a, s.b) !== 1 || dirty(s.a, e)) return null;
          if (T[s.a].s === 'return') {
            args = callArgs(s.a + 1, e);
            if (!args) return null;
            return { pre: pre + set(++sites) + '\n', post: 'return moc_r;\n' };
          }
          if (T[s.a].s !== 'let' && T[s.a].s !== 'var') return null;
          let eq = s.a;
          while (eq < e && T[eq].s !== '=') eq++;
          args = callArgs(eq + 1, e);
          if (!args) return null;
          return { pre: pre + set(++sites) + '\n', post: post + `${text(s.a, eq)} = moc_r;\n` + end(rest) };
        }
        if (s.k === 'block') {
          if (!returns(s)) return null;
          const r = cut(s.list);
          return r && { pre: pre + r.pre, post: post + r.post };
        }
        if (s.k !== 'if') return null;
        const r = fork(s, rest);
        return r && { pre: pre + r.pre, post: post + r.post };
      }
      return { pre: pre + 'return moc_r;\n', post: 'return moc_r;\n' };
    };
    const side = (L) => (any(L) ? cut(L) : { pre: end(L), post: null });
    const fork = (s, rest) => {
      if (hits(s.c0, s.c1) || dirty(s.c0, s.c1)) return null;
      const lo = sites + 1;
      const A = side(returns(s.then) ? s.then.list : [...s.then.list, ...rest]);
      if (!A) return null;
      const hi = sites;
      let B;
      if (!s.other) B = side(rest);
      else if (s.other.k === 'if')
        B = hits(s.other.a, s.other.b) ? fork(s.other, rest) : side(returns(s.other) ? [s.other] : [s.other, ...rest]);
      else B = side(returns(s.other) ? s.other.list : [...s.other.list, ...rest]);
      if (!B) return null;
      const pre = `if ${text(s.c0, s.c1)} {\n${A.pre}} else {\n${B.pre}}\n`;
      const test = lo === hi ? `moc_k == ${lo}u` : `moc_k >= ${lo}u && moc_k <= ${hi}u`;
      return { pre, post: !A.post ? B.post : !B.post ? A.post : `if (${test}) {\n${A.post}} else {\n${B.post}}\n` };
    };
    const first = root.list.findIndex((s) => hits(s.a, s.b));
    if (first < 0) return null;
    const r = cut(root.list.slice(first));
    if (r == null || sites < 2 || r.pre.length + r.post.length > 4 * body.length + 4000) return null;
    return `\nvar moc_k = 0u; var moc_r: ${G.ret}; ${G.params.map((p, k) => `var moc_a${k}: ${p[1]};`).join(' ')}\n${raw(root.list.slice(0, first))}\n${r.pre}moc_r = ${g}(${G.params.map((p, k) => `moc_a${k}`).join(', ')});\n${r.post}`;
  };
  const edits = [],
    merged = [];
  for (const f of F.values()) {
    if (f.ret !== OUT || f.body.length > SMALL) continue;
    const g = shared(f);
    if (!g) continue;
    const r = rewrite(f, g);
    if (!r) continue;
    edits.push([f.o + 1, f.e - 1, r]);
    merged.push(`${f.name}>${g}`);
  }
  if (!edits.length) return null;
  let code = src;
  for (const [a, b, s] of edits.sort((x, y) => y[0] - x[0])) code = code.slice(0, a) + s + code.slice(b);
  return { code, merged };
}
export function oneCallIn(src, config) {
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  if (pc.oneCall === false) return src;
  try {
    const r = oneCall(src);
    if (r) {
      globalThis.__oneCall = r.merged;
      return r.code;
    }
  } catch (e) {
    console.warn('one call: ' + e.message);
  }
  return src;
}
/*                                                                                           */
export function oneCallBuild(build, config) {
  return async (code) => {
    const m = oneCallIn(code, config);
    return (m !== code && (await build(m))) || build(code);
  };
}
