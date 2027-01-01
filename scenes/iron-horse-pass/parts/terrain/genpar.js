/*bk:*/ import {
  blBuild as __blBuild,
  blWorker as __blWorker,
  blFail as __blFail,
  blTake as __blTake,
  blSlice as __blSlice,
} from '../../core/eng/brisk-land.js';
/*kb*/ //
import * as L from '../../layout.js';
import { BAKED_NAME, unpackRange } from './range/baked.js';
import { LAND8 } from './land8.js';
import { generate, palette, edgeGrid, gridFields, assemble, sliceFields, paintVast, KEYS, MAPS } from './gen.js';

function pool(count, onEarly) {
  const W = [],
    Q = [];
  let dead = null,
    id = 0;
  const pend = new Map();
  const close = () => {
    for (const w of W) w.w.terminate();
  };
  const fail = (e) => {
    dead = e;
    close();
    for (const p of [...pend.values(), ...Q.splice(0)]) p.rej(e);
    pend.clear();
  };
  const send = (w, p) => {
    pend.set(p.id, p);
    w.busy++;
    w.w.postMessage({ id: p.id, job: p.job });
  };
  const pump = () => {
    for (const w of W)
      if (!w.busy && Q.length) {
        let b = 0;
        for (let i = 1; i < Q.length; i++) if (Q[i].pr < Q[b].pr) b = i;
        send(w, Q.splice(b, 1)[0]);
      }
  };
  const mk = (job, pr) => {
    if (dead) throw dead;
    let p;
    const q = new Promise((res, rej) => {
      p = { id: ++id, job, pr, rej, res };
    });
    q.catch(() => {});
    return [p, q];
  };
  try {
    for (let i = 0; i < count; i++) {
      const w = {
        w: /*bk:*/ __blWorker(
          () => /*kb*/ new Worker(new URL('./genworker.js', import.meta.url), { type: 'module' }) /*bk:*/,
        ) /*kb*/,
        busy: 0,
      };
      w.w.onmessage = ({ data }) => {
        if (data.early) return onEarly(data.early);
        const p = pend.get(data.id);
        if (!p) return;
        pend.delete(data.id);
        w.busy--;
        if (data.err) return fail(new Error(data.err));
        p.res(data.r);
        setTimeout(pump, 0);
      };
      w.w.onerror = (e) => {
        e.preventDefault?.();
        fail(new Error(e.message || 'terrain worker failed'));
      };
      W.push(w);
    }
  } catch (e) {
    close();
    throw e;
  }
  return {
    close,
    async run(job, pr = 5) {
      const [p, q] = mk(job, pr);
      Q.push(p);
      pump();
      return q;
    },
    all(v) {
      for (const w of W) send(w, mk({ k: 'set', v })[0]);
    },
  };
}

const N = (gi) => L.GRIDS[gi].n;
function join(parts, get, size, T, mul) {
  const o = new T(size * mul);
  for (const [off, r] of parts) o.set(get(r), off * mul);
  return o;
}

