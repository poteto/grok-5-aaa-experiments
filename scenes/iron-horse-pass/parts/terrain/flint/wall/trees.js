//
//
//
import { FR, wx, wz, toU, toD } from './frame.js';
import { bare } from './layout.js';
import { clamp, rng } from './util.js';
import { edgeDist } from './bound.js';

export function pickLedges(S, F, groves, light) {
  const { G, D } = S,
    { w, h, cell } = G,
    out = [],
    o = Math.max(1, Math.round(1.5 / cell));
  const at = (u, y) =>
    clamp(Math.round((y - G.y0) / cell), 0, h - 1) * w + clamp(Math.round((u - G.u0) / cell), 0, w - 1);
  (groves || []).forEach(([gu, gy, rad, count], gi) => {
    if (gu < G.u0 + 12 || gu > G.U(w - 1) - 12) return;
    const r = rng(700 + gi),
      cand = [];
    for (let u = gu - rad; u <= gu + rad; u += 0.75)
      for (let y = gy - rad * 1.4; y <= gy + rad * 1.4; y += 0.5) {
        if (y > F.top(u) - 3 || y < F.bot(u) + 6) continue;
        const k = at(u, y);
        if (k < o * w * 4 || k >= G.n - o * w * 6) continue;
        const tread = D[k - o * w] - D[k + o * w]; //
        if (tread < 2.8 || F.cw[k] > 0.3) continue;
        if (wx(u, D[k]) > -88 && y > -34) continue; //
        const d = D[k] + 0.3,
          clear = d - D[k + 5 * o * w]; //
        if (clear < 3) continue;
        const lit = light ? light.V[Math.min(G.n - 1, k + 2 * o * w)] : 1;
        cand.push({
          u,
          y,
          d,
          s: Math.min(tread, 6) * 0.5 + Math.min(clear, 6) * 0.3 + lit * 1.5 - Math.hypot(u - gu, y - gy) / rad + r(),
        });
      }
    cand.sort((a, b) => b.s - a.s);
    if (!cand.length) return;
    const c0 = cand[0],
      got = [],
      lead = r.r(6, 9);
    for (const c of cand) {
      if (got.length >= count) break;
      if (Math.hypot(c.u - c0.u, c.y - c0.y) > 6 || got.some((g) => Math.hypot(g.u - c.u, g.d - c.d) < 1.8)) continue;
      got.push(c);
      const i = got.length - 1,
        bush = i >= count;
      const th = bush ? r.r(1.8, 3) : i ? lead * r.r(0.5, 0.8) : lead;
      if (wx(c.u, c.d) > -87 && c.y + th > -26) continue;
      if (edgeDist(wx(c.u, c.d), wz(c.u, c.d)) < 4) continue;
      out.push({
        x: wx(c.u, c.d),
        y: c.y,
        z: wz(c.u, c.d),
        h: th,
        bush,
        sp: r() < 0.55 ? 'spruce' : r() < 0.6 ? 'fir' : 'pine',
        q: r(),
      });
    }
  });
  return out;
}

//
export function claimOf(C) {
  const { nx, nz, top, cell } = C,
    claim = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        t = top[k];
      if (t !== t) continue;
      const g = (q) => (q >= 0 && q < top.length && top[q] === top[q] ? top[q] : t);
      const s = Math.hypot(g(k + 1) - g(k - 1), g(k + nx) - g(k - nx)) / (2 * cell);
      claim[k] = Math.round(255 * clamp((s - 0.9) / 0.6, 0, 1));
    }
  return claim;
}

