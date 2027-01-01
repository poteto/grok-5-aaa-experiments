import { makeRng } from '../../engine/rng.js';
import { norm } from '../../engine/math.js';
import { SLICE, viewAt, project, inView } from './route.js';
import { plan, WHIP_FORM, WHIP_COLOR } from './staging.js';
import { companions, companionGap } from './manta-body.js';

function openBack(G, t, p) {
  const c = viewAt(t).p,
    d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]],
    l = Math.hypot(...d);
  for (let m = 0.6; m < 11; m += 0.6) {
    const k = 1 + m / l;
    if (G.top(c[0] + d[0] * k, c[2] + d[2] * k) > c[1] + d[1] * k) return false;
  }
  return true;
}
function clearLine(G, t, p) {
  const c = viewAt(t).p;
  for (let i = 2; i < 24; i++) {
    const q = i / 26;
    if (c[1] + (p[1] - c[1]) * q < G.top(c[0] + (p[0] - c[0]) * q, c[2] + (p[2] - c[2]) * q) + 0.1) return false;
  }
  return true;
}

function sighted(G, t, p) {
  const R = G.reef;
  if (!R.raycast) return clearLine(G, t, p);
  const c = viewAt(t).p,
    d = [c[0] - p[0], c[1] - p[1], c[2] - p[2]],
    l = Math.hypot(...d);
  return !R.raycast(
    p,
    d.map((v) => v / l),
    l,
  );
}
function framed(t, p, mx, my) {
  const s = project(t, p);
  return s[2] > 1 && Math.abs(s[0]) < mx && Math.abs(s[1]) < my ? s : null;
}

export const anemoneSpots = () =>
  plan.anemones.map(([x, z, big, pal], slot) => ({ x, z, size: 1, big, slot, pal, species: 'magnifica' }));

export function makeGarden(G) {
  const cams = [],
    T = [];
  const see = () => {
    cams.length = 0;
    T.length = 0;
    for (let t = 0; t < SLICE; t += 1.5) {
      cams.push(viewAt(t).p);
      T.push(t);
    }
  };
  see();
  const list = [];
  return {
    cams,
    list,
    grow(ctx, env, tools) {
      this.refresh?.();
      see();
      return grow(this, ctx, env, tools);
    },
    *spots(kit, place) {
      const rng = makeRng(977),
        have = kit.orgs.filter(
          (o) =>
            !o.disabled &&
            (o.kind === 'anemone' || o.kind === 'whip' || (o.kind === 'fan' && o.radius * o.scale > 0.5)),
        );
      const cands = [];
      for (let x = -12; x <= 13; x += 0.4)
        for (let z = -8; z <= 10; z += 0.4) {
          if (G.sand(x, z) > 0.35) continue;
          const y = G.bed(x, z),
            p = [x, y, z];
          if (y < -13 || Math.abs(x - 0.5) < 3.5 || G.top(x, z) - y > 0.5) continue;
          let dc = 99;
          for (const c of cams) dc = Math.min(dc, Math.hypot(c[0] - x, c[1] - y, c[2] - z));
          if (dc < 3.5 || !place.anchorClear(p, 0.3)) continue;
          let room = Math.min(place.mantaDist([x, y + 1.4, z]), 6);
          if (room < 2.2) continue;
          if (companions()) {
            room = Math.min(room, 1 + companionGap([x, y + 1.6, z]));
            if (room < 2.4) continue;
          }
          if (have.some((o) => Math.hypot(o.pos[0] - x, o.pos[2] - z) < (o.kind === 'anemone' ? 1.6 : 1.0))) continue;
          cands.push({ x, y, z, p, dc, room });
        }
      for (let g = 0; g < plan.clumps.length; g++) {
        const [t0, full] = plan.clumps[g],
          L = [];
        for (const c of cands) {
          if (list.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 2.6)) continue;
          const size = c.room < 3 ? full * 0.85 : full,
            h = size * 0.85;
          if (!framed(t0, [c.x, c.y + h * 0.7, c.z], 0.8, 0.8)) continue;
          let s = 0,
            d0 = 0;
          for (const dt of [-2, 0, 2]) {
            const t = t0 + dt,
              top = [c.x, c.y + h, c.z],
              mid = [c.x, c.y + h * 0.55, c.z],
              q = framed(t, mid, 0.85, 0.8);
            if (
              !q ||
              !clearLine(G, t, mid) ||
              !framed(t, top, 1.05, 0.92) ||
              !inView(t, [c.x, c.y + 0.8, c.z], 1.1) ||
              !sighted(G, t, [c.x, c.y + h * 0.45, c.z])
            )
              continue;
            d0 = Math.max(d0, q[2]);
            s += (openBack(G, t, top) ? 1 : 0) + (openBack(G, t, mid) ? 1.5 : 0);
          }
          if (s < 2 || d0 > 16.5) continue;
          let block = false;
          for (const t of T) {
            const v = viewAt(t),
              a = project(t, v.m),
              b = project(t, [c.x, c.y + h, c.z]);
            if (
              b[2] > 1 &&
              b[2] < a[2] &&
              Math.abs(a[0] - b[0]) < 2.4 / a[2] + 0.6 / b[2] &&
              b[1] > a[1] - 1.6 / a[2]
            ) {
              block = true;
              break;
            }
          }
          if (block) continue;
          L.push({ ...c, size, h, s: s * (10 / d0) ** 1.5 });
        }
        L.sort((a, b) => b.s - a.s);
        const tried = [];
        for (const c of L) {
          if (tried.length >= 14) break;
          if (tried.some((u) => Math.hypot(u.x - c.x, u.z - c.z) < 0.6)) continue;
          tried.push(c);
          const { size } = c,
            q = { kind: 'whip', x: c.x, y: c.y, z: c.z, size, group: g + 1, camD: c.dc, t: t0, jit: 0 };
          yield q;
          if (!q.grown) continue;
          list.push(q);
          for (let n = 0, k = 0; n < 1 && k < 12; k++) {
            const a = rng.next() * 6.28,
              x = c.x + Math.cos(a) * 0.8,
              z = c.z + Math.sin(a) * 0.8;
            if (G.sand(x, z) < 0.3 && Math.abs(G.bed(x, z) - c.y) < 0.5) {
              n++;
              yield {
                kind: 'dendro',
                x,
                z,
                y: G.bed(x, z),
                size: rng.range(0.5, 0.65),
                group: g + 1,
                camD: c.dc,
                near: c.dc < 7,
                jit: 0,
              };
            }
          }
          break;
        }
      }
    },
  };
}

