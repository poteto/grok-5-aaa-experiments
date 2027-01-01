import { Geo, MAT } from '../station/geo.js';
import { unpackU8 } from '../engine/zstd.js';
import { decodedAsset as __slDecodeAsset } from '../engine/speed-load-cache.js';

export async function readAsset(name = 'rock.bin') {
  const url = new URL('../../assets/stonefx/' + name, import.meta.url);
  const buf = await (await fetch(url)).arrayBuffer();
  return unlayRock(await unpackU8(buf));
}

function unlayRock(src) {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (dv.getUint32(0, true) !== 0x344b4352) return src;
  const nv = dv.getUint32(4, true),
    nt = dv.getUint32(8, true),
    il = dv.getUint32(16, true),
    mask = dv.getUint32(20, true);
  const out = new Uint8Array(16 + 18 * nv + il),
    P = 24 + il;
  out.set(src.subarray(0, 16));
  out[3] = 0x33;
  out.set(src.subarray(24, P), 16 + 18 * nv);
  const A = new Int32Array(nv).fill(-1),
    B = new Int32Array(nv).fill(-1),
    I = new Int32Array(nt * 3);
  for (let i = 0, o = 24, hw = 0; i < I.length; i++) {
    let z = 0,
      sh = 0,
      b;
    do {
      b = src[o++];
      z |= (b & 127) << sh;
      sh += 7;
    } while (b & 128);
    const v = hw - (z & 1 ? -((z + 1) >> 1) : z >> 1);
    if (v >= hw) hw = v + 1;
    I[i] = v;
  }
  const see = (a, q) => {
    if (q < a) {
      if (A[a] < 0) A[a] = q;
      else if (B[a] < 0 && q !== A[a]) B[a] = q;
    }
  };
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t],
      j = I[t + 1],
      k = I[t + 2];
    see(i, j);
    see(i, k);
    see(j, k);
    see(j, i);
    see(k, i);
    see(k, j);
  }
  const V = new Int32Array(nv);
  for (let c = 0; c < 15; c++) {
    const wide = c < 3,
      at = (wide ? c * 2 : c + 3) * nv;
    if ((c >= 3 && c < 6) || !(mask & (1 << c))) {
      out.set(src.subarray(P + at, P + at + nv * (wide ? 2 : 1)), 16 + at);
      continue;
    }
    for (let i = 0; i < nv; i++) {
      const a = A[i],
        b = B[i],
        pr = b >= 0 ? (V[a] + V[b]) >> 1 : a >= 0 ? V[a] : i ? V[i - 1] : 0;
      if (wide) {
        const z = src[P + at + i] | (src[P + at + nv + i] << 8),
          v = ((pr + ((z >>> 1) ^ -(z & 1))) << 16) >> 16,
          d = (v - (i ? V[i - 1] : 0)) & 0xffff;
        V[i] = v;
        out[16 + at + i] = d & 255;
        out[16 + at + nv + i] = d >> 8;
      } else {
        const z = src[P + at + i];
        out[16 + at + i] = V[i] = (pr + ((z >>> 1) ^ -(z & 1))) & 255;
      }
    }
  }
  return out;
}

