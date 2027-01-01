const EVERY_MS = 500;
const MOST_INDIRECT = 8192;
const MOST_TRIS = 4e9;
const MOST_INNER = 8;
const INNER_WAIT_MS = 2000;

const LIST = 0,
  STRIP = 1,
  OTHER = 2;
const trisOf = (kind, n) => (kind === LIST ? Math.floor(n / 3) : kind === STRIP ? (n > 2 ? n - 2 : 0) : 0);

const apply = Reflect.apply;

function texelOf(format) {
  const f = String(format);
  let m = /^bc(\d)/.exec(f);
  if (m) return [m[1] === '1' || m[1] === '4' ? 8 : 16, 4, 4];
  if ((m = /^astc-(\d+)x(\d+)/.exec(f))) return [16, +m[1], +m[2]];
  if (/^(?:etc2|eac)-/.test(f)) return [/^(?:etc2-rgba8|eac-rg)/.test(f) ? 16 : 8, 4, 4];
  if (f.startsWith('stencil')) return [1, 1, 1];
  if ((m = /^depth(\d+)/.exec(f))) return [m[1] === '16' ? 2 : m[1] === '32' && f.includes('stencil') ? 8 : 4, 1, 1];
  if ((m = /^([rgba]+)(\d+)(?:[us]|float)/.exec(f))) return [(m[1].length * +m[2]) / 8, 1, 1];
  if (/^[rgba]+\d/.test(f)) return [4, 1, 1];
  return null;
}

function mips(texel, w, h, d, levels, deep) {
  let sum = 0;
  for (let i = 0; i < levels; i++) {
    sum += Math.ceil(w / texel[1]) * Math.ceil(h / texel[2]) * d * texel[0];
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
    if (deep) d = Math.max(1, d >> 1);
  }
  return sum;
}

function textureBytes(format, w, h, d, levels, samples, dim) {
  const t = texelOf(format);
  if (!t) return 0;
  return mips(t, w, h, d, Math.min(levels || 1, 16), dim === '3d') * (samples || 1);
}

const GL_BYTES = new Map();
for (const [n, list] of [
  [1, [0x8229, 0x8f94, 0x8232, 0x8231, 0x1903, 0x1906, 0x1909, 0x8d48]],
  [2, [0x822b, 0x8f95, 0x8234, 0x8233, 0x822d, 0x8236, 0x8235, 0x8227, 0x190a, 0x8d62, 0x8056, 0x8057, 0x81a5]],
  [
    4,
    [
      0x8051, 0x8f96, 0x8c41, 0x8058, 0x8f97, 0x8c43, 0x8059, 0x8d7c, 0x8d8e, 0x822f, 0x822e, 0x823a, 0x8239, 0x823c,
      0x823b, 0x8c3a, 0x8c3d, 0x1907, 0x1908, 0x81a6, 0x8cac, 0x88f0, 0x1902, 0x84f9,
    ],
  ],
  [8, [0x881b, 0x881a, 0x8d76, 0x8d88, 0x8230, 0x823e, 0x823d, 0x8cad]],
  [16, [0x8815, 0x8814, 0x8d70, 0x8d82]],
])
  for (const f of list) GL_BYTES.set(f, n);
const glTexel = (f) => [GL_BYTES.get(f) || 4, 1, 1];
const glKind = (mode) => (mode === 4 ? LIST : mode === 5 || mode === 6 ? STRIP : OTHER);

const merge = (f, g) => {
  f.draws += g.draws;
  f.tris += g.tris;
  f.unread += g.unread;
  f.outside += g.outside;
  for (const x of g.lists) f.lists.push(x);
};

function visible(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (!(r.width > 1 && r.height > 1)) return false;
  if (el.checkVisibility)
    return el.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
      checkOpacity: true,
      checkVisibilityCSS: true,
    });
  const c = el.ownerDocument.defaultView.getComputedStyle(el);
  return c.display !== 'none' && c.visibility !== 'hidden' && c.opacity !== '0';
}

function aims(desc, targets) {
  if (!targets.size || !desc.colorAttachments) return false;
  for (const c of desc.colorAttachments)
    if (c && (targets.has(c.view) || (c.resolveTarget && targets.has(c.resolveTarget)))) return true;
  return false;
}

