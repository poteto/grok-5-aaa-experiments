function ed(src, pairs) {
  for (const [a, b] of pairs) {
    if (!src.includes(a)) return null;
    src = src.replace(a, () => b);
  }
  return src;
}
export const LEAN = [
  { key: 'giLean', match: /^pass:gi\.GATHER$/, fs: (s) => ed(s, [['SLICES = 3, STEPS = 7', 'SLICES = 2, STEPS = 6']]) },
  {
    key: 'giLean',
    match: /^pass:(gi\.TRACE|transport\.gitrace)$/,
    fs: (s) =>
      ed(s, [
        [
          'for (int i = 0; i < 8; i++) {\n    float u = (float(i) + rnd.x) / 8.0;',
          'for (int i = 0; i < 6; i++) {\n    float u = (float(i) + rnd.x) / 6.0;',
        ],
        ['float nT = two ? 6.0 : 12.0;', 'float nT = two ? 4.0 : 8.0;'],
        [
          'for (int i = 0; i < 12; i++) {\n    bool farL = two && i >= 6;\n    float fi = float(farL ? i - 6 : i);',
          'for (int i = 0; i < 8; i++) {\n    bool farL = two && i >= 4;\n    float fi = float(farL ? i - 4 : i);',
        ],
      ]),
  },
  {
    key: 'giLean',
    match: /^pass:gi\.BLUR$/,
    fs: (s) =>
      ed(s, [
        [
          'for (int i = 0; i < 9; i++) {\n    float a = float(i) * 2.39996, rr = sqrt(float(i)) * uCfg.z;',
          'for (int i = 0; i < 6; i++) {\n    float a = float(i) * 1.2566, rr = i == 0 ? 0.0 : 2.2 * uCfg.z;',
        ],
      ]),
  },
];
