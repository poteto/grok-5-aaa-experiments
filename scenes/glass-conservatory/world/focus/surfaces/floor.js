import { wrap } from './kit.js';
import { bakeFloor } from './floor-map.js';
import { sharpenBase, STONE_HELP } from './floor-stone.js';
import { CLAY_HELP, clayBody } from './floor-clay.js';

export default {
  textures: [
    { name: 'floorGrain', h: 'floor-grain-h.jpg', m: 'floor-grain-m.jpg', gain: 7, cav: 1.4 },
    { name: 'floorShore', h: 'floor-shore-h.jpg', m: 'floor-shore-m.jpg', gain: 3 },
    { name: 'floorCleft', h: 'floor-cleft-h.jpg', m: 'floor-cleft-m.jpg', gain: 9, cav: 1.2 },
  ],
  materials(M, { tex }) {
    const L = tex.floorGrain;
    M.pave = wrap(
      sharpenBase(M.pave),
      /* wgsl */ `
  let ang = si.extra.w * 6.283;
  let q = mat2x2f(cos(ang), sin(ang), -sin(ang), cos(ang)) * si.wp.xz;
  let f = srfFrame(si.wp, si.n, q);
  let k = srfK(0);
  let near = 1.0 - smoothstep(0.002, 0.008, f.fp);
  let M4 = srfFloor(si.wp.xz);
  let clay = fwClay(si.wp);
  let pool = s.model.y;
  let off = vec2f(si.extra.w * 3.1, si.extra.w * 1.3);
  let h = srfH(f, ${L}, 0.32, off); let m = srfM(f, ${L}, 0.32, off);
  let worn = saturate(si.extra.x) * smoothstep(0.2, 0.8, M4.b);
  let g = k * near * (1.0 - 0.5 * worn) * (1.0 - pool);
  s.albedo *= max(1.0 + (m.r - 0.5) * 1.6 * g, 0.3);
  s.n = srfBump(s.n, f, h, 0.55 * g);
  s.roughness = clamp(s.roughness + (h.z - 0.5) * -0.3 * g, 0.05, 1.0);

  let nz = tnoise4(si.wp.xz * 1.3 + 0.2) - 0.5;
  let edge = (1.0 - smoothstep(0.02, 0.3, M4.g + nz.x * 0.25)) * (1.0 - clay);
  let marg = (1.0 - smoothstep(0.0, 0.55, M4.b + nz.y * 0.5)) * (1.0 - 0.5 * clay);
  let dirt = saturate(edge * 0.6 + marg * 0.8) * (1.0 - pool) * k;
  s.albedo *= mix(vec3f(1.04), vec3f(0.74, 0.72, 0.66), saturate(dirt));
${clayBody(tex.floorCleft)}
  srfTag(&s, srfShadow(f, si.n, ${L}, 0.32, off, h.z, 0.002) * 0.5 * g, fsInd, fsSp);`,
      STONE_HELP + CLAY_HELP,
    );
  },
  prepare(parts, { device, r }) {
    const m = bakeFloor(parts);
    const t = device.createTexture({
      size: [m.nx, m.nz],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: t }, m.data, { bytesPerRow: m.nx * 4 }, [m.nx, m.nz]);
    r.setExt(36, t.createView());
    return parts;
  },
};
