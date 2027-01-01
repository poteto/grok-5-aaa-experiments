//
//
//

const VERSION = 2,
  BLOCK = 48,
  TOL = 1e-7;
const G = globalThis;

//
/*                                                                                                                         */
function printer() {
  let a = 0x811c9dc5 | 0,
    b = 0x2545f491 | 0,
    n = 0,
    m = 0,
    acc = 0;
  const sums = [];
  const w = (x) => {
    a = Math.imul(a ^ x, 0x01000193);
    a ^= a >>> 15;
    b = Math.imul((b + x) | 0, 0x85ebca6b);
    b ^= b >>> 13;
    n++;
  };
  const num = (v) => {
    if (!Number.isFinite(v)) {
      w(v > 0 ? 11 : v < 0 ? 12 : 13);
      return;
    }
    acc += v * (1 + ((m * 7) % 13) / 8);
    if (++m === BLOCK) {
      sums.push(acc);
      acc = 0;
      m = 0;
    }
  };
  const str = (s) => {
    w(s.length);
    for (let i = 0; i < s.length; i++) w(s.charCodeAt(i));
  };
  const any = (v, d = 0, most = 8) => {
    if (typeof v === 'number') return num(v);
    if (typeof v === 'string') return str(v);
    if (v === null || v === undefined || typeof v === 'function') return w(v === null ? 1 : v === undefined ? 2 : 3);
    if (typeof v === 'boolean') return w(v ? 4 : 5);
    if (ArrayBuffer.isView(v) || Array.isArray(v)) {
      w(v.length);
      for (let i = 0; i < v.length; i++) typeof v[i] === 'number' ? num(v[i]) : any(v[i], d + 1, most);
      return;
    }
    if (d > most) return w(6);
    for (const k of Object.keys(v)) {
      if (typeof v[k] === 'function') continue;
      str(k);
      any(v[k], d + 1, most);
    }
    w(7);
  };
  return {
    num,
    str,
    any,
    done: () => ({
      key: (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0') + ':' + n,
      sums: Float64Array.from([...sums, acc]),
    }),
  };
}
function same(E, P) {
  if (E.key !== P.key || E.sums.length !== P.sums.length) return false;
  for (let i = 0; i < E.sums.length; i++) {
    const x = E.sums[i];
    if (!(Math.abs(x - P.sums[i]) <= TOL * Math.max(1, Math.abs(x) / 100))) return false;
  }
  return true;
}

//
const TYPED = { Float32Array, Float64Array, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array };
const plain = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number');
/*                                                                                              */
function encode(v, K, out) {
  const put = (A) => {
    const o = out.length;
    for (let i = 0; i < A.length; i++) out.push(A[i]);
    return [o, A.length];
  };
  const enc = (v) => {
    if (typeof v === 'number') return put([v]);
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (v === undefined) return { u: 1 };
    if (typeof v !== 'object') throw new Error('cannot store a ' + typeof v);
    const c = K.indexOf(v);
    if (c >= 0) return { c };
    if (ArrayBuffer.isView(v)) {
      const t = v.constructor.name;
      if (!TYPED[t]) throw new Error('cannot store ' + t);
      return { t, a: put(v) };
    }
    if (plain(v)) return { f: put(v) };
    if (Array.isArray(v)) {
      //
      const r = [];
      for (let i = 0; i < v.length;) {
        const x = v[i];
        if (plain(x)) {
          let j = i;
          const flat = [];
          while (j < v.length && plain(v[j]) && v[j].length === x.length) {
            for (const q of v[j]) flat.push(q);
            j++;
          }
          r.push({ v: x.length, a: put(flat) });
          i = j;
        } else if (x === null || x === undefined) {
          let j = i;
          while (j < v.length && v[j] === x) j++;
          r.push({ z: j - i, u: x === undefined ? 1 : 0 });
          i = j;
        } else {
          r.push(enc(x));
          i++;
        }
      }
      return { l: r };
    }
    if (v instanceof Map) return { m: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    if (v instanceof Set) return { s: [...v].map(enc) };
    const pr = Object.getPrototypeOf(v);
    if (pr !== Object.prototype && pr !== null) throw new Error('cannot store this object');
    const o = {};
    for (const k of Object.keys(v)) o[k] = enc(v[k]);
    return { o };
  };
  return enc(v);
}
function decode(s, K, D) {
  const get = ([o, n]) => Array.from(D.subarray(o, o + n));
  const dec = (s) => {
    if (s === null || typeof s !== 'object') return s;
    if (Array.isArray(s)) return D[s[0]];
    if (s.u) return undefined;
    if ('c' in s) return K[s.c];
    if (s.t) return TYPED[s.t].from(D.subarray(s.a[0], s.a[0] + s.a[1]));
    if (s.f) return get(s.f);
    if (s.l) {
      const r = [];
      for (const x of s.l) {
        if (x && x.v) {
          const [o, n] = x.a;
          for (let i = 0; i < n; i += x.v) r.push(Array.from(D.subarray(o + i, o + i + x.v)));
        } else if (x && x.z) for (let i = 0; i < x.z; i++) r.push(x.u ? undefined : null);
        else r.push(dec(x));
      }
      return r;
    }
    if (s.m) return new Map(s.m.map(([k, x]) => [dec(k), dec(x)]));
    if (s.s) return new Set(s.s.map(dec));
    const o = {};
    for (const k of Object.keys(s.o)) o[k] = dec(s.o[k]);
    return o;
  };
  return dec(s);
}

//
export function pack(entries) {
  let off = 0;
  const parts = [];
  const put = (A) => {
    const r = [off, A.length];
    parts.push(A);
    off += A.length;
    return r;
  };
  const heads = entries.map((e) => ({
    id: e.id,
    key: e.key,
    out: e.out,
    sums: put(e.sums),
    read: put(e.read),
    data: put(e.data),
  }));
  const H = new TextEncoder().encode(JSON.stringify({ v: VERSION, heads })),
    o = (4 + H.length + 7) & ~7,
    buf = new ArrayBuffer(o + off * 8);
  new DataView(buf).setUint32(0, H.length, true);
  new Uint8Array(buf, 4, H.length).set(H);
  const D = new Float64Array(buf, o, off);
  let p = 0;
  for (const A of parts) {
    D.set(A, p);
    p += A.length;
  }
  return new Uint8Array(buf);
}
export function unpack(b) {
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    n = new DataView(buf).getUint32(0, true);
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  if (J.v !== VERSION) return [];
  const o = (4 + n + 7) & ~7,
    get = ([a, l]) => new Float64Array(buf, o + a * 8, l);
  return J.heads.map((h) => ({
    id: h.id,
    key: h.key,
    out: h.out,
    sums: get(h.sums),
    read: get(h.read),
    data: get(h.data),
  }));
}
export async function readFile(b) {
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  return unpack(b);
}
let STORE = [];
if (!G.__holdRecord)
  try {
    const url = new URL('./holdfits.bin', import.meta.url);
    let b = null;
    if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
      const fs = await import('node:' + 'fs/promises');
      b = new Uint8Array(await fs.readFile(url));
    } else {
      const r = await fetch(url);
      if (r.ok) b = new Uint8Array(await r.arrayBuffer());
    }
    if (b) STORE = await readFile(b);
  } catch (e) {
    if (e?.code !== 'ENOENT') console.warn('[astro] stored hold results unavailable:', e?.message || e);
  }

//
const SRC = new WeakMap();
/*                                                                            */
export const field =
  (make) =>
  (...args) => {
    const F = make(...args);
    if (F && typeof F === 'object') SRC.set(F, args);
    return F;
  };

const mode = () => {
  const c = G.__cfg || {};
  return G.__holdRecord ? 'record' : G.__holdLive || (c.holdStored ?? c.outside?.holdStored) === false ? 'live' : 'use';
};

/*                             */
export function session(code, names) {
  const how = mode(),
    t0 = performance.now(),
    log = [],
    had = new Set();
  let on = false,
    shaped = false;
  const see = (kind, t) => {
    if (!on) return;
    const k = kind ? (shaped ? 2 : 1) : 0,
      key = k + ':' + t;
    if (!had.has(key)) {
      had.add(key);
      log.push(k, t);
    }
  };
  let X = null,
    id = '',
    stored = false,
    was;
  const S = {
    base: (f) =>
      how === 'record'
        ? (t) => {
            see(0, t);
            return f(t);
          }
        : f,
    input: (W, t, side) => {
      see(1, t);
      return W.input(t, side);
    },
    shaped: () => {
      shaped = true;
    },
    /** Looks for a stored result. x: { body, L, F, dur, more, K, s, N, base, W, g, idx, setShape } */
    find(x) {
      X = x;
      id = `${x.L.shot}/${x.L.who}.${x.N}`;
      was = x.body.layer.shape;
      if (how === 'use')
        try {
          for (const E of STORE)
            if (E.id === id && same(E, print(E.read))) {
              const R = decode(E.out, x.K, E.data);
              stored = true;
              return R;
            }
        } catch (e) {
          console.warn('[astro] stored hold result unreadable:', e?.message || e);
        }
      on = how === 'record';
      return null;
    },
    keep(R) {
      if (how !== 'record') return R;
      on = false;
      const now = X.body.layer.shape;
      try {
        const data = [],
          out = encode(R, X.K, data),
          read = Float64Array.from(log),
          P = print(read);
        G.__holdRecord.push({ id, key: P.key, sums: P.sums, read, out, data: Float64Array.from(data) });
      } catch (e) {
        (G.__holdRecord.errors ||= []).push(`${id}: ${e?.message || e}`);
      }
      X.body.layer.shape = now;
      return R;
    },
    done() {
      (G.__holdLayer ||= {})[id] = { stored, ms: Math.round(performance.now() - t0) };
    },
  };
  const print = (read) => {
    const { body, L, F, dur, more, K, s, N, base, W, g, idx, setShape } = X,
      src = SRC.get(F);
    if (!src) throw new Error('unknown distance field');
    const H = printer();
    H.any([VERSION, code, L, dur, more, idx]);
    for (const k of K) {
      for (const q of Object.keys(k)) {
        const v = k[q];
        if (q === 'sol' || typeof v === 'function') continue;
        if (names.includes(q) || v === null || typeof v !== 'object' || (plain(v) && v.length <= 16)) {
          H.str(q);
          H.any(v, 0, 3);
        }
      }
      const sol = k.sol || {};
      H.any(sol.seat, 0, 3);
      for (const q of Object.keys(sol))
        if (q !== 'seat' && (names.includes(q) || typeof sol[q] !== 'object')) {
          H.str(q);
          H.any(sol[q], 0, 3);
        }
    }
    for (const arg of src)
      for (const m of Array.isArray(arg) ? arg : [arg]) H.any(m?.positions ? [m.positions, m.indices] : m, 0, 3);
    let c = 0;
    try {
      for (let q = 0; q < read.length; q += 2) {
        const kind = read[q],
          t = read[q + 1];
        if (kind === 0) {
          const r = base(t),
            B = r.P.B['hand' + N],
            A = r.P.arm[s];
          H.any([r.T.q, r.T.p, B.q, B.p, A.sh, A.el, A.wr, A.q2, A.wrist?.load]);
          for (const q of names)
            if (q in A && !CORE.includes(q) && Object.hasOwn(A, q))
              H.any(
                q === 'hold' && A.hold
                  ? [A.hold.kind, A.hold.closure, A.hold.held, A.hold.t0, A.hold.t1]
                  : q === 'wrist'
                    ? A.wrist
                    : A[q],
                0,
                1,
              );
          for (const q of names)
            for (const bn of [q, q + N])
              if (bn !== 'hand' + N && Object.hasOwn(r.P.B, bn)) H.any([r.P.B[bn].q, r.P.B[bn].p]);
          continue;
        }
        body.layer.shape = was;
        if (kind === 2) setShape();
        const inp = W.input(t, N);
        H.any(inp);
        if (g.solve) {
          const o = g.solve(inp);
          H.any([o.joints, o.controls, o.wrist, o.grip]);
        }
        //
        if (!g.solve || c++ % 12 === 0) {
          const P = g.pose(inp).positions;
          H.num(P.length);
          if (idx)
            for (const v of idx) {
              H.num(P[v * 3]);
              H.num(P[v * 3 + 1]);
              H.num(P[v * 3 + 2]);
            }
          else for (let v = 0; v < P.length; v += 3) H.num(P[v]);
        }
      }
    } finally {
      body.layer.shape = was;
    }
    return H.done();
  };
  return S;
}
const CORE = ['sh', 'el', 'wr', 'q2'];
