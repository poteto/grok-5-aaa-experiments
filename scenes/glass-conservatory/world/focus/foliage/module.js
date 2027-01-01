import { compose } from './compose.js';
import h0 from './pad/index.js';
import h1 from './bloom/index.js';
import h2 from './frond/index.js';
import h3 from './bloom2/index.js';
import skin from './skin/occl.js';
import { early as j7 } from './j7/index.js';
import { pre as heirPre } from '../../heir/index.js';
export default compose([
  { materials: skin.materials },
  h0,
  { materials: h1.materials },
  h2,
  { prepare: h3.prepare },
  j7,
  heirPre,
  { prepare: skin.prepare, object: skin.object, build: skin.build },
]);
