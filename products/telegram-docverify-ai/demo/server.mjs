// Zero-dependency static server + thin BYOK proxy for the DocVerify AI demo.
// The visitor's API key is accepted per request, forwarded to the chosen
// provider, and never stored, cached or logged.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callVisionProviderDirect, PROVIDERS } from './js/providers.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8780);
// Polyhost injects HOST as the public hostname, which is not a local bind
// address — always listen on all interfaces inside the container.
const HOST = process.env.BIND_HOST || '0.0.0.0';
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX = 10;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_FILES = new Set(['server.mjs', 'project.json', 'package.json', 'package-lock.json', '.env']);
const rateBuckets = new Map();
const inFlight = new Set();

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function checkRate(ip) {
  const now = Date.now();
  const bucket = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (bucket.length >= RATE_MAX) {
    rateBuckets.set(ip, bucket);
    return false;
  }
  bucket.push(now);
  rateBuckets.set(ip, bucket);
  return true;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sanitizeError(error, apiKey) {
  let message = error instanceof Error ? error.message : 'Provider request failed';
  if (apiKey && typeof apiKey === 'string' && apiKey.length > 3) {
    message = message.split(apiKey).join('***');
  }
  return message.slice(0, 300);
}

function isInputError(message) {
  return /unsupported|enter your|invalid|must be|too large|not available/i.test(message);
}

async function handleAnalyze(req, res) {
  const ip = clientIp(req);
  if (!checkRate(ip)) {
    sendJson(res, 429, { error: 'Rate limit exceeded — try again later.' });
    return;
  }
  if (inFlight.has(ip)) {
    sendJson(res, 429, { error: 'A LIVE request is already running — wait for it to finish.' });
    return;
  }
  if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
    sendJson(res, 415, { error: 'Content-Type must be application/json' });
    return;
  }
  inFlight.add(ip);
  let apiKey = '';
  try {
    const raw = await readBody(req, MAX_BODY_BYTES);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON body' });
      return;
    }
    const { provider, model, apiKey: key, imageDataUrl } = body || {};
    apiKey = typeof key === 'string' ? key.trim() : '';
    if (!PROVIDERS[provider]) {
      sendJson(res, 400, { error: 'Unsupported provider' });
      return;
    }
    if (!apiKey) {
      sendJson(res, 400, { error: 'Enter your temporary API key first' });
      return;
    }
    if (!PROVIDERS[provider].models.some((item) => item.id === model)) {
      sendJson(res, 400, { error: 'Unsupported model for this provider' });
      return;
    }
    if (typeof imageDataUrl !== 'string' || !/^data:image\/(png|jpeg);base64,/.test(imageDataUrl)) {
      sendJson(res, 400, { error: 'Image must be a PNG or JPEG data URL' });
      return;
    }
    const result = await callVisionProviderDirect({ provider, model, apiKey, imageDataUrl });
    console.log(`[analyze] provider=${provider} status=ok`);
    sendJson(res, 200, { result });
  } catch (error) {
    const message = sanitizeError(error, apiKey);
    const status = error?.status || (isInputError(message) ? 400 : 502);
    console.log(`[analyze] status=${status}`);
    sendJson(res, status, { error: message });
  } finally {
    inFlight.delete(ip);
  }
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Method not allowed');
    return;
  }
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  if (decoded === '/') decoded = '/index.html';
  const rel = decoded.replace(/^\/+/, '');
  const base = path.basename(rel);
  if (BLOCKED_FILES.has(base) || rel.split('/').some((part) => part.startsWith('.') && part !== '.')) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const filePath = path.resolve(ROOT, rel);
  if (!filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const isCode = ext === '.html' || ext === '.js' || ext === '.mjs' || ext === '.css';
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isCode ? 'no-cache' : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://api.openai.com https://openrouter.ai https://generativelanguage.googleapis.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const started = Date.now();
  res.on('finish', () => {
    if (!url.pathname.startsWith('/api/')) {
      console.log(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
    }
  });

  if (url.pathname === '/api/analyze') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { Allow: 'POST, OPTIONS' });
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }
    void handleAnalyze(req, res);
    return;
  }
  if (url.pathname === '/health') {
    sendJson(res, 200, { ok: true, service: 'docverify-demo' });
    return;
  }
  serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`DocVerify AI demo listening on http://${HOST}:${PORT}`);
});
