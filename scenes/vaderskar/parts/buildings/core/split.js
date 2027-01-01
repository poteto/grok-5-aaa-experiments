const PF = ['o', 'u', 'v', 'n', 'prof', 'rect', 'col', 'misc'];
const OF = ['o', 'r', 'vlo', 'vn', 'voff', 's0', 's1', 's2', 'st', 'hz0', 'hz1', 'wt0', 'wt1', 'bounce', 'x0', 'x1'];

const SUNLIT = new Set(['voff', 's0', 's1', 's2', 'st']);
const COMP = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const fr = Math.fround;

class Unknown extends Error {}
const no = (m) => {
  throw new Unknown(m);
};

const strip = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const TOK =
  /\s*(?:(0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fiuh]?)|([A-Za-z_]\w*)|(&&|\|\||==|!=|<=|>=|->|<<|>>|\+\+|--|[-+*/%&|^]=|[-+*/%&|^!~<>=(){}\[\],;:.]))/y;
function tokens(s) {
  const out = [];
  s = s.trimEnd();
  TOK.lastIndex = 0;
  while (TOK.lastIndex < s.length) {
    const m = TOK.exec(s);
    if (!m) no('syntax');
    out.push(m[1] ? { k: 'n', v: m[1] } : m[2] ? { k: 'i', v: m[2] } : { k: 'o', v: m[3] });
  }
  out.push({ k: 'e', v: '' });
  return out;
}

