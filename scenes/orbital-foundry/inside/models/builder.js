import '../join-share/files.js';
import { build } from './models.js';
self.onmessage = ({ data: { id, name, o } }) => {
  try {
    const m = build(name, o);
    delete m.demo;
    self.postMessage({ id, m }, [
      ...new Set(
        Object.values(m.mesh)
          .filter((a) => a && a.buffer)
          .map((a) => a.buffer),
      ),
    ]);
  } catch (e) {
    self.postMessage({ id, error: String((e && e.stack) || e) });
  }
};
