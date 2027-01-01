import './ahead.js';
import { AHEAD } from './ahead-data.js';
const G = globalThis;
const S = (G.__closeSplit = {
  on: true,
  active: false,
  built: 0,
  failed: 0,
  parts: [],
  why: [],
  ms: 0,
  zoom: 0,
  always: true,
});
function close(c, i, a = '{', b = '}') {
  let d = 0;
  for (; i < c.length; i++) {
    const ch = c[i];
    if (ch === a) d++;
    else if (ch === b && !--d) return i + 1;
  }
  return -1;
}
const strip = (c) => c.replace(/\/\/[^\n]*/g, '');
function funcs(c) {
  const F = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    const p = m.index + m[0].length - 1,
      q = close(c, p, '(', ')'),
      o = c.indexOf('{', q),
      e = close(c, o);
    if (q < 0 || e < 0) return null;
    F.set(m[1], {
      n: m[1],
      o,
      e,
      params: c
        .slice(p + 1, q - 1)
        .split(',')
        .map((s) => s.split(':').map((t) => t.trim())),
      ret: c.slice(q, o).replace(/->|\s/g, ''),
      body: c.slice(o + 1, e - 1),
    });
    re.lastIndex = e;
  }
  return F;
}
function apply(c, F, E) {
  const L = [...E].map(([n, t]) => [F.get(n), t]).sort((a, b) => b[0].o - a[0].o);
  for (const [f, t] of L) c = c.slice(0, f.o + 1) + t + c.slice(f.e - 1);
  return c;
}
const unp = (s) => {
  s = s.trim();
  while (s[0] === '(' && close(s, 0, '(', ')') === s.length) s = s.slice(1, -1).trim();
  return s;
};
/*                                                                                      */
function gateOf(cond, x = 'x') {
  const m = new RegExp(
    `^\\(\\s*${x}\\.user\\.x\\s*>>\\s*24u\\s*\\)\\s*==\\s*(\\d+)u(?:\\s*&&\\s*!\\s*ofm_special\\(\\s*${x}\\s*\\))?$`,
  ).exec(unp(cond));
  return m ? +m[1] : null;
}
/*                                                   */
function disp(body) {
  const b = body.trim();
  let m = /^return\s+([^;{}]+);$/.exec(b);
  if (m) return { rest: m[1].trim() };
  m = /^if\s*/.exec(b);
  if (!m) return null;
  const o = b.indexOf('{'),
    e = close(b, o);
  if (o < 0 || e < 0) return null;
  const r = /^\s*return\s+([^;{}]+);$/.exec(b.slice(e));
  if (!r) return null;
  return { cond: b.slice(m[0].length, o), then: b.slice(o + 1, e - 1).trim(), rest: r[1].trim() };
}
const callee = (s, a) => {
  const m = new RegExp(`^(\\w+)\\(\\s*${a}\\s*\\)$`).exec(s);
  return m && m[1];
};
const A3 = 'i\\s*,\\s*V\\s*,\\s*x',
  A4 = 'o\\s*,\\s*' + A3;
const sig = (f, t) => f && f.ret === 'MkOut' && f.params.map((p) => p.join(':')).join() === t;
const S3 = 'i:MkIn,V:vec3f,x:MkExtra',
  S4 = 'o:MkOut,' + S3;
