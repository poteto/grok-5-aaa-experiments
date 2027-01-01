//
//
//
//
//
import PLAN from './brisk-fit-train-plan.js';
import {
  strip,
  no,
  stmts,
  decls,
  norm,
  close,
  split,
  idents,
  rename,
  writes,
  expr,
  facts,
  walk,
  deadStores,
  merge,
  typer,
  text,
  oneOf,
  flush,
} from './brisk-fit-wgsl.js';

const FARBIT = 8192,
  FLAG = 'bfFar',
  NEW = 32;
const FSRE = /(@diagnostic\([^)]*\)\s*)?(?:@fragment\s+fn\s+fs|fn\s+rlFs0)\s*\(\s*i\s*:\s*VO\s*\)\s*->\s*GOut\s*\{/;

function parts(code, lib) {
  if (!code.startsWith(lib)) no('library');
  const f = FSRE.exec(code.slice(lib.length)) || no('layout');
  const at = lib.length + f.index,
    open = at + f[0].length - 1,
    e = close(code, open);
  //
  const vs = /@vertex\s+fn\s+vsShadow\b/.exec(code.slice(lib.length, at));
  let a = vs ? close(code, code.indexOf('{', lib.length + vs.index)) + 1 : code.indexOf('const RL_CANVAS', lib.length);
  if (a < 0 || a > at) no('layout');
  const head = code.slice(0, a),
    D = decls(strip(code.slice(a, at)));
  //
  const V = norm(strip(head.slice(lib.length)));
  if (!/\.mat=\w+\.mat;/.test(V) || (V.match(/\.mat(\.\w+)?=(?!=)|\.bi(\.\w+)?=(?!=)/g) || []).length !== 2)
    no('vertex stage');
  const veh = /let (\w+)=\(\w+\.ii>>8u\)&15u;/.exec(V)?.[1];
  if (!veh || !new RegExp(`\\.bi=vec3u\\(\\w+,${veh},\\w+\\);`).test(V)) no('vertex stage');
  for (const m of V.matchAll(/(?<![\w])(?:\w+\.)?ii\b(.{0,12})/g))
    if (!/^(:u32|&255u|&4096u|>>8u\)&15u)/.test(m[1])) no('instance index');
  return {
    lib,
    head,
    D,
    body: strip(code.slice(open + 1, e)),
    tail: code.slice(e + 1),
    slim: !f[0].includes('@fragment'),
  };
}

