/* v2.0.0 - OSTLTJ 跨平台穩定語音朗讀引擎（<=250 字智慧切段、自然聲線評分、離線本機降級、防 GC、世代序號與 pagehide 清理） */

const MAX_CHUNK_CHARS = 250;
const DEBOUNCE_MS = 300;
const HIGH_QUALITY_KEYWORDS = [
  ['hsiaochen', 45],
  ['hsiaoyu', 42],
  ['online (natural)', 40],
  ['natural', 35],
  ['neural', 35],
  ['enhanced', 30],
  ['premium', 30],
  ['wavenet', 28],
  ['siri', 26],
  ['google', 20],
  ['online', 12]
];

function isChineseVoice(voice) {
  const lang = (voice.lang || '').toLowerCase();
  const name = (voice.name || '').toLowerCase();
  return lang.includes('zh') || lang.includes('cmn') || name.includes('chinese') || name.includes('國語') || name.includes('中文');
}

function scoreVoice(voice) {
  const lang = (voice.lang || '').toLowerCase();
  const name = (voice.name || '').toLowerCase();
  let score = 0;
  if (lang.includes('zh-tw') || lang.includes('cmn-hant-tw') || name.includes('taiwan') || name.includes('國語')) score += 100;
  else if (lang.includes('hant') || lang.includes('zh-hk')) score += 50;
  else if (lang.includes('zh') || lang.includes('cmn')) score += 20;

  for (const [kw, pts] of HIGH_QUALITY_KEYWORDS) {
    if (name.includes(kw)) score += pts;
  }
  if (voice.localService === true) score += 8;
  return score;
}

function pickOfflineVoice(voices) {
  const local = voices.filter((v) => v.localService === true);
  return local.length > 0 ? local[0] : null;
}

function sanitizeTextForSpeech(text) {
  return String(text || '')
    .replace(/[📝📖🎬🤔✍️💡☕🎉🚀✅❌⚠️]/g, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\*\*|__|\x60/g, '')
    .replace(/\*/g, '')
    .replace(/\s+\n/g, '\n')
    .trim();
}

function splitLongClause(clause, maxLen) {
  const pieces = [];
  let remaining = clause.trim();
  while (remaining.length > maxLen) {
    let cut = maxLen;
    const windowStr = remaining.slice(0, maxLen + 1);
    const punctIdx = Math.max(
      windowStr.lastIndexOf('，'),
      windowStr.lastIndexOf('、'),
      windowStr.lastIndexOf(','),
      windowStr.lastIndexOf(';'),
      windowStr.lastIndexOf(' ')
    );
    if (punctIdx >= Math.floor(maxLen * 0.4)) {
      cut = punctIdx + 1;
    }
    const piece = remaining.slice(0, cut).trim();
    if (piece) pieces.push(piece);
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) pieces.push(remaining);
  return pieces;
}

function splitSpeechChunks(rawText, maxLen = MAX_CHUNK_CHARS) {
  const text = sanitizeTextForSpeech(rawText);
  if (!text) return [];

  const rawParts = [];
  const regex = /[^。！？；.!?;\n]+[。！？；.!?;\n]*/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const trimmed = match[0].trim();
    if (!trimmed) continue;
    const startIndex = match.index + match[0].indexOf(trimmed);
    if (trimmed.length > maxLen) {
      let offset = 0;
      for (const sub of splitLongClause(trimmed, maxLen)) {
        rawParts.push({ text: sub, startIndex: startIndex + offset });
        offset += sub.length;
      }
    } else {
      rawParts.push({ text: trimmed, startIndex });
    }
  }
  if (rawParts.length === 0) {
    for (const sub of splitLongClause(text, maxLen)) {
      rawParts.push({ text: sub, startIndex: 0 });
    }
  }

  const chunks = [];
  let currText = '';
  let currStart = 0;
  for (const part of rawParts) {
    if (currText && currText.length + part.text.length + 1 > maxLen) {
      chunks.push({ text: currText, startIndex: currStart });
      currText = part.text;
      currStart = part.startIndex;
    } else {
      if (!currText) currStart = part.startIndex;
      currText = currText ? `${currText} ${part.text}` : part.text;
    }
  }
  if (currText) chunks.push({ text: currText, startIndex: currStart });
  return chunks;
}

