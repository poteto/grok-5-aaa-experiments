import { optional } from './spkeep.js';
import { G } from './base.js';
const noop = () => {};
const lit = (d) => {
  const T = [...(d.fragment?.targets || [])].filter((t) => t && t.writeMask !== 0);
  return T.length > 0 && !(T.length === 1 && /^rg?(8|16|32)/.test(T[0].format || ''));
};
const test = (re, l) => {
  try {
    return !!re?.test?.(l);
  } catch {
    return false;
  }
};

export async function foldSide(ctx, K, exts, warm) {
  const e = exts.find((x) => x?.name === 'spfold'),
    H = globalThis.__spfHooks,
    A = globalThis.__spfold;
  if (
    !e ||
    typeof e.early !== 'function' ||
    !H ||
    !A ||
    !Array.isArray(H.lazy) ||
    !H.raw ||
    !(H.pipes instanceof Map) ||
    !H.mods
  )
    return null;
  const [M, Hk] = await Promise.all([optional('../spfold/families.js'), optional('../spfold/hook.js')]);
  const FAM = M?.FAMILIES;
  if (!FAM || typeof FAM !== 'object') return null;
  const r = ctx.renderer,
    dev = r.device,
    W = ctx.world;
  const claimed = typeof Hk?.claimed === 'function' ? Hk.claimed : () => null,
    taken = typeof Hk?.taken === 'function' ? Hk.taken : () => false;
  const claim = (l, d, code) => {
    try {
      return A.users?.length ? claimed(l, d, code) : null;
    } catch {
      return null;
    }
  };
  let fams = [],
    sorter = null;
  const F = { H, A, mine: [], spare: [], job: null, why: '' };
  const named = (k) => fams.find((f) => !f.c === !k.c && test(f.re, k.label));
  const kin = [];
  const may = (k) => {
    if (!k || k.c || k.dev !== dev) return false;
    const c = claim(k.label, k.d, k.M?.code || '');
    if (c?.family === false) return false;
    if (c?.family) return true;
    if (named(k)) return true;
    if (fams.some((f) => test(f.alt, k.label) || test(f.twin, k.label))) return true;
    if (!(/^sp/.test(k.label || '') || /^sp/.test(k.M?.label || '')) || !lit(k.d)) return false;
    if (kin.some((q) => q.d.layout === k.d.layout && q.entry === k.entry)) return true;
    return fams.some((f) => {
      try {
        return !!f.sig?.(k.M.code, k);
      } catch {
        return true;
      }
    });
  };
  const start = (Z) => {
    const p = Promise.resolve(Z.start());
    if (warm && !Z.__spbootW) {
      Z.__spbootW = 1;
      p.then((q) => {
        if (q && !(K.spare > 0 && F.spare.includes(Z.k) && !Z.need && Z.k.L)) warm(q, Z.k.d);
      }, noop);
    }
    return p.catch(noop);
  };
  const early = e.early;
  e.early = async function (c, api) {
    e.early = early;
    try {
      return await early.apply(this, arguments);
    } finally {
      try {
        const P = api?.params || {};
        fams = Object.keys(FAM)
          .filter((n) => P[n] > 0)
          .map((n) => ({ name: n, ...FAM[n] }));
        const d0 = H.defer;
        if (typeof d0 === 'function' && fams.length && !fams.some((f) => f.c))
          H.defer = (k) => {
            if (d0(k)) {
              kin.push(k);
              return true;
            }
            let hit = false;
            try {
              hit = may(k);
            } catch {}
            if (!hit) return false;
            kin.push(k);
            const f = named(k);
            const spare = !!f && !!f.defer && !!f.peer && !taken(f.name) && !claim(k.label, k.d, k.M?.code);
            F.mine.push(k);
            if (spare) F.spare.push(k);
            if (!spare || !(K.spare > 0))
              queueMicrotask(() => {
                if (k.lazy) start(k.lazy);
              });
            return true;
          };
      } catch {
        fams = [];
      }
    }
  };
  const lazies = (L) => L.map((k) => k.lazy).filter(Boolean);
  F.keep = K.spare > 1;
  F.release = () => Promise.all(lazies(F.keep ? [] : F.mine).map(start));
  F.releaseAll = () => Promise.all(lazies(F.mine).map(start));
  F.covered = (n) => {
    const L = F.spare.filter((k) => k.lazy && !k.lazy.job && !k.lazy.pipe);
    if (!L.length) return '';
    const rep = W.spfold;
    if (
      !rep?.ready ||
      rep.off ||
      rep.unsampled ||
      rep.pursuit !== undefined ||
      typeof rep.coverage !== 'function' ||
      typeof rep.stats !== 'function'
    )
      return 'fold cannot vouch for its copies';
    if (L.some((k) => !k.L?.length || k.lazy.need)) return 'an original has no copy';
    for (const k of L)
      for (const x of k.L) if (x.V?.miss > 0 || x.V?.gap > 0) return 'a copy missed a frame while loading';
    for (const v of Object.values(rep.stats() || {})) if (v?.miss > 0) return 'a copy missed a frame while loading';
    const C = Object.values(rep.coverage(n) || {});
    if (!C.length) return 'no frame checked';
    if (C.some((c) => !(c.frames > 0) || c.served < c.frames)) return 'a copy misses frames between its samples';
    return '';
  };
  F.after = () => {
    const L = lazies(F.spare).filter((Z) => !Z.job && !Z.pipe);
    if (!L.length || typeof e.off !== 'function') return L.length;
    const off = e.off;
    e.off = function (v, ...a) {
      if (!v)
        for (const Z of L)
          try {
            Promise.resolve(Z.start()).catch(noop);
          } catch {}
      return off.call(this, v, ...a);
    };
    return L.length;
  };
  let raw = null,
    wrapped = null;
  F.hold = null;
  if (typeof H.raw.createRenderPipelineAsync === 'function') {
    raw = H.raw.createRenderPipelineAsync;
    wrapped = H.raw.createRenderPipelineAsync = function (d) {
      const go = () => {
        const p = raw.call(this, d);
        if (warm && this === dev && d) p.then((q) => warm(q, d), noop);
        return p;
      };
      return F.hold && this === dev && d ? F.hold(go, d) : go();
    };
  }
  F.end = () => {
    F.hold = null;
    if (wrapped && H.raw.createRenderPipelineAsync === wrapped) H.raw.createRenderPipelineAsync = raw;
    wrapped = null;
  };
  F.load = async () => {
    try {
      const m = await optional('../spfold/main.js');
      if (typeof m?.sorter === 'function') sorter = m.sorter;
    } catch {}
  };
  F.blocked = () => {
    if (!fams.length) return 'no family';
    if (fams.some((f) => f.c)) return 'compute family';
    if ((A.users || []).some((u) => u && (u.watch || u.claim || u.build || u.take))) return 'other parts build on fold';
    if (W.spfold?.done || W.spfold?.off || A.compiling) return 'fold already under way';
    const known = [...H.pipes.values()].filter((k) => k.dev === dev);
    const seen = new Set(known.map(named).filter(Boolean));
    const split = [...seen].some((f) => f.name === 'fill' || f.name === 'open');
    if (fams.some((f) => f.shape && !seen.has(f) && !(split && f.name === 'snow'))) return 'family known by shape only';
    if (!seen.size) return 'no pipeline of a family';
    const have = new Set(known.map((k) => k.d));
    for (const q of G.asked) {
      if (q.c || q.done || q.dev !== dev || have.has(q.d) || !q.d.fragment || !q.d.layout || q.d.layout === 'auto')
        continue;
      const Mo = H.mods.get(q.d.fragment.module);
      if (!Mo) continue;
      if (may({ d: q.d, c: 0, dev, M: Mo, label: q.d.label || Mo.label, entry: q.d.fragment.entryPoint || '' }))
        return 'pipeline still compiling';
    }
    return '';
  };
  F.begin = (u, b, args, KA) => {
    let fam = null;
    try {
      fam = sorter
        ? sorter(
            fams.map((f) => f.name),
            dev,
          )
        : null;
    } catch {
      fam = null;
    }
    const wants = (k) => {
      if (!fam) return may(k);
      try {
        return !!fam(k);
      } catch {
        return true;
      }
    };
    const labels = new Set();
    let any = false;
    for (const k of H.pipes.values())
      if (k.dev === dev && !k.c && wants(k)) {
        labels.add(k.d.label || '');
        any = true;
      }
    if (!any) return false;
    const off = hush(r, H, labels, F.stands);
    const c = KA.compiling;
    let p;
    try {
      KA.compiling = null;
      p = b.apply(u, args);
    } catch (x) {
      off();
      throw x;
    } finally {
      KA.compiling = c;
    }
    const rep = W.spfold;
    if (!rep?.done) {
      off();
      return p === undefined ? false : ((F.job = Promise.resolve(p).catch(noop)), false);
    }
    if (A.impl || rep.ready) off();
    else {
      const t = setInterval(() => {
        if (A.impl || rep.ready) {
          clearInterval(t);
          off();
        }
      }, 2);
      Promise.resolve(rep.done).then(
        () => {
          clearInterval(t);
          off();
        },
        () => {
          clearInterval(t);
          off();
        },
      );
    }
    F.job = Promise.resolve(p)
      .catch(noop)
      .then(() => Promise.resolve(rep.done).catch(noop));
    return true;
  };
  F.stands = new WeakMap();
  if (Object.hasOwn(dev, 'createRenderPipeline')) {
    const f = dev.createRenderPipeline;
    dev.createRenderPipeline = function (d) {
      const p = f.call(this, d);
      if (p && d && typeof p === 'object') F.stands.set(p, d);
      return p;
    };
  }
  return F;
}

