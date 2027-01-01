//
export const strip = (s) => (s.includes('/*') || s.includes('//') ? s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ') : s);
export const no = (m) => {
  throw new Error(m);
};
export function close(s, i, a = '{', b = '}') {
  let d = 0;
  for (let j = i; j >= 0 && j < s.length; j++) {
    const c = s[j];
    if (c === a) d++;
    else if (c === b && !--d) return j;
  }
  no('unbalanced');
}
const ws = (s, i) => {
  while (i < s.length && s.charCodeAt(i) <= 32) i++;
  return i;
};
const WRE = /[A-Za-z_]\w*/y;
const word = (s, i) => {
  WRE.lastIndex = i;
  return WRE.exec(s)?.[0] || '';
};
export const norm = (s) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/ ?([^\w .]) ?/g, '$1')
    .trim();
const attrs = (s, j) => {
  while (s[j] === '@') {
    j = ws(s, j + 1 + word(s, j + 1).length);
    if (s[j] === '(') j = ws(s, close(s, j, '(', ')') + 1);
  }
  return j;
};
export function split(s) {
  const o = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (c === ',' && !d) {
      o.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  const r = s.slice(a).trim();
  if (r) o.push(r);
  return o;
}
//
const brace = (s, i) => {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '(') d++;
    else if (c === ')') d--;
    else if (c === '{' && !d) return i;
  }
  no('no block');
};

const ID = /(\.\s*)?(?<![\w.])([A-Za-z_]\w*)/g;
/*                              */
const caches = [];
const cached = (f) => {
  const C = new Map();
  caches.push(C);
  return (t) => {
    let r = C.get(t);
    if (r === undefined) {
      if (C.size > 6000) C.clear();
      C.set(t, (r = f(t)));
    }
    return r;
  };
};
export const idents = cached((t) => {
  const o = new Set();
  for (const m of t.matchAll(ID)) if (!m[1]) o.add(m[2]);
  return o;
});
export const flush = () => {
  for (const C of [parsed, memo, ...caches]) C.clear();
};
export const rename = (t, M) => (M.size ? t.replace(ID, (s, d, k) => (!d && M.get(k)) || s) : t);
const WR =
  /(?<![\w.])([A-Za-z_]\w*)((?:\s*\.\s*\w+|\s*\[[^\]]*\])*)\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\+\+|--)|(?<!&)&\s*([A-Za-z_]\w*)/g;
/*                                                     */
export const writes = cached((t) =>
  [...t.matchAll(WR)].map((m) => (m[3] ? [m[3], '*'] : [m[1], m[2].replace(/\s/g, '')])),
);

const parsed = new Map();
//
export function stmts(s) {
  let out = parsed.get(s);
  if (out) return out;
  out = [];
  let i = ws(s, 0);
  while (i < s.length) {
    const a = i;
    if (s[i] === ';') {
      i = ws(s, i + 1);
      continue;
    }
    if (s[i] === '@') {
      const j = attrs(s, i),
        e = close(s, brace(s, j));
      out.push({ k: 'raw', t: s.slice(a, e + 1) });
      i = ws(s, e + 1);
      continue;
    }
    const w = word(s, i);
    if (s[i] === '{') {
      const e = close(s, i);
      out.push({ k: 'blk', b: s.slice(i + 1, e), t: s.slice(a, e + 1) });
      i = ws(s, e + 1);
      continue;
    }
    if (w === 'if') {
      const arms = [];
      let j = i + 2;
      for (;;) {
        j = ws(s, j);
        const b = brace(s, j);
        let c = s.slice(j, b).trim();
        if (c[0] === '(' && close(c, 0, '(', ')') === c.length - 1) c = c.slice(1, -1).trim();
        const e = close(s, b);
        arms.push({ c, b: s.slice(b + 1, e) });
        j = ws(s, e + 1);
        if (word(s, j) !== 'else') {
          i = e + 1;
          break;
        }
        j = ws(s, j + 4);
        if (word(s, j) === 'if') {
          j += 2;
          continue;
        }
        const f = close(s, j);
        arms.push({ c: null, b: s.slice(j + 1, f) });
        i = f + 1;
        break;
      }
      out.push({ k: 'if', arms, t: s.slice(a, i) });
      i = ws(s, i);
      continue;
    }
    if (w === 'for' || w === 'while' || w === 'loop' || w === 'switch') {
      let j = i + w.length;
      if (w === 'for') j = close(s, s.indexOf('(', j), '(', ')') + 1;
      const b = brace(s, j),
        e = close(s, b);
      out.push({ k: w, h: s.slice(i + w.length, b).trim(), b: s.slice(b + 1, e), t: s.slice(a, e + 1) });
      i = ws(s, e + 1);
      continue;
    }
    let d = 0,
      j = i;
    for (; j < s.length; j++) {
      const c = s[j];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') d--;
      else if (c === ';' && !d) break;
    }
    if (j >= s.length) no('statement end');
    const t = s.slice(a, j + 1);
    if (w === 'let' || w === 'var' || w === 'const') {
      const m =
        /^\w+\s+(\w+)\s*(?::\s*([^=;]+?))?\s*(?:=\s*([\s\S]*?))?;$/.exec(t) || no('declaration ' + t.slice(0, 40));
      out.push({ k: 'decl', w, n: m[1], ty: m[2], e: m[3], t });
    } else out.push({ k: 'st', t });
    i = ws(s, j + 1);
  }
  if (parsed.size > 4000) parsed.clear();
  parsed.set(s, out);
  return out;
}
export const ifText = (arms) =>
  arms
    .map((r, i) => (r.c === null ? (i ? `else {${r.b}}` : `{${r.b}}`) : `${i ? 'else ' : ''}if (${r.c}) {${r.b}}`))
    .join(' ');
