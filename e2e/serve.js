// Serves ../wealthflow-app for the browser tests. cloud-config.js is replaced
// with the test project's public settings so the committed production config
// is never used by the suite and never needs editing.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {testEnv} from './helpers/env.js';

const env = testEnv();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'wealthflow-app');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const testConfig = `window.WEALTHFLOW_CLOUD = ${JSON.stringify({url: env.url, key: env.key})};\n`;

http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/cloud-config.js') {
    res.writeHead(200, {'Content-Type': types['.js'], 'Cache-Control': 'no-store'});
    return res.end(testConfig);
  }
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
}).listen(env.port, '127.0.0.1', () => console.log(`WealthFlow test server on http://127.0.0.1:${env.port}`));
