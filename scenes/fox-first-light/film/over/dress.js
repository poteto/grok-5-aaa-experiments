export function apply(L) {
  L.heroWood = {
    ...(L.heroWood || {}),
    dress: { strength: 1, wood: 1, grass: 1, thin: 0.65, thinShots: ['listen', 'catch'], thinFrom: 2.5, thinTo: 12 },
  };
}
