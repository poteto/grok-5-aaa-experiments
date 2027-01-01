import { FS_I } from './crests.js';

import { uniformBuffer, bindGroup } from '../../engine/gpu.js';
import { whenReady } from '../../engine/loader.js';
import { SETTLE, ST_I, TABLE, LOOK_I, X_I, fillTable, setAt, DOMAINS, SUPPRESS } from './crests.js';
import { Roller } from './roller.js';
import { Tracers } from './tracers.js';
import { SWELL_WGSL, STRIKE_WGSL, fxBind, XK } from './swell.js';
import { SHADE_FN, MAP_FN, VS_DECL, VS_BODY, FOAM_BODY, WATER_EDITS } from './shade.js';
import { Join, J_LOOK, jSurface } from './join.js';
import { LIQUID } from './has.js';
import { loadEdit, noteSet, report } from './tail.js';
import { LEAN as LEAN9 } from './crests.js';

import { M_I } from './crests.js';

export const FARSEA = { cap: 1.0, dim: 0.28, detail: 0.9 };
export const FX_LOOK = {
  fxFarSea: 1,
  fxMute: 1,
  fxEase: 1,
  fxSettle: 1,
  fxSwell: 1,
  fxBreak: 1,
  fxFoam: 1,
  fxWater: 1,
  fxMotion: 1,
  fxVolume: 1,
  fxSpray: 1,
  fxLayer: 1,
  fxRepair: 1,
  fxLean: 1,
  fxTravel: 1,
  fxSheets: 1,
  fxSoften: 1,
  fxThin: 1,
  fxFit: 1,
  fxCalm: 1,
  fxWake: 1,
  fxFar: 1,
  fxCover: 1,
  fxWhite: 0.8,
  fxDark: 0.8,
  fxGlow: 0.75,
  fxGloss: 1.0,
  fxStreak: 1,
  fxScale: 1.0,
  fxRelief: 1.3,
  fxReact: 320,
  fxDebug: 0,
  fxHostFoam: 0.8,
  fxPlume: 0.7,
  fxChop: 1.0,
  fxSoft: 1,
  trGain: 0.24,
  trUnder: 0.5,
  fxLight: 1,
  trEmit: 1,
  trHold: 1,
  trBoil: 1,
  trSwirl: 1,
  trClump: 1,
  trLife: 1.5,
  trStrike: 0.4,
  trRate: 0.008,
  trAmbient: 0.6,
  trGap: 1.0,
  trCarry: 0.6,
  fxJoin: 1,
  rlGain: 0.8,
  rlSize: 0.9,
  rlWhite: 0.9,
  rlSpray: 1,
  rlShade: 1,
  rlReach: 0.8,
  rlRelief: 1,
};
export const FX_OFF = {
  fxFarSea: 'fx-farsea',
  fxMute: 'fx-mute',
  fxEase: 'fx-ease',
  fxSettle: 'fx-settle',
  fxSwell: 'fx-swell',
  fxBreak: 'fx-break',
  fxFoam: 'fx-foam',
  fxWater: 'fx-water',
  fxMotion: 'fx-motion',
  fxVolume: 'fx-volume',
  fxSpray: 'fx-spray',
  fxLayer: 'fx-layer',
  fxRepair: 'fx-repair',
  fxLean: 'fx-lean',
  fxTravel: 'fx-travel',
  fxSheets: 'fx-sheets',
  fxSoften: 'fx-soften',
  fxThin: 'fx-thin',
  fxFit: 'fx-fit',
};

function rep(code, a, b) {
  if (!code.includes(a)) {
    console.warn('lens-fx: anchor missing: ' + a.slice(0, 80));
    return code;
  }
  return code.replace(a, () => b);
}

import { decodedAsset as __slDecodeAsset } from '../../engine/speed-load-cache.js';
import { decodeLensFoam } from '../../engine/webp-worker.js';

async function loadTex() {
  return __slDecodeAsset(
    'engine/webp-worker.js',
    'decodeLensFoam',
    new URL('./lensfoam.webp', import.meta.url),
    decodeLensFoam,
  );
}

