import { buildAll } from './xtr-forms.js';
const r = buildAll();
postMessage(r, [r.V.buffer, r.I.buffer, r.A.buffer, r.B.buffer]);
