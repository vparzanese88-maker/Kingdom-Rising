// GRAMMAR — the small English helpers every text of the simulation shares (story beats, living-world logs, creature
// and form lines). PURE JS. Owner: story.
//   article('owl') → 'an' · article('horse') → 'a' · article('hour') → 'an' · article('unicorn') → 'a'
//   withArticle('eagle') → 'an eagle'
//   fillArticles(text, lookup) → fills {a:key} / {A:key} tokens: the value of `key` with its article ('A' capitalised)

// vowel letters that sound like a consonant ('a one-eyed giant', 'a unicorn', 'a European')
const VOWEL_AS_CONSONANT = /^(one\b|once\b|uni|use|usu|uti|ure|uro|eu|ewe|ubiq)/i;
// a silent h ('an hour', 'an honest man', 'an heir')
const SILENT_H = /^(hour|honou?r|honest|heir)/i;

/** 'a' or 'an' for the word (or phrase) that follows. */
export function article(word) {
  const w = String(word == null ? '' : word).trim().replace(/^[^A-Za-z0-9]+/, '');
  if (!w) return 'a';
  if (SILENT_H.test(w)) return 'an';
  if (VOWEL_AS_CONSONANT.test(w)) return 'a';
  if (/^[aeiou]/i.test(w)) return 'an';
  // initialisms spoken letter by letter ('an X-ray', 'an 8')
  if (/^(8|11|18|[FHLMNRSX](?![a-z]))/.test(w)) return 'an';
  return 'a';
}
/** The word with its article: 'an eagle', 'a horse'. */
export function withArticle(word) { return article(word) + ' ' + String(word == null ? '' : word).trim(); }
/** Capitalise the first letter. */
export function capitalise(s) { s = String(s == null ? '' : s); return s ? s[0].toUpperCase() + s.slice(1) : s; }

/**
 * Fill {a:key} and {A:key} tokens: the value of `key` (from `lookup(key)`, which returns a string or undefined)
 * preceded by the right article. Tokens whose key is unknown are left as they are.
 */
export function fillArticles(text, lookup) {
  if (typeof text !== 'string' || text.indexOf('{') < 0) return text;
  return text.replace(/\{([aA]):(\w+)\}/g, (m, a, key) => {
    const v = lookup(key);
    if (v === undefined || v === null || v === '') return m;
    const s = withArticle(String(v));
    return a === 'A' ? capitalise(s) : s;
  });
}
