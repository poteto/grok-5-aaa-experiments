const NAMES = [
  'lean_worn',
  'lean_rill',
  'works_face',
  'works_runs',
  'finish_turf',
  'finish_frac',
  'stsurf_rel',
  'stsurf_grow',
  'stsurf_turf',
  'stlight_tex',
];
const BOTH = [12, 1, 2, 3, 4, 5, 6, 7, 8, 18, 10, 19, 20, 22, 24, 25, 26, 27, 28, 29];
const ORDER = [...BOTH, 11, 13, 14, 15, 16, 17, 21, 23];
const AT = new Map(ORDER.map((l, i) => [l, i]));
export const LAYER_PLAN = { a: ORDER.length, b: BOTH.length, at: (l) => AT.get(l) ?? -1 };
const decl = (n, v) => `const ${n}: i32 = ${v};`;
const named = (s) => NAMES.every((n, i) => s.includes(decl(n, 20 + i)));

export const planFits = (layers, opts) =>
  !opts?.matAB && !opts?.matLegacy && !opts?.matOff?.length && layers.map((l) => l.cname).join() === NAMES.join();

function close(s, i, o = '(', c = ')') {
  for (let d = 0, k = i; k < s.length; k++) {
    if (s[k] === o) d++;
    else if (s[k] === c && --d === 0) return k;
  }
  throw 0;
}

function args(s, i) {
  const out = [];
  let d = 0,
    st = i + 1;
  for (let k = st; k < s.length; k++) {
    const c = s[k];
    if (c === '(' || c === '[') d++;
    else if (d && (c === ')' || c === ']')) d--;
    else if (!d && (c === ',' || c === ')')) {
      let a = st,
        b = k;
      while (/\s/.test(s[a])) a++;
      while (b > a && /\s/.test(s[b - 1])) b--;
      out.push([a, b]);
      st = k + 1;
      if (c === ')') return out;
    }
  }
  throw 0;
}
const count = (s, re) => (s.match(re) || []).length;
const word = (w) => new RegExp(`(?<![\\w.])${w}\\b`, 'g');

export function packLayers(src) {
  if (!named(src)) return null;
  try {
    return rewrite(src);
  } catch {
    return null;
  }
}

function rewrite(src) {
  const s = src.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
  const fns = [...s.matchAll(/\bfn\s+(\w+)\s*\(/g)].map((m) => {
    const o = m.index + m[0].length - 1,
      b = s.indexOf('{', close(s, o));
    return { n: m[1], b, e: close(s, b, '{', '}'), p: args(s, o).map(([x, y]) => s.slice(x, y).split(':')[0].trim()) };
  });
  const fnAt = (i) => {
    let f = null;
    for (const g of fns) {
      if (g.b > i) break;
      f = g;
    }
    if (!f || i > f.e) throw 0;
    return f;
  };
  const dead = [...s.matchAll(/\bif\s*\(\s*false\s*\)\s*\{/g)].map((m) => {
    const b = m.index + m[0].length - 1;
    return [b, close(s, b, '{', '}')];
  });
  const edits = new Map(),
    need = (ok) => {
      if (!ok) throw 0;
    };
  const helpers = new Map(),
    todo = [];
  let tex = 0;
  const passed = new Set(),
    names = new Set();
  const colourOnly = (f, at, end) => {
    if (/^\.[cr]\b/.test(s.slice(end, end + 3))) return true;
    const v = /\blet\s+(\w+)\s*=\s*$/.exec(s.slice(Math.max(f.b, at - 60), at))?.[1];
    if (!v || !/^\s*;/.test(s.slice(end, end + 8))) return false;
    const body = s.slice(f.b, f.e);
    return count(body, word(v)) === 1 + count(body, new RegExp(`(?<![\\w.])${v}\\.[cr]\\b`, 'g'));
  };
  const use = ([a, b], both, at, end, via) => {
    const t = s.slice(a, b),
      f = fnAt(a),
      pi = f.p.indexOf(t);
    if (pi >= 0) {
      let h = helpers.get(f.n);
      if (!h) helpers.set(f.n, (h = { f, pi, t, both: false, seen: false }));
      need(h.pi === pi);
      passed.add(a);
      if (!h.seen || (both && !h.both)) {
        h.seen = true;
        h.both ||= both;
        todo.push(h);
      }
      return;
    }
    const k = NAMES.indexOf(t),
      lit = /^(\d+)([iu]?)$/.exec(t);
    if (k < 0 && !lit) {
      need(
        t === 'l' &&
          s.slice(f.b, a).includes('let l = select(7, 10, rope);') &&
          count(s.slice(f.b, f.e), /\b(?:let|var)\s+l\b/g) === 1,
      );
      return;
    }
    const l = lit ? +lit[1] : 20 + k,
      to = LAYER_PLAN.at(l);
    if (lit) edits.set(a, [b, Math.max(to, 0) + lit[2]]);
    else names.add(a);
    if (dead.some(([x, y]) => a > x && a < y)) return;
    need(to >= 0 && (!both || to < BOTH.length || (via === 'tri' && colourOnly(f, at, end))));
  };
  for (const m of s.matchAll(/\btextureSample(?:Grad|Level|Bias)?\s*\(\s*tex([AB])\b/g)) {
    const o = s.indexOf('(', m.index);
    tex++;
    use(args(s, o)[3], m[1] === 'B', m.index, close(s, o) + 1);
  }
  need(count(s, /\btex[AB]\b/g) === tex + count(s, /\bvar tex[AB]:/g));
  while (todo.length) {
    const h = todo.pop(),
      both = h.both;
    for (const m of s.matchAll(new RegExp(`(?<![\\w.])${h.f.n}\\s*\\(`, 'g'))) {
      if (/\bfn\s+$/.test(s.slice(Math.max(0, m.index - 8), m.index))) continue;
      const o = m.index + m[0].length - 1;
      use(args(s, o)[h.pi], both, m.index, close(s, o) + 1, h.f.n);
    }
  }
  need(NAMES.reduce((n, k) => n + count(s, word(k)) - 1, 0) === names.size);
  for (const h of helpers.values())
    for (const m of s.slice(h.f.b, h.f.e).matchAll(word(h.t))) need(passed.has(h.f.b + m.index));
  NAMES.forEach((n, i) => {
    const a = s.indexOf(decl(n, 20 + i)) + decl(n, '').length - 1;
    edits.set(a, [a + 2, String(LAYER_PLAN.at(20 + i))]);
  });
  let out = '',
    at = 0;
  for (const a of [...edits.keys()].sort((x, y) => x - y)) {
    const [b, v] = edits.get(a);
    out += src.slice(at, a) + v;
    at = b;
  }
  return out + src.slice(at);
}
