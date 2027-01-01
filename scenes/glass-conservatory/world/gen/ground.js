import { Parts, Mesh, makeRng } from './kit.js';
import { prep } from './ground-util.js';
import { buildPaving } from './ground-pave.js';
import { buildSoil, buildPoolWater } from './ground-soil.js';
import { buildRocks } from './ground-rock.js';
import { buildApron } from './ground-apron.js';
import { buildShore } from './ground-shore.js';
import { buildCoping, fillJoints } from './ground-walk.js';
import { Field } from './ground-dress.js';
export function generate(rng = makeRng(1), opts = {}) {
  const sub = (k) => makeRng(18740 + k * 7919),
    parts = new Parts('ground');
  for (const [mat, cap] of [
    ['pave', 50000],
    ['stone', 8192],
    ['soil', 40000],
    ['rock', 50000],
  ])
    parts.m[mat] = prep(new Mesh(cap));
  const pave = buildPaving(parts, sub(1));
  const r5 = sub(5),
    coping = buildCoping(parts.get('stone'), r5, pave.cope.front, pave.cope.back);
  pave.heights = new Field(0.2, -6.5, 4.2, 9.2, 0.012).add(parts.get('pave'), pave.flagRange[0], pave.flagRange[1]);
  buildSoil(parts, { ...pave, cover: pave.relaid });
  pave.soilEnd = parts.get('soil').ni;
  const rocks = buildRocks(parts, sub(2), pave);
  fillJoints(parts.get('soil'), parts.get('rock'), r5, pave, coping);
  rocks.rocks += buildShore(parts, sub(6), pave);
  if (opts.stats) Object.assign(opts.stats, pave.stats, rocks);
  return [...parts.done(), ...[], ...buildApron(sub(4)), buildPoolWater()];
}
