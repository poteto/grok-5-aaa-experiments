const G = globalThis;
const C = G.__cfg || {};
const off = (v) => v === false || v === 0 || v === 'off' || v === 'false';
const fixed = () => {
  const c = G.__cfg || {};
  if (c.q != null && isFinite(+c.q)) return +c.q;
  if (c.budget?.q != null) return +c.budget.q;
  try {
    const u = new URLSearchParams(G.location?.search || '');
    if (u.has('q') && isFinite(+u.get('q'))) return +u.get('q');
  } catch {}
  return null;
};
const clamp = (v) => Math.min(1, Math.max(0, +v || 0));
const lod = () => G[Symbol.for('of.lod')];

const WORKER = typeof WorkerGlobalScope !== 'undefined' && G instanceof WorkerGlobalScope;
const KINDS = ['mesh', 'levels', 'displace', 'build', 'chunks', 'instances'];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isMesh = (m) => isObj(m) && !!(m.positions || (m.v && m.i));
const kindOf = (s) => KINDS.find((k) => s[k] != null);
const triN = (m) => {
  const g = m?.mesh?.positions || m?.mesh?.v ? m.mesh : m;
  return ((g?.indices || g?.i)?.length || 0) / 3;
};
const CAP = 4e6,
  OLD = [400000, 900000];

const SHOTS = { wide: [0.3, 0], lock: [0.1, 0], work: [1.3, 0.8], close: [1, 0.5], 'work-2': [1.1, 0.8] };
const NEAR = 0.5;
const VIEW = [0.8e6, 4e6];
const errPair = (r) =>
  typeof r === 'number' && r > 0 ? [1, r] : Array.isArray(r) && r[0] > 0 && r[1] > 0 ? [+r[0], +r[1]] : null;
const ownErr = (r, shot) => (r == null ? null : isObj(r) ? errPair(r[shot] ?? r['*'] ?? r.default) : errPair(r));
const errLow = (r, shot) => {
  const o = ownErr(r, shot);
  return Math.min(1, o ? Math.min(...o) : NEAR);
};
const curve = (a, b, q) => (q <= 0 ? a : q >= 1 ? b : a * Math.pow(b / a, q));

const rangeOf = (r) =>
  typeof r === 'number' && r > 0
    ? [r, r * 2]
    : Array.isArray(r) && r[0] >= 0 && r[1] >= 0 && (r[0] > 0 || r[1] > 0)
      ? [+r[0], +r[1]]
      : null;
const rangeAt = (r, q) => (r[0] > 0 && r[1] > 0 ? curve(r[0], r[1], q) : r[0] + (r[1] - r[0]) * q);

const elast = (w) =>
  w === false ? [1, 1] : typeof w === 'number' && w > 0 && w !== 1 ? [1, Math.pow(0.5, w)] : undefined;
const spec = (s) => ({
  part: String(s.dq),
  e: s.dqErr ?? s.qErr ?? elast(s.elastic),
  free: s.nearCap === false || s.elastic === false,
  subj: !!s.subject,
  r: rangeOf(s.dqRange ?? s.range),
  shots: Array.isArray(s.shots) ? s.shots : null,
});

function uncap(s) {
  if (s.dqCap != null) {
    s.maxTriangles = s.dqCap;
    return;
  }
  if (!OLD.includes(s.maxTriangles) || (s.kind || kindOf(s)) !== 'levels') return;
  let n = 0;
  for (const l of s.levels || []) n += triN(l);
  if (n > s.maxTriangles) s.maxTriangles = Math.min(CAP, Math.ceil(n) + 1);
}

const gear = (x, up) =>
  (x.dq ?? up?.dq) && x.elastic !== false && /^(gear-|x13d(pack|helmet))/.test(x.group ?? up?.group ?? '');
