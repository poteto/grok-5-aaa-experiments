import { Kit, mix, ss, hash, vn, sn, rng, sweep } from './mesh.js';
import { finish } from './leaf.js';

export function twig(o) {
  const r = rng(o.seed),
    seed = o.seed,
    len = o.len,
    r0 = o.r,
    K = new Kit(4);
  const limbs = [];
  const grow = (p, dir, L, ra, rb, depth) => {
    const n = Math.max(6, Math.round(L / 0.004)),
      pts = [[...p]],
      nodes = [];
    let d = [...dir],
      pos = [...p];
    const gap = r.r(0.02, 0.035);
    let next = gap * r.r(0.3, 1),
      side = r() * 6.28;
    for (let i = 1; i <= n; i++) {
      const s = (i / n) * L;
      d[0] += r.g() * 0.04;
      d[2] += r.g() * 0.04;
      d[1] = d[1] * 0.9 + r.g() * 0.012;
      if (s > next && s < L - 0.01) {
        nodes.push({ t: s / L, a: side, i });
        side += 2.4 + r.r(-0.3, 0.3);
        next += gap * r.r(0.7, 1.3);
        const k = r.r(-0.2, 0.2),
          c = Math.cos(k),
          q = Math.sin(k);
        d = [d[0] * c - d[2] * q, d[1], d[0] * q + d[2] * c];
      }
      const l = Math.hypot(...d);
      d = d.map((v) => v / l);
      pos = pos.map((v, k) => v + (d[k] * L) / n);
      pts.push(pos);
    }
    const limb = { pts, nodes, ra, rb, L, depth, k: (r() * 999) | 0, bare: r() < (o.bare ?? 0.5) ? r.r(0.2, 0.7) : -1 };
    limbs.push(limb);
    if (depth < 2)
      for (const nd of nodes)
        if (r() < (depth ? 0.12 : (o.fork ?? 0.35)) && nd.t > 0.15 && nd.t < 0.9) {
          const a = pts[nd.i],
            b = pts[nd.i + 1];
          let t = [b[0] - a[0], 0, b[2] - a[2]];
          const ang = r.r(0.45, 0.9) * (r() < 0.5 ? -1 : 1),
            c = Math.cos(ang),
            q = Math.sin(ang);
          const stub = r() < 0.35,
            rr = mix(ra, rb, nd.t);
          grow(
            a,
            [t[0] * c - t[2] * q, (r.r(-0.03, 0.06) * L) / n, t[0] * q + t[2] * c],
            stub ? r.r(0.008, 0.02) : L * r.r(0.25, 0.5),
            rr * 0.7,
            rr * (stub ? 0.6 : 0.35),
            depth + 1,
          );
        }
  };
  grow([0, 0, 0], [0, 0, 1], len, r0, r0 * (o.taper ?? 0.55), 0);
  const LV = [
    [8, 1],
    [6, 2],
    [5, 4],
    [3, 8],
  ];
  for (let l = 0; l < 4; l++) {
    K.cur = l;
    const [seg, step] = LV[l],
      fine = [1, 0.7, 0.3, 0][l];
    for (const B of limbs) {
      if (l === 3 && B.L < 0.03) continue;
      const P = B.pts.filter((_, i) => i % step === 0 || i === B.pts.length - 1);
      const node = (t, a) => {
        let v = 0,
          bud = 0;
        for (const nd of B.nodes) {
          const d = ((t - nd.t) * B.L) / (B.ra * 1.6);
          if (Math.abs(d) > 3) continue;
          const g = Math.exp(-d * d);
          v = Math.max(v, g);
          const da = Math.cos(a - nd.a);
          bud = Math.max(bud, Math.exp(-((d - 0.8) ** 2) * 1.5) * ss(0.6, 1, da));
        }
        return [v, bud];
      };
      const bare = (t, a) =>
        B.bare < 0
          ? 0
          : ss(
              0.1,
              0.25,
              Math.cos(a - B.k) * 0.5 +
                0.5 -
                Math.abs(t - B.bare) * 3 +
                0.3 * sn(t * 12, Math.cos(a) * 2, B.k, 2) -
                0.3,
            );
      const rad = (t, a) => {
        const [v, bud] = node(t, a);
        const base = mix(B.ra, B.rb, t);
        const ridge = sn(Math.cos(a) * 2.2 + Math.sin(a) * 1.3, t * B.L * 60, B.k, 2);
        return base * (1 + (0.3 * v + 0.8 * bud) * (l < 3 ? 1 : 0) + 0.14 * ridge * fine - 0.1 * bare(t, a) * fine);
      };
      const shade = (t, a, out) => {
        const [v, bud] = node(t, a),
          b = bare(t, a),
          g = 0.8 + 0.4 * vn(Math.cos(a) * 3 + Math.sin(a) * 2, t * B.L * 120, B.k + 1);
        const k = g * (1 - 0.25 * v);
        out[0] = mix(k, 1.15, b);
        out[1] = mix(k, 1.12, b);
        out[2] = mix(k, 1.1, b);
        out[3] = b;
        out[4] = Math.max(v, bud);
        out[5] = 0;
        out[6] = 1 - 0.2 * v;
      };
      const jag = (a, e) => {
        const rr = e ? B.rb : B.ra;
        return l > 1
          ? 0
          : rr * (1.6 * (0.5 + 0.5 * Math.cos(a - B.k - e)) + 1.2 * Math.pow(hash(Math.round(a * 20), e, B.k), 3));
      };
      sweep(K, P, B.depth ? Math.max(3, seg - 3) : seg, rad, shade, {
        cap0: !B.depth && l < 3,
        cap1: l < 3,
        jag,
        jag0: !B.depth,
        jag1: 1,
        inset: B.ra * 0.3,
        capShade: (t, a, out) => {
          out[0] = 1.3;
          out[1] = 1.25;
          out[2] = 1.15;
          out[3] = 1;
          out[4] = 0;
          out[5] = 1;
          out[6] = 0.9;
        },
      });
      if (!B.depth && l < 2) {
        const a = B.pts[0],
          b = B.pts[2],
          d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
          dl = Math.hypot(...d);
        for (let k = 0; k < 3; k++) {
          const an = hash(k, 1, seed) * 6.28,
            off = [Math.cos(an) * B.ra * 0.5, Math.sin(an) * B.ra * 0.5, 0],
            sl = B.ra * (2 + 3 * hash(k, 2, seed));
          const S = [0, 0.5, 1].map((t) => [
            a[0] + (d[0] / dl) * (t * sl - 0.002) + off[0] * (1 + t * 0.6),
            a[1] + (d[1] / dl) * (t * sl - 0.002) + off[1] * (1 + t * 0.3),
            a[2] + (d[2] / dl) * (t * sl - 0.002),
          ]);
          sweep(
            K,
            S,
            4,
            (t) => B.ra * 0.35 * (1 - t * 0.85),
            (t, q, out) => {
              out[0] = 1.3;
              out[1] = 1.25;
              out[2] = 1.15;
              out[3] = 1;
              out[4] = 0;
              out[5] = 1;
              out[6] = 1;
            },
          );
        }
      }
    }
    K.err[l] = [0, 0.0003, 0.001, 0.003][l];
  }
  finish(K, { ...o, tilt: 0.2, sink: r0 * 0.2, rest: 0.15, press: 0 });
  K.kind = 'twig';
  return K;
}
