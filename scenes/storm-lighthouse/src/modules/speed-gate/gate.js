import { SHOT_LIST as HOST_SHOTS, simTime } from '../../core/edit.js';
import { RT } from './config.js';

const SHOT_LIST = RT
  ? HOST_SHOTS.map((S) => {
      const r = RT.find((q) => q.id === S.id);
      return r ? { ...S, t0: r.t0 + r.shift, t1: r.t1 + r.shift, host: S, shift: r.shift } : S;
    })
  : HOST_SHOTS;
const hostOf = (S) => (RT && S.host) || S,
  shiftOf = (S) => (RT && S.shift) || 0;
import { CONF } from './config.js';

const idOf = (m) => String(m.modId || m.constructor?.id || '');
const offAt = (E, k) =>
  !!E.off?.has(k) ||
  !!E.off?.has('speedGate') ||
  String(E.options?.off || '')
    .split(',')
    .some((x) => x === k || x === 'speedGate');
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const wrapT = (t, mid, loop = 24) => t + loop * Math.round((mid - t) / loop);

function clockOf(m) {
  for (const h of [m.meta, m.h, m.m]) {
    if (!h || typeof h !== 'object' || !num(h.film0) || !num(h.simOffset)) continue;
    const len = num(h.film1)
      ? h.film1 - h.film0
      : num(h.frames) && num(h.fps)
        ? (h.frames - 1) / h.fps
        : num(h.nKeys) && num(h.kdt)
          ? (h.nKeys - 1) * h.kdt
          : NaN;
    if (len > 0) return { h, a: h.film0, b: h.film0 + len, off: h.simOffset, loop: m.cfg?.loop || 24 };
  }
  return null;
}
const cacheT = (c, t) => wrapT(t - c.off, (c.a + c.b) / 2, c.loop);
const probe = (S, t) => ({ t: simTime(t, hostOf(S)), filmT: t, shot: hostOf(S), staging: S.staging, dt: 1 / 60 });
const samples = (S, n = 24) =>
  Array.from({ length: n + 1 }, (_, i) => S.t0 + ((S.t1 - S.t0) * Math.min(i, n - 0.05)) / n);

function setup(E) {
  const G = (E.speedGate = {
    groups: [],
    idle: CONF.idle && !offAt(E, 'speedIdle'),
    warm: CONF.warm && !offAt(E, 'speedWarm'),
    cache: new Map(),
    warmed: [],
    frames: 0,
    skipped: 0,
  });
  G.report = () => ({
    idle: G.idle,
    warm: G.warm,
    skipped: G.skipped,
    warmed: G.warmed.map((t) => +t.toFixed(2)),
    groups: G.groups.map((g) => ({ name: g.name, shots: [...g.shots], gated: g.gate, mods: g.mods.map(idOf) })),
  });
  for (const c of CONF.groups) {
    const kin = (m) => c.prefix && idOf(m).startsWith(c.prefix) && !/rock/i.test(idOf(m));
    const mods = E.modules.filter((m) => !m.speedKeep && c.ids.includes(idOf(m)));
    if (!mods.length) continue;
    const g = { ...c, mods, shots: new Set(), gate: false, rest: false, keep: new Map() };
    g.others = E.modules
      .filter((m) => !mods.includes(m) && (kin(m) || c.ids.includes(idOf(m)) || c.free?.includes(idOf(m))))
      .map(idOf);
    g.seam = mods.find((m) => typeof m.envelope === 'function' && m.meta) || null;
    g.parts = mods.map((m) => ({ m, c: clockOf(m) }));
    plan(E, g);
    G.groups.push(g);
  }
  return G;
}

function plan(E, g) {
  const o = E.off,
    saved = o ? [...o] : [];
  const mine = (k) => k.startsWith(g.off) || k === 'liquid' || k.startsWith('liquid');
  if (o) for (const k of saved) if (mine(k)) o.delete(k);
  const was = g.seam?.enabled;
  try {
    if (g.seam && was === false) g.seam.enabled = true;
    const fixed = g.shot || g.mods.find((m) => m.asmShot)?.asmShot || null;
    const loose = new Set();
    for (const S of SHOT_LIST) {
      let live = false;
      if (fixed) live = S.id === fixed;
      else {
        const T = samples(S);
        if (g.seam) live = T.some((t) => g.seam.envelope(probe(S, t)) > 0);
        for (const { m, c } of g.parts) {
          if (live) break;
          if (m === g.seam) continue;
          if (!c) {
            if (m.prepare || m.drawVolume || m.drawWater || m.drawTransparent || m.drawOpaque) loose.add(m);
            continue;
          }
          const p = g.clock[idOf(m)] || {};
          if (p.byId && typeof c.h.shot === 'string' && c.h.shot !== S.id) continue;
          if (p.byOffset && num(S.simOffset) && Math.abs(S.simOffset - c.off) > 0.05) continue;
          if (p.bySeam && g.seam?.ready && m.seam && m.look?.seam) continue;
          live = T.some((t) => {
            const x = cacheT(c, simTime(t, hostOf(S)));
            return x > c.a - 0.5 && x < c.b + 1.5;
          });
        }
      }
      if (live) g.shots.add(S.id);
    }
    g.fixed = !!fixed;
    if (loose.size) g.mods = g.mods.filter((m) => !loose.has(m));
    const left = [...[...loose].map(idOf), ...g.others];
    if (left.length) g.loose = left;
    g.gate = g.mods.length > 0 && g.shots.size > 0 && g.shots.size < SHOT_LIST.length;
  } catch (e) {
    g.gate = false;
    console.warn('[speedGate] ' + g.name + ' left ungated:', e?.message || e);
  } finally {
    if (g.seam && was === false) g.seam.enabled = false;
    if (o) for (const k of saved) o.add(k);
  }
}

