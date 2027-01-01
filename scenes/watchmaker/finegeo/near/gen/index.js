import { turn } from './turn.js';
import { cut } from './cut.js';
import { watch } from './watch.js';
import { parts } from './parts.js';
import { rich } from './rich.js';
import { make } from './make.js';

export const NEEDS = {
  mesh: 'vlod/content/act/props/mesh.js',
  record: 'vlod/content/act/props/record.js',
  light: 'vlod/content/act/props/light.js',
  omake: 'vlod/content/act/props/make.js',
  oparts: 'vlod/content/act/props/parts.js',
  geo: 'forge/set/geo.js',
  shop: 'vact/triumph/kiln/shop.js',
  atlas: 'vact/triumph/atlas.js',
};

export function assemble(M, F, opts) {
  const D = { ...M, orig: { record: M.omake.record, B: M.oparts.B } };
  const L = (D.L = { fine: true, k: 1, u: 0, units: [], lv: 0, group: '' });
  L.mark = (mid, fine) => {
    const u = L.units[L.u];
    if (!u) return;
    if (mid > u.mid) u.mid = mid;
    if (fine > u.fine) u.fine = fine;
  };
  D.tagWatch = (O, m0, marks) => {
    const was = O.cur();
    const keep = O.b.m;
    for (let i = 0; i < marks.length; i++) {
      const [t, s] = marks[i];
      let u = L.watchUnits.get(s);
      if (u === undefined) {
        u = L.units.length;
        L.units.push({ fn: 'watch' + s, name: 'watch', mid: 0, fine: 0 });
        L.watchUnits.set(s, u);
      }
      O.b.m = (m0 + t) * 3;
      O.unit(u);
    }
    O.b.m = keep;
    O.unit(was);
  };
  D.watchUnit = (s) => {
    let u = L.watchUnits.get(s);
    if (u === undefined) {
      u = L.units.length;
      L.units.push({ fn: 'watch' + s, name: 'watch', mid: 0, fine: 0 });
      L.watchUnits.set(s, u);
    }
    return u;
  };
  D.turn = F.turn(D);
  D.cut = F.cut(D);
  D.rich = F.rich(D);
  D.turn0 = D.turn;
  D.cut0 = D.cut;
  D.turn = { ...D.turn, ...D.rich.turn };
  D.cut = { ...D.cut, ...D.rich.cut };
  D.forms = D.rich.forms();
  D.watch = F.watch(D);
  D.parts = F.parts(D);
  return F.make(D).build(opts);
}
export const FACTORIES = { turn, cut, watch, parts, rich, make };
