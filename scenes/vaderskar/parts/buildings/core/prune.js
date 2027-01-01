const U = undefined;
const fr = Math.fround;
class R {
  constructor(lo, hi) {
    this.lo = lo;
    this.hi = hi;
  }
}
export const range = (lo, hi) => (lo === hi ? lo : lo <= hi ? new R(lo, hi) : U);
const lo = (v) => (typeof v === 'number' ? v : v.lo),
  hi = (v) => (typeof v === 'number' ? v : v.hi);
const eps = (x) => Math.abs(x) * 4e-6 + 1e-7;

const fz = (a, b = a) =>
  Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) < 1e30 && Math.abs(b) < 1e30
    ? new R(a - eps(a), b + eps(b))
    : U;

const TOK =
  /\s*(?:(0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fiuh]?)|([A-Za-z_]\w*)|(&&|\|\||==|!=|<=|>=|->|<<=|>>=|<<|>>|\+\+|--|[-+*/%&|^]=|[-+*/%&|^!~<>=(){}\[\],;:.@]))/y;
const isId0 = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 95;
const isDig = (c) => c >= 48 && c <= 57;
const SINGLE = new Set([...'(){}[],;:@'].map((c) => c.charCodeAt(0)));
function tokens(s) {
  s = s.trimEnd();
  const T = [],
    A = [],
    E = [];
  let at = 0;
  while (at < s.length) {
    let c = s.charCodeAt(at);
    while (c === 32 || c === 10 || c === 9 || c === 13) c = s.charCodeAt(++at);
    if (isId0(c)) {
      let e = at + 1;
      for (c = s.charCodeAt(e); isId0(c) || isDig(c); c = s.charCodeAt(++e));
      T.push(s.slice(at, e));
      A.push(at);
      E.push((at = e));
      continue;
    }
    if (SINGLE.has(c)) {
      T.push(s[at]);
      A.push(at);
      E.push(++at);
      continue;
    }
    TOK.lastIndex = at;
    const m = TOK.exec(s);
    if (!m) throw new Error('prune: syntax at ' + s.slice(at, at + 40));
    at = TOK.lastIndex;
    const v = m[1] || m[2] || m[3];
    T.push(v);
    A.push(TOK.lastIndex - v.length);
    E.push(TOK.lastIndex);
  }
  T.push('');
  A.push(s.length);
  E.push(s.length);
  return { T, A, E };
}
export const blank = (c) =>
  c.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[1] === '/' ? ' '.repeat(m.length) : m.replace(/[^\n]/g, ' ')));

const isVec = (t) => typeof t === 'string' && t.length === 2 && t[0] >= '2' && t[0] <= '4';
const sc = (t) => (isVec(t) ? t[1] : t);
const isInt = (t) => t === 'i' || t === 'u' || t === 'a';
const isFl = (t) => t === 'f' || t === 'c';
const conc = (t) =>
  t === 'a' ? 'i' : t === 'c' ? 'f' : isVec(t) && (t[1] === 'a' || t[1] === 'c') ? t[0] + conc(t[1]) : t;
const joinT = (a, b) => {
  let s = sc(a),
    q = sc(b),
    r;
  if (s === q) r = s;
  else if (s === 'a') r = q;
  else if (q === 'a') r = s;
  else if (s === 'c') r = q;
  else if (q === 'c') r = s;
  else r = '?';
  if (a === '?' || b === '?' || typeof a !== 'string' || typeof b !== 'string' || r.length !== 1) return '?';
  return isVec(a) ? a[0] + r : isVec(b) ? b[0] + r : r;
};
const COMP = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };

function join(a, b) {
  if (a === b) return a;
  if (a === U || b === U) return U;
  const ta = typeof a,
    tb = typeof b;
  if (ta === 'number' && tb === 'number') return new R(Math.min(a, b), Math.max(a, b));
  if (ta === 'boolean' || tb === 'boolean') return U;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return U;
    const o = a.slice();
    let any = false;
    for (let i = 0; i < a.length; i++) {
      const v = join(a[i], b[i]);
      o[i] = v;
      if (v !== U) any = true;
    }
    return any ? o : U;
  }
  if (a.lazy || b.lazy) return U;
  if (ta === 'number' || a instanceof R)
    return tb === 'number' || b instanceof R ? new R(Math.min(lo(a), lo(b)), Math.max(hi(a), hi(b))) : U;
  return U;
}
const exact = (v) => typeof v === 'number';
const field = (v, i) => (v === U ? U : v.lazy ? v.lazy(i) : v[i]);

