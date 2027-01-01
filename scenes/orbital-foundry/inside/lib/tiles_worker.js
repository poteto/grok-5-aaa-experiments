import '../join-share/files.js';
import { tileLayer } from './tiles.js';
onmessage = (e) => {
  const L = e.data.map(tileLayer);
  postMessage(
    L,
    L.flat(2).map((c) => c.buffer),
  );
};
