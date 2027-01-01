// Sanskrit–Malayalam nighantu: dictionary + thesaurus reader.
// No framework: hash routing and lazy JSON from the static API in api/v1/. Works from any static host or sub-path.
import { toMl, toDeva, norm, stemKey, mlKey, scriptOf, bucket, verseAddr, groupAddr, own, Lexicon, F_DICT, F_NIGH, F_MLDICT } from './lib.js?v=__BUILD__';

const $ = (s, r = document) => r.querySelector(s);
const main = $('#main');
const h = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const enc = encodeURIComponent;
const num = n => Number(n || 0).toLocaleString('en-IN');

// ---------- persistent state ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('nsm.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('nsm.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const settings = Object.assign({ theme: 'auto', size: 18, script: 'deva', openSrc: false }, store.get('settings', {}));
let bookmarks = store.get('bookmarks', []);
const sk = s => (settings.script === 'ml' ? toMl(s) : String(s ?? '')).replace(/_/g, ' ');             // Sanskrit in the reader's chosen script

// ---------- data (the same static API that is documented for other clients) ----------
const API = 'api/v1/';
const cache = new Map();
function getJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(API + url).then(r => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); })
    .catch(e => { cache.delete(url); throw e; }));
  return cache.get(url);
}
let STATS, LEX, lexPromise;
const loadStats = async () => STATS || (STATS = await getJSON('stats.json'));
const loadLex = () => lexPromise || (lexPromise = getJSON('index.json').then(d => (LEX = new Lexicon(d.headwords))).catch(e => { lexPromise = null; throw e; }));
const B = kind => STATS.api.buckets[kind];
const getEntry = async hw => own(await getJSON(`entry/${bucket(hw, B('entry'))}.json`), hw) || null;
const getSources = async hw => own(await getJSON(`source/${bucket(hw, B('source'))}.json`), hw) || {};
const getReverse = async w => own(await getJSON(`reverse/${bucket(w, B('reverse'))}.json`), w) || [];
const getPhrases = async s => own(await getJSON(`phrase/${bucket(s, B('phrase'))}.json`), s) || [];
const getReverseKeys = w => getJSON(`reverse/keys/${w.codePointAt(0).toString(16).padStart(4, '0')}.json`).catch(() => []);
const getGroup = async gid => { const a = groupAddr(gid); return own(await getJSON(`nighantu/${a.kosha}/groups/${a.page}.json`), gid) || null; };
const getKosha = k => getJSON(`nighantu/${k}/index.json`);

// ---------- labels ----------
const POS = { noun: 'നാമം', adjective: 'വിശേഷണം', 'proper-noun': 'സംജ്ഞാനാമം', indeclinable: 'അവ്യയം', verb: 'ക്രിയ', numeral: 'സംഖ്യ', pronoun: 'സർവ്വനാമം', prefix: 'ഉപസർഗ്ഗം', particle: 'നിപാതം', suffix: 'പ്രത്യയം' };
const DOMAIN = { plant: 'സസ്യം', quality: 'ഗുണം', animal: 'ജന്തു', body: 'ശരീരം', 'craft-trade': 'തൊഴിൽ · വ്യാപാരം', 'war-polity': 'യുദ്ധം · രാജനീതി', 'kinship-society': 'ബന്ധം · സമൂഹം', nature: 'പ്രകൃതി',
  'cosmos-time': 'പ്രപഞ്ചം · കാലം', 'religion-ritual': 'മതം · അനുഷ്ഠാനം', 'knowledge-language': 'വിദ്യ · ഭാഷ', action: 'പ്രവൃത്തി', 'mind-emotion': 'മനസ്സ് · വികാരം', 'dwelling-city': 'വാസം · നഗരം',
  grammar: 'വ്യാകരണം', deity: 'ദേവത', 'clothing-ornament': 'വസ്ത്രം · ആഭരണം', 'food-drink': 'ഭക്ഷണം · പാനീയം', quantity: 'അളവ്', misc: '' };
const KOSHA = { amara: 'അമരകോശം', halayudha: 'ഹലായുധകോശം', vaijayanti: 'വൈജയന്തീകോശം' };
const LINGA = { P: ['പു.', 'പുല്ലിംഗം'], S: ['സ്ത്രീ.', 'സ്ത്രീലിംഗം'], N: ['നപും.', 'നപുംസകലിംഗം'], T: ['ത്രി.', 'ത്രിലിംഗം'], V: ['വി.', 'വിശേഷ്യനിഘ്നം (വിശേഷണം)'], A: ['അവ്യ.', 'അവ്യയം'], B: ['ബഹു.', 'ബഹുവചനം'], D: ['ദ്വി.', 'ദ്വിവചനം'] };
const LWORD = { tri: 'T', avyaya: 'A', indec: 'A', ind: 'A', pum: 'P', stri: 'S', nap: 'N', napumsaka: 'N', m: 'P', f: 'S', t: 'T' };
/** Gender codes of the kosha data ("P", "PN", "M/F", "पुंनपुंसक", …) -> abbreviations in Malayalam. */
function linga(code) {
  code = String(code || '').trim(); if (!code || code === '?') return '';
  if (/[\u0D00-\u0D7F]/.test(code)) return `<span class="tag">${h(code)}</span>`;   // dictionary entries already use Malayalam
  let letters = '';
  for (let tok of code.split(/[,/\s]+/).filter(Boolean)) {
    if (/[\u0900-\u097F]/.test(tok)) tok = tok.replace(/पुंल्लिङ्ग/g, 'P').replace(/त्रिलिङ्ग|त्रि/g, 'T').replace(/नपुंसक|नपुं/g, 'N').replace(/स्त्री/g, 'S').replace(/पुं/g, 'P');
    else if (LWORD[tok.toLowerCase()]) tok = LWORD[tok.toLowerCase()];
    else tok = tok.toUpperCase().replace(/M/g, 'P').replace(/F/g, 'S');
    if (!/^[PSNTVABD]+$/.test(tok)) return `<span class="tag">${h(code)}</span>`;
    letters += tok;
  }
  const seen = [...new Set(letters)];
  return `<abbr class="tag" title="${seen.map(l => LINGA[l][1]).join(', ')}">${seen.map(l => LINGA[l][0]).join(' ')}</abbr>`;
}
const tag = (t, cls = '') => t ? `<span class="tag ${cls}">${h(t)}</span>` : '';

// ---------- building blocks ----------
const wordHref = w => `#/w/${enc(w)}`;
/** A Sanskrit word that links to its entry. */
const sw = (w, cls = '') => `<a class="sw ${cls}" lang="sa" href="${wordHref(w)}">${h(sk(w))}</a>`;
const mlw = w => `<a class="chip eq" href="#/r/${enc(mlKey(w))}" title="ഈ മലയാളപദത്തിനുള്ള സംസ്കൃതപദങ്ങൾ">${h(w)}</a>`;
const verseHref = (k, ref) => `#/n/${k}/${enc(verseAddr(ref).section)}?v=${enc(ref)}`;
const crumbs = (...parts) => `<nav class="crumbs" aria-label="സ്ഥാനം"><a href="#/">മുഖപേജ്</a>${parts.map(p => '›' + p).join('')}</nav>`;
const rowHtml = r => `<li><a class="word-row" href="${wordHref(r[0])}"><span class="sa" lang="sa">${h(sk(r[0]))}</span><span class="tr">${h(settings.script === 'ml' ? r[0] : r[1])} · <i>${h(r[2])}</i></span>
  <span class="mean">${h(r[3])}</span><span class="badges">${r[4] & F_DICT ? '<span class="badge" title="പൂർണ്ണ നിഘണ്ടുവിവരണം ഉണ്ട്">നിഘണ്ടു</span>' : ''}${r[4] & F_NIGH ? '<span class="badge" title="കോശങ്ങളിൽ ഉണ്ട്">കോശം</span>' : ''}</span></a></li>`;
