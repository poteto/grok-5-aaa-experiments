import * as optics from './optics/gen.js';
import * as atlas from './atlas/gen.js';
import * as form from './form/gen.js';
import * as fine from './fine/gen.js';
import * as palm from './palm/gen.js';
import * as fern from './fern/gen.js';
import * as bloom from './bloom/gen.js';
import * as lily from './lily/gen.js';
import * as cover from './cover/gen.js';
import * as extra from './extra/gen.js';
export const GENS = {
  ...optics.GENS,
  ...atlas.GENS,
  ...form.GENS,
  ...fine.GENS,
  ...palm.GENS,
  ...fern.GENS,
  ...bloom.GENS,
  ...lily.GENS,
  ...cover.GENS,
  ...extra.GENS,
};
