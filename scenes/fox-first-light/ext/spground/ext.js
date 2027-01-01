import { tap, pipes } from './tap.js';
import { optional as opt } from './spkeep.js';
import { blank, fns, prune, layout, binding } from './wgsl.js';
import { Src, regions, idles, tidy, tidyTracks, tightMark, knobAt } from './xform.js';
import { landMask, cpuMask } from './mask.js';

const st = { on: true, live: true, info: {}, n: null };

const TWIN = [null, /^scuffleFill\d*$/, /^scuffleOpen$/];
const NAME = {
  lt: 'wood light',
  pool: 'sun pool',
  flc: 'crater light',
  flmt: 'matte snow',
  tracks: 'tracks off',
  land: 'land gain',
  debug: 'debug view',
};
const fresh = () => ({ served: 0, total: 0, held: 0, heldBy: {}, odd: 0, why: [], oddWhy: '', note: '' });

function health() {
  const I = st.info,
    N = st.n || fresh(),
    why = [...N.why],
    note = N.note ? { note: N.note } : {};
  if (I.off) return { state: 'off', served: N.served, total: N.total, why: [I.off, ...why] };
  if (I.failed) why.push('failed to build: ' + I.failed.trim());
  if (N.odd) why.push(N.oddWhy);
  if (N.held && (!N.served || (N.total >= 8 && N.held > N.total * 0.2))) {
    const by = Object.keys(N.heldBy)
      .sort((a, b) => N.heldBy[b] - N.heldBy[a])
      .slice(0, 2)
      .map((k) => NAME[k] || k)
      .join(', ');
    why.push(`${by} differs in ${Math.round((100 * N.held) / N.total)}% of frames`);
  }
  if (!N.served)
    return {
      state: 'off',
      served: 0,
      total: N.total,
      why: why.length ? why : [N.total ? 'never drew' : 'no frame drawn yet'],
      ...note,
    };
  return { state: why.length ? 'partial' : 'on', served: N.served, total: N.total, why, ...note };
}
const fail = (m) => {
  throw new Error(m);
};

export const ext = {
  name: 'spground',
  order: 3000,
  knobs: { k: 1 },
  async early(ctx, api) {
    const o = ctx.options?.spground;
    Object.assign(st, { on: o !== false, live: true, info: {}, n: fresh(), o: o && typeof o === 'object' ? o : {} });
    tap.late = null;
    tap.pipes.length = 0;
    tap.list.length = 0;
    Object.assign(api.params, { tight: 1, spec: 1 });
    if (st.on) tap.on = true;
  },
  async create(ctx, api) {
    tap.on = false;
    ctx.world.spground = st.info;
    st.info.health = health;
    if (!st.on) {
      st.info.off = 'switched off at mount';
      return null;
    }
    const t0 = performance.now();
    try {
      await setup(ctx, api);
    } catch (e) {
      st.info.off = String(e?.message || e);
      console.warn('[spground] off:', e?.stack || e);
    }
    if (st.info.off) tap.late = null;
    tap.pipes.length = 0;
    tap.list.length = 0;
    st.info.ms = Math.round(performance.now() - t0);
    console.log('[spground]', JSON.stringify(st.info));
    return null;
  },
  off(v) {
    st.live = !!v;
  },
};

async function laterTune(ctx) {
  const [look, core, film] = await Promise.all([
    opt('../../world/look.js'),
    opt('../core.js'),
    opt('../../film/core/host.js'),
  ]);
  const o = {};
  const u = (x) => {
    try {
      return (film?.unclaimed ? film.unclaimed(x) : x) || {};
    } catch {
      return x || {};
    }
  };
  for (const f of [
    () => u(look?.LOOK?.tune),
    () => u(core?.exTune?.()),
    () => film?.slotTune?.(),
    () => ctx.options?.tune,
  ])
    try {
      Object.assign(o, f() || {});
    } catch {}
  return o;
}

