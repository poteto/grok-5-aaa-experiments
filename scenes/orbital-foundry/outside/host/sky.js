// The sky offered to whoever shades the steel, as `globalThis.__filmSky` and `ctx.filmSky`.
//
//
//
//
//   await sky.env(i, { width, kind: 'true' | 'staged' })   { width, height, data } RGB floats
//
//
//
//
const G = globalThis;
const within = (p, ms) => Promise.race([Promise.resolve(p), new Promise((r) => setTimeout(() => r(null), ms))]);
export const claimOf = (v) =>
  Array.isArray(v) || (v && typeof v === 'object')
    ? 'steel'
    : v === 'own' || v === true || v === 'steel'
      ? 'steel'
      : v === 'skin'
        ? 'skin'
        : null;

/*                                               */
export function steelClaim(C) {
  const of = (k) => C.built?.[k]?.steel ?? C.mods?.[k]?.steel ?? C.mods?.[k]?.default?.steel;
  return claimOf(of('skin') ?? of('steel'));
}

function bridge() {
  if (G.__filmSkyHost) return G.__filmSkyHost;
  const ids = new Map(),
    waits = new Map(),
    views = new Map(),
    claims = new Map(),
    cache = new Map(),
    byId = new Map();
  const theirs = () => {
    const s = G.__filmSky;
    return s && s !== sky ? s : null;
  };
  const gate = (i) => {
    if (!waits.has(i)) {
      let open;
      const p = new Promise((r) => (open = r));
      waits.set(i, { p, open });
    }
    return waits.get(i);
  };
  const view = async (i) => (await within(gate(i).p, 30000)) || null;
  const apply = (i) => {
    const V = views.get(i),
      c = claims.get(i) || claims.get('all');
    if (!V?.light?.leave || !c) return;
    V.steelShared = true;
    if (c.table) V.light.leave(c.table, false);
    else V.light.leave(null, true);
  };
  const env = async (i, o = {}) => {
    const V = await view(i),
      q = V?.earth?.shots?.[i];
    if (!q || !V.earth.equirect) return null;
    const w = Math.max(64, Math.min(2048, (o.width || 1024) & ~1)),
      kind = o.kind || 'staged',
      key = i + ':' + w + ':' + kind;
    if (!cache.has(key)) {
      if (kind === 'true' && V.earth.equirect.length < 3) {
        //
        const m = q.mir;
        q.mir = null;
        let p;
        try {
          p = V.earth.equirect(i, w);
        } finally {
          q.mir = m;
        }
        const g = 0.5 / (q.K?.envGain || 1);
        cache.set(
          key,
          p.then((r) => {
            if (r) for (let n = 0; n < r.data.length; n++) r.data[n] *= g;
            return r;
          }),
        );
      } else cache.set(key, V.earth.equirect(i, w, { kind }));
    }
    return cache.get(key);
  };
  const own = {
    load: async (i) => (await view(i))?.earth || null,
    has: (i) => !!views.get(i)?.earth?.shots?.[i],
    info(i) {
      const q = views.get(i)?.earth?.shots?.[i];
      if (!q?.G) return null;
      const up = Array.from(q.G.by);
      return {
        center: up.map((v) => -v),
        up,
        radius: 90 - (q.G.dip * 180) / Math.PI,
        light: Array.from(q.G.L),
        sun: Array.from(q.G.L0 || q.G.L),
        kind: 'earth',
        alt: null,
        gain: q.gain,
      };
    },
    env,
    async gpu(i) {
      const q = (await view(i))?.earth?.shots?.[i];
      if (!q) return null;
      return {
        env: q.envV,
        irr: q.irrV,
        mips: q.mips,
        size: q.K?.envSize,
        gain: q.gain / (q.K?.envGain || 1),
        staged: q.mir || null,
      };
    },
    async fill(i) {
      const r = await env(i, { width: 64, kind: 'true' });
      if (!r) return null;
      const up = views.get(i).earth.shots[i].G.by,
        D = [0, 0, 0],
        U = [0, 0, 0];
      let nd = 0,
        nu = 0;
      for (let y = 0; y < r.height; y++)
        for (let x = 0; x < r.width; x++) {
          const a = (((x + 0.5) / r.width) * 2 - 1) * Math.PI,
            b = ((y + 0.5) / r.height) * Math.PI,
            sb = Math.sin(b);
          const c = Math.cos(a) * sb * up[0] + Math.cos(b) * up[1] + Math.sin(a) * sb * up[2],
            w = sb * Math.abs(c),
            o = (y * r.width + x) * 3,
            T = c < 0 ? D : U;
          for (let k = 0; k < 3; k++) T[k] += r.data[o + k] * w;
          if (c < 0) nd += w;
          else nu += w;
        }
      return { down: D.map((v) => v / (nd || 1)), up: U.map((v) => v / (nu || 1)) };
    },
    claim(i = 'all', o = {}) {
      claims.set(i, { what: 'steel', ...o });
      for (const k of views.keys()) apply(k);
    },
    shadow: (i) => views.get(i)?.shadowView || views.get(i)?.T?.views?.shadow || null,
    attach(i, V) {
      views.set(i, V);
      apply(i);
    },
  };
  const sky = { host: true, outsideLook: true, kind: 'earth', film: null, ready: Promise.resolve() };
  for (const k of Object.keys(own)) {
    const sync = ['has', 'info', 'claim', 'shadow', 'attach'].includes(k);
    sky[k] = sync
      ? (...a) => {
          const t = theirs();
          if (k === 'claim' && !t) pending.push(a);
          return t?.[k] ? t[k](...a) : own[k](...a);
        }
      : async (i, ...a) => {
          if (!theirs()) await view(i);
          const t = theirs();
          return t?.[k] ? t[k](i, ...a) : own[k](i, ...a);
        };
  }
  const pending = [];
  /*                                                       */
  sky.index = (id) => byId.get(id) ?? sky.film?.shots?.findIndex((s) => s.id === id) ?? -1;
  G.__filmSky ||= sky;
  const idGate = (id) => {
    if (!ids.has(id)) {
      let open;
      const p = new Promise((r) => (open = r));
      ids.set(id, { p, open });
    }
    return ids.get(id);
  };
  return (G.__filmSkyHost = { sky, gate, idGate, views, byId, pending, theirs, own, early: new Map() });
}