export function parse(src0) {
  const src = blank(src0),
    { T, A, E } = tokens(src);
  let p = 0;
  const M = {
    src: src0,
    structs: new Map(),
    consts: new Map(),
    privs: new Map(),
    binds: new Map(),
    fns: new Map(),
    nodes: [],
  };
  const err = (m) => {
    throw new Error(`prune: ${m} near "${src.slice(A[p], A[p] + 60)}"`);
  };
  const is = (v) => T[p] === v;
  const eat = (v) => {
    if (T[p] !== v) err('expected ' + v);
    p++;
  };
  const id = () => {
    const v = T[p++];
    if (!isId0(v.charCodeAt(0))) err('expected name');
    return v;
  };
  const skipBal = (o, c) => {
    let d = 0;
    do {
      if (T[p] === o) d++;
      else if (T[p] === c) d--;
      else if (T[p] === '') err('unbalanced');
      p++;
    } while (d);
  };
  const attrs = () => {
    while (is('@')) {
      p += 2;
      if (is('(')) skipBal('(', ')');
    }
  };
  const targs = () => {
    eat('<');
    const out = [];
    let d = 1,
      cur = '';
    while (d) {
      const v = T[p++];
      if (v === '') err('type');
      if (v === '<') d++;
      else if (v === '>') {
        if (!--d) break;
      } else if (v === '>>') {
        if (d <= 2) {
          cur += '>';
          T[--p] = '>';
          continue;
        }
        d -= 2;
      }
      if (v === ',' && d === 1) {
        out.push(cur);
        cur = '';
      } else cur += v;
    }
    if (cur) out.push(cur);
    return out;
  };
  const typeOf = (s) => {
    if (s === 'f32') return 'f';
    if (s === 'i32') return 'i';
    if (s === 'u32') return 'u';
    if (s === 'bool') return 'b';
    let m = /^vec([234])(?:([fiu])|<(f32|i32|u32|bool)>)$/.exec(s);
    if (m) return m[1] + (m[2] || m[3][0]);
    m = /^array<(.+?)(?:,(\w+))?>$/.exec(s);
    if (m) return { arr: typeOf(m[1]), n: m[2] };
    m = /^ptr<\w+,(.+?)(?:,\w+)?>$/.exec(s);
    if (m) return { ptr: typeOf(m[1]) };
    if (/^(mat|texture|sampler|atomic|f16|vec)/.test(s)) return '?';
    return s;
  };
  const type = () => {
    let s = id();
    if (is('<')) s += '<' + targs().join(',') + '>';
    return typeOf(s);
  };
  const LV = [
    ['||'],
    ['&&'],
    ['==', '!=', '<', '<=', '>', '>='],
    ['|'],
    ['^'],
    ['&'],
    ['<<', '>>'],
    ['+', '-'],
    ['*', '/', '%'],
  ];
  const level = new Map(LV.flatMap((ops, l) => ops.map((o) => [o, l])));
  const expr = (l = 0) => {
    let e = unary(),
      k;
    while ((k = level.get(T[p])) >= l) {
      const op = T[p++];
      e = { k: 'bin', op, l: e, r: expr(k + 1), a: e.a, e: 0 };
      e.e = e.r.e;
    }
    return e;
  };
  const unary = () => {
    const a = A[p];
    if (is('!') || is('-') || is('~') || is('&') || is('*')) {
      const op = T[p++];
      const x = unary();
      return { k: 'un', op, x, a, e: x.e };
    }
    if (is('&&')) {
      p++;
      const x = unary();
      return { k: 'un', op: '&', x, a, e: x.e };
    }
    return postfix();
  };
  const args = () => {
    eat('(');
    const L = [];
    while (!is(')')) {
      L.push(expr());
      if (!is(')')) eat(',');
    }
    p++;
    return L;
  };
  const postfix = () => {
    let e = primary();
    for (;;) {
      if (is('.')) {
        p++;
        e = { k: 'mem', x: e, f: id(), a: e.a, e: E[p - 1] };
      } else if (is('[')) {
        p++;
        const i = expr();
        eat(']');
        e = { k: 'idx', x: e, i, a: e.a, e: E[p - 1] };
      } else return e;
    }
  };
  const primary = () => {
    const v = T[p],
      a = A[p];
    const c0 = v.charCodeAt(0);
    if (isDig(c0) || c0 === 46) {
      p++;
      const last = v[v.length - 1];
      let t, n;
      if (/^0[xX]/.test(v)) {
        n = parseInt(v.replace(/[iu]$/, ''), 16);
        t = last === 'u' ? 'u' : last === 'i' ? 'i' : 'a';
      } else {
        n = parseFloat(v);
        t = last === 'u' ? 'u' : last === 'i' ? 'i' : last === 'f' || last === 'h' ? 'f' : /[.eE]/.test(v) ? 'c' : 'a';
        if (isFl(t)) n = fr(n);
      }
      return { k: 'lit', t, v: n, a, e: E[p - 1] };
    }
    if (v === '(') {
      p++;
      const e = expr();
      eat(')');
      return { ...e, a, e: E[p - 1] };
    }
    const n = id();
    if (n === 'true' || n === 'false') return { k: 'lit', t: 'b', v: n === 'true', a, e: E[p - 1] };
    if (is('<') && (n === 'bitcast' || n === 'array' || /^vec[234]$/.test(n) || /^mat\dx\d$/.test(n))) {
      const ta = targs();
      const L = args();
      return n === 'bitcast'
        ? { k: 'call', n: 'bitcast', tt: typeOf(ta[0]), args: L, a, e: E[p - 1] }
        : { k: 'call', n, tt: typeOf(n + '<' + ta.join(',') + '>'), args: L, a, e: E[p - 1] };
    }
    if (is('(')) {
      const L = args();
      return { k: 'call', n, args: L, a, e: E[p - 1] };
    }
    return { k: 'id', n, a, e: E[p - 1] };
  };
  const node = (o, a) => {
    o.a = a;
    o.e = E[p - 1];
    o.id = M.nodes.length;
    M.nodes.push(o);
    return o;
  };
  const block = () => {
    attrs();
    const a = A[p];
    eat('{');
    const L = [];
    while (!is('}')) {
      if (is('')) err('end');
      if (is(';')) {
        p++;
        continue;
      }
      L.push(stmt());
    }
    p++;
    return node({ k: 'blk', L }, a);
  };
  const simple = () => {
    const a = A[p];
    if (is('let') || is('var') || is('const')) {
      const kw = T[p++];
      if (is('<')) targs();
      const n = id();
      let t = null,
        x = null;
      if (is(':')) {
        p++;
        t = type();
      }
      if (is('=')) {
        p++;
        x = expr();
      }
      return node({ k: 'let', n, t, x, mut: kw === 'var' }, a);
    }
    const x = expr();
    if (is('++') || is('--')) {
      const op = T[p++][0];
      return node({ k: 'asg', x, op, v: { k: 'lit', t: 'a', v: 1, a, e: a } }, a);
    }
    if (T[p].endsWith('=') && T[p] !== '==') {
      const op = T[p++].slice(0, -1);
      return node({ k: 'asg', x, op, v: expr() }, a);
    }
    return node({ k: 'exp', x }, a);
  };
  const stmt = () => {
    attrs();
    const a = A[p];
    switch (T[p]) {
      case '{':
        return block();
      case 'return': {
        p++;
        const x = is(';') ? null : expr();
        eat(';');
        return node({ k: 'ret', x }, a);
      }
      case 'break':
        p++;
        eat(';');
        return node({ k: 'brk' }, a);
      case 'continue':
        p++;
        eat(';');
        return node({ k: 'cnt' }, a);
      case 'discard':
        p++;
        eat(';');
        return node({ k: 'dis' }, a);
      case 'const_assert':
        while (!is(';')) p++;
        p++;
        return node({ k: 'nop' }, a);
      case 'if': {
        p++;
        const c = expr(),
          y = block();
        let n = null;
        if (is('else')) {
          p++;
          n = is('if') ? stmt() : block();
        }
        return node({ k: 'if', c, y, n }, a);
      }
      case 'for': {
        p++;
        eat('(');
        const i = is(';') ? null : simple();
        eat(';');
        const c = is(';') ? null : expr();
        eat(';');
        const u = is(')') ? null : simple();
        eat(')');
        return node({ k: 'loop', i, c, u, b: block() }, a);
      }
      case 'while': {
        p++;
        const c = expr();
        return node({ k: 'loop', c, b: block() }, a);
      }
      case 'loop': {
        p++;
        attrs();
        eat('{');
        const L = [];
        const b0 = A[p - 1];
        while (!is('}')) {
          if (is('continuing')) {
            p++;
            const b = block0();
            L.push(...b);
            break;
          }
          L.push(stmt());
        }
        p++;
        return node({ k: 'loop', b: node({ k: 'blk', L }, b0) }, a);
      }
      case 'switch': {
        p++;
        const x = expr();
        attrs();
        eat('{');
        const C = [];
        while (!is('}')) {
          const ca = A[p],
            keys = [];
          let d = false;
          if (is('default')) {
            p++;
            d = true;
          } else {
            eat('case');
            for (;;) {
              if (is('default')) {
                p++;
                d = true;
              } else keys.push(expr());
              if (!is(',')) break;
              p++;
              if (is('{') || is(':')) break;
            }
          }
          if (is(':')) p++;
          const b = block();
          C.push(node({ k: 'case', keys, d, b }, ca));
        }
        p++;
        return node({ k: 'sw', x, C }, a);
      }
      default: {
        const s = simple();
        eat(';');
        s.e = E[p - 1];
        return s;
      }
    }
  };
  const block0 = () => {
    eat('{');
    const L = [];
    while (!is('}')) {
      if (is('break') && T[p + 1] === 'if') {
        p += 2;
        const c = expr();
        eat(';');
        L.push(node({ k: 'exp', x: c }, A[p]));
      } else L.push(stmt());
    }
    p++;
    return L;
  };
  while (T[p] !== '') {
    attrs();
    const v = T[p];
    if (v === ';') {
      p++;
      continue;
    }
    if (v === 'enable' || v === 'requires' || v === 'diagnostic' || v === 'const_assert') {
      while (!is(';')) p++;
      p++;
      continue;
    }
    if (v === 'alias') {
      p++;
      const n = id();
      eat('=');
      M.structs.set(n, { alias: type() });
      eat(';');
      continue;
    }
    if (v === 'struct') {
      p++;
      const n = id();
      eat('{');
      const F = [];
      while (!is('}')) {
        attrs();
        const f = id();
        eat(':');
        F.push([f, type()]);
        if (!is('}')) eat(',');
      }
      p++;
      M.structs.set(n, { F, ix: Object.fromEntries(F.map((f, i) => [f[0], i])) });
      continue;
    }
    if (v === 'const' || v === 'override') {
      p++;
      const n = id();
      let t = null,
        x = null;
      if (is(':')) {
        p++;
        t = type();
      }
      if (is('=')) {
        p++;
        x = expr();
      }
      eat(';');
      M.consts.set(n, { t, x: v === 'override' ? null : x });
      continue;
    }
    if (v === 'var') {
      p++;
      const sp = is('<') ? targs() : [];
      const n = id();
      let t = null,
        x = null;
      if (is(':')) {
        p++;
        t = type();
      }
      if (is('=')) {
        p++;
        x = expr();
      }
      eat(';');
      if (sp[0] === 'private') M.privs.set(n, { t, x, i: M.privs.size });
      else M.binds.set(n, { t, sp });
      continue;
    }
    if (v === 'fn') {
      const a = A[p];
      p++;
      const n = id();
      eat('(');
      const P = [];
      while (!is(')')) {
        attrs();
        const q = id();
        eat(':');
        P.push([q, type()]);
        if (!is(')')) eat(',');
      }
      p++;
      let r = null;
      if (is('->')) {
        p++;
        attrs();
        r = type();
      }
      const b = block();
      M.fns.set(n, { n, P, r, b, a, e: b.e });
      continue;
    }
    err('top level');
  }
  return M;
}

