//
//
import { clamp, ss, fbm2, norm } from '../dress/util.js';
import { crown, scrub, sedge, hang, LEDGE } from '../dress/meadow.js';
import { shrub } from '../dress/shrub.js';
import { trainCap, rimSO, rimAt } from './site.js';

//
export const SLACK = 0.3;
export const room = (x, y, z, slack = 0) => trainCap(x, z) + slack - y;

//
const mute = (c, k, lift = 1) => {
  const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  return c.map((v) => (v + (l - v) * k) * lift);
};
export const POCKET = LEDGE.map((c) => mute(c, 0.35, 1.25));
export const POCKET_TINT = [0.98, 0.96, 1.12];
//
export const MEADOW_TINT = [0.86, 0.86, 0.8];

//
export const outAt = (x, z) => {
  const p = rimAt(rimSO(x, z)[0]);
  return [p[2], p[3]];
};

//
export function turfAt(x, z, dl) {
  const o = rimSO(x, z)[1],
    n = fbm2(x * 0.22, z * 0.22, 91) - 0.5;
  const back = ss(1.0, -3.0, o + n * 5);
  return Math.max(back * 1.25, 1.15 * ss(0.6, 3.2, dl + n * 4));
}

//
//
export function pocket(E, r, p, out, S, o) {
  const { F, FS, kit, g, seats } = E,
    kind = o.kind,
    full = o.full ? 1 : 0;
  const ol = Math.hypot(out[0], out[1]) || 1,
    ox = out[0] / ol,
    oz = out[1] / ol,
    ax = -oz,
    az = ox;
  const size = (1.3 + 0.5 * full) * (o.spread || 1),
    tol = 0.5 + 0.25 * size;
  const t0 = F.tint,
    s0 = FS.tint;
  F.tint = POCKET_TINT;
  FS.tint = POCKET_TINT;
  const fall = (x, z) => Math.max(0.55, 1 - (0.45 * Math.hypot(x - p[0], z - p[2])) / (size * 1.8));
  //
  const at = (x, z, y0 = p[1]) => {
    const y = g.at(x, z);
    return Math.abs(y - y0) < tol && Math.abs(y - p[1]) < 1.6 ? y : null;
  };
  const subs = [[p[0], p[1], p[2]]];
  const want = 5 + 2 * full;
  for (let i = 0; i < 30 && subs.length < want; i++) {
    const b = subs[(r() * subs.length) | 0],
      u = r.g() * size * 0.75,
      v = r.g() * size * 0.35 - 0.1;
    const x = b[0] + ax * u + ox * v,
      z = b[2] + az * u + oz * v,
      y = at(x, z, b[1]);
    if (y === null || subs.some((q) => Math.hypot(q[0] - x, q[2] - z) < 0.45)) continue;
    subs.push([x, y, z]);
  }
  let n = 0;
  if (E.soil) for (const q of subs) E.soil(q, 0.75 * fall(q[0], q[2]) * (1 + 0.3 * full), [ax, az]);
  //
  const kids = Math.min(subs.length - 1, full ? 4 : 3);
  for (let i = 1; i <= kids; i++) {
    const q = subs[i],
      h = Math.min(S * r.range(0.45, 0.7) * (0.6 + 0.4 * fall(q[0], q[2])), room(q[0], q[1], q[2], 0.1) / 1.1);
    if (h < 0.35) continue;
    shrub(FS, r, q, h, {
      kind,
      away: [ox, oz],
      lean: o.lean ?? 0.5,
      open: E.open(q),
      view: o.view,
      full: full ? 1.3 : 1.1,
      cheap: 1,
    });
  }
  //
  const N = full ? 80 : 64,
    tone = r();
  for (let i = 0; i < N * 1.6 && n < N; i++) {
    const b = subs[(r() * subs.length) | 0],
      u = r.g() * 0.6,
      v = r.g() * 0.32;
    const x = b[0] + ax * u + ox * v,
      z = b[2] + az * u + oz * v,
      y = at(x, z, b[1]);
    if (y === null) continue;
    const k = fall(x, z) * r.range(0.7, 1.15) * (1 + 0.25 * full),
      h = Math.min(k, Math.max(0.4, room(x, y, z, SLACK) / 0.5));
    crown(F, r, r.pick(kit.crowns), [x, y - 0.03, z], {
      pal: POCKET,
      s: 0.75 * k + 0.15,
      h,
      tint: clamp(tone * 0.6 + r() * 0.4),
      keep: 0.5,
      wide: 1.7,
      grad: g.grad(x, z, 0.3),
      tone: r.range(0.8, 1.2),
      lean: [ox * 0.4 + r.g() * 0.3, oz * 0.4 + r.g() * 0.3],
    });
    n++;
  }
  for (let i = 0; i < 4 + 2 * full; i++) {
    const b = subs[(r() * subs.length) | 0];
    scrub(F, r, [b[0] + r.g() * 0.3, b[1], b[2] + r.g() * 0.3], r.range(0.35, 0.6), {
      H: g.at,
      bias: [ox, oz],
      h: 0.2,
    });
  }
  //
  if (seats && n < N * 0.8) {
    const near = seats.filter(
      (s) =>
        Math.abs(s.x - p[0]) < 3 &&
        Math.abs(s.z - p[2]) < 3 &&
        Math.abs(s.y - p[1]) < 1.8 &&
        (s.kind === 'tread' || s.concW > 0.3),
    );
    const used = [];
    for (let i = 0; i < 120 && n < N * 0.7 && near.length; i++) {
      const s = near[(r() * near.length) | 0];
      if (used.some((q) => Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z) < 0.22)) continue;
      used.push(s);
      const k = fall(s.x, s.z);
      if (s.kind === 'tread')
        crown(F, r, r.pick(kit.crowns), [s.x, s.y - 0.04, s.z], {
          pal: POCKET,
          s: 0.7 * k,
          h: k,
          tint: tone,
          keep: 0.5,
          wide: 1.7,
          lean: [s.out[0] * 0.7, s.out[1] * 0.7],
        });
      else {
        const nn = norm([s.m[0], s.m[1] + 0.2, s.m[2]]);
        sedge(F, r, [s.x + nn[0] * 0.04, s.y + nn[1] * 0.04, s.z + nn[2] * 0.04], [ax, r.g() * 0.4, az], nn, 0.5 * k, {
          n: 16,
          dry: 0.3,
          along: 0.12,
        });
      }
      n++;
    }
  }
  //
  for (const q of subs.slice(0, 4)) {
    if (r() < 0.4) continue;
    let e = 0,
      y = q[1];
    for (; e < 1.4; e += 0.1) {
      const h = g.at(q[0] + ox * e, q[2] + oz * e);
      if (h < y - 0.2) break;
      y = h;
    }
    if (e < 1.4 && g.at(q[0] + ox * (e + 0.4), q[2] + oz * (e + 0.4)) < y - 0.8)
      hang(F, r, [q[0] + ox * (e - 0.1), y, q[2] + oz * (e - 0.1)], [ox, oz], r.range(0.4, 0.7), {
        n: 14,
        H: g.at,
        width: 0.25,
        green: 0.8,
      });
  }
  F.tint = t0;
  FS.tint = s0;
  return n;
}

//
export function underCap(P, slack = SLACK + 0.15) {
  const p = P.pos;
  for (let i = 0; i < p.length; i += 3) {
    const c = trainCap(p[i], p[i + 2]) + slack;
    if (p[i + 1] > c) p[i + 1] = c + (p[i + 1] - c) * 0.15;
  }
  return P;
}
