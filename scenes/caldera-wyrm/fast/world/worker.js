globalThis.__cwWorker = true;
import { loadAsset, holdAsset, releaseAsset } from '../../engine/util.js';
import { parsePack } from '../../world/codec.js';
import { fitMorph } from '../../perf/geom.js';

const EXTRA = ['n', 'w', 'h'];
function pack(v, move, seen = new Map()) {
  if (v === null || typeof v !== 'object') return v;
  if (seen.has(v)) return seen.get(v);
  if (ArrayBuffer.isView(v)) {
    const x = {};
    let any = false;
    for (const k of EXTRA)
      if (Object.prototype.hasOwnProperty.call(v, k)) {
        x[k] = v[k];
        any = true;
      }
    if (move && v.buffer instanceof ArrayBuffer) move.add(v.buffer);
    const o = any ? { __cw: 'view', v, x } : v;
    seen.set(v, o);
    return o;
  }
  if (v instanceof ArrayBuffer) {
    if (move) move.add(v);
    return v;
  }
  if (Array.isArray(v)) {
    const o = new Array(v.length);
    seen.set(v, o);
    for (let i = 0; i < v.length; i++) o[i] = pack(v[i], move, seen);
    return o;
  }
  if (v instanceof Map) {
    const o = new Map();
    seen.set(v, o);
    for (const [k, e] of v) o.set(k, pack(e, move, seen));
    return o;
  }
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) return v;
  const o = {};
  seen.set(v, o);
  for (const k of Object.keys(v)) o[k] = pack(v[k], move, seen);
  return o;
}
function unpack(v, seen = new Map()) {
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v;
  if (seen.has(v)) return seen.get(v);
  if (v.__cw === 'view') {
    Object.assign(v.v, v.x);
    seen.set(v, v.v);
    return v.v;
  }
  seen.set(v, v);
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = unpack(v[i], seen);
    return v;
  }
  if (v instanceof Map) {
    for (const [k, e] of v) v.set(k, unpack(e, seen));
    return v;
  }
  if (Object.getPrototypeOf(v) === Object.prototype) for (const k of Object.keys(v)) v[k] = unpack(v[k], seen);
  return v;
}

let WSTATE = null;

function makeWorldProxy(st, gridOf) {
  const gM = gridOf(st.gM.data, st.gM.n, st.gM.cx, st.gM.cz, st.gM.size);
  const gC = gridOf(st.gC.data, st.gC.n, st.gC.cx, st.gC.cz, st.gC.size);
  const gN = gridOf(st.fine, st.gN.n, st.gN.cx, st.gN.cz, st.gN.size);
  const gF = gridOf(st.gF.data, st.gF.n, st.gF.cx, st.gF.cz, st.gF.size);
  let occ = null;
  if (st.rawTop) {
    const topData = new Float32Array(st.fine.length),
      rt = st.rawTop,
      fn = st.fine,
      n0 = st.N0;
    for (let k = 0; k < fn.length; k++) topData[k] = rt[k] - (fn[k] - n0[k]);
    occ = gridOf(topData, 1024, gN.cx, gN.cz, gN.size);
  }
  const gB = gridOf(st.gB.data, st.gB.n, st.gB.cx, st.gB.cz, st.gB.size);
  const gD = gridOf(st.gD.data, st.gD.n, st.gD.cx, st.gD.cz, st.gD.size);
  const bx0 = gB.cx,
    bz0 = gB.cz,
    BS = gB.size;
  const terrainHeight = (x, z) => {
    const wn = gN.w(x, z);
    if (wn >= 1) return gN.at(x, z);
    const wc = gC.w(x, z);
    let h;
    if (wc >= 1) h = gC.at(x, z);
    else {
      const wm = gM.w(x, z);
      h = wm >= 1 ? gM.at(x, z) : gF.at(x, z) * (1 - wm) + gM.at(x, z) * wm;
      if (wc > 0) h += (gC.at(x, z) - h) * wc;
    }
    return wn > 0 ? h + (gN.at(x, z) - h) * wn : h;
  };
  const height = (x, z) => {
    const t = terrainHeight(x, z);
    if (occ) {
      if (Math.abs(x - bx0) < BS / 2 - 0.2 && Math.abs(z - bz0) < BS / 2 - 0.2) return Math.max(t, gB.at(x, z));
      if (gN.w(x, z) > 0) return t + occ.at(x, z);
    }
    return t;
  };
  const CORE_C = st.coreCenter,
    CORE_S = st.coreSize,
    LN = st.coreN,
    EXT = st.extent,
    n = st.n;
  const cg = {};
  for (const k in st.coreLayers) cg[k] = gridOf(st.coreLayers[k], LN, CORE_C[0], CORE_C[1], CORE_S);
  const lg = {};
  for (const k in st.layers) lg[k] = gridOf(st.layers[k], n, 0, 0, EXT).at;
  const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const sample = (name, x, z) => {
    if (cg[name] && Math.abs(x - CORE_C[0]) < 1000 && Math.abs(z - CORE_C[1]) < 1000) return cg[name].at(x, z);
    if (name === 'lava' && cg.lavaDist && Math.abs(x - CORE_C[0]) < 1000 && Math.abs(z - CORE_C[1]) < 1000)
      return cl(0.5 - cg.lavaDist.at(x, z) / 2);
    return lg[name] ? lg[name](x, z) : 0;
  };
  return {
    ...st.meta,
    n,
    extent: EXT,
    layers: st.layers,
    core: { center: CORE_C, size: CORE_S, n: LN, layers: st.coreLayers },
    height,
    ground: height,
    terrainHeight,
    sample,
    groundAux: st.groundAux,
    _: { gM, gC, gN, gF, gB, gD, top: occ },
  };
}

const readSrc = (src) => (typeof src === 'string' ? loadAsset(src) : src);

