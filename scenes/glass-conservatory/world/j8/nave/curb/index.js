import { shadeCurb } from './shade.js';
import { loadStored } from './store.js';
import { lodPart } from '../lod.js';

const MAT = 'nave_floor',
  BIAS = 0.25;
const STORED = new URL('../../../../assets/j8/nave/curb/stones.bin', import.meta.url);

async function carveLive() {
  const [{ buildAll }, site] = await Promise.all([import('./build.js'), import('./site.js')]);
  const R = buildAll(),
    g7 = R.C7.mesh.build();
  const D = {
    ni: R.C7.mesh.ni,
    before: R.before,
    taken: [...R.taken].map((id) => {
      const s = R.C7.stones[id];
      return { id, v0: s.v0, v1: s.v1, x: g7.position[s.v0 * 3], z: g7.position[s.v0 * 3 + 2] };
    }),
    blocks: R.blocks.map((b) => ({ id: b.s.id, geometry: b.geometry, levels: b.levels })),
  };
  site.release();
  return D;
}

export function compact(g, I) {
  const n = g.position.length / 3,
    map = new Int32Array(n).fill(-1),
    J = new Uint32Array(I.length);
  let m = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (map[v] < 0) map[v] = m++;
    J[i] = map[v];
  }
  const o = { index: J };
  for (const [k, w] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 4],
    ['wind', 4],
    ['extra', 4],
  ]) {
    const A = g[k];
    if (!A) continue;
    const B = (o[k] = new Float32Array(m * w));
    for (let v = 0; v < n; v++) {
      const t = map[v];
      if (t >= 0) for (let c = 0; c < w; c++) B[t * w + c] = A[v * w + c];
    }
  }
  return o;
}

let pending = null;

const report = (engine, st) =>
  Object.defineProperty(st, 'drawn', { enumerable: true, get: () => engine.j8nLod?.stats?.curb?.drawn ?? st.source });
const fits = (D, g) =>
  D &&
  g.index.length === D.ni &&
  D.taken.every(
    (t) => Math.abs(g.position[t.v0 * 3] - t.x) < 0.002 && Math.abs(g.position[t.v0 * 3 + 2] - t.z) < 0.002,
  );

export default {
  clay: [MAT, 'pave', 'soil'],
  env() {
    pending = loadStored(STORED).catch(() => null);
  },
  materials(M, { engine, K }) {
    if (!M[MAT]?.wgsl) return;
    M[MAT] = { ...M[MAT], wgsl: shadeCurb(M[MAT].wgsl, K) };
    engine.j8nCurb = { ok: true };
  },
  async late(parts, { engine }) {
    const st = engine.j8nCurb,
      job = pending || loadStored(STORED).catch(() => null);
    pending = null;
    if (!st?.ok) return parts;
    const src = parts.find((p) => p.name === 'nave_floor-curb');
    if (!src?.geometry?.index) return parts;
    const t0 = performance.now();
    globalThis.fastNeed?.(STORED);
    let D = await job,
      live = false;
    if (!fits(D, src.geometry)) {
      D = await carveLive();
      live = true;
    }
    if (!fits(D, src.geometry)) {
      console.warn('j8 curb: the curb mesh has changed');
      return parts;
    }
    const I = src.geometry.index,
      gone = new Uint8Array(src.geometry.position.length / 3);
    for (const t of D.taken) gone.fill(1, t.v0, t.v1);
    const keep = new Uint32Array(I.length),
      cut = [];
    let nk = 0;
    for (let t = 0; t < I.length; t += 3) {
      if (gone[I[t]]) cut.push(I[t], I[t + 1], I[t + 2]);
      else {
        keep[nk++] = I[t];
        keep[nk++] = I[t + 1];
        keep[nk++] = I[t + 2];
      }
    }
    const out = parts.filter((p) => p !== src);
    out.push({ ...src, geometry: { ...src.geometry, index: keep.slice(0, nk) }, j8nFrom: src });
    out.push({ ...src, name: 'nave_floor-curb-j7', geometry: compact(src.geometry, cut), j8n: 'old' });
    const source = D.blocks.reduce((n, b) => n + b.levels[0].tris, 0);
    out.push(
      lodPart(
        { name: 'j8n_curb-stones', mat: MAT, doubleSided: true },
        D.blocks.map((b) => ({ geometry: b.geometry, levels: b.levels })),
        { bias: BIAS },
      ),
    );
    for (const b of D.blocks) {
      b.geometry = null;
      b.levels = null;
    }
    engine.j8nStats.curb = report(engine, {
      before: D.before,
      source,
      drawn: source,
      blocks: D.blocks.length,
      live,
      ms: Math.round(performance.now() - t0),
    });
    D = null;
    return out;
  },
};
