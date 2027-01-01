const MAGIC = 0x31434943;

export function isPacked(buf) {
  return buf instanceof ArrayBuffer && buf.byteLength > 8 && new DataView(buf).getUint32(0, true) === MAGIC;
}
function open(buf) {
  const n = new DataView(buf).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  return { head, body: new Uint8Array(buf, 8 + n) };
}

class Rd {
  constructor(b) {
    this.b = b;
    this.o = 0;
  }
  take(n) {
    const r = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return r;
  }
}

export function parents(I, nv) {
  const P = new Int32Array(nv).fill(-1);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    if (P[a] < 0) {
      const m = b < a ? (c < a && c > b ? c : b) : c < a ? c : -1;
      if (m >= 0) P[a] = m;
    }
    if (P[b] < 0) {
      const m = a < b ? (c < b && c > a ? c : a) : c < b ? c : -1;
      if (m >= 0) P[b] = m;
    }
    if (P[c] < 0) {
      const m = a < c ? (b < c && b > a ? b : a) : b < c ? b : -1;
      if (m >= 0) P[c] = m;
    }
  }
  for (let i = 1; i < nv; i++) if (P[i] < 0) P[i] = i - 1;
  P[0] = 0;
  return P;
}

function ints(r, n, nb) {
  const B = r.take(n * nb),
    out = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let z = B[i];
    for (let k = 1; k < nb; k++) z |= B[k * n + i] << (k * 8);
    out[i] = (z >>> 1) ^ -(z & 1);
  }
  return out;
}

export function unpackMesh(buf) {
  const { head, body } = open(buf),
    r = new Rd(body),
    { nv, ni } = head;
  const out = new ArrayBuffer(nv * 48 + ni * 4),
    V = new Float32Array(out, 0, nv * 12),
    U = new Uint32Array(out, 0, nv * 12),
    I = new Uint32Array(out, nv * 48, ni);
  const idx = ints(r, ni, head.ib);
  let hw = -1;
  for (let i = 0; i < ni; i++) {
    const v = hw + 1 - idx[i];
    if (v > hw) hw = v;
    I[i] = v;
  }
  for (const m of head.meshes) {
    const n = m.nv,
      base = m.v0 * 12;
    let P = null;
    if (m.par) {
      const L = new Uint32Array(m.ni);
      for (let i = 0; i < m.ni; i++) L[i] = I[m.i0 + i] - m.v0;
      P = parents(L, n);
    }
    for (let c = 0; c < 12; c++) {
      const d = m.ch[c];
      if (d.k !== undefined) {
        for (let i = 0; i < n; i++) V[base + i * 12 + c] = d.k;
        continue;
      }
      if (d.copy !== undefined) {
        for (let i = 0; i < n; i++) U[base + i * 12 + c] = U[base + i * 12 + d.copy];
        continue;
      }
      const D = ints(r, n, d.nb),
        Q = new Int32Array(n);
      for (let i = 0; i < n; i++) Q[i] = D[i] + (i ? Q[P ? P[i] : i - 1] : 0);
      if (d.pal) {
        const pal = Float32Array.from(d.pal);
        for (let i = 0; i < n; i++) V[base + i * 12 + c] = pal[Q[i]];
      } else if (d.q) {
        const q = d.q,
          o = d.o || 0;
        for (let i = 0; i < n; i++) V[base + i * 12 + c] = (Q[i] + o) * q;
      } else for (let i = 0; i < n; i++) U[base + i * 12 + c] = Q[i];
    }
  }
  return out;
}

function plane(R, P, w, h, ref) {
  if (!w || !h) return;
  const un = (p, z) => (p + ((z >>> 1) ^ -(z & 1))) & 255;
  let a = 0;
  for (let x = 0; x < w; x++) {
    let p = a;
    if (ref) {
      const g = ref[x] - (x ? ref[x - 1] : 0);
      p = (a + g + a + g + 1) >> 1;
      p = p < 0 ? 0 : p > 255 ? 255 : p;
    }
    a = P[x] = un(p, R[x]);
  }
  for (let y = 1; y < h; y++) {
    const o = y * w,
      e = o + w;
    let c = P[o - w];
    if (ref) {
      let rc = ref[o - w],
        p = (c + ref[o] - rc + c + ref[o] - rc + 1) >> 1;
      p = p < 0 ? 0 : p > 255 ? 255 : p;
      let ra = ref[o];
      a = P[o] = un(p, R[o]);
      for (let i = o + 1; i < e; i++) {
        const r = ref[i];
        p = (a + r - ra + P[i - w] + r - ref[i - w] + 1) >> 1;
        p = p < 0 ? 0 : p > 255 ? 255 : p;
        const z = R[i];
        a = (p + ((z >>> 1) ^ -(z & 1))) & 255;
        P[i] = a;
        ra = r;
      }
    } else {
      a = P[o] = un(c, R[o]);
      for (let i = o + 1; i < e; i++) {
        const b = P[i - w],
          mx = a > b ? a : b,
          mn = a > b ? b : a,
          p = c >= mx ? mn : c <= mn ? mx : a + b - c;
        const z = R[i];
        a = (p + ((z >>> 1) ^ -(z & 1))) & 255;
        P[i] = a;
        c = b;
      }
    }
  }
}

