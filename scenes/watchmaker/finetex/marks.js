import { pack } from './pack.js';

const KINDS = new Set([0, 20, 1, 6, 12, 10]);
const BIN = 8;

export function collect(D, L, F, C, I, texW, texH, lead, gapTo) {
  const all = D.benchMarks(L, F, C).a;
  const mx = (I.x1 - I.x0) / texW,
    mz = (I.z1 - I.z0) / texH;
  const i0 = Math.ceil(((I.x1 - I.x0) * 0.06) / mx),
    j0 = Math.ceil(((I.z1 - I.z0) * 0.06) / mz);
  const i1 = Math.min(texW - i0, Math.ceil((330 - I.x0) / mx));
  const w = i1 - i0,
    h = texH - j0;
  const V = { x0: I.x0 + i0 * mx, x1: I.x0 + i1 * mx, z0: I.z0 + j0 * mz, z1: I.z1 };
  const keep = [],
    mine = [];
  const gone = (a, i) => {
    if (!lead) return false;
    const k = a[i + 3];
    if (k !== 20 && k !== 1 && k !== 0) return false;
    const cs = Math.cos(a[i + 2]),
      sn = Math.sin(a[i + 2]),
      hl = a[i + 4];
    return lead.some((m) => {
      if (m.kind === 'worn' || Math.abs(a[i] - m.x) > m.hl + hl + 10 || Math.abs(a[i + 1] - m.z) > m.hl + hl + 10)
        return false;
      let n = 0,
        close = 0;
      for (const t of [-0.7, -0.35, 0, 0.35, 0.7]) {
        const d = gapTo(m, a[i] + cs * hl * t, a[i + 1] + sn * hl * t);
        if (d < 1.5) n++;
        if (d < 9) close++;
      }
      const strong = k === 20 && hl > 8 && a[i + 5] > 0.4 && a[i + 6] > 0.6;
      return (n >= 3 && (k === 1 ? hl > 1.5 : hl > 6)) || (n >= 2 && a[i + 5] > 0.45) || (strong && close >= 2);
    });
  };
  for (let i = 0; i < all.length; i += 12) {
    const k = all[i + 3],
      e = (all[i + 4] + all[i + 5]) * 1.7 + Math.abs(all[i + 8]) + 2;
    if (all[i] + e < V.x0 || all[i] - e > V.x1 || all[i + 1] + e < V.z0 || all[i + 1] - e > V.z1) continue;
    const to = KINDS.has(k) ? mine : keep;
    for (let j = 0; j < 12; j++) to.push(all[i + j]);
    if (to === mine && gone(all, i)) mine[mine.length - 6] = 0;
  }
  const M = new Float32Array(mine),
    n = M.length / 12;
  const bw = Math.ceil((V.x1 - V.x0) / BIN) + 2,
    bh = Math.ceil((V.z1 - V.z0) / BIN) + 2;
  const bins = Array.from({ length: bw * bh }, () => []);
  const bx = (x) => Math.min(bw - 1, Math.max(0, Math.floor((x - V.x0) / BIN) + 1)),
    bz = (z) => Math.min(bh - 1, Math.max(0, Math.floor((z - V.z0) / BIN) + 1));
  const box = new Float32Array(n * 4);
  for (let m = 0; m < n; m++) {
    const o = m * 12,
      k = M[o + 3],
      hl = M[o + 4],
      hw = M[o + 5];
    if (M[o + 6] <= 0) continue;
    const line = k === 20 || k === 0 || k === 10;
    const ex = line ? hl + hw * 2 + 0.5 : hl * 1.6 + 0.4,
      ey = line ? Math.abs(M[o + 8]) * 1.3 + hw * 3 + 1 + (k === 10 ? M[o + 10] : 0) : hw * 1.6 + 0.4;
    const c = Math.abs(Math.cos(M[o + 2])),
      s = Math.abs(Math.sin(M[o + 2])),
      rx = ex * c + ey * s,
      rz = ex * s + ey * c;
    box.set([M[o] - rx, M[o + 1] - rz, M[o] + rx, M[o + 1] + rz], m * 4);
    for (let b = bz(M[o + 1] - rz); b <= bz(M[o + 1] + rz); b++)
      for (let a = bx(M[o] - rx); a <= bx(M[o] + rx); a++) bins[b * bw + a].push(m);
  }
  const stamp = new Int32Array(n);
  let tick = 0;
  return {
    V,
    w,
    h,
    n,
    M,
    keep: { a: keep },
    bake(ctx) {
      const fld = ctx.texture.fromData(D.fields(L, F), F.w, F.h, { wrap: 'clamp', mips: false });
      const W = V.x1 - V.x0,
        H = V.z1 - V.z0,
        m = D.stamp(ctx, this.keep, V, w, h);
      const [a, hh] = D.pass(
        ctx,
        D.benchFS(L, D.boards(L)),
        w,
        h,
        ['srgb8', 'rgba16f'],
        { uM0: m[0], uM1: m[1], uM2: m[2], uF: fld },
        { uRect: [V.x0, V.z0, W, H], uTx: W / w },
        { mips: [false, false] },
      );
      D.drop([...m, fld]);
      const [b] = D.pass(
        ctx,
        D.NORM_FS,
        w,
        h,
        ['rgba8'],
        { uH: hh },
        { uTexel: [1 / w, 1 / h], uMm: [W / w, H / h], uK: 1.0 },
        { mips: [false] },
      );
      D.drop([hh]);
      this.keep = null;
      const r = ctx.renderer,
        gl = r.gl,
        small = pack(gl, b.handle, w, h, 1, 0, a.handle);
      if (!small) {
        r.state.reset();
        return { a, b };
      }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, small);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      r.state.reset();
      D.drop([a, b]);
      return {
        a: null,
        b: { handle: small, dispose: () => gl.deleteTexture(small) },
        k: [w / (Math.ceil(w / 4) * 4), h / (Math.ceil(h / 4) * 4), 1],
      };
    },
    each(x0, z0, x1, z1, fn) {
      if (x1 < V.x0 || x0 > V.x1 || z1 < V.z0 || z0 > V.z1) return;
      tick++;
      for (let b = bz(z0); b <= bz(z1); b++)
        for (let a = bx(x0); a <= bx(x1); a++)
          for (const m of bins[b * bw + a]) {
            if (stamp[m] === tick) continue;
            stamp[m] = tick;
            const q = m * 4;
            if (box[q] > x1 || box[q + 2] < x0 || box[q + 1] > z1 || box[q + 3] < z0) continue;
            const o = m * 12,
              k = M[o + 3];
            if (k === 20 || k === 0) {
              const c = Math.cos(M[o + 2]),
                s = Math.sin(M[o + 2]),
                dx = (x0 + x1) / 2 - M[o],
                dz = (z0 + z1) / 2 - M[o + 1];
              const r = ((x1 - x0) / 2) * (Math.abs(c) + Math.abs(s));
              if (Math.abs(dz * c - dx * s) > r + Math.abs(M[o + 8]) * 0.75 + Math.max(M[o + 5], 0.16) * 2.6 + 0.5)
                continue;
            }
            fn(m * 12);
          }
    },
  };
}
