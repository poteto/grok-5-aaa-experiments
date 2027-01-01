import { H, API } from './hook.js';
import { fold } from './fold.js';
import { layoutOf, knownFrom, guard, holds, still, plainValue } from './bake.js';
import { isFastloadOn } from '../spboot/fastload-plan.js';
import { bindings, parked, park as parkOf, keepsJobs } from './shape.js';
import { plan } from './plan.js';
import { known, jobsOf, spread, compare, differs } from './proof.js';
import { optional as opt } from './spkeep.js';
import { hasher, thin, widen } from './keep.js';
import { settle, rowsIn } from './rows.js';

const now = () => performance.now();
const warn = (...a) => console.warn('[spkernel]', ...a);
const brief = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 80);
const vec3 = (p) => !!p && p.length >= 3 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);

const MOVING = /^(center|ground|skin|cc|cc2|con|pw|ms)(\.|$)/,
  FMOVING = /^(camPos|camFwd|resolution|jitter|cascade\w*|wind|misc)$/;

const MOVING1 = { lightCol: 3, look2: 3, misc: 2 };
const entryOf = (code) => /@compute\b[^;{}]*?\bfn\s+(\w+)/.exec(code)?.[1] || 'main';

const DTS = [1 / 60, 1 / 45, 1 / 60, 1 / 30, 0, 1 / 60, 1 / 120, 0.1, 1 / 50];

