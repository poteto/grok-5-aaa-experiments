import {
  MeshB,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  norm,
  len,
  mix,
  mix3,
  clamp,
  sstep,
  perp,
  rotAxis,
  frames,
  chainSkin,
  branch,
  TAU,
  UP,
  dist,
} from './util.js';

export function buildCrinoid(kit, rng, o) {
  const nArms = o.arms || rng.pick([10, 20, 20, 20, 30, 40]);
  const L = o.armLength || rng.range(0.1, 0.16);
  const M = o.mats;
  const c0 = o.pos || [0, 0, 0];
  const up = o.up || UP;
  const near = new MeshB(),
    mid = new MeshB(),
    far = new MeshB();
  const own = o.parent === undefined || o.parent < 0;
  if (own) kit.beginGroup();
  const rootIds = kit.chain(own ? -1 : o.parent, [mad(c0, up, -0.004), mad(c0, up, 0.006)], {
    keepBase: !own,
    perPoint: () => ({ cls: 'crinoidArm', gain: 0, radius: 0.006, s: 0, ds: 0 }),
  }).ids;
  const root = rootIds[1];
  const rootSkin = { node: root };
  const x0 = perp(up),
    z0 = cross(x0, up);
  const bodyR = L * 0.09;
  near.blob(mad(c0, up, bodyR * 0.3), [mul(x0, bodyR), mul(up, bodyR * 0.6), mul(z0, bodyR)], rootSkin, {
    nu: 8,
    nv: 5,
    attr: () => ({ along: 0.1, ao: 0.7, var: 0.5, radMM: 4, mat: M.arm }),
  });
  mid.blob(mad(c0, up, bodyR * 0.3), [mul(x0, bodyR), mul(up, bodyR * 0.6), mul(z0, bodyR)], rootSkin, {
    nu: 5,
    nv: 3,
    attr: () => ({ along: 0.1, ao: 0.7, var: 0.5, radMM: 4, mat: M.arm }),
  });
  const nC = rng.int(10, 16);
  for (let k = 0; k < nC; k++) {
    const a = (k / nC) * TAU + rng.range(-0.2, 0.2);
    const rad = add(mul(x0, Math.cos(a)), mul(z0, Math.sin(a)));
    const pts = [];
    const cl = L * rng.range(0.05, 0.08);
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      pts.push(
        add(
          c0,
          add(
            mul(rad, bodyR * 0.6 + cl * Math.sin(f * 2.4) * 0.6),
            mul(up, -cl * (1 - Math.cos(f * 2.4)) * 0.45 + bodyR * 0.1),
          ),
        ),
      );
    }
    near.tube(
      pts,
      (i, f) => L * 0.007 * (1 - f * 0.6) * (1 + 0.25 * (i % 2)),
      () => rootSkin,
      { sides: 3, attr: (i, f) => ({ along: f * 0.5, ao: 0.6, var: 0.3, radMM: 0.8, mat: M.arm }) },
    );
  }
  const bowl = o.bowl ?? rng.range(0.3, 0.6);
  const armDelay = o.delay || 0;
  const layered = nArms > 20;
  for (let k = 0; k < nArms; k++) {
    const layer = layered ? k % 2 : 0;
    const a = (k / nArms) * TAU + rng.range(-0.08, 0.08);
    const rad = add(mul(x0, Math.cos(a)), mul(z0, Math.sin(a)));
    const side = cross(up, rad);
    const al = L * rng.range(0.85, 1.1);
    const elev0 = bowl * (layer ? 0.55 : 0.85) * rng.range(0.85, 1.15);
    const curl = (rng.next() < 0.25 ? rng.range(0.7, 1.1) : rng.range(0.0, 0.45)) * (o.curl ?? 1);
    const n = 10;
    const pts = [add(c0, add(mul(rad, bodyR * 0.7), mul(up, bodyR * 0.4)))];
    let e = elev0;
    const twist = rng.range(-0.3, 0.3);
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      e = elev0 + (1.2 - elev0) * 0.7 * Math.pow(f, 0.8) + curl * f * f * f * 1.6;
      const d = add(add(mul(rad, Math.cos(e)), mul(up, Math.sin(e))), mul(side, twist * f * 0.4));
      pts.push(mad(pts[i - 1], norm(d), al / n));
    }
    const delay = armDelay + rng.range(0, 0.5);
    const autoFreq = rng.int(2, 4),
      autoPh = rng.next() * TAU;
    const pulseFreq = rng.int(2, 3),
      pulsePh = rng.next() * TAU;
    const curlAmp = rng.range(0.04, 0.09);
    const armGain = (o.gain ?? 0.8) * rng.range(0.85, 1.15);
    const ch = branch(kit, root, pts, {
      side,
      perPoint: (i, f) => ({
        cls: 'crinoidArm',
        gain: armGain,
        delay,
        radius: L * 0.012 * (1 - f * 0.6),
        autoAxis: side,
        autoAmp: 0.03 * f,
        autoFreq,
        autoPhase: autoPh + f * 2,
        pulseAmp: i > n * 0.4 ? curlAmp * f : 0,
        pulseFreq,
        pulsePhase: pulsePh,
      }),
    });
    const skin = chainSkin(ch.ids, pts);
    const F = frames(pts, side);
    const vr = rng.next();
    const armAttr = (i, f) => ({ along: f, ao: mix(0.45, 1, sstep(0, 0.5, f)), var: vr, radMM: 1.2, mat: M.arm });
    near.tube(
      pts,
      (i, f) => L * 0.014 * (1 - f * 0.65),
      (i, f) => skin(f),
      { sides: 4, frames: F, attr: armAttr, capEnd: true },
    );
    mid.tube(
      pts.filter((_, i) => i % 2 === 0 || i === n),
      (i, f) => L * 0.012 * (1 - f * 0.65),
      (i, f) => skin(f),
      { sides: 3, attr: armAttr, capEnd: true },
    );
    const pinSpacing = o.pinSpacing || 0.0017;
    const nPin = Math.floor(al / pinSpacing);
    const pinL = L * rng.range(0.15, 0.19);
    for (let j = 3; j < nPin; j++) {
      const f = j / nPin;
      const x = f * n,
        i = Math.min(Math.floor(x), n - 1),
        u = x - i;
      const p = mix3(pts[i], pts[i + 1], u);
      const fr = F[i];
      const sgn = j % 2 ? 1 : -1;
      const pl = pinL * Math.sin(Math.PI * clamp(f * 0.85 + 0.15, 0, 1)) ** 0.6 * (0.9 + (0.2 * ((j * 7) % 3)) / 3);
      const pd = norm(add(add(mul(fr.x, sgn * 0.8), mul(fr.t, 0.6)), mul(fr.z, 0.4)));
      const sk = skin(f);
      const w = pinSpacing * 0.75;
      if (!o.noNear) pinnule(near, p, pd, fr.t, pl, w, sk, f, vr, M.pin, j);
      if (j % 3 === 0) pinnule(mid, p, pd, fr.t, pl * 1.05, w * 2.6, sk, f, vr, M.pin, j);
    }
    ribbon(mid, pts, F, skin, pinL * 0.7, vr, M.pin);
    ribbon(far, pts, F, skin, pinL, vr, M.pin);
  }
  if (own) kit.endGroup();
  if (!o.noNear) near.emit(kit, M.arm, { lodMask: 1, shadow: false });
  mid.emit(kit, M.arm, { lodMask: 2, shadow: false });
  far.emit(kit, M.arm, { lodMask: 4, shadow: false });
  return { arms: nArms, nearTris: near.idx.length / 3 };
}

