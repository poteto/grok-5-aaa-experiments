import { views, seen } from '../../../foliage/j7/geo.js';
import { aheadSheets, loadBin, loadSheets, layout, compose, remap } from './atlas.js';
import { parse, rebuild } from './mesh.js';
import { surfaceCode, entry, SHADE } from './shade.js';

function holdFit(S, held) {
  if (!S?.build || !S.casters) return;
  if (S.naveBarkHeld) {
    for (const [k, v] of held) S.naveBarkHeld.set(k, v);
    return;
  }
  S.naveBarkHeld = held;
  const build = S.build,
    casters = S.casters;
  let fitting = false,
    swapped = null;
  const release = () => {
    if (swapped) for (const [o, g] of swapped) o.geometry = g;
    swapped = null;
  };
  S.casters = function () {
    const L = casters.call(this);
    if (swapped) release();
    else if (fitting) {
      fitting = false;
      swapped = [];
      for (const o of L) {
        const P = o.geometry && held.get(o.geometry.position);
        if (P) {
          swapped.push([o, o.geometry]);
          o.geometry = { ...o.geometry, position: P };
        }
      }
    }
    return L;
  };
  S.build = function () {
    fitting = true;
    try {
      return build.call(this);
    } finally {
      fitting = false;
      release();
    }
  };
}

export default {
  ahead(engine) {
    if (!engine.genOpts?.draft) aheadSheets();
  },
  env({ engine }) {
    if (engine.genOpts?.draft) return;
    const st = (engine.naveBark = { sheets: loadSheets(), bin: loadBin().then(parse) });
    st.sheets.catch(() => {});
    st.bin.catch(() => {});
  },
  async materials(M, { engine, device, K }) {
    const st = engine.naveBark,
      m = M.bark;
    if (!st) return;
    if (!m?.wgsl || !m.tex0 || !m.tex1 || !m.wgsl.includes('fn bkAt(')) {
      engine.naveBark = null;
      return;
    }
    const Lo = layout(m.tex0.width, m.tex0.height),
      src = remap(m.wgsl, Lo);
    const re = /fn\s+materialSurface\s*\(/;
    if (!src || !re.test(src)) {
      engine.naveBark = null;
      return;
    }
    const [tex0, tex1] = compose(device, [m.tex0, m.tex1], await st.sheets, Lo);
    const prev = m.shadeWgsl
      ? m.shadeWgsl.replace(/\bxShade\b/g, 'srfNaveBarkPrevShade')
      : 'fn srfNaveBarkPrevShade(si: SurfaceIn, s: Surface) -> vec3f { return shade(si, s); }';
    M.bark = {
      ...m,
      tex0,
      tex1,
      noMerge: true,
      translucentShadow: false,
      wgsl: src.replace(re, 'fn srfNaveBarkPrev(') + K.wgsl + surfaceCode(Lo) + entry('srfNaveBarkPrev'),
      shadeWgsl: `${prev}\n${SHADE}
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  if (srfNaveBarkOn <= 0.0) { return srfNaveBarkPrevShade(si, s); }
  if (srfNaveBarkOn >= 1.0) { return srfNaveBarkShade(si, s); }
  let a = srfNaveBarkPrevShade(si, s); let ia = gInd; let b = srfNaveBarkShade(si, s);
  gInd = mix(ia, gInd, srfNaveBarkOn); return mix(a, b, srfNaveBarkOn);
}`,
    };
    st.ready = true;
  },
  async late(parts, { engine, r }) {
    const st = engine.naveBark;
    if (!st?.ready) return parts;
    const S = await st.bin,
      V = views(3),
      held = new Map();
    const viewOf = (pts) => {
      let best = 0,
        ang = null;
      for (const v of V) {
        let k = 0,
          cx = 0,
          cz = 0;
        for (const [x, y, z] of pts) {
          k += Math.min(seen([v], x, y, z, 1, 0), 1);
          cx += x / pts.length;
          cz += z / pts.length;
        }
        k /= pts.length;
        if (k > best) {
          best = k;
          ang = Math.atan2(v.e[2] - cz, v.e[0] - cx);
        }
      }
      return { size: best, ang };
    };
    st.trunks = rebuild(parts, S, viewOf, held);
    if (held.size) holdFit(r?.shadows, held);
    console.log('nave bark', JSON.stringify(st.trunks.map((t) => [t.at, t.size, t.tris])));
    return parts;
  },
};
