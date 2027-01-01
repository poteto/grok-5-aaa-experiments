import { buildChart } from './build.js';
import { detailTile } from './detail.js';
import { transferables } from '../../range/rutil.js';
self.onmessage = ({ data: j }) => {
  try {
    const r = j.detail ? detailTile() : buildChart(j.S, j.data, j.sun, j.P);
    self.postMessage({ r }, transferables(r));
  } catch (e) {
    self.postMessage({ err: String(e?.stack || e) });
  }
};
