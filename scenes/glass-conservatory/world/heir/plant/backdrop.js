import { aboutUp } from './util.js';
import { unbin } from '../../../fast/assets/bin.js';

const PERCH = [0.746, 0.901, 3.49],
  EYE = [0.46, 1.2, 5.677];
const PLAN =
    '{"max":13,"core":2,"spread":0.55,"shift":0.05,"depth":[5.55,10.85],"h":[0.7,1.1],"top":0.65,"scale":1.35,"spill":0.5}',
  SEED = 23;
const KEPT = { height: 0.684982, radius: 0.687843, family: 'atelier_fern' };

const ROWS = [
  [
    [-1.143, 0.146, -18.938],
    22583,
    1.607095,
    -1.554069,
    -2.849274,
    0.864926,
    [0.198469, 0.980067, -0.008923],
    0.717239,
  ],
  [
    [-4.00256, 0.217494, -17.21875],
    33760,
    1.486713,
    -2.615109,
    2.581466,
    1.188,
    [0.19196, 0.980067, -0.051193],
    0.965511,
    1,
  ],
  [[-0.697, 0.153, -12.961], 4248, 1.009791, -3.1044, -2.272503, 1.129904, [0.184448, 0.980067, -0.073813], 0.7],
  [[-3.681, 0.261, -4.034], 4581, 2.021316, -4.885379, -4.668962, 1.106531, [-0.167647, 0.980067, 0.106603], 0.901457],
  [[-4.422, 0.26, -14.029], 2596, 0.416439, -3.12319, 0.929358, 1.302753, [0, 1, 0], 0.7],
  [[-0.697, 0.153, -12.961], 4248, 1.084486, -3.828687, -2.027955, 1.129904, [0.161089, 0.980067, -0.116275], 0.7],
  [[-1.206, 0.221, 7.684], 2698, 2.593965, -4.889695, 5.233355, 1.096169, [0, 1, 0], 0.7],
  [[-1.176, 0.157, -18.414], 3554, 0.58612, -3.686416, 2.017392, 1.237631, [0.172026, 0.980067, -0.09938], 0.7],
  [[-3.681, 0.261, -4.034], 4581, 0.678204, -4.297475, -1.532025, 0.859245, [0.168141, 0.980067, -0.105821], 0.7],
  [[-1.176, 0.157, -18.414], 3554, 3.223923, -4.41893, 2.865735, 1.089115, [0, 1, 0], 0.7],
  [[-1.206, 0.221, 7.684], 2698, 0.152361, -4.144496, 4.082984, 1.096169, [0, 1, 0], 0.7],
];

const T = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, i8: Int8Array };
let job = null,
  kept = null;
