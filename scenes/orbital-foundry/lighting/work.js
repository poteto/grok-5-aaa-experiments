//
//
//
//
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  nm = (a) => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ss = (x, a, b) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const NGLOW = 2; //

//
function local(I, scene, t, c, R) {
  const m = (I.lods || []).filter(Boolean).pop() || I.model,
    M = scene.poseAt(I.id, t, 'root');
  const P = m?.mesh?.positions,
    X = m?.mesh?.indices;
  if (!P) return null;
  const tf = (i) => {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    return [
      M[0] * x + M[4] * y + M[8] * z + M[12],
      M[1] * x + M[5] * y + M[9] * z + M[13],
      M[2] * x + M[6] * y + M[10] * z + M[14],
    ];
  };
  const d = sub(c, [M[12], M[13], M[14]]),
    sc2 = M[0] * M[0] + M[1] * M[1] + M[2] * M[2] || 1;
  const lc = [0, 4, 8].map((o) => (d[0] * M[o] + d[1] * M[o + 1] + d[2] * M[o + 2]) / sc2),
    r = R / Math.sqrt(sc2);
  const T = [];
  for (const p of m.parts || [{ start: 0, count: X ? X.length : P.length / 3 }]) {
    if ((p.group || 'root') !== 'root') continue;
    for (let i = p.start || 0, e = i + p.count; i < e; i += 3) {
      const a = (X ? X[i] : i) * 3,
        b = (X ? X[i + 1] : i + 1) * 3,
        q = (X ? X[i + 2] : i + 2) * 3;
      let out = false;
      for (let k = 0; k < 3; k++) {
        const u = P[a + k] - lc[k],
          v = P[b + k] - lc[k],
          w = P[q + k] - lc[k];
        if ((u > r && v > r && w > r) || (u < -r && v < -r && w < -r)) {
          out = true;
          break;
        }
      }
      if (out) continue;
      const A = tf(a);
      T.push([A, sub(tf(b), A), sub(tf(q), A)]);
    }
  }
  return (o, dir, max) => {
    let best = max,
      hit = null;
    for (const [A, e1, e2] of T) {
      const p = cross(dir, e2),
        det = dot(e1, p);
      if (Math.abs(det) < 1e-10) continue;
      const iv = 1 / det,
        s = sub(o, A),
        u = dot(s, p) * iv;
      if (u < 0 || u > 1) continue;
      const q = cross(s, e1),
        v = dot(dir, q) * iv;
      if (v < 0 || u + v > 1) continue;
      const tt = dot(e2, q) * iv;
      if (tt > 1e-3 && tt < best) {
        best = tt;
        hit = { t: tt, p: add(o, dir, tt) };
      }
    }
    return hit;
  };
}

const heroOf = (scene, ev) => (scene.takes || []).map((t) => t.hero).find((h) => h && h.event === ev);

//
export function planWork(shots, scene, seen, K, o = {}) {
  const sites = (scene.sites || []).filter((x) => x && x.source === 'event' && x.applied !== false);
  for (const s of shots) {
    s.work = [];
    if (!s.close) continue;
    for (const site of sites) {
      if (site.shots && !site.shots.includes(s.shot.id)) continue;
      try {
        if (site.kind === 'melt' && site.gap?.a && o.standby !== 0) meltStandby(s, site, seen, K, o);
        if (site.kind === 'seat' && site.socketPos && o.guide !== 0) berthGuide(s, scene, site, K, o);
      } catch (e) {
        console.warn('lighting: work light skipped. ' + e.message);
      }
    }
  }
}

