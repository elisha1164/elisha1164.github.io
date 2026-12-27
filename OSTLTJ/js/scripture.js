/* v2.0.0 - OSTLTJ 經文擷取與安全 DOM 渲染（零 innerHTML、事件委派註釋、共用經文收集） */

import { cleanString } from './data-loader.js';

export function getDailyProgressText(bibleData, day) {
  const data = bibleData[day];
  if (!data) return '';
  const formattedChapters = data.chapters ? data.chapters.replace(/-/g, ' 到 ') : '';
  const chapterUnit = data.book === '詩篇' ? '篇' : '章';
  let chapStr = formattedChapters ? ` ${formattedChapters} ${chapterUnit}` : '';
  if (cleanString(data.book) === '約翰二、三書') chapStr = '';

  let psalmStr = '';
  if (data.psalms) {
    if (data.psalms.includes(':')) {
      const [pChap, pVerse] = data.psalms.split(':');
      psalmStr = `、詩篇 ${pChap} 篇 ${pVerse.replace(/-/g, ' 到 ')} 節`;
    } else {
      psalmStr = `、詩篇 ${data.psalms.replace(/-/g, ' 到 ')} 篇`;
    }
  }
  return `${data.book}${chapStr}${psalmStr}`;
}

function appendChapterVerses(target, rcuvIndex, bookName, ranges) {
  if (!bookName || !rcuvIndex[bookName]) return;
  for (const tc of ranges) {
    const chapterData = rcuvIndex[bookName][tc.ch];
    if (!chapterData) continue;
    const verseKeys = Object.keys(chapterData).map(Number).sort((a, b) => a - b);
    for (const vNum of verseKeys) {
      if (tc.vStart !== null && tc.vEnd !== null && (vNum < tc.vStart || vNum > tc.vEnd)) {
        continue;
      }
      target.push({ b: bookName, c: tc.ch, v: String(vNum), t: chapterData[String(vNum)] || '' });
    }
  }
}

function collectDayVerses(data, rcuvIndex) {
  const mainV = [];
  const psalmV = [];
  if (!data || !rcuvIndex || Object.keys(rcuvIndex).length === 0) {
    return { mainV, psalmV, combined: [] };
  }

  const bookClean = cleanString(data.book);
  const targetBooks = bookClean === '約翰二、三書' ? ['約翰二書', '約翰三書'] : [bookClean];
  for (const bookName of targetBooks) {
    appendChapterVerses(mainV, rcuvIndex, bookName, data.parsedChapters || []);
  }
  appendChapterVerses(psalmV, rcuvIndex, '詩篇', data.parsedPsalms || []);

  const seen = new Set();
  const combined = [];
  for (const row of [...mainV, ...psalmV]) {
    const key = `${row.b}-${row.c}-${row.v}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(row);
  }
  return { mainV, psalmV, combined };
}

function appendTextWithFootnotes(parent, rawText) {
  const text = rawText || '';
  const regex = /\?註：(.*?)\?/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'footnote-trigger';
    btn.dataset.footnote = `註：${match[1]}`;
    btn.title = '點擊查看註釋';
    btn.setAttribute('aria-label', '查看經文註釋');
    btn.textContent = '📝';
    parent.appendChild(btn);
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

export function renderScripture(container, data, rcuvIndex, esvIndex, isEsvVisible) {
  container.textContent = '';
  if (!rcuvIndex || Object.keys(rcuvIndex).length === 0) {
    const p = document.createElement('p');
    p.className = 'scripture-empty';
    p.textContent = '無法載入聖經經文資料，請檢查網路連線或稍後重試。';
    container.appendChild(p);
    return;
  }

  const { combined } = collectDayVerses(data, rcuvIndex);
  if (combined.length === 0) {
    const p = document.createElement('p');
    p.className = 'scripture-empty';
    p.textContent = '找不到符合今日進度的經文。';
    container.appendChild(p);
    return;
  }

  const frag = document.createDocumentFragment();
  let curBook = '';
  let curChap = '';
  let isFirst = true;

  for (const row of combined) {
    if (row.b !== curBook || row.c !== curChap) {
      const h5 = document.createElement('h5');
      h5.className = isFirst ? 'scripture-heading' : 'scripture-heading scripture-heading-spaced';
      h5.textContent = `${row.b} 第${row.c}${row.b === '詩篇' ? '篇' : '章'}`;
      frag.appendChild(h5);
      curBook = row.b;
      curChap = row.c;
      isFirst = false;
    }

    const rowEl = document.createElement('div');
    rowEl.className = 'verse-row';

    const numEl = document.createElement('strong');
    numEl.className = 'verse-num';
    numEl.textContent = row.v;

    const colEl = document.createElement('div');
    colEl.className = 'verse-content';

    const zhEl = document.createElement('span');
    zhEl.className = 'verse-zh';
    appendTextWithFootnotes(zhEl, row.t);
    colEl.appendChild(zhEl);

    const esvText = esvIndex && esvIndex[row.b] && esvIndex[row.b][row.c] ? esvIndex[row.b][row.c][row.v] : '';
    if (esvText) {
      const esvEl = document.createElement('span');
      esvEl.className = isEsvVisible ? 'esv-verse' : 'esv-verse hidden';
      esvEl.textContent = esvText;
      colEl.appendChild(esvEl);
    }

    rowEl.appendChild(numEl);
    rowEl.appendChild(colEl);
    frag.appendChild(rowEl);
  }

  container.appendChild(frag);
}

function formatVerseExcerpt(verses) {
  if (!verses || verses.length === 0) return '';
  const cleanVerse = (t) => (t || '').replace(/\?註：.*?\?/g, '').trim();
  let first = cleanVerse(verses[0].t);
  if (first.length > 15) first = first.slice(0, 15);
  let last = cleanVerse(verses[verses.length - 1].t);
  if (last.length > 15) last = last.slice(last.length - 15);
  return `${first}…${last}`;
}

export function formatNoteForShare(bibleData, rcuvIndex, day, noteText) {
  const data = bibleData[day];
  if (!data || !rcuvIndex || Object.keys(rcuvIndex).length === 0) {
    return `第${day}天\n\n進度：${getDailyProgressText(bibleData, day)}\n\n默想筆記：\n${noteText}`;
  }

  const { mainV, psalmV } = collectDayVerses(data, rcuvIndex);
  const formattedChapters = data.chapters ? data.chapters.replace(/-/g, ' 到 ') : '';
  const chapterUnit = data.book === '詩篇' ? '篇' : '章';
  const chapStr = cleanString(data.book) === '約翰二、三書' ? '' : (formattedChapters ? ` ${formattedChapters} ${chapterUnit}` : '');
  const mainTitle = `${data.book}${chapStr}`;

  let mainSection = `${mainTitle}：`;
  if (mainV.length > 0) mainSection += `\n${formatVerseExcerpt(mainV)}`;

  let psalmSection = '';
  if (data.psalms && psalmV.length > 0) {
    const pTitle = data.psalms.includes(':')
      ? `詩篇 ${data.psalms.split(':')[0]} 篇 ${data.psalms.split(':')[1].replace(/-/g, ' 到 ')} 節`
      : `詩篇 ${data.psalms.replace(/-/g, ' 到 ')} 篇`;
    psalmSection = `\n\n${pTitle}：\n${formatVerseExcerpt(psalmV)}`;
  }

  return `第${day}天\n\n${mainSection}${psalmSection}\n\n默想筆記：\n${noteText}`;
}
