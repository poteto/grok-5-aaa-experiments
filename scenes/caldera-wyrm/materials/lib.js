import { unpack } from './codec.js';
import { loadAsset } from '../engine/util.js';

export const LAYERS = ['bedrock', 'cliff', 'clinker', 'ropy', 'scree', 'scoria', 'ash', 'snow', 'slope'];
export const FILES = ['surf-rock', 'surf-lava', 'surf-loose'];
export const SIZE = 1024;
import { worldTake, worldJob } from '../fast/world/pool.js';
import LOOK from './look.js';
import { FLOW } from './lavaflow.js';
const assetUrl = (name) => new URL(`./assets/${name}.bin`, import.meta.url).href;
export const getAsset = (name) => {
  const url = assetUrl(name);
  if (name === 'lava-rafts') {
    const rc = LOOK.motion?.rafts ?? FLOW.rafts;
    return worldTake('surface:lava-rafts', () =>
      worldJob('lavaRafts', [url, rc], { prio: 1, local: async () => unpack(await loadAsset(url)) }),
    );
  }
  return worldTake('surface:' + name, () =>
    worldJob('surface', [url], { prio: 1, local: async () => unpack(await loadAsset(url)) }),
  );
};

const MACRO = /* wgsl */ `@main {
  let uv = (vec2f(id.xy) + 0.5) / 1024.0;
  let w = vec2f(m_fbm(uv, vec2i(4), 4, 301), m_fbm(uv, vec2i(4), 4, 311)) * 0.12;

  var mound = 0.0; let pp = vec2i(10, 18); let q = uv * vec2f(pp); let ci = vec2i(floor(q)); let cf = q - floor(q);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let o = vec2i(x, y); let r = m_r4(m_wrap(ci + o, pp), 341); if (r.w > 0.75) { continue; }
    let rad = min(0.25 - 0.4 * log(0.08 + 0.92 * r.z), 0.9); let d = cf - vec2f(o) - r.xy;
    mound += rad * exp(-dot(d, d) / (2.0 * rad * rad));
    }
    }
  textureStore(D, id.xy, clamp(vec4f(0.5 + m_fbm(uv + w, vec2i(4), 8, 321) * 1.1, 0.5 + m_fbm(uv, vec2i(8), 7, 331) * 1.1,
    0.07 + mound * 0.3 + m_fbm(uv, vec2i(32), 4, 342) * 0.15, 0.5 + (m_ridge(uv + w, vec2i(6), 7, 351) - 0.53) * 1.2), vec4f(0), vec4f(1)));
}`;

const FILL = /* wgsl */ `
fn at(o: i32, n: i32, c: vec2i) -> f32 { let w = (c + n) & vec2i(n - 1); return R[o + w.y * n + w.x]; }
@main { var o = vec4f(0.5, 0.5, 0.8, 0.5); let l = i32(id.z);
  for (var k = 0; k < 4; k++) { let e = Q[l * 4 + k]; if (e.y == 0) { continue; }
    let u = (vec2f(id.xy) + 0.5) * (f32(e.y) / ${SIZE}.0) - 0.5; let b = vec2i(floor(u)); let f = u - floor(u);
    o[k] = mix(mix(at(e.x, e.y, b), at(e.x, e.y, b + vec2i(1, 0)), f.x), mix(at(e.x, e.y, b + vec2i(0, 1)), at(e.x, e.y, b + 1), f.x), f.y);
    }
  textureStore(D, id.xy, l, o); }`;

const FIN = (K, dep, ca) => /* wgsl */ `
const NN = ${SIZE};
const DEP = array<f32, ${K}>(${dep.map((x) => x.toFixed(2)).join(',')});
const CA = array<vec2f, ${K}>(${ca.map((x) => `vec2f(${x[0].toFixed(3)}, ${x[1].toFixed(3)})`).join(',')});
fn L(c: vec2i, l: i32) -> f32 { return textureLoad(S, (c + NN) % NN, l, 0).x; }
fn G(c: vec2i, l: i32, r: i32) -> vec2f {
  return vec2f(L(c + vec2i(r, 0), l) - L(c - vec2i(r, 0), l), L(c + vec2i(0, r), l) - L(c - vec2i(0, r), l)) / f32(2 * r);
}
@main {
  let c = vec2i(id.xy); let l = i32(id.z); let s = textureLoad(S, c, l, 0);

  let g0 = mix(G(c, l, 1), G(c, l, 3), 0.35) * DEP[l];
  let g = clamp(g0 * inverseSqrt(1.0 + dot(g0, g0) * 0.3), vec2f(-2.0), vec2f(2.0));

  let cv = clamp(1.0 + (s.z / CA[l].x - 1.0) * CA[l].y, 0.5, 1.4);
  var w = clamp(s.y * cv, 0.0, 1.0);
  if (l == 8) { w = s.w; }
  textureStore(D, id.xy, l, vec4f(g / 4.0 + 0.5, s.x, w));
}`;

export async function buildLibrary(G, packs, cavK = {}, extra = []) {
  const N = SIZE,
    ALL = [...LAYERS, ...extra],
    K = ALL.length;
  const mk = G.kernel('macro', [['D', 'rgba8unorm']], MACRO),
    fk = G.kernel(
      'fill',
      [
        ['R', 'buf:f32'],
        ['Q', 'buf:vec2i'],
        ['D', '[]rgba16float'],
      ],
      FILL,
    );
  const P = {},
    meta = {};
  for (const p of await packs) {
    Object.assign(P, p.planes);
    Object.assign(meta, p.meta);
  }
  const macro = G.tex(1024, 1024, 'rgba8unorm', { mips: 11 });
  (await mk).run([macro], 1024, 1024);
  let tot = 0;
  const Q = new Int32Array(K * 8),
    list = [];
  ALL.forEach((nm, l) =>
    ['h', 't', 'c', 'a'].forEach((ch, k) => {
      const a = P[`${nm}.${ch}`];
      if (!a) return;
      Q[l * 8 + k * 2] = tot;
      Q[l * 8 + k * 2 + 1] = a.n;
      list.push([a, tot]);
      tot += a.length;
    }),
  );
  const all = new Float32Array(tot);
  for (const [a, o] of list) all.set(a, o);
  const rb = G.sbo(all),
    qb = G.sbo(Q);
  const src = G.tex(N, N, 'rgba16float', { layers: K, mips: 6 });
  (await fk).run([rb, qb, src], N, N, K);
  await G.mips(src);
  const lib = G.tex(N, N, 'rgba8unorm', { layers: K, mips: 11 });
  (
    await G.kernel(
      'finish',
      [
        ['S', 'arr'],
        ['D', '[]rgba8unorm'],
      ],
      FIN(
        K,
        ALL.map((nm) => meta[nm].depth * N),
        ALL.map((nm) => [meta[nm].cav, cavK[nm] ?? 0.6]),
      ),
    )
  ).run([src, lib], N, N, K);
  await G.mips(lib);
  await G.mips(macro);
  G.done().then(
    () => {
      src.destroy();
      rb.destroy();
    },
    () => {
      src.destroy();
      rb.destroy();
    },
  );
  G.bytes -= tot * 4;
  return { lib, macro, meta };
}