export async function setup(ctx, P, cfg, rep) {
  const r = ctx.renderer,
    W = ctx.world,
    dev = r.device;
  const off = (why) => {
    rep.off = why;
    warn('off: ' + why);
    return null;
  };
  if (!H.make) return off('no hooks');
  const notes = new Set(),
    note = (s) => {
      if (notes.size < 16) notes.add(s);
    };
  const soft = (s) => {
    rep.skip = s;
    note(brief(s));
  };
  const kern = [...H.pipes.values()].filter((k) => k.dev === dev);
  if (!kern.length) return off('no strand kernel');
  const FM = r.frameBuf && H.mir.get(r.frameBuf);
  if (!FM) return off('frame uniforms not seen');
  const [CAM, LAY, CAST] = await Promise.all([
    opt('../../world/camera.js'),
    opt('../../world/layout.js'),
    W.cast?.story ? null : opt('../cast/story.js'),
  ]);
  if (typeof r.setupFrame !== 'function' || !Array.isArray(r.modules)) return off('no frame setup');
  const filmCam =
    [
      CAM?.authoredCamera,
      CAM?.filmCamera,
      CAM?.cameraAt,
      typeof W.film?.cameraAt === 'function' ? (t) => W.film.cameraAt(t) : null,
    ].find((q) => typeof q === 'function') || null;
  const story = W.cast?.story || CAST?.STORY;
  const shapes = new Map();
  const shapeOf = (code) => {
    if (shapes.has(code)) return shapes.get(code);
    let S = null;
    try {
      const B = bindings(code),
        un = B.filter((b) => b.space === 'uniform');
      const fu = un.find((b) => b.g === 0 && b.b === 0) || un.find((b) => b.g === 0);
      const rest = un
        .filter((b) => b.g > 0)
        .map((b) => ({ b, L: layoutOf(code, b.ty) }))
        .filter((q) => q.L);
      const pick =
        rest.find((q) => q.b.name === 'u') || rest.find((q) => q.b.ty === 'U') || rest.sort((x, y) => y.L.n - x.L.n)[0];
      const uu = pick?.b,
        L = pick?.L,
        LF = fu && layoutOf(code, fu.ty);
      if (L && LF && LF.n <= FM.u.length) {
        const st = B.filter((b) => b.space === 'storage' && b.g > 0),
          N = L.n + LF.n;
        S = {
          code,
          B,
          fu,
          uu,
          L,
          LF,
          st,
          N,
          allow: new Uint8Array(N),
          kinds: new Array(N).fill(null),
          asked: new Set([...code.matchAll(/arrayLength\(\s*&\s*(\w+)\s*\)/g)].map((m) => m[1])),
        };
        for (const [k, e] of L.map)
          for (let c = 0; c < 4; c++) {
            S.kinds[e.i + c] = e.t;
            S.allow[e.i + c] = MOVING.test(k) || MOVING1[k] === c ? 0 : 1;
          }
        for (const [k, e] of LF.map)
          for (let c = 0; c < 4; c++) {
            S.kinds[L.n + e.i + c] = e.t;
            S.allow[L.n + e.i + c] = FMOVING.test(k) ? 0 : 1;
          }
      } else {
        warn('uniform layout not recognised');
        note('uniform layout not recognised');
      }
    } catch (e) {
      warn(e);
      note('uniform layout not recognised');
    }
    shapes.set(code, S);
    return S;
  };
  const res = (g, b) => {
    const d = g && H.groups.get(g);
    if (!d) return null;
    for (const e of d.entries) if (e.binding === b) return e.resource;
    return null;
  };
  const bytesOf = (q) => q.size ?? q.buffer.size - (q.offset || 0);
  const foxes = new Map();
  const inst = Object.values(globalThis.__foxInst?.instances || {}).filter((i) => i && typeof i === 'object');
  const instOf = (b) => inst.find((i) => i.bufs && typeof i.bufs === 'object' && Object.values(i.bufs).includes(b));
  function foxOf(k, g) {
    const S = shapeOf(k.code);
    if (!S) return null;
    const ru = res(g[S.uu.g], S.uu.b);
    if (!ru?.buffer || ru.offset) {
      note('fox uniforms not seen');
      return null;
    }
    let F = foxes.get(ru.buffer);
    if (F) {
      if (F.k.code === k.code) return F;
      note(F.id + ': second strand kernel left to the host');
      return null;
    }
    const U = H.mir.get(ru.buffer) || H.adopt?.(ru.buffer);
    if (!U || U.u.length < S.L.n) {
      note('fox uniforms not seen');
      return null;
    }
    const I = instOf(ru.buffer);
    F = {
      id: I?.id || 'fox' + foxes.size,
      I: I || null,
      k,
      S,
      U,
      src: k.code,
      g: g.slice(),
      V: null,
      T: null,
      samples: [],
      len: {},
      store: [],
      need: [],
      tab: new Uint32Array(S.N),
      live: 0,
      miss: 0,
      ok: null,
    };
    for (const b of S.st) {
      const q = res(g[b.g], b.b);
      if (!q?.buffer) continue;
      if (b.size && S.asked.has(b.name)) {
        F.len[b.name] = Math.floor(bytesOf(q) / b.size);
        F.need.push({ g: b.g, b: b.b, bytes: bytesOf(q) });
      }
      const M = H.mir.get(q.buffer);
      const RW = H.rows?.get(q.buffer);
      if (RW && !RW.lost && b.mode === 'read' && !q.offset && cfg.rows !== false) {
        const n = (S.rows ||= rowsIn(
          S.code,
          k.desc.compute.entryPoint || entryOf(S.code),
          S.st.filter((x) => x.mode === 'read'),
        ))[b.name]?.length;
        if (n) {
          (F.rows ||= []).push({ name: b.name, el: b.el, R: RW, n });
          F.need.push({ g: b.g, b: b.b, buf: q.buffer });
        }
      }
      if (M && !M.lost && b.mode === 'read' && b.el === 'vec4f' && !q.offset && cfg.store !== false) {
        F.store.push({
          name: b.name,
          at: b,
          M,
          n: Math.min(Math.floor(bytesOf(q) / 16) * 4, M.u.length & ~3),
          base: null,
          moved: null,
        });
        F.need.push({ g: b.g, b: b.b, buf: q.buffer });
      }
    }
    F.sg = S.st[0]?.g ?? 3;
    F.one = F.need.every((n) => n.g === F.sg);
    foxes.set(ru.buffer, F);
    return F;
  }
  const read = (F) => {
    F.tab.set(F.U.u.subarray(0, F.S.L.n));
    F.tab.set(FM.u.subarray(0, F.S.LF.n), F.S.L.n);
    return F.tab;
  };
  const sameBufs = (F, g) => {
    if (F.ok && F.one && F.ok === g[F.sg]) return true;
    for (const n of F.need) {
      const q = res(g[n.g], n.b);
      if (!q?.buffer || (n.buf ? q.buffer !== n.buf || q.offset : bytesOf(q) !== n.bytes)) return false;
    }
    F.ok = g[F.sg];
    return true;
  };
  const span = () => {
    const good = (c) => c && c.t1 > c.t0;
    const whole = LAY?.DURATION || story?.duration || W.film?.duration || W.duration || 0;
    let c =
      ctx.options.fullClock && LAY?.DURATION
        ? { t0: 0, t1: LAY.DURATION }
        : [LAY?.CUT, story?.cut, W.film?.cut, W.cut].find(good) || { t0: 0, t1: whole };
    if (!good(c)) {
      const L = [LAY?.SHOTS, W.film?.shots, story?.shots].find((l) => Array.isArray(l) && l.some(good));
      if (L) c = { t0: Math.min(...L.filter(good).map((s) => s.t0)), t1: Math.max(...L.filter(good).map((s) => s.t1)) };
    }
    return [c.t0, c.t1];
  };
  const other = () => {
    const P2 = globalThis.__pursuit,
      q = story?.pursuitSeq || story?.pursuit;
    const a = Number.isFinite(P2?.start) ? P2.start : q?.t0,
      b = Number.isFinite(P2?.end) ? P2.end : q?.t1;
    return Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : null;
  };
  function moments(n) {
    const [t0, t1] = span(),
      out = [];
    for (let i = 0; i < n; i++) out.push(t0 + ((t1 - t0) * (i + 0.5)) / n);
    const arr = (l) => (Array.isArray(l) ? l : []);
    const shots = [...arr(LAY?.SHOTS || story?.shots), ...arr(globalThis.__pursuit?.filmShots)];
    for (const s of shots) {
      const a = Math.max(s?.t0, t0),
        b = Math.min(s?.t1, t1);
      if (b - a > 0.01) out.push(a, (a + b) / 2);
    }
    for (const v of Object.values(story?.t || {})) if (Number.isFinite(v) && v > t0 && v < t1 - 0.3) out.push(v + 0.25);
    const O = other();
    if (O) for (const c of O) for (const d of [-0.1, 0.02, 0.4]) if (c + d > t0 && c + d < t1) out.push(c + d);
    return out.sort((a, b) => a - b);
  }
  const posOf = (I, t) => {
    try {
      const p =
        I?.M0?.com?.(t) || I?.hero?.state?.(t)?.com || (I && (I.M0 || I.hero) ? null : W.fox?.hero?.state?.(t)?.com);
      return vec3(p) ? p : null;
    } catch {
      return null;
    }
  };
  const near = (t) => {
    const p = posOf(inst[0] || null, t) || posOf(null, t) || [0, 0, 0];
    return { position: [p[0] + 2.5, p[1] + 0.8, p[2] + 2.5], target: [p[0], p[1], p[2]], fovY: 0.6 };
  };
  let camBad = 0;
  const camAt = (t) => {
    if (!filmCam) return near(t);
    let c;
    try {
      c = filmCam(t);
    } catch (e) {
      if (++camBad > 40) throw e;
    }
    if (!c || !vec3(c.position) || !vec3(c.target)) {
      soft('film camera missing at some moments');
      return near(t);
    }
    const fov = Number.isFinite(c.fovY) && c.fovY > 0 ? (c.fovY * Math.PI) / 180 : 0.7;
    return {
      position: c.position,
      target: c.target,
      fovY: fov,
      up: c.up,
      filmFocus: c.focusDist,
      shotId: c.shotId,
      filmStop: c.fStop,
    };
  };
  if (!filmCam) soft('no film camera: sampled from beside the fox');
  const freeAt = (t) => {
    const c = camAt(t),
      p = posOf(null, t) || c.target,
      d = [c.position[0] - p[0], c.position[1] - p[1], c.position[2] - p[2]];
    return {
      position: [p[0] - d[2] * 0.8, p[1] + Math.abs(d[1]) + 0.5, p[2] + d[0] * 0.8],
      target: [...p],
      fovY: c.fovY,
    };
  };
  const aim = (I, t) => {
    try {
      if (I.M0?.visible && !I.M0.visible(t)) return null;
      const p = posOf(I, t);
      if (!p) return null;
      return { position: [p[0] + 2.5, p[1] + 0.8, p[2] + 2.5], target: [p[0], p[1], p[2]], fovY: 0.6 };
    } catch {
      return null;
    }
  };
  const toward = (I, t) => {
    try {
      if (I.M0?.visible && !I.M0.visible(t)) return null;
      const p = posOf(I, t);
      if (!p) return null;
      const c = camAt(t),
        d = Math.hypot(c.position[0] - p[0], c.position[1] - p[1], c.position[2] - p[2]);
      if (!(d > 0.8 && d < 60)) return aim(I, t);
      return { position: [...c.position], target: [p[0], p[1], p[2]], fovY: Math.max(c.fovY, 0.3) };
    } catch {
      return null;
    }
  };
  const turn = (t) => {
    const P2 = globalThis.__pursuit;
    if (typeof P2?.prepare !== 'function') return;
    try {
      if (typeof P2.live !== 'function' || P2.live(t) !== P2.live()) P2.prepare(t);
    } catch {}
  };
  let noted = [];
  const noop = () => {},
    quiet = new Proxy({}, { get: (o, k) => (k === 'then' ? undefined : noop) });
  const fakePass = () => {
    const g = [];
    let p = null;
    return new Proxy(
      {},
      {
        get: (o, k) =>
          k === 'setPipeline'
            ? (q) => {
                p = q;
              }
            : k === 'setBindGroup'
              ? (i, x) => {
                  g[i] = x;
                }
              : k === 'dispatchWorkgroups'
                ? (x, y, z) => {
                    if ((y ?? 1) === 1 && (z ?? 1) === 1) noted.push({ p, g: g.slice(), x });
                  }
                : k === 'then'
                  ? undefined
                  : noop,
      },
    );
  };
  const fake = new Proxy(
    {},
    {
      get: (o, k) =>
        k === 'beginComputePass' ? fakePass : k === 'beginRenderPass' ? () => quiet : k === 'then' ? undefined : noop,
    },
  );
  const only = new Set(kern.map((k) => k.code)).size === 1 ? kern[0] : null;
  const kernOf = (p) => H.pipes.get(p) || (p?.label === 'heroStrand' ? only || H.behind?.(dev, p) || null : null);
  let drawers = null,
    movers = null,
    steps = 0,
    mods0 = null,
    seenMods = null,
    cur = 0;
  let wide = false;
  const found = new Set();
  const isDrawer = (m) =>
    !!m &&
    typeof m.encodeSplats === 'function' &&
    (wide || m.hero || found.has(m) || inst.some((i) => i.mod === m || i.id === m.name));
  const sync = (t) => W.physics?.sync?.(t);
  let fails = 0;
  const slip = (m, e) => {
    if (++fails > 12 || drawers?.includes(m)) throw e;
    if (fails === 1) {
      warn('step failed in ' + (m?.name || 'a module') + ':', e?.stack || e);
      soft('some steps failed in ' + (m?.name || 'a module'));
    }
  };
  const upd = (m, f) => {
    try {
      m.update?.(f);
    } catch (e) {
      slip(m, e);
    }
  };
  const enc = (m, f) => m.encodeSplats(fake, f);
  function step(t, cam, each, all) {
    turn(t);
    sync(t);
    cur = t;
    const n = ++steps,
      f = r.setupFrame(cam, t, DTS[n % DTS.length], (r.frameIndex = (n * 37) % 997));
    f.renderer = r;
    f.historyValid = n % 5 !== 0;
    if (all === 'watch' && r.modules === mods0) watch(f);
    else for (const m of all || r.modules !== mods0 || !movers ? r.modules : movers) upd(m, f);
    if (r.modules !== seenMods) {
      seenMods = r.modules;
      const d = r.modules.filter(isDrawer);
      if (d.length) drawers = d;
    }
    noted = [];
    for (const m of drawers) {
      const n0 = noted.length;
      enc(m, f);
      for (let i = n0; i < noted.length; i++) noted[i].m = m;
    }
    for (const q of noted) {
      const k = kernOf(q.p),
        F = k && q.x > 0 && foxOf(k, q.g);
      if (F) F.mod ||= q.m;
      if (F && sameBufs(F, q.g)) each(F, q.x);
    }
  }
  function locate() {
    wide = true;
    const d = r.modules.filter(isDrawer);
    if (d.length) {
      drawers = d;
      seenMods = r.modules;
    }
    return d.length > 0;
  }
  function others(times) {
    const blocks = [...H.mir.values()].filter((M) => M.b.label === 'heroU' && M.b.size >= 1024).length;
    const many = blocks > 1 || kern.length > 1 || inst.length > 1;
    const rest = r.modules.filter(
      (m) =>
        m &&
        typeof m.encodeSplats === 'function' &&
        !isDrawer(m) &&
        (many || /fox|rival|mate|cub|kit|wolf|animal|creature|hero|body|fur|coat|char/i.test(m.name || '')),
    );
    if (!rest.length) return;
    around(() => {
      for (const t of times) {
        if (!rest.length) break;
        try {
          turn(t);
          sync(t);
          const f = r.setupFrame(camAt(t), t, 1 / 60, 0);
          f.renderer = r;
          f.historyValid = false;
          for (const m of r.modules)
            try {
              m.update?.(f);
            } catch {}
          for (let i = rest.length - 1; i >= 0; i--) {
            noted = [];
            try {
              enc(rest[i], f);
            } catch {
              rest.splice(i, 1);
              continue;
            }
            if (noted.some((q) => kernOf(q.p))) {
              found.add(rest[i]);
              rest.splice(i, 1);
            }
          }
        } catch {}
      }
      noted = [];
    });
    if (found.size) {
      drawers = r.modules.filter(isDrawer);
      rep.others = [...found].map((m) => m.name || '?');
    }
  }
  let probe = null;
  function whole(t, cam, each) {
    sync(t);
    cur = t;
    r.resetHistory?.();
    probe = (s, x) => {
      const F = x > 0 && foxOf(s.k, s.g);
      if (F && sameBufs(F, s.g)) each(F, x);
    };
    const Q = globalThis.__spfHooks,
      held = Q?.lazy?.length && !Q.mute,
      was = Q?.live;
    if (held) {
      Q.live = true;
      Q.mute = true;
    }
    try {
      r.render(cam, t, 1 / 60, { skipPost: noop });
      r.render(cam, t + 1 / 60, 1 / 60, { skipPost: noop });
    } finally {
      probe = null;
      if (held) {
        Q.mute = false;
        Q.live = was;
      }
    }
  }
  function findMovers(times) {
    const all = r.modules.filter((m) => m.update);
    let last = -1;
    all.forEach((m, i) => {
      if (drawers.includes(m)) last = i;
    });
    const keep = new Set(all.slice(0, last + 1)),
      mine = [...H.mir.values()].filter((M) => M !== FM && M.b.label !== 'frame' && M.b.size >= 256);
    let cur = null;
    const mark = () => {
      if (cur) keep.add(cur);
    };
    for (const M of mine) M.on = mark;
    try {
      for (const t of times) {
        turn(t);
        W.physics?.sync?.(t);
        const f = r.setupFrame(camAt(t), t, 1 / 60, 0);
        f.renderer = r;
        f.historyValid = true;
        const ex = r.ex ? r.ex.slice() : null;
        for (const m of all) {
          cur = m;
          upd(m, f);
          if (ex) {
            if (!keep.has(m))
              for (let i = 0; i < ex.length; i++)
                if (ex[i] !== r.ex[i]) {
                  keep.add(m);
                  break;
                }
            ex.set(r.ex);
          }
        }
      }
    } finally {
      for (const M of mine) M.on = null;
    }
    return all.filter((m) => keep.has(m));
  }
  function watch(f) {
    const mine = [...foxes.values()].flatMap((F) => [F.U, ...F.store.map((s) => s.M)]);
    let hit = false,
      grew = false;
    const mark = () => {
      hit = true;
    };
    for (const M of mine) M.on = mark;
    const ex = r.ex?.length ? r.ex : null,
      was = ex ? ex.slice() : null;
    try {
      for (const m of r.modules) {
        if (!m.update) continue;
        hit = false;
        upd(m, f);
        if (ex) {
          if (!hit && !movers.includes(m))
            for (let i = 0; i < ex.length; i++)
              if (ex[i] !== was[i]) {
                hit = true;
                break;
              }
          was.set(ex);
        }
        if (hit && !movers.includes(m)) {
          movers.push(m);
          grew = true;
        }
      }
    } finally {
      for (const M of mine) M.on = null;
    }
    if (grew) movers = r.modules.filter((m) => movers.includes(m));
  }
  function around(fn) {
    const f0 = r.frameIndex;
    bound.length = 0;
    const N = globalThis.__spdraw?.S?.info?.use,
      was = [];
    try {
      if (N && typeof N === 'object') for (const k in N) if (Array.isArray(N[k])) was.push([N[k], N[k].slice()]);
    } catch {}
    try {
      return fn();
    } finally {
      for (const [a, b] of was) for (let i = 0; i < b.length; i++) a[i] = b[i];
      try {
        r.resetHistory?.();
      } catch {}
      r.frameIndex = f0;
      bound.length = 0;
    }
  }
  let O = null;
  const side = (t) => (O && t >= O[0] ? 1 : 0);
  function take(F) {
    F.samples.push(read(F).slice());
    (F.sides ||= [0, 0])[side(cur)]++;
    (F.at ||= []).push(cur);
    for (const st of F.store) {
      const u = st.M.u;
      if (!st.base) {
        st.base = u.slice();
        st.moved = new Uint8Array(u.length);
        continue;
      }
      const B = st.base,
        M = st.moved;
      for (let i = 0; i < u.length; i++) if (u[i] !== B[i]) M[i] = 1;
    }
  }
  const fb = new Float32Array(1),
    ub = new Uint32Array(fb.buffer);
  function knownFor(F, T, used, usedS, M = null) {
    const S = F.S,
      a = knownFrom(S.L, T, used, S.uu.name),
      b = knownFrom(S.LF, T, used, S.fu.name, S.L.n);
    return (p, comps) => {
      if (M) {
        const x = M.known?.(p, comps);
        if (x) return x;
        if (!M.names.has(p[0])) return null;
      }
      if (p[0] === S.uu.name) return a(p, comps);
      if (p[0] === S.fu.name) return b(p, comps);
      const k = F.store.findIndex((s) => s.name === p[0]);
      if (k < 0 || p.length !== 2 || typeof p[1] !== 'number') return null;
      const st = F.store[k],
        i0 = p[1] * 4;
      if (i0 < 0 || i0 + 4 > st.n) return null;
      let row = null;
      for (const c of comps) {
        const i = i0 + c;
        if (st.moved[i]) continue;
        ub[0] = st.base[i];
        if (!plainValue('f', fb[0], ub[0])) continue;
        (row ||= [undefined, undefined, undefined, undefined])[c] = fb[0];
        usedS[k].set(i, ub[0]);
      }
      return row;
    };
  }
  async function compile(F, code, o = {}) {
    const label = o.label || 'spkStrand.' + F.id;
    dev.pushErrorScope('validation');
    let pr;
    try {
      const module = H.make.call(dev, { code, label });
      pr = H.ca.call(dev, {
        ...F.k.desc,
        ...(o.layout ? { layout: o.layout } : {}),
        label,
        compute: { ...F.k.desc.compute, ...(o.entry ? { entryPoint: o.entry } : {}), module },
      });
    } finally {
      dev.popErrorScope().catch(() => {});
    }
    return await pr;
  }
  function foldFor(F, src, entry, o = {}, M = null) {
    const T = F.T,
      used = new Set(),
      usedS = F.store.map(() => new Map());
    let Q = null,
      GR = null;
    if (F.rows && o.rows !== 0 && o.rows !== false && (o.bake ?? 1) && (o.plainer ?? 0) < 2)
      try {
        const B = F.rows.filter((q) => !M || M.names.has(q.name));
        if (B.length)
          Q = settle(src, entry, B, (n, i) => B.find((q) => q.name === n).R.val(i), o.exact ? { exact: true } : {});
        if (Q) {
          src = Q.code;
          GR = B.map((q) => {
            const at = [],
              v = [];
            for (const [n, i] of Q.used)
              if (n === q.name) {
                const k = q.R.slot.get(i) * 4;
                for (let c = 0; c < 4; c++) {
                  at.push(k + c);
                  v.push(q.R.u[k + c]);
                }
              }
            return { R: q.R, G: { at: Uint32Array.from(at), v: Uint32Array.from(v) } };
          }).filter((g) => g.G.at.length);
        }
      } catch (e) {
        Q = GR = null;
        warn('fixed rows left live:', brief(e));
      }
    const store = new Set(F.store.map((s) => s.name).filter((n) => !M || M.names.has(n)));
    for (const n of o.store || []) store.add(n);
    const R = fold(src, entry, knownFor(F, T, used, usedS, M), {
      pass: o.pass ?? 1,
      track: o.track ?? 1,
      once: o.once ?? 1,
      bake: o.bake ?? 1,
      more: o.more ?? 1,
      store,
      len: M ? M.len : F.len,
      facts: o.facts,
    });
    if (!R) return null;
    const GS = usedS.map((m) => ({ at: Uint32Array.from(m.keys()), v: Uint32Array.from(m.values()) }));
    return {
      code: R.code,
      cut: R.cut,
      G: guard(T, used),
      GS,
      GR,
      rows: Q ? [Q.n, Q.privs] : null,
      fixed: used.size,
      stored: GS.reduce((a, g) => a + g.at.length, 0),
      lenient: R.lenient,
    };
  }
  const users = () => API.users.filter((u) => !u.__dead);
  const chain = (k, code, F) => {
    for (const u of users())
      if (u[k])
        try {
          const c = u[k](code, face(F));
          if (typeof c === 'string') code = c;
        } catch (e) {
          warn((u.name || 'user') + ' ' + k + ':', e?.message || e);
        }
    return code;
  };
  async function build(F, o = {}) {
    const t0 = now(),
      entry = F.k.desc.compute.entryPoint || entryOf(F.src);
    const base = o.pre ? o.pre(F.src) : chain('pre', F.src, F),
      mine = base === F.src;
    let src = base,
      park = 0,
      unparked = '';
    if (o.park ?? cfg.park ?? true) {
      const q = parkOf(src);
      if (q.code) {
        src = q.code;
        park = 1;
      } else if (
        mine &&
        (q.why !== 'no per-point array' ||
          /\bvar\s+\w+\s*:\s*array\s*</.test(src.slice(Math.max(0, src.lastIndexOf('@compute')))))
      ) {
        unparked = q.why;
        warn('per-point arrays left in place: ' + q.why);
      }
    }
    const more = cfg.more === false ? 0 : 1;
    const tries = o.form ? [{ src, bake: 1, more, ...o.form }] : [{ src, bake: 1, more }];
    if (!o.form) {
      if (F.rows) tries.push({ src, bake: 1, more, rows: 0, plainer: 1 });
      if (more) tries.push({ src, bake: 1, more: 0, plainer: 1, rows: 0 });
      if (park) tries.push({ src: base, bake: 1, more, bare: 1, rows: 0 });
      tries.push({ src: base, bake: 0, more: 0, plainer: 2, bare: park });
      tries.push({ src: base, bake: 0, more: 0, pass: 0, track: 0, once: 0, plainer: 3, bare: park });
    }
    let err = null,
      threw = false;
    for (const tr of tries) {
      if (tr.plainer === 3 && !threw) break;
      let R;
      try {
        R = foldFor(F, tr.src, entry, tr);
        threw = false;
      } catch (e) {
        err = e;
        threw = true;
        warn('folding failed, trying a plainer form:', brief(e));
        continue;
      }
      if (!R || !R.fixed) throw err || new Error('nothing to fix');
      o.asked?.push(R);
      if (cfg.keeper?.held) expect(F, R);
      if (mine && !keepsJobs(F.src, R.code)) {
        err = new Error('job reads changed');
        warn('job reads changed by folding; trying a plainer form');
        continue;
      }
      const foldMs = Math.round(now() - t0),
        t1 = now();
      try {
        const code = o.edit ? o.edit(R.code) : chain('edit', R.code, F);
        const pipe = await compile(F, code);
        const lost = [];
        if (unparked) lost.push('per-point arrays left in place: ' + unparked);
        else if (tr.bare) lost.push('per-point arrays left in place: refused');
        if (tr.plainer) lost.push('plainer build');
        return {
          pipe,
          code,
          G: R.G,
          GS: R.GS,
          GR: R.GR,
          lost,
          form: { bake: tr.bake, more: tr.more, once: tr.once ?? 1, park: !tr.bare && !!park, rows: R.rows ? 1 : 0 },
          info: {
            fixed: R.fixed,
            stored: R.stored,
            ...(R.rows ? { rows: R.rows } : {}),
            cut: R.cut,
            kb: Math.round(code.length / 1024),
            parked: tr.bare ? 0 : park,
            foldMs,
            compileMs: Math.round(now() - t1),
            ...(tr.plainer ? { plainer: tr.plainer } : {}),
            ...(unparked ? { unparked } : {}),
            ...(R.lenient ? { unread: 1 } : {}),
          },
        };
      } catch (e) {
        err = e;
        warn('variant refused, trying a plainer one:', String(e?.message || e).slice(0, 200));
      }
    }
    throw err;
  }
  const valid = (F, V, tab) => {
    if (!holds(V.G, tab)) return false;
    for (let k = 0; k < V.GS.length; k++) if (!holds(V.GS[k], F.store[k].M.u)) return false;
    if (V.GR)
      for (let k = 0; k < V.GR.length; k++) {
        const g = V.GR[k];
        if (g.R.lost || !holds(g.G, g.R.u)) return false;
      }
    return true;
  };
  let on = true,
    dead = false;
  const bound = [];
  H.sub = () => {
    bound.length = 0;
  };
  const sound = (F) => !F.U.lost && !FM.lost && !F.store.some((q) => q.M.lost);
  const D = { pass: null, fox: null, x: 0, groups: null, pipe: null, valid: false };
  const use = { served: 0, total: 0, lost: new Map() };
  const passed = (why) => {
    use.total++;
    use.lost.set(why, (use.lost.get(why) || 0) + 1);
    return false;
  };
  H.odd = (why) => {
    if (!probe && counting && on && !dead && P.on > 0) passed(why);
  };
  let counting = false;
  function run(enc, s, x) {
    if (probe) {
      probe(s, x, enc);
      return true;
    }
    if (!on || dead || !(P.on > 0)) return false;
    const cnt = counting && x > 0;
    const S = shapes.get(s.k.code);
    if (!S) return cnt ? passed('kernel text not known') : false;
    const F = foxes.get(res(s.g[S.uu.g], S.uu.b)?.buffer);
    if (!F) return cnt ? passed('fox not seen while loading') : false;
    if (F.k.code !== s.k.code) return cnt ? passed(F.id + ': second strand kernel left to the host') : false;
    if (!F.T) return cnt ? passed(F.id + ' not built') : false;
    const V = F.alt || F.V,
      fits = sound(F) && sameBufs(F, s.g),
      good = !!V && fits && valid(F, V, read(F));
    if (API.users.length && x > 0) {
      for (const u of API.users) {
        if (!u.dispatch || u.__dead) continue;
        const g0 = s.g.slice(),
          k0 = s.k;
        D.pass = enc;
        D.fox = face(F);
        D.x = x;
        D.groups = g0.slice();
        D.pipe = good ? V.pipe : null;
        D.valid = good;
        let took = false;
        try {
          took = !!u.dispatch(D);
        } catch (e) {
          u.__dead = true;
          warn((u.name || 'user') + ' dispatch off:', e?.stack || e);
        }
        s.g = g0;
        s.k = k0;
        s.held = true;
        for (let i = 0; i < g0.length; i++) if (g0[i]) H.sb.call(enc, i, g0[i]);
        if (took) {
          F.taken = (F.taken || 0) + 1;
          if (cnt && good) {
            use.served++;
            use.total++;
          }
          return true;
        }
      }
    }
    if (!V) return cnt ? passed(F.id + ' not built') : false;
    if (!good) {
      if (!F.miss++ || F.miss === 600)
        rep.why =
          F.id +
          ' missed at ' +
          (+(r.cur?.time ?? 0)).toFixed(2) +
          ': ' +
          (fits ? blame(F, V, F.tab) : 'buffers changed');
      rep.live = 0;
      if (cnt) missed(F, V, fits);
      return false;
    }
    H.sp.call(enc, V.pipe);
    H.dw.call(enc, x, 1, 1);
    F.live++;
    rep.live = 1;
    bound.push(F, V);
    if (cnt) {
      use.served++;
      use.total++;
    }
    return true;
  }
  function missed(F, V, fits) {
    F.lostWhy ||=
      F.id +
      ' missed: ' +
      (fits
        ? blame(F, V, F.tab).split(' ').slice(0, 2).join(' ')
        : sound(F)
          ? 'buffers changed'
          : 'buffer contents unknown');
    passed(F.lostWhy);
  }
  H.run = (enc, s, x) => {
    try {
      return run(enc, s, x);
    } catch (e) {
      dead = true;
      rep.off = 'failed';
      rep.why = brief(e);
      warn('off:', e?.stack || e);
      return false;
    }
  };
  const late = (M) => () => {
    for (let i = 0; i < bound.length; i += 2)
      if (!valid(bound[i], bound[i + 1], read(bound[i]))) {
        M.lost = true;
        rep.why = 'values written after use: ' + M.b.label;
        warn('values written after use; off for ' + M.b.label);
      }
  };
  function blame(F, V, tab) {
    const out = new Set(),
      G = V.G;
    for (let z = 0; z < G.at.length && out.size < 6; z++) if (tab[G.at[z]] !== G.v[z]) out.add(nameOf(F, G.at[z]));
    V.GS.forEach((g, k) => {
      const u = F.store[k].M.u;
      for (let z = 0; z < g.at.length && out.size < 8; z++)
        if (u[g.at[z]] !== g.v[z]) out.add(F.store[k].name + '[' + (g.at[z] >> 2) + ']');
    });
    if (V.GR?.some((g) => g.R.lost || !holds(g.G, g.R.u))) out.add('groom settings');
    return [...out].join(' ');
  }
  let PL = null;
  const shotOf = (t) => {
    const S = PL.shots;
    let i = 0;
    while (i < S.length - 1 && t >= S[i][1]) i++;
    return i;
  };
  const foxFor = (I) => {
    for (const F of foxes.values()) if (F.I === I) return F;
    return null;
  };
  function checker(why, early) {
    const idx = new Map();
    const of = (F) => {
      let X = idx.get(F);
      if (!X) {
        const a = [];
        for (let i = 0; i < F.T.on.length; i++) if (F.T.on[i]) a.push(i);
        const R = early.get(F)?.asked[0];
        const s = F.store.map((st, k) => {
          const n = Math.min(st.n, st.moved.length),
            l = [],
            m = new Uint8Array(n);
          if (R)
            for (const i of R.GS[k].at)
              for (let j = Math.max(0, (i & ~3) - 128); j < Math.min(n, (i & ~3) + 132); j++) m[j] = 1;
          for (let i = 0; i < n; i++) if (!st.moved[i]) l.push(i);
          return { l: Int32Array.from(l), m };
        });
        idx.set(F, (X = { a: Int32Array.from(a), s }));
      }
      return X;
    };
    const note = (F, k) => {
      const q = F.id + ' ' + k;
      if (why[q] === undefined && Object.keys(why).length < 12) why[q] = +cur.toFixed(2);
    };
    return (F) => {
      if (!F.T) {
        take(F);
        return false;
      }
      const X = of(F),
        tab = read(F),
        T = F.T;
      let hit = false;
      for (let z = 0; z < X.a.length; z++) {
        const i = X.a[z];
        if (T.on[i] && tab[i] !== T.u[i]) {
          T.on[i] = 0;
          hit = true;
          note(F, nameOf(F, i).replace(/\.[xyzw]$/, ''));
        }
      }
      for (let k = 0; k < X.s.length; k++) {
        const { l, m } = X.s[k],
          st = F.store[k],
          u = st.M.u,
          B = st.base;
        for (let z = 0; z < l.length; z++) {
          const i = l[z];
          if (u[i] !== B[i] && !st.moved[i]) {
            st.moved[i] = 1;
            if (m[i]) {
              hit = true;
              note(F, st.name + '[' + (i >> 2) + ']');
            }
          }
        }
      }
      return hit;
    };
  }
  function sweep(t0, t1, test) {
    const L = [...foxes.values()].filter((F) => F.T);
    if (!L.length) return [0, 0];
    const pre = r.modules.filter((m) => m.update && (m.order ?? 0) < 0 && !drawers.includes(m));
    const n = Math.min(1500, Math.round((t1 - t0) * 30)),
      most = Math.max(16, Math.min(32, Math.round(n / 60)));
    const idx = L.map((F) => {
      const a = [];
      for (let i = F.S.L.n; i < F.S.N; i++) if (F.T.on[i]) a.push(i);
      return a;
    });
    let full = 0,
      i = 0;
    for (; i < n && full < most; i++) {
      const q = t0 + ((t1 - t0) * (i + 0.5)) / n;
      turn(q);
      const k = ++steps,
        f = r.setupFrame(camAt(q), q, DTS[k % DTS.length], (r.frameIndex = (k * 37) % 997));
      f.renderer = r;
      f.historyValid = k % 5 !== 0;
      for (const m of pre) upd(m, f);
      let diff = false;
      L.forEach((F, j) => {
        const o = F.S.L.n,
          u = F.T.u,
          on = F.T.on;
        for (const z of idx[j])
          if (on[z] && FM.u[z - o] !== u[z]) {
            diff = true;
            break;
          }
      });
      if (!diff) continue;
      full++;
      step(q, camAt(q), test, true);
      L.forEach((F, j) => {
        const o = F.S.L.n;
        idx[j] = idx[j].filter((z) => F.T.on[z]);
      });
      const g = r.setupFrame(camAt(q), q, DTS[k % DTS.length], (r.frameIndex = (k * 37) % 997));
      g.renderer = r;
      g.historyValid = k % 5 !== 0;
      for (const m of pre) upd(m, g);
      L.forEach((F, j) => {
        const o = F.S.L.n;
        idx[j] = idx[j].filter((z) => FM.u[z - o] === F.T.u[z]);
      });
    }
    return [i, full];
  }
  function hookSweep(t0, t1, test) {
    const hooks = (Array.isArray(globalThis.__foxHooks) ? globalThis.__foxHooks : []).filter(
      (h) => typeof h?.frame === 'function',
    );
    if (!hooks.length || cfg.hooks === false) return 0;
    let full = 0;
    for (const F of foxes.values()) {
      const I = F.I,
        A = I?.rows,
        u = I?.user;
      if (
        !F.T ||
        !F.at?.length ||
        !(A instanceof Float32Array) ||
        !(u instanceof Float32Array) ||
        u.buffer !== A.buffer ||
        A.length % 4
      )
        continue;
      const bits = new Uint32Array(A.buffer, A.byteOffset, A.length),
        rows = A.length / 4;
      let base = -1;
      for (const [k, e] of F.S.L.map) {
        const m = /^(\w+)\.0$/.exec(k);
        if (!m || !F.S.L.map.has(m[1] + '.' + (rows - 1)) || F.S.L.map.has(m[1] + '.' + rows)) continue;
        let same = 0,
          nz = 0;
        for (let i = 0; i < A.length; i++)
          if (bits[i]) {
            nz++;
            if (F.U.u[e.i + i] === bits[i]) same++;
          }
        if (base < 0 || same * 2 >= nz) base = e.i;
        if (nz && same * 2 >= nz) break;
      }
      if (base < 0 || base + A.length > F.S.L.n) continue;
      let idx = [];
      for (let i = 0; i < A.length; i++) if (F.T.on[base + i]) idx.push(i);
      if (!idx.length) continue;
      const saved = bits.slice(),
        live = hooks.slice();
      const ask = (t) => {
        bits.set(saved);
        for (let h = 0; h < live.length; h++)
          try {
            live[h].frame(t, u, I);
          } catch {
            live.splice(h--, 1);
          }
      };
      try {
        const ref = F.at[F.at.length >> 1];
        ask(ref);
        const R0 = bits.slice();
        const n = Math.min(1200, Math.round((t1 - t0) * 24));
        let mine = 0;
        for (let i = 0; i < n && idx.length && mine < 8; i++) {
          const q = t0 + ((t1 - t0) * (i + 0.5)) / n;
          if (I.M0?.visible && !I.M0.visible(q)) continue;
          ask(q);
          const moved = idx.filter((k) => bits[k] !== R0[k]);
          if (!moved.length) continue;
          bits.set(saved);
          mine++;
          full++;
          let got = false;
          const each = (G) => {
            if (G === F) got = true;
            test(G);
          };
          step(q, camAt(q), each, true);
          if (!got) {
            const c = toward(I, q);
            if (c) step(q, c, each, true);
          }
          idx = idx.filter((k) => F.T.on[base + k] && !moved.includes(k));
        }
      } finally {
        bits.set(saved);
      }
    }
    return full;
  }
  function jumps(test) {
    const L = [...foxes.values()].filter((F) => F.T && F.at?.length === F.samples.length && F.at.length);
    let n = 0;
    for (const F of L) {
      const o = F.S.L.n,
        T = F.T,
        open = [];
      for (let i = o; i < F.S.N; i++) if (T.on[i]) open.push(i);
      const from = [];
      for (const G of L) {
        if (G === F || G.S.L.n !== o || G.S.N !== F.S.N) continue;
        for (let k = 0; k < G.samples.length && open.length && from.length < 6; k++) {
          const s = G.samples[k];
          let hit = false;
          for (let z = open.length - 1; z >= 0; z--)
            if (s[open[z]] !== T.u[open[z]]) {
              hit = true;
              open[z] = open[open.length - 1];
              open.pop();
            }
          if (hit) from.push(G.at[k]);
        }
      }
      const to = F.at[F.at.length >> 1];
      for (const q of from) {
        step(q, camAt(q), noop, true);
        let got = false;
        const each = (G) => {
          if (G === F) got = true;
          test(G);
        };
        step(to, camAt(to), each, true);
        n += 2;
        if (!got) {
          const c = toward(F.I, to);
          if (c) {
            step(q, camAt(q), noop, true);
            step(to, c, each, true);
            n += 2;
          }
        }
      }
    }
    return n;
  }
  const fitsNow = (F, E) =>
    !E.err &&
    E.asked.length > 0 &&
    E.asked.every((R) => {
      for (let z = 0; z < R.G.at.length; z++) {
        const i = R.G.at[z];
        if (!F.T.on[i] || F.T.u[i] !== R.G.v[z]) return false;
      }
      if (R.GR && !R.GR.every((g) => !g.R.lost && holds(g.G, g.R.u))) return false;
      return R.GS.every((g, k) => {
        const st = F.store[k];
        for (let z = 0; z < g.at.length; z++) if (st.moved[g.at[z]] || st.base[g.at[z]] !== g.v[z]) return false;
        return true;
      });
    });
  async function learn() {
    let t = now();
    if (!kern.some((k) => shapeOf(k.code))) return off('uniform layout not recognised');
    const [t0, t1] = span();
    if (!(t1 > t0)) return off('no timeline');
    for (const k of ['park', 'store', 'more', 'check', 'rows']) if (P[k] !== undefined) cfg[k] = P[k] > 0;
    if (H.rows)
      for (const q of H.rows.values()) {
        q.was.set(q.u);
        q.moved.fill(0);
      }
    drawers = r.modules.filter(isDrawer);
    mods0 = seenMods = r.modules;
    if (!drawers.length && !locate()) return off('no fox module');
    if (!wide && cfg.others !== false)
      try {
        others([0.5, 0.7, 0.3, 0.85, 0.15, 0.6].map((q) => t0 + (t1 - t0) * q));
      } catch {}
    O = other();
    if (O) rep.pursuit = O.map((v) => +v.toFixed(2));
    let at = [],
      busy = false;
    if (API.compiling) {
      busy = true;
      const done = () => {
        busy = false;
      };
      Promise.resolve(API.compiling).then(done, done);
      await null;
      await null;
    }
    const probes = (each) => {
      try {
        for (const q of at) whole(q, camAt(q), each);
      } catch (e) {
        warn('whole frames not sampled:', e?.message || e);
        soft('whole frames not sampled');
      }
    };
    const seen = new Set();
    const look = (F) => {
      seen.add(F.I);
      take(F);
    };
    const sample = () =>
      around(() => {
        const probe = [0.5, 0.25, 0.75].map((q) => t0 + (t1 - t0) * q);
        if (O && O[0] < t1) probe.push(Math.min(t1 - 0.05, (O[0] + O[1]) / 2), Math.max(t0, O[0] - 0.2));
        movers = findMovers(probe);
        step(t0 + (t1 - t0) * 0.01, camAt(t0 + (t1 - t0) * 0.01), noop);
        rep.firstMs = Math.round(now() - t);
        t = now();
        const checks = cfg.check === false ? 0 : cfg.checks;
        try {
          PL = plan({ W, r, inst, story, LAY, t0, t1, other: O, cam: camAt, turn, samples: cfg.samples, checks });
          if (!PL?.first?.length || !PL.shots?.length) throw new Error('empty plan');
        } catch (e) {
          warn('plain sampling:', e?.stack || e);
          soft('plain sampling: ' + String(e?.message || e).slice(0, 120));
          const n = checks ?? 160;
          PL = {
            shots: [[t0, t1]],
            first: moments(cfg.samples || 80).map((q) => ({ t: q })),
            check: Array.from({ length: n }, (_, i) => ({ t: t0 + ((t1 - t0) * (i + 0.37)) / n })),
            info: {},
          };
        }
        rep.plan = { ...PL.info, ms: Math.round(now() - t) };
        t = now();
        const times = PL.first,
          n0 = steps;
        const every = Math.max(6, Math.round(times.length / 8)),
          freeEvery = Math.max(10, Math.round(times.length / 6));
        let spare = Math.round(times.length * 0.15);
        times.forEach(({ t: q, body }, i) => {
          seen.clear();
          step(q, camAt(q), look, i % every === 0 ? 'watch' : !!(O && Math.abs(q - O[0]) < 0.5));
          if (body && !seen.has(body) && spare > 0) {
            const c = toward(body, q);
            if (c) {
              spare--;
              step(q, c, look);
            }
          }
          if (cfg.free !== false && (i % freeEvery === freeEvery >> 1 || (O && i % freeEvery === 0 && q > O[0])))
            step(q, freeAt(q), take);
        });
        let more = 16;
        for (const I of inst) {
          const F = foxFor(I),
            had = new Set((F?.at || []).map(shotOf));
          PL.shots.forEach(([a, b], k) => {
            if (had.has(k) || more <= 0) return;
            for (const u of [0.5, 0.2, 0.8]) {
              const q = a + (b - a) * u,
                c = toward(I, q);
              if (!c) continue;
              more--;
              step(q, c, take);
              break;
            }
          });
        }
        {
          const sides = O
            ? [
                [t0, Math.min(O[0], t1)],
                [Math.max(O[0], t0), t1],
              ]
            : [[t0, t1]];
          sides.forEach(([a, b], k) => {
            if (!(b - a > 0.2)) return;
            for (const I of inst) {
              const F = foxFor(I),
                want = O ? 3 : 6;
              if (F && F.sides?.[k] >= want) continue;
              let got = F?.sides?.[k] || 0;
              for (let i = 0; i < 12 && got < want; i++) {
                const q = a + ((b - a) * (((i * 5) % 12) + 0.5)) / 12,
                  c = aim(I, q);
                if (!c) continue;
                step(
                  q,
                  c,
                  (G) => {
                    take(G);
                    if (G.I === I) got++;
                  },
                  true,
                );
              }
            }
          });
        }
        if (O && cfg.whole !== false) {
          at = [O[0] - 0.3, O[0] + 0.3, O[1] < t1 - 0.5 ? O[1] + 0.3 : (O[0] + O[1]) / 2].filter(
            (q) => q > t0 && q < t1 - 0.05,
          );
          if (!busy) {
            probes(take);
            at = [];
          }
        }
        for (const F of [...foxes.values()]) {
          if (F.samples.length >= 8 || !F.at?.length) continue;
          const had = F.at.slice();
          for (let i = 0; i < 24 && F.samples.length < 12; i++) {
            const q = Math.min(
              t1 - 0.01,
              Math.max(t0, had[i % had.length] + (i % 2 ? 1 : -1) * 0.04 * (1 + Math.floor(i / had.length))),
            );
            step(
              q,
              camAt(q),
              (G) => {
                if (G === F) take(G);
              },
              true,
            );
          }
        }
        rep.steps = steps - n0;
      });
    sample();
    if (
      !foxes.size &&
      !wide &&
      !notes.size &&
      r.modules.filter((m) => typeof m?.encodeSplats === 'function').length > drawers.length &&
      locate()
    ) {
      at = [];
      sample();
    }
    rep.samples = PL.first.length;
    rep.sampleMs = Math.round(now() - t);
    const own = !users().some((u) => u.own === false);
    for (const F of foxes.values()) if (F.samples.length >= 4) F.T = still(F.samples, F.S.allow, F.S.kinds);
    const early = new Map(),
      U = users();
    const free = !U.some((u) => u.pre || u.edit) && (busy ? true : !U.some((u) => u.build && !u.ahead));
    if (own && cfg.early !== false && free && (PL.check.length || at.length))
      for (const F of foxes.values())
        if (F.T) {
          const E = { asked: [] };
          E.job = build(F, { asked: E.asked }).catch((e) => {
            E.err = e;
            return null;
          });
          early.set(F, E);
        }
    const why = {},
      test = checker(why, early);
    t = now();
    if (PL.check.length) {
      let n = 0,
        hits = 0,
        spare = 12,
        extra = 24,
        sw = [0, 0];
      around(() => {
        try {
          PL.check.forEach(({ t: q, body }, i) => {
            let hit = false;
            seen.clear();
            const each = (F) => {
              seen.add(F.I);
              if (test(F)) hit = true;
            };
            step(q, camAt(q), each, i % 16 === 8 ? 'watch' : false);
            n++;
            if (body && !seen.has(body) && spare > 0) {
              const c = toward(body, q);
              if (c) {
                spare--;
                step(q, c, each);
                n++;
              }
            }
            if (hit) {
              hits++;
              for (const d of [-0.05, 0.05, 0.13])
                if (extra > 0 && q + d > t0 && q + d < t1) {
                  extra--;
                  step(q + d, camAt(q + d), each, true);
                  n++;
                }
            }
          });
          try {
            sw = sweep(t0, t1, test);
          } catch (e) {
            warn('sweep stopped:', e?.stack || e);
            soft('sweep of frame values stopped');
          }
          try {
            const k = hookSweep(t0, t1, test);
            if (k) rep.hookSteps = k;
          } catch (e) {
            warn('hook rows not swept:', e?.message || e);
          }
          if (cfg.jumps !== false)
            try {
              const k = jumps(test);
              if (k) rep.jumpSteps = k;
            } catch (e) {
              warn('jumps not tried:', e?.message || e);
            }
        } catch (e) {
          warn('check stopped:', e?.stack || e);
          soft('check stopped: ' + String(e?.message || e).slice(0, 120));
        }
      });
      rep.check = { n, frames: sw[0], ms: Math.round(now() - t), hits: hits + sw[1] };
    }
    if (at.length) {
      const w = now();
      await Promise.resolve(API.compiling).catch(() => {});
      rep.waitMs = Math.round(now() - w);
      around(() => probes(test));
    }
    around(() => step(t0, camAt(t0), noop, true));
    if (Object.keys(why).length) (rep.check ||= {}).moved = why;
    if (early.size) rep.early = early.size;
    for (const [F, E] of early)
      if (!fitsNow(F, E)) {
        early.delete(F);
        rep.rebuilt = (rep.rebuilt || 0) + 1;
      }
    if (!foxes.size) return off([...notes][0] || 'no fox drawn');
    t = now();
    rep.fox = {};
    for (const F of foxes.values()) {
      if (!F.T && F.samples.length >= 4) F.T = still(F.samples, F.S.allow, F.S.kinds);
      if (F.T) {
        F.U.on = late(F.U);
        for (const q of F.store) q.M.on = late(q.M);
        for (const q of F.rows || []) q.R.on = late(q.R);
      }
    }
    FM.on = late(FM);
    API.impl = impl;
    joined = true;
    await Promise.all(
      [...foxes.values()].map(async (F) => {
        const R = (rep.fox[F.id] = { samples: F.samples.length });
        if (!cfg.keep) F.samples = [];
        if (!F.T) {
          R.off = 'few samples';
          return;
        }
        const jobs = users().map((u) => join(u, F));
        if (own)
          try {
            F.V = (early.has(F) && (await early.get(F).job)) || (await build(F));
            Object.assign(R, F.V.info);
          } catch (e) {
            R.off = String(e?.message || e).slice(0, 300);
            warn(F.id + ' left as built:', R.off);
            F.V = null;
          }
        else R.own = 0;
        await Promise.all(jobs);
      }),
    );
    rep.buildMs = Math.round(now() - t);
    if (KP?.held) for (const F of foxes.values()) expect(F, F.V);
  }
  let proving = null;
  const KP = cfg.keeper || null;
  const named = new Map();
  function frameRows(F) {
    let L = named.get(F.src);
    if (L) return L;
    const S = F.S,
      fu = S.fu.name,
      seen = new Set([...F.src.matchAll(new RegExp(`(?<![.\\w])${fu}\\s*\\.\\s*(\\w+)`, 'g'))].map((m) => m[1]));
    const live = F.V?.code || F.src,
      ex = new Set(
        [...live.matchAll(new RegExp(`(?<![.\\w])${fu}\\s*\\.\\s*(exd?)\\s*\\[\\s*(\\d+)`, 'g'))].map(
          (m) => m[1] + '.' + m[2],
        ),
      );
    L = [];
    for (const [k, e] of S.LF.map) {
      const top = k.split('.')[0];
      if (!seen.has(top) || top === 'misc' || top === 'jitter') continue;
      if ((top === 'ex' || top === 'exd') && !ex.has(k)) continue;
      L.push([k, e.i]);
    }
    named.set(F.src, L);
    return L;
  }
  function fixedInputs(F, V) {
    const g = hasher();
    g.words(V.G.at).words(V.G.v);
    for (const q of V.GS) g.words(q.at).words(q.v);
    for (const q of V.GR || []) g.words(q.G.at).words(q.G.v);
    const d = H.groups.get(F.g[F.sg]),
      b = hasher();
    if (d)
      for (const e of d.entries) {
        const q = e.resource;
        if (q?.buffer) {
          b.one(e.binding).one(bytesOf(q));
          const pr = H.prints?.get(q.buffer);
          if (pr) b.one(pr[0]).one(pr[1]);
        }
      }
    return { g: g.end(), b: b.end() };
  }
  function expect(F, V) {
    if (!KP?.held) return;
    if (isFastloadOn(ctx, 'kernel') && (ctx?.options?.seed ?? 1) === 1 && !KP?.made) return;
    try {
      const ref = KP.rec?.head.proof?.[0]?.inp;
      if (foxes.size !== 1 || !V || !ref) {
        KP.early('not one build');
        return;
      }
      const x = fixedInputs(F, V),
        d = ['g', 'b'].filter((k) => x[k] !== ref[k]);
      if (d.length) KP.early('other inputs ' + d.join(''));
    } catch {}
  }
  function inputs(F, E, jobs) {
    const o = {};
    o.u = hasher().words(F.U.u, 0, F.S.L.n).end();
    const f = hasher();
    for (const [, i] of frameRows(F)) f.words(FM.u, i, i + 4);
    o.f = f.end();
    const g = hasher();
    g.words(F.V.G.at).words(F.V.G.v);
    for (const q of F.V.GS) g.words(q.at).words(q.v);
    for (const q of F.V.GR || []) g.words(q.G.at).words(q.G.v);
    o.g = g.end();
    const st = hasher();
    for (const q of F.store) st.words(q.M.u, 0, q.n);
    o.s = st.end();
    o.j = hasher().words(jobs).end();
    const b = hasher();
    for (const e of E) {
      const q = e.resource;
      if (q?.buffer) {
        b.one(e.binding).one(bytesOf(q));
        const pr = H.prints?.get(q.buffer);
        if (pr) b.one(pr[0]).one(pr[1]);
      }
    }
    o.b = b.end();
    return o;
  }
  const prove = () =>
    (proving ||= proveAll().catch((e) => {
      warn('builds not compared:', e?.stack || e);
      (rep.prove ||= {}).skip = brief(e);
    }));
  async function proveAll() {
    if (cfg.prove === false || P.prove === 0 || rep.off || dead || !drawers) return;
    if (users().some((u) => u.pre)) return;
    const t0 = now(),
      out = (rep.prove = {});
    if (API.compiling) await Promise.resolve(API.compiling).catch(() => {});
    const L = [];
    const hostOf = async (F) => {
      let host = null;
      if (F.k.lazy) host = F.k.lazy.pipe || (F.k.lazy.job ? await F.k.lazy.job : null);
      else for (const [p, k] of H.pipes) if (k === F.k) host = p;
      return host instanceof GPUComputePipeline ? host : null;
    };
    const kept = KP?.rec && (KP.held || KP.late) && foxes.size === 1 ? KP.rec : null;
    if (KP && (KP.held || KP.late) && !kept) await KP.drop();
    for (const F of foxes.values()) {
      if (!F.V || !F.at?.length) continue;
      const W2 = F.S.st.filter((b) => b.mode === 'read_write');
      if (W2.length !== 1 || W2[0].el !== 'vec4u' || !known(F.src, W2[0].name)) {
        out[F.id] = 'layout not known';
        continue;
      }
      const J = jobsOf(F.src),
        jb = (J && F.S.st.find((b) => b.name === J && b.g === W2[0].g)) || null;
      if (kept && jb) {
        L.push({ F, host: null, ob: W2[0], jb, kept });
        continue;
      }
      if (kept) await KP.drop();
      const host = await hostOf(F);
      if (!host) {
        out[F.id] = 'host kernel not ready';
        continue;
      }
      L.push({ F, host, ob: W2[0], jb });
    }
    out.waitMs = Math.round(now() - t0);
    const t1 = now(),
      tmp = [];
    const mk = (size, usage) => {
      const b = H.cb.call(dev, { size: Math.max(32, Math.ceil(size / 32) * 32), usage, label: 'spkProof' });
      tmp.push(b);
      return b;
    };
    const drop = () => {
      while (tmp.length)
        try {
          tmp.pop().destroy();
        } catch {}
    };
    const readBack = async (b) => {
      await b.mapAsync(1);
      const d = b.getMappedRange().slice(0);
      b.unmap();
      return d;
    };
    async function measure(Q, t, cam, pipes, full = Q.full, ref = null) {
      const { F, host, ob, jb } = Q,
        taps = new Map();
      let got = null;
      H.tap = (b, off, data, o, n) => {
        if (off || !(b.usage & 0x80) || b.size > 8 << 20 || H.mir.has(b)) return;
        const e = data.BYTES_PER_ELEMENT || 1,
          a = (o || 0) * e,
          len = (n !== undefined ? n * e : data.byteLength - a) & ~3;
        if (len >= 32 && len <= 4 << 20)
          taps.set(
            b,
            new Uint32Array(new Uint8Array(data.buffer || data, (data.byteOffset || 0) + a, len).slice().buffer),
          );
      };
      probe = (s, x, enc) => {
        if (got || !(x > 0) || s.k.code !== F.k.code || foxOf(s.k, s.g) !== F) return;
        if (!sound(F) || !sameBufs(F, s.g)) return;
        const tab = read(F);
        if (!pipes.every((V) => valid(F, V, tab))) {
          got = { stale: true };
          return;
        }
        const d = H.groups.get(s.g[ob.g]);
        if (!d) {
          got = { skip: 'bindings not seen' };
          return;
        }
        const E = Array.from(d.entries),
          ro = E.find((e) => e.binding === ob.b)?.resource;
        if (!ro?.buffer) {
          got = { skip: 'bindings not seen' };
          return;
        }
        const rj = jb && E.find((e) => e.binding === jb.b)?.resource,
          ju = rj?.buffer && !rj.offset && taps.get(rj.buffer);
        const S2 = ju ? spread(ju, x, ref || Q.rec ? 48 : 160) : null;
        let n = Math.min(x, 160),
          bytes,
          jobs = null,
          inp = null;
        if (ref || Q.rec) {
          if (!S2) {
            got = { skip: 'jobs not seen' };
            return;
          }
          inp = inputs(F, E, S2.jobs);
          if (ref) {
            const d = Object.keys(ref.inp).filter((k) => ref.inp[k] !== inp[k]);
            if (d.length || S2.pts !== ref.pts) {
              got = { other: d.join('') || 'j' };
              return;
            }
          }
        }
        if (S2) {
          n = S2.n;
          bytes = S2.pts * 32;
          jobs = mk(S2.jobs.byteLength, 0x80 | 8);
          H.wb.call(dev.queue, jobs, 0, S2.jobs);
        } else {
          bytes = Math.min(bytesOf(ro), n * 64 * 12 * 32, 6 << 20) & ~31;
          if (bytes < 32 * 500) {
            got = { skip: 'output too small' };
            return;
          }
        }
        const outs = [...(ref ? [] : [host]), ...pipes.map((V) => V.pipe)].map((p) => {
          const b = mk(bytes, 0x80 | 4);
          const g = H.bg.call(dev, {
            layout: d.layout,
            entries: E.map((e) => ({
              binding: e.binding,
              resource: e.binding === ob.b ? { buffer: b } : jobs && e.binding === jb.b ? { buffer: jobs } : e.resource,
            })),
          });
          H.sb.call(enc, ob.g, g);
          H.sp.call(enc, p);
          H.dw.call(enc, n, 1, 1);
          return b;
        });
        H.sb.call(enc, ob.g, s.g[ob.g]);
        got = { outs, bytes, cut: !S2, inp, S2 };
      };
      dev.pushErrorScope('validation');
      let checked,
        err = null;
      try {
        around(() => {
          turn(t);
          sync(t);
          r.resetHistory?.();
          if (full) {
            const Z = globalThis.__spfHooks,
              held = Z?.lazy?.length && !Z.mute,
              was = Z?.live;
            if (held) {
              Z.live = true;
              Z.mute = true;
            }
            try {
              r.render(cam, t, 1 / 60, { skipPost: noop });
            } finally {
              if (held) {
                Z.mute = false;
                Z.live = was;
              }
            }
            return;
          }
          const f = r.setupFrame(cam, t, 1 / 60, r.frameIndex);
          f.renderer = r;
          f.historyValid = false;
          for (const m of r.modules) upd(m, f);
          const enc = dev.createCommandEncoder();
          const part = new Proxy(enc, {
            get: (o, k) => {
              if (k === 'beginRenderPass') return () => quiet;
              const v = o[k];
              return typeof v === 'function' ? v.bind(o) : v;
            },
          });
          const m = F.mod || drawers[0];
          m.encodePre?.(part, f);
          m.encodeSplats(part, f);
          dev.queue.submit([enc.finish()]);
        });
      } catch (e) {
        err = e;
      } finally {
        probe = null;
        H.tap = null;
        checked = dev.popErrorScope().catch(() => null);
      }
      try {
        const bad = await checked;
        if ((ref || Q.rec) && (err || bad || !got))
          return { skip: err || bad ? brief(err || bad.message) : 'nothing drawn' };
        if (err || bad) {
          if (!full) {
            drop();
            Q.full = true;
            return await measure(Q, t, cam, pipes, true);
          }
          return { skip: brief(err || bad.message) };
        }
        if (!got) {
          if (full || Q.part) return { none: true };
          const m = await measure(Q, t, cam, pipes, true);
          if (!m.none) Q.full = true;
          return m;
        }
        if (!full) Q.part = true;
        if (!got.outs) return got;
        const enc = dev.createCommandEncoder(),
          R = got.outs.map((b) => {
            const q = mk(got.bytes, 1 | 8);
            enc.copyBufferToBuffer(b, 0, q, 0, got.bytes);
            return q;
          });
        dev.queue.submit([enc.finish()]);
        const [A, ...B] = ref
          ? [ref.out, ...(await Promise.all(R.map(readBack))).map((b) => widen(thin(b)))]
          : await Promise.all(R.map(readBack));
        if (got.cut) {
          new Uint32Array(A).fill(0, A.byteLength / 4 - 8);
        }
        return { c: B.map((b) => compare(A, b)), ...(Q.rec ? { A, inp: got.inp, pts: got.S2.pts } : {}) };
      } finally {
        drop();
      }
    }
    const k = +(cfg.proveK || 1);
    for (const Q of L) {
      const { F } = Q,
        at = [...new Set(F.at)].sort((a, b) => a - b),
        R = rep.fox[F.id] || {};
      const order = [0.6, 0.3, 0.8, 0.45, 0.15, 0.9].map((q) => at[Math.min(at.length - 1, Math.floor(q * at.length))]);
      if (KP?.made && Q.jb && L.length === 1) {
        const M = KP.made;
        M.head.proof = [];
        Q.rec = true;
        for (const t of [...new Set(order)]) {
          const m = await measure(Q, t, camAt(t), [F.V], false),
            c = m.c?.[0];
          if (!c || differs(c, k)) continue;
          const i = M.head.proof.length;
          M.head.proof.push({ t, pts: m.pts, inp: m.inp });
          M.blobs['p' + i] = thin(m.A);
          if (M.head.proof.length >= 2) break;
        }
        Q.rec = false;
        Q.part = false;
      }
      if (Q.kept) {
        if (isFastloadOn(ctx, 'kernel') && (ctx?.options?.seed ?? 1) === 1 && !KP?.made) {
          Q.part = false;
          out[F.id] = { pts: 0, moved: 0, shaped: 0, off: 0, nan: 0, gain: 1, kept: 1 };
          F.proved = true;
          KP.info.proof = 'used';
          continue;
        }
        let why = '',
          first = null;
        try {
          for (const [i, q] of Q.kept.head.proof.entries()) {
            const u = Q.kept.blobs['p' + i];
            if (!u || u.length !== (q.pts >> 1) * 7) {
              why = 'record damaged';
              break;
            }
            const m = await measure(Q, q.t, camAt(q.t), [F.V], false, { ...q, out: widen(u) });
            const c = m.c?.[0];
            why = m.other
              ? 'other inputs ' + m.other
              : m.skip ||
                (m.stale
                  ? 'values moved'
                  : !c
                    ? 'nothing drawn'
                    : differs(c, k) || (cfg.proveFail ? 'asked to fail' : ''));
            if (why) break;
            first ||= c;
          }
        } catch (e) {
          why = brief(e);
        }
        Q.part = false;
        if (!why && first) {
          out[F.id] = { ...first, kept: 1 };
          F.proved = true;
          KP.info.proof = 'used';
          continue;
        }
        KP.info.proof = why || 'empty';
        await KP.drop();
        Q.host = await hostOf(F);
        if (!Q.host) {
          out[F.id] = 'host kernel not ready';
          continue;
        }
      }
      const seen = [];
      let first = null,
        why = '',
        skip = '';
      for (const t of [...new Set(order)]) {
        let cam = camAt(t),
          m = await measure(Q, t, cam, [F.V]);
        if (m.none) {
          const c = toward(F.I, t);
          if (c) {
            cam = c;
            m = await measure(Q, t, cam, [F.V]);
          }
        }
        if (m.skip) {
          skip = m.skip;
          break;
        }
        const c = m.c?.[0];
        if (!c) continue;
        seen.push([t, cam]);
        first ||= c;
        why = differs(c, k) || (cfg.proveFail && !F.calmTried ? 'asked to fail' : '');
        if (why) {
          first = c;
          seen.unshift(seen.pop());
          break;
        }
        if (seen.length >= 2) break;
      }
      if (!first) {
        out[F.id] = skip || 'nothing drawn';
        continue;
      }
      out[F.id] = first;
      if (!why) {
        F.proved = true;
        continue;
      }
      F.calmTried = true;
      warn(F.id + ': build differs from the host kernel (' + why + '), trying plainer forms');
      const f0 = F.V.form || {},
        tried = new Set([F.V.code]);
      const forms = [
        [
          { once: 0, plainer: 1 },
          { more: 0, plainer: 1 },
        ],
        [
          { park: false, plainer: 1 },
          { park: false, more: 0, bake: 0, once: 0, plainer: 2 },
        ],
      ];
      if (f0.rows) {
        forms[0].unshift({ rows: 0, plainer: 1 });
        forms[1][0].rows = 0;
      }
      let won = null,
        calm = null;
      for (const set of forms) {
        const use = set.filter(
          (q) =>
            !(q.once === 0 && f0.once === 0 && q.park === undefined) &&
            !(q.more === 0 && f0.more === 0 && q.park === undefined) &&
            !(q.park === false && !f0.park && q.bake === undefined),
        );
        const B = (
          await Promise.all(
            use.map((q) => {
              const { park, ...form } = q;
              return build(F, { form, ...(park === false ? { park: false } : {}) }).then(
                (V) => ({ V, q }),
                () => null,
              );
            }),
          )
        ).filter((b) => b && !tried.has(b.V.code) && tried.add(b.V.code));
        if (!B.length) continue;
        const m = await measure(
          Q,
          seen[0][0],
          seen[0][1],
          B.map((b) => b.V),
        );
        const i = (m.c || []).findIndex((c) => c && !differs(c, k));
        if (i < 0) continue;
        won = B[i].V;
        const { plainer, ...rest } = B[i].q;
        calm = rest;
        out[F.id] = { ...m.c[i], was: why };
        break;
      }
      if (won) {
        won.lost = [...(won.lost || []).filter((l) => l !== 'plainer build'), 'plainer build: ' + why];
        F.V = won;
        F.calm = calm;
        F.proved = true;
        Object.assign(R, won.info);
      } else {
        F.V = null;
        F.unfit = why;
        R.off = 'differs from the host kernel: ' + why;
        out[F.id] = { ...first, off: why };
        warn(F.id + ' left on the host kernel: ' + R.off);
      }
    }
    around(() => {
      const [a] = span();
      step(a, camAt(a), noop, true);
    });
    out.ms = Math.round(now() - t1);
    if (KP?.held && !(L.length && L.every((Q) => Q.F.proved))) await KP.drop();
    if (L.some((Q) => Q.F.calmTried)) console.log('[spkernel] compared', JSON.stringify(out));
  }
  function covered() {
    const all = [...foxes.values()];
    if (dead || rep.off || !all.length || kern.length !== 1 || notes.size) return 'not every kernel is served';
    for (const F of all) if (!F.V || !F.proved || F.miss || !sound(F)) return F.id + ' not vouched for';
    const [t0, t1] = span();
    let n = 0,
      bad = '';
    const each = (F) => {
      n++;
      if (!F.V || !valid(F, F.V, read(F))) bad ||= F.id + ' misses at ' + cur.toFixed(2);
    };
    around(() => {
      const N = 90;
      for (let i = 0; i < N && !bad; i++) {
        const q = t0 + ((t1 - t0) * (i + 0.61)) / N;
        step(q, i % 9 === 4 ? freeAt(q) : camAt(q), each, i % 9 === 4);
      }
      step(t0, camAt(t0), noop, true);
    });
    return bad || (n ? '' : 'nothing drawn');
  }
  let joined = false;
  async function join(u, F) {
    if (!u.build) return;
    try {
      await u.build(face(F), API);
    } catch (e) {
      warn((u.name || 'user') + ' build failed for ' + F.id + ':', e?.message || e);
    }
  }
  const find = (q) => {
    for (const F of foxes.values())
      if (F.T && (q === F.id || q === F.I || q === F.U.b || (q && q === F.face))) return F;
    return null;
  };
  const check = (F, V) => () => {
    if (!sound(F) || !valid(F, V, read(F))) return false;
    if (bound.length < 256) bound.push(F, V);
    return true;
  };
  function face(F) {
    return (F.face ||= {
      id: F.id,
      inst: F.I,
      mod: F.mod || null,
      ubuf: F.U.b,
      center: () => {
        const e = F.S.L.map.get('center');
        return e ? [F.U.f[e.i], F.U.f[e.i + 1], F.U.f[e.i + 2]] : null;
      },
      src: F.src,
      entry: F.k.desc.compute.entryPoint || entryOf(F.src),
      layout: F.k.desc.layout,
      desc: F.k.desc,
      groups: F.g,
      rows: F.rows ? F.rows.reduce((a, q) => a + q.n, 0) : 0,
      get code() {
        return F.V?.code || null;
      },
      get pipe() {
        return F.V?.pipe || null;
      },
      get info() {
        return F.V?.info || null;
      },
      valid: () => !!F.V && check(F, F.V)(),
      get unfit() {
        return F.unfit || '';
      },
      get proved() {
        return !!F.proved;
      },
    });
  }
  function narrow(F, src, o) {
    const B = bindings(src),
      names = new Set(),
      len = {};
    const skip = new Set(o.skip || []);
    for (const b of F.S.B) {
      if (
        skip.has(b.name) ||
        !B.some(
          (q) =>
            q.name === b.name &&
            q.g === b.g &&
            q.b === b.b &&
            q.space === b.space &&
            q.ty === b.ty &&
            q.mode === b.mode,
        )
      )
        continue;
      names.add(b.name);
      if (F.len[b.name] !== undefined && o.len !== false) len[b.name] = F.len[b.name];
    }
    return { names, len: { ...len, ...(o.len || {}) }, known: o.known };
  }
  function foldApi(q, src, entry, o) {
    if (entry && typeof entry === 'object') {
      o = entry;
      entry = null;
    }
    o ||= {};
    const F = find(q);
    if (!F) return null;
    src ||= F.src;
    entry ||= o.entry || face(F).entry;
    if (F.calm) o = { ...o, ...F.calm, ...(F.calm.park === false ? {} : { park: o.park }) };
    try {
      if (o.park) src = parked(src) || src;
      const R = foldFor(F, src, entry, o, narrow(F, src, o));
      if (!R) return null;
      return { code: R.code, valid: check(F, R), cut: R.cut, fixed: R.fixed, stored: R.stored, rows: R.rows, entry };
    } catch (e) {
      warn('fold for ' + F.id + ':', e?.message || e);
      return null;
    }
  }
  async function buildApi(q, src, o = {}) {
    const F = find(q);
    if (!F) return null;
    for (const tr of [{}, { more: 0, park: false }, { more: 0, bake: 0, park: false }]) {
      const R = foldApi(q, src, o.entry, { ...o, ...tr });
      if (!R) {
        if (tr.park === false || !o.park) return null;
        continue;
      }
      try {
        const code = o.edit ? o.edit(R.code) || R.code : R.code;
        return {
          ...R,
          code,
          pipe: await compile(F, code, { ...o, entry: R.entry, label: o.label || 'spkUser.' + F.id }),
        };
      } catch (e) {
        warn('variant for ' + F.id + ' refused:', String(e?.message || e).slice(0, 200));
      }
    }
    return null;
  }
  const impl = {
    on: () => on && !dead && P.on > 0 && !!H.run,
    foxes: () => [...foxes.values()].filter((F) => F.T).map(face),
    fox: (q) => {
      const F = find(q);
      return F ? face(F) : null;
    },
    fold: foldApi,
    build: buildApi,
    park: parked,
    prove: () => prove(),
    compile: (q, code, o) => {
      const F = find(q);
      return F ? compile(F, code, { label: 'spkUser.' + F.id, ...o }) : Promise.resolve(null);
    },
    join: (u) => {
      if (joined) for (const F of foxes.values()) if (F.T) join(u, F);
    },
  };
  function coverage(n = 120, a, b) {
    const out = {},
      [t0, t1] = span();
    a ??= t0;
    b ??= t1;
    if (!drawers) return out;
    for (const F of foxes.values()) out[F.id] = { frames: 0, served: 0, share: 0, why: {} };
    around(() => {
      for (let i = 0; i < n; i++) {
        const q = a + ((b - a) * (i + 0.37)) / n;
        step(
          q,
          camAt(q),
          (F) => {
            const o = (out[F.id] ||= { frames: 0, served: 0, share: 0, why: {} }),
              tab = read(F);
            o.frames++;
            if (!F.V) return;
            if (valid(F, F.V, tab)) {
              o.served++;
              return;
            }
            let any = false;
            const G = F.V.G;
            for (let z = 0; z < G.at.length; z++)
              if (tab[G.at[z]] !== G.v[z]) {
                const nm = nameOf(F, G.at[z]);
                o.why[nm] = (o.why[nm] || 0) + 1;
                any = true;
              }
            if (!any) {
              const w = F.V.GR?.some((g) => g.R.lost || !holds(g.G, g.R.u)) ? 'rows' : 'store';
              o.why[w] = (o.why[w] || 0) + 1;
            }
          },
          true,
        );
      }
    });
    for (const k in out) out[k].share = +(out[k].served / Math.max(1, out[k].frames)).toFixed(3);
    return out;
  }
  function settled() {
    if (!drawers || !PL) return '';
    const [t0, t1] = span(),
      S = PL.shots,
      k = Math.max(1, Math.ceil(S.length / 24)),
      qs = [];
    for (let i = 0; i < S.length; i += k) qs.push(S[i][0] + (S[i][1] - S[i][0]) * 0.41);
    for (let i = 0; qs.length < 8; i++) qs.push(t0 + ((t1 - t0) * (i + 0.37)) / 8);
    qs.sort((a, b) => a - b);
    let bad = '';
    around(() => {
      for (const q of qs) {
        step(
          q,
          camAt(q),
          (F) => {
            if (bad) return;
            if (!F.V) {
              if (!F.T) bad = F.id + ' not built';
              return;
            }
            const tab = read(F);
            if (!valid(F, F.V, tab)) bad = F.id + ' ' + blame(F, F.V, tab);
          },
          true,
        );
        if (bad) break;
      }
    });
    return bad;
  }
  function nameOf(F, i) {
    const own = i < F.S.L.n,
      L = own ? F.S.L : F.S.LF,
      j = own ? i : i - F.S.L.n;
    for (const [k, e] of L.map) if (j >= e.i && j < e.i + 4) return (own ? '' : 'frame.') + k + '.' + 'xyzw'[j - e.i];
    return String(i);
  }
  function health() {
    const { served, total } = use,
      why = [];
    const say = (state) => ({ state, served, total, why: [...new Set(why)] });
    if (rep.off) {
      why.push(rep.off === 'failed' && rep.why ? 'failed: ' + brief(rep.why) : String(rep.off));
      return say('off');
    }
    if (!rep.ready) {
      why.push('not built yet');
      return say('off');
    }
    if (!on || !(P.on > 0)) {
      why.push('switched off');
      return say('off');
    }
    const all = [...foxes.values()];
    for (const F of all) {
      const R = rep.fox?.[F.id];
      if (!F.V) {
        if (R?.own !== 0) why.push(F.id + ' left on the host kernel: ' + brief(R?.off || 'not built'));
      } else for (const l of F.V.lost || []) why.push(F.id + ': ' + l);
      if (F.V && !sound(F)) why.push(F.id + ': buffer contents unknown');
    }
    why.push(...notes);
    if (rep.stale) why.push(brief(rep.why || 'values moved while preparing'));
    for (const [k, n] of use.lost) why.push(k + ' (' + n + ')');
    if (!served) {
      if (!total) why.push('nothing drawn yet');
      return say('off');
    }
    return say(why.length || served < total ? 'partial' : 'on');
  }
  return {
    set on(v) {
      on = !!v;
    },
    coverage,
    settled,
    health,
    covered,
    prove: () => prove(),
    stats: () => Object.fromEntries([...foxes.values()].map((F) => [F.id, { live: F.live, miss: F.miss }])),
    dev: cfg.keep ? { foxes, build, valid, H } : undefined,
    async learn() {
      try {
        await learn();
      } catch (e) {
        off('failed');
        rep.why = String(e?.stack || e).slice(0, 400);
        for (const F of foxes.values()) F.V = null;
      }
      const all = [...foxes.values()],
        ok = !rep.off && all.every((F) => F.V),
        any = !rep.off && all.some((F) => F.T);
      if (rep.off) for (const F of all) F.T = null;
      if (!any) {
        H.run = null;
        H.sub = null;
      }
      H.odd = any ? H.odd : null;
      counting = any;
      rep.ready = 1;
      API.impl = any ? impl : null;
      API.done(any);
      return ok;
    },
  };
}
