import { bakeLand, loadLand } from './land.js';
import { Gen } from './gpu.js';
import { buildLibrary, getAsset, FILES } from './lib.js';
import { bakeRelief } from './relief.js';
import LOOK from './look.js';
import { buildField } from './field.js';
import { shadeWgsl, bakeWgsl } from './shade.js';
import { CONTACT_N } from './contact.js';
import * as Lava from './lava.js';

export async function buildCore(device, W, heightMap, X = {}) {
  const G = new Gen(device);
  const landP = loadLand(W);
  landP.catch(() => {});
  let raftP = getAsset('lava-rafts');
  raftP.catch(() => {});
  const bx = W.basaltLib;
  const lib = await buildLibrary(
    G,
    Promise.all([...FILES.map(getAsset), ...(bx ? [bx.pack] : [])]),
    { ...LOOK.cav, ...bx?.cav },
    bx?.layers,
  );
  const named = { m_lib: lib.lib, m_mac: lib.macro };
  let top = 0;
  const L = W.layers;
  for (let i = 0; i < L.flowX.length; i += 7)
    if (L.lava[i] > 0.5) top = Math.max(top, Math.hypot(L.flowX[i], L.flowZ[i]));
  const unitless = !W.version && top < 1.05;
  const vs = unitless
    ? (x, z) => {
        const l = Math.hypot(x, z);
        return 0.8 + 1.2 * l * l;
      }
    : () => 1;
  let lava;
  const makeLava = async (flow) => {
    const R = await raftP,
      up = (a) => {
        if (a.n === R.planes.open.n) return a;
        const n = R.planes.open.n,
          f = a.n / n,
          o = new Float32Array(n * n);
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            const u = (x + 0.5) * f - 0.5,
              v = (y + 0.5) * f - 0.5,
              i = Math.floor(u),
              j = Math.floor(v),
              p = u - i,
              q = v - j,
              m = a.n - 1,
              g = (c, d) => a[((j + d) & m) * a.n + ((i + c) & m)];
            o[y * n + x] = (g(0, 0) * (1 - p) + g(1, 0) * p) * (1 - q) + (g(0, 1) * (1 - p) + g(1, 1) * p) * q;
          }
        return o;
      };
    const data = { n: R.planes.open.n, size: LOOK.lavaTile || R.meta.size };
    for (const k of Object.keys(R.planes)) data[k] = up(R.planes[k]);
    if (R.drift) data._drift = R.drift;
    lava = await Lava.createLava(device, { data, flow, look: LOOK.lava, motion: LOOK.motion, shots: X.shots });
    return {
      lavaWgsl: lava.lavaWgsl,
      extra: lava.bindings.map((b) => ({ name: b.name, type: b.type === 'sampler' ? 'smp' : 'arr', res: b.resource })),
    };
  };
  const fld = await buildField(G, W, heightMap, lib.macro, makeLava, vs, [], {
    ...X,
    braid: LOOK.braid,
    lava: LOOK.lava,
  });
  raftP = null;
  await bakeLand(G, W, heightMap, fld.place, await landP, fld.alb);
  const rel = await bakeRelief(G, W, lib, heightMap, X.coreMap, LOOK.macroGain, fld.place);
  fld.seal();
  for (const b of lava.bindings) named[b.name] = b.resource;
  const decl = lava.wgsl.slice(0, lava.wgsl.length - lava.lavaWgsl.length);
  const U = G.ubo(32),
    AR = G.ubo(16);
  let bed = null;
  if (X.bed) {
    const src = X.bed,
      n = Math.min(128, src.n),
      o = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = Math.floor(((i + 0.5) / n) * src.n),
          b = Math.floor(((j + 0.5) / n) * src.n);
        o[j * n + i] = src.depth[b * src.n + a] || 0;
      }
    named.m_bedMap = G.sbo(o);
    bed = { c: src.center, size: src.size, n };
  }
  Object.assign(named, {
    m_place: fld.place,
    m_lava: fld.lava,
    m_bplace: fld.alb,
    m_tint3: fld.tint,
    m_bem: fld.emit,
    m_bu: U,
    m_ar: AR,
  });
  named.m_con = G.tex(CONTACT_N, CONTACT_N, 'rgba8unorm');
  let areaNow;
  const setArea = (a) => {
    const c = a?.c || bed?.c || (X.perch ? [X.perch[0], X.perch[2]] : [0, 0]),
      y = W.height ? W.height(c[0], c[1]) : (X.perch?.[1] ?? -1e4);
    areaNow = { c, size: a?.size || bed?.size || 40 };
    device.queue.writeBuffer(AR, 0, new Float32Array([c[0], c[1], areaNow.size, y]));
  };
  setArea();
  const setBakeMode = (shared, uncovered, scale = false) =>
    device.queue.writeBuffer(
      U,
      0,
      new Float32Array([shared ? 0 : 1, uncovered ? 1 : 0, 0, 0, ...(scale ? [...fld.legacyRGB, 1] : [1, 1, 1, 1])]),
    );
  setBakeMode(false, false);
  const cfg = {
    wind: W.wind || [0.8, 0.6],
    perch: [0, -1e4, 0],
    ...X,
    strata: X.strata && fld.own.strata,
    farSnow: !!X.rockV1 && fld.own.snow,
    beds: W.beds,
    bed,
    meta: lib.meta,
    rel,
  };
  const code = (more = {}) =>
    decl +
    '\n' +
    (more.look?.lava ? lava.regen(more.look.lava) : lava.lavaWgsl) +
    '\n' +
    shadeWgsl(fld, { ...cfg, ...more });
  const drop = lava.dispose || lava.destroy,
    free = () => {
      lava = { destroy: drop };
    };
  return {
    G,
    lib,
    fld,
    named,
    code,
    free,
    setBakeMode,
    setArea,
    area: () => areaNow,
    bake: () => bakeWgsl(fld, cfg),
    dispose() {
      (lava.dispose || lava.destroy)?.();
      G.dispose();
    },
  };
}
