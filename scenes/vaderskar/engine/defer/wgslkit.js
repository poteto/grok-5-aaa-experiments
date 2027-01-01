export const blank = (c) =>
  c.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[1] === '/' ? ' '.repeat(m.length) : m.replace(/[^\n]/g, ' ')));
const word = (ch) => (ch >= 97 && ch <= 122) || (ch >= 65 && ch <= 90) || (ch >= 48 && ch <= 57) || ch === 95;
const space = (ch) =>
  ch === 32 ||
  ch === 10 ||
  ch === 9 ||
  ch === 13 ||
  (ch > 127 ? /\s/.test(String.fromCharCode(ch)) : ch === 11 || ch === 12);

function eachCall(c, a, e, f) {
  for (let p = c.indexOf('(', a); p >= 0 && p < e; p = c.indexOf('(', p + 1)) {
    let z = p;
    while (z > a && space(c.charCodeAt(z - 1))) z--;
    let s = z;
    while (s > a && word(c.charCodeAt(s - 1))) s--;
    if (s === z) continue;
    const ch = c.charCodeAt(s);
    if (ch >= 48 && ch <= 57) continue;
    f(c.slice(s, z));
  }
}
function close(c, b) {
  let d = 0,
    i = b;
  for (; i < c.length; i++) {
    const ch = c.charCodeAt(i);
    if (ch === 123) d++;
    else if (ch === 125 && --d === 0) break;
  }
  return i;
}
const ATTR = /((?:@\w+(?:\([^)]*\))?\s*)+)$/;
function attrAt(c, a) {
  const s = c.slice(Math.max(0, a - 120), a);
  return s.includes('@') ? ATTR.exec(s) : null;
}
export function fns(c0) {
  const c = blank(c0),
    out = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    const b = c.indexOf('{', m.index),
      i = close(c, b);
    let a = m.index;
    const at = attrAt(c, a);
    if (at) a -= at[1].length;
    out.set(m[1], {
      name: m[1],
      a,
      fa: m.index,
      b,
      e: i + 1,
      attr: at ? at[1] : '',
      sig: c.slice(m.index, b),
      body: c.slice(b, i + 1),
      src: c0.slice(m.index, i + 1),
    });
    re.lastIndex = i;
  }
  for (const f of out.values()) {
    let calls = null;
    Object.defineProperty(f, 'calls', {
      enumerable: true,
      configurable: true,
      get() {
        if (!calls) {
          calls = {};
          eachCall(f.body, 0, f.body.length, (w) => {
            if (out.has(w)) calls[w] = (calls[w] || 0) + 1;
          });
        }
        return calls;
      },
    });
  }
  return out;
}
export function reach(F, roots, stop) {
  const live = new Set(),
    st = [...roots];
  while (st.length) {
    const k = st.pop();
    if (live.has(k) || k === stop || !F.has(k)) continue;
    live.add(k);
    for (const g in F.get(k).calls) st.push(g);
  }
  return live;
}
export function dce(c0, roots) {
  return cut(c0, fns(c0), roots);
}
function cut(c0, F, roots) {
  const live = reach(F, roots);
  let out = '',
    p = 0;
  for (const f of F.values())
    if (!live.has(f.name)) {
      out += c0.slice(p, f.a);
      p = f.e;
    }
  return out + c0.slice(p);
}

export function slim(c, roots) {
  for (const x of ['', 'vkx_'])
    if (c.includes(`const ${x}vk_DEBUG = false;`)) {
      c = c
        .replace(
          `  if (dbg == 3 || dbg == 10) { s.albedo = vec3f(select(0.5, 0.4, dbg == 10)); s.metalness = 0.0; s.transmission *= 0.0; s.emission *= 0.0; if (dbg == 10) { s.roughness = 0.8; s.normal = s.geoNormal; } }\n`,
          '',
        )
        .replace(/  if \((vkx_)?vk_DEBUG && dbg > 0\) \{[^\n]*\n/, '')
        .replace('if (vk_DEBUG && frame.viewKind == 0.0) { return vk_shadowDebug(c, p, share); }', '');
    }
  if (c.includes('const vk_DEPTH_ONLY = true;')) {
    const f = fns(c).get('shade'),
      cut = 'if (vk_DEPTH_ONLY) { return SurfaceOut(vec4f(0.0), vec4f(0.0)); }';
    if (f && f.body.includes(cut))
      c =
        c.slice(0, f.b) +
        f.body.slice(0, f.body.indexOf(cut)) +
        'return SurfaceOut(vec4f(0.0), vec4f(0.0)); }' +
        c.slice(f.e);
  }
  const F = fns(c);
  if (!roots.every((r) => F.has(r))) return c;
  return cut(c, F, roots).replace(/\n[ \t]*(\/\/[^\n]*)?\n(?:[ \t]*(\/\/[^\n]*)?\n)*/g, '\n');
}
