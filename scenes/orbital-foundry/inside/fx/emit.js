//
//
import { channel, qrot } from './adapt.js';
import { isLaunch, launchTimes } from './melt_launch.js';

const v3 = (p) => [+p[0], +p[1], +p[2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const isPass = (s) => s && typeof s === 'object' && !Array.isArray(s) && !ArrayBuffer.isView(s) && (s.a || s.points);
const KNOWN = [
  'off',
  'since',
  'gate',
  'attach',
  'shots',
  'window',
  'seam',
  'progress',
  'intensity',
  'ramp',
  'type',
  'source',
  'group',
  'proxy',
  'event',
  'follow',
  'tContact',
];
const extra = (e) => {
  const o = { ...e };
  for (const k of KNOWN) delete o[k];
  if (typeof o.light !== 'number') delete o.light;
  return o;
};

function takeSpace(take) {
  const T = take.transform || {},
    P = T.position || take.position || [0, 0, 0],
    Q = T.quat || [0, 0, 0, 1],
    s = T.scale || 1;
  return {
    P,
    Q,
    s,
    w: (p) => {
      const r = qrot(Q, [p[0] * s, p[1] * s, p[2] * s]);
      return [r[0] + P[0], r[1] + P[1], r[2] + P[2]];
    },
  };
}

//
export function takeSurface(take, m, ctx) {
  const makers = [
    take.createMeltSurface,
    m.createMeltSurface,
    ctx.scene?.createMeltSurface,
    ctx.createMeltSurface,
  ].filter((f) => typeof f === 'function');
  let S = m.surface || take.surfaces?.[m.name] || (typeof take.surface?.at === 'function' ? take.surface : null);
  for (const make of makers) {
    if (S) break;
    if (take.rec)
      try {
        S = make(take.rec, m.name, { ...m, plates: false });
      } catch (err) {
        S = null;
      }
  }
  if (!S) return null;
  const X = takeSpace(take),
    rate = take.rate || take.transform?.rate || m.rate || 1,
    start = take.start || 0,
    D = take.rec?.duration ?? 1e9;
  const baked = !!(S.fps && S.frames && typeof S.frame === 'function');
  if (typeof S.at === 'function' && !baked) {
    const rot = Math.abs(X.Q[3]) < 0.999999,
      meta = { ...S.meta },
      src = S;
    const [x, y, z, w] = X.Q;
    //
    const tr = (a, b, n) => {
      if (!a) return a;
      if (!rot) return a;
      if (!b || b.length < n * 3) b = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i += 3) {
        const p = a[i],
          q = a[i + 1],
          r = a[i + 2];
        const tx = 2 * (y * r - z * q),
          ty = 2 * (z * p - x * r),
          tz = 2 * (x * q - y * p);
        b[i] = p + w * tx + y * tz - z * ty;
        b[i + 1] = q + w * ty + z * tx - x * tz;
        b[i + 2] = r + w * tz + x * ty - y * tx;
      }
      return b;
    };
    if (rot) for (const k of ['axis', 'b', 'c', 'from', 'to']) if (meta[k]?.length === 3) meta[k] = qrot(X.Q, meta[k]);
    const lt = (t) => clamp(t * rate, 0, D),
      C = {};
    let out, po;
    S = {
      meta,
      channels: src.channels,
      at(t) {
        out = src.at(lt(t), out);
        if (!out || !rot) return out;
        const n = out.count ?? out.positions.length / 3;
        return { ...out, positions: (C.p = tr(out.positions, C.p, n)), normals: (C.n = tr(out.normals, C.n, n)) };
      },
    };
    if (typeof src.profile === 'function')
      S.profile = (t) => {
        po = src.profile(lt(t), po);
        if (!po || !rot || !po.center) return po;
        return { ...po, center: (C.c = tr(po.center, C.c, (po.center.length / 3) | 0)) };
      };
  }
  const d = {
    id: take.id + ':' + (m.name || 'melt'),
    kind: 'surface',
    surface: S,
    offset: [...X.P],
    scale: X.s,
    t0: start,
    clipDuration: Math.min(D, 40) / rate,
    light: m.light ?? 1,
  };
  if (m.fxCrust != null) d.crust = m.fxCrust;
  if (m.fxKelvin != null) d.kelvin = m.fxKelvin;
  return d;
}
//
function takeMelts(take) {
  return takeMelts0(take).filter((m) => m && m.kind !== 'launch' && !m.generate);
}
function takeMelts0(take) {
  const L = list(take.melt).concat(list(take.liquids));
  if (L.length || !take.rec?.stateAt) return L;
  const ch = take.rec.stateAt(0)?.channels || {};
  return Object.keys(ch)
    .filter((k) => k.endsWith('.melt.frame'))
    .map((k) => ({ name: k.slice(0, -11) }));
}
const list = (x) =>
  !x
    ? []
    : Array.isArray(x)
      ? x.map((v) => (typeof v === 'string' ? { name: v } : v))
      : Object.entries(x).map(([name, v]) => ({ name, ...(v === true ? {} : v) }));
const inShot = (take, shot) => {
  if ('toWorld' in take && !take.shots) return true;
  const sh = take.shots || (take.hold ? null : take.shot != null ? [take.shot] : null);
  return !sh || sh.includes(shot.id) || sh.includes(shot.index);
};

//
export function indexShot(ctx, info, o = {}, shared = { surfaces: new Map(), melts: new Map() }) {
  const scene = ctx.scene,
    shot = info.shot,
    A = info.t0 ?? shot.start,
    B = info.t1 ?? shot.end,
    R = info.focus?.radius || 100;
  const frame = (t) => scene.frameAt(t, info.index);
  const out = {
    t0: A,
    duration: B - A,
    melts: [],
    welds: [],
    plumes: [],
    bursts: [],
    fields: [],
    tracks: [],
    claimed: new Set(),
  };
  const hz = o.hz || Math.min(15, Math.max(6, 240 / (B - A)));
  const N = Math.max(2, Math.ceil((B - A) * hz) + 1),
    dt = (B - A) / (N - 1);
  const tk = (k) => Math.min(A + k * dt, B - 1e-4);
  const recs = new Map();
  const keyOf = (e, i) => `${e.type}:${e.id ?? i}` + (isPass(e.seam) && e.seam.t0 != null ? '@' + e.seam.t0 : '');
  for (let k = 0; k < N; k++) {
    const L = scene.effects?.(frame(tk(k))) || [];
    L.forEach((e, i) => {
      if (!e || e.type === 'heat' || e.standIn) return;
      const key = keyOf(e, i);
      let r = recs.get(key);
      if (!r) recs.set(key, (r = { key, e: { ...e }, k0: k, s: new Array(N) }));
      r.s[k] = {
        I: e.intensity ?? 1,
        p: e.position && v3(e.position),
        d: e.direction && v3(e.direction),
        n: e.normal && v3(e.normal),
        u: e.progress,
        since: e.since || 0,
        a: e.a && v3(e.a),
        b: e.b && v3(e.b),
        K: e.kelvin,
        seam: e.seam,
        burn: e.burn,
      };
      r.k1 = k;
    });
  }
  //
  const fitted = new Map(),
    gates = new Set();
  for (const q of scene.emitters || [])
    if (q?.type === 'plume' && q.attach?.id != null && q.id != null) fitted.set(q.id, q.attach);
  if (fitted.size) {
    const noz = new Map();
    for (const [key, r] of recs) {
      const at = fitted.get(r.e.id);
      if (!at || r.e.type !== 'plume') continue;
      const g = r.e.gate != null ? recs.get('plume:' + r.e.gate) : null;
      if (g?.e.source === 'plan') {
        gates.add(g);
        r.e.burn ||= g.s[g.k0].burn;
        r.e.length ||= g.e.length;
      }
      if (!at.socket) continue;
      let sock = at.socket;
      const I = scene.get?.(at.id),
        th = I?.model?.meta?.thrusters;
      //
      if (
        o.towPlumes !== false &&
        th?.tow?.length &&
        th.main?.includes(sock) &&
        (scene.sites || []).some(
          (s) => s.kind === 'tether' && s.applied !== false && (s.instance === at.id || s.group === at.id),
        )
      ) {
        const alt = th.tow[Math.max(0, th.main.indexOf(sock)) % th.tow.length],
          S2 = I.model.sockets.find((s) => s.name === alt);
        if (S2 && scene.socketAt) {
          sock = alt;
          r.sock = [at.id, alt, S2];
        }
      }
      if (!r.e.kind && (th?.main || /rcs/i.test(sock)))
        r.e.kind = th?.main?.includes(at.socket) || th?.tow?.includes(sock) ? 'main' : 'rcs';
      const nk = at.id + '/' + sock,
        prev = noz.get(nk);
      if (!prev) {
        noz.set(nk, r);
        continue;
      }
      for (let k = r.k0; k <= r.k1; k++) {
        const s = r.s[k];
        if (s && (!prev.s[k] || s.I > prev.s[k].I)) prev.s[k] = s;
      }
      if (r.k0 < prev.k0) prev.e.burn = r.e.burn;
      prev.k0 = Math.min(prev.k0, r.k0);
      prev.k1 = Math.max(prev.k1, r.k1);
      prev.e.radius = Math.max(prev.e.radius || 0, r.e.radius || 0);
      recs.delete(key);
    }
    for (const g of gates) recs.delete(g.key);
    for (const r of noz.values())
      if (r.sock) {
        const [id, sock, S2] = r.sock,
          m = scene.get(id).rest,
          sc = Math.hypot(m[0], m[1], m[2]) || 1;
        if (S2.size > 0) r.e.radius = S2.size * sc;
        for (let k = r.k0; k <= r.k1; k++)
          if (r.s[k]) {
            const q = scene.socketAt(id, sock, tk(k));
            if (q) r.s[k] = { ...r.s[k], p: v3(q.position), d: v3(q.forward) };
          }
      }
  }
  //
  const adv = [
    ...(scene.passes || []),
    ...(scene.emitters || []),
    ...(ctx.passes || []),
    ...(scene.movers || []).flatMap((mv) => mv.passes || []),
  ];
  for (const p of adv) {
    if (p.shots && !p.shots.includes(shot.id)) continue;
    if (p.attach || (p.type && p.type !== 'weld') || scene.replacedIn?.(p.id, frame(A + 0.01))) continue;
    const S = p.seam;
    if (!isPass(S) || recs.has(keyOf({ type: 'weld', ...p }))) continue;
    if (S.t1 > A - 12 && S.t0 < B) out.welds.push({ ...extra(p), progress: undefined, seam: S, hold: 12 });
  }
  const over = o.overrides || {},
    done = new Set();
  const surf = (take, m) => {
    const k = take.id + '/' + m.name;
    if (!shared.surfaces.has(k)) shared.surfaces.set(k, takeSurface(take, m, ctx));
    return shared.surfaces.get(k);
  };
  const meltsOf = (take) => {
    shared.melts ||= new Map();
    if (!shared.melts.has(take.id)) shared.melts.set(take.id, takeMelts(take));
    return shared.melts.get(take.id);
  };
  const focus = info.focus?.center || [0, 0, 0];
  //
  let lit = null;
  let camP = focus;
  try {
    camP = ctx.frameAt?.(A + (B - A) / 2, info.index)?.camera?.position || info.camera?.position || focus;
  } catch (err) {
    camP = focus;
  }
  const own = !!scene.dropLight && !(o.off || []).includes('weld');
  const planLit = (p) => {
    lit ||= (scene.lightsAt?.(frame(A + (B - A) / 2)) || []).filter(
      (l) => l.kind !== 'lamp' && l.kind !== 'melt' && l.position && (l.radius || 0) < 0.3 * R + 10,
    );
    return lit.some((l) => dist(l.position, p) < Math.max(2, 0.6 * (l.radius || 1)));
  };
  for (const r of recs.values()) {
    const e = { ...r.e, ...(over[r.e.id] || {}) },
      f0 = r.s[r.k0],
      id = String(e.id ?? r.key);
    if (e.type === 'melt' && (isLaunch(e) || e.generate) && e.take) done.add(e.take + '/' + e.name);
    if (e.off) continue;
    const scalar = (g, hold) => {
      const v = new Float32Array(N);
      let last = hold ? +g(f0) || 0 : 0;
      for (let k = 0; k < N; k++) {
        const s = r.s[k];
        if (s) last = +g(s) || 0;
        v[k] = s || hold ? last : 0;
      }
      return channel({ t0: A, dt, values: v });
    };
    const vector = (key) => {
      const tab = new Array(N);
      let last = null,
        moved = false,
        ref = null;
      for (let k = 0; k < N; k++) {
        const v = r.s[k]?.[key];
        if (v) {
          if (!ref) {
            ref = v;
            tab.fill(v, 0, k);
          } else if (!moved && dist(v, ref) > 1e-5) moved = true;
          last = v;
        }
        tab[k] = last;
      }
      if (!ref) return null;
      if (!moved) {
        const g = () => ref;
        g.fixed = ref;
        return g;
      }
      return (t) => {
        const x = clamp((t - A) / dt, 0, N - 1),
          i = Math.min(N - 2, x | 0),
          a = tab[i],
          b = tab[i + 1],
          u = x - i;
        if (dist(a, b) > 0.5 * R + 1) return u < 0.5 ? a : b;
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      };
    };
    let always = r.k0 === 0 && r.k1 === N - 1;
    if (always)
      for (let k = 0; k < N; k++)
        if (!r.s[k] || r.s[k].I !== f0.I) {
          always = false;
          break;
        }
    const I = always ? f0.I : scalar((s) => s.I);
    const X = extra(e);
    if (e.type === 'weld') {
      const S = e.seam,
        scale = e.scale || 1,
        w = { ...X, id, scale, intensity: I, window: [A, B] };
      if (isPass(S)) {
        const level = e.level ?? S.level ?? Math.max(...r.s.filter(Boolean).map((s) => s.I), 0.01),
          rp = Math.max(0.1, S.ramp ?? e.ramp ?? 0.2);
        w.seam = S.points || [S.a, S.b];
        w.intensity = (t) => level * ss(S.t0, S.t0 + rp, t) * (1 - ss(S.t1 - rp, S.t1, t));
        w.progress = (t) => clamp((t - S.t0) / Math.max(0.05, S.t1 - S.t0), 0, 1);
        w.window = [S.t0 - 0.3, S.t1 + 0.3];
        w.ease = 0.1;
        w.hold = 12;
      } else if (S && S.length >= 2 && S[0]?.length >= 3) {
        let moves = false;
        for (let k = r.k0 + 1; k <= r.k1; k++)
          if (r.s[k]?.seam && dist(r.s[k].seam[0], S[0]) > 0.05 * scale) {
            moves = true;
            break;
          }
        w.seam = S.map(v3);
        if (f0.u == null) {
          const a = tk(r.k0),
            b = Math.max(a + 0.1, tk(r.k1));
          w.progress = (t) => clamp((t - a) / (b - a), 0, 1);
        } else w.progress = scalar((s) => s.u, true);
        if (moves) {
          //
          const tab = new Array(N);
          let last = v3(S[0]);
          tab.fill(last);
          for (let k = 0; k < N; k++) {
            if (r.s[k]?.seam) last = v3(r.s[k].seam[0]);
            tab[k] = last;
          }
          const p0 = w.seam[0];
          w.frame = (t) => {
            const x = clamp((t - A) / dt, 0, N - 1),
              i = Math.min(N - 2, x | 0),
              u = x - i;
            const q = [0, 1, 2].map((c) => tab[i][c] + (tab[i + 1][c] - tab[i][c]) * u);
            return { pos: [q[0] - p0[0], q[1] - p0[1], q[2] - p0[2]], q: [0, 0, 0, 1] };
          };
        }
      } else if (f0.p) {
        follow(w, r, N, A, dt, scale);
      } else continue;
      out.welds.push(w);
    } else if (e.type === 'melt') {
      if (e.source === 'plan' && e.event != null) {
        if (o.events !== false) {
          out.claimed.add(e.event);
          if (r.e.kind === 'launch')
            (out.wired ||= new Map()).set(e.event, { ...r.e, a: f0.a || r.e.a, b: f0.b || r.e.b });
        }
        continue;
      }
      if (e.take && (e.name || e.surface) && !isLaunch(e) && e.generate !== true) {
        const take = (scene.takes || []).find((k) => k.id === e.take);
        const m =
          take &&
          (meltsOf(take).find((m) => m.name === e.name) || (e.surface ? { name: e.name, surface: e.surface } : null));
        const s = m ? surf(take, m) : null;
        if (s) {
          done.add(take.id + '/' + m.name);
          out.melts.push(s);
          continue;
        }
      }
      const m = { ...X, id, intensity: I },
        a = vector('a'),
        b = vector('b'),
        p = vector('p');
      delete m.take;
      delete m.name;
      delete m.surface;
      if (e.take != null) m.fromTake = e.take;
      if (Array.isArray(m.coils) && m.coils[0]?.length === 3 && a && b) {
        const p = a(A),
          q = b(A),
          d = [0, 1, 2].map((c) => q[c] - p[c]),
          l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
        m.coils = m.coils.map((c) => ((c[0] - p[0]) * d[0] + (c[1] - p[1]) * d[1] + (c[2] - p[2]) * d[2]) / l2);
      }
      const rad = e.radius || 1;
      if (!m.kind && (m.path || m.arrive)) m.kind = 'transfer';
      if (e.take != null) {
        const tk0 = (scene.takes || []).find((k) => k.id === e.take);
        if (isLaunch(m)) {
          if (!Number.isFinite(m.impact) && !Number.isFinite(m.t0))
            m.impact = tk0?.phases?.contact ?? tk0?.hero?.phases?.contact;
        }
        //
        else if (m.kind === 'transfer' && a && b && !m.path && !a.fixed) {
          const mid = (t) => {
            const p = a(t),
              q = b(t);
            return [0, 1, 2].map((c) => (p[c] + q[c]) / 2);
          };
          out.melts.push({
            ...m,
            kind: 'charge',
            center: mid,
            axis: (t) => {
              const p = a(t),
                q = b(t);
              return [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
            },
            stretch: (t) => clamp(dist(a(t), b(t)) / (2 * (e.radius || 1)) + 0.6, 1, 3.5),
          });
          continue;
        }
      }
      const val0 = (g) => g && (g.fixed || g);
      if (isLaunch(m)) {
        m.kind = 'launch';
        m.intensity = 1;
        m.a = val0(a) || e.from;
        m.b = val0(b) || e.to;
        if (![m.t0, m.impact, m.contact].some(Number.isFinite)) m.t0 = tk(r.k0) - f0.since;
        if (e.follow) m.b = follower(scene, e.follow, val0(b) || e.to, A, B, out, e.follow.t ?? A);
        if (e.event != null) (out.claimed.add(e.event), out.claimed.add('#' + e.event));
        finishLaunch(m, out);
        out.melts.push(m);
        continue;
      }
      if (!m.kind) m.kind = a && b && dist(a(A), b(A)) > 1.2 * rad ? 'stream' : 'charge';
      if (m.kind === 'transfer') {
        m.t0 ??= m.start ?? tk(r.k0);
        m.t1 ??= tk(r.k1);
      }
      const val = (g) => g.fixed || g;
      if (m.kind === 'charge') {
        const c = p && !a ? p : a || p;
        if (c) m.center = val(c);
        delete m.a;
        delete m.b;
        if (e.direction) m.axis ||= e.direction;
      } else {
        if (a) m.a = val(a);
        if (b) m.b = val(b);
      }
      if (f0.K != null && r.s.some((s) => s && s.K !== f0.K)) m.kelvin = scalar((s) => s.K, true);
      out.melts.push(m);
    } else if (e.type === 'plume' || e.type === 'vent') {
      const p = vector('p'),
        d = vector('d');
      if (!p) continue;
      //
      const vent = e.type === 'vent',
        fromTake = (e.take != null || /:plume\.|\/plume\d/.test(id)) && !over[r.e.id]?.radius;
      //
      const listed = (scene.burns || []).filter((q) => q.take != null && q.id === r.e.id);
      const sized = fromTake && listed.length > 0;
      let rr = (e.radius || (vent ? 0.5 * (e.scale || 1) : 0.3)) * (fromTake ? (o.takePlume ?? (sized ? 1 : 0.8)) : 1);
      //
      let on = 0;
      for (const s of r.s) if (s && s.I > 0.05) on += dt;
      if (e.burn && e.burn.t1 > e.burn.t0) on = e.burn.t1 - e.burn.t0;
      else if (e.gate != null) {
        let best = 0,
          c = 0;
        for (const s of r.s) {
          c = s && s.I > 0.2 ? c + dt : 0;
          best = Math.max(best, c);
        }
        on = best;
      } else if (fromTake) {
        let best = 0,
          c = 0;
        for (const s of r.s) {
          c = s && s.I > 0.2 ? c + dt : 0;
          best = Math.max(best, c);
        }
        on = best;
      }
      let kind =
        e.kind === 'main' || e.kind === 'rcs' || e.kind === 'vent' ? e.kind : vent ? 'vent' : on < 0.7 ? 'rcs' : 'main';
      //
      if (o.leanPlumes && listed.length && !vent && !over[r.e.id]?.radius) {
        const tk1 = (scene.takes || []).find((q) => q.id === listed[0].take),
          nm = id.split(':plume.')[1];
        const H =
          nm &&
          Object.values(tk1?.instances || {})
            .map((i) => scene.get?.(i))
            .find((q) => q?.model?.meta?.thrusters && q.model.sockets?.some((s) => s.name === nm));
        const sk = H && H.model.sockets.find((s) => s.name === nm);
        if (sk?.size > 0 && H.rest) {
          rr = Math.min(rr, sk.size * (Math.hypot(H.rest[0], H.rest[1], H.rest[2]) || 1));
          const th = H.model.meta.thrusters;
          if (th.main && !e.kind) kind = th.main.includes(nm) || th.tow?.includes(nm) ? 'main' : 'rcs';
        }
      }
      if (sized) {
        X.burns = listed.map((q) => ({ t0: q.t0, t1: q.t1, level: q.level ?? 1 }));
      }
      out.plumes.push({
        ...X,
        id,
        kind,
        radius: rr,
        length: e.length || (vent ? 14 * (e.scale || 1) : undefined),
        thrust: I,
        pose: (t) => ({ pos: p(t), dir: d ? d(t) : [0, -1, 0] }),
      });
    } else if (e.type === 'sparks' && f0.p) {
      let k = r.k0,
        run = 0;
      while (k <= r.k1) {
        const s = r.s[k];
        if (!s) {
          k++;
          continue;
        }
        let j = k;
        while (j < N - 1 && r.s[j + 1] && r.s[j + 1].since >= r.s[j].since) j++;
        const a0 = Math.max(A, tk(k) - s.since),
          a1 = j === N - 1 ? B : tk(j) + dt * 0.5,
          span = a1 - a0;
        const near = [...recs.values()].some(
          (x) => x.e.type === 'weld' && x.s[k]?.p && dist(x.s[k].p, s.p) < 3 * (x.e.scale || 1),
        );
        if (!near) {
          const rid = run++ ? id + '#' + run : id;
          const paired = e.source === 'plan' && e.light != null && own && typeof e.light !== 'number';
          if (paired) scene.dropLight(e.light);
          if ((span > 1.5 || e.asWeld || paired) && e.asWeld !== false) {
            const sc = e.scale || clamp((e.speed || 10) / 14, 0.03, 40);
            const vals = new Float32Array(N);
            for (let i = k; i <= j; i++) vals[i] = r.s[i].I;
            const w = {
              id: rid,
              normal: s.d || [0, 1, 0],
              scale: sc,
              spatter: clamp((e.count || 20) / 30, 0.5, 1.5),
              window: [A, B],
              intensity: k === 0 && j === N - 1 ? 1 : channel({ t0: A, dt, values: vals }), //
              light:
                typeof e.light === 'number'
                  ? e.light
                  : paired
                    ? (o.sparksLight ?? 1)
                    : e.source === 'plan' && scene.dropLight
                      ? dist(s.p, camP) > 150 * sc
                        ? 0
                        : 0.5
                      : !scene.dropLight && planLit(s.p)
                        ? 0
                        : (o.sparksLight ?? 0.7),
            };
            follow(w, r, N, A, dt, sc, k, j);
            out.welds.push(w);
            //
            const site =
              e.source === 'plan' &&
              (shot.animation?.work || []).find((q) => q.a && q.b && segDist(s.p, q.a, q.b) < (q.size || 3));
            if (site) {
              w.normal = site.normal || w.normal;
              if (w.seam.length > 1) w.seam = w.seam.map((p) => onSeg(p, site.a, site.b));
            }
            if (X.lift != null) w.lift = X.lift;
          } else
            out.bursts.push({
              ...X,
              id: rid,
              kind: 'emit',
              t: a0,
              position: s.p,
              direction: s.d || [0, 1, 0],
              size: (e.size ?? 0.15) * 0.2,
              duration: span > 0.4 ? span : 0,
              count: e.count || 40,
            });
        }
        k = j + 1;
      }
    } else if (e.type === 'debris' || e.type === 'impact' || e.type === 'breach') {
      if (e.type === 'debris') out.fields.push({ ...X, id, center: e.center || f0.p, t0: e.t0 ?? A });
      else {
        const TK = e.take != null && e.t != null && (scene.takes || []).find((k) => k.id === e.take);
        out.bursts.push({
          ...X,
          id,
          kind: e.type,
          t: TK?.toFilm ? TK.toFilm(e.t) : (e.t ?? tk(r.k0) - f0.since),
          pos: f0.p,
          normal: e.normal || f0.d || [0, 1, 0],
          scale: e.scale || R * 0.1,
          strength: e.strength ?? f0.I,
        });
      }
    }
  }
  for (const take of scene.takes || []) {
    if (!inShot(take, shot)) continue;
    for (const m of meltsOf(take)) {
      if (done.has(take.id + '/' + m.name) || m.standIn) continue;
      const s = surf(take, m);
      if (s) out.melts.push(s);
    }
    const deb = list(take.debris).filter((d) => !d.standIn);
    if (deb.length && take.rec) {
      const X = takeSpace(take),
        rate = take.rate || take.transform?.rate || 1;
      let st,
        stT = NaN;
      const at = (t) => {
        if (t !== stT) {
          st = take.rec.stateAt(clamp((t - (take.start || 0)) * rate, 0, take.rec.duration), st);
          stT = t;
        }
        return st.channels;
      };
      for (const d of deb) {
        const c = at(A)[d.name + '.pos'];
        if (!c) continue;
        const n = c.length / 3,
          P = new Float32Array(n * 3),
          V = new Float32Array(n * 3);
        out.tracks.push({
          id: take.id + ':' + d.name,
          kind: d.kind || 'chip',
          count: n,
          sizeScale: X.s,
          offset: X.P,
          sample: (t) => {
            const C = at(t),
              p = C[d.name + '.pos'],
              v = C[d.name + '.vel'];
            for (let i = 0; i < n * 3; i += 3) {
              const q = qrot(X.Q, [p[i] * X.s, p[i + 1] * X.s, p[i + 2] * X.s]);
              P[i] = q[0];
              P[i + 1] = q[1];
              P[i + 2] = q[2];
              if (v) {
                const u = qrot(X.Q, [v[i] * X.s * rate, v[i + 1] * X.s * rate, v[i + 2] * X.s * rate]);
                V[i] = u[0];
                V[i + 1] = u[1];
                V[i + 2] = u[2];
              }
            }
            return { pos: P, vel: V, temp: C[d.name + '.temp'], size: C[d.name + '.size'] };
          },
        });
      }
    }
  }
  if (o.impacts !== false) {
    const en = (e) => (e.impulse || 1) * (e.speed || 1);
    const ev = (scene.events || [])
      .filter(
        (e) =>
          (e.type || 'impact') === 'impact' &&
          e.position &&
          e.t >= A &&
          e.t < B &&
          (e.speed ?? 0) > (o.impactSpeed ?? 1.0) &&
          (e.take == null || o.impacts || e.strength != null || e.kind) &&
          dist(e.position, focus) < 8 * R,
      )
      .sort((a, b) => en(b) - en(a));
    const top = ev.length ? en(ev[0]) : 1,
      kept = [];
    for (const e of ev) {
      if (kept.length >= (o.maxImpacts || 5) || en(e) < 0.15 * top) break;
      if (kept.some((h) => Math.abs(h.t - e.t) < 0.4)) continue;
      const I = typeof e.a === 'string' ? scene.get?.(e.a) : null;
      const sc = e.scale || (I?.radius ? clamp(I.radius, R * 0.03, R * 0.5) : R * 0.15);
      kept.push({
        id: 'impact' + e.t.toFixed(3),
        kind: 'impact',
        t: e.t,
        pos: v3(e.position),
        normal: e.normal ? v3(e.normal) : [0, 1, 0],
        speed: e.speed,
        scale: sc,
        count: 40 + Math.round((80 * en(e)) / top),
        ...heavy(e),
      });
    }
    function heavy(e) {
      const k = en(e) / top,
        hard = o.impacts === 'heavy' || e.strength != null || e.kind === 'breach';
      //
      return hard
        ? {
            kind: e.kind || 'impact',
            strength: e.strength ?? 0.5 + 0.5 * k,
            chunks: e.chunks,
            count: e.count,
            hot: e.hot,
          }
        : { strength: 0.25 + 0.2 * k, chunks: 0, count: 30 + Math.round(50 * k), hot: e.hot };
    }
    out.bursts.push(...kept);
  }
  return out;
}

//
//
export function follower(scene, follow, p, A, B, out, t0 = A) {
  const id = typeof follow === 'string' ? follow : follow?.id,
    g = follow?.group;
  const P0 = typeof p === 'function' ? p(t0) : [...p];
  if (!scene.poseAt || id == null) return p;
  const n = Math.max(2, Math.ceil((B - A) * 30) + 1),
    dt = (B - A) / (n - 1);
  const M0 = Array.from(scene.poseAt(id, t0, g) || []);
  if (M0.length < 16) return p;
  //
  const d = [P0[0] - M0[12], P0[1] - M0[13], P0[2] - M0[14]];
  const L = [0, 4, 8].map(
    (c) => (d[0] * M0[c] + d[1] * M0[c + 1] + d[2] * M0[c + 2]) / (M0[c] ** 2 + M0[c + 1] ** 2 + M0[c + 2] ** 2 || 1),
  );
  const tab = new Float64Array(n * 3);
  for (let k = 0; k < n; k++) {
    const M = scene.poseAt(id, Math.min(B - 1e-4, A + k * dt), g);
    for (let c = 0; c < 3; c++) tab[k * 3 + c] = M[12 + c] + M[c] * L[0] + M[4 + c] * L[1] + M[8 + c] * L[2];
  }
  return (t) => {
    const x = clamp((t - A) / dt, 0, n - 1),
      i = Math.min(n - 2, x | 0),
      u = x - i,
      o = i * 3;
    return [0, 1, 2].map((c) => tab[o + c] + (tab[o + 3 + c] - tab[o + c]) * u);
  };
}
function bodyFollower(take, body, p, t0) {
  const X = takeSpace(take),
    rate = take.rate || take.transform?.rate || 1,
    rec = take.rec;
  let st;
  const at = (t) => {
    st = rec.stateAt(clamp((t - (take.start || 0)) * rate, 0, rec.duration), st);
    const g = st.get(body);
    return g ? X.w(g.position) : null;
  };
  const o = at(t0);
  if (!o) return p;
  return (t) => {
    const q = at(t);
    return [p[0] + q[0] - o[0], p[1] + q[1] - o[1], p[2] + q[2] - o[2]];
  };
}
//
export function finishLaunch(m, out) {
  if (m.drops?.length && (m.spatter ?? 1) > 0) {
    const T = launchTimes(m),
      k = m.spatter ?? 1,
      L = m.drops
        .filter((q) => q.t < out.t0 + out.duration)
        .map((q, i) => ({
          ...q,
          radius: q.radius * 1.25 * Math.min(1.5, 0.5 + 0.5 * k),
          life: 1.5 + 1.0 * ((i * 0.618) % 1),
          temperature: 2700 + 500 * ((i * 0.382) % 1),
        }));
    if (L.length) {
      const at = (v, t) => (typeof v === 'function' ? v(t) : v);
      out.bursts.push({
        id: `${m.id}:drops`,
        kind: 'globs',
        t: Math.min(...L.map((q) => q.t)),
        position: at(m.b, T.contact),
        drops: L,
      });
    }
  }
  const T = launchTimes(m),
    k = m.spatter ?? 1;
  if (!(k > 0) || T.contact >= out.t0 + out.duration) return;
  const at = (v, t) => (typeof v === 'function' ? v(t) : v),
    a = at(m.a || m.from, T.contact),
    b = at(m.b || m.to, T.contact + 0.1);
  const l = dist(a, b) || 1,
    n = m.normal || [0, 1, 2].map((c) => (a[c] - b[c]) / l),
    ref = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]],
    un = (v) => {
      const h = Math.hypot(...v) || 1;
      return v.map((x) => x / h);
    };
  const u = un(cr(n, ref)),
    v = cr(n, u),
    R = T.R;
  [0.4, 2.3, 3.9].forEach((ang, i) => {
    const s = [0, 1, 2].map((c) => u[c] * Math.cos(ang) + v[c] * Math.sin(ang));
    out.bursts.push({
      id: `${m.id}:spatter${i}`,
      kind: 'emit',
      t: T.contact + 0.02 * i,
      duration: 0.25 + 0.1 * i,
      position: [0, 1, 2].map((c) => b[c] + s[c] * 1.8 * R + n[c] * 0.8 * R),
      direction: un([0, 1, 2].map((c) => s[c] + n[c] * 0.45)),
      spread: 0.45,
      speed: [0.25 * T.speed, 0.7 * T.speed].map((x) => clamp(x, 3 * R, 12 * R)),
      count: Math.round((i ? 22 : 36) * k),
      life: [0.6, 1.5],
      size: [0.02 * R, 0.05 * R],
      hot: 1,
      temperature: [2500, 3000],
    });
  });
}

