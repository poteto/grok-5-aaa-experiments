import * as S from './lens-wgsl.js';
export const stage = {
  sharpBelow:
    S.LENS.includes('smoothstep(0.7, 2.4, abs(coc(z)))') &&
    S.LENS.includes('clamp(P.lens.y * (1.0 / P.lens.x - 1.0 / max(z, 0.05)), -P.lens.z, P.lens.z)')
      ? 0.7
      : 0,
  settings: { mb: 1, dof: 1, maxCoc: 36 },
  init({ pc, r, mk, K, HDR }) {
    mk('dprep', S.DOF_PREP, HDR);
    mk('dtilex', S.DOF_TILE_X, 'r16float');
    mk('dtile', S.DOF_TILE, 'r16float');
    mk('dlow', S.DOF_LOW, HDR);
    mk('dof', S.DOF, HDR);
    mk('lens', S.LENS, HDR);
  },
  resize({ pc, T, w, h, ow, oh, hw, hh }) {
    const dw = Math.ceil(ow / 2),
      dh = Math.ceil(oh / 2);
    pc.dp = T(dw, dh);
    pc.dl = T(Math.ceil(dw / 2), Math.ceil(dh / 2));
    pc.dtx = T(Math.ceil(dw / 8), ((dh + 1) >> 1) + 1, 'r16float');
    pc.dt = T(Math.ceil(dw / 8), Math.ceil(dh / 8), 'r16float');
    pc.dofT = T(dw, dh);
    pc.lt = T(ow, oh);
  },
  begin(pc, cam) {
    const dt = pc.r.temporal.dt;
    pc.u[23] = dt > 0 ? pc.set.mb * Math.min(2, (cam.shutter ?? 1 / 120) / dt) : 0;
    pc.d.queue.writeBuffer(pc.ub, 92, pc.u, 23, 1);
    pc.dBig = Math.min(pc.u[22], pc.u[21] / pc.u[20]) > 14;
  },
  run({ pc, r, E, a, b, skip }) {
    if (skip) return;
    if (stage.sharpBelow && pc.heirSave?.sharp?.(stage.sharpBelow)) {
      pc.pass(E(), 'lens', pc.lt, { src: pc.hist[a], dof: pc.heirSave.none, mv: r.mvTex });
      return;
    }
    pc.pass(E(), 'dprep', pc.dp, { src: pc.hist[a] });
    pc.pass(E(), 'dtilex', pc.dtx, { src: pc.dp });
    pc.pass(E(), 'dtile', pc.dt, { src: pc.dtx });
    if (pc.dBig) pc.pass(E(), 'dlow', pc.dl, { src: pc.dp });
    pc.pass(E(), 'dof', pc.dofT, { src: pc.dp, low: pc.dl, tile: pc.dt });
    pc.pass(E(), 'lens', pc.lt, { src: pc.hist[a], dof: pc.dofT, mv: r.mvTex });
  },
};
