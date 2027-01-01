import { T, groomIn } from './tap.js';
import { blank, structOf } from './final.js';
import { fur, attachFur, furShape, ONE } from './fur.js';
import { SK, kernelOf, leaves } from './skin.js';
import { makeThin, allot, strands, clusterOf, dirs26, THIN } from './thin.js';

const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const brief = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 120);

T.filled.push((c) => {
  if (c.L === 'heroHeads') {
    const hu = new Uint32Array(c.mem, 0, c.mem.byteLength >> 2),
      total = Math.floor(hu.length / 12);
    if (total < 2) return;
    const K = hu[19] - hu[7];
    if (!(K >= 2 && K <= 32)) return;
    let nc = 0;
    while (
      nc < total &&
      ((hu[12 * nc + 11] >>> 8) & 255) !== 1 &&
      (nc === 0 || hu[12 * nc + 7] === hu[12 * nc - 5] + K)
    )
      nc++;
    let nw = 0;
    while (nc + nw < total && ((hu[12 * (nc + nw) + 11] >>> 8) & 255) === 1) nw++;
    const KW = nw > 1 ? hu[12 * (nc + 1) + 7] - hu[12 * nc + 7] : 0;
    c.groom = { nc, nw, K, KW, wStart: nc };
    c.mem = c.mem.slice(0, (nc + nw) * 48);
  } else if (c.L === 'heroPts') {
    const h = T.list.findLast((q) => q.L === 'heroHeads' && q.dev === c.dev && q.seq < c.seq);
    if (h?.groom && h.mem && W.keep) h.sum = strands(h.mem, c.mem, h.groom.K, h.groom.nc);
    c.mem = null;
  }
});

export const W = {
  S: null,
  r: null,
  ctx: null,
  foxes: [],
  byOut: new Map(),
  byJob: new Map(),
  f: null,
  frame: 0,
  keep: true,
  count: () => {},
  dead: false,
};
const frameNow = () => W.r?.cur || W.f;

function rowsIn(C, type, depth = 0) {
  const t = type.replace(/\s/g, '');
  if (/^vec4(f|u|i|<[fui]32>)$/.test(t)) return 1;
  if (/^mat4x4(f|<f32>)$/.test(t)) return 4;
  if (/^mat3x3(f|<f32>)$/.test(t)) return 3;
  const a = /^array<(.+),(\w+)>$/.exec(t);
  if (a) {
    let k = /^\d+u?$/.test(a[2]) ? parseInt(a[2]) : 0;
    if (!k) {
      const c = new RegExp(`\\bconst\\s+${a[2]}\\s*(?::\\s*\\w+\\s*)?=\\s*(\\d+)`).exec(C);
      if (c) k = +c[1];
    }
    return k * rowsIn(C, a[1], depth);
  }
  if (depth > 2 || !/^\w+$/.test(t)) return 0;
  const S = structOf(C, t);
  if (!S) return 0;
  let n = 0;
  for (const q of S.members) {
    const k = rowsIn(C, q.type, depth + 1);
    if (!k) return 0;
    n += k;
  }
  return n;
}
function rowsOf(code) {
  const out = {};
  if (!code) return out;
  const C = blank(code),
    m = /var\s*<\s*uniform\s*>\s*(\w+)\s*:\s*(\w+)/g;
  for (const u of C.matchAll(m)) {
    if (u[2] === 'Frame') continue;
    const S = structOf(C, u[2]);
    if (!S || !S.members.some((q) => q.name === 'counts' || q.name === 'misc')) continue;
    let at = 0;
    for (const q of S.members) {
      const n = rowsIn(C, q.type);
      if (!n) break;
      out[q.name] = at * 4;
      at += n;
    }
    out.name = u[1];
    out.C = C;
    break;
  }
  return out;
}

const near = (c, L) => {
  let r = null;
  for (const q of T.list)
    if (q.L === L && q.dev === c.dev) {
      if (q.seq <= c.seq) r = q;
      else if (!r) return q;
    }
  return r;
};
const find = (G, L) => G.r.find((q) => q?.c?.L === L);

function tableFor(F) {
  const g = F.g,
    fits = (p) =>
      p &&
      p.nc > 0 &&
      p.K === g.K &&
      F.heads.size >= p.nc * 48 &&
      (p.nc === g.nc || Math.abs(p.nc - g.nc) < g.nc * 0.02 || (p.nc <= F.heads.size / 48 && !g.nw));
  const inst = Object.values(globalThis.__foxInst?.instances || {});
  const I =
    inst.find((i) => i?.bufs && Object.values(i.bufs).includes(F.jobs.b)) ||
    inst.find((i) => i?.id && i.id === F.jobs.who);
  if (I) {
    F.inst = I;
    F.id = I.id || F.id;
    F.hero = I.hero || null;
    F.mod = I.mod || null;
    if (I.packed && fits(I.packed)) return { P: I.packed, spec: I.spec, from: 'inst' };
  }
  const H = W.ctx.world.fox?.hero;
  for (const o of [H, ...(W.r.modules || []).filter((m) => m?.hero || m?.name === 'fox'), W.ctx.world.fox]) {
    const p = groomIn(o, 1);
    if (p && fits(p)) return { P: p, spec: o.spec || o.cu?.spec || null, from: 'host' };
  }
  for (const q of T.grooms) if (fits(q.P)) return { ...q, from: 'worker' };
  return null;
}

