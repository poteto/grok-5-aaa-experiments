import { runJob, transfers } from './jobs.js';
self.onmessage = ({ data }) => {
  try {
    const rs = data.jobs.map(runJob);
    self.postMessage(
      { ids: data.ids, rs },
      rs.flatMap((r, i) => transfers(data.jobs[i].k, r)),
    );
  } catch (e) {
    self.postMessage({ err: String(e?.message || e) });
  }
};
self.postMessage({ up: 1 });
