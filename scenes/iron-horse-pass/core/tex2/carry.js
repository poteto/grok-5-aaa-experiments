//
//
//
//
import PLAN from '../eng/brisk-pipes-shave-plan.js';
import SETS from './carry-table.js';

function hash(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}

//
function undo(code, set) {
  const E = [];
  let o = '',
    c = 0;
  for (const [pre, add, gone, post, top] of set.edits) {
    const key = pre + add + post;
    let q = code.indexOf(key, Math.max(0, c - pre.length));
    if (q < 0) return null;
    q += pre.length;
    if (q < c) return null;
    o += code.slice(c, q);
    E.push({ p: o.length, g: gone.length, s: add, top, used: 0 });
    o += gone;
    c = q + add.length;
  }
  return { o: o + code.slice(c), E };
}

//
let other = null;
try {
  other = (await import('../eng/open-speed-trim.js')).carry || null;
} catch {}

function plainTrim(o) {
  const m = PLAN[hash(o)];
  if (!m) return other ? other(o) : null;
  const ops = m[1],
    out = [];
  let c = 0;
  for (let i = 0; i < ops.length; i++) {
    const v = ops[i];
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'number') {
      out.push(o.slice(c, c + v));
      c += v + ops[++i];
    } else out.push(o.slice(v[0], v[0] + v[1]));
  }
  out.push(o.slice(c));
  const r = out.join('');
  return hash(r) === m[0] ? r : null;
}

const count = (s, k) => {
  let n = 0;
  for (let i = s.indexOf(k); i >= 0; i = s.indexOf(k, i + 1)) n++;
  return n;
};
const nth = (s, k, n) => {
  let i = s.indexOf(k);
  while (n-- > 0 && i >= 0) i = s.indexOf(k, i + 1);
  return i;
};
//
function locate(o, t, p, g) {
  for (const n of [32, 64, 128, 256, 512]) {
    const a = Math.max(0, p - n),
      k = o.slice(a, p + g + n),
      c = count(o, k);
    if (c === 1 || (c > 1 && count(t, k) === c && n >= 128)) {
      const ct = count(t, k);
      if (!ct) break;
      const i = nth(t, k, count(o.slice(0, p - (p - a) + k.length - 1), k));
      if (i >= 0) return i + (p - a);
    }
  }
  //
  for (const n of [48, 96, 192]) {
    const L = o.slice(Math.max(0, p - n), p + g),
      R = o.slice(p, p + g + n);
    if (L.length >= n && count(o, L) === 1 && count(t, L) === 1) return t.indexOf(L) + L.length - g;
    if (R.length >= n && count(o, R) === 1 && count(t, R) === 1) return t.indexOf(R);
  }
  return -1;
}
const enclosing = (o, p) => {
  let i = o.lastIndexOf('fn ', p);
  while (i > 0 && /\w/.test(o[i - 1])) i = o.lastIndexOf('fn ', i - 1);
  return /^fn\s+(\w+)/.exec(o.slice(i, i + 80))?.[1];
};

function replay(o, E, t) {
  const put = [];
  for (const e of E) {
    if (e.top) continue;
    const i = locate(o, t, e.p, e.g);
    if (i >= 0) {
      put.push([i, e]);
      continue;
    }
    const f = enclosing(o, e.p);
    if (f && !new RegExp('fn\\s+' + f + '\\b').test(t)) continue; //
    return null;
  }
  put.sort((x, y) => x[0] - y[0]);
  let res = '',
    c = 0;
  for (const [i, e] of put) {
    if (i < c) return null;
    res += t.slice(c, i) + e.s;
    c = i + e.g;
  }
  res += t.slice(c);
  const tops = E.filter((e) => e.top && e.s.trim());
  if (tops.length) {
    const ids = new Set(res.match(/[A-Za-z_]\w*/g));
    const names = tops.map((e) =>
      [...e.s.matchAll(/(?:\bfn|\bstruct|\bconst|\balias|\bvar(?:\s*<[^>]*>)?)\s+([A-Za-z_]\w*)/g)].map((x) => x[1]),
    );
    const take = new Set();
    for (let grew = true; grew;) {
      grew = false;
      tops.forEach((e, i) => {
        if (!take.has(i) && names[i].some((n) => ids.has(n))) {
          take.add(i);
          grew = true;
          for (const w of e.s.match(/[A-Za-z_]\w*/g) || []) ids.add(w);
        }
      });
    }
    tops.forEach((e, i) => {
      if (take.has(i)) res += '\n' + e.s + '\n';
    });
  }
  return res;
}

export function carry(code, sets = SETS) {
  let seen = false;
  for (const set of sets) {
    if (!code.includes(set.mark)) continue;
    seen = true;
    const u = undo(code, set);
    if (!u) continue;
    const t = plainTrim(u.o);
    if (!t) continue;
    const r = replay(u.o, u.E, t);
    if (r) return r;
  }
  return seen ? '' : null;
}

const done = new WeakSet();
export function carryTrim(dev) {
  const S = globalThis.__briskStats?.shave;
  if (!S?.on || done.has(dev)) return;
  done.add(dev);
  const st = (globalThis.__tex2Carry = { applied: 0, missed: 0, fallbacks: 0 });
  //
  if (S.final) {
    st.direct = 1;
    return;
  }
  const nat = {};
  for (const k of ['createShaderModule', 'createRenderPipelineAsync', 'createComputePipelineAsync'])
    nat[k] = dev[k].bind(dev);
  const made = new WeakMap(),
    memo = new Map();
  const orig = (r) => {
    if (!r.o) {
      r.o = nat.createShaderModule(r.d);
      st.fallbacks++;
    }
    return r.o;
  };
  dev.createShaderModule = (d) => {
    const code = d && d.code;
    if (typeof code !== 'string' || code.length < 20000) return nat.createShaderModule(d);
    let out = memo.get(code);
    if (out === undefined) {
      try {
        out = carry(code);
      } catch {
        out = '';
      }
      memo.set(code, out);
    }
    if (!out) {
      if (out === '') st.missed++;
      return nat.createShaderModule(d);
    }
    const m = nat.createShaderModule({ ...d, code: out }),
      r = { d };
    made.set(m, r);
    st.applied++;
    const info = m.getCompilationInfo.bind(m);
    m.getCompilationInfo = async () => {
      const i = await info();
      return i.messages.some((x) => x.type === 'error') ? orig(r).getCompilationInfo() : i;
    };
    return m;
  };
  const ST = ['compute', 'vertex', 'fragment'];
  const touched = (d) => d && ST.some((s) => d[s] && made.get(d[s].module));
  const swap = (d) => {
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && made.get(d[s].module);
      if (r) o[s] = { ...d[s], module: orig(r) };
    }
    return o;
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync'])
    dev[k] = (d) => (touched(d) ? nat[k](d).catch(() => nat[k](swap(d))) : nat[k](d));
}
