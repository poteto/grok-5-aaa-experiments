import { makeKit, OVER, ADD } from '../../legacy/kit.js';
import { visibility, coversTower, openSite, farFavour, SHOT_END, onScreen, shotOf, cueFavour } from './staging.js';
import { writeFrameState } from '../../state.js';
import { OPTICS } from '../../optics.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';
import { makeGrid, survey, nearCoast } from './coast.js';
import { findImpacts, pickBursts, wrap, LOOP, TICKS } from './impacts.js';
import { buildDrainage, stationBlend } from './drain.js';
import * as WT from './water.js';
import * as FX from './sprayfx.js';
import { getSharedGrain } from '../../legacy/grain.js';
import { getSharedSeaLog } from '../../legacy/sealog.js';
import { COAST_N, coastMap } from './coastfoam.js';

const LIFE = 4.45;
const MAXSTR = 24000,
  MAXB = 128;

const _f = new Float32Array(1),
  _u = new Uint32Array(_f.buffer);
function toHalf(src) {
  if (typeof Float16Array !== 'undefined') return new Float16Array(src);
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    _f[0] = src[i];
    const b = _u[0],
      s = (b >>> 16) & 0x8000,
      e = ((b >>> 23) & 255) - 112,
      m = b & 0x7fffff;
    out[i] = e <= 0 ? s : s | ((e << 10) + ((m + 0x1000) >>> 13));
  }
  return out;
}

