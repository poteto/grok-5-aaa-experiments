export const GENS = {
  async stoneABuild() {
    const url = new URL('../../../../assets/focus/surfaces/b/stoneA-door.bin', import.meta.url);
    const src =
      url.protocol === 'file:'
        ? globalThis.process.getBuiltinModule('fs').readFileSync(url)
        : await (await fetch(url)).arrayBuffer();
    const buf = await new Response(
      new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer();
    const H = new Float32Array(buf, 0, 12),
      B = new Uint8Array(buf, 48),
      S8 = new Int8Array(buf, 48),
      n = H[0],
      ni = H[1];
    let o = 0;
    const u16 = () => {
      const a = new Uint16Array(n);
      let v = 0;
      for (let i = 0; i < n; i++) a[i] = v = (v + (B[o + i] | (B[o + n + i] << 8))) & 0xffff;
      o += 2 * n;
      return a;
    };
    const u8 = (A = B) => {
      const a = A.subarray(o, o + n);
      o += n;
      return a;
    };
    const X = [u16(), u16(), u16()],
      N = [u8(S8), u8(S8), u8(S8)],
      c = u8(),
      ao = u8(),
      t = u8(S8),
      f = u8(S8),
      w = u8(),
      r = u16();
    const g = {
      position: new Float32Array(n * 3),
      normal: new Float32Array(n * 3),
      uv: new Float32Array(n * 2),
      color: new Float32Array(n * 4),
      wind: new Float32Array(n * 4),
      extra: new Float32Array(n * 4),
      index: new Uint32Array(ni),
    };
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(N[0][i], N[1][i], N[2][i]) || 1,
        wear = w[i] / 255;
      for (let k = 0; k < 3; k++) {
        g.position[i * 3 + k] = H[2 + k] + X[k][i] * H[5];
        g.normal[i * 3 + k] = N[k][i] / l;
        g.color[i * 4 + k] = (H[6 + k] * c[i]) / 255;
      }
      g.color[i * 4 + 3] = ao[i] / 255;
      g.uv[i * 2] = wear;
      g.wind.set([-10, t[i] / 32, 0, f[i] / 32], i * 4);
      g.extra.set([0.5 + 0.3 * wear, 0, 0, r[i] / 65535], i * 4);
    }
    for (let i = 0, next = 0; i < ni; i++) {
      const d = B[o + i] | (B[o + ni + i] << 8);
      g.index[i] = next - d;
      if (!d) next++;
    }
    return [{ name: 'stoneA-door', mat: 'stone', lod: false, geometry: g }];
  },
};
