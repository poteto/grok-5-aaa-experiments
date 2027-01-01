const num = (v) => (typeof v === 'number' && isFinite(v) ? v : v === true ? 1 : 0);

export async function loadPatches(ctx, shotName) {
  const out = [];
  try {
    if (!ctx.get?.('set-ground') || !ctx.loadJSON) return out;
    let meta = await ctx.loadJSON('../set-ground/data/ground.json');
    if (!Array.isArray(meta)) meta = meta?.patches || meta?.list || [];
    await Promise.all(
      meta.map(async (m) => {
        try {
          if (!m || (m.shot && m.shot !== shotName)) return;
          const { nx, nf } = m,
            N = nx * nf;
          if (!(N > 4 && m.o && m.r && m.f && m.W > 0 && m.D > 0 && isFinite(m.lo) && isFinite(m.hi))) return;
          const bin = await ctx.load(`../set-ground/data/${m.name}.bin`);
          const buf = ArrayBuffer.isView(bin) ? bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) : bin;
          if (buf.byteLength !== N * 3) return;
          const Q = new Uint16Array(buf, 0, N),
            C = new Uint8Array(buf, N * 2, N);
          const wx = (x, f) => m.o[0] + m.r[0] * x + m.f[0] * f,
            wz = (x, f) => m.o[1] + m.r[1] * x + m.f[1] * f;
          const D = new Float32Array(289);
          if (m.base?.length === 289)
            for (let j = 0; j < 17; j++)
              for (let i = 0; i < 17; i++) {
                const x = m.x0 + (m.W * i) / 16,
                  f = m.f0 + (m.D * j) / 16;
                const d = ctx.terrain.height(wx(x, f), wz(x, f)) - m.base[j * 17 + i];
                D[j * 17 + i] = Math.abs(d) < 0.01 ? 0 : d;
              }
          const corr = (x, f) => {
            const u = Math.min(15.999, Math.max(0, ((x - m.x0) / m.W) * 16)),
              v = Math.min(15.999, Math.max(0, ((f - m.f0) / m.D) * 16)),
              i = u | 0,
              j = v | 0,
              a = u - i,
              b = v - j,
              o = j * 17 + i;
            return (D[o] * (1 - a) + D[o + 1] * a) * (1 - b) + (D[o + 17] * (1 - a) + D[o + 18] * a) * b;
          };
          let mask = null,
            mw = 0,
            mh = 0;
          const path = /path|soil|dirt|turf|litter/i.test(m.name);
          if (!path && typeof OffscreenCanvas !== 'undefined')
            try {
              const r = await fetch(ctx.url(`../set-ground/data/${m.name}-l.jpg`));
              if (r.ok) {
                const im = await createImageBitmap(await r.blob(), {
                  premultiplyAlpha: 'none',
                  colorSpaceConversion: 'none',
                });
                mw = Math.min(256, Math.max(16, Math.round(m.W * 8)));
                mh = Math.min(256, Math.max(16, Math.round(m.D * 8)));
                const g = new OffscreenCanvas(mw, mh).getContext('2d', { willReadFrequently: true });
                g.drawImage(im, 0, 0, mw, mh);
                im.close?.();
                const px = g.getImageData(0, 0, mw, mh).data;
                mask = new Float32Array(mw * mh);
                for (let i = 0; i < mw * mh; i++) mask[i] = px[i * 4 + 2] / 255;
              }
            } catch {
              mask = null;
            }
          out.push({
            name: m.name,
            path,
            near(x, z, k) {
              const dx = x - m.o[0],
                dz = z - m.o[1],
                lx = dx * m.r[0] + dz * m.r[1] - m.x0,
                lf = dx * m.f[0] + dz * m.f[1] - m.f0;
              return lx > -k && lf > -k && lx < m.W + k && lf < m.D + k;
            },
            at(x, z) {
              const dx = x - m.o[0],
                dz = z - m.o[1];
              const lx = dx * m.r[0] + dz * m.r[1],
                lf = dx * m.f[0] + dz * m.f[1];
              const u = (lx - m.x0) / m.W,
                v = (lf - m.f0) / m.D;
              if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
              const k = Math.round(v * (nf - 1)) * nx + Math.round(u * (nx - 1));
              if (C[k] < 2) return null;
              const h = m.lo + (Q[k] / 65535) * (m.hi - m.lo) + corr(lx, lf);
              return [h, path ? 0 : mask ? mask[((v * mh) | 0) * mw + ((u * mw) | 0)] : -1];
            },
          });
        } catch {}
      }),
    );
  } catch {}
  return out;
}

