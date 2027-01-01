import { reads, needed, zero } from './trim.js';
import { blank, close, funcs, splitArgs, parse, emit, slice, clone, text, walk, prune, effects } from './wgsl.js';

const S = (t) => parse(t);
const need = (v, w) => {
  if (!v) throw new Error('anchor missing: ' + w);
  return v;
};
const word = (v) => new RegExp(`(?<![.\\w])${v}\\b`);
const V4U = 'array\\s*<\\s*vec4(?:u|<\\s*u32\\s*>)\\s*>';
const binding = (C, g, b, mode) => {
  const at = `(?:@group\\(\\s*${g}u?\\s*\\)\\s*@binding\\(\\s*${b}u?\\s*\\)|@binding\\(\\s*${b}u?\\s*\\)\\s*@group\\(\\s*${g}u?\\s*\\))`;
  return new RegExp(`${at}\\s*var\\s*<\\s*storage\\s*${mode}\\s*>\\s*(\\w+)\\s*:\\s*${V4U}\\s*;`).exec(C);
};
const DECL = '(?:let|var)\\s+(\\w+)\\s*(?::\\s*[\\w<>\\s]+?)?\\s*=\\s*';
const writesTo = (v) =>
  new RegExp(`(^|[;{\\s(])${v}(\\s*\\.\\s*[xyzwrgba]+|\\s*\\[[^\\]]*\\])?\\s*[-+*/]?=(?!=)|(?<!&)&\\s*${v}\\b`);

const callOf = (t) => {
  const m = /^(\w+)\s*\(/.exec(t);
  if (!m) return null;
  const o = m[0].length - 1;
  return close(t, o, '(', ')') === t.length ? [m[1], t.slice(o + 1, -1)] : null;
};

const jumps = (L, inner) =>
  L.some((n) =>
    n.k === 's'
      ? /^return\b/.test(n.t) || (!inner && /^(break|continue)$/.test(n.t))
      : n.k === 'o'
        ? /\breturn\b/.test(n.t) || (!inner && /\bcontinue\b/.test(n.t) && /^switch/.test(n.t))
        : n.arms
          ? n.arms.some((a) => jumps(a.body, inner))
          : jumps(n.body, inner || n.k !== 'b'),
  );

const V3 = /^vec3(f|<f32>)$/;

const fieldsOf = (C, n) => {
  const body = n && /^\w+$/.test(n) ? new RegExp(`struct\\s+${n}\\s*\\{([^}]*)\\}`).exec(C)?.[1] : null;
  return body
    ? [...body.matchAll(/(\w+)\s*:\s*([\w<>\s,]+?)\s*(?:,(?![^<]*>)|$)/g)].map((m) => [m[1], m[2].replace(/\s/g, '')])
    : null;
};

function litOf(C, n) {
  const fs = fieldsOf(C, n);
  if (!fs) return null;
  const cs = fs.filter((f) => V3.test(f[1])),
    as = fs.filter((f) => f[1] === 'f32');
  const c =
    cs.find((f) => /^(c|col|color|colour|rgb|light|rad|radiance|lo|out)$/i.test(f[0])) ||
    (cs.length === 1 ? cs[0] : null);
  const a = as.find((f) => /^(amb|a|ambient|ambK|ambFrac|share)$/i.test(f[0])) || (as.length === 1 ? as[0] : null);
  return c && a ? [c[0], a[0]] : null;
}
const callsIn = (t, F) => [...t.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)].map((m) => F.get(m[1])).filter(Boolean);

function shaderIn(C, F, out) {
  let best = null;
  for (const m of F.values()) {
    if (m.entry !== 'compute' || !word(out).test(m.body)) continue;
    let L;
    try {
      L = parse(m.body);
    } catch {
      continue;
    }
    for (const n of L) {
      if (n.k !== 'for') continue;
      const T = text(n);
      if (!word(out).test(T) || !/pack2x16float/.test(T)) continue;
      for (const f of callsIn(T, F))
        if (
          !f.entry &&
          (f.args.length >= 3 || f.args.some((a) => (fieldsOf(C, a[1])?.length || 0) >= 2)) &&
          litOf(C, f.ret) &&
          (!best || f.args.length > best.args.length)
        )
          best = f;
    }
  }
  return best;
}

function hoist(B, io, isOut) {
  const iC = B.findIndex((n, k) => k >= io && isOut(n) && /pack2x16float/.test(n.t));
  if (iC < 0) return false;
  const iA = B.findIndex((n, k) => k > iC && isOut(n));
  if (iA < 0) return false;
  const parts = (n) => {
    const m = /^([\s\S]*?=\s*)(vec4(?:u|<\s*u32\s*>))\s*\(([\s\S]*)\)$/.exec(n.t);
    return m && [m[1] + m[2], splitArgs(m[3])];
  };
  const packed = (e) => {
    const c = e && callOf(e);
    return c && c[0] === 'pack2x16float' ? c[1].trim() : null;
  };
  const w0 = parts(B[iC]),
    w1 = parts(B[iA]);
  if (!w0 || !w1 || w0[1].length !== 2 || w1[1].length !== 4) return false;
  const rg = packed(w0[1][1]),
    ba = packed(w1[1][0]);
  if (!rg || !ba) return false;
  const v2 = callOf(ba),
    ab = v2 && /^vec2f?$/.test(v2[0]) ? splitArgs(v2[1]) : null;
  if (!ab || ab.length !== 2) return false;
  const id = /^\w+$/,
    tight = (e) => e.replace(/\s+/g, '');
  const tail = (e, re) => {
    const m = re.exec(e);
    if (!m) return null;
    let x = e.slice(0, m.index).trim();
    while (x[0] === '(' && close(x, 0, '(', ')') === x.length) x = x.slice(1, -1).trim();
    return x;
  };
  let c = tail(rg, /\.\s*(?:rg|xy)$/),
    c2 = tail(ab[0], /\.\s*[bz]$/);
  if (!c || !c2) {
    const f = callOf(rg),
      g = callOf(ab[0]);
    if (!f || !g || f[0] !== g[0] || !/^(max|min|clamp|saturate)$/.test(f[0])) return false;
    const fa = splitArgs(f[1]),
      ga = splitArgs(g[1]);
    if (fa.length !== ga.length) return false;
    c = tail(fa[0], /\.\s*(?:rg|xy)$/);
    c2 = tail(ga[0], /\.\s*[bz]$/);
    if (!c || !c2) return false;
    const lim = fa.slice(1).map((x, k) => {
      const q = callOf(x),
        y = q && /^vec2f?$/.test(q[0]) ? splitArgs(q[1]) : [x];
      return y.length === 1 && tight(y[0]) === tight(ga[k + 1]) && /^[-\d.e]+f?$/.test(tight(y[0]))
        ? `vec3f(${y[0]})`
        : null;
    });
    if (lim.includes(null)) return false;
    c = c2 = `${f[0]}(${[c, ...lim].join(', ')})`;
    if (tight(tail(fa[0], /\.\s*(?:rg|xy)$/)) !== tight(tail(ga[0], /\.\s*[bz]$/))) return false;
  }
  if (tight(c) !== tight(c2)) return false;
  if (id.test(c)) return false;
  if (iC !== io || B.slice(io, iA).some((n) => !isOut(n))) return false;
  const pre = [];
  const cn = 'heldCol';
  pre.push({ k: 's', t: `var ${cn} = ${c}` });
  if (/\bheldCol\b/.test(emit(B))) return false;
  w0[1][1] = `pack2x16float(${cn}.rg)`;
  w1[1][0] = `pack2x16float(vec2f(${cn}.b, ${ab[1]}))`;
  B[iC].t = `${w0[0]}(${w0[1].join(', ')})`;
  B[iA].t = `${w1[0]}(${w1[1].join(', ')})`;
  B.splice(io, 0, ...pre);
  return true;
}

