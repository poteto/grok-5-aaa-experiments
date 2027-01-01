import { geometry, loadPoses, splitCage, FIELDS } from './lod-geo.js';
import { warm, take } from './rig-side.js';
const SIDE = new URL('./lod-work.js', import.meta.url);
export function warmMesh(O) {
  if (O.mesh !== 0 && O.worker !== 0) warm(SIDE);
}

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const view = (T, A) =>
  A instanceof ArrayBuffer ? new T(A) : new T(A.buffer, A.byteOffset, A.byteLength / T.BYTES_PER_ELEMENT);
const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const BIND = 16;

function gather(ctx, O) {
  const { m, n, part } = ctx,
    I = m.index instanceof Uint32Array ? m.index : Uint32Array.from(m.index);
  const hw = new Float32Array(n),
    id = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    hw[v] = part[v] ? 1 : Math.max(ctx.w[v] || 0, ctx.headW[v] || 0);
    id[v] = Math.round(m.mat[4 * v]) & 15;
  }
  const [HI, BI] = splitCage(I, hw);
  if (HI.length < 300) return null;
  const seen = new Uint8Array(n),
    back = [];
  for (let i = 0; i < HI.length; i++)
    if (!seen[HI[i]]) {
      seen[HI[i]] = 1;
      back.push(HI[i]);
    }
  const A = ctx.A || {},
    E = A.eyeShape || ctx.eyeShape,
    L = A.lipShape,
    N = A.noseShape,
    nz = ctx.spec.nose,
    eyes = ctx.spec.eyes || [];
  const FAR = 0.05,
    num = (r, d = FAR) => (Number.isFinite(r) ? cl(r, -FAR, FAR) : d);
  const dist = (p, c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
  const F = new Float32Array(FIELDS * back.length),
    p = [0, 0, 0];
  for (let i = 0; i < back.length; i++) {
    const v = back[i],
      k = part[v],
      f = FIELDS * i;
    F[f] = F[f + 3] = F[f + 4] = F[f + 5] = FAR;
    F[f + 1] = 0.5;
    if (k === 5 || k === 3 || k === 4) continue;
    p[0] = m.pos[3 * v];
    p[1] = m.pos[3 * v + 1];
    p[2] = m.pos[3 * v + 2];
    try {
      let e = FAR;
      for (const q of eyes) e = Math.min(e, dist(p, q.center) - q.radius * 1.1);
      if (E?.dist) {
        if (e < 0.04 || !eyes.length) e = num(E.dist(p));
        else e = FAR;
      }
      F[f] = num(e);
      if (E?.at && F[f] < 0.02 && (k === 0 || k === 2)) {
        const q = E.at(p);
        F[f + 1] = cl(+q.up || 0);
        F[f + 2] = +q.u || 0;
      }
      if (L?.dist) {
        F[f + 3] = F[f + 4] = num(L.dist(p));
        if (L.side && F[f + 3] < 0.014) F[f + 4] = num(L.side(p), F[f + 3]);
      }
      if (N?.dist) F[f + 5] = num(N.dist(p));
      else if (nz) F[f + 5] = num(dist(p, nz.center) - nz.size * 0.5);
    } catch {}
  }
  const o = {};
  for (const k of [
    'edge1',
    'edge2',
    'reach',
    'round',
    'maxTris1',
    'maxTris',
    'maxLift',
    'relief',
    'reliefN',
    'cavity',
    'thin',
    'ratios',
    'headRatio',
  ])
    if (O[k] !== undefined) o[k] = O[k];
  return {
    n,
    P: Float32Array.from(m.pos.subarray(0, 3 * n)),
    N: Float32Array.from(m.nrm.subarray(0, 3 * n)),
    id,
    part: Uint8Array.from(part),
    dom: Uint8Array.from(ctx.dom),
    bi: Uint8Array.from(m.boneIdx),
    bw: Float32Array.from(m.boneW),
    HI,
    BI,
    back: Uint32Array.from(back),
    F,
    O: o,
    ilen: I.length,
  };
}

