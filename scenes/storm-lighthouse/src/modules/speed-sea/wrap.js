export function speedOff(options, name) {
  const o = options?.speedOcean;
  if (o === false || o === 'off' || o === 'false' || o === '0' || o === 0) return true;
  return String(o || '')
    .split(',')
    .includes('-' + name);
}
export const liveOff = (engine, name) => {
  const o = engine?.off;
  return !!o && o.size > 0 && (o.has('speed-ocean') || o.has('speed-ocean-' + name));
};

const KEY = Symbol.for('speed-ocean.wrap');

function tap(obj, key, make) {
  const had = Object.prototype.hasOwnProperty.call(obj, key),
    prev = obj[key];
  const mine = make(prev.bind(obj));
  obj[key] = mine;
  return () => {
    if (obj[key] !== mine) return;
    if (had) obj[key] = prev;
    else delete obj[key];
  };
}

const copyDesc = (d) =>
  d.entries
    ? { ...d, entries: [...d.entries].map((e) => ({ ...e })) }
    : d.bindGroupLayouts
      ? { ...d, bindGroupLayouts: [...d.bindGroupLayouts] }
      : d;

function hostOf(Sea) {
  if (Sea[KEY]) return Sea[KEY];
  const H = (Sea[KEY] = { parts: [] });
  const init = Sea.prototype.init;
  Sea.prototype.init = async function (ctx, ...rest) {
    const parts = H.parts.filter((p) => !speedOff(ctx.options, p.name));
    if (!parts.length) return init.call(this, ctx, ...rest);
    const dev = ctx.device;
    const made = new Map(),
      pending = [];
    const S = {
      sea: this,
      ctx,
      dev,
      engine: ctx.engine,
      applied: [],
      handles: {},
      src: null,
      desc: null,
      pipe: null,
      made,
      own: (r) => (this.owned?.push(r), r),
      descOf: (o) => (o ? made.get(o) : undefined),
      regroup(bg, change, layout) {
        const d = made.get(bg);
        if (!d) return null;
        const res = (r) => (r instanceof GPUBuffer ? { buffer: r } : r);
        const entries = d.entries.map((e) =>
          e.binding in change ? { binding: e.binding, resource: res(change[e.binding]) } : e,
        );
        for (const k in change)
          if (!entries.some((e) => e.binding === +k)) entries.push({ binding: +k, resource: res(change[k]) });
        return dev.createBindGroup({ label: d.label, layout: layout || d.layout, entries });
      },
      extend(g, bg, list) {
        const pl = made.get(S.desc?.layout),
          gd = made.get(bg);
        if (!pl?.bindGroupLayouts || !gd || pl.bindGroupLayouts[g] !== gd.layout) return null;
        const ld = made.get(gd.layout);
        if (!ld?.entries) return null;
        const first = Math.max(-1, ...ld.entries.map((e) => e.binding)) + 1;
        const layout = dev.createBindGroupLayout({
          entries: [
            ...ld.entries,
            ...list.map((x, i) => ({
              visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
              ...x.entry,
              binding: first + i,
            })),
          ],
        });
        const groups = pl.bindGroupLayouts.map((l, i) => (i === g ? layout : l));
        const change = {};
        list.forEach((x, i) => {
          change[first + i] = x.resource;
        });
        return {
          first,
          layout: dev.createPipelineLayout({ bindGroupLayouts: groups }),
          group: { index: g, host: bg, mine: S.regroup(bg, change, layout) },
        };
      },
    };
    this.speedWrap = S;
    const c = Object.create(ctx);
    c.shader = (code, label) => {
      const m = ctx.shader(code, label);
      if (label === 'parcelSurface' && !S.module) {
        S.src = code;
        S.module = m;
      }
      return m;
    };
    const note = (d, p) => {
      made.set(p, d);
      if (S.module && !S.pipe && d.vertex?.module === S.module && d.fragment) S.pipe = p;
    };
    const isSurf = (d) => S.module && !S.desc && d?.vertex?.module === S.module && d.fragment;
    const undo = [
      ...[
        'createBindGroupLayout',
        'createPipelineLayout',
        'createBindGroup',
        'createComputePipeline',
        'createRenderPipeline',
      ].map((k) =>
        tap(dev, k, (f) => (d) => {
          const o = f(d);
          if (isSurf(d)) S.desc = d;
          if (o && d) note(copyDesc(d), o);
          return o;
        }),
      ),
      ...['createRenderPipelineAsync', 'createComputePipelineAsync'].map((k) =>
        tap(dev, k, (f) => (d) => {
          const p = f(d);
          if (isSurf(d)) S.desc = d;
          if (d && p?.then)
            pending.push(
              p.then(
                (o) => note(d, o),
                () => {},
              ),
            );
          return p;
        }),
      ),
    ];
    let r;
    try {
      r = await init.call(this, c, ...rest);
    } finally {
      undo.forEach((u) => u());
    }
    if (this.ctx === c) this.ctx = ctx;
    S.ready = Promise.all(pending);
    const live = [];
    parts.sort((a, b) => (a.late ? 1 : 0) - (b.late ? 1 : 0));
    for (const p of parts) {
      try {
        const h = p.attach(S);
        if (h) {
          h.offKey = 'speed-ocean-' + p.name;
          live.push(h);
          S.applied.push(p.name);
          S.handles[p.name] = h;
        }
      } catch (e) {
        console.warn('[speed-ocean] ' + p.name + ' skipped:', e?.message || e);
      }
    }
    for (const h of live) h.start?.();
    if (!live.length) return r;
    const prepare = this.prepare,
      draw = this.drawWater;
    const off = (h) => {
      const o = S.engine.off;
      return !!o && o.size > 0 && (o.has('speed-ocean') || (!h.keep && o.has(h.offKey)));
    };
    this.prepare = function (enc, fr) {
      if (fr !== S.engine.currentFrame) return prepare.call(this, enc, fr);
      for (const h of live) {
        h.idle = off(h);
        if (!h.idle) h.before?.(fr);
      }
      let out;
      try {
        out = prepare.call(this, enc, fr);
      } finally {
        for (const h of live) if (!h.idle) h.after?.(fr);
      }
      return out;
    };
    if (draw && live.some((h) => h.pass))
      this.drawWater = function (pass, fr) {
        let p = pass;
        for (const h of live) {
          h.skip = off(h);
          if (h.pass && !h.skip) p = h.pass(p, fr) || p;
        }
        const out = draw.call(this, p, fr);
        for (const h of live) if (!h.skip) h.drawn?.(fr);
        return out;
      };
    return r;
  };
  return H;
}

