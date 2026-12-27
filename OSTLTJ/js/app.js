/* v2.0.0 - OSTLTJ 主應用協調器（模組化入口、按需載入 ESV、跨日在地重算與安全互動流程） */

import {
  APP_VERSION,
  STORAGE_KEYS,
  safeGetItem,
  safeSetItem,
  safeRemoveItem,
  safeGetJson,
  safeSetJson,
  migrateLegacyStorage,
  requestPersistentStorage
} from './storage.js';
import {
  getTodayLocalDateStr,
  calculateCurrentDay,
  getDateForReadingDay
} from './date-utils.js';
import { cleanString, loadCoreData, loadEsvData, getCachedEsvIndex } from './data-loader.js';
import { getDailyProgressText, renderScripture } from './scripture.js';
import { createTtsController } from './tts.js';
import { startGuidedTour } from './tour.js';
import { createModalController } from './modals.js';
import { createExportHandler, createImportHandler, bindNoteEvents } from './notes-backup.js';
import { initServiceWorkerUpdates } from './sw-register.js';
import {
  getSystemInfo,
  isStandaloneMode,
  isSocialInAppBrowser,
  copyAppUrl,
  openSafeExternal,
  renderInlineError,
  renderLoadError,
  registerGlobalErrorHandlers,
  updateHeaderVisuals
} from './ui.js';

const TOTAL_DAYS = 358;

const state = {
  bibleData: {},
  rcuvIndex: {},
  videoData: {},
  currentDay: 1,
  readProgress: {},
  restDays: [],
  meditationNotes: {},
  activeVideoLang: 'ch',
  isEsvVisible: false,
  isPwaPromptActive: false,
  manualInstallCallback: null,
  pendingNewStartDateStr: null,
  smartRouteTimer: null,
  lastLocalDate: getTodayLocalDateStr()
};

const dom = {};
let tts = null;
let modals = null;
let handleExport = null;
let handleImport = null;

function cacheDom() {
  const ids = [
    'updateBanner', 'updateReloadBtn', 'updateDismissBtn',
    'inAppBanner', 'inAppCopyBtn', 'inAppDismissBtn',
    'statusText', 'settingsBtn', 'settingsMenu', 'voiceSelector', 'rateSelector', 'startDateInput',
    'restDaysBtn', 'shareAllNotesBtn', 'exportBtn', 'importBtn', 'importFileInput',
    'installMenuBtn', 'startTourBtn', 'feedbackBtn', 'resetMenuBtn',
    'readingSection', 'daySelector', 'prevDayBtn', 'nextDayBtn', 'absoluteDateDisplay',
    'titleHeaderBox', 'displayTitle', 'readProgressCheckbox', 'readProgressText',
    'playAllBtn', 'pauseAllBtn', 'stopAllBtn',
    'translatedText', 'toggleOriginalBtn', 'playBtn', 'pauseBtn', 'stopBtn',
    'videoSection', 'videoTitle', 'toggleVideoBtn', 'laozhangNoteSection', 'laozhangNoteText', 'youtubePlayer',
    'toggleEsvBtn', 'playScriptureBtn', 'pauseScriptureBtn', 'stopScriptureBtn', 'scriptureText',
    'reflectionSection', 'reflectionText', 'playReflectionBtn', 'pauseReflectionBtn', 'stopReflectionBtn',
    'meditationSection', 'shareNoteBtn', 'saveNoteBtn', 'meditationNoteInput',
    'footnoteModal', 'footnoteCloseBtn', 'footnoteContent',
    'installPromptModal', 'installPromptBtn', 'installCloseBtn',
    'manualInstallModal', 'manualInstallCloseBtn', 'manualInstallOkBtn',
    'resetConfirmModal', 'exportAndResetBtn', 'confirmResetBtn', 'cancelResetBtn',
    'notesKeepConfirmModal', 'resetKeepNotesBtn', 'resetClearAllBtn', 'cancelNotesKeepBtn',
    'takeBreathBtn', 'takeBreathModal', 'takeBreathConfirmBtn', 'takeBreathCancelBtn',
    'setupWizardModal', 'wizardStepWelcome', 'wizardNewPlanBtn', 'wizardImportBtn',
    'wizardStep1', 'wizardStartDate', 'wizardNextBtn',
    'wizardStep2', 'wizardPaceEverydayBtn', 'wizardPaceRestBtn',
    'wizardStep3', 'wizardEstimatedCompletionText', 'wizardBackBtn', 'wizardFinishBtn',
    'restDaysModal', 'estimatedCompletionText', 'calibrationNotice', 'applyRestDaysBtn', 'cancelRestDaysBtn',
    'congratsModal', 'congratsResetBtn', 'congratsCloseBtn', 'appVersionTag'
  ];
  ids.forEach((id) => { dom[id] = document.getElementById(id); });
  dom.restDaysCheckboxes = document.querySelectorAll('.rest-day-cb');
  dom.wizardRestCheckboxes = document.querySelectorAll('.wizard-rest-cb');
}

