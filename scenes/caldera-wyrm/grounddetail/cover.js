import { bakeCover } from './cover-bake.js';
import { PATTERN, LAYER } from './cover-wgsl.js';

function half(v) {
  const f = new Float32Array(1),
    u = new Uint32Array(f.buffer);
  f[0] = v;
  const x = u[0];
  const s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 0xff) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}

export async function buildCover(E, site, cfg, film) {
  const t0 = performance.now(),
    g = E.g;
  if (!g || !E.pass || !E.render) throw new Error('cover: engine has no pass interface');
  const cheap = cfg.quality === 'cheap' || !!site.cheap;
  const S = cheap ? 128 : 256;
  const patP = g.compute('grounddetail/cover-bake', PATTERN(S));
  const B = bakeCover(E, site, { cheap, gain: cfg.gain, strict: cfg.strict, cells: cheap ? 9000 : 15000 });
  const t1 = performance.now(),
    bytes0 = g.bytes;
  const own = [],
    keep = (r) => (own.push(r), r);
  const mips = Math.log2(S) + 1;
  const pat = keep(g.tex(S, S, 'rgba8unorm', { mips, label: 'cover/pat' }));
  const both = new Uint8Array(B.map.length * 2);
  both.set(B.map);
  both.set(B.aux, B.map.length);
  const map = keep(g.upload(B.nx, B.nz * 2, both, 'rgba8unorm', { label: 'cover/map' }));
  const hx = B.nx >> 1,
    hz = B.nz >> 1,
    hb = new Uint16Array(hx * hz);
  for (let j = 0; j < hz; j++)
    for (let i = 0; i < hx; i++) {
      const k = 2 * j * B.nx + 2 * i;
      hb[j * hx + i] = half(Math.max(B.h[k], B.h[k + 1], B.h[k + B.nx], B.h[k + B.nx + 1]));
    }
  const ht = keep(
    g.upload(hx, hz, hb, 'r16float', {
      label: 'cover/h',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    }),
  );
  const far0 = cheap ? 0.07 : 0.1,
    far1 = cheap ? 0.11 : 0.16;
  const look = {
    grey: [2.1, 2.1, 1.9],
    map: [2.25, 2.25, 1.4],
    orange: [2.8, 1.85, 0.95],
    lit0: [2.4, 1.8, 1.4],
    lit1: [1.95, 1.48, 1.17],
    ...(cfg.look || {}),
  };
  const sx = B.nx * B.cell,
    sz = B.nz * B.cell;
  const mul = { srcFactor: 'zero', dstFactor: 'src' },
    keepA = { srcFactor: 'zero', dstFactor: 'one' };
  let vx = 0,
    vz = 0;
  for (const c of site.cams || [])
    if (c.t > site.touchdown - 1 && c.t < site.liftoff) {
      vx += c.e[0] - site.P[0];
      vz += c.e[2] - site.P[2];
    }
  const vl = Math.hypot(vx, vz);
  if (vl < 1) {
    vx = 0;
    vz = 1;
  } else {
    vx /= vl;
    vz /= vl;
  }
  const U = [vz, 0, -vx],
    V = [-vx * 0.6, 0.8, -vz * 0.6];
  const [pb, pl] = await Promise.all([
    patP,
    E.render(
      'grounddetail/cover',
      E.wgsl() +
        LAYER({
          U,
          V,
          x0: B.x0,
          z0: B.z0,
          sx,
          sz,
          nz: B.nz,
          S,
          cheap,
          wind: site.wind || [0.8, 0.6],
          far0,
          far1,
          ...look,
          tile: cfg.tile ?? 2.8,
          tile2: cfg.tile2 ?? 3.0,
          tol: cfg.tol ?? 0.7,
          k: cfg.strength ?? 1,
          debug: cfg.debug,
        }),
      { depth: false, targets: [{ format: 'rgba16float', blend: { color: mul, alpha: keepA } }] },
    ),
  ]);
  g.dispatch(pb, { o: pat }, S / 8, S / 8);
  g.mips(pat);
  const TS = 16,
    tiles = [];
  for (let tj = 0; tj < B.nz; tj += TS)
    for (let ti = 0; ti < B.nx; ti += TS) {
      let any = false,
        y0 = 1e9,
        y1 = -1e9;
      for (let j = Math.max(0, tj - 1); j < Math.min(B.nz, tj + TS + 1); j++)
        for (let i = Math.max(0, ti - 1); i < Math.min(B.nx, ti + TS + 1); i++) {
          const k = j * B.nx + i,
            o = k * 4;
          if (Math.max(B.map[o], B.map[o + 1], B.map[o + 2], B.aux[o + 2], B.aux[o + 3]) > 4) any = true;
          if (B.h[k] < y0) y0 = B.h[k];
          if (B.h[k] > y1) y1 = B.h[k];
        }
      if (any)
        tiles.push([
          B.x0 + ti * B.cell,
          B.z0 + tj * B.cell,
          B.x0 + Math.min(B.nx, ti + TS) * B.cell,
          B.z0 + Math.min(B.nz, tj + TS) * B.cell,
          y0 - 4,
          y1 + 1.5,
        ]);
    }
  const rect = (cam, w, h) => {
    if (!tiles.length) return null;
    if (!cam) return [0, 0, w, h];
    const E3 = cam.eye,
      ex = Math.max(B.x0 - E3[0], 0, E3[0] - B.x0 - sx),
      ez = Math.max(B.z0 - E3[2], 0, E3[2] - B.z0 - sz),
      ey = Math.max(B.hmin - E3[1], 0, E3[1] - B.hmax);
    if ((Math.hypot(ex, ey, ez) * 2 * cam.ty) / Math.max(h, (E.T.outH || h) * 0.95) > far1) return null;
    const kx = 1 / (cam.tx * cam.tx),
      ky = 1 / (cam.ty * cam.ty),
      F = cam.f,
      Rr = cam.r,
      U = cam.u;
    let x0 = 1,
      x1 = -1,
      y0 = 1,
      y1 = -1;
    for (const t of tiles) {
      let a0 = 1e9,
        a1 = -1e9,
        b0 = 1e9,
        b1 = -1e9,
        behind = 0;
      for (let c = 0; c < 8; c++) {
        const x = t[c & 1 ? 2 : 0] - E3[0],
          z = t[c & 2 ? 3 : 1] - E3[2],
          y = t[c & 4 ? 5 : 4] - E3[1],
          d = x * F[0] + y * F[1] + z * F[2];
        if (d < 0.5) {
          behind++;
          continue;
        }
        const u = ((x * Rr[0] + y * Rr[1] + z * Rr[2]) * kx) / d,
          v = ((x * U[0] + y * U[1] + z * U[2]) * ky) / d;
        if (u < a0) a0 = u;
        if (u > a1) a1 = u;
        if (v < b0) b0 = v;
        if (v > b1) b1 = v;
      }
      if (behind === 8) continue;
      if (behind) return [0, 0, w, h];
      if (a0 < x0) x0 = a0;
      if (a1 > x1) x1 = a1;
      if (b0 < y0) y0 = b0;
      if (b1 > y1) y1 = b1;
    }
    const a = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * w)),
      b = Math.min(w, Math.ceil((x1 * 0.5 + 0.5) * w)),
      c = Math.max(0, Math.floor((0.5 - y1 * 0.5) * h)),
      d = Math.min(h, Math.ceil((0.5 - y0 * 0.5) * h));
    return b > a && d > c ? [a, c, b - a, d - c] : null;
  };
  let bg = null,
    bound = null;
  const pass = E.pass({
    stage: 'postOpaque',
    name: 'grounddetail/cover',
    order: 1,
    run(enc, f) {
      const T = E.T;
      if (!T?.hdr || !T.depth || !T.vel) return;
      const R = rect(f?.cam, T.w, T.h);
      if (!R) return;
      if (bound !== T.depth) {
        bg = pl.bind({ cv_z: T.depth, cv_v: T.vel, cv_map: map, cv_h: ht, cv_pat: pat });
        bound = T.depth;
      }
      const rp = enc.beginRenderPass({
        label: 'grounddetail/cover',
        colorAttachments: [{ view: T.hdr.view, loadOp: 'load', storeOp: 'store' }],
      });
      rp.setPipeline(pl.pipe);
      rp.setBindGroup(0, bg);
      rp.setScissorRect(R[0], R[1], R[2], R[3]);
      rp.draw(3);
      rp.end();
    },
  });
  const stats = {
    quality: cheap ? 'cheap' : 'rich',
    grid: [B.nx, B.nz],
    cell: B.cell,
    rock: B.rock,
    trees: B.trees,
    marks: B.marks,
    cover: B.cover,
    kb: Math.round((g.bytes - bytes0) / 1024),
    bakeMs: Math.round(t1 - t0),
    ms: Math.round(performance.now() - t0),
  };
  return {
    stats,
    pass,
    bake: cfg.debug ? B : undefined,
    show(on) {
      pass.enabled = !!on;
    },
    dispose() {
      pass.enabled = false;
      for (const r of own) r.destroy();
    },
  };
}
