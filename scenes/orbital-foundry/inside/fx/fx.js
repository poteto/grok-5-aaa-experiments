import { withShotFx } from './adopted-fx.js';

import { indexShot, eventLaunches, seamRuns, thinWelds, muteJets, forgeSources } from './emit.js';
import { createMelt } from './melt.js';
import { isLaunch } from './melt_launch.js';
import { createHalo } from './melt_halo.js';
import { STYLE as MELTS } from './melt_model.js';
import { createWeld, holdsTrail, isDistantStyled } from './weld.js';
import { createPlume, STYLES as PLUMES } from './plume.js';
import { createDebris } from './debris.js';
import { prepareYardMelt } from './melt_yard.js';
import { TUNING } from './tuning.js';
import { sharing, settler, lazyPipelines, seenOnPath } from './compile.js';
const UNIT = 1 / 6;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const GEO = `
@group(1) @binding(0) var gc: texture_2d<f32>; @group(1) @binding(1) var gn: texture_2d<f32>; @group(1) @binding(2) var gm: texture_2d<f32>; @group(1) @binding(3) var gz: texture_depth_2d; @group(1) @binding(4) var gd: texture_2d<f32>;
@group(1) @binding(5) var<uniform> gmv: array<vec4f, 33>;
struct FxV { @builtin(position) clip: vec4f };
@vertex fn fx_vs(@builtin(vertex_index) i: u32) -> FxV { var v: FxV; v.clip = vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 1.0, 1.0); return v; }
fn fx_surface(v: FxV) -> FxSurf {
  let p = vec2i(v.clip.xy); let c = textureLoad(gc, p, 0);
  if (c.a < 0.5) { discard; }
  let z = OF.fwd.w / max(textureLoad(gz, p, 0), 1e-9);
  if (z >= textureLoad(gd, p, 0).x) { discard; }
  let ndc = vec2f(v.clip.x * OF.res.z * 2.0 - 1.0, 1.0 - v.clip.y * OF.res.w * 2.0) - OF.jit.xy;
  let pos = (OF.fwd.xyz + OF.right.xyz * ndc.x * OF.right.w + OF.up.xyz * ndc.y * OF.up.w) * z;
  let n = textureLoad(gn, p, 0); let m = textureLoad(gm, p, 0);
  let vd = -normalize(pos); var nn = normalize(n.xyz + vec3f(0, 1e-6, 0)); nn = normalize(nn + vd * max(0.08 - dot(nn, vd), 0.0));
  let mv = gmv[clamp(i32(c.a + 0.5) - 1, 0, 32)];
  return FxSurf(nn, clamp(n.w, 0.03, 1.0), m.rgb, clamp(m.a, 0.0, 1.0), max(c.rgb, vec3f(0)), REACT, pos, mv.w, pos - mv.xyz + OF.camDelta.xyz);
}`;

const FUSE = ['weld.fs', 'fx-debris.fs', 'fx-plume-up.fs', 'melt-bake.fs', 'melt-halo.fs'];

export const CAPABILITIES = {
  launchMelt: true,
  dropWeldLights: true,
  deferCompile: true,
  beforeSky: true,
  leanPlumes: true,
  daylightPlumes: true,
  yardMelt: true,
};

