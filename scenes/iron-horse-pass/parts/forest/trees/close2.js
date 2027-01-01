//
//
const hsh = (i) => {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
};

function tallest(t, views) {
  let m = 0;
  for (const v of views)
    for (const c of v.cams || [v.c]) {
      const q = c.proj(t.x, t.y + t.height * 0.5, t.z);
      if (!q) continue;
      const s = (t.height / (q.w * c.th)) * 540;
      if (s > m && Math.abs(q.x) < 1.05 + s / 2000 && Math.abs(q.y) < 1 + s / 1080) m = s;
    }
  return m;
}

export function handBackClose(trees, views, lim = 260) {
  if (!(lim > 0) || views.length < 3) return 0;
  const early = views.slice(0, -2),
    late = views.slice(-2);
  const near = early.flatMap((v) => v.cams || [v.c]);
  let n = 0;
  for (const t of trees) {
    if (t.s2 !== 1 || t.scrub || t.height < 6) continue;
    if (!near.some((c) => (c.p[0] - t.x) ** 2 + (c.p[2] - t.z) ** 2 < 400 * 400)) continue;
    const a = tallest(t, early),
      j = lim * (0.85 + 0.3 * hsh((t.id | 0) * 3 + 17));
    if (a < j) continue;
    const b = tallest(t, late);
    if (b < 100 || (!t.second && b < 0.5 * a) || ((t.hero || t.framing) && b < 0.6 * a)) {
      t.s2 = 0;
      delete t.s2w;
      n++;
    }
  }
  return n;
}