export function assemble(S, ctx, count) {
  W.S = S;
  W.ctx = ctx;
  W.r = ctx.renderer;
  W.count = count;
  const dev = W.r.device;
  for (const G of T.groups.values()) {
    const j = find(G, 'heroJobs'),
      o = find(G, 'heroOut');
    if (!j || !o || j.off || j.c.dev !== dev || W.byJob.has(j.b)) continue;
    const F = {
      id: j.c.who || (W.foxes.length ? 'fox' + W.foxes.length : 'hero'),
      jobs: j.c,
      out: o.c,
      heads: find(G, 'heroHeads')?.c || null,
      bones: find(G, 'heroBones')?.c || null,
      skinB: find(G, 'heroSkin')?.c || null,
      U: near(j.c, 'heroU'),
      T: null,
      fur: null,
      skin: null,
      dbg: {},
      feat: { lod: true, viewlod: true },
      segs: null,
      segVer: -1,
      cut: null,
    };
    F.g = F.heads?.groom ? { ...F.heads.groom } : null;
    if (F.g) {
      const t = tableFor(F);
      if (t) {
        F.tab = t;
        Object.assign(F.g, {
          nc: t.P.nc,
          K: t.P.K,
          KW: t.P.KW ?? F.g.KW,
          nw: t.P.nw ?? F.g.nw,
          wStart: t.P.wStart ?? t.P.nc,
        });
      }
    }
    W.foxes.push(F);
    W.byJob.set(j.b, F);
    W.byOut.set(o.b, F);
  }
  for (const c of T.list)
    if (c.L === 'heroOut' && c.dev === dev && !W.byOut.has(c.b)) {
      const h = near(c, 'heroHeads');
      const F = {
        id: c.who || (W.foxes.length ? 'fox' + W.foxes.length : 'hero'),
        jobs: null,
        out: c,
        heads: h,
        g: h?.groom ? { ...h.groom } : null,
        U: near(c, 'heroU'),
        T: null,
        fur: null,
        skin: null,
        dbg: {},
        feat: { lod: true, viewlod: true },
        segs: null,
        cut: null,
      };
      W.foxes.push(F);
      W.byOut.set(c.b, F);
    }
  const hero = ctx.world.fox?.hero,
    mod = (W.r.modules || []).find((m) => m?.hero) || (W.r.modules || []).find((m) => m?.name === 'fox');
  W.foxes.forEach((F, i) => {
    if (!F.hero && i === 0) F.hero = hero || null;
    if (!F.bones && F.skinB)
      for (const G of T.groups.values()) {
        const b = find(G, 'heroBones');
        if (b && find(G, 'heroSkin')?.c === F.skinB) {
          F.bones = b.c;
          break;
        }
      }
    if (!F.mod && i === 0) F.mod = mod || null;
    watchHero(F);
  });
  for (const B of SK.bodies) {
    const F =
      W.foxes.find(
        (F) => !F.body && F.skinB && B.lit && [...B.groups.values()].some((o) => o.G.r.some((q) => q?.c === F.skinB)),
      ) || W.foxes.find((F) => !F.body);
    if (!F) continue;
    F.body = B;
    B.fox = F;
    if (B.X) F.skin = B;
    else if (B.lost) F.skinLost = true;
  }
  return W.foxes;
}

function watchHero(F) {
  const H = F.hero;
  try {
    if (typeof H?.debugView === 'function') {
      const d = H.debugView;
      H.debugView = function (o, ...a) {
        F.dbg = o || {};
        return d.call(this, o, ...a);
      };
      F.dbgSeen = true;
    }
    const note = (k, on) => {
      if (k === 'lod' || k === 'viewlod') F.feat[k] = !!on;
    };
    if (typeof H?.setFeature === 'function') {
      const s = H.setFeature;
      H.setFeature = function (k, on, ...a) {
        note(k, on);
        return s.call(this, k, on, ...a);
      };
    }
    const M = F.mod?.features;
    if (M && typeof M === 'object')
      for (const k of ['lod', 'viewlod'])
        if (typeof M[k] === 'function') {
          const s = M[k];
          M[k] = function (on, ...a) {
            note(k, on);
            return s.call(this, on, ...a);
          };
        }
  } catch {}
}
function debugging(F) {
  if (F.dbg.mode || F.dbg.light) return true;
  const R = F.rows,
    U = F.U;
  if (F.dbgSeen || !R || !U?.ver || R.misc === undefined) return false;
  if (R.counts !== undefined && F.g && U.u[R.counts + 2] !== F.g.nc) return false;
  const mode = U.f[R.misc + 3];
  if (mode >= 1 && mode <= 16 && mode === Math.floor(mode) && U.f[R.misc + 2] > 0) return true;
  return R.light !== undefined && R.lightDebug && U.f[R.light + 3] === 1;
}

