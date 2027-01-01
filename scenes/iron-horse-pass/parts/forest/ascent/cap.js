//
//
//

//
export function join(MODELS, list) {
  let at = MODELS.indexOf(list[0]);
  if (at < 0) {
    at = MODELS.length;
    MODELS.push(...list);
  }
  return at;
}

//
//
const busy = new Set();
export function stockOnly(prepare, ctx, trees, sites, MODELS, list) {
  if (busy.has(prepare)) return -1;
  if (!trees.some((t) => t.asc) && !MODELS.includes(list[0])) return -1;
  const at = join(MODELS, list);
  const rest = [],
    rs = [],
    tail = MODELS.splice(at);
  trees.forEach((t, i) => {
    if (!t.asc) {
      rest.push(t);
      rs.push(sites[i]);
    }
  });
  busy.add(prepare);
  try {
    prepare(ctx, rest, rs);
  } finally {
    MODELS.push(...tail);
    busy.delete(prepare);
  }
  return at;
}

//
export function ascHold(M, pick) {
  const MD = M.MODELS,
    at = MD.findIndex((m) => m.asc);
  if (at < 0) return null;
  const held = { MD, tail: MD.splice(at), mine: [] };
  for (let i = 0; i < pick.length; i++) if (pick[i] >= at) held.mine.push(i, pick[i]);
  return held;
}
export function ascPark(held, pick, use) {
  if (!held) return;
  for (let i = 0; i < held.mine.length; i += 2) {
    use.delete(held.mine[i + 1]);
    pick[held.mine[i]] = -1;
  }
}

//
export const ascLive = { stored: null };

//
//
export function ascRelease(held, pick, ctx) {
  if (!held) return;
  const { MD, tail, mine } = held;
  MD.push(...tail);
  const cap = Math.max(4, +(ctx.param?.('ascf_cap', ascLive.stored ? 48 : 14) ?? 14)),
    n = new Map();
  for (let i = 1; i < mine.length; i += 2) n.set(mine[i], (n.get(mine[i]) || 0) + 1);
  const to = new Map();
  if (n.size > cap) {
    const kind = (p) => MD[p].asc.cls || MD[p].asc.use,
      rank = [...n.keys()].sort((a, b) => n.get(b) - n.get(a) || a - b),
      first = new Map(),
      keep = new Set();
    for (const p of rank)
      if (!first.has(kind(p))) {
        first.set(kind(p), p);
        keep.add(p);
      }
    for (const p of rank) if (keep.size < cap) keep.add(p);
    for (const p of rank) if (!keep.has(p)) to.set(p, first.get(kind(p)));
  }
  for (let i = 0; i < mine.length; i += 2) pick[mine[i]] = to.get(mine[i + 1]) ?? mine[i + 1];
}

//
//
const hs = (i) => {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
};
export function ascSettle(trees, sites) {
  const done = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  let mean = 0;
  for (const t of trees) mean += (t.ascOcc || 0) / trees.length;
  const idx = trees
    .map((t, i) => i)
    .sort((a, b) => (trees[b].ascPx || 0) - (trees[a].ascPx || 0) || sites[a].id - sites[b].id);
  for (const i of idx) {
    const t = trees[i],
      s = sites[i],
      ci = Math.floor(t.x / 14),
      cj = Math.floor(t.z / 14);
    let push = 0,
      wsum = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const j of done.get(key(ci + a, cj + b)) || []) {
          const o = trees[j],
            d = Math.hypot(o.x - t.x, o.z - t.z);
          if (d > 14) continue;
          const w = 1 - d / 14;
          push += sites[j].sv * w;
          wsum += w;
        }
    const rnd = hs(s.id + 91) * 2 - 1;
    s.sv = wsum > 0.15 ? Math.max(-1, Math.min(1, (-push / wsum) * 1.6 + rnd * 0.5)) : rnd;
    if (Math.abs(s.sv) < 0.35) s.sv = (s.sv < 0 ? -1 : 1) * (0.35 + 0.3 * hs(s.id + 92));
    s.so = (t.ascOcc || 0) - mean;
    const k = key(ci, cj),
      l = done.get(k);
    if (l) l.push(i);
    else done.set(k, [i]);
  }
}
