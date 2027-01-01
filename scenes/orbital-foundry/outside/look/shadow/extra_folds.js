const G = globalThis,
  st = (G.__extraFolds = { q: 0, n: 0 });
const c = (a, b) => [
  [0, 0],
  [0.5, a],
  [1, b],
];
G.__budget?.add({
  name: 'extra.folds',
  kind: 'shading',
  min: 0,
  max: 1,
  steps: 3,
  weight: 0.8,
  cost: { '*': c(0.06, 0.15), wide: c(0.03, 0.06), close: c(0.1, 0.3) },
  apply(v) {
    st.q = v;
    st.n = v >= 0.99 ? 3 : v >= 0.49 ? 1 : 0;
  },
});

export const extraFolds = (f) => (f.authored === false ? 0 : st.n);