function meltStandby(s, site, seen, K, o) {
  const A = site.gap.a,
    B = site.gap.b,
    r = site.gap.radius || 2,
    span = len(sub(B, A)),
    ax = nm(sub(B, A));
  if (len(sub(A, s.area.center)) > s.area.radius * 1.5) return;
  //
  const N = 20,
    dt = (s.info.t1 - s.info.t0) / N;
  const P = Array.from({ length: N + 1 }, (_, i) =>
    seen(s.info.t0 + Math.min(i * dt, s.info.t1 - s.info.t0 - 0.02)).reduce(
      (a, l) => a + (l.kind === 'melt' && len(sub(l.pos, A)) < span * 1.5 ? lum(l.color) : 0),
      0,
    ),
  );
  const peak = Math.max(...P);
  if (!(peak > 0)) return;
  //
  if (o.standby == null && P.every((v) => v > peak * 0.005)) return;
  const W = P.map((_, i) => {
    let mx = 0;
    for (let j = Math.max(0, i - 1); j <= Math.min(N, i + 2); j++) mx = Math.max(mx, P[j]);
    return 1 - ss(mx / peak, 0.02, 0.35);
  });
  const W2 = W.map((_, i) => (W[Math.max(0, i - 1)] + 2 * W[i] + W[Math.min(N, i + 1)]) / 4);
  if (!W2.some((w) => w > 0)) return;
  const col = [1, 0.34, 0.09],
    I = (peak * (o.standby ?? 0.17)) / lum(col);
  const light = {
    id: 'standby:' + site.id,
    group: 'standby:' + site.id,
    kind: 'melt',
    work: 1,
    pos: add(A, ax, r * 1.0),
    end: add(A, ax, r * 3),
    radius: r * 1.3,
    range: span * 1.8,
    stop: r * 2.5,
    spillR: r * 2.5,
  };
  s.work.push({
    kind: 'standby',
    at: (t) => {
      const x = Math.min(N - 1e-6, Math.max(0, (t - s.info.t0) / dt)),
        i = Math.floor(x),
        k = W2[i] + (W2[i + 1] - W2[i]) * (x - i);
      if (k <= 1e-3) return null;
      const glow = {
        c: add(A, ax, -r * 0.4),
        ax,
        h: [r * 1.6, r * 1.5],
        col: col.map((v) => v * K * (o.standbyGlow ?? 0.9) * k),
        round: true,
      };
      return { lights: [{ ...light, color: col.map((v) => v * I * k) }], glow: [glow] };
    },
  });
}

function berthGuide(s, scene, site, K, o) {
  const P = site.socketPos,
    size = site.socketDist && site.socketDist > 1 ? site.socketDist : 7;
  if (len(sub(P, s.area.center)) > Math.max(s.area.radius * 1.5, 40)) return;
  const hero = heroOf(scene, site.event),
    own = (scene.sites || []).find((x) => x.kind === 'seat' && x.source === 'craft' && x.event === site.event);
  const tc = hero?.phases?.contact ?? own?.t ?? s.t;
  const I = scene.get?.(site.instance || site.host),
    cargo = own && scene.get?.(own.instance);
  if (!I || !cargo) return;
  const back = nm(site.socketForward); //
  //
  const M = cargo.model?.bounds,
    cm = scene.poseAt(cargo.id, tc + 0.2);
  let half = [size, size * 0.57, size * 0.86],
    axes = [0, 4, 8].map((q) => [cm[q], cm[q + 1], cm[q + 2]]);
  if (M?.min) half = [0, 1, 2].map((k) => ((M.max[k] - M.min[k]) / 2) * len(axes[k]));
  axes = axes.map(nm);
  const ka = [0, 1, 2].sort((a, b) => Math.abs(dot(axes[b], back)) - Math.abs(dot(axes[a], back)))[0];
  const up = nm(site.socketUp || [0, 1, 0]),
    rest = [0, 1, 2].filter((k) => k !== ka).sort((a, b) => Math.abs(dot(axes[b], up)) - Math.abs(dot(axes[a], up)));
  const U = dot(axes[rest[0]], up) < 0 ? axes[rest[0]].map((v) => -v) : axes[rest[0]];
  let O = axes[rest[1]];
  const out = site.hullNormal || sub(s.info.camera.position, P);
  if (dot(O, out) < 0) O = O.map((v) => -v);
  const ha = half[ka],
    hu = half[rest[0]],
    ho = half[rest[1]];
  const cast = local(I, scene, s.t, add(P, back, -ha), Math.max(hu, ho) * 1.6 + 3);
  if (!cast) return;
  const neg = back.map((v) => -v),
    at = (a, u, w) => add(add(add(P, back, a), U, u), O, w);
  //
  const face = (u, w) => {
    const h = cast(at(0, u, w), neg, ha * 1.6);
    return h ? -h.t : null;
  };
  const ds = [
    [0.3, 0.3],
    [0.3, -0.3],
    [-0.3, 0.3],
    [-0.3, -0.3],
    [0, 0],
  ]
    .map(([i, j]) => face(i * hu, j * ho))
    .filter((v) => v != null)
    .sort((a, b) => a - b);
  if (ds.length < 3) return;
  const f0 = ds[ds.length >> 1];
  const off = hero?.phases?.latched ?? tc + 0.6,
    on = (hero?.phases?.approach ?? tc - 4) - 3;
  const col = o.guideCol || [1.0, 0.8, 0.58],
    y = lum(col);
  const strength = (o.guide ?? 1.6) * K;
  //
  const strips = [];
  for (const [u, w, along, hl] of [
    [hu * 0.62, 0, O, ho * 0.55],
    [-hu * 0.62, 0, O, ho * 0.55],
    [0, ho * 0.5, U, hu * 0.4],
  ]) {
    if (strips.length >= NGLOW) break;
    const d = [-1, 0, 1].map((i) => face(u + dot(along, U) * hl * i, w + dot(along, O) * hl * i));
    if (d.some((v) => v == null || Math.abs(v - f0) > size * 0.2)) continue;
    strips.push({
      c: at(Math.max(...d), u, w),
      mean: at(d.reduce((a, b) => a + b) / 3, u, w),
      along,
      hl,
      thick: size * 0.12,
    });
  }
  if (!strips.length) return;
  const D = Math.max(3, size * 0.6);
  const lights = strips.map((q, i) => {
    const c = add(q.c, back, size * 0.12);
    return {
      id: `guide:${site.id}:${i}`,
      group: 'guide',
      kind: 'lamp',
      work: 1,
      fixed: true,
      pos: add(c, q.along, -q.hl),
      end: add(c, q.along, q.hl),
      radius: size * 0.15,
      range: size * 2.4,
      stop: size * 0.25,
      color: col.map((v) => ((v / y) * strength * D * D) / strips.length),
    };
  });
  const glows = strips.map((q) => ({
    c: q.mean,
    ax: q.along,
    h: [q.hl, q.thick * 0.12],
    face: back,
    depth: q.thick * 1.6,
    col: col.map((v) => (v / y) * K * (o.guideGlow ?? 1.4)),
  }));
  const ci = (cargo.index ?? scene.instances.indexOf(cargo)) + 1;
  if (s.close.hero && !s.close.hero.includes(ci) && s.close.src !== false)
    s.close.hero = [ci, ...s.close.hero].slice(0, 3);
  s.work.push({
    kind: 'guide',
    at: (t) => {
      const k = ss(t, on, on + 1) * (1 - 0.6 * ss(t, tc - 0.5, tc + 0.1)) * (1 - ss(t, off - 0.2, off + 0.5));
      if (k <= 0) return null;
      return {
        lights: lights.map((l) => ({ ...l, color: l.color.map((v) => v * k) })),
        glow: glows.map((g) => ({ ...g, col: g.col.map((v) => v * k) })),
      };
    },
  });
}

