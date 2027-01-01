import { parse, splitArgs, walk, text } from './wgsl.js';

const SW = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const ALL = 15;
const comps = (s) => {
  let m = 0;
  for (const c of s) m |= 1 << SW[c];
  return m;
};
const width = (t) => {
  const m = /^vec([234])/.exec(t || '');
  return m ? +m[1] : /^(f32|u32|i32|bool|f16)$/.test(t || '') ? 1 : 0;
};
const ID = /(?<![\w.])([A-Za-z_]\w*)(?:\s*\.\s*([xyzwrgba]{1,4})\b)?(\s*\()?/g;

export function reads(body, priv, E, skip) {
  const R = new Map(),
    add = (v, m) => R.set(v, (R.get(v) || 0) | m);
  const scan = (t) => {
    t = t.replace(/^\s*(\w+)(?:\s*\.\s*[xyzwrgba]{1,4})?\s*=(?!=)/, '');
    for (const m of t.matchAll(ID)) {
      if (m[3]) {
        if (m[1] !== skip && E.has(m[1])) for (const v of E.get(m[1]).rd) add(v, ALL);
      } else if (priv.has(m[1])) add(m[1], m[2] ? comps(m[2]) : ALL);
    }
  };
  walk(body, (n) => {
    if (n.k === 's') scan(n.t);
    else if (n.k === 'o')
      for (const m of n.t.matchAll(ID)) {
        if (m[3]) {
          if (E.has(m[1])) for (const v of E.get(m[1]).rd) add(v, ALL);
        } else if (priv.has(m[1])) add(m[1], ALL);
      }
    else if (n.arms) n.arms.forEach((a) => a.c && scan(a.c));
    else if (n.h) scan(n.h);
  });
  return R;
}

export function needed(f, live, E) {
  const e0 = E.get(f.name);
  if (f.ret || !e0 || e0.out || e0.ptr || [...e0.calls].some((c) => E.get(c)?.wr.size)) return null;
  let L;
  try {
    L = parse(f.body);
  } catch {
    return null;
  }
  const dep = new Map();
  const mk = (s) => [new Set(s), new Set(s), new Set(s), new Set(s)];
  const uni = (a, b) => {
    for (const x of b) a.add(x);
    return a;
  };
  const get = (v) => {
    let d = dep.get(v);
    if (!d) dep.set(v, (d = mk([])));
    return d;
  };
  f.args.forEach(([n], i) => dep.set(n, mk([i])));
  const of = (t) => {
    const s = new Set();
    for (const m of t.matchAll(ID)) {
      if (m[3]) {
        const e = E.get(m[1]);
        if (e) for (const v of e.rd) if (dep.has(v)) dep.get(v).forEach((q) => uni(s, q));
        continue;
      }
      const d = dep.get(m[1]);
      if (!d) continue;
      const c = m[2] ? comps(m[2]) : ALL;
      for (let k = 0; k < 4; k++) if (c & (1 << k)) uni(s, d[k]);
    }
    return s;
  };
  let ctl = new Set(),
    bad = false;
  const put = (v, c, s) => {
    const d = get(v);
    for (let k = 0; k < 4; k++)
      if (c & (1 << k)) {
        uni(d[k], s);
        uni(d[k], ctl);
      }
  };
  const run = (X) => {
    for (const n of X) {
      if (n.k === 'if') {
        const o = ctl;
        ctl = new Set(o);
        for (const a of n.arms) {
          if (a.c) uni(ctl, of(a.c));
          run(a.body);
        }
        if (/\breturn\b/.test(text(n))) uni(o, ctl);
        ctl = o;
        continue;
      }
      if (n.k === 'b') {
        run(n.body);
        continue;
      }
      if (n.k !== 's') {
        bad = true;
        return;
      }
      let m;
      if ((m = /^(?:let|var|const)\s+(\w+)\s*(?::[^=]*)?(?:=([\s\S]*))?$/.exec(n.t))) put(m[1], ALL, of(m[2] || ''));
      else if ((m = /^(\w+)(?:\s*\.\s*([xyzwrgba]{1,4}))?\s*([-+*\/%&|^]?=)(?!=)([\s\S]*)$/.exec(n.t))) {
        const [, v, sw, op, rhs] = m,
          c = sw ? comps(sw) : ALL;
        const k = !sw && op === '=' && /^\s*vec([234])[fiu]?\s*(?:<[^>]*>)?\s*\(([\s\S]*)\)\s*$/.exec(rhs);
        const parts = k && splitArgs(k[2]);
        if (parts && parts.length === +k[1] && balanced(k[2])) parts.forEach((p, i) => put(v, 1 << i, of(p)));
        else put(v, c, of(rhs));
      } else if (/^return\s*$/.test(n.t)) {
      } else {
        bad = true;
        return;
      }
    }
  };
  run(L);
  if (bad) return null;
  const out = new Set();
  for (const v of E.get(f.name).wr) {
    const c = live.get(v) || 0,
      d = dep.get(v);
    if (d) for (let k = 0; k < 4; k++) if (c & (1 << k)) uni(out, d[k]);
  }
  return f.args.map((_, i) => out.has(i));
}
function balanced(s) {
  let d = 0;
  for (const c of s) {
    if (c === '(') d++;
    else if (c === ')' && --d < 0) return false;
  }
  return d === 0;
}

export const zero = (t) => (width(t) ? `${t}()` : null);
