import { FIT as naveFit } from './navefit.js';
import { FIT as naveFit2 } from './navefit2.js';
import { applyFit } from './fit.js';
import { clearCurb } from './ground.js';

import * as W from '../../layout.js';
import { fetchAll, uploadSets, LIVE } from './load.js';
import { fontWgsl, paveWgsl, FONT_K, PAVE_K } from './wgsl.js';
import { buildPave } from './pave.js';

const tuneOf = (e) => e?.options?.tune || {};
const knobs = (t, pre) => {
  const K = {};
  for (const [k, v] of Object.entries(t)) if (k.startsWith(pre + '_')) K[k.slice(pre.length + 1)] = +v;
  return K;
};

export function fontSite() {
  const F = W.FONT,
    P = W.FONT_PTS;
  if (!F?.dir || !P?.spout || !P.bowl || !P.lip) return null;
  const l = Math.hypot(F.dir[0], F.dir[1]) || 1,
    Z = [F.dir[0] / l, F.dir[1] / l],
    X = [Z[1], -Z[0]],
    o = F.pier;
  const loc = (p) => {
    const x = p[0] - o[0],
      z = p[2] - o[1];
    return [x * X[0] + z * X[1], p[1], x * Z[0] + z * Z[1]];
  };
  const b = loc(P.bowl),
    hit = loc(P.poolHit || P.lip),
    R = P.bowlR || 0.72;
  const lip = (pts, s) => {
    const L = pts.map(loc),
      a = L[0],
      c = L[L.length - 1],
      m = L[L.length >> 1];
    return [Math.atan2(m[0], m[2] - b[2]), Math.max(0.02, Math.hypot(a[0] - c[0], a[2] - c[2]) / 2), s];
  };
  const real = (W.FONT_FLOW?.lips || []).filter((q) => q.pts?.length > 1);
  const lips = real.length
    ? real.slice(0, 4).map((q) => lip(q.pts, q.kind === 'sheet' ? 1 : 0.6))
    : [lip([P.lip, P.lip], 1)];
  const sp = W.FONT_FLOW?.spouts?.[0]?.at || P.spout;
  return {
    o,
    X,
    F: Z,
    spout: loc(sp),
    bowlY: b[1],
    bowlZ: b[2],
    bowlR: R,
    lips,
    hit: [hit[0], hit[2]],
    water: W.L?.water ?? hit[1],
  };
}

function liveKnobs(d, arr, base) {
  return (o = {}) => {
    const rows = [
        { ...FONT_K, ...base[0], ...o.font },
        { ...PAVE_K, ...base[1], ...o.pave },
      ],
      W = 32,
      u = new Uint8Array(W * 8);
    rows.forEach((R, y) =>
      Object.keys(y ? PAVE_K : FONT_K).forEach((k, i) => {
        const v = Math.max(0, Math.min(65535, Math.round(R[k] * 4096)));
        u[y * W * 4 + i * 4] = v >> 8;
        u[y * W * 4 + i * 4 + 1] = v & 255;
      }),
    );
    d.queue.writeTexture({ texture: arr, origin: [0, 0, LIVE] }, u, { bytesPerRow: W * 4 }, [W, 2, 1]);
  };
}

const mat = (name, wgsl) => ({ kind: 'custom', name, wgsl, noMerge: true, translucentShadow: false });

