import { buildFish, LODS } from './mesh.js';
import { SPECIES } from './species.js';
import { LOOK } from './look-config.js';

function shape(sp) {
  const s = { ...sp },
    k = LOOK.k;
  if (sp.hero) {
    s.dorsal = sp.dorsal.map((f) => ({ ...f, sink: 0.01 }));
    s.anal = sp.anal.map((f) => ({ ...f, sink: 0.01 }));
    s.eye = { ...sp.eye, r: sp.eye.r * (1 - 0.22 * k), bulge: sp.eye.bulge * (1 - 0.3 * k) };
  } else {
    s.eye = {
      ...sp.eye,
      r: sp.eye.r * (1 - (sp.name === 'jack' ? 0.3 : 0.22) * k),
      bulge: sp.eye.bulge * (1 - 0.3 * k),
    };
  }
  return s;
}

const TAIL_SWEEP = 0.185;

function fitEnvelope(sw, m) {
  const v = m.vertices,
    [a, b, c] = sw.env;
  let zTip = 1,
    zNose = -1,
    flex = 0;
  for (let i = 0; i < v.length; i += 16) {
    zNose = Math.max(zNose, v[i + 2]);
    if (v[i + 12] === 2 && v[i + 2] < zTip) {
      zTip = v[i + 2];
      flex = v[i + 13];
    }
  }
  const w = (s, ph) => (a + b * s + c * s * s) * Math.sin(ph - sw.k * s);
  const s = Math.min(1.1, 0.5 - zTip);
  const tip = (ph) => {
    let acc = 0,
      ws = 0;
    for (let i = 0; i < 6; i++) {
      const q = ((i + 0.5) / 6) * 0.85,
        wt = Math.sin((Math.PI * q) / 0.85) + 0.15;
      acc += w(q, ph) * wt;
      ws += wt;
    }
    return w(s, ph) * (1 - flex) + w(s, ph - 0.7 * flex) * flex - acc / ws;
  };
  const k = (TAIL_SWEEP * (zNose - zTip)) / (2 * Math.hypot(tip(0), tip(Math.PI / 2)));
  return [a * k, b * k, c * k];
}
const SWIM = {
  fusilier: { k: 6.0, env: [0.02, -0.08, 0.16], fold: 0.0, flutter: 0.006 },
  anthias: { k: 6.6, env: [0.02, -0.08, 0.16], fold: 0.05, flutter: 0.01 },
  anthiasMale: { k: 6.6, env: [0.02, -0.08, 0.16], fold: 0.05, flutter: 0.012 },
  chromis: { k: 6.6, env: [0.02, -0.08, 0.16], fold: 0.05, flutter: 0.01 },
  jack: { k: 5.9, env: [0.015, -0.07, 0.15], fold: 0.0, flutter: 0.003 },
  wrasse: { k: 7.0, env: [0.02, -0.08, 0.17], fold: 0.05, flutter: 0.01 },
  damsel: { k: 6.6, env: [0.02, -0.08, 0.16], fold: 0.05, flutter: 0.01 },
  batfish: { k: 6.0, env: [0.01, -0.05, 0.16], fold: 0.1, flutter: 0.02 },
  angel: { k: 6.3, env: [0.015, -0.06, 0.16], fold: 0.1, flutter: 0.014 },
  parrot: { k: 6.6, env: [0.02, -0.08, 0.17], fold: 0.1, flutter: 0.008 },
  surgeon: { k: 6.3, env: [0.012, -0.06, 0.16], fold: 0.1, flutter: 0.008 },
  snapper: { k: 6.3, env: [0.02, -0.08, 0.16], fold: 0.05, flutter: 0.008 },
};

export function generateMeshes() {
  const infoData = new Float32Array(SPECIES.length * 24);
  const meshes = SPECIES.map((sp0, si) => {
    const sp = shape(sp0);
    const sw = SWIM[sp.name];
    let env = sw.env;
    const lods = LODS.map((_, li) => {
      const m = buildFish(sp, li);
      if (li === 0) env = fitEnvelope(sw, m);
      let idx = m.indices;
      if (idx instanceof Uint16Array && idx.length % 2) {
        idx = new Uint16Array(m.indices.length + 1);
        idx.set(m.indices);
      }
      return {
        vertices: m.vertices,
        indices: idx,
        count: m.indexCount,
        opaque: m.opaqueIndexCount,
        body: m.bodyIndexCount,
        info: m.info,
      };
    });
    const inf = lods[0].info;
    infoData.set(
      [
        ...inf.pectBase,
        inf.pectLen,
        sw.k,
        ...env,
        inf.peduncleZ,
        sw.fold,
        sw.flutter,
        inf.bodyLen,
        ...inf.pelvicBase,
        inf.eyeR,
        ...inf.eye,
        inf.gillU,
        inf.halfDepth,
        inf.halfWidth,
        inf.centerY,
        sw.fin || 0,
      ],
      si * 24,
    );
    return lods;
  });
  return { meshes, infoData };
}
