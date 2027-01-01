export function joinKey(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9747b28c | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul((b + c) | 0, 0x5bd1e995);
    b ^= b >>> 15;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export const descKey = (D, sig) => joinKey(JSON.stringify([sig, D.vertexBuffers, D.shadowBuffers]) + D.code);
export const GLUE =
  ' , flSel: vec4f } if ((u32(fu.flSel.x) & 0u) != 0u) { } else == select( var _v _w flA flV FlIn 0123456789u';
export function decode(ops, src) {
  src = [...src, GLUE];
  let s = '';
  for (let i = 0; i < ops.length; i += 3) s += src[ops[i]].substr(ops[i + 1], ops[i + 2]);
  return s;
}
const groups = new WeakMap();
function watcher(d, pool) {
  const lays = new Set();
  let off = null;
  const layout = (...a) => {
    const l = pool.layout(...a);
    lays.add(l);
    if (!off) {
      const f = d.createBindGroup,
        own = Object.hasOwn(d, 'createBindGroup'),
        w = (G) => {
          const b = f.call(d, G);
          if (lays.has(G.layout)) groups.set(b, G.entries);
          return b;
        };
      d.createBindGroup = w;
      off = () => {
        off = null;
        if (d.createBindGroup === w) {
          if (own) d.createBindGroup = f;
          else delete d.createBindGroup;
        }
      };
    }
    return l;
  };
  return { layout, off: () => off?.() };
}
export function adapt(d, G, V, D, I, Z) {
  const ub = I.find((e) => e.binding === 0).resource.buffer;
  if (ub.size !== G.at * 4 + 16) throw new Error('uniform');
  d.queue.writeBuffer(ub, G.at * 4, new Float32Array([V.sel]));
  const bindGroup = d.createBindGroup({
    layout: G.layout,
    entries: G.binds.map(
      (e) =>
        I.find((q) => q.binding === e.binding) ||
        G.spare.get(e.binding) ||
        (() => {
          throw new Error('spare');
        })(),
    ),
  });
  let draw = D.draw;
  if (V.map) {
    let cur;
    const pass = {
      setVertexBuffer(i, b) {
        if (!i)
          for (const [k, f] of V.extra) {
            const n = Math.ceil(b.size * f) + 64;
            if (!(Z.b?.size >= n)) Z.b = d.createBuffer({ size: n, usage: 32 });
            cur.setVertexBuffer(k, Z.b);
          }
        cur.setVertexBuffer(V.map[i], b);
      },
      setIndexBuffer: (b, f, o, s) => cur.setIndexBuffer(b, f, o, s),
      drawIndexed: (n, k, f, v, i) => cur.drawIndexed(n, k, f, v, i),
    };
    draw = (p, v) => {
      if (v.kind !== 'main') return D.draw(p, v);
      cur = p;
      D.draw(pass, v);
    };
  }
  return { code: G.code, vertexBuffers: G.out, bindGroupLayout: G.layout, bindGroup, draw };
}
export function joinPool(ctx, pool) {
  const d = ctx.device,
    E = ctx.engine,
    rec = globalThis.flintRec;
  if (rec) {
    const W = watcher(d, pool),
      R = (rec.join = { ctx, pool, groups, adds: [], warms: [], off: W.off });
    return {
      ...pool,
      layout: W.layout,
      warm(D, sig) {
        if (D.bindGroup) pool.warm(D, sig);
        else R.warms.push({ D, sig });
      },
      add(D, sig) {
        const dr = pool.add(D, sig);
        R.adds.push({ D, sig, dr });
        return dr;
      },
    };
  }
  if (!ctx.param('flintjoin', 1)) return pool;
  const of = new Map(),
    built = new Map(),
    Z = {};
  let plan = null,
    held = null,
    warms = null;
  const W = watcher(d, pool);
  const take = (r) => {
    E.drawables.splice(E.drawables.indexOf(r), 1);
    return r;
  };
  const plain = (D, sig, dr) => {
    const r = take(pool.add(D, sig));
    dr.owner = r.owner;
    return r.job.then(() => {
      dr.pipe = r.pipe;
      dr.spipe = r.spipe;
    });
  };
  const build = (G, D) => {
    const k = G.id + D.cullMode;
    let r = built.get(k);
    if (!r) {
      r = take(
        ctx.addDrawable({
          ...D,
          code: G.code,
          vertexBuffers: G.out,
          bindGroupLayout: G.layout,
          bindGroup: undefined,
          castsStaticShadow: G.cast.includes(D.cullMode),
          draw() {},
        }),
      );
      const i = E.pending.indexOf(r.job);
      if (i >= 0) E.pending[i] = r.job.catch(() => {});
      r.job.catch(() => {});
      built.set(k, r);
    }
    return r;
  };
  function flush() {
    const H = held;
    held = null;
    W.off();
    for (const { D, J } of H)
      for (const e of groups.get(D.bindGroup)) if (!J.G.spare.has(e.binding)) J.G.spare.set(e.binding, e);
    for (const { D, sig, dr, J } of H) {
      let A;
      try {
        A = adapt(d, J.G, J.V, D, groups.get(D.bindGroup), Z);
      } catch (e) {
        dr.go(plain(D, sig, dr));
        continue;
      }
      const r = build(J.G, D);
      dr.owner = r.owner;
      dr.go(
        r.job.then(
          () => {
            Object.assign(dr, A, { pipe: r.pipe, spipe: D.castsStaticShadow ? r.spipe : undefined });
          },
          (e) => {
            console.warn('flint: joined shader failed', e?.message);
            return plain(D, sig, dr);
          },
        ),
      );
    }
  }
  const find = (D, sig) => of.get(sig + D.code);
  function start() {
    const L = warms;
    warms = null;
    try {
      const src = new Map();
      for (const [D, sig] of L) src.set(descKey(D, sig), [D, sig]);
      plan.forEach((G, id) => {
        const S = G.v.map((V) => src.get(V.key));
        if (S.some((x) => !x)) return;
        Object.assign(G, {
          id,
          code: decode(
            G.ops,
            S.map((x) => x[0].code),
          ),
          layout: d.createBindGroupLayout({ entries: G.binds }),
          spare: new Map(),
        });
        G.v.forEach((V, i) => of.set(S[i][1] + S[i][0].code, { G, V }));
      });
    } catch (e) {
      of.clear();
    }
    for (const [D, sig] of L) warm(D, sig);
  }
  const warm = (D, sig) => {
    const J = find(D, sig);
    if (J) build(J.G, D);
    else pool.warm(D, sig);
  };
  return {
    ...pool,
    layout: (...a) => (of.size || warms ? W.layout(...a) : pool.layout(...a)),
    join(P) {
      if (!plan && P) {
        plan = P;
        warms = [];
        queueMicrotask(start);
      }
    },
    has: (D, sig) => pool.has(D, sig) || !!find(D, sig),
    warm(D, sig) {
      if (warms) warms.push([D, sig]);
      else warm(D, sig);
    },
    add(D, sig) {
      const J = groups.has(D.bindGroup) && find(D, sig);
      if (!J || (D.castsStaticShadow && !J.G.cast.includes(D.cullMode))) return pool.add(D, sig);
      const dr = { ...D, layer: 'opaque', owner: E.owner || 'terrain', readsScene: false };
      dr.job = new Promise((res, rej) => {
        dr.go = (j) => j.then(res, rej);
      });
      dr.job.catch(() => {});
      E.pending.push(dr.job);
      E.drawables.push(dr);
      (held ||= (queueMicrotask(flush), [])).push({ D, sig, dr, J });
      return dr;
    },
  };
}
