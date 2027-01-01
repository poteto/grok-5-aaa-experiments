import { CAM, CUSTOM, editCuts } from './cam_edit.js';
import { PLAN } from './camera_plan.js';
import { SUN } from './sun.js';

const R = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
export const wrap = (d) => ((((d + 540) % 360) + 360) % 360) - 180;

export const offSun = (B) => wrap(B + 180 - SUN.azimuthDeg);

let EARLY = null,
  CHOSEN = null;
export function setEarly(take) {
  EARLY = take;
  CHOSEN = null;
}
export const chosen = () => CHOSEN;
export const early = () => EARLY;

const NEW = new Set([
  'role',
  'view',
  'range',
  'alt',
  'd',
  'h',
  'h1',
  'w1',
  'lead',
  'cross',
  'slide',
  'op',
  'pos',
  'creep',
  'post',
  'blur',
  'apart',
  'rest',
  'life',
  'fStop',
  'ride',
  'oneHold',
  'keepSize',
]);

export function describe(E, route) {
  const { M, cuts } = E;
  return PLAN.shots.map((q0, i) => {
    const a = cuts[i],
      b = cuts[i + 1];
    const holds = a <= M.launch + 0.05 && b >= M.impact;
    const role = q0.role || (holds ? 'hunt' : 'travel');
    let q = { ...q0, role };
    if (CUSTOM) {
      const key = role === 'hunt' ? 'hunt' : a < M.launch ? 'approach' : 'leave',
        proto = CAM.shots[key];
      const own = Object.keys(q0).some((k) => NEW.has(k));
      if (!own && !q0.strict && !CAM.strict && CAM.shots[q0.id]) {
        q = { ...proto, id: q0.id, out: q0.out, role };
        for (const k of ['ev', 'match']) if (q0[k] !== undefined) q[k] = q0[k];
      } else {
        q = { ...q0, role, custom: true };
        for (const k of ['view', 'range', 'alt', 'd', 'h', 'lead', 'cross', 'floor', 'head', 'blur', 'apart', 'w'])
          if (
            q[k] === undefined &&
            proto[k] !== undefined &&
            !(q0.view !== undefined && (k === 'range' || k === 'alt'))
          )
            q[k] = proto[k];
        if (q0.dist !== undefined && q0.d === undefined) q.d = 13.1 * q0.dist;
        if (q0.dh !== undefined && q0.h === undefined) q.h = 0.5 + q0.dh;
        if (q0.fx !== undefined && q0.lead === undefined) q.lead = -q0.fx;
        if (q0.view === undefined && (q0.set?.az ?? q0.az) !== undefined) q.fixedAz = q0.set?.az ?? q0.az;
      }
    }
    const [f0, f1] = role === 'hunt' ? [M.push - 0.3, M.impact] : [a, b];
    let hx = 0,
      hz = 0,
      px = 0,
      pz = 0;
    const path = [],
      heads = [],
      N = 12;
    for (let k = 0; k <= N; k++) {
      const p = route(mix(a, b, k / N));
      path.push([p[0], p[1]]);
      heads.push(p[2]);
      px += p[0] / (N + 1);
      pz += p[1] / (N + 1);
      const h = route(mix(f0, f1, k / N))[2] * R;
      hx += Math.cos(h);
      hz += Math.sin(h);
    }
    let face = Math.atan2(hz, hx) / R;
    if (role === 'hunt') {
      const p = route(M.push - 0.1),
        l = route(M.impact + 0.1),
        dx = l[0] - p[0],
        dz = l[1] - p[1];
      if (Math.hypot(dx, dz) > 0.3) face = Math.atan2(dz, dx) / R;
      px = (p[0] + l[0]) / 2;
      pz = (p[1] + l[1]) / 2;
    } else {
      const dx = path[N][0] - path[0][0],
        dz = path[N][1] - path[0][1];
      if (Math.hypot(dx, dz) > 0.8) face = Math.atan2(dz, dx) / R;
    }
    return { i, q, a, b, role, face, pivot: [px, pz], path, heads };
  });
}

