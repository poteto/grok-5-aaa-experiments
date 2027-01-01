import { bind, hooks, link, done, check, drop, reflect, mirror, target, track, edges, MUTATES } from './gl-kit.js';
import * as S from './gl-glsl.js';
import { describe, sorted } from './modes.js';

const apply = Reflect.apply;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const F16 = 0x881a,
  F32 = 0x8814,
  FB = 0x8d40,
  DRAW = 0x8ca9,
  T2 = 0x0de1,
  UBO = 0x8a11;
const ZERO = new Float32Array(4),
  ONE = new Float32Array([1]);

const MODES = [
  { id: 'wireframe', fam: 'geo', k: 0 },
  { id: 'clay', fam: 'geo', k: 1 },
  { id: 'lighting', fam: 'surf', k: 5, lit: 1 },
  { id: 'albedo', fam: 'surf', k: 2 },
  { id: 'bounce', fam: 'surf', k: 6, lit: 2 },
  { id: 'normals', fam: 'surf', k: 3 },
  { id: 'depth', fam: 'geo', k: 4 },
];
const FAM = { geo: S.geometry, surf: S.surface };

const none = (errors) => ({
  errors,
  backend: { errors, settled: async () => {} },
  list: () => [],
  mode: 'normal',
  active: false,
  set: async (id) => !id || id === 'normal',
  onChange: () => () => {},
  frame: (r) => r(),
  canvas: () => null,
  finish: async () => {},
  dispose() {},
});

export async function open(host) {
  const errors = [];
  try {
    return (await build(host, errors)) || none(errors);
  } catch (e) {
    errors.push(String((e && e.message) || e));
    return none(errors);
  }
}

function sources(G, p) {
  const sh = G.getAttachedShaders(p);
  if (!sh || sh.length !== 2) return null;
  const rec = { vs: '', fs: '' };
  for (const s of sh) {
    const t = G.getShaderParameter(s, 0x8b4f),
      src = G.getShaderSource(s) || '';
    if (t === 0x8b31) rec.vs = src;
    else if (t === 0x8b30) rec.fs = src;
  }
  return rec.vs && rec.fs ? rec : null;
}

