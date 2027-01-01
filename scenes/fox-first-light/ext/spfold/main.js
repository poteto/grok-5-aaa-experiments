import { H, API, claimed, taken } from './hook.js';
import { makeCore, warn } from './core.js';
import { FAMILIES } from './families.js';
import { entries } from './layout.js';
import { optional as opt } from './spkeep.js';

const now = () => performance.now();
const noop = () => {};

const lit = (d) => {
  const T = [...(d.fragment?.targets || [])].filter((t) => t && t.writeMask !== 0);
  return T.length > 0 && !(T.length === 1 && /^rg?(8|16|32)/.test(T[0].format || ''));
};

export function sorter(list, dev, shut) {
  const F = list.map((n) => ({ name: n, ...FAMILIES[n] }));
  const named = (k) => F.find((f) => f.re.test(k.label) && !f.c === !k.c);
  let lost = null;
  const own = (k) => {
    const f = named(k);
    if (f || !F.some((f) => f.shape)) return f;
    if (!lost) {
      const seen = new Set();
      for (const q of H.pipes.values())
        if (q.dev === dev) {
          const g = named(q);
          if (g) seen.add(g);
        }
      const split = [...seen].some((f) => f.name === 'fill' || f.name === 'open');
      lost = F.filter((f) => f.shape && !seen.has(f) && !(split && f.name === 'snow'));
    }
    return lost.length && !/^sp/.test(k.label) ? lost.find((f) => f.shape(k)) : undefined;
  };
  let kin = null;
  return (k) => {
    if (API.users.length) {
      const c = claimed(k.label, k.d, k.M.code);
      if (c?.family === false) return null;
      if (c?.family) {
        if (shut?.has(c.family)) return null;
        let f = F.find((f) => f.name === c.family);
        if (!f)
          F.push(
            (f = {
              name: c.family,
              re: /^$/,
              max: 8,
              share: 0,
              ...(FAMILIES[c.family] ? { any: FAMILIES[c.family].any, vs: FAMILIES[c.family].vs } : {}),
            }),
          );
        for (const q of ['max', 'share', 'any', 'vs', 'least']) if (c[q] !== undefined) f[q] = c[q];
        k.claim = c;
        return f;
      }
    }
    const f = own(k);
    if (f) return f;
    if (!kin) {
      kin = [];
      for (const q of H.pipes.values())
        if (q.dev === dev) {
          const g = own(q);
          if (g) kin.push([q, g]);
        }
    }
    if (!/^sp/.test(k.label) && !/^sp/.test(k.M.label)) return null;
    if (!k.c && !lit(k.d)) return null;
    const g = F.find((f) => f.alt?.test(k.label) && !f.c === !k.c);
    if (g) return g;
    const same = kin.filter(([q]) => q.c === k.c && q.d.layout === k.d.layout && q.entry === k.entry);
    if (same.length) {
      const ds = k.d.depthStencil?.depthCompare;
      const best = same.filter(([q]) => q.d.depthStencil?.depthCompare === ds);
      const names = new Set((best.length ? best : same).map(([, q]) => q));
      if (names.size === 1) return [...names][0];
      return null;
    }
    return F.find((f) => f.sig && !f.c === !k.c && f.sig(k.M.code, k)) || null;
  };
}

