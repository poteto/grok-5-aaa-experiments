export const MB = 32;
const NONE = 0xffff;

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v;
  const b = u32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 0xff) - 112,
    m = b & 0x7fffff;
  if (e >= 31) return s | 0x7bff;
  if (e <= 0) return e < -10 ? s : s | ((((m | 0x800000) >> (1 - e)) + 0x1000) >> 13);
  return s | (((e << 10) + ((m + 0x1000) >> 13)) & 0x7fff);
}
const u8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
const s8 = (v) => (v < -127 ? -127 : v > 127 ? 127 : Math.round(v));

const L63 = new Uint8Array(64);
for (let q = 0; q < 64; q++) L63[q] = u8(q * (255 / 63));

const SC = { total: 0, cap: 0 };
function scratch(total) {
  if (total > SC.total) {
    const t = (SC.total = Math.max(total, SC.total * 2, 4096));
    SC.all = new ArrayBuffer(t * 32);
    SC.A8 = new Uint8Array(SC.all);
    SC.F = new Float32Array(SC.all);
    SC.S = new Int8Array(SC.all);
    SC.Q = new Uint16Array(SC.all);
    SC.W = new Uint32Array(SC.all);
    SC.X = new Uint8Array(t * 4);
    SC.XW = new Uint32Array(SC.X.buffer);
    SC.K = new Float32Array(t * 3);
    SC.slot = new Int32Array(t);
    SC.owner = new Int32Array(t).fill(-2);
    SC.entry = new Int32Array(t).fill(-1);
  }
}
function listScratch(cap) {
  if (cap > SC.cap) {
    SC.cap = cap = Math.max(cap, SC.cap * 2, 4096);
    SC.lv = new Int32Array(cap);
    SC.li = new Int32Array(cap);
    SC.lg = new Int32Array(cap);
    SC.lo = new Int32Array(cap);
  }
}

export function addMorph(P, H, src, o = {}) {
  const Mo = H.morph;
  if (!Mo) return P;
  return morphPages(P, H, src, o, null);
}

export function addMorphDirect(P, H, src, o, lay) {
  return morphPages(P, H, src, o, lay);
}