const recast = (x, up) => {
  if (x.shadow === 'base' && !(x.add ?? up?.add) && gear(x, up)) x.shadow = 'coarse';
  return x;
};
function make() {
  const subs = [],
    reps = {},
    parts = {};
  const D = (G.__dq = {
    v: 2,
    on: !(off(C.denseGeo) || off(C.lod) || off(C.dense)),
    zoom: 6,
    q: 1,
    err: 0.5,
    parts,
    subs,
    reps,
    /*                                                               */
    has(part) {
      return D.on && !(C.denseOff && String(C.denseOff).split(',').includes(part));
    },
    /*                                                                                            */
    src(part, s, o = {}) {
      if (!s) return s;
      o ||= {};
      if (typeof s === 'function') s = { build: s };
      if (Array.isArray(s)) {
        if (
          s.length &&
          s.every(
            (x) =>
              isObj(x) &&
              (isMesh(x) || x.mesh?.positions || x.mesh?.v) &&
              !KINDS.some((k) => k !== 'mesh' && x[k] != null) &&
              (x.error != null || isMesh(x)),
          )
        )
          s = { levels: s };
        else return s.map((x) => D.src(part, x, o));
      }
      if (isMesh(s) && !kindOf(s)) s = { mesh: s };
      parts[part] = (parts[part] || 0) + 1;
      const tag = { dq: part };
      if (o.range) tag.dqRange = o.range;
      if (o.err != null) tag.dqErr = o.err;
      if (o.zoom != null) tag.dqZoom = o.zoom;
      if (o.cap != null) tag.dqCap = o.cap;
      const t = { zoom: D.zoom, ...s, ...tag };
      const lift = (x, up) => {
        if (o.zoom != null) x.zoom = o.zoom;
        else if (x.zoom == null) x.zoom = D.zoom;
        uncap(x);
        return recast(x, up);
      };
      lift(t);
      const ch = (c) => {
        if (!isObj(c)) return c;
        const x =
          isMesh(c) && !kindOf(c)
            ? { mesh: c, ...(c.bounds ? { bounds: c.bounds } : {}), ...(c.proxy ? { proxy: c.proxy } : {}) }
            : { ...c };
        const z = x.zoom;
        Object.assign(x, tag);
        lift(x, t);
        if (z == null && o.zoom == null) delete x.zoom;
        return x;
      };
      if (Array.isArray(s.chunks)) t.chunks = s.chunks.map(ch);
      else if (isObj(s.chunks)) t.chunks = Object.fromEntries(Object.entries(s.chunks).map(([k, c]) => [k, ch(c)]));
      hook();
      return t;
    },
    /*                                                              */
    listen(part, fn) {
      subs.push(fn);
      heard.add(part);
      tell(fn);
      if (mode || (rigid() && !WORKER)) settle();
    },
    /*                                                                               */
    report(part, fn) {
      reps[part] = fn;
      heard.add(part);
      if (mode || (rigid() && !WORKER)) settle();
    },
    set(q) {
      q = clamp(q);
      D.q = q;
      D.err = Math.pow(0.5, q);
      ver++;
      for (const f of subs)
        try {
          tell(f);
        } catch {}
      if (units.length) apply(lod()?.view);
    },
    /*                                                                             */
    errAt(shot = lod()?.view?.shot, q = D.q) {
      return curve(1, NEAR, clamp(q));
    },
    stats() {
      return count(false);
    },
  });
  /*                                                                   */
  function rigid() {
    if (C.lod?.rigid === false || lod()?.cfg?.rigid === false) return false;
    return !!(G.__lod?.rigid || lod()?.halves?.core?.rigid);
  }
  const soft = () => !!G.__lodSoft?.owns;
  const mine = (half) => D.on && !(half === 'core' ? rigid() : half === 'soft' && soft());
  const tell = (f) => f(D.q, D.err);
  const given = (part) => part === 'suit' && soft() && !!G.__lodSoft.listen;
  const ours = () => [...heard].filter((p) => !given(p));
  const lens = new Map();
  function ppuOf(shot) {
    if (lens.has(shot)) return lens.get(shot);
    let p = 1200;
    try {
      const X = lod().ctx,
        L = X.film.shots,
        cam = X.camAt || X.film.cameraAt;
      const f = (s) => 540 / Math.tan((cam(s.start + s.duration / 2).fovY * Math.PI) / 360);
      const s = L.find((s) => s.id === shot);
      p = s ? f(s) : Math.min(...L.map(f));
    } catch {
      return 1200;
    }
    lens.set(shot, p);
    return p;
  }
  /*                                                                                                */
  function prep(s, half) {
    if (!s?.dq || !mine(half)) return s;
    const S = spec(s);
    uncap(s);
    if (S.r) {
      const far = (Math.max(S.r[0], S.r[1]) / ppuOf(null)) * (s.bias || 1);
      if (s.far === 'last') s.far = s.add ? 'none' : 'base';
      s.farError = far;
      s.reach = Math.max(s.reach || 0, far * 8);
    }
    return s;
  }
  const per = (z, shot) => (isObj(z) ? +(z[shot] ?? z['*'] ?? z.all ?? 1) || 1 : z === false ? 1 : +z || 1);
  const zoomK = (s, shot) =>
    s.dqZoom != null ? per(s.dqZoom, shot) : isObj(s.zoom) ? per(s.zoom, shot) : Math.max(D.zoom, +s.zoom || 0);
  const keepK = (s, shot) => Math.max(zoomK(s, shot), 1.25 / errLow(s.dqErr ?? s.qErr ?? elast(s.elastic), shot));
  const heard = new Set(),
    adds = new Map();
  let byL = new Map(),
    trim = 1,
    zoomV = 1,
    list0 = null;
  let units = [],
    recs = [],
    ver = 0,
    seen = -1,
    shot = null,
    scanned = -1,
    shared = false,
    sharedS = false,
    mode = null,
    me = null,
    followed = null;
  const top = (L) => {
    let m = 0;
    for (const l of L || []) if (l && l.length > m) m = l.length;
    return m / 3;
  };
  const coreMax = (u) => {
    try {
      return u.type === 'chain'
        ? Math.max(top(u.lv), (u.pgMax || 0) / 3, u.R ? (u.max || 0) / 3 : 0)
        : u.type === 'cluster'
          ? u.h?.sourceTriangles || 0
          : (u.inst || []).reduce((a, k) => a + top(u.F.lv[k]), 0);
    } catch {
      return 0;
    }
  };
  function note(by, half, rec, S, max) {
    if (!rec) return;
    rec.dq = S.part;
    let r = by.get(rec);
    if (!r) {
      by.set(rec, (r = { rec, part: S.part, half, max: 0 }));
      recs.push(r);
    }
    r.max += max;
  }
  const farFor = (e, q, k, sh) => {
    const r = rangeAt(e.S.r, q);
    return r > 0 ? (r / ppuOf(sh)) * e.b0 * k : 0;
  };
  function add(half, u, S, t, i, more) {
    const e = (u.dqe ||= {
      half,
      u,
      S,
      t,
      b0: t.bias || 1,
      b1: t.bias,
      f0: t.farError,
      st: (((i * 0.618034) % 1) - 0.5) * 0.8,
      ...more,
    });
    units.push(e);
    return e;
  }
  function ladder(u) {
    if (u.type === 'chain')
      return {
        E: u.errors,
        T: u.lv.map((l) => (l ? l.length / 3 : 0)),
        first: u.first || 0,
        base: u.far?.length / 3 || 0,
      };
    if (u.type === 'cluster') {
      const n = u.h.sourceTriangles,
        E = [0],
        T = [n];
      let x = (u.errors?.[1] || 0.01) / 16;
      for (let i = 1; i < 6; i++, x *= 2) {
        E.push(x);
        T.push(n / 2 ** i);
      }
      return { E, T, first: 0, base: u.far?.length / 3 || 0 };
    }
    const F = u.F,
      k0 = u.inst?.[0];
    if (k0 == null) return null;
    const E = u.tie ? u.errors : F.shapes[F.R.shape[k0]].errors.map((x) => x * (F.SC[k0] || 1)),
      T = Array.from(E, () => 0);
    for (const k of u.inst)
      for (let l = 0; l < T.length; l++) {
        const L = F.lv[k];
        T[l] += (L[Math.min(L.length - 1, Math.max(l, F.first?.[k] < 127 ? F.first[k] : 0))]?.length || 0) / 3;
      }
    return { E, T, first: 0, base: u.far?.length / 3 || 0 };
  }
  const costAt = (e, k, f) => {
    const { E, T, first, base } = e.lad,
      n = E.length;
    if (f * k <= 1 || first >= n) return base;
    let l = 0;
    while (l + 1 < n && E[l + 1] * k <= 1) l++;
    return T[Math.max(l, first)] || 0;
  };
  function scan() {
    const R = lod();
    if (!R) return;
    units = [];
    recs = [];
    byL = new Map();
    adds.clear();
    scanned = R.sources.length;
    ver++;
    shared = rigid();
    sharedS = soft();
    const by = new Map(),
      got = new Set(),
      Ls = [];
    let i = 0;
    for (const I of R.ctx?.W?.instances || [])
      for (const a of Object.values(I.assets || {})) {
        const L = a?.a?.lod;
        if (L?.units && !got.has(L)) {
          got.add(L);
          Ls.push(L);
        }
      }
    const of = (u) => {
      if (u.dqe) return u.dqe.S;
      const m = marks.get(u.bias);
      if (m) {
        u.bias = m.b;
        return m.S;
      }
      return u.o?.dq ? { part: String(u.o.dq) } : null;
    };
    for (const L of Ls) {
      const ties = new Map(),
        mine = L.units.map(of);
      L.units.forEach((u, j) => {
        if (u.tie && mine[j] && !ties.has(u.tie)) ties.set(u.tie, mine[j]);
      });
      L.units.forEach((u, j) => {
        const own = mine[j],
          S = u.tie ? ties.get(u.tie) : own;
        if (!S) return;
        if (own) note(by, 'core', u.rec?.out, own, coreMax(u));
        if (!shared) {
          let lad = null;
          try {
            lad = ladder(u);
          } catch {}
          const e = add('core', u, S, u, u.tie ? 0 : i++, { L, lad });
          (byL.get(L) || byL.set(L, []).get(L)).push(e);
        }
      });
    }
    for (const r of R.halves?.soft?.recs || [])
      for (const u of r.units || [])
        if (u.src?.dq && u.opt) {
          const S = spec(u.src);
          note(by, 'soft', u.rec, S, top(u.idx));
          if (!sharedS)
            add('soft', u, S, u.opt, u.src.group != null ? 0 : i++, {
              r,
              lad: { E: u.errors, T: u.idx.map((l) => l.length / 3), first: 0, base: (u.farIdx?.length || 0) / 3 },
            });
        }
    for (const st of R.halves?.chars?.items || [])
      (st.R?.units || []).forEach((u, j) => {
        if (!u.src?.dq) return;
        const S = spec(u.src),
          L = (u.gi || []).slice(0, u.lv?.length);
        note(by, 'chars', st.rec?.[j], S, top(L));
        if (u.dqe?.at !== scanned) add('chars', u, S, u, u.group != null ? 0 : i++, { lad: null }).at = scanned;
      });
    settle();
  }
  /*                                                                            */
  function addsOf(sh) {
    if (adds.has(sh)) return adds.get(sh);
    let A = null;
    try {
      const R = lod(),
        X = R.ctx,
        si = X.film.shots.findIndex((s) => s.id === sh),
        s = X.film.shots[si];
      if (s && units.length) {
        const err = (R.cfg.error || 1) * (R.cfg.shotError?.[sh] || 1),
          cam = X.camAt || X.film.cameraAt,
          sets = [];
        for (const w of [0.2, 0.5, 0.8]) {
          const t = s.start + s.duration * w,
            c = cam(t),
            st = X.W.evaluate(X.W.fAt(t, si)),
            ppu = 540 / Math.tan((c.fovY * Math.PI) / 360);
          const fw = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
            fl = Math.hypot(...fw) || 1,
            set = [];
          for (const e of units) {
            if (!e.lad || (e.S.shots && !e.S.shots.includes(sh))) continue;
            const u = e.u;
            if (e.half === 'soft') {
              const px = u.dqpx?.[sh];
              if (u.held?.[sh]) set.push([e, u.held[sh] / (R.cfg.error || 1) / e.b0]);
              else if (px > 0 && isFinite(px)) set.push([e, 1 / px / err / e.b0]);
              continue;
            }
            for (const I of e.L.plan.users) {
              if (!st.vis[I.index] || (I.lodFor && I.lods[I.lodFor[si]] !== e.L.plan.model)) continue;
              const q = u.tie ? u.tie.sel : u.sel,
                H = u.tie ? u.tie.hold : u.hold;
              if (H?.[si]) {
                set.push([e, H[si] / (R.cfg.error || 1) / e.b0]);
                continue;
              }
              const m = st.root[I.index];
              if (!m) continue;
              const sc = Math.hypot(m[0], m[1], m[2]) || 1,
                d3 = [0, 1, 2].map((k) => m[k] * q[0] + m[4 + k] * q[1] + m[8 + k] * q[2] + m[12 + k] - c.position[k]);
              const d = Math.hypot(...d3),
                r = q[3] * sc,
                z = (d3[0] * fw[0] + d3[1] * fw[1] + d3[2] * fw[2]) / fl;
              if (z < -r || Math.sqrt(Math.max(0, d * d - z * z)) > ((Math.max(z, 0) * 540) / ppu) * 2 + r) continue;
              set.push([e, ppu / Math.max(d / sc - q[3], 0.02) / err / e.b0]);
            }
          }
          sets.push(set);
        }
        const extra = (q) => {
          let worst = 0;
          for (const set of sets) {
            let x = 0;
            for (const [e, k] of set) {
              const o = ownErr(e.S.e, sh),
                a = o ? o[0] : 1,
                b = o ? curve(o[0], o[1], q) : curve(1, NEAR, q);
              x +=
                costAt(e, k / b, e.S.r && isFinite(e.f0) ? farFor(e, q, b, sh) : e.f0) -
                costAt(e, k / a, e.S.r && isFinite(e.f0) ? farFor(e, 0, a, sh) : e.f0);
            }
            worst = Math.max(worst, x);
          }
          return worst;
        };
        A = [0.25, 0.5, 0.75, 1].map((q) => Math.max(0, extra(q)));
      }
    } catch {}
    adds.set(sh, A);
    return A;
  }
  /*                                                                                                 */
  function inView(view, list, z) {
    const R = lod(),
      cam = R.frame?.camera || {},
      fw = view.fwd,
      rt = cam.right,
      up = cam.up,
      eye = view.eye,
      err = R.cfg.error || 1,
      out = [];
    const ty = view.tanY,
      tx = ty * (view.aspect || 16 / 9);
    const seen = (x, y, w, r) => {
      if (!fw || !rt || !up) return 1;
      const d = x * fw[0] + y * fw[1] + w * fw[2];
      if (d < -r * 1.5) return 0;
      const dd = Math.max(d, 0),
        a = Math.abs(x * rt[0] + y * rt[1] + w * rt[2]) - dd * tx - r,
        b = Math.abs(x * up[0] + y * up[1] + w * up[2]) - dd * ty - r;
      const o = Math.max(a, b, -d - r);
      return o <= 0 ? 1 : Math.max(0, 1 - o / (dd * ty * 0.5 + r * 0.5 + 0.01));
    };
    const world = (m, q) =>
      m
        ? [
            m[0] * q[0] + m[4] * q[1] + m[8] * q[2] + m[12] - eye[0],
            m[1] * q[0] + m[5] * q[1] + m[9] * q[2] + m[13] - eye[1],
            m[2] * q[0] + m[6] * q[1] + m[10] * q[2] + m[14] - eye[2],
            Math.hypot(m[0], m[1], m[2]) || 1,
          ]
        : [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2], 1];
    const mat = (d, g) => {
      const ms = d.matrices;
      if (!ms) return null;
      if (ms.length === undefined) return ms[d.asset.groups?.[g]] || ms.root;
      return typeof ms[0] === 'number' ? ms : ms[g] || ms[0];
    };
    if (byL.size)
      for (const d of list || []) {
        const L = d.asset?.lod,
          E = L && byL.get(L);
        if (!E || d.visible === false) continue;
        for (const e of E) {
          if (!e.lad || e.S.free) continue;
          const u = e.u,
            T = u.tie,
            p = world(mat(d, u.g), u.sph),
            w = seen(p[0], p[1], p[2], u.sph[3] * p[3]);
          if (!w) continue;
          const H = T ? T.hold : u.hold,
            hk = H && view.shotIndex != null ? H[view.shotIndex] : 0;
          let k;
          if (hk) k = (hk * (z > 1.25 ? Math.round(z * 20) / 20 : 1)) / err;
          else {
            const q = T ? T.sel : u.sel,
              c = world(mat(d, T ? T.g : u.g), q);
            k = view.ppu / Math.max(Math.hypot(c[0], c[1], c[2]) / c[3] - q[3], 0.02) / err;
          }
          out.push(e, k / e.b0, w);
        }
      }
    const B = R.halves?.soft?.dqBound;
    if (B)
      for (const e of units) {
        if (e.half !== 'soft' || e.S.free) continue;
        const r = e.r,
          u = e.u;
        if (!r.bg || r.dead || !r.h?.visible) continue;
        B(r, u);
        const a = u.rec.at,
          x = a[0] - eye[0],
          y = a[1] - eye[1],
          w3 = a[2] - eye[2];
        let k = view.ppu / Math.max(Math.hypot(x, y, w3) - a[3], 0.02),
          w = seen(x, y, w3, a[3] * 1.1 + 0.05);
        const h = u.hold ? u.held[view.shot] : undefined;
        if (u.hold) {
          if (h !== undefined && !view.free) {
            const zz = u.lens[view.shot] / view.tanY;
            k = zz > 1.4 ? h * zz : h;
          } else if (h > k) k = h;
          w = 1;
        }
        if (w) out.push(e, (k * r.scale) / err / e.b0, w);
      }
    return out;
  }
  /*                                                                                                         */
  function trimFor(view, list, z) {
    if (!(z > 1.2)) return 1;
    const V = inView(view, list, z),
      n = V.length / 3;
    if (!n) return 1;
    const ramp = Math.min(1, Math.log(z / 1.2) / Math.log(2));
    const K = new Float64Array(n),
      F = new Float64Array(n),
      ref = new Float64Array(n),
      W = new Float64Array(n);
    let all = 0;
    for (let i = 0; i < n; i++) {
      const e = V[i * 3],
        k = V[i * 3 + 1],
        o = ownErr(e.S.e, view.shot);
      const a0 = o ? o[0] : 1;
      K[i] = k / a0;
      F[i] = e.f > 0 && e.S.r && isFinite(e.f0) ? farFor(e, e.qq, a0, view.shot) : e.f;
      W[i] = e.S.subj ? 0.5 : 1;
      ref[i] = costAt(
        e,
        k / z / (o ? o[0] : 1),
        e.S.r && isFinite(e.f0) ? farFor(e, 0, o ? o[0] : 1, view.shot) : e.f0,
      );
      all += Math.max(0, costAt(e, K[i], F[i]) - ref[i]) * V[i * 3 + 2];
    }
    const top = Math.min(all, VIEW[1]),
      cap = curve(Math.min(VIEW[0], Math.max(0.2e6, top / 2)), Math.max(top, 1), D.q) / Math.max(ramp, 0.05) ** 2;
    if (all <= cap * 1.001) return 1;
    const cost = (g) => {
      let s = 0;
      for (let i = 0; i < n; i++)
        s += Math.max(0, costAt(V[i * 3], K[i] / (1 + (g - 1) * W[i]), F[i]) - ref[i]) * V[i * 3 + 2];
      return s;
    };
    let lo = 0,
      hi = Math.log(Math.max(1.01, z));
    if (cost(Math.exp(hi)) <= cap)
      for (let i = 0; i < 14; i++) {
        const m = (lo + hi) / 2;
        if (cost(Math.exp(m)) > cap) lo = m;
        else hi = m;
      }
    return Math.exp(hi);
  }
  function apply(view, list = list0) {
    shot = view?.shot;
    seen = ver;
    for (const e of units) {
      const S = e.S;
      let q = D.q;
      q += e.st * q * (1 - q);
      const o = ownErr(S.e, shot),
        k = o ? curve(o[0], o[1], q) : curve(1, NEAR, q);
      let f = e.f0;
      if (S.r && isFinite(e.f0)) f = farFor(e, q, k, shot);
      if (S.shots && isFinite(e.f0) && shot != null && !S.shots.includes(shot)) f = 0;
      e.k = k;
      e.f = f;
      e.qq = q;
    }
    trim = 1;
    if (view)
      try {
        trim = trimFor(view, list, zoomV);
      } catch {
        trim = 1;
      }
    for (const e of units) {
      const S = e.S,
        t = e.t;
      let g = 1;
      if (trim > 1 && !S.free) {
        const o = ownErr(S.e, shot);
        g = Math.max(1, ((o ? o[0] : 1) * (1 + (trim - 1) * (S.subj ? 0.5 : 1))) / e.k);
      }
      const k = e.k * g;
      let f = e.f;
      if (g > 1 && S.r && f > 0 && isFinite(f)) f *= g;
      if (t.bias !== e.b1 && t.bias > 0) e.b0 = t.bias;
      t.bias = e.b1 = e.b0 * k;
      if (f !== undefined && (S.r || S.shots)) t.farError = f;
    }
  }
  function frame(view, st, list) {
    const R = lod();
    if (R.sources.length !== scanned || (!shared && rigid()) || (!sharedS && soft())) scan();
    if (!units.length) return;
    let z = 1;
    try {
      const X = R.ctx,
        c = (X.camAt || X.film.cameraAt)(view.t);
      z = Math.tan((c.fovY * Math.PI) / 360) / view.tanY;
    } catch {}
    list0 = list;
    if (z > 1.2 || trim !== 1) ver++;
    zoomV = z > 0 ? z : 1;
    if (seen !== ver || view.shot !== shot) apply(view, list);
  }
  const marks = new Map(),
    ids = new Map();
  let wraps = new WeakMap(),
    done = new WeakMap(),
    undo = [];
  function mark(s) {
    const S = spec(s),
      b = s.bias > 0 ? +s.bias : 1,
      key = b + JSON.stringify([S.part, S.e, S.r, S.shots, S.free, S.subj]);
    let v = ids.get(key);
    if (v === undefined) {
      v = b * (1 + (ids.size + 1) * 2 ** -36);
      ids.set(key, v);
      marks.set(v, { S, b });
    }
    s.bias = v;
    return s;
  }
  const isLv = (d) =>
    d.length > 0 &&
    d.every(
      (x) =>
        isObj(x) &&
        (isMesh(x) || x.mesh?.positions) &&
        !KINDS.some((k) => k !== 'mesh' && x[k] != null) &&
        (x.error != null || isMesh(x) || x.parts),
    );
  const norm = (d) =>
    !d
      ? []
      : typeof d === 'function'
        ? [{ build: d }]
        : Array.isArray(d)
          ? isLv(d)
            ? [{ levels: d }]
            : d.flatMap(norm)
          : !isObj(d)
            ? []
            : kindOf(d) || d.below
              ? [d]
              : isMesh(d) || d.mesh?.positions
                ? [{ mesh: d }]
                : [d];
  const hasTag = (d, n = 0) =>
    n < 4 && norm(d).some((s) => s.dq || (s.chunks && Object.values(s.chunks).some((c) => hasTag(c, n + 1))));
  const mayTag = (d) => hasTag(d) || norm(d).some((s) => typeof s.build === 'function' && !s.levels && !s.mesh);
  const keepZoom = (s) => {
    const z = {};
    for (const sh of Object.keys(SHOTS)) z[sh] = Math.min(8, keepK(s, sh));
    z['*'] = Math.min(8, keepK(s, null));
    return z;
  };
  /*                                                                     */
  function dress(s0, up, name, n = 0) {
    let s = { ...s0 };
    const inh = up ? { ...up, ...s0 } : s;
    if (!inh.dq) {
      if (s.chunks && n < 4)
        s.chunks = Object.values(s.chunks).map((c) => (hasTag(c) ? dress(norm(c)[0], null, name, n + 1) : c));
      else if (typeof s.build === 'function' && kindOf(s) === 'build' && n < 3) {
        const f = s.build;
        let W = wraps.get(f);
        if (!W) wraps.set(f, (W = new Map()));
        let w = W.get('');
        if (!w)
          W.set(
            '',
            (w = async (info) => {
              const r = await f(info);
              return r && mayTag(r) ? dressAll(r, name, n + 1) : r;
            }),
          );
        s.build = w;
      }
      return s;
    }
    const full = { ...inh };
    if (marks.has(full.bias)) full.bias = marks.get(full.bias).b;
    if (full.dqp) full.zoom = full.dqp.zoom;
    const k = kindOf(s);
    recast(full);
    if (k === 'build' && typeof s.build === 'function' && n < 4) {
      prep(full, 'core');
      if (full.reach != null) s.reach = full.reach;
      if (full.farError != null) {
        s.farError = full.farError;
        if (full.far) s.far = full.far;
      }
      const f = s.build,
        { build, ...rest } = full,
        key = name + JSON.stringify(rest, (k, v) => (typeof v === 'function' || ArrayBuffer.isView(v) ? 0 : v));
      let W = wraps.get(f);
      if (!W) wraps.set(f, (W = new Map()));
      let w = W.get(key);
      if (!w)
        W.set(
          key,
          (w = async (info) => {
            const r = await f(info);
            if (!r) return r;
            const L = norm(r).map((c) => dress(c, rest, name, n + 1));
            return L.length === 1 ? L[0] : L;
          }),
        );
      s.build = w;
      return s;
    }
    const o = { ...full };
    prep(o, 'core');
    mark(o);
    for (const f of ['bias', 'maxTriangles', 'far', 'farError', 'reach', 'shadow']) if (o[f] !== undefined) s[f] = o[f];
    if (k === 'chunks' && n < 4) {
      const { chunks, ...rest } = full;
      s.chunks = Object.values(s.chunks)
        .flatMap(norm)
        .map((c) => {
          const x = dress(c, rest, name, n + 1);
          if (c.maxTriangles == null) delete x.maxTriangles;
          return x;
        });
      return s;
    }
    if (k !== 'displace') {
      s.dqp = { zoom: full.zoom };
      s.zoom = keepZoom(full);
    }
    return s;
  }
  function dressAll(d, name, n = 0) {
    if (!d || !mayTag(d)) return d;
    let M = typeof d === 'object' ? done.get(d) : null;
    if (M?.has(name)) return M.get(name);
    const L = norm(d).map((s) => (mayTag(s) ? dress(s, null, name, n) : s)),
      out = Array.isArray(d) && !isLv(d) ? L : L[0];
    if (typeof d === 'object') {
      if (!M) done.set(d, (M = new Map()));
      M.set(name, out);
    }
    return out;
  }
  function shade(d, up, n = 0) {
    if (!d || n > 4 || typeof d !== 'object') return d;
    if (Array.isArray(d)) {
      if (isLv(d)) return d;
      const L = d.map((c) => shade(c, up, n));
      return L.some((c, i) => c !== d[i]) ? L : d;
    }
    if (!gear(d, up)) return d;
    const x = recast({ ...d }, up);
    if (typeof d.build === 'function' && kindOf(d) === 'build') {
      const f = d.build,
        { build, ...rest } = { ...up, ...x };
      if (!wraps.has(f)) wraps.set(f, async (info) => shade(await f(info), rest, n + 1));
      x.build = wraps.get(f);
      return x;
    }
    return x.shadow === d.shadow ? d : x;
  }
  function learn(ctx) {
    const seenM = new Set(),
      own = mine('core');
    const one = (o, name) => {
      if (!o?.dense || Object.isFrozen(o)) return;
      const d = own ? dressAll(o.dense, name) : shade(o.dense);
      if (d !== o.dense) {
        undo.push([o, o.dense]);
        o.dense = d;
      }
    };
    for (const I of ctx?.W?.instances || [])
      for (const m of I.lods || []) {
        if (!m || seenM.has(m) || I.charHost) continue;
        seenM.add(m);
        try {
          one(m, m.name || 'model');
          (m.parts || []).forEach((p, i) => one(p, `${m.name || ''}/${p?.name || `part${i}`}`.replace(/^\//, '')));
        } catch {}
      }
  }
  function forget() {
    for (const [o, d] of undo) o.dense = d;
    undo = [];
    wraps = new WeakMap();
    done = new WeakMap();
  }
  let hooked = false;
  function hook() {
    const R = lod();
    if (hooked || WORKER || !R?.hooks?.frame || !D.on) return;
    hooked = true;
    R.hooks.frame.unshift(frame);
    const P = R.hooks.prepare;
    if (!P) return;
    const i = P.findIndex((h) => h.name === 'prepare' && /buildModel|users/.test(String(h)));
    const run = (ctx) => {
      lens.clear();
      try {
        learn(ctx);
      } catch {}
    };
    if (i >= 0) {
      const h = P[i];
      P[i] = async function prepare(ctx) {
        run(ctx);
        try {
          return await h(ctx);
        } finally {
          forget();
        }
      };
    } else if (R.ctx && !R.prepTotal) run(R.ctx);
    else
      P.unshift(function dense(ctx) {
        run(ctx);
      });
  }
  const inShot = (r, s) => r.shot == null || s == null || r.shot === s || (Array.isArray(r.shot) && r.shot.includes(s));
  function count(own) {
    const R = lod();
    if (R && hooked && R.sources.length !== scanned) scan();
    let tris = 0,
      trisMax = 0,
      gpuMB = 0;
    const by = {},
      s = R?.view?.shot;
    for (const k in reps) {
      if (own && given(k)) continue;
      let r;
      try {
        r = reps[k]() || {};
      } catch {
        r = {};
      }
      by[k] = { ...r };
      tris += r.tris || 0;
      trisMax += r.trisMax || 0;
      gpuMB += r.gpuMB || 0;
    }
    for (const r of recs) {
      if (own && ((shared && r.half === 'core') || (sharedS && r.half === 'soft'))) continue;
      const b = (by[r.part] ||= { tris: 0, trisMax: 0, gpuMB: 0 });
      const d = +r.rec.drawn || 0,
        m = inShot(r.rec, s) || d ? Math.max(d, r.max) : 0,
        g = (r.rec.bytes || 0) / 1048576;
      b.tris = (b.tris || 0) + d;
      b.trisMax = (b.trisMax || 0) + m;
      b.gpuMB = (b.gpuMB || 0) + g;
      b.sources = (b.sources || 0) + 1;
      b.stored = (b.stored || 0) + (+r.rec.stored || 0);
      tris += d;
      trisMax += m;
      gpuMB += g;
    }
    for (const k in by) if (by[k].sources) by[k].gpuMB = +by[k].gpuMB.toFixed(2);
    return { tris, trisMax, gpuMB: +gpuMB.toFixed(2), by, q: D.q };
  }
  D.lod = {
    prep,
    keep(s, shot, k, close, half) {
      return mine(half) ? Math.max(k, keepK(s, shot) / (close > 1 ? close : 1)) : k;
    },
    edge: (s, e, want) => (mine('soft') ? Math.min(e, Math.max(0.0004, want)) : e),
    cap: (s, c, more, half) => (s?.dq && mine(half) ? Math.max(c, more) : c),
  };
  const c = (m) => [
    [0, 0],
    [0.5, +(m * 0.4).toFixed(3)],
    [1, +m.toFixed(3)],
  ];
  const MS = 1e-6;
  const costs = () => {
    const H = ours();
    return Object.fromEntries(
      Object.entries(SHOTS).map(([k, v]) => {
        const side = H.includes('suit') ? v[1] : H.length ? 0.2 : 0;
        if (!units.length) return [k, c(H.length ? side : v[0])];
        const A = addsOf(k);
        if (!A) return [k, c(v[0])];
        return [
          k,
          [
            [0, 0],
            ...A.map((n, j) => [
              (j + 1) / 4,
              +(Math.max((0.02 * (j + 1)) / 4, n * MS) + (side * (j + 1)) / 4).toFixed(3),
            ]),
          ],
        ];
      }),
    );
  };
  const join = (cost) =>
    G.__budget.add({
      name: 'dense.geo',
      kind: 'geometry',
      cost,
      weight: 1.5,
      min: 0,
      max: 1,
      apply: (q) => {
        if (mode !== 'follow') D.set(q);
      },
      stats: () => {
        const r = count(true);
        return { triangles: r.tris, trianglesMax: r.trisMax, gpuMB: r.gpuMB };
      },
    });
  let costKey = '';
  function settle() {
    const B = G.__budget;
    if (!D.on || !B?.add) return;
    const own = !rigid() || ours().length > 0 || units.length > 0,
      want = own ? 'own' : 'follow';
    const was = mode;
    mode = want;
    try {
      if (own) {
        const cost = costs(),
          key = JSON.stringify(cost);
        if (me?.set && was !== 'follow') {
          if (key !== costKey) me.set({ cost });
        } else me = join(cost);
        costKey = key;
      } else {
        const L = heard.has('suit') && given('suit') ? G.__lodSoft : G.__lod?.rigid || G.__lodSoft;
        if (was !== 'follow') {
          me?.remove?.();
          me = null;
        }
        if (L?.listen && followed !== L) {
          followed = L;
          L.listen((q) => {
            if (mode === 'follow' && followed === L) D.set(q);
          });
        } else if (L && was !== 'follow') D.set(L.q);
      }
    } catch {}
  }
  const B = G.__budget;
  if (D.on && B?.add && !WORKER) {
    if (rigid()) D.set(fixed() ?? 1);
    else {
      mode = 'own';
      me = join(costs());
    }
  } else D.set(fixed() ?? 1);
  hook();
  return D;
}
export const dq = G.__dq || make();
export default dq;