export class SurfModule {
  static id = 'surf';
  static needs = ['stack'];
  order = 12;
  enabled = true;
  async init(ctx) {
    this.ctx = ctx;
    const world =
      ctx.services.world ||
      (ctx.services.stack?.groundHeight && {
        height: ctx.services.stack.groundHeight,
        extent: ctx.services.stack.fieldExtent || 80,
      });
    if (!world?.height) return;
    this.look = {
      bright: 1.7,
      film: 1.0,
      churn: 0.8,
      boil: 0.25,
      spray: 1.0,
      sprayBright: 5.5,
      fine: 1.0,
      mist: 0.8,
      collar: 0.2,
      opacity: 0.88,
      shade: 1.0,
      key: 0.7,
      grain: 1.0,
    };
    const C = nearCoast(world),
      H = (this.H = C.H),
      ext = C.ext,
      nearHalf = C.half;
    this.near = C.grid;
    this.shore = C.shore;
    this.far = null;
    this.farShore = { list: [] };
    if (C.wide) {
      this.far = makeGrid(H, ext, COAST_N);
      const lim = Math.min(ext - 40, 1400);
      this.farShore = survey(this.far, {
        spacing: 14,
        maxCount: 1000,
        scale: 2.5,
        skip: (x, z) => Math.max(Math.abs(x), Math.abs(z)) < nearHalf - 14 || Math.hypot(x, z) > lim,
      });
    }
    ctx.services.surf = this;
  }
  attach() {
    return (this.attaching ||= this.build());
  }
  async build() {
    const ctx = this.ctx,
      dev = ctx.device;
    const ocean = (this.ocean = ctx.engine.modules.find((m) => m.constructor.id === 'ocean'));
    if (!ocean?.prepare) return;
    const kit = (this.kit = makeKit(ctx));
    const half = this.near.half,
      M = 128;
    const Lst = kit.layout(['r', 'r', 's2', 's2']),
      Ll = kit.layout(['s2']);
    const Lsim = kit.layout(['u', 'r', 'r', 'w', 't3', 'r']);
    const Lfilm = kit.layout(['u', 't2', 't2', 't2', 't2', 't2']),
      Ld = kit.layout(['u', 'r']),
      Lc = kit.layout(['u', 'r', 't2', 't3']),
      Lm = kit.layout(['u', 't2', 't2', 't2']);
    const TA = [
      { format: 'rgba16float', blend: ADD },
      { format: 'rgba16float', blend: ADD },
    ];
    const T = ctx.sceneTargets({ blend: OVER, writeVelocity: false });
    const grainP = getSharedGrain(ctx, kit);
    const pipes = Promise.all([
      kit.compute('surfState', WT.STATE(M), Lst),
      kit.compute('surfLace', WT.LACE, Ll),
      kit.compute('surfSim', FX.SIM.replace('FOG', kit.fogWGSL(1, 4)), Lsim, true),
      kit.render('surfFilm', WT.FILM(half), Lfilm, T, {
        world: true,
        depthStencil: ctx.sceneDepth({ write: false, compare: 'always' }),
      }),
      kit.render('surfSplat', FX.SPLAT, Ld, TA, { topology: 'triangle-strip' }),
      kit.render('surfComp', FX.COMP, Lm, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
      kit.render('surfCollar', FX.COLLAR(kit.fogWGSL(2, 3)), Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }], {
        topology: 'triangle-strip',
      }),
    ]);
    pipes.catch(() => {});
    if (ocean.coastTex) {
      const G = this.far || this.near;
      dev.queue.writeTexture({ texture: ocean.coastTex }, coastMap(G), { bytesPerRow: COAST_N * 4 }, [
        COAST_N,
        COAST_N,
      ]);
      this.coastHalf = G.half;
    }
    const A = this.shore.list,
      F = this.farShore.list;
    if (!A.length && !F.length) {
      await pipes;
      return;
    }
    const sea = await this.logSea([...A.map((s) => [s, 4]), ...F.map((s) => [s, 14])], ocean);
    const n = A.length + F.length;
    for (const s of F) {
      s.open = Math.max(s.open, 0.7);
      s.face = 0.2 + 0.6 * s.face;
      s.expo = Math.max(s.expo, 0.7);
      s.steep = Math.max(s.steep, 0.6 * smoothstep(8, 25, s.top));
      s.mass = Math.max(s.mass, 0.6);
    }
    const nearEv = findImpacts(A, sea, n, 0),
      farEv = findImpacts(F, sea, n, A.length);
    clearTower(nearEv);
    const shot = shotFavour(this.H);
    this.bursts = pickBursts(nearEv, ctx.seed, {
      favour: shot,
      slots: OPTICS.crests.length,
      count: clamp(Math.round(this.shore.length / 60), 8, 16),
      radius: 50,
      dt: 5,
      maxLive: 4,
      life: 3.6,
      floor: 0.3,
    });
    for (const e of nearEv) e.boost = 0;
    for (const b of this.bursts)
      for (const e of nearEv)
        if (Math.abs(wrap(e.t - b.t + 12) - 12) < 1.5)
          e.boost = Math.max(
            e.boost,
            (1 - smoothstep(6, 26, Math.hypot(e.st.x - b.st.x, e.st.z - b.st.z))) * clamp(0.6 + b.rel, 0, 1),
          );
    for (const e of nearEv) {
      const lo = Math.min(e.climb, e.splash);
      e.splash = mix(lo, e.splash, 0.15 + 0.85 * e.boost);
    }
    const farB = pickBursts(
      farEv.filter((e) => Math.max(Math.abs(e.st.x), Math.abs(e.st.z)) > 220),
      ctx.seed + 1,
      {
        favour: (e) => farFavour(e, this.H),
        count: clamp(Math.round((this.farShore.length || 0) / 20), 0, 800),
        radius: 60,
        dt: 6,
        maxLive: 110,
        life: 5,
        floor: 0.15,
        width: 4,
      },
    );
    for (const b of farB) b.far = true;
    this.bursts.forEach((b, i) => {
      b.order = i;
    });
    for (const b of this.bursts)
      b.mist = 1 - 0.75 * coversTower(b.st, b.root + b.jh + 10, clamp(wrap(b.t + 2) + 1, 0, SHOT_END));
    this.all = [...this.bursts, ...farB];
    if (A.length) this.D = buildDrainage(this.near, A, ctx.seed);
    let pLace;
    [this.pState, pLace, this.pSim, this.pFilm, this.pSplat, this.pComp, this.pCollar] = await pipes;
    const U_ = GPUTextureUsage;
    const bake = (pipe) => {
      const tx = kit.texture(
        [WT.LACE_N, WT.LACE_N],
        'rgba16float',
        U_.STORAGE_BINDING | U_.TEXTURE_BINDING | U_.RENDER_ATTACHMENT,
        { mipLevelCount: 9 },
      );
      const enc = dev.createCommandEncoder(),
        cp = kit.computePass(enc);
      cp.setPipeline(pipe);
      cp.setBindGroup(1, kit.group(Ll, [tx.createView({ baseMipLevel: 0, mipLevelCount: 1 })]));
      cp.dispatchWorkgroups(WT.LACE_N / 8, WT.LACE_N / 8);
      cp.end();
      ctx.engine.mipGen.generate(enc, tx);
      dev.queue.submit([enc.finish()]);
      return tx.createView();
    };
    const lv = bake(pLace);
    this.grainV = await grainP;
    this.u = kit.uniform(32);
    this.fu = kit.uniform(64);
    this.Lm = Lm;
    if (this.D) {
      const land = kit.texture([512, 512], 'rgba16float', U_.TEXTURE_BINDING | U_.COPY_DST);
      dev.queue.writeTexture({ texture: land }, toHalf(this.D.data), { bytesPerRow: 512 * 8 }, [512, 512]);
      const rw = () => kit.texture([M, M], 'rgba16float', U_.STORAGE_BINDING | U_.TEXTURE_BINDING).createView();
      const sA = rw(),
        sB = rw();
      const bl = stationBlend(this.near, this.D, M);
      const packed = bl.ids,
        wv = new Uint32Array(bl.w.buffer);
      for (let i = 0; i < packed.length; i++) if (i & 4) packed[i] = wv[i];
      this.states = new Float32Array(A.length * 8);
      this.stB = kit.buffer(this.states.byteLength);
      this.gState = kit.group(Lst, [kit.buffer(packed), this.stB, sA, sB]);
      const slopeT = kit.texture([512, 512], 'rgba16float', U_.TEXTURE_BINDING | U_.COPY_DST);
      dev.queue.writeTexture({ texture: slopeT }, toHalf(this.D.extra), { bytesPerRow: 512 * 8 }, [512, 512]);
      this.gFilm = kit.group(Lfilm, [this.u, land.createView(), sA, sB, lv, slopeT.createView()]);
      this.D = {};
    }
    this.bData = new Float32Array(MAXB * 24);
    this.bBuf = kit.buffer(this.bData.byteLength);
    this.list = new Uint32Array(MAXSTR);
    this.lBuf = kit.buffer(this.list.byteLength);
    const pb = kit.buffer(MAXSTR * 64);
    this.posts = A.filter((s) => s.top > 2.5);
    this.pData = new Float32Array(Math.max(1, this.posts.length) * 8);
    this.pBuf = kit.buffer(this.pData.byteLength);
    this.posts.forEach((s, i) => {
      s.mean = s.events.reduce((m, e) => m + e.flux, 0) / 3;
      s.low = smoothstep(2.5, 8, s.top) * mix(0.6, 1, s.mass);
      s.patch = clamp(
        0.85 + 0.7 * Math.sin(s.x * 0.21 + 2 * Math.sin(s.z * 0.13)) + 0.3 * Math.sin(s.z * 0.37 + s.x * 0.1),
        0.3,
        1.3,
      );
      this.pData.set([s.x, s.z, s.nx, s.nz, 0, s.sp, s.expo, s.steep], i * 8);
    });
    this.gSim = kit.group(Lsim, [this.fu, this.bBuf, this.lBuf, pb, kit.fogView, this.pBuf]);
    this.gDraw = kit.group(Ld, [this.fu, pb]);
    this.fbuf = new ArrayBuffer(64);
    this.collarSt = F;
    this.nCol = F.length;
    for (const s of this.collarSt) s.mean = s.events.reduce((m, e) => m + e.flux, 0) / 3;
    this.cData = new Float32Array(F.length * 8);
    this.cTmp = new Float32Array(F.length * 2);
    this.cBuf = kit.buffer(this.cData.byteLength);
    this.collarSt.forEach((s, i) => {
      s.ci = i;
    });
    this.gCollar = kit.group(Lc, [this.fu, this.cBuf, lv, kit.fogView]);
    for (const b of this.all) {
      const s = b.st;
      const inward = (x, z) => {
        let d = -10;
        for (; d < 16; d += 0.5) if (this.H(x - s.nx * d, z - s.nz * d) > b.root + 1) break;
        return d;
      };
      let d = b.far ? -8 : inward(s.x, s.z);
      b.x = s.x - s.nx * d;
      b.z = s.z - s.nz * d;
      b.face = [0, 1, 2, 3].map((k) => {
        if (b.far) return 0;
        const al = mix(b.lo, b.hi, k / 3);
        return clamp(inward(s.x - s.nz * al, s.z + s.nx * al) - d, -5, 4) - 1.5;
      });
      if (!b.far)
        b.jh = b.lead
          ? clamp(b.st.top * 0.75 * (1 - 0.3 * (b.cover || 0)), Math.min(15, b.st.top), 25)
          : clamp(b.jh * (b.order > 0 ? 0.85 + 0.12 * ((b.seed % 100) / 100) : 1), Math.min(13, b.st.top), 18);
      b.dur = clamp(0.5 + 0.08 * b.H, 0.6, 1.3);
      b.size = clamp(Math.sqrt(b.jh * (b.hi - b.lo)) / 14, 0.8, b.lead ? 1.8 : 1.4);
    }
    this.ready = true;
  }
  async logSea(spots, ocean) {
    const kit = this.kit,
      { dev, eng } = kit,
      n = spots.length;
    const { pipe, layout: L } = await getSharedSeaLog(this.ctx, kit);
    const data = new Float32Array(n * 8);
    spots.forEach(([s, off], i) => data.set([s.x, s.z, s.nx, s.nz, off, 0, 0, 0], i * 8));
    const sb = kit.buffer(data),
      out = kit.buffer(n * TICKS * 16),
      tk = kit.uniform(16),
      bg = kit.group(L, [out, sb, tk]);
    const keep = eng.frame.f32.slice(),
      cam = { position: [0, 50, 150], target: [0, 30, 0], fovY: 0.8 },
      dt = LOOP / TICKS;
    for (let k = 0; k < TICKS; k++) {
      const t = k * dt;
      eng.frame.set4('camPos', 0, 50, 150, t);
      eng.frame.views.params[1] = LOOP;
      if (eng.timeline) writeFrameState(eng.frame, eng, eng.timeline.evaluate(t), t);
      dev.queue.writeBuffer(eng.frameBuffer, 0, eng.frame.f32);
      dev.queue.writeBuffer(tk, 0, Uint32Array.of(k, n, 0, 0));
      const e = dev.createCommandEncoder();
      ocean.prepare(e, { t, dt, cam, frame: eng.frame, index: k, historyValid: false, width: 1920, height: 1080 });
      const p = kit.computePass(e);
      p.setPipeline(pipe);
      p.setBindGroup(1, bg);
      p.dispatchWorkgroups(Math.ceil(n / 64));
      p.end();
      dev.queue.submit([e.finish()]);
    }
    eng.frame.f32.set(keep);
    dev.queue.writeBuffer(eng.frameBuffer, 0, keep);
    const r = await kit.read(out);
    out.destroy();
    return r;
  }
  updateStates(t) {
    const S = this.states,
      A = this.shore.list;
    for (let i = 0; i < A.length; i++) {
      let L = -20,
        amt = 0,
        reach = 0,
        mot = 0,
        ceil = -20,
        d0 = 0,
        d1 = 0,
        crest = 0;
      for (const e of A[i].events) {
        const a = wrap(t - e.t);
        if (a > 11) continue;
        const k =
          clamp(0.25 + e.flux / 400, 0.3, 1.1) * (0.8 + 0.5 * e.boost) * mix(0.6, 1, smoothstep(3, 15, e.st.top));
        const up = e.tUp,
          dn = up * 1.7 + 0.8;
        const g = (a - up) / dn;
        const fr = a < up ? 1 - (1 - a / up) ** 2 : Math.max(0, 1 - g * g * 0.6 - g * 0.4);
        const am = k * smoothstep(0, 0.3, a) * (1 - smoothstep(0.3, 1.1, g));
        if (am > amt) {
          amt = am;
          L = mix(e.crest - 3.5, Math.min(e.crest + e.climb, 12), fr);
          reach = (e.runup + 6) * fr + 2;
          mot = a < up ? 1 - (a / up) * 0.7 : -Math.min(1, g * 2.5);
        }
        const b = a - up * 0.8,
          tau = 1.6 + 2.2 * Math.min(1, e.climb / 8) + e.st.cav;
        const e0 = b > 0 ? k * smoothstep(0, 0.6, b) * Math.exp(-Math.max(0, b - 0.6) / tau) : 0;
        const c = b - 1.6,
          e1 = c > 0 ? k * smoothstep(0, 0.8, c) * Math.exp(-Math.max(0, c - 0.8) / (tau * 1.2)) : 0;
        const end = 1 - smoothstep(9, 11, a);
        if ((e0 + e1) * end > d0 + d1) {
          d0 = e0 * end;
          d1 = e1 * end;
          ceil = Math.min(e.crest + e.splash, 13) - 0.35 * Math.max(0, b - 1);
          crest = e.crest;
        }
      }
      S.set([amt > 0 ? L : -20, amt, reach, mot, ceil, d0, d1, crest], i * 8);
    }
  }
  updateCollar(t) {
    const L = this.collarSt,
      C = this.cData,
      T = this.cTmp;
    for (let i = 0; i < L.length; i++) {
      let h = 0,
        y = 0;
      for (const e of L[i].events) {
        const a = wrap(t - e.t),
          f = 1.2 + clamp(Math.sqrt(e.jh / 5), 0.5, 2.5) * 0.6;
        if (a > 8) continue;
        const fr = a < 2 * f ? Math.max(0, (a / f) * (2 - a / f)) : 0;
        const v =
          Math.min(e.jh * 0.5 + e.climb + 0.4 * e.H, 24) *
          (0.75 * fr + 0.25 * smoothstep(0, 1, a) * Math.exp(-a / 3) * (1 - smoothstep(6, 8, a)));
        if (v > h) {
          h = v;
        }
        y = Math.max(y, e.crest * 0.6 * smoothstep(0, 1, a) * (1 - smoothstep(1, 4, a)));
      }
      T[i * 2] = h;
      T[i * 2 + 1] = y;
    }
    for (let i = 0; i < L.length; i++) {
      const s = L[i],
        p = (s.prev || s).ci,
        n = (s.next || s).ci,
        o = i * 8;
      const h = 0.5 * T[i * 2] + 0.25 * (T[p * 2] + T[n * 2]);
      const base = clamp(0.2 + s.mean / 200, 0.2, 1);
      C[o] = s.x;
      C[o + 1] = 0.5 * T[i * 2 + 1] + 0.25 * (T[p * 2 + 1] + T[n * 2 + 1]) - 1;
      C[o + 2] = s.z;
      C[o + 3] = s.sp;
      const v = 0.35 + 0.9 * (0.5 + 0.5 * Math.sin(s.x * 0.045 + Math.sin(s.z * 0.031) * 2 + s.z * 0.02));
      C[o + 4] = (5 + 8 * base) * v + 2 + h * 1.2;
      C[o + 5] = clamp((0.2 + 0.4 * base) * v + h / 16, 0, 0.9) * this.look.collar;
      C[o + 6] = s.nx;
      C[o + 7] = s.nz;
    }
  }
  prepare(enc, fr) {
    if (this.ocean && this.coastHalf) this.ocean.coast = this.enabled ? [this.coastHalf, 1] : [0, 0];
    if (!this.ready || !this.enabled) {
      this.nStr = undefined;
      return;
    }
    const q = this.kit.dev.queue,
      t = fr.t,
      K = this.look,
      V = fr.frame.views;
    const cam = V.camPos,
      fw = V.camFwd,
      tanY = V.camRight[3],
      tanX = tanY * V.camUp[3];
    const vis = (x, y, z, r) => {
      const dx = x - cam[0],
        dy = y - cam[1],
        dz = z - cam[2],
        d = dx * fw[0] + dy * fw[1] + dz * fw[2];
      if (d < -r) return -1;
      const rt = V.camRight,
        up = V.camUp;
      if (
        Math.abs(dx * rt[0] + dy * rt[1] + dz * rt[2]) > d * tanX + r * 1.3 ||
        Math.abs(dx * up[0] + dy * up[1] + dz * up[2]) > d * tanY + r * 1.3
      )
        return -1;
      return Math.max(d, 1);
    };
    q.writeBuffer(this.u, 0, Float32Array.of(K.bright, K.film, K.churn, 0, 0, 0, 0, 0));
    const p = this.kit.computePass(enc);
    if (this.D) {
      this.updateStates(t);
      q.writeBuffer(this.stB, 0, this.states);
      p.setPipeline(this.pState);
      p.setBindGroup(1, this.gState);
      p.dispatchWorkgroups(16, 16);
    }
    const live = [];
    let want = 0;
    for (const b of this.all) {
      const a = wrap(t - b.t + 0.6) - 0.6;
      if (a > LIFE) continue;
      const d = vis(b.x, b.root + b.jh * 0.5, b.z, b.jh + 25);
      if (d < 0) continue;
      const pix = (Math.sqrt(b.jh * (b.hi - b.lo)) * fr.height) / (2 * d * tanY);
      if (pix < 10) continue;
      const cnt = b.far ? Math.round(clamp(pix * 8, 100, 900)) : Math.round(clamp(pix * pix * 0.35, 500, 4000));
      live.push({ b, a, d, cnt });
      want += cnt;
    }
    live.sort((x, y) => (x.b.far ? 1 : 0) - (y.b.far ? 1 : 0) || x.d - y.d);
    const shrink = Math.min(1, (MAXSTR - 8000) / Math.max(want, 1));
    let nb = 0,
      ns = 0;
    for (const { b, a, d, cnt } of live) {
      if (nb >= MAXB) break;
      const s = b.st,
        c = Math.floor(cnt * shrink);
      if (c < 60) continue;
      const pixM = (2 * d * tanY) / fr.height,
        farK = b.far ? smoothstep(250, 800, d) : 0;
      const sc = Math.max(
        b.size * Math.sqrt((b.far ? 1600 : 3000) / Math.max(c, b.far ? 200 : 1500)) * (b.far ? 1 : 0.8),
        b.size,
        pixM * 1.8,
      );
      this.bData.set(
        [
          b.x,
          b.root,
          b.z,
          b.t,
          s.nx,
          s.nz,
          b.jh * (b.far ? 0.6 + 0.6 * farK : 1),
          Math.max(b.steep, b.far ? 0.8 : 0.35),
          b.lo,
          b.hi,
          b.dur,
          b.seed,
          s.top,
          b.sweep,
          b.slide,
          sc,
          a,
          c,
          b.mist ?? 0.5,
          b.far ? 0.8 : 1,
          ...b.face,
        ],
        nb * 24,
      );
      const base = (nb << 16) >>> 0;
      for (let i = 0; i < c; i++) this.list[ns++] = (base | i) >>> 0;
      nb++;
    }
    if (K.boil > 0) {
      let used = 0;
      for (let i = 0; i < this.posts.length && used < 7980; i++) {
        const s = this.posts[i],
          d = vis(s.x, 3, s.z, 8);
        if (d < 0 || d > 420) continue;
        const m = d < 250 ? 14 : 8;
        let en = 0.45 + 0.2 * clamp(s.mean / 120, 0, 1) * s.expo;
        for (const e of s.events) {
          const a = wrap(t - e.t + 0.5);
          if (a < 8)
            en += 0.45 * clamp(e.flux / 250, 0.2, 1) * smoothstep(0, 0.7, a) * Math.exp(-Math.max(0, a - 1) / 1.6);
        }
        en *= s.patch;
        this.pData[i * 8 + 4] = Math.min(en, 0.9) * K.boil * s.low * (1 - smoothstep(300, 420, d));
        for (let j = 0; j < m; j++) this.list[ns++] = (0x80000000 | (m << 18) | (i << 4) | j) >>> 0;
        used += m;
      }
      if (used) q.writeBuffer(this.pBuf, 0, this.pData);
    }
    this.nStr = ns;
    new Float32Array(this.fbuf).set([K.sprayBright, K.spray, K.fine, K.mist]);
    new Uint32Array(this.fbuf, 16, 4).set([ns, 0, 0, 0]);
    new Float32Array(this.fbuf, 32).set([K.opacity, K.shade, K.key, K.grain]);
    new Float32Array(this.fbuf, 48).set([0, 0, 0, 12]);
    q.writeBuffer(this.fu, 0, this.fbuf);
    if (this.nCol) {
      this.updateCollar(t);
      q.writeBuffer(this.cBuf, 0, this.cData);
    }
    if (ns) {
      q.writeBuffer(this.bBuf, 0, this.bData, 0, nb * 24);
      q.writeBuffer(this.lBuf, 0, this.list, 0, ns);
      p.setPipeline(this.pSim);
      p.setBindGroup(1, this.gSim);
      p.dispatchWorkgroups(Math.ceil(ns / 64));
    }
    p.end();
  }
  drawWater(pass) {
    if (!this.ready || !this.enabled || !this.D) return;
    pass.setPipeline(this.pFilm);
    pass.setBindGroup(2, this.gFilm);
    pass.draw(3);
  }
  drawSpray(enc, engine) {
    if (!this.ready || !this.enabled || this.nStr === undefined) return;
    if (!this.nStr) {
      this.drawCollar(enc, engine);
      return;
    }
    const { width: w, height: h } = engine,
      kit = this.kit;
    if (!this.accT || this.accT[0].width !== w || this.accT[0].height !== h) {
      this.accT?.forEach((t) => t.destroy());
      this.accT = ['rgba16float', 'rgba16float'].map((format) =>
        kit.dev.createTexture({
          size: [w, h],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }),
      );
      this.accV = this.accT.map((t) => t.createView());
      this.gComp = kit.group(this.Lm, [this.fu, ...this.accV, this.grainV]);
    }
    let p = kit.renderPass(enc, this.accV);
    p.setBindGroup(2, this.gDraw);
    p.setPipeline(this.pSplat);
    p.draw(4, this.nStr);
    p.end();
    p = kit.renderPass(enc, [engine.views.color], false);
    this.collarIn(p);
    p.setPipeline(this.pComp);
    p.setBindGroup(2, this.gComp);
    p.draw(3);
    p.end();
  }
  collarIn(p) {
    if (this.nCol) {
      p.setPipeline(this.pCollar);
      p.setBindGroup(2, this.gCollar);
      p.draw(4, this.nCol);
    }
  }
  drawCollar(enc, engine) {
    if (!this.nCol) return;
    const p = this.kit.renderPass(enc, [engine.views.color], false);
    this.collarIn(p);
    p.end();
  }
  dispose() {
    this.accT?.forEach((t) => t.destroy());
    this.kit?.dispose();
  }
}