export function createTtsController(options) {
  const {
    voiceSelector,
    rateSelector,
    scriptureContainer,
    getSavedVoiceName,
    onUiChange,
    onErrorMessage
  } = options;

  const synth = window.speechSynthesis || null;
  let voices = [];
  let wakeLock = null;
  let currentUtterance = null;
  let state = null;
  let sessionId = 0;
  let debounceTimer = null;
  let isPlayingAll = false;
  let playAllQueue = [];

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (!wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      wakeLock = null;
    }
  }

  function releaseWakeLock() {
    if (!wakeLock) return;
    const lock = wakeLock;
    wakeLock = null;
    lock.release().catch(() => {});
  }

  function populateVoiceList() {
    if (!synth || !voiceSelector) return;
    const allVoices = synth.getVoices() || [];
    voices = allVoices.filter(isChineseVoice).sort((a, b) => scoreVoice(b) - scoreVoice(a));

    voiceSelector.textContent = '';
    if (voices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '(系統無可用中文語音)';
      voiceSelector.appendChild(opt);
      return;
    }

    const savedName = getSavedVoiceName();
    voices.forEach((voice, i) => {
      const opt = document.createElement('option');
      const label = voice.name.replace('Microsoft ', '').replace('Google ', '');
      opt.textContent = voice.localService ? `${label}（離線）` : label;
      opt.value = String(i);
      if (savedName ? voice.name === savedName : i === 0) {
        opt.selected = true;
      }
      voiceSelector.appendChild(opt);
    });
  }

  function resolveVoice(forceOffline) {
    const selectedIdx = Number(voiceSelector ? voiceSelector.value : -1);
    const chosen = Number.isInteger(selectedIdx) && voices[selectedIdx] ? voices[selectedIdx] : voices[0] || null;
    const offline = forceOffline || navigator.onLine === false;
    if (offline && (!chosen || chosen.localService === false)) {
      return pickOfflineVoice(voices) || chosen;
    }
    return chosen;
  }

  function scrollScriptureToChunk(mappings, startIndex) {
    if (!mappings || !mappings.length || !scriptureContainer) return;
    const targetMap = mappings.find((m) => startIndex >= m.startIndex && startIndex < m.endIndex);
    if (!targetMap || !targetMap.element) return;
    const containerRect = scriptureContainer.getBoundingClientRect();
    const elRect = targetMap.element.getBoundingClientRect();
    const targetScrollTop = scriptureContainer.scrollTop + (elRect.top - containerRect.top) - 48;
    scriptureContainer.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
  }

  function runQueue(activeSession, forceOfflineFallback = false) {
    if (!synth || !state || state.isPaused || activeSession !== sessionId) return;
    if (state.idx >= state.chunks.length) {
      const finishCb = state.onEnd;
      currentUtterance = null;
      if (finishCb) finishCb();
      return;
    }

    const chunkObj = state.chunks[state.idx];
    const utterance = new SpeechSynthesisUtterance(chunkObj.text);
    currentUtterance = utterance;

    const voice = resolveVoice(forceOfflineFallback);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang || 'zh-TW';
    } else {
      utterance.lang = 'zh-TW';
    }
    utterance.rate = parseFloat(rateSelector ? rateSelector.value : '1.0') || 1.0;

    utterance.onstart = () => {
      if (activeSession !== sessionId || !state || state.isPaused) return;
      scrollScriptureToChunk(state.mappings, chunkObj.startIndex);
    };

    utterance.onend = () => {
      if (activeSession !== sessionId || !state || state.isPaused) return;
      state.idx++;
      runQueue(activeSession, forceOfflineFallback);
    };

    utterance.onerror = (e) => {
      if (activeSession !== sessionId || !state || state.isPaused) return;
      if (e && (e.error === 'canceled' || e.error === 'interrupted')) return;
      if (!forceOfflineFallback && pickOfflineVoice(voices)) {
        runQueue(activeSession, true);
        return;
      }
      if (onErrorMessage) onErrorMessage('語音朗讀暫時中斷，請確認裝置語音設定後再試。');
      state.idx++;
      runQueue(activeSession, forceOfflineFallback);
    };

    try {
      synth.speak(utterance);
    } catch {
      if (onErrorMessage) onErrorMessage('語音朗讀暫時無法啟動，請稍後再試。');
      stop();
    }
  }

  function speakSection({ text, onEnd, mappings = null, section, isGlobal = false, scrollTarget = null }) {
    if (!synth) {
      if (onErrorMessage) onErrorMessage('此瀏覽器不支援語音朗讀功能。');
      return;
    }
    const chunks = splitSpeechChunks(text, MAX_CHUNK_CHARS);
    if (chunks.length === 0) return;

    sessionId++;
    const activeSession = sessionId;
    synth.cancel();
    state = { isPaused: false, chunks, idx: 0, onEnd, mappings, isGlobal, activeSection: section };

    if (isGlobal && scrollTarget) {
      const y = scrollTarget.getBoundingClientRect().top + window.scrollY - 24;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
    requestWakeLock();
    onUiChange(state);
    runQueue(activeSession, false);
  }

  function pause() {
    if (!synth || !state || state.isPaused || debounceTimer) return;
    debounceTimer = setTimeout(() => { debounceTimer = null; }, DEBOUNCE_MS);
    sessionId++;
    state.isPaused = true;
    currentUtterance = null;
    synth.cancel();
    onUiChange(state);
    releaseWakeLock();
  }

  function stop() {
    sessionId++;
    isPlayingAll = false;
    playAllQueue = [];
    currentUtterance = null;
    if (state) state.isPaused = true;
    state = null;
    if (synth) synth.cancel();
    releaseWakeLock();
    onUiChange(null);
  }

  function checkResume(targetSection) {
    if (!state || !state.isPaused) return false;
    if (targetSection !== 'all' && state.activeSection !== targetSection) {
      stop();
      return false;
    }
    sessionId++;
    state.isPaused = false;
    requestWakeLock();
    onUiChange(state);
    runQueue(sessionId, false);
    return true;
  }

  function startPlayAll(tasks, onAllDone) {
    if (tasks.length === 0) {
      stop();
      return;
    }
    isPlayingAll = true;
    playAllQueue = tasks.slice();
    const nextTask = () => {
      if (!isPlayingAll) return;
      if (playAllQueue.length === 0) {
        stop();
        if (onAllDone) onAllDone();
        return;
      }
      const fn = playAllQueue.shift();
      fn(nextTask);
    };
    nextTask();
  }

  function init() {
    if (!synth) return;
    populateVoiceList();
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', populateVoiceList);
    } else if (synth.onvoiceschanged !== undefined) {
      synth.onvoiceschanged = populateVoiceList;
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state && !state.isPaused) {
        requestWakeLock();
      }
    });
    window.addEventListener('pagehide', stop);
  }

  return {
    init,
    getVoices: () => voices,
    speakSection,
    startPlayAll,
    pause,
    stop,
    checkResume
  };
}
