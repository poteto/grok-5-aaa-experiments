//
//
const C = 'xyzw';
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const F = {
  max: Math.max,
  min: Math.min,
  abs: Math.abs,
  sign: Math.sign,
  exp: Math.exp,
  exp2: (a) => 2 ** a,
  log: Math.log,
  log2: Math.log2,
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  atan: Math.atan,
  atan2: Math.atan2,
  asin: Math.asin,
  acos: Math.acos,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  fract: (a) => a - Math.floor(a),
  pow: Math.pow,
  saturate: sat,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
  mix: (a, b, t) => a + (b - a) * t,
  step: (e, x) => (x < e ? 0 : 1),
  smoothstep: (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  trunc: Math.trunc,
  inverseSqrt: (a) => 1 / Math.sqrt(a),
  fma: (a, b, c) => a * b + c,
  radians: (a) => (a * Math.PI) / 180,
  degrees: (a) => (a * 180) / Math.PI,
  tanh: Math.tanh,
  sinh: Math.sinh,
  cosh: Math.cosh,
  f32: (a) => +a || 0,
  i32: (a) => Math.trunc(a || 0),
  u32: (a) => Math.trunc(a || 0),
};
const PREC = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '>': 4,
  '<=': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
};
const no = (m) => {
  throw new Error(m);
};
const TY = { f32: 1, i32: 1, u32: 1, bool: 0, vec2f: 2, vec3f: 3, vec4f: 4, vec2: 2, vec3: 3, vec4: 4 };

