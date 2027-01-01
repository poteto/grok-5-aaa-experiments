import { SH, flag } from './speed-host.js';

const GROUPS = new WeakMap(),
  VIEWS = new WeakMap(),
  MINE = new WeakSet();
let noting = false,
  hooked = false;

function note() {
  noting = true;
  if (hooked) return;
  hooked = true;
  const D = GPUDevice.prototype,
    T = GPUTexture.prototype,
    cb = D.createBindGroup,
    cv = T.createView;
  T.createView = function (...a) {
    const v = cv.apply(this, a);
    if (noting) VIEWS.set(v, this);
    return v;
  };
  D.createBindGroup = function (desc) {
    const g = cb.call(this, desc);
    if (noting && desc && Array.isArray(desc.entries)) {
      const L = [];
      for (const e of desc.entries) {
        const r = e && e.resource;
        if (!r) continue;
        if (r instanceof GPUBuffer) L.push(r, 0, r.size);
        else if (r.buffer instanceof GPUBuffer) {
          const o = r.offset || 0;
          L.push(r.buffer, o, r.size ? o + r.size : r.buffer.size);
        } else if (r instanceof GPUTexture) L.push(r, 0, 1);
        else if (r instanceof GPUTextureView) {
          const t = VIEWS.get(r);
          if (t) L.push(t, 0, 1);
          else L.odd = true;
        } else if (!(typeof GPUSampler !== 'undefined' && r instanceof GPUSampler)) L.odd = true;
      }
      GROUPS.set(g, L);
    }
    return g;
  };
}

const FIRST = 6,
  EVERY = 240;

