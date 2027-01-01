import { holdLoad, proxyPass } from './wrap.js';
import { mountOff, liveOff, tap } from './common.js';
import { foldPlan } from './fold.js';
import { lightFilter } from './filter.js';
import { maskSkips } from './skips.js';
import { RING, blocksOf, writeParts } from '../parcel/rings.js';

const isSeam = (m, sea) =>
  m && m !== sea && m.sea === sea && typeof m.origDraw === 'function' && 'pipe' in m && 'group' in m;

const ownFold = (m) => !!(m.fast?.applied?.some?.((a) => /fold/.test(a)) || m.speedSeam?.fold);

const otherSplit = (sea) => {
  const s = sea.fx?.split;
  return s && typeof s === 'object' && s.on && !Object.isFrozen(s) ? s : null;
};

export function seamBridge(ON, beside = null) {
  return {
    name: 'seam',
    late: true,
    attach(S) {
      const { sea, dev, engine, ctx } = S;
      const split = !!ON['seam-split'] && !mountOff(ctx, 'seam-split');
      const fold = !!ON['seam-fold'] && !mountOff(ctx, 'seam-fold');
      const soft = fold && !!ON['seam-soft'] && !mountOff(ctx, 'seam-soft');
      const host =
        beside && split && S.handles.cull && !S.handles.cull.begin && typeof S.handles.cull.pass === 'function'
          ? S.handles.cull
          : null;
      let own = null;
      if (host) {
        try {
          own = beside.attach(S);
        } catch {
          own = null;
        }
        if (own) own.off = () => liveOff(engine, 'mesh-cull');
      }
      if (!split && !fold && !S.handles.cull?.begin) return null;
      const rec = split || fold ? record(S, fold) : null;
      const seams = [];
      let n = 0,
        inner = null,
        cur = null,
        bound = null,
        real = null,
        vb = null,
        cull = null,
        culling = false;
      let userOff = false;
      const P = proxyPass({
        setPipeline(p) {
          P.target.setPipeline((cur?.swap && cur.swap.get(p)) || p);
        },
        setBindGroup(i, g, ...a) {
          P.target.setBindGroup(i, cur?.swap && cur.group && g === cur.m.group ? cur.group : g, ...a);
        },
        setIndexBuffer(b, f, ...a) {
          bound = b;
          real = b;
          P.target.setIndexBuffer(b, f, ...a);
        },
        drawIndexed(n, inst, first, base, l) {
          if (culling) {
            const X = cur.X,
              plain = (inst ?? 1) === 1 && !base,
              k = l || 0;
            if (plain && bound === X.src) {
              const R = X.range(first || 0, n);
              if (R) {
                if (real !== X.ib) {
                  P.target.setIndexBuffer(X.ib, 'uint32');
                  real = X.ib;
                }
                X.draw(P.target, R, k);
                return;
              }
            } else if (plain && bound === sea.ib && vb === sea.vb) {
              const q = sea.sets[sea.pick[k]];
              if (q && q[0] === (first || 0) && q[1] === n) {
                if (real !== cull.ib) {
                  P.target.setIndexBuffer(cull.ib, 'uint32');
                  real = cull.ib;
                }
                cull.rings.drawLevel(P.target, k);
                return;
              }
            }
            if (real !== bound) {
              P.target.setIndexBuffer(bound, 'uint32');
              real = bound;
            }
          }
          if (bound === cur.X?.src) cur.X.flush?.();
          P.target.drawIndexed(n, inst, first, base, l);
        },
        setVertexBuffer(i, b, ...a) {
          if (i === 0) vb = b;
          P.target.setVertexBuffer(i, b, ...a);
        },
        drawIndexedIndirect(b, o) {
          cur.X?.flush?.();
          P.target.drawIndexedIndirect(b, o);
        },
      });
      const outer = function (p, fr, ...rest) {
        let s = null,
          k = 0;
        for (const q of seams)
          if (q.m.on > 0 && q.m.pipe) {
            s = q;
            k++;
          }
        const plain = () => {
          for (const q of seams) q.X?.flush?.();
          return inner.call(this, p, fr, ...rest);
        };
        if (k !== 1 || cur || !fr || fr !== engine.currentFrame) return plain();
        const H = S.handles,
          held = H.cull;
        cull = own || held;
        s.swap = null;
        if (s.F) s.F.update();
        if (s.F && !liveOff(engine, 'seam-fold') && !(s.F.soft && liveOff(engine, 'seam-soft'))) {
          const v = s.F.pick();
          if (v) {
            s.swap = v;
            s.group = s.F.group;
          }
        }
        const mine = !!(split && cull?.begin && s.X && !liveOff(engine, 'seam-split'));
        const other = mine ? otherSplit(sea) : null,
          was = other?.on;
        const lent = !!other && !userOff && !!engine.off?.has('speed-ocean-cull');
        if (lent) engine.off.delete('speed-ocean-cull');
        const idle = !!cull?.begin && !!cull.off?.();
        const hide = idle || mine;
        if (!hide && !s.swap) return plain();
        cur = s;
        bound = real = vb = null;
        let hp, hd;
        if (hide) {
          if (other) other.on = false;
          culling = !idle && cull.begin(fr);
          H.cull = undefined;
          if (own) {
            hp = host.pass;
            hd = host.drawn;
            host.pass = undefined;
            host.drawn = undefined;
          }
        }
        if (!culling) s.X?.flush?.();
        try {
          return inner.call(this, P.use(p), fr, ...rest);
        } finally {
          if (hide) {
            H.cull = held;
            cull.end();
            if (own) {
              host.pass = hp;
              host.drawn = hd;
            }
            if (other) other.on = was;
            if (lent) engine.off.add('speed-ocean-cull');
          }
          culling = false;
          cur = null;
          P.target = null;
        }
      };
      const scan = () => {
        for (const m of engine.modules || []) {
          if (!isSeam(m, sea) || seams.some((q) => q.m === m)) continue;
          const q = { m, X: null, F: null, swap: null, group: null };
          seams.push(q);
          try {
            const cull = own || S.handles.cull;
            if (split && cull?.rings && !m.fast?.split) {
              if (m.split?.ib && typeof m.split.update === 'function' && plainDisp(srcOf(rec, m)))
                q.X = splitRanges(S, m.split, cull.rings, () => culling && cur === q);
              if (!q.X) q.X = { src: {}, range: () => null };
            }
            if (fold && rec && !ownFold(m)) q.F = seamFolder(S, m, rec, soft, ON);
          } catch (e) {
            console.warn('[speed-sea] seam skipped:', e?.message || e);
          }
        }
        if (seams.length && sea.drawWater !== outer && !inner) {
          inner = sea.drawWater;
          Object.assign(outer, inner);
          sea.drawWater = outer;
        }
      };
      return {
        keep: true,
        seams,
        culler: own,
        after() {
          if (rec && n === 0) rec.stop();
          if (n++ < 4 || (!inner && n % 120 === 0)) scan();
          if (rec && n === 4) rec.drop();
          userOff = !!engine.off?.has('speed-ocean-cull');
        },
      };
    },
  };
}

