import { pin as __pin, pinIds as __pinIds } from '../forge-stable.js';
import { sat, ss, mix, clamp, ih, vn } from '../snoise.js';
import { camera, keyAt } from '../vista.js';
import { treeSeat, hasSeams } from '../seams.js';
import { moveAt } from '../../../core/eng/open-spread-cull.js';

const SPN = ['larch', 'fir', 'spruce', 'pine'];

//
export function extendReach(ctx, all, E, O, live) {
  const Q = ctx.forest?.valley,
    T = ctx.terrain;
  if (!(O.reach > 0) || !Q?.handover || !Q.speciesAt || !Q.drawHeight || !Q.fits || !E.shots?.length) return [];
  const [r0, r1] = Q.handover,
    end = r1 + 1400;
  const cams = [];
  for (const s of E.shots) if (s.t0 >= 16) for (const u of [0, 0.5, 1]) cams.push(camera(keyAt(s, u)));
  if (!cams.length) return [];
  let wr = 0,
    wn = 0;
  for (let i = 0; i < all.length; i += 13) {
    const t = all[i];
    if (t.dress && t.x * t.x + t.z * t.z > 4e6) {
      wr += t.radius / t.height;
      wn++;
    }
  }
  wr = wn > 20 ? wr / wn : 0.27;
  wr = __pin('wr', wr);
  const H = Q.groundAt || T.baseHeightAt || T.heightAt,
    S = 15,
    out = [];
  let id = 9e6;
  const seat = hasSeams(ctx);
  const TILE = 150;
  for (let tz = -end; tz < end; tz += TILE)
    for (let tx = -end; tx < end; tx += TILE) {
      const cx = tx + TILE / 2,
        cz = tz + TILE / 2,
        rc = Math.hypot(cx, cz);
      if (rc < r0 - 100 || rc > end) continue;
      const c0 = Q.coverAt(cx, cz);
      if (c0.w < 0.2) continue;
      const cy = H(cx, cz);
      let vis = false;
      for (const c of cams) {
        const q = c.proj(cx, cy + 10, cz);
        if (q && Math.abs(q.x) < 1.15 && Math.abs(q.y) < 1.2) {
          vis = true;
          break;
        }
      }
      if (live) {
        if (vis) continue;
        const o = moveAt(cx, cy, cz);
        for (const c of live) {
          const q = c.proj(cx + o[0], cy + o[1] + 10, cz + o[2]);
          if (q && Math.abs(q.x) < 1.15 && Math.abs(q.y) < 1.2) {
            vis = true;
            break;
          }
        }
      }
      if (!vis) continue;
      for (let j = 0; j < TILE / S; j++)
        for (let i = 0; i < TILE / S; i++) {
          const gi = Math.round(tx / S) + i,
            gj = Math.round(tz / S) + j;
          const x = (gi + ih(gi, gj, 601)) * S,
            z = (gj + ih(gi, gj, 602)) * S,
            r = Math.hypot(x, z);
          const hand = ss(r0, r1, r) * 0.85,
            fade = 1 - ss(r1 + 300, end, r);
          const u = ih(gi, gj, 603);
          if (u > hand * fade * O.reach) continue;
          const c = Q.coverAt(x, z);
          if (c.w < 0.5 || c.forest < 0.1) continue;
          const g = ss(-0.5, 0.4, vn(x / 90, z / 90, 314) * 0.8 + vn(x / 35, z / 35, 315) * 0.4);
          if (ih(gi, gj, 604) > ss(0.15, 0.6, c.forest + 0.35 * (g - 0.5))) continue;
          const y = H(x, z),
            e = 8;
          if (Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e) > 1.6) continue;
          const h =
            Math.min(
              32,
              Q.drawHeight(x, z, mix(ih(gi, gj, 605), sat(0.5 + vn(x / 50, z / 50, 323)), 0.5), ih(gi, gj, 606)),
            ) * mix(0.88, 1.1, g);
          if (!(h > 6) || !Q.fits(x, y, z, h)) continue;
          const q4 = ih(gi, gj, 607),
            sp = Q.speciesAt(x, z, mix(q4, sat(0.5 + 1.4 * vn(x / 80, z / 80, 322)), 0.9));
          const q5 = ih(gi, gj, 608);
          const t = {
            x,
            y: y - 1.3,
            z,
            id: id++,
            species: SPN[sp] || 'fir',
            height: h,
            radius: h * wr * (0.92 + 0.16 * q5),
            hue: sp
              ? q5
              : clamp(
                  0.45 + clamp(y / 150, -1, 3) * 0.03 + 0.1 * vn(x / 60, z / 60, 55) + 0.3 * (q5 - 0.5),
                  0.08,
                  0.95,
                ),
            skip: true,
            dress: 1,
            s2f: 0,
            reach: 1,
          };
          if (seat) {
            const s = treeSeat(ctx, t);
            if (s == null) continue;
            t.y = s;
          }
          out.push(t);
        }
    }
  if (!live) __pinIds(out, (t) => Math.floor(t.x / S) * 4096 + Math.floor(t.z / S));
  return out;
}
