// Records the bindings a host's frames use and replays them as zero-sized work. Runs in a page, an iframe or a worker.
export const thenable = (r) => !!r && typeof r.then === 'function';

export function realmOf(host) {
  const d = host.device;
  const ok = (w) => {
    try {
      return !!w && !!w.GPUDevice && d instanceof w.GPUDevice;
    } catch {
      return false;
    }
  };
  for (const w of [host.win, host.realm, host.A?.win, host.H?.el?.ownerDocument?.defaultView, globalThis])
    if (ok(w)) return w;
  try {
    const F = globalThis.frames;
    if (F) for (let i = 0; i < F.length; i++) if (ok(F[i])) return F[i];
  } catch {}
  try {
    const w = d.constructor.constructor('return globalThis')();
    if (ok(w)) return w;
  } catch {}
  return null;
}

/** Attachments of a pass that leave their contents as they are. */
function keep(d, swap) {
  const out = {
    colorAttachments: Array.from(d.colorAttachments || [], (a) => {
      if (!a) return null;
      const c = { view: (swap && swap.get(a.view)) || a.view, loadOp: 'load', storeOp: 'store' };
      if (a.depthSlice !== undefined) c.depthSlice = a.depthSlice;
      return c;
    }),
  };
  const s = d.depthStencilAttachment;
  if (s) {
    const c = (out.depthStencilAttachment = { view: s.view });
    if (s.depthReadOnly) c.depthReadOnly = true;
    else if (s.depthLoadOp) {
      c.depthLoadOp = 'load';
      c.depthStoreOp = 'store';
    }
    if (s.stencilReadOnly) c.stencilReadOnly = true;
    else if (s.stencilLoadOp) {
      c.stencilLoadOp = 'load';
      c.stencilStoreOp = 'store';
    }
  }
  return out;
}

function offsets(a, s, n) {
  if (a === undefined || a === null) return undefined;
  if (s !== undefined || n !== undefined) return Array.from(a).slice(s || 0, (s || 0) + (n || 0));
  return Array.from(a);
}