let work = new Uint32Array(0);
const workOf = (n) => (work.length >= n ? work : (work = new Uint32Array(n)));
function splitRanges(S, sp, c, now) {
  const { dev } = S,
    M = c.cells;
  const cap = sp.ib.size / 4,
    slot = M * M * 6,
    slots = Math.floor(cap / slot);
  if (!(cap > 0) || cap > 8e6 || !(sp.parts instanceof Map) || M !== RING.cells) return null;
  const ib = S.own(
    dev.createBuffer({ label: 'seamCull', size: cap * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }),
  );
  let ranges = new Map(),
    dirty = true,
    known = false,
    owed = 0;
  const kept = new Array(slots).fill(null);
  const flush = () => {
    if (owed) {
      const w = workOf(cap);
      writeParts(sp.parts, w);
      dev.queue.writeBuffer(sp.ib, 0, w, 0, owed);
      owed = 0;
    }
  };
  const update = sp.update;
  sp.update = function (...a) {
    const q = dev.queue;
    const undo = tap(
      q,
      'writeBuffer',
      (f) =>
        function (b, off, data, o = 0, n) {
          if (b === sp.ib) {
            const len = n === undefined ? data.length - o : n;
            if (data instanceof Uint32Array && !off && !o && len <= cap) {
              dirty = known = true;
              owed = 0;
              if (now()) {
                owed = len;
                return;
              }
            } else {
              owed = 0;
              known = false;
            }
          }
          return f.apply(this, arguments);
        },
    );
    try {
      return update.apply(this, a);
    } finally {
      undo();
    }
  };
  const rebuild = () => {
    ranges = new Map();
    dirty = false;
    const todo = [];
    for (const L of [sp.far, sp.near])
      for (const r of L || []) {
        if (!r || !r[1]) continue;
        const [f0, n] = r,
          q = sp.parts.get(f0);
        if (q && q.n === n && f0 + n <= cap) todo.push([f0, n, q]);
      }
    const busy = new Set(),
      fresh = [],
      find = (q) => kept.findIndex((e) => e?.gen === q.P.gen);
    const use = (k, f0, n, q) => {
      busy.add(k);
      ranges.set(f0, { n, R: kept[k].R[q.inside ? 1 : 0] });
    };
    for (const t of todo) {
      const k = find(t[2]);
      if (k < 0) fresh.push(t);
      else use(k, ...t);
    }
    const end = (R, d) => (R.length ? R[R.length - 2] + R[R.length - 1] : d);
    for (const t of fresh) {
      const { P } = t[2];
      let k = find(t[2]);
      if (k < 0) {
        k = kept.findIndex((e, i) => !busy.has(i) && e?.l === P.l);
        if (k < 0) k = kept.findIndex((e, i) => !busy.has(i) && !e);
        if (k < 0) k = kept.findIndex((e, i) => !busy.has(i));
        if (k < 0) continue;
        const w = workOf(cap),
          at = k * slot,
          A = blocksOf({ P, inside: false }, c.cols, c.rows, w, at);
        const B = blocksOf({ P, inside: true }, c.cols, c.rows, w, end(A, at));
        dev.queue.writeBuffer(ib, at * 4, w, at, end(B, end(A, at)) - at);
        kept[k] = { gen: P.gen, l: P.l, R: [A, B] };
      }
      use(k, ...t);
    }
  };
  return {
    src: sp.ib,
    ib,
    flush,
    range(f0, n) {
      if (!known) return null;
      if (dirty) rebuild();
      const r = ranges.get(f0);
      return r && r.n === n ? r.R : null;
    },
    draw(p, R, l) {
      let s0 = 0,
        n = 0;
      const o = l * c.blocks;
      for (let i = 0; i < R.length; i += 3) {
        if (!c.vis[o + R[i]]) continue;
        if (n && s0 + n === R[i + 1]) n += R[i + 2];
        else {
          if (n) p.drawIndexed(n, 1, s0, 0, l);
          s0 = R[i + 1];
          n = R[i + 2];
        }
      }
      if (n) p.drawIndexed(n, 1, s0, 0, l);
    },
  };
}