const searchBtnHtml = cls => `<button class="search-trigger ${cls}" data-open-search>
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>സംസ്കൃതപദമോ മലയാളപദമോ തിരയുക…</span></button>`;
const ICON_LINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
const ICON_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg>';
function sectionName(k, id) {
  const p = String(id).split('.');
  p.forEach((x, i) => { p[i] = h(x); });
  if (k === 'amara') return `കാണ്ഡം ${p[0]} · വർഗ്ഗം ${p[1]}`;
  if (k === 'vaijayanti') return `കാണ്ഡം ${p[0]} · അധ്യായം ${p[1]}`;
  return `കാണ്ഡം ${p[0]}`;
}

// ---------- shell: sidebar, toast, progress ----------
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function buildSidebar(route) {
  const cur = (name, id) => route.name === name && (id === undefined || route.id === id) ? ' aria-current="page"' : '';
  let html = `<a class="side-link top" href="#/"${cur('home')}>മുഖപേജ്</a>
    <a class="side-link top" href="#/bookmarks"${cur('bookmarks')}>അടയാളങ്ങൾ <small>${bookmarks.length || ''}</small></a>
    <a class="side-link top" href="#/random">ഏതെങ്കിലും ഒരു വാക്ക്</a>
    <div class="side-title">പര്യായകോശങ്ങൾ</div>`;
  for (const k of STATS.api.koshas) html += `<a class="side-link top" href="#/n/${k}"${cur('n', k)}>${KOSHA[k] || k} <small>${num(STATS.nighantu[k]?.verses)}</small></a>`;
  html += `<div class="side-title">അക്ഷരക്രമത്തിൽ</div><div class="letters side">${lettersHtml(route.name === 'l' ? route.id : '')}</div>
    <div class="side-title">വിവരം</div><a class="side-link top" href="#/about"${cur('about')}>ഈ നിഘണ്ടുവിനെക്കുറിച്ച്</a>
    <a class="side-link top" href="api/v1/openapi.json" target="_blank" rel="noopener">API (JSON)</a>`;
  $('#sidebar').innerHTML = html;
}
const lettersHtml = cur => Object.keys(STATS.letters).filter(l => /[\u0904-\u0939ॐ]/.test(l)).sort()
  .map(l => `<a class="letter" lang="sa" href="#/l/${enc(l)}"${l === cur ? ' aria-current="page"' : ''} title="${num(STATS.letters[l])} വാക്കുകൾ">${h(sk(l))}</a>`).join('');
function drawer(open) { $('#sidebar').classList.toggle('open', open); $('#scrim').hidden = !open; $('#menuBtn').setAttribute('aria-expanded', open); }
$('#menuBtn').onclick = () => drawer(!$('#sidebar').classList.contains('open'));
$('#scrim').onclick = () => drawer(false);
addEventListener('scroll', () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  $('#progress').style.width = (max > 200 ? Math.min(100, scrollY / max * 100) : 0) + '%';
}, { passive: true });

// ---------- views ----------
async function viewHome() {
  const S = STATS, recent = store.get('recentWords', []);
  const cards = S.api.koshas.map(k => `<a class="card feature" href="#/n/${k}"><div><h3>${KOSHA[k]}</h3>
    <p>${num(S.nighantu[k].verses)} ശ്ലോകങ്ങൾ · ${num(S.nighantu[k].groups)} പര്യായഗണങ്ങൾ · ${num(S.nighantu[k].words)} പദങ്ങൾ</p></div><span class="btn">തുറക്കുക</span></a>`).join('');
  return { title: '', html: `<div class="page wide">
    <section class="hero"><h1>സംസ്കൃത–മലയാള നിഘണ്ടു</h1><div class="sub" lang="sa">${h(sk('निघण्टुः'))}</div>
      <p>സംസ്കൃതപദങ്ങൾക്ക് മലയാളത്തിൽ അർത്ഥം, തത്തുല്യപദങ്ങൾ, നിരുക്തി, പ്രയോഗോദാഹരണങ്ങൾ, പര്യായങ്ങൾ — അമരകോശം, ഹലായുധകോശം, വൈജയന്തി എന്നീ കോശങ്ങളും ആപ്തേ, മോണിയർ-വില്യംസ്, ശബ്ദകല്പദ്രുമം, വാചസ്പത്യം എന്നീ നിഘണ്ടുക്കളും അടിസ്ഥാനമാക്കി.</p>
      ${searchBtnHtml('hero-search')}
      <div class="eg hero-eg">${['समुद्र', 'ധർമ്മം', 'agni', 'കടൽ', 'ആന'].map(x => `<button type="button" class="chip" data-search="${h(x)}">${h(x)}</button>`).join('')}</div>
      <div class="stats"><span><b>${num(S.headwords)}</b>സംസ്കൃതപദങ്ങൾ</span><span><b>${num(S.dictionary.entries)}</b>പൂർണ്ണ നിഘണ്ടുവിവരണങ്ങൾ</span>
        <span><b>${num(S.nighantu_total.groups)}</b>പര്യായഗണങ്ങൾ</span><span><b>${num(S.nighantu_total.verses)}</b>കോശശ്ലോകങ്ങൾ</span><span><b>${num(S.malayalam.reverse_words)}</b>മലയാളപദങ്ങൾ</span></div></section>
    ${recent.length ? `<div class="recent"><span class="eyebrow">അടുത്തിടെ നോക്കിയവ</span>${recent.map(w => sw(w, 'chip')).join('')}</div>` : ''}
    <div class="section-head"><h2>അക്ഷരക്രമത്തിൽ</h2><a href="#/random">ഏതെങ്കിലും ഒരു വാക്ക് →</a></div>
    <div class="letters">${lettersHtml('')}</div>
    <div class="section-head"><h2>പര്യായകോശങ്ങൾ</h2></div><div class="grid koshas">${cards}</div>
    <div class="section-head"><h2>മലയാളത്തിൽനിന്ന് സംസ്കൃതത്തിലേക്ക്</h2></div>
    <p class="lead">മലയാളപദം തിരഞ്ഞാൽ അതേ അർത്ഥമുള്ള സംസ്കൃതപദങ്ങൾ കിട്ടും: ${['കടൽ', 'സൂര്യൻ', 'താമര', 'വെള്ളം', 'രാജാവ്'].map(mlw).join(' ')}</p>
    <p class="note">ഈ നിഘണ്ടുവിലെ മലയാളം AI-സഹായത്തോടെ തയ്യാറാക്കിയതാണ്; ഔപചാരികാവശ്യങ്ങൾക്ക് ആശ്രയിക്കും മുമ്പ് പണ്ഡിതപരിശോധന ആവശ്യമാണ്. <a href="#/about">കൂടുതൽ അറിയുക</a>.</p></div>` };
}

