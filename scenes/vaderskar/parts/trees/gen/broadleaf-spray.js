import {
  clamp,
  sat,
  mix,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  rot,
  cone,
  ortho,
  lerp3,
  ModuleBuilder,
} from './util.js';
import { twigPath, finishModule, TAU, GOLD } from './broadleaf-leaf.js';

export function bunch(mb, R, c, base, dir, up, o, r) {
  const br = o.br || 0.14,
    ns = o.shoots || 5,
    el = o.elong ?? 1.15,
    sq = o.squash ?? 1;
  const want = o.leaves,
    per = o.perNode || 1;
  const toneB = (o.tone || 0) + R.g() * 0.05;
  const shape = (v) => {
    let q = mad(v, dir, dot(v, dir) * (el - 1));
    return mad(q, up, dot(q, up) * (sq - 1));
  };
  const shoots = [];
  let az = R() * TAU;
  for (let s = 0; s < ns; s++) {
    az += GOLD;
    const d = s === 0 ? dir : cone(dir, (o.fan ?? 1.0) * R.r(0.55, 1.3), az + R.r(-0.3, 0.3));
    const tip = add(c, mul(shape(d), br * R.r(0.8, 1.0)));
    const st = s === 0 ? base : lerp3(base, c, R.r(0.1, 0.8));
    const mid = mad(lerp3(st, tip, 0.5), o.flow || [0, 0, 0], -br * (o.arc ?? 1));
    const rr = Math.max(0.0011, r * 0.7);
    mb.twig(st, mid, rr, rr * 0.75);
    mb.twig(mid, tip, rr * 0.75, 0.0008);
    shoots.push({ st, mid, tip, d: norm(sub(tip, st)) });
  }
  let used = 0,
    k = 0;
  const nodes = Math.ceil(want / per),
    a0 = R() * TAU;
  while (used < want && k < want * 2 + 10) {
    const sh = shoots[k % ns],
      idx = Math.floor(k / ns),
      cnt = Math.ceil(nodes / ns);
    const t = mix(o.inner ?? 0.2, 1, ((idx % cnt) + R.r(0.2, 1)) / cnt);
    const p = t < 0.5 ? lerp3(sh.st, sh.mid, t * 2) : lerp3(sh.mid, sh.tip, t * 2 - 1);
    const radial = cone(sh.d, 1.25, a0 + k * (o.phyllo || GOLD) + R.r(-0.3, 0.3));
    let out = sub(mad(p, radial, br * 0.5), c);
    out = len(out) < 1e-3 ? radial : norm(out);
    const off = len(sub(p, c)) / br;
    let rad = radial;
    const dd = dot(rad, out);
    if (off > 0.6 && dd > 0.3) rad = norm(mad(rad, out, -(dd - 0.3) * (o.tuck ?? 0.9)));
    used += o.leaf({ mb, R, p, d: sh.d, radial: rad, out, up, t, tone: toneB, k });
    k++;
  }
}