//
function mouthOf(scene, site, a, b, R, T, A, B) {
  const I = scene.get?.(site.instance),
    J = I?.model?.joints;
  if (!J || !I.rest || !scene.poseAt) return null;
  const l = dist(a, b) || 1,
    d = [0, 1, 2].map((c) => (b[c] - a[c]) / l),
    M0 = I.rest,
    dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const t0 = A,
    t1 = B;
  if (!(t1 > t0 + 0.1)) return null;
  for (const j of J) {
    if (j.type !== 'slider' || !j.pivot || !j.axis) continue;
    const [x, y, z] = j.pivot,
      [i, k, w] = j.axis,
      q = [0, 1, 2].map((c) => M0[c] * x + M0[4 + c] * y + M0[8 + c] * z + M0[12 + c] - a[c]);
    const ax = [0, 1, 2].map((c) => M0[c] * i + M0[4 + c] * k + M0[8 + c] * w),
      al = dot(q, d);
    if (
      Math.abs(dot(ax, d)) < 0.95 * Math.hypot(...ax) ||
      Math.abs(al) > Math.min(5 * R, l / 3) ||
      Math.hypot(...q.map((v, c) => v - d[c] * al)) > 2 * R
    )
      continue;
    const n = Math.min(200, Math.ceil((t1 - t0) * 30)),
      V = new Float32Array(n + 1);
    let top = 0;
    for (let s = 0; s <= n; s++) {
      const t = Math.min(B - 1e-3, t0 + ((t1 - t0) * s) / n),
        P = scene.poseAt(I.id, t, j.name),
        Q = scene.poseAt(I.id, t, 'root') || M0;
      if (!P) return null;
      V[s] = Math.max(0, -dot([P[12] - Q[12], P[13] - Q[13], P[14] - Q[14]], d));
      top = Math.max(top, V[s]);
    }
    if (top > 0.05 * R && top < 4 * R) return channel({ t0, dt: (t1 - t0) / n, values: V });
  }
  return null;
}