const wrap = (t, v) => (t === 'u' ? v >>> 0 : t === 'i' ? v | 0 : v);
function arith(op, t, a, b) {
  if (a === U || b === U) return U;
  if (isInt(t)) {
    if (!exact(a) || !exact(b)) return U;
    switch (op) {
      case '+':
        return wrap(t, a + b);
      case '-':
        return wrap(t, a - b);
      case '*':
        return wrap(t, Math.imul(a, b));
      case '/':
        return b === 0 ? U : wrap(t, Math.trunc(a / b));
      case '%':
        return b === 0 ? U : wrap(t, a % b);
      case '&':
        return wrap(t, a & b);
      case '|':
        return wrap(t, a | b);
      case '^':
        return wrap(t, a ^ b);
      case '<<':
        return wrap(t, a << (b & 31));
      case '>>':
        return t === 'u' ? a >>> (b & 31) : a >> (b & 31);
    }
    return U;
  }
  if (t === 'b') return op === '&' ? a && b : op === '|' ? a || b : U;
  if (!isFl(t)) return U;
  const al = lo(a),
    ah = hi(a),
    bl = lo(b),
    bh = hi(b);
  switch (op) {
    case '+': {
      const e = 2e-6 * (Math.max(Math.abs(al), Math.abs(ah)) + Math.max(Math.abs(bl), Math.abs(bh)));
      return fz(al + bl - e, ah + bh + e);
    }
    case '-': {
      const e = 2e-6 * (Math.max(Math.abs(al), Math.abs(ah)) + Math.max(Math.abs(bl), Math.abs(bh)));
      return fz(al - bh - e, ah - bl + e);
    }
    case '*': {
      const p = al * bl,
        q = al * bh,
        r = ah * bl,
        s = ah * bh;
      return fz(Math.min(Math.min(p, q), Math.min(r, s)), Math.max(Math.max(p, q), Math.max(r, s)));
    }
    case '/': {
      if (bl <= 0 && bh >= 0) return U;
      const p = al / bl,
        q = al / bh,
        r = ah / bl,
        s = ah / bh;
      return fz(Math.min(Math.min(p, q), Math.min(r, s)), Math.max(Math.max(p, q), Math.max(r, s)));
    }
  }
  return U;
}
const mag = (a, b) => Math.max(Math.abs(a), Math.abs(b));
const FARITH = {
  '+': (a, b) => {
    if (a === U || b === U) return U;
    const al = lo(a),
      ah = hi(a),
      bl = lo(b),
      bh = hi(b),
      e = 2e-6 * (mag(al, ah) + mag(bl, bh));
    return fz(al + bl - e, ah + bh + e);
  },
  '-': (a, b) => {
    if (a === U || b === U) return U;
    const al = lo(a),
      ah = hi(a),
      bl = lo(b),
      bh = hi(b),
      e = 2e-6 * (mag(al, ah) + mag(bl, bh));
    return fz(al - bh - e, ah - bl + e);
  },
  '*': (a, b) => {
    if (a === U || b === U) return U;
    const al = lo(a),
      ah = hi(a),
      bl = lo(b),
      bh = hi(b),
      p = al * bl,
      q = al * bh,
      r = ah * bl,
      s = ah * bh;
    return fz(Math.min(Math.min(p, q), Math.min(r, s)), Math.max(Math.max(p, q), Math.max(r, s)));
  },
};
function cmp(op, t, a, b) {
  if (a === U || b === U) return U;
  if (t === 'b') return op === '==' ? a === b : op === '!=' ? a !== b : U;
  const al = lo(a),
    ah = hi(a),
    bl = lo(b),
    bh = hi(b),
    same = al === ah && bl === bh && al === bl;
  switch (op) {
    case '<':
      return ah < bl ? true : al >= bh ? false : U;
    case '<=':
      return ah <= bl ? true : al > bh ? false : U;
    case '>':
      return al > bh ? true : ah <= bl ? false : U;
    case '>=':
      return al >= bh ? true : ah < bl ? false : U;
    case '==':
      return same ? true : ah < bl || al > bh ? false : U;
    case '!=':
      return same ? false : ah < bl || al > bh ? true : U;
  }
}
const map1 = (a, f) => (a === U ? U : Array.isArray(a) ? a.map(f) : f(a));
const map2 = (a, b, f) => {
  if (a === U || b === U) return U;
  const A = Array.isArray(a),
    B = Array.isArray(b);
  if (!A && !B) return f(a, b);
  const n = A ? a.length : b.length,
    o = [];
  for (let i = 0; i < n; i++) o.push(f(A ? a[i] : a, B ? b[i] : b));
  return o;
};
const map3 = (a, b, c, f) => {
  if (a === U || b === U || c === U) return U;
  const V = [a, b, c].find(Array.isArray);
  if (!V) return f(a, b, c);
  const g = (v, i) => (Array.isArray(v) ? v[i] : v);
  return V.map((_, i) => g3(g(a, i), g(b, i), g(c, i), f));
};
const g3 = (a, b, c, f) => (a === U || b === U || c === U ? U : f(a, b, c));
const mono = (f) => (a) => (a === U ? U : range(f(lo(a)), f(hi(a))));
const monoF = (f) => (a) => (a === U ? U : fz(f(lo(a)), f(hi(a))));
const even = (x) => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r;
};
const smin = (a, b) => (a === U || b === U ? U : range(Math.min(lo(a), lo(b)), Math.min(hi(a), hi(b))));
const smax = (a, b) => (a === U || b === U ? U : range(Math.max(lo(a), lo(b)), Math.max(hi(a), hi(b))));
const toInt = (t) => (a) => {
  if (a === U) return U;
  if (typeof a === 'boolean') return a ? 1 : 0;
  const c = (x) =>
    t === 'u'
      ? Math.max(0, Math.min(4294967295, Math.trunc(x)))
      : Math.max(-2147483648, Math.min(2147483647, Math.trunc(x)));
  const x = c(lo(a)),
    y = c(hi(a));
  return x === y ? x : U;
};
const toF = (a) => (a === U ? U : typeof a === 'boolean' ? (a ? 1 : 0) : a);

const RET = 1,
  BRK = 2,
  CNT = 3,
  NOARGS = [],
  none = () => U;

const solid = (v) => !Array.isArray(v) || (v.some((x) => x !== U) && v.every(solid));