export function shootSpray(R, shapes, name, o) {
  let best = null,
    bq = -1;
  for (let i = 0; i < (o.tries || 2); i++) {
    const m = oneShoot(R, shapes, name, o);
    if (m.fill3 > bq) {
      bq = m.fill3;
      best = m;
    }
  }
  return best;
}
function oneShoot(R, shapes, name, o) {
  const mb = new ModuleBuilder(name),
    up = norm(o.up || [0, 0.4, 1]);
  const [rx, ry, rz] = o.ext3 || [0.27, 0.3, 0.2],
    y0 = o.y0 ?? 0.08,
    r0 = o.r0 || 0.005;
  const c = [0, y0 + ry, 0];
  const bend = o.bend || [0, 0, 0],
    Ltot = y0 + 2 * ry;
  const warp = (p) => {
    const s = p[1] / Ltot;
    return [p[0] + bend[0] * s * s, p[1], p[2] + bend[2] * s * s];
  };
  const ns = o.shoots || 7,
    fwd = o.fwd ?? 0.4,
    arc = o.arc || [0, 0, 0],
    lk = o.lobe ?? 0.5,
    flat = o.flat ?? 0.4;
  const lr = [rx * lk, ry * lk * (o.lobeEl ?? 1.1), rz * Math.min(1, lk * 1.25)];
  const spineL = y0 + ry * 1.5;
  const spineAt = (s) => [0, s * spineL, 0];
  const emit = (pts, ra, rb) => {
    for (let i = 1; i < pts.length; i++)
      mb.twig(
        warp(pts[i - 1]),
        warp(pts[i]),
        mix(ra, rb, (i - 1) / (pts.length - 1)),
        mix(ra, rb, i / (pts.length - 1)),
      );
  };
  emit([0, 0.33, 0.66, 1].map(spineAt), r0, r0 * 0.4);
  const lobes = [];
  let az = R() * TAU;
  for (let i = 0; i < ns; i++) {
    const f = (i + 0.5) / ns;
    az += (o.phyllo || GOLD) + R.r(-0.35, 0.35);
    let dx = Math.cos(az),
      dz = Math.sin(az);
    if (flat) {
      dx = (i % 2 ? 1 : -1) * mix(Math.abs(dx), 1, flat);
      dz *= 1 - flat * 0.6;
    }
    const dy = i === ns - 1 ? 1 : mix(-0.7, 0.6, f) + R.g() * 0.1;
    const h = Math.sqrt(Math.max(0, 1 - dy * dy)),
      dl = Math.hypot(dx, dz) || 1;
    const k = R.r(0.8, 1.05),
      sc = R.r(0.85, 1.15);
    const lc = [
      (dx / dl) * h * (rx - lr[0] * 0.8) * k,
      c[1] + dy * (ry - lr[1] * 0.8) * k,
      (dz / dl) * h * Math.max(0, rz - lr[2] * 0.8) * k,
    ];
    const sy = clamp(lc[1] - Math.hypot(lc[0], lc[2]) * (0.4 + fwd) - lr[1] * 0.6, y0 * 0.5, spineL);
    const st = [0, sy, 0],
      d = norm(add(sub(lc, st), [0, 0.02, 0]));
    const tip = [lc[0] + d[0] * lr[0] * 0.8, lc[1] + d[1] * lr[1] * 0.8, lc[2] + d[2] * lr[2] * 0.8];
    const mid = add(mad(lerp3(st, lc, 0.55), [0, 1, 0], 0.02), arc);
    emit([st, mid, lc, tip], r0 * 0.55, 0.0009);
    lobes.push({ c: lc, d, st, r: mul(lr, sc), tone: R.g() * (o.lobeTone ?? 0.06), w: sc * sc });
  }
  let W = 0;
  for (const l of lobes) W += l.w;
  const want = o.leaves,
    per = o.perNode || 1,
    nodes = Math.ceil(want / per);
  let used = 0,
    k = 0,
    acc = 0,
    given = 0;
  for (let li = 0; li < lobes.length; li++) {
    const l = lobes[li];
    acc += (nodes * l.w) / W;
    const n = li === lobes.length - 1 ? 1e9 : Math.round(acc) - given;
    given += n;
    const a0 = R() * TAU,
      nn = Math.min(n, Math.max(1, Math.round((nodes * l.w) / W)));
    for (let j = 0; j < n && used < want; j++) {
      const z = clamp(1 - 2 * (((j % nn) + R()) / nn), -1, 1),
        th = j * GOLD + a0 + R.r(-0.3, 0.3),
        h = Math.sqrt(1 - z * z);
      const dir = [h * Math.cos(th), z, h * Math.sin(th)],
        rr = 1 - (o.shell ?? 0.5) * R();
      const p = [l.c[0] + dir[0] * l.r[0] * rr, l.c[1] + dir[1] * l.r[1] * rr, l.c[2] + dir[2] * l.r[2] * rr];
      if (o.spurTwig && j % (o.spurEvery || 6) === 0)
        mb.twig(warp(mad(l.c, l.d, -0.03)), warp(lerp3(l.c, p, 0.8)), 0.0012, 0.0008);
      const g = [(p[0] - c[0]) / rx, (p[1] - c[1]) / ry, (p[2] - c[2]) / rz];
      const out = norm(add(mul(dir, 0.6), g));
      const radial = norm(mad(dir, R.dir(), 0.5));
      const t = sat(0.5 + 0.5 * dot(dir, l.d) * 0.6 + (li / ns - 0.5) * 0.4);
      used += o.leaf({
        mb,
        R,
        p: warp(p),
        d: l.d,
        radial,
        out,
        up,
        t,
        tone: (o.tone || 0) + l.tone + (rr - 0.8) * 0.25,
        k,
        c: warp(l.c),
      });
      k++;
    }
  }
  if (o.onShoot) lobes.forEach((l, i) => o.onShoot(mb, R, warp(l.c), l.d, up, warp(lerp3(l.st, l.c, 0.5)), i));
  return finishModule(mb, shapes, { role: o.role });
}

export function forkSpray(R, shapes, name, o) {
  const mb = new ModuleBuilder(name),
    up = norm(o.up || [0, 0.6, 0.8]),
    r0 = o.r0 || 0.0035;
  const C = o.bunches.map((b) => [
    b[0] * 0.95 + R.r(-0.02, 0.02),
    b[1] * (o.yk || 1) + R.r(-0.02, 0.02),
    b[2] + R.r(-0.02, 0.02),
    b[3] * (o.brk || 1),
  ]);
  const top = Math.max(...C.map((c) => c[1])) * 0.8;
  const spine = (s) => [0.02 * Math.sin(s * 3), s * top, 0];
  let prev = [0, 0, 0];
  for (let i = 1; i <= 4; i++) {
    const q = spine(i / 4);
    mb.twig(prev, q, r0 * (1 - 0.15 * (i - 1)), r0 * (1 - 0.15 * i));
    prev = q;
  }
  for (const [x, y, z, br] of C) {
    const c = [x, y, z],
      a = spine(clamp((y - Math.hypot(x, z) * 0.9 - br) / top, 0.1, 1));
    const dir = norm(add(sub(c, a), [0, 0.04, 0])),
      base = mad(c, dir, -br * 0.9);
    const mid = mad(lerp3(a, base, 0.5), [0, 1, 0], 0.03);
    mb.twig(a, mid, r0 * 0.6, r0 * 0.5);
    mb.twig(mid, base, r0 * 0.5, r0 * 0.42);
    bunch(mb, R, c, base, dir, up, { ...o, br, tone: (o.tone || 0) + R.g() * (o.lobeTone ?? 0.1) }, r0 * 0.42);
  }
  return finishModule(mb, shapes, { role: o.role });
}