function setControlsDisabled(disabled) {
  dom.readingSection.classList.toggle('reading-loading', disabled);
  [dom.daySelector, dom.prevDayBtn, dom.nextDayBtn, dom.readProgressCheckbox, dom.toggleEsvBtn].forEach((el) => {
    if (el) el.disabled = disabled;
  });
}

function updatePlaybackUI(speechState) {
  const groups = [
    { play: dom.playAllBtn, pause: dom.pauseAllBtn, stop: dom.stopAllBtn, def: '一鍵全部朗讀' },
    { play: dom.playBtn, pause: dom.pauseBtn, stop: dom.stopBtn, def: '朗讀' },
    { play: dom.playScriptureBtn, pause: dom.pauseScriptureBtn, stop: dom.stopScriptureBtn, def: '朗讀經文' },
    { play: dom.playReflectionBtn, pause: dom.pauseReflectionBtn, stop: dom.stopReflectionBtn, def: '朗讀問題' }
  ];
  for (const g of groups) {
    g.pause.classList.add('hidden');
    g.stop.classList.add('hidden');
    g.play.classList.remove('hidden');
    g.play.querySelector('.btn-text').textContent = g.def;
  }
  if (!speechState || !speechState.activeSection) return;

  const active = [{ play: dom.playAllBtn, pause: dom.pauseAllBtn, stop: dom.stopAllBtn, resume: speechState.isGlobal ? '繼續全部' : '繼續目前段落' }];
  if (speechState.activeSection === 'content') active.push({ play: dom.playBtn, pause: dom.pauseBtn, stop: dom.stopBtn, resume: '繼續' });
  if (speechState.activeSection === 'scripture') active.push({ play: dom.playScriptureBtn, pause: dom.pauseScriptureBtn, stop: dom.stopScriptureBtn, resume: '繼續' });
  if (speechState.activeSection === 'reflection') active.push({ play: dom.playReflectionBtn, pause: dom.pauseReflectionBtn, stop: dom.stopReflectionBtn, resume: '繼續' });

  for (const g of active) {
    if (speechState.isPaused) {
      g.play.classList.remove('hidden');
      g.play.querySelector('.btn-text').textContent = g.resume;
      g.pause.classList.add('hidden');
      g.stop.classList.remove('hidden');
    } else {
      g.play.classList.add('hidden');
      g.pause.classList.remove('hidden');
      g.stop.classList.remove('hidden');
    }
  }
}

function getSmartTargetDay() {
  let firstUnread = TOTAL_DAYS;
  for (let i = 1; i <= TOTAL_DAYS; i++) {
    if (!state.readProgress[i]) { firstUnread = i; break; }
  }
  const startDate = safeGetItem(STORAGE_KEYS.START_DATE, '');
  if (startDate) {
    const todayIdx = calculateCurrentDay(startDate, state.restDays);
    if (todayIdx !== null && firstUnread > todayIdx) return Math.max(1, firstUnread - 1);
  }
  return firstUnread;
}

function getEarliestUnreadDay() {
  const actualDay = calculateCurrentDay(safeGetItem(STORAGE_KEYS.START_DATE, ''), state.restDays) || TOTAL_DAYS;
  let earliest = actualDay;
  for (let i = 1; i <= actualDay; i++) {
    if (!state.readProgress[i]) { earliest = i; break; }
  }
  return { actualDay, earliest };
}

function checkFallBehind() {
  if (!safeGetItem(STORAGE_KEYS.START_DATE, '') || !safeGetItem(STORAGE_KEYS.TOUR_COMPLETED, '')) return;
  const { actualDay, earliest } = getEarliestUnreadDay();
  dom.takeBreathBtn.classList.toggle('hidden', actualDay - earliest <= 14);
}

