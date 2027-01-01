/*lockgeo*/ import { deferFill } from '../lib/lockgeo.js';
/*/lockgeo*/ import { weatherAhead } from './weather_ahead.js';
//
//
const PI = Math.PI,
  D2R = PI / 180;
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const vnorm = (a) => {
  const l = vlen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const vmad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const anyPerp = (n) => vnorm(vcross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

function makeRng(seed) {
  let a = (seed >>> 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const _f = new Float32Array(1),
  _i = new Uint32Array(_f.buffer);
function toHalf(src) {
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    _f[0] = src[i];
    const x = _i[0],
      s = (x >>> 16) & 0x8000;
    let e = ((x >>> 23) & 0xff) - 112,
      m = x & 0x7fffff;
    if (e <= 0) {
      if (e < -10) {
        out[i] = s;
        continue;
      }
      out[i] = s | ((m | 0x800000) >> (14 - e));
      continue;
    }
    if (e >= 31) {
      out[i] = s | 0x7bff;
      continue;
    }
    out[i] = Math.min(s | 0x7bff, (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1));
  }
  return out;
}
function fromHalf(x) {
  const s = x & 0x8000 ? -1 : 1,
    e = (x >> 10) & 31,
    m = x & 1023;
  return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
}
async function fetchBin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`sky: cannot load ${url} (${r.status})`);
  let b = await r.arrayBuffer();
  const h = new Uint8Array(b, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}
function tex2d(device, w, h, format, data, bpp, label) {
  const t = device.createTexture({
    label,
    size: [w, h],
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: t }, data, { bytesPerRow: w * bpp }, [w, h]);
  return t;
}
const halfTex = (device, w, h, f32, label) => tex2d(device, w, h, 'rgba16float', toHalf(f32), 8, label);
const _src = new WeakMap();
//
async function shader(device, code, label) {
  const m = device.createShaderModule({ code, label });
  _src.set(m, code);
  return m;
}
async function explained(p, m) {
  try {
    return await p;
  } catch (e) {
    const lines = (_src.get(m) || '').split('\n'),
      errs = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
    throw errs.length
      ? new Error(
          `sky shader ${m.label}: ` +
            errs
              .slice(0, 5)
              .map((x) => `${x.lineNum}:${x.linePos} ${x.message} | ${lines[x.lineNum - 1]}`)
              .join('\n'),
        )
      : e;
  }
}

const DK = (() => {
  //
  //
  //   @group(G) @binding(A) var deckTex: texture_3d<f32>;
  //   @group(G) @binding(B) var deckSamp: sampler;   // linear, clamp-to-edge
  //
  //
  const DECK = {
    nChrom: 10,
    nLevel: 8,
    nMu: 12,
    nAz: 9,
    muMin: 0.03,
    muSpan: 0.97,
    scale: 5.6,
    topBar: 0.2,
    span: 2,
    texture: [96, 108, 10],
  };
  const NC = DECK.nChrom,
    NLV = DECK.nLevel,
    NM = DECK.nMu,
    NZ = DECK.nAz;
  const W = NLV * NM,
    H = NZ * NM,
    D = NC;
  const DECK_WGSL = `
//                                                                                    
//                                                                            
fn deckFetch(xm: f32, ym: f32, zc: f32, li: f32, ai: f32) -> vec3f {
  let t = vec3f(li * ${NM}.0 + xm + 0.5, ai * ${NM}.0 + ym + 0.5, zc + 0.5);
  return textureSampleLevel(deckTex, deckSamp, t / vec3f(${W}.0, ${H}.0, ${D}.0), 0.0).rgb;
}
fn deckIF(chrom: f32, level: f32, mu0: f32, mu: f32, cosPhase: f32) -> vec3f {
  let m0 = clamp(mu0, ${DECK.muMin}, 1.0);
  let m = clamp(mu, ${DECK.muMin}, 1.0);
  let ym = pow((m0 - ${DECK.muMin}) / ${DECK.muSpan}, 0.625) * ${NM - 1}.0;
  let xm = pow((m - ${DECK.muMin}) / ${DECK.muSpan}, 0.625) * ${NM - 1}.0;
  let sn = sqrt(max((1.0 - m0 * m0) * (1.0 - m * m), 0.0));
  let ca = clamp((cosPhase - m0 * m) / max(sn, 1e-5), -1.0, 1.0);
  let ph = acos(ca) * 0.31830989;
  let az = (1.5 - sqrt(max(2.25 - 2.0 * ph, 0.0))) * ${NZ - 1}.0;
  let a0 = min(floor(az), ${NZ - 2}.0);
  let lv = clamp(level, 0.0, 1.0) * ${NLV - 1}.0;
  let l0 = min(floor(lv), ${NLV - 2}.0);
  let zc = clamp(chrom, 0.0, 1.0) * ${NC - 1}.0;
  let q0 = mix(deckFetch(xm, ym, zc, l0, a0), deckFetch(xm, ym, zc, l0 + 1.0, a0), lv - l0);
  let q1 = mix(deckFetch(xm, ym, zc, l0, a0 + 1.0), deckFetch(xm, ym, zc, l0 + 1.0, a0 + 1.0), lv - l0);
  let q = mix(q0, q1, az - a0);
  return q * q * (5.6 * clamp(mu0, 0.0, 1.0) / (m0 + m));
}
`;
  //
  const NADIR = [
    3140, 4263, 6195, 3172, 4228, 5907, 3212, 4189, 5626, 3257, 4148, 5376, 3303, 4107, 5158, 3350, 4067, 4971, 3396,
    4029, 4810, 3442, 3992, 4674, 3485, 3957, 4558, 3527, 3924, 4461, 4562, 5518, 7051, 4562, 5412, 6566, 4565, 5287,
    6090, 4567, 5154, 5661, 4568, 5019, 5285, 4567, 4885, 4958, 4563, 4754, 4678, 4556, 4627, 4440, 4546, 4506, 4238,
    4533, 4391, 4069, 5948, 6757, 7907, 5909, 6576, 7259, 5866, 6364, 6610, 5820, 6140, 6018, 5770, 5913, 5493, 5717,
    5687, 5034, 5660, 5466, 4639, 5599, 5253, 4300, 5534, 5050, 4014, 5467, 4859, 3773, 6821, 7509, 8388, 6756, 7284,
    7656, 6684, 7021, 6906, 6608, 6742, 6212, 6526, 6458, 5587, 6440, 6175, 5038, 6350, 5898, 4560, 6255, 5631, 4150,
    6157, 5376, 3802, 6056, 5134, 3508, 7259, 7856, 8553, 7183, 7611, 7792, 7097, 7324, 6997, 7005, 7020, 6248, 6908,
    6709, 5568, 6806, 6398, 4964, 6699, 6092, 4436, 6588, 5796, 3981, 6472, 5513, 3592, 6354, 5246, 3264, 7583, 8105,
    8652, 7498, 7848, 7878, 7402, 7545, 7054, 7300, 7223, 6268, 7192, 6892, 5548, 7078, 6561, 4903, 6959, 6235, 4337,
    6836, 5919, 3846, 6708, 5616, 3426, 6578, 5328, 3069, 7853, 8315, 8734, 7762, 8048, 7954, 7658, 7733, 7109, 7547,
    7397, 6295, 7430, 7051, 5542, 7307, 6704, 4865, 7179, 6361, 4267, 7045, 6028, 3747, 6908, 5709, 3301, 6767, 5405,
    2922, 8081, 8495, 8808, 7987, 8222, 8027, 7878, 7898, 7170, 7761, 7552, 6337, 7638, 7195, 5563, 7508, 6835, 4863,
    7372, 6480, 4244, 7231, 6134, 3704, 7085, 5801, 3240, 6936, 5485, 2845,
  ];
  function deckNadir(chrom, level) {
    const x = Math.min(1, Math.max(0, chrom)) * (NC - 1),
      y = Math.min(1, Math.max(0, level)) * (NLV - 1);
    const i = Math.min(Math.floor(x), NC - 2),
      j = Math.min(Math.floor(y), NLV - 2),
      fx = x - i,
      fy = y - j;
    const o = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a = (j * NC + i) * 3 + k,
        b = a + NC * 3;
      o[k] =
        1e-4 * ((NADIR[a] * (1 - fx) + NADIR[a + 3] * fx) * (1 - fy) + (NADIR[b] * (1 - fx) + NADIR[b + 3] * fx) * fy);
    }
    return o;
  }
  //
  function deckPressure(level) {
    return DECK.topBar * Math.exp(DECK.span * (1 - Math.min(1, Math.max(0, level))));
  }
  async function gunzip(buf) {
    const u8 = new Uint8Array(buf);
    if (u8[0] !== 0x1f || u8[1] !== 0x8b) return u8; //
    const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  //
  async function decodeDeck(buf) {
    const u8 = await gunzip(buf);
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'DEK1' || u8.length !== 8 + W * H * D * 3)
      throw new Error('bad deck file');
    const n = W * H * D,
      out = new Uint8Array(n * 4);
    for (let k = 0; k < 3; k++) {
      const o = 8 + k * n;
      for (let r = 0; r < H * D; r++) {
        let v = 0;
        for (let x = 0; x < W; x++) {
          const i = r * W + x;
          v = (v + u8[o + i]) & 255;
          out[i * 4 + k] = v;
        }
      }
    }
    for (let i = 0; i < n; i++) out[i * 4 + 3] = 255;
    return out;
  }
  async function loadDeck(device, url = new URL('./assets/deck.bin', import.meta.url)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`loadDeck: ${res.status}`);
    const data = await decodeDeck(await res.arrayBuffer());
    const tex = device.createTexture({
      label: 'deck',
      size: [W, H, D],
      dimension: '3d',
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: tex }, data, { bytesPerRow: W * 4, rowsPerImage: H }, [W, H, D]);
    return tex;
  }
  function deckSampler(device) {
    return device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  }
  //
  function makeDeck(data) {
    const cl = (v, a, b) => Math.min(b, Math.max(a, v));
    const tx = (x, y, z, k) => data[((z * H + y) * W + x) * 4 + k] / 255;
    const fetch3 = (xm, ym, zc, li, ai, k) => {
      const i = Math.min(Math.floor(xm), NM - 2),
        j = Math.min(Math.floor(ym), NM - 2),
        c = Math.min(Math.floor(zc), NC - 2);
      const fx = xm - i,
        fy = ym - j,
        fz = zc - c,
        x = li * NM + i,
        y = ai * NM + j;
      const at = (z) =>
        (tx(x, y, z, k) * (1 - fx) + tx(x + 1, y, z, k) * fx) * (1 - fy) +
        (tx(x, y + 1, z, k) * (1 - fx) + tx(x + 1, y + 1, z, k) * fx) * fy;
      return at(c) * (1 - fz) + at(c + 1) * fz;
    };
    return function deckIF(chrom, level, mu0, mu, cosPhase) {
      const m0 = cl(mu0, DECK.muMin, 1),
        m = cl(mu, DECK.muMin, 1);
      const ym = ((m0 - DECK.muMin) / DECK.muSpan) ** 0.625 * (NM - 1),
        xm = ((m - DECK.muMin) / DECK.muSpan) ** 0.625 * (NM - 1);
      const sn = Math.sqrt(Math.max((1 - m0 * m0) * (1 - m * m), 0));
      const ph = Math.acos(cl((cosPhase - m0 * m) / Math.max(sn, 1e-5), -1, 1)) / Math.PI;
      const az = (1.5 - Math.sqrt(Math.max(2.25 - 2 * ph, 0))) * (NZ - 1),
        a0 = Math.min(Math.floor(az), NZ - 2);
      const lv = cl(level, 0, 1) * (NLV - 1),
        l0 = Math.min(Math.floor(lv), NLV - 2),
        zc = cl(chrom, 0, 1) * (NC - 1);
      const s = (DECK.scale * cl(mu0, 0, 1)) / (m0 + m),
        f = lv - l0,
        g = az - a0,
        o = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const q0 = fetch3(xm, ym, zc, l0, a0, k) * (1 - f) + fetch3(xm, ym, zc, l0 + 1, a0, k) * f;
        const q1 = fetch3(xm, ym, zc, l0, a0 + 1, k) * (1 - f) + fetch3(xm, ym, zc, l0 + 1, a0 + 1, k) * f;
        const q = q0 * (1 - g) + q1 * g;
        o[k] = q * q * s;
      }
      return o;
    };
  }
  return { DECK, DECK_WGSL, deckNadir, deckPressure, decodeDeck, loadDeck, deckSampler, makeDeck };
})();
const AIRM = (() => {
  //
  //
  //
  const ATMOSPHERE = {
    radius: 58000,
    top: 480,
    baseBar: 0.2,
    deckAlbedo: [0.6, 0.58, 0.5],
    components: [
      {
        name: 'gas',
        H: 40,
        scattering: [0.00046398, 0.00089912, 0.0021886],
        absorption: [0.00013223, 0.000017104, 0],
        extinction: [0.0005962, 0.00091622, 0.0021886],
        albedo: [0.77822, 0.98133, 1],
        g: 0,
        phase: { type: 'rayleigh' },
      },
      {
        name: 'lowHaze',
        H: 26,
        scattering: [0.0060505, 0.0067799, 0.0075085],
        absorption: [0.00016918, 0.00027955, 0.00069393],
        extinction: [0.0062197, 0.0070595, 0.0082025],
        albedo: [0.9728, 0.9604, 0.9154],
        g: 0.5232,
        phase: { type: 'hg2', f: 0.79, g1: 0.75, g2: -0.33 },
      },
      {
        name: 'highHaze',
        H: 34,
        scattering: [0.00036239, 0.00042813, 0.00052173],
        absorption: [0.000017155, 0.000028445, 0.000071078],
        extinction: [0.00037954, 0.00045657, 0.00059281],
        albedo: [0.9548, 0.9377, 0.8801],
        g: 0.72,
        phase: { type: 'hg2', f: 1, g1: 0.72, g2: 0 },
      },
    ],
    coupling: {
      extinction: [0.19846, 0.23572, 0.32096],
      transport: [0.10729, 0.13301, 0.20605],
      absorption: [0.010271, 0.0089196, 0.020459],
      index: [2, 3, 5, 6, 7, 9, 11],
      muMin: 0.09341,
      table:
        'CQcEUlhhTSUdMjg4ISg1Ojo1GBYPenp2CQQD6OXQEg4JSU5WYz4rKzEyNT5CNDMvKSYYZWZkEgoGtLOlIB4WOj5DhnFSISUnWWdjKCclVkswQkRGLCUgZWZhIiQeNTc6kohlHh8iZ3ZyJCIgcV09NDc5REU1SkpJIiomMDEzm5x5Gxsdc4F+IB8dim9MKCwva2RENTY4TkZHIyUkobGaFxYWhYyNGhoXpbCEGhgcpp9yGxwgk5STFhYUk5STFhYUk5STFhYUk5STFhYUk5STFhYUEg4JXWRtYz4rNz5ANT5CQkE8KSYYgYKAEgoG5eTSJR0RU1pjdlo8Mjg6UVVPOzo3RDojbG9wJRgOtLarQjknQ0hPmIhkJysvfH1vLS0sd2ZDR0tPUkY1Z2tpSkUyPUBGpJp2IyYpiot9KCgnj3tUOD1BcGZKTE9RUU89Nzk+rqmGHyEllpWIJCQjopFmKzA1kYFbNjs/iXNfJiosuruhGhsdpqKXHR4cuLqYHR0huraNHh8kta+jGBkYta+jGBkYta+jGBkYta+jGBkYta+jGBkYIB4WaW94hnFSPEJGWWdjSUZCVkswd3t+LCUgt7mvQjknX2ZwmIhkNz1CfH1vQEA/d2ZDZGtxUkU1k5eVeG1PTFJduKyKLTI4qqGMMDM0qZdxQkpSlYZmVl1ji4FhRElTw7mZKC0zt66YKi4vuquHNTxEr598QUhPnJFxO0FKzMOlIyguwbiiJikqx7ybKzA3wrSRMTg/x7STJy832NG4HCAlzsaxHiEi0sy1HyIl1M20HyIn29TBGBoc29TBGBoc29TBGBoc29TBGBoc29TBGBocIiQebXF5kohlPUFFZ3ZySkdCcV09anJ3REU1mZmXSkUyY2hypJp2OD1Diot9QUFAj3tUWmJqcGZKe4CDi4FhTVRfw7mZLTM6t66YMDQ2uquHPUVNr598SlNboZZ1REpWzsSmKC41xLqkKi4wyLycMjhAw7STOUFJtKiGO0JN1s6xJCkxzMSuJikr0cmtKS410MWnLTM718emJy864dvCHCAo2dK9HiAi2tS/HyEl29W/HyIm5ODMFxkd5ODMFxkd5ODMFxkd5ODMFxkd5ODMFxkdIiomcHF2m5x5Pj9Ec4F+SkdCim9MXGZsa2REen2CUU89ZGhwrqmGOTxDlpWIQUFAopFmT1dhkYFbY2tznJFxTFNfzMOlLTM7wbiiMDQ2x7ybNz5HwrSRP0dRtKiGQkpW1s6xKC43zMSuKi4w0cmtLjQ70MWnMjlCxrmXOEFO3da7JCky1c23JSgr2NG5KCwy2NG3Ki424tW0JS485+PKHSAp4NvHHh8i4NvHHyAj4NzIHyEk6+jVFxgd6+jVFxgd6+jVFxgd6+jVFxgd6+jVFxgdTkZHY2dkobGaQT0/hYyNSkhBpbCER0ROpp9yS05ZiXNfVF1huruhOTs/pqKXQEE/uLqYP0BIubaNQUVQx7STPUlV2NG4LDE6zsaxLzM00sy1MDQ51M20MDU818emNEBO4dvCJyw22dK9KSwu2tS/Ki0y29W/Ki404tW0LThI5+PKIycy4NvHJCYp4NvHJScr4NzIJSgs7ujKIik77+7XHB0r6ujYHRwg6OXVHh0f6OXVHh0f8vTiFxQf8vTiFxQf8vTiFxQf8vTiFxQf8vTiFxQfk5STSUhBk5STSUhBk5STSUhBk5STSUhBk5STSUhBta+jPUA9ta+jPUA9ta+jPUA9ta+jPUA9ta+jPUA929TBKy8z29TBKy8z29TBKy8z29TBKy8z29TBKy8z5ODMJSgu5ODMJSgu5ODMJSgu5ODMJSgu5ODMJSgu6+jVICEp6+jVICEp6+jVICEp6+jVICEp6+jVICEp8vTiGxck8vTiGxck8vTiGxck8vTiGxck8vTiGxck9vroGRIm9vroGRIm9vroGRIm9vroGRIm9vroGRIm',
    },
  };
  const { radius: R, top: TOP, components: C, coupling: K } = ATMOSPHERE;
  const hg = (g, c) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * c) ** 1.5);
  function phase(comp, cosT) {
    const p = (typeof comp === 'number' ? C[comp] : comp).phase;
    if (p.type === 'rayleigh') return (3 / (16 * Math.PI)) * (1 + cosT * cosT);
    return p.f * hg(p.g1, cosT) + (1 - p.f) * hg(p.g2, cosT);
  }
  //
  function medium(h, haze = 1) {
    const scattering = [0, 0, 0],
      extinction = [0, 0, 0];
    h = Math.max(h, 0);
    C.forEach((c, i) => {
      const d = Math.exp(-h / c.H) * (i ? haze : 1);
      for (let k = 0; k < 3; k++) {
        scattering[k] += d * c.scattering[k];
        extinction[k] += d * c.extinction[k];
      }
    });
    return { scattering, extinction };
  }
  //
  function erfcx(x) {
    if (x > 5) {
      const i = 1 / (x * x);
      return (1 - 0.5 * i + 0.75 * i * i - 1.875 * i * i * i) / (x * 1.7724539);
    }
    const t = 1 / (1 + 0.3275911 * x);
    return t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  }
  //
  function column(h, mu, H) {
    const r = R + h,
      a = Math.abs(mu),
      up = Math.sqrt((Math.PI * r) / (2 * H)) * erfcx(a * Math.sqrt(r / (2 * H)));
    const here = H * Math.exp(-h / H) * up;
    if (mu >= 0) return here;
    const h0 = r * Math.sqrt(Math.max(0, 1 - mu * mu)) - R;
    if (h0 < -1e-3) return Infinity;
    return 2 * H * Math.exp(-h0 / H) * Math.sqrt((Math.PI * (R + h0)) / (2 * H)) - here;
  }
  //
  function transmittance(h, mu, haze = 1) {
    const t = [0, 0, 0];
    h = Math.max(h, 0);
    C.forEach((c, i) => {
      const n = column(h, mu, c.H) * (i ? haze : 1);
      for (let k = 0; k < 3; k++) t[k] += n * c.extinction[k];
    });
    return t.map((v) => Math.exp(-v));
  }
  //
  //
  function multiScatter(h, mus, groundAlbedo = ATMOSPHERE.deckAlbedo, nDir = 64, nStep = 16) {
    h = Math.max(h, 0.5);
    const r0 = R + h,
      sx = Math.sqrt(Math.max(0, 1 - mus * mus)),
      L = [0, 0, 0],
      F = [0, 0, 0],
      Rt = R + TOP;
    for (let i = 0; i < nDir; i++) {
      const mz = 1 - (2 * i + 1) / nDir,
        ph = i * 2.39996323,
        sr = Math.sqrt(1 - mz * mz),
        dx = sr * Math.cos(ph),
        dy = sr * Math.sin(ph);
      const q2 = r0 * r0 * (1 - mz * mz),
        hit = mz < 0 && q2 < R * R;
      const tmax = hit ? -r0 * mz - Math.sqrt(R * R - q2) : -r0 * mz + Math.sqrt(Rt * Rt - q2);
      const tr = [1, 1, 1];
      for (let j = 0; j < nStep; j++) {
        const ta = tmax * (j / nStep) ** 2,
          tb = tmax * ((j + 1) / nStep) ** 2,
          t = 0.5 * (ta + tb),
          dt = tb - ta;
        const x = dx * t,
          z = r0 + mz * t,
          r = Math.hypot(x, dy * t, z),
          hh = Math.max(0, r - R);
        const ts = transmittance(hh, (x * sx + z * mus) / r),
          md = medium(hh);
        for (let k = 0; k < 3; k++) {
          const e = md.extinction[k] * dt,
            a = Math.exp(-e),
            w = tr[k] * (e > 1e-9 ? (1 - a) / e : 1) * md.scattering[k] * dt;
          L[k] += (w * ts[k]) / (4 * Math.PI);
          F[k] += w;
          tr[k] *= a;
        }
      }
      if (hit) {
        const m = (dx * tmax * sx + (r0 + mz * tmax) * mus) / R;
        if (m > 0) {
          const il = deckIllumination(m);
          for (let k = 0; k < 3; k++) L[k] += ((tr[k] * groundAlbedo[k] * m) / Math.PI) * il[k];
        }
      }
    }
    return L.map((v, k) => v / nDir / (1 - Math.min(F[k] / nDir, 0.95)));
  }
  //
  function deckIllumination(mu0) {
    const m = Math.max(mu0, 0.05);
    return K.transport.map(
      (t, k) => Math.exp(-K.absorption[k] / m) / (1 + (0.375 * (t - K.absorption[k])) / Math.max(m, 0.25)),
    );
  }
  //
  //
  const NG = 7,
    NZ = 5;
  /*                                                                                                        */
  function couplingTable() {
    const raw = atob(K.table),
      n = NG * NG * NZ,
      out = new Uint8Array(n * 8);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        out[i * 4 + k] = raw.charCodeAt(i * 6 + k);
        out[(n + i) * 4 + k] = raw.charCodeAt(i * 6 + 3 + k);
      }
      out[i * 4 + 3] = out[(n + i) * 4 + 3] = 255;
    }
    return { width: NG * NZ, height: 2 * NG, data: out };
  }
  function loadCoupling(device) {
    const t = couplingTable();
    const tex = device.createTexture({
      label: 'airCoupling',
      size: [t.width, t.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: tex }, t.data, { bytesPerRow: t.width * 4 }, [t.width, t.height]);
    return tex;
  }
  const CT = couplingTable().data,
    CI = K.index;
  function gidx(mu) {
    const x = (Math.min(1, Math.max(0.03, mu)) - 0.03) ** 0.625 * 0.97 ** -0.625 * 11;
    let i = 0;
    while (i < NG - 2 && x > CI[i + 1]) i++;
    return [i, Math.min(1, Math.max(0, (x - CI[i]) / (CI[i + 1] - CI[i])))];
  }
  /* 
                                                                                         
                                                                                                    
                                                                
                                                                                     
 */
  function composeOverDeck(deck, mu0, mu, cosPhase, deckAvg = deck, shadow = 1) {
    if (mu0 <= 0) return [0, 0, 0];
    const m0 = Math.max(mu0, K.muMin),
      m = Math.max(mu, K.muMin),
      sn = Math.sqrt(Math.max(0, (1 - m0 * m0) * (1 - m * m)));
    const ph = Math.acos(Math.min(1, Math.max(-1, (cosPhase - m0 * m) / Math.max(sn, 1e-5)))) / Math.PI;
    const z = (1.5 - Math.sqrt(Math.max(0, 2.25 - 2 * ph))) * (NZ - 1),
      zi = Math.min(NZ - 2, Math.floor(z)),
      zf = z - zi;
    const [i, fi] = gidx(m0),
      [j, fj] = gidx(m),
      G = [0, 0, 0],
      Bq = [0, 0, 0],
      off = NG * NG * NZ * 4;
    for (let a = 0; a < 8; a++) {
      const da = a & 1,
        db = (a >> 1) & 1,
        dc = a >> 2,
        w = ((da ? zf : 1 - zf) * (db ? fj : 1 - fj) * (dc ? fi : 1 - fi)) / 255,
        p = (((i + dc) * NG + j + db) * NZ + zi + da) * 4;
      for (let k = 0; k < 3; k++) {
        G[k] += w * CT[p + k];
        Bq[k] += w * CT[off + p + k];
      }
    }
    const fade = shadow * Math.min(1, mu0 / K.muMin),
      am = 1 / m0 + 1 / m;
    return [0, 1, 2].map((k) => {
      const D = Math.min(G[k], Math.exp(-1.4 * K.transport[k] * am));
      return fade * (D * deck[k] + (G[k] - D) * deckAvg[k] + 2 * Bq[k] * Bq[k]);
    });
  }
  const ATMOSPHERE_WGSL = `
const AIR_R: f32 = 58000.0;
const AIR_TOP: f32 = 480.0;
const AIR_H = vec3f(4.00000e+1, 2.60000e+1, 3.40000e+1);
const AIR_S0 = vec3f(4.63980e-4, 8.99120e-4, 2.18860e-3);
const AIR_E0 = vec3f(5.96200e-4, 9.16220e-4, 2.18860e-3);
const AIR_S1 = vec3f(6.05050e-3, 6.77990e-3, 7.50850e-3);
const AIR_E1 = vec3f(6.21970e-3, 7.05950e-3, 8.20250e-3);
const AIR_S2 = vec3f(3.62390e-4, 4.28130e-4, 5.21730e-4);
const AIR_E2 = vec3f(3.79540e-4, 4.56570e-4, 5.92810e-4);
fn airHG(g: f32, c: f32) -> f32 { let d = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) * 0.0795775 / (d * sqrt(d)); }
fn airDensity(h: f32) -> vec3f { return exp(-max(h, 0.0) / AIR_H); }
fn airPhase(c: f32) -> vec3f {
  return vec3f(0.0596831 * (1.0 + c * c), 0.79 * airHG(0.75, c) + 0.2100 * airHG(-0.33, c), airHG(0.72, c));
}
fn airCh(r: f32, mu: f32) -> vec3f {
  let c = sqrt(1.5707963 * r / AIR_H); let x = mu * c * 0.5641896;
  let t = 1.0 / (1.0 + 0.3275911 * x);
  let e1 = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  let i = 1.0 / max(x * x, vec3f(1.0));
  let e2 = (1.0 - 0.5 * i + 0.75 * i * i) / (max(x, vec3f(1.0)) * 1.7724539);
  return c * select(e1, e2, x > vec3f(5.0));
}
//                                                                                         
fn airColumn(h: f32, mu: f32) -> vec3f {
  let r = AIR_R + h;
  let up = airCh(r, abs(mu)) * AIR_H * exp(-h / AIR_H);
  if (mu >= 0.0) { return up; }
  let h0 = h - r * mu * mu / (1.0 + sqrt(max(1.0 - mu * mu, 0.0)));
  if (h0 < -0.05) { return vec3f(-1.0); }
  return max(2.0 * AIR_H * exp(-max(h0, 0.0) / AIR_H) * airCh(AIR_R + h0, 0.0) - up, vec3f(0.0));
}
fn airTransmittance(h: f32, mu: f32) -> vec3f {
  let n = airColumn(max(h, 0.0), mu);
  if (n.x < 0.0) { return vec3f(0.0); }
  return exp(-(n.x * AIR_E0 + n.y * AIR_E1 + n.z * AIR_E2));
}
`;
  //
  const AIR_COUPLING_WGSL = `
fn airIdx(mu: f32) -> f32 { let x = pow((clamp(mu, 0.03, 1.0) - 0.03) / 0.97, 0.625) * 11.0; return clamp((x - 2.0) / 1.0, 0.0, 1.0) + clamp((x - 3.0) / 2.0, 0.0, 1.0) + clamp((x - 5.0) / 1.0, 0.0, 1.0) + clamp((x - 6.0) / 1.0, 0.0, 1.0) + clamp((x - 7.0) / 2.0, 0.0, 1.0) + clamp((x - 9.0) / 2.0, 0.0, 1.0); }
fn airTap(i: i32, j: i32, z: i32, o: i32) -> vec3f { return textureLoad(airCoupling, vec2i(j * 5 + z, i + o), 0).rgb; }
fn airLook(fi: f32, fj: f32, fz: f32, o: i32) -> vec3f {
  let i = min(i32(fi), 5); let j = min(i32(fj), 5); let z = min(i32(fz), 3);
  let a = fi - f32(i); let b = fj - f32(j); let c = fz - f32(z);
  let p = mix(mix(airTap(i, j, z, o), airTap(i, j, z + 1, o), c), mix(airTap(i, j + 1, z, o), airTap(i, j + 1, z + 1, o), c), b);
  let q = mix(mix(airTap(i + 1, j, z, o), airTap(i + 1, j, z + 1, o), c), mix(airTap(i + 1, j + 1, z, o), airTap(i + 1, j + 1, z + 1, o), c), b);
  return mix(p, q, a);
}
fn airOverDeck(deck: vec3f, deckAvg: vec3f, mu0: f32, mu: f32, cosPhase: f32, shadow: f32) -> vec3f {
  if (mu0 <= 0.0) { return vec3f(0.0); }
  let m0 = max(mu0, 0.09341); let m = max(mu, 0.09341);
  let sn = sqrt(max((1.0 - m0 * m0) * (1.0 - m * m), 0.0));
  let ph = acos(clamp((cosPhase - m0 * m) / max(sn, 1e-5), -1.0, 1.0)) * 0.31830989;
  let fz = (1.5 - sqrt(max(2.25 - 2.0 * ph, 0.0))) * 4.0; let fi = airIdx(m0); let fj = airIdx(m);
  let G = airLook(fi, fj, fz, 0); let b = airLook(fi, fj, fz, 7);
  let D = min(G, exp(-1.4 * vec3f(1.07290e-1, 1.33010e-1, 2.06050e-1) * (1.0 / m0 + 1.0 / m)));
  return shadow * min(1.0, mu0 / 0.09341) * (D * deck + (G - D) * deckAvg + 2.0 * b * b);
}
`;
  return {
    ATMOSPHERE,
    phase,
    medium,
    column,
    transmittance,
    multiScatter,
    deckIllumination,
    couplingTable,
    loadCoupling,
    composeOverDeck,
    ATMOSPHERE_WGSL,
    AIR_COUPLING_WGSL,
  };
})();
const REFR = (() => {
  //
  //
  //
  //
  //
  //
  //
  const R = 58000;
  const TAB = {
    h0: 5,
    h1: 165,
    dh: 0.5,
    nf: 320,
    h2: 565,
    dc: 8,
    bend: [
      51115, -668, -649, -632, -612, -596, -581, -564, -550, -538, -522, -511, -500, -487, -477, -468, -457, -448, -440,
      -431, -424, -417, -410, -403, -398, -392, -386, -382, -377, -372, -369, -364, -359, -353, -339, -328, -346, -375,
      -414, -446, -472, -484, -475, -450, -399, -339, -273, -198, -133, -86, -55, -51, -73, -118, -197, -278, -361,
      -453, -519, -564, -588, -583, -559, -514, -460, -410, -365, -336, -337, -363, -397, -444, -502, -576, -643, -693,
      -728, -732, -709, -658, -567, -466, -352, -223, -95, 20, 124, 223, 288, 321, 322, 277, 199, 95, -47, -200, -337,
      -467, -583, -654, -694, -706, -687, -647, -586, -508, -430, -348, -254, -170, -88, 12, 95, 65, 27, -22, -81, -137,
      -191, -246, -288, -317, -333, -336, -322, -295, -247, -159, -98, -76, -54, -36, -23, -15, -14, -23, -41, -63, -96,
      -128, -159, -189, -215, -231, -240, -242, -235, -220, -201, -173, -143, -111, -79, -40, -8, 22, 47, 70, 82, 87,
      85, 73, 56, 33, 9, -19, -36, -44, -75, -107, -128, -139, -145, -144, -137, -128, -117, -102, -90, -76, -57, -34,
      -30, -33, -38, -44, -51, -56, -62, -65, -66, -65, -61, -55, -48, -38, -25, -14, -3, 9, 18, 26, 30, 31, 29, 22, 14,
      1, -14, -28, -41, -54, -65, -71, -76, -76, -75, -71, -65, -58, -49, -40, -31, -23, -13, -7, -2, 3, 5, 6, 4, 2, -1,
      -6, -10, -13, -17, -20, -21, -20, -20, -19, -15, -13, -10, -8, -5, -4, -4, -5, -6, -10, -13, -17, -21, -25, -29,
      -31, -33, -34, -33, -31, -30, -26, -22, -18, -14, -8, -4, 0, 4, 7, 10, 10, 10, 9, 6, 4, 0, -5, -8, -11, -14, -16,
      -18, -18, -18, -18, -16, -14, -13, -11, -9, -7, -7, -5, -5, -5, -5, -6, -6, -7, -8, -8, -9, -9, -9, -8, -8, -6,
      -5, -3, -2, -1, 1, 2, 3, 3, 3, 2, 2, -110, -21, -34, -37, -16, -18, -12, -11, -8, -6, -5, -5, -3, -3, -2, -2, -2,
      -1, -1, -1, -1, 0, -1, 0, -1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ],
    tau: [
      [
        15011, -39, -40, -39, -39, -40, -39, -39, -39, -39, -39, -38, -39, -39, -38, -39, -38, -39, -38, -38, -39, -38,
        -38, -38, -38, -38, -37, -38, -38, -37, -38, -38, -37, -37, -37, -37, -37, -38, -37, -37, -37, -37, -37, -37,
        -37, -36, -36, -35, -36, -35, -34, -35, -34, -35, -35, -35, -35, -35, -35, -35, -35, -35, -34, -34, -34, -33,
        -33, -32, -32, -32, -31, -32, -31, -30, -31, -30, -29, -28, -28, -26, -24, -23, -22, -20, -18, -17, -16, -15,
        -16, -18, -19, -23, -28, -32, -37, -44, -49, -53, -56, -59, -59, -57, -55, -52, -47, -43, -38, -33, -29, -24,
        -21, -18, -13, -11, -9, -6, -5, -3, -4, -6, -8, -12, -18, -27, -34, -43, -53, -61, -69, -76, -81, -83, -83, -82,
        -76, -71, -65, -57, -49, -42, -36, -30, -25, -21, -18, -14, -13, -10, -9, -8, -7, -8, -9, -10, -13, -16, -20,
        -26, -31, -37, -44, -51, -58, -66, -72, -78, -84, -89, -92, -93, -95, -94, -93, -89, -86, -81, -76, -71, -66,
        -61, -57, -52, -50, -47, -44, -43, -41, -41, -39, -39, -38, -38, -38, -37, -38, -37, -37, -37, -37, -37, -37,
        -37, -37, -37, -36, -37, -37, -37, -37, -36, -37, -37, -37, -37, -37, -37, -37, -37, -36, -37, -37, -36, -37,
        -36, -37, -36, -36, -36, -37, -36, -36, -36, -36, -36, -36, -36, -36, -36, -36, -36, -36, -36, -35, -36, -36,
        -35, -36, -35, -36, -35, -36, -35, -35, -36, -35, -35, -35, -35, -35, -35, -35, -35, -35, -35, -34, -35, -34,
        -35, -34, -35, -34, -34, -34, -34, -34, -34, -34, -33, -34, -34, -33, -34, -33, -34, -33, -33, -33, -33, -33,
        -33, -33, -33, -32, -33, -32, -33, -32, -32, -32, -32, -32, -32, -31, -32, -31, -32, -31, -31, -31, -31, -31,
        -31, -31, -30, -30, -31, -30, -30, -30, -30, -29, -458, -421, -381, -337, -291, -247, -205, -166, -134, -104,
        -82, -62, -48, -36, -28, -21, -15, -12, -9, -6, -5, -4, -3, -2, -1, -1, -1, -1, 0, -1, 0, 0, 0, -1, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ],
      [
        15283, -38, -38, -38, -39, -38, -38, -39, -38, -38, -39, -38, -38, -39, -38, -38, -38, -38, -39, -38, -38, -37,
        -38, -38, -38, -38, -37, -38, -38, -37, -37, -38, -37, -37, -37, -37, -37, -37, -37, -37, -38, -37, -36, -37,
        -37, -36, -36, -35, -35, -35, -35, -34, -34, -35, -35, -34, -35, -35, -35, -35, -35, -34, -34, -34, -33, -33,
        -33, -32, -32, -31, -31, -31, -31, -30, -30, -29, -29, -28, -26, -26, -24, -22, -21, -18, -18, -15, -15, -15,
        -15, -16, -19, -23, -27, -31, -38, -44, -50, -54, -57, -60, -60, -59, -56, -52, -48, -43, -38, -33, -28, -24,
        -21, -16, -13, -9, -8, -4, -3, -3, -2, -4, -7, -11, -18, -25, -35, -43, -54, -62, -71, -78, -83, -85, -86, -84,
        -79, -73, -66, -58, -50, -42, -36, -30, -24, -21, -16, -14, -11, -9, -8, -6, -7, -6, -7, -10, -12, -15, -19,
        -25, -31, -38, -44, -52, -59, -67, -74, -81, -86, -91, -94, -97, -98, -97, -96, -92, -88, -84, -79, -73, -67,
        -63, -58, -54, -50, -48, -45, -43, -42, -40, -40, -39, -38, -39, -38, -37, -38, -37, -38, -37, -37, -37, -37,
        -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -36, -37,
        -37, -36, -37, -36, -37, -36, -36, -37, -36, -36, -37, -36, -36, -36, -36, -37, -36, -36, -36, -36, -36, -36,
        -36, -35, -36, -36, -36, -35, -36, -35, -36, -36, -35, -35, -36, -35, -36, -35, -35, -35, -35, -35, -35, -35,
        -35, -35, -34, -35, -35, -34, -34, -35, -34, -34, -35, -34, -34, -34, -34, -34, -34, -33, -34, -34, -33, -34,
        -33, -33, -34, -33, -33, -33, -33, -33, -32, -33, -33, -32, -32, -33, -32, -32, -32, -32, -32, -32, -31, -32,
        -31, -31, -32, -31, -31, -31, -30, -31, -31, -30, -472, -437, -398, -356, -312, -266, -223, -183, -148, -117,
        -91, -71, -54, -41, -32, -23, -18, -13, -10, -8, -6, -4, -3, -3, -1, -2, -1, -1, 0, -1, 0, 0, 0, -1, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ],
      [
        15655, -41, -40, -40, -40, -40, -40, -39, -40, -40, -39, -39, -40, -39, -39, -39, -39, -39, -38, -39, -38, -39,
        -38, -39, -38, -38, -38, -38, -38, -38, -37, -38, -38, -37, -37, -37, -37, -38, -37, -37, -37, -37, -37, -37,
        -36, -36, -36, -35, -35, -35, -35, -34, -34, -35, -34, -34, -35, -34, -35, -35, -34, -34, -34, -33, -33, -33,
        -32, -31, -31, -31, -30, -31, -29, -30, -29, -28, -28, -27, -25, -24, -23, -20, -19, -17, -16, -14, -13, -12,
        -13, -15, -17, -22, -26, -32, -38, -44, -51, -55, -60, -61, -62, -61, -57, -54, -49, -43, -38, -33, -27, -23,
        -19, -14, -11, -7, -5, -2, 0, 0, 1, -2, -4, -10, -16, -25, -34, -44, -54, -65, -73, -81, -87, -89, -90, -88,
        -82, -76, -68, -61, -50, -43, -36, -29, -24, -18, -15, -12, -9, -6, -6, -4, -3, -4, -5, -8, -10, -13, -19, -24,
        -31, -37, -45, -53, -61, -69, -77, -84, -90, -95, -99, -102, -103, -103, -101, -98, -93, -89, -82, -77, -71,
        -66, -60, -56, -51, -49, -46, -44, -42, -41, -40, -39, -39, -38, -38, -38, -38, -37, -38, -37, -37, -38, -37,
        -37, -37, -37, -37, -37, -37, -37, -37, -37, -37, -38, -37, -37, -37, -37, -37, -37, -38, -37, -36, -37, -37,
        -37, -37, -36, -37, -37, -36, -37, -36, -37, -36, -37, -36, -37, -36, -36, -37, -36, -36, -37, -36, -36, -36,
        -36, -36, -36, -36, -36, -36, -36, -36, -36, -35, -36, -36, -36, -35, -36, -35, -36, -35, -36, -35, -36, -35,
        -35, -35, -35, -35, -35, -35, -35, -34, -35, -35, -34, -35, -34, -35, -34, -35, -34, -34, -34, -35, -34, -34,
        -34, -33, -34, -34, -34, -33, -34, -33, -33, -34, -33, -33, -33, -33, -33, -32, -33, -33, -32, -33, -32, -32,
        -32, -32, -32, -32, -32, -32, -31, -32, -31, -31, -486, -455, -418, -379, -334, -290, -246, -204, -167, -133,
        -105, -81, -64, -48, -37, -27, -22, -15, -12, -9, -7, -5, -4, -3, -2, -2, -1, -1, -1, 0, -1, 0, 0, 0, -1, 0, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ],
    ],
    off: [
      3.014, 2.656, 2.344, 2.062, 1.796, 1.569, 1.317, 1.087, 0.884, 0.794, 0.621, 0.501, 0.415, 0.342, 0.284, 0.23,
      0.212, 0.175, 0.141, 0.119, 0.106, 0.091, 0.072, 0.064, 0.055, 0.047, 0.038, 0.033, 0.029, 0.024, 0.021, 0.018,
      0.016, 0.002, 0, 0, 0, 0,
    ],
  };
  const undiff = (a, s) => {
    let v = 0;
    return Float64Array.from(a, (d) => (v += d) * s);
  };
  const BEND = undiff(TAB.bend, 1e-7),
    TAU = TAB.tau.map((t) => undiff(t, 1 / 2000).map((v) => Math.expm1(v) / 100));
  const B0 = BEND.slice(),
    T0 = TAU.map((t) => t.slice());
  let BMAX = Math.max(...BEND);
  function adjust(kb, kt) {
    for (let i = 0; i < BEND.length; i++) {
      const h = TAB.h0 + i * TAB.dh;
      let sm = 0,
        n = 0;
      for (let j = -16; j <= 16; j++)
        if (B0[i + j] !== undefined) {
          sm += B0[i + j];
          n++;
        }
      sm /= n;
      const dev = i < 300 && i > 16 ? (B0[i] - sm) * Math.max(0, kb - 1) * 1.5 : 0;
      BEND[i] = Math.max(0, B0[i] * kb + dev);
      for (let k = 0; k < 3; k++) {
        const t = T0[k][i] * kt,
          art = Math.min(1, Math.max(0, kb - 1));
        const tc = art > 0 ? t / (1 + (art * t) / 9) : t;
        TAU[k][i] = tc * [0.8, 1.0, 1.3].map((v) => 1 + (v - 1) * art)[k];
      }
    }
    BMAX = Math.max(...BEND);
  }
  const REFRACTION = { radius: R, hMin: TAB.h0, hMax: TAB.h2, count: BEND.length };
  const hAt = (i) => (i < TAB.nf ? TAB.h0 + i * TAB.dh : TAB.h1 + (i - TAB.nf) * TAB.dc);
  function offsetAt(i) {
    const x = i / 10,
      j = Math.min(Math.floor(x), TAB.off.length - 2),
      f = Math.min(1, x - j);
    return TAB.off[j] * (1 - f) + TAB.off[j + 1] * f;
  }
  /*                                                               */
  function refractionTable() {
    const hApp = Float64Array.from(BEND, (_, i) => hAt(i));
    return { hApp, bend: BEND, tau: TAU, hTrue: hApp.map((h, i) => h - offsetAt(i)) };
  }
  /*                                                                */
  function refractionAt(hApp) {
    if (hApp >= TAB.h2) return { bend: 0, tau: [0, 0, 0], transmittance: [1, 1, 1], hTrue: hApp, blocked: false };
    if (hApp < TAB.h0)
      return {
        bend: BEND[0],
        tau: [Infinity, Infinity, Infinity],
        transmittance: [0, 0, 0],
        hTrue: hApp - TAB.off[0],
        blocked: true,
      };
    const x = hApp < TAB.h1 ? (hApp - TAB.h0) / TAB.dh : TAB.nf + (hApp - TAB.h1) / TAB.dc;
    const i = Math.min(Math.floor(x), BEND.length - 2),
      f = x - i,
      L = (a) => a[i] + (a[i + 1] - a[i]) * f;
    const tau = TAU.map(L);
    return {
      bend: L(BEND),
      tau,
      transmittance: tau.map((t) => Math.exp(-t)),
      hTrue: hApp - offsetAt(x),
      blocked: false,
    };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  //
  const rot = (v, w, t) => {
    const c = Math.cos(t),
      s = Math.sin(t);
    return [v[0] * c + w[0] * s, v[1] * c + w[1] * s, v[2] * c + w[2] * s];
  };
  /* 
                                                                                     
                                                                                              
 */
  function refract(origin, dir) {
    const t = -dot(origin, dir);
    if (t <= 0) return { dir, transmittance: [1, 1, 1], bend: 0, hApp: Infinity };
    const q = [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t],
      b = Math.hypot(q[0], q[1], q[2]);
    const hApp = b - R;
    if (hApp >= TAB.h2) return { dir, transmittance: [1, 1, 1], bend: 0, hApp };
    const r = refractionAt(hApp);
    if (b < 1e-6) return { dir, transmittance: [0, 0, 0], bend: 0, hApp };
    const down = [-q[0] / b, -q[1] / b, -q[2] / b];
    return { dir: rot(dir, down, r.bend), transmittance: r.transmittance, bend: r.bend, hApp };
  }
  /*                                                                                                        */
  function trueToApparent(origin, trueDir) {
    const D2 = dot(origin, origin),
      D = Math.sqrt(D2);
    const c = -dot(origin, trueDir) / D; //
    if (c <= -0.5) return [trueDir];
    const th = Math.acos(Math.min(1, c)); //
    const toC = origin.map((v) => -v / D);
    let w = trueDir.map((v, k) => v - toC[k] * c);
    const wl = Math.hypot(...w);
    if (wl < 1e-12) return [];
    w = w.map((v) => v / wl);
    const f = (i) => Math.asin((R + hAt(i)) / D) - BEND[i] - th;
    const out = [];
    for (let i = 0; i + 1 < BEND.length; i++) {
      const a = f(i),
        b = f(i + 1);
      if (a <= 0 !== b <= 0) {
        const h = hAt(i) + ((hAt(i + 1) - hAt(i)) * a) / (a - b);
        out.push(rot(toC, w, Math.asin((R + h) / D)));
      }
    }
    if (f(BEND.length - 1) < 0) out.push(trueDir);
    return out;
  }
  //
  const LC = [0.712, 0.771, 0.846],
    LA = [0.625, 0.707, 0.83],
    LM = LC.map((c, k) => 1 - c + (2 * c) / (LA[k] + 2));
  function sunProfile(x) {
    //
    if (x >= 1) return [0, 0, 0];
    const m = Math.sqrt(1 - x * x);
    return LC.map((c, k) => (1 - c * (1 - m ** LA[k])) / LM[k]);
  }
  /* 
                                                                                    
                                                                                                   
                                                                              
                                                                      
 */
  function sunRadiance(origin, dir, sunDir, sunRadius, footKm = 0, nSub = 8) {
    const ang = (d) => Math.acos(Math.min(1, Math.max(-1, dot(d, sunDir)))) / sunRadius;
    const one = (d) => {
      const r = refract(origin, d);
      if (r.transmittance[0] === 0) return [0, 0, 0];
      const s = sunProfile(ang(r.dir));
      return s.map((v, k) => v * r.transmittance[k]);
    };
    if (footKm <= 0) return one(dir);
    const t = -dot(origin, dir);
    if (t <= 0) return one(dir);
    const q = origin.map((v, k) => v + dir[k] * t),
      b = Math.hypot(...q);
    if (b - R > TAB.h2 + footKm || b - R < TAB.h0 - footKm) return one(dir);
    const up = q.map((v) => v / b),
      o = [0, 0, 0],
      n = Math.min(nSub, 64);
    for (let i = 0; i < n; i++) {
      const s = one(rot(dir, up, ((((i + 0.5) / n) * 2 - 1) * footKm) / t));
      for (let k = 0; k < 3; k++) o[k] += s[k] / n;
    }
    return o;
  }
  //
  const BETA = LA.map((a) => {
    let s = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) {
      const t = (((i + 0.5) / n) * Math.PI) / 2,
        c = Math.cos(t);
      s += c ** (a + 1);
    }
    return (2 * s * Math.PI) / 2 / n;
  });
  /* 
                                                                                              
                                                                                                            
 */
  function sunFlux(origin, sunDir, sunRadius, nStrip = 400) {
    const D = Math.hypot(...origin),
      c = -dot(origin, sunDir) / D,
      th = Math.acos(Math.max(-1, Math.min(1, c)));
    const rs = sunRadius,
      lo = Math.asin((R + TAB.h0) / D),
      hi = Math.asin(Math.min(1, (R + TAB.h2) / D));
    if (th - rs > hi) return [1, 1, 1];
    if (th + rs < lo - BMAX) return [0, 0, 0];
    const o = [0, 0, 0];
    const strip = (dy, width, T) => {
      //
      const v = dy / rs;
      if (Math.abs(v) >= 1) return;
      const q = 1 - v * v,
        h = Math.sqrt(q);
      for (let k = 0; k < 3; k++)
        o[k] +=
          (((T[k] * width) / (Math.PI * rs)) * (2 * h * (1 - LC[k]) + LC[k] * BETA[k] * q ** (LA[k] / 2 + 0.5))) /
          LM[k];
    };
    //
    if (th + rs > hi) {
      const a0 = Math.max(hi, th - rs),
        st = (th + rs - a0) / 64;
      for (let i = 0; i < 64; i++) strip(a0 + (i + 0.5) * st - th, st, [1, 1, 1]);
    }
    //
    nStrip = Math.min(nStrip, 4000);
    const hTop = Math.min(TAB.h2, D * Math.sin(Math.min(Math.PI / 2, th + rs + BMAX)) - R);
    if (hTop > TAB.h0)
      for (let i = 0; i < nStrip; i++) {
        //
        const A = TAB.h0 + (hTop - TAB.h0) * (i / nStrip) ** 1.5,
          B = TAB.h0 + (hTop - TAB.h0) * ((i + 1) / nStrip) ** 1.5,
          h = 0.5 * (A + B);
        const r = refractionAt(h),
          app = Math.asin((R + h) / D),
          tru = app - r.bend;
        const width = (B - A) / Math.sqrt(D * D - (R + h) ** 2);
        strip(tru - th, (width * Math.sin(app)) / Math.sin(tru), r.transmittance);
      }
    return o;
  }
  return {
    REFRACTION,
    refractionTable,
    refractionAt,
    refract,
    trueToApparent,
    sunProfile,
    sunRadiance,
    sunFlux,
    adjust,
  };
})();

