const copyCover = (C) => {
  const o = { ...C };
  for (const k in o) if (ArrayBuffer.isView(o[k])) o[k] = o[k].slice();
  return o;
};
export function cleanEarly(E, Z) {
  if (!E || typeof E !== 'object') return null;
  const cover = E.cover || Z?.cover,
    list = E.pieces || (E.pos && E.idx ? [E] : E.outline ? [].concat(E.outline) : []);
  if (!cover?.top || !(cover.nx > 0) || !(cover.nz > 0) || !list.length) return null;
  const pieces = [];
  for (const P of list) {
    if (!P?.pos?.length || !P.idx?.length) return null;
    const pos = Float32Array.from(P.pos),
      idx = Uint32Array.from(P.idx),
      n = pos.length / 3;
    for (let i = 0; i < idx.length; i++) if (idx[i] >= n) return null;
    const shots = P.shots ?? E.shots;
    pieces.push({
      name: P.name || 'outline',
      pos,
      idx,
      ...(shots != null ? { shots: [].concat(Array.from(typeof shots === 'number' ? [shots] : shots)) } : {}),
    });
  }
  const out = { cover: copyCover(cover), pieces };
  if (E.role) out.role = E.role;
  if (E.seam) out.seam = E.seam;
  return out;
}
export async function earlyOf(G, Z, job) {
  try {
    const E = typeof G.early === 'function' ? await G.early(job, Z) : (job?.early ?? Z?.early);
    return cleanEarly(E, Z);
  } catch (e) {
    return null;
  }
}
