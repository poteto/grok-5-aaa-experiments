import { scratch } from '../../scratch.js';
import { run as __run } from '../../../lib/l1gen.js';

import { CODE, BAKE, DOWN, SEG, NFIG, NRAIL, U_FIG, U_SEG, U_RAIL, U_TAB, NTAB, NV } from './shader.js';
import { fit } from './fit.js';
import { steelLayout as giMetalLayout, steelGroup as giMetalGroup } from '../../gi/metal/index.js';
import { steelRewrite as giMetalCode } from '../../gi/metal/code.js';
import { placeSatin, satinAt } from './satin.js';
import { stageCrew, anchor, leanNormal, heightOf, pivotOf, footOf } from './crew.js';
import { earthMap, heading, patchMean, patchRange, PAD } from './earth.js';
import { worn } from './settings.js';
import { partTable } from './claim.js';
export { kindOf, partTable } from './claim.js';
import { D2R, dot, mad, mul, sub, cross, len, norm, clamp, lum, camBasis, merge } from './util.js';
const PIPES = new WeakMap();
async function compile(device, code, entry, layout) {
  const module = device.createShaderModule({ code, label: 'steel-mirror-' + entry });
  const err = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (err.length) {
    const L = code.split('\n');
    throw new Error(
      'mirror: ' +
        err
          .slice(0, 6)
          .map((x) => `${x.message} | ${L[x.lineNum - 1]}`)
          .join('\n'),
    );
  }
  return device.createComputePipelineAsync({
    label: 'steel-mirror-' + entry,
    layout: layout || 'auto',
    compute: { module, entryPoint: entry },
  });
}
export function prepare(device, c) {
  if (PIPES.has(device)) return PIPES.get(device);
  const p = (async () => {
    const omit = ['motion'],
      ent = (binding, x) => ({ binding, visibility: 4, ...x });
    const layout = device.createBindGroupLayout({
      entries: giMetalLayout([
        ent(0, { buffer: {} }),
        ent(1, { texture: {} }),
        ent(2, { sampler: {} }),
        ent(3, { texture: { sampleType: 'unfilterable-float' } }),
        ent(4, { texture: { sampleType: 'unfilterable-float' } }),
        ent(5, { storageTexture: { format: 'rgba16float' } }),
        ent(6, { buffer: { type: 'read-only-storage' } }),
      ]),
    });
    const [pipe, up, down] = await Promise.all([
      compile(
        device,
        c.wgsl(0, { omit }) + giMetalCode(CODE),
        'shade',
        device.createPipelineLayout({ bindGroupLayouts: [c.layout(omit), layout] }),
      ),
      compile(device, BAKE, 'up'),
      compile(device, DOWN, 'down'),
    ]);
    return {
      pipe,
      up,
      down,
      layout,
      omit,
      smp: device.createSampler({
        addressModeU: 'repeat',
        addressModeV: 'clamp-to-edge',
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
      }),
    };
  })();
  PIPES.set(device, p);
  p.catch(() => PIPES.delete(device));
  return p;
}
const store = (device, a) => {
  const b = device.createBuffer({
    size: Math.max(16, a.byteLength),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(b, 0, a);
  return b;
};
const group = (device, pipe, res) =>
  device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: res.map((resource, binding) => ({ binding, resource })),
  });
