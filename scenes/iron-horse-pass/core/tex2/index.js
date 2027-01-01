//
//
//
//
//
//
//
//
//
//
//
//

const FAM = ['timber', 'track', 'loco'];
import * as SH from './cams.js';
import { carryTrim } from './carry.js';
function planes(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const R = [r(0), r(1), r(2), r(3)];
  const c = (a, b, s) => {
    const p = a.map((v, i) => v + s * b[i]);
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  };
  return [c(R[3], R[0], 1), c(R[3], R[0], -1), c(R[3], R[1], 1), c(R[3], R[1], -1), c(R[3], R[2], -1)];
}

export function tex2(ctx) {
  const eng = ctx.engine || ctx;
  if (eng.__tex2) {
    eng.__tex2._hosts.add(ctx);
    return eng.__tex2;
  }
  const P = eng.params || ctx.params;
  const rd = (k, d) => P.read(k, d);
  const Q = () => Math.min(1, Math.max(0, rd('tex2.q', 1)));
  const RATE = new Set(['perFrame', 'budget']);
  const hosts = new Set([ctx]);
  //
  const train = () => {
    if (eng.train?.vehicles) return eng.train;
    if (eng.ctx?.train?.vehicles) return eng.ctx.train;
    for (const h of hosts) if (h.train?.vehicles) return h.train;
    return null;
  };
  const S = {
    q: Q,
    _hosts: hosts,
    apply(q) {
      const p = P.reg('tex2.q', 1);
      p.value = Math.min(1, Math.max(0, +q || 0));
    },
    eng,
    families: {},
    off: !(rd('tex2', 1) > 0),
    on: (fam) => rd('tex2', 1) * rd('tex2.' + fam, 1) * (fam === 'timber' ? Q() : Math.min(1, Q() * 4)),
    tint: () => rd('tex2.tint', 0),
    bias: (fam) => rd('tex2.bias', 0) + (fam === 'timber' ? 0 : (1 - Q()) * 2),
    knob: (fam, k, d) => {
      const v = rd(`tex2.${fam}.${k}`, d);
      return RATE.has(k) && Q() < 1 ? Math.max(1, Math.round(v * (0.25 + 0.75 * Q()))) : v;
    },
    //
    settle: (fr) =>
      !!(fr.reset || !(fr.histDt > 0) || rd('tex2.settle', 0) > 0 || eng.swift?.shown != null || ctx.options?.capture),
    camAt: (t) => SH.shotCamera(t, train()),
    //
    viewAt(t) {
      if (!SH || !eng.camMatrix) return null;
      const cam = SH.shotCamera(t, train()),
        fovY = (Math.min(150, Math.max(1, cam.fovY)) * Math.PI) / 180;
      const viewProj = eng.camMatrix(cam, eng.w / eng.h);
      return {
        kind: 'main',
        t,
        cam,
        camPos: Array.from(cam.position),
        target: Array.from(cam.target),
        fovY,
        viewProj,
        planes: planes(viewProj),
        pxScale: eng.h / (2 * Math.tan(fovY / 2)),
        width: eng.iw,
        height: eng.ih,
      };
    },
    cuts: () => (SH ? SH.FILM_CUTS : []),
    ahead(fr, lead = 1.2) {
      if (!SH || !fr.cam || (fr.cam.override && !fr.cam.onPath)) return null;
      const t = eng.swift?.shown ?? fr.t,
        c = SH.FILM_CUTS.find((x) => x > t);
      if (c === undefined || c - t > lead) return null;
      const k = c + ':' + eng.w + 'x' + eng.h;
      if (S._k !== k) {
        S._k = k;
        S._v = S.viewAt(c + 1 / 60);
      }
      return S._v && Object.assign(S._v, { left: c - t });
    },
    //
    add(fam, api) {
      S.families[fam] = api;
      return api;
    },
    stats() {
      const o = {};
      for (const k in S.families) o[k] = S.families[k].stats?.() || {};
      return o;
    },
    set(k, v) {
      P.set(k, v);
    },
  };
  for (const f of FAM) rd('tex2.' + f, 1);
  rd('tex2.tint', 0);
  rd('tex2.bias', 0);
  rd('tex2.settle', 0);
  rd('tex2.q', 1);
  try {
    if (eng.device && !S.off) carryTrim(eng.device);
  } catch (e) {
    console.warn('tex2: trim not carried', e?.message || e);
  }
  eng.__tex2 = S;
  globalThis.__tex2 = S;
  return S;
}