export function machine(M, env = {}) {
  const N = M.nodes.length,
    hit = new Uint8Array(N),
    tk = new Uint8Array(N);
  const G0 = new Array(M.privs.size).fill(U);
  const st = { G: G0.slice(), hit, tk },
    reach = new Int32Array(N),
    spans = [];
  const skip = env.skip || new Set();
  const resolve = (t) => {
    const s = typeof t === 'string' && M.structs.get(t);
    return s && s.alias ? resolve(s.alias) : t;
  };
  const zero = (t) => {
    t = resolve(t);
    if (t === 'b') return false;
    if (t === 'f' || t === 'i' || t === 'u') return 0;
    if (isVec(t)) return new Array(+t[0]).fill(t[1] === 'b' ? false : 0);
    const s = M.structs.get(t);
    if (s && s.F) return s.F.map((f) => zero(f[1]));
    return U;
  };
  const walk = (n, f) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (let i = 0; i < n.length; i++) walk(n[i], f);
      return;
    }
    f(n);
    switch (n.k) {
      case 'blk':
        walk(n.L, f);
        break;
      case 'let':
      case 'exp':
      case 'ret':
      case 'mem':
      case 'un':
        walk(n.x, f);
        break;
      case 'asg':
        walk(n.x, f);
        walk(n.v, f);
        break;
      case 'if':
        walk(n.c, f);
        walk(n.y, f);
        walk(n.n, f);
        break;
      case 'loop':
        walk(n.c, f);
        walk(n.i, f);
        walk(n.u, f);
        walk(n.b, f);
        break;
      case 'sw':
        walk(n.x, f);
        walk(n.C, f);
        break;
      case 'case':
        walk(n.b, f);
        walk(n.keys, f);
        break;
      case 'bin':
        walk(n.l, f);
        walk(n.r, f);
        break;
      case 'idx':
        walk(n.x, f);
        walk(n.i, f);
        break;
      case 'call':
        walk(n.args, f);
        break;
    }
  };
  const rootOf = (x) => {
    while (x.k === 'mem' || x.k === 'idx' || (x.k === 'un' && x.op === '*')) x = x.x;
    return x.k === 'id' ? x.n : null;
  };
  for (const F of M.fns.values()) {
    F.w = new Set();
    F.calls = new Set();
    F.rd = new Set();
    F.size = F.e - F.a;
    F.dis = false;
    walk(F.b, (n) => {
      if (n.k === 'asg' || (n.k === 'un' && n.op === '&')) {
        const r = rootOf(n.x);
        if (M.privs.has(r)) F.w.add(M.privs.get(r).i);
      }
      if (n.k === 'call' && M.fns.has(n.n)) F.calls.add(n.n);
      if (n.k === 'id' && M.privs.has(n.n)) F.rd.add(M.privs.get(n.n).i);
      if (n.k === 'dis') F.dis = true;
    });
  }
  for (let ch = true; ch;) {
    ch = false;
    for (const F of M.fns.values())
      for (const c of F.calls) {
        const H = M.fns.get(c);
        for (const w of H.w)
          if (!F.w.has(w)) {
            F.w.add(w);
            ch = true;
          }
        for (const w of H.rd)
          if (!F.rd.has(w)) {
            F.rd.add(w);
            ch = true;
          }
        if (H.dis && !F.dis) {
          F.dis = true;
          ch = true;
        }
      }
  }
  const constOf = (n) => {
    const c = M.consts.get(n);
    if (c.done) return c;
    c.done = true;
    c.v = U;
    if (c.x) {
      const e = ex(c.x, { sc: new Map(), n: 0 });
      c.T = resolve(c.t) || e.t;
      c.v = e.f([]);
    } else c.T = resolve(c.t) || '?';
    return c;
  };
  for (const P of M.privs.values()) {
    if (P.x) {
      const e = ex(P.x, { sc: new Map(), n: 0 });
      P.t = resolve(P.t) || conc(e.t);
      G0[P.i] = e.f([]);
    } else {
      P.t = resolve(P.t);
      G0[P.i] = zero(P.t);
    }
  }
  const K = (t, f) => ({ t, f });
  const unk = (t, deps = []) => {
    const D = deps.filter((d) => d.fx).map((d) => d.f);
    return D.length
      ? {
          t,
          fx: true,
          f:
            D.length === 1
              ? (L) => {
                  D[0](L);
                  return U;
                }
              : (L) => {
                  for (let i = 0; i < D.length; i++) D[i](L);
                  return U;
                },
        }
      : { t, f: none, u: true };
  };
  const fixed = (e, deps) => {
    if (e.fx || e.u || e.c || e.ref || !deps.every((d) => d.c)) return e;
    let v;
    try {
      v = e.f(NOARGS);
    } catch {
      return e;
    }
    return v === U ? unk(e.t) : solid(v) ? { t: e.t, f: () => v, c: true } : e;
  };
  function call(n, C) {
    const A = n.args.map((a) => ex(a, C));
    const e = call0(n, C, A);
    return M.fns.has(n.n) || !A.length ? e : fixed(e, A);
  }
  function call0(n, C, A) {
    const fx = A.some((a) => a.fx),
      fs = A.map((a) => a.f);
    const mk = (t, f) => ({ t, fx, f });
    const name = n.n;
    const F = M.fns.get(name);
    if (F) {
      const t = resolve(F.r) || '?';
      if (skip.has(name))
        return {
          t,
          fx: true,
          f: (L) => {
            for (const f of fs) f(L);
            for (const w of F.w) st.G[w] = U;
            return U;
          },
        };
      if (!F.run) compile(F);
      const nA = fs.length,
        frame = F.frame;
      return {
        t,
        fx: true,
        f: (L) => {
          const V = frame.slice();
          for (let i = 0; i < nA; i++) V[i] = fs[i](L);
          return invoke(F, V);
        },
      };
    }
    const S = M.structs.get(name);
    if (S && S.F) return mk(name, (L) => (fs.length ? fs.map((f) => f(L)) : zero(name)));
    if (name === 'f32' || name === 'i32' || name === 'u32' || name === 'bool') {
      const t = name[0],
        f = fs[0];
      if (!f) return K(t, () => zero(t));
      if (t === 'b')
        return mk(t, (L) => {
          const v = f(L);
          return v === U ? U : typeof v === 'boolean' ? v : cmp('!=', 'f', v, 0);
        });
      if (t === 'f') return mk(t, (L) => toF(f(L)));
      const c = toInt(t),
        from = sc(A[0].t);
      return mk(t, (L) => {
        const v = f(L);
        return isInt(from) && exact(v) ? wrap(t, v) : c(v);
      });
    }
    const vm = /^vec([234])([fiu]?)$/.exec(name);
    if (vm) {
      const k = +vm[1];
      let s = vm[2] || (n.tt ? n.tt[1] : A.length ? sc(A[0].t) : 'a');
      if (!vm[2] && !n.tt) for (const a of A) s = sc(joinT(s, sc(a.t)));
      if (s.length !== 1 || s === '?') return unk('?', A);
      const t = k + s,
        cv = s === 'f' ? toF : s === 'b' ? (v) => v : isInt(s) ? toInt(s) : (v) => v;
      const conv = A.map((a) =>
        sc(a.t) === s || sc(a.t) === 'a' || (sc(a.t) === 'c' && s === 'f')
          ? null
          : isInt(sc(a.t)) && isInt(s)
            ? (v) => (exact(v) ? wrap(s, v) : U)
            : cv,
      );
      if (!A.length) return K(t, () => zero(conc(t)));
      if (A.length === 1) {
        const f = fs[0],
          c = conv[0];
        if (A[0].u) return unk(t);
        return mk(t, (L) => {
          let v = f(L);
          if (v === U) return U;
          if (c) v = map1(v, c);
          return Array.isArray(v) ? v : new Array(k).fill(v);
        });
      }
      if (A.every((a) => a.u)) return unk(t);
      const wd = A.map((a) => (isVec(a.t) ? +a.t[0] : a.t === '?' ? -1 : 0)),
        nA = fs.length;
      return mk(t, (L) => {
        const o = [];
        let any = false;
        for (let i = 0; i < nA; i++) {
          let v = fs[i](L);
          if (conv[i] && v !== U) v = map1(v, conv[i]);
          if (v !== U) any = true;
          const w = wd[i];
          if (w > 0) for (let j = 0; j < w; j++) o.push(v === U ? U : v[j]);
          else if (w < 0) return U;
          else o.push(v);
        }
        return any && o.length === k ? o : U;
      });
    }
    const t0 = A.length ? A[0].t : '?',
      s0 = sc(t0);
    const one = (f, fi) => {
      const g = isInt(s0) ? fi : isFl(s0) ? f : null;
      if (!g || A[0].u) return unk(t0, A);
      const a = fs[0];
      return mk(t0, (L) => map1(a(L), g));
    };
    const int1 = (f) => (v) => (exact(v) ? wrap(s0, f(v)) : U);
    const tj = A.length > 1 ? joinT(A[0].t, A[1].t) : t0,
      sj = sc(tj);
    switch (name) {
      case 'abs':
        return one(
          (v) =>
            v === U ? U : lo(v) >= 0 ? v : hi(v) <= 0 ? range(-hi(v), -lo(v)) : range(0, Math.max(-lo(v), hi(v))),
          int1(Math.abs),
        );
      case 'floor':
        return one(mono(Math.floor));
      case 'ceil':
        return one(mono(Math.ceil));
      case 'round':
        return one(mono(even));
      case 'trunc':
        return one(mono(Math.trunc));
      case 'saturate':
        return one(mono((x) => Math.min(Math.max(x, 0), 1)));
      case 'sqrt':
        return one((v) => (v === U || lo(v) < 0 ? U : fz(Math.sqrt(lo(v)), Math.sqrt(hi(v)))));
      case 'exp':
        return one(monoF(Math.exp));
      case 'fract':
        return one((v) => {
          if (v === U) return U;
          const a = lo(v),
            b = hi(v);
          if (Math.floor(a) !== Math.floor(b)) return new R(0, 1);
          const r = fz(a - Math.floor(a), b - Math.floor(b));
          return r && r.lo >= 0 && r.hi < 1 ? r : new R(0, 1);
        });
      case 'sign':
        return one(mono(Math.sign), int1(Math.sign));
      case 'min':
      case 'max': {
        const g = name === 'min' ? smin : smax,
          a = fs[0],
          b = fs[1];
        if (tj === '?' || A[0].u || A[1].u) return unk(tj === '?' ? t0 : tj, A);
        return mk(tj, (L) => {
          const x = a(L),
            y = b(L);
          return map2(x, y, g);
        });
      }
      case 'clamp': {
        const t = joinT(tj, A[2].t);
        if (t === '?') return unk(t0, A);
        if (A[0].u || A[1].u || A[2].u) return unk(t, A);
        return mk(t, (L) => {
          const x = fs[0](L),
            y = fs[1](L),
            z = fs[2](L);
          return map3(x, y, z, (p, q, r) => smin(smax(p, q), r));
        });
      }
      case 'step':
        if (A[0].u || A[1].u) return unk(tj, A);
        return mk(tj, (L) => {
          const x = fs[0](L),
            y = fs[1](L);
          return map2(x, y, (e, v) => {
            const c = cmp('<', 'f', v, e);
            return c === U ? new R(0, 1) : c ? 0 : 1;
          });
        });
      case 'smoothstep':
        if (isVec(tj) || A[0].u || A[1].u) return unk(tj, A);
        return mk(tj, (L) => {
          const x = fs[0](L),
            y = fs[1](L),
            z = fs[2](L);
          if (isVec(tj)) return U;
          if (x === U || y === U || hi(x) >= lo(y)) return U;
          if (z === U) return new R(0, 1);
          return hi(z) <= lo(x) ? 0 : lo(z) >= hi(y) ? 1 : new R(0, 1);
        });
      case 'mix':
        if (A[0].u || A[1].u || A[2].u) return unk(tj, A);
        return mk(tj, (L) => {
          const x = fs[0](L),
            y = fs[1](L),
            z = fs[2](L);
          if (z === U) return U;
          return map3(x, y, z, (p, q, r) => {
            if (r === 0) return p;
            if (r === 1) return q;
            if (lo(r) < 0 || hi(r) > 1) return U;
            const a = arith('+', 'f', p, arith('*', 'f', arith('-', 'f', q, p), lo(r))),
              b = arith('+', 'f', p, arith('*', 'f', arith('-', 'f', q, p), hi(r)));
            return join(a, b);
          });
        });
      case 'select': {
        const t = tj === '?' ? (t0 === 'a' || t0 === 'c' ? A[1].t : t0) : tj,
          c = fs[2];
        if (isVec(A[2].t)) return unk(t, A);
        return mk(t, (L) => {
          const x = fs[0](L),
            y = fs[1](L),
            z = c(L);
          return z === true ? y : z === false ? x : join(x, y);
        });
      }
      case 'dot':
        if (A[0].u || A[1].u || !isFl(s0)) return unk('f', A);
        return mk('f', (L) => {
          const x = fs[0](L),
            y = fs[1](L);
          if (!Array.isArray(x) || !Array.isArray(y) || !isFl(s0)) return U;
          let a = 0,
            b = 0,
            m = 0;
          for (let i = 0; i < x.length; i++) {
            const q = arith('*', 'f', x[i], y[i]);
            if (q === U) return U;
            a += q.lo;
            b += q.hi;
            m += Math.max(Math.abs(q.lo), Math.abs(q.hi));
          }
          return fz(a - m * 4e-6, b + m * 4e-6);
        });
      case 'all':
      case 'any':
        return mk('b', (L) => {
          const x = fs[0](L);
          if (!Array.isArray(x)) return U;
          const d = name === 'any';
          if (x.includes(d)) return d;
          return x.includes(U) ? U : !d;
        });
      case 'length':
      case 'distance':
        return unk('f', A);
      case 'cross':
      case 'normalize':
      case 'reflect':
      case 'refract':
      case 'pow':
      case 'sin':
      case 'cos':
      case 'tan':
      case 'asin':
      case 'acos':
      case 'atan':
      case 'atan2':
      case 'tanh':
      case 'log':
      case 'log2':
      case 'exp2':
      case 'inverseSqrt':
      case 'dpdx':
      case 'dpdy':
      case 'fwidth':
      case 'dpdxFine':
      case 'dpdyFine':
      case 'dpdxCoarse':
      case 'dpdyCoarse':
      case 'fma':
      case 'degrees':
      case 'radians':
      case 'faceForward':
        return unk(name === 'atan2' || name === 'pow' ? tj : t0, A);
      case 'bitcast':
        return unk(n.tt, A);
      case 'textureSample':
      case 'textureSampleLevel':
      case 'textureSampleGrad':
      case 'textureSampleBias':
      case 'textureLoad':
      case 'textureGather':
        return unk('4f', A);
      case 'textureSampleCompare':
      case 'textureSampleCompareLevel':
        return unk('f', A);
      case 'array':
        return unk(n.tt || '?', A);
    }
    return unk('?', A);
  }
  const hasW = (n) => {
    let w = false;
    walk(n, (q) => {
      if (q.k === 'call' && M.fns.get(q.n)?.w.size) w = true;
    });
    return w;
  };
  function ex(n, C) {
    if (n.k === 'mem' || n.k === 'un') {
      const x = ex(n.x, C);
      return fixed(ex0(n, C, x), [x]);
    }
    return ex0(n, C);
  }
  function ex0(n, C, x0) {
    switch (n.k) {
      case 'lit': {
        const v = n.v;
        return { t: n.t, f: () => v, c: true };
      }
      case 'id': {
        const l = C.sc.get(n.n);
        if (l) {
          const i = l.i;
          return { t: l.t, f: (L) => L[i], loc: l };
        }
        const P = M.privs.get(n.n);
        if (P) {
          const i = P.i;
          return { t: P.t, f: () => st.G[i], g: i };
        }
        if (M.consts.has(n.n)) {
          const c = constOf(n.n),
            v = c.v;
          return v === U ? unk(c.T) : { t: c.T, f: () => v, c: true };
        }
        const B = M.binds.get(n.n);
        if (B) {
          const v = env.binds && env.binds[n.n];
          return { t: resolve(B.t) || '?', f: () => v };
        }
        return unk('?');
      }
      case 'mem': {
        const x = x0,
          t = resolve(x.t);
        if (isVec(t)) {
          const ix = [...n.f].map((c) => COMP[c]);
          if (ix.some((i) => i === undefined)) return unk('?', [x]);
          const g = x.f;
          if (x.u) return unk(ix.length === 1 ? t[1] : ix.length + t[1]);
          if (ix.length === 1) {
            const i = ix[0];
            return {
              t: t[1],
              fx: x.fx,
              f: (L) => {
                const v = g(L);
                return v === U ? U : v[i];
              },
            };
          }
          const [i0, i1, i2, i3] = ix,
            nI = ix.length;
          return {
            t: nI + t[1],
            fx: x.fx,
            f:
              nI === 2
                ? (L) => {
                    const v = g(L);
                    return v === U ? U : [v[i0], v[i1]];
                  }
                : nI === 3
                  ? (L) => {
                      const v = g(L);
                      return v === U ? U : [v[i0], v[i1], v[i2]];
                    }
                  : nI === 4
                    ? (L) => {
                        const v = g(L);
                        return v === U ? U : [v[i0], v[i1], v[i2], v[i3]];
                      }
                    : (L) => {
                        const v = g(L);
                        return v === U ? U : ix.map((i) => v[i]);
                      },
          };
        }
        const S = M.structs.get(t);
        if (!S || !S.F || S.ix[n.f] === undefined) return unk('?', [x]);
        const i = S.ix[n.f],
          g = x.f;
        if (x.u) return unk(resolve(S.F[i][1]));
        return { t: resolve(S.F[i][1]), fx: x.fx, f: (L) => field(g(L), i) };
      }
      case 'idx': {
        const x = ex(n.x, C),
          i = ex(n.i, C),
          t = resolve(x.t),
          fx = x.fx || i.fx;
        const et = isVec(t) ? t[1] : t && t.arr ? resolve(t.arr) : '?';
        if (et === '?') return unk('?', [x, i]);
        return {
          t: et,
          fx,
          f: (L) => {
            const v = x.f(L),
              k = i.f(L);
            return v === U || !exact(k) ? U : field(v, k);
          },
        };
      }
      case 'un': {
        const x = x0,
          f = x.f,
          s = sc(x.t);
        if (x.u && (n.op === '!' || n.op === '~' || n.op === '-')) return unk(x.t);
        if (n.op === '!') return { t: x.t, fx: x.fx, f: (L) => map1(f(L), (v) => (v === U ? U : !v)) };
        if (n.op === '-') {
          if (!isInt(s) && !isFl(s)) return unk(x.t, [x]);
          return { t: x.t, fx: x.fx, f: (L) => map1(f(L), (v) => (v === U ? U : exact(v) ? -v : new R(-v.hi, -v.lo))) };
        }
        if (n.op === '~') return { t: x.t, fx: x.fx, f: (L) => map1(f(L), (v) => (exact(v) ? wrap(s, ~v) : U)) };
        if (n.op === '&') return { t: { ptr: x.t }, f: () => U, ref: n.x };
        if (n.op === '*') return unk(x.t && x.t.ptr ? resolve(x.t.ptr) : '?');
        return unk('?', [x]);
      }
      case 'bin': {
        const a = ex(n.l, C),
          b = ex(n.r, C),
          fa = a.f,
          fb = b.f,
          fx = a.fx || b.fx,
          op = n.op;
        if ((op === '&&' || op === '||') && b.fx) {
          const refs = havocRefs(n.r, C);
          if (refs.length || hasW(n.r))
            return {
              t: 'b',
              fx,
              f: (L) => {
                fa(L);
                const G1 = st.G.slice();
                fb(L);
                st.G = mergeG(G1, st.G);
                for (const r of refs) r.set(L, U);
                return U;
              },
            };
        }
        if (op === '&&')
          return {
            t: 'b',
            fx,
            f: (L) => {
              const x = fa(L);
              if (x === false) return false;
              const y = fb(L);
              return x === true ? y : y === false ? false : U;
            },
          };
        if (op === '||')
          return {
            t: 'b',
            fx,
            f: (L) => {
              const x = fa(L);
              if (x === true) return true;
              const y = fb(L);
              return x === false ? y : y === true ? true : U;
            },
          };
        return binop(op, a, b);
      }
      case 'call':
        return call(n, C);
    }
  }
  function binop(op, a, b) {
    const fa = a.f,
      fb = b.f,
      fx = a.fx || b.fx;
    const sh = op === '<<' || op === '>>';
    const t = sh ? a.t : joinT(a.t, b.t),
      s = sc(t);
    if (op === '==' || op === '!=' || op === '<' || op === '<=' || op === '>' || op === '>=') {
      if (t === '?') return unk('b', [a, b]);
      if (a.u || b.u) return unk(isVec(t) ? t[0] + 'b' : 'b', [a, b]);
      if (isVec(t)) {
        const g = (p, q) => cmp(op, s, p, q);
        return fixed(
          {
            t: t[0] + 'b',
            fx,
            f: (L) => {
              const x = fa(L),
                y = fb(L);
              return map2(x, y, g);
            },
          },
          [a, b],
        );
      }
      if (!b.fx)
        return fixed(
          {
            t: 'b',
            fx,
            f: (L) => {
              const x = fa(L);
              return x === U ? U : cmp(op, s, x, fb(L));
            },
          },
          [a, b],
        );
      return {
        t: 'b',
        fx,
        f: (L) => {
          const x = fa(L),
            y = fb(L);
          return cmp(op, s, x, y);
        },
      };
    }
    if (t === '?') return unk('?', [a, b]);
    if ((a.u || b.u) && !fx) return unk(t);
    if (a.u || b.u) return unk(t, [a, b]);
    const g = isFl(s) && FARITH[op] ? FARITH[op] : (p, q) => arith(op, s, p, q);
    const lazy = !b.fx;
    if (isVec(t))
      return fixed(
        {
          t,
          fx,
          f: lazy
            ? (L) => {
                const x = fa(L);
                return x === U ? U : map2(x, fb(L), g);
              }
            : (L) => {
                const x = fa(L),
                  y = fb(L);
                return map2(x, y, g);
              },
        },
        [a, b],
      );
    return fixed(
      {
        t,
        fx,
        f: lazy
          ? (L) => {
              const x = fa(L);
              if (x === U) return U;
              const y = fb(L);
              return y === U ? U : g(x, y);
            }
          : (L) => {
              const x = fa(L),
                y = fb(L);
              return x === U || y === U ? U : g(x, y);
            },
      },
      [a, b],
    );
  }
  function lv(n, C) {
    if (n.k === 'id') {
      const l = C.sc.get(n.n);
      if (l) {
        const i = l.i;
        return {
          t: l.t,
          get: (L) => L[i],
          set: (L, v) => {
            L[i] = v;
          },
        };
      }
      const P = M.privs.get(n.n);
      if (P) {
        const i = P.i;
        return {
          t: P.t,
          get: () => st.G[i],
          set: (L, v) => {
            st.G[i] = v;
          },
        };
      }
      return null;
    }
    if (n.k === 'mem') {
      const b = lv(n.x, C);
      if (!b) return null;
      const t = resolve(b.t);
      let i, ft;
      if (isVec(t)) {
        i = COMP[n.f];
        ft = t[1];
        if (i === undefined) return null;
      } else {
        const S = M.structs.get(t);
        if (!S || !S.F || S.ix[n.f] === undefined) return null;
        i = S.ix[n.f];
        ft = resolve(S.F[i][1]);
      }
      const len = isVec(t) ? +t[0] : M.structs.get(t).F.length;
      return {
        t: ft,
        get: (L) => field(b.get(L), i),
        set: (L, v) => {
          let o = b.get(L);
          if (o === U) {
            if (v === U) return;
            o = new Array(len).fill(U);
          } else if (o.lazy) {
            const z = o;
            o = Array.from({ length: len }, (_, j) => z.lazy(j));
          } else o = o.slice();
          o[i] = v;
          b.set(L, o);
        },
      };
    }
    if (n.k === 'idx') {
      const b = lv(n.x, C);
      if (!b) return null;
      const t = resolve(b.t),
        i = ex(n.i, C);
      if (!isVec(t)) return { t: t && t.arr ? resolve(t.arr) : '?', get: () => U, set: (L) => b.set(L, U) };
      return {
        t: t[1],
        get: (L) => {
          const k = i.f(L);
          return exact(k) ? field(b.get(L), k) : U;
        },
        set: (L, v) => {
          const k = i.f(L);
          let o = b.get(L);
          if (!exact(k)) return b.set(L, U);
          if (o === U) {
            if (v === U) return;
            o = new Array(+t[0]).fill(U);
          } else o = o.slice();
          o[k] = v;
          b.set(L, o);
        },
      };
    }
    return null;
  }
  const havocRefs = (n, C) => {
    const out = [];
    walk(n, (q) => {
      if (q.k === 'un' && q.op === '&') {
        const l = lv(q.x, C);
        if (l) out.push(l);
      }
    });
    return out;
  };
  let cur = null;
  function invoke(F, V) {
    if (F.pure) {
      let none = true;
      for (let i = 0; i < F.np; i++)
        if (V[i] !== U) {
          none = false;
          break;
        }
      if (none) {
        if (F.blind === st.gen) return F.blindV;
        const r = body(F, V);
        F.blind = st.gen;
        F.blindV = r;
        return r;
      }
    }
    return body(F, V);
  }
  function body(F, V) {
    const prev = cur,
      fr_ = (cur = { r: U, any: false, G: null });
    const c = F.run(V);
    cur = prev;
    if (F.writes) {
      if (c !== RET && fr_.any) st.G = mergeG(fr_.G, st.G);
      else if (fr_.any) st.G = fr_.G;
    }
    return fr_.r;
  }
  const mergeG = (a, b) => {
    if (a === b) return a;
    const o = a.slice();
    for (let i = 0; i < o.length; i++) if (o[i] !== b[i]) o[i] = join(o[i], b[i]);
    return o;
  };
  const mergeL = (L, M2) => {
    for (let i = 0; i < L.length; i++) if (L[i] !== M2[i]) L[i] = join(L[i], M2[i]);
  };
  const copyL = (L, M2) => {
    for (let i = 0; i < L.length; i++) L[i] = M2[i];
  };
  function compile(F) {
    const C = { sc: new Map(), n: F.P.length, writes: F.w.size > 0 };
    F.P.forEach(([n, t], i) => C.sc.set(n, { t: resolve(t), i }));
    F.np = F.P.length;
    F.writes = C.writes;
    F.run = blk(F.b, C, true);
    F.frame = new Array(C.n).fill(U);
    F.pure = !F.w.size && !F.rd.size && !F.P.some((q) => q[1] && q[1].ptr);
  }
  function blk(n, C, top) {
    const saved = top ? null : new Map(C.sc),
      L = [],
      ids = [];
    for (const s of n.L) {
      L.push(stmt0(s, C));
      ids.push(s.id);
    }
    if (!top) C.sc = saved;
    const id = n.id,
      len = L.length,
      far = reach;
    spans.push([id, ids]);
    return (V) => {
      for (let i = 0; i < len; i++) {
        const c = L[i](V);
        if (c) {
          if (far[id] <= i) far[id] = i + 1;
          return c;
        }
      }
      far[id] = len + 1;
      return 0;
    };
  }
  function scoped(n, C) {
    const saved = new Map(C.sc);
    const f = stmt(n, C);
    C.sc = saved;
    return f;
  }
  function assigned(nodes, C) {
    const L = new Set();
    let G = false;
    walk(nodes, (q) => {
      if (q.k === 'asg' || (q.k === 'un' && q.op === '&')) {
        const r = rootOf(q.x),
          l = C.sc.get(r);
        if (l) L.add(l.i);
        else if (M.privs.has(r)) G = true;
      } else if (q.k === 'call' && M.fns.get(q.n)?.w.size) G = true;
    });
    return { L: [...L], G };
  }
  function alt(V, A, B, W) {
    const S = W.L,
      ns = S.length,
      G1 = W.G ? st.G.slice() : st.G;
    const V0 = ns ? S.map((i) => V[i]) : NOARGS;
    const ca = A(V);
    if (ca === RET) {
      for (let i = 0; i < ns; i++) V[S[i]] = V0[i];
      st.G = G1;
      return B ? B(V) : 0;
    }
    const Ga = st.G;
    if (!B) {
      for (let i = 0; i < ns; i++) {
        const s = S[i],
          a = V0[i],
          b = V[s];
        if (a !== b) V[s] = join(a, b);
      }
      if (W.G) st.G = mergeG(G1, Ga);
      return 0;
    }
    const Va = ns ? S.map((i) => V[i]) : NOARGS;
    for (let i = 0; i < ns; i++) V[S[i]] = V0[i];
    st.G = G1;
    const cb = B(V);
    if (cb === RET) {
      for (let i = 0; i < ns; i++) V[S[i]] = Va[i];
      st.G = Ga;
      return ca;
    }
    for (let i = 0; i < ns; i++) {
      const s = S[i];
      if (V[s] !== Va[i]) V[s] = join(V[s], Va[i]);
    }
    if (W.G) st.G = mergeG(st.G, Ga);
    return ca === cb ? ca : 0;
  }
  function stmt(n, C) {
    const id = n.id,
      f = stmt0(n, C);
    return (V) => {
      st.hit[id] = 1;
      return f(V);
    };
  }
  function stmt0(n, C) {
    const id = n.id;
    switch (n.k) {
      case 'blk':
        return blk(n, C);
      case 'nop':
      case 'dis':
        return () => 0;
      case 'brk':
        return () => BRK;
      case 'cnt':
        return () => CNT;
      case 'ret': {
        const e = n.x ? ex(n.x, C) : null;
        const g = e ? e.f : () => U;
        if (!C.writes)
          return (V) => {
            const v = g(V);
            if (cur.any) cur.r = join(cur.r, v);
            else {
              cur.r = v;
              cur.any = true;
            }
            return RET;
          };
        return (V) => {
          const v = g(V);
          if (cur.any) {
            cur.r = join(cur.r, v);
            cur.G = mergeG(cur.G, st.G);
          } else {
            cur.r = v;
            cur.G = st.G.slice();
            cur.any = true;
          }
          return RET;
        };
      }
      case 'let': {
        const e = n.x ? ex(n.x, C) : null,
          t = resolve(n.t) || (e ? conc(e.t) : '?'),
          i = C.n++;
        C.sc.set(n.n, { t, i });
        if (!e) {
          const z = zero(t);
          return (V) => {
            V[i] = z;
            return 0;
          };
        }
        const f = e.f;
        return (V) => {
          V[i] = f(V);
          return 0;
        };
      }
      case 'asg': {
        const l = lv(n.x, C),
          refs = havocRefs(n.v, C);
        let e = ex(n.v, C);
        if (!l) {
          const f = e.f;
          return (V) => {
            f(V);
            for (const r of refs) r.set(V, U);
            return 0;
          };
        }
        if (n.op) e = binop(n.op, { t: l.t, f: l.get }, e);
        const f = e.f;
        if (refs.length)
          return (V) => {
            const v = f(V);
            for (const r of refs) r.set(V, U);
            l.set(V, v);
            return 0;
          };
        return (V) => {
          l.set(V, f(V));
          return 0;
        };
      }
      case 'exp': {
        const e = ex(n.x, C),
          refs = havocRefs(n.x, C);
        return (V) => {
          e.f(V);
          for (const r of refs) r.set(V, U);
          return 0;
        };
      }
      case 'if': {
        const c = ex(n.c, C).f,
          y = blk(n.y, C),
          z = n.n ? scoped(n.n, C) : null,
          W = assigned([n.y, n.n], C);
        return (V) => {
          const v = c(V);
          if (v === true) {
            st.tk[id] |= 1;
            return y(V);
          }
          if (v === false) {
            st.tk[id] |= 2;
            return z ? z(V) : 0;
          }
          st.tk[id] = 3;
          return alt(V, y, z, W);
        };
      }
      case 'sw': {
        const x = ex(n.x, C).f;
        const C2 = n.C.map((q) => ({ q, keys: q.keys.map((k) => ex(k, C).f([])), b: blk(q.b, C) }));
        const dflt = C2.find((q) => q.q.d),
          known = C2.every((q) => q.keys.every(exact));
        const go = (q) => (V) => {
          st.hit[q.q.id] = 1;
          const c = q.b(V);
          return c === BRK ? 0 : c;
        };
        const G = C2.map(go),
          none = () => 0,
          W = assigned(n.C, C);
        const all = G.reduce((acc, g) => (acc ? (V) => alt(V, acc, g, W) : g), dflt ? null : none);
        return (V) => {
          const v = x(V);
          if (!known || !exact(v)) return all(V);
          let k = C2.findIndex((q) => q.keys.includes(v));
          if (k < 0) k = C2.indexOf(dflt);
          return k < 0 ? 0 : G[k](V);
        };
      }
      case 'loop': {
        const saved = new Map(C.sc);
        const init = n.i ? stmt(n.i, C) : null;
        const c = n.c ? ex(n.c, C).f : null;
        const kill = [],
          killG = new Set();
        walk([n.b, n.u, n.c], (q) => {
          if (q.k === 'asg' || (q.k === 'un' && q.op === '&')) {
            const r = rootOf(q.x);
            const l = C.sc.get(r);
            if (l) kill.push(l.i);
            else if (M.privs.has(r)) killG.add(M.privs.get(r).i);
          }
          if (q.k === 'call' && M.fns.has(q.n)) for (const w of M.fns.get(q.n).w) killG.add(w);
        });
        const b = blk(n.b, C),
          u = n.u ? stmt(n.u, C) : null;
        C.sc = saved;
        return (V) => {
          if (init) init(V);
          if (c && c(V) === false) {
            st.tk[id] |= 2;
            return 0;
          }
          st.tk[id] |= 1;
          for (const i of kill) V[i] = U;
          for (const i of killG) st.G[i] = U;
          if (c) c(V);
          b(V);
          if (u) u(V);
          for (const i of kill) V[i] = U;
          for (const i of killG) st.G[i] = U;
          return 0;
        };
      }
    }
  }
  st.gen = 1;
  return {
    M,
    st,
    run(name, args) {
      const F = M.fns.get(name);
      if (!F.run) compile(F);
      st.G = G0.slice();
      const V = F.frame.slice();
      for (let i = 0; i < args.length; i++) V[i] = args[i];
      return body(F, V);
    },
    record() {
      st.hit = new Uint8Array(N);
      st.tk = new Uint8Array(N);
      reach.fill(0);
      st.gen++;
      return { hit: st.hit, tk: st.tk };
    },
    recorded() {
      for (const [id, ids] of spans) {
        const k = reach[id];
        if (!k) continue;
        st.hit[id] = 1;
        for (let i = 0; i < k && i < ids.length; i++) st.hit[ids[i]] = 1;
      }
      return { hit: st.hit, tk: st.tk };
    },
    struct(name, o) {
      const S = M.structs.get(name);
      return S.F.map(([f]) => o[f]);
    },
    zero,
  };
}

