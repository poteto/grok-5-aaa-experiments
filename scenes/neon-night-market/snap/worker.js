const GW = 14,
  IRR_MAX = 64,
  IRR_Q = 1023;
const decIrr = (q) => (2 ** ((q / IRR_Q) * 16) - 1) * (IRR_MAX / 65535);
function rgb9e5(r, g, b) {
  const M = 65408;
  r = Math.min(M, Math.max(0, r));
  g = Math.min(M, Math.max(0, g));
  b = Math.min(M, Math.max(0, b));
  const m = Math.max(r, g, b);
  if (m < 1e-8) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(m))) + 16;
  let d = Math.pow(2, e - 24);
  if (Math.floor(m / d + 0.5) === 512) {
    d *= 2;
    e++;
  }
  return (Math.floor(r / d + 0.5) | (Math.floor(g / d + 0.5) << 9) | (Math.floor(b / d + 0.5) << 18) | (e << 27)) >>> 0;
}

async function fetchGunzip(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('fetch failed: ' + url + ' (' + r.status + ')');
  const buf = await r.arrayBuffer();
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) {
    return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return buf;
}

function decodeCodec(buf) {
  const u8 = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
  let off = 4 + hl;
  const nv = H.nv,
    ni = H.ni;
  const s16 = () => {
    const o = new Int32Array(nv);
    let p = 0;
    for (let i = 0; i < nv; i++) {
      const z = u8[off + i] | (u8[off + nv + i] << 8);
      p = (p + ((z >>> 1) ^ -(z & 1))) & 0xffff;
      o[i] = p;
    }
    off += nv * 2;
    return o;
  };
  const s8 = () => {
    const o = new Uint8Array(nv);
    let p = 0;
    for (let i = 0; i < nv; i++) {
      p = (p + u8[off + i]) & 255;
      o[i] = p;
    }
    off += nv;
    return o;
  };
  const gb = new ArrayBuffer(Math.max(1, nv) * GW * 4),
    U = new Uint32Array(gb),
    F = new Float32Array(gb);
  const px = s16(),
    py = s16(),
    pz = s16();
  for (const c of H.chunks)
    for (let i = c.v0; i < c.v0 + c.nv; i++) {
      const o = i * GW;
      F[o] = c.o[0] + px[i] * c.q;
      F[o + 1] = c.o[1] + py[i] * c.q;
      F[o + 2] = c.o[2] + pz[i] * c.q;
    }
  const nx = s16(),
    ny = s16();
  for (let i = 0; i < nv; i++) U[i * GW + 3] = ((nx[i] << 4) & 0xffff) | (((ny[i] << 4) & 0xffff) << 16);
  const uu = s16(),
    uv = s16();
  const cr = s8(),
    cg = s8(),
    cb = s8(),
    mt = s8();
  const atlSet = new Set(H.atlasMats || []);
  for (let i = 0; i < nv; i++) {
    const o = i * GW,
      atl = atlSet.has(mt[i]),
      cu = mt[i] >= 64,
      k = atl ? 1 / 65535 : cu ? 1 / 4096 : 1 / 1024,
      b = atl ? 0 : cu ? 8 : 16;
    F[o + 4] = uu[i] * k - b;
    F[o + 5] = uv[i] * k - b;
    U[o + 6] = cr[i] | (cg[i] << 8) | (cb[i] << 16) | (mt[i] << 24);
  }
  const pack4 = (w) => {
    const a = s8(),
      b = s8(),
      c = s8(),
      d = s8();
    for (let i = 0; i < nv; i++) U[i * GW + w] = a[i] | (b[i] << 8) | (c[i] << 16) | (d[i] << 24);
  };
  pack4(7);
  pack4(8);
  const ax = s16();
  for (let i = 0; i < nv; i++) F[i * GW + 9] = H.aux[ax[i]] ?? 0;
  const ir = s16(),
    ig = s16(),
    ib = s16();
  for (let i = 0; i < nv; i++) U[i * GW + 10] = rgb9e5(decIrr(ir[i]), decIrr(ig[i]), decIrr(ib[i]));
  pack4(11);
  pack4(12);
  const I = new Uint32Array(ni);
  let hw = 0;
  for (let i = 0; i < ni; i++) {
    let v = 0,
      s = 0,
      b;
    do {
      b = u8[off++];
      v |= (b & 127) << s;
      s += 7;
    } while (b & 128);
    const x = hw - v;
    I[i] = x;
    if (x >= hw) hw = x + 1;
  }
  const tail = H.tail ? u8.slice(u8.length - H.tail) : null;
  return { H, U, I, nv, ni, tail };
}