export function fromLayout(L, C) {
  const out = [];
  for (const it of L.items) {
    if (it.far || it.mass) continue;
    const c = C[it.a];
    if (!c) continue;
    const h = it.h || c.h || 2;
    if (it.log) {
      const len = (c.L || c.heap?.L || 2) * (it.s || 1),
        ca = Math.cos(it.rot),
        sa = -Math.sin(it.rot);
      const tall = it.heap ? 0.4 : c.cls === 'buried' ? 0.1 : (c.r || 0.1) * 1.5 + (c.rise || 0);
      if (tall < 0.15) continue;
      for (const s of [-0.4, 0, 0.4])
        out.push({ x: it.x + ca * len * s, z: it.z + sa * len * s, r: 0.25, h: tall, kind: 'log', ref: it });
      continue;
    }
    const brush =
      c.type === 'shrub' ||
      c.type === 'brush' ||
      c.cls === 'young' ||
      c.cls === 'stump' ||
      c.cls === 'bowed' ||
      (it.r || 0) < 0.02;
    const r = brush
      ? clamp(c.spread || c.cr || 0.35, 0.2, 0.8) * (it.s || 1)
      : (it.r || 0.08) * (c.stems > 1 ? 1.8 : 1) + (c.cls === 'lean' || it.form ? 0.15 : 0);
    out.push({
      x: it.x,
      z: it.z,
      r,
      h,
      kind: brush ? 'brush' : 'trunk',
      keep: !!(it.fixed || it.form || c.cls === 'hero'),
      ref: it,
    });
  }
  return out;
}
export const fromTrees = (trees) =>
  (trees || []).map((t) => ({
    x: t.x,
    z: t.z,
    r: t.r || 0.1,
    h: t.h ?? 8,
    kind: (t.r || 0.1) < 0.025 ? 'brush' : 'trunk',
  }));

const near = (obs, p, rad) => obs.filter((o) => Math.abs(o.x - p[0]) < rad && Math.abs(o.z - p[1]) < rad);

function sieve(c, path, obs, w, held, clearable, heads) {
  let front = 0,
    back = 0,
    depth = 0,
    m = 0;
  const n = path.length;
  for (let k = 0; k < n; k++) {
    const f = path[k],
      dx = f[0] - c[0],
      dz = f[1] - c[1],
      L = Math.hypot(dx, dz),
      ux = dx / L,
      uz = dz / L;
    const hd = heads ? heads[k] * R : 0,
      hu = heads ? (-Math.cos(hd) * uz + Math.sin(hd) * ux) * 0.32 : 0,
      sg = hu < 0 ? -1 : 1;
    const wt = k <= 1 ? 2.5 : k >= n - 2 ? 1.6 : 1;
    m += wt;
    let mid = 0,
      far = 0,
      fr = 0,
      bb = 0;
    for (const o of obs) {
      const px = o.x - c[0],
        pz = o.z - c[1],
        d = px * ux + pz * uz;
      if (d < -1 || d > L + 30) continue;
      const sl = -px * uz + pz * ux,
        s = Math.abs(sl);
      if (d < L + 0.4) {
        const lim = o.r + 0.75 * Math.max(0.15, d / L) + 0.1;
        if (s < lim)
          fr +=
            (o.kind === 'trunk' ? 3 : o.kind === 'log' ? 1.2 : o.h > 0.5 ? 0.5 : 0.1) *
            (clearable ? (o.keep ? 1.5 : 0.35) : 2);
        continue;
      }
      const bk = d - L,
        lat = ((sl * L) / d) * sg,
        rr = (o.r * L) / d,
        nose = Math.abs(hu) + 0.15;
      if (o.kind === 'trunk') {
        if (bk < 12 && lat + rr > -0.6 && lat - rr < nose + 0.1) {
          const onHead = lat + rr > -0.05 ? 1.6 : 0.8;
          bb += (1 - bk / 14) * onHead * Math.min(1.5, 0.5 + o.r * 6) * (held ? 1.0 : 0.9);
        }
        if (Math.abs(lat) < w * 0.6) {
          if (bk > 2.5 && bk < 14) mid++;
          else if (bk >= 14) far++;
        }
      } else if (o.kind === 'brush' && bk < 3 && Math.abs(lat) < 0.6 && o.h > 0.6) bb += 0.25;
    }
    front += fr * wt;
    back += bb * wt;
    depth += (Math.min(mid, 3) * 0.12 + Math.min(far, 6) * 0.04 - Math.max(0, mid - 7) * 0.05) * wt;
  }
  return { front: front / m, back: back / m, depth: depth / m };
}

const stand = (p, B, d) => [p[0] + Math.cos(B * R) * d, p[1] + Math.sin(B * R) * d];

const MASTER = [-2.79, 13.04];

