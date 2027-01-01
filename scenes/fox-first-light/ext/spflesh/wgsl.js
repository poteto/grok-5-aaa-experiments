export function parse(src) {
  const code = src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
  const fns = new Map(),
    re = /((?:@\w+(?:\s*\([^()]*\))?\s*)*)\bfn\s+(\w+)\s*\(([^)]*(?:\([^)]*\)[^)]*)*)\)\s*(?:->\s*([^{]+?))?\s*\{/g;
  let m;
  while ((m = re.exec(code))) {
    const o = re.lastIndex;
    let i = o,
      d = 1;
    while (d && i < code.length) {
      const c = code[i++];
      if (c === '{') d++;
      else if (c === '}') d--;
    }
    fns.set(m[2], {
      name: m[2],
      attr: m[1].trim(),
      args: m[3],
      ret: m[4] || '',
      a: m.index,
      b: i,
      body: code.slice(o, i - 1),
      head: code.slice(m.index, o),
    });
    re.lastIndex = i;
  }
  return { code, fns };
}

const fail = (s) => {
  throw new Error('anchor: ' + s);
};
export const need = (v, s) => v || fail(s);

function close(s, i, a = '[', b = ']') {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === a) d++;
    else if (s[k] === b && !--d) return k;
  }
  fail('bracket');
}

export function accesses(body, base) {
  const out = [],
    re = /\bwk\s*\[/g;
  let m;
  while ((m = re.exec(body))) {
    const s = m.index + m[0].length - 1,
      e = close(body, s),
      x = body.slice(s + 1, e).trim();
    if (
      /&\s*$/.test(body.slice(Math.max(0, m.index - 4), m.index)) &&
      !/&&\s*$/.test(body.slice(Math.max(0, m.index - 4), m.index))
    )
      fail('pointer into wk');
    let node, row, q;
    if (base && x === base.v) {
      node = base.node;
      row = 0;
    } else if (base && (q = new RegExp('^' + base.v + '\\s*\\+\\s*(.+)$').exec(x))) {
      node = base.node;
      row = q[1];
    } else if ((q = /^(.+?)\s*\*\s*W\s*(?:\+\s*(.+))?$/.exec(x))) {
      node = q[1];
      row = q[2] ?? 0;
      if (/[-+*/]/.test(node.replace(/\([^()]*\)|\[[^\[\]]*\]/g, ''))) fail('wk[' + x + ']');
    } else fail('wk[' + x + ']');
    if (typeof row === 'string') {
      row = row.trim();
      if (/^\d+u?$/.test(row)) row = parseInt(row);
    }
    const tail = /^\s*((?:\.\w+|\[[^\]]*\])*)\s*((?:[-+*/%&|^]|<<|>>)?=|\+\+|--)(?!=)/.exec(body.slice(e + 1, e + 64));
    out.push({ at: m.index, end: e + 1, node, row, write: !!tail, plain: !!tail && !tail[1] && tail[2] === '=' });
    re.lastIndex = e;
  }
  return out;
}

export function baseOf(body, args = '', given = null) {
  const q = /let\s+(\w+)\s*(?::\s*u32)?\s*=\s*(\w+)\s*\*\s*W\s*;/.exec(body);
  if (q) return { v: q[1], node: q[2] };
  const a = given || /(?:^|,)\s*(o)\s*:\s*u32/.exec(args)?.[1];
  return a ? { v: a, node: `(${a} / W)`, param: true } : null;
}

function constants(code) {
  const C = new Map();
  for (const m of code.matchAll(
    /(?:^|[;}\n])\s*const\s+(\w+)\s*(?::\s*(?:u32|i32|f32))?\s*=\s*(-?[\d.]+(?:e-?\d+)?)[uif]?\s*;/g,
  ))
    C.set(m[1], +m[2]);
  return C;
}
const COMP = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const params = (f) =>
  f.args
    .split(',')
    .map((s) => s.split(':')[0].trim())
    .filter(Boolean);

const flat = (s, C) =>
  s
    .replace(/\s+/g, '')
    .replace(/(?<![\w.])[A-Za-z_]\w*/g, (w) =>
      C.has(w) && !['W', 'M'].includes(w) ? String(C.get(w)) + (Number.isInteger(C.get(w)) ? 'u' : '') : w,
    );
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const num = (s) => parseFloat(s);

