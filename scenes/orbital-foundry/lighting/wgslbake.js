//
//
//

//
export function layoutOf(code, root = 'U') {
  return plainLayout(code, root) || anyLayout(code, root);
}

//
function anyLayout(code, root) {
  const C = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' '),
    defs = {},
    consts = {},
    alias = {},
    memo = new Map();
  for (const m of C.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g)) defs[m[1]] = m[2];
  for (const m of C.matchAll(/\balias\s+(\w+)\s*=\s*([^;]+);/g)) alias[m[1]] = m[2].replace(/\s/g, '');
  const K = {};
  for (const m of C.matchAll(/\bconst\s+(\w+)\s*(?::\s*\w+\s*)?=\s*([^;]+);/g)) K[m[1]] = m[2].replace(/\s/g, '');
  const count = (e, d = 0) => {
    if (d > 8 || e === undefined) throw new Error('count');
    e = e.replace(/^\((.*)\)$/, '$1');
    if (/^\d+[iu]?$/.test(e)) return parseInt(e);
    if (/^[A-Za-z_]\w*$/.test(e)) return (consts[e] ??= count(K[e], d + 1));
    for (const ops of ['+-', '*/']) {
      let dep = 0;
      for (let i = e.length - 1; i > 0; i--) {
        const c = e[i];
        if (c === ')') dep++;
        else if (c === '(') dep--;
        else if (!dep && ops.includes(c)) {
          const a = count(e.slice(0, i), d + 1),
            b = count(e.slice(i + 1), d + 1);
          return c === '+' ? a + b : c === '-' ? a - b : c === '*' ? a * b : Math.floor(a / b);
        }
      }
    }
    throw new Error('count ' + e);
  };
  const SC = { f32: 'f', f: 'f', i32: 'i', i: 'i', u32: 'u', u: 'u' },
    up = (v, a) => Math.ceil(v / a) * a;
  const fields = (s) => {
    const out = [];
    let d = 0,
      a = 0;
    for (let i = 0; i <= s.length; i++) {
      const c = s[i];
      if (c === '<' || c === '(') d++;
      else if (c === '>' || c === ')') d--;
      else if ((c === ',' && !d) || i === s.length) {
        const q = s.slice(a, i).trim();
        if (q) out.push(q);
        a = i + 1;
      }
    }
    return out;
  };
  const type = (t, d = 0) => {
    t = t.replace(/\s/g, '');
    if (memo.has(t)) return memo.get(t);
    if (d > 8) throw new Error('deep');
    let r, m;
    if (alias[t]) r = type(alias[t], d + 1);
    else if (/^[fiu]32$/.test(t)) r = { k: 'v', a: 4, s: 4 };
    else if ((m = /^vec([234])(?:([fiu])|<(f32|i32|u32)>)$/.exec(t))) {
      const n = +m[1];
      r = { k: 'v', t: SC[m[2] || m[3]], n, a: n === 2 ? 8 : 16, s: n * 4 };
    } else if ((m = /^mat([234])x([234])(?:f|<f32>)$/.exec(t))) {
      const a = m[3] === '2' ? 8 : 16;
      r = { k: 'm', a, s: a * +m[2] };
    } else if ((m = /^array<(.+),([^,<>]+)>$/.exec(t))) {
      const e = type(m[1], d + 1),
        st = up(e.s, e.a),
        n = count(m[2]);
      if (!(n > 0 && n < 65536)) throw new Error('count');
      r = { k: 'a', e, st, n, a: e.a, s: st * n };
    } else if (defs[t] !== undefined) {
      const f = [];
      let o = 0,
        a = 4;
      for (let q of fields(defs[t])) {
        let al = 0,
          sz = 0;
        q = q
          .replace(/@(align|size)\s*\(([^)]*)\)/g, (_, w, v) => {
            if (w === 'align') al = count(v.replace(/\s/g, ''));
            else sz = count(v.replace(/\s/g, ''));
            return '';
          })
          .trim();
        const i = q.indexOf(':');
        if (i < 0 || q.includes('@')) throw new Error('member');
        const e = type(q.slice(i + 1), d + 1),
          ea = Math.max(al, e.a);
        o = up(o, ea);
        f.push([q.slice(0, i).trim(), o, e]);
        o += Math.max(sz, e.s);
        a = Math.max(a, ea);
      }
      r = { k: 's', f, a, s: up(o, a) };
    } else throw new Error('type ' + t);
    memo.set(t, r);
    return r;
  };
  try {
    const T = type(root);
    if (T.k !== 's') return null;
    const map = new Map();
    const put = (k, e, o) => {
      if (e.k === 'v') {
        if (e.n === 4 && o % 16 === 0) map.set(k, { i: o >> 2, t: e.t });
      } else if (e.k === 's') for (const [n, q, x] of e.f) put(k ? k + '.' + n : n, x, o + q);
      else if (e.k === 'a' && (e.e.k === 's' || e.e.k === 'a' || e.e.n === 4))
        for (let j = 0; j < e.n; j++) put(k + '.' + j, e.e, o + j * e.st);
    };
    put('', T, 0);
    return map.size ? { map, n: Math.ceil(T.s / 4) } : null;
  } catch {
    return null;
  }
}

