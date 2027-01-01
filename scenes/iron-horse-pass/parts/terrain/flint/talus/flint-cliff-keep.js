//
//
//

export const SEAM_X = -97; //
export const CREST_Y = -17; //
export const kept = (x, y) => x < SEAM_X || y > CREST_Y;
const LOOK = { recess: 0.5, model: 0.7, deep: 0.7, grey: 0.15, curve: 0.12, pivot: 0.06 };

//
//
export function keepWest(P) {
  const p = P.pos,
    I = P.idx,
    n = p.length / 3,
    O = new Uint32Array(I.length);
  let m = 0;
  let on;
  if (P.name === 'talus-fans')
    on = (t) => {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      return kept((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3);
    };
  else {
    const up = new Int32Array(n);
    for (let i = 0; i < n; i++) up[i] = i;
    const f = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = f(I[t]);
      up[f(I[t + 1])] = a;
      up[f(I[t + 2])] = a;
    }
    const S = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const g = f(i) * 3;
      S[g] += p[i * 3];
      S[g + 1] += p[i * 3 + 1];
      S[g + 2]++;
    }
    on = (t) => {
      const g = f(I[t]) * 3;
      return kept(S[g] / S[g + 2], S[g + 1] / S[g + 2]);
    };
  }
  for (let t = 0; t < I.length; t += 3)
    if (on(t)) {
      O[m++] = I[t];
      O[m++] = I[t + 1];
      O[m++] = I[t + 2];
    }
  return { ...P, idx: O.slice(0, m) };
}

//
export function fallPieces(FALL, common) {
  const out = [],
    own = { ...common, cull: 'back', runout: true, look: LOOK, gain: 1.001 };
  if (FALL.G.m) out.push(FALL.G.piece('talus-fall', { ...own, cast: true }));
  if (FALL.BG.m) {
    const B = FALL.BG.piece('talus-fallbed', { ...own, selfCast: false });
    for (let i = 2; i < B.aux.length; i += 4) B.aux[i] = 64;
    out.push(B);
  }
  return out;
}
export function joinFall(pieces, FALL, common) {
  const L = pieces.map((P) => (/talus-(fans|blocks|rubble)$/.test(P.name) ? keepWest(P) : P));
  return [...L, ...fallPieces(FALL, common)];
}
