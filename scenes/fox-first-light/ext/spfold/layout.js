const blank = (s) =>
  s.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length)).replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length));
const SC = { f32: 'f', f: 'f', i32: 'i', i: 'i', u32: 'u', u: 'u' };
const up = (v, a) => Math.ceil(v / a) * a;

export function bindings(code) {
  const out = [],
    S = blank(code);
  for (const m of S.matchAll(
    /((?:@\w+\s*\([^)]*\)\s*)+)var\s*<\s*(uniform|storage)\s*(?:,\s*(\w+)\s*)?>\s*(\w+)\s*:\s*([^;]+);/g,
  )) {
    const g = /@group\s*\(\s*(\d+)/.exec(m[1]),
      b = /@binding\s*\(\s*(\d+)/.exec(m[1]);
    if (g && b)
      out.push({ g: +g[1], b: +b[1], space: m[2], mode: m[3] || 'read', name: m[4], ty: m[5].replace(/\s/g, '') });
  }
  return out;
}

export function entries(code) {
  return [...blank(code).matchAll(/@(vertex|fragment|compute)\b[^;{}]*?\bfn\s+(\w+)/g)].map((m) => ({
    stage: m[1],
    name: m[2],
  }));
}

export function layoutOf(code, root) {
  const S = blank(code),
    defs = {},
    consts = {},
    memo = new Map();
  for (const m of S.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g)) defs[m[1]] = m[2];
  for (const m of S.matchAll(/\bconst\s+(\w+)\s*(?::\s*\w+\s*)?=\s*(\d+)[iu]?\s*;/g)) consts[m[1]] = +m[2];
  const type = (t, d = 0) => {
    t = t.replace(/\s/g, '');
    if (memo.has(t)) return memo.get(t);
    if (d > 6) throw new Error('deep');
    let r, m;
    if (SC[t]) r = { k: 'v', t: SC[t], n: 1, a: 4, s: 4 };
    else if ((m = /^vec([234])(?:([fiu])|<(f32|i32|u32)>)$/.exec(t))) {
      const n = +m[1];
      r = { k: 'v', t: SC[m[2] || m[3]], n, a: n === 2 ? 8 : 16, s: n * 4 };
    } else if ((m = /^mat([234])x([234])(?:f|<f32>)$/.exec(t))) {
      const a = m[2] === '2' ? 8 : 16;
      r = { k: 'm', a, s: a * +m[1] };
    } else if ((m = /^array<(.+?)(?:,(\w+))?>$/.exec(t))) {
      const e = type(m[1], d + 1),
        st = up(e.s, e.a),
        n = m[2] === undefined ? Infinity : /^\d+[iu]?$/.test(m[2]) ? parseInt(m[2]) : consts[m[2]];
      if (!(n > 0)) throw new Error('count ' + m[2]);
      r = { k: 'a', e, st, n, a: e.a, s: n === Infinity ? st : st * n };
    } else if (defs[t] !== undefined) {
      if (/@/.test(defs[t])) throw new Error('attributes');
      const f = new Map();
      let o = 0,
        a = 4;
      for (const q of defs[t].split(/,(?![^<]*>)/)) {
        if (!q.trim()) continue;
        const i = q.indexOf(':'),
          e = type(q.slice(i + 1), d + 1);
        o = up(o, e.a);
        f.set(q.slice(0, i).trim(), { o, e });
        o += e.s;
        a = Math.max(a, e.a);
      }
      r = { k: 's', f, a, s: up(o, a) };
    } else throw new Error('type ' + t);
    memo.set(t, r);
    return r;
  };
  let T;
  try {
    T = type(root);
  } catch {
    return null;
  }
  const cache = new Map();
  const at = (path) => {
    const key = path.join('.');
    let r = cache.get(key);
    if (r !== undefined) return r;
    let e = T,
      o = 0;
    for (const p of path) {
      if (e.k === 's' && typeof p === 'string') {
        const q = e.f.get(p);
        if (!q) {
          e = null;
          break;
        }
        o += q.o;
        e = q.e;
      } else if (e.k === 'a' && typeof p === 'number' && p >= 0 && p < e.n) {
        o += p * e.st;
        e = e.e;
      } else {
        e = null;
        break;
      }
    }
    r = e && e.k === 'v' ? { i: o >> 2, n: e.n, t: e.t } : null;
    cache.set(key, r);
    return r;
  };
  const name = (i) => {
    let e = T,
      o = i * 4,
      s = '';
    for (let d = 0; d < 8 && e; d++) {
      if (e.k === 'v') return s + (e.n > 1 ? '.' + 'xyzw'[o >> 2] : '');
      if (e.k === 'a') {
        const j = Math.floor(o / e.st);
        s += `[${j}]`;
        o -= j * e.st;
        e = e.e;
        continue;
      }
      if (e.k === 's') {
        let hit = null;
        for (const [n, q] of e.f)
          if (o >= q.o && o < q.o + q.e.s) {
            hit = [n, q];
            break;
          }
        if (!hit) break;
        s += '.' + hit[0];
        o -= hit[1].o;
        e = hit[1].e;
        continue;
      }
      break;
    }
    return s || String(i);
  };
  return {
    at,
    name,
    fields: () => (T.k === 's' ? [...T.f.keys()] : []),
    words: T.k === 'a' && T.n === Infinity ? Infinity : Math.ceil(T.s / 4),
    stride: T.k === 'a' ? T.st : 0,
  };
}

export const plainValue = (t, f, u) =>
  t === 'f'
    ? Number.isFinite(f) && Math.abs(f) < 1e7 && (f === 0 || Math.abs(f) > 1e-20) && !Object.is(f, -0)
    : u < 1e8;

export function track(n) {
  const T = { u: new Uint32Array(n), moved: new Uint8Array(n), n: 0 };
  T.f = new Float32Array(T.u.buffer);
  T.add = (src) => {
    if (!T.n++) {
      T.u.set(src.subarray(0, n));
      return;
    }
    const u = T.u,
      m = T.moved;
    for (let i = 0; i < n; i++) if (src[i] !== u[i]) m[i] = 1;
  };
  return T;
}

export function knownOf(slots) {
  const by = new Map(slots.map((s) => [s.name, s]));
  return (p, comps) => {
    const s = by.get(p[0]);
    if (!s) return null;
    const e = s.L.at(p.length > 1 ? p.slice(1) : []);
    if (!e) return null;
    const T = s.T;
    if (e.i + e.n > T.u.length) return null;
    let row = null;
    for (const c of e.n === 1 ? [0] : comps) {
      if (c >= e.n) continue;
      const i = e.i + c;
      if (T.moved[i]) continue;
      const u = T.u[i],
        f = T.f[i];
      if (!plainValue(e.t, f, u)) continue;
      (row ||= new Array(e.n).fill(undefined))[c] = e.t === 'f' ? f : e.t === 'u' ? u : u | 0;
      s.used.set(i, u);
    }
    if (row && e.t !== 'f') row.t = e.t;
    return row;
  };
}
