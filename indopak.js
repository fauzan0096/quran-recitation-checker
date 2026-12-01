// © 2026 F A FS — Bayyin (بيّن). All rights reserved. Copying, redistribution
// or modification without written permission is not permitted (see LICENSE).

// IndoPak mushaf (Quran.com "Indopak 15 lines", 610 pages).
//
// One request per page brings the page's words *and* the printed line each word
// sits on (`line_number` of mushaf 6), so a lafz stays on the same line here as
// in the printed mus'haf — nothing is moved forward or back. The page is cached,
// so it opens again with no network at all.
//
// The aya number at the end of an aya is not text: the app draws it itself, so
// only `char_type_name: "word"` entries are taken.

const API = 'https://api.quran.com/api/v4/verses/by_page';
export const INDOPAK_PAGES = 610;

// v2: a page now holds its words and its printed lines together. A v1 entry
// (plain text only) is left in localStorage unused.
const LS_KEY = 'tc.indopak2.';
const cache = new Map();

function readCache(page) {
  if (cache.has(page)) return cache.get(page);
  try {
    const raw = localStorage.getItem(LS_KEY + page);
    if (raw) {
      const parsed = JSON.parse(raw);
      cache.set(page, parsed);
      return parsed;
    }
  } catch (error) {
    console.warn('indopak cache read failed', error);
  }
  return null;
}

function writeCache(page, data) {
  cache.set(page, data);
  try {
    localStorage.setItem(LS_KEY + page, JSON.stringify(data));
  } catch (error) {
    // Quota is not fatal: the page still works for this session.
    console.warn('indopak cache write failed', error);
  }
}

/**
 * One page of the printed IndoPak mus'haf.
 *
 * @returns {Promise<{verses: Array<{surah: number, aya: number, words: string[]}>,
 *   lens: number[]}>} the ayaat in order, and how many words each printed line
 *   carries, top to bottom. The two always agree: both come from one answer.
 */
export async function indopakPageData(page) {
  const cached = readCache(page);
  if (cached) return cached;

  const url = `${API}/${page}?mushaf=6&words=true&word_fields=text_indopak,line_number,char_type_name&per_page=50`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`IndoPak text load nahi hui (HTTP ${response.status})`);
  const parsed = pageFromApi(await response.json());
  if (!parsed || !parsed.verses.length) throw new Error('Is IndoPak page ka text nahi mila.');
  writeCache(page, parsed);
  return parsed;
}

/** Pure: a `by_page` answer -> the page's words and its printed lines. */
export function pageFromApi(data) {
  const verses = [];
  const counts = new Map();

  for (const verse of (data && data.verses) || []) {
    const [surah, aya] = String(verse.verse_key || '').split(':').map(Number);
    if (!surah || !aya) continue;
    const words = [];
    for (const word of verse.words || []) {
      // The aya-end marker (the number itself) is drawn by the app, not read
      // as a word of the aya.
      if (word.char_type_name && word.char_type_name !== 'word') continue;
      const text = String(word.text_indopak || word.text || '').trim();
      if (!text) continue;
      words.push(text);
      const line = Number(word.line_number);
      if (Number.isInteger(line) && line > 0) counts.set(line, (counts.get(line) || 0) + 1);
    }
    if (words.length) verses.push({ surah, aya, words });
  }

  if (!verses.length) return null;

  // A printed line with no word in it is the surah's banner and its basmala;
  // the app draws those two rows itself, in the same place, before the words of
  // that surah — so they are left out of the counts rather than made empty.
  const lens = Array.from(counts.keys())
    .sort((a, b) => a - b)
    .map((line) => counts.get(line));

  return { verses, lens };
}

/**
 * The same page cut into `count` lines of nearly equal words, in order.
 *
 * Used only when the printed lines cannot be had (a page never opened while
 * online): a hafizi mus'haf is 15 lines, and a page of flowing text is not
 * that. The counts always add up to `total`, so not one word is lost.
 */
export function evenLines(total, count = 15) {
  const words = Math.max(0, Math.floor(Number(total) || 0));
  const lines = Math.max(1, Math.floor(Number(count) || 1));
  if (!words) return [];
  if (words <= lines) return Array.from({ length: words }, () => 1);
  const base = Math.floor(words / lines);
  const extra = words % lines;
  const out = [];
  for (let i = 0; i < lines; i += 1) out.push(base + (i < extra ? 1 : 0));
  return out;
}