async function viewLetter(letter) {
  const lex = await loadLex();
  const list = lex.rows.filter(r => r[0].startsWith(letter));
  if (!list.length) return notFound();
  const keys = Object.keys(STATS.letters).filter(l => /[\u0904-\u0939ॐ]/.test(l)).sort(); const i = keys.indexOf(letter);
  const PAGE = 300; let shown = PAGE, sub = list;
  const draw = () => { $('#wordList').innerHTML = sub.slice(0, shown).map(rowHtml).join(''); $('#moreBtn').hidden = shown >= sub.length; $('#wordCount').textContent = `${num(sub.length)} വാക്കുകൾ`; };
  return { title: sk(letter), html: `<div class="page">${crumbs('<span>അക്ഷരക്രമത്തിൽ</span>', `<span lang="sa">${h(sk(letter))}</span>`)}
    <h1 lang="sa" class="sa">${h(sk(letter))}</h1>
    <div class="list-tools"><input class="filter" id="letterFilter" type="search" placeholder="ഈ പട്ടികയിൽ അരിക്കുക…" aria-label="ഈ പട്ടികയിൽ അരിക്കുക"><span class="eyebrow" id="wordCount"></span></div>
    <ul class="word-list" id="wordList"></ul><p style="text-align:center"><button class="btn" id="moreBtn" hidden>കൂടുതൽ കാണിക്കുക</button></p>
    <nav class="pager" aria-label="അക്ഷരങ്ങൾ">${i > 0 ? `<a href="#/l/${enc(keys[i - 1])}"><span class="dir">← മുൻ അക്ഷരം</span><b lang="sa">${h(sk(keys[i - 1]))}</b></a>` : '<span></span>'}${keys[i + 1] ? `<a class="next" href="#/l/${enc(keys[i + 1])}"><span class="dir">അടുത്ത അക്ഷരം →</span><b lang="sa">${h(sk(keys[i + 1]))}</b></a>` : ''}</nav></div>`,
    prev: i > 0 && `#/l/${enc(keys[i - 1])}`, next: keys[i + 1] && `#/l/${enc(keys[i + 1])}`,
    after() {
      draw();
      $('#moreBtn').onclick = () => { shown += PAGE; draw(); };
      $('#letterFilter').oninput = e => {
        const q = e.target.value.trim(); shown = PAGE;
        if (!q) sub = list; else { const set = new Set(lex.search(q, { limit: 0 }).map(x => x.i)); sub = list.filter(r => set.has(lex.exact.get(r[0]))); }
        draw();
      };
    } };
}

function senseHtml(s, i) {
  const cites = (s.citations || []).map(c => `<figure class="quote"><div class="sa" lang="sa">${h(sk(c.sa))}</div>${c.ml ? `<div class="ml">${h(c.ml)}</div>` : ''}${c.ref ? `<figcaption class="why">— ${h(c.ref)}</figcaption>` : ''}</figure>`).join('');
  return `<li class="sense"><div class="sense-n" aria-hidden="true">${i + 1}</div><div class="sense-b">
    ${s.equivalents_ml?.length ? `<div class="eqs">${s.equivalents_ml.map(mlw).join('')}${tag(DOMAIN[s.domain], 'dom')}</div>` : tag(DOMAIN[s.domain], 'dom')}
    <div class="prose"><p>${h(s.meaning_ml)}</p></div>
    ${s.descriptions_ml?.length ? `<ul class="descs">${s.descriptions_ml.map(d => `<li>${h(d)}</li>`).join('')}</ul>` : ''}
    ${cites ? `<div class="cites">${cites}</div>` : ''}</div></li>`;
}
function dictHtml(d, i, n) {
  return `<article class="dict">${n > 1 ? `<h3 class="homonym"><sup>${i + 1}</sup> <span lang="sa">${h(sk(d.forms?.[1] || d.forms?.[0] || ''))}</span></h3>` : ''}
    <div class="meta">${tag(POS[d.pos] || d.pos)}${linga(d.linga)}${d.forms?.length > 1 ? `<span class="forms">രൂപങ്ങൾ: ${d.forms.map(f => `<span lang="sa">${h(sk(f))}</span>`).join(', ')}</span>` : ''}</div>
    ${d.etymology_ml ? `<p class="etym"><b>നിരുക്തി:</b> ${h(d.etymology_ml)}</p>` : ''}
    <ol class="senses">${d.senses.map(senseHtml).join('')}</ol>
    ${d.phrases?.length ? `<h3 class="sub-h">സമസ്തപദങ്ങളും പ്രയോഗങ്ങളും <small>${d.phrases.length}</small></h3><dl class="phrases">${d.phrases.map(p => `<div><dt>${sw(p.sa)}</dt><dd>${h(p.meaning_ml)}</dd></div>`).join('')}</dl>` : ''}
    ${d.note_ml ? `<div class="insight"><b>കുറിപ്പ്:</b> ${h(d.note_ml)}</div>` : ''}</article>`;
}
function nighSenseHtml(s, hw) {
  return `<li class="nsense"><div class="nsense-h"><a class="kref" href="${verseHref(s.kosha, s.ref)}">${KOSHA[s.kosha] || h(s.kosha)} ${h(s.ref)}</a>${linga(s.linga)}${tag(POS[s.pos])}${tag(DOMAIN[s.domain], 'dom')}
      ${s.gid ? `<a class="glink" href="#/g/${enc(s.gid)}">പര്യായഗണം →</a>` : ''}</div>
    ${s.meaning_ml ? `<div class="prose"><p>${h(s.meaning_ml)}</p></div>` : s.artha ? `<div class="prose"><p lang="sa">${h(sk(s.artha))}</p></div>` : ''}
    ${s.descriptions_ml?.length ? `<ul class="descs">${s.descriptions_ml.map(d => `<li>${h(d)}</li>`).join('')}</ul>` : ''}
    ${s.gloss_ml ? `<p class="gloss"><span lang="sa">${h(sk(hw))}</span> — ${h(s.gloss_ml)}</p>` : ''}
    ${s.equivalents_ml?.length ? `<div class="eqs">${s.equivalents_ml.map(mlw).join('')}</div>` : ''}
    ${s.synonyms?.length ? `<div class="syns"><span class="eyebrow">പര്യായങ്ങൾ</span> ${s.synonyms.map(x => sw(x, 'chip')).join('')}</div>` : ''}</li>`;
}
const SRC_LABEL = { apte: 'ആപ്തേ — Practical Sanskrit–English Dictionary (1890)', mw: 'മോണിയർ-വില്യംസ് — Sanskrit–English Dictionary (1899)', skd: 'ശബ്ദകല്പദ്രുമം', vcp: 'വാചസ്പത്യം' };
const MLD = [['stv', 'ശബ്ദതാരാവലി'], ['datuk', 'ദതുക് മലയാളനിഘണ്ടു'], ['gundert', 'ഗുണ്ടർട്ട് (1872)']];

