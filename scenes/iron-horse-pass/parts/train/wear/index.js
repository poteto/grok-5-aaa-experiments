//
//
//
//
//
//
//
//
//
//
import { WEAR, WEAR_LOCO } from '../../../lib/wear/switch.js';
import { LOCO as L } from '../model/locoSpec.js';
import { K } from '../hero/locoMap.js';
import * as body from './body/index.js';
import * as gear from './gear/index.js';
import * as mach from './mach/index.js';
import * as hq from '../haul/loco/index.js';
import * as t2l from '../../../core/tex2/loco/index.js';
const MODS = [
  WEAR.loco && WEAR_LOCO.body && body,
  WEAR.loco && WEAR_LOCO.gear && gear,
  WEAR.loco && WEAR_LOCO.mach !== false && mach,
].filter(Boolean);
if (WEAR.loco) MODS.push(hq);
t2l.attach(MODS, hq);
const SPLIT = `fn wGear(mid: u32, sub: u32, tg: u32, bi: u32, vp: vec3f) -> bool {
  if (bi != 0u && bi < 37u) { return true; }
  if (tg == ${K.shell}u || tg == ${K.fire}u || tg == ${K.stay}u || mid == 1u || tg == ${K.letter}u) { return false; }
  if (tg == ${K.pump}u || tg == ${K.cool}u) { return true; }
  if (mid == 0u) { return (tg == ${K.lag}u || tg == ${K.seam}u) && vp.y < 1.7 && -vp.x < 5.0; }
  return vp.y < ${(L.runY - 0.08).toFixed(3)};
}`;
export async function wearLoad(ctx, dev) {
  const out = { bindings: [], res: [], ups: [] };
  const all = await Promise.all(
    MODS.map((m) =>
      Promise.resolve()
        .then(() => m.load?.(ctx, dev))
        .catch((e) => {
          console.warn('train: wear unavailable', e?.message || e);
          return null;
        }),
    ),
  );
  for (const r of all)
    if (r) {
      out.bindings.push(...(r.bindings || []));
      out.res.push(...(r.res || []));
      if (r.update) out.ups.push(r.update);
    }
  return out;
}
const all = (k) => MODS.map((m) => m[k]?.() || '').join('\n');
export function wearSrc(code) {
  if (!MODS.length) return code;
  for (const m of MODS) {
    for (const [a, b] of Object.entries(m.patch || {})) {
      if (!code.includes(a)) console.warn('train: wear patch missed', a.slice(0, 60));
      code = code.replace(a, () => b);
    }
    if (m.edit) code = m.edit(code);
  }
  const s = all('surf'),
    l = all('light'),
    p = all('post');
  if (s) code = code.replace('  gm.n = normalize(rlXd(B, gm.n));', () => `${s}\n  gm.n = normalize(rlXd(B, gm.n));`);
  if (l) code = code.replace('  var c = hlShade(i.wp, ng);', () => `${l}\n  var c = hlShade(i.wp, ng);`);
  if (p) code = code.replace('  var c = hlShade(i.wp, ng);', () => `  var c = hlShade(i.wp, ng);\n${p}`);
  code = hq.wrap(code, s, l, p);
  if (t2l.live()) return t2l.wrap(code + '\n' + SPLIT + '\n' + all('src'));
  return code + '\n' + SPLIT + '\n' + all('src');
}
