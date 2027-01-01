export function runWorker(url, msg) {
  return new Promise((resolve) => {
    let w;
    try {
      w = new Worker(url, { type: 'module' });
    } catch {
      resolve(null);
      return;
    }
    const done = (v) => {
      w.terminate();
      resolve(v);
    };
    w.onmessage = (e) => done(e.data);
    w.onerror = (e) => {
      e.preventDefault?.();
      console.warn('soft: worker failed', String(url), e.message);
      done(null);
    };
    w.postMessage(msg);
  });
}

export function serveWorker(fn) {
  self.onmessage = async (e) => {
    const r = await fn(e.data);
    self.postMessage(r.result, r.transfer || []);
  };
}