function hush(r, H, labels, stands) {
  const undo = [];
  let on = true,
    inside = false;
  const put = (o, k, w) => {
    const own = Object.getOwnPropertyDescriptor(o, k);
    o[k] = w;
    undo.push(() => {
      if (o[k] !== w) return;
      if (own) Object.defineProperty(o, k, own);
      else delete o[k];
    });
  };
  const views = new Set([...Object.values(r.views || {}), ...(r.shadowLayerViews || [])].filter(Boolean));
  const wanted = (p) => {
    const d = stands.get(p);
    return labels.has((d ? d.label : p.label) || '');
  };
  const RP = GPURenderPassEncoder.prototype,
    CP = GPUComputePassEncoder.prototype,
    Real = globalThis.GPURenderPipeline,
    RealC = globalThis.GPUComputePipeline;
  const sp = RP.setPipeline;
  put(RP, 'setPipeline', function (p) {
    if (!inside || !this.__spq) return sp.call(this, p);
    if (p && typeof p === 'object' && !(Real && p instanceof Real) && !H.pipes.has(p) && !wanted(p)) {
      this.__spbootOff = true;
      return sp.call(this, G.none);
    }
    this.__spbootOff = false;
    return sp.call(this, p);
  });
  for (const k of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'executeBundles']) {
    const f = RP[k];
    if (typeof f !== 'function') continue;
    put(RP, k, function (...a) {
      if (inside && this.__spq && (this.__spbootOff || k === 'executeBundles')) return;
      return f.apply(this, a);
    });
  }
  const cp = CP.setPipeline;
  put(CP, 'setPipeline', function (p) {
    if (inside && this.__spq && p && !(RealC && p instanceof RealC)) return cp.call(this, G.none);
    return cp.call(this, p);
  });
  for (const k of ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']) {
    const f = CP[k];
    if (typeof f === 'function')
      put(CP, k, function (...a) {
        if (inside && this.__spq) return;
        return f.apply(this, a);
      });
  }
  const E = GPUCommandEncoder.prototype,
    Q = GPUQueue.prototype;
  let work = false,
    frameEnc = null;
  const D = r.device,
    ce = D.createCommandEncoder;
  const br = E.beginRenderPass,
    bc = E.beginComputePass,
    fin = E.finish,
    sub = Q.submit;
  const empty = new WeakSet();
  put(D, 'createCommandEncoder', function (...a) {
    const e = ce.apply(this, a);
    if (inside && !frameEnc) frameEnc = e;
    else if (inside) work = true;
    return e;
  });
  put(E, 'beginRenderPass', function (d) {
    const p = br.call(this, d);
    if (inside && !p?.__spq) work = true;
    return p;
  });
  put(E, 'beginComputePass', function (...a) {
    const p = bc.apply(this, a);
    if (inside && !p?.__spq) work = true;
    return p;
  });
  for (const k of [
    'copyBufferToBuffer',
    'copyBufferToTexture',
    'copyTextureToBuffer',
    'copyTextureToTexture',
    'clearBuffer',
    'resolveQuerySet',
  ]) {
    const f = E[k];
    if (typeof f === 'function')
      put(E, k, function (...a) {
        if (inside) work = true;
        return f.apply(this, a);
      });
  }
  put(E, 'finish', function (...a) {
    const c = fin.apply(this, a);
    if (inside && this === frameEnc && !work && c) empty.add(c);
    return c;
  });
  put(Q, 'submit', function (l) {
    if (inside && l?.length === 1 && empty.has(l[0])) return;
    return sub.call(this, l);
  });
  const render = r.render;
  put(r, 'render', function (...a) {
    if (!on || !(H.mute || H.quiet)) return render.apply(this, a);
    const back = [],
      was = H.live,
      q0 = H.quiet;
    let within = 0;
    const set = (o, k, v) => {
      const f = o?.[k];
      if (typeof f !== 'function') return;
      o[k] = v;
      back.push(() => {
        if (o[k] === v) o[k] = f;
      });
    };
    const mark = (o, k) => {
      const f = o?.[k];
      if (typeof f === 'function')
        set(o, k, function (...x) {
          within++;
          try {
            return f.apply(this, x);
          } finally {
            within--;
          }
        });
    };
    try {
      for (const m of r.modules) {
        if (m.encodePre && m.encodeSplats) {
          if (!q0) mark(m, 'encodePre');
        } else set(m, 'encodePre', noop);
        if (!q0) {
          for (const k of ['encodeSplats', 'encodeAfterOpaque', 'encodeTransparent']) mark(m, k);
          set(m, 'drawShadow', noop);
        }
      }
      if (!q0) {
        for (const s of Object.values(r.stages || {})) mark(s, 'encode');
        H.live = true;
        H.quiet = (d) => {
          if (within) return true;
          if (!d) return false;
          if (views.has(d.depthStencilAttachment?.view)) return true;
          for (const c of d.colorAttachments || []) if (c && views.has(c.view)) return true;
          return false;
        };
      }
      inside = true;
      work = false;
      frameEnc = null;
      return render.apply(this, a);
    } finally {
      inside = false;
      H.quiet = q0;
      H.live = was;
      while (back.length) back.pop()();
    }
  });
  return () => {
    if (!on) return;
    on = false;
    while (undo.length) undo.pop()();
  };
}