export async function loadBaked() {
  if (!LAND8.range) return null;
  try {
    const r = await fetch(new URL('../../assets/' + BAKED_NAME, import.meta.url));
    if (!r.ok) return null;
    let b = await r.arrayBuffer();
    const u = new Uint8Array(b);
    if (u.byteLength >= 28 && new DataView(b).getUint32(0, true) === 0x56384e44) {
      async function __decImg(b, w, h) {
        const ty =
          b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
        const im = await createImageBitmap(new Blob([b], { type: ty }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });
        const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        im.close();
        return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
      }
      async function __decTiled(b, live, ca, cols, tw, th, w, h) {
        const out = new Uint8Array(w * h * 4);
        for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
        if (!live.length) return out;
        const px = await __decImg(b, tw, th);
        live.forEach((c, idx) => {
          const ox = (idx % cols) * w,
            oy = ((idx / cols) | 0) * h;
          for (let y = 0; y < h; y++) {
            const src = ((oy + y) * tw + ox) * 4,
              dst = y * w * 4 + c;
            for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
          }
        });
        return out;
      }
      async function __decSplit(rgbB, aB, ca, w, h) {
        if (aB) {
          const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
          for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
          return r;
        }
        const r = await __decImg(rgbB, w, h);
        if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
        return r;
      }
      const dv = new DataView(b),
        lens = [0, 1, 2, 3, 4].map((i) => dv.getUint32(8 + i * 4, true));
      let o = 28;
      const sl = (i) => {
        const r = new Uint8Array(b, o, lens[i]);
        o += lens[i];
        return r;
      };
      const [hBuf, p0, p1, p2, pS] = await Promise.all([
        new Response(new Blob([sl(0)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
        __decImg(sl(1), 512, 512),
        __decImg(sl(2), 512, 512),
        __decImg(sl(3), 512, 512),
        __decImg(sl(4), 1024, 1024),
      ]);
      const n = 1024,
        N = n * n,
        hb = new Uint8Array(hBuf),
        h16 = new Int16Array(N),
        h = new Float32Array(N);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const i = y * n + x,
            z = (hb[i] << 8) | hb[N + i],
            d = z & 1 ? -((z + 1) >> 1) : z >> 1;
          const a = x ? h16[i - 1] : 0,
            bb = y ? h16[i - n] : 0,
            c = x && y ? h16[i - n - 1] : 0;
          const v = d + (x && y ? a + bb - c : x ? a : bb);
          h16[i] = v;
          h[i] = v / 8;
        }
      const m = new Uint8Array(8 * 262144 + N),
        ps = [p0, p1, p2];
      for (let g = 0; g < 3; g++) {
        const px = ps[g];
        for (let i = 0; i < 262144; i++) {
          m[g * 3 * 262144 + i] = px[i * 4];
          if (g * 3 + 1 < 8) m[(g * 3 + 1) * 262144 + i] = px[i * 4 + 1];
          if (g * 3 + 2 < 8) m[(g * 3 + 2) * 262144 + i] = px[i * 4 + 2];
        }
      }
      for (let i = 0; i < N; i++) m[8 * 262144 + i] = pS[i * 4];
      return { h, m };
    }
    if (u[0] === 0x1f && u[1] === 0x8b)
      b = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return unpackRange(b);
  } catch {
    return null;
  }
}
/*bk:async%20function%20build(ALB%20%3D%20%7B%7D)%20%7B*/ const build = (ALB = {}) => __blBuild(ALB, __bl0, loadBaked);
async function __bl0(ALB = {}) {
  /*kb*/
  const baked = typeof window === 'undefined' ? null : await loadBaked();
  if (typeof Worker === 'undefined') return generate(ALB, baked);
  let P;
  try {
    let early;
    const hP = new Promise((r) => {
      early = r;
    });
    P = pool(Math.max(3, Math.min(5, (navigator.hardwareConcurrency || 6) - 2)), early);
    const rP = P.run({ k: 'range', baked }, 0),
      sP = P.run({ k: 'soft' }, 0),
      dP = P.run({ k: 'detail' }, 1);
    rP.catch(() => {});
    dP.catch(() => {});
    const H0 = await Promise.race([hP, rP]);
    P.all({ R: H0, C: palette(ALB), soft: await sP });
    const bands = (k, gi, pr, x = () => ({})) => {
      const n = N(gi),
        s = Math.ceil(n / 16),
        a = [];
      for (let j0 = 0; j0 < n; j0 += s)
        a.push(
          P.run({ k, gi, j0, j1: Math.min(n, j0 + s), ...x(j0, Math.min(n, j0 + s)) }, pr).then((r) => [j0 * n, r]),
        );
      return Promise.all(a);
    };
    const shaped = async (gi) => {
      const b = await bands('shape', gi, 3 - gi),
        M = N(gi) ** 2,
        cat = (f) => join(b, f, M, Float32Array, 1),
        I = {};
      for (const c of KEYS) I[c] = cat((r) => r.I[c]);
      return P.run({ k: 'incise', gi, H: cat((r) => r.H), I }, 0);
    };
    const sh = [
      shaped(0),
      shaped(1),
      P.run({ k: 'shape', gi: 2, j0: 0, j1: N(2) }, 0).then(({ H, I }) => P.run({ k: 'incise', gi: 2, H, I }, 0)),
    ];
    for (const p of sh) p.catch(() => {});
    const grids = [null, null, null],
      boulders = [],
      done = [];
    const Fs = [];
    let shapedAll;
    const allP = new Promise((r) => {
      shapedAll = r;
    });
    const masksP = Promise.all([rP, allP]).then(([R]) => {
      paintVast(R, Fs);
      P.all({ R: { far: { ...R.far, g1: null, g2: null }, mid: { ...R.mid, g1: null } } });
      return R;
    });
    masksP.catch(() => {});
    let outer = null;
    for (let gi = 2; gi >= 0; gi--) {
      const { H, I } = await sh[gi];
      edgeGrid(gi, H, I, outer, boulders);
      //
      const F = (Fs[gi] = gridFields(gi, H, I, outer));
      if (gi === 1) shapedAll();
      outer = { n: N(gi), half: L.GRIDS[gi].half, heights: F.H, shadow: F.shd };
      const d = masksP
        .then(() =>
          bands('mask', gi, 4 - gi, (a, z) => ({
            F: /*bk:sliceFields(F%2C%20a%2C%20z)*/ __blSlice(F, a, z, sliceFields) /*kb*/,
          })),
        )
        .then((b) => {
          const m = {};
          for (const c of MAPS) m[c] = join(b, (r) => r[c], N(gi) ** 2, Uint8Array, 4);
          grids[gi] = assemble(F, m);
        });
      d.catch(() => {});
      done.push(d);
    }
    const [R, detail] = await Promise.all([masksP, dP, ...done]);
    R.detail = detail;
    return { grids, range: R, boulders };
  } catch (e) {
    /*bk:*/ __blFail(e); /*kb*/
    console.warn('terrain: falling back to serial generation', e);
    return generate(ALB, baked);
  } finally {
    P?.close();
  }
}

//
let pre = null;
export const prestart = (load) => {
  if (!pre) {
    pre = Promise.resolve().then(load).then(build);
    pre.catch(() => {});
  }
  return pre;
};
/*bk:export%20function%20generateParallel(load)%20%7B%20const%20p%20%3D%20prestart(load)%3B%20pre%20%3D%20null%3B%20return%20p%3B%20%7D*/ export function generateParallel(
  load,
) {
  const p = prestart(load);
  pre = null;
  return __blTake(p, load, __bl0);
} /*kb*/
