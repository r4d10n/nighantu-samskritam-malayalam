// Static-site + static-API build for the Sanskrit–Malayalam nighantu.
// Reads ../data (never modifies it) and writes ./dist: plain static files that work on GitHub Pages,
// Cloudflare Pages, Vercel or any file server (hash routing, relative URLs).
//
//   node build.mjs
//
// Layout of dist/api/v1 (documented in ../docs/API.md and dist/api/v1/openapi.json):
//   stats.json                         counts, bucket sizes, letters
//   index.json                         every headword: [sa, ml, iast, gloss, flags, mlform]
//   entry/<b>.json                     merged entries; b = fnv1a32(headword) % 4096, 3 hex digits
//   source/<b>.json                    Apte / MW / SKD / VCP source text; same hash % 2048
//   reverse/<b>.json                   Malayalam word -> Sanskrit headwords; hash % 1024
//   reverse/keys/<hex codepoint>.json  Malayalam words by first letter (for prefix suggestions)
//   phrase/<b>.json                    compounds and phrases -> parent headword; hash(stem) % 1024
//   nighantu/index.json, nighantu/<kosha>/index.json
//   nighantu/<kosha>/verses/<section>/<page>.json, nighantu/<kosha>/groups/<page>.json
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { toMl, toIAST, norm, stemKey, mlKey, bucket, verseAddr, groupAddr, VERSE_PAGE, GROUP_PAGE, F_DICT, F_NIGH, F_MLDICT } from './src/lib.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, '..', 'data');
const SRC = path.join(HERE, 'src');
const OUT = path.join(HERE, 'dist');
const API = path.join(OUT, 'api', 'v1');

// Bucket counts are fixed so that URLs stay stable as the dictionary grows (sized for ~45,000 headwords).
const BUCKETS = { entry: 4096, source: 2048, reverse: 1024, phrase: 1024 };
const LIMIT_FILES = 19000, LIMIT_BYTES = 20 * 1024 * 1024;
const KOSHAS = ['amara', 'halayudha', 'vaijayanti'];
const KOSHA_META = {
  amara: { title_sa: 'अमरकोशः', author_ml: 'അമരസിംഹൻ', levels_ml: ['കാണ്ഡം', 'വർഗ്ഗം'] },
  halayudha: { title_sa: 'अभिधानरत्नमाला', author_ml: 'ഹലായുധൻ', levels_ml: ['കാണ്ഡം'] },
  vaijayanti: { title_sa: 'वैजयन्ती', author_ml: 'യാദവപ്രകാശൻ', levels_ml: ['കാണ്ഡം', 'അധ്യായം'] },
};

const readJSON = async (f, fallback) => {
  try { return JSON.parse(await fs.readFile(f, 'utf8')); }
  catch (e) { if (fallback !== undefined && e.code === 'ENOENT') return fallback; throw new Error(`${f}: ${e.message}`); }
};
let nFiles = 0, nBytes = 0, largest = ['', 0];
async function write(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const buf = typeof data === 'string' || Buffer.isBuffer(data) ? Buffer.from(data) : Buffer.from(JSON.stringify(data));
  await fs.writeFile(file, buf);
  nFiles++; nBytes += buf.length; if (buf.length > largest[1]) largest = [path.relative(OUT, file), buf.length];
}
/** Write `map` (key -> value) into n hash buckets under dir. Every bucket file exists, so a lookup never 404s. */
async function writeBuckets(dir, n, map, keyOf = k => k) {
  const files = Array.from({ length: n }, () => ({}));
  for (const [k, v] of map) files[parseInt(bucket(keyOf(k), n), 16)][k] = v;
  for (let b = 0; b < n; b += 64) await Promise.all(files.slice(b, b + 64).map((f, i) => write(path.join(dir, (b + i).toString(16).padStart(3, '0') + '.json'), f)));
}
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return [...s].length > n ? [...s].slice(0, n - 1).join('').replace(/[\s,;(]+$/, '') + '…' : s; };
const sortSa = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const uniq = a => [...new Set(a)];

