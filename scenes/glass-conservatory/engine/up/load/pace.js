const noop = () => {};

export function paceWarmer(broker, width = 8) {
  const S = broker?.side;
  if (!S || S.paced) return;
  S.paced = true;
  const add = S.add.bind(S),
    drain = S.drain.bind(S),
    q = [];
  let busy = 0,
    waiters = [],
    gate = true;
  const pump = () => {
    while (!gate && busy < width && q.length && !S.closed) {
      add(...q.shift());
      busy++;
      S.ready
        .then(() => (S.d ? S.d.queue.onSubmittedWorkDone() : null))
        .catch(noop)
        .then(() => {
          busy--;
          pump();
        });
    }
    if (!busy && (!q.length || S.closed)) {
      const w = waiters;
      waiters = [];
      w.forEach((f) => f());
    }
  };
  const open = () => {
    if (gate) {
      gate = false;
      pump();
    }
  };
  (async () => {
    await null;
    if (broker.draining) await broker.draining;
    await broker.o.onSubmittedWorkDone();
  })()
    .catch(noop)
    .then(open);
  setTimeout(open, 3000);
  S.add = (desc, src) => {
    q.push([desc, src]);
    pump();
  };
  S.drain = async () => {
    open();
    if (busy || q.length)
      await new Promise((r) => {
        waiters.push(r);
        pump();
      });
    try {
      await drain();
    } catch (e) {
      S.close();
    }
  };
}
