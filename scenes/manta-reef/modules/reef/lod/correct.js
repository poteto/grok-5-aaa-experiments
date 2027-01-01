const REF = 1080 / (2 * Math.tan((54 * Math.PI) / 360));
export function correct(H, src, C, spacing = 1.2, keep = null, cap = null, tau = 1) {
  const K = (C && C[src.kind]) || 1,
    X = cap && cap[src.kind] > 0 ? Math.max(1, tau / cap[src.kind]) : 1;
  const eye = keep && keep.k > 0 && src.eye && src.near <= (keep.within ?? 4) ? src.eye : null;
  if (K === 1 && X === 1 && !eye) return;
  const G = H.groups,
    F = H.data,
    U = H.u32,
    S = src.v && !H.kind ? new Int8Array(src.v) : null;
  const err = new Float64Array(G),
    lvl = new Uint8Array(G),
    limb = new Uint8Array(G),
    ce = new Float64Array(G),
    out = new Float64Array(G),
    at = new Int32Array(G);
  for (let c = 0; c < H.count; c++) {
    const g = H.group[c];
    if (g < 0) continue;
    err[g] = F[c * 16 + 12];
    lvl[g] = H.level[c];
    at[g] = c * 16 + 4;
    limb[g] = H.kind ? (H.kind[c] ? 1 : 0) : S && S[src.i[H.src[U[c * 16 + 14] / 3] * 3] * 32 + 15] > 0 ? 1 : 0;
  }
  const pick = (t, l) => Math.max(1, (Array.isArray(t) ? t[Math.min(t.length, Math.max(1, l)) - 1] : t) || 1);
  const kids = Array.from({ length: G }, () => []);
  for (let c = 0; c < H.count; c++) if (H.pgroup[c] >= 0 && H.group[c] >= 0) kids[H.pgroup[c]].push(H.group[c]);
  const order = Array.from({ length: G }, (_, g) => g).sort((a, b) => lvl[a] - lvl[b] || a - b);
  for (const g of order) {
    if (!(err[g] > 0)) continue;
    let e = err[g] * pick(typeof K === 'number' || Array.isArray(K) ? K : limb[g] ? K.limb : K.solid, lvl[g]) * X;
    if (eye) {
      const p = at[g],
        d = Math.max(H.near || 0.25, Math.hypot(F[p] - eye[0], F[p + 1] - eye[1], F[p + 2] - eye[2]) - F[p + 3]);
      e = Math.max(e, (keep.k * d * tau) / REF);
    }
    let m = 0;
    for (const q of kids[g]) if (out[q] > m) m = out[q];
    ce[g] = m;
    out[g] = Math.fround(Math.max(e, m * Math.max(1, spacing)));
  }
  for (let c = 0; c < H.count; c++) {
    const g = H.group[c],
      p = H.pgroup[c];
    if (g >= 0 && out[g] > 0) F[c * 16 + 12] = out[g];
    if (p >= 0 && out[p] > 0) F[c * 16 + 13] = out[p];
  }
  if (H.gtab)
    for (let g = 0; g < G; g++)
      if (out[g] > 0) {
        H.gtab[g * 8 + 4] = out[g];
        H.gtab[g * 8 + 5] = ce[g];
      }
}
