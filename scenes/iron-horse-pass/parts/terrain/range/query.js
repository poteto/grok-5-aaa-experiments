//

export function rangeQuery(data) {
  const F = data.far,
    M = data.mid;
  const fh = F.h,
    mh = M.h,
    fn = F.nx,
    mn = M.nx;
  const fx0 = F.x0,
    fz0 = F.z0,
    fi = 1 / F.cell,
    fmax = F.nx - 1.001;
  const mx0 = M.x0,
    mz0 = M.z0,
    mi = 1 / M.cell,
    mmax = M.nx - 1;
  function heightAt(x, z) {
    let u = (x - mx0) * mi,
      v = (z - mz0) * mi,
      A = mh,
      n = mn;
    if (u < 0 || v < 0 || u >= mmax || v >= mmax) {
      u = (x - fx0) * fi;
      v = (z - fz0) * fi;
      A = fh;
      n = fn;
      u = u < 0 ? 0 : u > fmax ? fmax : u;
      v = v < 0 ? 0 : v > fmax ? fmax : v;
    }
    const i = u | 0,
      j = v | 0,
      s = u - i,
      t = v - j,
      k = j * n + i;
    const a = A[k] + (A[k + 1] - A[k]) * s,
      b = A[k + n] + (A[k + n + 1] - A[k + n]) * s;
    return a + (b - a) * t;
  }
  //
  function masks(x, z, out) {
    let u = (x - mx0) * mi,
      v = (z - mz0) * mi,
      G = M,
      n = mn;
    if (u < 0 || v < 0 || u >= mmax || v >= mmax) {
      u = (x - fx0) * fi;
      v = (z - fz0) * fi;
      G = F;
      n = fn;
      u = u < 0 ? 0 : u > fmax ? fmax : u;
      v = v < 0 ? 0 : v > fmax ? fmax : v;
    }
    const i = u | 0,
      j = v | 0,
      s = u - i,
      t = v - j,
      k = (j * n + i) * 4,
      k2 = k + n * 4;
    const w0 = ((1 - s) * (1 - t)) / 255,
      w1 = (s * (1 - t)) / 255,
      w2 = ((1 - s) * t) / 255,
      w3 = (s * t) / 255;
    const A = G.m0,
      B = G.m1;
    const rock = A[k] * w0 + A[k + 4] * w1 + A[k2] * w2 + A[k2 + 4] * w3;
    const scree = A[k + 1] * w0 + A[k + 5] * w1 + A[k2 + 1] * w2 + A[k2 + 5] * w3;
    const gravel = A[k + 2] * w0 + A[k + 6] * w1 + A[k2 + 2] * w2 + A[k2 + 6] * w3;
    const forest = A[k + 3] * w0 + A[k + 7] * w1 + A[k2 + 3] * w2 + A[k2 + 7] * w3;
    const snow = B[k] * w0 + B[k + 4] * w1 + B[k2] * w2 + B[k2 + 4] * w3;
    const flow = B[k + 1] * w0 + B[k + 5] * w1 + B[k2 + 1] * w2 + B[k2 + 5] * w3;
    const meadow = B[k + 2] * w0 + B[k + 6] * w1 + B[k2 + 2] * w2 + B[k2 + 6] * w3;
    const wet = B[k + 3] * w0 + B[k + 7] * w1 + B[k2 + 3] * w2 + B[k2 + 7] * w3;
    const grass = Math.max(0, 1 - rock - scree - gravel);
    if (out) {
      out.rock = rock;
      out.scree = scree;
      out.grass = grass;
      out.forest = forest;
      out.snow = snow;
      out.wet = wet;
      out.flow = flow;
      out.meadow = meadow;
      out.gravel = gravel;
      return out;
    }
    return { rock, scree, grass, forest, snow, wet, flow, meadow, gravel };
  }
  return { heightAt, masks };
}
