//

export function close(s, i) {
  const o = s[i],
    c = o === '{' ? '}' : o === '(' ? ')' : ']';
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === o) d++;
    else if (s[j] === c && !--d) return j;
  }
  return -1;
}
export function args(s) {
  const o = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (c === ',' && !d) {
      o.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  o.push(s.slice(a).trim());
  return o;
}
const ARITY = { textureSampleLevel: 5, textureSampleGrad: 6, textureSample: 4 };

/* 
                                                                                                                
                                                                              
 */
export function rewrite(code, name, fn) {
  if (!code || !code.includes(name)) return code;
  const re = new RegExp(`(?<![\\w.])${name}\\b`, 'g');
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(code))) {
    const line = code.lastIndexOf('\n', m.index) + 1,
      cm = code.indexOf('//', line);
    if (cm >= 0 && cm < m.index) continue;
    const before = code.slice(Math.max(0, m.index - 40), m.index);
    if (/\bvar\s+$/.test(before)) continue;
    const f = /\b(textureSampleLevel|textureSampleGrad|textureSample)\s*\(\s*$/.exec(before);
    if (!f) return null;
    const s0 = m.index - (before.length - f.index),
      p0 = code.indexOf('(', s0),
      p1 = close(code, p0);
    if (p1 < 0) return null;
    const A = args(code.slice(p0 + 1, p1));
    if (A.length !== ARITY[f[1]] || A[0] !== name) return null;
    const r = fn(f[1], A);
    if (r == null) return null;
    out += code.slice(at, s0) + r;
    at = p1 + 1;
    re.lastIndex = at;
  }
  return out + code.slice(at);
}
export const call = (k, A) => `${k}(${A.join(', ')})`;
export const fl = (v) => {
  const s = String(+(+v).toFixed(8));
  return /[.e]/.test(s) ? s : s + '.0';
};