export function startMesh(ctx, O) {
  const J = gather(ctx, O);
  if (!J) return Promise.resolve(null);
  const own = typeof ctx.lodRelief === 'function' ? ctx.lodRelief : null;
  const here = async () => {
    const mats = O.thin !== 0 ? await loadPoses() : [];
    const t0 = performance.now(),
      G = geometry(J, mats, own);
    G.ms = Math.round(performance.now() - t0);
    G.ilen = J.ilen;
    return G;
  };
  if (own || O.worker === 0 || typeof Worker === 'undefined') {
    const p = O.thin !== 0 ? loadPoses() : Promise.resolve([]);
    return {
      later: async () => {
        const mats = await p,
          t0 = performance.now(),
          G = geometry(J, mats, own);
        G.ms = Math.round(performance.now() - t0);
        G.ilen = J.ilen;
        return G;
      },
    };
  }
  let w = take(SIDE);
  if (!w)
    try {
      w = new Worker(SIDE, { type: 'module' });
    } catch {
      return here();
    }
  return new Promise((res) => {
    let over = false;
    const tm = setTimeout(() => end(null), 12000);
    const end = (G) => {
      if (over) return;
      over = true;
      clearTimeout(tm);
      try {
        w.terminate();
      } catch {}
      if (G && !G.err) {
        G.ilen = J.ilen;
        G.aside = 1;
        res(G);
      } else res(here());
    };
    w.onmessage = (e) => {
      if (!e.data?.ready) end(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      end(null);
    };
    w.onmessageerror = () => end(null);
    try {
      w.postMessage(J);
    } catch {
      end(null);
    }
  });
}

export async function buildMesh(job, Pk) {
  const G = job?.later ? await job.later() : await job;
  if (!G || G.n !== Pk.n || G.ilen !== Pk.index.length || !G.ne) return null;
  const mf = view(Float32Array, Pk.mesh),
    mu = view(Uint32Array, Pk.mesh),
    { ne, eb, ew, eo, ec } = G;
  if (mf.length !== 24 * G.n) return null;
  const bind = new ArrayBuffer(BIND * 4 * ne),
    bu = new Uint32Array(bind),
    bf = new Float32Array(bind);
  const rest = new ArrayBuffer(96 * ne),
    ru = new Uint32Array(rest),
    rf = new Float32Array(rest);
  const MIX = [0, 1, 2, 7, 8, 9, 10, 11, 20, 21, 22, 23];
  for (let e = 0; e < ne; e++) {
    const o = BIND * e,
      q = 3 * e,
      g = 12 * e,
      w0 = ew[q],
      w1 = ew[q + 1],
      w2 = ew[q + 2],
      A = 24 * eb[q],
      B = 24 * eb[q + 1],
      C = 24 * eb[q + 2],
      r = 24 * e;
    bu[o] = eb[q];
    bu[o + 1] = eb[q + 1];
    bu[o + 2] = eb[q + 2];
    bu[o + 3] = (Math.round(w1 * 65535) | (Math.round(w2 * 65535) << 16)) >>> 0;
    for (let c = 0; c < 3; c++) {
      bf[o + 4 + c] = eo[g + c];
      bf[o + 8 + c] = eo[g + 3 + c];
      bf[o + 12 + c] = eo[g + 6 + c];
    }
    for (let k = 0; k < 24; k++) ru[r + k] = mu[A + k];
    for (let j = 0; j < MIX.length; j++) {
      const k = MIX[j];
      rf[r + k] = w0 * mf[A + k] + w1 * mf[B + k] + w2 * mf[C + k];
    }
    rf[r + 4] = eo[g + 9];
    rf[r + 5] = eo[g + 10];
    rf[r + 6] = eo[g + 11];
    const S = w0 === w1 && (Math.round(mf[B + 3]) & 15) === 2 && (Math.round(mf[A + 3]) & 15) === 0 ? B : A;
    rf[r + 3] = bf[o + 7] = mf[S + 3];
    let c13 = 0,
      c14 = 0,
      c15 = 0;
    for (let s = 0; s < 24; s += 8) {
      c13 |=
        q8(
          Math.sqrt(
            w0 * SQ[(mu[A + 13] >>> s) & 255] + w1 * SQ[(mu[B + 13] >>> s) & 255] + w2 * SQ[(mu[C + 13] >>> s) & 255],
          ),
        ) << s;
      c14 |=
        Math.round(
          w0 * ((mu[A + 14] >>> s) & 255) + w1 * ((mu[B + 14] >>> s) & 255) + w2 * ((mu[C + 14] >>> s) & 255),
        ) << s;
      c15 |=
        Math.round(
          w0 * ((mu[A + 15] >>> s) & 255) + w1 * ((mu[B + 15] >>> s) & 255) + w2 * ((mu[C + 15] >>> s) & 255),
        ) << s;
    }
    ru[r + 13] =
      (c13 |
        (Math.round((w0 * (mu[A + 13] >>> 24) + w1 * (mu[B + 13] >>> 24) + w2 * (mu[C + 13] >>> 24)) * ec[e]) <<
          24)) >>>
      0;
    ru[r + 14] =
      (c14 | (Math.round(w0 * (mu[A + 14] >>> 24) + w1 * (mu[B + 14] >>> 24) + w2 * (mu[C + 14] >>> 24)) << 24)) >>> 0;
    ru[r + 15] = (c15 | (mu[S + 15] & 0xff000000)) >>> 0;
  }
  return {
    n: G.n,
    ne,
    ne1: G.ne1,
    bind,
    rest,
    head: G.head,
    headFar: G.headFar,
    body: G.body,
    edge: G.edge,
    bodyEdge: G.bodyEdge,
    poses: G.poses,
    ms: G.ms,
    aside: G.aside || 0,
  };
}
