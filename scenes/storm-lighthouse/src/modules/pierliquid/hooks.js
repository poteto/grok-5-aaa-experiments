import { plumeMuted, inPier, isOff, PIER } from './pier.js';
import { TUNE } from './tune.js';

export const caught = { code: null, res: null, layout: null, entries: null };

export function mendSea(code) {
  const open = '  if (fxMix < 0.999) {\n',
    shut = '  }\n  if (fxMix > 0.0) {';
  if (typeof code !== 'string') return code;
  const a = code.indexOf(open),
    b = a < 0 ? -1 : code.indexOf(shut, a);
  if (b < 0) return code;
  const after = code.slice(b);
  let lift = '';
  const body = code.slice(a + open.length, b).replace(/^ {2}.*$/gm, (line) =>
    line.replace(/\bvar (lq\w+) = ((?:vec[234]f\()?[-\d., ]+\)?);/g, (m, v, init) => {
      if (!new RegExp(`\\b${v}\\b`).test(after)) return m;
      lift += `  ${m}\n`;
      return `${v} = ${init};`;
    }),
  );
  return lift ? code.slice(0, a) + lift + open + body + after : code;
}

export function pierHookSea(Cls) {
  const P = Cls?.prototype;
  if (!P?.init || P.__pierHooked) return;
  P.__pierHooked = true;
  const init = P.init;
  P.init = async function (ctx, ...r) {
    const dev = ctx.device,
      groups = new Map(),
      make = dev.createBindGroup;
    const own = Object.hasOwn(dev, 'createBindGroup');
    const c = Object.create(ctx);
    Object.defineProperty(c, 'shader', {
      value: (code, label) => {
        if (label === 'parcelSurface') caught.code = code = mendSea(code);
        return ctx.shader(code, label);
      },
    });
    dev.createBindGroup = function (d) {
      const g = make.call(this, d);
      groups.set(g, d);
      return g;
    };
    const lays = new Map(),
      makeL = dev.createBindGroupLayout,
      ownL = Object.hasOwn(dev, 'createBindGroupLayout');
    dev.createBindGroupLayout = function (d) {
      const l = makeL.call(this, d);
      if (d?.entries)
        lays.set(
          l,
          [...d.entries].map((e) => ({ ...e })),
        );
      return l;
    };
    try {
      return await init.call(this, c, ...r);
    } finally {
      if (own) dev.createBindGroup = make;
      else delete dev.createBindGroup;
      if (ownL) dev.createBindGroupLayout = makeL;
      else delete dev.createBindGroupLayout;
      const back = () => {
        if (this.ctx === c) this.ctx = ctx;
      };
      back();
      queueMicrotask(back);
      const d = groups.get(this.drawBG);
      if (d) {
        caught.layout = d.layout;
        caught.entries = lays.get(d.layout) || null;
        caught.res = [...d.entries]
          .sort((a, b) => a.binding - b.binding)
          .map((e) => (e.resource.buffer instanceof GPUBuffer && !e.resource.offset ? e.resource.buffer : e.resource));
      }
    }
  };
}

let surgeSrc = null;
export async function pierSurgeLoad() {
  if (!surgeSrc)
    try {
      surgeSrc = await import('../../station/surge/shaders.js');
    } catch {
      surgeSrc = {};
    }
  return surgeSrc;
}
export function pierSurgeState(sg) {
  if (!sg) return null;
  if (sg.pierSurge) return sg.pierSurge;
  for (const k of ['reachSurge', 'liquidSeam']) if (sg[k]?.code && sg[k].layout) return sg[k];
  const S = surgeSrc;
  if (!S?.UBI || !S.STATE || !sg.D || !sg.V || !sg.kit) return null;
  try {
    const layout = sg.kit.layout(['u', 'r', 'r', 's2', 's2'], GPUShaderStage.COMPUTE);
    return (sg.pierSurge = { layout, code: S.UBI(sg.D, sg.V) + S.STATE });
  } catch {
    return null;
  }
}

const wrapT = (t) => ((t % 24) + 24) % 24;
const relT = (t, t0) => wrapT(t - t0 + 12) - 12;
const fullList = (o, re) => {
  const k = Object.keys(o).find((k) => re.test(k) && Array.isArray(o[k]));
  return k ? o[k] : null;
};

