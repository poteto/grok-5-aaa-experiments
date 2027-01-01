const strip = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
const ID = /(?<![\w])(?<!\.\s*)[A-Za-z_]\w*/g;

export function splitDecls(src) {
  src = strip(src);
  const out = [];
  let i = 0;
  while (i < src.length) {
    if (/[\s;]/.test(src[i])) {
      i++;
      continue;
    }
    const m = /^(fn|struct|const|alias|var\s*<\s*private\s*>)\s*([A-Za-z_]\w*)/.exec(src.slice(i, i + 200));
    if (!m) return null;
    const block = m[1] === 'fn' || m[1] === 'struct';
    let j = i,
      depth = 0;
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === '{' || c === '(' || c === '[') depth++;
      else if (c === '}' || c === ')' || c === ']') {
        depth--;
        if (block && c === '}' && depth === 0) {
          j++;
          break;
        }
      } else if (c === ';' && depth === 0) {
        if (block) return null;
        j++;
        break;
      }
    }
    if (depth !== 0) return null;
    const text = src.slice(i, j).replace(/\s+/g, ' ');
    out.push({ name: m[2], kind: m[1].slice(0, 3), text });
    i = j;
  }
  return out;
}

const ENTRIES = {
  materialSurface: ['si: SurfaceIn', 'si', 'Surface'],
  transparentShade: ['si: SurfaceIn', 'si', 'vec4f'],
  materialVertex: ['v: VIn, inst: Instance, wp: vec3f, n: vec3f', 'v, inst, wp, n', 'vec3f'],
};
const types = (t) => t.replace(/[A-Za-z_]\w*\s*:/g, '').replace(/\s+/g, '');
function fits(d) {
  const e = ENTRIES[d.name];
  if (!e) return true;
  const m = /^fn \w+ ?\(([^)]*)\) ?-> ?(\w+) ?\{/.exec(d.text);
  return !!m && types(m[1]) === types(e[0]) && m[2] === e[2];
}

export function mergeable(src, entry = 'materialSurface') {
  const d = splitDecls(src);
  return !!d && d.every(fits) && d.some((x) => x.name === entry && x.kind === 'fn');
}

export function mergeMaterials(sources, selector, entries = ['materialSurface']) {
  const seen = new Map(),
    picks = entries.map(() => []);
  let code = '';
  for (let k = 0; k < sources.length; k++) {
    const D = splitDecls(sources[k]);
    if (!D || !D.every(fits)) return null;
    const ren = new Map();
    const sub = (t) => t.replace(ID, (w) => ren.get(w) || w);
    for (let changed = true; changed;) {
      changed = false;
      for (const d of D) {
        if (ren.has(d.name)) continue;
        const prev = seen.get(d.name);
        if (prev !== undefined && prev !== sub(d.text)) {
          ren.set(d.name, `${d.name}_m${k}`);
          changed = true;
        }
      }
    }
    const out = (t) =>
      t.replace(ID, (w) => {
        const n = ren.get(w) || w;
        return entries.includes(w) ? 'merged_' + n : n;
      });
    for (const d of D) {
      const n = ren.get(d.name) || d.name,
        e = entries.indexOf(d.name);
      if (e >= 0) picks[e][k] = 'merged_' + n;
      if (seen.has(n)) continue;
      seen.set(n, sub(d.text));
      code += out(d.text) + '\n';
    }
  }
  for (let e = 0; e < entries.length; e++) {
    const list = picks[e],
      [params, args, ret] = ENTRIES[entries[e]];
    if (list.filter(Boolean).length !== sources.length) return null;
    const call = (n) => `return ${n}(${args});`;
    let body = call(list[0]);
    body = list.map((n, k) => (n === list[0] ? '' : `if (${selector} == ${k}.0) { ${call(n)} }\n`)).join('') + body;
    code += `fn ${entries[e]}(${params}) -> ${ret} { ${body} }\n`;
  }
  return code;
}

export function selfContained(a, b) {
  const d = splitDecls(b || '');
  if (!d) return false;
  const ids = new Set(strip(a).match(ID) || []);
  return !d.some((x) => ids.has(x.name));
}
