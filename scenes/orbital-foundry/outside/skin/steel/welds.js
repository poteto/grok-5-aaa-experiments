//
import { WELDS } from './layout.js';

const D2R = Math.PI / 180;
export const LIM = 6.912; //

/*                                                                       */
export function seamStrip(i, k) {
  return 12 + ((i + k) & 3);
}

/* 
                                                                                                   
                                                                                                           
                                                                                                        
                                                                                           
                                                                           
                                                                                                           
                                              
                                                   
                                     
 */
export function welds(env = {}, o = {}) {
  const W = WELDS,
    pr = env.profile || {},
    R = pr.R || W.R,
    lee = ((pr.centre ?? 180) + 180) % 360;
  const step = o.step || 0.25,
    clip = o.clip !== false;
  const N = W.seams.length,
    top = W.x0 + N * W.ring;
  const toArc = (th) => (((((th - lee + 180) % 360) + 360) % 360) - 180) * D2R * R;
  const rad = (x) => Math.max(0.5, pr.radius ? pr.radius(x) : R);
  const edge = (x) => {
    if (!clip) return LIM;
    let h = pr.half ? pr.half(x) : 95;
    if (!pr.half && env.tileSpan) {
      const s = env.tileSpan(x);
      h = s ? (s[1] - s[0]) / 2 : 0;
    }
    return Math.min(LIM, (180 - h) * D2R * R);
  };
  const ops = clip
    ? (pr.openings || []).map((q) => {
        const c = toArc((q.th0 + q.th1) / 2),
          hw = ((q.th1 - q.th0) / 2) * D2R * R;
        return [q.x0, q.x1, c - hw, c + hw];
      })
    : [];
  const ok = (x, a) =>
    Math.abs(a) <= edge(x) + 1e-6 &&
    !ops.some((q) => x > q[0] && x < q[1] && a > q[2] && a < q[3]) &&
    (o.x0 === undefined || x >= o.x0) &&
    (o.x1 === undefined || x <= o.x1);
  const out = [];
  const emit = (id, kind, strip, strength, heat, ring, A, B) => {
    const len = Math.hypot(B[0] - A[0], ((B[1] - A[1]) * rad((A[0] + B[0]) / 2)) / R),
      n = Math.max(1, Math.ceil(len / step));
    const at = (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
    const cutAt = (g, b) => {
      for (let i = 0; i < 16; i++) {
        const m = (g + b) / 2;
        if (ok(...at(m))) g = m;
        else b = m;
      }
      return g;
    };
    let run = [],
      part = 0;
    const flush = () => {
      if (run.length > 1) {
        let L = 0;
        for (let i = 1; i < run.length; i++)
          L += Math.hypot(run[i][0] - run[i - 1][0], ((run[i][1] - run[i - 1][1]) * rad(run[i][0])) / R);
        if (L > 0.02)
          out.push({
            id: part ? `${id}.${part}` : id,
            kind,
            width: W.strips[strip][0],
            crown: W.strips[strip][1],
            strength,
            heat,
            ring,
            strip,
            length: L,
            points: run.map(([x, a]) => [x, lee + a / R / D2R]),
            arc: run,
          });
        part++;
      }
      run = [];
    };
    let prev = ok(...A);
    if (prev) run.push(A);
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        p = at(t),
        c = ok(...p);
      if (c && !prev) run.push(at(cutAt(t, (i - 1) / n)));
      if (!c && prev) {
        run.push(at(cutAt((i - 1) / n, t)));
        flush();
      }
      if (c) run.push(p);
      prev = c;
    }
    flush();
  };
  for (let w = 1; w <= N; w++) {
    const [str, reach, , bits] = W.welds[w],
      x = W.x0 + w * W.ring,
      strip = bits & 15;
    emit(
      `ring${w}`,
      strip >= 8 ? 'joint' : 'ring',
      strip,
      Math.min(1, str * 1.1),
      Math.min(1, reach * 1.15),
      w,
      [x, -LIM],
      [x, LIM],
    );
    if (bits & 32) emit(`dome${w}`, 'dome', (bits + 3) & 7, 0.85, 0.8, w, [x + W.dbl, -LIM], [x + W.dbl, LIM]);
  }
  W.seams.forEach((S, i) =>
    S.forEach((a, k) =>
      emit(
        `seam${i}_${k}`,
        'seam',
        seamStrip(i, k),
        0.9,
        0.85,
        i,
        [W.x0 + i * W.ring, a],
        [W.x0 + (i + 1) * W.ring, a],
      ),
    ),
  );
  const cap = W.cap,
    T = [
      [top, W.tier],
      [W.tier, cap],
    ];
  T.forEach(([a, b], t) => {
    const [p, off] = W.gores[t];
    for (let g = Math.ceil((-LIM - off) / p); off + g * p <= LIM; g++)
      emit(`gore${t}_${g}`, 'gore', 12 + (((g % 4) + 4) % 4), 0.75, 0.7, N + t, [a, off + g * p], [b, off + g * p]);
  });
  emit('tier', 'tier', 5, 0.8, 0.75, N, [W.tier, -LIM], [W.tier, LIM]);
  return out;
}