export function scout(shots, obs, clearable) {
  const [lo, hi] = CAM.light;
  const lightCost = (B, k = 1) => {
    const o = Math.abs(offSun(B));
    return k * (o < lo ? (lo - o) * 0.5 + 1.5 : o > hi ? (o - hi) * 0.4 + 1.5 : Math.abs(o - CAM.lightBest) * 0.008);
  };
  const setCost = (B) => {
    const o = Math.abs(wrap(B - 95));
    return o > 40 ? (o - 40) * 0.12 : 0;
  };
  const order = shots.slice().sort((p, q) => (q.role === 'hunt') - (p.role === 'hunt') || p.i - q.i);
  let side = 0;
  const hunt = order[0];
  for (const s of order) {
    const q = s.q,
      d0 = q.d || 12,
      w = Math.max(q.w || 3, q.w1 || 0),
      O = near(obs, s.pivot, 34),
      held = s.role === 'hunt';
    let best = null;
    const consider = (B, d, c, cost, view) => {
      const J = O.length ? sieve(c, s.path, O, w, held, clearable, s.heads) : { front: 0, back: 0, depth: 0 };
      const tot = cost + J.front + J.back * (clearable && !held ? 0.6 : 1) - J.depth;
      if (!best || tot < best.cost) best = { B, d, c, cost: tot, view, J };
    };
    const P = CAM.pin;
    if (q.pos) {
      const c = q.pos.slice(0, 2);
      consider(
        Math.atan2(c[1] - s.pivot[1], c[0] - s.pivot[0]) / R,
        Math.hypot(c[0] - s.pivot[0], c[1] - s.pivot[1]),
        c,
        0,
      );
    } else if (q.fixedAz !== undefined) {
      const B = Math.atan2(MASTER[1] - s.pivot[1], MASTER[0] - s.pivot[0]) / R + q.fixedAz;
      consider(B, d0, stand(s.pivot, B, d0), 0);
    } else if (
      held &&
      P &&
      q.d === CAM.shots.hunt.d &&
      Math.hypot(s.pivot[0] - P.at[0], s.pivot[1] - P.at[1]) < P.reach &&
      Math.abs(wrap(s.face - P.heading)) < P.turn
    ) {
      const c = P.c.slice();
      consider(
        Math.atan2(c[1] - s.pivot[1], c[0] - s.pivot[0]) / R,
        Math.hypot(c[0] - s.pivot[0], c[1] - s.pivot[1]),
        c,
        0,
      );
      best.pinned = true;
    } else {
      const setups = [
        { view: q.view ?? 80, range: q.range || [(q.view ?? 80) - 15, (q.view ?? 80) + 15], cost: 0 },
        ...(q.alt || []),
      ];
      const cands = [];
      for (let B = -180; B < 180; B += 3) {
        const rel = wrap(B - s.face),
          v = Math.abs(rel);
        if (v < 20 || v > 160) continue;
        let cost = lightCost(B, held ? 0.35 : 1) + setCost(B);
        if (side && s !== hunt) {
          const o = Math.abs(wrap(B - hunt.B));
          if (o > 75) cost += 6 + (o - 75) * 0.2;
        }
        let vc = 1e9;
        for (const st of setups) {
          let c = (st.cost || 0) + Math.abs(v - st.view) * (held ? 0.15 : 0.08);
          const out = Math.max(0, st.range[0] - v, v - st.range[1]);
          c += out * (held ? 0.4 : 0.15);
          vc = Math.min(vc, c);
        }
        cost += vc;
        if (!held && s.heads) {
          const c = stand(s.pivot, B, d0);
          for (let k = 0; k < s.path.length; k += 3) {
            const vv = Math.abs(wrap(Math.atan2(c[1] - s.path[k][1], c[0] - s.path[k][0]) / R - s.heads[k]));
            cost += (Math.max(0, 38 - vv) + Math.max(0, vv - 140)) * 0.04;
          }
        }
        if (s !== hunt && hunt.B !== undefined && q.apart) {
          const gap = Math.abs(wrap(B - hunt.B));
          if (gap < q.apart) cost += (q.apart - gap) * 0.12;
        }
        for (const o of shots)
          if (o !== s && o !== hunt && o.B !== undefined && Math.abs(wrap(B - o.B)) < 12)
            cost += (12 - Math.abs(wrap(B - o.B))) * 0.03;
        cands.push([cost, B, v]);
      }
      cands.sort((p, q) => p[0] - q[0]);
      for (const [cost, B, v] of cands.slice(0, 40)) {
        if (best && cost > best.cost + 0.8) break;
        for (const dd of [0, -1.2, 1.2])
          consider(B, d0 + dd, stand(s.pivot, B, d0 + dd), cost + Math.abs(dd) * 0.12, v);
      }
      if (!best) consider(95, d0, stand(s.pivot, 95, d0), 0);
    }
    Object.assign(s, best);
    s.view = Math.abs(wrap(s.B - s.face));
    if (!side) side = wrap(s.B - s.face) >= 0 ? 1 : -1;
    const sg = wrap(s.B - s.face) >= 0 ? 1 : -1,
      rx = Math.cos((s.B - 90 * sg) * R),
      rz = Math.sin((s.B - 90 * sg) * R);
    const p0 = s.path[0],
      p1 = s.path[s.path.length - 1],
      along = Math.abs((p1[0] - p0[0]) * rx + (p1[1] - p0[1]) * rz);
    if (s.role === 'hunt') {
      const sl = q.slide || 0;
      s.c1 = s.c.slice();
      s.c0 = [s.c[0] + rx * sl, s.c[1] + rz * sl];
    } else {
      const sl = Math.min(q.slide || 0, along * 0.5);
      s.c0 = [s.c[0] - (rx * sl) / 2, s.c[1] - (rz * sl) / 2];
      s.c1 = [s.c[0] + (rx * sl) / 2, s.c[1] + (rz * sl) / 2];
    }
  }
  return shots;
}

