import { planWhips, buildWhips } from '../corals/whip.js';
import { whipMat, WHIP_COLORS } from '../corals/materials.js';
import { frameFor, occupancy, SWAY } from '../corals/placement.js';

const UP = [0, 1, 0];
const TONES = { kitBrick: [0.66, 0.34, 0.16], kitSand: [0.64, 0.52, 0.34], kitCoral: [0.62, 0.3, 0.2] };

export async function growWhips(C, cfg, ctx, env, tools, F) {
  const { kit, place } = env,
    rng = ctx.engine.rng('soft.surgekit'),
    O = C.outer,
    dir = [F.axis[0], 0, F.axis[2]];
  Object.assign(WHIP_COLORS, TONES);
  const tones = [...Object.keys(TONES), 'orange'];
  const keep = (org) => {
    const [bad] = tools.auditMantaClearance(
      { skel: kit.skel, meshes: kit.meshes, orgs: [org], toWorld: (o, p) => kit.toWorld(o, p) },
      place,
    );
    if (bad && bad.dist < -0.5) {
      tools.discard(kit, org);
      return false;
    }
    org.onRoute = org.surgeKit = true;
    return true;
  };
  let n = 0;
  for (let round = 0; round < cfg.whipRounds; round++)
    for (let sh = 0; sh < C.shots; sh++) {
      let tries = 0;
      for (const c of C.rank(sh)) {
        if (tries >= 10) break;
        const size = rng.range(1.5, 1.8),
          pos = [c.x, c.y, c.z];
        if (C.crowds(c.x, c.y, c.z, size * 0.8, 0.4) || !place.anchorClear(pos, 0.3)) continue;
        tries++;
        const fr = frameFor('whip', { pos, normal: UP }, dir, 0, rng.next() * 6.283);
        const wo = {
          ...tools.whipOpts(O, pos, fr, UP, dir, size, true),
          count: rng.int(24, 30),
          spreadR: 0.5,
          radius: 0.0095,
          even: 0.65,
          archK: 0.7,
          tropK: 1.3,
          coilP: 0.08,
          tipK: 0.6,
          splay: 0.45,
        };
        const plan = planWhips(rng, wo);
        if (plan.length < 10) continue;
        const org = kit.organism({
          pos,
          rot: fr.rot,
          radius: size * 0.8,
          center: [0, size * 0.4, 0],
          shadow: false,
          lod: [5, 14],
          kind: 'whip',
          swayScale: SWAY.whip,
        });
        buildWhips(kit, rng, { ...wo, plan, mat: whipMat(kit, tones[n % tones.length]), delay: 0, lite: false });
        kit.endOrganism();
        if (!keep(org)) continue;
        n++;
        C.take(c);
        if (round === 0 && sh % 2 === 0)
          for (let k = 0; k < 8; k++) {
            const a = rng.next() * 6.28,
              x = c.x + Math.cos(a) * 0.9,
              z = c.z + Math.sin(a) * 0.9,
              t = C.topAt(x, z);
            if (!t || Math.abs(t.y - c.y) > 0.6) continue;
            const p = [x, Math.max(t.bed, t.y - 0.15), z],
              s = rng.range(0.6, 0.75);
            if (C.crowds(x, p[1], z, 0.7, 0.4)) continue;
            const cc = { pos: p, normal: UP, camD: 9 },
              f2 = frameFor('dendro', cc, dir, 0, rng.next() * 6.283),
              v = await tools.chooseVariant(env.V, 'dendro', s, f2, 9, () => 0);
            if (!v) break;
            const scale = s / v.size,
              pts = occupancy(v.samples, p, f2.rot, scale);
            let bad = 0,
              m = 0;
            for (let i = 0; i < pts.length; i += 25) {
              if (pts[i + 3] < 0.4 * s) continue;
              m++;
              if (O.sdf([pts[i], pts[i + 1], pts[i + 2]]) < 0) bad++;
            }
            if (bad > 0.3 * m + 0.5) continue;
            env.V.use(v);
            const r = tools.buildItem(
              { ...env, rng, F: O, surgeDir: dir, path: C.views },
              'dendro',
              'tan',
              {
                c: cc,
                fr: f2,
                size: s,
                pos: p,
                normal: UP,
                v,
                scale,
                shape: tools.dendroShape(v, p, rng.int(0, 3), 0.7),
              },
              {},
            );
            if (keep(r.org)) break;
          }
        break;
      }
    }
}
