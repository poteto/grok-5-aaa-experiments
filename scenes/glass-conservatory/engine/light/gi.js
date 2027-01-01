import * as S from './gi-wgsl.js';
import { meterInit, meterResize, meterRun } from './meter.js';
import { localInit, localResize, localRun } from './local.js';
import { saveInit } from './save.js';
export const stage = {
  settings: { giR: 1.0, gi: 1.0, bounce: 2.0, giDebug: 0 },
  init({ pc, r, mk, K, HDR }) {
    mk('gtcDown', S.GTC_DOWN, HDR);
    mk('gtcCopy', S.GTC_COPY, HDR);
    meterInit(pc, r, mk, HDR);
    localInit(pc, mk, K, HDR);
    saveInit(pc, r, mk, HDR);
  },
  begin(pc, cam, t) {
    pc.heirSave?.begin(cam, t);
  },
  resize({ pc, T, w, h, ow, oh, hw, hh }) {
    pc.cz = T(hw, hh);
    pc.lit = T(w, h);
    meterResize(pc, T);
    localResize(pc, T, w, h);
  },
  run({ pc, r, E }) {
    pc.pass(E(), 'gtcDown', pc.cz, { col: r.hdrTex, ind: r.indTex });
    const gain = meterRun(pc, r, E()),
      local = pc.set.local > 0 && !pc.set.giDebug && !r.env.debugView;
    if (local) {
      const o = pc.leOut;
      pc.leOut = r.hdrTex;
      localRun(pc, E(), gain);
      pc.leOut = o;
    } else pc.pass(E(), 'gtcCopy', pc.lit, { col: r.hdrTex });
  },
};
