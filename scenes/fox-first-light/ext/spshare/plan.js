export async function timeline(ctx, foxes, P) {
  const [Lm, Cm] = await Promise.all([
    import('../../world/layout.js').catch(() => null),
    import('../../world/camera.js').catch(() => null),
  ]);
  const story = ctx.world.cast?.story || {},
    film = ctx.world.film || {};
  const good = (c) => c && c.t1 > c.t0;
  const cut =
    ctx.options.fullClock && Lm?.DURATION
      ? { t0: 0, t1: Lm.DURATION }
      : [Lm?.CUT, story.cut, film.cut].find(good) || {
          t0: 0,
          t1: story.duration || Lm?.DURATION || film.duration || 0,
        };
  const t0 = cut.t0,
    t1 = cut.t1;
  const camOf = [
    Cm?.authoredCamera,
    Cm?.filmCamera,
    Cm?.cameraAt,
    typeof film.cameraAt === 'function' ? (t) => film.cameraAt(t) : null,
  ].find((q) => typeof q === 'function');
  if (!(t1 > t0) || !camOf) throw new Error('no film timeline');
  const cam = (t) => camOf(t);
  if (!cam((t0 + t1) / 2)?.position) throw new Error('no film camera');
  let src = [ctx.world.stage?.shots, Lm?.SHOTS, story.shots, film.shots].find(
    (l) => Array.isArray(l) && l.some(good),
  ) || [{ t0, t1 }];
  let cuts = new Set([t0, t1]);
  for (const s of src) if (good(s)) for (const v of [s.t0, s.t1]) if (v > t0 && v < t1) cuts.add(v);
  const pu = story.pursuitSeq || story.pursuit,
    P2 = globalThis.__pursuit;
  const more = [pu?.t0, pu?.t1, P2?.start, P2?.end];
  if (Array.isArray(Lm?.SHOTS) && src !== Lm.SHOTS) for (const s of Lm.SHOTS) if (good(s)) more.push(s.t0, s.t1);
  if (Array.isArray(P2?.filmShots)) for (const s of P2.filmShots) if (good(s)) more.push(s.t0, s.t1);
  for (const v of more)
    if (Number.isFinite(v) && v > t0 + 0.01 && v < t1 - 0.01 && ![...cuts].some((c) => Math.abs(c - v) < 0.01))
      cuts.add(v);
  if (P.scanCuts > 0) {
    let prev = null,
      pt = t0;
    const step = Math.max(0.25, (t1 - t0) / 240);
    for (let t = t0 + 1e-3; t < t1; t += step) {
      const id = cam(t)?.shotId;
      if (prev !== null && id !== undefined && id !== prev && ![...cuts].some((c) => c > pt - 1e-3 && c <= t + 1e-3)) {
        let a = pt,
          b = t;
        for (let i = 0; i < 10; i++) {
          const m = (a + b) / 2;
          if (cam(m)?.shotId === prev) a = m;
          else b = m;
        }
        cuts.add(b);
      }
      if (id !== undefined) prev = id;
      pt = t;
    }
  }
  cuts = [...cuts].sort((a, b) => a - b);
  const shots = [];
  for (let i = 0; i + 1 < cuts.length; i++) if (cuts[i + 1] - cuts[i] > 0.05) shots.push([cuts[i], cuts[i + 1]]);
  const shotOf = (t) => {
    for (const s of shots) if (t < s[1]) return s;
    return shots[shots.length - 1];
  };
  const dt = Math.max(0.2, (t1 - t0) / 300),
    N = Math.ceil((t1 - t0) / dt) + 1;
  const ts = Float64Array.from({ length: N }, (_, i) => Math.min(t1 - 1e-3, t0 + i * dt));
  const cams = Array.from(ts, cam);
  const sh = Int32Array.from(ts, (t) => shots.indexOf(shotOf(t)));
  const tracks = foxes.map((F) => {
    const I = F.inst,
      size = new Float32Array(N),
      dist = new Float64Array(N),
      mv = new Float32Array(N);
    let prev = null,
      lost = 0;
    for (let i = 0; i < N; i++) {
      const t = ts[i],
        c = cams[i];
      let cur = null;
      try {
        const ev = I.M0?.evaluate ? I.M0.evaluate(t) : I.hero?.state ? I.hero.state(t) : null;
        const p = ev && (ev.com || (typeof I.M0?.com === 'function' ? I.M0.com(t) : null));
        if ((ev && ev.visible !== false && !p) || (!I.M0?.evaluate && !I.hero?.state)) lost++;
        if (ev && ev.visible !== false && p) {
          const d = [p[0] - c.position[0], p[1] - c.position[1], p[2] - c.position[2]],
            f = [c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]];
          const dl = Math.hypot(...d) || 1,
            fl = Math.hypot(...f) || 1,
            z = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / fl,
            tn = Math.tan((c.fovY * Math.PI) / 360);
          if (z > 0.1 && Math.sqrt(Math.max(dl * dl - z * z, 0)) <= z * tn * 1.9 + 0.5)
            size[i] = Math.min(1 / (z * tn), 3);
          const v = [-d[0] / dl, -d[1] / dl, -d[2] / dl];
          let m = null;
          try {
            m = I.hero?.boneMatrices?.(t);
          } catch {}
          if (m && m.length >= 16) {
            const nb = m.length >> 4,
              st = Math.max(1, Math.floor(nb / 12)),
              q = [];
            let vx = 0,
              vy = 0,
              vz = 0;
            for (let b = 0; b < nb; b += st) {
              const o = b * 16;
              q.push(m[o], m[o + 1], m[o + 2], m[o + 4], m[o + 5], m[o + 6]);
              vx += m[o] * v[0] + m[o + 1] * v[1] + m[o + 2] * v[2];
              vy += m[o + 4] * v[0] + m[o + 5] * v[1] + m[o + 6] * v[2];
              vz += m[o + 8] * v[0] + m[o + 9] * v[1] + m[o + 10] * v[2];
            }
            const vl = Math.hypot(vx, vy, vz) || 1;
            cur = { q, v: [vx / vl, vy / vl, vz / vl] };
          } else if (ev.fwd)
            cur = {
              q: [...ev.fwd, ...(ev.headFwd || [0, 0, 0])],
              v: [v[0] * ev.fwd[0] + v[2] * ev.fwd[2], v[1], v[2] * ev.fwd[0] - v[0] * ev.fwd[2]],
            };
        }
      } catch {
        size[i] = 1;
      }
      if (cur && prev && prev.q.length === cur.q.length && sh[i] === sh[i - 1]) {
        let e = 0;
        for (let k = 0; k < cur.q.length; k++) e += (cur.q[k] - prev.q[k]) ** 2;
        e = Math.sqrt(e / (cur.q.length / 3));
        const w = Math.hypot(cur.v[0] - prev.v[0], cur.v[1] - prev.v[1], cur.v[2] - prev.v[2]);
        if (Number.isFinite(e + w)) mv[i] = (0.5 * e + w) / dt;
      }
      prev = cur;
    }
    if (lost > N / 2 && !size.some((v) => v > 0)) size.fill(1);
    const seen = Array.from(mv)
        .filter((v) => v > 0)
        .sort((a, b) => a - b),
      mid = seen[seen.length >> 1] || 1;
    for (let i = 1; i < N; i++)
      dist[i] = dist[i - 1] + (ts[i] - ts[i - 1]) * (1 + (+P.turn || 0) * Math.min(3, mv[i] / mid));
    const at = (t) => {
      const x = Math.min(N - 1.0001, Math.max(0, (t - t0) / dt)),
        i = Math.floor(x);
      return dist[i] + (dist[i + 1] - dist[i]) * (x - i);
    };
    const sizeAt = (t) => size[Math.min(N - 1, Math.max(0, Math.round((t - t0) / dt)))];
    return { size, dist, at, sizeAt };
  });
  const make = (t, extra) => {
    const [a, b] = shotOf(t);
    return { t, c: cam(t), a, b, w: Math.max(1e-3, ...tracks.map((k) => k.sizeAt(t))), ...extra };
  };
  function choose() {
    if (P.times) return P.times.map((q) => make(t0 + q));
    let top = 1e-6;
    for (const k of tracks) for (const v of k.size) top = Math.max(top, v);
    const dem = new Float64Array(N),
      any = new Float64Array(N);
    for (let i = 0; i < N; i++)
      for (const k of tracks) {
        const s = k.size[i] / top;
        if (!(s > 0)) continue;
        const j = i > 0 && sh[i] === sh[i - 1] ? i : Math.min(N - 1, i + 1);
        const d = Math.pow(s, P.sizePow ?? 1) * (j > 0 ? k.dist[j] - k.dist[j - 1] : dt);
        any[i] += d;
        if (s >= P.least) dem[i] += d;
      }
    const segs = shots.map(([a, b]) => {
      const idx = [];
      for (let i = 0; i < N; i++) if (ts[i] >= a && ts[i] < b) idx.push(i);
      let d = 0,
        e = 0;
      for (const i of idx) {
        d += dem[i];
        e += any[i];
      }
      const sc = idx.length ? (b - a) / (idx.length * dt) : 0;
      return { a, b, idx, d: d * sc, e: e * sc, n: 0 };
    });
    const live = segs.filter((s) => s.d > 0);
    const cap = Math.min(P.maxMoments || 44, 240);
    const total = live.reduce((x, s) => x + s.d, 0);
    const n = Math.max(1, Math.min(cap, P.moments > 0 ? P.moments | 0 : Math.round((t1 - t0) / P.span)));
    const most = (s) => Math.max(1, Math.floor((s.b - s.a) / (P.gap || 0.5)));
    let left = n;
    let given = 0;
    if (P.every > 0)
      for (const s of segs.slice().sort((x, y) => y.d - x.d || y.e - x.e))
        if (given < Math.max(cap, 120) && (s.e > 0 || P.every > 1)) {
          s.n = 1;
          given++;
          left--;
        }
    for (let k = 0; k < left; k++) {
      let best = null,
        bs = 0;
      for (const s of live) {
        if (s.n >= most(s)) continue;
        const sc = s.d / total / (s.n + (s.n ? 0.6 : 0.35));
        if (sc > bs) {
          bs = sc;
          best = s;
        }
      }
      if (!best) break;
      best.n++;
    }
    let more2 = 0;
    if (P.pair > 0)
      for (const s of live.slice().sort((x, y) => y.d - x.d))
        if (s.n === 1 && s.b - s.a >= P.pair && more2 < 8) {
          s.n = 2;
          more2++;
        }
    if (P.fill > 0)
      for (const s of segs)
        if (s.n === 1 && !(s.d > 0) && s.e > 0 && s.b - s.a >= 2 * P.fill && more2 < 12) {
          s.n = 2;
          more2++;
        }
    const out = [];
    let filled = 0;
    for (const s of segs) {
      if (!s.n) continue;
      const D = s.d > 0 ? dem : any,
        cum = [];
      let acc = 0;
      for (const i of s.idx) {
        acc += D[i] + 1e-6;
        cum.push(acc);
      }
      const mine = [],
        edge = Math.min(0.03, (s.b - s.a) / 2),
        inside = (t) => Math.min(s.b - edge, Math.max(s.a + edge, t));
      for (let k = 0; k < s.n; k++) {
        const inset = P.inset ?? 0.3,
          u = s.n > 1 ? (inset + (k * (s.n - 2 * inset)) / (s.n - 1)) / s.n : 0.5;
        let t = (s.a + s.b) / 2;
        if (cum.length) {
          const want = u * acc;
          let j = 0;
          while (j < cum.length - 1 && cum[j] < want) j++;
          const c0 = j ? cum[j - 1] : 0,
            fr = (want - c0) / Math.max(cum[j] - c0, 1e-9);
          t = s.a + ((j + fr) / s.idx.length) * (s.b - s.a);
        }
        mine.push(inside(t));
      }
      if (P.ends > 0 && s.n > 1 && cum.length) {
        const e = Math.min(+P.ends, (s.b - s.a) / (2 * s.n)),
          vis = s.idx.filter((i) => dem[i] > 0);
        if (vis.length) {
          const lo = vis[0] === s.idx[0] ? s.a + e : null,
            hi = vis[vis.length - 1] === s.idx[s.idx.length - 1] ? s.b - e : null;
          if (lo !== null && mine[0] > lo) mine[0] = inside(lo);
          if (hi !== null && mine[mine.length - 1] < hi) mine[mine.length - 1] = inside(hi);
        }
      }
      if (P.every > 0)
        for (const k of tracks) {
          let bi = -1,
            bv = 0;
          for (const i of s.idx)
            if (k.size[i] > bv) {
              bv = k.size[i];
              bi = i;
            }
          const i0 = s.idx[0],
            i1 = s.idx[s.idx.length - 1],
            seen = (t) => k.size[Math.min(i1, Math.max(i0, Math.round((t - t0) / dt)))];
          if (bi < 0 || mine.some((t) => seen(t) > 0.5 * bv)) continue;
          if (out.length + mine.length < 200) mine.push(inside(ts[bi]));
        }
      if (P.fill > 0 && s.d > 0 && mine.length) {
        const vis = s.idx.filter((i) => any[i] > 0);
        if (vis.length) {
          const lo = ts[vis[0]],
            hi = ts[vis[vis.length - 1]],
            a = Math.min(...mine),
            b = Math.max(...mine),
            step = Math.max(0.5, +P.fill);
          const edge2 = Math.min(0.25, (s.b - s.a) / 4);
          for (const [from, to] of [
            [a, lo + edge2],
            [b, hi - edge2],
          ]) {
            const len = Math.abs(to - from);
            if (len < step * 0.8) continue;
            const n = Math.min(4, Math.ceil(len / step));
            for (let k = 1; k <= n && filled < 12; k++, filled++) mine.push(inside(from + ((to - from) * k) / n));
          }
        }
      }
      for (const t of mine) out.push(make(t));
    }
    if (!out.length) return [0.2, 0.4, 0.6, 0.8].map((u) => make(t0 + (t1 - t0) * u));
    return out.sort((a, b) => a.t - b.t);
  }
  const side = new Float32Array(N);
  for (let i = 1; i < N; i++) {
    if (sh[i] !== sh[i - 1]) continue;
    try {
      const a = cams[i - 1],
        b = cams[i],
        f = [0, 1, 2].map((k) => b.target[k] - b.position[k]),
        m = [0, 1, 2].map((k) => b.position[k] - a.position[k]);
      const fl = Math.hypot(...f) || 1,
        al = (m[0] * f[0] + m[1] * f[1] + m[2] * f[2]) / fl;
      const v =
        Math.sqrt(Math.max(0, m[0] ** 2 + m[1] ** 2 + m[2] ** 2 - al * al)) /
        (fl * Math.tan((b.fovY * Math.PI) / 360)) /
        dt;
      if (Number.isFinite(v)) side[i] = v;
    } catch {}
  }
  const sideAt = (t) => side[Math.min(N - 1, Math.max(0, Math.ceil((t - t0) / dt)))];
  const ids = cams.some((c) => c?.shotId !== undefined);
  const onPath = (c, t) => {
    if (!c?.position || !c.target) return true;
    if (ids && c.shotId === undefined) return false;
    if (!(t > t0 - 0.1 && t < t1 + 0.1)) return false;
    let a;
    try {
      a = cam(Math.min(Math.max(t, t0), t1 - 1e-6));
    } catch {
      return true;
    }
    if (!a?.position || !a.target) return true;
    const p = a.position,
      q = c.position,
      ax = a.target[0] - p[0],
      ay = a.target[1] - p[1],
      az = a.target[2] - p[2],
      bx = c.target[0] - q[0],
      by = c.target[1] - q[1],
      bz = c.target[2] - q[2];
    const la = Math.hypot(ax, ay, az) || 1,
      lb = Math.hypot(bx, by, bz) || 1,
      fov = (a.fovY * Math.PI) / 180;
    const half = Math.max(0.05, la * Math.tan(fov / 2));
    const off = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
      turn = Math.acos(Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb)));
    return !(
      off > 0.25 * half + 0.05 ||
      turn > 0.25 * fov + 0.03 ||
      (c.fovY > 0 && Math.abs(Math.log(c.fovY / fov)) > 0.25)
    );
  };
  return { t0, t1, shots, tracks, choose, make, cam, shotOf, sideAt, onPath };
}
