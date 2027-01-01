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
  tilt,
  frames,
  chainSkin,
  TAU,
  UP,
} from './util.js';
import { holdfast } from './ground.js';

export function planWhips(rng, o) {
  const n = o.count || rng.int(3, 6);
  const up = o.up || UP,
    nrm = o.n || UP;
  const spreadR = o.spreadR || 0.14;
  const x0 = perp(nrm),
    z0 = cross(nrm, x0);
  const lean0 = rotAxis(o.surge || x0, up, rng.range(-0.8, 0.8) + (rng.next() < 0.5 ? Math.PI : 0));
  const out = [];
  for (let w = 0; w < n * 2 && out.length < n; w++) {
    const k = out.length;
    const a = rng.next() * TAU,
      r = k === 0 ? rng.range(0, 0.3) * spreadR : spreadR * (0.3 + 0.7 * Math.sqrt(rng.next()));
    const rad = add(mul(x0, Math.cos(a)), mul(z0, Math.sin(a)));
    let c = mul(rad, r);
    if (out.some((b) => len(sub(b.c, c)) < 0.035)) continue;
    let bn = nrm;
    if (o.G) {
      c = o.G.project(c, nrm, 0.25);
      if (Math.abs(o.G.sdf(c)) > 0.02) continue;
      bn = norm(mix3(nrm, o.G.grad(c), 0.6));
    }
    const age = o.even
      ? rng.range(o.even, 1)
      : k === 0
        ? 1
        : k === 1 && n > 4
          ? rng.range(0.8, 0.95)
          : 0.4 + 0.5 * rng.next();
    const L = o.length * age * rng.range(0.95, 1.1);
    const form = rng.next();
    const hook = form < (o.coilP ?? 0.15) && age > 0.6;
    const sCurve = !hook && form < 0.5;
    let d = norm(add(mix3(bn, UP, 0.7), mul(rad, 0.08 + (o.splay ?? 0.3) * (r / spreadR))));
    d = tilt(d, rng.range(0, 0.15), rng.next() * TAU);
    const lean = norm(add(rotAxis(lean0, up, rng.range(-0.9, 0.9)), mul(rad, 0.35)));
    let ax = cross(d, lean);
    ax = len(ax) < 1e-3 ? perp(d) : norm(ax);
    const arch = (0.6 + 0.7 * age) * rng.range(0.75, 1.2) * (o.archK ?? 1);
    const wobA = rng.range(0.25, 0.55),
      wobF = rng.range(0.8, 1.6),
      wobP = rng.next() * TAU,
      spin = rng.range(-1.5, 1.5);
    const nS = clamp(Math.round(L / 0.06), 10, 26);
    const seg = L / nS;
    const pts = [mad(c, bn, -0.03), c];
    let p = c,
      ok = true;
    for (let i = 1; i <= nS; i++) {
      const f = i / nS;
      let kap = arch * (0.35 + 1.5 * f * f);
      if (sCurve) kap = (o.archK ?? 1) * arch * 1.5 * Math.sin(f * Math.PI * 1.7 - 0.4);
      if (hook) kap += 7 * sstep(0.7, 1, f);
      ax = rotAxis(ax, d, spin / nS);
      ax = norm(mad(ax, d, -dot(ax, d)));
      const ax2 = cross(d, ax);
      d = rotAxis(d, ax, kap / nS);
      d = rotAxis(d, ax2, (wobA * 4 * Math.sin(f * wobF * TAU + wobP)) / nS);
      const rise = (o.tropK ?? 0.6) * (1 - f) * (1 - dot(d, up) * 0.6);
      d = norm(mad(d, up, (rise - (sCurve ? 0 : 0.3 * age * f * f)) / nS));
      if (dot(d, up) < 0 && !hook) d = norm(mad(d, up, 0.1));
      let q = mad(p, d, seg);
      if (o.free && i > 2 && o.free(q) < 0.1) {
        d = norm(mad(d, o.grad(q), 0.3));
        q = mad(p, d, seg);
        if (o.free(q) < 0.01) {
          if (f > 0.6) break;
          ok = false;
          break;
        }
      }
      p = q;
      pts.push(p);
    }
    if (!ok) continue;
    const r0 = (o.radius || 0.0062) * rng.range(0.85, 1.15) * (0.55 + 0.5 * Math.min(L, 1.8));
    out.push({ pts, c, n: bn, r0, L, age, seed: rng.next() });
  }
  return out;
}