//
//
const R0 = 58000,
  ATOP = 480;
//
const LB_N = 1024,
  LB_MAX = 560;
function buildLimb() {
  const out = new Float32Array(LB_N * 4);
  for (let i = 0; i < LB_N; i++) {
    const a = LB_MAX * ((i + 0.5) / LB_N) ** 2;
    const r = REFR.refractionAt(a);
    out.set([...r.transmittance, r.bend], i * 4);
  }
  return out;
}
//
const MS_W = 32,
  MS_H = 16;
function buildMS() {
  const out = new Float32Array(MS_W * MS_H * 4);
  for (let j = 0; j < MS_H; j++)
    for (let i = 0; i < MS_W; i++) {
      const x = (2 * i) / (MS_W - 1) - 1,
        mus = x * Math.abs(x),
        h = 300 * (j / (MS_H - 1)) ** 2;
      out.set([...AIRM.multiScatter(h, mus, undefined, 16, 8), 1], (j * MS_W + i) * 4);
    }
  return out;
}

//
const RINGMOD = (() => {
  //
  //
  const RN = 65536,
    RROW = 4096,
    RAW = RROW + 2,
    RMAXL = 11,
    RMOM = 1.6,
    RTMAX = 6.0,
    DK = 8;
  const RNT = 24,
    RNM = 12,
    RN0 = 12;
  const _f32 = new Float32Array(1),
    _u32 = new Uint32Array(_f32.buffer);
  function ringToHalf(v) {
    _f32[0] = v;
    const x = _u32[0],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 255) - 112;
    let m = x & 0x7fffff;
    if (e >= 31) return s | 0x7bff;
    if (e <= 0) {
      if (e < -10) return s;
      m |= 0x800000;
      const sh = 14 - e;
      return s | ((m + (1 << (sh - 1))) >>> sh);
    }
    return s | ((e << 10) + ((m + 0x1000) >>> 13));
  }
  function ringFromHalf(h) {
    const s = h & 0x8000 ? -1 : 1,
      e = (h >>> 10) & 31,
      m = h & 1023;
    return s * (e === 0 ? m * 5.960464477539063e-8 : (1 + m / 1024) * Math.pow(2, e - 15));
  }
  async function gunzip(buf) {
    const u8 = new Uint8Array(buf);
    if (u8[0] !== 0x1f || u8[1] !== 0x8b) return buf;
    return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  //
  async function decodeRings(buffer) {
    const buf = await gunzip(buffer),
      dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x31474e52) throw new Error('rings.bin: bad magic');
    const n = dv.getUint32(4, true);
    if (n !== RN) throw new Error('rings.bin: unexpected sample count');
    let o = 32;
    const plane16 = () => {
      const a = new Uint16Array(n);
      let v = 0;
      for (let i = 0; i < n; i++, o += 2) {
        v = (v + dv.getUint16(o, true)) & 0xffff;
        a[i] = v;
      }
      return a;
    };
    const plane8 = () => {
      const a = new Uint8Array(n);
      let v = 0;
      for (let i = 0; i < n; i++, o++) {
        v = (v + dv.getUint8(o)) & 0xff;
        a[i] = v;
      }
      return a;
    };
    const dec = (q, f) => {
      const a = new Float32Array(n);
      for (let i = 0; i < n; i++) a[i] = f(q[i]);
      return a;
    };
    const tauIce = dec(plane16(), (q) => 8 * (q / 65535) ** 2);
    const tauDust = dec(plane16(), (q) => 1 * (q / 65535) ** 2);
    const albedo = dec(plane16(), (q) => q / 65535);
    const colour = dec(plane8(), (q) => q / 255);
    const lobe = dec(plane8(), (q) => (2.5 * q) / 255);
    const lutHalf = new Uint16Array(RNT * RNM * RN0 * 4);
    for (let i = 0; i < lutHalf.length; i++, o += 2) lutHalf[i] = dv.getUint16(o, true);
    return { n, tauIce, tauDust, albedo, colour, lobe, lutHalf };
  }
  //
  function enrichRings(d, k) {
    if (!(k > 0)) return d;
    const n = d.n,
      cum = new Float64Array(n + 1),
      ca = new Float64Array(n + 1),
      lg = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lg[i] = Math.log(d.tauIce[i] + 0.05);
      cum[i + 1] = cum[i] + lg[i];
      ca[i + 1] = ca[i] + d.albedo[i];
    }
    const mean = (c, i, w) => {
      const a = Math.max(0, i - w),
        b = Math.min(n, i + w + 1);
      return (c[b] - c[a]) / (b - a);
    };
    let s = 9173;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    //
    const st = new Float32Array(n);
    for (let o = 0; o < 7; o++) {
      const w = 16 << o,
        cnt = Math.ceil(n / w) + 2,
        v = Float32Array.from({ length: cnt }, () => rnd() * 2 - 1),
        amp = [0.6, 0.7, 0.8, 0.8, 0.7, 0.55, 0.4][o];
      for (let i = 0; i < n; i++) {
        const x = i / w,
          j = x | 0;
        let f = x - j;
        f = f * f * (3 - 2 * f);
        st[i] += amp * (v[j] + (v[j + 1] - v[j]) * f);
      }
    }
    for (let i = 0; i < n; i++) {
      const t = d.tauIce[i],
        dev = Math.max(-0.8, Math.min(0.8, lg[i] - mean(cum, i, 700))),
        ad = d.albedo[i] - mean(ca, i, 700);
      const g = k * (0.16 * dev + 2.5 * Math.max(-0.06, Math.min(0.06, ad)) + 0.085 * st[i]);
      d.albedo[i] = Math.min(0.8, Math.max(0.1, d.albedo[i] * Math.exp(g)));
      d.colour[i] = Math.min(1, Math.max(0, d.colour[i] + 0.5 * g));
      if (t > 0)
        d.tauIce[i] = Math.min(
          7.5,
          t * Math.exp(k * (0.35 * dev + 0.3 * st[i])) * (t > 1.2 ? 1 - 0.25 * Math.min(k, 1.5) : 1),
        );
    }
    return d;
  }
  //
  //
  //
  //
  function shapeRings(raw, shown, k) {
    const n = raw.n,
      X0 = 1.1 * 60268,
      KM = (1.3 * 60268) / n,
      xk = (i) => X0 + (i + 0.5) * KM,
      ix = (x) => Math.max(0, Math.min(n - 1, Math.floor((x - X0) / KM)));
    const ss = (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
    let s = 4127;
    const rnd = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const U = (a, b) => a + (b - a) * rnd(),
      G = () => cl((rnd() + rnd() + rnd() + rnd() - 2) * 1.73, -1.8, 1.8),
      LW = (a, b) => a * Math.pow(b / a, rnd());
    const E = [X0, 74500, 92000, 117580, 122050, 136770, X0 + 1.3 * 60268 + 10];
    const blur = (arr, wkm) => {
      const o = new Float32Array(n),
        w = Math.max(1, (wkm / KM) | 0),
        c = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) c[i + 1] = c[i] + arr[i];
      for (let e = 0; e < 6; e++) {
        const a0 = ix(E[e]),
          b0 = e == 5 ? n : ix(E[e + 1]);
        for (let i = a0; i < b0; i++) {
          const a = Math.max(a0, i - w),
            b = Math.min(b0, i + w + 1);
          o[i] = (c[b] - c[a]) / (b - a);
        }
      }
      return o;
    };
    const band = (arr, x0, x1, amp, edge) => {
      const e = Math.min(Math.max(edge, 1.5), 3000);
      for (let i = ix(x0 - e), j = ix(x1 + e); i <= j; i++) {
        const x = xk(i);
        arr[i] += amp * ss(x0 - e, x0 + e, x) * (1 - ss(x1 - e, x1 + e, x));
      }
    };
    //
    const run = (arr, x0, x1, w0, w1, amp, soft) => {
      const C = [];
      let x = x0,
        v = 0,
        m = 0;
      while (x < x1 - 1) {
        let w = LW(w0, w1);
        if (x + w * 1.4 > x1) w = x1 - x;
        v = 0.3 * v + G();
        C.push([x, x + w, v]);
        m += v * w;
        x += w;
      }
      for (const [a, b, c] of C) band(arr, a, b, cl(c - m / (x1 - x0), -1.7, 1.7) * amp, soft * (b - a) * U(0.5, 1.5));
    };
    const wave = (arr, x0, L, amp, turns, dir = 1) => {
      for (let i = ix(Math.min(x0, x0 + dir * L)), j = ix(Math.max(x0, x0 + dir * L)); i <= j; i++) {
        const u = cl(((xk(i) - x0) * dir) / L, 0, 1),
          w = Math.sin(2 * Math.PI * turns * (0.4 * u + 0.6 * u * u));
        arr[i] += amp * w * ss(0, 0.08, u) * Math.pow(1 - u, 1.3);
      }
    };
    //
    const swell = (lo, hi) => {
      const a = new Float32Array(n);
      run(a, 74000, 137500, 1200, 4500, 1, 0.35);
      return a.map((v) => lo + (hi - lo) * ss(-1.1, 1.2, v));
    };
    //
    const lt = raw.tauIce.map((t) => Math.log(t + 0.04)),
      ltm = blur(lt, 900),
      ltb = blur(lt, 2500),
      colm = blur(raw.colour, 700);
    const L1 = new Float32Array(n),
      N1 = new Float32Array(n),
      T0 = new Float32Array(n),
      loud = swell(0.3, 1.5),
      loud2 = swell(0.35, 1.5);
    //
    for (const [c, span, cnt] of [
      [77800, 1200, 2],
      [82300, 2200, 2],
      [86200, 1800, 3],
      [89800, 2600, 4],
    ])
      for (let j = 0; j < cnt; j++) {
        const w = LW(150, 450),
          x = Math.min(c + (rnd() - 0.5) * span, 91700 - w);
        band(T0, x, x + w, U(0.3, 0.5), U(20, 50));
      }
    run(L1, 74800, 91900, 200, 900, 0.05, 0.4);
    //
    for (let x = 92200; x < 117200;) {
      const L = 117520 - x < 4500 ? 117520 - x : U(1400, 3800),
        q = U(0.35, 1.4),
        sc = LW(0.7, 1.5),
        mid = x < 99000 ? 0.7 : x < 104000 ? 1.15 : x < 110000 ? 0.8 : 1;
      run(L1, x, x + L, 350 * sc, 1300 * sc, 0.035 * q * mid, 0.3);
      run(L1, x, x + L, 70 * sc, 300 * sc, 0.07 * q * mid, 0.12);
      run(L1, x, x + L, 18, 60, 0.035 * q, 0.2);
      run(N1, x, x + L, 250 * sc, 1200 * sc, 0.24 * q, 0.1);
      run(N1, x, x + L, 70, 300 * sc, 0.3 * (0.5 + 0.5 * q), 0.1);
      x += L;
    }
    wave(L1, 96300, 1200, 0.07, 6);
    //
    run(L1, 117700, 122000, 120, 600, 0.07, 0.3);
    run(N1, 117700, 122000, 150, 700, 0.2, 0.15);
    //
    run(L1, 122100, 125500, 250, 900, 0.05, 0.3);
    run(L1, 122100, 136700, 80, 300, 0.022, 0.2);
    run(N1, 123000, 136700, 300, 1500, 0.08, 0.35);
    run(N1, 125000, 136700, 90, 300, 0.1, 0.15);
    for (const [x0, L, a, tn, dir] of [
      [122400, 1800, 0.12, 7],
      [125300, 1300, 0.09, 6],
      [128100, 700, 0.07, 4],
      [130500, 1100, 0.1, 6],
      [132100, 700, 0.1, 5, -1],
      [132400, 800, 0.09, 5],
      [134600, 900, 0.07, 5],
    ]) {
      wave(L1, x0, L, a, tn, dir);
      wave(N1, x0, L, a * 2, tn, dir);
    }
    run(N1, 75000, 91900, 500, 2500, 0.15, 0.4);
    run(N1, 75000, 91900, 100, 400, 0.14, 0.2);
    //
    const Z = [
      [74600, 0.03],
      [77500, 0.13],
      [85000, 0.2],
      [89000, 0.25],
      [90800, 0.36],
      [92000, 0.7],
      [92150, 2.1],
      [93300, 2.0],
      [93800, 1.1],
      [94200, 1.1],
      [94600, 1.6],
      [97300, 1.35],
      [98000, 0.7],
      [100400, 0.6],
      [100600, 1.05],
      [101300, 1.0],
      [101500, 0.42],
      [103800, 0.3],
      [104600, 0.12],
      [109800, 0.13],
      [110300, 0.34],
      [112600, 0.3],
      [112800, 0.62],
      [113500, 0.6],
      [113700, 0.38],
      [116600, 0.5],
      [116900, 0.95],
      [117500, 1.0],
      [117620, 0.25],
      [118100, 0.25],
      [118300, 0.9],
      [120300, 1.25],
      [121900, 1.45],
      [122100, 0.45],
      [124000, 0.5],
      [127500, 0.8],
      [131000, 1.15],
      [133300, 1.25],
      [133800, 1.7],
      [136770, 1.85],
    ];
    const Tm = blur(raw.tauIce, 500);
    const tau = new Float32Array(n),
      alb = new Float32Array(n),
      col = new Float32Array(n),
      gains = new Float32Array(n * 4);
    // region-dependent share of the uniform enrichment
    for (let i = 0; i < n; i++) {
      const x = xk(i),
        o = i * 4,
        t0 = raw.tauIce[i];
      if (x < 74500 || x > 136770) {
        tau[i] = shown.tauIce[i];
        alb[i] = shown.albedo[i];
        col[i] = shown.colour[i];
        gains.set([0.01, 0.01, 0, 0], o);
        continue;
      }
      const R = x < 92000 ? 0 : x < 117580 ? 1 : x < 122050 ? 2 : 3;
      const dev = cl(lt[i] - ltm[i], -1, 1);
      let e = [0.45, 0.5, 0.5, 0.2][R] * (R == 1 ? 0.6 + 0.4 * loud[i] : 1);
      e = 1 + (e - 1) * Math.min(k, 1);
      let t = shown.tauIce[i] + (t0 - shown.tauIce[i]) * (1 - e);
      if (R == 0) {
        const c = ss(75800, 77500, x) * (1 - ss(90000, 91500, x));
        t += (Math.max(Tm[i] * 0.55, t + (Tm[i] - t) * 0.45) - t) * c * Math.min(k, 1);
      }
      if (R == 2 && x > 118300) t += (Tm[i] - t) * 0.5 * Math.min(k, 1) * ss(118300, 118600, x);
      tau[i] = Math.min(7.5, t * Math.exp(k * T0[i]));
      alb[i] = raw.albedo[i] + (shown.albedo[i] - raw.albedo[i]) * e;
      col[i] = colm[i] + (shown.colour[i] - colm[i]) * 0.5 * e;
      //
      const lv =
        1 +
        Math.min(k, 1) * (R == 1 ? -0.2 * (1 - ss(92500, 96500, x)) : R == 3 ? -0.1 * (1 - ss(122500, 127000, x)) : 0);
      const wl = 1 - Math.exp(-4 * tau[i]) + 0.01;
      //
      let j = 1;
      while (j < Z.length - 1 && Z[j][0] < x) j++;
      const z = Z[j - 1][1] + (Z[j][1] - Z[j - 1][1]) * cl((x - Z[j - 1][0]) / (Z[j][0] - Z[j - 1][0]), 0, 1);
      const slope = R == 1 || (R == 3 && x < 130000) ? -0.7 : 0.45;
      let u =
        z *
        Math.exp(
          cl(
            slope * dev * 0.7 +
              (R == 1 ? -0.5 * cl(ltm[i] - ltb[i], -0.6, 0.6) : 0) +
              (0.45 + 0.5 * loud2[i]) * N1[i] +
              0.8 * T0[i],
            -1.3,
            1.0,
          ),
        );
      u *= ss(0.0, 0.08, x > 90500 && x < 92500 ? Math.max(t0, 0.1) : t0);
      const mask = Math.min(1, k);
      gains[o] = wl;
      gains[o + 1] = wl * lv * Math.exp(cl(k * L1[i], -0.25, 0.25));
      gains[o + 2] = mask;
      gains[o + 3] = u;
    }
    return { ...raw, tauIce: tau, albedo: alb, colour: col, gains };
  }
  //
  //
  //
  function buildRingAtlas(d) {
    const n = d.n,
      total = 2 * n - ((2 * n) >> (RMAXL + 1)),
      rows = Math.ceil(total / RROW);
    const A = new Float32Array(total * 4),
      B = new Float32Array(total * 4);
    for (let i = 0; i < n; i++) {
      const t = Math.min(d.tauIce[i], RTMAX),
        x = Math.exp(-RMOM * t),
        x2 = x * x,
        x3 = x2 * x;
      A[4 * i] = x;
      A[4 * i + 1] = x - x2;
      A[4 * i + 2] = x2 - x3;
      A[4 * i + 3] = 1 - Math.exp(-DK * d.tauDust[i]);
      const wt = 1 - Math.exp(-3 * t) + 0.002;
      B[4 * i] = wt;
      B[4 * i + 1] = wt * d.albedo[i];
      B[4 * i + 2] = wt * d.colour[i];
      B[4 * i + 3] = wt * d.lobe[i];
    }
    const C = d.gains ? new Float32Array(total * 4) : null;
    if (C) C.set(d.gains);
    let src = 0,
      cnt = n;
    for (let l = 1; l <= RMAXL; l++) {
      const dst = src + cnt;
      cnt >>= 1;
      for (const T of C ? [A, B, C] : [A, B])
        for (let i = 0; i < cnt; i++)
          for (let c = 0; c < 4; c++)
            T[4 * (dst + i) + c] = 0.5 * (T[4 * (src + 2 * i) + c] + T[4 * (src + 2 * i + 1) + c]);
      src = dst;
    }
    const pack = (T) => {
      const H = new Uint16Array(RAW * rows * 4);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < RAW; c++) {
          const g = Math.min(total - 1, Math.max(0, r * RROW + c - 1));
          for (let k = 0; k < 4; k++) H[4 * (r * RAW + c) + k] = ringToHalf(T[4 * g + k]);
        }
      return H;
    };
    return { width: RAW, height: rows, tex0: pack(A), tex1: pack(B), tex2: C && pack(C) };
  }
  const RING_SAMPLER = {
    label: 'ringSamp',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'nearest',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
  };
  //
  function ringBindingsWGSL(group = 0, first = 0) {
    const b = (i) => `@group(${group}) @binding(${first + i})`;
    return `${b(0)} var ringSamp: sampler;\n${b(1)} var ringTex0: texture_2d<f32>;\n${b(2)} var ringTex1: texture_2d<f32>;\n${b(3)} var ringTex2: texture_3d<f32>;\n`;
  }
  async function loadRings(device, url, detail = 0, shape = 0) {
    const res = await fetch(url ?? new URL('./rings.bin', import.meta.url));
    if (!res.ok) throw new Error(`rings.bin: HTTP ${res.status}`);
    const d0 = await decodeRings(await res.arrayBuffer());
    const d = enrichRings(
        shape > 0 ? { ...d0, tauIce: d0.tauIce.slice(), albedo: d0.albedo.slice(), colour: d0.colour.slice() } : d0,
        detail,
      ),
      at = buildRingAtlas(d);
    const shown = shape > 0 ? buildRingAtlas(shapeRings(d0, d, shape)) : null;
    //
    const both = (a, b, c) => {
      if (!shown) return a;
      const o = new Uint16Array(a.length * 3);
      o.set(a);
      o.set(b, a.length);
      if (c) o.set(c, a.length * 2);
      return o;
    };
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    const make = (name, desc, data, bytesPerRow, rowsPerImage) => {
      const descriptor = { label: name, format: 'rgba16float', usage, mipLevelCount: 1, ...desc };
      const texture = device.createTexture(descriptor);
      device.queue.writeTexture({ texture }, data, { bytesPerRow, rowsPerImage }, descriptor.size);
      const viewDimension = descriptor.dimension;
      return { name, descriptor, viewDimension, texture, view: texture.createView({ dimension: viewDimension }) };
    };
    const s2 = [at.width, at.height * (shown ? 3 : 1), 1];
    const textures = [
      make('ringTex0', { size: s2, dimension: '2d' }, both(at.tex0, shown?.tex0), 8 * at.width, s2[1]),
      make('ringTex1', { size: s2, dimension: '2d' }, both(at.tex1, shown?.tex1, shown?.tex2), 8 * at.width, s2[1]),
      make('ringTex2', { size: [RNT, RNM, RN0], dimension: '3d' }, d.lutHalf, 8 * RNT, RNM),
    ];
    const sampler = device.createSampler(RING_SAMPLER);
    const vis = GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX;
    return {
      decoded: d,
      atlas: at,
      textures,
      sampler,
      samplerDescriptor: RING_SAMPLER,
      inner: 1.1,
      outer: 2.4,
      layoutEntries: (first = 0, visibility = vis) => [
        { binding: first, visibility, sampler: { type: 'filtering' } },
        ...textures.map((t, i) => ({
          binding: first + 1 + i,
          visibility,
          texture: { sampleType: 'float', viewDimension: t.viewDimension },
        })),
      ],
      bindEntries: (first = 0) => [
        { binding: first, resource: sampler },
        ...textures.map((t, i) => ({ binding: first + 1 + i, resource: t.view })),
      ],
      destroy: () => textures.forEach((t) => t.texture.destroy()),
    };
  }
  const RINGS_WGSL = /* wgsl */ `//                      
const RNG_WKA: f32 = 0.5882;
const RNG_WKC: f32 = 0.1050153;
const RNG_WKG: f32 = 0.2;
const RNG_F0: f32 = 0.0993;
const RNG_FW: f32 = 0.0837;
const RNG_BA: f32 = 0.3612;
const RNG_CA: f32 = 0.4254;
const RNG_BS: f32 = 0.0;
const RNG_CS: f32 = 0.4412;
const RNG_IH: f32 = 0.1136;
const RNG_CN: f32 = 0.153508;
const RNG_PN: f32 = 3.09;
const RNG_PG: f32 = 0.1;
const RNG_MSS: f32 = 0.332975;
const RNG_MSR: f32 = 0.6694;
const RNG_TRG: f32 = 0.8794;
const RNG_AMP: f32 = 0.7587;
const RNG_HW: f32 = 0.329;
const RNG_WD: f32 = 1.0;
fn rngTint(w: f32, c: f32) -> vec3f {
  return vec3f(1.08674, 0.99624, 0.95946) +
    vec3f(-0.43032, 0.03934, 0.46357) * (w) +
    vec3f(0.95449, -0.14461, -2.88029) * (c) +
    vec3f(0.91767, -0.11392, -1.0969) * (w*w) +
    vec3f(0.23733, -0.09857, 2.35479) * (c*c) +
    vec3f(-2.25584, 0.38768, 4.49653) * (w*c) +
    vec3f(-0.67488, 0.09345, 0.76739) * (w*w*w) +
    vec3f(0.00819, 0.04326, -0.90103) * (c*c*c) +
    vec3f(-0.3137, 0.0749, -2.1397) * (w*c*c) +
    vec3f(1.54025, -0.27572, -1.76009) * (w*w*c);
}
//                                                                                     
const RNG_N: f32 = 65536.0;
const RNG_AW: vec2f = vec2f(4098.0, 32.0);
const RNG_XMIN: f32 = 6.7729e-5;
const RNG_SPAN: f32 = 1.3;

fn rngHG(g: f32, c: f32) -> f32 { let d = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (d * sqrt(d)); }
//                                                                        
fn rngWhere(r: f32, foot: f32) -> vec3f {
  let u = (r - 1.1) / RNG_SPAN; let f = max(foot, 0.0) / RNG_SPAN;
  let span = min(u + 0.5 * f, 1.0) - max(u - 0.5 * f, 0.0);
  let cov = select(select(0.0, 1.0, u >= 0.0 && u <= 1.0), clamp(span / max(f, 1e-6), 0.0, 1.0), f > 1e-6);
  let lo = clamp(u - 0.5 * f, 0.0, 1.0); let hi = clamp(u + 0.5 * f, 0.0, 1.0);
  return vec3f(0.5 * (lo + hi), clamp(log2(max((hi - lo) * RNG_N, 1.0)), 0.0, 11.0), cov);
}
var<private> rngVis: f32;   //                                                                  
fn rngUV(u: f32, l: f32) -> vec2f {
  let n = RNG_N * exp2(-l); let g = 2.0 * (RNG_N - n) + clamp(u * n - 0.5, 0.0, n - 1.0);
  let row = floor(g / 4096.0);
  let tall = vec2f(textureDimensions(ringTex0)).y;
  return vec2f(g - row * 4096.0 + 1.5, row + 0.5 + select(0.0, 32.0, rngVis > 0.0)) / vec2f(RNG_AW.x, tall);
}
fn rngGain(w: vec3f) -> vec4f {
  let l0 = floor(w.y); let dn = vec2f(0.0, 1.0 / 3.0);
  let g = mix(textureSampleLevel(ringTex1, ringSamp, rngUV(w.x, l0) + dn, 0.0), textureSampleLevel(ringTex1, ringSamp, rngUV(w.x, min(l0 + 1.0, 11.0)) + dn, 0.0), w.y - l0);
  return vec4f(g.y / max(g.x, 1e-4), g.z * 0.8, g.w / max(g.z, 1e-3), 0.0);
}
//                                                                                                 
fn rngUnit(m0: f32, m: f32, al: f32, c: f32) -> f32 {
  let q = clamp(vec2f(m0, m), vec2f(0.06), vec2f(1.0)); let lq = log(q); let x = lq.x; let y = lq.y;
  let ms = exp(-4.0682 + dot(vec3f(0.0898,-0.9247,-0.4443), vec3f(x, y, x * x)) + dot(vec3f(-0.4613,0.2620,-0.0601), vec3f(y * y, x * y, x * x * x)) + dot(vec3f(-0.0625,0.0432,0.0420), vec3f(y * y * y, x * x * y, x * y * y)));
  let P = 0.82 * RNG_CN * pow(max(3.14159265 - al, 1e-4), RNG_PN) + 0.18 * rngHG(RNG_PG, -c);
  return 0.53 * 0.25 * RNG_TRG * P * rngSlab(0.55, m0, m, false) + ms;
}
fn rngFetch(t: texture_2d<f32>, w: vec3f) -> vec4f {
  let l0 = floor(w.y);
  return mix(textureSampleLevel(t, ringSamp, rngUV(w.x, l0), 0.0), textureSampleLevel(t, ringSamp, rngUV(w.x, min(l0 + 1.0, 11.0)), 0.0), w.y - l0);
}
//                                                                                      
fn rngSolve(M: vec4f) -> vec3f {
  let m1 = clamp(M.x, RNG_XMIN, 1.0); let vmax = m1 * (1.0 - m1); let d1 = clamp(M.y, 0.0, vmax);
  let v = vmax - d1; let t0 = -log(m1) / 1.6;
  let k = saturate((v / (vmax + 1e-5) - 0.01) * 25.0);
  if (k <= 0.0) { return vec3f(1.0, t0, t0); }
  let d2 = clamp(M.z, 0.0, d1); let sd = sqrt(v);
  let s = clamp(((m1 - d1) * (1.0 - m1) - d2) / v, 2.0 * m1 - 20.0 * sd, 2.0 * m1 + 20.0 * sd);
  let h = (0.5 * s - m1) * k; let vv = v * k;
  let p = clamp(m1 + h - sqrt(h * h + vv), RNG_XMIN, max(RNG_XMIN, min(m1, m1 - vv / max(1.0 - m1, 1e-6))));
  let q = min(1.0, m1 + vv / max(m1 - p, 1e-7));
  return vec3f(saturate((q - m1) / max(q - p, 1e-7)), -log(p) / 1.6, -log(q) / 1.6);
}
//                                                                                     
fn rngDust(o: f32) -> f32 { return select(-log(1.0 - min(o, 0.999)), o * (1.0 + 0.5 * o), o < 0.01) / 8.0; }
fn rngOmE(x: f32) -> f32 { return select(1.0 - exp(-x), x * (1.0 - x * (0.5 - x / 6.0)), x < 0.05); }
fn rngSlab(t: f32, m0: f32, m: f32, lit: bool) -> f32 {
  let a = t / m; let b = t / m0;
  if (lit) { return m0 / (m + m0) * rngOmE(a + b); }
  let d = abs(a - b);
  return a * exp(-min(a, b)) * select(rngOmE(d) / max(d, 1e-3), 1.0 - 0.5 * d, d < 1e-3);
}
fn rngPack(x: f32, t: f32) -> f32 { return mix(0.15, 1.0, smoothstep(0.2, 0.5, t)) * mix(1.0, 0.3, smoothstep(132.6, 134.2, x)); }
fn rngWake(x: f32) -> f32 { return smoothstep(123.0, 126.5, x) * (1.0 - 0.9 * smoothstep(131.5, 134.0, x)) * (1.0 - smoothstep(136.7, 136.8, x)); }
fn rngGap(wk: f32, m: f32) -> f32 { return RNG_WKA * wk * max(0.0, 1.0 - RNG_WKC / m); }
fn rngT(t: f32, wk: f32, m: f32) -> f32 {
  let g = rngGap(wk, m); let tg = t * RNG_WKG;
  return g * exp(-tg / m) + (1.0 - g) * exp(-(t - g * tg) / ((1.0 - g) * m));
}

//                                                                               
fn ringTrans(r: f32, foot: f32, mu0: f32) -> f32 {
  let w = rngWhere(r, foot);
  if (w.z <= 0.0) { return 1.0; }
  let A = rngFetch(ringTex0, w); let S = rngSolve(A);
  let m = clamp(abs(mu0), 0.005, 1.0); let wk = rngWake((1.1 + w.x * RNG_SPAN) * 60.268);
  return mix(1.0, (S.x * rngT(S.y, wk, m) + (1.0 - S.x) * rngT(S.z, wk, m)) * exp(-rngDust(A.w) / m), w.z);
}

//                                                                                    
fn ringShade(r: f32, foot: f32, phi: f32, mu0: f32, mu: f32, cosPhase: f32) -> vec4f {
  let w = rngWhere(r, foot);
  if (w.z <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let A = rngFetch(ringTex0, w); let B = rngFetch(ringTex1, w);
  let lit = mu0 * mu >= 0.0;
  let m0 = clamp(abs(mu0), 0.005, 1.0); let m = clamp(abs(mu), 0.005, 1.0);
  let c = clamp(cosPhase, -1.0, 1.0); let al = 2.0 * asin(sqrt(0.5 - 0.5 * c));
  let x = (1.1 + w.x * RNG_SPAN) * 60.268;
  let S = rngSolve(A); let td = rngDust(A.w);
  let mat = B.yzw / max(B.x, 1e-4); let alb = mat.x; let col = mat.y;
  let wk = rngWake(x); let me = 2.0 * m * m0 / (m + m0);
  let T = (S.x * rngT(S.y, wk, m) + (1.0 - S.x) * rngT(S.z, wk, m)) * exp(-td / m);
  let wc = min(rngTint(clamp(alb, 0.12, 0.75), saturate(col)) * alb, vec3f(0.97));
  let fl = RNG_F0 + RNG_FW * mat.z; let dk = saturate((0.45 - alb) / 0.25);
  let sA = mix(RNG_BA, RNG_CA, dk); let sS = mix(RNG_BS, RNG_CS, dk); let sD = 0.003 + 0.002 * dk;
  let surge = (1.0 + sA * exp(-al / sD)) * (1.0 + sS / (1.0 + al / RNG_IH)) / ((1.0 + sA * exp(-0.10472 / sD)) * (1.0 + sS / (1.0 + 0.10472 / RNG_IH)));
  let P = ((1.0 - fl) * RNG_CN * pow(max(3.14159265 - al, 1e-4), RNG_PN) + fl * rngHG(RNG_PG, -c)) * surge;
  let g = rngGap(wk, me);
  let luv = saturate((sqrt(vec2f(m, m0)) - 0.1) / 0.9) * 11.0;
  let msk = RNG_MSS * mix(1.0, RNG_MSR, wk);
  var SS = 0.0; var att = 0.0; var MS = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let wt = select(1.0 - S.x, S.x, i == 0); let t = select(S.z, S.y, i == 0);
    if (wt < 1e-4) { continue; }
    let D = rngPack(x, t); let tg = t * RNG_WKG;
    let s = g * rngSlab(tg, m0, m, lit) + (1.0 - g) * rngSlab((t - g * tg) / (1.0 - g), m0, m, lit);
    let fe = select(mix(1.0, RNG_TRG, D), 1.0 + RNG_AMP * tanh(min(t / (2.0 * me), 10.0)) / (1.0 + al / (RNG_HW * min(me, 0.6) * D + 1e-5)) + 0.1 * D, lit);
    SS += wt * s * fe;
    let L = textureSampleLevel(ringTex2, ringSamp, (vec3f(saturate(sqrt(t / 8.0)) * 23.0, luv) + 0.5) / vec3f(24.0, 12.0, 12.0), 0.0);
    let cq = select(L.zw, L.xy, lit);
    MS += wt * wc * wc * (cq.x * msk) / (1.0 - cq.y * wc);
    att += wt * exp(-0.5 * t * (1.0 / m + 1.0 / m0));
  }
  let asym = 1.0 - 0.17 * wk * (1.0 - smoothstep(0.5, 1.4, al)) * mix(1.0, 0.3, smoothstep(0.25, 0.7, me)) * cos(2.0 * (phi - 1.2217));
  let cd = -c - 5e-6;
  let Pd = 0.643 * rngHG(0.995, cd) + 0.176 * rngHG(0.665, cd) + 0.181 * rngHG(0.035, cd);
  var dust = RNG_WD * Pd * 0.25 * rngSlab(td, m0, m, lit) * att;
  dust = dust / (1.0 + dust / 50.0);
  let red = vec3f(1.0, 1.0, 1.0 + 0.04 * (1.0 - smoothstep(0.0, 0.10472, al)));
  var I = (wc * red * (0.25 * P * SS) + MS) * asym;
  if (rngVis > 0.0) {
    let gn = rngGain(w);
    if (lit) { I *= gn.x; }
    else {
      //                                                                       
      let lw3 = vec3f(0.2126, 0.7152, 0.0722);
      let thin = 1.0 - smoothstep(0.15, 0.6, -log(max(A.x, 1e-4)) / 1.6);
      let fwd = mix(1.0, 0.85 + 0.15 * min(rngHG(0.45, cd), 3.0), thin);
      let hue = mix(vec3f(1.2, 0.98, 0.64), vec3f(1.12, 0.99, 0.76), thin);
      I = mix(I, hue / dot(hue, lw3) * rngUnit(m0, m, al, c) * gn.z * fwd * 0.58, gn.y);
    }
  }
  var dcol = vec3f(dust);
  if (rngVis > 0.0) {
    //                                                                
    let fw = smoothstep(0.2, 0.9, cd); dcol = mix(vec3f(dust), dust * vec3f(1.03, 0.98, 1.04), fw) * (1.0 + 0.8 * fw);
  }
  let gain = w.z * saturate(abs(mu0) / 0.004) * 0.31830989;
  return vec4f((I + dcol) * gain, mix(1.0, T, w.z));
}
`;
  const MIR = (() => {
    const K = {
      f0: 0.0993,
      fw: 0.0837,
      hw: 0.329,
      amp: 0.7587,
      msS: 1.3319,
      msR: 0.6694,
      wkA: 0.5882,
      trG: 0.8794,
      ca: 0.4254,
      cs: 0.4412,
      ba: 0.3612,
      bs: 0,
      ih: 0.1136,
      n: 3.09,
      cn: 0.153508,
      g: 0.1,
      wkG: 0.2,
      wkH: 0.15,
      wd: 1,
      msScaleInv: 0.25,
      cp: [
        [1.08674, -0.43032, 0.95449, 0.91767, 0.23733, -2.25584, -0.67488, 0.00819, -0.3137, 1.54025],
        [0.99624, 0.03934, -0.14461, -0.11392, -0.09857, 0.38768, 0.09345, 0.04326, 0.0749, -0.27572],
        [0.95946, 0.46357, -2.88029, -1.0969, 2.35479, 4.49653, 0.76739, -0.90103, -2.1397, -1.76009],
      ],
    };
    //
    function makeShader(K, S) {
      const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
        mix = (a, b, t) => a + (b - a) * t;
      const ss = (a, b, x) => {
        const t = cl((x - a) / (b - a));
        return t * t * (3 - 2 * t);
      };
      const hg = (g, c) => {
        const d = 1 + g * g - 2 * g * c;
        return (1 - g * g) / (d * Math.sqrt(d));
      };
      const N = 65536,
        SPAN = 1.3;
      function solve2(m1, d1, d2) {
        m1 = cl(m1, 6.7729e-5, 1);
        const vmax = m1 * (1 - m1);
        d1 = cl(d1, 0, vmax);
        const v = vmax - d1,
          t0 = -Math.log(m1) / 1.6;
        const k = cl((v / (vmax + 1e-5) - 0.01) * 25);
        if (k <= 0) return [1, t0, t0];
        d2 = cl(d2, 0, d1);
        const sd = Math.sqrt(v);
        const s = cl(((m1 - d1) * (1 - m1) - d2) / v, 2 * m1 - 20 * sd, 2 * m1 + 20 * sd);
        const h = (0.5 * s - m1) * k,
          vv = v * k;
        const p = cl(
          m1 + h - Math.sqrt(h * h + vv),
          6.7729e-5,
          Math.max(6.7729e-5, Math.min(m1, m1 - vv / Math.max(1 - m1, 1e-6))),
        );
        const q = Math.min(1, m1 + vv / Math.max(m1 - p, 1e-7));
        return [cl((q - m1) / Math.max(q - p, 1e-7)), -Math.log(p) / 1.6, -Math.log(q) / 1.6];
      }
      const slab = (t, m0, m, lit) => {
        if (lit) return (m0 / (m + m0)) * (1 - Math.exp(-t / m - t / m0));
        const a = t / m,
          b = t / m0,
          d = Math.abs(a - b);
        return a * Math.exp(-Math.min(a, b)) * (d < 1e-3 ? 1 - 0.5 * d : (1 - Math.exp(-d)) / d);
      };
      const packing = (x, t) => mix(0.15, 1, ss(0.2, 0.5, t)) * mix(1, 0.3, ss(132.6, 134.2, x));
      const wakeF = (x) => ss(123, 126.5, x) * (1 - 0.9 * ss(131.5, 134, x)) * (1 - ss(136.7, 136.8, x));
      const gapF = (wk, m) => K.wkA * wk * Math.max(0, 1 - ((1 / K.wkA - 1) * K.wkH) / m);
      const trans = (t, wk, m) => {
        const g = gapF(wk, m),
          tg = t * K.wkG;
        return g * Math.exp(-tg / m) + (1 - g) * Math.exp(-(t - g * tg) / (1 - g) / m);
      };
      function where(r, foot) {
        const u = (r - 1.1) / SPAN,
          f = Math.max(foot, 0) / SPAN;
        const cov = f > 1e-6 ? cl((Math.min(u + f / 2, 1) - Math.max(u - f / 2, 0)) / f) : u >= 0 && u <= 1 ? 1 : 0;
        const lo = cl(u - f / 2),
          hi = cl(u + f / 2);
        const lod = cl(Math.log2(Math.max((hi - lo) * N, 1)), 0, 11);
        return { u: (lo + hi) / 2, lod, cov };
      }
      function fetch(T, w) {
        const l0 = Math.floor(w.lod),
          fr = w.lod - l0,
          l1 = Math.min(l0 + 1, 11);
        const a = S.tex(T, w.u, l0),
          b = S.tex(T, w.u, l1);
        return a.map((v, i) => mix(v, b[i], fr));
      }
      function ringTrans(r, foot, mu0) {
        const w = where(r, foot);
        if (w.cov <= 0) return 1;
        const A = fetch(0, w),
          [a, t1, t2] = solve2(A[0], A[1], A[2]),
          m = cl(Math.abs(mu0), 0.005, 1),
          wk = wakeF((1.1 + w.u * SPAN) * 60.268);
        return mix(
          1,
          (a * trans(t1, wk, m) + (1 - a) * trans(t2, wk, m)) * Math.pow(1 - Math.min(A[3], 0.999), 1 / (8 * m)),
          w.cov,
        );
      }
      function shade(r, foot, phi, mu0, mu, cosPhase, dbg) {
        const w = where(r, foot);
        if (w.cov <= 0) return [0, 0, 0, 1];
        const A = fetch(0, w),
          B = fetch(1, w);
        const lit = mu0 * mu >= 0,
          m0 = cl(Math.abs(mu0), 0.005, 1),
          m = cl(Math.abs(mu), 0.005, 1);
        const c = cl(cosPhase, -1, 1),
          al = 2 * Math.asin(Math.sqrt(0.5 - 0.5 * c));
        const x = (1.1 + w.u * SPAN) * 60.268,
          [a, t1, t2] = solve2(A[0], A[1], A[2]),
          td = -Math.log(1 - Math.min(A[3], 0.999)) / 8;
        const iw = 1 / Math.max(B[0], 1e-4),
          alb = B[1] * iw,
          col = B[2] * iw,
          fk = B[3] * iw;
        const wk = wakeF(x),
          me = (2 * m * m0) / (m + m0);
        const T = (a * trans(t1, wk, m) + (1 - a) * trans(t2, wk, m)) * Math.exp(-td / m);
        //
        const w_ = cl(alb, 0.12, 0.75),
          c_ = cl(col),
          fe6 = [1, w_, c_, w_ * w_, c_ * c_, w_ * c_, w_ * w_ * w_, c_ * c_ * c_, w_ * c_ * c_, w_ * w_ * c_];
        const ratio = K.cp.map((cf) => cf.reduce((s, v, i) => s + v * fe6[i], 0));
        const wc = ratio.map((v) => Math.min(v * alb, 0.97));
        //
        const f = K.f0 + K.fw * fk,
          dk = cl((0.45 - alb) / 0.25);
        const sA = mix(K.ba, K.ca, dk),
          sS = mix(K.bs, K.cs, dk),
          sD = 0.003 + 0.002 * dk;
        const gi = (z) => (1 + sA * Math.exp(-z / sD)) * (1 + sS / (1 + z / K.ih));
        const surge = gi(al) / gi(0.10472);
        const P = ((1 - f) * K.cn * Math.pow(Math.max(Math.PI - al, 0), K.n) + f * hg(K.g, -c)) * surge;
        const g = gapF(wk, me);
        let SS = 0,
          att = 0,
          mono = 0;
        const MS = [0, 0, 0];
        for (const [wt, t] of [
          [a, t1],
          [1 - a, t2],
        ]) {
          if (wt < 1e-4) continue;
          const D = packing(x, t),
            tg = t * K.wkG;
          const s = g * slab(tg, m0, m, lit) + (1 - g) * slab((t - g * tg) / (1 - g), m0, m, lit);
          const fe = lit
            ? 1 +
              (K.amp * Math.tanh(Math.min(t / (2 * me), 10))) / (1 + al / (K.hw * Math.min(me, 0.6) * D + 1e-5)) +
              0.1 * D
            : mix(1, K.trG, D);
          SS += wt * s * fe;
          const L = S.lut(t, m0, m),
            cc = (lit ? L[0] : L[2]) * K.msS * mix(1, K.msR, wk) * K.msScaleInv,
            qq = lit ? L[1] : L[3];
          for (let i = 0; i < 3; i++) MS[i] += (wt * wc[i] * wc[i] * cc) / (1 - qq * wc[i]);
          mono += (wt * alb * alb * cc) / (1 - qq * alb);
          att += wt * Math.exp(-0.5 * t * (1 / m + 1 / m0));
        }
        //
        const asym =
          1 - 0.17 * wk * (1 - ss(0.5, 1.4, al)) * mix(1, 0.3, ss(0.25, 0.7, me)) * Math.cos(2 * (phi - 1.2217));
        //
        const cd = -c - 5e-6;
        const Pd = 0.643 * hg(0.995, cd) + 0.176 * hg(0.665, cd) + 0.181 * hg(0.035, cd);
        let dust = td > 0 ? ((K.wd * Pd) / 4) * slab(td, m0, m, lit) * att : 0;
        dust = dust / (1 + dust / 50);
        const red = 0.04 * (1 - ss(0, 0.10472, al)); //
        const sun = cl(Math.abs(mu0) / 0.004);
        const out = [0, 0, 0, mix(1, T, w.cov)];
        const gain = (w.cov * sun) / Math.PI;
        for (let i = 0; i < 3; i++) {
          const I = (((wc[i] * P) / 4) * SS * (i === 2 ? 1 + red : 1) + MS[i]) * asym;
          out[i] = (I + dust) * gain;
        }
        if (dbg) {
          dbg.SS = ((alb * P) / 4) * SS * asym;
          mono *= asym;
          dbg.MS = mono;
          dbg.dust = dust;
          dbg.I = dbg.SS + mono + dust;
        }
        return out;
      }
      const ringShade = (r, foot, phi, mu0, mu, c) => shade(r, foot, phi, mu0, mu, c);
      return { ringShade, ringTrans, shade };
    }
    function samplers(d, at) {
      const HALF = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) HALF[i] = ringFromHalf(i);
      const tex = [at.tex0, at.tex1].map((t) => Float32Array.from(t, (h) => HALF[h])),
        lutD = Float32Array.from(d.lutHalf, (h) => HALF[h]);
      const cl = (x) => Math.min(1, Math.max(0, x));
      return {
        tex(T, u, l) {
          const n = 65536 >> l,
            off = 131072 - (131072 >> l),
            x = Math.min(n - 1, Math.max(0, u * n - 0.5)),
            g = off + x,
            row = Math.floor(g / 4096);
          const cx = g - row * 4096 + 1,
            i = Math.floor(cx),
            f = cx - i,
            o = 4 * (row * 4098 + i),
            D = tex[T];
          return [0, 1, 2, 3].map((c) => D[o + c] * (1 - f) + D[o + 4 + c] * f);
        },
        lut(t, m0, m) {
          const x = cl(Math.sqrt(t / 8)) * 23,
            y = cl((Math.sqrt(m) - 0.1) / 0.9) * 11,
            z = cl((Math.sqrt(m0) - 0.1) / 0.9) * 11;
          const X = Math.min(22, x | 0),
            Y = Math.min(10, y | 0),
            Z = Math.min(10, z | 0),
            o = [0, 0, 0, 0];
          for (let i = 0; i < 8; i++) {
            const a = i & 1,
              b = (i >> 1) & 1,
              e = i >> 2,
              w = (a ? x - X : 1 + X - x) * (b ? y - Y : 1 + Y - y) * (e ? z - Z : 1 + Z - z),
              p = 4 * (((Z + e) * 12 + Y + b) * 24 + X + a);
            for (let c = 0; c < 4; c++) o[c] += w * lutD[p + c];
          }
          return o;
        },
      };
    }
    async function loadMirror(bytes) {
      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const d = await decodeRings(ab);
      return { profile: d, ...makeShader(K, samplers(d, buildRingAtlas(d))) };
    }
    return (d) => makeShader(K, samplers(d.decoded, d.atlas));
  })();
  return { loadRings, RINGS_WGSL, MIR };
})();
const RINGS_WGSL = RINGMOD.RINGS_WGSL;
async function loadRings(device, url, detail, shape) {
  const r = await RINGMOD.loadRings(device, url, detail, shape);
  let mir = null;
  return {
    textures: r.textures.map((t) => t.texture),
    types: ['texture_2d<f32>', 'texture_2d<f32>', 'texture_3d<f32>'],
    cpu: () => mir || (mir = RINGMOD.MIR(r)),
  };
}