//
export function readFeed(take) {
  const f = take?.meltFeed;
  if (!f || !Number.isFinite(f.tContact) || !f.from) return null;
  const rate = take.rate || take.transform?.rate || 1,
    rec = take.rec,
    start = take.start || 0;
  const out = { f, contact: f.tContact, at: typeof f.targetAt === 'function' ? (t) => v3(f.targetAt(t)) : null };
  const ch = f.profile || 'meltFeed',
    dur = f.feed || f.t1 - f.t0 || 2;
  let st = rec?.stateAt?.(0);
  if (st?.channels?.[ch]) {
    const n = 64,
      span = dur * 1.05,
      q = new Float32Array(n + 1),
      c = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      st = rec.stateAt(clamp((f.tContact + (span * i) / n - start) * rate, 0, rec.duration), st);
      q[i] = Math.max(0, st.channels[ch][0]);
      if (i) c[i] = c[i - 1] + (q[i] + q[i - 1]) / 2;
    }
    if (c[n] > 0) {
      const mean = c[n] / n,
        peak = Math.max(...q);
      out.flow = channel({ t0: f.tContact, dt: span / n, values: q.map((v) => v / mean) });
      out.fed = ((c1) => (t) => {
        const x = clamp((t - f.tContact) / span, 0, 1) * n,
          i = Math.min(n - 1, x | 0);
        return c1[i] + (c1[i + 1] - c1[i]) * (x - i);
      })(c.map((v) => v / c[n]));
      out.peak = peak / mean;
    }
  }
  return out;
}