async function setup(ctx, api) {
  const r = ctx.renderer,
    dev = r.device,
    W = ctx.world,
    K = api.params,
    info = st.info,
    O = st.o;
  const split = W.terrain?.snowSplit,
    mod = r.modules?.find((m) => m.name === 'terrain' && m.drawOpaque && m.update);
  if (!split || !mod || typeof split.draw !== 'function' || typeof split.order !== 'function') fail('no split snow');
  if (!ArrayBuffer.isView(r.frameData)) fail('no frame data');
  const all = pipes(),
    find = (l) => all.find((e) => e.d.label === l);
  let M = find('snowMark'),
    Fi = find('snowFill'),
    Op = find('snowOpen');
  if (!M || !Fi || !Op) {
    const mk = all.find((e) => e.d.fragment.entryPoint === 'fsMark'),
      kin = mk
        ? all.filter((e) => e.d.vertex?.module === mk.d.vertex?.module && e !== mk && e.d.fragment.entryPoint === 'fs')
        : [];
    M = mk;
    Fi = kin.find((e) => e.d.depthStencil?.depthCompare === 'equal');
    Op = kin.find((e) => e.d.depthStencil?.depthCompare !== 'equal' && e.d.fragment.module !== mk.d.fragment.module);
  }
  if (!M || !Fi || !Op) fail('no split pipelines');
  if (
    M.d.vertex.module !== Fi.d.vertex.module ||
    Op.d.vertex.module !== Fi.d.vertex.module ||
    Fi.d.depthStencil?.depthCompare !== 'equal'
  )
    fail('unknown split');
  const FS = Fi.d.fragment.entryPoint || 'fs',
    FO = Op.d.fragment.entryPoint || 'fs',
    FM = M.d.fragment.entryPoint || 'fsMark';
  const full = blank(tap.code.get(Fi.d.fragment.module).code),
    lean = blank(tap.code.get(Op.d.fragment.module).code);
  const F0 = fns(full);
  if (!F0.has('shade') || !F0.has(FS) || !fns(lean).has(FO)) fail('unknown shader shape');
  const fb = binding(full, 'frame'),
    FL = fb && layout(full, fb.ty);
  const nb = binding(full, 'nodes'),
    nt = nb && /^array<(\w+)>$/.exec(nb.ty)?.[1],
    NL = nt && layout(full, nt);
  const first = NL && Object.entries(NL.at)[0];
  if (!NL || !(NL.size >= 4) || !first || first[1].n !== 4 || !new RegExp(`\\.${first[0]}\\.xy\\b`).test(full))
    fail('unknown node layout');
  const S = NL.size;
  const at = (n) => (FL?.at[n] ? FL.at[n].o : -1);
  const EX0 = at('ex'),
    EXD = at('exd');
  if (EX0 < 0 || EXD < 0 || EXD > r.frameData.length) fail('unknown frame layout');
  const room = (i) => i >= 0 && i < r.frameData.length;
  const make = (d) => tap.make.call(dev, d);
  const known = new Set(),
    vm = Fi.d.vertex.module;
  const learn = (d) => {
    if (d.label && d.vertex?.module === vm && !/^spg/.test(d.label)) known.add(d.label);
  };
  for (const e of all) learn(e.d);
  tap.late = learn;
  const fits = (p, slot) => {
    const l = p?.label;
    return known.has(l) || (!!TWIN[slot] && TWIN[slot].test(l || ''));
  };
  const H = st.n;
  const [cast, C, LAY, later] = await Promise.all([
    W.cast?.story ? null : opt('../cast/story.js'),
    opt('../../engine/compile.js'),
    opt('../../world/layout.js'),
    laterTune(ctx),
  ]);
  const story = W.cast?.story || cast?.STORY;
  const until = () => {
    const s = W.cast?.story || story,
      P = s?.pursuit || s?.pursuitSeq;
    if (P?.snow === 'host') return Infinity;
    const Q = globalThis.__pursuit,
      a = Q && Q.on !== false && Number.isFinite(Q.start) ? Q.start : Infinity;
    return Math.min(a, P && Number.isFinite(P.t0) ? P.t0 : Infinity) - 1e-3;
  };
  const T = W.tunables || {},
    given = ctx.options?.tune || {};
  const LS = W.light?.state,
    wide = LS?.wide;
  const knob = (g, k) => {
    const key = `${g}.${k}`;
    if (g === 'light' && !Number.isFinite(given[key])) {
      const v = ctx.options?.light?.k?.[k] ?? LS?.layK?.[k];
      if (Number.isFinite(v)) return v;
    }
    return later[key] ?? T[g]?.[k];
  };
  const held = (k) => {
    const c = W.crumble,
      w = Math.min(1, Math.max(0, +knob('crumble', 'k') || 0)),
      own = knob('light', k);
    if (
      !c?.holds?.includes?.(k) ||
      !w ||
      Number.isFinite(given[`light.${k}`]) ||
      Number.isFinite(ctx.options?.light?.k?.[k])
    )
      return own;
    return w >= 1 ? +knob('crumble', k) || 0 : own;
  };
  const good = (c) => c && c.t1 > c.t0;
  const span =
    ctx.options?.fullClock && LAY?.DURATION
      ? { t0: 0, t1: LAY.DURATION }
      : good(W.film?.cut)
        ? W.film.cut
        : good(LAY?.CUT)
          ? LAY.CUT
          : good(story?.cut)
            ? story.cut
            : { t0: 0, t1: story?.duration || LAY?.DURATION || 30 };
  const t0 = span.t0,
    t1 = Math.max(t0 + 0.1, Math.min(until(), span.t1));
  const pooled =
    wide && wide.t1 > wide.t0 && !(knob('light', 'pool') <= 0)
      ? Math.max(0, Math.min(t1, wide.t1) - Math.max(t0, wide.t0)) / (t1 - t0)
      : 0;
  const guess = {
    lt: r.settings?.params3?.[3] ?? 0,
    flc: held('crater'),
    flmt: held('matte'),
    pool: LS && 'wide' in LS ? (pooled > 0.3 ? 1 : 0) : 1,
  };
  const minor = [],
    major = [];
  const keep = [].concat(O.keep || []);
  const I = idles(full, minor).filter(
    (q) => guess[q.name] !== undefined && !(guess[q.name] > 0) && !keep.includes(q.name),
  );
  for (const q of I) q.at = q.g.frame ? (at(q.g.frame) < 0 ? -1 : at(q.g.frame) + q.g.c) : EXD + q.g.row * 4 + q.g.c;
  for (let i = I.length - 1; i >= 0; i--)
    if (!room(I[i].at) || (I[i].g.frame && (I[i].g.frame !== 'params3' || I[i].g.c !== 3))) {
      minor.push(I[i].name);
      I.splice(i, 1);
    }
  const planned = I.some((q) => q.name === 'pool') && pooled > 0 ? wide : null;
  const tk = knobAt(full, 'tracks_k'),
    tracksOn = tk >= 0 && knob('tracks', 'k') > 0;
  const tb = binding(full, 'TP'),
    TL = tb && layout(full, tb.ty),
    dbg = TL?.at.deform2 ? TL.at.deform2.o + 2 : -1;
  const debug = dbg >= 0 && ArrayBuffer.isView(W.snow?.tp) && W.snow.tp.length > dbg;
  const R = regions(full, major),
    RL = regions(lean),
    reg = (n) => R.find((q) => q.name === n);
  let zr = tracksOn && !keep.includes('zone') ? reg('zone') : null,
    lr = keep.includes('land') ? null : reg('land');
  const same = (n) => {
    const a = reg(n),
      b = RL.find((q) => q.name === n);
    return !b || JSON.stringify([a.discs, a.land]) === JSON.stringify([b.discs, b.land]);
  };
  if (zr && (!same('zone') || zr.discs.some((d) => !room(EXD + d.row * 4 + 3)))) {
    zr = null;
    major.push('zone');
  }
  if (lr && !same('land')) lr = null;
  let land = null;
  const log = [];
  if (lr) {
    try {
      land = W.terrain.filmSnow ? cpuMask(W.film?.ground, lr.land) : null;
    } catch {
      land = null;
    }
    if (!land) {
      const L2 = tap.pl.get(Fi.d.layout)?.[2],
        g = L2 && tap.list.find((g) => g.layout === L2);
      if (g)
        try {
          land = await landMask(dev, make, g, lr.land);
        } catch (e) {
          console.warn('[spground] mask', e?.message || e);
        }
    }
    if (land) info.cover = land.cells;
    else {
      lr = null;
      minor.push('land');
    }
  }
  const waits = [],
    tc = performance.now();
  const pipe = (label, code, desc, fs) => {
    const slot = { p: null };
    const bad = (e) => {
      info.failed = (info.failed || '') + label + ' ';
      console.warn('[spground] ' + label + ': ' + String(e?.message || e).slice(0, 300));
    };
    try {
      let m, pr;
      dev.pushErrorScope?.('validation');
      try {
        m = make({ code: prune(code, [fs]), label });
        pr = GPUDevice.prototype.createRenderPipelineAsync.call(dev, {
          ...desc,
          label,
          fragment: { ...desc.fragment, module: m, entryPoint: fs },
        });
      } finally {
        dev.popErrorScope?.()?.catch?.(() => {});
      }
      waits.push(
        pr.then((p) => {
          slot.p = p;
        }, bad),
      );
    } catch (e) {
      bad(e);
    }
    return slot;
  };
  const build = (label, src, regs, desc, strip, fs) => {
    const X = new Src(src, log);
    tidy(X, debug);
    if (tracksOn) tidyTracks(X);
    for (const q of idles(src)) {
      const i = I.find((i) => i.name === q.name);
      if (i && i.g.row === q.g.row && i.g.frame === q.g.frame && i.g.c === q.g.c) X.step(q.name, q.strip);
    }
    for (const n of strip) {
      const q = regs.find((q) => q.name === n);
      if (q) X.step(n, q.strip);
    }
    return pipe(label, X.s, desc, fs);
  };
  const gain = Math.max(0, +(O.gain ?? 1.5) || 0),
    tw = [];
  const wantTight = tracksOn && gain > 0;
  let kExpr = knobAt(full, 'spground_k') >= 0 ? 'ex_spground_k()' : '';
  if (!kExpr) {
    const slot = Array.isArray(ext._k) ? ext._k.find((q) => q?.[0] === 'k')?.[1] : -1;
    const shared = knobAt(r.commonWGSL || '', 'spground_k');
    const i = shared >= 0 ? shared : Number.isInteger(slot) ? slot : -1;
    if (i >= 0 && i < (FL.at.ex.n || 0) && room(EX0 + i)) kExpr = `frame.ex[${i >> 2}].${'xyzw'[i & 3]}`;
  }
  if (wantTight && !kExpr) tw.push('knob slot not found');
  const tm =
    wantTight && kExpr && FM === 'fsMark'
      ? tightMark(full, `clamp(${kExpr}, 0.0, 3.0) * ${gain.toFixed(2)}`, tw)
      : null;
  const pMark = tm ? pipe('spgMark', tm, M.d, FM) : null;
  const base = [...(zr ? ['zone'] : []), ...(lr ? ['land'] : [])];
  const any = !!(base.length || I.length);
  const V = any
    ? { f: build('spgFill', full, R, Fi.d, base, FS), o: build('spgOpen', lean, RL, Op.d, base, FO) }
    : { f: {}, o: {} };
  if (!waits.length) fail(info.failed ? 'failed to build: ' + info.failed.trim() : 'nothing to specialize');
  Object.assign(info, {
    idle: I.map((q) => q.name).join(' '),
    regions: base.join(' '),
    tight: !!tm,
    pipes: waits.length,
  });
  const lost = [...new Set([...log, ...(tracksOn && !keep.includes('zone') ? major : [])])];
  const small = [...new Set([...lost, ...minor])];
  if (tw.length) info.tightWhy = tw[0];
  if (lost.length || small.length || tw.length)
    info.skip = [...new Set([...lost, ...small, ...(tw.length ? ['tight'] : [])])].join(' ');
  if (small.length)
    H.note =
      'left in place: ' +
      small
        .map(
          (k) =>
            NAME[k] ||
            (k === 'cs_k' ? 'crater softening' : k === 'land' ? 'land cover' : k === 'zone' ? 'crater zone' : k),
        )
        .join(', ');
  if (!tm && wantTight) H.why.push('tighter marking: ' + (tw[0] || 'unknown shader text'));
  if (!any) H.why.push('nothing to specialize');
  const ready = Promise.all(waits).then(() => {
    info.compileMs = Math.round(performance.now() - tc);
  });
  ready.compilesOnly = true;
  if (C?.deferLoad && Object.hasOwn(dev, 'createRenderPipeline')) C.deferLoad(ready);
  else await ready;
  let n = 0,
    tmp = null,
    cls = null,
    frame = null,
    active = false,
    spec = false,
    meant = false,
    sorted = false,
    why = '';
  const runs = [];
  const dz = [];
  const discs = (q, out) => {
    out.length = 0;
    if (!q) return;
    const D = r.frameData;
    for (const d of q.discs) {
      const o = EXD + d.row * 4,
        z = D[o + 2];
      if (z > 0) out.push(D[o], D[o + 1], z * d.r + (d.add || 0) + 0.1);
    }
  };
  const hit = (L, x, z, s) => {
    for (let i = 0; i < L.length; i += 3) {
      const dx = Math.max(x - L[i], 0, L[i] - x - s),
        dy = Math.max(z - L[i + 1], 0, L[i + 1] - z - s);
      if (dx * dx + dy * dy < L[i + 2] * L[i + 2]) return true;
    }
    return false;
  };
  const broken = () => {
    const D = r.frameData;
    if (tracksOn && !(D[EX0 + tk] > 0)) return 'tracks';
    for (let i = 0; i < I.length; i++) if (!(D[I[i].at] <= 0)) return I[i].name;
    if (land && T.land?.rock * 0.5 > land.gain) return 'land';
    return debug && W.snow.tp[dbg] > 0.5 ? 'debug' : '';
  };
  const sort = (sel, cnt) => {
    active = false;
    meant = false;
    sorted = true;
    if (!st.live || !(K.k > 0) || !frame || !cnt || frame.time >= until()) return;
    meant = true;
    why = K.spec > 0 ? broken() : '';
    spec = K.spec > 0 && !why;
    if (!spec && !(K.tight > 0 && pMark?.p)) return;
    const busy = split.busy;
    if (!(busy >= 0 && busy <= cnt) || sel.length < cnt * S) {
      odd('unknown node order');
      meant = false;
      return;
    }
    if (!tmp || tmp.length < sel.length) {
      tmp = new Float32Array(sel.length);
      cls = new Uint8Array(Math.ceil(sel.length / S));
    }
    discs(zr, dz);
    for (let i = 0; i < cnt; i++) {
      const o = i * S,
        x = sel[o],
        z = sel[o + 1],
        s = sel[o + 2];
      cls[i] = !spec || (land && land(x, z, s)) || hit(dz, x, z, s) ? 1 : 0;
    }
    runs.length = 0;
    let w = 0;
    for (let part = 0; part < 2; part++)
      for (let c = 0; c < 2; c++) {
        const a = w,
          lo = part ? busy : 0,
          hi = part ? cnt : busy;
        for (let i = lo; i < hi; i++)
          if (cls[i] === c) {
            for (let j = 0; j < S; j++) tmp[w * S + j] = sel[i * S + j];
            w++;
          }
        if (w > a) runs.push({ part, c, a, n: w - a });
      }
    sel.set(tmp.subarray(0, cnt * S));
    n = cnt;
    active = true;
  };
  const host = {
    p: [],
    c: [],
    i: [],
    setPipeline(p) {
      this.p.push(p);
    },
    drawIndexed(c, k, f = 0, b = 0, a = 0) {
      this.c.push(c);
      this.i.push(f || b || a ? -1 : k);
    },
  };
  let counted = null;
  const count = () => {
    if (!frame || frame.skipPost || counted === frame) return false;
    counted = frame;
    H.total++;
    return true;
  };
  const odd = (w) => {
    if (count()) {
      H.odd++;
      if (!H.oddWhy) info.why = H.oddWhy = w;
    }
  };
  const miss = (w) => {
    if (count()) {
      H.held++;
      H.heldBy[w] = (H.heldBy[w] || 0) + 1;
    }
  };
  const expected = (w) => w === 'pool' && planned && frame.time >= planned.t0 - 1e-3 && frame.time < planned.t1 + 1e-3;
  let mine = null;
  const wrap = () => {
    if (split.order === mine) return;
    const inner = split.order;
    const w =
      (mine =
      split.order =
        function (sel, cnt) {
          inner.call(this, sel, cnt);
          if (w !== mine) return;
          try {
            sort(sel, cnt);
          } catch (e) {
            active = meant = false;
            st.live = false;
            info.off = 'sort: ' + String(e?.message || e).slice(0, 120);
            console.warn('[spground] off:', e?.stack || e);
          }
        });
  };
  const up0 = mod.update;
  wrap();
  let again = 0;
  mod.update = function (f) {
    wrap();
    frame = f;
    active = false;
    meant = false;
    sorted = false;
    const res = up0.call(this, f);
    if (split.order !== mine && again++ < 8) {
      wrap();
      sorted = false;
      return up0.call(this, f);
    }
    return res;
  };
  const draw0 = split.draw;
  const pick = (c, f, h) => (c ? null : f.p) || h;
  split.draw = function (pass, cnt) {
    if (!st.live) return draw0.call(this, pass, cnt);
    if (!meant) {
      if (!sorted && frame && cnt && K.k > 0 && frame.time < until()) odd('terrain nodes not ordered');
      return draw0.call(this, pass, cnt);
    }
    const specOn = any && K.spec > 0;
    if (!active) {
      if (specOn && why && !expected(why)) miss(why);
      return draw0.call(this, pass, cnt);
    }
    if (cnt !== n || !split.on || cnt !== split.n) {
      odd(split.on ? 'split snow draw changed' : 'split snow switched off');
      return draw0.call(this, pass, cnt);
    }
    host.p.length = host.c.length = host.i.length = 0;
    try {
      draw0.call(this, host, cnt);
    } catch {
      odd('unknown terrain draw');
      return draw0.call(this, pass, cnt);
    }
    const busy = split.busy,
      k = busy ? 3 : 1,
      N = host.c[0];
    let ok =
      host.p.length === k &&
      host.c.length === k &&
      host.i[k - 1] === cnt &&
      (!busy || (host.i[0] === busy && host.i[1] === busy));
    for (let i = 0; ok && i < k; i++) ok = host.c[i] === N;
    if (ok) {
      let b = 0;
      for (const q of runs) if (!q.part) b += q.n;
      ok = b === busy;
    }
    if (!ok) {
      odd('unknown terrain draw');
      return draw0.call(this, pass, cnt);
    }
    for (let i = 0; i < k; i++)
      if (!fits(host.p[i], busy ? i : 2)) {
        odd('unknown terrain pipeline ' + String(host.p[i]?.label || '').slice(0, 40));
        return draw0.call(this, pass, cnt);
      }
    const now = spec && any ? broken() : why;
    const use = spec && !now && !!(V.f.p || V.o.p);
    const hm = host.p[0],
      hf = host.p[1],
      ho = host.p[k - 1],
      mk = K.tight > 0 && pMark?.p;
    let drew = false;
    if (busy) {
      pass.setPipeline(mk || hm);
      pass.drawIndexed(N, busy);
      if (!use) {
        pass.setPipeline(hf);
        pass.drawIndexed(N, busy);
      } else
        for (const q of runs)
          if (!q.part) {
            if (!q.c && V.f.p) drew = true;
            pass.setPipeline(pick(q.c, V.f, hf));
            pass.drawIndexed(N, q.n, 0, 0, q.a);
          }
    }
    if (!use) {
      pass.setPipeline(ho);
      pass.drawIndexed(N, cnt);
    } else
      for (const q of runs) {
        if (!q.c && V.o.p) drew = true;
        pass.setPipeline(pick(q.c, V.o, ho));
        pass.drawIndexed(N, q.n, 0, 0, q.a);
      }
    if (specOn) {
      if (drew) {
        if (count()) H.served++;
      } else if (now && !expected(now)) miss(now);
      else if (!now && !use) count();
    } else if (busy && mk && count()) H.served++;
  };
  info.runs = () =>
    active ? (spec ? '' : 'tight only ') + runs.map((q) => `${q.part}.${q.c}:${q.n}`).join(' ') : 'host';
}
