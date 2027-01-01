import { sub, mul, mad, dot, cross, dist, norm, mix, mix3, clamp, sstep, rng } from './geo.js';
import { cameraSamples, prominence, screenOf, frameFor, gradOf, blocksSight } from '../corals/placement.js';
import { FAN_COLORS, muted } from '../corals/materials.js';
import { FORMS } from './fan.js';
import { outlineGuard } from '../../reef/lib/habitat.js';

const UP = [0, 1, 0];

export function palette(name, k = 1.1, g = 1, mute = 0.25) {
  const c0 = muted(FAN_COLORS[name] || FAN_COLORS.rust, mute, [1.2, 0.98, 0.76]),
    l = (c0[0] + c0[1] + c0[2]) / 3;
  const c = c0.map((v) => clamp((l + (v - l) * k) * g, 0.02, 0.9)),
    m = Math.max(...c);
  return [
    mul(mix3(c, [0.16, 0.09, 0.05], 0.3), 0.8),
    c,
    mix3(mul(c, 1.12), [0.6, 0.55, 0.5], 0.08),
    mix3(mul(c, 1 / m), [1, 1, 1], 0.35),
  ];
}

const GROUPS = [
  [1.6, 'ochre', 'lace', [0.8, 0.5]],
  [1.4, 'rust', 'spread', [0.65]],
  [1.2, 'clay', 'swept', [0.6]],
  [1.3, 'tan', 'lace', []],
  [1.3, 'ochre', 'plume', [0.7]],
  [1.2, 'clay', 'spread', [0.6]],
];
const ORDER = ['plume', 'swept', 'spread', 'plume', 'lace', 'spread', 'swept'];

export const HOST_MAX = 1.3;
const TONES = ['rust', 'ochre', 'clay', 'ochre', 'tan', 'clay', 'rust'];

const axes = (Y, Z) => {
  const X = norm(cross(Y, Z));
  return { X, Y, Z: cross(X, Y) };
};
const RAS = 1.8,
  RN = 24;

