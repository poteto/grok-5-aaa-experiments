let last = 0,
  ch = null,
  wake = [];
export function breathe() {
  const now = performance.now();
  if (now - last < 150) return null;
  if (!ch) {
    ch = new MessageChannel();
    ch.port1.onmessage = () => {
      const w = wake;
      wake = [];
      last = performance.now();
      for (const f of w) f();
    };
  }
  return new Promise((r) => {
    wake.push(r);
    if (wake.length === 1) ch.port2.postMessage(0);
  });
}
