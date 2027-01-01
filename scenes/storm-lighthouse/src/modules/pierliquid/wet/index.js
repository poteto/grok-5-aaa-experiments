import { unpackAB } from '../../../engine/zstd.js';

export const LOOK = { strength: 1, hold: 6, decay: 8, keepDefault: 0 };
const ID = 'guidePier';

export class PierWet {
  static id = 'pier.wet';
  order = 10.8;
  async init(ctx) {
    this.ctx = ctx;
    this.look = { ...LOOK };
    this.on = false;
    try {
      const res = await __pierFetch(new URL('../../../../assets/pierliquid-wet.bin', import.meta.url));
      if (!res.ok) return;
      let raw = await res.arrayBuffer();
      const h = new Uint8Array(raw, 0, 2);
      raw = await unpackAB(raw);
      const n = new Uint32Array(raw, 0, 1)[0],
        M = (this.m = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))));
      const N = M.nx * M.nz,
        F = new Float32Array(raw.slice(4 + n, 4 + n + N * 12));
      const t0 = M.film0 + M.simOffset,
        arrive = F.slice(N, 2 * N);
      for (let i = 0; i < N; i++) arrive[i] += t0;
      this.grid = {
        x0: M.x0,
        z0: M.z0,
        cell: M.cell,
        nx: M.nx,
        nz: M.nz,
        data: F.slice(0, N),
        arrive,
        top: F.slice(2 * N, 3 * N),
        hold: this.look.hold,
        decay: this.look.decay,
        gain: 1,
        keepDefault: this.look.keepDefault,
        loop: false,
      };
      (ctx.services.pierliquid ||= {}).wet = this;
    } catch (e) {
      console.warn('[wet] skipped', e);
    }
  }
  attach(on) {
    const g = this.grid,
      K = this.look,
      S = this.ctx.services?.crownWet || globalThis.crownWet;
    const gain = on ? Math.max(0, +K.strength || 0) : 0;
    if (gain > 0 === this.on && (!this.on || (g.gain === gain && this.svc === S))) return;
    try {
      if (gain > 0) {
        Object.assign(g, { gain, hold: K.hold, decay: K.decay, keepDefault: K.keepDefault });
        (globalThis.crownWetInput ||= {})[ID] = g;
        if (S?.set) S.set(g, ID);
      } else {
        if (globalThis.crownWetInput) delete globalThis.crownWetInput[ID];
        if (S?.remove) S.remove(ID);
      }
    } catch (e) {
      console.warn('[wet] skipped', e);
      this.grid = null;
    }
    this.on = gain > 0;
    this.svc = S;
  }
  prepare(enc, fr) {
    if (!this.grid) return;
    const o = this.ctx.engine?.off;
    this.attach(
      !(o?.has('pierliquid') || o?.has('pierliquidWet')) &&
        (fr?.shot?.id === undefined || fr.shot.id === (this.m.shot || 'pier')),
    );
  }
  dispose() {
    if (this.grid) this.attach(false);
  }
}

import { gate as __pierGate } from '../pier.js';
import { pierAfter as __pierAfter, pierSurgeLoad as __pierSurgeLoad } from '../hooks.js';
export const __pierMod0 = __pierGate(
  PierWet,
  { part: 'wet', off: 'pierliquidWet', own: false, n: 0 },
  (m, ctx) => __pierAfter(m, ctx, 'wet'),
  __pierSurgeLoad,
);

import { pierFetch as __pierFetch } from '../pier.js';
