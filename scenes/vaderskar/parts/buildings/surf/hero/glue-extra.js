import * as A from './extra.js';
import * as B from './harbour/index.js';
export const tag = (b) => (A.tag && A.tag(b)) || (B.tag && B.tag(b));
export const plan = (...a) => {
  A.plan?.(...a);
  B.plan?.(...a);
};
export const other = (...a) => {
  A.other?.(...a);
  B.other?.(...a);
};
export const dress = (...a) => {
  A.dress?.(...a);
  B.dress?.(...a);
};
