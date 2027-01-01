// Smoke tests for the built site: node test.mjs   (run "npm run build" first)
// Starts server.mjs on a free port and checks every query endpoint, the static API bucket scheme and the static shell.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './server.mjs';
import http from 'node:http';
import { mlKey, Lexicon, bucket, fnv1a, toMl, toDeva, toIAST, fold, norm, stemKey, verseAddr, groupAddr } from './src/lib.js';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const server = await start(0, '127.0.0.1');
const base = `http://127.0.0.1:${server.address().port}`;
const get = async (p, status = 200) => {
  const r = await fetch(base + p); const type = r.headers.get('content-type') || '';
  assert.equal(r.status, status, `${p} -> HTTP ${r.status}`);
  return type.includes('json') ? Object.assign(await r.json(), { _headers: r.headers }) : await r.text();
};
const u = encodeURIComponent;
let failed = 0, passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n')[0]}`); }
}

const stats = await get('/api/v1/stats.json');
const B = stats.api.buckets;

await test('lib: hashing and script conversion', () => {
  assert.equal(fnv1a(''), 0x811c9dc5); assert.equal(fnv1a('a'), 0xe40c292c); assert.equal(fnv1a('foobar'), 0xbf9cf968);
  assert.match(bucket('समुद्र', 4096), /^[0-9a-f]{3}$/);
  assert.equal(toMl('समुद्र'), 'സമുദ്ര'); assert.equal(toDeva('സമുദ്രം'), 'समुद्रं'); assert.equal(toIAST('संस्कृत'), 'saṃskṛta'); assert.equal(toIAST('अंश'), 'aṃśa');
  assert.equal(toDeva('സൗന്ദര്യ'), 'सौन्दर्य'); assert.equal(toMl('सौन्दर्य'), 'സൗന്ദര്യ'); assert.equal(mlKey('കടല്\u200d'), 'കടൽ');
  assert.equal(toMl('कार्य'), 'കാര്യ'); assert.equal(toMl('कर्मन्'), 'കർമൻ'); assert.equal(toMl('कुम्भ'), 'കുംഭ');
  const lex = new Lexicon([['अर्ध', 'അർധ', 'ardha', '', 1], ['सौर', 'സൗര', 'saura', '', 1]]); assert.deepEqual(lex.resolve('അർദ്ധം'), [0]); assert.deepEqual(lex.resolve('സൗരം'), [1]);
  assert.equal(stemKey('समुद्रः'), 'समुद्र'); assert.equal(norm('अंक'), 'अङ्क'); assert.equal(fold('Saṃskṛta'), fold('samskrta'));
  assert.deepEqual(verseAddr('1.10.41'), { section: '1.10', n: 41, page: 2 }); assert.deepEqual(groupAddr('amara:601'), { kosha: 'amara', n: 601, page: 6 });
});

