export const meta = {
  name: 'nighantu-entries-lane',
  description: 'Write and independently review full Sanskrit-Malayalam dictionary entries (phase 2) for a lane of chunks',
  phases: [{ title: 'Translate' }, { title: 'Review' }],
}
const W = '/home/user/nighantu-samskritam-malayalam/work/p2'
const V = '/home/user/nighantu-samskritam-malayalam/tools/validate_entries.py'
const items = args.items // [{c: chunk id, t: needs translation}]
const chunks = items.map(x => x.c)
const DOMAINS = 'deity, cosmos-time, nature, plant, animal, body, kinship-society, dwelling-city, food-drink, clothing-ornament, craft-trade, war-polity, religion-ritual, knowledge-language, mind-emotion, quality, action, grammar, misc'

const translate = c => `You are a Sanskrit lexicographer and native-level Malayalam writer compiling a full Sanskrit-Malayalam dictionary.

INPUT: ${W}/chunks/${c}.json — an array of units, one per entry of Apte's Practical Sanskrit-English Dictionary: {"id", "headword", "forms", "apte" (the complete Apte entry: etymology in [ ], numbered senses "--2", "--3"…, citations with references, then compounds marked "--Comp."), "mw" (Monier-Williams excerpt), "skd" (Shabdakalpadruma, Sanskrit), "vcp" (Vachaspatyam, Sanskrit), "apte_hindi", "nighantu" (synonym groups from Amarakosha/Halayudha/Vaijayanti this word belongs to), "malayalam" (how real Malayalam dictionaries define this same word as used in Malayalam: {"form", "stv" (Shabdatharavali), "datuk", "gundert"}; may be {})}. Excerpts may be empty, truncated, or for a homonym. Read the whole file (offset/limit as needed; files can exceed 150KB).

OUTPUT: ${W}/outputs/${c}.json — a JSON array, one object per unit, in order (write it with Python json.dump(ensure_ascii=False)):
{
 "id": <as input>, "headword": <as input>,
 "pos": "noun"|"adjective"|"verb"|"indeclinable"|"pronoun"|"numeral"|"proper-noun"|"prefix"|"suffix"|"particle",
 "linga": <gender(s) in Malayalam, e.g. "പുല്ലിംഗം", "സ്ത്രീലിംഗം", "നപുംസകലിംഗം", "ത്രിലിംഗം"; "" if not applicable>,
 "etymology_ml": <the derivation Apte/SKD/VCP give, explained in Malayalam (root, suffix, literal sense); "" if none given>,
 "senses": [ { "meaning_ml": <this sense explained in Malayalam>, "equivalents_ml": [<1-5 real Malayalam words/short phrases; native word first where one exists, plus the usual tatsama>],
               "domain": one of: ${DOMAINS},
               "citations": [ {"sa": <a citation copied EXACTLY, character for character, from the apte field>, "ref": <its reference as Apte gives it, e.g. "Bg. 15.7">, "ml": <Malayalam translation of the citation>} ] } … ],
 "phrases": [ {"sa": <compound or phrase from the Comp. section, written out in full in Devanagari>, "meaning_ml": <Malayalam meaning>} … ],
 "note_ml": <"" or brief Malayalam note: where MW/SKD/VCP add a sense Apte lacks, where sources disagree, uncertain identifications>
}

RULES
- One sense object for EVERY numbered sense in Apte, in Apte's order; add further senses only when MW/SKD/VCP clearly attest them (say so in note_ml).
- Translate every illustrative citation Apte gives for a sense when it is a full phrase or sentence (skip bare references); at most 3 per sense, the clearest ones.
- Include every compound in the Comp. section as a phrase (expand "-पद" style abbreviations with the headword).
- Prefer equivalents that the "malayalam" dictionaries themselves give for a sense (they are attested Malayalam); note that a Sanskrit word's sense in Malayalam usage can differ from its Sanskrit sense, so match sense by sense.
- Never invent meanings, citations or references. Malayalam fields in Malayalam script only (Sanskrit words in Malayalam script); "sa" fields stay Devanagari.
- ATTESTATION: every item in equivalents_ml must be a word/phrase found in the Malayalam dictionaries. Check in bulk with  python3 -I /home/user/nighantu-samskritam-malayalam/tools/mlcheck.py check /home/user/nighantu-samskritam-malayalam/work/mlcache WORD1 WORD2 ...  (about 3s per call: pass hundreds of words per call) and find alternatives with  python3 -I /home/user/nighantu-samskritam-malayalam/tools/mlcheck.py syn /home/user/nighantu-samskritam-malayalam/work/mlcache WORD ... . A useful descriptive phrase that is not attested goes in the sense's optional "descriptions_ml" list instead; if a sense has no attested word at all, leave equivalents_ml empty and give descriptions_ml. Never force a wrong word because it is attested.
- Then run: python3 -I ${V} ${W}/chunks/${c}.json ${W}/outputs/${c}.json /home/user/nighantu-samskritam-malayalam/work/mlcache   and fix everything until it prints PASS.
Return a brief summary.`

