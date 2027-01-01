function fns(code) {
  const s = code.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length)),
    out = new Map(),
    re = /(^|[\s;})])fn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    const at = m.index + m[1].length;
    let a = at;
    const pm = /(?:@\w+(?:\s*\([^()]*\))?\s*)+$/.exec(s.slice(Math.max(0, at - 120), at));
    if (pm) a = at - pm[0].length;
    const o = s.indexOf('{', re.lastIndex);
    let i = o + 1,
      d = 1;
    while (d && i < s.length) {
      const c = s.charCodeAt(i++);
      if (c === 123) d++;
      else if (c === 125) d--;
    }
    const head = s.slice(a, o),
      r = /\)\s*->\s*([^{]+?)\s*$/.exec(head);
    out.set(m[2], { n: m[2], a, o, b: i, head, ret: r ? r[1] : null, body: s.slice(o + 1, i - 1) });
    re.lastIndex = i;
  }
  return out;
}
const edit = (code, F, f) => {
  let o = '',
    p = 0;
  for (const q of F.values()) {
    const r = f(q);
    if (r != null) {
      o += code.slice(p, q.a) + r;
      p = q.b;
    }
  }
  return o + code.slice(p);
};
const zero = (t) => (t ? `{ var zz: ${t}; return zz; }` : '{}');

function unlitCopy(code) {
  if (!/if\s*\(\s*!lit\s*\)/.test(code)) return code;
  const F = fns(code),
    add = [];
  let out = code;
  for (const q of F.values()) {
    if (!/,\s*lit\s*:\s*bool\s*\)/.test(q.head)) continue;
    const m = /if\s*\(\s*!lit\s*\)\s*\{([^{}]*return[^{}]*)\}/.exec(q.body);
    if (!m) continue;
    let d = 0;
    for (let i = 0; i < m.index; i++) {
      const c = q.body[i];
      if (c === '{') d++;
      else if (c === '}') d--;
    }
    const pre = q.body.slice(0, m.index) + m[1];
    if (d || /\blit\b/.test(pre)) continue;
    const re = new RegExp(`\\b${q.n}\\(([^()]*,\\s*)false\\)`, 'g');
    if (!re.test(out)) continue;
    out = out.replace(re, `${q.n}Unlit($1false)`);
    add.push(`${q.head.replace(q.n, q.n + 'Unlit')}{${pre}}`);
  }
  return add.length ? out + '\n' + add.join('\n') + '\n' : out;
}

