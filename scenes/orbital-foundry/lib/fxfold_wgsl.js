//
//
//
//
//
//

//
const TOK =
  /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fhiu]?)|([A-Za-z_]\w*)|(->|<<=|>>=|&&|\|\||==|!=|<=|>=|\+\+|--|<<|>>|[-+*\/%&|^]=|[-+*\/%&|^!<>=~?:;,.(){}\[\]@])/y;
function lex(src) {
  const T = [];
  TOK.lastIndex = 0;
  while (TOK.lastIndex < src.length) {
    const at = TOK.lastIndex,
      m = TOK.exec(src);
    if (!m) throw new Error('fold: cannot read ' + src.slice(at, at + 20));
    if (m[1] || m[2] || m[3]) T.push({ s: m[0], k: m[1] ? 'n' : m[2] ? 'i' : 'p', a: at, b: TOK.lastIndex });
  }
  T.push({ s: '', k: 'e', a: src.length, b: src.length });
  return T;
}

const TEMPLATE = new Set([
  'array',
  'var',
  'ptr',
  'bitcast',
  'vec2',
  'vec3',
  'vec4',
  'mat2x2',
  'mat2x3',
  'mat2x4',
  'mat3x2',
  'mat3x3',
  'mat3x4',
  'mat4x2',
  'mat4x3',
  'mat4x4',
  'atomic',
  'binding_array',
  'texture_external',
  'texture_1d',
  'texture_2d',
  'texture_2d_array',
  'texture_3d',
  'texture_cube',
  'texture_cube_array',
  'texture_multisampled_2d',
  'texture_storage_1d',
  'texture_storage_2d',
  'texture_storage_2d_array',
  'texture_storage_3d',
]);
const BIN = [
  ['||'],
  ['&&'],
  ['|'],
  ['^'],
  ['&'],
  ['==', '!=', '<', '>', '<=', '>='],
  ['<<', '>>'],
  ['+', '-'],
  ['*', '/', '%'],
];
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

