//
import { buildVehicleLod } from './vehicles.js';

self.onmessage = (e) => {
  const out = buildVehicleLod(e.data);
  self.postMessage(
    out,
    [out.mesh, out.decals].flatMap((m) => [m.packed.buffer, m.idx.a.buffer]),
  );
};
self.postMessage(null);