function written(B, io, isOut) {
  const iC = B.findIndex((n, k) => k >= io && isOut(n) && /pack2x16float/.test(n.t));
  if (iC < 0) return null;
  const iA = B.findIndex((n, k) => k > iC && isOut(n));
  if (iA < 0) return null;
  const parts = (n) => {
    const m = /^([\s\S]*?=\s*)(vec4(?:u|<\s*u32\s*>))\s*\(([\s\S]*)\)$/.exec(n.t);
    return m && [m[1] + m[2], splitArgs(m[3])];
  };
  const packed = (e) => {
    const c = e && callOf(e);
    return c && c[0] === 'pack2x16float' ? c[1].trim() : null;
  };
  const w0 = parts(B[iC]),
    w1 = parts(B[iA]);
  if (!w0 || !w1 || w0[1].length !== 2 || w1[1].length !== 4) return null;
  const rg = packed(w0[1][1]),
    ba = packed(w1[1][0]);
  if (!rg || !ba) return null;
  const v2 = callOf(ba),
    ab = v2 && /^vec2f?$/.test(v2[0]) ? splitArgs(v2[1]) : null;
  if (!ab || ab.length !== 2) return null;
  const tight = (e) => e.replace(/\s+/g, '');
  const tail = (e, re) => {
    const m = re.exec(e);
    if (!m) return null;
    let x = e.slice(0, m.index).trim();
    while (x[0] === '(' && close(x, 0, '(', ')') === x.length) x = x.slice(1, -1).trim();
    return x;
  };
  let c = tail(rg, /\.\s*(?:rg|xy)$/),
    c2 = tail(ab[0], /\.\s*[bz]$/);
  if (!c) {
    const q = callOf(rg),
      p = q && /^vec2f?$/.test(q[0]) ? splitArgs(q[1]) : null;
    if (p?.length === 2) {
      c = tail(p[0], /\.\s*[rx]$/);
      if (c !== tail(p[1], /\.\s*[gy]$/)) c = null;
    }
  }
  if (!c || !c2 || tight(c) !== tight(c2)) return null;
  if (B.slice(io, iA).some((n) => !isOut(n))) return null;
  const put = (cn, an) => {
    w0[1][1] = `pack2x16float(${cn}.rg)`;
    w1[1][0] = `pack2x16float(vec2f(${cn}.b, ${an}))`;
    B[iC].t = `${w0[0]}(${w0[1].join(', ')})`;
    B[iA].t = `${w1[0]}(${w1[1].join(', ')})`;
  };
  return { c, a: ab[1].trim(), put };
}

