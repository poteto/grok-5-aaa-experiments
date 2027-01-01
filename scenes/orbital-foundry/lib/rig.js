//
//
import * as A from './api.js';
const { sub, dot, len, m4, m4mul, m4inv, m4p, smooth, clamp } = A;
const sock = (I, n) => I?.model.sockets.find((s) => s.name === n);
const REST = { id: '__rest', start: 0, tracks: {}, effects: {} };
const W3 = (m) => [m[12], m[13], m[14]];

//
export function prepRig({ plan, film, W, kit, instances, byId, sites = [], place }) {
  const R = { seats: [], spins: [] };
  const heroes = instances.filter((I) => I.fit);
  if (!heroes.length) return R;
  const pose = (I, j) => {
    if (j && !I.spec.joints) I.spec.joints = { ...j };
  };
  //
  const nominal = new Map();
  for (const h of Object.values(plan.hero || {}))
    for (const g of h?.groups || []) if (byId.get(g)?.fit) nominal.set(byId.get(g).modelName, 1);
  for (const I of heroes) {
    const s = I.spec.scale;
    if (!I.node || typeof s !== 'number' || s === 1 || Math.abs(s - 1) > (nominal.has(I.modelName) ? 0.45 : 0.01))
      continue;
    const k = sock(I, sites.find((q) => q.instance === I.id)?.socket)?.position || [0, 0, 0];
    const z = A.m4split(I.local);
    I.spec.scale = 1;
    place(I, m4(sub(m4p(I.local, k), A.qrot(z.quat, k)), z.quat, 1));
  }
  for (const I of heroes) {
    const sp = I.model.meta.spin,
      j = sp && I.model.joints.find((q) => q.name === sp.joint);
    if (!j || I.spec.spin === false) continue;
    const n = I.node,
      own = n?.src.spin;
    let outer = false;
    for (let q = own ? n.parent : n; q; q = q.parent) if (q.src.spin) outer = true;
    if (outer || (n && plan.shots.some((s) => s.tracks?.[n.id]))) continue;
    if (own) {
      //
      const d = dot(A.norm(A.m4d(m4inv(I.local), own.axis || [0, 1, 0])), j.axis);
      if (Math.abs(d) < 0.95) continue;
      R.spins.push({
        I,
        joint: j.name,
        w: (Math.sign(d) * (own.degPerSec || 0) * Math.PI) / 180,
        ph: ((own.phase || 0) * Math.PI) / 180,
      });
      n.src = { ...n.src, spin: null };
    } else R.spins.push({ I, joint: j.name, w: sp.omega ?? I.model.meta.spinRate ?? 0.05, ph: 0 });
  }
  const busy = new Set(),
    startOf = (id) =>
      plan.cut ? plan.cut.source.shots.find((s) => s.id === id)?.start : film.shots.find((s) => s.id === id)?.start;
  for (const e of plan.cut?.source.events || plan.events || []) {
    const B = (e.bodies || []).map((b) => byId.get(b.id)).filter((I) => I?.fit && I.node);
    B.forEach((I) => busy.add(I));
    if (e.kind === 'tether' || e.kind === 'tow' || /tow/i.test(e.rig || '')) {
      const T = B.find((I) => I.model.meta.thrusters?.tow?.length || I.model.meta.poses?.tow);
      if (T) {
        pose(T, T.model.meta.poses?.tow || T.model.meta.poses?.stow);
        T.towing = true;
      }
      continue;
    }
    if (e.kind !== 'grip' && !/grip|place|berth|seat/i.test(e.rig || e.kind)) continue;
    let H = null,
      seat = null,
      L = null;
    for (const h of heroes)
      if (!h.shots || h.shots.includes(e.shot))
        for (const s of h.model.meta.seats || []) {
          const l = B.find((I) => I !== h && (!s.section || s.section === I.modelName) && sock(I, 'origin'));
          if (
            l &&
            !H &&
            sock(h, s.seat) &&
            kit?.attach &&
            len(sub(m4p(h.rest, sock(h, s.seat).position), W3(l.rest))) < 3
          ) {
            H = h;
            seat = s;
            L = l;
          }
        }
    L ||= B.find((I) => sock(I, 'contact')) || B.find((I) => !I.model.meta.poses);
    if (!L) continue;
    const C = B.find((I) => I !== L);
    if (H) place(L, m4mul(m4inv(L.node.rest), m4mul(H.rest, kit.attach(sock(H, seat.seat), sock(L, 'origin')))));
    const fs = film.shots.find((s) => s.id === e.shot);
    let hold = null;
    if (C) {
      const ps = C.model.meta.poses || {};
      //
      pose(
        C,
        ps.push ||
          (ps.hold &&
            Object.fromEntries(
              Object.entries(ps.hold).filter(([k]) => !C.model.joints.find((j) => j.name === k)?.follow),
            )),
      );
      const a = sock(L, 'contact'),
        b = sock(C, 'bumper') || sock(C, 'push');
      if (a && b && fs && kit?.attach) {
        W.pose(fs, clamp((e.tContact ?? 2) + 0.5, 0, fs.duration));
        const want = m4mul(m4mul(L.node.m, L.local), kit.attach(a, b, true));
        if (len(sub(W3(want), W3(m4mul(C.node.m, C.local)))) < 6) {
          place(C, m4mul(m4inv(Float32Array.from(C.node.m)), want));
          //
          const rel = Float32Array.from(kit.attach(a, b, true));
          let from = null;
          for (let x = e.tContact ?? 2; x > -0.25; x -= 0.25) {
            const u = Math.max(x, 0);
            W.pose(fs, u);
            if (len(sub(W3(m4mul(m4mul(L.node.m, L.local), rel)), W3(m4mul(C.node.m, C.local)))) > 2.5) break;
            from = u;
          }
          if (from != null) hold = { rel, from };
        }
        W.pose(REST, 0);
      }
    }
    R.seats.push({ e, L, C, H, seat, hold, start: startOf(e.shot) ?? 0 });
  }
  for (const I of heroes) if (!busy.has(I)) pose(I, I.model.meta.poses?.stow);
  return R;
}

