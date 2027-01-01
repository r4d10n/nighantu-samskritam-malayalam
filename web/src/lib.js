// Shared helpers for the browser app, the build script and the query server.
// Pure ES module, no dependencies: script conversion, normalisation, bucket hashing, headword matching.

// ---------- script conversion (Devanagari <-> Malayalam share the ISCII layout) ----------
export const toMlRaw = s => String(s).replace(/[\u0900-\u097F]/g, c => {
  const n = c.charCodeAt(0);
  if (n === 0x0950) return 'ഓം';
  if (n === 0x0964 || n === 0x0965) return c;                       // danda
  if (n >= 0x0966 && n <= 0x096F) return String(n - 0x0966);        // digits
  if (n === 0x094C) return 'ൗ';                                     // modern au sign, as the data spells it
  return String.fromCharCode(n + 0x0400);
});
export const toMl = s => toMlRaw(s)
  .replace(/മ്(?=[ബഭ])/g, 'ം')                                    // അംബിക, കുംഭം
  .replace(/ര്(?=[ക-മര-ഹ])/g, 'ർ')                                // repha before a consonant other than യ (കാര്യം, but കർമം)
  .replace(/([നണലളര])്(?![\u0D00-\u0D7F])/g, (m, c) => ({ 'ന': 'ൻ', 'ണ': 'ൺ', 'ല': 'ൽ', 'ള': 'ൾ', 'ര': 'ർ' }[c])); // word-final chillus
const CHILLU = { 'ൺ': 'ण्', 'ൻ': 'न्', 'ർ': 'र्', 'ൽ': 'ल्', 'ൾ': 'ळ्', 'ൿ': 'क्', 'ൎ': 'र्', 'ൗ': 'ौ' };
export const toDeva = s => String(s).replace(/[\u0D00-\u0D7F]/g, c => {
  if (CHILLU[c]) return CHILLU[c];
  const n = c.charCodeAt(0);
  if (n >= 0x0D66 && n <= 0x0D6F) return String(n - 0x0D66);
  return String.fromCharCode(n - 0x0400);
});

// ---------- Devanagari -> IAST ----------
const V = { 'अ': 'a', 'आ': 'ā', 'इ': 'i', 'ई': 'ī', 'उ': 'u', 'ऊ': 'ū', 'ऋ': 'ṛ', 'ॠ': 'ṝ', 'ऌ': 'ḷ', 'ॡ': 'ḹ', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऎ': 'e', 'ऒ': 'o' };
const M = { 'ा': 'ā', 'ि': 'i', 'ी': 'ī', 'ु': 'u', 'ू': 'ū', 'ृ': 'ṛ', 'ॄ': 'ṝ', 'ॢ': 'ḷ', 'ॣ': 'ḹ', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॆ': 'e', 'ॊ': 'o' };
const C = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ṅ', 'च': 'c', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'ñ', 'ट': 'ṭ', 'ठ': 'ṭh', 'ड': 'ḍ', 'ढ': 'ḍh', 'ण': 'ṇ',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'ś', 'ष': 'ṣ', 'स': 's', 'ह': 'h', 'ळ': 'ḻ', 'ऱ': 'ṟ', 'ऴ': 'ḻ' };
const O = { 'ं': 'ṃ', 'ः': 'ḥ', 'ँ': 'm̐', 'ऽ': "'", 'ॐ': 'oṃ', '।': '|', '॥': '||' };
export function toIAST(s) {
  s = String(s); let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (C[c]) {
      out += C[c]; const n = s[i + 1];
      if (n === '्') i++; else if (M[n]) { out += M[n]; i++; } else out += 'a';
    } else if (V[c]) out += V[c]; else if (O[c]) out += O[c];
    else if (c >= '०' && c <= '९') out += String(c.charCodeAt(0) - 0x0966);
    else if (c === '\u200c' || c === '\u200d') continue; else out += c;
  }
  return out;
}

// ---------- normalisation ----------
const NASAL = [[/ं(?=[क-ङ])/g, 'ङ्'], [/ं(?=[च-ञ])/g, 'ञ्'], [/ं(?=[ट-ण])/g, 'ण्'], [/ं(?=[त-न])/g, 'न्'], [/ं(?=[प-म])/g, 'म्']];
/** Comparison key for a Devanagari word: NFC, no joiners or outer spaces, anusvara before a stop -> class nasal. */
export function norm(s) {
  s = String(s).normalize('NFC').replace(/[\u200c\u200d]/g, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, to] of NASAL) s = s.replace(re, to);
  return s;
}
/** norm() with a final visarga / anusvara / म् removed, so that nominative forms (समुद्रः, ज्ञानम्) meet the stem. */
export const stemKey = s => norm(s).replace(/(ः|ं|म्)$/, '');
/** Loose key for romanised input: strips diacritics, sh->s, ch->c, doubled vowels, etc. */
export const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/chh/g, 'c').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/w/g, 'v').replace(/ri/g, 'r')
  .replace(/aa/g, 'a').replace(/ii|ee/g, 'i').replace(/uu|oo/g, 'u').replace(/[^a-z]/g, '').replace(/n(?=[sh])/g, 'm');