function upload(device, P, E) {
  const mips = Math.floor(Math.log2(E.H)) - 1;
  const tex = device.createTexture({
    size: [E.W, E.H],
    format: 'rgba16float',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });
  const lv = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const b = store(device, E.data),
    enc = device.createCommandEncoder(),
    cp = enc.beginComputePass();
  cp.setPipeline(P.up);
  cp.setBindGroup(0, group(device, P.up, [{ buffer: b }, lv(0)]));
  cp.dispatchWorkgroups(Math.ceil(E.W / 8), Math.ceil(E.H / 8));
  cp.setPipeline(P.down);
  for (let m = 1; m < mips; m++) {
    cp.setBindGroup(0, group(device, P.down, [lv(m - 1), lv(m), P.smp]));
    cp.dispatchWorkgroups(Math.ceil((E.W >> m) / 8), Math.ceil((E.H >> m) / 8));
  }
  cp.end();
  device.queue.submit([enc.finish()]);
  device.queue.onSubmittedWorkDone().then(() => b.destroy());
  return { tex, view: tex.createView(), mips };
}
/*                               */
function body(J, T) {
  const mid = (a, b, k = 0.5) => mad(a, sub(b, a), k);
  const chest = J.chest || mid(J.pelvis, J.head),
    up = norm(sub(J.head, J.pelvis));
  const out = [
    [J.pelvis, chest, 0.19],
    [chest, mid(chest, J.head, 0.45), 0.2],
    [mid(J.head, chest, -0.05), mid(J.head, chest, -0.05), 0.165],
  ];
  if (T) {
    const w = (x, y, z) => mad(mad(mad(T.o, T.x, x), T.y, y), T.z, z);
    out.push([w(0.12, -0.15, -0.28), w(0.12, 0.4, -0.28), 0.15], [w(-0.12, -0.15, -0.28), w(-0.12, 0.4, -0.28), 0.15]);
    out.push([w(0, 0.1, 0.2), w(0, 0.1, 0.2), 0.13]);
  }
  const limb = (a, k, b, r) => {
    if (!a || !b) return;
    k ||= mid(a, b);
    out.push([a, k, r], [k, b, r * 0.85]);
  };
  limb(J.shoulderL || chest, J.elbowL, J.handL, 0.08);
  limb(J.shoulderR || chest, J.elbowR, J.handR, 0.08);
  limb(J.hipL || J.pelvis, J.kneeL, J.footL, 0.115);
  limb(J.hipR || J.pelvis, J.kneeR, J.footR, 0.115);
  return out;
}
const within = (p, ms) => Promise.race([Promise.resolve(p), new Promise((r) => setTimeout(() => r(null), ms))]);
export async function createPass(device, c, shot, i, rec, ST) {
  const t0 = performance.now();
  let S = worn(rec.S);
  const h = rec.hull,
    fs = c.film.shots[i] || shot;
  const prep = prepare(device, c);
  prep.catch(() => {});
  if (!S.noSky) {
    if (rec.before?.length) await within(Promise.all(rec.before), 30000);
    else if (
      !globalThis.__filmSky &&
      rec.ctx.live?.('look') &&
      (rec.ctx.mods?.look?.ownsSky || rec.ctx.built?.look?.ownsSky)
    )
      for (let k = 0; k < 100 && !globalThis.__filmSky; k++) await new Promise((r) => setTimeout(r, 100));
  }
  let sky = globalThis.__filmSky,
    info = null,
    env = null,
    fill = null;
  if (S.noSky || (sky?.host && rec.ctx.live && !rec.ctx.live('look'))) sky = null;
  if (sky) {
    try {
      await within(sky.load?.(i), rec.before?.length ? 3000 : 20000);
      info = sky.info?.(i) || null;
      if (info)
        [env, fill] = await Promise.all([
          within(sky.env(i, { width: 1024, kind: 'true' }), 15000),
          within(sky.fill?.(i), 5000).catch(() => null),
        ]);
    } catch (e) {
      console.warn('mirror: sky', e);
      info = null;
      env = null;
    }
  }
  if (!env?.data?.length) {
    env = null;
    if (!S.fallback) return null;
  }
  const dusk = /dusk|twilight|sunset/i.test(String(info?.alt || ''));
  const look = (t) => {
    const o = worn(merge(rec.S, t || {}));
    return dusk ? merge(o, { ...o.dusk, level: o.level * (o.dusk.level ?? 1) }) : o;
  };
  S = look(null);
  const P = await prep;
  let aim = (x) => x;
  try {
    aim = (await import('../../../direction/camera.js')).aimCamera || aim;
  } catch {}
  const dur = fs.duration || rec.dur,
    start = fs.start || 0;
  const camAt = (t) => {
    try {
      if (c.film.cameraAt) return camBasis(aim(c.film.cameraAt(start + t), 16 / 9));
    } catch {}
    return camBasis(rec.ctx.cam(t));
  };
  const irr0 = Array.from(c.shots?.[i]?.irradiance || [1.25, 1.25, 1.25]);
  const full0 = Math.max(lum(irr0), 0.1) / Math.PI;
  let sun0 = info?.sun || c.shots?.[i]?.sunDir;
  if (!sun0) {
    try {
      sun0 = c.film.sunAt(start + dur / 2).dir;
    } catch {
      sun0 = [0.3, 0.6, 0.7];
    }
  }
  const he = rec.ctx.earth || {};
  const G = {
    up: norm(Array.from(info?.up || he.up || [0, 1, 0])),
    radius: (info?.radius ?? he.radiusDeg ?? 70) * D2R,
    sun: norm(Array.from(sun0)),
  };
  const E =
    (await __run('earth', [env && { data: env.data, width: env.width, height: env.height }, G, full0])) ||
    earthMap(env, G, full0);
  const tex = upload(device, P, E);
  globalThis.__mf?.(E.data);
  E.data = null;
  if (env) env = { width: env.width, height: env.height };
  const crew = rec.ctx.crew?.ids?.length ? rec.ctx.crew : null;
  const outside = (p) => Math.hypot(p[1], p[2]) > h.at(clamp(p[0], h.x0, h.x1)) - 0.2;
  const hide = (t) => {
    const o = [];
    if (crew)
      for (const k of crew.ids) {
        const j = crew.joints(t, k);
        if (j) for (const n of ['head', 'chest', 'pelvis', 'footL', 'footR']) if (j[n]) o.push([...j[n], 0.22]);
      }
    return o;
  };
  const ts = [0.5, 0.08, 0.28, 0.72, 0.92].map((f) => dur * f),
    cams = ts.map(camAt);
  const tc = [0.1, 0.3, 0.5, 0.7, 0.85, 0.97].map((f) => dur * f),
    camsC = tc.map(camAt);
  let over = null;
  const overAll = () => {
    const tt = Array.from({ length: 9 }, (_, k) => dur * (0.02 + (0.96 * k) / 8));
    return placeSatin(h, tt.map(camAt), tt.map(hide), G, E);
  };
  const place = (cs, hd, t) => {
    const F = fit(h, cs, G, S, hd);
    if (S.Z) {
      F.over = t == null ? (over ||= overAll()) : placeSatin(h, cs, hd, G, E);
    }
    F.az = heading(E, F, S);
    F.mean = patchMean(E, F, F.az);
    F.range = patchRange(E, F, F.az);
    try {
      F.crew = stageCrew(h, crew, t == null ? camsC : cs, t == null ? tc : [t], G.sun, S, F);
    } catch (e) {
      console.warn('mirror: crew', e);
      F.crew = { cast: { dir: G.sun, staged: false }, lean: {} };
    }
    return F;
  };
  let F0 = place(cams, ts.map(hide)),
    F = F0,
    free = null,
    tuned = null;
  let tab = partTable(c, i, S);
  let own = store(device, tab ? tab.T : new Uint32Array(4));
  const U = new Float32Array(NV * 4),
    ub = device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const put = (k, a, b = 0, c2 = 0, d = 0) => {
    if (typeof a === 'number') U.set([a, b, c2, d], k * 4);
    else U.set([a[0], a[1], a[2], b], k * 4);
  };
  for (let k = 0; k < NTAB; k++) {
    const x = h.noseX + ((h.x1 - h.noseX) * k) / (NTAB - 1),
      e = 0.05,
      xa = Math.max(h.noseX, x - e),
      xb = Math.min(h.x1, x + e);
    put(U_TAB + k, h.at(x), k ? clamp((h.at(xb) - h.at(xa)) / (xb - xa), -6, 0) : 0, Math.cos(h.edge(x) * D2R));
  }
  const stat = (ST.shots[rec.id] = {
    satin: S.Z?.c || 0,
    altitude: info?.altitude ?? null,
    radius: G.radius / D2R,
    ms: Math.round(performance.now() - t0),
    sky: !!env,
    parts: tab?.count || 0,
    modeled: tab?.modeled || 0,
    modeledNames: tab?.names || [],
    fit: F0,
    earth: { lo: E.lo, hi: E.hi, mean: E.mean },
    fill,
  });
  const claim = () => {
    if (sky?.claim) {
      try {
        sky.claim(i, tab ? { table: tab.T } : { what: 'steel' });
      } catch (e) {
        console.warn('mirror: claim', e);
      }
    }
  };
  claim();
  let tries = tab ? 0 : 3;
  let C = null,
    rails = null,
    railsFor = null;
  const tint = info?.sunTint?.length >= 3 ? Array.from(info.sunTint) : [1, 1, 1],
    sg = info?.sunGain ?? 1;
  const meanC = E.mean,
    limbC = E.limb.map((v) => v / Math.max(lum(E.limb), 1e-5));
  const down = fill?.down && lum(fill.down) > 1e-4 ? fill.down : meanC;
  return {
    resize() {},
    encode(enc, f) {
      if (f.debugView) return;
      if (ST.tune !== tuned) {
        tuned = ST.tune;
        S = look(tuned);
        F0 = place(cams, ts.map(hide));
        free = null;
        railsFor = null;
        stat.fit = F0;
      }
      if (S.off) return;
      if (tries > 0) {
        tries--;
        tab = partTable(c, i, S);
        if (tab) {
          tries = 0;
          own.destroy();
          own = store(device, tab.T);
          stat.parts = tab.count;
          claim();
          if (C) C.sh = null;
        }
      }
      const cam = f.camera,
        t = f.local ?? 0;
      F = F0;
      if (S.refit && cam?.forward) {
        const want = camAt(clamp(t, 0, dur)),
          p = Array.from(cam.position),
          fw = Array.from(cam.forward);
        const tol = Math.max(0.5, F0.dist * 0.15);
        if (len(sub(p, want.p)) > tol || dot(fw, want.f) < 0.97) {
          if (!free || len(sub(p, free.B.p)) > tol || dot(fw, free.B.f) < 0.97) {
            const B = {
              p,
              f: fw,
              r: Array.from(cam.right),
              u: Array.from(cam.up),
              ty: cam.tanHalfY,
              aspect: cam.aspect,
            };
            free = { B, F: place([B], [hide(t)], t) };
            stat.free = free.F;
          }
          F = free.F;
        }
      }
      const T = f.targets;
      let sh = null;
      try {
        sh = sky?.shadow?.(i);
      } catch {}
      if (!sh || typeof sh !== 'object') sh = T.views.shadow;
      if (!C || C.T !== T || C.sh !== sh) {
        let copy = C?.T === T ? C.copy : null;
        if (!copy) {
          C?.copy.destroy();
          copy = scratch(device, T, 'lit', () =>
            device.createTexture({
              size: [T.width, T.height],
              format: 'rgba16float',
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
            }),
          );
        }
        C = {
          T,
          sh,
          copy,
          g0: c.bind(T, P.omit),
          g1: device.createBindGroup({
            layout: P.layout,
            entries: giMetalGroup(
              device,
              [{ buffer: ub }, tex.view, P.smp, copy.createView(), sh, T.views.hdr, { buffer: own }].map(
                (resource, binding) => ({ binding, resource }),
              ),
            ),
          }),
        };
      }
      const raw = Array.from(f.sun?.irradiance || irr0),
        full = Math.max(lum(raw), 0.1) / Math.PI;
      const sunC = raw.map((v, k) => v * tint[k] * sg);
      const L = norm(Array.from(info?.sun || f.sun?.dir || G.sun));
      const glint = F.staged ? F.glint : L;
      const raw0 = lum(meanC) / Math.max(full0, 1e-3);
      const lvl = S.level * full * S.gain * Math.pow(clamp(raw0 / 0.3, 0.25, 4), 1 - S.meter);
      put(0, F.M, F.k);
      put(1, F.A, F.kc * S.stretch);
      put(2, F.C, F.az);
      put(3, E.R, F.span, 1, lvl);
      put(23, F.range[0], Math.max(F.range[1] - F.range[0], 1e-5), S.cloud, S.blue);
      put(4, L, full);
      put(5, sunC, S.glint);
      put(6, glint, S.glintCeil * full);
      put(7, G.up, S.debug);
      put(8, S.lobe, S.roughBase != null ? 0.16 - S.roughBase : 0, S.brush, S.aniso);
      put(9, S.haze, S.hazeWidth, S.detail, S.sat);
      put(10, mul(S.darkTone, full), S.glow);
      put(11, mul(down, (0.25 * full) / Math.max(lum(down), 1e-4)), S.fill);
      put(12, S.shadow, S.scatter, S.sunHaze, S.sunHazeWidth);
      const hd2 = S.Z ? [1.0, 2.2] : S.hold;
      put(13, hd2[0] * full, hd2[1] * full, S.fall, S.Z ? S.Z.waveTone * (S.wave ?? 1) * (S.waveGain ?? 1) : S.air);
      put(14, h.r, h.x0, h.x1, h.noseX);
      put(15, h.ring, h.weld0, S.weldBreak, S.relief);
      put(17, S.crewGain, S.railGain, S.screen, S.ssr);
      put(18, S.flap, S.flapBend, S.occ, S.aa);
      put(19, tab ? 1 : 0, 0, lum(meanC), (E.H * (1 - PAD)) / E.R);
      const lb = dusk ? tint : [0.75, 1.0, 1.4];
      put(
        20,
        limbC.map((v, k) => v * 0.5 + lb[k] * 0.5),
        tex.mips,
      );
      put(40, S.streak * clamp(F.span, 0.5, 1.6), S.soft, S.figFade, S.figForm);
      put(
        39,
        tint.map((v) => 1 + (v - 1) * S.skyTint),
        S.figCover,
      );
      put(21, S.seaLift, S.contrast, S.wear, S.glintWidth);
      const Z = S.Z;
      let top = 0;
      if (Z) {
        put(43, Z.stripe, Z.sunA, Z.sunPeak, Z.sunWide);
        put(44, Z.sunTail, Z.body, Z.relief, Z.marks);
        put(45, Z.tone, Z.rings, Z.near, Z.nearCover);
        put(46, E.ex, Z.rough);
        put(47, E.ez, Z.shadow);
        put(3, E.R, F.span, Z.wave * (S.wave ?? 1) * (S.waveGain ?? 1), lvl);
        const ym = Math.max(lum(meanC), 1e-5),
          ch = meanC.map((v) => v / ym - 1),
          cs = Math.hypot(...ch);
        const held = clamp(0.24 + (cs - 0.3) * 0.3, 0.16, 0.3) / Math.max(cs, 0.05),
          cool = [-0.19, 0, 0.23];
        const hue = ch.map((v, k) => Math.max(0.2, 1 + (v * Math.min(held, 3) + cool[k]) * Z.sat));
        put(11, mul(hue, 1 / lum(hue)), S.fill);
        const mid = (Z.dome + Z.domeTo) / 2,
          half = (Z.domeTo - Z.dome) / 2;
        const o = satinAt(F.over, t / Math.max(dur, 1e-3), clamp(Z.follow)),
          ease = o ? clamp(Z.ease, 0, 1) : 0;
        const mine = F === F0,
          sc = o ? 1 + (clamp((o.q[2] - o.q[0]) / 0.75, 0.6, 1.5) - 1) * ease : 1,
          h2 = half * sc * (mine ? (S.spread ?? 1) : 1);
        put(12, Math.max(mine ? S.linger || 0 : 0, Z.linger), (S.streaks || 0) * (S.wave ?? 1), 0, 0);
        const m2 = o ? mid + (clamp(o.q[1] + Z.bias + (F === F0 ? S.shiftUp || 0 : 0), -0.6, 1.4) - mid) * ease : mid;
        put(
          41,
          Z.c,
          Z.earth *
            (F === F0 ? (S.lift ?? 1) : 1) *
            full *
            S.gain *
            (dusk ? (S.dusk.level ?? 1) : 1) *
            Math.pow(clamp(raw0 / 0.3, 0.25, 4), 1 - S.meter),
          Z.nearW * sc,
          Z.under,
        );
        put(42, m2 - h2, Z.floor, Z.cloud, Z.blur);
        top = m2 + h2;
        if (ease > 0) {
          const w1 = Z.stripeW * clamp(o.span / 1.2, 0.8, 1.9);
          put(0, Math.cos(o.at), Math.sin(o.at), w1, 1);
          const gap = o.at2 - o.at,
            a2 = o.at + Math.sign(gap || 1) * Math.max(Math.abs(gap), w1 * 3.2);
          put(2, Math.cos(a2), Math.sin(a2), w1 * 0.3, Z.stripe2);
        } else {
          put(0, 1, 0, 1, 0);
          put(2, 1, 0, 1, 0);
        }
        const eyeF = cam?.position ? Array.from(cam.position) : cams[0].p;
        const off = Math.hypot(
          Math.max(0, Math.hypot(eyeF[1], eyeF[2]) - h.r),
          Math.max(0, h.x0 - eyeF[0], eyeF[0] - h.x1),
        );
        const fk = clamp((off - 5) / 7);
        put(1, fk * fk * (3 - 2 * fk), Z.breaks, Z.crewShade, Z.form);
        put(
          9,
          Z.halo,
          Z.shadeSoft,
          0.45,
          Math.min(0.1, ((off * (cam?.tanHalfY || cams[0].ty) * 2) / Math.max(T.height, 360) / h.r) * 1.6),
        );
        const [cm, cr] = F.over?.r || [lum(meanC), E.hi - E.lo];
        put(19, tab ? 1 : 0, cm, Z.stripeNear, (E.H * (1 - PAD)) / E.R);
        put(23, E.lo, Math.max(cr, 1e-5), Z.earthShade, Z.stripeSoft);
      } else put(41, 0);
      const eye = cam?.position ? Array.from(cam.position) : cams[0].p;
      put(22, [0.62, 0.4, 0.16], top);
      const K = F.crew;
      put(24, Z ? L : K.cast.dir, K.cast.staged ? S.cast : S.castFill);
      put(25, Z ? 0.06 : S.castSoft, S.castReach, S.shadowCurve, S.shadowOnFig);
      put(26, S.figContrast, S.figLift, S.leanSquash, S.leanRelief);
      put(27, S.local, F.turned ? S.skip : 0, S.form, S.edge);
      put(28, S.shadowTint, Z ? Z.farBody : 0);
      put(
        38,
        S.tint,
        S.tintKeep,
        K.cast.staged ? 1 : 0,
        (S.flapRough ?? S.roughBase) != null ? 0.16 - (S.flapRough ?? S.roughBase) : 0,
      );
      put(29, S.envAniso, S.figOnLit, S.figSoft, S.aaMax);
      const lean = (k, ctr, o, P, lit = 0) => {
        if (!o) {
          put(30 + k, 0);
          put(34 + k, 0);
          return;
        }
        const Q = anchor(h, eye, P, o);
        put(30 + k, leanNormal(eye, P, Q, ctr, S.leanSquash), 1);
        put(34 + k, P, lit);
      };
      let nf = 0,
        nr = 0;
      const anyFig = S.near > 0 || K.cast.staged;
      let lastLean = null,
        lastLit = 0;
      if (anyFig && crew) {
        const figs = crew.ids
          .map((k) => ({ k, J: crew.joints(t, k) }))
          .filter((o) => o.J?.head && o.J.pelvis && outside(o.J.chest || o.J.pelvis))
          .map((o) => ({ ...o, d: len(sub(o.J.pelvis, eye)) }))
          .filter((o) => o.d < 32)
          .sort((a, b) => a.d - b.d)
          .slice(0, NFIG);
        for (const { k, J } of figs) {
          let tf = null;
          try {
            tf = crew.torso?.(t, k);
          } catch {}
          const segs = body(J, tf),
            ctr = mad(J.pelvis, sub(J.head, J.pelvis), 0.4);
          let r = 0;
          for (const [a, b, q] of segs) r = Math.max(r, len(sub(a, ctr)) + q, len(sub(b, ctr)) + q);
          put(U_FIG + nf, ctr, r);
          lean(nf, ctr, K.lean[k], K.lean[k] && pivotOf(h, J), K.lit?.[k] || 0);
          lastLean ||= K.lean[k];
          lastLit = K.lit?.[k] || 0;
          for (let s = 0; s < SEG; s++) {
            const g = segs[s],
              j = U_SEG + (nf * SEG + s) * 2;
            if (g) {
              put(j, g[0], g[2]);
              put(j + 1, g[1], 0);
            } else {
              put(j, 0);
              put(j + 1, 0);
            }
          }
          nf++;
        }
      }
      if (anyFig && crew?.bag && nf < NFIG) {
        try {
          const b = crew.bag(t),
            m = b?.matrix || (b?.length === 16 ? b : null),
            p = b?.position
              ? Array.from(b.position)
              : m
                ? [m[12], m[13], m[14]]
                : b?.length === 3
                  ? Array.from(b)
                  : null;
          if (p && p.every(Number.isFinite) && len(sub(p, eye)) < 32 && outside(p)) {
            const sz = b.size?.length === 3 ? b.size : [0.7, 0.5, 0.42],
              ax = m ? norm([m[0], m[1], m[2]]) : [1, 0, 0],
              r = Math.min(sz[1], sz[2]) * 0.5,
              l = Math.max(0.01, sz[0] / 2 - r);
            put(U_FIG + nf, p, sz[0] * 0.6);
            lean(nf, p, heightOf(h, p) > 0.3 ? lastLean : null, footOf(h, p), lastLit);
            for (let s = 0; s < SEG; s++) {
              const j = U_SEG + (nf * SEG + s) * 2;
              if (!s) {
                put(j, mad(p, ax, -l), r);
                put(j + 1, mad(p, ax, l), 0.3);
              } else {
                put(j, 0);
                put(j + 1, 0);
              }
            }
            nf++;
          }
        } catch {}
      }
      if (railsFor !== F) {
        railsFor = F;
        const B = F === F0 ? cams[0] : free.B;
        rails = rec.rails
          .map((r) => ({ ...r, d: len(sub(r.m, B.p)) }))
          .filter((r) => r.d < (S.Z ? 20 : 35))
          .sort((a, b) => a.d - b.d)
          .slice(0, S.Z ? 12 : NRAIL);
        rails.forEach((r, k) => {
          put(U_RAIL + k * 2, r.a, r.r);
          put(U_RAIL + k * 2 + 1, r.b, r.half);
        });
      }
      for (let k = nf; k < NFIG; k++) put(30 + k, 0);
      nr = rails.length;
      put(16, nf, nr, S.near, S.nearReach);
      device.queue.writeBuffer(ub, 0, U);
      if (S.near > 0 && (nf || nr) && (S.screen > 0 || S.ssr > 0))
        enc.copyTextureToTexture({ texture: T.hdr }, { texture: C.copy.o }, [T.width, T.height]);
      const cp = enc.beginComputePass({ label: 'steel-mirror' });
      cp.setPipeline(P.pipe);
      cp.setBindGroup(0, C.g0);
      cp.setBindGroup(1, C.g1);
      cp.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
      cp.end();
    },
    dispose() {
      ub.destroy();
      own.destroy();
      tex.tex.destroy();
      C?.copy.destroy();
    },
  };
}