export function rockField(ctx, S, shot, G, height, patches = []) {
  const api = ctx.get?.('set-ground') || {};
  const pick = (...names) => {
    for (const n of names) if (typeof api[n] === 'function') return api[n].bind(api);
    return null;
  };
  const apiRock = pick('rockAt', 'rock', 'isRock', 'outcropAt'),
    apiH = pick('heightAt', 'height');
  const zones = (S.zones || []).filter(
    (q) =>
      q.grass !== undefined && q.grass < 0.3 && (q.by === 'ground' || q.owner === 'ground' || (q.fn && q.scrub === 0)),
  );
  const anchors = Object.entries(S.anchors || {})
    .filter(
      ([k, a]) =>
        a &&
        isFinite(a.x) &&
        (a.owner === 'ground' || /rock|outcrop|slab|ledge|crag|boulder/i.test(k)) &&
        !/path/i.test(k) &&
        (!a.shot || a.shot === shot.name),
    )
    .map(([k, a]) => ({ k, ...a }));
  const cov = {};
  const cache = new Map();
  const sample = (x, z) => {
    const i = Math.round(x * 5),
      j = Math.round(z * 5),
      key = (i + 8192) * 16384 + j + 8192;
    let s = cache.get(key);
    if (s) return s;
    x = i / 5;
    z = j / 5;
    let h = height(x, z),
      rock = 0,
      bare = 0,
      built = 0,
      inPath = false;
    const h0 = h;
    for (const p of patches) {
      const q = p.at(x, z);
      if (!q) continue;
      if (q[0] > h) h = q[0];
      if (p.path) {
        inPath = true;
        continue;
      }
      rock = Math.max(rock, q[1] >= 0 ? q[1] : Math.min(1, Math.max(0, (q[0] - h0 - 0.06) * 8)));
    }
    try {
      if (apiH) {
        const v = apiH(x, z);
        if (typeof v === 'number' && isFinite(v) && v > h && v < h0 + 8) h = v;
      }
      if (apiRock) rock = Math.max(rock, num(apiRock(x, z)));
    } catch {
      /* ignore */
    }
    for (const q of zones)
      if (x >= q.box[0] && z >= q.box[1] && x <= q.box[2] && z <= q.box[3]) {
        const w = (1 - q.grass) * q.w(x, z);
        bare = Math.max(bare, w);
        if (!inPath) rock = Math.max(rock, w);
      }
    if (G?.coverAt) {
      G.coverAt(x, z, cov);
      built = cov.built || 0;
      bare = Math.max(bare, cov.path || 0);
      if (cov.rock > 0 && !built && !patches.some((p) => p.path && p.near(x, z, 1.5))) rock = Math.max(rock, cov.rock);
    }
    if (!patches.length && !zones.length && !apiRock)
      for (const a of anchors) {
        const r = (a.r || 1.5) * 0.7;
        rock = Math.max(rock, Math.min(1, Math.max(0, (r - Math.hypot(x - a.x, z - a.z)) * 2)));
      }
    s = { h, rock, bare: Math.max(bare, rock), built };
    cache.set(key, s);
    return s;
  };
  const crowns = [],
    cl = ctx.get?.('trees.crowns') || G?.crowns || [];
  if (Array.isArray(cl))
    for (const c of cl) {
      if (!c || !isFinite(c.x)) continue;
      const d = Math.hypot(c.x - shot.cam.position[0], c.z - shot.cam.position[2]);
      if (d > 70) continue;
      const [u, , z] = shot.project([c.x, c.y || 0, c.z]);
      if (z > 0 && u > -0.2 && u < 1.2)
        crowns.push({ x: c.x, z: c.z, u, d, r: c.r || 1, w: (c.r || 1) / z / (2 * (shot.t || 0.25) * 1.78) });
    }
  return {
    anchors,
    sample,
    crowns,
    rock: (x, z) => sample(x, z).rock,
    height: (x, z) => {
      let h = height(x, z);
      for (const p of patches) {
        const q = p.at(x, z);
        if (q && q[0] > h) h = q[0];
      }
      if (apiH)
        try {
          const v = apiH(x, z);
          if (typeof v === 'number' && isFinite(v) && v > h && v < h + 8) h = v;
        } catch {
          /* ignore */
        }
      return h;
    },
  };
}

