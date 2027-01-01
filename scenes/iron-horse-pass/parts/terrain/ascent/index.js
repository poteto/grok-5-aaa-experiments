//
//
import { unpack, sheetMesh } from './codec.js';
import { expandStones, expandPlants } from './loose.js';
import { material } from './mat.js';
import { addLayers } from './layers.js';
import { CALM, calm } from '../../../world/geo/ascent-calm.js';

const FILE = 'terrain-ascent-rock.bin';
let held = null;

//
let pad = null;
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
async function image(bytes, w, h) {
  if (bytes.byteLength >= 8 && new DataView(bytes.buffer, bytes.byteOffset, 8).getUint32(0, true) === 0x56414754) {
    const ml = new DataView(bytes.buffer, bytes.byteOffset, 8).getUint32(4, true);
    const m = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + ml)));
    return __decTiled(bytes.subarray(8 + ml), m.live, m.ca, m.cols, m.tw, m.th, w, h);
  }
  const ty = bytes[0] === 0xff ? 'image/jpeg' : bytes[4] === 0x66 && bytes[5] === 0x74 ? 'image/avif' : 'image/webp';
  const im = await createImageBitmap(new Blob([bytes], { type: ty }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  if (!pad || pad.canvas.width < w || pad.canvas.height < h)
    pad = new OffscreenCanvas(Math.max(w, pad?.canvas.width || 0), Math.max(h, pad?.canvas.height || 0)).getContext(
      '2d',
      { willReadFrequently: true },
    );
  pad.drawImage(im, 0, 0);
  im.close();
  return new Uint8Array(pad.getImageData(0, 0, w, h).data.buffer);
}
async function atlas(A, crag) {
  if (A.direct) {
    //
    const { w, h } = A,
      [col, nrm, lit] = await Promise.all([A.col, A.nrm, A.lit].map((b) => image(b, w, h)));
    const L = new Uint32Array(lit.buffer),
      C = new Uint32Array(col.buffer);
    for (let k = 0; k < L.length; k++) {
      const v = L[k];
      L[k] = ((v >> 16) & 255) | (v & 0xff00) | ((v & 255) << 16);
      C[k] = (C[k] & 0xffffff) | 0xe1000000;
    }
    return { w, h, col, lit, nrm };
  }
  const { w, h } = A,
    [col, nrm, L, X] = await Promise.all([A.col, A.nrm, A.lit, A.aux].map((b) => image(b, w, h)));
  const n = w * h * 4;
  for (let k = 0; k < n; k += 4) {
    const cav = L[k],
      sun = L[k + 1],
      sky = L[k + 2];
    L[k] = sky;
    L[k + 1] = cav;
    L[k + 2] = sun;
    L[k + 3] = 0;
    const st = X[k],
      tf = X[k + 1],
      fr = X[k + 2];
    X[k] = fr;
    X[k + 1] = st;
    X[k + 2] = crag ? 64 : 0;
    X[k + 3] = tf;
    col[k + 3] = 225;
  }
  return { w, h, col, lit: L, nrm, aux: X };
}

export function decodeCover(C) {
  const N = C.nx * C.nz,
    top = new Float32Array(N),
    low = new Float32Array(N);
  let v = 0;
  for (let k = 0; k < N; k++) {
    v += C.top[k];
    if (C.on[k]) {
      top[k] = C.y0 + v * 0.05;
      low[k] = top[k] - C.low[k] * 0.1;
    } else top[k] = low[k] = NaN;
  }
  return {
    x0: C.x0,
    z0: C.z0,
    cell: C.cell,
    nx: C.nx,
    nz: C.nz,
    top,
    low,
    claim: C.claim,
    grass: C.turf,
    turf: C.turf,
    talus: C.talus,
    drop: 0.6,
    rim: 0.5,
    seat: 'lower',
    sink: (s, lat) => {
      const a = Math.min(1, Math.max(0, (Math.abs(lat) - 4) / 2));
      return 0.3 + 7.7 * a * a * (3 - 2 * a);
    },
  };
}

//
//
const CALMER = { shade: (v) => 1 + (v - 1) * 0.7, lift: (v) => v * 0.7, chroma: (v) => v * 0.5 };
export function restrain(L) {
  if (!CALM || !L) return L;
  const o = { ...L };
  for (const k in CALMER) if (o[k] !== undefined) o[k] = calm(o[k], CALMER[k](o[k]));
  return o;
}

export function decode(Z) {
  const pieces = Z.sheets.map((S) => ({
    ...sheetMesh(S.mesh),
    ownSun: true,
    cast: false,
    cull: 'back',
    ...(S.props || {}),
    ...(S.props?.look ? { look: restrain(S.props.look) } : {}),
  }));
  const extra = [];
  if (Z.stones?.I.length)
    extra.push({ ...expandStones(Z.stones.K, Z.stones.I), ownSun: true, cast: false, cull: 'back' });
  if (Z.plants?.I.length)
    extra.push({
      ...expandPlants(Z.plants.K, Z.plants.I, Z.sun),
      ownSun: true,
      cast: false,
      cull: 'back',
      selfCast: false,
      amb: Z.amb || 0.6,
      spread: 0.2,
    });
  return { pieces, extra, cover: decodeCover(Z.cover) };
}

//
export async function build(env) {
  held = null;
  if (!env.param('srock', 1)) return null;
  const b = await env.load(FILE);
  if (!b) return null;
  const t0 = performance.now(),
    Z = unpack(b);
  //
  const job =
    !env.baking && typeof createImageBitmap !== 'undefined'
      ? Promise.all([
          Promise.all(Z.sheets.map((S) => atlas(S.atlas, S.props?.crag))),
          Promise.all(Z.tiles.map(async (t) => ({ w: t.w, h: t.h, data: await image(t.img, t.w, t.h), repeat: true }))),
        ])
      : null;
  const { pieces, extra, cover } = decode(Z);
  let textures = [];
  if (job) {
    const [A, tile] = await job;
    pad = null;
    pieces.forEach((P, i) => (P.atlas = A[i]));
    textures = tile;
  } else for (const P of pieces) delete P.uv;
  held = { cover, Z, ms: performance.now() - t0 };
  console.log(
    `ascent rock: ${pieces.length} sheets, ${[...pieces, ...extra].reduce((a, p) => a + p.idx.length / 3, 0)} triangles in ${held.ms.toFixed(0)} ms`,
  );
  return addLayers(
    env,
    { Z, pieces: [...pieces, ...extra], cover, image, atlas, unpack },
    {
      role: 'free',
      pieces: [...pieces, ...extra],
      cover,
      shade: false,
      bake: false,
      detail: false,
      wgsl: textures.length ? material(Z) : undefined,
      textures,
      look: restrain(Z.look),
      skyLight: Z.sky,
      mip: Z.mip || 0.85,
    },
  );
}

export async function shapeShelfRock(ctx, land) {
  globalThis.shelfRockGround?.(land.grids);
}

function index(C) {
  const { x0, z0, cell, nx, nz, top } = C;
  const at = (x, z) => {
    const i = Math.floor((x - x0) / cell),
      j = Math.floor((z - z0) / cell);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return -1;
    const k = j * nx + i;
    return top[k] === top[k] ? k : -1;
  };
  const topAt = (x, z) => {
    const k = at(x, z);
    if (k < 0) return null;
    const fx = (x - x0) / cell - 0.5,
      fz = (z - z0) / cell - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return top[k];
    const q = j * nx + i,
      a = top[q],
      b = top[q + 1],
      c = top[q + nx],
      d = top[q + nx + 1];
    if (a !== a || b !== b || c !== c || d !== d) return top[k];
    const u = fx - i,
      v = fz - j;
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  return { box: [x0, z0, x0 + nx * cell, z0 + nz * cell], topAt, at };
}

export async function initShelfRock(ctx, land, r) {
  const H = held;
  held = null;
  if (!H) return {};
  const T = ctx.terrain,
    X = index(H.cover),
    C = H.cover;
  const f = (A, x, z) => {
    const k = X.at(x, z);
    return k < 0 ? 0 : A[k] / 255;
  };
  T.shelfRock = { box: X.box, topAt: X.topAt, turfAt: (x, z) => f(C.turf, x, z), talusAt: (x, z) => f(C.talus, x, z) };
  ctx.shelfRock = {
    X,
    stats: () => ({ ms: Math.round(H.ms) }),
    hide: (v) => ctx.flint?.D?.[ctx.flint.sets.findIndex((s) => s.owner === 'shelfrock')]?.hide(v),
  };
  let bake = null;
  return {
    bakeInput: () =>
      (bake ||= {
        probes: [],
        meshes: H.Z.sheets.map((S) => {
          //
          const P = sheetMesh({ ...S.mesh, LV: S.mesh.LV.map((v) => (v ? 8 : 0)), MD: null, thin: S.mesh.LV }),
            n = P.pos.length / 3,
            albedo = new Float32Array(n * 3).fill(0.12);
          return { positions: P.pos, normals: P.nrm, indices: P.idx, albedo, rough: 0.85 };
        }),
      }),
  };
}