export function fxInit(sea) {
  const dev = sea.dev,
    ctx = sea.ctx;
  Object.assign(sea.look, FX_LOOK, J_LOOK);
  const U = GPUTextureUsage;
  const tex = sea.own(
    dev.createTexture({
      label: 'lensFoam',
      size: [1024, 1024],
      format: 'rgba8unorm',
      mipLevelCount: 11,
      usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT,
    }),
  );
  const buf = sea.own(uniformBuffer(dev, TABLE * 16));
  const smp = dev.createSampler({
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 4,
  });
  const job = whenReady(dev, [loadTex(), ctx.engine.mipGen.prepare('rgba8unorm')], (data) => {
    dev.queue.writeTexture({ texture: tex }, data, { bytesPerRow: 4096 }, [1024, 1024]);
    const enc = dev.createCommandEncoder();
    ctx.engine.mipGen.generate(enc, tex, 1);
    dev.queue.submit([enc.finish()]);
  });
  const tr = new Tracers(sea);
  const rl = new Roller(sea);
  sea.fx = {
    buf,
    tex,
    smp,
    tr,
    rl,
    sup: SUPPRESS,
    data: new Float32Array(TABLE * 4),
    job,
    clip: [buf],
    draw: [buf, tex.createView(), smp, tr.view, tr.view2],
  };
  if (LIQUID) {
    const j = (sea.fx.join = new Join(sea));
    sea.fx.draw.push(...j.draw);
    tr.after = (enc) => j.step(enc, tr);
    tr.guest = j;
    rl.extra = (cp) => {
      j.roll(cp);
      return j.on > 0 ? j.count : 0;
    };
  }
  loadEdit();
  sea.fxSuppress = (list, reset = false) => {
    sea.fx.sup = list || [];
    if (reset) sea.fx.supKey = String(Math.random());
  };
  return sea.fx;
}

export function fxBindShore(sea, shoreView) {
  const f = sea.fx;
  f.tr.bind(f.buf, shoreView);
  f.rl.bind(f.buf, sea.emitRes.slice(0, 8), f.tex.createView(), f.smp);
  return f.tr.mip;
}
export function fxDraw(sea, enc, fr, eng) {
  const f = sea.fx;
  if (f && f.roll && !f.late && !sea.hidden && fr === eng.currentFrame) f.rl.draw(enc, eng);
}

