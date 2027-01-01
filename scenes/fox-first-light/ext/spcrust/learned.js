import * as KEEP from '../spboot/spkeep.js';

const NAME = 'crustlearn';
const bits = (a) => {
  const o = new Uint8Array((a.length + 7) >> 3);
  for (let i = 0; i < a.length; i++) if (a[i]) o[i >> 3] |= 1 << (i & 7);
  return o;
};
const unbits = (b, n) => {
  const o = new Uint8Array(n);
  for (let i = 0; i < n; i++) o[i] = (b[i >> 3] >> (i & 7)) & 1;
  return o;
};

const packB = (B, n) => {
  const d = B.slice();
  for (let i = d.length - 1; i >= n; i--) d[i] ^= B[i - n];
  return bits(d);
};
const unpackB = (b, n, S) => {
  const d = unbits(b, n * S);
  for (let i = n; i < d.length; i++) d[i] ^= d[i - n];
  return d;
};

const off = (o) => {
  const v = o?.sps1,
    t = o?.tune?.['sps1.learned'],
    a = o?.tune?.['sps1.on'];
  return (
    v === false ||
    v === 0 ||
    (v && typeof v === 'object' && v.learned !== undefined && !(+v.learned > 0)) ||
    (t !== undefined && !(+t > 0)) ||
    (a !== undefined && !(+a > 0))
  );
};

export const plainText = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
    .replace(/\s+/g, '');

let early = null;
export function ahead(options) {
  try {
    const rec = globalThis.__spcrustLearn;
    if (off(options) || typeof KEEP.packTree !== 'function') return null;
    if (rec) return (early = Promise.resolve({ rec }));
    if (!KEEP.hasKept?.(NAME, options)) return (early = null);
    return (early = (async () => {
      const D = await KEEP.unpackTree(await KEEP.readKept(NAME, options));
      if (!D || D.v !== 3) return { why: 'no record' };
      const P = (await import('../spboot/fastload-plan.js')).PLAN;
      if (!D.mark || P?.spcrust?.learned !== D.mark || P.src !== D.src) return { why: 'recorded with another plan' };
      return { D };
    })().catch(() => ({ why: 'unreadable record' })));
  } catch {
    return (early = null);
  }
}

const q = (x, s = 1e3) => (Number.isFinite(x) ? Math.round(x * s) : 0);

function scene(ctx, X) {
  const r = ctx.renderer,
    W = ctx.world,
    F = W.film || ctx.film,
    o = {};
  const part = (k, f) => {
    try {
      o[k] = KEEP.hashOf(f());
    } catch {
      o[k] = '-';
    }
  };
  part('cache', () => X.sig);
  part('shaders', () => X.texts.map(plainText).sort());
  part('modules', () =>
    r.modules
      .map((m) => m.name)
      .filter((n) => n && !/^sp/.test(n))
      .sort(),
  );
  const ts = [];
  for (let t = X.cut.t0; t <= X.cut.t1; t += 0.25) ts.push(t);
  part('cameras', () =>
    ts.map((t) => {
      const c = X.cam(t);
      return [...c.position, ...c.target, c.fovY].map((v) => q(v));
    }),
  );
  part('path', () =>
    ts.map((t) => {
      const p = F?.foxAt?.(t) || X.CAM?.foxAt?.(t);
      return p ? [p[0], p[1], p[2]].map((v) => q(v, 100)) : 0;
    }),
  );
  part('ground', () => {
    const a = [];
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) a.push(q(W.terrain.height(i * 1.5, j * 1.5), 100));
    return a;
  });
  part('trees', () => (F?.trees || []).map((t) => [q(t.x, 100), q(t.z, 100), q(t.h, 10), q(t.r, 100)]));
  part('sun', () => [...r.sun.dir, ...(r.sun.color || [])].map((v) => q(v)));
  part('tune', () =>
    Object.entries(ctx.options?.tune || {})
      .filter(([k]) => !/^sps1\./.test(k))
      .sort(),
  );
  const nums = (g, out = [], pre = '', d = 0) => {
    for (const k of Object.keys(g || {}).sort()) {
      const v = g[k];
      if (typeof v === 'number') out.push(pre + k + '=' + +v.toPrecision(5));
      else if (typeof v === 'boolean') out.push(pre + k + '=' + +v);
      else if (
        v &&
        typeof v === 'object' &&
        d < 2 &&
        (Array.isArray(v) ? v.length <= 16 : Object.getPrototypeOf(v) === Object.prototype)
      )
        nums(v, out, pre + k + '.', d + 1);
    }
    return out;
  };
  part('light', () => nums(W.light?.params));
  part('tex', () => nums(W.tex?.K));
  part('layout', () =>
    Object.keys(X.WL || {})
      .sort()
      .map((k) => {
        const v = X.WL[k];
        return typeof v === 'number'
          ? k + '=' + v
          : v && typeof v === 'object'
            ? k +
              ':' +
              nums(Array.isArray(v) ? { ...Object.fromEntries(v.slice(0, 64).map((e, i) => [i, e])) } : v).join()
            : '';
      }),
  );
  return o;
}

