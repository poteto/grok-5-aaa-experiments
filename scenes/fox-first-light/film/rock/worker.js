import { runJob } from './kit.js';
onmessage = async (e) => {
  try {
    const { out, xfer } = await runJob(e.data);
    postMessage({ out }, xfer);
  } catch (err) {
    postMessage({ error: String(err?.stack || err) });
  }
};
