import TinyPinyin from 'tiny-pinyin';

/**
 * Search matching with pinyin support, shared by the drawer task search and
 * the expert roster filter. Pure, so it runs on every keystroke; the pinyin
 * forms of a text are cached because the same titles and expert names are
 * re-matched for each character typed.
 *
 * Matching is tiered so callers can rank results: an exact name beats a
 * prefix, which beats pinyin initials, full pinyin, substrings, a
 * description hit, and finally in-order fuzzy characters (`dm` finds
 * 代码助手 by initials, `daima` by full pinyin).
 */

/**
 * One comparable shape for queries and haystacks alike: compatibility
 * characters folded (NFKC), lower-cased, `ü` read as `v` (the way pinyin
 * input methods spell it), and spaces / hyphens / underscores dropped so
 * "dai ma", "dai-ma" and "daima" all agree.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ü/g, 'v')
    .replace(/[\s\-_]+/g, '');
}

const CACHE_LIMIT = 2000;
const pinyinCache = new Map<string, { full: string; initials: string }>();

/** Full pinyin and pinyin initials of a text, normalized; cached per text. */
export function pinyinForms(text: string): { full: string; initials: string } {
  const hit = pinyinCache.get(text);
  if (hit) {
    return hit;
  }
  let full = '';
  let initials = '';
  try {
    for (const part of TinyPinyin.parse(text)) {
      if (part.type === 2) {
        // Han character: target carries its pinyin syllable.
        const syllable = part.target.toLowerCase();
        full += syllable;
        initials += syllable.charAt(0);
      } else {
        const raw = part.source.toLowerCase();
        full += raw;
        initials += raw.replace(/[^a-z0-9]/g, '');
      }
    }
  } catch {
    full = text.toLowerCase();
    initials = full.replace(/[^a-z0-9]/g, '');
  }
  const forms = { full: normalizeSearchText(full), initials: normalizeSearchText(initials) };
  if (pinyinCache.size >= CACHE_LIMIT) {
    pinyinCache.clear();
  }
  pinyinCache.set(text, forms);
  return forms;
}

/** True when every character of `query` appears in `text`, in order. */
export function isSubsequence(query: string, text: string): boolean {
  let index = 0;
  for (const char of text) {
    if (char === query[index]) {
      index += 1;
    }
    if (index === query.length) {
      return true;
    }
  }
  return query.length === 0;
}

/**
 * How well `query` matches a primary text (an expert or task name), best
 * first; `null` when it does not match at all:
 *
 * 0 exact · 1 prefix · 2 pinyin-initials exact/prefix · 3 full-pinyin
 * prefix · 4 substring · 5 pinyin substring · 7 in-order fuzzy characters
 * (queries of 2+ characters only, so one stray letter matches nothing).
 *
 * Tier 6 is reserved for secondary fields (description, id) so a caller
 * ranking several fields can slot them between substring and fuzzy.
 */
export function textMatchTier(text: string, query: string): number | null {
  const needle = normalizeSearchText(query);
  if (!needle) {
    return 0;
  }
  const haystack = normalizeSearchText(text);
  if (haystack === needle) {
    return 0;
  }
  if (haystack.startsWith(needle)) {
    return 1;
  }
  const { full, initials } = pinyinForms(text);
  if (initials === needle || initials.startsWith(needle)) {
    return 2;
  }
  if (full.startsWith(needle)) {
    return 3;
  }
  if (haystack.includes(needle)) {
    return 4;
  }
  if (initials.includes(needle) || full.includes(needle)) {
    return 5;
  }
  if (needle.length >= 2 && (isSubsequence(needle, haystack) || isSubsequence(needle, initials))) {
    return 7;
  }
  return null;
}

/**
 * Tier for a secondary field (description, machine id, link name): a plain
 * or pinyin substring is tier 6, anything weaker does not count — fuzzy
 * matching a long description would match nearly every query.
 */
export function secondaryMatchTier(text: string, query: string): number | null {
  const needle = normalizeSearchText(query);
  if (!needle) {
    return 6;
  }
  if (normalizeSearchText(text).includes(needle)) {
    return 6;
  }
  const { full, initials } = pinyinForms(text);
  return initials.includes(needle) || full.includes(needle) ? 6 : null;
}

/** Whether `query` matches `text` at any tier (fuzzy included). */
export function matchesTextQuery(text: string, query: string): boolean {
  return textMatchTier(text, query) !== null;
}
