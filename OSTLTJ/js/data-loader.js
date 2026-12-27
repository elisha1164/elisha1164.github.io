/* v2.0.1 - 移除啟發式反思問題正則切分，改直接讀取 CSV 的 Reflection_Questions 獨立欄位 */

import { parseCsv } from './csv.js';

let cachedEsvIndex = null;
let esvInFlightPromise = null;

export function cleanString(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[\s\uFEFF\u200B-\u200D\r\n]/g, '');
}

function parseChaptersWithVerses(chaptersStr) {
  if (!chaptersStr) return [];
  const cleanStr = cleanString(chaptersStr).replace(/到/g, '-');
  if (!cleanStr) return [];

  const results = [];
  for (const part of cleanStr.split(',')) {
    let vStart = null;
    let vEnd = null;
    let chapterPart = part;

    if (chapterPart.includes(':')) {
      const [chToken, verseToken] = chapterPart.split(':');
      chapterPart = chToken;
      if (verseToken && verseToken.includes('-')) {
        const [vs, ve] = verseToken.split('-');
        vStart = parseInt(vs, 10);
        vEnd = parseInt(ve, 10);
      } else if (verseToken) {
        vStart = parseInt(verseToken, 10);
        vEnd = vStart;
      }
    }

    if (chapterPart.includes('-')) {
      const [startStr, endStr] = chapterPart.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      for (let i = start; i <= end; i++) {
        if (!Number.isNaN(i)) results.push({ ch: String(i), vStart, vEnd });
      }
    } else {
      const num = parseInt(chapterPart, 10);
      if (!Number.isNaN(num)) results.push({ ch: String(num), vStart, vEnd });
    }
  }
  return results;
}

async function fetchCsv(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
    } catch {
      return new TextDecoder('big5').decode(buf).replace(/^\uFEFF/, '');
    }
  } catch {
    return null;
  }
}

async function fetchJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function buildVideoMap(videoStr, headerTransform) {
  const map = {};
  if (!videoStr) return map;
  for (const row of parseCsv(videoStr, headerTransform)) {
    const day = parseInt(row.day, 10);
    if (Number.isNaN(day)) continue;
    map[day] = {
      enTitle: row.en_title || '',
      enLink: row.en_youtubelink || '',
      chTitle: row.ch_title || '',
      chLink: row.ch_youtubelink || '',
      laozhangNote: row['老張批註'] || ''
    };
  }
  return map;
}

function buildBibleDataMap(metaRows, transRows) {
  const bibleData = {};
  let currentBook = '';
  for (const row of metaRows) {
    const day = parseInt(row.day, 10);
    if (Number.isNaN(day)) continue;
    if (cleanString(row.book)) currentBook = (row.book || '').trim();
    bibleData[day] = {
      book: currentBook,
      chapters: row.chapters || '',
      psalms: row.psalms || '',
      parsedChapters: parseChaptersWithVerses(row.chapters),
      parsedPsalms: parseChaptersWithVerses(row.psalms),
      contentCh: { main: '', questions: '' }
    };
  }
  for (const row of transRows) {
    const day = parseInt(row.day, 10);
    if (!Number.isNaN(day) && bibleData[day]) {
      bibleData[day].contentCh = {
        main: (row.chinese_translation || '').trim(),
        questions: (row.reflection_questions || '').trim()
      };
    }
  }
  return bibleData;
}

export async function loadCoreData() {
  const [metaStr, transStr, rcuvJsonData, videoStr] = await Promise.all([
    fetchCsv('./bible_metadata.csv'),
    fetchCsv('./bible_reading_plan_translated.csv'),
    fetchJson('../cuv2010.json'),
    fetchCsv('./bible_reading_plan_videos.csv')
  ]);
  if (!metaStr || !transStr) {
    throw new Error('無法載入每日讀經內容，請確認網路連線後重新嘗試。');
  }

  const headerTransform = (h) => cleanString(h).toLowerCase();
  const metaRows = parseCsv(metaStr, headerTransform);
  const transRows = parseCsv(transStr, headerTransform);

  return {
    bibleData: buildBibleDataMap(metaRows, transRows),
    rcuvIndex: rcuvJsonData || {},
    videoData: buildVideoMap(videoStr, headerTransform)
  };
}

export function getCachedEsvIndex() {
  return cachedEsvIndex;
}

export async function loadEsvData() {
  if (cachedEsvIndex) return cachedEsvIndex;
  if (esvInFlightPromise) return esvInFlightPromise;

  esvInFlightPromise = (async () => {
    const data = await fetchJson('../esv2025.json');
    if (!data) {
      throw new Error('目前無法載入英文對照經文，請連線後再試一次。');
    }
    cachedEsvIndex = data;
    return data;
  })().finally(() => {
    esvInFlightPromise = null;
  });

  return esvInFlightPromise;
}
