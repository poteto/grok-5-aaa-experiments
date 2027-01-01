import { buildDetail } from './detail.js';
const B = buildDetail();
postMessage(B, [B.data.buffer]);