const stockLevels = (g) => {
  const Mhi = Math.max(2, Math.min(g.K, 8)),
    Mmid = Math.min(Mhi, Math.max(3, Math.min(4, g.K))),
    Mlo = Math.min(Mhi, 3),
    Mw = Math.max(2, Math.min(g.KW || 8, 12));
  return { coat: new Set([Mlo, Mmid, Mhi, Mhi <= 5 && Mhi >= 3 ? 2 * Mhi - 1 : Mhi]), Mw };
};
export function startFur(fam) {
  const S = W.S;
  if (fam.R || !S || fam.dev !== W.r.device) return fam;
  const all = Object.keys(fam.d)
    .map(Number)
    .sort((a, b) => a - b);
  const caps = {};
  for (const s of T.strips.values()) caps[s.M] = Math.max(caps[s.M] || 0, s.n);
  const top = Math.max(0, ...Object.values(caps));
  const grooms = W.foxes.map((F) => F.g).filter(Boolean);
  if (!grooms.length) for (const c of T.list) if (c.groom && c.dev === fam.dev) grooms.push(c.groom);
  const whisk = new Set(),
    only = new Set();
  for (const g of grooms)
    if (g.nw !== 0) {
      const L = stockLevels(g);
      whisk.add(L.Mw);
      if (!L.coat.has(L.Mw)) only.add(L.Mw);
    }
  for (const M of all)
    if (caps[M] && top > 4096 && caps[M] < top / 16) {
      only.add(M);
      whisk.add(M);
    }
  const shape = furShape(fam.code, { vs: fam.d[all[0]]?.vertex?.entryPoint });
  const byJob =
    shape.linear && (W.foxes.length ? W.foxes.some((F) => F.jobs && F.g) : T.list.some((c) => c.L === 'heroJobs'));
  fam.byJob = byJob;
  const levels = all.filter((M) => !only.has(M) && (byJob || !whisk.has(M)));
  fam.whisk = whisk;
  let maxPts = 0;
  for (const c of T.list) if (c.L === 'heroOut') maxPts = Math.max(maxPts, c.size / 32);
  return attachFur(
    fam,
    levels,
    [...whisk],
    { gain: S.opt.furGain ?? 1, spread: S.opt.furSpread ?? 1 },
    maxPts || Infinity,
  );
}
export function linkFur() {
  const fams = fur.all.filter((q) => q.R && q.dev === W.r.device);
  W.foxes.forEach((F, i) => {
    const fam = fams[Math.min(i, fams.length - 1)];
    F.fur = fam ? { R: fam.R, fam, cur: null, lost: false } : null;
    const code = fam?.code || fur.all[0]?.code;
    const R = rowsOf(code);
    if (R.C) {
      R.lightDebug = R.light === 16 && R.misc === 72;
      R.C = null;
      F.rows = R;
    }
  });
}

function segsOf(F) {
  const J = F.jobs;
  if (!J || J.lost || !J.ver) return null;
  if (F.segVer === J.ver) return F.segs;
  F.segVer = J.ver;
  F.segs = null;
  const u = J.u,
    n = J.n >> 5,
    nc = F.g ? F.g.nc : Infinity,
    segs = [];
  let s = null,
    gaps = false;
  for (let j = 0; j < n; j++) {
    const o = j * 8,
      src = u[o],
      cnt = u[o + 1],
      dst = u[o + 2],
      M = u[o + 3] & 255;
    if (!cnt) {
      gaps = true;
      continue;
    }
    if (cnt > 64 || M < 2 || M > 64 || src >= 0x80000000) return null;
    if (!s || s.M !== M || dst !== s.end) {
      if (s && dst < s.end) return null;
      segs.push((s = { M, st: dst, end: dst, n: 0, kept: 0, coat: 0, whisk: 0, mixed: false, j0: j }));
    }
    const w = src >= nc;
    if (w) s.whisk += cnt;
    else {
      if (s.whisk) s.mixed = true;
      s.coat += cnt;
    }
    s.n += cnt;
    s.kept += cnt;
    s.end = dst + cnt * M;
    s.j1 = j + 1;
  }
  segs.gaps = gaps;
  segs.nj = n;
  return (F.segs = segs);
}

function thinFor(F) {
  if (F.T !== null || F.thinTried) return F.T;
  F.thinTried = true;
  try {
    const g = F.g,
      sum = F.heads?.sum;
    if (!g || !sum || !F.jobs || !F.bones) return null;
    const params = F.hero?.params || F.mod?.params || {};
    const names = (F.hero?.bones || W.ctx.world.fox?.hero?.bones || []).map((b) =>
      typeof b === 'string' ? b : b?.name || '',
    );
    const cap = Math.min(g.nc, Math.max(180000, (params.maxBudget ?? 170000) + 10000));
    let P, spec;
    if (F.tab) {
      P = F.tab.P;
      spec = F.tab.spec?.bones ? F.tab.spec : { bones: names.map((name) => ({ name })) };
      F.T = makeThin({ P, spec, G: sum, params, r: W.r, cap });
    }
    if (!F.T && F.heads.mem) {
      const hu = new Uint32Array(F.heads.mem),
        hf = new Float32Array(F.heads.mem);
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let s = 0; s < g.nc; s += 97)
        for (let k = 0; k < 3; k++) {
          const v = hf[12 * s + 4 + k];
          lo[k] = Math.min(lo[k], v);
          hi[k] = Math.max(hi[k], v);
        }
      F.learn = {
        hu,
        hf,
        names,
        at: new Map(),
        dirty: true,
        base: { nc: g.nc, K: g.K, dirs: dirs26, bounds: { lo, hi } },
        X: { spec: { bones: names.map((name) => ({ name })) }, G: sum, params, r: W.r, cap },
      };
      return (F.T = { learnt: true, cur: null, E: [] });
    }
    if (F.T) {
      F.byStart = new Map(F.T.list.map((I) => [I.c.start, I]));
      F.heads.mem = null;
    }
  } catch (e) {
    F.T = null;
  }
  return F.T;
}
export function prepareThin(F) {
  const T0 = thinFor(F);
  if (F.tab) F.tab = { from: F.tab.from };
  return T0;
}

