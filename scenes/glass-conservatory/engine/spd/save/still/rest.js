import { strip, functions } from '../../../up/defer/rewrite.js';

const WRITES = /\bshadowRest\s*(?:\.\w+\s*)?[-+*/]?=(?!=)/;
const calls = (s) => s.match(/(?<![\w.])[A-Za-z_]\w*(?=\s*\()/g) || [];
export const movesRest = (src) => WRITES.test(src);

function statements(b) {
  const out = [];
  let i = 0,
    s = 0,
    d = 0,
    p = 0;
  while (i < b.length) {
    const c = b[i++];
    if (c === '(' || c === '[') p++;
    else if (c === ')' || c === ']') p--;
    else if (c === '{') d++;
    else if (c === '}') {
      if (--d === 0 && p === 0 && !/^\s*else\b/.test(b.slice(i, i + 40))) {
        out.push(b.slice(s, i));
        s = i;
      }
    } else if (c === ';' && d === 0 && p === 0) {
      out.push(b.slice(s, i));
      s = i;
    }
  }
  if (b.slice(s).trim()) out.push(b.slice(s));
  return out;
}

export function restOnly(surface, shade) {
  const src = strip(surface + '\n' + (shade || ''));
  const F = new Map(functions(src).map((f) => [f.name, f]));
  const bodyOf = (f) => src.slice(f.o + 1, f.c);
  const W = new Set([...F.values()].filter((f) => WRITES.test(bodyOf(f))).map((f) => f.name));
  for (let grew = true; grew;) {
    grew = false;
    for (const f of F.values())
      if (!W.has(f.name) && calls(bodyOf(f)).some((n) => W.has(n))) {
        W.add(f.name);
        grew = true;
      }
  }
  const hits = (s) => WRITES.test(s) || calls(s).some((n) => W.has(n));
  const repl = new Map();
  for (const n of W) {
    const f = F.get(n),
      head = src.slice(f.start, f.o),
      ret = /\)\s*->\s*([^{]+?)\s*$/.exec(head)?.[1];
    const st = statements(bodyOf(f));
    let last = st.length - 1;
    while (last >= 0 && !hits(st[last])) last--;
    let keep = st.slice(0, last + 1).join('');
    keep = keep.replace(/(?<![\w.])([A-Za-z_]\w*)\s*\(/g, (m, k) => (W.has(k) ? `spdR_${k}(` : m));
    const back = ret ? 'return spdZ;' : 'return;';
    keep = keep.replace(/\breturn\b([^;]*);/g, (m, e) => {
      const c = /^\s*(spdR_\w+\s*\(.*\))\s*$/s.exec(e);
      if (c) return `{ ${c[1]}; ${back} }`;
      if (/spdR_/.test(e)) throw new Error('unclear return');
      return back;
    });
    repl.set(
      n,
      head.replace(new RegExp(`\\bfn\\s+${n}\\b`), `fn spdR_${n}`) +
        '{' +
        (ret ? ` var spdZ: ${ret}; ` : '') +
        keep +
        (ret ? ' return spdZ; }' : ' }'),
    );
  }
  let call = '';
  let full = false;
  if (shade && W.has('xShade')) {
    const f = F.get('xShade'),
      arg = f.args.split(',')[1]?.split(':')[0].trim(),
      k = repl.get('xShade');
    full = !!arg && new RegExp(`(?<![\\w.])${arg}\\b`).test(k.slice(k.indexOf('{')));
  }
  if (full) call += 'let spdS = materialSurface(si); ';
  else if (W.has('materialSurface')) call += '_ = spdR_materialSurface(si); ';
  if (shade && W.has('xShade')) call += `_ = spdR_xShade(si, ${full ? 'spdS' : 'defaultSurface(si)'}); `;
  if (!call) return null;
  return { src: src + '\n' + [...repl.values()].join('\n') + '\n', call };
}