async function viewEntry(hw) {
  hw = hw.normalize('NFC').trim();
  const e = await getEntry(hw);
  if (!e) return viewMissing(hw);
  store.set('recentWords', [hw, ...store.get('recentWords', []).filter(x => x !== hw)].slice(0, 8));
  const marked = bookmarks.includes(hw), L = [...hw][0];
  const M = e.malayalam, hasM = M && MLD.some(([k]) => M[k]?.length), srcIds = e.dictionary.filter(d => d.sources?.length);
  const secs = [];
  if (e.dictionary.length) secs.push(['dict', 'നിഘണ്ടു', e.dictionary.map((d, i) => dictHtml(d, i, e.dictionary.length)).join('')]);
  if (e.nighantu.length) secs.push(['nigh', 'കോശങ്ങളിൽ', `<ul class="nsenses">${e.nighantu.map(s => nighSenseHtml(s, hw)).join('')}</ul>`]);
  if (hasM) secs.push(['mal', 'മലയാളനിഘണ്ടുക്കളിൽ', `<p class="lead">മലയാളത്തിൽ ഈ പദം${M.form ? ` <b>${h(M.form)}</b> എന്ന രൂപത്തിൽ` : ''} — മലയാളനിഘണ്ടുക്കൾ നൽകുന്ന അർത്ഥങ്ങൾ:</p>` +
    MLD.filter(([k]) => M[k]?.length).map(([k, label]) => `<div class="mld"><h3 class="sub-h">${label}</h3><ul>${M[k].map(x => `<li${k === 'gundert' ? ' lang="en"' : ''}>${h(x)}</li>`).join('')}</ul></div>`).join('')]);
  if (srcIds.length) secs.push(['src', 'മൂലനിഘണ്ടുപാഠങ്ങൾ', `<p class="lead">മലയാളവിവരണത്തിന് ആധാരമായ നിഘണ്ടുക്കളിലെ മൂലപാഠം.</p>` +
    srcIds.map(d => d.sources.map(k => `<details class="source" data-src="${h(d.id)}|${h(k)}"${settings.openSrc ? ' open' : ''}><summary>${SRC_LABEL[k] || h(k)}${srcIds.length > 1 ? ` <small>(${h(d.id)})</small>` : ''}</summary><div class="src-text" lang="${k === 'skd' || k === 'vcp' ? 'sa' : 'en'}"><span class="loading">ലോഡ് ചെയ്യുന്നു…</span></div></details>`).join('')).join('')]);
  const first = e.dictionary[0];
  return { title: `${hw} · ${toMl(hw)}`, html: `<article class="page">
    ${crumbs(`<a href="#/l/${enc(L)}" lang="sa">${h(sk(L))}</a>`, `<span lang="sa">${h(sk(hw))}</span>`)}
    <header class="entry-head"><div class="row"><span class="entry-kind">${first ? (POS[first.pos] || '') : 'കോശപദം'}</span><span>
        <button class="icon-btn" id="copyBtn" aria-label="ലിങ്ക് പകർത്തുക" title="ലിങ്ക് പകർത്തുക">${ICON_LINK}</button>
        <button class="icon-btn" id="markBtn" aria-pressed="${marked}" aria-label="അടയാളപ്പെടുത്തുക" title="അടയാളപ്പെടുത്തുക">${ICON_MARK}</button></span></div>
      <h1 class="entry-word" lang="sa">${h(sk(hw))}</h1>
      <div class="entry-tr"><span lang="${settings.script === 'ml' ? 'sa' : 'ml'}">${h(settings.script === 'ml' ? hw : e.ml)}</span> · <i lang="sa-Latn">${h(e.iast)}</i>${M?.form && M.form !== e.ml ? ` · മലയാളത്തിൽ <b>${h(M.form)}</b>` : ''}</div>
      ${e.variants?.length ? `<div class="variants">രൂപഭേദം: ${e.variants.map(v => sw(v)).join(', ')}</div>` : ''}</header>
    ${secs.length > 1 ? `<nav class="tabs" id="tabs" aria-label="വിഭാഗങ്ങൾ">${secs.map(s => `<a class="chip" href="#sec-${s[0]}" data-sec="${s[0]}">${s[1]}</a>`).join('')}</nav>` : ''}
    ${secs.map(s => `<section class="sec" id="sec-${s[0]}" aria-labelledby="h-${s[0]}"><h2 id="h-${s[0]}">${s[1]}</h2>${s[2]}</section>`).join('')}
    <p class="note">AI-സഹായത്തോടെ തയ്യാറാക്കിയ വിവരണം${first?.review === 'reviewed' || e.nighantu.some(s => s.review === 'reviewed') ? '; ഒരു സ്വതന്ത്ര പുനഃപരിശോധന കഴിഞ്ഞത്' : ''}. പണ്ഡിതപരിശോധന ബാക്കിയുണ്ട്. <a href="#/about">കൂടുതൽ</a></p></article>`,
    after() {
      $('#copyBtn').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('ലിങ്ക് പകർത്തി'); } catch { toast(location.href); } };
      $('#markBtn').onclick = ev => {
        const on = !bookmarks.includes(hw); bookmarks = on ? [hw, ...bookmarks] : bookmarks.filter(x => x !== hw);
        store.set('bookmarks', bookmarks); ev.currentTarget.setAttribute('aria-pressed', on); toast(on ? 'അടയാളപ്പെടുത്തി' : 'അടയാളം നീക്കി');
      };
      const tabs = $('#tabs');
      if (tabs) {
        tabs.onclick = ev => { const c = ev.target.closest('[data-sec]'); if (!c) return; ev.preventDefault(); $('#sec-' + c.dataset.sec)?.scrollIntoView(); };
        const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) document.querySelectorAll('#tabs .chip').forEach(c => c.setAttribute('aria-current', 'sec-' + c.dataset.sec === en.target.id)); }), { rootMargin: '-25% 0px -65% 0px' });
        document.querySelectorAll('.sec').forEach(s => io.observe(s));
      }
      const fill = async det => {
        if (det.dataset.done) return; det.dataset.done = 1;
        const [id, k] = det.dataset.src.split('|'); const box = det.querySelector('.src-text');
        try { const S = await getSources(hw); box.innerHTML = String(S[id]?.[k] || '').split('‖').map(p => `<p>${h(p.trim())}</p>`).join('') || '—'; }
        catch { det.dataset.done = ''; box.textContent = 'ലോഡ് ചെയ്യാനായില്ല.'; }
      };
      document.querySelectorAll('details[data-src]').forEach(det => { det.addEventListener('toggle', () => det.open && fill(det)); if (det.open) fill(det); });
    } };
}

/** No entry under this exact spelling: try other scripts/spellings, then compounds listed under another headword. */
async function viewMissing(q) {
  const lex = await loadLex(); const hits = lex.resolve(q);
  if (hits.length === 1) { location.replace(wordHref(lex.rows[hits[0]][0])); return { title: q, html: '<div class="loading">…</div>' }; }
  const key = stemKey(toDeva(q)); const phrases = scriptOf(q) !== 'latin' ? await getPhrases(key).catch(() => []) : [];
  const near = hits.length ? hits.map(i => lex.rows[i]) : lex.search(q, { limit: 12, gloss: false }).map(x => lex.rows[x.i]);
  return { title: q, html: `<div class="page">${crumbs(`<span>${h(q)}</span>`)}
    <h1 class="entry-word" lang="sa">${h(sk(q))}</h1>
    ${phrases.length ? `<section class="sec"><h2>മറ്റൊരു പദത്തിനു കീഴിൽ</h2><dl class="phrases">${phrases.map(p => `<div><dt><span lang="sa">${h(sk(p.sa))}</span> <small>← ${sw(p.headword)}</small></dt><dd>${h(p.meaning_ml)}</dd></div>`).join('')}</dl></section>`
      : `<p class="lead">ഈ പദത്തിന് പ്രത്യേക വിവരണം ഇപ്പോൾ നിഘണ്ടുവിലില്ല.</p>`}
    ${near.length ? `<section class="sec"><h2>${hits.length ? 'ഈ പദമാണോ ഉദ്ദേശിച്ചത്?' : 'സമാനമായ പദങ്ങൾ'}</h2><ul class="word-list">${near.map(rowHtml).join('')}</ul></section>` : ''}
    <p style="margin-top:24px"><button class="btn primary" data-search="${h(q)}">തിരയുക</button></p></div>` };
}

const groupCard = (g, k) => `<div class="gcard"><div class="gcard-h"><a class="artha" lang="sa" href="#/g/${enc(g.gid)}">${h(sk(g.artha))}</a>${tag(POS[g.pos])}${tag(DOMAIN[g.domain], 'dom')}</div>
  <div class="gmean">${h(g.meaning_ml)}</div>
  ${g.equivalents_ml?.length || g.descriptions_ml?.length ? `<div class="geq">${[...(g.equivalents_ml || []).map(w => `<a href="#/r/${enc(mlKey(w))}">${h(w)}</a>`), ...(g.descriptions_ml || []).map(h)].join(', ')}</div>` : ''}
  <div class="gwords">${(g.words || []).map(w => `<span class="gw">${sw(w.sa)}${linga(w.linga)}</span>`).join('')}</div></div>`;

