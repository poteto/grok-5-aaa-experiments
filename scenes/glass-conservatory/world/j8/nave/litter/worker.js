import '../../../../fast/boot/relay.js';
import { packKit } from './kit.js';
self.onmessage = ({ data: [part, of] }) => {
  const list = packKit(part, of),
    tr = new Set();
  for (const { chain } of list) {
    for (const a of Object.values(chain.geometry)) tr.add(a.buffer);
    for (const l of chain.levels) tr.add(l.index.buffer);
  }
  self.postMessage(list, [...tr]);
};
