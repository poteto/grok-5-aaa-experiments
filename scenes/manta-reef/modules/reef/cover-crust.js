import { genMips, deferBake } from './lib/bake.js';
import { loadTex, CRUST_URL, releaseTex } from '../fast/tex.js';

export const CRUST = {
  on: 1.0,
  tile: 1.8,
  bump: 1.3,
  occ: 1.0,
  tone: 1.3,
  d0: 12,
  d1: 20,
  keep: 0.5,
  gain: 1.0,
  shadow: 0.6,
};
const RES = 1024,
  K = CRUST,
  f = (v) => (+v).toFixed(4);

export function bakeCrust(device) {
  const U8 = 'rgba8unorm',
    n = RES,
    usage =
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.COPY_SRC;
  const tex = [0, 1].map((k) =>
    device.createTexture({ label: 'cover.crust' + k, size: [n, n], format: U8, mipLevelCount: 11, usage }),
  );
  const done = loadTex(CRUST_URL).then(({ data: b }) => {
    releaseTex(CRUST_URL);
    const enc = device.createCommandEncoder();
    tex.forEach((t, k) => {
      device.queue.writeTexture(
        { texture: t },
        b.subarray(k * n * n * 4, (k + 1) * n * n * 4),
        { bytesPerRow: n * 4, rowsPerImage: n },
        [n, n, 1],
      );
      genMips(device, enc, t, U8, 1, 11);
    });
    device.queue.submit([enc.finish()]);
  });
  done.catch((e) => console.error('crust load failed', e));
  deferBake(device, done);
  return tex;
}

export const CRUST_FUNCS = `
@group(2) @binding(12) var tK: texture_2d<f32>;
@group(2) @binding(13) var tK2: texture_2d<f32>;
`;

export const CRUST_ALBEDO =
  K.on > 0
    ? `
  {
    let ck = ${f(K.on)} * (1.0 - smoothstep(${f(K.d0)}, ${f(K.d1)}, dist)) * (1.0 - sd);
    if (ck > 0.01) {
      let ks = 1.0 / ${f(K.tile)};
      let cp = p + (mac.xyz - 0.5) * 0.6;
      var cA = vec2f(0.0); var cB = vec4f(0.0); var cG = vec3f(0.0); var cw = 0.0; var csh = 0.0;
      for (var k = 0; k < 2; k++) {
        let wk = P.w[k]; let ax = P.i[k];
        if (wk < 0.03) { break; }
        let uv = projD(cp, ax) * ks + vec2f(f32(ax) * 0.29, f32(ax) * 0.53);
        let dx = projD(qx, ax) * (TILE * ks); let dy = projD(qy, ax) * (TILE * ks);
        let A = textureSampleGrad(tK, linearRepeat, uv, dx, dy);
        let B = textureSampleGrad(tK2, linearRepeat, uv, dx, dy);
        let wb = wk * wk * wk * (0.2 + A.x * 1.6);
        cA += A.xy * wb; cB += B * wb; cG += unproj((A.zw - 0.5) * 5.0, ax) * wb; cw += wb;
        if (k == 0) {
          let lt = projD(L, ax); let rise = max(dot(N, L), 0.1);
          let h1 = textureSampleLevel(tK, linearRepeat, uv + lt * (0.04 * ks), 2.5).x;
          let h2 = textureSampleLevel(tK, linearRepeat, uv + lt * (0.1 * ks), 3.5).x;
          csh = saturate(max((h1 - A.x) * 0.12 - rise * 0.04, (h2 - A.x) * 0.12 - rise * 0.1) * 40.0);
        }
      }
      let iw = 1.0 / max(cw, 1e-8); cA *= iw; cB *= iw; cG *= iw;
      //
      //
      let l0 = max(luminance(alb), 0.02); let h0 = alb / l0;
      let lit = saturate(N.y * 0.6 + 0.5 + (sky - 0.6));
      let tn = ${f(K.tone)};
      var c = mix(h0, monHue(0.62, -0.8), 0.4) * (1.0 - 0.12 * tn);                       //
      c = mix(c, mix(h0, monHue(0.5, -0.42), 0.55) * (1.0 + 0.3 * tn), cB.x * mix(1.0, 0.55, lit));   //
      c = mix(c, mix(h0, monHue(0.72, -0.85), 0.6) * (1.0 + 0.18 * tn), cB.y * mix(0.5, 1.0, lit));   //
      c = mix(c, mix(h0, monHue(0.85, -0.7), 0.5) * (1.0 - 0.05 * tn), cB.z * mix(1.0, 0.4, lit));    //
      c *= 1.06 + 0.15 * tn * cB.w;
      let o2 = mix(1.0, 0.45 + 0.75 * cA.y, ${f(K.occ)});
      alb = mix(alb, c * l0 * ${f(K.gain)} * mix(1.0, 0.8 + 0.45 * cA.x, tn), ck);
      occ = mix(occ, clamp(mix(occ, 0.9, 0.4) * o2, 0.25, 1.25), ck);
      var cg = (cG - N * dot(cG, N)) * ${f(K.bump)};
      cg -= along * dot(cg, along) * (0.5 * obl);
      gt = gt * mix(1.0, ${f(K.keep)}, ck) + cg * ck;
      selfS = max(selfS, csh * ${f(K.shadow)} * ck);
      calm *= 1.0 - 0.6 * ck;
      fuzzA = mix(fuzzA, 0.6 * (1.0 - saturate(cB.x + cB.y + cB.z)), ck);
      wrap = mix(wrap, 0.15 * cB.y, ck);
    }
  }
`
    : '';
