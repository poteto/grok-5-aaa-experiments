import { reserve, attachSkin } from './lod-skin.js';

const SAVE = { hold: 1, reserve: 0 };

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const KNOBS = [
  'budget',
  'close',
  'full',
  'gain',
  'wide',
  'tight',
  'gamma',
  'ref',
  'floor',
  'head',
  'face',
  'ear',
  'tail',
  'leg',
  'body',
  'rim',
  'griz',
  'comp',
  'seg',
  'smooth',
  'smoothMax',
  'hq',
  'fade',
  'mesh',
  'dense1',
  'dense2',
  'tau',
  'tailComp',
  'tailKeep',
  'rimComp',
  'bandSeg',
];
let S = null;

export const live = {
  prepare(P, spec, I) {
    S = null;
    const L = spec?.fx?.foxaux?.lod;
    if (!L || !P?.clusters?.length || !I?.ctx) return;
    const O = L.O,
      ctx = I.ctx,
      dev = ctx.renderer.device;
    const Mhi = Math.max(2, Math.min(P.K, 8)),
      Mx = Mhi <= 5 && Mhi >= 3 ? 2 * Mhi - 1 : Mhi,
      Mw = Math.max(2, Math.min(P.KW, 12));
    const room =
      Math.floor(Math.min(dev.limits.maxStorageBufferBindingSize, dev.limits.maxBufferSize) / 32) -
      60000 * (Mx - Mhi) -
      P.nw * Mw -
      4096 * Mx;
    const opt = ctx.options,
      asked = Math.max(opt.hero?.maxBudget || 0, spec.fx.foxaux.fur?.tune?.['fox.maxBudget'] || 0);
    const cap = Math.max(
      Math.min(P.nc, 180000),
      Math.min(P.nc, Math.max(O.cap, asked), Math.floor(room / Mhi) - 10000),
    );
    try {
      opt.hero = { ...(opt.hero || {}), maxBudget: cap };
    } catch {}
    S = { L, O, P, cap: Math.min(P.nc, Math.max(180000, cap + 10000)), want: cap, skin: null };
    if (O.mesh)
      try {
        S.skin = reserve(P, I);
      } catch (e) {
        console.warn('[foxaux] lod mesh: ' + e);
      }
    delete P.lodMesh;
  },
  code(src, label) {
    if (!S || label !== 'heroFur' || S.O.align === 0 || typeof src !== 'string') return src;
    const a = 'let p = base + (vi >> 1u); let k = (p % M); let st = p - k;';
    if (!src.includes(a)) return src;
    S.aligned = 1;
    return src.replace(
      a,
      'let p = base + (vi >> 1u); let k = select((vi >> 1u) % M, p % M, p < (vi >> 1u)); let st = p - k;',
    );
  },
  attach(I) {
    if (!S) return;
    const { P, O } = S,
      H = I.hero,
      prm = H.params,
      r = I.ctx.renderer,
      mod = I.mod,
      B = I.spec.bones,
      dev = r.device;
    const K = { on: 1, scale: 1, near: -1, force: -9 };
    const so = I.ctx.options || {},
      tn = so.tune || {},
      sv = !(so.spsave === false || so.spsave === 0 || (tn['spsave.on'] !== undefined && !(+tn['spsave.on'] > 0)));
    const SV = {
      on: sv ? 1 : 0,
      hold: +(tn['spsave.hold'] ?? SAVE.hold),
      reserve: +(tn['spsave.reserve'] ?? SAVE.reserve),
    };
    (I.world.tunables ||= {}).spsave = SV;
    for (const k of KNOBS) K[k] = O[k] ?? 0;
    K.tailComp ||= K.comp;
    K.rimComp ||= K.comp;
    K.bandSeg ||= 9;
    K.close = Math.min(K.close, S.cap);
    K.budget = Math.min(K.budget, K.close);
    const stats = { strands: 0, generated: P.nc, ppm: 0, near: 0, segs: 0, smooth: 0 };
    const C = P.clusters.map((c) => {
      const nm = B[c.bone]?.name || '';
      const part = c.ear
        ? 'ear'
        : c.face
          ? 'face'
          : c.head
            ? 'head'
            : /^tail/.test(nm) || c.lodZone === 3
              ? 'tail'
              : c.lodZone === 4 || (c.lodZone !== 2 && /_(rad|mc|tib|mt|toe)/.test(nm))
                ? 'leg'
                : 'body';
      const d = c.lod || [0, 0, 1, 0, 0, c.len * 0.06, c.len * 0.03, c.len * 0.01];
      return {
        c,
        w0: c.width,
        l0: c.len,
        v0: c.vis,
        area: c.lodArea > 0 ? c.lodArea : c.count * 1.2e-6,
        part,
        d,
        jit: 0.9 + (0.2 * (((c.start * 2654435761) >>> 8) % 1000)) / 1000,
      };
    });
    const byStart = new Map(C.map((q) => [q.c.start, q]));
    let skin = null;
    if (S.skin)
      try {
        skin = attachSkin(S.skin, I, K, stats);
      } catch (e) {
        S.skin.stop?.();
        stats.mesh = 'off';
        console.warn('[foxaux] lod mesh: ' + (e?.stack || e));
      }
    let host = null,
      steered = false,
      boost = 1;
    const restore = () => {
      if (!steered) return;
      for (const q of C) {
        q.c.width = q.w0;
        q.c.len = q.l0;
        q.c.vis = q.v0;
      }
      Object.assign(prm, host);
      steered = false;
    };
    const D = P.dirs,
      com = I.spec.marks?.com || B[0].head,
      steerSeg = P.K === 5;
    const HI = 20,
      SM = 100;
    function steer(f) {
      boost = 1;
      if (!host)
        host = {
          maxBudget: prm.maxBudget,
          minFrac: prm.minFrac,
          comp: prm.comp,
          hiPx: prm.hiPx,
          smoothPx: prm.smoothPx,
        };
      if (!(K.on > 0)) {
        restore();
        return;
      }
      if (!(f?.viewProjNJ && f.cam?.fovY > 0)) return;
      steered = true;
      prm.maxBudget = S.cap;
      prm.minFrac = 0;
      prm.comp = K.comp;
      if (steerSeg) {
        prm.hiPx = HI;
        prm.smoothPx = SM;
      }
      const vp = f.viewProjNJ,
        span = 2 * Math.tan(f.cam.fovY / 2),
        pxm = r.height / span,
        m = I.raw(f.time),
        cam = f.cam.position;
      const cx = m[0] * com[0] + m[4] * com[1] + m[8] * com[2] + m[12],
        cy = m[1] * com[0] + m[5] * com[1] + m[9] * com[2] + m[13],
        cz = m[2] * com[0] + m[6] * com[1] + m[10] * com[2] + m[14];
      const zc = Math.max(0.1, vp[3] * cx + vp[7] * cy + vp[11] * cz + vp[15]);
      const near = K.near >= 0 ? cl(K.near) : ss(K.wide, K.tight, span * zc);
      boost = 1 + near * Math.max(0, 972 / r.height - 1);
      const gain = K.scale * K.full * Math.pow(Math.max(K.gain, 0.01), near),
        svOn = SV.on > 0 ? 1 - near : 0,
        rs = svOn > 0 && SV.reserve > 0 ? 0.25 * cl(+SV.reserve, 0, 2.5) * svOn : 0,
        budget = Math.min(S.cap, K.budget * (1 - rs) + (K.close - K.budget * (1 - rs)) * near);
      const tp = prm.targetPx || 0.36,
        ref = K.ref,
        sel = [];
      let total = 0,
        pw = 0,
        whole = 0;
      for (const q of C) {
        const c = q.c,
          o = 16 * c.bone,
          p = c.c,
          rad = c.r + 0.02,
          d = q.d;
        q.nf = 0;
        const x = m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
          y = m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
          z = m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14];
        const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (w < -rad) continue;
        const ex = rad * f.projNJ[0] * 1.3,
          ey = rad * f.projNJ[5] * 1.3;
        const ax = Math.abs(vp[0] * x + vp[4] * y + vp[8] * z + vp[12]),
          ay = Math.abs(vp[1] * x + vp[5] * y + vp[9] * z + vp[13]);
        if (ax - ex > w || ay - ey > w) continue;
        const ppm = pxm / Math.max(w, 0.1);
        let vx = cam[0] - x,
          vy = cam[1] - y,
          vz = cam[2] - z;
        let lx = m[o] * vx + m[o + 1] * vy + m[o + 2] * vz,
          ly = m[o + 4] * vx + m[o + 5] * vy + m[o + 6] * vz,
          lz = m[o + 8] * vx + m[o + 9] * vy + m[o + 10] * vz;
        const ll = Math.hypot(lx, ly, lz) || 1;
        lx /= ll;
        ly /= ll;
        lz /= ll;
        let a = 0,
          ws = 0;
        for (let k = 0; k < 26; k++) {
          const e0 = D[k],
            e = e0[0] * lx + e0[1] * ly + e0[2] * lz;
          if (e > 0.8) {
            const g = (e - 0.8) ** 2;
            a += g * q.v0[k];
            ws += g;
          }
        }
        const keep = cl(0.2 + prm.cull * 1.6 * (a / ws), c.ear || c.face ? 0.5 : 0.2, 1);
        const facing = Math.abs(d[1] * lx + d[2] * ly + d[3] * lz),
          edge = d[4] * (1 - ss(0.1, 0.6, facing)),
          rim = 1 + K.rim * edge;
        q.edge = edge;
        const tail = q.part === 'tail';
        const want =
          gain *
          (K[q.part] ?? 1) *
          rim *
          (tail ? 1 : 1 + K.griz * d[0]) *
          q.area *
          ref *
          ref *
          Math.pow(ppm / ref, K.gamma);
        q.lift = tail && K.tailKeep > keep && prm.cull > 0 && q.v0?.length >= 26;
        q.ppm = ppm;
        q.keep = q.lift ? Math.min(1, K.tailKeep) : keep;
        q.f = cl(want / c.count, K.floor, 1);
        q.in = 0.35 + 0.65 * cl((w + ex - ax) / (2 * ex)) * cl((w + ey - ay) / (2 * ey));
        const n = Math.max(0.02, q.f * q.keep) * c.count;
        total += n * q.in;
        whole += n;
        pw += n * ppm;
        sel.push(q);
      }
      const held = total + (whole - total) * cl(+SV.hold || 0) * svOn;
      const sc = held > budget ? budget / held : 1;
      let all = 0,
        sm = 0;
      for (const q of sel) {
        const c = q.c,
          d = q.d;
        q.F = Math.max(q.f * sc, Math.min(q.f, K.floor));
        q.frac = Math.max(0.02, q.F * q.keep);
        all += q.frac * c.count;
        const e = q.ppm * boost * q.jit,
          tol = K.seg * (1 - 0.4 * near);
        q.M = d[5] * e <= tol ? 3 : d[6] * e <= tol ? 4 : 5;
        if (q.M < 5 && K.bandSeg < 2) {
          const b = (d[8] || 0) * (q.part === 'tail' ? 0.4 : 1),
            px = q.l0 * e;
          if (b > K.bandSeg && px > 6) q.M = 5;
          else if (q.M === 3 && b > 0.4 * K.bandSeg && px > 6) q.M = 4;
        }
        q.bend = d[7] * e;
        if (q.M === 5 && q.bend > K.smooth) sm += q.frac * c.count;
      }
      let thr = K.smooth;
      const smax = Math.min(Math.min(K.smoothMax, 0.08 * budget) + Math.max(0, 56000 - K.smoothMax) * near, 58000);
      if (sm > smax) {
        const L = sel.filter((q) => q.M === 5 && q.bend > thr).sort((a, b) => b.bend - a.bend);
        let acc = 0;
        for (const q of L) {
          acc += q.frac * q.c.count;
          if (acc > smax) {
            thr = q.bend;
            break;
          }
        }
      }
      const over = all > S.cap ? S.cap / all : 1;
      const parts = {};
      for (const q of sel) {
        const c = q.c;
        let lenPx = q.l0 * q.ppm;
        if (steerSeg) {
          if (q.M === 5 && q.bend > thr) q.M = 9;
          if (q.M === 3 && q.F > 0.5) q.M = 4;
          lenPx = q.M === 3 ? 5 : q.M === 4 ? 12 : q.M === 9 ? 200 : 40;
          c.len = lenPx / q.ppm;
        }
        q.hq = q.l0 * q.ppm * boost > K.hq ? 1 : 0;
        let g = cl(lenPx / 10, 0.5, 1);
        if (c.ear) g *= 1.6;
        if (c.head) g *= 1 + (c.face ? 2 : 0.3) * cl((q.ppm - 700) / 500);
        if (q.lift)
          c.vis = (q.v1 ||= new Float32Array(q.v0.length)).fill(
            (q.keep - 0.2) / (1.6 * prm.cull) + (q.keep >= 1 ? 1 : 0),
          );
        else c.vis = q.v0;
        c.width = q.F >= 0.999 ? (10 * tp) / q.ppm : ((q.F / g) * tp) / q.ppm;
        q.nf = Math.min(c.count, Math.max(4, c.count * q.frac * over));
        const pt = (parts[q.part] ||= [0, 0, 0]);
        pt[0] += q.nf;
        pt[1] += c.count;
        pt[2] += q.nf * (q.M - 1);
      }
      let wsum = 0;
      for (const q of sel) wsum += Math.max(0.02, q.f * q.keep) * q.c.count;
      stats.ppm = wsum ? Math.round(pw / wsum) : 0;
      stats.near = +near.toFixed(2);
      for (const k in parts) {
        const v = parts[k];
        parts[k] = [Math.round(v[0]), +(v[0] / v[1]).toFixed(2), +(v[2] / Math.max(1, v[0])).toFixed(1)];
      }
      S.parts = parts;
    }
    function jobs(u, fl, n) {
      let segs = 0,
        cnt = 0,
        sm = 0,
        q = null,
        s0 = 0,
        s1 = 0,
        sc = 1,
        hq = 0;
      for (let j = 0; j < n; j++) {
        const o = 8 * j,
          src = u[o],
          k = u[o + 1];
        if (!k || src >= P.nc) continue;
        const wd = u[o + 3],
          M = wd & 255;
        if (((wd >> 8) & 255) !== P.K) return;
        segs += k * (M - 1);
        cnt += k;
        if (M > P.K) sm += k;
        if (fl[o + 5] === 0) {
          q = byStart.get(src);
          if (!q) continue;
          const c = q.c,
            banded = fl[o + 7] <= c.count + 1;
          const nf = banded ? fl[o + 7] : c.count;
          let raw = banded ? fl[o + 4] * 0.875 : fl[o + 4];
          if (raw > 1 && K.comp > 0) {
            const ex = q.part === 'tail' ? K.tailComp : K.comp + (K.rimComp - K.comp) * (q.edge || 0);
            if (ex !== K.comp) raw = cl(Math.pow(raw, ex / K.comp), 1, 8);
          }
          const fr = nf / c.count,
            band = cl(K.fade, 0.01, 0.6) * nf * cl((1 - fr) / 0.3);
          if (band >= 1) {
            s0 = nf - band;
            s1 = nf;
            sc = raw / (1 - (0.5 * band) / nf);
          } else {
            s0 = c.count + 10;
            s1 = c.count + 11;
            sc = raw;
          }
          hq = steerSeg ? (M === 5 ? q.hq : 0) : wd >>> 16;
        }
        if (!q) continue;
        u[o + 3] = (wd & 0xffff) | (hq << 16);
        fl[o + 4] = sc;
        fl[o + 6] = s0;
        fl[o + 7] = s1;
      }
      stats.segs = cnt ? +(segs / cnt).toFixed(2) : 0;
      stats.smooth = sm;
    }
    const up = mod.update,
      Q = dev.queue,
      JB = I.bufs?.heroJobs;
    mod.update = function (f) {
      try {
        steer(f);
      } catch (e) {
        if (!S.err) {
          S.err = 1;
          console.error('[foxaux] lod: ' + (e?.stack || e));
        }
        restore();
      }
      let out;
      if (steered && JB) {
        const own = Object.getOwnPropertyDescriptor(Q, 'writeBuffer'),
          w = Q.writeBuffer;
        Q.writeBuffer = function (b, off, d, a, n) {
          if (b === JB && !off && !a && d instanceof ArrayBuffer && n)
            try {
              jobs(new Uint32Array(d, 0, n >> 2), new Float32Array(d, 0, n >> 2), n >> 5);
            } catch (e) {
              if (!S.err2) {
                S.err2 = 1;
                console.error('[foxaux] lod jobs: ' + e);
              }
            }
          return w.apply(this, arguments);
        };
        try {
          out = up.call(this, f);
        } finally {
          if (own) Object.defineProperty(Q, 'writeBuffer', own);
          else delete Q.writeBuffer;
        }
      } else out = up.call(this, f);
      stats.strands = H.stats.strands;
      if (skin)
        try {
          skin.choose(f, boost);
        } catch (e) {
          skin = null;
          console.error('[foxaux] lod mesh: ' + (e?.stack || e));
        }
      return out;
    };
    I.world.foxauxLod = { params: K, stats, cap: S.cap, parts: () => S?.parts || {} };
    if (S.aligned && I.spec.fx.foxaux.info?.lod) I.spec.fx.foxaux.info.lod.live = '1 hit';
    (I.world.tunables ||= {}).lod = K;
  },
  async create(ctx) {
    const want = S?.O.shareMem,
      o = ctx.options || {};
    if (!(want > 0) || !ctx.world?.spshare || !(S.O.budget > 150000)) return;
    let C;
    try {
      C = await import('../core.js');
    } catch {
      return;
    }
    const e = C.EXTS?.find((x) => x.name === 'spshare'),
      p = e?._api?.params || e?._p;
    if (!p || typeof p.mem !== 'number') return;
    if (
      'spshare.mem' in (o.tune || {}) ||
      'spshare.mem' in (C.exTune?.() || {}) ||
      (o.spshare && o.spshare.mem !== undefined) ||
      globalThis.__spcfg?.spshare?.mem !== undefined
    )
      return;
    if (p.mem < want) {
      p.mem = want;
      if (ctx.world.foxauxLod) ctx.world.foxauxLod.shareMem = want;
    }
  },
};
