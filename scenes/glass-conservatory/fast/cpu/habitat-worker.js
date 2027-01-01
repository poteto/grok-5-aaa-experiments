import '../boot/relay.js';
import { habitatGrid } from '../../engine/spd/load/habitat.js';
import { printOf } from './habitat.js';
import { buffers } from './job.js';
self.onmessage = ({ data: { parts } }) => {
  try {
    const L = parts.map((p) => p || { far: true }),
      out = { print: printOf(parts), grid: habitatGrid(L) };
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
