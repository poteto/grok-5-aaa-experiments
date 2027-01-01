import { buildAll } from './build.js';
self.onmessage = ({ data }) => {
  try {
    const r = buildAll(data.site, data.form, data.cams, data.opt);
    const tr = [r.mesh.vb, r.mesh.ib.buffer, r.top.buffer, r.has.buffer];
    if (r.mesh.ib2) tr.push(r.mesh.ib2.buffer);
    postMessage(r, [...new Set(tr)]);
  } catch (e) {
    postMessage({ err: String(e?.stack || e) });
  }
};
