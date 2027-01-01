//
import * as skin from '../skin/index.js';
export const skinLate = true;
export const build = (ctx) => (skin.buildLate ? skin.buildLate(ctx) : {});