export function quick(src, K, name = 'owMove') {
  src = src
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/(vec[234])<f32>/g, '$1f')
    .replace(/frame\.envP\[(\d)u?\]\.(\w)/g, (_, i, c) => `_K${i * 4 + C.indexOf(c)}`);
  const T = src.match(/\d*\.?\d+(?:e[-+]?\d+)?[fiu]?|[A-Za-z_]\w*|\+=|-=|\*=|\/=|\+\+|--|==|!=|<=|>=|&&|\|\||->|\S/g);
  let i = 0,
    uid = 0;
  const peek = () => T[i],
    eat = (t) => {
      const v = T[i++];
      if (t && v !== t) no(`want ${t} got ${v}`);
      return v;
    };
  const type = () => {
    const t = TY[eat()];
    if (t === undefined) no('type');
    return t;
  };
  const sig = {};
  for (let k = 0; k < T.length; k++)
    if (T[k] === 'fn') {
      i = k + 1;
      const n = eat();
      eat('(');
      const a = [];
      while (peek() !== ')') {
        const v = eat();
        eat(':');
        a.push([v, type()]);
        if (peek() === ',') eat();
      }
      eat(')');
      let r = 0;
      if (peek() === '->') {
        eat();
        r = type();
      }
      sig[n] = { a, r };
    }
  i = 0;
  let G = new Map(),
    S = G;
  const E = (c, t, o) => ({ c, t, ...o });
  const at = (e, k) => (e.t > 1 ? (e.v ? e.v[k] : `${e.c}[${k}]`) : e.c);
  const vec = (v) => E(`[${v.join(',')}]`, v.length, { v });
  const hold = (e, pre) => {
    if (e.v || e.s || e.k !== undefined) return e;
    const n = `_${uid++}`;
    pre.push([n, e.c]);
    return E(n, e.t, { s: 1 });
  };
  const wrap = (pre, e) => (pre.length ? E(`((${pre.map((p) => p[0])})=>${e.c})(${pre.map((p) => p[1])})`, e.t) : e);
  const each = (es, f) => {
    const n = Math.max(...es.map((e) => e.t));
    if (n <= 1) return E(f(es.map((e) => e.c)), 1);
    const pre = [],
      h = es.map((e) => hold(e, pre)),
      v = [];
    for (let k = 0; k < n; k++) v.push(f(h.map((e) => at(e, k))));
    return wrap(pre, vec(v));
  };
  const args = () => {
    eat('(');
    const a = [];
    while (peek() !== ')') {
      a.push(expr(0));
      if (peek() === ',') eat();
    }
    eat(')');
    return a;
  };
  const dotc = (a, b) => '(' + Array.from({ length: a.t }, (_, k) => `${at(a, k)}*${at(b, k)}`).join('+') + ')';
  const call = (n, a) => {
    if (sig[n]) return E(`$${n}(${a.map((e) => e.c)})`, sig[n].r);
    if (TY[n] > 1) {
      const t = TY[n];
      if (!a.length) return vec(Array(t).fill('0'));
      const pre = [],
        h = a.map((e) => hold(e, pre));
      if (h.length === 1 && h[0].t <= 1) return wrap(pre, vec(Array(t).fill(h[0].c)));
      const v = h.flatMap((e) => (e.t > 1 ? Array.from({ length: e.t }, (_, k) => at(e, k)) : [e.c]));
      return wrap(pre, vec(v.slice(0, t)));
    }
    if (n === 'select') return E(`(${a[2].c}?${a[1].c}:${a[0].c})`, a[0].t);
    if (n === 'length' && a[0].t <= 1) return E(`Math.abs(${a[0].c})`, 1);
    if (n === 'dot' || n === 'length' || n === 'distance' || n === 'normalize') {
      const pre = [],
        h = a.map((e) => hold(e, pre));
      let r;
      if (n === 'dot') r = E(dotc(h[0], h[1]), 1);
      else if (n === 'length') r = E(`Math.sqrt(${dotc(h[0], h[0])})`, 1);
      else if (n === 'distance') {
        const d = hold(
          each(h, ([x, y]) => `(${x}-${y})`),
          pre,
        );
        r = E(`Math.sqrt(${dotc(d, d)})`, 1);
      } else {
        const l = hold(E(`(Math.sqrt(${dotc(h[0], h[0])})||1)`, 1), pre);
        r = each([h[0], l], ([x, y]) => `(${x}/${y})`);
      }
      return wrap(pre, r);
    }
    if (!F[n]) no(n);
    const f = n === 'max' || n === 'min' || n === 'abs' || n === 'sqrt' ? `Math.${n}` : `_${n}`;
    return each(a, (x) => `${f}(${x})`);
  };
  const prim = () => {
    const t = eat();
    let e;
    if (t === '(') {
      e = expr(0);
      eat(')');
      e = { ...e, c: `(${e.c})`, l: 0 };
    } else if (t === '-') return each([prim()], ([x]) => `(-${x})`);
    else if (t === '!') return E(`!${prim().c}`, 0);
    else if (/^[\d.]/.test(t)) e = E(t.replace(/[fiu]$/, ''), 1, { k: 1 });
    else if (t === 'true' || t === 'false') e = E(t, 0);
    else if (/^_K\d+$/.test(t)) e = E(`_K[${t.slice(2)}]`, 1, { s: 1 });
    else if (/^\w/.test(t)) {
      if (peek() === '(') e = call(t, args());
      else {
        if (!S.has(t)) no(t);
        e = E('$' + t, S.get(t), { s: 1, l: '$' + t });
      }
    } else no(t);
    while (peek() === '.') {
      eat();
      const w = eat(),
        ix = [...w].map((c) => C.indexOf(c));
      if (e.t < 2 || ix.some((k) => k < 0)) no(w);
      const pre = [],
        h = hold(e, pre),
        v = ix.map((k) => at(h, k));
      e = wrap(pre, v.length === 1 ? E(v[0], 1, { s: 1, l: e.l && v[0] }) : { ...vec(v), l: e.l && v });
    }
    if (peek() === '[') no('index');
    return e;
  };
  const expr = (m) => {
    let e = prim();
    for (;;) {
      const o = peek(),
        p = PREC[o];
      if (!p || p <= m) return e;
      eat();
      const r = expr(p);
      e = p >= 5 ? each([e, r], ([x, y]) => `(${x}${o}${y})`) : E(`(${e.c} ${o} ${r.c})`, 0);
    }
  };
  const own = (e) => (e.t > 1 && !e.v ? `${e.c}.slice()` : e.c);
  const simple = () => {
    const t = peek();
    if (t === 'let' || t === 'var' || t === 'const') {
      eat();
      const n = eat();
      let ty;
      if (peek() === ':') {
        eat();
        ty = type();
      }
      if (peek() !== '=') {
        S.set(n, ty);
        return `let $${n}=${ty > 1 ? `[${Array(ty).fill(0)}]` : 0}`;
      }
      eat();
      const e = expr(0);
      S.set(n, e.t);
      return `let $${n}=${t === 'var' ? own(e) : e.c}`;
    }
    const l = prim(),
      o = eat();
    if (!l.l) no('lhs');
    if (o === '++' || o === '--') return `${l.l}${o}`;
    const r = expr(0),
      op = o === '=' ? '' : o.length === 2 && '+-*/'.includes(o[0]) ? o[0] : no(o);
    const v = op ? each([l, r], ([x, y]) => `(${x}${op}${y})`) : r;
    if (Array.isArray(l.l)) return `{const _t=${v.c};${l.l.map((x, k) => `${x}=_t[${k}]`).join(';')}}`;
    return `${l.l}=${own(v)}`;
  };
  const block = () => {
    eat('{');
    const o = S;
    S = new Map(o);
    let s = '{';
    while (peek() !== '}') s += stmt();
    eat();
    S = o;
    return s + '}';
  };
  const stmt = () => {
    const t = peek();
    if (t === '{') return block();
    if (t === ';') {
      eat();
      return '';
    }
    if (t === 'if') {
      eat();
      let s = `if(${expr(0).c})${block()}`;
      if (peek() === 'else') {
        eat();
        s += 'else ' + stmt();
      }
      return s;
    }
    if (t === 'for') {
      eat();
      eat('(');
      const o = S;
      S = new Map(o);
      const a = simple();
      eat(';');
      const b = expr(0).c;
      eat(';');
      const c = simple();
      eat(')');
      const r = `for(${a};${b};${c})${block()}`;
      S = o;
      return r;
    }
    if (t === 'return') {
      eat();
      const s = peek() === ';' ? 'return;' : `return ${expr(0).c};`;
      eat(';');
      return s;
    }
    if (t === 'while') {
      eat();
      return `while(${expr(0).c})${block()}`;
    }
    if (t === 'break' || t === 'continue') {
      eat();
      eat(';');
      return t + ';';
    }
    const s = simple();
    eat(';');
    return s + ';';
  };
  let out = '';
  while (i < T.length) {
    if (peek() === 'const') {
      out += stmt();
      continue;
    }
    eat('fn');
    const n = eat(),
      g = sig[n];
    while (peek() !== '{') eat();
    S = new Map([...G, ...g.a]);
    out += `function $${n}(${g.a.map((a) => '$' + a[0])})${block()}\n`;
    S = G;
  }
  const keys = Object.keys(F);
  const f = new Function('_K', ...keys.map((k) => '_' + k), out + `\nreturn $${name};`)(K, ...keys.map((k) => F[k]));
  const g = (x, y, z) => f([x, y, z]);
  const r = g(300, 100, -400);
  if (!r || r.length !== 3 || !r.every(Number.isFinite)) no('bad result');
  return g;
}
