import { plainAll } from '../kit.js';
import { added } from './_core.js';

const W = '../../../../';
const imp = (f) => import(W + f);
const opt = (f) => imp(f).catch(() => null);
const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const trisOf = (p) => {
  const I = p?.geometry?.index;
  return I && I.length > 3 ? (I.length / 3) * (p.instances ? p.instances.length / 16 : 1) : 0;
};
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const keyOf = (p) => p.instances || p.geometry?.position;

export async function arm(E, Q) {
  if (Q.afterArmed) return;
  Q.afterArmed = true;
  const H = E.heir;
  if (!Array.isArray(H)) return;
  const i = H.findIndex((h) => h[0] === 'plant');
  if (i < 0) return;
  const S = (Q.afterS = { G: null, more: [] });
  const [n, s] = H[i];
  if (s.late)
    H[i] = [
      n,
      {
        ...s,
        late: async (parts, ctx) => {
          if ('garden' in ctx || E.hrGarden) {
            try {
              await watch(E, S);
            } catch (e) {
              console.warn('atelier watch: ' + e);
            }
          }
          return s.late(parts, ctx);
        },
      },
    ];
  H.splice(i + 1, 0, ['atelier', { last: (parts, ctx) => run(parts, ctx, Q) }]);
}

async function watch(E, S) {
  const Qm = await imp('heir/plant/queue.js');
  Qm.push(
    {
      op: 'run',
      name: 'atelier',
      fn: (G) => {
        S.G = G;
        return 0;
      },
    },
    E,
  );
  if (watch.done) {
    watch.S = S;
    return;
  }
  watch.done = true;
  watch.S = S;
  const [Sp, Fr] = await Promise.all([opt('heir/more/specimen.js'), opt('heir/more/fronds.js')]);
  const P = Sp?.Specimens?.prototype;
  const specOf = new WeakMap(),
    crownOf = new Map();
  if (P?.grow && P.build) {
    const grow = P.grow,
      build = P.build;
    P.grow = function (at, o) {
      const k = this.G.length,
        r = grow.call(this, at, o);
      if (this.G.length > k) {
        const g = this.G[this.G.length - 1];
        specOf.set(g, {
          root: Array.from(at),
          name: o?.name,
          species: o?.form || o?.sp || 'lady',
          nv: g.position.length / 3,
          tris: g.index.length / 3,
        });
      }
      return r;
    };
    P.build = function () {
      const g = build.call(this);
      if (g) {
        const list = this.G.map((q) => specOf.get(q));
        if (list.every(Boolean)) watch.S.more.push({ g, list, spec: true });
      }
      return g;
    };
  }
  const C = Fr?.Crowns?.prototype;
  const sig = (D, v) => {
    let k = '';
    for (let i = v * 20, e = i + 60; i < e; i += 20) k += D[i] + ',' + D[i + 1] + ',' + D[i + 2] + ';';
    return k;
  };
  if (C?.crown && C.build) {
    const crown = C.crown,
      build = C.build;
    C.crown = function (at, o) {
      const a = this.M.n,
        t = this.M.ni,
        r = crown.call(this, at, o);
      if (this.M.n > a) {
        const c = {
          root: Array.from(at),
          species: o?.taxon || 'fern',
          nv: this.M.n - a,
          tris: (this.M.ni - t) / 3,
          wall: o?.floor === null,
        };
        (this.atC ||= []).push(c);
        this.atN = (this.atN || 0) + c.nv;
        crownOf.set(sig(this.M.d, a), c);
      }
      return r;
    };
    C.build = function () {
      const g = build.call(this);
      if (!g) return g;
      let list = this.atC;
      if ((this.atN || 0) !== this.M.n) {
        list = [];
        for (let v = 0; v < this.M.n;) {
          const c = crownOf.get(sig(this.M.d, v));
          if (!c) {
            list = null;
            break;
          }
          list.push(c);
          v += c.nv;
        }
      }
      if (list) watch.S.more.push({ g, list });
      return g;
    };
  }
}