const tag = (u8, s) =>
  u8.length > 8 &&
  u8[0] === s.charCodeAt(0) &&
  u8[1] === s.charCodeAt(1) &&
  u8[2] === s.charCodeAt(2) &&
  u8[3] === s.charCodeAt(3);

const isDepth = (buf, w, h) => buf.byteLength !== w * h * 2 && tag(new Uint8Array(buf), 'ZPK1');
const isMesh = (buf) => tag(new Uint8Array(buf), 'MPK1');

const paeth = (a, b, c) => {
  const p = a + b - c,
    pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

function unpackDepth(buf) {
  const V = new DataView(buf),
    w = V.getUint32(4, true),
    h = V.getUint32(8, true),
    n = w * h;
  const u8 = new Uint8Array(buf, 12),
    out = new Uint16Array(n);
  let e = n;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      let r = u8[i];
      if (r === 255) {
        r = u8[e] | (u8[e + 1] << 8);
        e += 2;
      }
      const a = x > 0 ? out[i - 1] : y > 0 ? out[i - w] : 0,
        b = y > 0 ? out[i - w] : a,
        c = x > 0 && y > 0 ? out[i - w - 1] : b;
      out[i] = paeth(a, b, c) + ((r >>> 1) ^ -(r & 1));
    }
  return { w, h, u16: out };
}

const slotOf = (a, b) => ((Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 18) * 3;

function meshIndices(u8, o, p, ni) {
  const I = new Uint32Array(ni);
  let hw = 0;
  for (let i = 0; i < ni; i++) {
    const c = u8[o + i];
    if (c === 0) I[i] = hw++;
    else if (c <= 32) I[i] = I[i - c];
    else {
      let u = 0,
        s = 0,
        b;
      do {
        b = u8[p++];
        u |= (b & 127) << s;
        s += 7;
      } while (b & 128);
      I[i] = hw - 1 - u;
    }
  }
  return I;
}

function meshPositions(u8, p0, p1, p2, I, nv) {
  const X = new Int32Array(nv),
    Y = new Int32Array(nv),
    Z = new Int32Array(nv),
    E = new Int32Array(3 << 14).fill(-1);
  let hw = 0;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t],
      i1 = I[t + 1],
      i2 = I[t + 2];
    if (i0 >= hw || i1 >= hw || i2 >= hw)
      for (let k = 0; k < 3; k++) {
        const v = I[t + k];
        if (v < hw) continue;
        let a = I[t + (k === 2 ? 0 : k + 1)],
          b = I[t + (k === 0 ? 2 : k - 1)],
          c;
        if (a < hw && b < hw) {
          const e = slotOf(b, a);
          if (E[e] === b && E[e + 1] === a) c = E[e + 2];
          else b = c = a;
        } else a = b = c = a < hw ? a : b < hw ? b : v - 1;
        if (a < 0) a = b = c = 0;
        let r = u8[p0++],
          s,
          q;
        if (r > 127) {
          r &= 127;
          s = 7;
          do {
            q = u8[p0++];
            r |= (q & 127) << s;
            s += 7;
          } while (q & 128);
        }
        X[v] = X[a] + X[b] - X[c] + ((r >>> 1) ^ -(r & 1));
        r = u8[p1++];
        if (r > 127) {
          r &= 127;
          s = 7;
          do {
            q = u8[p1++];
            r |= (q & 127) << s;
            s += 7;
          } while (q & 128);
        }
        Y[v] = Y[a] + Y[b] - Y[c] + ((r >>> 1) ^ -(r & 1));
        r = u8[p2++];
        if (r > 127) {
          r &= 127;
          s = 7;
          do {
            q = u8[p2++];
            r |= (q & 127) << s;
            s += 7;
          } while (q & 128);
        }
        Z[v] = Z[a] + Z[b] - Z[c] + ((r >>> 1) ^ -(r & 1));
        hw++;
      }
    let e = slotOf(i0, i1);
    E[e] = i0;
    E[e + 1] = i1;
    E[e + 2] = i2;
    e = slotOf(i1, i2);
    E[e] = i1;
    E[e + 1] = i2;
    E[e + 2] = i0;
    e = slotOf(i2, i0);
    E[e] = i2;
    E[e + 1] = i0;
    E[e + 2] = i1;
  }
  return [X, Y, Z];
}