function updateVideoSection(vData) {
  state.activeVideoLang = vData && vData.chLink ? 'ch' : 'en';
  if (!vData || (!vData.chLink && !vData.enLink)) {
    dom.youtubePlayer.src = '';
    dom.videoSection.classList.add('hidden');
    dom.toggleVideoBtn.classList.add('hidden');
    dom.laozhangNoteSection.classList.add('hidden');
    return;
  }
  applyVideoLang(vData, state.activeVideoLang);
  dom.videoSection.classList.remove('hidden');
  dom.toggleVideoBtn.classList.toggle('hidden', !(vData.chLink && vData.enLink));
  dom.toggleVideoBtn.textContent = '切換英文版';
  const note = (vData.laozhangNote || '').trim();
  dom.laozhangNoteText.textContent = note;
  dom.laozhangNoteSection.classList.toggle('hidden', !note);
}

function applyVideoLang(vData, lang) {
  if (lang === 'ch' && vData.chLink) {
    dom.youtubePlayer.src = `https://www.youtube.com/embed/${cleanString(vData.chLink)}?rel=0`;
    dom.videoTitle.textContent = vData.chTitle || '輔助影片 (中文)';
  } else if (lang === 'en' && vData.enLink) {
    dom.youtubePlayer.src = `https://www.youtube.com/embed/${cleanString(vData.enLink)}?cc_load_policy=1&hl=zh-TW&cc_lang_pref=zh-TW&rel=0`;
    dom.videoTitle.textContent = vData.enTitle || '輔助影片 (英文附中文字幕)';
  }
}

function resetSaveNoteBtn() {
  dom.saveNoteBtn.textContent = '儲存';
  dom.saveNoteBtn.className = 'btn-sm btn-dark';
}

function markSaveNoteDone() {
  dom.saveNoteBtn.textContent = '✅ 已儲存';
  dom.saveNoteBtn.className = 'btn-sm btn-saved';
}

