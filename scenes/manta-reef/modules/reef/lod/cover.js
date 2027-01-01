const REF = Math.tan((54 * Math.PI) / 360);
export const fovRad = (f) => (f == null ? (50 * Math.PI) / 180 : f < Math.PI ? f : (f * Math.PI) / 180);

export function view(cam, reach, margin, src, shot = -1, aspect = 16 / 9) {
  const p = cam.position,
    t = cam.target;
  let fx = t[0] - p[0],
    fy = t[1] - p[1],
    fz = t[2] - p[2];
  const l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  const up = cam.up || [0, 1, 0];
  let rx = fy * up[2] - fz * up[1],
    ry = fz * up[0] - fx * up[2],
    rz = fx * up[1] - fy * up[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const ux = ry * fz - rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy - ry * fx;
  const ty = Math.tan(fovRad(cam.fovY) / 2),
    tx = ty * aspect;
  return {
    x: p[0],
    y: p[1],
    z: p[2],
    fx,
    fy,
    fz,
    rx,
    ry,
    rz,
    ux,
    uy,
    uz,
    tx,
    ty,
    kx: Math.hypot(1, tx),
    ky: Math.hypot(1, ty),
    lens: ty / REF,
    reach,
    margin,
    src,
    shot,
    w: 1,
  };
}

export function filmViews(film, o) {
  if (o.times)
    return [].concat(o.times).map((t) => {
      const v = view(
        film.camera(t),
        o.filmReach,
        o.margin,
        'film',
        Math.max(
          0,
          (film.shots || []).findIndex((s) => t >= s.start && t < s.end),
        ),
      );
      v.t = t;
      v.w = o.filmWeight ?? 1;
      v.tag = 'film';
      v.cam = film.camera(t);
      return v;
    });
  const out = [],
    D = film.duration || 36;
  const shots = film.shots?.length ? film.shots : [{ start: 0, end: D }];
  shots.forEach((s, k) => {
    const len = s.end - s.start;
    if (!(len > 0)) return;
    const n = Math.max(2, Math.ceil(len * (o.rate || 2)));
    for (let i = 0; i <= n; i++) {
      const t = Math.min(s.end - 1e-3, s.start + (len * i) / n),
        c = film.camera(t);
      if (!c?.position) continue;
      const v = view(c, o.filmReach, o.margin, 'film', k);
      v.t = t;
      v.w = o.filmWeight ?? 1;
      v.tag = 'film';
      v.cam = c;
      v.lim = Math.max(o.filmReach, o.farReach || 0);
      if (o.focus?.some((F) => t >= F[0] && t <= F[1])) v.w *= o.focusWeight ?? 1;
      out.push(v);
    }
  });
  return out;
}

export function tourCam(l, k, drift = 0) {
  const d0 = Math.hypot(...l.from.map((v, i) => v - l.target[i])),
    d1 = Math.hypot(...l.to.map((v, i) => v - l.target[i]));
  const u = d0 > d1 ? (d0 - d0 * Math.pow(d1 / d0, k)) / (d0 - d1) : k;
  const p = l.from.map((v, i) => v + (l.to[i] - v) * u),
    f = l.target.map((v, i) => v - p[i]),
    h = Math.hypot(f[0], f[2]) || 1;
  const s = [(-f[2] / h) * drift, 0, (f[0] / h) * drift];
  return { position: p.map((q, i) => q + s[i]), target: l.target.map((q, i) => q + s[i] * 0.6), fovY: l.fovY || 54 };
}
export function tourViews(legs, o) {
  const out = [];
  for (const l of legs || []) {
    const len = Math.hypot(...l.from.map((v, i) => v - l.to[i])),
      n = Math.max(4, Math.ceil(len / 1.1));
    const add = (k, dr, w) => {
      const c = tourCam(l, k, dr),
        v = view(c, o.tourReach, o.tourMargin ?? 0.2, 'tour');
      v.cam = c;
      v.tag = l.name;
      v.w = w * (o.tourWeight ?? 1.5);
      v.k = k;
      out.push(v);
    };
    for (let i = 0; i <= n; i++) add(i / n, 0, 0.5 + 1.5 * (i / n) ** 2);
    add(1, l.drift ?? 0.4, 2);
  }
  return out;
}

export function compare(A, B) {
  let move = 0,
    turn = 0,
    zoom = 0;
  if (!A.length || !B.length) return { move: A.length === B.length ? 0 : 1e9, turn: 0, zoom: 0 };
  for (const b of B) {
    let a = null,
      bd = 1e9;
    for (const q of A) {
      const d = Math.abs(q.t - b.t);
      if (d < bd) {
        bd = d;
        a = q;
      }
    }
    move = Math.max(move, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    turn = Math.max(turn, (Math.acos(Math.min(1, b.fx * a.fx + b.fy * a.fy + b.fz * a.fz)) * 180) / Math.PI);
    zoom = Math.max(zoom, (Math.abs(Math.atan(b.ty) - Math.atan(a.ty)) * 360) / Math.PI);
  }
  return { move, turn, zoom };
}

export class Points {
  constructor(cap = 1 << 16) {
    this.P = new Float32Array(cap * 3);
    this.A = new Float32Array(cap);
    this.id = new Int32Array(cap);
    this.n = 0;
  }
  add(x, y, z, a, id) {
    if (this.n === this.A.length) {
      const g = (q, k) => {
        const r = new q.constructor(q.length * 2);
        r.set(q);
        return r;
      };
      this.P = g(this.P);
      this.A = g(this.A);
      this.id = g(this.id);
    }
    const i = this.n++;
    this.P[i * 3] = x;
    this.P[i * 3 + 1] = y;
    this.P[i * 3 + 2] = z;
    this.A[i] = a;
    this.id[i] = id;
  }
  flush() {
    if (this.acc > 0) this.add(this.lx, this.ly, this.lz, this.acc, this.ow);
    this.acc = 0;
  }
  mesh(F, I, owner, cell = 0.08, tally) {
    for (let t = 0, k = 0; t < I.length; t += 3, k++) {
      const a = I[t] * 8,
        b = I[t + 1] * 8,
        c = I[t + 2] * 8,
        ax = F[a],
        ay = F[a + 1],
        az = F[a + 2];
      const ux = F[b] - ax,
        uy = F[b + 1] - ay,
        uz = F[b + 2] - az,
        vx = F[c] - ax,
        vy = F[c + 1] - ay,
        vz = F[c + 2] - az;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        ar = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
      const ow = owner(t);
      if (tally) tally(ar);
      if (ar < cell * cell) {
        if (ow !== this.ow && this.acc > 0) this.flush();
        this.acc = (this.acc || 0) + ar;
        this.ow = ow;
        this.lx = ax;
        this.ly = ay;
        this.lz = az;
        if (this.acc >= cell * cell * 0.5) this.flush();
        continue;
      }
      const n = Math.min(6, Math.ceil(Math.sqrt(ar) / cell)),
        id = ow;
      for (let s = 0; s < n * n; s++) {
        let p = ((s % n) + 0.5) / n,
          q = (Math.floor(s / n) + 0.5) / n;
        if (p + q > 1) {
          p = 1 - p;
          q = 1 - q;
        }
        this.add(ax + ux * p + vx * q, ay + uy * p + vy * q, az + uz * p + vz * q, ar / (n * n), id);
      }
    }
    this.flush();
  }
}

export function survey(views, pts, owners, o = {}) {
  const W = o.rw || 96,
    H = Math.round((W * 9) / 16),
    N = W * H;
  const D = new Float32Array(N),
    C = new Float32Array(N),
    Z = new Float32Array(pts.n),
    K = new Int32Array(pts.n),
    Wt = new Float32Array(pts.n);
  const best = new Float32Array(owners).fill(Infinity),
    dist = new Float32Array(owners),
    who = new Int32Array(owners).fill(-1);
  const seen = new Float32Array(owners),
    peak = new Float32Array(owners),
    frame = new Float32Array(owners),
    near = new Float32Array(owners).fill(Infinity),
    touched = [],
    far = new Float32Array(owners),
    far2 = new Float32Array(owners);
  const side = () => ({
    eff: new Float32Array(owners).fill(Infinity),
    d: new Float32Array(owners),
    who: new Int32Array(owners).fill(-1),
    seen: new Float32Array(owners),
    peak: new Float32Array(owners),
    far: new Float32Array(owners),
    top: new Int32Array(owners).fill(-1),
  });
  const FS = side(),
    TS = side();
  const n = pts.n;
  const G = 4,
    cells = new Map(),
    key = new Int32Array(n),
    P0 = pts.P;
  for (let i = 0; i < n; i++) {
    const k = (Math.floor(P0[i * 3] / G) + 512) * 1024 + Math.floor(P0[i * 3 + 2] / G) + 512;
    key[i] = k;
    let c = cells.get(k);
    if (!c)
      cells.set(
        k,
        (c = {
          x: (Math.floor(k / 1024) - 512 + 0.5) * G,
          z: ((k % 1024) - 512 + 0.5) * G,
          n: 0,
          a: 0,
          f: 0,
          y0: 1e9,
          y1: -1e9,
        }),
      );
    c.n++;
    const y = P0[i * 3 + 1];
    if (y < c.y0) c.y0 = y;
    if (y > c.y1) c.y1 = y;
  }
  const CL = [...cells.values()];
  let at = 0;
  for (const c of CL) {
    c.a = c.f = at;
    at += c.n;
  }
  const P = new Float32Array(n * 3),
    A = new Float32Array(n),
    id = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const j = cells.get(key[i]).f++;
    P[j * 3] = P0[i * 3];
    P[j * 3 + 1] = P0[i * 3 + 1];
    P[j * 3 + 2] = P0[i * 3 + 2];
    A[j] = pts.A[i];
    id[j] = pts.id[i];
  }
  const share = o.marginShare ?? 0.25;
  for (let vi = 0; vi < views.length; vi++) {
    const v = views[vi],
      lim = v.lim || v.reach,
      far_ = lim + 2,
      SD = v.src === 'film' ? FS : TS;
    const wide = 1 + v.margin / 8,
      sx = W / 2 / (v.tx * wide),
      sy = H / 2 / (v.ty * wide),
      pixA = 0.3 * sx * sy;
    D.fill(Infinity);
    C.fill(0);
    let m = 0;
    for (const c of CL) {
      const cx = c.x - v.x,
        cz = c.z - v.z,
        cy = (c.y0 + c.y1) / 2 - v.y,
        R = Math.sqrt(G * G * 0.5 + ((c.y1 - c.y0) / 2) ** 2),
        d2 = cx * cx + cz * cz;
      if (d2 > (far_ + G) ** 2) continue;
      const cf = cx * v.fx + cy * v.fy + cz * v.fz;
      if (cf < -R) continue;
      if (
        Math.abs(cx * v.rx + cy * v.ry + cz * v.rz) > cf * v.tx * wide + R * v.kx * 1.1 ||
        Math.abs(cx * v.ux + cy * v.uy + cz * v.uz) > cf * v.ty * wide + R * v.ky * 1.1
      )
        continue;
      const st = cf > 12 ? 3 : cf > 7 ? 2 : 1,
        wa = pixA * st;
      for (let i = c.a, e = c.a + c.n; i < e; i += st) {
        const x = P[i * 3] - v.x,
          y = P[i * 3 + 1] - v.y,
          z = P[i * 3 + 2] - v.z,
          f = x * v.fx + y * v.fy + z * v.fz;
        if (f < 0.2 || f > far_) continue;
        const inv = 1 / f,
          px = (x * v.rx + y * v.ry + z * v.rz) * inv * sx + W / 2,
          py = (x * v.ux + y * v.uy + z * v.uz) * inv * sy + H / 2;
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const k = (py | 0) * W + (px | 0),
          w = A[i] * wa * inv * inv;
        Z[m] = f;
        K[m] = k;
        Wt[m] = w;
        IDX[m++] = i;
        if (f < D[k]) D[k] = f;
      }
    }
    for (let j = 0; j < m; j++) if (Z[j] < D[K[j]] + 0.4) C[K[j]] += Wt[j];
    touched.length = 0;
    for (let j = 0; j < m; j++) {
      const i = IDX[j],
        ow = id[i];
      if (ow < 0) continue;
      const k = K[j],
        f = Z[j],
        gap = f - D[k];
      let vis = 1;
      if (gap > 0.4) {
        vis = Math.max(0, 1 - C[k] * 1.5);
        if (gap > 1.2) vis *= 0.4;
        if (vis < 0.15) continue;
      }
      const x = P[i * 3] - v.x,
        y = P[i * 3 + 1] - v.y,
        z = P[i * 3 + 2] - v.z,
        d = Math.sqrt(x * x + y * y + z * z);
      if (d > lim + v.margin * 0.5) continue;
      if (frame[ow] === 0) touched.push(ow);
      frame[ow] += (Math.min(Wt[j], 4) * vis) / N + 1e-12;
      if (d < near[ow]) near[ow] = d;
    }
    for (const ow of touched) {
      const s = frame[ow],
        d = near[ow];
      frame[ow] = 0;
      near[ow] = Infinity;
      if (s >= (o.minShare ?? 1.5e-4)) {
        if (d > far2[ow]) far2[ow] = d;
        if (d * v.lens > SD.far[ow]) SD.far[ow] = d * v.lens;
      }
      if (d > v.reach + v.margin * 0.5) continue;
      seen[ow] += s * v.w;
      if (s > peak[ow]) {
        peak[ow] = s;
        far[ow] = d;
      }
      SD.seen[ow] += s * v.w;
      if (s > SD.peak[ow]) {
        SD.peak[ow] = s;
        SD.top[ow] = vi;
      }
      if (s < (o.minShare ?? 1.5e-4)) continue;
      const eff = Math.max(Math.min(d, 1.5), d - v.margin * share) * v.lens;
      if (eff < best[ow]) {
        best[ow] = eff;
        dist[ow] = d;
        who[ow] = vi;
      }
      if (eff < SD.eff[ow]) {
        SD.eff[ow] = eff;
        SD.d[ow] = d;
        SD.who[ow] = vi;
      }
    }
  }
  return { best, dist, who, seen, peak, far: far2, F: FS, T: TS };
}
let IDX = new Int32Array(1 << 16);
export function measure(views, pts, owners, o) {
  if (IDX.length < pts.n) IDX = new Int32Array(pts.n);
  return survey(views, pts, owners, o);
}

const CURVE0 = [
  [1.5, 12],
  [2, 10],
  [4, 6],
  [7, 4],
  [10, 3],
  [14, 2],
  [18, 1.6],
];
export function density(d, CURVE = CURVE0) {
  if (d <= CURVE[0][0]) return CURVE[0][1];
  for (let i = 1; i < CURVE.length; i++)
    if (d <= CURVE[i][0]) {
      const [a, p] = CURVE[i - 1],
        [b, q] = CURVE[i],
        u = Math.log(d / a) / Math.log(b / a);
      return p * Math.pow(q / p, u);
    }
  return CURVE[CURVE.length - 1][1];
}
export const edgeAt = (d) => Math.max(0.006, ((d > 3 ? 3 : 4) * Math.max(d, 1.6) * 2 * REF) / 1080);

export function fit(items, total, o = {}) {
  const tilt = o.tilt ?? 1.2,
    hold = o.hold ?? 8,
    least = o.least ?? 1.6;
  const want = items.reduce((s, c) => s + c.budget, 0);
  for (const c of items) {
    c.scale = 1;
    c.rank = (c.seen + 1e-6) / Math.pow(c.tris + 500, 0.6) / Math.pow(Math.max(1.5, c.eff), 1.5);
  }
  if (want <= total) return { kept: items, want, scale: 1, dropped: 0 };
  const L = items.slice().sort((a, b) => b.rank - a.rank || a.eff - b.eff);
  const wt = L.map((c) => Math.pow(2.5 / Math.max(1.5, c.eff), tilt));
  const solve = (n) => {
    let base = 0;
    for (let i = 0; i < n; i++) base += L[i].tris;
    if (base >= total) return 0;
    let lo = 0,
      hi = 1e4;
    for (let k = 0; k < 50; k++) {
      const s = (lo + hi) / 2;
      let t = base;
      for (let i = 0; i < n; i++) t += (L[i].budget - L[i].tris) * Math.min(1, s * wt[i]);
      if (t > total) hi = s;
      else lo = s;
    }
    return lo;
  };
  const ok = (n, s) => {
    let a = 0,
      b = 0,
      c0 = 0,
      c1 = 0;
    for (let i = 0; i < n; i++) {
      const c = L[i],
        g = c.tris + (c.budget - c.tris) * Math.min(1, s * wt[i]);
      c0 += c.tris;
      c1 += g;
      if (c.eff < 2.6) {
        a += c.tris;
        b += g;
      }
    }
    return (!a || b / a >= hold) && c1 / c0 >= least;
  };
  let n = L.length,
    s = solve(n);
  while (n > 8 && !ok(n, s)) {
    n = Math.floor(n * 0.94);
    s = solve(n);
  }
  const floor = o.floor ?? 1.4;
  let idx = L.slice(0, n).map((_, i) => i);
  for (let r = 0; r < 4; r++) {
    const keep = idx.filter((i) => 1 + (L[i].budget / L[i].tris - 1) * Math.min(1, s * wt[i]) >= floor);
    if (keep.length === idx.length || keep.length < 8) break;
    idx = keep;
    let base = 0;
    for (const i of idx) base += L[i].tris;
    let lo = 0,
      hi = 1e4;
    for (let k = 0; k < 50; k++) {
      const q = (lo + hi) / 2;
      let t = base;
      for (const i of idx) t += (L[i].budget - L[i].tris) * Math.min(1, q * wt[i]);
      if (t > total) hi = q;
      else lo = q;
    }
    s = lo;
  }
  const kept = idx.map((i) => {
    const c = L[i];
    c.scale = Math.min(1, s * wt[i]);
    c.budget = Math.round(c.tris + (c.budget - c.tris) * c.scale);
    return c;
  });
  return { kept, want, scale: s, dropped: L.length - kept.length };
}

export function split(items, total, o = {}) {
  const hasT = items.some((c) => c.ts > 0),
    hasF = items.some((c) => c.fs > 0);
  const filmT = !hasT ? total : !hasF ? 0 : total * (o.filmShare ?? 0.6);
  const got = new Map();
  const take = (L, cap, B, G, flag, even) => {
    const groups = [...new Set(L.map((c) => c[G]))],
      used = new Map(groups.map((g) => [g, 0]));
    let spent = 0;
    for (const pass of [0, 1])
      for (const c of L) {
        if (c[flag]) continue;
        const add = Math.max(0, c[B] - (got.get(c) || 0));
        if (spent + add > cap || (!pass && used.get(c[G]) + add > (cap / groups.length) * even)) continue;
        spent += add;
        used.set(c[G], used.get(c[G]) + add);
        c[flag] = true;
        got.set(c, Math.max(c[B], got.get(c) || 0));
      }
    return spent;
  };
  const F = items.filter((c) => c.fs > 0).sort((a, b) => b.fs - a.fs || a.eff - b.eff),
    T = items.filter((c) => c.ts > 0).sort((a, b) => b.ts - a.ts || a.eff - b.eff);
  const up = (L, cap, B) => {
    const w = L.reduce((s, c) => s + c[B], 0),
      k = Math.min(o.boost ?? 1.25, cap / Math.max(1, w));
    if (k > 1) for (const c of L) c[B] *= k;
  };
  up(F, filmT, 'fb');
  up(T, total - filmT, 'tb');
  const film = take(F, filmT, 'fb', 'shot', 'forFilm', 1.15),
    tour = take(T, total - film, 'tb', 'leg', 'forTour', 1.1);
  const more = total - film - tour > 1e5 ? take(F, total - film - tour, 'fb', 'shot', 'forFilm', 1e9) : 0;
  const kept = [];
  for (const [c, b] of got) {
    c.budget = Math.round(b);
    c.scale = 1;
    kept.push(c);
  }
  return {
    kept,
    want: items.reduce((s, c) => s + c.budget, 0),
    scale: 1,
    dropped: items.length - kept.length,
    film: Math.round(film + more),
    tour: Math.round(tour),
  };
}
