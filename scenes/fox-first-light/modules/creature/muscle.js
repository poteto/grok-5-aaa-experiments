export function muscleMasses(spec) {
  const B = spec.bones,
    I = Object.fromEntries(B.map((b, i) => [b.name, i])),
    g = (n) => B[I[n]];
  if (!['chest', 'pelvis', 'HR_fem', 'HL_fem', 'FR_hum', 'FL_hum', 'FR_scap', 'FL_scap'].every((n) => g(n)))
    return null;
  const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
  const hip = mix(g('HR_fem').head, g('HL_fem').head, 0.5),
    sh = mix(g('FR_hum').head, g('FL_hum').head, 0.5),
    wz = Math.abs(g('HR_fem').head[2]) || 0.05;
  const m = spec.mesh,
    n = m.count || m.pos.length / 3;
  const fit = (names) => {
    const set = new Set(names.map((k) => I[k]).filter((k) => k != null)),
      s = [0, 0, 0],
      q = [0, 0, 0];
    let w = 0;
    for (let v = 0; v < n; v += 2) {
      let k = 0;
      for (let j = 0; j < 4; j++) if (set.has(m.boneIdx[4 * v + j])) k += m.boneW[4 * v + j];
      if (k < 0.3) continue;
      w += k;
      for (let e = 0; e < 3; e++) {
        const p = m.pos[3 * v + e];
        s[e] += k * p;
        q[e] += k * p * p;
      }
    }
    if (!w) return null;
    const c = s.map((x) => x / w);
    return { c, r: q.map((x, e) => Math.max(0.02, 1.5 * Math.sqrt(Math.max(0, x / w - c[e] ** 2)))) };
  };
  const out = [];
  const add = (bone, names, gain, adj) => {
    const f = fit(names);
    if (!f) return;
    adj?.(f);
    out.push({ bone: I[bone], c: f.c, r: f.r, gain });
  };
  for (const s of 'RL') {
    const sg = Math.sign(g(`H${s}_fem`).head[2]);
    add(`H${s}_fem`, [`H${s}_fem`], 1, (f) => {
      f.c = mix(f.c, mix(g(`H${s}_fem`).head, g(`H${s}_fem`).tail, 0.4), 0.5);
      f.c[2] = sg * wz * 0.75;
      f.r = [f.r[0] * 1.05, f.r[1] * 1.05, wz * 0.9];
    });
    add(`F${s}_scap`, [`F${s}_scap`, `F${s}_hum`], 1, (f) => {
      f.c = mix(f.c, mix(g(`F${s}_hum`).head, g(`F${s}_scap`).head, 0.25), 0.6);
      f.c[2] = sg * wz * 0.7;
      f.r = [Math.max(f.r[0], 0.05) * 1.05, Math.max(f.r[1], 0.08), wz * 0.9];
    });
  }
  add(I.spine3 != null ? 'spine3' : 'chest', ['chest', 'spine3', 'spine2'], 0.75, (f) => {
    f.c[2] = 0;
    f.r[2] = wz * 1.1;
  });
  add('spine1', ['spine1', 'spine2', 'pelvis'], 0.35, (f) => {
    f.c[2] = 0;
    f.c[0] = hip[0] + 0.4 * (sh[0] - hip[0]);
  });
  add('neck2', ['neck1', 'neck2', 'neck3'], 0.4, (f) => {
    f.c[2] = 0;
  });
  return out;
}