function clearTower(events) {
  for (const e of events) {
    const age = wrap(e.t + 2) - 2;
    if (age > SHOT_END) continue;
    const cv = coversTower(e.st, e.root + e.jh, age + 1.8);
    e.cover = cv;
    if (cv <= 0) continue;
    e.jh *= 1 - 0.4 * cv;
    e.vj = Math.sqrt(2 * 9.81 * e.jh);
  }
}

function shotFavour(H) {
  return (e) => {
    const age = wrap(e.t + 2) - 2;
    if (age > SHOT_END - 1) return 0.75;
    e.leadBy = shotOf(e.t - 0.3) === shotOf(e.t + 2.4) && shotOf(e.t + 1) >= 0 ? SHOT_END : -5;
    e.shotOf = shotOf(e.t + 1.5);
    e.over = visibility(H, e.st, e.root + e.jh + 10, age + 1.5) > 0.2;
    e.seen = visibility(H, e.st, e.root + Math.max(e.jh, 8) * 0.55, age + 1.5) * (1 - 0.5 * (e.cover || 0));
    if (e.seen > 0.4 && e.over) {
      (e.st.sites ||= {})[Math.round(age + 1.5)] ??= openSite(H, e.st, age + 1.5);
      e.site = e.st.sites[Math.round(age + 1.5)];
    } else e.site = 0;
    return (
      0.6 +
      2.0 *
        cueFavour(e.st, e.t) *
        e.seen *
        e.site *
        smoothstep(-2, -0.3, age) *
        (1 - smoothstep(SHOT_END - 2.5, SHOT_END - 1, age))
    );
  };
}
