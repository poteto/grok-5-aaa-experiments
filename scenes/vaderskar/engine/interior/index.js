import {
  findInterior,
  interiorLayout,
  previewLayout,
  commitLayout,
  hostOff,
  hostConfig,
  shotOf,
  withoutInterior,
  FLIGHT_KEYS,
} from './layout.js';
import { ranges, mergeLook, postInputs, hideList, lodMap, DEFAULTS } from './look.js';
import { makeRoom, MAX_BOXES } from './room.js';
import { createCulling, pixelRect } from './portals.js';
import { watchContact, cheaperContact } from './contact.js';
import { watchResolve } from './resolve.js';
import { installGraded } from './grade/index.js';
import { U_VEC4, DIM_WGSL, RESTORE_WGSL, FINISH_WGSL, CLEAN_WGSL, markCode } from './wgsl.js';

export { interiorLayout };
export const INTERIOR_VERSION = 2;
const RAW_VIEWS = [1, 2, 4, 7, 8, 9];
const CLASSES = ['ground', 'turf', 'shrub', 'solid', 'tree'];
const isContact = (h) => h === 'contact' || h === 'host.contact';

const pick = (o, ...keys) => {
  for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const off = (v) => v === false || v === 0 || v === '0' || v === 'false';

export function watchPost(E, create, ...a) {
  const o = E.host.options || {};
  if (findInterior(E.parts) && !hostOff(o) && !off(hostConfig(o, E.look || {}).resolve)) {
    try {
      E.interiorResolve = watchResolve(E.device);
    } catch {
      E.interiorResolve = null;
    }
  }
  return create(...a);
}

export async function watchInterior(E, install) {
  if (!findInterior(E.parts) || hostOff(E.host.options || {})) return install(E);
  const w = watchContact(E);
  E.interiorWatch = w.seen;
  try {
    return await install(E);
  } finally {
    w.stop();
  }
}

export const installInterior = (E) => installGraded(E, installSupport);

async function installSupport(E) {
  const part = findInterior(E.parts);
  if (!part || hostOff(E.host.options || {})) return null;
  const L = E.layout,
    state = L.interior || { cfg: hostConfig(E.host.options || {}, E.look || {}), views: new Set(), shot: null };
  const cfg = { ...state.cfg };
  const warn = (m) => {
    E.host.warn?.('[interior] ' + m);
    console.warn('[interior] ' + m);
  };
  const { device } = E;
  const marks = { marked: [], unmarked: [] };
  const useMarks = !off(cfg.markDraws);
  const build = E.pipeline;
  E.pipeline = async (o, extra) => {
    const label = String(o.label || '');
    if (
      !label.startsWith(part.name + '/') ||
      (o.pass || 'opaque') !== 'opaque' ||
      o.shadowOnly ||
      typeof o.code !== 'string'
    )
      return build(o, extra);
    const cls = CLASSES.includes(o.contactClass) ? o.contactClass : CLASSES[o.contactClass - 1] || 'solid';
    const q = { ...o, contactClass: cls };
    if (!useMarks || o.exterior === true || o.shim || o.depthWrite === false) {
      marks.unmarked.push(label);
      return build(q, extra);
    }
    let code = null;
    try {
      code = markCode(o.code, o.fs || 'fs');
    } catch {
      code = null;
    }
    if (!code) {
      marks.unmarked.push(label);
      return build(q, extra);
    }
    try {
      const r = await build({ ...q, code }, extra);
      marks.marked.push(label);
      return r;
    } catch (e) {
      marks.unmarked.push(label);
      warn(`${label}: drawn without the interior mark (${String(e.message || e).slice(0, 160)})`);
      return build(q, extra);
    }
  };
  const ubo = E.g.ubo(U_VEC4 * 16);
  const compiling = compile(device);
  compiling.catch(() => {});
  const cheaper = off(cfg.skipContact) ? Promise.resolve(null) : cheaperContact(E, E.interiorWatch, ubo);
  const I = (E.interior = {
    version: INTERIOR_VERSION,
    part: part.name,
    active: false,
    dry: false,
    look: null,
    room: null,
    marks,
    cfg,
    override: null,
    showMask: false,
    hidden: [],
    lod: null,
    cull: null,
    frame() {},
    draws: (d) => d,
    beforeTransparent() {},
  });
  const init = part.mod.init;
  part.mod = {
    ...part.mod,
    init: (ctx) => {
      ctx.interiorHost = { version: INTERIOR_VERSION, ranges: ranges(E.host.params.defs) };
      const pre = previewLayout(L);
      if (pre) {
        const lay = {};
        Object.defineProperties(lay, Object.getOwnPropertyDescriptors(ctx.layout));
        Object.assign(lay, pre);
        if (lay.default && lay.default === ctx.layout) lay.default = lay;
        ctx.layout = lay;
        if (pre.shots) {
          ctx.shots = pre.shots;
          ctx.duration = pre.duration;
          const fl = pre.flight;
          ctx.camera = (t) => (state.committed ? L.flight(t) : fl(t));
        }
      }
      return init(ctx);
    },
  };
  const early = async () => {
    for (const d of E.draws)
      if (d.owner === part.name) {
        if (d.bake === undefined) d.bake = false;
        if (!cfg.reflect) d.reflect = false;
      }
    const api = part.api || {};
    let shot = shotOf(api) || shotOf(api.inner);
    if ((shot || shotOf(state.mod)) && typeof E.host.retime !== 'function') {
      warn('engine/shell/host.js lacks the retime hook');
      shot = null;
      state.noShot = true;
    }
    const changed = commitLayout(L, { shot, views: pick(api, 'views') || pick(api.inner, 'views') }, warn);
    state.committed = true;
    if (changed)
      E.host.retime(
        L.duration,
        L.cuts.slice(),
        L.shots.map((s) => ({ kind: s.kind, name: s.name, start: s.t0, end: s.t1 })),
      );
    for (const p of E.parts) {
      const ctx = p.ctx;
      if (!ctx) continue;
      if (changed) {
        ctx.duration = L.duration;
        ctx.shots = L.shots;
      }
      const lay = ctx.layout;
      if (lay && lay !== L) {
        if (changed) for (const k of FLIGHT_KEYS) lay[k] = L[k];
        lay.views = L.views;
        if (lay.default && lay.default !== lay && lay.default !== L && typeof lay.default === 'object')
          lay.default = L.default;
      }
    }
    E.lateInit.forEach((f, i) => {
      if (!/bake/.test(f.label || '')) return;
      const g = (...a) => withoutInterior(L, () => f(...a));
      g.label = f.label;
      E.lateInit[i] = g;
    });
  };
  early.label = 'interior.layout';
  (E.lateInit ||= []).unshift(early);
  const late = async () => {
    const [pipes, cheap, n] = await Promise.all([compiling, cheaper, E.interiorResolve?.ready() || 0]);
    setup(E, I, part, state, cfg, { ...pipes, cheap, resolve: n ? E.interiorResolve : null }, ubo, warn);
  };
  late.label = 'interior';
  E.lateInit.push(late);
  return I;
}

async function compile(device) {
  const F = GPUShaderStage.FRAGMENT;
  const layout = (n) =>
    device.createBindGroupLayout({
      label: 'interior',
      entries: [
        { binding: 0, visibility: F, buffer: { type: 'uniform' } },
        { binding: 1, visibility: F, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: F, texture: { sampleType: 'float' } },
        ...(n > 3 ? [{ binding: 3, visibility: F, texture: { sampleType: 'float' } }] : []),
      ],
    });
  const l3 = layout(3),
    l4 = layout(4),
    fmt = 'rgba16float';
  const keepA = { srcFactor: 'zero', dstFactor: 'one' };
  const make = async (label, code, bgl, targets) => {
    const module = device.createShaderModule({ label, code });
    const info = await module.getCompilationInfo(),
      errs = info.messages.filter((x) => x.type === 'error');
    if (errs.length)
      throw new Error(
        `${label}: ` +
          errs
            .slice(0, 3)
            .map((x) => `line ${x.lineNum}: ${x.message}`)
            .join('\n'),
      );
    const pipe = await device.createRenderPipelineAsync({
      label,
      layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets },
    });
    return {
      pipe,
      bind: (...r) =>
        device.createBindGroup({ layout: bgl, entries: r.map((resource, binding) => ({ binding, resource })) }),
    };
  };
  const [dim, restore, finish, clean] = await Promise.all([
    make('interior.dim', DIM_WGSL, l3, [
      { format: fmt, writeMask: 0x7, blend: { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: keepA } },
    ]),
    make('interior.restore', RESTORE_WGSL, l4, [
      {
        format: fmt,
        writeMask: 0x7,
        blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: keepA },
      },
    ]),
    make('interior.finish', FINISH_WGSL, l4, [{ format: fmt }, { format: fmt }]),
    make('interior.clean', CLEAN_WGSL, l3, [{ format: fmt }]),
  ]);
  return { dim, restore, finish, clean };
}