function remap(e, was, L, n) {
  const N = L.tx * L.ty,
    idx = new Int32Array(e.N).fill(-1);
  let c = 0;
  for (let i = 0; i < e.N; i++) if (was[i]) idx[i] = c++;
  const [ex, ey, es] = e.geo,
    [x0, y1, s] = L.geo,
    r = s / es,
    inset = 0.2;
  const from = new Int32Array(N * 4),
    cnt = new Uint8Array(N);
  const cut = (a, len) => {
    let i0 = Math.floor(a + inset * r),
      i1 = Math.floor(a + (1 - inset) * r);
    if (i1 < i0) i1 = i0;
    i1 = Math.min(i1, i0 + 1);
    return [Math.max(0, i0), Math.min(len - 1, i1)];
  };
  for (let y = 0; y < L.ty; y++) {
    const [j0, j1] = cut((ey - y1) / es + y * r, e.ty);
    for (let x = 0; x < L.tx; x++) {
      const [i0, i1] = cut((x0 - ex) / es + x * r, e.tx),
        t = y * L.tx + x;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) from[t * 4 + cnt[t]++] = j * e.tx + i;
    }
  }
  let lost = 0;
  const none = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = L.at[i];
    let any = 0;
    for (let q = 0; q < cnt[t]; q++) if (idx[from[t * 4 + q]] >= 0) any = 1;
    if (!any) {
      none[i] = 1;
      lost++;
    }
  }
  return {
    lost,
    list(B, S, span, miss) {
      const o = new Uint8Array(n * S);
      for (let k = 0; k < S; k++) {
        const [k0, k1] = span(k);
        for (let i = 0; i < n; i++) {
          if (none[i]) {
            o[k * n + i] = miss;
            continue;
          }
          const t = L.at[i];
          let v = 0;
          for (let q = 0; q < cnt[t] && !v; q++) {
            const j = idx[from[t * 4 + q]];
            if (j >= 0) for (let m = k0; m <= k1; m++) v |= B[m * e.n + j];
          }
          o[k * n + i] = v;
        }
      }
      return o;
    },
    grid(G) {
      const o = new Uint8Array(N);
      for (let t = 0; t < N; t++)
        for (let q = 0; q < cnt[t]; q++)
          if (G[from[t * 4 + q]]) {
            o[t] = 1;
            break;
          }
      return o;
    },
  };
}

