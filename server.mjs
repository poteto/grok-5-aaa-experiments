import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.argv[2] || process.env.PORT || 8080);

const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  wgsl: 'text/plain; charset=utf-8',
  glsl: 'text/plain; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  wasm: 'application/wasm',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
};

// Keep the cross-origin isolation the engines were developed under.
const HEADERS = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-cache',
};

const FRAME = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scene</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%;outline:none}</style>
</head><body><canvas id="gallery-canvas" tabindex="-1"></canvas>
<script type="module">
import { boot } from '/app/frame-host.js';
boot('./scene.js');
</script>
</body></html>
`;

const typeOf = (file) => TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';

function send(req, res, status, type, body, extra = {}) {
  const data = Buffer.from(body);
  res.writeHead(status, { ...HEADERS, 'content-type': type, 'content-length': data.length, ...extra });
  res.end(req.method === 'HEAD' ? undefined : data);
}

const fail = (req, res, status, text) => send(req, res, status, 'text/plain; charset=utf-8', text + '\n');

function fileFor(urlPath) {
  const [top, ...rest] = urlPath.slice(1).split('/');
  if (top === 'scenes' || top === 'media' || top === 'warm') return path.join(ROOT, top, ...rest);
  return path.join(ROOT, 'gallery', top, ...rest);
}

const bundles = new Map();

// Some engines load their modules as one compressed bundle. The modules are kept as plain files
// and packed here in the order the index lists.
function bundleFor(index) {
  const dir = path.dirname(index);
  const { entry, modules } = JSON.parse(fs.readFileSync(index, 'utf8'));
  const files = modules.map((m) => path.join(dir, 'modules', m));
  const stamp = [index, ...files].map((f) => fs.statSync(f).mtimeMs).join();
  const known = bundles.get(index);
  if (known?.stamp === stamp) return known.body;
  const mods = modules.map((m, i) => [m, fs.readFileSync(files[i], 'utf8')]);
  const packed = zlib.zstdCompressSync(Buffer.from(JSON.stringify({ entry, mods })), {
    params: { [zlib.constants.ZSTD_c_compressionLevel]: 3 },
  });
  const body = `export default "${packed.toString('base64')}";\n`;
  bundles.set(index, { stamp, body });
  return body;
}

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? false : { start, end };
}

function serveFile(req, res, file, stat) {
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = { ...HEADERS, 'content-type': typeOf(file), 'accept-ranges': 'bytes', etag };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const range = parseRange(req.headers.range, stat.size);
  if (range === false) {
    res.writeHead(416, { ...headers, 'content-range': `bytes */${stat.size}` });
    return res.end();
  }
  const { start, end } = range || { start: 0, end: stat.size - 1 };
  headers['content-length'] = end - start + 1;
  if (range) headers['content-range'] = `bytes ${start}-${end}/${stat.size}`;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD' || stat.size === 0) return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const statOf = (file) => fs.statSync(file, { throwIfNoEntry: false });

function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(req, res, 405, 'Method not allowed');
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split(/[?#]/)[0]);
  } catch {
    return fail(req, res, 400, 'Bad request');
  }
  const parts = urlPath.split('/');
  if (!urlPath.startsWith('/') || /[\\\0:]/.test(urlPath) || parts.some((p) => p.startsWith('.'))) {
    return fail(req, res, 404, 'Not found');
  }
  if (urlPath === '/' || /^\/scene\/[a-z0-9-]+\/?$/.test(urlPath)) urlPath = '/index.html';

  const frame = /^\/scenes\/([a-z0-9-]+)\/__gallery\.html$/.exec(urlPath);
  if (frame) {
    if (!statOf(path.join(ROOT, 'scenes', frame[1], 'scene.js'))) return fail(req, res, 404, 'Not found');
    return send(req, res, 200, TYPES.html, FRAME);
  }

  let file = fileFor(urlPath);
  let stat = statOf(file);
  if (!stat && urlPath.startsWith('/scenes/') && path.basename(file) === 'bundle.js') {
    const index = file.replace(/\.js$/, '.json');
    if (statOf(index)) return send(req, res, 200, TYPES.js, bundleFor(index));
  }
  if (stat?.isDirectory()) {
    file = path.join(file, 'index.html');
    stat = statOf(file);
  }
  if (!stat?.isFile()) return fail(req, res, 404, 'Not found');
  serveFile(req, res, file, stat);
}

const server = http.createServer((req, res) => {
  try {
    handle(req, res);
  } catch (err) {
    console.error(err);
    if (res.headersSent) res.destroy();
    else fail(req, res, 500, 'Server error');
  }
});

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: npm start -- ${PORT + 1}` : err.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Gallery running at http://${HOST}:${server.address().port}/`);
});
