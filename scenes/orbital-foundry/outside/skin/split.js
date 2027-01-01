import { memo as __memo } from '../../lib/memo.js';

const KEY = Symbol.for('skin.split');
const STUB = '{ var skn_o: MkOut; return skn_o; }';
/*                                                                                                    */
function functions(src) {
  const F = new Map(),
    re = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|\bfn\s+(\w+)\s*\(|[{}]/g;
  let m,
    cur = null,
    d = 0;
  while ((m = re.exec(src))) {
    const t = m[0];
    if (m[1]) {
      if (!d) cur = { name: m[1], at: m.index };
    } else if (t === '{') {
      if (!d && cur) cur.a = m.index;
      d++;
    } else if (t === '}') {
      d--;
      if (!d && cur) {
        cur.b = m.index + 1;
        cur.head = src.slice(cur.at, cur.a);
        cur.body = src.slice(cur.a, cur.b);
        F.set(cur.name, cur);
        cur = null;
      }
    }
  }
  return F;
}
const bare = (s) => s.replace(/\/\/[^\n]*/g, '');

function close(s, i, o = '{', c = '}') {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === o) d++;
    else if (s[k] === c && !--d) return k + 1;
  }
  return -1;
}
function topSplit(s, op) {
  const out = [];
  let d = 0,
    a = 0;
  for (let k = 0; k < s.length; k++) {
    const ch = s[k];
    if (ch === '(') d++;
    else if (ch === ')') d--;
    else if (!d && s.startsWith(op, k)) {
      out.push(s.slice(a, k));
      a = k + op.length;
      k++;
    }
  }
  out.push(s.slice(a));
  return out;
}
const unparen = (s) => {
  s = s.trim();
  while (s[0] === '(' && close(s, 0, '(', ')') === s.length) s = s.slice(1, -1).trim();
  return s;
};
/*                                                              */
function settle(e, K) {
  e = unparen(e);
  let p = topSplit(e, '||');
  if (p.length > 1) {
    const v = p.map((q) => settle(q, K));
    return v.includes(true) ? true : v.every((q) => q === false) ? false : null;
  }
  p = topSplit(e, '&&');
  if (p.length > 1) {
    const v = p.map((q) => settle(q, K));
    return v.includes(false) ? false : v.every((q) => q === true) ? true : null;
  }
  if (e === 'true') return true;
  if (e === 'false') return false;
  if (e[0] === '!' && e[1] !== '=') {
    const r = e.slice(1).trim();
    if (
      /^\w+$/.test(r) ||
      (r[0] === '(' && close(r, 0, '(', ')') === r.length) ||
      /^ofm_special\s*\(\s*\w+\s*\)$/.test(r)
    ) {
      const v = settle(r, K);
      return v === null ? null : !v;
    }
    return null;
  }
  if (K.b.has(e)) return K.b.get(e);
  let m = /^ofm_special\s*\(\s*(\w+)\s*\)$/.exec(e);
  if (m && K.x.has(m[1])) return false;
  m = /^(.+?)\s*(==|!=|<=|>=|<|>)\s*(\d+)u?$/.exec(e);
  if (m) {
    const l = unparen(m[1]),
      g = /^(\w+)\.user\.x\s*>>\s*24u$/.exec(l);
    const v = g && K.x.has(g[1]) ? K.gate : K.n.get(l);
    if (v === undefined) return null;
    const r = +m[3];
    return { '==': v === r, '!=': v !== r, '<=': v <= r, '>=': v >= r, '<': v < r, '>': v > r }[m[2]];
  }
  return null;
}
/*                                                         */
function prune(body, K) {
  let out = '',
    i = 0;
  const re = /\bif\b\s*/g;
  for (;;) {
    re.lastIndex = i;
    const m = re.exec(body);
    if (!m) return out + body.slice(i);
    const c0 = m.index + m[0].length;
    let c1 = c0,
      d = 0;
    while (c1 < body.length && !(body[c1] === '{' && !d)) {
      if (body[c1] === '(') d++;
      else if (body[c1] === ')') d--;
      c1++;
    }
    const e1 = close(body, c1);
    if (e1 < 0) return out + body.slice(i);
    out += body.slice(i, m.index);
    const cond = body.slice(c0, c1),
      then = body.slice(c1 + 1, e1 - 1);
    let other = null,
      end = e1;
    const el = /^\s*else\b\s*/.exec(body.slice(e1, e1 + 40));
    if (el) {
      const o0 = e1 + el[0].length;
      if (body[o0] === '{') {
        end = close(body, o0);
        other = body.slice(o0 + 1, end - 1);
      } else if (/^if\b/.test(body.slice(o0, o0 + 3))) {
        let k = o0;
        for (;;) {
          let q = k;
          let dd = 0;
          while (q < body.length && !(body[q] === '{' && !dd)) {
            if (body[q] === '(') dd++;
            else if (body[q] === ')') dd--;
            q++;
          }
          end = close(body, q);
          if (end < 0) return null;
          const nx = /^\s*else\b\s*/.exec(body.slice(end, end + 40));
          if (!nx) break;
          k = end + nx[0].length;
          if (body[k] === '{') {
            end = close(body, k);
            break;
          }
        }
        other = body.slice(o0, end);
      } else return null;
    }
    const v = settle(cond, K),
      sub = (s) => prune(s, { ...K, x: new Set(K.x), b: new Map(K.b), n: new Map(K.n) });
    let r;
    if (v === true) {
      r = sub(then);
      out += `{ ${r} }`;
    } else if (v === false) {
      r = other === null ? '' : sub(other);
      if (other !== null) out += `{ ${r} }`;
    } else {
      r = sub(then);
      const r2 = other === null ? '' : sub(other);
      if (r2 === null) return null;
      out += `if ${cond}{${r}}` + (other === null ? '' : ` else {${r2}}`);
    }
    if (r === null) return null;
    i = end;
  }
}
/*                                                                                                                  */
function forGate(f, gate) {
  const pm = /(\w+)\s*:\s*MkExtra\s*[,)]/.exec(f.head);
  if (!pm) return null;
  let body = bare(f.body);
  if (/\b(switch|loop|while|for)\b/.test(body)) return null;
  const X = pm[1],
    K = { gate, x: new Set([X]), b: new Map(), n: new Map() };
  for (let grew = true; grew;) {
    grew = false;
    for (const m of body.matchAll(/(?:\b(?:let|var)\s+)?\b(\w+)\s*(?::\s*MkExtra\s*)?=\s*(\w+)\s*;/g))
      if (K.x.has(m[2]) && !K.x.has(m[1])) {
        K.x.add(m[1]);
        grew = true;
      }
  }
  const learn = () => {
    for (const m of body.matchAll(/\blet\s+(\w+)\s*(?::\s*\w+\s*)?=\s*([^;]+);/g)) {
      const e = unparen(m[2]),
        g = /^(\w+)\.user\.x\s*>>\s*24u$/.exec(e);
      if (g && K.x.has(g[1])) {
        K.n.set(m[1], gate);
        continue;
      }
      const v = settle(e, K);
      if (v !== null) K.b.set(m[1], v);
    }
  };
  learn();
  body = prune(body, K);
  if (body === null) return null;
  for (const m of body.matchAll(/\bvar\s+(\w+)\s*(?::\s*u32\s*)?=\s*(\d+)u\s*;/g)) {
    const A = [...body.matchAll(new RegExp(`\\b${m[1]}\\s*[-+*/|&^]?=\\s*([^;=][^;]*);`, 'g'))].slice(1);
    if (
      A.length === 1 &&
      /^\d+u$/.test(A[0][1].trim()) &&
      !/\bif\b/.test(body.slice(0, A[0].index)) &&
      !new RegExp(`\\b${m[1]}\\b`).test(body.slice(m.index + m[0].length, A[0].index))
    )
      K.n.set(m[1], parseInt(A[0][1]));
  }
  body = prune(body, K);
  if (body === null) return null;
  let same = !/(?:^|[(,=])\s*&\s*\w/.test(body);
  for (const v of K.x) {
    if (new RegExp(`\\b${v}\\.(?:user|role)(?:\\.\\w+)?\\s*[-+*/|&^<>]*=[^=]`).test(body)) same = false;
    for (const m of body.matchAll(new RegExp(`(?<![.\\w])${v}\\s*(?::\\s*MkExtra\\s*)?=\\s*([^;=][^;]*);`, 'g')))
      if (!K.x.has(m[1].trim())) same = false;
  }
  return { body, same, X: K.x };
}
function swap(src, F, edits) {
  const L = [...edits]
    .map(([n, t]) => [F.get(n), t])
    .filter((q) => q[0])
    .sort((p, q) => q[0].a - p[0].a);
  for (const [f, t] of L) src = src.slice(0, f.a) + t + src.slice(f.b);
  return src;
}
const args = (s) => topSplit(s, ',').map((q) => q.trim());
/*                                                                                  */
export function halves(src, gate) {
  return __memo('halves', [src, gate], () => halves0(src, gate));
}
function halves0(src, gate) {
  if (
    typeof src !== 'string' ||
    !src.includes('fn skn_eval(') ||
    !src.includes('fn fpx_body(') ||
    src.includes('skn_splitHalf')
  )
    return null;
  if (/\b(dpdx|dpdy|fwidth|textureSample)\s*\(/.test(src)) return null;
  const F = functions(src),
    B = F.get('fpx_body'),
    E = F.get('skn_eval'),
    N = F.get('skn_next');
  if (!B || !E || !N || !F.has('of_material') || !/->\s*MkOut\s*$/.test(N.head) || !/->\s*MkOut\s*$/.test(E.head))
    return null;
  const callsIn = (t) => [...bare(t).matchAll(/(?<![.\w])(\w+)\s*\(/g)].map((m) => m[1]).filter((n) => F.has(n));
  const callers = new Map();
  for (const f of F.values()) {
    f.calls = callsIn(f.body);
    for (const n of f.calls) {
      let c = callers.get(n);
      if (!c) callers.set(n, (c = []));
      c.push(f.name);
    }
  }
  const ce = callers.get('skn_eval') || [],
    cn = callers.get('skn_next') || [];
  if (ce.length !== 1 || cn.length !== 1 || ce[0] !== cn[0]) return null;
  const own = F.get(ce[0]);
  const HOOK = new RegExp(
    `^\\{\\s*if\\s*\\(\\s*\\(\\s*x\\.user\\.x\\s*>>\\s*24u\\s*\\)\\s*==\\s*${gate}u\\s*&&\\s*!\\s*ofm_special\\s*\\(\\s*x\\s*\\)\\s*\\)\\s*\\{\\s*return\\s+skn_eval\\s*\\(\\s*i\\s*,\\s*V\\s*,\\s*x\\s*\\)\\s*;\\s*\\}\\s*return\\s+skn_next\\s*\\(\\s*i\\s*,\\s*V\\s*,\\s*x\\s*\\)\\s*;\\s*\\}$`,
  );
  if (!HOOK.test(bare(own.body))) return null;
  const up = new Set([own.name]);
  for (const q = [own.name]; q.length;)
    for (const c of callers.get(q.pop()) || [])
      if (c !== 'fpx_body' && !up.has(c)) {
        up.add(c);
        q.push(c);
      }
  if (!up.has('of_material')) return null;
  const edits = new Map();
  let ok = true;
  const walk = (n) => {
    if (edits.has(n)) return;
    if (n === own.name) {
      edits.set(n, '{ return skn_eval(i, V, x); }');
      return;
    }
    const f = F.get(n),
      r = forGate(f, gate);
    if (!r || !r.same) {
      if (up.has(n)) ok = false;
      return;
    }
    edits.set(n, r.body);
    for (const m of r.body.matchAll(/(?<![.\w])(\w+)\s*\(/g)) {
      const g = F.get(m[1]);
      if (!g || !/->\s*MkOut\s*$/.test(g.head)) {
        if (up.has(m[1])) ok = false;
        continue;
      }
      const o = m.index + m[0].length - 1,
        e = close(r.body, o, '(', ')'),
        A = args(r.body.slice(o + 1, e - 1));
      const P = args(g.head.slice(g.head.indexOf('(') + 1, g.head.lastIndexOf(')'))),
        k = P.findIndex((q) => /:\s*MkExtra$/.test(q));
      if (
        k < 0 ||
        !r.X.has(A[k]) ||
        (callers.get(g.name) || []).some((c) => !edits.has(c) && !up.has(c) && reach.has(c))
      ) {
        if (up.has(g.name)) ok = false;
        continue;
      }
      walk(g.name);
    }
  };
  const reach = new Set();
  for (const q = ['of_material']; q.length;)
    for (const c of F.get(q.pop()).calls)
      if (!reach.has(c)) {
        reach.add(c);
        q.push(c);
      }
  walk('of_material');
  if (!ok || !edits.has(own.name)) return null;
  const body = B.body,
    at = /(?:let|var)\s+o\s*(?::\s*MkOut\s*)?(?:=\s*of_material\s*\(|;\s*let\s+chV\b)/.exec(body);
  if (!at || (body.match(/\bof_material\s*\(/g) || []).length !== 1) return null;
  const pre = body.slice(0, at.index),
    post = body.slice(at.index);
  if (
    !/x\.user\s*=/.test(pre) ||
    !/x\.role\s*=/.test(pre) ||
    /\bx\.(?:user|role)(?:\.\w+)?\s*=[^=]|\bx\s*=[^=]/.test(post)
  )
    return null;
  const sky = /if\s*\(\s*vis\.x\s*==\s*0u\s*\)\s*\{/.exec(pre);
  if (!sky) return null;
  const is = `((x.user.x >> 24u) == ${gate}u && !ofm_special(x))`;
  const put = (s, mine) => {
    let b = pre + `let skn_splitHalf = ${is}; if (${mine ? '!' : ''}skn_splitHalf) { discard; return; }\n  ` + post;
    if (mine) b = b.replace(sky[0], (t) => t + ' discard; return;');
    const k = s.lastIndexOf(body);
    return k < 0 ? null : s.slice(0, k) + b + s.slice(k + body.length);
  };
  const others = put(swap(src, F, [['skn_eval', STUB]]), false),
    skin = put(swap(src, F, edits), true);
  return others && skin ? [others, skin] : null;
}
/*                                                                                                */
export function splitResolve(gate, on) {
  const D = globalThis.GPUDevice?.prototype,
    P = globalThis.GPURenderPassEncoder?.prototype;
  if (!D || !P || globalThis[KEY]) return;
  const S = (globalThis[KEY] = { built: 0, failed: 0, skipped: 0, draws: 0 });
  const code = new WeakMap(),
    twin = new WeakMap(),
    cur = new WeakMap(),
    mine = new WeakSet();
  const set = P.setPipeline,
    draw = P.draw;
  const wrap = (make, later, now) => {
    const pair = (dev, d) => {
      const c = d?.fragment && code.get(d.fragment.module);
      if (!c || d.layout === 'auto' || d.vertex?.module !== d.fragment.module || !on(c)) return null;
      let h = null;
      try {
        h = halves(c, gate);
      } catch (e) {
        console.warn('skin: resolve not split: ' + e);
      }
      if (!h) {
        S.skipped++;
        return null;
      }
      return h.map((s, k) => {
        const module = make.call(dev, { code: s, label: k ? 'mesh materials skin' : 'mesh materials rest' });
        return { ...d, vertex: { ...d.vertex, module }, fragment: { ...d.fragment, module } };
      });
    };
    const W = {
      createShaderModule(d) {
        const m = make.call(this, d);
        if (d && typeof d.code === 'string' && d.code.includes('fn fpx_body(') && d.code.includes('fn skn_eval('))
          code.set(m, d.code);
        return m;
      },
      createRenderPipelineAsync(d) {
        const h = pair(this, d);
        if (!h) return later.call(this, d);
        return Promise.all(h.map((q) => later.call(this, q))).then(
          ([a, b]) => {
            twin.set(a, b);
            S.built++;
            return a;
          },
          (e) => {
            S.failed++;
            console.warn('skin: resolve kept whole: ' + String(e?.message || e).slice(0, 200));
            return later.call(this, d);
          },
        );
      },
      createRenderPipeline(d) {
        const h = pair(this, d);
        if (!h) return now.call(this, d);
        const a = now.call(this, h[0]);
        twin.set(a, now.call(this, h[1]));
        S.built++;
        return a;
      },
    };
    for (const k in W) mine.add(W[k]);
    return W;
  };
  Object.assign(D, wrap(D.createShaderModule, D.createRenderPipelineAsync, D.createRenderPipeline));
  const catchUp = (dev) => {
    if (!dev || !Object.hasOwn(dev, 'createRenderPipelineAsync') || mine.has(dev.createRenderPipelineAsync)) return;
    Object.assign(dev, wrap(dev.createShaderModule, dev.createRenderPipelineAsync, dev.createRenderPipeline));
  };
  for (const n of [
    'pushErrorScope',
    'createBuffer',
    'createBindGroupLayout',
    'createPipelineLayout',
    'createTexture',
  ]) {
    const f = D[n];
    if (typeof f === 'function')
      D[n] = function (...a) {
        catchUp(this);
        return f.apply(this, a);
      };
  }
  P.setPipeline = function (p) {
    const t = twin.get(p);
    if (t) cur.set(this, [p, t]);
    else cur.delete(this);
    return set.call(this, p);
  };
  P.draw = function (...a) {
    draw.apply(this, a);
    const t = cur.get(this);
    if (!t) return;
    set.call(this, t[1]);
    draw.apply(this, a);
    set.call(this, t[0]);
    S.draws++;
  };
}
