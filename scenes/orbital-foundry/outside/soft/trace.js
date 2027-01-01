//
import { add, sub, mul, toW, dist, len } from './math.js';
import { clearance } from './tether.js';

const r4 = (v) => +(+v).toFixed(4),
  r3 = (v) => v.map((x) => +x.toFixed(3));

export function trace(sol, o = {}) {
  const step = o.step ?? 2,
    hz = 60,
    idx = [];
  for (let f = 0; f < sol.frames; f += step) idx.push(f);
  const T = {
    title: `outside soft: ${o.shot || ''}`.trim(),
    t0: 0,
    dt: step / hz,
    gravity: [0, 0, 0],
    bodies: [],
    groups: [],
    forces: [],
    contacts: [],
    soft: [],
    signals: {},
    events: {},
    tethers: [],
    params: { energy: sol.energy },
  };
  const sig = (k, f) => {
    T.signals[k] = idx.map((i) => r4(f(i)));
  };
  for (const id of sol.crew.ids) {
    const pos = idx.map((i) => r3(sol.crew.at(id, i / hz).chest));
    T.bodies.push({ name: `astronaut ${id}`, mass: 215, size: 1.9, pos, world: pos });
  }
  for (const b of Object.values(sol.bags)) {
    const { rec, spec, path } = b,
      N3 = rec.lat.N * 3,
      h = spec.h,
      name = `${b.id} bag`;
    const pt = (i, p) => add(p, rec.lat.sample(rec.D, p, i * N3));
    const pos = idx.map((i) => r3(toW(rec.F[i], pt(i, [0, 0, 0]))));
    T.bodies.push({ name, mass: spec.mass, size: spec.size[0], pos, world: pos });
    for (const e of path.events) T.events[`${b.id} ${e.type}`] = r4(e.t);
    sig(`${b.id} speed m/s`, (i) => rec.speed[i]);
    sig(`${b.id} strain`, (i) => rec.strain[i]);
    const hit = path.spans.find((s) => s.hit);
    if (hit) {
      const cn = `${name} on chest of ${hit.who}`,
        F = rec.F[Math.min(sol.frames - 1, Math.round(hit.t0 * hz))];
      T.groups.push([name], [`astronaut ${hit.who}`]);
      T.contacts.push({
        name: cn,
        a: name,
        b: `astronaut ${hit.who}`,
        stack: [name],
        t0: r4(hit.t0),
        axis: r3(mul(F.z, -1)),
      });
      const ext = (i, k) =>
        dist(
          pt(
            i,
            [0, 1, 2].map((j) => (j === k ? -h[k] : 0)),
          ),
          pt(
            i,
            [0, 1, 2].map((j) => (j === k ? h[k] : 0)),
          ),
        );
      const W = idx.map((i) => ext(i, 0)),
        H = idx.map((i) => ext(i, 1)),
        D = idx.map((i) => ext(i, 2));
      T.soft.push({
        name,
        contact: cn,
        length: spec.size[2],
        depth: idx.map((i) => r4(rec.depth[i])),
        width: W.map(r4),
        height: H.map(r4),
        volume: rec.volume
          ? idx.map((i) => r4(rec.volume[i] * spec.size[0] * spec.size[1] * spec.size[2]))
          : W.map((w, k) => r4(w * H[k] * D[k])),
      });
      if (rec.volume) {
        sig(`${b.id} volume ratio`, (i) => rec.volume[i]);
        sig(`${b.id} glove give m`, (i) => Math.max(rec.give[i * 2], rec.give[i * 2 + 1]));
      }
      T.forces.push({
        name: 'contact force on bag',
        body: name,
        F: idx.map((i) => r3(mul(rec.F[i].z, -rec.force[i]))),
      });
      sig(`${b.id} depth m`, (i) => D[idx.indexOf(i)]);
      sig(`${b.id} compression m`, (i) => rec.depth[i]);
      sig(`${b.id} contact force N`, (i) => rec.force[i]);
      T.params[b.id] = {
        size: spec.size,
        mass: spec.mass,
        approach: r4(hit.v0),
        impactSpeed: r4(hit.hit.v),
        k: Math.round(hit.hit.k),
        chi: r4(hit.hit.chi),
        peak: r4(hit.hit.dpk),
        timeToPeak: r4(hit.hit.tpk),
        held: r4(hit.hit.rest),
        grid: spec.grid,
      };
    }
    if (b.straps.length && b.srec.length) {
      const n = b.straps[0].pts.length,
        m = n >> 1,
        A = b.srec[0],
        g = (i, k) => [A[(i * n + k) * 3], A[(i * n + k) * 3 + 1], A[(i * n + k) * 3 + 2]];
      sig(`${b.id} handle flex m`, (i) => dist(sub(g(i, m), g(i, 0)), sub(b.straps[0].pts[m], b.straps[0].pts[0])));
    }
  }
  for (const L of sol.lines) {
    const R = L.rec,
      n = R.n,
      c = clearance(R, L.obst, sol.S);
    sig(`tether ${L.id} span m`, (i) => R.span[i]);
    sig(`tether ${L.id} slack`, (i) => 1 - R.span[i] / R.lenAt[i]);
    sig(`tether ${L.id} tension`, (i) => R.tension[i]);
    const g = (i, k) => [
      R.pos[(i * (n + 1) + k) * 3],
      R.pos[(i * (n + 1) + k) * 3 + 1],
      R.pos[(i * (n + 1) + k) * 3 + 2],
    ];
    sig(`tether ${L.id} bow m`, (i) => dist(g(i, n >> 1), mul(add(g(i, 0), g(i, n)), 0.5)));
    if (L.cable || R.retract) sig(`tether ${L.id} paid out m`, (i) => R.lenAt[i]);
    T.tethers.push({
      name: L.id,
      kind: L.kind,
      ...(L.cable || R.retract ? { retracting: true, paidOut: [r4(Math.min(...R.lenAt)), r4(R.L)] } : {}),
      ...(R.tautAt != null ? { tautAt: r4(R.tautAt) } : {}),
      length: r4(R.L),
      anchor: L.anchor ? r3(L.anchor) : null,
      nodes: n + 1,
      maxStrain: r4(Math.max(...R.strain)),
      maxPenetration: r4(c.penetration),
      minHullClearance: r4(c.hull),
      shape: idx.filter((_, k) => k % 5 === 0).map((i) => Array.from({ length: n + 1 }, (_, k) => r3(g(i, k)))),
    });
    const k = R.tension.findIndex((v) => v > 0.9);
    if (k > 0 && !L.cable && !R.retract) T.events[`tether ${L.id} taut`] = r4(k / hz);
  }
  T.table = sol.table.map((c) =>
    Object.fromEntries(
      Object.entries(c).filter(([k, v]) => (typeof v !== 'function' && k !== 'from') || typeof v === 'string'),
    ),
  );
  T.audit = audit(sol);
  T.sight = sight(sol);
  T.notes = [
    'Positions in the ship frame, metres and seconds from the start of the shot. No gravity.',
    'Bag path: held between the hands, coasting at constant velocity and spin between release and touch, carried in by the hands, then held on the chest. The path follows the astronaut performance. `audit` lists any change of course or spin in free flight that no contact explains.',
    'The cargo is a 90 kg rigid battery box in a fitted thermal cover. Only the firm bumper pad on the leading face gives, 6 to 8 cm; the box itself moves as one rigid body. A lighter second compression follows when the waist tether checks the drift.',
    'Impact: a quick press to the peak about 0.1 s after contact, then a critically damped return to the held depth, with no rebound.',
    'Cover: the pad dents where the chest meets it and keeps its shape around the dent. Part of the displaced volume (up to 60%) returns as a low bulge beside the dent and a swell of the flanks of at most 2 cm, with a few unequal compression folds. Dents recover over about half a second. Deformation is solved at load and played back.',
    'Waist and equipment tethers: stiff webbing that holds a few unequal kinks. Its shape follows only from the distance between its ends, with a small overdamped lag behind their motion. The waist tether comes straight as the load comes on and stays loaded through the stop. Where the equipment tether would gather more than 0.35 m of slack, a retractor on the unit takes it in.',
    'Safety lines: thin cable on a retracting reel. The reel pays out at once and takes in with a short lag. Anchor and hip are chosen so that the straight run clears the legs and does not cross the unit in the picture. A bend begins only at contact.',
  ];
  return T;
}

