export function settledStraps(shot, b) {
  if (shot !== 'wide' || b.id !== 'tool' || !b.srec) return b.srec;
  const hz = b.rec.hz || 60,
    f1 = Math.min(b.rec.frames - 1, Math.round(0.3 * hz));
  return b.srec.map((r, i) => {
    const s = b.straps[i];
    if (s.kind !== 'handle' || f1 <= 0) return r;
    const w = s.pts.length * 3,
      o = Float32Array.from(r);
    for (let f = 0; f < f1; f++) o.copyWithin(f * w, f1 * w, (f1 + 1) * w);
    return o;
  });
}
