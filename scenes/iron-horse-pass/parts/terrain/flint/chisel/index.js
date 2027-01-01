//
import { LAYOUT } from './layout.js';
import { chartMesh } from './atlas.js';
import { V, azn } from './vec.js';
import { grainTexture, grainWGSL } from './grain.js';
import { unpackSet } from '../kit.js';
import { refine } from './relief.js';

//
export function makeFrame(f) {
  const N = azn(f.az, 90),
    T = [N[2], 0, -N[0]];
  return {
    az: f.az,
    N,
    T,
    o: f.o,
    P: (s, y, w = 0) => [f.o[0] + T[0] * s + N[0] * w, y, f.o[2] + T[2] * s + N[2] * w],
    D: (s, y, w) => V.norm([T[0] * s + N[0] * w, y, T[2] * s + N[2] * w]),
    S: (p) => [(p[0] - f.o[0]) * T[0] + (p[2] - f.o[2]) * T[2], p[1], (p[0] - f.o[0]) * N[0] + (p[2] - f.o[2]) * N[2]],
  };
}

//
//
export const densityFor = (o, seen) =>
  seen
    ? (C) => {
        if (C.hid) return 8;
        let f = -1;
        for (const e of o.eyes || [[-59, -2, 99.5]]) {
          const d = V.norm(V.sub(e, C.c));
          f = Math.max(f, V.dot(d, C.F.n));
        }
        let k = C.c[2] < 26 ? 1.4 : 1;
        if (C.s.ground) k *= 1.6;
        else if (f < -0.15) k *= 2;
        else if (f < 0.2) k *= 1.25;
        if (C.c[1] < -20) k *= 1.5;
        return k;
      }
    : null;

//
export function restore(Z, L = LAYOUT) {
  const B = { S: Z.faces, FR: {} };
  for (const k in L.frames) B.FR[k] = makeFrame(L.frames[k]);
  Object.assign(B, Z.body || {});
  const M = Z.M,
    o = { ...Z.o };
  const S = chartMesh(M, B, { ...o, seen: Z.seen });
  o.density = densityFor(o, Z.seen);
  const st = null;
  return { B, L, M, S, A: Z.A, seen: Z.seen, st, o };
}

export function assemble({ B, L, M, S, K, A, st, o }) {
  //
  const at = K.atlas;
  for (let i = 0; i < S.n; i++) {
    const q =
      (Math.min(at.h - 1, (K.uv[i * 2 + 1] * at.h) | 0) * at.w + Math.min(at.w - 1, (K.uv[i * 2] * at.w) | 0)) * 4;
    A.col[i * 4] = at.col[q];
    A.col[i * 4 + 1] = at.col[q + 1];
    A.col[i * 4 + 2] = at.col[q + 2];
    A.lit[i * 4 + 2] = 255;
    A.lit[i * 4 + 3] = 0;
    A.col[i * 4 + 3] = at.col[q + 3];
  }
  const piece = {
    name: 'chisel-close',
    pos: K.pos,
    nrm: S.nrm,
    idx: S.idx,
    col: A.col,
    lit: A.lit,
    aux: A.aux,
    bent: A.bent,
    uv: K.uv,
    atlas: K.atlas,
    ownSun: true,
  };
  return { B, L, M, S, K, A, st, piece };
}

export function makeSet(g, heightAt) {
  const cover = g.cover;
  //
  const P = g.K.fade ? refine({ ...g.piece }, g.S, g.M, g.K) : { ...g.piece };
  delete P.aux;
  g.worn = P.nrm;
  delete P.nrm;
  P.pos = P.pos.map((v) => Math.round(v * 512) / 512);
  for (let i = 0; i < P.lit.length; i += 4) {
    P.lit[i + 1] = 128 + (P.lit[i + 1] >> 1);
  }
  //
  const at = P.atlas;
  for (let i = 0; i < at.col.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      at.col[i + c] = (at.col[i + c] & 0xfe) | 1;
      at.nrm[i + c] = (at.nrm[i + c] & 0xfc) | 2;
    }
    at.col[i + 3] = (at.col[i + 3] & 0xf0) | 8;
    at.lit[i] = (at.lit[i] & 0xf8) | 4;
    at.lit[i + 1] = (at.lit[i + 1] & 0xf8) | 4;
    at.lit[i + 2] = at.lit[i + 2] > 247 ? 255 : at.lit[i + 2] & 0xf0;
    at.lit[i + 3] = (at.lit[i + 3] & 0xf0) | 8;
  }
  return {
    role: 'close',
    look: { curve: 0, grey: 0.08, model: 0, deep: 0, form: 0.2, shade: 1.05 },
    skyLight: { near: 0.95, level: 0.95, occl: 0.65, resp: 0.55, sat: 0.68 },
    pieces: [P],
    cover,
    mip: 0.8,
    textures: [grainTexture()],
    wgsl: grainWGSL(at.w * g.K.texel, at.h * g.K.texel),
  };
}

export async function build(env) {
  const b = env.load && (await env.load('terrain-flint-chisel-lite.bin'));
  if (!b) return null;
  const G = await import('./lite.js'),
    job = G.open(unpackSet(b));
  return G.close(job, [
    G.fill(
      job,
      G.plan(job).map((p) => p.id),
    ),
  ]);
}