const srcOf = (R, m) => {
  const d = R?.pipes.get(m.pipe);
  return d ? R.code.get(d.vertex.module) : null;
};

function plainDisp(src) {
  if (!src) return false;
  const m = /fn seaDisp\([^)]*\)\s*->\s*vec4f\s*\{([\s\S]*?)\n\}/.exec(src);
  if (!m) return false;
  const b = m[1].replace(/\/\/[^\n]*/g, '');
  const w = b.match(/(?<![\w.])[od](?:\.\w+)?\s*[-+*/]?=[^=][^;]*;/g) || [];
  return (
    /var o\s*=\s*mix\(d\.xyz, a\.xyz,/.test(b) &&
    /return vec4f\(o, d\.w\);/.test(b) &&
    w.every((x) => /^(?:o\s*=\s*mix\(d\.xyz, a\.xyz,|o\.y\s*-=|d\s*=\s*(?:a|seamSeaDisp0\(p, sp\));)/.test(x))
  );
}

function record(S, full) {
  const { dev, engine } = S;
  if (typeof engine.shader !== 'function') return null;
  const R = { code: new Map(), pipes: new Map(), groups: new Map(), lays: new Map(), pls: new Map(), jobs: [] };
  const undo = [
    tap(
      engine,
      'shader',
      (f) =>
        function (code, label, ...a) {
          const m = f.call(this, code, label, ...a);
          if (
            typeof code === 'string' &&
            m &&
            code.includes('var o: SceneOut;') &&
            /fn seaDisp\(|fn seamSeaDisp0\(/.test(code)
          )
            R.code.set(m, code);
          return m;
        },
    ),
    ...(full
      ? [
          tap(
            dev,
            'createBindGroupLayout',
            (f) =>
              function (d) {
                const o = f.call(this, d);
                if (d?.entries)
                  R.lays.set(
                    o,
                    [...d.entries].map((e) => ({ ...e })),
                  );
                return o;
              },
          ),
          tap(
            dev,
            'createPipelineLayout',
            (f) =>
              function (d) {
                const o = f.call(this, d);
                if (d?.bindGroupLayouts) R.pls.set(o, [...d.bindGroupLayouts]);
                return o;
              },
          ),
          tap(
            dev,
            'createBindGroup',
            (f) =>
              function (d) {
                const o = f.call(this, d);
                if (d && R.lays.has(d.layout))
                  R.groups.set(o, { layout: d.layout, entries: [...d.entries].map((e) => ({ ...e })) });
                return o;
              },
          ),
        ]
      : []),
    tap(
      dev,
      'createRenderPipelineAsync',
      (f) =>
        function (d) {
          const p = f.call(this, d);
          if (d?.vertex && R.code.has(d.vertex.module))
            R.jobs.push(
              p.then(
                (o) => {
                  R.pipes.set(o, d);
                },
                () => {},
              ),
            );
          return p;
        },
    ),
  ];
  R.stop = () => {
    while (undo.length) undo.pop()();
  };
  R.drop = () => {
    for (const k of ['code', 'pipes', 'groups', 'lays', 'pls']) R[k].clear();
    R.jobs.length = 0;
  };
  return R;
}

function seamFolder(S, m, R, soft, ON) {
  const { sea, dev, engine, ctx } = S;
  const d0 = R.pipes.get(m.pipe);
  if (!d0 || !d0.fragment || d0.fragment.module !== d0.vertex.module || !d0.layout || d0.layout === 'auto') return null;
  const mod = d0.vertex.module,
    src = R.code.get(mod);
  const mine = [...R.pipes].filter(
    ([, d]) => d.vertex.module === mod && d.fragment?.module === mod && d.layout === d0.layout,
  );
  const views = engine.frame?.views;
  if (!views || !(sea.u?.length >= 72)) return null;
  const lean = ON['skip-masks'] && !mountOff(ctx, 'skip-masks') ? maskSkips(src) : null;
  let code = lean || src,
    full = src,
    layout = null,
    group = null;
  if (soft) {
    const g = R.groups.get(m.group),
      pl = R.pls.get(d0.layout),
      ld = g && R.lays.get(g.layout);
    if (
      g &&
      pl &&
      ld &&
      pl[2] === g.layout &&
      (ctx.lib.resolve(src).match(/var\s+\w+\s*:\s*sampler/g) || []).length <
        (dev.limits.maxSamplersPerShaderStage || 16)
    ) {
      const b = Math.max(...ld.map((e) => e.binding)) + 1,
        L = lightFilter(src, b);
      if (L) {
        const gl = dev.createBindGroupLayout({
          entries: [...ld, { binding: b, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, sampler: {} }],
        });
        layout = dev.createPipelineLayout({ bindGroupLayouts: pl.map((l, i) => (i === 2 ? gl : l)) });
        const smp = dev.createSampler({
          minFilter: 'linear',
          magFilter: 'linear',
          mipmapFilter: 'linear',
          addressModeU: 'repeat',
          addressModeV: 'repeat',
          addressModeW: 'repeat',
          maxAnisotropy: 4,
        });
        group = dev.createBindGroup({ layout: gl, entries: [...g.entries, { binding: b, resource: smp }] });
        full = L.code;
        code = (lean && lightFilter(lean, b)?.code) || L.code;
      }
    }
  }
  const plan = foldPlan(code, views, sea.u.length);
  if (!plan) return null;
  const hostGroup = m.group;
  const now = new Float32Array(plan.slots.length),
    last = new Float32Array(plan.slots.length);
  const variants = [];
  let built = 0,
    pending = false,
    steady = 0,
    frames = 0,
    hits = 0,
    active = null;
  const compile = (text) => {
    const module = dev.createShaderModule({ label: 'seamSurfaceFolded', code: ctx.lib.resolve(text) });
    return Promise.all(
      mine.map(([p, d]) =>
        dev
          .createRenderPipelineAsync({
            ...d,
            ...(layout ? { layout } : {}),
            label: (d.label || 'seam') + 'Folded',
            vertex: { ...d.vertex, module },
            fragment: { ...d.fragment, module },
          })
          .then((q) => [p, q]),
      ),
    ).then((L) => new Map(L));
  };
  const start = () => {
    const b = plan.build(now.slice());
    if (!b.count) {
      built = 9;
      return;
    }
    built++;
    pending = true;
    const v = { holds: b.holds, map: null, vals: now.slice() };
    variants.push(v);
    holdLoad(
      sea,
      compile(b.code)
        .then(
          (L) => {
            v.map = L;
          },
          (e) => {
            v.failed = String(e?.message || e);
          },
        )
        .then(() => {
          pending = false;
        }),
    );
  };
  const F = m.fader;
  let back = null;
  if (F && typeof F.run === 'function') {
    const run = F.run;
    F.run = function (draw, enc, ...a) {
      const v = api.pick();
      if (!v || !enc) return run.call(this, draw, enc, ...a);
      back = v;
      const undo = tap(
        enc,
        'beginRenderPass',
        (f) =>
          function (d) {
            const p = f.call(this, d);
            if (!back) return p;
            const sp = p.setPipeline,
              sg = p.setBindGroup;
            let on = false;
            p.setPipeline = function (q) {
              const w = v.get(q);
              on = !!w;
              return sp.call(this, w || q);
            };
            if (group)
              p.setBindGroup = function (i, g, ...r) {
                return sg.call(this, i, on && g === hostGroup ? group : g, ...r);
              };
            return p;
          },
      );
      const done = () => {
        back = null;
        undo();
      };
      try {
        return run.call(
          this,
          (...x) => {
            done();
            return draw(...x);
          },
          enc,
          ...a,
        );
      } finally {
        done();
      }
    };
  }
  const api = {
    group,
    soft: !!group,
    count: mine.length,
    get stats() {
      return { built, frames, hits, active: !!active, failed: variants.map((v) => v.failed).filter(Boolean) };
    },
    update() {
      plan.read(sea.u, views, now);
      frames++;
      if (!(active && active.holds(now))) active = variants.find((v) => v.map && v.holds(now)) || null;
      if (active) {
        hits++;
        return;
      }
      let same = frames > 1;
      for (let i = 0; i < now.length; i++)
        if (now[i] !== last[i]) {
          same = false;
          last[i] = now[i];
        }
      steady = same ? steady + 1 : 0;
      if (pending || built >= 2 || variants.some((v) => v.holds(now))) return;
      const loading =
        !(engine.stats?.loadMs > 0) && (engine.evo && 'version' in engine.evo ? engine.evo.version > 1 : frames > 1);
      if (loading && (built === 0 || steady >= 1)) start();
    },
    pick() {
      if (!active || liveOff(engine, 'seam-fold') || (group && liveOff(engine, 'seam-soft')) || m.group !== hostGroup)
        return null;
      if (!active.holds(plan.read(sea.u, views, now))) return null;
      if (lean && liveOff(engine, 'skip-masks')) {
        const v = active;
        if (v.full === undefined) {
          v.full = null;
          holdLoad(
            sea,
            compile(foldPlan(full, views, sea.u.length).build(v.vals).code).then((L) => {
              v.full = L;
            }),
          );
        }
        return v.full;
      }
      return active.map;
    },
  };
  return api;
}