async function grow(R, ctx, env0, tools) {
  const {
    whipOpts,
    chooseVariant,
    buildItem,
    discard,
    frameFor,
    occupancy,
    planWhips,
    dendroShape,
    fanShape,
    auditMantaClearance,
    WHIP_COLORS,
    FAMILIES,
  } = tools;
  WHIP_COLORS[WHIP_COLOR.name] = WHIP_COLOR.rgb;
  const UP = [0, 1, 0],
    TAU = Math.PI * 2;
  const rng = ctx.engine.rng('soft.route');
  const { kit, V, F, surgeDir: sd0 } = env0;
  const path = R.cams.map((p) => ({ p }));
  const surgeDir = R.dir || sd0;
  const env = { ...env0, rng, path };
  const grow = async (q, turn) => {
    const s = F.surface(q.x, q.z);
    if (!s) return false;
    const pos = [q.x, s.y, q.z],
      normal = q.kind === 'fan' ? norm([s.normal[0] * 0.5, s.normal[1] + 0.3, s.normal[2] * 0.5]) : s.normal || UP;
    if (normal[1] < 0.25) return false;
    const family = FAMILIES[[3, 1, 6, 1, 0, 3][(q.group - 1) % 6] % FAMILIES.length];
    const c = { pos, normal, camD: q.camD };
    const fr = frameFor(q.kind, c, surgeDir, (q.jit || 0) + turn + rng.range(-0.1, 0.1), rng.next() * TAU);
    const spot = { c, fr, size: q.size, pos, normal };
    let color = family[q.kind][0];
    if (q.kind === 'whip') color = WHIP_COLOR.name;
    if (q.kind === 'whip') {
      spot.wo = { ...whipOpts(F, pos, fr, normal, surgeDir, q.size, true), ...WHIP_FORM };
      spot.plan = planWhips(rng, spot.wo);
      if (spot.plan.length < 8) return false;
    } else {
      spot.v = await chooseVariant(V, q.kind, q.size, fr, q.near ? 3 : 9, () => 0);
      V.use(spot.v);
      spot.scale = q.size / spot.v.size;
      spot.shape = (q.kind === 'dendro' ? dendroShape : fanShape)(spot.v, pos, rng.int(0, 3), 0.7);
      const pts = occupancy(spot.v.samples, pos, fr.rot, spot.scale);
      let bad = 0,
        n = 0;
      for (let i = 0; i < pts.length; i += 25) {
        if (pts[i + 3] < 0.3 * q.size) continue;
        n++;
        if (F.sdf([pts[i], pts[i + 1], pts[i + 2]]) < 0) bad++;
      }
      if (bad > 0.35 * n + 0.5) return false;
    }
    const r = buildItem(env, q.kind, color, spot, { hero: q.kind === 'fan' });
    r.org.onRoute = true;
    const [bad] = auditMantaClearance(
      { skel: kit.skel, meshes: kit.meshes, orgs: [r.org], toWorld: (o, p) => kit.toWorld(o, p) },
      env0.place,
    );
    if (bad && bad.dist < -0.5) {
      discard(kit, r.org);
      return false;
    }
    return true;
  };
  for (const q of R.spots(kit, env0.place)) {
    q.grown = false;
    for (const turn of q.kind === 'fan' ? [0, 0.5, -0.5, 1.0, -1.0] : [0])
      if (await grow(q, turn)) {
        q.grown = true;
        break;
      }
  }
}