function morphPages(P, H, src, o, lay) {
  const Mo = H.morph;
  const U = H.u32 || new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length),
    I = H.indices,
    nv = H.nv;
  const sb = src.v,
    eb = H.v || new ArrayBuffer(0),
    total = nv + (eb.byteLength >> 5);
  scratch(Math.max(total, 1));
  const A8 = SC.A8,
    F = SC.F,
    S = SC.S,
    Q = SC.Q,
    AW = SC.W,
    X = SC.X,
    XW = SC.XW;
  const sb8 = new Uint8Array(sb),
    eb8 = new Uint8Array(eb);
  const hasX = !!(src.x && H.x),
    hasK = !!(src.anchor && H.anchor);
  if (
    sb8.length !== nv * 32 ||
    eb8.length !== (total - nv) * 32 ||
    (hasX && (src.x.length !== nv * 4 || H.x.length !== (total - nv) * 4)) ||
    (hasK && (src.anchor.length !== nv * 3 || H.anchor.length !== (total - nv) * 3))
  ) {
    const a = new Uint8Array(total * 32);
    a.set(sb8);
    a.set(eb8, nv * 32);
    A8.set(a);
    if (hasX) {
      const x = new Uint8Array(total * 4);
      x.set(src.x);
      x.set(H.x, nv * 4);
      X.set(x);
    }
    if (hasK) {
      const k = new Float32Array(total * 3);
      k.set(src.anchor);
      k.set(H.anchor, nv * 3);
      SC.K.set(k);
    }
  } else {
    A8.set(sb8);
    A8.set(eb8, nv * 32);
    if (hasX) {
      X.set(src.x);
      X.set(H.x, nv * 4);
    }
    if (hasK) {
      SC.K.set(src.anchor);
      SC.K.set(H.anchor, nv * 3);
    }
  }
  if (!hasX) XW.fill(0x00ff8080, 0, total);
  const K = hasK ? SC.K : null;
  const amax = o.amax || 0.25,
    ka = 127 / amax;
  const slot = SC.slot,
    owner = SC.owner,
    entry = SC.entry;
  const np = P.pages.length,
    cpage = P.cpage,
    coff = P.coff,
    pgroup = H.pgroup;
  const ls = new Int32Array(np + 1),
    ll = new Int32Array(H.count);
  for (let c = 0; c < H.count; c++) ls[cpage[c] + 1]++;
  for (let i = 0; i < np; i++) ls[i + 1] += ls[i];
  {
    const f = ls.slice(0, np);
    for (let c = 0; c < H.count; c++) ll[f[cpage[c]]++] = c;
  }
  const MR = Mo.range,
    MV = Mo.vert,
    MT = Mo.to,
    MF = Mo.ref,
    MWt = Mo.w;
  const lamax = lay ? lay.amax || 0.25 : 0,
    lift = lay ? lay.lift : null;
  const sx = src.x,
    hx = H.x,
    sa = src.anchor,
    ha = H.anchor;
  for (let pi = 0; pi < np; pi++) {
    const p = P.pages[pi],
      c0 = ls[pi],
      c1 = ls[pi + 1],
      idx = p.i;
    let ni = 0;
    for (let q = c0; q < c1; q++) ni += U[ll[q] * 16 + 15];
    listScratch(Math.max(ni, 1));
    const lv = SC.lv,
      li = SC.li,
      lg = SC.lg,
      lo = SC.lo;
    let cur = -3,
      n = 0;
    for (let q = c0; q < c1; q++) {
      const c = ll[q],
        g = pgroup[c];
      if (g !== cur) {
        if (cur >= 0) for (let i = MR[cur * 2], e = i + MR[cur * 2 + 1]; i < e; i++) entry[MV[i]] = -1;
        cur = g;
        if (g >= 0) for (let i = MR[g * 2], e = i + MR[g * 2 + 1]; i < e; i++) entry[MV[i]] = i;
      }
      const f = U[c * 16 + 14],
        m = U[c * 16 + 15],
        at = coff[c],
        live = g >= 0 && g < NONE;
      for (let e = 0; e < m; e++) {
        const v = I[f + e];
        if (owner[v] === g) {
          idx[at + e] = slot[v];
          continue;
        }
        const k = n++;
        owner[v] = g;
        slot[v] = k;
        if (!lay) lo[k] = idx[at + e];
        idx[at + e] = k;
        lv[k] = v;
        lg[k] = g;
        li[k] = live ? entry[v] : -1;
      }
    }
    if (cur >= 0) for (let i = MR[cur * 2], e = i + MR[cur * 2 + 1]; i < e; i++) entry[MV[i]] = -1;
    const V = new Uint32Array(n * 8),
      XB = new ArrayBuffer(n * 16),
      XU = new Uint8Array(XB),
      M = new ArrayBuffer(n * MB),
      MH = new Uint16Array(M),
      MU = new Uint8Array(M),
      MS = new Int8Array(M),
      MW = new Uint32Array(M);
    if (lay) {
      const XS = new Int8Array(XB);
      for (let k = 0; k < n; k++) {
        const v = lv[k],
          w = v * 8,
          d = k * 8;
        V[d] = AW[w];
        V[d + 1] = AW[w + 1];
        V[d + 2] = AW[w + 2];
        V[d + 3] = AW[w + 3];
        V[d + 4] = AW[w + 4];
        V[d + 5] = AW[w + 5];
        V[d + 6] = AW[w + 6];
        V[d + 7] = AW[w + 7];
        const own = v < nv,
          j = own ? v : v - nv,
          x = own ? sx : hx,
          an = own ? sa : ha,
          b = k * 16;
        if (x) {
          XU[b] = x[j * 4];
          XU[b + 1] = x[j * 4 + 1];
          XU[b + 2] = x[j * 4 + 2];
          XU[b + 3] = x[j * 4 + 3];
        } else {
          XU[b] = 128;
          XU[b + 1] = 128;
          XU[b + 2] = 255;
        }
        if (lift && lift[v]) XU[b + 7] = lift[v];
        if (an) {
          XS[b + 8] = Math.max(-127, Math.min(127, Math.round(((an[j * 3] - F[w]) / lamax) * 127)));
          XS[b + 9] = Math.max(-127, Math.min(127, Math.round(((an[j * 3 + 1] - F[w + 1]) / lamax) * 127)));
          XS[b + 10] = Math.max(-127, Math.min(127, Math.round(((an[j * 3 + 2] - F[w + 2]) / lamax) * 127)));
        }
      }
    } else {
      const V0 = new Uint32Array(p.v),
        X0 = new Uint8Array(p.x);
      for (let k = 0; k < n; k++) {
        const l = lo[k];
        for (let q = 0; q < 8; q++) V[k * 8 + q] = V0[l * 8 + q];
        for (let q = 0; q < 16; q++) XU[k * 16 + q] = X0[l * 16 + q];
      }
    }
    for (let k = 0; k < n; k++) {
      const v = lv[k];
      owner[v] = -2;
      const i = li[k],
        h = k * 16,
        b = k * MB;
      if (i < 0) {
        MH[h + 3] = NONE;
        continue;
      }
      const px = F[v * 8],
        py = F[v * 8 + 1],
        pz = F[v * 8 + 2];
      MH[h] = half(MT[i * 3] - px);
      MH[h + 1] = half(MT[i * 3 + 1] - py);
      MH[h + 2] = half(MT[i * 3 + 2] - pz);
      MH[h + 3] = lg[k];
      const a = MF[i * 3],
        bb = MF[i * 3 + 1],
        cc = MF[i * 3 + 2],
        w1 = MWt[i * 2],
        w2 = MWt[i * 2 + 1],
        w0 = 1 - w1 - w2;
      const A = a * 32,
        B = bb * 32,
        C = cc * 32;
      const qa = Q[a * 16 + 9];
      if (a === bb && a === cc && w1 === 0 && w2 === 0) {
        MW[k * 8 + 2] = AW[a * 8 + 3];
        MW[k * 8 + 3] = AW[a * 8 + 5];
        MW[k * 8 + 4] = AW[a * 8 + 6];
        MW[k * 8 + 5] = XW[a];
        for (let q = 8; q < 12; q++) {
          if (MS[b + q] === -128) MS[b + q] = -127;
          if (MS[b + q + 8] === -128) MS[b + q + 8] = -127;
        }
        MU[b + 27] = A8[A + 31];
        MU[b + 28] = L63[qa & 63];
        MU[b + 29] = L63[(qa >> 6) & 63];
        MU[b + 30] = (qa >> 12) & 1 ? 255 : 0;
      } else {
        for (let q = 0; q < 4; q++) {
          MS[b + 8 + q] = s8(S[A + 12 + q] * w0 + S[B + 12 + q] * w1 + S[C + 12 + q] * w2);
          MU[b + 12 + q] = u8(A8[A + 20 + q] * w0 + A8[B + 20 + q] * w1 + A8[C + 20 + q] * w2);
          MS[b + 16 + q] = s8(S[A + 24 + q] * w0 + S[B + 24 + q] * w1 + S[C + 24 + q] * w2);
          MU[b + 20 + q] = u8(X[a * 4 + q] * w0 + X[bb * 4 + q] * w1 + X[cc * 4 + q] * w2);
        }
        MU[b + 27] = u8(A8[A + 31] * w0 + A8[B + 31] * w1 + A8[C + 31] * w2);
        const qb = Q[bb * 16 + 9],
          qc = Q[cc * 16 + 9];
        MU[b + 28] = u8(((qa & 63) * w0 + (qb & 63) * w1 + (qc & 63) * w2) * (255 / 63));
        MU[b + 29] = u8((((qa >> 6) & 63) * w0 + ((qb >> 6) & 63) * w1 + ((qc >> 6) & 63) * w2) * (255 / 63));
        MU[b + 30] = u8((((qa >> 12) & 1) * w0 + ((qb >> 12) & 1) * w1 + ((qc >> 12) & 1) * w2) * 255);
      }
      if (K) {
        MS[b + 24] = s8((K[a * 3] * w0 + K[bb * 3] * w1 + K[cc * 3] * w2 - px) * ka);
        MS[b + 25] = s8((K[a * 3 + 1] * w0 + K[bb * 3 + 1] * w1 + K[cc * 3 + 1] * w2 - py) * ka);
        MS[b + 26] = s8((K[a * 3 + 2] * w0 + K[bb * 3 + 2] * w1 + K[cc * 3 + 2] * w2 - pz) * ka);
      }
    }
    p.v = V.buffer;
    p.x = XB;
    p.m = M;
    p.nv = n;
    if (!lay) {
      delete p.gv;
      delete p.cl;
    }
  }
  return P;
}

