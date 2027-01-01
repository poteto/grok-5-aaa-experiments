import '../../fast/boot/relay.js';

import { prepFor } from './prepare.js';
self.onmessage = ({ data: { i, x } }) => {
  let K = null;
  try {
    K = prepFor(x, false);
  } catch (e) {}
  self.postMessage(
    { i, K },
    K
      ? Object.values(K)
          .filter((a) => ArrayBuffer.isView(a))
          .map((a) => a.buffer)
      : [],
  );
};