export function wrapSea(Sea, ...parts) {
  if (typeof Sea?.prototype?.init !== 'function' || typeof Sea.prototype.prepare !== 'function') return;
  const H = hostOf(Sea);
  for (const p of parts) if (p && !H.parts.some((q) => q.name === p.name)) H.parts.push(p);
}

export function holdLoad(owner, job) {
  const prev = owner.busy?.then ? owner.busy : null;
  const done = Promise.all([job, prev])
    .catch(() => {})
    .then(() => {
      if (owner.busy === done) owner.busy = null;
    });
  owner.busy = done;
  return done;
}

const CALLS = [
  'setPipeline',
  'setBindGroup',
  'setVertexBuffer',
  'setIndexBuffer',
  'draw',
  'drawIndexed',
  'drawIndirect',
  'drawIndexedIndirect',
  'setViewport',
  'setScissorRect',
  'setBlendConstant',
  'setStencilReference',
  'executeBundles',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
  'beginOcclusionQuery',
  'endOcclusionQuery',
  'writeTimestamp',
  'multiDrawIndirect',
  'multiDrawIndexedIndirect',
  'setImmediates',
];

export function proxyPass(over) {
  const o = {
    target: null,
    use(pass) {
      o.target = pass;
      return o;
    },
  };
  const names = new Set(CALLS);
  for (let P = globalThis.GPURenderPassEncoder?.prototype; P && P !== Object.prototype; P = Object.getPrototypeOf(P)) {
    for (const k of Object.getOwnPropertyNames(P))
      if (k !== 'constructor' && k !== 'end' && typeof Object.getOwnPropertyDescriptor(P, k).value === 'function')
        names.add(k);
  }
  for (const k of names)
    o[k] =
      over[k] ||
      function (...a) {
        return o.target[k](...a);
      };
  for (const k in over) o[k] = over[k];
  return o;
}

export function variantPass(S, pick) {
  const sea = S.sea;
  let cur = null,
    held = false,
    bound = null;
  const P = proxyPass({
    setPipeline(p) {
      const v = p && p === (S.pipe || sea.pipe) ? pick() : null;
      if (held) {
        P.target.setPipeline(S.pipe || sea.pipe);
        held = false;
      }
      cur = v;
      if (v?.group && bound !== v.group.host) {
        if (bound) {
          cur = null;
          P.target.setPipeline(p);
          return;
        }
        held = true;
        return;
      }
      P.target.setPipeline(v ? v.pipe : p);
    },
    setBindGroup(i, bg, ...a) {
      if (i === 2) bound = bg;
      if (cur?.group && i === cur.group.index) {
        if (bg === cur.group.host && !a.length) {
          if (held) {
            P.target.setPipeline(cur.pipe);
            held = false;
          }
          P.target.setBindGroup(i, cur.group.mine);
          return;
        }
        P.target.setPipeline(S.pipe || sea.pipe);
        held = false;
        cur = null;
      }
      P.target.setBindGroup(i, bg, ...a);
    },
  });
  for (const k of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']) {
    const f = P[k];
    P[k] = function (...a) {
      if (held) {
        P.target.setPipeline(S.pipe || sea.pipe);
        held = false;
        cur = null;
      }
      return f(...a);
    };
  }
  return {
    pass(pass) {
      cur = null;
      held = false;
      bound = null;
      return P.use(pass);
    },
    drawn() {
      if (held) {
        P.target.setPipeline(S.pipe || sea.pipe);
        held = false;
      }
      P.target = null;
      cur = null;
    },
  };
}
