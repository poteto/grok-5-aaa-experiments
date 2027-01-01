import { calmClock } from '../wokfire/setup.js';
import { makeFrame, drawBase, knobTable, pass, sstep } from './core.js';
import { makeComp, COMP } from './comp.js';
import { makeGuide } from './guide.js';
import { noiseTex, wispTex } from './noise.js';
import { makeFlame, FLAME } from './flame.js';

const BASE0 = { calmCore: 0, tailK: 0, emK: 1, peakK: 1, fBody: 0, fLate: 1 };

const TUNED = {
  spreadK: 0.55,
  cutW: 0.14,
  tipK: 0.45,
  tipH: 0.62,
  thr: 0.11,
  fringe: 0.08,
  thick: 0.26,
  toe: 0.45,
  toeG: 1.6,
  cov: 0.85,
  cov0: 0.1,
  covK: 0.9,
  covM: 0.6,
  hotC: 0.5,
  glow: 0,
  veil: 0.3,
  radial: 0.7,
  core: 1.4,
  norm: 0.4,
  up: 0.4,
  lowK: 0.28,
  lowCov: 0.5,
  mode2: 1,
  x2: -0.97,
  slope: 0.8,
  k2Cr: 0,
  xfer0: 0.15,
  xfer1: 0.55,
  brk: 0.6,
  brkD: 1.2,
  die0: 0.05,
  die1: 0.5,
  keepV: 0.8,
  smoothL: 0.2,
  lateC: 0.4,
  wide: 0.2,
  feather: 0,
  ragE: 0.6,
  rimT: 0.4,
  rimC: 1,
  halo2: 0,
  ragL: 0.8,
  hyb: 1,
  win: [-0.18, 0.04, 0.14, 0.32],
  lick: 0.2,
  lick2: 0.5,
  lick3: 0.3,
  lbreak: 0.8,
  ragI: 1,
  turb: 0.9,
  k2E: 0,
  mixK: 1,
  k2Cov: 1.0,
  bgc: 0.04,
  gate0: 0.15,
  gate1: 1.15,
  k2Sat: 1.2,
  k2Bl: 0.3,
  k2S: 35,
  k2C: 0.8,
  k2HotC: 0.3,
  see: 1,
  occ: 0.8,
  occ0: 0.15,
  occ1: 0.6,
  btex: 0.5,
  taper: 0.3,
  heartK: 0.6,
  heartY: 0.35,
  cutN: 0.09,
  tailH: 1.15,
  farE: 0.05,
  farW: 0.15,
  fadeE: 2.0,
  fadeA: 3,
  k2Core: 0.2,
  relax: 0.6,
  relaxR: 0.5,
  st2: 1.4,
  turbY: 1.0,
  veins: 0.3,
  streak: 0.6,
  tsc: 1.6,
  bowl: 1,
  bowlR: 0.8,
  bowlK: 0.7,
  bowlW: 0.1,
  near: 0.5,
  nearH: 0.25,
  pan: 0.4,
  panH: 0.1,
  panC: 0.6,
  ft: 0.8,
  ftE: 0.5,
  ftR: 0.6,
  vRel: 0.6,
  ftF: 0.75,
  ftY: 0.55,
  k2Clar: 0.35,
  bowlH: 0.45,
  lobe: 0.7,
  bend: 0.022,
  bendH: 0.015,
  grad: 0.5,
  grad0: 0.3,
  gradS: 0.25,
  near2R: 50,
  gradC: 0.4,
  blur: 0.45,
  oHeat: 0.5,
  oGap: 0.3,
  oGapW: 0.2,
  oRich: 0.3,
  hrt0: 0.6,
  hrt1: 1.3,
  hrtC: 0.2,
  hrtG: 0,
  k2Late: -0.35,
  root: 1.15,
  rootR: 0.6,
  rootH: 0.5,
  rootE: 1.1,
  rootB: -0.03,
  inK: 1,
  inR: 0.95,
  inY: 0.38,
  inW: 0.42,
  inG: 110,
  inM: 0.52,
  inC: 0.4,
  inWh: 0.06,
  inS: 0.3,
  k2Hot: 0.4,
  inN: 0.06,
  inD: 0.35,
};

