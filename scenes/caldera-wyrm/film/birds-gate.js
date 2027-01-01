import PLAN from './birds-plan.js';
export const owner = (shot) => PLAN.shots[shot] || PLAN.rest;

export function gate(src, part) {
  return {
    ...part,
    async init(E, film) {
      const shots = (film || E.film)?.shots || [],
        dur = E.duration || 30;
      const on = (t) => {
        const s = shots.find((q) => t >= q.start && (t < q.end || q.end >= dur - 1e-3));
        return !!s && owner(s.name) === src;
      };
      const trap = async (fn) => {
        const d = E.draw,
          p = E.pass,
          mine = [];
        E.draw = (q) => {
          mine.push(q);
          return d(q);
        };
        E.pass = (q) => {
          mine.push(q);
          return p(q);
        };
        try {
          return await fn();
        } finally {
          E.draw = d;
          E.pass = p;
          for (const q of mine) {
            const k = q.kind === 'draw' ? 'draw' : 'run',
              f = q[k];
            if (typeof f === 'function' && q.stage !== 'pre')
              q[k] = function (a, fr, ...r) {
                if (!fr || fr.t === undefined || on(fr.t)) return f.call(this, a, fr, ...r);
              };
          }
          (E.birdGate ||= {})[src] = {
            shots: shots.map((s) => s.name).filter((n) => owner(n) === src),
            passes: ((E.birdGate[src] || {}).passes || []).concat(mine.map((q) => q.name)),
          };
        }
      };
      const api = (await trap(() => part.init(E, film))) || {};
      const r = api.ready;
      if (r) api.ready = (...a) => trap(() => r.apply(api, a));
      return api;
    },
  };
}
