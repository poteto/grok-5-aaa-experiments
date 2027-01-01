import * as m from './deepen.js';
export function deepen(r, sun, k, o = {}) {
  const c = typeof k === 'number' ? { k } : k || {},
    col = o.col || {};
  if (col.ground || !r.x) return r;
  const g = { ...c, ...((c.by || {})[o.gen] || {}), ...((c.form || {})[col.form] || {}) };
  const s = (g.k ?? 0) * ((o.src || r).deepen === false ? 0 : ((o.src || r).deepen ?? 1));
  if (s > 0) m.deepen(r, sun, s, { ...(g.opts || {}), col, levels: false, src: o.src });
  const key = col.film ? 'film' + col.shot : col.cam,
    T = { ...(c.trim || {}), ...(g.trim || {}) };
  const gain = (g.gain ?? 1) * (T[key] ?? (col.film ? T.film : T.tour) ?? 1),
    con = (g.con ?? 1) * ((c.calm || {})[key] ?? 1);
  if (gain !== 1 || con !== 1) {
    const X = r.x;
    for (let i = 0; i < X.length; i += 4)
      for (let j = 0; j < 2; j++) {
        let v = (128 + (X[i + j] - 128) * con) * gain;
        if (v > 200) v = 200 + 55 * (1 - Math.exp((200 - v) / 55));
        X[i + j] = Math.max(0, Math.round(v));
      }
  }
  return r;
}