function pinnule(mb, p, d, t, L, w, sk, f, vr, mat, j) {
  const s = norm(cross(d, t));
  const wd = norm(cross(s, d));
  const p1 = mad(mad(p, d, L * 0.55), s, L * 0.06);
  const p2 = mad(mad(p, d, L), s, L * 0.2);
  const at = (k) => ({ along: f, ao: mix(0.75, 1, k), var: vr, radMM: 0.4, mat, uv: [k, f] });
  const v0 = mb.v(mad(p, wd, -w), s, sk, at(0));
  const v1 = mb.v(mad(p, wd, w), s, sk, at(0));
  const v2 = mb.v(mad(p1, wd, w * 0.8), s, sk, at(0.5));
  const v3 = mb.v(mad(p1, wd, -w * 0.8), s, sk, at(0.5));
  const v4 = mb.v(p2, s, sk, at(1));
  mb.quad(v0, v1, v2, v3);
  mb.tri(v3, v2, v4);
  const v5 = mb.v(mad(p, s, -w * 0.6), wd, sk, at(0));
  const v6 = mb.v(mad(p, s, w * 0.6), wd, sk, at(0));
  const v7 = mb.v(p2, wd, sk, at(1));
  mb.tri(v5, v6, v7);
  void j;
}

function ribbon(mb, pts, F, skin, pinL, vr, mat) {
  let prev = null;
  const n = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const w = pinL * Math.sin(Math.PI * clamp(f * 0.9 + 0.12, 0, 1)) ** 0.7;
    const fr = F[i];
    const sk = skin(f);
    const at = { along: f, ao: mix(0.6, 1, f), var: vr, radMM: 0.6, mat, uv: [0.5, f] };
    const l = mb.v(add(pts[i], add(mul(fr.x, -w), mul(fr.z, w * 0.35))), fr.z, sk, at);
    const c = mb.v(pts[i], fr.z, sk, at);
    const r = mb.v(add(pts[i], add(mul(fr.x, w), mul(fr.z, w * 0.35))), fr.z, sk, at);
    if (prev) {
      mb.quad(prev[0], prev[1], c, l);
      mb.quad(prev[1], prev[2], r, c);
    }
    prev = [l, c, r];
  }
}
