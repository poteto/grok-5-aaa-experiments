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
  m.p4eastSpots = spots;
  if (m.p4eastHook) return true;
  const init = m.init;
  const wrapped = function (c, ...a) {
    let r,
      undo = null;
    //
    r = init.call(this, c, ...a);
    try {
      undo = hook(c, m.p4eastSpots);
    } catch (e) {}
    return Promise.resolve(r).finally(() => {
      try {
        undo && undo();
      } catch (e) {}
    });
  };
  m.init = wrapped;
  if (m.init !== wrapped) return false;
  m.p4eastHook = true;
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
        console.warn('p4east: trees skipped', e);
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
  //
  const tpl = {},
    near = [];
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
      t.height < 6 ||
      t.height > 24 ||
      t.species === 'snag' ||
      t.species === 'log'
    )
      continue;
    const d = Math.hypot(t.x - o.x, t.z - o.z);
    if (d < 160) near.push(t);
    if (!tpl[t.species] || d < tpl[t.species].d) tpl[t.species] = { t, d };
  }
  const any = (tpl.spruce || tpl.fir || tpl.pine)?.t;
  if (!any) return;
  const con = near.filter(
    (t) => t.species === 'spruce' || t.species === 'fir' || t.species === 'pine' || t.species === 'larch',
  );
  let n = 0;
  for (const s of spots) {
    let src = s.sp ? tpl[s.sp]?.t || any : con.length ? con[Math.floor(s.q * 7919) % con.length] : any;
    const h = s.h > 0 ? s.h : src.height * -s.h;
    const t = {
      ...src,
      x: s.x,
      y: s.y - 0.6,
      z: s.z,
      id: ++id,
      height: h,
      yaw: s.q * 6.2832,
      hue: s.q,
      radius: (src.radius || 1.5) * Math.pow(h / src.height, 0.72),
      wall: true,
      p4: true,
    };
    if (s.sp)
      Object.assign(t, {
        openYaw: s.yaw,
        age: 0.4 + 0.3 * s.q,
        crowd: 0.25,
        vigor: 0.65 + 0.2 * s.q,
        edge: 0.8,
        lean: 0.06 + 0.06 * s.q,
        leanYaw: s.yaw,
      });
    delete t.plant;
    delete t.seat;
    delete t.framing;
    if ('s2w' in t) t.s2w = 0;
    if (Number.isFinite(t.x + t.y + t.z + t.radius)) {
      T.push(t);
      n++;
    }
  }
  console.log(`p4east: planted ${n} trees`);
}
