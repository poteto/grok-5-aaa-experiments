import { createShader as __create } from './shade.js';
export const createShader = (host) => guardShader(__create, host);

import { CONF } from './guard-conf.js';

const KNOWN = new Set(['history', 'lean', 'works', 'finish', 'stgeo', 'stsurf', 'stlight']);
const CLOCK = /frame\.camPos\.w|frame\.stage\.y|frame\.misc\.y|frame\.params\.x/;
const idOf = (m) => String(m.modId || m.constructor?.id || '');
const plainVal = (v) => typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length < 40);
const lodOf = (E) => E.services?.lod || globalThis.LOD || null;
const wetOf = (E) => E.services?.crownWet || globalThis.crownWet || null;

const seen = new WeakMap();
export function see(fn, ctx, code, label, targets, layouts, ...rest) {
  const E = ctx?.engine;
  if (E) {
    let s = seen.get(E);
    if (!s) seen.set(E, (s = {}));
    s[String(label).slice(2)] = { code, targets, layouts };
  }
  return fn(ctx, code, label, targets, layouts, ...rest);
}

const off = (E) => !!E.off?.has('speedStationGuard');

function lodMeshes(E, world) {
  const L = lodOf(E),
    out = [];
  const take = (s) => {
    if (!s || typeof s !== 'object') return;
    const g = s.geo || s.levels?.[0]?.geo;
    if (!g?.ni || !g.f || !g.b || !g.idx) return;
    let inst = s.inst || null;
    if (inst && !ArrayBuffer.isView(inst)) {
      if (!Array.isArray(inst) || !inst[0]?.m) return;
      const T = new Float32Array(inst.length * 16);
      inst.forEach((q, i) => T.set(Array.from(q.m).slice(0, 12), i * 16));
      inst = T;
    }
    out.push({ geo: g, inst });
  };
  for (const k of ['sources', 'meshes', 'srcs']) {
    const v = L?.[k];
    if (v) for (const s of v instanceof Map ? v.values() : Array.isArray(v) || v instanceof Set ? v : []) take(s);
  }
  return out;
}

export function guardShader(create, host) {
  const E = host.ctx.engine,
    G = (E.speedGuard = {
      notes: [],
      aside: '',
      cacheAside: '',
      lod: !!CONF.lod,
      drops: 0,
      frames: 0,
      held: 0,
      resets: 0,
      idle: '',
      period: 0,
      anim: [],
    });
  if (off(E)) return create(host);
  let h = host;
  try {
    const S = seen.get(E) || {},
      real = S.Shade;
    if (CONF.aside) G.aside = CONF.aside;
    else if (CONF.see && !real) G.aside = 'the full shading pass was not seen being built';
    else if (real) {
      const fmt = [...(real.targets || [])].map((t) =>
        typeof t === 'string' ? t : t?.blend || t?.writeMask !== undefined ? '?' : t?.format,
      );
      if (fmt.join() !== host.formats.join()) G.aside = 'the shading pass writes other targets';
      else {
        h = { ...host };
        if (real.code !== host.code) {
          h.code = real.code;
          G.notes.push('follows the changed shading source');
        }
        if (
          real.layouts &&
          (real.layouts.length !== host.layouts.length || real.layouts.some((l, i) => l !== host.layouts[i]))
        ) {
          h.layouts = real.layouts;
          G.notes.push('follows the changed shading bindings');
        }
      }
    }
    if (!G.aside && (CONF.lod || lodOf(E))) {
      const M = host.world?.meshes || [],
        hid = M.filter((m) => m.proxyOnly);
      if (hid.length) {
        const extra = lodMeshes(E, host.world);
        h = {
          ...h,
          world: {
            meshes: [
              ...M.filter((m) => !m.proxyOnly),
              ...(extra.length ? extra : hid.map((m) => ({ geo: m.geo, inst: m.inst }))),
            ],
          },
        };
        G.notes.push(`materials chosen with ${hid.length} hidden base mesh(es)`);
      }
    }
  } catch (e) {
    G.aside = 'check failed: ' + (e?.message || e);
  }
  if (G.aside) {
    console.warn('[speed-station] specialized shading left out:', G.aside);
    return {
      on: false,
      builds: 0,
      state: 'skipped',
      error: G.aside,
      active: false,
      busy: null,
      used: 0,
      misses: 0,
      draw: () => false,
      attach() {},
      vis: () => false,
    };
  }
  const api = create(h);
  const attach = api.attach;
  api.attach = (mk, more) => attach((ctx, c) => guardCache(mk, ctx, c, G), more);
  return api;
}