export function openWood(L, C, api) {
  if (!EARLY) return;
  const E = editCuts({ stop: EARLY.stop, exit: EARLY.exit }, EARLY.fox);
  const obs = fromLayout(L, C);
  const shots = scout(describe(E, EARLY.route), obs, !!CAM.clearWood);
  CHOSEN = { shots, cuts: E.cuts, route: EARLY.route };
  if (!CAM.clearWood) return;
  const drop = new Set();
  const track = [];
  for (let t = 0; t <= 20; t += 0.25) track.push(EARLY.route(t));
  for (const o of obs) {
    if (drop.has(o.ref)) continue;
    for (const p of track)
      if (
        Math.abs(o.x - p[0]) < 2 &&
        Math.abs(o.z - p[1]) < 2 &&
        Math.hypot(o.x - p[0], o.z - p[1]) < (o.kind === 'trunk' ? 1.3 : 0.9) + o.r
      ) {
        drop.add(o.ref);
        break;
      }
  }
  for (const s of shots) {
    const w = Math.max(s.q.w || 3, s.q.w1 || 0) * (1 + (s.q.creep || 0));
    const O = near(obs, s.pivot, 30);
    for (const c of [s.c0, s.c, s.c1])
      for (let k = 0; k < s.path.length; k++) {
        const f = s.path[k],
          dx = f[0] - c[0],
          dz = f[1] - c[1],
          Ln = Math.hypot(dx, dz),
          ux = dx / Ln,
          uz = dz / Ln;
        for (const o of O) {
          if (drop.has(o.ref)) continue;
          const px = o.x - c[0],
            pz = o.z - c[1],
            d = px * ux + pz * uz;
          if (d < -1.5) continue;
          const sd = Math.abs(-px * uz + pz * ux);
          if (s.pinned) {
            if (d < Ln - 1 && d > 0 && sd < o.r + (0.9 * d) / Ln + 0.1) drop.add(o.ref);
            continue;
          }
          if (Math.hypot(px, pz) < 1.6 + o.r) {
            drop.add(o.ref);
            continue;
          }
          if (d < 0) continue;
          if (d < Ln + 0.3) {
            const half = ((w * 0.5 + 0.5) * d) / Ln + o.r + (o.kind === 'trunk' ? 0.5 : 0.1);
            if (sd < half && (d < Ln - 1.2 || sd < o.r + 0.9)) drop.add(o.ref);
          } else if (o.kind === 'brush' && d < Ln + 2.5 && o.h > 0.7 && sd < 0.7) drop.add(o.ref);
        }
      }
  }
  const trunks = obs.filter((o) => o.kind === 'trunk' && !drop.has(o.ref));
  const rel = (s, k, x, z) => {
    const u = k / (s.path.length - 1),
      c = [mix(s.c0[0], s.c1[0], s.role === 'hunt' ? 1 : u), mix(s.c0[1], s.c1[1], s.role === 'hunt' ? 1 : u)],
      f = s.path[k];
    const dx = f[0] - c[0],
      dz = f[1] - c[1],
      Ln = Math.hypot(dx, dz),
      ux = dx / Ln,
      uz = dz / Ln,
      px = x - c[0],
      pz = z - c[1],
      d = px * ux + pz * uz;
    const hd = s.heads[k] * R,
      hu = (-Math.cos(hd) * uz + Math.sin(hd) * ux) * 0.32;
    return { d, bk: d - Ln, Ln, lat: ((-px * uz + pz * ux) * Ln) / Math.max(d, 0.1), hu, rx: -uz, rz: ux };
  };
  const over = (s, o, x, z, reach) => {
    let v = 0;
    const n = s.path.length;
    for (let k = 0; k < n; k++) {
      const r = rel(s, k, x, z);
      if (r.d < 0.5) continue;
      if (r.bk < 0.5) {
        if (Math.abs(r.lat) < (o.r * r.Ln) / r.d + 1.2) v += 20;
        continue;
      }
      if (r.bk > reach) continue;
      const sg = r.hu < 0 ? -1 : 1,
        l = r.lat * sg,
        rr = (o.r * r.Ln) / r.d,
        nose = Math.abs(r.hu) + 0.2;
      if (l + rr > -0.65 && l - rr < nose + 0.1)
        v += (k <= 1 ? 2.5 : k >= n - 2 ? 1.5 : 1) * (l + rr > -0.05 ? 1.5 : 0.7) * (1.2 - r.bk / (reach * 1.3));
    }
    return v;
  };
  const guard = shots.filter((s) => s.pinned);
  const guarded = (o) =>
    guard.some((g) => {
      const r = rel(g, 6, o.x, o.z);
      return r.bk > 0 && r.bk < 20 && Math.abs(r.lat) < 1.25;
    });
  let moved = 0;
  for (const s of shots) {
    if (s.pinned) continue;
    const reach = 10;
    for (const o of trunks) {
      if (drop.has(o.ref) || Math.abs(o.x - s.pivot[0]) > 16 || Math.abs(o.z - s.pivot[1]) > 16) continue;
      const v0 = over(s, o, o.x, o.z, reach);
      if (v0 < 1.5 || guarded(o)) continue;
      const r = rel(s, 6, o.x, o.z),
        others = shots.filter((q) => q !== s);
      const cost = (x, z) => over(s, o, x, z, reach + 2) + others.reduce((a, q) => a + over(q, o, x, z, 8) * 1.5, 0);
      let best = cost(o.x, o.z),
        bx = o.x,
        bz = o.z;
      for (let st = 0.5; st <= 3.5; st += 0.5)
        for (const sg of [-1, 1])
          for (const bk of [0, 1.5]) {
            const x = o.x + r.rx * st * sg + r.rz * bk,
              z = o.z + r.rz * st * sg - r.rx * bk;
            if (api?.routeD && api.routeD(x, z) < 2.5) continue;
            if (track.some((p) => Math.hypot(p[0] - x, p[1] - z) < 2.5)) continue;
            if (trunks.some((t) => t !== o && !drop.has(t.ref) && Math.hypot(t.x - x, t.z - z) < 0.8)) continue;
            if (api?.shadesFox && api.shadesFox(x, z, o.h, o.r) > api.shadesFox(o.x, o.z, o.h, o.r)) continue;
            if (
              guard.some((g) => {
                const q = rel(g, 6, x, z);
                return q.bk < 20 && q.d > 0 && Math.abs(q.lat) < 1.25;
              })
            )
              continue;
            const c = cost(x, z) + st * 0.4 + bk * 0.2;
            if (c < best) {
              best = c;
              bx = x;
              bz = z;
            }
          }
      if (bx !== o.x || bz !== o.z) {
        o.x = o.ref.x = bx;
        o.z = o.ref.z = bz;
        moved++;
      } else if (!o.keep && v0 > 4) drop.add(o.ref);
    }
  }
  CHOSEN.moved = moved;
  if (drop.size) {
    const gone = [...drop].filter((t) => t.log);
    L.items = L.items.filter((t) => !drop.has(t));
    if (gone.length && L.logs) L.logs = L.logs.filter((l) => !gone.some((t) => t.x === l.x && t.z === l.z));
  }
  CHOSEN.dropped = drop.size;
}
