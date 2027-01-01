import __bx from '../eng/brisk-trim-exact.js';
//
import { unpack } from '../util.js';
import { reskyEnv } from './airenv.js';
import { decodeSky } from '../light.js';
import { airBindings, airInit } from './air/host.js';
import { chasmAirFinish } from './air/chasm-air-host.js';
import { chasmLightFinish } from './air/chasm-light.js';
const FILE = 'light-air.bin';
export default {
  name: 'air',
  assets: [FILE],
  bindings: (dev, lt, eng) => airBindings(dev, eng),
  init: (eng) => chasmLightFinish(chasmAirFinish(eng, airInit(eng))),
  prepareLight(L, eng) {
    //
    if (L.mist && !eng.baking && eng.params.read('air.oldMist', 0) < 0.5) L.mist = new Float32Array(L.mist.length);
    const b = eng.xAssets?.[FILE];
    if (!b || eng.baking || eng.params.read('air.sky', 1) < 0.5) return;
    const D = unpack(b);
    if (__bx.on && __bx.airSky(L, D, eng, reskyEnv)) return;
    const top = decodeSky(D.sky, D.skyx, D.w * D.rows, D.w),
      H = D.h || L.H;
    //
    const o = new Float32Array(D.w * H * 3);
    o.set(top);
    for (let j = D.rows; j < H; j++) {
      const sj = Math.min(L.H - 1, Math.floor((j * L.H) / H));
      for (let i = 0; i < D.w; i++) {
        const a = (sj * L.W + Math.floor((i * L.W) / D.w)) * 3,
          q = (j * D.w + i) * 3;
        o[q] = L.sky[a];
        o[q + 1] = L.sky[a + 1];
        o[q + 2] = L.sky[a + 2];
      }
    }
    if (L.env && L.det && eng.params.read('air.env', 1) >= 0.5)
      eng.airEnv = reskyEnv(L.env, L.sky, L.W, L.H, o, D.w, H);
    L.sky = o;
    L.W = D.w;
    L.H = H;
  },
};
