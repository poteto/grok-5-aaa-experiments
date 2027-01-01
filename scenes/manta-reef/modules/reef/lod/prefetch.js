import { view } from './cover.js';

function planes(v, grow = 1.05) {
  const P = new Float32Array(20),
    tx = v.tx * grow,
    ty = v.ty * grow;
  let k = 0;
  const put = (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    P[k++] = x;
    P[k++] = y;
    P[k++] = z;
    P[k++] = -(x * v.x + y * v.y + z * v.z);
  };
  for (const s of [1, -1]) put(v.fx * tx + s * v.rx, v.fy * tx + s * v.ry, v.fz * tx + s * v.rz);
  for (const s of [1, -1]) put(v.fx * ty + s * v.ux, v.fy * ty + s * v.uy, v.fz * ty + s * v.uz);
  put(v.fx, v.fy, v.fz);
  return P;
}

export function prefetcher(engine, lead, collect, wrap = false) {
  let tl = null,
    cuts = [],
    last = '';
  const out = { list: null, n: 0 };
  return (t, key) => {
    if (!(lead > 0) || engine.cameraIsOverride) return null;
    if (engine.timeline !== tl || key !== last) {
      tl = engine.timeline;
      last = key;
      cuts = [];
      if (typeof tl?.camera === 'function' && tl.shots?.length > 1) {
        for (const c of tl.cuts || tl.shots.slice(1).map((s) => s.start)) cuts.push({ at: c, t: c });
        if ((wrap || tl.loop !== false) && tl.duration > 0) cuts.push({ at: tl.duration, t: 0 });
      }
    }
    for (const cut of cuts) {
      const left = cut.at - t;
      if (!(left > 0 && left <= lead)) continue;
      let L = cut.list;
      if (!L) {
        const best = new Map(),
          cam = tl.camera(cut.t);
        if (cam?.position && cam.target)
          collect(cam, planes(view(cam, 60, 0, 'film', -1, engine.width / engine.height || 16 / 9)), (s, g, r) => {
            const pg = s.groupPage[g];
            if (!(pg > 0)) return;
            const id = s.id * 65536 + pg,
              b = best.get(id);
            if (!b) best.set(id, { s, g, r });
            else if (r > b.r) b.r = r;
          });
        L = cut.list = [...best.values()].sort((a, b) => b.r - a.r);
      }
      out.list = L;
      out.n = Math.ceil(L.length * Math.min(1, (1 - left / lead) / 0.75));
      return out;
    }
    return null;
  };
}
