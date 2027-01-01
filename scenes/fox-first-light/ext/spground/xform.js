import {
  blank,
  fns,
  reach,
  blocks,
  cut,
  close,
  flat,
  like,
  split,
  bare,
  terms,
  params,
  calls,
  once,
  assigned,
  layout,
  binding,
} from './wgsl.js';

export class Src {
  constructor(code, log = []) {
    this.s = blank(code);
    this.log = log;
    this.done = [];
  }
  fn(n) {
    return fns(this.s).get(n);
  }
  has(n) {
    return new RegExp(`\\bfn\\s+${n}\\s*\\(`).test(this.s);
  }
  edit(n, f) {
    const q = this.fn(n);
    if (!q) return false;
    const b = f(q.body, q);
    if (b == null || b === q.body) return false;
    this.s = this.s.slice(0, q.o + 1) + b + this.s.slice(q.e - 1);
    return true;
  }
  body(n, b) {
    return this.edit(n, () => ' ' + b + ' ');
  }
  rep(n, a, b) {
    return this.edit(n, (s) => (s.includes(a) ? s.split(a).join(b) : null));
  }
  drop(n, test) {
    return this.edit(n, (s) => {
      const B = blocks(s, typeof test === 'string' ? (c) => flat(c) === flat(test) : test);
      return B.length ? cut(s, B) : null;
    });
  }
  gate(n) {
    return this.drop('shade', (c) => !!terms(c)?.some((t) => flat(t) === `${n}>0.0`));
  }
  step(name, f) {
    const keep = this.s;
    let ok = false;
    try {
      ok = f(this);
    } catch (e) {
      ok = false;
    }
    if (!ok) {
      this.s = keep;
      this.log.push(name);
    } else this.done.push(name);
    return !!ok;
  }
}

const C4 = (c) => 'xyzwrgba'.indexOf(c) & 3;
const Z = '0(?:\\.0*)?f?',
  ONE = '1(?:\\.0*)?f?';
const NUM = '(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?f?';

export function dataRow(code, name) {
  const m = new RegExp(
    `fn\\s+ex_${name}_data\\s*\\(\\s*(\\w+)\\s*:\\s*i32\\s*\\)\\s*->\\s*vec4f\\s*\\{\\s*return\\s+frame\\.exd\\[\\s*(\\d+)i?\\s*\\+\\s*clamp\\(\\s*\\1\\s*,\\s*0i?\\s*,\\s*(\\d+)i?\\s*\\)\\s*\\]\\s*;\\s*\\}`,
  ).exec(code);
  return m ? { at: +m[2], n: +m[3] + 1 } : null;
}
export function knobAt(code, name) {
  const m = new RegExp(
    `fn\\s+ex_${name}\\s*\\(\\s*\\)\\s*->\\s*f32\\s*\\{\\s*return\\s+frame\\.ex\\[\\s*(\\d+)[iu]?\\s*\\]\\.([xyzwrgba])\\s*;\\s*\\}`,
  ).exec(code);
  return m ? +m[1] * 4 + C4(m[2]) : -1;
}