function runs(g) {
  const I = g.index,
    n3 = I.length - (I.length % 3);
  let cap = 256 + (n3 >> 4),
    V0 = new Int32Array(cap),
    V1 = new Int32Array(cap),
    T0 = new Int32Array(cap + 1),
    n = 0,
    a = I[0] | 0,
    b = a,
    t0 = 0;
  const grow = (x) => {
    const y = new Int32Array(x.length * 2);
    y.set(x);
    return y;
  };
  for (let t = 0; t < n3; t += 3) {
    let lo = I[t],
      hi = lo;
    const j = I[t + 1],
      l = I[t + 2];
    if (j < lo) lo = j;
    else if (j > hi) hi = j;
    if (l < lo) lo = l;
    else if (l > hi) hi = l;
    if (lo > b) {
      if (n >= cap) {
        cap *= 2;
        V0 = grow(V0);
        V1 = grow(V1);
        T0 = grow(T0);
      }
      V0[n] = a;
      V1[n] = b;
      T0[n++] = t0;
      a = lo;
      b = hi;
      t0 = t;
    } else {
      if (hi > b) b = hi;
      if (lo < a) {
        a = lo;
        while (n > 0 && V1[n - 1] >= a) {
          n--;
          t0 = T0[n];
          if (V0[n] < a) a = V0[n];
        }
      }
    }
  }
  if (n3) {
    if (n >= cap) {
      V0 = grow(V0);
      V1 = grow(V1);
      T0 = grow(T0);
    }
    V0[n] = a;
    V1[n] = b;
    T0[n++] = t0;
  }
  T0[n] = n3;
  return { n, V0, V1, T0 };
}
function extract(g, I, M, o = 0) {
  const nv = g.position.length / 3,
    map = new Int32Array(nv).fill(-1),
    J = new Uint32Array(I.length);
  let n = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (map[v] < 0) map[v] = n++;
    J[i] = map[v];
  }
  const out = { index: J };
  for (const c in CH) {
    const A = g[c];
    if (!A) continue;
    const s = CH[c],
      B = (out[c] = new Float32Array(n * s));
    for (let v = 0; v < nv; v++) {
      const m = map[v];
      if (m >= 0) for (let k = 0; k < s; k++) B[m * s + k] = A[v * s + k];
    }
  }
  if (M) {
    const P = out.position,
      N = out.normal,
      s = 1 / (Math.hypot(M[o], M[o + 4], M[o + 8]) || 1);
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      for (let k = 0; k < 3; k++)
        P[i + k] = M[o + k * 4] * x + M[o + k * 4 + 1] * y + M[o + k * 4 + 2] * z + M[o + k * 4 + 3];
      if (N) {
        const a = N[i],
          b = N[i + 1],
          c = N[i + 2];
        for (let k = 0; k < 3; k++) N[i + k] = (M[o + k * 4] * a + M[o + k * 4 + 1] * b + M[o + k * 4 + 2] * c) * s;
      }
    }
  }
  return out;
}
function view(c) {
  const E = Array.from(c.position),
    T = c.target;
  let F = [T[0] - E[0], T[1] - E[1], T[2] - E[2]];
  const l = Math.hypot(...F);
  F = F.map((v) => v / l);
  const h = Math.hypot(F[0], F[2]) || 1,
    R = [-F[2] / h, 0, F[0] / h],
    U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
  const TH = Math.tan(c.fovY / 2),
    TW = (TH * 16) / 9;
  const V = {
    E,
    F,
    R,
    U,
    TH,
    TW,
    fov: c.fovY,
    at: Array.from(T),
    fwd: [F[0] / h, F[2] / h],
    sc(x, y, z) {
      const a = x - E[0],
        b = y - E[1],
        c = z - E[2],
        d = a * F[0] + b * F[1] + c * F[2];
      return [0.5 + (0.5 * (a * R[0] + c * R[2])) / d / TW, 0.5 - (0.5 * (a * U[0] + b * U[1] + c * U[2])) / d / TH, d];
    },
    sees(x, y, z, m = 0) {
      const [u, v, d] = V.sc(x, y, z);
      return d > 0.1 && u > -m && u < 1 + m && v > -m && v < 1 + m;
    },
    ray(u, v) {
      const a = (u - 0.5) * 2 * TW,
        b = (0.5 - v) * 2 * TH;
      return [0, 1, 2].map((i) => F[i] + a * R[i] + b * U[i]);
    },
    pt(u, v, d) {
      const D = V.ray(u, v);
      return [E[0] + D[0] * d, E[1] + D[1] * d, E[2] + D[2] * d];
    },
    ground(u, v, y = 0) {
      const D = V.ray(u, v),
        t = D[1] < -1e-3 ? (y - E[1]) / D[1] : 30;
      return [E[0] + D[0] * t, y, E[2] + D[2] * t];
    },
    ahead(d, s) {
      return [E[0] + V.fwd[0] * d + R[0] * s, E[2] + V.fwd[1] * d + R[2] * s];
    },
  };
  return V;
}
const capD = (a, b, r0, r1 = r0) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
  return (x, y, z) => {
    const px = x - a[0],
      py = y - a[1],
      pz = z - a[2];
    let t = (px * d[0] + py * d[1] + pz * d[2]) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (r0 + (r1 - r0) * t);
  };
};
const isWood = (p) => /bark|trunk|wood/i.test(String(p.mat));

