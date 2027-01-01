//
//
//
//

const reg = () => {
  const R = globalThis[Symbol.for('of.lod')];
  return R && R.cfg?.on !== false && R.hooks ? R : null;
};
const D = (globalThis.__outsideDense ||= { hooked: false, W: null, models: [], plans: {}, K: {} });

const fin = (x, d = 0) => (Number.isFinite(x) && x > 0 ? x : d);
const xf = (m, p) =>
  m
    ? [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
      ]
    : [p[0], p[1], p[2]];

/*                                                                                                                   */
export function wantsSame(texel, lost, tris, K = D.K) {
  const mode = K.denseCast || 'auto';
  if (mode === 'same') return true;
  if (mode === 'keep') return false;
  if (!(texel > 0) || !(lost > 0)) return false;
  return texel <= (K.denseTexel ?? 0.003) && lost >= texel * 0.25 && tris <= (K.denseTris ?? 4e5);
}

const errorsOf = (u) => {
  if (u.tie?.E) return Array.from(u.tie.E);
  if (u.type === 'field') {
    const F = u.F,
      k = u.inst?.[0] ?? u.list?.[0];
    return Array.from(F?.shapes?.[F.R?.shape?.[k]]?.errors || []);
  }
  return Array.from(u.errors || []);
};
const farOf = (u) => {
  const E = errorsOf(u);
  return fin(u.farError, fin(E[E.length - 1], 0.002) * 1.5);
};
const pick = (E, px, far) => {
  if (far <= px) return E.length;
  let l = 0;
  while (l + 1 < E.length && E[l + 1] <= px) l++;
  return l;
};
//
const casterCap = () => {
  const R = reg();
  return (R?.halves?.core?.version || 1) >= 2 ? fin(+R.cfg?.casterError, 2.5) : Infinity;
};
const forced = () => {
  const m = reg()?.cfg?.shadowMode;
  return m === 'same' || m === 'base' || m === 'coarse' ? m : null;
};
/*                                                                                                                                  */
function lostAt(E, l, mode, far, cluster, px, cap = Infinity) {
  const n = E.length;
  if (l < 0 || l >= n || mode === 'same') return 0;
  if (mode === 'base') return Math.min(0.006, Math.max(0, far - (E[l] || 0)));
  if (cluster) return Math.min(px * 1.5, Math.max(far, px));
  const s = Math.min(n - 1, l + 1);
  if (s === l || (E[s] || 0) > px * cap) return 0;
  return Math.min(0.006, Math.max(0, (E[s] || 0) - (E[l] || 0) * 0.5));
}
const levelOf = (u, E, px, far) => {
  if (u.type === 'cluster') return far <= px ? -1 : 0;
  if (u.type === 'chain' && u.first >= E.length && E.length) return E.length;
  const l = pick(E, px, far);
  return u.type === 'chain' && l < E.length && u.first > l ? u.first : l;
};

/*                                                                                 */
export function plan(id, i, { texel, mover, cams }) {
  D.plans[id] = { id, i, texel, mover, cams, spent: D.plans[id]?.spent || 0 };
}

function pixelAt(P, p, r) {
  let best = Infinity;
  for (const c of P.cams || []) {
    const q = [p[0] - c.p[0], p[1] - c.p[1], p[2] - c.p[2]],
      d = Math.hypot(q[0], q[1], q[2]);
    const z = q[0] * c.f[0] + q[1] * c.f[1] + q[2] * c.f[2];
    if (z < -r) continue;
    best = Math.min(best, (Math.max(d - r, 0.1) * c.ty) / 540);
  }
  return best;
}