function changeDay(day) {
  if (day < 1 || day > TOTAL_DAYS) return;
  tts.stop();
  state.currentDay = day;
  dom.daySelector.value = String(day);

  const data = state.bibleData[day];
  if (!data) {
    dom.displayTitle.textContent = `找不到 Day ${day} 的資料`;
    return;
  }

  const isRead = Boolean(state.readProgress[day]);
  dom.readProgressCheckbox.checked = isRead;
  dom.displayTitle.textContent = `今日進度：${getDailyProgressText(state.bibleData, day)}`;
  const startDate = safeGetItem(STORAGE_KEYS.START_DATE, '');
  updateHeaderVisuals(dom, day, isRead, startDate, state.restDays);

  const targetDate = startDate ? getDateForReadingDay(startDate, day, state.restDays) : null;
  if (targetDate) {
    dom.absoluteDateDisplay.textContent = targetDate.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
    dom.absoluteDateDisplay.classList.remove('hidden');
  } else {
    dom.absoluteDateDisplay.classList.add('hidden');
  }

  dom.translatedText.textContent = data.contentCh.main || '此天無引導短文。';
  dom.reflectionText.textContent = data.contentCh.questions || '';
  dom.reflectionSection.classList.toggle('hidden', !data.contentCh.questions);
  updateVideoSection(state.videoData[day]);
  renderScripture(dom.scriptureText, data, state.rcuvIndex, getCachedEsvIndex(), state.isEsvVisible);

  dom.prevDayBtn.disabled = day === 1;
  dom.nextDayBtn.disabled = day === TOTAL_DAYS;
  dom.meditationNoteInput.value = state.meditationNotes[day] || '';
  resetSaveNoteBtn();
  dom.scriptureText.scrollTop = 0;
  dom.translatedText.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function buildScriptureSpeech() {
  let text = '今日經文。\n\n';
  const mappings = [];
  let cursor = text.length;
  dom.scriptureText.querySelectorAll('h5, span.verse-zh').forEach((el) => {
    const scrollTarget = el.tagName === 'SPAN' ? el.closest('.verse-row') : el;
    const line = el.tagName === 'H5' ? `${el.textContent}。\n` : `${el.textContent} `;
    mappings.push({ startIndex: cursor, endIndex: cursor + line.length, element: scrollTarget });
    text += line;
    cursor += line.length;
  });
  return { text, mappings };
}

function bindPlaybackEvents() {
  const playContent = (isGlobal = false, onEnd = tts.stop) => {
    const mainTxt = state.bibleData[state.currentDay]?.contentCh.main || '';
    if (!mainTxt.trim()) return false;
    tts.speakSection({
      text: `${dom.displayTitle.textContent}。 引導短文。\n\n${mainTxt}`,
      onEnd,
      section: 'content',
      isGlobal,
      scrollTarget: dom.titleHeaderBox
    });
    return true;
  };
  const playScripture = (isGlobal = false, onEnd = tts.stop) => {
    const { text, mappings } = buildScriptureSpeech();
    if (mappings.length === 0) return false;
    tts.speakSection({ text, onEnd, mappings, section: 'scripture', isGlobal, scrollTarget: dom.scriptureText.parentElement });
    return true;
  };
  const playReflection = (isGlobal = false, onEnd = tts.stop) => {
    const refTxt = state.bibleData[state.currentDay]?.contentCh.questions || '';
    if (!refTxt.trim()) return false;
    tts.speakSection({ text: `反思問題。\n\n${refTxt}`, onEnd, section: 'reflection', isGlobal, scrollTarget: dom.reflectionSection });
    return true;
  };

  dom.playBtn.addEventListener('click', () => { if (!tts.checkResume('content')) playContent(); });
  dom.playScriptureBtn.addEventListener('click', () => { if (!tts.checkResume('scripture')) playScripture(); });
  dom.playReflectionBtn.addEventListener('click', () => { if (!tts.checkResume('reflection')) playReflection(); });
  [dom.pauseBtn, dom.pauseScriptureBtn, dom.pauseReflectionBtn, dom.pauseAllBtn].forEach((b) => b.addEventListener('click', tts.pause));
  [dom.stopBtn, dom.stopScriptureBtn, dom.stopReflectionBtn, dom.stopAllBtn].forEach((b) => b.addEventListener('click', tts.stop));

  dom.playAllBtn.addEventListener('click', () => {
    if (tts.checkResume('all')) return;
    const tasks = [];
    const data = state.bibleData[state.currentDay];
    const vData = state.videoData[state.currentDay];
    if (data?.contentCh.main.trim()) tasks.push((next) => playContent(true, next));
    if (dom.scriptureText.querySelectorAll('h5, span.verse-zh').length > 0) tasks.push((next) => playScripture(true, next));
    if (data?.contentCh.questions.trim()) tasks.push((next) => playReflection(true, next));
    if (vData && (vData.chLink || vData.enLink)) {
      const note = (vData.laozhangNote || '').trim();
      const promptTxt = note
        ? `今日讀經計畫中的輔助影片還沒有播放，請手動播放並觀賞影片。\n\n老張批註。\n${note}`
        : '今日讀經計畫中的輔助影片還沒有播放，請手動播放並觀賞影片。';
      tasks.push((next) => tts.speakSection({ text: promptTxt, onEnd: next, section: 'video', isGlobal: true, scrollTarget: dom.videoSection }));
    }
    const hasVideo = Boolean(vData && (vData.chLink || vData.enLink));
    tts.startPlayAll(tasks, () => {
      if (!hasVideo && !dom.readProgressCheckbox.checked) {
        dom.readProgressCheckbox.checked = true;
        dom.readProgressCheckbox.dispatchEvent(new Event('change'));
      }
    });
  });
}

async function triggerInstall(onComplete = null) {
  const promptEvt = window.__ostltjDeferredPrompt;
  if (promptEvt) {
    promptEvt.prompt();
    try { await promptEvt.userChoice; } catch {}
    window.__ostltjDeferredPrompt = null;
    if (onComplete) onComplete();
    return;
  }
  state.manualInstallCallback = onComplete;
  dom.manualInstallModal.classList.remove('hidden');
}

function closeManualInstall() {
  dom.manualInstallModal.classList.add('hidden');
  if (state.manualInstallCallback) {
    const cb = state.manualInstallCallback;
    state.manualInstallCallback = null;
    cb();
  }
}

function launchTour() {
  const steps = [
    { title: '👋 歡迎', description: '歡迎來到您的專屬讀經面板！現在讓我們花 1 分鐘快速認識這個介面。' },
    { selector: '#tour-day-selector', title: '日期切換', description: '查看目前的進度天數與預計日期，也可以點擊左右按鈕或直接輸入數字跳轉。' },
    { selector: '#titleHeaderBox', title: '每日讀經進度', description: '這是每天的讀經進度，完成記得打勾唷！閱讀進度只會儲存在這部裝置上。' },
    { selector: '#playAllBtn', title: '🎧 一鍵全部朗讀', description: '點擊這裡，系統會自動接力為您朗讀今天的引導短文、經文與反思問題。' },
    { selector: '#readingGrid', title: '引導短文', description: '搭配引導短文，把當天讀到的經文與整本聖經的大故事彼此串聯。' }
  ];
  if (!dom.videoSection.classList.contains('hidden')) {
    steps.push({ selector: '#videoSection', title: '輔助影片', description: '短短的輔助影片，幫助您抓住經文的重點脈絡。' });
  }
  steps.push({ selector: '#tour-scripture', title: '今日經文', description: '當天的讀經進度加上一篇詩篇，並可點擊「英」切換英文對照。' });
  if (!dom.reflectionSection.classList.contains('hidden')) {
    steps.push({ selector: '#reflectionSection', title: '反思問題', description: '透過幾題反思問題，檢查是否明白今天所讀的內容。' });
  }
  steps.push(
    { selector: '#meditationSection', title: '默想筆記', description: '寫下今天的默想心得或禱告，按下儲存後會保留在這部裝置中。' },
    { selector: '#settingsBtn', title: '進階設定', description: '可修改開始日期、調整放假日、匯出備份或重新觀看導覽。' },
    { title: '🎉 準備出發', description: '導覽結束！願指向耶穌的大故事深深陪伴您的每一天。' }
  );
  startGuidedTour(steps, () => safeSetItem(STORAGE_KEYS.TOUR_COMPLETED, 'true'));
}

function bindSettingsAndInstallEvents() {
  dom.settingsBtn.addEventListener('click', (e) => { e.stopPropagation(); dom.settingsMenu.classList.toggle('hidden'); });
  document.addEventListener('click', (e) => {
    if (!dom.settingsBtn.contains(e.target) && !dom.settingsMenu.contains(e.target)) dom.settingsMenu.classList.add('hidden');
  });
  dom.startDateInput.addEventListener('change', (e) => {
    if (e.target.value) {
      safeSetItem(STORAGE_KEYS.START_DATE, e.target.value);
      const targetDay = calculateCurrentDay(e.target.value, state.restDays);
      if (targetDay !== null && state.bibleData[1]) changeDay(targetDay);
    } else {
      safeRemoveItem(STORAGE_KEYS.START_DATE);
    }
  });
  dom.rateSelector.addEventListener('change', (e) => safeSetItem(STORAGE_KEYS.TTS_RATE, e.target.value));
  dom.voiceSelector.addEventListener('change', (e) => {
    const voice = tts.getVoices()[Number(e.target.value)];
    if (e.target.value !== '' && voice) safeSetItem(STORAGE_KEYS.TTS_VOICE_NAME, voice.name);
  });
  dom.exportBtn.addEventListener('click', handleExport);
  dom.importBtn.addEventListener('click', () => dom.importFileInput.click());
  dom.importFileInput.addEventListener('change', handleImport);
  dom.startTourBtn.addEventListener('click', (e) => { e.stopPropagation(); dom.settingsMenu.classList.add('hidden'); launchTour(); });
  dom.installMenuBtn.addEventListener('click', (e) => { e.stopPropagation(); dom.settingsMenu.classList.add('hidden'); triggerInstall(); });
  dom.feedbackBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.settingsMenu.classList.add('hidden');
    const info = getSystemInfo();
    const params = new URLSearchParams({
      usp: 'pp_url',
      'entry.1108750864': info.os,
      'entry.1445031465': info.browser,
      'entry.845459391': `Day ${state.currentDay}`,
      'entry.1806762203': `指向耶穌的大故事：358 天讀完整本聖經 (${APP_VERSION})`
    });
    openSafeExternal(`https://docs.google.com/forms/d/e/1FAIpQLSemWYS0uB9iC2XqYCrGM41YUc0HfZJNdH83RbHQxaEd2-YV2A/viewform?${params.toString()}`);
  });
  const afterPwaModal = () => {
    if (state.isPwaPromptActive) {
      if (!safeGetItem(STORAGE_KEYS.TOUR_COMPLETED, '')) setTimeout(modals.openSetupWizard, 400);
      state.isPwaPromptActive = false;
    }
  };
  dom.installCloseBtn.addEventListener('click', () => { dom.installPromptModal.classList.add('hidden'); afterPwaModal(); });
  dom.installPromptBtn.addEventListener('click', () => { dom.installPromptModal.classList.add('hidden'); triggerInstall(afterPwaModal); });
  dom.manualInstallCloseBtn.addEventListener('click', closeManualInstall);
  dom.manualInstallOkBtn.addEventListener('click', closeManualInstall);
  dom.manualInstallModal.addEventListener('click', (e) => { if (e.target === dom.manualInstallModal) closeManualInstall(); });
}

