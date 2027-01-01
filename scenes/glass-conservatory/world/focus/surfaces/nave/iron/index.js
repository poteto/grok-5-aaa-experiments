import { WLIB, BLIB } from '../../bkit.js';
import { usable } from '../../iron-mesh.js';
import { memberData } from './members.js';
import { help, BODY } from './shade.js';
import { columnMarks } from './columns.js';

const GENS = new Set(['frame', 'arch', 'wing']);
const mine = (p) =>
  p.mat === 'iron' && GENS.has(p.gen) && !p.far && !p.instances && !p.material && !p.rig && usable(p.geometry);

export default {
  textures: [
    { name: 'nave_iron_coat', h: 'coat-h.jpg', m: 'coat-m.jpg', gain: 6, cav: 1.0 },
    { name: 'nave_iron_scuff', h: 'scuff-h.jpg', m: 'scuff-m.jpg', gain: 5, cav: 1.0 },
    { name: 'nave_iron_run', h: 'run-h.jpg', m: 'run-m.jpg', gain: 3, cav: 1.0 },
    { name: 'nave_iron_marks', h: 'marks-h.png', m: 'marks-m.png', gain: 4, cav: 1.0 },
    { name: 'nave_iron_cause', h: 'cause-h.png', m: 'cause-m.png', gain: 1, cav: 1.0 },
  ],
  materials(M, ctx) {
    const m = M.iron,
      t = ctx.tex || {};
    if (!m?.wgsl || !/fn materialSurface\s*\(/.test(m.wgsl)) return;
    const T = {
      coat: t.nave_iron_coat,
      scuff: t.nave_iron_scuff,
      run: t.nave_iron_run,
      cause: t.nave_iron_cause,
      marks: t.nave_iron_marks,
    };
    if (Object.values(T).some((v) => v == null) || !m.wgsl.includes('fn bsFrame('))
      throw new Error('iron material or maps missing');
    const src = m.wgsl
      .replace('gVary.x < -0.5 &&', 'gVary.x < -0.5 && gVary.x > -10.0 &&')
      .replace(/fn materialSurface\s*\(/, 'fn srfNaveIronPrev(');
    const lib = (src.includes('struct SrfF ') ? '' : WLIB) + (src.includes('fn srfAdd(') ? '' : BLIB);
    const cols = columnMarks();
    if (ctx.engine) ctx.engine.naveIronCols = cols;
    M.iron = {
      ...m,
      wgsl:
        src +
        lib +
        ctx.K.wgsl +
        help(T, cols) +
        BODY +
        /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  let f = bsFrame(si); let K = srfNaveIronK();
  let on = gVary.x < -0.5 && f.fp > 0.0 && K > 0.0;
  var s: Surface;
  if (!on || K < 1.0) { s = srfNaveIronPrev(si); }
  if (on) {
    let o = srfNaveIronSurf(si, f, K);
    if (K >= 1.0) { return o; }
    s.albedo = mix(s.albedo, o.albedo, K); s.roughness = mix(s.roughness, o.roughness, K);
    s.specular = mix(s.specular, o.specular, K);
    s.ao = mix(s.ao, o.ao, K); s.n = norm_safe(mix(s.n, o.n, K)); s.model = vec4f(0.0, 0.0, o.model.z * K, 6.0);
    s.aux = vec4f(o.aux.xyz * K, 2.0); s.emissive = o.emissive * K;
  }
  return s;
}
`,
    };
  },
  late(parts, ctx) {
    if (ctx.opts?.draft) return parts;
    const t0 = performance.now();
    let n = 0;
    const cols = ctx.engine?.naveIronCols || [];
    const out = parts.map((p) => {
      if (!mine(p)) return p;
      if (p.name === 'ironA-columns') {
        const g = p.geometry,
          P = g.position,
          w = g.wind.slice();
        for (let i = 0; i < P.length / 3; i++) {
          let b = 0,
            bd = 1e9;
          for (let c = 0; c < cols.length; c++) {
            const d = (P[i * 3] - cols[c].x) ** 2 + (P[i * 3 + 2] - cols[c].z) ** 2;
            if (d < bd) {
              bd = d;
              b = c;
            }
          }
          w[i * 4 + 1] = Math.max(-1, Math.min(1, w[i * 4 + 1])) + 4 * b;
        }
        return { ...p, geometry: { ...g, wind: w } };
      }
      const w = memberData(p.geometry);
      if (!w) return p;
      n += w.length / 4;
      return { ...p, geometry: { ...p.geometry, wind: w } };
    });
    if (ctx.r) ctx.r.naveIron = { verts: n, ms: Math.round(performance.now() - t0) };
    return out;
  },
};
