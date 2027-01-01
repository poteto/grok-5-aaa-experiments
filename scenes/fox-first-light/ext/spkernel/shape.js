const blank = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length));
const SIZE = {
  vec4f: 16,
  vec4u: 16,
  vec4i: 16,
  mat4x4f: 64,
  f32: 4,
  u32: 4,
  i32: 4,
  vec2f: 8,
  vec2u: 8,
  vec2i: 8,
  vec3f: 16,
  vec3u: 16,
  vec3i: 16,
};

export function bindings(code) {
  const out = [],
    S = blank(code);
  for (const m of S.matchAll(
    /((?:@\w+\s*\([^)]*\)\s*)+)var\s*<\s*(\w+)\s*(?:,\s*(\w+)\s*)?>\s*(\w+)\s*:\s*([^;]+);/g,
  )) {
    const g = /@group\s*\(\s*(\d+)/.exec(m[1]),
      b = /@binding\s*\(\s*(\d+)/.exec(m[1]);
    if (!g || !b) continue;
    const ty = m[5].replace(/\s/g, ''),
      a = /^array<(?:(\w+)|(vec[234])<([fiu])32>|(mat4x4)<f32>)>$/.exec(ty);
    const el = a ? a[1] || (a[2] ? a[2] + a[3] : 'mat4x4f') : undefined;
    out.push({
      g: +g[1],
      b: +b[1],
      space: m[2],
      mode: m[3] || 'read',
      name: m[4],
      ty,
      el,
      size: a ? SIZE[el] || 0 : 0,
    });
  }
  return out;
}

const once = (s, a) => {
  const i = s.indexOf(a);
  return i >= 0 && s.indexOf(a, i + 1) < 0;
};

const no = (why) => {
  throw { park: why };
};
const need = (v, why) => v || no(why);
const idRe = (n, g) => new RegExp(`(?<![.\\w])${n}\\b`, g ? 'g' : '');
const OPEN = { '(': ')', '[': ']', '{': '}' };

function past(S, o) {
  const a = S[o],
    b = OPEN[a];
  let d = 0;
  for (let i = o; i < S.length; i++) {
    const c = S[i];
    if (c === a) d++;
    else if (c === b && !--d) return i + 1;
  }
  no('unbalanced brackets');
}

function split(s, sep) {
  const out = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (!d && s.startsWith(sep, i)) {
      out.push(s.slice(a, i));
      a = i + sep.length;
      i = a - 1;
    }
  }
  out.push(s.slice(a));
  return out;
}
const tight = (s) => {
  let t = s.replace(/\s+/g, '');
  while (t[0] === '(' && past(t, 0) === t.length) t = t.slice(1, -1);
  return t;
};
const callOf = (t) => {
  const m = /^(\w+)\(/.exec(t);
  return m && past(t, m[1].length) === t.length ? [m[1], split(t.slice(m[1].length + 1, -1), ',').map(tight)] : null;
};
const lit = (t) => {
  const m = /^(\d+)u?$/.exec(t);
  return m ? +m[1] : null;
};
const isId = (t) => /^[A-Za-z_]\w*$/.test(t);
const SET = /^\s*(?:\.\s*(\w+)\s*)?([-+*\/%]?)=(?!=)/;

export function parked(code) {
  return park(code).code;
}

export function park(code) {
  try {
    return { code: parkIn(code), why: '' };
  } catch (e) {
    return { code: null, why: e?.park || 'unreadable kernel text' };
  }
}

function parkIn(code) {
  const C = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  need(!/\bspk[A-Z]/.test(C), 'names taken');
  const DECL = /\bvar\s+P\s*:\s*array\s*<\s*(?:vec3f|vec3\s*<\s*f32\s*>)\s*,\s*(\w+)\s*,?\s*>\s*;/;
  const entries = [...C.matchAll(/@compute\b/g)]
    .map((m) => {
      const o = C.indexOf('{', m.index);
      return { at: m.index, o, e: past(C, o) };
    })
    .filter((q) => DECL.test(C.slice(q.o, q.e)));
  need(entries.length === 1, 'no per-point array');
  const { at, o: o0, e: e0 } = entries[0];
  const sig = C.slice(at, o0),
    S = C.slice(o0 + 1, e0 - 1),
    outside = C.slice(0, at) + C.slice(e0);
  const constOf = (t) => {
    const v = lit(t);
    if (v !== null) return v;
    const m = new RegExp(`\\bconst\\s+${t}\\s*(?::\\s*\\w+\\s*)?=\\s*(\\d+)[ui]?\\s*;`).exec(C);
    return m ? +m[1] : null;
  };
  const blocks = [],
    stack = [];
  for (let i = 0; i < S.length; i++) {
    if (S[i] === '{') stack.push(i);
    else if (S[i] === '}') {
      const a = stack.pop();
      need(a !== undefined, 'unbalanced brackets');
      blocks.push({ a, b: i + 1, d: stack.length });
    }
  }
  for (const B of blocks) {
    let j = B.a - 1,
      d = 0;
    while (j >= 0) {
      const c = S[j];
      if (c === ')') d++;
      else if (c === '(') d--;
      else if (!d && (c === ';' || c === '{' || c === '}')) break;
      j--;
    }
    B.h = S.slice(j + 1, B.a).trim();
    B.s = j + 1 + (S.slice(j + 1, B.a).length - S.slice(j + 1, B.a).trimStart().length);
    const f = /^for\s*\(/.exec(B.h);
    if (f) {
      B.loop = true;
      B.for = true;
      const [i0, c0, u0] = split(B.h.slice(f[0].length, past(B.h, f[0].length - 1) - 1), ';');
      const m = i0 !== undefined && u0 !== undefined && /^var\s+(\w+)\s*(?::\s*(u32)\s*)?=\s*(.+)$/s.exec(i0.trim());
      if (m) {
        B.v = m[1];
        B.from = tight(m[3]);
        B.cond = split(tight(c0), '&&').map(tight);
        B.step = tight(u0);
        B.u = !!m[2] || /\d+u\b/.test(B.from) || isId(B.from);
        B.up = B.step === B.v + '++' || B.step === B.v + '+=1u' || B.step === B.v + '=' + B.v + '+1u';
        B.down = B.step === B.v + '--' || B.step === B.v + '-=1u' || B.step === B.v + '=' + B.v + '-1u';
      }
    } else if (/^(while|loop)\b/.test(B.h)) B.loop = true;
    else if (/^(else\s+)?if\b/.test(B.h)) {
      const c = tight(B.h.replace(/^(else\s+)?if\b/, ''));
      B.guard = split(c, '||').length > 1 ? [] : split(c, '&&').map(tight);
    } else if (/^switch\b/.test(B.h)) B.sw = true;
  }
  blocks.sort((x, y) => x.a - y.a);
  const around = (p) => blocks.filter((B) => B.a < p && p < B.b);
  const depth = (p) => around(p).length;
  const decls = new Map();
  for (const m of S.matchAll(/\b(let|var|const)\s+(\w+)\s*(?::\s*([^=;]+?))?\s*(?:=\s*([^;]*))?;/g)) {
    const L = decls.get(m[2]) || [];
    L.push({ k: m[1], ty: m[3], e: m[4], at: m.index, end: m.index + m[0].length });
    decls.set(m[2], L);
  }
  const params = new Set([...sig.matchAll(/(\w+)\s*:/g)].map((m) => m[1]));
  const one = (n) => {
    const L = decls.get(n);
    return L && L.length === 1 && !params.has(n) ? L[0] : null;
  };
  const sets = (n, a = 0, b = S.length) =>
    [
      ...S.slice(a, b).matchAll(
        new RegExp(`(?<![.\\w])${n}\\s*(?:\\.\\s*\\w+\\s*)?(?:([-+*\\/%&|^]?)=(?!=)|\\+\\+|--)([^;]*)`, 'g'),
      ),
    ]
      .filter((m) => !/\b(let|var|const)\s+$/.test(S.slice(Math.max(0, a + m.index - 8), a + m.index)))
      .map((m) => ({ op: m[1], e: m[2], at: a + m.index }));
  const taken = (n) => new RegExp(`(?<!&)&\\s*\\(?\\s*${n}\\b`).test(S);
  const topOf = (n) => (decls.get(n) || []).find((d) => depth(d.at) === 0);
  const scopeOf = (d) => {
    const B = blocks.find((B) => B.for && d.at > B.s && d.at < B.a) || around(d.at).pop();
    return B ? [B.s, B.b] : [0, S.length];
  };
  const hidden = (n, p) =>
    (decls.get(n) || []).some((d) => {
      if (d === topOf(n)) return false;
      const [a, b] = scopeOf(d);
      return d.at < p && a <= p && p < b;
    });
  const fixed = (n) => {
    const d = topOf(n);
    return d ? d.k !== 'var' : params.has(n);
  };
  const ARR = {};
  const decl = (n, ty) => {
    const L = decls.get(n);
    if (!L) return null;
    need(L.length === 1 && L[0].k === 'var' && !L[0].e && depth(L[0].at) === 0, `${n} declared oddly`);
    const m = new RegExp(`^array\\s*<\\s*(?:${ty})\\s*,\\s*(\\w+)\\s*,?\\s*>$`).exec((L[0].ty || '').trim());
    need(m, `${n} has another type`);
    const len = constOf(m[1]);
    need(len >= 2, `${n} has no fixed length`);
    return (ARR[n] = { ...L[0], len });
  };
  decl('P', 'vec3f|vec3\\s*<\\s*f32\\s*>');
  decl('taus', 'f32');
  decl('vs', 'vec2f|vec2\\s*<\\s*f32\\s*>');
  const names = Object.keys(ARR),
    USE = new RegExp(`(?<![.\\w])(${names.join('|')})\\b`, 'g');
  const uses = [];
  for (const m of S.matchAll(USE)) {
    const n = m[1],
      a = m.index;
    if (a >= ARR[n].at && a < ARR[n].end) continue;
    need(a > ARR[n].end, `${n} used before it is declared`);
    const q = /^\s*\[/.exec(S.slice(a + n.length));
    need(q, `${n} used whole`);
    const o = a + n.length + q[0].length - 1,
      e = past(S, o),
      ix = S.slice(o + 1, e - 1).trim();
    need(!new RegExp(USE.source).test(ix), `${n} indexed through itself`);
    const before = S.slice(0, a).trimEnd();
    need(!/(^|[^&])&\s*\(*$/.test(before), `pointer to ${n}`);
    const rest = S.slice(e);
    need(
      !/^\s*\[/.test(rest) &&
        !/^\s*(?:\.\s*\w+\s*)?(?:\+\+|--)/.test(rest) &&
        !/^\s*\)+\s*(?:\.\s*\w+\s*)?[-+*\/%]?=(?!=)/.test(rest),
      `${n} written oddly`,
    );
    const w = SET.exec(rest),
      U = { n, a, e, ix, t: tight(ix) };
    if (w) {
      need(!before || /[;{}]$/.test(before), `${n} written oddly`);
      need(!w[1] || (n !== 'taus' && /^[xyzrgb]$/.test(w[1])), `${n} written oddly`);
      const r0 = e + w[0].length,
        r1 = S.indexOf(';', r0);
      need(r1 > r0 && !/[{}]/.test(S.slice(r0, r1)), `${n} written oddly`);
      Object.assign(U, { set: true, c: w[1] || '', op: w[2], r0, r1 });
    }
    uses.push(U);
  }
  need(uses.length, 'per-point arrays unused');
  const outs = bindings(code).filter(
    (b) => b.space === 'storage' && b.mode === 'read_write' && b.el === 'vec4u' && idRe(b.name).test(S),
  );
  const OB = outs.find((b) => b.name === 'oP') || (outs.length === 1 ? outs[0] : null);
  need(OB, 'no output buffer');
  const O = OB.name,
    Ore = idRe(O);
  need(
    !decls.has(O) && !params.has(O) && !new RegExp(`(?<![.\\w])${O}\\s*\\[|&\\s*${O}\\b`).test(outside),
    'output buffer used elsewhere',
  );
  const firstO = S.search(Ore);
  const L = need(
    blocks.find((B) => B.d === 0 && B.a < firstO && firstO < B.b),
    'output written outside a loop',
  );
  need(L.for && L.v && L.up && L.u && lit(L.from) === 0 && L.cond.length === 1, 'shading loop not plain');
  const I = L.v,
    cm = new RegExp(`^${I}<(\\w+)$`).exec(L.cond[0]);
  need(cm && isId(cm[1]), 'shading loop not plain');
  const Mm = cm[1];
  need(
    fixed(Mm) &&
      topOf(Mm) &&
      !hidden(Mm, L.s) &&
      !sets(I, L.a, L.b).length &&
      !taken(I) &&
      !new RegExp(`\\b(let|var|const)\\s+${I}\\b`).test(S.slice(L.a, L.b)),
    'shading loop index changes',
  );
  {
    const c = callOf(tight(topOf(Mm).e || ''));
    need(c && c[0] === 'min' && c[1].length === 2, 'point count not limited');
    const lim = Math.min(...c[1].map(constOf).filter((v) => v !== null));
    need(Number.isFinite(lim) && names.every((n) => ARR[n].len >= lim), 'point count beyond the arrays');
  }
  const last = Mm + '-1u';
  const isLast = (t) => t === last || t === Mm + '-1';
  let slot = null;
  for (const m of S.slice(L.a, firstO).matchAll(/\blet\s+(\w+)\s*(?::\s*u32\s*)?=\s*([^;]*);/g)) {
    const t = tight(m[2]);
    let x = /^(.+)\*2u?$/.exec(t)?.[1] || /^2u?\*(.+)$/.exec(t)?.[1];
    if (!x || x[0] !== '(') continue;
    const parts = split(tight(x), '+');
    if (parts.length < 2 || parts.filter((p) => p === I).length !== 1) continue;
    if (!new RegExp(`^${O}\\s*\\[\\s*${m[1]}\\s*\\]`).test(S.slice(firstO))) continue;
    const base = parts
      .filter((p) => p !== I)
      .join(' + ')
      .replace(/\*/g, ' * ');
    need(
      /^[\w.+\-*\s()]+$/.test(base) &&
        depth(L.a + m.index) === 1 &&
        decls.get(m[1]).filter((d) => d.at > L.a && d.at < L.b).length === 1,
      'output index not plain',
    );
    let ready = 0;
    for (const id of base.match(/(?<![.\w])[A-Za-z_]\w*/g) || []) {
      need(fixed(id) && !hidden(id, L.a + m.index), 'output index may change');
      if (topOf(id)) ready = Math.max(ready, topOf(id).end);
    }
    slot = { o: m[1], base, ready };
  }
  need(slot, 'output index not found');
  const inLoop = [...S.slice(L.a, L.b).matchAll(idRe(O, 1))].map((m) => L.a + m.index);
  const wr = inLoop.map((p) => {
    const m = new RegExp(`^${O}\\s*\\[([^\\]]*)\\]\\s*=(?!=)([^;]*);`).exec(S.slice(p));
    need(m && depth(p) === 1 && /[;{}]$/.test(S.slice(0, p).trimEnd()), 'output used oddly in the shading loop');
    return { t: tight(m[1]), e: p + m[0].length };
  });
  const w0 = wr.map((w) => w.t);
  need(
    wr.length === 2 &&
      w0.includes(slot.o) &&
      w0.some((t) => t === slot.o + '+1u' || t === slot.o + '+1' || t === '1u+' + slot.o),
    'output used oddly in the shading loop',
  );
  const jumps = (B) =>
    [...S.slice(B.a, B.b).matchAll(/\b(continue|break)\b/g)].some((m) => {
      const p = B.a + m.index,
        up = around(p).filter((q) => q.a > B.a && (q.loop || (q.sw && m[1] === 'break')));
      return !up.length;
    });
  need(!jumps(L) && !/\breturn\b/.test(S.slice(L.a, L.b)), 'jump in the shading loop');
  need(!uses.some((U) => U.a >= L.b), 'per-point arrays used after the shading loop');
  const minus = (t, n) => {
    const m = new RegExp(`^${n}-(\\d+)u?$`).exec(t);
    return m ? +m[1] : null;
  };
  const plus = (t, n) => {
    const m = new RegExp(`^${n}\\+(\\d+)u?$`).exec(t) || new RegExp(`^(\\d+)u?\\+${n}$`).exec(t);
    return m ? +m[1] : null;
  };
  const room = (v, p, lvl = 0) => {
    let lo = 0,
      hi = 0,
      known = false;
    const see = (c, at, B) => {
      let k, m;
      if ((m = new RegExp(`^${v}(>=|>|!=)(\\d+)u?$`).exec(c)))
        lo = Math.max(lo, m[1] === '>' ? +m[2] + 1 : m[1] === '>=' ? +m[2] : +m[2] === 0 ? 1 : 0);
      else if ((m = new RegExp(`^${v}(<=?)${Mm}(?:-(\\d+)u?)?$`).exec(c))) {
        k = +(m[2] || 0) - (m[1] === '<=' ? 1 : 0);
        if (k >= 0) {
          known = true;
          hi = Math.max(hi, k);
        }
      } else if ((m = new RegExp(`^${v}\\+(\\d+)u?(<=?)${Mm}$`).exec(c))) {
        k = +m[1] - (m[2] === '<=' ? 1 : 0);
        if (k >= 0) {
          known = true;
          hi = Math.max(hi, k);
        }
      } else if (c === v + '==' + last) known = true;
      else if (
        (m = new RegExp(`^${v}(<=?)([A-Za-z_]\\w*)$`).exec(c)) &&
        m[2] !== Mm &&
        m[2] !== v &&
        lvl < 3 &&
        !sets(m[2], B.a, B.b).length &&
        inside(m[2], at, lvl + 1)
      ) {
        known = true;
        if (m[1] === '<') hi = Math.max(hi, 1);
      }
    };
    let back = false;
    const up = around(p);
    for (let q = up.length - 1; q >= 0; q--) {
      const B = up[q],
        still =
          !sets(v, B.a, B.b).length &&
          !taken(v) &&
          !new RegExp(`\\b(let|var|const)\\s+${v}\\b`).test(S.slice(B.a, B.b));
      if (!still) break;
      if (B.v === v) {
        if (!B.u) break;
        if (B.up) {
          lo = Math.max(lo, lit(B.from) || 0);
          B.cond.forEach((c) => see(c, B.s, B));
        } else if (B.down && isLast(B.from)) {
          known = true;
          B.cond.forEach((c) => see(c, B.s, B));
        } else if (B.down && B.from === Mm) {
          back = true;
          B.cond.forEach((c) => {
            const m = new RegExp(`^${v}(>=|>)(\\d+)u?$`).exec(c);
            if (m) lo = Math.max(lo, +m[2] + (m[1] === '>' ? 1 : 0));
          });
        }
        break;
      }
      if (B.guard) B.guard.forEach((c) => see(c, p, B));
    }
    return { lo, hi, known, back };
  };
  const alias = (t, p) => {
    if (!isId(t)) return null;
    let d = null;
    for (const q of decls.get(t) || []) {
      const [a, b] = scopeOf(q);
      if (q.at < p && a <= p && p < b) d = q;
    }
    return d && d.k !== 'var' && d.e && d.end <= p ? d : null;
  };
  function inside(t, p, lvl = 0) {
    if (lvl > 6) return false;
    const n = lit(t);
    if (n !== null) return n < 2;
    const k = minus(t, Mm);
    if (k !== null) return k >= 1 && k <= 2;
    if (new RegExp(`^${Mm}/[2-9]u?$`).test(t) || new RegExp(`^\\(${Mm}-1u\\)/[2-9]u?$`).test(t)) return true;
    if (isId(t)) {
      if (room(t, p, lvl).known) return true;
      const d = alias(t, p);
      if (d) return inside(tight(d.e), d.at, lvl + 1);
      const v = one(t);
      if (v && v.k === 'var' && v.e && !taken(t) && !around(v.at).length && !blocks.some((B) => B.v === t)) {
        const W = sets(t);
        return inside(tight(v.e), v.at, lvl + 1) && W.every((w) => w.op === '' && inside(tight(w.e), w.at, lvl + 1));
      }
      return false;
    }
    const c = callOf(t);
    if (c) {
      const [f, A] = c;
      if (f === 'min' && A.length === 2) return A.some((x) => inside(x, p, lvl + 1));
      if (f === 'max' && A.length === 2) return A.every((x) => inside(x, p, lvl + 1));
      if (f === 'clamp' && A.length === 3) return inside(A[1], p, lvl + 1) && inside(A[2], p, lvl + 1);
      if (f === 'select' && A.length === 3) return inside(A[0], p, lvl + 1) && inside(A[1], p, lvl + 1);
      return false;
    }
    let m = /^max\((.+),(\d+)u?\)-(\d+)u?$/.exec(t);
    if (m && +m[2] >= +m[3] && +m[2] <= 2) return inside(m[1], p, lvl + 1);
    m = /^(\w+)-min\(\1,(\d+)u?\)$/.exec(t);
    if (m) return inside(m[1], p, lvl + 1);
    m = /^(\w+)([-+])(\d+)u?$/.exec(t);
    if (m && isId(m[1])) {
      const R = room(m[1], p, lvl),
        q = +m[3];
      return m[2] === '-' ? q >= 1 && q <= R.lo && (R.known || R.back) : R.known && q <= R.hi;
    }
    return false;
  }
  function rel(t, p, lvl = 0) {
    if (lvl > 4) return null;
    if (t === I) return 'here';
    if (isId(t)) {
      const d = alias(t, p);
      return d && d.at > L.a ? rel(tight(d.e), d.at, lvl + 1) : null;
    }
    if (isLast(t)) return 'ahead';
    const R = room(I, p);
    let k = plus(t, I);
    if (k !== null) return k === 0 ? 'here' : k <= R.hi ? 'ahead' : null;
    k = minus(t, I);
    if (k !== null) return k === 1 && R.lo >= 1 ? 'prev' : null;
    if ([`max(${I},1u)-1u`, `max(1u,${I})-1u`, `${I}-min(${I},1u)`, `${I}-min(1u,${I})`, `max(${I},1)-1`].includes(t))
      return 'prev';
    const c = callOf(t);
    if (!c) return null;
    const [f, A] = c,
      fwd = (x) => x === I || plus(x, I) !== null;
    if (f === 'min' && A.length === 2) {
      const [x, y] = isLast(A[1]) ? A : [A[1], A[0]];
      if (isLast(y) && fwd(x)) return plus(x, I) === 1 ? 'next' : 'ahead';
      return null;
    }
    if (f === 'clamp' && A.length === 3 && fwd(A[0]) && isLast(A[2]) && inside(A[1], p)) return 'ahead';
    if (f === 'select' && A.length === 3) {
      const [a, b, g] = A;
      const zero = g === I + '==0u',
        some = [`${I}>0u`, `${I}>=1u`, `${I}!=0u`].includes(g);
      const z = (x) => lit(x) === 0 || x === I,
        bk = (x) => minus(x, I) === 1;
      if ((zero && bk(a) && z(b)) || (some && z(a) && bk(b))) return 'prev';
      const more = [`${I}+1u<${Mm}`, `${I}<${last}`].includes(g),
        end = [`${I}+1u>=${Mm}`, `${I}+1u==${Mm}`, `${I}==${last}`, `${I}>=${last}`].includes(g);
      const st = (x) => x === I || isLast(x),
        fw = (x) => plus(x, I) === 1;
      if ((more && st(a) && fw(b)) || (end && fw(a) && st(b))) return 'ahead';
    }
    return null;
  }
  const P0 = (x) => `(spkO + ${x}) * 2u`,
    P1 = (x) => `(spkO + ${x}) * 2u + 1u`;
  const GET = { P: (x) => `spkP(${P0(x)})`, taus: (x) => `spkT(${P1(x)})`, vs: (x) => `spkV(${P1(x)})` };
  const putP = (x, e, raw) => `${O}[${P0(x)}] = vec4u(bitcast<vec3u>(${raw ? e : `vec3f(${e})`}), 0u);`;
  const putT = (x, t, v) => `spkPut(${P1(x)}, ${t}, ${v});`;
  const plain = (x) => isId(x) || lit(x) !== null;
  function over(a, b, f) {
    let out = '',
      at = a;
    for (let q = 0; q < uses.length; q++) {
      const U = uses[q];
      if (U.a < at || U.a >= b) continue;
      out += S.slice(at, U.a);
      const r = f(U, q, b);
      out += r.s;
      at = r.e;
    }
    return out + S.slice(at, b);
  }
  const early = (U, q, b) => {
    need(inside(U.t, U.a), `${U.n}[${U.ix.slice(0, 30)}] may leave the strand`);
    if (!U.set) return { s: GET[U.n](U.ix), e: U.e };
    const rhs = over(U.r0, U.r1, early).trim(),
      e = U.r1 + 1,
      x = plain(U.ix) ? U.ix : 'spkI';
    const wrap = (s) => (plain(U.ix) ? s : `{ let spkI = ${U.ix}; ${s} }`);
    const val = U.op ? `${GET[U.n](x)} ${U.op} (${rhs})` : rhs;
    if (U.c)
      return {
        s: `{ ${plain(U.ix) ? '' : `let spkI = ${U.ix}; `}var spkE = ${GET[U.n](x)}; spkE.${U.c} ${U.op}= ${rhs}; ${U.n === 'P' ? putP(x, 'spkE', true) : putT(x, GET.taus(x), 'spkE')} }`,
        e,
      };
    if (U.n === 'P') return { s: wrap(putP(x, val, !!U.op || rhs === 'an + off')), e };
    if (U.n === 'taus' && !U.op) {
      const V = uses.find((z) => z.a >= e);
      if (
        V &&
        V.n === 'vs' &&
        V.set &&
        !V.op &&
        !V.c &&
        V.t === U.t &&
        V.a < b &&
        !S.slice(e, V.a).trim() &&
        !idRe('taus').test(S.slice(V.r0, V.r1))
      )
        return { s: wrap(putT(x, rhs, over(V.r0, V.r1, early).trim())), e: V.r1 + 1 };
      return { s: wrap(putT(x, rhs, GET.vs(x))), e };
    }
    return { s: wrap(U.n === 'taus' ? putT(x, val, GET.vs(x)) : putT(x, GET.taus(x), val)), e };
  };
  const HERE = { P: 'spkHere', taus: 'spkTau', vs: 'spkVis' },
    PREV = { P: 'spkPrev', taus: 'spkPrevT', vs: 'spkPrevV' };
  const moved = new Set(),
    back = new Set(['P']);
  const late = (U) => {
    const r = need(rel(U.t, U.a), `${U.n}[${U.ix.slice(0, 30)}] read across points in the shading loop`);
    if (U.set) {
      need(r === 'here' && U.a < firstO, `${U.n}[${U.ix.slice(0, 30)}] written in the shading loop`);
      moved.add(U.n);
      return { s: HERE[U.n], e: U.e };
    }
    const h = HERE[U.n];
    if (r === 'here') return { s: h, e: U.e };
    if (r === 'prev') {
      back.add(U.n);
      return { s: `select(${PREV[U.n]}, ${h}, ${I} == 0u)`, e: U.e };
    }
    if (r === 'next' && U.n === 'P')
      return { s: `select(${GET.P(`min(${I} + 1u, ${Mm} - 1u)`)}, ${h}, ${I} + 1u >= ${Mm})`, e: U.e };
    return { s: `select(${GET[U.n](U.ix)}, ${h}, (${U.ix}) == ${I})`, e: U.e };
  };
  const first = uses[0].a;
  let put = Math.min(...names.map((n) => ARR[n].end));
  if (slot.ready > put) put = slot.ready;
  need(put <= first && put <= L.s && depth(put) === 0, 'output index known too late');
  const u0 = uses.find((U) => U.n === 'P');
  const F0 = u0 && blocks.find((B) => B.d === 0 && B.a < u0.a && u0.a < B.b);
  const filled =
    !!F0 &&
    F0 !== L &&
    F0.for &&
    F0.up &&
    lit(F0.from) === 0 &&
    F0.cond.length === 1 &&
    F0.cond[0] === `${F0.v}<${Mm}` &&
    !sets(F0.v, F0.a, F0.b).length &&
    !jumps(F0) &&
    u0.set &&
    !u0.op &&
    !u0.c &&
    u0.t === F0.v &&
    depth(u0.a) === 1 &&
    !idRe('P').test(S.slice(u0.r0, u0.r1)) &&
    uses.every((U) => U.n !== 'P' || U.a >= F0.b || U.t === F0.v);
  const Z =
    decls.get(I).every((d) => blocks.some((B) => B.for && B.v === I && d.at > B.s && d.at < B.a)) && !params.has(I)
      ? I
      : 'spkK';
  let zAt = L.s;
  if (first < L.s) {
    const top = around(first)[0];
    if (top) zAt = top.s;
    else {
      zAt = first;
      while (zAt > put && !/[;{}]/.test(S[zAt - 1])) zAt--;
    }
    while (/^else\b/.test(S.slice(zAt))) {
      const prev = need(
        blocks.find((B) => B.d === 0 && B.b <= zAt && !S.slice(B.b, zAt).trim()),
        'unclear place',
      );
      zAt = prev.s;
    }
    need(zAt >= put, 'output index known too late');
  }
  need(topOf(Mm).end <= zAt, 'point count known too late');
  const clear =
    (filled ? '' : `${O}[${P0(Z)}] = vec4u(0u); `) + (ARR.taus || ARR.vs ? `${O}[${P1(Z)}] = vec4u(0u);` : '');
  const cut = (a, b) => {
    let out = '',
      at = a;
    for (const d of names.map((n) => ARR[n]).sort((x, y) => x.at - y.at))
      if (d.at >= at && d.end <= b) {
        out += over(at, d.at, early);
        at = d.end;
      }
    return out + over(at, b, early);
  };
  const head =
    cut(0, put) +
    `let spkO = ${slot.base};` +
    cut(put, zAt) +
    (clear ? `for (var ${Z} = 0u; ${Z} < ${Mm}; ${Z}++) { ${clear.trim()} }\n  ` : '') +
    cut(zAt, L.s);
  const body = over(L.a + 1, firstO, late) + '\u0001' + over(firstO, L.b, late);
  const Z0 = { P: 'vec3f(0.0)', taus: '0.0', vs: 'vec2f(0.0)' };
  const pre = [...back].map((n) => `var ${PREV[n]} = ${Z0[n]};\n  `).join('');
  const load = names.map((n) => `${n === 'P' || moved.has(n) ? 'var' : 'let'} ${HERE[n]} = ${GET[n](I)};`).join(' ');
  const keep = [...back].map((n) => `${PREV[n]} = ${HERE[n]};\n    `).join('');
  const out = head + pre + S.slice(L.s, L.a + 1) + `\n    ${load}` + body.replace('\u0001', () => keep) + S.slice(L.b);
  need(!new RegExp(USE.source).test(out), 'per-point arrays left over');
  return (
    code.slice(0, at) +
    `fn spkPut(o: u32, t: f32, v: vec2f) { ${O}[o] = vec4u(bitcast<vec3u>(vec3f(t, v)), 0u); }
fn spkT(o: u32) -> f32 { return bitcast<f32>(${O}[o].x); }
fn spkV(o: u32) -> vec2f { return bitcast<vec2f>(${O}[o].yz); }
fn spkP(o: u32) -> vec3f { return bitcast<vec3f>(${O}[o].xyz); }
` +
    code.slice(at, o0 + 1) +
    out +
    code.slice(e0 - 1)
  );
}

export function keepsJobs(src, out) {
  const body = (s) => blank(s.slice(Math.max(0, s.lastIndexOf('@compute'))));
  const A = body(src),
    B = body(out);
  const n = (s, re) => (s.match(re) || []).length;
  for (const re of [/jobs\[wg\.x \* 2u\]/g, /jobs\[wg\.x \* 2u \+ 1u\]/g, /\bj0\.x\b/g, /0x80000000u/g])
    if (n(A, re) !== n(B, re)) return false;
  for (const a of ['let s = j0.x + li;', 'let j1 = bitcast<vec4f>(jobs[wg.x * 2u + 1u]);'])
    if (src.includes(a) && !once(out, a)) return false;
  const FD = /let fade = saturate\(\(j1\.w - \(j1\.y \+ f32\(li\)\)\) \/ max\(j1\.w - j1\.z, 1\.0\)\);/;
  if (FD.test(src) && (!FD.test(out) || /\bj1\.[yzw]/.test(B.replace(FD, '')))) return false;
  const wg = /@builtin\(workgroup_id\)\s*(\w+)/.exec(A)?.[1],
    li = /@builtin\(local_invocation_index\)\s*(\w+)/.exec(A)?.[1];
  if (wg && !/let j0 = jobs\[wg\.x \* 2u\];/.test(A)) {
    const reads = new RegExp(`(\\w+)\\s*\\[\\s*${wg}\\.x[^\\]]*\\]`, 'g'),
      J = new Set([...A.matchAll(reads)].map((m) => m[1]));
    for (const j of J) {
      const re = new RegExp(`(?<![.\\w])${j}\\b`, 'g');
      if (n(A, re) !== n(B, re)) return false;
    }
    const j0 = new RegExp(`let\\s+(\\w+)\\s*=\\s*\\w+\\s*\\[\\s*${wg}\\.x[^\\]]*\\]\\s*;`).exec(A)?.[1];
    if (j0) {
      const re = new RegExp(`(?<![.\\w])${j0}\\.x\\b`, 'g');
      if (n(A, re) !== n(B, re)) return false;
      const st = li && new RegExp(`let\\s+\\w+\\s*=\\s*${j0}\\.x\\s*\\+\\s*${li}\\s*;`).exec(A)?.[0];
      if (st && !once(B, st)) return false;
    }
  }
  return true;
}