export const text = (S) =>
  S.map((s) => (typeof s === 'string' ? s : s.t))
    .filter(Boolean)
    .join('\n');

//
export function decls(s) {
  const out = [];
  let i = ws(s, 0);
  while (i < s.length) {
    if (s[i] === ';') {
      i = ws(s, i + 1);
      continue;
    }
    const j = attrs(s, i),
      w = word(s, j);
    let e;
    if (!w) no('declaration at ' + s.slice(i, i + 30));
    if (w === 'fn' || w === 'struct') {
      e = close(s, s.indexOf('{', j)) + 1;
      if (w === 'struct' && s[ws(s, e)] === ';') e = ws(s, e) + 1;
    } else {
      e = s.indexOf(';', j) + 1;
      if (!e) no('declaration');
    }
    const t = s.slice(i, e),
      n = /^(?:fn|struct|const|alias|override|var(?:\s*<[^>]*>)?)\s*(\w+)/.exec(s.slice(j, Math.min(e, j + 120)))?.[1];
    out.push({ n, k: w, t, b: s.slice(j, e), priv: w === 'var' && /^var\s*<\s*private/.test(s.slice(j, j + 20)) });
    i = ws(s, e);
  }
  return out;
}

//
const U = undefined;
const TOK =
  /\s*(0[xX][0-9a-fA-F]+[ui]?|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?[uifh]?|[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*|&&|\|\||==|!=|<=|>=|<<|>>|[-+*/%&|^<>!(),\[\]])/y;
const PREC = {
  '||': 1,
  '&&': 2,
  '|': 3,
  '^': 4,
  '&': 5,
  '==': 6,
  '!=': 6,
  '<': 7,
  '>': 7,
  '<=': 7,
  '>=': 7,
  '<<': 8,
  '>>': 8,
  '+': 9,
  '-': 9,
  '*': 10,
  '/': 10,
  '%': 10,
};
const isN = (v) => typeof v === 'number';
const fin = (v) => (Number.isFinite(v) && Math.abs(v) < 2 ** 31 ? v : U);
const num = (f) => (a, b) => (isN(a) && isN(b) ? f(a, b) : U);
const int = (f) => num((a, b) => (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 ? fin(f(a, b)) : U));
const OP = {
  '||': (a, b) => (a === true || b === true ? true : a === false && b === false ? false : U),
  '&&': (a, b) => (a === false || b === false ? false : a === true && b === true ? true : U),
  '==': (a, b) => (a === U || b === U ? U : a === b),
  '!=': (a, b) => (a === U || b === U ? U : a !== b),
  '<': num((a, b) => a < b),
  '>': num((a, b) => a > b),
  '<=': num((a, b) => a <= b),
  '>=': num((a, b) => a >= b),
  '+': num((a, b) => (a + b < 0 ? U : fin(a + b))),
  '-': num((a, b) => (a - b < 0 ? U : fin(a - b))),
  '*': num((a, b) => fin(a * b)),
  '%': int((a, b) => (b ? a % b : U)),
  '>>': int((a, b) => a >>> b),
  '<<': int((a, b) => a * 2 ** b),
  '&': int((a, b) => a & b),
  '|': int((a, b) => a | b),
  '^': int((a, b) => a ^ b),
};
//
export class OneOf {
  constructor(l) {
    this.l = l;
  }
  toString() {
    return this.l.join('|');
  }
}
export const oneOf = (l) => {
  if (l.includes(U)) return U;
  const s = [...new Set(l)];
  return s.length === 1 ? s[0] : new OneOf(s.sort((a, b) => a - b));
};
const opts1 = (v) => (v instanceof OneOf ? v.l : [v]);
const over =
  (f) =>
  (...A) => {
    if (!A.some((a) => a instanceof OneOf)) return f(...A);
    let C = [[]];
    for (const a of A) {
      C = C.flatMap((c) => opts1(a).map((x) => [...c, x]));
      if (C.length > 64) return U;
    }
    return oneOf(C.map((c) => f(...c)));
  };
for (const k in OP) if (k !== '&&' && k !== '||') OP[k] = over(OP[k]);
const FN = {
  u32: (v) => (isN(v) && v >= 0 ? Math.trunc(v) : typeof v === 'boolean' ? +v : U),
  i32: (v) => (isN(v) ? Math.trunc(v) : typeof v === 'boolean' ? +v : U),
  f32: (v) => (isN(v) ? v : typeof v === 'boolean' ? +v : U),
  bool: (v) => (isN(v) ? v !== 0 : typeof v === 'boolean' ? v : U),
  min: num(Math.min),
  max: num(Math.max),
  abs: (v) => (isN(v) ? Math.abs(v) : U),
};
for (const k in FN) FN[k] = over(FN[k]);
const neg = over((x) => (isN(x) ? -x : U));
const none = () => U;
const UNK = { f: none, names: [], calls: [] };
const memo = new Map();
/*                                                                                       */
export function expr(src) {
  let r = memo.get(src);
  if (r) return r;
  if (memo.size > 8000) memo.clear();
  const T = [];
  TOK.lastIndex = 0;
  const s = src.trim();
  while (TOK.lastIndex < s.length) {
    const m = TOK.exec(s);
    if (!m) {
      memo.set(src, UNK);
      return UNK;
    }
    T.push(m[1]);
  }
  let i = 0;
  const names = new Set(),
    calls = [];
  const prim = () => {
    const t = T[i++];
    if (t === U) throw 0;
    if (t === '(') {
      const e = bin(0);
      if (T[i++] !== ')') throw 0;
      return post(e);
    }
    if (t === '!') {
      const e = prim();
      return (v, M) => {
        const x = e(v, M);
        return typeof x === 'boolean' ? !x : U;
      };
    }
    if (t === '-') {
      const e = prim();
      return (v, M) => neg(e(v, M));
    }
    if (/^[\d.]/.test(t)) {
      const x = /^0[xX]/.test(t) ? parseInt(t) : parseFloat(t);
      return () => x;
    }
    if (t === 'true') return () => true;
    if (t === 'false') return () => false;
    if (!/^[A-Za-z_]/.test(t)) throw 0;
    if (T[i] === '(') {
      i++;
      const A = [];
      while (T[i] !== ')') {
        A.push(bin(0));
        if (T[i] === ',') i++;
        else if (T[i] !== ')') throw 0;
      }
      i++;
      if (t === 'select' && A.length === 3)
        return post((v, M) => {
          const c = A[2](v, M);
          if (c === true) return A[1](v, M);
          if (c === false) return A[0](v, M);
          const x = A[0](v, M);
          return x !== U && x === A[1](v, M) ? x : U;
        });
      const g = Object.hasOwn(FN, t) && FN[t];
      if (g) return post((v, M) => g(...A.map((a) => a(v, M))));
      calls.push(t);
      return post((v, M) =>
        M?.pure?.(t)
          ? M.pure(t)(
              A.map((a) => a(v, M)),
              v,
            )
          : U,
      );
    }
    const n = t.replace(/\s/g, '');
    names.add(n);
    return post((v, M) => {
      const x = v[n];
      return x === U ? (M && !v['#' + n] ? M.K[n] : U) : x;
    });
  };
  const post = (e) => {
    while (T[i] === '[' || (T[i] && T[i][0] === '.' && T[i].length > 1)) {
      if (T[i] === '[') {
        let d = 0;
        do {
          if (T[i] === '[') d++;
          else if (T[i] === ']') d--;
          i++;
          if (i > T.length) throw 0;
        } while (d);
      } else i++;
      e = none;
    }
    return e;
  };
  const bin = (p) => {
    let a = prim();
    while (PREC[T[i]] > p) {
      const o = T[i++],
        b = bin(PREC[o]),
        f = OP[o],
        l = a;
      a = f ? (v, M) => f(l(v, M), b(v, M)) : none;
    }
    return a;
  };
  try {
    const f = bin(0);
    if (i !== T.length) throw 0;
    r = { f, names: [...names], calls };
  } catch {
    r = UNK;
  }
  memo.set(src, r);
  return r;
}

function cases(b) {
  const out = [];
  let i = 0;
  const re = /\s*(case\s+([^:{]+)|default)\s*:?\s*\{/y;
  for (;;) {
    re.lastIndex = i;
    const m = re.exec(b);
    if (!m) return b.slice(i).trim() ? null : out;
    const o = re.lastIndex - 1,
      e = close(b, o);
    const sel = m[2]
      ? m[2]
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
      : ['default'];
    out.push({
      h: m[0].trim().slice(0, -1).trim(),
      sel: sel.filter((x) => x !== 'default'),
      def: sel.includes('default'),
      b: b.slice(o + 1, e),
    });
    i = e + 1;
  }
}

//
const SCALAR = /^(f32|u32|i32|bool)$/;
const ODD = /\b(discard|textureStore|atomic\w*)\b/;
/*                                                                                                      */
export function facts(D, outer = {}) {
  const K = Object.assign(Object.create(null), outer),
    F = new Map(),
    P = new Map(),
    init = {};
  for (const d of D) {
    if (d.k === 'fn') {
      const m = /^fn\s+(\w+)\s*\(/.exec(d.b) || no('function ' + d.n);
      const e = close(d.b, m[0].length - 1, '(', ')'),
        b = d.b.indexOf('{', e);
      F.set(d.n, {
        n: d.n,
        P: split(d.b.slice(m[0].length, e)).map((p) => p.split(':').map((x) => x.trim())),
        ret: d.b
          .slice(e + 1, b)
          .replace('->', '')
          .trim(),
        body: d.b.slice(b + 1, -1),
      });
    }
  }
  const M = { K, F, P, init };
  for (const d of D)
    if (d.k === 'const') {
      const m = /^const\s+\w+\s*(?::\s*(\w+)\s*)?=\s*([\s\S]*);$/.exec(d.b);
      if (m && (!m[1] || SCALAR.test(m[1]))) {
        const v = expr(m[2]).f({}, M);
        if (v !== U) K[d.n] = v;
      }
    }
  for (const d of D)
    if (d.priv) {
      const m = /^var\s*<\s*private\s*>\s*\w+\s*(?::\s*(\w+)\s*)?(?:=\s*([\s\S]*?))?;$/.exec(d.b);
      P.set(d.n, 1);
      if (m && (!m[1] || SCALAR.test(m[1]))) {
        const v = m[2] === U ? (m[1] === 'bool' ? false : 0) : expr(m[2]).f({}, M);
        if (v !== U) init[d.n] = v;
      }
    }
  const isP = (n) => P.has(n);
  const fx = (f) =>
    (f.fx ||= (() => {
      const R = new Set(),
        W = new Set();
      f.fx = { R, W };
      for (const n of idents(f.body)) {
        if (isP(n)) R.add(n);
        else if (F.has(n)) {
          const g = fx(F.get(n));
          g.R.forEach((q) => R.add(q));
          g.W.forEach((q) => W.add(q));
          if (g.odd) f.fx.odd = 1;
        }
      }
      for (const [n] of writes(f.body)) if (isP(n)) W.add(n);
      if (ODD.test(f.body)) f.fx.odd = 1;
      return f.fx;
    })());
  M.fx = (n) => (F.has(n) ? fx(F.get(n)) : null);
  /*                                                            */
  const rc = new Map();
  M.reach = (t) => {
    let r = rc.get(t);
    if (r) return r;
    const R = new Set(),
      W = new Set();
    let odd = ODD.test(t);
    for (const n of idents(t)) {
      if (isP(n)) R.add(n);
      else {
        const g = M.fx(n);
        if (g) {
          g.R.forEach((q) => R.add(q));
          g.W.forEach((q) => W.add(q));
          odd ||= !!g.odd;
        }
      }
    }
    for (const [n] of writes(t)) if (isP(n)) W.add(n);
    rc.set(t, (r = { R, W, odd }));
    return r;
  };
  const state = (g, v) => {
    const w = {};
    for (const n of g.R) if (v[n] !== U) w[n] = v[n];
    return w;
  };
  //
  const ev = new Map();
  M.pure = (n) => {
    if (ev.has(n)) return ev.get(n);
    ev.set(n, null);
    const f = F.get(n);
    if (!f || !SCALAR.test(f.ret) || f.body.length > 1500 || !f.P.every((p) => SCALAR.test(p[1]))) return null;
    const g = fx(f);
    if (g.W.size || g.odd || f.P.some((p) => K[p[0]] !== U)) return null;
    const cache = new Map();
    const one = (A, st) => {
      const v = { ...st };
      f.P.forEach(([p], j) => {
        if (A[j] !== U) v[p] = A[j];
        else delete v[p];
      });
      const key = A.join() + '/' + keyOf(st);
      if (cache.has(key)) return cache.get(key);
      let r = U;
      if (A.some((a) => a !== U) || Object.keys(st).length) {
        const got = [];
        try {
          walk(f.body, [v], {
            M,
            dry: 1,
            vars: new Set(),
            ret: (e, L) => {
              for (const x of L) got.push(e ? e.f(x, M) : U);
            },
          });
          if (got.length) r = oneOf(got);
        } catch {}
      }
      cache.set(key, r);
      return r;
    };
    const run = (A, v) => {
      const st = g.R.size ? state(g, v) : {};
      const j = A.findIndex((a) => a instanceof OneOf);
      return j < 0
        ? one(A, st)
        : oneOf(
            A[j].l
              .map((x) =>
                one(
                  A.map((a, k) => (k === j ? x : a)),
                  st,
                ),
              )
              .flatMap(opts1),
          );
    };
    ev.set(n, run);
    return run;
  };
  //
  M.after = (n, A, v) => {
    const f = F.get(n),
      g = fx(f),
      st = state(g, v),
      w = { ...st };
    if (f.body.length > 6000 || f.P.some((p) => K[p[0]] !== U)) return {};
    f.P.forEach(([p, ty], j) => {
      if (A[j] !== U && SCALAR.test(ty)) w[p] = A[j];
      else delete w[p];
    });
    const got = [];
    try {
      got.push(...walk(f.body, [w], { M, dry: 1, vars: new Set(), deep: 1, ret: (e, L) => got.push(...L) }).out);
    } catch {
      return {};
    }
    const o = {};
    for (const q of g.W) {
      if (f.P.some((p) => p[0] === q) || new RegExp(`\\b(let|var|const)\\s+${q}\\b`).test(f.body)) continue;
      const x = oneOf(got.flatMap((y) => opts1(y[q])));
      if (x !== U && got.length) o[q] = x;
    }
    return o;
  };
  return M;
}

//
const keyOf = (v) => {
  let k = '';
  for (const n in v) k += n + '=' + v[n] + ';';
  return k;
};
const CAP = 600;
function dedupe(L) {
  if (L.length < 2) return L;
  const S = [...new Set(L)];
  if (S.length < 2) return S;
  const seen = new Map();
  for (const v of S) {
    const k = keyOf(v);
    if (!seen.has(k)) seen.set(k, v);
  }
  const o = [...seen.values()];
  if (o.length <= CAP) return o;
  //
  const m = { ...o[0] };
  for (const v of o) for (const n in m) if (m[n] !== v[n]) delete m[n];
  return [m];
}
const put = (v, n, x) => {
  if (v[n] === x) return v;
  const w = { ...v };
  if (x === U) delete w[n];
  else w[n] = x;
  return w;
};
const forget = (L, names) => {
  if (!names.size) return L;
  return L.map((v) => {
    let w = v;
    for (const k in v) {
      const d = k.indexOf('.'),
        r = d < 0 ? k : k.slice(0, d);
      if (names.has(r)) {
        if (w === v) w = { ...v };
        delete w[k];
      }
    }
    return w;
  });
};
const drop = (L, n) =>
  L.some((v) => v[n] !== U || Object.keys(v).some((k) => k.startsWith(n + '.'))) ? forget(L, new Set([n])) : L;
//
const idle = (b, M) =>
  stmts(b).every((s) =>
    s.k === 'decl'
      ? !(s.e && s.e.includes('(') && (M.reach(s.e).W.size || M.reach(s.e).odd)) && !/(?<!&)&\s*\w/.test(s.t)
      : s.k === 'blk'
        ? idle(s.b, M)
        : s.k === 'if' &&
          s.arms.every((a) => idle(a.b, M) && !(a.c && a.c.includes('(') && (M.reach(a.c).W.size || M.reach(a.c).odd))),
  );
const flat = (b) => {
  const S = stmts(b);
  return !S.length ? '' : S.some((x) => x.k === 'decl') ? `{${b}}` : b;
};

/*
 */
export function walk(body, S, o) {
  const M = o.M,
    out = [],
    bound = new Set(),
    each = o.each;
  if (each) o = { ...o, each: null };
  const emit = (t) => {
    if (!o.dry && t) out.push(t);
  };
  const sub = (b, L) => {
    const r = walk(b, L, o);
    if (!r.bound.size) return r;
    //
    return { t: r.t, out: forget(r.out, r.bound) };
  };
  const written = (t) => {
    const W = new Set(M.reach(t).W);
    for (const [n] of writes(t)) W.add(n);
    return W;
  };
  const val = (c, L) => {
    const e = expr(c);
    if (e === UNK || (e.calls.length && M.reach(c).W.size) || (e.calls.length && M.reach(c).odd)) return L.map(none);
    return L.map((v) => e.f(v, M));
  };
  //
  const called = (t, L, W) => {
    const N = forget(L, W);
    if (o.deep || ![...W].some((n) => M.init[n] !== U)) return N;
    const hits = [...t.matchAll(/(?<![\w.])([A-Za-z_]\w*)\s*\(/g)].filter((m) => M.fx(m[1])?.W.size);
    if (hits.length !== 1 || /&&|\|\|/.test(t)) return N;
    const m = hits[0],
      a = m.index + m[0].length - 1,
      A = split(t.slice(a + 1, close(t, a, '(', ')'))).map(expr);
    return N.map((v, j) => ({
      ...v,
      ...M.after(
        m[1],
        A.map((e) => e.f(L[j], M)),
        L[j],
      ),
    }));
  };
  for (const s of stmts(body)) {
    if (!S.length) break;
    const at = out.length,
      before = S;
    switch (s.k) {
      case 'decl': {
        bound.add(s.n);
        const e = s.e === U ? UNK : expr(s.e);
        const given = o.bind?.(s, S);
        if (s.e !== U && e.calls.length + (e === UNK ? 1 : 0)) {
          const W = written(s.e);
          if (W.size) S = called(s.e, S, W);
        }
        const hide = M.K[s.n] !== U;
        let V = null;
        if (
          !given &&
          e !== UNK &&
          (s.ty === U || SCALAR.test(s.ty)) &&
          ((!e.names.length && !e.calls.length) ||
            e.names.some((n) => M.K[n] !== U || S.some((v) => v[n] !== U)) ||
            e.calls.some((c) => M.pure(c)))
        )
          V = S.map((v) => e.f(v, M));
        if (s.w === 'var' && (s.ty === U || SCALAR.test(s.ty))) {
          o.vars?.add(s.n);
          if (s.e === U && s.ty) V = S.map(() => (s.ty === 'bool' ? false : 0));
        }
        S = drop(S, s.n);
        if (given) S = S.map((v, j) => ({ ...v, ...given[j] }));
        else if (V) S = S.map((v, j) => put(v, s.n, V[j]));
        if (hide) S = S.map((v) => ({ ...v, ['#' + s.n]: 1 }));
        emit(o.fold && s.e !== U ? s.t.slice(0, s.t.indexOf('=') + 1) + ' ' + o.fold(s.e, before) + ';' : s.t);
        break;
      }
      case 'st': {
        const w = word(s.t, 0);
        if (w === 'return') {
          emit(s.t);
          const r = s.t.slice(6, -1).trim();
          o.ret?.(r ? expr(r) : null, S);
          S = [];
          break;
        }
        if (w === 'break' || w === 'continue') {
          emit(s.t);
          o.brk?.(S);
          S = [];
          break;
        }
        const m = /^(\w+)(\.\w+)?\s*=\s*([^=][\s\S]*);$/.exec(s.t);
        const given = m && !m[2] && o.bind?.({ n: m[1], e: m[3] }, S);
        if (given) {
          S = S.map((v, j) => ({ ...v, ...given[j] }));
          emit(s.t);
          break;
        }
        const W = written(s.t);
        if (m && m[2] && o.track?.has(m[1] + m[2])) {
          W.delete(m[1]);
          //
          const opts = (x, v) => {
            const r = expr(x).f(v, M);
            if (r !== U) return [r];
            const q = /^select\s*\(([\s\S]*)\)$/.exec(x.trim());
            const A = q && split(q[1]);
            return A && A.length === 3 ? [...opts(A[0], v), ...opts(A[1], v)] : [U];
          };
          const V = S.map((v) => opts(m[3], v));
          S = forget(S, W).flatMap((v, j) => V[j].map((x) => put(v, m[1] + m[2], x)));
        } else if (m && m[2] && o.track && !o.track.has(m[1])) {
          W.delete(m[1]);
          S = forget(S, W);
        } else if (m && !m[2] && (M.P.has(m[1]) || o.vars?.has(m[1]))) {
          const e = expr(m[3]);
          const V = S.map((v) => e.f(v, M));
          S = forget(S, W).map((v, j) => put(v, m[1], V[j]));
        } else S = called(s.t, S, W);
        emit(o.fold ? o.fold(s.t, S === before ? S : forget(before, W)) : s.t);
        break;
      }
      case 'blk': {
        const r = sub(s.b, S);
        emit(o.dry || idle(r.t, M) ? '' : flat(r.t));
        S = r.out;
        break;
      }
      case 'if': {
        const arms = [];
        let next = [],
          rest = S,
          forked = false,
          impure = false;
        for (const a of s.arms) {
          if (!rest.length) break;
          if (a.c === null) {
            const r = sub(a.b, rest);
            arms.push({ c: null, b: r.t });
            next = next.concat(r.out);
            rest = [];
            break;
          }
          const V = val(a.c, rest);
          if (V.every((v) => v === false)) continue;
          const all = V.every((v) => v === true);
          if (!all) {
            forked = true;
            if (a.c.includes('(')) {
              const q = M.reach(a.c);
              if (q.W.size || q.odd) {
                impure = true;
                rest = forget(rest, q.W);
              }
            }
          }
          const r = sub(a.b, all ? rest : rest.filter((_, k) => V[k] !== false));
          arms.push({ c: all ? null : a.c, b: r.t });
          next = next.concat(r.out);
          rest = all ? [] : rest.filter((_, k) => V[k] !== true);
        }
        S = next.concat(rest);
        if (forked || arms.length > 1) S = dedupe(S);
        if (!o.dry) {
          for (const a of arms) if (a.b && idle(a.b, M)) a.b = '';
          while (!impure && arms.length && !arms[arms.length - 1].b) arms.pop();
          emit(arms.length === 1 && arms[0].c === null ? flat(arms[0].b) : ifText(arms));
        }
        break;
      }
      case 'switch': {
        const C = cases(s.b),
          V = val(s.h, S);
        const vals = C && C.map((c) => c.sel.map((x) => expr(x).f({}, M)));
        if (!C || V.some((v) => !opts1(v).every(isN)) || vals.some((l) => l.some((x) => !isN(x)))) {
          S = opaque(s, S);
          emit(s.t);
          break;
        }
        const hit = new Set(vals.flat()),
          keep = [],
          ob = o.brk;
        let next = [],
          live = 0,
          only1 = null;
        o.brk = (L) => {
          next = next.concat(forget(L, new Set([...s.b.matchAll(/\b(?:let|var|const)\s+(\w+)/g)].map((m) => m[1]))));
        };
        C.forEach((c, j) => {
          const L = S.filter((_, k) => opts1(V[k]).some((x) => vals[j].includes(x) || (c.def && !hit.has(x))));
          if (!L.length) {
            if (c.def) keep.push(`${c.h} {}`);
            return;
          }
          live++;
          const r = sub(c.b, L);
          next = next.concat(r.out);
          keep.push(`${c.h} {${r.t}}`);
          only1 =
            L.length === S.length &&
            V.every((v) => opts1(v).every((x) => vals[j].includes(x) || (c.def && !hit.has(x))))
              ? r.t
              : null;
        });
        o.brk = ob;
        if (!C.some((c) => c.def)) next = next.concat(S.filter((_, k) => opts1(V[k]).some((x) => !hit.has(x))));
        if (live === 1 && only1 && !/\bbreak\b/.test(only1)) emit(idle(only1, M) ? '' : flat(only1));
        else if (live) emit(`switch ${s.h} {\n${keep.join('\n')}\n}`);
        S = dedupe(next);
        break;
      }
      default:
        S = opaque(s, S);
        emit(s.t);
    }
    if (each) {
      each.push(out.slice(at).join('\n'));
      if (each.known) {
        const n = s.n || word(s.t, 0),
          x = S[0]?.[n];
        each.known.push(x !== U && !(x instanceof OneOf) && S.every((v) => v[n] === x) ? x : U);
      }
    }
  }
  function opaque(s, L) {
    L = forget(L, written(s.t));
    if (/\breturn\b/.test(s.t)) o.ret?.(UNK, L);
    if (s.k === 'switch' || s.k === 'raw' ? /\bcontinue\b/.test(s.t) : false) o.brk?.(L);
    return L;
  }
  return { t: out.join('\n'), out: S, bound };
}

//
/*
 */
export function deadStores(body, n, M) {
  const re = new RegExp(`(?<![\\w.])${n}\\b`);
  const uses = (t) => re.test(t);
  if ((body.match(new RegExp(`\\b(?:let|var|const)\\s+${n}\\b`, 'g')) || []).length > 1)
    return { t: body, dead: false };
  const full = (s) => {
    if (s.k !== 'st') return false;
    const m = /^(\w+)\s*=\s*([^=][\s\S]*);$/.exec(s.t);
    return !!m && m[1] === n && !uses(m[2]);
  };
  const exits = (t) => /\b(return|break|continue|discard)\b/.test(t);
  //
  const stores = (b) =>
    stmts(b).every(
      (s) =>
        s.k === 'decl' ||
        (s.k === 'st'
          ? word(s.t, 0) === n
          : s.k === 'if'
            ? s.arms.every((a) => stores(a.b))
            : s.k === 'blk'
              ? stores(s.b)
              : s.k === 'switch' && (cases(s.b) || [{ b: '_ = 0;' }]).every((c) => stores(c.b))),
    );
  const only = (t) => {
    const W = writes(t);
    if (!W.length || W.some(([r, p]) => r !== n || p === '*') || exits(t) || !stores(t)) return false;
    const q = M.reach(t);
    return !q.W.size && !q.odd;
  };
  //
  const back = (b, dead) => {
    const S = stmts(b),
      out = [];
    for (let i = S.length - 1; i >= 0; i--) {
      const s = S[i];
      if (s.k === 'decl' && s.n === n) {
        out.push(s.t);
        dead = false;
        continue;
      }
      if (!uses(s.t)) {
        if (dead && exits(s.t)) dead = false;
        out.push(s.t);
        continue;
      }
      if (dead && only(s.t)) continue;
      if (full(s)) {
        out.push(s.t);
        dead = true;
        continue;
      }
      if (s.k === 'blk') {
        const r = back(s.b, dead);
        out.push(flat(r.t));
        dead = r.dead;
        continue;
      }
      if (s.k === 'if') {
        const R = s.arms.map((a) => ({ c: a.c, ...back(a.b, dead) }));
        dead = R.every((r) => r.dead) && (dead || R[R.length - 1].c === null) && !R.some((r) => r.c && uses(r.c));
        while (R.length && !R[R.length - 1].t && !R.some((r) => r.c && r.c.includes('(') && M.reach(r.c).W.size))
          R.pop();
        const arms = R.map((r) => ({ c: r.c, b: r.t }));
        out.push(arms.length === 1 && arms[0].c === null ? flat(arms[0].b) : ifText(arms));
        continue;
      }
      if (s.k === 'switch') {
        const C = cases(s.b);
        if (C && !/\b(break|continue)\b/.test(s.b)) {
          const R = C.map((c) => ({ c, ...back(c.b, dead) }));
          dead = R.every((r) => r.dead) && C.some((c) => c.def) && !uses(s.h);
          out.push(`switch ${s.h} {\n${R.map((r) => `${r.c.h} {${r.t}}`).join('\n')}\n}`);
          continue;
        }
      }
      out.push(s.t);
      dead = false;
    }
    return { t: text(out.reverse()), dead };
  };
  return back(body, false);
}

//
/*                                                                                                                 */
export function merge(a, b, flag, type = () => null, depth = 0) {
  const A = stmts(a),
    B = stmts(b),
    ka = A.map((s) => norm(s.t)),
    kb = B.map((s) => norm(s.t));
  const n = A.length,
    m = B.length,
    L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i][j] = ka[i] === kb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0,
    j = 0;
  const whole = (x, y) =>
    x && y
      ? `if (${flag}) {\n${y}\n} else {\n${x}\n}`
      : x
        ? `if (!${flag}) {\n${x}\n}`
        : y
          ? `if (${flag}) {\n${y}\n}`
          : '';
  const later = (name, x, y) => {
    const re = new RegExp(`(?<![\\w.])${name}\\b`);
    return A.slice(x).some((s) => re.test(s.t)) || B.slice(y).some((s) => re.test(s.t));
  };
  const guard = (X, Y, x, y) => {
    //
    const up = new Map();
    const lift = (s, O) => {
      if (s.k !== 'decl' || !later(s.n, x, y)) return s.t;
      //
      const [Z, z] = O === Y ? [B, y] : [A, x];
      if (!O.some((q) => q.n === s.n) && [...O, ...Z.slice(z)].some((q) => idents(q.t).has(s.n)))
        no('merged declaration ' + s.n);
      const ty = s.ty || (s.e !== undefined && type(s.e)) || no('merged declaration ' + s.n);
      const o = O.find((q) => q.n === s.n);
      if (o && (o.ty || (o.e !== undefined && type(o.e))) !== ty) no('merged declaration ' + s.n);
      if (!up.has(s.n)) {
        up.set(s.n, 1);
        out.push(`var ${s.n}: ${ty};`);
      }
      return s.e === undefined ? '' : `${s.n} = ${s.e};`;
    };
    out.push(whole(text(X.map((s) => lift(s, Y))), text(Y.map((s) => lift(s, X)))));
  };
  const inner = (x, y) => {
    try {
      return merge(x, y, flag, type, depth + 1);
    } catch {
      return whole(x, y);
    }
  };
  while (i < n || j < m) {
    if (i < n && j < m && ka[i] === kb[j]) {
      out.push(A[i].t);
      i++;
      j++;
      continue;
    }
    const X = [],
      Y = [];
    while ((i < n || j < m) && !(i < n && j < m && ka[i] === kb[j])) {
      if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) X.push(A[i++]);
      else Y.push(B[j++]);
    }
    //
    let px = [],
      py = [];
    const flush = () => {
      guard(px, py, i, j);
      px = [];
      py = [];
    };
    const shape = (s) =>
      s.k === 'if'
        ? s.arms.map((r) => (r.c === null ? '' : norm(r.c).replace(/\b(true|false)\b/g, '?'))).join('|')
        : s.k === 'blk'
          ? '{'
          : s.k === 'st' && /^(\w+)\s*=\s*[^=]/.test(s.t)
            ? '=' + word(s.t, 0)
            : null;
    let jy = 0;
    for (const s of X) {
      const sh = shape(s),
        q = sh === null || depth > 4 ? -1 : Y.findIndex((y, k) => k >= jy && shape(y) === sh);
      if (q < 0) {
        px.push(s);
        continue;
      }
      py.push(...Y.slice(jy, q));
      flush();
      jy = q + 1;
      const y = Y[q];
      if (s.k === 'blk') {
        out.push(`{${inner(s.b, y.b)}}`);
        continue;
      }
      if (s.k === 'st') {
        out.push(whole(s.t, y.t));
        continue;
      }
      out.push(
        ifText(
          s.arms.map((r, k) => {
            let c = r.c;
            if (c !== null && norm(c) !== norm(y.arms[k].c)) {
              const u = norm(c).split(/\b(true|false)\b/),
                v = norm(y.arms[k].c).split(/\b(true|false)\b/);
              c = u.map((w, z) => (z % 2 && w !== v[z] ? (w === 'true' ? `(!${flag})` : flag) : w)).join('');
            }
            return { c, b: inner(r.b, y.arms[k].b) };
          }),
        ),
      );
    }
    py.push(...Y.slice(jy));
    flush();
  }
  return text(out);
}

/*                                                   */
export function typer(D, body) {
  const R = new Map(),
    V = new Map();
  const ST = new Set();
  for (const d of D) {
    if (d.k === 'struct') ST.add(d.n);
    const m =
      d.k === 'fn'
        ? /^fn\s+\w+\s*\([^)]*\)\s*->\s*([\w<>]+)\s*\{/.exec(d.b)
        : d.k === 'var'
          ? /^var\s*<[^>]*>\s*\w+\s*:\s*([\w<>]+)\s*[;=]/.exec(d.b)
          : null;
    if (m) R.set(d.n, m[1]);
  }
  const ok = (t) =>
    t && (/^(f32|u32|i32|bool|vec[234][fui]|vec[234]<(f32|u32|i32)>)$/.test(t) || ST.has(t)) ? t : null;
  const ty = (e) => {
    e = e.trim();
    if (/^-?(\d+\.\d*|\.\d+|\d+\.?\d*e[-+]?\d+)f?$|^-?\d+f$/.test(e)) return 'f32';
    if (/^\d+u$/.test(e)) return 'u32';
    if (/^-?\d+i$/.test(e)) return 'i32';
    if (e === 'true' || e === 'false') return 'bool';
    if (/^\w+$/.test(e)) return ok(V.get(e) || R.get(e));
    const m = /^(\w+)\s*\(/.exec(e);
    if (m && close(e, m[0].length - 1, '(', ')') === e.length - 1) {
      const f = m[1],
        A = split(e.slice(m[0].length, -1));
      if (ok(f)) return f;
      if (R.has(f)) return ok(R.get(f));
      if (/^(length|dot|distance)$/.test(f)) return 'f32';
      if (
        /^(dpdx|dpdy|fwidth|normalize|saturate|abs|fract|floor|ceil|round|clamp|min|max|mix|sqrt|inverseSqrt|exp|exp2|log|sin|cos|pow|smoothstep|step|sign|cross|reflect)$/.test(
          f,
        )
      )
        return ty(A[f === 'smoothstep' ? 2 : f === 'step' ? 1 : 0] || '');
      if (f === 'select') return ty(A[0]) || ty(A[1]);
      return null;
    }
    if (e[0] === '(' && close(e, 0, '(', ')') === e.length - 1) return ty(e.slice(1, -1));
    if (/==|!=|&&|\|\||<=|>=|^!/.test(e) && !/\bselect\b/.test(e)) return 'bool';
    if (/[<>=&|]/.test(e)) return null;
    //
    let d = 0,
      a = 0;
    const T = [];
    for (let i = 0; i < e.length; i++) {
      const c = e[i];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') d--;
      else if (!d && i > a && /[-+*/%]/.test(c) && !/[\d.][eE]$/.test(e.slice(a, i))) {
        T.push(e.slice(a, i));
        a = i + 1;
      }
    }
    if (!T.length) return null;
    T.push(e.slice(a));
    const K = T.map((t) => (t.trim() ? ty(t) : null)).filter(Boolean);
    return K.find((t) => t.startsWith('vec')) || (K.every((t) => t === K[0]) ? K[0] || null : null);
  };
  for (const m of body.matchAll(/\b(?:let|var)\s+(\w+)\s*(?::\s*([\w<>]+)\s*)?(?:=\s*([^;]*))?;/g)) {
    const t = m[2] || (m[3] && ty(m[3]));
    if (t) V.set(m[1], t);
  }
  return ty;
}
