const isBuf = (b) => !!b && typeof b === 'object' && typeof b.size === 'number' && typeof b.unmap === 'function';
const bytes = (d, a = 0, n) => {
  if (!ArrayBuffer.isView(d)) return new Uint8Array(d, a, n ?? d.byteLength - a);
  const e = d.BYTES_PER_ELEMENT || 1;
  return new Uint8Array(d.buffer, d.byteOffset + a * e, n !== undefined ? n * e : d.byteLength - a * e);
};

export const WIRE = (globalThis.__spfleshWire ||= {
  mods: [],
  entry: new WeakMap(),
  byLabel: new Map(),
  groups: new WeakMap(),
  list: [],
  data: new Map(),
  watch: true,
  tap: false,
  armed: false,
  mine: false,
  runs: new WeakMap(),
  byBufs: [],
  learn: null,
  seen: null,
  ctl: null,
  onMod: null,
});

export function install() {
  const V = WIRE,
    D = globalThis.GPUDevice?.prototype,
    Q = globalThis.GPUQueue?.prototype,
    C = globalThis.GPUComputePassEncoder?.prototype,
    B = globalThis.GPUBuffer?.prototype;
  if (V.raw || !D || !Q || !C || !B) return V;
  const raw = (V.raw = {
    cs: D.createShaderModule,
    cp: D.createComputePipeline,
    ca: D.createComputePipelineAsync,
    bg: D.createBindGroup,
    cb: D.createBuffer,
    wb: Q.writeBuffer,
    sp: C.setPipeline,
    sb: C.setBindGroup,
    dw: C.dispatchWorkgroups,
    di: C.dispatchWorkgroupsIndirect,
    end: C.end,
  });
  V.found = (m, code, dev, label) => {
    if (V.mine || !m || V.mods.some((q) => q.m === m) || label === 'spFlesh') return;
    V.mods.push({ m, code, dev, label });
    if (V.watch) V.tap = true;
    V.hook();
    try {
      V.onMod?.();
    } catch {}
  };
  const kern = (d) => {
    if (!V.mods.length || V.mine || !d?.compute) return null;
    const q = V.mods.find((x) => x.m === d.compute.module);
    return q && d.compute.entryPoint && !d.compute.constants ? { k: d.compute.entryPoint, q } : null;
  };
  const seen = (p, e, d) => {
    if (p && e) {
      V.entry.set(p, e);
      if (d.label) V.byLabel.set(d.label, V.byLabel.has(d.label) && V.byLabel.get(d.label).k !== e.k ? { k: null } : e);
    }
    return p;
  };
  D.createComputePipeline = function (d) {
    const e = kern(d);
    const p = raw.cp.call(this, d);
    return e ? seen(p, e, d) : p;
  };
  D.createComputePipelineAsync = function (d) {
    const e = kern(d);
    const p = raw.ca.call(this, d);
    return e ? p.then((q) => seen(q, e, d)) : p;
  };
  V.note = (p, d) => {
    const e = kern(d);
    if (e) seen(p, e, d);
    return e;
  };
  let budget = 48 << 20;
  const mapped = new WeakMap();
  const keep = (b, off, u) => {
    let c = V.data.get(b);
    if (c === undefined) {
      if (off || b.size > budget || b.size > 24 << 20) {
        V.data.set(b, null);
        return;
      }
      budget -= b.size;
      c = new Uint32Array(b.size >> 2);
      V.data.set(b, c);
    }
    if (!c) return;
    if (off + u.byteLength <= c.byteLength) new Uint8Array(c.buffer).set(u, off);
    else V.data.set(b, null);
  };
  V.drop = () => {
    V.tap = false;
    V.data.clear();
    budget = 48 << 20;
  };
  D.createBuffer = function (d) {
    const b = raw.cb.call(this, d);
    if (V.tap && !V.mine && d?.mappedAtCreation && d.usage & 128 && d.size <= 24 << 20) mapped.set(b, []);
    return b;
  };
  const gm = B.getMappedRange,
    um = B.unmap;
  B.getMappedRange = function (o, s) {
    const r = gm.apply(this, arguments);
    if (V.tap) {
      const L = mapped.get(this);
      if (L) L.push([o || 0, r]);
    }
    return r;
  };
  B.unmap = function () {
    if (V.tap) {
      const L = mapped.get(this);
      if (L) {
        mapped.delete(this);
        try {
          for (const [o, r] of L) keep(this, o, new Uint8Array(r));
        } catch {
          V.data.set(this, null);
        }
      }
    }
    return um.call(this);
  };
  Q.writeBuffer = function (b, off, d, a, n) {
    if (V.tap && !V.mine && b && (b.usage === undefined || b.usage & 128))
      try {
        keep(b, off, bytes(d, a || 0, n));
      } catch {
        V.data.set(b, null);
      }
    return raw.wb.apply(this, arguments);
  };
  D.createBindGroup = function (d) {
    const g = raw.bg.call(this, d);
    if (V.watch && !V.mine) {
      const E = d?.entries;
      if (E && E.length === 6)
        try {
          const L = [];
          for (const e of E) {
            const r = e.resource,
              b = isBuf(r) ? r : r?.buffer;
            if (
              !b ||
              !(e.binding >= 0 && e.binding < 6) ||
              (!isBuf(r) && (r.offset || (r.size !== undefined && r.size < b.size - 15))) ||
              (b.usage !== undefined && !(b.usage & 128))
            )
              return g;
            L[e.binding] = b;
          }
          if (L.filter(Boolean).length === 6) {
            V.groups.set(g, L);
            if (V.list.length < 256) V.list.push(g);
          }
        } catch {}
    }
    return g;
  };
  V.hook = () => {
    if (V.hooked) return;
    V.hooked = true;
    Object.assign(raw, {
      sp: C.setPipeline,
      sb: C.setBindGroup,
      dw: C.dispatchWorkgroups,
      di: C.dispatchWorkgroupsIndirect,
      end: C.end,
    });
    const st = new WeakMap();
    const S = (p) => {
      let s = st.get(p);
      if (!s) st.set(p, (s = { p: null, e: null, g: null, ga: null, X: null, i: 0, held: [], rec: null, skip: false }));
      return s;
    };
    const ops = {
      pipe: (c, p) => raw.sp.call(c, p),
      group: (c, g, o) => raw.sb.call(c, 0, g, o),
      go: (c, n) => raw.dw.call(c, n, 1, 1),
    };
    const restore = (c, s) => {
      if (s.g) {
        if (s.ga) raw.sb.call(c, 0, s.g, ...s.ga);
        else raw.sb.call(c, 0, s.g);
      }
      if (s.p) raw.sp.call(c, s.p);
    };
    const flush = (c, s) => {
      const X = s.X;
      s.X = null;
      if (s.g !== X.g) raw.sb.call(c, 0, X.g);
      let cur = null;
      for (const [p, n] of s.held) {
        if (p !== cur) raw.sp.call(c, (cur = p));
        raw.dw.call(c, n, 1, 1);
      }
      s.held = [];
      restore(c, s);
    };
    const close = (s) => {
      const R = s.rec;
      s.rec = null;
      s.skip = false;
      if (R && R.seq.length && V.learn)
        try {
          V.learn(R);
        } catch {}
    };
    const depart = (c, s) => {
      const X = s.X,
        held = s.held;
      flush(c, s);
      V.ctl?.miss(X);
      s.rec = X.guess
        ? { g: X.g, q: X.q, seq: held.map(([p, n]) => [V.entry.get(p)?.k || entryOf(p)?.k, n]), X }
        : null;
      s.skip = !s.rec;
    };
    const entryOf = (V.entryOf = (p) => {
      if (!p) return null;
      const e = V.entry.get(p);
      if (e) return e;
      if (p instanceof GPUComputePipeline) return null;
      const l = V.byLabel.get(p.label);
      return l?.k ? l : null;
    });
    const runOf = (g) => {
      let X = V.runs.get(g);
      if (X !== undefined) return X;
      const L = V.groups.get(g);
      X = (L && V.byBufs.find((x) => x.L.every((b, i) => b === L[i]))) || null;
      if (X) V.runs.set(g, X);
      return X;
    };
    C.setPipeline = function (p) {
      if (V.armed) {
        const e = entryOf(p);
        if (e) {
          const s = S(this);
          s.p = p;
          s.e = e;
        } else {
          const s = st.get(this);
          if (s) {
            s.p = p;
            s.e = null;
          }
        }
      }
      return raw.sp.call(this, p);
    };
    C.setBindGroup = function (i, g) {
      if (V.armed && i === 0) {
        const s = S(this);
        s.g = g;
        s.ga = arguments.length > 2 ? Array.prototype.slice.call(arguments, 2) : null;
      }
      return arguments.length > 2 ? raw.sb.apply(this, arguments) : raw.sb.call(this, i, g);
    };
    C.dispatchWorkgroups = function (x, y, z) {
      if (V.armed) {
        const s = st.get(this);
        if (s) {
          const flat = (y ?? 1) === 1 && (z ?? 1) === 1,
            e = s.e;
          if (s.X) {
            const X = s.X,
              w = X.seq[s.i];
            if (e && flat && e.q === X.q && s.g === X.g && w[0] === e.k && w[1] === x) {
              s.held.push([s.p, x]);
              if (++s.i === X.seq.length) {
                s.X = null;
                s.held = [];
                X.A.run(this, V.ctl.level(), ops);
                V.ctl.served(X);
                restore(this, s);
              }
              return;
            }
            depart(this, s);
          }
          if (e && s.g) {
            if (s.rec && (s.rec.g !== s.g || s.rec.q !== e.q)) close(s);
            if (!s.rec && !s.skip) {
              const X = runOf(s.g);
              if (X && !V.seen) {
                const lv = V.ctl.level(X);
                if (lv >= 0) {
                  V.ctl.total(X);
                  const w = X.seq[0];
                  if (
                    X.A &&
                    X.sol.ready &&
                    !X.e.why &&
                    flat &&
                    e.q === X.q &&
                    w[0] === e.k &&
                    w[1] === x &&
                    X.seq.length > 1
                  ) {
                    X.g = s.g;
                    s.X = X;
                    s.i = 1;
                    s.held = [[s.p, x]];
                    return;
                  }
                  if (X.A && X.sol.ready && X.guess && !X.e.why) s.rec = { g: s.g, q: e.q, seq: [], X };
                  else s.skip = true;
                } else s.skip = true;
              } else if (!X && !V.seen && V.ctl) {
                if (V.ctl.level() >= 0) V.ctl.total(null);
                s.rec = { g: s.g, q: e.q, seq: [] };
              } else if (V.seen) s.rec = { g: s.g, q: e.q, seq: [] };
              else s.skip = true;
            }
            if (s.rec) {
              if (!flat) s.rec.why = 'dispatch shape';
              else if (x > 0) s.rec.seq.push([e.k, x]);
            }
          } else if (s.rec || s.skip) close(s);
        }
      }
      return raw.dw.call(this, x, y ?? 1, z ?? 1);
    };
    if (raw.di)
      C.dispatchWorkgroupsIndirect = function (b, o) {
        if (V.armed) {
          const s = st.get(this);
          if (s) {
            if (s.X) depart(this, s);
            if (s.e && s.rec) s.rec.why = 'indirect dispatch';
            close(s);
          }
        }
        return raw.di.call(this, b, o);
      };
    C.end = function () {
      if (V.armed) {
        const s = st.get(this);
        if (s) {
          if (s.X) depart(this, s);
          close(s);
          st.delete(this);
        }
      }
      return raw.end.call(this);
    };
  };
  return V;
}

