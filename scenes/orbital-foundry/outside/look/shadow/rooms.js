//
import { mad, mul, norm, sub, dot, len, D2R } from '../util.js';

const v3 = (a) => Array.from(a).slice(0, 3).map(Number);
const xfP = (m, p) => [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);
const xfD = (m, p) => [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2]);
const toWorld = (R, p) => mad(mad(mad(R.o, R.x, p[0]), R.y, p[1]), R.z, p[2]);

function own(rec) {
  const ctx = rec.ctx || {},
    L = ctx.layout?.L || ctx.layout?.default || ctx.layout || {},
    F = rec.frame || ctx.frame || { point: (p) => p, dir: (d) => d };
  const h = rec.hull,
    prof = ctx.mods?.ship?.profile || ctx.mods?.ship?.default?.profile,
    out = [];
  const opening = (id) => ({ ...(L[id] || {}), ...((prof?.OPENINGS || []).find((o) => o.id === id) || {}) });
  const frameAt = (o) => {
    const a = o.th * D2R,
      y = [0, Math.cos(a), Math.sin(a)],
      r = h.at ? h.at(o.x) : h.r;
    return {
      o: v3(F.point([o.x, y[1] * r, y[2] * r])),
      x: norm(F.dir([1, 0, 0])),
      y: norm(F.dir(y)),
      z: norm(F.dir([0, -Math.sin(a), Math.cos(a)])),
    };
  };
  const H = opening('hatch'),
    B = opening('bay');
  if (H.x != null && H.th != null) {
    const A = ctx.built?.ship?.airlockSpace;
    let fr = frameAt(H),
      min = [-1.5, -(H.depth ?? 2.6), -1.3],
      max = [1.4, -0.3, 1.3];
    if (A?.matrix?.length === 16 && A.room?.min && A.room?.max) {
      const m = A.matrix;
      fr = {
        o: v3(F.point(xfP(m, [0, 0, 0]))),
        x: norm(F.dir(xfD(m, [1, 0, 0]))),
        y: norm(F.dir(xfD(m, [0, 1, 0]))),
        z: norm(F.dir(xfD(m, [0, 0, 1]))),
      };
      min = v3(A.room.min);
      max = v3(A.room.max);
    }
    out.push({ id: 'hatch', ...fr, min, max, door: [(H.len ?? 1.5) / 2, (H.w ?? 1.2) / 2], wall: 0.5 });
  }
  if (B.x != null && B.th != null) {
    const hl = (B.len ?? 1.8) / 2,
      hw = (B.w ?? 1.4) / 2;
    out.push({
      id: 'bay',
      ...frameAt(B),
      min: [-hl, -Math.max(B.depth ?? 0.5, 0.6), -hw],
      max: [hl, 0, hw],
      door: [hl, hw],
      wall: 0.4,
    });
  }
  return out;
}

/*                                                                                                       */
export function roomsOf(rec, sun, cams, light = {}) {
  let rooms = rec.lightScene?.rooms,
    lamps = rec.lightScene?.lamps || [];
  if (!Array.isArray(rooms)) {
    try {
      rooms = own(rec);
    } catch {
      rooms = [];
    }
    lamps = [];
  }
  const Rm = light?.room || {},
    out = [];
  rooms.forEach((R, i) => {
    if (!R?.o || !R.min || !R.max || !R.door) return;
    const dist = Math.min(...cams.map((c) => len(sub(c.p, R.o))));
    if (dist > 7) return;
    const O = Rm[R.id] || {},
      wall = O.wall ?? R.wall ?? 0.5;
    const d = [dot(sun, R.x), dot(sun, R.y), dot(sun, R.z)],
      area = 4 * R.door[0] * R.door[1];
    //
    const door = 0.06 * (Rm.door ?? 1) + Math.max(d[1], 0) * (Rm.throat ?? 0.08) * (O.throat ?? 1);
    //
    let src = [0, 0, 0],
      w = 0;
    if (d[1] > 0.03) {
      const v = mul(d, -1);
      let t = 1e9;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(v[a]) < 1e-6) continue;
        const ta = (v[a] > 0 ? R.max[a] : R.min[a]) / v[a];
        if (ta > 0 && ta < t) t = ta;
      }
      if (t < 1e8) {
        const fl = (area * d[1] * wall * (Rm.bounce ?? 3) * (O.bounce ?? 1)) / Math.PI;
        src = mad(src, toWorld(R, mul(v, t * 0.95)), fl);
        w += fl;
      }
    }
    for (const l of lamps)
      if (l.room === i && l.a) {
        const fl = (l.k || 0) * (Rm.lamps ?? 0.08) * (O.lamps ?? 1);
        src = mad(src, mul(mad(l.a, l.b || l.a), 0.5), fl);
        w += fl;
      }
    const at = w > 0 ? mul(src, 1 / w) : toWorld(R, [0, R.min[1], 0]),
      mid = toWorld(R, [(R.min[0] + R.max[0]) / 2, (R.min[1] + R.max[1]) / 2, (R.min[2] + R.max[2]) / 2]);
    const lead = norm(mad(mul(R.y, door + 1e-3), norm(sub(at, mid)), Math.min(w, 1)));
    out.push({ ...R, dist, doorW: door, src: at, srcW: w, lead });
  });
  return out.sort((a, b) => a.dist - b.dist);
}
