//
//
//
import { AW, S0 } from './chasm-bridge-data.js';

//
//
export const WOOD_PER = AW / 2;
export const woodRows = (n) => Math.ceil(n / WOOD_PER);
const b8 = (v) => Math.round((v < 0 ? 0 : v > 1 ? 1 : v || 0) * 255);

/*                                                                                                                         */
export function woodSite(K) {
  const o = { ...(globalThis.WOOD_SITE || {}), ...(K.D.woodSite || {}) };
  const falls = o.falls || [
    { s: (K.T0 + K.T1) / 2 + 3, half: (K.T1 - K.T0) / 2 + 10, d0: 18, d1: 44, k: 1 },
    ...(K.second ? [{ s: (K.second.s0 + K.second.s1) / 2, half: K.second.Ln / 2 + 7, d0: 19, d1: 42, k: 0.65 }] : []),
  ];
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return {
    falls,
    ground: o.ground || ((s, l = 0) => K.G(s, l)), //
    spray:
      o.spray ||
      ((s, d) => {
        let k = 0;
        for (const f of falls)
          k = Math.max(k, f.k * ss(f.d0, f.d1, d) * (1 - ss(0.65, 1.45, Math.abs(s - f.s) / f.half)));
        return k;
      }),
  };
}

/*                                                                               */
export function putWood(A, row0, i, p, r) {
  const o = ((row0 + Math.floor(i / WOOD_PER)) * AW + (i % WOOD_PER) * 2) * 4;
  A[o] = b8(r.years / 60);
  A[o + 1] = b8(r.wear);
  A[o + 2] = b8(r.damp);
  A[o + 3] = b8(r.soot);
  A[o + 4] = b8(r.growth);
  A[o + 5] = b8(r.repair);
  A[o + 6] = b8(r.spray);
  A[o + 7] = b8(r.spare);
  p.wood = r;
}

//
export const WOOD_API = /* wgsl */ `
struct CbAge { core: vec3f, grey: vec3f, silver: f32, years: f32, wear: f32, damp: f32, soot: f32, growth: f32, repair: f32, spray: f32, spare: f32, open: f32, dose: f32, wet: f32, contact: f32 };
fn cbAge(P: wkPart, x: f32, face: u32) -> CbAge {
  let S = wParts[u32(P.g.y) - 2u];
  var a: CbAge;
  a.core = S.x.rgb; a.grey = S.c.rgb; a.silver = S.x.w;
  let mi = u32(S.y.x + 0.5); let nRow = u32(S.y.w) >> 8u; let row = i32(u32(S.o.w) + ${S0}u + nRow * 5u + mi / 512u); let col = i32((mi % 512u) * 2u);
  let t0 = textureLoad(wAtlas, vec2i(col, row), 0); let t1 = textureLoad(wAtlas, vec2i(col + 1, row), 0);
  a.years = t0.x * 60.0; a.wear = t0.y; a.damp = t0.z; a.soot = t0.w;
  a.growth = t1.x; a.repair = t1.y; a.spray = t1.z; a.spare = t1.w;
  let m = i32(mi); let mr = m / 64; let mx = (m - mr * 64) * 16 + clamp(i32(x / max(P.o.w, 0.01) * 16.0), 0, 15);
  let M = textureLoad(wAtlas, vec2i(mx, i32(S.o.w) + ${S0} + mr * 4 + i32(select(face, 0u, face >= 4u))), 0);
  a.open = M.x; a.dose = M.y; a.wet = M.z; a.contact = M.w;
  return a;
}
`;

/*                                                                                                              */
export async function woodAsset(name) {
  try {
    const url = new URL('../../assets/' + name, import.meta.url);
    let buf;
    if (url.protocol === 'file:') {
      const spec = 'node:fs';
      const fs = await import(/* @vite-ignore */ spec);
      const b = fs.readFileSync(url);
      buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    } else {
      const r = await fetch(url);
      if (!r.ok) return null;
      buf = await r.arrayBuffer();
    }
    const u = new Uint8Array(buf, 0, 2);
    if (u[0] === 0x1f && u[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return new Uint8Array(buf);
  } catch (e) {
    return null;
  }
}
