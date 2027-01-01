let A = null;
const keyOf = (j) => JSON.stringify(j);

export function startAhead(jobs, count = 3) {
  if (A || typeof Worker === 'undefined' || (navigator.hardwareConcurrency || 2) < 4) return;
  const st = (A = { map: new Map(), W: [], next: 0, stop: false, jobs });
  const end = (w) => {
    if (w.dead) return;
    w.dead = true;
    w.w.terminate();
    if (w.cur) {
      st.map.delete(w.cur.key);
      w.cur.done(null);
      w.cur = null;
    }
  };
  st.end = end;
  const feed = (w) => {
    if (st.stop || st.next >= jobs.length) return end(w);
    const i = st.next++,
      job = jobs[i],
      key = keyOf(job);
    const e = { key, r: null };
    e.p = new Promise((r) => (e.done = r));
    st.map.set(key, e);
    w.cur = e;
    w.w.postMessage({ ids: [i], jobs: [job] });
  };
  for (let i = 0; i < count; i++) {
    try {
      const w = { w: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), cur: null };
      const die = (e) => {
        e?.preventDefault?.();
        end(w);
      };
      w.w.onmessage = ({ data }) => {
        if (w.dead) return;
        if (data.err) return die();
        if (!data.up && w.cur) {
          w.cur.r = data.rs[0];
          w.cur.done(w.cur.r);
          w.cur = null;
        }
        feed(w);
      };
      w.w.onerror = w.w.onmessageerror = die;
      st.W.push(w);
    } catch {
      break;
    }
  }
  st.timer = setTimeout(dropAhead, 90000);
}

export function startJobs(pool, jobs) {
  const st = A;
  if (!st) return pool.start(jobs, true);
  st.stop = true;
  const got = jobs.map((j) => {
    const k = keyOf(j),
      e = st.map.get(k);
    if (e) st.map.delete(k);
    return e;
  });
  const rest = jobs.filter((j, i) => !got[i]);
  const wait = rest.length ? pool.start(rest, true) : async () => [];
  return async () => {
    const more = await wait();
    let m = 0;
    const out = await Promise.all(
      jobs.map(async (j, i) => (got[i] ? (await got[i].p) || (await pool.start([j], true)())[0] : more[m++])),
    );
    dropAhead();
    return out;
  };
}
export function dropAhead() {
  if (!A) return;
  const st = A;
  A = null;
  st.stop = true;
  clearTimeout(st.timer);
  for (const w of st.W) st.end(w);
}