function runsOf(F) {
  const u = F.jobs.u,
    f = F.jobs.f,
    n = F.jobs.n >> 5,
    R = [];
  let q = null;
  for (let j = 0; j < n; j++) {
    const o = j * 8,
      src = u[o],
      cnt = u[o + 1];
    if (!cnt) {
      q = null;
      continue;
    }
    const i0 = f[o + 5];
    if (i0 === 0) {
      R.push(
        (q = {
          src,
          n: cnt,
          j0: j,
          j1: j + 1,
          w: u[o + 3],
          M: u[o + 3] & 255,
          dst: u[o + 2],
          scale: f[o + 4],
          fs: f[o + 6],
          fe: f[o + 7],
          last: cnt,
        }),
      );
      continue;
    }
    if (!q || i0 !== q.n || src !== q.src + q.n || q.last !== 64 || u[o + 3] !== q.w || u[o + 2] !== q.dst + q.n * q.M)
      return null;
    q.n += cnt;
    q.j1 = j + 1;
    q.last = cnt;
  }
  for (const q of R) {
    q.band = !(q.fe - q.fs === 1 && q.fs >= q.n);
    if (q.band) {
      if (!(q.fe > q.n - 1.001 && q.fe <= q.n + 0.001 && Math.abs(q.fe - q.fs - q.fe * 0.25) < 0.01 + q.fe * 1e-3))
        return null;
      q.nf = q.fe;
    } else q.nf = q.n;
  }
  return R;
}
function learn(F, R) {
  const L = F.learn;
  for (const q of R) {
    if (q.src >= F.g.nc) continue;
    let e = L.at.get(q.src);
    if (!e) {
      L.at.set(q.src, (e = { end: q.src + q.n, full: 0 }));
      L.dirty = true;
    }
    if (q.src + q.n > e.end) {
      e.end = q.src + q.n;
      if (e.c && e.end > e.c.start + e.c.count) L.dirty = true;
    }
    if (!q.band && !e.full) {
      e.full = q.n;
      L.dirty = true;
    }
  }
  if (!L.dirty && F.T.info) return true;
  if (F.T.info && (L.wait = (L.wait || 0) + 1) < 30 && R.every((q) => q.src >= F.g.nc || F.byStart.has(q.src)))
    return true;
  L.wait = 0;
  L.dirty = false;
  const st = [...L.at.keys()].sort((a, b) => a - b),
    C = [];
  st.forEach((s, i) => {
    const e = L.at.get(s);
    let end = i + 1 < st.length ? st[i + 1] : F.g.nc;
    if (e.full) end = Math.min(end, s + e.full);
    else if (end - s > Math.max(4 * (e.end - s), 2000)) end = Math.min(end, s + Math.max(e.end - s, 1) * 2);
    end = Math.max(end, e.end);
    if (!e.c || e.c.count !== end - s) e.c = clusterOf(L.hu, L.hf, s, end - s, L.names);
    if (e.c.len > 0 && e.c.width > 0) C.push(e.c);
  });
  const T0 = makeThin({ ...L.X, P: { ...L.base, clusters: C } });
  if (!T0) return false;
  F.T = T0;
  F.byStart = new Map(T0.list.map((I) => [I.c.start, I]));
  return true;
}

const covAt = (c, nf) => {
  const u = (nf / c.count) * 32,
    i = Math.min(31, Math.floor(u));
  return c.cum[i] + (c.cum[i + 1] - c.cum[i]) * (u - i);
};
const Q = {};
let seen = [],
  seenF = null;