await test('/v1/stats', async () => {
  const s = await get('/v1/stats');
  assert.ok(s.headwords > 10000); assert.ok(s.dictionary.entries > 1000); assert.equal(s.nighantu.amara.verses, 1551);
  assert.equal(s._headers.get('access-control-allow-origin'), '*');
});
for (const q of ['समुद्र', 'സമുദ്രം', 'സമുദ്ര', 'samudra', 'Samudraḥ', 'समुद्रः']) await test(`/v1/lookup ${q}`, async () => {
  const r = await get('/v1/lookup?q=' + u(q));
  assert.ok(r.count >= 1); const e = r.entries.find(x => x.headword === 'समुद्र'); assert.ok(e, 'समुद्र not among matches');
  assert.equal(e.ml, 'സമുദ്ര'); assert.equal(e.iast, 'samudra'); assert.ok(e.nighantu.length >= 1);
  assert.ok(e.nighantu.some(s => s.kosha === 'amara' && s.synonyms.includes('सागर')));
});
await test('/v1/lookup अंश (full dictionary entry with citations)', async () => {
  const r = await get('/v1/lookup?q=' + u('अंश') + '&sources=1'); const e = r.entries[0];
  assert.equal(e.headword, 'अंश'); assert.ok(e.dictionary.length >= 1);
  const d = e.dictionary[0]; assert.ok(d.senses.length >= 2); assert.ok(d.senses[0].equivalents_ml.length); assert.ok(d.senses.some(s => s.citations?.length && s.citations[0].sa && s.citations[0].ml));
  assert.ok(d.etymology_ml); assert.ok(e.malayalam?.form); assert.ok(Object.values(e.sources)[0].apte);
});
await test('/v1/lookup errors', async () => {
  const miss = await get('/v1/lookup?q=' + u('क्ष्क्ष्क्ष्'), 404); assert.equal(miss.error.code, 'not_found'); assert.ok(Array.isArray(miss.suggestions));
  const bad = await get('/v1/lookup', 400); assert.equal(bad.error.code, 'missing_parameter');
  const none = await get('/v1/nope', 404); assert.equal(none.error.code, 'unknown_endpoint');
});
await test('/v1/search prefix, paging, Latin', async () => {
  const r = await get('/v1/search?q=' + u('समुद्र') + '&limit=5');
  assert.equal(r.results[0].headword, 'समुद्र'); assert.equal(r.results[0].match, 'exact'); assert.ok(r.total > 1); assert.ok(r.results.length <= 5);
  const p2 = await get('/v1/search?q=' + u('समुद्र') + '&limit=5&offset=1'); assert.equal(p2.results[0].headword, r.results[1].headword);
  const l = await get('/v1/search?q=samud&limit=50'); assert.ok(l.results.some(x => x.headword === 'समुद्र' && x.match === 'prefix'));
  const bad = await get('/v1/search?q=x&limit=abc', 400); assert.equal(bad.error.code, 'bad_parameter');
});
await test('/v1/search Malayalam meaning text', async () => {
  const r = await get('/v1/search?q=' + u('കടൽ') + '&limit=200');
  assert.ok(r.results.some(x => x.headword === 'समुद्र' && x.match === 'equivalent')); assert.ok(r.results.some(x => x.match === 'meaning'));
});
await test('/v1/reverse കടൽ', async () => {
  const r = await get('/v1/reverse?q=' + u('കടൽ') + '&prefix=1');
  const words = r.results.map(x => x.headword); assert.ok(words.includes('समुद्र')); assert.ok(words.includes('सागर')); assert.ok(r.total >= 10);
  assert.ok(r.related.every(w => w.startsWith('കടൽ')));
  await get('/v1/reverse?q=' + u('ക്ഷ്ക്ഷ്ക്ഷ്'), 404);
});
await test('/v1/thesaurus', async () => {
  const all = await get('/v1/thesaurus'); assert.deepEqual(all.koshas.map(k => k.kosha), ['amara', 'halayudha', 'vaijayanti']);
  const k = await get('/v1/thesaurus/amara'); assert.ok(k.sections.length >= 20);
  const v = await get('/v1/thesaurus/amara/1.10.1'); assert.equal(v.num, '1.10.1'); assert.match(v.text, /समुद्र/); assert.ok(v.ml); assert.ok(v.groups[0].words.some(w => w.sa === 'समुद्र'));
  const h = await get('/v1/thesaurus/halayudha/1.1'); assert.equal(h.num, '1.1');
  await get('/v1/thesaurus/amara/99.99.99', 404); const bad = await get('/v1/thesaurus/nokosha', 404); assert.equal(bad.error.code, 'unknown_kosha');
});
await test('/v1/group', async () => {
  const e = (await get('/v1/lookup?q=' + u('समुद्र'))).entries[0]; const gid = e.nighantu[0].gid;
  const g = await get('/v1/group/' + u(gid)); assert.equal(g.gid, gid); assert.ok(g.words.some(w => w.sa === 'समुद्र')); assert.ok(g.meaning_ml); assert.ok(g.verse_texts.length);
  await get('/v1/group/amara:999999', 404);
});
await test('/v1/random', async () => {
  const e = await get('/v1/random'); assert.ok(e.headword && e.ml);
  const d = await get('/v1/random?dictionary=1'); assert.ok(d.dictionary.length >= 1);
});

/** Raw request: fetch() would normalise the path before sending it. */
const raw = (p, { method = 'GET', headers = {} } = {}) => new Promise((ok, fail) => http.request({ host: '127.0.0.1', port: server.address().port, path: p, method, headers }, r => {
  const c = []; r.on('data', d => c.push(d)).on('end', () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c).toString() })); }).on('error', fail).end());
await test('server: no path traversal', async () => {
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/server.mjs', '/api/v1/..%2f..%2f..%2fpackage.json', '/....//package.json', '/%00', '/..%5cpackage.json']) {
    const r = await raw(p); assert.ok(r.status >= 400, `${p} -> ${r.status}`); assert.doesNotMatch(r.body, /"scripts"|createServer/);
  }
  for (const v of ['..%2f..%2f..%2f..%2fstats.1', '..%2f1', '1.x', 'a'.repeat(500)]) assert.equal((await raw('/v1/thesaurus/amara/' + v)).status, 400, v);
  for (const g of ['amara:..%2f1', '__proto__', 'amara:1e9']) assert.equal((await raw('/v1/group/' + g)).status, 400, g);
});
await test('server: malformed input gives JSON 4xx, never 5xx', async () => {
  for (const p of ['/%E0%A4', '/v1/group/%E0', '//', '/v1/reverse?q=constructor', '/v1/reverse?q=__proto__', '/v1/lookup?q=%E0%A4', '/v1/lookup?q=' + 'a'.repeat(201), '/v1/search?q=a&limit=0', '/v1/search?q=a&offset=-1', '/v1/search?q=a&limit=1.5']) {
    const r = await raw(p); assert.ok(r.status === 200 || (r.status >= 400 && r.status < 500), `${p} -> ${r.status}`); if (p.startsWith('/v1/')) { assert.ok(r.status >= 400, p); assert.ok(JSON.parse(r.body).error.code); }
  }
  const post = await raw('/v1/stats', { method: 'POST' }); assert.equal(post.status, 405); assert.equal(JSON.parse(post.body).error.code, 'method_not_allowed');
  const big = JSON.parse((await raw('/v1/search?q=a&limit=99999')).body); assert.equal(big.limit, 200); assert.equal(big.results.length, 200);
});
await test('server: CORS preflight, HEAD, gzip', async () => {
  const o = await raw('/v1/lookup', { method: 'OPTIONS' }); assert.equal(o.status, 204); assert.equal(o.headers['access-control-allow-origin'], '*');
  const hd = await raw('/v1/stats', { method: 'HEAD' }); assert.equal(hd.status, 200); assert.equal(hd.body, '');
  const z = await raw('/api/v1/index.json', { headers: { 'accept-encoding': 'gzip' } }); assert.equal(z.headers['content-encoding'], 'gzip');
  assert.equal((await raw('/v1/random')).headers['cache-control'], 'no-store');
});
await test('descriptions reach entries whose sense has no equivalents', async () => {
  const src = JSON.parse(await fs.readFile(path.join(DIST, '..', '..', 'data', 'nighantu', 'amara.json'), 'utf8'));
  const g = src.groups.find(x => !x.equivalents_ml.length && x.descriptions_ml?.length); if (!g) return;
  const e = (await get('/v1/lookup?q=' + u(g.words[0].sa.trim()))).entries.flatMap(x => x.nighantu).find(s => s.gid === g.gid);
  assert.deepEqual(e.descriptions_ml, g.descriptions_ml);
});