const naveHeir = {
  env(e, r) {
    const t = tuneOf(e),
      S = (e.heirSurf = { r, t, stats: {}, mats: {} });
    if (t.hrfont === 0 && t.hrpave === 0) return;
    S.ready = uploadSets(e.device, r, fetchAll(), !!t.hrlive).then(
      (arr) => {
        S.ok = true;
        S.arr = arr;
      },
      (err) => {
        S.err = err;
      },
    );
  },
  async materials(M, e) {
    const S = e.heirSurf;
    if (!S?.ready) return;
    const t0 = performance.now();
    await S.ready;
    S.stats.wait = Math.round(performance.now() - t0);
    (e.loadLog ||= []).push(`heir.surface.load: ${S.stats.wait} ms`);
    if (!S.ok) {
      if (S.t.hstrict) throw S.err;
      console.warn('heir surface: textures failed: ' + S.err);
      return;
    }
    const site = S.t.hrfont === 0 ? null : fontSite(),
      kf = knobs(S.t, 'hrfont'),
      kp = knobs(S.t, 'hrpave');
    if (S.t.hrlive) {
      S.set = liveKnobs(e.device, S.arr, [kf, kp]);
      S.set();
      kf.live = kp.live = 1;
    }
    if (site) S.mats.font = mat('stone', fontWgsl(site, kf));
    if (S.t.hrpave !== 0) S.mats.pave = mat('pave', paveWgsl(kp));
  },
  last(parts, { engine }) {
    const S = engine.heirSurf;
    if (!S?.mats.pave) return parts;
    const site = (W.SITES || []).find((s) => s.id === 'drop');
    if (!site?.to) return parts;
    const act = (engine.acts || []).find((a) => a?.id === 'drop' || a?.kind === 'drop'),
      hold = [];
    const add = (p) => {
      if (
        Array.isArray(p) &&
        p.length === 3 &&
        p.every(Number.isFinite) &&
        Math.hypot(p[0] - site.to[0], p[2] - site.to[2]) < 0.8
      )
        hold.push([p[0], p[2]]);
    };
    for (const i of act?.impacts || []) if (i?.on === 'ground') add(i.p);
    add(act?.metrics?.rest);
    if (!hold.length) add(site.to);
    const R = buildPave(parts, hold, { seed: S.t.hrpave_seed });
    if (!R) {
      S.stats.pave = 'skipped';
      return parts;
    }
    S.stats.pave = { ...R.stats, hold: hold.map((h) => h.map((v) => +v.toFixed(2))) };
    const addO = engine.addObject;
    if (addO)
      engine.addObject = (o) => {
        const g = o?.name === 'puddles' && o.geometry;
        if (g?.index) {
          const P = g.position,
            I = g.index,
            J = [];
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t] * 3,
              b = I[t + 1] * 3,
              c = I[t + 2] * 3,
              z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
            if (z > -20.17 && z < -14 && R.inMine((P[a] + P[b] + P[c]) / 3, z)) continue;
            J.push(I[t], I[t + 1], I[t + 2]);
          }
          o = { ...o, geometry: { ...g, index: Uint32Array.from(J) } };
          S.stats.film = (I.length - J.length) / 3;
        }
        return addO(o);
      };
    const out = parts.map((p) => {
      const I = R.edits.get(p);
      if (!I) return p;
      if (p.mat === 'pave') {
        p.geometry.index = I;
        return p;
      }
      return { ...p, geometry: { ...p.geometry, index: I } };
    });
    out.push({ name: 'hrsurface-pave', mat: 'stone', geometry: R.geometry, lod: false, castShadow: false });
    return out;
  },
  object(p, o, e) {
    const S = e.heirSurf;
    if (!S?.ok) return o;
    if (S.mats.pave && p.name === 'hrsurface-pave') {
      o.material = S.mats.pave;
      if (S.set) S.oPave = o;
      return o;
    }
    if (S.mats.font && p.name === 'ground-fountain' && p.mat === 'stone' && !p.material) {
      o.material = S.mats.font;
      if (S.set) S.oFont = o;
    }
    return o;
  },
};

export default {
  ...naveHeir,
  tune: { ...(naveHeir.tune || {}), ...naveFit, ...naveFit2 },
  env(e, r) {
    const t = tuneOf(e);
    if (t.hrfont === 0 && t.hrpave === 0) return;
    return naveHeir.env(e, r);
  },
  async materials(M, e) {
    await applyFit(M, e);
    return naveHeir.materials(M, e);
  },
  last(parts, ctx) {
    const G = ctx.engine.heirGround;
    if (!G?.done.includes('nave_floor')) return naveHeir.last(parts, ctx);
    const R = clearCurb(parts);
    G.cut = R.cut;
    return naveHeir.last(R.parts, ctx);
  },
};
