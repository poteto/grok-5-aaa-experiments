//
import * as F from './finish.js';
export default {
  //
  setup() {
    if (F.wgsl || F.prepare) globalThis.__surfFinish = { wgsl: F.wgsl, roles: F.roles, prepare: F.prepare };
  },
};
