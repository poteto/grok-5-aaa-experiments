import { cutNorth, settle, repaint, vineRod } from '../gen/arch-merge.js';
import * as arch from '../gen/arch.js';
import * as ground from '../gen/ground.js';
import * as props from '../gen/props.js';
import * as blinds from '../gen/blinds.js';
import * as font from '../gen/ground-font.js';
import { shapeData } from '../gen/arch-surf.js';
import { makeRng } from '../gen/kit.js';
import * as wing from '../gen/arch-wing.js';
import * as ext from '../gen/arch-outside.js';
import { genFrame } from '../gen/arch-frame-kit.js';
const wrap = (f) => async (r, o) => settle(shapeData(await f(r, o)));
export const GENS = {
  wing: wrap(() => {
    const P = repaint(wing.buildWing(), null);
    if (wing.FLOW && P[0]) P[0].flow = wing.FLOW;
    return P;
  }),
  fountain: wrap(() => {
    const P = font.buildFountain(makeRng(42497));
    if (font.FONT_FLOW && P[0]) P[0].flow = font.FONT_FLOW;
    return P;
  }),
  frame: async (r, o) => settle(genFrame(r, o)),
  arch: async (r, o) => settle(vineRod(await arch.generate(r, o))),
  ground: wrap(async (r, o) => cutNorth(await ground.generate(r, o), -9.6)),
  props: wrap(props.generate),
  blinds: wrap(blinds.generate),
  ext: () => settle(ext.buildOutside()),
};
