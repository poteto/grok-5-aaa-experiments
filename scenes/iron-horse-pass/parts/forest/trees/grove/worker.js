import { groveJob, groveTransfers } from './job.js';
self.onmessage = ({ data }) => {
  try {
    const rs = data.jobs.map(groveJob);
    self.postMessage({ ids: data.ids, rs }, rs.flatMap(groveTransfers));
  } catch (e) {
    self.postMessage({ err: String(e?.message || e) });
  }
};
self.postMessage({ up: 1 });
