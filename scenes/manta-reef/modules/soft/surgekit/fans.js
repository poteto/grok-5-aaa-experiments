import { sub, mul, mad, dot, cross, dist, norm, mix, rng } from '../hero/geo.js';
import { frameFor } from '../corals/placement.js';

const UP = [0, 1, 0],
  RAS = 1.8,
  RN = 24;
const GROUPS = [
  [1.5, 'rust', 'lace', [0.8]],
  [1.4, 'ochre', 'spread', [0.75]],
  [1.5, 'tan', 'swept', [0.8]],
  [1.4, 'clay', 'lace', [0.75]],
  [1.45, 'rust', 'spread', [0.8]],
];
const ORDER = ['lace', 'swept', 'spread', 'plume', 'lace', 'spread', 'swept'],
  TONES = ['tan', 'rust', 'clay', 'ochre'];
const axes = (Y, Z) => {
  const X = norm(cross(Y, Z));
  return { X, Y, Z: cross(X, Y) };
};

export function addFans(out, C, cfg, kit, P) {
  const total = Math.min(cfg.maxFanGroups, Math.round(cfg.fanGroups * C.shots));
  if (!(total > 0)) return out;
  const r = rng(cfg.seed),
    F = C.RF,
    surge = norm([C.F.axis[0], 0, C.F.axis[2]]),
    sid = cross(UP, surge);
  const live = kit.orgs.filter((g) => !g.disabled && g.centerW);
  for (const q of out) C.taken.push(q.site.origin);
  const roomFor = (o, A, H) => {
    const base = mad(o, A.Y, 0.12 * H),
      L = 1.15 * H,
      others = live.filter((g) => dist(g.centerW, o) < 2.5 * H + g.radius * g.scale),
      res = [];
    for (let i = 0; i <= RN; i++) {
      const a = mix(-RAS, RAS, i / RN),
        dir = mad(mul(A.X, Math.sin(a)), A.Y, Math.cos(a));
      let d = 0.12 * H;
      for (; d < L; d += 0.08) {
        const p = mad(base, dir, d);
        if (
          F.sdf(p) < 0.03 + 0.05 * d ||
          P.mantaDist(p) < 1.15 ||
          others.some((g) => dist(g.centerW, p) < g.radius * g.scale * (g.kind === 'anemone' ? 1.3 : 0.8))
        )
          break;
      }
      res.push(d >= L ? 9 : d * 0.95);
    }
    return res.map((v, i) => {
      for (let j = 0; j <= RN; j++) v = Math.min(v, res[j] + Math.abs(i - j) * 0.1 * H);
      return Math.max(v, (Math.abs(mix(-RAS, RAS, i / RN)) < 1.1 ? 0.85 : 0.6) * H);
    });
  };
  const emit = (q, color, form, group) => {
    const seed = 300 + out.length * 7,
      c = mad(q.o, q.A.Y, q.H * 0.55);
    const blades =
      q.H > 0.8 &&
      seed % 5 !== 1 &&
      F.sdf(mad(c, q.A.Z, 0.35 * q.H)) > 0.25 * q.H &&
      F.sdf(mad(c, q.A.Z, -0.35 * q.H)) > 0.25 * q.H
        ? seed % 2
          ? 2
          : 1
        : 0;
    out.push({
      kind: 'fan',
      site: { origin: q.o, ...q.A, H: q.H },
      color,
      group,
      o: { seed, form, room: q.room, blades },
    });
  };
  const fit = (pos, H, v, lead, group) => {
    const c = { pos, normal: UP },
      to = norm(sub(mad(pos, UP, 0.7), v.p));
    const yaws = lead
      ? [lead.yaw + r.r(-0.2, 0.2)]
      : [0.6, -0.6, 0.85, -0.85, 1.05, -1.05, 0.3, -0.3]
          .map((y) => [Math.abs(Math.abs(dot(to, frameFor('fan', c, surge, y, 0).fn)) - 0.7), y])
          .sort((a, b) => a[0] - b[0])
          .slice(0, 2)
          .map((e) => e[1]);
    for (const s of [1, 0.8])
      for (const yaw of yaws) {
        const h = H * s;
        if (C.crowds(pos[0], pos[1], pos[2], h * 0.9, h * 0.4) || C.gap(pos[0], pos[1] + h, pos[2]) < 0.9) break;
        const fr = frameFor('fan', c, surge, yaw, 0),
          A = axes(norm(mad(fr.up, UP, 0.3)), fr.fn),
          o = mad(pos, A.Y, -0.02),
          ctr = mad(o, A.Y, h * 0.55);
        if (P.mantaDist(ctr) < 1.0 || !P.camClear(ctr, 0.3) || F.sdf(mad(o, A.Y, 0.35 * h)) < -0.1) continue;
        if (
          lead &&
          out.some(({ site: e, group: g }) => {
            if (g !== group) return false;
            const m = mad(e.origin, e.Y, e.H * 0.55);
            return Math.abs(dot(sub(ctr, m), e.Z)) < 0.25 * Math.max(e.H, h) + 0.1 && dist(ctr, m) < (e.H + h) * 0.6;
          })
        )
          continue;
        return { o, A, H: h, room: roomFor(o, A, h), yaw };
      }
    return null;
  };
  for (let gi = 0; gi < total; gi++) {
    const [H, color, form, mates] = GROUPS[gi % GROUPS.length],
      group = 200 + gi;
    for (const e of C.rank(gi % C.shots)
      .filter((e) => e.sky >= 0.4)
      .slice(0, 60)) {
      const q = fit([e.x, e.y + 0.1, e.z], H, e.v, null, group);
      if (!q) continue;
      C.take(e);
      emit(q, color, form, group);
      for (const mh of mates) {
        const mf = ORDER[r.i(0, ORDER.length - 1)],
          side = r() < 0.5 ? 1 : -1;
        for (let k = 0; k < 10; k++) {
          const at = mad(
              mad(q.o, surge, (k % 4 < 2 ? side : -side) * r.r(0.4, 0.8) * q.H),
              sid,
              (k % 2 ? 1 : -1) * r.r(0.25, 0.7) * q.H,
            ),
            t = C.topAt(at[0], at[2]);
          if (!t || t.sand > 0.4) continue;
          const p = [at[0], Math.max(t.bed, t.y - 0.15), at[2]];
          if (Math.abs(p[1] - q.o[1]) > 0.9 || out.some((o) => dist(o.site.origin, p) < 0.35)) continue;
          const m = fit(p, mh, e.v, q, group);
          if (m) {
            emit(m, r() < 0.75 ? color : TONES[r.i(0, 3)], mf, group);
            break;
          }
        }
      }
      break;
    }
  }
  return out;
}
