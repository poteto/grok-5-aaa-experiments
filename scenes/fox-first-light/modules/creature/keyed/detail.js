export function makeDetail(T, P, B, opt = {}) {
  const D = T.detail;
  if (!D || !D.v) return null;
  const { t0, hz, n, c, v, bones, slot, furBones, furSlot } = D,
    g = opt.scale ?? 1,
    A = new Float64Array(12),
    O = new Float64Array(16);
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  let i = 0,
    u = 0;
  const seek = (t) => {
    const f = Math.min(n - 1.0001, Math.max(0, (t - t0) * hz));
    i = Math.floor(f);
    u = f - i;
  };
  const at = (k) => {
    const a = i * c + k;
    return v[a] + (v[a + c] - v[a]) * u;
  };
  const out = {};
  if (bones.length)
    out.apply = (t, M) => {
      seek(t);
      for (let j = 0; j < bones.length; j++) {
        let any = false;
        for (let k = 0; k < 12; k++) {
          const s = slot[12 * j + k];
          A[k] = s < 0 ? I[k] : I[k] + (at(s) - I[k]) * g;
          if (s >= 0 && Math.abs(A[k] - I[k]) > 1e-5) any = true;
        }
        if (!any) continue;
        const m = 16 * bones[j];
        for (let k = 0; k < 16; k++) O[k] = M[m + k];
        for (let r = 0; r < 3; r++) {
          const a = O[r],
            b = O[4 + r],
            d = O[8 + r];
          for (let q = 0; q < 3; q++) M[m + 4 * q + r] = a * A[3 * q] + b * A[3 * q + 1] + d * A[3 * q + 2];
          M[m + 12 + r] = O[12 + r] + a * A[9] + b * A[10] + d * A[11];
        }
      }
      return M;
    };
  if (furBones.length) out.furBones = furBones;
  if (furBones.length)
    out.fur = (t, o) => {
      seek(t);
      o.fill(0);
      for (let j = 0; j < furBones.length; j++)
        for (let k = 0; k < 3; k++) {
          const s = furSlot[3 * j + k];
          if (s >= 0) o[3 * furBones[j] + k] = at(s) * g;
        }
      return o;
    };
  return out;
}
