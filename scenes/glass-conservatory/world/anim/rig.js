import { SPECIES } from './species.js';
import { wingSet } from './rig-shape.js';
import { placeTiles, bakeAtlas } from './rig-atlas.js';
import { buildMesh, bodyOf } from './rig-mesh.js';
import { VERT, FRAG, SHADE } from './rig-wgsl.js';

const R5 = 80;
export function makeButterflies(engine, list, opts = {}) {
  const t0 = performance.now(),
    device = engine.device,
    r = engine.renderer;
  const sets = SPECIES.map(wingSet);
  placeTiles(sets);
  const atlas = bakeAtlas(
    device,
    sets,
    SPECIES.map((s) => s.id),
  );
  const gain = opts.gain ?? 0.5,
    groups = [];
  SPECIES.forEach((sp, si) => {
    const ids = [];
    list.forEach((f, i) => f.species === si && ids.push(i));
    if (!ids.length) return;
    const N = ids.length,
      B = bodyOf(sp.id),
      m = buildMesh(sp, sets[si], opts.detail ?? 1),
      d = Math.PI / 180;
    const irid = { morpho: [1, 1], caligo: [1, 0.13] }[sp.id] || [0, 0],
      clap = sp.top > 66 ? 7 : 4;
    const buf = new Float32Array(N * R5);
    const obj = engine.addObject({
      name: 'butterflies-' + sp.id,
      geometry: m.geometry,
      instances: buf,
      instanceCount: N,
      noCull: true,
      dynamic: true,
      noGI: true,
      noLod: true,
      castShadow: false,
      bounds: { center: [0, 3, -4], radius: 40 },
      material: {
        kind: 'custom',
        name: 'butterfly',
        wgsl: FRAG,
        vertexWgsl: VERT,
        shadeWgsl: SHADE,
        doubleSided: true,
        noMerge: true,
        translucentShadow: false,
        tex0: atlas.t0,
        tex1: atlas.t1,
        params: [
          N,
          (sp.top + clap) * d,
          sp.bot * d,
          1 / (1 + sp.us),
          B.sw,
          m.waist,
          0,
          0,
          B.pat,
          si,
          0,
          gain,
          ...irid,
          0,
          B.tr ?? 1,
        ],
        params2: [...B.th, B.be[0], ...B.mk, B.be[1], 0, +sets[si][0].rot, +sets[si][1].rot, B.be[2], ...B.ab, 1],
      },
    });
    obj.instCount = 0;
    groups.push({ sp, ids, N, buf, obj, tris: m.tris, rec: new Float32Array(N * R5) });
  });
  const p = new Float32Array(20),
    att = new Float32Array(20);
  function write(G, k, fn, t, j) {
    const i = G.ids[k],
      b = G.rec,
      o = k * R5 + j * 16;
    fn(i, t, p, 0);
    let [x, y, z, w] = [p[3], p[4], p[5], p[6]];
    const l = Math.hypot(x, y, z, w);
    if (l > 1e-6) {
      x /= l;
      y /= l;
      z /= l;
      w /= l;
    } else {
      x = y = z = 0;
      w = 1;
    }
    const S = G.sp.R * (p[18] > 0 ? p[18] : 1);
    b.set(
      [
        (1 - 2 * (y * y + z * z)) * S,
        2 * (x * y - z * w) * S,
        2 * (x * z + y * w) * S,
        p[0],
        2 * (x * y + z * w) * S,
        (1 - 2 * (x * x + z * z)) * S,
        2 * (y * z - x * w) * S,
        p[1],
        2 * (x * z - y * w) * S,
        2 * (y * z + x * w) * S,
        (1 - 2 * (x * x + y * y)) * S,
        p[2],
        0,
        list[i].seed ?? p[17],
        S,
        0,
        p[7] - Math.floor(p[7]),
        Math.min(1, Math.max(0, p[8])),
        p[9],
        p[10],
        p[11],
        p[12],
        p[13],
        p[14],
        p[15],
        p[16],
        0,
        0,
        0,
        0,
        0,
        0,
      ],
      o,
    );
    if (!opts.attach) return;
    att.fill(0);
    opts.attach(i, t, att);
    if (att[3] > 0) {
      if (j === 0 || b[k * R5 + 28] <= 0) b.set(att.subarray(0, 16), k * R5 + 64);
      b[o + 28] = att[3];
      b[o + 29] = att[16];
      b[o + 30] = att[17];
    }
  }
  function upload(cam) {
    let cull = cam && opts.cull !== false,
      fx,
      fy,
      fz,
      ty,
      tx;
    if (cull) {
      fx = cam.target[0] - cam.position[0];
      fy = cam.target[1] - cam.position[1];
      fz = cam.target[2] - cam.position[2];
      const l = Math.hypot(fx, fy, fz) || 1;
      fx /= l;
      fy /= l;
      fz /= l;
      const a = Math.tan(cam.fovY / 2),
        asp = (r.w || 16) / (r.h || 9);
      ty = Math.hypot(a * asp, a);
      tx = Math.sqrt(1 + ty * ty);
    }
    for (const G of groups) {
      let n = 0;
      const { rec, buf, N } = G;
      for (let k = 0; k < N; k++) {
        const o = k * R5;
        if (cull) {
          const dx = rec[o + 3] - cam.position[0],
            dy = rec[o + 7] - cam.position[1],
            dz = rec[o + 11] - cam.position[2];
          const z = dx * fx + dy * fy + dz * fz,
            pad = (rec[o + 28] > 0 ? 0.6 : 0.1) + rec[o + 14] * 1.6;
          if (z < -pad || Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - z * z)) > z * ty + pad * tx) continue;
        }
        for (let j = 0; j < 5; j++) buf.set(rec.subarray(o + j * 16, o + j * 16 + 16), (j * N + n) * 16);
        buf[n * 16 + 12] = buf[(2 * N + n) * 16 + 12] = n;
        n++;
      }
      G.obj.instCount = n;
      if (n) device.queue.writeBuffer(G.obj.instBuf, 0, buf);
    }
  }
  const hooks = r.frameHooks;
  let live = false;
  const hook = (cam) => {
    if (live) upload(cam);
  };
  hooks?.push(hook);
  return {
    update(sampleFn, t, tPrev = t) {
      for (const G of groups)
        for (let k = 0; k < G.N; k++) {
          write(G, k, sampleFn, t, 0);
          write(G, k, sampleFn, tPrev ?? t, 2);
        }
      live = true;
      if (!hooks) upload(null);
    },
    dispose() {
      live = false;
      const h = hooks?.indexOf(hook);
      if (h >= 0) hooks.splice(h, 1);
      for (const G of groups) {
        const j = r.objects.indexOf(G.obj);
        if (j >= 0) r.objects.splice(j, 1);
        for (const q of ['vb', 'ib', 'instBuf', 'mbuf']) G.obj[q].destroy();
      }
      atlas.t0.destroy();
      atlas.t1.destroy();
      groups.length = 0;
    },
    objects: groups.map((g) => g.obj),
    stats: {
      genMs: performance.now() - t0,
      atlasBytes: atlas.bytes,
      tris: Object.fromEntries(groups.map((g) => [g.sp.id, g.tris])),
    },
  };
}