function putRows(dst, F, tab, w, rows, flat) {
  if (flat) {
    if (tab) for (let i = 0, e = w * rows; i < e; i++) dst[i] = tab[F[i]];
    else dst.set(F.subarray(0, w * rows));
    return;
  }
  for (let y = 0; y < rows; y++) {
    const b = y * w,
      e = b + w;
    let prev = 0;
    if (tab)
      for (let i = b; i < e; i++) {
        const v = tab[F[i]];
        dst[i] = (v - prev) & 255;
        prev = v;
      }
    else
      for (let i = b; i < e; i++) {
        const v = F[i];
        dst[i] = (v - prev) & 255;
        prev = v;
      }
  }
}

function putSamples(dst, Q, vt, pad, w, rows, h, S2, per, flat, base = 0) {
  const nsv = Q.length,
    col = new Int32Array(w);
  for (let x = 0; x < w; x++) col[x] = (x / S2) | 0;
  let last = -1;
  for (let y = rows; y < h; y++) {
    const b = (y - base) * w,
      row = (((y - rows) / S2) | 0) * per;
    if (row === last) {
      dst.copyWithin(b, b - w, b);
      continue;
    }
    last = row;
    let pv = 0;
    for (let x = 0; x < w; x++) {
      const s = row + col[x];
      let v = s < nsv ? Q[s] : pad;
      if (vt && s < nsv) v = vt[v];
      dst[b + x] = flat ? v : (v - pv) & 255;
      pv = v;
    }
  }
}

export function eachCorner(scene, tc, fn) {
  let tri = 0;
  for (const m of scene.meshes) {
    if (scene.materials[m.mat].kind === 'glass') continue;
    const map = new Int32Array(m.V.length / 12).fill(-1),
      I = m.I;
    for (let i = 0; i < I.length; i += 3) {
      const c = tc[tri++];
      if (c > -2) continue;
      for (let k = 0; k < 3; k++) fn((-2 - c) * 3 + k, I[i + k], map);
    }
  }
}

async function rgba(bytes, w, h) {
  const im = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : Object.assign(document.createElement('canvas'), { width: w, height: h }),
    g = cv.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  g.drawImage(im, 0, 0);
  im.close?.();
  return g.getImageData(0, 0, w, h).data;
}
function green(d, n) {
  const o = new Uint8Array(n);
  for (let i = 0, j = 1; i < n; i++, j += 4) o[i] = d[j];
  return o;
}

async function grey(bytes, w, h) {
  return green(await rgba(bytes, w, h), w * h);
}

function contactGroup(head, meta, svRow) {
  const G = head.groups[5],
    C = meta.contact;
  if (!C || !G || C.v !== 1 || C.planes !== 3 || G.p.length !== 3) return null;
  if (
    G.w !== meta.width * C.fine ||
    G.h !== meta.height * C.fine ||
    G.at !== C.offset ||
    C.offset + G.w * G.h * 3 > head.bytes
  )
    return null;
  const rows = G.k ? Math.round(svRow * G.k) : G.h;
  if (rows > G.h) return null;
  const used = new Set();
  for (const g of head.groups.slice(0, 5)) for (const d of g.p) used.add(d.img);
  for (const d of G.p) {
    const im = d.img !== undefined && head.imgs?.[d.img];
    if (!im || used.has(d.img) || d.fill !== undefined || ((d.y || 0) + rows) * G.w > im[2] * im[3]) return null;
  }
  return G;
}
function contactRows(D, src, n) {
  const [A, B, C] = src.map((s) => new Uint32Array(s.buffer, s.byteOffset, n));
  for (let i = 0; i < n; i++) D[i] = ((A[i] >>> 8) & 255) | (B[i] & 0xff00) | ((C[i] << 8) & 0xff0000) | 0xff000000;
}
function contactSamples(D, S, w, rows, h) {
  const m = (h - rows) * w,
    [A, B, C] = S;
  for (let i = 0, o = rows * w; i < m; i++) D[o + i] = A[i] | (B[i] << 8) | (C[i] << 16) | 0xff000000;
}

function aligned(head, meta, o) {
  const { width: W, height: H, fine, contact: C } = meta;
  const want = [
    [W, H, meta.terms],
    [W >> 1, H >> 1, meta.halfPlanes],
    [W * fine, H * fine, 1],
    [W, H, 4],
    meta.refl || [],
  ];
  if (head.groups.length !== want.length + (C ? 1 : 0)) return false;
  for (let i = 0; i < want.length; i++) {
    const G = head.groups[i],
      [w, h, n] = want[i];
    if (G.at !== undefined && G.at !== o) return false;
    if (G.w !== w || G.h !== h || G.p.length !== n) return false;
    o += w * h * n;
  }
  return o <= head.bytes && (!C || C.offset >= o);
}