function shorten(F) {
  const T0 = F.T,
    J = F.jobs,
    segs = F.cutSegs,
    R = F.runs;
  if (!T0.cur?.on) {
    F.cut = null;
    return null;
  }
  const pack = F.whole === true && !segs.gaps && W.S.opt.thinPack !== 0;
  const out = (F.outU ||= new Uint32Array(J.u.length)),
    of = (F.outF ||= new Float32Array(out.buffer));
  const nj = segs.nj;
  out.set(J.u.subarray(0, nj * 8));
  const comp = T0.X.params.comp ?? 0.9;
  let k = 0,
    si = 0,
    at = 0,
    kept = 0;
  for (const s of segs) s.kept = 0;
  if (pack) out.fill(0, 0, nj * 8);
  for (const q of R) {
    while (q.j0 >= segs[si].j1) si++;
    const s = segs[si];
    if (s.j0 === q.j0 || at < s.st) at = s.st;
    let n = q.n,
      nf = q.nf,
      scale = q.scale,
      fs = q.fs,
      fe = q.fe;
    const e = q.e;
    if (e && e.q.frac < e.f0) {
      const c = e.I.c;
      nf = Math.min(c.count, Math.max(4, (q.nf * e.q.frac) / e.f0));
      if (nf < q.nf) {
        n = Math.min(q.n, Math.ceil(nf));
        const band = nf < c.count ? nf * 0.25 : 0;
        const s0 = q.band ? q.scale * 0.875 : q.scale;
        let s1;
        if (c.cum?.length >= 33) {
          const a = cl(Math.pow(1 / Math.max(covAt(c, q.nf), 0.01), comp), 1, 8),
            b = cl(Math.pow(1 / Math.max(covAt(c, nf), 0.01), comp), 1, 8);
          s1 = Math.abs(a - s0) < 0.02 * s0 ? b : cl((s0 * b) / a, 1, Math.max(8, s0));
        } else s1 = cl(s0 * Math.pow(q.nf / nf, comp), 1, Math.max(8, s0));
        scale = s1 * (band ? 1 / 0.875 : 1);
        fs = band ? nf - band : n + 10;
        fe = band ? nf : n + 11;
      } else nf = q.nf;
    }
    for (let j = q.j0, i = 0; j < q.j1; j++, i += 64) {
      const m = Math.max(0, Math.min(64, n - i));
      if (pack && !m) continue;
      const o = (pack ? k++ : j) * 8;
      out[o] = q.src + i;
      out[o + 1] = m;
      out[o + 2] = at + Math.min(i, n) * q.M;
      out[o + 3] = q.w;
      of[o + 4] = scale;
      of[o + 5] = i;
      of[o + 6] = fs;
      of[o + 7] = fe;
    }
    at += n * q.M;
    s.kept += n;
    if (e) kept += n;
  }
  F.kept = kept;
  F.cut = { segs, nj, to: pack ? k : nj, ver: J.ver, used: false };
  return out.subarray(0, (pack ? k : nj) * 8);
}
const upload = (F, words) => T.put(W.r.device.queue, F.jobs, words || F.jobs.u.subarray(0, F.jobs.n >> 2));

function undo() {
  for (const G of seen) {
    if (G.cut && !G.cut.used) {
      G.cut = null;
      upload(G, null);
    }
    if (G.T) G.T.cur = null;
  }
  seen = [];
}
function onJobs(F) {
  const S = W.S;
  F.cut = null;
  F.kept = 0;
  if (F.T) F.T.cur = null;
  const k = S.thin();
  if (!k || !F.jobs.n) return null;
  if (!F.feat.lod || !F.feat.viewlod || F.dbg.rest || debugging(F)) return null;
  if (!thinFor(F) || F.dead) {
    W.count('thin', false);
    return null;
  }
  if (!F.follows && !F.drawnOdd && F.fur?.fam.shape?.linear && fur.pipes.size) F.follows = true;
  if (!F.follows) {
    F.asked = (F.asked || 0) + 1;
    if (F.drawnOdd) W.count('thin', false);
    return null;
  }
  try {
    const f = frameNow();
    if (f !== seenF || seen.includes(F)) {
      seen = [];
      seenF = f;
    }
    const segs = segsOf(F),
      R = segs && runsOf(F);
    if (!R) throw new Error('job list changed');
    if (F.learn && !learn(F, R)) throw new Error('clusters not learnt');
    const m = F.bones.f,
      vp = f?.viewProjNJ;
    if (!vp || !f.cam) throw new Error('frame data changed');
    const pxm = W.r.height / (2 * Math.tan(f.cam.fovY / 2)),
      sel = [];
    for (const q of R) {
      if (q.src >= F.g.nc) continue;
      const I = F.byStart.get(q.src);
      if (!I) {
        if (F.learn) continue;
        throw new Error('clusters changed after load');
      }
      const c = I.c;
      if (q.n > c.count) throw new Error('clusters changed after load');
      const o = 16 * c.bone,
        p = c.c;
      const x = m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
        y = m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
        z = m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14];
      const w = Math.max(0.1, vp[3] * x + vp[7] * y + vp[11] * z + vp[15]);
      sel.push({ c, frac: q.nf / c.count, lenPx: (c.len * pxm) / w, run: q });
    }
    if (!sel.length) return null;
    F.T.take(sel, 1, f, m);
    for (const e of F.T.E) e.q.run.e = e;
    F.runs = R;
    F.cutSegs = segs;
    seen.push(F);
    for (const n in THIN) {
      const v = +S.K['thin_' + n];
      Q[n] = Number.isFinite(v) ? v : THIN[n];
    }
    const live = seen.filter((G) => G === F || !G.ran);
    const was = live.map((G) => !!G.cut);
    S.load = allot(
      live.map((G) => G.T),
      k,
      Q,
    );
    live.forEach((G, i) => {
      if (G !== F && (was[i] || G.T.cur.on)) upload(G, shorten(G));
    });
    const words = shorten(F);
    W.count('thin', true);
    return words;
  } catch (e) {
    for (const G of W.foxes) G.dead = true;
    try {
      undo();
    } catch {}
    F.cut = null;
    if (F.T) F.T.cur = null;
    W.count('thin', false);
    S.tell('thin', F.id + ' density off: ' + brief(e), 'failed');
    return null;
  }
}

const once = (o, key) => {
  const f = frameNow() || W.frame;
  if (o[key] === f) return false;
  o[key] = f;
  return true;
};