function sub(s, a, b) {
  if (!s.includes(a)) throw new Error('morph: anchor missing: ' + a);
  return s.replace(a, () => b);
}

export function morphWGSL(src) {
  let s = src;
  const V = /@vertex\s+fn\s+vs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)/,
    v = V.exec(s);
  if (!v) throw new Error('morph: no vertex entry');
  s = s.replace(V, `fn lmvs(${v[1]}: ${v[2]}) -> ${v[3]}`);
  s = sub(s, 'let lpos = v.pos + v.lm.xyz * (LU.z * LU.x * lk_morph());', 'let lpos = v.pos + lmd;');
  s = sub(s, 'let lanc = v.pos + v.la.xyz * LU.w;', 'let lanc = v.pos + v.la.xyz * LU.w + lmd * LU.z;');
  s = sub(
    s,
    'let vis = f32(pk & 63u) / 63.0; let thruS = f32((pk >> 6u) & 63u) / 63.0;',
    'let vis = mix(f32(pk & 63u) / 63.0, lml.x, lmw); let thruS = mix(f32((pk >> 6u) & 63u) / 63.0, lml.y, lmw);',
  );
  s = sub(s, 'let on = select(0.0, k_on(), solved);', 'let on = mix(select(0.0, 1.0, solved), lml.z, lmw) * k_on();');
  s = sub(
    s,
    'o.c = vec4f(vis, thruS, select(0.5, v.a.w, solved), on);',
    'o.c = vec4f(vis, thruS, mix(select(0.5, v.a.w, solved), mix(0.5, lmt, lml.z), lmw), on);',
  );
  s = sub(
    s,
    'if (solved) { o.a.w = 0.5; }',
    'if (solved) { o.a.w = 0.5; } if (lmw > 0.0) { o.a.w = mix(o.a.w, mix(lmt, 0.5, lml.z), lmw); }',
  );
  return `@group(3) @binding(2) var<storage, read> lmorph: array<vec4u>;
@group(3) @binding(3) var<storage, read> lmwg: array<f32>;
var<private> lmw: f32; var<private> lmd: vec3f; var<private> lml: vec3f; var<private> lmt: f32;
${s}
@vertex fn vs(v0: ${v[2]}, @builtin(vertex_index) vi: u32) -> ${v[3]} {
  var v = v0;
  let m0 = lmorph[vi * 2u];
  let g = m0.y >> 16u;
  if (g != 0xffffu) {
    let w = lmwg[u32(lunit[v.lu.x].x) + g];
    if (w > 0.0) {
      let m1 = lmorph[vi * 2u + 1u];
      lmw = w;
      lmd = vec3f(unpack2x16float(m0.x), unpack2x16float(m0.y).x) * w;
      let tn = unpack4x8snorm(m0.z);
      v.n = vec4f(mix(v.n.xyz, tn.xyz, w), select(mix(v.n.w, tn.w, w), max(mix(v.n.w, tn.w, w), 1.0 / 127.0), v.n.w > 0.0));
      let ta = unpack4x8unorm(m0.w);
      lmt = ta.w;
      v.a = vec4f(mix(v.a.xyz, ta.xyz, w), v.a.w);
      v.t = mix(v.t, unpack4x8snorm(m1.x), w);
      v.lx = mix(v.lx, unpack4x8unorm(m1.y), w);
      v.la = vec4f(mix(v.la.xyz, unpack4x8snorm(m1.z).xyz, w), v.la.w);
      v.y.w = mix(v.y.w, unpack4x8unorm(m1.z).w, w);
      lml = unpack4x8unorm(m1.w).xyz;
    }
  }
  return lmvs(v);
}
`;
}