//
function carry(P) {
  let { head, tail } = P;
  const bit = '((v.ii >> 13u) & 1u)';
  const addField = (src, name) => {
    const m = new RegExp(`struct\\s+${name}\\s*\\{`).exec(src) || no('layout');
    const e = close(src, m.index + m[0].length - 1);
    const loc = Math.max(-1, ...[...src.slice(m.index, e).matchAll(/@location\((\d+)\)/g)].map((x) => +x[1])) + 1;
    if (loc > 15) no('layout');
    return src.slice(0, e).replace(/[\s,]*$/, '') + `, @location(${loc}) @interpolate(flat) bfF: u32 ` + src.slice(e);
  };
  if (P.slim) {
    const VSP = '(o.bi.z << 20u))',
      FSP = 'return rlFs0(i);',
      BIM = 's.id.y & 65535u';
    if ([VSP, FSP, BIM].every((x) => tail.includes(x)))
      return {
        head,
        fs: 'fn rlFs0(i: VO) -> GOut {',
        tail: tail
          .replace(VSP, `(o.bi.z << 20u) | (${bit} << 15u))`)
          .replace(BIM, 's.id.y & 32767u')
          .replace(FSP, `${FLAG} = (s.id.y & 32768u) != 0u; ${FSP}`),
      };
    const v = /@vertex\s+fn\s+vs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)\s*\{/.exec(tail),
      g = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*GOut\s*\{/.exec(tail);
    if (!v || !g || v[3] !== g[2]) no('layout');
    let src = addField(head + '\u0001' + tail, v[3]);
    [head, tail] = src.split('\u0001');
    //
    const c = tail.indexOf(`return ${v[3]}(`);
    if (c >= 0) {
      const e = close(tail, c + 7 + v[3].length, '(', ')');
      tail = tail.slice(0, e) + ', 0u' + tail.slice(e);
    }
    tail = tail.replace(v[0], `fn bfVs0(${v[1]}: ${v[2]}) -> ${v[3]} {`);
    const k = tail.indexOf(g[0]) + g[0].length;
    tail =
      tail.slice(0, k) +
      ` ${FLAG} = ${g[1]}.bfF != 0u;` +
      tail.slice(k) +
      `\n@vertex fn vs(v: ${v[2]}) -> ${v[3]} { var o = bfVs0(v); o.bfF = ${bit}; return o; }\n`;
    return { head, fs: 'fn rlFs0(i: VO) -> GOut {', tail };
  }
  const v = /@vertex\s+fn\s+vs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*VO\s*\{/.exec(head) || no('layout');
  head =
    addField(head, 'VO').replace(v[0], `fn bfVs0(${v[1]}: ${v[2]}) -> VO {`) +
    `\n@vertex fn vs(v: ${v[2]}) -> VO { var o = bfVs0(v); o.bfF = ${bit}; return o; }\n`;
  return {
    head,
    fs: '@diagnostic(off, derivative_uniformity) @fragment fn fs(i: VO) -> GOut {\n' + `${FLAG} = i.bfF != 0u;`,
    tail,
  };
}
const join = (P, D, body) => {
  const C = carry(P);
  return (
    C.head +
    '\n' +
    D.map((d) => d.t).join('\n') +
    `\nvar<private> ${FLAG}: bool;\n` +
    C.fs +
    '\n' +
    body +
    '\n}' +
    C.tail
  );
};

//
function differ(A, B, skip = () => false) {
  const have = new Map(A.filter((d) => d.n).map((d) => [d.n, d])),
    R = new Set(),
    L = B.filter((d) => d.n && !skip(d.n) && have.has(d.n));
  for (const d of L) {
    const h = have.get(d.n);
    if (h.t !== d.t && norm(h.t) !== norm(d.t)) R.add(d.n);
  }
  for (let g = R.size > 0; g;) {
    g = false;
    for (const d of L)
      if (!R.has(d.n) && [...(d.ids ||= idents(d.t))].some((n) => R.has(n))) {
        R.add(d.n);
        g = true;
      }
  }
  return R;
}
//
function unite(A, B, body, tag, skip = () => false) {
  const have = new Map(A.filter((d) => d.n).map((d) => [d.n, d])),
    D = [...A],
    R = new Map(),
    X = differ(A, B, skip);
  const L = B.filter((d) => d.n && !skip(d.n));
  for (const d of L)
    if (X.has(d.n)) {
      if (d.k === 'var' && !d.priv) no('binding differs: ' + d.n);
      R.set(d.n, d.n + tag);
    }
  for (const d of L)
    if (R.has(d.n) || !have.has(d.n)) {
      const x = { ...d, ids: null, n: R.get(d.n) || d.n, t: rename(d.t, R), b: rename(d.b, R) };
      D.push(x);
      have.set(x.n, x);
    }
  return { D, body: rename(body, R) };
}

//
//
const input = (mid, sub, car) => {
  const v = { 'i.mat.x': mid, '@m': mid };
  if (sub !== undefined) v['i.mat.y'] = sub;
  if (car !== undefined) {
    v['i.bi.y'] = car;
    v['@c'] = car;
  }
  return v;
};

function ctxOf(P, K) {
  if (P.M) return P;
  P.M = facts(P.D, K);
  const f = P.M.F.get('rlInC') || no('rlInC');
  P.inC = f;
  P.memo = new Map();
  P.fl = null;
  P.cuts = new Map();
  return P;
}
//
function libOf(P, v) {
  const key = v['@m'] + '.' + v['i.mat.y'] + '.' + v['@c'];
  let r = P.memo.get(key);
  if (r) return r;
  const f = P.inC,
    mt = f.P[0][0],
    H = f.P.find((p) => p[1] === 'Vh')?.[0];
  const s = { [mt + '.x']: v['@m'] };
  if (v['i.mat.y'] !== undefined) s[mt + '.y'] = v['i.mat.y'];
  if (H && v['@c'] !== undefined) s[H + '.b.w'] = v['@c'];
  const out = [];
  try {
    if (!P.fl) {
      const o = /(\w+)\.fl\s*=\s*(\w+)\.w\s*;/.exec(f.body),
        root = o?.[1] || /var\s+(\w+)\s*:\s*RlIn/.exec(f.body)?.[1] || 'o',
        fl = o?.[2] || 'fl';
      const body = f.body.replace(
        new RegExp(`(?<![\\w.])${fl}\\s*=\\s*vec4f?\\s*(?:<f32>)?\\s*\\(([^;]*)\\)\\s*;`, 'g'),
        (t, a) => {
          const A = split(a),
            w = A[A.length - 1];
          return `${fl}W = ${/^\d*\.?\d+$/.test(w) && (A.length === 2 || A.length === 4) ? (+w > 0 ? 1 : 0) : 'bfU'};`;
        },
      );
      const W = writes(body);
      P.fl = {
        root,
        fl,
        body,
        ok:
          !!o &&
          W.filter(([n, q]) => n === root && q === '.fl').length === 1 &&
          !W.some(([n, q]) => n === fl || (n === root && (q === '' || q === '*'))),
      };
    }
    const { root, fl, body, ok } = P.fl;
    walk(body, [s], {
      M: P.M,
      dry: 1,
      vars: new Set([fl + 'W']),
      track: new Set([root + '.id']),
      ret: (e, L) => out.push(...(e?.names?.length === 1 && e.names[0] === root ? L : [{}])),
    });
    r = {
      ids:
        out.length && out.every((x) => typeof x[root + '.id'] === 'number')
          ? [...new Set(out.map((x) => x[root + '.id']))]
          : null,
      flat: ok && out.length > 0 && out.every((x) => x[fl + 'W'] === 1),
      full: ok && out.length > 0 && out.every((x) => x[fl + 'W'] === 0),
    };
  } catch {
    r = { ids: null, flat: false, full: false };
  }
  P.memo.set(key, r);
  return r;
}

//
const folder = (M) => (t, S) => {
  if (!t.includes('*') && !t.includes('select')) return t;
  const known = (n) => {
    const x = S[0][n];
    return typeof x === 'number' && S.every((v) => v[n] === x) ? x : undefined;
  };
  t = t.replace(/(?<![\w.])select\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*([^()]*)\)/g, (all, x, y, c) => {
    const e = expr(c),
      v = e.f(S[0], M);
    return typeof v === 'boolean' && S.every((s) => e.f(s, M) === v) ? (v ? y : x) : all;
  });
  t = t.replace(/\s*\*\s*\(1\.0\s*-\s*[\d.]+\s*\*\s*(\w+)\)/g, (all, n) => (known(n) === 0 ? '' : all));
  t = t.replace(/^(?<![\w.])(\w+)\s*\*=\s*(\w+);$/, (all, a, n) => (known(n) === 1 ? '' : all));
  return t.replace(/\s*\*\s*([A-Za-z_]\w*)(?=\s*[,;)]|\s*\*)/g, (all, n, at, str) =>
    known(n) === 1 && /[\w)\]]\s*$/.test(str.slice(Math.max(0, at - 8), at)) ? '' : all,
  );
};