async function build(host, errors) {
  const ctrl = host.ctrl,
    win = host.win || window,
    keep = host.keep || {};
  const r = ctrl && ctrl.renderer;
  const fn = (o, ...k) => !!o && k.every((n) => typeof o[n] === 'function');
  if (!fn(r, 'renderV2', '_bindGlobals') || !fn(ctrl, 'resetHistory') || !fn(r.state, 'reset', 'useProgram'))
    return null;
  if (
    !r.gl ||
    !r.targets ||
    !r.targets.hdr ||
    !r.programs ||
    !r.programs.cache ||
    !r.frame ||
    !r.frame.data ||
    !r.view ||
    !r.proj
  )
    return null;
  if (r.settings && r.settings.pipeline === 'legacy') return null;
  const gl = r.gl;
  if (host.canvas && gl.canvas !== host.canvas && r.canvas !== host.canvas) return null;
  const proto = win.WebGL2RenderingContext.prototype;
  const realm = (keep.realms || []).find((x) => x.win === win) || (keep.realms || [])[0];
  const native = realm && realm.native && realm.native.gl;
  if (!native || !native.drawElements || !native.getShaderSource) return null;
  const G = bind(gl, native);
  if (G.isContextLost()) return null;

  const par = G.getExtension('KHR_parallel_shader_compile');
  const units = Math.min(32, G.getParameter(0x8b4d));
  const M = mirror(G);
  const note = (e) => {
    if (errors.length < 30) errors.push(String((e && e.message) || e).slice(0, 600));
  };
  const LIGHT = 0.11,
    BOUNCE = 0.1;

  const progs = new Map(),
    seenSrc = new Map();
  let lost = 0;
  const learn = (p, handle, U) => {
    if (!handle) return null;
    let e = progs.get(handle);
    if (e === undefined) {
      e = null;
      try {
        if (G.isProgram(handle) && G.getProgramParameter(handle, 0x8b82) && !G.getProgramParameter(handle, 0x8c83)) {
          const rec = sources(G, handle);
          if (rec) {
            const key = rec.vs + '\0' + rec.fs;
            let I = seenSrc.get(key);
            if (I === undefined) seenSrc.set(key, (I = S.inspect(rec)));
            if (I)
              e = {
                p: handle,
                I,
                name: String(p.name || '')
                  .split(':')
                  .slice(0, 2)
                  .join(':'),
                twins: {},
                owner: p,
              };
            else if (rec.fs.includes('materialSurface')) lost++;
          }
        }
      } catch (err) {
        note(err);
      }
      progs.set(handle, e);
    }
    if (e && U && !e.src) {
      e.src = M.source(handle);
      M.learn(e.src, U);
    }
    return e && e.src ? e : null;
  };
  const scan = () => {
    for (const p of new Set(r.programs.cache.values())) {
      if (!p || !p.ready || !/^main:/.test(p.name || '')) continue;
      learn(p, p._handle, p._uniforms);
      if (p._pfStates)
        for (const k in p._pfStates) {
          const q = p._pfStates[k];
          if (q && q.ready) learn(p, q.handle || q._handle, q._uniforms);
        }
    }
    const tw = ctrl.gi && ctrl.gi.macro && ctrl.gi.macro.twins;
    if (tw && typeof tw.values === 'function')
      for (const q of tw.values()) if (q && q.ready) learn(q, q._handle, q._uniforms);
  };
  scan();
  const solid = (e) => !!e && !!e.src && !e.I.blend && !e.I.clear && !e.I.plate;
  const solids = () => [...progs.values()].filter(solid);
  if (solids().length < 3 || lost) return null;

  const broken = new Set();
  let gone = false,
    seen = false;
  const settle = async (list) => {
    G.flush();
    const t0 = performance.now();
    while (par && !gone && list.some((L) => L && L.ok === null && !done(G, par, L)) && performance.now() - t0 < 25000)
      await wait(12);
  };
  const make = (e, fam) => {
    if (e.twins[fam] !== undefined) return e.twins[fam];
    let L = null;
    try {
      const fs = FAM[fam](e.I);
      if (fs) {
        L = link(G, S.vertex(e.I), fs, M.attribs(e.src));
        L.fam = fam;
        L.e = e;
      }
    } catch (err) {
      note(err);
      L = null;
    }
    if (!L) {
      broken.add(fam);
      note(fam + ' ' + e.name);
    }
    return (e.twins[fam] = L);
  };
  const finish = (L, base, slot) => {
    if (!L || L.dead) return null;
    if (L.ready) return L;
    if (!check(G, L) || !M.attach(L.e.src, L, base, slot)) {
      L.dead = true;
      broken.add(L.fam);
      note(L.fam + ' ' + L.e.name + ': ' + L.log);
      drop(G, L);
      return null;
    }
    L.ready = true;
    L.cache = {};
    return L;
  };

  const pick = (f) =>
    solids()
      .filter(f)
      .sort((a, b) => a.I.fs.length - b.I.fs.length)[0] || null;
  const donors = [
    pick((e) => e.I.lit && !/uPfCookie|\bvfk\b|\bFtBlock/.test(e.I.fs)) ||
      pick((e) => e.I.lit && !/\bFtBlock/.test(e.I.fs)) ||
      pick((e) => e.I.lit),
    pick((e) => e.I.near),
  ];
  const lights = [null, null];
  const SLOT = 20;
  let ubo = null;
  if (!donors[0] || !Array.isArray(r.state.texUnits) || units < 32 || G.getIndexedParameter(0x8a28, SLOT))
    broken.add('light');
  const makeLights = () =>
    donors.forEach((e, i) => {
      if (!e || lights[i] || broken.has('light')) return;
      const fs = i ? S.lightNear(e.I) : S.light(e.I);
      if (!fs) {
        broken.add('light');
        return;
      }
      const L = link(G, S.QUAD, fs);
      L.e = e;
      L.fam = 'light';
      lights[i] = L;
    });
  const prepare = async (m) => {
    scan();
    if (lost) {
      broken.add('geo');
      broken.add('surf');
      return false;
    }
    if (m.lit) makeLights();
    const list = solids().map((e) => make(e, m.fam));
    if (m.lit) for (const e of solids()) list.push(make(e, 'geo'));
    await settle(m.lit ? list.concat(lights) : list);
    if (gone) return false;
    for (const L of list) finish(L);
    if (m.lit) {
      for (const L of lights) if (finish(L, 3, SLOT) && L.tex.length > units - 3) broken.add('light');
      if (broken.has('light')) return false;
    }
    return !broken.has(m.fam);
  };

  const own = {};
  const pass = (k) => {
    if (own[k]) return own[k];
    const L = link(G, S.QUAD, S.quad(S[k]));
    if (!check(G, L)) throw new Error(k + ': ' + L.log);
    L.u = {};
    for (const [n, u] of reflect(G, L.p)) L.u[n] = u.loc;
    return (own[k] = L);
  };

  let lines = null,
    vao = null,
    T = null,
    mode = null,
    H = null,
    K = null,
    undo = [];
  const st = {
    armed: false,
    src: null,
    e: null,
    inside: false,
    draws: 0,
    fresh: false,
    jit: 0,
    shown: false,
    fail: null,
    bound: [null, null],
    tried: false,
    cut: false,
    skip: false,
    skipped: false,
  };
  const freeT = () => {
    if (T) {
      for (const t of [T.g, T.lit, T.pre, ...T.acc, ...T.rng]) if (t) t.free();
      T = null;
    }
  };
  const size = (w, h, sc) => {
    if (T && T.w === w && T.h === h && T.sc === sc) return;
    freeT();
    K.scope(() => {
      K.put(0, T2, null);
      if (!vao) vao = G.createVertexArray();
      T = {
        w,
        h,
        sc,
        g: target(G, w * sc, h * sc, [sc > 1 ? 0x8058 : F16, F16], true),
        lit: null,
        pre: null,
        acc: [0, 1].map(() => target(G, w, h, [F16], false, 0x2601)),
        rng: [0, 1].map(() => target(G, 1, 1, [F32], false)),
        i: 0,
        n: 0,
        seen: false,
      };
    });
  };
  const u4 = (L, n, a, b, c, d) => {
    const l = L.own[n];
    if (!l) return;
    const o = L.cache[n];
    if (o && o[0] === a && o[1] === b && o[2] === c && o[3] === d) return;
    L.cache[n] = [a, b, c, d];
    G.uniform4f(l, a, b, c, d);
  };

  const begin = () => {
    const hdr = r.targets.hdr,
      w = hdr.width,
      h = hdr.height;
    size(w, h, mode.k === 0 && w * h <= 2.4e6 ? 2 : 1);
    const f = r.lastFrame || {};
    const still = (f.stillFrames || 0) > 0 || f.accumulating;
    if (!still || f.resetHistory || f.accumIndex === 0) T.n = 0;
    st.jit = T.n > 0 || f.accumulating ? 0 : 1;
    st.cut = !!f.resetHistory;
    st.fresh = true;
    st.draws = 0;
    st.bound[0] = st.bound[1] = null;
    st.tried = false;
    const gi = ctrl.gi,
      P = r.passes || {},
      lens = ctrl.api && ctrl.api.forge && ctrl.api.forge.vflens;
    const reads = (P.bloom && P.bloom.metering) || (lens && lens.state && lens.state.reading);
    st.skip = !reads && (!mode.lit || !!(gi && gi.live && gi.cur && !gi.off));
    const sc = G.isEnabled(0x0c11);
    G.bindFramebuffer(DRAW, T.g.fbo);
    if (sc) G.disable(0x0c11);
    G.depthMask(true);
    G.clearBufferfv(0x1800, 0, ZERO);
    G.clearBufferfv(0x1800, 1, ZERO);
    G.clearBufferfv(0x1801, 0, ONE);
    G.depthMask(K.zmask);
    if (sc) G.enable(0x0c11);
    K.held = true;
  };
  const isMain = () => {
    const v = K.vp;
    return v[0] === 0 && v[1] === 0 && v[2] === T.w && v[3] === T.h;
  };

  const later = [];
  const flush = () => {
    if (!later.length) return;
    const q = later.splice(0);
    try {
      K.scope(() => {
        G.bindFramebuffer(DRAW, T.g.fbo);
        G.viewport(0, 0, T.g.w, T.g.h);
        G.enable(0x0b71);
        G.depthMask(true);
        let cull = 0,
          front = K.front,
          zf = K.zfunc,
          cur = null;
        const at = {};
        try {
          const one = (d, h) => {
            const L = h.L;
            if (cur !== L) {
              G.useProgram(L.p);
              cur = L;
              u4(L, 'vwJit', st.jit, 0, 0, 0);
              u4(L, 'vwMap', 0, 0, 1, 0);
              u4(L, 'vwTag', 1, d.cls, 0, 1);
            }
            M.load(L, h.vals);
            u4(L, 'vwDraw', d.cull ? 0 : 1, 0, 0, 0);
            if (d.cull !== cull) {
              if (!cull) G.enable(0x0b44);
              if (d.cull) G.cullFace(d.cull);
              else G.disable(0x0b44);
              cull = d.cull;
            }
            if (d.front !== front) G.frontFace((front = d.front));
            if (d.zf !== zf) G.depthFunc((zf = d.zf));
            const B = h.B;
            for (let i = 0; i < B.length; i += 4) {
              const u = B[i],
                w = at[u];
              if (w && w[0] === B[i + 1] && w[1] === B[i + 2] && w[2] === B[i + 3]) continue;
              at[u] = [B[i + 1], B[i + 2], B[i + 3]];
              K.put(u, B[i + 1], B[i + 2], B[i + 3]);
            }
            G.bindVertexArray(d.vao);
            apply(native[d.k], gl, d.args);
          };
          if (q.length > 3) {
            G.colorMask(false, false, false, false);
            for (const d of q) if (d.Z) one(d, d.Z);
            G.colorMask(true, true, true, true);
          }
          for (const d of q) one(d, d);
        } finally {
          G.colorMask(true, true, true, true);
          G.cullFace(K.cull);
          G.frontFace(K.front);
          G.depthFunc(K.zfunc);
          G.depthMask(K.zmask);
        }
      });
    } catch (err) {
      note(err);
      st.fail = 'light';
    }
  };
  const replay = (o, k, args) => {
    const e = st.e;
    if (r._sceneCopyValid) return false;
    if (!K.zmask || G.isEnabled(0x0be2) || !G.isEnabled(0x0b71)) return false;
    if (!st.fresh) begin();
    const L = finish(make(e, mode.fam));
    if (!L) {
      st.fail = mode.fam;
      return false;
    }
    if (!st.skip && mode.lit && isMain() && !G.isEnabled(0x0c11) && !G.isEnabled(0x0b90)) {
      K.free();
      const hold = (X) => {
        if (!X.wired) {
          G.useProgram(X.p);
          M.sync(X);
          G.useProgram(K.prog);
        }
        const B = [];
        for (const [u, t] of X.tex) B.push(u, t, K.texAt(u, t), K.smpAt(u));
        return { L: X, vals: M.keep(X), B };
      };
      const Z = e.I.holes ? null : finish(make(e, 'geo'));
      later.push({
        ...hold(L),
        Z: Z && hold(Z),
        k,
        args: Array.from(args),
        vao: K.vao,
        zf: K.zfunc,
        cull: G.isEnabled(0x0b44) ? K.cull : 0,
        front: K.front,
        cls: e.I.near && lights[1] ? 1 : 0,
      });
      st.draws++;
      return false;
    }
    if (later.length) flush();
    const draw = st.skip ? o : native[k];
    const main = isMain(),
      vp = K.vp,
      two = G.isEnabled(0x0b44) ? 0 : 1;
    let sc = false;
    const wire = mode.k === 0,
      off = wire && G.isEnabled(0x8037);
    if (!K.held) {
      G.bindFramebuffer(DRAW, T.g.fbo);
      K.held = true;
    }
    G.useProgram(L.p);
    try {
      M.sync(L);
      u4(L, 'vwJit', st.jit, 0, 0, 0);
      u4(L, 'vwDraw', two, 0, 0, 0);
      if (main) {
        u4(L, 'vwMap', 0, 0, 1, 0);
        if (T.sc > 1) G.viewport(0, 0, T.g.w, T.g.h);
      } else {
        u4(L, 'vwMap', vp[0], vp[1], vp[2] / T.w, 0);
        G.viewport(0, 0, T.g.w, T.g.h);
        sc = G.isEnabled(0x0c11);
        if (sc) G.disable(0x0c11);
      }
      if (wire) {
        u4(L, 'vwTag', 0, 0, 0, 1);
        G.enable(0x8037);
        G.polygonOffset(1.5, 4);
        apply(draw, gl, args);
        G.disable(0x8037);
        u4(L, 'vwTag', 1, 0, 0, 1);
        lines.draw(k, args, (n, a) => apply(native[n], gl, a));
      } else {
        u4(L, 'vwTag', mode.lit ? 1 : 0, e.I.near && lights[1] ? 1 : 0, 0, 1);
        apply(draw, gl, args);
      }
      st.draws++;
    } finally {
      if (wire) {
        G.polygonOffset(K.off[0], K.off[1]);
        if (off) G.enable(0x8037);
        else G.disable(0x8037);
      }
      if (!main || T.sc > 1) G.viewport(vp[0], vp[1], vp[2], vp[3]);
      if (sc) G.enable(0x0c11);
      G.useProgram(K.prog);
    }
    return true;
  };

  const grab = (i, U) => {
    const L = lights[i],
      S0 = r.state;
    if (!L.wired) {
      G.useProgram(L.p);
      M.sync(L);
      G.useProgram(K.prog);
    }
    const B = [];
    for (let [u, t, to, n] of L.tex) {
      if (U) {
        const x = U.get(n);
        if (!x || x.unit === undefined) {
          st.bound[i] = null;
          return;
        }
        u = x.unit;
      }
      const b = S0.texUnits[u];
      if (!b || b[0] !== t) {
        st.bound[i] = null;
        return;
      }
      B.push([to, t, b[1], (S0.samplers && S0.samplers[u]) || null]);
    }
    st.bound[i] = B;
  };

  const wrap = (o, k, mk) => {
    const had = Object.prototype.hasOwnProperty.call(o, k),
      f = o[k];
    let live = true;
    const inner = mk(f);
    const w = function () {
      return apply(live ? inner : f, this, arguments);
    };
    o[k] = w;
    undo.push(() => {
      live = false;
      if (o[k] === w) {
        if (had) o[k] = f;
        else delete o[k];
      }
    });
  };
  const calm = () => {
    const C = ctrl.finegeo && ctrl.finegeo.budget,
      Mt = C && C.meter,
      b = C && C.b;
    if (!Mt || !b || typeof Mt.read !== 'function') return;
    wrap(
      Mt,
      'read',
      (f) =>
        function () {
          const m = apply(f, this, arguments);
          if (!m || typeof m !== 'object') return m;
          let ms = null;
          try {
            if (!ctrl.cameraOverride && typeof b.expectedMs === 'function') {
              const w = b.expectedMs() * (b.k || 1);
              if (w > 0 && isFinite(w)) ms = Math.min(w, 14);
            }
          } catch {}
          return {
            ...m,
            gpuMs: ms,
            cpuMs: null,
            missed: false,
            frameMs: 1000 / 60,
            inFlight: Math.min(m.inFlight || 0, 1),
          };
        },
    );
    if (typeof b.frame === 'function')
      wrap(
        b,
        'frame',
        (f) =>
          function (x) {
            return x && typeof x === 'object' ? f.call(this, { ...x, holdK: true }) : apply(f, this, arguments);
          },
      );
    undo.push(() => {
      try {
        if (typeof Mt.flush === 'function') Mt.flush();
      } catch {}
    });
  };

  const install = () => {
    H = hooks(gl, proto);
    K = track(G, gl, H, units);
    const pre = (n, f) =>
      H.on(
        n,
        (o) =>
          function () {
            if (later.length && this === gl && (!f || f(arguments))) flush();
            return apply(o, this, arguments);
          },
      );
    for (const n of MUTATES) pre(n);
    pre('bindBuffer', (a) => a[0] === 0x8893);
    K.onProg = (p) => {
      st.src = p ? M.has(p) || null : null;
      const e = p ? progs.get(p) : null;
      st.e = solid(e) ? e : null;
      if (!st.e) K.free();
    };
    K.onProg(K.prog);
    M.hook(H, gl, (c) => (c === gl ? st.src : null));
    lines = edges(G, gl, H);
    for (const k of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced', 'drawRangeElements'])
      H.on(
        k,
        (o) =>
          function () {
            if (st.inside && st.e && this === gl && !st.fail) {
              let did = false;
              try {
                did = replay(o, k, arguments);
              } catch (err) {
                note(err);
                st.fail = mode.fam;
              }
              if (did && st.skip) {
                st.skipped = true;
                return;
              }
            }
            if (K.held && this === gl) K.free();
            return apply(o, this, arguments);
          },
      );
    wrap(
      r,
      '_bindGlobals',
      (f) =>
        function (p, lis) {
          const out = apply(f, this, arguments);
          if (st.inside && p && p._handle && !st.fail) {
            try {
              let e = progs.get(p._handle);
              if (e === undefined || (e && !e.src)) {
                e = learn(p, p._handle, p._uniforms);
                if (lost) {
                  broken.add('geo');
                  broken.add('surf');
                  throw new Error('shader');
                }
              }
              if (K.prog === p._handle) K.onProg(K.prog);
              if (mode.lit && e && K.prog === p._handle) {
                if (!st.fresh) begin();
                if (isMain()) {
                  const borrow = (i) => {
                    const d = donors[i].owner;
                    if (!d._handle || !d.ready) return;
                    r.state.useProgram(d._handle);
                    try {
                      f.call(this, d, lis);
                      grab(i, d._handle === donors[i].p ? null : d._uniforms);
                    } finally {
                      r.state.useProgram(p._handle);
                      f.call(this, p, lis);
                    }
                  };
                  if (e === donors[1]) {
                    if (!st.bound[1]) grab(1);
                  } else if (e.I.near && lights[1] && !st.bound[1]) borrow(1);
                  if (e === donors[0]) {
                    if (!st.bound[0]) grab(0);
                  } else if (!st.bound[0] && !st.tried && solid(e)) {
                    st.tried = true;
                    borrow(0);
                  }
                }
              }
            } catch (err) {
              note(err);
              st.fail = mode.lit ? 'light' : mode.fam;
            }
          }
          return out;
        },
    );
    wrap(
      r,
      'renderV2',
      (f) =>
        function (scene, cam, opts) {
          if (
            !mode ||
            !st.armed ||
            st.inside ||
            this !== r ||
            scene !== r.scene ||
            r._probeCapture ||
            (opts && (opts.probe || opts.noPresent))
          )
            return apply(f, this, arguments);
          if (r._evCap || (r.host && r.host.dry)) return apply(f, this, arguments);
          st.inside = true;
          st.fresh = false;
          st.draws = 0;
          const was = r.lastFrame;
          let out;
          try {
            out = apply(f, this, arguments);
          } finally {
            st.inside = false;
            flush();
            K.free();
          }
          const empty = !st.draws && r.lastFrame && r.lastFrame !== was && (seen || !(r.stats && r.stats.drawCalls));
          if (st.draws) seen = true;
          if ((st.draws || empty) && !st.fail) {
            try {
              if (!st.fresh) {
                begin();
                K.free();
              }
              compose();
              st.shown = true;
            } catch (err) {
              note(err);
              st.fail = mode.lit ? 'light' : mode.fam;
            }
          }
          return out;
        },
    );
    calm();
  };
  const uninstall = () => {
    if (K) K.free();
    if (lines) {
      lines.clear();
      lines = null;
    }
    while (undo.length) undo.pop()();
    if (H) H.off();
    H = null;
    K = null;
    M.forget();
  };

  const tex = (L, n, i, t) => {
    const l = (L.u || L.own)[n];
    if (!l) return;
    K.put(i, T2, t);
    G.uniform1i(l, i);
  };
  const into = (t, L) => {
    G.bindFramebuffer(FB, t.fbo);
    G.viewport(0, 0, t.w, t.h);
    if (L) G.useProgram(L.p);
  };
  const lens = (L, c, focus) => {
    const ex = mode.lit === 2 ? BOUNCE : LIGHT;
    G.uniform1i(L.u.uMode, mode.k);
    G.uniform4f(L.u.uCam, c.near, c.far, focus, 0);
    G.uniform4f(L.u.uRes, T.w, T.h, T.n ? 1 / (T.n + 1) : 1, 1);
    G.uniform4f(L.u.uK, ex, 0, T.n, T.sc);
    G.uniformMatrix4fv(L.u.uView, false, r.view);
    G.uniformMatrix4fv(L.u.uProj, false, r.proj);
  };
  const compose = () => {
    const f = r.lastFrame,
      c = f.camera;
    K.scope(() => {
      const src = T.acc[T.i],
        dst = T.acc[T.i ^ 1];
      G.bindVertexArray(vao);
      let A = T.g.tex[0];
      if (mode.lit) {
        if (!st.bound[0] && st.draws) throw new Error('light');
        if (!T.lit) {
          K.put(0, T2, null);
          T.lit = target(G, T.w, T.h, [F16], false);
        }
        const was = G.getParameter(0x8a28);
        if (!ubo) {
          ubo = G.createBuffer();
          G.bindBufferBase(UBO, SLOT, ubo);
          G.bufferData(UBO, r.frame.data.byteLength, 0x88e8);
        }
        G.bindBuffer(UBO, ubo);
        G.bufferSubData(UBO, 0, r.frame.data);
        G.bindBuffer(UBO, was);
        into(T.lit);
        G.clearBufferfv(0x1800, 0, ZERO);
        lights.forEach((L, i) => {
          const B = st.bound[i];
          if (!L || !B) return;
          for (const [u, t, h, sm] of B) K.put(u, t, h, sm);
          G.useProgram(L.p);
          M.sync(L);
          tex(L, 'vwG0', 0, T.g.tex[0]);
          tex(L, 'vwG1', 1, T.g.tex[1]);
          tex(L, 'vwZ', 2, T.g.z);
          G.uniform4f(L.own.vwK, mode.lit - 1, st.jit, i, 0);
          G.drawArrays(4, 0, 3);
        });
        A = T.lit.tex[0];
      }
      const focus =
        c.focusDistance ||
        Math.hypot(c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]) ||
        100;
      const Q = pass('RANGE');
      into(T.rng[T.i ^ 1], Q);
      tex(Q, 'tZ', 0, T.g.z);
      tex(Q, 'tL', 1, A);
      tex(Q, 'tP', 2, T.rng[T.i].tex[0]);
      G.uniform4f(Q.u.uCam, c.near, c.far, focus, 0);
      G.uniform4f(Q.u.uK, !T.seen || st.cut ? 1 : T.n ? 0 : 0.12, mode.lit ? 1 : 0, 0, 0);
      G.drawArrays(4, 0, 3);
      T.seen = true;
      if (mode.k < 2) {
        if (!T.pre) {
          K.put(0, T2, null);
          T.pre = target(G, Math.max(1, T.w >> 1), Math.max(1, T.h >> 1), [F16], false);
        }
        const B = pass('PRE');
        into(T.pre, B);
        tex(B, 'tA', 0, A);
        tex(B, 'tB', 1, T.g.tex[1]);
        tex(B, 'tZ', 2, T.g.z);
        lens(B, c, focus);
        G.drawArrays(4, 0, 3);
      }
      const L = pass('SHOW');
      into(dst, L);
      tex(L, 'tA', 0, A);
      tex(L, 'tB', 1, T.g.tex[1]);
      tex(L, 'tZ', 2, T.g.z);
      tex(L, 'tP', 3, src.tex[0]);
      tex(L, 'tR', 4, T.rng[T.i ^ 1].tex[0]);
      tex(L, 'tO', 5, T.pre ? T.pre.tex[0] : T.g.tex[1]);
      lens(L, c, focus);
      G.drawArrays(4, 0, 3);
      T.i ^= 1;
      T.n = Math.min(T.n + 1, 31);
    });
  };
  const present = () =>
    K.scope(() => {
      const L = pass('COPY');
      G.bindVertexArray(vao);
      G.bindFramebuffer(FB, null);
      G.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      G.useProgram(L.p);
      tex(L, 'tC', 0, T.acc[T.i].tex[0]);
      G.drawArrays(4, 0, 3);
    });

  const subs = new Set();
  const changed = () => {
    for (const f of subs)
      try {
        f();
      } catch {}
  };
  const usable = (m) =>
    !broken.has(m.fam) && (!m.lit || !broken.has('light')) && (m.fam !== 'surf' || solids().every((e) => e.I.cut >= 0));
  const reset = () => {
    st.shown = false;
    st.fail = null;
    if (T) {
      T.n = 0;
      T.seen = false;
    }
  };
  const leave = () => {
    if (!mode) return;
    mode = null;
    uninstall();
    reset();
    freeT();
    if (st.skipped) {
      st.skipped = false;
      try {
        ctrl.resetHistory();
      } catch {}
    }
  };
  const kill = (again) => {
    if (mode) broken.add(st.fail || mode.fam);
    const torn = st.skipped;
    leave();
    changed();
    try {
      if (again && torn) again();
      host.refresh(16);
    } catch {}
  };

  const go = async (id) => {
    if (gone) return false;
    await host.idle();
    if (gone) return false;
    if (id === 'normal') {
      if (mode) {
        leave();
        changed();
        await host.redraw(1);
        host.refresh(16);
      }
      return true;
    }
    const m = MODES.find((x) => x.id === id);
    if (m && mode === m) return true;
    const back = async () => {
      if (mode) {
        leave();
        await host.redraw(1);
        host.refresh(16);
      }
      changed();
      return false;
    };
    if (!m || !usable(m)) return back();
    try {
      pass('SHOW');
      pass('COPY');
      pass('RANGE');
      pass('PRE');
      const ok = await prepare(m);
      if (gone) return false;
      await host.idle();
      if (gone) return false;
      if (!ok) return back();
      if (!mode) install();
      mode = m;
      reset();
      ctrl.resetHistory();
      await host.redraw(1);
      if (mode !== m) return false;
      if (!st.shown && !st.fail) {
        await host.nudge();
        if (mode !== m) return false;
      }
      if (!st.shown) {
        note(m.id + ': nothing drawn');
        kill();
        await host.redraw(1);
        return false;
      }
      host.refresh(16);
      changed();
      return true;
    } catch (err) {
      note(err);
      broken.add(m.fam);
      try {
        if (!mode) uninstall();
      } catch {}
      return back();
    }
  };
  let chain = Promise.resolve(),
    want = 'normal';
  const px = new Uint8Array(4);

  return {
    errors,
    backend: { errors, settled: async () => {} },
    list: () => (gone ? [] : sorted(MODES.filter(usable)).map((m) => describe({ id: m.id }))),
    get mode() {
      return mode ? mode.id : 'normal';
    },
    get active() {
      return !!mode;
    },
    onChange(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
    set(id) {
      const w = (want = id || 'normal');
      const p = chain
        .then(() => (w === want ? go(w) : false))
        .catch((err) => {
          note(err);
          return false;
        });
      chain = p;
      return p;
    },
    frame(render) {
      if (!mode) return render();
      let out;
      st.armed = true;
      try {
        out = render();
      } catch (err) {
        st.armed = false;
        throw err;
      }
      const after = () => {
        st.armed = false;
        try {
          if (!mode) return;
          if (st.fail) {
            kill(render);
            return;
          }
          if (st.shown && T) present();
        } catch (err) {
          note(err);
          try {
            kill(render);
          } catch {}
        }
      };
      if (out && typeof out.then === 'function')
        return out.then(
          (v) => {
            after();
            return v;
          },
          (err) => {
            st.armed = false;
            throw err;
          },
        );
      after();
      return out;
    },
    canvas: () => null,
    async finish() {
      try {
        const was = G.getParameter(0x8caa);
        G.bindFramebuffer(0x8ca8, null);
        G.readPixels(0, 0, 1, 1, 0x1908, 0x1401, px);
        G.bindFramebuffer(0x8ca8, was);
      } catch {}
    },
    dispose() {
      if (gone) return;
      gone = true;
      subs.clear();
      try {
        leave();
        freeT();
        for (const e of progs.values())
          if (e)
            for (const k in e.twins) {
              const L = e.twins[k];
              if (L) {
                M.detach(L);
                drop(G, L);
              }
            }
        for (const k in own) drop(G, own[k]);
        for (const L of lights)
          if (L) {
            M.detach(L);
            drop(G, L);
          }
        if (vao) G.deleteVertexArray(vao);
        if (ubo) G.deleteBuffer(ubo);
      } catch {}
    },
  };
}
