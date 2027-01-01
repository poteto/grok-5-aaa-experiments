import { LIST, SURF } from './list.js';

const idOf = (m) => String(m.modId || m.constructor?.id || '');
const SEA = {
  'mesh-cull': 'cull',
  'soft-filter': 'filter',
  'surface-fold': 'fold',
  'skip-masks': 'masks',
  'seam-split': 'seam',
  'seam-fold': 'seam',
};

export function speedStatus(E) {
  const off = (...k) => k.some((x) => E.off?.has(x));
  const mod = (ids) => E.modules.find((m) => ids.includes(idOf(m)));
  const out = [];
  const put = (e, active, note = '') =>
    out.push({ part: e.part, liquid: e.liquid, saving: e.saving, active: !!active, note });
  for (const e of LIST) {
    try {
      if (e.kind === 'skipped') put(e, false, 'skipped at install: ' + e.why);
      else if (e.kind === 'burst') {
        const m = E.modules.find((q) => e.ids.includes(idOf(q)) && q.speedBurst) || mod(e.ids),
          X = m?.speedBurst;
        if (off('speedBurst', 'speedBurstSplat')) put(e, false, 'switched off');
        else if (!m) put(e, false, 'module not loaded');
        else if (e.own) put(e, true, "the liquid's own saving");
        else if (!X) put(e, false, 'shaders not recognised; original path');
        else if (!X.on || X.mode === 'original')
          put(e, false, 'fell back to the original passes' + (X.why ? ': ' + X.why : ''));
        else
          put(
            e,
            true,
            e.rel1
              ? 'rel1 patch'
              : (X.mode || X.kind || 'general') + ' path' + (X.mode === 'general' && X.why ? ': ' + X.why : ''),
          );
      } else if (e.kind === 'surface') {
        const m = mod(e.ids),
          st = SURF[e.liquid];
        if (off('speedSurface', 'speedSurfaceExit')) put(e, false, 'switched off');
        else if (st)
          put(
            e,
            st.rewritten.length > 0,
            `${st.rewritten.length} shaders rewritten${st.failed.length ? ', ' + st.failed.length + ' kept original' : ''}`,
          );
        else if (m?.fast) put(e, m.fast.speedSurfaceExit, 'rel1 patch');
        else put(e, m, "the liquid's own saving");
      } else if (e.kind === 'sea') {
        const W = E.modules.find((m) => idOf(m) === 'ocean')?.speedWrap,
          h = W?.handles?.[SEA[e.saving]];
        if (off('speed-sea', 'speed-sea-' + e.saving)) put(e, false, 'switched off');
        else if (!h) put(e, false, 'did not attach');
        else if (e.saving === 'surface-fold') {
          const s = h.folder?.stats || {};
          put(e, s.built > 0, `${s.built || 0} folded copies`);
        } else if (e.saving === 'seam-split') {
          const n = h.seams.filter((q) => q.X).length;
          put(e, n > 0, `${n} of ${h.seams.length} seams`);
        } else if (e.saving === 'seam-fold') {
          const n = h.seams.filter((q) => q.F).length;
          put(e, n > 0, `${n} of ${h.seams.length} seams`);
        } else put(e, true);
      } else if (e.kind === 'idle' || e.kind === 'warm') {
        const G = E.speedGate,
          g = G?.groups.find((q) => q.name === e.liquid);
        if (!g) put(e, false, 'liquid not loaded');
        else if (e.kind === 'idle')
          put(
            e,
            G.idle && g.gate && !off('speedIdle', 'speedGate'),
            g.gate
              ? 'runs only in ' + [...g.shots].join(', ') + (g.loose ? '; ' + g.loose.join(', ') + ' left running' : '')
              : 'left running',
          );
        else put(e, G.warm && G.warmed.length > 0, `${G.warmed.length} moments visited`);
      } else if (e.kind === 'station') {
        const I = E.services?.station?.surface,
          F = I?.speed,
          G = E.speedGuard;
        const lod = !!(E.services?.lod || globalThis.LOD || G?.lod);
        const away = E.modules
          .filter((m) => /lod/i.test(idOf(m)) && m.drawOpaque && !(E.gbufDrawers || []).some((g) => g.id === idOf(m)))
          .map(idOf);
        const cov = away.length
          ? `; does not cover ${away.join(', ')}, drawn outside the station's shading`
          : lod
            ? '; covers level-of-detail geometry in the G-buffer'
            : '';
        const tail = cov + (G?.notes?.length ? '; ' + G.notes.join('; ') : '');
        if (!I) put(e, false, 'station surface not found');
        else if (off('speedStation')) put(e, false, 'switched off');
        else if (e.saving === 'station-specialized-shading') {
          if (off('speedShade')) put(e, false, 'switched off');
          else if (!F) put(e, false, 'did not attach');
          else if (F.state !== 'ready') put(e, false, F.state + (F.error ? ': ' + F.error : ''));
          else if (!F.used) put(e, false, 'built but never used; the shading pass may have been replaced');
          else
            put(
              e,
              true,
              `materials ${(F.mats || []).join(', ')}; ${F.misses} of ${F.used + F.misses} frames fell back` + tail,
            );
        } else if (e.saving === 'station-shade-cache') {
          const K = F?.cache,
            Z = G?.census;
          if (off('speedCache', 'speedShade')) put(e, false, 'switched off');
          else if (G?.aside) put(e, false, 'skipped: ' + G.aside);
          else if (!K)
            put(
              e,
              false,
              F?.cacheError || (F && F.state !== 'ready' ? 'specialized shading ' + F.state : 'did not attach'),
            );
          else if (K.error) put(e, false, K.error);
          else if (E.dynamic?.list?.length) put(e, false, 'idle while engine.dynamic holds moving geometry');
          else if (!(F.mats || []).length) put(e, false, 'no material to cache');
          else if (G && /level-of-detail|held by/.test(G.idle)) put(e, false, 'live during ' + G.idle);
          else if ((E.services?.lod || globalThis.LOD)?.debug > 0 && !F.active)
            put(e, false, 'live during level-of-detail debug view');
          else if (
            !F.active &&
            G &&
            Object.entries(E.services.station.look || {}).some(([k, v]) => /dbg|debug/i.test(k) && v > 0.5)
          )
            put(e, false, 'live during a debug view');
          else if (G && /moving/.test(G.idle)) put(e, false, 'idle: ' + G.idle);
          else if (G && G.frames > 60 && !G.held) put(e, false, 'never used' + (G.idle ? ': ' + G.idle : ''));
          else if (G && G.held > 60 && G.resets > 0.8 * G.held)
            put(e, false, 'resets on nearly every frame; a light value or knob keeps changing');
          else
            put(
              e,
              K.on !== false,
              `${K.resets || 0} resets` +
                (G?.period && G.period < 8 ? `; refreshed every ${G.period} frames for animated shading` : '') +
                (Z
                  ? `; holds ${Math.round(Z.cover * 100)}% of station pixels${Z.miss.length ? ', material ' + Z.miss.join(', ') + ' stays live' : ''}`
                  : '') +
                tail,
            );
        } else if (e.saving === 'station-aniso')
          put(e, I.aniso < 8 && !off('speedAniso'), off('speedAniso') ? 'switched off' : `${I.aniso}x` + cov);
        else if (I.glowAlways && e.glow) put(e, false, 'skipped: the glow pass was changed');
        else put(e, !off('speedGlowSkip') && !I.glowAlways, off('speedGlowSkip') ? 'switched off' : '');
      } else if (e.part === 'chain') {
        const S = E.modules.filter((m) => typeof m.origDraw === 'function' && m.sea);
        const lost = S.filter((m) => S.some((q) => q !== m && q.origDraw === m.origDraw));
        if (e.saving === 'seamChain')
          put(e, !lost.length, lost.length ? 'a seam wrapper was overwritten' : `${S.length} seams chained`);
        else put(e, true, 'fixed order');
      } else {
        const f = globalThis.speedChecks?.[e.part];
        const r = f ? f(E, e) : null;
        put(e, r ? r.active : true, r ? r.note || '' : 'installed');
      }
    } catch (err) {
      put(e, false, String(err?.message || err));
    }
  }
  return out;
}

export function attachStatus(E) {
  E.speedStatus = () => speedStatus(E);
  globalThis.speedStatus = E.speedStatus;
  const bad = E.speedStatus().filter((x) => !x.active && x.note !== 'switched off' && !x.note.startsWith('skipped'));
  if (bad.length)
    console.info(
      '[speed] inactive: ' + bad.map((x) => `${x.liquid ? x.liquid + ' ' : ''}${x.saving} (${x.note})`).join('; '),
    );
}