//
//
export async function plantInForest(spots) {
  if (!spots.length) return;
  try {
    const m = (await import('../../../forest/index.js')).default;
    if (!m || typeof m.init !== 'function' || Object.isFrozen(m)) return;
    m.wallSpots = spots;
    if (m.wallHook) return;
    const init = m.init;
    const wrapped = function (c, ...a) {
      let undo = null;
      try {
        undo = hook(c, m.wallSpots);
      } catch (e) {}
      const done = () => {
        try {
          undo && undo();
        } catch (e) {}
      };
      let r;
      try {
        r = init.call(this, c, ...a);
      } catch (e) {
        done();
        throw e;
      }
      return Promise.resolve(r).finally(done);
    };
    m.init = wrapped;
    if (m.init === wrapped) m.wallHook = true;
  } catch (e) {
    console.warn('wall: ledge trees unavailable', e);
  }
}
function hook(ctx, spots) {
  if (!ctx || !Array.isArray(spots) || !spots.length || ctx.forest || !Object.isExtensible(ctx)) return null;
  const prev = Object.getOwnPropertyDescriptor(ctx, 'forest');
  if (prev && (!prev.configurable || prev.get || prev.set)) return null;
  let val;
  const yawOut = Math.atan2(FR.nz, FR.nx);
  const add = (f) => {
    const T = f && f.trees;
    if (!Array.isArray(T) || !T.length) return;
    let tpl = null,
      bush = null,
      best = 1e9,
      id = 0;
    for (const t of T) {
      if (t.id > id) id = t.id;
      if (t.skip || t.hero || t.ruler || t.form !== 'normal') continue;
      if (t.scrub) {
        bush = bush || t;
        continue;
      }
      if (t.specimen || (t.species !== 'fir' && t.species !== 'spruce') || t.height < 5 || t.height > 16) continue;
      const d = Math.hypot(t.x - spots[0].x, t.z - spots[0].z);
      if (d < best) {
        best = d;
        tpl = t;
      }
    }
    if (!tpl) return;
    const topAt = ctx.terrain && ctx.terrain.rockTopAt,
      add2 = [];
    for (const s of spots) {
      const src = s.bush ? bush : tpl;
      if (!src) continue;
      const r = topAt ? topAt(s.x, s.z) : null,
        y = r != null && Math.abs(r - s.y) < 3 ? Math.min(r, s.y + 0.5) : s.y;
      const t = {
        ...src,
        x: s.x,
        y: y - 0.6,
        z: s.z,
        id: ++id,
        height: s.h,
        yaw: s.q * 6.2832,
        hue: s.q,
        radius: (src.radius || 1.5) * Math.pow(s.h / src.height, 0.72),
        openYaw: yawOut,
        wall: true,
      };
      delete t.plant;
      delete t.seat;
      delete t.framing;
      if (toU(s.x, s.z) > 4) t.ledge4 = [t.y, t.height, t.radius];
      if (!s.bush)
        Object.assign(t, { species: s.sp, age: 0.45, crowd: 0.25, vigor: 0.7, edge: 0.8, lean: 0.08, leanYaw: yawOut });
      if ('s2w' in t) t.s2w = 0;
      if (s.perch)
        Object.assign(t, {
          cls: s.h < 10.5 ? 'young' : 'open',
          wide: 1.2,
          tone: 1.08,
          s2w: 0.5,
          fill: 0.35,
          crowding: 0.4,
        });
      if (Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.z) && Number.isFinite(t.radius))
        add2.push(t);
    }
    for (const t of add2) T.push(t);
    //
    let st = f.stats;
    const tidy = () => {
      let n = 0;
      for (const t of T) {
        if (t.ledge4) {
          [t.y, t.height, t.radius] = t.ledge4;
        } else if (
          !t.skip &&
          !t.hero &&
          !t.ledge4 &&
          t.x > -110 &&
          t.x < -20 &&
          t.z > 20 &&
          t.z < 120 &&
          bare(toU(t.x, t.z), t.y, toD(t.x, t.z))
        )
          continue;
        T[n++] = t;
      }
      T.length = n;
    };
    const mine = add2.filter((t) => t.ledge4).map((t) => [t, { ...t }]);
    let gv;
    const again = () => {
      const have = new Set(T);
      for (const [t, o] of mine) {
        Object.assign(t, o);
        if (!have.has(t)) T.push(t);
      }
      tidy();
    };
    try {
      tidy();
      Object.defineProperty(f, 'stats', {
        configurable: true,
        enumerable: true,
        get: () => st,
        set: (v) => {
          st = v;
          try {
            tidy();
          } catch (e) {}
        },
      });
      Object.defineProperty(f, 'p4grove', {
        configurable: true,
        enumerable: true,
        get: () => gv,
        set: (v) => {
          gv = v;
          try {
            again();
          } catch (e) {}
        },
      });
    } catch (e) {}
  };
  let live = true;
  const restore = (v) => {
    if (!live) return;
    live = false;
    try {
      Object.defineProperty(ctx, 'forest', { value: v, writable: true, configurable: true, enumerable: true });
    } catch (e) {}
  };
  try {
    Object.defineProperty(ctx, 'forest', {
      configurable: true,
      enumerable: true,
      get: () => val,
      set: (v) => {
        val = v;
        restore(v);
        try {
          add(v);
        } catch (e) {
          console.warn('wall: ledge trees skipped', e);
        }
      },
    });
  } catch (e) {
    return null;
  }
  return () => {
    if (!live) return;
    live = false;
    if (prev) Object.defineProperty(ctx, 'forest', prev);
    else delete ctx.forest;
  };
}
