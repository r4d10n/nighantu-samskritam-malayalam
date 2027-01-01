export const meta = {
  name: 'nighantu-attestation-fix',
  description: 'Replace unattested Malayalam equivalents in the nighantu data with words attested in Malayalam dictionaries',
  phases: [{ title: 'Fix' }],
}
const R = '/home/user/nighantu-samskritam-malayalam'
const W = R + '/work'
const prompt = u => `You are a Malayalam lexicographer with strong Sanskrit, repairing a Sanskrit-Malayalam nighantu. Earlier translators proposed Malayalam equivalents for Sanskrit synonym groups; some of those words are NOT found in any Malayalam dictionary (Shabdatharavali, Datuk, Gundert, Olam, E.K. Kurup thesaurus). Your job: give each group equivalents that ARE attested, and catch wrong meanings on the way.

INPUT: ${W}/fixes/${u}.in.json — array of {"gid", "sanskrit" (the synonym group's words), "artha" (Sanskrit meaning label), "meaning_ml" (translator's Malayalam meaning), "equivalents_ml" (translator's list), "unattested" (the ones not found), "malayalam_dictionary" (how Shabdatharavali/Datuk define the Sanskrit words' own Malayalam forms — authoritative evidence for the real Malayalam word, e.g. plant and animal names)}.

TOOLS (run via Bash; each call takes ~3s, so pass MANY words per call):
  python3 -I ${R}/tools/mlcheck.py check ${W}/mlcache WORD1 WORD2 ...     -> OK / NO per word (multi-word phrases are OK when every part is attested)
  python3 -I ${R}/tools/mlcheck.py syn ${W}/mlcache WORD1 WORD2 ...       -> dictionary definitions and thesaurus synonyms of a word (use it on an attested near-synonym, or on the Malayalam form of the Sanskrit word, to find attested alternatives)

For EACH input group output an object:
 {"gid", "status": "fixed" | "no-attested-word",
  "equivalents_ml": [1-6 attested Malayalam words/short phrases for exactly this meaning, best first: common native word, then the usual tatsama; keep the translator's attested ones when correct],
  "descriptions_ml": [0-2 short descriptive Malayalam phrases worth keeping although no dictionary lists them, e.g. a transparent compound the translator coined that describes the thing well],
  "meaning_ml": <ONLY if the translator's meaning is wrong or the dictionary evidence contradicts it: the corrected meaning; otherwise omit this key>,
  "note": <short English note when you changed the meaning or the identification is doubtful; otherwise omit>}

RULES
- Every item of equivalents_ml must pass the check tool. Fix spelling variants first (the translator's word may be attested under a slightly different spelling: try variants, e.g. with/without doubled consonant, ം/ൻ ending, chillu forms).
- Use the malayalam_dictionary evidence: if Shabdatharavali/Datuk give a specific Malayalam name (plant, animal, mineral, tool), prefer it over the translator's guess, and correct meaning_ml if the guess named the wrong thing.
- Do not force a wrong word just because it is attested. If no attested word expresses the meaning, use status "no-attested-word", leave equivalents_ml empty or with only a correct broader tatsama, and put the best description in descriptions_ml.
- Never invent words.
Write the JSON array to ${W}/fixes/${u}.out.json (Python json.dump(ensure_ascii=False, indent=1)); keep helper scripts in ${W}/tmp/${u}/. Then run: python3 -I ${R}/tools/validate_fix.py ${W} ${u}   and fix until it prints PASS.
Return a brief summary: counts fixed, meanings corrected, groups with no attested word.`
const results = await pipeline(args.units, u => agent(prompt(u), { label: u, phase: 'Fix' }))
return { done: results.filter(Boolean).length, of: args.units.length }
