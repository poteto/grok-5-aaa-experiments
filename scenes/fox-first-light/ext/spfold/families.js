const snow = (code) => /var\s*<\s*uniform\s*>\s*TP\s*:/.test(code) && /fn\s+shade\s*\(/.test(code);
const deep = (k) => k.d.depthStencil?.depthCompare === 'equal' || /\breach\s*>\s*0\.0/.test(k.M.code);

const pass = (k, fill) =>
  !k.c &&
  (k.entry || 'fs') === 'fs' &&
  /@invariant/.test(k.V?.code || '') &&
  snow(k.M.code) &&
  (k.d.depthStencil?.depthCompare === 'equal') === fill &&
  [...(k.d.fragment?.targets || [])].some((t) => t && t.writeMask !== 0);

const whole = (k) =>
  !k.c &&
  snow(k.M.code) &&
  /\bfA\b/.test(k.M.code) &&
  [...(k.d.fragment?.targets || [])].filter((t) => t && t.writeMask !== 0).length >= 2;

export const FAMILIES = {
  fill: {
    on: 1,
    re: /^(snowFill|scuffleFill\d*)$/,
    full: 'snowFill',
    twin: /^scuffleFill\d*$/,
    kin: /^spgFill$/,
    alt: /^spgFill/,
    sig: (c, k) => snow(c) && deep(k),
    shape: (k) => pass(k, true),
    shots: 1,
    max: 2,
    share: 0.08,
    defer: 1,
    peer: 'spground',
  },
  open: {
    on: 1,
    re: /^(snowOpen|scuffleOpen)$/,
    full: 'snowOpen',
    twin: /^scuffleOpen$/,
    kin: /^spgOpen$/,
    alt: /^spgOpen/,
    sig: (c, k) => snow(c) && !deep(k),
    shape: (k) => pass(k, false),
    shots: 1,
    max: 2,
    share: 0.08,
    defer: 1,
    peer: 'spground',
  },
  snow: { on: 1, re: /^snowSurface$/, shape: whole, max: 1, share: 0.3, shots: 1 },
  body: { re: /^heroBody$/, any: 1, max: 2, defer: 1 },
  skin: { re: /^skinLight$/, c: 1, any: 1 },
  trees: { re: /^treesSolid$/, alt: /^spw.*[Ss]olid/, vs: 1 },
  strands: { re: /^treesStrand$/, alt: /^spw.*[Ss]trand/, vs: 1 },
  ao: { re: /^aoApply$/, alt: /^sp_lean/, any: 1, hist: 1 },
  land: { re: /^land$/ },
  wood: { re: /^heroWood$/ },
  raven: { re: /^raven$/, alt: /^spwRaven$/, any: 1 },
};
