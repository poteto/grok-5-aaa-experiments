import * as S from './lens-wgsl.js';
export const stage = {
  settings: { bloom: 0.04, vig: 0.25, grain: 0.003, warm: 0 },
  init({ pc, r, mk, K, HDR }) {
    mk('bdown', S.BDOWN, HDR);
    mk('bup', S.BUP, HDR, {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'zero' },
    });
    mk('film', S.FILM, r.format);
    pc.kB = K(0.7, 0, 0, 0);
  },
  resize({ pc, T, again, w, h, ow, oh, hw, hh }) {
    pc.bl = [];
    for (let i = 0; i < 6; i++)
      pc.bl.push(again(i ? null : pc.dp, Math.max(1, ow >> (i + 1)), Math.max(1, oh >> (i + 1))));
    pc.wide = T(pc.bl[3].width, pc.bl[3].height);
  },
  run({ pc, r, E, a, b, skip }) {
    pc.bl.forEach((t, i) => pc.pass(E(), 'bdown', t, { src: i ? pc.bl[i - 1] : pc.lt }));
    for (let i = pc.bl.length - 1; i > 0; i--) {
      pc.pass(E(), 'bup', pc.bl[i - 1], { src: pc.bl[i], K: pc.kB }, true);
      if (i === 4) pc.pass(E(), 'bdown', pc.wide, { src: pc.bl[3] });
    }
    pc.pass(E(), 'film', r.ctx.getCurrentTexture().createView(), { src: pc.lt, blm: pc.bl[0], wide: pc.wide });
  },
};
