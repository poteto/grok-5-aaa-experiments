export function dropStrayFaces(blocks, drop, P) {
  const key = (v) =>
    `${Math.round(P[v * 3] * 5000)},${Math.round(P[v * 3 + 1] * 5000)},${Math.round(P[v * 3 + 2] * 5000)}`;
  const gone = new Set();
  for (const b of blocks) for (const pc of b.pcs) if (drop.has(pc.I[0])) for (const v of pc.V) gone.add(key(v));
  for (const b of blocks)
    for (const pc of b.pcs)
      if (!drop.has(pc.I[0]) && pc.V.some((v) => gone.has(key(v)))) for (const v of pc.I) drop.add(v);
  return drop;
}