export function pierMutePlume(ctx, live) {
  const sp = ctx.module?.('spray'),
    G = sp?.G,
    box = TUNE.box;
  if (!box || !G?.chunks || !G.list || !sp.drawVolume) return null;
  const D = G.data,
    drop = new Uint8Array(G.count);
  const inside = (x, z, pad) => x > box[0] - pad && x < box[2] + pad && z > box[1] - pad && z < box[3] + pad;
  const near = (x, z, t) => Math.abs(relT(t, PIER.hit + 0.3)) < 2.5 && Math.hypot(x - PIER.at[0], z - PIER.at[1]) < 40;
  for (const c of fullList(sp, /^__\w*chunks$/i) || G.chunks)
    for (let g = c.g0; g < c.g1; g++) {
      const o = g * 32,
        x = D[o],
        z = D[o + 2],
        t = c.tRef + D[o + 3],
        a = relT(t, 0.9);
      if (c.always ? inside(x, z, 0) : (near(x, z, t) && D[o + 16] > 0.05) || (inside(x, z, 4) && a > -9 && a < 3.8))
        drop[g] = 1;
    }
  const memo = new WeakMap();
  const once = (src, f) => {
    if (!src) return src;
    let v = memo.get(src);
    if (!v) memo.set(src, (v = f(src)));
    return v;
  };
  const build = (src) => {
    const list = new Uint32Array(G.list.length),
      chunks = [];
    let w = 0;
    const copy = (a, b) => {
      const s = w;
      for (let i = a; i < b; i++) if (!drop[G.list[i] >>> 14]) list[w++] = G.list[i];
      return [s, w];
    };
    for (const c of src) {
      const [h0, h1] = copy(c.h0, c.h1),
        [m0, m1] = copy(c.m0, c.m1),
        [l0, l1] = copy(c.l0, c.l1),
        k = h1 - h0 + m1 - m0 + l1 - l0;
      if (k) chunks.push({ ...c, h0, h1, m0, m1, l0, l1, n: k });
    }
    return { ...G, list, chunks };
  };
  const keep = (gs) => gs.filter((g) => !near(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t));
  const orig = sp.drawVolume;
  sp.drawVolume = function (enc, fr, e) {
    if (!live(fr)) return orig.call(this, enc, fr, e);
    const g0 = this.G,
      p0 = this.plan?.greats;
    this.G = once(g0.chunks, build);
    if (p0) this.plan.greats = once(p0, keep);
    try {
      return orig.call(this, enc, fr, e);
    } finally {
      this.G = g0;
      if (p0) this.plan.greats = p0;
    }
  };
  return () => {
    sp.drawVolume = orig;
  };
}
export { plumeMuted };

export function pierClearSeaFx(sea, seam, patches) {
  if (typeof sea?.fxSuppress !== 'function' || typeof sea.prepare !== 'function' || !seam?.meta?.rect) return null;
  const r = seam.meta.rect,
    eng = seam.ctx.engine;
  const mine = [];
  const others = () => (Array.isArray(sea.fx?.sup) ? sea.fx.sup : []).filter((p) => !p.__pier);
  const prep = sea.prepare,
    own = Object.hasOwn(sea, 'prepare');
  let was = null,
    gone = false;
  const wrapped = function (enc, fr, ...rest) {
    if (fr && fr === eng.currentFrame && !gone) {
      const c = seam.cfg || {},
        k = (sea.look?.fxJoin ?? 1) * (c.fxJoin ?? 1),
        here = inPier(fr, eng);
      const w =
        seam.ready && here && !isOff(eng, 'pierliquidSeam') && !eng.off?.has('sea') && !eng.hidden?.has('pier.seam')
          ? Math.max(0, Math.min(1, (+seam.envelope(fr) || 0) * k))
          : 0;
      const want = patches
        ? patches(c, fr)
        : [
            {
              x: (r[0] + r[2]) / 2,
              z: (r[1] + r[3]) / 2,
              hx: (r[2] - r[0]) / 2,
              hz: (r[3] - r[1]) / 2,
              feather: c.fxFeather ?? 20,
              crest: c.fxCrest ?? 1,
              foam: c.fxFoam ?? 1,
            },
          ];
      let changed = want.length !== mine.length;
      mine.length = want.length;
      want.forEach((p, i) => {
        mine[i] ||= { __pier: true };
        Object.assign(mine[i], { angle: 0, clear: 0 }, p, { shot: PIER.shot, w: w * (p.k ?? 1) });
      });
      const on = w > 0;
      const flip = was !== null && on !== was && here;
      was = here ? on : null;
      const list = sea.fx?.sup;
      if (flip || changed || !Array.isArray(list) || mine.some((p) => !list.includes(p)))
        sea.fxSuppress([...mine, ...others()], flip);
    }
    return prep.call(this, enc, fr, ...rest);
  };
  sea.prepare = wrapped;
  return () => {
    gone = true;
    mine.forEach((p) => (p.w = 0));
    sea.fxSuppress(others());
    if (sea.prepare === wrapped) {
      if (own) sea.prepare = prep;
      else delete sea.prepare;
    }
  };
}