//
//
//
export function eventLaunches(ctx, info, out, o = {}) {
  const scene = ctx.scene,
    plan = scene.plan || ctx.plan || {},
    A = out.t0,
    B = A + out.duration;
  for (const ev of plan.events || []) {
    if (ev.kind !== 'melt' || (ev.shot != null && ev.shot !== info.shot.id) || !ev.from || !ev.to) continue;
    const take = (scene.takes || []).find((k) => (k.event ?? k.id) === ev.id);
    const x = o.overrides?.[ev.id] || {};
    if (x.off || out.claimed.has('#' + ev.id)) continue;
    const hasMelt = take && (takeMelts(take).length > 0 || out.melts.some((q) => q.fromTake === take.id));
    if (!(o.events === 'always' || out.claimed.has(ev.id) || (take && !hasMelt))) continue;
    const W = out.wired?.get(ev.id); //
    if (!W) out.fromPlan = true;
    if (!W && o.dropPlanMeltLights !== false && !(o.off || []).includes('melt')) {
      const mine = new Set([...(ev.replaces || []), ev.stage?.group, ...(ev.bodies || []).map((q) => q.id)]),
        par = new Map((plan.groups || []).map((g) => [g.id, g.parent]));
      const under = (g) => {
        for (let i = 0; g != null && i < 12; i++, g = par.get(g)) if (mine.has(g)) return true;
        return false;
      };
      (plan.lights || []).forEach((l, i) => {
        if (
          l.kind === 'melt' &&
          (under(l.group) || (l.group == null && l.position && dist(l.position, ev.to) < 4 * dist(ev.from, ev.to)))
        )
          scene.dropLight?.(l.id ?? 'plan' + i);
      });
    }
    //
    const beat =
      take &&
      (scene.events || []).find(
        (v) => v.take === take.id && /contact|impact|strike|hit/i.test(String(v.phase || v.name || '')),
      );
    const G0 = {};
    if (W) {
      for (const k of Object.keys(W))
        if (
          ![
            'type',
            'kind',
            'id',
            'event',
            'shots',
            'impact',
            't0',
            'kelvin',
            'tContact',
            'source',
            'since',
            'intensity',
            'take',
            'gate',
            'attach',
          ].includes(k)
        )
          G0[k] = W[k];
      if (W.kelvin !== 1900 || ev.kelvin != null) G0.kelvin = W.kelvin; //
      if (!W.follow) G0.follow = false;
    }
    //
    const site = (scene.sites || []).find(
      (s) => s.kind === 'melt' && (s.event ?? s.id) === ev.id && s.applied && s.gap?.exact,
    );
    if (
      site &&
      !take &&
      dist(site.gap.a, ev.from) < 4 * (ev.radius || 2) &&
      dist(site.gap.b, ev.to) < 4 * (ev.radius || 2) &&
      dist(site.gap.a, site.gap.b) > 1
    ) {
      const l = dist(site.gap.a, site.gap.b);
      G0.a = [...site.gap.a];
      G0.b = [...site.gap.b];
      if (site.gap.radius > 0) G0.radius = site.gap.radius;
      G0.normal = [0, 1, 2].map((c) => (G0.a[c] - G0.b[c]) / l);
    }
    const FD = o.meltFeed === false ? null : readFeed(take),
      F0 = {};
    if (FD) {
      const f = FD.f;
      Object.assign(F0, { speed: f.speed, feed: f.feed, follow: f.follow, radius: f.radius, a: f.from, b: f.to });
      for (const k in F0) if (F0[k] == null) delete F0[k];
    }
    const X0 = { ...G0, ...F0, ...(take?.extra?.fx || take?.extra?.launch || take?.meta?.fx || {}), ...x },
      contact =
        X0.impact ??
        FD?.contact ??
        W?.impact ??
        take?.phases?.contact ??
        beat?.t ??
        (ev.tContact != null ? A + ev.tContact : (ev.filmTime ?? A + 1.5));
    const R = X0.radius || ev.radius || 2.5,
      L = dist(ev.from, ev.to),
      said = +(/(\d+(?:\.\d+)?)\s*m\/s/.exec(ev.cause || '') || [])[1];
    const speed = X0.speed || ev.speed || said || 8 * R;
    //
    const m = {
      id: ev.id,
      kind: 'launch',
      a: ev.from,
      b: ev.to,
      speed,
      feed: ev.feed ?? clamp(0.7 * (B - contact), 0.4, (1.5 * L) / speed),
      normal: ev.normal,
      ...X0,
      radius: R,
      impact: contact,
    };
    if (W && Number.isFinite(W.t0) && m.t0 == null && m.speed === W.speed && contact === W.impact) m.t0 = W.t0;
    let f = m.follow ?? take?.extra?.receiver ?? take?.receiver ?? (ev.bodies || [])[1]?.follow;
    if (FD?.at && !x.follow && x.follow !== false && (Array.isArray(m.b) || ArrayBuffer.isView(m.b))) {
      //
      const p0 = v3(m.b),
        r0 = FD.at(A),
        n = Math.ceil((B - A) * 30) + 1,
        tab = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        const q = FD.at(A + ((B - A) * k) / (n - 1));
        for (let c = 0; c < 3; c++) tab[k * 3 + c] = p0[c] + q[c] - r0[c];
      }
      m.b = (t) => {
        const u = clamp((t - A) / (B - A), 0, 1) * (n - 1),
          i = Math.min(n - 2, u | 0),
          w = u - i;
        return [0, 1, 2].map((c) => tab[i * 3 + c] + (tab[i * 3 + 3 + c] - tab[i * 3 + c]) * w);
      };
      f = false;
    }
    if (f == null && take?.rec?.stateAt) {
      //
      const body = (take.rec.bodies || []).find((q) => /recv|receiv|mou?ld|carriage/i.test(String(q.name ?? q.id)))?.id;
      if (body != null) {
        m.b = bodyFollower(take, body, m.b, contact);
        f = false;
      }
    }
    if (f == null && !take) f = (ev.bodies || [])[1]?.id;
    if (f != null && f !== false) m.b = follower(scene, f, m.b, A, B, out);
    delete m.follow;
    const p = typeof m.b === 'function' ? m.b(contact) : m.b;
    if (site && m.launchDepth == null && m.mouth == null && Array.isArray(m.a) && dist(m.a, site.gap.a) < R) {
      const mo = mouthOf(scene, site, m.a, p, R, launchTimes(m), A, B);
      if (mo) m.mouth = mo;
    }
    if (site && m.basin === undefined && o.basin !== false && Array.isArray(m.a)) {
      const I = scene.get?.(site.instance),
        l = dist(m.a, site.gap.b) || 1;
      if (I && dist(p, site.gap.b) < 2 * R) {
        const ax = m.normal ? m.normal.map((v) => -v) : [0, 1, 2].map((c) => (site.gap.b[c] - m.a[c]) / l);
        const bs = basinOf(
          I,
          I.moving && !I.still ? p : site.gap.b,
          ax,
          R,
          I.moving && !I.still ? scene.poseAt(I.id, contact) : I.rest,
        );
        if (bs) m.basin = bs;
      }
    }
    //
    out.bursts = out.bursts.filter(
      (q) => !(q.kind === 'emit' && Math.abs(q.t - contact) < 0.4 && dist(q.position, p) < 5 * R),
    );
    if (FD && Math.abs(FD.contact - contact) < 0.05) {
      if (FD.flow) Object.assign(m, { flow: FD.flow, fed: FD.fed });
      m.feedInfo = {
        mass: FD.f.mass,
        impulse: FD.f.impulse,
        peakForce: FD.f.peakForce,
        recoil: FD.f.peakRecoil,
        tPeak: FD.f.tPeak,
      };
      const at = (t) => (typeof m.b === 'function' ? m.b(t) : m.b);
      if (FD.at && o.drops !== false)
        m.drops = (FD.f.splash || [])
          .filter((q) => q.position && q.velocity && Number.isFinite(q.t))
          .map((q) => {
            const a = at(q.t),
              z = FD.at(q.t);
            return {
              t: q.t,
              position: [0, 1, 2].map((c) => q.position[c] + a[c] - z[c]),
              velocity: v3(q.velocity),
              radius: q.radius || 0.06 * R,
            };
          });
    }
    finishLaunch(m, out);
    out.melts.push(m);
  }
}