class Parser {
  constructor(T) {
    this.T = T;
    this.i = 0;
  }
  get t() {
    return this.T[this.i];
  }
  is(s) {
    return this.T[this.i].s === s && this.T[this.i].k !== 'n';
  }
  eat(s) {
    if (this.T[this.i].s !== s) throw new Error(`fold: expected ${s} at ${this.T[this.i].a}, got ${this.T[this.i].s}`);
    return this.T[this.i++];
  }
  opt(s) {
    if (this.is(s)) {
      this.i++;
      return true;
    }
    return false;
  }
  //
  skip(open, close) {
    let d = 0;
    do {
      const t = this.T[this.i++],
        s = t.s;
      if (!s) throw new Error('fold: unbalanced');
      if (s === open) d++;
      else if (s === close) d--;
      else if (close === '>' && s === '>>') {
        d -= 2;
        //
        if (d < 0) {
          this.T.splice(this.i - 1, 1, { s: '>', k: 'p', a: t.a, b: t.a + 1 }, { s: '>', k: 'p', a: t.a + 1, b: t.b });
        }
      }
    } while (d > 0);
  }
  type() {
    const a = this.i;
    const n = this.T[this.i++].s;
    if (this.is('<') && TEMPLATE.has(n)) this.skip('<', '>');
    return this.T.slice(a, this.i)
      .map((t) => t.s)
      .join('');
  }
  attrs() {
    const out = [];
    while (this.is('@')) {
      this.i++;
      out.push(this.T[this.i++].s);
      if (this.is('(')) this.skip('(', ')');
    }
    return out;
  }
  module() {
    const M = { fns: new Map(), items: [] };
    while (this.t.k !== 'e') {
      const a = this.i,
        attrs = this.attrs(),
        kw = this.t.s;
      let it = { a, kw, attrs };
      if (kw === ';') {
        this.i++;
        continue;
      }
      if (kw === 'fn') {
        this.i++;
        it.name = this.T[this.i++].s;
        this.eat('(');
        it.params = [];
        while (!this.is(')')) {
          this.attrs();
          const n = this.T[this.i++].s;
          this.eat(':');
          it.params.push({ n, ty: this.type() });
          if (!this.opt(',')) break;
        }
        this.eat(')');
        if (this.opt('->')) {
          this.attrs();
          it.ret = this.type();
        }
        const b0 = this.i;
        try {
          it.body = this.block();
        } catch (e) {
          if (!this.lenient) throw e;
          this.i = b0;
          this.attrs();
          const s0 = this.i;
          this.skip('{', '}');
          it.body = { k: 'block', a: b0, b: this.i, list: [this.opaque(s0 + 1, this.i - 1)] };
        }
        M.fns.set(it.name, it);
      } else if (kw === 'struct') {
        this.i++;
        it.name = this.T[this.i++].s;
        this.skip('{', '}');
        this.opt(';');
      } else if (kw === 'var' || kw === 'const' || kw === 'override' || kw === 'let') {
        this.i++;
        if (this.is('<')) {
          const q = this.i;
          this.skip('<', '>');
          it.space = this.T[q + 1].s;
        }
        it.name = this.T[this.i++].s;
        if (this.opt(':')) it.ty = this.type();
        if (this.opt('=')) {
          const e0 = this.i;
          try {
            it.init = this.expr();
            this.eat(';');
          } catch (e) {
            if (!this.lenient) throw e;
            this.i = e0;
            it.init = null;
            it.odd = true;
            while (!this.is(';')) {
              if (this.t.k === 'e') throw e;
              this.i++;
            }
            this.i++;
          }
        } else this.eat(';');
      } else {
        while (!this.is(';')) {
          if (this.t.k === 'e') throw new Error('fold: open');
          this.i++;
        }
        this.i++;
      }
      it.b = this.i;
      M.items.push(it);
    }
    return M;
  }
  block() {
    const a = this.i;
    this.attrs();
    this.eat('{');
    const list = [];
    while (!this.is('}')) {
      if (!this.lenient) {
        list.push(this.stmt());
        continue;
      }
      const s0 = this.i;
      try {
        list.push(this.stmt());
      } catch (e) {
        this.i = s0;
        this.attrs();
        this.pass();
        list.push(this.opaque(s0, this.i));
      }
    }
    this.i++;
    return { k: 'block', a, b: this.i, list };
  }
  //
  pass() {
    const s = this.t.s;
    if (s === 'if' || s === 'for' || s === 'while' || s === 'switch' || s === 'loop' || s === '{') {
      for (;;) {
        while (!this.is('{')) {
          if (this.t.k === 'e' || this.is('}')) throw new Error('fold: open');
          if (this.is('(')) this.skip('(', ')');
          else this.i++;
        }
        this.skip('{', '}');
        if (s !== 'if' || !this.is('else')) return;
        this.i++;
      }
    }
    while (!this.is(';')) {
      if (this.t.k === 'e' || this.is('}') || this.is('{')) throw new Error('fold: open');
      this.i++;
    }
    this.i++;
  }
  //
  opaque(a, b) {
    const ids = new Set(),
      decl = [];
    let ret = false,
      jump = false,
      d = 0;
    for (let i = a; i < b; i++) {
      const t = this.T[i];
      if (t.s === '{' || t.s === '(') d++;
      else if (t.s === '}' || t.s === ')') d--;
      if (t.k !== 'i') continue;
      if (!d && (t.s === 'let' || t.s === 'var' || t.s === 'const') && this.T[i + 1]?.k === 'i')
        decl.push(this.T[i + 1].s);
      if (t.s === 'return') ret = true;
      else if (t.s === 'break' || t.s === 'continue') jump = true;
      else if (this.T[i - 1]?.s !== '.') ids.add(t.s);
    }
    return { k: 'opaque', a, b, ids, decl, ret, jump };
  }
  stmt() {
    const a = this.i;
    this.attrs();
    const s = this.t.s,
      done = (o) => Object.assign(o, { a, b: this.i });
    if (s === '{') return this.block();
    if (s === ';') {
      this.i++;
      return done({ k: 'nop' });
    }
    if (s === 'if') return this.ifS();
    if (s === 'let' || s === 'var' || s === 'const') {
      this.i++;
      if (this.is('<')) this.skip('<', '>');
      const n = this.T[this.i++].s;
      let ty = null,
        e = null;
      if (this.opt(':')) ty = this.type();
      if (this.opt('=')) e = this.expr();
      this.eat(';');
      return done({ k: s === 'var' ? 'var' : 'let', n, ty, e });
    }
    if (s === 'return') {
      this.i++;
      const e = this.is(';') ? null : this.expr();
      this.eat(';');
      return done({ k: 'return', e });
    }
    if (s === 'break' || s === 'continue' || s === 'discard') {
      this.i++;
      if (!this.is(';')) throw new Error('fold: ' + s);
      this.i++;
      return done({ k: s });
    }
    if (s === 'for') {
      this.i++;
      this.eat('(');
      const init = this.is(';') ? null : this.simple();
      this.eat(';');
      const c = this.is(';') ? null : this.expr();
      this.eat(';');
      const upd = this.is(')') ? null : this.simple();
      this.eat(')');
      return done({ k: 'loop', init, c, upd, body: this.block() });
    }
    if (s === 'while') {
      this.i++;
      const c = this.expr();
      return done({ k: 'loop', c, body: this.block() });
    }
    if (s === 'switch') {
      this.i++;
      const c = this.expr();
      this.attrs();
      this.eat('{');
      const cases = [];
      while (!this.is('}')) {
        const sel = [];
        let dflt = false;
        if (this.opt('default')) dflt = true;
        else {
          this.eat('case');
          for (;;) {
            if (this.opt('default')) dflt = true;
            else sel.push(this.expr());
            if (!this.opt(',') || this.is(':') || this.is('{')) break;
          }
        }
        this.opt(':');
        cases.push({ sel, dflt, body: this.block() });
      }
      this.i++;
      return done({ k: 'switch', c, cases });
    }
    if (s === 'loop' || s === 'const_assert') {
      if (!this.lenient) throw new Error('fold: unsupported ' + s);
      this.pass();
      return this.opaque(a, this.i);
    }
    const o = this.simple();
    this.eat(';');
    return done(o);
  }
  ifS() {
    const a = this.i;
    this.eat('if');
    const c = this.expr(),
      then = this.block();
    let other = null;
    if (this.opt('else')) other = this.is('if') ? this.ifS() : this.block();
    return { k: 'if', a, b: this.i, c, then, other };
  }
  simple() {
    const a = this.i;
    if (this.is('var')) {
      this.i++;
      const n = this.T[this.i++].s;
      let ty = null,
        e = null;
      if (this.opt(':')) ty = this.type();
      if (this.opt('=')) e = this.expr();
      return { k: 'var', n, ty, e, a, b: this.i };
    }
    const l = this.expr(),
      op = this.t.s;
    if (ASSIGN.has(op)) {
      this.i++;
      return { k: 'set', op, l, e: this.expr(), a, b: this.i };
    }
    if (op === '++' || op === '--') {
      this.i++;
      return { k: 'set', op, l, e: null, a, b: this.i };
    }
    return { k: 'call', e: l, a, b: this.i };
  }
  expr(lv = 0) {
    if (lv === BIN.length) return this.unary();
    let l = this.expr(lv + 1);
    while (this.t.k === 'p' && BIN[lv].includes(this.t.s)) {
      const op = this.T[this.i++].s,
        r = this.expr(lv + 1);
      l = { k: 'bin', op, l, r, a: l.a, b: this.i };
    }
    return l;
  }
  unary() {
    const a = this.i,
      s = this.t.s;
    if (this.t.k === 'p' && (s === '-' || s === '!' || s === '~' || s === '&' || s === '*')) {
      this.i++;
      return { k: 'un', op: s, e: this.unary(), a, b: this.i };
    }
    let e = this.prim();
    for (;;) {
      if (this.opt('.')) e = { k: 'mem', e, n: this.T[this.i++].s, a, b: this.i };
      else if (this.opt('[')) {
        const i = this.expr();
        this.eat(']');
        e = { k: 'idx', e, i, a, b: this.i };
      } else return e;
    }
  }
  prim() {
    const a = this.i,
      t = this.t;
    if (t.k === 'n') {
      this.i++;
      return { k: 'num', s: t.s, a, b: this.i };
    }
    if (t.s === '(') {
      this.i++;
      const e = this.expr();
      this.eat(')');
      return { k: 'par', e, a, b: this.i };
    }
    if (t.k !== 'i') throw new Error(`fold: unexpected ${t.s} at ${t.a}`);
    this.i++;
    if (t.s === 'true' || t.s === 'false') return { k: 'bool', v: t.s === 'true', a, b: this.i };
    let ty = t.s;
    if (this.is('<') && TEMPLATE.has(t.s)) {
      this.i--;
      ty = this.type();
    }
    if (this.opt('(')) {
      const args = [];
      while (!this.is(')')) {
        args.push(this.expr());
        if (!this.opt(',')) break;
      }
      this.eat(')');
      return { k: 'fn', n: t.s, ty, args, a, b: this.i };
    }
    return { k: 'id', n: t.s, a, b: this.i };
  }
}

//
const F = (v, d) => (Number.isFinite(v) ? { t: 'f', v: Math.fround(v), d } : null);
const B = (v, d) => ({ t: 'b', v: !!v, d });
const I = (t, v, d) =>
  Number.isInteger(v) && (t === 'u' ? v >= 0 && v < 4294967296 : Math.abs(v) < 2147483648) ? { t, v, d } : null;
const V = (e) => (e.some(Boolean) ? { t: 'v', e, d: e.some((x) => x?.d) } : null);
const num = (x) => x && (x.t === 'f' || x.t === 'i' || x.t === 'u');
const dep = (...a) => a.some((x) => x?.d);
const mark = (x, d) =>
  !x || !d || x.d ? x : x.t === 'v' ? { t: 'v', e: x.e.map((y) => mark(y, true)), d: true } : { ...x, d: true };
const SW = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const VEC = /^vec([234])(?:([fiub])|<(\w+)>)?$/;
const scalarOf = (ty) =>
  ty === 'f32' || ty === 'f'
    ? 'f'
    : ty === 'u32' || ty === 'u'
      ? 'u'
      : ty === 'i32' || ty === 'i'
        ? 'i'
        : ty === 'bool' || ty === 'b'
          ? 'b'
          : null;
