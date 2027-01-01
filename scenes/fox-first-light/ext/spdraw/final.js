export const F = (globalThis.__spdrawFinal ||= (() => {
  const F = { edits: [], seen: [], raw: null };
  if (typeof GPUDevice === 'undefined') return F;
  const P = GPUDevice.prototype,
    mk = (F.raw = P.createShaderModule);
  const wrap = (make) =>
    function (d) {
      if (F.edits.length && d && typeof d.code === 'string') {
        let c = d.code;
        for (const e of F.edits) {
          try {
            const o = e(c, d.label || '');
            if (typeof o === 'string') c = o;
          } catch (err) {
            console.warn('[spdraw] shader edit skipped: ' + err);
          }
        }
        if (c !== d.code) d = { ...d, code: c };
      }
      const m = make.call(this, d);
      if (m && F.seen.length && typeof d?.code === 'string')
        for (const f of F.seen) {
          try {
            f(m, d.code, d.label || '');
          } catch (err) {
            console.warn('[spdraw] shader not read: ' + err);
          }
        }
      return m;
    };
  P.createShaderModule = wrap(mk);
  if (P.__exMake) P.__exMake = wrap(P.__exMake);
  const H = globalThis.__roomTwinHooks;
  if (H?.make) H.make = wrap(H.make);
  return F;
})());

export const blank = (code) =>
  code.includes('/') ? code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')) : code;

export function closeOf(code, o) {
  const a = code[o],
    b = a === '(' ? ')' : a === '[' ? ']' : '}';
  let d = 0;
  for (let i = o; i < code.length; i++) {
    const c = code[i];
    if (c === a) d++;
    else if (c === b && !--d) return i + 1;
  }
  return -1;
}

export function fnOf(code, name, from = 0) {
  const re = new RegExp(`\\bfn\\s+(${name})\\s*\\(`, 'g');
  re.lastIndex = from;
  const m = re.exec(code);
  if (!m) return null;
  const p0 = m.index + m[0].length - 1,
    p1 = closeOf(code, p0);
  if (p1 < 0) return null;
  const o = code.indexOf('{', p1);
  if (o < 0) return null;
  const e = closeOf(code, o);
  if (e < 0) return null;
  return {
    name: m[1],
    at: m.index,
    args: code.slice(p0 + 1, p1 - 1),
    ret: code
      .slice(p1, o)
      .replace(/^\s*->\s*/, '')
      .trim(),
    a: o + 1,
    b: e - 1,
  };
}

export function splitTop(s) {
  const out = [];
  let d = 0,
    at = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') d--;
    else if (
      c === '<' &&
      /\w/.test(s[i - 1] || '') &&
      /\b(vec[234]|mat[234]x[234]|array|ptr|atomic|texture_\w+|bitcast)\s*$/.test(s.slice(Math.max(0, i - 30), i))
    )
      d++;
    else if (c === '>' && d > 0 && s[i - 1] !== '-' && s[i + 1] !== '=' && s[i + 1] !== '>' && s[i - 1] !== '>') d--;
    else if (c === ',' && !d) {
      out.push(s.slice(at, i).trim());
      at = i + 1;
    }
  }
  const t = s.slice(at).trim();
  if (t) out.push(t);
  return out;
}

export function structOf(code, name) {
  const m = new RegExp(`\\bstruct\\s+${name}\\s*\\{`).exec(code);
  if (!m) return null;
  const o = m.index + m[0].length - 1,
    e = closeOf(code, o);
  if (e < 0) return null;
  const members = [];
  for (const t of splitTop(code.slice(o + 1, e - 1))) {
    const q = /^((?:@\w+\s*(?:\([^)]*\))?\s*)*)(\w+)\s*:\s*([\s\S]+)$/.exec(t);
    if (!q) return null;
    members.push({ text: t, attr: q[1], name: q[2], type: q[3].trim() });
  }
  return { a: o + 1, b: e - 1, members };
}