//
function follow(w, r, N, A, dt, scale, k0 = r.k0, k1 = r.k1) {
  const P = [],
    cum = [0],
    at = new Float32Array(N);
  let have = 0;
  for (let k = k0; k <= k1; k++) {
    const p = r.s[k]?.p;
    if (p) {
      if (!P.length) P.push(p);
      else {
        const d = dist(p, P[P.length - 1]);
        if (d > 0.2 * scale) {
          cum.push(cum[cum.length - 1] + d);
          P.push(p);
        }
      }
      have = cum[cum.length - 1];
    }
    at[k] = have;
  }
  for (let k = k1; k < N; k++) at[k] = have;
  if (P.length < 2) {
    w.seam = [P[0]];
    w.progress = 0;
    return;
  }
  for (let k = 0; k < N; k++) at[k] /= have;
  w.seam = P;
  w.progress = channel({ t0: A, dt, values: at });
}

//
const RUN = 64;
function runBounds(V, X) {
  const n = Math.ceil(X.length / (3 * RUN)),
    B = new Float64Array(n * 6);
  for (let r = 0; r < n; r++) {
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = r * 3 * RUN, e = Math.min(X.length - (X.length % 3), i + 3 * RUN); i < e; i++) {
      const j = X[i] * 3,
        x = V[j],
        y = V[j + 1],
        z = V[j + 2];
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      z1 = Math.max(z1, z);
    }
    const c = r * 6;
    B[c] = x0;
    B[c + 1] = y0;
    B[c + 2] = z0;
    B[c + 3] = x1;
    B[c + 4] = y1;
    B[c + 5] = z1; //
  }
  return B;
}

