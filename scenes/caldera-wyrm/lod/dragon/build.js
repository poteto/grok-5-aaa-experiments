import { SOLE_Y } from '../../creature/rig.js';
import { Dense, subdivide, nest, derive } from './dense.js';
import { hideRelief, CREASES } from './relief.js';
import { toothRoots, tooth } from './face.js';
import { sat, mix, ss, G, clamp, hdh, hdn, wrapA, fcEye } from './noise.js';

function rings(u, a, pitch, s, expo) {
  const wob = 0.35 * Math.sin(a + s * 20) + 0.2 * Math.sin(2 * a + u * 4 + s * 7) + 0.1 * Math.sin(3 * a - u * 7);
  const x = u / pitch,
    ph = x + 2.4 * hdn(x * 0.2, s) + 0.9 * hdn(x * 0.55, s + 0.11) + wob,
    id = Math.floor(ph),
    f = ph - id;
  const h1 = hdh(id, s + 0.2),
    h3 = hdh(id, s + 0.7),
    arc = 0.05 + 0.95 * ss(0, 0.95, Math.cos(a - (h3 - 0.5) * 3.6));
  const amp = (0.1 + 1.4 * h1 * h1) * mix(arc, 0.25 + 0.75 * arc, expo);
  return (ss(0, 0.7, f) * (1 - ss(0.72, 1, f)) - 0.4) * amp;
}
function split(u, a, rad, a0, u0, u1, w, s, open) {
  const q = (u - u0) / (u1 - u0);
  if (q < 0 || q > 1) return 0;
  const prof = mix(Math.sin(Math.PI * q), q * q * (1 - 0.6 * ss(0.85, 1, q)) * 1.3, open);
  const d = wrapA(a - a0) * rad + (hdn(u * 5 + s * 50, s) - 0.5) * 0.09 * clamp(rad * 8, 0.4, 1),
    ww = Math.max(w * prof * (0.4 + 1.1 * hdn(u * 11, s + 0.6)), 0.004);
  return G(d, 0, ww * 1.6 + 0.012) * sat(prof * 1.5);
}
function keratin(kind, u, t0, a, s, girth, e0, e1) {
  const t = sat(t0),
    rad = girth / 6.2831853,
    broken = e1 > 9 ? 1 : 0,
    L = e1 - 10 * broken,
    expo = Math.cos(a);
  const h1 = hdh(1, s),
    h2 = hdh(2, s),
    h3 = hdh(3, s),
    h4 = hdh(4, s);
  const root = ss(0.02, 0.2, t),
    k = clamp(rad / 0.1, 0.3, 1.4);
  if (kind === 11 || kind === 15) {
    const fa = Math.abs(a),
      wob = 0.12 * Math.sin(u * 7 + s * 9);
    const fur = G((fa - 1.05 - 0.25 * h2 + wob) * rad, 0, 0.03) * ss(0.2, 0.4, t) * ss(0.97, 0.75, t);
    const fur2 = G((fa - 1.85 + wob) * rad, 0, 0.028) * ss(0.25, 0.45, t) * ss(0.9, 0.65, t);
    const crest = ss(0.6, 1.0, expo) * ss(0.15, 0.4, t) * ss(1, 0.8, t);
    const sp = h4 > 0.45 ? split(u, a, rad, (h3 - 0.5) * 1.2, L * 0.5, L * 1.02, 0.012, s, 1) : 0;
    const R = rings(u, a, 0.11, s, 0.5) * ss(0.75, 0.4, t);
    const under = ss(-0.75, -0.3, expo);
    return root * under * k * (0.025 * crest - 0.035 * fur - 0.026 * fur2 - 0.02 * sp + 0.018 * R);
  }
  let h = 0;
  for (let r = 0; r < GROWTH.length; r++) {
    const [at, amp, wd, arc, span] = GROWTH[r],
      j1 = hdh(60 + r, s),
      j2 = hdh(70 + r, s);
    const ka = wrapA(a - arc - (j2 - 0.5) * 0.8);
    const d =
      u -
      (at + (j1 - 0.5) * 0.05) * L -
      0.1 * Math.sin(a + r * 1.9) -
      0.08 * (hdn(a * 1.5 + r * 9, s) - 0.5) -
      0.03 * ka * ka;
    const w = wd * (0.7 + 0.6 * hdn(a * 2 + r * 5, s + 0.3));
    if (d < -4 * w || d > 3 * w) continue;
    const cover = ss(span, span * 0.4, Math.abs(ka)) * (0.5 + 0.5 * hdn(a * 3 + r, s + 0.8));
    const ring = d < 0 ? G(d, 0, w * 1.6) : G(d, 0, w * 0.7);
    h += cover * amp * (0.026 * ring - 0.006 * G(d, w * 1.3, w * 0.8));
  }
  h -= 0.012 * split(u, a, rad, -0.7 - 0.3 * h4, L * (0.3 + 0.08 * h1), L * (0.55 + 0.1 * h2), 0.016, s, 0);
  const flat = ss(0.55, 0.8, t + 0.08 * (hdn(a * 2, s + 0.5) - 0.5)) * ss(0.2, 0.9, Math.cos(a - 0.4 - (h3 - 0.5)));
  h -= 0.012 * flat;
  return h * root * k * ss(0.97, 0.85, t);
}