export class LensJoin {
  static id = 'lensjoin';
  order = 19.5;
  async init(ctx) {
    const sea = (this.sea = ctx.engine.modules.find((m) => m.constructor.id === 'ocean'));
    const j = sea?.fx?.join;
    if (j)
      try {
        if (await j.load(ctx)) {
          this.j = j;
          ctx.services.lensJoin = j;
        }
      } catch (e) {
        console.warn('lens-fx: liquid join off', e);
        j.ready = false;
      }
    if (sea?.fx) {
      await loadEdit();
      try {
        prime(sea, true);
      } catch (e) {
        console.warn('lens-fx: savings report skipped', e);
      }
    }
  }
  resize(w, h) {
    this.sea?.fx?.rl.targets?.(w, h);
  }
  drawVolume(enc, fr, eng) {
    const f = this.sea?.fx;
    if (this.j && f.late && f.roll && !this.sea.hidden && fr === eng.currentFrame) f.rl.draw(enc, eng);
  }
}
export function fxStep(sea, enc) {
  const f = sea.fx,
    j = f.join;
  if (f.run) {
    f.tr.stepped = false;
    f.tr.domOver = j?.on > 0 ? j.dom : null;
    f.tr.step(enc, f.t, f.set, f.focus, f.K);
    if (j?.on > 0 && !f.tr.stepped && j.nowT !== j.t) j.step(enc, {});
  } else if (j?.on > 0) j.step(enc, {});
}
export function fxFrame(sea, fr, t) {
  const eng = sea.ctx.engine,
    live = fr === eng.currentFrame,
    K = { ...FX_LOOK };
  for (const k in K) if (sea.look[k] !== undefined) K[k] = sea.look[k];
  for (const [k, n] of Object.entries(FX_OFF)) if (eng.off?.has(n) || eng.off?.has('fx')) K[k] = 0;
  const d = sea.fx.data;
  const jsup = sea.fx.join ? sea.fx.join.frame(fr, t, K, live) : null;
  const n = fillTable(
    d,
    t,
    K,
    live,
    fr.shot?.id,
    live ? (jsup ? [...jsup, ...sea.fx.sup.filter((p) => !jsup.replaces(p))] : joined(sea, fr, t, K)) : sea.fx.sup,
  );
  d.set(
    [
      K.fxFoam,
      K.fxWater,
      K.fxCover,
      K.fxWhite,
      K.fxDark,
      K.fxGlow,
      K.fxGloss,
      K.fxStreak,
      K.fxScale,
      K.fxRelief,
      K.fxReact,
      K.fxDebug,
      K.fxHostFoam,
      K.fxPlume,
      K.fxChop,
      K.fxSoft,
    ],
    LOOK_I * 4,
  );
  const f = sea.fx,
    set = setAt(t, fr.shot?.id),
    D = jsup ? f.join.dom : DOMAINS[set];
  const on = live && K.fxFoam > 0;
  d.set(
    [
      D[0],
      D[1],
      D[2],
      on ? 1 : 0,
      K.trGain,
      K.fxVolume,
      K.fxLight,
      K.trUnder,
      K.rlGain * K.fxVolume,
      K.rlSize,
      K.rlWhite,
      K.rlSpray * K.fxSpray,
      K.rlShade,
      K.rlReach,
      K.rlRelief,
      live ? K.fxLayer : 0,
    ],
    LOOK_I * 4 + 16,
  );
  {
    const u9 = set === 'pier' && live ? Math.min(1, Math.max(0, (t - 3.0) / 0.8)) : 0,
      e9 = u9 * u9 * (3 - 2 * u9) * Math.min(1, Math.max(0, K.fxEase));
    d[LOOK_I * 4 + 2] *= 1 - 0.15 * e9;
    d[LOOK_I * 4 + 24] *= 1 - 0.25 * e9;
    d.set([Math.min(2, Math.max(0, K.fxMute)) * (set === 'pier' ? 1.3 : 1), e9, 0, 0], M_I * 4);
  }
  f.rl.count = n;
  if (live) {
    f.rl.lean = d[X_I * 4 + 1] > 0.5;
    const r = jsup && f.join.src.rect;
    if (r && set === 'crag') {
      d[X_I * 4 + 6] = K.fxFit * Math.min(1, f.join.on);
      d.set(r, X_I * 4 + 8);
    }
    thinDrift(sea, d[X_I * 4 + 5]);
    keepSplit(sea, f.rl.lean && set === 'crag');
    noteSet(t, set);
    if (!f.primed) {
      try {
        prime(sea, true);
      } catch (e) {
        f.primed = true;
        console.warn('lens-fx: savings report skipped', e);
      }
    } else if (f.savings && !f.savings.keepSplit.active && f.split) prime(sea, false);
  }
  f.roll = live && (n > 0 || (jsup && f.join.count > 0)) && K.fxVolume > 0 && K.fxBreak > 0;
  const St = SETTLE[set],
    si = ST_I * 4;
  if (f.roll && St && d[si] > 0 && d[si + 3] <= 0 && !(jsup && f.join.count > 0)) {
    const x = t - d[si + 1],
      since = x - 24 * Math.floor((x + 12) / 24);
    if (since > St.span + St.stag + 0.6) f.roll = false;
  }
  if (live && f.join) f.late = !!jsup && !!f.join.src.late;
  if (live) f.tr.supKey = f.supKey || '';
  if (live) {
    Object.assign(f, { run: on, t, set, focus: sea.fOn(fr), K });
    if (!on) f.tr.last = null;
  } else f.run = false;
  if (live) {
    const vol = sea.ctx.services?.volume;
    const fk = vol?.farSea ? Math.min(1, Math.max(0, K.fxFarSea || 0)) : 0;
    if (vol?.farSea) vol.farSea.set([fk, FARSEA.cap, FARSEA.dim, FARSEA.detail]);
    d[FS_I * 4] = fk;
  } else d[FS_I * 4] = 0;
  sea.dev.queue.writeBuffer(sea.fx.buf, 0, d);
}