function sigOf(o, skip) {
  if (!o || typeof o !== 'object') return '';
  let s = '';
  for (const k of Object.keys(o)) {
    if (skip.test(k)) continue;
    const d = Object.getOwnPropertyDescriptor(o, k);
    let v = d && 'value' in d ? d.value : undefined;
    if (d?.get && /^(error|shadowError|debug|on|enabled|version|keepDefault|gain)$/.test(k)) {
      try {
        v = o[k];
      } catch {}
    }
    if (plainVal(v)) s += k + '=' + v + ';';
  }
  return s;
}
const MOVING =
  /^(t|dt|time|now|frame|frames|ms|drawn|tris|calls|count|n|stats|last|tick|fps|cam|eye|view|dist|sel|used|visible|culled|tris\w*|drawn\w*|\w*Ms|\w*Tris|\w*Count|\w*Time)$/;

function guardCache(create, ctx, c, G) {
  const E = ctx.engine,
    S = seen.get(E) || {};
  if (CONF.cacheAside) {
    G.cacheAside = CONF.cacheAside;
    throw new Error(CONF.cacheAside);
  }
  let h = c;
  if (S.Resolve && typeof S.Resolve.code === 'string' && c.resolve && !S.Resolve.code.endsWith(c.resolve)) {
    const i = S.Resolve.code.indexOf('@group(1) @binding(1)');
    h = { ...h, resolve: i >= 0 ? S.Resolve.code.slice(i) : '' };
    G.notes.push('follows the changed resolve pass');
  }
  if (S.Vis && c.vis && S.Vis.code !== c.vis) {
    h = { ...h, vis: S.Vis.code };
    G.notes.push('follows the changed visibility pass');
  }
  let api;
  try {
    api = create(ctx, h);
  } catch (e) {
    G.cacheAside = String(e?.message || e);
    throw e;
  }
  try {
    watch(api, ctx, h, G);
  } catch (e) {
    console.warn('[speed-station] guard:', e?.message || e);
  }
  return api;
}

