import { plumeMuted, inCrag, isOff, CRAG } from './crag.js';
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

export function hookSea(Cls) {
  const P = Cls?.prototype;
  if (!P?.init || P.__reachHooked) return;
  P.__reachHooked = true;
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

export function hookSurge(Cls) {
  const P = Cls?.prototype;
  if (!P?.init || P.__reachHooked) return;
  P.__reachHooked = true;
  const init = P.init;
  P.init = async function (...r) {
    let kit,
      state = null;
    Object.defineProperty(this, 'kit', {
      configurable: true,
      enumerable: true,
      get: () => kit,
      set: (k) => {
        kit = k;
        if (!k?.compute) return;
        const comp = k.compute;
        k.compute = (label, code, layout, ...rest) => {
          if (
            label === 'surgeState' ||
            (!state && typeof code === 'string' && code.includes('if (m.y >= 0) { s = st(u32(m.y)); }'))
          )
            state = { layout, code };
          return comp(label, code, layout, ...rest);
        };
      },
    });
    try {
      return await init.apply(this, r);
    } finally {
      delete this.kit;
      if (kit) this.kit = kit;
      if (state) this.reachSurge = state;
    }
  };
}

export async function surgeState(sg) {
  if (sg.reachSurge) return sg.reachSurge;
  if (sg.liquidSeam) return sg.liquidSeam;
  try {
    const S = await import('../../station/surge/shaders.js');
    if (!S.UBI || !S.STATE || !sg.D || !sg.V) return null;
    const layout = sg.kit.layout(['u', 'r', 'r', 's2', 's2'], GPUShaderStage.COMPUTE);
    return (sg.reachSurge = { layout, code: S.UBI(sg.D, sg.V) + S.STATE });
  } catch {
    return null;
  }
}

export function muted(x, z, t, big) {
  return TUNE.loadMute && globalThis.__reachliquidOn ? plumeMuted(x, z, t, big, TUNE.box) : false;
}

export function clearSeaFx(sea, seam) {
  if (typeof sea?.fxSuppress !== 'function' || typeof sea.prepare !== 'function' || !seam?.meta?.rect) return null;
  const r = seam.meta.rect,
    eng = seam.ctx.engine;
  const mine = {
    x: (r[0] + r[2]) / 2,
    z: (r[1] + r[3]) / 2,
    hx: (r[2] - r[0]) / 2,
    hz: (r[3] - r[1]) / 2,
    feather: 20,
    shot: 'crag',
    w: 0,
  };
  const others = () => (Array.isArray(sea.fx?.sup) ? sea.fx.sup : []).filter((p) => p !== mine);
  const prep = sea.prepare,
    own = Object.hasOwn(sea, 'prepare');
  let was = null;
  const wrapped = function (enc, fr, ...rest) {
    if (fr && fr === eng.currentFrame && !mine.gone) {
      const c = seam.cfg || {},
        k = (sea.look?.fxJoin ?? 1) * (c.fxJoin ?? 1);
      const w =
        seam.ready &&
        inCrag(fr, eng) &&
        !isOff(eng, 'reachliquidSeam') &&
        !eng.off?.has('sea') &&
        !eng.hidden?.has('reach.seam')
          ? Math.max(0, Math.min(1, (+seam.envelope(fr) || 0) * k))
          : 0;
      mine.w = w;
      mine.feather = c.fxFeather ?? 20;
      mine.crest = c.fxCrest ?? 1;
      mine.foam = c.fxFoam ?? 1;
      const on = w > 0;
      const flip = was !== null && on !== was && fr.shot?.id === 'crag';
      if (fr.shot?.id === 'crag') was = on;
      else was = null;
      const list = sea.fx?.sup;
      if (flip || !Array.isArray(list) || !list.includes(mine)) sea.fxSuppress([mine, ...others()], flip);
    }
    return prep.call(this, enc, fr, ...rest);
  };
  sea.prepare = wrapped;
  return () => {
    mine.w = 0;
    mine.gone = true;
    sea.fxSuppress(others());
    if (sea.prepare === wrapped) {
      if (own) sea.prepare = prep;
      else delete sea.prepare;
    }
  };
}

const COVE_OFF = ['liquid', 'liquid.sea'];
const DRAWS = ['drawVolume', 'drawWater', 'drawTransparent', 'drawOpaque', 'drawPostTAA'];
const foreign = (m) => {
  const id = String(m?.constructor?.id || '');
  return !id.startsWith('reach.') && /liquid/i.test(id + ' ' + (m?.constructor?.name || ''));
};
const forCrag = (o) => (o?.site?.id ?? o?.L?.site?.id ?? o?.cache?.manifest?.site?.id) === CRAG.shot;

export function holdCove(sea, seam) {
  const eng = seam?.ctx?.engine;
  if (!eng || typeof sea?.prepare !== 'function') return null;
  let gone = false,
    seen = -1;
  const undo = [];
  const hold = (fr) =>
    !gone &&
    !!fr &&
    seam.ready &&
    seam.cfg?.holdCove !== false &&
    inCrag(fr, eng) &&
    !isOff(eng, 'reachliquidSeam') &&
    !eng.hidden?.has('reach.seam') &&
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
      if (m.__reachHeld || !foreign(m) || forCrag(m)) continue;
      m.__reachHeld = true;
      undo.push(() => {
        delete m.__reachHeld;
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
        if (att.some(forCrag)) return f.call(this, enc, fr, ...r);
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
  Object.defineProperty(off, 'held', { get: () => hold(eng.currentFrame) && !(att || []).some(forCrag) });
  return off;
}