const zero = (t) => (t === 'f' ? F(0) : t === 'b' ? B(false) : I(t, 0));
function conv(x, t) {
  if (!x || !t) return null;
  if (x.t === t) return x;
  if (t === 'f' && num(x)) return F(x.v, x.d);
  if ((t === 'i' || t === 'u') && (x.t === 'i' || x.t === 'u')) return I(t, x.v, x.d);
  return null;
}
function typed(x, ty) {
  if (!ty) return x;
  const s = scalarOf(ty);
  if (s) return conv(x, s);
  const m = VEC.exec(ty);
  if (m && x?.t === 'v' && x.e.length === +m[1]) {
    const t = scalarOf(m[2] || m[3]);
    return V(x.e.map((y) => conv(y, t)));
  }
  return null;
}
function zeroOf(ty) {
  const s = scalarOf(ty);
  if (s) return zero(s);
  const m = VEC.exec(ty || '');
  if (!m) return null;
  const t = scalarOf(m[2] || m[3]);
  return t ? V(Array.from({ length: +m[1] }, () => zero(t))) : null;
}
const literal = (s) => {
  if (/^0[xX]/.test(s)) return I(/u$/.test(s) ? 'u' : 'i', parseInt(s, 16));
  if (/u$/.test(s)) return I('u', +s.slice(0, -1));
  if (/i$/.test(s)) return I('i', +s.slice(0, -1));
  if (/h$/.test(s)) return null;
  return /[.eEf]/.test(s) ? F(parseFloat(s)) : I('i', +s);
};
const PURE = new Set(
  'abs acos asin atan atan2 ceil clamp cos cross degrees distance dot exp exp2 faceForward floor fma fract inverseSqrt length log log2 max min mix normalize pow radians reflect refract round saturate sign sin smoothstep sqrt step tan tanh trunc all any select countOneBits countLeadingZeros countTrailingZeros firstLeadingBit firstTrailingBit reverseBits extractBits insertBits dot4I8Packed dot4U8Packed pack4x8snorm pack4x8unorm pack2x16snorm pack2x16unorm pack2x16float unpack4x8snorm unpack4x8unorm unpack2x16snorm unpack2x16unorm unpack2x16float transpose determinant textureSampleLevel textureSampleCompareLevel textureLoad textureDimensions textureNumLevels arrayLength bitcast f32 i32 u32 bool f16 ldexp frexp modf quantizeToF16'.split(
    ' ',
  ),
);

const root = (e) => {
  while (e && (e.k === 'mem' || e.k === 'idx' || e.k === 'par')) e = e.e;
  return e?.k === 'id' ? e.n : null;
};
const kids = (e) =>
  !e ? [] : e.k === 'bin' ? [e.l, e.r] : e.k === 'idx' ? [e.e, e.i] : e.k === 'fn' ? e.args : e.e ? [e.e] : [];
const walkE = (e, f) => {
  if (!e) return;
  f(e);
  for (const c of kids(e)) walkE(c, f);
};
function walkS(s, f) {
  if (!s) return;
  f(s);
  if (s.k === 'block') for (const c of s.list) walkS(c, f);
  else if (s.k === 'if') {
    walkS(s.then, f);
    walkS(s.other, f);
  } else if (s.k === 'loop') {
    walkS(s.init, f);
    walkS(s.upd, f);
    walkS(s.body, f);
  } else if (s.k === 'switch') for (const c of s.cases) walkS(c.body, f);
}
//
function writes(s, out = new Set()) {
  walkS(s, (q) => {
    if (q.k === 'opaque') {
      for (const n of q.ids) out.add(n);
      return;
    }
    if (q.k === 'set') {
      const r = root(q.l);
      if (r) out.add(r);
    }
    for (const e of [q.e, q.c, q.l])
      walkE(e, (x) => {
        if (x.k === 'un' && x.op === '&') {
          const r = root(x.e);
          if (r) out.add(r);
        }
      });
  });
  return out;
}

class Scope {
  constructor(up) {
    this.up = up;
    this.m = new Map();
  }
  get(n) {
    for (let s = this; s; s = s.up) {
      const v = s.m.get(n);
      if (v) return v;
    }
    return null;
  }
}

//
function floatLit(v) {
  if (Number.isInteger(v) && Math.abs(v) < 1e9) return (Object.is(v, -0) ? '-0.0' : v.toFixed(1)) + 'f';
  for (let n = 6; n < 9; n++) {
    const s = String(+v.toPrecision(n));
    if (Math.fround(+s) === v) return s + 'f';
  }
  return String(+v.toPrecision(9)) + 'f';
}

//
//
//
//
//
const parsed = new Map();
export const forgetParsed = () => parsed.clear();
function parse(src, strict) {
  const hit = parsed.get(src);
  if (hit && !(strict && hit.M.lenient)) {
    for (const it of hit.M.items) delete it.val;
    return hit;
  }
  let T = lex(src),
    M;
  try {
    M = new Parser(T).module();
  } catch (e) {
    //
    if (strict) throw e;
    T = lex(src);
    const P = new Parser(T);
    P.lenient = true;
    M = P.module();
    M.lenient = true;
  }
  if (parsed.size >= 4) parsed.delete(parsed.keys().next().value);
  parsed.set(src, { T, M });
  return { T, M };
}