function plainLayout(code, root) {
  const S = {},
    odd = new Set();
  for (const m of code.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g)) {
    const b = m[2].replace(/\/\/[^\n]*/g, '');
    S[m[1]] = [...b.matchAll(/(\w+)\s*:\s*(\w+(?:<[^>]*>)?)/g)].map((f) => [f[1], f[2].replace(/\s/g, '')]);
    //
    if (/@|\/\*|<[^>]*,[^>]*[<+\-*\/(]|<[^>]*,\s*[A-Za-z_]/.test(b)) odd.add(m[1]);
  }
  if (!S[root]) return null;
  for (const m of code.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g))
    if (m[1] === root && m[2].includes('@')) return null;
  const ARR = /^array<(\w+),(\d+)u?>$/,
    VEC = /^vec4(?:([fiu])|<(f32|i32|u32)>)$/;
  const kind = (t) => {
    const m = VEC.exec(t);
    return m ? m[1] || m[2][0] : null;
  };
  const size = (t, d = 0) => {
    if (d > 4) throw new Error('deep');
    if (kind(t)) return 1;
    if (t === 'mat4x4f' || t === 'mat4x4<f32>') return 4;
    if (odd.has(t)) throw new Error('odd');
    if (S[t]) return S[t].reduce((a, [, q]) => a + size(q, d + 1), 0);
    const a = ARR.exec(t);
    if (a) return size(a[1], d + 1) * +a[2];
    throw new Error('type ' + t);
  };
  const map = new Map();
  const put = (k, t, o) => {
    const v = kind(t);
    if (v) {
      map.set(k, { i: o * 4, t: v });
      return;
    }
    if (S[t]) {
      for (const [f, q] of S[t]) {
        put(k ? k + '.' + f : f, q, o);
        o += size(q);
      }
      return;
    }
    const a = ARR.exec(t);
    if (a) {
      const n = size(a[1]);
      for (let j = 0; j < +a[2]; j++) put(k + '.' + j, a[1], o + j * n);
    }
  };
  try {
    put('', root, 0);
    return { map, n: size(root) * 4 };
  } catch {
    return null;
  }
}

//
export function table(n) {
  const f = new Float32Array(n);
  return { f, u: new Uint32Array(f.buffer), on: new Uint8Array(n) };
}

//
export function knownFrom(L, T, used, name = 'u', base = 0) {
  return (p, comps) => {
    if (p[0] !== name || p.length < 2) return null;
    const e = L.map.get(p.slice(1).join('.'));
    if (!e) return null;
    let row = null;
    for (const c of comps) {
      const i = base + e.i + c;
      if (!T.on[i]) continue;
      (row ||= [undefined, undefined, undefined, undefined])[c] =
        e.t === 'f' ? T.f[i] : e.t === 'u' ? T.u[i] : T.u[i] | 0;
      used.add(i);
    }
    if (row && e.t !== 'f') row.t = e.t;
    return row;
  };
}

export function guard(T, used) {
  const at = Uint32Array.from([...used].sort((a, b) => a - b));
  return { at, v: Uint32Array.from(at, (i) => T.u[i]) };
}
export function holds(G, U) {
  const at = G.at,
    v = G.v;
  for (let k = 0; k < at.length; k++) if (U[at[k]] !== v[k]) return false;
  return true;
}

//
export const plainValue = (t, f, u) =>
  t === 'f'
    ? Number.isFinite(f) && Math.abs(f) < 1e7 && (f === 0 || Math.abs(f) > 1e-20) && !Object.is(f, -0)
    : u < 1e8;

//
export function still(samples, allow, kinds) {
  const n = allow.length,
    T = table(n);
  T.u.set(samples[0]);
  for (let i = 0; i < n; i++) {
    if (!allow[i] || !kinds[i] || !plainValue(kinds[i], T.f[i], T.u[i])) continue;
    let same = true;
    for (let k = 1; k < samples.length && same; k++) same = samples[k][i] === T.u[i];
    T.on[i] = same ? 1 : 0;
  }
  return T;
}
