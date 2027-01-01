import { readLilies, readShore, strip } from './read.js';
import { grow, GROW } from './grow.js';
import { eyes } from './eyes.js';
import { install } from './shade.js';
import { clearHero } from './hero.js';
import { BLOOM, petalsOf, freshen, extract } from './bloom.js';

const num = (t, k) => (t[k] != null && t[k] !== '' && Number.isFinite(+t[k]) ? +t[k] : undefined);

function oldPads(cuts) {
  const out = [];
  let n = 0;
  for (const [p, drop] of cuts) {
    const g = p.geometry,
      I = g.index,
      map = new Int32Array(drop.length).fill(-1),
      J = [];
    let m = 0;
    for (let t = 0; t < I.length; t += 3)
      if (drop[I[t]])
        for (let k = 0; k < 3; k++) {
          const v = I[t + k];
          if (map[v] < 0) map[v] = m++;
          J.push(map[v]);
        }
    if (!J.length) continue;
    const G = { index: Uint32Array.from(J) };
    for (const [k, s] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['color', 4],
      ['wind', 4],
      ['extra', 4],
    ]) {
      if (!g[k]) continue;
      const A = (G[k] = new Float32Array(m * s));
      for (let v = 0; v < map.length; v++)
        if (map[v] >= 0) for (let c = 0; c < s; c++) A[map[v] * s + c] = g[k][v * s + c];
    }
    out.push({
      name: 'hrlily-old-' + n++,
      mat: 'leaf',
      gen: 'extra',
      geometry: G,
      doubleSided: true,
      lod: false,
      hrLily: 'old',
      ...(p.occlCoded ? { occlCoded: 1 } : {}),
    });
  }
  return out;
}

export default {
  materials(M, E) {
    try {
      install(M, E);
    } catch (e) {
      if (E?.options?.tune?.hstrict) throw e;
      console.warn('heir lily surface skipped: ' + e);
    }
  },
  last(parts, ctx) {
    const E = ctx.engine,
      t = E.options?.tune || {};
    if (!E.hrLilyK) return parts;
    const t0 = performance.now(),
      K = readLilies(parts);
    if (K.pads.length < 4) return parts;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const p of K.pads) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    const shore = readShore(parts, [x0 - 0.6, z0 - 0.6, x1 + 0.6, z1 + 0.6], 0.04);
    const o = {};
    for (const k in GROW) {
      const v = num(t, 'hg_' + k);
      if (v != null) o[k] = v;
    }
    const G = grow(K, shore, eyes(), o);
    const mine = {
      name: 'hrlily-pads',
      mat: 'leaf',
      gen: 'extra',
      geometry: G.geometry,
      doubleSided: true,
      lod: false,
      hrPlantSkip: true,
      hrLily: 'new',
    };
    if (E.occl?.resp?.get('leaf')?.wrap) mine.occlCoded = 1;
    else for (let i = 3; i < G.geometry.color.length; i += 4) G.geometry.color[i] = 0.85;
    const ab = num(t, 'hl_ab'),
      extra = ab ? oldPads(K.cuts) : [],
      tint = new Map();
    if (num(t, 'hf_on') !== 0) {
      const fo = {};
      for (const k in BLOOM) {
        const v = num(t, 'hf_' + k);
        if (v != null) fo[k] = v;
      }
      const sets = petalsOf(K);
      if (ab) {
        const V =
          ab > 1
            ? [
                null,
                fo,
                { lift: 0.25, gain: 1.15, chroma: 1.3 },
                { lift: 0.7, gain: 1.4, chroma: 1.6 },
                { lift: 0.3, gain: 1.6, chroma: 1.5 },
              ]
            : [null, fo];
        sets.forEach((S, n) =>
          V.forEach((v, i) =>
            extra.push({
              name: `hrlily-fl${i}-${n}`,
              mat: 'leaf',
              gen: 'extra',
              geometry: extract(S, K.cuts.get(S.p), v),
              doubleSided: true,
              lod: false,
              hrPlantSkip: true,
              hrLily: 'fl',
              ...(S.p.occlCoded ? { occlCoded: 1 } : {}),
            }),
          ),
        );
      } else
        for (const S of sets) {
          if (!S.p.occlCoded && E.occl?.resp?.get('leaf')?.wrap) continue;
          const C = S.p.geometry.color.slice();
          freshen(S, S.p.geometry.color, C, fo);
          tint.set(S.p, C);
        }
    }
    const out = strip(parts, K.cuts).map((q, i) => {
      const C = tint.get(parts[i]);
      return C ? { ...q, geometry: { ...q.geometry, color: C } } : q;
    });
    out.push(mine, ...extra);
    E.hrLily = { stats: { ...G.stats, ms: Math.round(performance.now() - t0), live: E.hrLilyK.live } };
    E.loadLog?.push('hrLily ' + JSON.stringify(E.hrLily.stats));
    return out;
  },
  object(p, o, E) {
    if (p.hrLily && o) o.folFit = 'new';
    return o;
  },
  afterLoad(E, r) {
    const t = E.options?.tune || {},
      S = (E.hrLily ||= { stats: {} });
    if (num(t, 'hl_hero') !== 0)
      try {
        const F = E.wtrNaveFalls,
          B = F?.B?.[0];
        if (B && F.k > 0.001) {
          S.hero = clearHero(E.sim, B, {
            gap: num(t, 'hl_gap') ?? 0.04,
            width: (F.tune?.width ?? 1) * (F.knob?.(1) ?? 1),
          });
          if (S.hero) E.loadLog?.push('hrLily hero ' + JSON.stringify(S.hero));
        }
      } catch (e) {
        if (t.hstrict) throw e;
        console.warn('heir lily hero skipped: ' + e);
      }
    if (num(t, 'hl_ab')) {
      let fl = 1,
        on0 = true;
      S.show = (on) => {
        const R = r || E.renderer;
        let n = 0;
        on0 = !!on;
        for (const o of R.objects) {
          const nm = o.name || '';
          if (!/^hrlily-/.test(nm)) continue;
          o.visible = nm.startsWith('hrlily-fl')
            ? nm.startsWith(`hrlily-fl${on ? fl : 0}-`)
            : /^hrlily-old/.test(nm) !== !!on;
          n++;
        }
        if (S.hero) S.hero.on = !!on;
        if (R.gs) R.gs.fresh = true;
        R.shadowDirty = true;
        return n;
      };
      S.bloom = (i) => {
        fl = i;
        return S.show(on0);
      };
      S.show(true);
    }
  },
};
