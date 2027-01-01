import { packPoseForm } from '../../modules/creature/prep.js';

export const HOST = 24,
  EXTRA = 48;
let held = null;

export function holdExtra(F, spec) {
  held = null;
  if (!F?.shapes) return F;
  const n = spec.mesh.count || spec.mesh.pos.length / 3;
  const ok = F.shapes.filter((s) => s?.delta?.length >= 3 * n);
  const keep = ok.filter((s) => !s.extra).slice(0, HOST),
    K = new Set(keep);
  const more = ok.filter((s) => !K.has(s));
  if (!more.length) return F;
  if (more.length > EXTRA)
    console.warn(
      `[foxbody] ${more.length} extra shapes, only ${EXTRA} fit; dropped: ` +
        more
          .slice(EXTRA)
          .map((s) => s.name)
          .join(', '),
    );
  const packs = [];
  for (let i = 0; i < Math.min(more.length, EXTRA); i += HOST)
    packs.push(packPoseForm(spec.mesh, { shapes: more.slice(i, Math.min(i + HOST, EXTRA)) }));
  held = {
    n,
    packs,
    list: more
      .slice(0, EXTRA)
      .map((s) => ({
        name: s.name || '',
        weights: Float32Array.from(s.weights || [0, 0]),
        t0: s.t0 ?? F.t0 ?? -0.5,
        hz: s.hz ?? F.hz ?? 30,
      })),
  };
  F.shapes = keep;
  return F;
}

export function addExtra(P) {
  const H = held;
  held = null;
  const Fm = P.form;
  if (!H || !Fm?.data || H.n !== P.n) return;
  const n = H.n,
    all = [Fm, ...H.packs.filter(Boolean)],
    tot = all.reduce((a, p) => a + p.entries, 0),
    base = Fm.base;
  const out = new Uint32Array(base + 4 * tot);
  let e = 0;
  for (let v = 0; v < n; v++) {
    out[v] = e;
    let off = 0;
    for (let k = 0; k < all.length; k++) {
      const p = all[k],
        D = p.data,
        a = D[v],
        b = D[v + 1];
      for (let q = a; q < b; q++, e++) {
        const i = p.base + 4 * q,
          o = base + 4 * e;
        out[o] = D[i] + off;
        out[o + 1] = D[i + 1];
        out[o + 2] = D[i + 2];
        out[o + 3] = D[i + 3];
      }
      off += HOST;
    }
  }
  out[n] = e;
  Fm.data = out;
  Fm.entries = e;
  Fm.extra = H.list;
}

export const extraBytes = 8 * EXTRA;
export function extraCode(c, NB) {
  if (c.includes('fn fxPw(')) return c;
  const a = /e\s*<\s*e0\s*\+\s*24u/,
    b = /let\s+w0\s*=\s*pwAt\(\s*s\s*\)\s*;\s*let\s+w1\s*=\s*pwAt\(\s*s\s*\+\s*24u\s*\)\s*;/,
    f = /fn\s+pwAt\s*\([^)]*\)\s*->\s*f32\s*\{[^}]*\}/;
  if (!a.test(c) || !b.test(c) || !f.test(c) || !/\bbones\s*:\s*array\s*</.test(c)) return null;
  return c
    .replace(
      f,
      (m) =>
        m +
        `\nfn fxPw(s: u32, k: u32) -> f32 { if (s < 24u) { return pwAt(s + 24u * k); } let j = s - 24u + ${EXTRA}u * k; return bones[${2 * NB}u + (j >> 4u)][(j >> 2u) & 3u][j & 3u]; }`,
    )
    .replace(a, `e < e0 + ${HOST + EXTRA}u`)
    .replace(b, 'let w0 = fxPw(s, 0u); let w1 = fxPw(s, 1u);');
}

export function extraAt(P, name, NB = 42) {
  const j = P?.form?.extra?.findIndex((s) => s.name === name) ?? -1;
  return j < 0 ? null : `bones[${2 * NB + (j >> 4)}u][${(j >> 2) & 3}u][${j & 3}u]`;
}
