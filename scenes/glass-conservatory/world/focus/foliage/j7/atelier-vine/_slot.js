import { pieces as __hrPieces } from '../../../../heir/plant/adopt.js';

import { KNOBS, TEXTURES, layer } from './look.js';
import { added, open } from './_core.js';
import { Mesh } from '../../../../gen/kit.js';
import { build, decode, finalWind } from './baked.js';
import { expand } from './form.js';
import { views, seen } from '../geo.js';
import { pieces } from '../atelier-fern/atpiece.js';
import { LAYOUT } from './layout.js';

const off = (k) => k != null && +k === 0;

export default {
  knobs: KNOBS,
  textures: TEXTURES,
  layer,
  async last(parts, ctx) {
    const tune = ctx?.fol?.tune || ctx?.engine?.options?.tune || {};
    if (off(tune.vine_swap)) return parts;
    const B = await open('atelier-vine/growth.bin'),
      V = views(3),
      P = pieces(ctx),
      out = [],
      live = new Set();
    let edits = [],
      only = false,
      A = null;
    for (const L of [LAYOUT, globalThis.vineLayout, ctx?.engine?.vineLayout, ctx?.vineLayout])
      if (L) {
        edits = edits.concat(Array.isArray(L) ? L : L.edits || []);
        only ||= !!L.only;
      }
    if (edits.length) A = await import('./adapt.js');
    const here = P.heir ? 'heir' : 'v15',
      fits = (m) => !m.only || (m.only[0] === '!' ? m.only.slice(1) !== here : m.only === here);
    const named = new Map(B.H.plants.filter(fits).map((m) => [m.name, m]));
    const put = (name, shot, kind, root, O, gain, ph) => {
      for (const q of [...O.stems, ...O.leaves, ...O.strips]) q.ph = ph;
      const mesh = expand(O, { wind: finalWind(gain), mesh: new Mesh(8192) });
      if (mesh.ni) out.push(added(`vine-${shot}-${name}`, mesh.build(), P.own(name, kind, root)));
    };
    const grown = (name, m, e, i) => {
      try {
        const g = A.inHouse(m, e, V, P.heir ? (p) => P.clearD(p[0], p[1], p[2]) : null);
        put(
          name,
          e.shot || m?.shot || g.shot || 'clearing',
          e.kind || g.kind,
          g.root,
          g.O,
          m?.gain ?? 0.3,
          m && !e.copy ? m.ph : (i * 0.618 + 0.4) % 1,
        );
      } catch (err) {
        console.warn(`vine: ${name} skipped: ${err.message || err}`);
      }
    };
    const carry = (name, m, e, shift, i) => {
      const r = m.root || m.c,
        to = e.to && !e.from ? e.to : e.by ? [r[0] + e.by[0], r[1] + e.by[1], r[2] + e.by[2]] : r;
      put(
        name,
        e.shot || m.shot,
        m.kind || 'climber',
        to,
        A.moved(decode(B, m, shift), r, to, e.yaw || 0, e.scale || 1),
        m.gain,
        e.copy ? (i * 0.618 + 0.4) % 1 : m.ph,
      );
    };
    const apply = (name, m, e, shift, i) =>
      A.regrows(e.to && !e.from ? { ...e, to: null } : e)
        ? grown(name, m, e.to && !e.from ? { ...e, to: undefined, at: e.at || e.to } : e, i)
        : carry(name, m, e, shift, i);
    for (const m of __hrPieces(
      B.H.plants,
      { drop: ['hall-wall', 'hall-basket', 'hall-basket2', 'heir-west-column'] },
      true,
    )) {
      if (!fits(m)) continue;
      if (off(tune['vine_' + m.shot])) continue;
      if (tune.vine_only && !m.name.includes(String(tune.vine_only))) continue;
      const e = edits.find((q) => q.name === m.name && !q.copy);
      if (e?.off || (only && !e)) continue;
      if (!P.on(m.name, e ? 'both' : m.set || 'both')) continue;
      if (m.host && !live.has(m.host) && !e && !(+tune['atp_' + m.name] === 1)) continue;
      live.add(m.name);
      let shift = +(tune.vine_lod || 0);
      if (m.px) {
        const now = seen(V, m.c[0], m.c[1], m.c[2], 1, 0.3) * 1080,
          k = now / m.px;
        if (k > 2.2) shift -= 1;
        else if (k < 0.5) shift += 1;
      }
      if (e && Object.keys(e).some((k) => k !== 'name' && k !== 'on')) {
        apply(m.name, m, e, shift, 0);
        continue;
      }
      const mesh = build(B, m, shift, new Mesh(8192));
      if (mesh.ni)
        out.push(added(`vine-${m.shot}-${m.name}`, mesh.build(), P.own(m.name, m.kind || 'climber', m.root || m.c)));
    }
    edits.forEach((e, i) => {
      const m = named.get(e.name),
        name = e.copy || (!m && e.name) || (!e.name && 'grown-' + (i + 1));
      if (!name || e.off || !P.on(name, e.set || 'both')) return;
      if (m) apply(name, m, e, +(tune.vine_lod || 0), i + 1);
      else if (e.piece) grown(name, null, e, i + 1);
      else console.warn('vine: no piece ' + e.name);
    });
    return [...parts, ...out];
  },
};
