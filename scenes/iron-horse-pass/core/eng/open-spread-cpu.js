import { quick } from './open-speed-cpu.js';
//
//
const VEC = ['x', 'y', 'z', 'w'];
class V {
  constructor(a) {
    this.a = a;
  }
  get x() {
    return this.a[0];
  }
  set x(v) {
    this.a[0] = v;
  }
  get y() {
    return this.a[1];
  }
  set y(v) {
    this.a[1] = v;
  }
  get z() {
    return this.a[2];
  }
  set z(v) {
    this.a[2] = v;
  }
  get w() {
    return this.a[3];
  }
  set w(v) {
    this.a[3] = v;
  }
}
for (const p of VEC)
  for (const q of VEC) {
    const i = VEC.indexOf(p),
      j = VEC.indexOf(q);
    Object.defineProperty(V.prototype, p + q, {
      get() {
        return new V([this.a[i], this.a[j]]);
      },
      set(v) {
        this.a[i] = v.a[0];
        this.a[j] = v.a[1];
      },
    });
    for (const r of VEC) {
      const k = VEC.indexOf(r);
      Object.defineProperty(V.prototype, p + q + r, {
        get() {
          return new V([this.a[i], this.a[j], this.a[k]]);
        },
        set(v) {
          this.a[i] = v.a[0];
          this.a[j] = v.a[1];
          this.a[k] = v.a[2];
        },
      });
    }
  }
const isV = (v) => v instanceof V;
const at = (v, i) => (isV(v) ? v.a[i] : v);
const n1 = (f) => (a) => (typeof a === 'number' ? f(a) : isV(a) ? new V(a.a.map(f)) : f(a));
const n2 = (f) => (a, b) =>
  typeof a === 'number' && typeof b === 'number'
    ? f(a, b)
    : isV(a) || isV(b)
      ? new V((isV(a) ? a : b).a.map((_, i) => f(at(a, i), at(b, i))))
      : f(a, b);
const n3 = (f) => (a, b, c) => {
  if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number') return f(a, b, c);
  const v = isV(a) ? a : isV(b) ? b : isV(c) ? c : null;
  return v ? new V(v.a.map((_, i) => f(at(a, i), at(b, i), at(c, i)))) : f(a, b, c);
};
const mk =
  (n) =>
  (...a) => {
    if (!a.length) return new V(new Array(n).fill(0));
    if (a.length === 1 && !isV(a[0])) return new V(new Array(n).fill(a[0]));
    const o = [];
    for (const v of a) isV(v) ? o.push(...v.a) : o.push(v);
    return new V(o.slice(0, n));
  };
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.a.length; i++) s += a.a[i] * b.a[i];
  return s;
};
const len = (a) => (isV(a) ? Math.sqrt(dot(a, a)) : Math.abs(a));
const LIB = {
  _add: n2((a, b) => a + b),
  _sub: n2((a, b) => a - b),
  _mul: n2((a, b) => a * b),
  _div: n2((a, b) => a / b),
  _mod: n2((a, b) => a % b),
  _neg: n1((a) => -a),
  _cp: (a) => (typeof a !== 'number' && isV(a) ? new V(a.a.slice()) : a),
  vec2f: mk(2),
  vec3f: mk(3),
  vec4f: mk(4),
  vec2: mk(2),
  vec3: mk(3),
  vec4: mk(4),
  f32: (a) => +a || 0,
  i32: (a) => Math.trunc(a || 0),
  u32: (a) => Math.trunc(a || 0),
  max: n2(Math.max),
  min: n2(Math.min),
  abs: n1(Math.abs),
  sign: n1(Math.sign),
  exp: n1(Math.exp),
  exp2: n1((a) => 2 ** a),
  log: n1(Math.log),
  log2: n1(Math.log2),
  sqrt: n1(Math.sqrt),
  sin: n1(Math.sin),
  cos: n1(Math.cos),
  tan: n1(Math.tan),
  atan: n1(Math.atan),
  atan2: n2(Math.atan2),
  asin: n1(Math.asin),
  acos: n1(Math.acos),
  floor: n1(Math.floor),
  ceil: n1(Math.ceil),
  round: n1(Math.round),
  fract: n1((a) => a - Math.floor(a)),
  pow: n2(Math.pow),
  saturate: n1(sat),
  clamp: n3((x, a, b) => Math.min(b, Math.max(a, x))),
  mix: n3((a, b, t) => a + (b - a) * t),
  step: n2((e, x) => (x < e ? 0 : 1)),
  smoothstep: n3((a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }),
  select: (a, b, c) => (c ? b : a),
  trunc: n1(Math.trunc),
  inverseSqrt: n1((a) => 1 / Math.sqrt(a)),
  fma: n3((a, b, c) => a * b + c),
  radians: n1((a) => (a * Math.PI) / 180),
  degrees: n1((a) => (a * 180) / Math.PI),
  tanh: n1(Math.tanh),
  sinh: n1(Math.sinh),
  cosh: n1(Math.cosh),
  cross: (a, b) => new V([a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x]),
  dot,
  length: len,
  distance: (a, b) => len(LIB._sub(a, b)),
  normalize: (a) => LIB._div(a, len(a) || 1),
};
const OPS = { '+': '_add', '-': '_sub', '*': '_mul', '/': '_div', '%': '_mod' };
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