function wake(g) {
  for (const [m, k] of g.keep) m.seaKeep = k;
  g.keep.clear();
}

function held(E, g) {
  if (g.fixed) return true;
  if (g.seam && g.seam.enabled === false) return false;
  const o = E.off;
  if (o && o.size) for (const k of o) if (k.startsWith('liquid') || k.startsWith(g.off)) return false;
  return true;
}

export function gateFrame(E, live, enc, fr) {
  const G = E.speedGate || setup(E);
  if (G.home === undefined) G.home = E.frameInfo?.shot?.id ?? fr.shot?.id ?? null;
  if (!G.idle || !G.groups.length) return live;
  const shot = fr.shot?.id;
  const on = shot !== undefined && !(E.off && E.off.size && (E.off.has('speedIdle') || E.off.has('speedGate')));
  let key = '';
  for (let i = 0; i < G.groups.length; i++) {
    const g = G.groups[i];
    const sleep = on && g.gate && !g.shots.has(shot) && held(E, g);
    if (!sleep) {
      if (g.rest) {
        g.rest = false;
        g.quiet = false;
        wake(g);
      }
      continue;
    }
    if (!g.rest) {
      g.rest = true;
      continue;
    }
    if (g.seam && g.seam.on > 0) continue;
    if (!g.quiet) {
      g.quiet = true;
      for (const m of g.mods) if (m.state && typeof m.state.active === 'boolean') m.state.active = false;
    }
    if (!g.keep.size && !g.loose)
      for (const m of g.mods)
        if (m.seaKeep) {
          g.keep.set(m, m.seaKeep);
          m.seaKeep = null;
        }
    key += i + ',';
  }
  if (!key) return live;
  G.skipped++;
  let hit = G.cache.get(key);
  if (!hit || hit.src !== live || hit.n !== live.length) {
    const drop = new Set();
    for (const i of key.split(',')) if (i) for (const m of G.groups[i].mods) drop.add(m);
    hit = { src: live, n: live.length, out: live.filter((m) => !drop.has(m)) };
    G.cache.set(key, hit);
  }
  return hit.out;
}

export function warmPlan(E) {
  const G = E.speedGate || setup(E);
  if (!G.warm) return [];
  const out = [];
  const lean =
    !offAt(E, 'speedWarmLean') &&
    !String(E.options?.off || '')
      .split(',')
      .includes('speed-load');
  const home = G.home ?? undefined;
  for (const S of SHOT_LIST) {
    const T = samples(S, 60),
      pick = [];
    const seen =
      lean && home !== undefined && S.id !== home && SHOT_LIST.length > 1
        ? [S.t0 + (S.t1 - S.t0) * 0.002, S.t0 + (S.t1 - S.t0) * 0.5]
        : [];
    const near = (t) => seen.some((q) => Math.abs(q - t) < 0.6);
    for (const g of G.groups) {
      if (!g.shots.has(S.id)) continue;
      let span = T;
      if (g.seam) {
        try {
          const L = T.filter((t) => g.seam.envelope(probe(S, t)) > 0.05);
          if (L.length) span = L;
        } catch {}
      }
      const at = (f) => span[Math.min(span.length - 1, Math.round(f * (span.length - 1)))];
      if (lean) {
        for (const f of [0.5, 0.85]) if (!near(at(f))) pick.push(at(f));
      } else for (const f of [0.12, 0.5, 0.85]) pick.push(at(f));
      const tail = S.t1 - 0.6;
      if (tail - at(1) > 0.4) pick.push(tail);
      for (const { m, c } of g.parts) {
        const l = m.sheets?.S?.live;
        if (!c || !l || !num(c.h.fps)) continue;
        let best = -1,
          top = 0;
        for (const t of span) {
          const f = Math.floor((cacheT(c, simTime(t, hostOf(S))) - c.a) * c.h.fps);
          if (f >= 0 && f < l.length && l[f] > 0) {
            if (l[f] > top) {
              top = l[f];
              best = t;
            }
          }
        }
        if (best >= 0 && !near(best)) pick.push(best);
      }
    }
    for (const m of E.modules)
      if (Array.isArray(m.warmTimes)) for (const t of m.warmTimes) if (num(t) && t >= S.t0 && t < S.t1) pick.push(t);
    pick.sort((a, b) => a - b);
    const k = shiftOf(S);
    for (const t of pick)
      if (!out.length || t - k - out[out.length - 1] > (lean ? 0.6 : 0.25))
        out.push(Math.min(Math.max(t, S.t0 + 0.02), S.t1 - 0.05) - k);
  }
  G.warmed = out;
  return out;
}

export function warmRest(E) {
  const G = E.speedGate;
  if (!G?.warm) return;
  for (const g of G.groups)
    for (const m of g.mods) {
      const sh = m.sheets;
      try {
        if (sh && !sh.tex && typeof sh.targets === 'function' && E.width) sh.targets(E.width, E.height);
      } catch {}
    }
}
