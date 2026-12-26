#!/usr/bin/env node
// Serves dist under a path, the way GitHub Pages serves a project, to check that the build works there.
//   node tools/serve.mjs [--prefix /commonplace/] [--port 5397]
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const opt = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const prefix = opt('prefix', '/commonplace/');
const port = Number(opt('port', '5397'));
const root = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = path.startsWith(prefix) ? join(root, path === prefix ? 'index.html' : path.slice(prefix.length)) : '';
  if (!file || !file.startsWith(root) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(port, 'localhost', () => console.log(`http://localhost:${port}${prefix}`));
