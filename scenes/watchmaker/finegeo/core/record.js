export const I0 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const PRIMS = ['face', 'box', 'lathe', 'tube', 'extrude', 'grid'];

export function mm(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
}

const grow32 = (a, n, fill = -1) => {
  if (a.length >= n) return a;
  const o = new Int32Array(Math.max(n, a.length * 2));
  o.fill(fill);
  o.set(a);
  return o;
};

export function free(o) {
  if (o)
    for (const k in o) {
      const a = o[k];
      if (ArrayBuffer.isView(a)) {
        o[k] = null;
        if (a.buffer.transfer && a.buffer.byteLength === a.byteLength) a.buffer.transfer(0);
      }
    }
}

export function recorder(geo, { want = () => true } = {}) {
  const P = geo.Kit.prototype,
    saved = {};
  const TAP = (globalThis.__actTap ||= { on: null, reg: {}, orig: {} });
  const calls = [];
  const info = new Map();
  const of = (b) => {
    let q = info.get(b);
    if (!q)
      info.set(
        b,
        (q = {
          own: new Int32Array(Math.max(256, b.cap)).fill(-1),
          C: new Float32Array(Math.max(256, b.cap) * 4),
          W: new Float32Array(Math.max(256, b.cap) * 4),
          Y: new Float32Array(Math.max(256, b.cap)),
          places: [],
          n0: 0,
        }),
      );
    return q;
  };
  const fit = (q, n) => {
    if (q.own.length >= n) return;
    const m = Math.max(n, q.own.length * 2);
    q.own = grow32(q.own, m);
    for (const [k, s] of [
      ['C', 4],
      ['W', 4],
      ['Y', 1],
    ]) {
      const o = new Float32Array(m * s);
      o.set(q[k]);
      q[k] = o;
    }
  };
  const stack = [];
  let mute = 0;
  const open = (fn, K, a) => {
    if (mute || !K || !K.bufs) return null;
    const c = {
      id: calls.length,
      fn,
      a,
      M: K.M,
      st: { ...K.st },
      lod: K.lod,
      group: K.group,
      up: stack.length ? stack[stack.length - 1] : null,
      kids: null,
      K,
      pre: null,
    };
    calls.push(c);
    if (c.up) (c.up.kids ||= []).push(c);
    const pre = (c.pre = []);
    for (const b of K.bufs.values()) pre.push(b, b.n);
    stack.push(c);
    return c;
  };
  const close = (c, K, out) => {
    if (!c) return;
    stack.pop();
    c.out = out;
    c.st1 = { ...K.st };
    const pre = c.pre;
    c.pre = null;
    c.K = null;
    for (const [key, b] of K.bufs) {
      let n0 = 0;
      for (let i = 0; i < pre.length; i += 2)
        if (pre[i] === b) {
          n0 = pre[i + 1];
          break;
        }
      if (b.n <= n0) continue;
      const q = of(b);
      fit(q, b.n);
      (c.spans ||= []).push({ b, key, n0, n1: b.n });
      for (let i = n0; i < b.n; i++)
        if (q.own[i] < 0) {
          q.own[i] = c.id;
          for (let k = 0; k < 4; k++) {
            q.C[i * 4 + k] = b.C[i * 4 + k];
            q.W[i * 4 + k] = b.W[i * 4 + k];
          }
          q.Y[i] = b.P[i * 3 + 1];
        }
    }
  };
  for (const n of PRIMS) {
    const f = (saved[n] = P[n]);
    P[n] = function (...a) {
      if (mute || !want(this)) return f.apply(this, a);
      const c = open('K.' + n, this, a);
      let o;
      try {
        o = f.apply(this, a);
      } finally {
        close(c, this, o);
      }
      return o;
    };
  }
  saved.begin = P.begin;
  saved.end = P.end;
  P.begin = function () {
    const b = saved.begin.call(this);
    if (!mute && !stack.length && want(this)) this.__fgRaw = open('raw', this, []);
    return b;
  };
  P.end = function () {
    saved.end.call(this);
    if (this.__fgRaw) {
      const c = this.__fgRaw;
      this.__fgRaw = null;
      close(c, this);
    }
  };
  saved.place = P.place;
  P.place = function (cap, M, ground = null, reach = 15) {
    const pre = cap.parts.map(([bt]) => {
      const b = this.bufs.get(this.group + '|' + bt);
      return b ? b.n : 0;
    });
    const r = saved.place.call(this, cap, M, ground, reach);
    cap.parts.forEach(([bt, s], i) => {
      const b = this.bufs.get(this.group + '|' + bt),
        sq = info.get(s);
      if (!b || !sq || !s.n) return;
      const q = of(b),
        o = pre[i];
      fit(q, b.n);
      for (let k = 0; k < s.n; k++) {
        q.own[o + k] = k < sq.own.length ? sq.own[k] : -1;
        for (let e = 0; e < 4; e++) {
          q.C[(o + k) * 4 + e] = b.C[(o + k) * 4 + e];
          q.W[(o + k) * 4 + e] = b.W[(o + k) * 4 + e];
        }
        if (k < sq.own.length && sq.own[k] >= 0)
          for (let e = 0; e < 4; e++) {
            q.C[(o + k) * 4 + e] = sq.C[k * 4 + e];
            q.W[(o + k) * 4 + e] = sq.W[k * 4 + e];
          }
        q.Y[o + k] = b.P[(o + k) * 3 + 1];
      }
      q.places.push({ n0: o, n1: o + s.n, src: s, M: Array.from(M), ground, reach, cap });
    });
    return r;
  };
  const tap = {
    open: (fn, K, a) => (want(K) ? open(fn, K, a) : null),
    close,
    clear(b) {
      const q = info.get(b);
      if (q) q.own.fill(-1);
    },
    twice(from, to) {
      const sq = info.get(from);
      if (!sq || !from.m) return;
      const q = of(to),
        n = from.n,
        v0 = to.n;
      fit(q, v0 + 2 * n);
      for (let s = 0; s < 2; s++)
        for (let k = 0; k < n; k++) {
          const o = v0 + s * n + k;
          q.own[o] = sq.own[k];
          for (let e = 0; e < 4; e++) {
            q.C[o * 4 + e] = sq.C[k * 4 + e];
            q.W[o * 4 + e] = sq.W[k * 4 + e];
          }
          q.Y[o] = sq.Y[k];
        }
      (q.twice ||= []).push([v0, v0 + 2 * n]);
      sq.own.fill(-1);
    },
  };
  TAP.on = tap;
  globalThis.__fgTap = tap;
  return {
    calls,
    info,
    of,
    prune(keep) {
      const live = new Set();
      for (const b of keep) {
        const q = info.get(b);
        if (!q) continue;
        live.add(b);
        for (const p of q.places) live.add(p.src);
      }
      for (const [b, q] of info)
        if (!live.has(b)) {
          info.delete(b);
          free(q);
        }
    },
    quiet(f) {
      mute++;
      try {
        return f();
      } finally {
        mute--;
      }
    },
    stop() {
      for (const n in saved) P[n] = saved[n];
      TAP.on = null;
      globalThis.__fgTap = null;
      stack.length = 0;
    },
    orig: saved,
  };
}

export function tapSource(src, prefix, names) {
  const ok = names.filter((n) => new RegExp(`(^|\\n)(export )?function ${n}\\(`).test(src));
  if (!ok.length) return src;
  return (
    src +
    `\n;{ const __w = (n, f) => function (K, ...a) { const R = globalThis.__fgTap; if (!R || !K || !K.bufs) return f.call(this, K, ...a); const c = R.open(n, K, a); let o; try { o = f.call(this, K, ...a); } finally { R.close(c, K, o); } return o; };\n` +
    ok.map((n) => `${n} = __w(${JSON.stringify(prefix + n)}, ${n});`).join(' ') +
    ' }\n'
  );
}
export const fnNames = (src) =>
  [...src.matchAll(/(?:^|\n)(?:export )?function ([A-Za-z_$][\w$]*)\(K0?[,)]/g)].map((m) => m[1]);