function cut(P, S, each) {
  const key = S.map((v) => v['@m'] + '.' + v['i.mat.y'] + '.' + v['@c']).join();
  let r = P.cuts.get(key);
  if (!r) {
    const E = [];
    E.known = [];
    r = { t: cut0(P, S, E), E };
    P.cuts.set(key, r);
  }
  if (each) {
    each.push(...r.E);
    if (each.known) each.known.push(...r.E.known);
  }
  return r.t;
}
function cut0(P, S, each) {
  const M = P.M;
  const L = S.map((v) => {
    const r = libOf(P, v);
    return { ...M.init, ...v, ...(r.ids ? { '@i': oneOf(r.ids) } : {}) };
  });
  const bind = (s, L) => {
    if (s.e === undefined) return null;
    let m = /^vec4u\(\s*(\w+)\s*,\s*i\.mat\.yzw\s*\)$/.exec(s.e);
    if (m)
      return L.map((v) => {
        const g = {};
        if (v[m[1]] !== undefined) g[s.n + '.x'] = v[m[1]];
        if (v['i.mat.y'] !== undefined) g[s.n + '.y'] = v['i.mat.y'];
        return g;
      });
    if (/^rlInC\s*\(/.test(s.e))
      return L.map((v) => {
        const g = {};
        if (v['@i'] !== undefined) g[s.n + '.id'] = v['@i'];
        return g;
      });
    return null;
  };
  return walk(P.body, L, { M, bind, vars: new Set(), each, fold: folder(M) }).t;
}

const effect = (e, M) => {
  if (!e || !e.includes('(')) return false;
  const q = M.reach(e);
  return q.W.size > 0 || q.odd;
};
const reads = (t, n) => idents(t).has(n);

//
function unused(b, M) {
  const S = stmts(b).slice();
  for (let i = 0; i + 1 < S.length; i++) {
    //
    const s = S[i],
      m =
        s.k === 'decl' &&
        s.w === 'var' &&
        s.e === undefined &&
        S[i + 1].k === 'st' &&
        /^(\w+)\s*=\s*([^=][\s\S]*);$/.exec(S[i + 1].t);
    if (m && m[1] === s.n && !S.slice(i + 2).some((x) => writes(x.t).some(([n]) => n === s.n))) {
      const c = /^(\w+)\s*\(/.exec(m[2]);
      S.splice(i, 2, stmts(`let ${s.n}${s.ty && M.F.get(c?.[1])?.ret !== s.ty ? ': ' + s.ty : ''} = ${m[2]};`)[0]);
    }
  }
  const keep = S.slice();
  for (let i = S.length - 1; i >= 0; i--) {
    const s = S[i];
    if (s.k === 'blk') {
      const t = unused(s.b, M);
      keep[i] = t ? { t: `{${t}}` } : null;
      continue;
    }
    if (s.k !== 'decl') continue;
    if (keep.slice(i + 1).some((x) => x && reads(x.t, s.n)) || effect(s.e, M)) continue;
    keep[i] = null;
  }
  return text(keep.filter(Boolean));
}
const tidy = (P, S) => unused(deadStores(cut(P, S), 's', P.M).t, P.M);

//
const inSeen = (P, S) => {
  const f = P.inC,
    mt = f.P[0][0],
    I = [...new Set(S.map((v) => v['@m']))],
    key = 'in' + I;
  if (!P.cuts.has(key))
    P.cuts.set(
      key,
      norm(
        walk(
          f.body,
          I.map((m) => ({ [mt + '.x']: m })),
          { M: P.M, vars: new Set() },
        ).t,
      ),
    );
  return P.cuts.get(key);
};

function both(N, nb, F, fb, S) {
  if (N.head.slice(N.lib.length) !== F.head.slice(F.lib.length) || N.tail !== F.tail) no('stages differ');
  const one = inSeen(N, S) === inSeen(F, S);
  const U = unite(N.D, F.D, fb, 'Bf', (n) => n === 'rlInL' || (one && n === 'rlInC'));
  let body;
  try {
    body = merge(nb, U.body, FLAG, typer(U.D, nb + '\n' + U.body));
  } catch {
    body = `if (${FLAG}) {\n${U.body}\n} else {\n${nb}\n}`;
  }
  return join(N, U.D, body);
}

//
const FLAT = /^if\(I\.fl>0\.0\)\{[^}]*\}else\{(s=(?:matSurface|rlFar)\(id,I\.m\);)\}$/;
function lcs(a, b) {
  const n = a.length,
    m = b.length,
    L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)),
    o = [];
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  for (let i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && a[i] === b[j]) o.push([i++, j++]);
    else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) o.push([i++, -1]);
    else o.push([-1, j++]);
  }
  return o;
}
const cond = (ids, on) => ids.map((k) => `i.mat.x ${on ? '==' : '!='} ${k}u`).join(on ? ' || ' : ' && ');