export const scriptOf = q => /[\u0900-\u097F]/.test(q) ? 'deva' : /[\u0D00-\u0D7F]/.test(q) ? 'ml' : /[a-zA-Z\u00c0-\u024f\u1e00-\u1eff]/.test(q) ? 'latin' : 'other';
/** Key under which a Malayalam word is stored in the reverse index. */
const OLD_CHILLU = { 'ണ': 'ൺ', 'ന': 'ൻ', 'ര': 'ർ', 'ല': 'ൽ', 'ള': 'ൾ', 'ക': 'ൿ' };
export const mlKey = s => String(s).normalize('NFC').replace(/([ണനരലളക])്\u200d/g, (m, c) => OLD_CHILLU[c])   // older keyboards: consonant + virama + ZWJ
  .replace(/[\u200c\u200d]/g, '').replace(/ൌ/g, 'ൗ').replace(/ൎ/g, 'ർ').replace(/\s+/g, ' ').trim();
/** Own-property lookup, so that words such as "constructor" never reach Object.prototype. */
export const own = (obj, key) => obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;

// ---------- bucket scheme of the static API ----------
const enc = new TextEncoder();
/** 32-bit FNV-1a over the UTF-8 bytes of the string. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (const b of enc.encode(String(str))) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
/** File stem of the bucket that holds `key` when there are `n` buckets: lower-case hex, 3 digits. */
export const bucket = (key, n) => (fnv1a(key) % n).toString(16).padStart(3, '0');
export const VERSE_PAGE = 20, GROUP_PAGE = 100;
/** "1.10.3" -> { section: "1.10", n: 3, page: 0 } */
export function verseAddr(num) {
  const parts = String(num).split('.'); const n = parseInt(parts.pop(), 10) || 0;
  return { section: parts.join('.'), n, page: Math.floor(Math.max(0, n - 1) / VERSE_PAGE) };
}
/** "amara:601" -> { kosha: "amara", n: 601, page: 6 } */
export function groupAddr(gid) {
  const [kosha, num] = String(gid).split(':'); const n = parseInt(num, 10) || 0;
  return { kosha, n, page: Math.floor(n / GROUP_PAGE) };
}