//
//
export function seamRuns(scene, sets, focus = [], fast = true) {
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const un = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const probes = [],
    K = 16,
    REACH = 8,
    NONE = -1e9;
  sets.forEach((set, si) =>
    set.forEach((w) => {
      const S = w.seam,
        sc = w.scale || 1;
      if (w.trail != null) return;
      w.trail = 0;
      if (!Array.isArray(S) || S.length < 2 || w.frame || w.lead != null || !w.normal) return;
      const a = S[0],
        L = dist(a, S[S.length - 1]),
        fo = focus[si];
      if (L < 0.2 * sc) return;
      //
      if (fo?.radius && (dist(a, fo.center) > Math.max(2.5 * fo.radius, 20 * sc) || sc < fo.radius / 80)) return;
      const n = un(w.normal),
        d0 = sub3(a, S[S.length - 1]),
        dn = dot(d0, n),
        d = un([d0[0] - n[0] * dn, d0[1] - n[1] * dn, d0[2] - n[2] * dn]); //
      const side = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]];
      let max = REACH * sc;
      for (const q of set)
        if (q !== w && Array.isArray(q.seam) && q.seam[0])
          for (const p of [q.seam[0], q.seam[q.seam.length - 1]]) {
            const v = sub3(p, a),
              b = dot(v, d);
            if (b > -0.3 * sc && dot(v, v) - b * b < sc * sc) max = Math.min(max, Math.max(0, b - 0.6 * sc));
          }
      if (max > 1.5 * sc)
        probes.push({
          w,
          a,
          d,
          n,
          side,
          sc,
          max,
          L: Math.min(L, 2 * sc),
          clip: Infinity,
          h: new Float32Array(K + 1).fill(NONE),
        });
      if (fo?.t != null) probes[probes.length - 1].t = fo.t;
    }),
  );
  if (!probes.length) return;
  const U = new Float64Array(9),
    runs = new Map();
  for (const I of scene.instances || []) {
    if (!I?.model?.mesh || !I.rest) continue;
    let held = null;
    const here = probes.filter((P) => !I.center || dist(P.a, I.center) < (I.radius || 1e9) + P.max);
    //
    const ok = here.filter((P) => {
      if (!I.moving || I.still) return true;
      if (P.t == null || I.radius < 8 * P.sc || !scene.poseAt) return false;
      held ||= new Map();
      if (!held.has(P.t[0])) {
        const m1 = scene.poseAt(I.id, P.t[0]),
          m2 = scene.poseAt(I.id, P.t[1]);
        let same = !!m1 && !!m2 && (!scene.visibleAt || !!scene.visibleAt(I.id, P.t[0]));
        for (let j = 0; same && j < 16; j++)
          same = Math.abs(m1[j] - I.rest[j]) < 1e-3 && Math.abs(m2[j] - I.rest[j]) < 1e-3;
        held.set(P.t[0], same);
      }
      return held.get(P.t[0]);
    });
    const M0 = (I.lods && I.lods[1]) || I.model;
    if (!ok.length || !M0.mesh?.indices) continue;
    const R = I.rest,
      k2 = R[0] ** 2 + R[1] ** 2 + R[2] ** 2 || 1,
      k = Math.sqrt(k2);
    const dir = (p) => [0, 4, 8].map((c) => (p[0] * R[c] + p[1] * R[c + 1] + p[2] * R[c + 2]) / k);
    const V = M0.mesh.positions,
      X = M0.mesh.indices;
    let CH = null;
    if (fast && ok.length > 1 && X.length > 3 * RUN * 4) {
      CH = runs.get(X);
      if (!CH) runs.set(X, (CH = runBounds(V, X)));
    }
    for (const P of ok) {
      const [ax, ay, az] = dir([P.a[0] - R[12], P.a[1] - R[13], P.a[2] - R[14]]).map((v) => v / k),
        a = [ax, ay, az],
        d = dir(P.d),
        n = dir(P.n),
        s = dir(P.side),
        sc = P.sc / k;
      for (const j of [].concat(I.model.meta?.seams || [])) {
        const A = j?.a || j?.points?.[0],
          B = j?.b || j?.points?.[j.points.length - 1];
        if (!A || !B) continue;
        const e = sub3(B, A),
          m = Math.hypot(...e);
        if (m < 1e-6) continue;
        const u = un(e),
          c = dot(u, d),
          r = sub3(a, A),
          t = dot(r, u);
        if (Math.abs(c) > 0.97 && dot(r, r) - t * t < (0.6 * sc) ** 2 && t > -sc && t < m + sc) {
          P.clip = Math.min(P.clip, Math.max(0, c > 0 ? m - t : t) * k);
          P.joint = true;
        }
      }
      const [dx, dy, dz] = d,
        [nx, ny, nz] = n,
        [sx, sy, sz] = s,
        lo = -P.L / k,
        hi = P.max / k,
        H = 1.5 * sc,
        W = 0.3 * sc,
        rad = hi + H,
        step = hi / K,
        out = P.h;
      for (let i = 0; i + 2 < X.length; i += 3) {
        if (CH && rad > 0 && i % (3 * RUN) === 0) {
          const c = (i / (3 * RUN)) * 6; //
          if (
            CH[c] - ax > rad ||
            ax - CH[c + 3] > rad ||
            CH[c + 1] - ay > rad ||
            ay - CH[c + 4] > rad ||
            CH[c + 2] - az > rad ||
            az - CH[c + 5] > rad
          ) {
            i += 3 * RUN - 3;
            continue;
          }
        }
        const i0 = X[i] * 3,
          i1 = X[i + 1] * 3,
          i2 = X[i + 2] * 3;
        if (
          V[i0] - ax > rad
            ? V[i1] - ax > rad && V[i2] - ax > rad
            : ax - V[i0] > rad && ax - V[i1] > rad && ax - V[i2] > rad
        )
          continue;
        if (
          V[i0 + 1] - ay > rad
            ? V[i1 + 1] - ay > rad && V[i2 + 1] - ay > rad
            : ay - V[i0 + 1] > rad && ay - V[i1 + 1] > rad && ay - V[i2 + 1] > rad
        )
          continue;
        if (
          V[i0 + 2] - az > rad
            ? V[i1 + 2] - az > rad && V[i2 + 2] - az > rad
            : az - V[i0 + 2] > rad && az - V[i1 + 2] > rad && az - V[i2 + 2] > rad
        )
          continue;
        for (let v = 0; v < 9; v += 3) {
          const j = X[i + v / 3] * 3,
            x = V[j] - ax,
            y = V[j + 1] - ay,
            z = V[j + 2] - az;
          U[v] = x * dx + y * dy + z * dz;
          U[v + 1] = x * sx + y * sy + z * sz;
          U[v + 2] = x * nx + y * ny + z * nz;
        }
        const u0 = Math.min(U[0], U[3], U[6]),
          u1 = Math.max(U[0], U[3], U[6]);
        if (
          u1 < lo ||
          u0 > hi ||
          Math.min(U[1], U[4], U[7]) > W ||
          Math.max(U[1], U[4], U[7]) < -W ||
          Math.min(U[2], U[5], U[8]) > H ||
          Math.max(U[2], U[5], U[8]) < -H
        )
          continue;
        const put = (m, h) => {
          if (h <= H && h * k > out[m]) out[m] = h * k;
        };
        //
        for (let v = 0; v < 9; v += 3)
          if (U[v] > 0 && U[v] < hi && Math.abs(U[v + 1]) < W) put(Math.min(K - 1, (U[v] / step) | 0), U[v + 2]);
        const det = (U[4] - U[7]) * (U[0] - U[6]) + (U[6] - U[3]) * (U[1] - U[7]);
        if (Math.abs(det) < 1e-14) continue;
        for (let m = Math.max(-1, Math.floor(u0 / step)); m < K && m * step <= u1; m++)
          for (let o = -1; o <= 1; o++) {
            const u = m < 0 ? lo * 0.5 : (m + 0.5) * step,
              v = m < 0 ? 0 : o * W * 0.7;
            const l0 = ((U[4] - U[7]) * (u - U[6]) + (U[6] - U[3]) * (v - U[7])) / det,
              l1 = ((U[7] - U[1]) * (u - U[6]) + (U[0] - U[6]) * (v - U[7])) / det,
              l2 = 1 - l0 - l1;
            if (l0 >= 0 && l1 >= 0 && l2 >= 0) put(m < 0 ? K : m, l0 * U[2] + l1 * U[5] + l2 * U[8]);
            if (m < 0) break;
          }
      }
    }
  }
  for (const P of probes) {
    const base = P.h[K];
    let m = 0;
    if (base > NONE) while (m < K && Math.abs(P.h[m] - base) < 0.12 * P.sc) m++;
    P.w.trail = Math.max(
      0,
      Math.min(base > NONE ? (m / K) * P.max - (m < K ? 0.4 * P.sc : 0) : P.joint ? P.max : 0, P.clip),
    );
  }
}