export async function readBack(dev, bufs) {
  const V = WIRE,
    raw = V.raw,
    out = [];
  const code = `@group(0) @binding(0) var<storage, read> a: array<u32>;
@group(0) @binding(1) var<storage, read_write> b: array<u32>;
@compute @workgroup_size(64) fn spCopy(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) {
  let len = min(arrayLength(&a), arrayLength(&b)); let step = n.x * 64u;
  for (var i = g.x; i < len; i += step) { b[i] = a[i]; }
}`;
  let pipe = V.copy?.dev === dev ? V.copy.pipe : null;
  const tmp = [],
    enc = dev.createCommandEncoder();
  if (!pipe && bufs.some((b) => !(b.usage & 4))) {
    pipe = await raw.ca.call(dev, {
      label: 'spFleshCopy',
      layout: 'auto',
      compute: { module: raw.cs.call(dev, { code, label: 'spFleshCopy' }), entryPoint: 'spCopy' },
    });
    V.copy = { dev, pipe };
  }
  V.mine = true;
  try {
    for (const b of bufs) {
      const size = b.size & ~3,
        r = raw.cb.call(dev, { size, usage: 9, label: 'spFleshRead' });
      let src = b;
      if (!(b.usage & 4)) {
        src = raw.cb.call(dev, { size, usage: 128 | 4, label: 'spFleshTmp' });
        const g = raw.bg.call(dev, {
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: b } },
            { binding: 1, resource: { buffer: src } },
          ],
        });
        const c = enc.beginComputePass();
        raw.sp.call(c, pipe);
        raw.sb.call(c, 0, g);
        raw.dw.call(c, Math.min(1024, Math.ceil(size / 256)), 1, 1);
        raw.end.call(c);
        tmp.push(src);
      }
      enc.copyBufferToBuffer(src, 0, r, 0, size);
      out.push(r);
    }
  } finally {
    V.mine = false;
  }
  dev.queue.submit([enc.finish()]);
  const res = [];
  for (const r of out) {
    await r.mapAsync(1);
    res.push(new Uint32Array(r.getMappedRange().slice(0)));
    r.destroy();
  }
  for (const t of tmp) t.destroy();
  return res;
}

