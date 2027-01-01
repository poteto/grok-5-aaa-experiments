import * as FH from '../../modules/force/hooks.js';
export const ext = {
  name: 'xforce',
  get options() {
    return FH.merged('options');
  },
  get tune() {
    return FH.merged('tune');
  },
};