export async function open(ctx, R, plan, X) {
  const none = { get: () => null, put: () => null, end: () => {} };
  try {
    if (!plan || off(ctx.options) || typeof KEEP.packTree !== 'function') return none;
    const rep = (R.learned = { used: 0, missed: 0 });
    const t0 = performance.now();
    const E = await (early || ahead(ctx.options));
    early = null;
    rep.waitMs = Math.round(performance.now() - t0);
    if (!E || E.why) {
      rep.why = E?.why || 'no record';
      return none;
    }
    const key = scene(ctx, X);
    if (E.rec) {
      const out = { v: 3, key, src: E.rec.src, mark: E.rec.mark, list: {}, film: null };
      E.rec.out = () => (Object.keys(out.list).length && out.film ? KEEP.packTree(out) : new Uint8Array(0));
      return {
        get: () => null,
        put(id, L) {
          const e = {
            refs: [],
            marks: [],
            geo: L.geo,
            tx: L.tx,
            ty: L.ty,
            fh: L.fh,
            at: bits(L.idx.map((i) => (i >= 0 ? 1 : 0))),
          };
          return {
            learn(x) {
              Object.assign(e, {
                n: x.n,
                S: x.S,
                N: x.N,
                grain: x.grain,
                keen: x.keen,
                probe: x.probe,
                P: bits(x.P),
                avg: x.avg,
                refs: x.refs.map((q) => ({ k: q.k, B: packB(q.B, x.n) })),
              });
            },
            check(marks) {
              e.marks = marks.map((q) => ({ k: q.k, m: bits(q.m), hit: q.hit, err: q.err, n: q.n, off: q.off }));
            },
            guard(g, u) {
              e.g = g;
              e.u = u;
            },
            done() {
              if (e.g) out.list[id] = e;
            },
          };
        },
        end(F, U) {
          out.film = [F, ...U].map((s) => ({ lo: s.lo.slice(), hi: s.hi.slice() }));
        },
      };
    }
    const D = E.D;
    const diff = [...new Set([...Object.keys(key), ...Object.keys(D.key || {})])].filter((k) => key[k] !== D.key?.[k]);
    if (diff.length) {
      rep.why = 'scene differs: ' + diff.join(', ');
      return none;
    }
    let bad = false;
    return {
      put: () => null,
      get(id, n, S, N, avg, L) {
        const e = D.list[id];
        if (bad || !e) {
          rep.missed++;
          return null;
        }
        if (!e.avg || avg.some((x, i) => Math.abs(x - e.avg[i]) > 0.05 * Math.max(x, e.avg[i]) + 1e-4)) {
          rep.missed++;
          rep.why = 'snow colour differs from the record';
          return null;
        }
        const scale = L.fh / e.fh;
        if (scale < 0.6 || scale > 1.5) {
          rep.missed++;
          rep.why = 'frame size far from the recorded one';
          return null;
        }
        const was = unbits(e.at, e.N);
        let exact =
          e.n === n &&
          e.S === S &&
          e.N === N &&
          e.tx === L.tx &&
          e.geo.every((x, i) => Math.abs(x - L.geo[i]) <= 1e-6 * Math.max(1e-3, Math.abs(e.geo[2]) * 8));
        if (exact)
          for (let i = 0; i < N; i++)
            if (was[i] !== (L.idx[i] >= 0 ? 1 : 0)) {
              exact = false;
              break;
            }
        let refs = e.refs.map((q) => ({ k: q.k, B: unpackB(q.B, e.n, e.S) })),
          marks = e.marks.map((q) => ({ ...q, m: unbits(q.m, e.N) })),
          Q = unbits(e.P, e.n),
          probe = e.probe;
        if (!exact) {
          const M = remap(e, was, L, n);
          if (M.lost > 0.1 * n) {
            rep.missed++;
            rep.why = 'layout differs from the record';
            return null;
          }
          const slice = (k) =>
            e.S === S ? k : k === 0 ? 0 : k === e.S - 1 ? S - 1 : Math.min(S - 1, Math.floor(((k + 0.5) / e.S) * S));
          const span = (k) =>
            e.S === S
              ? [k, k]
              : [
                  Math.min(e.S - 1, Math.floor((k / S) * e.S)),
                  Math.min(e.S - 1, Math.max(Math.floor((k / S) * e.S), Math.ceil(((k + 1) / S) * e.S) - 1)),
                ];
          refs = refs.map((q) => ({ k: slice(q.k), B: M.list(q.B, S, span, 1) }));
          Q = M.list(Q, 1, () => [0, 0], 0);
          probe = slice(e.probe);
          const f = n / e.n;
          marks = marks.map((q) => ({
            k: slice(q.k),
            m: M.grid(q.m),
            hit: Math.round(q.hit * f),
            err: q.err,
            n: q.n * f,
            off: q.off * f,
          }));
        }
        const lim = exact ? 0.04 : 0.12;
        return {
          grain: e.grain,
          keen: e.keen,
          probe,
          g: e.g,
          u: e.u,
          refs,
          marks,
          agrees(P) {
            let d = 0;
            for (let i = 0; i < n; i++) if (P[i] !== Q[i]) d++;
            rep.worst = Math.max(rep.worst || 0, +(d / n).toFixed(4));
            if (d > Math.max(8, n * lim)) {
              bad = true;
              rep.missed++;
              rep.why = 'snow differs from the record';
              return false;
            }
            rep.used++;
            if (!exact) rep.scaled = (rep.scaled || 0) + 1;
            return true;
          },
        };
      },
      end(F, U) {
        if (!rep.used) return;
        [F, ...U].forEach((s, j) => {
          const q = D.film[j];
          if (!q || q.lo.length !== s.lo.length) return;
          for (let i = 0; i < s.lo.length; i++) {
            if (q.lo[i] < s.lo[i]) s.lo[i] = q.lo[i];
            if (q.hi[i] > s.hi[i]) s.hi[i] = q.hi[i];
          }
        });
      },
    };
  } catch {
    return none;
  }
}
