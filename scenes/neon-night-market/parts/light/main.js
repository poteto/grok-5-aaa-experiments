import { emitPos, emitStr } from '../../core/look.js';
import { flarePower } from '../../fx/flare.js';
import * as RIG from './rig.js';
import * as ROOM from './room.js';
import * as DATA from './rig-data.js';
import { STATE as FIN, TONE } from './finish.js';
import * as STALL from './stall.js';
import * as MIRROR from './mirror.js';
import * as AIR from './air.js';

const emit = { pos: emitPos, str: emitStr, flare: flarePower };
const isOff = (v) => v === 0 || v === false || v === '0';

async function published(S) {
  let p = S.practicals;
  if (!p)
    try {
      const T = (await import('../index.js')).tracks(S);
      for (const t of T) if (t && t.practicals) p = t.practicals;
    } catch (e) {
      p = null;
    }
  if (typeof p === 'function') p = await p(S);
  if (Array.isArray(p)) p = { lights: p };
  return p && Array.isArray(p.lights) ? p : null;
}

export async function setup(S, st, opt) {
  const t0 = performance.now();
  st.S = S;
  const { room, review, dev, cheap, ...over } = opt;
  const trim = (cfg) => {
    if (!cheap || cheap === '0') return cfg;
    const c = { ...cfg };
    if (c.air && typeof c.air === 'object')
      c.air = {
        ...c.air,
        n: 0,
        drift: 0,
        more: (c.air.more || []).slice(0, 1),
        lane: c.air.lane ? { ...c.air.lane, glow: null } : c.air.lane,
      };
    if (c.stall && typeof c.stall === 'object')
      c.stall = { ...c.stall, add: (c.stall.add || []).map((q) => ({ ...q, shadow: false })) };
    return c;
  };
  if (room && typeof room === 'object') over.room = room;
  st.noRoom = isOff(room);
  st.noStation = isOff(room);
  st.F = RIG.fireSignal(S, emit);
  let pub = await published(S);
  const FM = S.kitchen && S.kitchen.fire && S.kitchen.fire.meta,
    soft = !!FM && FM.style === 'soft';
  const build = () => {
    const M = RIG.merge,
      D = DATA;
    let cfg, set;
    if (pub) {
      cfg = D.SETS.stall2;
      set = { ...pub, from: pub.from || 'set' };
      if (pub.rig) cfg = M(cfg, pub.rig);
      cfg = M(cfg, over);
      if (soft && cfg.soft) cfg = M(cfg, cfg.soft);
      cfg = trim(cfg);
    } else {
      cfg = D.SETS.standin;
      if (!S.kitchen) cfg = M(cfg, D.BARE);
      set = { from: 'stand-in', lights: D.STANDIN };
      cfg = M(cfg, over);
    }
    const R = RIG.makeRig(cfg, st.F, set);
    st.cfg = cfg;
    st.rig = R;
    const G = R.C.grade || {};
    FIN.hold = G.hold || 0;
    FIN.shoulder = G.shoulder || 0;
    FIN.keep = G.keep || 0;
    return R;
  };
  build();
  st.on = true;
  st.mode = 'on';
  FIN.O = S.kitchen && S.kitchen.O;
  let apply0 = ROOM.joinStation(S, st),
    apply1 = STALL.joinStall(S, st);
  const apply = () => {
    const G = st.on ? st.rig.C.grade || {} : {};
    FIN.hold = G.hold || 0;
    FIN.shoulder = G.shoulder || 0;
    FIN.keep = G.keep || 0;
    FIN.exposure = st.on && st.rig.C.fire.adapt > 0 ? st.rig.exposure : null;
    {
      const R = st.rig;
      FIN.flare = st.on && G.keep > 0 ? (t) => Math.min(1, R.F.after(t) * 2.5) : null;
      FIN.tone = G.tone ? { ...TONE, ...G.tone } : null;
      FIN.level = (t) => R.level(t) * 1.3;
    }
    apply0();
    apply1();
  };
  apply();
  let checked = pub;
  const sync = () => {
    if (S.practicals && S.practicals !== checked && typeof S.practicals === 'object') {
      checked = pub = Array.isArray(S.practicals) ? { lights: S.practicals } : S.practicals;
      build();
      apply();
    }
    return st.rig;
  };
  Object.defineProperties(
    st,
    Object.getOwnPropertyDescriptors({
      lights: (t) => sync().lights(t),
      fire: (t) => {
        const R = sync();
        return (st.stallOn && st.setFire && st.setFire(t)) || (R.shared || R.fire)(t);
      },
      level: (t) => Math.min(1, sync().level(t)),
      exposure: (t) => sync().exposure(t),
      ambient: (t) => sync().ambient(t),
      at: (p, t = 0) =>
        sync()
          .lights(t)
          .reduce(
            (s, l) => RIG.add(s, RIG.irradiance(l.cone ? { ...l, co: Math.cos(l.cone), ci: Math.cos(l.inner) } : l, p)),
            [0, 0, 0],
          ),
      refresh: async () => {
        pub = checked = await published(S);
        if (S.practicals && typeof S.practicals === 'object') checked = S.practicals;
        build();
        apply();
        return st;
      },
      get gain() {
        return sync().gain;
      },
      get wb() {
        return sync().wb;
      },
      get from() {
        return sync().from;
      },
      get mirror() {
        return st.mirrorApi || null;
      },
      get key() {
        const k = sync().key;
        return k ? k.id : null;
      },
    }),
  );
  if (S.practicals && typeof S.practicals === 'object') checked = S.practicals;
  S.lightRig = st;
  let air = null,
    mirror = null,
    rt0 = null;
  const makePasses2 = async (host) => {
    try {
      air = await AIR.makeAir(host, st);
      if (rt0) air.resize(...rt0);
    } catch (e) {
      air = null;
      console.warn('light: air unavailable (' + e.message + ')');
    }
    try {
      mirror = await MIRROR.makeMirror(host, st);
    } catch (e) {
      mirror = null;
      console.warn('light: reflections unavailable (' + e.message + ')');
    }
  };
  (S.sceneExt ||= {}).light = {
    order: 1000,
    passes: [
      async (host) => {
        st.adopt(host.L);
        sync();
        st.host = host;
        const c = st.rig.C.room;
        if (!review && !dev && (st.noRoom || c === 0 || (c && c.on === 0))) return null;
        try {
          return await ROOM.makeRoomPass(host, st);
        } catch (e) {
          console.warn('light: room pass unavailable (' + e.message + ')');
          return null;
        }
      },
      async (host) => {
        st.host = host;
        sync();
        if (st.noRoom || (!review && !dev && !st.rig.C.air && !st.rig.C.mirror)) return null;
        apply1();
        await makePasses2(host);
        let filled = null,
          fv = -1,
          n = 0;
        const fillAll = (e) => {
          for (const t of mirror.cubes()) mirror.fill(e, t);
          filled = st.rig;
          fv = mirror.key ? mirror.key() : 0;
        };
        const stale = () => filled !== st.rig || fv !== (mirror.key ? mirror.key() : 0);
        return {
          name: 'light-air',
          order: -1,
          studio: false,
          resize(w, h, rt) {
            rt0 = [w, h, rt];
            if (air) air.resize(w, h, rt);
          },
          frame(e) {
            if (mirror && n > 0 && stale() && mirror.on()) fillAll(e);
          },
          afterMain(e) {
            n++;
            if (mirror && (n <= 2 || stale()) && mirror.on()) fillAll(e);
          },
          volume(e, t, cam, F) {
            if (air) air.volume(e, t, cam, F);
          },
        };
      },
    ],
  };
  st.bind = async ({ d, S, opts, host }) => {
    st.hctx = { d, S, opts, host };
    if (!pub) {
      pub = await published(S);
      if (pub) {
        build();
        apply();
      }
    }
  };
  st.setupMs = performance.now() - t0;
}