async function viewKosha(k, section, query) {
  if (!own(KOSHA, k)) return notFound();
  const K = await getKosha(k);
  if (!section) return { title: KOSHA[k], html: `<div class="page">${crumbs(`<span>${KOSHA[k]}</span>`)}
    <p class="eyebrow">${h(K.author_ml)} · പര്യായകോശം</p><h1>${KOSHA[k]} <small lang="sa" class="sa h-sa">${h(sk(K.title_sa))}</small></h1>
    <p class="lead">${num(K.verses)} ശ്ലോകങ്ങൾ · ${num(K.groups)} പര്യായഗണങ്ങൾ · ${num(K.words)} പദങ്ങൾ. ഓരോ ശ്ലോകത്തിനും മലയാളാർത്ഥവും അതിലെ പര്യായഗണങ്ങളും.</p>
    <ul class="word-list sections">${K.sections.map(s => `<li><a class="word-row sec-row" href="#/n/${k}/${enc(s.id)}"><span class="num">${h(s.id)}</span><span class="sa">${sectionName(k, s.id)}</span>
      <span class="mean" lang="sa">${s.topics.map(t => h(sk(t))).join(' · ')}…</span><span class="badges"><span class="badge">${s.verses} ശ്ലോകം</span></span></a></li>`).join('')}</ul></div>` };
  const si = K.sections.findIndex(s => s.id === section); if (si < 0) return notFound();
  const S = K.sections[si]; const v = query.get('v');
  let page = v ? verseAddr(v).page : +(query.get('p') ?? S.pages[0]);
  if (!S.pages.includes(page)) page = S.pages[0];
  const P = await getJSON(`nighantu/${k}/verses/${section}/${page}.json`);
  const pi = S.pages.indexOf(page);
  const link = (s, p) => `#/n/${k}/${enc(s.id)}${p !== undefined && p !== s.pages[0] ? `?p=${p}` : ''}`;
  const pv = pi > 0 ? link(S, S.pages[pi - 1]) : si > 0 ? link(K.sections[si - 1], K.sections[si - 1].pages.at(-1)) : null;
  const nx = pi < S.pages.length - 1 ? link(S, S.pages[pi + 1]) : K.sections[si + 1] ? link(K.sections[si + 1]) : null;
  return { title: `${KOSHA[k]} ${section}`, html: `<article class="page">${crumbs(`<a href="#/n/${k}">${KOSHA[k]}</a>`, `<span>${h(section)}</span>`)}
    <p class="eyebrow">${KOSHA[k]} · ${S.verses} ശ്ലോകങ്ങൾ (${h(S.first)} – ${h(S.last)})</p><h1>${sectionName(k, section)}</h1>
    ${S.pages.length > 1 ? `<nav class="tabs pages" aria-label="താളുകൾ">${S.pages.map(p => `<a class="chip" href="${link(S, p)}"${p === page ? ' aria-current="true"' : ''}>${p * K.verse_page + 1}–${(p + 1) * K.verse_page}</a>`).join('')}</nav>` : ''}
    ${P.verses.map(x => `<section class="verse" id="v-${h(x.num)}"><h2><a href="${verseHref(k, x.num)}">${h(x.num)}</a></h2>
      <div class="verse-sa" lang="sa">${h(sk(x.text)).replace(/ । /g, ' ।<br>')}</div><div class="prose"><p>${h(x.ml)}</p></div>
      ${x.groups.length ? `<div class="gcards">${x.groups.map(g => groupCard(g, k)).join('')}</div>` : ''}</section>`).join('')}
    <nav class="pager" aria-label="താളുകൾ">${pv ? `<a href="${pv}" rel="prev"><span class="dir">← മുൻപുള്ളവ</span></a>` : '<span></span>'}${nx ? `<a class="next" href="${nx}" rel="next"><span class="dir">തുടർന്നുള്ളവ →</span></a>` : ''}</nav></article>`,
    prev: pv, next: nx,
    after() { if (v) requestAnimationFrame(() => { const el = document.getElementById('v-' + v); if (el) { el.scrollIntoView(); el.classList.add('hit'); } }); } };
}

async function viewGroup(gid) {
  const a = groupAddr(gid); if (!own(KOSHA, a.kosha) || !a.n || a.n > STATS.nighantu[a.kosha].groups) return notFound();
  const g = await getGroup(gid); if (!g) return notFound();
  const K = STATS.nighantu[a.kosha]; const pv = a.n > 1 ? `#/g/${enc(a.kosha + ':' + (a.n - 1))}` : null, nx = a.n < K.groups ? `#/g/${enc(a.kosha + ':' + (a.n + 1))}` : null;
  return { title: `${g.artha} — ${KOSHA[a.kosha]}`, html: `<article class="page">${crumbs(`<a href="#/n/${a.kosha}">${KOSHA[a.kosha]}</a>`, g.verses[0] ? `<a href="${verseHref(a.kosha, g.verses[0])}">${h(g.verses[0])}</a>` : '', '<span>പര്യായഗണം</span>')}
    <header class="entry-head"><div class="row"><span class="entry-kind">പര്യായഗണം · ${KOSHA[a.kosha]} ${g.verses.map(h).join(', ')}</span><span><button class="icon-btn" id="copyBtn" aria-label="ലിങ്ക് പകർത്തുക" title="ലിങ്ക് പകർത്തുക">${ICON_LINK}</button></span></div>
      <h1 class="entry-word" lang="sa">${h(sk(g.artha))}</h1>
      <div class="sutra-meaning">${h(g.meaning_ml)}</div>
      <div class="meta">${tag(POS[g.pos])}${tag(DOMAIN[g.domain], 'dom')}${g.attestation === 'dictionary-checked' ? tag('മലയാളനിഘണ്ടുക്കളുമായി ഒത്തുനോക്കിയത്', 'ok') : ''}</div>
      ${g.equivalents_ml?.length ? `<div class="eqs">${g.equivalents_ml.map(mlw).join('')}</div>` : ''}
      ${g.descriptions_ml?.length ? `<ul class="descs">${g.descriptions_ml.map(d => `<li>${h(d)}</li>`).join('')}</ul>` : ''}</header>
    <section class="sec"><h2>പര്യായപദങ്ങൾ <small>${g.words.length}</small></h2>
      <dl class="phrases words">${g.words.map(w => `<div><dt>${sw(w.sa)} ${linga(w.linga)}</dt><dd>${h(w.gloss_ml)}</dd></div>`).join('')}</dl></section>
    ${g.note_ml ? `<div class="insight"><b>കുറിപ്പ്:</b> ${h(g.note_ml)}</div>` : ''}
    <section class="sec"><h2>ശ്ലോകം</h2>${(g.verse_texts || []).map(x => `<div class="verse"><h2><a href="${verseHref(a.kosha, x.num)}">${h(x.num)}</a></h2><div class="verse-sa" lang="sa">${h(sk(x.text)).replace(/ । /g, ' ।<br>')}</div><div class="prose"><p>${h(x.ml)}</p></div></div>`).join('')}</section>
    <nav class="pager" aria-label="പര്യായഗണങ്ങൾ">${pv ? `<a href="${pv}" rel="prev"><span class="dir">← മുൻ ഗണം</span></a>` : '<span></span>'}${nx ? `<a class="next" href="${nx}" rel="next"><span class="dir">അടുത്ത ഗണം →</span></a>` : ''}</nav></article>`,
    prev: pv, next: nx,
    after() { $('#copyBtn').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('ലിങ്ക് പകർത്തി'); } catch { toast(location.href); } }; } };
}

