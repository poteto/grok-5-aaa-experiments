import { W } from './hook.js';
import { groupAll, H16 } from './group.js';
import { derive, dual, argsWGSL, MAGIC, MARK, VIEW } from './derive.js';
import { learnWGSL, USES, TYPES } from './learn.js';
import { timeline } from './plan.js';
import { sample, spread, deep, compare, verdict, misfits, strain, usual } from './check.js';
import { finder } from './groom.js';
import { isFastloadOn } from '../spboot/fastload-plan.js';

export const DEFAULTS = {
  k: 1,
  levels: [8, 12, 24],
  ref: 12,
  radius: 0.022,
  head: 0.7,
  face: 0.5,
  ear: 0.7,
  limit: 1.6,
  detail: 1,
  reuse: 1,
  soon: 1,
  shared: 1,
  fold: 1,
  keepGain: 1,
  worker: 1,
  check: 1,
  fit: 1,
  fitN: 12,
  fitS: 12000,
  over: 1,
  mend: 1,
  snow: 0.05,
  defer: 2,
  deferFrom: 0.03,
  wide: 0,
  again: 0.002,
  refine: 10,
  refineGap: 0.2,
  deferCap: 40000,
  snowRoom: 32768,
  snowAgain: 8192,
  snowMax: 0.6,
  snowGain: 3,
  snowAdd: 0.05,
  moments: 0,
  span: 0.35,
  gap: 0.2,
  maxMoments: 80,
  every: 2,
  pair: 0.8,
  least: 0.25,
  sizePow: 1,
  turn: 1,
  inset: 0.35,
  ends: 0.04,
  fill: 1.2,
  path: 1,
  scanCuts: 1,
  times: null,
  bakeScale: 2.5,
  eps: 0.0003,
  clamp: 3.5,
  lean: 2,
  cover: 0,
  margin: 1.15,
  warm: 0,
  mem: 64,
  grow: 128,
  range: 2,
  local: 1,
  reach: 0,
  spread: 0.4,
  spreadL: 0,
  lift: 0,
  liftL: 0.003,
  chroma: 1,
  free: 0,
  steps: 0,
};

const now = () => performance.now();
const NONE = 0xffffffff,
  FLAG = 0x80000000;
const msg = (e) => String(e?.message || e).slice(0, 300);

