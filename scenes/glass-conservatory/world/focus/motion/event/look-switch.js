export const LOOK = { matte: 1, fern: 1, skin: 1, ripe: 1, fallen: 1, leaves: 1, wood: 1 };
export const lookOf = (o) => {
  const L = { ...LOOK };
  if (o === 0 || o === false) for (const k in L) L[k] = 0;
  else if (o) for (const k in o) if (k in L) L[k] = o[k] ? 1 : 0;
  return L;
};