export function rewrite(M, rec, keep = new Set()) {
  const { hit, tk } = rec,
    S = M.src;
  const txt = (n) => S.slice(n.a, n.e);
  const fx = (c) => fxT(txt(c));
  const fxT = (c) =>
    (c.match(/\b[A-Za-z_]\w*(?=\s*\()/g) || []).some((w) => {
      const F = M.fns.get(w);
      return F && (F.w.size || F.dis);
    }) || /(?<!&)&\s*\w/.test(c.replace(/&&/g, ''));
  const inner = (b) => list(b);
  const list = (b) => {
    let o = '';
    for (const s of b.L) {
      if (!hit[s.id]) break;
      const t = one(s);
      if (t) o += t + '\n';
    }
    return o;
  };
  const B = (b) => '{\n' + inner(b) + '}';
  const one = (s) => {
    switch (s.k) {
      case 'blk':
        return B(s);
      case 'if': {
        const k = tk[s.id];
        if ((k === 1 || k === 2) && fx(s.c))
          return `if ${txt(s.c)} ${B(s.y)}` + (s.n ? ' else ' + (s.n.k === 'blk' ? B(s.n) : one(s.n) || '{}') : '');
        if (k === 1) return B(s.y);
        if (k === 2) return s.n ? (s.n.k === 'blk' ? B(s.n) : '{ ' + one(s.n) + ' }') : '';
        if (k === 2 + 0) return '';
        const z = s.n ? (s.n.k === 'blk' ? B(s.n) : one(s.n)) : '';
        return `if ${txt(s.c)} ${B(s.y)}` + (z ? ' else ' + z : '');
      }
      case 'sw': {
        let o = `switch ${txt(s.x)} {\n`;
        const L = s.C.filter((c) => hit[c.id]);
        if (!L.length) return '';
        const d = L.some((c) => c.d);
        L.forEach((c, i) => {
          o += (!d && i === L.length - 1 ? 'default: ' : S.slice(c.a, c.b.a)) + B(c.b) + '\n';
        });
        return o + '}';
      }
      case 'loop':
        if (tk[s.id] === 2 && s.c && !fx(s.c) && (!s.i || s.i.k === 'let')) return '';
        if (/^loop/.test(S.slice(s.a, s.a + 5))) return txt(s);
        return S.slice(s.a, s.b.a) + B(s.b);
      default:
        return txt(s);
    }
  };
  let out = '',
    p = 0;
  for (const F of [...M.fns.values()].sort((a, b) => a.a - b.a)) {
    if (!hit[F.b.id] || keep.has(F.n)) continue;
    out += S.slice(p, F.b.a) + tidy(B(F.b), fxT);
    p = F.b.e;
  }
  return out + S.slice(p);
}

function tidy(body, fx) {
  for (let pass = 0; pass < 4; pass++) {
    const n = new Map();
    for (const w of body.match(/[A-Za-z_]\w*/g) || []) n.set(w, (n.get(w) || 0) + 1);
    let ch = false;
    body = body.replace(/^let (\w+)(?:\s*:[^=;\n]*)?\s*=([^;\n]*);\n/gm, (l, v) => {
      if (n.get(v) === 1 && !fx(l) && !/\/\//.test(l)) {
        ch = true;
        return '';
      }
      return l;
    });
    if (!ch) break;
  }
  return body;
}