function watchFrames(root, undo, found, newFrame, book) {
  const doc = root.document,
    P = root.HTMLIFrameElement && root.HTMLIFrameElement.prototype;
  const winOf = P && Object.getOwnPropertyDescriptor(P, 'contentWindow');
  if (!doc || !winOf || !winOf.get || typeof root.MutationObserver !== 'function') return;
  const list = [];
  const known = new WeakSet();
  const guests = new WeakMap();
  const targets = new Set();
  const shownBy = new Set();
  let open = false,
    stopped = false,
    mine = false;
  const keyOf = (w) => (w.GPUDevice || w.WebGL2RenderingContext || w.Object).prototype;
  const alive = (x) => {
    try {
      return x.el.isConnected && keyOf(x.win) === x.key;
    } catch {
      return false;
    }
  };
  const forget = (x) => {
    const k = list.indexOf(x);
    if (k >= 0) list.splice(k, 1);
    try {
      x.part.stop();
    } catch {}
  };
  const each = (fn) => {
    for (const x of list.slice()) {
      try {
        if (alive(x)) fn(x.part);
        else forget(x);
      } catch {
        forget(x);
      }
    }
  };
  const alone = (dev) => {
    const o = guests.get(dev),
      r = book.devs.get(dev);
    return !!o && !(r && (r.bytes > 0 || r.pipes > 0));
  };

  const nest = {
    targets,
    shownBy,
    alone,
    own(dev, o) {
      guests.set(dev, o);
    },
    present(dev, tex) {
      if (!open) return;
      if (dev && alone(dev)) shownBy.add(dev);
      else shownBy.add(null);
      if (tex && typeof tex === 'object') targets.add(tex);
    },
    view(tex, v) {
      if (targets.size && v && targets.has(tex)) targets.add(v);
    },
    drew(desc) {
      if (!mine)
        try {
          if (aims(desc, targets)) mine = true;
        } catch {}
    },
    relay(q, cmds) {
      for (const x of list)
        try {
          x.part.relay(q, cmds, alone);
        } catch {}
    },
    api() {
      for (const x of list) if (x.part.api) return x.part.api;
      return null;
    },
    begin(count) {
      open = true;
      mine = false;
      targets.clear();
      shownBy.clear();
      for (const x of list)
        try {
          x.part.begin(count);
        } catch {}
    },
    end() {
      open = false;
      let did = false;
      for (const x of list)
        try {
          if (x.part.end()) did = true;
        } catch {}
      return did;
    },
    close(f, did) {
      if (!did) {
        for (const x of list) x.part.drop();
        targets.clear();
        return f;
      }
      const g = newFrame(),
        jobs = [];
      let theirs = shownBy.size > 0 && !shownBy.has(null);
      each((p) => {
        if (p.close(g, jobs)) theirs = true;
      });
      targets.clear();
      const out = theirs && !mine ? g : f;
      if (!g.draws && !g.outside) return out;
      if (out === f) merge(f, g);
      if (jobs.length) {
        const t = g.tris,
          u = g.unread;
        out.more = Promise.all(jobs).then(
          () => {
            if (out === f) {
              f.tris += g.tris - t;
              f.unread += g.unread - u;
            }
          },
          () => {
            out.unread++;
          },
        );
      }
      return out;
    },
    sum() {
      const t = { bytes: 0, pipes: 0, api: null };
      each((p) => {
        p.sum(t);
        if (!t.api) t.api = p.api;
      });
      return t;
    },
    stop() {
      stopped = true;
      for (const x of list.slice()) forget(x);
    },
  };

  const look = (win) => {
    if (stopped || !win) return;
    try {
      const key = keyOf(win);
      if (known.has(key)) return;
      const el = win.frameElement;
      if (!el || el.ownerDocument !== doc) return;
      known.add(key);
      if (list.length >= MOST_INNER) each(() => {});
      if (list.length >= MOST_INNER) return;
      if (book.nest)
        try {
          book.nest(win);
        } catch {}
      list.push({ el, win, key, part: createMeter({ inner: { win, nest, book, seen: () => visible(el) } }) });
      found(nest);
    } catch {}
  };
  const scan = () => {
    try {
      for (let i = 0, n = root.length; i < n; i++) look(root[i]);
    } catch {}
  };
  const loaded = (e) => {
    try {
      const el = e.target;
      if (el && el.localName === 'iframe') look(winOf.get.call(el));
    } catch {}
  };
  doc.addEventListener('load', loaded, true);
  undo.push(() => {
    stopped = true;
    doc.removeEventListener('load', loaded, true);
  });
  const watch = new root.MutationObserver(scan);
  watch.observe(doc, { childList: true, subtree: true });
  undo.push(() => watch.disconnect());
  for (const name of ['contentWindow', 'contentDocument']) {
    const was = Object.getOwnPropertyDescriptor(P, name);
    if (!was || !was.get || !was.configurable) continue;
    const get = was.get;
    const now = Object.getOwnPropertyDescriptor(
      {
        get [name]() {
          const v = get.call(this);
          if (v)
            try {
              look(winOf.get.call(this));
            } catch {}
          return v;
        },
      },
      name,
    ).get;
    Object.defineProperty(P, name, { ...was, get: now });
    undo.push(() => {
      if (Object.getOwnPropertyDescriptor(P, name).get === now) Object.defineProperty(P, name, was);
    });
  }
  scan();
}

