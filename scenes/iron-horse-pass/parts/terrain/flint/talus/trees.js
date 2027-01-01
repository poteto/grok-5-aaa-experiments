//
//
//
export async function forestHook() {
  try {
    const m = (await import('../../../forest/index.js')).default;
    return m && typeof m.init === 'function' && !Object.isFrozen(m) ? m : null;
  } catch (e) {
    return null;
  }
}

export function plantInForest(m, spots) {
  if (!m || !spots.length) return false;
  m.talusSpots = spots;
  if (m.talusHook) return true;
  const init = m.init;
  const wrapped = function (c, ...a) {
    let r,
      undo = null;
    //
    r = init.call(this, c, ...a);
    try {
      undo = hook(c, m.talusSpots);
    } catch (e) {}
    return Promise.resolve(r).finally(() => {
      try {
        undo && undo();
      } catch (e) {}
    });
  };
  m.init = wrapped;
  if (m.init !== wrapped) return false;
  m.talusHook = true;
  return true;
}

function hook(ctx, spots) {
  if (!ctx || !spots || !spots.length || !Object.isExtensible(ctx)) return null;
  const prev = Object.getOwnPropertyDescriptor(ctx, 'forest');
  if (prev && !prev.configurable) return null;
  if (prev && !prev.set) {
    if (prev.value) add(ctx, prev.value, spots);
    return null;
  }
  let val,
    live = true;
  const plain = (v) =>
    Object.defineProperty(ctx, 'forest', { value: v, writable: true, configurable: true, enumerable: true });
  Object.defineProperty(ctx, 'forest', {
    configurable: true,
    enumerable: true,
    get: () => (prev ? prev.get() : val),
    set: (v) => {
      live = false;
      if (prev) {
        Object.defineProperty(ctx, 'forest', prev);
        ctx.forest = v;
      } else {
        val = v;
        plain(v);
      }
      try {
        add(ctx, ctx.forest, spots);
      } catch (e) {
        console.warn('talus: trees skipped', e);
      }
    },
  });
  return () => {
    if (!live) return;
    live = false;
    if (prev) Object.defineProperty(ctx, 'forest', prev);
    else delete ctx.forest;
  };
}

function add(ctx, f, spots) {
  const T = f && f.trees;
  if (!Array.isArray(T) || !T.length) return;
  const tpl = {},
    best = {};
  let id = 0;
  const o = spots[0];
  for (const t of T) {
    if (t.id > id) id = t.id;
    if (
      t.skip ||
      t.hero ||
      t.ruler ||
      t.scrub ||
      t.specimen ||
      t.wall ||
      t.form !== 'normal' ||
      t.height < 5 ||
      t.height > 16
    )
      continue;
    const d = Math.hypot(t.x - o.x, t.z - o.z);
    if (!(d >= (best[t.species] ?? 1e9))) {
      best[t.species] = d;
      tpl[t.species] = t;
    }
  }
  const any = tpl.spruce || tpl.fir || tpl.pine;
  if (!any) return;
  let n = 0;
  for (const s of spots) {
    const src = tpl[s.sp] || any;
    const t = {
      ...src,
      x: s.x,
      y: s.y - 0.5,
      z: s.z,
      id: ++id,
      height: s.h,
      yaw: s.q * 6.2832,
      hue: s.q,
      radius: (src.radius || 1.5) * Math.pow(s.h / src.height, 0.72),
      openYaw: s.yaw,
      species: tpl[s.sp] ? s.sp : src.species,
      age: 0.4 + 0.3 * s.q,
      crowd: 0.25,
      vigor: 0.65 + 0.2 * s.q,
      edge: 0.8,
      lean: 0.06 + 0.06 * s.q,
      leanYaw: s.yaw,
      wall: true,
    };
    delete t.plant;
    delete t.seat;
    delete t.framing;
    if ('s2w' in t) t.s2w = 0;
    if (Number.isFinite(t.x + t.y + t.z + t.radius)) {
      T.push(t);
      n++;
    }
  }
  console.log(`talus: planted ${n} trees`);
}