/** Records the bindings a device's frames use and replays them without doing work. */
export function binder(host) {
  const win = host.scope || realmOf(host),
    dev = host.device;
  if (!win || !dev) return null;
  const D = win.GPUDevice.prototype,
    Q = win.GPUQueue.prototype,
    E = win.GPUCommandEncoder.prototype;
  const C = win.GPUComputePassEncoder.prototype,
    R = win.GPURenderPassEncoder.prototype;
  const F = {
    enc: D.createCommandEncoder,
    scope: D.pushErrorScope,
    pop: D.popErrorScope,
    submit: Q.submit,
    done: Q.onSubmittedWorkDone,
    bc: E.beginComputePass,
    br: E.beginRenderPass,
    fin: E.finish,
    cp: C.setPipeline,
    cg: C.setBindGroup,
    cd: C.dispatchWorkgroupsIndirect,
    ce: C.end,
    rp: R.setPipeline,
    rg: R.setBindGroup,
    rv: R.setVertexBuffer,
    ri: R.setIndexBuffer,
    rd: R.drawIndirect,
    rx: R.drawIndexedIndirect,
    re: R.end,
  };
  if (Object.values(F).some((f) => typeof f !== 'function')) return null;
  const zero = D.createBuffer.call(dev, { label: 'join warm', size: 32, usage: 0x100 });
  const queue = dev.queue;
  // A canvas texture lasts one frame. Passes that drew into one are replayed into a small private target.
  const spare = new Map();
  const stand = (fmt) => {
    let s = spare.get(fmt);
    if (!s) {
      const t = D.createTexture.call(dev, { label: 'join warm', size: [4, 4], format: fmt, usage: 0x10 });
      spare.set(fmt, (s = { t, v: t.createView() }));
    }
    return s.v;
  };
  let gone = false;
  const ids = new WeakMap();
  let nid = 0;
  const id = (o) => {
    if (!o) return 0;
    let i = ids.get(o);
    if (!i) ids.set(o, (i = ++nid));
    return i;
  };
  /** Runs f (a synchronous frame) and adds what it bound to rec. */
  function record(rec, f) {
    const back = [],
      open = new Map(),
      byEnc = new Map(),
      byBuf = new Map();
    let depth = 0,
      on = true;
    const hook = (P, n, see, after) => {
      const o = P[n];
      if (typeof o !== 'function') return;
      const w = function (a, b, c, d, e) {
        if (depth || !on) return o.apply(this, arguments);
        if (see)
          try {
            see(this, a, b, c, d, e);
          } catch {
            rec.bad = true;
          }
        depth++;
        let r;
        try {
          r = o.apply(this, arguments);
        } finally {
          depth--;
        }
        if (after)
          try {
            after(this, r, a);
          } catch {
            rec.bad = true;
          }
        return r;
      };
      P[n] = w;
      back.push(() => {
        if (P[n] === w) P[n] = o;
      });
    };
    const list = (e) => {
      let l = byEnc.get(e);
      if (!l) byEnc.set(e, (l = []));
      return l;
    };
    const begin = (e, p, desc) => {
      const P = { desc, cmds: [] };
      open.set(p, { P, pipe: null, g: [], v: [], ix: null });
      list(e).push(P);
    };
    hook(E, 'beginComputePass', null, (e, p) => begin(e, p, null));
    const swap = new Map(),
      CC = win.GPUCanvasContext?.prototype;
    if (CC)
      hook(CC, 'getCurrentTexture', null, (c, tex) => {
        if (!tex) return;
        const v = stand(tex.format),
          mk = win.GPUTexture.prototype.createView;
        swap.set(tex, v);
        try {
          tex.createView = function () {
            const x = mk.apply(this, arguments);
            swap.set(x, v);
            return x;
          };
        } catch {}
      });
    hook(E, 'beginRenderPass', null, (e, p, d) => begin(e, p, keep(d, swap.size ? swap : null)));
    const made = new Set();
    hook(D, 'createCommandEncoder', null, (d, e) => {
      if (d === dev) made.add(e);
    });
    const fin = [];
    hook(E, 'finish', null, (e, b) => {
      const l = byEnc.get(e);
      if (l) {
        byBuf.set(b, l);
        if (made.has(e)) fin.push(...l);
      }
    });
    const sent = [];
    hook(Q, 'submit', (q, l) => {
      if (q === queue)
        for (const b of l) {
          const x = byBuf.get(b);
          if (x) sent.push(...x);
        }
    });
    for (const P of [C, R]) {
      hook(P, 'setPipeline', (p, x) => {
        const s = open.get(p);
        if (s) s.pipe = x;
      });
      hook(P, 'setBindGroup', (p, i, g, a, b, c) => {
        const s = open.get(p);
        if (s) s.g[i] = g ? [g, offsets(a, b, c)] : null;
      });
      hook(P, 'end', (p) => open.delete(p));
    }
    hook(R, 'setVertexBuffer', (p, i, b, o, n) => {
      const s = open.get(p);
      if (s) s.v[i] = b ? [b, o || 0, n] : null;
    });
    hook(R, 'setIndexBuffer', (p, b, fmt, o, n) => {
      const s = open.get(p);
      if (s) s.ix = [b, fmt, o || 0, n];
    });
    const use = (kind) => (p, n) => {
      const s = open.get(p);
      if (!s || !s.pipe) return;
      const ix = kind === 'x' ? s.ix : null;
      if (kind === 'x' && !ix) return;
      let k = kind + id(s.pipe);
      for (let i = 0; i < s.g.length; i++) k += ',' + id(s.g[i]?.[0]);
      for (let i = 0; i < s.v.length; i++) k += ';' + id(s.v[i]?.[0]);
      if (ix) k += '/' + id(ix[0]);
      s.P.cmds.push({ k, pipe: s.pipe, g: s.g.slice(), v: s.v.slice(), ix });
    };
    hook(C, 'dispatchWorkgroups', use('c'));
    hook(C, 'dispatchWorkgroupsIndirect', use('c'));
    hook(R, 'draw', use('d'));
    hook(R, 'drawIndirect', use('d'));
    hook(R, 'drawIndexed', use('x'));
    hook(R, 'drawIndexedIndirect', use('x'));
    let r;
    try {
      r = f();
    } finally {
      on = false;
      for (let i = back.length - 1; i >= 0; i--) back[i]();
    }
    // A pacing layer may hold submits back; then take what was finished.
    for (const P of sent.length ? sent : fin) {
      const cmds = P.cmds.filter((c) => !rec.seen.has(c.k) && rec.seen.add(c.k));
      if (!cmds.length) continue;
      const pass = { desc: P.desc };
      for (const c of cmds) {
        c.pass = pass;
        c.id = c.k;
        c.k = '';
        rec.cmds.push(c);
      }
    }
    return r;
  }
  const group = (set, p, i, g) => (g[1] ? set.call(p, i, g[0], g[1]) : set.call(p, i, g[0]));
  /** Replays commands [a, b) of rec. */
  function play(rec, a = 0, b = rec.cmds.length, probe) {
    b = Math.min(b, rec.cmds.length);
    if (a >= b || gone) return;
    F.scope.call(dev, 'validation');
    try {
      const e = F.enc.call(dev);
      let p = null,
        cur = null,
        pipe = null,
        g = [],
        v = [],
        ix = null;
      const close = () => {
        if (p) (cur.desc ? F.re : F.ce).call(p);
        p = null;
      };
      for (let i = a; i < b; i++) {
        const c = rec.cmds[i];
        if (c.dead && !probe) continue;
        if (c.pass !== cur) {
          close();
          cur = c.pass;
          pipe = ix = null;
          g = [];
          v = [];
          p = cur.desc ? F.br.call(e, cur.desc) : F.bc.call(e);
        }
        const r = !!cur.desc;
        if (c.pipe !== pipe) {
          (r ? F.rp : F.cp).call(p, (pipe = c.pipe));
        }
        for (let j = 0; j < c.g.length; j++)
          if (c.g[j] && c.g[j] !== g[j]) group(r ? F.rg : F.cg, p, j, (g[j] = c.g[j]));
        if (!r) {
          F.cd.call(p, zero, 0);
          continue;
        }
        for (let j = 0; j < c.v.length; j++) {
          const x = c.v[j];
          if (x && x !== v[j]) {
            v[j] = x;
            if (x[2] === undefined) F.rv.call(p, j, x[0], x[1]);
            else F.rv.call(p, j, x[0], x[1], x[2]);
          }
        }
        if (c.ix) {
          const x = c.ix;
          if (x !== ix) {
            ix = x;
            if (x[3] === undefined) F.ri.call(p, x[0], x[1], x[2]);
            else F.ri.call(p, x[0], x[1], x[2], x[3]);
          }
          F.rx.call(p, zero, 0);
        } else F.rd.call(p, zero, 0);
      }
      close();
      F.submit.call(queue, [F.fin.call(e)]);
    } catch (err) {
      F.pop.call(dev).catch(() => {});
      if (probe) probe(true);
      else sift(rec, a, b, err?.message || err);
      return;
    }
    F.pop.call(dev).then(
      (err) => {
        if (probe) probe(!!err);
        else if (err) sift(rec, a, b, err.message);
      },
      () => {},
    );
  }
  /** A slice failed, usually because the host freed something in it. Drops the commands at fault, or the
   *  whole recording when many are (a resize). */
  function sift(rec, a, b, why) {
    const o = rec.of || rec;
    if (gone || o.bad) return;
    const part = rec.cmds.slice(a, b);
    if (part.some((c) => c.tried)) return;
    const list = part.filter((c) => !c.dead);
    if (!list.length || ++o.sifts > 40) {
      o.bad = true;
      o.err = String(why).slice(0, 200);
      return;
    }
    for (const c of list) {
      c.tried = true;
      c.dead = true;
      play({ cmds: [c] }, 0, 1, (bad) => {
        c.tried = false;
        c.dead = bad;
        if (bad && ++o.lost > Math.max(4, o.cmds.length * 0.3)) {
          o.bad = true;
          o.err = String(why).slice(0, 200);
          o.freed = true;
        }
      });
    }
  }
  return {
    fresh: () => ({ cmds: [], seen: new Set(), bad: false, lost: 0, sifts: 0 }),
    live: (rec) => !!rec && !rec.bad && rec.cmds.length > 0,
    record,
    play,
    done: () => F.done.call(queue).catch(() => {}),
    dispose() {
      gone = true;
      for (const s of spare.values())
        try {
          s.t.destroy();
        } catch {}
      try {
        zero.destroy();
      } catch {}
    },
  };
}