export function handles(roots, depth = 4, cap = 6000) {
  const out = [],
    seen = new Set();
  let level = roots.filter(Boolean);
  const plain = (o) =>
    o &&
    typeof o === 'object' &&
    !ArrayBuffer.isView(o) &&
    !(o instanceof ArrayBuffer) &&
    !(typeof Node !== 'undefined' && o instanceof Node) &&
    !/^GPU/.test(o.constructor?.name || '');
  for (let d = 0; d <= depth && level.length; d++) {
    const next = [];
    for (const o of level) {
      if (seen.has(o) || !plain(o)) continue;
      seen.add(o);
      if (seen.size > cap) return out;
      try {
        if (
          typeof o.encode === 'function' &&
          (typeof o.upload === 'function' || isBuf(o.work) || (ArrayBuffer.isView(o.rows) && o.L))
        ) {
          out.push(o);
          continue;
        }
        if (d === depth) continue;
        const vals =
          o instanceof Map
            ? [...o.values()]
            : Array.isArray(o)
              ? o.length <= 64
                ? o
                : []
              : Object.keys(o)
                  .slice(0, 200)
                  .map((k) => {
                    const q = Object.getOwnPropertyDescriptor(o, k);
                    return q && 'value' in q ? q.value : null;
                  });
        for (const v of vals) if (plain(v) && !seen.has(v)) next.push(v);
      } catch {}
    }
    level = next;
  }
  return out;
}
