const MAX = 600;

function recorder(rp, out, pass) {
  const P = rp,
    own = [];
  let pipe = null,
    bg = [],
    vb = [],
    ib = null;
  const ids = out.ids,
    id = (x) => {
      if (!x) return 0;
      let v = ids.get(x);
      if (!v) ids.set(x, (v = ++out.n));
      return v;
    };
  const copy = (a) => (ArrayBuffer.isView(a) ? Array.from(a) : Array.isArray(a) ? a.slice() : a);
  const snap = (m, a) => {
    if (!pipe || out.list.length >= MAX) return;
    let k = pass + ':' + id(pipe) + ':' + id(ib && ib[0]);
    for (const b of bg) if (b) k += ',' + id(b[1]) + (b[2].length ? '/' + b[2].join('.') : '');
    for (const b of vb) if (b) k += ';' + id(b[1]) + '/' + (b[2][0] || 0);
    if (out.seen.has(k)) return;
    out.seen.add(k);
    out.list.push({ pass, pipe, bg: bg.filter(Boolean), vb: vb.filter(Boolean), ib, m, a });
  };
  const hook = (name, fn) => {
    const f = P[name];
    if (typeof f !== 'function') return;
    own.push([name, Object.prototype.hasOwnProperty.call(P, name) ? f : null]);
    P[name] = function (...a) {
      const r = f.apply(this, a);
      if (this === rp) fn(...a);
      return r;
    };
  };
  hook('setPipeline', (p) => {
    pipe = p;
  });
  hook('setBindGroup', (i, g, ...a) => {
    bg[i] = [i, g, a.map(copy)];
  });
  hook('setVertexBuffer', (i, b, ...a) => {
    vb[i] = [i, b, a];
  });
  hook('setIndexBuffer', (b, f, ...a) => {
    ib = [b, f, a];
  });
  hook('draw', (n, i = 1, f = 0, fi = 0) => {
    if (n > 0 && i > 0) snap('draw', [Math.min(n, 3), 1, f, fi]);
  });
  hook('drawIndexed', (n, i = 1, f = 0, bv = 0, fi = 0) => {
    if (n > 0 && i > 0) snap('drawIndexed', [Math.min(n, 3), 1, f, bv, fi]);
  });
  hook('drawIndirect', () => snap('draw', [0, 1, 0, 0]));
  hook('drawIndexedIndirect', () => snap('drawIndexed', [0, 1, 0, 0, 0]));
  return () => {
    for (const [name, f] of own) {
      if (f) P[name] = f;
      else delete P[name];
    }
  };
}