const GROWTH = [
  [0.12, 1.0, 0.07, 0.3, 1.8],
  [0.19, 0.5, 0.045, 1.4, 1.1],
  [0.31, 0.7, 0.07, -0.4, 1.3],
];

export function buildDense(body, M, opt = {}) {
  const t0 = performance.now(),
    [H] = body.meshes,
    nH = H.count,
    n = M.n,
    A = M.att,
    I = opt.carrier || M.idx,
    srcU = new Uint32Array(M.src.buffer, M.src.byteOffset, M.src.length);
  const off = opt.off || [],
    on = (z) => !off.includes(z);
  const P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    weld = new Int32Array(n);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = A[i * 20 + k];
      N[i * 3 + k] = A[i * 20 + 4 + k];
    }
  const src = body.bake.A.src,
    nS = body.bake.V.length / 40;
  {
    const first = new Int32Array(nS).fill(-1);
    for (let i = 0; i < nH; i++) {
      const s = src[i];
      if (first[s] < 0) first[s] = i;
      weld[i] = first[s];
    }
  }
  {
    const nk = n - nH;
    let cap = 16;
    while (cap < nk * 2) cap <<= 1;
    const mask = cap - 1,
      tab = new Int32Array(cap).fill(-1);
    const qx = new Int32Array(nk),
      qy = new Int32Array(nk),
      qz = new Int32Array(nk),
      qk = new Float32Array(nk);
    for (let i = nH; i < n; i++) {
      const j = i - nH,
        x = Math.round(P[i * 3] * 4000),
        y = Math.round(P[i * 3 + 1] * 4000),
        z = Math.round(P[i * 3 + 2] * 4000),
        kv = A[i * 20 + 11];
      qx[j] = x;
      qy[j] = y;
      qz[j] = z;
      qk[j] = kv;
      let h =
        (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(kv | 0, 2654435761)) &
        mask;
      for (;;) {
        const e = tab[h];
        if (e < 0) {
          tab[h] = j;
          weld[i] = i;
          break;
        }
        if (qx[e] === x && qy[e] === y && qz[e] === z && qk[e] === kv) {
          weld[i] = nH + e;
          break;
        }
        h = (h + 1) & mask;
      }
    }
  }
  const R = hideRelief(H, body.bake, { ...opt, roots: toothRoots(A, nH, n) });
  const ZN = ['head', 'throat', 'foot', 'hand'],
    mask = ZN.map(() => new Float32Array(nS)),
    owner = new Int8Array(nS).fill(-1);
  for (let i = 0; i < nS; i++) {
    const Z = R.zones(
      R.V.subarray(i * 40, i * 40 + 40),
      R.F.subarray(i * 8, i * 8 + 8),
      R.W.subarray(i * 9, i * 9 + 9),
      R.ext[i],
      R.P1[i * 3],
      R.P1[i * 3 + 1],
      R.P1[i * 3 + 2],
    );
    let best = 0;
    for (let z = 0; z < ZN.length; z++) {
      const v = Z[ZN[z]];
      mask[z][i] = v;
      if (v > best) {
        best = v;
        owner[i] = z;
      }
    }
  }
  const pin = new Float32Array(nS).fill(1);
  {
    const C = 0.25,
      invC = 4,
      nk = n - nH;
    let cap = 16;
    while (cap < nk * 2) cap <<= 1;
    const gm = cap - 1,
      gKey = new Int32Array(cap).fill(-1),
      gHead = new Int32Array(cap).fill(-1),
      gNext = new Int32Array(nk).fill(-1);
    const key = (a, b, c) => ((a + 512) << 20) | ((b + 512) << 10) | (c + 512);
    const slot = (k) => {
      let h = (Math.imul(k, 0x27d4eb2d) ^ (k >>> 15)) & gm;
      for (;;) {
        const e = gKey[h];
        if (e === k || e < 0) return h;
        h = (h + 1) & gm;
      }
    };
    for (let i = nH; i < n; i++) {
      const k = A[i * 20 + 11];
      if (k < 10 || k > 18 || k === 12 || k === 13 || A[i * 20 + 12] > 0.25) continue;
      const g = key(Math.floor(P[i * 3] * invC), Math.floor(P[i * 3 + 1] * invC), Math.floor(P[i * 3 + 2] * invC)),
        h = slot(g);
      if (gKey[h] < 0) gKey[h] = g;
      gNext[i - nH] = gHead[h];
      gHead[h] = i - nH;
    }
    const P1 = R.P1;
    for (let i = 0; i < nS; i++) {
      const ow = owner[i];
      if (ow < 0) continue;
      const x = P1[i * 3],
        y = P1[i * 3 + 1],
        z = P1[i * 3 + 2];
      const cx = Math.floor(x * invC),
        cy = Math.floor(y * invC),
        cz = Math.floor(z * invC);
      let d2 = 1;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const g = key(cx + a, cy + b, cz + c),
              h = slot(g);
            if (gKey[h] !== g) continue;
            for (let q = gHead[h]; q >= 0; q = gNext[q]) {
              const j3 = (nH + q) * 3,
                dx = P[j3] - x,
                dy = P[j3 + 1] - y,
                dz = P[j3 + 2] - z,
                e = dx * dx + dy * dy + dz * dz;
              if (e < d2) d2 = e;
            }
          }
      const d = Math.sqrt(d2);
      pin[i] = ow === 0 ? ss(0.03, 0.12, d) : ss(0.04, 0.2, d);
    }
  }
  const nt = I.length / 3,
    nh = (I.length - (M.idx.length - H.index.length)) / 3,
    partOf = new Int16Array(nt).fill(-1),
    parts = [];
  const newPart = (name, o) => {
    const p = { name, id: parts.length, tris: [], ...o };
    parts.push(p);
    return p;
  };
  const SPEC = {
    head: { N: 4, bias: 1, reach: 0.25, cell: 0.03, cav: 0.03, strain: 0, shade: 1, tone: 0.2, look: 1 },
    throat: { N: 4, bias: 1, reach: 0.3, cell: 0.05, cav: 0.04, strain: 1, shade: 1, tone: 0.2, look: 2 },
    foot: { N: 2, bias: 1, reach: 0.12, cell: 0.04, cav: 0.015, strain: 0, shade: 1 },
    hand: { N: 4, bias: 1, far: 1.06, reach: 0.12, cell: 0.04, cav: 0.015, strain: 0, shade: 1.5 },
  };
  const hp = {},
    zoneOf = new Int8Array(nh).fill(-1),
    live = new Uint8Array(nS);
  const q40 = new Float32Array(40),
    q8 = new Float32Array(8),
    RV = R.V,
    RP1 = R.P1;
  for (let t = 0; t < nh; t++) {
    const a = src[I[t * 3]],
      b = src[I[t * 3 + 1]],
      c = src[I[t * 3 + 2]];
    let z = -1,
      best = 0.02;
    let o = owner[a],
      mv = o >= 0 ? mask[o][a] * (o === 0 ? 1 : pin[a]) : 0;
    if (mv > best) {
      best = mv;
      z = o;
    }
    o = owner[b];
    mv = o >= 0 ? mask[o][b] * (o === 0 ? 1 : pin[b]) : 0;
    if (mv > best) {
      best = mv;
      z = o;
    }
    o = owner[c];
    mv = o >= 0 ? mask[o][c] * (o === 0 ? 1 : pin[c]) : 0;
    if (mv > best) {
      best = mv;
      z = o;
    }
    if (z < 0) continue;
    zoneOf[t] = z;
    const zn = ZN[z],
      a40 = a * 40,
      b40 = b * 40,
      c40 = c * 40,
      a3 = a * 3,
      b3 = b * 3,
      c3 = c * 3;
    for (let q = 0; q < 4; q++) {
      const wa = q === 0 ? 0.8 : q === 3 ? 0.34 : 0.1,
        wb = q === 1 ? 0.8 : q === 3 ? 0.33 : 0.1,
        wc = 1 - wa - wb;
      q40[0] = RV[a40] * wa + RV[b40] * wb + RV[c40] * wc;
      q40[1] = RV[a40 + 1] * wa + RV[b40 + 1] * wb + RV[c40 + 1] * wc;
      q40[2] = RV[a40 + 2] * wa + RV[b40 + 2] * wb + RV[c40 + 2] * wc;
      q40[4] = RV[a40 + 4] * wa + RV[b40 + 4] * wb + RV[c40 + 4] * wc;
      q40[5] = RV[a40 + 5] * wa + RV[b40 + 5] * wb + RV[c40 + 5] * wc;
      q40[6] = RV[a40 + 6] * wa + RV[b40 + 6] * wb + RV[c40 + 6] * wc;
      if (z === 0) {
        q40[7] = RV[a40 + 7] * wa + RV[b40 + 7] * wb + RV[c40 + 7] * wc;
        q40[39] = RV[a40 + 39] * wa + RV[b40 + 39] * wb + RV[c40 + 39] * wc;
      }
      const h = R.height(
        zn,
        q40,
        q8,
        RP1[a3] * wa + RP1[b3] * wb + RP1[c3] * wc,
        RP1[a3 + 1] * wa + RP1[b3 + 1] * wb + RP1[c3 + 1] * wc,
        RP1[a3 + 2] * wa + RP1[b3 + 2] * wb + RP1[c3 + 2] * wc,
      );
      if (Math.abs(h) > 0.004 || Math.abs(R.X.tone) > 0.08) {
        live[a] = live[b] = live[c] = 1;
        break;
      }
    }
  }
  for (let it = 0; it < 2; it++) {
    const nx = live.slice();
    for (let t = 0; t < nh; t++) {
      if (zoneOf[t] < 0) continue;
      const a = src[I[t * 3]],
        b = src[I[t * 3 + 1]],
        c = src[I[t * 3 + 2]];
      if (live[a] || live[b] || live[c]) nx[a] = nx[b] = nx[c] = 1;
    }
    live.set(nx);
  }
  for (let t = 0; t < nh; t++) {
    const z = zoneOf[t];
    if (z < 0) continue;
    const a = src[I[t * 3]];
    if (!live[a]) continue;
    const nm = ZN[z],
      key = z >= 2 ? nm + (R.P0[a * 3] < 0 ? 'L' : 'R') : nm;
    const p =
      hp[key] || (hp[key] = newPart(key, { kind: 'hide', zone: nm, zi: z, ...SPEC[nm], N: opt.N?.[nm] || SPEC[nm].N }));
    p.tris.push(t);
    partOf[t] = p.id;
  }
  const kp = {};
  for (let t = nh; t < nt; t++) {
    const i = I[t * 3],
      o = i * 20,
      k = A[o + 11],
      x = P[i * 3];
    let key = null,
      spec = null;
    if (A[o + 10] > 3.5) {
      if ((k === 11 || k === 15) && on('claws')) {
        if (x < 0 && opt.sides !== 'both') continue;
        key = (P[i * 3 + 1] < -3 ? 'clawsFoot' : 'clawsHand') + (x < 0 ? 'L' : 'R');
        spec =
          P[i * 3 + 1] < -3
            ? { kind: 'keratin', N: 2, bias: 1, reach: 0.08, cell: 0.03, cav: 0.008, smooth: 0.7, shade: 1, gain: 0.6 }
            : {
                kind: 'keratin',
                N: 4,
                bias: 1,
                far: 1.06,
                reach: 0.08,
                cell: 0.025,
                cav: 0.008,
                smooth: 0.7,
                shade: 1.4,
              };
      } else if (k === 10 && on('horns')) {
        if (x < 0 && opt.sides !== 'both') continue;
        const big = A[o + 7] > 1.2;
        if (!big) continue;
        key = 'horns';
        spec = { kind: 'keratin', N: 2, bias: 1, reach: 0.1, cell: 0.025, cav: 0.01, smooth: 0.6, look: 4 };
      } else if (k === 12 && on('head') && on('teeth')) {
        key = 'teeth';
        spec = { kind: 'teeth', N: 2, bias: 0.7, reach: 0.04, cell: 0.015, cav: 0.01, smooth: 0.8, look: 3 };
      }
    } else if (k === 13 && on('head')) {
      if (x < 0 && opt.sides !== 'both') continue;
      key = 'eye';
      spec = { kind: 'eye', N: 2, bias: 1, reach: 0.04, cell: 0.03, cav: 0.01, look: 5, tone: 0.001 };
    }
    if (!key) continue;
    const p = kp[key] || (kp[key] = newPart(key, spec));
    p.tris.push(t);
    partOf[t] = p.id;
  }
  const lock = new Float32Array(n),
    seen = new Int32Array(n).fill(-2);
  for (let t = 0; t < nt; t++)
    for (let e = 0; e < 3; e++) {
      const w = weld[I[t * 3 + e]],
        p = partOf[t];
      if (seen[w] === -2) seen[w] = p;
      else if (seen[w] !== p) lock[w] = 1;
    }
  const ek = (a, b) => (a < b ? a * n + b : b * n + a),
    edgeOf = new Map(),
    shared = new Set();
  for (let t = 0; t < nt; t++)
    for (let e = 0; e < 3; e++) {
      const a = weld[I[t * 3 + e]],
        b = weld[I[t * 3 + ((e + 1) % 3)]];
      if (!lock[a] || !lock[b]) continue;
      const k = ek(a, b),
        o = edgeOf.get(k);
      if (o === undefined) edgeOf.set(k, partOf[t]);
      else if (o !== partOf[t]) shared.add(k);
    }
  const fade = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) if (lock[i]) fade[i] = 0;
  for (let it = 0; it < 4; it++) {
    const nx = Float32Array.from(fade);
    for (let t = 0; t < nt; t++) {
      if (partOf[t] < 0) continue;
      for (let e = 0; e < 3; e++) {
        const a = weld[I[t * 3 + e]],
          b = weld[I[t * 3 + ((e + 1) % 3)]];
        const st = 0.5;
        if (fade[b] + st < nx[a]) nx[a] = fade[b] + st;
        if (fade[a] + st < nx[b]) nx[b] = fade[a] + st;
      }
    }
    fade.set(nx);
  }
  const D0 = Float32Array.from(N);
  for (let i = 0; i < n; i++)
    if (weld[i] !== i) {
      const w = weld[i];
      for (let k = 0; k < 3; k++) D0[w * 3 + k] += N[i * 3 + k];
    }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(D0[i * 3], D0[i * 3 + 1], D0[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) D0[i * 3 + k] /= l;
  }
  for (let it = 0; it < 5; it++) {
    const acc = Float32Array.from(D0);
    for (let t = 0; t < nh; t++) {
      if (partOf[t] < 0) continue;
      for (let e = 0; e < 3; e++) {
        const a = weld[I[t * 3 + e]] * 3,
          b = weld[I[t * 3 + ((e + 1) % 3)]] * 3;
        for (let k = 0; k < 3; k++) {
          acc[a + k] += D0[b + k];
          acc[b + k] += D0[a + k];
        }
      }
    }
    for (let i = 0; i < nH; i++) {
      if (weld[i] !== i) continue;
      const l = Math.hypot(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) D0[i * 3 + k] = acc[i * 3 + k] / l;
    }
  }
  for (let i = 0; i < n; i++) if (weld[i] !== i) for (let k = 0; k < 3; k++) D0[i * 3 + k] = D0[weld[i] * 3 + k];
  const gauges = [];
  if (hp.throat) {
    const cand = [];
    for (let i = 0; i < nH; i++) {
      if (
        weld[i] !== i ||
        P[i * 3] < 0 ||
        P[i * 3 + 2] > -4 ||
        P[i * 3 + 2] < -8.2 ||
        R.W[src[i] * 9] + R.W[src[i] * 9 + 1] + R.W[src[i] * 9 + 2] < 0.3
      )
        continue;
      const pr = R.M1.at(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      cand.push([i, Math.atan2(P[i * 3] / pr.wd, pr.v)]);
    }
    const seat = (z, ang) => {
      let b = 1e9,
        bi = 0;
      for (const [i, an] of cand) {
        const d = (an - ang) ** 2 + (P[i * 3 + 2] - z) ** 2;
        if (d < b) {
          b = d;
          bi = i;
        }
      }
      return bi;
    };
    for (const C of CREASES) {
      const a = seat(C.z - 0.3, C.ang),
        b = seat(C.z + 0.3, C.ang);
      gauges.push({
        a,
        b,
        len: Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) || 1,
      });
    }
  }
  let gape = null;
  if (kp.teeth) {
    let u = -1,
      l = -1;
    for (let i = nH; i < n; i++) {
      const o = i * 20;
      if (A[o + 11] !== 12 || A[o] < 0 || A[o + 12] < 0.99) continue;
      if (A[o + 17] < 0) {
        if (u < 0 || A[o + 2] < A[u * 20 + 2]) u = i;
      } else if (l < 0 || A[o + 2] < A[l * 20 + 2]) l = i;
    }
    if (u >= 0 && l >= 0)
      gape = {
        a: u,
        b: l,
        len: Math.hypot(P[u * 3] - P[l * 3], P[u * 3 + 1] - P[l * 3 + 1], P[u * 3 + 2] - P[l * 3 + 2]),
      };
  }
  const fe = [0, 0, 0],
    D = new Dense(1 << 18),
    f40 = new Float32Array(40),
    g8 = new Float32Array(8),
    at = new Float32Array(20);
  const source = { P, N: D0, I, weld, lock };
  const gain = opt.gain || {};
  for (const p of parts) {
    const S = (p.S = subdivide(D, source, p.tris, p.N, p.smooth || 0));
    p.seam = Uint8Array.from(p.tris, (t) => {
      let m = 0;
      for (let e = 0; e < 3; e++) if (shared.has(ek(weld[I[t * 3 + e]], weld[I[t * 3 + ((e + 1) % 3)]]))) m |= 1 << e;
      return m;
    });
    const gk = gain[p.zone || p.name] ?? p.gain ?? 1;
    const PL = p.zone === 'head' ? new Float32Array(S.count * 4) : null;
    for (let v = S.first; v < S.first + S.count; v++) {
      if (D.weld[v] !== v) continue;
      const a = D.par[v * 3],
        b = D.par[v * 3 + 1],
        c = D.par[v * 3 + 2],
        wa = D.w[v * 3],
        wb = D.w[v * 3 + 1],
        wc = D.w[v * 3 + 2];
      const fd = fade[weld[a]] * wa + fade[weld[b]] * wb + fade[weld[c]] * wc;
      if (fd <= 0) continue;
      let h = 0;
      if (p.kind === 'hide') {
        const sa = src[a],
          sb = src[b],
          sc = src[c],
          m = mask[p.zi],
          hd = p.zone === 'head';
        const w =
          (owner[sa] === p.zi ? m[sa] * (hd ? 1 : pin[sa]) : 0) * wa +
          (owner[sb] === p.zi ? m[sb] * (hd ? 1 : pin[sb]) : 0) * wb +
          (owner[sc] === p.zi ? m[sc] * (hd ? 1 : pin[sc]) : 0) * wc;
        if (w <= 0.001) continue;
        const sa40 = sa * 40,
          sb40 = sb * 40,
          sc40 = sc * 40;
        f40[0] = RV[sa40] * wa + RV[sb40] * wb + RV[sc40] * wc;
        f40[1] = RV[sa40 + 1] * wa + RV[sb40 + 1] * wb + RV[sc40 + 1] * wc;
        f40[2] = RV[sa40 + 2] * wa + RV[sb40 + 2] * wb + RV[sc40 + 2] * wc;
        f40[4] = RV[sa40 + 4] * wa + RV[sb40 + 4] * wb + RV[sc40 + 4] * wc;
        f40[5] = RV[sa40 + 5] * wa + RV[sb40 + 5] * wb + RV[sc40 + 5] * wc;
        f40[6] = RV[sa40 + 6] * wa + RV[sb40 + 6] * wb + RV[sc40 + 6] * wc;
        if (hd) {
          f40[7] = RV[sa40 + 7] * wa + RV[sb40 + 7] * wb + RV[sc40 + 7] * wc;
          f40[39] = RV[sa40 + 39] * wa + RV[sb40 + 39] * wb + RV[sc40 + 39] * wc;
        }
        h = R.height(p.zone, f40, g8, D.pos[v * 3], D.pos[v * 3 + 1], D.pos[v * 3 + 2]) * w;
        if (hd) {
          const pn = pin[sa] * wa + pin[sb] * wb + pin[sc] * wc;
          h *= h < 0 ? pn : 0.7 + 0.3 * pn;
        }
        if (PL && R.X.nw + R.X.top > 0) {
          const o = (v - S.first) * 4,
            pn = pin[sa] * wa + pin[sb] * wb + pin[sc] * wc,
            i = v * 3,
            sx = D.pos[i] < 0 ? -1 : 1;
          const hx = Math.max(0.5, D.nrm[i] * sx),
            hz = D.nrm[i + 2],
            hl = Math.hypot(hx, hz);
          let px = hx / hl,
            py = R.X.ty,
            pz = hz / hl + R.X.tz,
            l = Math.sqrt(px * px + py * py + pz * pz);
          px /= l;
          py /= l;
          pz /= l;
          const m = R.X.top / (R.X.top + R.X.nw);
          px = mix(px, 0.28, m);
          py = mix(py, 0.94, m);
          pz = mix(pz, -0.19, m);
          PL[o] = px * sx;
          PL[o + 1] = py;
          PL[o + 2] = pz;
          PL[o + 3] = Math.max(R.X.nw, R.X.top) * w * fd * (0.6 + 0.4 * pn);
        }
        D.tn[v * 2] = R.X.tone * w * fd * gk;
        D.tn[v * 2 + 1] = R.X.calm * w * fd;
        D.cv[v * 2 + 1] = p.strain;
        if (p.strain) D.ga[v] = R.X.g;
      } else {
        const a20 = a * 20,
          b20 = b * 20,
          c20 = c * 20;
        if (p.kind === 'keratin') {
          const a1 = A[a20 + 1] * wa + A[b20 + 1] * wb + A[c20 + 1] * wc;
          const a3_ = A[a20 + 3] * wa + A[b20 + 3] * wb + A[c20 + 3] * wc;
          const a8 = A[a20 + 8] * wa + A[b20 + 8] * wb + A[c20 + 8] * wc;
          const a12 = A[a20 + 12] * wa + A[b20 + 12] * wb + A[c20 + 12] * wc;
          const a13 = A[a20 + 13] * wa + A[b20 + 13] * wb + A[c20 + 13] * wc;
          const a15 = A[a20 + 15] * wa + A[b20 + 15] * wb + A[c20 + 15] * wc;
          const a19 = A[a20 + 19] * wa + A[b20 + 19] * wb + A[c20 + 19] * wc;
          h = keratin(A[a20 + 11], a8, a12, Math.atan2(a15, a13), A[a20 + 14], a19, a3_, A[a20 + 7]);
          if (a1 < -3) h *= ss(SOLE_Y + 0.02, SOLE_Y + 0.1, a1);
        } else if (p.kind === 'eye') {
          fcEye(
            A[a20] * wa + A[b20] * wb + A[c20] * wc,
            A[a20 + 1] * wa + A[b20 + 1] * wb + A[c20 + 1] * wc,
            A[a20 + 2] * wa + A[b20 + 2] * wb + A[c20 + 2] * wc,
            fe,
          );
          D.tn[v * 2] = -ss(-0.01, 0.06, fe[1] + 0.15 * fe[0]);
        } else if (p.kind === 'teeth') {
          const a12 = A[a20 + 12] * wa + A[b20 + 12] * wb + A[c20 + 12] * wc;
          const a13 = A[a20 + 13] * wa + A[b20 + 13] * wb + A[c20 + 13] * wc;
          const a15 = A[a20 + 15] * wa + A[b20 + 15] * wb + A[c20 + 15] * wc;
          h = tooth(a12, Math.atan2(a15, a13), A[a20 + 3] / 6.283);
          if (gape) D.cv[v * 2 + 1] = -1;
        }
      }
      D.h[v * 2] = h * fd * gk;
    }
    p.two = p.N >= 4;
    if (!p.two) p.cap = 1;
    for (let v = S.first; v < S.first + S.count; v++) {
      const g = D.weld[v];
      D.ga[v] = D.ga[g];
      D.tn[v * 2] = D.tn[g * 2];
      D.tn[v * 2 + 1] = D.tn[g * 2 + 1];
    }
    p.err = nest(D, S, p.two);
    derive(D, S, { cell: p.cell, reach: p.reach, cavScale: p.cav });
    if (PL)
      for (let v = S.first; v < S.first + S.count; v++) {
        const o = (D.weld[v] - S.first) * 4,
          pw = PL[o + 3];
        if (pw <= 0) continue;
        const a = D.par[v * 3] * 3,
          b = D.par[v * 3 + 1] * 3,
          c = D.par[v * 3 + 2] * 3,
          wa = D.w[v * 3],
          wb = D.w[v * 3 + 1],
          wc = D.w[v * 3 + 2];
        let nx = N[a] * wa + N[b] * wb + N[c] * wc,
          ny = N[a + 1] * wa + N[b + 1] * wb + N[c + 1] * wc,
          nz = N[a + 2] * wa + N[b + 2] * wb + N[c + 2] * wc;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const i = v * 3,
          keep = 1 - 0.6 * pw;
        D.sl[i] = D.sl[i] * keep + (PL[o] - nx) * pw * gk;
        D.sl[i + 1] = D.sl[i + 1] * keep + (PL[o + 1] - ny) * pw * gk;
        D.sl[i + 2] = D.sl[i + 2] * keep + (PL[o + 2] - nz) * pw * gk;
      }
    if (p.tone)
      for (let v = S.first; v < S.first + S.count; v++) {
        D.cv[v * 2] = clamp(D.tn[v * 2] + p.tone * D.cv[v * 2], -1, 1);
        if (p.strain) D.hz[v * 2] = D.hz[v * 2 + 1] = 0;
      }
    const step = Math.max(1, Math.floor(p.tris.length / 48));
    p.probes = [];
    for (let q = 0; q < p.tris.length; q += step) {
      const i = I[p.tris[q] * 3];
      p.probes.push({ i, b: srcU[i * 16 + 8] & 255, x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] });
    }
  }
  return { D, parts, partOf, I, gauges, gape, ms: performance.now() - t0 };
}