export function translate(src) {
  src = src
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/(vec[234])<f32>/g, '$1f')
    .replace(/frame\.envP\[(\d)u?\]\.(\w)/g, (_, i, c) => `_K[${i * 4 + VEC.indexOf(c)}]`);
  const T = src.match(/\d*\.?\d+(?:e[-+]?\d+)?[fiu]?|[A-Za-z_]\w*|\+=|-=|\*=|\/=|\+\+|--|==|!=|<=|>=|&&|\|\||->|\S/g);
  let i = 0;
  const peek = () => T[i],
    eat = (t) => {
      const v = T[i++];
      if (t && v !== t) throw new Error(`want ${t} got ${v} near ${T.slice(i - 6, i + 4).join(' ')}`);
      return v;
    };
  const type = () => {
    eat();
    if (peek() === '<') {
      let d = 0;
      do {
        const t = eat();
        if (t === '<') d++;
        if (t === '>') d--;
      } while (d);
    }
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
  const prim = () => {
    let t = eat(),
      e;
    if (t === '(') {
      e = expr(0);
      eat(')');
      e = `(${e})`;
    } else if (t === '-') return `_neg(${prim()})`;
    else if (t === '!') return `!${prim()}`;
    else if (/^[\d.]/.test(t)) e = t.replace(/[fiu]$/, '');
    else if (/^\w/.test(t)) {
      if (t === 'array' && peek() === '<') {
        i--;
        type();
        e = `[${args().join(',')}]`;
      } else e = peek() === '(' ? `${t}(${args().join(',')})` : t;
    } else throw new Error('bad token ' + t);
    for (;;) {
      if (peek() === '.') {
        eat();
        e += '.' + eat();
      } else if (peek() === '[') {
        eat();
        e += `[${expr(0)}]`;
        eat(']');
      } else return e;
    }
  };
  const expr = (m) => {
    let e = prim();
    for (;;) {
      const o = peek(),
        p = PREC[o];
      if (!p || p <= m) return e;
      eat();
      const r = expr(p);
      e = OPS[o] ? `${OPS[o]}(${e},${r})` : `(${e} ${o} ${r})`;
    }
  };
  const simple = () => {
    const t = peek();
    if (t === 'let' || t === 'var' || t === 'const') {
      eat();
      const n = eat();
      if (peek() === ':') {
        eat();
        type();
      }
      if (peek() === '=') {
        eat();
        return `let ${n}=_cp(${expr(0)})`;
      }
      return `let ${n}=0`;
    }
    const l = prim(),
      o = eat();
    if (o === '=') return `${l}=_cp(${expr(0)})`;
    if (o === '++') return `${l}++`;
    if (o === '--') return `${l}--`;
    if (o.length === 2 && OPS[o[0]]) return `${l}=${OPS[o[0]]}(${l},${expr(0)})`;
    throw new Error('bad stmt ' + o);
  };
  const block = () => {
    eat('{');
    let s = '{';
    while (peek() !== '}') s += stmt();
    eat();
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
      let s = `if(${expr(0)})${block()}`;
      if (peek() === 'else') {
        eat();
        s += 'else ' + stmt();
      }
      return s;
    }
    if (t === 'for') {
      eat();
      eat('(');
      const a = simple();
      eat(';');
      const b = expr(0);
      eat(';');
      const c = simple();
      eat(')');
      return `for(${a};${b};${c})${block()}`;
    }
    if (t === 'return') {
      eat();
      const s = peek() === ';' ? 'return;' : `return ${expr(0)};`;
      eat(';');
      return s;
    }
    if (t === 'while') {
      eat();
      return `while(${expr(0)})${block()}`;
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
    if (peek() === 'var' && T[i + 1] === '<') {
      i += 4;
      T[i] = 'var';
    }
    if (peek() === 'const' || peek() === 'var') {
      out += stmt();
      continue;
    }
    eat('fn');
    const n = eat();
    eat('(');
    const a = [];
    while (peek() !== ')') {
      a.push(eat());
      eat(':');
      type();
      if (peek() === ',') eat();
    }
    eat(')');
    if (peek() === '->') {
      eat();
      type();
    }
    out += `function ${n}(${a.join(',')})${block()}\n`;
  }
  return out;
}
export function compile(src, K, name = 'owMove') {
  try {
    return quick(src, K, name);
  } catch {}
  const keys = Object.keys(LIB);
  const f = new Function('_K', ...keys, translate(src) + `\nreturn ${name};`)(K, ...keys.map((k) => LIB[k]));
  const g = (x, y, z) => f(new V([x, y, z])).a;
  const r = g(300, 100, -400);
  if (!r || r.length !== 3 || !r.every(Number.isFinite)) throw new Error('bad result');
  return g;
}