export function wire() {
  const S = W.S;
  T.wrote = (c, off, len) => {
    if (c.L !== 'heroJobs') return null;
    const F = W.byJob.get(c.b);
    if (!F) return null;
    if (off !== 0) {
      if (F.cut) {
        F.cut = null;
        F.dead = true;
        upload(F, null);
      }
      return null;
    }
    F.ran = false;
    return onJobs(F);
  };
  if (W.byJob.size && !T.outerOn) {
    T.outerOn = true;
    try {
      T.outer((c) => c.L === 'heroJobs' && W.byJob.has(c.b));
    } catch {}
  }
  const H = (globalThis.__spdrawPass ||= install());
  H.api = api;
  H.on = true;
}

const live = () => W.S.k() > 0;

const api = {
  group(g) {
    const o = SK.byGroup.get(g);
    if (o) return o;
    const G = T.groups.get(g);
    if (!G) return null;
    if (G.job === undefined) {
      const j = find(G, 'heroJobs');
      G.job = j && W.byJob.has(j.b) ? { kind: 'jobs', F: W.byJob.get(j.b), off: j.off } : null;
    }
    return G.job;
  },
  dispatch(pass, s, x, y, z, N) {
    const o = s.o;
    if (leaves(s.p, s.i)) return false;
    if (o.kind === 'jobs') {
      const F = o.F,
        nj = F.jobs.n >> 5,
        C = F.cut;
      const whole = !o.off && x === nj && (y ?? 1) === 1 && (z ?? 1) === 1;
      if (F.ran && F.ranPass === pass) F.whole = false;
      else if (F.whole === undefined || !whole) F.whole = whole;
      F.ran = true;
      F.ranPass = pass;
      if (C && C.to !== C.nj) {
        if (whole && F.whole) {
          C.used = true;
          N.go.call(pass, C.to, 1, 1);
          return true;
        }
        F.whole = false;
        if (F.T?.cur) upload(F, shorten(F));
      }
      if (F.cut) F.cut.used = true;
      return false;
    }
    if (o.kind !== 'light') return false;
    const B = o.B,
      X = B.X;
    if (SK.pipes.get(s.p)?.other) return false;
    B.mine = B.meant = B.litNow = false;
    if (X.plain || !live() || !(W.S.K.skin > 0)) return false;
    B.meant = true;
    const K = kernelOf(s.p);
    if (K) X.K.st = K.st;
    if (!K) {
      if (!SK.odd) {
        X.plain = true;
        W.S.tell('skin', 'skin left as it is: kernel not recognised');
      }
      W.count('skin', false);
      return false;
    }
    if (!K.st.flank) {
      W.count('skin', false);
      return false;
    }
    if (
      B.idx.changed ||
      B.list.changed ||
      K.binding !== o.at ||
      K.group !== s.i ||
      x !== Math.ceil(X.lit0 / K.wg) ||
      (y ?? 1) !== 1 ||
      (z ?? 1) !== 1
    ) {
      X.plain = true;
      W.S.tell('skin', 'skin left as it is: skin dispatch changed');
      W.count('skin', false);
      return false;
    }
    N.sb.call(pass, s.i, o.g);
    N.go.call(pass, Math.ceil(X.lit1 / K.wg), 1, 1);
    N.sb.call(pass, s.i, s.g);
    B.mine = true;
    B.litNow = frameNow() || true;
    return true;
  },
  furOf: (p) => fur.pipes.get(p),
  skinOf: (b) => SK.byIdx.get(b),
  hold: (q) => !!q.fam.R?.pipes?.[q.M],
  draw(pass, s, n, ic, first, bv, fi, N) {
    if (s.sk) return skinDraw(pass, s, n, ic, first, bv, fi, N);
    let q = s.q;
    if (!q) {
      q = adopt(s);
      if (!q) return false;
    }
    return furDraw(pass, s, q, n, ic, first, bv, fi, N);
  },
  end(s) {
    if (s.half) {
      const B = s.half;
      s.half = null;
      if (B.X.nSoft < B.X.index.length) {
        B.X.plain = true;
        W.S.tell('skin', 'skin left as it is: skin draw changed');
      }
    }
  },
  host: (q) => q.h?.now || null,
};

function adopt(s) {
  const p = s.p,
    st = s.ib && T.strips.get(s.ib);
  if (!st || !p || (typeof GPURenderPipeline !== 'undefined' && p instanceof GPURenderPipeline)) return null;
  const fams = fur.all.filter((q) => q.R && q.d[st.M]);
  if (!fams.length || new Set(fams.map((q) => q.R)).size !== 1) return null;
  const fam = fams[0],
    d = fam.d[st.M];
  if ((p.label || '') !== (d.label || '')) return null;
  if (!foxAt(s, fam.shape)) return null;
  const q = { fam, M: st.M };
  fur.pipes.set(p, q);
  s.q = q;
  return q;
}

function foxIn(g) {
  const G = g && T.groups.get(g);
  if (!G) return null;
  if (G.fox === undefined) {
    G.fox = null;
    for (const q of G.r) {
      const F = q && W.byOut.get(q.b);
      if (F) {
        G.fox = F;
        break;
      }
    }
  }
  return G.fox;
}
function foxAt(s, sh) {
  const G = sh && T.groups.get(s.g[sh.g]),
    F = G && W.byOut.get(G.r[sh.b]?.b);
  if (F) return F;
  for (let i = s.g.length - 1; i >= 1; i--) {
    const f = foxIn(s.g[i]);
    if (f) return f;
  }
  return null;
}

