import { FIELD } from '../pw/field.js';
import { NEAR } from '../../terrain/heightfield.js';
import { routeDist } from '../../../film/core/ground.js';
import { cameraState } from '../../../film/core/camera.js';
function api(T) {
  const hf = T.hf,
    n = NEAR.n,
    ts = NEAR.size / n,
    h0 = NEAR.size / 2,
    A = hf.near;
  const ix = (v) => Math.max(0, Math.min(n - 1, ((v + h0) / ts) | 0));
  return {
    A,
    n,
    ts,
    h0,
    aux: hf.nearAux,
    fine: hf.fine || null,
    mid: hf.far,
    hf,
    routeDist,
    ix,
    at: (x, z) => A[ix(z) * n + ix(x)],
    each(x, z, R, fn) {
      const i0 = ix(x - R),
        i1 = ix(x + R),
        j0 = ix(z - R),
        j1 = ix(z + R);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) fn((i + 0.5) * ts - h0, (j + 0.5) * ts - h0, j * n + i);
    },
  };
}
async function run(k, ctx) {
  const T = ctx.world.terrain;
  if (!T?.hf?.near) return;
  let any = false;
  const A = T.hf.near,
    orig = k === 'late' ? T.pwBase || A.slice() : null;
  for (const h of FIELD.list)
    if (h[k]) {
      any = true;
      try {
        await h[k](api(T), ctx);
      } catch (e) {
        console.error(`[pwfield] ${h.name} ${k}: ${e.stack || e}`);
      }
    }
  if (any && k !== 'ground') T.hf.buildMinMax();
  if (orig && (any || T.pwBase)) hold(T, orig);
}

function hold(T, orig) {
  const hf = T.hf,
    A = hf.near,
    D = new Float32Array(A.length);
  for (let i = 0; i < A.length; i++) D[i] = A[i] - orig[i];
  const lim = (0.995 * NEAR.size) / 2;
  const held = (T.pwHeld = (x, z) =>
    hf.height(x, z) -
    (Math.max(Math.abs(x - NEAR.cx), Math.abs(z - NEAR.cz)) < lim
      ? hf.sampleGrid(D, NEAR.n, NEAR.size, NEAR.cx, NEAR.cz, x, z)
      : 0));
  if (cameraState) cameraState.ground = held;
  T.foxGround = { height: (x, z) => held(x, z) - T.sink };
}
export const fieldGround = (ctx) => run('ground', ctx);
export const part = {
  name: 'pw_slab',
  modules: [
    {
      name: 'pwfieldLate',
      before: 'snow',
      async create(ctx) {
        await run('late', ctx);
        if (FIELD.bake) await FIELD.bake(ctx);
        return null;
      },
    },
  ],
};