export const EVERY = 400; // ms between replays of the whole list; residency lapses after about 1000
const SLICES = 5; // the list is spread over this many frames
export const COLD = 1200; // ms without use after which a host counts as cold

/**
 * Keeps one host's bindings resident.
 * o = { name, ctl, device, scope?, draw(t) -> draws a hidden frame or undefined when it cannot, cuts, lo, hi, stats, now }
 */
export function keeper(o) {
  const { ctl, name } = o,
    now = o.now || (() => performance.now()),
    S = o.stats;
  const note = (e) => {
    if (S.errors.length < 6) S.errors.push(name + ': ' + String(e?.message || e).slice(0, 200));
  };
  let b = null;
  try {
    b = binder(o);
  } catch (e) {
    note(e);
  }
  const cuts = (o.cuts || Array.from(ctl.cuts || [])).map(Number);
  const K = {
    name,
    ctl,
    b,
    recs: new Map(),
    used: now(),
    next: 0,
    i: 0,
    list: [],
    busy: false,
    fails: 0,
    freed: 0,
    again: 0,
    empty: 0,
    off: !b,
    todo: [],
    canDraw: !!o.draw,
  };
  const shot = (t) => {
    let a = o.lo ?? 0;
    for (const c of cuts) if (c > a && c <= t + 1e-6) a = c;
    return a;
  };
  K.shot = shot;
  const span = (t) => {
    let e = o.hi ?? ctl.duration ?? t + 5;
    for (const c of cuts) if (c > t + 1e-6 && c < e) e = c;
    return Math.max(0.05, e - t);
  };
  K.done = () => {
    try {
      return b ? b.done() : Promise.resolve(o.device?.queue.onSubmittedWorkDone()).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  };
  K.track = () => {
    K.busy = true;
    K.done().then(() => {
      K.busy = false;
    });
  };
  K.rec = (k) => {
    if (K.off) return null;
    const rec = K.recs.get(k);
    if (!rec) return null;
    if (rec.bad) {
      if (!rec.freed || ++K.freed > 12) {
        K.fails++;
        note(rec.err || 'record failed');
      }
      K.recs.delete(k);
      if (K.fails > 2) K.off = true;
      return null;
    }
    if (!b.live(rec)) {
      K.recs.delete(k);
      if (!rec.cmds.length && ++K.empty > 4) {
        K.off = true;
        note('nothing recorded');
      }
      return null;
    }
    return rec;
  };
  K.any = () => {
    for (const k of [...K.recs.keys()]) if (K.rec(k)) return true;
    return false;
  };
  /** Runs a frame drawn by anyone and remembers its bindings under the shot of t. */
  K.watch = (t, f) => {
    K.used = now();
    if (K.off) return f();
    const k = shot(t);
    let rec = K.rec(k);
    if (!rec) {
      if (K.off) return f();
      K.recs.set(k, (rec = b.fresh()));
      rec.n = 0;
    }
    rec.n++;
    const r = b.record(rec, f);
    S.cmds[name + k] = rec.cmds.length;
    // A host that draws later cannot be recorded from here.
    if (thenable(r)) {
      K.off = true;
      Promise.resolve(r).catch(() => {});
    }
    return r;
  };
  K.wants = (t) => {
    if (K.off) return false;
    const rec = K.rec(shot(t));
    return !K.off && (!rec || rec.n < 3);
  };
  /** One real hidden frame. */
  K.draw = (t, reset) => {
    S.full++;
    if (reset) ctl.resetHistory?.();
    return K.watch(t, () => o.draw(t));
  };
  K.plan = (t, n = 3) => {
    const f = Math.min(1 / 60, span(t) / 8);
    return [
      [t, true],
      [t + f, false],
      [t + 2 * f, false],
    ].slice(0, n);
  };
  K.learn = (t, n = 3) => {
    for (const [u, reset] of K.plan(t, n)) {
      const r = K.draw(u, reset);
      if (thenable(r)) return r;
    }
  };
  K.touch = () => {
    for (const k of [...K.recs.keys()]) {
      const r = K.rec(k);
      if (r) {
        b.play(r);
        K.used = now();
      }
    }
  };
  K.rest = (ms = 0) => {
    K.i = 0;
    K.list = [];
    K.next = now() + ms;
  };
  /** Replays the next slice of the bindings of the given shots (all when omitted). True when it did. */
  K.cycle = (keys) => {
    const n = now();
    if (K.i === 0) {
      if (n < K.next) return false;
      const seen = new Set();
      K.list = [];
      for (const k of keys || [...K.recs.keys()]) {
        const r = K.rec(k);
        if (!r) continue;
        const cmds = r.cmds.filter((c) => !seen.has(c.id) && seen.add(c.id));
        if (cmds.length) K.list.push({ r, v: { cmds, of: r } });
      }
      if (!K.list.length) return false;
      K.next = n + EVERY;
    }
    for (const { r, v } of K.list) {
      if (!b.live(r)) {
        K.i = 0;
        K.list = [];
        return false;
      }
      const k = Math.ceil(v.cmds.length / SLICES);
      b.play(v, K.i * k, (K.i + 1) * k);
    }
    S.touches++;
    K.i = (K.i + 1) % SLICES;
    return true;
  };
  /** One step while this host is idle. t: the time it will be entered at. left: seconds until then.
   *  since: ms since it was left. */
  K.idle = (t, left, since, prep) => {
    if (K.busy) return;
    const n = now();
    if (K.todo.length) {
      const [u, reset] = K.todo.shift();
      K.draw(u, reset);
      K.track();
      K.rest(EVERY / 2);
      return;
    }
    if (K.i === 0 && n < K.next) return;
    const k = shot(t);
    if (!K.rec(k)) {
      // No usable recording (first sight, a resize, freed memory, or a host that cannot be recorded):
      // real hidden frames, which record again where that works.
      const warm = n - K.used < COLD;
      const recent = !K.off && since < 600 && warm;
      if (K.canDraw && (recent || (left <= 12 && (warm || left <= 3)))) {
        if (!K.off && ++K.again > 8) {
          K.off = true;
          note('recordings keep expiring');
        }
        K.rest(EVERY);
        prep?.(t);
        if (!K.off) K.todo = K.plan(t).slice(1);
        K.draw(t, true);
        K.track();
        return;
      }
      if (!K.any()) return;
    }
    if (K.cycle(o.only ? [k] : [k, ...K.recs.keys()])) {
      K.used = n;
      K.track();
    }
  };
  /** Watches the frames others draw with this host, so that they are recorded at no extra cost. */
  K.observe = (allow = () => true) => {
    if (K.off || !ctl || typeof ctl.renderFrame !== 'function' || typeof ctl.setTime !== 'function') return;
    const st = ctl.setTime,
      rf = ctl.renderFrame;
    let t = 0,
      inside = false,
      known = false,
      stale = false;
    const s2 = function (x) {
      if (!inside) {
        t = +x || 0;
        known = true;
      }
      return st.apply(this, arguments);
    };
    const r2 = function () {
      if (inside || K.dead) return rf.apply(this, arguments);
      o.onDraw?.();
      // After a hidden frame of our own, put back what the caller had asked for.
      if (stale) {
        stale = false;
        ctl.resetHistory?.();
        if (known) st.call(ctl, t);
      }
      if (!K.wants(t) || !allow(t)) {
        K.used = now();
        return rf.apply(this, arguments);
      }
      inside = true;
      try {
        return K.watch(t, () => rf.apply(this, arguments));
      } finally {
        inside = false;
      }
    };
    try {
      ctl.setTime = s2;
      ctl.renderFrame = r2;
    } catch {
      return;
    }
    const d0 = K.draw;
    K.draw = (u, reset) => {
      inside = true;
      if (o.restore) stale = true;
      try {
        return d0(u, reset);
      } finally {
        inside = false;
      }
    };
    K.unobserve = () => {
      if (ctl.setTime === s2) ctl.setTime = st;
      if (ctl.renderFrame === r2) ctl.renderFrame = rf;
    };
  };
  K.dispose = () => {
    K.dead = true;
    K.unobserve?.();
    b?.dispose();
    K.recs.clear();
  };
  return K;
}

export const newStats = () => ({ readyMs: 0, holdMs: 0, touches: 0, full: 0, cmds: {}, errors: [] });
