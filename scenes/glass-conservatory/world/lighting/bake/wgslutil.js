function matchParen(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function splitArgs(s) {
  const out = [];
  let depth = 0,
    cur = '';
  for (const c of s) {
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
function replaceCalls(src, name, fn) {
  const re = new RegExp('\\b' + name + '\\s*\\(', 'g');
  let out = '',
    last = 0,
    m;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1;
    const close = matchParen(src, open);
    if (close < 0) break;
    const inner = src.slice(open + 1, close);
    out +=
      src.slice(last, m.index) +
      fn(
        splitArgs(replaceCalls(inner, name, fn)).map((a) => a.trim()),
        inner,
      );
    last = close + 1;
    re.lastIndex = close + 1;
  }
  return out + src.slice(last);
}

const SHADOW_FNS =
  /\bfn\s+(?:sunShadow|sunShadowStatic|dynShadow|sunShadowRGB|sunShadowTint|sunShadowCheap|sunTransmittanceCheap|sunShadowGlass|sunShadowGround|sunVisVolume)\s*\(/g;
function stubShadows(src) {
  let out = '',
    last = 0,
    m;
  SHADOW_FNS.lastIndex = 0;
  while ((m = SHADOW_FNS.exec(src))) {
    const close = matchParen(src, m.index + m[0].length - 1);
    const open = src.indexOf('{', close);
    const ret = /->\s*(\w+)/.exec(src.slice(close, open));
    if (close < 0 || open < 0 || !ret || !/^(f32|vec[234]f)$/.test(ret[1])) continue;
    let depth = 0,
      i = open;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    out += src.slice(last, open) + `{ return ${ret[1]}(1.0); }`;
    last = i + 1;
    SHADOW_FNS.lastIndex = last;
  }
  return out + src.slice(last);
}

export const arrayTextures = (src) =>
  new Set([...src.matchAll(/(\w+)\s*:\s*texture_(?:depth_)?(?:2d|cube)_array/g)].map((m) => m[1]));
export function computeSafe(src, arrays) {
  let s = stubShadows(src);
  const A = new Set([...(arrays || []), ...arrayTextures(src)]);
  const cut = (a) => {
    const n = A.has(a[0]) ? 4 : 3;
    return [a.slice(0, n).join(', '), a.slice(n)];
  };
  for (const d of [
    'dpdxFine',
    'dpdxCoarse',
    'dpdyFine',
    'dpdyCoarse',
    'fwidthFine',
    'fwidthCoarse',
    'dpdx',
    'dpdy',
    'fwidth',
  ])
    s = replaceCalls(s, d, (a, inner) => `((${inner}) * 0.0)`);
  const lvl = (lod) => (a) => {
    const [h, t] = cut(a);
    return `textureSampleLevel(${h}, ${lod ? t[0] : '0.0'})`;
  };
  s = replaceCalls(s, 'textureSample', lvl(false));
  s = replaceCalls(s, 'textureSampleBias', lvl(true));
  s = replaceCalls(s, 'textureSampleGrad', lvl(false));
  s = replaceCalls(s, 'textureSampleCompare', (a) => {
    const [h, t] = cut(a);
    return `textureSampleCompareLevel(${h}, ${t[0]})`;
  });
  s = s.replace(/\bdiscard\s*;/g, '');
  return s;
}

export function stripEntryPoints(src) {
  let out = src;
  const re = /@(vertex|fragment|compute)(\s*@workgroup_size\s*\([^)]*\))?\s*fn\s+\w+\s*\(/g;
  let m;
  while ((m = re.exec(out))) {
    const braceOpen = out.indexOf('{', matchParen(out, m.index + m[0].length - 1));
    let depth = 0,
      i = braceOpen;
    for (; i < out.length; i++) {
      if (out[i] === '{') depth++;
      else if (out[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    out = out.slice(0, m.index) + out.slice(i + 1);
    re.lastIndex = m.index;
  }
  return out;
}

export function stripUnusedFns(src, entries) {
  src = src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
  const fns = new Map();
  const re = /(^|\n)([ \t]*(?:@\w+(?:\s*\([^)]*\))?\s*)*)fn\s+(\w+)\s*\(/g;
  let m;
  const spans = [];
  while ((m = re.exec(src))) {
    const start = m.index + m[1].length;
    const braceOpen = src.indexOf('{', matchParen(src, src.indexOf('(', m.index + m[0].length - 1)));
    let depth = 0,
      i = braceOpen;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    const span = { name: m[3], start, end: i + 1 };
    spans.push(span);
    fns.set(m[3], span);
    re.lastIndex = i + 1;
  }
  let outside = '',
    last = 0;
  for (const s of spans) {
    outside += src.slice(last, s.start);
    last = s.end;
  }
  outside += src.slice(last);
  const ids = (t) => t.match(/\b[A-Za-z_]\w*\b/g) || [];
  const seen = new Set();
  const stack = [...entries, ...ids(outside).filter((x) => fns.has(x))];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f) || !fns.has(f)) continue;
    seen.add(f);
    const s = fns.get(f);
    for (const x of ids(src.slice(s.start, s.end))) if (fns.has(x) && !seen.has(x)) stack.push(x);
  }
  let out = '';
  last = 0;
  for (const s of spans) {
    if (seen.has(s.name)) continue;
    out += src.slice(last, s.start);
    last = s.end;
  }
  return out + src.slice(last);
}
