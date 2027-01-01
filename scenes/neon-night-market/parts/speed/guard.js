const G = (globalThis.__speedGuard ||= { pipes: new WeakMap(), code: new WeakMap(), on: false, raw: null });
const nop = () => {};
const sink = new Proxy({}, { get: (o, k) => (k === 'then' || typeof k === 'symbol' ? undefined : nop) });
export const watching = () => G.on;
export const hints = (set) => (set && set.plates && typeof set.plates === 'object' ? set.plates : {});

export function watchPipes() {
  if (G.on || typeof GPUDevice === 'undefined') return;
  G.on = true;
  try {
    const P = GPUDevice.prototype,
      mk = P.createShaderModule,
      rA = P.createRenderPipelineAsync,
      rS = P.createRenderPipeline;
    G.raw = mk;
    P.createShaderModule = function (desc) {
      const m = mk.call(this, desc);
      if (m && desc && typeof desc.code === 'string' && desc.code.includes('discard')) G.code.set(m, desc.code);
      return m;
    };
    const note = (d, p, desc) => {
      try {
        const z = desc && desc.depthStencil;
        if (p && z && z.depthWriteEnabled) G.pipes.set(p, { d, desc });
      } catch (e) {
        /* unknown */
      }
      return p;
    };
    P.createRenderPipelineAsync = function (desc) {
      const r = rA.call(this, desc);
      return desc && desc.depthStencil && desc.depthStencil.depthWriteEnabled ? r.then((p) => note(this, p, desc)) : r;
    };
    P.createRenderPipeline = function (desc) {
      return note(this, rS.call(this, desc), desc);
    };
  } catch (e) {}
}

