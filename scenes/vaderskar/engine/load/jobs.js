import { decode, hashValue, hashBytes, unpack, setRoot } from './codec.js';

export const ROOT = new URL('../../', import.meta.url).href;
setRoot(ROOT);
const isObj = (v) =>
  v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer);

export const proto = {
  jobs(P, m) {
    if (P.batch) return m[P.batch.jobs].map((j) => j);
    if (!P.echo.length) return [m];
    const o = {};
    for (const k of Object.keys(m)) if (!P.echo.includes(k)) o[k] = m[k];
    return [o];
  },
  fits(P, m) {
    if (P.batch)
      return (
        isObj(m) &&
        Array.isArray(m[P.batch.jobs]) &&
        Array.isArray(m[P.batch.ids]) &&
        m[P.batch.jobs].length === m[P.batch.ids].length &&
        Object.keys(m).length === 2
      );
    return !P.echo.length || (isObj(m) && P.echo.every((k) => k in m));
  },
  ask(P, j, id) {
    if (P.batch) {
      const o = {};
      for (const k of P.order) o[k] = k === P.batch.ids ? [id] : [j];
      return o;
    }
    if (!P.echo.length) return j;
    const o = {};
    for (const k of P.echo) o[k] = id;
    for (const k of Object.keys(j)) o[k] = j[k];
    return o;
  },
  outs(P, r) {
    if (P.batch) return r[P.batch.rs];
    if (!P.echo.length) return [r];
    const o = {};
    for (const k of Object.keys(r)) if (!P.echo.includes(k)) o[k] = r[k];
    return [o];
  },
  ok(P, r) {
    return isObj(r) ? r.err == null && r.error == null && (!P.batch || Array.isArray(r[P.batch.rs])) : !P.batch;
  },
  reply(P, m, outs) {
    if (P.batch) {
      const o = {};
      for (const k of P.rorder) o[k] = k === P.batch.ids ? m[k] : outs;
      return o;
    }
    if (!P.echo.length) return outs[0];
    const o = {},
      out = outs[0];
    for (const k of P.rorder || []) {
      if (P.echo.includes(k)) o[k] = m[k];
      else if (k in out) o[k] = out[k];
    }
    for (const k of P.echo) o[k] = m[k];
    for (const k of Object.keys(out)) if (!(k in o)) o[k] = out[k];
    return o;
  },
};

export function watchBlobs() {
  const blobs = new Map(),
    mk = URL.createObjectURL,
    rm = URL.revokeObjectURL;
  URL.createObjectURL = function (o) {
    const u = mk.call(URL, o);
    if (o instanceof Blob && /javascript|ecmascript/.test(o.type)) blobs.set(u, o);
    return u;
  };
  URL.revokeObjectURL = function (u) {
    blobs.delete(u);
    return rm.call(URL, u);
  };
  return {
    blobs,
    mk: (o) => mk.call(URL, o),
    rm: (u) => rm.call(URL, u),
    stop() {
      URL.createObjectURL = mk;
      URL.revokeObjectURL = rm;
      blobs.clear();
    },
  };
}
export const relOf = (u) => {
  const s = new URL(u, location.href).href;
  return s.startsWith(ROOT) ? s.slice(ROOT.length) : null;
};

const fresh = new Map();

export function unchanged(list) {
  const one = ([f, h]) => {
    const k = f + '#' + h;
    let p = fresh.get(k);
    if (!p)
      fresh.set(
        k,
        (p = fetch(new URL(f, ROOT))
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then(
            (b) => !!b && hashBytes(new Uint8Array(b)) === h,
            () => false,
          )),
      );
    return p;
  };
  return Promise.all(list.map(one)).then((a) => a.every(Boolean));
}

