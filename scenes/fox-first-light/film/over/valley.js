export function apply(L) {
  L.trees ||= {};
  L.merge(L.trees, {
    valley: { v: 1, size: 0.88, cover: 0.88, full: 0.75, rag: 1, close: 1 },
    params: { valeSun: 0.8, valeAmb: 0.58, valeDens: 1.6, valeFlank: 0.85 },
  });
}
