const G = globalThis;
const S = (G.__mb ||= { mb: 0, freed: {}, again: 0, done: false });
const mb = (n) => +(n / 1048576).toFixed(1);
const B = {};
let all = 0;
const note = (G.__mbNote = (what, n) => {
  if (n > 0) {
    B[what] = (B[what] || 0) + n;
    all += n;
    S.freed[what] = mb(B[what]);
    S.mb = mb(all);
  }
});

const KIT_BYTES = 31457792,
  KIT_UB = 256 * 320,
  kitHeld = [];
let unhook = null;
if (KIT_BYTES && !G.__keepMb && G.GPUQueue && ArrayBuffer.prototype.transfer) {
  const Q = GPUQueue.prototype,
    wr = Q.writeBuffer;
  let cand = null;
  const hook = function (b, off, data) {
    const r = wr.apply(this, arguments);
    try {
      const n = data?.byteLength;
      if (n === KIT_BYTES && off === 0 && data instanceof Uint16Array && data.buffer.byteLength === n && !b.label) {
        const lim = Error.stackTraceLimit;
        Error.stackTraceLimit = 40;
        if (/materials\/kit\/kit\.js/.test(new Error().stack || '')) cand = data.buffer;
        Error.stackTraceLimit = lim;
      } else if (cand && n === KIT_UB && data instanceof ArrayBuffer) {
        kitHeld.push(cand);
        cand = null;
      }
    } catch {}
    return r;
  };
  Q.writeBuffer = hook;
  unhook = () => {
    cand = null;
    if (Q.writeBuffer === hook) Q.writeBuffer = wr;
  };
}
function kitFields() {
  unhook?.();
  let n = 0;
  for (const b of kitHeld.splice(0)) {
    n += b.byteLength;
    b.transfer(0);
  }
  return n;
}
export function release() {
  if (S.done || G.__keepMb || G.__cfg?.keepSpent || G.__l1rec || G.__lightBake) return S;
  S.done = true;
  for (const [what, f] of [...(G.__mbQ || []).splice(0), ['kit', kitFields]]) {
    try {
      note(what, f() || 0);
    } catch (e) {
      console.warn('membase ' + what + ': ' + (e?.message || e));
    }
  }
  return S;
}