export function start(ctx, P, rep, K0) {
  for (const k in DEFAULTS) if (P[k] === undefined) P[k] = DEFAULTS[k];
  {
    const o = ctx.options || {};
    if (o.spsave === false || o.spsave === 0 || (o.tune?.['spsave.on'] !== undefined && !(+o.tune['spsave.on'] > 0)))
      P.keepGain = 0;
  }
  if (isFastloadOn(ctx, 'share') && (ctx?.options?.seed ?? 1) === 1) {
    if (ctx.options?.spshare?.check === undefined) P.check = 0;
    if (ctx.options?.spshare?.fit === undefined) P.fit = 0;
    if (ctx.options?.spshare?.snowRoom === undefined) P.snowRoom = 36000;
  }
  const r = ctx.renderer,
    dev = r.device,
    raw = { ...W.raw, ...K0.raw };
  if (!raw.go || !raw.goI) throw new Error('no device hooks');
  const U = GPUBufferUsage,
    CS = GPUShaderStage.COMPUTE;
  const mkBuf = (size, usage, label) =>
    raw.buf.call(dev, { size: Math.max(16, Math.ceil(size / 16) * 16), usage, label });
  const put = (b, off, d, o, n) =>
    n === undefined ? raw.write.call(dev.queue, b, off, d) : raw.write.call(dev.queue, b, off, d, o, n);
  const lay = (types) =>
    dev.createBindGroupLayout({
      entries: types.map((type, binding) => ({ binding, visibility: CS, buffer: { type } })),
    });
  const bg = (layout, res) =>
    raw.group.call(dev, {
      layout,
      entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const compile = async (code, layout, label, entryPoint = 'main', mod) => {
    const module = mod || raw.shader.call(dev, { code, label });
    dev.pushErrorScope('validation');
    const Q = globalThis.__spfHooks,
      hold = Q?.defer;
    if (hold) Q.defer = null;
    let pr;
    try {
      pr = raw.pipe.call(dev, { label, layout, compute: { module, entryPoint } });
    } finally {
      if (hold) Q.defer = hold;
      dev.popErrorScope().catch(() => {});
    }
    try {
      return await pr;
    } catch (e) {
      let m = '';
      try {
        const q = (await module.getCompilationInfo()).messages.find((x) => x.type === 'error');
        if (q) m = `${q.message} @ ${code.split('\n')[q.lineNum - 1]}`;
      } catch {}
      throw new Error(`${label}: ${m || e?.message || e}`);
    }
  };
  const L3s = new Map();
  const layout3 = (D, g) => {
    const E = g && g.r.length > 7 && W.layouts?.get(g.layout);
    if (E && (!D.lay || D.lay.length !== g.r.length)) {
      let l = L3s.get(g.layout);
      if (!l)
        L3s.set(
          g.layout,
          (l = W.layout.call(dev, {
            entries: E.map((e) =>
              e.binding === 5 || e.binding === 6
                ? { ...e, visibility: e.visibility | CS, buffer: { type: 'storage' } }
                : e,
            ),
          })),
        );
      l.copied = g.r.length;
      return l;
    }
    const t = (
      D.lay || [
        'read-only-storage',
        'read-only-storage',
        'read-only-storage',
        'read-only-storage',
        'read-only-storage',
        'storage',
        'storage',
      ]
    ).slice();
    t[5] = 'storage';
    t[6] = 'storage';
    const key = t.join();
    let l = L3s.get(key);
    if (!l) L3s.set(key, (l = lay(t)));
    return l;
  };
  const st = {
    on: true,
    ready: false,
    foxes: [],
    K: null,
    bake: null,
    stats: {},
    P,
    rep,
    served: 0,
    total: 0,
    notes: [],
    aside: [],
  };
  const fail = (e) => {
    st.ready = false;
    if (!st.dead) console.warn('[spshare] off:', msg(e));
    st.dead = true;
    rep.off = msg(e);
  };
  const offFor = (id, e) => {
    (rep.failed ||= {})[id] = msg(e);
    console.warn('[spshare] off for ' + id + ':', rep.failed[id]);
  };
  const why = (id, e) => {
    (rep.why ||= {})[id] = msg(e);
  };
  const skip = (k) => {
    const S = (rep.skip ||= {});
    S[k] = (S[k] || 0) + 1;
    return false;
  };
  const byFox = new Map();
  const note = (s) => {
    if (!st.notes.includes(s)) st.notes.push(s);
  };
  const aside = (s) => {
    if (st.aside.length < 4) st.aside.push(String(s).slice(0, 120));
  };
  st.health = () => {
    const why = [],
      few = (s) => String(s).slice(0, 120);
    if (rep.off) why.push(few(rep.off));
    for (const k in rep.failed || {}) why.push(few(`${k} off: ${rep.failed[k]}`));
    for (const k in rep.why || {}) why.push(few(`${k}: ${rep.why[k]}`));
    for (const k in rep.skip || {}) why.push(`${rep.skip[k]} dispatches handed back (${k})`);
    why.push(...st.notes);
    for (const F of st.foxes)
      if (F.all > 0 && F.lit > 0.5 * F.all)
        why.push(`${F.id}: ${Math.round((100 * F.lit) / F.all)}% of hairs lit in full`);
    const { served, total } = st;
    let state = 'on';
    if (st.dead || rep.off) state = 'off';
    else if (!st.ready) {
      state = 'off';
      why.push('not loaded');
    } else if (!st.on || !(+P.k > 0)) {
      state = 'off';
      why.push('switched off');
    } else if (K0.on === false) {
      state = 'off';
      why.push('spkernel off');
    } else if (!total && rep.snowed) {
      state = 'off';
      why.push('check: most hairs carry snow between learned moments');
    } else if (!total) {
      state = 'partial';
      why.push('no strand dispatch yet');
    } else if (!served || !byFox.size) state = 'off';
    else if (why.length || served < total) state = 'partial';
    if (state !== 'on' && !why.length) why.push('dispatches handed back');
    return { state, served, total, why, ...(st.aside.length ? { note: st.aside.join('; ') } : {}) };
  };
  let common = null;
  const setup = () =>
    (common ||= (async () => {
      const LA = lay(['storage', 'storage']),
        PLA = dev.createPipelineLayout({ bindGroupLayouts: [LA] });
      const K = (st.K = { LA, L: {} });
      const bmod = raw.shader.call(dev, { code: learnWGSL, label: 'spshareLearn' });
      const E = Object.keys(USES);
      const ps = await Promise.all([
        deferOn() ? compile(argsWGSL, PLA, 'spshareArgs') : null,
        ...E.map((e) => {
          K.L[e] = dev.createBindGroupLayout({
            entries: USES[e].map((binding) => ({ binding, visibility: CS, buffer: { type: TYPES[binding] } })),
          });
          return compile(learnWGSL, dev.createPipelineLayout({ bindGroupLayouts: [K.L[e]] }), 'spshare_' + e, e, bmod);
        }),
      ]);
      K.args = ps[0];
      E.forEach((e, i) => {
        K[e] = ps[i + 1];
      });
      K.group = (e, res) =>
        raw.group.call(dev, {
          layout: K.L[e],
          entries: USES[e].map((binding) => ({ binding, resource: { buffer: res[binding] } })),
        });
      return K;
    })());
  const derived = new Map();
  const deriveOf = (src, defer) => {
    const key = defer + src;
    let d = derived.get(key);
    if (!d) {
      try {
        d = derive(src, { defer, over: P.over > 0 ? 1 : 0, kept: keptOn() });
      } catch (e) {
        d = { err: e };
      }
      derived.set(key, d);
    }
    if (d.err) throw d.err;
    return d;
  };
  const keptOn = () =>
    +P.keepGain > 0 && +P.local > 0 && +P.detail === 1 && !(+P.free > 0) && +P.path > 0 && !deferOn() ? 1 : 0;
  const keptOf = (src) => {
    if (!keptOn()) return 0;
    if (typeof src === 'string') return deriveOf(src, deferOn()).kept || 0;
    const all = new Set(
      [...H0.pipes.values()].filter((k) => k.dev === dev).map((k) => deriveOf(k.code, deferOn()).kept || 0),
    );
    if (all.size > 1) throw new Error('kernels differ in their kept factor');
    return [...all][0] || 0;
  };
  const deferOn = () => (P.defer > 0 && P.defer != 2 ? 1 : 0);
  const overOf = (src) => {
    if (typeof src === 'string') return deriveOf(src, deferOn()).over;
    const all = new Set(
      [...H0.pipes.values()].filter((k) => k.dev === dev).map((k) => deriveOf(k.code, deferOn()).over),
    );
    if (all.size > 1) throw new Error('kernels differ in their layers');
    return [...all][0];
  };
  const groomed = (I) => {
    const b = I?.bufs;
    return !!(
      I?.packed?.clusters?.length &&
      b?.heroJobs &&
      W.jobs.has(b.heroJobs) &&
      W.cap.get(b.heroHeads)?.mem &&
      W.cap.get(b.heroPts)?.mem
    );
  };
  const listed = () => Object.values(globalThis.__foxInst?.instances || {});
  const own = finder(ctx, P);
  const full = () => {
    const L = listed();
    return L.length > 0 && L.every(groomed);
  };
  const insts = () => (full() ? listed() : [...listed().filter(groomed), ...own.early()]);
  const instOf = (fox) => (groomed(fox.inst) ? fox.inst : own.of(fox) || fox.inst);
  const lightOf = (fox) => (W.light ? W.light(fox.groups?.[2], fox.ubuf) : W.lights.get(fox.groups?.[2]));
  const usable = (fox) => !!lightOf(fox) && !!W.groups.get(fox.groups?.[3]) && groomed(instOf(fox));
  const edited = new Map(),
    refused = {},
    laid = new WeakMap();
  function edit(code, fox) {
    if (st.dead || !(P.reuse > 0) || typeof code !== 'string' || !fox) return code;
    if (fox.groups && !usable(fox)) return code;
    if (edited.get(fox) && !fox.pipe) {
      edited.set(fox, null);
      refused[fox.id] = 'second mode refused';
      return code;
    }
    try {
      if (typeof fox.src === 'string') deriveOf(fox.src, deferOn());
      const ov = overOf(fox.src),
        c = dual(code, ov, keptOf(fox.src)).code;
      edited.set(fox, c);
      (edited.by ||= new Map()).set(fox.id, ov);
      return c;
    } catch (e) {
      refused[fox.id] = msg(e);
      return code;
    }
  }
  const carries = (code) => typeof code === 'string' && (code.includes(MARK) || /\bspsJ0\b/.test(code));
  const H0 = globalThis.__spkHooks,
    taken = new WeakSet();
  let unhook = () => {};
  function beneath() {
    const mk = H0.make,
      ca = H0.ca,
      mods = new WeakMap();
    H0.make = function (d) {
      if (st.dead || typeof d?.code !== 'string' || !/^spkStrand\./.test(d.label || '')) return mk.call(this, d);
      const id = d.label.slice(10);
      try {
        const I =
          listed().find((i) => i?.id === id && groomed(i)) ||
          (full() ? null : own.byId(id) || (own.early(), own.byId(id)));
        if (!groomed(I) && (full() || !own.pending())) return mk.call(this, d);
        for (const k of H0.pipes.values()) if (k.dev === dev) deriveOf(k.code, deferOn());
        const ov = overOf(),
          m = mk.call(this, { ...d, code: dual(d.code, ov, keptOf()).code });
        mods.set(m, d);
        laid.set(m, ov);
        return m;
      } catch (e) {
        refused[id] = msg(e);
        return mk.call(this, d);
      }
    };
    H0.ca = function (d) {
      const o = d?.compute && mods.get(d.compute.module);
      if (!o) return ca.call(this, d);
      const back = (e) => {
        refused[o.label.slice(10)] = msg(e);
        return ca.call(this, { ...d, compute: { ...d.compute, module: mk.call(this, o) } });
      };
      const ov = laid.get(d.compute.module);
      try {
        return ca.call(this, d).then((p) => {
          taken.add(p);
          laid.set(p, ov);
          return p;
        }, back);
      } catch (e) {
        return back(e);
      }
    };
    const m1 = H0.make,
      c1 = H0.ca;
    unhook = () => {
      if (H0.make === m1) H0.make = mk;
      if (H0.ca === c1) H0.ca = ca;
    };
  }
  const holds = (pipe, code) => !!pipe && (taken.has(pipe) || carries(code));
  const agrees = (F, pipe) =>
    (laid.has(pipe) ? laid.get(pipe) : edited.by?.has(F.id) ? edited.by.get(F.id) : null) === (F.D.over || null);
  const sharedL = new Map();
  const folds = (fox) => +P.fold > 1 || (+P.fold > 0 && fox.rows >= 4);
  let early = null;
  async function light(fox, plain = false) {
    const D = deriveOf(fox.src, deferOn());
    const lg = lightOf(fox);
    if (!lg) throw new Error('no light layout');
    const L3 = layout3(D, W.groups.get(fox.groups?.[3]) || [...W.groups.values()][0]),
      PL = r.pipelineLayout([lg.layout, L3]),
      entry = D.A.main.name;
    const make = async (D) => {
      const t0 = now();
      const R = P.shared > 0 ? { code: D.light, valid: () => true } : K0.fold(fox, D.light, entry, {});
      if (!R) throw new Error('fold refused the light kernel');
      const pipe = await compile(R.code, PL, 'spshareLight.' + fox.id, entry);
      return { D, L3, pipe, valid: R.valid, kb: R.code.length >> 10, ms: Math.round(now() - t0) };
    };
    if (!plain && P.shared > 0 && fox.groups?.[0] !== null && folds(fox))
      try {
        const t0 = now(),
          R = K0.fold(fox, D.light, entry, {});
        if (R && (R.rows || +P.fold > 1)) {
          const M = K0.keep?.made;
          if (M && !M.blobs.light) M.blobs.light = R.code;
          let pipe = null,
            pre = 0;
          if (early && early.code === R.code && early.lg === lg.layout && early.L3 === L3)
            try {
              pipe = await early.job;
              pre = 1;
            } catch {
              pipe = null;
            }
          pipe ||= await compile(R.code, PL, 'spshareLight.' + fox.id, entry);
          return { D, L3, pipe, valid: R.valid, kb: R.code.length >> 10, ms: Math.round(now() - t0), folded: 1, pre };
        }
      } catch (e) {
        aside(fox.id + ': light kernel left unfolded (' + msg(e).slice(0, 60) + ')');
      }
    const one = async () => {
      try {
        return await make(D);
      } catch (e) {
        const tried = [D.light];
        for (const o of [{ over: D.over ? 1 : 0, trim: 0 }]) {
          let D2 = null;
          try {
            D2 = derive(fox.src, { defer: deferOn(), ...o, kept: D.kept || 0 });
          } catch {}
          if (
            !D2 ||
            tried.includes(D2.light) ||
            (D2.over || null) !== (D.over || null) ||
            (D2.kept || 0) !== (D.kept || 0)
          )
            continue;
          tried.push(D2.light);
          try {
            return { ...(await make(D2)), plain: msg(e) };
          } catch {}
        }
        throw e;
      }
    };
    if (P.shared > 0) {
      const key = (lg.n || 0) + ':' + (L3.copied || 0) + D.light;
      let p = sharedL.get(key);
      if (!p) {
        sharedL.set(key, (p = one()));
        p.of = lg.layout;
        return p;
      }
      return p.of === lg.layout ? p : p.catch(() => one());
    }
    return one();
  }
  async function ownFull(fox, ov) {
    const entry = fox.entry || 'main',
      label = 'spshareFull.' + fox.id;
    if (fox.pipe && typeof fox.code === 'string' && !refused[fox.id] && !carries(fox.code) && K0.compile)
      try {
        const of = fox.pipe,
          code = dual(fox.code, ov, keptOf(fox.src)).code,
          pipe = await K0.compile(fox, code, { label, entry });
        if (pipe) return { pipe, code, valid: (d) => d.pipe === of };
      } catch {}
    const park = ctx.world.tunables?.spkernel?.park !== 0;
    if (K0.build) {
      const R = await K0.build(fox, fox.src, { park, entry, label, edit: (c) => dual(c, ov, keptOf(fox.src)).code });
      if (R?.pipe && carries(R.code)) return { pipe: R.pipe, code: R.code, valid: () => R.valid() };
      if (R?.pipe) throw new Error('leader kernel lost its second mode');
    }
    let c = null;
    if (K0.park && park)
      try {
        const q = K0.park(fox.src);
        if (q) c = dual(q, ov, keptOf(fox.src)).code;
      } catch {}
    c ||= dual(fox.src, ov, keptOf(fox.src)).code;
    const R = K0.fold(fox, c, entry, {});
    if (!R) throw new Error('fold refused the leader kernel');
    return { pipe: await compile(R.code, fox.layout, label, entry), valid: () => R.valid(), code: R.code };
  }
  async function plainer(F, k) {
    const fox = F.fox,
      entry = fox.entry || 'main',
      label = 'spshareFull.' + fox.id,
      ov = F.D.over;
    const park = ctx.world.tunables?.spkernel?.park !== 0;
    const forms = [{ park, more: 0 }, { park: false }, null];
    for (; k < forms.length; k++)
      try {
        let R = null,
          code;
        if (forms[k]) {
          R = K0.fold(fox, fox.src, entry, forms[k]);
          if (!R) continue;
          code = dual(R.code, ov, keptOf(fox.src)).code;
        } else code = dual(fox.src, ov, keptOf(fox.src)).code;
        if ((F.tried ||= new Set()).has(code)) continue;
        F.tried.add(code);
        const pipe = K0.compile
          ? await K0.compile(fox, code, { label, entry })
          : await compile(code, fox.layout, label, entry);
        if (pipe) return { pipe, code, valid: R ? () => R.valid() : () => true, k };
      } catch {}
    return null;
  }
  const sizes = (Array.isArray(P.levels) && P.levels.length ? P.levels : DEFAULTS.levels)
    .map(Number)
    .filter((v) => v > 1)
    .sort((a, b) => a - b);
  const levelOf = (size) => {
    let k = 0;
    for (let q = 1; q < sizes.length; q++)
      if (Math.abs(Math.log(size / sizes[q])) < Math.abs(Math.log(size / sizes[k]))) k = q;
    return k;
  };
  const levelNow = () => levelOf(P.size > 1 ? +P.size : (P.ref || 12) * Math.max(0.1, +P.k));
  const grouped = new Map(),
    ahead = new Map();
  function groomOf(I) {
    const pk = I.packed,
      b = I.bufs;
    const H = W.cap.get(b.heroHeads).mem,
      Q = W.cap.get(b.heroPts).mem;
    const nc = pk.nc,
      K = pk.K,
      Hu = new Uint32Array(H),
      Qu = new Uint32Array(Q);
    if (!(nc > 0) || nc >= 1 << 24 || !(K >= 2) || Hu.length < nc * 12 || Qu.length < nc * K * 4)
      throw new Error('groom layout');
    let top = 0;
    for (let s = 0; s < nc; s++) {
      const e = Hu[12 * s + 7] + K;
      if (e > top) top = e;
    }
    if (top > Qu.length / 4) throw new Error('groom layout');
    {
      const hf = new Float32Array(H, 0, nc * 12);
      let odd = 0,
        n = 0;
      for (let s = 0; s < nc; s += Math.max(1, nc >> 10)) {
        const o = 12 * s,
          v = Hu[o + 10],
          nl = Math.hypot((v & 255) / 127.5 - 1, ((v >>> 8) & 255) / 127.5 - 1, ((v >>> 16) & 255) / 127.5 - 1);
        n++;
        if (
          !(Math.abs(hf[o + 4]) + Math.abs(hf[o + 5]) + Math.abs(hf[o + 6]) < 100) ||
          !(hf[o + 9] >= 0 && hf[o + 9] < 10) ||
          !(nl > 0.5 && nl < 1.8)
        )
          odd++;
      }
      if (odd > n * 0.1) throw new Error('groom layout');
    }
    if (
      pk.clusters.length > 4095 ||
      pk.clusters.some((c) => !(c.count >= 0) || c.count >= 1 << 20 || c.start + c.count > nc)
    )
      throw new Error('cluster layout');
    const clusters = pk.clusters
      .map((c, k) => ({ k, start: c.start, count: c.count, ear: !!c.ear, face: !!c.face, head: !!c.head }))
      .filter((c) => c.count > 0);
    return {
      H,
      Q,
      nc,
      K,
      top,
      clusters,
      sizes,
      opts: { radius: P.radius, head: P.head, face: P.face, ear: P.ear, limit: P.limit },
    };
  }
  st.ahead = () => {
    if (insts().some(groomed)) {
      setup().catch(() => {});
      if (P.shared > 0 && P.soon > 0 && H0?.pipes?.values && !GPUDevice.prototype.__spdraw)
        try {
          for (const src of new Set([...H0.pipes.values()].filter((k) => k.dev === dev).map((k) => k.code))) {
            const n2 = (src.match(/@group\(\s*2u?\s*\)/g) || []).length,
              all = [...W.lights];
            const g2 = (all.find(([, l]) => l.n === n2) || all.find(([, l]) => l.n === 5) || all[0])?.[0];
            if (g2 && (+P.fold > 1 || (+P.fold > 0 && K0.rows?.(src) >= 4))) {
              const code = K0.keep?.rec?.blobs?.light;
              if (typeof code === 'string' && !early && K0.keep.ahead)
                try {
                  const fx = { id: 'all', src, groups: [null, null, g2] },
                    D = deriveOf(src, deferOn()),
                    lg = lightOf(fx);
                  const L3 = layout3(D, [...W.groups.values()][0]),
                    job = compile(code, r.pipelineLayout([lg.layout, L3]), 'spshareLight.all', D.A.main.name);
                  job.catch(() => {});
                  early = { code, lg: lg.layout, L3, job };
                } catch {}
              continue;
            }
            if (g2) light({ id: 'all', src, groups: [null, null, g2] }).catch(() => {});
          }
        } catch {}
    }
    if (typeof Worker === 'undefined' || ctx.options.noWorkers || !(P.worker > 0)) return;
    for (const I of insts()) {
      if (!groomed(I) || ahead.has(I)) continue;
      try {
        const G = groomOf(I),
          H = G.H.slice(0, G.nc * 48),
          Q = G.Q.slice(0, G.top * 16);
        ahead.set(
          I,
          new Promise((res) => {
            const w = new Worker(new URL('./group.js', import.meta.url), { type: 'module' });
            const end = (v) => {
              w.terminate();
              res(Array.isArray(v) ? v : null);
            };
            w.onmessage = (e) => end(e.data);
            w.onerror = (e) => {
              e.preventDefault?.();
              end(null);
            };
            w.onmessageerror = () => end(null);
            w.postMessage({ ...G, H, Q }, [H, Q]);
          }),
        );
      } catch {}
    }
  };
  async function setupFox(I) {
    if (grouped.has(I)) return grouped.get(I);
    const pk = I.packed,
      b = I.bufs,
      nc = pk.nc;
    let lv = null,
      tm = 0;
    if (ahead.has(I)) {
      lv = await Promise.race([
        ahead.get(I),
        new Promise((f) => {
          tm = setTimeout(f, 8000, null);
        }),
      ]);
      clearTimeout(tm);
    }
    const t0 = now();
    if (!lv) lv = groupAll(groomOf(I));
    for (const q of lv) for (const p of q.per) p.c = pk.clusters[p.c];
    rep.groupMs = (rep.groupMs || 0) + Math.round(now() - t0);
    if (I.derived) rep['groom_' + I.id] = I.derived + ' ' + pk.clusters.length;
    rep['lead_' + I.id] = lv.map((q) => +(q.n / nc).toFixed(3));
    const F = {
      id: I.id,
      inst: I,
      nc,
      K: pk.K,
      clusters: pk.clusters,
      lv,
      jobs: W.jobs.get(b.heroJobs),
      jobBuf: b.heroJobs,
      groups: new Map(),
    };
    grouped.set(I, F);
    return F;
  }
  async function build(fox) {
    if (st.dead) return;
    try {
      if (!usable(fox)) throw new Error('groom or bindings not seen');
      const D = deriveOf(fox.src, deferOn());
      if (+P.check > 0 && !D.A.plain) throw new Error('output layout cannot be checked');
      const job = light(fox);
      setup().catch(() => {});
      job.catch(() => {});
      await new Promise((f) => setTimeout(f, 0));
      const I = instOf(fox);
      if (I.stale) grouped.delete(I.stale);
      const F = await setupFox(I);
      F.fox = fox;
      await setup();
      F.job = job.then(
        (k) => {
          F.k = k;
          if (k.plain) why(fox.id + ' trim', 'plainer light kernel: ' + k.plain);
          rep['build_' + fox.id] = {
            kb: k.kb,
            cut: k.D.cut,
            ms: k.ms,
            ...(k.D.fed ? { fed: 1 } : {}),
            ...(k.D.A?.gainName ? { gain: k.D.A.gainName } : {}),
            ...(k.D.over ? { over: k.D.over } : {}),
            ...(k.folded ? { folded: 1, pre: k.pre } : {}),
            ...(k.D.kept ? { kept: 1 } : {}),
          };
        },
        (e) => offFor(fox.id, e),
      );
      F.D = D;
    } catch (e) {
      offFor(fox.id, e);
    }
  }
  const al = (i) => VIEW + Math.ceil((i - VIEW) / 16) * 16;
  function alloc(F, extra = +P.snowRoom || 32768, more = +P.snowAgain || 8192) {
    const K = st.K,
      A = F.D.A,
      g = W.groups.get(F.fox.groups[3]);
    const img = F.jobBuf.size >> 4,
      maxJobs = F.jobBuf.size >> 5,
      most = F.lv[0].n,
      maxM = A.maxM;
    if (F.D.lay ? F.D.lay.length !== g.r.length : g.r.length !== 7) {
      if (!(g.r.length > 7 && W.layouts?.get(g.layout))) throw new Error('bindings differ from the kernel');
    }
    const maxList = Math.min(maxJobs * 64, most + extra),
      cap = A.snow && deferOn() ? Math.min(P.deferCap, maxJobs * 64, 4096 * 64) : 0;
    const again = A.snow && P.defer > 1 ? Math.min(most, more) : 0;
    const oH = VIEW,
      oH2 = al(oH + 2 * Math.ceil(maxList / 64)),
      oH3 = al(oH2 + 2 * Math.ceil(cap / 64) + 1),
      oJobs = oH3 + 2 * Math.ceil(again / 64) + 1,
      oMask = oJobs + img,
      oList = oMask + maxJobs,
      oDefer = oList + maxList + again;
    const oMap = oDefer + cap,
      oRes = oMap + Math.ceil(F.nc / 4),
      total = oRes + F.nc * 2;
    if ((total + 1) * 16 > dev.limits.maxStorageBufferBindingSize) throw new Error('buffer too large');
    const buf = mkBuf((total + 1) * 16, U.STORAGE | U.COPY_DST | U.COPY_SRC, 'spshareData');
    F.buf?.destroy();
    F.buf = buf;
    F.groups.clear();
    F.key = '';
    F.room2 = [extra, more];
    F.ind ||= mkBuf(16, U.STORAGE | U.INDIRECT | U.COPY_SRC, 'spshareInd');
    F.indG = bg(K.LA, [F.buf, F.ind]);
    Object.assign(F, {
      again,
      oH3,
      n2: 0,
      list2: new Uint32Array(again * 4),
      heads2: new Uint32Array(Math.ceil(again / 64) * 8),
      seen2: new Uint32Array(most),
    });
    const ob = g.r[6];
    Object.assign(F, {
      oH,
      oH2,
      oJobs,
      oMask,
      oList,
      oDefer,
      oMap,
      oRes,
      maxList,
      cap,
      level: -1,
      maxJobs,
      img,
      maxM,
      snow: !!A.snow,
      flagged: A.flagged,
      room: Math.floor((ob.size ?? ob.buffer.size - (ob.offset || 0)) / 16),
      refL: levelOf(P.ref),
    });
    F.hdr = new ArrayBuffer(16 + 8 * 16);
    F.hu = new Uint32Array(F.hdr);
    F.hf = new Float32Array(F.hdr);
    F.hu.set([0, 0, 0, 0, 0, 0, F.nc, img, oJobs, oList, oMap, 0, oRes, oDefer, maxM, oMask]);
    F.hu[18] = oH2;
    put(F.buf, 0, F.hdr);
    F.list = new Uint32Array(maxList * 4);
    F.mask = new Uint32Array(maxJobs * 4);
    F.heads = new Uint32Array(Math.ceil(maxList / 64) * 8);
    F.stamp = new Uint32Array(most);
    F.gm = new Uint32Array(most);
    F.lead = new Uint32Array(most);
    F.tick = 0;
    F.ju = new Uint32Array(F.jobs.buf);
    F.jf = new Float32Array(F.jobs.buf);
    F.cl = new Int32Array(F.nc).fill(-1);
    F.clusters.forEach((c, k) => F.cl.fill(k, c.start, c.start + c.count));
    F.cj = new Int32Array(F.clusters.length);
    F.ce = new Int32Array(F.clusters.length);
    for (const q of F.lv) {
      q.map = new Uint32Array(Math.ceil(F.nc / 4) * 4);
      for (let s = 0; s < F.nc; s++) q.map[s] = Math.max(q.slot[s], 0);
      q.byC = new Map(q.per.map((p) => [p.c, p]));
    }
  }
  const at = (i) => 16 + i * 16;
  const groupFor = (F, g) => {
    let b = F.groups.get(g);
    if (!b) {
      const v = (i) =>
        bg(
          g.layout,
          g.r.map((x, k) => (k === 5 ? { buffer: F.buf, offset: at(i) } : x)),
        );
      F.groups.set(
        g,
        (b = {
          lite: bg(
            F.k.L3,
            g.r.map((x, k) => (k === 5 ? F.buf : x)),
          ),
          lead: v(F.oH),
          late: F.cap ? v(F.oH2) : null,
          again: F.again ? v(F.oH3) : null,
        }),
      );
    }
    return b;
  };
  const headers = (H, n, list, jobs, rec, stride, fl) => {
    const G = Math.ceil(n / 64);
    for (let q = 0; q < G; q++) {
      const o = q * 8;
      H[o] = MAGIC[0];
      H[o + 1] = list + q * 64;
      H[o + 2] = Math.min(64, n - q * 64);
      H[o + 3] = MAGIC[1];
      H[o + 4] = jobs;
      H[o + 5] = rec;
      H[o + 6] = stride;
      H[o + 7] = fl;
    }
    return G;
  };
  function frame(F, g, x) {
    const J = F.jobs,
      base = g.off >> 5,
      ju = F.ju,
      maxM = F.maxM;
    if (base + x > J.n || g.off & 31) return -1;
    const lvl = levelNow(),
      Q = F.lv[lvl];
    if (lvl !== F.level) {
      F.level = lvl;
      put(F.buf, at(F.oMap), Q.map);
      F.leadOf = -1;
    }
    const L = F.list,
      Mk = F.mask,
      nc = F.nc,
      grp = Q.slot,
      list = Q.list;
    let n = 0,
      tot = 0,
      next = -1,
      pw = 0,
      cur = null,
      li = 0,
      slow = false,
      hi = 0,
      lo = Infinity,
      end0 = 0,
      top = 0,
      ci = 0,
      mTop = 2;
    Mk.fill(0, 0, x * 4);
    let mode = F.snow ? +P.defer : 0;
    if (mode === 3) mode = F.snowShare >= P.deferFrom ? 1 : 2;
    if (mode === 1 && !F.cap) mode = 2;
    const pre = mode === 2 && F.snowy;
    if (pre) F.cj.fill(-1);
    for (let j = 0; j < x && !slow; j++) {
      const o = (base + j) * 8,
        src = ju[o],
        cnt = ju[o + 1],
        w = ju[o + 3],
        M = w & 255;
      if (!cnt) continue;
      if (cnt > 64 || M > maxM || M < 2) return -1;
      tot += cnt;
      if (M > mTop && src < nc) mTop = M;
      const e1 = ju[o + 2] + cnt * M;
      if (e1 > end0) end0 = e1;
      if (src >= FLAG) {
        if (!F.flagged) return -1;
        slow = true;
        break;
      }
      if (src >= nc) {
        for (let q = 0; q < cnt; q++) {
          if (n >= F.maxList) return -1;
          L[4 * n] = j;
          L[4 * n + 1] = q;
          L[4 * n + 2] = NONE;
          L[4 * n + 3] = 0;
          n++;
          Mk[4 * j + (q >> 5)] |= 1 << (q & 31);
        }
        continue;
      }
      if (src !== next || w !== pw || src >= cur.start + cur.count) {
        ci = F.cl[src];
        cur = Q.byC.get(F.clusters[ci]);
        if (!cur || cur.start !== src) {
          slow = true;
          break;
        }
        li = cur.first;
        if (pre) F.cj[ci] = j;
      }
      if (pre) F.ce[ci] = src + cnt;
      const end = src + cnt,
        stop = cur.first + cur.n;
      if (end > cur.start + cur.count) {
        slow = true;
        break;
      }
      for (; li < stop && list[li] < end; li++) {
        const q = list[li] - src;
        if (n >= F.maxList) return -1;
        L[4 * n] = j;
        L[4 * n + 1] = q;
        L[4 * n + 2] = li;
        L[4 * n + 3] = 0;
        n++;
        Mk[4 * j + (q >> 5)] |= 1 << (q & 31);
        if (li >= top) top = li + 1;
      }
      next = end;
      pw = w;
    }
    if (slow) {
      const stamp = F.stamp,
        gm = F.gm,
        tick = ++F.tick;
      n = 0;
      tot = 0;
      end0 = 0;
      Mk.fill(0, 0, x * 4);
      F.lead.fill(NONE);
      for (let j = 0; j < x; j++) {
        const o = (base + j) * 8,
          src = ju[o],
          cnt = ju[o + 1],
          w = ju[o + 3],
          M = w & 255;
        if (!cnt) continue;
        if (cnt > 64 || M > maxM || M < 2) return -1;
        tot += cnt;
        if (M > mTop) mTop = M;
        const e1 = ju[o + 2] + cnt * M;
        if (e1 > end0) end0 = e1;
        let e = -1;
        if (src >= FLAG) {
          if (!F.flagged) return -1;
          e = src - FLAG;
          const e2 = e + ((cnt + 1) >> 1);
          if (e2 > F.img) return -1;
          if (e < lo) lo = e;
          if (e2 > hi) hi = e2;
        }
        for (let q = 0; q < cnt; q++) {
          const s = e < 0 ? src + q : ju[e * 4 + q * 2],
            k = s < nc ? grp[s] : -1;
          if (k >= 0 && stamp[k] === tick && gm[k] === w) continue;
          let slot = NONE;
          if (k >= 0 && stamp[k] !== tick) {
            slot = k;
            stamp[k] = tick;
            gm[k] = w;
            F.lead[k] = s;
            if (k >= top) top = k + 1;
          }
          if (n >= F.maxList) return -1;
          L[4 * n] = j;
          L[4 * n + 1] = q;
          L[4 * n + 2] = slot;
          L[4 * n + 3] = 0;
          n++;
          Mk[4 * j + (q >> 5)] |= 1 << (q & 31);
        }
      }
      put(F.info, F.oLead * 4, F.lead);
      F.leadOf = -1;
    } else if (lvl !== F.refL && F.leadOf !== lvl) {
      put(F.info, F.oLead * 4, Q.list);
      F.leadOf = lvl;
    }
    let n2 = 0;
    const most = P.snowMax > 0 && !st.test && tot >= 4096 ? Math.max(n, P.snowMax * tot) : Infinity;
    if (pre && !slow) {
      const L2 = F.list2,
        lim2 = P.again > 0 && (F.snowShare >= P.again || st.test) ? F.again : 0,
        tk = ++F.tick;
      for (let k = 0; k < 4; k++) {
        const S2 = F.pre[k] >= 0 ? F.snowy[F.pre[k]] : null;
        if (!S2) continue;
        for (let i = 0; i < S2.length; i++) {
          const s = S2[i],
            c = F.cl[s],
            j0 = F.cj[c];
          if (j0 < 0 || s >= F.ce[c]) continue;
          const d = s - F.clusters[c].start,
            j = j0 + (d >> 6),
            q = d & 63,
            mi = 4 * j + (q >> 5),
            bit = 1 << (q & 31);
          if (Mk[mi] & bit) {
            const g2 = grp[s];
            if (n2 < lim2 && list[g2] === s && F.seen2[g2] !== tk) {
              F.seen2[g2] = tk;
              L2[4 * n2] = j;
              L2[4 * n2 + 1] = q;
              L2[4 * n2 + 2] = NONE;
              n2++;
            } else if (n2 >= lim2 && lim2 > 0 && list[g2] === s && F.seen2[g2] !== tk) return -2;
            continue;
          }
          if (n >= F.maxList || n >= most) return -2;
          Mk[mi] |= bit;
          L[4 * n] = j;
          L[4 * n + 1] = q;
          L[4 * n + 2] = NONE;
          L[4 * n + 3] = 0;
          n++;
        }
      }
    }
    const rec = end0 * 2;
    const stride = rec + top * maxM > F.room ? mTop : maxM;
    if (rec + top * stride > F.room) return -1;
    F.slow = slow;
    F.late = mode === 1;
    const hu = F.hu,
      hf = F.hf;
    hu[0] = 0;
    hu[1] = 0;
    hu[2] = F.late ? F.cap : 0;
    hu[4] = n;
    hu[11] = rec;
    hu[14] = stride;
    hf[16] = +P.detail;
    hf[17] = F.late ? +P.snow : 1e9;
    hf[20] = P.snowGain;
    hf[21] = P.snowAdd;
    put(F.buf, 0, F.hdr);
    put(F.buf, at(F.oJobs), ju, base * 8, x * 8);
    if (hi > lo) put(F.buf, at(F.oJobs + lo), ju, lo * 4, (hi - lo) * 4);
    put(F.buf, at(F.oMask), Mk, 0, x * 4);
    if (n) {
      put(F.buf, at(F.oList), L, 0, n * 4);
      const G = headers(F.heads, n, F.oList - F.oH, F.oJobs - F.oH, rec, stride, 0);
      put(F.buf, at(F.oH), F.heads, 0, G * 8);
    }
    F.n2 = n2;
    if (n2) {
      put(F.buf, at(F.oList + F.maxList), F.list2, 0, n2 * 4);
      const G = headers(F.heads2, n2, F.oList + F.maxList - F.oH3, F.oJobs - F.oH3, rec, stride, 0);
      put(F.buf, at(F.oH3), F.heads2, 0, G * 8);
    }
    const S = (st.stats[F.id] ||= [0, 0, 0, 0, 0, 0, 0]);
    S[6] = n2;
    S[0] = tot;
    S[1] = n;
    S[2]++;
    S[3] = mode;
    S[4] = slow ? 1 : 0;
    S[5] = F.kl;
    return n;
  }
  const sel = new Uint32Array(4),
    sw = new Float32Array(4);
  function pickTables(F, f) {
    sel.fill(0);
    sw.fill(0);
    F.pre.fill(-1);
    F.snowShare = 0;
    const T = F.tabs;
    if (!T?.length || !f) return 0;
    const t = Math.min(f.time + 1e-4, TL.t1 - 1e-6);
    let ia = -1,
      ib = -1;
    for (let i = 0; i < T.length; i++) {
      if (T[i].t <= t) ia = i;
      else {
        ib = i;
        break;
      }
    }
    const same = (i) => i >= 0 && i < T.length && t >= T[i].a && t < T[i].b;
    const A = same(ia) ? T[ia] : null,
      Bq = same(ib) ? T[ib] : null;
    F.pre[0] = A ? A.m : -1;
    F.pre[1] = Bq ? Bq.m : -1;
    if (P.wide > 0) {
      if (A && same(ia - 1)) F.pre[2] = T[ia - 1].m;
      if (Bq && ib + 1 < T.length && same(ib + 1)) F.pre[3] = T[ib + 1].m;
      if (!A && !Bq) {
        if (ia >= 0) F.pre[0] = T[ia].m;
        if (ib >= 0) F.pre[1] = T[ib].m;
      }
    }
    if (F.snowy)
      for (const q of [A, Bq]) if (q) F.snowShare = Math.max(F.snowShare, F.snowy[q.m].length / Math.max(1, q.n));
    if (!(P.local > 0) || !(A || Bq)) return 0;
    if (!P.free && f.cam && f.cam.shotId === undefined) return 0;
    const x = F.track.at(f.time),
      reach = +P.reach || 1e9;
    const conf = (d) => 1 / (1 + (d / reach) ** 2);
    if (A && Bq) {
      const da = Math.max(0, x - A.x),
        db = Math.max(0, Bq.x - x),
        w = da / Math.max(da + db, 1e-6);
      sel[0] = A.m;
      sw[0] = 1 - w;
      sel[1] = Bq.m;
      sw[1] = w;
      return P.local * conf((2 * da * db) / Math.max(da + db, 1e-6));
    }
    const q = A || Bq;
    sel[0] = q.m;
    sw[0] = 1;
    return P.local * conf(Math.abs(x - q.x));
  }
  const JB = 144,
    job = new ArrayBuffer(JB),
    jU = new Uint32Array(job),
    jF = new Float32Array(job);
  function setJob(F, buf, o = {}) {
    jU.fill(0);
    jU.set([
      0,
      F.nc,
      o.table || 0,
      F.clusters.length,
      F.tabs.length,
      o.rec || 0,
      o.stride || 2,
      F.oTop,
      8 * F.nc,
      o.first || 0,
      F.oLead,
      2 * F.nc,
    ]);
    const k = o.k || 0;
    if (k > 0) {
      jU.set(sel, 12);
      jF.set(sw, 16);
    }
    const link = o.g ? 2 : F.level !== F.refL || F.slow ? 1 : 0;
    jF.set(
      [
        P.eps,
        P.clamp,
        +P.spread || 0,
        k,
        +P.lift || 0,
        +P.spreadL || 0,
        link,
        +P.snow,
        o.w ?? 1,
        P.range,
        +P.liftL || 0,
        +P.chroma || 0,
      ],
      20,
    );
    put(buf, 0, job);
  }
  function blend(c, F, k, x) {
    const q = P.steps > 0 ? (v) => Math.round(v * P.steps) / P.steps : (v) => v;
    sw[0] = q(sw[0]);
    sw[1] = q(sw[1]);
    k = q(k);
    const key = `${k ? sel[0] + ',' + sel[1] + ',' + sw[0] + ',' + sw[1] + ',' + k : ''}|${F.level},${F.slow},${P.spread},${P.spreadL},${P.lift},${P.liftL},${P.chroma}`;
    if (key === F.key && !F.slow && F.sig === F.keySig) return;
    F.key = key;
    F.keySig = F.sig;
    setJob(F, F.ub, { k });
    raw.setP.call(c, st.K.blend);
    raw.setG.call(c, 0, F.blendG);
    raw.go.call(c, x, 1, 1);
  }
  function run(d) {
    const F = byFox.get(d.fox);
    if (!F) {
      if (st.ready && !st.bake && st.on && +P.k > 0 && d.x > 0 && rep.failed?.[d.fox?.id]) st.total++;
      return false;
    }
    const g = W.groups.get(d.groups[3]);
    const c = d.pass,
      x = d.x,
      k = F.k;
    let full = null;
    if (F.full) full = F.full.valid(d) ? F.full.pipe : null;
    else if (d.pipe) {
      if (d.pipe === F.of) full = d.pipe;
      else if (d.pipe === d.fox.pipe && holds(d.pipe, d.fox.code) && agrees(F, d.pipe)) full = F.of = d.pipe;
    }
    if (st.bake) return g && g.r[5].buffer === F.jobBuf ? st.bake(c, F, g, x, d, full) : false;
    if (st.test) return g && g.r[5].buffer === F.jobBuf ? st.test(c, F, g, x, d, full) : false;
    if (!st.ready || !st.on || !(+P.k > 0)) return false;
    if (P.path > 0 && !P.free && r.cur && TL?.onPath) {
      if (st.seenF !== r.cur) {
        st.seenF = r.cur;
        st.offPath = !TL.onPath(r.cur.cam, r.cur.time);
      }
      if (st.offPath) {
        rep.offPath = (rep.offPath || 0) + 1;
        return false;
      }
    }
    st.total++;
    if (!g || g.r[5].buffer !== F.jobBuf) return skip('bindings');
    if (g.off || F.pass === c) F.split = true;
    if (F.split) return skip('split');
    if (!full || !k.valid()) return skip(d.pipe ? 'kernel' : 'miss');
    const kl = (F.kl = pickTables(F, r.cur));
    const n = frame(F, g, x);
    if (n === -2) {
      st.total--;
      rep.snowed = (rep.snowed || 0) + 1;
      return false;
    }
    if (n < 0) return skip('jobs');
    F.pass = c;
    serve(c, F, groupFor(F, g), x, d, full, kl, n);
    F.all = (F.all || 0) + st.stats[F.id][0];
    F.lit = (F.lit || 0) + n;
    st.served++;
    return true;
  }
  function serve(c, F, G, x, d, full, kl, n) {
    const k = F.k;
    let sig = x;
    for (let j = 0; j < x; j++) sig = (Math.imul(sig, 31) + F.ju[j * 8] * 7 + F.ju[j * 8 + 1]) | 0;
    F.sig = sig;
    const cut = st.cut | 0;
    if (!(cut & 1)) blend(c, F, kl, x);
    raw.setG.call(c, 0, d.groups[0]);
    if (n) {
      raw.setG.call(c, 3, G.lead);
      raw.setP.call(c, full);
      if (!(cut & 2)) raw.go.call(c, Math.ceil(n / 64), 1, 1);
    }
    if (F.n2 && !(cut & 4)) {
      raw.setG.call(c, 3, G.again);
      raw.go.call(c, Math.ceil(F.n2 / 64), 1, 1);
    }
    raw.setG.call(c, 3, G.lite);
    raw.setP.call(c, st.alt || k.pipe);
    if (!(cut & 8)) raw.go.call(c, x, 1, 1);
    if (!F.late) return;
    raw.setP.call(c, st.K.args);
    raw.setG.call(c, 0, F.indG);
    raw.go.call(c, 1, 1, 1);
    raw.setG.call(c, 0, d.groups[0]);
    raw.setG.call(c, 3, G.late);
    raw.setP.call(c, full);
    raw.goI.call(c, F.ind, 0);
  }
  st.user = {
    name: 'spshare',
    ahead: true,
    build,
    tag: () =>
      st.dead || !(P.reuse > 0) ? '' : `spshare1:${deferOn()}:${P.over > 0 ? 1 : 0}:${P.reuse}${keptOn() ? ':g' : ''}`,
    dispatch(d) {
      if (st.dead) return false;
      try {
        return run(d);
      } catch (e) {
        const F = byFox.get(d.fox);
        if (F && st.ready && byFox.size > 1) {
          byFox.delete(d.fox);
          offFor(F.id, e);
        } else fail(e);
        return false;
      }
    },
  };
  if (P.reuse > 0) {
    if (P.reuse != 2 && typeof H0?.make === 'function' && typeof H0.ca === 'function' && H0.pipes?.values) beneath();
    else {
      st.user.edit = edit;
      st.user.ahead = true;
    }
  }
  const leave = K0.use(st.user);
  st.leave = () => {
    unhook();
    leave();
  };
  let TL = null;
  const line = async () => (TL = await timeline(ctx, st.foxes, P));
  st.line = () => TL;
  function lean(fn) {
    const undo = [],
      off = (ob, k) => {
        if (ob && typeof ob[k] === 'function')
          try {
            const f = ob[k];
            ob[k] = () => {};
            undo.push(() => {
              ob[k] = f;
            });
          } catch {}
      };
    const mine = (m) =>
      m.hero || st.foxes.some((F) => F.inst.mod === m || F.id === m.name) || /fox|rival/.test(m.name || '');
    try {
      for (const m of r.modules || []) {
        for (const k of [
          'drawOpaque',
          'drawSky',
          'drawTransparent',
          'encodeTransparent',
          'drawTransparentDepth',
          'encodeAfterOpaque',
        ])
          off(m, k);
        if (!mine(m)) {
          off(m, 'encodeSplats');
          if (P.lean > 2 && !/shadow/i.test(m.name || '')) off(m, 'encodePre');
        }
        if (P.lean > 1 && !mine(m) && /raven|vole|prey|bird/i.test(m.name || ''))
          for (const k of ['update', 'encodePre', 'drawShadow']) off(m, k);
      }
      off(r.stages?.ao, 'encode');
      off(r.stages?.volumetric, 'encode');
      for (const k in r.exStages || {})
        if (Array.isArray(r.exStages[k])) for (const s of r.exStages[k]) off(s, 'encode');
      if (P.lean > 1 && globalThis.GPUCommandEncoder) {
        const E = GPUCommandEncoder.prototype,
          brp = E.beginRenderPass,
          ctt = E.copyTextureToTexture;
        const noop = () => {},
          quiet = new Proxy({}, { get: () => noop });
        E.beginRenderPass = function (d) {
          return d?.colorAttachments?.length ? quiet : brp.call(this, d);
        };
        E.copyTextureToTexture = noop;
        undo.push(() => {
          E.beginRenderPass = brp;
          E.copyTextureToTexture = ctt;
        });
      }
      fn();
    } finally {
      for (const f of undo.reverse()) f();
    }
  }
  let whole = false;
  const quietly = (go) => {
    const N = globalThis.__spdraw?.S?.info?.use,
      was = [];
    try {
      if (N && typeof N === 'object') for (const k in N) if (Array.isArray(N[k])) was.push([N[k], N[k].slice()]);
    } catch {}
    try {
      if (!(P.lean > 0) || whole) return go();
      try {
        lean(go);
      } catch (e) {
        whole = true;
        st.unhold?.();
        aside('learning frames drawn whole: ' + msg(e));
        r.resetHistory();
        go();
      }
    } finally {
      for (const [a, b] of was) for (let i = 0; i < b.length; i++) a[i] = b[i];
    }
  };
  async function bake(list) {
    const K = st.K,
      t0 = now();
    if (!list || !TL) {
      await line();
      list ||= TL.choose();
      rep.planMs = Math.round(now() - t0);
    }
    const f0 = r.frameIndex,
      tmp = [];
    const T = (size, usage, l) => {
      const b = mkBuf(size, usage, l);
      tmp.push(b);
      return b;
    };
    list = list.slice();
    const extra =
      P.refine > 0 && !P.times && P.defer > 1 && st.foxes.some((F) => F.snow) ? Math.min(P.refine | 0, 24) : 0;
    const per = new Map(),
      M = Math.max(1, list.length + extra);
    let scr = null;
    const scratch = (n) => (scr && scr.size >= n ? scr : (scr = T(n, U.STORAGE, 'spshareScratch')));
    const lim = dev.limits.maxStorageBufferBindingSize;
    try {
      st.foxes.forEach((F, fi) => {
        const ncl = F.clusters.length;
        F.track = TL.tracks[fi];
        const stride = Math.min(F.maxM, Math.max(F.K, 5));
        const maxN = Math.max(64, Math.min(F.nc, P.chunk || 131072, Math.floor(lim / 16 / (3 * stride))));
        const nj = Math.ceil(maxN / 64) + ncl + 2,
          oJobs = nj * 2,
          rec = maxN * stride * 2;
        const room = Math.floor(Math.min(lim, (P.mem || 64) * 1048576) / 8) - 4 * F.nc;
        const capE = Math.max(F.nc, Math.min(room, Math.ceil(F.nc * (1 + M * 0.6))));
        const top =
          +P.mem === DEFAULTS.mem && +P.grow > DEFAULTS.mem
            ? Math.max(
                capE,
                Math.floor(Math.min(lim, dev.limits.maxBufferSize || lim, +P.grow * 1048576) / 8) - 4 * F.nc - 4,
              )
            : capE;
        F.cut = 0;
        for (const k of ['tab', 'ub', 'info']) F[k]?.destroy();
        F.tab = mkBuf(F.nc * 32 + capE * 8, U.STORAGE | U.COPY_DST | U.COPY_SRC, 'spshareTab');
        F.words = Math.ceil(F.nc / 32);
        const aux = T(F.words * M * 4, U.STORAGE | U.COPY_SRC, 'spshareAux'),
          acc = T(F.nc * 128, U.STORAGE, 'spshareAcc');
        F.ub = mkBuf(JB, U.UNIFORM | U.COPY_DST, 'spshareJob');
        const Q = F.lv[F.refL],
          root = F.lv[F.lv.length - 1].lead;
        F.oLead = 2 * F.nc + 2 * ncl * M;
        F.oTop = F.oLead + F.lv[0].n;
        const I = (F.inf = new Uint32Array(F.oTop + F.nc));
        I.fill(NONE, 0, 2 * F.nc);
        F.clusters.forEach((c, ci) => {
          for (let i = 0; i < c.count; i++) {
            const s = c.start + i;
            if (Q.lead[s] < 0) continue;
            I[s] = Q.lead[s];
            I[F.nc + s] = (ci | (i << 12)) >>> 0;
            I[F.oTop + s] = root[s];
          }
        });
        F.info = mkBuf(I.byteLength, U.STORAGE | U.COPY_DST, 'spshareInfo');
        put(F.info, 0, I);
        F.blendG = K.group('blend', { 2: F.tab, 3: F.ub, 4: F.buf, 5: F.info });
        F.tabs = [];
        F.key = '';
        F.snowy = null;
        F.pre = [-1, -1, -1, -1];
        F.slow = false;
        F.leadOf = -1;
        let big = -1,
          bs = -1;
        if (P.cover > 0)
          list.forEach((q, i) => {
            const v = F.track.sizeAt(q.t);
            if (v > bs) {
              bs = v;
              big = i;
            }
          });
        const ab = new ArrayBuffer((oJobs + nj * 2) * 16);
        per.set(F, {
          aux,
          acc,
          u: new Uint32Array(ab),
          f: new Float32Array(ab),
          gl: new Uint32Array(nj * 4),
          maxN,
          nj,
          oJobs,
          rec,
          stride,
          chunks: [],
          capE,
          top,
          asked: 0,
          lost: 0,
          used: 0,
          big,
          want: new Int32Array(ncl),
          word: new Uint32Array(ncl),
          sc: new Float32Array(ncl),
        });
      });
      function grow(F, E, want) {
        const cap = Math.min(E.top, Math.max(want, Math.ceil(E.capE * 1.5)));
        const nb = mkBuf(F.nc * 32 + cap * 8, U.STORAGE | U.COPY_DST | U.COPY_SRC, 'spshareTab'),
          enc = dev.createCommandEncoder();
        enc.copyBufferToBuffer(F.tab, 0, nb, 0, Math.ceil((F.nc * 32 + E.used * 8) / 4) * 4);
        dev.queue.submit([enc.finish()]);
        tmp.push(F.tab);
        F.tab = nb;
        E.capE = cap;
        E.grown = 1;
        F.blendG = K.group('blend', { 2: F.tab, 3: F.ub, 4: F.buf, 5: F.info });
        for (const C0 of E.chunks)
          if (C0) C0.g = K.group('gather', [C0.sb, C0.lst, F.tab, C0.ub, null, F.info, E.aux, E.acc]);
      }
      const camOf = (c) => ({
        position: c.position,
        target: c.target,
        fovY: (c.fovY * Math.PI) / 180,
        up: c.up,
        filmFocus: c.focusDist,
        shotId: c.shotId,
        filmStop: c.fStop,
      });
      let cur = null,
        ci0 = 0,
        hold = false;
      st.unhold = () => {
        hold = false;
      };
      st.bake = (c, F, g, x, d, full) => {
        const E = per.get(F);
        if (!E || E.done || hold || !full) return true;
        E.done = true;
        const { want, word, sc, u, f, gl } = E,
          ju = F.ju,
          jf = F.jf,
          base = g.off >> 5,
          ncl = want.length;
        want.fill(0);
        let mw = 0,
          ms = 0,
          mn = 0;
        for (let j = 0; j < x; j++) {
          const q = (base + j) * 8,
            src = ju[q],
            cnt = ju[q + 1],
            w = ju[q + 3];
          if (!cnt) continue;
          const fl = src >= FLAG,
            e = (src - FLAG) * 4;
          for (let i = 0; i < cnt; i += fl ? 1 : Math.max(1, cnt - 1)) {
            const s = fl ? ju[e + i * 2] : src + i;
            if (s >= F.nc) break;
            const ci = F.cl[s];
            if (ci < 0) continue;
            const n = s - F.clusters[ci].start + 1;
            if (n > want[ci]) {
              want[ci] = n;
              word[ci] = w;
              sc[ci] = fl ? H16[ju[e + i * 2 + 1] & 65535] || P.bakeScale : jf[q + 4];
              mw = w;
              ms += sc[ci];
              mn++;
            }
          }
        }
        if (!mn) return true;
        const whole = ci0 === E.big;
        let tot = 0;
        for (let i = 0; i < ncl; i++) {
          const C = F.clusters[i];
          if (whole) {
            if (!want[i]) {
              word[i] = mw;
              sc[i] = ms / mn;
            }
            want[i] = Math.max(want[i], Math.ceil(C.count * Math.min(1, P.cover)));
          } else if (want[i]) want[i] = Math.min(C.count, Math.ceil(want[i] * P.margin) + 4);
          want[i] = Math.min(want[i], E.maxN);
          tot += want[i];
        }
        const rest = Math.max(1, list.length - ci0),
          tot0 = tot;
        const short = (cap) => {
          const r2 = cap - E.used;
          return tot > Math.max(r2 / rest, 0) && ci0 > 0 && ((E.n || 0) / ci0) * rest > r2;
        };
        E.asked += tot;
        if (E.capE < E.top && (short(E.capE) || E.used + tot > E.capE))
          grow(F, E, Math.ceil(E.used + Math.max(tot, (E.n || 0) / Math.max(1, ci0)) * rest * 1.25));
        const room2 = E.capE - E.used,
          share = Math.max(room2 / rest, 0);
        if (short(E.capE)) {
          const k = share / tot;
          tot = 0;
          for (let i = 0; i < ncl; i++)
            if (want[i]) {
              want[i] = Math.max(Math.min(want[i], 4), Math.floor(want[i] * k));
              tot += want[i];
            }
        }
        E.lost += Math.max(0, tot0 - tot);
        if (E.used + tot > E.capE) {
          E.lost += tot;
          why(F.id, 'table memory full');
          return true;
        }
        const tb = F.tabs.length;
        F.tabs.push({ t: cur.t, a: cur.a, b: cur.b, m: tb, n: tot, x: F.track.at(cur.t) });
        E.n = (E.n || 0) + tot;
        const dir = 2 * F.nc + tb * ncl * 2;
        for (let i = 0; i < ncl; i++) {
          F.inf[dir + 2 * i] = E.used;
          F.inf[dir + 2 * i + 1] = want[i];
          E.used += want[i];
        }
        let ci = 0,
          ch = 0;
        while (ci < ncl) {
          while (ci < ncl && !want[ci]) ci++;
          if (ci >= ncl) break;
          let C0 = E.chunks[ch];
          if (!C0) {
            const sb = scratch((E.rec + E.maxN * E.stride) * 16),
              jb = T(u.byteLength, U.STORAGE | U.COPY_DST, 'spshareJobs');
            const lst = T(E.nj * 16, U.STORAGE | U.COPY_DST, 'spshareList'),
              ub = T(JB, U.UNIFORM | U.COPY_DST, 'spshareJob');
            C0 = E.chunks[ch] = {
              sb,
              jb,
              lst,
              ub,
              g: K.group('gather', [sb, lst, F.tab, ub, null, F.info, E.aux, E.acc]),
              sg: bg(
                g.layout,
                g.r.map((x, k) => (k === 5 ? jb : k === 6 ? sb : x)),
              ),
            };
          }
          ch++;
          let j = 0,
            n = 0;
          for (; ci < ncl; ci++) {
            const C = F.clusters[ci],
              cc = want[ci];
            if (!cc) continue;
            if (n + cc > E.maxN) break;
            let w = word[ci];
            const Mm = w & 255;
            if (Mm > E.stride || Mm < 2) w = (w & ~255) | Math.min(E.stride, Math.max(2, Mm));
            const ent = F.inf[dir + 2 * ci];
            for (let q = 0; q < cc; q += 64, j++) {
              const kk = Math.min(64, cc - q),
                oo = (E.oJobs + 2 * j) * 4,
                h = j * 8;
              u[oo] = C.start + q;
              u[oo + 1] = kk;
              u[oo + 2] = (n + q) * E.stride;
              u[oo + 3] = w;
              f[oo + 4] = sc[ci];
              f[oo + 5] = q;
              f[oo + 6] = 1e9;
              f[oo + 7] = 2e9;
              u[h] = MAGIC[0];
              u[h + 1] = j;
              u[h + 2] = kk;
              u[h + 3] = MAGIC[1];
              u[h + 4] = E.oJobs;
              u[h + 5] = E.rec;
              u[h + 6] = E.stride;
              u[h + 7] = 3;
              gl[4 * j] = C.start + q;
              gl[4 * j + 1] = kk;
              gl[4 * j + 2] = n;
              gl[4 * j + 3] = ent;
            }
            n += cc;
          }
          put(C0.jb, 0, u, 0, j * 8);
          put(C0.jb, E.oJobs * 16, u, E.oJobs * 4, j * 8);
          put(C0.lst, 0, gl, 0, j * 4);
          setJob(F, C0.ub, { table: tb, rec: E.rec, stride: E.stride, g: F.D.kept });
          raw.setG.call(c, 0, d.groups[0]);
          raw.setG.call(c, 3, C0.sg);
          raw.setP.call(c, full);
          raw.go.call(c, j, 1, 1);
          raw.setG.call(c, 0, C0.g);
          raw.setP.call(c, K.gather);
          raw.go.call(c, j, 1, 1);
        }
        return true;
      };
      rep.allocMs = Math.round(now() - t0);
      let cpu = 0;
      const learnOne = (i) => {
        cur = list[i];
        ci0 = i;
        for (const E of per.values()) E.done = false;
        const c0 = now();
        ctx.world.physics?.sync?.(cur.t);
        r.resetHistory();
        const go = () => {
          for (let w = P.warm | 0; w > 0; w--) {
            hold = true;
            r.render(camOf(cur.c), Math.max(cur.a, cur.t - w / 60), 1 / 60, { skipPost: () => {} });
            hold = false;
          }
          r.render(camOf(cur.c), cur.t, 1 / 60, { skipPost: () => {} });
        };
        quietly(go);
        cpu += now() - c0;
      };
      const n0 = list.length;
      for (let i = 0; i < n0; i++) learnOne(i);
      if (extra)
        try {
          const more = await refine(per, extra);
          if (more.length) {
            list.push(...more);
            rep.refined = more.length;
            for (let i = n0; i < list.length; i++) learnOne(i);
          }
        } catch (e) {
          aside('no extra moments: ' + msg(e));
        }
      rep.cpuMs = Math.round(cpu);
      const tEnd = now();
      st.bake = null;
      dev.pushErrorScope('validation');
      let checked;
      try {
        const enc = dev.createCommandEncoder(),
          c = enc.beginComputePass();
        for (const [F, E] of per) {
          rep['baked_' + F.id] = F.tabs.length;
          rep['strands_' + F.id] = Math.round((E.n || 0) / Math.max(1, F.tabs.length));
          if (!F.tabs.length) {
            byFox.delete(F.fox);
            offFor(F.id, 'no frame to learn from');
            continue;
          }
          put(F.info, 8 * F.nc, F.inf, 2 * F.nc, 2 * F.clusters.length * F.tabs.length);
          setJob(F, F.ub);
          raw.setG.call(c, 0, K.group('finish', { 2: F.tab, 3: F.ub, 5: F.info, 7: E.acc }));
          raw.setP.call(c, K.finish);
          raw.go.call(c, Math.ceil(F.nc / 64), 1, 1);
          raw.setG.call(c, 0, F.blendG);
          raw.setP.call(c, K.blend);
          raw.go.call(c, 1, 1, 1);
        }
        c.end();
        dev.queue.submit([enc.finish()]);
      } finally {
        checked = dev.popErrorScope().catch(() => null);
      }
      const bad = await checked;
      if (bad) throw new Error('learning refused: ' + bad.message);
      if (!byFox.size) throw new Error('no frame to learn from');
      await Promise.all(
        [...per].map(async ([F, E]) => {
          if (!F.snow || !(P.defer > 1) || !F.tabs.length) return;
          const bits = new Uint32Array(await read(E.aux, 0, F.words * F.tabs.length * 4));
          F.snowy = F.tabs.map((q) => {
            const a = [];
            for (let w = 0; w < F.words; w++) {
              let v = bits[q.m * F.words + w];
              while (v) {
                const b = 31 - Math.clz32(v & -v);
                a.push(w * 32 + b);
                v &= v - 1;
              }
            }
            return Int32Array.from(a);
          });
        }),
      );
      for (const F of per.keys()) F.tabs.sort((a, b) => a.t - b.t);
      for (const F of per.keys())
        if (F.snowy && F.again && byFox.has(F.fox))
          try {
            let top = 0,
              need = 0,
              leads = 0,
              all = 0,
              sn = 0;
            const Q0 = F.lv[0],
              [r0, r1] = F.room2,
              spare = Math.min(2048, r0 >> 3);
            for (let i = 0; i < F.tabs.length; i++) {
              const a = F.tabs[i],
                b = F.tabs[i + 1],
                A = F.snowy[a.m],
                B = b && b.a === a.a ? F.snowy[b.m] : A.subarray(0, 0);
              all += a.n;
              sn += A.length;
              const both = A.length + B.length;
              if (both <= Math.min(r0, r1)) {
                top = Math.max(top, both);
                continue;
              }
              const U2 = new Int32Array(both);
              let u = 0,
                x = 0,
                y = 0;
              while (x < A.length || y < B.length) {
                const p = x < A.length ? A[x] : Infinity,
                  q = y < B.length ? B[y] : Infinity,
                  s = p < q ? p : q;
                if (p <= q) x++;
                if (q <= p) y++;
                U2[u++] = s;
              }
              top = Math.max(top, u);
              for (const Q of F.lv) {
                let l = 0;
                for (let k = 0; k < u; k++) {
                  const s = U2[k];
                  if (Q.list[Q.slot[s]] === s) l++;
                }
                leads = Math.max(leads, l);
                need = Math.max(need, Q.n + u - l);
              }
            }
            (rep.snowy ||= {})[F.id] = top;
            if (P.snowMax > 0 && +P.defer === 2 && +P.check > 0 && sn > P.snowMax * all) {
              byFox.delete(F.fox);
              offFor(F.id, 'check: most hairs carry snow between learned moments');
              continue;
            }
            const grow = need + spare > F.maxList && need > 0;
            if (grow || leads > r1) {
              alloc(
                F,
                grow ? Math.max(r0, Math.ceil((need - Q0.n) * 1.1) + 2 * spare) : r0,
                Math.max(r1, Math.ceil(leads * 1.1)),
              );
              F.blendG = K.group('blend', { 2: F.tab, 3: F.ub, 4: F.buf, 5: F.info });
              (rep.snowRoom ||= {})[F.id] = F.room2;
            }
          } catch (e) {
            aside('no more room for snowy hairs: ' + msg(e));
          }
      for (const [F, E] of per) {
        const need = Math.ceil((F.nc * 32 + E.used * 8) / 16) * 16;
        if (!F.tabs.length || need > F.tab.size * 0.8) continue;
        const nb = mkBuf(need, U.STORAGE | U.COPY_DST | U.COPY_SRC, 'spshareTab'),
          enc = dev.createCommandEncoder();
        enc.copyBufferToBuffer(F.tab, 0, nb, 0, need);
        dev.queue.submit([enc.finish()]);
        F.tab.destroy();
        F.tab = nb;
        F.blendG = K.group('blend', { 2: F.tab, 3: F.ub, 4: F.buf, 5: F.info });
      }
      for (const [F, E] of per) {
        if (!F.tabs.length || !(E.grown || E.lost)) continue;
        F.cut = E.lost / Math.max(1, E.asked);
        (rep.table ||= {})[F.id] = { mb: Math.round(F.tab.size / 1048576), cut: +F.cut.toFixed(3) };
        if (F.cut > 0.1 && byFox.has(F.fox)) {
          const w = `${F.id}: table memory short, ${Math.round(F.cut * 100)}% of strands unlearned per moment`;
          if (+P.check > 0 && +P.fit > 0) aside(w);
          else why(F.id, w);
        }
      }
      rep.finMs = Math.round(now() - tEnd);
      await dev.queue.onSubmittedWorkDone();
    } finally {
      st.bake = null;
      r.resetHistory();
      r.frameIndex = f0;
      for (const b of tmp) b.destroy();
    }
    rep.bakeMs = Math.round(now() - t0);
    rep.moments = list.map((q) => +q.t.toFixed(2)).sort((a, b) => a - b);
  }
  const pop = (v) => {
    v -= (v >>> 1) & 0x55555555;
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
  };
  async function refine(per, most) {
    const gaps = new Map();
    for (const [F, E] of per) {
      if (!F.snow || F.tabs.length < 2) continue;
      const bits = new Uint32Array(await read(E.aux, 0, F.words * F.tabs.length * 4));
      const sh = F.tabs.map((q) => {
        let c = 0;
        for (let w = 0; w < F.words; w++) c += pop(bits[q.m * F.words + w]);
        return c / Math.max(1, q.n);
      });
      for (let i = 0; i + 1 < F.tabs.length; i++) {
        const a = F.tabs[i],
          b = F.tabs[i + 1];
        if (a.a !== b.a) continue;
        const d = Math.abs(sh[i + 1] - sh[i]),
          hi = Math.max(sh[i], sh[i + 1]),
          lo = Math.min(sh[i], sh[i + 1]);
        if (d < 0.004 || d < 0.3 * hi) continue;
        const key = a.t + ':' + b.t,
          w = d / hi + d * 4 + (lo < 0.002 ? 1 : 0);
        const g = gaps.get(key);
        if (!g || g.w < w) gaps.set(key, { a: a.t, b: b.t, w, rise: sh[i + 1] > sh[i], onset: lo < 0.002 });
      }
    }
    const out = [],
      gap = Math.max(0.1, +P.refineGap || 0.2);
    for (const g of [...gaps.values()].sort((x, y) => y.w - x.w)) {
      const n = Math.min(g.onset ? 4 : 2, Math.floor((g.b - g.a) / gap) - 1, most - out.length);
      for (let k = 1; k <= n; k++) out.push(TL.make(g.a + ((g.b - g.a) * k) / (n + 1)));
      if (out.length >= most) break;
    }
    return out.sort((x, y) => x.t - y.t);
  }
  const read = async (buf, off, size) => {
    const b = mkBuf(size, GPUBufferUsage.MAP_READ | U.COPY_DST, 'spshareRead'),
      enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(buf, off, b, 0, size);
    dev.queue.submit([enc.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const d = b.getMappedRange().slice(0);
    b.unmap();
    b.destroy();
    return d;
  };
  async function trial(foxes = st.foxes) {
    dev.pushErrorScope('validation');
    let checked;
    try {
      const enc = dev.createCommandEncoder(),
        c = enc.beginComputePass();
      for (const F of foxes) {
        const G = groupFor(F, W.groups.get(F.fox.groups[3]));
        F.fox.groups.forEach((q, i) => {
          if (q) raw.setG.call(c, i, q);
        });
        raw.setG.call(c, 3, G.lead);
        raw.setP.call(c, F.full ? F.full.pipe : F.of);
        raw.go.call(c, 0, 1, 1);
        if (G.again) {
          raw.setG.call(c, 3, G.again);
          raw.go.call(c, 0, 1, 1);
        }
        raw.setG.call(c, 3, G.lite);
        raw.setP.call(c, F.k.pipe);
        raw.go.call(c, 0, 1, 1);
      }
      c.end();
      dev.queue.submit([enc.finish()]);
    } finally {
      checked = dev.popErrorScope().catch(() => null);
    }
    const bad = await checked;
    if (bad) throw new Error('kernels refused: ' + bad.message);
  }
  async function check(when, mid = null, hold = null, batch = null) {
    const t0 = now(),
      f0 = r.frameIndex,
      tmp = batch ? batch.tmp : [],
      got = new Map();
    const T = (size, usage, l) => {
      const b = mkBuf(size, usage, l);
      tmp.push(b);
      return b;
    };
    const seen = (F, t) => F.tabs.find((q) => q.t === t)?.n || 0;
    const left = new Set(st.foxes.filter((F) => F.D.A.plain && !F.D.A.flagged && (!mid || mid.has(F))));
    if (!batch) dev.pushErrorScope('validation');
    let checked,
      err = null;
    try {
      st.test = (c, F, g, x, d, full) => {
        if (!left.has(F) || got.has(F) || !full || g.off || x > F.jobs.n) return true;
        const S2 = batch
          ? (F.cut > 0.05 ? deep : spread)(F.ju, x, +P.fitS || 12000)
          : sample(F.ju, x, mid ? 12000 : 24000);
        if (!S2) return true;
        const ju0 = F.ju,
          jf0 = F.jf,
          n0 = F.jobs.n;
        const img = new Uint32Array(S2.jobs);
        F.ju = img;
        F.jf = new Float32Array(img.buffer);
        F.jobs.n = S2.n;
        try {
          const kl = (F.kl = pickTables(F, r.cur)),
            n = frame(F, g, S2.n);
          if (n < 0) {
            got.set(F, { skip: 'jobs' });
            return true;
          }
          const size = (F.hu[11] + F.lv[0].n * F.maxM) * 16,
            bytes = S2.pts * 32;
          const jb = T(img.byteLength, U.STORAGE | U.COPY_DST, 'spshareCheckJobs');
          put(jb, 0, img);
          const A = T(bytes, U.STORAGE | U.COPY_SRC, 'spshareCheckA');
          let B = batch?.scratch.get(F);
          if (!B || B.size < size) {
            B = T(batch ? size + 4 * 1048576 : size, U.STORAGE | U.COPY_SRC, 'spshareCheckB');
            batch?.scratch.set(F, B);
          }
          raw.setG.call(c, 0, d.groups[0]);
          raw.setG.call(
            c,
            3,
            bg(
              g.layout,
              g.r.map((q, k) => (k === 5 ? jb : k === 6 ? A : q)),
            ),
          );
          raw.setP.call(c, (st.ref && d.pipe) || full);
          raw.go.call(c, S2.n, 1, 1);
          const g2 = { r: g.r.map((q, k) => (k === 6 ? { buffer: B } : q)), layout: g.layout, off: 0 };
          serve(c, F, groupFor(F, g2), S2.n, d, full, kl, n);
          F.groups.delete(g2);
          got.set(F, { A, B, bytes, jobs: img, n: S2.n, mask: F.mask.slice(0, S2.n * 4) });
        } finally {
          F.ju = ju0;
          F.jf = jf0;
          F.jobs.n = n0;
          F.key = '';
        }
        return true;
      };
      for (let round = 0; round < 3 && left.size; round++) {
        let best = null,
          bs = 0;
        for (const F of left)
          for (const q of F.tabs) {
            let s = 0;
            for (const G of left) s += Math.min(seen(G, q.t), 60000);
            if (s > bs) {
              bs = s;
              best = q.t;
            }
          }
        if (when !== undefined) {
          if (round) break;
          best = when;
        }
        if (best === null) break;
        ctx.world.physics?.sync?.(best);
        r.resetHistory();
        const cam = TL.cam(best),
          go = () =>
            r.render(
              {
                position: cam.position,
                target: cam.target,
                fovY: (cam.fovY * Math.PI) / 180,
                up: cam.up,
                filmFocus: cam.focusDist,
                shotId: cam.shotId,
                filmStop: cam.fStop,
              },
              best,
              1 / 60,
              { skipPost: () => {} },
            );
        quietly(go);
        for (const F of got.keys()) left.delete(F);
        for (const F of left) if (seen(F, best)) left.delete(F);
      }
    } catch (e) {
      err = e;
    } finally {
      st.test = null;
      r.resetHistory();
      r.frameIndex = f0;
      if (!batch) checked = dev.popErrorScope().catch(() => null);
    }
    if (batch) {
      if (err) throw err;
      const enc = dev.createCommandEncoder();
      for (const q of got.values())
        if (!q.skip) {
          const K2 = T(q.bytes, U.COPY_SRC | U.COPY_DST, 'spshareCheckK');
          enc.copyBufferToBuffer(q.B, 0, K2, 0, q.bytes);
          q.B = K2;
        }
      dev.queue.submit([enc.finish()]);
      return got;
    }
    try {
      const bad = await checked;
      if (err || bad) {
        aside('check not run: ' + msg(err || bad.message));
        return;
      }
      const out = mid ? {} : (rep.check = {});
      await Promise.all(
        [...got].map(async ([F, q]) => {
          if (q.skip) {
            out[F.id] = q.skip;
            return;
          }
          const [A, B] = await Promise.all([read(q.A, 0, q.bytes), read(q.B, 0, q.bytes)]);
          const c = sieve(F, q, A, B, when, mid, hold);
          out[F.id] = c || 'unread';
        }),
      );
      if (mid) return out;
    } catch (e) {
      aside('check not run: ' + msg(e));
    } finally {
      for (const b of tmp) b.destroy();
    }
    if (!mid) rep.checkMs = Math.round(now() - t0);
  }
  function sieve(F, q, A, B, when, mid, hold, fit) {
    const c = compare(A, B, q.jobs, q.n, (j, i) => (q.mask[4 * j + (i >> 5)] >>> (i & 31)) & 1);
    if (st.dev) st.dev.last = { A, B, jobs: q.jobs, n: q.n, mask: q.mask };
    if (mid)
      ((rep.fit ||= {})[F.id] ||= []).push(
        c ? [+when.toFixed(2), c.gain, c.err, c.far, c.hue, c.patch, c.worst, c.half, c.tint] : null,
      );
    let v = P.keep ? '' : verdict(c, +P.check);
    if (v && hold && (F.k?.folded || /moved|widths|leaders|invalid/.test(v))) {
      hold.set(F, v);
      return c;
    }
    if (v && fit && /brightness|light/.test(v)) v += ' between learned moments';
    if (v && byFox.has(F.fox)) {
      byFox.delete(F.fox);
      offFor(F.id, 'check: ' + v);
    }
    return c;
  }
  function fitMoments(want) {
    const gaps = new Map(),
      cuts = new Map();
    const add = (M, t, w, a, F, kind) => {
      const k = Math.round(t * 1000),
        g = M.get(k) || { t, w: 0, a, kind, F: new Set(), snow: 0, side: 0 };
      g.w += w;
      g.F.add(F);
      M.set(k, g);
      return g;
    };
    for (const F of st.foxes) {
      if (!F.D.A.plain || F.D.A.flagged) continue;
      let top = 1;
      for (const q of F.tabs) top = Math.max(top, q.n);
      const big = (n) => n >= 0.3 * top && n >= 3000;
      const sn = (q) => (F.snowy ? F.snowy[q.m].length / Math.max(1, q.n) : 0);
      for (let i = 0; i < F.tabs.length; i++) {
        const a = F.tabs[i],
          b = F.tabs[i + 1];
        if ((!i || F.tabs[i - 1].a !== a.a) && big(a.n) && a.b - a.a > 0.2) {
          let t = a.a + Math.min(0.05, (a.b - a.a) / 4);
          if (Math.abs(a.t - t) < 0.08) t = b && b.a === a.a ? (a.t + b.t) / 2 : a.t + Math.min(0.3, (a.b - a.t) / 2);
          add(
            cuts,
            t,
            (Math.abs(a.x - F.track.at(t)) + 0.2) * (a.n / top) * Math.sqrt(Math.min(a.b - a.a, 6)),
            a.a,
            F,
            'cut',
          );
        }
        if (!b || a.a !== b.a || b.t - a.t < 0.1) continue;
        const n = Math.min(a.n, b.n);
        if (!big(n)) continue;
        const t = (a.t + b.t) / 2,
          size = Math.sqrt(n / top),
          ds = Math.abs(sn(a) - sn(b));
        const rate = (b.x - a.x) / Math.max(0.15, b.t - a.t);
        const g = add(
          gaps,
          t,
          (rate + 0.3 * (b.x - a.x) + 8 * ds + 3 * Math.max(sn(a), sn(b))) * size + 1e-6,
          a.a,
          F,
          'gap',
        );
        g.side = Math.max(g.side, (TL.sideAt?.(t) || 0) * size);
        g.snow = Math.max(g.snow, ds * size);
      }
    }
    for (const [k, g] of cuts) {
      const h = gaps.get(k);
      if (h) {
        h.kind = 'cut';
        h.cut = g.w;
        for (const F of g.F) h.F.add(F);
        cuts.set(k, h);
      } else g.cut = g.w;
    }
    const L = [...gaps.values()].sort((x, y) => y.w - x.w),
      C = [...cuts.values()].sort((x, y) => y.cut - x.cut),
      picks = [];
    const ts = L.map((g) => g.t),
      span = ts.length ? Math.max(...ts) - Math.min(...ts) : 0,
      apart = span / (2 * want);
    const put = (g, kind) => {
      if (!g || picks.length >= want || picks.includes(g)) return false;
      if (kind) g.kind = kind;
      picks.push(g);
      return true;
    };
    const free = (g, d = apart) => !picks.includes(g) && picks.every((p) => Math.abs(p.t - g.t) > d);
    const nCut = want >= 3 ? Math.min(C.length, 1) : 0,
      nSide = want >= 4 ? 1 : 0;
    const snowy = want >= 5 ? L.filter((g) => g.snow > 0.002).sort((x, y) => y.snow - x.snow) : [];
    const nSnow = snowy.length ? (want >= 10 ? 2 : 1) : 0;
    for (const g of snowy.slice(0, 12)) if (picks.length < nSnow && free(g, Math.min(apart, 0.2))) put(g, 'snow');
    if (nSide) put(L.filter((q) => q.side > 0 && free(q)).sort((x, y) => y.side - x.side)[0], 'side');
    let nc = 0;
    for (const g of C) if (nc < nCut && free(g, Math.min(apart, 0.3)) && put(g)) nc++;
    const by = L.slice().sort((x, y) => x.t - y.t),
      middling = (S) => (S.length ? S.slice().sort((x, y) => y.w - x.w)[S.length >> 2] : null);
    const shots = [...new Set(L.map((g) => g.a))].filter((a) => !picks.some((p) => p.a === a));
    if (shots.length <= want - picks.length) for (const a of shots) put(middling(L.filter((g) => g.a === a)));
    const rest = want - picks.length;
    for (let i = 0; i < rest; i++) {
      const S = by.slice(Math.floor((i * by.length) / rest), Math.floor(((i + 1) * by.length) / rest));
      put(middling(S.filter((g) => free(g, apart * 0.6))));
    }
    for (const d of [apart, apart * 0.4, 0]) for (const g of L) if (free(g, d)) put(g);
    return picks.sort((x, y) => x.t - y.t);
  }
  async function checkFit() {
    const t0 = now(),
      want = Math.min(24, P.fitN | 0);
    if (!(want > 0) || !(+P.fit > 0)) return;
    const seen = new Map(),
      batch = { tmp: [], scratch: new Map() },
      frames = [];
    let checked = null,
      err = null;
    try {
      dev.pushErrorScope('validation');
      try {
        for (const g of fitMoments(want)) {
          const S = new Set([...g.F].filter((F) => byFox.has(F.fox)));
          if (!S.size) continue;
          frames.push({ g, S, got: await check(g.t, S, null, batch) });
        }
      } catch (e) {
        err = e;
      } finally {
        checked = dev.popErrorScope().catch(() => null);
      }
      const bad = await checked;
      if (err || bad) {
        aside('check not run: ' + msg(err || bad.message));
        return;
      }
      const all = [];
      let size = 0;
      for (const fr of frames)
        for (const [F, q] of fr.got)
          if (!q.skip) {
            all.push({ fr, F, q, at: size });
            size += 2 * q.bytes;
          }
      if (!size) return;
      const rb = mkBuf(size, GPUBufferUsage.MAP_READ | U.COPY_DST, 'spshareRead');
      batch.tmp.push(rb);
      const enc = dev.createCommandEncoder();
      for (const { q, at: o } of all) {
        enc.copyBufferToBuffer(q.A, 0, rb, o, q.bytes);
        enc.copyBufferToBuffer(q.B, 0, rb, o + q.bytes, q.bytes);
      }
      dev.queue.submit([enc.finish()]);
      await rb.mapAsync(GPUMapMode.READ);
      const D = rb.getMappedRange();
      for (const { fr, F, q, at: o } of all) {
        if (!byFox.has(F.fox)) continue;
        const c = sieve(F, q, D.slice(o, o + q.bytes), D.slice(o + q.bytes, o + 2 * q.bytes), fr.g.t, fr.S, null, true);
        if (c) (seen.get(F) || seen.set(F, []).get(F)).push(c);
      }
      rb.unmap();
    } finally {
      for (const b of batch.tmp) b.destroy();
    }
    for (const [F, L] of seen) {
      if (!byFox.has(F.fox)) continue;
      const lim = +P.fit * +P.check,
        v = misfits(L, lim),
        r2 = (x) => +x.toFixed(2);
      (rep.strain ||= {})[F.id] = [r2(strain(usual(L), lim).s), r2(Math.max(...L.map((c) => strain(c, lim).s)))];
      if (v) {
        byFox.delete(F.fox);
        offFor(F.id, 'check: ' + v + (F.cut > 0.05 ? ' (table memory short)' : ''));
      }
    }
    rep.fitMs = Math.round(now() - t0);
  }
  async function reprove(job) {
    try {
      await job;
    } catch {
      return;
    }
    let again = false;
    for (const F of st.foxes) {
      if (!byFox.has(F.fox)) continue;
      if (F.fox.unfit) {
        byFox.delete(F.fox);
        offFor(F.id, 'spkernel: ' + F.fox.unfit);
        continue;
      }
      if (F.fox.pipe === F.was) continue;
      again = true;
      F.full = null;
      F.of = null;
      await F.job;
      if (F.k?.folded)
        try {
          F.k = await light(F.fox);
          F.groups.clear();
          Object.assign(rep['build_' + F.id], { kb: F.k.kb, folded: F.k.folded || 0 });
        } catch {}
      if (holds(F.fox.pipe, F.fox.code) && agrees(F, F.fox.pipe)) {
        F.of = F.fox.pipe;
        continue;
      }
      try {
        F.full = await ownFull(F.fox, F.D.over);
      } catch (e) {
        byFox.delete(F.fox);
        offFor(F.id, e);
      }
    }
    st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
    if (!byFox.size) throw new Error(Object.values(rep.failed || {})[0] || 'no fox built');
    if (again) {
      rep.reproved = 1;
      await bake();
    }
  }
  let loading = null;
  st.load = () =>
    (loading ||= (async () => {
      const t0 = now();
      try {
        if (st.dead) return;
        if (!K0.isReady) throw new Error('spkernel not ready');
        const proving =
          typeof K0.prove === 'function' && +P.check > 0 ? Promise.resolve(K0.prove()).catch(() => {}) : null;
        if (proving) proving.then(unhook);
        else unhook();
        if (!grouped.size && K0.foxes) await Promise.all((K0.foxes() || []).map(build));
        for (const F of grouped.values()) if (F.job) st.foxes.push(F);
        if (!st.foxes.length) throw new Error('no fox built');
        await Promise.all(
          st.foxes.map(async (F) => {
            F.was = F.fox.pipe;
            if (holds(F.fox.pipe, F.fox.code) && agrees(F, F.fox.pipe)) {
              F.of = F.fox.pipe;
              return;
            }
            try {
              F.full = await ownFull(F.fox, F.D.over);
              if (P.reuse > 0) why(F.id, 'leader kernel of its own' + (refused[F.id] ? ': ' + refused[F.id] : ''));
            } catch (e) {
              F.job = null;
              offFor(F.id, e);
            }
          }),
        );
        st.foxes = st.foxes.filter((F) => F.job);
        if (!st.foxes.length) throw new Error('no fox built');
        if (K0.compiling) await Promise.resolve(K0.compiling).catch(() => {});
        for (const fox of K0.foxes?.() || [])
          if (fox?.inst?.packed?.clusters?.length && !st.foxes.some((F) => F.fox === fox) && !rep.failed?.[fox.id])
            offFor(fox.id, 'not built');
        for (const F of st.foxes)
          try {
            alloc(F);
            byFox.set(F.fox, F);
          } catch (e) {
            offFor(F.id, e);
          }
        st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
        if (!byFox.size) throw new Error('no fox built');
        await bake();
        if (proving) await reprove(proving);
        await Promise.all(st.foxes.map((F) => F.job));
        for (const F of st.foxes) if (!F.k) byFox.delete(F.fox);
        st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
        if (!byFox.size) throw new Error('no fox built');
        try {
          await trial();
        } catch (e0) {
          let e = e0;
          const fl = st.foxes.filter((F) => F.k.folded);
          if (fl.length) {
            for (const F of fl)
              try {
                F.k = await light(F.fox, true);
                F.groups.clear();
                rep['build_' + F.id].folded = 0;
                aside(`${F.id}: plain light kernel (refused)`);
              } catch {}
            try {
              await trial();
              e = null;
            } catch (e2) {
              e = e2;
            }
          }
          if (e && st.foxes.length < 2) throw e;
          if (e) {
            for (const F of st.foxes)
              try {
                await trial([F]);
              } catch (e2) {
                byFox.delete(F.fox);
                offFor(F.id, e2);
              }
            st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
            if (!byFox.size) throw e;
          }
        }
        if (+P.check > 0) {
          const hold = P.mend > 0 ? new Map() : null;
          await check(undefined, null, hold);
          const unkeep = async (L, w) => {
            let any = false;
            for (const F of L)
              if (F.D.kept)
                try {
                  P.keepGain = 0;
                  derived.clear();
                  const k = await light(F.fox);
                  F.k = k;
                  F.D = k.D;
                  F.groups.clear();
                  byFox.set(F.fox, F);
                  hold?.delete(F);
                  if (rep.failed) {
                    delete rep.failed[F.id];
                    if (!Object.keys(rep.failed).length) delete rep.failed;
                  }
                  Object.assign(rep['build_' + F.id], { kb: k.kb, cut: k.D.cut, folded: k.folded || 0, kept: 0 });
                  rep.unkept = String(w).slice(0, 80);
                  any = true;
                } catch (e) {
                  byFox.delete(F);
                  offFor(F.id, e);
                }
            if (any) {
              st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
              delete rep.fit;
              delete rep.strain;
              await trial();
              await bake();
              await check();
            }
            return any;
          };
          if (hold?.size) await unkeep([...hold.keys()], [...hold.values()][0]);
          if (hold?.size && [...hold.keys()].some((F) => F.k.folded)) {
            for (const F of [...hold.keys()])
              if (F.k.folded)
                try {
                  F.k = await light(F.fox, true);
                  F.groups.clear();
                  rep['build_' + F.id].folded = 0;
                  aside(`${F.id}: plain light kernel (${hold.get(F)})`);
                } catch {}
            hold.clear();
            await trial();
            await check(undefined, null, hold);
          }
          if (hold?.size) {
            const t1 = now(),
              left = new Map(hold),
              was = new Map();
            for (const F of left.keys()) {
              was.set(F, F.full);
              F.next = 0;
            }
            for (let round = 0; round < 3 && left.size; round++) {
              const again = new Set();
              await Promise.all(
                [...left.keys()].map(async (F) => {
                  const q = await plainer(F, F.next);
                  if (q) {
                    F.full = q;
                    F.next = q.k + 1;
                    again.add(F);
                  }
                }),
              );
              if (!again.size) break;
              for (const F of again) {
                let best = F.tabs[0];
                for (const q of F.tabs) if (q.n > best.n) best = q;
                st.ref = !!F.fox.proved;
                let got;
                try {
                  got = await check(best.t, new Set([F]), new Map());
                } finally {
                  st.ref = false;
                }
                const c = got?.[F.id];
                if (c && typeof c === 'object' && !verdict(c, +P.check)) {
                  left.delete(F);
                  (rep.mended ||= {})[F.id] = hold.get(F);
                  aside(`${F.id}: plainer leader kernel (${hold.get(F)})`);
                }
              }
            }
            for (const [F, v] of left) {
              F.full = was.get(F);
              byFox.delete(F.fox);
              offFor(F.id, 'check: ' + v);
            }
            delete rep.fit;
            st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
            if (rep.mended && st.foxes.length) {
              await trial();
              await bake();
              await check();
            }
            rep.mendMs = Math.round(now() - t1);
          }
          st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
          try {
            await checkFit();
          } catch (e) {
            aside('fit not checked: ' + msg(e));
          }
          {
            const lost = st.foxes.filter((F) => !byFox.has(F.fox) && F.D.kept);
            if (lost.length && (await unkeep(lost, rep.failed?.[lost[0].id])))
              try {
                await checkFit();
              } catch (e) {
                aside('fit not checked: ' + msg(e));
              }
          }
          st.foxes = st.foxes.filter((F) => byFox.has(F.fox));
          if (!byFox.size)
            throw new Error(Object.values(rep.failed || {}).find((v) => v.startsWith('check')) || 'check failed');
        }
        for (const F of st.foxes) {
          if (!F.snow && F.D.A.priv.has('gSnow')) note(F.id + ': snow handling off');
          const D = F.k.D || F.D;
          if (D.heavy) note(`${F.id}: every hair still computes ${D.heavy}`);
          if (D.lost) note(`${F.id}: layer ${D.lost} left in the shared light`);
        }
        st.ready = true;
      } catch (e) {
        fail(e);
      } finally {
        unhook();
        W.groom?.stop?.();
        W.cap.clear();
        W.maybe?.clear();
        derived.clear();
        ahead.clear();
        sharedL.clear();
        if (st.dead) {
          st.leave();
          W.on = false;
        }
      }
      rep.loadMs = Math.round(now() - t0);
      console.log('[spshare]', JSON.stringify(rep));
    })());
  if (P.dev)
    st.dev = {
      compile: (code, F) =>
        compile(code, r.pipelineLayout([W.lights.get(F.fox.groups[2]).layout, F.k.L3]), 'spshareAlt', F.D.A.main.name),
      check,
      checkFit,
      fitMoments,
      bake,
      read,
      mkBuf,
      bg,
    };
  st.stop = (e, quiet) => {
    if (quiet && !st.dead) {
      st.ready = false;
      st.dead = true;
      rep.off = msg(e);
    }
    if (!st.dead) fail(e);
    W.groom?.stop?.();
    W.cap.clear();
    W.on = false;
    st.leave();
  };
  return st;
}