/*                                                                                                                    */
function settle(done) {
  const W = D.W;
  if (!W?.instances) return;
  if (done) D.settled = true;
  const seen = new Set(D.models.map((m) => m.L)),
    cap = casterCap(),
    sm = forced();
  for (const I of W.instances)
    for (const e of Object.values(I.assets || {})) {
      const L = e?.a?.lod;
      if (!L?.units || seen.has(L)) continue;
      seen.add(L);
      const users = L.plan?.users || [I],
        moving = users.some((U) => U.moving && !U.still);
      const plans = Object.values(D.plans).filter((P) => users.some((U) => !U.shots || U.shots.includes(P.id)));
      const M = users[0].rest || users[0].local;
      const rec = { L, users, moving, units: [] };
      D.models.push(rec);
      if (L.plan?.casts === false) continue;
      for (const u of L.units) {
        const G = u.tie && u.tie.E ? u.tie : null;
        const mode =
          sm || (G ? (G.osMode ??= G.same ? 'same' : u.shadow || 'coarse') : (u.osMode ??= u.shadow || 'coarse'));
        const E = errorsOf(u),
          far = farOf(u),
          s = u.sel || u.sph;
        if (!s) continue;
        const p = xf(M, s),
          r = s[3] || 0.1;
        let texel = Infinity,
          px = Infinity;
        for (const P of plans) {
          const q = moving ? fin(u.pix, Infinity) : pixelAt(P, p, r);
          if (q < px) px = q;
          if (Number.isFinite(q)) texel = Math.min(texel, moving ? P.mover : P.texel);
        }
        const spent = Math.max(0, ...plans.map((P) => P.spent || 0));
        const allowed = px * (reg()?.cfg.error || 1) * (u.bias || 1);
        const l = levelOf(u, E, allowed, far);
        const lost = lostAt(E, l, mode, far, u.type === 'cluster', allowed, cap);
        //
        const tris = G ? (G.osTris ??= (G.units || [u]).reduce((a, q) => a + (q.max || 0) / 3, 0)) : (u.max || 0) / 3;
        if (!sm && mode === 'coarse' && !G?.same && wantsSame(texel, lost, spent + tris)) {
          u.shadow = 'same';
          if (G) {
            G.same = true;
            for (const q of G.units || []) if (q.shadow !== 'base') q.shadow = 'same';
          }
          for (const P of plans) P.spent = (P.spent || 0) + tris;
        }
        rec.units.push({ u, G, E, far, mode: sm || u.shadow || 'coarse', was: mode, p, r, tris });
      }
      for (const q of rec.units) if (q.G?.same && !sm && q.mode !== 'base') q.mode = 'same';
    }
}

/*                                                                                  */
export function watch(K) {
  D.K = K || {};
  const R = reg();
  if (R && D.hooked) last();
  if (!R || D.hooked || K?.dense === 0) return;
  D.hooked = true;
  const take = (ctx) => {
    D.W = ctx?.W || null;
    D.models = [];
    D.settled = false;
    const mesh = ctx?.mesh;
    if (mesh?.commit && !mesh.osWrapped) {
      const c0 = mesh.commit;
      mesh.osWrapped = true;
      mesh.commit = function (...a) {
        const r = c0.apply(this, a);
        try {
          settle(true);
        } catch (e) {
          console.warn('[shadow] dense: ' + e.message);
        }
        return r;
      };
    }
  };
  if (R.ctx) {
    take(R.ctx);
    try {
      settle();
    } catch {}
  } else R.hooks.prepare?.push(take);
  const hook = (D.hook = (view) => {
    try {
      follow(view);
    } catch (e) {
      if (!D.warned) {
        D.warned = true;
        console.warn('[shadow] dense: ' + e.message);
      }
    }
  });
  R.hooks.frame?.push(hook);
  last();
}
/*                                                                                                                   */
function last() {
  const L = reg()?.hooks?.frame,
    k = L && D.hook ? L.indexOf(D.hook) : -1;
  if (k >= 0 && k < L.length - 1) {
    L.splice(k, 1);
    L.push(D.hook);
  }
}

const live = { shot: null, regions: [], same: 0, off: 0 };

