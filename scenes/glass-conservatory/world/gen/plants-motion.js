export function motionFor(bank = 0) {
  let slot = 0;
  const next = () => {
    const s = (slot++ * 1361) % 1365;
    return (bank * 1365 + s + 1) / 4096;
  };
  return {
    next,
    plant(B) {
      const ph = next();
      for (const k in B.bins) {
        const m = B.bins[k].m,
          d = m.d;
        for (let i = B.marks[k][0]; i < m.n; i++) {
          d[i * 20 + 13] = ph;
          d[i * 20 + 15] = B.stiff;
        }
      }
      const A = B.F.anchors;
      for (let a = B.a0; a < A.length; a++) {
        A[a].wind[1] = A[a].phase = ph;
        A[a].wind[3] = B.stiff;
      }
    },
  };
}

export function flutterFill(d, v0, v1, to = 0.35) {
  let mx = 0;
  for (let i = v0; i < v1; i++) {
    const o = i * 20;
    if (d[o + 16] < 3 && d[o + 14] > mx) mx = d[o + 14];
  }
  if (mx >= to) return;
  const k = mx > 0.04 ? Math.min(4, to / mx) : 0;
  for (let i = v0; i < v1; i++) {
    const o = i * 20;
    if (k) d[o + 14] = Math.min(1, d[o + 14] * k);
    else if (d[o + 16] < 3 && d[o + 12] > 0) {
      const v = Math.min(1, Math.max(0, d[o + 7]));
      d[o + 14] = to * v * v * Math.min(1, d[o + 12] * 5);
    }
  }
}

export function thinAnchors(list) {
  const gap = { bloom: 0.22, perch: 0.9, pad: 0.3 },
    max = { bloom: 70, perch: 50, pad: 16 },
    kept = { bloom: [], perch: [], pad: [] },
    out = [];
  const ok = list
    .filter((a) => a.pos?.every(Number.isFinite) && a.up?.every(Number.isFinite))
    .sort((a, b) => (b.rig ? 1 : 0) - (a.rig ? 1 : 0) || b.up[1] * (b.r || 0.03) - a.up[1] * (a.r || 0.03));
  for (const a of ok) {
    const K = kept[a.kind];
    if (!K) {
      out.push(a);
      continue;
    }
    if (a.kind === 'perch' && (a.up[1] < 0.6 || a.pos[1] > 6)) continue;
    if (
      K.length >= max[a.kind] ||
      K.some((b) => Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]) < gap[a.kind])
    )
      continue;
    K.push(a);
    out.push(a);
  }
  return out;
}