const COVE_OFF = ['liquid', 'liquid.sea'];
const DRAWS = ['drawVolume', 'drawWater', 'drawTransparent', 'drawPostTransparent', 'drawOpaque', 'drawPostTAA'];
const foreign = (m) => {
  const id = String(m?.constructor?.id || '');
  return (
    !m?.__pierGate &&
    !id.startsWith('pier.') &&
    !id.startsWith('reach.') &&
    /liquid/i.test(id + ' ' + (m?.constructor?.name || ''))
  );
};
const forPier = (o) => (o?.site?.id ?? o?.L?.site?.id ?? o?.cache?.manifest?.site?.id) === PIER.shot;

export function pierHoldCove(sea, seam) {
  const eng = seam?.ctx?.engine;
  if (!eng || typeof sea?.prepare !== 'function') return null;
  let gone = false,
    seen = -1;
  const undo = [];
  const hold = (fr) =>
    !gone &&
    !!fr &&
    inPier(fr, eng) &&
    seam.ready &&
    seam.cfg?.holdCove !== false &&
    !isOff(eng, 'pierliquidSeam') &&
    !eng.hidden?.has('pier.seam') &&
    seam.envelope(fr) > 0;
  const idle = (f) => {
    const o = eng.off,
      added = o ? COVE_OFF.filter((k) => !o.has(k)) : [];
    added.forEach((k) => o.add(k));
    try {
      return f();
    } finally {
      added.forEach((k) => o.delete(k));
    }
  };
  const wrap = (obj, k, make) => {
    const orig = obj[k],
      own = Object.hasOwn(obj, k);
    if (typeof orig !== 'function') return;
    const w = make(orig);
    obj[k] = w;
    undo.push(() => {
      if (obj[k] === w) {
        if (own) obj[k] = orig;
        else delete obj[k];
      }
    });
  };
  const scan = () => {
    const mods = eng.modules || [];
    if (mods.length === seen) return;
    seen = mods.length;
    for (const m of mods) {
      if (m.__pierHeld || !foreign(m) || forPier(m)) continue;
      m.__pierHeld = true;
      undo.push(() => {
        delete m.__pierHeld;
      });
      wrap(
        m,
        'prepare',
        (f) =>
          function (enc, fr, ...r) {
            if (!hold(fr)) return f.call(this, enc, fr, ...r);
            const L = this.L && typeof this.L.active === 'boolean' ? this.L : null;
            if (L) {
              L.active = false;
              if ('weight' in L) L.weight = 0;
              return;
            }
            const out = idle(() => f.call(this, enc, fr, ...r));
            if (this.state && typeof this.state.active === 'boolean') this.state.active = false;
            return out;
          },
      );
      for (const k of DRAWS)
        wrap(
          m,
          k,
          (f) =>
            function (...a) {
              if (!hold(eng.currentFrame)) return f.apply(this, a);
              if (this.L && typeof this.L.active === 'boolean') return;
              const __h = this.handoff;
              const out = idle(() => f.apply(this, a));
              if (__h === 'auto' && this.handoff === 'none' && eng.speedLoadFold?.keep && this.seam?.configure) {
                this.seam.configure({ handoff: 'auto' });
                this.handoff = 'auto';
              }
              if (this.state && typeof this.state.active === 'boolean') this.state.active = false;
              return out;
            },
        );
    }
  };
  const hung = () =>
    Object.values(Object.getOwnPropertyDescriptors(sea))
      .map((d) => d.value)
      .filter(
        (v) =>
          v &&
          typeof v === 'object' &&
          !Array.isArray(v) &&
          v.look &&
          typeof v.look === 'object' &&
          'on' in v.look &&
          typeof v.update === 'function' &&
          (v === sea.lqs || 'site' in v || typeof v.weight === 'function'),
      );
  let att = null;
  wrap(
    sea,
    'prepare',
    (f) =>
      function (enc, fr, ...r) {
        if (gone || !fr || fr !== eng.currentFrame) return f.call(this, enc, fr, ...r);
        scan();
        if (!hold(fr)) return f.call(this, enc, fr, ...r);
        att ||= hung();
        if (att.some(forPier)) return f.call(this, enc, fr, ...r);
        const was = att.map((v) => v.look.on);
        att.forEach((v) => {
          v.look.on = typeof v.look.on === 'boolean' ? false : 0;
        });
        try {
          return idle(() => f.call(this, enc, fr, ...r));
        } finally {
          att.forEach((v, i) => {
            v.look.on = was[i];
          });
        }
      },
  );
  const off = () => {
    gone = true;
    undo.reverse().forEach((u) => u());
    undo.length = 0;
  };
  Object.defineProperty(off, 'held', { get: () => hold(eng.currentFrame) && !(att || []).some(forPier) });
  return off;
}