/*                                                                                               */
function follow(view) {
  const R = reg();
  if (!R) return;
  const P = D.plans[view.shot] || Object.values(D.plans).find((q) => q.i === view.shotIndex);
  live.shot = view.shotIndex;
  live.regions = [];
  live.same = 0;
  live.off = 0;
  live.known = new Set();
  if (!P) return;
  const texel = P.mover,
    err = R.cfg?.error || 1;
  let spent = P.spent || 0;
  const one = (h, units) => {
    if (!h || !h.visible) return;
    let lost = 0,
      tris = 0,
      any = false,
      held = false;
    const c = [0, 0, 0];
    let n = 0;
    for (const q of units) {
      live.known.add(q.rec);
      if (q.l < 0 || !q.at) continue;
      any = true;
      if (q.mode === 'base') held = true;
      lost = Math.max(lost, q.lost);
      tris += q.tris;
      c[0] += q.at[0];
      c[1] += q.at[1];
      c[2] += q.at[2];
      n++;
    }
    const own = units[0]?.own;
    if (own && any && !(lost > 0)) live.same++;
    if (!any || !(lost > 0)) return;
    if (!held && h.lodShadow && wantsSame(texel, lost, spent + tris)) {
      if (own && h.lodShadow.first !== h.i0) h.osKept = [h.lodShadow.first, h.lodShadow.count, h.indexCount];
      h.lodShadow.first = h.i0;
      h.lodShadow.count = h.indexCount;
      spent += tris;
      live.same++;
      return;
    }
    //
    if (own && h.osKept && h.lodShadow?.first === h.i0 && h.osKept[2] === h.indexCount) {
      h.lodShadow.first = h.osKept[0];
      h.lodShadow.count = h.osKept[1];
    }
    h.osKept = null;
    for (let k = 0; k < 3; k++) c[k] /= n;
    //
    let acc = 0;
    const by = units.filter((q) => q.l >= 0 && q.at).sort((a, b) => a.lost - b.lost);
    for (const q of by) {
      acc += q.tris;
      if (acc >= tris * 0.8) {
        lost = q.lost;
        break;
      }
    }
    lost = Math.min(lost, 0.006) - (units[0]?.sunk || 0);
    if (!(lost > 0)) return;
    let r = 0;
    for (const q of units)
      if (q.l >= 0 && q.at)
        r = Math.max(r, Math.hypot(q.at[0] - c[0], q.at[1] - c[1], q.at[2] - c[2]) + (q.at[3] || 0));
    live.regions.push({ p: c, r: r + 0.05, off: lost, moving: true });
    live.off++;
  };
  for (const r of R.halves?.soft?.recs || []) {
    if (r.dead || !r.units) continue;
    one(
      r.h,
      r.units.map((u) => {
        const E = u.errors || [],
          n = E.length,
          l = u.draw ?? u.rec?.level ?? n,
          s = u.cast ?? l,
          far = farOf(u),
          sc = r.scale || 1;
        const lost = l < n && s !== l ? Math.max(0, (s >= n ? far : E[s] || 0) - (E[l] || 0) * 0.5) * sc : 0;
        return {
          rec: u.rec,
          l: l < n ? l : -1,
          at: u.rec?.at,
          lost,
          mode: u.shadow,
          tris: (u.idx?.[l]?.length || 0) / 3,
        };
      }),
    );
  }
  const held = ['coarse', 'same', 'base'].includes(R.cfg?.charShadow ?? R.cfg?.shadow);
  for (const st of R.halves?.chars?.items || []) {
    const U = st.R?.units;
    if (!U || !st.lv) continue;
    one(
      st.it?.h,
      U.map((u, i) => {
        const E = u.errors || [],
          n = E.length,
          l = st.lv[i],
          s = st.two ? st.sl[i] : l,
          far = farOf(u);
        //
        const own = s > n ? u.caster?.error : s === n && u.shadow !== 'base' ? u.castBase : undefined;
        const lost =
          l >= 0 && l < n && s !== l
            ? Number.isFinite(own)
              ? Math.max(0, own)
              : Math.max(0, (s >= n ? far : E[s] || 0) - (E[l] || 0) * 0.5)
            : 0;
        return {
          rec: st.rec?.[i],
          l: l >= 0 && l < n ? l : -1,
          at: st.rec?.[i]?.at,
          lost,
          mode: held ? 'base' : u.shadow,
          tris: st.rec?.[i]?.drawn || 0,
        };
      }),
    );
  }
  //
  const SU = globalThis.__denseSuit;
  for (const car of SU?.carriers || [])
    for (const r of car.recs || []) {
      if (!r.tubes || !r.h) continue;
      const sink = fin(SU.cfg?.sink),
        mode = SU.cfg?.shadow || 'coarse';
      one(
        r.h,
        r.tubes.map((T) => {
          const E = T.errors || [],
            n = T.levels?.length || 0,
            l = T.level ?? n,
            s = T.sl ?? l;
          const lost =
            l < n && s !== l ? Math.max(0, (s >= n ? farOf(T.spec || T) : E[s] || 0) - (E[l] || 0) * 0.5) : 0;
          return {
            rec: T.rec,
            l: l < n ? l : -1,
            at: T.rec?.at,
            lost,
            sunk: sink,
            own: true,
            mode,
            tris: T.levels?.[l]?.tris || 0,
          };
        }),
      );
    }
  for (const m of D.models)
    if (m.moving)
      for (const r of m.L.plan?.recs || []) {
        const o = r.out;
        if (!o || !(o.level >= 0) || !o.at) continue;
        const q = m.units.find((q) => q.u.rec === r);
        if (!q || q.mode === 'same' || (q.mode === 'base' && q.u.add)) continue;
        const px =
          Math.max(Math.hypot(o.at[0] - view.eye[0], o.at[1] - view.eye[1], o.at[2] - view.eye[2]) - o.at[3], 0.1) /
          (view.ppu || 1000);
        const lost = lostAt(
          q.E,
          o.level,
          q.mode,
          q.far,
          q.u.type === 'cluster',
          px * err * (q.u.bias || 1),
          casterCap(),
        );
        if (lost > 0) {
          live.regions.push({ p: [o.at[0], o.at[1], o.at[2]], r: (o.at[3] || 0.3) + 0.05, off: lost, moving: true });
          live.off++;
        }
      }
  //
  for (const s of R.sources || []) {
    if (s.half === 'core' || live.known.has(s) || !(s.level >= 0) || !s.at || !s.errors) continue;
    if (typeof s.shot === 'string' && view.shot && s.shot !== view.shot) continue;
    const E = Array.from(s.errors),
      far = fin(s.farError, fin(E[E.length - 1], 0.002) * 1.5);
    const lost = lostAt(E, s.level, s.shadow || 'coarse', far, false, err);
    if (lost > 0) {
      live.regions.push({ p: [s.at[0], s.at[1], s.at[2]], r: (s.at[3] || 0.3) + 0.05, off: lost, moving: true });
      live.off++;
    }
  }
}