function setup(E, I, part, state, cfg, pipes, ubo, warn) {
  const { device, g } = E,
    L = E.layout,
    api = part.api || {},
    inner = api.inner || {};
  const get = (...k) => pick(api, ...k) ?? pick(inner, ...k);
  const P = E.host.params.values,
    R = ranges(E.host.params.defs);
  const defaults = mergeLook([cfg.defaults], R, DEFAULTS);
  const lookAt = get('lookAt'),
    owner = api.lookAt ? api : inner;
  const fixedLook = get('look') ?? part.mod.look;
  let roomSrc,
    room = null;
  const syncRoom = () => {
    const r = get('room') ?? part.mod.room;
    if (r !== roomSrc) {
      roomSrc = r;
      room = I.room = makeRoom(r, warn);
    }
    return room;
  };
  syncRoom();
  I.ranges = R;
  if (part.ctx) {
    const add = part.ctx.addDraw;
    part.ctx.addDraw = (o) => add({ ...o, bake: o.bake ?? false, reflect: o.reflect ?? false });
  }
  const ownViews = () => [...state.views].map((k) => L.views[k]).filter(Boolean);
  const viewOf = (cam) => {
    if (cam.viewName) return state.views.has(cam.viewName) ? L.views[cam.viewName] : null;
    if (cam.shotIndex !== undefined) return null;
    for (const v of ownViews()) {
      const dx = v.position[0] - cam.position[0],
        dy = v.position[1] - cam.position[1],
        dz = v.position[2] - cam.position[2];
      if (dx * dx + dy * dy + dz * dz > 0.0025) continue;
      const f = [v.target[0] - v.position[0], v.target[1] - v.position[1], v.target[2] - v.position[2]],
        l = Math.hypot(...f) || 1;
      if ((f[0] * cam.fwd[0] + f[1] * cam.fwd[1] + f[2] * cam.fwd[2]) / l > 0.9999) return v;
    }
    return null;
  };
  let failed = false;
  const resolveLook = (cam) => {
    if (E.disabled.has(part.name) || I.enabled === false) return null;
    const rm = syncRoom(),
      pos = [cam.position[0], cam.position[1], cam.position[2]];
    const shot =
      state.shots && cam.shotIndex !== undefined ? state.shots.find((s) => s.name === cam.shot) || null : null;
    const view = shot ? null : viewOf(cam);
    const src = shot || view;
    let base = null;
    if (typeof lookAt === 'function') {
      try {
        base = lookAt.call(owner, pos, cam);
      } catch (e) {
        if (!failed) {
          failed = true;
          warn('lookAt failed: ' + (e.message || e));
        }
        base = null;
      }
      if (base === true) base = {};
    } else if (rm ? rm.inside(pos) : !!src)
      base = (typeof fixedLook === 'function' ? fixedLook(pos, cam) : fixedLook) || {};
    if (!base || typeof base !== 'object') return null;
    const host = E.look || {};
    const tuned = shot ? host.shotLook?.[shot.name] : view ? host.views?.[view.viewName] : null;
    const free = !src && !cam.viewName && cam.shotIndex === undefined;
    const own = src || free ? cam.look : null;
    const layers = [base, src?.look, own, tuned, cfg.look, I.override];
    const look = mergeLook(layers, R, defaults);
    const from = (k) => {
      for (const o of [
        I.override,
        cfg,
        tuned,
        own,
        src?.look,
        src || free ? cam : null,
        src,
        base,
        api,
        rm?.src,
        part.mod,
      ])
        if (o && o[k] !== undefined && o[k] !== null) return o[k];
      return undefined;
    };
    const extra = {};
    for (const o of layers)
      if (o)
        for (const k in o)
          if (!(k in R) && Number.isFinite(o[k]) && !['lod', 'cull', 'contactOutside'].includes(k)) extra[k] = o[k];
    const sv = cfg.savings || {};
    return {
      look,
      extra,
      hide: from('hide') ?? sv.hide,
      lod: from('lod') ?? sv.lod,
      outside: from('contactOutside') ?? sv.contactOutside,
      cull: from('cull') ?? sv.cull,
    };
  };
  I.lookFor = (cam) => resolveLook(cam)?.look || null;
  const outdoor = E.lookAt;
  let cur = null,
    curCam = null;
  E.lookAt = (cam) => {
    const r = resolveLook(cam);
    cur = r;
    curCam = cam;
    if (!r) return outdoor(cam);
    return { ...r.extra, ...r.look, interior: true };
  };
  const U = new Float32Array(U_VEC4 * 4),
    UB = { buffer: ubo };
  let S = null;
  const free = () => {
    if (S) {
      S.c?.destroy();
      S.a.destroy();
      S = null;
    }
  };
  const targets = () => {
    const T = E.T;
    if (S && S.T === T) return S;
    free();
    const a = g.tex(T.w, T.h, 'rgba16float', { label: 'interior.aux', nostore: 1 });
    const att = (view) => ({ view, loadOp: 'load', storeOp: 'store' });
    S = {
      T,
      c: null,
      a,
      dim: pipes.dim.bind(UB, T.depth.view, T.aux.view),
      clean: pipes.clean.bind(UB, T.depth.view, a.view),
      p3: { label: 'interior.clean', colorAttachments: [{ view: T.aux.view, loadOp: 'clear', storeOp: 'store' }] },
      p1: { label: 'interior', colorAttachments: [att(T.color.view)] },
      p2: {
        label: 'interior.finish',
        colorAttachments: [
          { view: T.color.view, loadOp: 'clear', storeOp: 'store' },
          { view: T.aux.view, loadOp: 'clear', storeOp: 'store' },
        ],
      },
      size: [T.w, T.h],
    };
    return S;
  };
  const withColor = (s) => {
    if (!s.c) {
      const T = s.T,
        c = (s.c = g.tex(T.w, T.h, 'rgba16float', { label: 'interior.color', nostore: 1 }));
      s.restore = pipes.restore.bind(UB, T.depth.view, T.aux.view, c.view);
      s.finish = pipes.finish.bind(UB, T.depth.view, s.a.view, c.view);
    }
    return s;
  };
  const run = (enc, p, bg, desc) => {
    const rp = enc.beginRenderPass(desc);
    rp.setPipeline(p.pipe);
    rp.setBindGroup(0, bg);
    rp.draw(3);
    rp.end();
  };
  const copy = (enc, from, to) => enc.copyTextureToTexture({ texture: from.t }, { texture: to.t }, S.size);
  const clean = (enc) => {
    const s = targets();
    copy(enc, s.T.aux, s.a);
    run(enc, pipes.clean, s.clean, s.p3);
  };
  const slots = [...new Set(E.parts.map((p) => p.slot))].filter((s) => s !== part.slot);
  const slotOf = Object.fromEntries(E.parts.map((p) => [p.name, p.slot]));
  let was = false,
    hide = null,
    hasTrans = false,
    copied = false,
    jump = false,
    flags = 0,
    early = false,
    drew = false;
  const skipped = () => E.skip?.has('host.interior');
  const matches = (d, h) => {
    const slot = d.slot || slotOf[d.owner] || d.owner,
      name = String(d.name || '');
    if (h === slot || h === d.owner || h === name || (h === 'backdrop' && d.owner === 'host.backdrop')) return true;
    const i = h.indexOf('/');
    if (i < 0) return false;
    const who = h.slice(0, i),
      what = h.slice(i + 1);
    return (who === slot || who === d.owner) && String(d.label || name.slice(name.indexOf('/') + 1)).startsWith(what);
  };
  const guarded = new WeakSet();
  const guard = (d) => {
    if (guarded.has(d)) return;
    guarded.add(d);
    const vis = d.visible,
      bv = d.beforeView;
    d.visible = (v) => !(d.interiorHidden && v.kind === 'main') && (!vis || vis.call(d, v));
    if (bv)
      d.beforeView = (enc, v, F) => {
        if (!(d.interiorHidden && v.kind === 'main')) return bv.call(d, enc, v, F);
      };
  };
  const guardHook = (h) => {
    if (guarded.has(h)) return;
    guarded.add(h);
    const r = h.run;
    h.run = (enc, F) => {
      if (!h.interiorHidden) return r.call(h, enc, F);
    };
  };
  let touched = [];
  const culling = createCulling(E, part, (d) => d.slot || slotOf[d.owner] || d.owner);
  I.frame = (f, F) => {
    if (curCam !== f.view) E.lookAt(f.view);
    curCam = null;
    for (const d of touched) d.interiorHidden = false;
    touched = [];
    const on = !!cur;
    jump = on !== was;
    was = on;
    if (jump && f.continuous) {
      F.reset = true;
      F.continuous = false;
      F.cut = true;
    }
    I.active = on;
    I.dry = on && !I.keepReflection;
    I.look = on ? cur.look : null;
    early = false;
    flags = 0;
    F.interior = on;
    drew = false;
    if (!on) {
      hide = null;
      I.hidden = [];
      I.lod = null;
      I.cull = null;
      culling.off();
      return;
    }
    F.look = { ...cur.extra, ...cur.look, interior: true };
    hide = hideList(cur.hide);
    I.hidden = hide || [];
    if (hide) {
      for (const h of E.hooks)
        if (h.owner !== part.name && h.stage !== 'pre' && hide.some((k) => matches(h, k))) {
          guardHook(h);
          h.interiorHidden = true;
          touched.push(h);
        }
      for (const h of E.hooks)
        if (
          h.owner !== part.name &&
          h.stage === 'pre' &&
          hide.some((k) => matches(h, k)) &&
          !E.draws.some((d) => d.owner === h.owner && d.shadowPipeline)
        ) {
          guardHook(h);
          h.interiorHidden = true;
          touched.push(h);
        }
    }
    const lod = (I.lod = lodMap(cur.lod, slots));
    if (lod) {
      const main = F.main,
        b = (main.biased ||= {});
      for (const k in lod) {
        const prev = b[k]?.lodScale ?? F.lodScale;
        b[k] = { ...main, biased: null, lodScale: prev / lod[k] };
      }
    }
    const walled = !E.disabled.has('buildings') && !(hide && hide.some((h) => /^(buildings|hero)/.test(h)));
    I.cull = F.cull = f.debugView ? (culling.off(), null) : culling.frame(F, room, cur.cull, true, walled);
    const T = E.T,
      cam = F.cam,
      main = F.main,
      rm = room;
    const loc = rm ? rm.dirToLocal : (v) => v,
      eye = rm ? rm.toLocal(cam.position) : cam.position;
    const n = rm ? Math.min(MAX_BOXES, rm.boxes.length) : 0;
    U.set([eye[0], eye[1], eye[2], n], 0);
    U.set([...loc(cam.fwd), F.near || 0.1], 4);
    U.set([...loc(cam.right).map((v) => v * cam.tanX), main.jitter?.[0] || 0], 8);
    U.set([...loc(cam.up).map((v) => v * cam.tanY), main.jitter?.[1] || 0], 12);
    U.set([T.w, T.h, 1 / T.w, 1 / T.h], 16);
    if (rm)
      for (let i = 0; i < n; i++) {
        const b = rm.boxes[i],
          m = rm.margin;
        U.set([b.min[0] - m, b.min[1] - m, b.min[2] - m, 0, b.max[0] + m, b.max[1] + m, b.max[2] + m, 0], 24 + i * 8);
      }
    U[20] = 2 ** -cur.look.exterior;
    U[21] = 1 - cur.look.contact;
    U[22] = 1;
    U[23] = 0;
    flags = 0;
  };
  const watch = (d) => {
    if (guarded.has(d) || !d.draw) return;
    guarded.add(d);
    const f0 = d.draw;
    d.draw = function (rp, v, F) {
      if (v.kind === 'main') drew = true;
      return f0.call(this, rp, v, F);
    };
  };
  I.draws = (list) => {
    if (!I.active) {
      if (I.marks.marked.length) for (const d of list) if (d.owner === part.name && d.pass === 'opaque') watch(d);
      return list;
    }
    let out = list;
    if (hide && hide.length) {
      out = [];
      for (const d of list) {
        if (d.owner === part.name || !hide.some((k) => matches(d, k))) {
          out.push(d);
          continue;
        }
        if (d.pass === 'opaque' && d.shadowPipeline) {
          guard(d);
          d.interiorHidden = true;
          touched.push(d);
          out.push(d);
        }
      }
    }
    hasTrans = false;
    copied = false;
    let water = false;
    for (const d of out) {
      if (d.pass === 'transparent') hasTrans = true;
      else if (d.pass === 'water') water = true;
    }
    const live = (h) => h.enabled !== false && !E.disabled.has(h.owner) && !E.skip.has(h.owner);
    copied =
      water || hasTrans || E.hooks.some((h) => h.stage.startsWith('after') && h.stage !== 'afterCull' && live(h));
    return out;
  };
  const canMask = () => !!room || I.marks.marked.length > 0;
  const wantDim = () => cur.look.exterior > 0 && canMask() && !RAW_VIEWS.includes(E.dbg) && !skipped();
  const plan = (F) => {
    const dim = wantDim();
    early = hasTrans && dim;
    flags = (!early && dim ? 1 : 0) | (needClass ? 4 : 0) | (I.showMask ? 8 : 0);
    U[22] = 1 / Math.max(F.exposure, 1e-3);
    U[23] = flags;
    device.queue.writeBuffer(ubo, 0, U);
  };
  let contactMod = null;
  let needClass = false;
  contactMod =
    E.modules.find((m) => m.name === 'host.contact') ||
    E.modules.find((m) => /contact/i.test(m.name || '') && m.afterOpaque) ||
    null;
  if (contactMod?.afterOpaque) {
    const orig = contactMod.afterOpaque;
    I.contactPass = (f, F, ...rest) => orig.call(contactMod, f, F, ...rest);
    contactMod.afterOpaque = function (f, F, ...rest) {
      const run0 = I.contactPass;
      if (!I.active) return run0(f, F, ...rest);
      const none = () => {
        if (E.light.screen?.u) E.light.screen.u[0] = 0;
      };
      if (hide && hide.some(isContact)) return none();
      const k = cur.look.contact;
      if (k >= 1 || contactMod.debug) return run0(f, F, ...rest);
      if (!canMask()) return none();
      const outside = k > 0 || !!(cur.outside ?? I.contactOutside);
      if (!outside || (k <= 0 && I.cull?.empty)) return none();
      if (skipped()) return run0(f, F, ...rest);
      const s = withColor(targets());
      copy(f.encoder, s.T.color, s.c);
      let r;
      if (k <= 0 && pipes.cheap && !f.debugView) {
        const rc = I.cull?.rect,
          rect = rc ? pixelRect(rc, s.T.w, s.T.h, 4) : null;
        r = pipes.cheap.run(f, rect, () => run0(f, F, ...rest));
        const rp = f.encoder.beginRenderPass(s.p1);
        if (rect) rp.setScissorRect(rect[0], rect[1], rect[2], rect[3]);
        rp.setPipeline(pipes.restore.pipe);
        rp.setBindGroup(0, s.restore);
        rp.draw(3);
        rp.end();
        return r;
      }
      r = run0(f, F, ...rest);
      run(f.encoder, pipes.restore, s.restore, s.p1);
      return r;
    };
  }
  I.contactOutside = !!pipes.cheap;
  I.cheapContact = !!pipes.cheap;
  const tagged = contactMod?.tags?.tagged || {};
  needClass = E.draws.some(
    (d) => d.owner === part.name && d.pass === 'opaque' && !d.shadowOnly && d.depthWrite !== false && !tagged[d.name],
  );
  I.beforeTransparent = (f, F) => {
    if (!I.active || !early) return;
    const s = targets();
    run(f.encoder, pipes.dim, s.dim, s.p1);
    copy(f.encoder, s.T.color, s.T.scene);
    if (s.T.sceneMips > 1) E.helpers?.genMipsFast?.(s.T.scene, f.encoder);
  };
  E.modules.unshift({
    resize() {
      free();
    },
    beforeOpaque(f, F) {
      if (I.active) plan(F);
    },
    dispose() {
      free();
      ubo.destroy();
    },
  });
  E.modules.push({ name: 'host.interior' });
  const post = E.post;
  I.post = post.render.bind(post);
  I.tunedResolve = !!pipes.resolve;
  post.render = function (f, enc, c, Pm) {
    const render = I.post,
      reset = c.reset || jump;
    if (!I.active) {
      if (drew) clean(enc);
      return render(f, enc, jump ? { ...c, reset: true } : c, Pm);
    }
    const s = targets();
    if (!copied) copy(enc, s.T.depth, s.T.sceneDepth);
    const marked = I.marks.marked.length > 0,
      fl = skipped() ? 0 : flags;
    if (fl === 1) run(enc, pipes.dim, s.dim, s.p1);
    if (fl > 1) {
      withColor(s);
      copy(enc, s.T.color, s.c);
      copy(enc, s.T.aux, s.a);
      run(enc, pipes.finish, s.finish, s.p2);
    } else if (marked) clean(enc);
    const q = postInputs(cur.look, Pm || P, cur.extra);
    const cc = { ...c, reset, look: q.look };
    return I.tunedResolve && pipes.resolve && !skipped()
      ? pipes.resolve.run(enc, () => render(f, enc, cc, q.P))
      : render(f, enc, cc, q.P);
  };
}
