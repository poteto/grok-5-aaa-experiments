import { strength } from './strength.js';
import { MIX, mixOf } from './mix.js';
const ON = strength() > 0;
export function giStage(STAGE) {
  if (!ON) return;
  import('../../../works/crew/suit-dress.js')
    .then((m) => {
      if (m.DRESS) Object.assign(m.DRESS, { form: 0, occ: 0 });
    })
    .catch(() => {});
  for (const id in MIX) {
    const V = STAGE[id],
      m = mixOf(id);
    if (!V || !m) continue;
    V.lamps = [];
    V.fill = 0;
    V.partCfg = { ...V.partCfg, crew: { ...V.partCfg?.crew, cloth: { rim: 0, ...V.partCfg?.crew?.cloth } } };
    if (V.cam) V.cam = { ...V.cam, key: 0, key2: 0, keyB: 0 };
    V.grade = { ...V.grade, ...m.grade };
    V.finish = { cool: 0, offAngle: 1, form: 0 };
  }
}
