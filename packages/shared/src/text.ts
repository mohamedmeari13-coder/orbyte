/**
 * Text normalisation for search in Arabic, Hebrew and English. The same function runs when a
 * product is indexed and when a visitor types, so both sides meet in one spelling:
 *   - lower case, Latin accents removed (é → e)
 *   - Arabic: diacritics and tatweel removed, alef forms unified (أ إ آ ٱ → ا), ى → ي, ة → ه, ؤ → و, ئ → ي
 *   - Hebrew: niqqud and cantillation removed, geresh and gershayim unified, final letters kept
 *   - Arabic-Indic and Persian digits become 0-9
 *   - punctuation becomes a space (but "." and "," between digits are kept for 6.7 and 4,000)
 */
const ARABIC_DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const HEBREW_POINTS = /[֑-ׇ]/g;
const LATIN_MARKS = /[̀-ͯ]/g;

export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeText(input: string): string {
  let s = normalizeDigits(input.normalize("NFKC")).toLowerCase();
  s = s.normalize("NFD").replace(LATIN_MARKS, "").normalize("NFC");
  s = s.replace(ARABIC_DIACRITICS, "").replace(HEBREW_POINTS, "");
  s = s
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[׳']/g, "'")
    .replace(/[״"]/g, '"');
  // Keep separators inside numbers (6.7", 4,000), drop other punctuation.
  s = s.replace(/(\d)[.,](?=\d)/g, "$1\u0001");
  s = s.replace(/[^\p{L}\p{N}\u0001'"₪$+\-×x/]+/gu, " ");
  s = s.replace(/\u0001/g, ".");
  return s.replace(/\s+/g, " ").trim();
}

const ARABIC_PREFIXES = ["وال", "بال", "كال", "فال", "لل", "ال"];
const HEBREW_PREFIXES = ["וה", "שה", "בה", "לה", "מה", "ה", "ו", "ב", "ל", "מ", "ש", "כ"];

/**
 * The forms a word may be looked up under: itself, and without a common Arabic or Hebrew prefix
 * ("الهاتف" → "هاتف", "והמחשב" → "מחשב"). The stripped form must keep at least three letters.
 */
export function wordForms(word: string): string[] {
  const out = new Set<string>([word]);
  if (/^[؀-ۿ]/.test(word)) {
    for (const p of ARABIC_PREFIXES) if (word.startsWith(p) && word.length - p.length >= 3) out.add(word.slice(p.length));
  } else if (/^[֐-׿]/.test(word)) {
    for (const p of HEBREW_PREFIXES) if (word.startsWith(p) && word.length - p.length >= 3) out.add(word.slice(p.length));
  }
  return [...out];
}

/** Words of a normalised text, each with its prefix-free forms, for building a search document. */
export function searchTokens(input: string): string[] {
  const words = normalizeText(input).split(" ").filter(Boolean);
  const out = new Set<string>();
  for (const w of words) for (const f of wordForms(w)) out.add(f);
  return [...out];
}

/** Levenshtein distance, capped: returns cap+1 as soon as the distance is known to exceed cap. */
export function editDistance(a: string, b: string, cap = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Typo tolerance by word length: short words must match exactly. */
export function allowedTypos(word: string): number {
  if (word.length <= 3) return 0;
  if (word.length <= 6) return 1;
  return 2;
}

/** A URL-safe slug from any text (Latin letters and digits; other scripts are dropped). */
export function slugify(input: string): string {
  return normalizeText(input)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