export async function setup(ctx, P, cfg, rep, names) {
  const r = ctx.renderer,
    W = ctx.world,
    dev = r.device;
  const off = (why) => {
    rep.off = why;
    warn('off: ' + why);
    return null;
  };
  if (!H.raw) return off('no hooks');
  const [CAM0, LAY0, CAST] = await Promise.all([
    opt('../../world/camera.js'),
    opt('../../world/layout.js'),
    W.cast?.story ? null : opt('../cast/story.js'),
  ]);
  const CAM = CAM0?.authoredCamera ? CAM0 : W.light?.state?.CAM,
    LAY = LAY0 || W.light?.state?.WL;
  if (typeof CAM?.authoredCamera !== 'function') return off('no film camera');
  if (typeof r.render !== 'function' || !Array.isArray(r.modules)) return off('unknown renderer');
  const story = W.cast?.story || CAST?.STORY;
  const reset = () => r.resetHistory?.();
  const arr = (v) => (Array.isArray(v) ? v : []);
  const C = makeCore(r, cfg);
  let famOf = sorter(names, dev, cfg.shut);
  if (cfg.probe && cfg.keep) {
    const f0 = famOf,
      pf = { name: 'probe', re: /^$/, max: 0, any: 1, least: 2 };
    famOf = (k) => f0(k) || (k.M.code.length > 3000 && !/^(hero|spk|spdraw)/.test(k.label) ? pf : null);
  }
  const SHOTS = () =>
    arr(LAY?.SHOTS).length ? LAY.SHOTS : arr(W.film?.shots).length ? W.film.shots : arr(story?.shots);
  const span = () => {
    const good = (c) => c && c.t1 > c.t0;
    const sh = SHOTS();
    const c =
      ctx.options.fullClock && LAY?.DURATION
        ? { t0: 0, t1: LAY.DURATION }
        : good(LAY?.CUT)
          ? LAY.CUT
          : good(W.film?.cut)
            ? W.film.cut
            : good(story?.cut)
              ? story.cut
              : { t0: 0, t1: story?.duration || LAY?.DURATION || Math.max(0, ...sh.map((s) => +s?.t1 || 0)) };
    return [c.t0, c.t1];
  };
  const shotsIn = (t0, t1) => {
    const out = [],
      seen = new Set();
    for (const s of [...SHOTS(), ...arr(globalThis.__pursuit?.filmShots)]) {
      const a = Math.max(s?.t0, t0),
        b = Math.min(s?.t1, t1);
      if (!(b - a > 0.05)) continue;
      const k = a.toFixed(2);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([a, b]);
    }
    return out;
  };
  const other = () => {
    const P2 = globalThis.__pursuit?.on === false ? null : globalThis.__pursuit,
      q = story?.pursuitSeq || story?.pursuit;
    const a = Number.isFinite(P2?.start) ? P2.start : q?.t0,
      b = Number.isFinite(P2?.end) ? P2.end : q?.t1;
    if (!Number.isFinite(a)) return null;
    const live = (t) => {
      if (typeof P2?.live === 'function')
        try {
          return !!P2.live(t);
        } catch {}
      return t >= a;
    };
    return { a, b: Number.isFinite(b) && b > a ? b : null, live };
  };
  function moments(n, O) {
    const [t0, t1] = span(),
      out = [],
      must = [];
    for (let i = 0; i < n; i++) out.push(t0 + ((t1 - t0) * (i + 0.5)) / n);
    const shots = [...SHOTS(), ...arr(globalThis.__pursuit?.filmShots)];
    for (const s of shots) {
      const a = Math.max(s?.t0, t0),
        b = Math.min(s?.t1, t1);
      if (b - a > 0.2) out.push(a + 0.05, b - 0.05);
    }
    for (const v of Object.values(story?.t || {})) if (Number.isFinite(v) && v > t0 && v < t1 - 0.3) out.push(v + 0.25);
    for (const a of arr(story?.acts))
      if (Array.isArray(a) && a[1] > a[0] && a[0] >= t0 && a[1] <= t1) out.push((a[0] + a[1]) / 2);
    if (O)
      for (const c of [O.a, O.b])
        if (c !== null) for (const d of [-0.1, 0.05]) if (c + d > t0 && c + d < t1) must.push(c + d);
    out.sort((a, b) => a - b);
    const gap = (t1 - t0) / (n * 2.2),
      times = [];
    for (const q of out)
      if ((!times.length || q - times[times.length - 1] >= gap) && !must.some((m) => Math.abs(m - q) < gap))
        times.push(q);
    const all = times.concat(must);
    let more = 0;
    for (const [a, b] of shotsIn(t0, t1))
      if (more < 24 && !all.some((q) => q >= a && q < b)) {
        all.push((a + b) / 2);
        more++;
      }
    return all.sort((a, b) => a - b);
  }
  const camAt = (t) => {
    const c = CAM.authoredCamera(t);
    return {
      position: c.position,
      target: c.target,
      fovY: (c.fovY * Math.PI) / 180,
      up: c.up,
      filmFocus: c.focusDist,
      shotId: c.shotId,
      filmStop: c.fStop,
    };
  };
  const freeAt = (t) => {
    const c = camAt(t),
      p = W.fox?.hero?.state?.(t)?.com || c.target,
      d = [c.position[0] - p[0], c.position[1] - p[1], c.position[2] - p[2]];
    return {
      position: [p[0] - d[2] * 0.8, p[1] + Math.abs(d[1]) + 0.5, p[2] + d[0] * 0.8],
      target: [...p],
      fovY: c.fovY,
    };
  };
  let steps = 0,
    O = null,
    sampling = false;
  function step(t, cam, extra, follow) {
    const n = ++steps,
      dt = n % 4 ? 1 / 60 : 1 / 45;
    const x = { skipPost: noop };
    reset();
    r.frameIndex = (n * 37) % 997;
    if (follow) {
      W.physics?.sync?.(t - dt);
      const was = H.rec;
      H.rec = noop;
      try {
        r.render(cam, t - dt, dt, x);
      } finally {
        H.rec = was;
      }
    }
    W.physics?.sync?.(t);
    const side = O && O.live(t) ? 1 : 0;
    C.next({ t, side, extra: !!extra });
    r.render(cam, t, dt, x);
    if (bank && H.rec && sampling) bankAdd(side);
  }
  function quiet(fn) {
    const f0 = r.frameIndex,
      undo = [];
    const views = new Set([...Object.values(r.views || {}), ...(r.shadowLayerViews || [])].filter(Boolean));
    let inside = 0;
    const within = (o, k) => {
      const f = o?.[k];
      if (typeof f !== 'function') return;
      const w = function (...a) {
        inside++;
        try {
          return f.apply(this, a);
        } finally {
          inside--;
        }
      };
      o[k] = w;
      undo.push(() => {
        if (o[k] === w) o[k] = f;
      });
    };
    const skip = (o, k) => {
      const f = o?.[k];
      if (typeof f !== 'function') return;
      o[k] = noop;
      undo.push(() => {
        if (o[k] === noop) o[k] = f;
      });
    };
    const watch = new Set(API.users.flatMap((u) => [].concat(u.watch || [])));
    for (const m of r.modules) {
      if (m.encodePre && watch.has(m.name)) {
        H.only = true;
        continue;
      }
      if (m.encodePre && (m.name === 'shadowCache' || m.name === 'terrain')) skip(m, 'encodePre');
      else if (m.encodePre && m.encodeSplats) within(m, 'encodePre');
      for (const k of ['encodeSplats', 'encodeAfterOpaque', 'encodeTransparent']) within(m, k);
      skip(m, 'drawShadow');
    }
    for (const s of Object.values(r.stages || {})) within(s, 'encode');
    H.quiet = (d) => {
      if (inside) return true;
      if (!d) return false;
      if (views.has(d.depthStencilAttachment?.view)) return true;
      for (const a of d.colorAttachments || []) if (a && views.has(a.view)) return true;
      return false;
    };
    try {
      return fn();
    } finally {
      H.quiet = null;
      H.only = false;
      while (undo.length) undo.pop()();
      reset();
      r.frameIndex = f0;
    }
  }
  const built = [],
    fitted = [],
    spare = [],
    keep = new Set();
  const bufs = (U) => U.slots.map((q) => `${q.g}.${q.b}=${q.M.id}@${q.off}`).join();
  const shapeKey = (k) =>
    JSON.stringify([
      k.entry,
      k.d.vertex?.entryPoint,
      k.d.fragment?.targets,
      k.d.fragment?.constants,
      k.d.primitive,
      k.d.depthStencil,
      k.d.multisample,
    ]);
  const lean = new Set();
  const twinOf = (f, l) => f.twin.test(l) || (lean.has(f.name) && !!f.kin?.test(l));
  const likeOf = (f, full) => (k) =>
    k.dev === dev &&
    !k.c &&
    twinOf(f, k.label) &&
    k.d.layout === full.d.layout &&
    k.V === full.V &&
    shapeKey(k) === shapeKey(full);
  const fullOf = (f) => [...H.pipes.values()].find((k) => k.dev === dev && k.label === f.full && !k.c);
  function merge(f, L) {
    if (!f.full || cfg.merge === false) return L;
    const full = fullOf(f);
    const S = full && C.shapeOf(full);
    if (!S) return L;
    if (cfg.lean !== false && f.kin) {
      const D = L.flatMap((U) => [...U.pipes]),
        rest = D.filter((k) => !f.kin.test(k.label));
      if (rest.length && rest.length < D.length && rest.every((k) => k === full || f.twin.test(k.label))) {
        lean.add(f.name);
        rep.lean = [...lean].join(' ');
      }
    }
    const like = likeOf(f, full);
    const twins = L.filter(
      (U) =>
        [...U.pipes].every(like) &&
        U.slots.every((q) => S.B.some((b) => b.g === q.g && b.b === q.b && b.ty === q.ty && b.name === q.name)),
    );
    if (!twins.length) return L;
    const out = L.filter((U) => !twins.includes(U) && !U.pipes.has(full));
    const groups = new Map();
    for (const U of [...L.filter((U) => U.pipes.has(full)), ...twins]) {
      const g = bufs(U);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(U);
    }
    for (const G of groups.values()) {
      const a = G[0];
      const M = {
        ...a,
        S,
        label: full.label,
        pipes: new Set([full]),
        also: new Set(G.flatMap((U) => [...U.pipes])),
        frames: 0,
        work: 0,
        snaps: [],
        slots: a.slots.map((q) => ({ ...q })),
      };
      for (const U of G) {
        M.frames += U.frames;
        M.work += U.work;
        M.snaps.push(...U.snaps);
      }
      if (groups.size === 1) for (const k of H.pipes.values()) if (like(k)) M.also.add(k);
      out.push(M);
    }
    return out;
  }
  function choose(O, n) {
    const out = [];
    const all = [...C.units.values()].filter((U) => U.frames > 0);
    const least = (f) => Math.min(f.least || 4, Math.max(2, Math.floor(n / 3)));
    for (const f of new Set(all.map((U) => U.fam))) {
      const n = f.name;
      const L = merge(
        f,
        all.filter((U) => U.fam.name === n),
      );
      for (const U of L) {
        let S = U.snaps;
        if (O && !f.any) {
          const a = S.filter((s) => !s.side),
            b = S.filter((s) => s.side);
          U.side = a.filter((s) => !s.extra).length >= 3 ? 0 : 1;
          S = U.side ? b : a;
        }
        U.fit = S;
        U.n = S.filter((s) => !s.extra).length;
      }
      const mixed = L.some((U) => U.blind || U.c);
      const wt = (U) => (f.any || f.c || mixed ? U.n : U.work);
      const ok = L.filter((U) => U.n >= least(f)).sort((a, b) => wt(b) - wt(a));
      const total = ok.reduce((a, U) => a + wt(U), 0);
      const max = cfg.max?.[n] ?? f.max ?? 2,
        share = cfg.share ?? f.share ?? 0.15;
      let i = 0,
        j = 0;
      for (const U of ok) {
        const mine = U.claim && U.claim.max === undefined && U.claim.share === undefined;
        if (mine ? j++ < 8 : i++ < max && wt(U) >= total * share) out.push(U);
        else {
          if (n !== 'probe') (rep.left ||= []).push(U.label);
          spare.push(U);
        }
      }
    }
    return out;
  }
  async function perShot(U, o, key) {
    const f = U.fam;
    if (!f.shots || cfg.shots === false || !U.V?.code || U.V.info.plain) return;
    const [t0, t1] = span(),
      cands = [],
      fo = o.facts ? { facts: o.facts } : {},
      fx = { code: o.pre, skip: o.skip };
    const shots = shotsIn(t0, t1)
      .sort((x, y) => y[1] - y[0] - (x[1] - x[0]))
      .slice(0, 3);
    if (shots.length < 2) return;
    let base = null;
    for (const [a, b] of shots) {
      const S = U.fit.filter((s) => s.t >= a && s.t < b);
      if (S.filter((s) => !s.extra).length < 3) continue;
      const T = C.settle(U, S);
      if (!T.some((q, j) => q.moved.some((m, i) => !m && U.T[j].moved[i]))) continue;
      let R = null;
      try {
        base ||= C.foldStage(U, U.S, fo, U.T, fx);
        R = C.foldStage(U, U.S, fo, T, fx);
      } catch {
        continue;
      }
      if (!R || !base) continue;
      const gain = 1 - R.code.length / base.code.length;
      if (gain < (cfg.shotGain ?? 0.08) && R.cut - base.cut < (cfg.shotCut ?? 12)) continue;
      cands.push({ a, b, T, w: (b - a) * Math.max(gain, 0.02) });
    }
    cands.sort((x, y) => y.w - x.w);
    const k0 = [...U.pipes][0];
    await Promise.all(
      cands.slice(0, cfg.shotMax ?? 2).map(async (c) => {
        try {
          const V = await C.build(U, { ...o, T: c.T });
          V.span = [c.a, c.b];
          V.sub = true;
          (U.subs ||= []).push(V);
          for (const k of U.all.keys()) (k.L ||= []).unshift({ U, V, p: V.map.get(k) || V.map.get(k0) });
          rep.u[key + '@' + c.a.toFixed(1)] = { fam: f.name, ...V.info };
        } catch (e) {
          warn(U.label + ' shot copy left out:', String(e?.message || e).slice(0, 120));
        }
      }),
    );
  }
  let job = null;
  async function learn() {
    let t = now();
    const [t0, t1] = span();
    if (!(t1 > t0)) return off('no timeline');
    O = other();
    if (O) rep.pursuit = +O.a.toFixed(2);
    const times = moments(cfg.samples || 24, O);
    {
      const f0 = r.frameIndex;
      W.physics?.sync?.(t0);
      reset();
      H.mute = true;
      H.live = true;
      try {
        r.render(camAt(t0), t0, 1 / 60, { skipPost: noop });
      } finally {
        H.mute = false;
        reset();
        r.frameIndex = f0;
      }
    }
    let failed = 0,
      lastErr = null;
    const sample = (q, ...a) => {
      try {
        step(q, a.length ? a[0]() : camAt(q), ...a.slice(1));
      } catch (e) {
        lastErr = e;
        if (++failed > 3) throw e;
      }
    };
    C.begin(famOf);
    sampling = true;
    if (users().length || cfg.bank) bank = new Map();
    try {
      quiet(() => {
        sample(times[0]);
        rep.firstMs = Math.round(now() - t);
        t = now();
        const hist = names.some((n) => FAMILIES[n].hist);
        times.forEach((q, i) => {
          if (i) sample(q, () => camAt(q), false, hist && i % 6 === 3);
          if (cfg.free !== false && i % 10 === 5) sample(q, () => freeAt(q), true);
        });
        const st = W.light?.state;
        if (H.lazy.length && typeof st?.remeter === 'function' && !st.meterKept && ctx.options.light?.meter !== false) {
          st.metering = true;
          try {
            const SH = SHOTS().filter((s) => Math.min(s.t1, t1) - Math.max(s.t0, t0) > 0.05);
            for (const s of SH.filter((s, i) => SH.length <= 6 || i % Math.ceil(SH.length / 6) === 0)) {
              const a = Math.max(s.t0, t0),
                b = Math.min(s.t1, t1);
              if (!(b - a > 0.05)) continue;
              const q = (a + b) / 2;
              sample(
                q,
                () => {
                  const c = CAM.authoredCamera(q);
                  return { position: c.position, target: c.target, fovY: (c.fovY * Math.PI) / 180, up: c.up };
                },
                true,
              );
            }
          } finally {
            st.metering = false;
          }
        }
        sample(t0, () => camAt(t0), true);
      });
    } finally {
      C.end();
      sampling = false;
    }
    if (failed) {
      rep.unsampled = failed;
      warn(failed + ' sample frames failed:', lastErr?.message || lastErr);
    }
    rep.samples = times.length;
    rep.sampleMs = Math.round(now() - t);
    t = now();
    rep.u = {};
    const A = choose(O, times.length);
    if (!A.length && !users().length) return off('no pipeline of ' + names.join(', ') + ' drawn');
    for (const U of A) {
      U.T = C.settle(U, U.fit);
      fitted.push(U);
      P[U.fam.name] ??= 1;
    }
    if (bank || cfg.probe) for (const U of spare) U.T = C.settle(U, U.fit);
    else spare.length = 0;
    const L = A.filter((U) => !taken(U.fam.name));
    const served = new Set(L.flatMap((U) => [...(U.also || U.pipes)]));
    const unmet = new Set();
    for (const U of C.units.values()) {
      if (
        L.includes(U) ||
        L.some(
          (M) => M.also && U.fam.name === M.fam.name && [...U.pipes].every((k) => M.also.has(k)) && bufs(U) === bufs(M),
        )
      )
        continue;
      for (const k of U.pipes) unmet.add(k);
    }
    for (const U of L)
      if (O && U.side !== undefined && U.snaps.some((s) => s.side !== U.side))
        for (const k of U.also || U.pipes) unmet.add(k);
    for (const Z of H.lazy)
      if (!served.has(Z.k) || unmet.has(Z.k)) {
        Z.need = true;
        Z.start();
      }
    API.impl = impl;
    joined = true;
    const jobs = users().map(join);
    await Promise.all(
      L.map(async (U, i) => {
        const f = U.fam,
          key = L.filter((q) => q.label === U.label).length > 1 ? U.label + '#' + i : U.label;
        U.key2 = key;
        try {
          const k0 = [...U.pipes][0];
          const vs = !!f.vs && k0.d.depthStencil?.depthCompare !== 'equal' && !/@invariant/.test(k0.V?.code || '');
          const pre = chain('pre', U.S.M.code, U),
            cl = U.claim || {};
          const edit = users().some((u) => u.edit) ? (c) => chain('edit', c, U) : null;
          const o = {
            vs,
            min: cl.min ?? 8,
            pre: pre !== U.S.M.code ? pre : null,
            edit,
            facts: cl.facts,
            skip: cl.skip,
          };
          U.V = await C.build(U, o);
          rep.u[key] = { fam: f.name, n: U.n, ...U.V.info };
          built.push(U);
          const all = new Map(U.V.map);
          if (U.also) for (const k of U.also) all.set(k, U.V.map.get(k0));
          for (const [k, p] of all) (k.L ||= []).push({ U, V: U.V, p });
          U.all = all;
          try {
            await perShot(U, o, key);
          } catch (e) {
            warn(U.label + ' shots:', e?.message || e);
          }
        } catch (e) {
          rep.u[key] = { fam: f.name, off: String(e?.message || e).slice(0, 200) };
          warn(U.label + ' left as built:', rep.u[key].off);
        }
      }),
    );
    await Promise.all(jobs);
    rep.buildMs = Math.round(now() - t);
  }
  let on = true,
    dead = false;
  const used = [];
  let epoch = 1;
  H.sub = () => {
    used.length = 0;
    epoch++;
  };
  const late = (M) => {
    for (const V of used)
      if (!C.holds(V)) {
        M.lost = true;
        warn('values written after use; off for ' + (M.b.label || V.U.label));
        return;
      }
  };
  function tally(U, V, ok) {
    const f = r.cur;
    if (!f || f.skipPost || V.fr === f) return;
    V.fr = f;
    if (O && U.side !== undefined && (O.live(f.time) ? 1 : 0) !== U.side) return;
    if (ok) V.hit = (V.hit || 0) + 1;
    else {
      V.gap = (V.gap || 0) + 1;
      if (!V.gapWhy) V.gapWhy = C.differs(V).slice(0, 2).join(' ');
    }
  }
  function pick(k, s) {
    if (!on || dead || !(P.on > 0)) return null;
    const L = k.L;
    for (let i = 0; i < L.length; i++) {
      const e = L[i];
      if (!C.bound(e.U, s)) continue;
      if (!(P[e.U.fam.name] > 0)) return null;
      const V = e.V;
      if (V.sub) {
        if (!C.holds(V)) continue;
        V.live++;
        tally(e.U, e.U.V, true);
        if (V.at !== epoch) {
          V.at = epoch;
          used.push(V);
        }
        return e.p;
      }
      if (!C.holds(V)) {
        V.miss++;
        tally(e.U, V, false);
        return null;
      }
      V.live++;
      tally(e.U, V, true);
      if (V.at !== epoch) {
        V.at = epoch;
        used.push(V);
      }
      return e.p;
    }
    return null;
  }
  const users = () => API.users.filter((u) => !u.__dead);
  const check = (V) => () => {
    if (!C.holds(V)) return false;
    if (V.at !== epoch) {
      V.at = epoch;
      used.push(V);
    }
    return true;
  };
  const watchG = (G) => {
    for (const g of G) {
      g.q.M.on = late;
      keep.add(g.q.M);
    }
  };
  const faces = new WeakMap();
  const face = (U) =>
    (U.face ||= (() => {
      const k = [...U.pipes][0];
      const f = {
        label: U.label,
        family: U.fam.name,
        src: U.S.M.code,
        entry: U.S.entry,
        stage: U.S.stage,
        desc: k.d,
        groups: U.g,
        samples: U.n,
        get code() {
          return U.V?.code || null;
        },
        get pipe() {
          return U.V?.map.get(k) || null;
        },
        get info() {
          return U.V?.info || null;
        },
        valid: () => !!U.V && check(U.V)(),
      };
      faces.set(f, U);
      return f;
    })());
  const find = (q) => {
    if (q && typeof q === 'object' && faces.has(q)) return faces.get(q);
    for (const L of [fitted, spare]) {
      const U =
        L.find((U) => U.label === q || U.fam.name === q) ||
        L.find((U) => [...(U.also || U.pipes)].some((k) => k.label === q || k.p === q));
      if (U) return U;
    }
    return null;
  };
  let bank = null;
  const bankAdd = (side) => {
    for (const M of H.mir.values()) {
      if (M.lost || !M.wrote || (M.u.length > 2048 && M.b !== r.frameBuf)) continue;
      let L = bank.get(M);
      if (!L) bank.set(M, (L = []));
      const last = L[L.length - 1];
      if (last && last.ver === M.ver && last.side === side) continue;
      const d = M.u.slice(0, 4096);
      if (last && last.side === side && last.d.every((v, i) => v === d[i])) continue;
      L.push({ side, d: [d], ver: M.ver });
    }
  };
  let nid = 1e6;
  const same = (q, b) =>
    q.ty === b.ty && q.L.words === b.L.words && ((q.g === b.g && q.b === b.b) || q.name === b.name);
  const guess = (b) => {
    let hit = null;
    for (const U of [...fitted, ...spare])
      for (const q of U.slots)
        if (q.name === b.name && q.ty === b.ty) {
          if (hit && (hit.M !== q.M || hit.off !== q.off)) return null;
          hit = q;
        }
    return hit && { M: hit.M, off: hit.off, n: hit.n };
  };
  function source(S, o) {
    let U = o.like !== undefined ? find(o.like) : null;
    const given = o.groups || o.buffers;
    const lost =
      o.like !== undefined && !U && typeof o.like === 'string' && !!FAMILIES[o.like] && !cfg.shut?.has(o.like);
    if (o.like !== undefined && !U && !lost && !given) return null;
    if (U && !given) return { U, T: U.T, loose: true };
    const X = { slots: [], label: o.label || 'user' },
      T = [];
    const fam = U?.fam || (lost ? FAMILIES[o.like] : null);
    const side = o.side ?? U?.side ?? (O && !(o.any ?? fam?.any) ? 0 : -1);
    for (const b of S.B) {
      let q = null;
      const B = o.buffers?.[b.name];
      if (B) {
        const M = H.mir.get(B.buffer || B);
        if (M) {
          const off = (B.offset || 0) >> 2;
          q = { M, off, n: Math.min((B.size || M.b.size) >> 2, M.u.length - off) };
        }
      }
      if (!q && o.groups) q = C.slot({ g: o.groups, o: o.offsets || [] }, b);
      if (U) {
        const j = U.slots.findIndex((s) => (q ? s.M === q.M && s.off === q.off && s.ty === b.ty : same(s, b)));
        if (j >= 0) {
          X.slots.push({ ...U.slots[j], name: b.name, g: b.g, b: b.b });
          T.push(U.T[j]);
          continue;
        }
      }
      if (!q && lost) q = guess(b);
      if (!q && !o.groups && b.g === 0 && b.b === 0 && H.mir.has(r.frameBuf))
        q = { M: H.mir.get(r.frameBuf), off: 0, n: b.L.words };
      const L = q && bank?.get(q.M);
      if (!L) continue;
      const n = Math.min(q.n, b.L.words, L[0].d[0].length - q.off);
      if (n <= 0) continue;
      let snaps = L.filter((s) => side < 0 || s.side === side);
      if (!snaps.length) snaps = L;
      const sl = { name: b.name, g: b.g, b: b.b, L: b.L, M: q.M, off: q.off, n, ty: b.ty };
      X.slots.push(sl);
      T.push(
        C.settle(
          { slots: [sl] },
          snaps.map((s) => ({ d: [s.d[0].subarray(q.off, q.off + n)] })),
        )[0],
      );
    }
    return { U: X, T, loose: false };
  }
  function foldApi(src, entry, o = {}, tr = {}) {
    if (entry && typeof entry === 'object') {
      o = entry;
      entry = null;
    }
    o ||= {};
    try {
      const M = { id: ++nid, code: src, label: o.label || 'user' };
      entry ||= o.entry;
      let stage = o.stage;
      if (!entry) {
        const E = entries(src),
          was = o.like !== undefined ? find(o.like)?.S.entry : null;
        if (was && E.some((e) => e.name === was && (!stage || e.stage === stage))) entry = was;
        else if (!stage) stage = E.some((e) => e.stage === 'fragment') ? 'fragment' : E[0]?.stage;
      }
      const S = C.shape(M, entry, stage || 'fragment');
      if (!S) {
        warn('fold for ' + M.label + ': name the entry point');
        return null;
      }
      const X = source(S, o);
      if (!X) return null;
      const op = { ...tr };
      for (const k of ['bake', 'more', 'pass', 'once', 'facts', 'len'])
        if (o[k] !== undefined && tr[k] === undefined) op[k] = o[k];
      const R = C.foldStage(X.U, S, op, X.T, { known: o.known, store: o.store, loose: X.loose, skip: o.skip });
      if (!R) return null;
      const V = { U: X.U, G: C.guards([R]) };
      watchG(V.G);
      return { code: R.code, valid: check(V), fixed: R.fixed, cut: R.cut, entry: S.entry };
    } catch (e) {
      warn('fold for ' + (o.label || 'user') + ':', e?.message || e);
      return null;
    }
  }
  async function buildApi(desc, o = {}) {
    if (!desc) return null;
    const c = desc.compute ? 1 : 0,
      st = c ? desc.compute : desc.fragment;
    if (!st) return null;
    const src = o.code || H.mods.get(st.module)?.code;
    if (!src) {
      warn('build for ' + (o.label || desc.label || 'user') + ': give o.code');
      return null;
    }
    const vsrc = o.vcode || (o.vs ? H.mods.get(desc.vertex?.module)?.code : null);
    const label = o.label || 'spf.' + (desc.label || 'user');
    for (const tr of C.tries()) {
      const R = foldApi(src, st.entryPoint || o.entry, { ...o, label, stage: c ? 'compute' : 'fragment' }, tr);
      if (!R) return null;
      const Q = vsrc ? foldApi(vsrc, desc.vertex.entryPoint, { ...o, label, entry: null, stage: 'vertex' }, tr) : null;
      try {
        const code = o.edit ? o.edit(R.code) || R.code : R.code;
        dev.pushErrorScope('validation');
        let fm, vm;
        try {
          fm = C.mod(code, label);
          if (Q) vm = C.mod(Q.code, label + '.v');
        } finally {
          dev.popErrorScope().catch(() => {});
        }
        const d = { ...desc, label, ...(o.layout ? { layout: o.layout } : {}) };
        if (c) d.compute = { ...st, module: fm, entryPoint: R.entry };
        else {
          d.fragment = { ...st, module: fm, entryPoint: R.entry };
          if (Q) d.vertex = { ...desc.vertex, module: vm, entryPoint: Q.entry };
        }
        const pipe = await C.compile(d, c);
        return { ...R, code, pipe, valid: Q ? () => R.valid() && Q.valid() : R.valid };
      } catch (e) {
        warn(label + ' refused:', String(e?.message || e).slice(0, 200));
      }
    }
    return null;
  }
  let joined = false;
  async function join(u) {
    if (u.build)
      try {
        await u.build(API);
      } catch (e) {
        warn((u.name || 'user') + ' build failed:', e?.stack || e);
      }
  }
  const impl = {
    on: () => on && !dead && P.on > 0,
    enabled: (f) => on && !dead && P.on > 0 && !cfg.shut?.has(f) && (P[f] === undefined || P[f] > 0),
    units: (f) => fitted.filter((U) => !f || U.fam.name === f).map(face),
    fold: (src, entry, o) => foldApi(src, entry, o),
    build: buildApi,
    join: (u) => {
      if (joined) join(u);
    },
  };
  const chain = (k, code, U) => {
    for (const u of users())
      if (u[k])
        try {
          const c = u[k](code, face(U));
          if (typeof c === 'string') code = c;
        } catch (e) {
          warn((u.name || 'user') + ' ' + k + ':', e?.message || e);
        }
    return code;
  };
  function coverage(n = 60, a, b) {
    const out = {},
      [t0, t1] = span();
    a ??= t0;
    b ??= t1;
    let seen = new Set();
    const was = H.rec;
    H.rec = (k, s) => {
      if (!k.L) return;
      for (const e of k.L) {
        if (e.V.sub || seen.has(e.V) || !C.bound(e.U, s)) continue;
        seen.add(e.V);
        const o = (out[e.U.key2] ||= { frames: 0, served: 0, why: {} });
        o.frames++;
        if (C.holds(e.V)) o.served++;
        else for (const w of C.differs(e.V).slice(0, 4)) o.why[w] = (o.why[w] || 0) + 1;
      }
    };
    try {
      quiet(() => {
        for (let i = 0; i < n; i++) {
          const q = a + ((b - a) * (i + 0.37)) / n;
          seen = new Set();
          step(q, camAt(q), false, i % 4 === 1);
        }
      });
    } finally {
      H.rec = was;
    }
    return out;
  }
  function follow() {
    if (cfg.merge === false) return;
    const M = [];
    for (const f of new Set(built.map((U) => U.fam))) {
      if (!f.full || !f.twin) continue;
      const full = fullOf(f);
      const L = built.filter((U) => U.fam === f && U.pipes.has(full));
      if (full && L.length) M.push({ f, full, L, like: likeOf(f, full), S: C.shapeOf(full) });
    }
    if (!M.length) return;
    const join = (k) => {
      if (k.L) return;
      for (const m of M) {
        if (!m.like(k)) continue;
        const S = C.shapeOf(k);
        if (
          !S ||
          !S.B.every((q) => m.S.B.some((b) => b.g === q.g && b.b === q.b && b.ty === q.ty && b.name === q.name))
        )
          return;
        k.L = m.L.map((U) => ({ U, V: U.V, p: U.V.map.get(m.full) }));
        for (const U of m.L) U.all.set(k, U.V.map.get(m.full));
        return;
      }
    };
    for (const k of H.pipes.values()) join(k);
    H.lateWants = (d) => !!d.fragment && M.some((m) => twinOf(m.f, d.label || ''));
    H.lateMod = (d) => M.some((m) => twinOf(m.f, d.label || ''));
    H.late = join;
  }
  function health() {
    let served = 0,
      miss = 0;
    const why = [];
    for (const U of built) {
      served += U.V.hit || 0;
      miss += U.V.gap || 0;
    }
    const total = served + miss,
      res = (state, w = why) => ({ state, served, total, why: w });
    if (rep.off || dead)
      return res('off', [
        rep.off === 'failed' && rep.why ? 'failed: ' + rep.why.split('\n')[0].slice(0, 120) : rep.off || 'failed',
      ]);
    if (!rep.ready) return res('off', ['not built yet']);
    for (const [k, u] of Object.entries(rep.u || {})) if (u.off) why.push(k + ' not folded: ' + u.off.slice(0, 80));
    if (!built.length)
      return users().some((u) => u.take || u.own === false) && !why.length
        ? {
            state: 'on',
            why: [],
            note:
              'copies built by ' +
              users()
                .map((u) => u.name || 'another part')
                .join(', '),
          }
        : res('off', why.length ? why : ['nothing folded']);
    for (const U of built) {
      const V = U.V,
        g = V.gap || 0,
        t = (V.hit || 0) + g;
      if (V.G.some((q) => q.q.M.lost)) why.push(U.key2 + ': values changed after use');
      else if (g && (!served || (t >= 8 && g > t * 0.1)))
        why.push(`${U.key2} missed ${Math.round((100 * g) / t)}% of frames${V.gapWhy ? ' (' + V.gapWhy + ')' : ''}`);
    }
    if (!served) return res('off', why.length ? why : ['no draw yet']);
    return res(why.length ? 'partial' : 'on');
  }
  return {
    health,
    set on(v) {
      on = !!v;
    },
    coverage,
    stats: () =>
      Object.fromEntries(
        built.map((U) => [
          U.key2,
          { live: U.V.live, miss: U.V.miss, ...(U.subs ? { shots: U.subs.reduce((n, V) => n + V.live, 0) } : {}) },
        ]),
      ),
    dev: cfg.keep ? { C, H, built, spare, step, quiet, camAt, famOf } : undefined,
    learn() {
      return (job ||= (async () => {
        try {
          await learn();
        } catch (e) {
          off('failed');
          rep.why = String(e?.stack || e).slice(0, 400);
          for (const U of built) for (const k of (U.all || U.V.map).keys()) k.L = null;
          built.length = 0;
        }
        for (const U of [...C.units.values(), ...fitted]) {
          if (!cfg.keep) {
            U.snaps = [];
            U.fit = null;
          }
        }
        for (const U of spare)
          if (!cfg.keep) {
            U.snaps = [];
            U.fit = null;
          }
        for (const U of built) {
          watchG(U.V.G);
          for (const V of U.subs || []) watchG(V.G);
        }
        if (!cfg.keep && !bank) {
          H.on = false;
          for (const [b, M] of H.mir) if (!keep.has(M)) H.mir.delete(b);
        }
        if (rep.off) {
          API.impl = null;
          fitted.length = 0;
        }
        API.done(!rep.off);
        if (built.length)
          H.pick = (k, s) => {
            try {
              return pick(k, s);
            } catch (e) {
              dead = true;
              rep.off = 'failed';
              warn('off:', e?.stack || e);
              return null;
            }
          };
        if (built.length && !rep.off)
          try {
            follow();
          } catch (e) {
            warn('late twins:', e?.message || e);
          }
        H.live = built.length > 0 || H.lazy.length > 0;
        rep.ready = 1;
        return built;
      })());
    },
  };
}
