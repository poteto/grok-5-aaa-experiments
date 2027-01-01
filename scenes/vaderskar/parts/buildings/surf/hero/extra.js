import { VF, MAT } from '../../core/geo.js';
import { V2 } from './looks.js';

const TAGS = {
  boat14: [4, 0.8, 0.8, 0.8],
  'boat-afloat15': [4, 0.85, 0.9, 0.5],
  'dress-boathouse-red-boathouse-wall': [4, 0.8, 0.75, 0.9],
  jetty6: [4, 0.9, 1, 0.5],
  jetty7: [4, 0.9, 1, 0.5],
};
export const tag = (b) => TAGS[b.name];

export function plan(P, spec) {
  if (spec.id === 'cottage-east') {
    P.gutter = true;
    P.wallO = { ...(P.wallO || {}), depth: 0.014, rough: 0.4, tone: 0.6 };
  }
  if (spec.id === 'boathouse-red') {
    P.wallO = { ...(P.wallO || {}), depth: 0.016, rough: 0.6, tone: 0.8 };
  }
}

export function other(g, spec, ctx, info, name) {
  const V = g.v;
  if (name === 'boat14') {
    for (let i = 0; i < g.nv; i++) {
      const q = i * VF,
        m = V[q + 11],
        l = 0.25 * V[q + 6] + 0.6 * V[q + 7] + 0.15 * V[q + 8];
      if (m === MAT.dark) continue;
      const t = 0.05 + 0.16 * Math.min(l, 0.8);
      V[q + 6] = t * 1.1;
      V[q + 7] = t;
      V[q + 8] = t * 0.88;
      V[q + 16] = 0.9;
      V[q + 12] = 0.85;
    }
  } else if (name === 'dress-boathouse-red-boathouse-wall') {
    for (let i = 0; i < g.nv; i++) {
      const q = i * VF,
        l = 0.25 * V[q + 6] + 0.6 * V[q + 7] + 0.15 * V[q + 8];
      const k = l > 0.2 ? (0.2 + (l - 0.2) * 0.4) / l : 1;
      V[q + 6] *= k;
      V[q + 7] *= k * 0.97;
      V[q + 8] *= k * 0.9;
      V[q + 16] = Math.max(V[q + 16], 0.9);
    }
  }
}

export function dress(g, name, ctx, maps) {
  const V = g.v;
  if (name === 'chapel') {
    if (V2) {
      for (let i = 0; i < g.nv; i++) {
        const q = i * VF,
          P = g.panels[V[q + 18] - 1];
        if (V[q + 11] !== MAT.deck || !P) continue;
        const s = V[q + 13],
          s2 = (s * 7.31) % 1,
          s3 = (s * 13.7) % 1,
          x = V[q];
        const mid = Math.exp(-(x * x) / 0.12);
        V[q + 1] += (s - 0.5) * 0.016 + x * (s2 - 0.5) * 0.035 - mid * 0.012 + Math.abs(V[q + 10]) * (s3 - 0.3) * 0.12;
        V[q + 2] += (s3 - 0.5) * 0.03 + x * (s - 0.5) * 0.04 - (V[q + 2] > 9.6 ? mid * 0.02 : 0);
        V[q] += (s2 - 0.5) * 0.06;
      }
      return;
    }
    for (let i = 0; i < g.nv; i++) {
      const q = i * VF;
      if (V[q + 11] === MAT.deck) {
        const s = V[q + 13];
        V[q + 1] += (s - 0.5) * 0.02 + V[q] * (s - 0.6) * 0.03;
        const t = 0.8 + 0.35 * ((s * 7.1) % 1);
        V[q + 6] *= t;
        V[q + 7] *= t;
        V[q + 8] *= t;
      }
    }
  } else if (name === 'cottage-east') {
    for (const P of g.panels)
      if (P.kind === 7 && P.N[0] < -0.5) {
        P.misc = P.misc.slice();
        P.misc[2] = P.o[1] < 2 ? 0.15 : 0.65;
        P.misc[3] = 1.5;
      }
  }
}