//
function view(P, S) {
  const each = [];
  each.known = [];
  cut(P, S, each);
  const T = stmts(P.body),
    L = [];
  //
  const live = deadStores(each.map((t, i) => `bf${i}_;\n${t}`).join('\n'), 's', P.M)
    .t.split(/^bf\d+_;$/m)
    .slice(1);
  if (live.length === each.length) live.forEach((t, i) => (each[i] = t.trim()));
  const full = S.every((v) => libOf(P, v).full),
    canon = (t) => (full ? norm(t).replace(FLAT, '$1') : norm(t));
  const val = (i, e) => (each.known[i] === undefined ? e : '#' + each.known[i]);
  const lifted = new Set(
    T.filter((s) => s.k === 'decl' && s.w === 'var' && s.e === undefined && s.ty && s.n !== 's' && s.n !== 'I').map(
      (s) => s.n,
    ),
  );
  //
  const used = new Set();
  for (let i = each.length - 1; i >= 0; i--) {
    const t = each[i];
    if (!t) continue;
    const q = stmts(t),
      d = q.length === 1 && q[0].k === 'decl' ? q[0] : null;
    if (d && !used.has(d.n) && !effect(d.e, P.M)) continue;
    if (d) each.used = (each.used || new Set()).add(i);
    for (const n of idents(t)) used.add(n);
  }
  each.forEach((t, i) => {
    if (!t) return;
    const q = stmts(t),
      d = q.length === 1 && q[0].k === 'decl' ? q[0] : null;
    if (d) {
      if (d.e === undefined && lifted.has(d.n)) return;
      L.push({ i, t, d, used: !!each.used?.has(i), k: d.e === undefined ? canon(t) : canon(`${d.n}=${val(i, d.e)};`) });
      return;
    }
    const m = /^(\w+)\s*=\s*([^=][\s\S]*);$/.exec(t);
    if (m && lifted.has(m[1])) {
      L.push({ i, t, k: canon(`${m[1]}=${val(i, m[2])};`), set: m[1] });
      return;
    }
    L.push({ i, t, k: canon(t) });
  });
  return { L, T, all: each.join('\n') };
}
//
function pair(A, B) {
  const dn = (V) => new Map(V.L.filter((x) => x.d || x.set).map((x) => [x.d ? x.d.n : x.set, x]));
  const a = dn(A),
    b = dn(B);
  const f = (V, W) => {
    const L = V.L.filter((x) => !x.d || x.used || W.get(x.d.n)?.used || W.get(x.d.n)?.set);
    return { ...V, L, key: L.map((x) => x.k).join('\n') };
  };
  return [f(A, b), f(B, a)];
}
const nameOfX = (x) => (x.d ? x.d.n : x.set);

