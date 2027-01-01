export const meta = {
  name: 'nighantu-malayalam-lane',
  description: 'Translate and independently review a lane of nighantu chunks (Amarakosha, Halayudha, Vaijayanti) into Malayalam',
  phases: [{ title: 'Translate' }, { title: 'Review' }],
}
const W = '/home/user/nighantu-samskritam-malayalam/work'
const V = '/home/user/nighantu-samskritam-malayalam/tools/validate_chunk.py'
const items = args.items // [{c: chunk id, t: needs translation}]
const chunks = items.map(x => x.c)
const DOMAINS = 'deity, cosmos-time, nature, plant, animal, body, kinship-society, dwelling-city, food-drink, clothing-ornament, craft-trade, war-polity, religion-ritual, knowledge-language, mind-emotion, quality, action, grammar, misc'

const translate = c => `You are a Sanskrit lexicographer and native-level Malayalam writer building a Sanskrit-Malayalam nighantu (dictionary and thesaurus).

INPUT: ${W}/chunks/${c}.json — {"kosha", "verses": [{"num", "text" (the Sanskrit verse), "groups": [...]}]}. Each group is one synonym set that first appears in that verse: {"gid", "artha" (the dataset's Sanskrit label for the meaning), "words": [{"sa" (stem), "linga" (gender code: P masc, S fem, N neut, combinations, A/V indeclinable etc.), "apte" (start of Apte's 1890 English entry, as grounding; may be empty or for a homonym)}], "verses": [...]}. Read the whole file (use offset/limit if large).

OUTPUT: write ${W}/outputs/${c}.json (build it with a Python script using json.dump(ensure_ascii=False)):
{
 "verses": [ {"num": <as input>, "ml": <faithful Malayalam prose meaning of the whole verse: say which words are names of what, e.g. "X, Y, Z എന്നിവ ഇന്ദ്രന്റെ പേരുകൾ"; Sanskrit words in Malayalam script>} ... every input verse, in order ],
 "groups": [ {
   "gid": <as input>,
   "meaning_ml": <the meaning of this synonym set in clear Malayalam, one phrase or sentence>,
   "equivalents_ml": [<1-5 real Malayalam words or short phrases a Malayalam speaker would use for this meaning; prefer native/common words (e.g. കടൽ) and include the usual tatsama (സമുദ്രം) too; never sentences>],
   "pos": one of "noun" | "adjective" | "verb" | "indeclinable" | "pronoun" | "numeral" | "proper-noun",
   "domain": one of: ${DOMAINS},
   "note_ml": <"" or one or two Malayalam sentences: identification doubts (especially plants, animals, minerals, technical terms), distinctions inside the group, cultural context>,
   "words": [ {"sa": <exactly as input, same order>, "gloss_ml": <short Malayalam gloss for THIS word: its literal/etymological sense where transparent (e.g. ജലധി — 'ജലത്തെ ധരിക്കുന്നത്') or the specific shade it adds; not just a repeat of meaning_ml unless nothing more can be said>} ... ]
 } ... every group of every verse, in order ]
}

RULES
- Work from the verse, the artha label and the Apte gloss, plus sound knowledge of Sanskrit. If the Apte gloss clearly belongs to a different homonym, ignore it. Do not invent meanings; when an identification is uncertain say so in note_ml.
- Malayalam fields are in Malayalam script only: write Sanskrit words in Malayalam script, never Devanagari. "sa" values stay exactly as given.
- Be accurate about gender-specific and context-specific senses (the verse context decides which sense of a polysemous word is meant).
- Then run: python3 -I ${V} ${W}/chunks/${c}.json ${W}/outputs/${c}.json   and fix everything until it prints PASS.
Return a brief summary (counts, validator result, doubts).`

const review = c => `You are an independent senior reviewer (Sanskrit lexicography, native Malayalam) checking a chunk of a Sanskrit-Malayalam nighantu before publication. Assume the translator made mistakes.

SOURCE: ${W}/chunks/${c}.json (Sanskrit verses; synonym groups with words, gender and Apte grounding glosses).
TRANSLATION: ${W}/outputs/${c}.json ({"verses":[{num, ml}], "groups":[{gid, meaning_ml, equivalents_ml, pos, domain, note_ml, words:[{sa, gloss_ml}]}]}).
Read both completely.

Check EVERY verse and EVERY group:
1. verse ml — faithful to the Sanskrit verse? right words assigned to the right meaning? nothing dropped?
2. meaning_ml — correct sense for this context (not a homonym's sense)? 
3. equivalents_ml — real, natural Malayalam words for exactly this meaning (not invented, not too broad/narrow, not a sentence)? Is a common native word missing?
4. words[].gloss_ml — is the etymology/literal sense right? No false etymologies.
5. pos, domain — sensible?
6. note_ml — uncertain identifications (plants, animals, technical terms) flagged honestly?
7. Malayalam spelling and grammar.

Fix every problem directly in ${W}/outputs/${c}.json (Python: load, modify, json.dump(ensure_ascii=False, indent=1)). Write your log to ${W}/outputs/${c}.review.json: a JSON array of {"ref": <verse num or gid>, "field", "issue", "fix"}, one per real problem fixed ([] only after genuinely checking everything). Keep your helper scripts in a folder of your own (${W}/tmp/${c}/), not shared paths.
Finally run: python3 -I ${V} ${W}/chunks/${c}.json ${W}/outputs/${c}.json and make sure it prints PASS.`

const SCHEMA = { type: 'object', properties: { chunk: { type: 'string' }, groups_checked: { type: 'number' }, problems_fixed: { type: 'number' },
  validator: { type: 'string', enum: ['PASS', 'FAIL'] }, notes: { type: 'string' } }, required: ['chunk', 'problems_fixed', 'validator'] }

const results = await pipeline(items,
  it => it.t ? agent(translate(it.c), { label: `translate ${it.c}`, phase: 'Translate' }) : 'kept',
  (_, it) => ((c) => agent(review(c), { label: `review ${c}`, phase: 'Review', schema: SCHEMA }))(it.c))
const failed = chunks.filter((c, i) => !results[i] || results[i].validator !== 'PASS')
if (failed.length) log(`Not passing after review: ${failed.join(', ')}`)
return { done: results.filter(Boolean).length, fixes: results.filter(Boolean).reduce((a, r) => a + (r.problems_fixed || 0), 0), failed }