function early(s) {
  const m = /^\s*if\s*\(/.exec(s);
  if (!m) return null;
  const i = close(s, m[0].length - 1, '(', ')');
  if (i < 0) return null;
  const r = /^\s*\{\s*return\s+([^;{}]+);\s*\}/.exec(s.slice(i));
  if (!r || /^\s*else\b/.test(s.slice(i + r[0].length))) return null;
  return { cond: s.slice(m[0].length, i - 1).trim(), v: flat(r[1]), rest: s.slice(i + r[0].length) };
}
const isZero = (v) => new RegExp(`^${Z}$`).test(v);

const off = (t) => {
  t = flat(bare(t));
  const m = new RegExp(`^(.+?)<=${Z}$`).exec(t) || new RegExp(`^${Z}>=(.+)$`).exec(t);
  return m ? bare(m[1]) : null;
};
const on = (t) => {
  t = flat(bare(t));
  const m = new RegExp(`^(.+?)>${Z}$`).exec(t) || new RegExp(`^${Z}<(.+)$`).exec(t);
  return m ? bare(m[1]) : null;
};
const arg1 = (f) => {
  const P = f && params(f);
  return P && P.length === 1 && P[0].t === 'vec2f' && f.ret === 'f32' ? P[0].n : null;
};

function calc(e, v, x) {
  const T = e.match(new RegExp(`${NUM}|[A-Za-z_]\\w*(?:\\.\\w+)?|[-+*/(),]`, 'g')) || [];
  if (T.join('') !== flat(e)) return NaN;
  let i = 0;
  const prim = () => {
    const t = T[i++];
    if (t === '(') {
      const r = sum();
      return T[i++] === ')' ? r : NaN;
    }
    if (t === '-') return -prim();
    if (t === v) return x;
    if ((t === 'max' || t === 'min') && T[i] === '(') {
      i++;
      const a = sum();
      if (T[i++] !== ',') return NaN;
      const b = sum();
      return T[i++] === ')' ? Math[t](a, b) : NaN;
    }
    return t && /^[\d.]/.test(t) ? parseFloat(t) : NaN;
  };
  const prod = () => {
    let r = prim();
    while (T[i] === '*' || T[i] === '/') r = T[i++] === '*' ? r * prim() : r / prim();
    return r;
  };
  const sum = () => {
    let r = prod();
    while (T[i] === '+' || T[i] === '-') r = T[i++] === '+' ? r + prod() : r - prod();
    return r;
  };
  const r = sum();
  return i === T.length ? r : NaN;
}

function falloff(e, p, c, scaled) {
  e = bare(flat(e));
  if (scaled) {
    const F = split(e, '*');
    if (F.length > 1) {
      const j = F.findIndex((q) => /smoothstep/.test(q));
      if (
        j < 0 ||
        F.some(
          (q, i) => i !== j && !new RegExp(`^(?:${c}\\.[xyzwrgba]|${NUM}|saturate\\(${c}\\.[xyzwrgba]\\))$`).test(q),
        )
      )
        return null;
      e = bare(F[j]);
    }
  }
  const m = new RegExp(`^${ONE}-(smoothstep\\(.*\\))$`).exec(e);
  if (!m) return null;
  const L = calls(m[1], 'smoothstep');
  if (!L || L.length !== 1 || close(m[1], 10, '(', ')') !== m[1].length || L[0].args.length !== 3) return null;
  const [lo, hi, d] = L[0].args;
  if (![`distance(${p},${c}.xy)`, `distance(${c}.xy,${p})`, `length(${p}-${c}.xy)`, `length(${c}.xy-${p})`].includes(d))
    return null;
  const v = `${c}.z`,
    a = calc(hi, v, 10),
    b = calc(hi, v, 20),
    k = (b - a) / 10,
    add = a - 10 * k;
  if (!(k > 0 && k < 20) || !(Math.abs(add) < 20) || !(Math.abs(calc(hi, v, 50) - (50 * k + add)) < 1e-6)) return null;
  for (const x of [0.5, 2, 10]) if (!(calc(lo, v, x) <= calc(hi, v, x) + 1e-9)) return null;
  return { k, add: Math.max(0, add, calc(hi, v, 0.05) - 0.05 * k) };
}

function disc(f, ext) {
  const p = arg1(f);
  if (!p) return null;
  const m = /^\s*let\s+(\w+)\s*(?::\s*vec4f\s*)?=\s*ex_(\w+)_data\s*\(\s*(\d+)i?\s*\)\s*;/.exec(f.body);
  if (!m || m[2] !== ext) return null;
  const c = m[1];
  let rest = f.body.slice(m[0].length);
  const g = early(rest);
  if (
    !g ||
    !isZero(g.v) ||
    !split(bare(g.cond), '||').every((t) => new RegExp(`^${c}\\.[xyzwrgba]$`).test(off(t) || ''))
  )
    return null;
  rest = g.rest;
  const r = /^\s*return\s+([^;{}]+);\s*$/.exec(rest);
  if (!r) return null;
  const q = falloff(r[1], p, c, true);
  return q && { ext, i: +m[3], ...q };
}

function local(F, live, n, idx = 0, depth = 0) {
  if (depth > 4) return false;
  for (const k of live) {
    const f = F.get(k),
      L = calls(f.body, n);
    if (!L) return false;
    for (const { args } of L) {
      const a = flat(args[idx] || '');
      if (k === 'shade') {
        if (!['p', 'wp.xz', 'i.gp', 'i.wp.xz'].includes(a)) return false;
        continue;
      }
      const P = params(f),
        j = P.findIndex((q) => q.n === a && q.t === 'vec2f');
      if (j < 0 || new RegExp(`\\b(?:let|var|const)\\s+${a}\\b`).test(f.body) || !local(F, live, k, j, depth + 1))
        return false;
    }
  }
  return true;
}
const liveOf = (F) => (F.has('fs') ? reach(F, ['fs']) : reach(F, ['shade']));

const outside = (c) => {
  const T = terms(c);
  if (!T || T.length !== 2) return false;
  const o = T.map(flat).sort();
  return on(o[0]) === 'ex_tracks_k()' && /^trk_zone\(p\)<0?\.\d+$/.test(o[1]) && parseFloat(o[1].slice(12)) > 0;
};

function settleOut(b) {
  let o = '',
    p = 0;
  const re = /\(\s*ex_tracks_k\s*\(/g;
  let m;
  while ((m = re.exec(b))) {
    const e = close(b, m.index, '(', ')');
    if (e < 0) break;
    if (!outside(b.slice(m.index + 1, e - 1))) continue;
    o += b.slice(p, m.index) + (/\bif\s*$/.test(b.slice(Math.max(0, m.index - 8), m.index)) ? '(true)' : 'true');
    p = e;
    re.lastIndex = e;
  }
  return o + b.slice(p);
}

const FAINT = { 'a.a': 0.03, 'a.w': 0.03, dist01: 0.03, wide: 0.006, reach: 0.75, 'a.g': 1, 'a.b': 1 };
const SHADE = /^(?:fvis|ao|b\.[zwba]|bs\.[zwba])$/;
const isNum = (s) => new RegExp(`^${NUM}$`).test(s);
const callOf = (s) => {
  const m = /^([A-Za-z_]\w*)\(/.exec(s);
  return m && close(s, m[1].length, '(', ')') === s.length ? { f: m[1], a: split(s.slice(m[1].length + 1, -1)) } : null;
};

function faint(e, env, d = 0) {
  e = bare(flat(e));
  if (d > 12 || !e) return Infinity;
  const rec = (x) => faint(x, env, d + 1);
  for (const op of ['+', '-']) {
    const T = split(e, op);
    if (T.length > 1 && T.every((t, i) => t || i === 0)) {
      if (op === '-' && T.length === 2 && new RegExp(`^${ONE}$`).test(T[0]) && SHADE.test(T[1])) return 0.0375;
      if (op === '-' && !T[0] && T.length === 2) return rec(T[1]);
      if (T.every(Boolean)) return T.reduce((s, t) => s + rec(t), 0);
    }
  }
  const P = split(e, '*');
  if (P.length > 1) {
    let k = 1,
      lit = 1,
      held = false;
    for (const t of P) {
      const u = bare(t),
        c = callOf(u);
      if (isNum(u)) {
        lit *= parseFloat(u);
        continue;
      }
      if (c && /^vec[234]f?$/.test(c.f) && c.a.every(isNum)) {
        lit *= Math.max(...c.a.map(parseFloat));
        continue;
      }
      const b = rec(u);
      if (b < Infinity) {
        k *= b;
        held = true;
      }
    }
    return held ? k * lit : Infinity;
  }
  if (isNum(e)) return parseFloat(e);
  if (Object.hasOwn(env, e)) return env[e];
  if (Object.hasOwn(FAINT, e)) return FAINT[e];
  const c = callOf(e);
  if (!c) return Infinity;
  if (/^(?:saturate|sat|abs)$/.test(c.f) && c.a.length === 1) return rec(c.a[0]);
  if (c.f === 'clamp' && c.a.length === 3 && isNum(c.a[1]) && parseFloat(c.a[1]) === 0) return rec(c.a[0]);
  if (/^vec[234]f?$/.test(c.f) || c.f === 'max') return Math.max(...c.a.map(rec));
  if (c.f === 'dot' && c.a.length === 2) return Math.min(rec(c.a[0]), rec(c.a[1])) * 1.8;
  if (c.f === 'min' && c.a.length === 2) return Math.min(rec(c.a[0]), rec(c.a[1]));
  if (c.f === 'smoothstep' && c.a.length === 3 && isNum(c.a[0]) && isNum(c.a[1])) {
    const lo = parseFloat(c.a[0]),
      hi = parseFloat(c.a[1]),
      x = rec(c.a[2]);
    if (!(hi > lo) || x === Infinity) return Infinity;
    const u = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return u * u * (3 - 2 * u);
  }
  return Infinity;
}

function asideOnly(n, B) {
  const D = blocks(B, () => true).filter((g) => /\breturn\b[^;]*;\s*\}$/.test(B.slice(g[3], g[1])));
  const rest = cut(B, D).replace(new RegExp(`(?<![.\\w])${n}(?:\\.\\w+)?\\s*[-+*/]?=(?!=)`, 'g'), '');
  return !new RegExp(`(?<![.\\w])${n}\\b`).test(rest);
}

function faintReader(c, t, B, F) {
  const T = terms(c);
  if (!T || t.length > 1200 || !T.some((q) => /^reach>=?[\d.]+f?$/.test(flat(q)))) return false;
  const body = t.slice(1, -1);
  if (/[{}&]|\b(?:return|discard|textureStore|atomic\w*)\b/.test(body)) return false;
  const env = Object.create(null);
  let any = false;
  for (const s0 of body.split(';')) {
    const s = s0.trim();
    if (!s) continue;
    let m = /^(?:let|const)\s+(\w+)\s*(?::\s*\w+\s*)?=([\s\S]+)$/.exec(s);
    if (m) {
      env[m[1]] = faint(m[2], env);
      continue;
    }
    m = /^(\w+)(?:\.\w+)?\s*([-+*]?)=([\s\S]+)$/.exec(s);
    if (!m) return false;
    const [, n, op, x] = m;
    if (/^(?:a|b|c|bs|cs3|cw|gS|reach|wide|wideD|dist01|ao)$/.test(n)) return false;
    if (op === '+' || op === '-') {
      if (!(faint(x, env) <= 0.12)) return false;
      any = true;
      continue;
    }
    if (op === '*') {
      const q = split(bare(flat(x)), '-');
      if (q.length !== 2 || !new RegExp(`^${ONE}$`).test(q[0]) || !(faint(q[1], env) <= 0.12)) return false;
      any = true;
      continue;
    }
    if (!asideOnly(n, B)) return false;
  }
  for (const f of reach(
    F,
    [...body.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)].map((q) => q[1]),
  )) {
    const fb = F.get(f).body,
      own = new Set([...fb.matchAll(/\b(?:var|let|const)\s+(\w+)/g)].map((q) => q[1]));
    for (const q of fb.matchAll(/(?<![.\w])([A-Za-z_]\w*)(?:\.\w+|\[[^\]]*\])*\s*(?:[-+*/%]?=(?!=)|\+\+|--)/g))
      if (!own.has(q[1]) && !/^(?:f32|i32|u32|vec\w+)$/.test(q[1])) return false;
  }
  return any;
}

function amplifies(s) {
  const q = flat(s),
    LOW = '(?:dist01|wide|a\\.[aw]|inCav0|\\(1\\.0-(?:fvis|ao|b\\.[zw])\\))',
    HIGH = '(?:fvis|ao|b\\.[zw])';
  const num = '(-?[\\d.]+)';
  for (const m of q.matchAll(new RegExp(`smoothstep\\(${num},${num},([^()]*(?:\\([^()]*\\)[^()]*)*)\\)`, 'g'))) {
    const lo = +m[1],
      hi = +m[2],
      x = m[3];
    if (new RegExp(`^${LOW}$`).test(x) && lo < 0.04 && hi - lo < 0.15) return true;
    if (new RegExp(`^${HIGH}$`).test(x) && hi > 0.96 && hi - lo < 0.15) return true;
  }
  for (const m of q.matchAll(new RegExp(`(?<![.\\w])${LOW}(?:>=?|<=?)${num}`, 'g'))) if (+m[1] < 0.1) return true;
  for (const m of q.matchAll(new RegExp(`(?<![.\\w])${HIGH}(?:>=?|<=?)${num}`, 'g'))) if (+m[1] > 0.9) return true;
  for (const m of q.matchAll(new RegExp(`(?<![.\\w])(?:inCav0|\\(1\\.0-${HIGH}\\)|a\\.[gb])\\*${num}`, 'g')))
    if (+m[1] > 8) return true;
  for (const m of q.matchAll(
    new RegExp(`(?<![.\\w])${num}\\*(?:dist01|wide|a\\.[agbw]|inCav0|\\(1\\.0-${HIGH}\\))(?![\\w.])`, 'g'),
  ))
    if (+m[1] > 8) return true;
  for (const m of q.matchAll(new RegExp(`step\\(${num},${LOW}\\)`, 'g'))) if (+m[1] < 0.1) return true;
  return false;
}

export function tightMark(src, K, why = []) {
  const no = (w) => {
    why.push(w);
    return null;
  };
  const S = new Src(src),
    F = fns(S.s);
  const M = like(
    'full = any(a != vec4f(0.0)) || any(b != vec4f(0.0, 0.0, 1.0, 1.0)) || reach > 0.0 || wide > 0.0 || wideD > 0.0;',
  );
  const f = F.get('fsMark'),
    mm = f && M.exec(f.body);
  if (!mm || !F.has('shade')) return no('unknown marking test');
  if (!F.has('ex_tracks_k') || !disc(F.get('trk_zone'), 'tracks')) return no('unknown crater zone');
  const tail = flat(f.body.slice(mm.index + mm[0].length));
  if (
    !/^(?:if\(!full&&ft_wide\(dist\)>0\.0\)\{full=any\(ft_cells\(p\)>vec4f\(0\.0\)\);\})?\}if\(!full\)\{discard;\}varo:GOut;returno;$/.test(
      tail,
    )
  )
    return no('marking test extended');
  const B = F.get('shade').body;
  const R0 = blocks(B, (c) => c === 'inside')[0];
  if (!R0) return no('unknown field read');
  const read = flat(B.slice(R0[3] + 1, R0[1] - 1));
  if (!flat(f.body).includes(read)) return no('marking reads another field');
  const W0 =
    /if\(\(?(ex_tracks_k\(\)>0\.0&&trk_zone\(p\)<0?\.\d+)\)?\)\{wide=([\d.]+)\*smoothstep\(([\d.]+),[\d.]+,-a\.r\);\}/.exec(
      read,
    );
  if (!W0 || !(+W0[2] <= 0.25) || !(+W0[3] >= 0.003)) return no('unknown wide term');
  const left = read.replace(W0[0], '');
  const KNOWN = [
    /^a=textureSampleLevel\(fA,linearSmp,uv,lod0\)$/,
    /^b=textureSampleLevel\(fB,linearSmp,uv,lod0\)$/,
    /^wideD=-pwW\.r$/,
    /^reach=smoothstep\(([\d.]+),[\d.]+,pwW\.a\)$/,
    /^wide=mix\(pwW\.a,[\d.]+\*smoothstep\([\d.]+,[\d.]+,-a\.r\),sat\(TP\.ct0\.x\*[\d.]+\)\*\(1\.0-pwZone\(p\)\)\)$/,
    /^(reach|wide)\*=ef$/,
    /^b\.([zw])=mix\(1\.0,b\.\1,ef\)$/,
  ];
  for (const st of left.split(/[;{}]/)) {
    const q = /(?:^|[^\w.])(a|b|reach|wide|wideD)(?:\.\w+)?[-+*/%]?=(?!=)/.exec(st);
    if (!q) continue;
    const hit = KNOWN.map((k) => k.exec(st)).find(Boolean);
    if (!hit) return no('field read changed: ' + st.slice(0, 40));
    if (st.startsWith('reach=') && !(+hit[1] >= 0.003)) return no('unknown reach');
  }
  if (!/letpwW=textureSampleLevel\(fA,linearSmp,uv,4\.0\);/.test(read)) return no('unknown field read');
  const known = [
    (c, t) => /\bcs_k\s*\(/.test(t) && t.length < 800 && !/\b(amb|sunL|direct|gS)\b/.test(t),
    (c, t) => /\bcs3\s*=/.test(t) && /\bgS\s*=/.test(t),
    (c, t) => /\btrkK\b/.test(c) && /\b(?:ex_tracks_|trk_)\w+\s*\(/.test(t),
    (c, t) => /\bft_k\s*\(/.test(c) && /\bft_\w+\s*\(/.test(t),
    (c, t) => /^\{\s*amb\s*\*=\s*pwLight\s*\([^;{}]*;\s*\}$/.test(t),
  ];
  const G = blocks(B, (c) => /\breach\b/.test(c)),
    used = new Set();
  if (!G.length) return no('no guarded readers');
  for (const g of G) {
    const t = B.slice(g[3], g[1]),
      j = known.findIndex((k, i) => !used.has(i) && k(g[2], t));
    if (j >= 0) {
      used.add(j);
      continue;
    }
    if (!faintReader(g[2], t, B, F)) return no('unknown reader under ' + g[2].slice(0, 50));
  }
  if ((B.match(/\bif\s*\([^{;]*\binside\b/g) || []).length !== G.filter((g) => /\binside\b/.test(g[2])).length + 1)
    return no('unknown reader of the field');
  let rest = cut(
    B,
    [R0, ...G, ...blocks(B, (c) => /^(gVol>0\.0|TP\.deform2\.z>0\.5)$/.test(flat(c)))]
      .sort((x, y) => x[0] - y[0])
      .filter((g, i, A) => !A.some((h, j) => j !== i && h[0] <= g[0] && h[1] >= g[1])),
  );
  rest = cut(
    rest,
    blocks(rest, (c) => {
      const T = terms(c);
      return T?.length === 2 && on(T[0]) === 'a.a' && T[1][0] === '!' && outside(T[1].slice(1));
    }),
  );
  const sets = [...rest.matchAll(/(?<![.\w])reach\s*([-+*/%]?)=(?!=)([^;]*);/g)]
    .map((m) => flat(m[1] + '=' + m[2]))
    .filter((s) => !isZero(s.slice(1)));
  if (
    sets.some((s) => {
      const m = /^=max\(max\(reach,dist01\),sat\(max\(1\.0-b\.z,1\.0-b\.w\)\*([\d.]+)\)\)$/.exec(s);
      return m ? !(+m[1] <= 25) : s !== '=max(reach,gVol)';
    })
  )
    return no('reach changed');
  const spaced = rest
    .replace(/(?<![.\w])reach\s*=\s*max\([^;]*;/g, '')
    .replace(/var\s+(?:wideD|reach)\s*=\s*0\.0\s*;/g, '')
    .replace(/var\s+a\s*=\s*vec4f\(\s*0\.0\s*\)\s*;/, '')
    .replace(
      /select\(\s*sat\(\s*wide\s*\*\s*[\d.]+\s*\+\s*dist01\s*\)\s*,\s*sat\(\s*wide\s*\*\s*[\d.]+\s*\+\s*dist01\s*\+\s*reach\s*\)\s*,/,
      'select(',
    );
  if (/(?<![.\w])(reach|wideD)\b/.test(spaced)) return no('unknown use of reach');
  for (const m of spaced.matchAll(/(?<![.\w])a\b\s*(\.\s*(\w+)|\[)?/g))
    if (!m[2] || /[rx]/.test(m[2])) return no('unknown use of field depth');
  for (const m of spaced.matchAll(/(?<![.\w])(dist01|wide)\b\s*(?:\*\s*([\d.]+)|>=?\s*([\d.]+))/g))
    if ((m[2] && +m[2] > 8) || (m[3] && +m[3] < 0.5)) return no('faint marks amplified');
  for (const m of spaced.matchAll(/(?<![.\w])a\.a\s*(?:>\s*([\d.]+)|\*\s*([\d.]+))/g))
    if ((m[1] && +m[1] < 0.5) || (m[2] && +m[2] > 4)) return no('faint marks amplified');
  if (amplifies(spaced)) return no('faint marks amplified');
  const zone = ' || trk_zone(p) > 0.0';
  const ok = S.edit('fsMark', (b) =>
    b.replace(
      M,
      (m) => `${m}
    if (full && ex_tracks_k() > 0.0) { let gk = ${K};
      if (gk > 0.0) {
        let ga = textureSampleLevel(fA, linearSmp, uv, max(lod0, 2.0)); let gw = textureSampleLevel(fA, linearSmp, uv, 3.5);
        full = max(a.a, ga.a) > 0.02 * gk || abs(a.r) > 0.0015 * gk || abs(ga.r) > 0.0015 * gk || -gw.r > 0.0015 * gk || wideD > 0.0012 * gk
          || max(1.0 - b.z, 1.0 - b.w) > 0.025 * gk || wide > 0.004 * gk || length(b.xy) > 0.06 * gk${zone}; } }`,
    ),
  );
  return ok ? S.s : null;
}

export function regions(code, miss = []) {
  const S = blank(code),
    F = fns(S),
    out = [];
  const sh = F.get('shade');
  if (!sh) return out;
  const B = sh.body,
    live = liveOf(F);
  const row = (n, i) => {
    const d = dataRow(S, n);
    return d && i < d.n ? d.at + i : -1;
  };
  const placed = /let\s+wp\s*=\s*i\.wp\s*;\s*let\s+p\s*=\s*i\.gp\s*;/.test(B) && once(B, 'p') && once(B, 'wp');
  const tz = disc(F.get('trk_zone'), 'tracks');
  if (tz && F.has('ex_tracks_k') && row('tracks', tz.i) >= 0 && placed && local(F, live, 'trk_zone')) {
    const discs = [{ row: row('tracks', tz.i), r: +(tz.k * 1.1).toFixed(4), ...(tz.add ? { add: tz.add } : {}) }];
    let cs = disc(F.get('cs_k'), 'crumble');
    if (cs && (row('crumble', cs.i) < 0 || !local(F, live, 'cs_k'))) cs = null;
    if (!cs && live.has('cs_k')) miss.push('cs_k');
    const ps = F.get('pwSoft'),
      pz = F.get('pwZone'),
      sp = arg1(ps),
      zp = arg1(pz);
    const g = sp && early(ps.body);
    const softOk =
      !!g &&
      isZero(g.v) &&
      outside(g.cond.replace(new RegExp(`trk_zone\\s*\\(\\s*${sp}\\s*\\)`), 'trk_zone(p)')) &&
      local(F, live, 'pwSoft');
    let zoneOk = false;
    if (softOk && zp) {
      const m = /^\s*if\s*\(/.exec(pz.body),
        i = m ? close(pz.body, m[0].length - 1, '(', ')') : -1;
      const q =
        i > 0 &&
        on(pz.body.slice(m[0].length, i - 1)) === 'ex_tracks_k()' &&
        /^\s*\{\s*let\s+(\w+)\s*=\s*ex_tracks_data\s*\(\s*(\d+)i?\s*\)\s*;\s*return\s+([^;{}]+);\s*\}/.exec(
          pz.body.slice(i),
        );
      const e = q && +q[2] === tz.i && falloff(q[3], zp, q[1], false);
      if (e && e.k <= discs[0].r && e.add <= 0.05 && local(F, live, 'pwZone')) zoneOk = true;
    }
    if (cs) discs.push({ row: row('crumble', cs.i), r: +cs.k.toFixed(4), ...(cs.add ? { add: cs.add } : {}) });
    out.push({
      name: 'zone',
      discs,
      need: 'tracks_k',
      fns: ['trk_zone', ...(zoneOk ? ['pwZone'] : []), ...(cs ? ['cs_k'] : [])],
      strip: (X) => {
        X.body('trk_zone', 'return 0.0;');
        if (zoneOk) X.body('pwZone', 'return 0.0;');
        if (softOk) X.body('pwSoft', 'return 0.0;');
        if (cs) X.body('cs_k', 'return 0.0;');
        X.edit('shade', (b) => {
          b = settleOut(b);
          b = cut(
            b,
            blocks(b, (c) => !!terms(c)?.some((t) => /^!(true|\(true\))$/.test(flat(t)))),
          );
          return b;
        });
        if (softOk && flat(once(B, 'pwk') || '') === 'pwSoft(p)') X.gate('pwk');
        if (cs && /^(?:saturate\(|sat\()?cs_k\(p\)\)?$/.test(flat(once(B, 'csK') || ''))) X.gate('csK');
        return true;
      },
    });
  } else if (live.has('trk_zone')) miss.push('zone');
  const lb =
    /let\s+lm\s*=\s*textureSampleLevel\(\s*vCol\s*,\s*linearSmp\s*,\s*p\s*\/\s*([\d.]+)\s*\+\s*0\.5\s*,\s*0\.0\s*\)\s*;\s*let\s+le\s*=\s*max\(\s*abs\(\s*p\.x\s*\)\s*,\s*abs\(\s*p\.y\s*\)\s*\)\s*;\s*let\s+seam\s*=\s*smoothstep\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*le\s*\)\s*;\s*if\s*\((lm\.x\s*\*\s*VP\.o\.x\s*>\s*([\d.]+)\s*\|\|\s*seam\s*>\s*0\.0)\)/.exec(
      B,
    );
  const tb2 = lb && binding(S, 'vCol'),
    ub2 = lb && binding(S, 'VP'),
    VL = ub2 && layout(S, ub2.ty);
  if (lb && tb2?.g === 2 && ub2?.g === 2 && VL?.at.o?.o === 0 && once(B, 'lm') && once(B, 'seam') && once(B, 'le'))
    out.push({
      name: 'land',
      land: { size: +lb[1], seam: +lb[2], min: +lb[5], tex: tb2.b, ub: ub2.b },
      discs: [],
      strip: (X) => X.drop('shade', lb[4]),
    });
  return out;
}

export function idles(code, miss = []) {
  const S = blank(code),
    F = fns(S),
    out = [],
    B = F.get('shade')?.body || '';
  const acc = (n) => {
    if (n === 'ex_light_data') return dataRow(S, 'light');
    const f = F.get(n),
      P = f && params(f);
    if (!P || P.length !== 1) return null;
    const m = /^return(\w+)\((\w+)\);$/.exec(flat(f.body));
    return m && m[2] === P[0].n ? dataRow(S, /^ex_(\w+)_data$/.exec(m[1])?.[1] || '') : null;
  };
  const cell = (e) => {
    const m = /^(\w+)\((\d+)i?\)\.([xyzwrgba])$/.exec(flat(e || ''));
    const L = m && acc(m[1]);
    return L && +m[2] < L.n ? { row: L.at + +m[2], c: C4(m[3]) } : null;
  };
  const guard = (f) => {
    if (!f) return null;
    const m = /^\s*let\s+(\w+)\s*(?::\s*f32\s*)?=\s*([^;]+);/.exec(f.body);
    const g = early(m ? f.body.slice(m[0].length) : f.body);
    if (!g) return null;
    const t = off(g.cond);
    if (!t || (m && t !== m[1])) return null;
    return { e: flat(m ? m[2] : t), v: g.v };
  };
  const lt = F.get('ltSnowVis');
  if (lt) {
    const g = guard(lt),
      m = g && /^frame\.(\w+)\.([xyzwrgba])$/.exec(g.e);
    if (m && params(lt).some((q) => q.n === g.v && q.t === lt.ret))
      out.push({ name: 'lt', g: { frame: m[1], c: C4(m[2]) }, strip: (X) => X.body('ltSnowVis', `return ${g.v};`) });
    else miss.push('lt');
  }
  const fp = F.get('flPool');
  if (fp) {
    const g = guard(fp),
      c = g && isZero(g.v) && fp.ret === 'f32' && cell(g.e);
    if (c)
      out.push({
        name: 'pool',
        g: c,
        strip: (X) => {
          X.body('flPool', 'return 0.0;');
          if (/^flPool\(\w+\)$/.test(flat(once(X.fn('shade')?.body || '', 'flq0') || ''))) X.gate('flq0');
          return true;
        },
      });
    else miss.push('pool');
  }
  if (/\bflc\b/.test(B)) {
    const c = cell(once(B, 'flc'));
    if (c && blocks(B, (q) => !!terms(q)?.some((t) => flat(t) === 'flc>0.0')).length)
      out.push({ name: 'flc', g: c, strip: (X) => X.gate('flc') });
    else miss.push('flc');
  }
  if (/\bflmt\b/.test(B)) {
    const e = once(B, 'flmt'),
      T = e ? split(flat(e), '*') : [];
    const j = T.length === 2 ? T.findIndex((t) => /^saturate\(.*\)$/.test(t) && cell(t.slice(9, -1))) : -1;
    const c = j >= 0 && /^\w+$/.test(T[1 - j]) ? cell(T[j].slice(9, -1)) : null;
    if (c)
      out.push({
        name: 'flmt',
        g: c,
        strip: (X) => X.edit('shade', (b) => b.replace(/(\blet\s+flmt\s*(?::\s*f32\s*)?=)\s*[^;]*;/, '$1 0.0;')),
      });
    else miss.push('flmt');
  }
  return out;
}

export function tidy(X, debug) {
  if (
    /var\s*<\s*private\s*>\s*gVol\s*:\s*f32\s*=\s*0\.0\s*;/.test(X.s) &&
    !assigned(X.s.replace(/var\s*<\s*private\s*>\s*gVol\s*:\s*f32\s*=/, ''), 'gVol')
  )
    X.gate('gVol');
  if (debug) X.drop('shade', 'TP.deform2.z > 0.5');
  return true;
}
export function tidyTracks(X) {
  const ps = X.fn('pwShaft'),
    g = ps && early(ps.body);
  if (g && isZero(g.v) && on(g.cond) === 'ex_tracks_k()')
    X.edit('shade', (b) => {
      const D = blocks(b, (c) => flat(c) === 'TP.body.z>0.0').filter((q) =>
        /^\{let(\w+)=p-TP\.body\.xy;if\(dot\(\1,\1\)<[\d.]+\)\{amb\*=1\.0-pwShaft\(p\);\}\}$/.test(
          flat(b.slice(q[3], q[1])),
        ),
      );
      return D.length ? cut(b, D) : null;
    });
  return true;
}