function keepSplit(sea, on) {
  const f = sea.fx;
  if (!f.split) {
    if (!on) return;
    const cur = sea.drawWater,
      seam = cur?.__reach || sea.ctx.engine.modules?.find((q) => q.constructor?.id === 'reach.seam' && q.origDraw),
      off = sea.ctx.engine.off;
    if (!seam || !seam.split || !sea.speedWrap?.handles?.cull || !off) return;
    f.split = { on: false };
    const w = function (p, fr) {
      if (!f.split.on || !(seam.on > 0) || off.has('speed-ocean-cull')) return cur.call(this, p, fr);
      if (
        sea.speedWrap?.handles?.seam?.seams?.some((q) => q.m === seam && q.X) &&
        !off.has('speed-sea') &&
        !off.has('speed-sea-seam-split')
      )
        return cur.call(this, p, fr);
      off.add('speed-ocean-cull');
      try {
        return cur.call(this, p, fr);
      } finally {
        off.delete('speed-ocean-cull');
      }
    };
    w.__reach = seam;
    sea.drawWater = w;
  }
  f.split.on = on;
}

function thinDrift(sea, k) {
  const f = sea.fx;
  if (!f.drift) {
    if (!(k > 0)) return;
    const m = sea.ctx.engine.modules.find((q) => q.constructor.id === 'drift');
    if (!m?.ebg || !sea.emitLay || !sea.u || !sea.wv) return;
    const vol = sea.ctx.services?.volume;
    if (!vol?.integrated) return;
    const buf = sea.own(uniformBuffer(sea.dev, sea.u.byteLength));
    const bg = bindGroup(sea.dev, sea.emitLay, [buf, ...sea.emitRes.slice(1), vol.integrated, sea.wv]);
    const orig = m.drawVolume,
      u = new Float32Array(sea.u.length);
    f.drift = { k: 0 };
    m.drawVolume = function (enc, fr, eng) {
      const kk = f.drift.k;
      if (!(kk > 0) || !(sea.u[60] > 0)) return orig.call(this, enc, fr, eng);
      u.set(sea.u);
      u[61] += 0.3 * kk;
      u[77] *= 1 - 0.5 * Math.min(1, kk);
      sea.dev.queue.writeBuffer(buf, 0, u);
      const keep = this.ebg;
      this.ebg = bg;
      try {
        return orig.call(this, enc, fr, eng);
      } finally {
        this.ebg = keep;
      }
    };
  }
  f.drift.k = k;
}