function unpackMesh(buf) {
  const u8 = new Uint8Array(buf),
    V = new DataView(buf),
    hl = V.getUint32(4, true);
  const head = u8.subarray(8, 8 + hl),
    H = JSON.parse(new TextDecoder().decode(head));
  const nv = H.nv;
  let o = 8 + hl;
  const at = [o + 20];
  for (let k = 0; k < 5; k++) at.push(at[k] + V.getUint32(o + k * 4, true));
  const I = meshIndices(u8, at[0], at[1], H.totalI);
  const P = meshPositions(u8, at[2], at[3], at[4], I, nv);
  o = at[5];
  const m = H.cutN,
    cut = new Uint32Array(m * 5);
  for (let c = 0; c < 5; c++) {
    let s = 0;
    const q = o + c * 4 * m;
    for (let i = 0; i < m; i++) {
      const z = u8[q + i] | (u8[q + m + i] << 8) | (u8[q + 2 * m + i] << 16) | (u8[q + 3 * m + i] << 24);
      s = (s + ((z >>> 1) ^ -(z & 1))) | 0;
      cut[i * 5 + c] = s;
    }
  }
  return { H, P, I, cut: new Float32Array(cut.buffer) };
}

function decodeDepthPaeth(buf, w, h, zShift) {
  const raw = new Uint8Array(buf);
  const hiOff = w * h;
  const packed = isDepth(buf, w, h);
  const u16 = packed ? unpackDepth(buf).u16 : new Uint16Array(w * h);
  if (!packed)
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        const a = x > 0 ? u16[idx - 1] : 0;
        const b = y > 0 ? u16[idx - w] : 0;
        const c0 = x > 0 && y > 0 ? u16[idx - w - 1] : 0;
        const p = a + b - c0;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c0);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c0;
        const dd = raw[idx] | (raw[hiOff + idx] << 8);
        u16[idx] = (pr + dd) & 0xffff;
      }
    }
  if (zShift) {
    for (let i = 0; i < u16.length; i++) u16[i] = (u16[i] << zShift) & 0xffff;
  }
  return u16;
}

function decodeWideDepth(buf) {
  if (isMesh(buf)) return decodePackedMesh(buf);
  const u8 = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
  let off = 4 + hl;
  const nv = H.nv,
    invS = 1 / (H.scale || 4000);
  const s24 = () => {
    const o = new Float32Array(nv);
    let p = 0;
    if (H.v === 3) {
      for (let i = 0; i < nv; i++) {
        const z = u8[off + i] | (u8[off + nv + i] << 8);
        const dd = z & 1 ? -((z + 1) >>> 1) : z >>> 1;
        p += dd;
        o[i] = p * invS;
      }
      off += nv * 2;
    } else {
      for (let i = 0; i < nv; i++) {
        const z = u8[off + i] | (u8[off + nv + i] << 8) | (u8[off + nv * 2 + i] << 16);
        const dd = z & 1 ? -((z + 1) >>> 1) : z >>> 1;
        p += dd;
        o[i] = p * invS;
      }
      off += nv * 3;
    }
    return o;
  };
  const px = s24(),
    py = s24(),
    pz = s24();
  const gb = new ArrayBuffer(Math.max(1, nv) * 12),
    U = new Uint32Array(gb),
    F = new Float32Array(gb);
  for (let i = 0; i < nv; i++) {
    const o = i * 3;
    F[o] = px[i];
    F[o + 1] = py[i];
    F[o + 2] = pz[i];
  }
  const decIdx = (n, blen) => {
    const I = new Uint32Array(n);
    let hw = 0,
      p = off;
    for (let i = 0; i < n; i++) {
      let u = 0,
        sh = 0,
        b;
      do {
        b = u8[p++];
        u |= (b & 127) << sh;
        sh += 7;
      } while (b & 128);
      const v = u & 1 ? -((u + 1) >>> 1) : u >>> 1;
      const x = hw - v;
      I[i] = x;
      if (x >= hw) hw = x + 1;
    }
    off += blen;
    return I;
  };
  const I = new Uint32Array(H.totalI);
  if (H.v === 4) {
    for (const sm of Object.values(H.shots)) {
      const n = sm.nz + sm.ncs + sm.ncp,
        v0 = sm.v0 || 0;
      let hw = 0,
        p = off;
      for (let i = 0; i < n; i++) {
        let u = 0,
          sh = 0,
          b;
        do {
          b = u8[p++];
          u |= (b & 127) << sh;
          sh += 7;
        } while (b & 128);
        const x = hw - u;
        I[sm.i0 + i] = v0 + x;
        if (x >= hw) hw = x + 1;
      }
      off += sm.idxLen;
    }
  } else {
    for (const sm of Object.values(H.shots)) {
      const iz = decIdx(sm.nz, sm.izLen);
      const ics = decIdx(sm.ncs, sm.icsLen);
      const icp = decIdx(sm.ncp, sm.icpLen);
      I.set(iz, sm.i0);
      I.set(ics, sm.i0 + sm.nz);
      I.set(icp, sm.i0 + sm.nz + sm.ncs);
    }
  }
  const cutF = new Float32Array(buf.slice(off, off + H.cutN * 20));
  return { H, U, I, C: cutRecords(H, I, px, py, pz, cutF) };
}

