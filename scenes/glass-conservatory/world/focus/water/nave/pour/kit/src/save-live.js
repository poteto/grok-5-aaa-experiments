export const SAVINGS = { oneacc: { what: 'sum splat thickness into one target; the second was never read' } };
function rw(code, pairs) {
  for (const [a, b] of pairs) {
    if (!code.includes(a)) return null;
    code = code.split(a).join(b);
  }
  return code;
}
const FILT = [
  ['let b0 = textureLoad(bT2, c, 0);', 'let b0 = vec4f(0.0);'],
  ['B += textureSampleLevel(bT2, clp, q, 0.0) * w;', ''],
];
const ONE = {
  splatA: [
    ['@location(0) a: vec4f, @location(1) b: vec4f };', '@location(0) a: vec4f };'],
    ['let w = k * wf;\n  o.b = vec4f(w * i.c.w, w * i.a.y, w, w * w);', ''],
  ],
  filt0: FILT,
  filt1: FILT,
};
const count = (s, re) => (s.match(re) || []).length;

export function options(S, O) {
  if (!S.on('oneacc')) return;
  if (!O.hyb) {
    S.fail('oneacc', 'no surface');
    return;
  }
  S.live = (src) => {
    if (!Object.keys(ONE).every((l) => src[l] != null && rw(src[l], ONE[l]) != null))
      return S.fail('oneacc', 'surface shaders changed');
    if (count(src.pnorm, /\biw\b/g) !== 1 || count(src.pnorm, /\bb\b/g) !== 2)
      return S.fail('oneacc', 'second target is read');
    for (const l in ONE) S.edit('oneacc', l, (c) => rw(c, ONE[l]));
    return true;
  };
}
