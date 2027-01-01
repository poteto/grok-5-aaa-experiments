import { installFusion } from './fuse.js';
import { watchRec } from './rec.js';
const q = new URL(import.meta.url).searchParams,
  held = [];
const keep = (e) => held.push(e);
self.onmessage = keep;
try {
  watchRec();
  installFusion(JSON.parse(q.get('c') || '{}'), { side: true });
} catch {}
await import(q.get('w'));
if (self.onmessage === keep) self.onmessage = null;
for (const e of held) self.onmessage?.(e);