function onSeg(p, a, b) {
  const d = [0, 1, 2].map((c) => b[c] - a[c]),
    l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1,
    u = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2, -0.2, 1.2);
  return [0, 1, 2].map((c) => a[c] + d[c] * u);
}
const segDist = (p, a, b) => dist(p, onSeg(p, a, b));

//
const camOf = (ctx, info, t) => {
  try {
    return ctx.frameAt?.(t, info.index)?.camera || info.camera || null;
  } catch (err) {
    return info.camera || null;
  }
};
const headOf = (w) => (Array.isArray(w.seam) ? w.seam[0] : w.seam?.a || w.seam?.points?.[0] || w.a);

//
export function thinWelds(ctx, info, out) {
  const A = out.t0,
    D = out.duration,
    cams = [0.05, 0.5, 0.95].map((u) => camOf(ctx, info, A + u * D)).filter((c) => c?.position);
  if (!cams.length || !out.welds.length) return;
  const kept = [];
  out.welds = out.welds.filter((w) => {
    let p = headOf(w);
    if (!p || w.keep || w.closeLook === true) return true;
    if (typeof w.frame === 'function') {
      //
      const F = w.frame(Math.min(A + D - 1e-3, Math.max(A, w.window?.[0] ?? w.seam?.t0 ?? A)));
      if (F?.pos) {
        const r = qrot(F.q || [0, 0, 0, 1], p);
        p = [r[0] + F.pos[0], r[1] + F.pos[1], r[2] + F.pos[2]];
      }
    }
    const ppm = Math.max(
      ...cams.map((c) => ((w.scale || 1) * 540) / Math.max(1e-3, dist(p, c.position) * (c.tanHalfY || 0.4))),
    );
    if (ppm > 5) return true;
    w.distant = true;
    const span = w.window || (w.seam?.t0 != null ? [w.seam.t0, w.seam.t1] : [A, A + D]),
      gap = (30 * (w.scale || 1)) / ppm;
    if (
      kept.some(
        (k) =>
          dist(k.p, p) < gap &&
          dist(k.p, p) > 2 * (w.scale || 1) * 2 &&
          Math.min(k.s[1], span[1]) - Math.max(k.s[0], span[0]) > 0.3,
      )
    )
      return false;
    kept.push({ p, s: span });
    return true;
  });
}

//
export function muteJets(ctx, info, out, o = {}) {
  const rules = []
    .concat(o.mute || [], info.shot?.fx?.mute || [])
    .filter((r) => r && (r.shot == null || r.shot === info.shot.id));
  if (!rules.length) return;
  for (const r of rules) {
    const a = out.t0 + (r.from ?? -1e6),
      b = out.t0 + (r.to ?? 1e6),
      w = Math.max(0.02, r.ramp ?? 0.15),
      lv = r.level ?? 0;
    const tm = clamp(
      (Math.max(a, out.t0) + Math.min(b, out.t0 + out.duration)) / 2,
      out.t0,
      out.t0 + out.duration - 1e-3,
    );
    const match = (id) =>
      !r.ids ||
      []
        .concat(r.ids)
        .some((q) =>
          q.startsWith('*') ? id.endsWith(q.slice(1)) : q.endsWith('*') ? id.startsWith(q.slice(0, -1)) : id === q,
        );
    for (const p of out.plumes) {
      if (!match(String(p.id))) continue;
      if (r.near != null) {
        const q = (typeof p.pose === 'function' ? p.pose(tm) : p.pose || p)?.pos;
        if (!q) continue;
        const c = typeof r.near === 'number' ? camOf(ctx, info, tm)?.position : r.near.center,
          R = typeof r.near === 'number' ? r.near : r.near.radius;
        if (!c || dist(q, c) > R) continue;
      }
      const f = channel(p.thrust ?? p.intensity, 1);
      p.thrust = (t) => f(t) * (1 - (1 - lv) * ss(a - w, a, t) * (1 - ss(b, b + w, t)));
    }
  }
}