await test('static API: index.json', async () => {
  const idx = await get('/api/v1/index.json'); assert.equal(idx.headwords.length, stats.headwords);
  const row = idx.headwords.find(r => r[0] === 'समुद्र'); assert.equal(row[1], 'സമുദ്ര'); assert.equal(row[2], 'samudra'); assert.ok(row[3].length > 0);
});
await test('static API: entry bucket lookup resolves', async () => {
  for (const hw of ['समुद्र', 'अंश', 'अग्नि']) {
    const e = (await get(`/api/v1/entry/${bucket(hw, B.entry)}.json`))[hw];
    assert.ok(e, `${hw} not in its bucket`); assert.equal(e.headword, hw);
  }
  const src = (await get(`/api/v1/source/${bucket('अंश', B.source)}.json`))['अंश']; assert.ok(Object.values(src)[0].apte.length > 50);
});
await test('static API: every headword is in the bucket its hash names', async () => {
  const idx = JSON.parse(await fs.readFile(path.join(DIST, 'api/v1/index.json'), 'utf8')); const byBucket = new Map();
  for (const r of idx.headwords) { const b = bucket(r[0], B.entry); if (!byBucket.has(b)) byBucket.set(b, []); byBucket.get(b).push(r[0]); }
  let n = 0;
  for (const [b, words] of [...byBucket].slice(0, 300)) { const obj = JSON.parse(await fs.readFile(path.join(DIST, `api/v1/entry/${b}.json`), 'utf8')); for (const w of words) { assert.ok(obj[w], `${w} missing from entry/${b}.json`); n++; } }
  assert.ok(n > 500);
});
await test('static API: reverse, phrase, nighantu files', async () => {
  const rev = (await get(`/api/v1/reverse/${bucket('കടൽ', B.reverse)}.json`))['കടൽ']; assert.ok(rev.includes('समुद्र'));
  const keys = await get('/api/v1/reverse/keys/0d15.json'); assert.ok(keys.includes('കടൽ'));
  const a = verseAddr('1.10.1'); const page = await get(`/api/v1/nighantu/amara/verses/${a.section}/${a.page}.json`); assert.ok(page.verses.some(v => v.num === '1.10.1'));
  const g = groupAddr('amara:601'); const groups = await get(`/api/v1/nighantu/${g.kosha}/groups/${g.page}.json`); assert.ok(groups['amara:601']);
  if (stats.dictionary.phrases) { const ph = (await get(`/api/v1/phrase/${bucket('अंशावतार', B.phrase)}.json`))['अंशावतार']; assert.ok(ph?.some(p => p.headword === 'अंश')); }
  const spec = await get('/api/v1/openapi.json'); assert.ok(spec.paths['/v1/lookup'] && spec.paths['/api/v1/entry/{bucket}.json']);
});
await test('static shell and limits', async () => {
  const html = await get('/'); assert.match(html, /<main id="main"/); assert.doesNotMatch(html, /__BUILD__/);
  for (const f of ['/app.js', '/lib.js', '/styles.css', '/sw.js', '/manifest.webmanifest', '/icon.svg']) await get(f);
  await get('/no-such-page', 404);
  let files = 0, largest = 0;
  const walk = async d => { for (const e of await fs.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) await walk(p); else { files++; largest = Math.max(largest, (await fs.stat(p)).size); } } };
  await walk(DIST);
  assert.ok(files < 19000, `${files} files`); assert.ok(largest < 20 * 1024 * 1024, `largest file ${largest} bytes`);
});

server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
