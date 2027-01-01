import { SITE } from './site.js';

const rel = (a) => a - 24 * Math.floor((a + 12) / 24);
const D2R = Math.PI / 180;

const EYE = [-106, 128];

async function loadCrests(shot) {
  try {
    const { CRESTS } = await import('../../lensfx/crests.js');
    return CRESTS.filter((c) => c.view === shot && !c.ride && c.H > 0).map((c) => ({
      x: c.at[0],
      z: c.at[1],
      dx: Math.cos(c.dir * D2R),
      dz: Math.sin(c.dir * D2R),
      t: c.t,
      c: c.c,
      H: c.H,
    }));
  } catch {
    return null;
  }
}
function liveCrests(sea, shot) {
  const f = sea.fx,
    d = f?.data;
  if (!d || f.set !== shot || !(d[0] > 0)) return null;
  const out = [];
  for (let i = 0; i < Math.min(d[0], 6); i++) {
    const k = 4 + i * 16;
    if (d[k + 14] > 0.5 || !(d[k + 6] > 0)) continue;
    out.push({ x: d[k], z: d[k + 1], dx: d[k + 2], dz: d[k + 3], t: f.t - d[k + 4], c: d[k + 5], H: d[k + 6] });
  }
  return out;
}

function foreCrest(S, t) {
  const shot = S.meta.shotId || SITE.shot,
    r = S.meta.rect;
  const L = (S.fxCrests ||= liveCrests(S.sea, shot));
  if (!L?.length) return null;
  const cx = (r[0] + r[2]) / 2,
    cz = (r[1] + r[3]) / 2,
    tm = 0.5 * (S.meta.film0 + Math.min(S.meta.film1, S.meta.film0 + 4)) + S.meta.simOffset;
  let best = null,
    far = 0;
  for (const c of L) {
    const toEye = (EYE[0] - cx) * c.dx + (EYE[1] - cz) * c.dz,
      s = c.c * rel(tm - c.t);
    const at = (c.x - cx) * c.dx + (c.z - cz) * c.dz + s;
    if (toEye > 0 && at > far) {
      far = at;
      best = c;
    }
  }
  if (!best) return null;
  const s = best.c * rel(t - best.t);
  return { x: best.x + best.dx * s, z: best.z + best.dz * s, dx: best.dx, dz: best.dz };
}

export function fxPatches(S, c, fr) {
  const r = S.meta.rect,
    ins = c.fxInset || 0,
    fe = c.fxFeather ?? 16;
  const base = { feather: fe, crest: c.fxCrest ?? 1, foam: c.fxFoam ?? 1 };
  const F = c.fxGap >= 0 && fr ? foreCrest(S, fr.t) : null;
  if (!F)
    return [
      {
        ...base,
        x: (r[0] + r[2]) / 2,
        z: (r[1] + r[3]) / 2,
        hx: (r[2] - r[0]) / 2 - ins,
        hz: (r[3] - r[1]) / 2 - ins,
        angle: 0,
      },
    ];
  const ax = -F.dz,
    az = F.dx;
  let a0 = 1e9,
    a1 = -1e9,
    b0 = 1e9,
    b1 = -1e9;
  for (let i = 0; i < 4; i++) {
    const x = (i & 1 ? r[2] - ins : r[0] + ins) - F.x,
      z = (i & 2 ? r[3] - ins : r[1] + ins) - F.z;
    const a = x * ax + z * az,
      b = x * F.dx + z * F.dz;
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
  }
  const sh = 0.1 * Math.min(a1 - a0, b1 - b0);
  a0 += sh;
  a1 -= sh;
  b0 += sh;
  b1 -= sh;
  b1 = Math.max(b0 + 4, Math.min(b1, -(c.fxGap + fe)));
  const a = (a0 + a1) / 2,
    b = (b0 + b1) / 2;
  return [
    {
      ...base,
      x: F.x + ax * a + F.dx * b,
      z: F.z + az * a + F.dz * b,
      hx: (a1 - a0) / 2,
      hz: (b1 - b0) / 2,
      angle: Math.atan2(az, ax),
    },
  ];
}

export async function joinSea(sea, S) {
  const eng = S.ctx.engine,
    me = String(S.constructor.id || ''),
    shot = S.meta.shotId || SITE.shot;
  if (typeof sea.fxSuppress !== 'function' || typeof sea.prepare !== 'function') return null;
  S.fxCrests = await loadCrests(shot);
  if (S.__pierGate) return null;
  const mine = [];
  const others = () => (Array.isArray(sea.fx?.sup) ? sea.fx.sup : []).filter((p) => !p.__pier);
  const prep = sea.prepare,
    own = Object.hasOwn(sea, 'prepare');
  let was = null,
    gone = false;
  const wrapped = function (enc, fr, ...rest) {
    if (gone || !fr || fr !== eng.currentFrame) return prep.call(this, enc, fr, ...rest);
    const c = S.cfg,
      k = (sea.look?.fxJoin ?? 1) * (c.fxJoin ?? 1),
      here = (fr.shot?.id ?? shot) === shot;
    const w =
      S.ready && here && !eng.hidden?.has(me) && !eng.off?.has('sea')
        ? Math.max(0, Math.min(1, S.envelope(fr) * k))
        : 0;
    const want = S.fxPatches(c, fr);
    let changed = want.length !== mine.length;
    mine.length = want.length;
    want.forEach((p, i) => {
      mine[i] ||= { __pier: true };
      Object.assign(mine[i], { angle: 0, clear: 0 }, p, { shot, w });
    });
    const on = w > 0,
      flip = was !== null && on !== was && here;
    was = here ? on : null;
    const list = sea.fx?.sup;
    if (flip || changed || !Array.isArray(list) || mine.some((p) => !list.includes(p)))
      sea.fxSuppress([...mine, ...others()], flip);
    const api = S.api,
      act = api.active;
    api.active = () => 0;
    try {
      return prep.call(this, enc, fr, ...rest);
    } finally {
      api.active = act;
    }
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