/* 
                                                                                       
                                                                                                                                         
 */
export function audit(sol) {
  const hz = 60,
    out = { bags: [], tethers: [] },
    dt = 1 / hz;
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const spin = (A, B) => mul(add(add(cross3(A.x, B.x), cross3(A.y, B.y)), cross3(A.z, B.z)), 0.5 * hz);
  for (const b of Object.values(sol.bags)) {
    const F = b.rec.F,
      n = F.length,
      free = F.map((_, f) => {
        const r = b.path.at(f * dt);
        return !!r.flying || (r.span?.kind === 'stow' && !!r.span.drift) || r.span?.kind === 'path';
      });
    const hits = b.path.events.filter((e) => e.type === 'tether').map((e) => e.t);
    let cnt = 0,
      ma = 0,
      ms = 0;
    const bad = [];
    for (let f = 3; f < n - 3; f++) {
      if (!(free[f - 3] && free[f] && free[f + 3] && (f < 8 || free[f - 8] || b.id === 'cargo'))) continue;
      cnt++;
      const v0 = mul(sub(F[f].p, F[f - 2].p), hz / 2),
        v1 = mul(sub(F[f + 2].p, F[f].p), hz / 2),
        dv = len(sub(v1, v0)),
        dw = len(sub(spin(F[f], F[f + 1]), spin(F[f - 1], F[f])));
      if (hits.some((t) => Math.abs(t - f * dt) < 0.1)) continue;
      ma = Math.max(ma, dv);
      ms = Math.max(ms, dw);
      if ((dv > 0.03 || dw > 0.05) && (!bad.length || f * dt - bad[bad.length - 1].t > 0.2))
        bad.push({ t: r4(f * dt), dv: r4(dv), dw: r4(dw) });
    }
    out.bags.push({
      id: b.id,
      source: (b.id === 'cargo' && sol.guided) || b.path.spans.some((s) => s.kind === 'path') ? 'performance' : 'soft',
      freeSeconds: r4(cnt * dt),
      maxDv: r4(ma),
      maxDw: r4(ms),
      uncaused: bad,
    });
  }
  for (const L of sol.lines) {
    const R = L.rec,
      n = R.n,
      g = (f, i) => {
        const q = (f * (n + 1) + i) * 3;
        return [R.pos[q], R.pos[q + 1], R.pos[q + 2]];
      };
    let idle = 0,
      mi = 0,
      mx = 0,
      last = -99;
    const bad = [];
    for (let f = 1; f < R.frames; f++) {
      const ends = Math.max(dist(g(f, 0), g(f - 1, 0)), dist(g(f, n), g(f - 1, n))) * hz;
      let v = 0;
      for (let i = 2; i < n - 1; i += 2) v = Math.max(v, dist(g(f, i), g(f - 1, i)) * hz);
      mx = Math.max(mx, v);
      if (ends > 0.01 || R.touched?.[f] || (R.tautAt != null && Math.abs(f * dt - R.tautAt) < 0.4)) last = f;
      //
      if (f - last > 30) {
        idle++;
        mi = Math.max(mi, v);
        if (v > 0.05 && (!bad.length || f * dt - bad[bad.length - 1].t > 0.3)) bad.push({ t: r4(f * dt), v: r4(v) });
      }
    }
    out.tethers.push({ id: L.id, idleSeconds: r4(idle * dt), maxIdleSpeed: r4(mi), maxSpeed: r4(mx), uncaused: bad });
  }
  return out;
}

/*                                                                                                  */
export function sight(sol) {
  const V = sol.view;
  if (!V) return null;
  return sol.lines.map((L) => {
    const R = L.rec,
      n = R.n;
    let seen = 0,
      over = 0,
      cnt = 0;
    const own = L.c.from;
    for (let f = 0; f < R.frames; f += 10) {
      const B = sol.boxes(f);
      for (let i = 2; i < n - 1; i += 3) {
        const q = (f * (n + 1) + i) * 3,
          p = [R.pos[q], R.pos[q + 1], R.pos[q + 2]],
          t = f / 60;
        cnt++;
        const hid = V.hidden(p, t, sol.caps[f]) || B.some((b) => V.behindBox(p, t, b.F, b.h)) || !V.inFrame(p, t, 1);
        if (!hid) seen++;
        if (!own && B.some((b) => V.overBox(p, t, b.F, b.h, 0))) over++;
      }
    }
    return { id: L.id, seen: r4(seen / cnt), overUnit: r4(over / cnt) };
  });
}
