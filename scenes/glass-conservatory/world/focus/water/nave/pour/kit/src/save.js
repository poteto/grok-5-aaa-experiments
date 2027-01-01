import * as LIVE from './save-live.js';
import * as BAKE from './save-bake.js';
import * as SHADE from './save-shade.js';
const MODS = [LIVE, BAKE, SHADE];

export const SAVINGS = Object.assign({}, ...MODS.map((m) => m.SAVINGS || {}));

export function saveWanted(t = {}) {
  const all = +(t.pouropt ?? 1) !== 0 && +(t.poursave ?? 1) !== 0,
    o = {};
  for (const n in SAVINGS) o[n] = all ? +(t['poursave_' + n] ?? SAVINGS[n].def ?? 1) : 0;
  return o;
}

export function makeSave(want, ctx = {}) {
  const state = {};
  for (const n in SAVINGS) state[n] = { asked: !!want[n], on: false, what: SAVINGS[n].what };
  const S = {
    want,
    ctx,
    state,
    edits: [],
    on: (n) => !!want[n] && !!state[n] && !state[n].failed,
    val: (n) => want[n] || 0,
    ok(n) {
      if (state[n] && !state[n].failed) state[n].on = true;
      return true;
    },
    fail(n, why) {
      if (state[n]) Object.assign(state[n], { on: false, failed: true, why: String(why) });
      return false;
    },
    edit(n, label, fn) {
      if (S.on(n)) S.edits.push({ n, label, fn });
    },
    code(code, label) {
      for (const e of S.edits) {
        if (e.label !== label || !S.on(e.n)) continue;
        let c = null;
        try {
          c = e.fn(code);
        } catch (err) {
          S.fail(e.n, err);
          continue;
        }
        if (c == null) S.fail(e.n, 'shader ' + label + ' changed');
        else {
          code = c;
          S.ok(e.n);
        }
      }
      return code;
    },
    call(name, ...a) {
      for (const m of MODS) if (m[name]) m[name](S, ...a);
    },
    async acall(name, ...a) {
      for (const m of MODS) if (m[name]) await m[name](S, ...a);
    },
  };
  return S;
}