export function fold(src, entry, known, opt = {}) {
  const { T, M } = parse(src, opt.strict);
  if (!M.fns.has(entry)) return null;
  const text = (n) => src.slice(T[n.a].a, T[n.b - 1].b);
  const glob = new Map();
  for (const it of M.items) if (it.kw !== 'fn' && it.kw !== 'struct' && it.name) glob.set(it.name, it);
  const structs = new Set(M.items.filter((i) => i.kw === 'struct').map((i) => i.name));
  //
  const calls = new Map(),
    own = new Map();
  for (const f of M.fns.values()) {
    const c = new Set();
    let bad = false;
    const local = new Set(f.params.map((p) => p.n));
    walkS(f.body, (q) => {
      if (q.k === 'let' || q.k === 'var') local.add(q.n);
    });
    walkS(f.body, (q) => {
      if (q.k === 'opaque') {
        bad = true;
        for (const n of q.ids) if (M.fns.has(n)) c.add(n);
        return;
      }
      if (q.k === 'set') {
        const r = root(q.l);
        if (r !== '_' && (!r || !local.has(r) || glob.has(r))) bad = true;
      }
      if (q.k === 'discard') bad = true;
      for (const e of [q.e, q.c, q.l])
        walkE(e, (x) => {
          if (x.k === 'fn') {
            if (M.fns.has(x.n)) c.add(x.n);
            else if (!builtin(x.n)) bad = true;
          }
        });
    });
    calls.set(f.name, c);
    own.set(f.name, bad);
  }
  function builtin(n) {
    return PURE.has(n) || structs.has(n) || VEC.test(n) || /^mat\d/.test(n) || n === 'array';
  }
  const impure = new Set([...own].filter(([, b]) => b).map(([n]) => n));
  for (let ch = true; ch;) {
    ch = false;
    for (const [n, c] of calls)
      if (!impure.has(n))
        for (const k of c)
          if (impure.has(k)) {
            impure.add(n);
            ch = true;
            break;
          }
  }
  const pure = (e) => {
    let ok = true;
    walkE(e, (x) => {
      if (x.k === 'fn' && (M.fns.has(x.n) ? impure.has(x.n) : !builtin(x.n))) ok = false;
    });
    return ok;
  };
  let fixed = new Map(); //
  let memo = new Map();
  //
  const once = new Map();
  let onceOn = false;
  const gval = (n) => {
    if (fixed.has(n)) return fixed.get(n);
    if (onceOn && once.has(n)) return once.get(n);
    const g = glob.get(n);
    if (!g || g.kw !== 'const' || !g.init) return null;
    if (!('val' in g)) {
      g.val = null;
      g.val = typed(ev(g.init, new Scope(null)), g.ty);
    }
    return g.val;
  };
  //
  const pathOf = (e, sc) => {
    if (e.k === 'id') {
      if (sc.get(e.n)) return null;
      const g = glob.get(e.n);
      return g?.space === 'uniform' || (g?.space === 'storage' && opt.store?.has(e.n)) ? [e.n] : null;
    }
    if (e.k === 'par') return pathOf(e.e, sc);
    if (e.k === 'mem') {
      const p = pathOf(e.e, sc);
      return p && [...p, e.n];
    }
    if (e.k === 'idx') {
      const p = pathOf(e.e, sc);
      if (!p) return null;
      const i = ev(e.i, sc);
      return i && (i.t === 'i' || i.t === 'u') ? [...p, i.v] : null;
    }
    return null;
  };
  const ALL = [0, 1, 2, 3];
  const rowOf = (p, comps) => {
    const row = known(p, comps);
    if (!row) return null;
    const t = row.t || 'f';
    const e = row.map((v) => (v === undefined ? null : t === 'f' ? F(v, true) : I(t, v, true)));
    return e.length === 1 ? e[0] : V(e);
  };
  const uni = (e, sc) => {
    const p = pathOf(e, sc);
    if (!p) return null;
    const row = rowOf(p, ALL);
    if (row) return row;
    if (known.has?.(p)) return null;
    const last = p[p.length - 1];
    if (typeof last === 'string' && /^[xyzwrgba]{1,4}$/.test(last)) {
      const r = rowOf(
        p.slice(0, -1),
        [...last].map((c) => SW[c]),
      );
      return r?.t === 'v' ? pick(r, last) : null;
    }
    return null;
  };
  const pick = (x, n) => {
    if (!x || x.t !== 'v' || !/^[xyzwrgba]{1,4}$/.test(n)) return null;
    const e = [...n].map((c) => x.e[SW[c]] || null);
    return n.length === 1 ? e[0] : V(e);
  };
  function bin(op, l, r) {
    if (op === '&&' || op === '||') {
      const want = op === '||';
      if (l?.t === 'b' && l.v === want) return l;
      if (r?.t === 'b' && r.v === want) return r;
      if (l?.t === 'b' && r?.t === 'b') return B(!want, dep(l, r));
      return null;
    }
    //
    if (op === '*' && (!l || !r)) {
      const k = l || r;
      return k?.t === 'f' && k.v === 0 && k.d ? F(0, true) : null;
    }
    if (
      opt.pass &&
      op === '*' &&
      (l?.t === 'v' || r?.t === 'v') &&
      (!l || l.t === 'v' || num(l)) &&
      (!r || r.t === 'v' || num(r))
    ) {
      const n = (l?.t === 'v' ? l : r).e.length,
        at = (x, i) => (x?.t === 'v' ? x.e[i] : x);
      return V(Array.from({ length: n }, (_, i) => bin('*', at(l, i), at(r, i))));
    }
    if (!num(l) || !num(r)) {
      if ((op === '==' || op === '!=') && l?.t === 'b' && r?.t === 'b')
        return B((l.v === r.v) === (op === '=='), dep(l, r));
      return null;
    }
    const a = l.v,
      b = r.v,
      d = dep(l, r),
      t = l.t === 'f' || r.t === 'f' ? 'f' : l.t === 'u' || r.t === 'u' ? 'u' : 'i';
    switch (op) {
      case '==':
        return B(a === b, d);
      case '!=':
        return B(a !== b, d);
      case '<':
        return B(a < b, d);
      case '>':
        return B(a > b, d);
      case '<=':
        return B(a <= b, d);
      case '>=':
        return B(a >= b, d);
      case '+':
        return t === 'f' ? F(a + b, d) : I(t, a + b, d);
      case '-':
        return t === 'f' ? F(a - b, d) : I(t, a - b, d);
      case '*':
        return t === 'f' ? F(a * b, d) : I(t, a * b, d);
      case '/':
        return t === 'f' ? (b ? F(a / b, d) : null) : b > 0 && a >= 0 ? I(t, Math.floor(a / b), d) : null;
      case '%':
        return t !== 'f' && b > 0 && a >= 0 ? I(t, a % b, d) : null;
      case '&':
        return t !== 'f' ? I(t, t === 'u' ? (a & b) >>> 0 : a & b, d) : null;
      case '|':
        return t !== 'f' ? I(t, t === 'u' ? (a | b) >>> 0 : a | b, d) : null;
      case '>>':
        return t !== 'f' && b < 32 ? I(t, t === 'u' ? a >>> b : a >> b, d) : null;
      case '<<':
        return t !== 'f' && b < 32 ? I(t, t === 'u' ? (a << b) >>> 0 : a << b, d) : null;
    }
    return null;
  }
  function call(e, sc) {
    const n = e.n,
      A = e.args;
    if (M.fns.has(n))
      return impure.has(n)
        ? null
        : apply(
            M.fns.get(n),
            A.map((x) => ev(x, sc)),
          );
    if (n === 'arrayLength' && opt.len) {
      const a = A[0];
      const r = a?.k === 'un' && a.op === '&' && a.e.k === 'id' && !sc.get(a.e.n) ? opt.len[a.e.n] : undefined;
      return r === undefined ? null : I('u', r, true);
    }
    const vm = VEC.exec(e.ty);
    if (vm) {
      const len = +vm[1];
      let t = scalarOf(vm[2] || vm[3]);
      if (!A.length) return t ? zeroOf(e.ty) : null;
      const xs = A.map((x) => ev(x, sc));
      t ||= xs.find((x) => x && x.t !== 'v')?.t || xs.find((x) => x?.t === 'v')?.e.find(Boolean)?.t;
      if (!t) return null;
      if (A.length === 1 && xs[0] && xs[0].t !== 'v') return V(Array.from({ length: len }, () => conv(xs[0], t)));
      const out = [];
      for (const x of xs) {
        if (!x) return null;
        if (x.t === 'v') out.push(...x.e);
        else out.push(x);
      }
      return out.length === len ? V(out.map((x) => conv(x, t))) : null;
    }
    switch (n) {
      case 'select': {
        if (A.length !== 3) return null;
        const c = ev(A[2], sc),
          f = ev(A[0], sc),
          t = ev(A[1], sc);
        if (c?.t === 'b') return mark(c.v ? t : f, c.d);
        if (f && t && f.t === t.t && f.t !== 'v' && f.v === t.v) return mark(f, dep(f, t));
        return null;
      }
      case 'max':
      case 'min':
      case 'saturate':
      case 'clamp':
      case 'abs':
      case 'step':
      case 'mix':
      case 'f32':
      case 'u32':
      case 'i32': {
        const xs = A.map((x) => ev(x, sc)),
          d = dep(...xs);
        if (n === 'max' || n === 'min') {
          if (xs.length !== 2) return null;
          if (num(xs[0]) && num(xs[1])) {
            const v = Math[n](xs[0].v, xs[1].v);
            return xs[0].t === 'f' || xs[1].t === 'f'
              ? F(v, d)
              : I(xs[0].t === 'u' || xs[1].t === 'u' ? 'u' : 'i', v, d);
          }
          return null;
        }
        if (n === 'f32') return conv(xs[0], 'f');
        if (n === 'u32' || n === 'i32')
          return xs[0]?.t === 'f'
            ? xs[0].d && Math.abs(xs[0].v) < 1e9
              ? I(scalarOf(n), Math.trunc(xs[0].v), true)
              : null
            : conv(xs[0], scalarOf(n));
        if (n === 'mix') {
          const [a, b, k] = xs;
          if (k?.t === 'f' && k.d && (k.v === 0 || k.v === 1)) return mark(k.v ? b : a, true);
          if (opt.more && k?.t === 'f' && a?.t === 'v' && b?.t === 'v' && a.e.length === b.e.length)
            return V(
              a.e.map((x, i) =>
                x?.t === 'f' && b.e[i]?.t === 'f' ? F(x.v + (b.e[i].v - x.v) * k.v, dep(x, b.e[i], k)) : null,
              ),
            );
          return a?.t === 'f' && b?.t === 'f' && k?.t === 'f' ? F(a.v + (b.v - a.v) * k.v, d) : null;
        }
        if (!xs.every((x) => num(x))) return null;
        const v = xs.map((x) => x.v);
        if (n === 'saturate') return F(Math.min(1, Math.max(0, v[0])), d);
        if (n === 'clamp')
          return v[1] <= v[2]
            ? xs.some((x) => x.t === 'f')
              ? F(Math.min(v[2], Math.max(v[1], v[0])), d)
              : I(xs[0].t, Math.min(v[2], Math.max(v[1], v[0])), d)
            : null;
        if (n === 'abs') return xs[0].t === 'f' ? F(Math.abs(v[0]), d) : I(xs[0].t, Math.abs(v[0]), d);
        if (n === 'step') return F(v[1] < v[0] ? 0 : 1, d);
      }
    }
    return null;
  }
  const facts = new Map();
  for (const k in opt.facts || {}) {
    const v = opt.facts[k];
    facts.set(
      lex(k)
        .map((t) => t.s)
        .join(' '),
      mark(v === 'true' || v === 'false' ? B(v === 'true') : literal(v), true),
    );
  }
  const fact = (e) =>
    facts.size
      ? facts.get(
          T.slice(e.a, e.b)
            .map((t) => t.s)
            .join(' ') + ' ',
        )
      : null;
  function ev(e, sc) {
    if (facts.size && e.k !== 'num' && e.k !== 'bool') {
      const x = fact(e);
      if (x) return x;
    }
    switch (e.k) {
      case 'num':
        return literal(e.s);
      case 'bool':
        return B(e.v);
      case 'par':
        return ev(e.e, sc);
      case 'id': {
        const v = sc.get(e.n);
        return v ? v.v : gval(e.n);
      }
      case 'mem': {
        const x = ev(e.e, sc);
        return x ? pick(x, e.n) : uni(e, sc);
      }
      case 'idx': {
        const x = ev(e.e, sc);
        if (x?.t === 'v') {
          const i = ev(e.i, sc);
          return i && num(i) ? x.e[i.v] || null : null;
        }
        return uni(e, sc);
      }
      case 'un': {
        const x = ev(e.e, sc);
        if (!x) return null;
        if (e.op === '!' && x.t === 'b') return B(!x.v, x.d);
        if (e.op === '-' && x.t === 'f') return F(-x.v, x.d);
        if (e.op === '-' && x.t === 'i') return I('i', -x.v, x.d);
        return null;
      }
      case 'bin': {
        const l = ev(e.l, sc);
        if ((e.op === '&&' && l?.t === 'b' && !l.v) || (e.op === '||' && l?.t === 'b' && l.v)) return l;
        return bin(e.op, l, ev(e.r, sc));
      }
      case 'fn':
        return call(e, sc);
    }
    return null;
  }
  //
  let budget = 0;
  const key = (x) => (!x ? '?' : x.t === 'v' ? '[' + x.e.map(key).join() + ']' : x.t + x.v + (x.d ? '!' : ''));
  function apply(f, args) {
    if (!f.ret || !(scalarOf(f.ret) || VEC.test(f.ret))) return null;
    const k = f.name + '(' + args.map(key).join() + ')';
    if (memo.has(k)) return memo.get(k);
    if (--budget < 0) return null;
    memo.set(k, null);
    const sc = new Scope(null);
    f.params.forEach((p, i) => sc.m.set(p.n, { v: typed(args[i], p.ty) }));
    const r = run(f.body, sc, null);
    const v = r?.k === 'return' ? mark(typed(r.v, f.ret), r.d) : null;
    memo.set(k, v);
    return v;
  }
  const forget = (s, sc) => {
    for (const n of writes(s)) {
      const v = sc.get(n);
      if (v && v.mut) v.v = null;
    }
  };
  const exits = (s) => {
    let x = false;
    walkS(s, (q) => {
      if (q.k === 'return' || q.k === 'break' || q.k === 'continue' || q.ret || q.jump) x = true;
    });
    return x;
  };
  //
  let top = false;
  //
  let settledN = 0,
    loopsN = 0,
    gone = 0;
  function run(blk, up, out) {
    const sc = new Scope(up);
    let maybe = false,
      d = false;
    const isTop = onceOk.size > 0 && blk === M.fns.get(entry).body && !!out;
    for (let i = 0; i < blk.list.length; i++) {
      const s = blk.list[i];
      if (isTop) top = true;
      const r = step(s, sc, out);
      if (!r) continue;
      if (r.k === 'return') {
        if (out && i + 1 < blk.list.length) {
          const e = { a: blk.list[i + 1].a, b: blk.list[blk.list.length - 1].b, s: '' };
          out.push(e);
          gone += e.b - e.a;
        }
        return maybe ? { k: 'maybe' } : { k: 'return', v: r.v, d: d || r.d };
      }
      if (r.k === 'jump') return out ? r : { k: 'maybe' };
      if (r.k === 'pass') {
        d ||= r.d;
        continue;
      }
      if (!out) return r;
      maybe = true;
    }
    return maybe ? { k: 'maybe' } : d ? { k: 'pass', d } : null;
  }
  function step(s, sc, out) {
    if (s.k !== 'set') top = false;
    if (out && s.e) {
      if (s.k === 'call' && s.e.k === 'fn' && opt.more) {
        if (seen && M.fns.has(s.e.n)) note(s.e, sc);
        for (const k of s.e.args) simp(k, sc, out);
      } else simp(s.e, sc, out);
    }
    if (out && s.k === 'set')
      for (let x = s.l; x && (x.k === 'idx' || x.k === 'mem' || x.k === 'par'); x = x.e)
        if (x.k === 'idx') simp(x.i, sc, out);
    switch (s.k) {
      case 'let':
        escape(s.e, sc);
        sc.m.set(s.n, { v: typed(ev(s.e, sc), s.ty) });
        return null;
      case 'var':
        if (s.e) escape(s.e, sc);
        sc.m.set(s.n, { v: s.e ? typed(ev(s.e, sc), s.ty) : zeroOf(s.ty), mut: true, ty: s.ty });
        return null;
      case 'set': {
        const r = root(s.l),
          v = r && sc.get(r);
        if (out && pw && r && !v && glob.get(r)?.space === 'private') {
          let W = pw.get(r);
          if (!W) pw.set(r, (W = { list: [], bad: false }));
          const c = s.l.k === 'id' ? '' : s.l.k === 'mem' && s.l.e.k === 'id' ? s.l.n : null;
          W.list.push({ c, v: s.op === '=' ? ev(s.e, sc) : null });
        }
        const atTop = top;
        top = false;
        if (atTop && r && !v && s.op === '=' && s.l.k === 'id' && onceOk.has(r)) {
          const x = typed(ev(s.e, sc), glob.get(r).ty);
          if (x && x.t !== 'v') {
            once.set(r, mark(x, true));
            memo = new Map();
          }
        }
        if (v?.mut) {
          if (s.l.k !== 'id' || !s.e || v.lost) v.v = null;
          else {
            const x = ev(s.e, sc);
            v.v = s.op === '=' ? typed(x, v.ty) : s.op.length === 2 ? bin(s.op[0], v.v, x) : null;
          }
        } else if (!r)
          for (let q = sc; q; q = q.up)
            for (const w of q.m.values())
              if (w.mut) {
                w.v = null;
                w.lost = true;
              }
        return null;
      }
      case 'call':
        if (!pure(s.e)) escape(s.e, sc);
        return null;
      case 'opaque':
        for (const n of s.decl) sc.m.set(n, { v: null, mut: true, lost: true });
        for (const n of s.ids) {
          const v = sc.get(n);
          if (v?.mut) {
            v.v = null;
            v.lost = true;
          } else if (!v && pw && glob.get(n)?.space === 'private') pw.set(n, { list: [], bad: true });
        }
        return s.ret || s.jump ? { k: 'maybe' } : null;
      case 'return':
        return { k: 'return', v: s.e ? ev(s.e, sc) : null };
      case 'break':
      case 'continue':
        return { k: 'jump' };
      case 'block':
        return run(s, sc, out);
      case 'loop': {
        const inner = new Scope(sc);
        if (s.init) step(s.init, inner, null);
        if (s.c) {
          const c = ev(s.c, inner);
          if (c?.t === 'b' && !c.v && c.d && pure(s.c)) {
            if (out) {
              out.push({ a: s.a, b: s.b, s: '' });
              settledN++;
              gone += s.b - s.a;
            }
            return null;
          }
          if (out && c?.t === 'b' && c.d) loopsN++;
        }
        forget(s, inner);
        if (out) run(s.body, inner, out);
        forget(s, sc);
        let ret = false;
        walkS(s.body, (q) => {
          if (q.k === 'return' || q.ret) ret = true;
        });
        return ret ? { k: 'maybe' } : null;
      }
      case 'switch': {
        const c = ev(s.c, sc);
        const jumps = (b) => {
          let x = false;
          walkS(b, (q) => {
            if (q.k === 'break' || q.jump) x = true;
          });
          return x;
        };
        if (c && (c.t === 'i' || c.t === 'u') && c.d && pure(s.c)) {
          let take = null,
            ok = true;
          for (const k of s.cases)
            for (const q of k.sel) {
              const v = ev(q, sc);
              if (!v || (v.t !== 'i' && v.t !== 'u')) ok = false;
              else if (v.v === c.v && !take) take = k;
            }
          take ||= s.cases.find((k) => k.dflt) || null;
          if (ok && (!take || !jumps(take.body))) {
            if (!out) {
              const r = take ? run(take.body, sc, null) : null;
              return r ? { ...r, d: true } : { k: 'pass', d: true };
            }
            const sub = [];
            const r = take ? run(take.body, sc, sub) : null;
            settledN++;
            gone += s.b - s.a - (take ? take.body.b - take.body.a : 0);
            out.push({ a: s.a, b: s.b, s: take ? emit(take.body, sub) : '' });
            return r;
          }
        }
        if (out) simp(s.c, sc, out);
        let may = false;
        forget(s, sc);
        for (const k of s.cases) {
          if (out) run(k.body, sc, out);
          forget(k.body, sc);
          if (exits(k.body)) may = true;
        }
        return may ? { k: 'maybe' } : null;
      }
      case 'if': {
        const c = ev(s.c, sc);
        if (c?.t === 'b' && pure(s.c)) {
          const take = c.v ? s.then : s.other;
          if (!out) {
            const r = take ? run(take.k === 'if' ? { list: [take] } : take, sc, null) : null;
            return r ? { ...r, d: r.d || c.d } : c.d ? { k: 'pass', d: true } : null;
          }
          const sub = [];
          let r = null;
          if (c.d) {
            settledN++;
            gone += s.b - s.a - (take ? take.b - take.a : 0);
          }
          if (take) r = run(take.k === 'if' ? { list: [take] } : take, sc, sub);
          out.push({
            a: s.a,
            b: s.b,
            s: !take
              ? T[s.a - 1]?.s === 'else'
                ? '{}'
                : ''
              : take.k === 'if'
                ? '{ ' + emit(take, sub) + ' }'
                : emit(take, sub),
          });
          return r;
        }
        if (!out) {
          forget(s, sc);
          return exits(s) ? { k: 'maybe' } : null;
        }
        simp(s.c, sc, out);
        const r1 = run(s.then, sc, out);
        forget(s.then, sc);
        const r2 = s.other ? run(s.other.k === 'if' ? { list: [s.other] } : s.other, sc, out) : null;
        if (s.other) forget(s.other, sc);
        //
        return (r1 && r1.k !== 'pass') || (r2 && r2.k !== 'pass') ? { k: 'maybe' } : null;
      }
    }
    return null;
  }
  function escape(e, sc) {
    walkE(e, (x) => {
      if (x.k === 'un' && x.op === '&') {
        const v = sc.get(root(x.e));
        if (v?.mut) {
          v.v = null;
          v.lost = true;
        }
      }
    });
  }
  const litOf = (x) => (x.t === 'f' ? floatLit(x.v) : x.t === 'u' ? x.v + 'u' : x.t === 'i' ? x.v + 'i' : String(x.v));
  const litAny = (x) =>
    !x
      ? null
      : x.t === 'v'
        ? x.e.every(Boolean)
          ? `vec${x.e.length}${x.e[0].t}(${x.e.map(litOf).join(', ')})`
          : null
        : '(' + litOf(x) + ')';
  let seen = null,
    calls0 = null; //
  //
  function knownRead(e, sc) {
    let b = e;
    while (b.k === 'mem' || b.k === 'idx' || b.k === 'par') b = b.e;
    if (b.k === 'fn') {
      const f = M.fns.get(b.n);
      if (!f || impure.has(b.n) || !f.ret || !(scalarOf(f.ret) || VEC.test(f.ret))) return null;
      if (
        !b.args.every((q) => {
          const v = ev(q, sc);
          return v && v.t !== 'v';
        })
      )
        return null;
    } else if (b.k !== 'id' || e.k === 'id' || !pathOf(e, sc)) return null;
    const x = ev(e, sc);
    if (!x || !x.d) return null;
    const l = litAny(x);
    if (l) return l;
    if (
      x.t === 'v' &&
      x.e.length >= 2 &&
      x.e.length <= 4 &&
      x.e.some((y) => y?.d && y.t === 'f') &&
      x.e.every((y) => !y || y.t === 'f')
    ) {
      const t = text(e);
      return `vec${x.e.length}f(${x.e.map((y, i) => (y?.d && y.t === 'f' ? floatLit(y.v) : `${t}.${'xyzw'[i]}`)).join(', ')})`;
    }
    return null;
  }
  function note(e, sc) {
    const a = e.args.map((q) => ev(q, sc)),
      o = seen.get(e.n);
    calls0.set(e.n, (calls0.get(e.n) || 0) + 1);
    if (!o) seen.set(e.n, a);
    else for (let i = 0; i < o.length; i++) if (key(o[i]) !== key(a[i])) o[i] = null;
  }
  function simp(e, sc, out) {
    if (opt.bake && (e.k === 'mem' || e.k === 'idx')) {
      const x = uni(e, sc),
        l = x && litAny(x);
      if (l) {
        out.push({ a: e.a, b: e.b, s: l });
        return;
      }
    }
    if (opt.bake && opt.more && (e.k === 'mem' || e.k === 'idx' || e.k === 'fn')) {
      const l = knownRead(e, sc);
      if (l) {
        out.push({ a: e.a, b: e.b, s: l });
        return;
      }
    }
    if (e.k === 'un' && e.op === '&') {
      for (let x = e.e; x && (x.k === 'idx' || x.k === 'mem' || x.k === 'par'); x = x.e)
        if (x.k === 'idx') simp(x.i, sc, out);
      return;
    }
    //
    if (seen && e.k === 'fn' && M.fns.has(e.n)) note(e, sc);
    if (e.k === 'fn' && e.n === 'select' && e.args.length === 3 && !M.fns.has('select')) {
      const c = ev(e.args[2], sc);
      if (c?.t === 'b' && pure(e.args[c.v ? 0 : 1])) {
        const keep = e.args[c.v ? 1 : 0],
          drop = e.args[c.v ? 0 : 1];
        if (sameKind(keep, drop)) {
          if (c.d) {
            settledN++;
            gone += drop.b - drop.a;
          }
          const sub = [];
          simp(keep, sc, sub);
          out.push({ a: e.a, b: e.b, s: '(' + emit(keep, sub) + ')' });
          return;
        }
      }
    }
    for (const k of kids(e)) simp(k, sc, out);
  }
  //
  function sameKind(a, b) {
    const lit = (x) => {
      while (x.k === 'par' || (x.k === 'un' && x.op === '-')) x = x.e;
      return x.k === 'num' && !/[fiu]$/.test(x.s) ? (/[.eE]/.test(x.s) && !/^0x/i.test(x.s) ? 'f' : 'i') : null;
    };
    const la = lit(a),
      lb = lit(b);
    if (!la) return !abstract(a);
    return la === lb;
  }
  function abstract(x) {
    let all = true;
    walkE(x, (q) => {
      if (q.k === 'id' || (q.k === 'num' && /[fiu]$/.test(q.s)) || (q.k === 'fn' && !PURE.has(q.n))) all = false;
    });
    return all;
  }
  function emit(n, edits) {
    edits = edits.slice().sort((p, q) => p.a - q.a || q.b - p.b);
    let o = '',
      at = T[n.a].a,
      end = 0;
    for (const e of edits) {
      if (e.a < end) continue;
      o += src.slice(at, T[e.a].a) + e.s;
      at = T[e.b - 1].b;
      end = e.b;
    }
    return o + src.slice(at, T[n.b - 1].b);
  }
  const onceOk = new Set();
  if (opt.once) {
    const body = M.fns.get(entry).body,
      nW = new Map(),
      readers = new Map();
    for (const f of M.fns.values()) {
      const rd = new Set();
      readers.set(f.name, rd);
      walkS(f.body, (q) => {
        if (q.k === 'opaque') {
          for (const n of q.ids) {
            rd.add(n);
            nW.set(n, 9);
          }
          return;
        }
        if (q.k === 'set') {
          const r = root(q.l);
          if (r) nW.set(r, (nW.get(r) || 0) + (q.op === '=' && q.l.k === 'id' ? 1 : 9));
        }
        for (const e of [q.e, q.c, q.k === 'set' && q.l.k !== 'id' ? q.l : null])
          walkE(e, (x) => {
            if (x.k === 'id') rd.add(x.n);
            if (x.k === 'un' && x.op === '&') {
              const r = root(x.e);
              if (r) nW.set(r, 9);
            }
          });
      });
    }
    const reads = (fn, n, seenF = new Set()) => {
      if (seenF.has(fn)) return false;
      seenF.add(fn);
      if (readers.get(fn).has(n)) return true;
      for (const c of calls.get(fn)) if (reads(c, n, seenF)) return true;
      return false;
    };
    const uses = (st, n) => {
      let u = false;
      walkS(st, (q) => {
        if (q.k === 'opaque') {
          for (const x of q.ids) if (x === n || (M.fns.has(x) && reads(x, n))) u = true;
          return;
        }
        for (const e of [q.e, q.c, q.l])
          walkE(e, (x) => {
            if (x.k === 'id' && x.n === n) u = true;
            if (x.k === 'fn' && M.fns.has(x.n) && reads(x.n, n)) u = true;
          });
      });
      return u;
    };
    body.list.forEach((st, i) => {
      if (st.k !== 'set' || st.op !== '=' || st.l.k !== 'id') return;
      const n = st.l.n,
        g = glob.get(n);
      if (!g || g.space !== 'private' || !scalarOf(g.ty) || nW.get(n) !== 1) return;
      if (uses(st.e ? { k: 'call', e: st.e } : null, n) || body.list.slice(0, i).some((q) => uses(q, n))) return;
      onceOk.add(n);
    });
  }
  //
  let given = new Map(),
    pw = null;
  const lost = new Set(),
    unread = new Set();
  function pass() {
    memo = new Map();
    budget = 60000;
    settledN = loopsN = gone = 0;
    pw = opt.track ? new Map() : null;
    once.clear();
    onceOn = true;
    seen = opt.pass ? new Map() : null;
    calls0 = new Map();
    const done = new Map(),
      todo = [entry];
    while (todo.length) {
      const n = todo.pop();
      if (done.has(n)) continue;
      const f = M.fns.get(n),
        sc = new Scope(null),
        out = [],
        g = given.get(n);
      f.params.forEach((p, i) => sc.m.set(p.n, { v: g ? typed(g[i], p.ty) : null }));
      run(f.body, sc, out);
      const body = emit(f.body, out);
      done.set(n, body);
      for (const m of body.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) if (M.fns.has(m[1]) && !done.has(m[1])) todo.push(m[1]);
    }
    return done;
  }
  //
  let done = pass();
  const privs = [...glob.values()].filter(
    (g) => g.kw === 'var' && g.space === 'private' && (scalarOf(g.ty) || VEC.test(g.ty || '')),
  );
  const agree = () => {
    //
    const next = new Map(),
      count = new Map();
    for (const body of done.values())
      for (const m of body.replace(/\/\/[^\n]*/g, '').matchAll(/\b([A-Za-z_]\w*)\s*\(/g))
        count.set(m[1], (count.get(m[1]) || 0) + 1);
    for (const [n, a] of seen)
      if (a.some((x) => x && x.t !== 'v') && calls0.get(n) === count.get(n))
        next.set(
          n,
          a.map((x, i) => (x && x.t !== 'v' && !lost.has(n + i) ? { ...x, d: true } : null)),
        );
    //
    for (const [n, a] of given)
      a.forEach((x, i) => {
        if (x && key(next.get(n)?.[i]) !== key(x)) {
          lost.add(n + i);
          if (next.has(n)) next.get(n)[i] = null;
        }
      });
    return next;
  };
  //
  function same(n, v) {
    const re = new RegExp(
        '\\b' + n + '\\b\\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)([^;]*);|\\+\\+|--|\\[|\\.\\w+\\s*[-+*/]?=(?!=))',
        'g',
      ),
      amp = new RegExp('(^|[^&])&\\s*\\(?\\s*' + n + '\\b');
    let any = false;
    for (const body of done.values()) {
      if (!body.includes(n)) continue;
      if (amp.test(body) || new RegExp('\\(\\s*' + n + '\\s*\\)\\s*[-+*/]?=(?!=)').test(body)) return false;
      for (const m of body.matchAll(re)) {
        if (m[1] === undefined || /[-+*\/%&|^<>]=/.test(m[0].slice(n.length, m[0].indexOf('=') + 1))) return false;
        let x;
        try {
          const T2 = lex(m[1]);
          if (T2.some((t) => t.k === 'i' && t.s !== 'true' && t.s !== 'false')) return false;
          x = typed(
            ev(new Parser(T2).expr(), new Scope(null)),
            v.t === 'f' ? 'f32' : v.t === 'b' ? 'bool' : v.t + '32',
          );
        } catch {
          return false;
        }
        if (!x || x.v !== v.v) return false;
        any = true;
      }
    }
    return any;
  }
  //
  //
  function kept(g, v) {
    const W = pw.get(g.name);
    if (!W || W.bad) return null;
    const n = g.name,
      re = new RegExp(
        '(?<![.\\w])' + n + '\\s*((?:\\.\\w+|\\[[^\\]]*\\])*)\\s*((?:[-+*/%&|^]|<<|>>)?=(?!=)|\\+\\+|--)',
        'g',
      );
    let cnt = 0;
    for (const body of done.values()) {
      if (!body.includes(n)) continue;
      const b = body.replace(/\/\/[^\n]*/g, '');
      if (
        new RegExp('(^|[^&])&\\s*\\(?\\s*' + n + '\\b').test(b) ||
        new RegExp('\\(\\s*' + n + '[^;{}()]*\\)(?:\\.\\w+|\\[[^\\]]*\\])*\\s*(?:[-+*/%&|^]|<<|>>)?=(?!=)').test(b)
      )
        return null;
      for (const m of b.matchAll(re)) cnt++;
    }
    if (cnt !== W.list.length) return null;
    const eq = (a, b) => a && b && a.t === b.t && a.v === b.v;
    if (v.t !== 'v') return W.list.every((w) => !w.c && eq(typed(w.v, g.ty), v)) ? v : null;
    const e = v.e.slice();
    for (const w of W.list) {
      if (w.c === null) return null;
      const cs = w.c ? [...w.c].map((c) => SW[c]) : e.map((_, i) => i);
      if (cs.some((c) => c === undefined)) return null;
      cs.forEach((c, k) => {
        const x = w.v && (cs.length === 1 ? (w.v.t === 'v' ? null : w.v) : w.v.t === 'v' ? w.v.e[k] : null);
        if (!eq(x && conv(x, v.e[c]?.t), v.e[c])) e[c] = null;
      });
    }
    return V(e);
  }
  const sig = () =>
    [...fixed].map(([n, v]) => n + key(v)).join() + '|' + [...given].map(([n, a]) => n + a.map(key).join()).join();
  let settled = false,
    dropped = false;
  for (let round = 0; round < (opt.pass ? 6 : 4); round++) {
    const written = new Set();
    //
    if (M.lenient)
      for (const n of done.keys())
        walkS(M.fns.get(n).body, (q) => {
          if (q.k === 'opaque')
            for (const x of q.ids) {
              written.add(x);
              unread.add(x);
            }
        });
    for (const body of done.values()) {
      for (const m of body.matchAll(/\b([A-Za-z_]\w*)\s*(?:\.\w+|\[[^\]]*\])*\s*(?:[-+*\/%&|^]|<<|>>)?=(?!=)/g))
        written.add(m[1]);
      for (const m of body.matchAll(/\b([A-Za-z_]\w*)\s*(?:\.\w+|\[[^\]]*\])*\s*(?:\+\+|--)/g)) written.add(m[1]);
      for (const m of body.matchAll(/(^|[^&])&\s*\(?\s*([A-Za-z_]\w*)/g)) written.add(m[2]);
      //
      for (const m of body.matchAll(/\b([A-Za-z_]\w*)\s*\[[^;{}]*\](?:\.\w+)*\s*(?:[-+*\/%&|^]|<<|>>)?=(?!=)/g))
        written.add(m[1]);
      for (const m of body.matchAll(
        /\(\s*([A-Za-z_]\w*)[^;{}()]*\)(?:\.\w+|\[[^\]]*\])*\s*(?:[-+*\/%&|^]|<<|>>)?=(?!=)/g,
      ))
        written.add(m[1]);
    }
    const next = new Map();
    for (const g of privs) {
      if (g.odd || unread.has(g.name)) continue;
      const v = g.init ? typed(ev(g.init, new Scope(null)), g.ty) : zeroOf(g.ty);
      if (!v) continue;
      if (!written.has(g.name) || (opt.pass && v.t !== 'v' && same(g.name, v))) next.set(g.name, mark(v, true));
      else if (opt.track) {
        const w = kept(g, v);
        if (w) next.set(g.name, mark(w, true));
      }
    }
    const was = sig();
    for (const n of fixed.keys()) if (!next.has(n)) dropped = true;
    fixed = next;
    if (opt.pass) given = agree();
    if (sig() === was) {
      settled = true;
      break;
    }
    done = pass();
  }
  if (!settled && (lost.size || dropped)) {
    given = new Map();
    fixed = new Map();
    done = pass();
  }
  let o = '',
    at = 0,
    cut = 0;
  for (const it of M.items) {
    if (it.kw !== 'fn') continue;
    if (done.has(it.name)) {
      o += src.slice(at, T[it.body.a].a) + done.get(it.name);
      at = T[it.b - 1].b;
    }
    //
    else {
      o += src.slice(at, T[it.a].a);
      at = T[it.b - 1].b;
      cut++;
    }
  }
  const live = [...done].map(([n, b]) => src.slice(T[M.fns.get(n).a].a, T[M.fns.get(n).body.a].a) + b).join('\n');
  //
  let all = 0,
    removed = gone;
  {
    const todo = [entry],
      v = new Set();
    while (todo.length) {
      const n = todo.pop();
      if (v.has(n)) continue;
      v.add(n);
      const b = M.fns.get(n).body,
        k = b.b - b.a;
      all += k;
      if (!done.has(n)) removed += k;
      for (const c of calls.get(n)) todo.push(c);
    }
  }
  return {
    code: o + src.slice(at),
    cut,
    live,
    settled: settledN,
    loops: loopsN,
    size: all,
    removed: Math.min(all, removed),
    ...(M.lenient ? { lenient: 1 } : {}),
  };
}