//
export function animateRig(R, film, takes = []) {
  const out = R.spins.map((s) => ({
    I: s.I,
    at: (c, f, o) => {
      o[s.joint] = s.ph + s.w * c;
    },
  }));
  for (const { e, L: load, C, H, seat, start, hold: grip_ } of R.seats) {
    const fs = film.shots.find((s) => s.id === e.shot),
      take = takes.find((t) => t.event === e.id || t.hero?.event === e.id),
      P = take?.hero?.phases || take?.phases || {};
    const rel = P.released != null && fs ? P.released - fs.start : null;
    //
    let hit = fs && P.contact != null ? P.contact - fs.start : (e.tContact ?? 2);
    if (fs && P.latched != null && P.latched - fs.start - hit > 1.2) hit = P.latched - fs.start;
    const own = take ? {} : e.phases || {},
      shut = P.latched != null && fs ? Math.max(hit, P.latched - fs.start) : (own.latched ?? hit + 0.3),
      free = rel != null && rel > hit ? rel : (own.released ?? shut + 1.6);
    const L0 = seat?.latches;
    if (H && L0?.shut)
      out.push({
        I: H,
        shot: fs?.id,
        at: (c, f, o) => {
          //
          const before = fs ? f.shotIndex < fs.index : c < start,
            u = f.shot.id === e.shot ? smooth(shut - 0.1, shut + 0.5, f.local) : before ? 0 : 1;
          for (const k in L0.shut) {
            const a = L0.open?.[k] ?? 0;
            o[k] = a + (L0.shut[k] - a) * u;
          }
        },
      });
    if (C && fs) {
      const also = film.shots.filter((s) => s !== fs && [].concat(s.coverage || []).some((c) => c?.of === e.id));
      if (grip_ && !take)
        (out.holds ||= []).push({
          I: C,
          on: load,
          shot: fs.id,
          rel: grip_.rel, //
          weight: (x) =>
            (grip_.from > 0 ? smooth(grip_.from, grip_.from + 0.6, x) : 1) * (1 - smooth(free, free + 1.4, x)),
        });
      const J = Object.fromEntries(C.model.joints.map((j) => [j.name, j])),
        j0 = C.spec.joints || {},
        meta = C.model.meta;
      //
      const cushion =
        meta.stroke && J.bumper && (meta.stroke.joint ?? 'bumper') === 'bumper' && J.bumper.type === 'slider';
      const press = !J.bumper
        ? null
        : cushion
          ? (x) =>
              0.75 * J.bumper.limits[1] * smooth(hit - 0.1, hit + 0.4, x) * (1 - smooth(free - 0.35, free + 0.15, x))
          : (x) => J.bumper.limits[1] * smooth(hit - 0.05, hit + 0.12, x) * (1 - smooth(free - 0.2, free + 0.1, x));
      if (
        cushion &&
        !take &&
        (sock(C, 'bumper') || sock(C, 'push'))?.group === 'bumper' &&
        out.holds?.at(-1)?.I === C
      ) {
        const h = out.holds.at(-1),
          ax = A.norm(J.bumper.axis || [-1, 0, 0]);
        h.at = (x) => {
          const v = press(x),
            m = Float32Array.from(h.rel);
          for (let k = 0; k < 3; k++) m[12 + k] -= v * (ax[0] * m[k] + ax[1] * m[4 + k] + ax[2] * m[8 + k]);
          return m;
        };
      }
      const fold = meta.poses?.tow?.spread ?? meta.poses?.stow?.spread,
        grip = J['latch-1'];
      out.push({
        I: C,
        shot: fs.id,
        at: (c, f, o) => {
          //
          const alt = also.find((q) => q.id === f.shot.id);
          const x = alt
            ? f.local - [].concat(alt.coverage).find((c) => c?.of === e.id).contact + hit
            : f.shot.id === fs.id
              ? f.local
              : f.shotIndex < fs.index
                ? -1e3
                : 1e3;
          if (press) o.bumper = press(x);
          if (grip) o['latch-1'] = (j0['latch-1'] ?? 0) + grip.limits[1] * 0.9 * smooth(free - 0.35, free, x);
          if (J.spread && fold != null) {
            const a = j0.spread ?? 0;
            o.spread = a + (fold - a) * 0.8 * smooth(free + 0.5, free + 1.7, x);
          }
        },
      });
    }
  }
  return out;
}

