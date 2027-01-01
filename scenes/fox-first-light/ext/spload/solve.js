import '../../engine/authored_snow.js';
const host = self.onmessage;
self.onmessage = (e) => {
  if (e.data === 'spload?') postMessage('spload!');
  else host(e);
};
