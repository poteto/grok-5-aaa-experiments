// Load-time data of the interior that nothing reads once the film is built.
//
//
// Only the joined realm, which mounts once, releases. globalThis.__keepSpent = true turns it off.
const G = globalThis,
  list = [];
let over = false;

export function spent(what, fn) {
  if (!over) list.push([what, fn]);
}

/** Frees the buffers behind the given arrays now, without waiting for a collection. Returns their bytes. */
export function bytesOf(...vs) {
  const seen = new Set();
  let n = 0;
  for (const v of vs) {
    const b = ArrayBuffer.isView(v) ? v.buffer : null;
    if (b && !seen.has(b)) {
      seen.add(b);
      n += b.byteLength;
      if (G.joinRealm && b.transfer)
        try {
          b.transfer(0);
        } catch {}
    }
  }
  return n;
}

export function releaseSpent() {
  if (over) return G.__cpuFreed;
  over = true;
  const S = (G.__cpuFreed = { mb: 0, freed: {} });
  const off =
    G.__keepSpent ||
    !(G.joinRealm || G.__joinHost) ||
    G.__lightBake ||
    G.__gpuRec ||
    G.__fmRec ||
    G.__pipesRec ||
    G.__inCoverRecord ||
    G.__cfg?.lightDebug ||
    G.__cfg?.shadowDebug;
  let all = 0;
  if (!off)
    for (const f of (G.__beforeSpent || []).splice(0))
      try {
        f();
      } catch (e) {
        console.warn('release before: ' + (e?.message || e));
      }
  for (const [what, fn] of list.splice(0)) {
    if (off) continue;
    try {
      const n = fn() || 0;
      all += n;
      S.freed[what] = +((S.freed[what] || 0) + n / 1048576).toFixed(1);
    } catch (e) {
      console.warn('release ' + what + ': ' + (e?.message || e));
    }
  }
  S.mb = Math.round(all / 1048576);
  return S;
}
