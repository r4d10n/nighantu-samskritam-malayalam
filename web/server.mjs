// Query server for the Sanskrit–Malayalam nighantu. Zero dependencies.
//
//   node build.mjs && node server.mjs [port]        (or PORT=8080 HOST=0.0.0.0 node server.mjs)
//
// One process serves the web app and static API from ./dist and a query API under /v1:
//   GET /v1/lookup?q=            entries for a word in Devanagari, Malayalam script or Latin (add &sources=1 for source text)
//   GET /v1/search?q=&limit=&offset=   headword prefix/substring + Malayalam meaning text
//   GET /v1/reverse?q=           Malayalam word -> Sanskrit headwords (add &prefix=1 for related Malayalam words)
//   GET /v1/thesaurus            the nighantus;  /v1/thesaurus/:kosha  sections;  /v1/thesaurus/:kosha/:verse  one verse
//   GET /v1/group/:gid           one synonym group, e.g. amara:601
//   GET /v1/random               a random entry (add ?dictionary=1 for full dictionary entries only)
//   GET /v1/stats
// It reads only ./dist/api/v1 (the build output), so the container needs nothing else.
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { toDeva, stemKey, mlKey, scriptOf, bucket, verseAddr, groupAddr, own, Lexicon, F_DICT, F_NIGH, F_MLDICT } from './src/lib.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.DIST || path.join(HERE, 'dist'));
const API = path.join(ROOT, 'api', 'v1');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-allow-headers': '*' };

class HttpError extends Error { constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; } }

// ---------- data access (bucket files are read on demand and kept in a small LRU) ----------
const lru = new Map(); const LRU_MAX = 600;
async function readJSON(rel) {
  if (lru.has(rel)) { const v = lru.get(rel); lru.delete(rel); lru.set(rel, v); return v; }
  const v = JSON.parse(await fs.readFile(path.join(API, rel), 'utf8'));
  lru.set(rel, v); if (lru.size > LRU_MAX) lru.delete(lru.keys().next().value);
  return v;
}
let STATS, LEX, TEXT = null, textPromise = null;
const B = kind => STATS.api.buckets[kind];
const getEntry = async hw => own(await readJSON(`entry/${bucket(hw, B('entry'))}.json`), hw) || null;
const getSources = async hw => own(await readJSON(`source/${bucket(hw, B('source'))}.json`), hw) || {};
const getReverse = async w => own(await readJSON(`reverse/${bucket(w, B('reverse'))}.json`), w) || [];
const getPhrases = async s => own(await readJSON(`phrase/${bucket(s, B('phrase'))}.json`), s) || [];

async function load() {
  try { STATS = JSON.parse(await fs.readFile(path.join(API, 'stats.json'), 'utf8')); }
  catch { throw new Error(`No build found in ${ROOT}. Run "npm run build" first.`); }
  LEX = new Lexicon(JSON.parse(await fs.readFile(path.join(API, 'index.json'), 'utf8')).headwords);
}
/** Lower-cased Malayalam meaning text per headword row, built once by scanning the entry buckets. */
function loadText() {
  return textPromise || (textPromise = (async () => {
    const text = new Array(LEX.rows.length).fill('');
    for (let b = 0; b < B('entry'); b++) {
      const obj = JSON.parse(await fs.readFile(path.join(API, 'entry', b.toString(16).padStart(3, '0') + '.json'), 'utf8'));
      for (const [hw, e] of Object.entries(obj)) {
        const parts = [];
        for (const d of e.dictionary) for (const s of d.senses) parts.push(s.meaning_ml, ...(s.equivalents_ml || []), ...(s.descriptions_ml || []));
        for (const s of e.nighantu) parts.push(s.meaning_ml, s.gloss_ml, ...(s.equivalents_ml || []), ...(s.descriptions_ml || []));
        const i = LEX.exact.get(hw); if (i !== undefined) text[i] = parts.filter(Boolean).join(' | ').normalize('NFC');
      }
    }
    TEXT = text; return text;
  })());
}

const hit = (r, match) => {
  const o = { headword: r[0], ml: r[1], iast: r[2], gloss: r[3], has: [r[4] & F_DICT && 'dictionary', r[4] & F_NIGH && 'nighantu', r[4] & F_MLDICT && 'malayalam'].filter(Boolean) };
  if (r[5]) o.ml_form = r[5]; if (match) o.match = match; return o;
};
const needQ = url => { const q = (url.searchParams.get('q') || '').normalize('NFC').trim(); if (!q) throw new HttpError(400, 'missing_parameter', 'Query parameter "q" is required.'); if (q.length > 200) throw new HttpError(400, 'bad_parameter', '"q" is too long.'); return q; };
const int = (v, def, min, max) => { if (v === null || v === '') return def; const n = Number(v); if (!Number.isInteger(n) || n < min) throw new HttpError(400, 'bad_parameter', `Expected an integer of at least ${min}.`); return Math.min(n, max); };

