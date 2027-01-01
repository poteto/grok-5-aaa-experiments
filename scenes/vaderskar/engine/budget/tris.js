const INDIRECT = 256,
  COPY_SRC = 4,
  COPY_DST = 8,
  MAP_READ = 1;
const CAP = 4096; // indirect draws per frame

export function readableArgs(device) {
  try {
    const make = device.createBuffer;
    device.createBuffer = function (d) {
      if (d && d.usage & INDIRECT && !(d.usage & COPY_SRC) && !(d.usage & MAP_READ))
        d = { ...d, usage: d.usage | COPY_SRC };
      return make.call(this, d);
    };
  } catch {}
}

const tri = (n, topo) =>
  !topo || topo === 'triangle-list' ? Math.floor(n / 3) : topo === 'triangle-strip' ? Math.max(0, n - 2) : 0;

export function createTriCounter(E, { every = 30 } = {}) {
  const dev = E.device;
  let rb = null,
    armed = true,
    on = false,
    since = 0,
    busy = false,
    dead = false,
    waiters = [];
  let cur = null,
    rec = null,
    last = { triangles: 0, direct: 0, indirect: 0, draws: 0, unread: 0, parts: {}, frame: -1, t: 0 };
  const wrapped = [];
  const add = (n, k) => {
    if (!cur) return;
    cur.draws++;
    if (n > 0 && k > 0) cur.n += tri(n, cur.topo) * k;
  };
  const later = (b, off) => {
    if (!cur || !b) return;
    cur.draws++;
    if (!(b.usage & COPY_SRC) || rec.ind.length >= CAP || off + 8 > b.size) {
      rec.unread++;
      return;
    }
    rec.ind.push([cur, b, off]);
  };
  const NAMES = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'];
  function tap(rp) {
    const own = NAMES.map((m) => (Object.prototype.hasOwnProperty.call(rp, m) ? rp[m] : null));
    const [d, di, dn, din] = NAMES.map((m) => rp[m]);
    rp.draw = function (n, k = 1, a = 0, b = 0) {
      add(n, k);
      return d.call(this, n, k, a, b);
    };
    rp.drawIndexed = function (n, k = 1, a = 0, b = 0, c = 0) {
      add(n, k);
      return di.call(this, n, k, a, b, c);
    };
    rp.drawIndirect = function (b, o) {
      later(b, o);
      return dn.call(this, b, o);
    };
    rp.drawIndexedIndirect = function (b, o) {
      later(b, o);
      return din.call(this, b, o);
    };
    return () =>
      NAMES.forEach((m, i) => {
        if (own[i]) rp[m] = own[i];
        else delete rp[m];
      });
  }
  const slot = (name, owner, topo) => {
    let c = rec.by.get(name);
    if (!c) rec.by.set(name, (c = { owner, topo, n: 0, draws: 0 }));
    return c;
  };
  function wrapDraws(items) {
    for (const d of items) {
      if (!d.draw || d.__counted) continue;
      const f = d.draw,
        c = slot(d.name, d.owner || 'host', d.topology);
      const w = function (rp, v, F) {
        cur = c;
        try {
          return f.call(this, rp, v, F);
        } finally {
          cur = null;
        }
      };
      d.draw = w;
      d.__counted = true;
      wrapped.push([d, f, w]);
    }
  }
  function unwrap() {
    for (const [d, f, w] of wrapped) {
      if (d.draw === w) d.draw = f;
      delete d.__counted;
    }
    wrapped.length = 0;
  }
  const base = E.drawList;
  const list = (rp, v, items, kind) => {
    if (!on || kind === 'depth' || v !== E.F?.main) return base(rp, v, items, kind);
    wrapDraws(items);
    const off = tap(rp);
    try {
      return base(rp, v, items, kind);
    } finally {
      off();
      unwrap();
      cur = null;
    }
  };
  E.drawList = list;
  const hooked = new WeakSet();
  function wrapHooks() {
    for (const h of E.hooks) {
      if (hooked.has(h) || h.stage === 'pre' || h.stage === 'afterCull' || typeof h.run !== 'function') continue;
      hooked.add(h);
      const f = h.run;
      h.run = function (enc, F) {
        if (!on || !enc) return f.call(this, enc, F);
        const c = slot(h.name, h.owner || 'host');
        const had = Object.prototype.hasOwnProperty.call(enc, 'beginRenderPass') ? enc.beginRenderPass : null,
          b0 = enc.beginRenderPass;
        enc.beginRenderPass = function (desc) {
          const rp = b0.call(this, desc);
          if (desc?.colorAttachments?.[0]?.view === E.T?.color?.view) tap(rp);
          return rp;
        };
        cur = c;
        try {
          return f.call(this, enc, F);
        } finally {
          cur = null;
          if (had) enc.beginRenderPass = had;
          else delete enc.beginRenderPass;
        }
      };
    }
  }
  function publish(r, u) {
    let ind = 0;
    if (u)
      r.ind.forEach(([c], i) => {
        const n = u[i * 2],
          k = u[i * 2 + 1];
        if (n < 1e9 && k < 1e8) {
          const x = tri(n, c.topo) * k;
          c.n += x;
          ind += x;
        }
      });
    const parts = {},
      draws = {};
    let total = 0,
      nd = 0;
    for (const [name, c] of r.by) {
      if (!c.draws) continue;
      total += c.n;
      nd += c.draws;
      parts[c.owner] = (parts[c.owner] || 0) + c.n;
      draws[name] = c.n;
    }
    last = {
      triangles: total,
      direct: total - ind,
      indirect: ind,
      draws: nd,
      unread: r.unread,
      parts,
      perDraw: draws,
      frame: r.frame,
      t: r.t,
    };
    for (const f of r.w) f(last);
  }
  let pending = null;
  return {
    every,
    begin(f, cut) {
      if (dead) return;
      since++;
      if (busy || !(armed || waiters.length || (this.every > 0 && (since >= this.every || (cut && since > 2))))) return;
      armed = false;
      since = 0;
      on = true;
      rec = { by: new Map(), ind: [], unread: 0, frame: f.index, t: f.t, w: waiters };
      waiters = [];
      wrapHooks();
    },
    end(f) {
      if (!on) return;
      on = false;
      const r = rec;
      rec = null;
      if (!r.ind.length) {
        publish(r, null);
        return;
      }
      try {
        rb ||= dev.createBuffer({ label: 'triangles', size: CAP * 8, usage: MAP_READ | COPY_DST });
        r.ind.forEach(([, b, o], i) => f.encoder.copyBufferToBuffer(b, o, rb, i * 8, 8));
        busy = true;
        pending = r;
      } catch {
        r.unread += r.ind.length;
        publish(r, null);
      }
    },
    submitted() {
      if (!pending) return;
      const r = pending;
      pending = null;
      rb.mapAsync(MAP_READ, 0, r.ind.length * 8).then(
        () => {
          if (dead) return;
          const u = new Uint32Array(rb.getMappedRange(0, r.ind.length * 8).slice(0));
          rb.unmap();
          busy = false;
          publish(r, u);
        },
        () => {
          busy = false;
          r.unread += r.ind.length;
          publish(r, null);
        },
      );
    },
    get last() {
      return last;
    },
    get total() {
      return last.triangles;
    },
    touch() {
      if (since > 5 || last.frame < 0) armed = true;
      return last.triangles;
    },
    next() {
      return new Promise((res) => {
        if (dead) res(last);
        else waiters.push(res);
      });
    },
    dispose() {
      dead = true;
      on = false;
      if (E.drawList === list) E.drawList = base;
      for (const f of waiters) f(last);
      waiters = [];
      try {
        rb?.destroy();
      } catch {}
    },
  };
}
