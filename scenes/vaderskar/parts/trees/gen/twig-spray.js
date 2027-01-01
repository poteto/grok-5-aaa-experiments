import { clamp, sat, mix, add, sub, mul, mad, cross, norm, cone, ortho, ModuleBuilder } from './util.js';
import { twigPath, jit, addLeaf, finishModule, inclined, TAU, GOLD } from './broadleaf-leaf.js';

export function twigSpray(R, shapes, name, o) {
  const mb = new ModuleBuilder(name),
    up = norm(o.up || [0, 0.7, 0.7]);
  const L0 = o.len || 0.6,
    r0 = o.r0 || 0.0035,
    droop = o.droop ?? 0.3,
    flat = o.flat ?? 0.3;
  const shoots = [];
  const grow = (p, d, L, r, lvl) => {
    const n = lvl ? 2 : 4,
      wob = R.dir();
    const path = twigPath(mb, p, d, L, n, r, r * 0.45, (t, dd) =>
      norm(add(mad(dd, up, ((-droop * (0.4 + t)) / n) * 2), mul(wob, 0.12))),
    );
    shoots.push({ path, L, lvl, tone: R.g() * (o.shootTone ?? 0.07) });
    return path;
  };
  const main = grow([0, 0, 0], jit(R, [0, 1, 0], 0.08), L0, r0, 0);
  const nk = o.kids || 7;
  let az = R() * TAU;
  for (let i = 0; i < nk; i++) {
    const t = mix(o.from ?? 0.15, 0.85, (i + R.r(0.1, 0.9)) / nk),
      A = main.at(t);
    az += GOLD + R.r(-0.3, 0.3);
    let d = cone(A.d, (o.angle ?? 0.8) * R.r(0.75, 1.25) * mix(1.1, 0.8, t), az);
    d = norm(mad(d, [0, 0, 1], -d[2] * flat));
    const L = (o.kidLen || 0.3) * mix(1.15, 0.6, t) * R.r(0.75, 1.2);
    const kid = grow(A.p, d, L, r0 * 0.6, 1);
    const ng = o.grand ?? 2;
    for (let j = 0; j < ng; j++) {
      const u = mix(0.25, 0.75, (j + R()) / ng),
        B = kid.at(u);
      const e = cone(B.d, (o.angle ?? 0.8) * R.r(0.7, 1.2), R() * TAU);
      grow(B.p, e, (o.grandLen || 0.14) * R.r(0.7, 1.3), r0 * 0.4, 2);
    }
  }
  const ctr = [0, L0 * 0.55, 0];
  for (const s of shoots) {
    const step = o.node || 0.03,
      n = Math.max(2, Math.round(s.L / step));
    let a = R() * TAU;
    for (let k = 0; k < n; k++) {
      const t = mix(s.lvl ? 0.1 : (o.leafFrom ?? 0.25), 1, (k + R()) / n),
        A = s.path.at(t);
      a += GOLD + R.r(-0.4, 0.4);
      const cnt = R() < (o.pair ?? 0.5) ? 2 : 1;
      for (let q = 0; q < cnt; q++) {
        const radial = cone(A.d, 1.1, a + q * 1.9);
        const out = norm(sub(mad(A.p, radial, 0.1), ctr));
        const hd = mad(mad(radial, A.d, 0.5), out, 0.3);
        const incl = clamp((((o.incl ?? 48) + R.g() * (o.inclSD ?? 20)) * Math.PI) / 180, 0.05, 1.5);
        const f = inclined(hd, up, incl, R() < (o.hangP ?? 0.6) ? -1 : 1, R.g() * 0.5);
        const nn = norm(mad(f.n, out, o.outK ?? 0.3));
        const L = (o.size || 0.064) * clamp(1 + R.g() * 0.15, 0.7, 1.25) * (t > 0.9 ? 0.85 : 1);
        const tone = 0.42 + t * 0.15 + s.lvl * 0.04 + R.g() * 0.1 + s.tone + (o.tone || 0);
        if (o.leaf) {
          o.leaf(mb, shapes, R, A.p, f.d, nn, L, tone);
          continue;
        }
        const r = R(),
          si = r < 0.05 ? 3 : r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
        addLeaf(mb, shapes, si, A.p, f.d, nn, L, tone, L * 0.25, false, R.r(0.92, 1.08));
      }
    }
  }
  return finishModule(mb, shapes, { role: o.role, loose: o.loose ?? 1 });
}

export function pinnate(mb, shapes, R, p, d, n, L, tone) {
  n = ortho(n, d);
  const side = cross(d, n),
    pairs = 5,
    ll = L * 0.33,
    arch = R.r(0.2, 0.45),
    rach = L - ll * 0.8,
    si = R.i(0, 2),
    fold = R.r(0.05, 0.35);
  const at = (t) => mad(mad(p, d, rach * t), n, -arch * rach * t * t * 0.6),
    tan = (t) => norm(mad(d, n, -arch * 1.2 * t));
  mb.twig(p, at(0.8), 0.0014, 0.0008);
  for (let i = 0; i < pairs; i++) {
    const f = i / (pairs - 1),
      t = mix(0.15, 0.93, f),
      b = at(t),
      tg = tan(t),
      nn = ortho(n, tg),
      ang = mix(1.3, 0.95, f) + R.g() * 0.08;
    const l = ll * (0.8 + 0.2 * Math.sin(Math.PI * (0.15 + f * 0.8)));
    for (const s of [-1, 1])
      mb.leaf(
        b,
        mul(
          norm(
            add(
              add(mul(tg, Math.cos(ang)), mul(side, s * Math.sin(ang))),
              mul(nn, fold * (1 - f * 0.5) - 0.12 + R.g() * 0.1),
            ),
          ),
          l,
        ),
        mad(nn, tg, R.g() * 0.3 - 0.15),
        l * shapes[si].aspect,
        si,
        sat(tone + R.g() * 0.05),
      );
  }
  mb.leaf(at(1), mul(tan(1), ll), n, ll * shapes[si].aspect, si, sat(tone));
}