export async function make({ d, S, K, fire, base, opts = {} }) {
  opts = { ...TUNED, ...opts };
  const t0 = performance.now();
  const KT = knobTable({ ...FLAME, ...COMP });
  const g = (K.__fxGuide2 ||= await makeGuide(d, fire));
  const tg = performance.now() - t0;
  const nz = noiseTex(d);
  nz.w = wispTex(d);
  const fr = makeFrame(d, fire, S),
    lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const [comp, fl] = await Promise.all([
    makeComp(d, KT, opts, { ...(base.look || {}) }),
    makeFlame(d, g, KT, nz, lin, opts.build || {}),
  ]);
  const M_ = fire.meta;
  let e0 = Math.round(g.tp * M_.fps);
  while (e0 < M_.nF - 1 && M_.power[e0] > 0.9) e0++;
  let e1 = e0;
  while (e1 < M_.nF - 1 && M_.power[e1] > 0.03) e1++;
  e1 = Math.max(e1, e0 + 3);
  const decay = (t) => {
    const x = Math.min(1, Math.max(0, (t * M_.fps - e0) / (e1 - e0)));
    return x * x * (3 - 2 * x);
  };
  let pk = 0;
  for (let i = 0; i < M_.nF; i++) if (M_.power[i] > M_.power[pk]) pk = i;
  const tPk = pk / M_.fps;
  const win = (w, t) => (w ? sstep(w[0], w[1], t - tPk) * (1 - sstep(w[2], w[3], t - tPk)) : 1);
  let bdiv = 2;
  const hybrid = (e, F, draw0, o) => {
    if (!fl.active(F.t)) return draw0(e, F);
    const L = base.look,
      str = Math.min(1, o.strength),
      w = win(o.win, F.t) * str,
      wb = win(o.bwin || o.win, F.t) * str;
    const hide = {};
    if (o.trim && wb > 0.001)
      for (const k in o.trim) {
        const v0 = L[k] ?? BASE0[k];
        if (typeof v0 === 'number') hide[k] = v0 + (o.trim[k] - v0) * wb;
      }
    if (o.bk !== undefined && w > 0.001) {
      const k = 1 - (1 - o.bk) * w;
      hide.fGain = (hide.fGain ?? L.fGain ?? 1) * k;
      hide.kappa = (hide.kappa ?? L.kappa ?? 20) * k;
    }
    const B_ = M_.burner,
      span = 2 * Math.hypot(F.eye[0] - B_.x, F.eye[1] - B_.top, F.eye[2] - B_.z) * F.tanHalf,
      far = o.far ?? sstep(o.far0 ?? 0.95, o.far1 ?? 1.4, span);
    const mine = (o.fadeE ? Math.min(1, w * (o.fadeA ?? 3)) : w) * (o.mixK ?? 1) * (1 + (o.farK || 0) * far);
    if (mine <= 0.002 || o.none) return drawBase(base, draw0, e, F, hide);
    const cheap = o.cheap;
    bdiv = L.liveDiv || (L.cheap ? 4 : 2);
    const dv = cheap ? Math.max(o.div, 4) : (far > 0.5 && o.divF) || o.div;
    const T = comp.size(F.w, F.h, dv, 3);
    const go = (bv) => {
      fr.fill(F, [], [dv, 3, F.h / 720 / dv, Math.min(mine, 1)]);
      KT.fill(o, fr.K);
      fr.X.set([
        1,
        0,
        (L.fGain ?? 1.08) / 1.08,
        0,
        0,
        1,
        1,
        0,
        decay(F.t),
        (o.stepK || 1) * (cheap ? 1.5 : 1),
        far,
        w,
        bv ? 1 : 0,
        bdiv,
        0,
        0,
      ]);
      const u = fr.send();
      fl.prep(e, u);
      const ps = pass(e, [T.A.v, T.V.v]);
      fl.draw(ps, u, F);
      ps.end();
      comp.end(e, u, F, true, o.maxb, bv);
    };
    if (o.see) {
      let bv = null,
        done = false;
      const own = Object.prototype.hasOwnProperty.call(e, 'beginRenderPass'),
        b0 = e.beginRenderPass;
      e.beginRenderPass = function (q) {
        const a = q && q.colorAttachments && q.colorAttachments[0];
        if (a && a.view !== F.color && a.loadOp === 'clear') bv = a.view;
        else if (a && a.view === F.color && o.below && bv && !done) {
          done = true;
          go(bv);
        }
        return b0.call(e, q);
      };
      try {
        drawBase(base, draw0, e, F, hide);
      } finally {
        if (own) e.beginRenderPass = b0;
        else delete e.beginRenderPass;
      }
      if (!done) go(bv);
      return;
    }
    if (o.below) {
      go(null);
      drawBase(base, draw0, e, F, hide);
    } else {
      drawBase(base, draw0, e, F, hide);
      go(null);
    }
  };
  const api = {
    o: { div: 2, strength: 1, ...opts },
    info: `guide ${tg.toFixed(0)}ms total ${(performance.now() - t0).toFixed(0)}ms`,
    set(o) {
      api.o = o;
      comp.setLut(o);
    },
    async meter() {
      const b = d.createBuffer({ size: 16, usage: 9 });
      const e = d.createCommandEncoder();
      e.copyBufferToBuffer(comp.SB, 0, b, 0, 16);
      d.queue.submit([e.finish()]);
      await b.mapAsync(1);
      return Array.from(new Float32Array(b.getMappedRange()));
    },
    draw(e, F, draw0) {
      const o = api.o;
      if (!(o.strength > 0) || calmClock(F.t) !== null) return draw0(e, F);
      if (o.hyb) return hybrid(e, F, draw0, o);
      const on = fl.active(F.t);
      if (!on) return draw0(e, F);
      const L = base.look,
        fg = (L.fGain ?? 1.08) / 1.08;
      const dk = decay(F.t),
        str = Math.min(1, o.strength);
      const xfer = o.xfer1 ? sstep(o.xfer0 ?? 0.2, o.xfer1, dk) * (o.xferK ?? 1) : 0;
      const bk = Math.max(o.under0 || 0, xfer, 1 - str);
      let hide;
      if (bk <= 0.001) {
        hide = { fGain: 0, kappa: 0 };
        if (o.skip) Object.assign(hide, { thr: 5, absorb: 0 });
      } else if (bk >= 0.999) hide = {};
      else {
        const tf = L.tailFade ?? 0,
          q = dk * dk;
        hide =
          q > 0.004
            ? { tailFade: (1 - (1 - tf * q) * bk) / q }
            : { fGain: (L.fGain ?? 1) * bk, kappa: (L.kappa ?? 20) * bk };
      }
      Object.assign(hide, o.hide || {});
      if (o.lit) hide.xLit = (L.xLit ?? 1) * o.lit;
      if (o.halo !== undefined) hide.halo = (L.halo ?? 0) * o.halo;
      if (o.bdiv) hide.liveDiv = o.bdiv;
      drawBase(base, draw0, e, F, hide);
      if (o.none) return;
      const mine = str * (1 - xfer * (o.xferOut ?? 1)) * (o.mixK ?? 1);
      if (mine <= 0.002) return;
      const cheap = o.cheap;
      const dv = cheap ? Math.max(o.div, 4) : o.div;
      const T = comp.size(F.w, F.h, dv, 3);
      const B_ = M_.burner,
        span = 2 * Math.hypot(F.eye[0] - B_.x, F.eye[1] - B_.top, F.eye[2] - B_.z) * F.tanHalf,
        far = o.far ?? sstep(o.far0 ?? 0.95, o.far1 ?? 1.4, span);
      fr.fill(F, [], [dv, 3, F.h / 720 / dv, mine]);
      KT.fill(o, fr.K);
      fr.X.set([1, 0, fg, 0, 0, 1, 1, 0, dk, (o.stepK || 1) * (cheap ? 1.5 : 1), far, 1, 0, 0, 0, 0]);
      const u = fr.send();
      fl.prep(e, u);
      const ps = pass(e, [T.A.v, T.V.v]);
      fl.draw(ps, u, F);
      ps.end();
      comp.end(e, u, F, true);
    },
    destroy() {
      fl.destroy();
      comp.destroy();
      nz.t.destroy();
      nz.w.t.destroy();
    },
  };
  return api;
}
