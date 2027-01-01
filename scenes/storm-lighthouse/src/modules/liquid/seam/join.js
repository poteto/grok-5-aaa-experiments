const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));

export function clearSeaFx(S) {
  const sea = S.sea,
    meta = S.meta;
  if (typeof sea?.fxSuppress !== 'function' || typeof sea.prepare !== 'function' || !meta?.rect) return null;
  const r = meta.rect,
    eng = S.ctx.engine,
    shot = (S.shotId ? S.shotId() : meta.shot ? 'cove' : null) || undefined;
  const lane = S.crestBox ? { ...S.crestBox, feather: 25, shot, w: 0 } : null;
  let view = null;
  if (shot) {
    const cam = [-85, 150],
      d = meta.dir || [0.975, 0.222];
    const hx = (r[2] - r[0]) / 2,
      hz = (r[3] - r[1]) / 2;
    const sx = (r[0] + r[2]) / 2 - d[0] * hx * 0.5,
      sz = (r[1] + r[3]) / 2 - d[1] * hz * 0.5;
    const L = Math.hypot(cam[0] - sx, cam[1] - sz) || 1,
      ux = (cam[0] - sx) / L,
      uz = (cam[1] - sz) / L;
    const a = Math.min(hx, hz) + Math.min(64, L * 0.4) / 2;
    view = {
      x: sx + ux * a,
      z: sz + uz * a,
      hx: Math.min(64, L * 0.4) / 2,
      hz: 45,
      angle: Math.atan2(uz, ux),
      feather: 25,
      shot,
      w: 0,
    };
  }
  const mine = [view, lane].filter(Boolean);
  if (!mine.length) return null;
  const others = () => (Array.isArray(sea.fx?.sup) ? sea.fx.sup : []).filter((p) => !mine.includes(p));
  const prep = sea.prepare,
    own = Object.hasOwn(sea, 'prepare');
  let was = null,
    gone = false;
  const wrapped = function (enc, fr, ...rest) {
    if (fr && fr === eng.currentFrame && !gone) {
      const c = S.cfg,
        k = (sea.look?.fxJoin ?? 1) * (c.fxJoin ?? 1);
      const w = S.ready && !eng.off?.has('sea') ? clamp01(S.envelope(fr) * k) : 0;
      const t = S.filmTime(fr);
      const late = S.afterAt ? S.afterAt(t) : 0;
      if (lane) {
        lane.w = w * clamp01(S.crestLife(t));
        lane.crest = lane.foam = c.fxLane ?? 1;
      }
      if (view) {
        view.w = w * clamp01(c.fxView ?? 1);
        view.crest = 1;
        view.foam = 1 - (c.fxViewBack ?? 0.5) * late;
      }
      const on = w > 0,
        inShot = !shot || !fr.shot?.id || fr.shot.id === shot;
      const flip = was !== null && on !== was && inShot;
      was = inShot ? on : null;
      const list = sea.fx?.sup;
      if (flip || !Array.isArray(list) || !mine.every((p) => list.includes(p)))
        sea.fxSuppress([...mine, ...others()], flip);
    }
    return prep.call(this, enc, fr, ...rest);
  };
  sea.prepare = wrapped;
  const undo = () => {
    gone = true;
    for (const p of mine) p.w = 0;
    sea.fxSuppress(others());
    if (sea.prepare === wrapped) {
      if (own) sea.prepare = prep;
      else delete sea.prepare;
    }
  };
  undo.patches = mine;
  return undo;
}

export const foreignLiquid = (m) => {
  const id = String(m?.constructor?.id || '');
  return (
    !!m?.__reachEngine ||
    (/^[a-z0-9_-]+\./i.test(id) && !/^liquid\./i.test(id) && /liquid/i.test(id + ' ' + (m?.constructor?.name || '')))
  );
};
