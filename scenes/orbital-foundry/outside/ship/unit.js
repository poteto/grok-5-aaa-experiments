//
//
import * as k from './kit.js';
const { box, cb, rbox, cyl, tube, T, M, RX, RZ, PI, bezier, lathe, frameY } = k;

let cached;
/*                             */
export async function softUnit(ctx, size, lod = 0) {
  if (ctx.slots && ctx.slots.soft !== 'live') return null;
  if (ctx.cfg?.softUnit === false) return null;
  if (cached !== undefined) return cached;
  cached = null;
  try {
    const at = (f) => import(new URL('../soft/' + f, import.meta.url).href);
    const [bags, unit, mesh, straps, fabric] = await Promise.all(
      ['bags.js', 'unit.js', 'bagmesh.js', 'straps.js', 'fabric.js'].map(at),
    );
    if (!bags.BAGS?.cargo?.unit || !unit.unitShape) return null;
    await fabric.installFabric?.();
    //
    const handles = bags.BAGS.cargo.handles.filter((h) => h.face !== '-y');
    const spec = bags.bagSpec('cargo', { size: [...size], handles, tails: [], label: '246' });
    const shape = unit.unitShape(spec);
    const m = mesh.bagMesh(spec, shape, straps.strapDefs(spec, shape), {
      lod: Math.min(2, lod + 1),
      name: 'ship-unit',
    }).model;
    if (m?.mesh?.positions?.length) cached = m;
  } catch {
    cached = null;
  }
  return cached;
}

/*                                            */
export function ownUnit(K, size) {
  const [w, h, d] = size,
    hx = w / 2,
    hy = h / 2,
    hz = d / 2,
    pad = 0.15,
    col = 0.05;
  const z0 = -hz + col,
    z1 = hz - pad,
    zm = (z0 + z1) / 2,
    L = z1 - z0;
  rbox(K.g('uCloth'), w, h, L + 0.02, 0.03, 2, [0, 0, zm]);
  rbox(K.g('uPad'), w, h, pad + 0.02, 0.04, 3, [0, 0, hz - pad / 2 - 0.01]);
  cb(K, 'uPlate', w + 0.008, h + 0.008, col + 0.008, [0, 0, -hz + col / 2], 0.01);
  box(K.g('uBand'), w + 0.01, h + 0.01, 0.026, [0, 0, z1]);
  box(K.g('uTrim'), w + 0.01, h + 0.01, 0.024, [0, 0, z0 + 0.012]);
  for (const s of [-0.6, 0.6]) {
    const x = s * hx,
      len = hz - z0;
    for (const e of [-1, 1]) box(K.g('uWeb'), 0.045, 0.012, len, [x, e * (hy + 0.004), z0 + len / 2]);
    box(K.g('uWeb'), 0.045, h, 0.012, [x, 0, hz + 0.004]);
    cb(K, 'gun', 0.058, 0.016, 0.056, [x, hy + 0.012, z0 + L * 0.3], 0.003);
  }
  for (const s of [-1, 1]) {
    cb(K, 'uPlate', 0.024, hy - 0.03, L - 0.034, [s * (hx - 0.004), -hy / 2 + 0.006, zm], 0.005);
    for (const [o, m] of [
      [-0.04, 'gold'],
      [0.04, 'blue'],
    ])
      K.at(frameY([s, 0, 0], [s * (hx + 0.008), -hy * 0.68, zm + o]), () =>
        cyl(K.g(m), 0.022, 0, 0.034, 12, { capBot: false }),
      );
    const zg = -0.35 * hz;
    tube(
      K.g('uGrip'),
      bezier(
        [s * hx, -0.5 * hy, zg],
        [s * (hx + 0.14), -0.5 * hy, zg],
        [s * (hx + 0.14), 0.4 * hy, zg],
        [s * hx, 0.4 * hy, zg],
        10,
      ),
      0.011,
      6,
    );
  }
  tube(
    K.g('uGrip'),
    bezier(
      [-0.4 * hx, hy, -0.4 * hz],
      [-0.4 * hx, hy + 0.13, -0.6 * hz],
      [0.4 * hx, hy + 0.13, -0.6 * hz],
      [0.4 * hx, hy, -0.4 * hz],
      10,
    ),
    0.011,
    6,
  );
  box(K.g('uGrip'), 0.17, 0.004, 0.1, [-0.04, hy + 0.002, zm + 0.03]);
  box(K.g('labelY'), 0.1, 0.004, 0.045, [0.12, hy + 0.002, zm + 0.03]);
}