export function chooseSpot(F, shot, G, want, taken) {
  const { u, d, r, du = 0.06, dd = 5, uMin = 0.03, uMax = 0.4, gap = 1.0, ugap = 0.05 } = want;
  const P = shot.cam.position;
  let best = null,
    bs = -1e9;
  const nu = 14,
    nd = 16;
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nd; j++) {
      const uu = u + du * ((i / nu) * 2 - 1),
        dist = d + dd * ((j / nd) * 2 - 1);
      if (uu < uMin || uu > uMax) continue;
      const [x, z] = shot.xzAt(uu, dist);
      const s0 = F.sample(x, z);
      let sc = -Math.hypot((uu - u) / du, (dist - d) / dd) * 0.8;
      if (s0.bare > 0.3) sc -= 6;
      if (s0.built > 0.1) sc -= 20;
      if (G?.underCrown && G.underCrown(x, z) > 0.3) sc -= want.crown ?? 3;
      for (const t of taken) {
        const sep = Math.hypot(t.x - x, t.z - z) - t.r - r;
        if (sep < gap) sc -= 4 * (gap - sep);
        const su = Math.abs(t.u - uu);
        if (su < ugap && Math.abs(t.d - dist) < (want.dgap ?? 9)) sc -= 3 * (1 - su / ugap);
      }
      if (want.avoid) sc -= want.avoid(uu, dist, x, z);
      for (const c of F.crowns || []) {
        const sep = Math.hypot(c.x - x, c.z - z) - c.r - r;
        if (sep < 0.5) sc -= 3 * (0.5 - sep);
        const su = Math.abs(c.u - uu) - c.w;
        if (want.clear && su < want.clear) sc -= 4 * (1 - Math.max(0, su) / want.clear);
      }
      const vx = (x - P[0]) / dist,
        vz = (z - P[2]) / dist;
      let ex = 0,
        ez = 0,
        near = 0,
        inside = 0,
        front = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 6.2832,
          cx = Math.cos(a),
          cz = Math.sin(a);
        inside += F.sample(x + cx * r * 0.6, z + cz * r * 0.6).bare;
        const w = Math.max(
          F.rock(x + cx * (r + 0.3), z + cz * (r + 0.3)),
          0.7 * F.rock(x + cx * (r + 1.0), z + cz * (r + 1.0)),
        );
        if (w > 0.3) {
          ex += cx * w;
          ez += cz * w;
          near += w;
          if (cx * vx + cz * vz > 0.5) front += w;
        }
      }
      sc -= inside * 0.8;
      let edge = null;
      if (near > 0.5) {
        const l = Math.hypot(ex, ez) || 1;
        edge = [ex / l, ez / l];
        sc += (want.pull ?? 4) + Math.min(near, 3) * 0.4 - front * 0.5;
      }
      if (sc > bs) {
        bs = sc;
        best = { x, z, u: uu, d: dist, r, edge };
      }
    }
  return best;
}
