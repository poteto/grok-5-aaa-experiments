import { fold } from './fold.js';

export function floatLit(v) {
  v = Math.fround(v);
  if (Object.is(v, -0)) v = 0;
  if (Number.isInteger(v) && Math.abs(v) < 1e9) return v.toFixed(1) + 'f';
  for (let n = 6; n < 9; n++) {
    const s = String(+v.toPrecision(n));
    if (Math.fround(+s) === v) return s + 'f';
  }
  return String(+v.toPrecision(9)) + 'f';
}
const lit = (v) => '(' + floatLit(v) + ')';

export const stripComments = (s) => s.replace(/\/\/[^\n]*/g, '');

export function close(s, i, o = '{', c = '}') {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === o) d++;
    else if (s[k] === c && --d === 0) return k + 1;
  }
  return -1;
}

export function findFn(s, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(s);
  if (!m) return null;
  const b = s.indexOf('{', close(s, m.index + m[0].length - 1, '(', ')'));
  return { a: m.index, b, e: close(s, b) };
}

export function unswitch(s) {
  let out = '',
    at = 0;
  const re = /\bswitch\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    const p = m.index + m[0].length - 1,
      pe = close(s, p, '(', ')');
    const b = s.indexOf('{', pe),
      e = close(s, b);
    if (pe < 0 || e < 0) break;
    const sel = s.slice(p + 1, pe - 1).trim(),
      body = s.slice(b + 1, e - 1);
    const cases = [];
    let def = null,
      k = 0,
      ok = /^[\w.]+$/.test(sel) || /^i32\([\w.()]+\)$/.test(sel);
    while (ok) {
      const h = /\s*(case\s+([^:{]+)|default)\s*:?\s*\{/y;
      h.lastIndex = k;
      const c = h.exec(body);
      if (!c) {
        if (body.slice(k).trim()) ok = false;
        break;
      }
      const cb = h.lastIndex - 1,
        ce = close(body, cb),
        inner = body.slice(cb, ce);
      if (/\bbreak\b/.test(inner) || /default/.test(c[2] || '')) {
        ok = false;
        break;
      }
      if (c[2]) {
        const vals = c[2]
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        if (!vals.every((v) => /^-?\d+[iu]?$/.test(v))) {
          ok = false;
          break;
        }
        cases.push([vals, unswitch(inner)]);
      } else def = unswitch(inner);
      k = ce;
    }
    out += s.slice(at, m.index);
    if (ok && cases.length)
      out +=
        '{ ' +
        cases.map(([v, x]) => `if (${v.map((q) => `${sel} == ${q}`).join(' || ')}) ${x}`).join(' else ') +
        (def ? ` else ${def}` : '') +
        ' }';
    else out += s.slice(m.index, e);
    at = e;
    re.lastIndex = e;
  }
  return out + s.slice(at);
}

export function knobNames(src) {
  const m = /struct SU\s*\{([^}]*)\}/.exec(src);
  if (!m) return null;
  const names = [];
  for (const f of m[1].split(',')) {
    const q = /^\s*(\w+)\s*:\s*(\S+)\s*$/.exec(f);
    if (!q) continue;
    if (q[2] !== 'f32') break;
    names.push(q[1]);
  }
  return names;
}

export function frameLayout(src) {
  const m = /struct Frame\s*\{([^}]*)\}/.exec(src);
  if (!m) return null;
  const map = {};
  let o = 0;
  for (const f of stripComments(m[1]).split(',')) {
    const q = /^\s*(\w+)\s*:\s*(\w+)\s*$/.exec(f);
    if (!q) {
      if (f.trim()) return null;
      continue;
    }
    if (q[2] === 'mat4x4f') o += 16;
    else if (q[2] === 'vec4f') {
      map[q[1]] = o;
      o += 4;
    } else return null;
  }
  return map;
}

export function specialize(src, entry, { knobs = {}, vecs = {}, mat = null, facts = {}, edit } = {}) {
  let s = unswitch(stripComments(src));
  const used = new Set();
  s = s.replace(/\bsu\.(\w+)\b(?!\s*[.\[])/g, (all, k) => {
    if (!(k in knobs)) return all;
    used.add('su.' + k);
    return lit(knobs[k]);
  });
  if (mat !== null) {
    const re = /let m = i32\(code & 31u\);/;
    if (!re.test(s)) return null;
    s = s.replace(re, `let m = ${mat}i;`);
    s = s.replace(/\bI\.m\b/g, `(${mat}i)`).replace(/\(I\.m\)/g, `(${mat}i)`);
    s = s.replace(/\(\d+i\) = /g, 'I.m = ');
    s = s.replace(/\bcode & 31u\b/g, `(${mat}u)`);
  }
  s = s.replace(/\bi32\(\((-?[\d.e+-]+)f\)\)/g, (all, v) =>
    Math.abs(+v) < 1e6 ? `(${Math.trunc(Math.fround(+v))}i)` : all,
  );
  if (edit) {
    s = edit(s);
    if (s === null) return null;
  }
  const known = (p, comps) => {
    if (p.length !== 2) return null;
    const key = p[0] + '.' + p[1],
      v = vecs[key];
    if (!v) return null;
    let row = null;
    for (const c of comps)
      if (v[c] !== undefined) {
        (row ||= [undefined, undefined, undefined, undefined])[c] = v[c];
        used.add(key + '.' + c);
      }
    return row;
  };
  const r = fold(s, entry, known, { bake: 1, pass: 1, track: 1, once: 1, more: 1, facts });
  return r && { code: r.code, used, cut: r.cut };
}