function bindings(code) {
  const B = {};
  for (const m of code.matchAll(/((?:@\w+\s*\([^)]*\)\s*)+)var\s*(?:<([^>]*)>)?\s*(\w+)\s*:\s*([^;]+);/g)) {
    const g = /@group\(\s*(\d+)/.exec(m[1]),
      b = /@binding\(\s*(\d+)/.exec(m[1]);
    need(g && b, 'binding');
    B[m[3]] = { group: +g[1], at: +b[1], space: (m[2] || '').replace(/\s+/g, ''), type: m[4].replace(/\s+/g, '') };
  }
  return B;
}
export const BIND = [
  ['skin', 'storage,read_write', 'array<vec4f>'],
  ['tail', 'storage,read_write', 'array<vec4f>'],
  ['nd', 'storage,read', 'array<vec4u>'],
  ['ed', 'storage,read', 'array<u32>'],
  ['wk', 'storage,read_write', 'array<vec4f>'],
  ['mp', 'storage,read', 'array<vec2u>'],
];

const ND = String.raw`nd\[(\w+)\*(\d+)u?(?:\+(\d+)u?)?\]`;
const nfOf = (F, C) => {
  const f = F.get('nf');
  if (!f) return null;
  const [i, r] = params(f),
    m = new RegExp(String.raw`^returnbitcast<vec4f>\(nd\[${i}\*(\d+)u?\+${r}\]\);$`).exec(flat(f.body, C));
  return m ? +m[1] : null;
};

function meanOf(f, C) {
  const [i, r] = params(f);
  if (!r || params(f).length !== 2) return null;
  const t = flat(f.body, C);
  const q = new RegExp(
    String.raw`^let(\w+)=${ND};var(\w+)(?::vec4f)?=vec4f\(0(?:\.0*)?f?\);for\(var(\w+)(?::u32)?=0u?;\6<min\(\1\.([xyzw]),(\d+)u?\);\6(?:\+\+|\+=1u?)\)\{\5\+=wk\[ed\[\1\.([xyzw])\+\6\]\*W\+${r}\];\}return\5/f32\(max\(\1\.\7,1u?\)\);$`,
  ).exec(t);
  if (!q || q[2] !== i) return null;
  return { NR: +q[3], row: +(q[4] || 0), count: COMP[q[7]], cap: +q[8], start: COMP[q[9]] };
}

function stepOf(f, F, C, means) {
  const ps = params(f);
  if (ps.length !== 3 || f.ret) return null;
  const [i, a, b] = ps,
    t = flat(f.body, C);
  const A = esc(`wk[${i}*W+${a}]`),
    B = esc(`wk[${i}*W+${b}]`);
  const q = new RegExp(
    String.raw`^if\(${i}>=M\)\{return;\}let(\w+)=${A};(?:if\((.*?)\)\{${B}=\1;return;\})?${B}=mix\(\1,(\w+)\(${i},${a}\),([\d.]+(?:e-?\d+)?)[uf]?\);$`,
  ).exec(t);
  if (!q || !means.has(q[3])) return null;
  const G = means.get(q[3]),
    lam = num(q[4]);
  if (!(lam > 0 && lam <= 1)) return null;
  let pin = null,
    none = false;
  for (const c of q[2] ? q[2].split('||') : []) {
    let m;
    if (
      (m = new RegExp(String.raw`^${ND}\.([xyzw])==0u?$`).exec(c)) &&
      m[1] === i &&
      +m[2] === G.NR &&
      +(m[3] || 0) === G.row &&
      COMP[m[4]] === G.count
    ) {
      none = true;
      continue;
    }
    if (!pin && (m = new RegExp(String.raw`^nf\(${i},(\d+)u?\)\.([xyzw])<=0(?:\.0*)?f?$`).exec(c))) {
      pin = 4 * +m[1] + COMP[m[2]];
      continue;
    }
    if (
      !pin &&
      (m = new RegExp(String.raw`^bitcast<f32>\(${ND}\.([xyzw])\)<=0(?:\.0*)?f?$`).exec(c)) &&
      m[1] === i &&
      +m[2] === G.NR
    ) {
      pin = 4 * +(m[3] || 0) + COMP[m[4]];
      continue;
    }
    return null;
  }
  return { fn: f.name, mean: q[3], lam, pin, none, G };
}

export function describe(src) {
  const P = parse(src),
    F = P.fns,
    C = constants(P.code);
  const konst = (n) => {
    need(Number.isInteger(C.get(n)), n);
    return C.get(n);
  };
  const D = { P, C, M: konst('M'), W: konst('W'), H: C.get('H'), stages: [], smooth: new Map(), drop: new Set() };
  const B = bindings(P.code);
  need(Object.keys(B).length === BIND.length, 'bindings');
  BIND.forEach(([n, space, type], k) => {
    const b = need(B[n], 'binding ' + n);
    need(
      b.group === 0 &&
        b.at === k &&
        (b.space === space || (space === 'storage,read' && b.space === 'storage')) &&
        b.type === type,
      'binding ' + n,
    );
  });
  need(!/\bvar\s*<\s*workgroup\s*>/.test(P.code) && !/\boverride\b/.test(P.code), 'workgroup memory');
  const means = new Map(),
    steps = new Map();
  for (const f of F.values())
    if (!f.attr) {
      const g = meanOf(f, C);
      if (g) means.set(f.name, g);
    }
  need(means.size, 'neighbour mean');
  for (const f of F.values())
    if (!f.attr) {
      const s = stepOf(f, F, C, means);
      if (s) steps.set(f.name, s);
    }
  need(steps.size, 'smoothing step');
  for (const f of F.values()) {
    if (!f.attr) continue;
    const w = need(
      /^@compute\s*@workgroup_size\(\s*(\w+?)u?\s*(?:,\s*1u?\s*,\s*1u?\s*)?\)$/.exec(f.attr) ||
        /^@workgroup_size\(\s*(\w+?)u?\s*\)\s*@compute$/.exec(f.attr),
      'entry ' + f.name,
    );
    f.wg = /^\d+$/.test(w[1]) ? +w[1] : C.get(w[1]);
    need(f.wg > 0, 'workgroup of ' + f.name);
    f.gid = need(
      /^@builtin\(\s*global_invocation_id\s*\)\s*(\w+)\s*:\s*vec3(<u32>|u),?$/.exec(f.args.trim()),
      f.name + ' args',
    )[1];
    const t = flat(f.body, C),
      calls = [...t.matchAll(new RegExp(String.raw`(\w+)\(${f.gid}\.x,(\d+)u?,(\d+)u?\);`, 'g'))];
    if (calls.length && calls.map((c) => c[0]).join('') === t && calls.every((c) => steps.has(c[1]))) {
      const S = calls.map((c) => ({ ...steps.get(c[1]), from: +c[2], to: +c[3] }));
      need(
        S.every((s) => s.fn === S[0].fn),
        f.name + ' mixes steps',
      );
      need(
        S.every((s) => s.from < D.W && s.to < D.W && s.from !== s.to) &&
          new Set(S.flatMap((s) => [s.from, s.to])).size === 2 * S.length,
        f.name + ' rows',
      );
      const s0 = S[0];
      if (D.G) need(JSON.stringify(D.G) === JSON.stringify(s0.G), 'two neighbour layouts');
      else D.G = s0.G;
      if (s0.pin !== null) {
        need(D.pin === undefined || D.pin === s0.pin, 'two pin fields');
        D.pin = s0.pin;
      }
      D.smooth.set(f.name, {
        fn: s0.fn,
        lam: s0.lam,
        pin: s0.pin !== null,
        rows: S.map((s) => s.from),
        tmp: S.map((s) => s.to),
      });
      D.drop.add(f.name);
      D.drop.add(s0.fn);
    } else D.stages.push(f.name);
  }
  need(D.smooth.size, 'smoothing passes');
  D.cap = D.G.cap;
  D.NR = D.G.NR;
  const nr = nfOf(F, C);
  if (F.has('nf')) need(nr === D.NR, 'node layout');
  const given = new Map();
  for (let pass = 0; pass < 3; pass++)
    for (const f of F.values()) {
      if (D.drop.has(f.name)) continue;
      const b = baseOf(f.body, f.args, given.get(f.name));
      if (!b) continue;
      for (const c of f.body.matchAll(new RegExp(`\\b(\\w+)\\s*\\(([^()]*(?<![\\w.])${b.v}(?!\\w)[^()]*)\\)`, 'g'))) {
        const h = F.get(c[1]);
        if (!h || h.gid || D.drop.has(h.name)) continue;
        const k = c[2]
          .split(',')
          .map((x) => x.trim())
          .indexOf(b.v);
        if (k >= 0 && params(h)[k]) given.set(h.name, params(h)[k]);
      }
    }
  for (const f of F.values()) {
    if (D.drop.has(f.name)) continue;
    for (const d of D.drop) need(!new RegExp('\\b' + d + '\\s*\\(').test(f.body), f.name + ' calls ' + d);
    f.base = baseOf(f.body, f.args, given.get(f.name));
    f.acc = accesses(f.body, f.base);
    for (const a of f.acc) if (typeof a.row === 'number') need(a.row < D.W, 'row ' + a.row);
    need((f.body.match(/\bwk\b/g) || []).length === f.acc.length, f.name + ' uses wk');
  }
  return D;
}

export function skinOf(D, name) {
  const f = D.P.fns.get(name);
  if (!f?.base || f.base.param) return null;
  const t = flat(f.body, D.C),
    i = f.base.node,
    o = f.base.v;
  const pm = /let(\w+)=\((\w+)\*vec4f\((\w+)\.xyz,1(?:\.0*)?f?\)\)\.xyz;/.exec(t);
  if (!pm) return null;
  const [, p, A, X] = pm;
  const row = (v) => {
    const m = new RegExp(String.raw`let${v}=nf\(${i},(\d+)u?\);`).exec(t);
    return m ? +m[1] : -1;
  };
  const xr = row(X);
  if (xr < 0) return null;
  const out = new RegExp(String.raw`wk\[${o}(?:\+(\d+)u?)?\]=vec4f\(${p},`).exec(t);
  if (!out) return null;
  const loop = new RegExp(
    String.raw`for\(var(\w+)=0u?;\1<4u?;\1\+\+\)\{let(\w+)=(\w+)\[\1\];if\(\2<=0(?:\.0*)?\)\{continue;\}let(\w+)=(\w+)\[\1\];let(\w+)=bm\(\4\);${A}\+=\6\*\2;`,
  ).exec(t);
  if (!loop) return null;
  const wr = row(loop[3]);
  if (wr < 0) return null;
  const bm = new RegExp(
    String.raw`let${loop[5]}=\(vec4u\(${ND}\.([xyzw])\)>>vec4u\(0u?,8u?,16u?,24u?\)\)&vec4u\(255u?\);`,
  ).exec(t);
  if (!bm || bm[1] !== i || +bm[2] !== D.NR) return null;
  if (
    !new RegExp(
      String.raw`var${A}=mat4x4f\(vec4f\(0(?:\.0*)?\),vec4f\(0(?:\.0*)?\),vec4f\(0(?:\.0*)?\),vec4f\(0(?:\.0*)?\)\);`,
    ).test(t)
  )
    return null;
  if ((t.match(new RegExp(String.raw`(?<![\w.])${A}(?:\[[^\]]*\])?(?:\.\w+)?[-+*/]?=(?!=)`, 'g')) || []).length !== 1)
    return null;
  const B = D.P.fns.get('bm');
  if (!B) return null;
  const b = params(B)[0];
  if (
    flat(B.body, D.C).replace(/(\d)u/g, '$1') !==
    `returnmat4x4f(tail[4*${b}],tail[4*${b}+1],tail[4*${b}+2],tail[4*${b}+3]);`
  )
    return null;
  return { lin: +(out[1] || 0), X: 4 * xr, w: 4 * wr, b: 4 * +(bm[3] || 0) + COMP[bm[4]] };
}

export function usage(D, name, seen = new Set()) {
  const f = D.P.fns.get(name),
    R = new Set(),
    Wr = new Set();
  let cross = false,
    dyn = [];
  const via = new Set();
  if (!f || seen.has(name)) return { R, Wr, cross, dyn, via };
  seen.add(name);
  for (const a of f.acc || []) {
    if (typeof a.row !== 'number') {
      dyn.push([name, a.row]);
      continue;
    }
    if (!a.write || !a.plain) R.add(a.row);
    if (a.write) Wr.add(a.row);
    if (f.gid && a.node !== f.base?.node) cross = true;
  }
  for (const h of D.P.fns.values()) {
    if (h === f || h.gid || D.drop.has(h.name)) continue;
    const calls = [...f.body.matchAll(new RegExp('\\b' + h.name + '\\s*\\(([^()]*)\\)', 'g'))];
    if (!calls.length) {
      if (new RegExp('\\b' + h.name + '\\s*\\(').test(f.body)) {
        const u = usage(D, h.name, seen);
        u.R.forEach((r) => {
          R.add(r);
          via.add(r);
        });
        u.Wr.forEach((r) => via.add(r));
        u.Wr.forEach((r) => Wr.add(r));
        cross ||= u.cross;
        dyn.push(...u.dyn);
      }
      continue;
    }
    const u = usage(D, h.name, new Set(seen));
    u.R.forEach((r) => {
      R.add(r);
      via.add(r);
    });
    u.Wr.forEach((r) => via.add(r));
    u.Wr.forEach((r) => Wr.add(r));
    cross ||= u.cross;
    const params = h.args.split(',').map((s) => s.split(':')[0].trim());
    for (const [hn, row] of u.dyn) {
      const k = hn === h.name ? params.indexOf(row) : -1;
      if (k < 0) {
        dyn.push([hn, row]);
        continue;
      }
      for (const c of calls) {
        const v = (c[1].split(',')[k] || '').trim();
        if (/^\d+u?$/.test(v)) {
          R.add(parseInt(v));
          via.add(parseInt(v));
        } else dyn.push([name, v]);
      }
    }
  }
  return { R, Wr, cross, dyn, via };
}

export function rewrite(f, at, drop = () => false, sub = null) {
  let o = '',
    p = 0;
  const b = f.body;
  for (const a of f.acc || []) {
    if (a.at < p) continue;
    o += b.slice(p, a.at);
    if (a.write && typeof a.row === 'number' && drop(a.row)) {
      if (!a.plain) fail('partial write');
      const e = b.indexOf(';', a.end);
      p = e + 1;
      continue;
    }
    const r = sub && sub(a);
    o += r || at(a.node, a.row);
    p = a.end;
  }
  return o + b.slice(p);
}