export async function pierAfter(m, ctx, part) {
  try {
    pierControls(m, ctx, part);
  } catch (e) {
    console.warn('[pierliquid] controls skipped', e);
  }
  if (part === 'seam' && m.ready && m.sea && typeof m.envelope === 'function' && !m.pierJoined) {
    m.pierJoined = true;
    try {
      m.unFx = pierClearSeaFx(m.sea, m, m.fxPatches ? (c, fr) => m.fxPatches(c, fr) : null);
    } catch (e) {
      console.warn('[pierliquid] sea clearing skipped', e);
    }
    try {
      m.unHold = pierHoldCove(m.sea, m);
    } catch (e) {
      console.warn('[pierliquid] cove hold skipped', e);
    }
    const d = m.dispose;
    m.dispose = function (...a) {
      this.unFx?.();
      this.unHold?.();
      return d?.apply(this, a);
    };
  }
}

export class PierJoin {
  static id = 'pier.join';
  static needs = ['core.sea', 'spray', 'ocean'];
  order = 10.7;
  async init(ctx) {
    const seam = ctx.services?.pierSeam?.module;
    if (seam?.ready || TUNE.mute === false) return;
    const eng = ctx.engine;
    const mine = () => (eng.modules || []).filter((m) => m.__pierGate);
    this.undo = pierMutePlume(
      ctx,
      (fr) =>
        inPier(fr, eng) &&
        !isOff(eng) &&
        mine().some(
          (m) =>
            !isOff(eng, m.__pierGate.keys) &&
            m.ready !== false &&
            m.enabled !== false &&
            !eng.hidden?.has(m.constructor.id),
        ),
    );
  }
  dispose() {
    this.undo?.();
  }
}

const CONTROLS = {
  mist: {
    off: 'pierliquidMist',
    knobs: [
      ['burst', 'look', 'ending', 'k'],
      ['mist', 'look', 'ending', 'k'],
    ],
  },
  runoff: {
    off: 'pierliquidRunoff',
    knobs: [['surface', 'look', 'runoff', 'k']],
    or: [
      ['surface', 'sheets', 'pour', 'k'],
      ['surface', 'sheets', 'splash', 'k'],
      ['surface', 'sheets', 'run', 'k'],
      ['surface', 'look', 'boil', 'k'],
      ['surface', 'look', 'lace', 'k'],
    ],
  },
  wet: {
    off: 'pierliquidWet',
    knobs: [
      ['surface', 'look', 'wetK', 'k'],
      ['wet', 'look', 'strength', 'k'],
    ],
  },
};
const knobSet = (m, where) => (where === 'sheets' ? m.sheets?.look : m.look);
function pierControls(m, ctx, part) {
  const L = (ctx.services.pierliquid ||= {});
  const C = (L.controls ||= { mist: 1, runoff: 1, wet: 1, ...(TUNE.controls || {}) });
  const mine = [];
  for (const [name, c] of Object.entries(CONTROLS)) {
    let list = (TUNE.knobs?.[name] || c.knobs).filter(
      (k) => k[0] === part && typeof knobSet(m, k[1])?.[k[2]] === 'number',
    );
    if (!list.length && c.or) list = c.or.filter((k) => k[0] === part && typeof knobSet(m, k[1])?.[k[2]] === 'number');
    for (const [, where, knob, how = 'k'] of list)
      mine.push({
        name,
        off: c.off,
        o: knobSet(m, where),
        knob,
        how,
        base: knobSet(m, where)[knob],
        set: knobSet(m, where)[knob],
      });
  }
  if (!mine.length) return;
  const apply = () => {
    for (const q of mine) {
      if (q.o[q.knob] !== q.set) q.base = q.o[q.knob];
      const s = ctx.engine?.off?.has(q.off) ? 0 : Math.max(0, +(C[q.name] ?? 1) || 0);
      q.set = q.o[q.knob] =
        q.how === 'off' ? (s > 0 ? q.base : 0) : q.how === 'up' ? (s > 0 ? q.base * Math.max(1, s) : 0) : q.base * s;
    }
  };
  const prep = m.prepare;
  m.prepare = function (...a) {
    apply();
    return prep?.apply(this, a);
  };
  apply();
}
