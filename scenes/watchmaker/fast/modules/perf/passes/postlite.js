const KEY = 'postLite';
function loopAt(src, head, from = 0) {
  const a = src.indexOf(head, from);
  if (a < 0) throw new Error('postlite: source changed near ' + head);
  const b = a + head.length;
  let d = 1,
    i = b;
  for (; d && i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') d--;
  }
  if (d) throw new Error('postlite: unbalanced loop');
  return { a, end: i, body: src.slice(b, i - 1) };
}
function swapIn(s, a, b) {
  if (!s.includes(a)) throw new Error('postlite: source changed near ' + a);
  return s.split(a).join(b);
}
function unroll(src, head, v, lo, hi) {
  const L = loopAt(src, head);
  if (
    /\b(continue|break)\b|#/.test(L.body) ||
    new RegExp('\\bint\\s+' + v + '\\b|(?<![.\\w])' + v + '\\s*([-+*/]?=(?!=)|\\+\\+|--)').test(L.body)
  )
    throw new Error('postlite: loop cannot be written out');
  const re = new RegExp('(?<![.\\w])' + v + '(?!\\w)', 'g');
  let out = '';
  for (let i = lo; i <= hi; i++) out += '{' + L.body.replace(re, '(' + i + ')').replace(/[ \t]*\n[ \t]*/g, ' ') + '}\n';
  return src.slice(0, L.a) + out + src.slice(L.end);
}
function tile4(src) {
  const outer = loopAt(src, 'for (int y = 0; y < 4; y++) {');
  const inner = loopAt(outer.body, 'for (int x = 0; x < 4; x++) {');
  const fetch =
    'ivec2 p = min(base + ivec2(x, y), mx);\n      float d = texelFetch(uDepth, p, 0).r;\n      float id = rotIdAt(p);\n      if (id > 0.0) { rot = 1.0; continue; }\n      vec2 h = halfVel(p, d);';
  if (!inner.body.includes(fetch)) throw new Error('postlite: mb.tile4 changed');
  const rest = inner.body.slice(inner.body.indexOf(fetch) + fetch.length).replace(/\s*\n\s*/g, ' ');
  const fn = loopAt(src, 'vec2 halfVel(ivec2 p, float depth) {').body;
  if (
    /\b(continue|break|x|y|d|p|id)\b|#/.test(rest) ||
    fn.split('depth').length !== 2 ||
    src.split('halfVel(').length !== 3
  )
    throw new Error('postlite: mb.tile4 changed');
  let out = swapIn(
    src,
    'vec2 halfVel(ivec2 p, float depth) {\n  vec2 v = texelFetch(uVelocity, p, 0).xy;\n  if (depth >= 1.0 && dot(v, v) == 0.0) {',
    'vec2 halfVelOf(ivec2 p, vec2 v) {\n  if (dot(v, v) == 0.0 && texelFetch(uDepth, p, 0).r >= 1.0) {',
  );
  let pre = '',
    red = '';
  for (let i = 0; i < 16; i++) {
    pre += `ivec2 p${i} = min(base + ivec2(${i & 3}, ${i >> 2}), mx); float id${i} = rotIdAt(p${i}); vec2 v${i} = texelFetch(uVelocity, p${i}, 0).xy;\n`;
    red += `if (id${i} > 0.0) rot = 1.0; else { vec2 h = halfVelOf(p${i}, v${i}); ${rest} }\n`;
  }
  return out.replace(src.slice(outer.a, outer.end), () => pre + red);
}
function taa(src) {
  src = unroll(src, 'for (int x = -1; x <= 1; x++) {', 'x', -1, 1);
  src = unroll(src, 'for (int y = -1; y <= 1; y++) {', 'y', -1, 1);
  src = unroll(src, 'for (int i = 0; i < 4; i++) {', 'i', 0, 3);
  return src;
}
export const POSTLITE_KEY = KEY;
export const POSTLITE_RULES = [
  { key: KEY, match: /^pass:mb\.tile4$/, fs: tile4 },
  { key: KEY, match: /^pass:taa\.resolve$/, fs: taa },
];
const area = (q) => Math.max(0, q[2] - q[0]) * Math.max(0, q[3] - q[1]);
const apart = (a, b, g) => a[2] + g <= b[0] || b[2] + g <= a[0] || a[3] + g <= b[1] || b[3] + g <= a[1];
export function postLite(r, on, writesSSS, screenRect) {
  const sss = r.passes.sss;
  const proto = sss && Object.getPrototypeOf(sss);
  if (!sss || !sss._builtin || typeof proto._draw !== 'function' || typeof proto._render !== 'function')
    return (opaque, frame, io, prev) => prev(frame, io);
  let list = null;
  const draw = sss._draw;
  sss._draw = function () {
    if (!list || !this._rect) return draw.call(this);
    const keep = this._rect;
    for (const q of list) {
      this._rect = q;
      draw.call(this);
    }
    this._rect = keep;
  };
  return (opaque, frame, io, prev) => {
    const s = sss.settings;
    if (!on(KEY) || !Array.isArray(io.rect) || !opaque || s.mode !== 'separable' || s.prefilter > 0 || s.sepDenoise > 0)
      return prev(frame, io);
    const full = io.diffuse.width * io.diffuse.height;
    if (area(io.rect) < 0.8 * full) return prev(frame, io);
    const rects = [];
    for (const it of opaque) {
      if (!writesSSS(it)) continue;
      const q = screenRect(r, [it], 8);
      if (!q) return prev(frame, io);
      if (q === 'none') continue;
      const m = q.slice();
      for (let i = 0; i < rects.length; i++) {
        const w = rects[i];
        if (apart(m, w, 8)) continue;
        m[0] = Math.min(m[0], w[0]);
        m[1] = Math.min(m[1], w[1]);
        m[2] = Math.max(m[2], w[2]);
        m[3] = Math.max(m[3], w[3]);
        rects.splice(i, 1);
        i = -1;
      }
      rects.push(m);
    }
    if (rects.length < 2 || rects.reduce((a, q) => a + area(q), 0) >= 0.8 * full) return prev(frame, io);
    list = rects;
    try {
      return prev(frame, { ...io, rect: rects[0] });
    } finally {
      list = null;
    }
  };
}
