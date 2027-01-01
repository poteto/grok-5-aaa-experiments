export const KIT = { talus: 3200, seed: 7 };

function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qax = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};

export function scatterBlocks(R, W, owns, opt = {}) {
  const O = { ...KIT, ...opt },
    K = R,
    r = rng(O.seed),
    m0 = 0;
  const fam = (re) => K.meshes.map((m, i) => (m.kind === 0 && re.test(m.name) ? i : -1)).filter((i) => i >= 0);
  const FT = fam(/block|wedge|breccia/),
    FK = fam(/clinker|breccia/);
  const H = W.terrainHeight,
    S = W.sample,
    out = [];
  const P = W.perch.position;
  const grad = (x, z, e) => [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
  const clear = (x, z, top) => {
    const dx = x - P[0],
      dz = z - P[2],
      al = dx * 0.94 + dz * 0.342,
      ac = -dx * 0.342 + dz * 0.94;
    if (Math.hypot(dx, dz) < 110 || owns(x, z) > 0.05) return false;
    if (al > -520 && al < 380 && ac > -90 && ac < 200 && top > P[1] - 25 + Math.max(0, Math.abs(al) - 250) * 0.1)
      return false;
    if (al > -520 && al < 380 && Math.abs(ac) < 160 && top > H(x, z) + 3) return false;
    return S('lavaDist', x, z) > 8 && Math.hypot(x - W.vent[0], z - W.vent[2]) > 110;
  };
  const put = (mi, x, y, z, q, s, age) => out.push(x, y, z, 0, ...q, s, s, s, m0 + mi, age, r(), K.meshes[mi].kind, 0);
  const pick = (F) => F[(r() * F.length) | 0];
  const patch = (x, z) =>
    0.5 + 0.5 * Math.sin(x / 170 + 1.3 * Math.sin(z / 230)) * Math.sin(z / 190 + Math.sin(x / 310));
  if (FT.length)
    for (let t = 0, n = 0; t < 60000 && n < O.talus; t++) {
      let x = 300 + (r() * 2 - 1) * 1300,
        z = 150 + (r() * 2 - 1) * 1300;
      const near = r() < 0.45;
      const d = Math.min(12, (near ? 0.8 : 2.0) / Math.sqrt(1 - r() * 0.985));
      if (near) {
        x = 300 + (r() * 2 - 1) * 450;
        z = 250 + (r() * 2 - 1) * 450;
        if (r() > patch(x * 3, z * 3) * 0.7 || S('scoria', x, z) > 0.4) continue;
      } else {
        let [gx, gz] = grad(x, z, 10);
        if (Math.hypot(gx, gz) < 0.9) continue;
        const mu = 0.62 - 0.12 * Math.log2(d) + (r() - 0.5) * 0.2;
        let run = 0;
        for (let k = 0; k < 120; k++) {
          [gx, gz] = grad(x, z, 8);
          const sl = Math.hypot(gx, gz);
          run += (sl - mu) * 6;
          if (run < 0 || sl < 0.03) break;
          run = Math.min(run, 30);
          x -= (gx / sl) * 6 + (r() - 0.5) * 3;
          z -= (gz / sl) * 6 + (r() - 0.5) * 3;
        }
      }
      const y = H(x, z);
      if (!clear(x, z, y + d * 0.6)) continue;
      const q = qmul(qax(0, 1, 0, r() * 6.283), qax(1, 0, 0, (r() - 0.5) * 0.6));
      put(pick(near ? FK : FT), x, y - d * 0.1, z, q, d, S('age', x, z));
      n++;
    }
  const inst = new Float32Array(R.inst.length + out.length);
  inst.set(R.inst);
  inst.set(out, R.inst.length);
  return { ...R, inst };
}
