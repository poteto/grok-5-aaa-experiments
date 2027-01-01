const blank = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
function past(s, o, a = '{', b = '}') {
  let d = 0;
  for (let i = o; i < s.length; i++) {
    const c = s[i];
    if (c === a) d++;
    else if (c === b && !--d) return i + 1;
  }
  return -1;
}
function funcs(S) {
  const F = new Map(),
    re = /\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(S))) {
    const p = re.lastIndex - 1,
      pe = past(S, p, '(', ')');
    if (pe < 0) break;
    const o = S.indexOf('{', pe),
      b = o < 0 ? -1 : past(S, o);
    if (b < 0) break;
    F.set(m[1], { n: m[1], a: m.index, o: o + 1, b: b - 1, args: S.slice(p + 1, pe - 1), body: S.slice(o + 1, b - 1) });
    re.lastIndex = b;
  }
  return F;
}
const calls = (t, F) => {
  const c = new Set();
  for (const m of t.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) if (F.has(m[1])) c.add(m[1]);
  return c;
};
const id = (n, f = '') => new RegExp(`(?<![.\\w])${n}\\b`, f);
const SETS = '(?:\\s*\\.\\s*\\w+|\\s*\\[[^\\]]*\\])*\\s*(?:(?:<<|>>|[-+*/%&|^])?=(?!=)|\\+\\+|--)';

export function floatLit(v) {
  if (Number.isInteger(v) && Math.abs(v) < 1e9) return v.toFixed(1) + 'f';
  for (let n = 6; n < 9; n++) {
    const s = String(+v.toPrecision(n));
    if (Math.fround(+s) === v) return s + 'f';
  }
  return String(+v.toPrecision(9)) + 'f';
}
const plain = (v) => Number.isFinite(v) && Math.abs(v) < 1e7 && (v === 0 || Math.abs(v) > 1e-20) && !Object.is(v, -0);

const READ = /\bbitcast\s*<\s*vec4(?:f|<\s*f32\s*>)\s*>\s*\(\s*(\w+)\s*\[\s*([^\[\]]+?)\s*\]\s*\)/g;
const READF = /(?<![.\w])(\w+)\s*\[\s*([^\[\]]+?)\s*\]/g;

function indexOf(e, K) {
  let sum = 0;
  for (const t of e.split('+')) {
    const q = t
        .trim()
        .replace(/^\((.*)\)$/, '$1')
        .trim(),
      m = /^(\d+)[ui]?$/.exec(q);
    if (m) sum += +m[1];
    else if (K.has(q)) sum += K.get(q);
    else return -1;
  }
  return sum;
}

export function rowsIn(code, entry, bufs) {
  const S = blank(code),
    F = funcs(S),
    live = reach(F, entry),
    K = new Map(),
    out = {};
  for (const m of S.matchAll(/\bconst\s+(\w+)\s*(?::\s*\w+\s*)?=\s*(\d+)[ui]?\s*;/g)) K.set(m[1], +m[2]);
  const U = new Set(bufs.filter((b) => b.el === 'vec4u' || b.el === 'vec4i').map((b) => b.name)),
    Fl = new Set(bufs.filter((b) => b.el === 'vec4f').map((b) => b.name));
  for (const n of live) {
    const t = F.get(n).body;
    for (const m of t.matchAll(READ))
      if (U.has(m[1])) {
        const i = indexOf(m[2], K);
        if (i >= 0) (out[m[1]] ||= new Set()).add(i);
      }
    if (Fl.size)
      for (const m of t.matchAll(READF))
        if (Fl.has(m[1])) {
          const i = indexOf(m[2], K);
          if (i >= 0) (out[m[1]] ||= new Set()).add(i);
        }
  }
  for (const k in out) out[k] = [...out[k]].sort((a, b) => a - b);
  return out;
}
function reach(F, entry) {
  const seen = new Set(),
    todo = [entry];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !F.has(n)) continue;
    seen.add(n);
    for (const c of calls(F.get(n).body, F)) todo.push(c);
  }
  return seen;
}

