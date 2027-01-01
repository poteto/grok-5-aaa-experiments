import * as TXS_ from '../../film/rfx/host.js';

export { PATH } from './snowgridpath.js';

import { FIELD } from '../../modules/force/pw/field.js';
import { f32to16 } from '../../modules/volumetric/envmap.js';
import { P, KEYS, MAP, code } from './shade.js';

const st = { on: false, live: true, info: {}, tex: null, last: '' };
globalThis.__spsnowBs = st;

const WAY = [
  [-12, -2.7],
  [-8.3, -1.8],
  [-5.7, -1.2],
  [-4.0, -0.76],
  [-3.2, -0.52],
  [-2.4, -0.14],
  [-1.6, 0],
  [-0.1, 0.14],
  [-0.45, 0.42],
  [-1.1, 0.15],
  [-1.7, -0.57],
  [-2.3, -1.34],
  [-3.1, -2.0],
  [-4.6, -3.16],
  [-6.0, -4.2],
  [-7.5, -5.2],
];

async function load(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('tile ' + res.status);
  let b = await res.arrayBuffer();
  const u8 = new Uint8Array(b);
  if (u8[0] === 0x1f && u8[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}

function pathMap(W) {
  const F = W?.film || st.F,
    pts = [];
  try {
    if (F?.foxAt) {
      const t0 = F.cut?.t0 ?? 0,
        t1 = F.cut?.t1 ?? 18;
      for (let t = t0; t <= t1; t += 0.1) {
        const q = F.foxAt(t);
        if (q && Number.isFinite(q[0])) pts.push([q[0], q[2]]);
      }
    }
  } catch {}
  const way = pts.length > 20 ? pts : WAY;
  st.info.path = pts.length;
  const n = MAP.n,
    cs = MAP.size / n,
    D = new Float32Array(n * n * 4);
  const I = F?.leap?.land;
  const thin = way.length > 60 ? way.filter((_, i) => i % 2 === 0) : way;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = MAP.x0 + (i + 0.5) * cs,
        z = MAP.z0 + (j + 0.5) * cs;
      let d = 8;
      if (x > -20 && x < 8 && z > -13 && z < 9) {
        for (let s = 0; s < thin.length - 1; s++) {
          const ax = thin[s][0],
            az = thin[s][1],
            dx = thin[s + 1][0] - ax,
            dz = thin[s + 1][1] - az,
            l = dx * dx + dz * dz;
          const t = l > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
          const e = Math.hypot(x - ax - dx * t, z - az - dz * t);
          if (e < d) d = e;
        }
        const hx = I ? I[0] : -0.1,
          hz = I ? I[2] : 0.15;
        d = Math.min(d, Math.max(0, Math.hypot(x - hx, z - hz) - 0.5));
      }
      D[(j * n + i) * 4] = d;
    }
  return D;
}

function makeTex(dev, b, W) {
  const [n, layers] = new Int32Array(b, 0, 4),
    mips = Math.log2(n) + 1;
  const lut = f32to16(Float32Array.from({ length: 256 }, (_, i) => i / 255));
  const tex = TXS_.snowTex(dev, {
    size: [n, n, layers + 1],
    format: 'rgba16float',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'bsnow',
  });
  const out = new Uint16Array(n * n * 4);
  for (let z = 0; z < layers; z++) {
    const src = new Uint8Array(b, 16 + z * n * n * 4, n * n * 4);
    let cur = new Uint8Array(n * n * 4),
      w = n;
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < n; j++) {
        let a = 0;
        const r = k * n * n + j * n;
        for (let i = 0; i < n; i++) {
          a = (a + src[r + i]) & 255;
          cur[(j * n + i) * 4 + k] = a;
        }
      }
    for (let m = 0; m < mips; m++) {
      for (let i = 0; i < w * w * 4; i++) out[i] = lut[cur[i]];
      TXS_.snowWrite(dev.queue, { texture: tex, mipLevel: m, origin: [0, 0, z] }, out, { bytesPerRow: w * 8 }, [
        w,
        w,
        1,
      ]);
      if (w === 1) break;
      const h = w >> 1,
        nx = new Uint8Array(h * h * 4);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < h; i++) {
          const a = (j * 2 * w + i * 2) * 4,
            c = a + w * 4,
            o = (j * h + i) * 4;
          for (let k = 0; k < 4; k++) nx[o + k] = (cur[a + k] + cur[a + 4 + k] + cur[c + k] + cur[c + 4 + k] + 2) >> 2;
        }
      cur = nx;
      w = h;
    }
  }
  TXS_.snowWrite(
    dev.queue,
    { texture: tex, origin: [0, MAP.row, layers] },
    f32to16(pathMap(W)),
    { bytesPerRow: MAP.n * 8 },
    [MAP.n, MAP.n, 1],
  );
  st.layer = layers;
  return tex;
}

function push() {
  if (!st.tex) return;
  const Q = st.api.params,
    v = KEYS.map((k) => (Number.isFinite(+Q[k]) ? +Q[k] : P[k]));
  v[0] = st.live && !st.W?.light?.state?.metering ? Math.max(0, Math.min(3, v[0])) : 0;
  const key = v.join();
  if (key === st.last) return;
  st.last = key;
  TXS_.snowWrite(
    st.dev.queue,
    { texture: st.tex, origin: [0, 0, st.layer] },
    f32to16(Float32Array.from(v)),
    { bytesPerRow: v.length * 2 },
    [v.length / 4, 1, 1],
  );
}

export async function early(ctx) {
  const o = ctx.options?.bsnow;
  Object.assign(st, {
    on: o !== false && o !== 0,
    live: true,
    info: {},
    tex: null,
    last: '',
    api: { params: {} },
    W: ctx.world,
    F: ctx.film,
    dev: ctx.renderer.device,
  });
  Object.assign(st.api.params, P, o && typeof o === 'object' ? o : {});
  if (!st.on) return;
  let b;
  try {
    b = await load(new URL('./tile.bin', import.meta.url));
  } catch (e) {
    console.error('[bsnow] ' + e);
    st.info.err = String(e);
    return;
  }
  const C = code();
  FIELD.add({
    name: 'bsnow',
    order: 30,
    layers: 5,
    wgsl: C.wgsl,
    at: C.at,
    patch: (c) => {
      st.info.spliced = true;
      return C.patch(c);
    },
    bake(B, c) {
      const t0 = performance.now();
      st.tex = makeTex(B.device, b, (c || ctx).world);
      push();
      FIELD.view = st.tex.createView({ dimension: '2d-array' });
      st.info.ms = Math.round(performance.now() - t0);
    },
  });
}
export function create(ctx) {
  const W = (st.W = ctx.world);
  W.bsnow = st.info;
  (W.tunables ||= {}).bsnow = st.api.params;
  (W.probeFeatures ||= {}).bsnow = (on) => {
    st.live = !!on;
    push();
  };
  if (!st.tex) return null;
  const r = ctx.renderer,
    setup = r.setupFrame;
  r.setupFrame = function (...a) {
    push();
    return setup.apply(this, a);
  };
  return null;
}
