/* v2.0.0 - OSTLTJ 默想筆記儲存分享與進度備份匯出／匯入模組（自 app.js 拆分） */

import {
  STORAGE_KEYS,
  safeSetItem,
  safeSetJson,
  buildBackupPayload,
  parseAndValidateBackup
} from './storage.js';
import { getTodayLocalDateStr } from './date-utils.js';
import { formatNoteForShare } from './scripture.js';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function createExportHandler(dom) {
  return function handleExport() {
    const payload = buildBackupPayload(getTodayLocalDateStr());
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `OSTLTJ_Backup_${getTodayLocalDateStr()}.json`);
    dom.settingsMenu.classList.add('hidden');
  };
}

export function createImportHandler(dom) {
  return function handleImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    dom.settingsMenu.classList.add('hidden');
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const normalized = parseAndValidateBackup(e.target?.result, file.size);
        if (normalized.startDate) safeSetItem(STORAGE_KEYS.START_DATE, normalized.startDate);
        if (normalized.ttsRate) safeSetItem(STORAGE_KEYS.TTS_RATE, normalized.ttsRate);
        if (normalized.ttsVoiceName) safeSetItem(STORAGE_KEYS.TTS_VOICE_NAME, normalized.ttsVoiceName);
        safeSetJson(STORAGE_KEYS.READ_PROGRESS, normalized.readProgress);
        safeSetJson(STORAGE_KEYS.REST_DAYS, normalized.restDays);
        safeSetJson(STORAGE_KEYS.MEDITATION_NOTES, normalized.meditationNotes);
        safeSetItem(STORAGE_KEYS.TOUR_COMPLETED, 'true');
        alert('🎉 匯入成功！系統即將重新載入以套用您的設定與進度。');
        window.location.reload();
      } catch (err) {
        alert(`❌ ${err.message}`);
      }
    };
    reader.readAsText(file);
  };
}

export function bindNoteEvents({ dom, state, resetSaveNoteBtn, markSaveNoteDone }) {
  dom.meditationNoteInput.addEventListener('input', resetSaveNoteBtn);
  dom.saveNoteBtn.addEventListener('click', () => {
    state.meditationNotes[state.currentDay] = dom.meditationNoteInput.value;
    safeSetJson(STORAGE_KEYS.MEDITATION_NOTES, state.meditationNotes);
    markSaveNoteDone();
  });

  dom.shareNoteBtn.addEventListener('click', async () => {
    const val = dom.meditationNoteInput.value.trim();
    if (val) {
      state.meditationNotes[state.currentDay] = val;
      safeSetJson(STORAGE_KEYS.MEDITATION_NOTES, state.meditationNotes);
      markSaveNoteDone();
    } else {
      delete state.meditationNotes[state.currentDay];
      safeSetJson(STORAGE_KEYS.MEDITATION_NOTES, state.meditationNotes);
      alert('您今天尚未填寫筆記喔！');
      return;
    }
    const shareText = formatNoteForShare(state.bibleData, state.rcuvIndex, state.currentDay, val);
    if (navigator.share) {
      try { await navigator.share({ text: shareText }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      alert('已複製到剪貼簿');
    } catch {
      alert('複製失敗，您的裝置不支援自動複製。');
    }
  });

  dom.shareAllNotesBtn.addEventListener('click', async () => {
    const blocks = Object.keys(state.meditationNotes).map(Number).sort((a, b) => a - b)
      .filter((d) => (state.meditationNotes[d] || '').trim())
      .map((d) => formatNoteForShare(state.bibleData, state.rcuvIndex, d, state.meditationNotes[d].trim()));
    if (blocks.length === 0) {
      alert('您目前還沒有寫下任何筆記喔！');
      return;
    }
    const blob = new Blob([blocks.join('\n\n----------------------------------------\n\n')], { type: 'text/plain;charset=utf-8' });
    const file = new File([blob], `Meditation_Notes_${getTodayLocalDateStr()}.txt`, { type: 'text/plain' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '我的默想筆記', text: '這是我這陣子的讀經默想筆記' });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    downloadBlob(blob, `Meditation_Notes_${getTodayLocalDateStr()}.txt`);
  });
}