async function viewReverse(word) {
  word = mlKey(word);
  const [list, lex, keys] = await Promise.all([getReverse(word), loadLex(), getReverseKeys(word)]);
  const rows = list.map(hw => lex.get(hw)).filter(Boolean);
  const more = keys.filter(k => k !== word && k.startsWith(word)).slice(0, 40);
  const also = lex.resolve(word).map(i => lex.rows[i]).filter(r => !list.includes(r[0]));
  return { title: `${word} — മലയാളം → സംസ്കൃതം`, html: `<div class="page">${crumbs('<span>മലയാളം → സംസ്കൃതം</span>', `<span>${h(word)}</span>`)}
    <p class="eyebrow">മലയാളം → സംസ്കൃതം</p><h1>${h(word)}</h1>
    ${rows.length ? `<p class="lead">“${h(word)}” എന്ന അർത്ഥം വരുന്ന ${num(rows.length)} സംസ്കൃതപദങ്ങൾ:</p><ul class="word-list">${rows.map(rowHtml).join('')}</ul>`
      : `<p class="lead">“${h(word)}” എന്ന മലയാളപദം തത്തുല്യമായി നൽകിയ സംസ്കൃതപദങ്ങളൊന്നും കണ്ടില്ല.</p>`}
    ${also.length ? `<section class="sec"><h2>ഇതേ രൂപത്തിലുള്ള സംസ്കൃതപദം</h2><ul class="word-list">${also.map(rowHtml).join('')}</ul></section>` : ''}
    ${more.length ? `<section class="sec"><h2>“${h(word)}” എന്നു തുടങ്ങുന്ന മറ്റു മലയാളപദങ്ങൾ</h2><div class="eqs">${more.map(mlw).join('')}</div></section>` : ''}
    ${!rows.length ? `<p style="margin-top:24px"><button class="btn primary" data-search="${h(word)}">തിരയുക</button></p>` : ''}</div>` };
}

/** Every hit of a search, as a page that can be linked to (the dialog shows only the best ones). */
async function viewSearch(q) {
  const lex = await loadLex(); q = q.normalize('NFC').trim(); const w = mlKey(q);
  const [rev, keys] = scriptOf(q) === 'ml' ? await Promise.all([getReverse(w), getReverseKeys(w)]) : [[], []];
  const phrases = scriptOf(q) === 'latin' ? [] : await getPhrases(stemKey(toDeva(q)));
  const hits = lex.search(q, { limit: 0 }), all = [...hits.filter(x => x.tier === 0).map(x => lex.rows[x.i]), ...rev.map(x => lex.get(x)).filter(Boolean), ...hits.filter(x => x.tier > 0).map(x => lex.rows[x.i])];
  const rows = [...new Set(all)], more = keys.filter(k => k !== w && k.startsWith(w)).slice(0, 40); let shown = 200;
  const draw = () => { $('#wordList').innerHTML = rows.slice(0, shown).map(rowHtml).join(''); $('#moreBtn').hidden = shown >= rows.length; };
  return { title: `“${q}” — തിരയൽ`, html: `<div class="page">${crumbs('<span>തിരയൽ</span>', `<span>${h(q)}</span>`)}<h1>“${h(q)}”</h1>
    <p class="lead">${rows.length ? `${num(rows.length)} സംസ്കൃതപദങ്ങൾ` : phrases.length ? '' : 'ഫലമില്ല. മറ്റൊരു രൂപമോ ലിപിയോ പരീക്ഷിക്കുക.'}</p>
    ${phrases.length ? `<dl class="phrases">${phrases.map(p => `<div><dt><span lang="sa">${h(sk(p.sa))}</span> <small>← ${sw(p.headword)}</small></dt><dd>${h(p.meaning_ml)}</dd></div>`).join('')}</dl>` : ''}
    <ul class="word-list" id="wordList"${rows.length ? '' : ' hidden'}></ul><p style="text-align:center"><button class="btn" id="moreBtn" hidden>കൂടുതൽ കാണിക്കുക</button></p>
    ${more.length ? `<section class="sec"><h2>മലയാളപദങ്ങൾ</h2><div class="eqs">${more.map(mlw).join('')}</div></section>` : ''}</div>`,
    after() { draw(); $('#moreBtn').onclick = () => { shown += 200; draw(); }; } };
}

async function viewBookmarks() {
  const lex = await loadLex();
  const rows = bookmarks.map(w => lex.get(w)).filter(Boolean).map(rowHtml).join('');
  return { title: 'അടയാളങ്ങൾ', html: `<div class="page"><h1>അടയാളങ്ങൾ</h1>
    ${rows ? `<ul class="word-list" style="margin-top:18px">${rows}</ul>` : `<div class="empty">ഇതുവരെ അടയാളങ്ങളില്ല. ഒരു വാക്ക് തുറന്ന് മുകളിലെ അടയാളചിഹ്നം അമർത്തുക.</div>`}
    <p class="note">അടയാളങ്ങൾ ഈ ബ്രൗസറിൽ മാത്രമാണ് സൂക്ഷിക്കുന്നത്.</p></div>` };
}
async function viewRandom() {
  const lex = await loadLex(); const pool = lex.rows.filter(r => r[4] & F_DICT); const list = pool.length ? pool : lex.rows;
  location.replace(wordHref(list[Math.floor(Math.random() * list.length)][0]));
  return { title: '', html: '<div class="loading">…</div>' };
}
async function viewAbout() {
  const S = STATS, D = S.dictionary, M = S.malayalam;
  return { title: 'ഈ നിഘണ്ടുവിനെക്കുറിച്ച്', html: `<div class="page"><h1>ഈ നിഘണ്ടുവിനെക്കുറിച്ച്</h1><div class="prose" style="margin-top:18px">
    <p>സംസ്കൃതപദങ്ങൾക്ക് മലയാളത്തിൽ അർത്ഥവും പര്യായങ്ങളും നൽകുന്ന നിഘണ്ടുവും പര്യായകോശവുമാണിത്. പരമ്പരാഗതകോശങ്ങളാണ് അടിത്തറ; അവയോട് ആധുനികനിഘണ്ടുക്കളിലെ വിവരങ്ങൾ ചേർത്തിരിക്കുന്നു.</p>
    <h3>ഉള്ളടക്കം</h3><ul>
      <li><b>${num(S.headwords)}</b> സംസ്കൃതപദങ്ങൾ; അവയിൽ <b>${num(D.entries)}</b> എണ്ണത്തിന് പൂർണ്ണ നിഘണ്ടുവിവരണം — ${num(D.senses)} അർത്ഥങ്ങൾ, മലയാളവിവർത്തനത്തോടുകൂടിയ ${num(D.citations)} ഉദ്ധരണികൾ, ${num(D.phrases)} സമസ്തപദങ്ങളും പ്രയോഗങ്ങളും.</li>
      <li>മൂന്നു കോശങ്ങൾ: ${S.api.koshas.map(k => `<a href="#/n/${k}">${KOSHA[k]}</a> (${num(S.nighantu[k].verses)} ശ്ലോകം, ${num(S.nighantu[k].groups)} ഗണം)`).join(', ')} — ആകെ ${num(S.nighantu_total.verses)} ശ്ലോകങ്ങൾ, ${num(S.nighantu_total.groups)} പര്യായഗണങ്ങൾ.</li>
      <li>മലയാളത്തിൽനിന്ന് സംസ്കൃതത്തിലേക്ക്: <b>${num(M.reverse_words)}</b> മലയാളപദങ്ങൾ.</li>
      <li>${num(M.headwords_with_malayalam_definitions)} പദങ്ങൾക്ക് മലയാളനിഘണ്ടുക്കൾ (ശബ്ദതാരാവലി, ദതുക്, ഗുണ്ടർട്ട്) നൽകുന്ന നിർവചനങ്ങളും.</li></ul>
    <h3>സ്രോതസ്സുകൾ</h3><ul>
      <li><b>കോശങ്ങൾ:</b> അമരസിംഹന്റെ അമരകോശം (നാമലിംഗാനുശാസനം), ഹലായുധന്റെ അഭിധാനരത്നമാല, യാദവപ്രകാശന്റെ വൈജയന്തി.</li>
      <li><b>നിഘണ്ടുക്കൾ:</b> വി. എസ്. ആപ്തേ — Practical Sanskrit–English Dictionary (1890); മോണിയർ-വില്യംസ് (1899); ശബ്ദകല്പദ്രുമം; വാചസ്പത്യം. ഓരോ വിവരണത്തിനും താഴെ മൂലപാഠം തുറന്നു നോക്കാം.</li>
      <li><b>മലയാളനിഘണ്ടുക്കൾ:</b> ശ്രീകണ്ഠേശ്വരത്തിന്റെ ശബ്ദതാരാവലി (സായാഹ്ന ഫൗണ്ടേഷൻ, CC BY-SA 4.0), ദതുക് കോർപ്പസ്, ഓളം, ഗുണ്ടർട്ടിന്റെ മലയാളം–ഇംഗ്ലീഷ് നിഘണ്ടു (1872), ഇ. കെ. കുറുപ്പിന്റെ പര്യായകോശം.</li>
      <li>സംസ്കൃതമൂലപാഠങ്ങൾ <a href="https://ashtadhyayi.com" rel="noopener">ashtadhyayi.com</a>-ന്റെ തുറന്ന ഡാറ്റാസെറ്റിൽനിന്ന് (<a href="https://github.com/ashtadhyayi-com/data" rel="noopener">github.com/ashtadhyayi-com/data</a>); നിഘണ്ടുക്കൾ കൊളോൺ ഡിജിറ്റൽ സംസ്കൃത ലെക്സിക്കണിന്റെ പകർപ്പാണ്.</li></ul>
    <h3>ശ്രദ്ധിക്കുക — AI-സഹായത്തോടെയുള്ള വിവർത്തനം</h3>
    <p>ഇതിലെ മലയാളവിവരണങ്ങൾ മൂലനിഘണ്ടുക്കളെ ആധാരമാക്കി നിർമ്മിതബുദ്ധിയുടെ (AI) സഹായത്തോടെ തയ്യാറാക്കിയവയാണ്. ഓരോ ഭാഗവും രണ്ടാമതൊരു സ്വതന്ത്ര പരിശോധനയ്ക്കു വിധേയമാക്കിയിട്ടുണ്ട്${D.review_fixes || S.nighantu_total.review_fixes ? ` (കോശങ്ങളിൽ ${num(S.nighantu_total.review_fixes)}, നിഘണ്ടുവിൽ ${num(D.review_fixes)} തിരുത്തുകൾ)` : ''}${M.equivalents_checked ? `; നിർദ്ദേശിച്ച മലയാളതത്തുല്യപദങ്ങൾ മലയാളനിഘണ്ടുക്കളുമായി ഒത്തുനോക്കിയിട്ടുണ്ട്` : ''}. എങ്കിലും യോഗ്യനായ ഒരു പണ്ഡിതന്റെ പരിശോധന ഇതുവരെ നടന്നിട്ടില്ല; തെറ്റുകൾ ഉണ്ടാകാം. ഗൗരവമുള്ള ആവശ്യങ്ങൾക്ക് മൂലപാഠവുമായി ഒത്തുനോക്കുക.</p>
    <h3>തിരയൽ</h3><ul><li>സംസ്കൃതപദം ദേവനാഗരിയിലോ (<span lang="sa">समुद्र</span>) മലയാളലിപിയിലോ (സമുദ്രം) ഇംഗ്ലീഷ് അക്ഷരങ്ങളിലോ (samudra, samudraḥ) എഴുതാം.</li>
      <li>മലയാളപദം (കടൽ) എഴുതിയാൽ അതേ അർത്ഥമുള്ള സംസ്കൃതപദങ്ങൾ കിട്ടും.</li>
      <li><kbd>/</kbd> അല്ലെങ്കിൽ <kbd>Ctrl</kbd>+<kbd>K</kbd> — തിരയുക; <kbd>b</kbd> — അടയാളപ്പെടുത്തുക; <kbd>←</kbd> <kbd>→</kbd> — മുൻ/അടുത്ത താൾ.</li></ul>
    <h3>ഡാറ്റയും API-യും</h3><p>ഈ സൈറ്റ് ഉപയോഗിക്കുന്ന അതേ JSON ഫയലുകൾ ആർക്കും നേരിട്ട് ഉപയോഗിക്കാം: <a href="api/v1/stats.json">api/v1/stats.json</a>, <a href="api/v1/index.json">api/v1/index.json</a>, <a href="api/v1/openapi.json">api/v1/openapi.json</a> (വിശദാംശങ്ങൾ ശേഖരത്തിലെ <code>docs/API.md</code>-ൽ).</p>
    <p class="hint">പതിപ്പ് ${h(S.build)} · ${h((S.generated || '').slice(0, 10))}</p></div></div>` };
}
const notFound = () => ({ title: 'കണ്ടെത്തിയില്ല', html: `<div class="page"><div class="empty"><h1>ഈ പേജ് കണ്ടെത്തിയില്ല</h1><p><a href="#/">മുഖപേജിലേക്ക്</a></p></div></div>` });

