import * as WL from '../../world/layout.js';

const num = (...v) => v.find(Number.isFinite);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function findHunt(world) {
  const F = world?.film,
    fox = world?.fox,
    M = world?.motion,
    B = WL.BEATS || {},
    D = WL.DURATION || 20;
  const ev = fox?.evaluate || M?.evaluate;
  const H = world?.terrain?.height || (() => 0);
  const at = ev
    ? (t) => {
        const e = ev(t);
        return e.com || e.root;
      }
    : F?.foxAt
      ? (t) => F.foxAt(t)
      : null;
  const out = {
    gather: 0,
    launch: B.launch ?? 7.2,
    impact: B.impact ?? 7.95,
    apex: 0,
    p0: [-1, 0, 0],
    pa: [-0.6, 0.8, 0],
    p1: [-0.2, 0, 0.17],
    dir: [1, 0, 0],
    top: 1.2,
    clear: 0,
    settle: 10.5,
    leave: 12,
    length: 0.8,
    crisp: () => 0,
  };
  const imp = fox?.impact || M?.impact;
  let own = fox?.beats?.moments || M?.beats?.moments || {};
  if (Array.isArray(own))
    own = Object.fromEntries(own.filter((c) => Number.isFinite(c?.t)).map((c) => [c.id || c.name, c.t]));
  const cues = { ...(WL.TIMELINE?.cues || {}), ...(F?.cues || {}), ...own };
  const LP = F?.leap;
  const ground = (p) => [p[0], H(p[0], p[2]), p[2]];
  if (LP && Number.isFinite(LP.impact) && Number.isFinite(LP.launch)) {
    Object.assign(out, {
      gather: num(LP.gather, LP.launch - 0.5),
      launch: LP.launch,
      apex: num(LP.apex, (LP.launch + LP.impact) / 2),
      impact: LP.impact,
      clear: num(LP.clear, LP.impact + 1.2),
      leave: num(LP.leave, LP.impact + 4),
    });
    out.pa = [...(LP.peak || at(out.apex))];
    out.p0 = ground(LP.from || at(out.launch));
    const ip =
      imp?.position && Math.hypot(imp.position[0] - LP.to[0], imp.position[2] - LP.to[2]) < 1 ? imp.position : LP.to;
    out.p1 = ground(ip);
    out.top = Math.max(num(LP.top, 1.2), 1.1);
    if (at) {
      const sp = (t) => {
        const a = at(t - 0.03),
          b = at(t + 0.03);
        return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.06;
      };
      let t = out.launch;
      while (t > out.launch - 0.4 && t > out.gather && sp(t) > 0.6) t -= 0.03;
      out.push = Math.min(out.launch, num(LP.push, cues.push, t));
      if (out.push < out.launch - 0.6) out.push = out.launch - 0.2;
      out.p0 = ground(at(out.push));
    }
  } else if (ev) {
    let ti = num(imp?.t0, imp?.t, cues.impact, cues.land, B.impact) ?? 8;
    const dt = 1 / 60,
      a = Math.max(0, ti - 2.5),
      b = Math.min(D, ti + 0.6),
      S = [];
    for (let t = a; t <= b; t += dt) {
      const c = at(t);
      S.push({ t, c: [c[0], c[1], c[2]], h: c[1] - H(c[0], c[2]) });
    }
    let k = 0;
    for (let i = 1; i < S.length; i++) if (S[i].h > S[k].h) k = i;
    if (S.length > 10 && S[k].h > 0.45) {
      let i0 = k;
      while (i0 > 1 && S[i0 - 1].h < S[i0].h + 0.0005 && S[i0].h > 0.3) i0--;
      let i1 = k;
      while (i1 < S.length - 2 && S[i1 + 1].h < S[i1].h - 0.0005) i1++;
      const tl = num(cues.liftOff, cues.liftoff, cues.launch);
      out.launch = tl !== undefined && Math.abs(tl - S[i0].t) < 0.6 ? tl : S[i0].t;
      out.impact = Number.isFinite(imp?.t0 ?? imp?.t) ? ti : S[i1].t;
      out.apex = S[k].t;
      out.pa = S[k].c;
    } else {
      out.impact = ti;
      out.apex = (out.launch + out.impact) / 2;
      out.pa = [...at(out.apex)];
    }
    out.p0 = ground(at(out.launch));
    const ip = imp?.position || (Number.isFinite(imp?.x) ? [imp.x, imp.y, imp.z] : at(out.impact));
    out.p1 = ground(ip);
    out.top = Math.max(out.pa[1] - out.p1[1] + 0.5, 1.3);
    out.gather = out.launch - 0.5;
    out.clear = num(cues.headClear, out.impact + 1.3);
    out.leave = num(cues.firstStepAway, out.impact + 4);
  } else {
    out.apex = (out.launch + out.impact) / 2;
    out.gather = out.launch - 0.5;
    out.clear = out.impact + 1.3;
    out.leave = out.impact + 4;
  }
  out.push ??= out.launch;
  if (!(out.clear > out.impact)) out.clear = out.impact + 1.2;
  if (!(out.leave > out.clear)) out.leave = out.clear + 2;
  const dx = out.p1[0] - out.p0[0],
    dz = out.p1[2] - out.p0[2],
    l = Math.hypot(dx, dz);
  out.length = l;
  out.dir = l > 0.05 ? [dx / l, 0, dz / l] : LP?.dir ? [...LP.dir] : [1, 0, 0];
  out.settle = num(LP?.shake?.[0], cues.shakeStart, cues.shake0, out.clear + 0.8);
  if (!(out.settle > out.impact)) out.settle = out.clear + 0.8;
  out.shakeEnd = num(LP?.shake?.[1], cues.shakeStop, cues.shakeEnd, cues.shake1, out.settle + 1);
  if (!(out.shakeEnd > out.settle)) out.shakeEnd = out.settle + 1;
  const HZ = 30,
    n = Math.ceil(D * HZ) + 2,
    sp = new Float32Array(n);
  if (at) {
    const hd = (t) => {
      const e = ev ? ev(t) : null;
      return e?.head || at(t);
    };
    let pc = at(0),
      ph = hd(0);
    for (let i = 1; i < n; i++) {
      const t = Math.min(D, i / HZ),
        c = at(t),
        h = hd(t);
      sp[i] =
        Math.max(
          Math.hypot(c[0] - pc[0], c[1] - pc[1], c[2] - pc[2]),
          0.7 * Math.hypot(h[0] - ph[0], h[1] - ph[1], h[2] - ph[2]),
        ) * HZ;
      pc = c;
      ph = h;
    }
  }
  const cr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / HZ;
    let m = 0;
    for (let k = -6; k <= 6; k++) m = Math.max(m, sp[Math.min(n - 1, Math.max(0, i + k))]);
    const end = Math.min(Math.max(out.settle, out.clear + 0.3), out.impact + 3);
    const leap = ss(out.push - 0.3, out.push, t) * (1 - ss(end, end + 0.3, t));
    const act = ss(out.push - 0.5, out.push, t) * (1 - ss(out.shakeEnd, out.shakeEnd + 0.4, t));
    cr[i] = Math.max(leap, act * ss(1.2, 2.5, m) * 0.6);
  }
  out.crisp = (t) => {
    const x = Math.min(n - 1.001, Math.max(0, t * HZ)),
      i = x | 0;
    return cr[i] + (cr[i + 1] - cr[i]) * (x - i);
  };
  return out;
}