export function workAt(s, L, t) {
  if (!s.work?.length) return { L, glow: null };
  const add_ = [],
    glow = [];
  for (const w of s.work) {
    const r = w.at(t);
    if (r) {
      add_.push(...r.lights);
      glow.push(...r.glow);
    }
  }
  return { L: add_.length ? [...L, ...add_] : L, glow };
}

export const GLOWF = NGLOW * 16;
//
export function packGlow(F, o, glow, cam) {
  F.fill(0, o, o + GLOWF);
  (glow || [])
    .slice(0, NGLOW)
    .forEach((g, i) =>
      F.set(
        [...sub(g.c, cam), g.h[0], ...g.ax, g.h[1], ...g.col, g.round ? 1 : 0, ...(g.face || [0, 0, 0]), g.depth || 0],
        o + i * 16,
      ),
    );
}
export const GLOW_CODE = `
fn ltGlowAt(p: vec3f, n: vec3f, moving: bool) -> vec3f {
  var e = vec3f(0);
  for (var i = 0; i < ${NGLOW}; i++) {
    let A = ltF.glow[i * 4]; let B = ltF.glow[i * 4 + 1]; let C = ltF.glow[i * 4 + 2]; if (B.w <= 0.0) { continue; }
    let q = p - A.xyz; let x = dot(q, B.xyz); if (abs(x) > A.w) { continue; }
    let r = q - B.xyz * x; var rl = length(r);
    let G4 = ltF.glow[i * 4 + 3]; if (C.w < 0.5) { if (abs(dot(r, G4.xyz)) > G4.w) { continue; } rl = abs(dot(r, cross(B.xyz, G4.xyz))); }
    if (rl > B.w) { continue; }
    if (C.w > 0.5) { //                                                                  
      let face = clamp(0.4 - dot(n, r / max(rl, 1e-3)), 0.0, 1.0) + max(dot(n, B.xyz), 0.0);
      e += C.rgb * (min(face, 1.0) * (1.0 - smoothstep(0.0, A.w, x)) * (1.0 - smoothstep(B.w * 0.7, B.w, rl)));
    } else if (!moving) { //                                                     
      let ph = abs(fract(x / (A.w * 0.5)) - 0.5);
      e += C.rgb * ((1.0 - smoothstep(A.w * 0.96, A.w, abs(x))) * (1.0 - smoothstep(B.w * 0.5, B.w, rl)) * (1.0 - smoothstep(0.3, 0.36, ph)) * smoothstep(0.2, 0.6, dot(n, G4.xyz))); }
  }
  return e;
}`;
