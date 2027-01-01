import { createEarth } from './earth.js';
import { cross, len, norm, rot, perp, mul, merge, camBasis } from './util.js';
export const FAR_EARTH = {
  altitude: 2500,
  gain: 0.45,
  knee: 0.8,
  holdExposure: 1,
  seed: 12,
  saturation: 1.05,
  far: { cover: 0.14, gain: 0.8, comma: 0.6, calm: 0.5 },
  envSize: 64,
  mirror: { on: 0 },
  visorEnv: { on: 0 },
  composeAt: [0.85, 0.6, 0.72, 0.98],
  clearAt: 0.9,
  clear: [
    [0.45, 0.3, 0.3],
    [0.53, 0.45, 0.34],
    [0.47, 0.62, 0.36],
    [0.6, 0.62, 0.36],
    [0.68, 0.55, 0.3],
  ],
};
export async function farEarth(device, c, s, i, { dir, L, track, fixed, set = {} }) {
  const o = globalThis.__cfg?.farEarth;
  if (o === false) return null;
  try {
    const K = merge(merge(FAR_EARTH, set), o && typeof o === 'object' ? o : {});
    const film = c.film,
      h = K.altitude,
      Rt = 6371,
      tan = (a) => Math.sqrt((Rt + a) ** 2 - Rt * Rt) / Rt;
    const dip0 = Math.acos(Rt / (Rt + 400)),
      t = Math.tan(dip0) * Math.pow(tan(h) / tan(400), K.bend ?? 0.3);
    const R = h / (Math.sqrt(1 + t * t) - 1),
      dip = Math.atan(t);
    let up = mul(norm(dir), -1);
    const cam = film.cameraAt(s.start + s.duration * 0.85),
      f = camBasis(cam).f;
    const ax = cross(up, perp(f, up));
    if (len(ax) > 1e-4) up = norm(rot(up, norm(ax), dip0 - dip));
    const want = { ...K, up, hostRadius: R, placedAt: 0.85 };
    const D = L.door,
      Rw = L.bay.r;
    const blocked = (p, d) => {
      const a = d[0] * d[0] + d[2] * d[2],
        b = p[0] * d[0] + p[2] * d[2],
        q = p[0] * p[0] + p[2] * p[2] - Rw * Rw;
      if (a < 1e-8) return true;
      const k = (-b + Math.sqrt(Math.max(0, b * b - a * q))) / a,
        x = p[0] + d[0] * k,
        y = p[1] + d[1] * k,
        z = p[2] + d[2] * k;
      return y < D.y0 || y > D.y1 || Math.abs((Math.atan2(x, z) * 180) / Math.PI - D.az) > D.half;
    };
    const crew = fixed
      ? (tt) => fixed[tt.toFixed(3)] || []
      : track
        ? (tt) => {
            const S = track.at(tt),
              out = [];
            for (const b of [S.a, S.b])
              if (b) for (const p of [b.head, b.chest, b.pos, ...b.legs]) out.push([...p, 0.22]);
            if (S.sat) out.push([...S.sat, 0.35]);
            return out;
          }
        : null;
    const E = await createEarth(device, {
      film,
      only: i,
      want: () => want,
      hull: { o: [0, 0, 0], blocked },
      crew,
      subject: [],
    });
    if (!E.has(i) || !E.shots[i].pipe) return null;
    globalThis.__farEarth = E;
    E.tune = (m) => E.setup(i, m);
    const old = globalThis.__earthHost?.impl;
    if (old?.render && !old.__far) {
      const r = old.render;
      old.__far = true;
      old.render = (f) => ((f.shotIndex ?? film.shotIndexAt(f.t)) === i && !E.off ? true : r(f));
    }
    return {
      resize() {},
      encode(enc, fr) {
        if (!fr.debugView && fr.targets?.views?.hdr) E.render(enc, fr);
      },
      dispose() {
        E.off = true;
        E.dispose();
      },
    };
  } catch (e) {
    console.warn('far earth skipped: ' + (e?.stack || e));
    return null;
  }
}