export async function unpackLight(meta, buf, scene, decode = grey, direct = false) {
  const { head, body } = open(buf),
    r = new Rd(body);
  const { width: W, height: H } = meta;
  const gn = meta.grid[0] * meta.grid[1] * meta.grid[2] * 37,
    svRow = meta.svBase / W;
  const flat = direct && aligned(head, meta, meta.charts * 48 + meta.tris * 4 + meta.corners * 12 + gn);
  const CG = flat && decode === grey ? contactGroup(head, meta, svRow) : null;
  const out = new ArrayBuffer(CG ? meta.contact.offset : head.bytes),
    O = new Uint8Array(out);
  let o = 0,
    contact = null;
  O.set(r.take(meta.charts * 48), 0);
  o += meta.charts * 48;
  const tc = new Int32Array(out, o, meta.tris);
  o += meta.tris * 4;
  tc.set(ints(r, meta.tris, head.tb));
  const acc = new Int32Array(meta.tris);
  for (let i = 0, s = 0; i < meta.tris; i++) {
    s += tc[i];
    acc[i] = s;
  }
  const cd = new Int32Array(out, o, meta.corners * 3);
  o += meta.corners * 12;
  const corner = new Int32Array(meta.corners * 3);
  if (head.cp) {
    const D = ints(r, corner.length, head.cb);
    let next = 0;
    eachCorner(scene, acc, (j, v, map) => {
      const p = map[v] >= 0 ? map[v] : next,
        q = p + D[j];
      corner[j] = q;
      map[v] = q;
      if (q >= next) next = q + 1;
    });
  } else {
    const D = ints(r, corner.length, head.cb);
    for (let i = 0, s = 0; i < D.length; i++) corner[i] = s += D[i];
  }
  for (let i = 0; i < corner.length; i++) cd[i] = corner[i] - (i ? corner[i - 1] : 0);
  O.set(r.take(gn), o);
  o += gn;
  const nsv = head.nsv;
  const imgs = new Map(),
    keep = new Set(CG ? CG.p.map((d) => d.img) : []);
  await Promise.all(
    (head.imgs || []).map(async ([a, n, w, h], i) =>
      imgs.set(i, await (keep.has(i) ? rgba : decode)(body.subarray(a, a + n), w, h)),
    ),
  );
  for (const G of head.groups) {
    if (G.at !== undefined) o = G.at;
    const { w, h, k } = G,
      n = w * h,
      rows = k ? Math.round(svRow * k) : h,
      fin = flat && G !== head.groups[5];
    const done = [],
      vdone = [],
      tails = [];
    for (const d of G.p) {
      const dst = G === CG ? new Uint8Array(w * (h - rows)) : O.subarray(o, o + n);
      o += n;
      if (d.fill !== undefined) {
        done.push(null);
        vdone.push(null);
        if (d.fill) {
          if (fin) dst.fill(d.fill);
          else for (let y = 0; y < h; y++) dst[y * w] = d.fill;
        }
        continue;
      }
      const tab = d.tab ? Uint8Array.from(d.tab) : null;
      let F,
        ft = null;
      if (G === CG) {
        done.push(null);
        tails.push(dst);
      } else if (d.img !== undefined) {
        const a = (d.y || 0) * w;
        F = imgs.get(d.img).subarray(a, a + w * rows);
        done.push(null);
      } else {
        const S = new Uint8Array(w * rows);
        plane(r.take(w * rows), S, w, rows, d.ref !== undefined ? done[d.ref] : null);
        done.push(S);
        F = S;
        ft = tab;
      }
      if (G !== CG) putRows(dst, F, ft, w, rows, fin);
      if (!k) continue;
      const R = r.take(nsv),
        Q = new Uint8Array(nsv),
        vr = d.vref !== undefined ? vdone[d.vref] : null;
      let prev = 0,
        rp = 0;
      for (let i = 0; i < nsv; i++) {
        let p = prev;
        if (vr) {
          p = prev + vr[i] - rp;
          rp = vr[i];
          p = p < 0 ? 0 : p > 255 ? 255 : p;
        }
        const z = R[i];
        prev = Q[i] = (p + ((z >>> 1) ^ -(z & 1))) & 255;
      }
      vdone.push(Q);
      const vt = d.vtab ? Uint8Array.from(d.vtab) : tab;
      putSamples(dst, Q, vt, d.pad || 0, w, rows, h, 2 * k, W >> 1, fin || G === CG, G === CG ? rows : 0);
    }
    if (G === CG) {
      contact = new Uint8Array(n * 4);
      const D = new Uint32Array(contact.buffer);
      contactRows(
        D,
        G.p.map((d) => imgs.get(d.img).subarray((d.y || 0) * w * 4)),
        w * rows,
      );
      if (k) contactSamples(D, tails, w, rows, h);
    }
  }
  return { buf: out, fp: head.fp, flat, contact };
}

export function sameGeometry(fp, L) {
  return L && L.fp && L.fp[1] === fp ? L.fp[0] : fp;
}