// ---------- router ----------
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, ''); const [pathPart, qs = ''] = raw.split('?');
  const seg = pathPart.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  return { name: seg[0] || 'home', id: seg[1] || '', sub: seg[2] || '', query: new URLSearchParams(qs) };
}
let current = {}; let navToken = 0;
async function render() {
  const route = parseRoute(); const token = ++navToken;
  drawer(false);
  try {
    await loadStats();
    const r = route, v = r.name === 'home' ? await viewHome() : r.name === 'w' && r.id ? await viewEntry(r.id) : r.name === 'l' && r.id ? await viewLetter(r.id)
      : r.name === 'n' && r.id ? await viewKosha(r.id, r.sub, r.query) : r.name === 'g' && r.id ? await viewGroup(r.id) : r.name === 'r' && r.id ? await viewReverse(r.id)
      : r.name === 's' && r.id ? await viewSearch(r.id) : r.name === 'bookmarks' ? await viewBookmarks() : r.name === 'random' ? await viewRandom() : r.name === 'about' ? await viewAbout() : notFound();
    if (token !== navToken) return;
    current = v; main.innerHTML = v.html;
    document.title = (v.title ? v.title + ' — ' : '') + 'സംസ്കൃത–മലയാള നിഘണ്ടു';
    buildSidebar(route); scrollTo(0, 0); v.after?.();
    main.focus({ preventScroll: true });
  } catch (e) {
    if (token !== navToken) return;
    main.innerHTML = `<div class="page"><div class="empty"><h1>ലോഡ് ചെയ്യാനായില്ല</h1><p>${navigator.onLine ? 'വീണ്ടും ശ്രമിക്കുക.' : 'ഇന്റർനെറ്റ് ബന്ധമില്ല; മുമ്പ് തുറന്ന പേജുകൾ ഓഫ്‌ലൈനിലും ലഭിക്കും.'}</p><button class="btn" onclick="location.reload()">വീണ്ടും ശ്രമിക്കുക</button></div></div>`;
    console.error(e);
  }
}
addEventListener('hashchange', () => { dlg.close(); sdlg.close(); render(); });   // e.g. the phone's back button while a dialog is open

// ---------- search ----------
const dlg = $('#searchDlg'), qEl = $('#q'), resEl = $('#results');
let sel = -1, searchToken = 0, searched = null;
const resItem = (href, sa, tr, text, label = '') => `<a class="res" role="option" href="${href}"><div class="t"><span class="sa" lang="sa">${sa}</span><span class="tr">${tr}</span>${label ? `<span class="lab">${label}</span>` : ''}</div>${text ? `<div class="x">${text}</div>` : ''}</a>`;
const rowRes = (r, label) => resItem(wordHref(r[0]), h(sk(r[0])), `${h(settings.script === 'ml' ? r[0] : r[1])} · <i>${h(r[2])}</i>`, h(r[3]), label);