function decodePackedMesh(buf) {
  const { H, P, I, cut } = unpackMesh(buf),
    nv = H.nv,
    invS = 1 / (H.scale || 4000);
  const px = new Float32Array(nv),
    py = new Float32Array(nv),
    pz = new Float32Array(nv),
    [X, Y, Z] = P;
  const gb = new ArrayBuffer(Math.max(1, nv) * 12),
    U = new Uint32Array(gb),
    F = new Float32Array(gb);
  for (let i = 0; i < nv; i++) {
    const o = i * 3;
    F[o] = px[i] = X[i] * invS;
    F[o + 1] = py[i] = Y[i] * invS;
    F[o + 2] = pz[i] = Z[i] * invS;
  }
  return { H, U, I, C: cutRecords(H, I, px, py, pz, cut) };
}

function cutRecords(H, I, px, py, pz, cutF) {
  const nv = H.nv;
  const slot = new Int32Array(nv).fill(-1);
  let nc = 0;
  for (const sm of Object.values(H.shots))
    for (let i = sm.i0 + sm.nz, e = i + sm.ncs + sm.ncp; i < e; i++) {
      const v = I[i];
      if (slot[v] < 0) slot[v] = nc++;
      I[i] = slot[v];
    }
  const cb = new ArrayBuffer(Math.max(1, nc) * 28),
    C = new Uint32Array(cb),
    CF = new Float32Array(cb);
  for (let v = 0; v < nv; v++)
    if (slot[v] >= 0) {
      const o = slot[v] * 7;
      CF[o] = px[v];
      CF[o + 1] = py[v];
      CF[o + 2] = pz[v];
    }
  for (let i = 0; i < H.cutN; i++) {
    const s = slot[cutF[i * 5] | 0];
    if (!(s >= 0)) continue;
    const o = s * 7;
    CF[o + 3] = cutF[i * 5 + 1];
    CF[o + 4] = cutF[i * 5 + 2];
    C[o + 5] = (cutF[i * 5 + 3] | 0) << 24;
    CF[o + 6] = cutF[i * 5 + 4];
  }
  return C;
}

self.onmessage = async (ev) => {
  const { id, op, url, w, h, zShift } = ev.data;
  try {
    if (op === 'codec') {
      const buf = await fetchGunzip(url);
      const D = decodeCodec(buf);
      const xfer = [D.U.buffer, D.I.buffer];
      if (D.tail) xfer.push(D.tail.buffer);
      self.postMessage({ id, ok: true, D }, xfer);
    } else if (op === 'wideDepth') {
      const buf = await fetchGunzip(url);
      const D = decodeWideDepth(buf);
      self.postMessage({ id, ok: true, D }, [D.U.buffer, D.I.buffer, D.C.buffer]);
    } else if (op === 'depth') {
      const buf = await fetchGunzip(url);
      const u16 = decodeDepthPaeth(buf, w, h, zShift || 0);
      self.postMessage({ id, ok: true, u16 }, [u16.buffer]);
    } else if (op === 'gunzip') {
      const buf = await fetchGunzip(url);
      self.postMessage({ id, ok: true, buf }, [buf]);
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