async function main() {
  const t0 = performance.now();
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(OUT, { recursive: true });

  // ---------- load ----------
  const koshas = {};
  for (const k of KOSHAS) koshas[k] = await readJSON(path.join(DATA, 'nighantu', `${k}.json`));
  const entriesRaw = await readJSON(path.join(DATA, 'entries.json'), {});
  const reverseRaw = await readJSON(path.join(DATA, 'reverse-ml.json'), {});
  const dictIndex = await readJSON(path.join(DATA, 'dictionary', 'index.json'), { stats: {}, headwords: {} });
  const dataStats = await readJSON(path.join(DATA, 'stats.json'), {});
  const attestation = await readJSON(path.join(DATA, 'attestation.json'), { stats: {} });
  const lexStats = await readJSON(path.join(DATA, 'lexicon-stats.json'), {});
  const dict = new Map(); // headword -> [entry]
  let dictEntries = 0, dictSenses = 0, dictCitations = 0, dictPhrases = 0;
  const dictDir = path.join(DATA, 'dictionary');
  for (const f of (await fs.readdir(dictDir).catch(() => [])).sort()) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    const arr = await readJSON(path.join(dictDir, f));
    for (const e of Array.isArray(arr) ? arr : Object.values(arr)) {
      const hw = String(e.headword || '').normalize('NFC').trim(); if (!hw) continue;
      if (!dict.has(hw)) dict.set(hw, []);
      dict.get(hw).push(e); dictEntries++;
      dictSenses += e.senses?.length || 0; dictPhrases += e.phrases?.length || 0;
      for (const s of e.senses || []) dictCitations += s.citations?.length || 0;
    }
  }

  // ---------- nighantus ----------
  const groupByKey = new Map(); // "kosha|ref|artha" -> gid, to recover group links for dictionary-only headwords
  const groupById = new Map(KOSHAS.flatMap(k => koshas[k].groups.map(g => [g.gid, g])));
  const nighIndex = [];
  for (const k of KOSHAS) {
    const K = koshas[k]; const meta = KOSHA_META[k];
    const groups = new Map(K.groups.map(g => [g.gid, g]));
    const verseByNum = new Map(K.verses.map(v => [v.num, v]));
    for (const g of K.groups) for (const ref of g.verses || []) groupByKey.set(`${k}|${ref}|${g.artha}`, g.gid);
    // verse pages
    const pages = new Map(); const sections = new Map();
    for (const v of K.verses) {
      const a = verseAddr(v.num);
      if (!sections.has(a.section)) sections.set(a.section, { id: a.section, verses: 0, first: v.num, last: v.num, pages: [], topics: [] });
      const s = sections.get(a.section); s.verses++; s.last = v.num;
      if (!s.pages.includes(a.page)) s.pages.push(a.page);
      const key = `${a.section}/${a.page}`;
      if (!pages.has(key)) pages.set(key, []);
      const gs = (v.groups || []).map(gid => groups.get(gid)).filter(Boolean);
      for (const g of gs) if (s.topics.length < 4 && g.artha && !s.topics.includes(g.artha)) s.topics.push(g.artha);
      pages.get(key).push({ num: v.num, text: v.text, ml: v.ml, groups: gs });
    }
    for (const [key, verses] of pages) {
      const [section, page] = key.split('/');
      await write(path.join(API, 'nighantu', k, 'verses', section, `${page}.json`), { kosha: k, section, page: +page, verses });
    }
    // group pages
    const gpages = new Map();
    for (const g of K.groups) {
      const a = groupAddr(g.gid);
      if (!gpages.has(a.page)) gpages.set(a.page, {});
      gpages.get(a.page)[g.gid] = { ...g, kosha: k, verse_texts: (g.verses || []).map(n => verseByNum.get(n)).filter(Boolean).map(v => ({ num: v.num, text: v.text, ml: v.ml })) };
    }
    for (const [page, obj] of gpages) await write(path.join(API, 'nighantu', k, 'groups', `${page}.json`), obj);
    const info = { kosha: k, name_ml: K.name, ...meta, verses: K.verses.length, groups: K.groups.length,
      words: K.groups.reduce((n, g) => n + (g.words?.length || 0), 0), max_gid: K.groups.reduce((n, g) => Math.max(n, groupAddr(g.gid).n), 0) };
    await write(path.join(API, 'nighantu', k, 'index.json'), { ...info, verse_page: VERSE_PAGE, group_page: GROUP_PAGE, sections: [...sections.values()] });
    nighIndex.push({ ...info, sections: sections.size });
  }
  await write(path.join(API, 'nighantu', 'index.json'), { koshas: nighIndex });

  // ---------- merged entries ----------
  const nigh = new Map(); // trimmed headword -> nighantu entry
  for (const [k, v] of Object.entries(entriesRaw)) {
    const hw = k.normalize('NFC').trim(); if (!hw) continue;
    if (nigh.has(hw)) nigh.get(hw).senses.push(...(v.senses || [])); else nigh.set(hw, { ...v, senses: [...(v.senses || [])] });
  }
  const headwords = uniq([...nigh.keys(), ...dict.keys()]).sort(sortSa);
  const byNorm = new Map();
  for (const hw of headwords) { const n = norm(hw); if (!byNorm.has(n)) byNorm.set(n, []); byNorm.get(n).push(hw); }
  const hasMl = m => m && (m.form || m.stv?.length || m.datuk?.length || m.gundert?.length);

  const entryMap = new Map(), sourceMap = new Map(), phraseMap = new Map(), reverse = new Map(), index = [], letters = {};
  const addRev = (w, hw) => { const k = mlKey(w); if (!k || k.length > 80) return; if (!reverse.has(k)) reverse.set(k, new Set()); reverse.get(k).add(hw); };
  for (const [w, list] of Object.entries(reverseRaw)) for (const hw of list) addRev(w, hw.normalize('NFC').trim());
  for (const hw of headwords) {
    const N = nigh.get(hw), D = dict.get(hw) || [];
    const malayalam = [N?.malayalam, ...D.map(d => d.malayalam)].find(hasMl) || null;
    let nighSenses = N?.senses || [];
    if (!nighSenses.length) {
      const seen = new Set();
      for (const d of D) for (const r of d.nighantu || []) {
        const key = `${r.kosha}|${r.ref}|${r.artha}`; if (seen.has(key)) continue; seen.add(key);
        const gid = groupByKey.get(key); const g = groupById.get(gid);
        nighSenses.push({ kosha: r.kosha, gid: gid || null, ref: r.ref, linga: r.linga, artha: r.artha,
          meaning_ml: g?.meaning_ml || '', equivalents_ml: g?.equivalents_ml || [],
          synonyms: (r.synonyms || []).filter(s => s !== hw) });
      }
    }
    const sources = {};
    const dictionary = D.map(d => {
      const src = Object.fromEntries(Object.entries(d.sources || {}).filter(([, v]) => v && String(v).trim()));
      if (Object.keys(src).length) sources[d.id] = src;
      for (const p of d.phrases || []) {
        const sa = String(p.sa || '');                  // "अम्बिकापुत्रः, अम्बिकासुतः" is findable whole and by each form
        for (const key of new Set([sa, ...sa.split(/,\s*/)].map(stemKey))) {
          if (!key || key === norm(hw)) continue;
          if (!phraseMap.has(key)) phraseMap.set(key, []);
          if (phraseMap.get(key).length < 8) phraseMap.get(key).push({ sa, headword: hw, meaning_ml: p.meaning_ml });
        }
      }
      for (const s of d.senses || []) for (const w of s.equivalents_ml || []) addRev(w, hw);
      return { id: d.id, forms: d.forms || [], pos: d.pos || '', linga: d.linga || '', etymology_ml: d.etymology_ml || '',
        senses: d.senses || [], phrases: d.phrases || [], note_ml: d.note_ml || '', review: d.review || '', sources: Object.keys(src) };
    });
    const variants = (byNorm.get(norm(hw)) || []).filter(x => x !== hw);
    const ml = toMl(hw).replace(/_/g, ' '), iast = toIAST(hw).replace(/_/g, ' ');
    entryMap.set(hw, { headword: hw, ml, iast, variants, dictionary, nighantu: nighSenses, malayalam });
    if (Object.keys(sources).length) sourceMap.set(hw, sources);
    for (const s of nighSenses) {                       // entries.json has no descriptions; the synonym group does
      const g = s.gid && groupById.get(s.gid); s.descriptions_ml = g?.descriptions_ml || [];
    }
    // Lead with the kosha meaning: dictionaries order senses etymologically (समुद्र "sealed" before "sea").
    const firstDict = [...(nighSenses[0]?.equivalents_ml || []).slice(0, 2), ...dictionary.flatMap(d => d.senses).slice(0, 3).flatMap(s => s.equivalents_ml || [])];
    const gloss = clip(dictionary.length && firstDict.length ? uniq(firstDict).slice(0, 5).join(', ')
      : (dictionary[0]?.senses[0]?.meaning_ml || uniq(nighSenses.flatMap(s => s.equivalents_ml?.length ? s.equivalents_ml.slice(0, 2) : s.descriptions_ml.length ? s.descriptions_ml.slice(0, 1) : [s.meaning_ml]).filter(Boolean)).slice(0, 4).join(', ')), 44);
    const flags = (dictionary.length ? F_DICT : 0) | (nighSenses.length ? F_NIGH : 0) | (hasMl(malayalam) ? F_MLDICT : 0);
    const mlform = malayalam?.form && malayalam.form !== ml ? malayalam.form : 0;
    index.push(mlform ? [hw, ml, iast, gloss, flags, mlform] : [hw, ml, iast, gloss, flags]);
    const L = [...hw][0]; letters[L] = (letters[L] || 0) + 1;
  }
  await write(path.join(API, 'index.json'), { fields: ['headword', 'ml', 'iast', 'gloss', 'flags', 'ml_form'], flags: { dictionary: F_DICT, nighantu: F_NIGH, malayalam_dictionaries: F_MLDICT }, headwords: index });
  await writeBuckets(path.join(API, 'entry'), BUCKETS.entry, entryMap);
  await writeBuckets(path.join(API, 'source'), BUCKETS.source, sourceMap);
  await writeBuckets(path.join(API, 'phrase'), BUCKETS.phrase, phraseMap);

  // ---------- reverse (Malayalam -> Sanskrit) ----------
  const revMap = new Map(); const keyShards = new Map();
  for (const [w, set] of reverse) {
    revMap.set(w, [...set].filter(h => entryMap.has(h)));
    const cp = w.codePointAt(0).toString(16).padStart(4, '0');
    if (!keyShards.has(cp)) keyShards.set(cp, []);
    keyShards.get(cp).push(w);
  }
  await writeBuckets(path.join(API, 'reverse'), BUCKETS.reverse, revMap);
  for (const [cp, words] of keyShards) await write(path.join(API, 'reverse', 'keys', `${cp}.json`), words.sort(sortSa));

  // ---------- stats ----------
  const version = crypto.createHash('sha1').update(String(Date.now())).digest('hex').slice(0, 10);
  const stats = {
    generated: new Date().toISOString(), build: version,
    headwords: headwords.length,
    dictionary: { entries: dictEntries, headwords: dict.size, senses: dictSenses, citations: dictCitations, phrases: dictPhrases, ...pick(dictIndex.stats, ['equivalents', 'equivalents_attested', 'review_fixes']) },
    nighantu: Object.fromEntries(nighIndex.map(k => [k.kosha, { name_ml: k.name_ml, verses: k.verses, groups: k.groups, words: k.words }])),
    nighantu_total: { verses: nighIndex.reduce((n, k) => n + k.verses, 0), groups: nighIndex.reduce((n, k) => n + k.groups, 0), headwords: nigh.size, review_fixes: dataStats.total?.review_fixes },
    malayalam: { reverse_words: revMap.size, headwords_with_malayalam_definitions: index.filter(r => r[4] & F_MLDICT).length, ...pick(attestation.stats || {}, ['equivalents_checked', 'equivalents_attested', 'attested_pct']) },
    source_lexica: Object.keys(lexStats).length,
    letters,
    api: { version: 'v1', hash: 'fnv1a32(utf8(key)) % buckets, as 3 lower-case hex digits', buckets: BUCKETS, verse_page: VERSE_PAGE, group_page: GROUP_PAGE, koshas: KOSHAS },
  };
  await write(path.join(API, 'stats.json'), stats);
  await write(path.join(API, 'openapi.json'), JSON.stringify(openapi(stats), null, 1));

  // ---------- static shell ----------
  for (const f of await fs.readdir(SRC)) {
    let buf = await fs.readFile(path.join(SRC, f));
    if (/\.(html|js|css|webmanifest)$/.test(f)) buf = Buffer.from(buf.toString('utf8').replaceAll('__BUILD__', version));
    await write(path.join(OUT, f), buf);
  }
  await write(path.join(OUT, '404.html'), await fs.readFile(path.join(OUT, 'index.html'))); // GitHub Pages fallback
  await write(path.join(OUT, '.nojekyll'), '');
  await write(path.join(OUT, '_headers'),
    '/api/*\n  Access-Control-Allow-Origin: *\n  Cache-Control: public, max-age=3600, stale-while-revalidate=86400\n' +
    '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n');

  // ---------- report + hard limits ----------
  const mb = n => (n / 1048576).toFixed(1) + ' MB';
  console.log(`built ${headwords.length} headwords (${dictEntries} dictionary entries, ${nigh.size} nighantu headwords), ` +
    `${stats.nighantu_total.verses} verses, ${stats.nighantu_total.groups} groups, ${revMap.size} Malayalam words, ${phraseMap.size} phrases ` +
    `in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`dist: ${nFiles} files, ${mb(nBytes)}; largest file ${largest[0]} (${mb(largest[1])})`);
  if (nFiles > LIMIT_FILES) throw new Error(`dist has ${nFiles} files, over the ${LIMIT_FILES} limit`);
  if (largest[1] > LIMIT_BYTES) throw new Error(`${largest[0]} is ${mb(largest[1])}, over the 20 MB limit`);
}
function pick(o, keys) { const r = {}; for (const k of keys) if (o && o[k] !== undefined) r[k] = o[k]; return r; }

function openapi(stats) {
  const j = (description, schema = { type: 'object' }) => ({ description, content: { 'application/json': { schema } } });
  const q = (name, description, required = true, schema = { type: 'string' }) => ({ name, in: 'query', required, description, schema });
  const p = (name, description, schema = { type: 'string' }) => ({ name, in: 'path', required: true, description, schema });
  const bucketParam = (n, what) => p('bucket', `fnv1a32(utf8(${what})) % ${n}, written as 3 lower-case hex digits (000–${(n - 1).toString(16).padStart(3, '0')}).`, { type: 'string', pattern: '^[0-9a-f]{3}$' });
  const err = { 404: j('Not found', { $ref: '#/components/schemas/Error' }), 400: j('Bad request', { $ref: '#/components/schemas/Error' }) };
  const S = ['static'], Q = ['query server'];
  return {
    openapi: '3.0.3',
    info: { title: 'Saṃskṛtam–Malayalam Nighaṇṭu API', version: '1.0.0',
      description: 'Two ways to query the same data. (1) **Static JSON API** under `/api/v1/` — plain files, served by any static host, CORS-friendly; entries are found by hashing the headword into a bucket. (2) **Query server** (`web/server.mjs`) under `/v1/` — search, lookup in any script, reverse lookup. The Malayalam is AI-assisted and needs scholarly review. See docs/API.md.' },
    servers: [{ url: '/', description: 'Same origin as the web app' }],
    tags: [{ name: 'static', description: 'Files in dist/api/v1 (no server needed)' }, { name: 'query server', description: 'Endpoints of web/server.mjs (self-hosted)' }],
    paths: {
      '/api/v1/stats.json': { get: { tags: S, summary: 'Counts, bucket sizes, letters', responses: { 200: j('Statistics and API parameters', { $ref: '#/components/schemas/Stats' }) } } },
      '/api/v1/index.json': { get: { tags: S, summary: 'All headwords', description: `Currently ${stats.headwords} rows: [headword, ml, iast, gloss, flags, ml_form?]. flags: 1 dictionary entry, 2 nighantu, 4 Malayalam dictionaries.`, responses: { 200: j('Headword index', { $ref: '#/components/schemas/Index' }) } } },
      '/api/v1/entry/{bucket}.json': { get: { tags: S, summary: 'Entries by headword bucket', parameters: [bucketParam(stats.api.buckets.entry, 'headword')], responses: { 200: j('Object: headword → Entry', { type: 'object', additionalProperties: { $ref: '#/components/schemas/Entry' } }) } } },
      '/api/v1/source/{bucket}.json': { get: { tags: S, summary: 'Source lexicon text (Apte, MW, SKD, VCP) by headword bucket', parameters: [bucketParam(stats.api.buckets.source, 'headword')], responses: { 200: j('Object: headword → { dictionary entry id → { apte, mw, skd, vcp } }') } } },
      '/api/v1/reverse/{bucket}.json': { get: { tags: S, summary: 'Malayalam word → Sanskrit headwords', parameters: [bucketParam(stats.api.buckets.reverse, 'Malayalam word: NFC, atomic chillus, no joiners, ൗ for ൌ')], responses: { 200: j('Object: Malayalam word → [headword]', { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } }) } } },
      '/api/v1/reverse/keys/{codepoint}.json': { get: { tags: S, summary: 'Malayalam words of the reverse index by first letter', parameters: [p('codepoint', 'First code point of the word as 4 hex digits, e.g. 0d15 for ക')], responses: { 200: j('Sorted array of words', { type: 'array', items: { type: 'string' } }) } } },
      '/api/v1/phrase/{bucket}.json': { get: { tags: S, summary: 'Compounds and phrases → parent headword', parameters: [bucketParam(stats.api.buckets.phrase, 'phrase with final ः / ं / म् removed')], responses: { 200: j('Object: stem → [{ sa, headword, meaning_ml }]') } } },
      '/api/v1/nighantu/index.json': { get: { tags: S, summary: 'The three nighantus', responses: { 200: j('List of koshas') } } },
      '/api/v1/nighantu/{kosha}/index.json': { get: { tags: S, summary: 'Sections of one nighantu', parameters: [p('kosha', 'Kosha id', { type: 'string', enum: KOSHAS })], responses: { 200: j('Sections with verse ranges and page numbers') } } },
      '/api/v1/nighantu/{kosha}/verses/{section}/{page}.json': { get: { tags: S, summary: 'Verses with their synonym groups', parameters: [p('kosha', 'Kosha id', { type: 'string', enum: KOSHAS }), p('section', 'Verse number without its last component, e.g. 1.10 for verse 1.10.3'), p('page', `floor((n − 1) / ${VERSE_PAGE}) where n is the last component of the verse number`, { type: 'integer' })], responses: { 200: j('Page of verses', { type: 'object', properties: { verses: { type: 'array', items: { $ref: '#/components/schemas/Verse' } } } }) } } },
      '/api/v1/nighantu/{kosha}/groups/{page}.json': { get: { tags: S, summary: 'Synonym groups', parameters: [p('kosha', 'Kosha id', { type: 'string', enum: KOSHAS }), p('page', `floor(n / ${GROUP_PAGE}) for gid "<kosha>:<n>"`, { type: 'integer' })], responses: { 200: j('Object: gid → Group', { type: 'object', additionalProperties: { $ref: '#/components/schemas/Group' } }) } } },
      '/v1/lookup': { get: { tags: Q, summary: 'Look a word up in any script', parameters: [q('q', 'Headword in Devanagari, Malayalam script or IAST/plain Latin'), q('sources', 'Set to 1 to include the source lexicon text', false)], responses: { 200: j('Matching entries', { type: 'object', properties: { query: { type: 'string' }, count: { type: 'integer' }, entries: { type: 'array', items: { $ref: '#/components/schemas/Entry' } } } }), ...err } } },
      '/v1/search': { get: { tags: Q, summary: 'Search headwords and Malayalam meanings', parameters: [q('q', 'Query in any script'), q('limit', '1–200, default 20', false, { type: 'integer' }), q('offset', 'default 0', false, { type: 'integer' })], responses: { 200: j('Ranked results', { type: 'object', properties: { query: { type: 'string' }, total: { type: 'integer' }, limit: { type: 'integer' }, offset: { type: 'integer' }, results: { type: 'array', items: { $ref: '#/components/schemas/Hit' } } } }), ...err } } },
      '/v1/reverse': { get: { tags: Q, summary: 'Malayalam word → Sanskrit headwords', parameters: [q('q', 'Malayalam word'), q('prefix', 'Set to 1 to also list other Malayalam words that start with q', false)], responses: { 200: j('Sanskrit headwords'), ...err } } },
      '/v1/thesaurus': { get: { tags: Q, summary: 'The three nighantus', responses: { 200: j('List of koshas') } } },
      '/v1/thesaurus/{kosha}': { get: { tags: Q, summary: 'Sections of one nighantu', parameters: [p('kosha', 'Kosha id', { type: 'string', enum: KOSHAS })], responses: { 200: j('Sections'), ...err } } },
      '/v1/thesaurus/{kosha}/{verse}': { get: { tags: Q, summary: 'One verse with its synonym groups', parameters: [p('kosha', 'Kosha id', { type: 'string', enum: KOSHAS }), p('verse', 'Verse number, e.g. 1.10.1')], responses: { 200: j('Verse', { $ref: '#/components/schemas/Verse' }), ...err } } },
      '/v1/group/{gid}': { get: { tags: Q, summary: 'One synonym group', parameters: [p('gid', 'Group id, e.g. amara:601')], responses: { 200: j('Group', { $ref: '#/components/schemas/Group' }), ...err } } },
      '/v1/random': { get: { tags: Q, summary: 'A random entry', parameters: [q('dictionary', 'Set to 1 to pick only headwords with a full dictionary entry', false)], responses: { 200: j('Entry', { $ref: '#/components/schemas/Entry' }) } } },
      '/v1/stats': { get: { tags: Q, summary: 'Statistics', responses: { 200: j('Statistics', { $ref: '#/components/schemas/Stats' }) } } },
    },
    components: { schemas: {
      Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } }, suggestions: { type: 'array', items: { $ref: '#/components/schemas/Hit' } } } },
      Stats: { type: 'object', properties: { headwords: { type: 'integer' }, dictionary: { type: 'object' }, nighantu: { type: 'object' }, malayalam: { type: 'object' }, letters: { type: 'object' }, api: { type: 'object', properties: { buckets: { type: 'object' }, verse_page: { type: 'integer' }, group_page: { type: 'integer' } } } } },
      Index: { type: 'object', properties: { fields: { type: 'array', items: { type: 'string' } }, flags: { type: 'object' }, headwords: { type: 'array', items: { type: 'array', description: '[headword, ml, iast, gloss, flags, ml_form?]', items: {} } } } },
      Hit: { type: 'object', properties: { headword: { type: 'string' }, ml: { type: 'string' }, iast: { type: 'string' }, gloss: { type: 'string' }, ml_form: { type: 'string' }, has: { type: 'array', items: { type: 'string', enum: ['dictionary', 'nighantu', 'malayalam'] } }, match: { type: 'string', enum: ['exact', 'prefix', 'substring', 'equivalent', 'meaning'] } } },
      Entry: { type: 'object', properties: {
        headword: { type: 'string', description: 'Devanagari stem' }, ml: { type: 'string', description: 'Malayalam-script transliteration' }, iast: { type: 'string' },
        variants: { type: 'array', items: { type: 'string' }, description: 'Other spellings of the same word that have their own entry' },
        dictionary: { type: 'array', items: { $ref: '#/components/schemas/DictionaryEntry' } },
        nighantu: { type: 'array', items: { $ref: '#/components/schemas/NighantuSense' } },
        malayalam: { type: 'object', nullable: true, description: 'How Malayalam dictionaries define the tatsama word', properties: { form: { type: 'string' }, stv: { type: 'array', items: { type: 'string' } }, datuk: { type: 'array', items: { type: 'string' } }, gundert: { type: 'array', items: { type: 'string' } } } },
        sources: { type: 'object', description: 'Only from the query server with sources=1' } } },
      DictionaryEntry: { type: 'object', properties: { id: { type: 'string' }, forms: { type: 'array', items: { type: 'string' } }, pos: { type: 'string' }, linga: { type: 'string' }, etymology_ml: { type: 'string' },
        senses: { type: 'array', items: { type: 'object', properties: { meaning_ml: { type: 'string' }, equivalents_ml: { type: 'array', items: { type: 'string' } }, descriptions_ml: { type: 'array', items: { type: 'string' } }, domain: { type: 'string' }, unattested_ml: { type: 'array', items: { type: 'string' } },
          citations: { type: 'array', items: { type: 'object', properties: { sa: { type: 'string' }, ref: { type: 'string' }, ml: { type: 'string' } } } } } } },
        phrases: { type: 'array', items: { type: 'object', properties: { sa: { type: 'string' }, meaning_ml: { type: 'string' } } } }, note_ml: { type: 'string' }, review: { type: 'string' }, sources: { type: 'array', items: { type: 'string' }, description: 'Which source texts exist in source/<bucket>.json' } } },
      NighantuSense: { type: 'object', properties: { kosha: { type: 'string' }, gid: { type: 'string', nullable: true }, ref: { type: 'string', description: 'Verse number' }, linga: { type: 'string' }, pos: { type: 'string' }, domain: { type: 'string' }, meaning_ml: { type: 'string' }, gloss_ml: { type: 'string' }, equivalents_ml: { type: 'array', items: { type: 'string' } }, descriptions_ml: { type: 'array', items: { type: 'string' } }, synonyms: { type: 'array', items: { type: 'string' } }, review: { type: 'string' } } },
      Group: { type: 'object', properties: { gid: { type: 'string' }, kosha: { type: 'string' }, artha: { type: 'string' }, meaning_ml: { type: 'string' }, equivalents_ml: { type: 'array', items: { type: 'string' } }, descriptions_ml: { type: 'array', items: { type: 'string' } }, pos: { type: 'string' }, domain: { type: 'string' }, note_ml: { type: 'string' }, verses: { type: 'array', items: { type: 'string' } }, review: { type: 'string' }, attestation: { type: 'string' },
        words: { type: 'array', items: { type: 'object', properties: { sa: { type: 'string' }, ml: { type: 'string' }, linga: { type: 'string' }, gloss_ml: { type: 'string' } } } }, verse_texts: { type: 'array', items: { type: 'object' } } } },
      Verse: { type: 'object', properties: { num: { type: 'string' }, text: { type: 'string' }, ml: { type: 'string' }, groups: { type: 'array', items: { $ref: '#/components/schemas/Group' } } } },
    } },
  };
}

main().catch(e => { console.error(e); process.exit(1); });
