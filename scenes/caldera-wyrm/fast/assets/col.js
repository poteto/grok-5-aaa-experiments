export const CCTX = 33;
const QT = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) QT[i] = i < 8 ? i : Math.min(31, 8 + Math.floor(Math.log2(i / 8) * 2.6));

export function column(C, A, n, mode, ctx, ref) {
  const E = C.enc;
  let acc = 0,
    p1 = 0,
    p2 = 0;
  for (let i = 0; i < n; i++) {
    const p =
      mode === 0
        ? 0
        : mode === 1
          ? p1
          : mode === 2
            ? i > 1
              ? 2 * p1 - p2
              : p1
            : mode === 3
              ? ref[i]
              : i
                ? p1 + ref[i] - ref[i - 1]
                : ref[i];
    const x = (acc * 4) | 0;
    const e = C.s(ctx + (i ? QT[x < 4096 ? x : 4095] : 32), E ? A[i] - p : 0);
    p2 = p1;
    p1 = A[i] = p + e;
    acc = acc * 0.75 + (e < 0 ? -e : e) * 0.25;
  }
  return A;
}
