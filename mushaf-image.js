// © 2026 F A FS — Bayyin (بيّن). All rights reserved. See LICENSE.
//
// The printed safha as ONE PICTURE (an SVG), like the printed-mushaf apps: every
// line is drawn at the print's exact width, so no line can re-flow, no word can
// slide under the frame and the border can never sit on a letter. The phone's own
// pinch-zoom enlarges the page as a printed page is enlarged.
//
// The frame is drawn FIRST and the words after it, so a line can never end up
// under a border. The ayaat are the same words the app already has; not one
// letter is changed, moved to another aya, or left out.

import { SURAHS } from './surahs.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(text) {
  return String(text === undefined || text === null ? '' : text).replace(
    /[&<>"']/g,
    (ch) => ESCAPES[ch]
  );
}

const DIGITS = '٠١٢٣٤٥٦٧٨٩';

function arDigits(value) {
  return String(value).replace(/[0-9]/g, (digit) => DIGITS[Number(digit)]);
}

// The picture's own size: one printed safha, the same on every phone (the viewBox
// is scaled to the screen, so the page is a picture and never a flow of text).
const W = 660;
const PAD = 28;
const HEAD = 46;
const LINE = 44;
const FOOT = 32;
const FONT = 26;
const FAMILY = "'Amiri Quran', 'Amiri', 'Scheherazade New', serif";

/**
 * The whole safha as an SVG string.
 *
 * @param {{mushaf: string, number: number, verses: Array, lens: number[]}} page
 *   `verses` is what the app already shows (surah, aya, words, basmala) and
 *   `lens` how many words each printed line carries, top to bottom.
 */
export function pageSvg(page) {
  const mushaf = page && page.mushaf === 'indopak' ? 'indopak' : 'madani';
  const number = Number(page && page.number) || 1;
  const lens = Array.isArray(page && page.lens) ? page.lens : [];
  const verses = Array.isArray(page && page.verses) ? page.verses : [];

  const outer = mushaf === 'indopak' ? '#1f56a3' : '#1f7a4d';
  const inner = mushaf === 'indopak' ? '#1f7a4d' : '#1f56a3';

  // One row of the page: a word of an aya, with the aya's number after its last
  // word, and a basmala on a line of its own where a surah begins.
  const flat = [];
  for (const verse of verses) {
    if (!verse || !Array.isArray(verse.words) || !verse.words.length) continue;
    if (verse.aya === 1 && verse.surah !== 1 && verse.basmala) {
      flat.push({ key: `basmala-${verse.surah}`, basmala: String(verse.basmala) });
    }
    verse.words.forEach((word, index) => {
      flat.push({
        key: `w-${verse.surah}-${verse.aya}-${index}`,
        text: String(word),
        last: index === verse.words.length - 1,
        aya: verse.aya,
      });
    });
  }

  // The printed lines: `lens` says how many words a line holds (basmala rows are
  // drawn on a line of their own and are not counted by `lens`). If the counts do
  // not add up, the words are simply kept in order on the lines that remain —
  // not one word is dropped.
  const lines = [];
  let buffer = [];
  let left = 0;
  const counts = lens.filter((count) => Number(count) > 0).map((count) => Number(count));
  let index = 0;
  const flush = () => {
    if (buffer.length) lines.push({ words: buffer });
    buffer = [];
  };
  for (const item of flat) {
    if (item.basmala) {
      flush();
      lines.push({ basmala: item.basmala, words: [] });
      continue;
    }
    if (index >= counts.length) {
      buffer.push(item);
      continue;
    }
    if (left === 0) left = Math.max(1, counts[index]);
    buffer.push(item);
    left -= 1;
    if (left === 0) {
      index += 1;
      flush();
    }
  }
  flush();

  const height = HEAD + Math.max(1, lines.length) * LINE + FOOT;
  const width = W;
  const parts = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="mushaf-svg" role="img" aria-label="Safha ${number}">`
  );
  // paper first
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`);
  // the printed frame, under the words: a coloured ring and a thin inner line
  parts.push(
    `<rect x="5" y="5" width="${width - 10}" height="${height - 10}" fill="none" stroke="${outer}" stroke-width="3"/>`
  );
  parts.push(
    `<rect x="17" y="17" width="${width - 34}" height="${height - 34}" fill="none" stroke="${inner}" stroke-width="2"/>`
  );

  // header: the surah on the right, the safha number in the middle (as printed)
  const first = verses[0];
  const surah = first ? SURAHS[first.surah - 1] : null;
  const name = surah ? surah.arabic || surah.latin || '' : '';
  if (name) {
    parts.push(
      `<text x="${width - PAD}" y="41" text-anchor="end" font-size="18" font-family="${FAMILY}" fill="#000" direction="rtl">${esc(name)}</text>`
    );
  }
  parts.push(
    `<text x="${width / 2}" y="41" text-anchor="middle" font-size="18" font-family="${FAMILY}" fill="${outer}">${arDigits(number)}</text>`
  );

  // the ayaat: each line is drawn at exactly the inside width, with only the
  // spaces stretched (`lengthAdjust="spacing"`), so not a letter is distorted,
  // no word leaves the frame and no aya number is cut off.
  const innerWidth = width - PAD * 2;
  lines.forEach((line, row) => {
    const y = HEAD + Math.round((row + 0.78) * LINE);
    if (!line.basmala) {
      const text = line.words
        .map((item) => (item.last ? `${item.text} ${arDigits(item.aya)}` : item.text))
        .join(' ');
      parts.push(
        `<text x="${width - PAD}" y="${y}" text-anchor="end" textLength="${innerWidth}" lengthAdjust="spacing" font-size="${FONT}" font-family="${FAMILY}" fill="#000" direction="rtl">${esc(text)}</text>`
      );
      return;
    }
    // The basmala sits centred on its own line, as the print has it.
    parts.push(
      `<text x="${width / 2}" y="${y}" text-anchor="middle" font-size="${FONT}" font-family="${FAMILY}" fill="#000" direction="rtl">${esc(line.basmala)}</text>`
    );
  });

  parts.push('</svg>');
  return parts.join('');
}