// ---------- handlers ----------
async function lookup(url) {
  const q = needQ(url); const rows = LEX.resolve(q).map(i => LEX.rows[i]);
  if (!rows.length) {
    const phrases = scriptOf(q) !== 'latin' ? await getPhrases(stemKey(toDeva(q))) : [];
    if (phrases.length) return { query: q, count: 0, entries: [], phrases };
    throw new HttpError(404, 'not_found', `No entry for "${q}".`, { suggestions: LEX.search(q, { limit: 8, gloss: false }).map(x => hit(LEX.rows[x.i])) });
  }
  const withSrc = url.searchParams.get('sources') === '1';
  const entries = await Promise.all(rows.slice(0, 20).map(async r => { const e = await getEntry(r[0]); return withSrc ? { ...e, sources: await getSources(r[0]) } : e; }));
  return { query: q, count: entries.length, entries };
}
async function search(url) {
  const q = needQ(url); const limit = int(url.searchParams.get('limit'), 20, 1, 200), offset = int(url.searchParams.get('offset'), 0, 0, 1e9);
  const MATCH = ['exact', 'prefix', 'substring'];
  const out = LEX.search(q, { limit: 0, gloss: false }).map(x => [x.i, MATCH[x.tier]]);
  if (scriptOf(q) === 'ml') {                       // Malayalam: equivalents (reverse index), then full meaning text
    const seen = new Set(out.map(x => x[0])); const w = mlKey(q);
    for (const hw of await getReverse(w)) { const i = LEX.exact.get(hw); if (i !== undefined && !seen.has(i)) { seen.add(i); out.push([i, 'equivalent']); } }
    const text = await loadText();
    for (let i = 0; i < text.length; i++) if (!seen.has(i) && text[i].includes(w)) out.push([i, 'meaning']);
  }
  return { query: q, total: out.length, limit, offset, results: out.slice(offset, offset + limit).map(([i, m]) => hit(LEX.rows[i], m)) };
}
async function reverse(url) {
  const q = mlKey(needQ(url)); const list = await getReverse(q);
  const res = { query: q, total: list.length, results: list.map(hw => LEX.get(hw)).filter(Boolean).map(r => hit(r)) };
  if (url.searchParams.get('prefix') === '1') {
    const keys = await readJSON(`reverse/keys/${q.codePointAt(0).toString(16).padStart(4, '0')}.json`).catch(() => []);
    res.related = keys.filter(k => k !== q && k.startsWith(q)).slice(0, 100);
  }
  if (!list.length && !res.related?.length) throw new HttpError(404, 'not_found', `No Sanskrit headword has "${q}" as a Malayalam equivalent.`, { suggestions: LEX.search(q, { limit: 8 }).map(x => hit(LEX.rows[x.i])) });
  return res;
}
const kosha = k => { if (!STATS.api.koshas.includes(k)) throw new HttpError(404, 'unknown_kosha', `Unknown kosha "${k}". Use one of: ${STATS.api.koshas.join(', ')}.`); return k; };
async function thesaurus(k, verse) {
  if (!k) return readJSON('nighantu/index.json');
  const K = await readJSON(`nighantu/${kosha(k)}/index.json`);
  if (!verse) return K;
  if (!/^\d{1,4}(\.\d{1,4}){0,3}$/.test(verse)) throw new HttpError(400, 'bad_parameter', 'A verse number looks like 1.10.1.');   // also keeps the path inside dist/
  const a = verseAddr(verse);
  const page = await readJSON(`nighantu/${k}/verses/${a.section}/${a.page}.json`).catch(() => null);
  const v = page?.verses.find(x => x.num === verse);
  if (!v) {
    const sec = K.sections.find(s => s.id === verse);   // a section id returns its list of verses
    if (sec) { const verses = []; for (const p of sec.pages) verses.push(...(await readJSON(`nighantu/${k}/verses/${sec.id}/${p}.json`)).verses); return { kosha: k, section: sec.id, count: verses.length, verses }; }
    throw new HttpError(404, 'not_found', `No verse ${verse} in ${k}.`);
  }
  return { kosha: k, name_ml: K.name_ml, ...v };
}
async function group(gid) {
  if (!/^[a-z]{1,20}:\d{1,7}$/.test(gid)) throw new HttpError(400, 'bad_parameter', 'A group id looks like amara:601.');
  const a = groupAddr(gid); kosha(a.kosha);
  const g = own(await readJSON(`nighantu/${a.kosha}/groups/${a.page}.json`).catch(() => ({})), gid);
  if (!g) throw new HttpError(404, 'not_found', `No group "${gid}".`);
  return g;
}
async function random(url) {
  const only = url.searchParams.get('dictionary') === '1'; let r;
  for (let n = 0; n < 200; n++) { r = LEX.rows[Math.floor(Math.random() * LEX.rows.length)]; if (!only || r[4] & F_DICT) break; }
  return getEntry(r[0]);
}

