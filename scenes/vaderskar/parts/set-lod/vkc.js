const G = (globalThis.__vkcGL ||= { gl: null, t: 0 });

function pixels(bmp) {
  const w = bmp.width,
    h = bmp.height;
  try {
    const cx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    if (cx) {
      cx.drawImage(bmp, 0, 0);
      const px = cx.getImageData(0, 0, w, h).data;
      if (opaque(px)) {
        bmp.close();
        return px;
      }
    }
  } catch {}
  return glPixels(bmp);
}
function opaque(px) {
  const N = px.length;
  let i = 3;
  while (i < N && px[i] === 255) i += 4;
  return i > N;
}
function plane(px, out, o, n, k) {
  for (let i = 0, q = k; i < n; i++, q += 4) out[o + i] = px[q];
}

export const strict = { on: false };
function glPixels(bmp) {
  if (strict.on) throw new Error('needs the page');
  let gl = G.gl;
  if (!gl) {
    gl = G.gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const tex = gl.createTexture(),
      fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  }
  const w = bmp.width,
    h = bmp.height,
    px = new Uint8Array(w * h * 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  bmp.close();
  clearTimeout(G.t);
  G.t = setTimeout(() => {
    G.gl.getExtension('WEBGL_lose_context')?.loseContext();
    G.gl = null;
  }, 5000);
  return px;
}
const image = (b) =>
  createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
const unz = (z) => (z >>> 1) ^ -(z & 1);

function fields(src, o, out, dst, n, stride, planar, F) {
  const V = F.map(() => new Int32Array(n)),
    W = new Uint32Array(n * stride);
  if (!planar) new Uint8Array(W.buffer).set(out.subarray(dst, dst + n * stride * 4));
  F.forEach(([bit, nb, q, bias, mode, wide, A, ca, B, cb, C, cc, k], fi) => {
    const bits = Math.abs(nb),
      v = V[fi],
      a = V[A],
      b = V[B],
      c = V[C],
      word = bit >> 5,
      sh = bit & 31,
      mask = bits >= 32 ? 0xffffffff : (1 << bits) - 1,
      flip = nb < 0 ? 1 << (bits - 1) : 0;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      let s = wide ? src[o + i] | (src[o + n + i] << 8) : src[o + i];
      if (mode === 1) {
        s = prev + unz(s);
        if (!wide) s &= 255;
        prev = s;
      } else if (mode === 2) s = unz(s) + ((a[i] * ca + b[i] * cb + c[i] * cc + k + 128) >> 8);
      else if (mode === 3) {
        s = (s + prev) & 255;
        prev = s;
      }
      v[i] = s;
      W[i * stride + word] |= (((Math.min(mask, Math.max(0, s * q + bias)) ^ flip) & mask) << sh) >>> 0;
    }
    o += wide ? n * 2 : n;
  });
  const B8 = new Uint8Array(W.buffer),
    st = stride * 4;
  if (planar) for (let k = 0; k < st; k++) for (let i = 0; i < n; i++) out[dst + k * n + i] = B8[i * st + k];
  else out.set(B8, dst);
}

function floats(src, o, out, dst, n, stride, q, lo) {
  const F = new Float32Array(out.buffer, out.byteOffset + dst, n * stride),
    P = [0, 0, 0];
  for (let i = 0; i < n; i++)
    for (let a = 0; a < 6; a++) {
      const p = o + a * n * 2,
        z = unz(src[p + i] | (src[p + n + i] << 8)),
        ax = a % 3;
      const v = P[ax] + z;
      P[ax] = v;
      F[i * stride + a] = lo + v * q;
    }
}