export function inspect(code, loose) {
  if (loose) return inspectAs(code, true);
  try {
    return inspectAs(code, false);
  } catch (e) {
    if (!/shadeFur|Lit\b|shading loop|colour write|ambient write|output write/.test(e?.message || '')) throw e;
    try {
      return inspectAs(code, true);
    } catch {
      throw e;
    }
  }
}
function inspectAs(code, loose) {
  const C = blank(code),
    F = funcs(C);
  const bind = need(binding(C, 3, 5, '(?:,\\s*read\\s*)?'), 'job binding');
  const out = need(binding(C, 3, 6, ',\\s*read_write'), 'output binding')[1];
  const family = (sh) => {
    const shaders = new Set([sh.name]);
    for (let k = 0; k < 4; k++)
      for (const f of F.values())
        if (
          !f.entry &&
          f.ret === sh.ret &&
          !shaders.has(f.name) &&
          [...shaders].some((n) => new RegExp(`(?<![.\\w])${n}\\s*\\(`).test(f.body))
        )
          shaders.add(f.name);
    return shaders;
  };
  const reOf = (S) => new RegExp(`(?<![.\\w])(?:${[...S].join('|')})\\s*\\(`);
  let sh = loose ? null : F.get('shadeFur'),
    shaders = sh ? family(sh) : null,
    CALL = sh ? reOf(shaders) : null,
    other = false;
  let mains = sh ? [...F.values()].filter((f) => f.entry === 'compute' && CALL.test(f.body)) : [];
  if (loose) {
    mains = [...F.values()].filter(
      (f) => f.entry === 'compute' && word(out).test(f.body) && /pack2x16float/.test(f.body),
    );
    other = true;
  } else if (!mains.length) {
    sh = need(shaderIn(C, F, out), 'shadeFur');
    other = true;
    shaders = family(sh);
    CALL = reOf(shaders);
    mains = [...F.values()].filter((f) => f.entry === 'compute' && CALL.test(f.body));
  }
  const main = need(mains.length === 1 && mains[0], 'entry point');
  need(/@workgroup_size\(\s*64u?\s*(,\s*1u?\s*){0,2}\)/.test(main.head), 'workgroup size');
  const wg = need(/@builtin\(workgroup_id\)\s*(\w+)/.exec(main.head), 'workgroup id')[1];
  const li = need(/@builtin\(local_invocation_index\)\s*(\w+)/.exec(main.head), 'lane id')[1];
  need(main.args.length === 2, 'entry arguments');
  let lit = loose ? ['c', 'amb'] : need(litOf(C, sh.ret), 'Lit');
  const lit0 = loose
    ? [null, 'c', 'amb']
    : new RegExp(
        `struct\\s+${sh.ret}\\s*\\{\\s*(\\w+)\\s*:\\s*vec3(?:f|<\\s*f32\\s*>)\\s*,\\s*(\\w+)\\s*:\\s*f32\\s*,?\\s*\\}`,
      ).exec(C);
  const litMake = lit0 ? null : true;
  lit = lit0 || [null, ...lit];
  let L = parse(main.body);
  const find = (A, re, w) => {
    const i = A.findIndex((n) => n.k === 's' && re.test(n.t));
    need(i >= 0, w);
    return [i, re.exec(A[i].t)];
  };
  const J2 = `${wg}\\.x\\s*\\*\\s*2u?`;
  let [i0, m0] = find(
    L,
    new RegExp(`^(?:let|var)\\s+(\\w+)\\s*(?::[^=]*)?=\\s*${bind[1]}\\[\\s*${J2}\\s*\\]$`),
    'job read',
  );
  let [i1, m1] = find(
    L,
    new RegExp(
      `^(?:let|var)\\s+(\\w+)\\s*(?::[^=]*)?=\\s*bitcast\\s*<\\s*vec4(?:f|<\\s*f32\\s*>)\\s*>\\(\\s*${bind[1]}\\[\\s*${J2}\\s*\\+\\s*1u?\\s*\\]\\s*\\)$`,
    ),
    'job read 2',
  );
  if (i0 !== 0 || i1 !== 1) {
    const ahead = emit(L.filter((_, k) => k < Math.max(i0, i1) && k !== i0 && k !== i1));
    need(![m0[1], m1[1], bind[1]].some((v) => word(v).test(ahead)), 'job reads first');
    L = [L[i0], L[i1], ...L.filter((_, k) => k !== i0 && k !== i1)];
    i0 = 0;
    i1 = 1;
  }
  const flagged =
    new RegExp(`\\(${m0[1]}\\.x & 0x80000000u\\) != 0u`).test(main.body) &&
    new RegExp(
      `jobs\\[min\\(\\(${m0[1]}\\.x & 0x7fffffffu\\) \\+ \\(${li} >> 1u\\), arrayLength\\(&${bind[1]}\\) - 1u\\)\\]`,
    ).test(main.body);
  const [, ms] = find(
    L,
    flagged
      ? /^let\s+(s)\s*=\s*spdrawI$/
      : new RegExp(
          `^(?:let|var)\\s+(\\w+)\\s*(?::\\s*u32\\s*)?=\\s*(?:${m0[1]}\\.x\\s*\\+\\s*${li}|${li}\\s*\\+\\s*${m0[1]}\\.x)$`,
        ),
    'strand index',
  );
  const iL =
    need(
      L.findIndex(
        (n) => n.k === 'for' && (loose ? /pack2x16float/.test(text(n)) && word(out).test(text(n)) : CALL.test(text(n))),
      ) + 1,
      'shading loop',
    ) - 1;
  const loop = L[iL],
    lh = need(
      /^var\s+(\w+)\s*(?::\s*u32\s*)?=\s*0u?\s*;\s*\1\s*<\s*(\w+)\s*;\s*\1\s*(?:\+\+|\+=\s*1u?|=\s*\1\s*\+\s*1u?)$/.exec(
        loop.h.trim(),
      ),
      'loop head',
    );
  const B = loop.body;
  const dre = new RegExp(`^${DECL}(\\w+\\s*\\([\\s\\S]*\\))$`);
  let ic = loose
    ? -1
    : B.findIndex((n) => {
        const m = n.k === 's' && CALL.test(n.t) && dre.exec(n.t),
          c = m && callOf(m[2]);
        return !!c && F.get(c[0])?.ret === sh.ret;
      });
  let mc,
    call,
    cf,
    span = 0;
  const isOut = (n) => n.k === 's' && new RegExp(`^${out}\\s*\\[`).test(n.t);
  if (loose) {
    const w = written(B, need(B.findIndex(isOut) + 1, 'output write') - 1, isOut);
    need(w, 'colour write');
    const io0 = B.findIndex(isOut),
      declAt = (v) =>
        /^\w+$/.test(v) ? B.findIndex((n) => n.k === 's' && new RegExp(`^(?:let|var)\\s+${v}\\b`).test(n.t)) : -1;
    need(!/\bheld(Col|Amb)\b/.test(emit(B)), 'free names');
    let cn = w.c,
      an = w.a;
    const pre = [];
    if (declAt(cn) < 0) {
      pre.push({ k: 's', t: `var heldCol = ${cn}` });
      cn = 'heldCol';
    }
    if (declAt(an) < 0) {
      pre.push({ k: 's', t: `var heldAmb = f32(${an})` });
      an = 'heldAmb';
    }
    if (pre.length) {
      w.put(cn, an);
      B.splice(io0, 0, ...pre);
    }
    const top = Math.min(declAt(cn), declAt(an)),
      { E: E0 } = effects(C, F);
    const snowW = (n) => {
      const T = text(n);
      return writesTo('gSnow').test(T) || callsIn(T, F).some((g) => E0.get(g.name)?.wr.has('gSnow'));
    };
    let from = 0;
    for (let k = 0; k < top; k++) if (snowW(B[k])) from = k + 1;
    const feeds = new Set(),
      idsIn = (t) => t.match(/(?<![\w.])[A-Za-z_]\w*/g) || [];
    const wc = writesTo(cn),
      wa = writesTo(an);
    for (let k = top; k < B.length; k++) {
      const T = text(B[k]);
      if (wc.test(T) || wa.test(T) || k === declAt(cn) || k === declAt(an)) idsIn(T).forEach((v) => feeds.add(v));
    }
    ic = top;
    for (let k = top - 1; k >= from; k--) {
      const n = B[k],
        d = n.k === 's' && /^(?:let|var)\s+(\w+)/.exec(n.t)?.[1];
      const hit = d ? feeds.has(d) : [...feeds].some((v) => writesTo(v).test(text(n)));
      if (hit) {
        ic = k;
        idsIn(text(n)).forEach((v) => feeds.add(v));
      }
    }
    const it0 = B.findIndex((n) => n.k === 's' && /^(?:let|var)\s+t\s*(?::\s*f32\s*)?=/.test(n.t));
    if (it0 >= ic) ic = Math.min(it0 + 1, top);
    const fs = callsIn(emit(B.slice(ic, B.findIndex(isOut))), F)
      .filter((g) => !g.entry)
      .sort((x, y) => y.body.length - x.body.length);
    cf = fs[0] || { name: '', args: [] };
    sh = cf;
    call = [cf.name, ''];
    mc = [null, 'heldLit', ''];
    span = -1;
  } else if (ic >= 0) {
    mc = dre.exec(B[ic].t);
    call = callOf(mc[2]);
    cf = F.get(call[0]);
    need(splitArgs(call[1]).length === cf.args.length, 'shadeFur arguments');
  } else {
    const k = B.findIndex((n) => CALL.test(text(n)));
    need(k >= 0, 'shadeFur call');
    const d = new RegExp(`^${DECL}([\\s\\S]*)$`),
      n = B[k];
    let m = n.k === 's' && d.exec(n.t),
      v = m ? m[1] : null;
    if (m) ic = k;
    else {
      const as = [];
      walk([n], (q) => {
        const a = q.k === 's' && /^(\w+)\s*=(?!=)([\s\S]*)$/.exec(q.t);
        if (a && CALL.test(a[2])) as.push(a[1]);
      });
      v = need(as[0], 'shadeFur call');
      for (let j = k - 1; j >= 0 && j >= k - 6; j--)
        if (B[j].k === 's' && new RegExp(`^var\\s+${v}\\b`).test(B[j].t)) {
          ic = j;
          break;
        }
      need(ic >= 0, 'shadeFur call');
      let e = k;
      for (let j = k + 1; j < B.length && j <= k + 4; j++)
        if (CALL.test(text(B[j])) && writesTo(v).test(text(B[j]))) e = j;
      span = e - ic;
      const own = new Set([v]);
      walk(B.slice(ic, e + 1), (q) => {
        need(q.k === 's' || q.k === 'if' || q.k === 'b', 'shadeFur call');
        if (q.k !== 's') return;
        const dd = /^(?:let|var|const)\s+(\w+)/.exec(q.t);
        if (dd) {
          own.add(dd[1]);
          return;
        }
        const w = /^(\w+)(?:\s*\.\s*\w+)?\s*[-+*/]?=(?!=)/.exec(q.t);
        need(w && own.has(w[1]), 'shadeFur call');
      });
      const later = emit(B.slice(e + 1));
      for (let j = ic; j <= e; j++) {
        const dd = B[j].k === 's' && /^(?:let|var|const)\s+(\w+)/.exec(B[j].t);
        need(!dd || dd[1] === v || !word(dd[1]).test(later), 'shadeFur call');
      }
    }
    const T = emit(B.slice(ic, ic + span + 1)).trim();
    const fs = callsIn(T, F)
      .filter((f) => shaders.has(f.name))
      .sort((x, y) => y.args.length - x.args.length);
    cf = fs[0];
    const at = T.search(new RegExp(`(?<![.\\w])${cf.name}\\s*\\(`)),
      o = T.indexOf('(', at);
    call = [cf.name, T.slice(o + 1, close(T, o, '(', ')') - 1)];
    mc = [T, v, T];
  }
  const args = splitArgs(call[1]);
  const arg = (names, d) => {
    const k = cf.args.findIndex((a) => names.includes(a[0]));
    return k >= 0 ? args[k] : other ? undefined : args[d];
  };
  let it = B.findIndex((n) => n.k === 's' && /^(?:let|var)\s+t\s*(?::\s*f32\s*)?=/.test(n.t));
  if (it < 0)
    it = B.findIndex(
      (n) =>
        n.k === 's' && new RegExp(`^let\\s+\\w+\\s*(?::\\s*f32\\s*)?=\\s*f32\\(\\s*${lh[1]}\\s*\\)\\s*/`).test(n.t),
    );
  if (it < 0)
    it = B.findIndex(
      (n) =>
        n.k === 's' &&
        new RegExp(
          `^(?:let|var)\\s+\\w+\\s*(?::\\s*f32\\s*)?=\\s*(?:\\w+\\s*\\(\\s*${lh[1]}\\s*,\\s*${lh[2]}\\b|(?:saturate\\()?f32\\(\\s*${lh[1]}\\s*\\)\\s*[/*])`,
        ).test(n.t),
    );
  need(it >= 0 && it < ic, 't');
  const tName = /^(?:let|var)\s+(\w+)/.exec(B[it].t)[1];
  let io = B.findIndex(isOut);
  need(io > ic + span, 'output write');
  const COL = /pack2x16float\(\s*(\w+)\s*\.\s*(?:rg|xy)\s*\)/;
  if (hoist(B, io, isOut)) io = B.findIndex(isOut);
  let iC = B.findIndex((n, k) => k >= io && isOut(n) && COL.test(n.t));
  const mcol = need(iC >= 0 && COL.exec(B[iC].t), 'colour write');
  let AMB = new RegExp(
    `pack2x16float\\(\\s*vec2(?:f|<\\s*f32\\s*>)\\(\\s*${mcol[1]}\\s*\\.\\s*[bz]\\s*,\\s*(\\w+)\\s*\\)\\s*\\)`,
  );
  let iA = B.findIndex((n, k) => k > iC && isOut(n) && AMB.test(n.t)),
    mamb = iA >= 0 && AMB.exec(B[iA].t);
  if (iA < 0) {
    const A2 = new RegExp(`pack2x16float\\(\\s*vec2(?:f|<\\s*f32\\s*>)\\(\\s*${mcol[1]}\\s*\\.\\s*[bz]\\s*,`);
    const k = B.findIndex((n, j) => j > iC && isOut(n) && A2.test(n.t));
    if (k >= 0) {
      const o = B[k].t.indexOf('(', B[k].t.search(A2) + 14),
        e = splitArgs(B[k].t.slice(o + 1, close(B[k].t, o, '(', ')') - 1))[1] || '';
      const decl = new Set(
        B.slice(0, k)
          .map((n) => n.k === 's' && /^(?:let|var)\s+(\w+)/.exec(n.t)?.[1])
          .filter(Boolean),
      );
      const names = (e.match(/(?<![\w.])[A-Za-z_]\w*\b(?!\s*\()/g) || []).filter(
        (v) => decl.has(v) && v !== mcol[1] && v !== mc[1],
      );
      const v = names.find((v) => /amb/i.test(v)) || names[0];
      if (v) {
        iA = k;
        mamb = [null, v];
        AMB = A2;
      } else {
        const w = written(B, io, isOut);
        if (w && /^\w+$/.test(w.c) && !/\bheldAmb\b/.test(emit(B))) {
          w.put(w.c, 'heldAmb');
          B.splice(io, 0, { k: 's', t: `var heldAmb = f32(${w.a})` });
          io++;
          iC++;
          iA = k + 1;
          mamb = [null, 'heldAmb'];
        }
      }
    }
  }
  need(mamb, 'ambient write');
  const w0a = splitArgs((/= *vec4(?:u|<\s*u32\s*>)\s*\(([\s\S]*)\)$/.exec(B[iC].t) || [])[1] || ''),
    w1a = splitArgs((/= *vec4(?:u|<\s*u32\s*>)\s*\(([\s\S]*)\)$/.exec(B[iA].t) || [])[1] || '');
  const plain =
    ((w0a.length === 2 && /^bitcast/.test(w0a[0])) ||
      (w0a.length === 4 && w0a.slice(0, 3).every((v) => /^bitcast/.test(v)))) &&
    COL.test(w0a[1]) &&
    w1a.length === 4 &&
    AMB.test(w1a[0]) &&
    /^pack2x16float/.test(w1a[1]);
  let mm = new RegExp(
      `(?:let|var)\\s+${lh[2]}\\s*(?::\\s*u32\\s*)?=\\s*min\\(\\s*(?:\\w+\\s*,\\s*(\\w+)|(\\d+)u?\\s*,\\s*\\w+)\\s*\\)`,
    ).exec(main.body),
    maxM = 0;
  const num = (v) =>
    /^\d+u?$/.test(v)
      ? parseInt(v)
      : parseInt((new RegExp(`const\\s+${v}\\s*(?::\\s*[ui]32\\s*)?=\\s*(\\d+)`).exec(C) || [])[1] || 0);
  if (mm) maxM = num(mm[1] || mm[2]);
  if (!maxM) {
    const d = new RegExp(`(?:let|var)\\s+${lh[2]}\\s*(?::\\s*u32\\s*)?=\\s*([^;]*);`).exec(main.body)?.[1] || '';
    const q =
      /clamp\(\s*[^,]+,\s*[^,]+,\s*(\w+)\s*\)/.exec(d) ||
      /min\(\s*[^,()]+,\s*(\w+)\s*\)/.exec(d) ||
      /min\(\s*(\w+)\s*,/.exec(d);
    if (q) maxM = num(q[1]);
    if (!maxM) {
      const p = /var\s+P\s*:\s*array\s*<\s*vec3(?:f|<\s*f32\s*>)\s*,\s*(\w+)\s*>/.exec(main.body);
      if (p) maxM = num(p[1]);
    }
  }
  need(maxM >= 2, 'point limit');
  need((main.body.match(new RegExp(`\\b${bind[1]}\\b`, 'g')) || []).length === (flagged ? 4 : 2), 'other job reads');
  need(
    !new RegExp(`\\b${wg}\\b`).test(main.body.replace(new RegExp(`${bind[1]}\\[[^\\]]*\\]`, 'g'), '')),
    'other use of workgroup id',
  );
  need(!jumps(B, false), 'jumps in shading loop');
  const { E, priv } = effects(C, F);
  {
    const seen = new Set(),
      todo = [main.name];
    while (todo.length) {
      const n = todo.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      need(
        !/\b(?:workgroup|storage|texture)Barrier\b|\bworkgroupUniformLoad\b|\b(?:subgroup|quad)[A-Z]\w*\s*\(/.test(
          F.get(n).body,
        ),
        'independent lanes',
      );
      todo.push(...E.get(n).calls);
    }
  }
  const parked = /\blet spkO\b/.test(main.body);
  const touches = (t) =>
    word(out).test(t) || [...t.matchAll(/(?<![.\w])(\w+)\s*\(/g)].some((m) => E.get(m[1])?.out && reach(m[1]));
  const reach = (n, seen = new Set()) => {
    if (seen.has(n)) return false;
    seen.add(n);
    const f = F.get(n);
    return !!f && (word(out).test(f.body) || [...E.get(n).calls].some((c) => reach(c, seen)));
  };
  if (!parked) {
    need(
      !touches(emit(L.filter((_, k) => k !== iL))) && !touches(emit(B.slice(0, io))),
      'output written in the shading loop only',
    );
    need(
      B.slice(io).every((n) => (isOut(n) ? !word(out).test(n.t.slice(n.t.indexOf('='))) : !touches(text(n)))),
      'output only written',
    );
  } else need(!word(out).test(emit(L.slice(iL + 1))), 'output written in the shading loop only');
  let last = ic + span;
  const wre = writesTo(mcol[1]),
    wra = writesTo(mamb[1]);
  const ownAmb = loose || mamb[1] === 'heldAmb';
  for (let k = ic + span + 1; k < io; k++) {
    const t = text(B[k]);
    if (wre.test(t) || (wra.test(t) && (ownAmb || !(B[k].k === 's' && /^(?:let|var)\s/.test(B[k].t))))) last = k;
  }
  if (!ownAmb) {
    const k = B.findIndex(
      (n, j) => j > last && j < io && n.k === 's' && new RegExp(`^(?:let|var)\\s+${mamb[1]}\\b`).test(n.t),
    );
    if (k > last && k <= last + 4) last = k;
  }
  let gain = null,
    gainName = null;
  if (!loose && !/\bheldGain\b/.test(main.body)) {
    const cv = mcol[1],
      lc = `${mc[1]}\\s*\\.\\s*${lit[1]}`,
      FAC = '([A-Za-z_]\\w*(?:\\s*\\.\\s*\\w+)?)';
    const prod = (x) => `(?:${x}\\s*\\*\\s*${FAC}|${FAC}\\s*\\*\\s*${x})`;
    const gre = new RegExp(`^(var\\s+${cv}\\s*(?::[^=]*)?=)\\s*${prod(lc)}$`);
    const bare = new RegExp(`^var\\s+${cv}\\s*(?::[^=]*)?=\\s*${lc}$`);
    const mre = new RegExp(`^${cv}\\s*(?:\\*=\\s*${FAC}|=\\s*${prod(cv)})$`);
    let seenCol = false;
    for (let k = ic + span + 1; k <= last && k < ic + span + 8; k++) {
      const n = B[k];
      if (n.k !== 's') {
        if (wre.test(text(n))) break;
        continue;
      }
      let g = null;
      if (!seenCol) {
        const mg = gre.exec(n.t);
        if (mg) {
          g = mg[2] || mg[3];
        } else if (bare.test(n.t)) {
          seenCol = true;
          continue;
        } else if (wre.test(n.t)) break;
        else continue;
      } else {
        const mg = mre.exec(n.t);
        if (mg) {
          g = mg[1] || mg[2] || mg[3];
        } else if (wre.test(n.t)) break;
        else continue;
      }
      g = g.replace(/\s+/g, '');
      const root = g.split('.')[0];
      const from = new Set([mc[1], cv]),
        mid = B.slice(ic, k);
      for (const a of [arg(['tau'], 5), arg(['vis'], 6)]) {
        const v = /^(\w+)\s*\[/.exec(a || '')?.[1];
        if (v) from.add(v);
      }
      const uses = (t) => (t.match(/(?<![\w.])[A-Za-z_]\w*/g) || []).some((v) => from.has(v));
      for (const q of mid)
        walk([q], (z) => {
          if (z.k !== 's') return;
          const d = /^(?:(?:let|var)\s+)?(\w+)[^=]*?=([^=][\s\S]*)$/.exec(z.t);
          if (d && uses(d[2])) from.add(d[1]);
        });
      if (!from.has(root)) {
        B.splice(k, 0, { k: 's', t: `let heldGain = max(vec3f(${g}), vec3f(0.02))` });
        last++;
        io++;
        gain = 'heldGain';
        gainName = g;
      }
      break;
    }
  }
  const known = (v) => (other && new RegExp(`var\\s+${v}\\s*:`).test(main.body) ? `${v}[${lh[1]}]` : undefined);
  const tau = arg(['tau'], 5) ?? known('taus'),
    vis = arg(['vis'], 6) ?? known('vs');
  const arr = (e) => new RegExp(`^(\\w+)\\[${lh[1]}\\]$`).exec(e)?.[1] || null;
  let snow = priv.has('gSnow') && /var\s*<\s*private\s*>\s*gSnow\s*:\s*f32\b/.test(C) ? 'gSnow' : null;
  if (
    snow &&
    ([...mc[2].matchAll(/(?<![.\w])(\w+)\s*\(/g)].some((m) => E.get(m[1])?.wr.has(snow)) ||
      writesTo(snow).test(emit(B.slice(ic, last + 1))))
  )
    snow = null;
  if (snow && loose && callsIn(emit(B.slice(ic, last + 1)), F).some((g) => E.get(g.name)?.wr.has(snow))) snow = null;
  const side = new Set();
  for (const m of mc[2].matchAll(/(?<![.\w])(\w+)\s*\(/g)) for (const v of E.get(m[1])?.wr || []) side.add(v);
  return {
    loose,
    ownAmb,
    span,
    shader: sh.name,
    flagged,
    parked,
    plain,
    C,
    F,
    E,
    priv,
    side,
    main,
    wg,
    li,
    bind,
    out,
    L,
    i0,
    i1,
    j0: m0[1],
    j1: m1[1],
    s: ms[1],
    iL,
    i: lh[1],
    Mm: lh[2],
    maxM,
    ic,
    l: mc[1],
    fn: cf.name,
    call: mc[2],
    alb: arg(['C0', 'C'], 0),
    T: arg(['T'], 1),
    N: arg(['N'], 2),
    V: arg(['V'], 3),
    ao: arg(['ao0', 'ao'], 4),
    tau,
    vis,
    tauA: arr(tau),
    visA: arr(vis),
    lit: sh.ret,
    lc: lit[1],
    la: lit[2],
    litMake,
    t: tName,
    io,
    col: mcol[1],
    amb: mamb[1],
    last,
    snow,
    gain,
    gainName,
  };
}

export const B = 7;
export const PACK = /* wgsl */ `
fn spsP(v: vec4f) -> vec2u { let c = clamp(v, vec4f(-60000.0), vec4f(60000.0)); return vec2u(pack2x16float(c.xy), pack2x16float(c.zw)); }
fn spsU(v: vec2u) -> vec4f { return vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); }
fn spsQ(v: vec3f) -> u32 { let q = vec3u(round(clamp(v, vec3f(-4.0), vec3f(4.0)) * 127.75 + 511.0)); return q.x | (q.y << 10u) | (q.z << 20u); }
fn spsD(q: u32) -> vec3f { return (vec3f(vec3u(q, q >> 10u, q >> 20u) & vec3u(1023u)) - 511.0) / 127.75; }
// samples sit on the points of strands of three, four and five points
fn spsAt(j: u32) -> f32 { var L = array<f32, 7>(0.0, 3.0, 4.0, 6.0, 8.0, 9.0, 12.0); return L[min(j, 6u)] / 12.0; }
fn spsSeg(u: f32) -> vec2f {
  let v = saturate(u) * 12.0;
  var L = array<f32, 7>(0.0, 3.0, 4.0, 6.0, 8.0, 9.0, 12.0);
  let j = u32(v > 3.0) + u32(v > 4.0) + u32(v > 6.0) + u32(v > 8.0) + u32(v > 9.0);
  return vec2f(f32(j), (v - L[j]) / (L[j + 1u] - L[j]));
}
`;
export const BUF = 'struct SpsBuf { cnt: atomic<u32>, spare: u32, cap: u32, spare2: u32, d: array<vec4u> };';
export const MAGIC = [0x5bd1e995, 0x7f5a3c1d];
export const VIEW = 15;

const rename = (L, pairs) => {
  const R = clone(L),
    res = pairs.map(([a, b]) => [new RegExp(`(?<![.\\w])${a}\\b`, 'g'), b]);
  const f = (x) => res.reduce((y, [re, b]) => y.replace(re, b), x);
  walk(R, (n) => {
    if (n.k === 's' || n.k === 'o') n.t = f(n.t);
    else if (n.arms)
      n.arms.forEach((a) => {
        if (a.c) a.c = f(a.c);
      });
    else if (n.h) n.h = f(n.h);
  });
  return R;
};

const hx = (v) => '0x' + v.toString(16) + 'u';

const gOf = (A) => A.gain;
const wre0 = (v) => new RegExp(`^var\\s+${v}\\b`);
const valOf = (A) => (A.gain ? `(${A.col} / ${gOf(A)})` : A.col);
export const MARK = hx(MAGIC[0]);

const ids = (t) => t.match(/(?<![\w.])[A-Za-z_]\w*/g) || [];
const has = (t, v) => word(v).test(t);
const writes = writesTo;

function layerIn(A, n) {
  const w = writes(A.col);
  if (n.k !== 'if' && n.k !== 's') return null;
  let fn = null,
    ok = true,
    count = 0;
  const bound = new Map();
  walk([n], (q) => {
    if (q.k !== 's' && q.k !== 'if' && q.k !== 'b') ok = false;
    if (q.k !== 's') return;
    const d = /^(?:let|var)\s+(\w+)\s*(?::[^=]*)?=\s*([\s\S]*)$/.exec(q.t);
    if (d) bound.set(d[1], d[2]);
    if (!w.test(q.t)) return;
    count++;
    const m = new RegExp(`^${A.col}\\s*=\\s*([\\s\\S]*)$`).exec(q.t),
      mx = m && callOf(m[1]),
      a = mx && mx[0] === 'mix' && splitArgs(mx[1]);
    const c = a && a.length === 3 && a[0] === A.col && callOf(bound.get(a[1]) || a[1]);
    const f = c && A.F.get(c[0]);
    if (!f || has(a[2], A.col)) {
      ok = false;
      return;
    }
    const args = splitArgs(c[1]);
    if (args.length !== f.args.length) {
      ok = false;
      return;
    }
    args.forEach((x, k) => {
      if (has(x, A.col) && (x !== A.col || has(f.body, f.args[k][0]))) ok = false;
    });
    fn = f.name;
  });
  if (!ok || count !== 1) return null;
  const e = A.E.get(fn);
  return e.out || e.wr.size ? null : fn;
}

export function overlay(A, alone = false, swap = true, met = null) {
  try {
    const B = A.L[A.iL].body;
    let end = A.last + 1;
    while (end > A.ic + 2 && /\bdbg\w*\s*\(/.test(text(B[end - 1]))) end--;
    const found = [];
    for (let k = end - 1, seenN = 0; k > A.ic + 2 && seenN < 6; k--, seenN++) {
      const fn = layerIn(A, B[k]);
      if (!fn) continue;
      if (met && !met.length && lift(A, B, k, k + 1, fn)) met.push(fn);
      const o = alone ? null : lift(A, B, k, end, fn);
      if (o) return o;
      found.push([k, fn]);
    }
    if (swap)
      for (const [k, fn] of found) {
        if (k === end - 1 || !onlyLight(A, B.slice(k + 1, end), emit(B.slice(end)))) continue;
        const o = lift(A, B, k, k + 1, fn);
        if (o) return { ...o, under: true };
      }
    return null;
  } catch {
    return null;
  }
}

function relay(A, n, f) {
  const R = clone([n]);
  let hit = 0,
    at = null;
  walk(R, (q, L) => {
    const m = q.k === 's' && new RegExp(`^${A.col}\\s*=\\s*([\\s\\S]*)$`).exec(q.t),
      mx = m && callOf(m[1]),
      a = mx && mx[0] === 'mix' && splitArgs(mx[1]);
    if (!a || a.length !== 3 || a[0] !== A.col) return;
    hit++;
    at = [q, L, a];
  });
  need(hit === 1, 'one layer');
  const [q, L, a] = at,
    [pre, x] = f(a[1]);
  q.t = `${A.col} = mix(${A.col}, ${x}, ${a[2]})`;
  if (pre) L.splice(L.indexOf(q), 0, ...S(pre));
  return R;
}

function onlyLight(A, L, after) {
  const own = new Set([A.col, A.amb]);
  let ok = true,
    size = emit(L).length;
  if (size > 3000) return false;
  walk(L, (q) => {
    const d = q.k === 's' && /^(?:let|var|const)\s+(\w+)/.exec(q.t);
    if (d) own.add(d[1]);
  });
  for (const q of L) {
    const d = q.k === 's' && /^(?:let|var|const)\s+(\w+)/.exec(q.t);
    if (d && has(after, d[1])) return false;
  }
  const seen = new Set();
  const calls = (t) => {
    for (const m of t.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) {
      const e = A.E.get(m[1]);
      if (!e) {
        if (/^(textureStore|atomic)/.test(m[1])) ok = false;
        continue;
      }
      if (e.out || e.wr.size || m[1] === 'shadeFur' || m[1] === A.shader || m[1] === A.fn) ok = false;
      if (!seen.has(m[1])) {
        seen.add(m[1]);
        size += A.F.get(m[1]).body.length;
      }
    }
  };
  walk(L, (q) => {
    if (q.k !== 's' && q.k !== 'if' && q.k !== 'b') {
      ok = false;
      return;
    }
    if (q.arms) q.arms.forEach((a) => a.c && calls(a.c));
    if (q.k !== 's') return;
    calls(q.t);
    if (/^(?:let|var|const)\s/.test(q.t)) return;
    const m = /^(\w+)(?:\s*\.\s*\w+)?\s*[-+*/]?=(?!=)/.exec(q.t);
    if (!m || !own.has(m[1])) ok = false;
  });
  return ok && size < 12000;
}
function lift(A, B, k, end, fn) {
  const T = emit(B.slice(k, end));
  const seen = new Set(),
    todo = [];
  let size = 0;
  const calls = (t) => {
    for (const m of t.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) if (A.F.has(m[1])) todo.push(m[1]);
  };
  calls(T);
  while (todo.length) {
    const g = todo.pop();
    if (seen.has(g)) continue;
    seen.add(g);
    const b = A.F.get(g).body;
    size += b.length;
    if (
      g === 'shadeFur' ||
      g === A.shader ||
      g === A.fn ||
      /textureSampleCompare|\bfor\b|\bwhile\b|\bloop\b/.test(b) ||
      size > 6000
    )
      return null;
    calls(b);
  }
  if (k < end - 1 && (T.length > 2500 || /\bfor\b|\bwhile\b|\bswitch\b|\bloop\b/.test(T))) return null;
  if ([A.l, A.tauA, A.visA].some((v) => v && has(T, v))) return null;
  let at = k;
  while (at > A.ic + 2) {
    const p = B[at - 1],
      d = p.k === 's' && /^(?:let|var)\s+(\w+)\s*(?::[^=]*)?=\s*([-\w.()\s,]*)$/.exec(p.t);
    if (!d || !has(T, d[1]) || ids(d[2]).some((v) => !/^(vec[234][fiu]?|f32|u32|i32|true|false)$/.test(v))) break;
    at--;
  }
  const before = emit(B.slice(A.ic, at)),
    mine = emit(B.slice(at, end));
  for (const m of before.matchAll(/(?:let|var)\s+(\w+)/g))
    if (m[1] !== A.col && m[1] !== A.amb && has(mine, m[1])) return null;
  for (const v of new Set(ids(mine))) if (v !== A.col && v !== A.amb && writes(v).test(before)) return null;
  const rd = new Set(ids(mine));
  for (const g of seen) for (const v of A.E.get(g).rd) rd.add(v);
  for (const v of A.side) if (rd.has(v)) return null;
  if ((emit(B.slice(A.ic, A.last + 1)).match(new RegExp(`(?<![.\\w])${fn}\\s*\\(`, 'g')) || []).length !== 1)
    return null;
  return { at, end, fn };
}

export function dual(code, over, kept = false) {
  const A = inspect(code, over === '='),
    J = A.bind[1],
    O = A.out;
  if (over === '=') over = null;
  const { i, Mm, t, l, la } = A,
    snow = A.snow;
  need(A.i0 === 0 && A.i1 === 1, 'job reads first');
  need(!/\bsps[A-Z]/.test(A.C), 'free names');
  need(A.maxM < 256, 'point limit');
  need(!new RegExp(`arrayLength\\(\\s*&\\s*${O}\\s*\\)`).test(A.C), 'output length unused');
  const L = clone(A.L);
  const keep = kept && !!A.gain;
  const pre = S(`
  var spsJ0 = ${J}[spsW.x * 2u];
  var spsJ1 = ${J}[spsW.x * 2u + 1u];
  var spsI = spsLane;
  var spsR = 0xffffffffu;
  var spsFl = 0u;
  ${keep ? 'var spsG0 = 0u;' : ''}
  ${A.flagged ? 'var spsJb = 0u;' : ''}
  if (spsJ0.x == ${hx(MAGIC[0])} && spsJ0.w == ${hx(MAGIC[1])}) {
    if (spsLane >= spsJ0.z) { return; }
    let spsH = spsJ1;
    if ((spsH.w & 2u) != 0u) {
      // the whole job, records only
      let spsAt0 = spsH.x + spsJ0.y * 2u;
      spsFl = spsH.w; ${keep ? 'spsG0 = spsH.y;' : ''} spsJ0 = ${J}[spsAt0]; spsJ1 = ${J}[spsAt0 + 1u]; spsR = spsH.y + spsJ0.z + spsLane * spsH.z;
    } else {
      let spsE = ${J}[spsJ0.y + spsLane];
      ${A.flagged ? 'spsJb = spsH.x;' : ''} spsFl = spsH.w | spsE.w;
      if (spsE.z != 0xffffffffu) { spsR = spsH.y + spsE.z * spsH.z; }
      spsJ0 = ${J}[spsH.x + spsE.x * 2u]; spsJ1 = ${J}[spsH.x + spsE.x * 2u + 1u]; spsI = spsE.y;
    }
  }`);
  L[0].t = `${L[0].t.startsWith('var') ? 'var' : 'let'} ${A.j0} = spsJ0`;
  L[1].t = `${L[1].t.startsWith('var') ? 'var' : 'let'} ${A.j1} = bitcast<vec4f>(spsJ1)`;
  if (A.flagged)
    walk(L, (n) => {
      if (n.k === 's' && n.t.includes(`${J}[min(`)) n.t = n.t.replace(`${J}[min(`, `${J}[spsJb + min(`);
    });
  const B = L[A.iL].body;
  let clr = snow ? `let spsS0 = ${snow}; if (spsR != 0xffffffffu) { ${snow} = 0.0; }` : 'let spsS0 = 0.0;';
  let head0 = B.slice(0, A.ic);
  if (keep && snow) {
    const wr = (n) => {
      const T = text(n);
      return writesTo(snow).test(T) || callsIn(T, A.F).some((g) => A.E.get(g.name)?.wr.has(snow));
    };
    let k = -1;
    for (let q = 0; q < A.ic; q++) if (wr(B[q])) k = q;
    if (k >= 0 && k < A.ic - 1) {
      head0 = [
        ...B.slice(0, k + 1),
        ...S(`let spsS0 = ${snow}; if ((spsFl & 1u) != 0u && spsR != 0xffffffffu) { ${snow} = 0.0; }`),
        ...B.slice(k + 1, A.ic),
      ];
      clr = `if (spsR != 0xffffffffu) { ${snow} = 0.0; }`;
    }
  }
  const val = valOf(A);
  const keepG = keep
    ? `if ((spsFl & 3u) == 3u) { ${O}[spsR + ${i} - spsG0] = vec4u(spsP(vec4f(${gOf(A)}, 1.0)), 0u, 0u); } `
    : '';
  const store = `if (spsR != 0xffffffffu) { ${keepG}${O}[spsR + ${i}] = vec4u(spsP(vec4f(max(${val}, vec3f(0.0)), ${A.ownAmb ? A.amb : `${l}.${la}`})), pack2x16float(vec2f(${t}, spsS0)), ${A.s} | (${Mm} << 24u)); ${snow ? `${snow} = spsS0;` : ''} }`;
  const isW = (n) => n.k === 's' && new RegExp(`^${O}\\s*\\[`).test(n.t);
  const rest = B.slice(A.last + 1),
    w0 = rest.findIndex(isW);
  need(w0 >= 0, 'output writes last');
  const only = (body) => ({ k: 'if', arms: [{ c: '(spsFl & 1u) == 0u', body }] });
  const tailW = rest.slice(w0).every(isW)
    ? [only(rest.slice(w0))]
    : rest.slice(w0).map((n) => (isW(n) ? only([n]) : n));
  let cut = A.last + 1,
    under = null,
    keepS = store;
  const idW = `${A.s} | (${A.Mm} << 24u)`,
    gainW = (g) => store.replace(idW, `select(bitcast<u32>(${g}), ${idW}, (spsFl & 1u) != 0u)`);
  if (over) {
    const name = over.replace(/\+$/, ''),
      re = new RegExp(`(?<![.\\w])${name}\\s*\\(`),
      k = B.findIndex((n, k) => k > A.ic && k <= A.last && re.test(text(n)));
    if (k > 0) cut = k;
    else need(!re.test(A.main.body), 'place of ' + name);
    if (name !== over) keepS = gainW('1.0f');
    if (k > 0 && name !== over) {
      let end = A.last + 1;
      while (end > k + 1 && /\bdbg\w*\s*\(/.test(text(B[end - 1]))) end--;
      const post = B.slice(k + 1, end);
      if (post.length) {
        need(onlyLight(A, post, emit(B.slice(end))), 'changes after ' + name);
        const C0 = A.col,
          A0 = A.amb,
          sw = writes(A0).test(emit(B.slice(A.ic))) ? ` ${A0} = ` : null;
        const keep = (c, a) => `let ${c} = ${C0};` + (sw ? ` let ${a} = ${A0};` : ''),
          back = (c, a) => `${C0} = ${c};` + (sw ? sw + a + ';' : '');
        const lm = (v) => `dot(max(${v}, vec3f(0.0)), vec3f(0.3, 0.5, 0.2))`;
        const lay = relay(A, B[k], (x) => [`spsLay = ${x}; spsHas = true;`, 'spsLay']);
        const st2 = gainW('spsG');
        const sc = (v) => `clamp((${lm(C0)} + 0.002) / (${lm(v)} + 0.002), 0.05, 20.0)`;
        under = [
          ...S(keep('spsC1', 'spsA1') + ' var spsLay = vec3f(0.0); var spsHas = false; var spsG = 1.0;'),
          ...lay,
          ...S(keep('spsC2', 'spsA2')),
          {
            k: 'if',
            arms: [
              {
                c: 'spsR != 0xffffffffu',
                body: [
                  {
                    k: 'if',
                    arms: [
                      {
                        c: 'spsHas && (spsFl & 1u) == 0u',
                        body: [...S(`${C0} = spsLay;`), ...clone(post), ...S(`spsG = ${sc('spsLay')};`)],
                      },
                    ],
                  },
                  ...S(back('spsC1', 'spsA1')),
                ],
              },
            ],
          },
          ...clone(post),
          ...S(`if (!spsHas) { spsG = ${sc('spsC1')}; }` + st2),
          {
            k: 'if',
            arms: [
              { c: 'spsR != 0xffffffffu && (spsFl & 1u) == 0u', body: [...S(back('spsC2', 'spsA2')), ...clone(post)] },
            ],
          },
          ...B.slice(end, A.last + 1),
        ];
      }
    }
  }
  L[A.iL].body = [
    ...head0,
    ...S(clr),
    ...B.slice(A.ic, cut),
    ...(under || [...S(keepS), ...B.slice(cut, A.last + 1)]),
    ...rest.slice(0, w0),
    ...tailW,
  ];
  const head = A.main.head
    .replace(new RegExp(`(@builtin\\(workgroup_id\\)\\s*)${A.wg}\\b`), '$1spsW')
    .replace(new RegExp(`(@builtin\\(local_invocation_index\\)\\s*)${A.li}\\b`), '$1spsLane');
  const fns = `fn spsP(v: vec4f) -> vec2u { let c = clamp(v, vec4f(-60000.0), vec4f(60000.0)); return vec2u(pack2x16float(c.xy), pack2x16float(c.zw)); }\n`;
  return {
    A,
    code:
      A.C.slice(0, A.main.a) +
      fns +
      head +
      '{\n' +
      emit([...pre, ...S(`let ${A.li} = spsI;`), ...L]) +
      '}' +
      A.C.slice(A.main.b),
  };
}

export function derive(code, o = {}) {
  const A = inspect(code, o.loose);
  if (o.kept && A.gain && !A.loose && !A.span && !A.ownAmb && !A.flagged && o.defer === 0)
    try {
      if (o.over !== 0 && overlay(A, true, true, [])) throw 0;
      const d = build(code, A, { ...o, over: 0, kept: 1 });
      if (!d.fed && !d.heavy) return { ...d, kept: 1 };
    } catch {}
  o = { ...o, kept: 0 };
  if (A.loose) return { ...build(code, A, { ...o, over: 0 }), over: '=' };
  if (A.span || A.ownAmb) o = { ...o, over: 0 };
  const sw = o.defer === 0,
    met = [],
    ov = o.over !== 0 && overlay(A, false, sw, met);
  if (ov) {
    try {
      const d = build(code, A, o);
      if (d.over) return d;
    } catch {}
    if (sw && !ov.under && overlay(A, true))
      try {
        const d = build(code, A, { ...o, over: 2 });
        if (d.over) return d;
      } catch {}
  }
  const d = build(code, A, { ...o, over: 0 });
  if (met.length && sw) d.lost = met[0];
  return d;
}
function build(code, A, o) {
  const { i, Mm, t, l, col, amb, snow } = A,
    O = A.out;
  need(!/\bsps[A-Z]/.test(A.C), 'free names');
  const common = /* wgsl */ `
${BUF}
@group(3) @binding(5) var<storage, read_write> sps: SpsBuf;
const SPS_M = ${A.maxM}u;
${PACK}
fn spsF(i: u32) -> vec4f { return bitcast<vec4f>(sps.d[i]); }
fn spsW1(o: u32, k: u32) -> u32 { return sps.d[o + (k >> 2u)][k & 3u]; }
fn spsRatio(o: u32, t: f32) -> vec3f { let g = spsSeg(t); let j = u32(g.x); return mix(spsD(spsW1(o, j)), spsD(spsW1(o, j + 1u)), g.y); }
`;
  const head = A.C.slice(0, A.main.a).replace(A.bind[0], () => common) + A.C.slice(A.main.b);
  const entry = `@compute @workgroup_size(64) fn ${A.main.name}(@builtin(workgroup_id) spsW: vec3u, @builtin(local_invocation_index) spsI: u32) {\n`;
  const G = A.gain && !o.kept ? ` * ${gOf(A)}` : '';
  const live = snow && o.defer !== 0;
  const defer = (then) =>
    `{ let spsN = atomicAdd(&sps.cnt, 1u); if (spsN < sps.cap) { sps.d[sps.d[2].y + spsN] = vec4u(spsW.x, spsI, 0xffffffffu, 0u); ${then} } }`;
  const L2 = clone(A.L);
  L2[A.i0].t = `${L2[A.i0].t.startsWith('var') ? 'var' : 'let'} ${A.j0} = sps.d[sps.d[1].x + spsW.x * 2u]`;
  L2[A.i1].t =
    `${L2[A.i1].t.startsWith('var') ? 'var' : 'let'} ${A.j1} = bitcast<vec4f>(sps.d[sps.d[1].x + spsW.x * 2u + 1u])`;
  if (A.flagged)
    walk(L2, (n) => {
      if (n.k === 's' && n.t.includes('arrayLength(&' + A.bind[1]))
        n.t = n.t
          .replace(`${A.bind[1]}[min(`, 'sps.d[sps.d[1].x + min(')
          .replace(`arrayLength(&${A.bind[1]})`, 'sps.d[0].w');
    });
  const is = L2.findIndex((n) => n.k === 's' && new RegExp(`^(?:let|var)\\s+${A.s}\\s*[:=]`).test(n.t));
  need(is >= 0, 'strand index');
  const again = live
    ? `if (sps.cap > 0u && ${A.s} < sps.d[0].z) {
      let spsB0 = sps.d[1].w + spsW1(sps.d[1].z, ${A.s}) * sps.d[2].z; let spsC0 = ${O}[spsB0].w;
      if ((spsC0 & 0xffffffu) == ${A.s}) { var spsM0 = 0.0; for (var spsQ3 = 0u; spsQ3 < (spsC0 >> 24u) && spsQ3 < SPS_M; spsQ3++) { spsM0 = max(spsM0, unpack2x16float(${O}[spsB0 + spsQ3].z).y); }
        if (spsM0 > spsF(3u).y) ${defer('')} } }`
    : '';
  L2.splice(
    is + 1,
    0,
    ...S(`
  if (((sps.d[sps.d[2].w + spsW.x][spsI >> 5u] >> (spsI & 31u)) & 1u) != 0u) { ${again} return; }
  let spsBase = sps.d[1].w + spsW1(sps.d[1].z, ${A.s}) * sps.d[2].z;
  let spsTab = sps.d[2].x + ${A.s} * 2u;
  let spsK = spsF(3u);`),
  );
  const iL2 = A.iL + (L2.length - A.L.length);
  need(iL2 > is && L2[iL2].k === 'for', 'shading loop');
  const B2 = L2[iL2].body;
  const xfer = `
  ${live ? `if (${snow} > spsK.y) ${defer('return;')}` : ''}
  let spsR0 = ${O}[spsBase + ${i}];
  var spsL = spsU(spsR0.xy);
  if (abs(unpack2x16float(spsR0.z).x - ${t}) > 0.002) {
    var spsJ = 0u;
    for (var spsQ2 = 1u; spsQ2 + 1u < ${Mm} && spsQ2 < SPS_M; spsQ2++) { if (unpack2x16float(${O}[spsBase + spsQ2].z).x < ${t}) { spsJ = spsQ2; } }
    let spsA0 = ${O}[spsBase + spsJ]; let spsB1 = ${O}[spsBase + spsJ + 1u];
    let spsT0 = unpack2x16float(spsA0.z).x; let spsT1 = unpack2x16float(spsB1.z).x;
    spsL = mix(spsU(spsA0.xy), spsU(spsB1.xy), saturate((${t} - spsT0) / max(spsT1 - spsT0, 1e-3)));
  }
  var spsCol = spsL.xyz * exp2(spsRatio(spsTab, ${t}) * spsK.x)${G};
  ${snow ? `if (${snow} > 0.0) { let spsN0 = spsF(4u); spsCol = mix(spsCol, vec3f(dot(spsCol, vec3f(0.2126, 0.7152, 0.0722)) * spsN0.x + spsN0.y), ${snow}); }` : ''}`;
  const ov = o.over === 0 ? null : overlay(A, o.over === 2, o.defer === 0),
    stop = ov ? ov.at : A.last + 1;
  const outT = rename(B2.slice(A.last + 1), [
    [col, 'spsOutC'],
    [amb, 'spsOutA'],
  ]);
  const tail0 = [...S('let spsOutC = min(spsCol, vec3f(60000.0)); let spsOutA = spsL.w;'), ...outT];
  let tail = tail0;
  let lay2 = ov ? B2.slice(ov.at, ov.end) : [];
  if (ov?.under) lay2 = [...lay2.slice(0, -1), ...relay(A, lay2[lay2.length - 1], (x) => ['', `(${x}) * spsG`])];
  if (ov)
    tail = [
      ...S(
        'var spsAmb = spsL.w;' +
          (ov.under
            ? ' let spsG0 = bitcast<f32>(spsR0.w); let spsG = select(1.0, spsG0, spsG0 > 0.04 && spsG0 < 21.0);'
            : ''),
      ),
      ...rename(lay2, [
        [col, 'spsCol'],
        [amb, 'spsAmb'],
      ]),
      ...S('let spsOutC = min(spsCol, vec3f(60000.0)); let spsOutA = spsAmb;'),
      ...outT,
    ];
  const lkw = /^var\b/.test(B2[A.ic].t) || A.litMake ? 'var' : 'let';
  const mkLit = (c, a) =>
    A.litMake ? `var ${l}: ${A.lit}; ${l}.${A.lc} = ${c}; ${l}.${A.la} = ${a}` : `${lkw} ${l} = ${A.lit}(${c}, ${a})`;
  const stand = mkLit('vec3f(0.5)', '0.5'),
    stands = (b) =>
      A.litMake ? b.includes(`${l}.${A.lc} = vec3f(0.5)`) || new RegExp(`\\bvar ${l}\\b`).test(b) : b.includes(stand);
  const cutDown = (body) => {
    try {
      if (!A.parked) return slice(head, body);
      const hid = body
        .replace(new RegExp(`${O}\\[\\(spkO \\+ (\\w+)\\) \\* 2u \\+ 1u\\] = vec4u\\(0u\\);`, 'g'), 'spkZ($1);')
        .replace(new RegExp(`${O}\\[\\(spkO \\+ (\\w+)\\) \\* 2u\\] = ([^;]*);`, 'g'), 'spkW($1, $2);');
      const r = slice(head, hid, undefined, {
        spkPut: ['#t', 1],
        spkZ: ['#t', 1],
        spkT: ['#t'],
        spkV: ['#t'],
        spkW: ['#p', 1],
        spkP: ['#p'],
      });
      r.body = r.body
        .replace(/spkZ\((\w+)\);/g, `${O}[(spkO + $1) * 2u + 1u] = vec4u(0u);`)
        .replace(/spkW\((\w+), ([^;]*)\);/g, `${O}[(spkO + $1) * 2u] = $2;`);
      return r;
    } catch (e) {
      throw new Error('cannot trim: ' + e.message);
    }
  };
  const make = (mid, tl = tail) => {
    L2[iL2].body = [...B2.slice(0, A.ic), ...mid, ...tl];
    const all = [...S(`let ${A.li} = spsI;`), ...L2];
    let r = cutDown(emit(all));
    const shade = [A.tauA, A.visA].filter(Boolean);
    if (!A.parked && o.trim !== 0 && shade.some((v) => new RegExp(`\\b${v}\\[`).test(r.body)))
      try {
        const F = funcs(head),
          { E, priv } = effects(head, F),
          left = parse(r.body);
        const from = new Set(shade),
          ids = (t) => t.match(/(?<![\w.])[A-Za-z_]\w*/g) || [],
          has = (t) => ids(t).some((v) => from.has(v));
        for (let k = 0, n0 = -1; k < 8 && n0 !== from.size; k++) {
          n0 = from.size;
          walk(left, (n) => {
            const m = n.k === 's' && /^(?:(?:let|var)\s+)?(\w+)[^=]*?=(?!=)([\s\S]*)$/.exec(n.t);
            if (m && has(m[2])) from.add(m[1]);
          });
        }
        const calls = new Map(),
          times = new Map();
        for (const m of r.body.matchAll(/(?<![.\w])(\w+)\s*\(/g)) times.set(m[1], (times.get(m[1]) || 0) + 1);
        walk(left, (n) => {
          const m = n.k === 's' && /^(\w+)\s*\(/.exec(n.t);
          const f = m && F.get(m[1]);
          if (f && !f.ret && times.get(f.name) === 1 && has(n.t) && E.get(f.name).wr.size && !calls.has(f.name))
            calls.set(f.name, needed(f, reads(left, priv, E, f.name), E));
        });
        let hit = 0;
        const fix = (X) =>
          walk(X, (n) => {
            const m = n.k === 's' && /^(\w+)\s*\(([\s\S]*)\)$/.exec(n.t),
              k = m && calls.get(m[1]);
            if (!k) return;
            const a = splitArgs(m[2]),
              f = F.get(m[1]);
            if (a.length !== k.length) return;
            n.t = `${m[1]}(${a
              .map((x, q) => {
                const z = !k[q] && has(x) && zero(f.args[q][1]);
                if (z) hit++;
                return z || x;
              })
              .join(', ')})`;
          });
        if ([...calls.values()].some((k) => k && k.includes(false))) {
          const T2 = clone(all);
          fix(T2);
          if (hit) {
            const r2 = cutDown(emit(T2));
            r = r2;
          }
        }
      } catch {}
    return r;
  };
  const ic1 = A.ic + (A.span || 0) + 1;
  let r,
    fed = false;
  if (A.loose) {
    const mid = clone(B2.slice(A.ic, A.last + 1)),
      mine = { [col]: 'spsCol', [amb]: 'spsL.w' };
    const strip = (X) =>
      X.filter((n) => {
        if (n.arms)
          n.arms.forEach((a) => {
            a.body = strip(a.body);
          });
        else if (n.body) n.body = strip(n.body);
        if (n.k !== 's') {
          need(n.k !== 'o' || !(writes(col).test(n.t) || writes(amb).test(n.t)), 'plain changes to the colour');
          return true;
        }
        const d = /^(?:let|var)\s+(\w+)/.exec(n.t);
        if (d) {
          if (mine[d[1]]) {
            need(X === mid, 'plain changes to the colour');
            n.t = `var ${d[1]} = ${mine[d[1]]}`;
          }
          return true;
        }
        const w = /^(\w+)(?:\s*\.\s*\w+)?\s*[-+*\/]?=(?!=)/.exec(n.t);
        if (w && mine[w[1]]) return false;
        need(!(writes(col).test(n.t) || writes(amb).test(n.t)), 'plain changes to the colour');
        return true;
      });
    r = make([...S(xfer), ...strip(mid)]);
  } else r = make([...S(stand + ';'), ...B2.slice(ic1, stop), ...S(xfer)]);
  if (ov) {
    const heavy = (q) =>
      stands(q.body) ||
      [A.tauA, A.visA].some((v) => v && new RegExp(`\\b${v}\\[`).test(q.body)) ||
      [...A.side].some((v) => q.live.has(v));
    if (heavy(r)) {
      if (stands(r.body)) return build(code, A, { ...o, over: 0 });
      const r0 = make([...S(stand + ';'), ...B2.slice(ic1, A.last + 1), ...S(xfer)], tail0);
      if (!heavy(r0)) return build(code, A, { ...o, over: 0 });
    }
  }
  if (!A.loose && stands(r.body)) {
    fed = true;
    const hg = A.gain ? B2.findIndex((n) => n.k === 's' && n.t.startsWith('let heldGain ')) : -1;
    const pre2 = hg > 0 ? B2.slice(ic1, hg + 1).filter((n) => !(n.k === 's' && wre0(col).test(n.t))) : [],
      post2 =
        hg > 0
          ? [...B2.slice(ic1, hg).filter((n) => n.k === 's' && wre0(col).test(n.t)), ...B2.slice(hg + 1, A.last + 1)]
          : B2.slice(ic1, A.last + 1);
    r = make([...pre2, ...S(xfer + mkLit(`spsCol${A.gain ? ` / ${gOf(A)}` : ''}`, 'spsL.w') + ';'), ...post2]);
  }
  need(r.cut > 0, 'lighting that can be cut');
  const left = [...A.side].filter((v) => r.live.has(v));
  need(!left.length, 'shading without side effects (' + left.slice(0, 3).join(' ') + ')');
  if (A.litMake) {
    const more = (fieldsOf(A.C, A.lit) || [])
      .map((q) => q[0])
      .filter((q) => q !== A.lc && q !== A.la && new RegExp(`(?<![.\\w])${l}\\s*\\.\\s*${q}\\b`).test(r.body));
    need(!more.length, 'shading result of two fields (' + more.join(' ') + ')');
  }
  const light = prune(head + entry + r.body + '}\n', [A.main.name]);
  const lay = [];
  for (const m of A.C.matchAll(
    /@group\(\s*3u?\s*\)\s*@binding\(\s*(\d+)u?\s*\)\s*var\s*<\s*(\w+)\s*(?:,\s*(\w+)\s*)?>|@binding\(\s*(\d+)u?\s*\)\s*@group\(\s*3u?\s*\)\s*var\s*<\s*(\w+)\s*(?:,\s*(\w+)\s*)?>/g,
  )) {
    const b = +(m[1] ?? m[4]),
      sp = m[2] || m[5],
      md = m[3] || m[6];
    lay[b] =
      sp === 'uniform' ? 'uniform' : sp === 'storage' ? (md === 'read_write' ? 'storage' : 'read-only-storage') : null;
  }
  const known =
    (A.C.match(/@group\(\s*3u?\s*\)/g) || []).length === lay.filter(Boolean).length && Array.from(lay).every(Boolean);
  let heavy = '';
  if (!A.parked) {
    const arrs = [A.tau, A.vis]
      .map((e) => new RegExp(`(?<![.\\w])(\\w+)\\[\\s*${i}\\s*\\]`).exec(e || '')?.[1])
      .filter(Boolean);
    const kept = arrs.find((v) => new RegExp(`(?<![.\\w])${v}\\s*\\[`).test(r.body));
    const cmp = (t) => (t.match(/textureSampleCompare/g) || []).length;
    if (kept) heavy = kept;
    else if (cmp(light) && cmp(light) * 2 >= cmp(prune(A.C, [A.main.name]))) heavy = 'shadow lookups';
  }
  return { A, light, cut: r.cut, fed, heavy, over: ov ? ov.fn + (ov.under ? '+' : '') : null, lay: known ? lay : null };
}

export const argsWGSL = /* wgsl */ `
${BUF}
@group(0) @binding(0) var<storage, read_write> sps: SpsBuf;
@group(0) @binding(1) var<storage, read_write> ind: array<u32, 4>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) k: u32) {
  let c = atomicLoad(&sps.cnt); let n = min(c, sps.cap); let g = (n + 63u) / 64u;
  if (k == 0u) { ind[0] = g; ind[1] = 1u; ind[2] = 1u; ind[3] = c; sps.spare = c; }
  let h = sps.d[3].z;
  for (var q = k; q < g && q < 4096u; q += 64u) {
    sps.d[h + 2u * q] = vec4u(${hx(MAGIC[0])}, sps.d[2].y - h + q * 64u, min(64u, n - q * 64u), ${hx(MAGIC[1])});
    sps.d[h + 2u * q + 1u] = vec4u(sps.d[1].x - h, 0u, 0u, 0u);
  }
}`;
