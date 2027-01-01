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
    if (!m) throw new Error('prune: cannot read ' + src.slice(at, at + 20));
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
    if (this.T[this.i].s !== s) throw new Error(`prune: expected ${s} at ${this.T[this.i].a}, got ${this.T[this.i].s}`);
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
      if (!s) throw new Error('prune: unbalanced');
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
        this.eat('{');
        it.fields = [];
        while (!this.is('}')) {
          this.attrs();
          const n = this.T[this.i++].s;
          this.eat(':');
          it.fields.push({ n, ty: this.type() });
          if (!this.opt(',')) break;
        }
        this.eat('}');
        this.opt(';');
      } else if (kw === 'var' || kw === 'const' || kw === 'override' || kw === 'let') {
        for (let q = a; q < this.i; q++)
          if ((this.T[q].s === 'group' || this.T[q].s === 'binding') && this.T[q + 1].s === '(')
            it[this.T[q].s] = parseInt(this.T[q + 2].s);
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
          if (this.t.k === 'e') throw new Error('prune: open');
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
          if (this.t.k === 'e' || this.is('}')) throw new Error('prune: open');
          if (this.is('(')) this.skip('(', ')');
          else this.i++;
        }
        this.skip('{', '}');
        if (s !== 'if' || !this.is('else')) return;
        this.i++;
      }
    }
    while (!this.is(';')) {
      if (this.t.k === 'e' || this.is('}') || this.is('{')) throw new Error('prune: open');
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
      if (!this.is(';')) throw new Error('prune: ' + s);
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
        const ca = this.i,
          sel = [];
        let def = false;
        if (this.opt('default')) def = true;
        else {
          this.eat('case');
          for (;;) {
            if (this.opt('default')) def = true;
            else sel.push(this.expr());
            if (!this.opt(',')) break;
            if (this.is(':') || this.is('{')) break;
          }
        }
        this.opt(':');
        const body = this.block();
        cases.push({ sel, def, body, a: ca, b: this.i });
      }
      this.i++;
      return done({ k: 'switch', c, cases });
    }
    if (s === 'loop' || s === 'const_assert' || s === 'continuing') {
      if (!this.lenient) throw new Error('prune: unsupported ' + s);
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
    if (t.k !== 'i') throw new Error(`prune: unexpected ${t.s} at ${t.a}`);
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
//
const bits = new DataView(new ArrayBuffer(4));
const f2u = (v) => {
  bits.setFloat32(0, v);
  return bits.getUint32(0);
};
const u2f = (v) => {
  bits.setUint32(0, v >>> 0);
  return bits.getFloat32(0);
};
const Fv = (v, ap = false, ab = false) =>
  Number.isFinite(v) && (v === 0 || Math.abs(v) > 1e-30) ? { t: 'f', v: Math.fround(v), ap, ab } : null;
const Uv = (v, ab = false) => ({ t: 'u', v: v >>> 0, ab });
const Iv = (v, ab = false) => ({ t: 'i', v: v | 0, ab });
const TRUE = { t: 'b', v: true },
  FALSE = { t: 'b', v: false };
const Bv = (v) => (v ? TRUE : FALSE);
const Vv = (e) => (e.some(Boolean) ? { t: 'v', e } : null);
const Sv = (ty, f) => ({ t: 's', ty, f });
const isInt = (x) => !!x && (x.t === 'i' || x.t === 'u');
const isNum = (x) => !!x && (x.t === 'f' || x.t === 'i' || x.t === 'u');
const isSc = (x) => !!x && x.t !== 'v' && x.t !== 's';
const SW = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const VEC = /^vec([234])(?:([fiu])|<(\w+)>)?$/;
const scalarOf = (ty) =>
  ty === 'f32' || ty === 'f'
    ? 'f'
    : ty === 'u32' || ty === 'u'
      ? 'u'
      : ty === 'i32' || ty === 'i'
        ? 'i'
        : ty === 'bool'
          ? 'b'
          : null;
const mkI = (t, v) => (t === 'u' ? Uv(v) : Iv(v));

function conv(x, t) {
  if (!x || !t) return null;
  if (x.t === t) return x.ab ? { ...x, ab: false } : x;
  if (!isSc(x)) return null;
  if (t === 'f') return isInt(x) ? (Math.abs(x.v) <= 16777216 ? Fv(x.v) : null) : x.t === 'b' ? Fv(x.v ? 1 : 0) : null;
  if (t === 'b') return isNum(x) ? (x.ap && Math.abs(x.v) < 1e-6 ? null : Bv(x.v !== 0)) : null;
  if (isInt(x)) return mkI(t, x.v);
  if (x.t === 'b') return mkI(t, x.v ? 1 : 0);
  if (x.t === 'f') {
    if (x.v < (t === 'u' ? 0 : -2e9) || x.v > 2e9) return null;
    if (x.ap) {
      const r = Math.round(x.v);
      if (Math.abs(x.v - r) < 1e-4 * Math.max(1, Math.abs(x.v))) return null;
    }
    return mkI(t, Math.trunc(x.v));
  }
  return null;
}
//
const fit = (x, t) => (!x ? null : x.t === t ? conv(x, t) : x.ab ? conv(x, t) : null);
const concrete = (x) =>
  !x ? null : x.t === 'v' ? (x.e.some((y) => y?.ab) ? Vv(x.e.map(concrete)) : x) : x.ab ? { ...x, ab: false } : x;

function literal(s) {
  if (/^0[xX]/.test(s)) {
    const v = parseInt(s, 16);
    if (v > 0xffffffff) return null;
    return /u$/.test(s) ? Uv(v) : /i$/.test(s) ? Iv(v) : v > 0x7fffffff ? Uv(v, true) : Iv(v, true);
  }
  if (/h$/.test(s)) return null;
  if (/u$/.test(s)) return Uv(+s.slice(0, -1));
  if (/i$/.test(s)) return Iv(+s.slice(0, -1));
  if (/f$/.test(s)) return Fv(parseFloat(s));
  if (/[.eE]/.test(s)) return Fv(parseFloat(s), false, true);
  const v = +s;
  return v > 0x7fffffff ? null : Iv(v, true);
}

const keyOf = (x) =>
  !x
    ? '?'
    : x.t === 'v'
      ? '[' + x.e.map(keyOf).join() + ']'
      : x.t === 's'
        ? '{' +
          Object.keys(x.f)
            .sort()
            .map((k) => (x.f[k] ? k + ':' + keyOf(x.f[k]) : ''))
            .join() +
          '}'
        : x.t + (x.t === 'f' ? f2u(x.v) : +x.v) + (x.ap ? '~' : '');
const same = (a, b) =>
  a === b ||
  (!!a && !!b && a.t === b.t && (isSc(a) ? Object.is(a.v, b.v) && !!a.ap === !!b.ap : keyOf(a) === keyOf(b)));
function join(a, b) {
  if (a === b) return a;
  if (!a || !b || a.t !== b.t) return null;
  if (a.t === 'v') return a.e.length === b.e.length ? Vv(a.e.map((x, i) => join(x, b.e[i]))) : null;
  if (a.t === 's') {
    const f = {};
    for (const k in a.f) {
      const v = join(a.f[k], b.f[k]);
      if (v) f[k] = v;
    }
    return Sv(a.ty, f);
  }
  return same(a, b) ? a : null;
}

const near = (a, b) => Math.abs(a - b) <= 2e-5 * Math.max(Math.abs(a), Math.abs(b), 1e-3);
function bin(op, l, r) {
  if (op === '&&' || op === '||') {
    const want = op === '||';
    if ((l?.t === 'b' && l.v === want) || (r?.t === 'b' && r.v === want)) return Bv(want);
    return l?.t === 'b' && r?.t === 'b' ? Bv(!want) : null;
  }
  if (!l || !r) return null;
  if (l.t === 'v' || r.t === 'v') {
    if (!(l.t === 'v' || isSc(l)) || !(r.t === 'v' || isSc(r))) return null;
    const n = (l.t === 'v' ? l : r).e.length;
    if (l.t === 'v' && r.t === 'v' && l.e.length !== r.e.length) return null;
    return Vv(Array.from({ length: n }, (_, i) => bin(op, l.t === 'v' ? l.e[i] : l, r.t === 'v' ? r.e[i] : r)));
  }
  if (l.t === 'b' || r.t === 'b') {
    if (l.t !== 'b' || r.t !== 'b') return null;
    return op === '=='
      ? Bv(l.v === r.v)
      : op === '!='
        ? Bv(l.v !== r.v)
        : op === '&'
          ? Bv(l.v && r.v)
          : op === '|'
            ? Bv(l.v || r.v)
            : null;
  }
  if (!isNum(l) || !isNum(r)) return null;
  const ab = !!(l.ab && r.ab);
  if (l.t === 'f' || r.t === 'f') {
    if ((l.t !== 'f' && !l.ab) || (r.t !== 'f' && !r.ab)) return null;
    const a = Math.fround(l.v),
      b = Math.fround(r.v),
      ap = !!(l.ap || r.ap);
    switch (op) {
      case '==':
      case '!=':
      case '<':
      case '>':
      case '<=':
      case '>=':
        if (ap && near(a, b)) return null;
        return Bv(
          op === '=='
            ? a === b
            : op === '!='
              ? a !== b
              : op === '<'
                ? a < b
                : op === '>'
                  ? a > b
                  : op === '<='
                    ? a <= b
                    : a >= b,
        );
      // arithmetic on floats may round differently on the GPU, so its results stay unknown
    }
    return null;
  }
  if (op === '<<' || op === '>>') {
    if (r.v < 0 || r.v > 31) return null;
    const v = op === '<<' ? l.v << r.v : l.t === 'u' ? l.v >>> r.v : l.v >> r.v;
    if (l.ab && (v < 0 || v !== (op === '<<' ? l.v * 2 ** r.v : Math.floor(l.v / 2 ** r.v)))) return null;
    return l.t === 'u' ? Uv(v, l.ab) : Iv(v, l.ab);
  }
  if (l.t !== r.t && !l.ab && !r.ab) return null;
  const t = l.ab ? r.t : l.t,
    a = t === 'u' ? l.v >>> 0 : l.v | 0,
    b = t === 'u' ? r.v >>> 0 : r.v | 0;
  if ((l.ab && l.v !== a) || (r.ab && r.v !== b)) return null;
  const out = (v) => {
    if (ab && (v < -2147483648 || v > 2147483647)) return null;
    return t === 'u' ? Uv(v, ab) : Iv(v, ab);
  };
  switch (op) {
    case '==':
      return Bv(a === b);
    case '!=':
      return Bv(a !== b);
    case '<':
      return Bv(a < b);
    case '>':
      return Bv(a > b);
    case '<=':
      return Bv(a <= b);
    case '>=':
      return Bv(a >= b);
    case '+':
      return out(a + b);
    case '-':
      return out(a - b);
    case '*':
      return ab ? out(a * b) : out(Math.imul(a, b));
    case '/':
      return b > 0 && a >= 0 ? out(Math.floor(a / b)) : null;
    case '%':
      return b > 0 && a >= 0 ? out(a % b) : null;
    case '&':
      return out(t === 'u' ? (a & b) >>> 0 : a & b);
    case '|':
      return out(t === 'u' ? (a | b) >>> 0 : a | b);
    case '^':
      return out(t === 'u' ? (a ^ b) >>> 0 : a ^ b);
  }
  return null;
}
const map1 = (x, f) => (!x ? null : x.t === 'v' ? Vv(x.e.map((y) => (y ? f(y) : null))) : isSc(x) ? f(x) : null);
const mapN = (xs, f) => {
  const v = xs.find((x) => x?.t === 'v');
  if (v)
    return Vv(
      v.e.map((_, i) => {
        const a = xs.map((x) => (x?.t === 'v' ? x.e[i] : x));
        return a.every(isNum) ? f(...a) : null;
      }),
    );
  return xs.every(isNum) ? f(...xs) : null;
};
function pick(x, n) {
  if (!x) return null;
  if (x.t === 's') return x.f[n] || null;
  if (x.t !== 'v' || !/^[xyzwrgba]{1,4}$/.test(n)) return null;
  const e = [...n].map((c) => x.e[SW[c]] || null);
  return n.length === 1 ? e[0] : Vv(e);
}

const root = (e) => {
  while (e && (e.k === 'mem' || e.k === 'idx' || e.k === 'par' || (e.k === 'un' && e.op === '*'))) e = e.e;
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

const IMPURE = /^(textureStore|atomic|workgroupBarrier|storageBarrier|textureBarrier)/;
const RET = 1,
  BRK = 2;

/*                                                                          */
export function readResolve(src) {
  const T = lex(src),
    P = new Parser(T);
  P.lenient = true;
  const M = P.module();
  const body = M.fns.get('fpx_body');
  if (!body) return null;
  const text = (n) => src.slice(T[n.a].a, T[n.b - 1].b);
  const glob = new Map(),
    structs = new Map();
  for (const it of M.items) {
    if (it.kw === 'struct') structs.set(it.name, it);
    else if (it.kw !== 'fn' && it.name) glob.set(it.name, it);
  }
  const size = (f) => T[f.b - 1].b - T[f.a].a;
  //
  for (const f of M.fns.values()) {
    f.addr = new Set();
    f.calls = new Set();
    f.bad = false;
    f.mem = new Set();
    f.locals = new Set(f.params.map((p) => p.n));
    f.opaque = false;
    f.glob = new Set();
    for (let i = f.body.a; i < f.body.b; i++) {
      const t = T[i];
      if (t.k !== 'i') continue;
      if (T[i - 1].s === '.') {
        f.mem.add(t.s);
        continue;
      }
      if (T[i + 1].s === '(') {
        if (M.fns.has(t.s)) f.calls.add(t.s);
        else if (IMPURE.test(t.s)) f.bad = true;
      } else if (glob.has(t.s)) f.glob.add(t.s);
    }
    if (f.params.some((p) => p.ty.startsWith('ptr'))) f.bad = true;
    walkS(f.body, (q) => {
      if (q.k === 'let' || q.k === 'var') f.locals.add(q.n);
      if (q.k === 'opaque') for (const n of q.decl) f.locals.add(n);
    });
    walkS(f.body, (q) => {
      for (const e of [q.e, q.c, q.l])
        walkE(e, (x) => {
          if (x.k === 'un' && x.op === '&') {
            const r = root(x.e);
            if (r) f.addr.add(r);
          }
        });
      if (q.k === 'opaque') {
        f.opaque = true;
        f.bad = true;
        for (let i = q.a; i < q.b; i++)
          if (T[i].s === '&') {
            for (const n of q.ids) f.addr.add(n);
            break;
          }
      }
      if (q.k === 'discard') f.bad = true;
      if (q.k === 'set') {
        const r = root(q.l);
        if (r !== '_' && (!r || !f.locals.has(r) || glob.has(r))) f.bad = true;
      }
    });
  }
  const close = (set) => {
    for (let ch = true; ch;) {
      ch = false;
      for (const f of M.fns.values()) for (const c of f.calls) if (set(f, M.fns.get(c))) ch = true;
    }
  };
  for (const f of M.fns.values()) {
    f.impure = f.bad;
    f.allMem = new Set(f.mem);
    f.allGlob = new Set(f.glob);
  }
  close((f, c) => {
    let ch = false;
    if (c.impure && !f.impure) {
      f.impure = true;
      ch = true;
    }
    for (const m of c.allMem)
      if (!f.allMem.has(m)) {
        f.allMem.add(m);
        ch = true;
      }
    for (const m of c.allGlob)
      if (!f.allGlob.has(m)) {
        f.allGlob.add(m);
        ch = true;
      }
    return ch;
  });
  const pure = (e) => {
    let ok = true;
    walkE(e, (x) => {
      if (x.k === 'fn' && (M.fns.has(x.n) ? M.fns.get(x.n).impure : IMPURE.test(x.n))) ok = false;
      if (x.k === 'un' && x.op === '&') ok = false;
    });
    return ok;
  };
  //
  const info = (s) => {
    if (s.info) return s.info;
    const w = new Set(),
      c = new Set();
    let ret = false,
      jump = false;
    walkS(s, (q) => {
      if (q.k === 'opaque') {
        for (const n of q.ids) {
          w.add(n);
          if (M.fns.has(n)) c.add(n);
        }
        ret ||= q.ret;
        jump ||= q.jump;
        return;
      }
      if (q.k === 'return') ret = true;
      if (q.k === 'break' || q.k === 'continue') jump = true;
      if (q.k === 'set') {
        const r = root(q.l);
        if (r) w.add(r);
      }
      for (const e of [q.e, q.c, q.l])
        walkE(e, (x) => {
          if (x.k === 'fn' && M.fns.has(x.n)) c.add(x.n);
          if (x.k === 'un' && x.op === '&') {
            const r = root(x.e);
            if (r) w.add(r);
          }
        });
    });
    return (s.info = { w: [...w], c: [...c], ret, jump });
  };
  const einf = (e) => {
    if (e.info) return e.info;
    const c = new Set(),
      w = new Set();
    walkE(e, (x) => {
      if (x.k === 'fn' && M.fns.has(x.n)) c.add(x.n);
      if (x.k === 'un' && x.op === '&') {
        const r = root(x.e);
        if (r) w.add(r);
      }
    });
    return (e.info = { c: [...c], w: [...w] });
  };
  const start = body.body.list.findIndex(
    (s) => s.k === 'let' && s.n === 'p0' && /^mr_tab\[A\.part \* 4u\]$/.test(text(s.e)),
  );
  if (start < 0) return null;
  return { src, T, M, body, start, text, glob, structs, size, pure, info, einf };
}

//
const KNOWN = new Set([
  'f32',
  'u32',
  'i32',
  'bool',
  'bitcast',
  'select',
  'min',
  'max',
  'clamp',
  'abs',
  'saturate',
  'all',
  'any',
]);
const CMP = new Set(['==', '!=', '<', '>', '<=', '>=']);
const strip = (e) => {
  while (e && e.k === 'par') e = e.e;
  return e;
};

/* 
                                                                                                  
                                                                                       
                                                                                            
 */
function steering(R, W, OUT, bodyRoots = []) {
  const { M, structs, size, glob } = R;
  const fields = new Set();
  for (const S of structs.values()) for (const q of S.fields) fields.add(q.n);
  const small = (f) => !f.impure && f.ret && f.ret !== OUT && size(f) <= 1500 && !f.opaque;
  const memo = new Map(),
    tests = new Map(),
    wild = new Set(),
    back = new Map(),
    asked = new Set();
  const fixedNum = (e) => {
    e = strip(e);
    if (e.k === 'num') return literal(e.s);
    if (e.k === 'un' && e.op === '-' && strip(e.e).k === 'num') {
      const v = literal(strip(e.e).s);
      return v?.t === 'f' ? Fv(-v.v, false, v.ab) : v?.t === 'i' ? Iv(-v.v, v.ab) : null;
    }
    return null;
  };
  //
  const Y = new Map();
  const yields = (g) => {
    if (!Y.has(g)) {
      Y.set(g, false);
      of(g);
    }
    return Y.get(g);
  };
  function of(f) {
    if (memo.has(f)) return memo.get(f);
    const out = new Set();
    memo.set(f, out);
    const walked = W.has(f.name);
    const defs = new Map(),
      roots = [];
    const def = (n, e) => {
      let l = defs.get(n);
      if (!l) defs.set(n, (l = []));
      l.push(e);
    };
    walkS(f.body, (s) => {
      if (s.k === 'let' || s.k === 'var') def(s.n, s.e || { k: 'zero' });
      else if (s.k === 'set') {
        const r = root(s.l);
        if (r) {
          def(r, s.e || { k: 'zero' });
          if (s.op !== '=')
            walkE(s.l, (x) => {
              if (x.k === 'mem') wild.add(x.n);
            });
        }
      } else if (s.k === 'if' || s.k === 'switch') roots.push(s.c);
      else if (s.k === 'return' && !walked && s.e) roots.push(s.e);
      if (walked)
        for (const e of [s.e, s.c, s.l])
          walkE(e, (x) => {
            if (x.k === 'fn' && W.has(x.n)) {
              for (const m of of(M.fns.get(x.n))) out.add(m);
              roots.push(...x.args);
            }
          });
    });
    const params = new Set(f.params.map((q) => q.n));
    //
    const may = new Map();
    const can = (e) => {
      if (!e) return false;
      switch (e.k) {
        case 'num':
        case 'bool':
        case 'zero':
          return true;
        case 'par':
        case 'un':
          return can(e.e);
        case 'mem':
          return can(e.e);
        case 'idx': {
          const b = strip(e.e);
          if (b.k === 'id' && !defs.has(b.n) && !params.has(b.n))
            return (b.n === 'mr_tab' || b.n === 'mr_cfg') && can(e.i);
          return can(e.e) && can(e.i);
        }
        case 'id': {
          if (params.has(e.n)) return true;
          if (!defs.has(e.n)) return glob.get(e.n)?.kw === 'const';
          return may.get(e.n) || false;
        }
        case 'bin':
          return e.op === '&&' || e.op === '||' ? can(e.l) || can(e.r) : can(e.l) && can(e.r);
        case 'fn': {
          const g = M.fns.get(e.n);
          if (g) return W.has(e.n) || (small(g) && yields(g));
          if (e.n === 'select' || e.n === 'all' || e.n === 'any' || VEC.test(e.ty) || structs.has(e.n)) return true;
          return KNOWN.has(e.n) && e.args.every(can);
        }
      }
      return false;
    };
    for (let ch = true; ch;) {
      ch = false;
      for (const [n, l] of defs)
        if (!may.get(n) && l.some(can)) {
          may.set(n, true);
          ch = true;
        }
    }
    let done = new Set(),
      into = out,
      plain = false;
    const need = (e, tested) => {
      if (!e) return;
      switch (e.k) {
        case 'id':
          if (!done.has(e.n)) {
            done.add(e.n);
            for (const d of defs.get(e.n) || []) need(d);
          }
          return;
        case 'mem':
          if (fields.has(e.n)) {
            into.add(e.n);
            if (!tested || plain) wild.add(e.n);
          }
          need(e.e);
          return;
        case 'bin':
          if (e.op !== '&&' && e.op !== '||' && !can(e)) return;
          if (CMP.has(e.op)) {
            const l = strip(e.l),
              r = strip(e.r),
              kr = fixedNum(r),
              kl = kr ? null : fixedNum(l);
            const m = kr ? l : kl ? r : null;
            if (m?.k === 'mem' && fields.has(m.n)) {
              let t = tests.get(m.n);
              if (!t) tests.set(m.n, (t = []));
              t.push(kr ? [e.op, kr, false] : [e.op, kl, true]);
              need(m, true);
              return;
            }
          }
          need(e.l);
          need(e.r);
          return;
        case 'fn': {
          const g = M.fns.get(e.n);
          if (g) {
            if (W.has(e.n)) {
              ask(e.n);
              return;
            }
            if (!small(g)) return;
            for (const m of of(g)) into.add(m);
          } else if (!can(e)) return;
          for (const a of e.args) need(a);
          return;
        }
        case 'idx':
          if (can(e)) {
            need(e.e);
            need(e.i);
          }
          return;
        default:
          for (const c of kids(e)) need(c);
      }
    };
    for (const r of roots) need(r);
    //
    if (walked)
      back.set(f.name, () => {
        done = new Set();
        into = new Set();
        plain = true;
        walkS(f.body, (s) => {
          if (s.k === 'return') need(s.e);
        });
      });
    if (!walked) {
      let y = false;
      walkS(f.body, (s) => {
        if (s.k === 'return' && s.e && can(s.e)) y = true;
      });
      Y.set(f, y);
    }
    return out;
  }
  function ask(n) {
    if (asked.has(n)) return;
    asked.add(n);
    of(M.fns.get(n));
    back.get(n)?.();
  }
  const res = new Map();
  for (const n of W) res.set(n, of(M.fns.get(n)));
  for (const n of bodyRoots) ask(n);
  for (const m of wild) tests.delete(m);
  res.tests = tests;
  return res;
}

/* 
                                                                                                
                                                                               
                                                                                                 
                                             
 */
export function prune(R, data, opt = {}) {
  //
  for (let level = opt.level || 0; level < 2; level++) {
    const r = walkAll(R, data, opt, level);
    if (r !== OVER) return r;
  }
  return null;
}

function walkAll(R, data, opt, level) {
  const { src, T, M, body, start, text, glob, structs, size, pure, info, einf } = R;
  const OUT = opt.out || 'MkOut';
  const reach = (from, acc = new Set()) => {
    const todo = [...from];
    while (todo.length) {
      const n = todo.pop();
      if (acc.has(n)) continue;
      acc.add(n);
      for (const c of M.fns.get(n).calls) todo.push(c);
    }
    return acc;
  };
  //
  const region = body.body.list.slice(start);
  const top = new Set();
  for (const s of region) for (const c of info(s).c) top.add(c);
  const live = reach(top);
  const isOut = (n) => M.fns.get(n).ret === OUT;
  const big = opt.big ?? 700;
  const W = new Set();
  for (const n of live) {
    if (!isOut(n)) continue;
    const f = M.fns.get(n);
    if (opt.leaves ? size(f) > big : [...reach(f.calls)].some((c) => isOut(c) && size(M.fns.get(c)) > big)) W.add(n);
  }
  //
  const leads = new Map();
  const lead = (n) => {
    if (leads.has(n)) return leads.get(n);
    leads.set(n, false);
    let r = W.has(n);
    for (const c of M.fns.get(n).calls) if (lead(c)) r = true;
    leads.set(n, r);
    return r;
  };
  for (const n of live) if (lead(n)) W.add(n);
  //
  let end = region.length;
  while (end > 0 && !info(region[end - 1]).c.some((c) => W.has(c))) end--;
  if (!end) return null;
  //
  const fed = new Set();
  {
    const held = new Map();
    const calls = (e) => {
      const l = [];
      walkE(e, (x) => {
        if (x.k === 'fn' && W.has(x.n)) l.push(x.n);
        if (x.k === 'id' && held.has(x.n)) l.push(...held.get(x.n));
      });
      return l;
    };
    region.slice(0, end).forEach((s) => {
      if (!info(s).c.some((c) => W.has(c)) && !held.size) return;
      if ((s.k === 'let' || s.k === 'var') && s.e) {
        const b = strip(s.e);
        if (b.k === 'fn' && W.has(b.n)) {
          for (const a of b.args) for (const c of calls(a)) fed.add(c);
          held.set(s.n, [b.n]);
          return;
        }
      }
      walkS(s, (q) => {
        for (const e of [q.e, q.c, q.l]) for (const c of calls(e)) fed.add(c);
      });
    });
  }
  const steer = steering(R, W, OUT, fed);
  const escaped = new Set();
  for (const s of body.body.list.slice(0, start)) for (const c of info(s).c) escaped.add(c);
  for (const f of M.fns.values())
    if (f.attrs.length && f.name !== 'fpx_body') for (const c of f.calls) if (c !== 'fpx_body') escaped.add(c);
  //
  const seen = new Map(); //
  const mark = (s, b) => seen.set(s, (seen.get(s) || 0) | b);
  const markC = (s, k) => {
    let v = seen.get(s);
    if (!v) seen.set(s, (v = new Set()));
    v.add(k);
  };
  let budget = opt.budget ?? 2e6;
  const maxWalks = opt.maxWalks ?? 8000,
    maxParts = opt.maxParts ?? 12000;
  const memo = new Map();
  let walks = 0;
  const zeroOf = (ty) => {
    const s = scalarOf(ty);
    if (s) return s === 'f' ? Fv(0) : s === 'b' ? FALSE : mkI(s, 0);
    const m = VEC.exec(ty || '');
    if (m) {
      const t = scalarOf(m[2] || m[3]);
      return t ? Vv(Array.from({ length: +m[1] }, () => zeroOf(m[2] || m[3]))) : null;
    }
    const S = structs.get(ty);
    if (S) {
      const Z = (R.zero ||= new Map());
      if (Z.has(ty)) return Z.get(ty);
      const f = {};
      for (const q of S.fields) {
        const z = zeroOf(q.ty);
        if (z) f[q.n] = z;
      }
      const v = Sv(ty, f);
      Z.set(ty, v);
      return v;
    }
    return null;
  };
  const typed = (x, ty) => {
    if (!x) return null;
    if (!ty) return concrete(x);
    const s = scalarOf(ty);
    if (s) return fit(x, s);
    const m = VEC.exec(ty);
    if (m) {
      const t = scalarOf(m[2] || m[3]);
      return t && x.t === 'v' && x.e.length === +m[1] ? Vv(x.e.map((y) => fit(y, t))) : null;
    }
    return x.t === 's' && x.ty === ty ? x : null;
  };
  const FT = (R.ft ||= new Map([...structs].map(([k, S]) => [k, new Map(S.fields.map((q) => [q.n, q.ty]))])));
  const fieldTy = (ty, n) => FT.get(ty)?.get(n);
  const gval = (n) => {
    const g = glob.get(n);
    if (!g || g.kw !== 'const' || !g.init) return null;
    if (!('val' in g)) {
      g.val = null;
      g.val = typed(ev(g.init, new Map(), false), g.ty);
    }
    return g.val;
  };
  const row4 = (u, k) => {
    const o = k * 4;
    return o >= 0 && o + 3 < u.length ? Vv([Uv(u[o]), Uv(u[o + 1]), Uv(u[o + 2]), Uv(u[o + 3])]) : null;
  };
  function readGlob(e, env) {
    //
    if (e.k === 'idx' && e.e.k === 'id' && !env.has(e.e.n)) {
      const n = e.e.n,
        g = glob.get(n);
      if (!g) return undefined;
      const src4 =
        n === 'mr_tab' && g.ty === 'array<vec4u>'
          ? data.tab
          : n === 'mr_cfg' && /^array<vec4u,\d+>$/.test(g.ty)
            ? data.cfg
            : null;
      if (!src4) return undefined;
      const i = ev(e.i, env, cur);
      if (!isInt(i)) return null;
      return row4(src4, i.v);
    }
    return undefined;
  }
  let cur = false; //
  let fixed = null; //
  function ev(e, env, rec) {
    const save = cur;
    cur = rec;
    const v = ev0(e, env);
    cur = save;
    return v;
  }
  function ev0(e, env) {
    if (fixed && fixed.has(e)) return fixed.get(e);
    switch (e.k) {
      case 'num':
        return e.lit === undefined ? (e.lit = literal(e.s)) : e.lit;
      case 'bool':
        return Bv(e.v);
      case 'par':
        return ev0(e.e, env);
      case 'id': {
        const v = env.get(e.n);
        return v === undefined ? gval(e.n) : v;
      }
      case 'mem': {
        if (e.e.k === 'id') {
          const v = env.get(e.e.n);
          if (v !== undefined) return v ? pick(v, e.n) : null;
        }
        const g = readGlob(e, env);
        return g !== undefined ? g : pick(ev0(e.e, env), e.n);
      }
      case 'idx': {
        const g = readGlob(e, env);
        if (g !== undefined) return g;
        const x = ev0(e.e, env),
          i = ev0(e.i, env);
        return x?.t === 'v' && isInt(i) ? x.e[i.v] || null : null;
      }
      case 'un': {
        if (e.op === '&') {
          const r = root(e.e);
          if (r && env.has(r)) env.set(r, null);
          for (let x = e.e; x && x.k !== 'id'; x = x.e) if (x.k === 'idx') ev0(x.i, env);
          return null;
        }
        const x = ev0(e.e, env);
        if (!x) return null;
        if (e.op === '!') return map1(x, (y) => (y.t === 'b' ? Bv(!y.v) : null));
        if (e.op === '-')
          return map1(x, (y) =>
            y.t === 'f' ? Fv(-y.v, y.ap, y.ab) : y.t === 'i' && y.v !== -2147483648 ? Iv(-y.v, y.ab) : null,
          );
        if (e.op === '~')
          return map1(x, (y) => (y.t === 'u' && !y.ab ? Uv(~y.v) : y.t === 'i' && !y.ab ? Iv(~y.v) : null));
        return null;
      }
      case 'bin': {
        if (e.op === '&&' || e.op === '||') {
          const l = ev0(e.l, env),
            want = e.op === '||';
          if (l?.t === 'b' && l.v === want) return l;
          return bin(e.op, l, ev0(e.r, env));
        }
        const l = ev0(e.l, env),
          r = ev0(e.r, env);
        return bin(e.op, l, r);
      }
      case 'fn':
        return call(e, env);
    }
    return null;
  }
  function call(e, env) {
    const n = e.n,
      A = e.args.map((a) => ev0(a, env)),
      f = M.fns.get(n);
    if (f) {
      if (cur && W.has(n)) return enter(f, A);
      if (cur) escaped.add(n);
      return helper(f, A);
    }
    const vm = VEC.exec(e.ty);
    if (vm) {
      const len = +vm[1];
      let t = scalarOf(vm[2] || vm[3]);
      if (!A.length) return t ? zeroOf(e.ty) : null;
      const ab = !t && A.every((x) => x && (x.t === 'v' ? x.e.every((y) => y?.ab) : x.ab));
      if (!t) {
        const k = A.flatMap((x) => (x?.t === 'v' ? x.e : [x])).filter(Boolean);
        if (!k.length) return null;
        t = (k.find((x) => !x.ab) || (k.some((x) => x.t === 'f') ? { t: 'f' } : k[0])).t;
      }
      const c = (x) => {
        const y = conv(x, t);
        return y && ab ? { ...y, ab: true } : y;
      };
      if (A.length === 1 && A[0] && isSc(A[0])) return Vv(Array.from({ length: len }, () => c(A[0])));
      if (A.length === 1) return A[0]?.t === 'v' && A[0].e.length === len ? Vv(A[0].e.map(c)) : null;
      if (A.length === len && A.every((x) => !x || isSc(x))) return Vv(A.map(c));
      if (A.some((x) => !x)) return null;
      const o = A.flatMap((x) => (x.t === 'v' ? x.e : [x]));
      return o.length === len ? Vv(o.map(c)) : null;
    }
    if (structs.has(n)) {
      if (!A.length) return zeroOf(n);
      const S = structs.get(n),
        o = {};
      if (S.fields.length !== A.length) return null;
      S.fields.forEach((q, i) => {
        const v = typed(A[i], q.ty);
        if (v) o[q.n] = v;
      });
      return Sv(n, o);
    }
    switch (n) {
      case 'f32':
      case 'u32':
      case 'i32':
      case 'bool':
        return A.length === 1 && isSc(A[0]) ? conv(A[0], scalarOf(n)) : null;
      case 'bitcast': {
        const ty = e.ty.slice(8, -1),
          m = VEC.exec(ty),
          t = scalarOf(m ? m[2] || m[3] : ty);
        if (!t || t === 'b' || !A[0] || (m ? A[0].t !== 'v' : !isSc(A[0]))) return null;
        return map1(A[0], (x) => {
          if (!isNum(x) || x.ap || x.ab) return null;
          const u = x.t === 'f' ? f2u(x.v) : x.v >>> 0;
          return t === 'f' ? Fv(u2f(u)) : mkI(t, u);
        });
      }
      case 'select': {
        if (A.length !== 3) return null;
        const [a, b, c] = A;
        if (c?.t === 'b') {
          const x = c.v ? b : a,
            o = c.v ? a : b;
          if (x?.ab && o && !o.ab && isSc(o)) return fit(x, o.t);
          if (x?.ab && !o) return null;
          if (x?.t === 'v' && x.e.some((y) => y?.ab)) return null;
          return x;
        }
        if (isSc(a) && isSc(b) && same(a, b)) return a;
        return null;
      }
      case 'min':
      case 'max':
        return A.length === 2
          ? mapN(A, (x, y) => {
              const c = bin(n === 'min' ? '<=' : '>=', x, y);
              if (!c) return null;
              const r = c.v ? x : y,
                o = c.v ? y : x;
              return r.ab && !o.ab ? fit(r, o.t) : r;
            })
          : null;
      case 'clamp':
        return A.length === 3
          ? mapN(A, (x, lo, hi) => {
              const ok = bin('<=', lo, hi);
              if (!ok?.v) return null;
              const c1 = bin('<', x, lo);
              if (!c1) return null;
              const m = c1.v ? lo : x;
              const c2 = bin('>', m, hi);
              if (!c2) return null;
              const r = c2.v ? hi : m;
              const k = [x, lo, hi].find((q) => !q.ab);
              return r.ab && k ? fit(r, k.t) : r;
            })
          : null;
      case 'abs':
        return map1(A[0], (x) =>
          x.t === 'f'
            ? Fv(Math.abs(x.v), x.ap, x.ab)
            : x.t === 'u'
              ? x
              : x.t === 'i' && x.v !== -2147483648
                ? Iv(Math.abs(x.v), x.ab)
                : null,
        );
      case 'saturate':
        return map1(A[0], (x) => (isNum(x) ? Fv(Math.min(1, Math.max(0, x.v)), x.ap) : null));
      case 'all':
      case 'any': {
        const x = A[0];
        if (!x) return null;
        const l = x.t === 'v' ? x.e : [x],
          want = n === 'any';
        if (l.some((y) => y?.t === 'b' && y.v === want)) return Bv(want);
        return l.every((y) => y?.t === 'b') ? Bv(!want) : null;
      }
    }
    return null;
  }
  //
  let rv = null,
    ADDR = body.addr;
  const copy = (env) => new Map(env);
  const merge = (a, b) => {
    for (const [k, v] of a) if (v) a.set(k, join(v, b.get(k)));
    return a;
  };
  const forget = (s, env, rec) => {
    const I = info(s);
    for (const n of I.w) if (env.has(n)) env.set(n, null);
    if (rec) for (const c of I.c) escaped.add(c);
  };
  function block(b, env, rec, own = true) {
    let saved = null;
    for (const s of b.list) {
      if (--budget < 0) throw OVER;
      if (own && (s.k === 'let' || s.k === 'var')) (saved ||= []).push([s.n, env.has(s.n), env.get(s.n)]);
      else if (own && s.k === 'opaque') for (const n of s.decl) (saved ||= []).push([n, env.has(n), env.get(n)]);
      const r = exec(s, env, rec);
      if (r) {
        if (saved) restore(env, saved);
        return r;
      }
    }
    if (saved) restore(env, saved);
    return 0;
  }
  const restore = (env, saved) => {
    for (let i = saved.length - 1; i >= 0; i--) {
      const [n, had, v] = saved[i];
      if (had) env.set(n, v);
      else env.delete(n);
    }
  };
  function assign(l, op, v, env, rec) {
    while (l.k === 'par') l = l.e;
    const r = root(l);
    if (!r || !env.has(r) || ADDR.has(r)) {
      if (l.k !== 'id') for (let x = l; x && x.k !== 'id'; x = x.e) if (x.k === 'idx') ev(x.i, env, rec);
      return;
    }
    const path = [];
    for (let x = l; x.k !== 'id'; x = x.e) {
      if (x.k === 'par') continue;
      if (x.k !== 'mem') {
        for (let y = l; y && y.k !== 'id'; y = y.e) if (y.k === 'idx') ev(y.i, env, rec);
        env.set(r, null);
        return;
      }
      path.unshift(x.n);
    }
    const upd = (old, d, ty) => {
      if (d === path.length) {
        let nv =
          op === '='
            ? v
            : op === '++'
              ? bin('+', old, Iv(1, true))
              : op === '--'
                ? bin('-', old, Iv(1, true))
                : bin(op.slice(0, -1), old, v);
        if (!nv) return null;
        if (ty) return typed(nv, ty);
        if (old && isSc(old)) return fit(nv, old.t);
        if (old?.t === 'v') {
          const k = old.e.find(Boolean);
          return k ? Vv((nv.t === 'v' ? nv.e : []).map((y) => fit(y, k.t))) : null;
        }
        if (old?.t === 's') return nv.t === 's' ? nv : null;
        return nv.t === 's' ? nv : null;
      }
      if (!old) return null;
      if (old.t === 's') {
        const n = path[d],
          was = old.f[n] || null,
          nv = upd(was, d + 1, fieldTy(old.ty, n));
        if (nv === was) return old;
        const f = { ...old.f };
        if (nv) f[n] = nv;
        else delete f[n];
        return Sv(old.ty, f);
      }
      if (old.t === 'v' && d === path.length - 1 && path[d].length === 1 && path[d] in SW) {
        const i = SW[path[d]],
          k = old.e.find(Boolean),
          e = old.e.slice();
        e[i] = upd(e[i] || null, d + 1, k ? { f: 'f32', u: 'u32', i: 'i32', b: 'bool' }[k.t] : null);
        return Vv(e);
      }
      return null;
    };
    env.set(r, upd(env.get(r), 0, null));
  }
  //
  function both(a, b, env, rec) {
    const e1 = copy(env),
      e2 = copy(env);
    const r1 = a ? a(e1) : 0,
      v1 = rv;
    const r2 = b ? b(e2) : 0,
      v2 = rv;
    if (r1 === BRK || r2 === BRK) return -1;
    if (r1 && r2) {
      rv = join(v1, v2);
      return RET;
    }
    const from = r1 ? e2 : r2 ? e1 : merge(e1, e2);
    for (const k of env.keys()) env.set(k, from.get(k));
    return 0;
  }
  function exec(s, env, rec) {
    switch (s.k) {
      case 'nop':
      case 'discard':
        return 0;
      case 'let':
      case 'var': {
        const v = s.e ? typed(ev(s.e, env, rec), s.ty) : zeroOf(s.ty);
        env.set(s.n, s.k === 'var' && ADDR.has(s.n) ? null : v || (s.ty && structs.has(s.ty) ? Sv(s.ty, {}) : null));
        return 0;
      }
      case 'set': {
        const v = s.e ? ev(s.e, env, rec) : null;
        assign(s.l, s.op, v, env, rec);
        return 0;
      }
      case 'call':
        ev(s.e, env, rec);
        return 0;
      case 'return':
        rv = s.e ? ev(s.e, env, rec) : null;
        return RET;
      case 'break':
        return BRK;
      case 'continue':
        return BRK;
      case 'block':
        return block(s, env, rec);
      case 'if': {
        const c = ev(s.c, env, rec);
        if (c?.t === 'b') {
          if (rec) mark(s, c.v ? 2 : 1);
          const b = c.v ? s.then : s.other;
          return b ? (b.k === 'block' ? block(b, env, rec) : exec(b, env, rec)) : 0;
        }
        if (rec) mark(s, 3);
        const go = (b) => (!b ? null : b.k === 'block' ? (E) => block(b, E, rec) : (E) => exec(b, E, rec));
        const r = both(go(s.then), go(s.other), env, rec);
        if (r < 0) {
          forget(s, env, rec);
          return 0;
        } //
        return r;
      }
      case 'switch': {
        const c = ev(s.c, env, rec);
        let vals = s.vals;
        if (vals === undefined) {
          vals = s.cases.map((k) => k.sel.map((x) => ev(x, new Map(), false)));
          if (vals.some((l) => l.some((x) => !isInt(x)))) vals = null;
          s.vals = vals;
        }
        if (vals && isInt(c)) {
          let k = vals.findIndex((l) => l.some((x) => x.v === c.v));
          if (k < 0) k = s.cases.findIndex((q) => q.def);
          if (k >= 0) {
            if (rec) markC(s, k);
            const r = block(s.cases[k].body, env, rec);
            return r === BRK ? 0 : r;
          }
        }
        if (rec) markC(s, -1);
        let acc = null,
          any = false;
        for (const k of s.cases) {
          const E = copy(env);
          const r = block(k.body, E, rec);
          if (r === RET) continue;
          if (r === BRK) forget(k.body, E, rec);
          acc = any ? merge(acc, E) : E;
          any = true;
        }
        if (!any) {
          rv = null;
          return RET;
        }
        for (const k of env.keys()) env.set(k, acc.get(k));
        return 0;
      }
      default: //
        forget(s, env, rec);
        if (s.k === 'opaque') for (const n of s.decl) env.set(n, null);
        return 0;
    }
  }
  const bind = (f, A) => {
    const env = new Map();
    f.params.forEach((p, i) => env.set(p.n, typed(A[i], p.ty) || (structs.has(p.ty) ? Sv(p.ty, {}) : null)));
    return env;
  };
  const carries = (ty, want, d = 0) => {
    if (!ty || d > 6) return false;
    if (ty === want) return true;
    const S = structs.get(ty);
    if (S) return S.fields.some((q) => carries(q.ty, want, d + 1));
    return ty.startsWith('array<') && ty.includes(want);
  };
  //
  const keepOf = new Map();
  const kept = (f, ty) => {
    const k = f.name + ':' + ty;
    let l = keepOf.get(k);
    if (!l) {
      const S = steer.get(f.name),
        all = carries(f.ret, ty);
      l = (structs.get(ty)?.fields || []).map((q) => q.n).filter((n) => all || (S.has(n) && f.allMem.has(n)));
      if (level > 0 && !all) l = l.filter((n) => /^(u32|i32|bool|vec[234]([ui]|<[ui]32>))$/.test(fieldTy(ty, n) || ''));
      keepOf.set(k, l);
    }
    return l;
  };
  //
  const reps = new Map();
  const rep = (n, v) => {
    const t = steer.tests.get(n);
    if (!t || !isInt(v)) return v;
    const k = n + '|' + v.t + '|' + t.map(([op, c, sw]) => keyOf(sw ? bin(op, c, v) : bin(op, v, c))).join('');
    let r = reps.get(k);
    if (!r) reps.set(k, (r = v));
    return r;
  };
  const thin = (f, x) => {
    if (x?.t !== 's') return x;
    const all = carries(f.ret, x.ty);
    const o = {};
    for (const n of kept(f, x.ty)) {
      const v = x.f[n];
      if (v) o[n] = v.t === 's' ? thin(f, v) : all ? v : rep(n, v);
    }
    return Sv(x.ty, o);
  };
  const narrow = (f, A) =>
    A.map((x) =>
      x?.t === 's' && !carries(f.ret, x.ty)
        ? '{' +
          Object.keys(x.f)
            .filter((k) => f.allMem.has(k))
            .sort()
            .map((k) => k + ':' + keyOf(x.f[k]))
            .join() +
          '}'
        : keyOf(x),
    ).join(';');
  function enter(f, A0) {
    const A = A0.map((x) => thin(f, x));
    const k = f.name + '|' + A.map(keyOf).join(';');
    if (memo.has(k)) return memo.get(k);
    if (++walks > maxWalks) throw OVER;
    const env = bind(f, A),
      ad = ADDR;
    rv = null;
    ADDR = f.addr;
    const r = block(f.body, env, true, false);
    ADDR = ad;
    const v = r === RET ? typed(rv, f.ret) : null;
    memo.set(k, v);
    return v;
  }
  const hmemo = (R.hmemo ||= new Map());
  function helper(f, A) {
    if (f.impure || !f.ret || f.ret === OUT) return null;
    if (f.small === undefined) f.small = size(f) <= 1500 && !f.opaque;
    if (!f.small) return null;
    if (A.length && !A.some((x) => x && (x.t !== 's' || Object.keys(x.f).some((k) => f.allMem.has(k))))) return null;
    const dyn = (f.dyn ??= [...f.allGlob].some((g) => glob.get(g).kw !== 'const'));
    const k = f.name + '|' + narrow(f, A),
      H = dyn ? memo : hmemo;
    if (H.has(k)) return H.get(k);
    const env = bind(f, A),
      keep = rv,
      ad = ADDR;
    rv = null;
    ADDR = f.addr;
    const r = block(f.body, env, false, false);
    ADDR = ad;
    const v = r === RET ? typed(rv, f.ret) : null;
    rv = keep;
    H.set(k, v);
    return v;
  }
  //
  function sliceBody(list, outer) {
    const anySteer = new Set();
    if (level > 0) {
      for (const n of W) for (const ty of structs.keys()) for (const m of kept(M.fns.get(n), ty)) anySteer.add(m);
    } else for (const S of steer.values()) for (const m of S) anySteer.add(m);
    for (const n of W) {
      const f = M.fns.get(n);
      if (f.params.some((q) => structs.has(q.ty) && carries(f.ret, q.ty))) return list;
    }
    const svars = new Set(),
      defs = new Map();
    let odd = false;
    const def = (k, e) => {
      let l = defs.get(k);
      if (!l) defs.set(k, (l = []));
      if (e) l.push(e);
    };
    const fieldOf = (l) => {
      //
      const path = [];
      let x = strip(l);
      while (x.k === 'mem') {
        path.unshift(x.n);
        x = strip(x.e);
      }
      return x.k === 'id' && path.length && svars.has(x.n) ? [x.n, path[0]] : null;
    };
    for (const s of list)
      walkS(s, (q) => {
        if (q.k === 'opaque') odd = true;
        if (q.k === 'let' || q.k === 'var') {
          const e = strip(q.e);
          if (
            (q.ty && structs.has(q.ty)) ||
            (e?.k === 'fn' && structs.has(M.fns.get(e.n)?.ret || e.n)) ||
            (e?.k === 'id' && svars.has(e.n))
          )
            svars.add(q.n);
        }
      });
    if (odd) return list;
    const want = new Set(),
      todo = [];
    const needKey = (k) => {
      if (!want.has(k)) {
        want.add(k);
        todo.push(k);
      }
    };
    const need = (e) => {
      if (!e) return;
      if (e.k === 'id') {
        needKey(e.n);
        if (svars.has(e.n)) needKey(e.n + '.*');
        return;
      }
      if (e.k === 'mem') {
        const fv = fieldOf(e);
        if (fv) {
          needKey(fv[0]);
          needKey(fv[0] + '.' + fv[1]);
          return;
        }
      }
      if (e.k === 'fn') {
        const g = M.fns.get(e.n);
        if (g && W.has(e.n)) {
          for (const a of e.args) {
            const b = strip(a);
            if (b.k === 'id' && svars.has(b.n)) {
              needKey(b.n);
              for (const m of anySteer) needKey(b.n + '.' + m);
            } else need(a);
          }
          return;
        }
        if (g && (g.impure || !g.ret || g.ret === OUT || size(g) > 1500)) {
          for (const a of e.args)
            walkE(a, (x) => {
              if (x.k === 'fn' && W.has(x.n)) need(x);
            });
          return;
        }
      }
      for (const c of kids(e)) need(c);
    };
    const names = new Set(),
      twice = new Set();
    const visit = (q) => {
      if (q.k === 'let' || q.k === 'var') {
        if (names.has(q.n)) twice.add(q.n);
        names.add(q.n);
        def(q.n, q.e);
      } else if (q.k === 'set') {
        const fv = fieldOf(q.l),
          r = root(q.l);
        if (fv) def(fv[0] + '.' + fv[1], q.e);
        else if (r) {
          def(r, q.e);
          for (let x = q.l; x && x.k !== 'id'; x = x.e) if (x.k === 'idx') need(x.i);
        }
      } else if (q.k === 'if' || q.k === 'switch') need(q.c);
      else if (q.k === 'return' || q.k === 'call') need(q.e);
      for (const e of [q.e, q.c, q.l]) if (e && einf(e).c.some((c) => W.has(c))) need(e);
      if (q.k === 'block') q.list.forEach(visit);
      else if (q.k === 'if') {
        visit(q.then);
        if (q.other) visit(q.other);
      } else if (q.k === 'switch') q.cases.forEach((c) => visit(c.body));
    };
    list.forEach(visit);
    if (twice.size) return list;
    //
    const from = new Map(),
      own = new Map();
    for (const v of svars) {
      const acc = new Set();
      for (const e of defs.get(v) || []) {
        const b = strip(e);
        if (b.k === 'id' && svars.has(b.n)) acc.add(b.n);
      }
      from.set(v, acc);
      own.set(v, []);
    }
    for (const k of defs.keys()) {
      const i = k.indexOf('.');
      if (i > 0) own.get(k.slice(0, i)).push(k);
    }
    while (todo.length) {
      const k = todo.pop(),
        i = k.indexOf('.');
      if (i < 0) {
        for (const e of defs.get(k) || []) {
          const b = strip(e);
          if (svars.has(k) && b.k === 'id' && svars.has(b.n)) needKey(b.n);
          else need(e);
        }
        continue;
      }
      const v = k.slice(0, i),
        m = k.slice(i);
      if (m === '.*') for (const o of own.get(v)) needKey(o);
      else for (const e of defs.get(k) || []) need(e);
      for (const o of from.get(v)) needKey(o + m);
    }
    const live = (q) => {
      if (info(q).c.some((c) => W.has(c)) || info(q).ret) return true;
      if (q.k === 'let' || q.k === 'var') return want.has(q.n) || outer.has(q.n) || glob.has(q.n) || M.fns.has(q.n);
      if (q.k === 'set') {
        const fv = fieldOf(q.l),
          r = root(q.l);
        return fv ? want.has(fv[0] + '.' + fv[1]) : !!r && want.has(r);
      }
      return true;
    };
    return list.filter((q) => {
      if (live(q)) return true;
      for (const c of info(q).c) escaped.add(c);
      return false;
    });
  }
  //
  //
  function bodyWords(list) {
    const rows = new Map();
    let base = null,
      ok = true;
    const words = new Set(),
      rest = [],
      direct = [];
    //
    const bodyRead = new Set();
    let loose = [...W].some((n) => {
      const f = M.fns.get(n);
      return f.params.some((q) => structs.has(q.ty) && carries(f.ret, q.ty));
    });
    for (const s of list) {
      if (s.k === 'let') {
        const t = text(s.e);
        let m;
        if ((m = /^mr_tab\[A\.part \* 4u(?: \+ ([1-3])u)?\]$/.exec(t))) {
          if (rows.has(s.n)) return null;
          rows.set(s.n, 4 * +(m[1] || 0));
          continue;
        }
        if (t === 'mr_cfg[1].x + A.part * 3u' && !base) {
          base = s.n;
          continue;
        }
        if (base && (m = /^mr_tab\[(\w+)(?: \+ ([12])u)?\]$/.exec(t)) && m[1] === base) {
          if (rows.has(s.n)) return null;
          rows.set(s.n, 16 + 4 * +(m[2] || 0));
          continue;
        }
      }
      rest.push(s);
    }
    const scan = (e) => {
      if (!e || !ok) return;
      if (e.k === 'mem' && e.e.k === 'id') {
        if (rows.has(e.e.n)) {
          if (!/^[xyzwrgba]{1,4}$/.test(e.n)) {
            ok = false;
            return;
          }
          for (const c of e.n) words.add(rows.get(e.e.n) + SW[c]);
          return;
        }
        if (e.e.n === 'A') {
          if (e.n === 'part') ok = false;
          return;
        }
      }
      if (e.k === 'idx' && e.e.k === 'id' && base && e.e.n === 'mr_tab') {
        const m = new RegExp(`^${base}(?: \\+ ([12])u)?$`).exec(text(e.i));
        if (m) {
          for (let c = 0; c < 4; c++) words.add(16 + 4 * +(m[1] || 0) + c);
          return;
        }
      }
      if (e.k === 'id') {
        if (rows.has(e.n)) {
          for (let c = 0; c < 4; c++) words.add(rows.get(e.n) + c);
          return;
        }
        if (e.n === 'A' || e.n === base || e.n === 'mr_tab') {
          ok = false;
          return;
        }
        return;
      }
      for (const c of kids(e)) scan(c);
    };
    const tyOf = new Map();
    for (const s of list) if ((s.k === 'var' || s.k === 'let') && s.ty) tyOf.set(s.n, s.ty);
    const isDirect = (q) =>
      q.k === 'set' &&
      q.op === '=' &&
      q.l.k === 'mem' &&
      q.l.e.k === 'id' &&
      steer.tests.has(q.l.n) &&
      fieldTy(tyOf.get(q.l.e.n), q.l.n) === 'u32' &&
      /^A\.part( \+ 1u)?$/.test(text(q.e));
    const holders = new Set();
    for (const s of rest) if (isDirect(s)) holders.add(s.l.e.n);
    const look = (e, arg) => {
      if (!e) return;
      if (e.k === 'mem') {
        if (e.e.k === 'id') {
          if (e.e.n !== 'A') bodyRead.add(e.n);
          return;
        }
        bodyRead.add(e.n);
      }
      if (e.k === 'id' && holders.has(e.n) && !arg) loose = true;
      if (e.k === 'fn' && W.has(e.n)) {
        for (const a of e.args) look(a, true);
        return;
      }
      for (const c of kids(e)) look(c, false);
    };
    for (const s of rest)
      walkS(s, (q) => {
        look(q.e);
        look(q.c);
        if (q.l && !(q.l.k === 'mem' && q.l.e.k === 'id')) look(q.l);
        else if (q.l && q.op !== '=') bodyRead.add(q.l.n);
      });
    const top = new Set(rest);
    const each = (q, f) => {
      if (!q || q.k === 'loop') return;
      f(q);
      if (q.k === 'block') q.list.forEach((c) => each(c, f));
      else if (q.k === 'if') {
        each(q.then, f);
        each(q.other, f);
      } else if (q.k === 'switch') q.cases.forEach((c) => each(c.body, f));
    };
    for (const s of rest)
      each(s, (q) => {
        if (q.k === 'opaque') {
          ok = false;
          return;
        }
        if ((q.k === 'let' || q.k === 'var') && (rows.has(q.n) || q.n === base || q.n === 'A')) ok = false;
        if (isDirect(q) && top.has(q) && !loose && !bodyRead.has(q.l.n)) {
          direct.push([q.l.n, q.e.k === 'bin' ? 1 : 0]);
          return;
        }
        scan(q.e);
        scan(q.c);
        if (q.l && q.l.k !== 'id') scan(q.l);
      });
    return ok ? { words: [...words], direct } : null;
  }
  //
  const attrTy = glob.get('mr_attr')?.ty.match(/^array<(\w+)>$/)?.[1];
  if (!attrTy || fieldTy(attrTy, 'part') !== 'u32') return null;
  for (const s of region.slice(end)) for (const c of info(s).c) escaped.add(c);
  const run = {
    k: 'block',
    list: sliceBody(
      region.slice(0, end),
      new Set([
        ...body.params.map((q) => q.n),
        ...body.body.list
          .slice(0, start)
          .filter((q) => q.n)
          .map((q) => q.n),
      ]),
    ),
  };
  const edits = [];
  //
  const env0 = new Map(body.params.map((p) => [p.n, null]));
  const head = { k: 'block', list: body.body.list.slice(0, start) };
  if (data.rigid) {
    const i0 = head.list.find((s) => s.k === 'let' && s.n === 'i0' && text(s.e) === 'mr_frm[ii]');
    let again = 0;
    walkS(body.body, (s) => {
      if ((s.k === 'let' || s.k === 'var') && s.n === 'i0') again++;
    });
    if (i0 && again === 1 && !body.opaque) {
      fixed = new Map();
      walkS(body.body, (s) => {
        for (const e of [s.e, s.c])
          walkE(e, (x) => {
            if (x.k !== 'bin' || (x.op !== '!=' && x.op !== '==')) return;
            const m = /^\(i0\.w & (512|1024|1536)u\) (!=|==) 0u$/.exec(text(x));
            if (m) fixed.set(x, Bv(m[2] === '=='));
          });
      });
      for (const [x, v] of fixed) {
        edits.push([T[x.a].a, T[x.b - 1].b, String(v.v)]);
      }
    }
  }
  try {
    block(head, env0, true, false);
    //
    const B = opt.dedupe !== false && data.cfg.length > 4 ? bodyWords(run.list) : null,
      done = new Set(),
      x0 = data.cfg[4];
    const sigOf = (p) => {
      let k = '';
      for (const w of B.words) k += data.tab[w < 16 ? p * 16 + w : (x0 + p * 3) * 4 + w - 16] + ',';
      for (const [n, d] of B.direct) k += rep(n, Uv(p + d)).v + ';';
      return k;
    };
    let walkedParts = 0;
    for (let p = 0; p < data.parts; p++) {
      if (B) {
        const k = sigOf(p);
        if (done.has(k)) continue;
        done.add(k);
      }
      if (++walkedParts > maxParts) throw OVER;
      const env = new Map(env0);
      env.set('A', Sv(attrTy, { part: Uv(p) }));
      block(run, env, true, false);
    }
  } catch (e) {
    if (e === OVER) return OVER;
    throw e;
  }
  //
  const out = reach(escaped);
  const lit = (e) => {
    while (e.k === 'par') e = e.e;
    return e.k === 'bool';
  };
  const settle = (s) => {
    const v = seen.get(s);
    if (v === undefined) return;
    if (s.k === 'if') {
      if ((v === 1 || v === 2) && !lit(s.c) && pure(s.c)) {
        edits.push([T[s.c.a].a, T[s.c.b - 1].b, v === 2 ? 'true' : 'false']);
      }
    } else if (s.k === 'switch' && !v.has(-1))
      s.cases.forEach((k, i) => {
        if (!v.has(i) && !k.def) {
          edits.push([T[k.a].a, T[k.b - 1].b, '']);
        }
      });
  };
  if (opt.body !== false) {
    walkS(head, settle);
    walkS(run, settle);
  }
  for (const n of W) if (!out.has(n)) walkS(M.fns.get(n).body, settle);
  //
  edits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let settled = 0;
  let code = '',
    at = 0;
  for (const [a, b, s] of edits) {
    if (a < at) continue;
    code += src.slice(at, a) + s;
    at = b;
    settled++;
  }
  code += src.slice(at);
  return {
    code,
    settled,
    walks,
    level,
    walked: [...W].filter((n) => !out.has(n)),
    lost: [...W].filter((n) => out.has(n)),
    edits: opt.debug ? edits.map(([a, b, s]) => src.slice(a, Math.min(b, a + 90)) + ' => ' + s) : undefined,
  };
}
const OVER = Symbol('over');

// ---- choices made by the frame time alone: `fn gate(t: f32) -> T { if (t < 5.0) { return A; } return B; }`

const isTime = (e) => {
  while (e?.k === 'par') e = e.e;
  return (
    e?.k === 'mem' &&
    ((e.n === 'time' && e.e.k === 'id') ||
      (e.n === 'w' && e.e.k === 'mem' && e.e.n === 'cam' && e.e.e.k === 'id' && e.e.e.n === 'OF'))
  );
};

/*                                                                  */
function timeIsFrame(src) {
  const writes = [...src.matchAll(/\.time\s*=(?!=)\s*([^;]*);/g)];
  if (
    writes.some((w) => w[1].trim() !== 'OF.cam.w') ||
    /\.time\s*([-+*/%&|^]|<<|>>)=|\.time\s*(\+\+|--)|(^|[^&])&\s*\(?\s*[\w.\[\]]+\.time\b/.test(src)
  )
    return false;
  for (const m of src.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g))
    if (/\btime\s*:/.test(m[2]) && new RegExp(`\\b${m[1]}\\s*\\(`).test(src)) return false;
  return !/\b(let|var|const)\s+OF\b|[(,]\s*OF\s*:/.test(src);
}

/* 
                                                                            
                                                                                                              
 */
export function timeGates(R) {
  const { src, T, M, text, glob, structs } = R;
  if (!timeIsFrame(src)) return [];
  const names = (e) => {
    const s = new Set();
    walkE(e, (x) => {
      if (x.k === 'id') s.add(x.n);
      if (x.k === 'fn') s.add(x.n + '(');
    });
    return s;
  };
  const fixedText = (e, depth = 0) =>
    [...names(e)].every((n) => {
      if (n.endsWith('(')) {
        const c = n.slice(0, -1);
        return !M.fns.has(c) && (structs.has(c) || VEC.test(c) || !!scalarOf(c));
      }
      const g = glob.get(n);
      return g?.kw === 'const' && !!g.init && depth < 4 && fixedText(g.init, depth + 1);
    });
  const G = new Map();
  const cval = (n) => {
    const g = glob.get(n);
    return g?.kw === 'const' && g.init ? cev(g.init, null, 0) : null;
  };
  //
  function cev(e, p, t, cuts) {
    switch (e.k) {
      case 'num':
        return literal(e.s);
      case 'bool':
        return Bv(e.v);
      case 'par':
        return cev(e.e, p, t, cuts);
      case 'id':
        return e.n === p ? Fv(t) : cval(e.n);
      case 'un': {
        const x = cev(e.e, p, t, cuts);
        if (!x) return null;
        if (e.op === '!' && x.t === 'b') return Bv(!x.v);
        if (e.op === '-' && x.t === 'f') return Fv(-x.v, false, x.ab);
        if (e.op === '-' && x.t === 'i') return Iv(-x.v, x.ab);
        return null;
      }
      case 'bin': {
        if (e.op === '&&' || e.op === '||') {
          const l = cev(e.l, p, t, cuts),
            r = cev(e.r, p, t, cuts);
          return l?.t === 'b' && r?.t === 'b' ? bin(e.op, l, r) : null;
        }
        if (!['<', '>', '<=', '>='].includes(e.op)) return null;
        const strip = (x) => {
          while (x.k === 'par') x = x.e;
          return x;
        };
        const L = strip(e.l),
          Rr = strip(e.r),
          lt = L.k === 'id' && L.n === p,
          rt = Rr.k === 'id' && Rr.n === p;
        if (lt === rt) return null;
        const o = lt ? Rr : L;
        if (names(o).has(p)) return null;
        const k = cev(o, p, t);
        if (!isNum(k)) return null;
        cuts?.add(Math.fround(k.v));
        const a = Fv(t),
          b = Fv(k.v);
        return lt ? bin(e.op, a, b) : bin(e.op, b, a);
      }
      case 'fn': {
        const g = gate(e.n);
        if (!g || e.args.length !== 1) return null;
        let a = e.args[0];
        while (a.k === 'par') a = a.e;
        if (a.k !== 'id' || a.n !== p) return null;
        if (cuts) for (const c of g.cuts) cuts.add(c);
        const r = g.at(t);
        return r === 'true' ? TRUE : r === 'false' ? FALSE : null;
      }
    }
    return null;
  }
  function gate(n) {
    if (G.has(n)) return G.get(n);
    G.set(n, null);
    const f = M.fns.get(n);
    if (!f || f.params.length !== 1 || f.params[0].ty !== 'f32' || !f.ret || f.impure || R.size(f) > 6000) return null;
    const p = f.params[0].n,
      cuts = new Set();
    const result = (e) => {
      if (!e) return null;
      let x = e;
      while (x.k === 'par') x = x.e;
      if (fixedText(x)) {
        const s = text(x);
        return () => s;
      }
      if (f.ret === 'bool' && cev(x, p, 0, cuts)?.t === 'b') return (t) => String(cev(x, p, t).v);
      return null;
    };
    const steps = [];
    let last = null;
    for (const s of f.body.list) {
      if (s.k === 'return') {
        last = result(s.e);
        break;
      }
      if (s.k !== 'if') return null;
      for (let q = s; q;) {
        if (q.k === 'block') {
          const b = q.list;
          if (b.length !== 1 || b[0].k !== 'return') return null;
          last = result(b[0].e);
          break;
        }
        const b = q.then.list;
        if (b.length !== 1 || b[0].k !== 'return') return null;
        const r = result(b[0].e),
          c = q.c;
        if (!r || cev(c, p, 0, cuts)?.t !== 'b') return null;
        steps.push([c, r]);
        q = q.other;
      }
      if (last) break;
    }
    if (!last) return null;
    const g = {
      name: n,
      ret: f.ret,
      cuts: [...cuts].sort((a, b) => a - b),
      calls: [],
      at: (t) => {
        for (const [c, r] of steps) if (cev(c, p, t).v) return r(t);
        return last(t);
      },
    };
    G.set(n, g);
    return g;
  }
  for (const f of M.fns.values())
    walkS(f.body, (q) => {
      for (const e of [q.e, q.c, q.l])
        walkE(e, (x) => {
          if (x.k === 'fn' && x.args.length === 1 && M.fns.has(x.n) && isTime(x.args[0])) {
            const g = gate(x.n);
            if (g) g.calls.push([T[x.a].a, T[x.b - 1].b]);
          }
        });
    });
  return [...G.values()].filter((g) => g && g.calls.length && g.cuts.length);
}

/*                                                        */
export function gateOver(g, t0, t1) {
  const v = g.at(Math.fround(t0));
  if (g.at(Math.fround(t1)) !== v) return null;
  const f = new Float32Array(1),
    u = new Uint32Array(f.buffer);
  const step = (x, d) => {
    f[0] = x;
    if (x === 0) return d * 1e-30;
    u[0] += x > 0 ? d : -d;
    return f[0];
  };
  for (const c of g.cuts) {
    if (c < t0 - 1e-3 || c > t1 + 1e-3) continue;
    for (const t of [step(c, -1), c, step(c, 1)]) if (t >= t0 && t <= t1 && g.at(t) !== v) return null;
  }
  return v;
}

/*                                                               */
export function applyGates(src, gates, t0, t1) {
  const edits = [],
    key = [];
  for (const g of gates) {
    const v = gateOver(g, t0, t1);
    if (v === null) continue;
    key.push(g.name + '=' + v);
    //
    const s = scalarOf(g.ret) && g.ret !== 'bool' && /^[-\d.]/.test(v) ? `${g.ret}(${v})` : `(${v})`;
    for (const [a, b] of g.calls) edits.push([a, b, s]);
  }
  edits.sort((a, b) => a[0] - b[0]);
  let code = '',
    at = 0;
  for (const [a, b, s] of edits) {
    code += src.slice(at, a) + s;
    at = b;
  }
  return { code: code + src.slice(at), key: key.join(';'), n: key.length };
}