function make({ d, PX, shared }) {
  const info = (SH.info.send = { state: 'watching' });
  if (shared || !PX || typeof GPUCommandEncoder === 'undefined') {
    info.state = 'off';
    noting = false;
    return null;
  }
  const E = GPUCommandEncoder.prototype,
    Q = d.queue;
  const names = [];
  for (let p = E; p && p !== Object.prototype; p = Object.getPrototypeOf(p))
    for (const k of Object.getOwnPropertyNames(p))
      if (
        k !== 'constructor' &&
        typeof Object.getOwnPropertyDescriptor(p, k).value === 'function' &&
        !names.includes(k)
      )
        names.push(k);
  if (!['beginRenderPass', 'beginComputePass', 'finish'].every((k) => names.includes(k))) {
    info.state = 'off';
    noting = false;
    return null;
  }
  let dead = false,
    frames = 0,
    watched = 0,
    F = null;
  const places = [],
    stretches = new Set();
  const fresh = (cam, t) => {
    let f = false;
    const p = cam && cam.position;
    if (p && places.length < 32 && !places.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.3)) {
      places.push([p[0], p[1], p[2]]);
      f = true;
    }
    const k = Math.floor(t * 2);
    if (Number.isFinite(k) && stretches.size < 64 && !stretches.has(k)) {
      stretches.add(k);
      f = true;
    }
    return f;
  };
  const early = new Map();
  const stop = (why) => {
    if (dead) return;
    dead = true;
    noting = false;
    early.clear();
    info.state = 'off: ' + why;
    unwatch();
  };
  let saved = null;
  const late = (r, a, b) => {
    if (!F || F.part === 0) return;
    if (F.watch) {
      const L = F.used.get(r);
      if (L)
        for (let i = 0; i < L.length; i += 3)
          if (L[i] < F.part && a < L[i + 2] && L[i + 1] < b) return stop('written after use');
    }
    const L = early.get(r);
    if (L)
      for (let i = 0; i < L.length; i += 3)
        if (L[i] < F.part && a < L[i + 2] && L[i + 1] < b) return stop('written after use');
  };
  const wrote = (r, a, b) => {
    if (!F) return;
    const L = F.wrote.get(r);
    if (L) {
      for (let i = 0; i < L.length; i += 3)
        if (L[i] < F.part && a < L[i + 2] && L[i + 1] < b) return stop('written twice');
      L.push(F.part, a, b);
    } else F.wrote.set(r, [F.part, a, b]);
    late(r, a, b);
  };
  const hook = (o, k, f) => {
    const own = Object.prototype.hasOwnProperty.call(o, k),
      g = o[k];
    if (typeof g !== 'function') return;
    const w = function (...a) {
      if (F)
        try {
          f.call(this, a);
        } catch (e) {
          stop('watch failed');
        }
      return g.apply(this, a);
    };
    o[k] = w;
    saved.push(() => {
      if (o[k] === w) {
        if (own) o[k] = g;
        else delete o[k];
      }
    });
  };
  const others = new WeakMap(),
    apart = !!flag('sendApart');
  const touch = (r, res, a = 0, b) => {
    if (res instanceof GPUBuffer) r.L.push(res, a, b === undefined ? res.size : b);
    else {
      const t = res instanceof GPUTexture ? res : VIEWS.get(res);
      if (t) r.L.push(t, 0, 1);
      else r.bad = true;
    }
  };
  const follow = (e) => {
    if (!(e instanceof GPUCommandEncoder) || Object.getPrototypeOf(e) !== E || Object.getOwnPropertyNames(e).length)
      return e;
    const r = { L: [], bad: false };
    const pass = (p) => {
      const wrap = (k, f) => {
        const g = p[k];
        if (typeof g === 'function')
          p[k] = function (...a) {
            try {
              f(a);
            } catch (err) {
              r.bad = true;
            }
            return g.apply(p, a);
          };
      };
      wrap('setBindGroup', ([, g]) => {
        if (!g) return;
        const L = GROUPS.get(g);
        if (!L || L.odd) {
          r.bad = true;
          return;
        }
        for (let i = 0; i < L.length; i++) r.L.push(L[i]);
      });
      for (const k of ['drawIndirect', 'drawIndexedIndirect', 'dispatchWorkgroupsIndirect', 'setIndexBuffer'])
        wrap(k, ([b]) => touch(r, b));
      wrap('setVertexBuffer', ([, b]) => {
        if (b) touch(r, b);
      });
      wrap('executeBundles', () => {
        r.bad = true;
      });
      return p;
    };
    for (const k of names) {
      const g = E[k];
      if (k === 'finish')
        e[k] = (...a) => {
          const cb = g.apply(e, a);
          others.set(cb, r);
          return cb;
        };
      else if (/Debug/.test(k)) continue;
      else
        e[k] = (...a) => {
          try {
            if (k === 'copyBufferToBuffer') {
              for (const x of a) if (x instanceof GPUBuffer) touch(r, x);
            } else if (k === 'clearBuffer') touch(r, a[0]);
            else if (k === 'copyBufferToTexture') {
              touch(r, a[0].buffer);
              touch(r, a[1].texture);
            } else if (k === 'copyTextureToBuffer') {
              touch(r, a[0].texture);
              touch(r, a[1].buffer);
            } else if (k === 'copyTextureToTexture') {
              touch(r, a[0].texture);
              touch(r, a[1].texture);
            } else if (k === 'beginRenderPass') {
              const o = a[0] || {};
              if (o.timestampWrites || o.occlusionQuerySet) r.bad = true;
              for (const c of o.colorAttachments || [])
                if (c) {
                  touch(r, c.view);
                  if (c.resolveTarget) touch(r, c.resolveTarget);
                }
              if (o.depthStencilAttachment) touch(r, o.depthStencilAttachment.view);
            } else if (k === 'beginComputePass') {
              if (a[0] && a[0].timestampWrites) r.bad = true;
            } else r.bad = true;
          } catch (err) {
            r.bad = true;
          }
          const out = g.apply(e, a);
          return k === 'beginRenderPass' || k === 'beginComputePass' ? pass(out) : out;
        };
    }
    return e;
  };
  const meets = (M, res, a, b) => {
    const L = M && M.get(res);
    if (L) for (let i = 0; i < L.length; i += 3) if (L[i] < F.part && a < L[i + 2] && L[i + 1] < b) return true;
    return false;
  };
  const harmless = (list) => {
    if (!apart || !Array.isArray(list)) return false;
    for (const cb of list) {
      const r = others.get(cb);
      if (!r || r.bad) return false;
      for (let i = 0; i < r.L.length; i += 3)
        if (meets(F.used, r.L[i], r.L[i + 1], r.L[i + 2]) || meets(early, r.L[i], r.L[i + 1], r.L[i + 2])) return false;
    }
    info.apart = (info.apart || 0) + 1;
    return true;
  };
  function watch() {
    saved = [];
    if (apart) {
      const own = Object.prototype.hasOwnProperty.call(d, 'createCommandEncoder'),
        g = d.createCommandEncoder;
      const w = function (...a) {
        const e = g.apply(this, a);
        if (F && !F.own)
          try {
            follow(e);
          } catch (err) {
            stop('watch failed');
          }
        return e;
      };
      d.createCommandEncoder = w;
      saved.push(() => {
        if (d.createCommandEncoder === w) {
          if (own) d.createCommandEncoder = g;
          else delete d.createCommandEncoder;
        }
      });
    }
    hook(Q, 'writeBuffer', ([b, o, data, off, size]) => {
      const u = data.BYTES_PER_ELEMENT || 1,
        n = size !== undefined ? size * u : data.byteLength - (off || 0) * u;
      wrote(b, o, o + n);
    });
    hook(Q, 'writeTexture', ([t]) => wrote(t.texture, 0, 1));
    hook(Q, 'copyExternalImageToTexture', ([, t]) => wrote(t.texture, 0, 1));
    hook(Q, 'submit', ([list]) => {
      if (!F.own && F.part > 0 && !harmless(list)) stop('submitted by another');
    });
    if (F.watch) {
      const use = (r, a = 0, b = r instanceof GPUBuffer ? r.size : 1) => {
        if (!r) return;
        let L = F.used.get(r);
        if (!L) F.used.set(r, (L = []));
        for (let i = 0; i < L.length; i += 3) if (L[i + 1] <= a && L[i + 2] >= b) return;
        L.push(F.part, a, b);
      };
      const tex = (v) => (v instanceof GPUTexture ? v : VIEWS.get(v));
      for (const P of [GPURenderPassEncoder.prototype, GPUComputePassEncoder.prototype]) {
        hook(P, 'setBindGroup', ([, g]) => {
          if (!g) return;
          const L = GROUPS.get(g);
          if (!L) return stop('unknown bindings');
          for (let i = 0; i < L.length; i += 3) {
            use(L[i], L[i + 1], L[i + 2]);
          }
        });
        for (const k of ['drawIndirect', 'drawIndexedIndirect', 'dispatchWorkgroupsIndirect'])
          hook(P, k, ([b]) => use(b));
      }
      hook(GPURenderPassEncoder.prototype, 'setIndexBuffer', ([b]) => use(b));
      hook(GPURenderPassEncoder.prototype, 'setVertexBuffer', ([, b]) => use(b));
      hook(GPURenderPassEncoder.prototype, 'executeBundles', () => stop('bundles'));
      F.use = use;
      F.tex = tex;
    }
  }
  function unwatch() {
    if (saved) {
      const s = saved;
      saved = null;
      for (let i = s.length - 1; i >= 0; i--) s[i]();
    }
  }
  const seen = (f, k, a) => {
    const use = f.use;
    if (k === 'copyBufferToBuffer') {
      for (const x of a) if (x instanceof GPUBuffer) use(x);
    } else if (k === 'clearBuffer') use(a[0]);
    else if (k === 'copyBufferToTexture') {
      use(a[0].buffer);
      use(a[1].texture);
    } else if (k === 'copyTextureToBuffer') {
      use(a[0].texture);
      use(a[1].buffer);
    } else if (k === 'copyTextureToTexture') {
      use(a[0].texture);
      use(a[1].texture);
    } else if (k === 'beginRenderPass') {
      const o = a[0] || {};
      for (const c of o.colorAttachments || []) if (c && c.view) use(f.tex(c.view));
      if (o.depthStencilAttachment) use(f.tex(o.depthStencilAttachment.view));
    }
  };
  const end = (f) => {
    if (F !== f) return;
    unwatch();
    F = null;
    if (dead || !f.watch) return;
    if (f.part === 0) return;
    for (const [r, L] of f.used) {
      let K = early.get(r);
      if (!K) early.set(r, (K = []));
      for (let i = 0; i < L.length; i += 3) {
        if (L[i] >= f.part) continue;
        let j = 0;
        for (; j < K.length; j += 3) if (K[j + 1] === L[i + 1] && K[j + 2] === L[i + 2]) break;
        if (j < K.length) K[j] = Math.min(K[j], L[i]);
        else K.push(L[i], L[i + 1], L[i + 2]);
      }
    }
    if (early.size > 20000) return stop('too many resources');
    if (++watched >= FIRST) info.state = 1;
  };
  const api = {
    open(e, R, mode, cam, t) {
      if (F) {
        unwatch();
        F = null;
      }
      if (dead || mode || R.off || !SH.live || !flag('fast6') || !flag('sendEarly') || (cam && cam.samples > 1))
        return e;
      if (!(e instanceof GPUCommandEncoder) || Object.getPrototypeOf(e) !== E || Object.getOwnPropertyNames(e).length)
        return e;
      const f = {
        h: e,
        e,
        part: 0,
        used: null,
        wrote: new Map(),
        own: false,
        watch: fresh(cam, t) || watched < FIRST || ++frames % EVERY === 0,
        n: 0,
      };
      if (f.watch) f.used = new Map();
      try {
        for (const k of names) {
          if (k === 'finish')
            e[k] = (...a) => {
              end(f);
              return E.finish.apply(f.e, a);
            };
          else if (/Debug/.test(k))
            e[k] = (...a) => {
              f.hold = true;
              return f.e === e ? E[k].apply(e, a) : f.e[k](...a);
            };
          else
            e[k] = (...a) => {
              f.n++;
              if (f.used && F === f)
                try {
                  seen(f, k, a);
                } catch (err) {
                  stop('watch failed');
                }
              return f.e === e ? E[k].apply(e, a) : f.e[k](...a);
            };
        }
        F = f;
        watch();
        MINE.add(e);
        queueMicrotask(() => {
          if (F === f) {
            unwatch();
            F = null;
          }
        });
      } catch (err) {
        F = null;
        stop('cannot wrap');
        for (const k of names) delete e[k];
        return e;
      }
      return e;
    },
    cut(e, at) {
      const f = F;
      if (!f || f.h !== e || dead || f.hold || !(at > f.part)) return;
      f.part = at;
      if (f.watch || !f.n) return;
      f.n = 0;
      f.own = true;
      let next;
      try {
        next = d.createCommandEncoder();
      } finally {
        f.own = false;
      }
      const cb = f.e === e ? E.finish.call(e) : f.e.finish();
      f.own = true;
      try {
        Q.submit([cb]);
      } finally {
        f.own = false;
      }
      f.e = next;
    },
  };
  SH.cut = api.cut;
  SH.sending = (e) => MINE.has(e);
  return api;
}

export function armSend() {
  SH.cut = null;
  if (!flag('fast6') || !flag('sendEarly')) {
    noting = false;
    return;
  }
  try {
    note();
  } catch (e) {
    return;
  }
  SH.hooks.send = (C) => {
    try {
      return make(C);
    } catch (e) {
      noting = false;
      SH.info.send = { state: 'off' };
      return null;
    }
  };
}