const { WEATHER_WGSL, loadWeather, wxLayout } = (() => {
  //
  const WEATHER_WGSL = `struct Wx { alb: vec3f, h: f32, op: f32, act: f32, haze: f32 };
struct WxU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(1) @binding(0) var<uniform> wxU: WxU;
@group(1) @binding(1) var<storage, read> wxEv: array<vec4f>;   //                 
@group(1) @binding(2) var<storage, read> wxBin: array<u32>;
@group(1) @binding(3) var<storage, read> wxSpr: array<vec4f>;  //                               
@group(1) @binding(4) var wxA: texture_2d<f32>;   //                   
@group(1) @binding(5) var wxB: texture_2d<f32>;   //               
@group(1) @binding(6) var wxC: texture_2d<f32>;   //                   
@group(1) @binding(7) var wxT: texture_2d_array<f32>; //             
@group(1) @binding(8) var wxG: texture_2d_array<f32>; //                     
@group(1) @binding(9) var wxK: texture_2d<f32>;   //                
@group(1) @binding(10) var wxS: sampler;          //      
@group(1) @binding(11) var wxR: sampler;          //       
@group(1) @binding(12) var wxN: texture_2d<f32>;  //           
@group(1) @binding(13) var wxSr: sampler;           //            
@group(1) @binding(14) var wxSt: texture_2d_array<f32>; //                                     
@group(1) @binding(15) var wxSf: texture_2d_array<f32>; //                          

const wx_R = 58000.0;
const wx_TAU = 6.2831853;
const wx_PI = 3.14159265;
const wx_CIRC = 364424.75;
const wx_ROWS = 256u;

fn wxSat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn wxSs(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn wxSq(x: f32) -> f32 { return x * x; }
fn wxG1(x: f32) -> f32 { return exp(-x * x); }
fn wxTanh(x: f32) -> f32 { return tanh(clamp(x, -8.0, 8.0)); }

//                                                              
fn wxNz(p: vec2f, lod: f32) -> vec4f { return (textureSampleLevel(wxN, wxR, p, lod) * 2.0 - 1.0) * 3.2; }
fn wxTl(p: vec2f, l: i32, lod: f32) -> vec4f { return (textureSampleLevel(wxT, wxR, p, l, lod) * 2.0 - 1.0) * 3.2; }
fn wxLod(km: f32, tileKm: vec2f) -> f32 { return max(log2(max(km * 1024.0 / (0.5 * (tileKm.x * 0.6 + tileKm.y * 1.4)), 1e-3)), 0.0); }

fn wxClim(y: f32, row: f32) -> vec4f { return textureSampleLevel(wxK, wxS, vec2f(clamp(y / (wx_PI * wx_R) + 0.5, 0.0, 1.0), (row + 0.5) / 4.0), 0.0); }


//                                        
fn wxCub(uv: vec2f) -> vec4f {
  let dim = vec2f(textureDimensions(wxA)); let p = uv * dim;
  let c = floor(p - 0.5) + 0.5; let f = p - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t12 = (c + w2 / w12) / dim; let t0 = (c - 1.0) / dim; let t3 = (c + 2.0) / dim;
  var r = textureSampleLevel(wxA, wxS, vec2f(t12.x, t0.y), 0.0) * (w12.x * w0.y);
  r += textureSampleLevel(wxA, wxS, vec2f(t0.x, t12.y), 0.0) * (w0.x * w12.y);
  r += textureSampleLevel(wxA, wxS, t12, 0.0) * (w12.x * w12.y);
  r += textureSampleLevel(wxA, wxS, vec2f(t3.x, t12.y), 0.0) * (w3.x * w12.y);
  r += textureSampleLevel(wxA, wxS, vec2f(t12.x, t3.y), 0.0) * (w12.x * w3.y);
  return r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
}


//              
//                                              
//                          
//                                     
//                              
//                      
var<private> wxAccC: vec4f;
var<private> wxAccX: vec4f; //                  
var<private> wxAccF: vec2f;
var<private> wxSolid: f32;
var<private> wxRev: f32;
var<private> wxDef: vec2f;

fn wxEval(e: u32, lon: f32, y: f32, off: vec2f, km: f32) -> vec2f {
  let b = e * 5u;
  let E0 = wxEv[b]; let E1 = wxEv[b + 1u];
  var dl = lon - E0.x; dl -= round(dl);
  let dp = vec2f(dl * E0.z, y - E0.y) + off;
  var q = vec2f(dp.x * E1.z + dp.y * E1.w, -dp.x * E1.w + dp.y * E1.z);
  if (abs(q.y) >= abs(E1.y)) { return vec2f(0.0); }
  let E4 = wxEv[b + 4u];
  q.x -= E4.x * q.y;
  let l = q / E1.xy;
  let ml = max(abs(l.x), abs(l.y));
  if (ml >= 1.0) { return vec2f(0.0); }
  let E2 = wxEv[b + 2u]; let E3 = wxEv[b + 3u];
  let kind = u32(E0.w) >> 4u;
  let hx = abs(E1.x); let hy = abs(E1.y);
  let amp = E3.x; let sd = E4.y;
  var d = vec2f(0.0); var fl = vec2f(0.0);
  switch kind {
    case 0u: {
      let S = wxSpr[u32(E3.w)];
      let uv = S.xy + (l * 0.5 + 0.5) * S.zw;
      let tk = 2.0 * hy / (S.w * f32(textureDimensions(wxA).y));
      let lod = clamp(log2(km / tk), 0.0, 5.0);
      var A: vec4f;
      let lodA = select(lod, min(lod - E4.w, 3.0), E4.w < 0.0);
      if (km < tk * 0.8 && E4.w >= 0.0) { A = wxCub(uv); } else { A = textureSampleLevel(wxA, wxS, uv, lodA); }
      A = vec4f((A.xy - 128.0 / 255.0) * 5.0, A.zw * 2.0) * E2 * amp;
      let B = textureSampleLevel(wxB, wxS, uv, clamp(lod - 1.0, 0.0, 4.0));
      let C = textureSampleLevel(wxC, wxS, uv, clamp(lod - 1.0, 0.0, 4.0));
      let cw = textureSampleLevel(wxC, wxS, uv, clamp(max(lod - 1.0, min(log2(12.5 / tk), 2.5)), 0.0, 4.0)).z;
      d = B.xy * E3.y; fl = B.zw;
      let iso = C.y * min(amp, 1.0);
      wxSolid = max(wxSolid, max(E4.w, 0.0) * iso);
      wxAccC += A; wxRev += min(C.w * E4.z, 1.5);
      wxAccX = vec4f(wxAccX.x + C.x * 1.2 * amp * E3.z, max(wxAccX.y, iso), wxAccX.z, wxAccX.w + cw * 1.8 * E2.z * amp);
    }
    case 1u: { //            
      let env = wxG1(l.x * 1.7) * wxG1(l.y * 1.9) * wxSs(1.0, 0.7, ml);
      let ph = (l.x + E2.y * l.y * l.y + E2.z * l.y) * E2.x + 0.6 * l.x * l.x * E2.w;
      let vis = wxSs(2.5, 6.0, 2.0 * hx / E2.x / km);
      var w = sin(wx_TAU * ph); w = select(w * 0.6, w, w > 0.0);
      wxAccC.x += amp * 0.15 * w * env * vis;
    }
    case 2u: { //         
      let env = wxSs(1.0, 0.55, abs(l.x)) * wxG1(l.y * 1.6) * wxSs(1.0, 0.8, abs(l.y));
      let nz = wxNz(vec2f(l.x * 0.6 + sd, l.y * 0.3), 0.0);
      let ay = abs(l.y + 0.02 * nz.x);
      let ph = l.x * E2.x * 0.7 + pow(ay, 1.25) * E2.y * 0.8 + 0.5 * nz.y;
      let fr = fract(ph);
      let vr = clamp(0.6 + 0.3 * nz.w, 0.2, 1.2);
      let vis = wxSs(3.0, 8.0, hx / E2.x / km);
      let saw = wxSs(0.0, 0.2, fr) * (1.0 - fr) * (1.0 - fr);
      d = vec2f(-E3.y / E2.x * env * (1.2 * wxG1(l.y * 2.2) - 0.35 * vr * sin(wx_TAU * ph)), E3.y * 0.08 * env * sin(wx_TAU * ph) * sign(l.y));
      wxAccC.x += 0.6 * amp * env * vr * vis * (0.8 * saw - 0.27) * wxSs(-0.6, 0.8, nz.z);
      wxAccC.y += 0.6 * amp * env * vr * vis * (0.28 - saw) * 0.5 * wxSs(-0.6, 0.8, nz.z);
      wxAccX.x += 0.2 * env;
    }
    case 3u: { //           
      let env = wxSs(1.0, 0.4, abs(l.x)) * wxG1(l.y * 1.8) * wxSs(1.0, 0.8, abs(l.y));
      let sz = vec2f(E2.x * 300.0, E2.x * 40.0);
      let n = wxTl(vec2f(l.x * hx, l.y * hy) / sz + sd, 1, wxLod(km, sz)).x;
      wxAccC.x += amp * env * n * 0.2; wxAccC.y -= amp * env * n * 0.14;
    }
    case 4u: { //                            
      let nz = wxNz(l * 0.25 + sd, 1.0);
      let env = wxSs(1.0, 0.2, length(l) + 0.12 * nz.x) * wxSs(1.0, 0.85, ml);
      let sz = vec2f(E2.x * 70.0, E2.x * 45.0);
      let g = wxTl(vec2f(l.x * hx, l.y * hy) / sz + sd * 3.0, 2, wxLod(km, sz));
      let c = max(g.x + 0.5 * g.y - 0.6 - 0.4 * g.z, 0.0) * env * amp;
      wxAccC.z += c * 0.2; wxAccC.x += 0.12 * env * amp; wxAccX.x += 0.3 * env;
    }
    case 5u: { //                              
      let r2 = dot(l, l); let k = E2.x * E2.x / max(r2, E2.x * E2.x) * wxSs(1.0, 0.25, r2) * E3.y;
      wxDef += vec2f(l.x * E1.x, -l.y * E1.y) * k * vec2f(-0.2, 1.0);
    }
    case 6u: { //          
      let env = wxG1(l.x * 1.6) * wxG1(l.y * 1.7) * wxSs(1.0, 0.7, ml);
      let n = wxNz(vec2f(l.x * hx, l.y * hy + E2.y * l.x * hx) / vec2f(E2.x * 5.0, E2.x * 0.9) + sd, 0.0).x;
      wxAccX.z += amp * env * wxSat(0.45 + 0.4 * n);
    }
    case 7u: { //                                                                 
      let R = E2.x; let p = l * vec2f(hx, hy); let L = R * E2.y;
      if (p.x > R * 3.0 || p.x < -L - R * 2.0) { break; }
      let dn = max(-p.x, 0.0); let down = dn / L;
      let sz = vec2f(R * 14.0, R * 8.0);
      let lod = wxLod(km, sz);
      let g = wxTl(p / sz + sd, 0, lod);
      let g2 = wxTl(p / (sz * 0.6) + sd * 1.7, 2, lod + 0.7);
      let pyy = p.y - E2.z * dn + 0.18 * R * g.x * (1.0 + down);
      let wid = R * (0.8 + E2.w * sqrt(down));
      let fwd = max(p.x, 0.0) / (R * 1.2);
      let env = exp(-wxSq(pyy / wid) - fwd * fwd) * wxSs(1.0, 0.0, down + 0.1 * g.w) * wxSs(1.0, 0.8, ml);
      let brk = 0.5 * g.y + 0.5 * g.z + 0.6 * g2.x + 0.4 * g2.y;
      let anv = max(env * 1.3 - 0.25 + 0.4 * (g.x * 0.6 + brk) * wxSs(0.02, 0.4, env), 0.0) * (1.0 - 0.5 * wxSat(down));
      let lo = wxTl(p / sz + sd, 0, max(lod, 5.8)); let sy2 = p.y - E2.z * dn;
      let rh = max(R * 0.8, km * 1.5);
      let head = exp(-wxSq((sy2 - 0.8 * R * lo.x * (0.6 + down)) / (rh * (1.0 + E2.w * sqrt(down)))) - wxSq(max(p.x, 0.0) / (rh * 1.9))) * pow(wxSs(0.65, 0.0, down - 0.12 * lo.w), 1.0) * wxSs(1.0, 0.8, ml);
      wxAccC.z = max(wxAccC.z, amp * (anv * 1.15 + 0.25 * head)) + 0.15 * amp * anv; wxAccC.x += amp * 0.25 * env; wxAccC.y -= amp * 0.5 * env;
      wxAccX.x += 0.3 * env;
      let hv = clamp(amp, 0.8, 1.15) * 1.7 * head * clamp(0.95 + 0.35 * wxTl(p / sz + sd, 1, max(lod, 5.5)).x, 0.55, 1.2);
      wxAccX.w = max(wxAccX.w, hv) + 0.2 * min(wxAccX.w, hv);
    }
    case 8u: { //         
      let t = l.x * 0.5 + 0.5;
      let yc = E2.x * (1.0 - t) * (1.0 - t) - E2.x * 0.3 + E2.y * sin(wx_PI * t);
      let wd = E2.z * (0.15 + 0.85 * max(sin(wx_PI * pow(t, 0.55)), 0.0));
      let qq = (l.y - yc) / wd * E2.w;
      if (qq > 1.6 || qq < -1.6) { break; }
      let m = wxSs(1.0, 0.85, ml);
      let sz = vec2f(hx * 1.5, hy * 2.5);
      let fr = wxTl(vec2f(l.x * hx, (l.y - yc) * hy) / sz + sd, 0, wxLod(km, sz));
      let body = select(exp(-wxSq(qq * 1.3)), exp(-wxSq(qq * 1.8)), qq > 0.0) * wxSs(1.6, 1.1, abs(qq));
      let life = wxSs(0.0, 0.12, t) * pow(1.0 - t, 1.1);
      let v = amp * m * body * life * clamp(0.8 + 0.3 * fr.x + 0.2 * fr.y, 0.0, 1.4);
      wxAccC.x += v; wxAccC.y -= v * E3.w; wxAccC.w += max(-v, 0.0) * E4.z;
      d.y = -E3.y * wd * 0.6 * exp(-wxSq(qq * 1.5)) * life * m;
    }
    case 9u: { //     
      let p = l * vec2f(hx, hy); let reach = select(E2.w, E2.z, p.x < 0.0);
      let t = max(abs(p.x) - E2.x * 0.6, 0.0) / reach;
      if (t > 1.0) { break; }
      let o = sign(p.x) * E4.w * wxSs(0.0, 0.4, t) * E2.y * 0.5;
      let wd = E2.y * mix(1.5, 0.45, sqrt(t));
      let env = wxG1((p.y - o) / wd) * pow(1.0 - t, 1.5) * wxSs(1.0, 0.8, ml);
      if (env < 0.003) { break; }
      let n = wxNz(vec2f(p.x / (E2.x * 12.0), (p.y - o) / max(240.0, E2.y * 1.1)) + sd, 0.0).y;
      let v = env * clamp(0.65 + 0.4 * n, 0.0, 1.6);
      wxAccC.x += E3.w * v; wxAccC.y += E4.z * v; wxAccX.x += E3.z * 0.3 * env; wxRev += 0.5 * E3.z * v;
    }
    default: {}
  }
  var o = d * E1.xy; o.x += E4.x * o.y;
  var f2 = fl * E1.xy; f2.x += E4.x * f2.y;
  wxAccF += vec2f(f2.x * E1.z - f2.y * E1.w, f2.x * E1.w + f2.y * E1.z);
  return vec2f(o.x * E1.z - o.y * E1.w, o.x * E1.w + o.y * E1.z);
}

fn wxBinAt(lon: f32, y: f32) -> vec2u {
  let r = min(u32(clamp(y / (wx_PI * wx_R) + 0.5, 0.0, 0.99999) * f32(wx_ROWS)), wx_ROWS - 1u);
  let base = wxBin[r * 2u]; let n = wxBin[r * 2u + 1u];
  let c = min(u32(fract(lon) * f32(n)), n - 1u);
  return vec2u(wxBin[base + c], min(wxBin[base + c + 1u], wxBin[base + c] + 160u));
}

struct WxSlab { x: f32, k: f32, o: vec2f };
fn wxSlab(i: f32, lon: f32) -> WxSlab {
  let yc = i * 8000.0; var s: WxSlab;
  s.k = max(cos(clamp(yc / wx_R, -1.5, 1.5)), 0.15) * wx_CIRC;
  s.x = fract(lon) * s.k;
  s.o = fract(vec2f(i * 0.6180339 + wxU.d.x, i * 0.7548776 + wxU.d.y));
  return s;
}
fn wxSmp(s: WxSlab, y: f32, off: vec2f, sz: vec2f, l: i32, km: f32, sh: vec2f) -> vec4f {
  let n = max(round(s.k / sz.x), 1.0);
  return wxTl(vec2f((s.x + off.x) / s.k * n, (y + off.y) / sz.y) + s.o + sh, l, wxLod(km, sz));
}


fn wxStS(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(wxSt, wxSr, uv, l, lod); }
fn wxStC(uv: vec2f, l: i32) -> vec4f {
  let dim = vec2f(textureDimensions(wxSt)); let p = uv * dim;
  let c = floor(p - 0.5) + 0.5; let f = p - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t12 = (c + w2 / w12) / dim; let t0 = (c - 1.0) / dim; let t3 = (c + 2.0) / dim;
  var r = wxStS(vec2f(t12.x, t0.y), l, 0.0) * (w12.x * w0.y);
  r += wxStS(vec2f(t0.x, t12.y), l, 0.0) * (w0.x * w12.y);
  r += wxStS(t12, l, 0.0) * (w12.x * w12.y);
  r += wxStS(vec2f(t3.x, t12.y), l, 0.0) * (w3.x * w12.y);
  r += wxStS(vec2f(t12.x, t3.y), l, 0.0) * (w12.x * w3.y);
  return r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
}
fn wxHash(a: f32, b: f32) -> f32 {
  var x = u32(a) * 747796405u + bitcast<u32>(i32(b * 64.0)) * 2891336453u + 1u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; x = (x >> 22u) ^ x;
  return f32(x >> 8u) / 16777216.0;
}
struct WxStr { t: vec4f, fl: vec2f, soft: f32, cyc: f32 };

//                                   
fn wxSeg(i: u32, seg: f32, u: f32, v: f32, lodr: f32, loadFlow: bool) -> WxStr {
  let b = (u32(wxU.b.w) + i * 3u); let B1 = wxSpr[b + 1u]; let B2 = wxSpr[b + 2u];
  let h1 = wxHash(seg, B1.z); let h2 = wxHash(seg + 1000.0, B1.z); let h3 = wxHash(seg + 2000.0, B1.z);
  var l = i32(B2.z); let cyc = select(0.0, 1.0, B1.w == 1.0);
  if (cyc > 0.5 && h3 < 0.4) { l = 2 - l; }
  let h4 = wxHash(seg + 3000.0, B1.z);
  let flip = B1.y > 0.5;
  var sx = 1.0; var sy = B1.x;
  if (flip) { sx = -1.0; sy = -sy; }
  let uv = vec2f(u * sx + h1, 0.5 + (v - 0.5) * sy * (0.9 + 0.15 * h4) + (h2 - 0.5) * 0.08);
  var r: vec4f;
  if (lodr < -0.3) { r = wxStC(uv, l); } else { r = wxStS(uv, l, max(lodr, 0.0)); }
  var o: WxStr;
  o.t = vec4f((r.xy * 2.0 - 1.0) * 3.2, max(r.z, 0.0) * 2.0, (r.w * 2.0 - 1.0) * 3.2);
  o.t *= vec4f(B2.xx, B2.y, 1.0);
  o.cyc = cyc;
  if (loadFlow || cyc > 0.5) { let F = textureSampleLevel(wxSf, wxSr, uv, l, max(lodr - 2.0, 1.2));
    o.fl = (F.xy * 2.0 - 1.0) * 3.0 * 150.0 * vec2f(sx, sy); o.soft = F.z * B2.y; }
  return o;
}
fn wxMixS(a: WxStr, c: WxStr, t: f32) -> WxStr {
  let nrm = 1.0 / sqrt(wxSq(1.0 - t) + wxSq(t)); var o: WxStr;
  o.t = mix(a.t, c.t, t) * vec4f(nrm, nrm, 1.0, nrm); o.fl = mix(a.fl, c.fl, t); o.soft = mix(a.soft, c.soft, t); o.cyc = mix(a.cyc, c.cyc, t); return o;
}
fn wxBand(i: u32, lon: f32, y: f32, km: f32, jit: f32) -> WxStr {
  let B0 = wxSpr[u32(wxU.b.w) + i * 3u]; let B1 = wxSpr[u32(wxU.b.w) + i * 3u + 1u];
  let v = clamp(0.1 + 0.8 * (y - B0.x) / B0.y, 0.01, 0.99);
  let u = lon * B0.z;
  let lod = log2(km * 614.4 / B0.y);
  let s = lon * B0.w + fract(B1.z) + (jit + (v - 0.5)) * select(-0.5, 0.5, B1.w == 1.0) * B1.x; let si = floor(s); let f = s - si;
  let bw = 0.16; let edge = min(f, 1.0 - f);
  var a = wxSeg(i, (si + B0.w) % B0.w, u, v, lod, km < 20.0);
  if (edge < bw) { let left = f < 0.5; let o = si + select(1.0, -1.0, left);
    let c = wxSeg(i, (o + 2.0 * B0.w) % B0.w, u, v, lod, km < 20.0);
    // interleave along the brighter filaments so the join keeps its structure
    let dd = select((a.t.x - c.t.x), (c.t.x - a.t.x), left); let x = select(edge, -edge, left) / bw;
    let t = wxSs(-1.0, 1.0, x * 1.6 + 0.3 * clamp(dd, -2.0, 2.0) * (1.0 - x * x));
    if (left) { a = wxMixS(a, c, t); } else { a = wxMixS(c, a, t); } }
  return a;
}
fn wxStrips(lon: f32, y: f32, km: f32, jit: f32, jy: f32) -> WxStr {
  let N = f32(textureDimensions(wxK).x);
  let k = i32(clamp((y / (wx_PI * wx_R) + 0.5) * N, 0.0, N - 1.0));
  let i = u32(textureLoad(wxK, vec2i(k, 2), 0).x);
  let base = u32(wxU.b.w); let nb = u32(wxU.d.z);
  let B0 = wxSpr[base + i * 3u];
  var a = wxBand(i, lon, y, km, jit);
  let bw = 150.0;
  let yy = y + clamp(jy, -1.0, 1.0) * 260.0;
  let d0 = yy - B0.x; let d1 = B0.x + B0.y - yy;
  let d = min(d0, d1);
  if (d < bw) { let j = select(i32(i) + 1, i32(i) - 1, d0 < d1);
    if (j >= 0 && j < i32(nb)) { let c = wxBand(u32(j), lon, y, km, jit); a = wxMixS(a, c, wxSs(bw, -bw, d)); } }
  return a;
}

struct WxDet { t: vec4f, deep: f32, gran: f32, fib: f32, sub: vec2f };
//                                                                                              
fn wxDist(s: WxSlab, y: f32, off: vec2f, km: f32) -> vec2f {
  let tk = 4.2; let rowsKm = 340.0 * tk; let n = max(round(s.k / (2048.0 * tk * 1.2)), 1.0);
  let lod = max(log2(km / tk), 0.0);
  let q = (y + off.y) / rowsKm; let u = (s.x + off.x) / s.k * n;
  var acc = vec2f(0.0); var nrm = 0.0;
  for (var ph = 0; ph < 2; ph++) {
    let qq = q + 0.5 * f32(ph); let f = fract(qq);
    let hsh = wxHash(floor(qq) + 512.0 + 1024.0 * f32(ph), 9.0);
    let wgt = wxSs(0.1, 0.9, 1.0 - abs(2.0 * f - 1.0));
    if (wgt > 0.0) { let a = wxStS(vec2f(u + fract(hsh * 5.17 + s.o.y), 0.2 + 0.15 * hsh + f * 0.44), 2, lod);
      acc += wgt * (a.xy * 2.0 - 1.0) * 3.2; nrm += wgt * wgt; }
  }
  return acc / sqrt(max(nrm, 1e-3));
}
//                                                                                                                
fn wxFine(s: WxSlab, y: f32, off: vec2f, km: f32, sc: f32) -> vec2f {
  let tk = 2.8 * sc; let rowsKm = 300.0 * tk; let n = max(round(s.k / (2048.0 * tk * 1.5)), 1.0);
  let lod = max(log2(km / tk), 0.0);
  let q = (y + off.y) / rowsKm; let u = (s.x + off.x) / s.k * n;
  var acc = vec2f(0.0);
  for (var ph = 0; ph < 2; ph++) {
    let qq = q + 0.5 * f32(ph); let row = floor(qq); let f = qq - row;
    let hsh = wxHash(row + 512.0 + 1024.0 * f32(ph), 3.0 + sc);
    let uv = vec2f(u + fract(hsh * 7.31 + s.o.x), 0.25 + 0.1 * hsh + f * 0.39);
    let a = wxStS(uv, 0, lod); let b = wxStS(uv, 0, lod + 3.0);
    let wgt = 1.0 - abs(2.0 * f - 1.0);
    acc += wgt * vec2f((a.x - b.x) * 6.4 * 2.2, a.z * 2.0);
  }
  return acc;
}
//                                                                     
fn wxSub(s: WxSlab, y: f32, off: vec2f, km: f32, tk: f32, asp: f32, l: i32, key: f32) -> vec2f {
  let rowsKm = 300.0 * tk; let n = max(round(s.k / (2048.0 * tk * asp)), 1.0);
  let lod = max(log2(km / tk), 0.0);
  let q = (y + off.y) / rowsKm; let u0 = (s.x + off.x) / s.k * n;
  var acc = vec2f(0.0); var nrm = 0.0;
  for (var ph = 0; ph < 2; ph++) {
    let qq = q + 0.5 * f32(ph); let f = fract(qq); let u = sign(floor(qq) + 0.5) * u0;
    let hsh = wxHash(floor(qq) + 2048.0 + 4096.0 * f32(ph), key);
    let wgt = wxSs(0.1, 0.9, 1.0 - abs(2.0 * f - 1.0));
    if (wgt > 0.0) { let uv = vec2f(u + fract(hsh * 5.17 + s.o.y * key), 0.22 + 0.15 * hsh + f * 0.39);
      let a = wxStS(uv, l, lod); let b = wxStS(uv, l, lod + 4.5);
      acc += wgt * ((a.xy - b.xy) * 6.4 * 1.6 + (b.xy - 0.5) * 6.4 * 0.5); nrm += wgt * wgt; }
  }
  return acc / sqrt(max(nrm, 1e-3));
}
//                                                                                 
fn wxDetail(s: WxSlab, y: f32, disp: vec2f, gentle: vec2f, km: f32, sw: f32, act: f32) -> WxDet {
  let near = wxSs(14.0, 5.0, km); let nearer = wxSs(4.0, 1.6, km);
  var o: WxDet;
  let ca = wxSmp(s, y, disp, vec2f(26000.0, 5200.0), 1, km, vec2f(0.0));
  let cb = wxSmp(s, y, disp, vec2f(9000.0, 2300.0), 1, km, vec2f(0.37, 0.11));
  let calm = 0.30 * ca.x + 0.2 * cb.y + 0.1 * cb.w;
  let calmK = 0.6 * ca.z + 0.5 * cb.z - 0.5 * ca.x;
  let tc = wxSmp(s, y, gentle, vec2f(2400.0, 1700.0), 2, km, vec2f(0.21, 0.61));
  var fi = vec2f(0.0);
  if (km < 30.0) { fi = wxFine(s, y, gentle, km, 1.0) * (1.0 - wxSs(15.0, 30.0, km)); }
  let keep = sw * (1.0 - 0.6 * act);
  var sb = vec2f(0.0);
  if (near > 0.0) { sb = near * wxSub(s, y, gentle, km, 2.0, 1.5, 2, 17.0); }
  if (nearer > 0.0) { sb += vec2f(0.6, 0.0) * nearer * wxSub(s, y, gentle, km, 0.9, 1.8, 2, 23.0); }
  o.sub = sb;
  o.t = vec4f(keep * calm, keep * 0.2 * calmK, fi.y, 0.0);
  o.gran = 1.1 * fi.x + 0.25 * tc.y;
  o.fib = 0.6 * tc.y + 0.8 * fi.x;
  o.deep = 0.45 * ca.x + 0.3 * cb.x + 0.5 * wxSmp(s, y, gentle * 0.3, vec2f(6000.0, 4000.0), 0, km, vec2f(0.83, 0.41)).x;
  return o;
}

fn wxAbs(c: vec3f, s: f32) -> vec3f {
  let ka = vec3f(0.68, 1.25, 2.5);
  let ab = ka.y * s + (ka.z - ka.y) * s / (1.0 + 0.8 * max(s - 0.2, 0.0));
  return c * exp(-vec3f(ka.xy * s, ab));
}
fn wxOver(t: f32, alb: f32, b: vec3f) -> vec3f { let r = t / (1.0 + t) * alb; let tr = 1.0 / (1.0 + t); return r + tr * tr * b / (1.0 - r * b); }

struct WxPx { cld: f32, chr: f32, frs: f32, clr: f32, trb: f32, haze: f32, deep: f32, soft: f32 };

fn wxOptics(p: WxPx) -> Wx {
  var w: Wx;
  let gas = vec3f(0.10, 0.125, 0.17);
  let clr = 1.0 - exp(-1.5 * max(p.clr, 0.0));
  let cld = select(2.4 * wxTanh(p.cld / 2.4), 2.2 * wxTanh(p.cld / 2.2), p.cld > 0.0);
  let ch = 1.8 * wxTanh(p.chr / 1.8);
  let k0 = wxU.a.x;
  let chs = k0 * exp(wxU.a.y * (ch - wxU.a.z));
  //                                                             
  let tauD = 1.0 * exp(1.0 * p.deep);
  var low = wxOver(tauD, 0.85, gas) * vec3f(0.89, 0.94, 1.0);
  low = mix(wxAbs(low, 0.2 * chs), gas * (1.0 + 0.4 * p.deep) + 0.2 * low, clr * clr * 0.6);
  let gap = wxSat(clr * 1.3 + 0.4 * wxSs(-1.0, -2.0, cld));
  let tau = wxU.a.w * exp(wxU.b.x * cld) * (1.0 - 0.9 * clr);
  let warm = wxAbs(wxOver(1.3 * exp(0.6 * p.deep), 0.9, gas), chs * 1.1 + 0.2);
  var col = wxAbs(wxOver(tau, 0.98, mix(warm, low, gap)), chs * (1.0 - 0.7 * clr));
  let f = 1.6 * wxTanh(max(p.frs, 0.0) / 1.6); let fa = 1.0 - exp(-1.8 * f);
  col = mix(col, wxAbs(vec3f(0.98), 0.06 + 0.2 * chs), fa * 0.8);
  let hz = wxSat(p.haze);
  col = mix(col, wxAbs(vec3f(0.93), k0 * 0.9), hz * 0.2 * (1.0 - 0.7 * fa));
  w.alb = col;
  //                                                                                   
  let sf = max(p.soft - 0.1, 0.0);
  let y1 = 1.0 - exp(-1.5 * sf * sf / (sf + 0.4));
  w.h = 30.0 + wxU.b.y * y1;
  w.op = 0.95 * wxSs(0.12, 0.6, y1);
  w.act = wxSat(p.trb * 0.7 + fa * 0.4);
  w.haze = clamp((0.12 + 0.7 * hz) * (1.0 - 0.6 * wxSs(0.1, 0.6, y1)), 0.0, 1.0);
  return w;
}

//                                                                        
fn wxStM(p: vec2f, l: i32, lod: f32) -> vec2f {
  let m = abs(fract(p.y * 0.5) * 2.0 - 1.0);
  let r = wxStS(vec2f(p.x, 0.22 + 0.56 * m), l, lod);
  return vec2f((r.x * 2.0 - 1.0) * 3.2 + r.z, (r.y * 2.0 - 1.0) * 3.2);
}
fn wxPolar(n: vec3f, km: f32) -> WxPx {
  var p: WxPx;
  let s = select(-1.0, 1.0, n.y > 0.0);
  var q = n.xz * wx_R * (1.0 + 0.25 * (1.0 - abs(n.y)));
  q += vec2f(s * 13000.0, 7000.0) + wxU.d.xy * 9000.0;
  let nz = wxNz(q / 40000.0, 0.0); let nz2 = wxNz(q / 14000.0, 0.0);
  let r = q + nz.xy * 700.0;
  //                                                                       
  let lod = max(log2(km / 5.5), 0.0);
  let sc = vec2f(1.0 / 11260.0, 1.0 / 2370.0);
  let a = wxStM(r * sc, 0, lod);
  let b = wxStM(vec2f(r.x * 0.36 + r.y * 0.93, r.y * 0.36 - r.x * 0.93) * sc * 1.2 + 3.3, 2, lod);
  let sw = wxSs(-0.5, 0.5, nz2.y + 0.25 * (b.x - a.x));
  let t = mix(a, b, sw) / sqrt(wxSq(sw) + wxSq(1.0 - sw));
  let act = clamp(0.7 + 0.4 * nz2.w, 0.3, 1.2);
  var gr = 0.0;
  if (km < 20.0) { let s2 = 2600.0; let c = wxTl(r / s2, 2, log2(max(km * 1024.0 / s2, 1.0))); gr = (c.x + 0.6 * c.y) * wxSs(20.0, 10.0, km); }
  p.cld = -0.15 + 0.2 * nz.w + 0.5 * t.x * act + 0.06 * gr;
  p.chr = 0.05 + 0.2 * nz2.z + 0.4 * t.y * act;
  p.frs = 0.0;
  p.clr = max(-t.x - 1.3, 0.0) * 0.3;
  p.trb = 0.5; p.haze = 0.3; p.deep = b.y; p.soft = 0.0;
  return p;
}

fn weather(n: vec3f, texelKm: f32) -> Wx {
  let km = max(texelKm, 0.5);
  let lat = asin(clamp(n.y, -1.0, 1.0));
  let pw = wxSs(1.20, 1.32, abs(lat));
  if (pw >= 1.0) { var pp = wxPolar(n, km); pp.haze *= 0.6; return wxOptics(pp); }
  let lon = fract(atan2(n.x, n.z) / wx_TAU + 1.0);
  let y0 = lat * wx_R;
  let kx = max(cos(lat), 0.1) * wx_CIRC;
  let guv = vec2f(lon, 0.5 - y0 / (wx_PI * wx_R));
  let G0 = textureSampleLevel(wxG, wxR, guv, 0, 0.0); //                     
  let G1 = textureSampleLevel(wxG, wxR, guv, 1, 0.0); //                           
  let warp = G0.xy;
  var off = warp;
  var L: array<vec4f, 6>; var LX: array<vec4f, 6>; var LS: array<f32, 6>;
  var flow = vec2f(0.0);
  wxAccF = vec2f(0.0); wxSolid = 0.0; wxRev = 0.0; wxDef = vec2f(0.0);
  for (var ly = 5; ly >= 0; ly--) {
    let lo2 = lon + off.x / kx; let y2 = y0 + off.y;
    let rg = wxBinAt(lo2, y2);
    wxAccC = vec4f(0.0); wxAccX = vec4f(0.0); wxSolid = 0.0;
    var sum = vec2f(0.0);
    for (var i = rg.x; i < rg.y; i++) {
      let code = wxBin[i]; let cl = code >> 24u;
      if (i32(cl) != ly) { if (i32(cl) < ly) { break; } continue; }
      sum += wxEval(code & 0xffffffu, lon, y0, off, km);
    }
    L[ly] = wxAccC; LX[ly] = wxAccX; LS[ly] = wxSolid;
    off += sum;
  }
  let evd = off - warp;
  flow = wxAccF;
  wxSolid = 0.0; var iso = 0.0; var ev = vec4f(0.0); var trbE = 0.0; var haze = 0.0; var soft = 0.0;
  for (var ly = 0; ly < 6; ly++) {
    let a = LX[ly];
    iso = max(iso, a.y);
    trbE = trbE * (1.0 - 0.8 * a.y) + a.x;
    wxSolid = max(wxSolid, LS[ly]);
    ev = vec4f(ev.xy * (1.0 - 0.9 * LS[ly]), ev.z * (1.0 - 0.8 * a.y), ev.w * (1.0 - 0.6 * a.y)) + L[ly];
    soft = soft * (1.0 - 0.8 * a.y) + a.w; haze += a.z;
  }
  let defl = wxDef / sqrt(1.0 + dot(wxDef, wxDef) / 250000.0);
  let yc = y0 + off.y + defl.y + 300.0 * evd.y / (400.0 + abs(evd.y));
  let K0 = wxClim(yc, 0.0); //                   
  let K1 = wxClim(yc, 1.0); //                   
  let trb = K1.x * 0.6 + trbE;
  let bd = (warp + evd * (250.0 * wxTanh(length(evd) / 1000.0) / (length(evd) + 1e-3))) + defl;
  let disp = warp + evd + defl;
  let fl = flow * (60.0 * wxTanh(length(flow) / 150.0) / (length(flow) + 1e-3));
  let jn = wxNz(vec2f(lon * 40.0, y0 / 4000.0), 1.0);
  let jm = wxNz(vec2f(lon * 90.0 + 0.3, y0 / 2600.0), 2.0);
  let ST = wxStrips(fract(lon + (bd.x + fl.x) / kx), y0 + bd.y + fl.y, km, 0.4 * G1.z, jn.z * 0.6);
  let solid = wxSat(wxSolid);
  let evw = wxSat(trbE * 0.8);
  //                                                                                                      
  let rng_ = wxSs(15.000, 120.000, km);
  let hush = mix(0.800, 0.350, rng_);
  let core_ = wxSs(0.45, 0.85, K1.x + 0.12 * G1.y);
  let rev = wxSat((1.0 - exp(-1.6 * wxRev)) * 1.25 - 0.12 + 0.15 * G1.z + 0.15 * ST.t.w);
  let base = 0.32 + 0.34 * core_ * wxSs(-0.9, 0.9, G1.x + 0.6 * G1.y);
  // inside an active region, contrast still varies over a few hundred to a thousand km
  let patchy = clamp(0.92 + 0.3 * jm.x + 0.2 * G1.y, 0.55, 1.35);
  let lv = max(base, rev);
  let act = wxSs(0.2, 0.8, max(trbE + 0.3 * K1.x + 0.15 * G1.y, 0.85 * (1.0 - exp(-1.5 * wxRev)))) * (1.0 - 0.8 * solid);
  //                                                                    
  let sl = y0 / 8000.0; let si = floor(sl + 0.5); let sf = sl - si;
  let bw = wxSs(0.38, 0.5, abs(sf)) * 0.5;
  let gentle = bd + fl * 0.6 + ST.fl * 0.4 * (1.0 - evw);
  let sw = mix(0.5, 0.3, ST.cyc);
  var D = wxDetail(wxSlab(si, lon), y0, disp, gentle, km, sw, act);
  var X = vec2f(0.0);
  let dis = hush * (1.0 - ST.cyc) * wxSat(rev * 1.3 - 0.25) * (1.0 - solid);
  if (dis > 0.01) { X = wxDist(wxSlab(si, lon), y0, gentle, km); }
  if (bw > 0.0) {
    let D2 = wxDetail(wxSlab(si + sign(sf), lon), y0, disp, gentle, km, sw, act);
    let nrm = 1.0 / sqrt(wxSq(1.0 - bw) + wxSq(bw));
    D.t = mix(D.t, D2.t, bw) * vec4f(nrm, nrm, 1.0, 1.0);
    D.deep = mix(D.deep, D2.deep, bw) * nrm; D.gran = mix(D.gran, D2.gran, bw) * nrm; D.fib = mix(D.fib, D2.fib, bw) * nrm; D.sub = mix(D.sub, D2.sub, bw) * nrm;
    if (dis > 0.01) { X = mix(X, wxDist(wxSlab(si + sign(sf), lon), y0, gentle, km), bw) * nrm; }
  }
  let sg = hush * wxU.b.z * (1.0 - 0.85 * solid) * mix(clamp(0.85 + 0.45 * jm.y - 0.5 * dis, 0.3, 1.3), lv * patchy, ST.cyc);
  let sx = select(2.8 * wxTanh(ST.t.x / 2.8), 2.2 * wxTanh(ST.t.x / 2.2), ST.t.x > 0.0);
  let amp = mix(0.48, 1.0, ST.cyc) * sg;
  let G = wxU.c.x * act * clamp(0.7 + 0.5 * jm.w, 0.25, 1.2) * mix(1.0, 0.4 + 0.8 * lv, ST.cyc);
  D.t.x = D.t.x * (1.0 - solid) + amp * sx + 0.1 * G * D.gran * mix(0.5, 1.0, ST.cyc) + 0.33 * dis * X.x;
  // close-range structure in every regime, so no view lands on bare haze
  let sk = wxU.c.x * mix(clamp(0.22 + 0.16 * jm.y + 0.1 * act, 0.1, 0.4), 0.15, ST.cyc) * (1.0 - 0.5 * solid);
  // the added structure takes the place of part of the magnified strip
  let damp0 = 1.0 - sk * (1.0 - ST.cyc); D.t = vec4f(D.t.xy * damp0, D.t.zw);
  D.t.x += sk * D.sub.x; D.t.y += sk * 0.7 * D.sub.y;
  D.t.y = D.t.y * (1.0 - solid) + (mix(0.4, 1.0, ST.cyc) * sg) * 2.2 * wxTanh(ST.t.y / 2.2) - 0.05 * G * D.gran + 0.35 * dis * X.y;
  let pg = wxSs(-0.4, 1.0, G1.y + G1.x * 0.6);
  let plume = 0.9 * ST.t.z * min(sg, 1.1) * (1.0 - 0.5 * rng_) * ST.cyc * (0.15 + 0.85 * pg);
  let fm = (1.0 - 0.3 * evw * (1.0 - ST.cyc)) * (1.0 - solid);
  let stx = ST.t.x + X.x * dis;
  let fibS = mix(D.fib, stx, 0.8 * fm * (0.4 + 0.6 * max(ST.cyc, dis)));
  D.deep = mix(D.deep, 0.8 * ST.t.w + 0.5 * D.deep, fm);
  ev = ev * wxU.c.w * mix(0.850, 0.400, rng_);
  let rsoft = 1.2 * ST.soft * min(sg, 1.1) * ST.cyc * pg * rev;
  var p: WxPx;
  let lg = clamp(0.85 + 0.7 * G1.z, 0.0, 1.6) * (1.0 - 0.4 * K1.x) * (1.0 - 0.9 * solid);
  let tx = D.t;
  let emb = mix(clamp(1.0 + 0.6 * tx.x, 0.5, 1.6), 1.0, 0.9 * max(solid, iso));
  let lift = wxSat(lv - 0.3) * ST.cyc;
  //                                                       
  let mass = (jm.x * 0.5 + jn.w * 0.5 + 0.6 * ST.t.w) * ST.cyc * hush;
  p.cld = K0.x * mix(1.0 - 0.3 * lift, 0.4, solid) - 0.08 * solid + 0.05 * lift + 0.22 * G0.z + 0.16 * mass + K0.z * lg + tx.x + ev.x * emb;
  p.chr = K0.y * mix(1.0 - 0.3 * lift, 0.6, solid) + 0.3 * G0.w - 0.1 * G0.z + hush * 0.22 * (jn.x * 0.6 + ST.t.w * 0.4) * ST.cyc + K0.w * lg + tx.y + ev.y * (2.0 - emb);
  let gm = exp(clamp(0.3 * D.gran + mix(0.7, 0.6, wxSat(soft)) * stx * fm, -1.3, 0.7));
  p.frs = (ev.z * gm + plume) * wxU.c.y;
  let gapm = max(-fibS - 1.2 + 0.9 * G1.w - 0.3 * mass, 0.0) * act * (1.0 - solid);
  p.clr = (ev.w * (0.5 + 0.6 * max(ST.cyc, dis)) * mix(exp(clamp(-0.8 * stx, -1.2, 0.6)), 1.0, solid) + 0.8 * gapm) * wxU.c.z;
  p.trb = trb; p.deep = D.deep; p.soft = 1.538 * (soft + rsoft) * wxU.c.y * wxSs(60.0, 15.0, km);
  p.haze = haze + wxSat(0.08 + 0.12 * G1.x) + K1.w;
  var w = wxOptics(p);
  if (pw > 0.0) { var pp = wxPolar(n, km); pp.haze *= 0.6; let w2 = wxOptics(pp);
    w.alb = mix(w.alb, w2.alb, pw); w.h = mix(w.h, w2.h, pw); w.op = mix(w.op, w2.op, pw); w.act = mix(w.act, w2.act, pw); w.haze = mix(w.haze, w2.haze, pw); }
  return w;
}
`;
  const wxTune = {
    k0: 0.185,
    kg: 1.05,
    kb: -0.05,
    tau: 5.8,
    tg: 1,
    relief: 20,
    grain: 1,
    fresh: 0.65,
    clear: 0.5,
    strip: 1,
    ev: 1,
  };
  //
  function wxEngine() {
    const R = 58000,
      PI = Math.PI,
      TAU = 2 * PI,
      CIRC = TAU * R,
      YSPAN = PI * R,
      KD = (R * PI) / 180;
    const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
      mix = (a, b, t) => a + (b - a) * t;
    const ss = (a, b, x) => {
      const t = clamp((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
    const gs = (x) => Math.exp(-x * x);
    function h32(x) {
      x ^= x >>> 16;
      x = Math.imul(x, 0x7feb352d);
      x ^= x >>> 15;
      x = Math.imul(x, 0x846ca68b);
      x ^= x >>> 16;
      return x >>> 0;
    }
    const h3 = (a, b, c) =>
      h32(Math.imul(a | 0, 0x8da6b343) ^ h32((Math.imul(b | 0, 0xd8163841) + Math.imul(c | 0, 0xcb1ab31f)) | 0));
    const u01 = (h) => (h >>> 8) / 16777216;
    class Rng {
      constructor(s) {
        this.s = h32(s) ^ 0x9e3779b9;
        this.next();
        this.next();
      }
      next() {
        this.s = (this.s + 0x9e3779b9) | 0;
        return h32(this.s);
      }
      u() {
        return u01(this.next());
      }
      r(a, b) {
        return a + (b - a) * this.u();
      }
      i(n) {
        return this.next() % n;
      }
      g() {
        const a = Math.max(this.u(), 1e-6),
          b = this.u();
        return Math.sqrt(-2 * Math.log(a)) * Math.cos(TAU * b);
      }
      pw(lo, hi, al) {
        if (hi <= lo) return lo;
        const e = 1 - al;
        return Math.pow(mix(Math.pow(lo, e), Math.pow(hi, e), this.u()), 1 / e);
      }
    }
    //
    const GX = new Float32Array(256),
      GY = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const a = u01(h32(i + 77)) * TAU;
      GX[i] = Math.cos(a);
      GY[i] = Math.sin(a);
    }
    function noise(x, y, per = 0, sd = 0) {
      const ix = Math.floor(x),
        iy = Math.floor(y),
        fx = x - ix,
        fy = y - iy;
      let i0 = ix,
        i1 = ix + 1;
      if (per) {
        i0 = ((ix % per) + per) % per;
        i1 = (i0 + 1) % per;
      }
      const d = (a, b, dx, dy) => {
        const h = h32((Math.imul(a, 0x9e3779b1) + Math.imul(b, 0x85ebca77) + Math.imul(sd, 0x27d4eb2f)) | 0) & 255;
        return GX[h] * dx + GY[h] * dy;
      };
      const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
        v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      return (
        1.5 *
        mix(
          mix(d(i0, iy, fx, fy), d(i1, iy, fx - 1, fy), u),
          mix(d(i0, iy + 1, fx, fy - 1), d(i1, iy + 1, fx - 1, fy - 1), u),
          v,
        )
      );
    }
    const fbm1 = (y, s, o) => {
      let a = 1,
        t = 0;
      for (let i = 0; i < o; i++) {
        t += a * noise(s * 7.31 + 0.5 + i * 31.7, y + i * 11.3);
        y *= 2.03;
        a *= 0.5;
      }
      return t;
    };
    //
    async function fetchData(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error('weather data missing: ' + url);
      let buf = await res.arrayBuffer();
      const u8 = new Uint8Array(buf);
      if (u8[0] === 0x1f && u8[1] === 0x8b)
        buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const n = new DataView(buf).getUint32(4, true);
      const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
      return { hdr, body: new Uint8Array(buf, 8 + n) };
    }
    //
    function unpred(body, p) {
      const [o, w, h] = p;
      for (let i = 1; i < w; i++) body[o + i] = (body[o + i] + body[o + i - 1]) & 255;
      for (let j = 1; j < h; j++) {
        const r = o + j * w;
        body[r] = (body[r] + body[r - w]) & 255;
        for (let i = 1; i < w; i++) {
          const k = r + i,
            L = body[k - 1],
            U = body[k - w],
            UL = body[k - w - 1];
          const lo = L < U ? L : U,
            hi = L < U ? U : L;
          let q = L + U - UL;
          q = q < lo ? lo : q > hi ? hi : q;
          body[k] = (body[k] + q) & 255;
        }
      }
    }
    //
    //
    const LAYOUT = [
      [6.4, 110, 0.6, -0.2, 0.3, 0.5, 0.4],
      [6.6, -55, -0.85, 1.05, 0.8, 0.7, 0.25],
      [3.2, 80, 0.75, -0.5, 0.3, 0.3, 0.3],
      [3.0, -30, 0.2, -0.05, 0.5, 0.5, 0.6],
      [5.0, 55, 0.35, 0.0, 0.4, 0.3, 0.6],
      [2.8, -26, -0.45, 0.35, 0.6, 0.95, 0.2],
      [3.8, 37, 0.45, -0.25, 0.35, 0.2, 0.15],
      [3.6, -22, -0.7, 0.6, 0.8, 0.75, 0.14],
      [5.4, 44, 0.5, -0.3, 0.32, 0.5, 0.25],
      [2.8, -19, -0.1, 0.15, 0.6, 0.4, 0.4],
      [4.6, 24, 0.1, 0.05, 0.36, 0.41, 0.6],
      [3.4, -16, -0.35, 0.1, 0.6, 0.8, 0.3],
      [4.4, 33, 0.2, -0.4, 0.42, 0.4, 0.5],
    ];
    const LAYOUT_S = [
      [6.4, 110, 0.6, -0.2, 0.3, 0.5, 0.4],
      [8.0, -60, -0.9, 0.9, 0.85, 0.8, 0.3],
      [4.5, 60, 0.75, -0.5, 0.3, 0.35, 0.3],
      [3.0, -20, 0.0, 0.15, 0.55, 0.5, 0.6],
      [6.5, 40, 0.2, 0.05, 0.4, 0.4, 0.6],
      [4.0, -28, -0.7, 0.35, 0.75, 0.7, 0.18],
      [5.6, 40, 0.5, -0.35, 0.32, 0.4, 0.3],
      [3.0, -15, -0.05, 0.2, 0.5, 0.6, 0.5],
      [4.8, 30, 0.2, -0.15, 0.4, 0.4, 0.6],
    ];
    function climate(seed) {
      const bands = [];
      for (const hemi of [1, -1]) {
        const r = new Rng(seed * 977 + hemi + 3);
        let lat = 0,
          u = hemi > 0 ? 95 : 95,
          idx = 0;
        //
        while (lat < 76) {
          let w, u1, cld, chr, tb, mo, sh;
          const cyc = idx % 2 === 1;
          const LO = hemi > 0 ? LAYOUT : LAYOUT_S;
          if (idx < LO.length) [w, u1, cld, chr, tb, mo, sh] = LO[idx];
          else {
            const amp = mix(105, 32, ss(5, 28, lat)) * r.r(0.65, 1.35);
            w = lat < 12 ? r.r(4.5, 6.5) : r.r(cyc ? 2.6 : 4, cyc ? 5 : 7.5);
            if (lat > 60) w *= 1.2;
            u1 = idx % 2 === 0 ? amp : -amp * 0.6;
            const str = clamp(Math.abs(u1 - u) / w / 14, 0.3, 1.6);
            const k = (r.u() < 0.25 ? r.r(0.9, 1.4) : r.r(0.0, 0.45)) * mix(1, 0.6, ss(45, 65, lat));
            cld = (cyc ? -0.5 : 0.55) * k + r.g() * 0.2;
            chr = (cyc ? 0.4 : -0.25) * k + r.g() * 0.22;
            tb = clamp((cyc ? 0.62 : 0.3) * (0.6 + 0.4 * str) + r.g() * 0.15, 0.1, 1);
            mo = clamp((cyc ? 0.6 : 0.4) + r.g() * 0.22);
            sh = k > 0.7 ? r.r(0.2, 0.4) : r.r(0.5, 0.9);
          }
          //
          bands.push({
            hemi,
            a0: lat * KD,
            a1: (lat + w) * KD,
            u0: u,
            u1,
            cyc,
            cld,
            chr,
            turb: tb,
            moist: mo,
            stab: 1 - tb,
            sharp: sh,
            seed: r.next(),
            idx,
            y0: (hemi > 0 ? lat : -(lat + w)) * KD,
            y1: (hemi > 0 ? lat + w : -lat) * KD,
            ring: CIRC * Math.cos(((lat + w / 2) * PI) / 180),
          });
          lat += w;
          u = u1;
          idx++;
        }
      }
      bands.sort((a, b) => a.y0 - b.y0);
      const N = 8192,
        dy = YSPAN / N;
      const prof = [0, 1, 2, 3].map(() => new Float32Array(N * 4));
      const raw = new Float32Array(N * 7); //
      const lane = new Float32Array(N * 2);
      for (const b of bands) {
        const w = b.a1 - b.a0,
          sd = (b.seed & 1023) * 0.37,
          fromE = b.u0 > b.u1;
        const k0 = Math.max(0, Math.floor((b.y0 + YSPAN / 2) / dy)),
          k1 = Math.min(N - 1, Math.floor((b.y1 + YSPAN / 2) / dy));
        for (let k = k0; k <= k1; k++) {
          const y = (k + 0.5) * dy - YSPAN / 2,
            a = y * b.hemi,
            t = clamp((a - b.a0) / w),
            te = fromE ? t : 1 - t;
          const ue = fromE ? b.u0 : b.u1,
            uw = fromE ? b.u1 : b.u0;
          const lat = a / KD,
            fade = 1 - 0.6 * ss(50, 64, lat) - 0.4 * ss(62, 72, lat),
            eq = b.idx === 0 ? ss(0, 2500, a) : 1;
          const eqb = b.idx === 0 ? gs(a / 1100) : 0;
          let c = b.cld + 0.8 * fbm1(a / 1100, sd, 4) * eq + 0.16 * fbm1(a / 300, sd + 3, 3) * eq;
          let h = b.chr + 0.8 * fbm1(a / 1300, sd + 11, 4) * eq - 0.3 * (c - b.cld);
          c = c > 0 ? c * 0.8 : c;
          c -= 0.35 * eqb;
          h += 0.45 * eqb;
          const grp = fbm1(a / 9000, b.hemi * 5 + 40, 2) * eq;
          c += 0.35 * grp;
          h -= 0.4 * fbm1(a / 11000, b.hemi * 5 + 60, 2) * eq;
          if (b.idx > 0 || !fromE) {
            if (te * w < 900 && !(b.idx === 0 && fromE)) {
              const jg = clamp(0.4 + Math.abs(b.u1 - b.u0) / 120);
              h += 0.18 * jg * gs((te * w) / 320);
              c -= 0.15 * jg * gs((te * w) / 350);
            }
          }
          const de = Math.min(b.idx === 0 ? 1 : t, 1 - t) * w;
          const o = k * 7;
          raw[o] = mix(-0.15, c, fade);
          raw[o + 1] = mix(0.1, h * (1 - 0.4 * ss(42, 66, lat)), fade);
          raw[o + 2] = clamp(
            b.turb * (b.cyc ? 0.7 + 0.5 * gs((t - 0.5) / 0.35) : 1) +
              0.25 * fbm1(a / 1100, sd + 21, 3) +
              0.12 * gs(de / 400) * (fromE ? 0.8 : 0.3),
            0.05,
            1,
          );
          raw[o + 3] = clamp(b.moist + 0.3 * fbm1(a / 1500, sd + 31, 3));
          raw[o + 4] = mix(ue, uw, te * (2 - te));
          raw[o + 5] = b.sharp * (b.sharp < 0.3 ? 1800 : 2800);
          raw[o + 6] = 0.25 * ss(55, 75, lat) + (b.idx === 0 ? 0.15 : 0);
        }
        const q = new Rng(b.seed + 5),
          nl = 5 + q.i(8);
        for (let i = 0; i < nl; i++) {
          const yc = q.r(b.y0, b.y1),
            wd = q.pw(40, 400, 1.8),
            am = q.g() * 0.24,
            hh = -am * q.r(0.2, 1.4) + q.g() * 0.1,
            form = q.i(3),
            sg = q.u() < 0.5 ? 1 : -1;
          const j0 = Math.floor((yc - wd * 4 + YSPAN / 2) / dy),
            j1 = (yc + wd * 4 + YSPAN / 2) / dy;
          for (let k = j0; k < j1; k++) {
            const t = (((k + 0.5) * dy - YSPAN / 2 - yc) / wd) * sg;
            const v =
              form === 0
                ? gs(t)
                : form === 1
                  ? (t > 0 ? Math.exp(-t * 1.2) : Math.exp(t * 5)) * 1.3 * ss(4, 2.5, Math.abs(t))
                  : gs((Math.abs(t) - 1) / 0.6) - 0.5 * gs(t);
            lane[k * 2] += am * v;
            lane[k * 2 + 1] += hh * v;
          }
        }
      }
      const P = new Float64Array((N + 1) * 5),
        chans = [0, 1, 2, 3, 6];
      for (let k = 0; k < N; k++) {
        if (!raw[k * 7 + 5]) {
          raw[k * 7] = -0.1;
          raw[k * 7 + 1] = 0.05;
          raw[k * 7 + 2] = 0.6;
          raw[k * 7 + 3] = 0.5;
          raw[k * 7 + 5] = 600;
          raw[k * 7 + 6] = 0.25;
        }
        for (let c = 0; c < 5; c++) P[(k + 1) * 5 + c] = P[k * 5 + c] + raw[k * 7 + chans[c]];
      }
      //
      for (let k = 1; k < N; k++) raw[k * 7 + 5] = Math.min(raw[k * 7 + 5], raw[k * 7 - 2] + dy);
      for (let k = N - 2; k >= 0; k--) raw[k * 7 + 5] = Math.min(raw[k * 7 + 5], raw[k * 7 + 12] + dy);
      for (let k = 0; k < N; k++) {
        const rr_ = Math.max(2, Math.round(raw[k * 7 + 5] / dy)),
          a = Math.max(0, k - rr_),
          e = Math.min(N, k + rr_ + 1);
        const m = (c) => (P[e * 5 + c] - P[a * 5 + c]) / (e - a);
        prof[0].set([m(0), m(1), lane[k * 2], lane[k * 2 + 1]], k * 4);
        prof[1].set([m(2), m(3), raw[k * 7 + 4], m(4)], k * 4);
      }
      //
      const SL = [];
      for (const b of bands) {
        if (b.idx === 0 && b.hemi > 0) continue;
        const q = new Rng(b.seed + 811);
        let y0 = b.y0,
          y1 = b.y1,
          kind = b.cyc ? 1 : 0,
          gain;
        if (b.idx === 0) {
          y1 = -y0;
          kind = 2;
        }
        const w = y1 - y0,
          ring = CIRC * Math.cos(Math.max(-1.45, Math.min(1.45, (y0 + y1) / 2 / R)));
        //
        const lim = b.cyc ? 4100 : 5000,
          rows = Math.max(1, Math.ceil(w / lim)),
          rw = w / rows;
        const sc = clamp(rw / 3072, 0.7, 1.5),
          asp = b.cyc ? q.r(1.0, 1.15) : q.r(1.1, 1.3);
        const rep = Math.max(2, Math.round(ring / (10240 * sc * asp))),
          seg = Math.max(2, Math.round(ring / (11000 * sc)));
        const flip = (b.hemi < 0 ? 1 : 0) ^ (b.idx > 0 && q.u() < 0.4 ? 2 : 0);
        gain = kind === 1 ? clamp(0.55 + 0.8 * b.turb, 0.6, 1.3) * q.r(0.85, 1.1) : 1;
        for (let i = 0; i < rows; i++) {
          const id = SL.length / 12,
            ya = y0 + i * rw;
          SL.push(
            ya,
            rw,
            rep,
            seg,
            b.hemi < 0 && b.idx > 0 ? -1 : 1,
            flip >= 2 ? 1 : 0,
            q.u() * 100,
            kind,
            gain,
            clamp(b.moist * 1.4, 0.2, 1.3),
            b.cyc ? (b.turb > 0.68 ? 0 : 2) : 1,
            clamp(b.turb, 0, 1),
          );
          for (
            let k = Math.max(0, Math.floor((ya + YSPAN / 2) / dy));
            k <= Math.min(N - 1, Math.floor((ya + rw + YSPAN / 2) / dy));
            k++
          )
            prof[2][k * 4] = id;
        }
      }
      for (let k = Math.min(N - 1, Math.floor((SL[SL.length - 12] + SL[SL.length - 11] + YSPAN / 2) / dy)); k < N; k++)
        prof[2][k * 4] = SL.length / 12 - 1;
      const at = (y) => {
        const k = clamp(Math.floor((y + YSPAN / 2) / dy), 0, N - 1) * 4;
        return { cld: prof[0][k], chr: prof[0][k + 1], turb: prof[1][k] };
      };
      return { bands, prof, N, at, strip: new Float32Array(SL) };
    }
    //
    const L_KH = 0,
      L_OVAL = 1,
      L_OVALS = 2,
      L_WAKE = 3,
      L_FFR = 4,
      L_BARGE = 5,
      L_PLUME = 6,
      L_PLUME1 = 7,
      L_HOT = 8,
      L_EDDY = 9;
    const LY_DEFL = 0,
      LY_EDDY = 1,
      LY_BIG = 2,
      LY_FEAT = 3,
      LY_TEX = 4,
      LY_TOP = 5;
    function place(C, lib, seed, region) {
      let cap = 20000,
        n = 0;
      let E = new Float32Array(cap * 20);
      const grow = () => {
        cap *= 2;
        const e2 = new Float32Array(cap * 20);
        e2.set(E);
        E = e2;
      };
      const lay = [];
      const lonMod = (t, y, ch) => noise(t * 22, y / 2200 + ch * 5.3, 22, seed + ch);
      let rc = null,
        rcos = -2,
        rhalf = 0;
      if (region && region.center) {
        const c = region.center,
          l = Math.hypot(c[0], c[1], c[2]) || 1;
        rc = [c[0] / l, c[1] / l, c[2] / l];
        rhalf = Math.min(region.halfAngle || 0.4, 0.7);
        rcos = Math.cos(Math.min(PI, rhalf + 0.12));
      }
      for (let bi = 0; bi < C.bands.length; bi++) {
        const b = C.bands[bi];
        const w = b.y1 - b.y0;
        const blat = (b.a0 + b.a1) / 2 / KD;
        if (blat > 73) continue;
        const big = mix(1.35, 1, ss(12, 28, blat)) * mix(1, 0.85, ss(50, 70, blat));
        const NC = Math.max(4, Math.round(b.ring / (4096 * Math.max(1, big)))),
          CELL = b.ring / NC;
        const H = b.hemi;
        const fromE = b.u0 > b.u1; //
        const sg = (b.cyc ? 1 : -1) * H; //
        const downwind = (b.u0 + b.u1) * 0.5 >= 0 ? -1 : 1;
        const inb = (r, m) => b.y0 + w * r.r(m, 1 - m);
        const eqSide = H > 0 ? b.y0 : b.y1;
        const near = (x) => {
          if (!rc) return false;
          const lo = (x / b.ring) * TAU,
            la = (b.y0 + w / 2) / R,
            c = Math.cos(la);
          return Math.sin(lo) * c * rc[0] + Math.sin(la) * rc[1] + Math.cos(lo) * c * rc[2] > rcos;
        };
        const maj = [];
        const used = {};
        const wd = (a, c) => {
          let d = a - c;
          d -= Math.round(d / b.ring) * b.ring;
          return d;
        };
        const free = (x, y, rx, ry, pad = 1) => {
          for (const m of maj)
            if ((wd(x, m[0]) / ((rx + m[2]) * pad)) ** 2 + ((y - m[1]) / ((ry + m[3]) * pad)) ** 2 < 1) return false;
          return true;
        };
        const mk = (kind, layer, r, x, y, hx, hy) => ({
          kind,
          layer,
          x,
          y,
          hx,
          hy,
          fx: 1,
          fy: 1,
          tilt: 0,
          skew: 0,
          g: [0, 0, 0, 0],
          amp: 1,
          damp: 1,
          tg: 1,
          p4: 0,
          p5: 0,
          q0: 0,
          seed: r.u(),
        });
        const spr = (l, r, x, y, hy, layer, st = 1, force = -1) => {
          const V = lib[l];
          let v = r.i(V.length);
          if (force >= 0) v = force % V.length;
          else if (l !== L_EDDY) {
            const U = used[l] || (used[l] = []);
            for (let t = 0; t < V.length; t++) {
              const c = (v + t) % V.length;
              if (U[c] === undefined || Math.abs(x - U[c]) > 14000) {
                v = c;
                break;
              }
            }
            U[v] = x;
          }
          const e = mk(0, layer, r, x, y, hy * V[v].asp * st, hy);
          e.g = [1, 1, 1, 1];
          e.p4 = V[v].id;
          e.s = V[v];
          e.q0 = l === L_OVAL ? 1 : l === L_OVALS ? 0.65 : l === L_BARGE ? 0.7 : l === L_EDDY ? (b.cyc ? -2.5 : -1) : 0;
          e.p5 =
            l === L_FFR
              ? 1
              : l === L_WAKE
                ? 1.2
                : l === L_EDDY
                  ? b.cyc
                    ? 0.6
                    : 0.45
                  : l === L_KH || l === L_PLUME
                    ? 0.6
                    : 0;
          return e;
        };
        const setVar = (e, v) => {
          e.hx *= v.asp / e.s.asp;
          e.s = v;
          e.p4 = v.id;
        };
        const toW = (e, lx, ly) => {
          const bb = ly * e.fy * e.hy,
            a = lx * e.fx * e.hx + e.skew * bb,
            c = Math.cos(e.tilt),
            s = Math.sin(e.tilt);
          return [a * c - bb * s, a * s + bb * c];
        };
        const anchor = (e, x, y) => {
          const o = toW(e, e.s.ax, e.s.ay);
          e.x = x - o[0];
          e.y = y - o[1];
        };
        const push = (e) => {
          if (n >= cap) grow();
          const o = n++ * 20;
          let t = e.x / b.ring;
          t -= Math.floor(t);
          E[o] = t;
          E[o + 1] = e.y;
          E[o + 2] = CIRC * Math.cos(e.y / R);
          E[o + 3] = e.kind * 16 + e.layer;
          E[o + 4] = e.hx * e.fx;
          E[o + 5] = e.hy * e.fy;
          E[o + 6] = Math.cos(e.tilt);
          E[o + 7] = Math.sin(e.tilt);
          E[o + 8] = e.g[0];
          E[o + 9] = e.g[1];
          E[o + 10] = e.g[2];
          E[o + 11] = e.g[3];
          E[o + 12] = e.amp;
          E[o + 13] = e.damp;
          E[o + 14] = e.tg;
          E[o + 15] = e.p4;
          E[o + 16] = e.skew;
          E[o + 17] = e.seed;
          E[o + 18] = e.p5;
          E[o + 19] = e.q0;
          lay.push(e.layer);
        };
        const flipC = (e) => {
          if (H < 0) e.fy = -e.fy;
        }; //
        const burst1 = (r, x, y, Rr, amp, dir) => {
          const len = r.r(3, 6);
          const e = mk(7, LY_TOP, r, x, y, Rr * (len + 3), Rr * 5.5);
          e.g = [Rr, len, r.g() * 0.08, r.r(0.5, 1.3)];
          e.amp = amp;
          e.fx = dir;
          e.skew = -sg * r.r(0.2, 0.6);
          e.tilt = -sg * r.r(0, 0.12);
          push(e);
        };
        //
        const burst = (r, x, y, R0_, amp, dir) => {
          const Rr = Math.max(R0_, 70) * 1.2;
          burst1(r, x, y, Rr, amp, dir);
          const q = new Rng(h3(x | 0, y | 0, 55)),
            m = 3 + q.i(4);
          for (let i = 0; i < m; i++)
            burst1(
              q,
              x + q.g() * Rr * 2.6,
              y + q.g() * Rr * 1.0,
              Math.max(55, Rr * q.r(0.55, 0.95)),
              amp * q.r(0.55, 1),
              dir,
            );
        };
        const puffs = (r, x, y, hx, hy, amp, cs) => {
          const e = mk(4, LY_TEX, r, x, y, hx, hy);
          e.amp = amp;
          e.g[0] = cs;
          push(e);
        };
        const wave = (r, x, y, hx, hy, lam, amp) => {
          const e = mk(1, LY_TOP, r, x, y, hx, hy);
          e.g = [(2 * hx) / lam, r.g() * 0.15, r.g() * 0.2, r.g() * 1.5];
          e.amp = amp;
          push(e);
        };
        const stream = (r, x, y, len, am, clr = 0, layer = LY_EDDY) => {
          const e = mk(8, layer, r, x, y, len / 2, len * r.r(0.12, 0.25));
          e.fx = r.u() < 0.5 ? 1 : -1;
          e.fy = e.fx * sg;
          e.g = [r.r(0.15, 0.5), r.g() * 0.15, r.r(0.2, 0.4), r.u() < 0.7 ? 1 : -1];
          e.p4 = r.r(0.3, 1);
          e.amp = am;
          e.p5 = clr;
          e.damp = r.r(0.2, 0.5);
          e.tilt = r.g() * 0.03;
          return e;
        };
        const lane = (x, y, rx, ry, c, h, act, lean, k = 1) => {
          const q = new Rng(h3(x | 0, y | 0, 91));
          const a = rx * q.r(3, 6) * k,
            bb = rx * q.r(3, 6) * k;
          const e = mk(9, LY_EDDY, q, x, y, rx + Math.max(a, bb), ry * 3.6);
          e.g = [rx, ry, a, bb];
          e.p4 = c;
          e.p5 = h;
          e.tg = act;
          e.q0 = lean * H;
          push(e);
        };
        //
        if (b.idx === 0) {
          //
          for (let c = 0; c < NC; c++) {
            const r = new Rng(h3(c, bi, seed * 13 + 7)),
              cx = c * CELL;
            for (let i = 0; i < 2; i++) {
              const hy = r.pw(500, 1600, 1.7),
                e = spr(L_EDDY, r, cx + r.u() * CELL, inb(r, 0), hy, LY_EDDY, r.r(2.2, 3.2));
              flipC(e);
              e.amp = r.r(0.6, 1);
              e.damp = 0.5;
              e.tg = 0.5;
              e.p5 = i ? 0.7 : 0;
              push(e);
            }
            if (r.u() < 0.35) {
              const hy = r.r(300, 600),
                x = cx + r.u() * CELL,
                y = H * r.r(500, 5500),
                e = spr(L_PLUME, r, x, y, hy, LY_FEAT, 1.4);
              flipC(e);
              e.amp = 0.8;
              e.g = [0.8, 1, 0.8, 1.2];
              e.p5 = 0.8;
              anchor(e, x, y);
              push(e);
            }
            if (r.u() < 0.5)
              lane(cx, inb(r, 0.1), r.r(1500, 2500), r.r(300, 600), r.g() * 0.2, r.r(0.1, 0.5), 0, 0, 1.2);
          }
          continue;
        }
        for (let c = 0; c < NC; c++) {
          const r = new Rng(h3(c, bi, seed * 13 + 1)),
            cx = c * CELL,
            fine = near(cx);
          const q = new Rng(h3(c, bi, seed * 13 + 101));
          if (!b.cyc) {
            if (r.u() < 0.36) {
              const Rr = r.pw(130, Math.min(480 * big, w * 0.12), 1.5),
                x = cx + r.u() * CELL,
                y = inb(r, 0.3);
              if (free(x, y, Rr * 3, Rr * 1.3, 1.3)) {
                const wk = Rr > 190;
                const e = spr(Rr > 200 ? L_OVAL : L_OVALS, r, x, y, Rr / 0.34, LY_FEAT, r.r(1.1, 1.35));
                e.g = [r.r(0.9, 1.15), r.r(0.55, 0.8), 1, r.r(0.35, 0.6)];
                if (Rr <= 200) {
                  e.g[0] *= 1.25;
                  e.g[1] *= 0.6;
                  e.g[3] *= 0.6;
                }
                e.skew = r.g() * 0.08;
                flipC(e);
                if (r.u() < 0.5) {
                  e.fx = -e.fx;
                  e.fy = -e.fy;
                }
                e.damp = 0.5;
                const d = mk(5, LY_DEFL, r, x, y, Rr * 7, Rr * 3.3);
                d.g[0] = 0.36;
                d.damp = 0.9;
                push(d);
                maj.push([x, y, Rr * 1.8, Rr]);
                push(e);
                lane(x, y, Rr * 2.4, Rr, r.r(-0.5, -0.2), r.r(0.3, 0.6), 0.3, 1);
                if (fine)
                  for (let i = 0; i < 8; i++) {
                    const s = i & 1 ? 1 : -1;
                    push(
                      stream(
                        q,
                        x + s * Rr * q.r(2.5, 7),
                        y - sg * s * Rr * q.r(0.3, 1.3),
                        Rr * q.r(3, 8),
                        (q.u() < 0.5 ? 1 : -1) * q.r(0.3, 0.7),
                      ),
                    );
                  }
                if (wk || r.u() < 0.3) {
                  const w2 = spr(
                    L_WAKE,
                    r,
                    x,
                    y,
                    ((Math.min(Rr, 400 * big) * 1.1) / 0.34) * (wk ? 1 : 0.8),
                    LY_BIG,
                    r.r(1.0, 1.3),
                  );
                  const frac = (y * H - b.a0) / w + r.g() * 0.15 > 0.5 ? 1 : -1; //
                  const ws = frac,
                    side = frac * H,
                    wy = y + side * Rr * 0.3;
                  if (H < 0) w2.fy = -1;
                  if (ws > 0) {
                    w2.fx = -w2.fx;
                    w2.fy = -w2.fy;
                  }
                  w2.amp = wk ? r.r(0.8, 1.0) : 0.65;
                  w2.tg = 1;
                  w2.damp = 0.5;
                  w2.g = [r.r(0.8, 1.05), r.r(0.8, 1.1), 0.8, 0.9];
                  w2.p5 = 0.9;
                  anchor(w2, x + ws * Rr * 1.6, wy);
                  push(w2);
                  maj.push([x + ws * Rr * 7, wy, Rr * 5, Rr]);
                  if (wk && r.u() < 0.7)
                    burst(
                      r,
                      x + ws * Rr * r.r(4, 8),
                      wy + r.g() * Rr * 0.4,
                      clamp(Rr * r.r(0.18, 0.24), 55, 90),
                      1.0,
                      -ws,
                    );
                  if (fine) {
                    for (let i = 0; i < 6; i++) {
                      const t = q.u();
                      push(
                        stream(
                          q,
                          x + ws * (Rr * 4 + t * Rr * 13),
                          wy + q.g() * Rr * 0.6,
                          Rr * q.r(2, 5),
                          (q.u() < 0.5 ? 1 : -1) * q.r(0.3, 0.7),
                        ),
                      );
                    }
                    puffs(q, x + ws * Rr * 5, wy, Rr * 3, Rr * 0.8, 0.6, 22);
                  }
                }
              }
            }
            if (r.u() < 0.1) {
              const Rr = r.r(80, 150),
                y = inb(r, 0.3);
              let x = cx;
              const m = 3 + r.i(5);
              if (free(x, y, 1500, 300))
                for (let i = 0; i < m; i++) {
                  const e = spr(L_OVALS, r, x, y + r.g() * 35, (Rr * r.r(0.75, 1.2)) / 0.34, LY_FEAT, 1);
                  setVar(e, lib.white[r.i(lib.white.length)]);
                  const z = new Rng(h3(x | 0, y | 0, 71));
                  e.hx *= z.r(1.0, 1.5);
                  if (i & 1) {
                    e.fx = -1;
                    e.fy = -1;
                  }
                  e.skew = z.g() * 0.12;
                  e.g = [z.r(1.1, 1.5), z.r(0.2, 0.5), 1, 0.4];
                  e.q0 = 0.6;
                  e.amp = z.r(0.7, 1);
                  flipC(e);
                  if (!free(x, y, Rr * 3, Rr * 1.5, 1.4)) break;
                  push(e);
                  maj.push([x, y, Rr * 1.6, Rr]);
                  x += Rr * r.r(5, 8);
                }
            }
          } else {
            const md = lonMod(cx / b.ring, b.y0 + w / 2, 2);
            if (r.u() < 0.6 * (0.5 + b.turb) * (1 + 0.9 * md)) {
              const Rr = r.pw(220, Math.min(650 * big, w * 0.18), 1.4),
                x = cx + r.u() * CELL,
                y = inb(r, 0.3);
              if (free(x, y, Rr * 3, Rr)) {
                const e = spr(L_FFR, r, x, y, Rr / 0.4, LY_BIG, r.r(1, 1.35));
                flipC(e);
                if (r.u() < 0.5) {
                  e.fx = -e.fx;
                  e.fy = -e.fy;
                }
                e.g = [0.85, r.r(0.75, 1.1), 1, r.r(0.6, 1.0)];
                e.p5 = r.r(0.85, 1.15);
                e.skew = r.g() * 0.2;
                e.tilt = r.g() * 0.03;
                e.damp = 0.5;
                e.tg = 0.7;
                maj.push([x, y, Rr * 3, Rr]);
                push(e);
                lane(x, y, Rr * 3.2, Rr * 1.1, -0.35, 0.45, 0.8, -1, 0.8);
                const nb = r.u() < 0.6 ? 1 : 2;
                const S = e.s.spots;
                for (let i = 0; i < nb && S.length; i++) {
                  const sp = S[r.i(S.length)],
                    o = toW(e, sp[0], sp[1]);
                  burst(
                    r,
                    x + o[0],
                    y + o[1],
                    i === 0 ? clamp(Rr * r.r(0.18, 0.26), 60, 110) : r.r(55, 80),
                    r.r(0.9, 1.3),
                    downwind,
                  );
                }
                if (r.u() < 0.5)
                  wave(r, x - Rr * 4.8, y + r.g() * Rr * 0.3, Rr * 1.3, Rr * 0.8, r.r(110, 260), r.r(0.5, 0.9));
                puffs(r, x, y, Rr * 3, Rr * 0.9, 0.5, r.r(20, 30));
                if (fine) {
                  for (let i = 0; i < 12; i++)
                    for (const s2 of [-1, 1])
                      if (q.u() < (s2 < 0 ? 0.9 : 0.5))
                        push(
                          stream(
                            q,
                            x + s2 * Rr * q.r(1.5, 5) * 1.8,
                            y - sg * s2 * Rr * q.r(0.2, 0.9),
                            Rr * q.r(1.5, 5),
                            (q.u() < 0.5 ? 1 : -1) * q.r(0.4, 0.9),
                            q.u() < 0.5 ? 0.9 : 0,
                          ),
                        );
                }
              }
            }
          }
        }
        for (let c = 0; c < NC; c++) {
          const r = new Rng(h3(c, bi, seed * 13 + 2)),
            q = new Rng(h3(c, bi, seed * 13 + 3)),
            cx = c * CELL,
            md = lonMod((cx + CELL / 2) / b.ring, b.y0 + w / 2, 1),
            fine = near(cx);
          const ne = ((b.turb * (b.cyc ? 4 : 6) * Math.max(0, 1 + md) * (CELL / 4096)) / big + r.u()) | 0;
          for (let i = 0; i < ne; i++) {
            const hy = r.pw(300, b.cyc ? Math.min(1200 * big, w * 0.4) : 1100 * big, 1.7);
            const e = spr(L_EDDY, r, cx + r.u() * CELL, inb(r, 0.15), hy, LY_EDDY, r.r(1.4, 2.2));
            setVar(e, lib[L_EDDY][(hy > 450 ? 0 : 4) + r.i(4)]);
            e.tg = 0.8;
            flipC(e);
            if (r.u() < 0.5) {
              e.fx = -e.fx;
              e.fy = -e.fy;
            }
            if (!b.cyc) e.fx = -e.fx;
            e.amp = r.r(0.5, 0.9) * (0.4 + b.turb * 0.8) * (b.cyc ? 0.7 : 1.25);
            if (!b.cyc) e.p5 = r.u() < 0.5 ? 1.1 : 0.2;
            e.damp = r.r(0.25, 0.45) * (b.cyc ? 1 : 0.7);
            e.skew = r.g() * 0.3;
            push(e);
          }
          if (fine) {
            const nf = (1 + 3 * b.turb + q.u()) | 0;
            for (let i = 0; i < nf; i++) {
              const fx0 = cx + q.u() * CELL,
                fy0 = q.u() < 0.35 ? eqSide + H * q.r(-200, 500) : inb(q, 0.05),
                tq = C.at(fy0).turb,
                m = 3 + q.i(8),
                pol = q.u() < 0.55 ? 1 : -1,
                sp = q.r(800, 3000),
                st = q.r(0.35, 0.85) * (0.5 + tq);
              for (let k = 0; k < m; k++) {
                const x = fx0 + (q.g() * sp) / 2,
                  y = fy0 + q.g() * 160;
                if (!free(x, y, 100, 100, 0.9)) continue;
                const a = (q.u() < 0.8 ? pol : -pol) * st * q.r(0.4, 1);
                push(stream(q, x, y, q.pw(400, 4000, 1.9), a, a < 0 && q.u() < 0.3 && b.cyc ? 0.6 * tq : 0));
              }
            }
          }
          for (let k = 0; k < 3; k++) {
            const y = k === 0 ? eqSide + H * r.r(-150, 450) : inb(r, 0.15),
              tq = C.at(y).turb;
            if (r.u() > (k === 0 ? 0.85 : 0.35) * (0.6 + tq)) continue;
            const e = spr(L_KH, r, cx + r.u() * CELL, y, r.pw(220, 560 * big, 1.7), LY_FEAT, r.r(1.1, 1.6));
            if (!free(e.x, y, 300, 200)) continue;
            if (sg < 0) e.fx = -1;
            e.amp = r.r(0.65, 1.0);
            e.damp = r.r(0.45, 0.7);
            if (!b.cyc) e.g[3] = 0.4;
            push(e);
          }
          if (fromE && r.u() < 0.12 && b.idx > 1) {
            const hy = r.r(300, 600) * big,
              e = mk(2, LY_FEAT, r, cx + r.u() * CELL, eqSide, hy * r.r(5, 9), hy);
            e.g = [e.hx / (hy * r.r(1, 1.8)), r.r(1.5, 3.2), 0, 0];
            e.amp = r.r(0.5, 0.9);
            e.damp = r.r(0.4, 0.7);
            if (free(e.x, e.y, 500, 300)) push(e);
          }
          const ns = b.cyc ? 0 : (b.stab * 3 + r.u()) | 0;
          for (let i = 0; i < ns; i++) {
            const hy = r.pw(140, 500, 1.8),
              e = mk(3, LY_EDDY, r, cx + r.u() * CELL, inb(r, 0.05), hy * r.r(8, 16), hy);
            e.g[0] = r.r(30, 80);
            e.amp = r.r(0.4, 0.9);
            push(e);
          }
          //
          if (!b.cyc && r.u() < 0.45)
            lane(
              cx + r.u() * CELL,
              inb(r, 0.2),
              r.r(800, 1800),
              r.r(250, 600),
              r.r(-0.5, 0.25),
              r.r(-0.3, 0.6),
              r.u() < 0.5 ? 0.7 : 0,
              r.g(),
              1,
            );
          if (b.cyc) {
            if (r.u() < 0.25) {
              const Rr = r.pw(110, 280 * big, 2),
                x = cx + r.u() * CELL,
                y = inb(r, 0.25);
              if (free(x, y, Rr * 3, Rr * 1.2, 1.2)) {
                const e = spr(L_BARGE, r, x, y, Rr / 0.34, LY_FEAT);
                flipC(e);
                if (r.u() < 0.5) {
                  e.fx = -e.fx;
                  e.fy = -e.fy;
                }
                e.g = [1.2, 1.2, 1, 1.2];
                maj.push([x, y, Rr * 2.2, Rr]);
                push(e);
              }
            }
            if (r.u() < 0.1) {
              const Rr = r.r(70, 130),
                y = inb(r, 0.3),
                m = 4 + r.i(7),
                sp = Rr * r.r(4, 7);
              r.i(1);
              let x = cx + r.u() * 1000;
              for (let i = 0; i < m; i++) {
                const yy = y + 40 * Math.sin(i * 0.5 + c);
                if (free(x, yy, Rr * 2, Rr)) {
                  const e = spr(L_BARGE, r, x, yy, Rr / 0.34, LY_FEAT, 0.75);
                  if (i & 1) e.fx = e.fy = -1;
                  const s2 = r.r(0.75, 1.2) * (0.6 + 0.4 * Math.sin((PI * (i + 0.5)) / m));
                  e.hx *= s2;
                  e.hy *= s2;
                  flipC(e);
                  push(e);
                  maj.push([x, yy, Rr * 1.6, Rr]);
                }
                x += sp * r.r(0.85, 1.2);
              }
            }
            const pm = b.moist * Math.max(0, 1 + md);
            if (r.u() < pm) {
              const x = cx + r.u() * CELL,
                y = inb(r, 0.2),
                hy = r.pw(160, 480, 1.6);
              if (free(x, y, 400, hy * 0.5)) {
                const e = spr(L_PLUME, r, x, y, hy, LY_FEAT, r.r(0.9, 1.4));
                e.fx = downwind;
                e.fy = r.u() < 0.5 ? 1 : -1;
                e.amp = r.r(0.8, 1.2);
                e.g[2] = 1.3;
                e.tilt = r.g() * 0.04;
                anchor(e, x, y);
                push(e);
                if (r.u() < 0.8) burst(r, x, y, clamp(hy * 0.25, 60, 105), 1.2, downwind);
                puffs(r, x - downwind * hy * 2.5, y, hy * 3, hy * 0.7, 0.6, 20);
              }
            }
            for (let i = 0; i < 3; i++)
              if (r.u() < pm * 0.6) {
                const x = cx + r.u() * CELL,
                  y = inb(r, 0.1),
                  hy = r.pw(160, 600, 2);
                const e = spr(L_PLUME1, r, x, y, hy, LY_FEAT, r.r(1, 1.6));
                e.fx = downwind;
                e.amp = r.r(0.6, 1.1);
                e.g[2] = 1.6;
                anchor(e, x, y);
                push(e);
              }
            if (b.u0 > 30 && r.u() < mix(0.45, 0.1, ss(10, 30, blat))) {
              const x = cx + r.u() * CELL,
                y = eqSide + H * w * 0.12,
                hy = r.r(450, 700) * (b.idx === 1 ? 2 : big);
              if (free(x - 1000, y, 1200, 300)) {
                const e = spr(L_HOT, r, x, y, hy, LY_BIG);
                flipC(e);
                e.g = [1, 0.5, 1, 1.4];
                anchor(e, x, y);
                push(e);
                maj.push([x, y, hy * 0.8, hy * 0.3]);
              }
            }
          } else if (r.u() < 0.5 * b.moist) {
            const x = cx + r.u() * CELL,
              y = inb(r, 0.2),
              hy = r.r(250, 450);
            if (free(x, y, 500, 300)) {
              const e = spr(L_PLUME, r, x, y, hy, LY_FEAT, 1.3);
              e.fx = downwind;
              e.g = [1, 1.2, 0.8, 1.2];
              e.p5 = 1;
              anchor(e, x, y);
              push(e);
              puffs(r, x, y, r.r(600, 1500), r.r(150, 350), 0.4, r.r(16, 26));
            }
          }
          if (r.u() < 0.45) {
            const e = mk(6, LY_TOP, r, cx + r.u() * CELL, inb(r, 0), r.r(2500, 6000), r.r(500, 1300));
            e.g = [r.r(1500, 3000), r.g() * 0.08, 0, 0];
            e.amp = r.r(0.3, 0.7);
            push(e);
          }
        }
      }
      return { E: E.subarray(0, Math.max(1, n) * 20), n, lay, lonMod };
    }
    function bins(P) {
      const ROWS = 256,
        rh = YSPAN / ROWS,
        info = new Uint32Array(ROWS * 2);
      let total = 0;
      const first = [];
      for (let r = 0; r < ROWS; r++) {
        const y = (r + 0.5) * rh - YSPAN / 2,
          nb = Math.max(8, Math.round((CIRC * Math.cos(y / R)) / 1000));
        info[r * 2] = total;
        info[r * 2 + 1] = nb;
        first.push(total);
        total += nb + 1;
      }
      const E = P.E,
        cnt = new Uint32Array(total + 1),
        each = (i, fn) => {
          const o = i * 20,
            hx = Math.abs(E[o + 4]),
            hy = Math.abs(E[o + 5]),
            c = Math.abs(E[o + 6]),
            s = Math.abs(E[o + 7]),
            sk = Math.abs(E[o + 16]) * hy;
          const ex = (hx + sk) * c + hy * s + 500,
            ey = hx * s + hy * c + sk * s + 500;
          const r0 = Math.max(0, Math.floor((E[o + 1] - ey + YSPAN / 2) / rh)),
            r1 = Math.min(ROWS - 1, Math.floor((E[o + 1] + ey + YSPAN / 2) / rh)),
            dt = ex / E[o + 2];
          for (let r = r0; r <= r1; r++) {
            const nb = info[r * 2 + 1],
              b0 = info[r * 2];
            let a = Math.floor((E[o] - dt) * nb),
              z = Math.floor((E[o] + dt) * nb);
            if (z - a >= nb) {
              a = 0;
              z = nb - 1;
            }
            for (let k = a; k <= z; k++) fn(b0 + (((k % nb) + nb) % nb));
          }
        };
      for (let i = 0; i < P.n; i++) each(i, (k) => cnt[k]++);
      const H = ROWS * 2,
        out = new Uint32Array(H + total + cnt.reduce((a, b) => a + b, 0));
      for (let r = 0; r < ROWS; r++) {
        out[r * 2] = H + info[r * 2];
        out[r * 2 + 1] = info[r * 2 + 1];
      }
      let acc = H + total;
      for (let k = 0; k < total; k++) {
        out[H + k] = acc;
        acc += cnt[k];
      }
      const fillAt = out.slice(H, H + total);
      for (let l = 5; l >= 0; l--)
        for (let i = 0; i < P.n; i++)
          if (P.lay[i] === l) {
            const code = ((l << 24) | i) >>> 0;
            each(i, (k) => {
              out[fillAt[k]++] = code;
            });
          }
      return out;
    }
    function toHalf(a) {
      const o = new Uint16Array(a.length),
        u = new Uint32Array(a.buffer, a.byteOffset, a.length);
      for (let i = 0; i < a.length; i++) {
        const x = u[i],
          s = (x >>> 16) & 0x8000,
          e = ((x >>> 23) & 255) - 112,
          m = (x >>> 13) & 1023;
        o[i] = e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | m;
      }
      return o;
    }
    //
    function rowNoise(y, per, sd) {
      const iy = Math.floor(y),
        fy = y - iy,
        v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const k = Math.imul(sd, 0x27d4eb2f) | 0,
        k0 = (Math.imul(iy, 0x85ebca77) + k) | 0,
        k1 = (Math.imul(iy + 1, 0x85ebca77) + k) | 0;
      const g0 = new Uint8Array(per),
        g1 = new Uint8Array(per);
      for (let a = 0; a < per; a++) {
        const q = Math.imul(a, 0x9e3779b1);
        g0[a] = h32((q + k0) | 0) & 255;
        g1[a] = h32((q + k1) | 0) & 255;
      }
      return (t) => {
        const x = t * per,
          ix = Math.floor(x),
          fx = x - ix,
          ex = fx - 1,
          ey = fy - 1,
          i0 = ix % per,
          i1 = (i0 + 1) % per;
        const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
          a = g0[i0],
          b = g0[i1],
          c = g1[i0],
          d = g1[i1];
        const p = GX[a] * fx + GY[a] * fy,
          q = GX[c] * fx + GY[c] * ey;
        const lo = p + (GX[b] * ex + GY[b] * fy - p) * u,
          hi = q + (GX[d] * ex + GY[d] * ey - q) * u;
        return 1.5 * (lo + (hi - lo) * v);
      };
    }
    function coarse(C, P, seed) {
      const W = 1024,
        H = 768,
        a = new Float32Array(W * H * 8);
      for (let j = 0; j < H; j++) {
        const y = YSPAN / 2 - ((j + 0.5) / H) * YSPAN,
          tb = C.at(y).turb;
        const fx = (sx, sy, ch) => rowNoise(y / sy + 9.1 * ch, sx, seed * 17 + ch),
          mod = (ch) => rowNoise(y / 2200 + ch * 5.3, 22, seed + ch);
        const f5 = fx(50, 4000, 5),
          f6 = fx(110, 2200, 6),
          f7 = fx(12, 6000, 7),
          f8 = fx(30, 4500, 8),
          f9 = fx(70, 2500, 9),
          f10 = fx(160, 1400, 10),
          f11 = fx(8, 5000, 11),
          f12 = fx(10, 4500, 12),
          f13 = fx(90, 1200, 13),
          f14 = fx(50, 600, 14),
          f15 = fx(70, 1500, 15),
          f16 = fx(200, 700, 16),
          m0 = mod(0),
          m3 = mod(3),
          m4 = mod(4);
        const amp = 0.6 + 0.8 * tb;
        for (let i = 0; i < W; i++) {
          const t = (i + 0.5) / W,
            o = (j * W + i) * 4,
            o2 = W * H * 4 + o;
          a[o] = 260 * f5(t) + 120 * f6(t) * amp;
          a[o + 1] = 350 * f7(t) + 250 * f8(t) + 180 * f9(t) + 70 * f10(t) * amp;
          a[o + 2] = 2.0 * (m0(t) * 0.8 + f11(t) * 0.9);
          a[o + 3] = 2.0 * (m3(t) * 0.8 + f12(t) * 0.9);
          a[o2] = 1.8 * m4(t);
          a[o2 + 1] = 2 * f13(t);
          a[o2 + 2] = 2 * f14(t);
          a[o2 + 3] = 2 * f15(t) + 1.2 * f16(t);
        }
      }
      return { W, H, a };
    }
    return {
      R,
      CIRC,
      YSPAN,
      clamp,
      mix,
      ss,
      Rng,
      fetchData,
      unpred,
      climate,
      place,
      bins,
      toHalf,
      coarse,
      noise,
      L_FFR,
      L_OVALS,
    };
  }
  function wxLayout(device) {
    const V = GPUShaderStage.COMPUTE,
      sb = { buffer: { type: 'read-only-storage' } },
      tx = { texture: {} },
      ta = { texture: { viewDimension: '2d-array' } };
    return device.createBindGroupLayout({
      entries: [
        { buffer: {} },
        sb,
        sb,
        sb,
        tx,
        tx,
        tx,
        ta,
        ta,
        tx,
        { sampler: {} },
        { sampler: {} },
        tx,
        { sampler: {} },
        ta,
        ta,
      ].map((e, binding) => ({ binding, visibility: V, ...e })),
    });
  }
  async function loadWeather(device, baseUrl, seed, region, { deferMips = false, layout } = {}) {
    const X = wxEngine();
    const t0 = performance.now();
    const marks = {};
    const mark = (k) => (marks[k] = Math.round(performance.now() - t0));
    seed = seed >>> 0 || 1;
    if (!region || !region.center) region = { center: [0, Math.sin(0.5934), Math.cos(0.5934)], halfAngle: 0.38 };
    const owned = [],
      keep = (o) => (owned.push(o), o),
      TU = GPUTextureUsage;
    const { hdr, body } = await X.fetchData(new URL('assets/weather-events.bin', baseUrl));
    mark('fetch');
    const all = [...hdr.tiles.flat(), ...hdr.strips.flat(), ...hdr.sprites.flatMap((s) => s.p)];
    for (const p of all) X.unpred(body, p);
    mark('decode');
    //
    const later = !!deferMips,
      deferred = [];
    const usage = TU.TEXTURE_BINDING | TU.COPY_DST | (later ? TU.STORAGE_BINDING : 0);
    const downF = (a, w, h) => {
      const W = w >> 1,
        H = h >> 1,
        o = new Float32Array(W * H * 4),
        R = w * 4;
      for (let j = 0, k = 0; j < H; j++)
        for (let i = j * 2 * R, end = i + R; i < end; i += 8, k += 4)
          for (let c = 0; c < 4; c++) {
            const q = i + c;
            o[k + c] = (a[q] + a[q + 4] + a[q + R] + a[q + R + 4]) * 0.25;
          }
      return o;
    };
    const down8 = (a, w, h, n) => {
      const W = w >> 1,
        H = (h >> 1) * n,
        o = new Uint8Array(W * H * 4),
        R = w * 4;
      for (let j = 0, k = 0; j < H; j++)
        for (let i = j * 2 * R, end = i + R; i < end; i += 8, k += 4)
          for (let c = 0; c < 4; c++) {
            const q = i + c;
            o[k + c] = (a[q] + a[q + 4] + a[q + R] + a[q + R + 4] + 2) >> 2;
          }
      return o;
    };
    const makeTex = (w, h, layers, fmt, mips, data, bpp) => {
      const t = keep(device.createTexture({ size: [w, h, layers], format: fmt, mipLevelCount: mips, usage }));
      const up = (m) =>
        device.queue.writeTexture(
          { texture: t, mipLevel: m },
          bpp === 8 ? X.toHalf(data) : data,
          { bytesPerRow: w * bpp, rowsPerImage: h },
          [w, h, layers],
        );
      up(0);
      if (later && bpp === 4) {
        deferred.push(t);
        return t;
      }
      for (let m = 1; m < mips; m++) {
        data = bpp === 8 ? downF(data, w, h) : down8(data, w, h, layers);
        w >>= 1;
        h >>= 1;
        up(m);
      }
      return t;
    };
    const lut8 = (p, lo, hi) => {
      const L = new Uint8Array(256);
      for (let i = 0; i <= p[5]; i++)
        L[i] = Math.round(X.clamp((p[3] + ((p[4] - p[3]) * i) / p[5] - lo) / (hi - lo)) * 255);
      return L;
    };
    const lutF = (p) => {
      const L = new Float32Array(256);
      for (let i = 0; i <= p[5]; i++) L[i] = p[3] + ((p[4] - p[3]) * i) / p[5];
      return L;
    };
    //
    const fillCh = (dst, base, W, H, c, p, L, wrapY) => {
      const pw = p[1],
        ph = p[2];
      if (pw === W && ph === H) {
        for (let k = 0; k < W * H; k++) dst[base + k * 4 + c] = L[body[p[0] + k]];
        return;
      }
      const xi = new Int32Array(W * 2),
        xu = new Float32Array(W);
      for (let i = 0; i < W; i++) {
        const f = ((i + 0.5) * pw) / W - 0.5 + pw,
          I = Math.floor(f);
        xu[i] = f - I;
        xi[2 * i] = I % pw;
        xi[2 * i + 1] = (I + 1) % pw;
      }
      for (let j = 0; j < H; j++) {
        let f = ((j + 0.5) * ph) / H - 0.5;
        if (wrapY) f += ph;
        else f = X.clamp(f, 0, ph - 1);
        const J = Math.floor(f),
          v = f - J;
        const r0 = p[0] + (J % ph) * pw,
          r1 = p[0] + (wrapY ? (J + 1) % ph : Math.min(ph - 1, J + 1)) * pw;
        let o = base + j * W * 4 + c;
        for (let i = 0; i < W; i++, o += 4) {
          const a = xi[2 * i],
            b = xi[2 * i + 1],
            u = xu[i];
          dst[o] =
            ((L[body[r0 + a]] * (1 - u) + L[body[r0 + b]] * u) * (1 - v) +
              (L[body[r1 + a]] * (1 - u) + L[body[r1 + b]] * u) * v +
              0.5) |
            0;
        }
      }
    };
    const tsz = hdr.tiles[0][0][1];
    const tileData = (list, W) => {
      const d = new Uint8Array(W * W * 4 * list.length);
      list.forEach((t, i) => t.forEach((p, c) => fillCh(d, i * W * W * 4, W, W, c, p, lut8(p, -3.2, 3.2), true)));
      return d;
    };
    const nw = hdr.tiles[3][0][1];
    const tT = makeTex(tsz, tsz, 3, 'rgba8unorm', 10, tileData(hdr.tiles.slice(0, 3), tsz), 4);
    const tN = makeTex(nw, nw, 1, 'rgba8unorm', 9, tileData([hdr.tiles[3]], nw), 4);
    //
    const sw = hdr.strips[0][0][1],
      shh = hdr.strips[0][0][2],
      ns = hdr.strips.length;
    const SD = new Uint8Array(sw * shh * 4 * ns),
      fw = sw / 4,
      fh = shh / 4,
      SF = new Uint8Array(fw * fh * 4 * ns);
    hdr.strips.forEach((s, i) => {
      const rg = [
        [-3.2, 3.2],
        [-3.2, 3.2],
        [0, 2],
        [-3.2, 3.2],
        [-1.5, 1.5],
        [-1.5, 1.5],
        [0, 1],
      ];
      for (let c = 0; c < 4; c++) fillCh(SD, i * sw * shh * 4, sw, shh, c, s[c], lut8(s[c], ...rg[c]), false);
      for (let c = 4; c < 7; c++) fillCh(SF, i * fw * fh * 4, fw, fh, c - 4, s[c], lut8(s[c], ...rg[c]), false);
    });
    const tSt = makeTex(sw, shh, ns, 'rgba8unorm', 9, SD, 4),
      tSF = makeTex(fw, fh, ns, 'rgba8unorm', 7, SF, 4);
    mark('tiles');
    //
    const AW = 4096,
      PAD = 32,
      al = (v) => Math.ceil(v / 32) * 32;
    const rects = hdr.sprites.map((s, i) => ({ i, w: s.p[0][1], h: s.p[0][2] })).sort((a, b) => b.h - a.h);
    let cx = PAD,
      cy = PAD,
      sh = 0;
    for (const r of rects) {
      if (cx + r.w + PAD > AW) {
        cx = PAD;
        cy += al(sh) + PAD;
        sh = 0;
      }
      r.x = cx;
      r.y = cy;
      cx += al(r.w) + PAD;
      sh = Math.max(sh, r.h);
    }
    const AH = Math.ceil((cy + sh + PAD) / 64) * 64;
    const A = new Uint8Array(AW * AH * 4);
    for (let k = 0; k < A.length; k += 4) {
      A[k] = 128;
      A[k + 1] = 128;
    }
    const BW = AW / 2,
      BH = AH / 2,
      B = new Float32Array(BW * BH * 4),
      Cc = new Uint8Array(BW * BH * 4);
    const S = new Float32Array((rects.length + 256) * 4);
    const put8 = (dst, W, x, y, w, h, c, p, L) => {
      const pw = p[1],
        ph = p[2];
      if (pw === w) {
        for (let j = 0; j < h; j++) {
          const row = p[0] + j * w,
            o = ((y + j) * W + x) * 4 + c;
          for (let i = 0; i < w; i++) dst[o + i * 4] = L[body[row + i]];
        }
        return;
      }
      for (let j = 0; j < h; j++) {
        const fy = X.clamp(((j + 0.5) * ph) / h - 0.5, 0, ph - 1.001),
          Y = fy | 0,
          v = fy - Y,
          r0 = p[0] + Y * pw;
        let o = ((y + j) * W + x) * 4 + c;
        for (let i = 0; i < w; i++, o += 4) {
          const fx = X.clamp(((i + 0.5) * pw) / w - 0.5, 0, pw - 1.001),
            Xx = fx | 0,
            u = fx - Xx,
            k = r0 + Xx;
          dst[o] =
            ((L[body[k]] * (1 - u) + L[body[k + 1]] * u) * (1 - v) +
              (L[body[k + pw]] * (1 - u) + L[body[k + pw + 1]] * u) * v +
              0.5) |
            0;
        }
      }
    };
    const putF = (x, y, w, h, c, p) => {
      const L = lutF(p),
        pw = p[1],
        ph = p[2];
      for (let j = 0; j < h; j++) {
        const fy = X.clamp(((j + 0.5) * ph) / h - 0.5, 0, ph - 1.001),
          Y = fy | 0,
          v = fy - Y;
        for (let i = 0; i < w; i++) {
          const fx = X.clamp(((i + 0.5) * pw) / w - 0.5, 0, pw - 1.001),
            Xx = fx | 0,
            u = fx - Xx,
            k = p[0] + Y * pw + Xx;
          B[((y + j) * BW + x + i) * 4 + c] =
            (L[body[k]] * (1 - u) + L[body[k + 1]] * u) * (1 - v) +
            (L[body[k + pw]] * (1 - u) + L[body[k + pw + 1]] * u) * v;
        }
      }
    };
    const ranges = [
      [-2.5, 2.5],
      [-2.5, 2.5],
      [0, 2],
      [0, 2],
    ];
    const lib = [];
    for (let l = 0; l < 11; l++) lib.push([]);
    for (const r of rects) {
      const s = hdr.sprites[r.i],
        p = s.p;
      for (let c = 0; c < 4; c++) put8(A, AW, r.x, r.y, r.w, r.h, c, p[c], lut8(p[c], ...ranges[c]));
      const bx = r.x / 2,
        by = r.y / 2,
        bw = r.w / 2,
        bh = r.h / 2;
      putF(bx, by, bw, bh, 0, p[4]);
      putF(bx, by, bw, bh, 1, p[5]);
      putF(bx, by, bw, bh, 2, p[8]);
      putF(bx, by, bw, bh, 3, p[9]);
      put8(Cc, BW, bx, by, bw, bh, 0, p[6], lut8(p[6], 0, 1.2));
      put8(Cc, BW, bx, by, bw, bh, 1, p[7], lut8(p[7], 0, 1));
      put8(Cc, BW, bx, by, bw, bh, 2, p[10], lut8(p[10], 0, 2));
      put8(Cc, BW, bx, by, bw, bh, 3, p[11], lut8(p[11], 0, 1));
      S.set([r.x / AW, r.y / AH, r.w / AW, r.h / AH], r.i * 4);
      const e = { id: r.i, asp: r.w / r.h, ax: s.ax, ay: s.ay, spots: [], v: s.v };
      if (s.l === X.L_FFR) {
        const q = p[2],
          L = lutF(q),
          rr = new X.Rng(r.i + 5);
        let mx = q[4];
        for (let t = 0; t < 3000 && e.spots.length < 24; t++) {
          const u = rr.r(0.15, 0.85),
            v = rr.r(0.2, 0.8);
          if (L[body[q[0] + ((v * q[2]) | 0) * q[1] + ((u * q[1]) | 0)]] > mx * 0.3)
            e.spots.push([u * 2 - 1, v * 2 - 1]);
        }
      }
      lib[s.l][s.v] = e;
    }
    lib.white = lib[X.L_OVALS].filter((e) => (7000 + 2 * 97 + e.v + 1) % 3 === 0);
    if (!lib.white.length) lib.white = lib[X.L_OVALS];
    const tA = makeTex(AW, AH, 1, 'rgba8unorm', 6, A, 4),
      tB = makeTex(BW, BH, 1, 'rgba16float', 5, B, 8),
      tC = makeTex(BW, BH, 1, 'rgba8unorm', 5, Cc, 4);
    mark('atlas');
    const C = X.climate(seed);
    S.set(C.strip, rects.length * 4);
    const P = X.place(C, lib, seed, region);
    mark('place');
    const BN = X.bins(P);
    mark('bins');
    const G = X.coarse(C, P, seed);
    mark('coarse');
    const tG = keep(
      device.createTexture({ size: [G.W, G.H, 2], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST }),
    );
    device.queue.writeTexture({ texture: tG }, X.toHalf(G.a), { bytesPerRow: G.W * 8, rowsPerImage: G.H }, [
      G.W,
      G.H,
      2,
    ]);
    const K = new Float32Array(C.N * 16);
    C.prof.forEach((a, i) => K.set(a, i * C.N * 4));
    const tK = keep(
      device.createTexture({ size: [C.N, 4], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST }),
    );
    device.queue.writeTexture({ texture: tK }, X.toHalf(K), { bytesPerRow: C.N * 8 }, [C.N, 4]);
    const buf = (d, u = GPUBufferUsage.STORAGE) => {
      const b = keep(
        device.createBuffer({ size: Math.ceil(d.byteLength / 16) * 16, usage: u | GPUBufferUsage.COPY_DST }),
      );
      device.queue.writeBuffer(b, 0, d);
      return { buffer: b };
    };
    const rs = new X.Rng(seed + 404);
    const U = new Float32Array([
      wxTune.k0,
      wxTune.kg,
      wxTune.kb,
      wxTune.tau,
      wxTune.tg,
      wxTune.relief,
      wxTune.strip,
      rects.length,
      wxTune.grain,
      wxTune.fresh,
      wxTune.clear,
      wxTune.ev,
      rs.u(),
      rs.u(),
      C.strip.length / 12,
      0,
    ]);
    const f = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
    const sC = device.createSampler(f),
      sR = device.createSampler({ ...f, addressModeU: 'repeat', addressModeV: 'repeat' });
    const bindLayout = layout || wxLayout(device);
    const res = [
      buf(U, GPUBufferUsage.UNIFORM),
      buf(P.E),
      buf(BN),
      buf(S),
      tA.createView(),
      tB.createView(),
      tC.createView(),
      tT.createView({ dimension: '2d-array' }),
      tG.createView({ dimension: '2d-array' }),
      tK.createView(),
      sC,
      sR,
      tN.createView(),
      device.createSampler({ ...f, addressModeU: 'repeat' }),
      tSt.createView({ dimension: '2d-array' }),
      tSF.createView({ dimension: '2d-array' }),
    ];
    const bindGroup = device.createBindGroup({
      layout: bindLayout,
      entries: res.map((resource, binding) => ({ binding, resource })),
    });
    await device.queue.onSubmittedWorkDone();
    mark('done');
    if (globalThis.wxDebug)
      globalThis.wxDebug({
        marks,
        events: P.n,
        bins: BN.length,
        atlas: [AW, AH],
        mb: Math.round(
          ((A.length + B.length * 2 + Cc.length) * 1.33) / 1e6 + (P.E.byteLength + BN.byteLength) / 1e6 + 50,
        ),
      });
    return {
      bindLayout,
      bindGroup,
      deferred,
      dispose() {
        owned.forEach((o) => o.destroy());
      },
    };
  }
  return { WEATHER_WGSL, loadWeather, wxLayout: wxLayout };
})();
const SH = {
  common: `
const PI = 3.14159265;
const R0 = 58000.0;
const ATOP = 480.0;
struct U {
  right: vec4f, up: vec4f, fwd: vec4f,   //                                                         
  obs: vec4f,      //                                
  sun: vec4f,      //                   
  domeA: vec4f, domeB: vec4f,   //                                                                  
  capC: vec4f, capX: vec4f, capY: vec4f,  //                                         
  rings: vec4f,    //                            
  misc: vec4f,     //                                                            
  look: vec4f,     //                                      
  look2: vec4f,    //                                            
  res: vec4f,      //                                                             
  jit: vec4f,      //                              
  tile: vec4f,     //                                   
  tone: vec4f,     //                                                         
  tone2: vec4f,    //                                                            
};
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5)); }
//              
fn domeX(b: f32, inside: bool) -> f32 {
  if (inside) { let m = sqrt(max(0.0, 1.0 - (b / R0) * (b / R0))); return 0.5 * (1.0 - pow(m, 0.6)); }
  return 0.5 + 0.5 * pow(sat((b - R0) / ATOP), 0.5);
}
fn domeB(x: f32) -> f32 {
  if (x < 0.5) { let m = pow(1.0 - 2.0 * x, 1.0 / 0.6); return R0 * sqrt(max(0.0, 1.0 - m * m)); }
  let t = 2.0 * x - 1.0; return R0 + ATOP * t * t;
}
fn domeY(phi: f32) -> f32 { return sqrt(sat(phi / PI)); }
//                                                                
fn capToAngle(m: f32) -> f32 { let f = u.capX.w; return u.capC.w * m * f / (1.0 - (1.0 - f) * m); }
fn angleToCap(th: f32) -> f32 { let f = u.capX.w; let t = th / u.capC.w; return t / (f + (1.0 - f) * t); }
fn capCoord(n: vec3f) -> vec2f {
  let x = dot(n, u.capX.xyz); let y = dot(n, u.capY.xyz); let l = length(vec2f(x, y));
  let th = atan2(l, dot(n, u.capC.xyz));
  return vec2f(x, y) / max(l, 1e-9) * angleToCap(th);
}
fn capNormal(s: vec2f) -> vec3f {
  let m = length(s); let th = capToAngle(min(m, 1.45));
  let d = (u.capX.xyz * s.x + u.capY.xyz * s.y) / max(m, 1e-9);
  return u.capC.xyz * cos(th) + d * sin(th);
}
fn tileE(c: vec3f) -> vec3f { return normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(c.y) > 0.999), c)); }
fn tileCoord(n: vec3f, t: vec4f) -> vec2f { let e = tileE(t.xyz); let nn = cross(t.xyz, e); let z = dot(n, t.xyz); if (z <= 0.0) { return vec2f(9.0); } return vec2f(dot(n, e), -dot(n, nn)) / (z * t.w); }
fn tileN(s: vec2f, t: vec4f) -> vec3f { let e = tileE(t.xyz); let nn = cross(t.xyz, e); return normalize(t.xyz + (e * s.x - nn * s.y) * t.w); }
fn equi(n: vec3f) -> vec2f { return vec2f(atan2(n.x, n.z) / (2.0 * PI) + 0.5, acos(clamp(n.y, -1.0, 1.0)) / PI); }
fn equiN(uv: vec2f) -> vec3f { let lo = (uv.x - 0.5) * 2.0 * PI; let c = uv.y * PI; return vec3f(sin(lo) * sin(c), cos(c), cos(lo) * sin(c)); }
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn h3(p: vec3f) -> f32 { let i = bitcast<vec3u>(vec3i(floor(p))); return f32(pcg(i.x ^ pcg(i.y ^ pcg(i.z)))) / 4294967295.0; }
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3f(1, 0, 0)), w.x), mix(h3(i + vec3f(0, 1, 0)), h3(i + vec3f(1, 1, 0)), w.x), w.y),
             mix(mix(h3(i + vec3f(0, 0, 1)), h3(i + vec3f(1, 0, 1)), w.x), mix(h3(i + vec3f(0, 1, 1)), h3(i + vec3f(1, 1, 1)), w.x), w.y), w.z);
}
fn faceDir(f: u32, uv: vec2f) -> vec3f {
  switch f { case 0u: { return vec3f(1, -uv.y, -uv.x); } case 1u: { return vec3f(-1, -uv.y, uv.x); } case 2u: { return vec3f(uv.x, 1, uv.y); }
    case 3u: { return vec3f(uv.x, -1, -uv.y); } case 4u: { return vec3f(uv.x, -uv.y, 1); } default: { return vec3f(-uv.x, -uv.y, -1); } }
}
`,
  dome: `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var msTab: texture_2d<f32>;
@group(0) @binding(2) var deckSamp: sampler;
@group(0) @binding(3) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var o1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var deckTex: texture_3d<f32>;
@group(0) @binding(6) var airCoupling: texture_2d<f32>;

fn msAt(h: f32, mu: f32) -> vec3f {
  let x = 0.5 + 0.5 * sign(mu) * sqrt(abs(mu)); let y = sqrt(sat(h / 300.0));
  return textureSampleLevel(msTab, deckSamp, vec2f((x * 31.0 + 0.5) / 32.0, (y * 15.0 + 0.5) / 16.0), 0.0).rgb;
}
fn sunT(h: f32, mu: f32) -> vec3f {
  let r = R0 + h;
  if (mu >= 0.0) { return airTransmittance(h, mu); }
  let h0 = h - r * mu * mu / (1.0 + sqrt(max(1.0 - mu * mu, 0.0)));
  let w = max(u.sun.w, 0.002) * sqrt(max(2.0 * R0 * h, 1.0));
  let vis = smoothstep(-w, w, h0);
  if (vis <= 0.0) { return vec3f(0); }
  let hh = max(h0, 0.5);
  let mm = -sqrt(max(0.0, 1.0 - ((R0 + hh) / (R0 + max(h, hh))) * ((R0 + hh) / (R0 + max(h, hh)))));
  return vis * airTransmittance(max(h, hh), mm * 0.9999);
}
fn warmA(a: vec3f, k: f32) -> vec3f { return mix(a, lum(a) * vec3f(1.06, 1.0, 0.92), k); }
fn warmSun(mu0: f32) -> vec3f { return mix(vec3f(1.0), vec3f(1.18, 0.98, 0.76), u.tone.z * (1.0 - smoothstep(0.0, 0.3, mu0))); }
@compute @workgroup_size(8, 8)
fn dome(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(o0); if (g.x >= n.x || g.y >= n.y) { return; }
  let half = n.x / 2u;
  var x: f32; let inside = g.x < half;
  if (inside) { x = 0.49995 * f32(g.x) / f32(half - 1u); } else { x = 0.5 + 0.5 * f32(g.x - half) / f32(half - 1u); }
  let b = domeB(x);
  let ty = f32(g.y) / f32(n.y - 1u); let phi = ty * ty * PI;
  let D = u.obs.w; let toC = -u.obs.xyz / D;
  let side = cos(phi) * u.domeA.xyz + sin(phi) * u.domeB.xyz;
  let sb = b / D; let d = toC * sqrt(max(0.0, 1.0 - sb * sb)) + side * sb;
  let L = u.sun.xyz; let cs = dot(d, L);
  let ph = airPhase(cs); let fwd = airHG(0.75, cs);
  let RT = R0 + ATOP;
  let chordH = sqrt(max(0.0, (RT - b) * (RT + b)));
  let tm = sqrt(max(0.0, (D - b) * (D + b)));
  var t1 = chordH; if (inside) { t1 = -sqrt(max(0.0, (R0 - b) * (R0 + b))); }
  let t0 = -chordH;
  let o = u.obs.xyz;
  let hz = u.look.z;
  var wMarch = 1.0; var G = vec3f(0); var B = vec3f(0);
  var mu0 = 0.0; var mu = 0.0;
  if (inside) {
    let nn = normalize(o + d * (tm + t1)); mu0 = dot(nn, L); mu = dot(nn, -d);
    let rf = vec3f(0.691, 0.659, 0.526); let cph = -cs;
    let dk = deckIF(0.5, 0.6, mu0, mu, cph);
    let resp = dk / rf;
    //                                                                                  
    let m0 = max(mu0, 1e-4); let mm = max(mu, 0.03);
    let mn = pow(vec3f(m0), vec3f(1.0, 0.97, 0.93)) * pow(vec3f(mm), vec3f(0.0, -0.03, -0.07)) * step(1e-4, mu0);
    let rl = lum(dk) / lum(rf);
    let rc = mix(vec3f(rl), resp, u.look2.x) ;
    //                                                                    
    var rsp = mix(mn, rc, u.look2.w); rsp *= min(1.0, 1.5 * m0 / max(lum(rsp), 1e-5));
    G = airOverDeck(rsp, rsp, mu0, mu, cph, 1.0); B = airOverDeck(vec3f(0), vec3f(0), mu0, mu, cph, 1.0); G = (G - B) / PI; B = B / PI;
    //                                                                                           
    let tot = G * rf + B;
    let keep = mix(0.35, 0.9, 1.0 - smoothstep(0.1, 0.55, mu)) * hz;
    let bw = mix(B, lum(B) * vec3f(1.03, 1.0, 0.96), 0.35) * keep;
    G = max(tot - bw, vec3f(0)) / rf; B = bw;
    G *= warmSun(mu0); B *= warmSun(mu0);
    wMarch = 1.0 - smoothstep(0.02, 0.16, mu);
    wMarch = max(wMarch, 1.0 - smoothstep(-0.02, 0.08, mu0));
    if (wMarch <= 0.0) { textureStore(o0, vec2i(g.xy), vec4f(B, 1)); textureStore(o1, vec2i(g.xy), vec4f(G, 1)); return; }
  }
  let N = select(48, 16, inside);
  var T = vec3f(1.0); var A = vec3f(0.0); var F = vec3f(0.0);
  for (var i = 0; i < N; i++) {
    let a0 = f32(i) / f32(N); let a1 = f32(i + 1) / f32(N);
    var s0: f32; var s1: f32;
    if (inside) { s0 = t1 - (t1 - t0) * (1.0 - a0) * (1.0 - a0); s1 = t1 - (t1 - t0) * (1.0 - a1) * (1.0 - a1); }
    else { let q0 = 2.0 * a0 - 1.0; let q1 = 2.0 * a1 - 1.0; s0 = chordH * q0 * abs(q0); s1 = chordH * q1 * abs(q1); }
    let ds = s1 - s0; let p = o + d * (tm + 0.5 * (s0 + s1));
    let r = length(p); let h = max(r - R0, 0.0); let ms_ = dot(p, L) / r;
    let a = airDensity(h);
    let sr = AIR_S0 * a.x; let s1v = AIR_S1 * a.y * hz; let s2v = AIR_S2 * a.z * hz;
    let ext = AIR_E0 * a.x + (AIR_E1 * a.y + AIR_E2 * a.z) * hz;
    let S = sunT(h, ms_);
    let st = exp(-ext * ds);
    let w = T * (1.0 - st) / max(ext, vec3f(1e-9));
    var L1 = (sr * ph.x + s1v * (0.21 * airHG(-0.33, cs))) * S + (sr + s1v + s2v) * msAt(h, ms_) * u.look2.z;
    A += w * L1;
    F += w * (s1v * 0.79 + s2v * (ph.z / fwd)) * S;
    T *= st;
  }
  if (inside) {
    //                                                    
    let resp = G;
    let tw = smoothstep(0.0, 0.16, mu);
    let Gm = mix(resp * mix(T, vec3f(lum(T)), 0.5), resp, tw);
    let lim = 0.03; let la = lum(F * fwd); let Fc = F * fwd * min(1.0, lim / max(la, 1e-6) * (1.0 + log(1.0 + max(la / lim - 1.0, 0.0))));
    textureStore(o0, vec2i(g.xy), vec4f(mix(B, (warmA(A, 0.5) + Fc) * mix(vec3f(1.0), warmSun(0.0), 1.0 - smoothstep(0.3, 0.8, cs)), wMarch), 1));
    textureStore(o1, vec2i(g.xy), vec4f(Gm, 1));
    return;
  }
  { //                                                      
    let th = sqrt(max(2.0 - 2.0 * cs, 0.0)) * 57.3; let fl0 = lum(F) * fwd;
    let ceil_ = 0.006 * (1.0 - 0.5 * u.jit.w) + 0.014 / (1.0 + th * th / 30.0) + 0.02 / (1.0 + th * th / 4.0);
    let g_ = ceil_ / sqrt(ceil_ * ceil_ + fl0 * fl0);
    let rimW = smoothstep(0.2, 0.8, cs);
    F *= mix(1.0, g_ * 1.0, rimW);
    let fl = lum(F);
    F = mix(F, fl * mix(vec3f(1.25, 0.95, 0.7), vec3f(1.02, 1.0, 1.0), smoothstep(0.0, 120.0, b - R0)), rimW);
  }
  let warm = vec3f(1.06, 1.0, 0.9) * lum(A); A = mix(mix(A, warm, 0.5), warm, 0.4 * (1.0 - smoothstep(60.0, 200.0, b - R0)));
  { let th = sqrt(max(2.0 - 2.0 * cs, 0.0)) * 57.3; let la2 = max(lum(A), 1e-6); let c2 = 0.004 * (1.0 - 0.5 * u.jit.w) + 0.012 / (1.0 + th * th / 60.0);
    A = mix(A, lum(A) * vec3f(1.15, 0.98, 0.85) * (c2 / sqrt(c2 * c2 + la2 * la2)), smoothstep(0.2, 0.8, cs)); }
  A *= 1.0 - smoothstep(300.0, 470.0, b - R0); F *= 1.0 - smoothstep(300.0, 470.0, b - R0);
  textureStore(o0, vec2i(g.xy), vec4f(A, 1.0));
  textureStore(o1, vec2i(g.xy), vec4f(F, 1.0));
}
`,
  bake: `
@group(0) @binding(0) var<uniform> u: U;
struct Job { x: u32, y: u32, n: u32, mode: u32, tile: vec4f };
@group(0) @binding(1) var<uniform> job: Job;
@group(0) @binding(2) var wA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var wB: texture_storage_2d<rgba16float, write>;

//                                                                              
fn grade(a: vec3f, n: vec3f) -> vec3f { let l = max(lum(a), 1e-4); let k = u.look2.y; let s = u.jit.z;
  let l2 = 0.6 * pow(l / 0.6, k);
  var c = max(vec3f(0.0), (vec3f(l) + (a - l) * s) * (l2 / l));
  return c * u.tone.w; }
@compute @workgroup_size(8, 8)
fn bake(@builtin(global_invocation_id) g: vec3u) {
  let px = g.xy + vec2u(job.x, job.y);
  let dim = vec2f(textureDimensions(wA));
  let uv = (vec2f(px) + 0.5) / dim;
  var n: vec3f; var km: f32;
  if (job.mode == 0u) { n = equiN(uv); km = 2.0 * PI * R0 / dim.x; }
  else if (job.mode == 1u) {
    let s = uv * 2.0 - 1.0; n = capNormal(s);
    let f = u.capX.w; let m = min(length(s), 1.0); let dd = 1.0 - (1.0 - f) * m;
    km = u.capC.w * f / (dd * dd) * 2.0 / dim.x * R0;
  } else {
    n = tileN(uv * 2.0 - 1.0, job.tile); km = 2.0 * job.tile.w / dim.x * R0;
  }
  let w = weather(n, km);
  textureStore(wA, vec2i(px), vec4f(sqrt(clamp(grade(w.alb, n), vec3f(0.0), vec3f(1.0))), sat(w.haze)));
  textureStore(wB, vec2i(px), vec4f(w.h, w.op, 1.0, w.act));
}
`,
  light: `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var srcB: texture_2d<f32>;
@group(0) @binding(2) var srcA: texture_2d<f32>;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var oL: texture_storage_2d<rgba8unorm, write>;
struct Job { x: u32, y: u32, n: u32, mode: u32, tile: vec4f };
@group(0) @binding(5) var<uniform> job: Job;
@group(0) @binding(6) var srcC: texture_cube<f32>;
@group(0) @binding(7) var dst: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(8) var srcL: texture_2d_array<f32>;
//                                                                                

fn mapC(n: vec3f) -> vec2f { if (job.mode == 2u) { return tileCoord(n, job.tile); } return capCoord(n); }
//                                                                                             
fn light(g: vec3u) {
  let px = vec2i(g.xy + vec2u(job.x, job.y)); let dim = vec2f(textureDimensions(oL));
  let uv = (vec2f(px) + 0.5) / dim; let s = uv * 2.0 - 1.0;
  var n = capNormal(s); if (job.mode == 2u) { n = tileN(s, job.tile); } let L = u.sun.xyz; let mu0 = dot(n, L);
  let b0 = textureLoad(srcB, px, 0); let haze = textureLoad(srcA, px, 0).a;
  let k = u.look.x;
  let h0 = b0.x * k;
  var fac = 1.0; var vis = 1.0; var occ = 0.0;
  let toUV = 1.0 / dim;
  //                                                    
  let e = 0.0004;
  let tx = normalize(u.capX.xyz - n * dot(u.capX.xyz, n)); let ty = cross(n, tx);
  let c0 = mapC(n); let jx = (mapC(normalize(n + tx * e)) - c0) / e * 0.5; let jy = (mapC(normalize(n + ty * e)) - c0) / e * 0.5;
  //                              
  let r = max(2.0, 10.0 * length(jx) / R0 * dim.x); let du = vec2f(r, 0.0) * toUV; let dv = vec2f(0.0, r) * toUV;
  let hu = (textureSampleLevel(srcB, lin, uv + du, 0.0).x - textureSampleLevel(srcB, lin, uv - du, 0.0).x) * k;
  let hv = (textureSampleLevel(srcB, lin, uv + dv, 0.0).x - textureSampleLevel(srcB, lin, uv - dv, 0.0).x) * k;
  let guv = vec2f(hu, hv) / (2.0 * r * toUV);
  let gx = dot(guv, jx) / R0; let gy = dot(guv, jy) / R0;   //                
  let rel = 0.1 + 0.9 * b0.y;
  let lt = vec2f(dot(L, tx), dot(L, ty)); let ll = max(length(lt), 1e-5);
  if (mu0 > -0.03) {
    let m = max(mu0, 0.02); let ce = sqrt(max(0.0, 1.0 - m * m));
    let slope = -dot(vec2f(gx, gy), lt / ll);
    let nl = (m + slope * ce) / sqrt(1.0 + gx * gx + gy * gy);
    let lowW = mix(1.0, 0.35, smoothstep(0.15, 0.6, m));
    fac = clamp(1.0 + 0.5 * rel * lowW * (nl / max(m, 0.08) - 1.0), 0.45, 2.0);
    if (mu0 < 0.6) {
      let dirn = (jx * lt.x + jy * lt.y) / ll / R0;       //          
      let tanE = m / max(ce, 1e-3);
      let texel = 1.0 / (length(dirn) * dim.x);
      var d = max(texel, 1.0); var sh = 0.0;
      let maxH = 110.0 * k;
      for (var i = 0; i < 36; i++) {
        let rise = d * tanE + d * d / (2.0 * R0);
        if (h0 + rise > maxH) { break; }
        let q = textureSampleLevel(srcB, lin, uv + dirn * d, 0.0);
        let over = q.x * k - h0 - rise;
        let pen = 2.0 + d * u.sun.w * 2.0 + 0.15 * rise;
        sh = max(sh, smoothstep(-0.3 * pen, pen, over) * smoothstep(0.05, 0.6, q.y) * exp(-d / 900.0));
        d = d * 1.17 + texel * 0.5;
      }
      vis = 1.0 - sh * (0.75 - 0.3 * haze);
      fac = mix(fac, 1.0, 0.5 * haze);
    }
  }
  //                
  var avg = 0.0;
  for (var i = 0; i < 8; i++) { let a = f32(i) * 0.785; let rr = select(30.0, 90.0, (i & 1) == 0); avg += textureSampleLevel(srcB, lin, uv + (jx * cos(a) + jy * sin(a)) * rr / R0, 0.0).x * k; }
  occ = clamp(1.0 - max(avg / 8.0 - h0, 0.0) * 0.012, 0.7, 1.0);
  textureStore(oL, px, vec4f(fac * 0.4, vis, occ, b0.w));
}
fn mip(g: vec3u, gamma: bool) {
  let n = textureDimensions(oL); if (g.x >= n.x || g.y >= n.y) { return; }
  let p = vec2i(g.xy) * 2; var acc = vec4f(0.0); let hi = vec2i(textureDimensions(srcB)) - 1;
  for (var i = 0; i < 4; i++) { var c = textureLoad(srcB, min(p + vec2i(i & 1, i >> 1), hi), 0); if (gamma) { c = vec4f(c.rgb * c.rgb, c.a); } acc += c; }
  acc *= 0.25; if (gamma) { acc = vec4f(sqrt(acc.rgb), acc.a); }
  textureStore(oL, vec2i(g.xy), acc);
}
//                                                                                                                                   
fn cube(g: vec3u) {
  let n = textureDimensions(dst).x; if (g.x >= n || g.y >= n) { return; }
  let f = i32(g.z);
  if (job.mode <= 7u) {
    let strip = job.mode == 6u; let p = vec2i(g.xy) * 2 + vec2i(select(0, f * i32(n) * 2, strip), 0); let l = select(f, 0, strip);
    var acc = vec4f(0.0);
    for (var i = 0; i < 4; i++) { acc += textureLoad(srcL, p + vec2i(i & 1, i >> 1), l, 0); }
    acc *= 0.25;
    if (strip) { acc = vec4f(min(acc.rgb * job.tile.x, vec3f(job.tile.y)), 1.0); }
    textureStore(dst, vec2i(g.xy), f, acc); return;
  }
  let N = normalize(faceDir(g.z, (vec2f(g.xy) + 0.5) / f32(n) * 2.0 - 1.0));
  let ax = select(vec3f(1, 0, 0), vec3f(0, 1, 0), abs(N.x) > 0.9); let T = normalize(cross(ax, N)); let M = mat3x3f(T, cross(N, T), N);
  let irr = job.tile.x > 2.0; let a2 = job.tile.x * job.tile.x * job.tile.x * job.tile.x;
  var c = vec3f(0); var w = 0.0; let S = select(64u, 128u, irr);
  for (var i = 0u; i < S; i++) {
    let x = (f32(i) + 0.5) / f32(S);
    let ph = select(2.0 * PI * f32(reverseBits(i)) * 2.3283064e-10, f32(i) * 2.39996, irr);
    let ct = select(sqrt((1.0 - x) / (1.0 + (a2 - 1.0) * x)), sqrt(1.0 - x), irr);
    let st = select(sqrt(1.0 - ct * ct), sqrt(x), irr);
    var L = M * vec3f(st * cos(ph), st * sin(ph), ct); var lod = 3.0; var nl = 1.0;
    if (!irr) {
      L = reflect(-N, L); nl = dot(N, L);
      let dd = ct * ct * (a2 - 1.0) + 1.0; let pdf = a2 / (PI * dd * dd) / 4.0;
      lod = max(0.0, 0.5 * log2(1.0 / (64.0 * pdf) / (4.0 * PI / (6.0 * 128.0 * 128.0))) + 1.0);
    }
    if (nl > 0.0) { c += textureSampleLevel(srcC, lin, L, lod).rgb * nl; w += nl; }
  }
  textureStore(dst, vec2i(g.xy), f, vec4f(c / w * select(1.0, PI, irr), 1.0));
}
@compute @workgroup_size(8, 8)
fn aux(@builtin(global_invocation_id) g: vec3u) {
  if (job.mode < 4u) { light(g); } else if (job.mode < 6u) { mip(g, job.mode == 5u); } else { cube(g); }
}
`,
  main: `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var dome0: texture_2d<f32>;
@group(0) @binding(3) var dome1: texture_2d<f32>;
@group(0) @binding(5) var limbT: texture_2d<f32>;
@group(0) @binding(6) var gloA: texture_2d<f32>;
@group(0) @binding(7) var repS: sampler;
@group(0) @binding(8) var capA: texture_2d<f32>;
@group(0) @binding(9) var capL: texture_2d<f32>;
@group(0) @binding(10) var aniso: sampler;
@group(0) @binding(11) var rsT: texture_2d<f32>;
@group(0) @binding(12) var detA: texture_2d<f32>;
@group(0) @binding(13) var detL: texture_2d<f32>;

fn domeUV(b: f32, inside: bool, y: f32) -> vec2f {
  let x = domeX(b, inside); let h = 256.0;
  var t = select((x - 0.5) * 2.0, min(x, 0.5) * 2.0, inside);
  let col = select(h, 0.0, inside) + clamp(t, 0.0, 1.0) * (h - 1.0) + 0.5;
  return vec2f(col / 512.0, (y * 127.0 + 0.5) / 128.0);
}
fn limb(a: f32) -> vec4f {
  if (a >= 560.0) { return vec4f(1, 1, 1, 0); }
  return textureSampleLevel(limbT, lin, vec2f(sqrt(max(a, 0.0) / 560.0), 0.5), 0.0);
}
struct Atm { L: vec3f, G: vec3f };
fn atmos(b: f32, inside: bool, y: f32, cs: f32) -> Atm {
  let uv = domeUV(b, inside, y); var o: Atm;
  o.L = textureSampleLevel(dome0, lin, uv, 0.0).rgb; o.G = textureSampleLevel(dome1, lin, uv, 0.0).rgb;
  if (!inside) { o.L += o.G * hg(cs, 0.75);
    if (b < R0 + 70.0 && cs > 0.2) { //                                     
      let u2 = domeUV(R0 + 70.0, false, y); let hi = textureSampleLevel(dome0, lin, u2, 0.0).rgb + textureSampleLevel(dome1, lin, u2, 0.0).rgb * hg(cs, 0.75);
      o.L = mix(o.L, max(o.L, hi * (1.0 + 0.15 * (1.0 - (b - R0) / 70.0))), smoothstep(0.2, 0.8, cs)); }
    o.G = limb(b - R0).rgb; }
  return o;
}
//                                                    
fn ringR(r: f32) -> f32 { return 1.1 + (r / R0 - u.rings.x) / (u.rings.y - u.rings.x) * 1.3; }
fn ringK() -> f32 { return 1.3 / ((u.rings.y - u.rings.x) * R0); }
fn ringShadow(p: vec3f, foot: f32) -> f32 {
  let L = u.sun.xyz; if (u.rings.z < 0.5 || abs(L.y) < 1e-4) { return 1.0; }
  let t = -p.y / L.y; if (t <= 0.0) { return 1.0; }
  let q = p + L * t; let r = ringR(length(q.xz));
  //                                           
  let keepV = rngVis; rngVis = 0.0;
  let T = ringTrans(r, (foot + 2.0 * t * u.sun.w / max(abs(L.y), 0.08) * 0.5) * ringK(), L.y);
  rngVis = keepV; return T;
}
fn planetShadow(q: vec3f) -> vec3f {
  let L = u.sun.xyz; let t = -dot(q, L); if (t <= 0.0) { return vec3f(1.0); }
  let b = length(q + L * t) - R0; let w = max(t * u.sun.w, 30.0);
  if (b > 600.0 + w) { return vec3f(1.0); } if (b < -w) { return vec3f(0.0); }
  let v = smoothstep(-w, w, b - 20.0);
  return v * limb(max(b, w * 0.3 + 20.0)).rgb;
}
fn sunImg(d: vec3f, b: f32, toward: vec3f, pa: f32) -> vec3f {
  let rs = u.sun.w; let lb = limb(b - R0);
  if (lb.r <= 0.0 && lb.g <= 0.0) { return vec3f(0.0); }
  let dt = normalize(d + toward * tan(lb.a));
  let x = length(cross(dt, u.sun.xyz)); if (dot(dt, u.sun.xyz) < 0.0) { return vec3f(0.0); }
  let rr = max(rs, pa * 0.75); let e = rr / rs;
  let cov = sat((rr - x) / pa + 0.5);
  let rho = min(x / rr, 1.0); let mu = sqrt(max(0.0, 1.0 - rho * rho));
  let c = vec3f(0.712, 0.771, 0.846); let al = vec3f(0.625, 0.707, 0.830);
  let lim = (1.0 - c * (1.0 - pow(vec3f(mu), al))) / (1.0 - c + 2.0 * c / (al + 2.0));
  return lb.rgb * lim * cov / (e * e);
}
fn ringShine(n: vec3f) -> vec3f {
  let L = u.sun.xyz; let sx = normalize(vec2f(L.x, L.z) + vec2f(1e-6, 0)); let nx = normalize(n.xz + vec2f(1e-6, 0));
  let a = acos(clamp(dot(sx, nx), -1.0, 1.0)) / PI;
  let s = select(-1.0, 1.0, L.y >= 0.0);
  return textureSampleLevel(rsT, lin, vec2f(a, 0.5 - 0.5 * n.y * s), 0.0).rgb * u.look.w;
}
var<private> deckAlb: vec3f;
fn airLift(m: f32) -> f32 { return min(u.tone2.x, 1.3) * 0.6 * (1.0 - smoothstep(0.05, 0.5, m)) * smoothstep(-0.06, 0.06, m); }
const DECK_MS_FILL = 0.22;
fn shadeDeck(n: vec3f, d: vec3f, pixKm: f32, at: Atm, cheap: bool) -> vec3f {
  let mu = max(dot(n, -d), 0.0); let mu0 = dot(n, u.sun.xyz); let cs = dot(d, u.sun.xyz);
  //                         
  let tx = normalize(cross(n, d) + vec3f(1e-7)); let ty = cross(tx, n);
  let fa = pixKm / R0; let fb = fa / max(mu, 0.06);
  let s = capCoord(n); let m = length(s);
  var A: vec4f; var Lt = vec4f(0.4, 1.0, 1.0, 0.5);
  let wcap = 1.0 - smoothstep(0.97, 1.0, m);
  A = vec4f(0.0);
  //                                                                                   
  let blurKm = mix(60.0, 250.0, 1.0 - smoothstep(0.05, 0.5, mu));
  let glod = log2(max(sqrt(fa * fb) / (2.0 * PI) * f32(textureDimensions(gloA).x), 1.0));
  var S = textureSampleLevel(gloA, repS, equi(n), max(glod, log2(blurKm / (2.0 * PI * R0) * f32(textureDimensions(gloA).x)))).rgb;
  if (wcap < 1.0 || cheap) {
    //                                         
    A = textureSampleLevel(gloA, repS, equi(n), glod);
  }
  if (wcap > 0.0 && !cheap) {
    let uv = s * 0.5 + 0.5;
    let gx = (capCoord(normalize(n + tx * fa * 4.0)) - s) * 0.125;
    let gy = (capCoord(normalize(n + ty * fb * 4.0)) - s) * 0.125;
    var c = textureSampleGrad(capA, aniso, uv, gx, gy);
    let l = textureSampleGrad(capL, aniso, uv, gx, gy);
    let bl = log2(max(length(gx) / fa * (blurKm / R0) * u.capY.w, 1.0));
    S = mix(S, textureSampleLevel(capA, lin, uv, max(bl, log2(max(length(gx) * u.capY.w, 1.0)))).rgb, wcap);
    c = mix(A, c, wcap); A = c; Lt = mix(Lt, l, wcap);
  }
  let tl = u.tile;
  if (!cheap && tl.w > 0.0) {
    let q = tileCoord(n, tl); let e = max(abs(q.x), abs(q.y));
    let wt = 1.0 - smoothstep(0.85, 0.98, e);
    if (wt > 0.0) {
      let uv = q * 0.5 + 0.5;
      let gx = (tileCoord(normalize(n + tx * fa), tl) - q) * 0.5; let gy = (tileCoord(normalize(n + ty * fb), tl) - q) * 0.5;
      A = mix(A, textureSampleGrad(detA, aniso, uv, gx, gy), wt);
      Lt = mix(Lt, textureSampleGrad(detL, aniso, uv, gx, gy), wt);
    }
  }
  var alb = A.rgb * A.rgb;
  let calm = select(sat(u.domeB.w), 0.0, cheap);
  let ls = select(min(u.tone2.x, 1.3), 0.0, cheap); let dl = select(sat(u.tone.x), 0.0, cheap);
  //                                                                   
  let sideW = 1.0 - smoothstep(0.0, 0.6, -dot(normalize(u.obs.xyz), u.sun.xyz));
  let path = 1.0 / max(mu, 0.04) + 0.25 / max(mu0, 0.08);
  let diff = min(0.7, (1.0 - exp(-(0.035 + 0.05 * A.a) * u.look.z * max(path - 1.0, 0.0))) );
  alb = mix(alb, S * S, diff);
  var fac = Lt.r * 2.5;
  let p = n * R0;
  var col = vec3f(0.0);
  let sh = ringShadow(p, pixKm);
  if (mu0 > 0.0) {
    let direct = DECK_MS_FILL * Lt.b + (1.0 - DECK_MS_FILL) * Lt.g * fac;
    col = at.G * alb * direct * sh;
    if (calm > 0.0) {
      //                                                               
      let dv = (direct - 1.0) * mix(1.0, 0.3, calm);
      let hue = mix(vec3f(1.0), vec3f(0.8, 1.0, 1.35), calm * sat(-dv * 8.0));
      col = at.G * alb * max(1.0 + dv * hue, vec3f(0.3)) * sh;
    }
  }
  deckAlb = alb;
  if (dl > 0.0 && mu0 > 0.0) {
    //                                                     
    let w = dl * sideW;
    let broad = textureSampleLevel(gloA, repS, equi(n), 5.5).rgb;
    col = mix(col, at.G * mix(broad * broad, vec3f(0.6, 0.58, 0.52), 0.5) * sh, 0.45 * w * (1.0 - smoothstep(0.0, 0.4, mu)));
    col *= 1.0 - 0.3 * w * (1.0 - smoothstep(0.0, 0.6, mu));
  }
  if (u.tone.y > 0.0 && mu0 > 0.0) {
    //                                             
    let v = min(0.75, (1.0 - exp(-0.05 * u.tone.y * (1.0 / max(mu, 0.03) - 1.0))) * 0.85);
    col = mix(col, at.G * mix(vec3f(0.62), mix(vec3f(lum(S * S)), S * S, 0.6), 0.5) * u.tone.w * vec3f(1.02, 1.0, 0.97) * sh, v);
  }
  if (u.look.y > 0.0 && mu0 < 0.1 && cs > 0.3 && !cheap) {
    //                                                                                          
    let tw = exp(min(mu0, 0.0) / 0.03) * (1.0 - smoothstep(0.0, 0.1, mu0));
    let x = tw * (0.5 * hg(cs, 0.85) + 0.5 * hg(cs, 0.5)) * 0.016 * u.look.y;
    col += alb * mix(vec3f(1.0, 0.5, 0.25), vec3f(1.0, 0.85, 0.7), smoothstep(-0.08, 0.03, mu0)) * (x / (1.0 + x * 16.0)) * (0.2 + 0.8 * sh) * smoothstep(0.3, 0.6, cs);
  }
  if (ls > 0.0 && mu0 > 0.0 && mu0 < 0.5) {
    //                                                                                  
    let w = ls * (1.0 - smoothstep(0.05, 0.5, mu0));
    let warm = mix(vec3f(1.0), vec3f(1.14, 0.99, 0.82), min(w, 1.0));
    col = max(mix(vec3f(lum(col)), col, 1.0 + 0.25 * min(w, 1.0)), vec3f(0));
    col *= (1.0 + w) * warm;
  }
  let lw = select(airLift(mu0), 0.0, cheap);
  col += at.L * (0.15 + 0.85 * sh) * (1.0 + lw);
  //                                                                               
  let rsv = 1.0 - 0.6 * u.jit.w * smoothstep(0.5, 0.95, cs) * select(1.0, 0.0, cheap);
  col += (1.0 + 0.4 * ls) * alb * ringShine(n) / PI * Lt.b * mix(0.6 - 0.3 * min(ls, 1.0), 1.0, smoothstep(0.0, 0.6, mu)) * rsv;
  return col;
}

//                                                                                                      
//                                                                                                                   
fn aureole(alt0: f32, m: f32, cs: f32, tm: f32, side: vec3f) -> vec3f {
  let k = u.look.y; if (k <= 0.0 || cs < 0.0) { return vec3f(0); }
  let tp = sat(u.tone2.y);
  let th = sqrt(max(2.0 - 2.0 * cs, 0.0)) * 57.3;
  let near = 1.0 / (1.0 + th * th / 50.0);
  //                                                         
  //                                                                 
  let sc = clamp(tm / 35000.0, 0.6, 1.6) * mix(1.0, 0.8 + 0.25 * near, tp * smoothstep(-250.0, 0.0, alt0)); let alt = alt0 / sc;
  let focus = mix(1.0, 0.75 + 0.35 * near, tp);
  let lit = smoothstep(-0.22, 0.06, m + 0.015 * clamp(alt / 300.0, -1.0, 2.0));
  if (lit <= 0.0) { return vec3f(0); }
  var prof: f32;
  if (alt >= 0.0) {
    //                                          
    let w = vnoise(side * vec3f(5.0, 30.0, 5.0));
    prof = (0.75 * exp(-alt / (70.0 + 40.0 * w)) + 0.25 * exp(-alt / 260.0)) * (1.0 - smoothstep(1200.0, 2400.0, alt0));
  }
  else { prof = (0.35 * exp(alt / 50.0) + 0.55 * exp(alt / 170.0) + 0.1 * exp(alt / 650.0)) * (1.0 - smoothstep(2500.0, 5800.0, -alt0)); }
  //                                                  
  let fo = u.jit.w;
  let ph = (0.7 + 0.6 * fo) / pow(1.0 + th * th / 3.0, 0.75 + 0.15 * fo) + (0.4 - 0.15 * fo) / (1.0 + th * th / (80.0 - 30.0 * fo)) + (0.12 - 0.05 * fo) / (1.0 + th * th / 600.0);
  let x = prof * lit * ph * 0.13 * k * focus;
  let a2 = alt / 200.0;
  let low = mix(vec3f(1.0, 0.52, 0.27), vec3f(1.0, 0.78, 0.58), smoothstep(-1.2, 0.5, a2));
  let tint = mix(mix(low, vec3f(0.72, 0.81, 1.0), smoothstep(1.0, 3.5, a2)), vec3f(1.0, 0.92, 0.84), smoothstep(0.05, 0.4, m));
  let fade = smoothstep(0.0, 0.4, cs);
  var res = mix(tint, vec3f(1.0, 0.62, 0.36), 0.5 * fo * (1.0 - smoothstep(0.5, 3.0, a2))) * x / (1.0 + x * 7.0);
  if (fo > 0.0) {
    //                                                   
    let sw = exp(-abs(alt) / select(150.0, 110.0, alt < 0.0)) * lit;
    let hs = sw * fo * k * 0.12 / pow(1.0 + th * th / 1.2, 1.3);
    res += vec3f(1.0, 0.74, 0.5) * hs / (1.0 + hs * 12.0);
  }
  if (u.tone2.w > 0.0) {
    //                                                            
    var pc = 0.0; if (alt >= 0.0) { pc = exp(-alt / 170.0) * 0.7 + 0.3 * exp(-alt / 60.0); } else { pc = exp(alt / 130.0); }
    let hc = pc * lit * (0.6 * hg(cs, 0.9) + 0.4 * hg(cs, 0.65)) * 0.5 * u.tone2.w * focus * (1.0 - smoothstep(1500.0, 2400.0, abs(alt0)));
    res += mix(tint, vec3f(1.0, 0.9, 0.8), 0.4) * hc / (1.0 + hc * 2.5 / u.tone2.w);
  }
  return res * fade;
}
fn skyColor(d: vec3f, dx: vec3f, dy: vec3f, cheap: bool) -> vec3f {
  let o = u.obs.xyz; let D = u.obs.w; let L = u.sun.xyz; rngVis = select(u.domeA.w, 0.0, cheap);
  let pa = length(dx) ;
  let tm = -dot(o, d); let perp = o + d * tm; let b = length(perp);
  let cs = dot(d, L);
  let cr = length(cross(d, L));
  var col = vec3f(0.0); var hit = false; var tHit = 1e12; var cover = 0.0;
  var front = vec3f(0.0); var back = vec3f(0.0); var airL = vec3f(0.0); var airT = vec3f(1.0);
  let inAir = tm > 0.0 && b < R0 + ATOP;
  var y = 0.0;
  if (inAir) { y = domeY(atan2(abs(dot(d, u.domeB.xyz)), dot(d, u.domeA.xyz))); }
  let wpx = max(tm, 1.0) * pa;
  if (tm > 0.0) { cover = sat((R0 - b) / wpx + 0.5); }
  //                                                                         
  if (cover > 0.0) {
    let bb = min(b, R0 - 2.0); let t = tm - sqrt((R0 - bb) * (R0 + bb));
    let n = normalize(o + d * t);
    var at = atmos(bb, true, y, cs);
    if (R0 - bb < 1500.0 && cs > 0.2) {
      //                                               
      let ext = exp(-(R0 - bb) / (120.0 * clamp(tm / 35000.0, 0.6, 1.6))) * (1.0 - smoothstep(900.0, 1500.0, R0 - bb)) * smoothstep(0.2, 0.8, cs);
      let rim = atmos(R0 + 1.0, false, y, cs).L; at.L = mix(at.L, rim, ext); }
    let bl = select(sat(u.tone.x * 2.0), 0.0, cheap) * (1.0 - smoothstep(0.2, 0.6, cs));
    let mq = sqrt(max(0.0, 1.0 - (bb / R0) * (bb / R0)));
    if (bl > 0.0 && mq < 0.3) {
      //                                                           
      let r = 0.07 * (1.0 - smoothstep(0.15, 0.3, mq)); var sL = vec3f(0); var sG = vec3f(0); var sw = 0.0;
      for (var i = -3; i <= 3; i++) { let fi = f32(i) / 3.0; let q = clamp(mq + fi * r, 0.004, 0.99); let wt = 1.2 - abs(fi);
        let uv = domeUV(R0 * sqrt(1.0 - q * q), true, y); sL += wt * textureSampleLevel(dome0, lin, uv, 0.0).rgb; sG += wt * textureSampleLevel(dome1, lin, uv, 0.0).rgb; sw += wt; }
      at.L = mix(at.L, sL / sw, bl); at.G = mix(at.G, sG / sw, bl);
    }
    front = shadeDeck(n, d, t * pa, at, cheap);
    if (bl > 0.0 && R0 - bb < 1200.0) {
      //                                                    
      let ext = bl * exp(-(R0 - bb) / 160.0) * (1.0 - smoothstep(800.0, 1200.0, R0 - bb));
      front = mix(front, max(atmos(R0 + 2.0, false, y, cs).L * (1.0 + airLift(dot(n, L))), front * 0.8), ext); }
    tHit = t;
  }
  if (cover < 1.0) {
    if (inAir) {
      if (!cheap && wpx > 12.0 && b < R0 + 200.0) { airT = limb(max(b, R0 + 1.0) - R0).rgb; for (var i = 0; i < 3; i++) { back += atmos(max(b + (f32(i) - 1.0) * wpx / 3.0, R0 + 1.0), false, y, cs).L / 3.0; } }
      else { let at = atmos(max(b, R0 + 1.0), false, y, cs); back = at.L; airT = at.G; } airL = back; }
    if (!cheap && cs > 0.998 && (inAir || cr < u.sun.w + 2.0 * pa)) {
      let toward = select(vec3f(0), -perp / max(b, 1.0), inAir);
      var s = vec3f(0.0);
      let ns = select(1, 8, inAir);
      for (var i = 0; i < ns; i++) {
        let off = select((f32(i) + 0.5) / f32(ns) - 0.5, 0.0, ns == 1) * wpx;
        let toff = select(wpx / f32(ns), wpx, ns == 1);
        let dr = normalize(d - toward * (off / max(tm, 1.0)));
        s += sunImg(select(dr, d, ns == 1), select(1e9, b + off, inAir), toward, select(pa, max(toff / tm, pa * 0.35), ns > 1));
      }
      back += s / f32(ns) * u.misc.y;
    }
  }
  if (tm > 0.0 && b < R0 + 2500.0 && b > R0 - 6000.0 && u.look.y > 0.0 && cs > 0.0) {
    let side = perp / max(b, 1.0); var g = aureole(b - R0, dot(side, L), cs, tm, side);
    if (u.rings.z > 0.5) { g *= 0.3 + 0.7 * ringShadow(perp / max(b, 1.0) * (R0 + 100.0), 2000.0); }
    if (cover > 0.0) { front += g * mix(vec3f(1.0), clamp(pow(deckAlb / (0.6 * u.tone.w), vec3f(1.25)), vec3f(0.4), vec3f(1.5)), smoothstep(10.0, 200.0, R0 - b)); }
    back += g; airL += g;
  }
  col = mix(back, front, cover);
  if (!cheap && u.tone2.x > 0.0 && inAir && cover < 1.0 && cs < 0.6) {
    //                                                                   
    let g = airL * airLift(dot(perp / max(b, 1.0), L)) * (1.0 - smoothstep(0.2, 0.6, cs));
    back += g; airL += g; col = mix(back, front, cover);
  }
  //      
  if (u.rings.z > 0.5 && abs(d.y) > 1e-6) {
    let t = -o.y / d.y;
    if (t > 0.0 && (t < tHit || cover < 1.0)) {
      let q = o + d * t; let r = length(q.xz);
      let rd = q.xz / r;
      let dd = (d + dx); let de = (d + dy);
      let q1 = o + dd * (-o.y / select(dd.y, d.y, abs(dd.y) < 1e-5)); let q2 = o + de * (-o.y / select(de.y, d.y, abs(de.y) < 1e-5));
      let foot = min(mix(1.6, 1.2, sat(rngVis)) * length(vec2f(dot((q1 - q).xz, rd), dot((q2 - q).xz, rd))), R0);
      let rr = ringR(r);
      let fk = foot * ringK();
      if (rr > 1.1 - fk && rr < 2.4 + fk) {
        let sx = normalize(L.xz + vec2f(1e-6, 0)); let phi = atan2(sx.y * rd.x - sx.x * rd.y, dot(sx, rd));
        var rsmp = ringShade(rr, fk, phi, L.y, -d.y, -cs);
        rsmp = vec4f(max(rsmp.rgb, vec3f(0)), sat(rsmp.a));
        let ps = planetShadow(q);
        //            
        let nr = q / r; let psh = 0.02 * (0.5 + 0.5 * dot(nr, L)) * (R0 * R0) / (r * r) * (1.0 - rsmp.a);
        //                                                  
        let dustK = 1.0 + 2.5 * exp(-(1.0 - cs) * 12.0);
        var rc = rsmp.rgb * dustK * ps * u.rings.w + vec3f(0.9, 0.8, 0.65) * psh / PI;
        var tr = airT;
        let rk = select(sat(u.tone2.z), 0.0, cheap);
        if (rk > 0.0) {
          if (inAir && cover < 1.0) {
            //                                                      
            let hh = max(b - R0, 0.0); let lt = lum(airT);
            let gT = max(lt, 0.15 + 0.85 * (1.0 - exp(-hh / 80.0)));
            let hue = mix(vec3f(1.0, 0.95, 0.9), (airT + 0.05) / (lt + 0.05), 0.4);
            tr = mix(airT, mix(hue * gT, airT, smoothstep(250.0, 420.0, hh)), rk);
          }
        }
        if (t < tHit && (t < tm || cover >= 1.0)) { col = col * rsmp.a + rc; }
        else { col = mix(max(back - airL, vec3f(0)) * rsmp.a + rc * tr + airL, front, cover); }
      }
    }
  }
  return col;
}
`,
  entry: `
override DEPTH_MODE: i32 = 0;
override OUT_A: f32 = 1.0;   //                                                 
@group(1) @binding(0) var depthT: texture_depth_2d;
@group(1) @binding(1) var depthL: texture_2d<f32>;
fn occluded(p: vec4f) -> bool {
  let z = textureLoad(depthT, vec2i(p.xy), 0);
  if (DEPTH_MODE == 1) { return z > u.res.z; }
  return z < u.res.z;
}
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
//                                                                                                 
fn pix(p: vec2f) -> vec4f {
  let env = u.res.w > 0.0; var d: vec3f; var dx: vec3f; var dy: vec3f;
  if (env) {
    let n = u.res.w; let ip = vec2u(p); let f = ip.x / u32(2.0 * n);
    let q = (vec2f(ip & vec2u(u32(2.0 * n) - 1u)) + 0.5) / n - 1.0;
    let ww = normalize(faceDir(f, q));
    d = u.right.xyz * ww.x + u.up.xyz * ww.y + u.fwd.xyz * ww.z;
    dx = normalize(cross(d, vec3f(0.3, 0.9, 0.2))) / n; dy = cross(d, dx * n) / n;
  } else {
    let ndc = vec2f(p.x / u.res.x * 2.0 - 1.0, 1.0 - p.y / u.res.y * 2.0) + u.jit.xy;
    d = normalize(u.fwd.xyz + u.right.xyz * ndc.x * u.right.w + u.up.xyz * ndc.y * u.up.w);
    let k = 2.0 * u.up.w / u.res.y * dot(d, u.fwd.xyz);
    dx = (u.right.xyz - d * dot(d, u.right.xyz)) * k; dy = (u.up.xyz - d * dot(d, u.up.xyz)) * k;
  }
  let c = skyColor(d, dx, dy, env);
  if (env) { return vec4f(min(c, vec3f(65000.0)), 1.0); }
  return vec4f(clamp(c * u.misc.x, vec3f(0), vec3f(u.misc.z)), OUT_A);
}
fn occludedL(p: vec4f) -> bool { return textureLoad(depthL, vec2i(p.xy), 0).x < u.res.z; }
@fragment fn fsMain(@builtin(position) p: vec4f) -> @location(0) vec4f { return pix(p.xy); }
@fragment fn fsMainD(@builtin(position) p: vec4f) -> @location(0) vec4f { if (occluded(p) && u.res.w <= 0.0) { discard; } return pix(p.xy); }
@fragment fn fsMainL(@builtin(position) p: vec4f) -> @location(0) vec4f { if (occludedL(p) && u.res.w <= 0.0) { discard; } return pix(p.xy); }

struct SV { @builtin(position) p: vec4f, @location(0) q: vec2f, @location(1) c: vec3f };
fn starVis(d: vec3f) -> vec3f {
  let o = u.obs.xyz; let tm = -dot(o, d); var T = vec3f(1.0);
  if (tm > 0.0) { let b = length(o + d * tm); if (b < R0) { return vec3f(0); } if (b < R0 + ATOP) { T = limb(b - R0).rgb; } }
  if (u.rings.z > 0.5 && abs(d.y) > 1e-5) { let t = -o.y / d.y; if (t > 0.0) { let r = ringR(length((o + d * t).xz)); if (r > 1.1 && r < 2.4) { let rt = ringTrans(r, 0.002, d.y); T *= rt * rt * rt; } } }
  return T;
}
@vertex fn vsStar(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) c: vec4f) -> SV {
  var o: SV; let d = a.xyz; let z = dot(d, u.fwd.xyz);
  let ndc = vec2f(dot(d, u.right.xyz) / u.right.w, dot(d, u.up.xyz) / u.up.w) / max(z, 1e-3);
  o.p = vec4f(2, 2, 2, 1); o.q = vec2f(0); o.c = vec3f(0);
  if (z <= 0.0 || abs(ndc.x) > 1.05 || abs(ndc.y) > 1.05) { return o; }
  let corner = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  //                                                                           
  let om = u.fwd.w * u.fwd.w * z * z * z;
  o.c = min(c.rgb * a.w * u.misc.w * u.misc.x / om * starVis(d) / (2.0 * PI * 0.49), vec3f(u.misc.z));
  o.q = corner * 3.0;
  o.p = vec4f(ndc - u.jit.xy + corner * 3.0 * 2.0 / u.res.xy, 0.0, 1.0);
  return o;
}
@fragment fn fsStar(i: SV) -> @location(0) vec4f { return vec4f(i.c * exp(-dot(i.q, i.q) / 0.98), 0.0); }
@fragment fn fsStarD(i: SV) -> @location(0) vec4f { if (occluded(i.p)) { discard; } return vec4f(i.c * exp(-dot(i.q, i.q) / 0.98), 0.0); }
@fragment fn fsStarL(i: SV) -> @location(0) vec4f { if (occludedL(i.p)) { discard; } return vec4f(i.c * exp(-dot(i.q, i.q) / 0.98), 0.0); }
`,
};
//
const SKY_DEFAULTS = {
  centerDirection: [0, -1, 0], //
  distance: 62200,
  radius: 58000, //
  axis: [0.5333, 0.559, 0.6349], //
  rotation: 0, //
  rings: { inner: 1.1, outer: 2.4, enabled: true, gain: 1 },
  sunAngularRadius: 0.2665, //
  exposureScale: 1, //
  sunDiskScale: 1 / 128, //
  maxRadiance: 60000,
  starGain: 2e4,
  detailResolution: 4096,
  relief: 1.5,
  detailTile: 2048,
  liveDetail: true,
  saturation: 1.25,
  haze: 1,
  ringshine: 0.4,
  angularColour: 0.35,
  refraction: 2,
  angular: 0.45,
  contrast: 1.2,
  twilight: 1,
  aureole: 1.0,
  ringDetail: 1.2,
  veil: 0.6,
  warmth: 0.8,
  albedo: 1,
  glowCore: 0,
  sunFocus: 1,
  lowSun: 0,
  taper: 0,
  ringShape: 0,
  dayLimb: 0,
  ringBands: 0,
  calmDeck: 0,
  together: false,
  outputAlpha: 1,
  depthModes: null, //
  jitterSign: 1, //
};

function makeStars(seed) {
  const rng = makeRng(seed * 31 + 5),
    N = 9000,
    a = new Float32Array(N * 8),
    gn = vnorm([0.3, 0.5, -0.8]);
  for (let i = 0; i < N; i++) {
    let d;
    for (;;) {
      const z = rng() * 2 - 1,
        p = rng() * 2 * PI,
        s = Math.sqrt(1 - z * z);
      d = [s * Math.cos(p), z, s * Math.sin(p)];
      const g = vdot(d, gn);
      if (rng() < 0.4 + 0.6 * Math.exp(-g * g * 12)) break;
    }
    const m = Math.max(-1, 6.4 + Math.log(rng() + 1e-9) / 1.169);
    const E = Math.pow(10, -0.4 * (m + 26.71));
    const t = rng(),
      col =
        t < 0.15 ? [0.8, 0.88, 1.15] : t < 0.5 ? [1.0, 0.98, 0.96] : t < 0.85 ? [1.12, 0.95, 0.78] : [1.25, 0.88, 0.62];
    a.set([...d, E, ...col, 1], i * 8);
  }
  return a;
}

async function createSky(device, { seed = 1, baseUrl = './', config = {} } = {}) {
  const tStart = performance.now();
  config = Object.fromEntries(Object.entries(config || {}).filter(([, v]) => v != null));
  const cfg = {
    ...SKY_DEFAULTS,
    ...config,
    rings: { ...SKY_DEFAULTS.rings, ...(config.rings === false ? { enabled: false } : config.rings || {}) },
  };
  const base = new URL(String(baseUrl).replace(/\/?$/, '/'), globalThis.location?.href || 'http://sky.base/');
  const K = R0 / cfg.radius; //
  const TU = GPUTextureUsage,
    owned = [];
  const keep = (o) => (owned.push(o), o);
  //
  const ay = vnorm(cfg.axis);
  const cdir = vnorm(cfg.centerDirection);
  let ax = cfg.meridian ? vnorm(cfg.meridian) : vmad([0, 0, 0], cdir, -1);
  ax = vmad(ax, ay, -vdot(ax, ay));
  const az0 = vlen(ax) < 1e-4 ? anyPerp(ay) : vnorm(ax);
  const ax0 = vcross(ay, az0),
    rr = cfg.rotation * D2R,
    cr = Math.cos(rr),
    sr = Math.sin(rr);
  const BZ = vmad(
      az0.map((v) => v * cr),
      ax0,
      sr,
    ),
    BX = vcross(ay, BZ),
    BY = ay;
  const toL0 = (v) => [vdot(v, BX), vdot(v, BY), vdot(v, BZ)];
  //
  let RX = BX,
    RY = BY,
    RZ = BZ,
    rotKey = '';
  const toL = (v) => [vdot(v, RX), vdot(v, RY), vdot(v, RZ)];
  const toW = (v) => [0, 1, 2].map((i) => RX[i] * v[0] + RY[i] * v[1] + RZ[i] * v[2]);
  function setRotation(rows) {
    const fl = rows ? Array.from(rows).flatMap((v) => (typeof v === 'number' ? [v] : Array.from(v))) : null;
    const key = fl ? fl.join() : '';
    if (key === rotKey) return;
    rotKey = key;
    const q = fl
      ? [fl.slice(0, 3), fl.slice(3, 6), fl.slice(6, 9)]
      : [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ];
    [RX, RY, RZ] = [BX, BY, BZ].map((b) => [0, 1, 2].map((k) => b[0] * q[0][k] + b[1] * q[1][k] + b[2] * q[2][k]));
    shCache = null;
    tileKey = '';
    if (env) env.key = '';
  }
  const obs0 = toL0(cdir).map((v) => -v * cfg.distance * K);
  const obsAt = (off) => {
    if (!off) return obs0;
    const l = toL(off);
    let o = vmad(obs0, l, K);
    const r = vlen(o),
      mn = R0 + ATOP + 50;
    return r < mn ? o.map((v) => (v * mn) / r) : o;
  };
  const sunR = cfg.sunAngularRadius * D2R;
  //
  const ringPromise = loadRings(device, new URL('assets/rings.bin', base), cfg.ringDetail, cfg.ringBands);
  const deckPromise = DK.loadDeck(device, new URL('assets/deck.bin', base));
  const NCAP = cfg.detailResolution,
    dist0 = vlen(obs0);
  const thMax = Math.min(1.3, Math.acos(R0 / dist0) + 0.01);
  const capC = vnorm(obs0);
  let capX = vcross(capC, [0, 1, 0]);
  capX = vlen(capX) < 1e-3 ? [1, 0, 0] : vnorm(capX);
  const capY = vcross(capC, capX);
  const wxRegion = { center: capC, halfAngle: thMax };
  //
  const wl = cfg.together && wxLayout ? wxLayout(device) : null;
  const wxHere = () => loadWeather(device, base, seed, wxRegion, { deferMips: true, layout: wl });
  const wxPromise = wl
    ? weatherAhead(device, base, seed, wxRegion, { deferMips: true }, wl).then((r) => r || wxHere())
    : wxHere();
  wxPromise.catch(() => {});
  const alt = dist0 - R0,
    fov = clamp(0.25 + alt / 60000, 0.3, 1);
  const U = new Float32Array(19 * 4);
  const put = (i, a, w = 0) => {
    U[i * 4] = a[0];
    U[i * 4 + 1] = a[1];
    U[i * 4 + 2] = a[2];
    U[i * 4 + 3] = w;
  };
  const diskL = 1 / (PI * sunR * sunR);
  put(7, capC, thMax);
  put(8, capX, fov);
  put(9, capY, NCAP);
  put(13, [cfg.angularColour, cfg.contrast, cfg.twilight], cfg.angular);
  put(10, [cfg.rings.inner, cfg.rings.outer, cfg.rings.enabled ? 1 : 0], cfg.rings.gain);
  put(11, [cfg.exposureScale, diskL * cfg.sunDiskScale, cfg.maxRadiance], cfg.starGain);
  put(12, [cfg.relief, cfg.aureole, cfg.haze], cfg.ringshine);
  U[62] = cfg.saturation;
  put(17, [cfg.dayLimb, cfg.veil, cfg.warmth], cfg.albedo);
  U[63] = cfg.sunFocus;
  put(18, [cfg.lowSun, cfg.taper, cfg.ringShape], cfg.glowCore);
  U[23] = cfg.ringBands;
  const mkU = (n = U.byteLength) =>
    keep(device.createBuffer({ size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  const bufU = mkU(),
    bufE = mkU();
  //
  const rings = await ringPromise;
  rings.textures.forEach(keep);
  const ringDecl =
    '@group(0) @binding(20) var ringSamp: sampler;\n' +
    rings.textures
      .map((_, i) => `@group(0) @binding(${21 + i}) var ringTex${i}: ${rings.types?.[i] || 'texture_2d<f32>'};\n`)
      .join('');
  const MAIN = SH.common + ringDecl + RINGS_WGSL + SH.main;
  const [mDome, mBake, mLight, mMain] = await Promise.all([
    shader(device, SH.common + DK.DECK_WGSL + AIRM.ATMOSPHERE_WGSL + AIRM.AIR_COUPLING_WGSL + SH.dome, 'dome'),
    shader(device, SH.common + WEATHER_WGSL + SH.bake, 'bake'),
    shader(device, SH.common + SH.light, 'light'),
    shader(device, MAIN + SH.entry, 'main'),
  ]);
  const V = GPUShaderStage;
  const ALL = V.FRAGMENT | V.COMPUTE | V.VERTEX;
  const eU = (b) => ({ binding: b, visibility: ALL, buffer: {} }),
    eS = (b) => ({ binding: b, visibility: ALL, sampler: {} }),
    eT = (b, i) => ({
      binding: b,
      visibility: ALL,
      texture: {
        viewDimension: rings.types?.[i]?.includes('3d')
          ? '3d'
          : rings.types?.[i]?.includes('array')
            ? '2d-array'
            : '2d',
      },
    });
  const layout0 = device.createBindGroupLayout({
    entries: [
      eU(0),
      ...[1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((b) => ([1, 7, 10].includes(b) ? eS(b) : eT(b))),
      eS(20),
      ...rings.textures.map((_, i) => eT(21 + i, i)),
    ],
  });
  const layoutD = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: V.FRAGMENT, texture: { sampleType: 'depth' } }],
  });
  const pl0 = device.createPipelineLayout({ bindGroupLayouts: [layout0] }),
    plD = device.createPipelineLayout({ bindGroupLayouts: [layout0, layoutD] }),
    layoutL = device.createBindGroupLayout({
      entries: [{ binding: 1, visibility: V.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }],
    }),
    plL = device.createPipelineLayout({ bindGroupLayouts: [layout0, layoutL] });
  const cp = (module, entryPoint, extra = {}, layout = 'auto') =>
    explained(device.createComputePipelineAsync({ layout, compute: { module, entryPoint, ...extra } }), module);
  const rpA = (d) => explained(device.createRenderPipelineAsync(d), mMain);
  const starLayout = {
    arrayStride: 32,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x4' },
      { shaderLocation: 1, offset: 16, format: 'float32x4' },
    ],
  };
  const addB = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const modeOf = (m) => ({ none: 0, standard: 2, linear: 3 })[m] ?? 1;
  const pipeCache = {};
  //
  const darkPipes = {};
  const darkPipe = (mode) => {
    if (darkPipes[mode] === undefined) {
      darkPipes[mode] = null;
      const code = `override DEPTH_MODE: i32 = 0;
override OUT_A: f32 = 1.0;
@group(0) @binding(0) var<uniform> u: array<vec4f, 15>;
@group(1) @binding(0) var depthT: texture_depth_2d;
@group(1) @binding(1) var depthL: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs() -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, OUT_A); }
@fragment fn fsD(@builtin(position) p: vec4f) -> @location(0) vec4f { let z = textureLoad(depthT, vec2i(p.xy), 0); if (select((z < u[14].z), (z > u[14].z), DEPTH_MODE == 1)) { discard; } return vec4f(0.0, 0.0, 0.0, OUT_A); }
@fragment fn fsL(@builtin(position) p: vec4f) -> @location(0) vec4f { if (textureLoad(depthL, vec2i(p.xy), 0).x < u[14].z) { discard; } return vec4f(0.0, 0.0, 0.0, OUT_A); }`;
      const m = device.createShaderModule({ label: 'dark-sky', code });
      device
        .createRenderPipelineAsync({
          label: 'dark-sky',
          layout: mode === 3 ? plL : mode ? plD : pl0,
          vertex: { module: m, entryPoint: 'vs' },
          fragment: {
            module: m,
            entryPoint: ['fs', 'fsD', 'fsD', 'fsL'][mode],
            constants: { OUT_A: cfg.outputAlpha, ...(mode % 3 ? { DEPTH_MODE: mode } : {}) },
            targets: [{ format: 'rgba16float' }],
          },
        })
        .then(
          (p) => {
            darkPipes[mode] = p;
          },
          (e) => console.warn('dark-sky:', e),
        );
    }
    return darkPipes[mode];
  };
  const pipes = (mode) =>
    pipeCache[mode] ||
    (pipeCache[mode] = Promise.all([
      rpA({
        layout: mode === 3 ? plL : mode ? plD : pl0,
        vertex: { module: mMain, entryPoint: 'vsFull' },
        fragment: {
          module: mMain,
          entryPoint: ['fsMain', 'fsMainD', 'fsMainD', 'fsMainL'][mode],
          constants: { OUT_A: cfg.outputAlpha, ...(mode % 3 ? { DEPTH_MODE: mode } : {}) },
          targets: [{ format: 'rgba16float' }],
        },
      }),
      rpA({
        layout: mode === 3 ? plL : mode ? plD : pl0,
        vertex: { module: mMain, entryPoint: 'vsStar', buffers: [starLayout] },
        primitive: { topology: 'triangle-strip' },
        fragment: {
          module: mMain,
          entryPoint: ['fsStar', 'fsStarD', 'fsStarD', 'fsStarL'][mode],
          constants: mode % 3 ? { DEPTH_MODE: mode } : {},
          targets: [{ format: 'rgba16float', blend: addB }],
        },
      }),
    ]).then((p) => (pipeCache['r' + mode] = p)));
  //
  const eSt = (b, format, viewDimension = '2d') => ({
    binding: b,
    visibility: V.COMPUTE,
    storageTexture: { format, viewDimension },
  });
  const lightBGL = device.createBindGroupLayout({
    entries: [
      eU(0),
      eT(1),
      eT(2),
      eS(3),
      eSt(4, 'rgba8unorm'),
      eU(5),
      { binding: 6, visibility: ALL, texture: { viewDimension: 'cube' } },
      eSt(7, 'rgba16float', '2d-array'),
      { binding: 8, visibility: ALL, texture: { viewDimension: '2d-array' } },
    ],
  });
  //
  //
  let wx = wl ? { bindLayout: wl } : await wxPromise;
  const layouts = wx.bindLayout
    ? { bgl: device.createBindGroupLayout({ entries: [eU(0), eU(1), eSt(2, 'rgba8unorm'), eSt(3, 'rgba16float')] }) }
    : null;
  const kBake = cp(
    mBake,
    'bake',
    {},
    layouts ? device.createPipelineLayout({ bindGroupLayouts: [layouts.bgl, wx.bindLayout] }) : 'auto',
  );
  //
  const kAux = cfg.flow ? cp(mLight, 'aux', {}, device.createPipelineLayout({ bindGroupLayouts: [lightBGL] })) : null,
    kDome = cp(mDome, 'dome');
  const kLight = kAux || cp(mLight, 'aux', {}, device.createPipelineLayout({ bindGroupLayouts: [lightBGL] }));
  const rest = Promise.all([
    kDome,
    ...(cfg.depthModes?.length
      ? cfg.depthModes.map((m) => pipes(modeOf(m)))
      : cfg.depthModes
        ? [pipes(0)]
        : [0, 1, 2, 3].map(pipes)),
  ]);
  rest.catch(() => {});
  const [pBake, pLight] = await Promise.all([kBake, kLight]);
  let pDome = cfg.flow ? null : (await rest)[0];
  if (wl) wx = await wxPromise;
  const linF = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
  const sLin = device.createSampler(linF),
    sRep = device.createSampler({ ...linF, addressModeU: 'repeat' }),
    sAniso = device.createSampler({ ...linF, maxAnisotropy: 8 });
  const ST = TU.TEXTURE_BINDING | TU.STORAGE_BINDING | TU.COPY_SRC;
  const mkT = (size, format, mips = 1, usage = ST) =>
    keep(device.createTexture({ size, format, mipLevelCount: mips, usage }));
  const bind = (pipe, list) =>
    device.createBindGroup({
      layout: pipe instanceof GPUBindGroupLayout ? pipe : pipe.getBindGroupLayout(0),
      entries: list.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const submit = (fn) => {
    const e = device.createCommandEncoder();
    const p = e.beginComputePass();
    fn(p, e);
    p.end();
    device.queue.submit([e.finish()]);
  };
  const run = (p, pipe, g, x, y = 1, z = 1, g1) => {
    p.setPipeline(pipe);
    p.setBindGroup(0, g);
    if (g1) p.setBindGroup(1, g1);
    p.dispatchWorkgroups(x, y, z);
  };
  const mipV = (t, m, dim) => t.createView({ baseMipLevel: m, mipLevelCount: 1, ...(dim ? { dimension: dim } : {}) });
  REFR.adjust(cfg.refraction, cfg.refraction > 1 ? 1 / Math.sqrt(cfg.refraction * cfg.refraction * 1.6) : 1);
  const tLimb = keep(halfTex(device, LB_N, 1, buildLimb())),
    tMS = keep(halfTex(device, MS_W, MS_H, buildMS()));
  const tDeck = keep(await deckPromise),
    tCoup = keep(AIRM.loadCoupling(device));
  const d0 = mkT([512, 128], 'rgba16float'),
    d1 = mkT([512, 128], 'rgba16float');
  const domeList = [
    [0, bufU],
    [1, tMS.createView()],
    [2, sLin],
    [3, d0.createView()],
    [4, d1.createView()],
    [5, tDeck.createView()],
    [6, tCoup.createView()],
  ];
  const gm = 12,
    cm = Math.log2(NCAP) + 1;
  const gA = mkT([2048, 1024], 'rgba8unorm', gm),
    cA = mkT([NCAP, NCAP], 'rgba8unorm', cm),
    cL = mkT([NCAP, NCAP], 'rgba8unorm', cm);
  const cB = mkT([NCAP, NCAP], 'rgba16float', 1);
  const job = (x, y, mode, tmp = owned, tile = [0, 0, 1, 0]) => {
    const b = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const a = new ArrayBuffer(32);
    new Uint32Array(a).set([x, y, NCAP, mode]);
    new Float32Array(a).set(tile, 4);
    device.queue.writeBuffer(b, 0, a);
    tmp.push(b);
    return b;
  };
  const bufL = mkU();
  const zA = mkT([1, 1], 'rgba16float').createView(),
    zO = mkT([1, 1], 'rgba8unorm').createView(),
    zC = mkT([1, 1, 6], 'rgba16float'),
    zD = mkT([1, 1, 6], 'rgba16float').createView({ dimension: '2d-array' });
  const zCube = zC.createView({ dimension: 'cube' }),
    zArr = zC.createView({ dimension: '2d-array' });
  const aux = (jb, { b = zA, a = zA, o = zO, c = zCube, d = zD, l = zArr } = {}) =>
    bind(lightBGL, [
      [0, bufL],
      [1, b],
      [2, a],
      [3, sLin],
      [4, o],
      [5, jb],
      [6, c],
      [7, d],
      [8, l],
    ]);
  const pMip = job(0, 0, 4),
    pMipG = job(0, 0, 5);
  const mipGroups = (t, jb) => {
    const r = [];
    for (let m = 1; m < t.mipLevelCount; m++)
      r.push([
        aux(jb, { b: mipV(t, m - 1), o: mipV(t, m) }),
        Math.max(1, Math.ceil((t.width >> m) / 8)),
        Math.max(1, Math.ceil((t.height >> m) / 8)),
      ]);
    return r;
  };
  const doMips = (p, gs) => gs.forEach(([g, x, y, z = 1]) => run(p, pLight, g, x, y, z));
  if (wx.deferred)
    submit((p) => {
      for (const t of wx.deferred)
        for (let l = 0; l < t.depthOrArrayLayers; l++) {
          const v = (k) =>
            t.createView({ dimension: '2d', baseMipLevel: k, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
          for (let m = 1; m < t.mipLevelCount; m++)
            run(
              p,
              pLight,
              aux(pMip, { b: v(m - 1), o: v(m) }),
              Math.ceil((t.width >> m) / 8),
              Math.ceil((t.height >> m) / 8),
            );
        }
    });
  device.queue.writeBuffer(bufU, 0, U);
  const tBake = performance.now();
  let gSmall;
  {
    const tmp = [];
    const sb = device.createTexture({ size: [2048, 1024], format: 'rgba16float', usage: ST });
    const bl = layouts ? layouts.bgl : pBake;
    const bakeStrips = async (A, B, mode, step) => {
      for (let y = 0; y < A.height; y += step) {
        const g = bind(bl, [
          [0, bufU],
          [1, job(0, y, mode, tmp)],
          [2, mipV(A, 0)],
          [3, B.createView()],
        ]);
        submit((p) => run(p, pBake, g, A.width / 8, step / 8, 1, wx.bindGroup));
        if (!cfg.flow) await device.queue.onSubmittedWorkDone();
      }
    };
    await bakeStrips(gA, sb, 0, 512);
    await bakeStrips(cA, cB, 1, 512);
    submit((p) => {
      doMips(p, mipGroups(gA, pMipG));
      doMips(p, mipGroups(cA, pMipG));
    });
    gSmall = await readSmall(gA);
    sb.destroy();
    tmp.forEach((b) => b.destroy());
  }
  const bakeMs = performance.now() - tBake;
  pDome = (await rest)[0];
  const gDome = bind(pDome, domeList);
  async function readSmall(t) {
    const m = 5,
      w = t.width >> m,
      h = t.height >> m,
      b = device.createBuffer({ size: w * h * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = device.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t, mipLevel: m }, { buffer: b, bytesPerRow: w * 4 }, [w, h]);
    device.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const a = Float32Array.from(new Uint8Array(b.getMappedRange()), (v) => (v / 255) ** 2);
    b.destroy();
    return { w, h, a };
  }
  const lm = mipGroups(cL, pMip);
  const lightJobs = [];
  for (let y = 0; y < NCAP; y += 1024)
    lightJobs.push(aux(job(0, y, 0), { b: cB.createView(), a: mipV(cA, 0), o: mipV(cL, 0) }));
  //
  const NT = cfg.detailTile || 8,
    tm_ = Math.log2(NT) + 1;
  const tA = mkT([NT, NT], 'rgba8unorm', tm_),
    tL = mkT([NT, NT], 'rgba8unorm', tm_),
    tB = mkT([NT, NT], 'rgba16float', 1);
  const tMa = mipGroups(tA, pMipG),
    tMl = mipGroups(tL, pMip),
    tJob = job(0, 0, 2),
    TSTRIP = 256;
  const tStrips = cfg.detailTile
    ? Array.from({ length: NT / TSTRIP }, (_, i) => {
        const b = job(0, i * TSTRIP, 2);
        return {
          b,
          y: i * TSTRIP,
          g: bind(layouts ? layouts.bgl : pBake, [
            [0, bufU],
            [1, b],
            [2, mipV(tA, 0)],
            [3, tB.createView()],
          ]),
        };
      })
    : [];
  const tLight = aux(tJob, { b: tB.createView(), a: mipV(tA, 0), o: mipV(tL, 0) });
  let tile = null;
  const capKm = (n) => {
    const th = Math.acos(clamp(vdot(n, capC), -1, 1)) / thMax;
    if (th > 1) return (2 * PI * R0) / 2048;
    const m = th / (fov + (1 - fov) * th),
      dd = 1 - (1 - fov) * m;
    return ((((thMax * fov) / (dd * dd)) * 2) / NCAP) * R0;
  };
  function wantTile(o, cam, asp, h) {
    if (!cfg.detailTile || !cam) return null;
    const F = toL(cam.F),
      R = toL(cam.R),
      Up = toL(cam.U),
      pa = (2 * cam.ty) / h,
      pts = [];
    let need = 0,
      tot = 0,
      kmin = Infinity;
    for (let j = 0; j <= 12; j++)
      for (let i = 0; i <= 20; i++) {
        const d = vnorm(vmad(vmad(F, R, (i / 10 - 1) * cam.ty * asp), Up, (j / 6 - 1) * cam.ty)),
          t = -vdot(o, d),
          b2 = vdot(o, o) - t * t;
        tot++;
        if (t <= 0 || b2 >= R0 * R0) continue;
        const th = t - Math.sqrt(R0 * R0 - b2),
          n = vnorm(vmad(o, d, th)),
          km = th * pa;
        kmin = Math.min(kmin, km);
        if (km < 0.8 * capKm(n)) need++;
        pts.push({ n, km });
      }
    if (need < tot * 0.15) return null;
    const use = pts.filter((p) => p.km < kmin * 4);
    let cc = [0, 0, 0];
    for (const p of use) cc = vmad(cc, p.n, 1);
    cc = vnorm(cc);
    let ext = 0;
    for (const p of use) ext = Math.max(ext, Math.tan(Math.acos(clamp(vdot(p.n, cc), 0.2, 1))));
    ext = Math.max(ext * 1.18, (kmin * 0.9 * NT) / 2 / R0);
    ext = Math.min(ext, 0.5);
    if ((2 * ext * R0) / NT > 0.7 * capKm(cc)) return null;
    return { c: cc, ext, pts: use };
  }
  const covers = (w) =>
    tile &&
    w.ext < tile.ext * 1.05 &&
    w.ext > tile.ext * 0.6 &&
    w.pts.every((p) => Math.acos(clamp(vdot(p.n, tile.c), -1, 1)) < Math.atan(tile.ext * 0.9)) &&
    Math.tan(Math.acos(clamp(vdot(w.c, tile.c), -1, 1))) + w.ext * 0.85 < tile.ext + 1e-9;
  function lightTile(p) {
    run(p, pLight, tLight, NT / 8, NT / 8);
    doMips(p, tMl);
    tile.lit = cur.lsun;
  }
  function advanceTile(w, budget, exact) {
    if (w && tile?.src !== w && (exact || !covers(w))) {
      tile = { src: w, c: w.c, ext: w.ext, next: 0, lit: null };
      const a = new Float32Array([...tile.c, tile.ext]);
      device.queue.writeBuffer(tJob, 16, a);
      for (const s of tStrips) device.queue.writeBuffer(s.b, 16, a);
    }
    if (tile && tile.next < tStrips.length) {
      const end = Math.min(tStrips.length, tile.next + budget);
      submit((p) => {
        for (; tile.next < end; tile.next++) run(p, pBake, tStrips[tile.next].g, NT / 8, TSTRIP / 8, 1, wx.bindGroup);
        if (end === tStrips.length) {
          doMips(p, tMa);
          lightTile(p);
        }
      });
    } else if (tile && tile.lit !== cur.lsun) submit(lightTile);
    if (tile && tile.next === tStrips.length) put(16, tile.c, tile.ext);
    else put(16, [0, 0, 1], 0);
  }
  const RSW = 32,
    RSH = 32;
  const tRS = keep(halfTex(device, RSW, RSH, new Float32Array(RSW * RSH * 4)));
  const g0list = (ub) => [
    [0, ub],
    [1, sLin],
    [2, d0.createView()],
    [3, d1.createView()],
    [5, tLimb.createView()],
    [6, gA.createView()],
    [7, sRep],
    [8, cA.createView()],
    [9, cL.createView()],
    [10, sAniso],
    [11, tRS.createView()],
    [12, tA.createView()],
    [13, tL.createView()],
    [20, sLin],
    ...rings.textures.map((t, i) => [21 + i, t.createView()]),
  ];
  const G0 = bind(layout0, g0list(bufU)),
    GE = bind(layout0, g0list(bufE));
  const stars = makeStars(seed),
    nStars = stars.length / 8;
  const bStars = keep(
    device.createBuffer({ size: stars.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }),
  );
  device.queue.writeBuffer(bStars, 0, stars);
  //
  const rk = 1.3 / ((cfg.rings.outer - cfg.rings.inner) * R0);
  const rx = (r) => 1.1 + (r - cfg.rings.inner * R0) * rk;
  const inRing = (x) => cfg.rings.enabled && x > 1.1 && x < 2.4;
  const ringT = (p, L) => {
    if (Math.abs(L[1]) < 1e-4) return 1;
    const t = -p[1] / L[1];
    if (t <= 0) return 1;
    const x = rx(Math.hypot(p[0] + L[0] * t, p[2] + L[2] * t));
    return inRing(x) ? rings.cpu().ringTrans(x, Math.max(0.004, t * sunR * rk), L[1]) : 1;
  };
  let rsKey = null;
  function bakeRS(B) {
    //
    const out = new Float32Array(RSW * RSH * 4),
      mu0 = Math.max(Math.sin(B), 0.01),
      L = [Math.cos(B), Math.sin(B), 0];
    const NR = 8,
      NA = 40,
      smp = [];
    if (cfg.rings.enabled)
      for (let i = 0; i < NR; i++) {
        const span = (cfg.rings.outer - cfg.rings.inner) * R0,
          r0 = cfg.rings.inner * R0 + (span * i) / NR,
          r1 = r0 + span / NR,
          r = (r0 + r1) / 2,
          area = ((PI * (r1 * r1 - r0 * r0)) / NA) * cfg.rings.gain;
        for (let a = 0; a < NA; a++) {
          const ph = ((a + 0.5) / NA) * 2 * PI,
            q = [r * Math.cos(ph), 0, r * Math.sin(ph)],
            t = -vdot(q, L);
          if (t > 0 && vlen(vmad(q, L, t)) < R0) continue;
          const cp = vdot(vnorm([-q[0] / r, 0.35, -q[2] / r]), L),
            mu = 0.33;
          const A = rings.cpu().ringShade(rx(r), (span / NR) * rk, ph, mu0, mu, cp),
            U2 = rings.cpu().ringShade(rx(r), (span / NR) * rk, ph, mu0, -mu, cp);
          smp.push([q, [A[0] * area, A[1] * area, A[2] * area], [U2[0] * area, U2[1] * area, U2[2] * area]]);
        }
      }
    for (let j = 0; j < RSH; j++)
      for (let i = 0; i < RSW; i++) {
        const y = 1 - (2 * (j + 0.5)) / RSH,
          ph = ((i + 0.5) / RSW) * PI,
          c = Math.sqrt(1 - y * y),
          nx = c * Math.cos(ph),
          nz = c * Math.sin(ph),
          E = [0, 0, 0];
        for (const [q, a, b] of smp) {
          const dx = q[0] - nx * R0,
            dy = -y * R0,
            dz = q[2] - nz * R0,
            l2 = dx * dx + dy * dy + dz * dz,
            co = ((dx * nx + dy * y + dz * nz) / l2 / l2) * Math.abs(dy);
          if (co > 0) {
            const e = y > 0 ? a : b;
            E[0] += e[0] * co;
            E[1] += e[1] * co;
            E[2] += e[2] * co;
          }
        }
        out.set([...E, 1], (j * RSW + i) * 4);
      }
    device.queue.writeTexture({ texture: tRS }, toHalf(out), { bytesPerRow: RSW * 8 }, [RSW, RSH]);
  }
  //
  let cur = { sun: null, obs: null, lsun: null, lit: null, fresh: false };
  function setState(o, L) {
    const D = vlen(o),
      toC = o.map((v) => -v / D);
    let A = vmad(L, toC, -vdot(L, toC));
    A = vlen(A) < 1e-5 ? anyPerp(toC) : vnorm(A);
    put(3, o, D);
    put(4, L, sunR);
    put(5, A, cfg.ringBands);
    put(6, vcross(toC, A), cfg.calmDeck);
  }
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  //
  //
  function prepare(enc, o, L, lite, anchor) {
    const relight =
      !lite && (!cur.lit || (anchor ? !same(cur.lit, anchor) : !cur.lsun || vdot(cur.lsun, L) < Math.cos(0.25 * D2R)));
    const moved =
      !cur.sun ||
      (anchor || cur.fresh
        ? !same(cur.sun, L) || vlen(vmad(cur.obs, o, -1)) > 0
        : vdot(cur.sun, L) < 0.9999995 || vlen(vmad(cur.obs, o, -1)) > 5);
    if (!lite) {
      cur.fresh = false;
      if (!relight) cur.lsun = cur.lit;
    }
    if (!moved && !relight) return false;
    const B = Math.round(Math.asin(Math.abs(clamp(L[1], -1, 1))) / 0.01) * 0.01; //
    if (B !== rsKey) {
      bakeRS(B);
      rsKey = B;
    }
    const p = enc.beginComputePass({ label: 'sky.tables' });
    run(p, pDome, gDome, 64, 16);
    if (relight) {
      cur.lsun = cur.lit = anchor || L;
      const keepS = U.slice(16, 19);
      U.set(cur.lit, 16);
      device.queue.writeBuffer(bufL, 0, U);
      U.set(keepS, 16);
      for (const g of lightJobs) run(p, pLight, g, NCAP / 8, Math.min(NCAP, 1024) / 8);
      doMips(p, lm);
    }
    p.end();
    cur.sun = L;
    cur.obs = o;
    return true;
  }
  function prepNow(o, L, lite, anchor) {
    setState(o, L);
    device.queue.writeBuffer(bufU, 0, U);
    const e = device.createCommandEncoder();
    if (prepare(e, o, L, lite, anchor && vnorm(toL(anchor)))) device.queue.submit([e.finish()]);
  }
  const depthCache = new WeakMap();
  /*lockgeo*/ const lgDesc = {
    label: 'sky',
    colorAttachments: [{ view: null, loadOp: 'load', storeOp: 'store', clearValue: [0, 0, 0, cfg.outputAlpha] }],
  };
  const lgFill = (enc, view, g, p) => {
    lgDesc.colorAttachments[0].view = view;
    const q = enc.beginRenderPass(lgDesc);
    q.setBindGroup(0, G0);
    q.setBindGroup(1, g);
    q.setPipeline(p);
    q.draw(3);
    q.end();
    lgDesc.colorAttachments[0].view = null;
  };
  /*/lockgeo*/ function camOf(f) {
    const c = f.camera;
    if (!c) return null;
    const w = f.width ?? f.target.width,
      h = f.height ?? f.target.height;
    let R = c.right,
      Up = c.up,
      F = c.forward;
    if (c.view || c.viewRotation) {
      const m = Array.from(c.view || c.viewRotation);
      if (m.length === 9) (m.splice(3, 0, 0), m.splice(7, 0, 0));
      R = [m[0], m[4], m[8]];
      Up = [m[1], m[5], m[9]];
      F = [-m[2], -m[6], -m[10]];
    }
    return {
      R,
      U: Up,
      F,
      w,
      h,
      ty: c.fovY != null ? Math.tan((c.fovY * D2R) / 2) : c.tanHalfY,
      key: [...F, ...R, c.fovY, w, h, ...(f.observerOffset || [])].join(),
    };
  }
  let tileKey = '',
    tileWant = null;
  const want = (o, k) => {
    if (k.key !== tileKey) {
      tileKey = k.key;
      tileWant = wantTile(o, k, k.w / k.h, k.h);
    }
    return tileWant;
  };
  function norm(f) {
    //
    if (f.shot && typeof f.shot === 'object') {
      //
      const lk = f.shot.look?.sky || {};
      f = {
        ...f,
        gain: f.gain ?? lk.gain ?? (typeof f.shot.sky === 'number' ? f.shot.sky : 1),
        aureole: f.aureole ?? lk.aureole,
        starGain: f.starGain ?? lk.stars,
      };
    }
    if (!f.sun?.dir || (!f.targets && f.sunDir)) return f;
    const T = f.targets || {};
    return {
      ...f,
      sunDir: f.sun.dir,
      target: f.target || T.hdr,
      depth: f.depth && !f.depth.format ? f.depth : T.depthZ ? { texture: T.depthZ, mode: 'reversed' } : null,
      jitter: f.jitter || f.camera?.jitter,
    };
  }
  function render(f) {
    f = norm(f);
    if (f.rotation !== undefined) setRotation(f.rotation);
    const o = obsAt(f.observerOffset),
      L = vnorm(toL(f.sunDir)),
      k = camOf(f),
      { R, U: Up, F, w, h, ty } = k;
    prepNow(o, L, false, f.reliefSun || (cur.exact ? f.sunDir : null));
    cur.exact = false;
    if (cfg.detailTile && cfg.liveDetail) advanceTile(want(o, k), 2);
    else if (cfg.detailTile) advanceTile(null, 0);
    put(0, toL(R), (ty * w) / h);
    put(1, toL(Up), ty);
    put(2, toL(F), (2 * ty) / h);
    const dp = f.depth && f.depth.mode !== 'none' ? f.depth : null,
      mode = dp ? modeOf(dp.texture?.format === 'r32float' ? 'linear' : dp.mode) : 0;
    U[44] = cfg.exposureScale * (f.gain ?? 1);
    U[49] = cfg.aureole * (f.aureole ?? 1);
    U[73] = cfg.taper * (f.taper ?? 1);
    U[72] = cfg.lowSun * (f.lowSun ?? 1);
    U[75] = cfg.glowCore * (f.glowCore ?? 1);
    U[56] = w;
    U[57] = h;
    U[58] = dp ? (dp.clear ?? [0, 0, 1, 1e8][mode]) : 0;
    U[47] = (f.starGain ?? 1) * cfg.starGain;
    U[60] = f.jitter ? (f.jitter[0] * 2 * cfg.jitterSign) / w : 0;
    U[61] = f.jitter ? (-f.jitter[1] * 2 * cfg.jitterSign) / h : 0;
    device.queue.writeBuffer(bufU, 0, U);
    const P = pipeCache['r' + mode];
    if (!P) {
      pipes(mode);
      return false;
    }
    const enc = f.encoder || device.createCommandEncoder();
    const view = f.targetView || f.target.createView();
    /*lockgeo*/ if (
      mode === 1 &&
      f.encoder &&
      f.loadOp === 'load' &&
      !f.timestampWrites &&
      U[44] === 0 &&
      U[58] === 0 &&
      U[59] <= 0 &&
      typeof darkPipe === 'function' &&
      !(globalThis.__darkSkyOff ?? globalThis.__cfg?.darkSky === false)
    ) {
      const lgD = darkPipe(mode),
        key = dp.view || dp.texture;
      if (lgD) {
        let g = depthCache.get(key);
        if (!g) {
          g = bind(layoutD, [[0, dp.view || dp.texture.createView({ aspect: 'depth-only' })]]);
          depthCache.set(key, g);
        }
        if (deferFill(enc, lgFill, view, g, lgD)) return true;
      }
    }
    /*/lockgeo*/ const rp = enc.beginRenderPass({
      label: 'sky',
      colorAttachments: [
        {
          view,
          loadOp: f.loadOp || (mode ? 'load' : 'clear'),
          storeOp: 'store',
          clearValue: [0, 0, 0, cfg.outputAlpha],
        },
      ],
      ...(f.timestampWrites ? { timestampWrites: f.timestampWrites } : {}),
    });
    rp.setBindGroup(0, G0);
    if (mode) {
      const key = dp.view || dp.texture;
      let g = depthCache.get(key);
      if (!g) {
        g =
          mode === 3
            ? bind(layoutL, [[1, dp.view || dp.texture.createView()]])
            : bind(layoutD, [[0, dp.view || dp.texture.createView({ aspect: 'depth-only' })]]);
        depthCache.set(key, g);
      }
      rp.setBindGroup(1, g);
    }
    const dark =
      U[44] === 0 && U[59] <= 0 && !(globalThis.__darkSkyOff ?? globalThis.__cfg?.darkSky === false)
        ? darkPipe(mode)
        : null;
    if (dark) {
      rp.setPipeline(dark);
      rp.draw(3);
      rp.end();
      if (!f.encoder) device.queue.submit([enc.finish()]);
      return true;
    }
    rp.setPipeline(P[0]);
    rp.draw(3);
    if (cfg.starGain > 0 && f.stars !== false) {
      rp.setPipeline(P[1]);
      rp.setBindGroup(0, G0);
      rp.setVertexBuffer(0, bStars);
      rp.draw(4, nStars);
    }
    rp.end();
    if (!f.encoder) device.queue.submit([enc.finish()]);
    return true;
  }
  function settleNow(f) {
    f = norm(f);
    if (f.rotation !== undefined) setRotation(f.rotation);
    const o = obsAt(f.observerOffset),
      L = vnorm(toL(f.sunDir));
    cur.fresh = true;
    prepNow(o, L, false, f.reliefSun || f.sunDir);
    const k = camOf(f);
    if (cfg.detailTile && k) {
      //
      const w = want(o, k);
      if (w && tile && tile.src !== w) tile = null;
      if (!w) tile = null;
      advanceTile(w, tStrips.length, true);
    }
  }
  const settle = async (f) => {
    settleNow(f);
  };
  //
  const reset = (f) => {
    if (f && f.camera) settleNow(f);
    else {
      cur.lsun = null;
      cur.fresh = true;
      cur.exact = true;
      tile = null;
      put(16, [0, 0, 1], 0);
    }
  };
  //
  function sunLight(sunDir, off) {
    const o = obsAt(off),
      L = vnorm(toL(sunDir)),
      r = vlen(o);
    const rt = ringT(o, L),
      T = REFR.sunFlux(o, L, sunR, 200).map((v) => Math.min(1, v) * rt),
      l = lum(T);
    let app = L;
    const tm = -vdot(o, L);
    if (tm > 0) {
      const p = vmad(o, L, tm),
        b = vlen(p);
      if (b < R0 + 600 && b > R0 - tm * (0.03 + sunR)) {
        //
        const w = p.map((v) => v / b);
        let s = 0,
          sw = 0;
        const hTop = b - R0 + tm * (sunR + 0.02);
        for (let hb = 5; hb < hTop && l > 0; hb += Math.max(2, (tm * sunR) / 60)) {
          const q = hb > 560 ? { bend: 0, transmittance: [1, 1, 1] } : REFR.refractionAt(hb),
            dy = (R0 + hb - b) / tm - q.bend,
            v = dy / sunR;
          if (Math.abs(v) < 1) {
            const e = Math.sqrt(1 - v * v) * q.transmittance[1];
            s += e * hb;
            sw += e;
          }
        }
        {
          const ra = R0 + (sw > 0 ? s / sw : 30),
            ta = Math.sqrt(r * r - ra * ra);
          app = vnorm(
            vmad(
              o.map((v) => (-v / r) * ta),
              w,
              ra,
            ),
          );
        }
        if (b - R0 > 300)
          app = vnorm(
            vmad(
              app,
              L.map((v, i) => v - app[i]),
              smooth(300, 600, b - R0),
            ),
          );
      }
    }
    return {
      transmittance: T,
      visibility: l,
      irradiance: T,
      color: l > 1e-6 ? T.map((v) => v / l) : [1, 1, 1],
      direction: toW(app),
    };
  }
  const albAt = (n) => {
    const u = Math.atan2(n[0], n[2]) / (2 * PI) + 0.5,
      v = Math.acos(clamp(n[1], -1, 1)) / PI,
      i = (Math.min(gSmall.h - 1, (v * gSmall.h) | 0) * gSmall.w + Math.min(gSmall.w - 1, (u * gSmall.w) | 0)) * 4;
    return [gSmall.a[i], gSmall.a[i + 1], gSmall.a[i + 2]];
  };
  function cpuRadiance(o, d, L) {
    const tm = -vdot(o, d),
      b2 = vdot(o, o) - tm * tm;
    let tHit = Infinity,
      c = [0, 0, 0];
    if (tm > 0 && b2 < R0 * R0) {
      tHit = tm - Math.sqrt(R0 * R0 - b2);
      const p = vmad(o, d, tHit),
        n = p.map((v) => v / R0),
        m = vdot(n, L);
      if (m > 0) {
        const s = (m * ringT(p, L)) / PI;
        c = albAt(n).map((v) => v * s);
      }
    }
    if (Math.abs(d[1]) > 1e-6) {
      const t = -o[1] / d[1];
      if (t > 0 && t < tHit) {
        const q = vmad(o, d, t),
          x = rx(Math.hypot(q[0], q[2]));
        if (inRing(x)) {
          const ts = -vdot(q, L),
            vis = (ts > 0 && vlen(vmad(q, L, ts)) < R0 ? 0 : 1) * cfg.rings.gain,
            R = rings.cpu().ringShade(x, 0.03, 0, L[1], -d[1], -vdot(d, L));
          c = c.map((v, i) => v * R[3] + R[i] * vis);
        }
      }
    }
    return c;
  }
  //
  function computeSH(sunDir, off) {
    const o = obsAt(off),
      L = vnorm(toL(sunDir)),
      sh = Array.from({ length: 9 }, () => [0, 0, 0]),
      N = 512;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * (i + 0.5)) / N,
        r = Math.sqrt(1 - z * z),
        a = i * 2.39996323,
        w = [r * Math.cos(a), z, r * Math.sin(a)],
        c = cpuRadiance(o, toL(w), L),
        b = shBasis(w);
      for (let k = 0; k < 9; k++) for (let j = 0; j < 3; j++) sh[k][j] += (c[j] * b[k] * 4 * PI) / N;
    }
    const A = [PI, (2 * PI) / 3, (2 * PI) / 3, (2 * PI) / 3, PI / 4, PI / 4, PI / 4, PI / 4, PI / 4];
    return sh.map((c, k) => c.map((v) => v * A[k]));
  }
  let shCache = null;
  function irradianceSH(sunDir, off) {
    const key = Array.from(sunDir).join() + '|' + (off ? Array.from(off).join() : '');
    if (!shCache || shCache.key !== key) shCache = { key, sh: computeSH(sunDir, off) };
    return shCache.sh;
  }
  function irradiance(n, sunDir, off) {
    const sh = irradianceSH(sunDir, off),
      b = shBasis(vnorm(n));
    return [0, 1, 2].map((j) =>
      Math.max(
        0,
        sh.reduce((s, c, k) => s + c[j] * b[k], 0),
      ),
    );
  }
  function meter(f) {
    const o = obsAt(f.observerOffset),
      L = vnorm(toL(f.sunDir)),
      cm = camOf({ camera: f.camera, width: 16, height: 9 }),
      c = { forward: cm.F, right: cm.R, up: cm.U },
      ty = cm.ty,
      v = [];
    for (let j = 0; j < 18; j++)
      for (let i = 0; i < 32; i++) {
        const d = toL(
          vnorm(vmad(vmad(c.forward, c.right, ((i + 0.5) / 16 - 1) * ty * 1.78), c.up, ((j + 0.5) / 9 - 1) * ty)),
        );
        v.push(lum(cpuRadiance(o, d, L)));
      }
    //
    const toC = o.map((v) => -v / vlen(o)),
      A = vmad(L, toC, -vdot(L, toC));
    if (vdot(toC, L) > 0.5 && vlen(A) > 1e-4)
      for (const k of [0.97, 0.985, 0.995]) {
        const side = vnorm(A),
          sn = (R0 * k) / vlen(o),
          d = vmad(
            toC.map((v) => v * Math.sqrt(1 - sn * sn)),
            side,
            sn,
          );
        const t = -vdot(o, d),
          z = t - R0 * Math.sqrt(1 - k * k),
          m = vdot(vnorm(vmad(o, d, z)), L);
        const zc = vdot(toL(c.forward), d);
        if (
          m > 0 &&
          zc > 0 &&
          Math.abs(vdot(toL(c.right), d)) / zc < ty * 1.78 &&
          Math.abs(vdot(toL(c.up), d)) / zc < ty
        )
          for (let i = 0; i < 12; i++) v.push((m * 0.8) / PI);
      }
    if (cfg.aureole > 0 && vdot(toC, L) > 0.3 && vlen(A) > 1e-4) {
      //
      const side = vnorm(A),
        D = vlen(o),
        sn = (R0 - 150) / D,
        d = vmad(
          toC.map((v) => v * Math.sqrt(1 - sn * sn)),
          side,
          sn,
        ),
        zc = vdot(toL(c.forward), d);
      const lit = smooth(-0.22, 0.06, vdot(side, L));
      if (
        zc > 0 &&
        lit > 0 &&
        Math.abs(vdot(toL(c.right), d)) / zc < ty * 1.78 &&
        Math.abs(vdot(toL(c.up), d)) / zc < ty
      ) {
        const th = Math.acos(clamp(vdot(d, L), -1, 1)) / D2R,
          ph = 0.4 / (1 + (th * th) / 4) ** 0.7 + 0.45 / (1 + (th * th) / 100) + 0.15 / (1 + (th * th) / 600),
          x = 0.5 * lit * ph * 0.13 * cfg.aureole;
        const hg = (c, g) => (1 - g * g) / (4 * PI * Math.max(1 + g * g - 2 * g * c, 1e-4) ** 1.5),
          cc = vdot(d, L);
        const hc = cfg.glowCore > 0 ? 0.5 * lit * (0.6 * hg(cc, 0.9) + 0.4 * hg(cc, 0.65)) * 0.5 * cfg.glowCore : 0,
          core = hc > 0 ? hc / (1 + (hc * 2.5) / cfg.glowCore) : 0;
        for (let i = 0; i < 12; i++) v.push(1.5 * (x / (1 + 9 * x) + 0.01 + 0.3 * core));
      }
    }
    v.sort((a, b) => a - b);
    return Math.max(
      v[Math.floor(v.length * 0.985)] * 0.6,
      0.5 * v[Math.floor(v.length * 0.97)] + 0.5 * v[Math.floor(v.length * 0.85)],
    );
  }
  //
  let env = null;
  function makeEnv() {
    const n = 128,
      M = 8,
      raw = mkT([n, n, 6], 'rgba16float', M),
      pre = mkT([n, n, 6], 'rgba16float', 6, ST | TU.COPY_DST),
      irr = mkT([16, 16, 6], 'rgba16float');
    const mv = (t, m) => mipV(t, m, '2d-array'),
      cube = (t) => t.createView({ dimension: 'cube' }),
      rc = cube(raw);
    const strip = mkT([n * 12, n * 2], 'rgba16float', 1, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING),
      gr = (m) => Math.max(1, Math.ceil((n >> m) / 8));
    //
    const mode = [1, 2, 3, 0].find((k) => pipeCache['r' + k]);
    let gD = null;
    if (mode) {
      const t = mkT([1, 1], mode === 3 ? 'r32float' : 'depth32float', 1, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
      gD = mode === 3 ? bind(layoutL, [[1, t.createView()]]) : bind(layoutD, [[0, t.createView()]]);
    }
    const jb = (md, x = 0, y = 0) => job(0, 0, md, owned, [x, y, 0, 0]),
      box = jb(7);
    env = {
      raw,
      pre,
      irr,
      pipe: pipeCache['r' + mode][0],
      gD,
      stripV: strip.createView(),
      view: cube(pre),
      irrView: cube(irr),
      steps: [
        [aux(jb(6, cfg.exposureScale, cfg.maxRadiance), { d: mv(raw, 0), l: mv(strip, 0, '2d-array') }), 16, 16, 6],
      ],
    };
    for (let m = 1; m < M; m++) env.steps.push([aux(box, { d: mv(raw, m), l: mv(raw, m - 1) }), gr(m), gr(m), 6]);
    for (let m = 1; m < 6; m++) env.steps.push([aux(jb(8, m / 5), { c: rc, d: mv(pre, m) }), gr(m), gr(m), 6]);
    env.steps.push([aux(jb(8, 9), { c: rc, d: mv(irr, 0) }), 2, 2, 6]);
  }
  function updateEnvironment(sunDir, off) {
    if (!env) makeEnv();
    const o = obsAt(off),
      L = vnorm(toL(sunDir)),
      key = [...L, ...o].map((v) => v.toPrecision(4)).join();
    if (env.key !== key) {
      U[44] = cfg.exposureScale;
      U[49] = cfg.aureole;
      U[75] = cfg.glowCore;
      U[73] = 0;
      prepNow(o, L, true);
      put(0, toL([1, 0, 0]));
      put(1, toL([0, 1, 0]));
      put(2, toL([0, 0, 1]));
      U[59] = 128;
      device.queue.writeBuffer(bufE, 0, U);
      U[59] = 0;
      const e = device.createCommandEncoder();
      const rp = e.beginRenderPass({
        label: 'sky.envCapture',
        colorAttachments: [{ view: env.stripV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      rp.setPipeline(env.pipe);
      rp.setBindGroup(0, GE);
      if (env.gD) rp.setBindGroup(1, env.gD);
      rp.draw(3);
      rp.end();
      const p = e.beginComputePass({ label: 'sky.envFilter' });
      doMips(p, env.steps);
      p.end();
      e.copyTextureToTexture({ texture: env.raw }, { texture: env.pre }, [128, 128, 6]);
      device.queue.submit([e.finish()]);
      env.key = key;
    }
    return {
      prefiltered: env.view,
      prefilteredTexture: env.pre,
      mipCount: 6,
      irradiance: env.irrView,
      irradianceTexture: env.irr,
    };
  }
  setRotation(cfg.skyRotation || null);
  const loadMs = performance.now() - tStart;
  return {
    render,
    settle,
    reset,
    setRotation,
    sunLight,
    irradiance,
    irradianceSH,
    updateEnvironment,
    meter,
    get centerDirection() {
      return toW(capC).map((v) => -v);
    },
    planetAngularRadius: Math.asin(R0 / dist0),
    //
    limbDistance: (d) => {
      const l = vnorm(toL(d)),
        w = capC.map((v) => -v);
      return Math.atan2(vlen(vcross(l, w)), vdot(l, w)) - Math.asin(R0 / dist0);
    },
    ready: (mode) => {
      darkPipe(modeOf(mode));
      return pipes(modeOf(mode)).then(() => true);
    },
    encoding: {
      sunIrradiance: cfg.exposureScale,
      exposureScale: cfg.exposureScale,
      sunDiskScale: cfg.sunDiskScale,
      sunDiskRadiance: diskL,
      sunAngularRadius: sunR,
    },
    stats: () => ({ skyLoadMs: loadMs, skyBakeMs: bakeMs }),
    dispose() {
      wx.dispose();
      owned.forEach((o) => o.destroy());
    },
  };
}
function shBasis([x, y, z]) {
  return [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y),
  ];
}

export { createSky, SKY_DEFAULTS, loadWeather };