async function open(parts, ctx, S) {
  const E = ctx.engine;
  const [Lib, Wd, Find, Cam, Light, TL, Veil, SM, Site, Perch, Stage, Anim, Guests] = await Promise.all(
    [
      'heir/plant/lib.js',
      'heir/plant/world.js',
      'heir/plant/find.js',
      'camera.js',
      'plan/light.js',
      'plan/timeline.js',
      'focus/light/veil/index.js',
      'physics/settle-mesh.js',
      'heir/more/site.js',
      'stage/perch.js',
      'stage/index.js',
      'anim/survey.js',
      'heir/extra/guests.js',
    ].map(opt),
  );
  await Wd.loadWorld();
  let G = S.G;
  if (!G) {
    G = await Lib.open(parts, ctx, { late: true });
    parts = G.commit();
  }
  const st = { parts: parts.slice(), E, G };
  const SH = Cam.SHOTS,
    camC = new Map();
  const cam = (shot, u = 0.5) => {
    const k = shot + ':' + u;
    let V = camC.get(k);
    if (V) return V;
    if (typeof shot === 'number') V = Object.assign(view(Cam.cameraAt(shot)), { t: shot });
    else {
      const i = SH.findIndex((s) => s.name === shot);
      if (i < 0) throw new Error('no shot ' + shot);
      const s = SH[i],
        t = s.t0 + (s.t1 - s.t0) * Math.min(0.999, Math.max(0.001, u));
      V = Object.assign(view(Cam.shotCamera(SH, i, t)), { t, shot });
    }
    camC.set(k, V);
    return V;
  };
  const cams = (shot) => [cam(shot, 0), cam(shot, 0.5), cam(shot, 1)];
  const plants = [],
    byId = new Map();
  const mk = (o) => {
    const p = {
      tags: [],
      event: null,
      family: null,
      host: null,
      guests: [],
      dead: false,
      _m: [],
      _i: [],
      _s: [],
      ...o,
    };
    plants.push(p);
    byId.set(p.id, p);
    return p;
  };
  const srcOf = (q) => {
    const t = q.tags || [],
      x = q.s.x || '';
    if (t.includes('beds')) return 'beds';
    if (t.includes('hrMore')) return 'more';
    if (t.includes('hrbloom-fill')) return 'fill';
    if (/^atelier/.test(x)) return 'atelier';
    if (/^botanist/.test(x)) return 'botanist';
    return 'house';
  };
  const ofG = new Map();
  for (const q of G.plants) {
    if (q.dead) continue;
    const s = q.s;
    const p = mk({
      id: q.id,
      name: q.id,
      kind: q.kind,
      species: q.species,
      taxon: q.taxon,
      src: srcOf(q),
      tags: q.tags || [],
      root: q.root.slice(),
      height: q.height,
      radius: q.radius,
      top: q.root[1] + q.height,
      tris: Math.round(q.tris),
      event: q.event || null,
      family: s.x || null,
      pot: !!s.pot,
      patch: !!(s.patch || s.litter),
      _g: q,
    });
    ofG.set(q, p);
  }
  for (const [q, p] of ofG)
    if (q.host && ofG.has(q.host)) {
      p.host = ofG.get(q.host);
      p.host.guests.push(p);
    }
  const byLed = new Map();
  const led = (e) => {
    if (!e) return null;
    let p = byLed.get(e);
    if (p === undefined) {
      p = byId.get(e.id) || null;
      byLed.set(e, p);
    }
    return p;
  };
  const measure = (p, g, v0, v1, petal) => {
    const P = g.position,
      X = g.extra;
    let top = -1e9,
      pt = -1e9,
      r = 0;
    const st = Math.max(1, ((v1 - v0) / 300) | 0),
      A = [];
    for (let v = v0; v < v1; v += st) {
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      if (y > top) top = y;
      if (petal && X[v * 4] === 1 && y > pt) pt = y;
      r = Math.max(r, Math.hypot(x - p.root[0], z - p.root[2]));
      A.push(x, y, z);
    }
    p.top = pt > -1e8 ? pt : top;
    p.height = top - p.root[1];
    p.radius = r;
    p._p = Float32Array.from(A);
  };
  let bloomSpans = null;
  const spansFor = () =>
    (bloomSpans ||= (async () => {
      const out = new Map();
      try {
        const B = (await imp('heir/bloom/settings.js')).BLOOM;
        let J = await E.hrBloomJob;
        if (!J?.D) {
          const C = await imp('focus/foliage/j7/bloom/core.js'),
            Hd = await imp('heir/bloom/heads.js'),
            D0 = await C.open('../../heir/bloom/drifts.bin'),
            lib = C.library(D0);
          J = { lib, D: B.perch.heads ? Hd.varyHeads(D0, lib, 'perch', B.perch.heads) : D0 };
        }
        const { D, lib } = J,
          R = D.S.rec,
          St = D.S.stem;
        const taken = (E.hrDressSites || []).filter((s) => s[3] < 1),
          hit = (x, z) => taken.some((s) => Math.hypot(s[0] - x, s[1] - z) < s[2] + 0.1);
        const cnt = new Map();
        for (const g of D.H.groups) {
          if (B.drifts[g.bin]?.off || (g.at && g.bin !== 'pots' && g.bin !== 'perch' && hit(g.at[0], g.at[2])))
            continue;
          const k = g.bin || 'all';
          let b = cnt.get(k);
          if (!b) cnt.set(k, (b = { n: 0, L: [] }));
          let ni = 0;
          for (let r = g.r0; r < g.r0 + g.nr; r++) ni += lib.lib[R[r * 12]].ni;
          for (let s = g.s0; s < g.s0 + g.ns; s++) ni += (St[s * 8] - 1) * St[s * 8 + 1] * 6;
          b.L.push([b.n, b.n + ni, g.at, g.r || 0.3, null, g.sp]);
          b.n += ni;
        }
        for (const [k, b] of cnt) {
          let L = b.L;
          if (k === 'perch' && B.perch.restage) {
            const roots = E.hrBloom?.perch || [];
            let n = 0,
              j = 0;
            L = [];
            b.L.forEach(([i0, i1, at, r, , sp], i) => {
              const e = B.perch.restage.plants ? B.perch.restage.plants[i] : [];
              if (e == null || !at) return;
              const q = roots[j++];
              if (!q) return;
              L.push([n, n + i1 - i0, q.slice(0, 3), r, q[3], sp]);
              n += i1 - i0;
            });
          }
          const d = (D.H.drifts || []).find((q) => q.id === k);
          out.set(k, { L, sp: d?.sp || d?.species || (k === 'perch' ? 'pentas' : k) });
        }
      } catch (e) {
        console.warn('atelier bloom spans: ' + e);
      }
      return out;
    })());
  for (const part of st.parts) {
    const g = part.geometry;
    if (!g?.position || !g.index) continue;
    if (part.hrBloom) {
      let B = (await spansFor()).get(part.hrBloom);
      const I = g.index,
        HS = part.hrBloomSpans;
      if (HS?.length && !(B && B.L.length && B.L[B.L.length - 1][1] === I.length)) {
        const R0 = part.hrBloom === 'perch' ? E.hrBloom?.perch || [] : [];
        B = {
          sp: B?.sp || (part.hrBloom === 'perch' ? 'pentas' : part.hrBloom),
          L: HS.map(([i0, i1, at, r], j) => [i0, i1, at, r || 0.3, R0[j]?.[3] ?? null, null]),
        };
      }
      if (B && B.L.length && B.L[B.L.length - 1][1] === I.length)
        B.L.forEach(([i0, i1, at, r, top, sp], i) => {
          if (i1 <= i0) return;
          let v0 = 1e9,
            v1 = -1;
          for (let t = i0; t < i1; t++) {
            const v = I[t];
            if (v < v0) v0 = v;
            if (v > v1) v1 = v;
          }
          const id = part.hrBloom + '-' + i,
            p = mk({
              id,
              name: id,
              kind: 'flower',
              species: sp || B.sp,
              src: 'bloom',
              tags: [part.hrBloom],
              root: at ? Array.from(at) : [g.position[v0 * 3], g.position[v0 * 3 + 1], g.position[v0 * 3 + 2]],
              tris: (i1 - i0) / 3,
              event: part.hrBloom === 'perch' ? 'perch' : null,
            });
          measure(p, g, v0, v1 + 1, true);
          if (top != null) p.top = top;
          p._m.push([keyOf(part), v0, v1 + 1]);
        });
      continue;
    }
    if (/^hrMore-ferns/.test(part.name || '')) {
      const M = S.more.find((m) => m.g.position === g.position || m.g.extra === g.extra || m.g.index === g.index);
      if (M) {
        let v = 0;
        M.list.forEach((c, i) => {
          const id = part.name.replace('hrMore-ferns', 'more') + '-' + i;
          const p = mk({
            id,
            name: c.name || id,
            kind: 'fern',
            species: c.species,
            src: 'more',
            tags: [part.name],
            root: c.root,
            tris: c.tris,
            wall: !!c.wall,
            specimen: !!c.name,
          });
          measure(p, g, v, v + c.nv);
          p._m.push([keyOf(part), v, v + c.nv]);
          v += c.nv;
        });
      }
      continue;
    }
    const L = Find.ledgerOf(part);
    if (!L) continue;
    if (part.instances) {
      if (L.n === part.instances.length / 16)
        L.list.forEach((e, i) => {
          const p = led(e);
          if (p) p._i.push([keyOf(part), i]);
        });
    } else if (L.n === g.position.length / 3)
      for (const [a, b, e] of L.list) {
        const p = led(e);
        if (p) p._m.push([keyOf(part), a, b]);
      }
  }
  for (const rec of E.canopyRecs || []) {
    const L = rec?.sprays && Find.ledgerOf(rec);
    if (L && L.n === rec.sprays.length / 16)
      L.list.forEach((e, k) => {
        const p = led(e);
        if (p) p._s.push([rec, k]);
      });
  }
  const owned = new Map();
  for (const q of st.parts) if (q.hrPlant?.species && q.geometry) owned.set(keyOf(q), q.hrPlant.species);
  for (const p of plants) if (p._g && p._m[0] && owned.has(p._m[0][0])) p.name = owned.get(p._m[0][0]);
  {
    const D = E.hrDress,
      leaf = st.parts.find((q) => q.name === 'hrDress-leaf'),
      rec = (E.canopyRecs || []).find((r) => r?.hrPlantSkip && D?.rec && r.sprays === D.rec.sprays);
    if (D?.groups) {
      const cnt = new Map(),
        lay = new Map(((await opt('heir/dress/gen.js'))?.pick?.() || []).map((e) => [e.id, e]));
      if (leaf) {
        const I = leaf.geometry.index,
          own = new Int32Array(leaf.geometry.position.length / 3).fill(-1);
        D.groups.forEach((g, i) => {
          if (!g.off && g.leaf) own.fill(i, g.leaf[0], g.leaf[1]);
        });
        for (let t = 0; t < I.length; t += 3) {
          const i = own[I[t]];
          if (i >= 0) cnt.set(i, (cnt.get(i) || 0) + 1);
        }
      }
      D.groups.forEach((g, i) => {
        if (g.off) return;
        const nl = g.leaf ? g.leaf[1] - g.leaf[0] : 0,
          ns = rec && g.spray ? g.spray[1] - g.spray[0] : 0;
        if (!nl && !ns) return;
        const e = lay.get(g.name) || {},
          p = mk({
            id: 'dress-' + g.name,
            name: g.name,
            kind: g.hang != null ? 'hanging' : 'dress',
            species: e.crop || e.kind || 'dress',
            src: 'dress',
            tags: [e.kind || 'dress'],
            root: Array.from(g.at),
            tris: cnt.get(i) || 0,
            height: 0.5,
            radius: 0.4,
            top: g.at[1] + 0.5,
            _p: Float32Array.from(g.at),
          });
        if (nl && leaf) {
          measure(p, leaf.geometry, g.leaf[0], g.leaf[1]);
          p._m.push([keyOf(leaf), g.leaf[0], g.leaf[1]]);
        }
        for (let k = 0; k < ns; k++) p._s.push([rec, g.spray[0] + k]);
      });
    }
  }
  let index = null;
  const where = (k) => {
    if (!index) {
      index = new Map();
      st.parts.forEach((p, i) => {
        const q = keyOf(p);
        if (q && !index.has(q)) index.set(q, i);
      });
    }
    return index.get(k);
  };
  const setParts = (a) => {
    st.parts = a;
    index = null;
  };
  const cutMask = new Map(),
    cutI = new Map();
  let cur = null;
  const swapPart = (i, change) => {
    const p = st.parts[i],
      q = {
        ...p,
        ...change,
        atWas: p.atWas || (p.atNew ? undefined : p),
        atEdit: cur.made.includes(p) ? undefined : 1,
      };
    st.parts[i] = q;
    return q;
  };
  const maskOf = (k, n) => {
    let m = cutMask.get(k);
    if (!m) cutMask.set(k, (m = new Uint8Array(n)));
    return m;
  };
  const hideOne = (rec, k) => {
    const B = rec.sprays,
      A = rec.leaves,
      b = k * 16,
      f = B[b + 8],
      n = B[b + 9];
    if (!n || rec.hidden?.[k]) return 0;
    (rec.hidden ||= new Uint8Array(B.length / 16))[k] = 1;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      A[i + 3] = 0;
      A[i + 7] = 0;
    }
    if (cur) cur.leaves += n;
    return n;
  };
  const flush = () => {
    for (const [k, m] of cutMask) {
      const i = where(k);
      if (i == null) continue;
      const g = st.parts[i].geometry,
        I = g.index,
        J = new Uint32Array(I.length);
      let n = 0;
      for (let t = 0; t < I.length; t += 3)
        if (!m[I[t]]) {
          J[n++] = I[t];
          J[n++] = I[t + 1];
          J[n++] = I[t + 2];
        }
      if (n < I.length) {
        cur.removed += (I.length - n) / 3;
        const ch = { geometry: { ...g, index: n ? J.slice(0, n) : new Uint32Array(3) } },
          S0 = st.parts[i].hrBloomSpans;
        if (S0?.length && S0[S0.length - 1][1] === I.length) {
          let w = 0;
          ch.hrBloomSpans = [];
          for (const sp of S0) {
            const a = w;
            for (let t = sp[0]; t < sp[1]; t += 3) if (!m[I[t]]) w += 3;
            if (w > a) ch.hrBloomSpans.push([a, w, ...sp.slice(2)]);
          }
        }
        swapPart(i, ch);
      }
    }
    cutMask.clear();
    for (const [k, gone] of cutI) {
      const i = where(k);
      if (i == null) continue;
      const p = st.parts[i],
        M = p.instances,
        O = new Float32Array(M.length);
      let n = 0;
      for (let j = 0; j < M.length / 16; j++)
        if (!gone.has(j)) {
          O.set(M.subarray(j * 16, j * 16 + 16), n);
          n += 16;
        }
      cur.removed += (gone.size * p.geometry.index.length) / 3;
      if (n) {
        const B = O.slice(0, n),
          map = new Int32Array(M.length / 16);
        let w = 0;
        for (let j = 0; j < map.length; j++) map[j] = gone.has(j) ? -1 : w++;
        for (const q of plants)
          for (const e of q._i)
            if (e[0] === k) {
              e[0] = B;
              e[1] = map[e[1]];
            }
        const L = Find.ledgerOf(p),
          q = swapPart(i, { instances: B });
        index = null;
        if (L && L.n === map.length) {
          const L2 = { ...L, n: w, list: L.list.filter((_, j) => map[j] >= 0) };
          if (q.hrLedger) q.hrLedger = L2;
          Find.noteLedger?.(q, L2);
        }
      } else swapPart(i, { geometry: { ...p.geometry, index: new Uint32Array(3) } });
    }
    cutI.clear();
  };
  const remove = (L, o = {}) => {
    const r0 = cur.removed;
    const one = (p) => {
      if (!p || p.dead) return;
      p.dead = true;
      cur.gone.push(p.name);
      for (const [k, a, b] of p._m) {
        const i = where(k);
        if (i == null) continue;
        const q = st.parts[i];
        if (o.wood === false && isWood(q)) continue;
        maskOf(k, q.geometry.position.length / 3).fill(1, a, b);
      }
      for (const [k, j] of p._i) {
        const i = where(k);
        if (i == null || j < 0) continue;
        if (o.wood === false && isWood(st.parts[i])) continue;
        let s = cutI.get(k);
        if (!s) cutI.set(k, (s = new Set()));
        s.add(j);
      }
      for (const [rec, k] of p._s) hideOne(rec, k);
      if (o.guests !== false) for (const g of p.guests) one(g);
    };
    for (const p of list(L)) one(p);
    flush();
    return cur.removed - r0;
  };
  const trisIn = (g, spans) => {
    const I = g.index,
      out = [];
    spans = spans.slice().sort((a, b) => a[1] - b[1]);
    const nv = g.position.length / 3,
      m = new Uint8Array(nv);
    for (const [, a, b] of spans) m.fill(1, a, b);
    for (let t = 0; t < I.length; t += 3) if (m[I[t]]) out.push(I[t], I[t + 1], I[t + 2]);
    return out;
  };
  const byKey = (p) => {
    const M = new Map();
    for (const s of p._m) {
      let L = M.get(s[0]);
      if (!L) M.set(s[0], (L = []));
      L.push(s);
    }
    return M;
  };
  const occR = E.occl?.resp?.get('leaf'),
    OS = occR?.wrap ? await opt('focus/foliage/skin/occl-shade.js') : null,
    coded = new Map();
  if (OS)
    for (const q of S.coded || [])
      if (q.occlCoded && q.geometry?.color) coded.set(q.geometry.position, q.geometry.color);
  const OT =
    OS &&
    (occR.atTabs ||= (() => {
      const N = 1024,
        mk = (f) => occR.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => f(c, i / N)));
      return {
        log: mk((c, x) => c.fromU(OS.decode(x))),
        plain: mk((c, x) => c.log(x)),
        toC: mk((c, x) => c.toC((x - 0.5) * 6)),
        enc: mk((c, x) => OS.encode(c.toU((x - 0.5) * 6))),
      };
    })());
  const q10 = (v) => (Math.min(1, Math.max(0, v)) * 1024 + 0.5) | 0,
    q6 = (l) => q10(l / 6 + 0.5);
  const carry = (q, I, g, w = 0) => {
    const C = OT && q.occlCoded && q.mat === 'leaf' && coded.get(q.geometry.position);
    if (!C || !g.color || !g.extra) return g;
    const nv = q.geometry.position.length / 3,
      seen = new Uint8Array(nv),
      n = g.position.length / 3,
      gain = new Float32Array(n);
    let m = 0;
    for (let i = 0; i < I.length; i++) {
      const v = I[i];
      if (seen[v]) continue;
      seen[v] = 1;
      const k = OS.classOf(g.extra, m),
        l = OT.log[k][q10(C[v * 4 + 3] + w / 5)];
      if (w) g.color[m * 4 + 3] = OT.toC[k][q6(l)];
      gain[m++] = l - OT.plain[k][q10(g.color[m * 4 + 3])];
    }
    g.atGain = gain;
    return g;
  };
  const geo = (p) => {
    const out = [];
    for (const [k, L] of byKey(p)) {
      const i = where(k);
      if (i == null) continue;
      const q = st.parts[i],
        I = trisIn(q.geometry, L);
      if (I.length) out.push({ mat: q.mat, part: q, geometry: carry(q, I, extract(q.geometry, I)) });
    }
    for (const [k, j] of p._i) {
      const i = where(k);
      if (i == null || j < 0) continue;
      const q = st.parts[i],
        I = q.geometry.index;
      const M = q.instances,
        o = j * 16,
        g = carry(q, I, extract(q.geometry, I, M, o), M[o + 15]);
      if (g.wind && M[o + 12]) {
        const ph = M[o + 12] * 0.492;
        for (let v = 1; v < g.wind.length; v += 4) {
          const w = g.wind[v] + ph;
          g.wind[v] = w - Math.floor(w);
        }
      }
      out.push({ mat: q.mat, part: q, geometry: g });
    }
    return out;
  };
  st.gains = new Map();
  st.regain = (pos, g) => {
    const G = st.gains.get(pos);
    if (!G || !g.color || g.color.length >> 2 !== G.length) return null;
    const C = g.color.slice();
    for (let i = 0; i < G.length; i++) C[i * 4 + 3] = Math.min(1, Math.max(0, C[i * 4 + 3] + G[i]));
    return C;
  };
  const trim = (p, test) => {
    const r0 = cur.removed;
    for (const [k, L] of byKey(p)) {
      const i = where(k);
      if (i == null) continue;
      const g = st.parts[i].geometry,
        P = g.position,
        nv = P.length / 3;
      const own = new Uint8Array(nv);
      for (const [, a, b] of L) own.fill(1, a, b);
      const R = runs(g);
      for (let r = 0; r < R.n; r++) {
        const a = R.V0[r],
          b = R.V1[r];
        if (!own[a]) continue;
        let x = 0,
          y = 0,
          z = 0;
        const n = b - a + 1,
          s = Math.max(1, n >> 5);
        let c = 0;
        for (let v = a; v <= b; v += s) {
          x += P[v * 3];
          y += P[v * 3 + 1];
          z += P[v * 3 + 2];
          c++;
        }
        if (test(x / c, y / c, z / c, g, a, b)) maskOf(k, nv).fill(1, a, b + 1);
      }
    }
    p._i = p._i.filter((e) => {
      const [k, j] = e,
        i = where(k);
      if (i == null || j < 0) return true;
      const q = st.parts[i],
        P = q.geometry.position,
        M = q.instances,
        o = j * 16,
        n = P.length / 3,
        s = Math.max(1, n >> 5);
      let x = 0,
        y = 0,
        z = 0,
        c = 0;
      for (let v = 0; v < n; v += s) {
        x += P[v * 3];
        y += P[v * 3 + 1];
        z += P[v * 3 + 2];
        c++;
      }
      x /= c;
      y /= c;
      z /= c;
      if (
        !test(
          M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3],
          M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7],
          M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11],
          q.geometry,
          0,
          n - 1,
        )
      )
        return true;
      let d = cutI.get(k);
      if (!d) cutI.set(k, (d = new Set()));
      d.add(j);
      return false;
    });
    flush();
    return cur.removed - r0;
  };
  const pts = (p) => p._p || G.pts(p._g);
  const GROUPS = Lib.GROUPS || {};
  const kindIs = (K, p) =>
    list(K).some(
      (k) =>
        k === '*' ||
        k === 'all' ||
        k === p.kind ||
        k === p.species ||
        k === p.taxon ||
        k === p.family ||
        GROUPS[k]?.includes(p.kind),
    );
  const find = (o = {}) => {
    if (typeof o === 'function') o = { where: o };
    const out = [],
      V = o.shot && cam(o.shot);
    for (const p of plants) {
      if (p.dead && !o.dead) continue;
      if (o.id != null && !list(o.id).includes(p.id)) continue;
      if (o.name != null && !(o.name instanceof RegExp ? o.name.test(p.name) : list(o.name).includes(p.name))) continue;
      if (p.patch && !o.all && o.id == null) continue;
      if (o.kind != null && !kindIs(o.kind, p)) continue;
      if (o.species != null && !kindIs(o.species, p)) continue;
      if (o.src != null && !list(o.src).includes(p.src)) continue;
      if (o.tag != null && !list(o.tag).some((t) => p.tags.includes(t))) continue;
      const [x, y, z] = p.root;
      if (o.in && (x < o.in[0] || z < o.in[1] || x > o.in[2] || z > o.in[3])) continue;
      if (o.height && (p.height < o.height[0] || p.height > o.height[1])) continue;
      if (o.near) {
        const d = Math.hypot(x - o.near[0], z - o.near[o.near.length - 1]);
        if (d > (o.r ?? 1)) continue;
        p.d = d;
      }
      if (V && !V.sees(x, y + p.height * 0.6, z, o.pad ?? 0.1) && !V.sees(x, y, z, o.pad ?? 0.1)) continue;
      if (o.where && !o.where(p)) continue;
      out.push(p);
    }
    if (o.near) out.sort((a, b) => a.d - b.d);
    return out;
  };
  const recs = [];
  for (const rec of E.canopyRecs || []) {
    if (!rec?.sprays || !rec.leaves) continue;
    recs.push([
      rec,
      rec.hrCanopySpans
        ? 'heir'
        : rec === E.coverEdge?.rec
          ? 'cover'
          : E.hrDress?.rec && rec.sprays === E.hrDress.rec.sprays
            ? 'dress'
            : rec.hrCanopy || rec.veil
              ? 'canopy'
              : 'house',
    ]);
    if (rec.tail?.sprays) recs.push([rec.tail, 'climb']);
  }
  const ofSpray = (rec, kind, k) => {
    if (kind !== 'heir') return kind;
    for (const n in rec.hrCanopySpans) {
      const s = rec.hrCanopySpans[n];
      if (k >= s[0] && k < s[1]) return n;
    }
    return 'canopy';
  };
  const sprays = (test, o = {}) => {
    const out = [],
      want = o.of && list(o.of);
    for (const [rec, kind] of recs) {
      if (want && kind !== 'heir' && !want.includes(kind)) continue;
      if (want && kind === 'heir' && !want.some((w) => w in rec.hrCanopySpans)) continue;
      const B = rec.sprays,
        A = rec.leaves;
      for (let k = 0, ns = B.length / 16; k < ns; k++) {
        const b = k * 16,
          n = B[b + 9];
        if (!n || rec.hidden?.[k]) continue;
        const of = ofSpray(rec, kind, k);
        if (want && !want.includes(of)) continue;
        const x = (B[b] + B[b + 4]) / 2,
          y = (B[b + 1] + B[b + 5]) / 2,
          z = (B[b + 2] + B[b + 6]) / 2;
        const s = {
          rec,
          k,
          of,
          n,
          c: [x, y, z],
          a: [B[b], B[b + 1], B[b + 2]],
          b: [B[b + 4], B[b + 5], B[b + 6]],
          parent: B[b + 10],
        };
        if (test && !test(x, y, z, s)) continue;
        let area = 0;
        for (let j = 0, f = B[b + 8]; j < n; j++) {
          const i = (f + j) * 16;
          if (A[i + 12] <= 5) area += A[i + 3] * A[i + 7] * 0.65;
        }
        s.area = area;
        out.push(s);
      }
    }
    return out;
  };
  const hide = (L, o = {}) => {
    let n = 0;
    const by = new Map();
    for (const s of list(L)) {
      let q = by.get(s.rec);
      if (!q) by.set(s.rec, (q = new Set()));
      q.add(s.k);
    }
    for (const [rec, q] of by) {
      const B = rec.sprays;
      for (let k = 0, ns = B.length / 16; k < ns; k++) {
        const par = B[k * 16 + 10];
        if (!q.has(k) && o.kids !== false && par >= 0 && par < k && q.has(par)) q.add(k);
        if (q.has(k)) n += hideOne(rec, k);
      }
    }
    return n;
  };
  const room = (L, o = {}) => {
    const rec = (E.canopyRecs || []).find((r) => r?.hrCanopySpans);
    if (!rec || !Guests) return null;
    const had = rec.hidden,
      rep = Guests.makeRoom(
        rec,
        Guests.survey(list(L).filter((p) => p.geometry && !p.instances)),
        rec.hrCanopySpans,
        o,
      );
    if (had && rec.hidden !== had) for (let k = 0; k < had.length; k++) rec.hidden[k] |= had[k];
    cur.leaves += rep.leaves || 0;
    return rep;
  };
  const SUN = Array.from(Light.SUN_DIR),
    wells = Veil?.wells ? Veil.wells() : [],
    Vs = SM ? SM.toVolumes(wells) : [];
  const wellD = (x, y, z) => {
    let d = 9;
    for (const V of Vs) {
      const q = SM.volD(V, x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
  const along = (o, x, y, z) => (x - o.at[0]) * SUN[0] + (y - o.at[1]) * SUN[1] + (z - o.at[2]) * SUN[2];
  const sunD = (x, y, z) => {
    let d = Site?.floorSunD ? Site.floorSunD(x, y, z) : 9;
    for (const o of Light.OPENINGS) {
      const from = o.site ? -0.1 : o.clear ? o.clear[0] * 0.6 : 0.6;
      if (along(o, x, y, z) < from) continue;
      const q = Light.openD(o, x, y, z, 0);
      if (q < d) d = q;
    }
    return d;
  };
  const litD = (x, y, z) => Light.openingsD(x, y, z, 0),
    clearD = (x, y, z) => TL.sightlineDist(x, y, z);
  const ps = Perch?.SITES?.[0],
    ST = ps?.opts?.stage,
    O = ST?.o || [0.8, 0.84, 3.5],
    pc = ST?.c ?? 1,
    psn = ST?.s ?? 0;
  const perch = {
    o: O.slice(),
    site: ps,
    world: (a, h, b) => [O[0] + pc * a + psn * b, O[1] + h, O[2] - psn * a + pc * b],
    local: (x, y, z) => {
      const a = x - O[0],
        b = z - O[2];
      return [pc * a - psn * b, y - O[1], psn * a + pc * b];
    },
  };
  const pv = (ps?.also || []).map((v) =>
    v.center
      ? [2, capD(v.center, v.center, v.radius)]
      : [
          v.a && ps.eye && Math.hypot(v.a[0] - ps.eye[0], v.a[2] - ps.eye[2]) < 0.1 ? 3 : 2,
          capD(v.a, v.b, v.radius, v.radius1 ?? v.radius),
        ],
  );
  pv.push([
    4,
    capD(
      [O[0] + SUN[0] * 0.1, O[1] + 0.03 + SUN[1] * 0.1, O[2] + SUN[2] * 0.1],
      [O[0] + SUN[0] * 6, O[1] + 0.03 + SUN[1] * 6, O[2] + SUN[2] * 6],
      0.22,
    ),
  ]);
  let EV = null;
  const drop = Site ? { ...Site.EVENT, space: () => (EV ||= Site.eventSpace(E, cams('drop'))) } : null;
  const eventHit = (x, y, z) => {
    if (z > -9) {
      if (Math.abs(x - O[0]) > 7 || Math.abs(z - O[2]) > 7) return 0;
      for (const [k, f] of pv) if (f(x, y, z) < 0) return k;
      return 0;
    }
    if (!drop) return 0;
    const S2 = drop.space();
    return S2.near(x, z, 1.5) || y > 1.2 ? S2.hit(x, y, z) : 0;
  };
  const paths = SH.map((s) => capD(cam(s.name, 0).E, cam(s.name, 1).E, 0.6));
  const lens = (x, y, z) => paths.some((f) => f(x, y, z) < 0);
  const bad = (x, y, z) => wellD(x, y, z) < 0 || eventHit(x, y, z) !== 0 || lens(x, y, z);
  let F = null;
  const ground = (x, z) => {
    if (Site && z < Site.WING.z1) {
      F ||= Site.survey(st.parts, (a, b) => G.ground(a, b));
      return F.h(x, z);
    }
    return G.ground(x, z);
  };
  const names = (v) =>
    v == null || v === ''
      ? null
      : new Set(
          String(v)
            .split(',')
            .map((s) => s.trim()),
        );
  st.api = (fam, tune) => {
    cur = { fam, removed: 0, added: 0, leaves: 0, gone: [], made: [], notes: {} };
    const C = cur;
    const dropN = names(tune.atdrop),
      keepN = names(tune.atkeep),
      seen = new Map(),
      reg = (E.atPieces ||= []);
    const note = (name, o) => {
      let r = seen.get(name);
      if (!r) {
        r = { name, fam };
        seen.set(name, r);
        reg.push(r);
      }
      return Object.assign(r, o);
    };
    const H = {
      fam,
      tune,
      engine: E,
      garden: G,
      shots: SH.map((s) => ({ name: s.name, t0: s.t0, t1: s.t1 })),
      get parts() {
        return st.parts;
      },
      set parts(a) {
        setParts(a);
      },
      get plants() {
        return plants.filter((p) => !p.dead && !p.patch);
      },
      on(name, def = true) {
        const k = tune['atp_' + name];
        let on = !!def;
        if (keepN) on = keepN.has(name);
        if (dropN?.has(name)) on = false;
        if (k != null) on = +k !== 0;
        note(name, { set: 'heir', on });
        return on;
      },
      find,
      near: (x, z, o = {}) => find({ r: 0.6, ...o, near: [x, z] })[0] || null,
      remove,
      trim,
      geo,
      pts,
      sprays,
      hide,
      room,
      add(name, g, o = {}) {
        const { kind = 'fern', root, wind, ...more } = o;
        const L = Array.isArray(g) ? g : [g.geometry ? g : { geometry: g }];
        let r = root;
        if (!r) {
          const P = L[0].geometry.position;
          let lo = 1e9,
            x = 0,
            z = 0;
          for (let i = 0; i < P.length; i += 3) {
            x += P[i];
            z += P[i + 2];
            if (P[i + 1] < lo) lo = P[i + 1];
          }
          r = [x / (P.length / 3), lo, z / (P.length / 3)];
        }
        note(name, { set: 'heir', on: true, kind, root: r.map((v) => +(+v).toFixed(2)) });
        const out = L.map((q, i) => {
          const { geometry, name: _, ...f } = q;
          let G2 = geometry;
          for (const [c, fill] of [
            ['color', 0.8],
            ['wind', 0],
            ['uv', 0],
          ]) {
            const A = G2[c];
            if (!A) continue;
            for (let j = 0; j < A.length; j++)
              if (!Number.isFinite(A[j])) {
                A[j] = c === 'color' && j % 4 < 3 ? 0.05 : fill;
                C.fixed = (C.fixed || 0) + 1;
              }
          }
          if (wind === 'raw' && G2.wind) G2 = { ...G2, wind: Float32Array.from(G2.wind) };
          if (G2.atGain != null) {
            const { atGain: gain, ...rest } = G2;
            G2 = rest;
            if (OT && G2.color && G2.extra && (f.mat || more.mat || 'leaf') === 'leaf') {
              const n = G2.color.length >> 2,
                one = typeof gain === 'number';
              if (one || gain.length === n) {
                const D = new Float32Array(n);
                for (let v = 0; v < n; v++) {
                  const k = OS.classOf(G2.extra, v),
                    l = OT.plain[k][q10(G2.color[v * 4 + 3])],
                    d = one ? gain : gain[v];
                  D[v] = d ? OT.enc[k][q6(l + d)] - OT.enc[k][q6(l)] : 0;
                }
                st.gains.set(G2.position, D);
              }
            }
          }
          return added(`${fam}-${name}${i ? '-' + i : ''}`, G2, {
            ...f,
            ...more,
            hrPlant: { id: 'atelier-' + name, kind, species: name, root: Array.from(r) },
          });
        });
        if (wind === 'raw' && Anim)
          Anim.survey(
            out.map((q) =>
              Anim.moves && !Anim.moves(q) && q.geometry.wind ? { mat: 'leaf', geometry: q.geometry } : q,
            ),
          );
        for (const q of out) {
          st.parts.push(q);
          C.made.push(q);
        }
        index = null;
        return Array.isArray(g) ? out : out[0];
      },
      edit(part, change) {
        const i = st.parts.indexOf(part);
        if (i < 0) throw new Error('edit: part not in H.parts');
        const q = swapPart(i, change);
        index = null;
        return q;
      },
      cam,
      cams,
      ground,
      plantable: (x, z, pad) => Wd.plantable(x, z, pad),
      waterD: (x, z) => Wd.waterD(x, z),
      roomAt: (x, y, z, iron) => Wd.roomAt(x, y, z, iron),
      floor: () => (F ||= Site.survey(st.parts, (a, b) => G.ground(a, b))),
      site: Site,
      sun: SUN,
      openings: Light.OPENINGS,
      wells,
      wellD,
      sunD,
      litD,
      clearD,
      eventHit,
      bad,
      perch,
      drop,
      note(k, v) {
        C.notes[k] = v;
      },
    };
    return {
      H,
      C,
      done(out) {
        if (Array.isArray(out) && out !== st.parts) {
          const have = new Set(out);
          setParts([...out, ...C.made.filter((q) => !have.has(q))]);
        }
        flush();
        return st.parts;
      },
    };
  };
  st.all = plants;
  st.check = { wellD, eventHit, lens };
  st.cams = cams;
  st.cam = cam;
  st.shots = SH;
  st.sprays = sprays;
  return st;
}

async function run(parts, ctx, Q) {
  const E = ctx.engine,
    t = E.options?.tune || {},
    jobs = (Q.after || []).splice(0).sort((a, b) => a.order - b.order);
  if (!jobs.length || +t.atafter === 0) return parts;
  const report = (E.atAfter = { fams: {} }),
    t0 = performance.now(),
    made = new Map();
  if (!E.atSwap) {
    const fitSun = (await opt('../engine/shadows/fit.js'))?.fitSun;
    E.atSwap = { jobs: Q.jobs, fitSun, was: null };
  }
  if (!Q.fitSun) Q.fitSun = E.atSwap.fitSun;
  const was0 = E.atSwap.was;
  E.atSwap.was = parts;
  let out = parts;
  try {
    Q.afterS.coded = parts;
    let ST = null;
    out = await plainAll(async (seen, c) => {
      const st = (ST = await open(seen, c, Q.afterS));
      report.openMs = Math.round(performance.now() - t0);
      for (const j of jobs) {
        const a = performance.now(),
          before = st.parts.slice(),
          had = new Set(before);
        const { H, C, done } = st.api(j.name, { ...t, ...(j.tune || {}) });
        try {
          done(await j.fn(st.parts, { ...c, fol: E.fol7?.k, hr: H }));
        } catch (e) {
          console.warn(`atelier ${j.name}.after: ` + (e.stack || e));
          C.error = String(e.stack || e);
          st.parts = before;
          if (t.hstrict || t.atstrict) E.atAfterError = C.error;
        }
        const kept = new Set(st.parts),
          old = new Set();
        let lost = 0,
          back = 0;
        for (const p of before) if (p.atNew && !kept.has(p)) old.add(p.geometry?.position);
        for (const p of before) if (!kept.has(p)) lost += trisOf(p);
        for (const p of st.parts) {
          if (had.has(p)) continue;
          if (p.atNew && !p.atWas && !p.atEdit && !old.has(p.geometry?.position)) {
            p.hrFol = 'atelier_' + j.name;
            made.set(p.geometry.position, j.name);
            C.added += trisOf(p);
            if (!p.instances) {
              const P = p.geometry.position,
                n = P.length / 3,
                s = Math.max(1, (n / 400) | 0);
              let m = 0,
                w = 0,
                e = 0,
                l = 0;
              for (let v = 0; v < n; v += s) {
                const x = P[v * 3],
                  y = P[v * 3 + 1],
                  z = P[v * 3 + 2];
                m++;
                if (st.check.wellD(x, y, z) < 0) w++;
                if (st.check.eventHit(x, y, z)) e++;
                if (st.check.lens(x, y, z)) l++;
              }
              if (w || e || l)
                (C.hits ||= {})[p.name] = {
                  well: +(w / m).toFixed(3),
                  event: +(e / m).toFixed(3),
                  lens: +(l / m).toFixed(3),
                };
            }
          } else back += trisOf(p);
        }
        report.fams[j.name] = {
          ms: Math.round(performance.now() - a),
          added: Math.round(C.added),
          removed: Math.round(Math.max(0, lost - back)),
          leaves: C.leaves,
          gone: C.gone.slice(0, 60),
          ...(C.hits ? { hits: C.hits } : {}),
          ...(C.fixed ? { fixed: C.fixed } : {}),
          ...(Object.keys(C.notes).length ? { notes: C.notes } : {}),
          ...(C.error ? { error: C.error } : {}),
        };
        if (E.fol7) E.fol7.stats[j.name + '.after'] = report.fams[j.name].ms;
      }
      return st.parts;
    })(parts, ctx);
    if (ST?.gains.size)
      out = out.map((p) => {
        const g = p.geometry;
        if (!p.occlCoded || !g || !ST.gains.has(g.position)) return p;
        for (const m of E.hrFol?.made?.values() || []) {
          try {
            const o = m.object?.(p, { name: p.name, geometry: g, instances: p.instances, material: null }, E);
            if (o?.geometry?.color && o.geometry.color !== g.color) return p;
          } catch {}
        }
        const C = ST.regain(g.position, g);
        return C ? { ...p, geometry: { ...g, color: C } } : p;
      });
  } catch (e) {
    console.warn('atelier after: ' + (e.stack || e));
    report.error = String(e.stack || e);
    E.atAfterError = report.error;
    out = parts;
  }
  E.atSwap.was = was0 || parts;
  if (!Q.was) Q.was = parts;
  const F = E.hrFol;
  if (made.size && F) {
    try {
      const { after } = await imp('heir/plant/foliage.js');
      const mine = [],
        at = [];
      out.forEach((p, i) => {
        if (p.atNew && made.has(p.geometry?.position)) {
          mine.push(p);
          at.push(i);
        }
      });
      const keep = { done: F.done, stats: { ...F.stats } };
      F.done = false;
      const tag = mine.map((p, i) => ({ ...p, atI: i }));
      const cut = t.hrfol_cut,
        skip = tag.filter((p) => p.atKeepWells),
        go = tag.filter((p) => !p.atKeepWells);
      let res = await after(go, ctx);
      if (skip.length) {
        F.done = false;
        E.options.tune.hrfol_cut = 0;
        try {
          res = res.concat(await after(skip, ctx));
        } finally {
          if (cut === undefined) delete E.options.tune.hrfol_cut;
          else E.options.tune.hrfol_cut = cut;
        }
      }
      report.wells = F.stats.wells;
      F.done = keep.done;
      Object.assign(F.stats, keep.stats);
      const by = new Map(res.map((p) => [p.atI, p]));
      out = out.slice();
      at.forEach((i, k) => {
        const p = by.get(k);
        if (p) delete p.atI;
        out[i] = p || null;
      });
      out = out.filter(Boolean);
    } catch (e) {
      console.warn('atelier finish: ' + (e.stack || e));
      F.done = true;
    }
  }
  report.ms = Math.round(performance.now() - t0);
  Object.assign(Q.afterS, { G: null, more: [], coded: null });
  Q.afterS = null;
  E.loadLog?.push('atelier.after: ' + JSON.stringify(report));
  return out;
}
