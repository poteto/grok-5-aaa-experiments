import { CARD, CARDS, CARD_MIPS, MAXC, dec } from './layout.js';

const CSTRIDE = 9;

function unplane(B, n) {
  const o = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++) {
    let v = 0;
    const r = c * n;
    for (let i = 0; i < n; i++) {
      v = (v + B[r + i]) & 255;
      o[i * 4 + c] = v;
    }
  }
  for (let i = 0; i < n * 4; i += 4) {
    o[i] += o[i + 1];
    o[i + 2] += o[i + 1];
  }
  return o;
}

export function upload(dev, buf) {
  const hl = new Uint32Array(buf, 0, 1)[0];
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const { AW, AH, TW, TH, clusters } = meta,
    nC = CARDS * CARD * CARD * 4,
    nA = AW * AH;
  if (meta.v !== 3 || buf.byteLength !== 4 + hl + nC + nA * 5 + TW * TH)
    throw new Error('reflection proxy has the wrong size');
  const raw = new Uint8Array(buf, 4 + hl),
    B = unplane(raw.subarray(0, nC), nC / 4),
    C = unplane(raw.subarray(nC, nC + nA * 4), nA);
  const lut = Float32Array.from({ length: 256 }, (_, i) => dec(i) / MAXC);
  const q8 = Uint8Array.from(lut, (v) => Math.round(255 * Math.sqrt(v)));
  const U = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
  let bytes = 0;
  const card = dev.createTexture({
    label: 'interior.rfCard',
    size: [CARD, CARD, CARDS],
    mipLevelCount: CARD_MIPS,
    format: 'rgba8unorm',
    usage: U,
  });
  let cur = new Float32Array(nC);
  for (let i = 0; i < nC; i += 4) {
    cur[i] = lut[B[i]];
    cur[i + 1] = lut[B[i + 1]];
    cur[i + 2] = lut[B[i + 2]];
    cur[i + 3] = B[i + 3] / 255;
  }
  const mean = [0, 0, 0];
  for (let m = 0, s = CARD; m < CARD_MIPS; m++, s >>= 1) {
    const o8 = new Uint8Array(cur.length);
    for (let i = 0; i < cur.length; i += 4) {
      o8[i] = 255 * Math.sqrt(cur[i]) + 0.5;
      o8[i + 1] = 255 * Math.sqrt(cur[i + 1]) + 0.5;
      o8[i + 2] = 255 * Math.sqrt(cur[i + 2]) + 0.5;
      o8[i + 3] = 255 * cur[i + 3] + 0.5;
    }
    dev.queue.writeTexture({ texture: card, mipLevel: m }, o8, { bytesPerRow: s * 4, rowsPerImage: s }, [s, s, CARDS]);
    bytes += o8.length;
    if (m === CARD_MIPS - 1) {
      for (let i = 0; i < cur.length; i += 4)
        for (let c = 0; c < 3; c++) mean[c] += (cur[i + c] * MAXC) / (CARDS * s * s);
      break;
    }
    const s2 = s >> 1,
      nx = new Float32Array(s2 * s2 * CARDS * 4);
    for (let l = 0; l < CARDS; l++)
      for (let y = 0; y < s2; y++)
        for (let x = 0; x < s2; x++) {
          const i = ((l * s + y * 2) * s + x * 2) * 4,
            o = ((l * s2 + y) * s2 + x) * 4;
          let ws = 0,
            r = 0,
            g = 0,
            b = 0,
            a = 0;
          for (let k = 0; k < 4; k++) {
            const j = i + (k & 1) * 4 + (k >> 1) * s * 4,
              w = 1.01 - cur[j + 3];
            ws += w;
            r += cur[j] * w;
            g += cur[j + 1] * w;
            b += cur[j + 2] * w;
            a += cur[j + 3];
          }
          nx[o] = r / ws;
          nx[o + 1] = g / ws;
          nx[o + 2] = b / ws;
          nx[o + 3] = a / 4;
        }
    cur = nx;
  }
  const A = new Uint8Array(nA * 4);
  for (let i = 0; i < nA * 4; i += 4) {
    A[i] = q8[C[i]];
    A[i + 1] = q8[C[i + 1]];
    A[i + 2] = q8[C[i + 2]];
    A[i + 3] = C[i + 3];
  }
  const col = dev.createTexture({ label: 'interior.rfImp', size: [AW, AH], format: 'rgba8unorm', usage: U });
  dev.queue.writeTexture({ texture: col }, A, { bytesPerRow: AW * 4 }, [AW, AH]);
  const dep = dev.createTexture({ label: 'interior.rfImpDepth', size: [AW, AH], format: 'r8unorm', usage: U });
  dev.queue.writeTexture({ texture: dep }, raw.subarray(nC + nA * 4, nC + nA * 5), { bytesPerRow: AW }, [AW, AH]);
  const top = dev.createTexture({ label: 'interior.rfTops', size: [TW, TH], format: 'r8unorm', usage: U });
  dev.queue.writeTexture({ texture: top }, raw.subarray(nC + nA * 5), { bytesPerRow: TW }, [TW, TH]);
  bytes += nA * 5 + TW * TH;
  const D = new Float32Array(clusters.length * CSTRIDE * 4);
  clusters.forEach((K, i) => {
    const o = i * CSTRIDE * 4;
    D.set([...K.c, Math.cos(K.a), ...K.h, Math.sin(K.a), Math.hypot(...K.h), 0, 0, 0], o);
    K.views.forEach((v, j) => D.set(v, o + 12 + j * 4));
  });
  const tab = dev.createBuffer({
    label: 'interior.rfImpTab',
    size: D.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  dev.queue.writeBuffer(tab, 0, D);
  return { card, col, dep, top, tab, mean, bytes: bytes + D.byteLength, all: [card, col, dep, top, tab] };
}
