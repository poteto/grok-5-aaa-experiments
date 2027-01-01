import { unpackAB } from '../../engine/zstd.js';

const G = [
  { id: 'crag', x0: -30, z0: -52, cell: 1, nx: 78, nz: 81, frames: 20, t0: 4.7, dt: 0.4, off: 0, w: [4.7, 12] },
];
export class ReachWet {
  static id = 'reachwet';
  order = 0.5;
  look = { gain: 1 };
  async init(ctx) {
    this.engine = ctx.engine;
    try {
      const r = await fetch(new URL('../../../assets/reachwet.bin', import.meta.url));
      let b = await r.arrayBuffer();
      const u = new Uint8Array(b);
      b = await unpackAB(u);
      const B = new Uint8Array(b);
      this.g = {};
      for (const g of G) {
        const N = g.nx * g.nz,
          data = B.slice(g.off, g.off + g.frames * N),
          top = Float32Array.from(B.subarray(g.off + g.frames * N, g.off + g.frames * N + N), (v) => v / 4 - 10);
        this.g[g.id] = {
          x0: g.x0,
          z0: g.z0,
          cell: g.cell,
          nx: g.nx,
          nz: g.nz,
          frames: g.frames,
          t0: g.t0,
          dt: g.dt,
          data,
          top,
          decay: 8,
          gain: this.look.gain,
          keepDefault: 0.3,
          loop: false,
        };
      }
    } catch (e) {
      console.warn('reachwet skipped', e);
    }
  }
  prepare(enc, fr) {
    if (!this.g) return;
    const E = this.engine,
      id = (fr?.shot ?? E.frameInfo?.shot)?.id,
      want = E.off?.has('reachwet') || E.off?.has('reachWet') ? null : id;
    if (want === this.cur && this.gain === this.look.gain) return;
    this.cur = want;
    this.gain = this.look.gain;
    const W = ctxWet(this.engine),
      I = (globalThis.crownWetInput ||= {});
    for (const k in this.g) {
      const key = 'reach-' + k;
      this.g[k].gain = this.look.gain;
      if (k === want) {
        I[key] = this.g[k];
        W?.set?.(this.g[k], key);
      } else {
        delete I[key];
        W?.remove?.(key);
      }
    }
  }
}
function ctxWet(E) {
  return E.services?.crownWet || globalThis.crownWet;
}
