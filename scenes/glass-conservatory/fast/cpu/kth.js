export function kth(A, k) {
  let lo = 0,
    hi = A.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (A[mid] < A[lo]) {
      const t = A[mid];
      A[mid] = A[lo];
      A[lo] = t;
    }
    if (A[hi] < A[lo]) {
      const t = A[hi];
      A[hi] = A[lo];
      A[lo] = t;
    }
    if (A[hi] < A[mid]) {
      const t = A[hi];
      A[hi] = A[mid];
      A[mid] = t;
    }
    const p = A[mid];
    let i = lo,
      j = hi;
    while (i <= j) {
      while (A[i] < p) i++;
      while (A[j] > p) j--;
      if (i <= j) {
        const t = A[i];
        A[i] = A[j];
        A[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return A[k];
  }
  return A[k];
}
