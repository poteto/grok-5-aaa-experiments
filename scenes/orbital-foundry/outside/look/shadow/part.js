// (r sun visibility, g sky visibility), which `__filmSky.shadow(i)` returns for every pixel, hull included.
import { SHADOW } from './settings.js';
import {
  fitWindows,
  cameras,
  crewPaths,
  crewIds,
  itemPaths,
  scenePaths,
  across,
  extent,
  denseSpots,
  steps,
} from './fit.js';
import * as dense from './dense.js';
import { roomsOf } from './rooms.js';
import { occluders } from './bodies.js';
import { install, whenLit, H } from './hook.js';
import {
  NFIG,
  NCAP,
  CAP0,
  FIG0,
  FIXN,
  MAP0,
  GOOD0,
  NGOOD,
  CREW0,
  NCREW,
  ROOM0,
  NROOM,
  ROOMW,
  OFF0,
  NOFF,
  OWN0,
  NOWN,
} from './code.js';
import { mul, norm, sub, len, clamp, D2R, dot } from '../util.js';
export const SHOTS = {};
const cfgOf = (S) => ({ ...SHADOW, ...(S?.shadow || {}) });
const skipped = () => {
  const k = globalThis.__outsideLook?.skip;
  return !!k && (k.includes('shadow') || k.includes('all'));
};
const isOn = (S) => S?.shadow !== false && !!cfgOf(S).on && !skipped();
const win = (w) => ({ center: Array.from(w.center), half: w.half });
export async function build(ctx, rec, S) {
  if (S?.shadow === false || !cfgOf(S).on) return {};
  const K = cfgOf(S);
  install(K);
  try {
    dense.watch(K);
  } catch (e) {
    console.warn('[shadow] dense: ' + e.message);
  }
  const CH = (globalThis[Symbol.for('of.chars')] ||= { pending: [], shading: '', config: {} });
  if (CH.config && CH.config.shadow === undefined && K.chars !== 'keep') CH.config.shadow = 'engine';
  const F = rec.frame || ctx.frame || { point: (p) => p, dir: (d) => d };
  const dur = ctx.duration || 5,
    who = crewIds(rec);
  const out = {};
  let early = null,
    paths = null,
    spots = null;
  const fit = (sun, cams, focus, given) =>
    fitWindows({
      sun,
      cams,
      hull: rec.hull,
      paths: (paths ||= [...crewPaths(rec, dur, 20), ...itemPaths(rec, dur, who)]),
      focus,
      given,
      rails: rec.rails,
      dense: (spots ||= denseSpots(rec)),
      S: K,
      N: K.mapSize || 2048,
    });
  const keys = ctx.over?.camera?.keys || (Array.isArray(ctx.over?.camera) ? ctx.over.camera : null),
    sun0 = rec.sun?.dir || ctx.over?.sun?.dir;
  if (K.fit && keys?.length && sun0?.length === 3) {
    try {
      const cams = cameras(
        keys.map((k) => ({ ...k, position: F.point(k.position), target: F.point(k.target), up: k.up && F.dir(k.up) })),
        steps(dur, 1.2, 7),
      );
      const sun = norm(F.dir(Array.from(sun0)));
      early = { sun, F: fit(sun, cams, null, null) };
      const loc = (w) => ({ center: F.local ? Array.from(F.local(w.center)) : Array.from(w.center), half: w.half });
      out.shadow = { windows: early.F.windows.map(loc) };
      out.moverShadow = loc(early.F.whole);
    } catch (e) {
      early = null;
      console.warn('[shadow] fit: ' + e.message);
    }
  }
  out.fx = (q) => {
    const s = q.shot;
    if (!s) return;
    const sun = s.sun?.keys?.length ? s.sun.keys[s.sun.keys.length >> 1].dir : s.sun?.dir;
    const cams = cameras(s.camera?.keys, steps(s.duration || dur, 1.2, 7));
    rec.shadowPlan = {
      id: q.id || s.id || rec.id,
      dur: s.duration || dur,
      sun,
      cams,
      given: early ? null : s.shadow,
      givenMover: s.moverShadow,
      focus: s.focus,
      dense: spots || [],
    };
    if (K.mapSize)
      q.config = { ...(q.config || {}), lightingLook: { ...(q.config?.lightingLook || {}), shadowSize: K.mapSize } };
    if (!K.fit || !sun || !cams.length) return;
    const W = fit(sun, cams, s.focus, rec.shadowPlan.given);
    rec.shadowPlan.fit = W;
    s.shadow = W.windows.map(win);
    s.moverShadow = win(W.whole);
    const N0 = K.mapSize || 2048;
    dense.plan(s.id || rec.shadowPlan.id, -1, {
      texel: (2 * W.windows[2].half) / N0,
      mover: (2 * W.mover.half) / N0,
      cams,
    });
    if (s.stageLight) s.stageLight = { ...s.stageLight, auto: false, keepMoving: true };
    const R = globalThis.__outside?.shots?.[rec.shadowPlan.id];
    if (R && early && !rec.sun) {
      const loc = (w) => ({ center: F.local ? Array.from(F.local(w.center)) : Array.from(w.center), half: w.half });
      R.shadow = s.shadow.map(loc);
      R.moverShadow = loc(s.moverShadow);
    }
  };
  return out;
}
/*                                                                                                                   */
function globeSize(alt, rec, dip) {
  if (!(alt > 401)) return 1;
  const tan = (a) => Math.sqrt((6371 + a) ** 2 - 6371 ** 2) / 6371,
    area = (t) => 1 / (1 + t * t),
    t0 = tan(400),
    H = rec.hostEarth;
  let drawn = 1;
  if (Number.isFinite(rec.globe?.dip) && H?.radius)
    drawn = Math.max(1, Math.tan(rec.globe.dip) / Math.tan(Math.acos(H.radius / (H.radius + (H.alt ?? 400)))));
  return Math.min(area(t0 * Math.max(Math.sqrt(tan(alt) / t0), drawn)) / area(t0), Math.cos(dip) ** 2 / 0.9);
}
/*                                                                        */
function moverTrack(A, paths, dur, n = steps(dur, 20 / 6, 20)) {
  const E = Array.from({ length: n + 1 }, () => extent(A));
  for (const P of paths) {
    if (!P.e) continue;
    const ts = [...new Set(P.pts.map((q) => q.t))].sort((a, b) => a - b),
      gap = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : dur;
    for (const q of P.pts) {
      const a = Math.max(0, Math.floor(((q.t - gap) / dur) * n)),
        b = Math.min(n, Math.ceil(((q.t + gap) / dur) * n));
      const x = dot(q.p, A.r),
        y = -dot(q.p, A.u),
        z = dot(q.p, A.f),
        r = q.r + 0.25;
      for (let k = a; k <= b; k++) {
        const e = E[k];
        e.x0 = Math.min(e.x0, x - r);
        e.x1 = Math.max(e.x1, x + r);
        e.y0 = Math.min(e.y0, y - r);
        e.y1 = Math.max(e.y1, y + r);
        e.z0 = Math.min(e.z0, z - r);
        e.n++;
      }
    }
  }
  return (t) => E[clamp(Math.round((t / dur) * n), 0, n)];
}
export async function create(device, c, view) {
  const rec = view.rec,
    i = view.i,
    P = rec.shadowPlan;
  if (!P || !H.installed) return null;
  let cascade,
    claimParts = null;
  try {
    ({ cascade } = await import('../../../lighting/shadows.js'));
  } catch {
    return null;
  }
  try {
    ({ claimParts } = await import('../shared.js'));
  } catch {}
  const shot = c.film.shots[i],
    info = c.shots?.[i];
  let R = null;
  const stop = whenLit((E) => {
    R = E.byI[i];
    if (!R) return;
    const K0 = cfgOf(view.now()),
      dir = norm(Array.from(R.s.dir)),
      A = across(dir);
    const d = R.e.data,
      depthR = 1 / Math.hypot(d[2], d[6], d[10]);
    let F = P.fit,
      track = null,
      inside = 0;
    const t0 = performance.now();
    try {
      const who = crewIds(rec),
        crew = crewPaths(rec, P.dur, 20);
      inside = crew.length ? crew.reduce((a, b) => a + b.inside / b.n, 0) / crew.length : 0;
      if (K0.fit && P.cams.length) {
        const paths = [...crew, ...scenePaths(c.scene, i, shot, who, 10, rec)];
        F = fitWindows({
          sun: dir,
          cams: P.cams,
          hull: rec.hull,
          paths,
          focus: P.focus,
          given: P.given,
          rails: rec.rails,
          dense: P.dense || [],
          S: K0,
          N: E.N,
        });
        F.casters = paths.filter((p) => p.e).map((p) => p.id);
        if (crew.length && paths.every((p) => p.e)) track = moverTrack(A, paths, P.dur);
      }
    } catch (e) {
      console.warn('[shadow] fit: ' + e.message);
    }
    const put = (k, a, b = 0, cc = 0, dd = 0) => {
      const o = k * 4;
      R.os[o] = a;
      R.os[o + 1] = b;
      R.os[o + 2] = cc;
      R.os[o + 3] = dd;
    };
    const put3 = (k, v, w) => put(k, v[0], v[1], v[2], w);
    const maps = [];
    const setMap = (k, m, texel, layer, baked) => {
      const su = Math.hypot(m[0], m[4], m[8]),
        sz = Math.hypot(m[2], m[6], m[10]);
      put(MAP0 + 2 * k, su, m[12], m[13], m[14] + (baked ? texel * sz : 0));
      put(MAP0 + 2 * k + 1, sz, texel, 4, layer);
      maps[k] = true;
    };
    for (let k = 0; k < 3; k++) setMap(k, d.subarray(k * 16, k * 16 + 16), d[64 + k], d[68 + k], true);
    if (d[67] > 0) {
      const w = F && K0.fit ? (F.second && E.extra < 0 ? F.second : F.mover) : null;
      if (w) {
        R.m1 = cascade(dir, w.center, w.half, E.N, Math.min(depthR, 400));
        setMap(3, R.m1.sm, R.m1.texel, d[71], false);
        if (F.follow && w === F.mover) {
          const m0 = R.m1;
          R.shift = [0, 0];
          R.move = (f) => {
            const c = cascade(dir, F.follow(f.local ?? 0), w.half, E.N, m0.depthR);
            R.m1 = c;
            R.shift = [c.sm[12] - m0.sm[12], c.sm[13] - m0.sm[13]];
          };
        }
        if (F.second && E.extra >= 0) {
          R.m2 = cascade(dir, F.second.center, F.second.half, E.N, Math.min(depthR, 400));
          setMap(4, R.m2.sm, R.m2.texel, E.extra, false);
        }
      } else setMap(3, d.subarray(48, 64), d[67], d[71], true);
    }
    let occ = () => [];
    try {
      occ = occluders(rec, c.scene, i, shot);
    } catch (e) {
      console.warn('[shadow] bodies: ' + e.message);
    }
    const mm = (h) => +((h * 2000) / E.N).toFixed(2),
      show = (w) =>
        w && { c: Array.from(w.center).map((v) => +v.toFixed(2)), half: +w.half.toFixed(2), mm: mm(w.half) };
    const rep = (H.shots[rec.id] = {
      N: E.N,
      static: (info?.shadow || []).map(show),
      mover: show(R.m1),
      second: show(R.m2),
      reach: F && +F.reach.toFixed(2),
      inside: +inside.toFixed(2),
      casters: F?.casters,
      bodies: occ(P.dur / 2).length,
      goods: occ.goodNames || [],
      follows: !!R.move,
      apart: !!(R.m2 && F.apart),
      savings: { moverBounds: !!track, openSurfaces: true },
      ms: Math.round(performance.now() - t0),
    });
    let fixedOff = [],
      denseOn = false,
      found = false;
    const look = () => {
      try {
        const G = dense.fixedRegions(shot.id, 3);
        fixedOff = G.regions;
        if (dense.active()) {
          found = true;
          rep.dense = { same: G.same, offset: G.off, movers: 0, moversOffset: 0 };
        }
      } catch (e) {
        found = true;
        console.warn('[shadow] dense: ' + e.message);
      }
    };
    try {
      dense.watch(K0);
      dense.plan(shot.id, i, { texel: d[66], mover: R.m1?.texel || d[67] || d[66], cams: P.cams });
      denseOn = K0.dense !== 0 && dense.present();
      if (denseOn) look();
    } catch (e) {
      console.warn('[shadow] dense: ' + e.message);
    }
    let rooms = [];
    try {
      if (!F || F.halfMin < 2) rooms = roomsOf(rec, dir, P.cams, view.now().light || {}).slice(0, NROOM);
    } catch (e) {
      console.warn('[shadow] rooms: ' + e.message);
    }
    rooms.forEach((Q, k) => {
      const b = ROOM0 + k * ROOMW;
      put3(b, Q.o, Q.door[0]);
      put3(b + 1, Q.x, Q.door[1]);
      put3(b + 2, Q.y, Q.doorW);
      put3(b + 3, Q.z, Q.srcW);
      put3(b + 4, Q.min, 0);
      put3(b + 5, Q.max, 0);
      put3(b + 6, Q.src, 0);
    });
    rep.rooms = rooms.map((Q) => Q.id);
    const h = rec.hull;
    const tileAt = h.tileAt ? h.tileAt(dot(sub(P.cams[0]?.t || h.o, h.o), h.x)) : h.tile;
    const close = F ? F.close : true;
    const far = F ? clamp((F.halfMin - 4) / 8) : 0;
    R.occ = occ;
    R.F = F;
    let owned = 0,
      asked = false;
    const claim = () => {
      asked = true;
      try {
        const cl = globalThis.__filmSky?.claimed?.(i) || rec.claim,
          T = cl && cl.what !== 'skin' && claimParts ? claimParts(c, i, cl) : null;
        for (let k = 0; T && k < T[0] && owned < NOWN; k++) {
          const n = T[2 + 3 * k],
            at = T[3 + 3 * k];
          if (!n) continue;
          let all = true;
          for (let j = 0; j < n; j++)
            if (!T[at + j]) {
              all = false;
              break;
            }
          if (all) R.os[(FIXN + OWN0) * 4 + owned++] = k + 1;
        }
      } catch {}
    };
    {
      const ids = (occ.crewInst || []).slice(0, NCREW);
      for (let k = 0; k < NCREW; k++) R.os[(FIXN + CREW0) * 4 + k] = ids[k] || (k < ids.length || !ids.length ? 0 : -1);
    }
    R.user = {
      live: () => isOn(view.now()),
      move: R.move,
      resize: (T) => {
        view.shadowView = T.views.shadow;
      },
      frame(f) {
        const now = view.now();
        if (!isOn(now)) return false;
        if (R.m1 && !R.drawn && !f.probing) return false;
        if (!asked) claim();
        const K = cfgOf(now),
          t = f.local ?? 0;
        const disc = ((K.sunDeg * D2R) / 2) * K.soft,
          gain = 1 + (K.inside - 1) * inside;
        const fo = now.light?.folds,
          theirs = !!fo && (typeof fo !== 'object' || (fo.on ?? fo.strength ?? fo.gain ?? fo.k ?? 1) > 0);
        rep.lightFolds = theirs;
        put(0, 1, disc, K.back, K.debug || 0);
        put(1, K.contactLen, Math.min(1, K.contact * (1 - far)), K.aoR * gain, K.ao * gain);
        const near = F ? clamp((0.008 - (2 * F.halfMin) / 1080) / 0.004) : 1;
        put(14, K.folds * gain * near, K.foldsR, K.foldsSun * (1 - clamp(inside * 2)), K.foldsLean);
        put(15, theirs || !rooms.length ? 0 : K.roomFolds, K.roomFoldsR, rooms.length, denseOn ? 1 : 0);
        const B = K.biasT || [0.6, 1.0, 0.8, 1.6];
        put(16, B[0], B[1], B[2], B[3]);
        const B2 = K.biasFixed || B;
        put(19, B2[0], B2[1], B2[2], B2[3]);
        put(17, clamp(K.fine), 0, K.fineGap, K.tileWalls ? 1 : 0);
        const Es = view.earth?.shots?.[i];
        const ok3 = (v) => v && v.length >= 3 && Math.hypot(v[0], v[1], v[2]) > 0.5;
        const up = [Es?.G?.by, Es?.G?.up, rec.globe?.up, rec.hostEarth?.up].find(ok3) || [0, 1, 0];
        const alt = [Es?.K?.altitude, rec.altitude, now.earth?.altitude].find((a) => Number.isFinite(a) && a > 0);
        const dip = [Es?.G?.dip, rec.globe?.dip].find(Number.isFinite) ?? 0.35;
        const aim = alt
          ? clamp(1 / Math.sqrt(globeSize(alt, rec, dip)), 0.9, 1.4)
          : clamp(Math.cos(0.35) / Math.max(Math.cos(dip), 0.3), 0.8, 1.5);
        rep.earth = { alt: alt || 0, aim: +aim.toFixed(2) };
        put3(2, mul(norm(Array.from(up)), -1), K.body);
        put3(18, inside > 0.5 && rooms[0] ? rooms[0].lead : mul(norm(Array.from(up)), -1), K.once && owned ? 1 : 0);
        put(3, K.aoWideR, K.aoWide, K.bodyReach, Math.min(0.9, K.bodyDir * aim));
        R.os[14 * 4 + 3] = Math.min(0.9, K.foldsLean * (inside > 0.5 ? 1 : aim));
        const G = K.goods > 0 && close && occ.goods ? occ.goods(t).slice(0, NGOOD) : [];
        put(12, K.goods > 0 && close && occ.goodNames?.length ? K.goods : 0, K.goodsR, K.goodsSun, K.goodsLimbs);
        const lb = now.light?.bodies,
          own2 = !!lb && (typeof lb !== 'object' || (lb.occlusion ?? 1) > 0);
        const lampK = K.lamps < 0 ? (now.light?.room ? 0 : inside) : K.lamps;
        put(13, clamp(lampK), K.once ? 1 : 0, K.body * (1 + (K.bodyInside - 1) * inside), own2 ? K.yieldBodies : 1);
        G.forEach((b, k) => {
          const hs = b.e.map((e) => e / 2 + 0.06);
          put3(FIXN + GOOD0 + 4 * k, b.c, len(hs));
          for (let a = 0; a < 3; a++) put3(FIXN + GOOD0 + 4 * k + 1 + a, mul(b.ax[a], 1 / hs[a]), 0);
        });
        put(4, K.bias, K.crisp, K.relief, Math.min(1, K.bodySelf * gain));
        put3(5, A.r, E.extra);
        put3(6, mul(A.u, -1), R.m2 && F.apart ? 1 : 0);
        put3(7, A.f, K.maxTexels);
        put3(8, h.o, h.r);
        put3(9, h.x, K.lean ? 1 : 0);
        put3(10, h.y, Math.cos(tileAt * D2R));
        put(11, h.x0, Math.min(h.x1, (h.noseX ?? h.x1) + 1), NFIG, clamp(K.overlap));
        const reach = K.reach || F?.reach || 5;
        for (let k = 0; k < 5; k++) if (maps[k]) R.os[(MAP0 + 2 * k + 1) * 4 + 2] = k < 3 ? K.reachFixed : reach;
        rep.savings.openSurfaces = !!K.lean;
        rep.savings.moverBounds = !!(K.lean && track);
        const own =
          !view.steelShared &&
          !view.claim &&
          !rec.claim &&
          !view.sky?.claimed?.(i) &&
          view.light &&
          now.light !== false &&
          Es?.mir;
        const st = own
          ? ((Es.mir.calm ? now.light.steel?.mirror?.close?.shadow : now.light.steel?.mirror?.shadow) ?? 0.5)
          : 0;
        let nf = 0,
          nc = 0;
        if (K.body > 0) {
          const cam = f.camera?.position || [0, 0, 0],
            aim = f.camera?.target || cam;
          let list = occ(t);
          if (list.length > NFIG || list.reduce((a, o) => a + o.caps.length, 0) > NCAP)
            list = list.sort((a, b) => (b.body ? 1 : 0) - (a.body ? 1 : 0) || len(sub(a.c, aim)) - len(sub(b.c, aim)));
          for (const o of list) {
            const n = Math.min(o.caps.length, 16);
            if (nf >= NFIG) break;
            if (nc + n > NCAP) continue;
            put3(FIXN + FIG0 + nf, o.c, o.r);
            put(FIXN + FIG0 + NFIG + nf, nc, n, o.good ? 2 : o.soft ? 1 : 0, o.body ? 1 : 0);
            for (let k = 0; k < n; k++) {
              const [a, b, r] = o.caps[k];
              put3(FIXN + CAP0 + 2 * nc, a, r);
              put3(FIXN + CAP0 + 1 + 2 * nc, b, len(sub(b, a)));
              nc++;
            }
            nf++;
          }
        }
        put(FIXN, nf, st > 0.05 ? Math.min(1, K.bodySteel / st) * (close ? 1 : 0.6) : 0, G.length);
        /*xf*/ R.os[FIXN * 4 + 3] = __xf(f); /*/xf*/
        const e = K.lean && track ? track(t) : null;
        let no = 0;
        if (denseOn) {
          if (!found && dense.active()) look();
          const M = dense.moverRegions(i);
          if (rep.dense) {
            rep.dense.movers = M.same;
            rep.dense.moversOffset = M.off;
          }
          for (const q of [...M.regions, ...fixedOff]) {
            if (no >= NOFF) break;
            put3(FIXN + OFF0 + 2 * no, q.p, q.r);
            put(FIXN + OFF0 + 1 + 2 * no, Math.min(q.off, 0.006) * K.denseLift, q.moving ? 1 : 0);
            no++;
          }
        }
        const sh = R.shift || [0, 0];
        if (e?.n) {
          put(FIXN + 1, e.x0, e.y0, e.x1, e.y1);
          put(FIXN + 2, e.z0, sh[0], sh[1], no);
        } else {
          put(FIXN + 1, -1e9, -1e9, 1e9, 1e9);
          put(FIXN + 2, -1e9, sh[0], sh[1], no);
        }
        return true;
      },
    };
    if (E.T) view.shadowView = E.T.views.shadow;
  });
  return {
    before(enc, f) {
      view.shadowView = f.targets.views.shadow;
    },
    dispose() {
      stop();
      if (R) {
        R.user = null;
        if (R.dirty) {
          device.queue.writeBuffer(R.e.b, 0, R.e.data);
          R.dirty = false;
        }
      }
    },
  };
}
/*xf*/
import { extraFolds as __xf } from './extra_folds.js';
/*/xf*/