function bindReadingEvents() {
  dom.daySelector.addEventListener('change', (e) => changeDay(Math.max(1, Math.min(TOTAL_DAYS, parseInt(e.target.value, 10) || 1))));
  dom.prevDayBtn.addEventListener('click', () => changeDay(state.currentDay - 1));
  dom.nextDayBtn.addEventListener('click', () => changeDay(state.currentDay + 1));
  dom.toggleOriginalBtn.addEventListener('click', () => openSafeExternal(`https://www.bible.com/reading-plans/63058-bibleproject-one-story-that-leads-to-jesus/day/${state.currentDay}`));
  dom.toggleVideoBtn.addEventListener('click', () => {
    const vData = state.videoData[state.currentDay];
    if (!vData) return;
    state.activeVideoLang = state.activeVideoLang === 'ch' ? 'en' : 'ch';
    dom.toggleVideoBtn.textContent = state.activeVideoLang === 'ch' ? '切換英文版' : '切換中文版';
    applyVideoLang(vData, state.activeVideoLang);
  });

  dom.toggleEsvBtn.addEventListener('click', async () => {
    if (!state.isEsvVisible && !getCachedEsvIndex()) {
      dom.toggleEsvBtn.disabled = true;
      dom.toggleEsvBtn.textContent = '...';
      try {
        await loadEsvData();
      } catch (err) {
        dom.toggleEsvBtn.disabled = false;
        dom.toggleEsvBtn.textContent = '英';
        alert(err.message);
        return;
      }
      dom.toggleEsvBtn.disabled = false;
      dom.toggleEsvBtn.textContent = '英';
      state.isEsvVisible = true;
      dom.toggleEsvBtn.classList.add('btn-xs-active');
      renderScripture(dom.scriptureText, state.bibleData[state.currentDay], state.rcuvIndex, getCachedEsvIndex(), true);
      return;
    }
    state.isEsvVisible = !state.isEsvVisible;
    dom.toggleEsvBtn.classList.toggle('btn-xs-active', state.isEsvVisible);
    dom.scriptureText.querySelectorAll('.esv-verse').forEach((el) => el.classList.toggle('hidden', !state.isEsvVisible));
  });

  dom.readProgressCheckbox.addEventListener('change', (e) => {
    state.readProgress[state.currentDay] = e.target.checked;
    safeSetJson(STORAGE_KEYS.READ_PROGRESS, state.readProgress);
    updateHeaderVisuals(dom, state.currentDay, e.target.checked, safeGetItem(STORAGE_KEYS.START_DATE, ''), state.restDays);
    checkFallBehind();
    if (state.smartRouteTimer) clearTimeout(state.smartRouteTimer);
    if (!e.target.checked) return;

    const done = Array.from({ length: TOTAL_DAYS }, (_, i) => i + 1).filter((d) => state.readProgress[d]).length;
    if (done === TOTAL_DAYS && !safeGetItem(STORAGE_KEYS.CONGRATS_SHOWN, '')) {
      dom.congratsModal.classList.remove('hidden');
      safeSetItem(STORAGE_KEYS.CONGRATS_SHOWN, 'true');
    }
    if (!isStandaloneMode() && !safeGetItem(STORAGE_KEYS.INSTALL_PROMPT_SHOWN, '')) {
      dom.installPromptModal.classList.remove('hidden');
      safeSetItem(STORAGE_KEYS.INSTALL_PROMPT_SHOWN, 'true');
    }
    if (done < TOTAL_DAYS) {
      state.smartRouteTimer = setTimeout(() => {
        const nextDay = getSmartTargetDay();
        if (nextDay !== state.currentDay) changeDay(nextDay);
      }, 1000);
    }
  });
}