export function runAhead(data, cfg = {}) {
  const Real = globalThis.Worker,
    BL = watchBlobs();
  const S = { total: 0, hits: 0, misses: 0, ahead: 0, memo: 0, waited: 0 };
  const t0 = performance.now();
  const scripts = new Map();
  let open = true,
    loaded = false;
  const cores = navigator.hardwareConcurrency || 4;
  const WIDTH = cfg.workers || Math.max(1, Math.min(4, cores >> 1));
  const spawn = (sc) => {
    if (sc.src != null) {
      const u = BL.mk(new Blob([sc.src], { type: 'text/javascript' }));
      const w = new Real(u, sc.opt);
      w.__u = u;
      return w;
    }
    return new Real(new URL(sc.key, ROOT), sc.opt);
  };
  const kill = (w) => {
    w.terminate();
    if (w.__u) BL.rm(w.__u);
  };
  const Q = [],
    lanes = [];
  const start = (e, lane) => {
    const sc = e.sc;
    try {
      if (!lane.w || lane.sc !== sc) {
        if (lane.w) kill(lane.w);
        lane.w = null;
        lane.w = spawn(sc);
        lane.sc = sc;
        lane.hello = !!sc.P.hasHello;
      }
    } catch {
      e.state = 3;
      e.res();
      return next(lane);
    }
    lane.e = e;
    e.state = 1;
    S.ahead++;
    const w = lane.w;
    const dog = setTimeout(() => fin(false), Math.max(15000, e.ms * 8));
    const fin = (ok, out) => {
      if (lane.e !== e) return;
      clearTimeout(dog);
      lane.e = null;
      e.state = ok ? 2 : 3;
      e.out = out;
      e.res();
      if (!ok || sc.src != null) {
        kill(w);
        lane.w = null;
      }
      next(lane);
    };
    let input = e.input;
    e.input = null;
    const send = () => {
      try {
        w.postMessage(proto.ask(sc.P, input, e.id ?? 1));
      } catch {
        fin(false);
      }
      input = null;
    };
    w.onmessage = ({ data }) => {
      if (lane.hello) {
        lane.hello = false;
        send();
        return;
      }
      proto.ok(sc.P, data) ? fin(true, proto.outs(sc.P, data)[0]) : fin(false);
    };
    w.onerror = (ev) => {
      ev.preventDefault?.();
      fin(false);
    };
    if (!lane.hello) send();
  };
  let demand = 0;
  const idle = new Set();
  const YIELD = 2;
  const next = (lane) => {
    if (open && Q.length && demand >= YIELD && performance.now() - t0 < Q[0].at - 2500) {
      idle.add(lane);
      return;
    }
    while (open && Q.length) {
      const e = Q.shift();
      if (e.state === 0) return start(e, lane);
    }
    if (lane.w) {
      kill(lane.w);
      lane.w = null;
    }
  };
  const wake = () => {
    if (idle.size && (demand < YIELD || !Q.length || performance.now() - t0 >= Q[0].at - 2500))
      for (const l of [...idle]) {
        idle.delete(l);
        next(l);
      }
  };
  const timer = setInterval(wake, 250);
  const watch = (w) => {
    let n = 0;
    const pm = w.postMessage.bind(w),
      tm = w.terminate.bind(w);
    w.postMessage = (m, t) => {
      n++;
      demand++;
      return pm(m, t);
    };
    w.addEventListener('message', () => {
      if (n) {
        n--;
        demand--;
        wake();
      }
    });
    w.terminate = () => {
      demand -= n;
      n = 0;
      wake();
      tm();
    };
    return w;
  };
  const ready = (async () => {
    const C = unpack(await data);
    if (C.meta.v !== 1 || !open) return;
    C.meta.scripts.forEach((m, si) =>
      scripts.set(m.key, { ...m, src: m.blob ? (C.meta.src?.[si] ?? null) : null, jobs: new Map() }),
    );
    const list = [...scripts.values()];
    await Promise.all(
      list.map(async (sc) => {
        if (sc.code) sc.stale = !(await unchanged(sc.code));
      }),
    );
    for (const j of C.meta.jobs) {
      const sc = list[j.s];
      if (sc.blob && sc.src == null) continue;
      if (j.memo && (sc.stale || (!sc.blob && !sc.code))) {
        S.stale = (S.stale || 0) + 1;
        continue;
      }
      const e = { sc, state: 0, ms: j.ms, at: j.at || 0, id: j.id };
      e.p = new Promise((r) => (e.res = r));
      try {
        if (j.memo) {
          e.memo = () => decode(C['j' + j.d]);
          e.state = 2;
        } else {
          e.input = decode(C['j' + j.d]);
          Q.push(e);
        }
      } catch {
        continue;
      }
      sc.jobs.set(j.h, e);
      S.total++;
    }
    S.readyMs = Math.round(performance.now() - t0);
  })()
    .catch((e) => {
      S.error = String(e?.message || e);
    })
    .then(() => {
      loaded = true;
      if (open)
        for (let i = 0; i < WIDTH; i++) {
          const l = {};
          lanes.push(l);
          next(l);
        }
    });
  const tick = () =>
    new Promise((r) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => {
        c.port1.close();
        r();
      };
      c.port2.postMessage(0);
    });
  class Stand extends EventTarget {
    constructor(u, o, key) {
      super();
      this.u = u;
      this.o = o;
      this.key = key;
      this.onmessage = this.onerror = this.onmessageerror = null;
      this.real = null;
      this.dead = false;
      this.pend = [];
      this.chain = Promise.resolve();
      this.sc = null;
      this.up = false;
      this.busy = 0;
      this.init = (key instanceof Promise ? Promise.all([ready, key]).then(([, k]) => k) : ready.then(() => key))
        .then((k) => {
          this.sc = open ? scripts.get(k) || null : null;
          if (!this.sc) {
            const w = this.live(false);
            if (w && typeof this.key === 'string') watch(w);
            return w;
          }
          if (this.sc.P.hasHello) {
            this.up = true;
            this.emit(structuredClone(this.sc.P.hello));
          }
        })
        .catch(() => {});
    }
    emit(data) {
      if (this.dead) return;
      const ev = new MessageEvent('message', { data });
      this.onmessage?.call(this, ev);
      this.dispatchEvent(ev);
    }
    live(swallow) {
      if (this.real || this.dead) return this.real;
      const w = (this.real = new Real(this.u, this.o));
      let skip = swallow;
      this.held = swallow ? [] : null;
      w.onmessage = (ev) => {
        if (skip) {
          skip = false;
          const h = this.held;
          this.held = null;
          for (const m of h) w.postMessage(m);
          return;
        }
        const p = this.pend.shift();
        if (p) p(ev.data);
        else this.emit(ev.data);
      };
      w.onerror = (ev) => {
        const e2 = new ErrorEvent('error', {
          message: ev.message,
          filename: ev.filename,
          lineno: ev.lineno,
          colno: ev.colno,
          cancelable: true,
        });
        this.onerror?.call(this, e2);
        this.dispatchEvent(e2);
        if (e2.defaultPrevented) ev.preventDefault();
      };
      w.onmessageerror = (ev) => {
        this.onmessageerror?.call(this, ev);
        this.dispatchEvent(new MessageEvent('messageerror'));
      };
      return w;
    }
    post(m) {
      if (this.held) this.held.push(m);
      else this.real.postMessage(m);
    }
    postMessage(m, tr) {
      if (!open && !this.busy && !this.pend.length) {
        this.sc = null;
        if (!this.held) return this.live(this.up)?.postMessage(m, tr);
      }
      if (this.real && !this.sc && !this.busy) return this.real.postMessage(m, tr);
      const list = Array.isArray(tr) ? tr : tr?.transfer;
      if (list?.length) m = structuredClone(m, { transfer: list });
      let H = null;
      if (!list?.length) {
        if (this.sc) H = this.hashes(m);
        try {
          m = structuredClone(m);
        } catch {
          if (!this.busy) {
            this.sc = null;
            return this.live(this.up)?.postMessage(m, tr);
          }
        }
      }
      this.busy++;
      this.chain = this.chain
        .then(() => this.init)
        .then(() => this.serve(m, H))
        .catch((e) => {
          console.warn('load.jobs:', e);
          return new Promise((res) => {
            const w = this.live(this.up);
            if (!w) return res();
            this.pend.push((r) => {
              this.emit(r);
              res();
            });
            this.post(m);
          });
        })
        .then(() => {
          this.busy--;
        });
    }
    hashes(m) {
      try {
        const P = this.sc.P;
        if (!proto.fits(P, m)) return null;
        return proto.jobs(P, m).map((j) => {
          try {
            return hashValue(j);
          } catch {
            return null;
          }
        });
      } catch {
        return null;
      }
    }
    async serve(m, H) {
      if (this.dead) return;
      const sc = this.sc;
      if (!sc) return this.live(false)?.postMessage(m);
      const P = sc.P;
      const pass = () =>
        new Promise((res) => {
          const w = this.live(this.up);
          if (!w) return res(undefined);
          this.pend.push(res);
          this.post(m);
        });
      if (!proto.fits(P, m)) {
        S.misses++;
        return this.emit(await pass());
      }
      const J = proto.jobs(P, m);
      H ||= this.hashes(m) || [];
      const E = J.map((j, i) => {
        const e = H[i] && sc.jobs.get(H[i]);
        if (e && e.state !== 3) {
          sc.jobs.delete(H[i]);
          return e;
        }
        return null;
      });
      E.forEach((e, i) => {
        if (e && e.state === 0) {
          e.state = 3;
          e.input = null;
          E[i] = null;
        }
      });
      const hit = E.filter(Boolean).length;
      S.hits += hit;
      S.misses += J.length - hit;
      if (!hit) return this.emit(await pass());
      let rest = null;
      if (hit < J.length) {
        const idx = J.map((_, i) => i).filter((i) => !E[i]),
          q = { ...m, [P.batch.ids]: idx.map((i) => m[P.batch.ids][i]), [P.batch.jobs]: idx.map((i) => J[i]) };
        rest = new Promise((res) => {
          const w = this.live(this.up);
          this.pend.push(res);
          this.post(q);
        }).then((r) => [idx, r]);
      }
      const tw = performance.now();
      await Promise.all(E.map((e) => (e && e.state === 1 ? e.p : null)));
      S.waited += Math.round(performance.now() - tw);
      if (E.some((e) => e && e.state === 3)) {
        if (rest) await rest;
        S.hits -= hit;
        S.misses += hit;
        return this.emit(await pass());
      }
      let outs;
      try {
        outs = E.map((e) => {
          if (!e) return undefined;
          if (e.memo) {
            S.memo++;
            return e.memo();
          }
          const o = e.out;
          e.out = null;
          return o;
        });
      } catch {
        if (rest) await rest;
        return this.emit(await pass());
      }
      if (rest) {
        const [idx, r] = await rest;
        if (!proto.ok(P, r)) return this.emit(r);
        const ro = proto.outs(P, r);
        idx.forEach((i, k) => (outs[i] = ro[k]));
      }
      const rep = proto.reply(P, m, outs);
      await tick();
      this.emit(rep);
    }
    terminate() {
      this.dead = true;
      this.real?.terminate();
      for (const p of this.pend.splice(0)) p({ err: 'terminated' });
    }
  }
  const Shim = function Worker(u, o) {
    if (!open) return new Real(u, o);
    let s;
    try {
      s = String(u);
    } catch {
      return new Real(u, o);
    }
    if (s.startsWith('blob:')) {
      const b = BL.blobs.get(s);
      if (!b) return new Real(u, o);
      if (loaded && ![...scripts.keys()].some((k) => k.startsWith('blob:'))) return new Real(u, o);
      return new Stand(
        u,
        o,
        b.text().then((t) => 'blob:' + hashValue(t)),
      );
    }
    let k = null;
    try {
      k = relOf(u);
    } catch {}
    if (!k) return new Real(u, o);
    if (loaded && !scripts.has(k)) return watch(new Real(u, o));
    return new Stand(u, o, k);
  };
  Shim.prototype = Real.prototype;
  globalThis.Worker = Shim;
  return {
    stats: S,
    real: Real,
    get drained() {
      return ready.then(
        () =>
          new Promise((r) => {
            const t = setInterval(() => {
              if (!open || !Q.some((e) => e.state === 0)) {
                clearInterval(t);
                r();
              }
            }, 100);
          }),
      );
    },
    done() {
      if (!open) return;
      open = false;
      clearInterval(timer);
      idle.clear();
      Q.length = 0;
      for (const l of lanes) {
        if (l.w) kill(l.w);
        if (l.e) {
          l.e.state = 3;
          l.e.res();
          l.e = null;
        }
        l.w = null;
      }
      for (const sc of scripts.values()) sc.jobs.clear();
      scripts.clear();
      if (globalThis.Worker === Shim) globalThis.Worker = Real;
      BL.stop();
    },
  };
}