export function createMeter({ inner = null, nested = null } = {}) {
  const G = inner ? inner.win : globalThis;
  let nest = inner ? inner.nest : null;
  const book = inner
    ? inner.book
    : {
        held: new WeakMap(),
        devs: new WeakMap(),
        widened: new WeakSet(),
        ind: new WeakMap(),
        kinds: new WeakMap(),
        passes: new WeakMap(),
        bundles: new WeakMap(),
        building: new WeakMap(),
        pipes: null,
        nest: nested,
      };
  const undo = [];
  let broken = false;
  let api = null;

  let drawn = 0,
    shown = 0,
    work = 0,
    seenShown = false;
  let open = false,
    mark = 0,
    workMark = 0;
  let watching = false,
    wanted = true,
    lastAt = -1e9;
  let counting = false;
  let cur = null;
  let last = null;
  let reading = false;
  let misses = 0;
  let unknown = 0;

  const newFrame = () => ({ draws: 0, tris: 0, unread: 0, lists: [], outside: 0 });
  const fail = () => {
    broken = true;
    counting = false;
  };

  const owners = [];
  const held = book.held;
  const drop = (r) => {
    if (r.n) {
      r.o.bytes -= r.n;
      r.n = 0;
    }
  };
  const hold = (obj, o, n) => {
    if (!(n > 0)) return;
    if (nest !== null && held.has(obj)) return;
    const r = { o, n };
    o.bytes += n;
    held.set(obj, r);
  };
  const free = (obj) => {
    const r = obj && held.get(obj);
    if (!r) return;
    held.delete(obj);
    drop(r);
  };
  const owner = () => {
    const o = { bytes: 0, pipes: 0, gone: false, dev: null };
    owners.push(o);
    return o;
  };

  function hook(P, name, make) {
    if (!P) return null;
    const d = Object.getOwnPropertyDescriptor(P, name);
    if (!d || typeof d.value !== 'function') return null;
    const orig = d.value,
      fn = make(orig);
    try {
      Object.defineProperty(fn, 'name', { value: orig.name || name, configurable: true });
      Object.defineProperty(fn, 'length', { value: orig.length, configurable: true });
      Object.defineProperty(P, name, { ...d, value: fn });
    } catch {
      return null;
    }
    undo.push(() => {
      if (P[name] === fn) Object.defineProperty(P, name, d);
    });
    return orig;
  }
  const watch = (P, name, after) =>
    hook(
      P,
      name,
      (orig) =>
        function () {
          const out = apply(orig, this, arguments);
          try {
            after(this, out, arguments);
          } catch {
            fail();
          }
          return out;
        },
    );

  let finishGpu = () => {};
  let gpuPart = null,
    glPart = null,
    follow = () => {};
  const me = {};

  if (G.GPUDevice && G.GPURenderPassEncoder && G.GPUQueue && G.GPUCommandEncoder) {
    const D = G.GPUDevice.prototype,
      R = G.GPURenderPassEncoder.prototype,
      B = G.GPURenderBundleEncoder && G.GPURenderBundleEncoder.prototype;
    const E = G.GPUCommandEncoder.prototype,
      Q = G.GPUQueue.prototype,
      Buf = G.GPUBuffer.prototype,
      Tex = G.GPUTexture.prototype;
    const C = G.GPUCanvasContext && G.GPUCanvasContext.prototype;
    const N = {
      buffer: D.createBuffer,
      encoder: D.createCommandEncoder,
      push: D.pushErrorScope,
      pop: D.popErrorScope,
      copy: E.copyBufferToBuffer,
      finish: E.finish,
      submit: Q.submit,
      map: Buf.mapAsync,
      range: Buf.getMappedRange,
      unmap: Buf.unmap,
      destroy: Buf.destroy,
      usage: Object.getOwnPropertyDescriptor(Buf, 'usage'),
      size: Object.getOwnPropertyDescriptor(Buf, 'size'),
      mapState: Object.getOwnPropertyDescriptor(Buf, 'mapState'),
    };
    const devs = inner ? new WeakMap() : book.devs,
      queues = new WeakMap();
    const devOf = (dev) => {
      let o = devs.get(dev);
      if (!o) {
        o = owner();
        o.dev = dev;
        devs.set(dev, o);
        queues.set(dev.queue, o);
        if (inner) nest.own(dev, o);
        api = 'webgpu';
        try {
          dev.lost.then(
            () => {
              o.gone = true;
              o.dev = null;
            },
            () => {},
          );
        } catch {}
      }
      return o;
    };

    // Indirect draws keep their counts on the GPU. Their buffers are made readable, and the engine
    // goes on seeing the usage it asked for.
    const widened = book.widened;
    const canRead = !!(N.usage && N.usage.get && N.size && N.size.get && N.copy && N.map);
    let masked = false;
    if (canRead) {
      const get = N.usage.get;
      const usage = Object.getOwnPropertyDescriptor(
        {
          get usage() {
            const u = get.call(this);
            return widened.has(this) ? u & ~4 : u;
          },
        },
        'usage',
      ).get;
      try {
        Object.defineProperty(Buf, 'usage', { ...N.usage, get: usage });
        masked = true;
      } catch {}
    }
    const ind = book.ind;

    hook(
      D,
      'createBuffer',
      (orig) =>
        function (desc) {
          let b,
            wide = false,
            u = 0;
          if (desc && typeof desc === 'object') {
            u = desc.usage >>> 0;
            if (masked && u & 0x100 && !(u & 7) && !(u & ~0x3ff)) {
              b = orig.call(this, {
                label: desc.label,
                size: desc.size,
                usage: u | 4,
                mappedAtCreation: desc.mappedAtCreation,
              });
              wide = true;
            }
          }
          if (!wide) b = apply(orig, this, arguments);
          try {
            const o = devOf(this),
              n = N.size ? N.size.get.call(b) : Number(desc.size) || 0;
            hold(b, o, n);
            if (u & 0x100) {
              if (wide) widened.add(b);
              if (canRead && (wide || u & 4) && !(nest !== null && ind.has(b))) ind.set(b, { o, size: n, dead: false });
            }
          } catch {
            fail();
          }
          return b;
        },
    );
    watch(D, 'createTexture', (dev, t, a) => {
      const desc = a[0];
      if (desc.usage & 0x20) return;
      hold(
        t,
        devOf(dev),
        textureBytes(t.format, t.width, t.height, t.depthOrArrayLayers, t.mipLevelCount, t.sampleCount, t.dimension),
      );
    });
    hook(
      Buf,
      'destroy',
      (orig) =>
        function () {
          const out = apply(orig, this, arguments);
          free(this);
          const i = ind.get(this);
          if (i) i.dead = true;
          return out;
        },
    );
    hook(
      Tex,
      'destroy',
      (orig) =>
        function () {
          const out = apply(orig, this, arguments);
          free(this);
          return out;
        },
    );
    watch(D, 'destroy', (dev) => {
      const o = devs.get(dev);
      if (o) {
        o.gone = true;
        o.dev = null;
      }
    });

    const kinds = book.kinds;
    const kindOf = (desc) => {
      const t = desc && desc.primitive && desc.primitive.topology;
      return !t || t === 'triangle-list' ? LIST : t === 'triangle-strip' ? STRIP : OTHER;
    };
    const made = (dev, p, kind) => {
      try {
        if (nest !== null && p) {
          const seen = book.pipes || (book.pipes = new WeakSet());
          if (seen.has(p)) return;
          seen.add(p);
        }
        devOf(dev).pipes++;
        if (kind !== LIST && p) kinds.set(p, kind);
      } catch {
        fail();
      }
    };
    for (const name of ['createRenderPipeline', 'createComputePipeline']) {
      const render = name === 'createRenderPipeline';
      hook(
        D,
        name,
        (orig) =>
          function (desc) {
            const p = apply(orig, this, arguments);
            made(this, p, render ? kindOf(desc) : LIST);
            return p;
          },
      );
      hook(
        D,
        name + 'Async',
        (orig) =>
          function (desc) {
            const pr = apply(orig, this, arguments),
              kind = render ? kindOf(desc) : LIST,
              dev = this;
            pr.then(
              (p) => made(dev, p, kind),
              () => {},
            );
            return pr;
          },
      );
    }

    const bound = new WeakMap();
    const presented = inner ? new Set() : null;
    watch(C, 'configure', (ctx, __, a) => {
      if (a[0] && a[0].device) {
        devOf(a[0].device);
        bound.set(ctx, a[0].device);
      }
    });
    hook(
      C,
      'getCurrentTexture',
      (orig) =>
        function () {
          shown++;
          seenShown = true;
          if (nest === null) return apply(orig, this, arguments);
          const t = apply(orig, this, arguments);
          try {
            if (inner) {
              if (open) presented.add(bound.get(this));
            } else nest.present(bound.get(this), t);
          } catch {}
          return t;
        },
    );
    let following = false;
    follow = () => {
      if (following) return;
      following = true;
      hook(
        Tex,
        'createView',
        (orig) =>
          function () {
            const v = apply(orig, this, arguments);
            if (nest !== null && nest.targets.size)
              try {
                nest.view(this, v);
              } catch {}
            return v;
          },
      );
    };
    if (inner) follow();

    const passes = book.passes;
    const bundles = book.bundles,
      building = book.building;
    const rec = () => ({ draws: 0, tris: 0, list: [], kind: LIST });

    let coded = inner ? new WeakMap() : null;
    const codeOf = (e) => {
      let f = coded.get(e);
      if (!f) coded.set(e, (f = newFrame()));
      return (cur = f);
    };

    hook(
      E,
      'beginRenderPass',
      (orig) =>
        function (desc) {
          const p = apply(orig, this, arguments);
          if (counting) {
            try {
              if (nest !== null) {
                if (passes.has(p)) return p;
                if (inner) {
                  if (aims(desc, nest.targets)) codeOf(this).aimed = true;
                  else codeOf(this);
                } else nest.drew(desc);
              }
              const pass = rec();
              if (nest !== null) {
                pass.by = me;
                pass.f = cur;
              }
              passes.set(p, pass);
            } catch {
              fail();
            }
          }
          return p;
        },
    );
    const at = (p) => {
      const r = passes.get(p) || null;
      if (nest === null || !r) return r;
      if (r.by !== me && (inner || r.by)) return null;
      if (inner) cur = r.f;
      return r;
    };
    const stray = (p) => {
      if (nest === null || !passes.has(p)) cur.outside++;
    };

    const direct = (r, n, inst) => {
      if (inst === undefined) inst = 1;
      if (!(n > 0) || !(inst > 0)) return;
      r.draws++;
      r.tris += trisOf(r.kind, n) * inst;
    };
    const count = (p, n, inst) => {
      const r = at(p);
      if (!r) {
        stray(p);
        return;
      }
      if (inst === undefined) inst = 1;
      if (!(n > 0) || !(inst > 0)) return;
      const t = trisOf(r.kind, n) * inst;
      cur.draws++;
      cur.tris += t;
    };
    const later = (f, buf, off, kind) => {
      f.draws++;
      if (kind === OTHER) return;
      const i = ind.get(buf);
      off = Number(off) || 0;
      if (!i || i.dead || off % 4 || off < 0 || off + 16 > i.size || f.lists.length >= MOST_INDIRECT) {
        f.unread++;
        return;
      }
      f.lists.push({ buf, i, off, kind });
    };

    const draws = (P, onDirect, onIndirect) => {
      hook(
        P,
        'setPipeline',
        (orig) =>
          function (pipe) {
            if (counting || P === B) {
              const r = P === B ? building.get(this) : at(this);
              if (r) r.kind = kinds.get(pipe) || LIST;
            }
            return orig.call(this, pipe);
          },
      );
      for (const name of ['draw', 'drawIndexed'])
        hook(
          P,
          name,
          (orig) =>
            function (n, inst, a, b, c) {
              if (counting || P === B) {
                try {
                  onDirect(this, n, inst);
                } catch {
                  fail();
                }
              }
              switch (arguments.length) {
                case 1:
                  return orig.call(this, n);
                case 2:
                  return orig.call(this, n, inst);
                case 3:
                  return orig.call(this, n, inst, a);
                case 4:
                  return orig.call(this, n, inst, a, b);
                case 5:
                  return orig.call(this, n, inst, a, b, c);
                default:
                  return apply(orig, this, arguments);
              }
            },
        );
      for (const name of ['drawIndirect', 'drawIndexedIndirect'])
        hook(
          P,
          name,
          (orig) =>
            function (buf, off) {
              if (counting || P === B) {
                try {
                  onIndirect(this, buf, off);
                } catch {
                  fail();
                }
              }
              return arguments.length === 2 ? orig.call(this, buf, off) : apply(orig, this, arguments);
            },
        );
      for (const name of ['multiDrawIndirect', 'multiDrawIndexedIndirect'])
        hook(
          P,
          name,
          (orig) =>
            function () {
              if (counting && (nest === null || at(this) || !passes.has(this))) {
                cur.draws += Number(arguments[2]) || 0;
                cur.unread++;
              }
              return apply(orig, this, arguments);
            },
        );
    };
    draws(R, count, (p, buf, off) => {
      const r = at(p);
      if (r) later(cur, buf, off, r.kind);
      else stray(p);
    });

    if (B) {
      watch(D, 'createRenderBundleEncoder', (_, e) => {
        if (nest !== null && building.has(e)) return;
        const r = rec();
        if (nest !== null) r.by = me;
        building.set(e, r);
      });
      const mineB = (e) => {
        const r = building.get(e);
        return r && nest !== null && r.by && r.by !== me ? null : r;
      };
      draws(
        B,
        (e, n, inst) => {
          const r = mineB(e);
          if (r) direct(r, n, inst);
        },
        (e, buf, off) => {
          const r = mineB(e);
          if (r) r.list.push([buf, off, r.kind]);
        },
      );
      watch(B, 'finish', (e, b) => {
        const r = building.get(e);
        if (r) {
          bundles.set(b, r);
          building.delete(e);
        }
      });
      hook(
        R,
        'executeBundles',
        (orig) =>
          function (list) {
            if (counting && Array.isArray(list)) {
              try {
                if (nest !== null && !at(this) && passes.has(this)) return apply(orig, this, arguments);
                for (const b of list) {
                  const r = bundles.get(b);
                  if (!r) {
                    cur.outside++;
                    continue;
                  }
                  cur.draws += r.draws;
                  cur.tris += r.tris;
                  for (const [buf, off, kind] of r.list) later(cur, buf, off, kind);
                }
              } catch {
                fail();
              }
            }
            return apply(orig, this, arguments);
          },
      );
    }

    const sent = [];
    const take = (o, list, relayed) => {
      let any = false;
      if (!o || !Array.isArray(list)) return any;
      for (const b of list) {
        const x = coded.get(b);
        if (!x) continue;
        any = true;
        if (x.f) {
          if (relayed) x.relayed = true;
          continue;
        }
        const y = { f: x, o, relayed };
        coded.set(b, y);
        sent.push(y);
      }
      return any;
    };
    if (inner) {
      hook(
        E,
        'finish',
        (orig) =>
          function () {
            const b = apply(orig, this, arguments);
            if (counting) {
              try {
                const f = coded.get(this);
                if (f) {
                  coded.delete(this);
                  coded.set(b, f);
                }
              } catch {
                fail();
              }
            }
            return b;
          },
      );
      hook(
        Q,
        'submit',
        (orig) =>
          function (list) {
            work++;
            if (counting) {
              try {
                take(queues.get(this), list, false);
              } catch {
                fail();
              }
            }
            return arguments.length === 1 ? orig.call(this, list) : apply(orig, this, arguments);
          },
      );
    } else
      hook(
        Q,
        'submit',
        (orig) =>
          function (list) {
            work++;
            if (nest !== null) nest.relay(this, list);
            return arguments.length === 1 ? orig.call(this, list) : apply(orig, this, arguments);
          },
      );

    const readBack = (f) => {
      const byDev = new Map();
      for (const x of f.lists) {
        if (x.i.dead || x.i.o.gone || !x.i.o.dev || (N.mapState && N.mapState.get.call(x.buf) !== 'unmapped')) {
          f.unread++;
          continue;
        }
        let l = byDev.get(x.i.o);
        if (!l) byDev.set(x.i.o, (l = []));
        l.push(x);
      }
      const jobs = [];
      for (const [o, l] of byDev) {
        const dev = o.dev;
        const spans = new Map();
        for (const x of l) {
          const s = spans.get(x.buf);
          if (!s) spans.set(x.buf, { from: x.off, to: x.off + 16, n: 1 });
          else {
            s.from = Math.min(s.from, x.off);
            s.to = Math.max(s.to, x.off + 16);
            s.n++;
          }
        }
        let total = 0;
        for (const s of spans.values()) {
          s.whole = s.to - s.from <= Math.max(4096, s.n * 64);
          if (s.whole) {
            s.at = total;
            total += s.to - s.from;
          }
        }
        for (const x of l) {
          const s = spans.get(x.buf);
          if (s.whole) x.at = s.at + x.off - s.from;
          else {
            x.at = total;
            total += 16;
          }
        }
        if (total > 4 << 20) {
          f.unread++;
          continue;
        }
        N.push.call(dev, 'validation');
        let back;
        try {
          back = N.buffer.call(dev, { size: total, usage: 0x9 });
          const e = N.encoder.call(dev);
          for (const [buf, s] of spans) if (s.whole) N.copy.call(e, buf, s.from, back, s.at, s.to - s.from);
          for (const x of l) if (!spans.get(x.buf).whole) N.copy.call(e, x.buf, x.off, back, x.at, 16);
          N.submit.call(dev.queue, [N.finish.call(e)]);
        } catch {
          back = null;
        }
        const scoped = N.pop.call(dev);
        if (!back) {
          scoped.catch(() => {});
          f.unread++;
          continue;
        }
        jobs.push(
          Promise.all([scoped, N.map.call(back, 1)])
            .then(([err]) => {
              if (err) {
                f.unread++;
                return;
              }
              const v = new Uint32Array(N.range.call(back));
              for (const x of l) {
                const k = x.at >> 2;
                const t = trisOf(x.kind, v[k]) * v[k + 1];
                f.tris += t;
              }
            })
            .catch(() => {
              f.unread++;
            })
            .finally(() => {
              try {
                N.destroy.call(back);
              } catch {}
            }),
        );
      }
      return Promise.all(jobs);
    };

    finishGpu = (f) => {
      if (!f.lists.length && !f.more) {
        settle(f);
        return;
      }
      reading = true;
      let job;
      try {
        job = f.lists.length ? readBack(f) : Promise.resolve();
      } catch {
        f.unread++;
        job = Promise.resolve();
      }
      if (f.more) job = Promise.all([job, f.more]);
      job.then(() => {
        reading = false;
        settle(f);
      });
    };
    if (inner)
      gpuPart = {
        relay(q, list, alone) {
          const o = queues.get(q);
          if (!o) return false;
          const hit = counting && take(o, list, true);
          if (!hit && !(o.dev && alone(o.dev))) return false;
          o.relays = true;
          return true;
        },
        open() {
          coded = new WeakMap();
          sent.length = 0;
          presented.clear();
        },
        close(f) {
          let g = null,
            seen = null,
            aimed = false;
          const aiming = new Set();
          for (const x of sent) if (x.f.aimed) aiming.add(x.o);
          for (const x of sent) {
            let on = x.relayed;
            if (!on && !x.o.relays) {
              if (aiming.has(x.o) || nest.shownBy.has(x.o.dev)) on = true;
              else if (presented.has(x.o.dev)) on = seen === null ? (seen = inner.seen()) : seen;
            }
            if (!on) continue;
            if (x.f.aimed) aimed = true;
            merge(g || (g = newFrame()), x.f);
          }
          sent.length = 0;
          coded = new WeakMap();
          if (!g) return { aimed, back: null };
          const lists = g.lists;
          g.lists = [];
          merge(f, g);
          if (!lists.length) return { aimed, back: null };
          const back = { lists, tris: 0, unread: 0 };
          let job;
          try {
            job = readBack(back);
          } catch {
            f.unread++;
            return { aimed, back: null };
          }
          return {
            aimed,
            back: {
              job,
              done: (late) => {
                if (late) f.unread++;
                else {
                  f.tris += back.tris;
                  f.unread += back.unread;
                }
              },
            },
          };
        },
      };
  }

  const W = G.WebGL2RenderingContext && G.WebGL2RenderingContext.prototype;
  if (W) {
    const ctxs = new WeakMap();
    const bound = W.getParameter;
    const glOf = (gl) => {
      let o = ctxs.get(gl);
      if (!o) {
        o = owner();
        o.linked = new WeakSet();
        o.levels = new WeakMap();
        ctxs.set(gl, o);
        if (!api) api = 'webgl2';
        try {
          gl.canvas.addEventListener('webglcontextlost', () => {
            o.gone = true;
          });
        } catch {}
      }
      return o;
    };
    const BUF = {
      0x8892: 0x8894,
      0x8893: 0x8895,
      0x8f36: 0x8f36,
      0x8f37: 0x8f37,
      0x88eb: 0x88ed,
      0x88ec: 0x88ef,
      0x8c8e: 0x8c8f,
      0x8a11: 0x8a28,
    };
    const TEX = { 0x0de1: 0x8069, 0x806f: 0x806a, 0x8c1a: 0x8c1d, 0x8513: 0x8514 };
    const texTarget = (t) => (t >= 0x8515 && t <= 0x851a ? 0x8513 : t);
    const reset = (obj, o, n) => {
      free(obj);
      hold(obj, o, n);
    };

    watch(W, 'bufferData', (gl, _, a) => {
      const o = glOf(gl),
        b = BUF[a[0]] && bound.call(gl, BUF[a[0]]);
      if (!b) return;
      const v = a[1];
      let n = 0;
      if (typeof v === 'number') n = v;
      else if (v) {
        const per = v.BYTES_PER_ELEMENT || 1;
        n = a[4] ? a[4] * per : (v.byteLength || 0) - (a[3] || 0) * per;
      }
      reset(b, o, n);
    });
    const texOf = (gl, t) => {
      const k = TEX[texTarget(t)];
      return k ? bound.call(gl, k) : null;
    };
    watch(W, 'texStorage2D', (gl, _, a) => {
      const t = texOf(gl, a[0]);
      if (t) reset(t, glOf(gl), mips(glTexel(a[2]), a[3], a[4], a[0] === 0x8513 ? 6 : 1, Math.min(a[1], 16), false));
    });
    watch(W, 'texStorage3D', (gl, _, a) => {
      const t = texOf(gl, a[0]);
      if (t) reset(t, glOf(gl), mips(glTexel(a[2]), a[3], a[4], a[5], Math.min(a[1], 16), a[0] === 0x806f));
    });
    const level = (gl, target, lv, fmt, w, h, d) => {
      const t = texOf(gl, target);
      if (!t || !(w > 0) || !(h > 0)) return;
      const o = glOf(gl);
      let m = o.levels.get(t);
      if (!m) o.levels.set(t, (m = new Map()));
      m.set(target * 32 + lv, w * h * d * glTexel(fmt)[0]);
      let n = 0;
      for (const x of m.values()) n += x;
      reset(t, o, n);
    };
    watch(W, 'texImage2D', (gl, _, a) => {
      if (a.length >= 9) level(gl, a[0], a[1], a[2], a[3], a[4], 1);
      else if (a[5])
        level(
          gl,
          a[0],
          a[1],
          a[2],
          a[5].videoWidth || a[5].naturalWidth || a[5].width,
          a[5].videoHeight || a[5].naturalHeight || a[5].height,
          1,
        );
    });
    watch(W, 'texImage3D', (gl, _, a) => level(gl, a[0], a[1], a[2], a[3], a[4], a[5]));
    watch(W, 'generateMipmap', (gl, _, a) => {
      const t = texOf(gl, a[0]),
        o = glOf(gl),
        m = t && o.levels.get(t);
      if (!m || m.size > 6) return;
      const r = held.get(t);
      if (r) {
        m.set(-1, 0);
        reset(t, o, (r.n * 4) / 3);
      }
    });
    const rb = (gl, fmt, w, h, s) => {
      const b = bound.call(gl, 0x8ca7);
      if (b) reset(b, glOf(gl), w * h * glTexel(fmt)[0] * Math.max(1, s));
    };
    watch(W, 'renderbufferStorage', (gl, _, a) => rb(gl, a[1], a[2], a[3], 1));
    watch(W, 'renderbufferStorageMultisample', (gl, _, a) => rb(gl, a[2], a[3], a[4], a[1]));
    for (const name of ['deleteBuffer', 'deleteTexture', 'deleteRenderbuffer'])
      hook(
        W,
        name,
        (orig) =>
          function (x) {
            free(x);
            return apply(orig, this, arguments);
          },
      );
    watch(W, 'linkProgram', (gl, _, a) => {
      const o = glOf(gl);
      if (a[0] && !o.linked.has(a[0])) {
        o.linked.add(a[0]);
        o.pipes++;
      }
    });
    watch(W, 'deleteProgram', (gl, _, a) => {
      const o = glOf(gl);
      if (a[0] && o.linked.delete(a[0])) o.pipes--;
    });

    const count = (gl, mode, n, inst) => {
      if (!(n > 0) || !(inst > 0)) return;
      if (inner) cur = glPart;
      cur.draws++;
      cur.tris += trisOf(glKind(mode), n) * inst;
    };
    hook(
      W,
      'drawArrays',
      (orig) =>
        function (m, s, n) {
          work++;
          if (counting) count(this, m, n, 1);
          return orig.call(this, m, s, n);
        },
    );
    hook(
      W,
      'drawElements',
      (orig) =>
        function (m, n, t, s) {
          work++;
          if (counting) count(this, m, n, 1);
          return orig.call(this, m, n, t, s);
        },
    );
    hook(
      W,
      'drawArraysInstanced',
      (orig) =>
        function (m, s, n, i) {
          work++;
          if (counting) count(this, m, n, i);
          return orig.call(this, m, s, n, i);
        },
    );
    hook(
      W,
      'drawElementsInstanced',
      (orig) =>
        function (m, n, t, s, i) {
          work++;
          if (counting) count(this, m, n, i);
          return orig.call(this, m, n, t, s, i);
        },
    );
    hook(
      W,
      'drawRangeElements',
      (orig) =>
        function (m, a, b, n, t, s) {
          work++;
          if (counting) count(this, m, n, 1);
          return orig.call(this, m, a, b, n, t, s);
        },
    );
    hook(
      W,
      'clear',
      (orig) =>
        function (m) {
          work++;
          return orig.call(this, m);
        },
    );
    hook(
      W,
      'blitFramebuffer',
      (orig) =>
        function () {
          work++;
          return apply(orig, this, arguments);
        },
    );
    const multi = new WeakSet();
    watch(W, 'getExtension', (gl, ext, a) => {
      if (!ext || multi.has(ext) || !/multi_draw/i.test(String(a[0]))) return;
      multi.add(ext);
      const each = (name, ci, co, ii, io, di) => {
        const orig = ext[name];
        if (typeof orig !== 'function') return;
        ext[name] = function () {
          work++;
          if (counting) {
            const x = arguments;
            for (let k = 0; k < x[di]; k++)
              count(gl, x[0], x[ci][(x[co] || 0) + k], ii < 0 ? 1 : x[ii][(x[io] || 0) + k]);
          }
          return apply(orig, this, arguments);
        };
      };
      each('multiDrawArraysWEBGL', 3, 4, -1, 0, 5);
      each('multiDrawElementsWEBGL', 1, 2, -1, 0, 6);
      each('multiDrawArraysInstancedWEBGL', 3, 4, 5, 6, 7);
      each('multiDrawElementsInstancedWEBGL', 1, 2, 6, 7, 8);
    });
  }

  function settle(f) {
    if (broken) return;
    let tris = f.tris;
    if (f.unread || f.outside || !(tris <= MOST_TRIS)) {
      tris = null;
      unknown++;
    } else unknown = 0;
    last = { draws: f.outside ? null : f.draws, tris: tris === null && unknown < 3 && last ? last.tris : tris };
  }

  const arm = (known) => {
    if (broken || !known || reading) return;
    const now = performance.now();
    if (wanted || (watching && now - lastAt >= EVERY_MS)) {
      wanted = false;
      lastAt = now;
      cur = newFrame();
      counting = true;
    }
  };

  const meter = {
    begin() {
      open = true;
      mark = shown;
      workMark = work;
      if (nest !== null) {
        arm(api || nest.api());
        nest.begin(counting);
        return;
      }
      arm(api);
    },
    end() {
      if (!open) return;
      open = false;
      let did = api === 'webgpu' && seenShown ? shown !== mark : api ? work !== workMark : true;
      if (nest !== null && nest.end()) did = true;
      if (did) drawn++;
      if (counting) {
        counting = false;
        let f = cur;
        cur = null;
        if (nest !== null) f = nest.close(f, did);
        if (!did || (!f.draws && !f.outside)) {
          if (++misses < 8) wanted = true;
          else if (did) settle(f);
          return;
        }
        misses = 0;
        if (api === 'webgpu' || f.more) finishGpu(f);
        else settle(f);
      }
    },
    get drawn() {
      return drawn;
    },
    watch(on) {
      if (on && !watching) wanted = true;
      watching = !!on;
    },
    read() {
      let bytes = 0,
        pipes = 0;
      for (const o of owners)
        if (!o.gone) {
          bytes += o.bytes;
          pipes += o.pipes;
        }
      const out = { drawn, api };
      let more = null;
      if (nest !== null && !broken) {
        more = nest.sum();
        bytes += more.bytes;
        pipes += more.pipes;
        if (!out.api) out.api = more.api;
      }
      if (broken || !out.api) return out;
      if (bytes > 0) out.bytes = bytes;
      if (pipes > 0) out.pipes = pipes;
      if (last) {
        if (last.draws > 0) out.draws = last.draws;
        if (last.tris > 0) out.tris = last.tris;
      }
      return out;
    },
    stop() {
      broken = true;
      counting = false;
      cur = null;
      for (const u of undo) {
        try {
          u();
        } catch {}
      }
      undo.length = 0;
      owners.length = 0;
      if (nest !== null && !inner) {
        nest.stop();
        nest = null;
      }
    },
  };

  if (inner) {
    let relayed = false;
    return {
      get api() {
        return broken ? null : api;
      },
      sum(t) {
        if (broken) return;
        for (const o of owners)
          if (!o.gone) {
            t.bytes += o.bytes;
            t.pipes += o.pipes;
          }
      },
      relay(q, list, alone) {
        if (gpuPart && !broken && gpuPart.relay(q, list, alone) && open) relayed = true;
      },
      begin(count) {
        open = true;
        mark = shown;
        workMark = work;
        relayed = false;
        counting = count && !broken;
        if (counting) {
          cur = newFrame();
          glPart = newFrame();
          if (gpuPart) gpuPart.open();
        }
      },
      end() {
        open = false;
        if (broken || !api) return false;
        return relayed || ((shown !== mark || (api === 'webgl2' && work !== workMark)) && inner.seen());
      },
      close(f, jobs) {
        if (!counting) return false;
        counting = false;
        cur = null;
        if (broken) return false;
        let aimed = false;
        if (gpuPart) {
          const r = gpuPart.close(f),
            back = r.back;
          aimed = r.aimed;
          if (back) {
            let timer;
            const late = new Promise((res) => {
              timer = setTimeout(() => res(true), INNER_WAIT_MS);
            });
            jobs.push(
              Promise.race([
                back.job.then(
                  () => false,
                  () => true,
                ),
                late,
              ]).then((l) => {
                clearTimeout(timer);
                back.done(l);
              }),
            );
          }
        }
        if (glPart.draws && inner.seen()) merge(f, glPart);
        glPart = null;
        return aimed;
      },
      drop() {
        counting = false;
        cur = null;
        glPart = null;
      },
      stop() {
        meter.stop();
      },
    };
  }
  try {
    watchFrames(
      G,
      undo,
      (n) => {
        if (!broken) {
          nest = n;
          follow();
        }
      },
      newFrame,
      book,
    );
  } catch {}
  return meter;
}
