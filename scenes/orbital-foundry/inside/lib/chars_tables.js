//
//

const DECL =
  /\bvar\s*<\s*private\s*>\s*([A-Za-z_]\w*)\s*(?::\s*array\s*<\s*((?:[^<>;]|<[^<>;]*>)+?)\s*,\s*(\w+)\s*>)?\s*=\s*/g;
const OK = /^(array|vec[234][fiu]?|mat[234]x[234]f?|f32|i32|u32|bool|true|false)$/;
const blank = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

function readOnly(src, name, n, skip) {
  const re = new RegExp(`\\b${name}\\b`, 'g');
  let m,
    uses = 0;
  while ((m = re.exec(src))) {
    if (m.index >= skip[0] && m.index < skip[1]) continue;
    let b = m.index - 1;
    while (b >= 0 && /\s/.test(src[b])) b--;
    if (src[b] === '.') continue;
    if (src[b] === '&' && src[b - 1] !== '&') return false;
    let i = m.index + name.length;
    while (/\s/.test(src[i])) i++;
    if (src[i] !== '[') return false;
    const s0 = i;
    let d = 0;
    for (; i < src.length; i++) {
      if (src[i] === '[') d++;
      else if (src[i] === ']' && --d === 0) break;
    }
    const idx = src.slice(s0 + 1, i).trim();
    if (/^-?\d+[iu]?$/.test(idx)) {
      const v = parseInt(idx);
      if (v < 0 || v >= n) return false;
    }
    const rest = src.slice(i + 1, i + 200).replace(/^(\s*(\.\s*\w+|\[[^\]]*\]))*/, '');
    if (/^\s*(=(?!=)|[-+*\/%&|^]=|<<=|>>=|\+\+|--)/.test(rest)) return false;
    uses++;
  }
  return uses > 0;
}

export function constTables(code) {
  const c = globalThis.__cfg;
  if (
    c?.characters?.constTables === false ||
    c?.perfConfig?.constTables === false ||
    c?.config?.perfConfig?.constTables === false
  )
    return code;
  if (typeof code !== 'string' || !code.includes('private')) return code;
  try {
    const src = blank(code),
      edits = [],
      names = [];
    DECL.lastIndex = 0;
    let m;
    while ((m = DECL.exec(src))) {
      const name = m[1],
        from = m.index + m[0].length,
        to = src.indexOf(';', from);
      if (to < 0) continue;
      const init = src.slice(from, to).trim(),
        head = /^array\s*<\s*(?:[^<>;]|<[^<>;]*>)+?\s*,\s*(\w+)\s*>\s*\(/.exec(init);
      if (!head) continue;
      let sz = m[3] || head[1];
      const szName = sz;
      if (m[3] && m[3] !== head[1]) continue;
      if (!/^\d/.test(sz))
        sz = new RegExp(`\\bconst\\s+${sz}\\s*(?::\\s*\\w+\\s*)?=\\s*(\\d+[iu]?)\\s*;`).exec(src)?.[1] || '';
      const n = parseInt(sz);
      if (!(n > 0 && n <= 2047)) continue;
      if (/\/|%/.test(init)) continue;
      const ids =
        init
          .replace(/\b(0[xX][0-9a-fA-F]+[iu]?|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?[fiu]?)/g, ' ')
          .match(/[A-Za-z_]\w*/g) || [];
      if (!ids.every((k) => OK.test(k) || k === m[3] || (k === head[1] && /^[A-Za-z_]/.test(k) && k === szName)))
        continue;
      if (!readOnly(src, name, n, [m.index, to])) continue;
      edits.push([m.index, m.index + m[0].indexOf('>') + 1]);
      names.push(name);
    }
    if (!edits.length) return code;
    let out = '',
      at = 0;
    for (const [a, b] of edits) {
      out += code.slice(at, a) + 'const';
      at = b;
    }
    globalThis.__constTables = [...new Set(names)];
    return out + code.slice(at);
  } catch {
    return code;
  }
}