function stmts(t) {
  const L = [];
  let i = 0;
  while (i < t.length) {
    while (i < t.length && /\s/.test(t[i])) i++;
    if (i >= t.length) break;
    const a = i;
    let d = 0;
    for (; i < t.length; i++) {
      const c = t[i];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') d--;
      else if (!d && (c === ';' || c === '{')) break;
    }
    if (t[i] === ';') {
      L.push({ a, b: i + 1, t: t.slice(a, i).trim() });
      i++;
      continue;
    }
    if (i >= t.length) break;
    const head = t.slice(a, i).trim(),
      arms = [];
    let h = head,
      o = i;
    for (;;) {
      const e = past(t, o);
      if (e < 0) return null;
      arms.push({ h, o: o + 1, e: e - 1, t: t.slice(o + 1, e - 1) });
      i = e;
      const m = /^\s*else\b([^{]*)\{/.exec(t.slice(i, i + 2000));
      if (!m) break;
      h = m[1].trim() ? m[1].trim() : null;
      o = i + m[0].length - 1;
    }
    L.push({ a, b: i, t: t.slice(a, i), head, arms });
  }
  return L;
}

export function settle(code, entry, bufs, val, opt = {}) {
  const S = blank(code),
    F = funcs(S),
    live = reach(F, entry),
    K = new Map();
  for (const m of S.matchAll(/\bconst\s+(\w+)\s*(?::\s*\w+\s*)?=\s*(\d+)[ui]?\s*;/g)) K.set(m[1], +m[2]);
  const U = new Set(bufs.filter((b) => b.el === 'vec4u' || b.el === 'vec4i').map((b) => b.name)),
    Fl = new Set(bufs.filter((b) => b.el === 'vec4f').map((b) => b.name));
  const names = new Map(),
    used = [];
  const nameOf = (b, i) => {
    const k = b + ':' + i;
    if (names.has(k)) return names.get(k);
    const v = val(b, i);
    let n = null;
    if (v && [...v].every(plain)) {
      n = 'spkRow' + used.length;
      used.push([b, i, [...v]]);
    }
    names.set(k, n);
    return n;
  };
  if (/\bspkRow/.test(S)) return null;
  const indexed = new Set();
  for (const n of live)
    for (const m of F.get(n).body.matchAll(
      /\bbitcast\s*<\s*vec4(?:f|<\s*f32\s*>)\s*>\s*\(\s*(\w+)\s*\[\s*([^\[\]]+?)\s*\]\s*\)(?:\s*\.\s*\w+)?\s*\[/g,
    ))
      indexed.add(m[1] + ':' + indexOf(m[2], K));
  for (const k of indexed) names.set(k, null);
  const body = new Map();
  for (const n of live) {
    let t = F.get(n).body.replace(READ, (m, b, e) => {
      if (!U.has(b)) return m;
      const i = indexOf(e, K);
      return (i >= 0 && nameOf(b, i)) || m;
    });
    if (Fl.size)
      t = t.replace(READF, (m, b, e, at, all) => {
        if (!Fl.has(b) || /^\s*(\.\s*\w+\s*)?\[/.test(all.slice(at + m.length, at + m.length + 12))) return m;
        const i = indexOf(e, K);
        return (i >= 0 && nameOf(b, i)) || m;
      });
    body.set(n, t);
  }
  if (!used.length) return null;
  const priv = new Map();
  for (const m of S.matchAll(/var\s*<\s*private\s*>\s*(\w+)\s*:\s*([\w<>\s]+?)\s*(?:=\s*([^;]*))?;/g))
    priv.set(m[1], { ty: m[2].replace(/\s/g, ''), init: m[3] || '' });
  const writes = new Map();
  for (const [fn, t] of body) {
    for (const m of t.matchAll(new RegExp(`(?<![.\\w])([A-Za-z_]\\w*)${SETS}([^;]*)`, 'g')))
      if (priv.has(m[1]))
        (writes.get(m[1]) || writes.set(m[1], []).get(m[1])).push({
          fn,
          at: m.index,
          whole: /^\w+\s*=(?!=)/.test(m[0]),
          e: m[2].trim(),
          end: m.index + m[0].length + 1,
        });
    for (const m of t.matchAll(/(?<!&)&\s*\(?\s*([A-Za-z_]\w*)/g))
      if (priv.has(m[1])) (writes.get(m[1]) || writes.set(m[1], []).get(m[1])).push({ fn, at: m.index, bad: 1 });
  }
  const byLoader = new Map();
  for (const [n, W] of writes) {
    if (W.length !== 1 || !W[0].whole) continue;
    const w = W[0],
      m = /^(spkRow\d+)(?:\s*\.\s*([xyzwrgba]{1,4}))?$/.exec(w.e);
    if (!m) continue;
    const len = m[2] ? m[2].length : 4,
      ty = priv.get(n).ty;
    if (!(len === 1 ? ty === 'f32' : new RegExp(`^vec${len}(f|<f32>)$`).test(ty))) continue;
    if (
      [...live].some(
        (f) =>
          new RegExp(`\\b(let|var|const)\\s+${n}\\b|(?<![.\\w])${n}(\\s*\\.\\s*\\w+)?\\s*\\[|\\(\\s*${n}\\s*\\)`).test(
            body.get(f),
          ) || new RegExp(`\\b${n}\\s*:`).test(F.get(f).args),
      )
    )
      continue;
    (byLoader.get(w.fn) || byLoader.set(w.fn, []).get(w.fn)).push({ n, w, v: m[2] ? `${m[1]}.${m[2]}` : m[1] });
  }
  const G = new Map([...body].map(([f, t]) => [f, calls(t, F)]));
  const zero = (n) => {
    const p = priv.get(n);
    return p && (!p.init || /^(false|0(\.0*)?f?|vec[234]f\(\s*0(\.0*)?f?\s*\))$/.test(p.init.trim()));
  };
  let privs = 0;
  const flags = [];
  for (const [fn, list] of byLoader) {
    const t = body.get(fn),
      L = stmts(t);
    if (!L) continue;
    const top = (w) => L.findIndex((s) => !s.arms && s.a <= w.at && w.at < s.b);
    const ok = list.filter((q) => (q.k = top(q.w)) >= 0);
    if (!ok.length) continue;
    const first = Math.min(...ok.map((q) => q.k));
    const exits = L.slice(0, first).some((s) => /\breturn\b/.test(s.t));
    let always = !exits;
    if (always && fn !== entry) {
      const sites = [...body].flatMap(([f, b]) =>
        [...b.matchAll(new RegExp(`(?<![.\\w])${fn}\\s*\\(`, 'g'))].map((m) => [f, m.index]),
      );
      const E = sites.length === 1 && sites[0][0] === entry ? stmts(body.get(entry)) : null;
      always = !!E && E.some((s) => !s.arms && s.a <= sites[0][1] && sites[0][1] < s.b);
    }
    const gates = [...writes]
      .filter(
        ([g, W]) =>
          zero(g) &&
          /^(bool|f32)$/.test(priv.get(g).ty) &&
          W.every((w) => w.fn === fn && w.whole && top(w) > first) &&
          W.length === 1,
      )
      .map(([g]) => g);
    const rep = new Map(ok.map((q) => [q.n, q.v]));
    const re = new RegExp(`(?<![.\\w])(${[...rep.keys()].join('|')})\\b`, 'g');
    const has = (s) => {
      re.lastIndex = 0;
      const r = re.test(s);
      re.lastIndex = 0;
      return r;
    };
    const reads = new Set([...body].filter(([f, b]) => f !== fn && has(b)).map(([f]) => f));
    for (let ch = true; ch;) {
      ch = false;
      for (const [f, c] of G)
        if (!reads.has(f) && f !== fn && [...c].some((x) => reads.has(x))) {
          reads.add(f);
          ch = true;
        }
    }
    let exact = !!opt.exact && !always;
    if (opt.gates !== false && !always && !exact) {
      if (!gates.length) exact = true;
      else {
        const gre = new RegExp(`(?<![.\\w])(${gates.join('|')})\\b`);
        const isOn = (c) => {
          c = c
            .replace(/^if\b/, '')
            .trim()
            .replace(/^\((.*)\)$/s, '$1');
          if (/\|\|/.test(c)) return false;
          return c.split('&&').some((x) => {
            x = x.trim();
            const m = /^(\w+)\s*(?:>|>=)\s*[\d.]+f?$/.exec(x) || /^(\w+)$/.exec(x);
            return !!m && gates.includes(m[1]);
          });
        };
        const isOff = (c) => {
          c = c
            .replace(/^if\b/, '')
            .trim()
            .replace(/^\((.*)\)$/s, '$1');
          if (/&&/.test(c)) return false;
          return c.split('||').some((x) => {
            x = x.trim();
            const m = /^!\s*(\w+)$/.exec(x) || /^(\w+)\s*<=\s*0(\.0*)?f?$/.exec(x);
            return !!m && gates.includes(m[1]);
          });
        };
        const open = new Set();
        let bad = false;
        const scan = (s, f) => {
          const X = stmts(s);
          if (!X) {
            bad = true;
            return;
          }
          const one = (e) => {
            for (const c of calls(e, F)) if (reads.has(c)) open.add(c);
            if (has(e) && !gre.test(e)) bad = true;
          };
          for (const q of X) {
            if (!q.arms) {
              one(q.t);
              continue;
            }
            if (!/^if\b/.test(q.head)) {
              scan(q.arms[0].t, f);
              one(q.head);
              continue;
            }
            const ex = q.arms.length === 1 && isOff(q.head) && /^([^{}]*)\breturn\b[^;{}]*;\s*$/.exec(q.arms[0].t);
            if (ex) {
              one(q.head);
              scan(ex[1], f);
              return;
            }
            for (const a of q.arms) {
              if (a.h) one(a.h);
              if (a.h && isOn(a.h) && a === q.arms[0]) continue;
              scan(a.t, f);
            }
          }
        };
        const done = new Set();
        open.add(entry);
        while ([...open].some((f) => !done.has(f)) && !bad)
          for (const f of [...open])
            if (!done.has(f)) {
              done.add(f);
              if (f !== fn) scan(body.get(f), f);
            }
        if (bad) exact = true;
      }
    }
    if (ok.some((q) => id(q.n).test(t.slice(0, q.w.at)))) continue;
    if (exact) {
      if (opt.exact === false) continue;
      const runs = [];
      for (const q of ok.slice().sort((a, b) => a.k - b.k)) {
        const R = runs[runs.length - 1];
        if (R && !L.slice(R.k, q.k).some((s) => /\breturn\b/.test(s.t) || calls(s.t, F).size)) R.q.push(q);
        else runs.push({ k: q.k, q: [q] });
      }
      let nb = t;
      const sel = new Map(),
        inside = new Map();
      for (const R of runs) {
        const flag = 'spkRowOn' + flags.length;
        flags.push(`var<private> ${flag}: bool;`);
        for (const q of R.q) {
          const p = priv.get(q.n),
            ty = p.ty.replace(/<f32>/, 'f'),
            init = p.init.trim() || `${ty}()`;
          sel.set(q.n, `select(${init}, ${q.v}, ${flag})`);
          inside.set(q.n, q.v);
        }
      }
      const firsts = new Map(runs.map((R, i) => [R.q[0], 'spkRowOn' + (flags.length - runs.length + i)]));
      for (const q of ok.slice().sort((a, b) => b.w.at - a.w.at))
        nb = nb.slice(0, q.w.at) + (firsts.has(q) ? firsts.get(q) + ' = true;' : '') + nb.slice(q.w.end);
      body.set(
        fn,
        nb.replace(re, (m) => inside.get(m)),
      );
      for (const [f, b] of body)
        if (f !== fn)
          body.set(
            f,
            b.replace(re, (m) => sel.get(m)),
          );
      privs += ok.length;
      continue;
    }
    let nb = t;
    for (const q of ok.slice().sort((a, b) => b.w.at - a.w.at)) nb = nb.slice(0, q.w.at) + nb.slice(q.w.end);
    body.set(fn, nb);
    for (const [f, b] of body)
      body.set(
        f,
        b.replace(re, (m) => rep.get(m)),
      );
    privs += ok.length;
  }
  const SW = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
  const vec = (v) => (v.length === 1 ? `(${floatLit(v[0])})` : `vec${v.length}f(${v.map(floatLit).join(', ')})`);
  const inline = (t) =>
    t.replace(/\bspkRow(\d+)(?:\s*\.\s*([xyzwrgba]{1,4})\b)?/g, (m, i, sw) => {
      const v = used[+i][2];
      return vec(sw ? [...sw].map((c) => v[SW[c]]) : v);
    });
  let out = '',
    at = 0;
  for (const f of [...F.values()].sort((a, b) => a.a - b.a))
    if (body.has(f.n)) {
      out += code.slice(at, f.o) + inline(body.get(f.n));
      at = f.b;
    }
  out += code.slice(at);
  return {
    code: out + (flags.length ? '\n' + flags.join('\n') + '\n' : ''),
    n: used.length,
    privs,
    exact: flags.length,
    used: used.map((u) => [u[0], u[1]]),
  };
}

export function follow(at, mem, b = null) {
  const src = new Uint32Array(mem),
    L = at.filter((i) => i * 4 + 4 <= src.length).slice(0, 256);
  if (!L.length) return null;
  const u = new Uint32Array(L.length * 4),
    u8 = new Uint8Array(u.buffer),
    f = new Float32Array(u.buffer),
    slot = new Map();
  L.forEach((i, k) => {
    slot.set(i, k);
    for (let c = 0; c < 4; c++) u[k * 4 + c] = src[i * 4 + c];
  });
  const lo = L[0] * 16,
    hi = L[L.length - 1] * 16 + 16;
  const R = {
    b: b || { label: 'groom' },
    at: L,
    u,
    f,
    slot,
    lost: false,
    on: null,
    was: u.slice(),
    moved: new Uint8Array(L.length),
    put(off, b) {
      const end = off + b.length;
      if (end <= lo || off >= hi) return;
      let ch = false;
      for (let k = 0; k < L.length; k++) {
        const a = L[k] * 16;
        if (a + 16 <= off || a >= end) continue;
        for (let j = Math.max(a, off); j < Math.min(a + 16, end); j++) {
          const v = b[j - off];
          if (u8[k * 16 + j - a] !== v) {
            u8[k * 16 + j - a] = v;
            ch = true;
          }
        }
        for (let c = 0; c < 4; c++) if (u[k * 4 + c] !== R.was[k * 4 + c]) R.moved[k] = 1;
      }
      if (ch && R.on) R.on();
    },
    val(i) {
      const k = slot.get(i);
      return k === undefined || R.lost || R.moved[k] ? null : f.subarray(k * 4, k * 4 + 4);
    },
  };
  return R;
}

export function hold(H, bindings) {
  H.held = new Map();
  H.rows.clear();
  H.lastCode = null;
  H.keep = (code) => {
    H.lastCode = code;
    if (!H.held?.size) return;
    const B = bindings(code).filter((b) => b.space === 'storage' && b.mode === 'read' && b.g > 0);
    const entry = /@compute\b[^;{}]*?\bfn\s+(\w+)/.exec(code)?.[1] || 'main';
    const want = rowsIn(code, entry, B);
    for (const [b, mem] of H.held) {
      const at = [...new Set(Object.values(want).flat())].sort((x, y) => x - y);
      const R = at.length && follow(at, mem, b);
      if (R) H.rows.set(b, R);
    }
    H.held.clear();
  };
}
export function release(H) {
  H.held = null;
  H.keep = null;
  H.lastCode = null;
}
