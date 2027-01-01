import { compose } from './compose.js';
import h0 from './bloom/index.js';
import h1 from './fore/index.js';
import h2 from './corridor/index.js';
import h3 from './palm/index.js';
import h4 from './fern/index.js';
import { plain, coded } from './skin/plain.js';
import { late as j7 } from './j7/index.js';
export default compose([
  { prepare: h0.prepare },
  { prepare: h1.prepare },
  plain({ prepare: h2.prepare, object: h2.object }),
  coded({ prepare: h3.prepare }),
  plain(h4),
  j7,
]);