export function cutCode(code, entry) {
  const S = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
  const m = new RegExp(
    `@fragment\\s+fn\\s+${entry}\\s*\\((?:[^()]|\\([^()]*\\))*\\)\\s*->\\s*@location\\(\\s*0u?\\s*\\)\\s*vec4(f|<f32>)\\s*\\{`,
  ).exec(S);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  let dep = 0,
    end = -1;
  for (let i = open; i < S.length; i++) {
    if (S[i] === '{') dep++;
    else if (S[i] === '}' && --dep === 0) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const body = S.slice(open + 1, end);
  let at = -1;
  for (const q of body.matchAll(/\bdiscard\b/g)) at = q.index;
  if (at < 0 || /\bdiscard\b/.test(S.slice(0, open) + S.slice(end)) || /frag_depth/.test(S)) return null;
  dep = 0;
  let start = 0;
  for (let i = 0; i < at; i++) {
    const c = body[i];
    if (c === '{') dep++;
    else if (c === '}') {
      dep--;
      if (dep === 0) start = i + 1;
    } else if (c === ';' && dep === 0) start = i + 1;
  }
  if (/\breturn\b/.test(body.slice(0, start))) return null;
  let stop = -1;
  if (dep === 0) {
    const k = body.indexOf(';', at);
    if (k < 0) return null;
    stop = k + 1;
  } else {
    for (let i = at; i < body.length; i++) {
      const c = body[i];
      if (c === '{') dep++;
      else if (c === '}' && --dep === 0) {
        stop = i + 1;
        break;
      }
    }
    if (stop < 0 || /^\s*else\b/.test(body.slice(stop))) return null;
  }
  return S.slice(0, open + 1) + body.slice(0, stop) + '\n  return vec4f(0);\n' + S.slice(end);
}

const lean = new WeakMap();
async function leanPipe(p) {
  if (lean.has(p)) return lean.get(p);
  const q = G.pipes.get(p);
  let out = p;
  try {
    const D = q && q.desc,
      code = D && D.fragment && G.code.get(D.fragment.module);
    if (code && D.layout && D.layout !== 'auto' && D.fragment.entryPoint && (D.fragment.targets || []).length === 1) {
      const c = cutCode(code, D.fragment.entryPoint);
      if (c) {
        const m = G.raw.call(q.d, { code: c, label: 'plates-cut' }),
          info = await m.getCompilationInfo();
        if (!info.messages.some((x) => x.type === 'error')) {
          out =
            (await q.d
              .createRenderPipelineAsync({
                ...D,
                label: 'plates-cut',
                fragment: { ...D.fragment, module: m, targets: [{ ...D.fragment.targets[0], writeMask: 0 }] },
              })
              .catch(() => null)) || p;
        }
      }
    }
  } catch (e) {
    out = p;
  }
  lean.set(p, out);
  return out;
}

const DRAWS = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'];
const STATE = [
  'setBindGroup',
  'setIndexBuffer',
  'setVertexBuffer',
  'setViewport',
  'setScissorRect',
  'setBlendConstant',
  'setStencilReference',
];

export function makeStandIn({ live, q, set, C }) {
  const H = hints(set);
  const L = { e: null, desc: null, real: null, pipe: null, st: [], seen: null, n: 0 };
  const open = () => {
    if (!L.real) {
      L.real = L.e.beginRenderPass({
        colorAttachments: [...(L.desc.colorAttachments || [])].map(
          (a) => a && { view: a.view, loadOp: 'load', storeOp: 'store' },
        ),
        depthStencilAttachment: {
          view: L.desc.depthStencilAttachment.view,
          depthLoadOp: 'load',
          depthStoreOp: 'store',
        },
      });
      for (const [k, a] of L.st) L.real[k](...a);
    }
    return L.real;
  };
  L.bound = null;
  const late = {
    setPipeline(p) {
      if (G.pipes.has(p)) {
        if (L.seen) L.seen.add(p);
        L.pipe = lean.get(p) || p;
      } else L.pipe = null;
    },
    end() {
      if (L.real) L.real.end();
      L.real = null;
      L.st.length = 0;
      L.pipe = null;
      L.bound = null;
    },
    executeBundles() {
      L.odd = true;
    },
  };
  for (const k of STATE)
    late[k] = (...a) => {
      if (L.real) L.real[k](...a);
      else L.st.push([k, a]);
    };
  for (const k of DRAWS)
    late[k] = (...a) => {
      if (!L.pipe) return;
      const r = open();
      if (L.bound !== L.pipe) {
        r.setPipeline(L.pipe);
        L.bound = L.pipe;
      }
      r[k](...a);
      L.n++;
    };
  const lateP = new Proxy(late, { get: (o, k) => o[k] || (k === 'then' || typeof k === 'symbol' ? undefined : nop) });
  let E = null,
    V = null,
    hit = false,
    mode = 0;
  const fwd =
    (k) =>
    (...a) => {
      if (!hit && E) return E[k](...a);
    };
  const enc = {
    beginRenderPass(desc) {
      const a = desc && desc.depthStencilAttachment;
      if (!a || a.view !== V) return sink;
      if (!hit) {
        if (a.depthLoadOp === 'clear') {
          hit = true;
          return E.beginRenderPass(desc);
        }
        return sink;
      }
      if (!mode || a.depthReadOnly || a.depthLoadOp === 'clear') return sink;
      L.e = E;
      L.desc = desc;
      L.real = null;
      L.pipe = null;
      L.st.length = 0;
      L.bound = null;
      return lateP;
    },
    beginComputePass: fwd('beginComputePass'),
    copyBufferToBuffer: fwd('copyBufferToBuffer'),
    copyBufferToTexture: fwd('copyBufferToTexture'),
    copyTextureToBuffer: fwd('copyTextureToBuffer'),
    copyTextureToTexture: fwd('copyTextureToTexture'),
    clearBuffer: fwd('clearBuffer'),
    resolveQuerySet: nop,
    writeTimestamp: nop,
    pushDebugGroup: nop,
    popDebugGroup: nop,
    insertDebugMarker: nop,
  };
  const QUIET = ['sway', 'refl', 'shadow', ...[].concat(H.quiet || [])];
  const quiet = (fn) => {
    const K = set.look,
      keep = QUIET.map((k) => K[k]);
    QUIET.forEach((k, i) => {
      if (typeof keep[i] === 'number') K[k] = 0;
    });
    try {
      return fn();
    } finally {
      QUIET.forEach((k, i) => {
        if (typeof keep[i] === 'number') K[k] = keep[i];
      });
    }
  };
  const api = {
    depth(e, t, cam, F, m = 0) {
      if (typeof H.depth === 'function') {
        try {
          H.depth(e, t, cam, F);
          return true;
        } catch (err) {
          return false;
        }
      }
      hit = false;
      E = e;
      V = F.RT.dep;
      mode = m;
      try {
        quiet(() => live.call(q, enc, t, cam, F));
      } catch (err) {
        hit = false;
        if (L.real)
          try {
            L.real.end();
          } catch (e2) {
            /* closed */
          }
        L.real = null;
      }
      E = null;
      L.e = null;
      return hit;
    },
    async survey(submit, t, cam, F) {
      if (typeof H.depth === 'function' || C.lateDepth === 0) return 0;
      L.seen = new Set();
      L.odd = false;
      try {
        submit((e) => api.depth(e, t, cam, F, 1));
      } catch (e) {
        /* none */
      }
      const S = [...L.seen];
      L.seen = null;
      const P = await Promise.all(S.map(leanPipe));
      api.heavy = S.some((p, i) => P[i] === p && G.pipes.get(p).desc.fragment);
      return S.length;
    },
    heavy: false,
    idle(t, cam, F) {
      if (!idleOn) return;
      try {
        if (typeof H.idle === 'function') H.idle(t, cam, F);
        else quiet(() => live.call(q, idleEnc, t, cam, F));
      } catch (e) {
        idleOn = false;
      }
    },
  };
  let idleOn = C.idle !== 0 && H.idle !== 0;
  const idleEnc = new Proxy(
    {},
    {
      get: (o, k) =>
        k === 'then' || typeof k === 'symbol'
          ? undefined
          : k === 'beginRenderPass' || k === 'beginComputePass'
            ? () => sink
            : nop,
    },
  );
  return api;
}

export function missing(part, full) {
  let n = 0,
    m = 0;
  for (let i = 0; i < full.length; i += 7) {
    n++;
    const a = part[i],
      b = full[i];
    if (b > a * 1.01 + 1e-7) m++;
  }
  return n ? m / n : 0;
}

export function followers(S, set, tp, span) {
  const out = [],
    rig = S.lightRig || {},
    R = rig.rig && typeof rig.rig === 'object' ? rig.rig : {},
    K = (S.kitchen && S.kitchen.fire) || {};
  const take = (o, key, test) => {
    try {
      const f = o && o[key];
      if (typeof f !== 'function' || out.some((h) => h.o === o && h.key === key)) return;
      const dsc = Object.getOwnPropertyDescriptor(o, key);
      if (dsc && !dsc.writable) return;
      const v = f.call(o, tp);
      if (typeof v !== 'number' || !isFinite(v)) return;
      if (test && !test((t) => f.call(o, t), v)) return;
      out.push({ o, key, f, v });
    } catch (e) {}
  };
  for (const k of ['level', 'setFireE', 'fireI']) {
    take(rig, k);
    take(R, k);
  }
  for (const k of ['level', 'after']) take(R.F, k);
  for (const k of ['power', 'level']) take(K, k);
  for (const h of [].concat(hints(set).follow || [])) if (h && h.o && h.key) take(h.o, h.key);
  const lv =
    typeof rig.level === 'function' ? (t) => rig.level(t) : typeof K.power === 'function' ? (t) => K.power(t) : null;
  if (lv)
    try {
      const T = Array.from({ length: 40 }, (_, i) => ((i + 0.5) / 40) * span),
        L = T.map((t) => +lv(t) || 0),
        mean = (a) => a.reduce((s, x) => s + x, 0) / a.length,
        ml = mean(L);
      const follows = (f, v) => {
        const A = T.map(f),
          ma = mean(A);
        let c = 0,
          va = 0,
          vl = 0;
        A.forEach((a, i) => {
          c += (a - ma) * (L[i] - ml);
          va += (a - ma) ** 2;
          vl += (L[i] - ml) ** 2;
        });
        return va > 1e-8 && vl > 1e-8 && c / Math.sqrt(va * vl) > 0.8 && Math.min(...A) < 0.2 * v;
      };
      const sc = set.scene || {};
      const list = [...(sc.live || []), ...(sc.extra || [])];
      try {
        const cfg = typeof set.lightCfg === 'function' ? set.lightCfg(sc) || {} : {};
        for (const l of [].concat(cfg.add || [], Object.values(cfg.lamps || {}))) list.push(l);
      } catch (e) {
        /* none */
      }
      for (const l of list) if (l && typeof l === 'object') take(l, 'anim', follows);
    } catch (e) {}
  return out;
}

export function holding(list, set, k, t, fn) {
  const H = hints(set);
  for (const h of list) {
    const v = h.v * k;
    h.o[h.key] = () => v;
  }
  try {
    return typeof H.hold === 'function' ? H.hold(k, t, fn) : fn();
  } finally {
    for (const h of list) h.o[h.key] = h.f;
  }
}

export function burnWindow(curve, span, peak) {
  const N = curve.length - 1,
    at = (i) => (i / N) * span,
    lo0 = Math.min(...curve),
    lo = lo0 + (peak - lo0) * 0.02;
  const a = curve.findIndex((l) => l > lo);
  if (a < 0) return null;
  let b = N;
  while (b > a && curve[b] <= lo) b--;
  const t0 = at(a),
    t1 = at(b),
    tq = t0 > 0.15 ? t0 - 0.1 : span - t1 > 0.15 ? t1 + 0.1 : null;
  if (tq === null) return null;
  let tm = null,
    xm = 0,
    best = 0.15;
  curve.forEach((l, i) => {
    const x = l / peak,
      e = Math.abs(x - 0.3);
    if (e < best) {
      best = e;
      tm = at(i);
      xm = x;
    }
  });
  return { t0, t1, tq, tm, xm };
}

export function sign(set) {
  let s = '';
  try {
    const H = hints(set);
    if (H.rev !== undefined) s += 'r' + H.rev;
    if (set.rev !== undefined) s += 'R' + set.rev;
    const sc = set.scene;
    if (sc && Array.isArray(sc.chunks)) s += 'c' + sc.chunks.length + '/' + (sc.ni || 0);
    if (Array.isArray(set.packs)) s += 'p' + set.packs.length;
  } catch (e) {
    /* ignored */
  }
  return s;
}
