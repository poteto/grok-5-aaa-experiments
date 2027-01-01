import { mend } from './stall2/mend.js';

function apply(st) {
  if (!st || !st.data) return;
  try {
    st.data = mend(st.data);
    st.mended = st.data.mended || 0;
  } catch (e) {
    console.warn('mend: ' + (e.stack || e));
  }
}

export async function world(S) {
  if (!S) return;
  const o = S.opts && S.opts.mend;
  if (o === 0 || o === false || o === '0') return;
  if (S.stall2) {
    apply(S.stall2);
    return;
  }
  let st;
  Object.defineProperty(S, 'stall2', {
    configurable: true,
    enumerable: true,
    get: () => st,
    set: (v) => {
      st = v;
      apply(v);
    },
  });
}
