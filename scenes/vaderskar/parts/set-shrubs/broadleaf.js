import {
  rng,
  clamp,
  sat,
  mix,
  ss,
  TAU,
  GOLD,
  noise3,
  fbm3,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp3,
  perp,
  ortho,
  jit,
  cone,
  bez,
  along,
  plen,
} from './util.js';
import { MAT } from './mats.js';
import { deadTwig } from './juniper.js';

const UP = [0, 1, 0];

export function heather(S, spec) {
  const seed = spec.seed || 5,
    R = rng(seed),
    g = spec.ground || (() => 0);
  const mat = MAT[spec.mat || 'heather'],
    bloom = spec.bloom ?? 0.35,
    dens = spec.dens ?? 1;
  for (const [cx, cz, rx, rz, h] of spec.patches) {
    const n = Math.round((((rx * rz * Math.PI * 900) / 1) * dens) / 6);
    for (let i = 0; i < n; i++) {
      const a = R() * TAU,
        q = Math.sqrt(R());
      const x = cx + Math.cos(a) * rx * q,
        z = cz + Math.sin(a) * rz * q;
      const edge = 1 - q + 0.35 * noise3(x * 4, 1, z * 4, seed);
      if (edge < 0.1) continue;
      const hh = h * Math.pow(sat(edge * 1.6), 0.6) * (0.75 + 0.5 * (0.5 + 0.5 * noise3(x * 5, 3, z * 5, seed)));
      if (hh < 0.04) continue;
      const y = g(x, z),
        out = norm([Math.cos(a) * q, 1, Math.sin(a) * q]);
      S.phase = R();
      S.flex = 0.3;
      const fl = noise3(x * 3, 7, z * 3, seed + 1) * 0.5 + 0.5;
      const dead = noise3(x * 2.5, 9, z * 2.5, seed + 2) > 0.55;
      for (let k = 0; k < 6; k++) {
        const d = jit(R, out, 0.35),
          b = [x + R.g() * 0.04, y + hh * R.r(0.2, 0.75), z + R.g() * 0.04];
        const isB = !dead && k > 2 && R() < bloom * fl * 1.8;
        if (dead) {
          if (k < 3) S.seg(b, mad(b, d, 0.1), 0.003, 0.0015, MAT.twig, 0.3);
          continue;
        }
        S.el(
          b,
          d,
          R.r(0.06, 0.11),
          out,
          0.011,
          isB ? MAT.heatherBloom : mat,
          0.45 + R.g() * 0.15 + (k / 6) * 0.2,
          0.5 + R.g() * 0.15,
          (R(), sat(0.25 + fl * 0.5)),
        );
      }
    }
  }
}

export function tufts(S, spec) {
  const R = rng(spec.seed || 9),
    g = spec.ground || (() => 0);
  const [cx, cz, r0, r1, rz = 1] = spec.ring;
  for (let i = 0; i < (spec.n ?? 40); i++) {
    const a = R() * TAU,
      r = mix(r0, r1, Math.sqrt(R()));
    const x = cx + Math.cos(a) * r,
      z = cz + Math.sin(a) * r * rz;
    if (spec.skip && spec.skip(x, z)) continue;
    const y = g(x, z) - 0.03,
      h = (spec.h ?? 0.45) * R.r(0.6, 1.3);
    const dry = R() < (spec.dry ?? 0.6);
    S.phase = R();
    S.flex = 1;
    const lean0 = R() * TAU;
    for (let k = 0; k < (spec.per ?? 22); k++) {
      const b = a + R.g() * 2 + (k % 2 ? lean0 : 0),
        tilt = R.r(0.05, 0.6);
      const d = [Math.cos(b) * Math.sin(tilt), Math.cos(tilt), Math.sin(b) * Math.sin(tilt)];
      const m = (dry ? R() < 0.8 : R() < 0.2) ? MAT.straw : MAT.grass;
      S.el(
        [x + R.g() * 0.05, y, z + R.g() * 0.05],
        d,
        h * R.r(0.5, 1.15),
        [Math.cos(b), 0, Math.sin(b)],
        R.r(0.004, 0.007),
        m,
        0.5 + R.g() * 0.2,
        0.5 + R.g() * 0.2,
        R.r(0.2, 0.9),
      );
    }
  }
}