function watch(api, ctx, c, G) {
  const E = ctx.engine,
    d = ctx.device,
    cfg = api.cfg,
    base = cfg.period;
  const tuned = ctx.options?.speedStation?.cache?.period !== undefined;
  const quick = Math.min(base, CONF.quick || 4);
  const mods = (ctx.services?.materials?.mods || []).filter((b) => b?.mod && !KNOWN.has(b.mod.name));
  const bufs = new Set();
  for (const b of mods) {
    if (CLOCK.test(b.wgsl || '') || CONF.anim.includes(b.mod.name)) G.anim.push(b.mod.name);
    for (const r of b.res || []) {
      const q = r.value?.buffer || r.value;
      if (typeof GPUBuffer !== 'undefined' && q instanceof GPUBuffer) bufs.add(q);
    }
  }
  if (CONF.clock && !G.anim.length) G.anim.push('added shading');
  const matBuf = mods.length ? ctx.services?.fields?.buffers?.materials : null;
  const spans = mods
    .filter((b) => b.at !== undefined)
    .map((b) => [b.at * 16, b.at * 16 + (b.data?.byteLength || b.mod.data?.(b)?.byteLength || 0)]);
  if (matBuf && spans.length) bufs.add(matBuf);
  let wrote = false,
    streak = 0,
    quiet = 0,
    armed = false;
  const last = new Map();
  const mine = (b, o, n) => bufs.has(b) && (b !== matBuf || spans.some(([a, z]) => o < z && o + n > a));
  if (bufs.size || CONF.wet) {
    const Q = d.queue,
      wb = Q.writeBuffer;
    Q.writeBuffer = function (b, o, data, off0 = 0, size) {
      if (armed && bufs.has(b))
        try {
          const k = data.BYTES_PER_ELEMENT || 1,
            u = ArrayBuffer.isView(data)
              ? new Uint8Array(
                  data.buffer,
                  data.byteOffset + off0 * k,
                  size === undefined ? data.byteLength - off0 * k : size * k,
                )
              : new Uint8Array(data, off0, size ?? data.byteLength - off0);
          if (mine(b, o, u.length)) {
            const key = b.label + ':' + o + ':' + u.length;
            let m = last.get(b);
            if (!m) last.set(b, (m = new Map()));
            const p = m.get(key);
            let same = !!p && u.length <= 65536;
            if (same)
              for (let i = 0; i < u.length; i++)
                if (u[i] !== p[i]) {
                  same = false;
                  break;
                }
            if (!same) {
              wrote = true;
              if (u.length <= 65536) m.set(key, u.slice());
            }
          }
        } catch {
          wrote = true;
        }
      return wb.apply(this, arguments);
    };
  }
  const reserved = new Set();
  let W0 = null,
    bump = 0;
  const hookWet = (W) => {
    W0 = W;
    for (const k of ['set', 'remove', 'clear', 'update', 'reserve']) {
      const f = W[k];
      if (typeof f !== 'function') continue;
      try {
        W[k] = function (...a) {
          const r = f.apply(this, a);
          if (k === 'update') wrote = true;
          else bump++;
          if (k === 'reserve') {
            reserved.add(a[1] ?? a[0]?.id ?? reserved.size);
            if (r?.buffer) bufs.add(r.buffer);
          }
          return r;
        };
      } catch {}
    }
  };
  const ids = new WeakMap();
  let nid = 0;
  const gid = (o) => {
    if (!o || typeof o !== 'object') return 0;
    let i = ids.get(o);
    if (!i) ids.set(o, (i = ++nid));
    return i;
  };
  const gridSig = () => {
    const I = globalThis.crownWetInput;
    let s = '',
      v = '';
    if (I && typeof I === 'object')
      for (const k of Object.keys(I)) {
        const g = I[k];
        if (!g) continue;
        s +=
          k +
          ':' +
          gid(g) +
          ':' +
          gid(g.data) +
          ':' +
          (g.gain ?? 1) +
          ':' +
          (g.keepDefault ?? '') +
          ':' +
          (g.hold ?? '') +
          ':' +
          (g.decay ?? '') +
          ';';
        v += (g.version ?? 0) + ';';
      }
    return [s, v];
  };
  const drift = new Set();
  let prev = null,
    prevV = '',
    prevL = null,
    prevW = null,
    offN = -1,
    offS = '';
  const changed = (a, b) => {
    const A = new Map(a.split(';').map((x) => x.split('='))),
      out = [];
    for (const x of b.split(';')) {
      const [k, v] = x.split('=');
      if (k && A.get(k) !== v) out.push(k);
    }
    return out;
  };
  const run = new Map();
  const settle = (tag, a, b) => {
    if (a === null || a === b) {
      for (const k of run.keys()) if (k.startsWith(tag)) run.set(k, 0);
      return false;
    }
    let hit = false;
    for (const k of changed(a, b)) {
      const id = tag + k;
      if (drift.has(id)) continue;
      const n = (run.get(id) || 0) + 1;
      run.set(id, n);
      if (n > 6 && !/^(error|shadowError|debug|on|enabled|version)$/.test(k)) {
        drift.add(id);
        continue;
      }
      hit = true;
    }
    return hit;
  };
  const lookK = ctx.services?.station?.look || {};
  const own = new Set(mods.flatMap((b) => Object.keys(b.mod.knobs || {})));
  const dbgK = [...own].filter((k) => /(dbg|debug)/i.test(k)),
    errK = [...own].filter((k) => /lod.*err/i.test(k));
  const begin = api.begin;
  let look = null;
  if (CONF.lod) look = () => {};
  api.begin = (enc, fr, mask, split) => {
    G.frames++;
    try {
      armed = true;
      const L = lodOf(E),
        W = wetOf(E);
      if (L) G.lod = true;
      if (W && W !== W0) hookWet(W);
      let drop = false,
        hold = '';
      if (L) {
        let s = sigOf(L, MOVING);
        if (L.systems instanceof Map)
          for (const [n, q] of L.systems) s += sigOf(q, MOVING).replace(/(^|;)(?=[^;])/g, '$1' + n + '/');
        if (settle('l.', prevL, s)) drop = true;
        prevL = s;
        if (L.debug && +L.debug > 0) hold = 'level-of-detail debug view';
        else if (L.error === 0) hold = 'level-of-detail reference render (error 0)';
      }
      if (W || globalThis.crownWetInput) {
        const [s, v] = gridSig(),
          w = sigOf(W, MOVING) + '#' + bump + s;
        if (settle('w.', prevW, w)) drop = true;
        if (prevW !== null && v !== prevV) wrote = true;
        prevW = w;
        prevV = v;
      }
      if (E.off && (L || W || mods.length || CONF.lod || CONF.wet)) {
        if (E.off.size !== offN || E.off !== prev) {
          const s = [...E.off].sort().join();
          if (offN >= 0 && s !== offS) drop = true;
          offN = E.off.size;
          offS = s;
          prev = E.off;
        }
      }
      if (wrote) {
        wrote = false;
        streak++;
        quiet = 0;
        if (streak < 3) drop = true;
      } else if (++quiet > 4) streak = 0;
      const moving = G.anim.length > 0 || streak >= 3 || reserved.size > 0 || !!W;
      if (!tuned) cfg.period = moving ? quick : base;
      G.period = cfg.period;
      if (!hold && dbgK.some((k) => lookK[k] > 0.5)) hold = 'level-of-detail or wetness debug view';
      if (!hold && errK.some((k) => lookK[k] === 0)) hold = 'level-of-detail reference render (error 0)';
      if (cfg.hold || E.speedGuardHold) hold ||= 'held by an add-on';
      if (hold) {
        G.idle = hold;
        api.drop();
        return false;
      }
      if (drop) {
        api.drop();
        G.drops++;
      }
      G.idle = '';
      const r0 = api.resets,
        ok = begin(enc, fr, mask, split);
      if (ok && G.lod && fr.historyValid) {
        try {
          (look ||= census(ctx, G))(enc, mask);
        } catch {
          look = () => {};
        }
      }
      if (ok) {
        G.held++;
        if (api.resets !== r0 && !drop && fr.historyValid) G.resets++;
      } else {
        const v = fr.frame.views,
          tr = ctx.services.transport;
        if (E.dynamic?.list?.length) G.idle = 'engine.dynamic holds moving geometry';
        else if (E._hadMoving)
          G.idle =
            'moving shadow casters' +
            (() => {
              const m = E.modules.filter((q) => q.dynamicShadow && q.drawShadow).map(idOf);
              return m.length ? ' (' + m.join(', ') + ')' : '';
            })();
        else if (tr?.occluders?.length) G.idle = 'moving occluders';
        else if (api.move > cfg.maxMove) G.idle = 'fast camera motion';
        else if (v.flashPos?.[3] > 0 || v.beamOrigin?.[3] > 0 || v.flashDir?.[3] > 0) G.idle = 'lightning or beam';
        else if (api.error) G.idle = api.error;
      }
      return ok;
    } catch (e) {
      console.warn('[speed-station] guard off:', e?.message || e);
      api.begin = begin;
      cfg.period = base;
      api.drop();
      return begin(enc, fr, mask, split);
    }
  };
}