export function daylightOf(ctx, info, C = {}) {
  const D = C.plumeDaylight ?? true,
    s = info.shot || {};
  if (D === false || D === 0) return 0;
  const set = s.fx?.daylight ?? (typeof D === 'object' ? D[s.id] : typeof D === 'number' ? D : undefined);
  if (Number.isFinite(set)) return Math.min(1, Math.max(0, set));
  if (/^(dark|night)$/.test(s.phase || '')) return 0;
  let el = s.sun?.aboveLimbDeg;
  const P = ctx.plan?.planet,
    W = info.sunDir || s.sun?.dir,
    R = info.skyRotation || s.planet?.rotation;
  const L = W && R?.length === 3 ? R.map((r) => r[0] * W[0] + r[1] * W[1] + r[2] * W[2]) : W;
  if (P?.center && P.radius && L) {
    const c = P.center,
      r = Math.hypot(c[0], c[1], c[2]),
      l = Math.hypot(L[0], L[1], L[2]) * r || 1;
    el =
      ((Math.acos(Math.min(1, Math.max(-1, (c[0] * L[0] + c[1] * L[1] + c[2] * L[2]) / l))) -
        Math.asin(Math.min(1, P.radius / r))) *
        180) /
      Math.PI;
  }
  if (!Number.isFinite(el)) return s.phase === 'day' ? 1 : 0;
  const u = Math.min(1, Math.max(0, (el - 4) / 14));
  return u * u * (3 - 2 * u) * Math.min(1, Math.max(0, info.strength ?? s.sun?.strength ?? 1));
}
async function createFxBase(device, ctx = {}) {
  const U = { ...(ctx.config?.fxConfig || {}), ...(globalThis.__cfg?.fxConfig || {}) };
  const C = { ...TUNING, ...U };
  const gains = { ...TUNING.lightGain, ...U.lightGain },
    style = { ...TUNING.style, ...U.style };
  const scene = ctx.scene,
    unit = C.unit ?? UNIT,
    seed = ctx.seed ?? 1;
  const dev = sharing(device, C.fuse === false ? null : FUSE),
    { settle, ready } = settler(!!ctx.deferCompile);
  const shots = ctx.shots || ctx.film.shots.map((s, index) => ({ index, shot: s, t0: s.start, t1: s.end }));
  const shared = { surfaces: new Map(), melts: new Map() };
  const socketMelts = [];
  if (C.socketMelt !== false && scene.sockets) {
    for (const s of scene.sockets('melt')) {
      if (socketMelts.some((q) => q.inst === s.id)) continue;
      const I = scene.get(s.id),
        meta = I?.model?.meta || {};
      if (!meta.meltRadius) continue;
      const m = I.rest,
        k = Math.hypot(m[0], m[1], m[2]) || 1,
        q = scene.socketAt(s.id, s.name, 0);
      socketMelts.push({
        id: s.id + ':melt',
        inst: s.id,
        kind: 'charge',
        radius: meta.meltRadius * k,
        center: I.moving && !I.still ? (t) => scene.socketAt(s.id, s.name, t).position : q.position,
        axis: q.up,
        light: (I.model.lights || []).length && I.spec?.lights !== false ? (C.socketMeltLight ?? 0) : 1,
        ...(C.overrides?.[s.id + ':melt'] || {}),
      });
    }
  }
  const sets = shots.map((info) => {
    const S = indexShot(ctx, info, PLUMES[style.plume]?.lean ? { ...C, leanPlumes: true } : C, shared),
      A = S.t0,
      D = S.duration;
    (ctx.melts || []).forEach((m, i) => S.melts.push({ id: 'melt' + i, kind: 'stream', ...m }));
    (ctx.welds || []).forEach((w, i) =>
      S.welds.push({
        id: 'weld' + i,
        seam: [w.a, w.b],
        progress: (t) => (t - A) / Math.max(D, 10),
        window: [A, A + D],
        lead: 4 * (w.scale || 1),
        ...w,
      }),
    );
    for (const m of socketMelts) {
      if (m.off || S.melts.some((x) => x.replaces === m.inst || x.instance === m.inst)) continue;
      if (scene.visibleAt && !scene.visibleAt(m.inst, A + D / 2) && !scene.visibleAt(m.inst, A + 0.05)) continue;
      S.melts.push(m);
    }
    for (const k of ['melts', 'welds', 'plumes', 'bursts', 'fields'])
      for (const x of (globalThis.__cfg?.fxExtra || C.extra || {})[k] || [])
        if (!x.shots || x.shots.includes(info.shot.id))
          S[k].push(
            k === 'welds' && !x.window && typeof x.make !== 'function'
              ? { window: x.seam?.t0 != null ? undefined : [A, A + D], ...x }
              : typeof x.make === 'function'
                ? x.make(info)
                : x,
          );
    if (C.events !== false) eventLaunches(ctx, info, S, C);
    if (MELTS[style.melt]?.hot)
      for (const b of S.bursts)
        if (b.kind === 'emit' && /:spatter\d$/.test(String(b.id))) {
          b.t += 0.12;
          b.duration += 0.2;
        }
    if (MELTS[style.melt]?.hot?.jet)
      for (const m of S.melts)
        if (m.basin?.depth > 0) {
          const moved = new Set([`${m.id}:drops`, `${m.id}:spatter0`, `${m.id}:spatter1`, `${m.id}:spatter2`]);
          S.bursts = S.bursts.filter((b) => !moved.has(b.id) || /spatter0$/.test(b.id));
          const v = (q) => (typeof q === 'function' ? q(m.impact ?? 0) : q),
            a = v(m.a || m.from),
            z = v(m.b || m.to);
          const d = m.normal ? m.normal.map((c) => -c) : z.map((c, i) => c - a[i]),
            l = Math.hypot(...d) || 1;
          for (const b of S.bursts)
            if (moved.has(b.id)) {
              b.position = z.map((c, i) => c + (d[i] / l) * m.basin.depth * 0.85);
              b.direction = d.map((c) => -c / l);
              b.spread = 0.9;
            }
        }
    if (MELTS[style.melt]?.hot?.jet && C.events !== false) forgeSources(ctx, info, S, C);
    muteJets(ctx, info, S, C);
    if (C.thinWelds ?? isDistantStyled(style.weld)) thinWelds(ctx, info, S);
    if (info.shot?.fx?.closeLook === true) for (const w of S.welds) w.closeLook ??= true;
    for (const w of S.welds) w.light = (w.light ?? 1) * (gains.weld ?? 1);
    return S;
  });
  const live =
    C.yardMelt !== false && C.gbuffer !== false && ctx.fxGeometry && !(C.off || []).includes('melt')
      ? prepareYardMelt(ctx, shots, sets, C)
      : null;
  if (C.seams !== false && holdsTrail(style.weld) && !(C.off || []).includes('weld'))
    seamRuns(
      scene,
      sets.map((S) => S.welds),
      shots.map((s) => ({ ...s.focus, t: [s.t0 + 0.01, s.t1 - 0.01] })),
      C.fastSeams !== false,
    );
  if ((socketMelts.length || sets.some((S) => S.fromPlan)) && !(C.off || []).includes('melt')) scene.hideRole?.('melt');
  const useGeo = C.gbuffer !== false && !!ctx.fxGeometry,
    meltShared = {};
  const make = (S, fam, fn, o) =>
    (C.off || []).includes(fam)
      ? null
      : Promise.resolve(fn(dev, { seed, duration: S.duration, t0: S.t0, unit, style: style[fam], settle, ...o })).then(
          (fx) => fx && { fam, fx },
        );
  const layered =
    useGeo &&
    C.layer !== false &&
    !!ctx.fxGeometry.layer &&
    !!createMelt.canLayer?.(
      style.melt,
      sets.flatMap((S) => S.melts),
    );
  const getGeo = () =>
    layered
      ? ctx.fxGeometry.layer({ motion: true, kelvinFromAlpha: true, reactive: +(C.reactive ?? 0).toFixed(2) })
      : ctx.fxGeometry.create({ code: GEO.replace('REACT', (C.reactive ?? 0).toFixed(2)), layouts: [glay] });
  const solid = useGeo && !(C.off || []).includes('melt') && sets.some((S) => S.melts.length);
  let geo = null,
    G = null,
    glay = null,
    geoP = null;
  if (solid) {
    glay = device.createBindGroupLayout({
      entries: [
        ...[0, 1, 2, 3, 4].map((binding) => ({
          binding,
          visibility: 2,
          texture: { sampleType: binding === 3 ? 'depth' : 'unfilterable-float' },
        })),
        { binding: 5, visibility: 2, buffer: { type: 'uniform' } },
      ],
    });
    geoP = settle(
      getGeo().then((g) => {
        geo = g;
      }),
    );
  }
  let LM = null;
  if (live)
    await settle(
      Promise.resolve(live.create(device)).then((m) => {
        LM = m;
      }),
    );
  const halos = sets.map((S) =>
    MELTS[style.melt]?.hot?.jet &&
    (C.meltHalo ?? 1) > 0 &&
    S.melts.some((m) => m && isLaunch(m)) &&
    !(C.off || []).includes('melt')
      ? createHalo(dev, { unit, settle, gain: C.meltHalo ?? 1 })
      : null,
  );
  const anyClose = sets.some((S) =>
    S.welds.some((w) => w && (!w.distant || w.closeLook === true) && w.closeLook !== false),
  );
  const lazy =
    solid && layered && ctx.deferCompile && C.lazyMelt !== false && ctx.config?.engine?.lazyFx !== false
      ? lazyPipelines(dev)
      : null;
  const jobs = Promise.all(
    sets.map((S, si) =>
      Promise.all([
        S.melts.length
          ? make(S, 'melt', lazy ? (d, o) => createMelt(lazy.device, o) : createMelt, {
              melts: S.melts.map((m) => ({ ...m, light: (m.light ?? 1) * (gains.melt ?? 1) })),
              shared: meltShared,
              only: useGeo ? 'geometry' : 'forward',
              layer: layered,
              bodyLight: gains.charge ?? 1,
            })
          : null,
        make(S, 'debris', createDebris, {
          bursts: S.bursts,
          fields: S.fields,
          tracks: S.tracks,
          lightGain: gains.debris,
        }),
        make(S, 'weld', createWeld, {
          welds: S.welds,
          shared: anyClose,
          lightRadius: C.weldLightRadius,
          maxLights: 64,
          lift: C.weldLift ?? 1,
          relief: C.weldRelief ?? 0.025,
        }),
        make(S, 'plume', createPlume, {
          daylight: daylightOf(ctx, shots[si], C),
          dayGain: C.plumeDayGain,
          plumes: S.plumes,
          lightGain: gains.plume,
          steady: (ctx.config?.steadyLook?.sharp || 0) >= 12,
        }),
      ]).then(async (a) => {
        const haloJob = halos[si],
          m = a[0]?.fx,
          jets = (m?.models || [])
            .filter((M) => M.kind === 'stream' && M.st?.hot?.jet && M.d.launch?.jet)
            .map((M) => ({ S: M, P: m.models.find((P) => P !== M && P.d.launch?.jet === M.d.launch.jet) }));
        const halo = haloJob && jets.length ? await haloJob(jets, m.evaluate) : null;
        return [...a, halo && { fam: 'halo', fx: halo }].filter(Boolean);
      }),
    ),
  );
  queueMicrotask(() => dev.fxFuser?.flush());
  const built = await jobs;
  if (
    lazy?.count &&
    built.some((b, i) =>
      b.some(
        (p) =>
          p.fam === 'melt' &&
          seenOnPath(ctx, [{ index: shots[i].index ?? i, t0: sets[i].t0, duration: sets[i].duration }], (e, f, g) =>
            p.fx.geometry(e, f, g),
          ),
      ),
    )
  )
    settle(lazy.start());
  await geoP;
  const motion = new Float32Array(132),
    mbuf =
      solid &&
      device.createBuffer({ size: motion.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  function resize(w, h, T) {
    if (!geo || !T?.views) return;
    G?.tex.forEach((t) => t.destroy());
    const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    if (layered) {
      const tex = ['rgba16float', 'rgba16float', 'rgba16float', 'rg16float', 'depth32float'].map((format) =>
        device.createTexture({ size: [w, h], format, usage: U }),
      );
      const [color, normal, misc, mv, depth] = tex.map((t) => t.createView());
      G = {
        tex,
        color,
        normal,
        misc,
        depth,
        motion,
        layer: { cam: null, reset: false, motion: mv },
        L: { emission: color, normal, albedo: misc, motion: mv, depth },
      };
      return;
    }
    const tex = ['rgba16float', 'rgba16float', 'rgba16float', 'depth32float'].map((format) =>
      device.createTexture({ size: [w, h], format, usage: U }),
    );
    const [color, normal, misc, depth] = tex.map((t) => t.createView());
    G = {
      tex,
      color,
      normal,
      misc,
      depth,
      motion,
      bg: device.createBindGroup({
        layout: glay,
        entries: [
          ...[color, normal, misc, depth, T.views.depth].map((resource, binding) => ({ binding, resource })),
          { binding: 5, resource: { buffer: mbuf } },
        ],
      }),
    };
  }
  let adapted = null,
    src = null;
  const adapt = (f) => {
    if (src === f) return adapted;
    src = f;
    const c = f.camera;
    adapted = {
      viewProj: c.viewProj,
      camPos: c.position,
      right: c.right,
      up: c.up,
      fwd: c.forward,
      tanHalfY: c.tanHalfY,
      t: f.t,
      tPrev: f.tPrev,
      frame: f.frameIndex,
      width: f.width,
      height: f.height,
      hdr: f.targets.hdr,
      depth: f.targets.depth,
      envTex: f.envTex || ctx.envTex,
      sunDir: f.sun.dir,
      sunColor: f.sun.irradiance,
      exposure: f.exposure,
      reset: f.reset,
      still: f.still,
      inGbuffer: !!geo,
    };
    return adapted;
  };
  const cap = C.maxLights || 24;
  const gather = (i, t) => {
    const out = [];
    for (const p of built[i])
      for (const l of p.fx.lights?.(t) || []) {
        if (!(lum(l.color) > 0)) continue;
        const id = String(l.id),
          pos = l.pos || l.position;
        const o = {
          id: id.startsWith(p.fam + ':') ? id : p.fam + ':' + id,
          kind: p.fam === 'debris' ? 'weld' : p.fam,
          position: pos,
          color: l.color,
          radius: l.radius || 0.5,
          range: l.range,
          priority: 1,
        };
        if (l.end) o.end = l.end;
        if (l.direction && l.cone) {
          o.direction = l.direction;
          o.cone = l.cone;
        }
        out.push(o);
      }
    return out;
  };
  const sched = sets.map((S, i) => {
    if (!built[i].length) return null;
    const hz = 10,
      n = Math.ceil(S.duration * hz) + 1,
      rows = [];
    for (let k = 0; k < n; k++) rows.push(gather(i, Math.min(S.t0 + k / hz, S.t0 + S.duration - 1e-3)));
    if (rows.every((r) => r.length <= cap - 2)) return null;
    const fc = shots[i].focus?.center || [0, 0, 0],
      sc = (l) =>
        (lum(l.color) * (l.end ? 1.5 : 1)) /
        (Math.hypot(l.position[0] - fc[0], l.position[1] - fc[1], l.position[2] - fc[2]) + l.range) ** 2;
    const W = new Map();
    let held = new Set();
    rows.forEach((r, k) => {
      const order = r
        .map((l) => [l.id, sc(l) * (held.has(l.id) ? 2 : 1)])
        .sort((a, b) => b[1] - a[1])
        .slice(0, cap - 2);
      held = new Set(order.map((x) => x[0]));
      for (const id of held) {
        if (!W.has(id)) W.set(id, new Float32Array(n).fill(-1));
        W.get(id)[k] = 1;
      }
    });
    rows.forEach((r, k) => {
      for (const l of r) {
        const w = W.get(l.id);
        if (w && w[k] < 0) w[k] = 0;
      }
    });
    for (const [id, w] of W) {
      let last = 1;
      for (let k = n - 1; k >= 0; k--) {
        if (w[k] < 0) w[k] = last;
        else last = w[k];
      }
      const s = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        let a = 0;
        for (let j = -3; j <= 3; j++) a += w[Math.min(n - 1, Math.max(0, k + j))];
        s[k] = a / 7;
      }
      W.set(id, s);
    }
    return (id, t) => {
      const w = W.get(id);
      if (!w) return 0;
      const x = Math.min(n - 1.001, Math.max(0, (t - S.t0) * hz)),
        k = x | 0;
      return w[k] + (w[k + 1] - w[k]) * (x - k);
    };
  });
  function drawMelt(f) {
    if (!G) return;
    G.drawn = false;
    const p = built[f.shotIndex]?.find((p) => p.fam === 'melt');
    if (!p) return;
    const a = adapt(f);
    if (G.layer) {
      G.layer.cam = f.camera;
      G.layer.reset = !!f.reset;
      if (p.fx.geometry(lazy ? lazy.encoder(f.encoder) : f.encoder, a, G)) {
        G.drawn = true;
        geo.copy(f, G.L);
      }
      return;
    }
    if (p.fx.geometry(f.encoder, a, G)) device.queue.writeBuffer(mbuf, 0, motion);
    else return;
    G.drawn = true;
    geo.draw(f, (pass) => {
      pass.setBindGroup(1, G.bg);
      pass.draw(3);
    });
  }
  const api = {
    ready: ready(),
    resize,
    lights(t, f) {
      const i = f?.shotIndex ?? ctx.film.shotIndexAt(t),
        tt = f?.t ?? t;
      if (!built[i]) return [];
      let out = gather(i, tt);
      const w = sched[i];
      if (w)
        out = out.filter((l) => {
          const k = w(l.id, tt);
          if (k < 1) l.color = l.color.map((c) => c * k);
          return k > 0.002;
        });
      return out;
    },
    geometry(f) {
      drawMelt(f);
      if (LM && live.on[f.shotIndex]) LM.geometry(f, f.shotIndex);
    },
    encode(enc, f) {
      const s = built[f.shotIndex];
      if (!s?.length) return;
      const a = adapt(f);
      a.meltMask = G?.drawn ? G.depth : null;
      const e = dev.fxFuser ? dev.fxFuser.encoder(enc) : enc;
      for (const p of s) p.fx.encode(p.fam === 'melt' ? enc : e, a);
    },
    reset() {
      src = null;
      for (const s of built) for (const p of s) p.fx.reset?.();
    },
    dispose() {
      LM?.dispose?.();
      for (const s of built) for (const p of s) p.fx.dispose?.();
      G?.tex.forEach((t) => t.destroy());
      if (mbuf) mbuf.destroy();
      dev.fxFuser?.dispose();
      meltShared.noises?.forEach((t) => t.destroy());
    },
  };
  if (globalThis.__cfg) {
    globalThis.__fx = api;
    Object.assign(api, { ctx, sets, built, fuser: dev.fxFuser });
  }
  return api;
}
export async function createFx(device, ctx = {}) {
  return withShotFx(device, ctx, await createFxBase(device, ctx));
}