function prime(sea, log) {
  const f = sea.fx,
    eng = sea.ctx.engine,
    L = sea.look || {},
    off = (k, n) => (L[k] ?? 1) <= 0 || !!eng.off?.has(n) || !!eng.off?.has('fx');
  f.primed = true;
  const leanOn = !off('fxLean', 'fx-lean') && (L.fxLean ?? 1) > 0.5,
    thinOn = !off('fxThin', 'fx-thin');
  const shots = Object.keys(LEAN9).filter((k) => LEAN9[k] * (L.fxLean ?? 1) > 0.5);
  const sp = f.split?.on,
    dk = f.drift?.k;
  if (leanOn && LEAN9.crag) {
    keepSplit(sea, true);
    if (f.split) f.split.on = !!sp;
  }
  if (thinOn) {
    thinDrift(sea, 1);
    if (f.drift) f.drift.k = dk || 0;
  }
  f.rl.sizes = !leanOn || !shots.length ? [1] : shots.length < Object.keys(LEAN9).length ? [1, 2] : [2];
  f.rl.targets?.(eng.width, eng.height, f.rl.dv || (leanOn ? 2 : 1));
  const seam = sea.drawWater?.__reach || eng.modules?.find((q) => q.constructor?.id === 'reach.seam' && q.origDraw);
  const why = !leanOn
    ? 'fxLean off'
    : !sea.speedWrap?.handles?.cull
      ? 'no mesh culling installed'
      : !seam
        ? 'no reach seam'
        : !seam.split
          ? 'seam has no split'
          : '';
  const st = (f.join?.ready && f.join.strikes) || [];
  const th = st.filter((S) => S.src.thin > 1 && !S.src.layerOnly),
    ro = st.filter((S) => S.src.outerRoll < 1),
    se = st.filter((S) => S.D?.O?.seen > 0);
  const info = {
    lean: {
      active: leanOn && shots.length > 0,
      shots: leanOn ? shots : [],
      note: leanOn ? shots.join(', ') + ': a third of the tracers, lighter rollers and shading' : 'fxLean off',
    },
    keepSplit: {
      active: !!f.split && leanOn,
      note:
        f.split && leanOn
          ? sea.speedWrap?.handles?.seam
            ? 'crag; yields to speed-sea seam-split'
            : 'crag'
          : why || 'unavailable',
    },
    thinDrift: {
      active: !!f.drift && thinOn,
      note: f.drift && thinOn ? 'crag' : thinOn ? 'host parcels not found' : 'fxThin off',
    },
    joinThin: {
      active: th.length > 0,
      note: th.length
        ? th.map((S) => `${S.src.shot} ${S.np0 ?? S.np} tracers`).join(', ')
        : st.length
          ? 'no thinned strike'
          : 'no join',
    },
    joinOuterRoll: { active: ro.length > 0, note: ro.map((S) => `${S.src.shot} ${S.src.outerRoll}`).join(', ') },
    joinSeen: { active: se.length > 0, note: se.map((S) => S.src.shot).join(', ') },
    quadTracers: { active: true, note: 'all shots' },
    sharedPasses: { active: !!f.tr.guest, note: f.tr.guest ? 'join shares the tracer passes' : 'no join' },
  };
  if (log) report(sea, info);
  else f.savings = info;
  return info;
}

const nextBind = (code, g, b) =>
  Math.max(b, ...[...code.matchAll(new RegExp(`@group\\(${g}\\)\\s*@binding\\((\\d+)\\)`, 'g'))].map((m) => +m[1] + 1));

