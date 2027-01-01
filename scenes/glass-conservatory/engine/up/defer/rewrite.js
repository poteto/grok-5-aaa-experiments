export const strip = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');

function close(src, open) {
  const a = src[open],
    b = a === '(' ? ')' : '}';
  let d = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === a) d++;
    else if (src[i] === b && --d === 0) return i;
  }
  return -1;
}
export function functions(src) {
  const out = [],
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const po = m.index + m[0].length - 1,
      pc = close(src, po),
      o = src.indexOf('{', pc),
      c = close(src, o);
    if (pc < 0 || c < 0) break;
    out.push({ name: m[1], start: m.index, args: src.slice(po + 1, pc), o, c });
    re.lastIndex = c;
  }
  return out;
}

export function reachable(src, roots) {
  const F = new Map(functions(src).map((f) => [f.name, f])),
    seen = new Set(),
    todo = [...roots];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !F.has(n)) continue;
    seen.add(n);
    const f = F.get(n);
    for (const w of src.slice(f.o, f.c).match(/\b[A-Za-z_]\w*(?=\s*\()/g) || []) if (!seen.has(w)) todo.push(w);
  }
  return { F, seen };
}

const D = { uv: ['engDUX', 'engDUY'], wp: ['engDWX', 'engDWY'], lp: ['engDLX', 'engDLY'] };

function aliases(f, body) {
  const surf = new Set(),
    al = new Map();
  for (const m of f.args.matchAll(/(\w+)\s*:\s*(\w+)/g)) {
    if (m[2] === 'SurfaceIn') surf.add(m[1]);
    else if (m[1] === 'uv' && /^vec2/.test(m[2])) al.set('uv', 'uv');
    else if (m[1] === 'wp' && /^vec3/.test(m[2])) al.set('wp', 'wp');
  }
  for (const m of body.matchAll(/\b(?:let|var)\s+(\w+)\s*(?::\s*SurfaceIn\s*)?=\s*(\w+)\s*;/g))
    if (surf.has(m[2])) surf.add(m[1]);
  for (const m of body.matchAll(/\blet\s+(\w+)\s*(?::\s*[\w<>0-9]+\s*)?=\s*(\w+)\.(uv|wp|lp)\s*;/g))
    if (surf.has(m[2])) al.set(m[1], m[3]);
  const aff = new Map();
  for (const m of body.matchAll(
    /\blet\s+(\w+)\s*=\s*vec2f\(\s*(\w+)\.uv\.x\s*\*\s*([\d.]+)\s*(?:[-+]\s*[\d.]+\s*)?,\s*(?:(?:clamp|saturate)\(\s*)?\2\.uv\.y\s*(?:,[^()]*)?\)?\s*\)\s*;/g,
  ))
    if (surf.has(m[2])) aff.set(m[1], m[3]);
  const find = (e) => {
    e = e.trim();
    const a = e.match(/^(\w+)((?:\.[xy]{1,2})?)$/);
    if (a && aff.has(a[1])) return ['uv', a[2], `vec2f(${aff.get(a[1])}, 1.0)`];
    let m = e.match(/^(\w+)\.(uv|wp|lp)((?:\.[xyzwrgba]{1,4})?)$/);
    if (m && surf.has(m[1])) return [m[2], m[3]];
    m = e.match(/^(\w+)((?:\.[xyzwrgba]{1,4})?)$/);
    if (m && al.has(m[1])) return [al.get(m[1]), m[2]];
    return null;
  };
  return find;
}

export function rewriteDerivatives(src, only) {
  let out = '',
    last = 0;
  for (const f of functions(src)) {
    if (only && !only.has(f.name)) continue;
    let body = src.slice(f.o, f.c + 1);
    if (!/\b(dpd[xy]|fwidth)/.test(body)) continue;
    const find = aliases(f, body);
    body = body.replace(/\b(dpdx|dpdy|fwidth)(?:Fine|Coarse)?\s*\(\s*([\w.]+)\s*\)/g, (all, k, e) => {
      const r = find(e);
      if (!r) return all;
      const [x, y] = D[r[0]].map((v) => (r[2] ? `((${v} * ${r[2]})${r[1]})` : '(' + v + r[1] + ')'));
      return k === 'dpdx' ? x : k === 'dpdy' ? y : `(abs${x} + abs${y})`;
    });
    out += src.slice(last, f.o) + body;
    last = f.c + 1;
  }
  return out + src.slice(last);
}
