import { trimShot } from '../../lib/edit.js';
import { CUT } from './cut.js';
import { LIGHT } from './light.js';
//
import { hidePulpit } from './pulpit.js';
import { MOVES } from './moves.js';
import { apply, early } from './apply.js';
import { wholeOf, ownsView, viewFor } from '../../lib/whole.js';
/*                                                              */
export const direct = (id, view, Y, config) => {
  if (!ownsView(id)) return early(MOVES, id, view, Y, config);
  const v = viewFor(id, wholeOf(id).on('blocking/camera') ? early(MOVES, id, view, Y, config) : view, {
    yard: Y,
    config,
  });
  const K = v.camera.keys,
    moved = v.camera !== view.camera;
  //
  const keys =
    moved && K.length < 9
      ? Array.from({ length: 9 }, (_, i) => {
          const x = (i / 8) * (K.length - 1),
            j = Math.min(Math.floor(x), Math.max(0, K.length - 2)),
            A = K[j],
            B = K[Math.min(j + 1, K.length - 1)],
            w = x - j;
          const mix = (p, q) => (p && q ? p.map((c, n) => c + (q[n] - c) * w) : p);
          return {
            ...A,
            u: i / 8,
            position: mix(A.position, B.position),
            target: mix(A.target, B.target),
            ...(A.up ? { up: mix(A.up, B.up) } : {}),
            fovY: (A.fovY ?? v.camera.fovY ?? 40) + ((B.fovY ?? A.fovY ?? 40) - (A.fovY ?? 40)) * w,
          };
        })
      : K;
  return {
    ...v,
    camera: { ...v.camera, keys, fovY: v.camera.fovY ?? keys[0].fovY ?? 40, owned: true },
    ...(moved ? { moved: id } : {}),
  };
};
export default {
  tune: LIGHT,
  window: (id) => CUT[id],
  extend(q, ctx) {
    if (!q.whole || q.whole.on('blocking/camera')) apply(MOVES[q.id], q, ctx.yard);
    const c = q.noCut ? null : q.cut || CUT[q.id];
    if (c) trimShot(q, c[0], Math.min(c[1], q.shot.duration), c[2]);
  },
  async createMovers({ shot, scene, pack }) {
    return MOVES[shot.id]?.hidePulpit && (!pack?.whole || pack.whole.on('blocking/camera')) ? hidePulpit(scene) : null;
  },
};