function grid(src, o, out, dst, w, h, f, kind) {
  const sw = Math.ceil(w / f),
    sh = Math.ceil(h / f),
    sn = sw * sh,
    S = new Int32Array(sn);
  for (let j = 0; j < sh; j++)
    for (let i = 0; i < sw; i++) {
      const k = j * sw + i,
        a = i ? S[k - 1] : j ? S[k - sw] : 0,
        c = j ? S[k - sw] : a,
        d = i && j ? S[k - sw - 1] : c;
      S[k] = Math.max(Math.min(a, c), Math.min(Math.max(a, c), a + c - d)) + unz(src[o + k] | (src[o + sn + k] << 8));
    }
  const n = w * h,
    Q = new Int32Array(n);
  for (let j = 0; j < h; j++) {
    const y = Math.min(sh - 1, Math.max(0, (j + 0.5) / f - 0.5)),
      y0 = y | 0,
      y1 = Math.min(sh - 1, y0 + 1),
      ty = y - y0;
    for (let i = 0; i < w; i++) {
      const x = Math.min(sw - 1, Math.max(0, (i + 0.5) / f - 0.5)),
        x0 = x | 0,
        x1 = Math.min(sw - 1, x0 + 1),
        tx = x - x0;
      const k = j * w + i;
      Q[k] = Math.round(
        (S[y0 * sw + x0] * (1 - tx) + S[y0 * sw + x1] * tx) * (1 - ty) +
          (S[y1 * sw + x0] * (1 - tx) + S[y1 * sw + x1] * tx) * ty,
      );
      let p;
      if (kind === 0) {
        const a = i ? Q[k - 1] : j ? Q[k - w] : 0,
          c = j ? Q[k - w] : a,
          d = i && j ? Q[k - w - 1] : c;
        p = Math.max(Math.min(a, c), Math.min(Math.max(a, c), a + c - d));
      } else {
        const a = i ? Q[k - 1] : 0,
          b = j ? Q[k - w] : a,
          c = i && j ? Q[k - w - 1] : b;
        p = Math.min(65535, Math.max(0, a + b - c));
      }
      const dl = Q[k] - p,
        z = (dl << 1) ^ (dl >> 31);
      out[dst + k] = z & 255;
      out[dst + n + k] = (z >> 8) & 255;
    }
  }
}

function field(src, o, out, dst, w, h) {
  const M = w * h,
    R = new Uint8Array(M),
    P = new Uint16Array(16 * 40).fill(16384),
    X = new Uint8Array(1021);
  for (let s = 0; s < 1021; s++) X[s] = Math.min(15, s < 6 ? s : 3 + 31 - Math.clz32(s));
  let range = -1,
    code = 0,
    p = o;
  for (let i = 0; i < 4; i++) code = (code << 8) | src[p++];
  code ^= 0x80000000;
  for (let j = 0, n = 0; j < h; j++)
    for (let i = 0; i < w; i++, n++) {
      const c = X[i && j ? R[n - 1] + R[n - w] + R[n - w - 1] + (i + 1 < w ? R[n - w + 1] : 0) : 8] * 40;
      let e = 0,
        v = 0,
        k = c,
        pr,
        t,
        r;
      for (;;) {
        pr = P[k];
        t = Math.imul(range >>> 15, pr);
        if (code < (t ^ 0x80000000)) {
          range = t;
          P[k] = pr + ((32768 - pr) >> 5);
          r = 0;
        } else {
          code = (code - t) | 0;
          range = (range - t) | 0;
          P[k] = pr - (pr >> 5);
          r = 1;
        }
        while ((range & 0xff000000) === 0) {
          range <<= 8;
          code = (((code ^ 0x80000000) << 8) | (src[p++] || 0)) ^ 0x80000000;
        }
        if (!r) break;
        e++;
        k++;
        if (e === 17) break;
      }
      if (e) {
        v = 1;
        if (e > 1) {
          k = c + 18 + e;
          pr = P[k];
          t = Math.imul(range >>> 15, pr);
          if (code < (t ^ 0x80000000)) {
            range = t;
            P[k] = pr + ((32768 - pr) >> 5);
            r = 0;
          } else {
            code = (code - t) | 0;
            range = (range - t) | 0;
            P[k] = pr - (pr >> 5);
            r = 1;
          }
          while ((range & 0xff000000) === 0) {
            range <<= 8;
            code = (((code ^ 0x80000000) << 8) | (src[p++] || 0)) ^ 0x80000000;
          }
          v = 2 | r;
          for (let b = e - 2; b > 0; b--) {
            range >>>= 1;
            r = code >= (range ^ 0x80000000) ? 1 : 0;
            if (r) code = (code - range) | 0;
            while ((range & 0xff000000) === 0) {
              range <<= 8;
              code = (((code ^ 0x80000000) << 8) | (src[p++] || 0)) ^ 0x80000000;
            }
            v = (v << 1) | r;
          }
        }
      }
      R[n] = v > 255 ? 255 : v;
      out[dst + n] = v & 255;
      out[dst + M + n] = v >> 8;
    }
}

function header(buf) {
  const U = new Uint8Array(buf),
    dv = new DataView(buf);
  const at = U[0] === 0x4f && U[1] === 0x43 ? 4 : 0,
    hl = dv.getUint32(at, true);
  if (hl > buf.byteLength - 8) return null;
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, at + 4, hl))),
    C = H.vkc;
  if (!C) return null;
  const al = C.al || 1,
    base = Math.ceil((at + 4 + hl) / al) * al;
  return { U, C, base, src: U.subarray(base) };
}