// ---------- headword index ----------
// Index rows: [headword, malayalam transliteration, IAST, short gloss, flags, malayalam dictionary form | 0]
export const F_DICT = 1, F_NIGH = 2, F_MLDICT = 4;
export class Lexicon {
  constructor(rows) {
    this.rows = rows; this.exact = new Map(); this.byNorm = new Map(); this.byStem = new Map(); this.byFold = new Map(); this.byMlForm = new Map();
    this.folds = new Array(rows.length); this.norms = new Array(rows.length);
    const add = (m, k, i) => { const a = m.get(k); if (a) a.push(i); else m.set(k, [i]); };
    rows.forEach((r, i) => {
      this.exact.set(r[0], i); const n = norm(r[0]); this.norms[i] = n; add(this.byNorm, n, i);
      const st = n.replace(/(ः|ं|म्)$/, ''); if (st !== n) add(this.byStem, st, i);
      const f = fold(r[2]); this.folds[i] = f; add(this.byFold, f, i);
      if (r[5]) add(this.byMlForm, mlKey(r[5]), i);
    });
  }
  get(hw) { const i = this.exact.get(hw); return i === undefined ? null : this.rows[i]; }
  /** Row numbers of the headwords a query names exactly, in any script. Best candidates first. */
  resolve(q) {
    q = String(q ?? '').normalize('NFC').trim(); if (!q) return [];
    const out = []; const push = a => { for (const i of a || []) if (!out.includes(i)) out.push(i); };
    const sc = scriptOf(q);
    if (sc === 'latin') { const f = fold(q); push(this.byFold.get(f)); if (/[hm]$/.test(f)) push(this.byFold.get(f.slice(0, -1))); return out; }   // samudraḥ, jñānam
    if (this.exact.has(q)) out.push(this.exact.get(q));
    if (sc === 'ml') push(this.byMlForm.get(mlKey(q)));
    const d = toDeva(q), n = norm(d), st = stemKey(d);
    push(this.byNorm.get(n)); push(this.byNorm.get(st)); push(this.byStem.get(n)); push(this.byStem.get(st));
    if (sc === 'ml') {                                   // Malayalam habits: സ്വർഗ്ഗം -> स्वर्ग, അർദ്ധം -> अर्ध, final -ൻ/-ം/-ാവ്
      const alt = st.replace(/र्([कगचजटडतदपबमयवणलस])्\1/g, 'र्$1').replace(/र्(?:क्(?=ख)|ग्(?=घ)|च्(?=छ)|ज्(?=झ)|ट्(?=ठ)|ड्(?=ढ)|त्(?=थ)|द्(?=ध)|प्(?=फ)|ब्(?=भ))/g, 'र्');
      if (alt !== st) { push(this.byNorm.get(alt)); push(this.byStem.get(alt)); }
      if (/न्$/.test(n)) push(this.byNorm.get(n.replace(/न्$/, '')));
    }
    return out;
  }
  /** Ranked headword search. Returns [{ i, tier }]: 0 exact, 1 prefix, 2 substring, 3 gloss text. */
  search(q, { limit = 50, gloss = true } = {}) {
    q = String(q ?? '').normalize('NFC').trim(); if (!q) return [];
    const sc = scriptOf(q); const seen = new Set(); const tiers = [[], [], [], []];
    for (const i of this.resolve(q)) { seen.add(i); tiers[0].push(i); }
    const rows = this.rows;
    if (sc === 'latin') {
      const f = fold(q);
      if (f.length) for (let i = 0; i < rows.length; i++) {
        if (seen.has(i)) continue; const p = this.folds[i].indexOf(f);
        if (p === 0) tiers[1].push(i); else if (p > 0 && f.length > 2) tiers[2].push(i);
      }
    } else if (sc === 'deva' || sc === 'ml') {
      const n = stemKey(toDeva(q)); const mq = sc === 'ml' ? mlKey(q) : null;
      for (let i = 0; i < rows.length; i++) {
        if (seen.has(i)) continue; const p = this.norms[i].indexOf(n);
        if (p === 0 || (mq && rows[i][5] && rows[i][5].startsWith(mq))) tiers[1].push(i);
        else if (p > 0 && n.length > 1) tiers[2].push(i);
        else if (gloss && mq && mq.length > 1 && rows[i][3].includes(mq)) tiers[3].push(i);
      }
    }
    const len = i => rows[i][0].length;
    for (const t of [1, 2]) tiers[t].sort((a, b) => len(a) - len(b) || (rows[a][0] < rows[b][0] ? -1 : 1));
    const out = [];
    for (let t = 0; t < 4; t++) for (const i of tiers[t]) out.push({ i, tier: t });
    out.total = out.length;
    return limit ? Object.assign(out.slice(0, limit), { total: out.length }) : out;
  }
}
