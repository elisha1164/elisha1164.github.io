/* v2.0.1 - 同步版號至 v2.0.1（搭配 3 欄翻譯 CSV 與 data-loader.js 更新） */

export const APP_VERSION = 'v2.0.1';
const BACKUP_APP_ID = 'OSTLTJ';
const BACKUP_SCHEMA_VERSION = 2;
const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const STORAGE_KEYS = {
  START_DATE: 'ostltj_start_date',
  READ_PROGRESS: 'ostltj_read_progress',
  REST_DAYS: 'ostltj_rest_days',
  MEDITATION_NOTES: 'ostltj_meditation_notes',
  TTS_RATE: 'ostltj_tts_rate',
  TTS_VOICE_NAME: 'ostltj_tts_voice_name',
  TOUR_COMPLETED: 'ostltj_tour_completed',
  INSTALL_PROMPT_SHOWN: 'ostltj_install_prompt_shown',
  CONGRATS_SHOWN: 'ostltj_congrats_shown',
  INAPP_BANNER_DISMISSED: 'ostltj_inapp_banner_dismissed',
  MIGRATED_V2: 'ostltj_migrated_v2'
};

const LEGACY_KEY_MAP = [
  ['gemini_start_date', STORAGE_KEYS.START_DATE],
  ['gemini_read_progress', STORAGE_KEYS.READ_PROGRESS],
  ['gemini_rest_days', STORAGE_KEYS.REST_DAYS],
  ['gemini_meditation_notes', STORAGE_KEYS.MEDITATION_NOTES],
  ['tts_rate', STORAGE_KEYS.TTS_RATE],
  ['tts_voice_name', STORAGE_KEYS.TTS_VOICE_NAME],
  ['tour_completed', STORAGE_KEYS.TOUR_COMPLETED],
  ['install_prompt_shown', STORAGE_KEYS.INSTALL_PROMPT_SHOWN],
  ['congrats_shown', STORAGE_KEYS.CONGRATS_SHOWN]
];

export function safeGetItem(key, fallback = '') {
  try {
    const val = window.localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function safeSetItem(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveItem(key) {
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function safeGetJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

export function safeSetJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function migrateLegacyStorage() {
  if (safeGetItem(STORAGE_KEYS.MIGRATED_V2) === '1') return;
  for (const [legacyKey, nextKey] of LEGACY_KEY_MAP) {
    try {
      const existingNext = window.localStorage.getItem(nextKey);
      if (existingNext !== null) continue;
      const legacyVal = window.localStorage.getItem(legacyKey);
      if (legacyVal !== null) {
        window.localStorage.setItem(nextKey, legacyVal);
      }
    } catch {
      // 無痕或儲存受限時略過遷移
    }
  }
  safeSetItem(STORAGE_KEYS.MIGRATED_V2, '1');
}

export function clearAppStorage(keepNotes) {
  const keys = [
    STORAGE_KEYS.READ_PROGRESS,
    STORAGE_KEYS.START_DATE,
    STORAGE_KEYS.REST_DAYS,
    STORAGE_KEYS.TTS_RATE,
    STORAGE_KEYS.TTS_VOICE_NAME,
    STORAGE_KEYS.TOUR_COMPLETED,
    STORAGE_KEYS.INSTALL_PROMPT_SHOWN,
    STORAGE_KEYS.CONGRATS_SHOWN
  ];
  if (!keepNotes) {
    keys.push(STORAGE_KEYS.MEDITATION_NOTES);
  }
  keys.forEach((k) => safeRemoveItem(k));
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      await navigator.storage.persist();
    }
  } catch {
    // 瀏覽器不支援或拒絕時靜默忽略
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeDict(raw, valueCheck) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const dayNum = Number(key);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 358) continue;
    if (valueCheck(raw[key])) {
      out[String(dayNum)] = raw[key];
    }
  }
  return out;
}

function parseMaybeJsonObject(val) {
  if (isPlainObject(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return isPlainObject(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function parseMaybeRestDays(val) {
  let arr = val;
  if (typeof val === 'string') {
    try {
      arr = JSON.parse(val);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const unique = new Set();
  for (const item of arr) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 6) unique.add(n);
    if (unique.size >= 2) break;
  }
  return Array.from(unique);
}

export function buildBackupPayload(todayIsoLocal) {
  return {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: todayIsoLocal,
    data: {
      startDate: safeGetItem(STORAGE_KEYS.START_DATE, ''),
      ttsRate: safeGetItem(STORAGE_KEYS.TTS_RATE, '1.0'),
      ttsVoiceName: safeGetItem(STORAGE_KEYS.TTS_VOICE_NAME, ''),
      readProgress: safeGetJson(STORAGE_KEYS.READ_PROGRESS, {}),
      restDays: safeGetJson(STORAGE_KEYS.REST_DAYS, []),
      meditationNotes: safeGetJson(STORAGE_KEYS.MEDITATION_NOTES, {})
    }
  };
}

export function parseAndValidateBackup(rawText, fileSize) {
  if (typeof fileSize === 'number' && fileSize > MAX_BACKUP_BYTES) {
    throw new Error('這個備份檔案太大，無法讀取，請確認是否選錯檔案。');
  }
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').replace(/[\u200B-\u200D]/g, '');
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('匯入失敗：檔案內容無法辨識，請選擇先前由本工具匯出的備份檔。');
  }
  if (!isPlainObject(parsed)) {
    throw new Error('匯入失敗：檔案格式不符，請選擇先前匯出的備份檔。');
  }

  const isV2 = parsed.app === BACKUP_APP_ID && isPlainObject(parsed.data);
  const src = isV2 ? parsed.data : parsed;
  const legacyCoreKeys = ['gemini_start_date', 'gemini_read_progress', 'gemini_rest_days', 'gemini_meditation_notes'];
  const hasLegacyMarker = legacyCoreKeys.some((k) => Object.prototype.hasOwnProperty.call(src, k));
  if (!isV2 && !hasLegacyMarker) {
    throw new Error('匯入失敗：這似乎不是「指向耶穌的大故事」的備份檔，已取消覆寫以保護您的資料。');
  }

  const startDateRaw = isV2 ? src.startDate : src.gemini_start_date;
  const startDate = typeof startDateRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDateRaw) ? startDateRaw : '';
  const rateRaw = isV2 ? src.ttsRate : src.tts_rate;
  const allowedRates = new Set(['0.8', '1.0', '1.2', '1.5']);
  const ttsRate = allowedRates.has(String(rateRaw)) ? String(rateRaw) : '';
  const voiceRaw = isV2 ? src.ttsVoiceName : src.tts_voice_name;
  const ttsVoiceName = typeof voiceRaw === 'string' ? voiceRaw.slice(0, 120) : '';

  const readProgressRaw = parseMaybeJsonObject(isV2 ? src.readProgress : src.gemini_read_progress);
  const notesRaw = parseMaybeJsonObject(isV2 ? src.meditationNotes : src.gemini_meditation_notes);

  return {
    startDate,
    ttsRate,
    ttsVoiceName,
    readProgress: sanitizeDict(readProgressRaw, (v) => typeof v === 'boolean'),
    restDays: parseMaybeRestDays(isV2 ? src.restDays : src.gemini_rest_days),
    meditationNotes: sanitizeDict(notesRaw, (v) => typeof v === 'string')
  };
}