/*                                                                  */
function agree(K, O, S, ids, all, tag) {
  if (inSeen(K, S) !== inSeen(O, S)) no('rlInC differs');
  //
  const X = differ(K.D, O.D, (n) => n === 'rlInC' || n === 'rlInL');
  if (X.size) {
    const seen = idents(cut(O, S));
    if ([...X].some((n) => seen.has(n))) {
      const U = unite(K.D, O.D, O.body, tag, (n) => n === 'rlInC' || n === 'rlInL');
      K.D = U.D;
      K.M = null;
      ctxOf(K, K.K);
      O = { ...O, D: U.D, body: U.body, M: null };
      ctxOf(O, K.K);
    }
  }
  const A0 = view(O, S),
    [A, B] = pair(A0, view(K, S));
  if (A.key === B.key) return;
  const others = all.filter((k) => !ids.includes(k));
  if (!others.length) no('bodies differ: ' + (A.L.find((x) => !B.L.some((y) => y.k === x.k))?.t || '').slice(0, 100));
  const on = cond(ids, true),
    off = others.length < ids.length ? cond(others, true) : cond(ids, false);
  const diff = lcs(
    A.L.map((x) => x.k),
    B.L.map((x) => x.k),
  );
  const lone = (V, side) =>
    new Map(
      diff
        .filter((p) => p[1 - side] < 0)
        .map((p) => V.L[p[side]])
        .filter((x) => x.d || x.set)
        .map((x) => [nameOfX(x), x]),
    );
  const la = lone(A, 0),
    lb = lone(B, 1);
  const type = typer([...K.D, ...O.D], A.all + '\n' + B.all);
  const tyOf = (d) => d.ty || (d.e !== undefined && type(d.e)) || no('declaration ' + d.n);
  const out = B.T.map((s) => s.t),
    ins = [];
  let pos = 0;
  for (const [x, y] of diff) {
    if (y >= 0) {
      const b = B.L[y];
      pos = b.i + 1;
      if (x >= 0) continue;
      if (b.d) {
        if (!la.has(b.d.n)) {
          if (effect(b.d.e, K.M)) no('declaration ' + b.d.n);
          continue;
        }
        if (b.d.e === undefined) no('declaration ' + b.d.n);
        out[b.i] = `var ${b.d.n}: ${tyOf(b.d)};\nif (${off}) { ${b.d.n} = ${b.d.e}; }`;
        continue;
      }
      if (b.i === B.T.length - 1) no('return differs');
      out[b.i] = `if (${off}) { ${B.T[b.i].t} }`;
      continue;
    }
    const a = A.L[x];
    if (a.d) {
      const n = a.d.n,
        b = lb.get(n);
      if (a.d.e === undefined) no('declaration ' + n);
      if (b) {
        pos = Math.max(pos, b.i + 1);
        ins.push([pos, '', `if (${on}) { ${n} = `, `${a.d.e}; }`]);
      } else if (B.T.some((s) => s.n === n)) no('declaration ' + n);
      else ins.push([pos, `var ${n}: ${tyOf(a.d)};\n`, `if (${on}) { ${n} = `, `${a.d.e}; }`]);
    } else {
      if (/^return\b/.test(a.t)) no('return differs');
      ins.push([pos, '', `if (${on}) { `, `${a.t} }`]);
    }
  }
  if (ins.length) {
    //
    const want = new Set(),
      todo = [...idents(ins.map((q) => q[3]).join('\n'))],
      by = new Map(O.D.filter((d) => d.n).map((d) => [d.n, d]));
    while (todo.length) {
      const n = todo.pop();
      if (by.has(n) && !want.has(n)) {
        want.add(n);
        todo.push(...idents(by.get(n).t));
      }
    }
    K.D = unite(
      K.D,
      O.D.filter((d) => want.has(d.n)),
      '',
      tag,
      (n) => n === 'rlInC' || n === 'rlInL',
    ).D;
  }
  const add = [];
  for (let i = 0; i <= out.length; i++) {
    for (const q of ins) if (q[0] === i) add.push(q[1] + q[2] + q[3]);
    if (i < out.length) add.push(out[i]);
  }
  K.body = add.join('\n');
  K.M = null;
  ctxOf(K, K.K);
  const [A2, C] = pair(A0, view(K, S));
  if (C.key !== A2.key)
    no(
      'bodies differ: ' +
        (
          A2.L.find((x) => !C.L.some((y) => y.k === x.k))?.t ||
          C.L.find((x) => !A2.L.some((y) => y.k === x.k))?.t ||
          'order'
        ).slice(0, 100),
    );
}

/*                                                            */
export function inputs(plan) {
  const o = new Map();
  if (plan.use)
    for (const m in plan.use)
      o.set(
        +m,
        plan.use[m].split(';').flatMap((g) => {
          const [c, l] = g.split(':');
          return l.split(',').map((s) => [+c, +s]);
        }),
      );
  else for (const m of plan.ids) o.set(m, null);
  return o;
}
/*                                                                            */
export const owner = (cars, k) => cars.findLast((g) => g.g.ids?.includes(k)) || cars.find((g) => !g.g.ids);