export function loadBackdrop() {
  return (job ||= (async () => {
    const u = new URL('../../../assets/heir/plant/backdrop.bin', import.meta.url);
    let z;
    if (u.protocol === 'file:') z = globalThis.process.getBuiltinModule('fs').readFileSync(u);
    else {
      const r = await fetch(u);
      if (!r.ok) throw new Error('missing backdrop.bin');
      z = await r.arrayBuffer();
    }
    const b = unbin(
      await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
    const hl = new Uint32Array(b, 0, 1)[0],
      H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))),
      S = {};
    for (const [k, [t, off, n]] of Object.entries(H.sec)) S[k] = new T[t](b, 4 + hl + off, n);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      pts = [];
    let tris = 0;
    const kit = H.meshes.map(({ part, n, box }, m) => {
      const g = {
        position: new Float32Array(n * 3),
        normal: new Float32Array(n * 3),
        uv: new Float32Array(n * 2),
        color: new Float32Array(n * 4),
        wind: new Float32Array(n * 4),
        extra: new Float32Array(n * 4),
      };
      const P = S['p' + m],
        N = S['n' + m],
        U = S['u' + m],
        C = S['c' + m],
        I = S['i' + m];
      for (let k = 0; k < 3; k++) {
        let v = 0;
        for (let i = 0; i < n; i++) {
          v = (v + P[k * n + i]) & 0xffff;
          g.position[i * 3 + k] = box[k] + (v / 65535) * box[k + 3];
        }
        lo[k] = Math.min(lo[k], box[k]);
        hi[k] = Math.max(hi[k], box[k] + box[k + 3]);
      }
      for (let i = 0; i < n * 3; i++) g.normal[i] = N[i] / 127;
      for (let i = 0; i < n * 2; i++) g.uv[i] = U[i] / 960 - 4;
      for (let i = 0; i < n * 4; i++) g.color[i] = C[i] / 65535;
      for (const [ch, w] of [
        ['wind', 'w'],
        ['extra', 'e'],
      ]) {
        const tab = S[w + 't' + m],
          ix = S[w + 'i' + m],
          o = g[ch];
        for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) o[i * 4 + k] = tab[ix[i] * 4 + k];
      }
      g.index = new Uint32Array(I.length);
      let v = 0;
      for (let i = 0; i < I.length; i++) g.index[i] = v += I[i];
      tris += I.length / 3;
      for (let i = 0; i < n; i += 200) pts.push(g.position[i * 3], g.position[i * 3 + 1], g.position[i * 3 + 2]);
      return { part: { ...part }, geometry: g, wood: false, fam: 'kept', placed: null };
    });
    return (kept = {
      id: 'kept-fern',
      name: 'kept-fern',
      kind: 'fern',
      species: 'fern',
      src: KEPT.family,
      x: KEPT.family,
      regrown: true,
      root: [0, 0, 0],
      lo,
      hi,
      pts: Float32Array.from(pts),
      groups: [],
      guests: [],
      kit,
      extraSprays: [],
      wall: false,
      height: KEPT.height,
      radius: KEPT.radius,
      tris,
      lean: [0, 0],
    });
  })().catch((e) => {
    console.warn('backdrop: ' + (e.message || e));
    return null;
  }));
}

const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < d;

export function holdBackdrop(C, { perch, plan, seed, ground, near: lead, back, q, busy }) {
  const G = C.G,
    E = G.engine,
    t = E?.options?.tune || {};
  if (
    !kept ||
    (t.hrfol_hold != null && +t.hrfol_hold === 0) ||
    !E?.hrFol?.on?.includes(KEPT.family) ||
    !E.occl?.resp?.get('leaf')?.wrap
  )
    return false;
  if (!near(perch, PERCH, 0.02) || !near(C.views[1].e, EYE, 0.02) || JSON.stringify(plan) !== PLAN || seed !== SEED)
    return false;
  const find = ([r, tris, , , , , , , own]) => {
    if (own) return { s: kept, id: kept.id };
    let best = null,
      bd = 1e9;
    for (const p of G.orig) {
      const s = p.s;
      if (s.kind !== 'fern' || p.added) continue;
      const d = Math.hypot(s.root[0] - r[0], s.root[1] - r[1], s.root[2] - r[2]);
      if (d > 0.05 || Math.abs(s.tris - tris) > tris * 0.1) continue;
      const w = d + Math.abs(s.tris - tris) / tris;
      if (w < bd) {
        bd = w;
        best = { s, id: p.id };
      }
    }
    return best;
  };
  const src = ROWS.map(find);
  if (src.filter(Boolean).length < ROWS.length - 3) return false;
  const st = C.stats;
  let made = 0;
  ROWS.forEach(([, , x, z, yaw, k, up, h], i) => {
    const e = src[i];
    const p =
      e &&
      G.clone(e.s, aboutUp(e.s.root, [x, ground(x, z) - 0.03, z], yaw, k, up), {
        tag: ['beds', 'backdrop'],
        guests: false,
        vary: false,
      });
    if (p) {
      C.occ.push([x, z, p.radius]);
      const b = (st.by.backdrop ||= [0, 0]);
      b[0]++;
      b[1] += e.s.tris;
      st.placed++;
      st.tris += e.s.tris;
      st.marks.push(['backdrop', e.id, +x.toFixed(2), +z.toFixed(2), +p.height.toFixed(2)]);
    } else if (!C.put('backdrop', i < plan.core ? lead : back, x, z, h, q)) return;
    made++;
    for (const o of busy) if (Math.hypot(o.root[0] - x, o.root[2] - z) < 0.6) C.remove(o);
  });
  E.hrFol.stats.held = made;
  return made > 0;
}