export function chooseSites(ctx, kit, opt) {
  const { shared, layout } = ctx,
    T = layout.DURATION,
    S = shared.softSites,
    r = rng(4242);
  if (!S || opt.fan === false) return [];
  const { sites, placer } = S,
    F = sites.F,
    P = placer.P,
    cams = cameraSamples(shared.cameraAt ? { DURATION: T, cameraAt: shared.cameraAt } : layout, 18);
  const manta = cams.map((_, i) => layout.mantaAt(i / cams.length).position);
  const second = ctx.shared.physicsBodies?.[0],
    clearOf = outlineGuard(layout, second ? (t) => second(t)?.pos : null);
  const surge = norm([sites.surgeDir[0], 0, sites.surgeDir[2]]);
  const sid = cross(UP, surge);
  const live = kit.orgs.filter((g) => !g.disabled);
  const exposed = (p, h) => {
    const m = mad(p, UP, h);
    let open = 0,
      drop = 0;
    for (const k of [-2.5, -1.2, 1.2, 2.5]) open += clamp(F.sub(mad(m, surge, k)) / 0.8) / 4;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047,
        q = F.surface(p[0] + Math.cos(a) * 1.3, p[2] + Math.sin(a) * 1.3);
      drop += q ? clamp((p[1] - q.y) / 1.2) / 6 : 1 / 6;
    }
    return clamp(0.55 * open + 0.9 * drop);
  };
  const near = (p) => {
    let d = 1e9;
    for (const c of cams) d = Math.min(d, dist(c.p, p));
    return d;
  };
  const veils = (p, R) =>
    cams.some((c, i) => {
      const a = screenOf(c, manta[i]),
        b = screenOf(c, p);
      return (
        b[2] > 0.5 &&
        a[2] > b[2] &&
        Math.hypot((a[0] - b[0]) * c.tx, (a[1] - b[1]) * c.ty) < 1.6 / a[2] + (R * 0.5) / b[2]
      );
    });
  const cut = (p, R) => {
    let n = 0,
      seen = 0;
    for (const c of cams) {
      const [x, y, z] = screenOf(c, p);
      if (z < 0.5) continue;
      const ry = R / z / c.ty,
        rx = R / z / c.tx;
      if (Math.abs(x) > 1 + rx || Math.abs(y) > 1 + ry) continue;
      const w = ry * ry;
      seen += w;
      if (Math.abs(x) + 0.6 * rx > 1 || Math.abs(y) + 0.6 * ry > 1) n += w;
    }
    return n > seen * 0.4;
  };
  const out = [],
    fill = new Float32Array(cams.length);
  const gainOf = (per) => {
    let v = 0;
    for (let i = 0; i < fill.length; i++) v += per[i] / (1 + fill[i] / 0.003);
    return v;
  };
  const occupy = (per) => {
    for (let i = 0; i < fill.length; i++) fill[i] += per[i];
  };
  const hits = (t, p) => {
    if (dist(t.c, p) > t.r) return false;
    const g = Math.max(0.1, t.cell);
    for (let i = 0; i < t.pts.length; i += 5)
      if (Math.abs(t.pts[i] - p[0]) < g && Math.abs(t.pts[i + 1] - p[1]) < g && Math.abs(t.pts[i + 2] - p[2]) < g)
        return true;
    return false;
  };
  const roomFor = (o, A, H, self) => {
    const base = mad(o, A.Y, 0.12 * H),
      L = 1.15 * H;
    const others = live.filter((g) => g !== self && dist(g.centerW, o) < 2.5 * H + g.radius * g.scale);
    const held = self ? [] : placer.taken.filter((t) => t.pts && dist(t.c, o) < 1.3 * H + t.r);
    const res = [];
    for (let i = 0; i <= RN; i++) {
      const a = mix(-RAS, RAS, i / RN),
        dir = mad(mul(A.X, Math.sin(a)), A.Y, Math.cos(a));
      let d = 0.12 * H;
      for (; d < L; d += 0.06) {
        const p = mad(base, dir, d),
          sway = 0.1 * d + 0.04;
        if (F.sdf(p) < 0.03 + 0.05 * d || F.sdf(mad(p, A.Z, sway)) < 0 || F.sdf(mad(p, A.Z, -sway)) < 0) break;
        if (P.mantaDist(p) < 1.15 || !P.camClear(p, 0.8)) break;
        if (
          others.some(
            (g) => dist(g.centerW, p) < g.radius * g.scale * (g.kind === 'anemone' ? 1.3 : self ? 0.6 : 0.8),
          ) ||
          held.some((t) => hits(t, p))
        )
          break;
      }
      res.push(d >= L ? 9 : d * 0.95);
    }
    return res.map((v, i) => {
      for (let j = 0; j <= RN; j++) v = Math.min(v, res[j] + Math.abs(i - j) * 0.1 * H);
      return v;
    });
  };
  const share = (room, H, form) => {
    let n = 0,
      s = 0;
    const open = FORMS[form].open;
    for (let i = 0; i <= RN; i++)
      if (Math.abs(mix(-RAS, RAS, i / RN)) < open * 0.9) {
        n++;
        s += Math.min(1, room[i] / (0.85 * H));
      }
    return s / n;
  };
  const blade = (o, A, H, seed) => {
    const c = mad(o, A.Y, H * 0.55);
    return H > 0.8 &&
      seed % 5 !== 1 &&
      F.sdf(mad(c, A.Z, 0.35 * H)) > 0.25 * H &&
      F.sdf(mad(c, A.Z, -0.35 * H)) > 0.25 * H
      ? seed % 2
        ? 2
        : 1
      : 0;
  };
  const emit = (q) =>
    out.push({
      kind: 'fan',
      site: { origin: q.o, ...q.A, H: q.H },
      hide: q.hide,
      color: q.color,
      group: q.group,
      o: { seed: q.seed, form: q.form, room: q.room, blades: blade(q.o, q.A, q.H, q.seed) },
    });
  const hosts = live
    .filter((g) => g.kind === 'fan' && near(g.centerW) < 22)
    .sort((a, b) => b.radius * b.scale - a.radius * a.scale)
    .slice(0, opt.replace?.fan ?? 10);
  hosts.forEach((g, i) => {
    const Y0 = kit.dirToWorld(g, [0, 1, 0]);
    const H = Math.min(opt.hostMax ?? HOST_MAX, 2 * g.center[1] * g.scale * [1.1, 1.05, 1.1, 0.9][i % 4]);
    const A = axes(norm([Y0[0] * 0.7, Y0[1] + 0.3, Y0[2] * 0.7]), kit.dirToWorld(g, [0, 0, 1])),
      o = Array.from(g.pos);
    const form = ORDER[i % ORDER.length],
      room = roomFor(o, A, H, g).map((v) => Math.max(v, 0.55 * H));
    occupy(prominence(F, cams, [g.centerW], H, null, 0.8).per);
    const nb = out.find((q) => dist(q.site.origin, o) < 2.5);
    emit({
      o,
      A,
      H,
      hide: g,
      color: nb ? nb.color : TONES[i % TONES.length],
      group: nb ? nb.group : i,
      seed: 20 + g.index,
      form,
      room,
    });
  });
  if (opt.extra === 0) return out;
  const crowds = (p, R, group) => {
    const others = out
      .filter((q) => q.group !== group)
      .map((q) => [mad(q.site.origin, q.site.Y, q.site.H * 0.5), q.site.H * 0.55])
      .filter(([o]) => dist(o, p) < 12);
    let n = 0,
      seen = 0;
    for (const c of cams) {
      const a = screenOf(c, p);
      if (a[2] < 1 || Math.abs(a[0]) > 1.1 || Math.abs(a[1]) > 1.1) continue;
      seen++;
      if (
        others.some(([o, s]) => {
          const b = screenOf(c, o);
          return b[2] > 1 && Math.hypot((a[0] - b[0]) * c.tx, (a[1] - b[1]) * c.ty) < 1.3 * (R / a[2] + s / b[2]);
        })
      )
        n++;
    }
    return n > Math.max(0.5, seen * 0.2);
  };
  const facing = (p, Z) => {
    let s = 0,
      w = 0;
    for (const c of cams) {
      const [x, y, z] = screenOf(c, p);
      if (z < 1 || Math.abs(x) > 1 || Math.abs(y) > 1) continue;
      const k = 1 / (z * z);
      w += k;
      s += k * Math.abs(dot(norm(sub(p, c.p)), Z));
    }
    return w ? s / w : 0;
  };
  const nearest = (p) => {
    let d = 1e9;
    for (const c of cams) {
      const [x, y, z] = screenOf(c, p);
      if (z > 0.5 && Math.abs(x) < 1.1 && Math.abs(y) < 1.1) d = Math.min(d, z);
    }
    return d;
  };
  const fit = (c, H, form, group, lead, easy = false) => {
    const j0 = lead ? lead.yaw + r.r(-0.2, 0.2) : (r() < 0.5 ? -1 : 1) * r.r(0.15, 0.5);
    for (const s of [1, 0.8])
      for (const yaw of lead ? [j0] : [j0, -j0, j0 * 0.3]) {
        const h = H * s,
          fr = frameFor('fan', c, surge, yaw, 0);
        if (!easy && nearest(c.pos) < 3 + 2.2 * h) continue;
        const why = placer.quick('fan', h, c.pos, fr);
        if (why && why !== 'anchor') continue;
        const A = axes(norm(mad(fr.up, UP, 0.3)), fr.fn),
          o = mad(c.pos, A.Y, -0.02),
          ctr = mad(o, A.Y, h * 0.55);
        if (
          F.sdf(mad(o, A.Y, 0.35 * h)) < 0.03 ||
          veils(ctr, h * 0.4) ||
          clearOf(c.pos[0], c.pos[1], c.pos[2], h * 0.6) < h * 1.1
        )
          continue;
        if (!lead && !easy && (cut(ctr, h * 0.45) || crowds(ctr, h * 0.55, group))) continue;
        if (
          lead &&
          out.some(
            ({ site: e, group: g }) =>
              g === group &&
              Math.abs(dot(sub(ctr, mad(e.origin, e.Y, e.H * 0.55)), e.Z)) < 0.25 * Math.max(e.H, h) + 0.1 &&
              dist(ctr, mad(e.origin, e.Y, e.H * 0.55)) < (e.H + h) * 0.6,
          )
        )
          continue;
        if (!lead && !easy && facing(ctr, A.Z) < 0.55) continue;
        const room = roomFor(o, A, h, null);
        if (share(room, h, form) < 0.65) continue;
        return { o, A, H: h, room, form, group, yaw, ctr };
      }
    return null;
  };
  const seat = (x, z) => {
    const q = F.surface(x, z);
    if (!q || q.kind === 'sand' || q.sand > 0.4 || !(q.y > sites.floor + 1)) return null;
    let pos = [x, q.y, z];
    const normal = q.normal ? norm(Array.from(q.normal)) : gradOf(F.sub, pos, 0.1);
    for (let i = 0; i < 6; i++) {
      const d = F.sub(pos);
      if (Math.abs(d) < 0.01) break;
      pos = mad(pos, normal, -clamp(d, -0.5, 0.5));
    }
    return Math.abs(F.sub(pos)) > 0.08 ? null : { pos, normal };
  };
  const plant = (q, color, mates) => {
    emit({ ...q, color, seed: 300 + out.length * 7 });
    for (const mh of mates) {
      const form = ORDER[r.i(0, ORDER.length - 1)],
        side = r() < 0.5 ? 1 : -1;
      for (let k = 0; k < 14; k++) {
        const at = mad(
            mad(q.o, surge, (k % 4 < 2 ? side : -side) * r.r(0.4, 0.8) * q.H),
            sid,
            (k % 2 ? 1 : -1) * r.r(0.25, 0.7) * q.H,
          ),
          c = seat(at[0], at[2]);
        if (!c || Math.abs(c.pos[1] - q.o[1]) > 0.9 || out.some((e) => dist(e.site.origin, c.pos) < 0.35)) continue;
        const m = fit(c, mh, form, q.group, q);
        if (m) {
          emit({ ...m, color: r() < 0.75 ? color : TONES[r.i(0, TONES.length - 1)], seed: 300 + out.length * 7 });
          break;
        }
      }
    }
  };
  const spots = (layout.STAGING?.events || []).filter((e) => e.kind === 'cover' && e.form === 'fan' && e.position);
  spots.forEach((e, i) => {
    const H = Math.min(e.height || 1, 1.2),
      form = ['swept', 'lace'][i % 2];
    for (let k = 0; k < 16; k++) {
      const R = (k / 16) * (e.radius || 0.8),
        c = seat(e.position[0] + Math.cos(k * 2.4) * R, e.position[2] + Math.sin(k * 2.4) * R);
      const q = c && fit(c, H, form, 100 + i, null, true);
      if (q) {
        occupy(prominence(F, cams, [q.ctr], q.H, null, 0.8).per);
        plant(q, ['ochre', 'clay'][i % 2], [0.6]);
        break;
      }
    }
  });
  const lo = opt.nearMin ?? 4.5,
    hi = opt.nearMax ?? 14;
  const xs = cams.map((c) => c.p[0]),
    zs = cams.map((c) => c.p[2]);
  const x0 = Math.min(...xs) - hi,
    x1 = Math.max(...xs) + hi,
    z0 = Math.min(...zs) - hi,
    z1 = Math.max(...zs) + hi;
  const gs = Math.max(0.5, Math.sqrt(((x1 - x0) * (z1 - z0)) / 4500));
  const pre = [],
    H0 = 1.1;
  const consider = (c) => {
    if (!c || c.used || c.normal[1] < 0.25) return;
    const d = near(c.pos);
    if (d < lo || d > hi + 3) return;
    const m = mad(mad(c.pos, UP, 0.6 * H0), c.normal, 0.2),
      pr = prominence(F, cams, [m], H0, null, 0.7, false);
    if (pr.merit > 0) pre.push({ c, m, pr });
  };
  for (const c of sites.cand) if ((c.rise ?? 2) > 0.8) consider(c);
  for (let x = x0; x <= x1; x += gs)
    for (let z = z0; z <= z1; z += gs) consider(seat(x + r.r(-0.3, 0.3) * gs, z + r.r(-0.3, 0.3) * gs));
  const seenFace = (p, c) => 0.3 + 0.7 * sstep(0.3, 0.8, Math.abs(dot(norm(sub(p, c.p)), surge)));
  const faces = (h) => h.pr.per.map((v, i) => (v ? v * seenFace(h.m, cams[i]) : 0));
  for (const h of pre) {
    h.v = faces(h).reduce((s, v) => s + v, 0);
    h.v0 = h.v;
  }
  pre.sort((a, b) => b.v - a.v);
  pre.length = Math.min(pre.length, 3500);
  for (const h of pre) {
    h.e = exposed(h.c.pos, 0.7);
    h.v *= 0.4 + 1.5 * h.e * h.e;
  }
  const top = (L, n, f) =>
    L.slice()
      .sort((a, b) => f(b) - f(a))
      .slice(0, n);
  const pick = new Set(top(pre, 120, (h) => h.v));
  cams.forEach((_, i) =>
    top(
      pre.filter((h) => h.pr.per[i] > 0),
      14,
      (h) => h.pr.per[i] * (h.v / h.v0),
    ).forEach((h) => pick.add(h)),
  );
  const pool = [];
  for (const h of pick) {
    if (h.e < 0.25 || !P.mantaClear(h.m, 0.3) || veils(h.m, H0 * 0.4) || blocksSight(sites.sight, h.m, 0.2)) continue;
    const pr = prominence(F, cams, [h.m, mad(h.c.pos, UP, H0 * 0.4)], H0, null, 0.7);
    if (pr.merit > 0) pool.push({ ...h, pr, per: faces({ m: h.m, pr }) });
  }
  GROUPS.slice(0, opt.extra ?? GROUPS.length).forEach(([H, color, form, mates], gi) => {
    const ranked = pool
      .filter((h) => !h.used && out.every((q) => dist(q.site.origin, h.c.pos) > (opt.apart ?? 3)))
      .map((h) => [gainOf(h.per) * (0.5 + 1.3 * h.pr.sil) * (0.4 + h.e), h])
      .sort((a, b) => b[0] - a[0]);
    for (const [, h] of ranked.slice(0, 40)) {
      const q = fit(h.c, H, form, 200 + gi, null);
      if (!q) continue;
      h.used = true;
      occupy(h.per);
      plant(q, color, mates);
      break;
    }
  });
  return out;
}
