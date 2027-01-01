import * as X0 from './outcrop.js';
import * as X1 from './skerry.js';
import * as X2 from './islets.js';
import * as X3 from './shore.js';
import * as X4 from './dress.js';
import * as X5 from './inland/index.js';
import * as X6 from './formation.js';

export const EXTRAS = [X0, X1, X2, X3, X4, X6, X5];

export const EXTRA_NAMES = ['outcrop', 'skerry', 'islets', 'shore', 'dress', 'formation', 'inland'];
export function dropExtras(off) {
  for (let i = EXTRAS.length - 1; i >= 0; i--)
    if (off === 'all' || (off || []).includes(EXTRA_NAMES[i])) {
      EXTRAS.splice(i, 1);
      EXTRA_NAMES.splice(i, 1);
    }
}
import * as G_harbour from './harbour/index.js'; //glue
EXTRAS.push(G_harbour);
EXTRA_NAMES.push('harbour'); //glue
import * as G_aerial from './aerial/index.js'; //glue
EXTRAS.push(G_aerial);
EXTRA_NAMES.push('aerial'); //glue