function bindHost(pass, s, N) {
  if (s.now !== s.p) {
    N.sp.call(pass, s.q?.h?.now || s.p);
    s.now = s.p;
  }
}

function furDraw(pass, s, q, n, ic, first, bv, fi, N) {
  const fam = q.fam,
    M = q.M,
    R = fam.R,
    sh = (fam.shape ||= furShape(fam.code));
  const F = foxAt(s, sh);
  const per = (M - 1) * 6,
    st = fi || 0;
  const plain = (ic ?? 1) === 1 && !first && !bv && n % per === 0;
  let cnt = n / per,
    seg = null;
  if (F && plain && sh?.linear) {
    const segs = F.cut ? F.cut.segs : segsOf(F);
    if (segs) {
      seg = segs.find((e) => e.st === st && e.M === M) || null;
      if (seg && cnt > seg.n) seg = null;
    }
  }
  if (F && n > 0 && !F.follows && F.asked) {
    if (seg && (cnt === seg.n || cnt === T.strips.get(s.ib)?.n)) F.follows = true;
    else F.drawnOdd = true;
  }
  if (F && F.T?.cur && n > 0) {
    const cap = T.strips.get(s.ib)?.n;
    if (seg && (cnt === seg.n || cnt === cap)) {
      if (F.cut) cnt = Math.min(cnt, seg.kept);
    } else {
      F.dead = true;
      F.T.cur = null;
      if (F.cut) {
        F.cut = null;
        upload(F, null);
      }
      W.S.tell('thin', F.id + ' density off: fur draws changed', 'failed');
    }
  }
  const host = () => {
    bindHost(pass, s, N);
    N.di.call(pass, plain ? cnt * per : n, ic ?? 1, first || 0, bv || 0, st);
    return true;
  };
  if (!R) return host();
  const on = live() && W.S.K.fur > 0 && !(F && debugging(F));
  const A = F?.fur;
  if (A && once(F, 'fAt')) {
    A.cur = null;
    F.fOk = true;
    F.fAny = false;
  }
  if (!on) return host();
  let coat = cnt;
  if (seg) {
    if (seg.mixed) coat = 0;
    else if (seg.whisk) coat = F.cut ? seg.kept - seg.whisk : Math.min(cnt, seg.coat);
  } else if (fam.whisk?.has(M)) coat = 0;
  const mine = R.pipes?.[M];
  if (!mine && !R.levels.includes(M) && (coat === 0 || fam.whisk?.has(M))) return host();
  if (coat <= 0 && (seg || fam.whisk?.has(M))) return host();
  if (!R.pipes && !R.why) return host();
  const ok = !!mine && plain && st + cnt * M < ONE;
  if (F && !F.fAny) {
    F.fAny = true;
    W.count('fur', ok);
  } else if (F && !ok && F.fOk) {
    F.fOk = false;
    W.count('fur', false);
  }
  if (!ok) return host();
  if (A) A.cur = R.pipes;
  if (s.now !== mine) {
    N.sp.call(pass, mine);
    s.now = mine;
  }
  N.di.call(pass, coat * per, 1, 0, 0, R.one ? st + M * ONE : st);
  if (coat < cnt) {
    bindHost(pass, s, N);
    N.di.call(pass, (cnt - coat) * per, 1, 0, 0, st + coat * M);
  }
  return true;
}

function skinDraw(pass, s, n, ic, first, bv, fi, N) {
  const B = s.sk,
    X = B.X,
    len = X.index.length,
    f0 = first || 0;
  const plain = (ic ?? 1) === 1 && !bv && !fi;
  const fast = s.g.some((g) => {
    const o = g && SK.byGroup.get(g);
    return o && o.B === B && o.kind === 'draw';
  });
  if (s.half === B) {
    s.half = null;
    if (!s.mineIb) {
      N.si.call(pass, B.ib, 'uint32');
      s.mineIb = true;
    }
    if (plain && !fast && f0 === X.nSoft && n === len - X.nSoft) {
      N.di.call(pass, len - X.rest, 1, X.rest, 0, 0);
      return true;
    }
    X.plain = true;
    B.litNow = false;
    W.S.tell('skin', 'skin left as it is: skin draw changed');
    if (!fast) {
      N.di.call(pass, len - X.rest, 1, X.rest, 0, 0);
      s.skip = B;
      return true;
    }
  }
  if (s.skip === B) {
    if (!fast) return true;
    s.skip = null;
  }
  if (s.mineIb) {
    N.si.call(pass, s.ib, 'uint32');
    s.mineIb = false;
  }
  if (!B.litNow || X.plain || (B.litNow !== true && B.litNow !== frameNow())) return false;
  if (!(plain && fast && f0 === 0 && n === X.nSoft)) {
    X.plain = true;
    B.litNow = false;
    W.S.tell('skin', 'skin left as it is: skin draw changed');
    W.count('skin', false);
    return false;
  }
  N.si.call(pass, B.ib, 'uint32');
  s.mineIb = true;
  N.di.call(pass, X.rest, 1, 0, 0, 0);
  s.half = B;
  B.drawn++;
  if (once(B, 'at')) W.count('skin', true);
  return true;
}

