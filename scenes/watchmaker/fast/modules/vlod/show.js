export function adopt(A, env) {
  return typeof A.desc.show === 'function' ? A.desc.show : null;
}
export function litBase(A, l) {
  const L = A.levels[l];
  if (!L || !A.lists || !A.orig || A.lists[l] !== A.orig) return false;
  for (const k of ['lit', 'shaded', 'live', 'carries']) if (typeof L[k] === 'boolean') return L[k];
  return A.lists.lastIndexOf(A.orig) > l;
}
export const litNow = (A) => !!(A.lit && !A.idle && A.lit[A.level] && A.now === A.orig);