/*                                                                               */
function finish(F, gate) {
  const E = new Map();
  let n = 'sf_finish';
  for (let k = 0; k < 12; k++) {
    const f = F.get(n);
    if (!sig(f, S4)) return null;
    const d = disp(f.body);
    if (!d) return null;
    if (d.cond !== undefined) {
      const g = gateOf(d.cond);
      if (g === null) {
        if (unp(d.cond) !== 'false') return null;
      } else if (g === gate) {
        const h = /^return\s+([^;{}]+);$/.exec(d.then);
        if (!h) return null;
        E.set(n, ` return ${h[1]}; `);
        return { E, hit: callee(h[1], A4) || h[1] };
      }
      E.set(n, ` return ${d.rest}; `);
    }
    if (d.rest === 'o') return { E, hit: null };
    n = callee(d.rest, A4);
    if (!n) return null;
  }
  return null;
}
/*                                                                                        */
function base(F, gate, target) {
  const E = new Map();
  let n = 'sf_base';
  for (let k = 0; k < 24; k++) {
    if (n === target) return E;
    const f = F.get(n);
    if (!sig(f, S3)) return null;
    const d = disp(f.body);
    if (d) {
      if (d.cond !== undefined) {
        const g = gateOf(d.cond);
        if (g === null) return null;
        if (g === gate) {
          const h = /^return\s+([^;{}]+);$/.exec(d.then);
          n = h && callee(h[1], A3);
          if (n !== target) return null;
          E.set(f.n, ` return ${h[1]}; `);
          continue;
        }
        E.set(f.n, ` return ${d.rest}; `);
      }
      n = callee(d.rest, A3);
      if (!n) return null;
      continue;
    }
    const b = f.body.replace(/if\s*\(?\s*false\s*\)?\s*\{[^{}]*\}/g, '');
    const calls = [...b.matchAll(/\b(\w+)\(\s*\w+\s*,\s*V\s*,\s*(\w+)\s*\)/g)].filter((m) => sig(F.get(m[1]), S3));
    if (calls.length !== 1) return null;
    const w = b
      .replace(
        /if\s*\(\s*\(x\.user\.x\s*&\s*63u\)\s*==\s*10u\s*\)\s*\{\s*y\.user\.x\s*=\s*\(x\.user\.x\s*&\s*0xFC03FFC0u\)\s*\|\s*3u;\s*\}/,
        '',
      )
      .replace(/lbg_x\.user\.x\s*=\s*x\.user\.x\s*&\s*0xFFFFFF7Fu;/, '');
    if (/\.user(\.x)?\s*[-+&|^]?=(?!=)/.test(w) || /\.role\s*=(?!=)/.test(w) || /[(,=]\s*&\s*\w/.test(w)) return null;
    const v = calls[0][2];
    if (
      v !== 'x' &&
      (!new RegExp(`var\\s+${v}\\s*(:\\s*MkExtra\\s*)?=\\s*x\\s*;`).test(w) ||
        new RegExp(`(?<![.\\w])${v}\\s*=(?!=)`, 'g').exec(
          w.replace(new RegExp(`var\\s+${v}\\s*(:\\s*MkExtra\\s*)?=`), ''),
        ))
    )
      return null;
    if (
      f.n === 'sf_base' &&
      !/if\s*\(?\s*true\s*\)?\s*\{\s*return\s+hb;\s*\}/.test(w) &&
      !/hxw\s*=\s*\(x\.user\.x\s*>>\s*24u\)\s*>=\s*8u\s*&&\s*\(x\.user\.x\s*>>\s*24u\)\s*<\s*11u/.test(w)
    )
      return null;
    n = calls[0][1];
  }
  return null;
}

function overwrites(F) {
  const f = F.get('glv_finish');
  if (!f || f.params[0]?.[1] !== 'MkOut') return false;
  const b0 = f.params[0][0];
  let b = f.body;
  const m = new RegExp(`var\\s+o\\s*=\\s*${b0}\\s*;\\s*o\\.emit\\s*=[^;]+;\\s*o\\.selfShadow\\s*=[^;]+;`).exec(b);
  if (!m) return false;
  b = b.replace(m[0], '');
  for (let k; (k = /\bif\s*\(?\s*false\s*\)?\s*\{/.exec(b));) {
    const o = k.index + k[0].length - 1,
      e = close(b, o);
    if (e < 0 || /^\s*else/.test(b.slice(e))) break;
    b = b.slice(0, k.index) + b.slice(e);
  }
  if (new RegExp(`(?<![.\\w])${b0}\\b`).test(b)) return false;
  const parts = b.split(/\breturn\b/);
  for (let i = 0; i < parts.length - 1; i++) {
    const p = i ? parts[i].slice(parts[i].indexOf(';') + 1) : parts[i];
    if (!/^\s*o\s*;/.test(parts[i + 1])) return false;
    const s = p.search(/(?<![.\w])o\.s\s*=\s*s\s*;/),
      c = p.search(/(?<![.\w])o\.occl\s*=/);
    if (s < 0 || c < 0) return false;
    if (/(?<![.\w])o\b/.test(p.slice(0, Math.min(s, c)))) return false;
    const pre = p.slice(0, Math.min(s, c));
    let d = 0;
    for (const ch of pre) d += ch === '{' ? 1 : ch === '}' ? -1 : 0;
    if (i < parts.length - 2) {
      if (/\}/.test(p.slice(Math.min(s, c)))) return false;
    } else if (
      d !== 0 &&
      !(
        d === 1 &&
        /if\b[^{}]*\{[^{}]*$/.test(pre) &&
        /^[^{}]*\}\s*else\s*\{[^{}]*o\.s\s*=\s*s\s*;[^{}]*o\.occl\s*=/.test(p.slice(Math.min(s, c)))
      )
    )
      return false;
  }
  return true;
}
/*                                                                   */
function leaks(c, F, top) {
  const priv = [...c.matchAll(/var\s*<\s*private\s*>\s*(\w+)/g)].map((m) => m[1]);
  if (!priv.length) return false;
  const refs = new Map();
  for (const [n, f] of F) refs.set(n, new Set(f.body.match(/(?<![.\w])[A-Za-z_]\w*/g) || []));
  const reach = (n, stop, keep) => {
    const seen = new Set(),
      out = new Set(),
      q = [n];
    while (q.length) {
      const k = q.pop();
      if (seen.has(k) || k === stop || !refs.has(k)) continue;
      seen.add(k);
      keep?.push(F.get(k).body);
      for (const r of refs.get(k)) {
        out.add(r);
        if (refs.has(r)) q.push(r);
      }
    }
    return out;
  };
  const W = [],
    A = reach('sf_base', null, W),
    B = reach('fpx_body', top),
    C = reach('glv_finish');
  return priv.some(
    (v) =>
      A.has(v) &&
      (B.has(v) || C.has(v)) &&
      !/^lodc_|^lkm_/.test(v) &&
      ((re) => W.some((b) => re.test(b)))(
        new RegExp(`(?<![.\\w])${v}(\\.\\w+|\\[[^\\]]*\\])*\\s*([-+*/&|^]?=(?!=)|\\+\\+|--)`),
      ),
  );
}
const TEST = /let lkm_half = [^;]*; if \(([^{]*)\) \{ discard; return; \}/;
const SKY = /if\s*\(\s*vis\.x\s*==\s*0u\s*\)\s*\{/;
/*
 */
function noCloth(c, F, B, top) {
  const gr = F.get('gr_eval'),
    b = B.body;
  const callers = (n) => {
    const re = new RegExp(`(?<![.\\w])${n}\\s*\\(`, 'g');
    const o = [];
    for (const f of F.values()) {
      const k = (f.body.match(re) || []).length;
      if (k) o.push([f, k]);
    }
    return o;
  };
  const once = (n) => {
    const o = callers(n);
    return o.length === 1 && o[0][1] === 1 ? o[0][0] : null;
  };
  const same = (re, n = 2) => {
    const m = b.match(re) || [];
    return m.length === n && new Set(m.map((v) => v.replace(/\s/g, ''))).size === 1;
  };
  if (
    !same(/\bx\.user\s*=[^;]*;/g) ||
    !same(/\bx\.role\s*=[^;]*;/g) ||
    !same(/\blet\s+p3\s*=[^;]*;/g) ||
    !same(/\blet\s+p1\s*=[^;]*;/g) ||
    !same(/\blet\s+A\s*=[^;]*;/g, 1)
  )
    return null;
  if (
    /\bx\.(user|role)\.\w+\s*[-+*/&|^]?=[^=]|(?<![.\w])x\s*=[^=]|&\s*x\b|\bp[13]\s*=[^=]/.test(
      b.replace(/\blet\s+p[13]\s*=/g, ''),
    ) ||
    once(top.n) !== B ||
    !new RegExp(`\\b${top.n}\\([^;]*,\\s*x\\s*\\)`).test(b)
  )
    return null;
  for (let n = 'gr_eval', k = 0; n !== top.n; k++) {
    const f = once(n);
    if (!f || k > 24) return null;
    const w = f.body
      .replace(/if\s*\(?\s*false\s*\)?\s*\{[^{}]*\}/g, '')
      .replace(
        /if\s*\(\s*\(x\.user\.x\s*&\s*63u\)\s*==\s*10u\s*\)\s*\{\s*y\.user\.x\s*=\s*\(x\.user\.x\s*&\s*0xFC03FFC0u\)\s*\|\s*3u;\s*\}/,
        '',
      )
      .replace(/lbg_x\.user\.x\s*=\s*x\.user\.x\s*&\s*0xFFFFFF7Fu;/, '');
    if (/\.user(\.\w+)?\s*[-+*/&|^]?=[^=]|\.role\s*=[^=]/.test(w)) return null;
    n = f.n;
  }
  const fixed = (t, decl) =>
    (t.match(/(?<![.\w])(?:let|var|const)\s+kind\b/g) || []).length === decl &&
    !/(?<![.\w])kind\s*([-+*/%&|^]|<<|>>)?=[^=]|(?<![.\w])kind\s*(\+\+|--)|(?<!&)&\s*kind\b/.test(
      t.replace(/let\s+kind\s*=/, ''),
    );
  if (!fixed(gr.body, 1) || !/^\s*let\s+u\s*=\s*x\.user\.x\s*;\s*let\s+kind\s*=\s*u\s*&\s*63u\s*;/.test(gr.body))
    return null;
  const settle = (t) =>
    t
      .replace(/(?<![.\w])kind\s*(==|!=)\s*2u\b/g, (m, o) => (o === '==' ? 'false' : 'true'))
      .replace(/(?<![.\w])2u\s*(==|!=)\s*kind\b/g, (m, o) => (o === '==' ? 'false' : 'true'));
  const E = new Map([['gr_eval', settle(gr.body)]]);
  for (const m of gr.body.matchAll(/(?<![.\w])(\w+)\s*\(([^()]*)\)/g)) {
    const f = F.get(m[1]);
    if (!f) continue;
    const a = m[2].split(',').map((v) => v.trim()),
      i = f.params.findIndex((p) => p[0] === 'kind' && p[1] === 'u32');
    if (i < 0 || a.length !== f.params.length || a[i] !== 'kind' || once(f.n) !== gr || !fixed(f.body, 0)) continue;
    const t = settle(f.body);
    if (t !== f.body) E.set(f.n, t);
  }
  return E;
}
/*                                                     */
export function plan(src) {
  if (typeof src !== 'string' || !src.includes('lkm_half') || src.includes('cls_')) return null;
  if (!src.includes('fn gr_eval(') && !src.includes('fn glv_finish(')) return null;
  const c = strip(src);
  if (/\b(dpdx|dpdy|fwidth|textureSample)\s*\(/.test(c)) return null;
  const F = funcs(c);
  if (!F) return null;
  const B = F.get('fpx_body');
  if (!B) return null;
  const t = TEST.exec(B.body);
  if (!t || /^!\s*lkm_half/.test(t[1]) || !SKY.test(B.body)) return null;
  const top = [...F.values()].find(
    (f) => sig(f, S3) && /^\s*(let|var)\s+o\s*=\s*sf_base\(\s*i\s*,\s*V\s*,\s*x\s*\)\s*;/.test(f.body),
  );
  if (!top) return null;
  const tm =
    /^\s*(?:let|var)\s+o\s*=\s*sf_base\(\s*i\s*,\s*V\s*,\s*x\s*\)\s*;\s*(?:if\s*\(?\s*(false|ofm_special\(\s*x\s*\))\s*\)?\s*\{\s*return\s+o\s*;\s*\}\s*)?return\s+sf_finish\(\s*o\s*,\s*i\s*,\s*V\s*,\s*x\s*\)\s*;\s*$/.exec(
      top.body,
    );
  if (!tm) {
    S.why.push('top');
    return null;
  }
  const plain = tm[1] && tm[1] !== 'false' ? ' && !ofm_special(x)' : '';
  const body = (cond, mine) => {
    let b = B.body.replace(t[0], () =>
      t[0].replace(`if (${t[1]})`, () => `if (${t[1]} || ${mine ? '!' : ''}(${cond}))`),
    );
    if (mine) {
      const k = SKY.exec(b),
        o = k.index + k[0].length - 1;
      b = b.slice(0, o + 1) + ' discard; return; }' + b.slice(close(b, o));
    }
    return b + ' let cls_ = 0;';
  };
  const out = [],
    taken = [],
    R = new Map();
  const gr = F.get('gr_eval'),
    K = /let\s+kind\s*=\s*u\s*&\s*63u\s*;/;
  if (gr && K.test(gr.body) && /let\s+u\s*=\s*x\.user\.x\s*;/.test(gr.body) && F.has('ofm_special')) {
    const E = base(F, 47, 'gr_eval'),
      fin = finish(F, 47);
    if (E && fin && !fin.hit) {
      const cond = '((x.user.x >> 24u) == 47u && (x.user.x & 63u) == 2u && !ofm_special(x))';
      for (const [k, v] of fin.E) E.set(k, v);
      E.set('gr_eval', gr.body.replace(K, 'let kind = 2u;'));
      E.set('fpx_body', body(cond, true));
      out.push({ name: 'cloth', code: apply(c, F, E) });
      taken.push(cond);
      try {
        const N = noCloth(c, F, B, top);
        if (N) for (const [k, v] of N) R.set(k, v);
      } catch {}
    } else S.why.push('gear chain');
  }
  if (F.has('glv_finish')) {
    const fin = finish(F, 109);
    if (fin && fin.hit === 'glv_finish' && overwrites(F) && !leaks(c, F, top.n)) {
      const cond = `((x.user.x >> 24u) == 109u${plain})`;
      out.push({
        name: 'gloves',
        code: apply(
          c,
          F,
          new Map([
            [top.n, ' var cls_o: MkOut; return glv_finish(cls_o, i, V, x); '],
            ['fpx_body', body(cond, true)],
          ]),
        ),
      });
      taken.push(cond);
      for (const [n, f] of F) {
        const d = sig(f, S4) && disp(f.body);
        if (d && d.cond !== undefined && gateOf(d.cond) === 109) R.set(n, ` return ${d.rest}; `);
      }
      if (
        /^\s*lkm_half\s*\|\|\s*!\(\(\(\(x\.user\.x >> 24u\) == 109u \|\| \(x\.user\.x >> 24u\) == 111u\)\)\)$/.test(
          t[1],
        )
      ) {
        const E = base(F, 111, 'fab_eval'),
          f2 = finish(F, 111);
        if (E && f2 && !f2.hit) {
          for (const [k, v] of E) R.set(k, v);
          for (const [k, v] of f2.E) R.set(k, v);
        }
      } else if (t[1].trim() === 'lkm_half' && F.has('fab_eval')) {
        const E = base(F, 111, 'fab_eval'),
          f2 = finish(F, 111);
        if (E && f2 && !f2.hit) {
          const fc = '((x.user.x >> 24u) == 111u)';
          for (const [k, v] of f2.E) E.set(k, v);
          E.set('fpx_body', body(fc, true));
          out.push({ name: 'fabric', code: apply(c, F, E) });
          taken.push(fc);
          for (const [n, f] of F) {
            const d = sig(f, S3) && disp(f.body);
            if (d && d.cond !== undefined && gateOf(d.cond) === 111) R.set(n, ` return ${d.rest}; `);
          }
        }
      }
    } else S.why.push('glove chain');
  }
  if (!out.length) return null;
  R.set('fpx_body', body(taken.join(' || '), false));
  return [{ name: 'rest', code: apply(c, F, R) }, ...out];
}
/*                                                            */
export function closeAttach() {
  if (!S.built && !S.why.length) S.why.push(off() ? 'off' : 'no recorded resolve parts');
}
S.ready = () => Promise.resolve();
const off = () => !!(true || G.__aheadRecord || G.__recordPipes || G.__closeSplitOff || G.__cfg?.closeSplit === false);
const TAG = /let cls_ = (\d+);/;
function unpack(C, upto) {
  const lines = [];
  return C.mods.slice(0, upto + 1).map((m) => {
    const L = [];
    for (const r of m) {
      if (typeof r === 'string') {
        for (const l of r.split('\n')) L.push(l);
      } else {
        const src = lines[r[0]];
        for (let i = 0; i < r[2]; i++) L.push(src[r[1] + i]);
      }
    }
    lines.push(L);
    return L.join('\n');
  });
}
/*                                                                                                     */
function blank(src) {
  const o = /struct\s+fpx_O\s*\{[^}]*\}/.exec(src),
    v = /@vertex\s+fn\s+fpx_vs[^{]*\{[^}]*\}/.exec(src);
  return o && v
    ? `${o[0]}\n${v[0]}\n@fragment fn fpx_fs(@builtin(position) p: vec4f) -> fpx_O { discard; var o: fpx_O; return o; }\n`
    : null;
}
function install() {
  const D = G.GPUDevice?.prototype,
    C = AHEAD;
  if (!D || !G.__l1pipe || !C?.keys || !Array.isArray(C.pipes) || !Array.isArray(C.mods) || off()) return;
  const jobs = C.pipes.filter((p) => p[0].startsWith('Render') && Array.isArray(p[5]?.parts));
  if (!jobs.length) return;
  const mods = unpack(C, Math.max(...jobs.flatMap((p) => p[5].parts.map((s) => s.m))));
  const slots = [],
    add = (code, slot) => {
      const c = code.replace('let cls_ = 0;', `let cls_ = ${slots.length};`);
      slots.push({ ...slot, code: c });
      C.mods.push([c]);
      return C.mods.length - 1;
    };
  const t0 = performance.now(),
    edits = [];
  for (const p of jobs) {
    const X = p[5],
      out = [];
    let hit = false;
    for (const s of X.parts) {
      let L = null;
      try {
        L = plan(mods[s.m]);
      } catch (e) {
        S.why.push(String(e?.message || e));
      }
      const none = L && blank(mods[s.m]);
      if (!none) {
        out.push(s);
        continue;
      }
      hit = true;
      const g = { src: mods[s.m], none, slots: [], round: null };
      L.forEach((q, k) => {
        const slot = { g, k, name: q.name };
        g.slots.push(slot);
        const m = add(q.code, slot);
        out.push(k ? { m, name: s.name + ':' + q.name } : { ...s, m });
      });
    }
    if (hit) edits.push([X, out]);
  }
  S.ms += Math.round(performance.now() - t0);
  if (!edits.length) return;
  const A = G[Symbol.for('of.ahead')],
    H = A?.on && A.raw?.createShaderModule ? A.raw : D;
  const make = H.createShaderModule,
    later = H.createRenderPipelineAsync,
    tag = new WeakMap();
  H.createShaderModule = function (d) {
    const m = make.call(this, d);
    if (d && typeof d.code === 'string' && d.code.length > 20000) {
      const t = TAG.exec(d.code);
      if (t && slots[+t[1]]) tag.set(m, slots[+t[1]]);
    }
    return m;
  };
  const with_ = (dev, d, code, label) => {
    const module = make.call(dev, { code, label });
    return { ...d, vertex: { ...d.vertex, module }, fragment: { ...d.fragment, module } };
  };
  const build = (dev, d) => {
    try {
      return Promise.resolve(later.call(dev, d));
    } catch (e) {
      return Promise.reject(e);
    }
  };
  const open = (g, dev) => {
    const o = { dev, ds: [], ps: [] };
    o.all = new Promise((r) => {
      o.go = r;
    }).then(() => {
      if (g.open === o) g.open = null;
      const d = o.ds.find(Boolean);
      return Promise.all(g.slots.map((s, k) => o.ps[k] || build(dev, with_(dev, d, s.code, 'ahead')))).then(
        (l) => {
          S.built += l.length;
          S.parts.push(...g.slots.map((s) => s.name));
          S.active = true;
          return l;
        },
        async (e) => {
          S.failed++;
          S.why.push(String(e?.message || e).slice(0, 200));
          const none = await build(dev, with_(dev, d, g.none, 'close spare'));
          const first = build(dev, with_(dev, d, g.src, 'ahead'));
          first.catch(() => {});
          return [first, ...g.slots.slice(1).map(() => none)];
        },
      );
    });
    Promise.resolve().then(o.go);
    return o;
  };
  H.createRenderPipelineAsync = function (d) {
    const s = d?.fragment && tag.get(d.fragment.module);
    if (!s) return later.call(this, d);
    const g = s.g;
    if (!g.open || g.open.dev !== this || g.open.ds[s.k]) g.open = open(g, this);
    const o = g.open;
    o.ds[s.k] = d;
    o.ps[s.k] = build(this, d);
    o.ps[s.k].catch(() => {});
    if (g.slots.every((_, k) => o.ds[k])) {
      g.open = null;
      o.go();
    }
    return o.all.then((l) => l[s.k]);
  };
  for (const [X, out] of edits) X.parts = out;
}
try {
  install();
} catch (e) {
  S.why.push(String(e));
}