/*                                                                              */
export function fixedRegions(id, most = 3) {
  const R = reg(),
    P = D.plans[id];
  if (!R || !P) return { regions: [], same: 0, off: 0 };
  try {
    last();
    settle();
  } catch {}
  const err = R.cfg?.error || 1,
    list = [];
  let same = 0,
    off = 0;
  for (const m of D.models) {
    if (m.moving || !m.users.some((U) => !U.shots || U.shots.includes(id))) continue;
    for (const q of m.units) {
      const px = pixelAt(P, q.p, q.r);
      if (!Number.isFinite(px)) continue;
      const allowed = px * err * (q.u.bias || 1),
        cl = q.u.type === 'cluster';
      const l = levelOf(q.u, q.E, allowed, q.far);
      if (l < 0 || l >= q.E.length) continue;
      if (q.mode === 'same') {
        same++;
        continue;
      }
      const lost = lostAt(q.E, l, q.mode, q.far, cl, allowed, casterCap());
      if (!(lost > 0)) {
        if (casterCap() < Infinity && q.mode === 'coarse') same++;
        continue;
      }
      //
      if (q.mode === 'base' && q.u.add) continue;
      off++;
      list.push({ p: q.p, r: Math.min(q.r, 3) + 0.05, off: lost, moving: m.moving, px });
    }
  }
  for (const m of D.models)
    if (m.moving && m.users.some((U) => !U.shots || U.shots.includes(id)))
      for (const q of m.units) if (q.mode === 'same') same++;
  if (!D.models.length)
    for (const s of R.sources || []) {
      if (s.half !== 'core' || !s.at || !s.errors) continue;
      const px = pixelAt(P, s.at, s.at[3] || 0.3);
      if (!Number.isFinite(px)) continue;
      const E = Array.from(s.errors),
        far = fin(s.farError, fin(E[E.length - 1], 0.002) * 1.5),
        lost = lostAt(E, pick(E, px * err, far), s.shadow || 'coarse', far, false, px);
      if (lost > 0) {
        off++;
        list.push({
          p: [s.at[0], s.at[1], s.at[2]],
          r: Math.min(s.at[3] || 0.5, 3) + 0.05,
          off: lost,
          moving: false,
          px,
        });
      }
    }
  list.sort((a, b) => a.px - b.px);
  const out = [];
  for (const q of list) {
    const g = out.find(
      (o) =>
        o.moving === q.moving &&
        Math.hypot(o.p[0] - q.p[0], o.p[1] - q.p[1], o.p[2] - q.p[2]) + q.r < Math.max(o.r, 1.5),
    );
    if (g) {
      const d = Math.hypot(q.p[0] - g.p[0], q.p[1] - g.p[1], q.p[2] - g.p[2]);
      if (d + q.r > g.r) {
        const r = (d + q.r + g.r) / 2,
          t = (r - g.r) / Math.max(d, 1e-6);
        g.p = g.p.map((v, k) => v + (q.p[k] - v) * t);
        g.r = r;
      }
      g.off = Math.max(g.off, q.off);
    } else if (out.length < most) out.push({ ...q });
  }
  return { regions: out, same, off };
}

export const moverRegions = (i) => (live.shot === i ? live : { regions: [], same: 0, off: 0 });
export const active = () => !!reg() && (D.models.length > 0 || (reg().sources?.length || 0) > 0);
/*                                                                                  */
export const present = () => !!reg() && (active() || !D.W || !D.settled);