export function buildWhips(kit, rng, o) {
  const plan = o.plan || planWhips(rng, o);
  const mb = new MeshB(),
    hf = new MeshB();
  for (const W of plan) {
    const { pts, r0 } = W;
    const N = pts.length - 1;
    const acc = [0];
    for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + len(sub(pts[i], pts[i - 1])));
    const total = acc[N];
    const F = (i) => clamp((acc[i] - acc[1]) / (total - acc[1]), 0, 1);
    const gain = (o.gain ?? 0.9) * rng.range(0.85, 1.1) * mix(0.55, 1, sstep(0.4, 1.4, W.L));
    const delay = (o.delay || 0) + rng.range(0, 0.6);
    const chord = norm(sub(pts[N], pts[1]));
    let cax = o.surge ? mad(o.surge, chord, -dot(o.surge, chord)) : perp(chord);
    cax = len(cax) < 0.1 ? perp(chord) : norm(cax);
    const autoF = rng.int(4, 7),
      autoP = rng.next() * TAU,
      autoA = rng.range(0.15, 0.3);
    const radAt = (f) => r0 * mix(1.25, o.tipK ?? 0.38, Math.pow(f, 0.85)) * (1 + 0.3 * Math.exp(-f * 25));
    kit.beginGroup();
    const ch = kit.chain(-1, pts, {
      perPoint: (i) => {
        const f = F(i),
          ds = i <= 1 ? 0 : f - F(i - 1);
        return {
          cls: 'seaWhip',
          gain,
          delay,
          s: f,
          ds,
          radius: radAt(f),
          autoAxis: cax,
          autoAmp: autoA * ds * (0.4 + 1.2 * f),
          autoFreq: autoF,
          autoPhase: autoP - f * 2.6,
        };
      },
    });
    kit.endGroup();
    const skin = chainSkin(ch.ids, pts);
    const sub2 = o.lite ? 1 : 2;
    const q = [],
      fr = [];
    for (let i = 0; i < N; i++)
      for (let k = 0; k < sub2; k++) {
        const t = k / sub2;
        q.push(mix3(pts[i], pts[i + 1], t));
        fr.push((acc[i] + (acc[i + 1] - acc[i]) * t) / total);
      }
    q.push(pts[N]);
    fr.push(1);
    const ph = W.seed * 40,
      vr = rng.range(0.25, 0.75);
    const fOf = (k) => clamp((fr[k] * total - acc[1]) / (total - acc[1]), 0, 1);
    const bump = (m) =>
      0.5 * Math.sin(m * 23 + ph) + 0.3 * Math.sin(m * 41 + ph * 1.7) + 0.4 * Math.sin(m * 7 + ph * 0.6);
    mb.tube(
      q,
      (k) => radAt(fOf(k)) * (1 + 0.1 * bump(fr[k] * total)) * (k === q.length - 1 ? 0.6 : 1),
      (k) => skin(fr[k]),
      {
        sides: o.lite ? 4 : 6,
        frames: frames(q),
        capEnd: true,
        capLen: 1.5,
        attr: (k) => {
          const f = fOf(k),
            m = fr[k] * total;
          return {
            along: clamp(f + 0.06 * Math.sin(m * 5 + ph), 0, 1),
            ao: mix(0.45, 1, sstep(0, 0.2, m - acc[1])),
            var: clamp(vr + 0.3 * bump(m * 0.5), 0, 1),
            mat: o.mat,
            v: f,
          };
        },
      },
    );
    if (o.G)
      holdfast(hf, o.G, {
        c: W.c,
        n: W.n,
        up: norm(sub(pts[2], pts[1])),
        r: r0 * 1.4,
        spread: 2.0,
        h: r0 * 8,
        node: ch.ids[0],
        mat: o.mat,
        along: 0,
        ao: 0.45,
        radMM: r0 * 1500,
        sides: o.lite ? 6 : 8,
        lite: !!o.lite,
        seed: W.seed,
      });
  }
  mb.emit(kit, o.mat, { lodMask: 7, shadow: false });
  hf.emit(kit, o.mat, { lodMask: 7, shadow: false });
  return plan.length;
}
