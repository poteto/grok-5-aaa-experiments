const ROCK = /rock|stone|boulder|outcrop|erratic|dress|cliff|crag/i;
const LOOSE = /gull|bird|particle|spray|foam|decal|shadow|blob|glow|halo|sky|backdrop|cloud|smoke/i;

const plain = (d) =>
  d.pass === 'opaque' &&
  d.depthWrite !== false &&
  (!d.depthCompare || d.depthCompare === 'greater-equal' || d.depthCompare === 'greater') &&
  !d.depthBias &&
  !d.depthBiasSlopeScale &&
  !d.blend &&
  (!d.pipelines || typeof d.code === 'string');

function rankOf(d, cfg) {
  if (!plain(d) || (d.order ?? 0) >= 500) return 4;
  const slot = d.slot || d.owner || '',
    label = String(d.label || d.name || '');
  if (LOOSE.test(label)) return 4;
  const cc = d.contactClass;
  if (cc === 'solid' || cc === 4) return 0;
  if (cc === 'tree' || cc === 5) return cfg.trees ? 2 : 4;
  if (slot === 'terrain' && cfg.rocks !== false && ROCK.test(label) && (cc == null || cc === 'ground' || cc === 1))
    return 1;
  if (cfg.slabs && /^set-/.test(d.owner || '') && (cc === 'ground' || cc === 1)) return 1;
  if (cfg.shrubs && (cc === 'shrub' || cc === 3)) return 3;
  if (cc != null) return 4;
  if (slot === 'buildings') return 0;
  if (slot === 'trees' && cfg.trees) return 2;
  return 4;
}

export const order = {
  install(E, r) {
    let on = true;
    const cache = new WeakMap();
    const rank = (d) => {
      let k = cache.get(d);
      if (k === undefined) cache.set(d, (k = d.owner && d.owner === E.interior?.part ? 4 : rankOf(d, r.cfg)));
      return k;
    };
    let base = null;
    const wrap = (rp, v, items, kind) => {
      if (!on || kind !== 'lit' || v.kind !== 'main' || v.bake || E.interior?.active || E.dbg)
        return base(rp, v, items, kind);
      const L = [[], [], [], [], []];
      for (const d of items) L[rank(d)].push(d);
      if (L[4].length === items.length) return base(rp, v, items, kind);
      return base(rp, v, L[0].concat(L[1], L[2], L[3], L[4]), kind);
    };
    r.late(() => {
      if (typeof E.drawList !== 'function') return r.skip('no draw list');
      base = E.drawList;
      const list = E.draws.filter((d) => d.pipeline && d.pass === 'opaque');
      const moved = list.filter((d) => rank(d) < 4);
      if (!moved.length) return r.skip('no solid draws found');
      const last = list.indexOf(moved[moved.length - 1]);
      const odd = list.slice(0, last).find((d) => !plain(d));
      if (odd) return r.skip(`${odd.name} depends on draw order`);
      E.drawList = wrap;
      r.toggle((v) => {
        on = v;
      });
      r.ok({ first: moved.map((d) => d.name) });
    });
  },
};

export const targets = {
  install(E, r) {
    const safe = new Set(r.cfg.safe || []);
    r.ok({ passes: [...safe] });
    E.dspeedNoStore = (hooks) => {
      const late = hooks.filter((h) => h.stage !== 'pre' && h.stage !== 'afterCull');
      if (!late.length) {
        r.skip('targets already plain');
        return false;
      }
      const odd = late.find((h) => !safe.has(h.name) || h.storage);
      if (odd) {
        r.skip(`${odd.name} may write the targets from compute`);
        return false;
      }
      r.ok({ passes: late.map((h) => h.name) });
      return true;
    };
  },
};

export const knobs = {
  install(E, r) {
    r.late(() => {
      const H = E.host.params,
        P = H.values;
      for (const [k, v] of Object.entries(r.cfg.from || {}))
        if (P[k] !== v) return r.skip(k in P ? `${k} is set to ${P[k]}` : `${k} does not exist`);
      let apply, info;
      if (r.cfg.level) {
        const m = E.modules.find((q) => typeof q.vkLevel === 'function');
        if (!m) return r.skip('contact shading is not installed');
        apply = (on) => m.vkLevel(on ? r.cfg.level : null);
        info = r.cfg.level;
      } else {
        const set = {},
          old = {};
        for (const [k, v] of Object.entries(r.cfg.params || {}))
          if (k in P) {
            set[k] = v;
            old[k] = P[k];
          }
        if (!Object.keys(set).length) return r.skip('none of its settings exist here');
        apply = (on) => {
          const S = on ? set : old;
          for (const k in S) {
            H.set(k, S[k]);
            if (H.defaults && k in H.defaults) H.defaults[k] = S[k];
          }
        };
        info = set;
      }
      if (r.on) apply(true);
      r.toggle(apply);
      if (r.on) r.ok(info);
      else r.idle(info);
    });
  },
};