export function decodeRock(raw) {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
    magic = dv.getUint32(0, true),
    nv = dv.getUint32(4, true),
    nt = dv.getUint32(8, true),
    nb = dv.getUint32(12, true);
  let o = 16;
  const pl = () => {
    const p = raw.subarray(o, o + nv);
    o += nv;
    return p;
  };
  const g = new Geo(nv),
    F = g.f,
    B = g.b;
  for (let k = 0; k < 3; k++) {
    const lo = pl(),
      hi = pl();
    let a = 0;
    for (let i = 0; i < nv; i++) {
      a = (a + (lo[i] | (hi[i] << 8))) & 0xffff;
      F[i * 8 + k] = ((a << 16) >> 16) / 200;
    }
  }
  const np = [pl(), pl(), pl()];
  const [sky, cav, flow, expo, fresh, wear, ka, kb, dmg] = Array.from({ length: 9 }, pl);
  const I = new Uint32Array(nt * 3);
  let hw = 0;
  for (let i = 0; i < I.length; i++) {
    let z = 0,
      sh = 0,
      b;
    do {
      b = raw[o++];
      z |= (b & 127) << sh;
      sh += 7;
    } while (b & 128);
    const d = z & 1 ? -((z + 1) >> 1) : z >> 1,
      v = hw - d;
    if (v >= hw) hw = v + 1;
    I[i] = v;
  }
  if (magic === 0x334b4352) {
    const nx = new Float64Array(nv),
      ny = new Float64Array(nv),
      nz = new Float64Array(nv);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        oa = a * 8,
        ob = b * 8,
        oc = c * 8;
      const ux = F[ob] - F[oa],
        uy = F[ob + 1] - F[oa + 1],
        uz = F[ob + 2] - F[oa + 2];
      const vx = F[oc] - F[oa],
        vy = F[oc + 1] - F[oa + 1],
        vz = F[oc + 2] - F[oa + 2];
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx;
      nx[a] += cx;
      ny[a] += cy;
      nz[a] += cz;
      nx[b] += cx;
      ny[b] += cy;
      nz[b] += cz;
      nx[c] += cx;
      ny[c] += cy;
      nz[c] += cz;
    }
    for (let i = 0; i < nv; i++) {
      const l = Math.hypot(nx[i], ny[i], nz[i]) || 1,
        q = i * 32;
      B[q + 12] = (Math.round((nx[i] / l) * 127) + np[0][i]) & 255;
      B[q + 13] = (Math.round((ny[i] / l) * 127) + np[1][i]) & 255;
      B[q + 14] = (Math.round((nz[i] / l) * 127) + np[2][i]) & 255;
    }
  } else {
    for (let k = 0; k < 3; k++) {
      const p = np[k];
      for (let i = 0; i < nv; i++) B[i * 32 + 12 + k] = p[i];
    }
  }
  for (let i = 0; i < nv; i++) {
    const q = i * 32;
    F[i * 8 + 4] = 1000 + flow[i] / 255;
    F[i * 8 + 5] = expo[i] / 255;
    B[q + 24] = MAT.ROCK;
    B[q + 25] = fresh[i];
    B[q + 26] = wear[i];
    B[q + 27] = Math.round(cav[i] * 0.8);
    B[q + 28] = ka[i];
    B[q + 29] = kb[i];
    B[q + 30] = dmg[i];
    B[q + 31] = Math.round(255 * Math.min(1, 0.45 + (0.75 * sky[i]) / 255));
  }
  g.nv = nv;
  g.idx = I;
  g.ni = I.length;
  return { g, nb };
}

export async function decodeRockAsset(buf) {
  const { g, nb } = decodeRock(unlayRock(await unpackU8(buf)));
  return { b: g.b, idx: g.idx, nv: g.nv, ni: g.ni, nb };
}

export async function editWorld(world) {
  const mesh = world.meshes.find((m) => m.name === 'rock' && !m.inst);
  if (!mesh) return;
  const r = await __slDecodeAsset(
    'stonefx/rock.js',
    'decodeRockAsset',
    new URL('../../assets/stonefx/rock.bin', import.meta.url),
    decodeRockAsset,
  );
  const g = new Geo(1);
  g.buf = r.b.buffer;
  g.cap = r.nv;
  g.b = r.b;
  g.f = new Float32Array(r.b.buffer, r.b.byteOffset, r.b.byteLength >> 2);
  g.s = new Int8Array(r.b.buffer, r.b.byteOffset, r.b.byteLength);
  g.u = new Uint32Array(r.b.buffer, r.b.byteOffset, r.b.byteLength >> 2);
  g.idx = r.idx;
  g.nv = r.nv;
  g.ni = r.ni;
  mesh.geo = g;
  world.info.stoneRock = g;
}
