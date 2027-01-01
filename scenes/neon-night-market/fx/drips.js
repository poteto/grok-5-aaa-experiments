export function packDrips(S, o) {
  const views = [
    [2.090308971794857, 1.4624393238621736, 0],
    [2.1137623775471486, 1.9570902647741315, -3.9],
  ];
  const D = S.drips
    .map((d) => ({ d, r: Math.min(...views.map((e) => Math.hypot(d.a[0] - e[0], d.a[2] - e[2]))) }))
    .filter((q) => q.r < 14)
    .sort((a, b) => a.r - b.r)
    .slice(0, 24);
  D.forEach(({ d }, i) => o.set([...d.a, d.rate || 1, ...d.b, 0], i * 8));
  return D.length;
}