export function thicket(S, spec) {
  const seed = spec.seed || 7,
    R = rng(seed),
    g = spec.ground || (() => 0);
  const [rx, rz] = spec.root || [0, 0];
  const H = spec.h ?? 1,
    W = spec.rx ?? 1,
    Wz = spec.rz ?? W * 0.7,
    lean = spec.lean || [0, 0];
  const mat = MAT[spec.mat || 'sloe'],
    ll0 = spec.leaf ?? 0.05,
    asp = spec.asp ?? 0.6,
    dens = spec.dens ?? 1;
  const arch = spec.arch ?? 0.3,
    bare = spec.bare ?? 0.12,
    wood = MAT[spec.wood || 'twig'];
  const twigR = spec.twigR ?? 0.0035;
  const comp = spec.compound || 0,
    aged = MAT[spec.agedMat || 'dryleaf'];
  const compound = (a, d, up, tone, hue, m, sz) => {
    const nn0 = ortho(norm([up[0] + R.g() * 0.3, up[1] + R.g() * 0.2, up[2] + R.g() * 0.3]), d),
      side = cross(d, nn0);
    const ll = ll0 * sz * R.r(0.8, 1.2),
      c = mad(a, d, ll * 0.45);
    S.seg(a, c, twigR * 0.5, twigR * 0.4, wood, 0.6);
    const tn = tone + R.g() * 0.05,
      hu = hue + R.g() * 0.04,
      five = comp > 3 && R() < 0.6;
    const one = (an, k) => {
      const ld = norm([
        d[0] * Math.cos(an) + side[0] * Math.sin(an),
        d[1] * Math.cos(an) + side[1] * Math.sin(an) - 0.12 - R() * 0.12,
        d[2] * Math.cos(an) + side[2] * Math.sin(an),
      ]);
      const nn = ortho(jit(R, nn0, 0.18), ld),
        l = ll * k;
      S.el(c, ld, l, nn, (l * asp) / 2, m, tn + R.g() * 0.02, hu, R.r(0.4, 1));
    };
    one(0, 1.1);
    one(1.0, 0.9);
    one(-1.0, 0.9);
    if (five) {
      one(1.9, 0.7);
      one(-1.9, 0.7);
    }
  };
  const sprayL = (a, d, L, out, tone, hue, fl, k = 1) => {
    const e = mad(a, d, L);
    e[1] -= L * arch * 0.4;
    const gy = g(e[0], e[2]) + 0.08;
    if (e[1] < gy) e[1] = gy;
    S.flex = fl;
    S.seg(a, e, twigR, twigR * 0.5, wood, R());
    const up = norm(add(mul(out, 0.6), [0, 1, 0]));
    if (comp) {
      const n = Math.max(2, Math.round((L / (ll0 * 0.75)) * dens * k));
      const old = noise3(e[0] * 3, e[1] * 3, e[2] * 3, seed + 5) > 1 - (spec.aged ?? 0.5) * 1.6;
      const m = R() < (spec.dry ?? 0.02) ? MAT.dryleaf : old && R() < 0.7 ? aged : mat;
      const side = ortho(cross(d, up), d);
      for (let i = 0; i < n; i++) {
        const t = 0.2 + 0.8 * ((i + R() * 0.8) / n),
          sg = i % 2 ? 1 : -1;
        const ld = norm([
          d[0] * 0.8 + side[0] * sg * 0.8 + out[0] * 0.3 + R.g() * 0.25,
          d[1] * 0.5 + side[1] * sg * 0.8 - 0.15 + R.g() * 0.2,
          d[2] * 0.8 + side[2] * sg * 0.8 + out[2] * 0.3 + R.g() * 0.25,
        ]);
        compound(lerp3(a, e, t), ld, up, tone + (t - 0.5) * 0.25, hue, m, t > 0.8 ? 0.8 : 1.05);
      }
      return;
    }
    const n = Math.max(3, Math.round((L / (ll0 * 0.3)) * dens * k));
    const dry = R() < (spec.dry ?? 0.02);
    for (let i = 0; i < n; i++) {
      const t = 0.15 + 0.85 * ((i + R()) / n);
      const ld = norm(add(cone(d, R.r(0.55, 1.2), i * GOLD + R()), [out[0] * 0.35, -0.1, out[2] * 0.35]));
      const nn = ortho(norm([up[0] + R.g() * 0.5, up[1] + R.g() * 0.3, up[2] + R.g() * 0.5]), ld);
      const ll = ll0 * R.r(0.75, 1.2) * (t > 0.85 ? 0.8 : 1);
      S.el(
        lerp3(a, e, t),
        ld,
        ll,
        nn,
        (ll * asp) / 2,
        dry || R() < 0.015 ? MAT.dryleaf : mat,
        tone + (t - 0.5) * 0.2 + R.g() * 0.04,
        hue + R.g() * 0.03,
        R(),
      );
    }
  };
  const curve = (a, c, e, n = 5, wob = 0.03) => {
    const P = [];
    for (let i = 0; i <= n; i++) {
      const q = bez(a, c, e, i / n);
      if (i && i < n) {
        q[0] += R.g() * wob;
        q[1] += R.g() * wob * 0.5;
        q[2] += R.g() * wob;
      }
      P.push(q);
    }
    return P;
  };
  const lobes = [],
    nc = spec.crowns ?? 4;
  for (let i = 0; i < nc; i++) {
    const f = nc === 1 ? 0 : (i / (nc - 1)) * 2 - 1;
    lobes.push({
      x: rx + f * W * 0.62 + R.g() * 0.08,
      z: rz + R.g() * Wz * 0.3,
      w: W * (1.5 / nc + 0.2),
      v: R.r(0.72, 1.0) * (1 - 0.18 * Math.abs(f - (spec.peak ?? -0.3))),
      tone: (spec.tone ?? 0.5) + R.g() * 0.16,
      hue: (spec.hue ?? 0.5) + R.g() * 0.2,
      dead: R() < bare,
    });
  }
  if (spec.lobes) {
    lobes.length = 0;
    for (const [dx, dz, w, v, k = 1] of spec.lobes) {
      const L = {
        x: rx + dx,
        z: rz + dz,
        w,
        v,
        tone: (spec.tone ?? 0.5) + R.g() * 0.16,
        hue: (spec.hue ?? 0.5) + R.g() * 0.2,
        dead: false,
      };
      for (let i = 0; i < k; i++) lobes.push(L);
    }
  }
  const ns = spec.stems ?? 28,
    nl = spec.leaders ?? 3,
    loose = spec.loose ?? 0;
  for (const [x0, x1, y1, z1, ap] of spec.strays || []) {
    const b = [rx + x0, g(rx + x0, rz) - 0.05, rz],
      e = [rx + x1, g(rx + x1, rz + z1) + y1, rz + z1];
    const P = curve(b, [mix(b[0], e[0], 0.45), b[1] + ap * 1.3, mix(b[2], e[2], 0.45)], e, 8, 0.03);
    S.phase = R();
    S.path(P, 0.008, 0.003, MAT.bark, wood, 0.5, 0.01, 0, 1);
    const out = norm([x1 - x0, 0.6, z1 - 0.3]);
    for (let k = 0; k < 13; k++) {
      const t = 0.4 + 0.6 * ((k + R()) / 13);
      if (R() < 0.2) continue;
      const tg = norm(sub(along(P, t + 0.05), along(P, t - 0.05)));
      sprayL(
        along(P, t),
        norm(add(cone(tg, 0.9, k * GOLD), [0, 0.4, 0])),
        R.r(0.12, 0.22),
        out,
        (spec.tone ?? 0.5) + 0.1,
        spec.hue ?? 0.5,
        t,
        1,
      );
    }
  }
  for (let i = 0; i < ns + nl; i++) {
    const C = lobes[i % lobes.length],
      lead = i >= ns;
    const a = i * GOLD + R(),
      f = lead ? R.r(0.1, 0.5) : Math.sqrt(R.r(0.05, 1));
    const ex = C.x + Math.cos(a) * C.w * f + lean[0] * (0.4 + f),
      ez = C.z + Math.sin(a) * Wz * f + lean[1] * (0.4 + f);
    const b = [mix(C.x, ex, 0.55) + R.g() * 0.08, 0, mix(C.z, ez, 0.55) + R.g() * 0.08];
    b[1] = g(b[0], b[2]) - 0.08;
    const q = Math.hypot((ex - rx) / W, (ez - rz) / Wz);
    const hh =
      H *
      (lead
        ? R.r(1.0, 1.1)
        : C.v *
          R.r(0.8 - 0.3 * loose, 1.05 + 0.1 * loose) *
          (1 - 0.3 * f * f) *
          (1 - 0.25 * (1 - loose) * ss(0.6, 1.2, q)));
    const e = [ex, g(ex, ez) + hh * (1 - arch * 0.3 * f), ez];
    const c = [mix(b[0], e[0], 0.3), b[1] + hh * (0.8 + arch * 0.5), mix(b[2], e[2], 0.3)];
    const P = curve(b, c, e, 6, 0.03);
    S.phase = R();
    const dead = !lead && (R() < bare || (C.dead && R() < 0.6));
    const r0 = (spec.stem ?? 0.011) * R.r(0.7, 1.3);
    S.path(P, r0, 0.003, dead ? MAT.deadwood : MAT.bark, dead ? MAT.deadtwig : wood, R.r(0.2, 0.8), 0.008, 0, 0.9);
    const out = norm([(ex - C.x) / C.w + ((ex - rx) / W) * 0.5 + 1e-3, 0.7, (ez - C.z) / Wz]);
    const L = plen(P),
      nb = Math.max(3, Math.round(L / (spec.step ?? 0.11)));
    const tone = C.tone + R.g() * 0.03,
      hole = R() < (spec.gaps ?? 0.08);
    for (let k = 0; k < nb; k++) {
      const t = (lead ? 0.6 : 0.3) + (lead ? 0.4 : 0.7) * ((k + R()) / nb);
      const p = along(P, t),
        tg = norm(sub(along(P, t + 0.08), along(P, t - 0.08)));
      const d = norm(
        add(cone(tg, R.r(0.6, 1.2), k * GOLD + R()), [out[0] * 0.5 + lean[0], 0.35, out[2] * 0.5 + lean[1]]),
      );
      const bl = (spec.sl ?? 0.26) * R.r(0.7 - 0.2 * loose, 1.3 + 0.4 * loose) * (1.15 - 0.4 * t) * (lead ? 0.6 : 1);
      const fl = 0.3 + 0.7 * t;
      S.flex = fl;
      if (dead || hole || R() < bare * 0.5) {
        if (R() < 0.7)
          deadTwig(S, R, p, d, bl * 1.1, twigR * 1.3, 1, dead ? MAT.deadtwig : wood, dead ? MAT.deadwood : MAT.bark);
        continue;
      }
      const tn = tone + (t - 0.6) * 0.4 - (1 - f) * 0.1;
      sprayL(p, d, bl, out, tn, C.hue, fl);
      if (bl > 0.18)
        for (let m = 0; m < 2; m++)
          sprayL(
            mad(p, d, bl * R.r(0.3, 0.6)),
            norm(add(cone(d, 0.9, R() * TAU), [0, 0.3, 0])),
            bl * 0.65,
            out,
            tn,
            C.hue,
            fl,
          );
    }
    if (!dead) sprayL(along(P, 0.92), norm(sub(e, along(P, 0.85))), 0.14, out, tone + 0.15, C.hue, 1);
  }
}