const HANDLERS = {
  async worldPack(src) {
    return parsePack(await readSrc(src));
  },
  async worldMain(src) {
    const [{ processMain }, buf] = await Promise.all([import('../../world/data.js'), readSrc(src)]);
    return processMain(parsePack(buf));
  },
  async worldLava(src) {
    const [{ processLava }, buf] = await Promise.all([import('../../world/data.js'), readSrc(src)]);
    return processLava(parsePack(buf));
  },
  async worldRocks(src) {
    const [{ decodeRocks }, buf] = await Promise.all([import('../../world/rocks.js'), readSrc(src)]);
    const pk = parsePack(buf);
    return { pk, rk: decodeRocks(pk) };
  },
  async basaltPack(src) {
    const [{ unpackKitWithMorph }, buf] = await Promise.all([import('../../world/basalt.js'), readSrc(src)]);
    const pk = parsePack(buf);
    const kit = unpackKitWithMorph(pk);
    return { pk, kit };
  },
  async basaltTex(src) {
    const [{ unpack }, buf] = await Promise.all([import('../../materials/codec.js'), readSrc(src)]);
    const pack_ = unpack(buf);
    const NAMES = ['face', 'clink', 'grit'];
    for (const n of NAMES) {
      const h = pack_.planes[n + '.h'];
      let s = 0;
      for (let i = 0; i < h.length; i++) s += h[i];
      s /= h.length;
      const k = Math.min(1.6, 0.5 / Math.max(s, 1 - s, 0.2));
      for (let i = 0; i < h.length; i++) h[i] = Math.min(1, Math.max(0, 0.5 + (h[i] - s) * k));
      pack_.meta[n].depth /= k;
    }
    return { pack: pack_, layers: NAMES, cav: { face: 0.8, clink: 0.45, grit: 0.6 } };
  },
  async surface(src) {
    const [{ unpack }, buf] = await Promise.all([import('../../materials/codec.js'), readSrc(src)]);
    return unpack(buf);
  },
  async lavaRafts(src, raftsCount) {
    const [{ unpack }, { splitRafts, toHalf }, buf] = await Promise.all([
      import('../../materials/codec.js'),
      import('../../materials/lavaflow.js'),
      readSrc(src),
    ]);
    const R = unpack(buf);
    const n = R.planes.open.n;
    const up = (a) => {
      if (a.n === n) return a;
      const f = a.n / n,
        o = new Float32Array(n * n),
        an = a.n,
        m = an - 1;
      for (let y = 0; y < n; y++) {
        const v = (y + 0.5) * f - 0.5,
          j = Math.floor(v),
          q = v - j;
        const r0 = (j & m) * an,
          r1 = ((j + 1) & m) * an,
          oq = 1 - q,
          y0 = y * n;
        for (let x = 0; x < n; x++) {
          const u = (x + 0.5) * f - 0.5,
            i = Math.floor(u),
            p = u - i,
            i0 = i & m,
            i1 = (i + 1) & m;
          o[y0 + x] = (a[r0 + i0] * (1 - p) + a[r0 + i1] * p) * oq + (a[r1 + i0] * (1 - p) + a[r1 + i1] * p) * q;
        }
      }
      o.n = n;
      return o;
    };
    const planes = {};
    for (const k of Object.keys(R.planes)) planes[k] = up(R.planes[k]);
    const w = n >> 2;
    const drift = planes.fine
      ? [toHalf(splitRafts(planes.open, n, raftsCount, 3, w)), toHalf(splitRafts(planes.fine, n, raftsCount, 4, w))]
      : null;
    return { meta: R.meta, planes, drift };
  },
  async wood() {
    const T = await import('../../treedetail/tex.js');
    const W = T.woodTextures();
    W.push(T.needleTexture());
    return W;
  },
  async forest(sun, maxLeaf) {
    const [{ buildModels }, VD] = await Promise.all([
      import('../../vegetation/model.js'),
      import('../../vegetation/detail.js'),
    ]);
    const res = buildModels(sun, (S) => (S.kind === 'fir' || S.kind === 'pine' ? 2 : 1), maxLeaf);
    const ext = res.models.slice();
    const cr = VD.crowns(ext, res.data, res.total);
    return { models: res.models, data: res.data, total: res.total, cr, extraModels: ext.slice(res.models.length) };
  },
  async prepRockUrl(src, opt) {
    const [{ prepRock }, buf] = await Promise.all([import('../../lod/rock/prep.js'), readSrc(src)]);
    const r = prepRock(buf, opt);
    r.aside = true;
    return r;
  },
  async lodLand(buf, amp, vary, errGain) {
    const pk = parsePack(buf);
    const { meta, fields } = pk;
    const { nx, nz, q } = meta,
      W = nx * 4,
      Hh = nz * 4;
    if (amp !== 1) {
      const d = fields.d;
      for (let i = 0; i < d.length; i++) d[i] *= amp;
    }
    const M = fields.mask,
      A = new Float32Array(nx * nz);
    for (let k = 0; k < A.length; k++) {
      const t = Math.min(1, M[k] / 0.25);
      A[k] = t * t * (3 - 2 * t);
    }
    const cv = meta.curve.map((c) => c[1] * errGain * (amp || 1));
    const e1 = Math.min(q * 2 * 0.4, Math.max(cv[0], q * 2 * 0.12));
    const beta = Math.min(1.1, Math.max(0.6, Math.log2(Math.max(cv[3], e1 * 1.5) / e1) / 3));
    const C = 8,
      cw = nx / C,
      ch = nz / C;
    let G = new Float32Array(cw * ch),
      Wt = new Float32Array(cw * ch);
    for (let k = 0; k < cw * ch; k++) {
      let s = 0,
        n = 0;
      for (let l = 1; l <= 3; l++) {
        const e = fields.err[l * cw * ch + k];
        if (e > 0) {
          s += Math.log2(e / meta.curve[l - 1][1]);
          n++;
        }
      }
      if (n) {
        G[k] = s / n;
        Wt[k] = 1;
      }
    }
    const blur = (a, r) => {
      const o = new Float32Array(a.length),
        t = new Float32Array(a.length);
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          let s = 0;
          for (let d = -r; d <= r; d++) s += a[j * cw + Math.min(cw - 1, Math.max(0, i + d))];
          t[j * cw + i] = s / (2 * r + 1);
        }
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          let s = 0;
          for (let d = -r; d <= r; d++) s += t[Math.min(ch - 1, Math.max(0, j + d)) * cw + i];
          o[j * cw + i] = s / (2 * r + 1);
        }
      return o;
    };
    const gw = blur(G, 3),
      ww = blur(Wt, 3);
    G = gw.map((v, k) => Math.max(-vary, Math.min(vary * 0.6, (ww[k] > 0.01 ? v / ww[k] : 0) / beta)));
    G = blur(blur(G, 3), 3);
    const a8 = new Uint8Array(nx * nz * 4);
    for (let k = 0; k < nx * nz; k++) {
      a8[k * 4] = Math.round(A[k] * 255);
      a8[k * 4 + 1] = Math.round(M[k] * 255);
    }
    const tr = new Uint8Array(W * Hh);
    const tone = fields.tone,
      rock = fields.rock,
      ntr = (W * Hh) >> 2;
    for (let k = 0; k < ntr; k++) {
      tr[k * 4] = Math.max(0, Math.min(255, Math.round(tone[k] * 127 + 128)));
      tr[k * 4 + 1] = Math.round(rock[k] * 255);
    }
    return { meta, fields, A, curve: cv, e1, beta, G, cw, ch, a8, tr };
  },
  async lodBed(buf) {
    const pk = parsePack(buf);
    const { buildReliefArrays } = await import('../../lod/rock/ground/bed.js');
    const { a16, B } = buildReliefArrays(pk);
    return { pk, a16, B };
  },
  async lodLoose(buf, morphMax) {
    const pk = parsePack(buf);
    const { prepare } = await import('../../lod/rock/ground/loose.js');
    const kit = prepare(pk);
    for (const ch of kit.chains.values()) {
      for (let i = 0; i + 1 < ch.L.length; i++) {
        const l = ch.L[i],
          nx = ch.L[i + 1];
        if (l.tris <= morphMax) {
          const fm = fitMorph(l, nx);
          l.morphP = fm.morphP;
          l.morphN = fm.morphN;
        }
      }
    }
    return { pk, kit };
  },
  async scatterArch(seed) {
    const { makeArchetypes } = await import('../../materials/scatter.js');
    const meshes = makeArchetypes(seed);
    for (const m of meshes) {
      if (!m.lods || !m.lods.length) continue;
      const L = [m, ...m.lods];
      for (let i = 0; i + 1 < L.length; i++) {
        if (!L[i].morphP) {
          const fm = fitMorph(L[i], L[i + 1]);
          L[i].morphP = fm.morphP;
          L[i].morphN = fm.morphN;
        }
      }
    }
    return meshes;
  },
  async setWorldState(st) {
    const { gridOf } = await import('../../world/data.js');
    WSTATE = makeWorldProxy(st, gridOf);
    return true;
  },
  async flowAndBraidPre(lavaIn, braidOpt) {
    const [{ flowMapCore }, { lanesCore }, { flowLayer }] = await Promise.all([
      import('../../materials/flowmap.js'),
      import('../../materials/braid.js'),
      import('../../materials/lavaflow.js'),
    ]);
    const { L, core, n, ext, version, unitless } = lavaIn;
    const velScale = unitless
      ? (x, z) => {
          const l = Math.hypot(x, z);
          return 0.8 + 1.2 * l * l;
        }
      : () => 1;
    const bounds = (G0) => {
      const lo = [G0.n, G0.n],
        hi = [-1, -1],
        D = G0.L.lavaDist;
      for (let k = 0; k < D.length; k++)
        if (D[k] < 0) {
          const i = k % G0.n,
            j = (k / G0.n) | 0;
          if (i < lo[0]) lo[0] = i;
          if (i > hi[0]) hi[0] = i;
          if (j < lo[1]) lo[1] = j;
          if (j > hi[1]) hi[1] = j;
        }
      return { lo, hi };
    };
    let S0 = { L, n, s: ext, c: [0, 0] },
      B0 = bounds(S0);
    const wcN = (core?.n || 0) ** 2;
    if (
      wcN &&
      core.center &&
      core.layers?.lavaDist?.length === wcN &&
      core.layers.flowX?.length === wcN &&
      core.layers.flowZ?.length === wcN
    ) {
      const S1 = {
          L: core.layers,
          n: core.n,
          s: core.size,
          c: core.center.length > 2 ? [core.center[0], core.center[2]] : core.center,
        },
        B1 = bounds(S1);
      const to = (G0, a, i) => G0.c[a] + ((i + 0.5) / G0.n - 0.5) * G0.s;
      const holds =
        B1.hi[0] >= 0 &&
        (B0.hi[0] < 0 ||
          [0, 1].every(
            (a) => to(S0, a, B0.lo[a]) > S1.c[a] - S1.s / 2 - 20 && to(S0, a, B0.hi[a]) < S1.c[a] + S1.s / 2 + 20,
          ));
      if (holds) {
        S0 = S1;
        B0 = B1;
      }
    }
    const { lo, hi } = B0,
      ln = S0.n,
      c0 = S0.s / ln;
    if (hi[0] < 0) {
      lo[0] = lo[1] = 0;
      hi[0] = hi[1] = 8;
    }
    let maxIn = 0;
    for (let k = 0; k < ln * ln; k++) maxIn = Math.min(maxIn, S0.L.lavaDist[k]);
    const spanM = Math.max(hi[0] - lo[0], hi[1] - lo[1]) * c0 + 96;
    const step = Math.max(c0, spanM / 1536),
      cell = step,
      cn = Math.ceil(spanM / cell / 8) * 8,
      cs = cn * cell;
    const lc = [0, 1].map((a) => S0.c[a] + (((lo[a] + hi[a]) / 2 + 0.5) / ln - 0.5) * S0.s);
    const d0 = new Float32Array(cn * cn * 4),
      VX = new Float32Array(cn * cn),
      VZ = new Float32Array(cn * cn);
    const src0 = (k) =>
      S0.L[k]?.length === ln * ln
        ? (a, b) => S0.L[k][b * ln + a]
        : L[k]
          ? (a, b, x, z) =>
              L[k][
                Math.min(n - 1, Math.max(0, ((z / ext + 0.5) * n) | 0)) * n +
                  Math.min(n - 1, Math.max(0, ((x / ext + 0.5) * n) | 0))
              ]
          : () => 0;
    const [gD, gO, gS, gH, gX, gZ] = ['lavaDist', 'open', 'flowS', 'shear', 'flowX', 'flowZ'].map(src0);
    for (let j = 0; j < cn; j++)
      for (let i = 0; i < cn; i++) {
        const u = (i + 0.5) * cell - cs / 2 + lc[0],
          v = (j + 0.5) * cell - cs / 2 + lc[1];
        const a = Math.floor((u - S0.c[0]) / c0 + ln / 2),
          b = Math.floor((v - S0.c[1]) / c0 + ln / 2),
          q = j * cn + i,
          o = q * 4;
        if (a < 0 || b < 0 || a >= ln || b >= ln) {
          d0[o] = 400;
          continue;
        }
        const dd = gD(a, b, u, v);
        d0[o] = Math.max(-64, Math.min(400, dd));
        d0[o + 1] = gO(a, b, u, v);
        d0[o + 2] = gS(a, b, u, v);
        d0[o + 3] = gH(a, b, u, v);
        if (dd < 60) {
          const vx = gX(a, b, u, v),
            vz = gZ(a, b, u, v),
            s = velScale(vx, vz);
          VX[q] = vx * s;
          VZ[q] = vz * s;
        }
      }
    for (let it = 0; it < 3; it++)
      for (let k = cn; k < cn * cn - cn; k++)
        if (d0[4 * k + 1] === 0 && d0[4 * k] < 40)
          for (const o of [1, -1, cn, -cn])
            if (d0[4 * (k + o) + 1] > 0) {
              d0[4 * k + 1] = d0[4 * (k + o) + 1];
              if (!d0[4 * k + 2]) d0[4 * k + 2] = d0[4 * (k + o) + 2];
              break;
            }
    const its = cell < 4 ? 4 : 2;
    const sm = (A) => {
      for (let it = 0; it < its; it++) {
        const t = A.slice();
        for (let k = cn; k < cn * cn - cn; k++)
          if (d0[4 * k] < 40) A[k] = 0.4 * t[k] + 0.15 * (t[k - 1] + t[k + 1] + t[k - cn] + t[k + cn]);
      }
      return A;
    };
    sm(VX);
    sm(VZ);
    const d1 = new Float32Array(cn * cn * 4);
    let osum = 0,
      ocnt = 0;
    for (let k = 0; k < cn * cn; k++)
      if (d0[4 * k] < 0) {
        osum += d0[4 * k + 1];
        ocnt++;
      }
    const gam = 1 + Math.min(0.9, Math.max(0, osum / Math.max(ocnt, 1) - 0.35) * 3);
    for (let k = 0; k < cn * cn; k++) {
      const o = 4 * k,
        sh = Math.min(1, d0[o + 3]);
      d0[o + 1] = Math.min(
        1,
        (gam > 1 ? Math.pow(Math.min(Math.max(d0[o + 1], 0), 1), gam) * (0.7 + 0.4 * sh) : d0[o + 1]) + 0.1 * sh,
      );
      d1[o] = VX[k];
      d1[o + 1] = VZ[k];
      d1[o + 2] = d0[o + 2];
      d1[o + 3] = d0[o + 1];
    }
    const dist = new Float32Array(cn * cn);
    for (let k = 0; k < cn * cn; k++) dist[k] = d0[4 * k];
    const fmCore = flowMapCore({ n: cn, cell, dist, vx: VX, vz: VZ });
    const brCore = lanesCore(fmCore.n, fmCore.f, cn, cell, d0, fmCore.idx, braidOpt || {});
    const fl = brCore.ok ? flowLayer({ n: fmCore.n, win: { cn, cell, d0, f: fmCore.f } }) : null;
    return { lc, cs, cn, cell, maxIn, d0, d1, fmCore, brCore, fl };
  },
  async solveGas(G, cams) {
    if (!WSTATE) throw new Error('no WSTATE');
    const { solveGas } = await import('../../light/gasfield.js');
    return solveGas(WSTATE, null, { ...G, _cams: cams });
  },
  async vegHabitat(cfg) {
    if (!WSTATE) throw new Error('no WSTATE');
    const { buildHabitatGrid } = await import('../../vegetation/place.js');
    WSTATE._vegHab = buildHabitatGrid(WSTATE, cfg);
    return true;
  },
  async vegPlaceAndReplant(viewsRaw, modelsBase, extraModels, crMap, crBase, crMs, cfg, perch) {
    if (!WSTATE) throw new Error('no WSTATE');
    const [{ place }, VD] = await Promise.all([
      import('../../vegetation/place.js'),
      import('../../vegetation/detail.js'),
    ]);
    const t0 = performance.now();
    const views = viewsRaw.map((v) => {
      const { e, f, r, u, tx, ty } = v;
      return {
        ...v,
        proj: (p) => {
          const dx = p[0] - e[0],
            dy = p[1] - e[1],
            dz = p[2] - e[2],
            z = dx * f[0] + dy * f[1] + dz * f[2];
          return [(dx * r[0] + dy * r[1] + dz * r[2]) / (z * tx), (dx * u[0] + dy * u[1] + dz * u[2]) / (z * ty), z];
        },
      };
    });
    const P = place(WSTATE, null, null, modelsBase, {
      ...cfg,
      _views: views,
      _preGrid: WSTATE._vegHab || null,
      _perch: perch,
    });
    const placeMs = performance.now() - t0;
    const trees = P.trees,
      N = trees.length;
    if (!N) return { N: 0, placeMs };
    const modelsAll = modelsBase.concat(extraModels || []);
    const VD_P = VD.replant(WSTATE, P, modelsAll, { map: crMap, base: crBase, ms: crMs }, cfg, null);
    const ID = new Float32Array(N * 16);
    const nearPerch = [];
    for (let i = 0; i < N; i++) {
      const t = trees[i],
        a = (t.turn * Math.PI) / 2 + t.jit,
        o = i * 16;
      ID[o] = t.x;
      ID[o + 1] = t.y;
      ID[o + 2] = t.z;
      ID[o + 3] = t.h;
      ID[o + 4] = Math.cos(a);
      ID[o + 5] = Math.sin(a);
      ID[o + 6] = t.w;
      ID[o + 7] = t.m;
      ID[o + 8] = t.turn;
      ID[o + 9] = t.tint;
      ID[o + 10] = t.shade;
      ID[o + 11] = t.crowd;
      ID[o + 12] = t.lean[0];
      ID[o + 13] = t.lean[1];
      ID[o + 14] = t.dry;
      ID[o + 15] = 0;
      if (Math.abs(t.x - perch[0]) < 60 && Math.abs(t.z - perch[2]) < 60)
        nearPerch.push({ x: t.x, y: t.y, z: t.z, h: t.h, r: t.r, kind: t.kind });
    }
    const VDI = new Float32Array(ID);
    const dt = VD_P.trees,
      dl = VD_P.live;
    for (let i = 0; i < dt.length; i++) {
      if (!dl[i]) continue;
      const t = dt[i],
        o = i * 16;
      VDI[o] = t.x;
      VDI[o + 1] = t.y;
      VDI[o + 2] = t.z;
      VDI[o + 3] = t.h;
      VDI[o + 6] = t.w;
      VDI[o + 7] = t.m;
      VDI[o + 9] = VD.pack(t.tint, t.val, t.hue, t.lit);
      VDI[o + 10] = t.shade;
      VDI[o + 11] = t.crowd;
      VDI[o + 12] = t.lx;
      VDI[o + 13] = t.lz;
      VDI[o + 14] = t.dry;
      if (!Number.isFinite(t.h + t.w + t.y + t.shade + t.crowd + VDI[o + 9]))
        throw new Error('forest detail: bad tree ' + i);
    }
    WSTATE._vegHab = null;
    return { N, ID, VDI, nearPerch, grovesLen: P.groves.length, placeMs, vdStats: VD_P.stats };
  },
  async cuesFlocks(sampled, simOpt) {
    const { simulateFlocks } = await import('../../cues/birds/murmur.js');
    return simulateFlocks(sampled, simOpt);
  },
  async physGroundRims(I_plain, bedPlain, tailPlain, scrapes, washes, seed, reliefVal, impactVal) {
    const [{ table }, { heightfield }, { windField }, { simulateGround }, { shapeRims }] = await Promise.all([
      import('../../physics/solver/common.js'),
      import('../../physics/solver/collide.js'),
      import('../../physics/solver/wind.js'),
      import('../../physics/sim/ground.js'),
      import('../../physics/sim/rims.js'),
    ]);
    const rebuildTbl = (t) => {
      if (!t) return null;
      const o = table(t.n, t.hz, t.t0, t.stride);
      o.d.set(t.d);
      return o;
    };
    const I = {
      ...I_plain,
      pads: I_plain.pads.map((p) => ({ ...p, track: rebuildTbl(p.track) })),
      tail: I_plain.tail ? { radii: I_plain.tail.radii, joints: rebuildTbl(I_plain.tail.joints) } : null,
    };
    const tail = tailPlain
      ? { radii: tailPlain.radii, joints: rebuildTbl(tailPlain.joints), press: rebuildTbl(tailPlain.press) }
      : null;
    const wf = windField({ dir: [0.8, 0.6], speed: 5 });
    for (const w of washes) wf.washes.push(w);
    const tmp = [0, 0, 0, 0];
    const t0 = performance.now();
    const gr = simulateGround(I, {
      center: bedPlain.center,
      size: bedPlain.size,
      n: bedPlain.n,
      height: bedPlain.height,
      depth: bedPlain.depth,
      tail,
      friction: 0.72,
      maxKeys: 24,
      seed,
      relief: reliefVal,
      impact: impactVal,
      wings: scrapes,
      rawPadRec: true,
      wash: (x, y, z, t, out) => {
        wf.wash(x, y, z, t, tmp);
        out[0] = tmp[0];
        out[1] = tmp[1];
        out[2] = tmp[2];
        return out;
      },
    });
    const groundMs = performance.now() - t0;
    const K = Math.min(24, gr.times.length, gr.keys.length);
    const times = Float32Array.from(gr.times).slice(0, K),
      keys = gr.keys.slice(0, K);
    if (reliefVal !== 1) {
      for (const k of keys)
        for (let i = 0; i < k.length; i += 4) {
          k[i + 1] = Math.min(1, k[i + 1] * reliefVal);
          k[i + 2] = Math.min(1, k[i + 2] * reliefVal);
          k[i + 3] = Math.min(1, k[i + 3] * (2 * reliefVal - 1));
        }
    }
    let rimsMs = 0;
    if (impactVal > 1.05) {
      const t1 = performance.now();
      const D = heightfield({ center: bedPlain.center, size: bedPlain.size, n: bedPlain.n, height: bedPlain.depth });
      const bedObj = { ...bedPlain, cover: (x, z) => (D.inside(x, z) ? D.at(x, z) : 0) };
      shapeRims(I, bedObj, { times, keys }, seed);
      rimsMs = performance.now() - t1;
    }
    const toHalfArr = (src) => {
      const dst = new Uint16Array(src.length),
        u = new Uint32Array(src.buffer, src.byteOffset, src.length);
      for (let i = 0; i < src.length; i++) {
        const x = u[i],
          s = (x >>> 16) & 0x8000,
          e = ((x >>> 23) & 255) - 112;
        dst[i] =
          e <= 0
            ? s | (e < -10 ? 0 : (((x & 0x7fffff) | 0x800000) >> (14 - e)) & 0x3ff)
            : e === 143
              ? 0
              : e > 30
                ? s | 0x7bff
                : s | ((e << 10) + ((x & 0x7fffff) >> 13));
      }
      return dst;
    };
    const n2 = bedPlain.n * bedPlain.n,
      halfBed = new Uint16Array(n2 * 4),
      du = new Uint32Array(bedPlain.depth.buffer, bedPlain.depth.byteOffset, n2);
    for (let i = 0; i < n2; i++) {
      const x = du[i],
        s = (x >>> 16) & 0x8000,
        e = ((x >>> 23) & 255) - 112;
      halfBed[i * 4] =
        e <= 0
          ? s | (e < -10 ? 0 : (((x & 0x7fffff) | 0x800000) >> (14 - e)) & 0x3ff)
          : e === 143
            ? 0
            : e > 30
              ? s | 0x7bff
              : s | ((e << 10) + ((x & 0x7fffff) >> 13));
    }
    const halfKeys = keys.map(toHalfArr);
    return { times, keys, halfKeys, halfBed, padRec: gr.padRec, events: gr.events, groundMs, rimsMs };
  },
  async nearAndLodTrees(treesIn, viewsE, heatAs, hgPatch, shotViews, tdCfg) {
    const [
      { gridOf },
      { treeSet },
      { detailTree, release },
      { rng: tdRng },
      SH,
      D,
      { buildTree, IS },
      { CS },
      { barkSampler, WS },
      { fingerprint, unpackCut },
      { treeFp, treeInView, hold },
      { K },
    ] = await Promise.all([
      import('../../world/data.js'),
      import('../../neartrees/treemesh.js'),
      import('../../treedetail/grow.js'),
      import('../../treedetail/tex.js'),
      import('../../neartrees/shaders.js'),
      import('../../treedetail/shade.js'),
      import('../../lod/trees/build.js'),
      import('../../lod/trees/steady.js'),
      import('../../lod/trees/wood.js'),
      import('../../lod/trees/cut.js'),
      import('../../lod/trees/select.js'),
      import('../../lod/trees/kit.js'),
    ]);
    const { cfg, sun, wind, cutUrl, barkMips, cheap, lodOpt, cached } = tdCfg;
    const gN = gridOf(hgPatch.gN.data, hgPatch.gN.n, hgPatch.gN.cx, hgPatch.gN.cz, hgPatch.gN.size);
    const occ = hgPatch.top
      ? gridOf(hgPatch.top.data, hgPatch.top.n, hgPatch.top.cx, hgPatch.top.cz, hgPatch.top.size)
      : null;
    const gB = gridOf(hgPatch.gB.data, hgPatch.gB.n, hgPatch.gB.cx, hgPatch.gB.cz, hgPatch.gB.size);
    const bx0 = gB.cx,
      bz0 = gB.cz,
      BS = gB.size;
    const Hg = (x, z) => {
      const t = gN.at(x, z);
      if (occ) {
        if (Math.abs(x - bx0) < BS / 2 - 0.2 && Math.abs(z - bz0) < BS / 2 - 0.2) return Math.max(t, gB.at(x, z));
        if (gN.w(x, z) > 0) return t + occ.at(x, z);
      }
      return t;
    };
    const ntT0 = performance.now();
    const trees = treesIn.map((t) => ({ ...t }));
    const set = treeSet();
    function ntRng(seed) {
      let s = (seed * 2654435761) >>> 0 || 1;
      return () => {
        s ^= s << 13;
        s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5;
        s >>>= 0;
        return s / 4294967296;
      };
    }
    const R = ntRng(77),
      items = [],
      decals = [],
      geo = [],
      idx = [],
      cv = [],
      groups = [];
    const both = (a) => {
      const e = idx.length;
      for (let k = a; k < e; k += 3) idx.push(idx[k], idx[k + 2], idx[k + 1]);
    };
    let nv = 0;
    const vert = (x, y, z, i, nx, ny, nz, a, b, c, d, rx = 0, rz = 0) => {
      geo.push(x, y, z, i, nx, ny, nz, 0, a, b, c, d, rx, rz, 0, 0);
      return nv++;
    };
    const put = (it, M, lod = 0) => {
      const i = items.length;
      items.push(it);
      const L = M.levels[lod],
        p = L.positions,
        n = L.normals,
        A = L.attrs,
        c = Math.cos(it.yaw),
        s = Math.sin(it.yaw),
        w = it.h * it.wid,
        base = nv;
      for (let v = 0, k = p.length / 3; v < k; v++) {
        const x = p[v * 3],
          y = p[v * 3 + 1],
          z = p[v * 3 + 2],
          ax = M.axis[Math.max(0, Math.min(10, Math.round(y * 10)))];
        let X = (c * x - s * z) * w,
          Y = y * it.h,
          Z = (s * x + c * z) * w;
        const rx = x - ax[0],
          rz = z - ax[1];
        if (it.grip && y < 0.07) {
          const q = Math.min(1, Math.hypot(x, z) / 0.07) * Math.min(1, (0.07 - y) / 0.06);
          Y += Math.max(-1.2, Math.min(1.2, Hg(it.x + X, it.z + Z) - it.y - 0.1)) * q;
        }
        const a = n[v * 3] / it.wid,
          b = n[v * 3 + 2] / it.wid;
        vert(
          X,
          Y,
          Z,
          i,
          c * a - s * b,
          n[v * 3 + 1],
          s * a + c * b,
          A[v * 4],
          A[v * 4 + 1],
          A[v * 4 + 2],
          A[v * 4 + 3],
          (c * rx - s * rz) * it.wid,
          (s * rx + c * rz) * it.wid,
        );
      }
      for (let k = 0; k < L.indices.length; k++) idx.push(base + L.indices[k]);
      if (it.grip) {
        const S = M.levels[1];
        for (let k = 0; k < S.indices.length; k++) {
          const v = S.indices[k] * 3,
            x = S.positions[v],
            z = S.positions[v + 2];
          cv.push(it.x + (c * x - s * z) * w, it.y + S.positions[v + 1] * it.h, it.z + (s * x + c * z) * w, 1);
        }
      }
      return i;
    };
    for (const t of trees) {
      const M = set[t.sp],
        e = 0.6,
        g0 = idx.length;
      t.y =
        Math.min(Hg(t.x, t.z), (Hg(t.x + e, t.z) + Hg(t.x - e, t.z) + Hg(t.x, t.z + e) + Hg(t.x, t.z - e)) / 4) - 0.1;
      const dead = M.kind === 'snag',
        burnt = !!t.burnt;
      t.kind = M.kind;
      t.r = M.radius * t.h * t.wid * 0.8;
      put(
        {
          x: t.x,
          y: t.y,
          z: t.z,
          h: t.h,
          yaw: t.yaw,
          wid: t.wid,
          tint: t.tint,
          R: M.radius * t.wid * 0.8,
          flex: dead ? 0.25 : t.flex,
          kind: dead ? 1 : 0,
          tone: t.tint,
          scorch: burnt && !dead ? 0.9 : dead ? 0.3 : 0.08,
          arm: cfg.arm,
          grip: true,
        },
        M,
      );
      t.slot = items.length - 1;
      t.cut = idx.length - g0;
      const tr = M.trunk * t.h * t.wid,
        sx = (Hg(t.x + 2, t.z) - Hg(t.x - 2, t.z)) / 4,
        sz = (Hg(t.x, t.z + 2) - Hg(t.x, t.z - 2)) / 4;
      decals.push(t.x, t.y + 0.1, t.z, Math.max(2.4, Math.min(3.8, t.r * 1.6)), sx, sz, tr, dead ? 0.4 : 1);
      const gi = items.length;
      items.push({ x: t.x, y: t.y, z: t.z, h: 1, tint: R(), R: 1, flex: 0, kind: 3, tone: 0.5, scorch: 0, arm: 0 });
      const NA = 14,
        NR = 4,
        mr = 1.1 + t.h * 0.08,
        ph = R() * 6,
        b0 = nv,
        o0 = idx.length;
      for (let j = 0; j <= NR; j++)
        for (let k = 0; k < NA; k++) {
          const a = (k / NA) * 6.2832,
            u = j / NR,
            rr =
              (tr * 0.7 + (mr - tr * 0.7) * u) *
              (1 + u * (0.25 * Math.sin(a * 3 + ph) + 0.15 * Math.sin(a * 5 + ph * 2)));
          const X = Math.cos(a) * rr,
            Z = Math.sin(a) * rr,
            lift = 0.32 * (1 - u) * (1 - u) - 0.12 * u * u;
          const Y = Math.max(-1, Math.min(1, Hg(t.x + X, t.z + Z) - t.y)) + lift;
          vert(
            X,
            Y,
            Z,
            gi,
            Math.cos(a) * 0.5 * (1 - u * 0.5) - sx,
            1,
            Math.sin(a) * 0.5 * (1 - u * 0.5) - sz,
            0.25 + 0.6 * u,
            2,
            dead ? 0.3 : 1,
            0,
          );
        }
      for (let j = 0; j < NR; j++)
        for (let k = 0; k < NA; k++) {
          const a = b0 + j * NA + k,
            b = b0 + j * NA + ((k + 1) % NA);
          idx.push(a, b, a + NA, b, b + NA, a + NA);
        }
      for (let k = 0; k < 14; k++) {
        const a = R() * 6.283,
          d = 0.5 + R() * 2.2,
          X = Math.cos(a) * d,
          Z = Math.sin(a) * d,
          bb = R() * 6.283,
          l = 0.3 + R() * 0.7,
          w = 0.025 + R() * 0.03;
        const dx = Math.cos(bb) * l,
          dz = Math.sin(bb) * l,
          y1 = Hg(t.x + X, t.z + Z) - t.y + 0.08,
          y2 = Hg(t.x + X + dx, t.z + Z + dz) - t.y + 0.08,
          ox = (-dz / l) * w,
          oz = (dx / l) * w;
        const q0 = vert(X + ox, y1, Z + oz, gi, ox / w, 0.3, oz / w, 0.6, 0, 0.5, 0.5),
          q1 = vert(X - ox, y1, Z - oz, gi, -ox / w, 0.3, -oz / w, 0.6, 0, 0.5, 0.5),
          q2 = vert(X, y1 + w * 1.5, Z, gi, 0, 1, 0, 0.8, 0, 0.5, 0.5),
          q3 = vert(X + dx, y2, Z + dz, gi, 0, 1, 0, 0.7, 0, 0.5, 0.5);
        idx.push(q0, q2, q3, q2, q1, q3, q1, q0, q3);
      }
      both(o0);
      const close = () =>
        groups.push({
          x: t.x,
          y: t.y + t.h * 0.5,
          z: t.z,
          r: Math.max(t.h * 0.8, 9),
          h: t.h,
          a: g0,
          n: idx.length - g0,
          d: 0,
          px: 0,
          a0: g0,
          n0: idx.length - g0,
          cut: t.cut,
        });
      if (burnt) {
        close();
        continue;
      }
      for (let k = 0; k < (dead ? 3 : cfg.grass); k++) {
        const a = R() * 6.283,
          d = 0.7 + R() * 2.6,
          x = t.x + Math.cos(a) * d,
          z = t.z + Math.sin(a) * d,
          h = 0.25 + R() * 0.3,
          i = items.length;
        items.push({
          x,
          y: Hg(x, z) - 0.05,
          z,
          h,
          tint: R(),
          R: 1,
          flex: 1.0,
          kind: 4,
          tone: 0.5,
          scorch: 0,
          arm: 0.3,
        });
        for (let q = 0; q < 22; q++) {
          const aa = R() * 6.283,
            o = 0.5 + R() * 1.0,
            l = h * (0.5 + 0.6 * R()),
            c = Math.cos(aa),
            s = Math.sin(aa),
            w = 0.025,
            r0 = R() * 0.15 * h * 2,
            tn = R();
          const v0 = vert(c * r0 - s * w, 0, s * r0 + c * w, i, c, 1, s, 0.4, 3, tn, 0),
            v1 = vert(c * r0 + s * w, 0, s * r0 - c * w, i, c, 1, s, 0.4, 3, tn, 0),
            v2 = vert(c * (r0 + o * l), l, s * (r0 + o * l), i, c, 1, s, 1, 3, tn, 1);
          idx.push(v0, v1, v2, v0, v2, v1);
        }
      }
      if (!dead)
        for (let k = 0; k < cfg.scrubN; k++) {
          const a = R() * 6.283,
            d = 1.2 + R() * 2.8,
            x = t.x + Math.cos(a) * d,
            z = t.z + Math.sin(a) * d;
          put(
            {
              x,
              y: Hg(x, z) - 0.08,
              z,
              h: 0.4 + R() * 0.45,
              yaw: R() * 6.283,
              wid: 1,
              tint: R(),
              R: 1,
              flex: 0.8,
              kind: 2,
              tone: R(),
              scorch: 0.1,
              arm: 0.3,
            },
            set[6 + (k % 2)],
            1,
          );
        }
      close();
    }
    const geoF = Float32Array.from(geo),
      idxU = Uint32Array.from(idx),
      decF = Float32Array.from(decals),
      cvF = Float32Array.from(cv);
    let ntCL = new Float32Array(8);
    if (cached) {
      const cell = cfg.cell || 0.8,
        map = new Map(),
        acc = [],
        id = new Int32Array(nv).fill(-1);
      for (let k = 0; k < idxU.length; k += 3) {
        const a = idxU[k] * 16,
          b = idxU[k + 1] * 16,
          c = idxU[k + 2] * 16;
        const x = (geoF[a] + geoF[b] + geoF[c]) / 3,
          y = (geoF[a + 1] + geoF[b + 1] + geoF[c + 1]) / 3,
          z = (geoF[a + 2] + geoF[b + 2] + geoF[c + 2]) / 3;
        let nx = geoF[a + 4] + geoF[b + 4] + geoF[c + 4],
          ny = geoF[a + 5] + geoF[b + 5] + geoF[c + 5],
          nz = geoF[a + 6] + geoF[b + 6] + geoF[c + 6];
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const leaf = geoF[a + 9],
          wrap = leaf === 1 ? 0.6 : leaf === 3 ? 0.3 : 0;
        const bin = (Math.floor((Math.atan2(nz, nx) / 6.2832 + 1) * 6) % 6) + 6 * (ny > 0.6 ? 2 : ny < -0.3 ? 0 : 1);
        const key =
          ((((geoF[a + 3] * 64 + Math.floor(x / cell) + 32) * 64 + Math.floor(y / cell) + 8) * 64 +
            Math.floor(z / cell) +
            32) *
            32 +
            bin) *
            4 +
          leaf;
        let q = map.get(key);
        if (q === undefined) {
          q = acc.length / 9;
          map.set(key, q);
          acc.push(0, 0, 0, geoF[a + 3], 0, 0, 0, wrap, 0);
        }
        const o = q * 9;
        acc[o] += x;
        acc[o + 1] += y;
        acc[o + 2] += z;
        acc[o + 4] += nx;
        acc[o + 5] += ny;
        acc[o + 6] += nz;
        acc[o + 8]++;
        for (let j = 0; j < 3; j++) if (id[idxU[k + j]] < 0) id[idxU[k + j]] = q;
      }
      const nc = acc.length / 9;
      ntCL = new Float32Array(nc * 8);
      for (let q = 0; q < nc; q++) {
        const o = q * 9,
          w = acc[o + 8],
          l = Math.hypot(acc[o + 4], acc[o + 5], acc[o + 6]) || 1;
        ntCL.set(
          [
            acc[o] / w,
            acc[o + 1] / w,
            acc[o + 2] / w,
            acc[o + 3],
            acc[o + 4] / l,
            acc[o + 5] / l,
            acc[o + 6] / l,
            acc[o + 7],
          ],
          q * 8,
        );
      }
      for (let v = 0; v < nv; v++) geoF[v * 16 + 7] = Math.max(0, id[v]);
    }
    const ntMs = performance.now() - ntT0;
    const tdT0 = performance.now();
    const sunA = Math.atan2(sun[2], sun[0]),
      windA = Math.atan2(wind[1], wind[0]);
    let cx = 0,
      cz = 0;
    for (const e of viewsE) {
      cx += e[0];
      cz += e[2];
    }
    const nvw = viewsE.length;
    const tdR = tdRng(4242),
      recs = [];
    const meshes = trees.map((t, k) => {
      const crowd = [];
      let ox = 0,
        oz = 0;
      for (const o of trees) {
        if (o === t) continue;
        const dx = o.x - t.x,
          dz = o.z - t.z,
          d = Math.hypot(dx, dz);
        if (d < 8 && d > 0.1) {
          const w = Math.min(1, (8 - d) / 5);
          crowd.push([dx / d, dz / d, w, (o.y + o.h - t.y) / t.h]);
          ox -= (dx / d) * w;
          oz -= (dz / d) * w;
        }
      }
      ox += Math.cos(sunA) * 0.5 + Math.cos(windA) * 0.3 + tdR.s(0.5);
      oz += Math.sin(sunA) * 0.5 + Math.sin(windA) * 0.3 + tdR.s(0.5);
      const heatA = heatAs[k];
      const faceA = nvw ? Math.atan2(cz / nvw - t.z, cx / nvw - t.x) : tdR() * 6.28;
      const S = {
        h: t.h,
        sun,
        sunA,
        windA,
        openA: Math.atan2(oz, ox),
        heatA,
        faceA,
        seed: 101 + k * 37,
        cheap,
        yaw: t.yaw,
        crop: [0.7, 0.2, 0, 1.6, 0.6, 0, 0.9, 0.3][k % 8] * (t.burnt ? 0.3 : 1),
        gap: !t.burnt && k % 3 !== 2,
        flag: !t.burnt && (k === 0 || k === 3 || k === 6),
        scar: k % 4 === 1,
        crowd(a, y) {
          let c = 0;
          const dx = Math.cos(a),
            dz = Math.sin(a);
          for (const q of crowd) if (y < q[3]) c = Math.max(c, q[2] * Math.max(0, (dx * q[0] + dz * q[1] - 0.3) / 0.7));
          return c;
        },
        rec: {},
      };
      const M = detailTree(t.sp, S);
      recs.push({ sp: t.sp, S, M, rec: S.rec });
      return M;
    });
    release();
    const tdGrowMs = performance.now() - tdT0;
    const VS = 24;
    let tnv = 0,
      tni = 0;
    for (const M of meshes) {
      tnv += M.nv;
      tni += M.I.length;
    }
    const tdG = new Float32Array(Math.max(1, tnv) * VS),
      tdI = new Uint32Array(Math.max(3, tni)),
      tdGroups = [];
    const tcell = cheap ? 1.5 : 1.1,
      tmap = new Map(),
      tacc = [];
    let tv0 = 0,
      ti0 = 0,
      cones = 0,
      tufts = 0;
    trees.forEach((t, k) => {
      const M = meshes[k],
        w = t.h * t.wid,
        sc = 1 / Math.max(M.top, 0.9);
      cones += M.nCone;
      tufts += M.nTuft;
      for (let v = 0; v < M.nv; v++) {
        const o = (tv0 + v) * VS,
          x = M.P[v * 3],
          y = M.P[v * 3 + 1],
          z = M.P[v * 3 + 2];
        const X_ = x * w * sc,
          Z_ = z * w * sc;
        let Y_ = y * t.h * sc;
        if (y < 0.07) {
          const q = Math.min(1, Math.hypot(x, z) / 0.07) * Math.min(1, (0.07 - y) / 0.06);
          Y_ += Math.max(-1.2, Math.min(1.2, Hg(t.x + X_, t.z + Z_) - t.y - 0.1)) * q;
        }
        const nx = M.N[v * 3],
          ny = M.N[v * 3 + 1],
          nz = M.N[v * 3 + 2],
          kind = M.A[v * 4 + 1],
          leaf = kind === 1 ? 1 : 0;
        tdG[o] = X_;
        tdG[o + 1] = Y_;
        tdG[o + 2] = Z_;
        tdG[o + 3] = t.slot;
        tdG[o + 4] = nx;
        tdG[o + 5] = ny;
        tdG[o + 6] = nz;
        const bin = Math.floor((Math.atan2(nz, nx) / 6.2832 + 1) * 6) % 6;
        const key =
          ((((k * 64 + Math.floor(X_ / tcell) + 32) * 64 + Math.floor(Y_ / tcell) + 8) * 64 +
            Math.floor(Z_ / tcell) +
            32) *
            8 +
            bin) *
            2 +
          leaf;
        let q = tmap.get(key);
        if (q === undefined) {
          q = tacc.length / 9;
          tmap.set(key, q);
          tacc.push(0, 0, 0, t.slot, 0, 0, 0, leaf ? 0.6 : 0, 0);
        }
        const b = q * 9;
        tacc[b] += X_;
        tacc[b + 1] += Y_;
        tacc[b + 2] += Z_;
        tacc[b + 4] += nx;
        tacc[b + 5] += ny;
        tacc[b + 6] += nz;
        tacc[b + 8]++;
        tdG[o + 7] = q;
        for (let j = 0; j < 4; j++) {
          tdG[o + 8 + j] = M.A[v * 4 + j];
          tdG[o + 12 + j] = M.X[v * 4 + j];
          tdG[o + 16 + j] = M.Y[v * 4 + j];
        }
        if (leaf) {
          tdG[o + 16] *= w * sc;
          tdG[o + 17] *= t.h * sc;
          tdG[o + 18] *= w * sc;
        }
        const ax = M.axis[Math.max(0, Math.min(10, Math.round(y * 10)))];
        tdG[o + 20] = (x - ax[0]) * t.wid;
        tdG[o + 21] = (z - ax[1]) * t.wid;
      }
      for (let j = 0; j < M.I.length; j++) tdI[ti0 + j] = tv0 + M.I[j];
      tdGroups.push({
        x: t.x,
        y: t.y + t.h / 2,
        z: t.z,
        r: t.h * 0.8,
        h: t.h,
        a: ti0,
        n: M.I.length,
        nf: M.far,
        ns: M.shared,
        d: 0,
        px: 0,
      });
      tv0 += M.nv;
      ti0 += M.I.length;
    });
    const tdNC = tacc.length / 9,
      tdCL = new Float32Array(Math.max(1, tdNC) * 8);
    for (let q = 0; q < tdNC; q++) {
      const o = q * 9,
        w = tacc[o + 8],
        l = Math.hypot(tacc[o + 4], tacc[o + 5], tacc[o + 6]) || 1;
      tdCL.set(
        [
          tacc[o] / w,
          tacc[o + 1] / w,
          tacc[o + 2] / w,
          tacc[o + 3],
          tacc[o + 4] / l,
          tacc[o + 5] / l,
          tacc[o + 6] / l,
          tacc[o + 7],
        ],
        q * 8,
      );
    }
    let lodOut = null;
    if (!cheap && cutUrl && lodOpt) {
      const lT0 = performance.now();
      let cut = null;
      try {
        const cutBuf = await loadAsset(cutUrl);
        if (cutBuf) {
          const fp = fingerprint(null, cfg, { trees }, { inner: { I: tdI, G: tdG } });
          cut = unpackCut(cutBuf, fp, tdI);
        }
      } catch {
        cut = null;
      }
      const lTc = performance.now();
      if (cut) {
        const objs = trees.map((t, k) => {
          const M = recs[k].M,
            R_ = (M.radius * t.h * t.wid) / Math.max(M.top, 0.9) + 1.3;
          return {
            c: [t.x, t.y + t.h / 2, t.z],
            r: t.h * 0.8,
            near: Math.min(t.r || 2, 2.5),
            cr: R_,
            col: [0.15, 0.4, 0.65, 0.9].map((u) => [t.x, t.y + t.h * u, t.z]),
          };
        });
        let sched = null;
        if (shotViews) {
          sched = shotViews.map((sv) => {
            const raw = objs.map((o) => sv.V.map((v) => treeFp(v, o)));
            const seen = objs.map((o) => sv.V.map((v) => treeInView(v, o)));
            return { start: sv.start, end: sv.end, n: sv.n, V: sv.V, raw, seen, tab: raw.map((a) => hold(a)) };
          });
        }
        const best = objs.map((_, k) => {
          let m = 1e9;
          if (sched)
            for (const s of sched) for (let i = 0; i < s.n; i++) if (s.seen[k][i]) m = Math.min(m, s.raw[k][i]);
          return m;
        });
        const env = { sun, CL: tdCL, cfg, bark: barkSampler(barkMips), ground: Hg };
        const bo = { ...(lodOpt.build || {}) };
        if (lodOpt.shadow === false) bo.shadow = false;
        if (lodOpt.bark === false) bo.relief = 0;
        const built = recs.map((R_, k) => {
          const Q = tdGroups[k],
            v0_ = tdI[Q.a] - R_.M.I[0];
          const o = sched && best[k] > 0.06 && !bo.levels ? { ...bo, levels: [2, 3, 4] } : bo;
          return buildTree(
            R_,
            trees[k],
            { ...env, kept: (i) => cut[Q.a + i + 1] !== cut[Q.a + i], probeOf: (v) => tdG[(v0_ + v) * 24 + 7] },
            o,
          );
        });
        const lT1 = performance.now();
        let nT = 0,
          nV = 0,
          nI = 0,
          src = 0;
        const lodGroups = [];
        built.forEach((B, k) => {
          const t = trees[k];
          Object.assign(B, objs[k], { t0: nT, g0: lodGroups.length, k });
          for (const G of B.groups)
            lodGroups.push({
              c: [t.x + G.c[0], t.y + G.c[1], t.z + G.c[2]],
              r: G.r,
              t0: nT + G.t0,
              n: G.n,
              tab: G.tab,
            });
          B.gf = lodGroups.length;
          lodGroups.push({ c: B.c, r: B.r, t0: nT + B.n, n: B.nf });
          nT += B.n + B.nf;
          src += B.n * K;
          for (const w of B.wood)
            if (w) {
              nV += w.V.length / WS;
              nI += w.I.length;
            }
          src += B.wood.find(Boolean).I.length / 3;
        });
        const IN = new Float32Array(Math.max(1, nT) * IS),
          CR = new Float32Array(Math.max(1, nT) * CS),
          WV = new Float32Array(Math.max(1, nV) * WS),
          WI = new Uint32Array(Math.max(3, nI));
        let v0_ = 0,
          i0_ = 0;
        const treeMeta = built.map((B) => {
          for (let i = 0; i < B.n + B.nf; i++) B.I[i * IS + 25] += B.g0;
          IN.set(B.I, B.t0 * IS);
          CR.set(B.CR, B.t0 * CS);
          const lv = B.wood.map((w) => {
            if (!w) return null;
            WV.set(w.V, v0_ * WS);
            for (let j = 0; j < w.I.length; j++) WI[i0_ + j] = w.I[j] + v0_;
            const r = { a: i0_, n: w.I.length };
            v0_ += w.V.length / WS;
            i0_ += w.I.length;
            return r;
          });
          for (let l = lv.length - 2; l >= 0; l--) if (!lv[l]) lv[l] = lv[l + 1];
          for (let l = 1; l < lv.length; l++) if (!lv[l]) lv[l] = lv[l - 1];
          return {
            k: B.k,
            t0: B.t0,
            g0: B.g0,
            gf: B.gf,
            n: B.n,
            nf: B.nf,
            lv,
            werr: B.werr,
            radius: B.radius,
            c: B.c,
            r: B.r,
            near: B.near,
            cr: B.cr,
            col: B.col,
          };
        });
        lodOut = {
          IN,
          CR,
          WV,
          WI,
          groups: lodGroups,
          treeMeta,
          nT,
          src,
          sched,
          best,
          stored: true,
          cutMs: Math.round(lTc - lT0),
          buildMs: Math.round(lT1 - lTc),
        };
      }
    }
    return {
      trees,
      nt: { items, decals: decF, geo: geoF, I: idxU, cv: cvF, groups, CL: ntCL, nv, ms: ntMs },
      td: { G: tdG, I: tdI, groups: tdGroups, CL: tdCL, cones, tufts, growMs: Math.round(tdGrowMs), cheap },
      lod: lodOut,
    };
  },
};

self.onmessage = async ({ data }) => {
  try {
    const fn = HANDLERS[data.fn];
    if (!fn) throw new Error('unknown world worker job: ' + data.fn);
    const move = new Set();
    if (data.raw) holdAsset(data.args[0], data.raw);
    const out = pack(await fn(...unpack(data.args)), move);
    self.postMessage({ id: data.id, out }, [...move]);
  } catch (e) {
    self.postMessage({ id: data.id, err: String(e?.message || e) });
  }
};