export function build(o) {
  const { groups, make, wgsl, lib, plan } = o;
  const cars = groups.filter((g) => !g.loco),
    iron = cars.find((g) => !g.g.ids) || no('groups');
  const from = (k) => owner(cars, k);
  const K = Object.fromEntries(Object.entries(lib.MAT).map(([k, v]) => ['MAT_' + k, v]));
  const nameOf = Object.fromEntries(Object.entries(lib.MAT).map(([k, v]) => [v, k]));
  const gen = (kind, code, g, canvas = '') => {
    const P = parts(make(kind, { lib: code, group: g, canvas }), code);
    P.K = K;
    return ctxOf(P, K);
  };
  const use = inputs(plan),
    ncar = o.ncars || 16;
  const every = oneOf(Array.from({ length: ncar - 2 }, (_, j) => j + 2));
  //
  const fine = (m, lvl) => {
    const u = use.get(m);
    return u && lvl ? u.map(([c, s]) => input(m, s, c)) : [input(m, undefined, every)];
  };
  const canvasOf = (u) => (u.g.name === 'cloth' ? o.canvas || '' : '');
  const old = new Map();
  const oldOf = (u) => old.get(u) || old.set(u, gen('cars', u.lib, u.g, canvasOf(u))).get(u);
  //
  const farLib = o.farLib || iron.lib,
    farCanvas = o.canvas || '';
  let OF;
  const oldFar = () => (OF ||= gen('far', farLib, undefined, farCanvas));
  const N = oldOf(iron);
  let F = gen('far', iron.lib, iron.g);
  const replaced = (P, S) => !/\b(matSurface|rlFar)\s*\(/.test(deadStores(cut(P, S), 's', P.M).t);
  const flap = o.flap || { mid: 20, sub: 3, car: o.carrier ?? 2 };
  //
  const cand = [...use.keys()].filter((m) => m >= NEW && m !== flap.mid && from(m) === iron).sort((a, b) => a - b);
  let own = cand.filter((m) => replaced(N, fine(m, 0)) && replaced(F, fine(m, 0)));
  let ownFine = false;
  if (own.length < cand.length) {
    const more = cand.filter(
      (m) => !own.includes(m) && use.get(m) && replaced(N, fine(m, 1)) && replaced(F, fine(m, 1)),
    );
    if (more.length) {
      own = [...own, ...more].sort((a, b) => a - b);
      ownFine = true;
    }
  }
  if (!own.length) own = cand;
  if (!own.length) no('no rebuilt surfaces');
  const SO = own.flatMap((m) => fine(m, ownFine));
  try {
    agree(F, oldFar(), SO, own, own, 'Bo');
  } catch {
    F = gen('far', iron.lib, undefined);
    agree(F, oldFar(), SO, own, own, 'Bo');
  }
  const ownCode = both(N, tidy(N, SO), F, tidy(F, SO), SO);
  const lvl = o.fine ?? 0;
  let ids = [...new Set([...[...use.keys()].filter((m) => !own.includes(m)), flap.mid])].sort((a, b) => a - b);
  const SK = (m) => [...(use.has(m) ? fine(m, lvl) : []), ...(m === flap.mid ? [input(m, flap.sub, flap.car)] : [])];
  const left = [];
  const attempt = (ids, extra) => {
    const S = ids.flatMap(SK),
      used = [...new Set(ids.map(from))];
    const need = new Set();
    let any = false;
    for (const v of S) {
      const r = libOf(oldFar(), v);
      if (!r.ids) any = true;
      else if (!r.flat) r.ids.forEach((i) => need.add(nameOf[i]));
    }
    const mats = [...new Set(used.flatMap((g) => g.g.mats))].filter(
      (m) => any || need.has(m) || lib.MAT[m] === undefined,
    );
    //
    for (const m of ['glass', 'castIron', 'iron'])
      if (
        !mats.includes(m) &&
        lib.MAT[m] !== undefined &&
        mats.filter((x) => lib.MAT_FAMILY?.[x] === 'metal').length < 2
      )
        mats.push(m);
    const code = wgsl(mats),
      canvas = ids.some((m) => canvasOf(from(m)) && (use.has(m) || !replaced(oldOf(from(m)), SK(m)))) ? o.canvas : '';
    //
    const wide = Array.from({ length: 256 }, (_, k) => k).filter(
      (k) => (extra || !own.includes(k)) && (k < 64 || ids.includes(k)) && used.includes(from(k)),
    );
    const g = { name: 'kept', ids: [...new Set([...wide, ...ids, ...(extra ? own : [])])], mats };
    if (g.ids.length < 2) g.ids.push(255);
    const KN = gen('cars', code, g, canvas),
      KF = gen('far', code, g, canvas),
      KF0 = { D: KF.D, body: KF.body };
    let far = true;
    try {
      agree(KF, oldFar(), S, ids, ids, 'Bf0');
    } catch {
      far = false;
      KF.D = KF0.D;
      KF.body = KF0.body;
      KF.M = null;
      ctxOf(KF, K);
    }
    used.forEach((u, j) => {
      const set = ids.filter((k) => from(k) === u);
      try {
        agree(KN, oldOf(u), set.flatMap(SK), set, ids, 'Bg' + j);
        if (!far) agree(KF, oldFar(), set.flatMap(SK), set, ids, 'Bg' + j);
      } catch (e) {
        e.group = u;
        throw e;
      }
    });
    return { code: both(KN, tidy(KN, S), KF, tidy(KF, S), S), mats };
  };
  let R;
  for (;;) {
    try {
      R = attempt(ids, false);
      break;
    } catch (e) {
      try {
        R = attempt(ids, true);
        break;
      } catch (e2) {
        //
        const u = e2.group || e.group;
        if (!u || left.length) throw e2;
        const rest = ids.filter((k) => from(k) !== u);
        if (!rest.length) throw e2;
        left.push(...ids.filter((k) => from(k) === u));
        ids = rest;
      }
    }
  }
  return { own: ownCode, kept: R.code, ownIds: own, ownFine, ids, left, mats: R.mats, fine: !!lvl, flap };
}

/*                                                                                            */
export function regroup(o) {
  const S = ((globalThis.__briskStats ||= {}).regroup = { on: 0, why: '' });
  const off = (why) => {
    S.on = 0;
    S.why = why;
    return null;
  };
  try {
    const { ctx, opt, par, addD, G } = o,
      q = ctx.query,
      E = ctx.engine,
      stride = o.stride;
    if (q?.get?.('brisk.regroup') === '0' || q?.get?.('brisk') === '0') return off('off');
    if (!PLAN?.use) return off('no plan');
    if (
      !o.apart ||
      !o.farOn ||
      opt.ref ||
      opt.dbg ||
      par('traingroup', 2) < 2 ||
      (o.lib.MAT_VERSION || 0) < 4 ||
      E?.isolate ||
      ctx.baking
    )
      return off('setup');
    //
    if (o.types.length > 16 || stride !== 48 || PLAN.cars !== o.types.map((t) => (t.haul ? 1 : 0)).join(''))
      return off('cars');
    const cars = opt.groups.filter((g) => !g.loco),
      NC = cars.length,
      iron = cars[NC - 1],
      ir = NC - 1;
    if (
      !iron ||
      iron.g.ids ||
      iron.g.name !== 'iron' ||
      cars.filter((g) => !g.g.ids).length !== 1 ||
      opt.groups.slice(0, -NC).some((g) => !g.loco) ||
      NC > 7
    )
      return off('groups');
    const wgsl = (f) => (o.wgsl ? o.wgsl(f) : o.lib.matWGSL(ctx, f));
    if (wgsl(iron.g.mats) !== iron.lib) return off('library');
    const fm = o.flapMesh,
      fp = fm.idx.a[0] * stride + 32,
      flap = { mid: fm.packed[fp], sub: fm.packed[fp + 1], car: o.carrier };
    for (let i = 0; i < fm.idx.n; i += 3) {
      const p = fm.idx.a[i] * stride + 32;
      if (fm.packed[p] !== flap.mid || fm.packed[p + 1] !== flap.sub) return off('flap');
    }
    const t0 = performance.now();
    const make = (kind, x) => o.trainShader(o.A3, kind, { ...opt, ...x });
    if (owner(cars, flap.mid).g.name !== 'cloth') return off('flap');
    let R;
    try {
      R = build({
        groups: opt.groups,
        make,
        wgsl,
        lib: o.lib,
        plan: PLAN,
        canvas: opt.canvas,
        flap,
        ncars: o.types.length,
        farLib: opt.lib,
      });
    } finally {
      flush();
    }
    const desc = (code) => ({
      ...o.common,
      code,
      castsDynamicShadow: false,
      ...G,
      bindGroup: G.bindGroup,
      draw: () => {},
    });
    const old = (k) => cars.indexOf(owner(cars, k));
    //
    const T = new Uint8Array(256);
    for (let k = 0; k < 256; k++) T[k] = 1 + NC + old(k);
    const use = inputs(PLAN),
      exact = new Map();
    const route = (k, b, fine) => {
      if (!use.has(k)) return;
      T[k] = b;
      if (fine) exact.set(k, new Set(use.get(k).map(([c, s]) => c * 256 + s)));
    };
    for (const k of R.ids) route(k, 1 + old(k), R.fine);
    for (const k of R.ownIds) route(k, 0, R.ownFine);
    const NB = 1 + 2 * NC,
      spare = [];
    let spareFar = null,
      broken = false;
    const oldPipe = (j) => {
      const c = cars[j],
        t = c.twin !== undefined ? cars.indexOf(opt.groups[c.twin]) : j;
      return (spare[t] ||= addD(
        desc(
          make('cars', { lib: cars[t].lib, group: cars[t].g, canvas: cars[t].g.name === 'cloth' ? opt.canvas : '' }),
        ),
      ));
    };
    const oldFar = () => (spareFar ||= addD(desc(o.trainShader(o.A3, 'far', opt))));
    const flapOld = !R.ids.includes(flap.mid);
    const loco = o.loco(),
      own = addD(desc(R.own)),
      kept = addD(desc(R.kept));
    //
    for (const k of R.left) {
      oldPipe(old(k));
      oldFar();
    }
    //
    const need = new Set([ir, ...R.ids.map(old)]);
    for (const d of [own, kept]) {
      const i = E?.pending?.indexOf(d.job) ?? -1;
      if (i < 0) continue;
      d.job = d.job.catch((e) => {
        console.warn('brisk regroup: ' + (e?.message || e));
        broken = true;
        off('compile');
        for (const j of need) oldPipe(j);
        oldFar();
        return Promise.all([...spare.filter(Boolean), spareFar].map((x) => x.job));
      });
      d.job.catch(() => {});
      E.pending[i] = d.job;
    }
    //
    const both = {
      get pipe() {
        return (broken || (own.pipe && kept.pipe)) && spare.every((x) => x.pipe) && (!spareFar || spareFar.pipe);
      },
    };
    const pipes = [...loco, ...cars.map((_, j) => (j === ir ? both : loco[0]))];
    Object.assign(S, {
      on: 1,
      own: R.ownIds.length,
      ids: R.ids.length,
      left: R.left.length,
      mats: R.mats.length,
      spare: 0,
      ms: Math.round(performance.now() - t0),
    });
    const put = (pass, d, n, at, ii) => {
      if (d?.pipe) {
        pass.setPipeline(d.pipe);
        pass.drawIndexed(n, 1, at, 0, ii);
      }
    };
    return {
      pipes,
      group(mesh, v) {
        if (v < 2) {
          const g = o.groupMesh(mesh, v);
          if (v === 1)
            g.forEach((r, j) => {
              if (r[1] && j !== ir) pipes[loco.length + j] = oldPipe(j);
            });
          return g;
        }
        const V = mesh.packed,
          I = mesh.idx.a,
          n = mesh.idx.n,
          key = new Uint16Array(n / 3),
          cnt = new Uint32Array(NB * 256 + 1);
        for (let i = 0; i < n / 3; i++) {
          const p = I[i * 3] * stride + 32,
            m = V[p];
          let b = T[m];
          if (exact.size && exact.has(m) && !exact.get(m).has(v * 256 + V[p + 1])) b = 1 + NC + old(m);
          const k = b * 256 + (b ? Math.min(31, m) * 8 + Math.min(7, V[p + 1]) : V[p + 1]);
          key[i] = k;
          cnt[k + 1]++;
        }
        for (let k = 0; k < NB * 256; k++) cnt[k + 1] += cnt[k];
        const out = Array.from({ length: NB }, (_, b) => [cnt[b * 256] * 3, (cnt[b * 256 + 256] - cnt[b * 256]) * 3]);
        for (let j = 0; j < NC; j++) {
          //
          if (out[1 + NC + j][1]) {
            S.spare += out[1 + NC + j][1] / 3;
            oldPipe(j);
            oldFar();
          }
        }
        const X = new Uint32Array(n);
        for (let i = 0; i < n / 3; i++) {
          const p = cnt[key[i]]++ * 3;
          X[p] = I[i * 3];
          X[p + 1] = I[i * 3 + 1];
          X[p + 2] = I[i * 3 + 2];
        }
        mesh.idx = { a: X, n };
        return out;
      },
      draw(pass, R2, ii, far) {
        const L = R2[2],
          at = R2[0],
          fi = far ? ii | FARBIT : ii;
        if (L[0][1]) put(pass, broken ? (far ? oldFar() : oldPipe(ir)) : own, L[0][1], at + L[0][0], broken ? ii : fi);
        if (!broken) {
          const n = L[NC][0] + L[NC][1] - L[1][0];
          if (n) put(pass, kept, n, at + L[1][0], fi);
        }
        for (let b = broken ? 1 : 1 + NC; b < NB; b++)
          if (L[b][1]) put(pass, far ? oldFar() : oldPipe((b - 1) % NC), L[b][1], at + L[b][0], ii);
      },
      flap(pass, c, ii, far) {
        if (broken || flapOld) put(pass, far ? oldFar() : oldPipe(old(flap.mid)), c[1], c[0], ii | 4096);
        else put(pass, kept, c[1], c[0], (far ? ii | FARBIT : ii) | 4096);
      },
    };
  } catch (e) {
    return off(String(e?.message || e));
  }
}