function shared(E, P) {
  if (P.keep) return P.keep;
  const K = (P.keep = { want: { enter: null, leave: null }, dead: false, issued: 0 });
  const dev = E.device;
  let plan = null,
    recs = [],
    tgt = null,
    rec = null,
    tick = 0,
    last = -1,
    run = 0,
    group0 = null;
  const die = (why) => {
    if (K.dead) return;
    K.dead = true;
    recs = [];
    rec = null;
    for (const w of Object.values(K.want)) w?.r.skip(why);
  };
  const free = () => {
    if (tgt) {
      tgt.all.forEach((t) => t.destroy());
      tgt = null;
    }
  };
  const target = () => {
    const T = E.T,
      key = [T.color.t.format, T.aux.t.format, T.depth.t.format].join();
    if (tgt && tgt.key === key) return tgt;
    free();
    const all = [T.color, T.aux, T.depth].map((s) =>
      dev.createTexture({ label: 'keep', size: [4, 4], format: s.t.format, usage: GPUTextureUsage.RENDER_ATTACHMENT }),
    );
    const [c, a, z] = all.map((t) => ({ t, view: t.createView() }));
    return (tgt = { key, all, c, a, z });
  };
  const setup = () => {
    const I = E.interior,
      L = E.layout,
      shots = L?.shots;
    if (!I || typeof I.lookFor !== 'function') throw new Error('no interior');
    if (!Array.isArray(shots) || shots.length < 2 || typeof E.host?.camera !== 'function')
      throw new Error('no shot list');
    if (typeof E.drawList !== 'function' || typeof E.colorPass !== 'function' || typeof E.bindGroup !== 'function')
      throw new Error('engine lacks draw hooks');
    const inside = shots.map((s) => !!I.lookFor(E.host.camera((s.t0 + s.t1) / 2)));
    plan = shots.map((s, i) => {
      const j = i + 1;
      if (j >= shots.length || inside[i] === inside[j]) return null;
      return { to: j, side: inside[j] ? 'enter' : 'leave' };
    });
    const base = E.drawList;
    E.drawList = (rp, v, items, kind) => {
      if (!rec || kind === 'depth' || v !== E.F?.main) return base(rp, v, items, kind);
      let pass = 'lit';
      if (kind !== 'lit') pass = items.length && items[0].pass === 'transparent' ? 'trans' : 'water';
      const safe = items.filter((d) => !writes(d));
      if (safe.length !== items.length) return base(rp, v, items, kind);
      let off = null;
      try {
        off = recorder(rp, rec, pass);
      } catch (e) {
        die(e);
      }
      try {
        return base(rp, v, items, kind);
      } finally {
        off?.();
      }
    };
  };
  const wcache = new WeakMap();
  const writes = (d) => {
    let w = wcache.get(d);
    if (w === undefined)
      wcache.set(d, (w = /read_write|texture_storage/.test(String(d.code || '') + String(d.shim || ''))));
    return w;
  };
  const wanted = (j) => plan.some((p) => p && p.to === j && K.want[p.side]);
  const issue = (R, slices) => {
    const n = R.list.length;
    if (!n) return;
    const per = Math.ceil(n / slices),
      start = (tick++ * per) % n;
    const t = target();
    dev.pushErrorScope('validation');
    try {
      const enc = dev.createCommandEncoder({ label: 'keep' });
      let rp = null,
        pass = null;
      for (let k = 0; k < per; k++) {
        const e = R.list[(start + k) % n];
        if (e.pass !== pass) {
          rp?.end();
          pass = e.pass;
          rp = E.colorPass(enc, t.c, t.a, t.z, true, pass === 'trans');
          group0 = E.bindGroup('main', pass === 'lit' ? 'lit' : 'scene');
          rp.setBindGroup(0, group0);
        }
        rp.setPipeline(e.pipe);
        for (const [i, g, a] of e.bg) {
          if (i === 0 && R.g0.has(g)) rp.setBindGroup(0, group0);
          else rp.setBindGroup(i, g, ...a);
        }
        for (const [i, b, a] of e.vb) rp.setVertexBuffer(i, b, ...a);
        if (e.ib) rp.setIndexBuffer(e.ib[0], e.ib[1], ...e.ib[2]);
        rp[e.m](...e.a);
      }
      rp?.end();
      dev.queue.submit([enc.finish()]);
      K.issued++;
    } finally {
      dev.popErrorScope().then(
        (e) => {
          if (e) die(e.message);
        },
        () => {},
      );
    }
  };
  K.notes = (v) => {
    const F = E.F;
    if (!plan || K.dead || !F || v !== F.main || E.dbg) return false;
    const i = F.shotIndex;
    return i >= 0 && i === last && run >= 1 && !recs[i] && wanted(i);
  };
  K.start = () => {
    if (plan || K.dead) return;
    try {
      setup();
    } catch (e) {
      plan = null;
      K.err = e;
      K.dead = true;
      return;
    }
    E.modules.push({
      beforeOpaque(f, F) {
        rec = null;
        K.noting = false;
        if (K.dead || f.override || E.dbg || f.debugView || F.shotIndex < 0) return;
        const i = F.shotIndex;
        if (i !== last) {
          last = i;
          run = 0;
        } else run++;
        if (!recs[i] && run >= 2 && wanted(i)) {
          rec = recs[i] = {
            list: [],
            seen: new Set(),
            ids: new WeakMap(),
            n: 0,
            g0: new Set([E.bindGroup('main', 'lit'), E.bindGroup('main', 'scene')]),
          };
          K.noting = true;
        }
      },
      beforePost(f, F) {
        if (rec) {
          rec.seen = rec.ids = null;
          rec = null;
          K.noting = false;
          return;
        }
        if (K.dead || f.override || f.debugView || F.shotIndex < 0 || f.settling) return;
        const p = plan[F.shotIndex];
        if (!p) return;
        const w = K.want[p.side],
          R = recs[p.to];
        if (!w || !w.on || !R) return;
        try {
          issue(R, w.slices);
        } catch (e) {
          die(e);
        }
      },
      setSun() {
        recs = [];
        rec = null;
      },
      terrainChanged() {
        recs = [];
        rec = null;
      },
      dispose() {
        K.dead = true;
        recs = [];
        rec = null;
        free();
      },
    });
  };
  K.info = (side) => {
    const cuts = [];
    (plan || []).forEach((p, i) => {
      if (p && p.side === side) cuts.push({ at: E.layout.shots[p.to].t0, draws: recs[p.to]?.list.length || 0 });
    });
    return { cuts, issued: K.issued };
  };
  return K;
}

const make = (side) => ({
  install(E, r) {
    const K = shared(E, r.P);
    const w = (K.want[side] = { r, on: true, slices: Math.max(1, r.cfg.slices || 16) });
    const go = async () => {
      try {
        K.start();
        if (K.dead) return r.skip(K.err || 'off');
        const info = K.info(side);
        if (!info.cuts.length) return r.skip('no such cut in the shot list');
        r.ok(info);
        r.live(() => ({ info: K.info(side) }));
        r.toggle((v) => {
          w.on = v;
        });
      } catch (e) {
        r.skip(e);
      }
    };
    go.label = 'dspeed-cuts.' + side;
    r.late(() => {
      E.lateInit.push(go);
    });
  },
});
export const enter = make('enter');
export const leave = make('leave');