function joined(sea, fr, t, K) {
  const f = sea.fx,
    S = sea.ctx.services || {},
    eng = sea.ctx.engine;
  if (!(K.fxJoin > 0)) return f.sup;
  let a = null;
  const r = S.seam?.present && S.seam.meta?.rect;
  if (r) {
    const w = S.seam.active(fr);
    if (w > 0)
      a = {
        x: (r[0] + r[2]) / 2,
        z: (r[1] + r[3]) / 2,
        hx: (r[2] - r[0]) / 2,
        hz: (r[3] - r[1]) / 2,
        feather: 20,
        w: w * K.fxJoin,
      };
  }
  const q = sea.lqs,
    B = q?.B;
  if (
    B?.box &&
    B.FR?.toW &&
    q.look?.on > 0 &&
    !eng.hidden?.has('liquid.sea') &&
    !eng.off?.has('liquid.sea') &&
    !eng.off?.has('liquid')
  ) {
    const w = q.weight(q.since(t)),
      b = B.box,
      c = B.FR.toW((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
    if (w > 0)
      a = {
        x: c[0],
        z: c[1],
        hx: (b[2] - b[0]) / 2,
        hz: (b[3] - b[1]) / 2,
        angle: Math.atan2(B.FR.f[1], B.FR.f[0]),
        feather: 20,
        w: w * K.fxJoin,
      };
  }
  return a ? [a, ...f.sup] : f.sup;
}

export function fxField(code) {
  code = fxBind(0, nextBind(code, 0, 8)) + SWELL_WGSL + code;
  code = rep(
    code,
    '  let share = 1.0 - mix(0.35, 0.6, fOn) * gd.env;',
    `  let fxK = fxKeep(p, sh.x); let fxF = fxFlank(p, sh.x);
  if (fxF < 1.0) { gd.h *= fxF; gd.s *= fxF; gd.vy *= fxF; gd.env *= fxF; gd.face *= fxF; gd.lip *= fxF; gd.back *= fxF; gd.k *= fxF; gd.rush *= fxF; }
  var fxRun = vec4f(0.0); var fxRunG = vec4f(0.0);
  if (fOn > 0.0 && l < 2 && ${XK()}.z > 0.0) {
    fxRun = fxRunAt(p, t);
    fxRunG = fxRunBody(fxRun);
    gd.h *= fxRunG.x; gd.s *= fxRunG.x; gd.vy *= fxRunG.x; gd.env *= mix(1.0, fxRunG.x, 0.7);
    gd.k *= fxRunG.w; gd.rush *= mix(1.0, fxRunG.w, 0.6);
  }
  let share = 1.0 - mix(0.35, 0.6, fOn) * gd.env;`,
  );
  code = rep(
    code,
    '  let gpost = 0.7 * fOn;',
    `  d *= fxK; v *= fxK; sl *= fxK; jac *= fxK;
  let gpost = 0.7 * fOn;`,
  );
  code = rep(
    code,
    'let mk = 1.0 - smoothstep(18.0, 55.0, length(p - vec2f(-28.0, 48.0)));',
    'let mk = (1.0 - smoothstep(18.0, 55.0, length(p - vec2f(-28.0, 48.0)))) * fxF;',
  );
  code = rep(code, '    cy0 = cycleAt(p, t, sh.x);', '    cy0 = cycleAt(p, t, sh.x); cy0.h *= fxF; cy0.cap *= fxF;');
  code = rep(
    code,
    '      let hx = cycLift(cycleAt(p + vec2f(e, 0.0), t, sh.x), y, n); let hz = cycLift(cycleAt(p + vec2f(0.0, e), t, sh.x), y, n);',
    '      var cx8 = cycleAt(p + vec2f(e, 0.0), t, sh.x); var cz8 = cycleAt(p + vec2f(0.0, e), t, sh.x); cx8.h *= fxF; cz8.h *= fxF;\n      let hx = cycLift(cx8, y, n); let hz = cycLift(cz8, y, n);',
  );
  code = rep(
    code,
    '  // right at the masonry the crest tops out just over the parapet',
    `  var FX: FxW; var FF = vec4f(0.0);
  if (fxT[0].y > 0.0 && l < 3) {
    if (l < 2) { FX = fxSea(p, sh.x, true); }
    FF = fxFar(p, t, sh.x) * (1.0 - smoothstep(10.0, 30.0, sp));
    if (fxRun.w > 0.0) {
      let B0 = fxRunLift(fxRun, fxRunG, 0.0); let B1 = fxRunLift(fxRun, fxRunG, 1.5);
      FX.h += B0.x; FX.s += WIND * (B1.x - B0.x) / 1.5; FX.lean += WIND * B0.y;
      FX.roll = max(FX.roll, B0.z); FX.wake = max(FX.wake, B0.w);
    }
    if (${XK(1)}.z > 0.0 && l < 2) { FX.h += fxFitH(p, t, gd.h); }
    y += FX.h + FF.x;
    d += vec3f(FX.lean.x, 0.0, FX.lean.y);
  }
  // right at the masonry the crest tops out just over the parapet`,
  );
  code = rep(code, '  s += cys;', '  s += cys + FX.s + WIND * FF.y;');
  const stA = /  textureStore\(oA, g\.xy, l, vec4f\(([^;]*?), y, ([^;]*?), max\(fresh, resid \* 0\.8\)\)\);/.exec(code);
  code = rep(
    code,
    stA ? stA[0] : '  textureStore(oA, g.xy, l, vec4f(d.x * hold, y, d.z * hold, max(fresh, resid * 0.8)));',
    `  if (fxT[0].y > 0.0) {
    let calmF = mix(fxK * fxK, 1.0, 1.0 - smoothstep(6.0, 25.0, sh.x));
    fresh = max(fresh * calmF, FF.z); resid = max(max(resid * calmF, FF.z), FF.w); plume = max(plume * calmF, FF.w * 0.8);
  }
  textureStore(oA, g.xy, l, vec4f(${stA ? stA[1] : 'd.x * hold'}, y, ${stA ? stA[2] : 'd.z * hold'}, max(max(fresh, resid * 0.8), max(FX.roll, FX.wake * 0.8))));`,
  );
  const lqB = 'textureStore(oB, g.xy, l, vec4f(s, J, (d.y + gd.h * gpost * 0.7 + cyh * 0.6) * lqKeep';
  if (code.includes(lqB))
    code = rep(
      code,
      lqB,
      'textureStore(oB, g.xy, l, vec4f(s, J, (d.y + gd.h * gpost * 0.7 + cyh * 0.6 + FX.h + FF.x) * lqKeep',
    );
  else
    code = rep(
      code,
      'textureStore(oB, g.xy, l, vec4f(s, J, d.y + gd.h * gpost * 0.7 + cyh * 0.6));',
      'textureStore(oB, g.xy, l, vec4f(s, J, d.y + gd.h * gpost * 0.7 + cyh * 0.6 + FX.h + FF.x));',
    );
  return code;
}

export function fxSurface(code) {
  const c = fxSurface0(code);
  return LIQUID ? jSurface(c, nextBind(c, 2, 10)) : c;
}
function fxSurface0(code) {
  const b0 = nextBind(code, 2, 10),
    lq = code.includes('var lq: LqsS;');
  code =
    fxBind(2, b0) +
    `@group(2) @binding(${b0 + 1}) var fxTex: texture_2d<f32>;\n@group(2) @binding(${b0 + 2}) var fxSmp: sampler;\n@group(2) @binding(${b0 + 3}) var fxMap: texture_2d<f32>;\n@group(2) @binding(${b0 + 4}) var fxMap2: texture_2d<f32>;\n` +
    SWELL_WGSL +
    STRIKE_WGSL +
    MAP_FN +
    code;
  code = rep(code, '  if (sp < 8.0) {', `  if (sp < 8.0 && fxInMap(p) > 0.0) { d.y += fxHeap(p); }\n  if (sp < 8.0) {`);
  code = rep(
    code,
    '      d.y += hh; d.x += WIND.x * hh * 0.6; d.z += WIND.y * hh * 0.6;',
    '      let hk8 = hh * mix(1.0, 0.3, saturate((1.0 - fxKeep(p, 100.0)) * 1.8)); d.y += hk8; d.x += WIND.x * hk8 * 0.6; d.z += WIND.y * hk8 * 0.6;',
  );
  code = rep(code, '  @location(6) gd: vec4f,', VS_DECL + '  @location(6) gd: vec4f,');
  const gA = 'G.rush * 1.5)); }\n';
  if (lq && code.includes(gA)) {
    const e = code.indexOf('  return o;', code.indexOf(gA));
    code = code.slice(0, e) + VS_BODY + code.slice(e);
  } else code = rep(code, 'G.rush * 1.5)); }\n  return o;', 'G.rush * 1.5)); }\n' + VS_BODY + '  return o;');
  code = rep(code, '@fragment fn fs(i: VO) -> SceneOut {', SHADE_FN + '@fragment fn fs(i: VO) -> SceneOut {');
  for (const [a, b] of WATER_EDITS) code = rep(code, a, b);
  const a = code.indexOf('  // ---- foam amount'),
    b = code.indexOf('  // ---- water body');
  if (a < 0 || b < 0) {
    console.warn('lens-fx: foam block missing');
    return code;
  }
  let host = code.slice(a, b);
  const outs = [
    ['let spread =', 'spread ='],
    ['let patchW =', 'patchW ='],
    ['let cap =', 'cap ='],
    ['var rest =', 'rest ='],
    ['var coast = 0.0; var lip = 0.0;', ''],
    ['var Fm =', 'Fm ='],
    ['var thick =', 'thick ='],
    ['var evBr = 0.0; var evKeep = 1.0;', 'var evKeep = 1.0;'],
    ['var alpha = 0.0; var rel = 1.0; var fh = 0.0; var fmot = 0.0; var fcore = 0.0;', ''],
    ['var evChop = 0.0;', ''],
  ];
  for (const [x, y] of outs) host = rep(host, x, y);
  const pre = `  let wdx = dpdx(i.w); let wdy = dpdy(i.w);
  let farK = smoothstep(0.7, 4.0, foot);
  let nearS = 1.0 - smoothstep(4.0, view.k[9].x, sd);
  let anisoK = smoothstep(2.0, 10.0, fmax / fmin) * smoothstep(0.03, 0.3, fmax);
`;
  host = rep(host, '  let wdx = dpdx(i.w); let wdy = dpdy(i.w);\n', '');
  host = rep(host, '  let farK = smoothstep(0.7, 4.0, foot);\n', '');
  host = rep(host, '  let nearS = 1.0 - smoothstep(4.0, view.k[9].x, sd);\n', '');
  host = rep(host, '  let anisoK = smoothstep(2.0, 10.0, fmax / fmin) * smoothstep(0.03, 0.3, fmax);\n', '');
  const decl = `  var spread = 0.0; /**/ var patchW = vec4f(0.0); var cap = 0.0; var rest = 0.0; var coast = 0.0; var lip = 0.0; var Fm = 0.0; var thick = 0.0; var evBr = 0.0;
  var alpha = 0.0; var rel = 1.0; var fh = 0.0; var fmot = 0.0; var fcore = 0.0; var evChop = 0.0;
  var fxFresh = 0.0; var fxPlume = i.fx1.x; 
`;
  host = host.replace(
    /let q = (windF\(q0b\(p[^;]*?\+ unfold, t\)\) - vec2f\(i\.info\.x \* 0\.3, 0\.0\));/,
    (m, e) => `let q = select(${e}, windF(q0b(p, t)), fxOn);`,
  );
  const hand = lq ? ' * (1.0 - saturate(max(lq.core, max(lq.fresh, lq.old) * 2.0)))' : '';
  let hoist = '';
  if (lq) {
    const rest_ = code.slice(b);
    host = host.replace(/^  ((?:var lq\w+(?::\s*[\w<>]+)?\s*=[^;]*;\s*)+)$/gm, (m) =>
      m.replace(/var (lq\w+)((?::\s*[\w<>]+)?)\s*=([^;]*);/g, (d, v, ty, val) => {
        hoist += `  ${d}\n`;
        return `${v} =${val};`;
      }),
    );
    host = host.replace(/var (lq\w+)((?::\s*[\w<>]+)?)\s*=([^;]*);/g, (d, v, ty, val) => {
      if (!new RegExp(`\\b${v}\\b`).test(rest_)) return d;
      hoist += `  ${d}\n`;
      return `${v} =${val};`;
    });
  }
  return (
    code.slice(0, a) +
    pre +
    decl +
    hoist +
    `  let fxOn = fxT[${LOOK_I}].x > 0.0;
  let fxMix = select(0.0, fxInMap(p) * smoothstep(5.0, 16.0, sd) * i.fx2.y${hand}, fxOn);
  if (fxMix < 0.999) {
` +
    host +
    `  }
  if (fxMix > 0.0) {
    let hCo = coast; coast = 0.0; lip = 0.0;
    let hA = alpha; let hT = thick; let hR = rel; let hC = cap; let hRe = rest; let hF = Fm; let hCore = fcore; let hH = fh; let hM = fmot; let hSp = spread; let hP = patchW;
    fcore = 0.0;
    ${FOAM_BODY}
    alpha = mix(hA, alpha, fxMix); thick = mix(hT, thick, fxMix); rel = mix(hR, rel, fxMix); cap = mix(hC, cap, fxMix); rest = mix(hRe, rest, fxMix); Fm = mix(hF, Fm, fxMix);
    fcore = mix(hCore, fcore, fxMix); fh = mix(hH, fh, fxMix); fmot = mix(hM, fmot, fxMix); spread = mix(hSp, spread, fxMix); patchW = mix(hP, patchW, fxMix); coast = mix(hCo, coast, fxMix);
  }
` +
    code.slice(b)
  );
}