function grainDepth(code) {
  const F = fns(code),
    z = F.get('fsZ'),
    c = F.get('cover'),
    l = F.get('snowLight');
  if (!z || !c || !l || l.ret !== 'vec3f') return code;
  if (!/^\s*if \(cover\(i\) < [\d.]+\) \{ discard; \} return i\.k\.zw;\s*$/.test(z.body)) return code;
  const reads = [c.body, F.get('gt_crumb')?.body || ''].join(' ');
  if (/i\.c0(?!\.a\b)|\bcol\b/.test(reads)) return code;
  for (const n of ['grain', 'gt_grain', 'gt_lump']) {
    const q = F.get(n);
    if (!q) continue;
    const b = q.body
      .replace(/o\.c0 = vec4f\(col, /g, '')
      .replace(/(?:let|var) (?:col|base) = [^;]*;|(?:col|base) = [^;]*;/g, '');
    if (/\b(col|base|snowLight)\b/.test(b)) return code;
  }
  const cut = new Set(['snowLight', 'puff', 'gt_puff', 'dustF', 'gt_shade', 'gt_warmUp']);
  const own = new Map();
  const fin = F.get('gl_finish');
  if (fin) {
    const V = 'let vis = sunShadowCheap(p + vec3f(0.0, 0.01, 0.0)); gt_vis = vis;';
    const A = 'o.c0.a = min(1.0, gl_x.x + min(tw, 1.0) * 0.9) * gl_x.z;';
    const need = [
      'var o = o0; if (gl_n == 0) { return o; }',
      'for (var i = 0; i < gl_n; i++) {',
      'let c = snowLight(select(gl_p0, gl_p1, i == 1),',
      'if (gl_kind >= 2) {',
      'let tw = gl_x.y * gt_vis;',
      'if (gl_kind == 3) {',
      A,
      'o.c0 = vec4f(c0, o.c0.a);',
      'if (gl_n == 2) { o.c1 = vec4f(c1, o.c1.a); }',
    ];
    if (!l.body.includes(V) || need.some((t) => !fin.body.includes(t))) return code;
    if (
      (fin.body.match(/\bo\.\w+(\.\w+)?\s*[-+*\/%&|^]?=[^=]/g) || []).length !== 3 ||
      (fin.body.match(/\btw\s*[-+*\/%]?=[^=]/g) || []).length !== 1
    )
      return code;
    if (!/if \(gl_kind == 3\) \{[^{}]*o\.c0\.a = /.test(fin.body) || /[{}]/.test(l.body)) return code;
    if (/gl_ask2\(/.test(['gt_grain', 'gt_lump', 'grain'].map((n) => F.get(n)?.body || '').join(' '))) return code;
    if ((code.match(/\bgt_vis\s*=/g) || []).length !== 1) return code;
    own.set(
      'gl_finish',
      `{ var o = o0; if (gl_n == 1 && gl_kind == 3) { let p = gl_p0; ${V} let tw = gl_x.y * gt_vis; ${A} } return o; }`,
    );
  } else {
    if (/\bgt_vis\b/.test(code)) return code;
    for (const q of F.values())
      if (
        !cut.has(q.n) &&
        !['grain', 'gt_grain', 'gt_lump'].includes(q.n) &&
        /\b(snowLight|gt_shade|gt_warmUp)\(/.test(q.body) &&
        /-> QV|QV/.test(q.head)
      )
        return code;
  }
  return edit(code, F, (q) =>
    own.has(q.n) ? q.head + own.get(q.n) : cut.has(q.n) && q.ret && /^\w+$/.test(q.ret) ? q.head + zero(q.ret) : null,
  );
}

function furOnly(code) {
  if (!code.includes('fn skinMain(')) return code;
  const q = fns(code).get('body');
  if (!q) return code;
  const a = 'var id = i.id & 15u;',
    b = 'if (i.border.y > 0.999 && (id == 0u || id == 2u)) { id = select(0u, 2u, i.border.x > 0.5); }';
  if (
    !q.body.includes(a) ||
    !q.body.includes(b) ||
    !code.includes('o.id = u32(P.w + 0.5);') ||
    !code.includes('o.border = vec2f(select(0.0, 1.0, mt == 2u),') ||
    !code.includes('let mt = o.id & 15u;') ||
    !code.includes('let P = skin[o6];')
  )
    return code;
  const rest = q.body.replace(a, '').replace(b, '');
  if (/(^|[^\w.])id\s*([-+*\/|&^]|<<|>>)?=[^=]|(^|[^\w.])id\s*(\+\+|--)/.test(rest) || !rest.includes('if (id == 0u'))
    return code;
  const body = code.slice(q.o + 1, q.b - 1);
  return code.slice(0, q.o + 1) + body.replace(a, 'let id = 0u;').replace(b, '') + code.slice(q.b - 1);
}

let one = null;
export const strandOne = (o) => {
  one = o;
  return !!raw;
};
function fitStrand(code) {
  if (!one || !code.includes('var P: array<vec3f, 16>')) return code;
  const { M, fit, K } = one;
  const R = [
    ['var P: array<vec3f, 16>', `var P: array<vec3f, ${M}>`],
    ['var taus: array<f32, 16>; var vs: array<vec2f, 16>;', `var taus: array<f32, ${M}>; var vs: array<vec2f, ${M}>;`],
    ['let Mm = min(M, 16u);', `let Mm = min(M, ${M}u);`],
    ['k < 16u', `k < ${M}u`],
  ];
  const at = code.lastIndexOf('@compute');
  if (at < 0 || R.some(([a]) => code.indexOf(a) < at || code.indexOf(a) !== code.lastIndexOf(a))) return code;
  let body = code.slice(at);
  const known = new Set(['i', 'k', 'iA', 'min(i + 1u, Mm - 1u)', 'max(i, 1u) - 1u']);
  for (const m of body.replace(/\/\/[^\n]*/g, '').matchAll(/(?<![\w.])(?:P|taus|vs)\[([^\]]*)\]/g))
    if (!known.has(m[1])) return code;
  for (const [a, b] of R) body = body.replace(a, b);
  if (code.includes('ctLift = q10.w * saturate(xb * 0.8) * 0.0025 * clear;'))
    body = body.replace(
      'if (ctLift > 0.0) { P[i] += N * (ctLift * t * gSnow); }',
      `if (ctLift > 0.0 && (M > ${fit}u || K != ${K}u || whisk)) { P[i] += N * (ctLift * t * gSnow); }`,
    );
  one.done = true;
  return code.slice(0, at) + body;
}

const RULES = { treesImp: unlitCopy, heroBody: furOnly, heroStrand: fitStrand };
const KEEP = { 'snowair.spray': grainDepth };
const kept = new WeakMap(),
  finals = new WeakMap();

const FINAL = new Set(['snowSurface']);
export const finalShader = (mod) => finals.get(mod) || null;
export const slimmed = [];
let raw = null;

export function slimHook() {
  const P = GPUDevice.prototype;
  if (raw) return;
  const make = (raw = P.__exMake || P.createShaderModule);
  const wrap = function (d) {
    const f = RULES[d?.label];
    if (f) {
      try {
        const c = f(d.code);
        if (c !== d.code) {
          d = { ...d, code: c };
          slimmed.push(d.label);
        }
      } catch (e) {
        console.warn('[slim]', e);
      }
    }
    const m = make.call(this, d);
    if (KEEP[d?.label]) kept.set(m, d);
    if (FINAL.has(d?.label)) finals.set(m, { code: d.code, make: (q) => make.call(this, q) });
    return m;
  };
  if (P.__exMake) P.__exMake = wrap;
  else P.createShaderModule = wrap;
}

export function slimTwin(dev, mod) {
  const d = kept.get(mod);
  if (!d) return mod;
  try {
    const c = KEEP[d.label](d.code);
    if (c === d.code) return mod;
    slimmed.push(d.label + '.z');
    return raw.call(dev, { code: c, label: d.label + '.z' });
  } catch (e) {
    console.warn('[slim]', e);
    return mod;
  }
}