export function guardGlow(info) {
  if (CONF.glow) info.glowAlways = true;
}

const CENSUS = /* wgsl */ `
// #include globals
// #include math
// #include view
@group(1) @binding(0) var g0: texture_2d<f32>;
@group(1) @binding(1) var gD: texture_depth_2d;
@group(1) @binding(2) var gV: texture_2d<f32>;
@group(1) @binding(3) var<storage, read_write> o: array<atomic<u32>, 40>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let q = vec2i(g.xy) * 8 + 4;
  if (any(q >= vec2i(frame.resolution.xy))) { return; }
  let d0 = textureLoad(gD, q, 0); if (d0 <= 0.0) { return; }
  atomicAdd(&o[u32(textureLoad(g0, q, 0).w) & 31u], 1u);
}`;
function census(ctx, G) {
  const E = ctx.engine,
    d = ctx.device,
    S0 = ctx.services.station.surface;
  let P = null,
    lay = null,
    buf = null,
    rb = null,
    busy = true,
    n = 0,
    next = 20,
    left = 6;
  const acc = new Float64Array(40);
  try {
    lay = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 4, texture: {} },
        { binding: 1, visibility: 4, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: 4, texture: {} },
        { binding: 3, visibility: 4, buffer: { type: 'storage' } },
      ],
    });
    const module = d.createShaderModule({ label: 'spCensus', code: E.lib.resolve(CENSUS) });
    d.createComputePipelineAsync({
      label: 'spCensus',
      layout: d.createPipelineLayout({ bindGroupLayouts: [ctx.globalLayout, lay] }),
      compute: { module, entryPoint: 'main' },
    }).then(
      (p) => {
        P = p;
        buf = d.createBuffer({
          size: 160,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
        });
        rb = d.createBuffer({ size: 160, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        busy = false;
      },
      () => {
        left = 0;
      },
    );
  } catch {
    left = 0;
  }
  return (enc, mask) => {
    if (busy || left <= 0 || ++n < next) return;
    const T = S0.targets?.();
    if (!T?.g?.[4] || !T.dep) {
      left = 0;
      return;
    }
    busy = true;
    left--;
    next = n + 90;
    const bg = d.createBindGroup({
      layout: lay,
      entries: [T.g[0], T.dep, T.g[4], { buffer: buf }].map((resource, binding) => ({ binding, resource })),
    });
    enc.clearBuffer(buf);
    const p = enc.beginComputePass({ label: 'spCensus' });
    p.setPipeline(P);
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, bg);
    p.dispatchWorkgroups(Math.ceil(T.all[0].width / 64), Math.ceil(T.all[0].height / 64));
    p.end();
    enc.copyBufferToBuffer(buf, 0, rb, 0, 160);
    setTimeout(
      () =>
        rb
          .mapAsync(GPUMapMode.READ)
          .then(() => {
            const v = new Uint32Array(rb.getMappedRange());
            for (let i = 0; i < 40; i++) acc[i] += v[i];
            rb.unmap();
            let all = 0,
              cov = 0;
            const miss = [];
            for (let i = 0; i < 32; i++) {
              all += acc[i];
              if ((mask >>> i) & 1) cov += acc[i];
            }
            for (let i = 0; i < 32; i++) if (!((mask >>> i) & 1) && acc[i] > 0.1 * all) miss.push(i);
            G.census = { cover: all ? cov / all : 1, miss };
            busy = false;
          })
          .catch(() => {
            left = 0;
          }),
      50,
    );
  };
}
