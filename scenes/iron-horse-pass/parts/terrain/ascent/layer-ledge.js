//
//
import { decodeMesh, decodePatch, expand, fill } from './ledge-codec.js';
import { ledgeMat } from './ledge-mat.js';
import { expandStones, expandPlants } from './loose.js';

//
export const GROUPS = { landing: 0, flank: 1, boulders: 0, bank: 0, talus: 0, plants: 1 };

const key = (x, z) => Math.round(x * 10) + ',' + Math.round(z * 10);

export async function layer(env, base) {
  const b = await env.load('terrain-ascent-ledge.bin');
  if (!b) return null;
  const t0 = performance.now(),
    D = base.unpack(b);
  const on = (g) => +env.param('ledge_' + g, GROUPS[g] ?? 1) > 0;
  const job = env.baking
    ? null
    : Promise.all(
        D.tiles.map(async (t) => ({ w: t.w, h: t.h, data: await base.image(t.img, t.w, t.h), repeat: true })),
      );
  const pieces = [],
    drop = [],
    gone = new Set(),
    hide = new Set(),
    plants = [],
    patches = [];
  for (const G of D.groups) {
    if (!on(G.name)) continue;
    if (G.mesh) pieces.push({ ...decodeMesh(G.mesh), ...(G.props || {}) });
    if (G.stones)
      pieces.push({
        ...expand(D.K, G.stones, G.base || D.base),
        name: 'ledge-' + G.name + (G.mesh ? '-stones' : ''),
        ...(G.props || {}),
      });
    //
    const S = G.skin,
      P = S && base.pieces.find((q) => q.name === S.from);
    if (P && P.pos.length / 3 === S.n) {
      const n = S.n,
        col = new Uint8Array(n * 4),
        lit = new Uint8Array(n * 4),
        aux = new Uint8Array(n * 4),
        uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) fill(S.a, n, i, col, lit, aux, uv, S.ds || 1, 0);
      const pos = Float32Array.from(P.pos);
      for (let i = 0; i < n; i++) pos[i * 3 + 1] -= S.dy[i] * 0.05;
      pieces.push({
        name: 'ledge-' + G.name + '-skin',
        pos,
        nrm: P.nrm,
        idx: P.idx,
        col,
        lit,
        aux,
        uv,
        ...(S.props || {}),
      });
      drop.push(S.from);
    }
    //
    if (G.patch) patches.push({ ...G.patch, job: env.baking ? null : base.atlas(G.patch.atlas, G.patch.xg > 0) });
    //
    for (let i = 0; G.gone && i < G.gone.length; i += 2) gone.add(key(G.gone[i], G.gone[i + 1]));
    for (let i = 0; G.hide && i < G.hide.length; i += 2) hide.add(key(G.hide[i], G.hide[i + 1]));
    if (G.plants && on('plants')) for (const v of G.plants) plants.push(v);
  }
  const keep = (I, out) => {
    const o = [];
    for (let i = 0; i < I.length; i += 10)
      if (!out.has(key(I[i], I[i + 2]))) for (let k = 0; k < 10; k++) o.push(I[i + k]);
    return o;
  };
  for (const Q of patches) {
    Q.mesh = { ownSun: true, cast: false, cull: 'back', ...decodePatch(Q), ...(Q.props || {}) };
    if (Q.job) Q.mesh.atlas = await Q.job;
    else delete Q.mesh.uv;
  }
  const edit = (ps) =>
    ps
      .flatMap((P) => {
        const Q = patches.find((q) => q.from === P.name);
        if (Q && P.pos.length / 3 === Q.cutN) {
          const idx = [];
          for (let t = 0; t < P.idx.length; t += 3) {
            const a = P.idx[t],
              c = P.idx[t + 1],
              d = P.idx[t + 2];
            if (!(Q.cut[a] && Q.cut[c] && Q.cut[d])) idx.push(a, c, d);
          }
          return [{ ...P, idx: Uint32Array.from(idx) }, Q.mesh];
        }
        return [P];
      })
      .map((P) => {
        if (P.name === 'ascent-talus' && gone.size && base.Z.stones) {
          const I = keep(base.Z.stones.I, gone);
          return I.length ? { ...P, ...expandStones(base.Z.stones.K, Float32Array.from(I)) } : null;
        }
        if (P.name === 'ascent-plants' && (hide.size || plants.length) && base.Z.plants) {
          const I = keep(base.Z.plants.I, hide);
          for (const v of plants) I.push(v);
          return { ...P, ...expandPlants(base.Z.plants.K, Float32Array.from(I), base.Z.sun) };
        }
        return P;
      })
      .filter(Boolean);
  const textures = job ? await job : [];
  const dbg = +env.param('ledgecheck', 0);
  console.log(
    `ledge: ${[...pieces, ...patches].map((p) => p.name).join(' ')} built in ${(performance.now() - t0).toFixed(0)} ms`,
  );
  return { pieces, drop, edit, textures, wgsl: job ? ledgeMat({ ...D.mat, debug: dbg }) : undefined };
}