async function runSearch() {
  const q = qEl.value.normalize('NFC').trim(); const token = ++searchToken; sel = -1; searched = q;
  if (!q) {
    const recent = store.get('recent', []);
    resEl.innerHTML = `<div class="empty">സംസ്കൃതപദം ദേവനാഗരിയിലോ മലയാളലിപിയിലോ ഇംഗ്ലീഷ് അക്ഷരങ്ങളിലോ എഴുതുക; അല്ലെങ്കിൽ ഒരു മലയാളപദം എഴുതി അതിനുള്ള സംസ്കൃതപദങ്ങൾ കണ്ടെത്തുക.
      <div class="eg">${[...recent, 'समुद्र', 'സമുദ്രം', 'samudra', 'കടൽ', 'dharma', 'ആന'].filter((x, i, a) => a.indexOf(x) === i).slice(0, 9).map(x => `<button type="button" class="chip" data-eg="${h(x)}">${h(x)}</button>`).join('')}</div></div>`;
    return;
  }
  if (!LEX) { resEl.innerHTML = `<div class="empty" role="status">പദസൂചിക ലോഡ് ചെയ്യുന്നു…</div>`; try { await loadLex(); } catch { resEl.innerHTML = `<div class="empty">പദസൂചിക ലോഡ് ചെയ്യാനായില്ല.</div>`; return; } if (token !== searchToken) return; }
  const sc = scriptOf(q), hits = LEX.search(q, { limit: 40 });
  const parts = { exact: '', rev: '', words: '', phr: '', more: '' };
  const exact = hits.filter(x => x.tier === 0), rest = hits.filter(x => x.tier > 0);
  if (exact.length) parts.exact = `<div class="res-group">പദം</div>` + exact.map(x => rowRes(LEX.rows[x.i])).join('');
  if (rest.length) parts.words = `<div class="res-group"><span>സംസ്കൃതപദങ്ങൾ</span><span>${num(hits.total - exact.length)}</span></div>` + rest.map(x => rowRes(LEX.rows[x.i], x.tier === 3 ? 'അർത്ഥത്തിൽ' : '')).join('') +
    (hits.total > hits.length ? `<a class="res all" href="#/s/${enc(q)}">എല്ലാ ഫലങ്ങളും കാണുക (${num(hits.total)}) →</a>` : '');
  const draw = () => { if (token !== searchToken) return; const html = parts.exact + parts.rev + parts.phr + parts.words + parts.more;
    resEl.innerHTML = html || (pending ? `<div class="empty" role="status">തിരയുന്നു…</div>` : `<div class="empty">“${h(q)}” എന്നതിന് ഫലമില്ല. മറ്റൊരു രൂപമോ ലിപിയോ പരീക്ഷിക്കുക.</div>`); };
  let pending = 0; const jobs = [];
  if (sc === 'ml') {
    const w = mlKey(q);
    jobs.push(getReverse(w).then(list => {
      const rows = list.map(hw => LEX.get(hw)).filter(Boolean); if (!rows.length) return;
      parts.rev = `<div class="res-group"><span>മലയാളം → സംസ്കൃതം</span><span>${num(rows.length)}</span></div>` +
        resItem(`#/r/${enc(w)}`, `<span lang="ml">${h(w)}</span>`, '', `“${h(w)}” എന്ന അർത്ഥമുള്ള ${num(rows.length)} സംസ്കൃതപദങ്ങളും കാണുക`, 'മലയാളം') + rows.slice(0, 6).map(r => rowRes(r)).join('');
    }));
    jobs.push(getReverseKeys(w).then(keys => {
      const m = keys.filter(k => k !== w && k.startsWith(w)).slice(0, 8); if (!m.length) return;
      parts.more = `<div class="res-group">മലയാളപദങ്ങൾ</div>` + m.map(k => resItem(`#/r/${enc(k)}`, `<span lang="ml">${h(k)}</span>`, '', '', 'മലയാളം → സംസ്കൃതം')).join('');
    }));
  }
  if (sc !== 'latin' && !exact.length) jobs.push(getPhrases(stemKey(toDeva(q))).then(ps => {
    if (ps.length) parts.phr = `<div class="res-group">സമസ്തപദങ്ങൾ · പ്രയോഗങ്ങൾ</div>` + ps.map(p => resItem(wordHref(p.headword), h(sk(p.sa)), `← <span lang="sa">${h(sk(p.headword))}</span>`, h(p.meaning_ml))).join('');
  }));
  pending = jobs.length; draw();
  await Promise.all(jobs.map(j => j.catch(() => {}).then(() => { pending--; draw(); })));
}
function openSearch(prefill) {
  if (!dlg.open) dlg.showModal();
  if (prefill != null) qEl.value = prefill;
  qEl.focus(); qEl.select(); runSearch();
}
function moveSel(d) {
  const items = [...resEl.querySelectorAll('.res')]; if (!items.length) return;
  sel = (sel + d + items.length) % items.length;
  items.forEach((it, i) => it.setAttribute('aria-selected', i === sel)); items[sel].scrollIntoView({ block: 'nearest' });
}
let debounce;
qEl.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(runSearch, 60); });
qEl.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1); }
  else if (e.key === 'Enter') { e.preventDefault(); openFirst(); }
  else if (e.key === 'Escape') { e.preventDefault(); dlg.close(); }   // a search field would otherwise only clear itself
});
async function openFirst() {                                        // results on screen may still belong to the previous keystroke
  clearTimeout(debounce); const q = qEl.value.normalize('NFC').trim(); if (!q) return;
  if (searched !== q || !resEl.querySelector('.res')) await runSearch();
  if (dlg.open && qEl.value.normalize('NFC').trim() === q) (resEl.querySelector('.res[aria-selected="true"]') || resEl.querySelector('.res'))?.click();
}
resEl.addEventListener('click', e => {
  const eg = e.target.closest('[data-eg]'); if (eg) { qEl.value = eg.dataset.eg; runSearch(); qEl.focus(); return; }
  if (e.target.closest('.res')) { const q = qEl.value.trim(); if (q) store.set('recent', [q, ...store.get('recent', []).filter(x => x !== q)].slice(0, 4)); dlg.close(); }
});
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
$('#searchClose').onclick = () => dlg.close();
$('#searchBtn').onclick = () => openSearch();
document.addEventListener('click', e => {
  const s = e.target.closest('[data-search]'); if (s) { openSearch(s.dataset.search); return; }
  if (e.target.closest('[data-open-search]')) openSearch(); if (e.target.closest('#sidebar a')) drawer(false);
});
if (/Mac|iPhone|iPad/.test(navigator.platform)) $('#kbdHint').textContent = '⌘K';

// ---------- settings ----------
const sdlg = $('#settingsDlg');
function applySettings(rerender) {
  const root = document.documentElement;
  if (settings.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = settings.theme;
  root.style.setProperty('--reader-size', settings.size + 'px'); store.set('settings', settings);
  if (rerender) { const y = scrollY; render().then(() => scrollTo(0, y)); }
}
$('#settingsBtn').onclick = () => {
  sdlg.querySelector(`[name=theme][value=${settings.theme}]`).checked = true; sdlg.querySelector(`[name=script][value=${settings.script}]`).checked = true;
  $('#size').value = settings.size; $('#sizeOut').textContent = settings.size; $('#openSrc').checked = settings.openSrc; sdlg.showModal();
};
sdlg.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'theme') { settings.theme = t.value; applySettings(); }
  else if (t.name === 'script') { settings.script = t.value; applySettings(true); }
  else if (t.id === 'openSrc') { settings.openSrc = t.checked; applySettings(true); }
});
$('#size').addEventListener('input', e => { settings.size = +e.target.value; $('#sizeOut').textContent = settings.size; applySettings(); });
sdlg.addEventListener('click', e => { if (e.target === sdlg) sdlg.close(); });

// ---------- keyboard ----------
addEventListener('keydown', e => {
  if ((e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); openSearch(); return; }
  if (dlg.open || sdlg.open || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); }
  else if (e.key === 'ArrowRight' && current.next) location.hash = current.next;
  else if (e.key === 'ArrowLeft' && current.prev) location.hash = current.prev;
  else if (e.key === 'b') $('#markBtn')?.click();
});

// ---------- boot ----------
applySettings();
render().then(() => loadLex().catch(() => {}));   // the headword index loads in the background; pages do not wait for it
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