//
//
export function basinOf(I, b, axis, R, M0rest = I?.rest) {
  const M = (I?.lods && I.lods[1]) || I?.model;
  if (!M?.mesh?.indices || !M.parts || !M0rest) return null;
  const T = M0rest,
    k2 = T[0] ** 2 + T[1] ** 2 + T[2] ** 2 || 1,
    k = Math.sqrt(k2);
  const dir = (p) => [0, 4, 8].map((c) => (p[0] * T[c] + p[1] * T[c + 1] + p[2] * T[c + 2]) / k);
  const d = dir(axis),
    o = dir([b[0] - T[12], b[1] - T[13], b[2] - T[14]]).map((v) => v / k),
    r = R / k;
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]],
    un = (v) => {
      const h = Math.hypot(...v) || 1;
      return v.map((x) => x / h);
    };
  const u = un(cr(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    w = cr(d, u);
  const NR = 24,
    NA = 8,
    span = 6 * r,
    lo = -1.5 * r,
    hi = 5 * r,
    rays = [];
  for (let i = 0; i < NR; i++)
    for (let j = 0; j < NA; j++) {
      const rr = ((i + 0.3) / NR) * span,
        a = ((j + 0.37 * i) / NA) * 2 * Math.PI;
      rays.push([rr * Math.cos(a), rr * Math.sin(a)]);
    }
  const hit = new Float64Array(rays.length).fill(Infinity),
    V = M.mesh.positions,
    X = M.mesh.indices,
    Q = new Float64Array(9);
  const cell = span / 12,
    grid = new Map(),
    key = (x, y) => (Math.floor(x / cell) + 32) * 64 + Math.floor(y / cell) + 32;
  rays.forEach((q, i) => {
    const c = key(q[0], q[1]);
    (grid.get(c) || grid.set(c, []).get(c)).push(i);
  });
  const reach = span * 1.4 + hi;
  for (const P of M.parts) {
    if (P.role === 'melt' || P.role === 4 || !P.count) continue;
    const B = P.bounds;
    if (B && [0, 1, 2].some((c) => B.min[c] > o[c] + reach || B.max[c] < o[c] - reach)) continue;
    for (let i = P.start; i + 2 < P.start + P.count; i += 3) {
      for (let v = 0; v < 3; v++) {
        const j = X[i + v] * 3,
          x = V[j] - o[0],
          y = V[j + 1] - o[1],
          z = V[j + 2] - o[2];
        Q[v * 3] = x * u[0] + y * u[1] + z * u[2];
        Q[v * 3 + 1] = x * w[0] + y * w[1] + z * w[2];
        Q[v * 3 + 2] = x * d[0] + y * d[1] + z * d[2];
      }
      const x0 = Math.max(-span, Math.min(Q[0], Q[3], Q[6])),
        x1 = Math.min(span, Math.max(Q[0], Q[3], Q[6])),
        y0 = Math.max(-span, Math.min(Q[1], Q[4], Q[7])),
        y1 = Math.min(span, Math.max(Q[1], Q[4], Q[7]));
      if (x0 > x1 || y0 > y1 || Math.min(Q[2], Q[5], Q[8]) > hi || Math.max(Q[2], Q[5], Q[8]) < lo) continue;
      const det = (Q[4] - Q[7]) * (Q[0] - Q[6]) + (Q[6] - Q[3]) * (Q[1] - Q[7]);
      if (Math.abs(det) < 1e-14) continue;
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++)
        for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++)
          for (const n of grid.get((cx + 32) * 64 + cy + 32) || []) {
            const [px, py] = rays[n],
              l0 = ((Q[4] - Q[7]) * (px - Q[6]) + (Q[6] - Q[3]) * (py - Q[7])) / det,
              l1 = ((Q[7] - Q[1]) * (px - Q[6]) + (Q[0] - Q[6]) * (py - Q[7])) / det,
              l2 = 1 - l0 - l1;
            if (l0 < 0 || l1 < 0 || l2 < 0) continue;
            const z = l0 * Q[2] + l1 * Q[5] + l2 * Q[8];
            if (z > lo && z < hit[n]) hit[n] = z;
          }
    }
  }
  const prof = [];
  for (let i = 0; i < NR; i++) {
    const s = Array.from(hit.subarray(i * NA, i * NA + NA)).sort((p, q) => p - q);
    if (!isFinite(s[NA - 3])) break;
    prof.push([((i + 0.3) / NR) * span, s[NA >> 1]]);
  }
  if (prof.length < 8) return null;
  const depth = (prof[0][1] + prof[1][1]) / 2,
    top = Math.min(...prof.map((p) => p[1]));
  if (!(depth - top > 0.5 * r) || depth < 0.4 * r) return null;
  //
  let best = null;
  for (let rad = prof[3][0]; rad <= span; rad += span / 60)
    for (let pw = 1; pw <= 5; pw += 0.2) {
      let e = 0;
      for (const [x, z] of prof)
        if (x <= rad + span / 6) e += (depth * (1 - Math.min(x / rad, 1) ** pw) - z) ** 2 / (1 + 0);
      for (const [x, z] of prof) if (x > rad + span / 6) e += (top - z) ** 2 + top * top * 0.2;
      if (!best || e < best.e) best = { e, rad, pw };
    }
  if (!best || Math.sqrt(best.e / prof.length) > 0.25 * depth) return null;
  //
  const NP = 32,
    env = [];
  let hiZ = 0;
  for (let j = 0; j < NP; j++) {
    const x = (j / (NP - 1)) * best.rad * 1.1;
    let z = -Infinity;
    for (let i = 0; i < prof.length; i++)
      if (Math.abs(prof[i][0] - x) <= (span / NR) * 1.05)
        for (let q = 0; q < NA; q++)
          z = Math.max(z, depth - Math.max(hit[i * NA + q], Math.max(top, prof[i][1] - 0.3 * r)));
    hiZ = Math.max(hiZ, z);
    env.push(+(hiZ * k).toFixed(3));
  }
  return { depth: depth * k, radius: best.rad * k, power: +best.pw.toFixed(1), rise: env };
}

//
//
//
export function forgeSources(ctx, info, out, o = {}) {
  const scene = ctx.scene,
    mode = o.forge ?? true;
  if (mode === false || (o.off || []).includes('melt') || out.melts.length) return;
  const A = out.t0,
    B = A + out.duration,
    tm = (A + B) / 2,
    plan = new Map((scene.plan?.lights || []).map((l, i) => [String(l.id ?? 'plan' + i), l]));
  const yard = []
    .concat(scene.yard?.furnace || [])
    .filter((q) => q?.visible && q.center && !(q.shots && !q.shots.includes(info.shot.id)));
  yard.forEach((q, i) =>
    out.melts.push({
      id: `yard:furnace${i}`,
      kind: 'charge',
      center: q.center,
      axis: (q.normal || [0, 0, 1]).map((v) => -v),
      radius: typeof q.visible === 'number' ? q.visible : 0.5 * (q.radius || 30),
      light: 0,
      forge: true,
    }),
  );
  const F = scene.frameAt(tm, info.index);
  for (const [lid, L] of plan) {
    if (L.kind !== 'melt' || L.source === false || !(mode === 'always' || L.source || /forge|furnace/i.test(lid)))
      continue;
    if (
      (L.shots && !L.shots.includes(info.shot.id)) ||
      scene._drop?.has(lid) ||
      scene._drop?.has('melt:') ||
      (scene.active && !scene.active(L.id, F)) ||
      scene.replacedIn?.(L.id, F) ||
      (L.group != null && scene.replacedIn?.(L.group, F))
    )
      continue;
    let position = L.position || [0, 0, 0];
    if (L.group != null && scene.poseAt) {
      const T = scene.poseAt(L.group, F);
      if (T)
        position = [0, 1, 2].map(
          (c) => T[c] * position[0] + T[4 + c] * position[1] + T[8 + c] * position[2] + T[12 + c],
        );
    }
    const l = { id: lid, position, range: L.range || 60, radius: (L.range || 60) / 4 };
    const id = `${l.id}:forge`,
      over = o.overrides?.[id] || {};
    if (over.off) continue;
    let pair = null;
    for (const s of (scene.sockets?.('melt') || []).filter((s) => s.name === 'melt-a')) {
      if (scene.visibleAt && !scene.visibleAt(s.id, tm)) continue;
      const a = scene.socketAt(s.id, 'melt-a', tm),
        b = scene.socketAt(s.id, 'melt-b', tm);
      if (
        a &&
        b &&
        dist(
          l.position,
          a.position.map((v, c) => (v + b.position[c]) / 2),
        ) < Math.max(2 * dist(a.position, b.position), l.range || 0)
      ) {
        pair = { s, a, b };
        break;
      }
    }
    if (pair) {
      if (out.melts.some((m) => m.forge === pair.s.id)) continue;
      const { s, a, b } = pair,
        I = scene.get?.(s.id),
        k = I?.rest ? Math.hypot(I.rest[0], I.rest[1], I.rest[2]) || 1 : 1,
        R = (s.size || 2.5) * k,
        mv = I?.moving && !I.still;
      const bs =
        o.basin !== false && I
          ? basinOf(
              I,
              b.position,
              b.forward.map((v) => -v),
              R,
              mv ? scene.poseAt(I.id, tm) : I.rest,
            )
          : null;
      const tc = A - 6,
        speed = dist(a.position, b.position) / 1.5;
      out.melts.push({
        id,
        kind: 'launch',
        forge: s.id,
        radius: R,
        a: mv ? (t) => scene.socketAt(s.id, 'melt-a', t).position : a.position,
        b: mv ? (t) => scene.socketAt(s.id, 'melt-b', t).position : b.position,
        normal: b.forward,
        impact: tc,
        speed,
        feed: B - tc,
        jetEnd: B + 4,
        basin: bs || undefined,
        light: 0,
        splash: 0.6,
        ...over,
      });
    } else
      out.melts.push({
        id,
        kind: 'charge',
        forge: true,
        center: l.position,
        radius: clamp(
          plan.get(String(l.id)).source > 0 && plan.get(String(l.id)).source !== true
            ? plan.get(String(l.id)).source
            : (l.radius || 5) * 0.3,
          0.5,
          40,
        ),
        light: 0,
        ...over,
      });
  }
}
