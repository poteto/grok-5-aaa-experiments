import { closeJob, closeTransfers } from './mods.js';
self.onmessage = ({ data }) => {
  const r = closeJob(data);
  self.postMessage(r, closeTransfers(r));
};