const review = c => `You are an independent senior reviewer (Sanskrit lexicography, native Malayalam) checking Sanskrit-Malayalam dictionary entries before publication. Assume the compiler made mistakes.

SOURCE: ${W}/chunks/${c}.json (units with the full Apte entry, MW/SKD/VCP/nighantu grounding, and "malayalam": the word's entries in Shabdatharavali, Datuk and Gundert). ENTRIES: ${W}/outputs/${c}.json. Read both completely.

For EVERY entry check: every numbered Apte sense is present, in order, and correctly rendered; equivalents_ml are real, natural Malayalam words for exactly that sense; etymology is what the sources say (no invented derivations); citations are attached to the right sense and translated correctly; compounds are complete and correctly expanded and glossed; pos/linga correct; Malayalam spelling and grammar.

Fix every problem directly in ${W}/outputs/${c}.json (Python; json.dump(ensure_ascii=False, indent=1)). Write your log to ${W}/outputs/${c}.review.json: JSON array of {"id", "field", "issue", "fix"}, one per real problem fixed. Keep helper scripts in ${W}/tmp/${c}/ only.
equivalents_ml must contain only attested Malayalam (check: python3 -I /home/user/nighantu-samskritam-malayalam/tools/mlcheck.py check /home/user/nighantu-samskritam-malayalam/work/mlcache WORD...; unattested descriptive phrases belong in descriptions_ml).
Finally run: python3 -I ${V} ${W}/chunks/${c}.json ${W}/outputs/${c}.json /home/user/nighantu-samskritam-malayalam/work/mlcache and make sure it prints PASS.`


const attest = c => `You are a Malayalam lexicographer with strong Sanskrit. The reviewed dictionary entries in ${W}/outputs/${c}.json (source units: ${W}/chunks/${c}.json) contain Malayalam equivalents that are not found in any Malayalam dictionary. Repair them.

Run: python3 -I ${V} ${W}/chunks/${c}.json ${W}/outputs/${c}.json /home/user/nighantu-samskritam-malayalam/work/mlcache   — it lists every unattested item ("... is not attested").
For each: (1) try spelling variants (check in bulk: python3 -I /home/user/nighantu-samskritam-malayalam/tools/mlcheck.py check /home/user/nighantu-samskritam-malayalam/work/mlcache WORD1 WORD2 ... ; ~3s per call, so pass hundreds of words per call); (2) else replace with an attested word for exactly that sense (find candidates with: python3 -I /home/user/nighantu-samskritam-malayalam/tools/mlcheck.py syn /home/user/nighantu-samskritam-malayalam/work/mlcache WORD ... , and use the unit's "malayalam" dictionary evidence where present); (3) if it is a good descriptive phrase but no dictionary word, move it to the sense's "descriptions_ml" list; a sense may end with empty equivalents_ml only if descriptions_ml is non-empty. Never force a wrong word because it is attested; if the dictionary evidence shows the meaning itself is wrong, correct meaning_ml too.
Edit the file in place with Python (json.dump(ensure_ascii=False, indent=1)); keep helper scripts in ${W}/tmp/${c}/. Append what you changed to ${W}/outputs/${c}.attest.json as a JSON array of {"id", "from", "to"}. Re-run the validator until it prints PASS.`
const SCHEMA = { type: 'object', properties: { chunk: { type: 'string' }, problems_fixed: { type: 'number' }, validator: { type: 'string', enum: ['PASS', 'FAIL'] }, notes: { type: 'string' } }, required: ['chunk', 'problems_fixed', 'validator'] }
// items: [{c, m}]  m = 't' translate+review, 'r' review only, 'f' attestation fix of an already reviewed chunk
const results = await pipeline(items,
  it => it.m === 't' ? agent(translate(it.c), { label: `entries ${it.c}`, phase: 'Translate' }) : 'kept',
  (_, it) => it.m === 'f'
    ? agent(attest(it.c), { label: `attest ${it.c}`, phase: 'Review', schema: SCHEMA })
    : agent(review(it.c), { label: `review ${it.c}`, phase: 'Review', schema: SCHEMA }))
const failed = chunks.filter((c, i) => !results[i] || results[i].validator !== 'PASS')
return { done: results.filter(Boolean).length, fixes: results.filter(Boolean).reduce((a, r) => a + (r.problems_fixed || 0), 0), failed }
