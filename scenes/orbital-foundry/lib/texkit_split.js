const G = globalThis,
  KEY = Symbol.for('texkit.split');
const LIMIT = 1000000;
const CREW = [109, 111];
const close = (s, i) => {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && !--d) return k + 1;
  }
  return -1;
};
function functions(c) {
  const F = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    const a = c.indexOf('{', m.index),
      b = close(c, a);
    if (b < 0) return null;
    F.set(m[1], { name: m[1], at: m.index, a, b, head: c.slice(m.index, a), body: c.slice(a, b) });
    re.lastIndex = b;
  }
  for (const f of F.values())
    f.calls = [...f.body.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)]
      .filter((q) => F.has(q[1]))
      .map((q) => ({ n: q[1], at: q.index }));
  return F;
}
const HALF = /let\s+(lkm_half|skn_splitHalf)\s*=\s*[^;]*;\s*if\s*\(([^{]*)\)\s*\{\s*discard;\s*return;\s*\}/;
/*                                           */
export function splitParts(src, force) {
  if (
    typeof src !== 'string' ||
    src.length < 100000 ||
    !src.includes('fn fpx_body(') ||
    !src.includes('fn of_material(') ||
    src.includes('txs_part') ||
    src.includes('fn l1_lean(')
  )
    return null;
  const c = src.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
  if (c.includes('/*') || /\b(dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias)\s*\(/.test(c)) return null;
  const F = functions(c),
    B = F?.get('fpx_body');
  if (!B || !F.has('fpx_fs')) return null;
  const h = HALF.exec(B.body);
  if (h && h[2].trim() !== h[1] && !(c.includes('cls_') && /^lkm_half\s*\|\|\s*\(/.test(h[2]))) return null;
  const at = /(?:let|var)\s+o\s*(?::\s*MkOut\s*)?(?:=\s*of_material\s*\(|;\s*let\s+chV\b)/.exec(B.body);
  const sky = /if\s*\(\s*vis\.x\s*==\s*0u\s*\)\s*\{/.exec(B.body);
  if (!at || !sky || (B.body.match(/\bof_material\s*\(/g) || []).length !== 1) return null;
  const pre = B.body.slice(0, at.index),
    post = B.body.slice(at.index);
  if (!/x\.user\s*=/.test(pre) || /\bx\.(?:user|role)(?:\.\w+)?\s*=[^=]|\bx\s*=[^=]/.test(post)) return null;
  const order = [],
    seen = new Set(),
    dfs = (n) => {
      if (seen.has(n)) return;
      seen.add(n);
      for (const k of F.get(n).calls) dfs(k.n);
      order.push(n);
    };
  dfs('fpx_fs');
  const size = new Map();
  for (const n of order) {
    const f = F.get(n);
    size.set(
      n,
      f.calls.reduce((s, k) => s + size.get(k.n), f.body.replace(/\s+/g, '').length),
    );
  }
  const total = size.get('fpx_fs');
  if (!force && total < LIMIT) return null;
  const count = new Map([['fpx_fs', 1]]);
  for (const n of [...order].reverse())
    for (const k of F.get(n).calls) count.set(k.n, (count.get(k.n) || 0) + count.get(n));
  const sites = [],
    ties = [];
  for (const n of order) {
    const f = F.get(n);
    if (n === 'fpx_body') continue;
    for (const m of f.body.matchAll(/\.user(\.x)?\s*=\s*([^=;][^;]*);/g)) {
      if (/if\s*\(?\s*false\s*\)?\s*\{\s*\w+$/.test(f.body.slice(Math.max(0, m.index - 40), m.index))) continue;
      const k = /^\w+\.user\.x&(0x[0-9a-fA-F]+)u?(?:\|(0x[0-9a-fA-F]+|\d+)u?)?$/.exec(m[2].replace(/[\s()]/g, ''));
      if (k && m[1]) {
        const hi = +k[1] >>> 24,
          lo = +(k[2] || 0) >>> 24;
        if (hi === 255 && !lo) continue;
        const g = /\blet\s+(\w+)\s*=\s*\w+\.user\.x\s*>>\s*24u\s*;/.exec(f.body);
        const v = g && new RegExp(`\\blet\\s+(\\w+)\\s*=\\s*${g[1]}\\s*==\\s*(\\d+)u\\s*&&[^;|]*;`).exec(f.body);
        const w = v && new RegExp(`\\bif\\s*\\(\\s*${v[1]}\\s*\\)\\s*\\{`).exec(f.body);
        if (w) {
          const o = w.index + w[0].length - 1;
          if (m.index > o && m.index < close(f.body, o)) {
            ties.push([+v[2], (+v[2] & hi) | lo]);
            continue;
          }
        }
      }
      return null;
    }
    const X = /(\w+)\s*:\s*MkExtra\s*[,)]/.exec(f.head)?.[1];
    if (!X || !/->\s*MkOut\s*$/.test(f.head)) continue;
    const re = new RegExp(
      `\\bif\\s*\\(\\s*\\(\\s*${X}\\.user\\.x\\s*>>\\s*24u\\s*\\)\\s*==\\s*(\\d+)u\\s*(&&|\\))`,
      'g',
    );
    for (const m of f.body.matchAll(re)) {
      const o = f.body.indexOf('{', m.index),
        e = close(f.body, o),
        cond = f.body.slice(m.index + 2, o);
      if (e < 0 || cond.includes('||') || +m[1] === 0) continue;
      const w = f.calls.filter((k) => k.at > o && k.at < e).reduce((s, k) => s + size.get(k.n), e - o) * count.get(n);
      const chain =
        /\belse\s*$/.test(f.body.slice(Math.max(0, m.index - 12), m.index)) ||
        /^\s*else\b/.test(f.body.slice(e, e + 20));
      sites.push({ f, g: +m[1], i: m.index, o, e, w, chain });
    }
  }
  const top = sites.filter((s) => !sites.some((t) => t !== s && t.f === s.f && t.o < s.o && t.e > s.e));
  const W = new Map();
  for (const s of top) W.set(s.g, (W.get(s.g) || 0) + s.w);
  const L = [...W].filter((q) => q[1] > 15000).sort((p, q) => q[1] - p[1]);
  if (!L.length) return null;
  const sum = (g) => g.reduce((s, q) => s + (W.get(q) || 0), 0);
  let groups = [CREW.filter((g) => W.has(g))];
  const crew = sum(groups[0]);
  if (!crew || crew < total * 0.3 || total - crew > LIMIT) {
    const n = Math.max(2, Math.min(4, Math.ceil(total / (LIMIT * 0.8))));
    const bins = Array.from({ length: n }, (_, i) => ({ g: [], w: i ? 0 : total - sum(L.map((q) => q[0])) }));
    for (const [g, w] of L) {
      const b = bins.reduce((p, q) => (q.w < p.w ? q : p));
      b.g.push(g);
      b.w += w;
    }
    groups = bins
      .slice(1)
      .map((b) => b.g)
      .filter((g) => g.length);
    if (!groups.length) groups = [[L[0][0]]];
  }
  for (const [g, t] of ties) {
    const a = groups.find((q) => q.includes(g)),
      b = groups.find((q) => q.includes(t));
    if (a !== b) {
      if (b) b.splice(b.indexOf(t), 1);
      if (a) a.push(t);
    }
  }
  groups = groups.filter((g) => g.length);
  const taken = groups.flat(),
    test = (g) => g.map((q) => `(x.user.x >> 24u) == ${q}u`).join(' || ');
  const build = (own, first) => {
    const out = first ? `(${test(taken)})` : `!((${test(own)}))`;
    let b = B.body;
    if (h)
      b = b.replace(h[0], () =>
        h[0].replace(
          new RegExp(`if\\s*\\(${h[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`),
          () => `if (${h[2]} || ${out})`,
        ),
      );
    else b = pre + `if (${out}) { discard; return; }\n  ` + post;
    if (!first) {
      const k = sky.index + sky[0].length - 1;
      b = b.slice(0, k + 1) + ' discard; return; }' + b.slice(close(b, k));
    }
    b = b.slice(0, -1) + ' let txs_part = 0; }';
    const E = [[B.a, B.b, b]];
    for (const s of top)
      if (first ? taken.includes(s.g) : !own.includes(s.g)) {
        E.push(s.chain ? [s.f.a + s.i + 2, s.f.a + s.o, ' false '] : [s.f.a + s.i, s.f.a + s.e, '']);
      }
    E.sort((p, q) => p[0] - q[0]);
    let r = '',
      i = 0;
    for (const [a, e, t] of E) {
      r += c.slice(i, a) + t;
      i = e;
    }
    r += c.slice(i);
    for (const n of ['gr_eval', 'glv_finish', 'fab_eval']) {
      const f = F.get(n);
      if (f && r.split(n + '(').length === 2 && !new RegExp(`\\b${n}\\s+\\(`).test(r))
        r = r.replace(c.slice(f.at, f.b), '');
    }
    return r;
  };
  return {
    parts: [build(null, true), ...groups.map((g) => build(g, false))],
    gates: taken,
    sizes: [total, total - sum(taken), ...groups.map(sum)].map(Math.round),
  };
}
function install() {
  const D = G.GPUDevice?.prototype,
    P = G.GPURenderPassEncoder?.prototype;
  if (!D || !P || G[KEY]) return;
  const S = (G[KEY] = { built: 0, failed: 0, draws: 0, gates: null, sizes: null, on: true });
  const A = G[Symbol.for('of.ahead')],
    H = A?.on && A.raw?.createShaderModule ? A.raw : D;
  const code = new WeakMap(),
    twin = new WeakMap(),
    cur = new WeakMap(),
    whole = new WeakMap();
  const make = H.createShaderModule,
    later = H.createRenderPipelineAsync,
    now = H.createRenderPipeline,
    set = P.setPipeline,
    draw = P.draw;
  const pair = (dev, d) => {
    const c = d?.fragment && code.get(d.fragment.module);
    if (!c || d.layout === 'auto' || d.vertex?.module !== d.fragment.module) return null;
    const opt = G.__cfg?.stream?.split;
    if (opt === false) return null;
    let r = null;
    try {
      r = splitParts(c, opt === true || opt === 'test');
    } catch (e) {
      S.why = String(e);
    }
    if (!r) return null;
    S.gates = r.gates;
    S.sizes = r.sizes;
    return r.parts.map((s, k) => {
      const module = make.call(dev, { code: s, label: 'mesh materials part ' + k });
      return { ...d, vertex: { ...d.vertex, module }, fragment: { ...d.fragment, module } };
    });
  };
  H.createShaderModule = function (d) {
    const m = make.call(this, d);
    if (
      d &&
      typeof d.code === 'string' &&
      d.code.length >= 100000 &&
      d.code.includes('fn fpx_body(') &&
      (d.code.includes('tx_fb') || G.__cfg?.stream?.split === true)
    )
      code.set(m, d.code);
    return m;
  };
  H.createRenderPipelineAsync = function (d) {
    const h = pair(this, d);
    if (!h) return later.call(this, d);
    const dev = this,
      old = G.__cfg?.stream?.split === 'test' ? later.call(dev, d) : null;
    return Promise.all(h.map((q) => later.call(dev, q))).then(
      async (l) => {
        twin.set(l[0], l);
        S.built++;
        if (old) whole.set(l[0], await old);
        return l[0];
      },
      (e) => {
        S.failed++;
        console.warn('texkit: resolve kept whole: ' + String(e?.message || e).slice(0, 200));
        return later.call(dev, d);
      },
    );
  };
  H.createRenderPipeline = function (d) {
    const h = pair(this, d);
    if (!h) return now.call(this, d);
    const l = h.map((q) => now.call(this, q));
    twin.set(l[0], l);
    S.built++;
    return l[0];
  };
  P.setPipeline = function (p) {
    const t = twin.get(p);
    if (t && !S.on && whole.has(p)) {
      cur.delete(this);
      return set.call(this, whole.get(p));
    }
    if (t) cur.set(this, t);
    else cur.delete(this);
    return set.call(this, p);
  };
  P.draw = function (...a) {
    draw.apply(this, a);
    const t = cur.get(this);
    if (!t) return;
    for (let i = 1; i < t.length; i++) {
      set.call(this, t[i]);
      draw.apply(this, a);
    }
    set.call(this, t[0]);
    S.draws++;
  };
}
try {
  install();
} catch (e) {
  console.warn('resolve split off: ' + e);
}