async function api(url) {
  const seg = url.pathname.replace(/^\/v1\/?/, '').split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s).normalize('NFC'); } catch { throw new HttpError(400, 'bad_request', 'Malformed URL encoding.'); } });
  const [name, a, b] = seg;
  if (!name) return { name: 'Saṃskṛtam–Malayalam Nighaṇṭu API', version: 'v1', docs: '/api/v1/openapi.json',
    endpoints: ['/v1/lookup?q=', '/v1/search?q=&limit=&offset=', '/v1/reverse?q=', '/v1/thesaurus', '/v1/thesaurus/:kosha', '/v1/thesaurus/:kosha/:verse', '/v1/group/:gid', '/v1/random', '/v1/stats'] };
  if (name === 'lookup' && !a) return lookup(url);
  if (name === 'entry' && a && !b) { url.searchParams.set('q', a); return lookup(url); }
  if (name === 'search' && !a) return search(url);
  if (name === 'reverse' && !a) return reverse(url);
  if (name === 'thesaurus' && seg.length <= 3) return thesaurus(a, b);
  if (name === 'group' && a && !b) return group(a);
  if (name === 'random' && !a) return random(url);
  if (name === 'stats' && !a) return STATS;
  throw new HttpError(404, 'unknown_endpoint', `No such endpoint: ${url.pathname}`);
}

// ---------- http ----------
const gzip = promisify(zlib.gzip); const zipped = new Map();      // gzip of large static files, by path (few and immutable while running)
async function send(res, status, headers, buf, head, key) {
  const H = { ...headers, vary: 'accept-encoding', ...CORS };
  if (buf.length > 1024 && /text|json|svg/.test(H['content-type']) && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '')) {
    const big = key && buf.length > 200000; let z = big && zipped.get(key);
    if (!z || z.src !== buf.length) { z = { src: buf.length, buf: await gzip(buf) }; if (big && zipped.size < 50) zipped.set(key, z); }
    buf = z.buf; H['content-encoding'] = 'gzip';
  }
  res.writeHead(status, { ...H, 'content-length': buf.length }); res.end(head ? undefined : buf);
}
const sendJSON = (res, status, body, head, cache = 'public, max-age=300') =>
  send(res, status, { 'content-type': TYPES['.json'], 'cache-control': status === 200 ? cache : 'no-store' }, Buffer.from(JSON.stringify(body)), head);
async function serveStatic(url, res, head) {
  let p; try { p = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'bad_request', 'Malformed URL encoding.'); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403, CORS).end(); return; }
  const buf = await fs.readFile(file).catch(() => null);
  if (buf) return send(res, 200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
    'cache-control': p.startsWith('/api/') ? 'public, max-age=3600' : 'no-cache', 'x-content-type-options': 'nosniff' }, buf, head, file);
  if (p.startsWith('/api/')) return sendJSON(res, 404, { error: { code: 'not_found', message: `No such file: ${p}` } }, head);
  await send(res, 404, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }, await fs.readFile(path.join(ROOT, '404.html')).catch(() => Buffer.from('Not found')), head);
}
export function createServer() {
  return http.createServer(async (req, res) => {
    const head = req.method === 'HEAD';
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204, CORS).end(); return; }
      let url; try { url = new URL('http://localhost' + (req.url.startsWith('/') ? req.url : '/')); } catch { throw new HttpError(400, 'bad_request', 'Malformed URL.'); }
      const isApi = url.pathname === '/v1' || url.pathname.startsWith('/v1/');
      if (req.method !== 'GET' && !head) { if (isApi) throw new HttpError(405, 'method_not_allowed', 'Only GET is supported.'); res.writeHead(405, CORS).end(); return; }
      if (isApi) await sendJSON(res, 200, await api(url), head, url.pathname.startsWith('/v1/random') ? 'no-store' : undefined); else await serveStatic(url, res, head);
    } catch (e) {
      if (e instanceof HttpError) await sendJSON(res, e.status, { error: { code: e.code, message: e.message }, ...e.extra }, head);
      else { console.error(e); if (!res.headersSent) await sendJSON(res, 500, { error: { code: 'internal_error', message: 'Internal server error.' } }, head); else res.end(); }
    }
  });
}
export async function start(port = 0, host = '127.0.0.1') {
  await load();
  const server = createServer();
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, host, ok); });
  loadText().catch(e => console.error('meaning-text index failed:', e.message));   // warm up in the background
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = +(process.argv[2] || process.env.PORT || 8787), host = process.env.HOST || '0.0.0.0';
  start(port, host).then(s => console.log(`nighantu: ${LEX.rows.length} headwords · UI http://localhost:${s.address().port}/ · API http://localhost:${s.address().port}/v1`))
    .catch(e => { console.error(e.message); process.exit(1); });
}