function install() {
  const H = { on: false, api: null };
  const RP = GPURenderPassEncoder.prototype,
    CP = GPUComputePassEncoder.prototype;
  const fail = (e) => {
    if (!H.err) {
      H.err = brief(e);
      W.S?.tell('fur', 'commands left alone: ' + H.err, 'failed');
    }
    H.on = false;
  };
  const C = { sp: CP.setPipeline, sb: CP.setBindGroup, go: CP.dispatchWorkgroups };
  CP.setPipeline = function (p) {
    if (H.on) (this.__spd ||= { p: null, o: null, g: null, i: 0 }).p = p;
    return C.sp.call(this, p);
  };
  CP.setBindGroup = function (i, g, a, b, c) {
    if (H.on) {
      const o = g ? H.api.group(g) : null;
      let s = this.__spd;
      if (o) {
        s ||= this.__spd = { p: null, o: null, g: null, i: 0 };
        s.o = arguments.length > 2 && (c !== undefined ? c : a?.length) ? null : o;
        s.g = g;
        s.i = i;
      } else if (s && s.o && s.i === i) s.o = null;
    }
    return arguments.length > 2 ? C.sb.apply(this, arguments) : C.sb.call(this, i, g);
  };
  CP.dispatchWorkgroups = function (x, y, z) {
    const s = H.on ? this.__spd : null;
    if (s && s.o) {
      let done = false;
      try {
        done = H.api.dispatch(this, s, x, y, z, C);
      } catch (e) {
        fail(e);
      }
      if (done) return;
    }
    return C.go.call(this, x, y ?? 1, z ?? 1);
  };
  const N = { sp: RP.setPipeline, sb: RP.setBindGroup, si: RP.setIndexBuffer, di: RP.drawIndexed };
  const st = (p) =>
    (p.__spd ||= {
      p: null,
      now: null,
      q: null,
      g: [],
      ib: null,
      sk: null,
      half: null,
      skip: null,
      mineIb: false,
      strip: false,
    });
  const flush = (p, s) => {
    if (s.p && s.now !== s.p) {
      N.sp.call(p, (s.q && H.api.host(s.q)) || s.p);
      s.now = s.p;
    }
  };
  RP.setPipeline = function (p) {
    if (!H.on) {
      const s = this.__spd;
      if (s) {
        s.p = s.now = p;
        s.q = null;
      }
      return N.sp.call(this, p);
    }
    const q = H.api.furOf(p);
    let s = this.__spd;
    if (!q) {
      if (s) {
        s.p = s.now = p;
        s.q = null;
      } else if (H.loose) {
        s = st(this);
        s.p = s.now = p;
      }
      return N.sp.call(this, p);
    }
    s ||= st(this);
    s.p = p;
    s.q = q;
    if (H.api.hold(q)) {
      if (s.now === p) s.now = null;
      return;
    }
    s.now = p;
    return N.sp.call(this, H.api.host(q) || p);
  };
  RP.setBindGroup = function (i, g) {
    if (H.on && i >= 1) {
      let s = this.__spd;
      if (s || (g && T.groups.has(g))) (s || st(this)).g[i] = g;
    }
    return arguments.length > 2 ? N.sb.apply(this, arguments) : N.sb.call(this, i, g);
  };
  RP.setIndexBuffer = function (b, fmt, o, n) {
    let s = this.__spd;
    if (H.on) {
      const B = H.api.skinOf(b),
        strip = !B && H.loose && T.strips.has(b);
      if (B || strip) s ||= st(this);
      if (s) {
        s.ib = b;
        s.sk = B && fmt === 'uint32' && !o ? B : null;
        s.strip = strip;
        s.mineIb = false;
        if (s.half && s.half !== B) H.api.end(s);
        s.skip = null;
      }
    } else if (s) {
      s.sk = null;
      s.half = null;
    }
    return arguments.length > 2 ? N.si.apply(this, arguments) : N.si.call(this, b, fmt);
  };
  RP.drawIndexed = function (n, ic, first, bv, fi) {
    const s = this.__spd;
    if (s) {
      if (H.on && (s.q || s.sk || s.strip)) {
        let done = false;
        try {
          done = H.api.draw(this, s, n, ic, first, bv, fi, N);
        } catch (e) {
          fail(e);
        }
        if (done) return;
      }
      if (s.p && s.now !== s.p) flush(this, s);
    }
    return arguments.length > 1 ? N.di.apply(this, arguments) : N.di.call(this, n);
  };
  for (const k of ['draw', 'drawIndirect', 'drawIndexedIndirect', 'executeBundles', 'multiDrawIndexedIndirect']) {
    const f = RP[k];
    if (typeof f !== 'function') continue;
    RP[k] = function () {
      const s = this.__spd;
      if (s) {
        if (s.p && s.now !== s.p) flush(this, s);
        if (k === 'executeBundles') {
          s.p = s.now = s.q = s.sk = null;
          s.g = [];
        }
      }
      return f.apply(this, arguments);
    };
  }
  const end = RP.end;
  RP.end = function () {
    const s = this.__spd;
    if (s && s.half)
      try {
        H.api.end(s);
      } catch {}
    return end.call(this);
  };
  return H;
}
export function loosen(v) {
  if (globalThis.__spdrawPass) globalThis.__spdrawPass.loose = v;
}