//
export function towPlumes(effects, byId) {
  const seen = new Map();
  return effects
    .map((e) => {
      const I = e.attach?.socket && byId.get(e.attach.id),
        T = I?.towing && I.model.meta.thrusters,
        i = T?.main?.indexOf(e.attach.socket);
      if (!(i >= 0) || !T.tow?.length) return e;
      const n = T.tow[i % T.tow.length],
        k = sock(I, n);
      return {
        ...e,
        id: String(e.id).replace(e.attach.socket, n),
        attach: { ...e.attach, socket: n },
        radius: k?.size || e.radius,
      };
    })
    .filter((e) => {
      if (!e.attach?.socket || e.type !== 'plume') return true;
      const key = [e.attach.id, e.attach.socket, e.gate, e.shots].join();
      if (seen.has(key)) return false;
      seen.set(key, 1);
      return true;
    });
}

export function blendPose(a, b, w) {
  if (w >= 1) return b;
  if (w <= 0) return a;
  const p = A.m4split(a),
    q = A.m4split(b),
    sg = p.quat.reduce((s, v, i) => s + v * q.quat[i], 0) < 0 ? -1 : 1;
  const r = [0, 1, 2, 3].map((i) => p.quat[i] + (sg * q.quat[i] - p.quat[i]) * w),
    n = Math.hypot(...r);
  return m4(
    A.mix(W3(a), W3(b), w),
    r.map((v) => v / n),
    p.scale[0],
  );
}