export function vkcPieces(buf, least = 0) {
  const h = header(buf);
  if (!h) return [];
  const { C, src } = h,
    out = [],
    spans = [];
  for (let i = 0; i < C.ops.length; i++) {
    const op = C.ops[i];
    if (op[0] === 'c') spans.push([op[1], op[1] + op[3]]);
    else if (op[0] === 'r') {
      const size = op[3] * op[4] * 2;
      spans.push([op[1], op[1] + size]);
      if (size >= least) out.push({ i, dst: op[1], size, job: () => ({ r: [op[3], op[4]], b: src.slice(op[2]) }) });
    } else if (op[0] === 'm') {
      const size = op[3].reduce((a, s) => a + op[2] * s[2], 0);
      spans.push([op[1], op[1] + size]);
      if (size >= least) {
        let o = op[1];
        for (const s of op[3]) {
          out.push({
            i,
            dst: o,
            size: op[2] * s[2],
            job: () => ({ m: [op[2], s[2]], b: src.slice(s[0], s[0] + s[1]) }),
          });
          o += op[2] * s[2];
        }
      }
    } else return [];
  }
  spans.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) if (spans[i][0] < spans[i - 1][1]) return [];
  return out;
}
export async function vkcPiece({ r, m, b }) {
  if (r) {
    const out = new Uint8Array(r[0] * r[1] * 2);
    field(b, 0, out, 0, r[0], r[1]);
    return out;
  }
  const out = new Uint8Array(m[0] * m[1]),
    px = pixels(await image(b));
  for (let k = 0; k < m[1]; k++) plane(px, out, k * m[0], m[0], k);
  return out;
}

export async function vkc(buf, done) {
  const h = header(buf);
  if (!h) return buf;
  const { U, C, base, src } = h,
    have = new Set();
  const res = new ArrayBuffer(base + C.n),
    out = new Uint8Array(res, base);
  new Uint8Array(res).set(U.subarray(0, base));
  if (done)
    for (const d of done) {
      out.set(d.out, d.dst);
      have.add(d.i);
    }
  const imgs = [];
  for (let i = 0; i < C.ops.length; i++) {
    const op = C.ops[i];
    if (have.has(i)) continue;
    if (op[0] === 'i' || op[0] === 'm' || op[0] === 'p')
      for (const s of op[op[0] === 'i' ? 5 : 3]) imgs.push(image(src.subarray(s[0], s[0] + s[1])));
  }
  let ii = 0;
  for (let i = 0; i < C.ops.length; i++) {
    if (have.has(i)) continue;
    const op = C.ops[i],
      [t, dst] = op;
    if (t === 'c') out.set(src.subarray(op[2], op[2] + op[3]), dst);
    else if (t === 'f') fields(src, op[2], out, dst, op[3], op[4], op[5], op[6]);
    else if (t === 'v') floats(src, op[2], out, dst, op[3], op[4], op[5], op[6]);
    else if (t === 'x') {
      const n = op[3],
        o = op[2],
        I = new Int32Array(out.buffer, out.byteOffset + dst, n);
      for (let i = 0; i < n; i++) I[i] = unz(src[o + i] | (src[o + n + i] << 8) | (src[o + 2 * n + i] << 16));
    } else if (t === 'r') field(src, op[2], out, dst, op[3], op[4]);
    else if (t === 'g') grid(src, op[2], out, dst, op[3], op[4], op[5], op[6]);
    else if (t === 'i') {
      const n = op[2] * op[3],
        planar = op[4];
      for (const s of op[5]) {
        const px = pixels(await imgs[ii++]);
        s[2].forEach((ch, k) => {
          if (planar) {
            const o = dst + ch * n;
            for (let i = 0; i < n; i++) out[o + i] = px[i * 4 + k];
          } else for (let i = 0; i < n; i++) out[dst + i * 4 + ch] = px[i * 4 + k];
        });
      }
    } else if (t === 'm') {
      const n = op[2];
      let o = dst;
      for (const s of op[3]) {
        const px = pixels(await imgs[ii++]);
        for (let k = 0; k < s[2]; k++, o += n) plane(px, out, o, n, k);
      }
    } else if (t === 'p') {
      const n = op[2],
        N = n * n;
      let p = 0;
      for (const s of op[3]) {
        const px = pixels(await imgs[ii++]);
        for (let k = 0; k < s[2]; k++, p++)
          for (let j = 0; j < n; j++) {
            let prev = 0;
            for (let i = 0; i < n; i++) {
              const v = px[(j * n + i) * 4 + k];
              out[dst + p * N + j * n + i] = (v - prev) & 255;
              prev = v;
            }
          }
      }
    }
  }
  return res;
}

export async function vkcFetch(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const b = await r.arrayBuffer(),
    h = new Uint8Array(b, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) {
    const u = await vkc(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
    const hl = new DataView(u).getUint32(0, true);
    return u.slice(Math.ceil((4 + hl) / 16) * 16);
  }
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}
