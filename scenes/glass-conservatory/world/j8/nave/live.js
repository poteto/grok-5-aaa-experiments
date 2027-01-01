const BAKED = { kind: 'ground', ao: 0.6, sun: 0.4 };
export const LIVE = 0;
const val = (v, d) => (v == null || v === '' ? d : +v);

function boxOf(pts) {
  const min = [1e9, 1e9, 1e9],
    max = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pts.length; i++) {
    const k = i % 3,
      v = pts[i];
    if (v < min[k]) min[k] = v;
    if (v > max[k]) max[k] = v;
  }
  return { min: [min[0] - 0.05, min[1] - 0.02, min[2] - 0.05], max: [max[0] + 0.05, max[1] + 0.06, max[2] + 0.05] };
}
function inst(M, pts) {
  const s = 16 * Math.max(1, Math.floor(M.length / 16 / 400));
  for (let i = 0; i + 15 < M.length; i += s) pts.push(M[i + 3], M[i + 7], M[i + 11]);
}
function pointsOf(o, pts) {
  const D = o.j8nLod;
  if (D?.kind === 'tiles') {
    const B = D.box;
    for (let i = 0; i < D.n * 6; i += 6)
      if (B[i + 3] >= 0)
        pts.push(
          B[i] - B[i + 3],
          B[i + 1] - B[i + 4],
          B[i + 2] - B[i + 5],
          B[i] + B[i + 3],
          B[i + 1] + B[i + 4],
          B[i + 2] + B[i + 5],
        );
    return;
  }
  if (D?.kind === 'kit') {
    if (!D.i) inst(D.kit.inst, pts);
    return;
  }
  if (o.instData && o.instCount > 1) return inst(o.instData, pts);
  const P = o.geometry?.position;
  if (!P) return;
  const s = 3 * Math.max(1, Math.floor(P.length / 3 / 4000));
  for (let i = 0; i < P.length; i += s) pts.push(P[i], P[i + 1], P[i + 2]);
}

export function liveShade(e, r, parts) {
  const t = e.options?.tune || {},
    all = val(t.j8_nave_live, LIVE);
  e.j8nShade = {};
  if (!(all > 0)) return;
  const Q = (e.j8shade ||= []);
  for (const { n, p, K } of parts) {
    const k = all * val(t['j8_nave_live_' + n], 1);
    if (p.live === false || !(k > 0)) continue;
    const pts = [];
    for (const o of r.objects) {
      if (o.j8nCaster || o.shade != null || o.dlod) continue;
      if (o.j8n > 0 && o.j8nOwner === n) {
        if (o.j8nLod || /^j8n_/.test(o.name || '')) pointsOf(o, pts);
      } else if (
        !o.j8nOwner &&
        (o.name || '').startsWith(`j8n_${n}-`) &&
        o.instData?.length >= 16 &&
        /-0$|-l0$/.test(o.name)
      )
        inst(o.instData, pts);
    }
    if (!pts.length) continue;
    const o = { ...BAKED, ...(p.live || {}) },
      b = boxOf(pts),
      S = (e.j8nShade[n] = { on: true, box: b });
    Q.push({
      ...o,
      name: 'j8n_' + n,
      strength: (o.strength ?? 1) * k,
      at: () => (S.on && K.strength() > 0.01 ? b : null),
    });
  }
}