async function loadAndStart() {
  setControlsDisabled(true);
  dom.statusText.textContent = '正在載入讀經內容...';
  dom.statusText.classList.remove('hidden');
  try {
    const loaded = await loadCoreData();
    state.bibleData = loaded.bibleData;
    state.rcuvIndex = loaded.rcuvIndex;
    state.videoData = loaded.videoData;
    dom.statusText.classList.add('hidden');
    setControlsDisabled(false);
    changeDay(getSmartTargetDay());
    checkFallBehind();
    if (!safeGetItem(STORAGE_KEYS.TOUR_COMPLETED, '') && !state.isPwaPromptActive) {
      setTimeout(modals.openSetupWizard, 800);
    }
  } catch (err) {
    renderLoadError(dom.statusText, err.message, loadAndStart);
  }
}

async function init() {
  cacheDom();
  migrateLegacyStorage();
  registerGlobalErrorHandlers(dom.statusText);
  requestPersistentStorage();
  if (dom.appVersionTag) dom.appVersionTag.textContent = APP_VERSION;

  state.readProgress = safeGetJson(STORAGE_KEYS.READ_PROGRESS, {});
  state.restDays = safeGetJson(STORAGE_KEYS.REST_DAYS, []);
  state.meditationNotes = safeGetJson(STORAGE_KEYS.MEDITATION_NOTES, {});
  dom.startDateInput.value = safeGetItem(STORAGE_KEYS.START_DATE, '');
  dom.rateSelector.value = safeGetItem(STORAGE_KEYS.TTS_RATE, '1.0');

  if (isStandaloneMode()) dom.installMenuBtn.classList.add('hidden');
  if (isSocialInAppBrowser() && !safeGetItem(STORAGE_KEYS.INAPP_BANNER_DISMISSED, '')) {
    dom.inAppBanner.classList.remove('hidden');
  }
  dom.inAppCopyBtn.addEventListener('click', copyAppUrl);
  dom.inAppDismissBtn.addEventListener('click', () => {
    dom.inAppBanner.classList.add('hidden');
    safeSetItem(STORAGE_KEYS.INAPP_BANNER_DISMISSED, '1');
  });

  const url = new URL(window.location.href);
  if (url.searchParams.get('pwa') === '1') {
    url.searchParams.delete('pwa');
    window.history.replaceState(null, '', url.toString());
    if (!isStandaloneMode()) {
      state.isPwaPromptActive = true;
      dom.installPromptModal.classList.remove('hidden');
      safeSetItem(STORAGE_KEYS.INSTALL_PROMPT_SHOWN, 'true');
    }
  }

  initServiceWorkerUpdates({ bannerEl: dom.updateBanner, reloadBtnEl: dom.updateReloadBtn, dismissBtnEl: dom.updateDismissBtn });
  tts = createTtsController({
    voiceSelector: dom.voiceSelector,
    rateSelector: dom.rateSelector,
    scriptureContainer: dom.scriptureText,
    getSavedVoiceName: () => safeGetItem(STORAGE_KEYS.TTS_VOICE_NAME, ''),
    onUiChange: updatePlaybackUI,
    onErrorMessage: (msg) => renderInlineError(dom.statusText, msg)
  });
  tts.init();

  handleExport = createExportHandler(dom);
  handleImport = createImportHandler(dom);
  modals = createModalController({
    dom,
    state,
    totalDays: TOTAL_DAYS,
    changeDay,
    handleExport,
    getEarliestUnreadDay,
    launchTour
  });
  bindReadingEvents();
  bindPlaybackEvents();
  bindNoteEvents({ dom, state, resetSaveNoteBtn, markSaveNoteDone });
  bindSettingsAndInstallEvents();
  modals.bindAll();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const today = getTodayLocalDateStr();
    if (today !== state.lastLocalDate) {
      state.lastLocalDate = today;
      updateHeaderVisuals(dom, state.currentDay, Boolean(state.readProgress[state.currentDay]), safeGetItem(STORAGE_KEYS.START_DATE, ''), state.restDays);
      checkFallBehind();
    }
  });

  await loadAndStart();
}

window.addEventListener('DOMContentLoaded', init);
