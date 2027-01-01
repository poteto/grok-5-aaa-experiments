import { layOutflow, writeHead, HEADN, KNOBS } from './lay.js';
import { outflowShade } from './shade.js';
async function gunzip(raw) {
  const hd = new Uint8Array(raw, 0, 2);
  return hd[0] === 0x1f && hd[1] === 0x8b
    ? new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : raw;
}
export default {
  name: 'outflow',
  order: 25,
  async load(H) {
    if (!H.shared.plunge || H.tierName === 'lower' || !(H.param('outflow', 1) > 0)) return;
    const buf = await H.load('water-falls-outflow.bin', true);
    if (!buf) return;
    const D = JSON.parse(new TextDecoder().decode(await gunzip(buf)));
    if (H.C.NX < HEADN || H.shared.plunge.j0 < 4) return;
    const R = layOutflow(H, D);
    if (!R) return;
    H.B.layers[8].set(writeHead(H, R.head), 0);
    H.shared.outflow = {
      info: R.info,
      head: R.head,
      set: (over) => {
        const f = H.shared.plungeField;
        if (f)
          H.dev.queue.writeTexture(
            { texture: f, origin: [0, 0, 8] },
            writeHead(H, R.head, over),
            { bytesPerRow: HEADN * 8 },
            [HEADN, 1],
          );
      },
    };
    if (H.ctx?.features?.liveParams && !H.shared.outflowHook) {
      H.shared.outflowHook = true;
      let key = '',
        tries = 0;
      const sync = () => {
        const o = H.shared.outflow;
        if (!o || !H.shared.plungeField) return;
        let k = '';
        for (const n in KNOBS) k += (n === 'amt' ? H.param('outflow', 1) : H.param('outflow.' + n, KNOBS[n])) + ',';
        if (k !== key) {
          key = k;
          o.set({});
        }
      };
      const hook = () => {
        const part = H.ctx.engine?.parts?.find((q) => q.name === 'water' && q.preTransparent);
        if (!part) {
          if (tries++ < 600) setTimeout(hook, 100);
          return;
        }
        const run = part.preTransparent;
        part.preTransparent = function (enc, tg) {
          sync();
          return run.call(this, enc, tg);
        };
      };
      hook();
    }
  },
  shade: outflowShade,
};
