import { makeNoiseVolumes } from './noise.js';
import { buildTrack } from './track.js';
import { breathSchedule, buildBreath, evalPuff } from './breath.js';
import { createCloudRenderer, CLOUD_FLOATS, KERNEL_FLOATS } from './cloud.js';
import { buildSpray, evalPowder } from './spray.js';
import { createParticles } from './particles.js';
import { createChunks } from './chunks.js';
import { createAmbient } from './ambient.js';
import { smoothstep, clamp } from '../../engine/math.js';
import { createVapor } from './vapor.js';
import { fxEvents } from '../snow/events.js';
import { DURATION } from '../../world/staging.js';
import * as camMod from '../../world/camera.js';

const WIND_MS = 0.4;
const BREATH_GAIN = 26;
const BREATH_CAP = 25;

export async function create(ctx) {
  const r = ctx.renderer,
    device = r.device,
    world = ctx.world;
  const t0 = performance.now();
  const seed = ctx.seed || 1;
  const noise = makeNoiseVolumes(device, seed * 101 + 7);
  const PH = world.physics.for('effects');
  const terrain = PH.ground(world.terrain || { height: () => 0 });
  const fox = PH.fox(world.fox);
  let now = 0;
  const wind = [0, 0, 0];
  const windNow = () => {
    if (PH.live) {
      const a = PH.adjust('breeze', null, now);
      if (a) {
        wind[0] = a[0];
        wind[1] = a[1];
        wind[2] = a[2];
        return wind;
      }
    }
    const w = world.physics.wind(now) || [0, 0, 0];
    const l = Math.hypot(w[0], w[1]) || 1;
    wind[0] = (w[0] / l) * WIND_MS * w[2];
    wind[1] = 0;
    wind[2] = (w[1] / l) * WIND_MS * w[2];
    return wind;
  };
  let track = null,
    breath = { puffs: [] },
    sched = { events: [], source: 'none' };
  if (fox && fox.evaluate) {
    track = buildTrack(fox);
    const ex = fxEvents(world, DURATION).exhales;
    sched = breathSchedule(
      !fox.breathEvents?.length && ex.length ? Object.assign(Object.create(fox), { breathEvents: ex }) : fox,
      track,
      seed,
    );
    breath = buildBreath(sched.events, track, terrain, seed);
  }
  const exhales = [];
  for (const P of breath.puffs) {
    (exhales[P.ei] ||= { P0: P, list: [], t0: P.t0 }).list.push(P);
  }
  for (const E of exhales)
    if (E) {
      E.t1 = Math.max(...E.list.map((p) => p.te + p.life));
      E.dir = E.list[0].d;
    }
  const windRef = [...windNow()];
  const spray = buildSpray({}, track, terrain, seed, windRef);
  const partsR = createParticles(r, spray.parts);
  const chunksR = createChunks(r, spray.chunks, seed);
  const ambient = createAmbient(r, seed);
  const clouds = createCloudRenderer(r, noise);
  let vapor = null;
  if (track && ctx.options?.vapor !== false) {
    try {
      vapor = await createVapor(
        r,
        sched.events,
        track,
        terrain,
        seed,
        fxEvents(world, DURATION),
        clouds,
        noise,
        ctx.options?.vapor || {},
      );
    } catch (e) {
      console.warn('fx vapor failed', e?.stack || e);
    }
  }
  const C = clouds.cdata,
    K = clouds.kdata;
  if (ctx.options?.perfLoad && clouds.offPipe) {
    const T = globalThis.__perfTune || {};
    if (!vapor?.params.on || (T['fx.base'] ?? vapor.params.base) > 0 || spray.bursts.some((b) => b.kernels.length))
      want(clouds.offPipe);
  }
  let nc = 0,
    nk = 0;
  const tmp = {},
    tmp2 = {};
  const pending = [];
  function addCloud(cl) {
    pending.push(cl);
  }
  function breathClouds(t) {
    const w = windNow();
    const span = track?.shakeSpan;
    const clear =
      (vapor?.params.on ? vapor.params.base : 1) *
      (span && t < span[1] ? 1 - smoothstep(span[0] - 0.3, span[0], t) : 1);
    if (clear <= 0) return;
    for (const E of exhales) {
      if (!E || t < E.t0 || t > E.t1) continue;
      const ks = [];
      let lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        maxSig = 0,
        ageSum = 0,
        wsum = 0,
        vel = [0, 0, 0],
        ctr = [0, 0, 0],
        rad = 0;
      for (const P of E.list) {
        const a = t - P.te;
        if (a < 0 || a > P.life) continue;
        const e = evalPuff(P, a, w, terrain, breath.noise, tmp);
        const gain = BREATH_GAIN * (1 - 0.2 * P.ex),
          cap = BREATH_CAP * (1 + 0.2 * P.ex) * (1 - 0.1 * P.hot);
        const sig0 =
          ((((e.excess * 1e-3 * 1.5) / (1000 * 4e-6)) *
            gain *
            (1 + P.hot * (0.15 + 0.2 * (1 - smoothstep(0.1, 0.4, a)))) *
            P.mass *
            2.5) /
            Math.sqrt(P.nSub / 6)) *
          (1 - 0.3 * P.hot);
        const sig = (sig0 / (1 + sig0 / cap)) * clear * (1 - 0.25 * P.quiet) * (1.1 + 0.05 * P.hot);
        if (sig < 0.02) continue;
        const e2 = evalPuff(P, a + 0.02, w, terrain, breath.noise, tmp2);
        ks.push(e.x, e.y, e.z, e.r * 1.25, sig, e.life, 1, 0);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], [e.x, e.y, e.z][k] - e.r * 1.25);
          hi[k] = Math.max(hi[k], [e.x, e.y, e.z][k] + e.r * 1.25);
        }
        maxSig = Math.max(maxSig, sig);
        ageSum += e.life * sig;
        wsum += sig;
        ctr[0] += e.x * sig;
        ctr[1] += e.y * sig;
        ctr[2] += e.z * sig;
        rad += e.r * 1.25 * sig;
        vel[0] += ((e2.x - e.x) / 0.02) * sig;
        vel[1] += ((e2.y - e.y) / 0.02) * sig;
        vel[2] += ((e2.z - e.z) / 0.02) * sig;
      }
      if (!ks.length) continue;
      const age = ageSum / wsum,
        ea = t - E.t0;
      const hot = E.P0.hot;
      const warp = (0.022 + 0.03 * smoothstep(0.0, 0.8 + 0.3 * hot, ea) * (1 - 0.2 * hot)) * (0.8 + 0.1 * hot);
      for (let k = 0; k < 3; k++) {
        lo[k] -= warp + 0.01;
        hi[k] += warp + 0.01;
      }
      const o = E.list[0].o;
      addCloud({
        lo,
        hi,
        ks,
        kind: 0,
        ctr: ctr.map((v) => v / wsum),
        rad: (rad / wsum) * 1.4,
        nf: [o[0] + w[0] * ea * 0.6, o[1] + 0.1 * ea, o[2] + w[2] * ea * 0.6],
        ns: 5.0 - 0.5 * hot,
        ax: E.dir,
        stretch: 0.6 - 0.1 * hot,
        ero: 0.18 + 0.4 * age - hot * 0.05,
        warp,
        wisp: Math.min(1, 0.65 + 0.35 * age + 0.15 * hot),
        sigRef: maxSig,
        vel: vel.map((v) => v / wsum),
        g: 0.8,
        ms: 0.3,
        seed: (E.list[0].plume * 0.173) % 1,
        d: 0,
      });
    }
  }
  const ptmp = {};
  function powderClouds(t) {
    const w = windNow();
    for (const b of spray.bursts) {
      if (!b.kernels.length || t < b.tStart || t > b.tEnd) continue;
      const ks = [];
      let lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        maxSig = 0,
        ageSum = 0,
        wsum = 0,
        vel = [0, 0, 0];
      for (const k of b.kernels) {
        const e = evalPowder(k, t, w, ptmp);
        if (!e || e.sig < 0.02) continue;
        const gy = terrain.height(e.x, e.z);
        const y = Math.max(e.y, gy + e.r * 0.35);
        ks.push(e.x, y, e.z, e.r, e.sig, e.life, 1, 0);
        lo = [Math.min(lo[0], e.x - e.r), Math.min(lo[1], y - e.r), Math.min(lo[2], e.z - e.r)];
        hi = [Math.max(hi[0], e.x + e.r), Math.max(hi[1], y + e.r), Math.max(hi[2], e.z + e.r)];
        maxSig = Math.max(maxSig, e.sig);
        ageSum += e.life * e.sig;
        wsum += e.sig;
        vel[0] += e.vx * e.sig;
        vel[1] += e.vy * e.sig;
        vel[2] += e.vz * e.sig;
      }
      if (!ks.length) continue;
      const age = ageSum / wsum,
        ea = t - b.t;
      const warp = 0.02 + 0.03 * smoothstep(0, 1.0, ea);
      for (let k = 0; k < 3; k++) {
        lo[k] -= warp + 0.01;
        hi[k] += warp + 0.01;
      }
      const imp = b.kind === 'impact';
      addCloud({
        lo,
        hi,
        ks,
        kind: 1,
        nf: [b.p[0] + w[0] * ea * 0.5, b.p[1] - 0.05 * ea, b.p[2] + w[2] * ea * 0.5],
        ns: imp ? 4.0 : 6,
        ax: [0, 1, 0],
        stretch: imp ? 0.65 : 0.85,
        ero: 0.2 + 0.45 * age,
        warp,
        wisp: 0.3,
        sigRef: maxSig * 1.2,
        vel: vel.map((v) => v / wsum),
        g: 0.7,
        ms: 1.0,
        seed: (b.id * 0.371) % 1,
        steps: imp || b.kind === 'takeoff' ? 12 : 8,
      });
    }
  }
  let sunL = r.sun?.dir || [0, 1, 0];
  function lightKernels(ks, n) {
    sunL = r.sun?.dir || sunL;
    for (let i = 0; i < n; i++) {
      const px = ks[i * 8],
        py = ks[i * 8 + 1],
        pz = ks[i * 8 + 2];
      let od = 0,
        occ = 0;
      for (let j = 0; j < n; j++) {
        const R = ks[j * 8 + 3],
          w = ks[j * 8 + 4];
        const dx = px - ks[j * 8],
          dy = py - ks[j * 8 + 1],
          dz = pz - ks[j * 8 + 2];
        const b = dx * sunL[0] + dy * sunL[1] + dz * sunL[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const perp2 = d2 - b * b;
        if (perp2 < R * R && b < R) {
          const h = Math.sqrt(R * R - perp2);
          const inside = Math.max(0, h - b - Math.max(-b - h, 0));
          od += w * inside * 0.6 * (1 - perp2 / (R * R));
        }
        if (j !== i && dy < 0) {
          const hp = dx * dx + dz * dz;
          if (hp < R * R) occ += w * R * 0.5 * (1 - hp / (R * R)) * Math.min(1, -dy / R);
        }
      }
      ks[i * 8 + 6] = od;
      ks[i * 8 + 7] = 1 - Math.exp(-occ);
    }
  }
  function screenRect(vp) {
    let x0 = 1,
      y0 = 1,
      x1 = 0,
      y1 = 0;
    for (const c of vapor?.count ? [...pending, ...vapor.centres] : pending)
      for (let j = 0; j < 8; j++) {
        const x = j & 1 ? c.hi[0] : c.lo[0],
          y = j & 2 ? c.hi[1] : c.lo[1],
          z = j & 4 ? c.hi[2] : c.lo[2];
        const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (w < 0.05) return [0, 0, 1, 1];
        const u = ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w) * 0.5 + 0.5;
        const v = 0.5 - ((vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) * 0.5;
        x0 = Math.min(x0, u);
        x1 = Math.max(x1, u);
        y0 = Math.min(y0, v);
        y1 = Math.max(y1, v);
      }
    const pad = 0.01;
    return [clamp(x0 - pad, 0, 1), clamp(y0 - pad, 0, 1), clamp(x1 + pad, 0, 1), clamp(y1 + pad, 0, 1)];
  }
  function flush(camPos, vp) {
    clouds.rect = vp && (pending.length || vapor?.count) ? screenRect(vp) : null;
    for (const c of pending) {
      const m = c.lo.map((v, i) => (v + c.hi[i]) / 2 - camPos[i]);
      c.d = m[0] ** 2 + m[1] ** 2 + m[2] ** 2;
    }
    pending.sort((a, b) => b.d - a.d);
    nc = 0;
    nk = 0;
    for (const c of pending) {
      if (nc >= clouds.maxClouds) break;
      const n = c.ks.length / 8;
      if (nk + n > clouds.maxKernels) break;
      C.set(
        [
          c.lo[0],
          c.lo[1],
          c.lo[2],
          nk,
          c.hi[0],
          c.hi[1],
          c.hi[2],
          n,
          c.nf[0],
          c.nf[1],
          c.nf[2],
          c.ns,
          c.ctr ? c.ctr[0] : 0,
          c.ctr ? c.ctr[1] : 0,
          c.ctr ? c.ctr[2] : 0,
          c.kind,
          c.ax[0],
          c.ax[1],
          c.ax[2],
          c.stretch,
          c.ero,
          c.warp,
          c.wisp,
          c.sigRef,
          c.vel[0],
          c.vel[1],
          c.vel[2],
          c.steps || 10,
          c.rad || 1,
          c.ms,
          c.g,
          c.seed,
        ],
        nc * CLOUD_FLOATS,
      );
      lightKernels(c.ks, n);
      K.set(c.ks, nk * KERNEL_FLOATS);
      nk += n;
      nc++;
    }
    pending.length = 0;
    clouds.upload(nc, nk);
  }
  function focusDistance(f, fwd, tl) {
    const cam = f.cam,
      cp = cam.position;
    const fd = cam.focusDist || cam.focusDistance;
    if (fd > 0) return fd;
    const ac = camMod.authoredCamera?.(f.time);
    if (
      ac?.focusDist > 0 &&
      Math.abs(ac.position[0] - cp[0]) + Math.abs(ac.position[1] - cp[1]) + Math.abs(ac.position[2] - cp[2]) < 1e-3 &&
      Math.abs((ac.fovY * Math.PI) / 180 - cam.fovY) < 1e-3
    )
      return ac.focusDist;
    if (track) {
      const h = track.at('head', f.time),
        d = [h[0] - cp[0], h[1] - cp[1], h[2] - cp[2]];
      const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
      if (z > 0.1 && z / Math.hypot(...d) > Math.cos(cam.fovY * 0.9)) return z;
    }
    return tl;
  }
  const mod = {
    name: 'fx',
    order: 50,
    params: vapor?.params,
    stats: {},
    update(f) {
      const t = (now = f.time);
      if (vapor) vapor.update(t, windNow());
      if (!vapor?.params.on || vapor.params.base > 0) breathClouds(t);
      powderClouds(t);
      flush(f.cam.position, f.viewProj);
      partsR.setFrame(t, windNow());
      chunksR.setFrame(t, windNow());
      const cp = f.cam.position,
        tg = f.cam.target;
      const tl = Math.hypot(tg[0] - cp[0], tg[1] - cp[1], tg[2] - cp[2]) || 1;
      const fw = f.fwd || [(tg[0] - cp[0]) / tl, (tg[1] - cp[1]) / tl, (tg[2] - cp[2]) / tl];
      const fd = focusDistance(f, fw, tl);
      const fc = [cp[0] + fw[0] * fd, cp[1] + fw[1] * fd, cp[2] + fw[2] * fd];
      const ext = fd * Math.tan((f.cam.fovY || 0.5) * 0.5) * (f.aspect || 1.78);
      let head = null,
        tail = null;
      if (track) {
        head = track.at('head', t);
        const rt = track.at('root', t);
        const dx = rt[0] - head[0],
          dz = rt[2] - head[2],
          k = 0.55 / Math.max(Math.hypot(dx, dz), 0.15);
        tail = [
          rt[0] + dx * k,
          Math.max(Math.max(rt[1], terrain.height(rt[0], rt[2])) + 0.25, head[1] - 0.15),
          rt[2] + dz * k,
        ];
      }
      ambient.update(t, windNow(), fc, ext, terrain.height(fc[0], fc[2]), head, tail, fd);
      mod.stats.clouds = nc;
      mod.stats.kernels = nk;
    },
    drawOpaque(pass) {
      chunksR.draw(pass);
    },
    encodeTransparent(enc) {
      clouds.encode(enc);
    },
    drawTransparentDepth(pass) {
      ambient.drawDepth(pass);
      clouds.drawDepth(pass);
      partsR.drawGrainDepth(pass);
    },
    drawTransparent(pass) {
      ambient.draw(pass);
      clouds.draw(pass);
      vapor?.draw(pass);
      partsR.drawGrains(pass);
    },
  };
  world.fxStats = {
    initMs: performance.now() - t0,
    breathEvents: sched.events.length,
    breathSource: sched.source,
    breathPuffs: breath.puffs.length,
    sprayParticles: spray.parts.length,
    chunks: spray.chunks.length,
    bursts: spray.bursts.length,
    shakeEmitted: spray.shakeEmitted,
    pawBursts: spray.pawCount,
  };
  world.fx = { vapor, breathEvents: sched.events, stats: mod.stats };
  return mod;
}

import { want } from '../../engine/compile.js';
