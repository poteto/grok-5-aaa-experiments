export const POUR_CANDIDATE = 'alt';

export const POUR_CANDIDATES = {
  alt: {
    take: 'h04',
    name: 'longer clear water',
    controls: {
      inletShade: 0,
      clear: 0.65,
      froth: 0.65,
      detail: 0.7,
      boil: 0.85,
      churnWidth: 0.68,
      foam: 0.6,
      halo: 0.5,
      spray: 1.1,
    },
    look: { radius: 0.85, gain: 0.36, top: 0.9 },
  },
};

export function pourPick(main) {
  const id = POUR_CANDIDATE,
    C = POUR_CANDIDATES[id];
  return { ...main, cand: id, controls: { ...C.controls }, look: { ...(main.look || {}), ...C.look } };
}