/*                                                   */
export function skyFor(id) {
  const B = bridge();
  const ix = () => B.sky.index(id),
    at = async (k, ...a) => {
      await within(B.idGate(id).p, 30000);
      return ix() < 0 ? null : B.sky[k](ix(), ...a);
    };
  return {
    claim: (o = {}) => (ix() < 0 ? B.early.set(id, o) : B.sky.claim(ix(), o)),
    load: () => at('load'),
    info: () => B.sky.info(ix()),
    env: (o) => at('env', o),
    gpu: () => at('gpu'),
    fill: () => at('fill'),
    shadow: () => B.sky.shadow(ix()),
    get i() {
      return ix();
    },
  };
}

/*                                                                                                  */
export function bridgePasses(passes, names, id, claim) {
  const B = bridge();
  for (const n of names) {
    const f = passes[n];
    if (typeof f !== 'function') continue;
    passes[n] = async (device, c, shot, i) => {
      B.sky.film = c.film;
      B.byId.set(id, i);
      if (shot?.id) B.byId.set(shot.id, i);
      let h = null;
      try {
        h = await f(device, c, shot, i);
      } finally {
        const V = G.__outsideLook?.views?.[id] || G.__outsideLook?.views?.[shot?.id] || null,
          t = B.theirs();
        if (V) B.views.set(i, V);
        if (t) {
          for (const a of B.pending.splice(0)) t.claim?.(...a);
        } else {
          if (claim && V) B.own.claim(i, { what: claim });
          if (V) B.own.attach(i, V);
        }
        if (V || n === names[names.length - 1]) {
          const e = B.early.get(id);
          if (e) {
            B.early.delete(id);
            B.sky.claim(i, e);
          }
          B.gate(i).open(V);
          B.idGate(id).open(i);
        }
      }
      if (h && !B.theirs()) {
        const V = B.views.get(i),
          enc = h.encode;
        if (V && enc)
          h.encode = function (e, fr) {
            V.T = fr?.targets;
            return enc.call(this, e, fr);
          };
      }
      return h;
    };
  }
}