export function findFn(src, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(([^)]*)\\)\\s*(?:->\\s*(\\w+))?\\s*\\{`).exec(src);
  if (!m) return null;
  const a = m.index + m[0].length;
  let i = a,
    d = 1;
  while (d && i < src.length) {
    const c = src[i++];
    if (c === '{') d++;
    else if (c === '}') d--;
  }
  const args = m[1]
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => x.split(':').map((y) => y.trim()));
  return { args, ret: m[2], body: src.slice(a, i - 1), start: m.index, end: i };
}

const typeOf = (t) =>
  t === 'bool'
    ? 'b'
    : t === 'u32'
      ? 'u'
      : t === 'i32'
        ? 'i'
        : t === 'f32'
          ? 'f'
          : t === 'vec4f' || t === 'vec4<f32>'
            ? 'v'
            : no('type ' + t);
const isInt = (t) => t === 'u' || t === 'i' || t === 'a';
const isNum = (t) => isInt(t) || t === 'f';
const conv = (t, v) =>
  t === 'u'
    ? Math.max(0, Math.trunc(v)) >>> 0
    : t === 'i'
      ? Math.trunc(v) | 0
      : t === 'f'
        ? fr(+v)
        : t === 'b'
          ? !!v
          : v;
const join = (a, b) => {
  if (!isNum(a) || !isNum(b)) no('operand types');
  if (a === b) return a;
  if (a === 'a') return b;
  if (b === 'a') return a;
  no('mixed types');
};

const INPUTS = {
  gMat: 'u',
  gMode: 'u',
  gKind: 'u',
  gKind0: 'u',
  gPid: 'u',
  gOid: 'u',
  gVil: 'b',
  gAux: 'f',
  gPar: 'f',
  gSeed: 'f',
  gWear: 'f',
  gRoughIn: 'f',
  gExt: 'f',
};
const VARY = new Set(['gAux', 'gPar', 'gSeed', 'gWear', 'gRoughIn', 'gExt']);
const RET = {};

function compiler(env) {
  const { name, src } = env;
  const used = new Set(),
    fns = new Map(),
    consts = new Map(Object.entries(env.consts || {}));
  let privates = null,
    declared = null;
  const priv = (n) =>
    (privates ||= new Map(
      [...src.matchAll(/var\s*<\s*private\s*>\s*(\w+)\s*:\s*([\w<>]+)/g)].map((m) => [m[1], m[2]]),
    )).get(n);
  const constant = (n) => {
    if (consts.has(n)) return consts.get(n);
    declared ||= new Map(
      [...src.matchAll(/\bconst\s+(\w+)\s*(?::\s*(\w+))?\s*=\s*([^;]+);/g)].map((m) => [m[1], [m[2], m[3]]]),
    );
    const d = declared.get(n);
    if (!d) return null;
    consts.set(n, false);
    const P = parser(d[1], new Map()),
      e = P.expr();
    if (!P.end()) no('const');
    const t = d[0] ? typeOf(d[0]) : e.t,
      c = { t, v: conv(t, e.f({})) };
    consts.set(n, c);
    return c;
  };
  const fn = (n) => {
    if (fns.has(n)) return fns.get(n) || no('recursion');
    fns.set(n, null);
    const F =
      findFn(src, n) || (n === 'bIsMarine' || n === 'bIsChapel' ? findFn(env.core, n) : null) || no('call ' + n);
    const scope = new Map();
    F.args.forEach(([a, t], k) => scope.set(a, { t: typeOf(t), k }));
    const P = parser(F.body, scope),
      body = P.block(true),
      ret = typeOf(F.ret);
    const f = {
      t: ret,
      n: F.args.length,
      f: (T, args) => {
        const L = { T, v: args.slice(), r: undefined };
        body(L);
        return conv(ret, L.r);
      },
    };
    fns.set(n, f);
    return f;
  };
  function parser(text, scope, base = 0) {
    const tk = tokens(text);
    let p = 0;
    const S = { n: Math.max(base, scope.size) };
    const peek = () => tk[p].v,
      is = (v) => tk[p].k !== 'n' && tk[p].v === v;
    const eat = (v) => {
      if (!is(v)) no('expected ' + v);
      p++;
    };
    const id = () => {
      if (tk[p].k !== 'i') no('expected name');
      return tk[p++].v;
    };
    const type = () => {
      let t = id();
      if (is('<')) {
        p++;
        t += '<' + id() + '>';
        eat('>');
      }
      return typeOf(t);
    };
    const vec = (arr, at) => [arr[at] || 0, arr[at + 1] || 0, arr[at + 2] || 0, arr[at + 3] || 0];
    const table = (get) => (args) => {
      if (args.length !== 1 || !isInt(args[0].t)) no('table index');
      const a = args[0].f;
      return { t: 'v', f: (L) => get(L.T, a(L)) };
    };
    const one = (t, g) => (args) => {
      if (args.length !== 1 || !isNum(args[0].t)) no('cast');
      const a = args[0].f;
      return { t, f: (L) => g(a(L)) };
    };
    const math =
      (n, g, int = true) =>
      (args) => {
        if (args.length !== n) no('arity');
        const t = args.map((a) => a.t).reduce(join);
        if (!int && t !== 'f' && t !== 'a') no('float only');
        const A = args.map((a) => a.f),
          r = int ? t : 'f';
        return { t: r, f: (L) => conv(r, g(...A.map((a) => a(L)))) };
      };
    const even = (x) => {
      const r = Math.round(x);
      return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r;
    };
    const B = {
      [name + 'P']: table((T, k) => vec(env.panelX, T.gPid * 8 + k * 4)),
      [name + 'O']: table((T, k) => vec(env.objX, T.gOid * 8 + k * 4)),
      [name + 'D']: table((T, k) => vec(env.data, k * 4)),
      u32: one('u', (v) => conv('u', v)),
      i32: one('i', (v) => conv('i', v)),
      f32: one('f', (v) => fr(v)),
      abs: math(1, Math.abs),
      min: math(2, Math.min),
      max: math(2, Math.max),
      clamp: math(3, (x, a, b) => Math.min(Math.max(x, a), b)),
      floor: math(1, Math.floor, false),
      ceil: math(1, Math.ceil, false),
      round: math(1, even, false),
      trunc: math(1, Math.trunc, false),
      fract: math(1, (x) => x - Math.floor(x), false),
      saturate: math(1, (x) => Math.min(Math.max(x, 0), 1), false),
      select: (args) => {
        if (args.length !== 3 || args[2].t !== 'b') no('select');
        const t = args[0].t === 'b' && args[1].t === 'b' ? 'b' : join(args[0].t, args[1].t),
          [a, b, c] = args.map((x) => x.f);
        return { t, f: (L) => (c(L) ? b(L) : a(L)) };
      },
    };
    function primary() {
      const k = tk[p];
      if (k.k === 'n') {
        p++;
        const s = k.v,
          last = s[s.length - 1];
        if (/^0[xX]/.test(s)) {
          const v = parseInt(s.replace(/[iu]$/, ''), 16);
          return { t: last === 'u' ? 'u' : last === 'i' ? 'i' : 'a', f: () => v };
        }
        if (last === 'h') no('f16');
        const t = last === 'u' ? 'u' : last === 'i' ? 'i' : /[.eEf]/.test(s) ? 'f' : 'a',
          v = conv(t, parseFloat(s));
        return { t, f: () => v };
      }
      if (is('(')) {
        p++;
        const e = expr();
        eat(')');
        return e;
      }
      const n = id();
      if (n === 'true' || n === 'false') {
        const v = n === 'true';
        return { t: 'b', f: () => v };
      }
      if (is('(')) {
        p++;
        const args = [];
        while (!is(')')) {
          args.push(expr());
          if (!is(')')) eat(',');
        }
        p++;
        if (Object.hasOwn(B, n)) return B[n](args);
        const F = fn(n);
        if (F.n !== args.length) no('arity');
        const A = args.map((a) => a.f);
        return {
          t: F.t,
          f: (L) =>
            F.f(
              L.T,
              A.map((a) => a(L)),
            ),
        };
      }
      const l = scope.get(n);
      if (l) {
        if (!l.t) no('unknown local');
        const q = l.k;
        return {
          t: l.t,
          f: (L) => L.v[q],
          set: l.mut
            ? (L, v) => {
                L.v[q] = v;
              }
            : null,
        };
      }
      if (Object.hasOwn(INPUTS, n)) {
        if (VARY.has(n)) used.add(n);
        return { t: INPUTS[n], f: (L) => L.T[n] };
      }
      if (n === 'gP' || n === 'gO') {
        eat('.');
        const fld = id(),
          i = (n === 'gP' ? PF : OF).indexOf(fld);
        if (i < 0 || (n === 'gO' && SUNLIT.has(fld))) no('field ' + fld);
        return n === 'gP'
          ? { t: 'v', f: (L) => vec(env.pb, L.T.gPid * 32 + i * 4) }
          : {
              t: 'v',
              f: (L) => {
                const v = vec(env.ob, L.T.gOid * 64 + i * 4);
                if (fld === 'x0') v[0] = NaN;
                return v;
              },
            };
      }
      const c = constant(n);
      if (c === false) no('const');
      if (c) return { t: c.t, f: () => c.v };
      const pv = priv(n);
      if (pv) {
        const t = typeOf(pv);
        return {
          t,
          f: (L) => L.T.priv[n] ?? no('unset ' + n),
          set: (L, v) => {
            L.T.priv[n] = v;
          },
        };
      }
      no('reads ' + n);
    }
    function postfix() {
      let e = primary();
      for (;;) {
        let i;
        if (is('.')) {
          p++;
          const s = id();
          if (e.t !== 'v' || s.length !== 1 || !Object.hasOwn(COMP, s)) no('swizzle');
          i = COMP[s];
        } else if (is('[')) {
          p++;
          const x = expr();
          eat(']');
          if (e.t !== 'v' || !isInt(x.t)) no('index');
          const a = e.f,
            b = x.f;
          e = { t: 'f', f: (L) => chk(a(L)[b(L)]) };
          continue;
        } else return e;
        const a = e.f;
        e = { t: 'f', f: (L) => chk(a(L)[i]) };
      }
    }
    const chk = (v) => {
      if (v !== v || v === undefined) no('value');
      return v;
    };
    function unary() {
      if (is('!')) {
        p++;
        const e = unary();
        if (e.t !== 'b') no('!');
        return { t: 'b', f: (L) => !e.f(L) };
      }
      if (is('-')) {
        p++;
        const e = unary();
        if (!isNum(e.t) || e.t === 'u') no('-');
        return { t: e.t, f: (L) => -e.f(L) };
      }
      return postfix();
    }
    const LEVELS = [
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
    const CMP = {
      '==': (a, b) => a === b,
      '!=': (a, b) => a !== b,
      '<': (a, b) => a < b,
      '<=': (a, b) => a <= b,
      '>': (a, b) => a > b,
      '>=': (a, b) => a >= b,
    };
    const ARI = {
      '+': (a, b) => a + b,
      '-': (a, b) => a - b,
      '*': (a, b) => a * b,
      '/': (a, b) => a / b,
      '%': (a, b) => a % b,
      '|': (a, b) => a | b,
      '^': (a, b) => a ^ b,
      '&': (a, b) => a & b,
      '<<': (a, b) => a << b,
    };
    function binary(lv) {
      if (lv === LEVELS.length) return unary();
      let e = binary(lv + 1);
      while (tk[p].k === 'o' && LEVELS[lv].includes(tk[p].v)) {
        const op = tk[p++].v,
          r = binary(lv + 1),
          a = e.f,
          b = r.f;
        if (op === '||' || op === '&&') {
          if (e.t !== 'b' || r.t !== 'b') no(op);
          e = { t: 'b', f: op === '||' ? (L) => a(L) || b(L) : (L) => a(L) && b(L) };
        } else if (CMP[op]) {
          if (!(e.t === 'b' && r.t === 'b')) join(e.t, r.t);
          const g = CMP[op];
          e = { t: 'b', f: (L) => g(a(L), b(L)) };
        } else {
          const sh = op === '<<' || op === '>>',
            t = sh ? e.t : join(e.t, r.t);
          if (lv >= 3 && lv <= 6 && !isInt(t)) no(op);
          const g = op === '>>' ? (t === 'u' ? (x, y) => x >>> y : (x, y) => x >> y) : ARI[op];
          e = {
            t,
            f:
              t === 'f'
                ? (L) => fr(g(a(L), b(L)))
                : t === 'u'
                  ? (L) => Math.trunc(g(a(L), b(L))) >>> 0
                  : (L) => Math.trunc(g(a(L), b(L))) | 0,
          };
        }
      }
      return e;
    }
    const expr = () => binary(0);
    const cond = () => {
      const e = expr();
      if (e.t !== 'b') no('condition');
      return e.f;
    };
    function let_() {
      const kw = tk[p++].v,
        n = id(),
        t0 = is(':') ? (p++, type()) : null;
      let e = null;
      if (is('=')) {
        p++;
        e = expr();
      } else if (!t0 || t0 === 'v') no('var');
      eat(';');
      const t = t0 || e.t,
        q = S.n++;
      scope.set(n, { t, k: q, mut: kw === 'var' });
      return e
        ? (L) => {
            L.v[q] = conv(t, e.f(L));
          }
        : (L) => {
            L.v[q] = conv(t, 0);
          };
    }
    function stmt() {
      if (is('let') || is('var') || is('const')) return let_();
      if (is('return')) {
        p++;
        const e = expr();
        eat(';');
        return (L) => {
          L.r = e.f(L);
          return RET;
        };
      }
      if (is('if')) {
        p++;
        const c = cond();
        eat('{');
        const y = block();
        let n = null;
        if (is('else')) {
          p++;
          if (is('if')) n = stmt();
          else {
            eat('{');
            n = block();
          }
        }
        return (L) => (c(L) ? y(L) : n ? n(L) : undefined);
      }
      if (is('{')) {
        p++;
        return block();
      }
      if (is('switch')) {
        p++;
        const e = expr();
        if (!isInt(e.t)) no('switch');
        eat('{');
        const cases = new Map();
        let dflt = null;
        while (!is('}')) {
          const keys = [];
          let any = false;
          if (is('default')) {
            p++;
            any = true;
          } else {
            eat('case');
            for (;;) {
              if (is('default')) {
                p++;
                any = true;
              } else {
                const k = expr();
                if (!isInt(k.t)) no('case');
                keys.push(k.f({}));
              }
              if (!is(',')) break;
              p++;
              if (is('{') || is(':')) break;
            }
          }
          if (is(':')) p++;
          eat('{');
          const b = block();
          for (const k of keys) cases.set(k, b);
          if (any) dflt = b;
        }
        p++;
        return (L) => {
          const b = cases.get(e.f(L)) || dflt;
          return b ? b(L) : undefined;
        };
      }
      const l = primary();
      if (!l.set) no('statement');
      eat('=');
      const e = expr();
      eat(';');
      return (L) => {
        l.set(L, conv(l.t, e.f(L)));
      };
    }
    function block(top) {
      const saved = top ? null : new Map(scope),
        list = [];
      while (top ? tk[p].k !== 'e' : !is('}')) {
        if (tk[p].k === 'e') no('end');
        list.push(stmt());
      }
      if (!top) {
        p++;
        scope.clear();
        for (const [k, v] of saved) scope.set(k, v);
      }
      return (L) => {
        for (let i = 0; i < list.length; i++) if (list[i](L) === RET) return RET;
      };
    }
    return {
      expr,
      block,
      let_,
      cond,
      eat,
      is,
      id,
      peek,
      end: () => tk[p].k === 'e',
      mark: () => p,
      back: (q) => {
        p = q;
      },
      S,
      scope,
    };
  }
  return { fn, parser, used };
}

function postGuard(C, src, name) {
  const F = findFn(src, name);
  if (!F || F.args.length !== 3) return () => true;
  const [[s0], , [mat]] = F.args,
    steps = [];
  try {
    const scope = new Map([[mat, { t: 'u', k: 0 }]]),
      P = C.parser(F.body, scope, 1);
    let s = null;
    for (;;) {
      if (P.is('var') || P.is('let')) {
        const q = P.mark();
        const m = new RegExp(`^\\s*(?:var|let)\\s+(\\w+)\\s*(?::\\s*BS\\s*)?=\\s*${s0}\\s*;`).exec(F.body);
        if (q === 0 && m) {
          P.eat(P.peek());
          s = P.id();
          if (P.is(':')) {
            P.eat(':');
            P.id();
          }
          P.eat('=');
          P.id();
          P.eat(';');
          continue;
        }
        steps.push(P.let_());
        continue;
      }
      if (!P.is('if')) break;
      P.eat('if');
      const c = P.cond();
      P.eat('{');
      P.eat('return');
      const r = P.id();
      if (r !== s && r !== s0) break;
      P.eat(';');
      P.eat('}');
      if (P.is('else')) break;
      steps.push((L) => (c(L) ? RET : undefined));
    }
  } catch (e) {
    if (!(e instanceof Unknown)) return () => true;
  }
  if (!steps.length) return () => true;
  return (T) => {
    const L = { T, v: [T.gMat] };
    try {
      for (const f of steps) if (f(L) === RET) return false;
    } catch {
      return true;
    }
    return true;
  };
}

function oldKind(T, vilOnly) {
  const m = T.gMat,
    mar = !vilOnly && T.gAux > fr(0.08) && T.gAux < fr(0.42) && (T.gKind === 0 || T.gKind === 9) && !T.gVil,
    hull = T.gAux > fr(0.19);
  switch (m) {
    case 1:
      return mar ? 9 : 1;
    case 2:
      return mar && hull ? 7 : 1;
    case 3:
      return mar ? (hull ? 7 : 8) : 2;
    case 22:
      return mar ? 8 : 2;
    case 4:
    case 6:
      return mar ? 9 : 3;
    case 5:
      return !mar && T.gKind >= 3 && T.gKind <= 6 ? 3 : 6;
    case 7:
      return 0;
    case 8:
      return 4;
    case 10:
      return mar ? 9 : 4;
    case 9:
      return mar ? 9 : 5;
    case 16:
      return 5;
    case 12:
      return 6;
    case 17:
      return mar && hull ? 7 : 6;
    case 24:
      return mar ? 9 : 6;
    default:
      return 9;
  }
}

const hasFn = (src, f) => new RegExp(`\\bfn\\s+${f}\\s*\\(`).test(src);

export function splitRanges(B, sides, o = {}) {
  const U = new Uint8Array(B.vb),
    H = new Uint16Array(B.vb),
    W = new Uint32Array(B.vb),
    I = B.ib,
    PB = B.pb,
    OB = B.obuf;
  const share = new Set(o.share || []);
  const out = [];
  for (const side of sides) {
    const vilOnly = side.pipe === 'houses',
      core = strip(side.core);
    const consts = { VIL: { t: 'b', v: vilOnly }, VILONLY: { t: 'b', v: vilOnly } };
    const mods = side.mods.map((m) => ({ ...m, src: strip(m.wgsl) }));
    const takers = [],
      posts = [],
      varies = new Set();
    let why = null;
    for (const m of mods) {
      if (/\b(xTake|xPost|xGlass|bEval|bSurface|bSetup)\s*\(/.test(m.src)) {
        why = `${m.name} calls the dispatch`;
        break;
      }
      const C = compiler({
        name: m.name,
        src: m.src,
        core,
        consts,
        panelX: m.panelX,
        objX: m.objX,
        data: m.data,
        pb: PB,
        ob: OB,
      });
      if (hasFn(m.src, m.name + 'Takes') && hasFn(m.src, m.name + 'Surf')) {
        try {
          const F = C.fn(m.name + 'Takes');
          if (F.t !== 'b' || F.n !== 1) no('signature');
          takers.push({ m, f: F.f });
        } catch (e) {
          why = `${m.name}Takes: ${e.message}`;
          break;
        }
      }
      if (hasFn(m.src, m.name + 'Post')) posts.push({ m, f: postGuard(C, m.src, m.name + 'Post') });
      for (const v of C.used) varies.add(v);
    }
    if (!why && !takers.length) why = 'no modules';
    if (why) {
      out.push({ pipe: side.pipe, why });
      continue;
    }
    const detailMod = mods.find((m) => m.name === 'detail' && hasFn(m.src, 'detailTakesGlass'));
    const chapelMod = mods.find((m) => m.name === 'chapel' && hasFn(m.src, 'chapelTakesGlass'));
    const groups = [
      { name: 'shared', take: [], post: new Set(), old: new Set(), glass: false, onlyGlass: false, tris: 0 },
      {
        name: 'glass',
        take: [],
        sub: 'glass-plain',
        post: new Set(),
        old: null,
        glass: true,
        onlyGlass: true,
        tris: 0,
      },
    ];
    let glassSpecG = -1;
    if (detailMod) {
      glassSpecG = groups.length;
      groups.push({
        name: 'glass-detail',
        take: [],
        sub: 'glass-detail',
        post: new Set(),
        old: null,
        glass: true,
        onlyGlass: true,
        tris: 0,
      });
    } else if (chapelMod) {
      glassSpecG = groups.length;
      groups.push({
        name: 'glass-chapel',
        take: [],
        sub: 'glass-chapel',
        post: new Set(),
        old: null,
        glass: true,
        onlyGlass: true,
        tris: 0,
      });
    }
    for (const t of takers) {
      const calls = /\bxOld\b/.test(t.m.src);
      if (share.has(t.m.name)) {
        t.g = 0;
        groups[0].take.push(t.m.name);
        if (calls) groups[0].old = 'all';
        continue;
      }
      if (t.m.name === 'walls') {
        const gClad = groups.length;
        groups.push({
          name: 'walls-siding',
          take: ['walls'],
          sub: 'walls-clad',
          post: new Set(),
          old: calls ? 'all' : null,
          glass: false,
          onlyGlass: false,
          tris: 0,
        });
        const gPiece = groups.length;
        groups.push({
          name: 'walls-piece',
          take: ['walls'],
          sub: 'walls-piece',
          post: new Set(),
          old: calls ? 'all' : null,
          glass: false,
          onlyGlass: false,
          tris: 0,
        });
        const px = t.m.panelX;
        t.g = gPiece;
        t.sub = (T) => (T.gMat !== 32 && T.gKind === 1 && (px[T.gPid * 8 + 4] || 0) > 0.5 ? gClad : gPiece);
        continue;
      }
      if (t.m.name === 'marine') {
        const gJetty = groups.length;
        groups.push({
          name: 'marine-jetty',
          take: ['marine'],
          sub: 'marine-jetty',
          post: new Set(),
          old: calls ? 'all' : null,
          glass: false,
          onlyGlass: false,
          tris: 0,
        });
        const gBoat = groups.length;
        groups.push({
          name: 'marine-boat',
          take: ['marine'],
          sub: 'marine-boat',
          post: new Set(),
          old: calls ? 'all' : null,
          glass: false,
          onlyGlass: false,
          tris: 0,
        });
        const gGear = groups.length;
        groups.push({
          name: 'marine-gear',
          take: ['marine'],
          sub: 'marine-gear',
          post: new Set(),
          old: calls ? 'all' : null,
          glass: false,
          onlyGlass: false,
          tris: 0,
        });
        const ox = t.m.objX;
        t.g = gGear;
        t.sub = (T) => {
          const m = T.gMat,
            timber = m === 1 || m === 2 || m === 3 || m === 22,
            o0x = ox[T.gOid * 8] || 0;
          if (o0x >= 1.5) return timber || m === 17 ? gBoat : gGear;
          return timber ? gJetty : gGear;
        };
        continue;
      }
      t.g = groups.length;
      groups.push({
        name: t.m.name,
        take: [t.m.name],
        post: new Set(),
        old: calls ? 'all' : null,
        glass: false,
        onlyGlass: false,
        tris: 0,
      });
    }
    const T = { priv: {} },
      by = [0, 0, 0, 0, 0, 0];
    const AT = [28, 29, 30, 31, 34, 35],
      IX = { gSeed: 0, gWear: 1, gPar: 2, gRoughIn: 3, gAux: 4, gExt: 5 };
    const N8 = Float32Array.from({ length: 256 }, (_, i) => i / 255);
    const fill = () => {
      T.gSeed = N8[by[0]];
      T.gWear = N8[by[1]];
      T.gPar = N8[by[2]];
      T.gRoughIn = N8[by[3]];
      T.gAux = N8[by[4]];
      T.gExt = fr(N8[by[5]] * fr(0.51));
    };
    const read = (v) => {
      for (let i = 0; i < 6; i++) by[i] = U[v * 40 + AT[i]];
      fill();
    };
    const setup = (v) => {
      const m = U[v * 40 + 27],
        pid = H[v * 20 + 18],
        oid = H[v * 20 + 19];
      T.gMat = m;
      T.gPid = pid;
      T.gOid = oid;
      T.gMode = Math.floor(U[v * 40 + 15] / 32 + 0.5);
      T.gVil = OB[oid * 64 + 63] > 0.5;
      T.gKind0 = Math.max(0, Math.trunc(PB[pid * 32 + 11] + 0.5));
      const onPanel = T.gKind0 === 1 || T.gKind0 === 2 || T.gKind0 === 9;
      const clad = onPanel && T.gMode !== 2 && T.gMode !== 3 && (m === 1 || m === 3 || m === 22 || m === 2);
      T.gKind = !clad && onPanel ? 0 : T.gKind0;
    };
    const arg = [0];
    const owner = () => {
      T.priv = {};
      arg[0] = T.gMat;
      for (let i = 0; i < takers.length; i++) if (takers[i].f(T, arg)) return i + 1;
      return 0;
    };
    const offs = [...varies].map((v) => IX[v]);
    const prunes = (G) => G.old && G.old !== 'all';
    const note = (G) => {
      for (const q of posts) if (!G.post.has(q.m.name) && q.f(T)) G.post.add(q.m.name);
    };
    const memo = new Map();
    let last = null,
      mixed = 0;
    const same = (v, w) => {
      for (let i = 0; i < offs.length; i++) {
        const q = AT[offs[i]];
        if (U[v * 40 + q] !== U[w * 40 + q]) return false;
      }
      return true;
    };
    const look = (v) => {
      const b = v * 40,
        ids = W[v * 10 + 9],
        m = U[b + 27],
        mode = U[b + 15];
      if (last && last.ids === ids && last.m === m && last.mode === mode && same(v, last.v)) return last;
      let key = (ids * 256 + m) * 8 + (mode >> 5);
      for (let i = 0; i < offs.length; i++)
        key = i < 1 ? key * 256 + U[b + AT[offs[i]]] : key + ',' + U[b + AT[offs[i]]];
      let r = memo.get(key);
      if (!r) {
        if (m === 11) {
          setup(v);
          let gg = 1;
          if (glassSpecG >= 0) {
            if (detailMod && T.gKind === 7 && Math.trunc((PB[T.gPid * 32 + 24] || 0) + 0.5) !== 4) gg = glassSpecG;
            else if (chapelMod && T.gKind === 7 && (chapelMod.objX[T.gOid * 8] || 0) > 0.5) gg = glassSpecG;
          }
          r = { o: 0, g: gg };
        } else {
          setup(v);
          read(v);
          const o = owner(),
            tk = o ? takers[o - 1] : null,
            g = tk ? (tk.sub ? tk.sub(T) : tk.g) : 0;
          note(groups[g]);
          r = { o, g };
        }
        r.ids = ids;
        r.m = m;
        r.mode = mode;
        r.v = v;
        memo.set(key, r);
      }
      return (last = r);
    };
    const span8 = (a, b, c, q) => {
      const x = U[a * 40 + q],
        y = U[b * 40 + q],
        z = U[c * 40 + q];
      return [Math.min(x, y, z), Math.max(x, y, z)];
    };
    const steady = (r, a, b, c) => {
      let i = -1,
        lo = 0,
        hi = 0;
      for (const k of offs) {
        const q = AT[k],
          x = U[a * 40 + q],
          y = U[b * 40 + q],
          z = U[c * 40 + q];
        if (x === y && x === z) continue;
        if (i >= 0) return false;
        i = k;
        lo = Math.min(x, y, z);
        hi = Math.max(x, y, z);
      }
      const seen = (r.seen ||= new Map()),
        key = i * 65536 + lo * 256 + hi;
      let ok = seen.get(key);
      if (ok === undefined) {
        setup(a);
        read(a);
        ok = true;
        for (let x = lo; x <= hi && ok; x++) {
          by[i] = x;
          fill();
          if (owner() !== r.o) ok = false;
          else note(groups[r.g]);
        }
        seen.set(key, ok);
      }
      return ok;
    };
    const classOf = (a, b, c) => {
      const r = look(a);
      if (r.m === 11) return r.g;
      let g = r.g;
      if (offs.length && (!same(a, b) || !same(a, c)) && !steady(r, a, b, c)) {
        mixed++;
        g = 0;
      }
      const G = groups[g];
      if (prunes(G)) {
        setup(a);
        read(a);
        G.old.add(oldKind(T, vilOnly));
        if (!vilOnly) {
          const [lo, hi] = span8(a, b, c, 34);
          if (lo !== hi)
            for (const x of [lo, hi, 30, 60])
              if (x >= lo && x <= hi) {
                by[4] = x;
                fill();
                G.old.add(oldKind(T, vilOnly));
              }
        }
      }
      return g;
    };
    const spans = [],
      ranges = [];
    for (const b of B.objs)
      if (!!b.info.oneSided === side.one)
        for (const r of b.ranges) {
          if (r.open) {
            const k = { at: r.first, n: r.open.keep },
              d = { at: r.first + r.open.keep, n: r.solid - r.open.keep },
              x = { at: r.open.more.first, n: r.open.more.solid };
            spans.push(k, d, x);
            ranges.push([r, [k, d]], [r.open, [k, x]]);
          } else {
            const s = { at: r.first, n: r.solid };
            spans.push(s);
            ranges.push([r, [s]]);
          }
        }
    try {
      for (const s of spans) {
        const n = s.n / 3,
          cls = (s.cls = new Uint8Array(n)),
          cnt = (s.cnt = new Uint32Array(groups.length));
        for (let i = 0, k = s.at; i < n; i++, k += 3) {
          const g = classOf(I[k], I[k + 1], I[k + 2]);
          cls[i] = g;
          cnt[g]++;
          groups[g].tris++;
        }
      }
    } catch (e) {
      why = e.message;
    }
    if (!why && !groups.some((G) => G.tris)) why = 'no triangles';
    if (why) {
      out.push({ pipe: side.pipe, why });
      continue;
    }
    if (mixed)
      Object.assign(groups[0], {
        take: takers.map((t) => t.m.name),
        post: new Set(posts.map((q) => q.m.name)),
        old: 'all',
      });
    for (const s of spans) {
      const start = [];
      let at = s.at;
      s.parts = groups.map((_, g) => {
        const q = [at, s.cnt[g] * 3];
        start.push(at);
        at += q[1];
        return q;
      });
      if (s.parts.filter((q) => q[1]).length < 2) continue;
      const src = I.slice(s.at, s.at + s.n);
      for (let i = 0; i < s.cls.length; i++) {
        const g = s.cls[i],
          q = start[g];
        I[q] = src[i * 3];
        I[q + 1] = src[i * 3 + 1];
        I[q + 2] = src[i * 3 + 2];
        start[g] = q + 3;
      }
    }
    for (const [r, L] of ranges) r.parts = groups.map((_, g) => L.flatMap((s) => (s.parts[g][1] ? s.parts[g] : [])));
    const callsOld = (n) => /\bxOld\b/.test(mods.find((m) => m.name === n).src);
    out.push({
      pipe: side.pipe,
      one: side.one,
      mixed,
      groups: groups
        .map((G, i) => {
          const post = posts.map((q) => q.m.name).filter((n) => G.post.has(n));
          return { ...G, i, post, old: post.some(callsOld) ? 'all' : G.old };
        })
        .filter((G) => G.tris),
    });
  }
  return out;
}
